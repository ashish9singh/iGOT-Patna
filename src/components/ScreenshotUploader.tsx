import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { AlertTriangle, CheckCircle2, ImagePlus, RefreshCw, Trash2 } from 'lucide-react';
import type { Language } from '../i18n/translations';
import type { ValidatedScreenshot } from '../types/portal';
import { formatFileSize } from '../utils/formatting';
import { validateScreenshotFile } from '../utils/validation';

interface ScreenshotUploaderProps {
  language: Language;
  value: ValidatedScreenshot | null;
  error?: string;
  disabled?: boolean;
  onChange: (screenshot: ValidatedScreenshot | null) => void;
  onError: (message: string | undefined) => void;
}

export function ScreenshotUploader({
  language,
  value,
  error,
  disabled,
  onChange,
  onError,
}: ScreenshotUploaderProps) {
  const isHi = language === 'hi';
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isValidating, setIsValidating] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file || disabled) return;
    setIsValidating(true);
    onError(undefined);

    const result = await validateScreenshotFile(file, language);
    setIsValidating(false);

    if (!result.ok) {
      onError(result.error);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    if (value?.previewUrl) {
      URL.revokeObjectURL(value.previewUrl);
    }
    onChange(result.value);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handleFile(e.target.files?.[0]);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!disabled) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    void handleFile(e.dataTransfer.files?.[0]);
  };

  const handleRemove = () => {
    if (value?.previewUrl) {
      URL.revokeObjectURL(value.previewUrl);
    }
    onChange(null);
    onError(undefined);
    if (inputRef.current) inputRef.current.value = '';
  };

  const openPicker = () => {
    if (!disabled) inputRef.current?.click();
  };

  return (
    <div className="relative space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <label htmlFor="screenshot-input" className="block text-sm font-semibold text-slate-900">
          {isHi ? '11. समस्या / त्रुटि का स्क्रीनशॉट' : '11. Screenshot of Problem / Error'}{' '}
          <span className="text-red-700" aria-hidden="true">*</span>
        </label>
        <span className="text-xs text-slate-500">
          {isHi ? 'PNG, JPG, JPEG, WEBP · अधिकतम 5 MB' : 'PNG, JPG, JPEG, WEBP · Max 5 MB'}
        </span>
      </div>

      {/* Privacy Warning */}
      <div className="flex items-start gap-2.5 rounded-lg bg-[#FDF6EE] border border-amber-200 px-3.5 py-2.5 text-xs leading-relaxed text-[#7C3F08]">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#C26B12]" aria-hidden="true" />
        <p>
          {isHi ? (
            <>
              <strong className="font-semibold">गोपनीयता चेतावनी:</strong> कृपया स्क्रीनशॉट में
              पासवर्ड, OTP, बैंक विवरण, आधार संख्या या अनावश्यक व्यक्तिगत जानकारी अपलोड न करें। अपलोड
              करने से पहले संवेदनशील जानकारी को धुंधला या क्रॉप कर दें।
            </>
          ) : (
            <>
              <strong className="font-semibold">Privacy Warning:</strong> Please do not upload
              passwords, OTPs, bank credentials, Aadhaar numbers, or unrelated personal information
              in your screenshot. Crop or blur sensitive details before uploading.
            </>
          )}
        </p>
      </div>

      <input
        ref={inputRef}
        id="screenshot-input"
        type="file"
        accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
        className="sr-only"
        onChange={handleInputChange}
        disabled={disabled}
      />

      {!value ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={openPicker}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openPicker();
            }
          }}
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-describedby={error ? 'screenshot-error' : 'screenshot-help'}
          className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors cursor-pointer ${
            isDragging
              ? 'border-[#0F2A4A] bg-[#E8EEF5]/60'
              : error
                ? 'border-red-400 bg-red-50/40 hover:border-red-500'
                : 'border-slate-300 bg-[#F8FAFC] hover:border-[#163A66] hover:bg-[#F4F6FA]'
          } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
        >
          <div className="w-11 h-11 rounded-full bg-white border border-slate-200 flex items-center justify-center text-[#0F2A4A] mb-3">
            <ImagePlus className="w-5 h-5" aria-hidden="true" />
          </div>
          <p className="text-sm font-semibold text-slate-900">
            {isValidating
              ? isHi
                ? 'इमेज की जाँच हो रही है…'
                : 'Verifying image signature…'
              : isHi
                ? 'अपना स्क्रीनशॉट यहाँ खींचकर छोड़ें'
                : 'Drag and drop your screenshot here'}
          </p>
          <p id="screenshot-help" className="mt-1 text-xs text-slate-600">
            {isHi ? (
              <>
                या{' '}
                <span className="text-[#0F2A4A] font-semibold underline">
                  अपने मोबाइल/कंप्यूटर से चुनें
                </span>
              </>
            ) : (
              <>
                or{' '}
                <span className="text-[#0F2A4A] font-semibold underline">
                  browse from your device
                </span>
              </>
            )}
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            {isHi
              ? 'अपलोड से पहले फ़ाइल की वास्तविक इमेज पहचान और आकार की स्वचालित सुरक्षा जाँच की जाती है।'
              : 'Binary signature and actual image type are verified automatically before upload.'}
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="bg-slate-950/5 flex items-center justify-center p-3 max-h-[340px] overflow-hidden border-b border-slate-200">
            <img
              src={value.previewUrl}
              alt={isHi ? 'अपलोड किए गए स्क्रीनशॉट का पूर्वावलोकन' : 'Preview of uploaded screenshot'}
              referrerPolicy="no-referrer"
              className="max-h-[310px] w-auto object-contain rounded border border-slate-200 bg-white"
            />
          </div>

          <div className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-medium text-[#145C36]">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{value.file.name}</span>
              </div>
              <div className="mt-0.5 text-xs text-slate-500 tabular-data flex flex-wrap items-center gap-x-2">
                <span>{value.detectedMime}</span>
                <span aria-hidden="true">·</span>
                <span>{formatFileSize(value.sizeBytes)}</span>
                <span aria-hidden="true">·</span>
                <span>{isHi ? 'फ़ाइल सुरक्षित व सत्यापित' : 'Signature verified'}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={openPicker}
                disabled={disabled}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F2A4A] bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors min-h-[36px]"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                {isHi ? 'बदलें' : 'Replace'}
              </button>
              <button
                type="button"
                onClick={handleRemove}
                disabled={disabled}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 transition-colors min-h-[36px]"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                {isHi ? 'हटाएँ' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}

      {error && (
        <p id="screenshot-error" role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
