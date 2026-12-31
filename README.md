# Patna District Teacher & Staff Issue Reporting Portal

A mobile-responsive, government-portal-inspired issue reporting web application and administrator dashboard for teaching and non-teaching staff of Patna district under the Education Department, Bihar.

## Architecture

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS (deployable to GitHub Pages or Cloudflare Pages)
- **Backend API:** Google Apps Script Web App (`backend/*.gs`)
- **Primary Database:** Google Sheets (`Patna_Teacher_Issue_Reporting_Database`)
- **Screenshot Storage:** Private Google Drive folder hierarchy (`Teacher_Reporting_Portal/Screenshots/YYYY/MM/`)
- **Bot Protection & Security:** Cloudflare Turnstile, server-side validation, magic-byte file signature checks, `LockService` atomic sequence generation (`PTN-YYYY-000001`), formula-injection escaping, hourly rate limiting, duplicate submission detection, and audited admin sessions.

No third-party SQL or NoSQL databases (Firebase, Supabase, MySQL, etc.) are used.

## Project Structure

```text
├── index.html                  # HTML entry point & fonts
├── src/
│   ├── App.tsx                 # Route & eligibility flow controller
│   ├── index.css               # Tailwind v4 design tokens & civic palette
│   ├── components/
│   │   ├── PortalHeader.tsx
│   │   ├── WelcomeModal.tsx
│   │   ├── ReportingForm.tsx
│   │   ├── ScreenshotUploader.tsx
│   │   ├── TurnstileWidget.tsx
│   │   ├── SuccessScreen.tsx
│   │   ├── ThankYouView.tsx
│   │   ├── AdminAuthGate.tsx
│   │   ├── AdminDashboard.tsx
│   │   ├── ReportDetailModal.tsx
│   │   └── DeploymentView.tsx
│   ├── types/portal.ts         # Shared domain types & official Patna 23-block list
│   └── utils/
│       ├── api.ts              # Live Apps Script client + sandbox fallback switch
│       ├── localSandbox.ts     # Browser-local testing store (IndexedDB + localStorage)
│       ├── validation.ts       # Field regex & binary magic-byte image checks
│       ├── formatting.ts       # Proper Case formatting & formula-injection escaping
│       └── exportCsv.ts        # Excel-compatible UTF-8 BOM CSV export
├── backend/
│   ├── Code.gs                 # doGet(), doPost(), atomic submission pipeline
│   ├── Database.gs             # initialiseDatabase(), sheets, LockService ref generator
│   ├── Validation.gs           # Server-side validation & magic-byte checks
│   ├── Storage.gs              # Private Drive uploads & controlled screenshot access
│   ├── Security.gs             # Turnstile, rate limits, admin session verification
│   ├── Admin.gs                # Dashboard stats, search, status updates, exports, logs
│   └── appsscript.json         # Apps Script V8 manifest & OAuth scopes
├── .env.example                # Public frontend env vars & Script Properties reference
├── DEPLOYMENT.md               # Complete 12-step deployment guide
└── TESTING.md                  # Verification & security checklist
```

## Quick Start (Local Development)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Run the app in preview sandbox mode (no Google backend required yet):
   ```bash
   npm run dev
   ```
   - Submissions are stored locally in browser storage + IndexedDB with full magic-byte verification, `PTN-YYYY-000001` reference generation, duplicate prevention, rate limiting, and audit logs.
   - To connect your live Google Apps Script backend, set `VITE_GAS_WEB_APP_URL` and `VITE_TURNSTILE_SITE_KEY` in `.env` (or paste them temporarily inside the in-app **Deployment** tab).
3. Build for production:
   ```bash
   npm run build
   ```

## Documentation

- See [DEPLOYMENT.md](./DEPLOYMENT.md) for step-by-step setup of Google Sheets, Google Drive, Apps Script, Cloudflare Turnstile, GitHub Pages / Cloudflare Pages, admin allowlists, and backups.
- See [TESTING.md](./TESTING.md) for functional and security verification test cases.
