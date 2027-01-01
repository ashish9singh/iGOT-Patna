/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { AdminAuthGate } from './components/AdminAuthGate';
import { AdminDashboard } from './components/AdminDashboard';
import { PortalHeader, type ActiveRoute } from './components/PortalHeader';
import { ReportingForm } from './components/ReportingForm';
import { SuccessScreen } from './components/SuccessScreen';
import { ThankYouView } from './components/ThankYouView';
import { TrackReportView } from './components/TrackReportView';
import { WelcomeModal } from './components/WelcomeModal';
import { UI_TEXT, type Language } from './i18n/translations';
import type { AdminSession, SubmissionResult } from './types/portal';
import { getBackendConfig } from './utils/api';

type EligibilityState = 'pending' | 'accepted' | 'declined';

export default function App() {
  const [language, setLanguage] = useState<Language>('hi');
  const [activeRoute, setActiveRoute] = useState<ActiveRoute>('report');
  const [eligibility, setEligibility] = useState<EligibilityState>('pending');
  const [submissionResult, setSubmissionResult] = useState<SubmissionResult | null>(null);
  const [completedExit, setCompletedExit] = useState(false);

  // Administrator session token is held strictly in React memory (never persisted)
  const [adminSession, setAdminSession] = useState<AdminSession | null>(null);

  const [configVersion, setConfigVersion] = useState(0);
  const backendConfig = getBackendConfig();
  const t = UI_TEXT[language];

  const handleNavigate = (route: ActiveRoute) => {
    setActiveRoute(route);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLanguageChange = (next: Language) => {
    setLanguage(next);
    document.documentElement.lang = next;
  };

  const handleConfigChanged = () => {
    setConfigVersion((v) => v + 1);
    setAdminSession(null);
  };

  const handleSubmissionSuccess = (result: SubmissionResult) => {
    setSubmissionResult(result);
    setCompletedExit(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSuccessClose = () => {
    setSubmissionResult(null);
    setCompletedExit(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartAnotherReport = () => {
    setSubmissionResult(null);
    setCompletedExit(false);
    setEligibility('accepted');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div
      key={configVersion}
      className="min-h-screen flex flex-col bg-[#F4F6FA] text-[#0F1E33]"
    >
      <PortalHeader
        activeRoute={activeRoute}
        onNavigate={handleNavigate}
        language={language}
        onLanguageChange={handleLanguageChange}
      />

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {activeRoute === 'report' && (
          <>
            {eligibility === 'declined' ? (
              <ThankYouView
                language={language}
                variant="declined"
                onReturnToForm={() => setEligibility('accepted')}
              />
            ) : submissionResult ? (
              <SuccessScreen
                language={language}
                result={submissionResult}
                onClose={handleSuccessClose}
                onTrackStatus={() => {
                  setSubmissionResult(null);
                  setCompletedExit(false);
                  handleNavigate('track');
                }}
              />
            ) : completedExit ? (
              <ThankYouView
                language={language}
                variant="completed"
                onReturnToForm={handleStartAnotherReport}
              />
            ) : eligibility === 'accepted' ? (
              <ReportingForm
                language={language}
                turnstileSiteKey={backendConfig.turnstileSiteKey}
                onSuccess={handleSubmissionSuccess}
              />
            ) : (
              <div className="max-w-2xl mx-auto text-center py-20 text-sm text-slate-500">
                {t.eligibilityPending}
              </div>
            )}
          </>
        )}

        {activeRoute === 'track' && (
          <TrackReportView
            language={language}
            turnstileSiteKey={backendConfig.turnstileSiteKey}
            onGoToReportForm={() => handleNavigate('report')}
          />
        )}

        {activeRoute === 'admin' && (
          <>
            {adminSession ? (
              <AdminDashboard
                language={language}
                session={adminSession}
                turnstileSiteKey={backendConfig.turnstileSiteKey}
                onLogout={() => setAdminSession(null)}
                onConfigChanged={handleConfigChanged}
              />
            ) : (
              <AdminAuthGate
                language={language}
                mode={backendConfig.mode}
                onAuthenticated={(session) => setAdminSession(session)}
              />
            )}
          </>
        )}
      </main>

      <footer className="mt-auto bg-white border-t border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
          <div>
            <span className="font-semibold text-[#0F2A4A]">
              {t.district} {t.portalTitle}
            </span>
            <span className="mx-2 text-slate-300" aria-hidden="true">|</span>
            <span>{t.department}</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => handleNavigate('report')}
              className="hover:text-[#0F2A4A] hover:underline"
            >
              {t.footerPublic}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('track')}
              className="hover:text-[#0F2A4A] hover:underline"
            >
              {t.footerTrack}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('admin')}
              className="hover:text-[#0F2A4A] hover:underline"
            >
              {t.footerAdmin}
            </button>
          </div>
        </div>
        <div className="border-t border-amber-300 bg-[#FFF8EB]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-center gap-2 text-center text-xs sm:text-sm font-semibold text-[#0F2A4A]">
            <span>
              Developed by <span className="text-[#9E4F0A] font-bold">Ashish</span>, For Tech
              support Whatsapp on
            </span>
            <a
              href="https://wa.me/917319677910"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md bg-[#145C36] px-2.5 py-1 text-xs sm:text-sm font-bold text-white hover:bg-[#157343] font-mono tabular-data transition-colors"
            >
              7319677910
            </a>
          </div>
        </div>
      </footer>

      <WelcomeModal
        open={activeRoute === 'report' && eligibility === 'pending'}
        language={language}
        onAccept={() => setEligibility('accepted')}
        onDecline={() => setEligibility('declined')}
      />
    </div>
  );
}
