// Command line administration for the test server.
//   node admin.js add-user <brugernavn> --name "Navn" --role kontrol|lev|myn|okonomi --phone +4512345678 [--myndighed "Herlev Kommune"] [--password ...]
//   node admin.js list-users
//   node admin.js disable-user <brugernavn>     node admin.js enable-user <brugernavn>
//   node admin.js set-password <brugernavn> [--password ...]
//   node admin.js seed-demo                     example cases and one test user per role
//   node admin.js audit [--limit 50]
"use strict";
const crypto = require("node:crypto");
const readline = require("node:readline");
const L = require("./lib.js");
const { core, db } = L;

const [cmd, ...rest] = process.argv.slice(2);
const args = { _: [] };
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith("--")) args[rest[i].slice(2)] = rest[i + 1], i++;
  else args._.push(rest[i]);
}

// Asks for a password without showing it on screen
function askPassword(label) {
  return new Promise(ok => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = s => { if (s.includes(label)) process.stdout.write(s); };
    rl.question(label, pw => { rl.close(); process.stdout.write("\n"); ok(pw); });
  });
}
const strongPassword = () => crypto.randomBytes(12).toString("base64url");

const commands = {
  async "add-user"() {
    const username = args._[0];
    const password = args.password || await askPassword("Adgangskode (mindst 12 tegn): ");
    L.createUser({ username, name: args.name, role: args.role, phone: args.phone, myndighed: args.myndighed, password });
    L.audit(null, "Bruger oprettet (admin)", null, `${username} (${args.role})`);
    console.log(`Bruger ${username} oprettet.`);
  },
  "list-users"() {
    console.table(db.prepare(`SELECT ${L.USER_COLS} FROM users ORDER BY role, username`).all());
  },
  "disable-user"() {
    db.prepare("UPDATE users SET active = 0 WHERE username = ?").run(args._[0]);
    db.prepare("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE username = ?)").run(args._[0]);
    L.audit(null, "Bruger deaktiveret (admin)", null, args._[0]);
    console.log(`Bruger ${args._[0]} er deaktiveret og logget ud.`);
  },
  "enable-user"() {
    db.prepare("UPDATE users SET active = 1, failed = 0, locked_until = 0 WHERE username = ?").run(args._[0]);
    L.audit(null, "Bruger aktiveret (admin)", null, args._[0]);
    console.log(`Bruger ${args._[0]} er aktiv.`);
  },
  async "set-password"() {
    const password = args.password || await askPassword("Ny adgangskode (mindst 12 tegn): ");
    const bad = L.passwordProblem(password);
    if (bad) throw new Error(bad);
    const r = db.prepare("UPDATE users SET pw_hash = ?, failed = 0, locked_until = 0 WHERE username = ?").run(L.hashPassword(password), args._[0]);
    if (!r.changes) throw new Error("Brugeren findes ikke.");
    db.prepare("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE username = ?)").run(args._[0]);
    L.audit(null, "Adgangskode skiftet (admin)", null, args._[0]);
    console.log("Adgangskoden er skiftet.");
  },
  "seed-demo"() {
    if (db.prepare("SELECT COUNT(*) AS n FROM cases").get().n === 0) {
      JSON.parse(JSON.stringify(core.SEED)).map(core.initCase).forEach(L.saveCase);
      JSON.parse(JSON.stringify(core.SEED_REPORTS)).forEach(L.saveReport);
      JSON.parse(JSON.stringify(core.SEED_TILSYN)).forEach(L.saveTilsynRow);
      const fakt = core.seedFakturaer(L.allCases());
      fakt.forEach(L.saveFaktura);
      Object.entries(core.seedStamdata(fakt)).forEach(([m, d]) => L.saveStamdata(m, d));
      console.log(`${core.SEED.length} eksempelsager og ${core.SEED_REPORTS.length} fejlmeldinger lagt ind.`);
    } else console.log("Der er allerede sager i databasen. Eksempelsager springes over.");
    const demo = [
      { username: "bygherre", name: "Bygherre (test)", role: "kontrol", phone: "+4511111111" },
      { username: "its", name: "ITS Teknik (test)", role: "lev", phone: "+4522222222" },
      { username: "lyngby", name: "Lyngby-Taarbæk (test)", role: "myn", phone: "+4533333333", myndighed: "Lyngby-Taarbæk Kommune" },
      { username: "vejdir", name: "Vejdirektoratet (test)", role: "myn", phone: "+4544444444", myndighed: "Vejdirektoratet" },
      { username: "dtu", name: "DTU (test)", role: "myn", phone: "+4555555555", myndighed: "DTU" },
      { username: "letbane", name: "Hovedstadens Letbane (test)", role: "myn", phone: "+4566666666", myndighed: core.HL_MYN },
      { username: "okonomi", name: "HL Økonomi (test)", role: "okonomi", phone: "+4577777777" },
    ];
    const made = [];
    for (const u of demo) {
      if (db.prepare("SELECT 1 FROM users WHERE username = ?").get(u.username)) continue;
      const password = strongPassword();
      L.createUser({ ...u, password });
      made.push({ brugernavn: u.username, rolle: u.role, myndighed: u.myndighed || "", adgangskode: password });
    }
    if (made.length) { console.log("Testbrugere (adgangskoderne vises kun nu):"); console.table(made); }
    else console.log("Testbrugerne findes allerede.");
    L.audit(null, "Eksempeldata lagt ind (admin)", null, null);
  },
  audit() {
    console.table(db.prepare("SELECT ts, username, action, sagsnr, detail FROM audit ORDER BY id DESC LIMIT ?").all(+(args.limit || 50)));
  },
};

(async () => {
  if (!commands[cmd]) { console.log(require("node:fs").readFileSync(__filename, "utf8").split("\n").slice(1, 8).map(l => l.replace(/^\/\/ ?/, "")).join("\n")); process.exit(cmd ? 1 : 0); }
  try { await commands[cmd](); } catch (e) { console.error("Fejl: " + e.message); process.exit(1); }
})();