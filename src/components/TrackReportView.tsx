import { useCallback, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Eye,
  FileSearch,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Search,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  GENDER_LABELS,
  STATUS_LABELS,
  TEACHER_TYPE_LABELS,
  type Language,
} from '../i18n/translations';
import type { PublicReportRecord, ReportStatus } from '../types/portal';
import {
  fetchPublicReportScreenshot,
  getBackendConfig,
  lookupPublicReports,
} from '../utils/api';
import { formatDisplayDateTime } from '../utils/formatting';
import { TurnstileWidget } from './TurnstileWidget';

interface TrackReportViewProps {
  language: Language;
  turnstileSiteKey: string;
  onGoToReportForm: () => void;
}

type QueryType = 'reference' | 'mobile';

interface ScreenshotState {
  loading: boolean;
  dataUrl?: string;
  fileName?: string;
  error?: string;
}

function statusBadgeClasses(status: ReportStatus): string {
  switch (status) {
    case 'Resolved':
      return 'bg-[#EEF7F2] text-[#145C36] border border-emerald-300';
    case 'Under Review':
      return 'bg-[#EBF2FA] text-[#163A66] border border-blue-300';
    case 'Rejected':
      return 'bg-red-50 text-red-800 border border-red-300';
    default:
      return 'bg-amber-50 text-amber-900 border border-amber-300';
  }
}

export function TrackReportView({
  language,
  turnstileSiteKey,
  onGoToReportForm,
}: TrackReportViewProps) {
  const isHi = language === 'hi';
  const backendMode = getBackendConfig().mode;

  const [queryType, setQueryType] = useState<QueryType>('reference');
  const [queryValue, setQueryValue] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  const [isSearching, setIsSearching] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [results, setResults] = useState<PublicReportRecord[] | null>(null);
  const [lookupToken, setLookupToken] = useState('');

  const [screenshots, setScreenshots] = useState<Record<string, ScreenshotState>>({});
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null);

  const handleTurnstileTokenChange = useCallback((token: string) => {
    setTurnstileToken(token);
  }, []);

  const loadScreenshotForReport = useCallback(
    async (referenceNo: string, activeLookupToken: string) => {
      setScreenshots((prev) => ({
        ...prev,
        [referenceNo]: { loading: true },
      }));

      const res = await fetchPublicReportScreenshot(referenceNo, activeLookupToken);
      if (!res.success || !res.data) {
        setScreenshots((prev) => ({
          ...prev,
          [referenceNo]: {
            loading: false,
            error:
              res.error ??
              (isHi ? 'स्क्रीनशॉट लोड नहीं हो सका।' : 'Could not load screenshot.'),
          },
        }));
        return;
      }

      setScreenshots((prev) => ({
        ...prev,
        [referenceNo]: {
          loading: false,
          dataUrl: res.data!.dataUrl,
          fileName: res.data!.fileName,
        },
      }));
    },
    [isHi],
  );

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSearching) return;

    setErrorText('');
    setResults(null);
    setScreenshots({});
    setLookupToken('');

    const raw = queryValue.trim();
    if (queryType === 'reference') {
      const normalizedRef = raw.toUpperCase();
      if (!/^PTN-\d{4}-\d{6}$/.test(normalizedRef)) {
        setErrorText(
          isHi
            ? 'कृपया सही रेफ़रेंस नंबर दर्ज करें (उदाहरण: PTN-2026-000001)।'
            : 'Please enter a valid reference number (example: PTN-2026-000001).',
        );
        return;
      }
    } else {
      const digits = raw.replace(/\D/g, '');
      if (!/^[6-9]\d{9}$/.test(digits)) {
        setErrorText(
          isHi
            ? 'कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।'
            : 'Please enter a valid 10-digit mobile number.',
        );
        return;
      }
    }

    if (backendMode === 'gas' && turnstileSiteKey && !turnstileToken) {
      setErrorText(
        isHi
          ? 'कृपया खोजने से पहले सुरक्षा सत्यापन (Turnstile) पूरा करें।'
          : 'Please complete the security verification before searching.',
      );
      return;
    }

    setIsSearching(true);
    try {
      const res = await lookupPublicReports(queryType, raw, turnstileToken);
      if (!res.success || !res.data) {
        setErrorText(
          res.error ??
            (isHi
              ? 'कोई रिपोर्ट नहीं मिली। कृपया विवरण जाँचकर पुनः प्रयास करें।'
              : 'No matching report was found. Please check your input and retry.'),
        );
        return;
      }

      setResults(res.data.reports);
      setLookupToken(res.data.lookupToken);

      // Auto-load screenshot when a single report is returned
      if (res.data.reports.length === 1 && res.data.reports[0].hasScreenshot) {
        void loadScreenshotForReport(res.data.reports[0].referenceNo, res.data.lookupToken);
      }
    } finally {
      setIsSearching(false);
      // Turnstile tokens are single-use; refresh widget for any subsequent lookup
      setTurnstileToken('');
      setTurnstileResetKey((k) => k + 1);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold text-[#0F2A4A] flex items-center gap-2.5">
            <FileSearch className="w-6 h-6 shrink-0" aria-hidden="true" />
            <span>{isHi ? 'अपनी रिपोर्ट की स्थिति देखें' : 'Track Your Submitted Report'}</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isHi
              ? 'अपने रेफ़रेंस नंबर या पंजीकृत मोबाइल नंबर से दर्ज समस्या का पूरा विवरण, स्क्रीनशॉट और एडमिन की टिप्पणी देखें।'
              : 'Enter your Reference Number or registered Mobile Number to view your full report details, uploaded screenshot, and admin remarks.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToReportForm}
          className="text-xs sm:text-sm font-semibold text-[#163A66] hover:underline whitespace-nowrap self-start sm:self-auto"
        >
          {isHi ? '← नई समस्या दर्ज करें' : '← Submit New Issue'}
        </button>
      </div>

      {/* Search Card */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-xs space-y-5"
      >
        <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#F4F6FA] border border-slate-200 max-w-md">
          <button
            type="button"
            onClick={() => {
              setQueryType('reference');
              setQueryValue('');
              setErrorText('');
            }}
            className={`px-3 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors ${
              queryType === 'reference'
                ? 'bg-[#0F2A4A] text-white'
                : 'text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            {isHi ? 'रेफ़रेंस नंबर द्वारा' : 'By Reference No.'}
          </button>
          <button
            type="button"
            onClick={() => {
              setQueryType('mobile');
              setQueryValue('');
              setErrorText('');
            }}
            className={`px-3 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors ${
              queryType === 'mobile'
                ? 'bg-[#0F2A4A] text-white'
                : 'text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            {isHi ? 'मोबाइल नंबर द्वारा' : 'By Mobile Number'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
          <div>
            <label
              htmlFor="track-query-input"
              className="block text-sm font-semibold text-slate-800 mb-1.5"
            >
              {queryType === 'reference'
                ? isHi
                  ? 'रेफ़रेंस नंबर (Reference No.) *'
                  : 'Reference Number *'
                : isHi
                  ? 'पंजीकृत मोबाइल नंबर (10 अंक) *'
                  : 'Registered Mobile Number (10 digits) *'}
            </label>
            <input
              id="track-query-input"
              type={queryType === 'mobile' ? 'tel' : 'text'}
              inputMode={queryType === 'mobile' ? 'numeric' : 'text'}
              maxLength={queryType === 'mobile' ? 10 : 15}
              required
              value={queryValue}
              onChange={(e) => {
                const next =
                  queryType === 'mobile'
                    ? e.target.value.replace(/\D/g, '').slice(0, 10)
                    : e.target.value.toUpperCase();
                setQueryValue(next);
              }}
              placeholder={
                queryType === 'reference' ? 'PTN-2026-000001' : '9876543210'
              }
              className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono text-slate-900 min-h-[44px] focus:border-[#0F2A4A] focus:outline-none focus:ring-2 focus:ring-[#163A66]/20"
            />
          </div>

          <button
            type="submit"
            disabled={isSearching}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#0F2A4A] rounded-md hover:bg-[#163A66] disabled:opacity-65 min-h-[44px] transition-colors"
          >
            {isSearching ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="w-4 h-4" aria-hidden="true" />
            )}
            {isHi ? 'रिपोर्ट खोजें' : 'Search Report'}
          </button>
        </div>

        {/* Turnstile Security Verification */}
        {backendMode === 'gas' && turnstileSiteKey && (
          <div className="pt-1">
            <div className="text-xs font-semibold text-slate-700 mb-1.5">
              {isHi ? 'सुरक्षा सत्यापन' : 'Security Verification'}
            </div>
            <TurnstileWidget
              siteKey={turnstileSiteKey}
              action="track_status"
              language={language}
              resetSignal={turnstileResetKey}
              onTokenChange={handleTurnstileTokenChange}
            />
          </div>
        )}

        {errorText && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorText}</span>
          </div>
        )}
      </form>

      {/* Matched Reports */}
      {results && results.length > 0 && (
        <div className="space-y-5">
          <div className="text-xs font-semibold text-slate-600">
            {isHi
              ? `कुल ${results.length} रिपोर्ट मिलीं (नवीनतम पहले)`
              : `Found ${results.length} matching report(s) (newest first)`}
          </div>

          {results.map((report) => {
            const shot = screenshots[report.referenceNo];
            const hasRemark = Boolean(report.adminRemarks && report.adminRemarks.trim());

            return (
              <article
                key={report.referenceNo}
                className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden"
              >
                {/* Report Header */}
                <div className="px-5 py-4 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500">
                      {isHi ? 'रेफ़रेंस नंबर' : 'Reference No.'}
                    </div>
                    <div className="font-mono text-lg font-bold text-[#0F2A4A] tabular-data">
                      {report.referenceNo}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className={`inline-flex items-center px-3 py-1 rounded-md text-xs font-bold ${statusBadgeClasses(
                        report.submissionStatus,
                      )}`}
                    >
                      {STATUS_LABELS[language][report.submissionStatus]}
                    </span>
                    <div className="text-right text-[11px] text-slate-500 tabular-data">
                      <div>
                        {isHi ? 'दर्ज:' : 'Submitted:'}{' '}
                        {formatDisplayDateTime(report.submissionDate)}
                      </div>
                      <div>
                        {isHi ? 'अपडेट:' : 'Updated:'}{' '}
                        {formatDisplayDateTime(report.lastUpdated)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-5 sm:p-6 space-y-5">
                  {/* Admin Remark — Prominently Highlighted in RED */}
                  <div
                    role="region"
                    aria-label={isHi ? 'एडमिन की टिप्पणी' : 'Admin Remark'}
                    className={`rounded-lg p-4 border-2 ${
                      hasRemark
                        ? 'border-red-600 bg-red-50 text-red-950'
                        : 'border-red-300 bg-red-50/60 text-red-900'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-red-700 uppercase tracking-wide">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" aria-hidden="true" />
                      <span>
                        {isHi
                          ? 'एडमिन की टिप्पणी (Admin Remark)'
                          : 'Admin Remark'}
                      </span>
                    </div>
                    <p
                      className={`mt-2 text-sm sm:text-base whitespace-pre-wrap break-words ${
                        hasRemark
                          ? 'font-bold text-red-800'
                          : 'font-medium text-red-700/80 italic'
                      }`}
                    >
                      {hasRemark
                        ? report.adminRemarks
                        : isHi
                          ? 'अभी तक एडमिन द्वारा कोई टिप्पणी दर्ज नहीं की गई है।'
                          : 'No admin remark has been added yet.'}
                    </p>
                  </div>

                  {/* Problem Type & Description */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5">
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">
                        {isHi ? 'समस्या प्रकार (Problem Type)' : 'Problem Type'}
                      </div>
                      <div className="text-sm font-bold text-red-700 break-words">
                        {report.problemType || (isHi ? 'उल्लेख नहीं' : 'Not specified')}
                      </div>
                    </div>

                    <div className="md:col-span-2 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5">
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">
                        {isHi ? 'समस्या का विवरण (Problem Description)' : 'Problem Description'}
                      </div>
                      <p className="text-sm text-slate-900 whitespace-pre-wrap break-words">
                        {report.problemDescription || (isHi ? 'उपलब्ध नहीं' : 'Not provided')}
                      </p>
                    </div>
                  </div>

                  {/* All Submitted Teacher / Staff & School Details */}
                  <div>
                    <h2 className="text-xs font-bold uppercase tracking-wide text-[#0F2A4A] mb-3 pb-1.5 border-b border-slate-200">
                      {isHi ? 'दर्ज किया गया पूरा विवरण' : 'Submitted Details'}
                    </h2>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 text-sm">
                      <div>
                        <dt className="text-[11px] font-medium text-slate-500">
                          {isHi ? 'शिक्षक / कर्मी का नाम' : 'Teacher / Staff Name'}
                        </dt>
                        <dd className="font-semibold text-slate-900 break-words">
                          {report.teacherName}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-medium text-slate-500">
                          {isHi ? 'मोबाइल नंबर' : 'Mobile Number'}
                        </dt>
                        <dd className="font-mono font-semibold text-slate-900 tabular-data">
                          {report.mobileNumber}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-medium text-slate-500">
                          {isHi ? 'ईमेल आईडी' : 'Email ID'}
                        </dt>
                        <dd className="font-medium text-slate-900 break-all">{report.emailId}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-medium text-slate-500">
                          {isHi ? 'लिंग' : 'Gender'}
                        </dt>
                        <dd className="font-medium text-slate-900">
                          {GENDER_LABELS[language][report.gender] ?? report.gender}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-medium text-slate-500">
                          {isHi ? 'कोटि / श्रेणी' : 'Category'}
                        </dt>
                        <dd className="font-medium text-slate-900">
                          {CATEGORY_LABELS[language][report.category] ?? report.category}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-medium text-slate-500">
                          {isHi ? 'शिक्षक का प्रकार' : 'Teacher Type'}
                        </dt>
                        <dd className="font-medium text-slate-900">
                          {TEACHER_TYPE_LABELS[language][report.teacherType] ?? report.teacherType}
                          {report.teacherType === 'Other' && report.otherTeacherType
                            ? ` — ${report.otherTeacherType}`
                            : ''}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-medium text-slate-500">
                          {isHi ? 'UDISE कोड' : 'UDISE Code'}
                        </dt>
                        <dd className="font-mono font-semibold text-slate-900 tabular-data">
                          {report.udiseCode}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-medium text-slate-500">
                          {isHi ? 'विद्यालय का नाम' : 'School Name'}
                        </dt>
                        <dd className="font-medium text-slate-900 break-words">
                          {report.schoolName}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-medium text-slate-500">
                          {isHi ? 'प्रखंड (Block)' : 'Block'}
                        </dt>
                        <dd className="font-medium text-slate-900">{report.block}</dd>
                      </div>
                    </dl>
                  </div>

                  {/* Uploaded Screenshot */}
                  <div className="pt-2 border-t border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <h2 className="text-xs font-bold uppercase tracking-wide text-[#0F2A4A] flex items-center gap-1.5">
                        <ImageIcon className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {isHi ? 'अपलोड किया गया स्क्रीनशॉट' : 'Uploaded Screenshot'}
                        </span>
                      </h2>

                      {report.hasScreenshot && !shot?.dataUrl && !shot?.loading && (
                        <button
                          type="button"
                          onClick={() =>
                            void loadScreenshotForReport(report.referenceNo, lookupToken)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2A4A] rounded-md hover:bg-[#163A66]"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          {isHi ? 'स्क्रीनशॉट देखें' : 'View Screenshot'}
                        </button>
                      )}
                    </div>

                    {!report.hasScreenshot ? (
                      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-500">
                        {isHi
                          ? 'इस रिपोर्ट के साथ कोई स्क्रीनशॉट उपलब्ध नहीं है।'
                          : 'No screenshot is attached to this report.'}
                      </div>
                    ) : shot?.loading ? (
                      <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] p-5 text-sm text-slate-600">
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>
                          {isHi ? 'स्क्रीनशॉट लोड हो रहा है…' : 'Loading screenshot…'}
                        </span>
                      </div>
                    ) : shot?.error ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
                        <span>{shot.error}</span>
                        <button
                          type="button"
                          onClick={() =>
                            void loadScreenshotForReport(report.referenceNo, lookupToken)
                          }
                          className="font-semibold underline"
                        >
                          {isHi ? 'पुनः प्रयास करें' : 'Retry'}
                        </button>
                      </div>
                    ) : shot?.dataUrl ? (
                      <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
                        <div className="relative group inline-block max-w-full">
                          <img
                            src={shot.dataUrl}
                            alt={
                              isHi
                                ? `रिपोर्ट ${report.referenceNo} का स्क्रीनशॉट`
                                : `Screenshot for report ${report.referenceNo}`
                            }
                            className="max-h-96 w-auto rounded-md border border-slate-300 object-contain cursor-zoom-in bg-white"
                            onClick={() =>
                              setLightboxImage({
                                src: shot.dataUrl!,
                                title: report.referenceNo,
                              })
                            }
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImage({
                                src: shot.dataUrl!,
                                title: report.referenceNo,
                              })
                            }
                            className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#163A66] hover:underline"
                          >
                            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                            {isHi ? 'बड़े आकार में देखें' : 'View Full Size'}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-[#091729]/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.title}
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative bg-white rounded-xl max-w-5xl max-h-[90vh] w-full overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="font-mono text-sm font-bold text-[#0F2A4A]">
                {lightboxImage.title}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100"
                aria-label={isHi ? 'बंद करें' : 'Close'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-auto flex items-center justify-center bg-[#F4F6FA]">
              <img
                src={lightboxImage.src}
                alt={lightboxImage.title}
                className="max-w-full max-h-[75vh] object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
