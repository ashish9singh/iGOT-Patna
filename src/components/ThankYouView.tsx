import { CheckCircle2, DoorOpen } from 'lucide-react';
import type { Language } from '../i18n/translations';

interface ThankYouViewProps {
  language: Language;
  variant: 'declined' | 'completed';
  onReturnToForm: () => void;
}

export function ThankYouView({ language, variant, onReturnToForm }: ThankYouViewProps) {
  const isHi = language === 'hi';
  const isDeclined = variant === 'declined';

  return (
    <section className="max-w-lg mx-auto bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div
        className={`h-1.5 w-full ${isDeclined ? 'bg-[#D97706]' : 'bg-[#157343]'}`}
        aria-hidden="true"
      />
      <div className="p-8 text-center">
        <div
          className={`w-14 h-14 mx-auto rounded-full flex items-center justify-center ${
            isDeclined ? 'bg-[#FDF6EE] text-[#9E4F0A]' : 'bg-[#EEF7F2] text-[#145C36]'
          }`}
        >
          {isDeclined ? (
            <DoorOpen className="w-7 h-7" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="w-7 h-7" aria-hidden="true" />
          )}
        </div>

        <h1 className="mt-5 text-2xl font-bold text-[#0F2A4A]">
          {isDeclined
            ? isHi
              ? 'आने के लिए धन्यवाद'
              : 'Thank you for visiting'
            : isHi
              ? 'रिपोर्ट दर्ज करने के लिए धन्यवाद'
              : 'Thank you for your submission'}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          {isDeclined
            ? isHi
              ? 'यह पोर्टल केवल पटना जिले के शिक्षा विभाग के शिक्षक एवं शिक्षकेत्तर कर्मियों के लिए है। आप इस ब्राउज़र टैब को बंद कर सकते हैं।'
              : 'This portal is restricted to teaching and non-teaching staff of Patna district under the Education Department, Bihar. You may safely close this browser tab.'
            : isHi
              ? 'आपकी रिपोर्ट सुरक्षित रूप से दर्ज हो गई है। आप यह विंडो बंद कर सकते हैं या यदि आवश्यक हो तो नई समस्या दर्ज कर सकते हैं।'
              : 'Your report has been securely recorded. You may safely close this window or return to submit another issue if needed.'}
        </p>

        <div className="mt-7">
          <button
            type="button"
            onClick={onReturnToForm}
            className="px-6 py-2.5 text-sm font-semibold text-[#0F2A4A] bg-white border border-[#0F2A4A] rounded-md hover:bg-[#E8EEF5] transition-colors min-h-[44px]"
          >
            {isDeclined
              ? isHi
                ? 'मैं पटना जिले का कर्मी हूँ — वापस लौटें'
                : 'I am Patna District Staff — Return'
              : isHi
                ? 'नई रिपोर्ट दर्ज करें'
                : 'Submit Another Report'}
          </button>
        </div>
      </div>
    </section>
  );
}
