import { useState } from 'react';
import { Check, CheckCircle2, Copy } from 'lucide-react';
import { STATUS_LABELS, type Language } from '../i18n/translations';
import type { SubmissionResult } from '../types/portal';
import { formatDisplayDateTime } from '../utils/formatting';

interface SuccessScreenProps {
  language: Language;
  result: SubmissionResult;
  onClose: () => void;
  onTrackStatus?: () => void;
}

export function SuccessScreen({ language, result, onClose, onTrackStatus }: SuccessScreenProps) {
  const isHi = language === 'hi';
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(result.referenceNo);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      const input = document.createElement('input');
      input.value = result.referenceNo;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <section
      aria-live="polite"
      className="max-w-xl mx-auto bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden"
    >
      <div className="h-1.5 w-full bg-[#157343]" aria-hidden="true" />
      <div className="p-6 sm:p-10 text-center">
        <div className="w-14 h-14 mx-auto rounded-full bg-[#EEF7F2] text-[#145C36] flex items-center justify-center">
          <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
        </div>

        <h1 className="mt-5 text-2xl font-bold text-[#0F2A4A]">
          {isHi
            ? 'आपकी रिपोर्ट सफलतापूर्वक सबमिट हो गई है!'
            : 'Your report has been submitted successfully!'}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {isHi
            ? 'शिक्षा व्यवस्था को बेहतर बनाने में सहयोग के लिए धन्यवाद।'
            : 'Thank you for helping improve the education system.'}
        </p>

        <div className="mt-7 rounded-lg border border-slate-200 bg-[#F4F6FA] p-5">
          <div className="text-xs font-medium text-slate-500">
            {isHi ? 'जनरेटेड रेफ़रेंस नंबर' : 'Generated Reference Number'}
          </div>
          <div className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono tracking-tight text-[#0F2A4A] tabular-data select-all">
            {result.referenceNo}
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-data">
            {isHi ? 'दर्ज समय:' : 'Recorded'} {formatDisplayDateTime(result.submissionDate)} ·{' '}
            {isHi ? 'स्थिति:' : 'Status:'} {STATUS_LABELS[language][result.status]}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="mt-4 inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-md border border-[#0F2A4A] text-[#0F2A4A] bg-white hover:bg-[#E8EEF5] transition-colors min-h-[44px]"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-[#145C36]" aria-hidden="true" />
                {isHi ? 'रेफ़रेंस नंबर कॉपी हो गया' : 'Reference Number Copied'}
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" aria-hidden="true" />
                {isHi ? 'रेफ़रेंस नंबर कॉपी करें' : 'Copy Reference Number'}
              </>
            )}
          </button>
        </div>

        <p className="mt-5 text-xs leading-relaxed text-slate-500">
          {isHi
            ? 'कृपया भविष्य में पटना जिला शिक्षा कार्यालय से संपर्क के लिए यह रेफ़रेंस नंबर सुरक्षित रखें।'
            : 'Please save this reference number for follow-up communication with the Patna District Education Office.'}
        </p>

        <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
          {onTrackStatus && (
            <button
              type="button"
              onClick={onTrackStatus}
              className="w-full sm:w-auto px-6 py-2.5 text-sm font-semibold text-[#0F2A4A] bg-white border border-[#0F2A4A] rounded-md hover:bg-[#E8EEF5] transition-colors min-h-[44px]"
            >
              {isHi ? 'रिपोर्ट स्थिति देखें' : 'Track Report Status'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-8 py-2.5 text-sm font-semibold text-white bg-[#0F2A4A] rounded-md hover:bg-[#163A66] transition-colors min-h-[44px]"
          >
            {isHi ? 'बंद करें (Close)' : 'Close'}
          </button>
        </div>
      </div>
    </section>
  );
}
