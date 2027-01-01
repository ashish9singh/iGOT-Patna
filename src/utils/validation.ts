import {
  CATEGORY_OPTIONS,
  GENDER_OPTIONS,
  TEACHER_TYPE_OPTIONS,
  type ReportFormValues,
  type SubmissionFormErrors,
  type ValidatedScreenshot,
} from '../types/portal';
import { sanitizePlainText, toProperCasePreservingAbbreviations } from './formatting';

export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp']);
export const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export const MOBILE_REGEX = /^[6-9][0-9]{9}$/;
export const EMAIL_REGEX = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
export const UDISE_REGEX = /^1028[0-9]{7}$/;

/**
 * Detects actual image MIME type by inspecting binary file header (magic bytes)
 * rather than trusting file extension or browser-supplied Content-Type alone.
 */
export function detectImageMimeFromBytes(
  bytes: Uint8Array,
): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // WEBP: "RIFF" ???? "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

/**
 * Verifies a screenshot file is actually a valid PNG, JPEG, or WEBP image,
 * checks file size, inspects magic bytes, confirms the image can be decoded
 * by the browser (catching truncated or polyglot files), and computes SHA-256.
 */
export async function validateScreenshotFile(
  file: File,
  language: 'hi' | 'en' = 'hi',
): Promise<{ ok: true; value: ValidatedScreenshot } | { ok: false; error: string }> {
  const isHi = language === 'hi';

  if (!file) {
    return {
      ok: false,
      error: isHi ? 'कृपया अपलोड करने के लिए एक स्क्रीनशॉट चुनें।' : 'Please select a screenshot image to upload.',
    };
  }

  if (file.size === 0) {
    return {
      ok: false,
      error: isHi ? 'चुनी गई फ़ाइल खाली है।' : 'The selected file is empty.',
    };
  }

  if (file.size > MAX_SCREENSHOT_BYTES) {
    return {
      ok: false,
      error: isHi
        ? 'फ़ाइल का आकार 5 MB से अधिक है। कृपया छोटा स्क्रीनशॉट अपलोड करें।'
        : 'File size exceeds the 5 MB limit. Please compress or choose a smaller screenshot.',
    };
  }

  // Explicitly reject unsafe / non-image extensions and double-extension payloads
  if (/\.(svg|html|htm|js|mjs|cjs|exe|php|sh|bat|cmd|pdf|zip|rar|doc|docx|xls|xlsx)(\.|$)/i.test(file.name)) {
    return {
      ok: false,
      error: isHi
        ? 'असमर्थित या असुरक्षित फ़ाइल प्रकार अस्वीकार कर दिया गया।'
        : 'Unsupported or potentially unsafe file format rejected.',
    };
  }

  const nameParts = file.name.toLowerCase().split('.');
  const extension = nameParts.length > 1 ? nameParts[nameParts.length - 1] : '';
  if (extension && !ALLOWED_EXTENSIONS.has(extension)) {
    return {
      ok: false,
      error: isHi
        ? 'केवल PNG, JPG, JPEG या WEBP इमेज फ़ाइलें ही मान्य हैं।'
        : 'Only PNG, JPG, JPEG, or WEBP image files are permitted.',
    };
  }

  if (file.type && !ALLOWED_MIMES.has(file.type)) {
    return {
      ok: false,
      error: isHi
        ? 'फ़ाइल का प्रकार PNG, JPG या WEBP इमेज से मेल नहीं खाता।'
        : 'The file MIME type does not match an allowed image format (PNG, JPG, WEBP).',
    };
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const detectedMime = detectImageMimeFromBytes(bytes);

  if (!detectedMime) {
    return {
      ok: false,
      error: isHi
        ? 'अमान्य फ़ाइल पहचान। यह वास्तविक PNG, JPEG या WEBP इमेज नहीं है।'
        : 'Invalid file signature detected. The file content is not a genuine PNG, JPEG, or WEBP image.',
    };
  }

  // Use sanitized canonical extension derived from verified binary signature
  const expectedExtension =
    detectedMime === 'image/png' ? 'png' : detectedMime === 'image/webp' ? 'webp' : 'jpg';

  // Confirm the image decodes cleanly in an isolated image element (rejects malformed payloads)
  const objectUrl = URL.createObjectURL(new Blob([buffer], { type: detectedMime }));
  try {
    await decodeImageDimensions(objectUrl);
  } catch {
    URL.revokeObjectURL(objectUrl);
    return {
      ok: false,
      error: isHi
        ? 'यह इमेज फ़ाइल खराब लगती है या पढ़ी नहीं जा सकी।'
        : 'The image file appears corrupted or cannot be safely decoded.',
    };
  }

  // Compute SHA-256 digest when Web Crypto SubtleCrypto is available
  let checksumHex = '';
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    checksumHex = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  const base64Data = arrayBufferToBase64(bytes);

  return {
    ok: true,
    value: {
      file,
      previewUrl: objectUrl,
      detectedMime,
      sizeBytes: file.size,
      base64Data,
      checksumHex,
      sanitizedExtension: expectedExtension,
    },
  };
}

function decodeImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth < 1 || img.naturalHeight < 1) {
        reject(new Error('Invalid dimensions'));
        return;
      }
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => reject(new Error('Image decode failed'));
    img.src = url;
  });
}

function arrayBufferToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Validates and normalizes all text/select fields of the reporting form.
 */
export function validateReportFormFields(
  values: ReportFormValues,
  screenshot: ValidatedScreenshot | null,
  turnstileRequired: boolean,
  turnstileToken: string,
  language: 'hi' | 'en' = 'hi',
): {
  isValid: boolean;
  errors: SubmissionFormErrors;
  normalized: ReportFormValues;
} {
  const isHi = language === 'hi';
  const errors: SubmissionFormErrors = {};

  const teacherName = sanitizePlainText(values.teacherName, 120);
  const mobileNumber = values.mobileNumber.replace(/\D/g, '').trim();
  const emailId = values.emailId.trim().toLowerCase();
  const otherTeacherType = sanitizePlainText(values.otherTeacherType, 80);
  const udiseCode = values.udiseCode.replace(/\D/g, '').trim();
  const schoolName = toProperCasePreservingAbbreviations(sanitizePlainText(values.schoolName, 160));
  const block = toProperCasePreservingAbbreviations(sanitizePlainText(values.block, 80));
  const problemDescription = sanitizePlainText(values.problemDescription, 1000);
  const problemType = sanitizePlainText(values.problemType, 200);

  if (!teacherName) {
    errors.teacherName = isHi
      ? 'शिक्षक / कर्मी का नाम अनिवार्य है।'
      : 'Teacher / Staff Name is required.';
  } else if (teacherName.length > 100) {
    errors.teacherName = isHi
      ? 'नाम 100 अक्षरों से अधिक नहीं होना चाहिए।'
      : 'Name must not exceed 100 characters.';
  } else if (teacherName.length < 2) {
    errors.teacherName = isHi
      ? 'कृपया सही पूरा नाम लिखें।'
      : 'Please enter a valid full name.';
  }

  if (!mobileNumber) {
    errors.mobileNumber = isHi ? 'मोबाइल नंबर अनिवार्य है।' : 'Mobile Number is required.';
  } else if (!MOBILE_REGEX.test(mobileNumber)) {
    errors.mobileNumber = isHi
      ? '6, 7, 8 या 9 से शुरू होने वाला सही 10 अंकों का मोबाइल नंबर लिखें।'
      : 'Enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.';
  }

  if (!emailId) {
    errors.emailId = isHi ? 'ईमेल आईडी अनिवार्य है।' : 'Email ID is required.';
  } else if (emailId.length > 120 || !EMAIL_REGEX.test(emailId)) {
    errors.emailId = isHi
      ? 'कृपया सही ईमेल आईडी लिखें (जैसे: name@domain.com)।'
      : 'Enter a valid email address (e.g., name@domain.com).';
  }

  if (!values.gender || !GENDER_OPTIONS.includes(values.gender)) {
    errors.gender = isHi ? 'कृपया लिंग चुनें।' : 'Please select a gender option.';
  }

  if (!values.category || !CATEGORY_OPTIONS.includes(values.category)) {
    errors.category = isHi ? 'कृपया कोटि चुनें।' : 'Please select a social category.';
  }

  if (!values.teacherType || !TEACHER_TYPE_OPTIONS.includes(values.teacherType)) {
    errors.teacherType = isHi
      ? 'कृपया शिक्षक / कर्मी का प्रकार चुनें।'
      : 'Please select a teacher / staff type.';
  }

  if (values.teacherType === 'Other' && !otherTeacherType) {
    errors.otherTeacherType = isHi
      ? 'कृपया शिक्षक / कर्मी का प्रकार लिखें।'
      : 'Please specify your teacher / staff type.';
  }

  if (!udiseCode) {
    errors.udiseCode = isHi ? 'UDISE कोड अनिवार्य है।' : 'UDISE Code is required.';
  } else if (!UDISE_REGEX.test(udiseCode)) {
    errors.udiseCode = isHi
      ? 'UDISE कोड 11 अंकों का होना चाहिए और 1028 से शुरू होना चाहिए।'
      : 'UDISE Code must be 11 digits and start with 1028 (Patna district).';
  }

  if (!schoolName) {
    errors.schoolName = isHi ? 'विद्यालय का नाम अनिवार्य है।' : 'School Name is required.';
  } else if (schoolName.length < 3) {
    errors.schoolName = isHi
      ? 'कृपया विद्यालय का पूरा नाम लिखें।'
      : 'Please enter the complete school name.';
  }

  if (!block) {
    errors.block = isHi ? 'प्रखंड का नाम अनिवार्य है।' : 'Block name is required.';
  } else if (block.length < 2) {
    errors.block = isHi
      ? 'कृपया सही प्रखंड चुनें या लिखें।'
      : 'Please select or enter a valid block.';
  }

  if (!problemDescription) {
    errors.problemDescription = isHi
      ? 'समस्या का विवरण अनिवार्य है।'
      : 'Problem description is required.';
  } else if (problemDescription.length < 10) {
    errors.problemDescription = isHi
      ? 'कृपया समस्या का विवरण कम से कम 10 अक्षरों में लिखें।'
      : 'Please describe the problem in at least 10 characters.';
  } else if (problemDescription.length > 1000) {
    errors.problemDescription = isHi
      ? 'समस्या का विवरण 1000 अक्षरों से अधिक नहीं होना चाहिए।'
      : 'Problem description must not exceed 1000 characters.';
  }

  if (!screenshot) {
    errors.screenshot = isHi
      ? 'समस्या / त्रुटि का स्क्रीनशॉट (PNG, JPG, JPEG या WEBP) अनिवार्य है।'
      : 'A problem/error screenshot (PNG, JPG, JPEG, or WEBP) is mandatory.';
  }

  if (turnstileRequired && !turnstileToken) {
    errors.turnstile = isHi
      ? 'सबमिट करने से पहले सुरक्षा सत्यापन पूरा करें।'
      : 'Please complete the security verification challenge before submitting.';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    normalized: {
      teacherName,
      mobileNumber,
      emailId,
      gender: values.gender,
      category: values.category,
      teacherType: values.teacherType,
      otherTeacherType: values.teacherType === 'Other' ? otherTeacherType : '',
      udiseCode,
      schoolName,
      block,
      problemDescription,
      problemType,
    },
  };
}
