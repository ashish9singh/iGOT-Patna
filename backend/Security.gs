/**
 * Patna District Teacher & Staff Issue Reporting Portal
 * Security, Turnstile Verification, Rate Limiting & Admin Auth
 *
 * File: backend/Security.gs
 */

var SESSION_TTL_SECONDS = 2 * 60 * 60; // 2 hours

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
function verifyTurnstile(token) {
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

  var expectedAction = String(props.getProperty('TURNSTILE_EXPECTED_ACTION') || '').trim();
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

/**
 * Authenticates an administrator against ADMIN_USERNAME and/or ADMIN_EMAIL_ALLOWLIST
 * plus ADMIN_ACCESS_HASH configured in Script Properties.
 * Issues a short-lived signed session token cached server-side.
 */
function authenticateAdmin_(payload) {
  var props = PropertiesService.getScriptProperties();
  var configuredUsername = String(props.getProperty('ADMIN_USERNAME') || '').trim();
  var allowlistRaw = String(props.getProperty('ADMIN_EMAIL_ALLOWLIST') || '');
  var expectedHash = String(props.getProperty('ADMIN_ACCESS_HASH') || '').trim().toLowerCase();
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

  var matchesUsername =
    Boolean(configuredUsername) &&
    constantTimeEquals_(loginIdLower, configuredUsername.toLowerCase());
  var matchesEmailAllowlist = allowlist.indexOf(loginIdLower) !== -1;

  var candidateHash = computeSha256Hex_(passphrase);
  var isValidPass = constantTimeEquals_(candidateHash, expectedHash);

  if ((!matchesUsername && !matchesEmailAllowlist) || !isValidPass) {
    cache.put(failKey, String(failCount + 1), 900);
    return {
      success: false,
      code: 'INVALID_CREDENTIALS',
      error: 'Invalid administrator username or password.',
    };
  }

  cache.remove(failKey);

  var displayIdentity = matchesUsername ? configuredUsername : loginIdRaw;
  var rawToken = Utilities.getUuid() + '-' + Utilities.getUuid();
  var tokenKey = 'sess_' + computeSha256Hex_(rawToken + sessionSecret).substring(0, 40);
  var expiresAtMs = Date.now() + SESSION_TTL_SECONDS * 1000;

  cache.put(
    tokenKey,
    JSON.stringify({ email: displayIdentity, expiresAtMs: expiresAtMs }),
    SESSION_TTL_SECONDS
  );

  logAdminAction(displayIdentity, 'LOGIN', 'SYSTEM', 'Administrator signed in.');

  return {
    success: true,
    data: {
      token: rawToken,
      email: displayIdentity,
      mode: 'gas',
      expiresAt: new Date(expiresAtMs).toISOString(),
    },
  };
}

/**
 * Validates session token on every protected admin endpoint.
 */
function requireAdminSession_(sessionToken) {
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

  return session.email;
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
