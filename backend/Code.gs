/**
 * Patna District Teacher & Staff Issue Reporting Portal
 * Google Apps Script Web App Entry Point
 *
 * File: backend/Code.gs
 *
 * NOTE: Configure all confidential secrets inside:
 *   Project Settings -> Script Properties
 * Required properties:
 *   - SPREADSHEET_ID
 *   - DRIVE_ROOT_FOLDER_ID
 *   - TURNSTILE_SECRET_KEY
 *   - ADMIN_USERNAME          (single admin username, e.g. Ashish1)
 *   - ADMIN_EMAIL_ALLOWLIST   (optional comma-separated lowercase admin emails)
 *   - ADMIN_ACCESS_HASH       (lowercase SHA-256 hex digest of admin password)
 *   - ADMIN_SESSION_SECRET    (random 64-char hex string)
 * Optional properties:
 *   - RATE_LIMIT_MAX_PER_HOUR (default: 10)
 *   - DUPLICATE_WINDOW_MINUTES (default: 30)
 */

var MAX_REQUEST_BYTES = 8 * 1024 * 1024; // ~5 MB binary image encoded as base64 + JSON envelope

/**
 * Health check endpoint (returns no sensitive database or configuration data).
 */
function doGet() {
  return buildJsonResponse({
    success: true,
    data: {
      service: 'Patna District Teacher & Staff Issue Reporting Portal API',
      status: 'operational',
    },
  });
}

/**
 * Primary POST router for public submissions and authenticated admin actions.
 * Never trusts client-side validation or CORS as an authentication boundary.
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return buildJsonResponse({
        success: false,
        code: 'EMPTY_BODY',
        error: 'Request payload is missing.',
      });
    }

    var rawBody = e.postData.contents;
    if (rawBody.length > MAX_REQUEST_BYTES) {
      return buildJsonResponse({
        success: false,
        code: 'PAYLOAD_TOO_LARGE',
        error: 'Request exceeds the maximum permitted payload size.',
      });
    }

    var request;
    try {
      request = JSON.parse(rawBody);
    } catch (parseErr) {
      return buildJsonResponse({
        success: false,
        code: 'INVALID_JSON',
        error: 'Malformed JSON request body.',
      });
    }

    var action = String(request.action || '').trim();
    var payload = request.payload || {};
    var sessionToken = String(request.sessionToken || '').trim();

    switch (action) {
      // ---------------- PUBLIC ENDPOINTS ----------------
      case 'submitReport':
        return handlePublicSubmission_(payload);

      case 'lookupPublicReports':
        return buildJsonResponse(lookupPublicReports_(payload));

      case 'getPublicReportScreenshot':
        return buildJsonResponse(getPublicReportScreenshot_(payload));

      // ---------------- ADMIN AUTH ----------------
      case 'adminLogin':
        return buildJsonResponse(authenticateAdmin_(payload));

      case 'adminLogout':
        revokeAdminSession_(sessionToken);
        return buildJsonResponse({ success: true, data: true });

      // ---------------- PROTECTED ADMIN ENDPOINTS ----------------
      case 'getDashboardStatistics': {
        var statsAdmin = requireAdminSession_(sessionToken);
        return buildJsonResponse({
          success: true,
          data: getDashboardStatistics(statsAdmin),
        });
      }

      case 'searchReports': {
        var searchAdmin = requirePermission_(sessionToken, 'view_reports');
        return buildJsonResponse({
          success: true,
          data: searchReports(payload, searchAdmin),
        });
      }

      case 'getReportDetails': {
        var detailAdmin = requirePermission_(sessionToken, 'view_reports');
        return buildJsonResponse(getReportDetails(payload.referenceNo, detailAdmin));
      }

      case 'getSecureScreenshot': {
        var shotAdmin = requirePermission_(sessionToken, 'view_screenshots');
        return buildJsonResponse(
          generateSecureScreenshotAccess(payload.fileId, payload.referenceNo, shotAdmin)
        );
      }

      case 'updateReportStatus': {
        var updateAdmin = requirePermission_(sessionToken, 'update_status');
        return buildJsonResponse(
          updateReportStatus(
            payload.referenceNo,
            payload.status,
            payload.adminRemarks,
            updateAdmin,
            payload.problemType
          )
        );
      }

      case 'exportReports': {
        var exportAdmin = requirePermission_(sessionToken, 'export_csv');
        return buildJsonResponse(exportReports(payload, exportAdmin));
      }

      case 'getAuditLogs': {
        requirePermission_(sessionToken, 'view_logs');
        return buildJsonResponse({
          success: true,
          data: getAuditLogs_(),
        });
      }

      // ---------------- SUPER ADMIN USER MANAGEMENT ----------------
      case 'listAdminUsers': {
        requirePermission_(sessionToken, 'manage_users');
        return buildJsonResponse(listAdminUsers_());
      }

      case 'createAdminUser': {
        var createActor = requirePermission_(sessionToken, 'manage_users');
        return buildJsonResponse(createAdminUser_(payload, createActor));
      }

      case 'updateAdminUser': {
        var updateActor = requirePermission_(sessionToken, 'manage_users');
        return buildJsonResponse(updateAdminUser_(payload, updateActor));
      }

      case 'resetAdminUserPassword': {
        var resetSession = requirePermissionObj_(sessionToken, 'manage_users');
        return buildJsonResponse(resetAdminUserPassword_(payload, resetSession));
      }

      case 'deleteAdminUser': {
        var deleteActor = requirePermission_(sessionToken, 'manage_users');
        return buildJsonResponse(deleteAdminUser_(payload, deleteActor));
      }

      default:
        return buildJsonResponse({
          success: false,
          code: 'UNKNOWN_ACTION',
          error: 'Unsupported API action.',
        });
    }
  } catch (err) {
    var message = err && err.message ? String(err.message) : 'Unexpected server error.';
    var code = err && err.code ? String(err.code) : 'SERVER_ERROR';
    return buildJsonResponse({
      success: false,
      code: code,
      error: message,
    });
  }
}

/**
 * Handles the complete atomic public report submission pipeline:
 * 1. Rate limiting
 * 2. Cloudflare Turnstile verification
 * 3. Server-side field + binary image signature validation
 * 4. Duplicate submission detection
 * 5. Private Google Drive upload (UUID filename, no public sharing)
 * 6. LockService-protected reference number generation & Google Sheets insertion
 */
function handlePublicSubmission_(payload) {
  // 1. Validate fields & binary image signature first (fast fail before external calls)
  var validation = validateSubmission(payload);
  if (!validation.valid) {
    return buildJsonResponse({
      success: false,
      code: 'VALIDATION_FAILED',
      error: validation.error,
    });
  }

  var normalized = validation.data;

  // 2. Enforce rate limiting keyed by mobile number + email digest
  var rateCheck = checkSubmissionRateLimit_(normalized.mobileNumber, normalized.emailId);
  if (!rateCheck.allowed) {
    return buildJsonResponse({
      success: false,
      code: 'RATE_LIMITED',
      error: rateCheck.error,
    });
  }

  // 3. Verify Cloudflare Turnstile token on backend
  var turnstile = verifyTurnstile(payload.turnstileToken, 'submit_report');
  if (!turnstile.success) {
    return buildJsonResponse({
      success: false,
      code: 'TURNSTILE_FAILED',
      error: turnstile.error,
    });
  }

  // 4. Acquire script lock to prevent duplicate reference numbers & race conditions
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return buildJsonResponse({
      success: false,
      code: 'LOCK_BUSY',
      error: 'The portal is currently processing another submission. Please retry in a few seconds.',
    });
  }

  var uploadedFileId = null;
  try {
    // 5. Duplicate submission check inside lock
    var dup = preventDuplicateSubmission(normalized);
    if (dup.isDuplicate) {
      return buildJsonResponse({
        success: false,
        code: 'DUPLICATE_SUBMISSION',
        error:
          'A similar report (' +
          dup.existingReferenceNo +
          ') was already submitted recently for this mobile number and UDISE code.',
      });
    }

    // 6. Upload validated screenshot to private Google Drive folder
    var upload = uploadScreenshot(validation.screenshot);
    uploadedFileId = upload.fileId;

    // 7. Generate unique PTN-YYYY-000001 reference number & insert into Google Sheets
    var referenceNo = generateReferenceNumber();
    var saved = saveTeacherReport(normalized, referenceNo, uploadedFileId);

    // 8. Record rate-limit bucket hit & refresh dashboard summary sheet
    recordRateLimitHit_(normalized.mobileNumber, normalized.emailId);
    refreshDashboardDataSheet_();

    return buildJsonResponse({
      success: true,
      data: {
        referenceNo: saved.referenceNo,
        submissionDate: saved.submissionDate,
        status: saved.submissionStatus,
      },
    });
  } catch (err) {
    // Roll back orphan private screenshot if DB write fails after Drive upload
    if (uploadedFileId) {
      try {
        DriveApp.getFileById(uploadedFileId).setTrashed(true);
      } catch (cleanupErr) {
        Logger.log('Cleanup warning for orphan file ' + uploadedFileId + ': ' + cleanupErr);
      }
    }
    throw err;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Returns structured JSON output using ContentService.
 */
function buildJsonResponse(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * Run this manually in the Apps Script Editor after setting Script Properties
 * to verify your Spreadsheet ID, Drive Folder ID, and required keys (never logs secret values).
 */
function verifySetup() {
  var props = PropertiesService.getScriptProperties();
  var required = [
    'SPREADSHEET_ID',
    'DRIVE_ROOT_FOLDER_ID',
    'TURNSTILE_SECRET_KEY',
    'ADMIN_ACCESS_HASH',
    'ADMIN_SESSION_SECRET',
  ];

  var report = {
    propertiesPresent: {},
    adminIdentityConfigured: Boolean(
      props.getProperty('ADMIN_USERNAME') || props.getProperty('ADMIN_EMAIL_ALLOWLIST')
    ),
    spreadsheetAccess: false,
    driveFolderAccess: false,
  };

  required.forEach(function (key) {
    report.propertiesPresent[key] = Boolean(String(props.getProperty(key) || '').trim());
  });

  try {
    var ss = getSpreadsheet_();
    report.spreadsheetAccess = Boolean(ss.getName());
  } catch (err) {
    report.spreadsheetError = err && err.message ? err.message : String(err);
  }

  try {
    var folder = getDriveRootFolder_();
    report.driveFolderAccess = Boolean(folder.getName());
  } catch (err) {
    report.driveFolderError = err && err.message ? err.message : String(err);
  }

  Logger.log(JSON.stringify(report, null, 2));
  return report;
}
