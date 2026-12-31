import { useState, type FormEvent } from 'react';
import { AlertCircle, KeyRound, Loader2, Lock } from 'lucide-react';
import type { Language } from '../i18n/translations';
import type { AdminSession } from '../types/portal';
import { adminLogin } from '../utils/api';
import { getSandboxAdminEmail, isSandboxAdminClaimed } from '../utils/localSandbox';

interface AdminAuthGateProps {
  language: Language;
  mode: 'gas' | 'sandbox';
  onAuthenticated: (session: AdminSession) => void;
}

export function AdminAuthGate({ language, mode, onAuthenticated }: AdminAuthGateProps) {
  const isHi = language === 'hi';
  const alreadyClaimed = mode === 'sandbox' ? isSandboxAdminClaimed() : true;
  const isFirstRunClaim = mode === 'sandbox' && !alreadyClaimed;

  const [username, setUsername] = useState(
    mode === 'sandbox' ? (getSandboxAdminEmail() ?? '') : '',
  );
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoading) return;
    setError(null);

    if (isFirstRunClaim && passphrase !== confirmPassphrase) {
      setError(isHi ? 'दोनों पासवर्ड मेल नहीं खा रहे हैं।' : 'Passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      const response = await adminLogin(username, passphrase, isFirstRunClaim);
      if (!response.success || !response.data) {
        if (response.code === 'ADMIN_NOT_CONFIGURED') {
          setError(
            isHi
              ? 'Google Apps Script की Script Properties में ADMIN_USERNAME, ADMIN_ACCESS_HASH और ADMIN_SESSION_SECRET सेट करना बाकी है।'
              : 'Please configure ADMIN_USERNAME, ADMIN_ACCESS_HASH, and ADMIN_SESSION_SECRET in Google Apps Script Project Settings → Script Properties.',
          );
          return;
        }
        setError(
          response.error ??
            (isHi
              ? 'लॉगिन असफल रहा। कृपया अपना यूज़रनेम और पासवर्ड जाँचें।'
              : 'Authentication failed. Check your username and password.'),
        );
        return;
      }
      setPassphrase('');
      setConfirmPassphrase('');
      onAuthenticated(response.data);
    } catch {
      setError(
        isHi
          ? 'अभी लॉगिन सत्यापित नहीं किया जा सका। पुनः प्रयास करें।'
          : 'Unable to verify administrator credentials right now.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto">
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="h-1 w-full bg-[#0F2A4A]" aria-hidden="true" />
        <div className="p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#E8EEF5] text-[#0F2A4A] flex items-center justify-center shrink-0">
              {isFirstRunClaim ? (
                <KeyRound className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Lock className="w-5 h-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#0F2A4A]">
                {isFirstRunClaim
                  ? isHi
                    ? 'प्रथम-बार एडमिन सेटअप'
                    : 'First-Run Admin Setup'
                  : isHi
                    ? 'एडमिन लॉगिन'
                    : 'Administrator Login'}
              </h1>
              <p className="text-xs text-slate-600">
                {mode === 'gas'
                  ? isHi
                    ? 'केवल अधिकृत प्रशासकों के लिए'
                    : 'Authorized administrators only'
                  : isHi
                    ? 'स्थानीय एडमिन नियंत्रण'
                    : 'Local admin access control'}
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-slate-600 bg-[#F4F6FA] border border-slate-200/80 rounded-lg p-3.5">
            {isFirstRunClaim
              ? isHi
                ? 'पहली बार लॉगिन करने के लिए अपना एडमिन यूज़रनेम और पासवर्ड (कम से कम 8 अक्षर) सेट करें। लॉगिन के बाद आपको सभी रिपोर्ट, लॉग और सेटअप गाइड दिखाई देंगे।'
                : 'Set your administrator username and password (minimum 8 characters) to unlock reports, audit logs, and setup settings.'
              : isHi
                ? 'सभी रिपोर्ट, स्क्रीनशॉट, CSV डाउनलोड और सेटअप गाइड केवल एडमिन लॉगिन के बाद उपलब्ध हैं।'
                : 'Reports, private screenshots, CSV export, and setup settings are available exclusively after administrator login.'}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-800"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="admin-username"
                className="block text-sm font-semibold text-slate-900 mb-1.5"
              >
                {isHi ? 'यूज़रनेम (Username)' : 'Username'}
              </label>
              <input
                id="admin-username"
                type="text"
                required
                autoComplete="username"
                placeholder={isHi ? 'अपना यूज़रनेम लिखें' : 'Enter username'}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={isLoading}
                className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 min-h-[44px] focus:border-[#0F2A4A] focus:outline-none focus:ring-2 focus:ring-[#163A66]/25"
              />
            </div>

            <div>
              <label
                htmlFor="admin-passphrase"
                className="block text-sm font-semibold text-slate-900 mb-1.5"
              >
                {isFirstRunClaim
                  ? isHi
                    ? 'नया पासवर्ड बनाएँ'
                    : 'Create Password'
                  : isHi
                    ? 'पासवर्ड (Password)'
                    : 'Password'}
              </label>
              <input
                id="admin-passphrase"
                type="password"
                required
                minLength={isFirstRunClaim ? 8 : 1}
                autoComplete={isFirstRunClaim ? 'new-password' : 'current-password'}
                placeholder={
                  isFirstRunClaim
                    ? isHi
                      ? 'कम से कम 8 अक्षर'
                      : 'At least 8 characters'
                    : isHi
                      ? 'अपना पासवर्ड लिखें'
                      : 'Enter password'
                }
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                disabled={isLoading}
                className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 min-h-[44px] focus:border-[#0F2A4A] focus:outline-none focus:ring-2 focus:ring-[#163A66]/25"
              />
            </div>

            {isFirstRunClaim && (
              <div>
                <label
                  htmlFor="admin-confirm-passphrase"
                  className="block text-sm font-semibold text-slate-900 mb-1.5"
                >
                  {isHi ? 'पासवर्ड की पुष्टि करें' : 'Confirm Password'}
                </label>
                <input
                  id="admin-confirm-passphrase"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder={isHi ? 'पासवर्ड दोबारा लिखें' : 'Re-enter password'}
                  value={confirmPassphrase}
                  onChange={(e) => setConfirmPassphrase(e.target.value)}
                  disabled={isLoading}
                  className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 min-h-[44px] focus:border-[#0F2A4A] focus:outline-none focus:ring-2 focus:ring-[#163A66]/25"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F2A4A] rounded-md hover:bg-[#163A66] disabled:opacity-65 transition-colors min-h-[44px]"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  {isHi ? 'सत्यापन जारी है…' : 'Verifying…'}
                </>
              ) : isFirstRunClaim ? (
                isHi ? 'एडमिन खाता सेट करें' : 'Set Up Admin Access'
              ) : isHi ? (
                'डैशबोर्ड में लॉगिन करें'
              ) : (
                'Sign In to Dashboard'
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
