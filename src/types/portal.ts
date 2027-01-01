export const GENDER_OPTIONS = [
  'Male',
  'Female',
  'Other',
  "Don't wish to specify",
] as const;

export type GenderOption = (typeof GENDER_OPTIONS)[number];

export const CATEGORY_OPTIONS = ['GEN', 'SC', 'ST', 'OBC', 'EBC'] as const;

export type CategoryOption = (typeof CATEGORY_OPTIONS)[number];

export const TEACHER_TYPE_OPTIONS = [
  'TRE-1',
  'TRE-2',
  'TRE-3',
  'Exclusive-1',
  'Exclusive-2',
  'Exclusive-3',
  'Niyojit',
  'Other',
] as const;

export type TeacherTypeOption = (typeof TEACHER_TYPE_OPTIONS)[number];

export const REPORT_STATUS_OPTIONS = [
  'Pending',
  'Under Review',
  'Resolved',
  'Rejected',
] as const;

export type ReportStatus = (typeof REPORT_STATUS_OPTIONS)[number];

/**
 * Official list of the 23 administrative blocks in Patna District, Bihar.
 * Mirrors the Block_Master worksheet in Google Sheets.
 */
export const PATNA_BLOCKS = [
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
] as const;

export type PatnaBlock = (typeof PATNA_BLOCKS)[number];

export interface ReportFormValues {
  teacherName: string;
  mobileNumber: string;
  emailId: string;
  gender: GenderOption | '';
  category: CategoryOption | '';
  teacherType: TeacherTypeOption | '';
  otherTeacherType: string;
  udiseCode: string;
  schoolName: string;
  block: string;
  problemDescription: string;
  problemType: string;
}

export interface ValidatedScreenshot {
  file: File;
  previewUrl: string;
  detectedMime: 'image/png' | 'image/jpeg' | 'image/webp';
  sizeBytes: number;
  base64Data: string;
  checksumHex: string;
  sanitizedExtension: 'png' | 'jpg' | 'webp';
}

export interface TeacherReport {
  referenceNo: string;
  submissionDate: string;
  teacherName: string;
  mobileNumber: string;
  emailId: string;
  gender: GenderOption;
  category: CategoryOption;
  teacherType: TeacherTypeOption;
  otherTeacherType: string;
  udiseCode: string;
  schoolName: string;
  block: string;
  screenshotFileId: string;
  submissionStatus: ReportStatus;
  adminRemarks: string;
  lastUpdated: string;
  problemDescription: string;
  problemType: string;
  screenshotUrl?: string;
}

export interface AdminLogEntry {
  timestamp: string;
  adminEmail: string;
  action: string;
  referenceNo: string;
  details: string;
}

export interface DashboardStatistics {
  totalReports: number;
  pending: number;
  underReview: number;
  resolved: number;
  rejected: number;
  byBlock: Record<string, number>;
  byTeacherType: Record<string, number>;
  byCategory: Record<string, number>;
}

export interface ReportSearchFilters {
  query: string;
  block: string;
  teacherType: string;
  category: string;
  status: string;
  submissionDate: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  code?: string;
}

export interface SubmissionResult {
  referenceNo: string;
  submissionDate: string;
  status: ReportStatus;
}

export interface PublicReportRecord {
  referenceNo: string;
  submissionDate: string;
  teacherName: string;
  mobileNumber: string;
  emailId: string;
  gender: GenderOption;
  category: CategoryOption;
  teacherType: TeacherTypeOption;
  otherTeacherType: string;
  udiseCode: string;
  schoolName: string;
  block: string;
  submissionStatus: ReportStatus;
  adminRemarks: string;
  lastUpdated: string;
  problemDescription: string;
  problemType: string;
  hasScreenshot: boolean;
}

export interface PublicLookupResult {
  reports: PublicReportRecord[];
  lookupToken: string;
}

export type AdminRole = 'super_admin' | 'admin';

export const ALL_ADMIN_PERMISSIONS = [
  'view_reports',
  'view_screenshots',
  'update_status',
  'export_csv',
  'submit_reports',
  'view_logs',
  'manage_setup',
  'manage_users',
] as const;

export type AdminPermission = (typeof ALL_ADMIN_PERMISSIONS)[number];

export const ADMIN_PERMISSION_LABELS: Record<
  AdminPermission,
  { hi: string; en: string }
> = {
  view_reports: { hi: 'रिपोर्ट सूची व विवरण देखें', en: 'View reports list & details' },
  view_screenshots: { hi: 'निजी स्क्रीनशॉट देखें', en: 'View private screenshots' },
  update_status: {
    hi: 'स्थिति, टिप्पणी व समस्या प्रकार बदलें',
    en: 'Update status, remarks & problem type',
  },
  export_csv: { hi: 'CSV डाउनलोड करें', en: 'Export reports to CSV' },
  submit_reports: { hi: 'नई रिपोर्ट दर्ज करें', en: 'Submit new reports' },
  view_logs: { hi: 'एडमिन लॉग देखें', en: 'View admin audit logs' },
  manage_setup: { hi: 'गाइड व सेटअप देखें', en: 'Access Setup & Guide' },
  manage_users: { hi: 'यूज़र प्रबंधन (User Management)', en: 'Manage users & access' },
};

export interface AdminUserRecord {
  username: string;
  displayName: string;
  role: AdminRole;
  permissions: AdminPermission[];
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  isPrimarySuperAdmin?: boolean;
}

export interface AdminSession {
  token: string;
  email: string;
  displayName?: string;
  role: AdminRole;
  permissions: AdminPermission[];
  mode: 'gas' | 'sandbox';
  expiresAt: string;
}

export interface BackendConnectionConfig {
  mode: 'gas' | 'sandbox';
  gasWebAppUrl: string;
  turnstileSiteKey: string;
}

export interface SubmissionFormErrors {
  teacherName?: string;
  mobileNumber?: string;
  emailId?: string;
  gender?: string;
  category?: string;
  teacherType?: string;
  otherTeacherType?: string;
  udiseCode?: string;
  schoolName?: string;
  block?: string;
  problemDescription?: string;
  screenshot?: string;
  turnstile?: string;
}
