/**
 * Patna District Teacher & Staff Issue Reporting Portal
 * Protected Administrator Operations
 *
 * File: backend/Admin.gs
 *
 * Every function in this file must only be called after requireAdminSession_().
 */

var ALLOWED_STATUSES = ['Pending', 'Under Review', 'Resolved', 'Rejected'];

function rowToReportObject_(row) {
  var fileId = String(row[12] || '');
  var explicitUrl = String(row[18] || '');
  var screenshotUrl =
    explicitUrl || (fileId ? 'https://drive.google.com/file/d/' + encodeURIComponent(fileId) + '/view' : '');
  return {
    referenceNo: String(row[0] || ''),
    submissionDate: row[1] instanceof Date ? row[1].toISOString() : String(row[1] || ''),
    teacherName: String(row[2] || ''),
    mobileNumber: String(row[3] || '').replace(/^'/, ''),
    emailId: String(row[4] || ''),
    gender: String(row[5] || ''),
    category: String(row[6] || ''),
    teacherType: String(row[7] || ''),
    otherTeacherType: String(row[8] || ''),
    udiseCode: String(row[9] || '').replace(/^'/, ''),
    schoolName: String(row[10] || ''),
    block: String(row[11] || ''),
    screenshotFileId: fileId,
    submissionStatus: String(row[13] || 'Pending'),
    adminRemarks: String(row[14] || ''),
    lastUpdated: row[15] instanceof Date ? row[15].toISOString() : String(row[15] || ''),
    problemDescription: String(row[16] || ''),
    problemType: String(row[17] || ''),
    screenshotUrl: screenshotUrl,
  };
}

function getAllReports_() {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(SHEET_NAMES.REPORTS);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var colCount = Math.max(19, sheet.getLastColumn());
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, colCount).getValues();
  return values.map(rowToReportObject_).reverse(); // Newest first
}

function computeReportStats_() {
  var reports = getAllReports_();
  var stats = {
    totalReports: reports.length,
    pending: 0,
    underReview: 0,
    resolved: 0,
    rejected: 0,
    byBlock: {},
    byTeacherType: {},
    byCategory: {},
  };

  for (var i = 0; i < reports.length; i++) {
    var r = reports[i];
    if (r.submissionStatus === 'Pending') stats.pending += 1;
    else if (r.submissionStatus === 'Under Review') stats.underReview += 1;
    else if (r.submissionStatus === 'Resolved') stats.resolved += 1;
    else if (r.submissionStatus === 'Rejected') stats.rejected += 1;

    stats.byBlock[r.block] = (stats.byBlock[r.block] || 0) + 1;
    stats.byTeacherType[r.teacherType] = (stats.byTeacherType[r.teacherType] || 0) + 1;
    stats.byCategory[r.category] = (stats.byCategory[r.category] || 0) + 1;
  }

  return stats;
}

function getDashboardStatistics(adminEmail) {
  var stats = computeReportStats_();
  if (adminEmail) {
    refreshDashboardDataSheet_();
  }
  return stats;
}

function searchReports(filters) {
  var reports = getAllReports_();
  var f = filters || {};
  var q = String(f.query || '').trim().toLowerCase();
  var block = String(f.block || '').trim();
  var teacherType = String(f.teacherType || '').trim();
  var category = String(f.category || '').trim();
  var status = String(f.status || '').trim();
  var submissionDate = String(f.submissionDate || '').trim(); // YYYY-MM-DD

  return reports.filter(function (r) {
    if (q) {
      var hit =
        r.referenceNo.toLowerCase().indexOf(q) !== -1 ||
        r.teacherName.toLowerCase().indexOf(q) !== -1 ||
        r.mobileNumber.indexOf(q) !== -1 ||
        r.udiseCode.indexOf(q) !== -1 ||
        r.schoolName.toLowerCase().indexOf(q) !== -1 ||
        r.problemDescription.toLowerCase().indexOf(q) !== -1 ||
        r.problemType.toLowerCase().indexOf(q) !== -1;
      if (!hit) return false;
    }
    if (block && r.block !== block) return false;
    if (teacherType && r.teacherType !== teacherType) return false;
    if (category && r.category !== category) return false;
    if (status && r.submissionStatus !== status) return false;
    if (submissionDate) {
      var rowDate = Utilities.formatDate(new Date(r.submissionDate), 'Asia/Kolkata', 'yyyy-MM-dd');
      if (rowDate !== submissionDate) return false;
    }
    return true;
  });
}

function getReportDetails(referenceNo, adminEmail) {
  var target = String(referenceNo || '').trim();
  var reports = getAllReports_();
  for (var i = 0; i < reports.length; i++) {
    if (reports[i].referenceNo === target) {
      logAdminAction(adminEmail, 'VIEW_REPORT', target, 'Opened report details.');
      return { success: true, data: reports[i] };
    }
  }
  return { success: false, error: 'Report not found.' };
}

function updateReportStatus(referenceNo, newStatus, adminRemarks, adminEmail, problemType) {
  var target = String(referenceNo || '').trim();
  var status = String(newStatus || '').trim();
  var remarks = sanitizeText_(adminRemarks, 1000);
  var hasProblemType = problemType !== undefined && problemType !== null;
  var cleanedProblemType = hasProblemType ? sanitizeText_(problemType, 200) : '';

  if (ALLOWED_STATUSES.indexOf(status) === -1) {
    return { success: false, error: 'Invalid status value.' };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { success: false, error: 'Database busy. Please retry.' };
  }

  try {
    var ss = getSpreadsheet_();
    var sheet = ss.getSheetByName(SHEET_NAMES.REPORTS);
    if (!sheet || sheet.getLastRow() <= 1) {
      return { success: false, error: 'Report not found.' };
    }

    if (sheet.getLastColumn() < REPORT_HEADERS.length) {
      for (var col = sheet.getLastColumn() + 1; col <= REPORT_HEADERS.length; col++) {
        sheet.getRange(1, col).setValue(REPORT_HEADERS[col - 1]).setFontWeight('bold');
      }
    }

    var colCount = Math.max(19, sheet.getLastColumn());
    var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, colCount).getValues();
    for (var i = 0; i < values.length; i++) {
      if (String(values[i][0]) === target) {
        var rowIndex = i + 2;
        var prevStatus = String(values[i][13] || 'Pending');
        var nowIso = new Date().toISOString();

        sheet.getRange(rowIndex, 14).setValue(status);
        sheet.getRange(rowIndex, 15).setValue(escapeFormulaCell_(remarks));
        sheet.getRange(rowIndex, 16).setValue(nowIso);
        if (hasProblemType) {
          sheet.getRange(rowIndex, 18).setValue(escapeFormulaCell_(cleanedProblemType));
        }

        logAdminAction(
          adminEmail,
          'UPDATE_STATUS',
          target,
          'Status changed: ' + prevStatus + ' -> ' + status + '. Remarks/Problem Type updated.'
        );
        refreshDashboardDataSheet_();

        var updatedRow = sheet.getRange(rowIndex, 1, 1, colCount).getValues()[0];
        return { success: true, data: rowToReportObject_(updatedRow) };
      }
    }

    return { success: false, error: 'Report not found.' };
  } finally {
    lock.releaseLock();
  }
}

function exportReports(payload, adminEmail) {
  var rowCount = parseInt((payload && payload.rowCount) || '0', 10);
  logAdminAction(
    adminEmail,
    'EXPORT_CSV',
    'BULK',
    'Exported ' + (isNaN(rowCount) ? 0 : rowCount) + ' filtered report(s) to CSV.'
  );
  return { success: true, data: true };
}

function getAuditLogs_() {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(SHEET_NAMES.LOGS);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues();
  return values
    .map(function (row) {
      return {
        timestamp: row[0] instanceof Date ? row[0].toISOString() : String(row[0] || ''),
        adminEmail: String(row[1] || ''),
        action: String(row[2] || ''),
        referenceNo: String(row[3] || ''),
        details: String(row[4] || ''),
      };
    })
    .reverse()
    .slice(0, 500);
}

// ==================== SUPER ADMIN USER MANAGEMENT (RBAC) ====================

function parsePermissionsJson_(raw) {
  try {
    return sanitizePermissions_(JSON.parse(String(raw || '[]')));
  } catch (err) {
    return [];
  }
}

function getPrimarySuperAdminUsername_() {
  return String(PropertiesService.getScriptProperties().getProperty('ADMIN_USERNAME') || '').trim();
}

function findAdminUserRow_(usernameLower) {
  var sheet = ensureUsersSheet_();
  if (sheet.getLastRow() <= 1) return null;
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 10).getValues();
  for (var i = 0; i < rows.length; i++) {
    var uname = String(rows[i][0] || '').trim();
    if (uname.toLowerCase() === usernameLower) {
      return {
        rowIndex: i + 2,
        username: uname,
        displayName: String(rows[i][1] || uname),
        role: String(rows[i][2] || 'admin'),
        salt: String(rows[i][3] || ''),
        hash: String(rows[i][4] || ''),
        permissions: parsePermissionsJson_(rows[i][5]),
        active: String(rows[i][6] || 'NO'),
        createdBy: String(rows[i][7] || ''),
        createdAt: String(rows[i][8] || ''),
        updatedAt: String(rows[i][9] || ''),
      };
    }
  }
  return null;
}

function listAdminUsers_() {
  var list = [];
  var primary = getPrimarySuperAdminUsername_();
  if (primary) {
    list.push({
      username: primary,
      displayName: primary,
      role: 'super_admin',
      permissions: ALL_ADMIN_PERMISSIONS.slice(),
      active: true,
      createdBy: 'SYSTEM',
      createdAt: '',
      updatedAt: '',
      isPrimarySuperAdmin: true,
    });
  }

  var sheet = ensureUsersSheet_();
  if (sheet.getLastRow() > 1) {
    var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 10).getValues();
    for (var i = 0; i < rows.length; i++) {
      var uname = String(rows[i][0] || '').trim();
      if (!uname) continue;
      list.push({
        username: uname,
        displayName: String(rows[i][1] || uname),
        role: String(rows[i][2] || 'admin') === 'super_admin' ? 'super_admin' : 'admin',
        permissions: parsePermissionsJson_(rows[i][5]),
        active: String(rows[i][6] || '').toUpperCase() === 'YES',
        createdBy: String(rows[i][7] || ''),
        createdAt: rows[i][8] instanceof Date ? rows[i][8].toISOString() : String(rows[i][8] || ''),
        updatedAt: rows[i][9] instanceof Date ? rows[i][9].toISOString() : String(rows[i][9] || ''),
      });
    }
  }
  return { success: true, data: list };
}

function createAdminUser_(payload, actor) {
  var username = sanitizeText_(payload && payload.username, 40);
  var displayName = sanitizeText_((payload && payload.displayName) || username, 80);
  var password = String((payload && payload.password) || '');
  var permissions = sanitizePermissions_(payload && payload.permissions);
  var active = Boolean(payload && payload.active !== false);

  if (!/^[a-zA-Z0-9._@-]{3,40}$/.test(username)) {
    return { success: false, error: 'Username must be 3–40 characters (letters, digits, . _ @ -).' };
  }
  if (password.length < 8) {
    return { success: false, error: 'Password must be at least 8 characters long.' };
  }

  var primary = getPrimarySuperAdminUsername_();
  if (primary && primary.toLowerCase() === username.toLowerCase()) {
    return { success: false, error: 'This username is reserved for the Primary Super Admin.' };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { success: false, error: 'Database busy. Please retry.' };
  }

  try {
    if (findAdminUserRow_(username.toLowerCase())) {
      return { success: false, error: 'A user with this username already exists.' };
    }
    var sheet = ensureUsersSheet_();
    var salt = Utilities.getUuid();
    var hash = hashUserPassword_(password, salt);
    var nowIso = new Date().toISOString();

    sheet.appendRow([
      escapeFormulaCell_(username),
      escapeFormulaCell_(displayName),
      'admin',
      salt,
      hash,
      JSON.stringify(permissions),
      active ? 'YES' : 'NO',
      escapeFormulaCell_(actor),
      nowIso,
      nowIso,
    ]);

    logAdminAction(actor, 'CREATE_USER', username, 'Created user with permissions: ' + permissions.join(','));

    return {
      success: true,
      data: {
        username: username,
        displayName: displayName,
        role: 'admin',
        permissions: permissions,
        active: active,
        createdBy: actor,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    };
  } finally {
    lock.releaseLock();
  }
}

function updateAdminUser_(payload, actor) {
  var username = sanitizeText_(payload && payload.username, 40);
  var primary = getPrimarySuperAdminUsername_();
  if (primary && primary.toLowerCase() === username.toLowerCase()) {
    return { success: false, error: 'Primary Super Admin cannot be modified.' };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { success: false, error: 'Database busy. Please retry.' };
  }

  try {
    var existing = findAdminUserRow_(username.toLowerCase());
    if (!existing) {
      return { success: false, error: 'User not found.' };
    }

    var sheet = ensureUsersSheet_();
    var permissions = sanitizePermissions_(payload && payload.permissions);
    var active = Boolean(payload && payload.active);
    var displayName = sanitizeText_((payload && payload.displayName) || existing.displayName, 80);
    var nowIso = new Date().toISOString();

    sheet.getRange(existing.rowIndex, 2).setValue(escapeFormulaCell_(displayName));
    sheet.getRange(existing.rowIndex, 6).setValue(JSON.stringify(permissions));
    sheet.getRange(existing.rowIndex, 7).setValue(active ? 'YES' : 'NO');
    sheet.getRange(existing.rowIndex, 10).setValue(nowIso);

    logAdminAction(
      actor,
      'UPDATE_USER_ACCESS',
      existing.username,
      'Active=' + (active ? 'YES' : 'NO') + ', Permissions=' + permissions.join(',')
    );

    return {
      success: true,
      data: {
        username: existing.username,
        displayName: displayName,
        role: existing.role,
        permissions: permissions,
        active: active,
        createdBy: existing.createdBy,
        createdAt: existing.createdAt,
        updatedAt: nowIso,
      },
    };
  } finally {
    lock.releaseLock();
  }
}

function resetAdminUserPassword_(payload, actorSession) {
  var actor = typeof actorSession === 'string' ? actorSession : actorSession.email;
  var actorRole = typeof actorSession === 'string' ? '' : actorSession.role;
  var username = sanitizeText_(payload && payload.username, 40);
  var newPassword = String((payload && payload.newPassword) || '');
  if (newPassword.length < 8) {
    return { success: false, error: 'New password must be at least 8 characters long.' };
  }
  var primary = getPrimarySuperAdminUsername_();
  var isTargetPrimary = Boolean(primary) && primary.toLowerCase() === username.toLowerCase();

  if (isTargetPrimary) {
    if (actorRole !== 'super_admin') {
      return {
        success: false,
        code: 'FORBIDDEN',
        error: 'Only the Primary Super Admin can change the Super Admin password.',
      };
    }

    var currentPassword = String((payload && payload.currentPassword) || '');
    if (!currentPassword) {
      return { success: false, error: 'Current password is required to change the Super Admin password.' };
    }

    var cache = CacheService.getScriptCache();
    var failKey = 'adm_pwd_fail_' + computeSha256Hex_(actor.toLowerCase()).substring(0, 16);
    var failCount = parseInt(cache.get(failKey) || '0', 10);
    if (failCount >= 5) {
      return {
        success: false,
        code: 'THROTTLED',
        error: 'Too many incorrect current password attempts. Please wait 15 minutes and retry.',
      };
    }

    var lockSuper = LockService.getScriptLock();
    if (!lockSuper.tryLock(15000)) {
      return { success: false, error: 'Database busy. Please retry.' };
    }
    try {
      var props = PropertiesService.getScriptProperties();
      var storedHash = String(props.getProperty('ADMIN_ACCESS_HASH') || '').trim();
      if (!verifySuperAdminPassword_(currentPassword, storedHash)) {
        cache.put(failKey, String(failCount + 1), 900);
        return { success: false, code: 'INVALID_CREDENTIALS', error: 'Current password is incorrect.' };
      }

      if (constantTimeEquals_(currentPassword, newPassword)) {
        return { success: false, error: 'New password must be different from the current password.' };
      }

      var encoded = createSuperAdminPasswordHash_(newPassword);
      props.setProperty('ADMIN_ACCESS_HASH', encoded);
      cache.remove(failKey);
      logAdminAction(actor, 'CHANGE_SUPER_ADMIN_PASSWORD', primary, 'Primary Super Admin password updated.');
      return { success: true, data: true };
    } finally {
      lockSuper.releaseLock();
    }
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { success: false, error: 'Database busy. Please retry.' };
  }

  try {
    var existing = findAdminUserRow_(username.toLowerCase());
    if (!existing) {
      return { success: false, error: 'User not found.' };
    }
    var sheet = ensureUsersSheet_();
    var salt = Utilities.getUuid();
    var hash = hashUserPassword_(newPassword, salt);
    sheet.getRange(existing.rowIndex, 4).setValue(salt);
    sheet.getRange(existing.rowIndex, 5).setValue(hash);
    sheet.getRange(existing.rowIndex, 10).setValue(new Date().toISOString());

    logAdminAction(actor, 'RESET_PASSWORD', existing.username, 'Password reset by Super Admin.');
    return { success: true, data: true };
  } finally {
    lock.releaseLock();
  }
}

function deleteAdminUser_(payload, actor) {
  var username = sanitizeText_(payload && payload.username, 40);
  var primary = getPrimarySuperAdminUsername_();
  if (primary && primary.toLowerCase() === username.toLowerCase()) {
    return { success: false, error: 'Primary Super Admin cannot be deleted.' };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { success: false, error: 'Database busy. Please retry.' };
  }

  try {
    var existing = findAdminUserRow_(username.toLowerCase());
    if (!existing) {
      return { success: false, error: 'User not found.' };
    }
    var sheet = ensureUsersSheet_();
    sheet.deleteRow(existing.rowIndex);
    logAdminAction(actor, 'DELETE_USER', existing.username, 'Deleted user account.');
    return { success: true, data: true };
  } finally {
    lock.releaseLock();
  }
}

// ==================== PUBLIC SELF-SERVICE REPORT LOOKUP ====================

/**
 * Allows a teacher/staff member to look up their own submitted report(s)
 * by exact Reference Number (PTN-YYYY-000001) or 10-digit Mobile Number.
 * Requires Cloudflare Turnstile verification + rate limiting and returns a
 * short-lived scoped lookupToken to retrieve private screenshots safely.
 */
function lookupPublicReports_(payload) {
  var queryType = String((payload && payload.queryType) || '').trim().toLowerCase();
  var rawQuery = String((payload && payload.queryValue) || '').trim();
  var turnstileToken = String((payload && payload.turnstileToken) || '').trim();

  if (queryType !== 'reference' && queryType !== 'mobile') {
    return {
      success: false,
      code: 'VALIDATION_FAILED',
      error: 'Please choose Reference Number or Mobile Number.',
    };
  }

  var normalizedQuery = '';
  if (queryType === 'reference') {
    normalizedQuery = rawQuery.toUpperCase();
    if (!/^PTN-\d{4}-\d{6}$/.test(normalizedQuery)) {
      return {
        success: false,
        code: 'VALIDATION_FAILED',
        error: 'Enter a valid reference number (example: PTN-2026-000001).',
      };
    }
  } else {
    normalizedQuery = rawQuery.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(normalizedQuery)) {
      return {
        success: false,
        code: 'VALIDATION_FAILED',
        error: 'Enter a valid 10-digit mobile number.',
      };
    }
  }

  var rateCheck = checkLookupRateLimit_(queryType + ':' + normalizedQuery);
  if (!rateCheck.allowed) {
    return {
      success: false,
      code: 'RATE_LIMITED',
      error: rateCheck.error,
    };
  }

  var turnstile = verifyTurnstile(turnstileToken, 'track_status');
  if (!turnstile.success) {
    return {
      success: false,
      code: 'TURNSTILE_FAILED',
      error: turnstile.error,
    };
  }

  var allReports = getAllReports_();
  var matched = allReports.filter(function (r) {
    if (queryType === 'reference') {
      return String(r.referenceNo || '').toUpperCase() === normalizedQuery;
    }
    return String(r.mobileNumber || '').replace(/\D/g, '') === normalizedQuery;
  });

  if (matched.length === 0) {
    return {
      success: false,
      code: 'NOT_FOUND',
      error: 'No report was found matching your details. Please check and try again.',
    };
  }

  // Cap mobile lookups to newest 20 reports
  var limited = matched.slice(0, 20);
  var allowedRefs = limited.map(function (r) {
    return r.referenceNo;
  });
  var lookupToken = issueLookupToken_(allowedRefs);

  // Strip internal Drive IDs & direct Drive URLs from public response
  var publicRecords = limited.map(function (r) {
    return {
      referenceNo: r.referenceNo,
      submissionDate: r.submissionDate,
      teacherName: r.teacherName,
      mobileNumber: r.mobileNumber,
      emailId: r.emailId,
      gender: r.gender,
      category: r.category,
      teacherType: r.teacherType,
      otherTeacherType: r.otherTeacherType,
      udiseCode: r.udiseCode,
      schoolName: r.schoolName,
      block: r.block,
      submissionStatus: r.submissionStatus,
      adminRemarks: r.adminRemarks,
      lastUpdated: r.lastUpdated,
      problemDescription: r.problemDescription,
      problemType: r.problemType,
      hasScreenshot: Boolean(r.screenshotFileId),
    };
  });

  return {
    success: true,
    data: {
      reports: publicRecords,
      lookupToken: lookupToken,
    },
  };
}

/**
 * Streams a private screenshot for a report previously verified by lookupPublicReports_.
 * Resolves the Drive fileId exclusively from Google Sheets (never trusts client fileId).
 */
function getPublicReportScreenshot_(payload) {
  var referenceNo = String((payload && payload.referenceNo) || '').trim().toUpperCase();
  var lookupToken = String((payload && payload.lookupToken) || '').trim();

  if (!/^PTN-\d{4}-\d{6}$/.test(referenceNo) || !lookupToken) {
    return {
      success: false,
      code: 'UNAUTHORIZED',
      error: 'Lookup session expired. Please search for your report again.',
    };
  }

  if (!verifyLookupTokenForRef_(lookupToken, referenceNo)) {
    return {
      success: false,
      code: 'UNAUTHORIZED',
      error: 'Lookup session expired or invalid. Please search for your report again.',
    };
  }

  var rateCheck = checkPublicScreenshotRateLimit_(referenceNo);
  if (!rateCheck.allowed) {
    return {
      success: false,
      code: 'RATE_LIMITED',
      error: rateCheck.error,
    };
  }

  var allReports = getAllReports_();
  var found = null;
  for (var i = 0; i < allReports.length; i++) {
    if (String(allReports[i].referenceNo || '').toUpperCase() === referenceNo) {
      found = allReports[i];
      break;
    }
  }

  if (!found || !found.screenshotFileId) {
    return {
      success: false,
      code: 'NOT_FOUND',
      error: 'Screenshot not available for this report.',
    };
  }

  return getPublicScreenshotByFileId_(found.screenshotFileId);
}
