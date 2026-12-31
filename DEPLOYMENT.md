# Deployment Guide (12 Steps)

Follow these exact steps to deploy the **Patna District Teacher & Staff Issue Reporting Portal** using Google Sheets, Google Drive, Google Apps Script, Cloudflare Turnstile, and GitHub Pages or Cloudflare Pages.

---

## 1. Create the Google Spreadsheet

1. Sign in to the designated Education Department / administrator Google account.
2. Open Google Sheets and create a blank spreadsheet.
3. Rename it to:
   `Patna_Teacher_Issue_Reporting_Database`
4. Keep sharing set to **Restricted** (never set to "Anyone with the link").
5. Copy the **Spreadsheet ID** from the URL:
   `https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit`

## 2. Create the Google Drive Root Folder

1. Open Google Drive under the same administrator account.
2. Create a new folder named:
   `Teacher_Reporting_Portal`
3. Keep sharing set to **Restricted** (private).
4. Copy the **Folder ID** from the URL:
   `https://drive.google.com/drive/folders/<DRIVE_ROOT_FOLDER_ID>`

The backend automatically creates `Screenshots/YYYY/MM`, `Reports_Backup`, and `Exported_Reports` inside this folder.

## 3. Create the Apps Script Project

1. Open [script.google.com](https://script.google.com/) and click **New Project**.
2. Rename the project to `Patna_Teacher_Portal_Backend`.
3. Enable **Show "appsscript.json" manifest file in editor** under **Project Settings**.
4. Create and paste each file from this repository's `backend/` directory:
   - `appsscript.json`
   - `Code.gs`
   - `Database.gs`
   - `Validation.gs`
   - `Storage.gs`
   - `Security.gs`
   - `Admin.gs`
5. Save the project.

## 4. Configure Script Properties

Do **not** hardcode secrets in `.gs` files or GitHub. Open **Project Settings → Script Properties** and add:

| Property Key | Value |
| --- | --- |
| `SPREADSHEET_ID` | ID from Step 1 |
| `DRIVE_ROOT_FOLDER_ID` | ID from Step 2 |
| `TURNSTILE_SECRET_KEY` | Secret key from Cloudflare Turnstile (Step 6) |
| `ADMIN_USERNAME` | Administrator username (e.g., `Ashish1`) |
| `ADMIN_EMAIL_ALLOWLIST` | Optional comma-separated lowercase admin emails |
| `ADMIN_ACCESS_HASH` | Lowercase SHA-256 hex digest of your chosen strong admin password |
| `ADMIN_SESSION_SECRET` | Random 64-character hex string used to key server-side sessions |
| `RATE_LIMIT_MAX_PER_HOUR` | Optional (default `10`) |
| `DUPLICATE_WINDOW_MINUTES` | Optional (default `30`) |

### Generating `ADMIN_ACCESS_HASH` and `ADMIN_SESSION_SECRET` locally

```bash
# Generate SHA-256 hex hash of your admin passphrase (replace with your passphrase)
node -e "console.log(require('crypto').createHash('sha256').update('YOUR_STRONG_PASSPHRASE').digest('hex'))"

# Generate random 64-char hex session secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 5. Initialise the Database & Deploy the Apps Script Web App

1. In the Apps Script editor, select `initialiseDatabase` from the function dropdown and click **Run**.
2. Review and approve Google Sheets, Drive, and External Request permissions.
3. Confirm all 5 worksheets now exist in `Patna_Teacher_Issue_Reporting_Database`:
   - `Teacher_Reports` (16 headers, columns D & J formatted as plain TEXT)
   - `Admin_Logs`
   - `Settings`
   - `Block_Master` (23 official Patna district blocks)
   - `Dashboard_Data`
4. Click **Deploy → New deployment**:
   - Type: **Web app**
   - Description: `v1.0 Production`
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Copy the resulting Web App URL ending in `/exec`.

## 6. Configure Cloudflare Turnstile

1. Log in to the Cloudflare Dashboard → **Turnstile → Add Site**.
2. Enter your production frontend domain (e.g., `your-org.github.io` or `your-portal.pages.dev`).
3. Choose widget mode **Managed**.
4. Copy:
   - **Site Key** → safe for frontend env (`VITE_TURNSTILE_SITE_KEY`)
   - **Secret Key** → store ONLY in Apps Script Property `TURNSTILE_SECRET_KEY`

## 7. Connect Frontend to Apps Script

Create a `.env.production` file locally (gitignored) or configure build environment variables in GitHub Actions / Cloudflare Pages:

```env
VITE_GAS_WEB_APP_URL="https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec"
VITE_TURNSTILE_SITE_KEY="0x4AAAAAAA..."
```

For quick testing without rebuilding, open the portal's **Deployment** tab and enter both values in runtime memory.

## 8. Create the GitHub Repository

1. Initialize and push the repository:
   ```bash
   git init
   git add .
   git commit -m "Initial Patna district teacher reporting portal"
   git branch -M main
   git remote add origin https://github.com/<your-org>/patna-teacher-reporting-portal.git
   git push -u origin main
   ```
2. Double-check `.gitignore` excludes `.env`, `.env.local`, and `.env.production`. Never commit `TURNSTILE_SECRET_KEY` or `ADMIN_ACCESS_HASH`.

## 9. Deploy the Frontend

### Option A: Cloudflare Pages (Recommended)
1. In Cloudflare Dashboard → **Workers & Pages → Create → Connect to Git**.
2. Select your repository.
3. Build settings:
   - Build command: `npm run build`
   - Build output directory: `dist`
4. Add environment variables `VITE_GAS_WEB_APP_URL` and `VITE_TURNSTILE_SITE_KEY`.
5. Click **Save and Deploy**.

### Option B: GitHub Pages
1. Build with `VITE_GAS_WEB_APP_URL` and `VITE_TURNSTILE_SITE_KEY` configured as GitHub Repository Variables (Settings → Secrets and variables → Actions).
2. Publish the compiled `dist/` directory using GitHub Actions `actions/deploy-pages`.

## 10. Configure Administrator Access

1. Verify every administrator's email is listed in lowercase in `ADMIN_EMAIL_ALLOWLIST`.
2. Share the Google Spreadsheet `Patna_Teacher_Issue_Reporting_Database` and Drive folder `Teacher_Reporting_Portal` strictly with authorized officers (Viewer or Editor as appropriate).
3. Rotate `ADMIN_ACCESS_HASH` and `ADMIN_SESSION_SECRET` periodically; update Script Properties and redeploy if needed.
4. Keep session tokens ephemeral — the frontend keeps them solely in React memory and clears them on sign-out or tab refresh.

## 11. Test Submission & Screenshot Upload

1. Open the deployed portal URL.
2. Confirm the Eligibility Modal displays and test both **NO** (exit screen) and **OK** (form).
3. Submit a test report with a valid PNG/JPG/WEBP screenshot (< 5 MB) and Turnstile check.
4. Confirm:
   - Reference number `PTN-YYYY-000001` displays with Copy button.
   - Row appears in `Teacher_Reports` with Mobile and UDISE preserved as plain text.
   - Screenshot appears inside `Teacher_Reporting_Portal/Screenshots/YYYY/MM/<uuid>.<ext>` with sharing set to **Restricted**.
5. Sign in to **Admin Portal**, load the screenshot, update status to `Under Review`, add remarks, export CSV, and verify every action appears in `Admin_Logs`.

## 12. Set Up Backup Procedures

1. Create a time-driven Apps Script trigger (monthly or weekly) that calls a backup routine copying `Patna_Teacher_Issue_Reporting_Database` into `Teacher_Reporting_Portal/Reports_Backup/` with a date-stamped filename.
2. Restrict access to `Reports_Backup` and `Exported_Reports` to super-administrators only.
3. Periodically export filtered CSV archives from the Admin Dashboard and verify restores on a staging spreadsheet.
