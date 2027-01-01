import {
  ALL_ADMIN_PERMISSIONS,
  type AdminLogEntry,
  type AdminPermission,
  type AdminRole,
  type AdminSession,
  type AdminUserRecord,
  type ApiResponse,
  type DashboardStatistics,
  type PublicLookupResult,
  type PublicReportRecord,
  type ReportFormValues,
  type ReportSearchFilters,
  type ReportStatus,
  type SubmissionResult,
  type TeacherReport,
  type ValidatedScreenshot,
} from '../types/portal';
import { escapeFormulaInjection, toDateInputValue } from './formatting';

const REPORTS_KEY = 'ptn_portal_reports_v1';
const LOGS_KEY = 'ptn_portal_logs_v1';
const SEQ_KEY = 'ptn_portal_seq_v1';
const RATE_KEY = 'ptn_portal_rate_v1';
const ADMIN_CRED_KEY = 'ptn_portal_sandbox_admin_v1';
const ADMIN_USERS_KEY = 'ptn_portal_sandbox_users_v1';
const IDB_NAME = 'ptn_portal_screenshots_db';
const IDB_STORE = 'screenshots';

const RATE_LIMIT_MAX_PER_HOUR = 10;
const DUPLICATE_WINDOW_MS = 30 * 60 * 1000;

interface StoredScreenshotRecord {
  fileId: string;
  mimeType: string;
  base64Data: string;
  fileName: string;
  checksumHex: string;
  createdAt: string;
}

interface StoredAdminCredential {
  username: string;
  saltHex: string;
  hashHex: string;
  createdAt: string;
}

interface StoredSandboxUser {
  username: string;
  displayName: string;
  role: AdminRole;
  saltHex: string;
  hashHex: string;
  permissions: AdminPermission[];
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

// Ephemeral in-memory active session (never persisted in localStorage/sessionStorage)
let activeSandboxSession: {
  token: string;
  username: string;
  displayName: string;
  role: AdminRole;
  permissions: AdminPermission[];
  expiresAtMs: number;
} | null = null;

// In-memory submission mutex mimicking Apps Script LockService
let isSubmissionLocked = false;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}

function openScreenshotDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'fileId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB unavailable'));
  });
}

async function saveScreenshotRecord(record: StoredScreenshotRecord): Promise<void> {
  const db = await openScreenshotDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to store screenshot'));
    };
  });
}

async function getScreenshotRecord(fileId: string): Promise<StoredScreenshotRecord | null> {
  const db = await openScreenshotDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(fileId);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as StoredScreenshotRecord | undefined) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Failed to retrieve screenshot'));
    };
  });
}

function generateRandomHex(bytesLength: number): string {
  const bytes = new Uint8Array(bytesLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPassphrase(passphrase: string, saltHex: string): Promise<string> {
  const encoder = new TextEncoder();
  const saltBytes = new Uint8Array(
    saltHex.match(/.{1,2}/g)?.map((byte) => parseInt(byte, 16)) ?? [],
  );
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 120000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return Array.from(new Uint8Array(derived))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function appendLog(adminUser: string, action: string, referenceNo: string, details: string): void {
  const logs = readJson<AdminLogEntry[]>(LOGS_KEY, []);
  logs.unshift({
    timestamp: new Date().toISOString(),
    adminEmail: escapeFormulaInjection(adminUser),
    action: escapeFormulaInjection(action),
    referenceNo: escapeFormulaInjection(referenceNo),
    details: escapeFormulaInjection(details),
  });
  writeJson(LOGS_KEY, logs.slice(0, 500));
}

function requireValidSession(token: string): {
  username: string;
  role: AdminRole;
  permissions: AdminPermission[];
} {
  if (
    !activeSandboxSession ||
    !token ||
    activeSandboxSession.token !== token ||
    Date.now() > activeSandboxSession.expiresAtMs
  ) {
    throw new Error('Administrator session expired or invalid. Please sign in again.');
  }
  return {
    username: activeSandboxSession.username,
    role: activeSandboxSession.role,
    permissions: activeSandboxSession.permissions,
  };
}

function requireSandboxPermission(token: string, permission: AdminPermission): string {
  const sess = requireValidSession(token);
  if (sess.role === 'super_admin' || sess.permissions.includes(permission)) {
    return sess.username;
  }
  throw new Error('Permission denied for this action.');
}

export function isSandboxAdminClaimed(): boolean {
  return readJson<StoredAdminCredential | null>(ADMIN_CRED_KEY, null) !== null;
}

export function getSandboxAdminEmail(): string | null {
  const cred = readJson<StoredAdminCredential | null>(ADMIN_CRED_KEY, null);
  return cred?.username ?? null;
}

export async function claimSandboxAdmin(
  username: string,
  passphrase: string,
): Promise<ApiResponse<AdminSession>> {
  const displayUsername = username.trim();
  if (displayUsername.length < 3) {
    return { success: false, error: 'Username must be at least 3 characters long.' };
  }
  if (passphrase.length < 8) {
    return { success: false, error: 'Password must be at least 8 characters long.' };
  }
  if (isSandboxAdminClaimed()) {
    return {
      success: false,
      error: 'An administrator account has already been configured for this browser sandbox.',
    };
  }

  const saltHex = generateRandomHex(16);
  const hashHex = await hashPassphrase(passphrase, saltHex);
  const credential: StoredAdminCredential = {
    username: displayUsername,
    saltHex,
    hashHex,
    createdAt: new Date().toISOString(),
  };
  writeJson(ADMIN_CRED_KEY, credential);

  const token = generateRandomHex(32);
  const expiresAtMs = Date.now() + 2 * 60 * 60 * 1000;
  const allPerms = [...ALL_ADMIN_PERMISSIONS];
  activeSandboxSession = {
    token,
    username: displayUsername,
    displayName: displayUsername,
    role: 'super_admin',
    permissions: allPerms,
    expiresAtMs,
  };

  appendLog(displayUsername, 'ADMIN_SETUP', 'SYSTEM', 'Local sandbox super admin claimed.');

  return {
    success: true,
    data: {
      token,
      email: displayUsername,
      displayName: displayUsername,
      role: 'super_admin',
      permissions: allPerms,
      mode: 'sandbox',
      expiresAt: new Date(expiresAtMs).toISOString(),
    },
  };
}

export async function loginSandboxAdmin(
  username: string,
  passphrase: string,
): Promise<ApiResponse<AdminSession>> {
  const cred = readJson<StoredAdminCredential | null>(ADMIN_CRED_KEY, null);
  const candidateUser = username.trim().toLowerCase();

  if (cred && candidateUser === cred.username.toLowerCase()) {
    const candidateHash = await hashPassphrase(passphrase, cred.saltHex);
    let mismatch = candidateHash.length ^ cred.hashHex.length;
    for (let i = 0; i < candidateHash.length; i += 1) {
      mismatch |= candidateHash.charCodeAt(i) ^ (cred.hashHex.charCodeAt(i) || 0);
    }
    if (mismatch !== 0) {
      return { success: false, error: 'Username or password is incorrect.' };
    }

    const token = generateRandomHex(32);
    const expiresAtMs = Date.now() + 2 * 60 * 60 * 1000;
    const allPerms = [...ALL_ADMIN_PERMISSIONS];
    activeSandboxSession = {
      token,
      username: cred.username,
      displayName: cred.username,
      role: 'super_admin',
      permissions: allPerms,
      expiresAtMs,
    };
    appendLog(cred.username, 'LOGIN', 'SYSTEM', 'Super admin signed in (local sandbox).');

    return {
      success: true,
      data: {
        token,
        email: cred.username,
        displayName: cred.username,
        role: 'super_admin',
        permissions: allPerms,
        mode: 'sandbox',
        expiresAt: new Date(expiresAtMs).toISOString(),
      },
    };
  }

  const users = readJson<StoredSandboxUser[]>(ADMIN_USERS_KEY, []);
  const found = users.find((u) => u.username.toLowerCase() === candidateUser);
  if (!found || !found.active) {
    return {
      success: false,
      error: cred
        ? 'Username or password is incorrect.'
        : 'No sandbox administrator is configured yet. Complete first-run setup first.',
    };
  }

  const candidateHash = await hashPassphrase(passphrase, found.saltHex);
  let mismatch = candidateHash.length ^ found.hashHex.length;
  for (let i = 0; i < candidateHash.length; i += 1) {
    mismatch |= candidateHash.charCodeAt(i) ^ (found.hashHex.charCodeAt(i) || 0);
  }
  if (mismatch !== 0) {
    return { success: false, error: 'Username or password is incorrect.' };
  }

  const token = generateRandomHex(32);
  const expiresAtMs = Date.now() + 2 * 60 * 60 * 1000;
  activeSandboxSession = {
    token,
    username: found.username,
    displayName: found.displayName,
    role: found.role,
    permissions: found.permissions,
    expiresAtMs,
  };
  appendLog(found.username, 'LOGIN', 'SYSTEM', 'Admin user signed in (local sandbox).');

  return {
    success: true,
    data: {
      token,
      email: found.username,
      displayName: found.displayName,
      role: found.role,
      permissions: found.permissions,
      mode: 'sandbox',
      expiresAt: new Date(expiresAtMs).toISOString(),
    },
  };
}

export function logoutSandboxAdmin(token: string): void {
  if (activeSandboxSession && activeSandboxSession.token === token) {
    appendLog(activeSandboxSession.username, 'LOGOUT', 'SYSTEM', 'Administrator signed out.');
    activeSandboxSession = null;
  }
}

export async function submitReportSandbox(
  values: ReportFormValues,
  screenshot: ValidatedScreenshot,
): Promise<ApiResponse<SubmissionResult>> {
  if (isSubmissionLocked) {
    return {
      success: false,
      code: 'LOCK_BUSY',
      error: 'Another submission is currently being processed. Please try again in a moment.',
    };
  }

  isSubmissionLocked = true;
  try {
    // 1. Rate limiting check (per hour)
    const nowMs = Date.now();
    const hourAgo = nowMs - 60 * 60 * 1000;
    const rateEntries = readJson<number[]>(RATE_KEY, []).filter((ts) => ts > hourAgo);
    if (rateEntries.length >= RATE_LIMIT_MAX_PER_HOUR) {
      return {
        success: false,
        code: 'RATE_LIMITED',
        error: 'Submission rate limit reached for this hour. Please try again later.',
      };
    }

    // 2. Duplicate submission check (same mobile + UDISE + teacher type within 30 mins)
    const existingReports = readJson<TeacherReport[]>(REPORTS_KEY, []);
    const duplicate = existingReports.find((r) => {
      const createdMs = new Date(r.submissionDate).getTime();
      return (
        nowMs - createdMs <= DUPLICATE_WINDOW_MS &&
        r.mobileNumber === values.mobileNumber &&
        r.udiseCode === values.udiseCode &&
        r.teacherType === values.teacherType
      );
    });

    if (duplicate) {
      return {
        success: false,
        code: 'DUPLICATE_SUBMISSION',
        error: `A similar report (${duplicate.referenceNo}) was already submitted recently for this mobile number and UDISE code.`,
      };
    }

    // 3. Store screenshot privately in IndexedDB using random UUID filename
    const fileUuid = crypto.randomUUID ? crypto.randomUUID() : generateRandomHex(16);
    const fileId = `sandbox_drive_${fileUuid}`;
    const yearMonth = new Date().toISOString().slice(0, 7).replace('-', '/');
    const fileName = `Screenshots/${yearMonth}/${fileUuid}.${screenshot.sanitizedExtension}`;

    await saveScreenshotRecord({
      fileId,
      mimeType: screenshot.detectedMime,
      base64Data: screenshot.base64Data,
      fileName,
      checksumHex: screenshot.checksumHex,
      createdAt: new Date().toISOString(),
    });

    // 4. Generate atomic sequential reference number PTN-YYYY-000001
    const year = new Date().getFullYear();
    const seqMap = readJson<Record<string, number>>(SEQ_KEY, {});
    const nextSeq = (seqMap[String(year)] ?? 0) + 1;
    seqMap[String(year)] = nextSeq;
    writeJson(SEQ_KEY, seqMap);

    const referenceNo = `PTN-${year}-${String(nextSeq).padStart(6, '0')}`;
    const nowIso = new Date().toISOString();

    const newReport: TeacherReport = {
      referenceNo,
      submissionDate: nowIso,
      teacherName: values.teacherName,
      mobileNumber: values.mobileNumber,
      emailId: values.emailId,
      gender: values.gender as TeacherReport['gender'],
      category: values.category as TeacherReport['category'],
      teacherType: values.teacherType as TeacherReport['teacherType'],
      otherTeacherType: values.otherTeacherType,
      udiseCode: values.udiseCode,
      schoolName: values.schoolName,
      block: values.block,
      screenshotFileId: fileId,
      submissionStatus: 'Pending',
      adminRemarks: '',
      lastUpdated: nowIso,
      problemDescription: values.problemDescription,
      problemType: values.problemType || '',
    };

    existingReports.unshift(newReport);
    writeJson(REPORTS_KEY, existingReports);

    rateEntries.push(nowMs);
    writeJson(RATE_KEY, rateEntries);

    return {
      success: true,
      data: {
        referenceNo,
        submissionDate: nowIso,
        status: 'Pending',
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unable to save report in local sandbox.',
    };
  } finally {
    isSubmissionLocked = false;
  }
}

export function getSandboxDashboardStats(token: string): ApiResponse<DashboardStatistics> {
  try {
    requireValidSession(token);
    const reports = readJson<TeacherReport[]>(REPORTS_KEY, []);
    const byBlock: Record<string, number> = {};
    const byTeacherType: Record<string, number> = {};
    const byCategory: Record<string, number> = {};

    let pending = 0;
    let underReview = 0;
    let resolved = 0;
    let rejected = 0;

    for (const r of reports) {
      if (r.submissionStatus === 'Pending') pending += 1;
      else if (r.submissionStatus === 'Under Review') underReview += 1;
      else if (r.submissionStatus === 'Resolved') resolved += 1;
      else if (r.submissionStatus === 'Rejected') rejected += 1;

      byBlock[r.block] = (byBlock[r.block] ?? 0) + 1;
      byTeacherType[r.teacherType] = (byTeacherType[r.teacherType] ?? 0) + 1;
      byCategory[r.category] = (byCategory[r.category] ?? 0) + 1;
    }

    return {
      success: true,
      data: {
        totalReports: reports.length,
        pending,
        underReview,
        resolved,
        rejected,
        byBlock,
        byTeacherType,
        byCategory,
      },
    };
  } catch (err) {
    return { success: false, code: 'UNAUTHORIZED', error: (err as Error).message };
  }
}

export function searchSandboxReports(
  token: string,
  filters: ReportSearchFilters,
): ApiResponse<TeacherReport[]> {
  try {
    requireSandboxPermission(token, 'view_reports');
    const reports = readJson<TeacherReport[]>(REPORTS_KEY, []);
    const q = filters.query.trim().toLowerCase();

    const filtered = reports.filter((r) => {
      if (q) {
        const matchesQuery =
          r.referenceNo.toLowerCase().includes(q) ||
          r.teacherName.toLowerCase().includes(q) ||
          r.mobileNumber.includes(q) ||
          r.udiseCode.includes(q) ||
          r.schoolName.toLowerCase().includes(q) ||
          (r.problemDescription ?? '').toLowerCase().includes(q) ||
          (r.problemType ?? '').toLowerCase().includes(q);
        if (!matchesQuery) return false;
      }
      if (filters.block && r.block !== filters.block) return false;
      if (filters.teacherType && r.teacherType !== filters.teacherType) return false;
      if (filters.category && r.category !== filters.category) return false;
      if (filters.status && r.submissionStatus !== filters.status) return false;
      if (filters.submissionDate && toDateInputValue(r.submissionDate) !== filters.submissionDate) {
        return false;
      }
      return true;
    });

    return { success: true, data: filtered };
  } catch (err) {
    return { success: false, code: 'UNAUTHORIZED', error: (err as Error).message };
  }
}

export async function getSandboxScreenshot(
  token: string,
  fileId: string,
  referenceNo: string,
): Promise<ApiResponse<{ dataUrl: string; mimeType: string; fileName: string }>> {
  try {
    const email = requireSandboxPermission(token, 'view_screenshots');
    const record = await getScreenshotRecord(fileId);
    if (!record) {
      return { success: false, error: 'Screenshot file could not be found in private storage.' };
    }
    appendLog(email, 'VIEW_SCREENSHOT', referenceNo, `Viewed private file ${record.fileName}`);
    return {
      success: true,
      data: {
        dataUrl: `data:${record.mimeType};base64,${record.base64Data}`,
        mimeType: record.mimeType,
        fileName: record.fileName,
      },
    };
  } catch (err) {
    return { success: false, code: 'FORBIDDEN', error: (err as Error).message };
  }
}

export function updateSandboxReportStatus(
  token: string,
  referenceNo: string,
  status: ReportStatus,
  adminRemarks: string,
  problemType?: string,
): ApiResponse<TeacherReport> {
  try {
    const email = requireSandboxPermission(token, 'update_status');
    const reports = readJson<TeacherReport[]>(REPORTS_KEY, []);
    const idx = reports.findIndex((r) => r.referenceNo === referenceNo);
    if (idx === -1) {
      return { success: false, error: 'Report not found.' };
    }

    const previous = reports[idx];
    const updated: TeacherReport = {
      ...previous,
      submissionStatus: status,
      adminRemarks: adminRemarks.trim().slice(0, 1000),
      problemType:
        problemType !== undefined ? problemType.trim().slice(0, 200) : previous.problemType ?? '',
      lastUpdated: new Date().toISOString(),
    };
    reports[idx] = updated;
    writeJson(REPORTS_KEY, reports);

    appendLog(
      email,
      'UPDATE_STATUS',
      referenceNo,
      `Status changed: ${previous.submissionStatus} -> ${status}. Remarks updated.`,
    );

    return { success: true, data: updated };
  } catch (err) {
    return { success: false, code: 'FORBIDDEN', error: (err as Error).message };
  }
}

export function logSandboxExport(token: string, rowCount: number): ApiResponse<boolean> {
  try {
    const email = requireSandboxPermission(token, 'export_csv');
    appendLog(email, 'EXPORT_CSV', 'BULK', `Exported ${rowCount} filtered report(s) to CSV.`);
    return { success: true, data: true };
  } catch (err) {
    return { success: false, code: 'FORBIDDEN', error: (err as Error).message };
  }
}

export function getSandboxAuditLogs(token: string): ApiResponse<AdminLogEntry[]> {
  try {
    requireSandboxPermission(token, 'view_logs');
    const logs = readJson<AdminLogEntry[]>(LOGS_KEY, []);
    return { success: true, data: logs };
  } catch (err) {
    return { success: false, code: 'FORBIDDEN', error: (err as Error).message };
  }
}

function sanitizePermissions(perms: AdminPermission[]): AdminPermission[] {
  const allowed = new Set<string>(ALL_ADMIN_PERMISSIONS);
  return Array.from(new Set(perms.filter((p) => allowed.has(p))));
}

export function listSandboxAdminUsers(token: string): ApiResponse<AdminUserRecord[]> {
  try {
    requireSandboxPermission(token, 'manage_users');
    const primary = readJson<StoredAdminCredential | null>(ADMIN_CRED_KEY, null);
    const stored = readJson<StoredSandboxUser[]>(ADMIN_USERS_KEY, []);
    const list: AdminUserRecord[] = [];
    if (primary) {
      list.push({
        username: primary.username,
        displayName: primary.username,
        role: 'super_admin',
        permissions: [...ALL_ADMIN_PERMISSIONS],
        active: true,
        createdBy: 'SYSTEM',
        createdAt: primary.createdAt,
        updatedAt: primary.createdAt,
        isPrimarySuperAdmin: true,
      });
    }
    for (const u of stored) {
      list.push({
        username: u.username,
        displayName: u.displayName,
        role: u.role,
        permissions: u.permissions,
        active: u.active,
        createdBy: u.createdBy,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
      });
    }
    return { success: true, data: list };
  } catch (err) {
    return { success: false, code: 'FORBIDDEN', error: (err as Error).message };
  }
}

export async function createSandboxAdminUser(
  token: string,
  input: {
    username: string;
    displayName: string;
    password: string;
    permissions: AdminPermission[];
    active: boolean;
  },
): Promise<ApiResponse<AdminUserRecord>> {
  try {
    const actor = requireSandboxPermission(token, 'manage_users');
    const username = input.username.trim();
    if (!/^[a-zA-Z0-9._@-]{3,40}$/.test(username)) {
      return { success: false, error: 'Username must be 3–40 characters (letters, digits, . _ @ -).' };
    }
    if (input.password.length < 8) {
      return { success: false, error: 'Password must be at least 8 characters long.' };
    }
    const primary = readJson<StoredAdminCredential | null>(ADMIN_CRED_KEY, null);
    const users = readJson<StoredSandboxUser[]>(ADMIN_USERS_KEY, []);
    if (
      (primary && primary.username.toLowerCase() === username.toLowerCase()) ||
      users.some((u) => u.username.toLowerCase() === username.toLowerCase())
    ) {
      return { success: false, error: 'A user with this username already exists.' };
    }

    const saltHex = generateRandomHex(16);
    const hashHex = await hashPassphrase(input.password, saltHex);
    const nowIso = new Date().toISOString();
    const record: StoredSandboxUser = {
      username,
      displayName: input.displayName.trim() || username,
      role: 'admin',
      saltHex,
      hashHex,
      permissions: sanitizePermissions(input.permissions),
      active: input.active,
      createdBy: actor,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    users.push(record);
    writeJson(ADMIN_USERS_KEY, users);
    appendLog(actor, 'CREATE_USER', username, `Created user with ${record.permissions.length} permission(s).`);

    return {
      success: true,
      data: {
        username: record.username,
        displayName: record.displayName,
        role: record.role,
        permissions: record.permissions,
        active: record.active,
        createdBy: record.createdBy,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
      },
    };
  } catch (err) {
    return { success: false, code: 'FORBIDDEN', error: (err as Error).message };
  }
}

export function updateSandboxAdminUser(
  token: string,
  input: {
    username: string;
    displayName?: string;
    permissions: AdminPermission[];
    active: boolean;
  },
): ApiResponse<AdminUserRecord> {
  try {
    const actor = requireSandboxPermission(token, 'manage_users');
    const primary = readJson<StoredAdminCredential | null>(ADMIN_CRED_KEY, null);
    if (primary && primary.username.toLowerCase() === input.username.trim().toLowerCase()) {
      return { success: false, error: 'Primary Super Admin cannot be modified.' };
    }
    const users = readJson<StoredSandboxUser[]>(ADMIN_USERS_KEY, []);
    const idx = users.findIndex((u) => u.username.toLowerCase() === input.username.trim().toLowerCase());
    if (idx === -1) return { success: false, error: 'User not found.' };

    const updated: StoredSandboxUser = {
      ...users[idx],
      displayName: input.displayName?.trim() || users[idx].displayName,
      permissions: sanitizePermissions(input.permissions),
      active: input.active,
      updatedAt: new Date().toISOString(),
    };
    users[idx] = updated;
    writeJson(ADMIN_USERS_KEY, users);
    appendLog(
      actor,
      'UPDATE_USER_ACCESS',
      updated.username,
      `Active=${updated.active ? 'YES' : 'NO'}, Permissions=${updated.permissions.join(',')}`,
    );

    return {
      success: true,
      data: {
        username: updated.username,
        displayName: updated.displayName,
        role: updated.role,
        permissions: updated.permissions,
        active: updated.active,
        createdBy: updated.createdBy,
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      },
    };
  } catch (err) {
    return { success: false, code: 'FORBIDDEN', error: (err as Error).message };
  }
}

export async function resetSandboxAdminUserPassword(
  token: string,
  username: string,
  newPassword: string,
  currentPassword?: string,
): Promise<ApiResponse<boolean>> {
  try {
    const sess = requireValidSession(token);
    if (sess.role !== 'super_admin' && !sess.permissions.includes('manage_users')) {
      return { success: false, code: 'FORBIDDEN', error: 'Permission denied for this action.' };
    }
    if (newPassword.length < 8) {
      return { success: false, error: 'Password must be at least 8 characters long.' };
    }
    const primary = readJson<StoredAdminCredential | null>(ADMIN_CRED_KEY, null);
    if (primary && primary.username.toLowerCase() === username.trim().toLowerCase()) {
      if (sess.role !== 'super_admin') {
        return {
          success: false,
          code: 'FORBIDDEN',
          error: 'Only the Primary Super Admin can change the Super Admin password.',
        };
      }
      if (!currentPassword) {
        return {
          success: false,
          error: 'Current password is required to change the Super Admin password.',
        };
      }
      const currentHash = await hashPassphrase(currentPassword, primary.saltHex);
      let mismatch = currentHash.length ^ primary.hashHex.length;
      for (let i = 0; i < currentHash.length; i += 1) {
        mismatch |= currentHash.charCodeAt(i) ^ (primary.hashHex.charCodeAt(i) || 0);
      }
      if (mismatch !== 0) {
        return { success: false, code: 'INVALID_CREDENTIALS', error: 'Current password is incorrect.' };
      }
      if (currentPassword === newPassword) {
        return { success: false, error: 'New password must be different from the current password.' };
      }

      const newSalt = generateRandomHex(16);
      const newHash = await hashPassphrase(newPassword, newSalt);
      writeJson(ADMIN_CRED_KEY, { ...primary, saltHex: newSalt, hashHex: newHash });
      appendLog(
        sess.username,
        'CHANGE_SUPER_ADMIN_PASSWORD',
        primary.username,
        'Primary Super Admin password updated.',
      );
      return { success: true, data: true };
    }
    const users = readJson<StoredSandboxUser[]>(ADMIN_USERS_KEY, []);
    const idx = users.findIndex((u) => u.username.toLowerCase() === username.trim().toLowerCase());
    if (idx === -1) return { success: false, error: 'User not found.' };

    const saltHex = generateRandomHex(16);
    const hashHex = await hashPassphrase(newPassword, saltHex);
    users[idx] = { ...users[idx], saltHex, hashHex, updatedAt: new Date().toISOString() };
    writeJson(ADMIN_USERS_KEY, users);
    appendLog(sess.username, 'RESET_PASSWORD', users[idx].username, 'Password reset by Super Admin.');
    return { success: true, data: true };
  } catch (err) {
    return { success: false, code: 'FORBIDDEN', error: (err as Error).message };
  }
}

export function deleteSandboxAdminUser(token: string, username: string): ApiResponse<boolean> {
  try {
    const actor = requireSandboxPermission(token, 'manage_users');
    const primary = readJson<StoredAdminCredential | null>(ADMIN_CRED_KEY, null);
    if (primary && primary.username.toLowerCase() === username.trim().toLowerCase()) {
      return { success: false, error: 'Primary Super Admin cannot be deleted.' };
    }
    const users = readJson<StoredSandboxUser[]>(ADMIN_USERS_KEY, []);
    const next = users.filter((u) => u.username.toLowerCase() !== username.trim().toLowerCase());
    if (next.length === users.length) return { success: false, error: 'User not found.' };

    writeJson(ADMIN_USERS_KEY, next);
    appendLog(actor, 'DELETE_USER', username.trim(), 'Deleted user account.');
    return { success: true, data: true };
  } catch (err) {
    return { success: false, code: 'FORBIDDEN', error: (err as Error).message };
  }
}

const sandboxLookupTokens = new Map<string, { allowedRefs: string[]; expiresAtMs: number }>();

export function lookupSandboxPublicReports(
  queryType: 'reference' | 'mobile',
  queryValue: string,
): ApiResponse<PublicLookupResult> {
  const raw = queryValue.trim();
  const normalized = queryType === 'reference' ? raw.toUpperCase() : raw.replace(/\D/g, '');
  if (queryType === 'reference' && !/^PTN-\d{4}-\d{6}$/.test(normalized)) {
    return {
      success: false,
      code: 'VALIDATION_FAILED',
      error: 'Enter a valid reference number (example: PTN-2026-000001).',
    };
  }
  if (queryType === 'mobile' && !/^[6-9]\d{9}$/.test(normalized)) {
    return {
      success: false,
      code: 'VALIDATION_FAILED',
      error: 'Enter a valid 10-digit mobile number.',
    };
  }

  const reports = readJson<TeacherReport[]>(REPORTS_KEY, []);
  const matched = reports
    .filter((r) =>
      queryType === 'reference'
        ? r.referenceNo.toUpperCase() === normalized
        : r.mobileNumber.replace(/\D/g, '') === normalized,
    )
    .slice(0, 20);

  if (matched.length === 0) {
    return {
      success: false,
      code: 'NOT_FOUND',
      error: 'No report was found matching your details. Please check and try again.',
    };
  }

  const lookupToken = generateRandomHex(24);
  sandboxLookupTokens.set(lookupToken, {
    allowedRefs: matched.map((r) => r.referenceNo),
    expiresAtMs: Date.now() + 15 * 60 * 1000,
  });

  const publicRecords: PublicReportRecord[] = matched.map((r) => ({
    referenceNo: r.referenceNo,
    submissionDate: r.submissionDate,
    teacherName: r.teacherName,
    mobileNumber: r.mobileNumber,
    emailId: r.emailId,
    gender: r.gender,
    category: r.category,
    teacherType: r.teacherType,
    otherTeacherType: r.otherTeacherType,
    udiseCode: r.udiseCode,
    schoolName: r.schoolName,
    block: r.block,
    submissionStatus: r.submissionStatus,
    adminRemarks: r.adminRemarks,
    lastUpdated: r.lastUpdated,
    problemDescription: r.problemDescription,
    problemType: r.problemType,
    hasScreenshot: Boolean(r.screenshotFileId),
  }));

  return { success: true, data: { reports: publicRecords, lookupToken } };
}

export async function getSandboxPublicReportScreenshot(
  referenceNo: string,
  lookupToken: string,
): Promise<ApiResponse<{ dataUrl: string; mimeType: string; fileName: string }>> {
  const normalizedRef = referenceNo.trim().toUpperCase();
  const entry = sandboxLookupTokens.get(lookupToken);
  if (!entry || Date.now() > entry.expiresAtMs || !entry.allowedRefs.includes(normalizedRef)) {
    return {
      success: false,
      code: 'UNAUTHORIZED',
      error: 'Lookup session expired or invalid. Please search again.',
    };
  }
  const reports = readJson<TeacherReport[]>(REPORTS_KEY, []);
  const found = reports.find((r) => r.referenceNo.toUpperCase() === normalizedRef);
  if (!found || !found.screenshotFileId) {
    return { success: false, code: 'NOT_FOUND', error: 'Screenshot not available.' };
  }
  const record = await getScreenshotRecord(found.screenshotFileId);
  if (!record) {
    return { success: false, code: 'NOT_FOUND', error: 'Screenshot file not found.' };
  }
  return {
    success: true,
    data: {
      dataUrl: `data:${record.mimeType};base64,${record.base64Data}`,
      mimeType: record.mimeType,
      fileName: record.fileName,
    },
  };
}
