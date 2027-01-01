/**
 * Patna District Teacher & Staff Issue Reporting Portal
 * Private Google Drive Storage Layer
 *
 * File: backend/Storage.gs
 *
 * Folder hierarchy inside private root folder Teacher_Reporting_Portal:
 *   Screenshots/YYYY/MM/<random-uuid>.<ext>
 *   Reports_Backup/
 *   Exported_Reports/
 *
 * Sharing is NEVER made public. Only authorized administrators may fetch
 * screenshot bytes through generateSecureScreenshotAccess().
 */

function getDriveRootFolder_() {
  var props = PropertiesService.getScriptProperties();
  var folderId = String(props.getProperty('DRIVE_ROOT_FOLDER_ID') || '').trim();
  if (!folderId) {
    throw new Error('Server configuration missing: DRIVE_ROOT_FOLDER_ID is not set in Script Properties.');
  }
  return DriveApp.getFolderById(folderId);
}

function ensureSubfolder_(parent, name) {
  var existing = parent.getFoldersByName(name);
  if (existing.hasNext()) {
    return existing.next();
  }
  return parent.createFolder(name);
}

function ensureDriveFolderHierarchy_() {
  var root = getDriveRootFolder_();
  ensureSubfolder_(root, 'Screenshots');
  ensureSubfolder_(root, 'Reports_Backup');
  ensureSubfolder_(root, 'Exported_Reports');
  return root;
}

/**
 * Stores a validated screenshot inside Teacher_Reporting_Portal/Screenshots/YYYY/MM/
 * using a random UUID filename and keeps sharing strictly private.
 */
function uploadScreenshot(validatedScreenshot) {
  var root = ensureDriveFolderHierarchy_();
  var screenshotsRoot = ensureSubfolder_(root, 'Screenshots');

  var now = new Date();
  var yearFolderName = Utilities.formatDate(now, 'Asia/Kolkata', 'yyyy');
  var monthFolderName = Utilities.formatDate(now, 'Asia/Kolkata', 'MM');

  var yearFolder = ensureSubfolder_(screenshotsRoot, yearFolderName);
  var monthFolder = ensureSubfolder_(yearFolder, monthFolderName);

  var uuid = Utilities.getUuid();
  var filename = uuid + '.' + validatedScreenshot.extension;
  var blob = Utilities.newBlob(
    validatedScreenshot.bytes,
    validatedScreenshot.mimeType,
    filename
  );

  var file = monthFolder.createFile(blob);
  // Explicitly enforce private-only access (no anyone-with-link sharing)
  file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);

  return {
    fileId: file.getId(),
    fileName: 'Screenshots/' + yearFolderName + '/' + monthFolderName + '/' + filename,
  };
}

/**
 * Returns screenshot bytes as a controlled base64 data URL exclusively to
 * authenticated administrators and writes an audit entry to Admin_Logs.
 */
function generateSecureScreenshotAccess(fileId, referenceNo, adminEmail) {
  var cleanedId = String(fileId || '').trim();
  if (!cleanedId || !/^[a-zA-Z0-9_-]{10,80}$/.test(cleanedId)) {
    return { success: false, error: 'Invalid screenshot file identifier.' };
  }

  // Ensure requested fileId actually belongs to a record inside Teacher_Reporting_Portal
  var file;
  try {
    file = DriveApp.getFileById(cleanedId);
  } catch (err) {
    return { success: false, error: 'Screenshot file not found in private storage.' };
  }

  if (!isDescendantOfRoot_(file)) {
    logAdminAction(
      adminEmail,
      'BLOCKED_FILE_ACCESS',
      referenceNo || 'UNKNOWN',
      'Rejected access to Drive file outside portal root folder.'
    );
    return { success: false, error: 'Access denied: File is outside portal storage.' };
  }

  var blob = file.getBlob();
  var mimeType = blob.getContentType();
  var base64Data = Utilities.base64Encode(blob.getBytes());

  logAdminAction(
    adminEmail,
    'VIEW_SCREENSHOT',
    referenceNo || 'UNKNOWN',
    'Viewed private screenshot ' + file.getName()
  );

  return {
    success: true,
    data: {
      dataUrl: 'data:' + mimeType + ';base64,' + base64Data,
      mimeType: mimeType,
      fileName: file.getName(),
    },
  };
}

/**
 * Reads a strictly root-confined private screenshot for a verified self-service
 * report lookup (caller must already have validated the scoped lookupToken and
 * resolved fileId from the authoritative Teacher_Reports row).
 */
function getPublicScreenshotByFileId_(fileId) {
  var cleanedId = String(fileId || '').trim();
  if (!cleanedId || !/^[a-zA-Z0-9_-]{10,80}$/.test(cleanedId)) {
    return { success: false, error: 'Invalid screenshot reference.' };
  }

  var file;
  try {
    file = DriveApp.getFileById(cleanedId);
  } catch (err) {
    return { success: false, error: 'Screenshot file is currently unavailable.' };
  }

  if (!isDescendantOfRoot_(file)) {
    return { success: false, error: 'Access denied: File is outside portal storage.' };
  }

  var blob = file.getBlob();
  var mimeType = blob.getContentType();
  var base64Data = Utilities.base64Encode(blob.getBytes());

  return {
    success: true,
    data: {
      dataUrl: 'data:' + mimeType + ';base64,' + base64Data,
      mimeType: mimeType,
      fileName: file.getName(),
    },
  };
}

function isDescendantOfRoot_(file) {
  var rootId = getDriveRootFolder_().getId();
  var queue = [];
  var parents = file.getParents();
  while (parents.hasNext()) {
    queue.push(parents.next());
  }

  var depth = 0;
  while (queue.length > 0 && depth < 10) {
    var folder = queue.shift();
    if (folder.getId() === rootId) return true;
    var nextParents = folder.getParents();
    while (nextParents.hasNext()) {
      queue.push(nextParents.next());
    }
    depth += 1;
  }
  return false;
}
