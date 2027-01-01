import { useCallback, useState, type FormEvent } from 'react';
import { AlertCircle, Loader2, Send } from 'lucide-react';
import {
  CATEGORY_LABELS,
  GENDER_LABELS,
  TEACHER_TYPE_LABELS,
  type Language,
} from '../i18n/translations';
import {
  CATEGORY_OPTIONS,
  GENDER_OPTIONS,
  PATNA_BLOCKS,
  TEACHER_TYPE_OPTIONS,
  type ReportFormValues,
  type SubmissionFormErrors,
  type SubmissionResult,
  type ValidatedScreenshot,
} from '../types/portal';
import { submitTeacherReport } from '../utils/api';
import { toProperCasePreservingAbbreviations } from '../utils/formatting';
import { extractRedTextFromImage } from '../utils/redTextExtractor';
import { validateReportFormFields } from '../utils/validation';
import { ScreenshotUploader } from './ScreenshotUploader';
import { TurnstileWidget } from './TurnstileWidget';

interface ReportingFormProps {
  language: Language;
  turnstileSiteKey: string;
  onSuccess: (result: SubmissionResult) => void;
}

const INITIAL_VALUES: ReportFormValues = {
  teacherName: '',
  mobileNumber: '',
  emailId: '',
  gender: '',
  category: '',
  teacherType: '',
  otherTeacherType: '',
  udiseCode: '',
  schoolName: '',
  block: '',
  problemDescription: '',
  problemType: '',
};

const INPUT_BASE =
  'w-full rounded-md border bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 transition-colors min-h-[44px] focus:outline-none focus:ring-2 focus:ring-[#163A66]/25';

function inputBorder(hasError?: string): string {
  return hasError
    ? 'border-red-500 focus:border-red-600'
    : 'border-slate-300 focus:border-[#0F2A4A]';
}

export function ReportingForm({ language, turnstileSiteKey, onSuccess }: ReportingFormProps) {
  const isHi = language === 'hi';
  const [values, setValues] = useState<ReportFormValues>(INITIAL_VALUES);
  const [screenshot, setScreenshot] = useState<ValidatedScreenshot | null>(null);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);
  const [errors, setErrors] = useState<SubmissionFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const turnstileRequired = Boolean(turnstileSiteKey);

  const handleTurnstileTokenChange = useCallback((token: string) => {
    setTurnstileToken(token);
    if (token) {
      setErrors((prev) => (prev.turnstile ? { ...prev, turnstile: undefined } : prev));
    }
  }, []);

  const updateField = <K extends keyof ReportFormValues>(field: K, value: ReportFormValues[K]) => {
    setValues((prev) => ({
      ...prev,
      [field]: value,
      ...(field === 'teacherType' && value !== 'Other' ? { otherTeacherType: '' } : {}),
    }));
    if (field !== 'problemType') {
      const errorKey = field as keyof SubmissionFormErrors;
      if (errors[errorKey]) {
        setErrors((prev) => ({ ...prev, [errorKey]: undefined }));
      }
    }
    if (serverError) setServerError(null);
  };

  const handleReset = () => {
    if (screenshot?.previewUrl) {
      URL.revokeObjectURL(screenshot.previewUrl);
    }
    setValues(INITIAL_VALUES);
    setScreenshot(null);
    setErrors({});
    setServerError(null);
    setTurnstileToken('');
    setTurnstileResetSignal((c) => c + 1);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setServerError(null);

    const validation = validateReportFormFields(
      values,
      screenshot,
      turnstileRequired,
      turnstileToken,
      language,
    );

    setValues(validation.normalized);

    if (!validation.isValid || !screenshot) {
      setErrors(validation.errors);
      const firstErrorKey = Object.keys(validation.errors)[0];
      if (firstErrorKey) {
        const el =
          document.getElementById(`field-${firstErrorKey}`) ??
          document.getElementById('screenshot-input');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const response = await submitTeacherReport(validation.normalized, screenshot, turnstileToken);
      if (!response.success || !response.data) {
        setServerError(
          response.error ??
            (isHi
              ? 'रिपोर्ट सबमिट नहीं हो सकी। कृपया सभी जानकारी जाँचकर पुनः प्रयास करें।'
              : 'Submission could not be completed. Please review your entries and retry.'),
        );
        if (turnstileRequired) {
          setTurnstileToken('');
          setTurnstileResetSignal((c) => c + 1);
        }
        return;
      }

      if (screenshot.previewUrl) {
        URL.revokeObjectURL(screenshot.previewUrl);
      }
      onSuccess(response.data);
    } catch {
      setServerError(
        isHi
          ? 'सबमिट करते समय अनपेक्षित त्रुटि हुई। आपका भरा हुआ डेटा सुरक्षित रखा गया है।'
          : 'An unexpected error occurred while submitting your report. All entered information has been retained.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-6">
        <p className="text-xs font-semibold text-[#9E4F0A] tracking-wide">
          {isHi ? 'आधिकारिक समस्या रिपोर्टिंग' : 'Official Issue Submission'}
        </p>
        <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-[#0F2A4A] tracking-tight">
          {isHi ? 'शिक्षक या कर्मी समस्या दर्ज करें' : 'Submit a Teaching or Staff Issue'}
        </h1>
        <p className="mt-2 text-sm text-slate-600 max-w-2xl leading-relaxed">
          {isHi ? (
            <>
              कृपया नीचे दिए गए तीनों खंड सही-सही भरें।{' '}
              <span className="text-red-700 font-semibold">*</span> चिह्नित सभी जानकारी अनिवार्य
              हैं। अपलोड किए गए स्क्रीनशॉट निजी रहते हैं और केवल अधिकृत प्रशासक ही देख सकते हैं।
            </>
          ) : (
            <>
              Complete all three sections below accurately. Fields marked with{' '}
              <span className="text-red-700 font-semibold">*</span> are mandatory. Uploaded
              screenshots are stored privately and accessible only to authorized administrators.
            </>
          )}
        </p>
        <p className="mt-2.5 inline-flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs sm:text-sm font-semibold text-amber-950">
          {isHi
            ? 'कृपया फ़ॉर्म केवल अंग्रेज़ी (English) में भरें। (Please fill the form in English only.)'
            : 'Please fill the form in English only.'}
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="bg-white border border-slate-200 rounded-xl shadow-sm"
      >
        <div className="p-5 sm:p-8 space-y-10">
          {serverError && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-lg bg-red-50 border border-red-200 p-4 text-sm text-red-800"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-700" aria-hidden="true" />
              <div>
                <div className="font-semibold">
                  {isHi ? 'रिपोर्ट सबमिट नहीं हो पाई' : 'Submission not completed'}
                </div>
                <p className="mt-0.5 text-xs sm:text-sm leading-relaxed">{serverError}</p>
              </div>
            </div>
          )}

          {/* SECTION A: PERSONAL INFORMATION */}
          <section aria-labelledby="section-a-heading">
            <div className="pb-3 mb-5 border-b border-slate-200">
              <div className="text-xs font-semibold text-[#163A66]">
                {isHi ? 'खंड क (Section A)' : 'Section A'}
              </div>
              <h2 id="section-a-heading" className="text-lg font-bold text-[#0F2A4A]">
                {isHi ? 'व्यक्तिगत जानकारी' : 'Personal Information'}
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
              {/* 1. Teacher / Staff Name */}
              <div className="sm:col-span-2">
                <div className="flex items-baseline justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="field-teacherName"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    {isHi ? '1. शिक्षक / कर्मी का नाम' : '1. Teacher / Staff Name'}{' '}
                    <span className="text-red-700">*</span>
                  </label>
                  <span className="text-xs text-slate-500 tabular-data">
                    {values.teacherName.length}/100
                  </span>
                </div>
                <input
                  id="field-teacherName"
                  type="text"
                  maxLength={100}
                  autoComplete="name"
                  placeholder={
                    isHi
                      ? 'सेवा अभिलेख के अनुसार पूरा नाम लिखें'
                      : 'Enter full name as per service record'
                  }
                  value={values.teacherName}
                  onChange={(e) => updateField('teacherName', e.target.value)}
                  onBlur={() =>
                    updateField('teacherName', values.teacherName.replace(/\s+/g, ' ').trim())
                  }
                  disabled={isSubmitting}
                  aria-invalid={Boolean(errors.teacherName)}
                  aria-describedby={errors.teacherName ? 'err-teacherName' : undefined}
                  className={`${INPUT_BASE} ${inputBorder(errors.teacherName)}`}
                />
                {errors.teacherName && (
                  <p id="err-teacherName" role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {errors.teacherName}
                  </p>
                )}
              </div>

              {/* 2. Mobile Number */}
              <div>
                <label
                  htmlFor="field-mobileNumber"
                  className="block text-sm font-semibold text-slate-900 mb-1.5"
                >
                  {isHi ? '2. मोबाइल नंबर' : '2. Mobile Number'}{' '}
                  <span className="text-red-700">*</span>
                </label>
                <input
                  id="field-mobileNumber"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  autoComplete="tel"
                  placeholder={
                    isHi ? '10 अंकों का नंबर (6–9 से शुरू)' : '10-digit number (6–9 prefix)'
                  }
                  value={values.mobileNumber}
                  onChange={(e) =>
                    updateField('mobileNumber', e.target.value.replace(/\D/g, '').slice(0, 10))
                  }
                  disabled={isSubmitting}
                  aria-invalid={Boolean(errors.mobileNumber)}
                  aria-describedby={errors.mobileNumber ? 'err-mobileNumber' : 'help-mobileNumber'}
                  className={`${INPUT_BASE} font-mono tabular-data ${inputBorder(errors.mobileNumber)}`}
                />
                {errors.mobileNumber ? (
                  <p id="err-mobileNumber" role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {errors.mobileNumber}
                  </p>
                ) : (
                  <p id="help-mobileNumber" className="mt-1 text-xs text-slate-500">
                    {isHi
                      ? 'ठीक 10 अंक (6, 7, 8 या 9 से शुरू)।'
                      : 'Exactly 10 digits starting with 6, 7, 8, or 9.'}
                  </p>
                )}
              </div>

              {/* 3. Email ID */}
              <div>
                <label
                  htmlFor="field-emailId"
                  className="block text-sm font-semibold text-slate-900 mb-1.5"
                >
                  {isHi ? '3. ईमेल आईडी' : '3. Email ID'} <span className="text-red-700">*</span>
                </label>
                <input
                  id="field-emailId"
                  type="email"
                  autoComplete="email"
                  maxLength={120}
                  placeholder="name@example.com"
                  value={values.emailId}
                  onChange={(e) => updateField('emailId', e.target.value)}
                  onBlur={() => updateField('emailId', values.emailId.trim().toLowerCase())}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(errors.emailId)}
                  aria-describedby={errors.emailId ? 'err-emailId' : 'help-emailId'}
                  className={`${INPUT_BASE} ${inputBorder(errors.emailId)}`}
                />
                {errors.emailId ? (
                  <p id="err-emailId" role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {errors.emailId}
                  </p>
                ) : (
                  <p id="help-emailId" className="mt-1 text-xs text-slate-500">
                    {isHi
                      ? 'यह स्वतः छोटे अक्षरों (lowercase) में सेव होगा।'
                      : 'Automatically converted to lowercase.'}
                  </p>
                )}
              </div>

              {/* 4. Gender */}
              <div>
                <label
                  htmlFor="field-gender"
                  className="block text-sm font-semibold text-slate-900 mb-1.5"
                >
                  {isHi ? '4. लिंग (Gender)' : '4. Gender'} <span className="text-red-700">*</span>
                </label>
                <select
                  id="field-gender"
                  value={values.gender}
                  onChange={(e) =>
                    updateField('gender', e.target.value as ReportFormValues['gender'])
                  }
                  disabled={isSubmitting}
                  aria-invalid={Boolean(errors.gender)}
                  aria-describedby={errors.gender ? 'err-gender' : undefined}
                  className={`${INPUT_BASE} ${inputBorder(errors.gender)}`}
                >
                  <option value="">{isHi ? 'लिंग चुनें' : 'Select gender'}</option>
                  {GENDER_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {GENDER_LABELS[language][option]}
                    </option>
                  ))}
                </select>
                {errors.gender && (
                  <p id="err-gender" role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {errors.gender}
                  </p>
                )}
              </div>

              {/* 5. Category */}
              <div>
                <label
                  htmlFor="field-category"
                  className="block text-sm font-semibold text-slate-900 mb-1.5"
                >
                  {isHi ? '5. कोटि (Category)' : '5. Category'}{' '}
                  <span className="text-red-700">*</span>
                </label>
                <select
                  id="field-category"
                  value={values.category}
                  onChange={(e) =>
                    updateField('category', e.target.value as ReportFormValues['category'])
                  }
                  disabled={isSubmitting}
                  aria-invalid={Boolean(errors.category)}
                  aria-describedby={errors.category ? 'err-category' : undefined}
                  className={`${INPUT_BASE} ${inputBorder(errors.category)}`}
                >
                  <option value="">{isHi ? 'कोटि चुनें' : 'Select category'}</option>
                  {CATEGORY_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {CATEGORY_LABELS[language][option]}
                    </option>
                  ))}
                </select>
                {errors.category && (
                  <p id="err-category" role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {errors.category}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* SECTION B: PROFESSIONAL INFORMATION */}
          <section aria-labelledby="section-b-heading">
            <div className="pb-3 mb-5 border-b border-slate-200">
              <div className="text-xs font-semibold text-[#163A66]">
                {isHi ? 'खंड ख (Section B)' : 'Section B'}
              </div>
              <h2 id="section-b-heading" className="text-lg font-bold text-[#0F2A4A]">
                {isHi ? 'पेशेवर / विद्यालय संबंधी जानकारी' : 'Professional Information'}
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
              {/* 6. Teacher Type */}
              <div>
                <label
                  htmlFor="field-teacherType"
                  className="block text-sm font-semibold text-slate-900 mb-1.5"
                >
                  {isHi ? '6. शिक्षक का प्रकार' : '6. Teacher Type'}{' '}
                  <span className="text-red-700">*</span>
                </label>
                <select
                  id="field-teacherType"
                  value={values.teacherType}
                  onChange={(e) =>
                    updateField('teacherType', e.target.value as ReportFormValues['teacherType'])
                  }
                  disabled={isSubmitting}
                  aria-invalid={Boolean(errors.teacherType)}
                  aria-describedby={errors.teacherType ? 'err-teacherType' : undefined}
                  className={`${INPUT_BASE} ${inputBorder(errors.teacherType)}`}
                >
                  <option value="">
                    {isHi ? 'शिक्षक / कर्मी का प्रकार चुनें' : 'Select teacher / staff type'}
                  </option>
                  {TEACHER_TYPE_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {TEACHER_TYPE_LABELS[language][option]}
                    </option>
                  ))}
                </select>
                {errors.teacherType && (
                  <p id="err-teacherType" role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {errors.teacherType}
                  </p>
                )}
              </div>

              {/* 7. UDISE Code */}
              <div>
                <div className="flex items-baseline justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="field-udiseCode"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    {isHi ? '7. UDISE कोड' : '7. UDISE Code'}{' '}
                    <span className="text-red-700">*</span>
                  </label>
                  <span className="text-xs text-slate-500 tabular-data">
                    {values.udiseCode.length}/11
                  </span>
                </div>
                <input
                  id="field-udiseCode"
                  type="text"
                  inputMode="numeric"
                  maxLength={11}
                  placeholder="1028XXXXXXX"
                  value={values.udiseCode}
                  onChange={(e) =>
                    updateField('udiseCode', e.target.value.replace(/\D/g, '').slice(0, 11))
                  }
                  disabled={isSubmitting}
                  aria-invalid={Boolean(errors.udiseCode)}
                  aria-describedby={errors.udiseCode ? 'err-udiseCode' : 'help-udiseCode'}
                  className={`${INPUT_BASE} font-mono tabular-data ${inputBorder(errors.udiseCode)}`}
                />
                {errors.udiseCode ? (
                  <p id="err-udiseCode" role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {errors.udiseCode}
                  </p>
                ) : (
                  <p id="help-udiseCode" className="mt-1 text-xs text-slate-500">
                    {isHi ? (
                      <>
                        पटना जिले के लिए 11 अंक जो <span className="font-mono">1028</span> से शुरू
                        हों।
                      </>
                    ) : (
                      <>
                        11 digits starting with <span className="font-mono">1028</span> (Patna
                        district).
                      </>
                    )}
                  </p>
                )}
              </div>

              {/* Conditional Other Teacher Type */}
              {values.teacherType === 'Other' && (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="field-otherTeacherType"
                    className="block text-sm font-semibold text-slate-900 mb-1.5"
                  >
                    {isHi ? 'कृपया शिक्षक / कर्मी का प्रकार लिखें' : 'Specify Teacher / Staff Type'}{' '}
                    <span className="text-red-700">*</span>
                  </label>
                  <input
                    id="field-otherTeacherType"
                    type="text"
                    maxLength={80}
                    placeholder={
                      isHi
                        ? 'जैसे: पुस्तकालयाध्यक्ष, लिपिक, रात्रि प्रहरी, कंप्यूटर अनुदेशक'
                        : 'e.g., Librarian, Clerk, Night Guard, Computer Instructor'
                    }
                    value={values.otherTeacherType}
                    onChange={(e) => updateField('otherTeacherType', e.target.value)}
                    onBlur={() =>
                      updateField(
                        'otherTeacherType',
                        values.otherTeacherType.replace(/\s+/g, ' ').trim(),
                      )
                    }
                    disabled={isSubmitting}
                    aria-invalid={Boolean(errors.otherTeacherType)}
                    aria-describedby={errors.otherTeacherType ? 'err-otherTeacherType' : undefined}
                    className={`${INPUT_BASE} ${inputBorder(errors.otherTeacherType)}`}
                  />
                  {errors.otherTeacherType && (
                    <p
                      id="err-otherTeacherType"
                      role="alert"
                      className="mt-1 text-xs font-medium text-red-700"
                    >
                      {errors.otherTeacherType}
                    </p>
                  )}
                </div>
              )}

              {/* 8. School Name */}
              <div className="sm:col-span-2">
                <label
                  htmlFor="field-schoolName"
                  className="block text-sm font-semibold text-slate-900 mb-1.5"
                >
                  {isHi ? '8. विद्यालय का नाम' : '8. School Name'}{' '}
                  <span className="text-red-700">*</span>
                </label>
                <input
                  id="field-schoolName"
                  type="text"
                  maxLength={160}
                  placeholder={
                    isHi
                      ? 'जैसे: UMS Rampur या +2 High School Danapur'
                      : 'e.g., UMS Rampur or +2 High School Danapur'
                  }
                  value={values.schoolName}
                  onChange={(e) => updateField('schoolName', e.target.value)}
                  onBlur={() =>
                    updateField(
                      'schoolName',
                      toProperCasePreservingAbbreviations(values.schoolName),
                    )
                  }
                  disabled={isSubmitting}
                  aria-invalid={Boolean(errors.schoolName)}
                  aria-describedby={errors.schoolName ? 'err-schoolName' : 'help-schoolName'}
                  className={`${INPUT_BASE} ${inputBorder(errors.schoolName)}`}
                />
                {errors.schoolName ? (
                  <p id="err-schoolName" role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {errors.schoolName}
                  </p>
                ) : (
                  <p id="help-schoolName" className="mt-1 text-xs text-slate-500">
                    {isHi
                      ? 'नाम स्वतः Proper Case में हो जाता है और GPS, GMS, UMS, HS, KGBV जैसे संक्षिप्त नाम सुरक्षित रहते हैं।'
                      : 'Automatically formatted to Proper Case while preserving abbreviations like GPS, GMS, UMS, HS, and KGBV.'}
                  </p>
                )}
              </div>

              {/* 9. Block */}
              <div className="sm:col-span-2">
                <label
                  htmlFor="field-block"
                  className="block text-sm font-semibold text-slate-900 mb-1.5"
                >
                  {isHi ? '9. प्रखंड (Block)' : '9. Block'} <span className="text-red-700">*</span>
                </label>
                <input
                  id="field-block"
                  list="patna-blocks-datalist"
                  type="text"
                  maxLength={80}
                  placeholder={
                    isHi
                      ? 'पटना जिले के 23 प्रखंडों में से चुनें या लिखें'
                      : 'Select or type Patna district block'
                  }
                  value={values.block}
                  onChange={(e) => updateField('block', e.target.value)}
                  onBlur={() =>
                    updateField('block', toProperCasePreservingAbbreviations(values.block))
                  }
                  disabled={isSubmitting}
                  aria-invalid={Boolean(errors.block)}
                  aria-describedby={errors.block ? 'err-block' : 'help-block'}
                  className={`${INPUT_BASE} ${inputBorder(errors.block)}`}
                />
                <datalist id="patna-blocks-datalist">
                  {PATNA_BLOCKS.map((blockName) => (
                    <option key={blockName} value={blockName} />
                  ))}
                </datalist>
                {errors.block ? (
                  <p id="err-block" role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {errors.block}
                  </p>
                ) : (
                  <p id="help-block" className="mt-1 text-xs text-slate-500">
                    {isHi
                      ? 'पटना जिले के 23 आधिकारिक प्रखंड सूची में उपलब्ध हैं। नाम स्वतः Proper Case में सेव होता है।'
                      : 'Choose from the 23 official Patna district blocks. Formatted automatically to Proper Case.'}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* SECTION C: PROBLEM / ERROR */}
          <section aria-labelledby="section-c-heading">
            <div className="pb-3 mb-5 border-b border-slate-200">
              <div className="text-xs font-semibold text-[#163A66]">
                {isHi ? 'खंड ग (Section C)' : 'Section C'}
              </div>
              <h2 id="section-c-heading" className="text-lg font-bold text-[#0F2A4A]">
                {isHi
                  ? 'समस्या / त्रुटि का विवरण व स्क्रीनशॉट'
                  : 'Problem / Error Description & Screenshot'}
              </h2>
            </div>

            <div className="space-y-6">
              {/* 10. Problem Description */}
              <div>
                <div className="flex items-baseline justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="field-problemDescription"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    {isHi ? '10. समस्या का विवरण (Problem Description)' : '10. Problem Description'}{' '}
                    <span className="text-red-700">*</span>
                  </label>
                  <span className="text-xs text-slate-500 tabular-data">
                    {values.problemDescription.length}/1000
                  </span>
                </div>
                <textarea
                  id="field-problemDescription"
                  rows={4}
                  maxLength={1000}
                  placeholder={
                    isHi
                      ? 'Describe your issue clearly in English (e.g., attendance not marking, salary issue, portal error)...'
                      : 'Describe your issue clearly in English (e.g., attendance not marking, salary issue, portal error)...'
                  }
                  value={values.problemDescription}
                  onChange={(e) => updateField('problemDescription', e.target.value)}
                  onBlur={() =>
                    updateField(
                      'problemDescription',
                      values.problemDescription.replace(/\s+/g, ' ').trim(),
                    )
                  }
                  disabled={isSubmitting}
                  aria-invalid={Boolean(errors.problemDescription)}
                  aria-describedby={
                    errors.problemDescription
                      ? 'err-problemDescription'
                      : 'help-problemDescription'
                  }
                  className={`${INPUT_BASE} resize-y min-h-[108px] ${inputBorder(errors.problemDescription)}`}
                />
                {errors.problemDescription ? (
                  <p
                    id="err-problemDescription"
                    role="alert"
                    className="mt-1 text-xs font-medium text-red-700"
                  >
                    {errors.problemDescription}
                  </p>
                ) : (
                  <p id="help-problemDescription" className="mt-1 text-xs text-slate-500">
                    {isHi
                      ? 'कम से कम 10 अक्षरों में अपनी समस्या केवल अंग्रेज़ी (English) में संक्षेप व स्पष्ट रूप से लिखें।'
                      : 'Briefly and clearly explain your issue in English (minimum 10 characters).'}
                  </p>
                )}
              </div>

              <ScreenshotUploader
                language={language}
                value={screenshot}
                error={errors.screenshot}
                disabled={isSubmitting}
                onChange={(next) => {
                  setScreenshot(next);
                  if (next && errors.screenshot) {
                    setErrors((prev) => ({ ...prev, screenshot: undefined }));
                  }
                  if (!next) {
                    setValues((prev) => ({ ...prev, problemType: '' }));
                    return;
                  }
                  const capturedUrl = next.previewUrl;
                  void extractRedTextFromImage(capturedUrl).then((detectedText) => {
                    if (detectedText) {
                      setValues((prev) => ({ ...prev, problemType: detectedText }));
                    }
                  });
                }}
                onError={(msg) => setErrors((prev) => ({ ...prev, screenshot: msg }))}
              />

              <TurnstileWidget
                language={language}
                siteKey={turnstileSiteKey}
                action="submit_report"
                resetSignal={turnstileResetSignal}
                onTokenChange={handleTurnstileTokenChange}
                error={errors.turnstile}
              />
            </div>
          </section>
        </div>

        <div className="px-5 sm:px-8 py-4 bg-[#F4F6FA] border-t border-slate-200 rounded-b-xl flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleReset}
            disabled={isSubmitting}
            className="w-full sm:w-auto px-5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors min-h-[44px]"
          >
            {isHi ? 'फ़ॉर्म साफ़ करें' : 'Clear Form'}
          </button>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-2.5 text-sm font-semibold text-white bg-[#0F2A4A] rounded-md hover:bg-[#163A66] disabled:opacity-65 disabled:cursor-not-allowed transition-colors min-h-[44px]"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                {isHi ? 'अपलोड व सबमिट हो रहा है…' : 'Uploading & Submitting…'}
              </>
            ) : (
              <>
                <Send className="w-4 h-4" aria-hidden="true" />
                {isHi ? 'रिपोर्ट सबमिट करें' : 'Submit Report'}
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
