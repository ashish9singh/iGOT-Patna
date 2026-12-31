# Testing & Security Verification Guide

Use this checklist to validate all 8 development phases across both **Local Sandbox Mode** and a live **Google Apps Script + Sheets + Drive** deployment.

## Phase 1: Frontend & Welcome Modal

- [ ] Initial load displays exact eligibility message: *"This reporting form is for teaching/non-teaching staffs of Patna district and for education department only."*
- [ ] Clicking **NO** hides the form and displays the thank-you/exit screen.
- [ ] Clicking **OK** dismisses the modal and reveals the 3-section reporting form.
- [ ] Layout adapts cleanly on mobile (375px), tablet (768px), and desktop (1440px) with no horizontal overflow.

## Phase 2: Complete Form & Validation

- [ ] Name trims spaces and enforces max 100 characters.
- [ ] Mobile rejects fewer than 10 digits or numbers starting with 0–5.
- [ ] Email validates format and converts to lowercase.
- [ ] Gender and Category reject empty selection.
- [ ] Selecting `Other` under Teacher Type reveals and requires the custom specification input.
- [ ] UDISE rejects values not matching `^1028[0-9]{7}$`.
- [ ] School Name and Block convert to Proper Case while preserving abbreviations (e.g., `ums rampur` → `UMS Rampur`, `kgbv danapur` → `KGBV Danapur`).
- [ ] All 23 official Patna blocks appear in the Block selector suggestions.
- [ ] Invalid submissions retain all entered field data and scroll to the first error.

## Phase 3: Google Sheets Database Initialisation

- [ ] Running `initialiseDatabase()` creates all 5 worksheets: `Teacher_Reports`, `Admin_Logs`, `Settings`, `Block_Master`, `Dashboard_Data`.
- [ ] All 16 required column headers exist on `Teacher_Reports`.
- [ ] Mobile numbers and UDISE codes are stored strictly as plain TEXT (`@` format with leading apostrophe).
- [ ] `Block_Master` contains all 23 official Patna district blocks.

## Phase 4: Screenshot Upload & Private Drive Storage

- [ ] Drag-and-drop and click-to-browse both work.
- [ ] Valid PNG, JPG, JPEG, and WEBP files under 5 MB preview cleanly.
- [ ] Replace and Remove buttons work and release preview object URLs.
- [ ] Files larger than 5 MB are rejected.
- [ ] Renamed non-image files (e.g., a `.txt`, `.svg`, or `.html` renamed to `.png`) are rejected by binary magic-byte inspection.
- [ ] Privacy warning asking users not to upload passwords, OTPs, or unrelated personal info is visible.
- [ ] Live Apps Script uploads save inside `Teacher_Reporting_Portal/Screenshots/YYYY/MM/<uuid>.<ext>` with sharing set to **PRIVATE**.

## Phase 5: Apps Script API & Secure Submission

- [ ] `doGet()` returns a minimal health payload with no database data.
- [ ] `doPost()` rejects empty bodies, malformed JSON, and oversized payloads (> 8 MB).
- [ ] Backend re-validates every field independently of the frontend.
- [ ] Turnstile token is verified server-side against Cloudflare's `siteverify` endpoint.
- [ ] Formula injection test: submitting `=HYPERLINK("http://example.com","click")` in School Name or Name stores safely as literal text prefixed with `'`.
- [ ] Submit button disables during processing to prevent double submission.

## Phase 6: Reference Number Generation

- [ ] Sequential reference numbers follow `PTN-YYYY-000001` format.
- [ ] `LockService.getScriptLock()` prevents duplicate IDs under concurrent requests.
- [ ] Duplicate submission (same Mobile + UDISE + Teacher Type within 30 minutes) is rejected cleanly.
- [ ] Success screen displays exact messages, reference number, Copy button, and Close button resetting to thank-you view.

## Phase 7: Admin Dashboard

- [ ] Unauthenticated requests to `getDashboardStatistics`, `searchReports`, `getSecureScreenshot`, `updateReportStatus`, and `exportReports` fail with `UNAUTHORIZED`.
- [ ] Statistics row displays accurate counts for Total Reports, Pending, Under Review, Resolved, and Rejected.
- [ ] Search works for Reference No., Teacher Name, Mobile Number, and UDISE Code.
- [ ] Filters work independently and together for Block, Teacher Type, Category, Submission Date, and Status.
- [ ] Report detail modal shows all 16 attributes and loads private screenshot only on authenticated request.
- [ ] Status updates and internal remarks persist and refresh dashboard stats immediately.
- [ ] Exported CSV opens cleanly in Microsoft Excel with Unicode support, preserved Mobile/UDISE digits, and formula escaping.
- [ ] Login, logout, screenshot view, status update, and CSV export actions appear in `Admin_Logs`.

## Phase 8: Security Verification Summary

- [ ] No secrets (`TURNSTILE_SECRET_KEY`, `ADMIN_ACCESS_HASH`, `ADMIN_SESSION_SECRET`) exist anywhere in frontend code or `.env.example`.
- [ ] Admin session token resides strictly in React memory (not `localStorage` or `sessionStorage`).
- [ ] No `dangerouslySetInnerHTML`, `innerHTML`, or unsafe URL sinks are used.
- [ ] No public Drive sharing links are generated or returned to clients.
- [ ] Brute-force admin login throttle locks out repeated failed attempts.
- [ ] All user-submitted text is sanitized and formula-escaped on write and on CSV export.
