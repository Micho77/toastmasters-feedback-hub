import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// ============================================================================
// Realistic In-Memory Google Apps Script Harness (simulates Sheets Date coercion & maxRows!)
// ============================================================================
function createGasEnv() {
  const sheets = new Map();
  let activeEmail = "admin1@club.org";
  let dailyQuota = 100;
  let forceFailEmail = "";
  const sentEmails = [];

  function maybeCoerce(val, fmt) {
    // Simulate Google Sheets auto-coercing ISO dates into Date objects unless cell is formatted "@".
    if (fmt !== "@" && typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
      return new Date(val + "T00:00:00.000Z");
    }
    return val;
  }

  class Range {
    constructor(sheet, r, c, nr, nc) {
      this.sheet = sheet; this.r = r; this.c = c; this.nr = nr; this.nc = nc;
    }
    setNumberFormat(fmt) {
      for (let i = 0; i < this.nr; i++) {
        for (let j = 0; j < this.nc; j++) {
          this.sheet.formats.set(`${this.r + i}:${this.c + j}`, fmt);
        }
      }
      return this;
    }
    getValues() {
      const out = [];
      for (let i = 0; i < this.nr; i++) {
        const row = this.sheet.data[this.r - 1 + i] || [];
        const slice = [];
        for (let j = 0; j < this.nc; j++) slice.push(row[this.c - 1 + j] ?? "");
        out.push(slice);
      }
      return out;
    }
    setValues(vals) {
      if (this.r + vals.length - 1 > this.sheet.maxRows) {
        throw new Error("Those rows are out of bounds.");
      }
      for (let i = 0; i < vals.length; i++) {
        const ri = this.r - 1 + i;
        while (this.sheet.data.length <= ri) this.sheet.data.push([]);
        for (let j = 0; j < vals[i].length; j++) {
          const fmt = this.sheet.formats.get(`${this.r + i}:${this.c + j}`) || this.sheet.colFormat(this.c + j);
          this.sheet.data[ri][this.c - 1 + j] = maybeCoerce(vals[i][j], fmt);
        }
      }
      return this;
    }
    setValue(v) { return this.setValues([[v]]); }
    setFontWeight() { return this; }
  }

  class Sheet {
    constructor(name) {
      this.name = name;
      this.data = [];
      this.formats = new Map();
      this.colFormats = new Map();
      this.maxRows = 1000;
    }
    colFormat(c) { return this.colFormats.get(c) || ""; }
    getLastRow() { return this.data.length; }
    getLastColumn() { return this.data.reduce((m, r) => Math.max(m, r.length), 0); }
    getMaxRows() { return this.maxRows; }
    insertRowsAfter(_after, count) { this.maxRows += count; }
    appendRow(row) {
      const rIdx = this.data.length + 1;
      if (rIdx > this.maxRows) this.maxRows = rIdx;
      this.data.push(row.map((v, j) => maybeCoerce(v, this.colFormat(j + 1))));
    }
    setFrozenRows() {}
    clearContents() { this.data = []; }
    getRange(r, c, nr = 1, nc = 1) {
      if (typeof r === "string") {
        // e.g. "A:K"
        const m = r.match(/^([A-Z]):([A-Z])$/);
        const c1 = m ? m[1].charCodeAt(0) - 64 : 1;
        const c2 = m ? m[2].charCodeAt(0) - 64 : 11;
        const self = this;
        return {
          setNumberFormat(fmt) {
            for (let col = c1; col <= c2; col++) self.colFormats.set(col, fmt);
            return this;
          }
        };
      }
      return new Range(this, r, c, nr, nc);
    }
    getDataRange() {
      return new Range(this, 1, 1, Math.max(1, this.data.length), Math.max(1, this.getLastColumn()));
    }
  }

  const ss = {
    getSheetByName: name => sheets.get(name) || null,
    insertSheet: name => { const s = new Sheet(name); sheets.set(name, s); return s; }
  };

  const sandbox = {
    console, Date, Math, JSON, Set, Map, RegExp, Error, Object, Array, String, Number, Boolean, parseInt, isNaN,
    SpreadsheetApp: {
      getActive: () => ss,
      flush: () => {},
      getUi: () => { throw new Error("No UI in test"); }
    },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    Session: {
      getActiveUser: () => ({ getEmail: () => activeEmail }),
      getEffectiveUser: () => ({ getEmail: () => activeEmail }),
      getScriptTimeZone: () => "Europe/Amsterdam"
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      computeDigest: (_algo, str) => Array.from(crypto.createHash("sha256").update(str).digest()),
      DigestAlgorithm: { SHA_256: "SHA_256" },
      formatDate: (d, _tz, fmt) => {
        const iso = d.toISOString().slice(0, 10);
        return fmt === "yyyy-MM-dd" ? iso : iso;
      }
    },
    ContentService: {
      MimeType: { JSON: "application/json" },
      createTextOutput: text => ({ _text: text, setMimeType() { return this; }, getContent() { return this._text; } })
    },
    MailApp: {
      getRemainingDailyQuota: () => dailyQuota,
      sendEmail: opts => {
        if (forceFailEmail && opts.to === forceFailEmail) throw new Error("Simulated SMTP bounce");
        dailyQuota--;
        sentEmails.push(opts);
      }
    }
  };

  const code = fs.readFileSync(path.join(ROOT, "apps-script/Code.gs"), "utf8");
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: "Code.gs" });

  return {
    ctx: sandbox, sheets, sentEmails,
    setAdmin: e => { activeEmail = e; },
    setQuota: q => { dailyQuota = q; },
    setForceFail: e => { forceFailEmail = e; }
  };
}

function assertGasSerializable(val, pathStr = "root") {
  assert.equal(val instanceof Date, false, `Date object found at ${pathStr} — breaks google.script.run!`);
  if (Array.isArray(val)) val.forEach((v, i) => assertGasSerializable(v, `${pathStr}[${i}]`));
  else if (val && typeof val === "object") {
    for (const [k, v] of Object.entries(val)) assertGasSerializable(v, `${pathStr}.${k}`);
  }
}

const parseOut = out => JSON.parse(out.getContent());

let passed = 0;
async function runTest(name, fn) {
  await fn();
  console.log("  PASS:", name);
  passed++;
}

console.log("Running Toastmasters Feedback Hub MVP audited test suite…\n");

await runTest("1. Setup, 2 admins, self-lockout guard, URL validation, google.script.run Date-ban & public config hides emails", () => {
  const env = createGasEnv();
  env.ctx.setupHub();
  assert.throws(() => env.ctx.saveSettingsAdmin({ "PWA Base URL": "javascript:alert(1)" }), /https:\/\//);
  assert.throws(() => env.ctx.saveSettingsAdmin({ "Committee Emails": "admin2@club.org" }), /locking yourself out/);

  env.ctx.saveSettingsAdmin({
    "PWA Base URL": "https://club.github.io/tm/",
    "Committee Emails": "admin1@club.org, admin2@club.org",
    "Email Language": "bilingual"
  });

  env.setAdmin("outsider@example.com");
  assert.throws(() => env.ctx.getAdminDashboard(), /Access denied/);

  env.setAdmin("admin2@club.org");
  const dash = env.ctx.createMeetingAdmin({ meetingId: "2027-01-14", date: "2027-01-14", title: "Winter Meeting" });
  assertGasSerializable(dash, "createMeetingAdmin");
  assert.equal(dash.selectedMeeting.id, "2027-01-14");
  assert.equal(dash.selectedMeeting.publicKey.length, 32);

  // Even if a committee member manually types a Date object in Meetings col A, lookup still resolves cleanly!
  env.sheets.get("Meetings").data[1][0] = new Date("2027-01-14T00:00:00.000Z");
  const dashAfterDate = env.ctx.getAdminDashboard("2027-01-14");
  assertGasSerializable(dashAfterDate, "getAdminDashboard(coerced Date)");
  assert.equal(dashAfterDate.selectedMeeting.id, "2027-01-14");

  // Stale Active meeting ID in Settings falls back safely to an existing meeting instead of null crash
  env.ctx.setSetting_("Active meeting ID", "deleted-meeting-999");
  const dashStale = env.ctx.getAdminDashboard();
  assert.equal(dashStale.selectedMeeting.id, "2027-01-14");

  for (let i = 1; i <= 6; i++) {
    env.ctx.addRecipientAdmin({
      meetingId: "2027-01-14",
      name: i === 1 ? "Renée van Dijk" : `Member ${i}`,
      email: `member${i}@example.org`,
      role: i <= 3 ? "Speaker" : i <= 5 ? "Evaluator" : "Meeting Role"
    });
  }

  const cfg = parseOut(env.ctx.doGet({
    parameter: { action: "config", meeting: "2027-01-14", key: dash.selectedMeeting.publicKey }
  }));
  assert.equal(cfg.ok, true);
  assert.equal(cfg.recipients.length, 6);
  assert.equal(cfg.recipients[0].id, "speaker-renee-van-dijk");
  for (const r of cfg.recipients) assert.equal("email" in r, false);
});

await runTest("2. 40 submissions across 6 recipients, duplicate replay, formula safety + clean bullet email, >1000 row expansion", () => {
  const env = createGasEnv();
  env.ctx.setupHub();
  const dash = env.ctx.createMeetingAdmin({ meetingId: "2027-01-14", date: "2027-01-14", title: "Club Night" });
  const key = dash.selectedMeeting.publicKey;
  for (let i = 1; i <= 6; i++) {
    env.ctx.addRecipientAdmin({ meetingId: "2027-01-14", name: `Speaker ${i}`, email: `s${i}@example.org`, role: "Speaker" });
  }
  const cfg = parseOut(env.ctx.doGet({ parameter: { action: "config", meeting: "2027-01-14", key } }));
  const rids = cfg.recipients.map(r => r.id);

  // Simulate sheet near default 1000-row cap to verify ensureRowCapacity_ expands cleanly.
  env.sheets.get("Responses").maxRows = 15;

  const allItems = [];
  for (let i = 0; i < 40; i++) {
    allItems.push({
      submissionId: `sub-${String(i).padStart(4, "0")}-abcdef12`,
      recipientId: rids[i % 6],
      kind: i % 3 === 0 ? "Speech" : i % 3 === 1 ? "Evaluation" : "Meeting Role",
      top1: i === 0 ? "- Strong vocal variety" : i === 1 ? "=HYPERLINK(\"http://evil\",\"click\")" : `Great energy #${i}`,
      tip: `Pause longer #${i}`,
      top2: `Clear structure #${i}`,
      language: i % 2 === 0 ? "en" : "nl",
      createdAt: "2027-01-14T19:30:00.000Z"
    });
  }

  for (const chunk of [allItems.slice(0, 20), allItems.slice(20, 40)]) {
    const res = parseOut(env.ctx.doPost({
      postData: { contents: JSON.stringify({ action: "submitBatch", meetingId: "2027-01-14", publicKey: key, items: chunk }) }
    }));
    assert.equal(res.ok, true);
    assert.equal(res.results.every(r => r.status === "SAVED"), true);
  }

  const respRows = env.sheets.get("Responses").data;
  assert.equal(respRows.length, 41);
  assert.equal(respRows[1][5], "'- Strong vocal variety", "Sheet stores formula-neutralized value");
  assert.equal(respRows[2][5].startsWith("'="), true);

  // Preview email renders "- Strong vocal variety" cleanly without synthetic leading apostrophe!
  const prev = env.ctx.previewRecipientReportAdmin("2027-01-14", rids[0]);
  assertGasSerializable(prev, "previewRecipientReportAdmin");
  assert.equal(prev.html.includes("- Strong vocal variety"), true);
  assert.equal(prev.html.includes("'- Strong vocal variety"), false);

  // Duplicate replay + leading-hyphen ID rejection
  const replay = parseOut(env.ctx.doPost({
    postData: {
      contents: JSON.stringify({
        action: "submitBatch", meetingId: "2027-01-14", publicKey: key,
        items: [allItems[0], Object.assign({}, allItems[1], { submissionId: "-bad-leading-hyphen" })]
      })
    }
  }));
  assert.equal(replay.results[0].status, "DUPLICATE");
  assert.equal(replay.results[1].status, "REJECTED");
  assert.equal(env.sheets.get("Responses").data.length, 41);
});

await runTest("3. Recipient isolation, Dry Run, Test Override (TEST_ERROR isolation), bounce + safe retry, no duplicate emails", () => {
  const env = createGasEnv();
  env.ctx.setupHub();
  const dash = env.ctx.createMeetingAdmin({ meetingId: "2027-02-01", date: "2027-02-01", title: "Feb Meeting" });
  const key = dash.selectedMeeting.publicKey;
  env.ctx.addRecipientAdmin({ meetingId: "2027-02-01", name: "Alice", email: "alice@example.org", role: "Speaker" });
  env.ctx.addRecipientAdmin({ meetingId: "2027-02-01", name: "Bob", email: "bob@example.org", role: "Evaluator" });

  const cfg = parseOut(env.ctx.doGet({ parameter: { action: "config", meeting: "2027-02-01", key } }));
  const aliceId = cfg.recipients.find(r => r.name === "Alice").id;
  const bobId = cfg.recipients.find(r => r.name === "Bob").id;

  env.ctx.doPost({
    postData: {
      contents: JSON.stringify({
        meetingId: "2027-02-01", publicKey: key,
        items: [
          { submissionId: "alice-sub-0001", recipientId: aliceId, kind: "Speech", top1: "ALICE_ONLY_TOP1", tip: "ALICE_TIP", top2: "ALICE_TOP2" },
          { submissionId: "bob-sub-0001", recipientId: bobId, kind: "Evaluation", top1: "BOB_ONLY_TOP1", tip: "BOB_TIP", top2: "BOB_TOP2" }
        ]
      })
    }
  });

  // Dry run
  env.ctx.saveSettingsAdmin({ "Dry Run": "TRUE" });
  const dry = env.ctx.sendReportsAdmin({ meetingId: "2027-02-01", mode: "unsent" });
  assertGasSerializable(dry, "sendReportsAdmin(dryRun)");
  assert.equal(dry.dryRun, 2);
  assert.equal(env.sentEmails.length, 0);

  // Test override failure logs TEST_ERROR (does not pollute production retry_failed)
  env.ctx.saveSettingsAdmin({ "Dry Run": "FALSE", "Test Email Override": "tester@club.org" });
  env.setForceFail("tester@club.org");
  const testFail = env.ctx.sendReportsAdmin({ meetingId: "2027-02-01", mode: "unsent" });
  assert.equal(testFail.failed, 2);
  assert.equal(testFail.dashboard.recipients[0].deliveryStatus, "TEST_ERROR");

  // Live send with simulated bounce on Bob
  env.ctx.saveSettingsAdmin({ "Test Email Override": "" });
  env.setForceFail("bob@example.org");
  const live1 = env.ctx.sendReportsAdmin({ meetingId: "2027-02-01", mode: "unsent" });
  assert.equal(live1.sent, 1);
  assert.equal(live1.failed, 1);
  assert.equal(env.sentEmails[0].to, "alice@example.org");
  assert.equal(env.sentEmails[0].htmlBody.includes("ALICE_ONLY_TOP1"), true);
  assert.equal(env.sentEmails[0].htmlBody.includes("BOB_ONLY_TOP1"), false);

  // Running Dry Run after Bob's production ERROR must NOT mask Bob from retry_failed
  env.ctx.saveSettingsAdmin({ "Dry Run": "TRUE" });
  env.ctx.sendReportsAdmin({ meetingId: "2027-02-01", mode: "unsent" });
  env.ctx.saveSettingsAdmin({ "Dry Run": "FALSE" });

  // Retry failed sends only Bob
  env.setForceFail("");
  const retry = env.ctx.sendReportsAdmin({ meetingId: "2027-02-01", mode: "retry_failed" });
  assert.equal(retry.sent, 1);
  assert.equal(retry.skipped, 1);
  assert.equal(env.sentEmails.length, 2);
  assert.equal(env.sentEmails[1].to, "bob@example.org");

  // Repeat send sends 0
  const repeat = env.ctx.sendReportsAdmin({ meetingId: "2027-02-01", mode: "unsent" });
  assert.equal(repeat.sent, 0);
  assert.equal(repeat.skipped, 2);
});

await runTest("4. Quota pre-check aborts cleanly & retention purge deletes only expired rows", () => {
  const env = createGasEnv();
  env.ctx.setupHub();
  const dash = env.ctx.createMeetingAdmin({ meetingId: "2027-03-01", date: "2027-03-01", title: "Quota Test" });
  const key = dash.selectedMeeting.publicKey;
  env.ctx.addRecipientAdmin({ meetingId: "2027-03-01", name: "A", email: "a@example.org", role: "Speaker" });
  env.ctx.addRecipientAdmin({ meetingId: "2027-03-01", name: "B", email: "b@example.org", role: "Speaker" });
  const cfg = parseOut(env.ctx.doGet({ parameter: { action: "config", meeting: "2027-03-01", key } }));
  env.ctx.doPost({
    postData: {
      contents: JSON.stringify({
        meetingId: "2027-03-01", publicKey: key,
        items: [
          { submissionId: "q-sub-00001", recipientId: cfg.recipients[0].id, kind: "Speech", top1: "1", tip: "2", top2: "3" },
          { submissionId: "q-sub-00002", recipientId: cfg.recipients[1].id, kind: "Speech", top1: "1", tip: "2", top2: "3" }
        ]
      })
    }
  });
  env.setQuota(1);
  assert.throws(() => env.ctx.sendReportsAdmin({ meetingId: "2027-03-01", mode: "unsent" }), /Insufficient daily MailApp quota/);
  assert.equal(env.sentEmails.length, 0);

  env.sheets.get("Responses").data[1][10] = "2020-01-01T00:00:00.000Z";
  const purged = env.ctx.purgeOldResponses(365);
  assert.equal(purged.deleted, 1);
  assert.equal(env.sheets.get("Responses").data.length, 2);
});

await runTest("5. PWA EN/NL i18n parity & security invariants", () => {
  const appCode = fs.readFileSync(path.join(ROOT, "pwa/app.js"), "utf8");
  const html = fs.readFileSync(path.join(ROOT, "pwa/index.html"), "utf8");
  assert.equal(appCode.includes("no-cors"), false);
  assert.equal(appCode.includes("jsonp"), false);
  assert.equal(appCode.includes('credentials: "omit"'), true);

  const ctx = {
    window: { __TM_TEST_NO_AUTOSTART__: true, TM_CONFIG: { apiUrl: "https://example.invalid" } },
    navigator: { language: "en" },
    localStorage: { getItem: () => null, setItem: () => {} },
    crypto
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(appCode, ctx, { filename: "app.js" });
  const { en, nl } = ctx.__TM_APP__.STRINGS;
  assert.deepEqual(Object.keys(en).sort(), Object.keys(nl).sort());
  for (const [, k] of html.matchAll(/data-i18n="([^"]+)"/g)) {
    assert.ok(en[k] && nl[k], `Missing EN/NL key for data-i18n="${k}"`);
  }
});

await runTest("6. Local QR encoder in AdminSidebar.html outputs valid explicit-sized SVG", () => {
  const sidebar = fs.readFileSync(path.join(ROOT, "apps-script/AdminSidebar.html"), "utf8");
  const match = sidebar.match(/const QR_SPECS_M =[\s\S]*?function qrMatrixToSvg\([\s\S]*?\n    \}/);
  assert.ok(match);
  const ctx = { Uint8Array, Array, Math, Error, TextEncoder };
  vm.createContext(ctx);
  vm.runInContext(match[0], ctx);
  const svg = ctx.qrMatrixToSvg(ctx.encodeQrMatrix(
    "https://club.github.io/toastmasters-feedback-hub/?meeting=2027-01-14&key=0123456789abcdef0123456789abcdef"
  ));
  assert.ok(svg.includes('width="512" height="512"') && svg.endsWith("</svg>"));
});

await runTest("7. End-to-end PWA app.js <-> Code.gs: offline submit, dropped-POST checkBatch recovery, closed-meeting preservation", async () => {
  const gas = createGasEnv();
  gas.ctx.setupHub();
  const dash = gas.ctx.createMeetingAdmin({ meetingId: "2027-04-01", date: "2027-04-01", title: "Live Sim" });
  const key = dash.selectedMeeting.publicKey;
  gas.ctx.addRecipientAdmin({ meetingId: "2027-04-01", name: "Claire", email: "claire@example.org", role: "Speaker" });

  // Minimal DOM + IndexedDB harness to execute REAL pwa/app.js against REAL Code.gs
  const idbStores = { submissions: new Map(), configs: new Map(), meta: new Map() };
  const makeReq = result => {
    const r = { result, onsuccess: null, onerror: null };
    queueMicrotask(() => r.onsuccess && r.onsuccess({ target: r }));
    return r;
  };
  const indexedDB = {
    open() {
      const db = {
        objectStoreNames: { contains: () => true },
        transaction(name) {
          const map = idbStores[name];
          return {
            objectStore: () => ({
              put: v => { map.set(v.submissionId || v.meetingId || v.key, structuredClone(v)); return makeReq(true); },
              get: k => makeReq(map.get(k)),
              getAll: () => makeReq(Array.from(map.values()).map(v => structuredClone(v)))
            })
          };
        }
      };
      const req = { result: db, onupgradeneeded: null, onsuccess: null, onerror: null };
      queueMicrotask(() => req.onsuccess && req.onsuccess({ target: req }));
      return req;
    }
  };

  function makeEl(id, tag = "div") {
    const listeners = {};
    const children = [];
    return {
      id, tagName: tag.toUpperCase(), value: "", textContent: "", className: "", disabled: false,
      style: {}, dataset: {}, children,
      classList: { toggle() {} },
      set innerHTML(_v) { children.length = 0; },
      appendChild(c) { children.push(c); return c; },
      addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
      async dispatch(ev, e = {}) { for (const fn of (listeners[ev] || [])) await fn(e); },
      querySelectorAll: () => [],
      reset() {
        for (const k of ["recipient", "top1", "tip", "top2"]) els[k].value = "";
        els.kind.value = "Speech";
      }
    };
  }
  const els = {};
  for (const id of [
    "language", "meeting-label", "connection-dot", "connection-text", "queue-count",
    "meeting-banner", "feedback-form", "recipient", "kind", "top1", "tip", "top2",
    "top1-hint", "tip-hint", "top2-hint", "submit-button", "form-message", "sync-button", "queue-list"
  ]) els[id] = makeEl(id);
  els.kind.value = "Speech";

  let online = true;
  let dropPostAfterSave = false;
  const winListeners = {};
  const ctx = {
    URLSearchParams, Date, Math, JSON, Map, Set, Array, Object, String, Number, Boolean, Error, Promise,
    setTimeout, clearTimeout, console, crypto, indexedDB,
    localStorage: { getItem: () => "en", setItem() {} },
    navigator: { get onLine() { return online; }, language: "en" },
    document: {
      documentElement: { lang: "en" },
      visibilityState: "visible",
      getElementById: id => els[id],
      querySelectorAll: () => [],
      createElement: tag => makeEl("", tag),
      addEventListener() {}
    },
    window: {
      __TM_TEST_NO_AUTOSTART__: true,
      TM_CONFIG: { apiUrl: "https://script.google.com/macros/s/test/exec" },
      location: { search: `?meeting=2027-04-01&key=${key}` },
      addEventListener(ev, fn) { (winListeners[ev] ||= []).push(fn); }
    },
    fetch: async (url, opts = {}) => {
      if (!online) throw new Error("Offline");
      const u = new URL(url);
      if ((opts.method || "GET") === "GET") {
        const parameter = Object.fromEntries(u.searchParams.entries());
        const out = gas.ctx.doGet({ parameter });
        return { ok: true, status: 200, json: async () => JSON.parse(out.getContent()) };
      }
      const out = gas.ctx.doPost({ postData: { contents: opts.body } });
      if (dropPostAfterSave) throw new Error("Simulated dropped response after server write");
      return { ok: true, status: 200, json: async () => JSON.parse(out.getContent()) };
    }
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "pwa/app.js"), "utf8"), ctx, { filename: "app.js" });

  // 1. Online boot caches config
  await ctx.__TM_APP__.start();
  assert.equal(idbStores.configs.has("2027-04-01"), true);

  // 2. Go offline, submit feedback, tap Sync now -> honest offline message (NOT "Sync complete"!)
  online = false;
  els.recipient.value = "speaker-claire";
  els.top1.value = "Warm opening";
  els.tip.value = "Slower pace";
  els.top2.value = "Strong close";
  await els["feedback-form"].dispatch("submit", { preventDefault() {} });
  assert.equal(idbStores.submissions.size, 1);
  assert.equal(Array.from(idbStores.submissions.values())[0].status, "pending");

  await els["sync-button"].dispatch("click");
  assert.equal(els["form-message"].dataset.msgKey, "syncOffline");

  // 3. Reconnect with dropped POST response -> checkBatch recovers & marks synced without duplicate!
  online = true;
  dropPostAfterSave = true;
  const syncRes = await ctx.__TM_APP__.syncPending();
  assert.equal(syncRes.synced, 1);
  assert.equal(syncRes.remaining, 0);
  const stored = Array.from(idbStores.submissions.values())[0];
  assert.equal(stored.status, "synced");
  assert.equal("top1" in stored, false, "Synced local item wipes raw prose for shared-device privacy");
  assert.equal(gas.sheets.get("Responses").data.length, 2);

  // 4. Close meeting on server, submit while online -> marked rejected, raw text preserved!
  dropPostAfterSave = false;
  gas.ctx.setMeetingStatusAdmin("2027-04-01", "CLOSED");
  els.recipient.value = "speaker-claire";
  els.top1.value = "KEEP_MY_TEXT";
  els.tip.value = "TIP_TEXT";
  els.top2.value = "TOP2_TEXT";
  await els["feedback-form"].dispatch("submit", { preventDefault() {} });
  assert.equal(els["form-message"].dataset.msgKey, "syncRejected");
  const rejected = Array.from(idbStores.submissions.values()).find(x => x.status === "rejected");
  assert.ok(rejected && rejected.top1 === "KEEP_MY_TEXT", "Rejected submission must never silently discard text");
});

console.log(`\nAll ${passed} test groups PASSED.`);
