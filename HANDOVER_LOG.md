# Handover log

## 2026-12-12
- `npm test`: PASS, all 7 groups.
- Drive check: no existing "Toastmasters" / "Feedback Hub" files (search returned empty).
- Google connectors: Drive, Sheets, Docs, Gmail connected; no Apps Script connector exists, so deploy uses `@google/clasp`.
- Hosting decision (owner, TM002): GitHub Pages, public repo `Micho77/toastmasters-feedback-hub`.
  - `main` = whole project; `gh-pages` = `git subtree split --prefix pwa` (no Actions used).
  - Live: https://micho77.github.io/toastmasters-feedback-hub/ (HTTP 200). `config.js` still has the placeholder apiUrl.
  - Republish after a pwa change: commit on `main`, then `git push origin $(git subtree split --prefix pwa):gh-pages`.
- Waiting on owner: TM001 (enable Apps Script API + `npx @google/clasp login`), TM003 (kit onboarding).
- Backend (TM001 done by owner): `clasp create` made Sheet https://docs.google.com/spreadsheets/d/17AFE3IJQm-FzSHMpBp5IdVVJKQDOTMgQm6039g_20Jg and its script.
  - Gotcha: `clasp create` overwrote `apps-script/appsscript.json` with Google's default; restored from git before `clasp push`.
  - Deployed @1 "MVP v1.1.1"; exec URL set in `pwa/config.js`. Ping returns a Google sign-in page until the owner runs Feedback Hub > Setup / Verify Tabs once (OAuth grant).
