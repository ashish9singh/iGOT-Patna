import type {
  AdminLogEntry,
  AdminSession,
  ApiResponse,
  BackendConnectionConfig,
  DashboardStatistics,
  ReportFormValues,
  ReportSearchFilters,
  ReportStatus,
  SubmissionResult,
  TeacherReport,
  ValidatedScreenshot,
} from '../types/portal';
import {
  claimSandboxAdmin,
  getSandboxAuditLogs,
  getSandboxDashboardStats,
  getSandboxScreenshot,
  loginSandboxAdmin,
  logoutSandboxAdmin,
  logSandboxExport,
  searchSandboxReports,
  submitReportSandbox,
  updateSandboxReportStatus,
} from './localSandbox';

const DEFAULT_GAS_URL =
  'https://script.google.com/macros/s/AKfycbxfLy_OMR5xRdBzdDBafUkkPnkE8COGVhvatzjvmlvW85Fl44oRYZronZpGLGkVhEgN/exec';
const DEFAULT_TURNSTILE_SITE_KEY = '0x4AAAAAAHK6QUcBQugPoxy2';

const ENV_GAS_URL =
  (import.meta.env.VITE_GAS_WEB_APP_URL as string | undefined)?.trim() || DEFAULT_GAS_URL;
const ENV_TURNSTILE_SITE_KEY =
  (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() ||
  DEFAULT_TURNSTILE_SITE_KEY;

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

    const text = await response.text();
    let parsed: ApiResponse<T>;
    try {
      parsed = JSON.parse(text) as ApiResponse<T>;
    } catch {
      return {
        success: false,
        code: 'INVALID_RESPONSE',
        error: 'The server returned an unexpected non-JSON response. Please check Apps Script deployment settings.',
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
    return postToGas<AdminSession>('adminLogin', {
      username: cleanedUsername,
      email: cleanedUsername.toLowerCase(),
      passphrase,
    });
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
): Promise<ApiResponse<TeacherReport>> {
  if (session.mode === 'gas') {
    return postToGas<TeacherReport>(
      'updateReportStatus',
      { referenceNo, status, adminRemarks },
      session.token,
    );
  }
  return updateSandboxReportStatus(session.token, referenceNo, status, adminRemarks);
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
