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
    screenshotFileId: String(row[12] || ''),
    submissionStatus: String(row[13] || 'Pending'),
    adminRemarks: String(row[14] || ''),
    lastUpdated: row[15] instanceof Date ? row[15].toISOString() : String(row[15] || ''),
    problemDescription: String(row[16] || ''),
  };
}

function getAllReports_() {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(SHEET_NAMES.REPORTS);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var colCount = Math.max(17, sheet.getLastColumn());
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
        r.problemDescription.toLowerCase().indexOf(q) !== -1;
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

function updateReportStatus(referenceNo, newStatus, adminRemarks, adminEmail) {
  var target = String(referenceNo || '').trim();
  var status = String(newStatus || '').trim();
  var remarks = sanitizeText_(adminRemarks, 1000);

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

    var colCount = Math.max(17, sheet.getLastColumn());
    var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, colCount).getValues();
    for (var i = 0; i < values.length; i++) {
      if (String(values[i][0]) === target) {
        var rowIndex = i + 2;
        var prevStatus = String(values[i][13] || 'Pending');
        var nowIso = new Date().toISOString();

        sheet.getRange(rowIndex, 14).setValue(status);
        sheet.getRange(rowIndex, 15).setValue(escapeFormulaCell_(remarks));
        sheet.getRange(rowIndex, 16).setValue(nowIso);

        logAdminAction(
          adminEmail,
          'UPDATE_STATUS',
          target,
          'Status changed: ' + prevStatus + ' -> ' + status + '. Remarks updated.'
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
