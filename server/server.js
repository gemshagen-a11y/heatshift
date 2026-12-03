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
  "/vendor/exceljs.min.js": ["vendor/exceljs.min.js", "text/javascript; charset=utf-8"] };

// ---------- helpers ----------
const isHttps = req => TRUST_PROXY ? req.headers["x-forwarded-proto"] === "https" : !!req.socket.encrypted;
const clientIp = req => (TRUST_PROXY && String(req.headers["x-forwarded-for"] || "").split(",")[0].trim()) || req.socket.remoteAddress;
function securityHeaders(req, res) {
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'");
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
    let size = 0; const chunks = [];
    req.on("data", ch => { size += ch.length; if (size > limit) { bad(new HttpError(413, "Forespørgslen er for stor.")); req.destroy(); } else chunks.push(ch); });
    req.on("end", () => { try { const v = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("not an object"); ok(v); } catch (e) { bad(new HttpError(400, "Ugyldig JSON.")); } });
    req.on("error", bad);
  });
}
function cookies(req) {
  return Object.fromEntries(String(req.headers.cookie || "").split(";").map(p => p.trim().split("=")).filter(p => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join("="))]));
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
// Simple in-memory brake on login attempts per IP address
const attempts = new Map();
function brake(ip) {
  const now = Date.now(), list = (attempts.get(ip) || []).filter(t => now - t < 15 * 60e3);
  list.push(now); attempts.set(ip, list);
  if (list.length > 20) throw new HttpError(429, "For mange forsøg. Vent 15 minutter.");
}
const maskPhone = p => p.slice(0, 3) + " •• •• " + p.slice(-4, -2) + " " + p.slice(-2);

// ---------- what each role may see ----------
function visibleCases(u) {
  const all = L.allCases();
  if (u.role === "kontrol") return all;
  if (u.role === "lev") return all.map(c => { const x = { ...c }; delete x.overfoert; return x; });
  if (u.role === "okonomi") return [];
  return all.filter(c => core.isApproved(c) && core.egenMyndighed(c.anlaeg, u.myndighed)).map(core.publicCase);
}
// Road authorities see only the reports they made themselves, and not how ITS handles them
function visibleReports(u) {
  const all = L.allReports();
  if (u.role === "myn") return all.filter(r => r.anmelder.type === "Vejmyndighed" && r.anmelder.org === u.myndighed).map(core.initReport).map(core.publicReport);
  if (u.role === "okonomi") return [];
  return all.map(core.initReport);
}
function canReadFile(u, f) {
  if (u.role === "kontrol") return true;
  // ITS can read files on cases and reports, and the Employer's inspection photos only once they are sent to ITS
  // (attached to a fault report or to a message on a case)
  if (u.role === "lev") return f.uploaded_by === u.id || L.allReports().some(r => (r.filer || []).some(x => x.id === f.id)) || (!!f.case_id && !L.allTilsyn().some(t => t.id === f.case_id))
    || visibleCases(u).some(c => (c.log || []).some(e => (e.filer || []).some(x => x.id === f.id)));
  return f.uploaded_by === u.id || visibleCases(u).some(c => core.allFiles(c).some(x => x.id === f.id)) || visibleReports(u).some(r => r.filer.some(x => x.id === f.id));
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
// Refuses a change when the case was changed after the page that sends it was loaded
const upToDate = (c, rev) => { if (rev != null && Number(rev) !== (c.rev || 0)) throw new HttpError(409, "Sagen er ændret, siden du åbnede den. Siden er opdateret. Se sagen igennem, og prøv igen."); };
const findReport = id => L.allReports().find(r => r.id === id) || (() => { throw new HttpError(404, "Fejlmeldingen findes ikke."); })();
const findCase = id => L.allCases().find(c => c.id === id) || (() => { throw new HttpError(404, "Sagen findes ikke."); })();
const done = r => { if (r.error) throw new HttpError(422, r.error); return r.case; };

// ---------- invoicing ----------
// The monthly run happens lazily: whenever finance data is read, last month's drafts are made if missing
function fakturaer() {
  return L.tx(() => {
    const fakt = L.allFakturaer();
    core.danKladder(fakt, L.allCases(), core.today(), () => crypto.randomUUID()).forEach(f => { L.saveFaktura(f); L.audit(null, "Fakturakladde dannet", null, `${f.nr} ${f.myndighed}, ${f.linjer.length} sager`); });
    return fakt;
  });
}
// Finance and the Employer see everything; a road authority sees its own invoices once they are sent
function visibleFakturaer(u, fakt) {
  if (u.role === "okonomi" || u.role === "kontrol") return fakt;
  return fakt.filter(f => f.myndighed === u.myndighed && f.status !== "kladde");
}
const fakNotFound = () => { throw new HttpError(404, "Fakturaen findes ikke."); };
const fakUpToDate = (f, rev) => { if (rev != null && Number(rev) !== (f.rev || 0)) throw new HttpError(409, "Fakturaen er ændret, siden du åbnede den. Siden er opdateret. Prøv igen."); };
const fakWho = u => `${u.name} (${u.role === "okonomi" ? "Økonomi" : u.role === "kontrol" ? "Bygherre" : u.myndighed})`;
// One handler per invoice action: role check, freshness check, the rule in core.js, save and audit
function fakturaAction(roles, fn) {
  return async (req, res, id) => {
    const u = requireUser(req, roles);
    const p = obj(await readJson(req, 1e5));
    fakturaer();
    L.tx(() => {
      const fakt = L.allFakturaer(), f = fakt.find(x => x.id === id) || fakNotFound();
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

// ---------- routes ----------
const routes = [
  ["POST", /^\/api\/login$/, async (req, res) => {
    const ip = clientIp(req); brake(ip);
    const { username, password } = await readJson(req, 10e3);
    const u = db.prepare("SELECT * FROM users WHERE username = ?").get(String(username || "").trim().toLowerCase());
    if (u && u.locked_until > Date.now()) throw new HttpError(429, "Kontoen er midlertidigt låst efter for mange forsøg. Prøv igen om 15 minutter.");
    const ok = L.verifyPassword(String(password || ""), u ? u.pw_hash : L.DUMMY_HASH) && u && u.active;
    if (!ok) {
      if (u) {
        const failed = u.failed + 1;
        db.prepare("UPDATE users SET failed = ?, locked_until = ? WHERE id = ?").run(failed >= 5 ? 0 : failed, failed >= 5 ? Date.now() + 15 * 60e3 : 0, u.id);
        L.audit(u, failed >= 5 ? "Konto låst efter 5 forkerte adgangskoder" : "Forkert adgangskode", null, null, ip);
      }
      throw new HttpError(401, "Forkert brugernavn eller adgangskode.");
    }
    db.prepare("UPDATE users SET failed = 0, locked_until = 0 WHERE id = ?").run(u.id);
    const token = newSession(u.id, false, 0.25);
    const code = String(crypto.randomInt(0, 1e6)).padStart(6, "0");
    db.prepare("UPDATE sessions SET code_hash = ?, code_expires = ? WHERE token_hash = ?").run(L.sha256(code), Date.now() + CODE_MINUTES * 60e3, L.sha256(token));
    await sendSms(u.phone, `Din kode til Signalservice er ${code}. Den gælder i ${CODE_MINUTES} minutter.`, L.DATA_DIR);
    setSession(req, res, token, 15 * 60);
    send(res, 200, { mfa: true, hint: maskPhone(u.phone) });
  }],
  ["POST", /^\/api\/login\/verify$/, async (req, res) => {
    brake(clientIp(req));
    const { code } = await readJson(req, 1e3);
    const s = session(req);
    if (!s || s.mfa_ok || !s.code_hash) throw new HttpError(401, "Start forfra med brugernavn og adgangskode.");
    if (s.code_expires < Date.now() || s.code_tries >= 5) {
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(s.token_hash);
      throw new HttpError(401, "Koden er udløbet eller brugt for mange gange. Start forfra.");
    }
    db.prepare("UPDATE sessions SET code_tries = code_tries + 1 WHERE token_hash = ?").run(s.token_hash);
    const given = Buffer.from(L.sha256(String(code || "").trim())), want = Buffer.from(s.code_hash);
    if (!crypto.timingSafeEqual(given, want)) throw new HttpError(401, "Koden er forkert.");
    // new token after login, so a token seen before login cannot be reused
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(s.token_hash);
    const u = L.getUser(s.user_id);
    setSession(req, res, newSession(u.id, true, SESSION_HOURS), SESSION_HOURS * 3600);
    L.audit(u, "Logget ind", null, null, clientIp(req));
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
      const c = draft.sag ? findCase(String(draft.sag)) : null;
      const fotos = resolveFiles(u, draft.fotos, old ? old.fotos : []);
      const r = core.saveTilsyn(all, { ...draft, fotos }, c, { navn: u.name });
      if (r.error) throw new HttpError(422, r.error);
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
    const { name, data } = await readJson(req, 15e6);
    let f;
    try { f = L.storeFile(u, name, data); } catch (e) { throw new HttpError(400, e.message); }
    L.audit(u, "Fil uploadet", null, f.name, clientIp(req));
    send(res, 201, f);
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
      const c = findCase(id), old = core.allFiles(c);
      upToDate(c, body.rev);
      const d = resolveDraft(u, draft, old);
      done(core.updateCase(L.allCases(), c, d, mode === "save" ? "save" : "submit", c.anm ? findReport(c.anm) : null));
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
      done(core.decideCase(c, { action: p.action, lines: p.lines, betaler: p.betaler, msg: p.msg, files }));
      L.saveCase(c); attach(files, c.id);
      if (p.action === "undo") {
        const fakt = L.allFakturaer(), r = core.fakturaVedFortryd(fakt, c, fakWho(u), () => crypto.randomUUID());
        r.removed.forEach(L.deleteFaktura); r.changed.forEach(L.saveFaktura);
        r.changed.filter(f => f.type === "kredit").forEach(f => L.audit(u, "Kreditnota dannet", c, `${f.nr} for ${f.kreditFor}, ${core.kr(core.fakturaTotal(f).inkl)}`, clientIp(req)));
      }
      const label = { approve: core.STATUS[c.status], retur: "Sendt retur", reject: "Afvist", undo: "Afgørelse fortrudt" }[p.action];
      L.audit(u, label, c, p.action === "approve" ? `Godkendt ${core.kr(core.approved(c))} af ${core.kr(core.total(c))}, betales af ${c.betaler}` : String(p.msg || "").slice(0, 200), clientIp(req));
    });
    send(res, 200, { id });
  }],
  ["POST", /^\/api\/sheet$/, async (req, res) => {
    const u = requireUser(req, ["kontrol"]);
    const { ids } = await readJson(req, 1e5);
    L.tx(() => arr(ids).forEach(id => {
      const c = findCase(String(id));
      core.markSheet(c); L.saveCase(c);
      L.audit(u, c.overfoert ? "Overført til regneark" : "Rettelse i regneark markeret", c, c.overfoert ? core.kr(c.overfoert.beloeb) : null, clientIp(req));
    }));
    send(res, 200, { ok: true });
  }],
  // Invoicing: finance runs it, the Employer follows along and answers objections, road authorities see their own
  ["GET", /^\/api\/okonomi$/, async (req, res) => {
    const u = requireUser(req, ["okonomi", "kontrol", "myn"]);
    const fakt = fakturaer(), stam = L.allStamdata(), intern = u.role !== "myn";
    send(res, 200, { idag: core.today(), fakturaer: visibleFakturaer(u, fakt), stamdata: intern ? stam : (stam[u.myndighed] ? { [u.myndighed]: stam[u.myndighed] } : {}),
      ventende: intern ? core.ikkeFaktureret(fakt, L.allCases()) : [] });
  }],
  ["POST", /^\/api\/fakturaer\/([^/]+)\/send$/, fakturaAction(["okonomi"], (u, p, f, fakt) => {
    const org = f.kreditFor ? fakt.find(x => x.nr === f.kreditFor) : null;
    return err(core.sendFaktura(f, { fakturanr: p.fakturanr, dato: p.dato }, fakWho(u), L.allStamdata()[f.myndighed] || null, org))
      || { save: org ? [f, org] : [f], audit: f.type === "kredit" ? "Kreditnota sendt" : "Faktura sendt", detail: `nr. ${f.sendt.fakturanr}, ${core.kr(core.fakturaTotal(f).inkl)}` };
  })],
  ["POST", /^\/api\/fakturaer\/([^/]+)\/betaling$/, fakturaAction(["okonomi"], (u, p, f) =>
    err(core.registrerBetaling(f, { dato: p.dato, beloeb: p.beloeb }, fakWho(u))) || { audit: "Betaling registreret", detail: `${core.kr(f.betalinger.at(-1).beloeb)} den ${f.betalinger.at(-1).dato}` })],
  ["POST", /^\/api\/fakturaer\/([^/]+)\/rykker$/, fakturaAction(["okonomi"], (u, p, f) =>
    err(core.registrerRykker(f, { dato: p.dato, note: p.note }, fakWho(u))) || { audit: "Rykker registreret", detail: p.dato })],
  ["POST", /^\/api\/fakturaer\/([^/]+)\/indsigelse$/, fakturaAction(["myn"], (u, p, f) =>
    err(core.indsigelse(f, { sag: String(p.sag || ""), tekst: p.tekst }, fakWho(u))) || { audit: "Indsigelse mod faktura", detail: f.indsigelser.at(-1).sagsnr })],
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
    L.saveStamdata(p.myndighed, { ...r.stam, opdateret: core.nowStamp(), af: fakWho(u) });
    L.audit(u, "Stamdata ændret", null, `${p.myndighed}: EAN ${r.stam.ean || "mangler"}`, clientIp(req));
    send(res, 200, { ok: true });
  }],
  ["GET", /^\/api\/audit$/, async (req, res) => {
    requireUser(req, ["kontrol", "okonomi"]);
    send(res, 200, { entries: db.prepare("SELECT ts, username AS user, action, sagsnr, detail FROM audit ORDER BY id DESC LIMIT 500").all() });
  }],
];

const server = http.createServer(async (req, res) => {
  securityHeaders(req, res);
  const url = new URL(req.url, "http://x");
  try {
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
      if (origin && new URL(origin).host !== req.headers.host) throw new HttpError(403, "Ugyldig oprindelse.");
    }
    for (const [method, re, fn] of routes) {
      const m = url.pathname.match(re);
      if (m && method === req.method) return await fn(req, res, ...m.slice(1).map(decodeURIComponent));
    }
    fail(res, 404, "Ukendt adresse.");
  } catch (e) {
    if (e instanceof HttpError) return fail(res, e.status, e.message);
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
