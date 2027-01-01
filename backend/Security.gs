/**
 * Patna District Teacher & Staff Issue Reporting Portal
 * Security, Turnstile Verification, Rate Limiting & Admin Auth
 *
 * File: backend/Security.gs
 */

var SESSION_TTL_SECONDS = 2 * 60 * 60; // 2 hours
var ALL_ADMIN_PERMISSIONS = [
  'view_reports',
  'view_screenshots',
  'update_status',
  'export_csv',
  'submit_reports',
  'view_logs',
  'manage_setup',
  'manage_users',
];

function sanitizePermissions_(list) {
  if (!Array.isArray(list)) return [];
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var p = String(list[i] || '').trim();
    if (ALL_ADMIN_PERMISSIONS.indexOf(p) !== -1 && out.indexOf(p) === -1) {
      out.push(p);
    }
  }
  return out;
}

function hashUserPassword_(password, salt) {
  var value = String(salt) + ':' + String(password);
  for (var i = 0; i < 20; i++) {
    value = computeSha256Hex_(value + ':' + String(salt));
  }
  return value;
}

/**
 * Verifies the Primary Super Admin password against ADMIN_ACCESS_HASH.
 * Supports both legacy lowercase SHA-256 hex (manual Script Property setup)
 * and salted iterative hashes saved via UI ("v2$<salt>$<hash>").
 */
function verifySuperAdminPassword_(passphrase, storedValue) {
  var raw = String(storedValue || '').trim();
  if (!raw) return false;
  if (raw.indexOf('v2$') === 0) {
    var parts = raw.split('$');
    if (parts.length !== 3 || !parts[1] || !parts[2]) return false;
    var computedV2 = hashUserPassword_(passphrase, parts[1]);
    return constantTimeEquals_(computedV2, parts[2].toLowerCase());
  }
  var candidateHash = computeSha256Hex_(passphrase);
  return constantTimeEquals_(candidateHash, raw.toLowerCase());
}

/**
 * Encodes a new Primary Super Admin password as "v2$<salt>$<hash>".
 */
function createSuperAdminPasswordHash_(newPassword) {
  var salt = Utilities.getUuid().replace(/-/g, '');
  var hash = hashUserPassword_(newPassword, salt);
  return 'v2$' + salt + '$' + hash;
}

/**
 * Neutralizes spreadsheet formula injection attacks (DDE/CSV injection).
 */
function escapeFormulaCell_(value) {
  var str = String(value === null || value === undefined ? '' : value);
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

/**
 * Computes lowercase SHA-256 hex digest of a UTF-8 string.
 */
function computeSha256Hex_(input) {
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(input),
    Utilities.Charset.UTF_8
  );
  return digest
    .map(function (byte) {
      var v = byte < 0 ? byte + 256 : byte;
      return (v < 16 ? '0' : '') + v.toString(16);
    })
    .join('');
}

/**
 * Constant-time string comparison to reduce timing side-channel leakage.
 */
function constantTimeEquals_(a, b) {
  var strA = String(a || '');
  var strB = String(b || '');
  if (strA.length !== strB.length) return false;
  var diff = 0;
  for (var i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Verifies Cloudflare Turnstile response token on the backend.
 */
function verifyTurnstile(token, expectedActionOverride) {
  var props = PropertiesService.getScriptProperties();
  var secretKey = String(props.getProperty('TURNSTILE_SECRET_KEY') || '').trim();

  if (!secretKey) {
    return {
      success: false,
      error: 'Server security configuration missing: TURNSTILE_SECRET_KEY is not configured.',
    };
  }

  var cleanedToken = String(token || '').trim();
  if (!cleanedToken || cleanedToken.length > 2048) {
    return { success: false, error: 'Security verification token is missing or invalid.' };
  }

  var response = UrlFetchApp.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'post',
    payload: {
      secret: secretKey,
      response: cleanedToken,
    },
    muteHttpExceptions: true,
  });

  if (response.getResponseCode() !== 200) {
    return { success: false, error: 'Could not reach verification service. Please retry.' };
  }

  var result;
  try {
    result = JSON.parse(response.getContentText());
  } catch (parseErr) {
    return { success: false, error: 'Invalid response from verification service. Please retry.' };
  }

  if (!result || result.success !== true) {
    var errorCodes = (result && result['error-codes']) || [];
    if (errorCodes.indexOf('invalid-input-secret') !== -1 || errorCodes.indexOf('missing-input-secret') !== -1) {
      return {
        success: false,
        error: 'Server security key mismatch. Please verify TURNSTILE_SECRET_KEY in Apps Script Script Properties.',
      };
    }
    return {
      success: false,
      error: 'Security verification failed or expired. Please complete the challenge again.',
    };
  }

  var configuredAction = String(props.getProperty('TURNSTILE_EXPECTED_ACTION') || '').trim();
  var expectedAction = configuredAction
    ? String(expectedActionOverride || configuredAction).trim()
    : '';
  if (expectedAction && result.action !== expectedAction) {
    return {
      success: false,
      error: 'Security verification action mismatch. Please refresh and try again.',
    };
  }

  var allowedHostnamesRaw = String(props.getProperty('TURNSTILE_HOSTNAMES') || '').trim();
  if (allowedHostnamesRaw) {
    var allowedHostnames = allowedHostnamesRaw
      .split(',')
      .map(function (h) { return h.trim().toLowerCase(); })
      .filter(Boolean);
    var actualHostname = String(result.hostname || '').trim().toLowerCase();
    if (allowedHostnames.length > 0 && allowedHostnames.indexOf(actualHostname) === -1) {
      return {
        success: false,
        error: 'Security verification hostname is not allowed for this portal.',
      };
    }
  }

  return { success: true };
}

/**
 * Sliding-window hourly submission rate limiting via CacheService.
 */
function checkSubmissionRateLimit_(mobileNumber, emailId) {
  var props = PropertiesService.getScriptProperties();
  var maxPerHour = parseInt(props.getProperty('RATE_LIMIT_MAX_PER_HOUR') || '10', 10);
  if (isNaN(maxPerHour) || maxPerHour < 1) maxPerHour = 10;

  var cache = CacheService.getScriptCache();
  var mobileKey = 'rl_m_' + computeSha256Hex_(mobileNumber).substring(0, 20);
  var emailKey = 'rl_e_' + computeSha256Hex_(emailId).substring(0, 20);

  var mCount = parseInt(cache.get(mobileKey) || '0', 10);
  var eCount = parseInt(cache.get(emailKey) || '0', 10);

  if (mCount >= maxPerHour || eCount >= maxPerHour) {
    return {
      allowed: false,
      error: 'Submission rate limit reached for this hour. Please try again later.',
    };
  }
  return { allowed: true };
}

function recordRateLimitHit_(mobileNumber, emailId) {
  var cache = CacheService.getScriptCache();
  var mobileKey = 'rl_m_' + computeSha256Hex_(mobileNumber).substring(0, 20);
  var emailKey = 'rl_e_' + computeSha256Hex_(emailId).substring(0, 20);

  var mCount = parseInt(cache.get(mobileKey) || '0', 10) + 1;
  var eCount = parseInt(cache.get(emailKey) || '0', 10) + 1;

  cache.put(mobileKey, String(mCount), 3600);
  cache.put(emailKey, String(eCount), 3600);
}

var LOOKUP_TTL_SECONDS = 15 * 60; // 15 minutes

function checkLookupRateLimit_(queryValue) {
  var cache = CacheService.getScriptCache();
  var key = 'lkp_rl_' + computeSha256Hex_(String(queryValue || '').toLowerCase()).substring(0, 20);
  var count = parseInt(cache.get(key) || '0', 10);
  if (count >= 15) {
    return {
      allowed: false,
      error: 'Too many status lookup attempts. Please wait a few minutes and try again.',
    };
  }
  cache.put(key, String(count + 1), 600);
  return { allowed: true };
}

function checkPublicScreenshotRateLimit_(referenceNo) {
  var cache = CacheService.getScriptCache();
  var key = 'lkp_img_' + computeSha256Hex_(String(referenceNo || '').toUpperCase()).substring(0, 20);
  var count = parseInt(cache.get(key) || '0', 10);
  if (count >= 30) {
    return {
      allowed: false,
      error: 'Too many screenshot requests for this report. Please wait a few minutes.',
    };
  }
  cache.put(key, String(count + 1), 600);
  return { allowed: true };
}

function getLookupSecret_() {
  var props = PropertiesService.getScriptProperties();
  return (
    String(props.getProperty('ADMIN_SESSION_SECRET') || '').trim() ||
    String(props.getProperty('SPREADSHEET_ID') || '').trim() ||
    'ptn-lookup'
  );
}

function issueLookupToken_(allowedRefs) {
  var token = Utilities.getUuid() + '-' + Utilities.getUuid();
  var tokenKey = 'lkpt_' + computeSha256Hex_(token + getLookupSecret_()).substring(0, 40);
  CacheService.getScriptCache().put(
    tokenKey,
    JSON.stringify({
      allowedRefs: allowedRefs,
      expiresAtMs: Date.now() + LOOKUP_TTL_SECONDS * 1000,
    }),
    LOOKUP_TTL_SECONDS
  );
  return token;
}

function verifyLookupTokenForRef_(lookupToken, referenceNo) {
  var cleaned = String(lookupToken || '').trim();
  if (!cleaned) return false;
  var tokenKey = 'lkpt_' + computeSha256Hex_(cleaned + getLookupSecret_()).substring(0, 40);
  var raw = CacheService.getScriptCache().get(tokenKey);
  if (!raw) return false;
  try {
    var parsed = JSON.parse(raw);
    if (!parsed || Date.now() > parsed.expiresAtMs || !Array.isArray(parsed.allowedRefs)) {
      return false;
    }
    return parsed.allowedRefs.indexOf(referenceNo) !== -1;
  } catch (err) {
    return false;
  }
}

/**
 * Authenticates an administrator against ADMIN_USERNAME and/or ADMIN_EMAIL_ALLOWLIST
 * plus ADMIN_ACCESS_HASH configured in Script Properties.
 * Issues a short-lived signed session token cached server-side.
 */
function authenticateAdmin_(payload) {
  var props = PropertiesService.getScriptProperties();
  var configuredUsername = String(props.getProperty('ADMIN_USERNAME') || '').trim();
  var allowlistRaw = String(props.getProperty('ADMIN_EMAIL_ALLOWLIST') || '');
  var expectedHash = String(props.getProperty('ADMIN_ACCESS_HASH') || '').trim();
  var sessionSecret = String(props.getProperty('ADMIN_SESSION_SECRET') || '').trim();

  if ((!configuredUsername && !allowlistRaw) || !expectedHash || !sessionSecret) {
    return {
      success: false,
      code: 'ADMIN_NOT_CONFIGURED',
      error: 'Administrator credentials are not configured in Script Properties.',
    };
  }

  var loginIdRaw = String((payload && (payload.username || payload.email)) || '').trim();
  var loginIdLower = loginIdRaw.toLowerCase();
  var passphrase = String((payload && payload.passphrase) || '');

  // Brute-force login throttle
  var cache = CacheService.getScriptCache();
  var failKey = 'adm_fail_' + computeSha256Hex_(loginIdLower).substring(0, 16);
  var failCount = parseInt(cache.get(failKey) || '0', 10);
  if (failCount >= 5) {
    return {
      success: false,
      code: 'LOGIN_THROTTLED',
      error: 'Too many failed sign-in attempts. Please wait 15 minutes and retry.',
    };
  }

  var allowlist = allowlistRaw
    .split(',')
    .map(function (item) { return item.trim().toLowerCase(); })
    .filter(Boolean);

  var matchesSuperUsername =
    Boolean(configuredUsername) &&
    constantTimeEquals_(loginIdLower, configuredUsername.toLowerCase());
  var matchesEmailAllowlist = allowlist.indexOf(loginIdLower) !== -1;

  // 1. Check Primary Super Admin (Script Properties)
  if (matchesSuperUsername || matchesEmailAllowlist) {
    if (!verifySuperAdminPassword_(passphrase, expectedHash)) {
      cache.put(failKey, String(failCount + 1), 900);
      return {
        success: false,
        code: 'INVALID_CREDENTIALS',
        error: 'Invalid administrator username or password.',
      };
    }

    cache.remove(failKey);
    var displayIdentity = matchesSuperUsername ? configuredUsername : loginIdRaw;
    return issueAdminSession_(displayIdentity, displayIdentity, 'super_admin', ALL_ADMIN_PERMISSIONS.slice(), sessionSecret, cache);
  }

  // 2. Check RBAC users stored in Admin_Users worksheet
  var userRecord = findAdminUserRow_(loginIdLower);
  if (!userRecord || String(userRecord.active).toUpperCase() !== 'YES') {
    cache.put(failKey, String(failCount + 1), 900);
    return {
      success: false,
      code: 'INVALID_CREDENTIALS',
      error: 'Invalid administrator username or password.',
    };
  }

  var computedUserHash = hashUserPassword_(passphrase, userRecord.salt);
  if (!constantTimeEquals_(computedUserHash, userRecord.hash)) {
    cache.put(failKey, String(failCount + 1), 900);
    return {
      success: false,
      code: 'INVALID_CREDENTIALS',
      error: 'Invalid administrator username or password.',
    };
  }

  cache.remove(failKey);
  var userPerms = sanitizePermissions_(userRecord.permissions);
  var userRole = userRecord.role === 'super_admin' ? 'super_admin' : 'admin';
  return issueAdminSession_(
    userRecord.username,
    userRecord.displayName || userRecord.username,
    userRole,
    userRole === 'super_admin' ? ALL_ADMIN_PERMISSIONS.slice() : userPerms,
    sessionSecret,
    cache
  );
}

function issueAdminSession_(username, displayName, role, permissions, sessionSecret, cache) {
  var rawToken = Utilities.getUuid() + '-' + Utilities.getUuid();
  var tokenKey = 'sess_' + computeSha256Hex_(rawToken + sessionSecret).substring(0, 40);
  var expiresAtMs = Date.now() + SESSION_TTL_SECONDS * 1000;

  cache.put(
    tokenKey,
    JSON.stringify({
      email: username,
      displayName: displayName,
      role: role,
      permissions: permissions,
      expiresAtMs: expiresAtMs,
    }),
    SESSION_TTL_SECONDS
  );

  logAdminAction(username, 'LOGIN', 'SYSTEM', 'Signed in (' + role + ').');

  return {
    success: true,
    data: {
      token: rawToken,
      email: username,
      displayName: displayName,
      role: role,
      permissions: permissions,
      mode: 'gas',
      expiresAt: new Date(expiresAtMs).toISOString(),
    },
  };
}

/**
 * Validates session token on every protected admin endpoint and returns session object.
 */
function requireAdminSessionObj_(sessionToken) {
  var token = String(sessionToken || '').trim();
  if (!token) {
    var err = new Error('Authentication required. Please sign in.');
    err.code = 'UNAUTHORIZED';
    throw err;
  }

  var props = PropertiesService.getScriptProperties();
  var sessionSecret = String(props.getProperty('ADMIN_SESSION_SECRET') || '').trim();
  if (!sessionSecret) {
    var cfgErr = new Error('Session verification unavailable.');
    cfgErr.code = 'UNAUTHORIZED';
    throw cfgErr;
  }

  var tokenKey = 'sess_' + computeSha256Hex_(token + sessionSecret).substring(0, 40);
  var rawSession = CacheService.getScriptCache().get(tokenKey);
  if (!rawSession) {
    var expErr = new Error('Session expired or invalid. Please sign in again.');
    expErr.code = 'UNAUTHORIZED';
    throw expErr;
  }

  var session = JSON.parse(rawSession);
  if (!session.email || Date.now() > session.expiresAtMs) {
    var staleErr = new Error('Session expired. Please sign in again.');
    staleErr.code = 'UNAUTHORIZED';
    throw staleErr;
  }

  session.role = session.role || 'super_admin';
  session.permissions = Array.isArray(session.permissions) ? session.permissions : ALL_ADMIN_PERMISSIONS.slice();
  return session;
}

function requireAdminSession_(sessionToken) {
  return requireAdminSessionObj_(sessionToken).email;
}

function requirePermissionObj_(sessionToken, permission) {
  var sess = requireAdminSessionObj_(sessionToken);
  if (sess.role === 'super_admin' || sess.permissions.indexOf(permission) !== -1) {
    return sess;
  }
  var err = new Error('Access denied: missing permission "' + permission + '".');
  err.code = 'FORBIDDEN';
  throw err;
}

function requirePermission_(sessionToken, permission) {
  return requirePermissionObj_(sessionToken, permission).email;
}

function revokeAdminSession_(sessionToken) {
  if (!sessionToken) return;
  var props = PropertiesService.getScriptProperties();
  var sessionSecret = String(props.getProperty('ADMIN_SESSION_SECRET') || '').trim();
  if (!sessionSecret) return;

  var tokenKey = 'sess_' + computeSha256Hex_(sessionToken + sessionSecret).substring(0, 40);
  var cache = CacheService.getScriptCache();
  var rawSession = cache.get(tokenKey);
  if (rawSession) {
    var session = JSON.parse(rawSession);
    logAdminAction(session.email, 'LOGOUT', 'SYSTEM', 'Administrator signed out.');
  }
  cache.remove(tokenKey);
}
