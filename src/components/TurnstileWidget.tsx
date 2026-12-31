import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Language } from '../i18n/translations';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          action?: string;
          theme?: 'light' | 'dark' | 'auto';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: (errorCode?: string) => void;
          'timeout-callback'?: () => void;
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
  action?: string;
  resetSignal: number;
  onTokenChange: (token: string) => void;
  error?: string;
}

type WidgetStatus = 'loading' | 'ready' | 'verified' | 'expired' | 'error' | 'timeout';

const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const SITE_KEY_PATTERN = /^0x[0-9A-Za-z_-]{10,80}$/;
const STALL_TIMEOUT_MS = 20000;

export function TurnstileWidget({
  language,
  siteKey,
  action,
  resetSignal,
  onTokenChange,
  error,
}: TurnstileWidgetProps) {
  const isHi = language === 'hi';
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const [status, setStatus] = useState<WidgetStatus>('loading');
  const [remountKey, setRemountKey] = useState(0);

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  const handleManualRetry = useCallback(() => {
    onTokenChangeRef.current('');
    setStatus('loading');

    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
        setStatus('ready');
        return;
      } catch {
        // Fall through to full remount
      }
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_SRC}"]`,
    );
    if (existingScript && !window.turnstile) {
      existingScript.remove();
    }
    setRemountKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (!siteKey) return;
    if (!SITE_KEY_PATTERN.test(siteKey)) {
      onTokenChangeRef.current('');
      setStatus('error');
      return;
    }

    let cancelled = false;
    setStatus('loading');

    const cleanupWidget = () => {
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore cleanup
        }
        widgetIdRef.current = null;
      }
    };

    const renderWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile) return;
      cleanupWidget();
      try {
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          ...(action ? { action } : {}),
          theme: 'light',
          callback: (token: string) => {
            if (cancelled) return;
            setStatus('verified');
            onTokenChangeRef.current(token);
          },
          'expired-callback': () => {
            if (cancelled) return;
            setStatus('expired');
            onTokenChangeRef.current('');
          },
          'error-callback': () => {
            if (cancelled) return;
            setStatus('error');
            onTokenChangeRef.current('');
          },
          'timeout-callback': () => {
            if (cancelled) return;
            setStatus('timeout');
            onTokenChangeRef.current('');
          },
        });
        setStatus('ready');
      } catch {
        if (!cancelled) {
          setStatus('error');
          onTokenChangeRef.current('');
        }
      }
    };

    const handleScriptError = () => {
      if (!cancelled) {
        setStatus('error');
        onTokenChangeRef.current('');
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_SRC}"]`,
    );
    let attachedScript: HTMLScriptElement | null = null;

    if (window.turnstile) {
      renderWidget();
    } else if (existingScript) {
      attachedScript = existingScript;
      existingScript.addEventListener('load', renderWidget);
      existingScript.addEventListener('error', handleScriptError);
    } else {
      const script = document.createElement('script');
      script.src = TURNSTILE_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      attachedScript = script;
      script.addEventListener('load', renderWidget);
      script.addEventListener('error', handleScriptError);
      document.head.appendChild(script);
    }

    return () => {
      cancelled = true;
      if (attachedScript) {
        attachedScript.removeEventListener('load', renderWidget);
        attachedScript.removeEventListener('error', handleScriptError);
      }
      cleanupWidget();
    };
  }, [siteKey, action, remountKey]);

  useEffect(() => {
    if (resetSignal > 0 && widgetIdRef.current && window.turnstile) {
      onTokenChangeRef.current('');
      setStatus('ready');
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        setStatus('error');
      }
    }
  }, [resetSignal]);

  useEffect(() => {
    if (status !== 'loading' && status !== 'ready') return;
    const timer = window.setTimeout(() => {
      setStatus((prev) => (prev === 'loading' || prev === 'ready' ? 'timeout' : prev));
    }, STALL_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [status, remountKey, resetSignal]);

  if (!siteKey) {
    return null;
  }

  const showRetryHint = status === 'error' || status === 'expired' || status === 'timeout';

  return (
    <div className="space-y-2">
      <div className="text-xs font-semibold text-slate-700">
        {isHi ? 'सुरक्षा सत्यापन' : 'Security Verification'}
      </div>
      <div ref={containerRef} className="min-h-[65px]" />
      {showRetryHint && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span>
            {status === 'expired'
              ? isHi
                ? 'सत्यापन समय समाप्त हो गया। कृपया पुनः प्रयास करें।'
                : 'Verification expired. Please try again.'
              : isHi
                ? 'सत्यापन में सामान्य से अधिक समय लग रहा है या यह ब्लॉक है। कृपया पुनः प्रयास करें या विज्ञापन-ब्लॉकर/VPN बंद करके पेज रीफ़्रेश करें।'
                : 'Verification is taking longer than expected or failed to load. Retry below, or disable ad blockers/VPN and refresh.'}
          </span>
          <button
            type="button"
            onClick={handleManualRetry}
            className="inline-flex items-center gap-1.5 rounded border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            {isHi ? 'पुनः प्रयास करें' : 'Retry'}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
