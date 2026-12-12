# Toastmasters Feedback Hub (v1.2.0)

Free, offline-first, bilingual (English / Dutch) anonymous feedback PWA backed by a private Google Sheet and Google Apps Script.

## Architecture (Zero Recurring Cost)
- **Member PWA (`pwa/`)**: Static HTML/CSS/JS + Service Worker (3s navigation timeout fallback for flaky venue Wi-Fi) + IndexedDB (`submissions`, `configs`, `meta`). Hosted free on GitHub Pages or Cloudflare Pages.
- **Database & Committee Admin (`apps-script/`)**: Private Google Sheet shared only with authorised committee members as Editors, plus a container-bound **Feedback Hub → Open Admin Panel** sidebar (with optional `Committee Emails` allowlist in `Settings`). The same admin page also runs on a phone through a second, sign-in-only deployment (see *Committee phone page* below).
- **Sync & Security**:
  - Public endpoint uses standard JSON CORS (`GET` + `POST text/plain;charset=utf-8` with `credentials: "omit"`), batched uploads, `LockService` write locking, client UUID deduplication, automatic Sheet row-capacity expansion past 1,000 rows, Plain Text (`@`) ID formatting, and spreadsheet formula-injection neutralization.
  - Public `?action=config` never exposes recipient email addresses.
  - QR codes are generated locally inside the committee sidebar (meeting keys are never sent to third-party QR sites).

## Committee Operating Guide (English)
### Before the meeting (2 minutes)
1. Open the private **Toastmasters Feedback Hub** Google Sheet → **Feedback Hub → Open Admin Panel**.
2. Expand **+ New meeting**, verify the Meeting ID (defaults to today's date), date, and title. Leave *Copy people from the current meeting* ticked to reuse roles, or add speakers/evaluators under **+ Add person**.
3. Download the generated QR code (**PNG** or **SVG**) and show it on screen or print it for the room.
4. Remind members to scan the QR code **while online** at the start of the evening so their phone caches the app and speaker list.

### After the meeting (2 minutes)
1. Once members have synced, click **Close collection** in the Admin Panel.
2. Click **Preview** on any recipient to check formatting.
3. Click **Send all unsent** to email each recipient their private report (sent via the signed-in committee member's Google account with sender name *Toastmasters Feedback*). Check the status badges and **Delivery Log** tab; if any email fails, click **Retry failed** (already-sent recipients are skipped automatically).

## Handleiding voor het bestuur (Nederlands)
### Voor de vergadering (2 minuten)
1. Open het besloten Google-rekenblad **Toastmasters Feedback Hub** → **Feedback Hub → Open Admin Panel**.
2. Klik op **+ Nieuwe vergadering**, controleer Vergader-ID, datum en titel, en voeg sprekers/evaluators toe via **+ Persoon toevoegen**.
3. Download de QR-code (**PNG** of **SVG**) en toon deze in de zaal.
4. Vraag leden de QR-code **met internet** te openen aan het begin van de avond; daarna werkt inzenden ook offline.

### Na de vergadering (2 minuten)
1. Klik op **Close collection** zodra alle inzendingen zijn gesynchroniseerd.
2. Controleer eventueel een rapport via **Preview** en klik op **Send all unsent**.
3. Controleer de status en het tabblad **Delivery Log**; mislukte e-mails kunnen veilig opnieuw worden verstuurd met **Retry failed** zonder dubbele e-mails.

## Committee phone page (English)
The admin page also works on your phone. It shows the same things as the sidebar, in English or Dutch (switch **EN / NL** at the top; your phone remembers the choice).
1. Open **the admin link the committee received** on your phone and sign in with the Google account that has edit access to the Feedback Hub Sheet. Other accounts see "Access denied".
2. **Members**: add each club member once (name + email). Tap a name to fix a typo; **Deactivate** hides someone from new meetings without touching old reports. Changing a name or email also updates that person in meetings whose report has not been sent yet; sent reports never change.
3. **+ Add person**: search a member, choose the role, tap **Add to meeting**. Use **↑ / ↓** to set the order members see in the feedback form.
4. **Remove** takes someone off this meeting only; feedback already given stays saved.
5. After the meeting: **Close collection**, then **Preview** and **Send** per person, or **Send all unsent** and **Retry failed**. The yellow banner shows when Dry Run or Test Email Override is on.

## Beheerpagina op je telefoon (Nederlands)
De beheerpagina werkt ook op je telefoon, met dezelfde functies als de zijbalk, in het Engels of Nederlands (kies **EN / NL** bovenaan; je telefoon onthoudt de keuze).
1. Open **de beheerlink die het bestuur heeft gekregen** op je telefoon en meld je aan met het Google-account dat het Feedback Hub-rekenblad mag bewerken. Andere accounts zien "Access denied".
2. **Leden**: voeg elk clublid één keer toe (naam + e-mail). Tik op een naam om een typfout te herstellen; **Deactiveren** verbergt iemand voor nieuwe vergaderingen zonder oude rapporten te wijzigen. Een nieuwe naam of e-mail geldt ook in vergaderingen waarvan het rapport nog niet is verstuurd; verstuurde rapporten veranderen nooit.
3. **+ Persoon toevoegen**: zoek een lid, kies de rol en tik op **Aan vergadering toevoegen**. Met **↑ / ↓** bepaal je de volgorde in het feedbackformulier.
4. **Verwijderen** haalt iemand alleen uit deze vergadering; al gegeven feedback blijft bewaard.
5. Na de vergadering: **Inzamelen sluiten**, daarna **Voorbeeld** en **Versturen** per persoon, of **Alle onverzonden versturen** en **Mislukte opnieuw versturen**. De gele balk laat zien wanneer Proefrun of het test-e-mailadres aan staat.

## Privacy, Retention & Quotas
- The form collects no submitter login, name, email address, or phone number, and requests are sent without browser cookies (`credentials: "omit"`).
- Standard web hosting (GitHub/Cloudflare Pages) and Google infrastructure logs may briefly process network metadata, and writing style or specific comments can indirectly identify an author.
- Committee members with Sheet access can view raw submissions; individual recipients receive only their own report.
- Run **Feedback Hub → Purge Old Responses…** periodically (default: 365 days in `Settings`) to remove old feedback rows.
- Personal Gmail accounts typically allow **100 MailApp recipients/day** (displayed live in the Admin Panel via `MailApp.getRemainingDailyQuota()`).
