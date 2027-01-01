import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Download,
  FilePlus2,
  FileSpreadsheet,
  History,
  LogOut,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  STATUS_LABELS,
  TEACHER_TYPE_LABELS,
  type Language,
} from '../i18n/translations';
import {
  CATEGORY_OPTIONS,
  PATNA_BLOCKS,
  REPORT_STATUS_OPTIONS,
  TEACHER_TYPE_OPTIONS,
  type AdminLogEntry,
  type AdminPermission,
  type AdminSession,
  type DashboardStatistics,
  type ReportSearchFilters,
  type ReportStatus,
  type SubmissionResult,
  type TeacherReport,
} from '../types/portal';
import {
  adminLogout,
  fetchAdminAuditLogs,
  fetchDashboardStatistics,
  logAdminExport,
  searchAdminReports,
} from '../utils/api';
import { downloadReportsAsCsv } from '../utils/exportCsv';
import { formatDisplayDateTime, formatShortDate } from '../utils/formatting';
import { DeploymentView } from './DeploymentView';
import { ReportDetailModal } from './ReportDetailModal';
import { ReportingForm } from './ReportingForm';
import { SuccessScreen } from './SuccessScreen';
import { UserManagementView } from './UserManagementView';

interface AdminDashboardProps {
  language: Language;
  session: AdminSession;
  turnstileSiteKey: string;
  onLogout: () => void;
  onConfigChanged: () => void;
}

type AdminTab = 'reports' | 'submit' | 'logs' | 'users' | 'setup';

const EMPTY_FILTERS: ReportSearchFilters = {
  query: '',
  block: '',
  teacherType: '',
  category: '',
  status: '',
  submissionDate: '',
};

const EMPTY_STATS: DashboardStatistics = {
  totalReports: 0,
  pending: 0,
  underReview: 0,
  resolved: 0,
  rejected: 0,
  byBlock: {},
  byTeacherType: {},
  byCategory: {},
};

function statusTextClass(status: ReportStatus): string {
  switch (status) {
    case 'Pending':
      return 'text-[#9E4F0A]';
    case 'Under Review':
      return 'text-[#163A66]';
    case 'Resolved':
      return 'text-[#145C36]';
    case 'Rejected':
      return 'text-red-700';
  }
}

export function AdminDashboard({
  language,
  session,
  turnstileSiteKey,
  onLogout,
  onConfigChanged,
}: AdminDashboardProps) {
  const isHi = language === 'hi';
  const hasPerm = useCallback(
    (perm: AdminPermission) =>
      session.role === 'super_admin' || session.permissions.includes(perm),
    [session.role, session.permissions],
  );
  const canViewReports = hasPerm('view_reports');
  const canExportCsv = hasPerm('export_csv');
  const canSubmitReports = hasPerm('submit_reports');
  const canViewLogs = hasPerm('view_logs');
  const canManageUsers = session.role === 'super_admin' || hasPerm('manage_users');
  const canManageSetup = hasPerm('manage_setup');

  const initialTab: AdminTab = canViewReports
    ? 'reports'
    : canSubmitReports
      ? 'submit'
      : canViewLogs
        ? 'logs'
        : canManageUsers
          ? 'users'
          : 'setup';

  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);
  const [stats, setStats] = useState<DashboardStatistics>(EMPTY_STATS);
  const [reports, setReports] = useState<TeacherReport[]>([]);
  const [logs, setLogs] = useState<AdminLogEntry[]>([]);
  const [filters, setFilters] = useState<ReportSearchFilters>(EMPTY_FILTERS);
  const [selectedReport, setSelectedReport] = useState<TeacherReport | null>(null);
  const [adminSubmitResult, setAdminSubmitResult] = useState<SubmissionResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(true);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const [statsRes, reportsRes, logsRes] = await Promise.all([
        fetchDashboardStatistics(session),
        canViewReports ? searchAdminReports(session, filters) : Promise.resolve(null),
        canViewLogs ? fetchAdminAuditLogs(session) : Promise.resolve(null),
      ]);

      if (statsRes.code === 'UNAUTHORIZED' || reportsRes?.code === 'UNAUTHORIZED') {
        onLogout();
        return;
      }

      if (statsRes.success && statsRes.data) setStats(statsRes.data);
      if (reportsRes) {
        if (reportsRes.success && reportsRes.data) setReports(reportsRes.data);
        else if (reportsRes.error) setError(reportsRes.error);
      }

      if (logsRes && logsRes.success && logsRes.data) setLogs(logsRes.data);
    } catch {
      setError(
        isHi
          ? 'डैशबोर्ड डेटा लोड नहीं हो सका। कृपया रिफ़्रेश करें या कनेक्शन जाँचें।'
          : 'Could not load dashboard data. Please refresh or check your backend connection.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [session, filters, onLogout, isHi, canViewReports, canViewLogs]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleLogout = async () => {
    await adminLogout(session);
    onLogout();
  };

  const handleExport = async () => {
    if (reports.length === 0) return;
    downloadReportsAsCsv(reports);
    await logAdminExport(session, reports.length);
    const logsRes = await fetchAdminAuditLogs(session);
    if (logsRes.success && logsRes.data) setLogs(logsRes.data);
  };

  const handleReportUpdated = (updated: TeacherReport) => {
    setSelectedReport(updated);
    void loadData();
  };

  const handleAdminFormSuccess = (result: SubmissionResult) => {
    setAdminSubmitResult(result);
    void loadData();
  };

  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#9E4F0A] tracking-wide">
            {isHi ? 'प्रशासक नियंत्रण कक्ष' : 'Administrator Console'}
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-[#0F2A4A]">
            {isHi ? 'एडमिन डैशबोर्ड' : 'Admin Dashboard'}
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            {isHi ? 'लॉगिन यूज़र:' : 'Signed in as'}{' '}
            <span className="font-semibold text-slate-900">{session.email}</span>
            {session.role === 'super_admin' && (
              <span className="ml-1.5 rounded bg-[#E8EEF5] px-1.5 py-0.5 text-[10px] font-bold text-[#0F2A4A]">
                Super Admin
              </span>
            )}{' '}
            ·{' '}
            {session.mode === 'gas'
              ? isHi
                ? 'लाइव Google Sheets व Drive'
                : 'Live Google Sheets & Drive'
              : isHi
                ? 'स्थानीय ब्राउज़र सैंडबॉक्स'
                : 'Local Browser Sandbox'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeTab === 'reports' && (
            <>
              <button
                type="button"
                onClick={() => void loadData()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors min-h-[38px]"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {isHi ? 'रिफ़्रेश' : 'Refresh'}
              </button>
              {canExportCsv && (
                <button
                  type="button"
                  onClick={handleExport}
                  disabled={reports.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#145C36] rounded-md hover:bg-[#157343] disabled:opacity-50 transition-colors min-h-[38px]"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  {isHi ? 'CSV डाउनलोड करें' : 'Export CSV'}
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 border border-red-700 rounded-md hover:bg-red-700 transition-colors min-h-[38px]"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            {isHi ? 'लॉग आउट' : 'Sign Out'}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 bg-white border border-slate-200 rounded-xl overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        {[
          {
            label: isHi ? 'कुल रिपोर्ट' : 'Total Reports',
            value: stats.totalReports,
            color: 'text-[#0F2A4A]',
          },
          { label: isHi ? 'लंबित' : 'Pending', value: stats.pending, color: 'text-[#9E4F0A]' },
          {
            label: isHi ? 'समीक्षाधीन' : 'Under Review',
            value: stats.underReview,
            color: 'text-[#163A66]',
          },
          { label: isHi ? 'निराकृत' : 'Resolved', value: stats.resolved, color: 'text-[#145C36]' },
          { label: isHi ? 'अस्वीकृत' : 'Rejected', value: stats.rejected, color: 'text-red-700' },
        ].map((metric) => (
          <div key={metric.label} className="p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-500">{metric.label}</div>
            <div className={`mt-1 text-2xl sm:text-3xl font-bold tabular-data ${metric.color}`}>
              {metric.value}
            </div>
          </div>
        ))}
      </div>

      {/* All Reporting & Setup Tabs inside Admin Login */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 overflow-x-auto">
        <div className="flex items-center gap-5 sm:gap-6" role="tablist">
          {canViewReports && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'reports'}
              onClick={() => setActiveTab('reports')}
              className={`inline-flex items-center gap-2 pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'reports'
                  ? 'border-[#0F2A4A] text-[#0F2A4A]'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
              {isHi ? 'रिपोर्ट सूची' : 'Teacher Reports'}
            </button>
          )}

          {canSubmitReports && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'submit'}
              onClick={() => {
                setActiveTab('submit');
                setAdminSubmitResult(null);
              }}
              className={`inline-flex items-center gap-2 pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'submit'
                  ? 'border-[#0F2A4A] text-[#0F2A4A]'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <FilePlus2 className="w-4 h-4" aria-hidden="true" />
              {isHi ? 'नई रिपोर्ट दर्ज करें' : 'New Report'}
            </button>
          )}

          {canViewLogs && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'logs'}
              onClick={() => setActiveTab('logs')}
              className={`inline-flex items-center gap-2 pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'logs'
                  ? 'border-[#0F2A4A] text-[#0F2A4A]'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <History className="w-4 h-4" aria-hidden="true" />
              {isHi ? 'एडमिन लॉग' : 'Admin Logs'}
            </button>
          )}

          {canManageUsers && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'users'}
              onClick={() => setActiveTab('users')}
              className={`inline-flex items-center gap-2 pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'users'
                  ? 'border-[#0F2A4A] text-[#0F2A4A]'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <Users className="w-4 h-4" aria-hidden="true" />
              {isHi ? 'यूज़र प्रबंधन' : 'Users'}
            </button>
          )}

          {canManageSetup && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'setup'}
              onClick={() => setActiveTab('setup')}
              className={`inline-flex items-center gap-2 pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'setup'
                  ? 'border-[#0F2A4A] text-[#0F2A4A]'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
              {isHi ? 'गाइड व सेटअप' : 'Setup & Guide'}
            </button>
          )}
        </div>

        {activeTab === 'reports' && (
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className="inline-flex items-center gap-1.5 pb-3 text-xs font-semibold text-[#163A66] hover:underline whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            {showFilters
              ? isHi
                ? 'फ़िल्टर छिपाएँ'
                : 'Hide Filters'
              : isHi
                ? 'फ़िल्टर दिखाएँ'
                : 'Show Filters'}
            {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </button>
        )}
      </div>

      {error && activeTab === 'reports' && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg bg-red-50 border border-red-200 p-4 text-sm text-red-800"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-700" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {activeTab === 'reports' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {showFilters && (
            <div className="p-4 sm:p-5 bg-[#F8FAFC] border-b border-slate-200 space-y-4">
              <div className="relative">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  placeholder={
                    isHi
                      ? 'रेफ़रेंस नंबर, शिक्षक नाम, मोबाइल नंबर या UDISE कोड से खोजें…'
                      : 'Search by Reference No., Teacher Name, Mobile Number, or UDISE Code…'
                  }
                  value={filters.query}
                  onChange={(e) => setFilters((prev) => ({ ...prev, query: e.target.value }))}
                  className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 min-h-[40px] focus:border-[#0F2A4A] focus:outline-none focus:ring-2 focus:ring-[#163A66]/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <select
                  aria-label={isHi ? 'प्रखंड के अनुसार फ़िल्टर' : 'Filter by block'}
                  value={filters.block}
                  onChange={(e) => setFilters((prev) => ({ ...prev, block: e.target.value }))}
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 min-h-[38px]"
                >
                  <option value="">{isHi ? 'सभी प्रखंड' : 'All Blocks'}</option>
                  {PATNA_BLOCKS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>

                <select
                  aria-label={isHi ? 'शिक्षक प्रकार के अनुसार फ़िल्टर' : 'Filter by teacher type'}
                  value={filters.teacherType}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, teacherType: e.target.value }))
                  }
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 min-h-[38px]"
                >
                  <option value="">{isHi ? 'सभी शिक्षक प्रकार' : 'All Teacher Types'}</option>
                  {TEACHER_TYPE_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {TEACHER_TYPE_LABELS[language][t]}
                    </option>
                  ))}
                </select>

                <select
                  aria-label={isHi ? 'कोटि के अनुसार फ़िल्टर' : 'Filter by category'}
                  value={filters.category}
                  onChange={(e) => setFilters((prev) => ({ ...prev, category: e.target.value }))}
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 min-h-[38px]"
                >
                  <option value="">{isHi ? 'सभी कोटियाँ' : 'All Categories'}</option>
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[language][c]}
                    </option>
                  ))}
                </select>

                <select
                  aria-label={isHi ? 'स्थिति के अनुसार फ़िल्टर' : 'Filter by status'}
                  value={filters.status}
                  onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value }))}
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 min-h-[38px]"
                >
                  <option value="">{isHi ? 'सभी स्थितियाँ' : 'All Statuses'}</option>
                  {REPORT_STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[language][s]}
                    </option>
                  ))}
                </select>

                <input
                  type="date"
                  aria-label={isHi ? 'तिथि के अनुसार फ़िल्टर' : 'Filter by submission date'}
                  value={filters.submissionDate}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, submissionDate: e.target.value }))
                  }
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 min-h-[38px]"
                />
              </div>

              {activeFilterCount > 0 && (
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span className="tabular-data">
                    {isHi
                      ? `${reports.length} रिपोर्ट मिलीं`
                      : `Showing ${reports.length} matching report${reports.length === 1 ? '' : 's'}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFilters(EMPTY_FILTERS)}
                    className="font-semibold text-[#163A66] hover:underline"
                  >
                    {isHi ? 'सभी फ़िल्टर हटाएँ' : 'Clear all filters'}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600 tracking-wide">
                  <th className="py-3 px-4 whitespace-nowrap">
                    {isHi ? 'रेफ़रेंस नं.' : 'Reference No.'}
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">{isHi ? 'तिथि' : 'Date'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    {isHi ? 'शिक्षक / कर्मी' : 'Teacher / Staff'}
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    {isHi ? 'प्रकार / कोटि' : 'Type / Cat'}
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    {isHi ? 'विद्यालय व प्रखंड' : 'School & Block'}
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    {isHi ? 'समस्या प्रकार' : 'Problem Type'}
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">UDISE</th>
                  <th className="py-3 px-4 whitespace-nowrap">{isHi ? 'स्थिति' : 'Status'}</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    {isHi ? 'कार्रवाई' : 'Action'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 px-6 text-center">
                      <p className="text-sm font-semibold text-slate-800">
                        {isLoading
                          ? isHi
                            ? 'रिपोर्ट लोड हो रही हैं…'
                            : 'Loading reports…'
                          : activeFilterCount > 0
                            ? isHi
                              ? 'इन फ़िल्टर से कोई रिपोर्ट नहीं मिली।'
                              : 'No reports match the current filters.'
                            : isHi
                              ? 'अभी कोई रिपोर्ट दर्ज नहीं हुई है।'
                              : 'No reports submitted yet.'}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {activeFilterCount > 0
                          ? isHi
                            ? 'खोज शब्द बदलें या फ़िल्टर हटाएँ।'
                            : 'Try adjusting your search query or clearing filters.'
                          : isHi
                            ? 'सार्वजनिक फ़ॉर्म से सबमिट की गई रिपोर्ट यहाँ स्वतः दिखाई देंगी।'
                            : 'Submissions made through the public reporting form will appear here automatically.'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  reports.map((report) => (
                    <tr
                      key={report.referenceNo}
                      className="hover:bg-[#F4F6FA]/70 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-[#0F2A4A] tabular-data whitespace-nowrap">
                        {report.referenceNo}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 tabular-data whitespace-nowrap">
                        {formatShortDate(report.submissionDate)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 whitespace-nowrap">
                          {report.teacherName}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-data">
                          {report.mobileNumber}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {report.teacherType} · {report.category}
                      </td>
                      <td className="py-3 px-4 max-w-[240px]">
                        <div className="text-xs font-medium text-slate-900 truncate">
                          {report.schoolName}
                        </div>
                        <div className="text-xs text-slate-500">{report.block}</div>
                      </td>
                      <td className="py-3 px-4 max-w-[200px]">
                        <div
                          className="text-xs font-medium text-red-700 truncate"
                          title={report.problemType || ''}
                        >
                          {report.problemType || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-data whitespace-nowrap">
                        {report.udiseCode}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${statusTextClass(report.submissionStatus)}`}
                        >
                          {STATUS_LABELS[language][report.submissionStatus]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedReport(report)}
                          className="text-xs font-semibold text-[#0F2A4A] hover:underline"
                        >
                          {isHi ? 'विवरण देखें' : 'View Details'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'submit' && (
        <div className="pt-2">
          {adminSubmitResult ? (
            <SuccessScreen
              language={language}
              result={adminSubmitResult}
              onClose={() => {
                setAdminSubmitResult(null);
                setActiveTab('reports');
              }}
            />
          ) : (
            <ReportingForm
              language={language}
              turnstileSiteKey={turnstileSiteKey}
              onSuccess={handleAdminFormSuccess}
            />
          )}
        </div>
      )}

      {activeTab === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600 tracking-wide">
                  <th className="py-3 px-4 whitespace-nowrap">{isHi ? 'समय' : 'Timestamp'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    {isHi ? 'एडमिन यूज़र' : 'Admin User'}
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">{isHi ? 'गतिविधि' : 'Action'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    {isHi ? 'रेफ़रेंस नं.' : 'Reference No.'}
                  </th>
                  <th className="py-3 px-4">{isHi ? 'विवरण' : 'Details'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 px-6 text-center text-sm text-slate-600">
                      {isHi
                        ? 'अभी कोई प्रशासक गतिविधि दर्ज नहीं हुई है।'
                        : 'No administrator actions have been logged yet.'}
                    </td>
                  </tr>
                ) : (
                  logs.map((entry, idx) => (
                    <tr key={`${entry.timestamp}-${idx}`} className="hover:bg-[#F4F6FA]/60">
                      <td className="py-3 px-4 text-xs text-slate-600 tabular-data whitespace-nowrap">
                        {formatDisplayDateTime(entry.timestamp)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-800 whitespace-nowrap">
                        {entry.adminEmail}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono font-semibold text-[#0F2A4A] whitespace-nowrap">
                        {entry.action}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-700 tabular-data whitespace-nowrap">
                        {entry.referenceNo}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">{entry.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'users' && canManageUsers && (
        <div className="pt-2">
          <UserManagementView language={language} session={session} />
        </div>
      )}

      {activeTab === 'setup' && canManageSetup && (
        <div className="pt-2">
          <DeploymentView language={language} onConfigChanged={onConfigChanged} />
        </div>
      )}

      {selectedReport && (
        <ReportDetailModal
          language={language}
          report={selectedReport}
          session={session}
          onClose={() => setSelectedReport(null)}
          onUpdated={handleReportUpdated}
        />
      )}
    </div>
  );
}
