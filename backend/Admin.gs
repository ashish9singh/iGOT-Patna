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

function resetAdminUserPassword_(payload, actor) {
  var username = sanitizeText_(payload && payload.username, 40);
  var newPassword = String((payload && payload.newPassword) || '');
  if (newPassword.length < 8) {
    return { success: false, error: 'New password must be at least 8 characters long.' };
  }
  var primary = getPrimarySuperAdminUsername_();
  if (primary && primary.toLowerCase() === username.toLowerCase()) {
    return { success: false, error: 'Update Primary Super Admin password in Script Properties.' };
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
