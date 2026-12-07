// Shared server pieces: database, passwords, users, cases, files and the audit log.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const core = require("../prototype/core.js");

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, "data"));
const FILE_DIR = path.join(DATA_DIR, "files");
fs.mkdirSync(FILE_DIR, { recursive: true, mode: 0o700 });

const db = new DatabaseSync(path.join(DATA_DIR, "signalservice.db"));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('kontrol', 'lev', 'myn', 'okonomi')), myndighed TEXT, phone TEXT NOT NULL,
    pw_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, failed INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mfa_ok INTEGER NOT NULL DEFAULT 0, code_hash TEXT, code_expires INTEGER, code_tries INTEGER NOT NULL DEFAULT 0,
    expires INTEGER NOT NULL, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS cases (id TEXT PRIMARY KEY, seq INTEGER NOT NULL, data TEXT NOT NULL, updated TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, created TEXT NOT NULL, data TEXT NOT NULL, updated TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS tilsyn (id TEXT PRIMARY KEY, created TEXT NOT NULL, data TEXT NOT NULL, updated TEXT NOT NULL);
  -- invoice drafts, invoices and credit notes to the road authorities, and their billing details
  CREATE TABLE IF NOT EXISTS fakturaer (id TEXT PRIMARY KEY, nr TEXT UNIQUE NOT NULL, data TEXT NOT NULL, updated TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS stamdata (myndighed TEXT PRIMARY KEY, data TEXT NOT NULL, updated TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL,
    uploaded_by INTEGER NOT NULL REFERENCES users(id), case_id TEXT, created TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY, ts TEXT NOT NULL, user_id INTEGER, username TEXT, action TEXT NOT NULL,
    case_id TEXT, sagsnr TEXT, detail TEXT, ip TEXT);
  -- the audit log is append-only
  CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
  CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
  -- INSERT OR REPLACE would remove an old row without the delete trigger: an insert may only add a new, higher id
  -- (an id the database assigns itself is -1 inside the trigger)
  DROP TRIGGER IF EXISTS audit_no_replace;
  DROP TRIGGER IF EXISTS audit_positive_id;
  CREATE TRIGGER audit_positive_id AFTER INSERT ON audit WHEN NEW.id <= 0 BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
  CREATE TRIGGER audit_no_replace BEFORE INSERT ON audit WHEN NEW.id IS NOT NULL AND NEW.id >= 0 AND NEW.id <= (SELECT COALESCE(MAX(id), 0) FROM audit) BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
`);
// Databases made before the finance role existed: rebuild the users table with the new role list
if (!/'okonomi'/.test(db.prepare("SELECT sql FROM sqlite_master WHERE name = 'users'").get().sql)) {
  db.exec("PRAGMA foreign_keys = OFF");
  db.exec("BEGIN IMMEDIATE");
  try {
    const sql = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'users'").get().sql
      .replace("CREATE TABLE users", "CREATE TABLE users_new").replace(/CHECK \(role IN \([^)]*\)\)/, "CHECK (role IN ('kontrol', 'lev', 'myn', 'okonomi'))");
    db.exec(sql);
    db.exec("INSERT INTO users_new SELECT * FROM users; DROP TABLE users; ALTER TABLE users_new RENAME TO users;");
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; } finally { db.exec("PRAGMA foreign_keys = ON"); }
}

// ---------- passwords ----------
const SCRYPT = { N: 16384, r: 8, p: 1, len: 64 };
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, SCRYPT.len, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ["scrypt", SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString("base64"), hash.toString("base64")].join("$");
}
function verifyPassword(pw, stored) {
  const [kind, N, r, p, salt, hash] = String(stored).split("$");
  if (kind !== "scrypt") return false;
  const want = Buffer.from(hash, "base64");
  const got = crypto.scryptSync(pw, Buffer.from(salt, "base64"), want.length, { N: +N, r: +r, p: +p });
  return crypto.timingSafeEqual(want, got);
}
const DUMMY_HASH = hashPassword(crypto.randomBytes(16).toString("hex"));
function passwordProblem(pw) {
  if (String(pw).length < 12) return "Adgangskoden skal være mindst 12 tegn.";
  return null;
}
const sha256 = s => crypto.createHash("sha256").update(s).digest("hex");

// ---------- users ----------
const USER_COLS = "id, username, name, role, myndighed, phone, active";
function createUser({ username, name, role, phone, myndighed, password }) {
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new Error("Brugernavn: 3-40 tegn, små bogstaver, tal, punktum, bindestreg eller understreg.");
  if (!["kontrol", "lev", "myn", "okonomi"].includes(role)) throw new Error("Rolle skal være kontrol, lev, myn eller okonomi.");
  if (role === "myn" && !core.MYNDIGHEDER.includes(myndighed)) throw new Error("Ukendt myndighed. Vælg en af: " + core.MYNDIGHEDER.join(", "));
  if (!/^\+?[0-9 ]{8,16}$/.test(phone || "")) throw new Error("Telefonnummer mangler eller er ugyldigt (fx +45 12 34 56 78).");
  const bad = passwordProblem(password);
  if (bad) throw new Error(bad);
  db.prepare("INSERT INTO users (username, name, role, myndighed, phone, pw_hash, created) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(username, name || username, role, role === "myn" ? myndighed : null, phone.replace(/ /g, ""), hashPassword(password), new Date().toISOString());
}
const getUser = id => db.prepare(`SELECT ${USER_COLS} FROM users WHERE id = ?`).get(id);
const publicUser = u => ({ id: u.id, username: u.username, name: u.name, role: u.role, myndighed: u.myndighed });

// ---------- audit ----------
function audit(user, action, c, detail, ip) {
  db.prepare("INSERT INTO audit (ts, user_id, username, action, case_id, sagsnr, detail, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(new Date().toISOString(), user?.id ?? null, user?.username ?? null, action, c?.id ?? null, c?.sagsnr ?? null, detail ?? null, ip ?? null);
}

// ---------- cases ----------
const toCase = r => { const c = core.initCase(JSON.parse(r.data)); c.rev = c.rev || 0; return c; };
const allCases = () => db.prepare("SELECT data FROM cases ORDER BY seq").all().map(toCase);
// Only the cases (or reports) whose stored data contains the text, e.g. a file id, so a permission check need not read them all
const casesWith = text => db.prepare("SELECT data FROM cases WHERE instr(data, ?) > 0 ORDER BY seq").all(String(text)).map(toCase);
// rev counts every stored change, so a decision made on an outdated page can be refused
const saveCase = c => { c.rev = (c.rev || 0) + 1; return saveRow(c); };
const saveRow = c => db.prepare("INSERT INTO cases (id, seq, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated = excluded.updated")
  .run(c.id, c.seq, JSON.stringify(c), new Date().toISOString());
// Fault reports made in AAMS by road authorities and the Employer
const allReports = () => db.prepare("SELECT data FROM reports ORDER BY created").all().map(r => JSON.parse(r.data));
const reportsWith = text => db.prepare("SELECT data FROM reports WHERE instr(data, ?) > 0 ORDER BY created").all(String(text)).map(r => JSON.parse(r.data));
const saveReport = r => db.prepare("INSERT INTO reports (id, created, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated = excluded.updated")
  .run(r.id, r.tid, JSON.stringify(r), new Date().toISOString());
// Inspections (tilsyn) made by the Employer
const allTilsyn = () => db.prepare("SELECT data FROM tilsyn ORDER BY created").all().map(r => JSON.parse(r.data));
const saveTilsynRow = t => db.prepare("INSERT INTO tilsyn (id, created, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated = excluded.updated")
  .run(t.id, t.oprettet, JSON.stringify(t), new Date().toISOString());
const deleteTilsyn = id => db.prepare("DELETE FROM tilsyn WHERE id = ?").run(id);
// Invoices to the road authorities and the billing details finance keeps per authority
const allFakturaer = () => db.prepare("SELECT data FROM fakturaer ORDER BY nr").all().map(r => JSON.parse(r.data));
const saveFaktura = f => db.prepare("INSERT INTO fakturaer (id, nr, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated = excluded.updated")
  .run(f.id, f.nr, JSON.stringify(f), new Date().toISOString());
const deleteFaktura = id => db.prepare("DELETE FROM fakturaer WHERE id = ? AND json_extract(data, '$.status') = 'kladde'").run(id);
const allStamdata = () => Object.fromEntries(db.prepare("SELECT myndighed, data FROM stamdata").all().map(r => [r.myndighed, JSON.parse(r.data)]));
const saveStamdata = (m, d) => db.prepare("INSERT INTO stamdata (myndighed, data, updated) VALUES (?, ?, ?) ON CONFLICT(myndighed) DO UPDATE SET data = excluded.data, updated = excluded.updated")
  .run(m, JSON.stringify(d), new Date().toISOString());
function tx(fn) {
  db.exec("BEGIN IMMEDIATE");
  try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; }
}

// ---------- files ----------
const FILE_TYPES = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", heic: "image/heic", eml: "message/rfc822", msg: "application/vnd.ms-outlook",
  txt: "text/plain", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", csv: "text/csv" };
const MAX_FILE = 10 * 1024 * 1024;
function cleanName(name) {
  // bidi controls (U+200E-200F, U+202A-202E, U+2066-2069) are removed, so "fil\u202Efdp.exe" cannot pose as another type
  const base = path.basename(String(name || "fil")).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/[\u0000-\u001f\u007f"\\/<>:|?*]/g, "_").trim().slice(0, 120);
  return base || "fil";
}
function storeFile(user, name, data) {
  const clean = cleanName(name);
  // a name needs a real extension after a dot: "pdf" or ".pdf" alone is not a pdf file
  const m = /\.([^.]+)$/.exec(clean), ext = m && m.index > 0 ? m[1].toLowerCase() : "";
  if (!Object.hasOwn(FILE_TYPES, ext)) throw new Error(`Filtypen .${ext} er ikke tilladt. Tilladt: ${Object.keys(FILE_TYPES).join(", ")}.`);
  const buf = Buffer.from(String(data || ""), "base64");
  if (!buf.length) throw new Error("Filen er tom.");
  if (buf.length > MAX_FILE) throw new Error("Filen er større end 10 MB.");
  const id = crypto.randomUUID();
  fs.writeFileSync(path.join(FILE_DIR, id), buf, { mode: 0o600 });
  db.prepare("INSERT INTO files (id, name, mime, size, sha256, uploaded_by, created) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(id, clean, FILE_TYPES[ext], buf.length, crypto.createHash("sha256").update(buf).digest("hex"), user.id, new Date().toISOString());
  return { id, name: clean };
}
const getFile = id => db.prepare("SELECT * FROM files WHERE id = ?").get(id);
// Uploads by a user that are not attached to anything yet: count and bytes
const pendingFiles = userId => db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM files WHERE uploaded_by = ? AND case_id IS NULL").get(userId);
const filePath = id => path.join(FILE_DIR, id.replace(/[^0-9a-f-]/gi, ""));

module.exports = { core, db, DATA_DIR, hashPassword, verifyPassword, DUMMY_HASH, passwordProblem, sha256, createUser, getUser, publicUser, audit,
  allCases, casesWith, saveCase, allReports, reportsWith, saveReport, allTilsyn, saveTilsynRow, deleteTilsyn,
  allFakturaer, saveFaktura, deleteFaktura, allStamdata, saveStamdata, tx, storeFile, getFile, pendingFiles, filePath, FILE_TYPES, USER_COLS };
