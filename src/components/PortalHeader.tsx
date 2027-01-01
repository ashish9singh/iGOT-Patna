import { ShieldCheck } from 'lucide-react';
import { UI_TEXT, type Language } from '../i18n/translations';

export type ActiveRoute = 'report' | 'track' | 'admin';

interface PortalHeaderProps {
  activeRoute: ActiveRoute;
  onNavigate: (route: ActiveRoute) => void;
  language: Language;
  onLanguageChange: (lang: Language) => void;
}

export function PortalHeader({
  activeRoute,
  onNavigate,
  language,
  onLanguageChange,
}: PortalHeaderProps) {
  const t = UI_TEXT[language];

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="h-[3px] w-full civic-accent-rule" aria-hidden="true" />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-2 sm:gap-5 py-3">
          {/* Brand Zone */}
          <button
            type="button"
            onClick={() => onNavigate('report')}
            className="flex items-center gap-2 sm:gap-3 text-left min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#163A66] rounded"
          >
            <div
              className="w-9 h-9 rounded-md bg-[#0F2A4A] text-white flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <ShieldCheck className="w-5 h-5 stroke-[1.75]" />
            </div>
            <div className="leading-tight min-w-0">
              <div className="text-[11px] font-semibold tracking-wide text-[#9E4F0A]">
                {t.district}
              </div>
              <div className="text-sm sm:text-[15px] font-bold text-[#0F2A4A] truncate">
                {t.portalTitle}
              </div>
              <div className="hidden sm:block text-[11px] text-slate-600">{t.department}</div>
            </div>
          </button>

          {/* Clean Public Navigation: Track Status + Language Switch + Admin Login */}
          <nav className="flex items-center gap-2 sm:gap-3 shrink-0" aria-label="Primary navigation">
            {activeRoute !== 'report' && (
              <button
                type="button"
                onClick={() => onNavigate('report')}
                className="hidden md:inline-block text-sm font-medium text-slate-600 hover:text-[#0F2A4A] whitespace-nowrap shrink-0 pb-0.5 border-b-2 border-transparent transition-colors"
              >
                {t.navReport}
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('track')}
              className={`px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold rounded-md border whitespace-nowrap shrink-0 transition-colors ${
                activeRoute === 'track'
                  ? 'bg-[#EEF2F7] border-[#0F2A4A] text-[#0F2A4A]'
                  : 'bg-white border-[#163A66] text-[#163A66] hover:bg-[#F4F6FA]'
              }`}
            >
              {t.navTrack}
            </button>

            <button
              type="button"
              onClick={() => onLanguageChange(language === 'hi' ? 'en' : 'hi')}
              className="px-2 sm:px-2.5 py-1.5 text-xs font-semibold text-[#0F2A4A] bg-[#F4F6FA] border border-slate-300 rounded-md hover:bg-[#E8EEF5] whitespace-nowrap shrink-0 transition-colors"
              aria-label="भाषा बदलें / Switch language"
            >
              {language === 'hi' ? 'English' : 'हिन्दी'}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className={`px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors ${
                activeRoute === 'admin'
                  ? 'bg-[#091729] text-white'
                  : 'bg-[#0F2A4A] text-white hover:bg-[#163A66]'
              }`}
            >
              {t.navAdmin}
            </button>
          </nav>
        </div>
      </div>
    </header>
  );
}
