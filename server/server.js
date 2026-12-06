// Signalservice test server: serves the app and an API with login + SMS code, roles, cases,
// file uploads and an append-only audit log. No external packages; needs Node 22.
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const L = require("./lib.js");
const { sendSms } = require("./sms.js");
const { core, db } = L;

const PORT = +(process.env.PORT || 3000);
const HOST = process.env.HOST || "127.0.0.1";
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
const SESSION_HOURS = 8;
const CODE_MINUTES = 5;
const COOKIE = "ss_session";

// ---------- static files: only the three app files are served ----------
const WEB = path.join(__dirname, "..", "prototype");
const STATIC = { "/": ["index.html", "text/html; charset=utf-8"], "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/core.js": ["core.js", "text/javascript; charset=utf-8"], "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/beskrivelser.js": ["beskrivelser.js", "text/javascript; charset=utf-8"],
  "/vendor/exceljs.min.js": ["vendor/exceljs.min.js", "text/javascript; charset=utf-8"],
  // the fonts are served from here, so no page asks Google or anyone else for them
  ...Object.fromEntries(["sans-latin-400", "sans-latin-500", "sans-latin-600", "sans-latin-700", "mono-latin-500"].map(n => [`/vendor/fonts/ibm-plex-${n}-normal.woff2`, [`vendor/fonts/ibm-plex-${n}-normal.woff2`, "font/woff2"]])) };

// ---------- helpers ----------
const isHttps = req => TRUST_PROXY ? req.headers["x-forwarded-proto"] === "https" : !!req.socket.encrypted;
// Behind our own reverse proxy the right-most X-Forwarded-For entry is the one the proxy added; the rest come from the client
const clientIp = req => (TRUST_PROXY && String(req.headers["x-forwarded-for"] || "").split(",").pop().trim()) || req.socket.remoteAddress;
function securityHeaders(req, res) {
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (isHttps(req)) res.setHeader("Strict-Transport-Security", "max-age=31536000");
}
function send(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
}
const fail = (res, status, error, extra) => send(res, status, { error, ...extra });
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

function readJson(req, limit) {
  return new Promise((ok, bad) => {
    if (!String(req.headers["content-type"] || "").startsWith("application/json")) return bad(new HttpError(415, "Forventede JSON."));
    // too big: answer 413 at once (the connection is closed after the answer, see the error handler) and keep nothing more
    const tooBig = () => bad(new HttpError(413, "Forespørgslen er for stor."));
    if (+req.headers["content-length"] > limit) return tooBig();
    let size = 0; const chunks = [];
    req.on("data", ch => { size += ch.length; if (size > limit) { chunks.length = 0; tooBig(); } else chunks.push(ch); });
    req.on("end", () => { if (size > limit) return; try { const v = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("not an object"); ok(v); } catch (e) { bad(new HttpError(400, "Ugyldig JSON.")); } });
    req.on("error", bad);
  });
}
// Malformed percent-encoding is a client error, not a server crash
const decode = s => { try { return decodeURIComponent(s); } catch (e) { return null; } };
function cookies(req) {
  return Object.fromEntries(String(req.headers.cookie || "").split(";").map(p => p.trim().split("=")).filter(p => p[0]).map(([k, ...v]) => [k, decode(v.join("="))]));
}
function setSession(req, res, token, maxAge) {
  res.setHeader("Set-Cookie", `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${isHttps(req) || process.env.COOKIE_SECURE === "1" ? "; Secure" : ""}`);
}
function newSession(userId, mfaOk, hours) {
  const token = crypto.randomBytes(32).toString("base64url");
  db.prepare("INSERT INTO sessions (token_hash, user_id, mfa_ok, expires, created) VALUES (?, ?, ?, ?, ?)")
    .run(L.sha256(token), userId, mfaOk ? 1 : 0, Date.now() + hours * 3600e3, Date.now());
  return token;
}
function session(req) {
  const t = cookies(req)[COOKIE];
  if (!t) return null;
  const s = db.prepare("SELECT * FROM sessions WHERE token_hash = ?").get(L.sha256(t));
  if (!s) return null;
  if (s.expires < Date.now()) { db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(s.token_hash); return null; }
  return s;
}
// Only fully logged-in (password + SMS code) and active users get through
function requireUser(req, roles) {
  const s = session(req);
  const u = s && s.mfa_ok ? L.getUser(s.user_id) : null;
  if (!u || !u.active) throw new HttpError(401, "Du er ikke logget ind.");
  if (roles && !roles.includes(u.role)) throw new HttpError(403, "Du har ikke adgang til dette.");
  return u;
}
// In-memory brake on failed logins (wrong password, unknown user, locked account, wrong SMS code):
// per IP address and user name, plus a looser limit per IP address alone, so colleagues behind one IP address
// do not lock each other out. Successful logins do not count.
const attempts = new Map();
const BRAKE = { minutes: 15, perUser: 10, perIp: 100 };
const brakeKeys = (ip, name) => [`${ip}|${String(name).slice(0, 60)}`, ip];
const recent = k => (attempts.get(k) || []).filter(t => Date.now() - t < BRAKE.minutes * 60e3);
function brake(ip, name) {
  const [byUser, byIp] = brakeKeys(ip, name);
  if (recent(byUser).length >= BRAKE.perUser || recent(byIp).length >= BRAKE.perIp) throw new HttpError(429, `For mange forsøg. Vent ${BRAKE.minutes} minutter.`);
}
// the moment a brake is reached, it is written in the audit log (once, not for every refused try)
const brakeFail = (ip, name) => brakeKeys(ip, name).forEach((k, i) => { const l = [...recent(k), Date.now()]; attempts.set(k, l);
  if (l.length === (i ? BRAKE.perIp : BRAKE.perUser)) L.audit(null, "Login bremset", null, i ? `${BRAKE.perIp} forkerte forsøg fra IP-adressen` : `${BRAKE.perUser} forkerte forsøg på ${String(name).slice(0, 60)}`, ip); });
// Accounts are not locked: anyone who knows a user name could then lock a colleague out. Guessing is stopped by the brake
// per IP address and user name above. Each wrong password or SMS code is written in the audit log.
function accountFail(u, what, ip) { L.audit(u, `Forkert ${what}`, null, null, ip); }
const LOGIN_FAILED = "Forkert brugernavn eller adgangskode.";
// Upload limits per user (see /api/files)
const UPLOAD = { parallel: 3, files: 30, bytes: 100 * 1024 * 1024,
  msg: "Du har for mange uploadede filer, der ikke er gemt på en sag, fejlmelding eller et tilsyn (højst 30 filer eller 100 MB). Gem først det, du er i gang med, og prøv igen." };
const uploading = new Map();
const maskPhone = p => p.slice(0, 3) + " •• •• " + p.slice(-4, -2) + " " + p.slice(-2);

// ---------- what each role may see ----------
// all: the cases to choose from (default every case), so a caller that has them already does not read them again
function visibleCases(u, all = L.allCases()) {
  if (u.role === "kontrol") return all;
  if (u.role === "lev") return all.map(c => { const x = { ...c }; delete x.overfoert; return x; });
  if (u.role === "okonomi") return [];
  return all.filter(c => core.isApproved(c) && core.egenMyndighed(c.anlaeg, u.myndighed)).map(core.publicCase);
}
// Road authorities see only the reports they made themselves, and not how ITS handles them
function visibleReports(u, all = L.allReports()) {
  if (u.role === "myn") { const own = all.filter(r => core.egenReport(r, u.myndighed)).map(core.initReport), cs = own.some(r => r.sag) ? L.allCases() : [];
    return own.map(r => core.publicReport(r, r.sag ? cs.find(c => c.id === r.sag) : null)); }
  if (u.role === "okonomi") return [];
  return all.map(core.initReport);
}
function canReadFile(u, f) {
  if (u.role === "kontrol" || f.uploaded_by === u.id) return true;
  // only cases and reports that mention the file's id are read and checked
  const cases = L.casesWith(f.id), reports = L.reportsWith(f.id), has = list => (list || []).some(x => x.id === f.id);
  // ITS can read files attached to a case or a report, and the Employer's inspection photos only once they are sent to ITS
  // (with a fault report or a message on a case). Photos that belong to an inspection, also a deleted one, are never enough.
  if (u.role === "lev") return reports.some(r => has(r.filer)) || cases.some(c => has(core.allFiles(c)) || (c.log || []).some(e => has(e.filer)));
  return visibleCases(u, cases).some(c => has(core.allFiles(c))) || visibleReports(u, reports).some(r => has(r.filer));
}
// Turns file references from the client into checked server references
const arr = v => Array.isArray(v) ? v : [];
function resolveFiles(u, list, allowed) {
  return arr(list).map(f => {
    if (!f || !f.id) {
      const keep = (allowed || []).find(x => !x.id && x.name === f?.name);
      if (keep) return keep;
      throw new HttpError(400, `Filen ${f?.name || ""} er ikke uploadet.`);
    }
    if ((allowed || []).some(x => x.id === f.id)) return { id: f.id, name: L.getFile(f.id)?.name || f.name };
    const row = L.getFile(String(f.id));
    if (!row || row.uploaded_by !== u.id || row.case_id) throw new HttpError(400, "En vedhæftet fil findes ikke eller tilhører en anden sag.");
    return { id: row.id, name: row.name };
  });
}
const attach = (files, caseId) => files.filter(f => f.id).forEach(f => db.prepare("UPDATE files SET case_id = ? WHERE id = ? AND case_id IS NULL").run(caseId, f.id));
// Resolves every file reference in a case draft: report documentation, general documentation and per line
function resolveDraft(u, draft, old) {
  const lines = arr(draft.linjer).filter(l => l && typeof l === "object").map(l => ({ ...l, filer: Object.fromEntries(Object.entries(l.filer && typeof l.filer === "object" ? l.filer : {}).map(([k, v]) => [k, resolveFiles(u, v, old)])) }));
  return { ...draft, linjer: lines, udskiftninger: arr(draft.udskiftninger).filter(x => x && typeof x === "object"), estimat: arr(draft.estimat).filter(x => x && typeof x === "object"),
    anmelder: draft.anmelder && typeof draft.anmelder === "object" ? draft.anmelder : {}, anmFiler: resolveFiles(u, draft.anmFiler, old), filer: resolveFiles(u, draft.filer, old) };
}
// Request bodies must be objects; anything else is a client error, not a server crash
const obj = v => { if (!v || typeof v !== "object" || Array.isArray(v)) throw new HttpError(400, "Ugyldig forespørgsel."); return v; };
// Refuses a change when the case was changed after the page that sends it was loaded, or when the page sends no version
const STALE = "Siden er forældet. Genindlæs siden, og prøv igen.";
const upToDate = (c, rev) => { if (rev == null) throw new HttpError(422, STALE); if (Number(rev) !== (c.rev || 0)) throw new HttpError(409, "Sagen er ændret, siden du åbnede den. Siden er opdateret. Se sagen igennem, og prøv igen."); };
const findReport = id => L.allReports().find(r => r.id === id) || (() => { throw new HttpError(404, "Fejlmeldingen findes ikke."); })();
const findCase = id => L.allCases().find(c => c.id === id) || (() => { throw new HttpError(404, "Sagen findes ikke."); })();
const done = r => { if (r.error) throw new HttpError(422, r.error); return r.case; };

// ---------- invoicing ----------
// The monthly run happens lazily: whenever finance data is read, last month's drafts are made if missing.
// Most reads find nothing to make, so the write lock is only taken when drafts are due, and the check is repeated under it.
function fakturaer(cases = L.allCases()) {
  const fakt = L.allFakturaer();
  if (!core.danKladder(fakt, cases, core.today(), () => "").length) return core.syncKredit(fakt);
  return L.tx(() => {
    const fakt = L.allFakturaer();
    core.danKladder(fakt, L.allCases(), core.today(), () => crypto.randomUUID()).forEach(f => { L.saveFaktura(f); L.audit(null, "Fakturakladde dannet", null, `${f.nr} ${f.myndighed}, ${f.linjer.length} sager`); });
    return core.syncKredit(fakt);
  });
}
// Finance and the Employer see everything; a road authority sees its own invoices once they are sent
function visibleFakturaer(u, fakt) {
  if (u.role === "okonomi" || u.role === "kontrol") return fakt;
  return fakt.filter(f => f.myndighed === u.myndighed && f.status !== "kladde").map(core.publicFaktura);
}
const fakNotFound = () => { throw new HttpError(404, "Fakturaen findes ikke."); };
const fakUpToDate = (f, rev) => { if (rev == null) throw new HttpError(422, STALE); if (Number(rev) !== (f.rev || 0)) throw new HttpError(409, "Fakturaen er ændret, siden du åbnede den. Siden er opdateret. Prøv igen."); };
const fakWho = u => `${u.name} (${u.role === "okonomi" ? "Økonomi" : u.role === "kontrol" ? "Bygherre" : u.myndighed})`;
// One handler per invoice action: role check, freshness check, the rule in core.js, save and audit
function fakturaAction(roles, fn) {
  return async (req, res, id) => {
    const u = requireUser(req, roles);
    const p = obj(await readJson(req, 1e5));
    fakturaer();
    L.tx(() => {
      const fakt = core.syncKredit(L.allFakturaer()), f = fakt.find(x => x.id === id) || fakNotFound();
      if (u.role === "myn" && (f.myndighed !== u.myndighed || f.status === "kladde")) fakNotFound();
      fakUpToDate(f, p.rev);
      const r = fn(u, p, f, fakt);
      if (r.error) throw new HttpError(422, r.error);
      (r.save || [f]).forEach(L.saveFaktura);
      L.audit(u, r.audit, null, `${f.nr} ${f.myndighed}${r.detail ? ": " + r.detail : ""}`, clientIp(req));
    });
    send(res, 200, { id });
  };
}
const err = e => e ? { error: e } : null;
// The audit entries finance may see: all invoicing actions, and its own logins
const FINANCE_LOG = ["Fakturakladde dannet", "Fakturakladde ændret", "Faktura sendt", "Kreditnota sendt", "Kreditnota dannet", "Betaling registreret", "Rykker registreret",
  "Indsigelse mod faktura", "Indsigelse besvaret", "Stamdata ændret"];
const OWN_LOG = ["Logget ind", "Logget ud", "Forkert adgangskode", "Forkert SMS-kode"];
const AUDIT_PAGE = 500;

// ---------- routes ----------
const routes = [
  ["POST", /^\/api\/login$/, async (req, res) => {
    const ip = clientIp(req);
    const { username, password } = await readJson(req, 10e3);
    const name = String(username || "").trim().toLowerCase();
    brake(ip, name);
    const u = db.prepare("SELECT * FROM users WHERE username = ?").get(name);
    // a locked account, an unknown user and a wrong password get the same answer, and the password is always checked
    const ok = L.verifyPassword(String(password || ""), u ? u.pw_hash : L.DUMMY_HASH) && u && u.active;
    if (!ok) {
      brakeFail(ip, name);
      if (u) accountFail(u, "adgangskode", ip);
      throw new HttpError(401, LOGIN_FAILED);
    }
    // the failure count is only reset when the SMS code is right too (see /api/login/verify)
    const token = newSession(u.id, false, 0.25);
    const code = String(crypto.randomInt(0, 1e6)).padStart(6, "0");
    db.prepare("UPDATE sessions SET code_hash = ?, code_expires = ? WHERE token_hash = ?").run(L.sha256(code), Date.now() + CODE_MINUTES * 60e3, L.sha256(token));
    await sendSms(u.phone, `Din kode til Signalservice er ${code}. Den gælder i ${CODE_MINUTES} minutter.`, L.DATA_DIR);
    setSession(req, res, token, 15 * 60);
    send(res, 200, { mfa: true, hint: maskPhone(u.phone) });
  }],
  ["POST", /^\/api\/login\/verify$/, async (req, res) => {
    const ip = clientIp(req);
    const { code } = await readJson(req, 1e3);
    const s = session(req);
    if (!s || s.mfa_ok || !s.code_hash) throw new HttpError(401, "Start forfra med brugernavn og adgangskode.");
    const acc = db.prepare("SELECT * FROM users WHERE id = ?").get(s.user_id);
    brake(ip, acc.username);
    const endSession = msg => { db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(s.token_hash); throw new HttpError(401, msg); };
    if (s.code_expires < Date.now() || s.code_tries >= 5) endSession("Koden er udløbet eller brugt for mange gange. Start forfra.");
    db.prepare("UPDATE sessions SET code_tries = code_tries + 1 WHERE token_hash = ?").run(s.token_hash);
    const given = Buffer.from(L.sha256(String(code || "").trim())), want = Buffer.from(s.code_hash);
    if (!crypto.timingSafeEqual(given, want)) {
      // wrong codes count in the brake like wrong passwords, so new logins do not give new rounds of guesses
      brakeFail(ip, acc.username); accountFail(acc, "SMS-kode", ip);
      throw new HttpError(401, "Koden er forkert.");
    }
    // new token after login, so a token seen before login cannot be reused
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(s.token_hash);
    db.prepare("UPDATE users SET failed = 0, locked_until = 0 WHERE id = ?").run(s.user_id);
    const u = L.getUser(s.user_id);
    setSession(req, res, newSession(u.id, true, SESSION_HOURS), SESSION_HOURS * 3600);
    L.audit(u, "Logget ind", null, null, ip);
    send(res, 200, { user: L.publicUser(u) });
  }],
  ["POST", /^\/api\/logout$/, async (req, res) => {
    const s = session(req);
    if (s) { db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(s.token_hash); L.audit(L.getUser(s.user_id), "Logget ud", null, null, clientIp(req)); }
    setSession(req, res, "", 0);
    send(res, 200, { ok: true });
  }],
  ["GET", /^\/api\/me$/, async (req, res) => {
    try { send(res, 200, { user: L.publicUser(requireUser(req)) }); } catch (e) { send(res, 401, { login: true }); }
  }],
  // Inspections are only for the Employer
  ["GET", /^\/api\/cases$/, async (req, res) => { const u = requireUser(req); send(res, 200, { cases: visibleCases(u), reports: visibleReports(u), tilsyn: u.role === "kontrol" ? L.allTilsyn() : [] }); }],
  ["POST", /^\/api\/tilsyn$/, async (req, res) => {
    const u = requireUser(req, ["kontrol"]);
    const draft = obj((await readJson(req, 1e6)).draft);
    const t = L.tx(() => {
      const all = L.allTilsyn(), key = String(draft.id || draft.newId || ""), old = all.find(x => x.id === key);
      // an inspection that was changed by someone else after this copy was loaded is not overwritten
      if (old && draft.rev != null && Number(draft.rev) !== (old.rev || 0)) throw new HttpError(409, "Tilsynet er ændret af en anden, siden du åbnede det. Genindlæs siden, og prøv igen.");
      // an inspection stays on the case it was made for
      const sagId = old?.sag || (draft.sag ? String(draft.sag) : null), c = sagId ? findCase(sagId) : null;
      const fotos = resolveFiles(u, draft.fotos, old ? old.fotos : []);
      const r = core.saveTilsyn(all, { ...draft, fotos }, c, { navn: u.name });
      if (r.error) throw new HttpError(422, r.error);
      r.tilsyn.rev = (old?.rev || 0) + 1;
      L.saveTilsynRow(r.tilsyn); attach(r.tilsyn.fotos, r.tilsyn.id);
      // the fault class chosen at inspection applies to the case's response time
      if (c && r.klasse && c.klasse !== r.klasse) { c.klasse = r.klasse; L.saveCase(c); }
      L.audit(u, old ? "Tilsyn rettet" : "Tilsyn oprettet", c || { id: r.tilsyn.id, sagsnr: r.tilsyn.nr }, `${r.tilsyn.nr}: ${core.tilsynResultat(r.tilsyn)}`, clientIp(req));
      return r.tilsyn;
    });
    send(res, 200, { id: t.id });
  }],
  ["POST", /^\/api\/tilsyn\/([^/]+)\/delete$/, async (req, res, id) => {
    const u = requireUser(req, ["kontrol"]);
    L.tx(() => {
      const t = L.allTilsyn().find(x => x.id === id);
      if (!t) throw new HttpError(404, "Tilsynet findes ikke.");
      L.deleteTilsyn(id);
      L.audit(u, "Tilsyn slettet", { id: t.id, sagsnr: t.nr }, `${t.kryds}, ${t.dato}`, clientIp(req));
    });
    send(res, 200, { ok: true });
  }],
  ["POST", /^\/api\/reports$/, async (req, res) => {
    const u = requireUser(req, ["kontrol", "myn"]);
    const draft = obj((await readJson(req, 1e6)).draft);
    const r = L.tx(() => {
      // a report made from an inspection may reuse the inspection's photos
      const fra = u.role === "kontrol" && draft.fraTilsyn ? L.allTilsyn().find(t => t.id === String(draft.fraTilsyn)) : null;
      const d = { ...draft, filer: resolveFiles(u, draft.filer, fra ? fra.fotos : []) };
      const res = core.createReport(L.allReports(), d, { role: u.role, myndighed: u.myndighed }, "r-" + crypto.randomUUID());
      if (res.error) throw new HttpError(422, res.error);
      L.saveReport(res.report); attach(res.report.filer, res.report.id);
      if (fra) { fra.fejlmelding = res.report.id; if (fra.afvStatus === "Åben") fra.afvStatus = "Meldt til ITS"; L.saveTilsynRow(fra); }
      L.audit(u, "Fejl meldt", { id: res.report.id, sagsnr: res.report.nr }, `${res.report.anlaeg}: ${res.report.fejl.situation}`, clientIp(req));
      return res.report;
    });
    send(res, 201, { id: r.id });
  }],
  ["POST", /^\/api\/reports\/([^/]+)\/open$/, async (req, res, id) => {
    const u = requireUser(req, ["lev"]);
    L.tx(() => {
      const r = findReport(id);
      if (r.aabnet) return;
      core.openReport(r, `${u.name}`); L.saveReport(r);
      L.audit(u, "Fejlmelding åbnet", { id: r.id, sagsnr: r.nr }, null, clientIp(req));
    });
    send(res, 200, { id });
  }],
  ["POST", /^\/api\/files$/, async (req, res) => {
    const u = requireUser(req, ["kontrol", "lev", "myn"]);
    // limits per user: a few uploads at a time, and a cap on files not yet attached to a case, report or inspection
    if ((uploading.get(u.id) || 0) >= UPLOAD.parallel) throw new HttpError(429, "Du uploader allerede flere filer. Vent, til de er færdige, og prøv igen.");
    uploading.set(u.id, (uploading.get(u.id) || 0) + 1);
    try {
      const full = extra => { const p = L.pendingFiles(u.id); return p.n >= UPLOAD.files || p.bytes + extra > UPLOAD.bytes; };
      if (full(0)) throw new HttpError(429, UPLOAD.msg);
      const { name, data } = await readJson(req, 15e6);
      if (full(Math.floor(String(data || "").length * 3 / 4))) throw new HttpError(429, UPLOAD.msg);
      let f;
      try { f = L.storeFile(u, name, data); } catch (e) { throw new HttpError(400, e.message); }
      L.audit(u, "Fil uploadet", null, f.name, clientIp(req));
      send(res, 201, f);
    } finally {
      const n = uploading.get(u.id) - 1;
      if (n > 0) uploading.set(u.id, n); else uploading.delete(u.id);
    }
  }],
  ["GET", /^\/api\/files\/([0-9a-f-]{36})$/, async (req, res, id) => {
    const u = requireUser(req);
    const f = L.getFile(id);
    if (!f || !canReadFile(u, f)) throw new HttpError(404, "Filen findes ikke.");
    res.writeHead(200, { "Content-Type": f.mime, "Content-Length": f.size, "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}` });
    fs.createReadStream(L.filePath(f.id)).pipe(res);
  }],
  // mode "save" keeps the case in progress at ITS, "submit" sends it to control
  ["POST", /^\/api\/cases$/, async (req, res) => {
    const u = requireUser(req, ["lev"]);
    const body = await readJson(req, 1e6), draft = obj(body.draft), mode = body.mode;
    const c = L.tx(() => {
      const rep = draft.anm ? findReport(String(draft.anm)) : null;
      const c = done(core.createCase(L.allCases(), resolveDraft(u, draft), "c-" + crypto.randomUUID(), mode === "save" ? "save" : "submit", rep));
      L.saveCase(c); attach(core.allFiles(c), c.id);
      if (rep) L.saveReport(rep);
      L.audit(u, mode === "save" ? "Sag oprettet" : "Sag indsendt", c, `${c.anlaeg}, ${core.kr(core.total(c))}${rep ? `, fra ${rep.nr}` : ""}`, clientIp(req));
      return c;
    });
    send(res, 201, { id: c.id });
  }],
  ["POST", /^\/api\/cases\/([^/]+)\/update$/, async (req, res, id) => {
    const u = requireUser(req, ["lev"]);
    const body = await readJson(req, 1e6), draft = obj(body.draft), mode = body.mode;
    L.tx(() => {
      const all = L.allCases(), c = all.find(x => x.id === id);
      if (!c) throw new HttpError(404, "Sagen findes ikke.");
      upToDate(c, body.rev);
      const old = core.allFiles(c), d = resolveDraft(u, draft, old);
      done(core.updateCase(all, c, d, mode === "save" ? "save" : "submit", c.anm ? findReport(c.anm) : null));
      L.saveCase(c); attach(core.allFiles(c), c.id);
      L.audit(u, mode === "save" ? "Sag gemt" : "Sag indsendt", c, `${c.anlaeg}, ${core.kr(core.total(c))}`, clientIp(req));
    });
    send(res, 200, { id });
  }],
  ["POST", /^\/api\/cases\/([^/]+)\/resubmit$/, async (req, res, id) => {
    const u = requireUser(req, ["lev"]);
    const body = await readJson(req, 1e6), draft = obj(body.draft);
    L.tx(() => {
      const all = L.allCases(), c = all.find(x => x.id === id);
      if (!c) throw new HttpError(404, "Sagen findes ikke.");
      upToDate(c, body.rev);
      const old = core.allFiles(c);
      const d = resolveDraft(u, draft, old);
      const fresh = core.allFiles(d).filter(f => !old.some(o => (o.id && o.id === f.id) || (!o.id && !f.id && o.name === f.name)));
      done(core.resubmitCase(all, c, d, fresh, c.anm ? findReport(c.anm) : null));
      L.saveCase(c); attach(fresh, c.id);
      L.audit(u, "Sag genindsendt", c, String(d.svar || "").slice(0, 200), clientIp(req));
    });
    send(res, 200, { id });
  }],
  ["POST", /^\/api\/cases\/([^/]+)\/decision$/, async (req, res, id) => {
    const u = requireUser(req, ["kontrol"]);
    const p = obj(await readJson(req, 1e6));
    L.tx(() => {
      const c = findCase(id);
      upToDate(c, p.rev);
      // photos from the case's inspections may go with the message to ITS
      const files = resolveFiles(u, p.files, L.allTilsyn().filter(t => t.sag === c.id).flatMap(t => t.fotos || []));
      done(core.decideCase(c, { action: p.action, lines: p.lines, msg: p.msg, files }));
      L.saveCase(c); attach(files, c.id);
      if (p.action === "undo") {
        const fakt = L.allFakturaer(), r = core.fakturaVedFortryd(fakt, c, fakWho(u), () => crypto.randomUUID());
        r.removed.forEach(() => L.audit(u, "Fakturakladde ændret", c, `${c.sagsnr} er taget af kladden, og kladden er slettet, fordi den ikke har flere sager`, clientIp(req)));
        r.changed.filter(f => f.type === "faktura" && f.status === "kladde").forEach(f => L.audit(u, "Fakturakladde ændret", c, `${f.nr}: ${c.sagsnr} er taget af kladden`, clientIp(req)));
        r.removed.forEach(L.deleteFaktura); r.changed.forEach(L.saveFaktura);
        r.changed.filter(f => f.type === "kredit").forEach(f => L.audit(u, "Kreditnota dannet", c, `${f.nr} for ${f.kreditFor}, ${core.kr(core.fakturaTotal(f).inkl)} inkl. moms`, clientIp(req)));
      }
      const label = { approve: core.STATUS[c.status], retur: "Sendt retur", reject: "Afvist", undo: "Afgørelse fortrudt" }[p.action];
      L.audit(u, label, c, p.action === "approve" ? `Godkendt ${core.kr(core.approved(c))} af ${core.kr(core.total(c))}, faktureres til ${core.betalesAf(c)}` : String(p.msg || "").slice(0, 200), clientIp(req));
    });
    send(res, 200, { id });
  }],
  ["POST", /^\/api\/sheet$/, async (req, res) => {
    const u = requireUser(req, ["kontrol"]);
    const { ids } = await readJson(req, 1e5);
    const list = [...new Set(arr(ids).map(String))];
    if (list.length > 500) throw new HttpError(422, "Der kan højst overføres 500 sager ad gangen.");
    L.tx(() => {
      const all = new Map(L.allCases().map(c => [c.id, c]));
      list.forEach(id => {
        const c = all.get(id);
        if (!c) throw new HttpError(404, "Sagen findes ikke.");
        core.markSheet(c); L.saveCase(c);
        L.audit(u, c.overfoert ? "Overført til regneark" : "Rettelse i regneark markeret", c, c.overfoert ? core.kr(c.overfoert.beloeb) : null, clientIp(req));
      });
    });
    send(res, 200, { ok: true });
  }],
  // Invoicing: finance runs it, the Employer follows along and answers objections, road authorities see their own
  ["GET", /^\/api\/okonomi$/, async (req, res) => {
    const u = requireUser(req, ["okonomi", "kontrol", "myn"]);
    const cases = L.allCases(), fakt = fakturaer(cases), stam = L.allStamdata(), intern = u.role !== "myn";
    send(res, 200, { idag: core.today(), fakturaer: visibleFakturaer(u, fakt), stamdata: intern ? stam : (stam[u.myndighed] ? { [u.myndighed]: stam[u.myndighed] } : {}),
      ventende: intern ? core.ikkeFaktureret(fakt, cases) : [] });
  }],
  ["POST", /^\/api\/fakturaer\/([^/]+)\/send$/, fakturaAction(["okonomi"], (u, p, f, fakt) => {
    const org = f.kreditFor ? fakt.find(x => x.nr === f.kreditFor) : null;
    // without an EAN number the e-invoice cannot go through NemHandel: finance must say it was sent another way, and that is logged
    const stam = L.allStamdata()[f.myndighed] || null, udenEan = !stam?.ean;
    if (udenEan && p.uden !== true) return { error: `${f.myndighed} mangler EAN-nummer. Udfyld stamdata, eller angiv at ${f.type === "kredit" ? "kreditnotaen" : "fakturaen"} er sendt på anden måde.` };
    return err(core.sendFaktura(f, { fakturanr: p.fakturanr, dato: p.dato }, fakWho(u), stam, org, fakt))
      || { save: org ? [f, org] : [f], audit: f.type === "kredit" ? "Kreditnota sendt" : "Faktura sendt", detail: `nr. ${f.sendt.fakturanr}, ${core.kr(core.fakturaTotal(f).inkl)} inkl. moms${udenEan ? ", uden EAN (sendt på anden måde)" : ""}` };
  })],
  ["POST", /^\/api\/fakturaer\/([^/]+)\/betaling$/, fakturaAction(["okonomi"], (u, p, f) =>
    err(core.registrerBetaling(f, { dato: p.dato, beloeb: p.beloeb }, fakWho(u))) || { audit: "Betaling registreret", detail: `${core.kr(f.betalinger.at(-1).beloeb)} den ${f.betalinger.at(-1).dato}` })],
  ["POST", /^\/api\/fakturaer\/([^/]+)\/rykker$/, fakturaAction(["okonomi"], (u, p, f) =>
    err(core.registrerRykker(f, { dato: p.dato, note: p.note }, fakWho(u))) || { audit: "Rykker registreret", detail: p.dato })],
  ["POST", /^\/api\/fakturaer\/([^/]+)\/indsigelse$/, fakturaAction(["myn"], (u, p, f, fakt) =>
    err(core.indsigelse(f, { sag: String(p.sag || ""), tekst: p.tekst }, fakWho(u), fakt)) || { audit: "Indsigelse mod faktura", detail: f.indsigelser.at(-1).sagsnr })],
  ["POST", /^\/api\/fakturaer\/([^/]+)\/svar$/, fakturaAction(["okonomi", "kontrol"], (u, p, f, fakt) => {
    const r = core.svarIndsigelse(fakt, f, { sag: String(p.sag || ""), udfald: p.udfald, tekst: p.tekst }, fakWho(u), L.allCases(), () => crypto.randomUUID());
    return r.error ? r : { save: r.kredit ? [f, r.kredit] : [f], audit: "Indsigelse besvaret", detail: `${p.udfald}${r.kredit ? ", kreditnota " + r.kredit.nr : ""}` };
  })],
  ["POST", /^\/api\/stamdata$/, async (req, res) => {
    const u = requireUser(req, ["okonomi"]);
    const p = obj(await readJson(req, 1e5));
    if (!core.MYNDIGHEDER.includes(p.myndighed) || p.myndighed === core.HL_MYN) throw new HttpError(422, "Ukendt vejmyndighed.");
    const r = core.normStam(p);
    if (r.error) throw new HttpError(422, r.error);
    L.tx(() => {
      const cur = L.allStamdata()[p.myndighed];
      if (p.rev == null) throw new HttpError(422, STALE);
      if (Number(p.rev) !== (cur?.rev || 0)) throw new HttpError(409, "Stamdata er ændret af en anden, siden du åbnede dem. Siden er opdateret. Prøv igen.");
      L.saveStamdata(p.myndighed, { ...r.stam, opdateret: core.nowStamp(), af: fakWho(u), rev: (cur?.rev || 0) + 1 });
    });
    L.audit(u, "Stamdata ændret", null, `${p.myndighed}: EAN ${r.stam.ean || "mangler"}`, clientIp(req));
    send(res, 200, { ok: true });
  }],
  // Finance sees only the invoicing entries and its own logins, not what happens on the cases
  ["GET", /^\/api\/audit$/, async (req, res) => {
    const u = requireUser(req, ["kontrol", "okonomi"]);
    const before = Number(new URL(req.url, "http://x").searchParams.get("before")) || Number.MAX_SAFE_INTEGER;
    const cols = "SELECT id, ts, username AS user, action, sagsnr, detail FROM audit";
    const entries = u.role === "kontrol" ? db.prepare(`${cols} WHERE id < ? ORDER BY id DESC LIMIT ${AUDIT_PAGE}`).all(before)
      : db.prepare(`${cols} WHERE id < ? AND (action IN (${FINANCE_LOG.map(() => "?").join(", ")}) OR (user_id = ? AND action IN (${OWN_LOG.map(() => "?").join(", ")}))) ORDER BY id DESC LIMIT ${AUDIT_PAGE}`)
        .all(before, ...FINANCE_LOG, u.id, ...OWN_LOG);
    send(res, 200, { entries, more: entries.length === AUDIT_PAGE });
  }],
];

const server = http.createServer(async (req, res) => {
  securityHeaders(req, res);
  try {
    if (!URL.canParse(req.url, "http://x")) throw new HttpError(400, "Ugyldig adresse.");
    const url = new URL(req.url, "http://x");
    if (req.method === "GET" && STATIC[url.pathname]) {
      const [file, type] = STATIC[url.pathname];
      res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
      return fs.createReadStream(path.join(WEB, file)).pipe(res);
    }
    if (!url.pathname.startsWith("/api/")) return fail(res, 404, "Siden findes ikke.");
    // Changes must come from the app itself: custom header plus same-origin check against CSRF
    if (req.method !== "GET") {
      if (req.headers["x-requested-with"] !== "signalservice") throw new HttpError(403, "Ugyldig forespørgsel.");
      const origin = req.headers.origin;
      if (origin && (URL.canParse(origin) ? new URL(origin).host : null) !== req.headers.host) throw new HttpError(403, "Ugyldig oprindelse.");
    }
    for (const [method, re, fn] of routes) {
      const m = url.pathname.match(re);
      if (!m || method !== req.method) continue;
      const params = m.slice(1).map(decode);
      if (params.includes(null)) throw new HttpError(400, "Ugyldig adresse.");
      return await fn(req, res, ...params);
    }
    fail(res, 404, "Ukendt adresse.");
  } catch (e) {
    // a request body that is too big is not read to the end, so the connection is closed after the answer
    if (e instanceof HttpError) { if (e.status === 413) res.setHeader("Connection", "close"); return fail(res, e.status, e.message); }
    // another process (e.g. a backup or admin.js) held the database longer than the busy timeout
    if (e?.errcode === 5 || /database is locked/.test(e?.message || "")) { if (!res.headersSent) fail(res, 503, "Systemet er optaget lige nu. Prøv igen om lidt."); return; }
    console.error(e);
    if (!res.headersSent) fail(res, 500, "Der opstod en fejl på serveren.");
  }
});

// Old sessions and unattached uploads older than a day are cleaned up hourly
setInterval(() => {
  db.prepare("DELETE FROM sessions WHERE expires < ?").run(Date.now());
  for (const [ip, list] of attempts) if (!list.some(t => Date.now() - t < 15 * 60e3)) attempts.delete(ip);
  for (const f of db.prepare("SELECT id FROM files WHERE case_id IS NULL AND created < ?").all(new Date(Date.now() - 864e5).toISOString())) {
    fs.rmSync(L.filePath(f.id), { force: true }); db.prepare("DELETE FROM files WHERE id = ?").run(f.id);
  }
}, 3600e3).unref();

server.listen(PORT, HOST, () => console.log(`Signalservice kører på http://${HOST}:${PORT}  (data i ${L.DATA_DIR})`));
