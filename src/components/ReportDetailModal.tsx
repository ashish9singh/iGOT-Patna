import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, Loader2, Save, ScanText, ShieldCheck, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  GENDER_LABELS,
  STATUS_LABELS,
  TEACHER_TYPE_LABELS,
  type Language,
} from '../i18n/translations';
import {
  REPORT_STATUS_OPTIONS,
  type AdminSession,
  type ReportStatus,
  type TeacherReport,
} from '../types/portal';
import { fetchProtectedScreenshot, updateAdminReport } from '../utils/api';
import { formatDisplayDateTime } from '../utils/formatting';
import { extractRedTextFromImage } from '../utils/redTextExtractor';

interface ReportDetailModalProps {
  language: Language;
  report: TeacherReport;
  session: AdminSession;
  onClose: () => void;
  onUpdated: (updated: TeacherReport) => void;
}

export function ReportDetailModal({
  language,
  report,
  session,
  onClose,
  onUpdated,
}: ReportDetailModalProps) {
  const isHi = language === 'hi';
  const canViewScreenshots =
    session.role === 'super_admin' || session.permissions.includes('view_screenshots');
  const canUpdateStatus =
    session.role === 'super_admin' || session.permissions.includes('update_status');

  const [status, setStatus] = useState<ReportStatus>(report.submissionStatus);
  const [remarks, setRemarks] = useState(report.adminRemarks);
  const [problemType, setProblemType] = useState(report.problemType ?? '');
  const [isScanning, setIsScanning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [screenshotState, setScreenshotState] = useState<{
    status: 'idle' | 'loading' | 'loaded' | 'error';
    dataUrl?: string;
    fileName?: string;
    error?: string;
  }>({ status: 'idle' });

  useEffect(() => {
    setStatus(report.submissionStatus);
    setRemarks(report.adminRemarks);
    setProblemType(report.problemType ?? '');
    setSaveMessage(null);
    setScreenshotState({ status: 'idle' });
  }, [report]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleLoadScreenshot = async () => {
    setScreenshotState({ status: 'loading' });
    const response = await fetchProtectedScreenshot(
      session,
      report.screenshotFileId,
      report.referenceNo,
    );
    if (!response.success || !response.data) {
      setScreenshotState({
        status: 'error',
        error:
          response.error ??
          (isHi
            ? 'निजी स्टोरेज से स्क्रीनशॉट लोड नहीं हो सका।'
            : 'Failed to fetch screenshot from private storage.'),
      });
      return;
    }
    setScreenshotState({
      status: 'loaded',
      dataUrl: response.data.dataUrl,
      fileName: response.data.fileName,
    });
  };

  const handleRescanRedText = async () => {
    if (!screenshotState.dataUrl) return;
    setIsScanning(true);
    setSaveMessage(null);
    try {
      const detected = await extractRedTextFromImage(screenshotState.dataUrl);
      if (detected) {
        setProblemType(detected);
        setSaveMessage({
          type: 'ok',
          text: isHi
            ? `इमेज से लाल टेक्स्ट मिला: "${detected}"। सहेजने के लिए नीचे बटन दबाएँ।`
            : `Detected red text: "${detected}". Click Save below to store it.`,
        });
      } else {
        setSaveMessage({
          type: 'err',
          text: isHi
            ? 'इस इमेज में कोई स्पष्ट लाल त्रुटि टेक्स्ट नहीं मिला। आप इसे मैनुअल लिख सकते हैं।'
            : 'No clear red error text was detected in this image. You can enter Problem Type manually.',
        });
      }
    } finally {
      setIsScanning(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveMessage(null);
    try {
      const response = await updateAdminReport(
        session,
        report.referenceNo,
        status,
        remarks,
        problemType,
      );
      if (!response.success || !response.data) {
        setSaveMessage({
          type: 'err',
          text:
            response.error ??
            (isHi ? 'बदलाव सहेजे नहीं जा सके।' : 'Failed to save changes.'),
        });
        return;
      }
      setSaveMessage({
        type: 'ok',
        text: isHi
          ? 'स्थिति, टिप्पणी व समस्या प्रकार अपडेट हो गए तथा Admin_Logs में दर्ज हो गए।'
          : 'Report updated and recorded in Admin_Logs.',
      });
      onUpdated(response.data);
    } finally {
      setIsSaving(false);
    }
  };

  const detailRows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: isHi ? 'रेफ़रेंस नंबर' : 'Reference No.', value: report.referenceNo, mono: true },
    {
      label: isHi ? 'दर्ज करने की तिथि' : 'Submission Date',
      value: formatDisplayDateTime(report.submissionDate),
    },
    { label: isHi ? 'शिक्षक / कर्मी का नाम' : 'Teacher / Staff Name', value: report.teacherName },
    { label: isHi ? 'मोबाइल नंबर' : 'Mobile Number', value: report.mobileNumber, mono: true },
    { label: isHi ? 'ईमेल आईडी' : 'Email ID', value: report.emailId },
    { label: isHi ? 'लिंग' : 'Gender', value: GENDER_LABELS[language][report.gender] },
    { label: isHi ? 'कोटि' : 'Category', value: CATEGORY_LABELS[language][report.category] },
    {
      label: isHi ? 'शिक्षक का प्रकार' : 'Teacher Type',
      value:
        report.teacherType === 'Other' && report.otherTeacherType
          ? `${TEACHER_TYPE_LABELS[language][report.teacherType]} (${report.otherTeacherType})`
          : TEACHER_TYPE_LABELS[language][report.teacherType],
    },
    { label: isHi ? 'UDISE कोड' : 'UDISE Code', value: report.udiseCode, mono: true },
    { label: isHi ? 'विद्यालय का नाम' : 'School Name', value: report.schoolName },
    { label: isHi ? 'प्रखंड (Block)' : 'Block', value: report.block },
    {
      label: isHi ? 'समस्या का प्रकार (Problem Type)' : 'Problem Type',
      value: report.problemType || '—',
    },
    {
      label: isHi ? 'समस्या का विवरण' : 'Problem Description',
      value: report.problemDescription || '—',
    },
    {
      label: isHi ? 'निजी फ़ाइल आईडी' : 'Private File ID',
      value: report.screenshotFileId,
      mono: true,
    },
    {
      label: isHi ? 'अंतिम अपडेट' : 'Last Updated',
      value: formatDisplayDateTime(report.lastUpdated),
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#091729]/70 backdrop-blur-[2px] p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-200 bg-[#F4F6FA]">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500">
              {isHi ? 'रिपोर्ट का पूरा विवरण' : 'Report Details'}
            </div>
            <h2
              id="detail-modal-title"
              className="text-lg font-bold text-[#0F2A4A] font-mono tabular-data truncate"
            >
              {report.referenceNo}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isHi ? 'विवरण बंद करें' : 'Close report details'}
            className="w-9 h-9 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Details */}
          <div className="lg:col-span-6 space-y-4">
            <h3 className="text-sm font-bold text-[#0F2A4A] pb-2 border-b border-slate-200">
              {isHi ? 'दर्ज की गई जानकारी' : 'Submitted Information'}
            </h3>
            <dl className="divide-y divide-slate-100 text-sm">
              {detailRows.map((row) => (
                <div
                  key={row.label}
                  className="py-2 flex flex-col sm:flex-row sm:justify-between gap-1"
                >
                  <dt className="text-xs font-medium text-slate-500 shrink-0">{row.label}</dt>
                  <dd
                    className={`text-sm text-slate-900 sm:text-right break-all ${
                      row.mono ? 'font-mono tabular-data text-xs sm:text-[13px]' : 'font-medium'
                    }`}
                  >
                    {row.value || '—'}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Right: Screenshot + Action */}
          <div className="lg:col-span-6 space-y-6">
            <div>
              <h3 className="text-sm font-bold text-[#0F2A4A] pb-2 border-b border-slate-200">
                {isHi ? 'निजी स्क्रीनशॉट प्रमाण' : 'Private Screenshot Evidence'}
              </h3>

              <div className="mt-3 rounded-lg border border-slate-200 bg-[#F8FAFC] p-4">
                {screenshotState.status === 'idle' && (
                  <div className="text-center py-6">
                    <ShieldCheck className="w-8 h-8 text-[#0F2A4A] mx-auto mb-2" aria-hidden="true" />
                    <p className="text-xs text-slate-600 max-w-xs mx-auto leading-relaxed">
                      {isHi ? (
                        <>
                          स्क्रीनशॉट का कोई सार्वजनिक लिंक नहीं बनाया जाता। इसे देखने पर आपकी गतिविधि{' '}
                          <span className="font-mono">Admin_Logs</span> में दर्ज होती है।
                        </>
                      ) : (
                        <>
                          Screenshots are never exposed via public links. Viewing this file requires
                          an authorized session and records an entry in{' '}
                          <span className="font-mono">Admin_Logs</span>.
                        </>
                      )}
                    </p>
                    {canViewScreenshots ? (
                      <button
                        type="button"
                        onClick={handleLoadScreenshot}
                        className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F2A4A] rounded-md hover:bg-[#163A66] transition-colors min-h-[38px]"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        {isHi ? 'निजी स्क्रीनशॉट देखें' : 'Load Private Screenshot'}
                      </button>
                    ) : (
                      <p className="mt-3 text-xs font-medium text-amber-800">
                        {isHi
                          ? 'आपको स्क्रीनशॉट देखने का अधिकार नहीं दिया गया है।'
                          : 'You do not have permission to view private screenshots.'}
                      </p>
                    )}
                  </div>
                )}

                {screenshotState.status === 'loading' && (
                  <div className="py-10 flex flex-col items-center gap-2 text-xs text-slate-600">
                    <Loader2 className="w-5 h-5 animate-spin text-[#0F2A4A]" aria-hidden="true" />
                    {isHi
                      ? 'सुरक्षित एडमिन सेशन के ज़रिए लोड हो रहा है…'
                      : 'Fetching securely through administrator session…'}
                  </div>
                )}

                {screenshotState.status === 'error' && (
                  <div className="py-4 text-xs text-red-700 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{screenshotState.error}</span>
                  </div>
                )}

                {screenshotState.status === 'loaded' && screenshotState.dataUrl && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-center bg-white border border-slate-200 rounded p-2">
                      <img
                        src={screenshotState.dataUrl}
                        alt={`${report.referenceNo}`}
                        referrerPolicy="no-referrer"
                        className="max-h-[280px] w-auto object-contain rounded"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] font-mono text-slate-500 break-all">
                        {screenshotState.fileName}
                      </p>
                      {canUpdateStatus && (
                        <button
                          type="button"
                          disabled={isScanning}
                          onClick={() => void handleRescanRedText()}
                          className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F2A4A] hover:bg-slate-50 disabled:opacity-60"
                        >
                          {isScanning ? (
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <ScanText className="w-3 h-3" aria-hidden="true" />
                          )}
                          {isHi ? 'लाल टेक्स्ट पुनः पढ़ें' : 'Re-scan Red Text'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-bold text-[#0F2A4A] pb-2 border-b border-slate-200">
                {isHi ? 'प्रशासनिक कार्रवाई' : 'Administrative Action'}
              </h3>

              <div className="mt-3 space-y-4">
                <div>
                  <label
                    htmlFor="admin-problem-type-input"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isHi
                      ? 'समस्या का प्रकार (Problem Type — लाल टेक्स्ट)'
                      : 'Problem Type (extracted red text)'}
                  </label>
                  <input
                    id="admin-problem-type-input"
                    type="text"
                    maxLength={200}
                    disabled={!canUpdateStatus}
                    placeholder={
                      isHi ? 'जैसे: Invalid user details.' : 'e.g., Invalid user details.'
                    }
                    value={problemType}
                    onChange={(e) => setProblemType(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 min-h-[42px] focus:border-[#0F2A4A] focus:outline-none focus:ring-2 focus:ring-[#163A66]/25 disabled:bg-slate-50"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-status-select"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isHi ? 'रिपोर्ट की स्थिति' : 'Submission Status'}
                  </label>
                  <select
                    id="admin-status-select"
                    disabled={!canUpdateStatus}
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ReportStatus)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 min-h-[42px] focus:border-[#0F2A4A] focus:outline-none focus:ring-2 focus:ring-[#163A66]/25 disabled:bg-slate-50"
                  >
                    {REPORT_STATUS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {STATUS_LABELS[language][opt]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex justify-between mb-1.5">
                    <label
                      htmlFor="admin-remarks-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      {isHi ? 'आंतरिक टिप्पणी (Admin Remarks)' : 'Internal Admin Remarks'}
                    </label>
                    <span className="text-[11px] text-slate-500 tabular-data">
                      {remarks.length}/1000
                    </span>
                  </div>
                  <textarea
                    id="admin-remarks-input"
                    rows={4}
                    maxLength={1000}
                    disabled={!canUpdateStatus}
                    placeholder={
                      isHi
                        ? 'सत्यापन नोट्स, अग्रेषण विवरण या समाधान सारांश लिखें…'
                        : 'Record verification notes, forwarding details, or resolution summary…'
                    }
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F2A4A] focus:outline-none focus:ring-2 focus:ring-[#163A66]/25 disabled:bg-slate-50"
                  />
                </div>

                {saveMessage && (
                  <div
                    role={saveMessage.type === 'err' ? 'alert' : 'status'}
                    className={`flex items-start gap-2 rounded-md p-2.5 text-xs ${
                      saveMessage.type === 'ok'
                        ? 'bg-[#EEF7F2] text-[#145C36] border border-emerald-200'
                        : 'bg-red-50 text-red-800 border border-red-200'
                    }`}
                  >
                    {saveMessage.type === 'ok' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <span>{saveMessage.text}</span>
                  </div>
                )}

                {canUpdateStatus ? (
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={isSaving}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F2A4A] rounded-md hover:bg-[#163A66] disabled:opacity-65 transition-colors min-h-[44px]"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        {isHi ? 'सहेजा जा रहा है…' : 'Saving…'}
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" aria-hidden="true" />
                        {isHi ? 'स्थिति, टिप्पणी व समस्या प्रकार सहेजें' : 'Save Changes'}
                      </>
                    )}
                  </button>
                ) : (
                  <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2.5">
                    {isHi
                      ? 'आपको स्थिति या टिप्पणी बदलने का अधिकार नहीं है (केवल पढ़ने की अनुमति)।'
                      : 'Read-only access: you do not have permission to update this report.'}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
