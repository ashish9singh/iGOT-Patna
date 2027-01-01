import {
  ALL_ADMIN_PERMISSIONS,
  type AdminLogEntry,
  type AdminPermission,
  type AdminSession,
  type AdminUserRecord,
  type ApiResponse,
  type BackendConnectionConfig,
  type DashboardStatistics,
  type PublicLookupResult,
  type ReportFormValues,
  type ReportSearchFilters,
  type ReportStatus,
  type SubmissionResult,
  type TeacherReport,
  type ValidatedScreenshot,
} from '../types/portal';
import {
  claimSandboxAdmin,
  createSandboxAdminUser,
  deleteSandboxAdminUser,
  getSandboxAuditLogs,
  getSandboxDashboardStats,
  getSandboxPublicReportScreenshot,
  getSandboxScreenshot,
  listSandboxAdminUsers,
  loginSandboxAdmin,
  logoutSandboxAdmin,
  logSandboxExport,
  lookupSandboxPublicReports,
  resetSandboxAdminUserPassword,
  searchSandboxReports,
  submitReportSandbox,
  updateSandboxAdminUser,
  updateSandboxReportStatus,
} from './localSandbox';

const DEFAULT_GAS_URL =
  'https://script.google.com/macros/s/AKfycbxfLy_OMR5xRdBzdDBafUkkPnkE8COGVhvatzjvmlvW85Fl44oRYZronZpGLGkVhEgN/exec';
const DEFAULT_TURNSTILE_SITE_KEY = '0x4AAAAAAHK6QUcBQugPoxy2';

function resolveValidTurnstileSiteKey(rawValue: string | undefined): string {
  const cleaned = (rawValue ?? '').trim();
  // Cloudflare Turnstile site keys always match 0x... (alphanumeric + underscore/hyphen)
  if (/^0x[0-9A-Za-z_-]{10,80}$/.test(cleaned)) {
    return cleaned;
  }
  return DEFAULT_TURNSTILE_SITE_KEY;
}

function resolveValidGasWebAppUrl(rawValue: string | undefined): string {
  const cleaned = (rawValue ?? '').trim();
  if (cleaned && isValidAppsScriptUrl(cleaned)) {
    return cleaned;
  }
  return DEFAULT_GAS_URL;
}

const ENV_GAS_URL = resolveValidGasWebAppUrl(
  import.meta.env.VITE_GAS_WEB_APP_URL as string | undefined,
);
const ENV_TURNSTILE_SITE_KEY = resolveValidTurnstileSiteKey(
  import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined,
);

// Runtime override kept strictly in memory (never written to persistent storage)
let runtimeGasUrl = ENV_GAS_URL;
let runtimeTurnstileKey = ENV_TURNSTILE_SITE_KEY;

export function getBackendConfig(): BackendConnectionConfig {
  return {
    mode: runtimeGasUrl ? 'gas' : 'sandbox',
    gasWebAppUrl: runtimeGasUrl,
    turnstileSiteKey: runtimeTurnstileKey,
  };
}

export function isValidAppsScriptUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'script.google.com' &&
      parsed.pathname.includes('/macros/s/') &&
      parsed.pathname.endsWith('/exec')
    );
  } catch {
    return false;
  }
}

export function setRuntimeBackendConfig(gasWebAppUrl: string, turnstileSiteKey: string): void {
  const cleanedUrl = gasWebAppUrl.trim();
  if (cleanedUrl && !isValidAppsScriptUrl(cleanedUrl)) {
    throw new Error(
      'Enter a valid Google Apps Script Web App URL starting with https://script.google.com/macros/s/ and ending with /exec.',
    );
  }
  runtimeGasUrl = cleanedUrl;
  runtimeTurnstileKey = turnstileSiteKey.trim();
}

export function resetRuntimeBackendConfig(): void {
  runtimeGasUrl = ENV_GAS_URL;
  runtimeTurnstileKey = ENV_TURNSTILE_SITE_KEY;
}

function describeNonJsonResponse(
  rawText: string,
  status: number,
  contentType: string,
): string {
  const sample = rawText.slice(0, 4000);
  const lower = sample.toLowerCase();

  if (
    lower.includes('script function not found') ||
    lower.includes('dopost') && lower.includes('not found')
  ) {
    return 'Apps Script deployment is missing doPost(). Make sure all backend/*.gs files are saved and deploy a new Web App version.';
  }
  if (
    lower.includes('accounts.google.com') ||
    lower.includes('you need access') ||
    lower.includes('sign in')
  ) {
    return 'Apps Script asked for Google sign-in. In Apps Script → Deploy → Manage deployments, set Execute as: Me and Who has access: Anyone, then redeploy.';
  }
  if (
    lower.includes('unable to open the file') ||
    lower.includes('page not found') ||
    lower.includes('sorry, the file you have requested does not exist')
  ) {
    return 'Apps Script could not open the Web App URL. Verify the /exec deployment URL is active and Who has access is set to Anyone.';
  }
  if (lower.includes('exceeded maximum execution time')) {
    return 'Apps Script execution timed out. Please retry in a few seconds.';
  }

  const titleMatch = sample.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
  const safeTitle = titleMatch
    ? titleMatch[1].replace(/\s+/g, ' ').trim()
    : '';
  const detailParts = [`HTTP ${status}`];
  if (contentType) detailParts.push(contentType.split(';')[0].trim());
  if (safeTitle) detailParts.push(`"${safeTitle}"`);

  return `The server returned an unexpected non-JSON response (${detailParts.join(' · ')}). Please check Apps Script deployment settings (Execute as: Me, Access: Anyone).`;
}

/**
 * Sends a structured JSON POST request to the deployed Google Apps Script Web App.
 * Uses text/plain;charset=utf-8 to avoid browser CORS preflight rejection on Apps Script
 * while keeping real server-side authentication via session token & Turnstile.
 */
async function postToGas<T>(
  action: string,
  payload: Record<string, unknown>,
  sessionToken?: string,
): Promise<ApiResponse<T>> {
  const { gasWebAppUrl } = getBackendConfig();
  if (!gasWebAppUrl) {
    return { success: false, error: 'Google Apps Script Web App URL is not configured.' };
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 35000);

  try {
    const response = await fetch(gasWebAppUrl, {
      method: 'POST',
      redirect: 'follow',
      credentials: 'omit',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action,
        ...(sessionToken ? { sessionToken } : {}),
        payload,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        success: false,
        error: `Backend returned HTTP ${response.status}. Please check Apps Script deployment permissions.`,
      };
    }

    const rawText = await response.text();
    const cleanedText = rawText.replace(/^\uFEFF/, '').trim();
    if (!cleanedText) {
      return {
        success: false,
        code: 'INVALID_RESPONSE',
        error:
          'The server returned an empty response. Please check Apps Script deployment settings (Execute as: Me, Access: Anyone).',
      };
    }

    let parsed: ApiResponse<T>;
    try {
      parsed = JSON.parse(cleanedText) as ApiResponse<T>;
    } catch {
      const contentType = response.headers.get('content-type') ?? '';
      return {
        success: false,
        code: 'INVALID_RESPONSE',
        error: describeNonJsonResponse(cleanedText, response.status, contentType),
      };
    }
    return parsed;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        success: false,
        code: 'TIMEOUT',
        error: 'The server took too long to respond. Your data has been kept—please retry.',
      };
    }
    return {
      success: false,
      code: 'NETWORK_ERROR',
      error:
        'Could not reach the Google Apps Script backend. Verify your internet connection and Web App URL.',
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function submitTeacherReport(
  values: ReportFormValues,
  screenshot: ValidatedScreenshot,
  turnstileToken: string,
): Promise<ApiResponse<SubmissionResult>> {
  const { mode } = getBackendConfig();
  if (mode === 'gas') {
    return postToGas<SubmissionResult>('submitReport', {
      teacherName: values.teacherName,
      mobileNumber: values.mobileNumber,
      emailId: values.emailId,
      gender: values.gender,
      category: values.category,
      teacherType: values.teacherType,
      otherTeacherType: values.otherTeacherType,
      udiseCode: values.udiseCode,
      schoolName: values.schoolName,
      block: values.block,
      problemDescription: values.problemDescription,
      problemType: values.problemType,
      turnstileToken,
      screenshot: {
        base64Data: screenshot.base64Data,
        mimeType: screenshot.detectedMime,
        extension: screenshot.sanitizedExtension,
        sizeBytes: screenshot.sizeBytes,
        checksumHex: screenshot.checksumHex,
      },
    });
  }
  return submitReportSandbox(values, screenshot);
}

export async function adminLogin(
  username: string,
  passphrase: string,
  isFirstRunClaim = false,
): Promise<ApiResponse<AdminSession>> {
  const { mode } = getBackendConfig();
  const cleanedUsername = username.trim();
  if (mode === 'gas') {
    const res = await postToGas<AdminSession>('adminLogin', {
      username: cleanedUsername,
      email: cleanedUsername.toLowerCase(),
      passphrase,
    });
    if (res.success && res.data) {
      // Backwards compatibility if live Apps Script hasn't been redeployed with RBAC fields yet
      const role = res.data.role ?? 'super_admin';
      const permissions =
        Array.isArray(res.data.permissions) && res.data.permissions.length > 0
          ? res.data.permissions
          : role === 'super_admin'
            ? [...ALL_ADMIN_PERMISSIONS]
            : [];
      return {
        ...res,
        data: {
          ...res.data,
          role,
          permissions,
        },
      };
    }
    return res;
  }
  if (isFirstRunClaim) {
    return claimSandboxAdmin(cleanedUsername, passphrase);
  }
  return loginSandboxAdmin(cleanedUsername, passphrase);
}

export async function adminLogout(session: AdminSession): Promise<void> {
  if (session.mode === 'gas') {
    await postToGas('adminLogout', {}, session.token);
    return;
  }
  logoutSandboxAdmin(session.token);
}

export async function fetchDashboardStatistics(
  session: AdminSession,
): Promise<ApiResponse<DashboardStatistics>> {
  if (session.mode === 'gas') {
    return postToGas<DashboardStatistics>('getDashboardStatistics', {}, session.token);
  }
  return getSandboxDashboardStats(session.token);
}

export async function searchAdminReports(
  session: AdminSession,
  filters: ReportSearchFilters,
): Promise<ApiResponse<TeacherReport[]>> {
  if (session.mode === 'gas') {
    return postToGas<TeacherReport[]>('searchReports', { ...filters }, session.token);
  }
  return searchSandboxReports(session.token, filters);
}

export async function fetchProtectedScreenshot(
  session: AdminSession,
  fileId: string,
  referenceNo: string,
): Promise<ApiResponse<{ dataUrl: string; mimeType: string; fileName: string }>> {
  if (session.mode === 'gas') {
    return postToGas<{ dataUrl: string; mimeType: string; fileName: string }>(
      'getSecureScreenshot',
      { fileId, referenceNo },
      session.token,
    );
  }
  return getSandboxScreenshot(session.token, fileId, referenceNo);
}

export async function updateAdminReport(
  session: AdminSession,
  referenceNo: string,
  status: ReportStatus,
  adminRemarks: string,
  problemType?: string,
): Promise<ApiResponse<TeacherReport>> {
  if (session.mode === 'gas') {
    return postToGas<TeacherReport>(
      'updateReportStatus',
      { referenceNo, status, adminRemarks, ...(problemType !== undefined ? { problemType } : {}) },
      session.token,
    );
  }
  return updateSandboxReportStatus(session.token, referenceNo, status, adminRemarks, problemType);
}

export async function logAdminExport(
  session: AdminSession,
  rowCount: number,
): Promise<ApiResponse<boolean>> {
  if (session.mode === 'gas') {
    return postToGas<boolean>('exportReports', { rowCount }, session.token);
  }
  return logSandboxExport(session.token, rowCount);
}

export async function fetchAdminAuditLogs(
  session: AdminSession,
): Promise<ApiResponse<AdminLogEntry[]>> {
  if (session.mode === 'gas') {
    return postToGas<AdminLogEntry[]>('getAuditLogs', {}, session.token);
  }
  return getSandboxAuditLogs(session.token);
}

export async function fetchAdminUsers(
  session: AdminSession,
): Promise<ApiResponse<AdminUserRecord[]>> {
  if (session.mode === 'gas') {
    return postToGas<AdminUserRecord[]>('listAdminUsers', {}, session.token);
  }
  return listSandboxAdminUsers(session.token);
}

export async function createAdminUser(
  session: AdminSession,
  input: {
    username: string;
    displayName: string;
    password: string;
    permissions: AdminPermission[];
    active: boolean;
  },
): Promise<ApiResponse<AdminUserRecord>> {
  if (session.mode === 'gas') {
    return postToGas<AdminUserRecord>('createAdminUser', { ...input }, session.token);
  }
  return createSandboxAdminUser(session.token, input);
}

export async function updateAdminUser(
  session: AdminSession,
  input: {
    username: string;
    displayName?: string;
    permissions: AdminPermission[];
    active: boolean;
  },
): Promise<ApiResponse<AdminUserRecord>> {
  if (session.mode === 'gas') {
    return postToGas<AdminUserRecord>('updateAdminUser', { ...input }, session.token);
  }
  return updateSandboxAdminUser(session.token, input);
}

export async function resetAdminUserPassword(
  session: AdminSession,
  username: string,
  newPassword: string,
  currentPassword?: string,
): Promise<ApiResponse<boolean>> {
  if (session.mode === 'gas') {
    return postToGas<boolean>(
      'resetAdminUserPassword',
      {
        username,
        newPassword,
        ...(currentPassword !== undefined ? { currentPassword } : {}),
      },
      session.token,
    );
  }
  return resetSandboxAdminUserPassword(session.token, username, newPassword, currentPassword);
}

export async function deleteAdminUser(
  session: AdminSession,
  username: string,
): Promise<ApiResponse<boolean>> {
  if (session.mode === 'gas') {
    return postToGas<boolean>('deleteAdminUser', { username }, session.token);
  }
  return deleteSandboxAdminUser(session.token, username);
}

export async function lookupPublicReports(
  queryType: 'reference' | 'mobile',
  queryValue: string,
  turnstileToken: string,
): Promise<ApiResponse<PublicLookupResult>> {
  const { mode } = getBackendConfig();
  if (mode === 'gas') {
    return postToGas<PublicLookupResult>('lookupPublicReports', {
      queryType,
      queryValue,
      turnstileToken,
    });
  }
  return lookupSandboxPublicReports(queryType, queryValue);
}

export async function fetchPublicReportScreenshot(
  referenceNo: string,
  lookupToken: string,
): Promise<ApiResponse<{ dataUrl: string; mimeType: string; fileName: string }>> {
  const { mode } = getBackendConfig();
  if (mode === 'gas') {
    return postToGas<{ dataUrl: string; mimeType: string; fileName: string }>(
      'getPublicReportScreenshot',
      { referenceNo, lookupToken },
    );
  }
  return getSandboxPublicReportScreenshot(referenceNo, lookupToken);
}
