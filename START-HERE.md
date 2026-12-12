# START HERE — Toastmasters Feedback Hub (MVP v1.1.1)

> **Important scope rule:** Do **not** modify any existing global or repo-level `CLAUDE.md` or `AGENTS.md` files in the user's environment. Work strictly inside this `toastmasters-feedback-hub/` directory and the user's connected Google resources created for this project.

## 1. Project Context & Non-Negotiables
This is a zero-cost, offline-first, bilingual (**English + Dutch**), anonymous feedback PWA for a Toastmasters club (~30 meetings/year, 5–6 speakers/evaluators per meeting, up to ~40 feedback submitters per evening).

- **Architecture, backend (`apps-script/`), PWA (`pwa/`), and 7-group automated test suite (`tests/run-tests.mjs`) are already built and double-audited.** Do **not** rewrite or overengineer.
- **Zero recurring cost:** Google Sheets + Google Apps Script (`MailApp`) + static HTTPS PWA (GitHub Pages or Cloudflare Pages) + IndexedDB. No paid plans, SaaS, or external QR APIs.
- **Privacy & anonymity:** Never collect submitter name, email, phone, or login. Public `?action=config` must never expose recipient emails. Do not claim cryptographic untraceability (hosting/Google logs may briefly process network metadata).
- **Google safety rules:**
  - A Drive check on 2026-12-12 confirmed **no existing Toastmasters Feedback Hub Sheet or Apps Script project** existed in the user's Drive. Still verify before creating resources so duplicates are avoided.
  - Never delete or modify unrelated Google Drive files or Apps Script projects.
  - Never publish the private committee Google Sheet publicly.
  - Never send emails to real club members during testing without explicit user approval (always use `Test Email Override` or `Dry Run` during testing).

## 2. Repository Layout
- `apps-script/Code.gs` — Apps Script backend (`doGet`/`doPost` JSON CORS with `LockService`, batch sync, UUID deduplication, Plain Text `@` formatting, >1,000-row auto-expansion, formula neutralization, committee admin RPCs, `MailApp` quota pre-check, `Dry Run` / `Test Email Override`, `SENDING` → `SENT`/`ERROR` state machine, retention purge).
- `apps-script/AdminSidebar.html` — Google Sheets committee admin sidebar (create/clone meetings, open/close collection, add recipients, local zero-CDN ISO/IEC 18004 QR SVG/PNG generator, response counts, HTML report preview, single/bulk/retry-failed send, settings).
- `apps-script/appsscript.json` — V8 manifest (`USER_DEPLOYING`, `ANYONE_ANONYMOUS`, minimal OAuth scopes).
- `pwa/` — Static offline-first member PWA (`index.html`, `app.js`, `sw.js`, `styles.css`, `config.js`, `manifest.webmanifest`, `icon.svg`, `icon-192.png`, `icon-512.png`).
- `tests/run-tests.mjs` — Zero-dependency Node.js test suite (7 test groups).
- `README.md` — Bilingual (EN/NL) club & committee operating guide.

## 3. Step-by-Step Execution Plan

### Step 1 — Run Local Automated Tests (30 seconds)
```bash
npm test
```
All **7 test groups** must pass before touching Google Drive/Apps Script. Do not proceed if any test fails.

### Step 2 — Check Google Account & Deploy Apps Script Backend
1. Confirm no existing `Toastmasters Feedback Hub` spreadsheet or Apps Script project already exists in the user's personal Google Drive.
2. Prerequisite for `@google/clasp`: Google Apps Script API must be enabled at `https://script.google.com/home/usersettings`. (If blocked, prompt the user once to toggle it on.)
3. Authenticate and create/push the container-bound Sheet + Apps Script project:
   ```bash
   npx @google/clasp login
   cd apps-script
   npx @google/clasp create --type sheets --title "Toastmasters Feedback Hub"
   npx @google/clasp push --force
   ```
4. Open the created Google Sheet (`npx @google/clasp open` or via Drive) and run **Feedback Hub → Setup / Verify Tabs** once (grants OAuth scopes and creates/formats all 5 tabs: `Settings`, `Meetings`, `Recipients`, `Responses`, `Delivery Log`).
5. Deploy the Web App:
   ```bash
   npx @google/clasp deploy --description "MVP v1.1.1"
   ```
   Verify in Apps Script UI (**Deploy → Manage deployments**) that it is set to **Execute as: Me** and **Who has access: Anyone**, and copy the `/exec` URL.
6. Smoke-test the live endpoint:
   ```bash
   curl -L "<EXEC_URL>?action=ping"
   ```
   Expected response:
   `{"ok":true,"service":"toastmasters-feedback-hub","version":"1.1.1"}`

### Step 3 — Configure & Host the Static PWA (Free HTTPS)
1. Set `window.TM_CONFIG.apiUrl` in `pwa/config.js` to the deployed `<EXEC_URL>`.
2. Deploy the `pwa/` directory to free HTTPS static hosting (GitHub Pages or Cloudflare Pages via `npx wrangler pages deploy pwa`).
3. Open the Google Sheet → **Feedback Hub → Open Admin Panel** → **Settings & Safety Controls**:
   - Paste the hosted HTTPS PWA URL into **PWA Base URL**.
   - Set **Test Email Override** to the user's own personal email address for testing.
   - Click **Save settings**.

### Step 4 — Live End-to-End Verification (Safe Test Meeting)
1. In the Admin Panel, create one test meeting (e.g. `2026-12-test`) with 6 test recipients (placeholder emails).
2. Verify against the live `/exec` URL and hosted PWA (automated via curl/Node/Playwright):
   - `?action=config` returns all 6 recipients and **zero email addresses**.
   - 40 submissions across 6 recipients (including offline queue + reconnect batch sync + duplicate UUID replay) store cleanly in `Responses` with zero duplicates.
   - **Preview** renders clean EN/NL/Bilingual feedback per recipient with strict recipient isolation.
   - **Send all unsent** with `Test Email Override` active delivers test emails only to the user's test inbox (zero real club members emailed).
   - **Close collection** blocks subsequent submissions without discarding unsent text on the client.
   - Record all test results and decisions in a short `HANDOVER_LOG.md` inside this project folder.

### Step 5 — Handback to the User
Return concisely:
1. Hosted PWA URL, private Google Sheet URL, and test meeting QR link/PNG.
2. Live verification results (what passed, current `MailApp` daily quota, any open items).
3. The **5-minute physical device checklist** for the user to sign off on Android + iPhone:
   - Scan the test meeting QR code **while online** → confirm speaker list loads and switches EN ↔ NL.
   - Turn on **Airplane Mode** → submit 2 feedbacks for different speakers → confirm both appear as **Pending** and status shows **Offline**.
   - Disable **Airplane Mode** (or tap **Sync now**) → confirm both flip to **Synced** and appear once in the Sheet's `Responses` tab.
   - Optional: test **Add to Home Screen** and reopen offline.
4. Go-live reminder: clear **Test Email Override** in Settings, delete/close the test meeting, and share the private Google Sheet as **Editor** only with authorised committee members' personal Google accounts (optionally listing their emails in **Settings → Committee Emails**).
