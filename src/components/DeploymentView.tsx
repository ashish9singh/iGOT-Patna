import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  Eye,
  FolderLock,
  Link2,
  Lock,
  PencilLine,
  RotateCcw,
  Shield,
} from 'lucide-react';
import type { Language } from '../i18n/translations';
import {
  getBackendConfig,
  resetRuntimeBackendConfig,
  setRuntimeBackendConfig,
} from '../utils/api';

interface DeploymentViewProps {
  language: Language;
  onConfigChanged: () => void;
}

export function DeploymentView({ language, onConfigChanged }: DeploymentViewProps) {
  const isHi = language === 'hi';
  const current = getBackendConfig();
  const [gasUrl, setGasUrl] = useState(current.gasWebAppUrl);
  const [turnstileKey, setTurnstileKey] = useState(current.turnstileSiteKey);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSave = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    try {
      setRuntimeBackendConfig(gasUrl, turnstileKey);
      onConfigChanged();
      setFeedback({
        type: 'ok',
        text: gasUrl.trim()
          ? isHi
            ? 'इस सेशन के लिए लाइव Google Apps Script Web App से सफलतापूर्वक जुड़ गया।'
            : 'Connected to live Google Apps Script Web App for this session.'
          : isHi
            ? 'वापस स्थानीय ब्राउज़र सैंडबॉक्स मोड चालू हो गया।'
            : 'Switched back to local browser sandbox mode.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : isHi
              ? 'गलत बैकएंड URL या सेटिंग।'
              : 'Invalid backend configuration.',
      });
    }
  };

  const handleReset = () => {
    resetRuntimeBackendConfig();
    const restored = getBackendConfig();
    setGasUrl(restored.gasWebAppUrl);
    setTurnstileKey(restored.turnstileSiteKey);
    onConfigChanged();
    setFeedback({
      type: 'ok',
      text: isHi
        ? 'डिफ़ॉल्ट एनवायरनमेंट सेटिंग पुनः लागू की गई।'
        : 'Restored environment default configuration.',
    });
  };

  const guideSections = isHi
    ? [
        {
          icon: Database,
          title: '1. डेटा कहाँ और कैसे स्टोर करें (Google Sheets व Google Drive)',
          points: [
            'अपने विभाग/प्रशासक Gmail खाते से Google Sheets में एक नई शीट बनाएँ और नाम रखें: Patna_Teacher_Issue_Reporting_Database। इसकी Sharing हमेशा Restricted (केवल अधिकृत लोगों के लिए) रखें।',
            'शीट के URL से SPREADSHEET_ID कॉपी करें (यह /d/ और /edit के बीच वाला लंबा कोड होता है)।',
            'Google Drive में एक निजी फ़ोल्डर बनाएँ जिसका नाम रखें: Teacher_Reporting_Portal और उसका DRIVE_ROOT_FOLDER_ID कॉपी करें।',
            'बैकएंड स्वतः Screenshots/साल/महीना, Reports_Backup और Exported_Reports फ़ोल्डर बना लेगा। किसी भी स्क्रीनशॉट का सार्वजनिक लिंक कभी नहीं बनेगा।',
          ],
        },
        {
          icon: Link2,
          title: '2. फ़ॉर्म को डेटा से कैसे लिंक करें (Google Apps Script)',
          points: [
            'script.google.com खोलकर नया प्रोजेक्ट बनाएँ और प्रोजेक्ट के backend/ फ़ोल्डर की सभी फ़ाइलें (Code.gs, Database.gs, Validation.gs, Storage.gs, Security.gs, Admin.gs और appsscript.json) पेस्ट करें।',
            'Project Settings → Script Properties में SPREADSHEET_ID, DRIVE_ROOT_FOLDER_ID, TURNSTILE_SECRET_KEY, ADMIN_EMAIL_ALLOWLIST, ADMIN_ACCESS_HASH और ADMIN_SESSION_SECRET जोड़ें।',
            'एडिटर में initialiseDatabase() को एक बार Run करें — इससे पाँचों वर्कशीट (Teacher_Reports, Admin_Logs, Settings, Block_Master, Dashboard_Data) स्वतः बन जाएँगी।',
            'Deploy → New deployment → Web app चुनें (Execute as: Me, Access: Anyone)। प्राप्त /exec वाला URL नीचे दिए बॉक्स में या .env की VITE_GAS_WEB_APP_URL में लगाएँ।',
          ],
        },
        {
          icon: Eye,
          title: '3. बाद में डेटा कैसे देखें',
          points: [
            'वेबसाइट से: ऊपर "एडमिन पोर्टल" पर क्लिक कर लॉगिन करें। यहाँ आपको कुल रिपोर्ट, लंबित, समीक्षाधीन, निराकृत व अस्वीकृत संख्याएँ, खोज/फ़िल्टर, निजी स्क्रीनशॉट देखने का बटन और Admin Logs मिलेंगे।',
            'सीधे Google Sheet से: Patna_Teacher_Issue_Reporting_Database खोलें। सारी प्रविष्टियाँ Teacher_Reports टैब में, सारांश Dashboard_Data में और सभी एडमिन कार्रवाइयाँ Admin_Logs में सुरक्षित रहेंगी।',
            'मोबाइल नंबर और UDISE कोड हमेशा Text रूप में सुरक्षित होते हैं ताकि आगे की शून्य या अंक कभी न बिगड़ें।',
          ],
        },
        {
          icon: Lock,
          title: '4. एडमिन लॉगिन कैसे करें',
          points: [
            'प्रीव्यू सैंडबॉक्स मोड में: पहली बार "एडमिन लॉगिन" खोलने पर "प्रथम-बार एडमिन सेटअप" दिखाई देगा। वहाँ अपना यूज़रनेम और पासवर्ड (कम से कम 8 अक्षर) सेट करें।',
            'लाइव Google Apps Script मोड में: Project Settings → Script Properties में ADMIN_USERNAME (जैसे आपका चुना हुआ यूज़रनेम) और ADMIN_ACCESS_HASH (पासवर्ड का SHA-256 हैश) सेट करें। चाहें तो अतिरिक्त ईमेल ADMIN_EMAIL_ALLOWLIST में जोड़ सकते हैं।',
            'पासवर्ड का SHA-256 हैश बनाने के लिए कंप्यूटर टर्मिनल में चलाएँ: node -e "console.log(require(\'crypto\').createHash(\'sha256\').update(\'YOUR_PASSWORD\').digest(\'hex\'))"',
          ],
        },
        {
          icon: PencilLine,
          title: '5. लाइव फ़ॉर्म में बदलाव कैसे करें',
          points: [
            'फ़ॉर्म के फ़ील्ड, हिंदी टेक्स्ट या विकल्प बदलने के लिए src/components/ReportingForm.tsx या src/types/portal.ts अपडेट करें, फिर GitHub पर commit व push करें — Cloudflare Pages / GitHub Pages अपने-आप नई साइट लाइव कर देगा।',
            'यदि आप Google Sheet के नियम, नए कॉलम या वैलिडेशन बदलते हैं, तो backend/*.gs अपडेट करने के बाद Apps Script में Deploy → Manage deployments → Edit → New version चुनकर Save करें ताकि वही /exec URL नए कोड के साथ चले।',
          ],
        },
        {
          icon: Download,
          title: '6. डेटा डाउनलोड (CSV / Excel) कैसे करें',
          points: [
            'एडमिन पोर्टल से: पहले अपनी आवश्यकता अनुसार प्रखंड, तिथि, शिक्षक प्रकार, कोटि या स्थिति का फ़िल्टर लगाएँ और ऊपर हरे "CSV डाउनलोड करें" बटन पर क्लिक करें। डाउनलोड की गई फ़ाइल Excel में हिंदी अक्षरों और पूरे UDISE/मोबाइल नंबर के साथ साफ खुलती है।',
            'Google Sheet से: शीट खोलें → File → Download → Microsoft Excel (.xlsx) या Comma Separated Values (.csv) चुनें। हर डाउनलोड कार्रवाई Admin_Logs में स्वतः दर्ज हो जाती है।',
          ],
        },
      ]
    : [
        {
          icon: Database,
          title: '1. Where & How to Store Data (Google Sheets & Drive)',
          points: [
            'Create a restricted Google Sheet named Patna_Teacher_Issue_Reporting_Database under your department admin account.',
            'Copy its SPREADSHEET_ID from the sheet URL (between /d/ and /edit).',
            'Create a private Google Drive root folder named Teacher_Reporting_Portal and copy its DRIVE_ROOT_FOLDER_ID.',
            'The backend automatically manages Screenshots/YYYY/MM, Reports_Backup, and Exported_Reports with zero public sharing links.',
          ],
        },
        {
          icon: Link2,
          title: '2. How to Link Data (Google Apps Script)',
          points: [
            'Open script.google.com, create a project, and copy all files from backend/ (Code.gs, Database.gs, Validation.gs, Storage.gs, Security.gs, Admin.gs, appsscript.json).',
            'Set SPREADSHEET_ID, DRIVE_ROOT_FOLDER_ID, TURNSTILE_SECRET_KEY, ADMIN_USERNAME, ADMIN_ACCESS_HASH, and ADMIN_SESSION_SECRET in Project Settings → Script Properties.',
            'Run initialiseDatabase() once to create Teacher_Reports, Admin_Logs, Settings, Block_Master, and Dashboard_Data.',
            'Deploy → New deployment → Web app (Execute as: Me, Access: Anyone), then paste the /exec URL below or set VITE_GAS_WEB_APP_URL.',
          ],
        },
        {
          icon: Eye,
          title: '3. How to View Data Later',
          points: [
            'Via Portal: Open Admin Login and sign in to view KPI counts, search/filter across all 9 criteria, load private screenshots, update status/remarks, and inspect Admin Logs.',
            'Via Google Sheets: Open Patna_Teacher_Issue_Reporting_Database directly. Mobile numbers and UDISE codes are stored strictly as plain text.',
          ],
        },
        {
          icon: Lock,
          title: '4. How to Log In',
          points: [
            'Local Sandbox Mode: Open Admin Login the first time to claim your own username and 8+ character password locally.',
            'Live Apps Script Mode: Configure ADMIN_USERNAME and ADMIN_ACCESS_HASH (SHA-256 hex digest of your password) inside Script Properties. Optional ADMIN_EMAIL_ALLOWLIST emails are also supported.',
          ],
        },
        {
          icon: PencilLine,
          title: '5. How to Make Live Changes to the Form',
          points: [
            'Edit src/components/ReportingForm.tsx or src/types/portal.ts and push to GitHub — Cloudflare Pages / GitHub Pages rebuilds and updates the live portal automatically.',
            'For backend rule changes in backend/*.gs, use Apps Script → Deploy → Manage deployments → Edit → New version so your existing /exec URL stays unchanged.',
          ],
        },
        {
          icon: Download,
          title: '6. How to Download Data',
          points: [
            'From Admin Portal: Apply any block/date/status/type filters and click Export CSV for an Excel-ready UTF-8 file with formula-injection protection.',
            'From Google Sheets: Open the sheet → File → Download → Microsoft Excel (.xlsx) or CSV.',
          ],
        },
      ];

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div>
        <p className="text-xs font-semibold text-[#9E4F0A] tracking-wide">
          {isHi
            ? 'Google Sheets · Google Drive · Apps Script'
            : 'Google Sheets · Drive · Apps Script'}
        </p>
        <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-[#0F2A4A]">
          {isHi
            ? 'संपूर्ण गाइड: डेटा स्टोरेज, लिंकिंग, लॉगिन व डाउनलोड'
            : 'Complete Guide: Data Storage, Linking, Login & Export'}
        </h1>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-2xl">
          {isHi
            ? 'यह पोर्टल Google Sheets को मुख्य डेटाबेस और निजी Google Drive को स्क्रीनशॉट स्टोरेज के रूप में उपयोग करता है। नीचे दिया गया फॉर्म आपको सीधे आपके लाइव Apps Script Web App से जोड़ता है।'
            : 'This portal uses Google Sheets as its primary database and private Google Drive folders for screenshot storage via Google Apps Script.'}
        </p>
      </div>

      {/* Live Endpoint Connector */}
      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 sm:p-7 space-y-5"
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-bold text-[#0F2A4A] flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#163A66]" aria-hidden="true" />
              {isHi ? 'Apps Script Web App जोड़ें' : 'Connect Apps Script Web App'}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {isHi ? 'वर्तमान मोड:' : 'Current mode:'}{' '}
              <strong className="text-slate-900">
                {current.mode === 'gas'
                  ? isHi
                    ? 'लाइव Google Apps Script Web App'
                    : 'Live Google Apps Script Web App'
                  : isHi
                    ? 'स्थानीय ब्राउज़र सैंडबॉक्स (कोई बाहरी डेटाबेस नहीं जुड़ा)'
                    : 'Local Browser Sandbox (no external calls)'}
              </strong>
            </p>
          </div>
        </div>

        {feedback && (
          <div
            role={feedback.type === 'err' ? 'alert' : 'status'}
            className={`flex items-start gap-2 rounded-lg p-3 text-xs ${
              feedback.type === 'ok'
                ? 'bg-[#EEF7F2] text-[#145C36] border border-emerald-200'
                : 'bg-red-50 text-red-800 border border-red-200'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label htmlFor="gas-url" className="block text-sm font-semibold text-slate-900 mb-1.5">
              {isHi
                ? 'Apps Script Web App URL (सार्वजनिक /exec लिंक)'
                : 'Apps Script Web App URL (Public Endpoint)'}
            </label>
            <input
              id="gas-url"
              type="url"
              placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              value={gasUrl}
              onChange={(e) => setGasUrl(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono text-slate-900 min-h-[44px] focus:border-[#0F2A4A] focus:outline-none focus:ring-2 focus:ring-[#163A66]/25"
            />
            <p className="mt-1 text-xs text-slate-500">
              {isHi ? (
                <>
                  स्थायी डिप्लॉयमेंट के लिए इसे अपने बिल्ड एनवायरनमेंट में{' '}
                  <code className="font-mono">VITE_GAS_WEB_APP_URL</code> के रूप में सेट करें।
                </>
              ) : (
                <>
                  For permanent deployments, configure{' '}
                  <code className="font-mono">VITE_GAS_WEB_APP_URL</code> in your build environment.
                </>
              )}
            </p>
          </div>

          <div>
            <label
              htmlFor="turnstile-site-key"
              className="block text-sm font-semibold text-slate-900 mb-1.5"
            >
              {isHi
                ? 'Cloudflare Turnstile Site Key (वैकल्पिक)'
                : 'Cloudflare Turnstile Site Key (Optional for Testing)'}
            </label>
            <input
              id="turnstile-site-key"
              type="text"
              placeholder="0x4AAAAAAA..."
              value={turnstileKey}
              onChange={(e) => setTurnstileKey(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono text-slate-900 min-h-[44px] focus:border-[#0F2A4A] focus:outline-none focus:ring-2 focus:ring-[#163A66]/25"
            />
            <p className="mt-1 text-xs text-slate-500">
              {isHi
                ? 'यहाँ केवल सार्वजनिक Site Key डालें। Secret Key हमेशा Google Apps Script Properties में ही रखें।'
                : 'Only the public Site Key belongs here. Keep the Turnstile Secret Key strictly inside Google Apps Script Properties.'}
            </p>
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 min-h-[42px]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            {isHi ? 'डिफ़ॉल्ट रीसेट करें' : 'Reset Default'}
          </button>
          <button
            type="submit"
            className="inline-flex items-center justify-center px-6 py-2.5 text-sm font-semibold text-white bg-[#0F2A4A] rounded-md hover:bg-[#163A66] min-h-[42px]"
          >
            {isHi ? 'कनेक्शन लागू करें' : 'Apply Connection'}
          </button>
        </div>
      </form>

      {/* Architecture Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <Database className="w-5 h-5 text-[#0F2A4A]" aria-hidden="true" />
          <h3 className="mt-3 text-sm font-bold text-[#0F2A4A]">
            {isHi ? '5 Google Sheets टैब' : '5 Sheets Database'}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            {isHi
              ? 'Teacher_Reports, Admin_Logs, Settings, Block_Master (23 प्रखंड) व Dashboard_Data स्वतः तैयार होते हैं।'
              : 'Teacher_Reports, Admin_Logs, Settings, Block_Master (23 Patna blocks), and Dashboard_Data auto-initialize.'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <FolderLock className="w-5 h-5 text-[#145C36]" aria-hidden="true" />
          <h3 className="mt-3 text-sm font-bold text-[#0F2A4A]">
            {isHi ? 'निजी Drive स्टोरेज' : 'Private Drive Storage'}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            {isHi
              ? 'स्क्रीनशॉट बिना किसी सार्वजनिक लिंक के Teacher_Reporting_Portal/Screenshots/YYYY/MM में सुरक्षित होते हैं।'
              : 'Screenshots upload to Teacher_Reporting_Portal/Screenshots/YYYY/MM/ using UUID filenames with public sharing disabled.'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <Shield className="w-5 h-5 text-[#9E4F0A]" aria-hidden="true" />
          <h3 className="mt-3 text-sm font-bold text-[#0F2A4A]">
            {isHi ? 'बैकएंड सुरक्षा नियम' : 'Server-Side Safeguards'}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            {isHi
              ? 'LockService से यूनिक PTN-YYYY-000001 नंबर, Turnstile जाँच, रेट लिमिटिंग और फ़ॉर्मूला-इंजेक्शन सुरक्षा।'
              : 'LockService atomic sequence numbers (PTN-YYYY-000001), Turnstile checks, rate limits, and formula escaping.'}
          </p>
        </div>
      </div>

      {/* Step-by-step Operational Guide */}
      <div className="space-y-4">
        <h2 className="text-xl font-bold text-[#0F2A4A]">
          {isHi
            ? 'कदम-दर-कदम उपयोग व संचालन गाइड'
            : 'Step-by-Step Operations & Setup Guide'}
        </h2>
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
          {guideSections.map((section) => {
            const Icon = section.icon;
            return (
              <section key={section.title} className="p-5 sm:p-6">
                <h3 className="text-sm sm:text-[15px] font-bold text-[#0F2A4A] flex items-center gap-2.5">
                  <Icon className="w-4 h-4 text-[#163A66] shrink-0" aria-hidden="true" />
                  <span>{section.title}</span>
                </h3>
                <ul className="mt-3 space-y-2 text-xs sm:text-sm leading-relaxed text-slate-700 list-disc pl-5">
                  {section.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
