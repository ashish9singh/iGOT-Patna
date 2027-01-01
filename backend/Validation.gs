/**
 * Patna District Teacher & Staff Issue Reporting Portal
 * Server-Side Input Validation & Binary File Signature Verification
 *
 * File: backend/Validation.gs
 */

var ALLOWED_GENDERS = ['Male', 'Female', 'Other', "Don't wish to specify"];
var ALLOWED_CATEGORIES = ['GEN', 'SC', 'ST', 'OBC', 'EBC'];
var ALLOWED_TEACHER_TYPES = [
  'TRE-1',
  'TRE-2',
  'TRE-3',
  'Exclusive-1',
  'Exclusive-2',
  'Exclusive-3',
  'Niyojit',
  'Other',
];
var ALLOWED_SCREENSHOT_MIMES = ['image/png', 'image/jpeg', 'image/webp'];
var MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;

var PRESERVED_ABBREVS = {
  GPS: true, GMS: true, GHS: true, GSSS: true, UMS: true, UHS: true, UPS: true,
  PS: true, MS: true, HS: true, SSS: true, SS: true, KGBV: true,
  SC: true, ST: true, OBC: true, EBC: true, GEN: true,
  BPSC: true, TRE: true, DIET: true, BRC: true, CRC: true, BRP: true,
  DEO: true, DPO: true, BEO: true, PM: true, CM: true, NPS: true,
  UDISE: true, DAV: true, KV: true, JNV: true, NCERT: true, SCERT: true,
  II: true, III: true, IV: true, VI: true, VII: true, VIII: true, IX: true, XI: true, XII: true,
};

var MINOR_WORDS = { of: true, and: true, in: true, at: true, to: true, for: true, the: true, by: true };

/**
 * Fully validates and normalizes all submission fields and the screenshot payload.
 */
function validateSubmission(payload) {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, error: 'Missing submission data.' };
  }

  var teacherName = sanitizeText_(payload.teacherName, 120);
  var mobileNumber = String(payload.mobileNumber || '').replace(/\D/g, '');
  var emailId = String(payload.emailId || '').trim().toLowerCase();
  var gender = String(payload.gender || '').trim();
  var category = String(payload.category || '').trim();
  var teacherType = String(payload.teacherType || '').trim();
  var otherTeacherType = sanitizeText_(payload.otherTeacherType, 80);
  var udiseCode = String(payload.udiseCode || '').replace(/\D/g, '');
  var schoolName = toProperCasePreservingAbbreviations_(sanitizeText_(payload.schoolName, 160));
  var block = toProperCasePreservingAbbreviations_(sanitizeText_(payload.block, 80));
  var problemDescription = sanitizeText_(payload.problemDescription, 1000);
  var problemType = sanitizeText_(payload.problemType, 200);

  if (!teacherName || teacherName.length < 2 || teacherName.length > 100) {
    return { valid: false, error: 'Teacher / Staff Name is required (2–100 characters).' };
  }

  if (!/^[6-9][0-9]{9}$/.test(mobileNumber)) {
    return {
      valid: false,
      error: 'Mobile Number must be exactly 10 digits starting with 6, 7, 8, or 9.',
    };
  }

  var emailRegex = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
  if (!emailId || emailId.length > 120 || !emailRegex.test(emailId)) {
    return { valid: false, error: 'Please provide a valid Email ID.' };
  }

  if (ALLOWED_GENDERS.indexOf(gender) === -1) {
    return { valid: false, error: 'Invalid Gender selection.' };
  }

  if (ALLOWED_CATEGORIES.indexOf(category) === -1) {
    return { valid: false, error: 'Invalid Category selection.' };
  }

  if (ALLOWED_TEACHER_TYPES.indexOf(teacherType) === -1) {
    return { valid: false, error: 'Invalid Teacher Type selection.' };
  }

  if (teacherType === 'Other' && !otherTeacherType) {
    return { valid: false, error: 'Please specify your Teacher Type when selecting Other.' };
  }

  if (!/^1028[0-9]{7}$/.test(udiseCode)) {
    return {
      valid: false,
      error: 'UDISE Code must be 11 digits starting with 1028 (Patna district).',
    };
  }

  if (!schoolName || schoolName.length < 3) {
    return { valid: false, error: 'School Name is required.' };
  }

  if (!block || block.length < 2) {
    return { valid: false, error: 'Block name is required.' };
  }

  // Validate mandatory screenshot & magic bytes
  var shot = payload.screenshot;
  if (!shot || typeof shot !== 'object' || !shot.base64Data) {
    return { valid: false, error: 'A problem/error screenshot is mandatory.' };
  }

  var base64 = String(shot.base64Data).trim();
  if (base64.length > Math.ceil(MAX_SCREENSHOT_BYTES * 1.4)) {
    return { valid: false, error: 'Screenshot exceeds the 5 MB limit.' };
  }

  var bytes;
  try {
    bytes = Utilities.base64Decode(base64);
  } catch (err) {
    return { valid: false, error: 'Screenshot encoding is invalid.' };
  }

  if (!bytes || bytes.length === 0) {
    return { valid: false, error: 'Uploaded screenshot file is empty.' };
  }

  if (bytes.length > MAX_SCREENSHOT_BYTES) {
    return { valid: false, error: 'Screenshot file exceeds the maximum 5 MB limit.' };
  }

  var detectedMime = detectImageMimeFromBytes_(bytes);
  if (!detectedMime || ALLOWED_SCREENSHOT_MIMES.indexOf(detectedMime) === -1) {
    return {
      valid: false,
      error: 'Rejected: File binary signature does not match a valid PNG, JPEG, or WEBP image.',
    };
  }

  var declaredMime = String(shot.mimeType || '').toLowerCase();
  if (declaredMime && declaredMime !== detectedMime) {
    return {
      valid: false,
      error: 'Rejected: Declared MIME type does not match actual image content.',
    };
  }

  var safeExt = detectedMime === 'image/png' ? 'png' : detectedMime === 'image/webp' ? 'webp' : 'jpg';

  return {
    valid: true,
    data: {
      teacherName: teacherName,
      mobileNumber: mobileNumber,
      emailId: emailId,
      gender: gender,
      category: category,
      teacherType: teacherType,
      otherTeacherType: teacherType === 'Other' ? otherTeacherType : '',
      udiseCode: udiseCode,
      schoolName: schoolName,
      block: block,
      problemDescription: problemDescription,
      problemType: problemType,
    },
    screenshot: {
      bytes: bytes,
      mimeType: detectedMime,
      extension: safeExt,
    },
  };
}

/**
 * Inspects signed byte array returned by Utilities.base64Decode().
 */
function detectImageMimeFromBytes_(bytes) {
  if (!bytes || bytes.length < 12) return null;
  var u = function (i) {
    return bytes[i] & 0xff;
  };

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    u(0) === 0x89 && u(1) === 0x50 && u(2) === 0x4e && u(3) === 0x47 &&
    u(4) === 0x0d && u(5) === 0x0a && u(6) === 0x1a && u(7) === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (u(0) === 0xff && u(1) === 0xd8 && u(2) === 0xff) {
    return 'image/jpeg';
  }

  // WEBP: "RIFF" ???? "WEBP"
  if (
    u(0) === 0x52 && u(1) === 0x49 && u(2) === 0x46 && u(3) === 0x46 &&
    u(8) === 0x57 && u(9) === 0x45 && u(10) === 0x42 && u(11) === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

function sanitizeText_(value, maxLength) {
  var cleaned = String(value || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.substring(0, maxLength || 200);
}

function toProperCasePreservingAbbreviations_(input) {
  if (!input) return '';
  return input
    .split(' ')
    .map(function (word, idx) {
      if (word.indexOf('/') !== -1) {
        return word.split('/').map(function (p) { return formatToken_(p, idx === 0); }).join('/');
      }
      if (word.indexOf('-') !== -1) {
        return word.split('-').map(function (p) { return formatToken_(p, idx === 0); }).join('-');
      }
      return formatToken_(word, idx === 0);
    })
    .join(' ');
}

function formatToken_(token, isFirst) {
  if (!token) return '';
  var upper = token.toUpperCase();
  if (PRESERVED_ABBREVS[upper]) return upper;
  if (/^([a-zA-Z]\.){2,}$/.test(token)) return upper;
  if (/^[0-9+]+$/.test(token)) return token;
  var lower = token.toLowerCase();
  if (!isFirst && MINOR_WORDS[lower]) return lower;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}
