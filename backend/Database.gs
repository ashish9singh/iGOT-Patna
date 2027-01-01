/**
 * Patna District Teacher & Staff Issue Reporting Portal
 * Google Sheets Database Layer
 *
 * File: backend/Database.gs
 */

var SHEET_NAMES = {
  REPORTS: 'Teacher_Reports',
  LOGS: 'Admin_Logs',
  SETTINGS: 'Settings',
  BLOCKS: 'Block_Master',
  DASHBOARD: 'Dashboard_Data',
  USERS: 'Admin_Users',
};

var REPORT_HEADERS = [
  'Reference_No',
  'Submission_Date',
  'Teacher_Name',
  'Mobile_Number',
  'Email_ID',
  'Gender',
  'Category',
  'Teacher_Type',
  'Other_Teacher_Type',
  'UDISE_Code',
  'School_Name',
  'Block',
  'Screenshot_File_ID',
  'Submission_Status',
  'Admin_Remarks',
  'Last_Updated',
  'Problem_Description',
  'Problem_Type',
  'Screenshot_Link',
];

var LOG_HEADERS = ['Timestamp', 'Admin_Email', 'Action', 'Reference_No', 'Details'];

var SETTINGS_HEADERS = ['Setting_Key', 'Setting_Value', 'Description'];

var BLOCK_HEADERS = ['Block_Code', 'Block_Name', 'District', 'State', 'Active'];

var USER_HEADERS = [
  'Username',
  'Display_Name',
  'Role',
  'Password_Salt',
  'Password_Hash',
  'Permissions_JSON',
  'Active',
  'Created_By',
  'Created_At',
  'Updated_At',
];

var OFFICIAL_PATNA_BLOCKS = [
  'Athmalgola',
  'Bakhtiyarpur',
  'Barh',
  'Belchhi',
  'Bihta',
  'Bikram',
  'Danapur',
  'Daniyawan',
  'Dhanarua',
  'Dulhin Bazar',
  'Fatuha',
  'Ghoswari',
  'Khusrupur',
  'Maner',
  'Masaurhi',
  'Mokama',
  'Naubatpur',
  'Paliganj',
  'Pandarak',
  'Patna Sadar',
  'Phulwari Sharif',
  'Punpun',
  'Sampatchak',
];

/**
 * Returns the bound private Spreadsheet configured via SPREADSHEET_ID.
 */
function getSpreadsheet_() {
  var props = PropertiesService.getScriptProperties();
  var spreadsheetId = String(props.getProperty('SPREADSHEET_ID') || '').trim();
  if (!spreadsheetId) {
    throw new Error('Server configuration missing: SPREADSHEET_ID is not set in Script Properties.');
  }
  return SpreadsheetApp.openById(spreadsheetId);
}

/**
 * Run this once manually in the Apps Script Editor to initialize all 5 sheets,
 * headers, official Patna district blocks, default settings, and Drive folders.
 */
function initialiseDatabase() {
  var ss = getSpreadsheet_();
  createRequiredSheets(ss);
  ensureDriveFolderHierarchy_();
  refreshDashboardDataSheet_();
  return { success: true, spreadsheetName: ss.getName() };
}

/**
 * Creates all required worksheets and enforces TEXT format on Mobile & UDISE columns.
 */
function createRequiredSheets(spreadsheet) {
  var ss = spreadsheet || getSpreadsheet_();

  // 1. Teacher_Reports
  var reportsSheet = ensureSheetWithHeaders_(ss, SHEET_NAMES.REPORTS, REPORT_HEADERS);
  // Ensure newly added columns (e.g. Q: Problem_Description) exist on older sheets
  if (reportsSheet.getLastColumn() < REPORT_HEADERS.length) {
    for (var col = reportsSheet.getLastColumn() + 1; col <= REPORT_HEADERS.length; col++) {
      var headerCell = reportsSheet.getRange(1, col);
      headerCell.setValue(REPORT_HEADERS[col - 1]);
      headerCell.setFontWeight('bold');
    }
  }
  // Columns D (4: Mobile_Number) and J (10: UDISE_Code) stored strictly as plain TEXT
  reportsSheet.getRange('D:D').setNumberFormat('@');
  reportsSheet.getRange('J:J').setNumberFormat('@');
  reportsSheet.setFrozenRows(1);

  // 2. Admin_Logs
  var logsSheet = ensureSheetWithHeaders_(ss, SHEET_NAMES.LOGS, LOG_HEADERS);
  logsSheet.setFrozenRows(1);

  // 3. Settings
  var settingsSheet = ensureSheetWithHeaders_(ss, SHEET_NAMES.SETTINGS, SETTINGS_HEADERS);
  settingsSheet.setFrozenRows(1);
  if (settingsSheet.getLastRow() === 1) {
    settingsSheet
      .getRange(2, 1, 5, 3)
      .setValues([
        ['PORTAL_NAME', 'Patna District Teacher & Staff Issue Reporting Portal', 'Display name'],
        ['DISTRICT', 'Patna', 'Official district scope'],
        ['REFERENCE_PREFIX', 'PTN', 'Prefix for generated reference numbers'],
        ['MAX_SCREENSHOT_MB', '5', 'Maximum permitted screenshot size'],
        ['DUPLICATE_WINDOW_MINUTES', '30', 'Window for duplicate report detection'],
      ]);
  }

  // 4. Block_Master (23 official Patna district blocks)
  var blockSheet = ensureSheetWithHeaders_(ss, SHEET_NAMES.BLOCKS, BLOCK_HEADERS);
  blockSheet.setFrozenRows(1);
  if (blockSheet.getLastRow() === 1) {
    var blockRows = OFFICIAL_PATNA_BLOCKS.map(function (name, idx) {
      var code = 'PTN-' + String(idx + 1).padStart(2, '0');
      return [code, name, 'Patna', 'Bihar', 'YES'];
    });
    blockSheet.getRange(2, 1, blockRows.length, 5).setValues(blockRows);
  }

  // 5. Dashboard_Data
  var dashSheet = ensureSheetWithHeaders_(ss, SHEET_NAMES.DASHBOARD, [
    'Metric',
    'Value',
    'Last_Refreshed',
  ]);
  dashSheet.setFrozenRows(1);

  // 6. Admin_Users (RBAC accounts created by Super Admin)
  var usersSheet = ensureSheetWithHeaders_(ss, SHEET_NAMES.USERS, USER_HEADERS);
  usersSheet.setFrozenRows(1);
}

function ensureUsersSheet_(ss) {
  var spreadsheet = ss || getSpreadsheet_();
  var sheet = ensureSheetWithHeaders_(spreadsheet, SHEET_NAMES.USERS, USER_HEADERS);
  sheet.setFrozenRows(1);
  return sheet;
}

function ensureSheetWithHeaders_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sheet;
}

/**
 * Generates an atomic sequential reference number in PTN-YYYY-000001 format.
 * Must always be called while holding LockService.getScriptLock().
 */
function generateReferenceNumber() {
  var props = PropertiesService.getScriptProperties();
  var year = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy');
  var seqKey = 'REF_SEQ_' + year;
  var current = parseInt(props.getProperty(seqKey) || '0', 10);

  if (isNaN(current) || current < 0) {
    current = 0;
  }

  // Cross-check existing sheet highest number for this year to prevent drift
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(SHEET_NAMES.REPORTS);
  if (sheet && sheet.getLastRow() > 1) {
    var refs = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
    var prefix = 'PTN-' + year + '-';
    for (var i = 0; i < refs.length; i++) {
      var val = String(refs[i][0] || '');
      if (val.indexOf(prefix) === 0) {
        var num = parseInt(val.substring(prefix.length), 10);
        if (!isNaN(num) && num > current) {
          current = num;
        }
      }
    }
  }

  var next = current + 1;
  props.setProperty(seqKey, String(next));
  return 'PTN-' + year + '-' + String(next).padStart(6, '0');
}

/**
 * Detects duplicate submissions within DUPLICATE_WINDOW_MINUTES for the same
 * Mobile_Number + UDISE_Code + Teacher_Type.
 */
function preventDuplicateSubmission(data) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(SHEET_NAMES.REPORTS);
  if (!sheet || sheet.getLastRow() <= 1) {
    return { isDuplicate: false };
  }

  var props = PropertiesService.getScriptProperties();
  var windowMinutes = parseInt(props.getProperty('DUPLICATE_WINDOW_MINUTES') || '30', 10);
  if (isNaN(windowMinutes) || windowMinutes < 1) windowMinutes = 30;
  var cutoffMs = Date.now() - windowMinutes * 60 * 1000;

  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 10).getValues();
  for (var i = rows.length - 1; i >= 0; i--) {
    var refNo = String(rows[i][0] || '');
    var submittedAt = rows[i][1];
    var mobile = String(rows[i][3] || '').replace(/^'/, '');
    var teacherType = String(rows[i][7] || '');
    var udise = String(rows[i][9] || '').replace(/^'/, '');

    var submittedMs = submittedAt instanceof Date ? submittedAt.getTime() : Date.parse(String(submittedAt));
    if (!isNaN(submittedMs) && submittedMs < cutoffMs) {
      break;
    }

    if (
      mobile === data.mobileNumber &&
      udise === data.udiseCode &&
      teacherType === data.teacherType
    ) {
      return {
        isDuplicate: true,
        existingReferenceNo: refNo,
      };
    }
  }

  return { isDuplicate: false };
}

/**
 * Inserts a validated teacher report into Teacher_Reports.
 * Escapes formula-leading characters and stores Mobile/UDISE as explicit TEXT.
 */
function saveTeacherReport(data, referenceNo, screenshotFileId) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(SHEET_NAMES.REPORTS);
  if (!sheet) {
    createRequiredSheets(ss);
    sheet = ss.getSheetByName(SHEET_NAMES.REPORTS);
  }

  var nowIso = new Date().toISOString();

  var driveViewUrl = screenshotFileId
    ? 'https://drive.google.com/file/d/' + encodeURIComponent(screenshotFileId) + '/view'
    : '';

  var rowValues = [
    referenceNo,
    nowIso,
    escapeFormulaCell_(data.teacherName),
    "'" + data.mobileNumber, // Leading apostrophe guarantees TEXT storage in Sheets
    escapeFormulaCell_(data.emailId),
    data.gender,
    data.category,
    data.teacherType,
    escapeFormulaCell_(data.otherTeacherType || ''),
    "'" + data.udiseCode, // Leading apostrophe guarantees TEXT storage in Sheets
    escapeFormulaCell_(data.schoolName),
    escapeFormulaCell_(data.block),
    screenshotFileId,
    'Pending',
    '',
    nowIso,
    escapeFormulaCell_(data.problemDescription || ''),
    escapeFormulaCell_(data.problemType || ''),
    driveViewUrl,
  ];

  if (sheet.getLastColumn() < REPORT_HEADERS.length) {
    for (var col = sheet.getLastColumn() + 1; col <= REPORT_HEADERS.length; col++) {
      sheet.getRange(1, col).setValue(REPORT_HEADERS[col - 1]).setFontWeight('bold');
    }
  }

  var nextRow = sheet.getLastRow() + 1;
  sheet.getRange(nextRow, 4).setNumberFormat('@');
  sheet.getRange(nextRow, 10).setNumberFormat('@');
  sheet.getRange(nextRow, 1, 1, rowValues.length).setValues([rowValues]);

  return {
    referenceNo: referenceNo,
    submissionDate: nowIso,
    submissionStatus: 'Pending',
  };
}

/**
 * Appends an immutable audit entry to Admin_Logs.
 */
function logAdminAction(adminEmail, action, referenceNo, details) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(SHEET_NAMES.LOGS);
  if (!sheet) {
    createRequiredSheets(ss);
    sheet = ss.getSheetByName(SHEET_NAMES.LOGS);
  }

  sheet.appendRow([
    new Date().toISOString(),
    escapeFormulaCell_(adminEmail),
    escapeFormulaCell_(action),
    escapeFormulaCell_(referenceNo || 'SYSTEM'),
    escapeFormulaCell_(String(details || '').slice(0, 500)),
  ]);
}

/**
 * Updates the Dashboard_Data worksheet with current counts.
 */
function refreshDashboardDataSheet_() {
  var ss = getSpreadsheet_();
  var dashSheet = ss.getSheetByName(SHEET_NAMES.DASHBOARD);
  if (!dashSheet) return;

  var stats = computeReportStats_();
  var nowIso = new Date().toISOString();

  var rows = [
    ['Total_Reports', stats.totalReports, nowIso],
    ['Pending', stats.pending, nowIso],
    ['Under_Review', stats.underReview, nowIso],
    ['Resolved', stats.resolved, nowIso],
    ['Rejected', stats.rejected, nowIso],
  ];

  dashSheet.getRange(2, 1, Math.max(dashSheet.getLastRow() - 1, 5), 3).clearContent();
  dashSheet.getRange(2, 1, rows.length, 3).setValues(rows);
}
