/**
 * Recognized educational and administrative abbreviations preserved in uppercase
 * during Proper Case formatting.
 */
const PRESERVED_ABBREVIATIONS = new Set([
  'GPS',
  'GMS',
  'GHS',
  'GSSS',
  'UMS',
  'UHS',
  'UPS',
  'PS',
  'MS',
  'HS',
  'SSS',
  'SS',
  'KGBV',
  'SC',
  'ST',
  'OBC',
  'EBC',
  'GEN',
  'BPSC',
  'TRE',
  'DIET',
  'BRC',
  'CRC',
  'BRP',
  'DEO',
  'DPO',
  'BEO',
  'PM',
  'CM',
  'NPS',
  'UDISE',
  'DAV',
  'KV',
  'JNV',
  'NCERT',
  'SCERT',
  'BSEB',
  'CBSE',
  'ICSE',
  'N.P.S.',
  'U.M.S.',
  'U.H.S.',
  'G.P.S.',
  'G.M.S.',
  'P.S.',
  'M.S.',
  'H.S.',
  'S.S.',
  'II',
  'III',
  'IV',
  'VI',
  'VII',
  'VIII',
  'IX',
  'XI',
  'XII',
  'NO.',
  'SR.',
  'JR.',
]);

const LOWERCASE_MINOR_WORDS = new Set(['of', 'and', 'in', 'at', 'to', 'for', 'the', 'by']);

/**
 * Formats school names and block names into clean Proper Case while
 * preserving recognized abbreviations (e.g., UMS, GPS, KGBV, SC/ST, Roman numerals).
 */
export function toProperCasePreservingAbbreviations(input: string): string {
  const collapsed = input.replace(/\s+/g, ' ').trim();
  if (!collapsed) return '';

  const words = collapsed.split(' ');
  return words
    .map((word, index) => {
      // Handle hyphenated or slash-separated segments (e.g., "+2/sss" or "SC/ST")
      if (word.includes('/') || word.includes('-')) {
        const separator = word.includes('/') ? '/' : '-';
        return word
          .split(separator)
          .map((part) => formatSingleToken(part, index === 0))
          .join(separator);
      }
      return formatSingleToken(word, index === 0);
    })
    .join(' ');
}

function formatSingleToken(token: string, isFirstWord: boolean): string {
  if (!token) return '';

  const upper = token.toUpperCase();
  if (PRESERVED_ABBREVIATIONS.has(upper)) {
    return upper;
  }

  // Handle dotted acronyms like "u.m.s." or "p.s."
  if (/^([a-zA-Z]\.){2,}$/.test(token)) {
    return upper;
  }

  // Strip surrounding punctuation for check while preserving it
  const match = token.match(/^([^a-zA-Z0-9]*)([a-zA-Z0-9+']+)([^a-zA-Z0-9]*)$/);
  if (!match) return token;

  const [, leading, core, trailing] = match;
  const upperCore = core.toUpperCase();
  if (PRESERVED_ABBREVIATIONS.has(upperCore)) {
    return `${leading}${upperCore}${trailing}`;
  }

  // Preserve numeric tokens like +2 or 10+2
  if (/^[0-9+]+$/.test(core)) {
    return token;
  }

  const lowerCore = core.toLowerCase();
  if (!isFirstWord && LOWERCASE_MINOR_WORDS.has(lowerCore)) {
    return `${leading}${lowerCore}${trailing}`;
  }

  return `${leading}${lowerCore.charAt(0).toUpperCase()}${lowerCore.slice(1)}${trailing}`;
}

/**
 * Escapes values beginning with spreadsheet formula characters to prevent
 * CSV / Google Sheets / Excel formula injection attacks.
 */
export function escapeFormulaInjection(value: string): string {
  const str = String(value ?? '');
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Formats an ISO timestamp into a consistent IST-oriented display string.
 */
export function formatDisplayDateTime(isoString: string): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

export function formatShortDate(isoString: string): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

/**
 * Returns YYYY-MM-DD in Asia/Kolkata timezone for date filtering.
 */
export function toDateInputValue(isoString: string): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '';
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  return `${year}-${month}-${day}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Normalizes whitespace and trims control characters from user text input.
 */
export function sanitizePlainText(input: string, maxLength = 200): string {
  return input
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}
