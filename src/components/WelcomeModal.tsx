import { useEffect, useRef } from 'react';
import { Info } from 'lucide-react';
import type { Language } from '../i18n/translations';

interface WelcomeModalProps {
  open: boolean;
  language: Language;
  onAccept: () => void;
  onDecline: () => void;
}

export function WelcomeModal({ open, language, onAccept, onDecline }: WelcomeModalProps) {
  const okButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      okButtonRef.current?.focus();
    }
  }, [open]);

  if (!open) return null;

  const isHi = language === 'hi';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#091729]/70 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-modal-title"
      aria-describedby="welcome-modal-description"
    >
      <div className="w-full max-w-lg rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="h-1 w-full civic-accent-rule" aria-hidden="true" />

        <div className="p-6 sm:p-8">
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 rounded-lg bg-[#E8EEF5] text-[#0F2A4A] flex items-center justify-center shrink-0">
              <Info className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold tracking-wide text-[#9E4F0A]">
                {isHi
                  ? 'पटना जिला · शिक्षा विभाग, बिहार'
                  : 'Patna District · Education Department, Bihar'}
              </p>
              <h2
                id="welcome-modal-title"
                className="mt-1 text-xl font-bold text-[#0F2A4A] leading-snug"
              >
                {isHi ? 'पात्रता सूचना' : 'Eligibility Notice'}
              </h2>
            </div>
          </div>

          <p
            id="welcome-modal-description"
            className="mt-5 text-[15px] leading-relaxed text-slate-800 bg-[#F4F6FA] border border-slate-200/80 rounded-lg p-4"
          >
            {isHi
              ? 'यह रिपोर्टिंग फ़ॉर्म केवल पटना जिले के शिक्षक/शिक्षकेत्तर कर्मियों तथा शिक्षा विभाग के लिए है।'
              : 'This reporting form is for teaching/non-teaching staffs of Patna district and for education department only.'}
          </p>

          <p className="mt-4 text-xs leading-relaxed text-slate-600">
            {isHi ? (
              <>
                यदि आप पटना जिला शिक्षा विभाग से संबंधित हैं और समस्या दर्ज करना चाहते हैं तो{' '}
                <strong className="font-semibold text-slate-800">ठीक है (OK)</strong> चुनें। बाहर
                निकलने के लिए <strong className="font-semibold text-slate-800">नहीं (NO)</strong>{' '}
                चुनें।
              </>
            ) : (
              <>
                Select <strong className="font-semibold text-slate-800">OK</strong> if you belong to
                the Patna District Education Department and wish to report an issue. Select{' '}
                <strong className="font-semibold text-slate-800">NO</strong> to exit this form.
              </>
            )}
          </p>

          <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <button
              type="button"
              onClick={onDecline}
              className="w-full sm:w-auto px-6 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors min-h-[44px]"
            >
              {isHi ? 'नहीं (NO)' : 'NO'}
            </button>
            <button
              ref={okButtonRef}
              type="button"
              onClick={onAccept}
              className="w-full sm:w-auto px-8 py-2.5 text-sm font-semibold text-white bg-[#0F2A4A] rounded-md hover:bg-[#163A66] transition-colors min-h-[44px]"
            >
              {isHi ? 'ठीक है (OK)' : 'OK'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
