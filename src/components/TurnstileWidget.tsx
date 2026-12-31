import { useEffect, useRef } from 'react';
import { Shield } from 'lucide-react';
import type { Language } from '../i18n/translations';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        },
      ) => string;
      reset: (widgetId: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

interface TurnstileWidgetProps {
  language: Language;
  siteKey: string;
  resetSignal: number;
  onTokenChange: (token: string) => void;
  error?: string;
}

const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

export function TurnstileWidget({
  language,
  siteKey,
  resetSignal,
  onTokenChange,
  error,
}: TurnstileWidgetProps) {
  const isHi = language === 'hi';
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;

    const renderWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile) return;
      if (widgetIdRef.current) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore cleanup
        }
        widgetIdRef.current = null;
      }
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: 'light',
        callback: (token: string) => onTokenChange(token),
        'expired-callback': () => onTokenChange(''),
        'error-callback': () => onTokenChange(''),
      });
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_SRC}"]`,
    );

    if (window.turnstile) {
      renderWidget();
    } else if (existingScript) {
      existingScript.addEventListener('load', renderWidget);
    } else {
      const script = document.createElement('script');
      script.src = TURNSTILE_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.addEventListener('load', renderWidget);
      document.head.appendChild(script);
    }

    return () => {
      cancelled = true;
      if (existingScript) {
        existingScript.removeEventListener('load', renderWidget);
      }
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore cleanup
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, onTokenChange]);

  useEffect(() => {
    if (resetSignal > 0 && widgetIdRef.current && window.turnstile) {
      onTokenChange('');
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // ignore reset error
      }
    }
  }, [resetSignal, onTokenChange]);

  if (!siteKey) {
    return (
      <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-4 py-3 flex items-start gap-3">
        <Shield className="w-4 h-4 text-[#0F2A4A] mt-0.5 shrink-0" aria-hidden="true" />
        <div className="text-xs text-slate-600 leading-relaxed">
          {isHi ? (
            <>
              <span className="font-semibold text-slate-800">
                बॉट सुरक्षा (Cloudflare Turnstile):
              </span>{' '}
              यह स्थानीय प्रीव्यू मोड में बंद है। लाइव सुरक्षा जाँच के लिए फ्रंटएंड में{' '}
              <code className="font-mono text-[11px] bg-slate-200/70 px-1 rounded">
                VITE_TURNSTILE_SITE_KEY
              </code>{' '}
              और Apps Script Properties में{' '}
              <code className="font-mono text-[11px] bg-slate-200/70 px-1 rounded">
                TURNSTILE_SECRET_KEY
              </code>{' '}
              सेट करें।
            </>
          ) : (
            <>
              <span className="font-semibold text-slate-800">
                Bot Protection (Cloudflare Turnstile):
              </span>{' '}
              Not enabled in this local preview. Set{' '}
              <code className="font-mono text-[11px] bg-slate-200/70 px-1 rounded">
                VITE_TURNSTILE_SITE_KEY
              </code>{' '}
              on the frontend and{' '}
              <code className="font-mono text-[11px] bg-slate-200/70 px-1 rounded">
                TURNSTILE_SECRET_KEY
              </code>{' '}
              in Apps Script Properties to enforce live challenge verification.
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="text-xs font-semibold text-slate-700">
        {isHi ? 'सुरक्षा सत्यापन' : 'Security Verification'}
      </div>
      <div ref={containerRef} className="min-h-[65px]" />
      {error && (
        <p role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
