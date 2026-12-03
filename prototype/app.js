// ---------- STORAGE ----------
// Runs in two modes. "local": the clickable prototype, data in this browser only.
// "server": served by server/server.js, data, files and login on the server.
const KEY = "signalservice-portal-v12", KEY_R = "signalservice-reports-v12";
const fresh = () => JSON.parse(JSON.stringify(SEED));
const freshReports = () => JSON.parse(JSON.stringify(SEED_REPORTS));
const freshTilsyn = () => JSON.parse(JSON.stringify(SEED_TILSYN));
const readKey = (k, def) => { try { const r = localStorage.getItem(k); if (r) return JSON.parse(r); } catch (e) {} return def(); };
function save() { if (store.mode === "local") try { localStorage.setItem(KEY, JSON.stringify(cases)); localStorage.setItem(KEY_R, JSON.stringify(reports)); localStorage.setItem(KEY_T, JSON.stringify(tilsyn)); localStorage.setItem(KEY_F, JSON.stringify(fakturaer)); localStorage.setItem(KEY_S, JSON.stringify(stamdata)); } catch (e) {} }

class ApiError extends Error {}
async function api(method, url, body) {
  const r = await fetch(url, { method, credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Requested-With": "signalservice" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && store.user) { store.user = null; render(); }
  if (r.status === 409) try { await store.load(); } catch (e) {}
  if (!r.ok) { const e = new ApiError(j.error || `Serveren svarede ${r.status}.`); e.status = r.status; throw e; }
  return j;
}
const readBase64 = file => new Promise((ok, fail) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1] || ""); fr.onerror = () => fail(fr.error); fr.readAsDataURL(file); });
// Uploads files picked in the browser and swaps them for server references; locally only the name is kept
async function uploadFiles(list) {
  for (const f of list || []) {
    if (!f.blob) continue;
    if (store.mode === "server") {
      const j = await api("POST", "api/files", { name: f.name, type: f.blob.type || "", data: await readBase64(f.blob) });
      f.id = j.id; f.name = j.name;
    }
    delete f.blob;
  }
}
const plainFiles = list => (list || []).map(f => ({ id: f.id ?? null, name: f.name }));
const lineFiles = d => (d.linjer || []).flatMap(l => Object.values(l.filer || {}).flat());
const draftUploads = d => [...d.anmFiler, ...d.filer, ...lineFiles(d)];
const plainDraft = d => ({ ...d, anmFiler: plainFiles(d.anmFiler), filer: plainFiles(d.filer), nye: undefined,
  linjer: d.linjer.map(l => ({ ...l, filer: Object.fromEntries(Object.entries(l.filer || {}).map(([k, v]) => [k, plainFiles(v)])) })) });
const sameFile = (a, b) => (a.id ?? null) === (b.id ?? null) && a.name === b.name;

const store = {
  mode: "local", user: null,
  async init() {
    if (location.protocol.startsWith("http")) try {
      const r = await fetch("api/me", { credentials: "same-origin" });
      const j = await r.json();
      if (r.ok && j.user) { this.mode = "server"; this.user = j.user; }
      else if (r.status === 401 && j.login) this.mode = "server";
    } catch (e) { /* no server: browser prototype */ }
    if (this.mode === "server") cases = [];
  },
  snap: "",
  async load() { if (this.mode === "server" && this.user) { const j = await api("GET", "api/cases"); this.snap = JSON.stringify([j.cases, j.reports]); cases = j.cases.map(initCase); reports = (j.reports || []).map(initReport); tilsyn = j.tilsyn || []; await tilsynStore.overlay().catch(() => {}); await finStore.load(); hideStale(); } },
  local(res) { if (res.error) throw new ApiError(res.error); save(); return res.case || res.report; },
  rep(id) { return id ? reports.find(r => r.id === id) : null; },
  // mode "save" keeps the case in progress at ITS, "submit" sends it to control
  async create(d, mode) {
    await uploadFiles(draftUploads(d));
    if (this.mode === "local") { const c = this.local(createCase(cases, plainDraft(d), "n" + Date.now(), mode, this.rep(d.anm))); cases.unshift(c); save(); return c; }
    const j = await api("POST", "api/cases", { draft: plainDraft(d), mode }); await this.load(); return cases.find(c => c.id === j.id);
  },
  async update(c, d, mode) {
    await uploadFiles(draftUploads(d));
    if (this.mode === "local") return this.local(updateCase(cases, c, plainDraft(d), mode, this.rep(c.anm)));
    await api("POST", `api/cases/${encodeURIComponent(c.id)}/update`, { draft: plainDraft(d), mode, rev: c.rev }); await this.load(); return cases.find(x => x.id === c.id);
  },
  async resubmit(c, d) {
    await uploadFiles(draftUploads(d));
    if (this.mode === "local") { const old = allFiles(c); return this.local(resubmitCase(cases, c, plainDraft(d), draftUploads(d).filter(f => !old.some(o => sameFile(o, f))), this.rep(c.anm))); }
    await api("POST", `api/cases/${encodeURIComponent(c.id)}/resubmit`, { draft: plainDraft(d), rev: c.rev }); await this.load(); return cases.find(x => x.id === c.id);
  },
  async decide(c, p) {
    await uploadFiles(p.files);
    p = { ...p, files: plainFiles(p.files) };
    if (this.mode === "local") { const r = this.local(decideCase(c, p)); if (p.action === "undo") { fakturaVedFortryd(fakturaer, r, finStore.who(), newFid); save(); } return r; }
    await api("POST", `api/cases/${encodeURIComponent(c.id)}/decision`, { ...p, rev: c.rev }); await this.load(); return cases.find(x => x.id === c.id);
  },
  async sheet(ids) {
    if (this.mode === "local") { ids.forEach(id => markSheet(cases.find(c => c.id === id))); save(); return; }
    await api("POST", "api/sheet", { ids }); await this.load();
  },
  // Fault reports from road authorities and the Employer
  async createReport(d) {
    await uploadFiles(d.filer);
    const draft = { ...d, filer: plainFiles(d.filer) };
    if (this.mode === "local") { const r = this.local(createReport(reports, draft, { role: state.role, myndighed: state.myn }, "r" + Date.now())); reports.push(r); save(); return r; }
    const j = await api("POST", "api/reports", { draft }); await this.load(); return reports.find(r => r.id === j.id);
  },
  async openReport(r) {
    if (r.aabnet) return r;
    if (this.mode === "local") { openReport(r, LEV); save(); return r; }
    await api("POST", `api/reports/${encodeURIComponent(r.id)}/open`, {}); await this.load(); return reports.find(x => x.id === r.id);
  },
};

// ---------- HELPERS ----------
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// 24-hour time fields: the browser's own time input follows the computer's locale and can show AM/PM
const t24 = (id, val, attrs = "") => `<input type="text" id="${id}" class="t24" inputmode="numeric" maxlength="5" placeholder="tt:mm" autocomplete="off" value="${esc(val || "")}" ${attrs}>`;
// Date fields always show dd.mm.åååå; the browser's own calendar sits behind the small button
const dkInput = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? `${m[3]}.${m[2]}.${m[1]}` : ""; };
const parseDk = v => { const m = /^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/.exec(String(v || "").trim()); if (!m) return "";
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`, d = new Date(iso + "T00:00:00Z"); return !isNaN(d) && d.toISOString().slice(0, 10) === iso ? iso : ""; };
const d24 = (id, iso, attrs = "") => `<span class="d24"><input type="text" id="${id}" class="dtxt" inputmode="numeric" maxlength="10" placeholder="dd.mm.åååå" autocomplete="off" value="${dkInput(iso)}" ${attrs}>${attrs.includes("readonly") ? "" : `<input type="date" class="dpick" tabindex="-1" aria-label="Vælg dato i kalenderen" value="${esc(iso || "")}">`}</span>`;
const setDate = (id, iso) => { const el = document.getElementById(id); el.value = dkInput(iso); const pk = el.parentElement.querySelector(".dpick"); if (pk) pk.value = iso || ""; };
document.addEventListener("input", e => { const t = e.target; if (!t.classList?.contains("dtxt")) return; if (/^\d{8}$/.test(t.value)) t.value = `${t.value.slice(0, 2)}.${t.value.slice(2, 4)}.${t.value.slice(4)}`; const pk = t.parentElement.querySelector(".dpick"); if (pk) pk.value = parseDk(t.value); }, true);
document.addEventListener("focusout", e => { const t = e.target; if (t.classList?.contains("dtxt") && parseDk(t.value)) t.value = dkInput(parseDk(t.value)); }, true);
document.addEventListener("change", e => { const t = e.target; if (!t.classList?.contains("dpick")) return; e.stopPropagation(); const tx = t.parentElement.querySelector(".dtxt"); tx.value = dkInput(t.value); tx.dispatchEvent(new Event("input", { bubbles: true })); tx.dispatchEvent(new Event("change", { bubbles: true })); }, true);
const dt24 = (id, stamp) => { const [d, t] = (stamp || "").split(" "); return `<div class="dt24" id="${id}">${d24(id + "-d", d || "", 'aria-label="Dato"')}${t24(id + "-t", t || "", 'aria-label="Klokkeslæt"')}</div>`; };
const dtValue = id => { const raw = document.getElementById(id + "-d").value, d = parseDk(raw), t = document.getElementById(id + "-t").value; return raw || t ? `${d} ${t}` : ""; };
// Typing "1430" gives "14:30"; "930" becomes "09:30" when the field is left
document.addEventListener("input", e => { const t = e.target; if (!t.classList?.contains("t24")) return; const dg = t.value.replace(/\D/g, "").slice(0, 4), v = dg.length > 2 ? `${dg.slice(0, 2)}:${dg.slice(2)}` : dg; if (v !== t.value) t.value = v; }, true);
document.addEventListener("focusout", e => { const t = e.target; if (!t.classList?.contains("t24")) return; const dg = t.value.replace(/\D/g, "");
  const v = dg.length === 3 ? `0${dg[0]}:${dg.slice(1)}` : dg.length <= 2 && dg ? `${dg.padStart(2, "0")}:00` : t.value; if (v !== t.value) { t.value = v; t.dispatchEvent(new Event("input", { bubbles: true })); } }, true);
const dkTid = t => { const [d, h] = (t || "").split(" "); return `${dk(d)} kl. ${h || ""}`; };
const num = n => n.toLocaleString("da-DK");
const TODAY = today();
const STATUS_ICON = { igang: "◔", afventer: "●", retur: "↩", godkendt: "✓", delvis: "✓", afvist: "✕" };
const pill = s => `<span class="pill ${s}"><span aria-hidden="true">${STATUS_ICON[s]}</span> ${STATUS[s]}</span>`;
const fileExt = f => (fileRef(f).name.split(".").pop() || "").toLowerCase();
const fileChip = f => { const ext = fileExt(f), r = fileRef(f), label = `<span class="ext ${esc(ext)}">${esc(ext.toUpperCase().slice(0, 4))}</span>${esc(r.name)}`;
  return r.id && store.mode === "server" ? `<a href="api/files/${encodeURIComponent(r.id)}" class="filelink">${label}</a>` : label; };
const filesHtml = f => f.length ? `<ul class="files">${f.map(x => `<li>${fileChip(x)}</li>`).join("")}</ul>` : "";
// Small object icons in the Lightning manner (filled square with a white glyph)
const ICONS = {
  case: "M9 4h6a2 2 0 0 1 2 2v1h3a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a1 1 0 0 1 1-1h3V6a2 2 0 0 1 2-2zm0 3h6V6H9v1z",
  check: "M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5l8-3zm-1.2 13.2l5.6-5.6-1.4-1.4-4.2 4.2-2-2-1.4 1.4 3.4 3.4z",
  decision: "M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1.3 13.6l6-6-1.4-1.4-4.6 4.6-2.3-2.3-1.4 1.4 3.7 3.7z",
  sheet: "M3 4h18v16H3V4zm2 2v3h6V6H5zm8 0v3h6V6h-6zm-8 5v3h6v-3H5zm8 0v3h6v-3h-6zm-8 5v2h6v-2H5zm8 0v2h6v-2h-6z",
  pin: "M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zm0 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  tag: "M3 3h8l10 10-8 8L3 11V3zm4 2.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z",
  form: "M5 3h14v18H5V3zm3 4v2h8V7H8zm0 4v2h8v-2H8zm0 4v2h5v-2H8z",
  ready: "M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1.3 13.6l6-6-1.4-1.4-4.6 4.6-2.3-2.3-1.4 1.4 3.7 3.7z",
};
const ico = (name, lg) => `<span class="ico ico-${name}${lg ? " lg" : ""}" aria-hidden="true"><svg viewBox="0 0 24 24"><path fill-rule="evenodd" d="${ICONS[name]}"/></svg></span>`;

let cases = [], reports = [];

const LVL = { fejl: "Fejl", advarsel: "Advarsel", info: "Info", ok: "OK" };
const devHtml = ch => { const f = ch.filter(r => r.level === "fejl").length, a = ch.filter(r => r.level === "advarsel").length; return f || a ? `<span class="dev${f ? "" : " warn"}">⚠ ${[f ? `${f} fejl` : "", a ? `${a} ${a === 1 ? "advarsel" : "advarsler"}` : ""].filter(Boolean).join(" · ")}</span>` : `<span class="dev none">Ingen afvigelser</span>`; };
const checksHtml = ch => `<ul class="checks">${ch.map(r => `<li class="${r.level}"><span class="ic"></span><div><b><em class="lvl">${LVL[r.level]}</em>${esc(r.title)}</b><span>${esc(r.text)}</span></div></li>`).join("")}</ul>`;

// ---------- STATE ----------
// Filter state for a case list
const newFilter = fStatus => ({ fStatus, fType: [], fDev: false, sort: "ny", q: "", moreOpen: false });
const state = { tv: { view: "liste" }, touched: new Set(), rsel: null, rq: "", rview: "liste", rdraft: null, jled: false, pinfo: {}, anlSel: null, jtab: "komp", myn: "Lyngby-Taarbæk Kommune", msel: null, mf: newFilter(["godkendt"]), lf: newFilter(["retur", "igang", "afventer"]), rtab: "detaljer", fStatus: ["afventer", "retur", "igang"], fType: [], fDev: false, sort: "ny", moreOpen: false, q: "", role: "kontrol", tab: "overblik", selected: "c1", anlQuery: "", anlOpen: null, vtab: "anm", vsel: "c4", onlyNew: true, copyText: "", dec: {}, tried: false };
const app = document.getElementById("app");

function toast(msg) { const t = document.getElementById("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 2800); }
document.querySelectorAll("[data-role]").forEach(b => b.addEventListener("click", () => { state.role = b.dataset.role; state.fsel = null; state.fform = null; state.fins = null; render(); }));

function render() {
  const srv = store.mode === "server";
  document.getElementById("rolebox").hidden = srv;
  document.getElementById("userbox").hidden = !srv || !store.user;
  if (srv && !store.user) return renderLogin();
  if (srv) {
    state.role = store.user.role;
    if (store.user.role === "myn") state.myn = store.user.myndighed;
    document.getElementById("username").textContent = `${store.user.name} · ${{ kontrol: "Bygherre", lev: "ITS Teknik", myn: store.user.myndighed, okonomi: "Økonomi" }[store.user.role]}`;
  }
  document.querySelectorAll("[data-role]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.role === state.role)));
  ({ kontrol: renderKontrol, lev: renderLev, myn: renderMyn, okonomi: renderOkonomi })[state.role]();
}
// App navigation in the global header: items are [key, label, count, alert]
function setNav(items, current, attr, onPick) {
  const nav = document.getElementById("appnav");
  nav.innerHTML = items.map(([k, l, n, alert]) => `<button role="tab" data-${attr}="${k}" aria-selected="${current === k}">${l}${n != null ? `<span class="count${alert ? " alert" : ""}">${n}</span>` : ""}</button>`).join("");
  nav.querySelectorAll(`[data-${attr}]`).forEach(b => b.addEventListener("click", () => onPick(b.dataset[attr])));
}

function timelineHtml(c) {
  return `<ul class="timeline">${c.log.slice().reverse().map(e => `<li class="${e.fra === BYG ? "bygherre" : "lev"}"><span class="dot" aria-hidden="true">${e.fra === BYG ? "BH" : "ITS"}</span><div>
    <div class="meta"><b>${esc(e.handling)}</b> · ${esc(e.fra)} · ${dkTid(e.tid)}</div>
    ${e.tekst ? `<p>${esc(e.tekst)}</p>` : ""}${e.filer?.length ? `<div class="files">${filesHtml(e.filer)}</div>` : ""}</div></li>`).join("")}</ul>`;
}

// Highlights panel: title, badges, key fields and the status path
function recHeader(c, labels) {
  const a = ANL[c.anlaeg] || { navn: "Ukendt anlæg", kommune: "" };
  return `<div class="rec-h">${ico("case", true)}<div><div class="obj">Servicesag</div><h1>${esc(c.sagsnr)}</h1></div>
      <div class="badges"><span class="tag ${tyClass(c.type)}">${c.type}</span>${labels?.[c.status] ? `<span class="pill">${STATUS_ICON[c.status]} ${labels[c.status]}</span>` : pill(c.status)}</div></div>
    <dl class="hl">
      <div><dt>Anlæg</dt><dd><b>${esc(c.anlaeg)}</b> ${esc(a.navn)}</dd></div>
      <div><dt>Vejmyndighed</dt><dd>${esc(myndighed(c.anlaeg))}</dd></div>
      <div><dt>${c.anm ? "Fejlmeldt i AAMS" : "Fejl registreret"}</dt><dd>${dk(c.dato)} kl. ${esc(c.tid)}</dd></div>
      ${c.pub ? "" : `<div><dt>Responstid</dt><dd>${responsKort(c)}</dd></div>`}
      <div><dt>Anmeldt af</dt><dd>${esc(c.anmelder.type)}</dd></div>
      ${c.pub ? `<div><dt>Betales af</dt><dd>${esc(betalesAf(c))}</dd></div>` : `<div><dt>Faktureret</dt><dd class="big num">${kr(total(c))}</dd></div>`}
      <div><dt>${c.pub ? "Godkendt til betaling" : "Godkendt"}</dt><dd class="big num" ${isApproved(c) ? 'style="color:var(--success)"' : ""}>${isApproved(c) ? kr(approved(c)) : "–"}</dd></div>
    </dl>${c.pub ? "" : pathHtml(c)}`;
}
function pathHtml(c) {
  const cur = { igang: 0, afventer: 1, retur: 2 }[c.status] ?? 3;
  const returned = c.log.some(e => e.handling === "Sendt retur");
  const steps = ["I gang hos ITS", "Til kontrol", "Hos leverandør", DONE.includes(c.status) ? STATUS[c.status] : "Afgjort"];
  return `<ol class="path" aria-label="Sagens forløb">${steps.map((s, i) => {
    const cls = i === cur ? "cur" : i === 2 && !returned && c.status !== "retur" ? "skip" : i < cur ? "done" : "";
    return `<li class="${cls}" ${i === cur ? 'aria-current="step"' : ""}>${cls === "done" ? "✓ " : ""}${s}</li>`;
  }).join("")}</ol>`;
}
function detailsHtml(c) {
  const a = ANL[c.anlaeg] || { navn: "", kommune: "" };
  const f = (label, value, wide) => `<div class="${wide ? "wide" : ""}"><dt>${label}</dt><dd>${value || "–"}</dd></div>`;
  const r = c.anm && !c.pub ? reports.find(x => x.id === c.anm) : null;
  return `<h3 class="sec-title">Anmeldelse</h3>
    ${c.anm && !c.pub ? `<p class="note" style="margin:0 0 10px">Fejlmeldt i AAMS${r ? ` som <b>${esc(r.nr)}</b>${r.lokalitet ? `, ${esc(r.lokalitet)}` : ""}` : ""}. Tidspunktet for fejlmeldingen er sat af systemet.</p>` : ""}
    <dl class="fields">
      ${f("Anmeldt af", esc(c.anmelder.type))}${f("Navn og evt. afdeling", esc(c.anmelder.navn))}
      ${c.levRef && !c.pub ? f("ITS' egen reference", esc(c.levRef)) + "<div></div>" : ""}
      ${f("Anmelders reference", esc(c.anmelder.ref))}${f("Sagstype", `<span class="tag ${tyClass(c.type)}">${c.type}</span>`)}
      ${c.anmelder.type === "OCC" && !c.pub ? f("Anmeldt til Siemens Customer Support", esc(c.anmelder.siemens) + (c.anmelder.siemensRef ? ` (${esc(c.anmelder.siemensRef)})` : "")) + "<div></div>" : ""}
      ${f("Beskrivelse af anmeldelsen", esc(c.anmeldelse), true)}
    </dl>
    ${c.pub ? "" : responsHtml(c, f)}
    <h3 class="sec-title">Udført arbejde</h3>
    <dl class="fields">
      ${f("Fejl registreret", `${dk(c.dato)} kl. ${esc(c.tid)} (${WEEKDAYS[weekday(c.dato)]})`)}${f("Tekniker", esc(c.tekniker))}
      ${f("Anlæg", `${esc(c.anlaeg)} ${esc(a.navn)}`)}${f("Vejmyndighed", esc(myndighed(c.anlaeg)))}
      ${f("Beskrivelse af arbejdet", esc(c.arbejde), true)}
    </dl>`;
}
// Appendix A: failure class, deadlines and whether they were met
const okChip = (sent, aftale) => sent > 0 ? `<span class="pill ${aftale ? "" : "late"}">${fmtMin(sent)} for sent${aftale ? " (kan være aftalt)" : ""}</span>` : `<span class="pill gar-on">Overholdt</span>`;
function responsHtml(c, f) {
  const rt = responsTid(c);
  const tider = `${f("Arbejde startet", c.start ? dkStamp(c.start) : "")}${f("Arbejde afsluttet", c.slut ? dkStamp(c.slut) : "")}`;
  const aams = c.anm ? `${f("Fejlen observeret", c.observeret ? dkStamp(c.observeret) : "")}${f("Fejlmeldingen åbnet af ITS", c.aabnet ? dkStamp(c.aabnet) : "")}` : "";
  if (!rt) return `<h3 class="sec-title">Tidsforløb</h3><dl class="fields">${aams}${tider}${c.start && c.slut ? f("Varighed", fmtMin(stampDiff(c.start, c.slut))) : ""}</dl>`;
  const klasseTxt = rt.klasse ? klasseNavn(rt.klasse) + (rt.flere ? ` <small class="hint">(${rt.valgt ? "valgt ved tilsyn" : `strengeste af ${rt.muligeKlasser.map(k => klasseNavn(k).replace(/^Klasse \d · /, "")).join(" og ")}, indtil andet vælges ved tilsyn`})</small>` : "") : "Efter aftale";
  return `<h3 class="sec-title">Fejltype og responstid (Appendix A)</h3>
    <dl class="fields">
      ${f("Anlægsdel", esc(rt.f.omraade))}${f("Fejltype", `${esc(rt.f.id)} · ${esc(rt.f.situation)}${rt.f.en ? `<br><small class="hint" lang="en">${esc(rt.f.en.situation)}</small>` : ""}`)}
      ${f("Fejlklasse", klasseTxt)}${f(c.anm ? "Fejlmeldt i AAMS" : "Fejl registreret", dkStamp(rt.reg))}
      ${aams}
      ${f("Responsfrist (arbejde startet)", rt.respFrist ? dkStamp(rt.respFrist) : "Efter aftale")}${f("Arbejde startet", c.start ? `${dkStamp(c.start)} · responstid ${fmtMin(rt.respons)} ${rt.respFrist ? okChip(rt.respSent, rt.aftale) : ""}` : "")}
      ${f("Arbejde afsluttet", c.slut ? `${dkStamp(c.slut)} · varighed ${fmtMin(rt.varighed)}` : "")}${f("Afsluttet inden for responstiden", rt.respFrist && c.slut ? `${rt.faerdigSent > 0 ? `Nej, ${fmtMin(rt.faerdigSent)} efter` : "Ja"} <small class="hint">(oplysning: kræves kun ved fejl til fare eller med påvirkning af letbaneprioriteringen)</small>` : "")}
    </dl>`;
}
const stampDiff = (a, b) => { const m = st => { const [d, t] = st.split(" "); const [h, mi] = t.split(":").map(Number); return dayNo(d) * 1440 + h * 60 + mi; }; return m(b) - m(a); };
const responsKort = c => { const rt = responsTid(c); if (!rt || !rt.respFrist || rt.respons == null) return "–"; return `${fmtMin(rt.respons)}${rt.respSent > 0 ? ` <span class="dev${rt.aftale ? " warn" : ""}">⚠ ${fmtMin(rt.respSent)} for sent</span>` : " ✓"}`; };

function docsHtml(c) {
  const anm = c.anmFiler || [];
  return `<h3 class="sec-title">Dokumentation for anmeldelsen (${anm.length})</h3>
    ${filesHtml(anm) || `<p style="margin:0;color:var(--muted)">${NO_ANM_DOC.includes(c.type) ? "Ikke påkrævet ved " + c.type.toLowerCase() + "." : "Ingen filer."}</p>`}
    ${c.linjer.some(l => Object.values(l.filer || {}).flat().length) ? `<h3 class="sec-title">Dokumentation pr. post</h3>
      <dl class="fields">${c.linjer.filter(l => Object.values(l.filer || {}).flat().length).map(l => `<div class="wide"><dt>${esc(l.post)} ${esc(POST[l.post]?.tekst || "")}</dt><dd>${lineFilesHtml(l)}</dd></div>`).join("")}</dl>` : ""}
    <h3 class="sec-title">Dokumentation for udført arbejde (${c.filer.length})</h3>
    ${filesHtml(c.filer) || `<p class="${c.linjer.some(l => dokKrav(l.post).filer.length) ? "hint" : "err"}" style="margin:0">Ingen filer.</p>`}`;
}
// Documentation on one invoice line: pole numbers, cable route, direction, serial numbers and files
const lineFilesHtml = l => Object.entries(l.filer || {}).filter(([, v]) => v.length).map(([k, v]) => `<div class="ldoc"><span>${esc(FILTYPER[k] || k)}:</span>${filesHtml(v)}</div>`).join("");
function lineDocHtml(l) {
  const d = l.dok || {}, bits = [];
  if (d.master?.some(Boolean)) bits.push(`Mast ${d.master.filter(Boolean).map(esc).join(", ")}`);
  if (d.fra || d.til) bits.push(`Fra mast ${esc(d.fra || "?")} til mast ${esc(d.til || "?")}`);
  if (d.retning) bits.push(`Retning: ${esc(d.retning)}`);
  if (d.snGl || d.snNy) bits.push(`SN defekt ${esc(d.snGl || "–")} · SN ny ${esc(d.snNy || "–")}`);
  const nf = Object.values(l.filer || {}).flat().length;
  return bits.length || nf ? `<span class="ldoc-sum">${[...bits, nf ? `${nf} ${nf === 1 ? "fil" : "filer"}` : ""].filter(Boolean).join(" · ")}</span>` : "";
}
// The estimate ITS made before the work, next to what was billed
function estimatHtml(c) {
  if (!c.estimat?.length) return "";
  const sum = c.estimat.reduce((t, l) => t + lineSum(l), 0);
  const posts = [...new Set([...c.estimat.map(l => l.post), ...c.linjer.map(l => l.post)])];
  const q = (list, p) => list.filter(l => l.post === p).reduce((t, l) => t + l.antal, 0);
  return `<h3 class="sec-title">Anslåede arbejder og materiel (estimat)</h3>
    <div class="tbl-wrap"><table><thead><tr><th>Post</th><th>Tekst</th><th class="r">Anslået</th><th class="r">Faktureret</th></tr></thead>
    <tbody>${posts.map(p => `<tr><td class="mono">${esc(p)}</td><td>${esc(POST[p]?.tekst || "")}</td><td class="r num">${num(q(c.estimat, p))} ${esc(POST[p]?.enhed || "")}</td><td class="r num">${num(q(c.linjer, p))} ${esc(POST[p]?.enhed || "")}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td colspan="2">I alt ekskl. moms</td><td class="r num">${kr(sum)}</td><td class="r num">${kr(total(c))}</td></tr></tfoot></table></div>
    <p class="hint" style="margin:6px 0 0">Estimatet er til orientering og skal ikke godkendes.</p>`;
}
// Record tabs: invoice, details, documents, history
function recTabs(c, dec) {
  const tabs = [["detaljer", "Detaljer"], ["faktura", `Faktura (${c.linjer.length})`], ["komp", `Komponenter (${(c.udskiftninger || []).length})`], ["dok", `Dokumenter (${allFiles(c).length})`], ["historik", `Historik (${c.log.length})`]]
    .filter(([k]) => !(c.pub && (k === "historik" || k === "komp")));
  const t = tabs.some(([k]) => k === state.rtab) ? state.rtab : tabs[0][0];
  const body = {
    faktura: () => `${dec ? `<p class="hint" style="margin:0">Fjern fluebenet for at afvise en post, eller ret det godkendte antal. Skriv en kommentar til leverandøren i begge tilfælde.</p>` : ""}<div id="lines-box">${linesHtml(c, dec)}</div>${c.pub ? "" : estimatHtml(c)}`,
    detaljer: () => detailsHtml(c), dok: () => docsHtml(c), historik: () => timelineHtml(c),
    komp: () => (c.udskiftninger || []).length ? udskHtml(c) : `<p class="hint" style="margin:0">Der er ikke registreret udskiftede komponenter på sagen.</p>`,
  }[t]();
  return `<div class="rtabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-rtab="${k}" aria-selected="${t === k}">${l}</button>`).join("")}</div><div class="rtab-b">${body}</div>`;
}
// Component helpers for the screens
const ktNavn = t => KTYPE[t]?.navn || t;
const garantiChip = (k, dato) => k.brugt ? `<span class="pill">Brugt · ${k.restLevetid || "?"} år restlevetid</span>`
  : underGaranti(k, dato) ? `<span class="pill gar-on">Garanti til ${dk(k.garantiTil)}</span>` : `<span class="pill gar-off">Udløbet ${dk(k.garantiTil)}</span>`;
const bars = (rows, max) => `<ul class="bars">${rows.map(([label, n, extra]) => `<li><span class="bl">${label}</span><span class="bt"><i style="width:${max ? Math.max(2, n / max * 100) : 0}%"></i></span><span class="bn num">${n}${extra ? ` <small>${extra}</small>` : ""}</span></li>`).join("")}</ul>`;
// Links to cases and junctions from anywhere in the controller's views
function bindJumps(root) {
  root.querySelectorAll("[data-goto]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); state.tab = "sager"; reveal(cases.find(x => x.id === b.dataset.goto)); render(); window.scrollTo(0, 0); }));
  root.querySelectorAll("[data-junc]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); state.tab = "anlaeg"; state.anlSel = b.dataset.junc; state.jtab = "komp"; render(); window.scrollTo(0, 0); }));
}
// Replaced components on a case, with the state of each removed part just before the case
function udskHtml(c) {
  const reg = register(cases, c);
  return `<div class="tbl-wrap"><table>
    <thead><tr><th>Komponent</th><th>Fjernet</th><th>Holdt</th><th>Garanti ved fejl</th><th>Årsag</th><th>Ny komponent</th></tr></thead>
    <tbody>${c.udskiftninger.map(u => { const k = reg.get(u.fjern); return `<tr>
      <td><b>${esc(ktNavn(u.type))}</b><br><small class="hint">${esc(k?.pos || u.fjern)}</small></td>
      <td>${k ? `${k.serie ? `SN ${esc(k.serie)}` : "Uden serienr."}<br><small class="hint">installeret ${dk(k.installeret)}</small>` : "–"}</td>
      <td class="num">${k ? fmtAge(monthsBetween(k.installeret, c.dato)) : "–"}</td>
      <td>${k ? garantiChip(k, c.dato) : "–"}</td>
      <td>${esc(u.aarsag)}</td>
      <td>${u.serie ? `SN ${esc(u.serie)}` : "Uden serienr."}<br><small class="hint">${u.brugt ? `brugt, ${esc(u.restLevetid)} år restlevetid` : `ny, garanti til ${dk(addMonths(c.dato, KTYPE[u.type]?.garanti || 0))}`}</small></td></tr>`; }).join("")}</tbody>
  </table></div>${state.role === "kontrol" ? `<button class="btn link" data-junc="${esc(c.anlaeg)}">Se komponenter og fejlhistorik for ${esc(c.anlaeg)} →</button>` : ""}`;
}

function bindRtabs(root) { root.querySelectorAll("[data-rtab]").forEach(b => b.addEventListener("click", () => { state.rtab = b.dataset.rtab; render(); })); }

// Invoice lines. In decide mode each line gets an accept checkbox and an approved quantity.
const decLine = (dec, l, i) => ({ rej: !dec.acc[i] || dec.qty[i] === 0, adj: dec.acc[i] && dec.qty[i] !== 0 && dec.qty[i] !== l.antal });
const decSum = (c, dec) => c.linjer.reduce((s, l, i) => s + (decLine(dec, l, i).rej ? 0 : Math.round(dec.qty[i] * l.pris * 100) / 100), 0);
function linesHtml(c, dec) {
  const decide = !!dec;
  const fund = state.role === "kontrol" && !c.pub ? runChecks(c, cases).filter(r => r.poster.length && r.level !== "info") : [];
  const flag = l => fund.filter(r => r.poster.includes(l.post)).map(r => `<span class="lflag ${r.level}">⚠ ${esc(r.title)}</span>`).join("");
  const rows = c.linjer.map((l, i) => {
    const p = POST[l.post];
    const st = decide ? decLine(dec, l, i) : { rej: !!l.afvist, adj: l.gAntal != null };
    const note = decide ? "" : l.afvist ? `<span class="why">Afvist${l.komm ? ": " + esc(l.komm) : ""}</span>` : l.gAntal != null ? `<span class="adj">Antal justeret fra ${num(l.antal)} til ${num(l.gAntal)}${l.komm ? ": " + esc(l.komm) : ""}</span>` : l.komm ? `<span class="adj" style="color:var(--muted)">${esc(l.komm)}</span>` : "";
    const comment = decide && (st.rej || st.adj || dec.why[i]) ? `<textarea class="line-comment" id="why-${i}" data-why="${i}" rows="1" placeholder="${st.rej ? "Hvorfor afvises posten?" : st.adj ? "Hvorfor justeres antallet?" : "Kommentar til posten"}" aria-label="Kommentar til post ${l.post}">${esc(dec.why[i])}</textarea>` : "";
    const qtyCell = decide
      ? `<td class="r q"><input type="number" min="0" max="${l.antal}" step="any" id="qty-${i}" data-qty="${i}" value="${dec.qty[i]}" ${dec.acc[i] ? "" : "disabled"} aria-label="Godkendt antal post ${l.post}"></td>`
      : `<td class="r num">${st.adj && !st.rej ? `<s style="color:var(--muted)">${num(l.antal)}</s> ${num(l.gAntal)}` : num(l.antal)} ${esc(p?.enhed || "")}</td>`;
    const amount = decide ? (st.rej ? 0 : Math.round(dec.qty[i] * l.pris * 100) / 100) : (c.status === "godkendt" || c.status === "delvis" ? lineApproved(l) : lineSum(l));
    return `<tr class="${st.rej ? "rej" : st.adj ? "adjr" : ""}">
      ${decide ? `<td class="acc"><input type="checkbox" id="acc-${i}" data-acc="${i}" ${dec.acc[i] ? "checked" : ""} aria-label="Godkend post ${l.post}"></td>` : ""}
      <td class="mono">${esc(l.post)}</td>
      <td class="txt"><span class="ptxt">${esc(p?.tekst || "Ukendt post")}</span>${lineDocHtml(l)}${flag(l) ? `<span style="display:block">${flag(l)}</span>` : ""}${note}${comment}</td>
      ${decide ? `<td class="r num">${num(l.antal)} ${esc(p?.enhed || "")}</td>` : ""}
      ${qtyCell}
      <td class="r num">${kr(l.pris)}</td>
      <td class="r num" id="lsum-${i}">${kr(amount)}</td></tr>`;
  }).join("");
  const appr = decide ? decSum(c, dec) : approved(c);
  const showAppr = decide || c.status === "godkendt" || c.status === "delvis";
  const cols = decide ? 6 : 4;
  return `<div class="tbl-wrap"><table>
    <thead><tr>${decide ? `<th class="acc" title="Godkend">✓</th>` : ""}<th>Post</th><th>Tekst</th>${decide ? `<th class="r">Faktureret</th><th class="r">Godkendt antal</th>` : `<th class="r">Antal</th>`}<th class="r">Pris</th><th class="r">Beløb</th></tr></thead>
    <tbody>${rows}</tbody>
    <tfoot>${c.pub ? `<tr class="ok"><td colspan="${cols}">Godkendt til betaling ekskl. moms</td><td class="r num">${kr(total(c))}</td></tr>` : `<tr><td colspan="${cols}">Faktureret ekskl. moms</td><td class="r num">${kr(total(c))}</td></tr>
      ${showAppr ? `<tr class="ok"><td colspan="${cols}">Godkendt</td><td class="r num" id="appr-sum">${kr(appr)}</td></tr>` : ""}`}</tfoot>
  </table></div>`;
}

// ---------- CONTROL VIEW ----------
const STATUS_ORDER = ["afventer", "retur", "igang", "godkendt", "delvis", "afvist"];
// Quick views: each is a set of statuses
const PRESETS = [["open", "Åbne sager", ["afventer", "retur", "igang"]], ["kontrol", "Til kontrol", ["afventer"]], ["retur", "Hos leverandør", ["retur"]], ["igang", "I gang hos ITS", ["igang"]],
  ["godk", "Godkendte", ["godkendt", "delvis"]], ["afvist", "Afviste", ["afvist"]], ["alle", "Alle sager", STATUS_ORDER]];
const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
const activePreset = () => PRESETS.find(([, , st]) => sameSet(st, state.fStatus));
// Make sure a case shows up in the list after jumping to it
function reveal(c, f = state, key = "selected") {
  if (!f.fStatus.includes(c.status)) f.fStatus = [...f.fStatus, c.status];
  if (f.fType.length && !f.fType.includes(c.type)) f.fType = [];
  f.fDev = false; f.q = ""; state[key] = c.id;
}
// ITS Teknik sees the same statuses from their side: returned cases need their action
const LEV_ORDER = ["retur", "igang", "afventer", "godkendt", "delvis", "afvist"];
const LEV_LABEL = { retur: "Sendt retur", igang: "I gang", afventer: "Til kontrol hos bygherren" };
const LEV_PRESETS = [["handling", "Kræver handling", ["retur", "igang"]], ["open", "Åbne sager", ["retur", "igang", "afventer"]], ["kontrol", "Til kontrol hos bygherren", ["afventer"]],
  ["godk", "Godkendte", ["godkendt", "delvis"]], ["afvist", "Afviste", ["afvist"]], ["alle", "Alle sager", LEV_ORDER]];

// Case list with a view dropdown and search, grouped by status. f holds the filter state;
// o: presets, order, labels, showDev, selKey, defaults, obj. Returns the markup and a binder.
function listPane(enriched, f, o) {
  const q = f.q.trim().toLowerCase();
  const match = e => !q || [e.c.sagsnr, e.c.levRef, e.c.anlaeg, ANL[e.c.anlaeg]?.navn, e.c.type, e.c.anmeldelse, e.c.tekniker].join(" ").toLowerCase().includes(q);
  const base = enriched.filter(e => match(e) && (!f.fType.length || f.fType.includes(e.c.type)) && (!f.fDev || worst(e.checks) !== "ok"));
  const list = base.filter(e => f.fStatus.includes(e.c.status));
  const sorters = { ny: (a, b) => b.c.dato.localeCompare(a.c.dato), gl: (a, b) => a.c.dato.localeCompare(b.c.dato), kr: (a, b) => total(b.c) - total(a.c) };
  const groups = o.order.map(st => [st, list.filter(e => e.c.status === st).sort(sorters[f.sort])]).filter(([, g]) => g.length);
  if (!list.some(e => e.c.id === state[o.selKey])) state[o.selKey] = groups[0]?.[1][0]?.c.id || null;
  const preset = o.presets.find(([, , st]) => sameSet(st, f.fStatus));
  const label = st => o.labels?.[st] ? `<span class="pill">${STATUS_ICON[st]} ${o.labels[st]}</span>` : pill(st);
  const row = ({ c, checks }) => `<li><button class="qrow ${tyClass(c.type)}" data-pick="${c.id}" aria-current="${c.id === state[o.selKey]}">
      <div class="qmain"><div class="qtop"><span class="sag">${esc(c.sagsnr)}</span></div>
        <div class="qsub">${esc(c.anlaeg)} · ${esc(ANL[c.anlaeg]?.navn)}</div>
        <div class="qmeta"><span class="tag ${tyClass(c.type)}">${c.type}</span><span>${dk(c.dato)}</span>${o.showDev && c.status === "afventer" && worst(checks) !== "ok" ? devHtml(checks) : ""}${o.showDev && c.status === "afventer" ? tilsynChip(c, true) : ""}</div></div>
      <div class="qright"><span class="num">${kr(total(c))}</span>${isApproved(c) && !c.pub ? `<small class="num">${kr(approved(c))} godk.</small>` : ""}</div></button></li>`;
  const html = `<section class="card listpane" aria-label="${o.obj}">
        <div class="lv-h">
          <div class="lv-title">${ico("case")}<div style="min-width:0;flex:1"><div class="obj">${o.obj} · ${list.length} ${list.length === 1 ? "sag" : "sager"}</div>
            <select id="lv" aria-label="Vælg visning">${o.presets.map(([k, l, st]) => `<option value="${k}" ${preset?.[0] === k ? "selected" : ""}>${l} (${base.filter(e => st.includes(e.c.status)).length})</option>`).join("")}${preset ? "" : `<option value="" selected>Tilpasset visning (${list.length})</option>`}</select></div></div>
          <div class="lv-tools">
            <input type="search" id="case-q" placeholder="Søg sag, anlæg eller vej" value="${esc(f.q)}" aria-label="Søg i sager">
          </div>
        </div>
        <ul class="queue">
          ${groups.map(([st, g]) => `<li class="grp"><span>${label(st)}</span><span class="n">${g.length} ${g.length === 1 ? "sag" : "sager"} · ${kr(g.reduce((s, e) => s + (isApproved(e.c) ? approved(e.c) : total(e.c)), 0))}</span></li>${g.map(row).join("")}`).join("") || `<li class="empty">Ingen sager matcher filtrene.</li>`}
        </ul>
      </section>`;
  const bind = (root, again, detailId) => {
    document.getElementById("lv").addEventListener("change", e => { const p = o.presets.find(x => x[0] === e.target.value); if (p) { f.fStatus = p[2].slice(); render(); } });
    const qi = document.getElementById("case-q");
    qi.addEventListener("input", () => { f.q = qi.value; again(); const n = document.getElementById("case-q"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
    root.querySelectorAll("[data-pick]").forEach(b => b.addEventListener("click", () => { state[o.selKey] = b.dataset.pick; render(); if (window.innerWidth < 900) document.getElementById(detailId)?.scrollIntoView({ behavior: "smooth" }); }));
  };
  return { html, bind, sel: enriched.find(e => e.c.id === state[o.selKey]) };
}
function renderKontrol() {
  const enriched = cases.map(c => ({ c, checks: runChecks(c, cases) }));
  const pend = enriched.filter(e => e.c.status === "afventer").length;
  const sheet = cases.filter(sheetPending).length;
  const nyeAnm = reports.filter(r => !r.sag).length;
  const tilsynMangler = cases.filter(c => c.status === "afventer" && !tilsynFor(c).length).length;
  setNav([["overblik", "Overblik"], ["sager", "Sager", pend], ["anm", "Fejlmeldinger", nyeAnm || null], ["tilsyn", "Tilsyn", tilsynMangler || null], ["regneark", "Regneark", sheet, sheet > 0], ["fakturering", "Fakturering", fakturaer.reduce((t, f) => t + f.indsigelser.filter(i => !i.svar).length, 0) || null, true], ["anlaeg", "Anlæg"], ["komp", "Komponenter"], ["tilbud", "Tilbudsliste"], ...(store.mode === "server" ? [["log", "Revisionslog"]] : [])], state.tab, "tab", k => { if (k === "tilsyn" && state.tab === "tilsyn") { state.tv.view = "liste"; state.tv.d = null; } state.tab = k; state.fsel = null; state.fform = null; if (k === "anlaeg") state.anlSel = null; if (k === "anm") state.rview = "liste"; render(); });
  app.innerHTML = `<div id="tabbody"></div>`;
  const body = document.getElementById("tabbody");
  ({ overblik: () => renderOverblik(body), sager: () => renderSager(body, enriched), anm: () => renderReports(body, "kontrol"), tilsyn: () => renderTilsyn(body), regneark: () => renderRegneark(body), fakturering: () => renderFakturering(body), anlaeg: () => state.anlSel ? renderJunction(body, state.anlSel) : state.anlView === "eftersyn" ? renderEftersyn(body) : renderAnlaeg(body), komp: () => renderKomponenter(body), tilbud: () => renderTilbud(body), log: () => renderAudit(body) })[state.tab]();
}

// ---------- OVERVIEW ----------
// Key figures and two charts for the last 12 months. Form: stat tiles for single headline numbers,
// stacked columns for a part-to-whole over time (two series, legend plus hover and a table view).
const MND = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const niceMax = n => { if (n <= 5) return Math.max(1, Math.ceil(n)); const p = 10 ** Math.floor(Math.log10(n)), f = n / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
const kort = n => n >= 1e6 ? `${(n / 1e6).toLocaleString("da-DK", { maximumFractionDigits: 1 })} mio.` : num(Math.round(n));
function stackChart(months, series, fmt, enhed) {
  const tot = months.map((_, i) => series.reduce((t, x) => t + x.vals[i], 0)), max = niceMax(Math.max(...tot, 1)), H = 150;
  const iMax = tot.indexOf(Math.max(...tot)), iLast = tot.map((v, i) => v ? i : -1).filter(i => i >= 0).pop();
  const cols = months.map((m, i) => {
    const segs = series.map((x, k) => ({ k, v: x.vals[i] })).filter(x => x.v > 0);
    const tip = `${MND[+m.slice(5) - 1]} ${m.slice(0, 4)}\n${series.map(x => `${x.navn}: ${fmt(x.vals[i])}`).join("\n")}`;
    return `<div class="vcol" tabindex="0" style="height:${H + 20}px" data-tip="${esc(tip)}" aria-label="${esc(tip.replace(/\n/g, ", "))}">${tot[i] && (i === iMax || i === iLast) ? `<span class="vlab">${fmt(tot[i])}</span>` : ""}
      <div class="vstack">${segs.map((x, j) => `<i class="vseg s${x.k + 1}${j === segs.length - 1 ? " top" : ""}" style="height:${Math.max(2, x.v / max * H)}px"></i>`).join("")}</div></div>`;
  }).join("");
  return `<div class="viz"><div class="vlegend">${series.map((x, k) => `<span><i style="background:var(--s${k + 1})"></i>${esc(x.navn)}</span>`).join("")}</div>
    <div class="vplot"><div class="vy" style="height:${H + 20}px"><span style="top:20px">${fmt(max)}</span><span style="top:${20 + H / 2}px">${fmt(max / 2)}</span><span style="top:${20 + H}px">0</span></div>
      <div class="vcols" style="height:${H + 20}px;background-position:0 20px;background-size:100% ${H / 2}px">${cols}</div></div>
    <div class="vx"><span></span><div>${months.map(m => `<span>${MND[+m.slice(5) - 1]}${m.slice(5) === "01" ? `<br>${m.slice(0, 4)}` : ""}</span>`).join("")}</div></div>
    <details><summary>Vis som tabel</summary><div class="tbl-wrap"><table><thead><tr><th>Måned</th>${series.map(x => `<th class="r">${esc(x.navn)}${enhed ? ` (${enhed})` : ""}</th>`).join("")}</tr></thead>
      <tbody>${months.map((m, i) => `<tr><td>${MND[+m.slice(5) - 1]} ${m.slice(0, 4)}</td>${series.map(x => `<td class="r num">${num(Math.round(x.vals[i]))}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details></div>`;
}
function bindTips(root) {
  let tip = document.getElementById("viztip");
  if (!tip) { tip = document.createElement("div"); tip.id = "viztip"; tip.className = "viztip"; tip.hidden = true; document.body.appendChild(tip); }
  const show = el => { const r = el.getBoundingClientRect(); tip.textContent = el.dataset.tip; tip.hidden = false; const w = tip.offsetWidth;
    tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px"; tip.style.top = Math.max(8, r.top - tip.offsetHeight - 6) + "px"; };
  root.querySelectorAll("[data-tip]").forEach(el => { el.addEventListener("mouseenter", () => show(el)); el.addEventListener("focus", () => show(el));
    el.addEventListener("mouseleave", () => tip.hidden = true); el.addEventListener("blur", () => tip.hidden = true); });
}
function renderOverblik(body) {
  const since = addMonths(TODAY, -12), per = cases.filter(c => c.dato >= since);
  const months = Array.from({ length: 12 }, (_, i) => addMonths(TODAY.slice(0, 8) + "01", i - 11).slice(0, 7));
  const mi = c => months.indexOf(c.dato.slice(0, 7));
  // response time: cases with a deadline and a recorded start; late cases whose deadline may be agreed are left out
  const rt = per.map(c => ({ c, r: responsTid(c) })).filter(x => x.r && x.r.respFrist && x.r.respons != null && !(x.r.aftale && x.r.respSent > 0));
  const sen = x => x.r.respSent > 0;
  const ok = rt.filter(x => !sen(x)).length;
  const afgjort = per.filter(c => DONE.includes(c.status));
  const godk = afgjort.reduce((t, c) => t + approved(c), 0), afv = afgjort.reduce((t, c) => t + total(c) - approved(c), 0);
  const tilK = cases.filter(c => c.status === "afventer"), hosIts = cases.filter(c => c.status === "igang" || c.status === "retur"), udenSag = reports.filter(r => !r.sag);
  const byM = (list, val) => months.map((_, i) => list.filter(x => mi(x.c || x) === i).reduce((t, x) => t + val(x), 0));
  const reg = [...register(cases).values()];
  const krav = reg.filter(k => udskiftet(k) && underGaranti(k, k.fjernet.dato) && GARANTI_AARSAGER.includes(k.fjernet.aarsag)).map(k => ({ k, c: cases.find(c => c.id === k.fjernet.sag) })).filter(x => x.c && x.c.type !== "Garanti" && x.c.status !== "afvist");
  const kravSum = krav.reduce((t, x) => t + (POST[KTYPE[x.k.type].poster[0]]?.pris || 0), 0);
  const top = Object.entries(per.reduce((m, c) => (m[c.anlaeg] = (m[c.anlaeg] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const tile = (nav, l, v, sub) => `<button class="tile" data-nav="${nav}"><span class="tl">${l}</span><span class="tv">${v}</span><span class="ts">${sub}</span></button>`;
  body.innerHTML = `
    <section class="card page-h">${ico("check", true)}<div><div class="obj">Overblik</div><h1>Seneste 12 måneder</h1></div></section>
    <div class="tiles">
      ${tile("sager:afventer", "Til kontrol", tilK.length, `${kr(tilK.reduce((t, c) => t + total(c), 0))} faktureret`)}
      ${tile("sager:igang,retur", "Hos ITS Teknik", hosIts.length, `${hosIts.filter(c => c.status === "retur").length} sendt retur · ${hosIts.filter(c => c.status === "igang").length} i gang`)}
      ${tile("anm", "Fejlmeldinger uden sag", udenSag.length, `${udenSag.filter(r => !r.aabnet).length} ikke åbnet af ITS`)}
      ${tile("sager:alle", "Responstid overholdt", rt.length ? `${Math.round(ok / rt.length * 100)} %` : "–", `${ok} af ${rt.length} sager med frist`)}
      ${tile("regneark", "Godkendt", `${kort(godk)} kr`, `${afgjort.filter(isApproved).length} sager`)}
      ${tile("sager:alle", "Afvist ved kontrol", `${kort(afv)} kr`, godk + afv ? `${(afv / (godk + afv) * 100).toLocaleString("da-DK", { maximumFractionDigits: 1 })} % af det fakturerede` : "–")}
      ${tile("komp", "Mulige garantikrav", krav.length, `${kr(kravSum)} i komponentposter`)}
      ${(l => tile("anm", "Responsfrist løber", l.length, l.length ? `${l.filter(x => x.u.rest < 0).length} overskredet · ${l.filter(x => x.u.rest >= 0 && urKlasse(x.u.rest, x.u.vindue) === "cd-warn").length} tæt på` : "ingen åbne fejlmeldinger"))(loebende())}
      ${(e => tile("anlaeg:eftersyn", "Eftersyn bagud", e.filter(x => x.status === "bagud").length, `${e.filter(x => x.status === "snart").length} forfalder inden 30 dage`))(ANLAEG.map(a => eftersynStatus(cases, a.kode, TODAY)))}
      ${tile("tilsyn:aabne", "Åbne afvigelser ved tilsyn", tilsyn.filter(t => tilsynAaben(t, tCase(t))).length, `${cases.filter(c => c.status === "afventer" && !tilsynFor(c).length).length} sager til kontrol uden tilsyn`)}
    </div>
    <div class="cols2">
      <section class="card"><div class="card-h">${ico("check")}<h2>Responstid pr. måned</h2><span class="meta">Antal sager med frist efter Appendix A</span></div>
        ${stackChart(months, [{ navn: "Overholdt", vals: byM(rt.filter(x => !sen(x)), () => 1) }, { navn: "Overskredet", vals: byM(rt.filter(sen), () => 1) }], v => num(Math.round(v * 10) / 10), "sager")}</section>
      <section class="card"><div class="card-h">${ico("sheet")}<h2>Godkendt og afvist beløb pr. måned</h2><span class="meta">Afgjorte sager, kr ekskl. moms</span></div>
        ${stackChart(months, [{ navn: "Godkendt", vals: byM(afgjort, c => approved(c)) }, { navn: "Afvist", vals: byM(afgjort, c => total(c) - approved(c)) }], kort, "kr")}</section>
      <section class="card"><div class="card-h">${ico("pin")}<h2>Kryds med flest sager</h2></div><div class="card-b">
        ${top.length ? bars(top.map(([k, n]) => [`<button class="btn link" data-junc="${esc(k)}" style="padding:0">${esc(k)}</button> <span style="color:var(--muted)">${esc(ANL[k]?.navn || "")}</span>`, n]), top[0][1]) : `<p class="hint" style="margin:0">Ingen sager i perioden.</p>`}</div></section>
      <section class="card"><div class="card-h">${ico("decision")}<h2>Mulige garantikrav</h2><span class="meta">Udskiftet under garanti, men faktureret</span></div><div class="card-b">
        ${krav.length ? `<ul class="flaglist">${krav.sort((a, b) => b.k.fjernet.dato.localeCompare(a.k.fjernet.dato)).slice(0, 5).map(({ k, c }) => `<li class="fejl"><button class="btn link" data-goto="${c.id}" style="padding:0">${esc(c.sagsnr)}</button> · ${esc(k.anlaeg)}, ${esc(ktNavn(k.type))} · ${dk(k.fjernet.dato)} · ${kr(POST[KTYPE[k.type].poster[0]]?.pris || 0)}</li>`).join("")}</ul>${krav.length > 5 ? `<button class="btn link" data-nav="komp">Se alle ${krav.length} →</button>` : ""}` : `<p class="hint" style="margin:0">Ingen.</p>`}</div></section>
    </div>`;
  body.querySelectorAll("[data-nav]").forEach(b => b.addEventListener("click", () => {
    const [tab, st] = b.dataset.nav.split(":"); state.tab = tab;
    if (tab === "anm") state.rview = "liste";
    if (tab === "tilsyn") { state.tv = { view: "liste", filter: st || "alle" }; render(); return window.scrollTo(0, 0); }
    if (tab === "anlaeg") { state.anlSel = null; state.anlView = st || "liste"; state.eftF = st ? "bagud" : state.eftF; render(); return window.scrollTo(0, 0); }
    if (st) { state.fStatus = st === "alle" ? STATUS_ORDER.slice() : st.split(","); state.fType = []; state.q = ""; state.selected = null; }
    render(); window.scrollTo(0, 0);
  }));
  bindJumps(body); bindTips(body);
}

function renderSager(body, enriched) {
  const pane = listPane(enriched, state, { presets: PRESETS, order: STATUS_ORDER, showDev: true, selKey: "selected", defaults: ["afventer", "retur"], obj: "Servicesager" });
  const sel = pane.sel;
  body.innerHTML = `<div class="console">${pane.html}
      <div id="detail">${sel ? caseFile(sel.c, sel.checks) : `<div class="card empty">Vælg en sag i listen.</div>`}</div></div>`;
  pane.bind(body, () => renderSager(body, enriched), "detail");
  if (sel) bindDecision(sel.c);
}

function okText(c, dec) {
  const st = c.linjer.map((l, i) => decLine(dec, l, i));
  if (st.every(x => x.rej)) return "Alle poster er afvist";
  return st.some(x => x.rej || x.adj) ? `Godkend delvist: ${kr(decSum(c, dec))}` : `Godkend ${kr(decSum(c, dec))}`;
}
function decFor(c) {
  if (!state.dec[c.id]) state.dec[c.id] = { acc: c.linjer.map(() => true), qty: c.linjer.map(l => l.antal), why: c.linjer.map(() => ""), betaler: c.betaler || DEFAULT_BETALER[c.type] || "", msg: "", filer: [], err: "" };
  return state.dec[c.id];
}

// Second step before a final decision: shows what will happen and asks again
function confirmHtml(c, dec, checks) {
  const fejl = checks.filter(r => r.level === "fejl");
  const ok = dec.confirm === "ok";
  return `<div class="confirm" role="alertdialog" aria-labelledby="cf-t">
    <b id="cf-t">${ok ? "Er du sikker på, at du vil godkende?" : "Er du sikker på, at du vil afvise hele sagen?"}</b>
    <span>${ok ? `${esc(c.sagsnr)} godkendes med <b>${kr(decSum(c, dec))}</b> af ${kr(total(c))}. Betales af ${esc(dec.betaler)}.` : `${esc(c.sagsnr)} afvises, og ITS Teknik får ingen betaling for sagen.`}</span>
    ${ok && fejl.length ? `<span class="fejl-note"><b>Sagen har ${fejl.length} fejl:</b> ${fejl.map(r => esc(r.title)).join(", ")}.</span>` : ""}
    <span style="font-size:13px;color:var(--muted)">Du kan fortryde bagefter.</span>
    <div class="row"><button class="btn ${ok ? "go" : "stop"}" id="cf-yes">${ok ? "Ja, godkend" : "Ja, afvis sagen"}</button><button class="btn" id="cf-no">Annullér</button></div>
  </div>`;
}

function caseFile(c, checks) {
  const open = c.status === "afventer";
  const dec = open ? decFor(c) : null;
  const okLabel = dec ? okText(c, dec) : "";
  const nAcc = dec ? c.linjer.filter((l, i) => !decLine(dec, l, i).rej).length : 0;
  const nFejl = checks.filter(r => r.level === "fejl").length;
  const nAdv = checks.filter(r => r.level === "advarsel").length;
  const decision = open ? `
        <div class="field"><label for="d-betaler">Hvem skal betale</label><select id="d-betaler">${BETALERE.map(b => `<option ${b === dec.betaler ? "selected" : ""}>${b}</option>`).join("")}</select><span class="hint">Forslag ud fra sagstypen. Kommer med i regnearket. Faktureringen følger ikke feltet: alle godkendte sager undtagen garanti faktureres til krydsets vejmyndighed.</span></div>
        <div class="field"><label for="d-msg">Besked til leverandøren</label>
          <textarea id="d-msg" rows="3" placeholder="Fx: Send foto af det defekte modul og serienummer på det nye.">${esc(dec.msg)}</textarea>
          <span class="hint">Påkrævet når du sender retur eller afviser.</span></div>
        <div class="field"><label for="d-filer">Vedhæft filer til leverandøren</label><label class="filebtn"><input type="file" id="d-filer" multiple><span>Vælg filer</span></label>${filesHtml(dec.filer)}</div>
        ${nFejl ? `<div class="fejl-note">Den automatiske kontrol har fundet ${nFejl} fejl. Tjek ${nFejl === 1 ? "den" : "dem"}, før du godkender.</div>` : ""}
        <div class="err" id="d-err" ${dec.err ? "" : "hidden"}>${esc(dec.err)}</div>
        ${dec.confirm ? confirmHtml(c, dec, checks) : `<div style="display:grid;gap:8px">
          <button class="btn go" id="d-ok" ${nAcc === 0 ? "disabled" : ""}>${okLabel}</button>
          <button class="btn" id="d-retur">Send retur til ITS Teknik</button>
          <button class="btn stop" id="d-no">Afvis hele sagen</button>
        </div>`}` : `
        <div class="verdict ${c.status}">
          ${c.status === "igang" ? "<b>Sagen er i gang hos ITS Teknik.</b> Den er ikke sendt til kontrol endnu. Du kan følge den, men ikke afgøre den." : c.status === "retur" ? "<b>Afventer ITS Teknik.</b> Sagen kommer tilbage i din kø, når de har rettet og genindsendt den." : `<b>${STATUS[c.status]}</b><br>Godkendt beløb ${kr(approved(c))}${c.betaler ? `<br>Betales af ${esc(c.betaler)}` : ""}`}
        </div>
        ${c.status === "igang" ? "" : DONE.includes(c.status) ? `${fakInfo(c)}<p class="hint" style="margin:0">Du kan altid fortryde afgørelsen. Sagen åbner igen med dine valg på posterne, så du kan rette dem.</p>
          <button class="btn" id="d-undo">Fortryd afgørelsen og ret sagen</button>` : `<p class="hint" style="margin:0">ITS kan rette sagen, indtil de genindsender den. Fortryder du, låses sagen igen for ITS.</p><button class="btn" id="d-undo">Fortryd "send retur" og hent sagen tilbage</button>`}`;
  return `<div class="record">
    <section class="card full">${recHeader(c).replace('<div class="badges">', `<div class="badges">${tilsynChip(c)}`)}</section>
    <div class="rec-main"><section class="card">${recTabs(c, dec)}</section></div>
    <aside class="rec-side">
      <section class="card"><div class="card-h">${ico("check")}<h2>Automatisk kontrol</h2><span class="meta">${nFejl || nAdv ? [nFejl ? `${nFejl} fejl` : "", nAdv ? `${nAdv} ${nAdv === 1 ? "advarsel" : "advarsler"}` : ""].filter(Boolean).join(" · ") : "Ingen afvigelser"}</span></div><div class="card-b">${checksHtml(checks)}</div></section>
      ${c.status === "igang" ? "" : tilsynKort(c)}
      <section class="card"><div class="card-h">${ico("decision")}<h2>Afgørelse</h2></div><div class="card-b decide">${decision}</div></section>
    </aside>
  </div>`;
}

function bindDecision(c) {
  const box = document.getElementById("detail");
  bindRtabs(box); bindJumps(box); bindTilsynLinks(box);
  box.querySelectorAll("[data-fakto]").forEach(b => b.addEventListener("click", () => { state.tab = "fakturering"; state.fsel = b.dataset.fakto; render(); window.scrollTo(0, 0); }));
  if (c.status !== "afventer") {
    document.getElementById("d-undo")?.addEventListener("click", async () => {
      const wasRetur = c.status === "retur", wasAfvist = c.status === "afvist";
      // reopen with the previous choices per post, so they can be adjusted
      const prev = {
        acc: c.linjer.map(l => wasAfvist || wasRetur || !l.afvist), qty: c.linjer.map(l => l.gAntal ?? l.antal), why: c.linjer.map(l => wasAfvist ? "" : l.komm || ""),
        betaler: c.betaler || DEFAULT_BETALER[c.type] || "", msg: "", filer: [], err: "", confirm: null,
      };
      try { c = await store.decide(c, { action: "undo" }); } catch (e) { return toast(e.message); }
      state.dec[c.id] = prev; reveal(c); render();
      toast(wasRetur ? `${c.sagsnr} er tilbage i din kontrolkø` : `Afgørelsen på ${c.sagsnr} er fortrudt. Ret sagen og godkend igen.`);
    });
    return;
  }
  const dec = decFor(c);
  // Replacing the panel blurs a focused field, which fires "change" again; ignore that nested call
  const rerender = () => {
    if (bindDecision.busy) return;
    bindDecision.busy = true;
    const y = window.scrollY;
    try { box.innerHTML = caseFile(c, runChecks(c, cases)); } finally { bindDecision.busy = false; }
    bindDecision(c); window.scrollTo(0, y);
  };
  box.querySelectorAll("[data-acc]").forEach(cb => cb.addEventListener("change", () => { const i = +cb.dataset.acc; dec.confirm = null; dec.acc[i] = cb.checked; if (cb.checked && dec.qty[i] === 0) dec.qty[i] = c.linjer[i].antal; dec.err = ""; rerender(); if (!cb.checked) document.getElementById("why-" + i)?.focus(); }));
  // Typing a quantity updates the sums live; leaving the field shows the comment box
  box.querySelectorAll("[data-qty]").forEach(inp => {
    const i = +inp.dataset.qty, l = c.linjer[i];
    inp.addEventListener("input", () => {
      dec.qty[i] = Math.min(l.antal, Math.max(0, parseFloat(inp.value) || 0));
      document.getElementById("lsum-" + i).textContent = kr(decLine(dec, l, i).rej ? 0 : dec.qty[i] * l.pris);
      document.getElementById("appr-sum").textContent = kr(decSum(c, dec));
      const okBtn = document.getElementById("d-ok"); if (okBtn) okBtn.textContent = okText(c, dec);
    });
    inp.addEventListener("change", () => { dec.err = ""; dec.confirm = null; rerender(); if (decLine(dec, l, i).adj || decLine(dec, l, i).rej) document.getElementById("why-" + i)?.focus(); });
  });
  // Comment boxes grow to fit the text and can also be dragged larger
  const grow = ta => { ta.style.height = "auto"; ta.style.height = Math.max(ta.scrollHeight + 2, ta === document.activeElement ? 76 : 0) + "px"; };
  box.querySelectorAll("[data-why]").forEach(ta => {
    grow(ta);
    ta.addEventListener("focus", () => grow(ta));
    ta.addEventListener("input", () => { dec.why[+ta.dataset.why] = ta.value; grow(ta); });
  });
  document.getElementById("d-betaler").addEventListener("change", e => { dec.betaler = e.target.value; if (dec.confirm) { dec.confirm = null; rerender(); } });
  document.getElementById("d-msg").addEventListener("input", e => dec.msg = e.target.value);
  document.getElementById("d-filer").addEventListener("change", e => { dec.filer.push(...[...e.target.files].map(f => ({ id: null, name: f.name, blob: f }))); rerender(); });
  const fail = msg => { dec.err = msg; rerender(); };
  // Sends the decision; the same rules run again in the store (and on the server)
  const send = async (action, done) => {
    try {
      const res = await store.decide(c, { action, betaler: dec.betaler, msg: dec.msg, files: dec.filer, lines: c.linjer.map((l, i) => ({ acc: dec.acc[i], qty: dec.qty[i], why: dec.why[i] })) });
      delete state.dec[c.id]; toast(done(res)); render();
    } catch (e) {
      // the case was changed by someone else: the data is reloaded, so start the decision again on the new version
      if (e.status === 409) { delete state.dec[c.id]; toast(e.message); return render(); }
      dec.confirm = null; fail(e.message);
    }
  };
  const approve = () => send("approve", r => `${r.sagsnr} ${r.status === "godkendt" ? "godkendt" : "delvist godkendt"}: ${kr(approved(r))}`);
  const reject = () => send("reject", r => `${r.sagsnr} afvist`);
  const ask = kind => { dec.confirm = kind; dec.err = ""; rerender(); document.getElementById("cf-no")?.focus(); };
  document.getElementById("cf-yes")?.addEventListener("click", () => { const k = dec.confirm; dec.confirm = null; k === "ok" ? approve() : reject(); });
  document.getElementById("cf-no")?.addEventListener("click", () => { dec.confirm = null; rerender(); });
  document.getElementById("d-ok")?.addEventListener("click", () => {
    const st = c.linjer.map((l, i) => decLine(dec, l, i));
    if (st.every(x => x.rej)) return fail("Alle poster er afvist. Brug \"Afvis hele sagen\" i stedet.");
    const missingWhy = c.linjer.map((l, i) => (st[i].rej || st[i].adj) && !dec.why[i].trim() ? l.post : null).filter(Boolean);
    if (missingWhy.length) return fail(`Skriv en kommentar på post ${missingWhy.join(" og ")}, så leverandøren ved, hvorfor posten er afvist eller justeret.`);
    ask("ok");
  });
  document.getElementById("d-retur")?.addEventListener("click", () => {
    if (!dec.msg.trim()) { fail("Skriv i beskeden, hvad leverandøren skal rette eller sende."); document.getElementById("d-msg").focus(); return; }
    send("retur", r => `${r.sagsnr} sendt retur til ITS Teknik`);
  });
  document.getElementById("d-no")?.addEventListener("click", () => {
    if (!dec.msg.trim()) { fail("Skriv hvorfor sagen afvises. Leverandøren ser begrundelsen."); document.getElementById("d-msg").focus(); return; }
    ask("no");
  });
}

// ---------- SPREADSHEET ----------
const SHEET_HEAD = ["Sagsnummer", "Godkendt beløb", "Vejmyndighed", "Betaler", "Jobtype"];
const sheetCells = c => [c.sagsnr, approved(c).toFixed(2).replace(".", ","), myndighed(c.anlaeg), c.betaler, c.type];
function renderRegneark(body) {
  const rows = cases.filter(c => isApproved(c) || c.overfoert).sort((a, b) => a.dato.localeCompare(b.dato));
  const nye = rows.filter(c => sheetPending(c) && !c.overfoert);
  const korr = rows.filter(c => sheetPending(c) && c.overfoert);
  const list = state.onlyNew ? nye : rows.filter(isApproved);
  body.innerHTML = `
    <section class="card page-h">${ico("sheet", true)}<div><div class="obj">Regneark</div><h1>Godkendte sager til regnearket</h1>
      <div class="hint">Sagsnummer, godkendt beløb, vejmyndighed, betaler og jobtype. Systemet husker, hvad der er overført.</div></div></section>
    ${korr.length ? `<div class="korr"><b>${korr.length} ${korr.length === 1 ? "sag er" : "sager er"} ændret efter overførsel. Ret ${korr.length === 1 ? "rækken" : "rækkerne"} i regnearket:</b>
      ${korr.map(c => `<div class="row" style="justify-content:space-between"><span><span class="mono">${esc(c.sagsnr)}</span>: ${kr(c.overfoert.beloeb)} → <b>${kr(approved(c))}</b>${c.overfoert.betaler !== c.betaler && isApproved(c) ? `, betaler ${esc(c.overfoert.betaler)} → <b>${esc(c.betaler)}</b>` : ""}${isApproved(c) ? "" : " (sagen er genåbnet eller afvist)"}</span><button class="btn small" data-fixed="${c.id}">Markér som rettet</button></div>`).join("")}</div>` : ""}
    <section class="card"><div class="card-h toolbar">
      <div class="seg" role="group" aria-label="Vis"><button data-only="1" aria-pressed="${state.onlyNew}">Ikke overført (${nye.length})</button><button data-only="0" aria-pressed="${!state.onlyNew}">Alle godkendte (${rows.filter(isApproved).length})</button></div>
      <button class="btn primary" id="copy-new" ${nye.length ? "" : "disabled"}>Kopiér ${nye.length} nye ${nye.length === 1 ? "række" : "rækker"} og markér som overført</button>
      <button class="btn" id="copy-all">Kopiér alle med overskrifter</button>
    </div>
    <div id="copyarea" style="padding:0 16px"></div>
    <div class="tbl-wrap"><table class="sheet">
      <thead><tr>${SHEET_HEAD.map((h, i) => `<th class="${i === 1 ? "r" : ""}">${h}</th>`).join("")}<th>Overført</th></tr></thead>
      <tbody>${list.map(c => `<tr class="${c.overfoert && !sheetPending(c) ? "done" : ""}"><td><button class="btn link" data-open="${c.id}">${esc(c.sagsnr)}</button></td><td class="r num">${kr(approved(c))}</td><td>${esc(myndighed(c.anlaeg))}</td><td>${esc(c.betaler)}</td><td><span class="tag ${tyClass(c.type)}">${c.type}</span>${c.status === "delvis" ? " (delvis)" : ""}</td><td>${!c.overfoert ? "Nej" : sheetPending(c) ? "Ændret" : "Ja"}</td></tr>`).join("") || `<tr><td colspan="6" class="empty">Alle godkendte sager er overført.</td></tr>`}</tbody>
      <tfoot><tr><td>I alt</td><td class="r num">${kr(list.reduce((s, c) => s + approved(c), 0))}</td><td colspan="4"></td></tr></tfoot>
    </table></div></section>`;
  body.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", () => { state.tab = "sager"; reveal(cases.find(x => x.id === b.dataset.open)); render(); }));
  body.querySelectorAll("[data-only]").forEach(b => b.addEventListener("click", () => { state.onlyNew = b.dataset.only === "1"; render(); }));
  body.querySelectorAll("[data-fixed]").forEach(b => b.addEventListener("click", async () => { const c = cases.find(x => x.id === b.dataset.fixed); try { await store.sheet([c.id]); toast(`${c.sagsnr} markeret som rettet i regnearket`); } catch (e) { toast(e.message); } render(); }));
  document.getElementById("copy-new").addEventListener("click", () => copyText(nye.map(c => sheetCells(c).join("\t")).join("\n"), async () => { try { await store.sheet(nye.map(c => c.id)); toast(`${nye.length} ${nye.length === 1 ? "række" : "rækker"} kopieret og markeret som overført`); } catch (e) { toast(e.message); } render(); }));
  document.getElementById("copy-all").addEventListener("click", () => { const all = rows.filter(isApproved); copyText([SHEET_HEAD.join("\t"), ...all.map(c => sheetCells(c).join("\t"))].join("\n"), () => toast(`${all.length} rækker kopieret`)); });
  if (state.copyText) showCopyBox(state.copyText);
}
function copyText(text, onDone) {
  const fallback = () => { state.copyText = text; showCopyBox(text); onDone(); };
  if (!navigator.clipboard) return fallback();
  navigator.clipboard.writeText(text).then(() => { state.copyText = ""; onDone(); }).catch(fallback);
}
function showCopyBox(text) {
  const el = document.getElementById("copyarea"); if (!el) return;
  el.innerHTML = `<section style="padding:0 0 12px"><span class="hint" style="font-size:13px;color:var(--muted)">Kopiering blev blokeret af browseren. Markér teksten og kopiér selv (Ctrl+C):</span><textarea class="copybox" id="copybox" readonly>${esc(text)}</textarea><button class="btn small" id="copyclose">Luk</button></section>`;
  const box = document.getElementById("copybox"); box.focus(); box.select();
  document.getElementById("copyclose").addEventListener("click", () => { state.copyText = ""; el.innerHTML = ""; });
}

function renderAnlaeg(body) {
  const q = state.anlQuery.toLowerCase();
  const rows = ANLAEG.filter(a => !q || (a.kode + " " + a.navn + " " + a.kommune + " " + myndighed(a.kode)).toLowerCase().includes(q));
  const reg = [...register(cases).values()], since = addMonths(TODAY, -12);
  let lastK = null;
  body.innerHTML = `
    <section class="card page-h">${ico("pin", true)}<div><div class="obj">Anlæg</div><h1>Signalanlæg</h1><div class="hint">${rows.length} anlæg · klik på et anlæg for at se komponenter, udskiftninger og fejlhistorik</div></div>
      <div class="act"><div class="seg" role="group" aria-label="Visning"><button data-anlview="liste" aria-pressed="true">Signalanlæg</button><button data-anlview="eftersyn" aria-pressed="false">Eftersynsplan</button></div><input type="search" id="anl-q" placeholder="Søg kode, vej eller kommune" value="${esc(state.anlQuery)}" aria-label="Søg anlæg" style="width:280px"></div></section>
    <section class="card"><div class="tbl-wrap"><table>
      <thead><tr><th>Kode</th><th>Kryds</th><th>Vejmyndighed</th><th class="r">Komponenter</th><th class="r">Under garanti</th><th class="r">Udskiftet 12 mdr.</th><th>Gentagne fejl</th><th class="r">Sager</th></tr></thead>
      <tbody>${rows.map(a => {
        const mine = reg.filter(k => k.anlaeg === a.kode), act = mine.filter(k => !k.fjernet);
        const rec = mine.filter(k => udskiftet(k) && k.fjernet.dato >= since);
        const slots = {}; rec.forEach(k => { const key = k.type + "/" + k.slot; slots[key] = (slots[key] || 0) + 1; });
        const gentagne = Object.values(slots).filter(n => n >= 2).length;
        let head = "";
        if (a.kommune !== lastK) { head = `<tr class="kommune-row"><td colspan="8">${esc(a.kommune)}</td></tr>`; lastK = a.kommune; }
        return head + `<tr class="anl-row" data-junc="${esc(a.kode)}" tabindex="0"><td style="color:var(--brand);font-weight:700">${esc(a.kode)}</td><td>${esc(a.navn)}</td><td>${esc(myndighed(a.kode))}</td>
          <td class="r num">${act.length}</td><td class="r num">${act.filter(k => underGaranti(k, TODAY)).length}</td><td class="r num">${rec.length || "–"}</td>
          <td>${gentagne ? `<span class="dev">⚠ ${gentagne} ${gentagne === 1 ? "position" : "positioner"}</span>` : ""}</td><td class="r num">${cases.filter(c => c.anlaeg === a.kode).length || "–"}</td></tr>`;
      }).join("")}</tbody>
    </table></div></section>`;
  const qi = document.getElementById("anl-q");
  bindAnlView(body);
  qi.addEventListener("input", () => { state.anlQuery = qi.value; renderAnlaeg(body); const n = document.getElementById("anl-q"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
  bindJumps(body);
  body.querySelectorAll(".anl-row").forEach(r => r.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); r.click(); } }));
}

// One junction: installed components, replacements, cases and fault causes
function renderJunction(body, kode) {
  const a = ANL[kode], since = addMonths(TODAY, -12);
  const mine = [...register(cases).values()].filter(k => k.anlaeg === kode);
  const act = mine.filter(k => !k.fjernet), removed = mine.filter(udskiftet).sort((x, y) => y.fjernet.dato.localeCompare(x.fjernet.dato));
  const sager = cases.filter(c => c.anlaeg === kode).sort((x, y) => y.dato.localeCompare(x.dato));
  const slotHist = k => mine.filter(x => x.type === k.type && x.slot === k.slot && udskiftet(x));
  // flags: recurring faults per position, and parts that failed early
  const flags = [];
  const seenSlot = new Set();
  removed.filter(k => k.fjernet.dato >= since).forEach(k => {
    const key = k.type + "/" + k.slot; if (seenSlot.has(key)) return; seenSlot.add(key);
    const n = removed.filter(x => x.type === k.type && x.slot === k.slot && x.fjernet.dato >= since);
    if (n.length >= 2) flags.push(`<b>${esc(ktNavn(k.type))}, ${esc(k.pos)}:</b> ${n.length} udskiftninger på 12 måneder (${n.map(x => `${dk(x.fjernet.dato)}, ${esc(x.fjernet.aarsag)}`).join("; ")}).`);
  });
  // short-lived parts, unless that position is already flagged for recurring faults
  const recurring = new Set(removed.filter(k => k.fjernet.dato >= since && removed.filter(x => x.type === k.type && x.slot === k.slot && x.fjernet.dato >= since).length >= 2).map(k => k.type + "/" + k.slot));
  removed.filter(k => k.fjernet.aarsag === "Defekt komponent" && monthsBetween(k.installeret, k.fjernet.dato) < KTYPE[k.type].levetid * 3 && !recurring.has(k.type + "/" + k.slot)).forEach(k =>
    flags.push(`<b>${esc(ktNavn(k.type))}, ${esc(k.pos)}:</b> holdt kun ${fmtAge(monthsBetween(k.installeret, k.fjernet.dato))} (SN ${esc(k.serie)}, forventet ${KTYPE[k.type].levetid} år).`));
  const garantiMiss = removed.filter(k => underGaranti(k, k.fjernet.dato) && GARANTI_AARSAGER.includes(k.fjernet.aarsag) && cases.find(c => c.id === k.fjernet.sag)?.type !== "Garanti");
  const t = state.jtab;
  const tabs = [["komp", `Komponenter (${act.length})`], ["udsk", `Udskiftninger (${removed.length})`], ["sager", `Sager (${sager.length})`], ["aarsag", "Fejlårsager"], ...(state.role === "kontrol" ? [["tilsyn", `Tilsyn (${tilsyn.filter(x => x.kryds === kode).length})`]] : [])];
  const tab = {
    komp: () => {
      const loc = k => k.slot.startsWith("S/") ? "Styreskab" : `Mast ${k.slot.slice(1).split("/")[0]}`;
      const steder = [...new Set(act.map(loc))], nLed = act.filter(k => k.type === "led").length;
      const vis = act.filter(k => state.jled || k.type !== "led");
      return `<div class="row" style="justify-content:flex-end;margin-bottom:4px"><label style="font-size:13px"><input type="checkbox" id="j-led" ${state.jled ? "checked" : ""}> Vis signalenheder (LED) pr. farve (${nLed})</label></div>` + `<div class="tbl-wrap"><table class="jtbl"><colgroup><col style="width:24%"><col style="width:10%"><col style="width:13%"><col style="width:10%"><col style="width:10%"><col style="width:15%"><col style="width:6%"><col></colgroup>
      <thead><tr><th>Komponent</th><th>Signal / del</th><th>Serienr.</th><th>Installeret</th><th>Alder</th><th>Garanti</th><th class="r">Før</th><th>Seneste udskiftning</th></tr></thead>
      <tbody>${steder.map(st => { const list = vis.filter(k => loc(k) === st).sort((x, y) => x.slot.localeCompare(y.slot, "da", { numeric: true }));
        const stander = list.find(k => !k.slot.includes("/", 1) && k.slot.startsWith("M"));
        return `<tr class="kommune-row"><td colspan="8">${esc(st)}${stander ? ` · ${esc(ktNavn(stander.type).replace("Signalstander, ", ""))}` : ""}</td></tr>` + list.map(k => { const h = slotHist(k).sort((x, y) => y.fjernet.dato.localeCompare(x.fjernet.dato)); const led = k.type === "led"; return `<tr class="${led ? "led-row" : ""}">
        <td>${led ? `↳ Signalenhed, ${esc(k.pos.split(" · ")[2] || "")}` : esc(ktNavn(k.type))}</td><td>${esc(k.pos.split(" · ")[1] || "")}</td><td class="num">${k.serie ? esc(k.serie) : `<small class="hint">${k.med ? "med signalhovedet" : "–"}</small>`}</td><td class="num">${dk(k.installeret)}</td><td class="num">${fmtAge(monthsBetween(k.installeret, TODAY))}</td><td>${garantiChip(k, TODAY)}</td>
        <td class="r num">${h.length ? `<span class="${h.filter(x => x.fjernet.dato >= since).length >= 2 ? "dev" : ""}">${h.length}</span>` : "–"}</td>
        <td>${h[0] ? `${dk(h[0].fjernet.dato)} · ${esc(h[0].fjernet.aarsag)} · <button class="btn link" data-goto="${h[0].fjernet.sag}">${esc(h[0].fjernet.sagsnr)}</button>` : ""}</td></tr>`; }).join(""); }).join("")}</tbody></table></div>`;
    },
    udsk: () => removed.length ? `<div class="tbl-wrap"><table><thead><tr><th>Dato</th><th>Komponent</th><th>Fjernet</th><th>Holdt</th><th>Årsag</th><th>Garanti ved fejl</th><th>Ny</th><th>Sag</th></tr></thead>
      <tbody>${removed.map(k => { const ny = mine.find(x => x.forgaenger === k.id); return `<tr><td class="num">${dk(k.fjernet.dato)}</td><td><b>${esc(ktNavn(k.type))}</b><br><small class="hint">${esc(k.pos)}</small></td>
        <td class="num">${esc(k.serie)}</td><td class="num">${fmtAge(monthsBetween(k.installeret, k.fjernet.dato))}</td><td>${esc(k.fjernet.aarsag)}</td><td>${underGaranti(k, k.fjernet.dato) ? `<span class="pill gar-on">Ja, til ${dk(k.garantiTil)}</span>` : "Nej"}</td>
        <td class="num">${ny ? `${esc(ny.serie)}${ny.brugt ? " (brugt)" : ""}` : "–"}</td><td><button class="btn link" data-goto="${k.fjernet.sag}">${esc(k.fjernet.sagsnr)}</button></td></tr>`; }).join("")}</tbody></table></div>`
      : `<p class="hint" style="margin:0">Der er ikke registreret udskiftninger på ${esc(kode)}.</p>`,
    sager: () => sager.length ? `<div class="tbl-wrap"><table><thead><tr><th>Sag</th><th>Dato</th><th>Type</th><th>Anmeldelse</th><th>Responstid</th><th class="r">Beløb</th><th>Status</th></tr></thead>
      <tbody>${sager.map(c => `<tr><td><button class="btn link" data-goto="${c.id}">${esc(c.sagsnr)}</button></td><td class="num">${dk(c.dato)}</td><td><span class="tag ${tyClass(c.type)}">${c.type}</span></td><td>${esc(c.anmeldelse)}</td><td class="num">${responsKort(c)}</td><td class="r num">${kr(total(c))}</td><td>${pill(c.status)}</td></tr>`).join("")}</tbody></table></div>`
      : `<p class="hint" style="margin:0">Ingen sager registreret.</p>`,
    tilsyn: () => { const tl = tilsyn.filter(x => x.kryds === kode).sort((x, y) => y.dato.localeCompare(x.dato));
      return (tl.length ? `<div class="tbl-wrap"><table><thead><tr><th>Tilsyn</th><th>Dato</th><th>Sag</th><th>Fejltype</th><th>Resultat</th><th>Afvigelse</th></tr></thead>
      <tbody>${tl.map(x => { const c = tCase(x); return `<tr><td><button class="btn link" data-tilsyn-edit="${esc(x.id)}">${esc(x.nr)}</button></td><td class="num">${dk(x.dato)}</td><td>${c ? `<button class="btn link" data-goto="${c.id}">${esc(c.sagsnr)}</button>` : esc(x.sagsnr || "–")}</td>
        <td>${esc(x.fejl)} · ${esc(FEJL[x.fejl]?.situation || "")}</td><td>${tResPill(x)}</td><td>${tilsynHarAfv(x, c) ? esc(x.afvStatus) : "–"}</td></tr>`; }).join("")}</tbody></table></div>`
        : `<p class="hint" style="margin:0 0 8px">Der er ikke lavet tilsyn på ${esc(kode)}.</p>`) + `<button class="btn" id="j-tilsyn" style="margin-top:8px">Nyt tilsyn på ${esc(kode)}</button>`; },
    aarsag: () => { const byC = AARSAGER.map(x => [x, removed.filter(k => k.fjernet.aarsag === x).length]).filter(r => r[1]);
      const byT = KOMPONENTTYPER.map(tp => [tp.navn, removed.filter(k => k.type === tp.id).length]).filter(r => r[1]);
      return removed.length ? `<div class="cols2"><div><h3 class="sec-title">Udskiftninger pr. årsag</h3>${bars(byC, Math.max(...byC.map(r => r[1])))}</div>
        <div><h3 class="sec-title">Udskiftninger pr. komponenttype</h3>${bars(byT, Math.max(...byT.map(r => r[1])))}</div></div>` : `<p class="hint" style="margin:0">Ingen udskiftninger endnu.</p>`; },
  }[t]();
  body.innerHTML = `
    <div class="record">
      <section class="card full">
        <div class="rec-h">${ico("pin", true)}<div><div class="obj"><button class="btn link" id="j-back" style="padding:0">← Alle anlæg</button> · Signalanlæg</div><h1>${esc(kode)} ${esc(a.navn)}</h1></div>
          <div class="badges">${kildeFor(kode) === "Eksempel" ? `<span class="pill gar-off">Komponenter: eksempeldata</span>` : `<span class="pill gar-on" title="Aflæst af tegningen. Skal verificeres.">Komponenter: ${esc(kildeFor(kode))}</span>`}</div></div>
        <dl class="hl">
          <div><dt>Vejmyndighed</dt><dd>${esc(myndighed(kode))}</dd></div>
          <div><dt>Idriftsat</dt><dd>${dk(idriftsat(kode))}</dd></div>
          <div><dt>Komponenter</dt><dd class="big num">${act.length}</dd></div>
          <div><dt>Under garanti nu</dt><dd class="big num">${act.filter(k => underGaranti(k, TODAY)).length}</dd></div>
          <div><dt>Udskiftet seneste 12 mdr.</dt><dd class="big num">${removed.filter(k => k.fjernet.dato >= since).length}</dd></div>
          <div><dt>Sager i alt</dt><dd class="big num">${sager.length}</dd></div>
          ${state.role === "kontrol" ? (e => `<div><dt>Næste eftersyn senest</dt><dd>${dk(e.naeste)} ${eftPill(e)}</dd></div>`)(eftersynStatus(cases, kode, TODAY)) : ""}
        </dl></section>
      ${flags.length || garantiMiss.length ? `<section class="card full"><div class="card-h">${ico("check")}<h2>Opmærksomhedspunkter</h2></div><div class="card-b"><ul class="flaglist">
        ${flags.map(f => `<li class="advarsel">${f}</li>`).join("")}
        ${garantiMiss.map(k => `<li class="fejl"><b>Udskiftet under garanti, men faktureret:</b> ${esc(ktNavn(k.type))}, ${esc(k.pos)} (SN ${esc(k.serie)}) den ${dk(k.fjernet.dato)} i <button class="btn link" data-goto="${k.fjernet.sag}">${esc(k.fjernet.sagsnr)}</button>. Garantien gjaldt til ${dk(k.garantiTil)}.</li>`).join("")}
      </ul></div></section>` : ""}
      <section class="card full"><div class="rtabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-jtab="${k}" aria-selected="${t === k}">${l}</button>`).join("")}</div><div class="rtab-b">${tab}</div></section>
    </div>`;
  document.getElementById("j-back").addEventListener("click", () => { state.anlSel = null; render(); });
  body.querySelectorAll("[data-jtab]").forEach(b => b.addEventListener("click", () => { state.jtab = b.dataset.jtab; render(); }));
  document.getElementById("j-led")?.addEventListener("change", e => { state.jled = e.target.checked; render(); });
  document.getElementById("j-tilsyn")?.addEventListener("click", () => openTilsyn({ ...newTilsynDraft(null), kryds: kode }));
  bindTilsynLinks(body);
  bindJumps(body);
}

// System level: every component type, positions with recurring faults and possible warranty claims
function renderKomponenter(body) {
  const all = [...register(cases).values()], since = addMonths(TODAY, -12);
  const removed = all.filter(udskiftet);
  const rows = KOMPONENTTYPER.map(tp => {
    const inst = all.filter(k => k.type === tp.id && !k.fjernet), rem = removed.filter(k => k.type === tp.id);
    const ages = rem.map(k => monthsBetween(k.installeret, k.fjernet.dato));
    const top = AARSAGER.map(x => [x, rem.filter(k => k.fjernet.aarsag === x).length]).sort((p, q) => q[1] - p[1])[0];
    return { tp, inst: inst.length, rem: rem.length, rem12: rem.filter(k => k.fjernet.dato >= since).length,
      avg: ages.length ? ages.reduce((p, q) => p + q, 0) / ages.length : null, gar: rem.filter(k => underGaranti(k, k.fjernet.dato)).length, top: top && top[1] ? top[0] : "–" };
  });
  const slots = {};
  removed.filter(k => k.fjernet.dato >= since).forEach(k => { const key = `${k.anlaeg}|${k.type}|${k.slot}`; (slots[key] ||= []).push(k); });
  const gentagne = Object.values(slots).filter(l => l.length >= 2).sort((p, q) => q.length - p.length);
  const krav = removed.filter(k => underGaranti(k, k.fjernet.dato) && GARANTI_AARSAGER.includes(k.fjernet.aarsag))
    .map(k => ({ k, c: cases.find(c => c.id === k.fjernet.sag) })).filter(x => x.c && x.c.type !== "Garanti")
    .sort((p, q) => q.k.fjernet.dato.localeCompare(p.k.fjernet.dato));
  const postPris = k => POST[KTYPE[k.type].poster[0]]?.pris || 0;
  body.innerHTML = `
    <section class="card page-h">${ico("tag", true)}<div><div class="obj">Komponenter</div><h1>Komponenter og fejlhistorik</h1><div class="hint">Alle anlæg. Levetider er de krævede minimumslevetider fra Tabel 4-A. Garantien er minimumslevetiden for dele i Tabel 4-A og ellers 2 år.</div></div></section>
    <section class="card" style="margin-bottom:12px"><div class="card-h">${ico("tag")}<h2>Komponenttyper</h2><span class="meta">${all.filter(k => !k.fjernet).length} installerede komponenter på ${ANLAEG.length} anlæg</span></div>
      <div class="tbl-wrap"><table><thead><tr><th>Type</th><th class="r">Krævet levetid</th><th class="r">Garanti</th><th class="r">Installeret</th><th class="r">Udskiftet i alt</th><th class="r">Seneste 12 mdr.</th><th class="r">Gns. alder ved udskiftning</th><th class="r">Under garanti ved fejl</th><th>Hyppigste årsag</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td><b>${esc(r.tp.navn)}</b></td><td class="r num">${r.tp.levetid} år</td><td class="r num">${num(r.tp.garanti / 12)} år</td><td class="r num">${r.inst}</td><td class="r num">${r.rem || "–"}</td><td class="r num">${r.rem12 || "–"}</td>
        <td class="r num">${r.avg === null ? "–" : fmtAge(r.avg)}</td><td class="r num">${r.rem ? `${r.gar} af ${r.rem}` : "–"}</td><td>${esc(r.top)}</td></tr>`).join("")}</tbody></table></div></section>
    <div class="cols2">
      <section class="card"><div class="card-h">${ico("check")}<h2>Positioner med gentagne fejl</h2><span class="meta">2 eller flere udskiftninger på 12 måneder</span></div><div class="card-b">
        ${gentagne.length ? `<ul class="flaglist">${gentagne.map(l => `<li class="advarsel"><button class="btn link" data-junc="${esc(l[0].anlaeg)}" style="padding:0">${esc(l[0].anlaeg)}</button> · <b>${esc(ktNavn(l[0].type))}, ${esc(l[0].pos)}:</b> ${l.length} gange (${l.map(k => `${dk(k.fjernet.dato)}, ${esc(k.fjernet.aarsag)}`).join("; ")})</li>`).join("")}</ul>` : `<p class="hint" style="margin:0">Ingen positioner med gentagne fejl.</p>`}</div></section>
      <section class="card"><div class="card-h">${ico("decision")}<h2>Mulige garantikrav</h2><span class="meta">Komponenter udskiftet under garanti, men faktureret</span></div><div class="card-b">
        ${krav.length ? `<ul class="flaglist">${krav.map(({ k, c }) => `<li class="fejl"><button class="btn link" data-goto="${c.id}" style="padding:0">${esc(c.sagsnr)}</button> · ${esc(k.anlaeg)}, ${esc(ktNavn(k.type))} (${esc(k.pos)}) ${dk(k.fjernet.dato)}. Garanti til ${dk(k.garantiTil)}. Post ${esc(KTYPE[k.type].poster[0])}: ${kr(postPris(k))}. ${pill(c.status)}</li>`).join("")}</ul>
          <p class="hint" style="margin:8px 0 0">Sum af komponentposter: <b>${kr(krav.reduce((p, x) => p + postPris(x.k), 0))}</b> (eksempelpriser)</p>` : `<p class="hint" style="margin:0">Ingen.</p>`}</div></section>
    </div>`;
  bindJumps(body);
}

function renderTilbud(body) {
  const tab = state.ttab || "poster", q = (state.tq || "").trim().toLowerCase();
  const poster = POSTER.filter(p => !q || `${p.nr} ${p.tekst}`.toLowerCase().includes(q));
  const klasser = FEJLKATALOG.filter(f => !q || `${f.id} ${f.omraade} ${f.situation} ${f.en?.situation || ""}`.toLowerCase().includes(q));
  const rows = tab === "poster"
    ? Object.entries(KATEGORIER).map(([k, navn]) => { const list = poster.filter(p => p.kategori === k); return list.length ? `<tr class="kommune-row"><td colspan="4">${esc(navn)}</td></tr>` + list.map(p => `<tr class="anl-row ${p.perSag ? "" : "done"}" data-tinfo="${p.nr}" tabindex="0" aria-expanded="${!!state.pinfo["t" + p.nr]}"><td class="num" style="white-space:nowrap">${p.nr}</td><td>${esc(p.tekst)}${p.perSag ? "" : ` <span class="tag">Ikke på servicesager</span>`}</td><td>${esc(p.enhed)}</td><td class="r num">${kr(p.pris)}</td></tr>${state.pinfo["t" + p.nr] ? `<tr class="subrow"><td colspan="4">${postInfoHtml(p.nr)}</td></tr>` : ""}`).join("") : ""; }).join("")
    : klasser.map(f => `<tr><td class="num">${f.id}</td><td>${esc(f.omraade)}</td><td>${esc(f.situation)}${f.en ? `<br><small class="hint" lang="en">${esc(f.en.situation)}</small>` : ""}</td><td style="white-space:nowrap">${f.kunTilsyn ? "Kun tilsyn" : f.klasser.map(k => klasseNavn(k).replace(/^Klasse \d · /, "")).join(" eller ")}</td></tr>`).join("");
  body.innerHTML = `
    <section class="card page-h">${ico("tag", true)}<div><div class="obj">Kontrakt</div><h1>${tab === "poster" ? "Tilbudsliste" : "Responstider"}</h1></div>
      <div class="act"><input type="search" id="t-q" placeholder="${tab === "poster" ? "Søg post eller ydelse" : "Søg fejlsituation"}" value="${esc(state.tq || "")}" aria-label="Søg" style="width:260px"></div></section>
    <section class="card">
      <div class="rtabs" role="tablist"><button role="tab" data-ttab="poster" aria-selected="${tab === "poster"}">Tilbudsliste (${POSTER.length})</button><button role="tab" data-ttab="appA" aria-selected="${tab === "appA"}">Responstider · Appendix A (${FEJLKATALOG.length})</button></div>
      <div class="tbl-wrap"><table>
        <thead>${tab === "poster" ? `<tr><th>Post</th><th>Ydelse</th><th>Enhed</th><th class="r">Pris</th></tr>` : `<tr><th>Nr.</th><th>Anlægsdel</th><th>Fejltype</th><th>Responstid</th></tr>`}</thead>
        <tbody>${rows || `<tr><td colspan="4" class="empty">Ingen resultater.</td></tr>`}</tbody>
      </table></div></section>`;
  const qi = document.getElementById("t-q");
  qi.addEventListener("input", () => { state.tq = qi.value; renderTilbud(body); const n = document.getElementById("t-q"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
  body.querySelectorAll("[data-ttab]").forEach(b => b.addEventListener("click", () => { state.ttab = b.dataset.ttab; state.tq = ""; render(); }));
  body.querySelectorAll("[data-tinfo]").forEach(tr => {
    const t = () => { state.pinfo["t" + tr.dataset.tinfo] = !state.pinfo["t" + tr.dataset.tinfo]; const y = window.scrollY; render(); window.scrollTo(0, y); };
    tr.addEventListener("click", t); tr.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); t(); } });
  });
}

// ---------- SUPPLIER VIEW ----------
let draft = null;
const blankLine = () => ({ post: "", antal: 1, pris: 0, dok: {}, filer: {} });
const blankEst = () => ({ post: "", antal: 1, pris: 0 });
function newDraft() { return { sagsnr: "", anlaeg: "", dato: TODAY, tid: "", anmelder: { type: "", navn: "", ref: "", siemens: "", siemensRef: "" }, type: "", fejl: null, start: "", slut: "", anmeldelse: "", arbejde: "", tekniker: "", linjer: [blankLine()], estimat: [], udskiftninger: [], anmFiler: [], filer: [], anm: null }; }
const pl = (post, antal) => ({ ...blankLine(), post, antal, pris: POST[post].pris });
function exampleDraft() { return { ...newDraft(), anlaeg: "I2", tid: "16:45", type: "Drift", anmelder: { type: "OCC", navn: "OCC, vagthavende", ref: "", siemens: "", siemensRef: "" }, fejl: { omraade: "Signal units", situation: "Acknowledgement light or light in bicycle symbol out" }, start: `${TODAY} 17:20`, slut: `${TODAY} 18:05`, anmeldelse: "Signal A1Cy på mast 3.1 viser ikke grønt.", arbejde: "LED-enhed (grøn) i cykelsignalet defekt. Udskiftet og testet.", tekniker: "Mads Krogh",
  linjer: [pl("x.4.1.3", 1), pl("x.5.3.34", 1), pl("x.5.1.3", 1)], udskiftninger: [{ type: "led", fjern: "I2/M3.1/2/G", aarsag: "Defekt komponent", serie: "", brugt: false, restLevetid: "" }], filer: [] }; }
// A case opened from a fault report starts with the report's junction, time, reporter, description and category
function draftFromReport(r) { const d = withReport(newDraft(), r); return { ...d, fejl: { ...r.fejl }, anmelder: { siemens: "", siemensRef: "", ...d.anmelder } }; }
function editDraft(c) { const d = JSON.parse(JSON.stringify(c)); return { ...d, anmelder: { siemens: "", siemensRef: "", ...d.anmelder }, anmFiler: d.anmFiler || [], linjer: d.linjer.length ? d.linjer.map(({ post, antal, pris, dok, filer }) => ({ post, antal, pris, dok: dok || {}, filer: filer || {} })) : [blankLine()], estimat: (d.estimat || []).map(({ post, antal, pris }) => ({ post, antal, pris })), udskiftninger: d.udskiftninger || [], editId: c.id, retur: c.status === "retur", svar: "", nye: { filer: [], anmFiler: [] } }; }

// ITS may edit a case while it is in progress, or after it has been returned; anything else drops the edit draft
function dropStaleEdit() {
  if (!draft?.editId) return false;
  const st = cases.find(c => c.id === draft.editId)?.status;
  if (st === (draft.retur ? "retur" : "igang")) return false;
  draft = null; state.tried = false; state.vtab = "mine";
  toast(st === "afventer" ? "Sagen er sendt til kontrol og kan ikke ændres." : "Sagen kan ikke længere ændres.");
  return true;
}
// A new case that is being written is kept in this browser, so a reload or a closed tab does not lose it.
// Files are not kept: they must be picked again.
const DKEY = () => `signalservice-kladde-${store.user?.username || "lokal"}`;
const draftHas = d => !!(d && (d.levRef || d.anlaeg || d.arbejde || d.tekniker || d.anm || d.linjer.some(l => l.post)));
function saveDraft() {
  if (!draft || draft.editId || !draftHas(draft)) return;
  try { const d = plainDraft(draft); d.anmFiler = []; d.filer = []; d.linjer = d.linjer.map(l => ({ ...l, filer: {} })); localStorage.setItem(DKEY(), JSON.stringify({ tid: nowStamp(), d })); } catch (e) {}
}
function clearDraft() { try { localStorage.removeItem(DKEY()); } catch (e) {} }
function storedDraft() {
  try { const j = JSON.parse(localStorage.getItem(DKEY()) || "null"); if (!j?.d || !Array.isArray(j.d.linjer)) return null;
    if (j.d.anm && reports.find(r => r.id === j.d.anm)?.sag) { clearDraft(); return null; }
    return j; } catch (e) { return null; }
}
function renderLev() {
  dropStaleEdit();
  const mine = cases.slice().sort((a, b) => (b.status === "retur") - (a.status === "retur") || b.dato.localeCompare(a.dato));
  const retur = mine.filter(c => c.status === "retur").length, nyeAnm = reports.filter(r => !r.aabnet).length;
  setNav([["anm", "Fejlmeldinger", nyeAnm ? `${nyeAnm} ny${nyeAnm === 1 ? "" : "e"}` : reports.filter(r => !r.sag).length, nyeAnm > 0], ["ny", draft?.editId ? "Ret sag" : draft?.anm ? "Ny sag fra fejlmelding" : "Ny sag"], ["mine", "Mine sager", retur ? `${retur} sendt retur` : mine.length, retur > 0]], state.vtab, "vtab", k => { state.vtab = k; render(); });
  app.innerHTML = `<div id="vbody"></div>`;
  const vb = document.getElementById("vbody");
  if (state.vtab === "mine") return renderMine(vb, mine);
  if (state.vtab === "anm") return renderReports(vb, "lev");
  if (!draft) draft = newDraft();
  renderForm(vb);
}

function renderMine(vb, mine) {
  const pane = listPane(cases.map(c => ({ c, checks: [] })), state.lf, { presets: LEV_PRESETS, order: LEV_ORDER, labels: LEV_LABEL, showDev: false, selKey: "vsel", defaults: ["retur", "afventer"], obj: "Mine sager" });
  const sel = pane.sel?.c;
  const lastMsg = c => c.log.filter(e => e.fra === BYG).pop()?.tekst;
  vb.innerHTML = `<div class="console">${pane.html}
    <div id="vdetail">${sel ? `<div class="record">
      <section class="card full">${recHeader(sel, LEV_LABEL)}</section>
      <div class="rec-main"><section class="card">${recTabs(sel, null)}</section></div>
      <aside class="rec-side"><section class="card"><div class="card-h">${ico("decision")}<h2>Status</h2></div><div class="card-b decide">
        ${sel.status === "retur" ? `<div class="edit-banner"><b>Bygherren har sendt sagen retur:</b><span>${esc(lastMsg(sel))}</span></div><button class="btn primary" id="v-edit">Ret og genindsend</button>`
          : sel.status === "igang" ? `<div class="edit-banner"><b>Sagen er i gang.</b><span>Den er ikke sendt til bygherren endnu. Bygherren kan se den, men ikke afgøre den.</span></div><button class="btn primary" id="v-edit">Fortsæt sagen</button>`
          : `<div class="lock"><b>🔒 Sagen er låst.</b><br>${sel.status === "afventer" ? "Den ligger til kontrol hos bygherren." : `Bygherren har truffet afgørelse: ${STATUS[sel.status]}.`} Du kan først ændre i den, hvis bygherren sender den retur med kommentarer.</div>`}
      </div></section></aside>
    </div>` : `<div class="card empty">Ingen sager matcher filtrene.</div>`}</div></div>`;
  pane.bind(vb, () => renderMine(vb, mine), "vdetail");
  bindRtabs(vb);
  document.getElementById("v-edit")?.addEventListener("click", () => { draft = editDraft(sel); state.tried = false; state.vtab = "ny"; render(); });
}

function renderForm(vb) {
  const editing = !!draft.editId, retur = editing && draft.retur, fra = draft.anm ? reports.find(r => r.id === draft.anm) : null;
  const ro = draft.anm ? "readonly" : "", dis = draft.anm ? "disabled" : "";
  vb.innerHTML = `<div class="form-split">
    <form class="form" id="vform" novalidate>
      ${retur ? `<div class="edit-banner card"><b>Du retter ${esc(draft.sagsnr)}, som bygherren har sendt retur:</b><span>"${esc(cases.find(c => c.id === draft.editId).log.filter(e => e.fra === BYG).pop()?.tekst)}"</span>
        <div class="field"><label for="f-svar">Dit svar til bygherren <span class="req">*</span></label><textarea id="f-svar" rows="2" placeholder="Fx: Fotos før udbedring og politiets kvittering er vedhæftet."></textarea></div></div>` : ""}
      ${!editing && !draftHas(draft) && storedDraft() ? `<div class="edit-banner card"><b>Du har en kladde fra ${dkStamp(storedDraft().tid)}, som ikke blev gemt eller sendt.</b><span>Ny sag${storedDraft().d.anlaeg ? ` på ${esc(storedDraft().d.anlaeg)}` : ""}. Vedhæftede filer skal vælges igen.</span>
        <div class="row"><button type="button" class="btn primary" id="k-resume">Fortsæt kladden</button><button type="button" class="btn" id="k-drop">Kassér kladden</button></div></div>` : ""}
      ${editing && !retur ? `<div class="edit-banner card"><b>${esc(draft.sagsnr)} er i gang.</b><span>Gem undervejs. Sagen låses, når du sender den til kontrol.</span></div>` : ""}
      ${draft.anm ? `<div class="note card" style="padding:12px 16px"><b>Fra fejlmelding ${esc(fra?.nr || "")}</b>${fra ? ` · ${esc(fra.anmelder.org)}, ${esc(fra.kontakt.navn)} · fejlmeldt ${dkStamp(fra.tid)}` : ""}<br><span class="hint">Kryds, tidspunkt, anmelder og beskrivelse kommer fra fejlmeldingen og kan ikke ændres. Dokumentation for anmeldelsen er ikke påkrævet.</span></div>` : ""}
      <fieldset><legend>Sag</legend><div class="fgrid">
        <div class="field"><span class="lbl">Sagsnummer</span><b class="mono fval" id="f-sagsnr">${esc(editing ? draft.sagsnr : nextSagsnr(cases))}</b>${editing ? "" : `<span class="hint">Tildeles, når sagen gemmes første gang.</span>`}</div>
        <div class="field"><label for="f-anlaeg">Anlæg <span class="req">*</span></label><select id="f-anlaeg" ${dis}><option value="">Vælg anlæg…</option>${KOMMUNER.map(k => `<optgroup label="${k}">${ANLAEG.filter(a => a.kommune === k).map(a => `<option value="${esc(a.kode)}">${esc(a.kode)} – ${esc(a.navn)}</option>`).join("")}</optgroup>`).join("")}</select></div>
        <div class="field"><label for="f-dato">Dato fejlen blev ${draft.anm ? "meldt" : "registreret"} <span class="req">*</span></label>${d24("f-dato", draft.dato, ro)}</div>
        <div class="field"><label for="f-tid">Klokkeslæt for ${draft.anm ? "fejlmeldingen" : "registrering"} <span class="req">*</span></label>${t24("f-tid", "", ro)}</div>
        <div class="field"><label for="f-levref">Jeres egen reference</label><input type="text" id="f-levref" class="mono" maxlength="60" placeholder="Valgfrit"></div>
        <div class="field wide"><span class="lbl" id="f-type-lbl">Sagstype <span class="req">*</span></span><div class="radios" role="radiogroup" aria-labelledby="f-type-lbl" id="f-type">${TYPER.map(t => `<label class="${tyClass(t)}"><input type="radio" name="f-type" value="${t}"><span>${t}</span></label>`).join("")}</div></div>
      </div></fieldset>
      <fieldset><legend>Anmeldelse</legend><div class="fgrid">
        <div class="field"><label for="f-anm-type">Anmeldt af <span class="req">*</span></label><select id="f-anm-type" ${dis}><option value="">Vælg…</option>${ANMELDERE.map(a => `<option>${a}</option>`).join("")}</select></div>
        <div class="field"><label for="f-anm-navn">Navn og evt. afdeling <span class="req">*</span></label><input type="text" id="f-anm-navn" placeholder="Fx Herlev Kommune, Vej & Park" ${ro}></div>
        <div class="field"><label for="f-anm-ref">Anmelders reference <span class="req" id="ref-req" hidden>*</span></label><input type="text" id="f-anm-ref" placeholder="Politiets j.nr. eller kommunens sagsnr." ${ro}><span class="hint">Påkrævet ved skade og politianmeldelser.</span></div>
        <div class="field wide" id="occ-box" hidden>
          <div class="flash" role="status"><b>Husk, fejlen skal være meldt til Siemens Customer Support først.</b></div>
          <div class="fgrid" style="margin-top:10px">
            <div class="field"><label for="f-siemens">Anmeldt til Siemens Customer Support? <span class="req">*</span></label><select id="f-siemens"><option value="">Vælg…</option>${SIEMENS.map(x => `<option>${x}</option>`).join("")}</select></div>
            <div class="field"><label for="f-siemens-ref">Siemens sagsnummer</label><input type="text" id="f-siemens-ref" placeholder="Hvis det er oplyst"></div>
          </div></div>
        <div class="field"><label for="f-omr">Anlægsdel <span class="req" id="omr-req">*</span></label><select id="f-omr"><option value="">Vælg…</option>${OMRAADER.map(o => `<option>${esc(o)}</option>`).join("")}</select></div>
        <div class="field" style="grid-column: span 2"><label for="f-sit">Fejltype (Appendix A) <span class="req" id="sit-req">*</span></label><select id="f-sit"></select></div>
        <div class="field wide"><span class="hint" id="klasse-info"></span></div>
        <div class="field wide"><label for="f-anmeldelse">Beskrivelse af anmeldelsen <span class="req">*</span></label><textarea id="f-anmeldelse" rows="2" ${ro}></textarea></div>
        ${fra?.filer?.length ? `<div class="field wide"><span class="lbl">Filer fra fejlmeldingen</span>${filesHtml(fra.filer)}</div>` : ""}
        <div class="field wide"><label for="f-anmfiler">Dokumentation for anmeldelsen <span class="req" id="anmdoc-req">*</span></label><label class="filebtn"><input type="file" id="f-anmfiler" multiple><span>Vælg filer</span></label>
          <span class="hint" id="anmdoc-hint">Fx mail, sms eller skærmbillede af fejlmeldingen. Påkrævet, undtagen ved skade, garanti og eftersyn.</span>
          <ul class="files" id="anmfile-list" style="margin-top:6px"></ul></div>
      </div></fieldset>
      <fieldset><legend>Udført arbejde</legend><div class="fgrid">
        <div class="field wide"><label for="f-arbejde">Beskrivelse af arbejdet <span class="req">*</span></label><textarea id="f-arbejde" rows="3"></textarea></div>
        <div class="field"><label for="f-tekniker">Tekniker <span class="req">*</span></label><input type="text" id="f-tekniker"></div>
        <div class="field"><label for="f-start-d">Arbejde startet <span class="req">*</span></label>${dt24("f-start", draft.start)}</div>
        <div class="field"><label for="f-slut-d">Arbejde afsluttet <span class="req">*</span></label>${dt24("f-slut", draft.slut)}</div>
      </div></fieldset>
      <fieldset id="lines-fs"><legend>Proforma-faktura <span class="req">*</span></legend>
        <div class="tbl-wrap" id="lines"><table class="lines"><thead><tr><th>Post fra tilbudslisten</th><th>Antal</th><th class="r">Enhedspris</th><th class="r">Beløb</th><th></th></tr></thead><tbody id="lines-body"></tbody>
          <tfoot><tr><td colspan="3">I alt ekskl. moms</td><td class="r num" id="lines-total"></td><td></td></tr></tfoot></table></div>
        <button type="button" class="btn small" id="add-line" style="margin-top:8px">+ Tilføj linje</button>
        <p class="hint" style="font-size:12.5px;color:var(--muted);margin:8px 0 0">Kun poster fra tilbudslisten. Prisen hentes fra kontrakten og kan ikke ændres. ⓘ viser beskrivelsen af posten. Under hver post står den dokumentation, posten kræver.</p>
      </fieldset>
      <fieldset id="est-fs" ${draft.type === "Skade" ? "" : "hidden"}><legend>Anslåede arbejder og materiel (valgfrit)</legend>
        <p class="hint" style="margin:0 0 8px">Til orientering for bygherren. Skal ikke godkendes.</p>
        <div class="tbl-wrap"><table class="lines"><thead><tr><th>Post fra tilbudslisten</th><th>Antal</th><th class="r">Beløb</th><th></th></tr></thead><tbody id="est-body"></tbody>
          <tfoot><tr><td colspan="2">Anslået i alt ekskl. moms</td><td class="r num" id="est-total"></td><td></td></tr></tfoot></table></div>
        <button type="button" class="btn small" id="add-est" style="margin-top:8px">+ Tilføj linje til estimatet</button>
      </fieldset>
      <fieldset id="f-udsk"><legend>Udskiftede komponenter</legend>
        <div id="udsk-box"></div>
        <button type="button" class="btn small" id="add-udsk" style="margin-top:8px">+ Tilføj udskiftet komponent</button>
      </fieldset>
      <fieldset><legend>Dokumentation for udført arbejde <span class="req" id="filer-req">*</span></legend>
        <div class="field"><label for="f-filer">Fotos, målinger, rapporter <span id="filer-hint">(mindst én fil)</span></label><label class="filebtn"><input type="file" id="f-filer" multiple><span>Vælg filer</span></label><span class="hint">I prototypen gemmes kun filnavnene.</span></div>
        <ul class="files" id="file-list" style="margin-top:8px"></ul>
      </fieldset>
      <div class="row card" style="padding:12px 16px"><button type="submit" class="btn primary" id="f-submit" data-label="${retur ? "Genindsend sag" : "Send til kontrol"}">${retur ? "Genindsend sag" : "Send til kontrol"}</button>
        ${retur ? "" : `<button type="button" class="btn" id="f-save">Gem${editing ? "" : " som igangværende sag"}</button>`}
        ${editing ? `<button type="button" class="btn" id="f-cancel">Annullér</button>` : draft.anm ? `<button type="button" class="btn" id="f-cancel">Annullér</button>` : `<button type="button" class="btn" id="f-clear">Ryd formular</button><button type="button" class="btn link" id="f-example">Udfyld eksempel</button>`}</div>
    </form>
    <aside class="card sticky-side"><div class="card-h">${ico("ready")}<h2>Klar til at sende?</h2></div><div class="card-b" id="pre"></div></aside>
    <div class="mbar" id="mbar" hidden><span id="mbar-t"></span><button type="button" class="btn small" id="mbar-go">Gå til næste</button></div>
  </div>`;
  fillForm(); bindForm();
}

function fillForm() {
  state.touched = new Set();
  const v = (id, val) => { document.getElementById(id).value = val; };
  v("f-levref", draft.levRef || ""); v("f-anlaeg", draft.anlaeg); setDate("f-dato", draft.dato); v("f-tid", draft.tid);
  v("f-anm-type", draft.anmelder.type); v("f-anm-navn", draft.anmelder.navn); v("f-anm-ref", draft.anmelder.ref);
  v("f-anmeldelse", draft.anmeldelse); v("f-arbejde", draft.arbejde); v("f-tekniker", draft.tekniker);
  if (draft.retur) v("f-svar", draft.svar);
  v("f-omr", draft.fejl?.omraade || "");
  ["start", "slut"].forEach(k => { const [d, t] = (draft[k] || "").split(" "); setDate(`f-${k}-d`, d || ""); v(`f-${k}-t`, t || ""); });
  document.getElementById("est-fs").hidden = draft.type !== "Skade";
  renderFejl();
  v("f-siemens", draft.anmelder.siemens || ""); v("f-siemens-ref", draft.anmelder.siemensRef || "");
  document.querySelectorAll('[name="f-type"]').forEach(r => r.checked = r.value === draft.type);
  syncUdsk(); renderLines(); renderEst(); renderUdsk(); renderFiles(); preCheck();
}

// Description of a post in Danish and English, and the documentation it needs
function postInfoHtml(nr) {
  const p = POST[nr], b = p?.beskrivelse, k = dokKrav(nr);
  const doc = [...k.filer.map(f => FILTYPER[f]), k.mast ? "mast nr." : "", k.fraTil ? "mast nr. kablet går fra og til" : "", k.retning ? "retning" : "", k.sn ? "serienr. på defekt og ny enhed" : "", POST_KTYPE[nr] ? "udskiftet komponent (position, årsag" + (KTYPE[POST_KTYPE[nr]].sn ? ", nyt serienr." : "") + ")" : ""].filter(Boolean);
  return `<div class="pinfo">${b ? `<div><b>Beskrivelse</b><p>${esc(b.da)}</p></div><div lang="en"><b>Description</b><p>${esc(b.en)}</p></div>` : `<p class="hint" style="margin:0">Posten er ikke beskrevet i "Supplementary Description of Cost Items"${nr.startsWith("x.7.") ? " (VO-0001 reservedele)" : ""}.</p>`}
    <div><b>Dokumentation</b><p>${doc.length ? esc(doc.map((x, i) => i ? x.charAt(0).toLowerCase() + x.slice(1) : x).join(", ")) : "Ingen særlige krav ud over sagens dokumentation."}</p></div>
    ${b ? `<small class="hint">Kilde: ${esc(POSTTEKST.kilde)}</small>` : ""}</div>`;
}
// Fields and files a line needs, under the line in the form
function lineDocForm(l, i, k, masts) {
  const d = l.dok || {};
  const mastSel = (val, attrs, label) => `<select ${attrs} aria-label="${esc(label)}"><option value="">${draft.anlaeg ? "Vælg mast…" : "Vælg anlæg først"}</option>${masts.map(m => `<option ${m === val ? "selected" : ""}>${esc(m)}</option>`).join("")}</select>`;
  const field = (label, ctl) => `<div class="field"><label>${label} <span class="req">*</span></label>${ctl}</div>`;
  const parts = [];
  if (k.mast) for (let j = 0; j < mastAntal(l); j++) parts.push(field(`Mast nr.${mastAntal(l) > 1 ? ` (${j + 1})` : ""}`, mastSel((d.master || [])[j], `id="ld-${i}-mast-${j}" data-ld="${i}" data-lk="master" data-lj="${j}"`, `Mast nr. ${j + 1}, post ${l.post}`)));
  if (k.fraTil) { parts.push(field("Kabel fra mast nr.", mastSel(d.fra, `id="ld-${i}-fra" data-ld="${i}" data-lk="fra"`, `Fra mast, post ${l.post}`))); parts.push(field("Til mast nr.", mastSel(d.til, `id="ld-${i}-til" data-ld="${i}" data-lk="til"`, `Til mast, post ${l.post}`))); }
  if (k.retning) parts.push(field("Retning / høj-lav", `<input type="text" id="ld-${i}-retning" data-ld="${i}" data-lk="retning" value="${esc(d.retning || "")}" placeholder="Fx mod nord, høj">`));
  if (k.sn) { parts.push(field("Serienr. defekt enhed", `<input type="text" id="ld-${i}-snGl" data-ld="${i}" data-lk="snGl" value="${esc(d.snGl || "")}">`)); parts.push(field("Serienr. ny enhed", `<input type="text" id="ld-${i}-snNy" data-ld="${i}" data-lk="snNy" value="${esc(d.snNy || "")}">`)); }
  k.filer.forEach(f => { const list = l.filer?.[f] || [];
    parts.push(`<div class="field"><label>${esc(FILTYPER[f])} <span class="req">*</span></label><label class="filebtn"><input type="file" multiple id="ld-${i}-${f}" data-lf="${i}" data-kind="${f}" aria-label="${esc(FILTYPER[f])}, post ${l.post}"><span>Vælg filer</span></label>
      ${list.length ? `<ul class="files">${list.map((x, j) => `<li>${fileChip(x)} <button type="button" class="btn link" data-lfdel="${i}|${f}|${j}" aria-label="Fjern ${esc(fileRef(x).name)}" style="padding:0 2px">×</button></li>`).join("")}</ul>` : ""}</div>`); });
  return `<div class="ldoc-form"><b>Dokumentation for ${esc(l.post)}</b>${POST_KTYPE[l.post] ? `<span class="hint">Mast, signalhoved og serienumre angives under Udskiftede komponenter.</span>` : ""}<div class="fgrid">${parts.join("")}</div></div>`;
}
function renderLines() {
  const masts = draft.anlaeg ? masterFor(draft.anlaeg) : [];
  document.getElementById("lines-body").innerHTML = draft.linjer.map((l, i) => {
    const p = POST[l.post], k = p ? dokKrav(l.post) : null;
    const main = `<tr id="line-${i}">
      <td><select id="ln-${i}-post" data-i="${i}" data-k="post" aria-label="Post linje ${i + 1}"><option value="">Vælg post…</option>${Object.entries(KATEGORIER).map(([kat, navn]) => `<optgroup label="${esc(navn)}">${POSTER.filter(o => o.kategori === kat && o.perSag).map(o => `<option value="${o.nr}" ${o.nr === l.post ? "selected" : ""}>${o.nr} ${esc(o.tekst)}</option>`).join("")}</optgroup>`).join("")}</select></td>
      <td style="white-space:nowrap"><input type="number" min="0" step="any" id="ln-${i}-antal" data-i="${i}" data-k="antal" value="${l.antal}" aria-label="Antal linje ${i + 1}"> <span style="font-size:13px;color:var(--muted)">${esc(p?.enhed || "")}</span></td>
      <td class="r num">${p ? kr(p.pris) : "–"}</td>
      <td class="r num" id="ls-${i}">${kr(lineSum(l))}</td>
      <td style="white-space:nowrap">${p ? `<button type="button" class="btn link" data-pinfo="${i}" aria-expanded="${!!state.pinfo[i]}" aria-label="Beskrivelse af post ${l.post}" title="Beskrivelse af posten">ⓘ</button>` : ""}<button type="button" class="btn link" data-del="${i}" aria-label="Fjern linje ${i + 1}">Fjern</button></td></tr>`;
    const info = p && state.pinfo[i] ? `<tr class="subrow"><td colspan="5">${postInfoHtml(l.post)}</td></tr>` : "";
    const doc = k && (k.filer.length || k.mast || k.fraTil) ? `<tr class="subrow"><td colspan="5">${lineDocForm(l, i, k, masts)}</td></tr>` : "";
    return main + info + doc;
  }).join("");
  document.getElementById("lines-total").textContent = kr(total(draft));
}
// Estimate before the work: posts and quantities only
function renderEst() {
  document.getElementById("est-body").innerHTML = draft.estimat.map((l, i) => `<tr>
      <td><select data-ei="${i}" data-ek="post" aria-label="Post i estimatet, linje ${i + 1}"><option value="">Vælg post…</option>${Object.entries(KATEGORIER).map(([kat, navn]) => `<optgroup label="${esc(navn)}">${POSTER.filter(o => o.kategori === kat && o.perSag).map(o => `<option value="${o.nr}" ${o.nr === l.post ? "selected" : ""}>${o.nr} ${esc(o.tekst)}</option>`).join("")}</optgroup>`).join("")}</select></td>
      <td style="white-space:nowrap"><input type="number" min="0" step="any" data-ei="${i}" data-ek="antal" value="${l.antal}" aria-label="Anslået antal, linje ${i + 1}"> <span style="font-size:13px;color:var(--muted)">${esc(POST[l.post]?.enhed || "")}</span></td>
      <td class="r num" id="es-${i}">${kr(lineSum(l))}</td>
      <td><button type="button" class="btn link" data-edel="${i}" aria-label="Fjern linje ${i + 1} fra estimatet">Fjern</button></td></tr>`).join("") || `<tr><td colspan="4" class="hint">Intet estimat.</td></tr>`;
  document.getElementById("est-total").textContent = kr(draft.estimat.reduce((t, l) => t + lineSum(l), 0));
}
// File lists: when editing a returned case, earlier files stay and new ones are marked "Ny"
const FILE_LISTS = { filer: "file-list", anmFiler: "anmfile-list" };
function renderFiles() {
  for (const [key, el] of Object.entries(FILE_LISTS)) {
    const nye = draft.editId ? draft.nye[key] : draft[key];
    const existing = draft.editId ? draft[key].filter(f => !nye.includes(f)) : [];
    document.getElementById(el).innerHTML = existing.map(f => `<li>${fileChip(f)}</li>`).join("") + nye.map((f, i) => `<li>${draft.editId ? "Ny: " : ""}${fileChip(f)} <button type="button" class="btn link" data-delfile="${i}" data-key="${key}" aria-label="Fjern ${esc(f)}" style="padding:0 2px">×</button></li>`).join("");
  }
}
// Rows for replaced components: one per component post on the invoice, filled in by ITS
const udskKrav = () => { const k = {}; draft.linjer.forEach(l => { const t = POST_KTYPE[l.post]; if (t) k[t] = (k[t] || 0) + Math.round(l.antal || 0); }); return k; };
function syncUdsk() {
  Object.entries(udskKrav()).forEach(([t, n]) => { for (let i = draft.udskiftninger.filter(u => u.type === t).length; i < n; i++) draft.udskiftninger.push({ type: t, fjern: "", aarsag: "", serie: "", brugt: false, restLevetid: "" }); });
}
function renderUdsk() {
  const box = document.getElementById("udsk-box");
  const krav = Object.entries(udskKrav());
  const intro = krav.length ? `<p class="hint" style="margin:0 0 8px">Fakturaen indeholder ${krav.map(([t, n]) => `${n} × ${ktNavn(t).toLowerCase()}`).join(", ")}. Vælg hvilke komponenter der er skiftet, og angiv årsag og nyt serienummer.</p>`
    : `<p class="hint" style="margin:0 0 8px">Ingen komponentposter på fakturaen. Tilføj kun en linje, hvis der er skiftet komponenter, fx under garanti.</p>`;
  if (!draft.anlaeg) { box.innerHTML = intro + `<p class="hint" style="margin:0">Vælg anlæg først.</p>`; return; }
  const reg = register(cases, currentDraftCase());
  box.innerHTML = intro + (draft.udskiftninger.length ? `<div class="tbl-wrap"><table class="lines">
    <thead><tr><th>Type</th><th>Komponent på ${esc(draft.anlaeg)}</th><th>Årsag</th><th>Nyt serienr.</th><th></th></tr></thead>
    <tbody>${draft.udskiftninger.map((u, i) => { const k = reg.get(u.fjern); return `<tr>
      <td><select id="u-${i}-type" data-u="${i}" data-uk="type" aria-label="Komponenttype ${i + 1}"><option value="">Vælg…</option>${[...new Set(KOMPONENTTYPER.map(t => t.gruppe))].map(g => `<optgroup label="${esc(g)}">${KOMPONENTTYPER.filter(t => t.gruppe === g).map(t => `<option value="${t.id}" ${t.id === u.type ? "selected" : ""}>${esc(t.navn)}</option>`).join("")}</optgroup>`).join("")}</select></td>
      <td><select id="u-${i}-fjern" data-u="${i}" data-uk="fjern" aria-label="Udskiftet komponent ${i + 1}" ${u.type ? "" : "disabled"}><option value="">Vælg position…</option>${aktive(reg, draft.anlaeg, u.type).map(c => `<option value="${esc(c.id)}" ${c.id === u.fjern ? "selected" : ""}>${esc(c.pos)} · SN ${esc(c.serie)}</option>`).join("")}</select>
        ${k ? `<small class="hint" style="display:block;margin-top:4px">Installeret ${dk(k.installeret)} (${fmtAge(monthsBetween(k.installeret, draft.dato || TODAY))}) · ${underGaranti(k, draft.dato || TODAY) ? `<b style="color:var(--warning)">under garanti til ${dk(k.garantiTil)}</b>` : "garanti udløbet"}</small>` : ""}</td>
      <td><select id="u-${i}-aarsag" data-u="${i}" data-uk="aarsag" aria-label="Årsag ${i + 1}"><option value="">Vælg…</option>${AARSAGER.map(x => `<option ${x === u.aarsag ? "selected" : ""}>${x}</option>`).join("")}</select></td>
      <td><input type="text" id="u-${i}-serie" data-u="${i}" data-uk="serie" value="${esc(u.serie)}" placeholder="${KTYPE[u.type]?.sn ? "SN på ny komponent" : "SN (valgfrit)"}" aria-label="Nyt serienummer ${i + 1}"></td>
      <td><button type="button" class="btn link" data-udel="${i}" aria-label="Fjern udskiftning ${i + 1}">Fjern</button></td></tr>`; }).join("")}</tbody></table></div>` : "");
}

// Failure situation list for the chosen area, and the class and deadlines it gives
function renderFejl() {
  const sit = document.getElementById("f-sit"), omr = draft.fejl?.omraade || "";
  sit.innerHTML = `<option value="">${omr ? "Vælg…" : "Vælg anlægsdel først"}</option>` + FEJLKATALOG.filter(f => f.omraade === omr && !f.kunTilsyn).map(f => `<option value="${f.id}" ${f.id === draft.fejl?.id ? "selected" : ""}>${f.id} · ${esc(f.situation)}</option>`).join("");
  sit.disabled = !omr;
  const eft = draft.type === "Eftersyn";
  document.getElementById("omr-req").hidden = eft; document.getElementById("sit-req").hidden = eft;
  const rt = responsTid(draft);
  document.getElementById("klasse-info").innerHTML = eft && !rt ? "Fejltype er ikke påkrævet ved eftersyn." : rt
    ? `<b>${rt.f.klasser.map(klasseNavn).join(" eller ")}.</b> ${rt.respFrist ? `Arbejdet skal startes senest ${dkStamp(rt.respFrist)}${rt.flere ? " (strengeste klasse; bygherren kan vælge den anden ved tilsyn)" : ""}` : "Frist efter aftale"}.`
    : "Vælg anlægsdel og fejltype fra Appendix A. Fejlklassen bestemmer responstiden.";
}

function currentDraftCase() {
  const orig = draft.editId && cases.find(c => c.id === draft.editId);
  return { ...draft, linjer: draft.linjer.filter(l => l.post), id: draft.editId || "__draft", seq: orig ? orig.seq : Infinity };
}
// ---------- WHAT IS MISSING ----------
// Each missing or wrong item names its control. A control is marked red with a short explanation once
// the user has left it, or for all of them after "Send til kontrol". Each section shows its own status,
// and the list on the right (a bar at the bottom on phones) leads straight to each control.
const secName = fs => { const lg = fs?.querySelector(":scope > legend"); return lg ? [...lg.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim() : ""; };
const inlineMsg = msg => { const t = msg.replace(/^(Post [^:]+|Komponent \d+[^:]*): /, ""); return t.charAt(0).toUpperCase() + t.slice(1); };
const ctlFor = id => document.getElementById(id) || (id.startsWith("ln-") ? document.getElementById("lines") : null);
function placeErr(el, msg) {
  const d = document.createElement("div"); d.className = "ferr"; d.textContent = msg;
  const field = el.closest(".field");
  if (el.tagName === "FIELDSET") { d.classList.add("box"); el.querySelector(":scope > legend").after(d); return; }
  if (field) { if (!field.querySelector(":scope > .ferr")) field.appendChild(d); return; }
  const td = el.closest("td");
  if (td) { if (!td.querySelector(":scope > .ferr")) td.appendChild(d); return; }
  el.after(d);
}
function jumpTo(id) {
  const el = ctlFor(id); if (!el) return;
  const box = el.closest(".field, td, fieldset") || el;
  box.scrollIntoView({ behavior: "smooth", block: "center" });
  const f = el.matches("input, select, textarea, button") ? el : el.querySelector("input:not([type=hidden]), select, textarea, button");
  setTimeout(() => f?.focus({ preventScroll: true }), 350);
}
const byPosition = list => list.map(m => ({ ...m, el: ctlFor(m.id) })).sort((x, y) => !x.el ? 1 : !y.el ? -1 : x.el.compareDocumentPosition(y.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
function preCheck() {
  // a delayed call can arrive after the form has been closed
  if (!draft || !document.getElementById("vform")) return { miss: [], blockers: [], first: null };
  saveDraft();
  const miss = missingFields({ ...draft, editId: draft.retur ? draft.editId : undefined });
  const ch = runChecks(currentDraftCase(), cases);
  const blockers = ch.filter(r => r.block);
  // conditional bits of the form
  document.getElementById("ref-req").hidden = !(draft.type === "Skade" || draft.anmelder.type === "Politi");
  const noAnm = NO_ANM_DOC.includes(draft.type) || !!draft.anm;
  document.getElementById("anmdoc-req").hidden = noAnm;
  document.getElementById("anmdoc-hint").textContent = draft.anm ? "Ikke påkrævet. Fejlmeldingen i AAMS er dokumentationen." : NO_ANM_DOC.includes(draft.type) ? `Ikke påkrævet ved ${draft.type.toLowerCase()}, men vedhæft gerne.` : "Fx mail, sms eller skærmbillede af fejlmeldingen.";
  const lineDocs = draft.linjer.some(l => l.post && dokKrav(l.post).filer.length);
  document.getElementById("filer-req").hidden = lineDocs;
  document.getElementById("filer-hint").textContent = lineDocs ? "(valgfrit, posterne har deres egen dokumentation)" : "";
  const occ = document.getElementById("occ-box"), isOcc = draft.anmelder.type === "OCC";
  if (occ.hidden === isOcc) occ.hidden = !isOcc;

  // marks and explanations at the controls
  const form = document.getElementById("vform");
  form.querySelectorAll(".invalid").forEach(e => e.classList.remove("invalid"));
  form.querySelectorAll(".ferr").forEach(e => e.remove());
  const items = byPosition([...miss.map(m => ({ id: m.id, label: m.label, kind: "miss" })), ...blockers.filter(r => r.felt).map(r => ({ id: r.felt, label: `${r.title}. ${r.text}`, kind: "fejl" }))]);
  const shown = it => it.kind === "fejl" || state.tried || state.touched.has(it.id);
  items.filter(shown).forEach(it => { if (!it.el) return; it.el.classList.add("invalid"); placeErr(it.el, it.kind === "fejl" ? it.label : inlineMsg(it.label)); });

  // status per section
  form.querySelectorAll(":scope > fieldset").forEach(fs => {
    const lg = fs.querySelector(":scope > legend"); if (!lg || fs.hidden) return;
    lg.querySelector(".secstat")?.remove();
    const n = items.filter(it => it.el && fs.contains(it.el)).length;
    const needs = fs.querySelector(".req:not([hidden])") || (fs.id === "f-udsk" && draft.udskiftninger.length);
    if (!n && !needs) return;
    lg.insertAdjacentHTML("beforeend", n ? `<span class="secstat todo">${n} mangler</span>` : `<span class="secstat done">✓ Udfyldt</span>`);
  });

  // the list on the right, grouped by section in form order
  const groups = [];
  items.forEach(it => { const sec = secName(it.el?.closest("#vform > fieldset")) || (it.el?.closest(".edit-banner") ? "Svar til bygherren" : "Øvrigt"); const g = groups.find(x => x.sec === sec) || (groups.push({ sec, list: [] }), groups.at(-1)); g.list.push(it); });
  const blockNoField = blockers.filter(r => !r.felt);
  const n = items.length + blockNoField.length;
  const warn = ch.filter(r => !r.block && r.level !== "ok");
  document.getElementById("pre").innerHTML = (n
    ? `<div class="todo-h"><b>${n} ${n === 1 ? "ting mangler" : "ting mangler"}</b><span>før sagen kan sendes til kontrol. Klik på et punkt for at gå til feltet.</span></div>
       ${groups.map(g => `<div class="todo-g"><span class="todo-t">${esc(g.sec)}</span><ul>${g.list.map(it => `<li class="${it.kind}"><button type="button" class="todo-i" data-jump="${esc(it.id)}">${esc(it.label)}</button></li>`).join("")}</ul></div>`).join("")}
       ${blockNoField.length ? `<div class="todo-g"><span class="todo-t">Skal rettes</span><ul>${blockNoField.map(r => `<li class="fejl"><span class="todo-i">${esc(r.title)}. ${esc(r.text)}</span></li>`).join("")}</ul></div>` : ""}`
    : `<p class="ready">Alt er udfyldt. Sagen kan sendes til kontrol.</p>`)
    + (warn.length ? `<div class="todo-g"><span class="todo-t">Bygherren vil se</span>${checksHtml(warn)}</div>` : "");
  document.querySelectorAll("#pre [data-jump]").forEach(bt => bt.addEventListener("click", () => jumpTo(bt.dataset.jump)));

  // send button and the bar on phones
  const sb = document.getElementById("f-submit");
  sb.textContent = `${sb.dataset.label}${n ? ` · ${n} mangler` : ""}`;
  const bar = document.getElementById("mbar");
  if (bar) { bar.hidden = !n; document.getElementById("mbar-t").textContent = `${n} ${n === 1 ? "ting mangler" : "ting mangler"}`; bar.dataset.first = items[0]?.id || ""; }
  return { miss, blockers, first: items[0]?.id };
}

function bindForm() {
  const f = document.getElementById("vform");
  f.addEventListener("focusout", e => {
    // the control and its containers count as visited, so a left-empty field is explained right away
    for (let el = e.target; el && el !== f; el = el.parentElement) if (el.id) state.touched.add(el.id);
    setTimeout(preCheck, 0);
  });
  document.getElementById("mbar-go")?.addEventListener("click", () => { state.tried = true; const { first } = preCheck(); if (first) jumpTo(first); });
  const map = { "f-levref": v => draft.levRef = v, "f-anlaeg": v => draft.anlaeg = v, "f-dato": v => draft.dato = parseDk(v), "f-tid": v => draft.tid = v, "f-anm-type": v => draft.anmelder.type = v, "f-anm-navn": v => draft.anmelder.navn = v, "f-anm-ref": v => draft.anmelder.ref = v, "f-siemens": v => draft.anmelder.siemens = v, "f-siemens-ref": v => draft.anmelder.siemensRef = v, "f-anmeldelse": v => draft.anmeldelse = v, "f-arbejde": v => draft.arbejde = v, "f-tekniker": v => draft.tekniker = v, "f-svar": v => draft.svar = v, "f-start-d": () => draft.start = dtValue("f-start"), "f-start-t": () => draft.start = dtValue("f-start"), "f-slut-d": () => draft.slut = dtValue("f-slut"), "f-slut-t": () => draft.slut = dtValue("f-slut"),
    "f-omr": v => { draft.fejl = v ? { omraade: v, id: "" } : null; renderFejl(); }, "f-sit": v => { draft.fejl = { omraade: draft.fejl.omraade, id: v, situation: FEJL[v]?.situation || "" }; renderFejl(); } };
  f.addEventListener("input", e => {
    const t = e.target;
    if (map[t.id]) { map[t.id](t.value); if (t.id === "f-anlaeg") { draft.udskiftninger.forEach(u => u.fjern = ""); draft.linjer.forEach(l => { l.dok = {}; }); renderUdsk(); renderLines(); } preCheck(); return; }
    if (t.dataset.lk && t.tagName === "INPUT") { const l = draft.linjer[+t.dataset.ld]; (l.dok ||= {})[t.dataset.lk] = t.value; preCheck(); return; }
    if (t.dataset.ek === "antal") { const l = draft.estimat[+t.dataset.ei]; l.antal = parseFloat(t.value) || 0; document.getElementById("es-" + t.dataset.ei).textContent = kr(lineSum(l)); document.getElementById("est-total").textContent = kr(draft.estimat.reduce((x, y) => x + lineSum(y), 0)); return; }
    if (t.dataset.uk === "serie") { draft.udskiftninger[+t.dataset.u][t.dataset.uk] = t.value; preCheck(); return; }
    if (t.name === "f-type") { draft.type = t.value; document.getElementById("est-fs").hidden = draft.type !== "Skade"; renderFejl(); preCheck(); return; }
    if (t.dataset.k === "antal") {
      const l = draft.linjer[+t.dataset.i]; l.antal = parseFloat(t.value) || 0;
      document.getElementById("ls-" + t.dataset.i).textContent = kr(lineSum(l));
      document.getElementById("lines-total").textContent = kr(total(draft));
      preCheck();
    }
  });
  f.addEventListener("change", e => {
    const t = e.target;
    if (t.dataset.k === "post") { const l = draft.linjer[+t.dataset.i]; l.post = t.value; l.pris = POST[t.value]?.pris || 0; l.dok = {}; l.filer = {}; syncUdsk(); renderLines(); renderUdsk(); preCheck(); }
    if (t.dataset.k === "antal") { syncUdsk(); renderLines(); renderUdsk(); preCheck(); }
    if (t.dataset.lk && t.tagName === "SELECT") {
      const l = draft.linjer[+t.dataset.ld]; l.dok ||= {};
      if (t.dataset.lk === "master") { l.dok.master ||= []; l.dok.master[+t.dataset.lj] = t.value; } else l.dok[t.dataset.lk] = t.value;
      preCheck();
    }
    if (t.dataset.lf) {
      const l = draft.linjer[+t.dataset.lf]; l.filer ||= {};
      (l.filer[t.dataset.kind] ||= []).push(...[...t.files].map(x => ({ id: null, name: x.name, blob: x })));
      renderLines(); preCheck();
    }
    if (t.dataset.ek === "post") { const l = draft.estimat[+t.dataset.ei]; l.post = t.value; l.pris = POST[t.value]?.pris || 0; renderEst(); }
    if (t.id === "f-dato") renderUdsk();
    if (t.id === "f-dato" || t.id === "f-tid") renderFejl();
    if (["type", "fjern", "aarsag"].includes(t.dataset.uk)) {
      const u = draft.udskiftninger[+t.dataset.u];
      if (t.dataset.uk === "type") { u.type = t.value; u.fjern = ""; }
      else u[t.dataset.uk] = t.value;
      renderUdsk(); preCheck();
    }
    if (t.id === "f-filer" || t.id === "f-anmfiler") {
      const key = t.id === "f-filer" ? "filer" : "anmFiler";
      const picked = [...t.files].map(x => ({ id: null, name: x.name, blob: x })); t.value = "";
      draft[key].push(...picked); if (draft.editId) draft.nye[key].push(...picked);
      renderFiles(); preCheck();
    }
  });
  f.addEventListener("click", e => {
    const d = e.target.closest("[data-del]");
    if (d) { draft.linjer.splice(+d.dataset.del, 1); state.pinfo = {}; renderLines(); renderUdsk(); preCheck(); }
    const pi = e.target.closest("[data-pinfo]");
    if (pi) { state.pinfo[pi.dataset.pinfo] = !state.pinfo[pi.dataset.pinfo]; renderLines(); }
    const lfd = e.target.closest("[data-lfdel]");
    if (lfd) { const [i, kind, j] = lfd.dataset.lfdel.split("|"); draft.linjer[+i].filer[kind].splice(+j, 1); renderLines(); preCheck(); }
    const ed = e.target.closest("[data-edel]");
    if (ed) { draft.estimat.splice(+ed.dataset.edel, 1); renderEst(); }
    const du = e.target.closest("[data-udel]");
    if (du) { draft.udskiftninger.splice(+du.dataset.udel, 1); renderUdsk(); preCheck(); }
    const df = e.target.closest("[data-delfile]");
    if (df) {
      const key = df.dataset.key;
      const list = draft.editId ? draft.nye[key] : draft[key];
      const [name] = list.splice(+df.dataset.delfile, 1);
      if (draft.editId) draft[key].splice(draft[key].lastIndexOf(name), 1);
      renderFiles(); preCheck();
    }
  });
  document.getElementById("add-udsk").addEventListener("click", () => { draft.udskiftninger.push({ type: "", fjern: "", aarsag: "", serie: "", brugt: false, restLevetid: "" }); renderUdsk(); preCheck(); });
  document.getElementById("add-line").addEventListener("click", () => { draft.linjer.push(blankLine()); renderLines(); preCheck(); });
  document.getElementById("add-est").addEventListener("click", () => { draft.estimat.push(blankEst()); renderEst(); });
  document.getElementById("k-resume")?.addEventListener("click", () => { draft = { ...newDraft(), ...storedDraft().d }; state.tried = false; state.pinfo = {}; render(); });
  document.getElementById("k-drop")?.addEventListener("click", () => { clearDraft(); render(); });
  document.getElementById("f-clear")?.addEventListener("click", () => { clearDraft(); draft = newDraft(); state.tried = false; state.pinfo = {}; fillForm(); });
  document.getElementById("f-example")?.addEventListener("click", () => { draft = exampleDraft(); state.tried = false; state.pinfo = {}; fillForm(); });
  document.getElementById("f-cancel")?.addEventListener("click", () => { const back = draft.anm && !draft.editId ? "anm" : "mine"; if (!draft.editId) clearDraft(); draft = null; state.tried = false; state.pinfo = {}; state.vtab = back; render(); });
  // Saving keeps the case in progress; only the case number and junction are needed
  document.getElementById("f-save")?.addEventListener("click", async () => {
    if (dropStaleEdit()) return render();
    const btn = document.getElementById("f-save"); btn.disabled = true;
    let c;
    try { c = draft.editId ? await store.update(cases.find(x => x.id === draft.editId), draft, "save") : await store.create(draft, "save"); }
    catch (err) { btn.disabled = false; return toast(err.message); }
    clearDraft();
    toast(`${c.sagsnr} er gemt. Sagen er i gang og kan sendes til kontrol, når den er færdig.`);
    draft = null; state.tried = false; state.pinfo = {}; state.vtab = "mine"; reveal(c, state.lf, "vsel"); render();
  });
  f.addEventListener("submit", async e => {
    e.preventDefault();
    state.tried = true;
    const { miss, blockers, first } = preCheck();
    if (miss.length || blockers.length) {
      const n = miss.length + blockers.length;
      toast(`Sagen er ikke sendt. ${n === 1 ? "Én ting mangler" : `${n} ting mangler`}. Udfyld de røde felter.`);
      if (first) jumpTo(first);
      return;
    }
    const editing = !!draft.editId, retur = editing && draft.retur;
    if (editing && dropStaleEdit()) return render();
    const btn = document.getElementById("f-submit"); btn.disabled = true;
    let c;
    try { const orig = editing && cases.find(x => x.id === draft.editId); c = retur ? await store.resubmit(orig, draft) : editing ? await store.update(orig, draft, "submit") : await store.create(draft, "submit"); }
    catch (err) { btn.disabled = false; return toast(err.message); }
    if (editing) delete state.dec[c.id];
    if (!editing) clearDraft();
    toast(`${c.sagsnr} ${retur ? "genindsendt" : "sendt"} til kontrol`);
    draft = null; state.tried = false; state.pinfo = {}; state.vtab = "mine"; reveal(c); reveal(c, state.lf, "vsel"); render();
  });
}

// ---------- INSPECTION (tilsyn) ----------
// The Employer's check of ITS' repair, done on a phone on site. Inspections and photos are kept on the device
// until they reach the server, so an inspection in a place without network is not lost.
let tilsyn = [];
const KEY_T = "signalservice-tilsyn-v1";
const tUid = () => `t-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
// IndexedDB with a memory fallback (private windows and some previews have no IndexedDB)
const tdb = { db: null, mem: { fotos: new Map(), udbakke: new Map() }, ok: true };
function tdbOpen() {
  return new Promise((ok, bad) => {
    if (tdb.db) return ok(tdb.db);
    let o; try { o = indexedDB.open("signalservice-tilsyn", 1); } catch (e) { return bad(e); }
    o.onupgradeneeded = () => { o.result.createObjectStore("fotos", { keyPath: "id" }); o.result.createObjectStore("udbakke", { keyPath: "id" }); };
    o.onsuccess = () => { tdb.db = o.result; tdb.db.onclose = () => { tdb.db = null; }; ok(tdb.db); };
    o.onerror = () => bad(o.error); o.onblocked = () => bad(new Error("blocked"));
  });
}
async function tdbDo(name, mode, fn) {
  if (tdb.ok) try {
    const db = await tdbOpen();
    return await new Promise((ok, bad) => { const tx = db.transaction(name, mode), r = fn(tx.objectStore(name)); tx.oncomplete = () => ok(r?.result); tx.onerror = () => bad(tx.error); tx.onabort = () => bad(tx.error); });
  } catch (e) { tdb.ok = false; tdb.db = null; }
  const m = tdb.mem[name];
  return fn({ put: v => (m.set(v.id, v), { result: v.id }), get: k => ({ result: m.get(k) }), getAll: () => ({ result: [...m.values()] }), delete: k => (m.delete(k), { result: undefined }) }).result;
}
const tPut = (n, v) => tdbDo(n, "readwrite", s => s.put(v));
const tGet = (n, k) => tdbDo(n, "readonly", s => s.get(k));
const tAll = n => tdbDo(n, "readonly", s => s.getAll());
const tDel = (n, k) => tdbDo(n, "readwrite", s => s.delete(k));

// Photos: made smaller on the device (longest side 1600 px), kept locally as "lf-…" until uploaded
const fotoUrls = new Map();
const loadImg = src => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });
async function nytFoto(file) {
  const id = "lf-" + tUid().slice(2), name = (file.name || "foto").replace(/\.[^.]+$/, "") + ".jpg";
  let blob = file, w = 0, h = 0;
  try {
    const url = URL.createObjectURL(file), img = await loadImg(url); URL.revokeObjectURL(url);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height)); w = Math.round(img.width * k); h = Math.round(img.height * k);
    const cv = Object.assign(document.createElement("canvas"), { width: w, height: h }); cv.getContext("2d").drawImage(img, 0, 0, w, h);
    blob = await new Promise(ok => cv.toBlob(ok, "image/jpeg", 0.82)) || file;
  } catch (e) { /* not a picture the browser can draw: keep the original */ }
  await tPut("fotos", { id, blob, w, h, name });
  return { id, name };
}
async function fotoUrl(ref) {
  if (!ref?.id) return null;
  if (fotoUrls.has(ref.id)) return fotoUrls.get(ref.id);
  let url = null;
  if (String(ref.id).startsWith("lf-")) { const r = await tGet("fotos", ref.id); if (r?.blob) url = URL.createObjectURL(r.blob); }
  else if (store.mode === "server") url = `api/files/${encodeURIComponent(ref.id)}`;
  if (url) fotoUrls.set(ref.id, url);
  return url;
}
function hydrateFotos(root) { root.querySelectorAll("img[data-foto]").forEach(async im => { const u = await fotoUrl({ id: im.dataset.foto }); if (u) im.src = u; else im.closest(".tfoto")?.classList.add("nofoto"); }); }

const tCase = t => t?.sag ? cases.find(c => c.id === t.sag) || null : null;
const tilsynFor = c => tilsyn.filter(t => t.sag === c.id).sort((a, b) => b.oprettet.localeCompare(a.oprettet));
// Inspection state of a case for the header and the case list
function tilsynChip(c, kort) {
  const list = tilsynFor(c);
  if (!list.length) return c.status === "afventer" ? `<span class="pill tmangler">Mangler tilsyn</span>` : "";
  if (kort) return list.some(t => tilsynHarAfv(t, c)) ? `<span class="pill late">Tilsyn: afvigelse</span>` : "";
  const t = list[0], r = tilsynHarAfv(t, c) ? "Afvigelse" : tilsynResultat(t);
  return `<span class="pill ${r === "Godkendt" ? "gar-on" : r === "Afvigelse" ? "late" : ""}">Tilsyn: ${r}</span>`;
}
const upsertT = t => { const i = tilsyn.findIndex(x => x.id === t.id); if (i >= 0) tilsyn[i] = t; else tilsyn.push(t); };
const tResPill = t => { const r = tilsynResultat(t), sent = tilsynFrister(t, tCase(t))?.sent; return `<span class="pill ${r === "Godkendt" && !sent ? "gar-on" : r === "Afvigelse" || sent ? "late" : ""}">${r === "Godkendt" && sent ? "Frist overskredet" : r}</span>`; };

// Saving: in the prototype straight into this browser; on the server through a queue on the device
const tilsynStore = {
  venter: 0, busy: false,
  who() { return { navn: store.user?.name || "Bygherre" }; },
  async save(form, c) {
    const { _venter, _fejl, omr, ...d } = form; d.newId = d.newId || d.id;
    const r = saveTilsyn(tilsyn, d, c, this.who());
    if (r.error) throw new ApiError(r.error);
    if (r.klasse && c) c.klasse = r.klasse;
    if (store.mode === "local") { upsertT(r.tilsyn); save(); return r.tilsyn; }
    // "ny": the inspection has not reached the server yet, so it can be deleted on the device alone
    const prev = await tGet("udbakke", r.tilsyn.id), ny = prev ? !!prev.ny : !tilsyn.some(x => x.id === r.tilsyn.id);
    await tPut("udbakke", { id: r.tilsyn.id, ny, d: JSON.parse(JSON.stringify({ ...d, sag: c ? c.id : null })), tid: nowStamp() });
    upsertT({ ...r.tilsyn, _venter: true });
    await this.count(); this.sync();
    return r.tilsyn;
  },
  async remove(t) {
    if (store.mode === "local") { tilsyn = tilsyn.filter(x => x.id !== t.id); save(); return; }
    const q = await tGet("udbakke", t.id);
    if (!q?.ny) try { await api("POST", `api/tilsyn/${encodeURIComponent(t.id)}/delete`, {}); } catch (e) { if (!(q && e.status === 404)) throw e; }
    if (q) await tDel("udbakke", t.id);
    tilsyn = tilsyn.filter(x => x.id !== t.id); await this.count();
  },
  async count() { try { this.venter = store.mode === "server" ? (await tAll("udbakke")).length : 0; } catch (e) { this.venter = 0; } },
  // Inspections made while offline are re-applied on top of what the server returns
  async overlay() {
    if (store.mode !== "server") return;
    for (const it of await tAll("udbakke")) { const c = it.d.sag ? cases.find(x => x.id === it.d.sag) : null; const r = saveTilsyn(tilsyn, it.d, c, this.who()); if (r.tilsyn) upsertT({ ...r.tilsyn, _venter: true, _fejl: it.fejl || "" }); }
    await this.count();
  },
  async sync() {
    if (this.busy || store.mode !== "server" || !store.user) return;
    this.busy = true; let sent = 0;
    try {
      for (const it of await tAll("udbakke")) {
        if (it.fejl) continue;
        try {
          for (const f of it.d.fotos || []) {
            if (!String(f.id).startsWith("lf-")) continue;
            const rec = await tGet("fotos", f.id); if (!rec) continue;
            const j = await api("POST", "api/files", { name: f.name, type: rec.blob.type || "image/jpeg", data: await readBase64(rec.blob) });
            const lid = f.id; f.id = j.id; f.name = j.name; await tPut("udbakke", it);
            if (fotoUrls.has(lid)) fotoUrls.set(j.id, fotoUrls.get(lid));
            await tDel("fotos", lid);
          }
          await api("POST", "api/tilsyn", { draft: it.d });
          await tDel("udbakke", it.id); sent++;
        } catch (e) {
          if (!(e instanceof ApiError) || e.status === 401) throw e;
          // the server refused it (e.g. the case was removed): keep it, say why, and do not retry
          it.fejl = e.message; await tPut("udbakke", it); toast(`Tilsynet kunne ikke gemmes på serveren: ${e.message}`);
        }
      }
    } catch (e) { /* no network: try again later */ }
    finally {
      this.busy = false;
      if (sent) { try { await store.load(); } catch (e) {} toast(sent === 1 ? "Et tilsyn er sendt til serveren." : `${sent} tilsyn er sendt til serveren.`); render(); }
      else { await this.count(); }
    }
  },
};
window.addEventListener("online", () => tilsynStore.sync());
setInterval(() => { if (tilsynStore.venter) tilsynStore.sync(); }, 30000);

// ---------- INSPECTION SCREENS ----------
function newTilsynDraft(c) {
  const d = { newId: tUid(), sag: c ? c.id : null, kryds: c ? c.anlaeg : "", sagsnr: c ? c.sagsnr : "", dato: TODAY, komponent: "", omr: "", fejl: "", klasse: c?.klasse || "", metode: METODER[0],
    checks: [], anmeldt: "", start: "", slut: "", aftalt: false, note: "", fotos: [], afvStatus: "Åben", lukket: "" };
  if (c) {
    const f = normFejl(c.fejl); if (f) { d.fejl = f.id; d.omr = f.omraade; }
    const reg = register(cases, c);
    d.komponent = (c.udskiftninger || []).map(u => reg.get(u.fjern)?.pos || "").filter(Boolean).join("; ");
  }
  return d;
}
const editTilsynDraft = t => ({ ...JSON.parse(JSON.stringify(t)), omr: FEJL[t.fejl]?.omraade || "" });
function openTilsyn(d) { state.tv = { ...state.tv, view: "form", d, gemt: false, slet: false, err: "" }; state.tab = "tilsyn"; render(); window.scrollTo(0, 0); }

function renderTilsyn(body) {
  if (state.tv.view === "form" && state.tv.d) return renderTilsynForm(body);
  const tv = state.tv, q = (tv.q || "").trim().toLowerCase();
  const mangler = cases.filter(c => c.status === "afventer" && !tilsynFor(c).length).sort((a, b) => a.dato.localeCompare(b.dato));
  const match = t => !q || [t.nr, t.kryds, ANL[t.kryds]?.navn, t.sagsnr, t.komponent, FEJL[t.fejl]?.situation, t.note].join(" ").toLowerCase().includes(q);
  const filt = { alle: () => true, afv: t => tilsynHarAfv(t, tCase(t)), aabne: t => tilsynAaben(t, tCase(t)), venter: t => t._venter }[tv.filter || "alle"];
  const list = tilsyn.filter(t => filt(t) && match(t)).sort((a, b) => b.dato.localeCompare(a.dato) || b.nr.localeCompare(a.nr));
  const aabne = tilsyn.filter(t => tilsynAaben(t, tCase(t))).length;
  body.innerHTML = `
    <section class="card page-h">${ico("check", true)}<div><div class="obj">Tilsyn</div><h1>Kontrol af ITS' arbejde</h1></div>
      <div class="act"><button class="btn primary" id="t-ny">Nyt tilsyn uden sag</button></div></section>
    ${tilsynStore.venter ? `<div class="note warn-note"><b>${tilsynStore.venter} ${tilsynStore.venter === 1 ? "tilsyn venter" : "tilsyn venter"} på at blive sendt.</b> De ligger på denne enhed og sendes automatisk, når der er forbindelse. <button class="btn small" id="t-sync">Send nu</button></div>` : ""}
    <div class="tcols">
      <section class="card"><div class="card-h">${ico("case")}<h2>Til kontrol uden tilsyn</h2><span class="meta">${mangler.length} ${mangler.length === 1 ? "sag" : "sager"}</span></div>
        ${mangler.length ? `<ul class="tlist">${mangler.map(c => `<li><div><b>${esc(c.sagsnr)}</b> · ${esc(c.anlaeg)} ${esc(ANL[c.anlaeg]?.navn || "")}<small>${c.fejl ? `${esc(c.fejl.id)} · ${esc(c.fejl.situation)}` : esc(c.type)} · ${dk(c.dato)}</small></div><button class="btn small" data-tilsyn-ny="${esc(c.id)}">Lav tilsyn</button></li>`).join("")}</ul>`
          : `<p class="hint" style="margin:12px 16px">Alle sager til kontrol har et tilsyn.</p>`}</section>
      <section class="card"><div class="card-h">${ico("check")}<h2>Tilsyn</h2><span class="meta">${tilsyn.length} i alt · ${aabne} ${aabne === 1 ? "åben afvigelse" : "åbne afvigelser"}</span></div>
        <div class="row" style="padding:10px 16px 0">
          <select id="t-filter" aria-label="Vis" style="width:auto">${[["alle", "Alle tilsyn"], ["afv", "Med afvigelse"], ["aabne", "Åbne afvigelser"], ["venter", "Venter på at blive sendt"]].map(([k, l]) => `<option value="${k}" ${k === (tv.filter || "alle") ? "selected" : ""}>${l}</option>`).join("")}</select>
          <input type="search" id="t-q" placeholder="Søg kryds, sag eller tekst" value="${esc(tv.q || "")}" aria-label="Søg i tilsyn" style="flex:1;min-width:160px"></div>
        ${list.length ? `<ul class="tlist">${list.map(t => { const c = tCase(t), afv = tilsynAfvigelser(t, c); return `<li class="tl-click" data-tilsyn-edit="${esc(t.id)}" tabindex="0"><div><b>${esc(t.kryds)} ${esc(ANL[t.kryds]?.navn || "")}</b><small>${esc(t.nr)} · ${dk(t.dato)}${t.sagsnr ? ` · ${esc(t.sagsnr)}` : ""} · ${esc(t.fejl)} ${esc(FEJL[t.fejl]?.situation || "")}</small>
            ${afv.length ? `<small class="afvtxt">${afv.map(esc).join(" · ")}</small>` : ""}</div>
            <div class="tl-r">${tResPill(t)}${tilsynHarAfv(t, c) ? `<span class="pill ${t.afvStatus === "Lukket" ? "gar-on" : ""}">${esc(t.afvStatus)}</span>` : ""}${t._venter ? `<span class="pill">${t._fejl ? "Fejl ved afsendelse" : "Venter på net"}</span>` : ""}${t.fotos?.length ? `<span class="pill">${t.fotos.length} foto${t.fotos.length > 1 ? "s" : ""}</span>` : ""}</div></li>`; }).join("")}</ul>`
          : `<p class="hint" style="margin:12px 16px">Ingen tilsyn matcher.</p>`}</section>
    </div>
    <section class="card" style="margin-top:12px"><div class="card-h">${ico("sheet")}<h2>Eksportér til Excel</h2><span class="meta">Samme rapport som tilsynsappen: oversigt, tilsynslog, afvigelser, fotos og kontrolpunkter</span></div>
      <div class="card-b"><div class="fgrid">
        <div class="field"><label for="t-fra-d">Fra</label>${d24("t-fra-d", tv.fra || addMonths(TODAY, -1))}</div>
        <div class="field"><label for="t-til-d">Til</label>${d24("t-til-d", tv.til || TODAY)}</div>
        <div class="field"><span class="lbl">&nbsp;</span><button class="btn primary" id="t-xlsx" style="justify-self:start">Hent Excel-rapport</button></div></div></div></section>`;
  const qi = document.getElementById("t-q");
  qi.addEventListener("input", () => { tv.q = qi.value; renderTilsyn(body); const n = document.getElementById("t-q"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
  document.getElementById("t-filter").addEventListener("change", e => { tv.filter = e.target.value; render(); });
  document.getElementById("t-ny").addEventListener("click", () => openTilsyn(newTilsynDraft(null)));
  document.getElementById("t-sync")?.addEventListener("click", () => tilsynStore.sync());
  document.getElementById("t-xlsx").addEventListener("click", async e => {
    const fra = parseDk(document.getElementById("t-fra-d").value), til = parseDk(document.getElementById("t-til-d").value);
    if (!fra || !til || fra > til) return toast("Skriv en gyldig periode (dd.mm.åååå).");
    tv.fra = fra; tv.til = til; e.target.disabled = true; e.target.textContent = "Laver rapporten …";
    try { await tilsynExcel(fra, til); } catch (x) { toast(x.message || "Rapporten kunne ikke laves."); }
    finally { e.target.disabled = false; e.target.textContent = "Hent Excel-rapport"; }
  });
  bindTilsynLinks(body);
}

function renderTilsynForm(body) {
  const tv = state.tv, d = tv.d, c = d.sag ? cases.find(x => x.id === d.sag) : null, f = FEJL[d.fejl];
  if (f && d.checks.length !== f.checks.length) d.checks = f.checks.map((t, i) => ({ t, s: d.checks[i]?.s || "" }));
  const fr = f ? tilsynFrister(d, c) : null, res = f ? tilsynResultat(d) : "", harAfv = f && tilsynHarAfv(d, c);
  const saved = d.id ? tilsyn.find(t => t.id === d.id) : null, a = ANL[c ? c.anlaeg : d.kryds];
  const farve = a && MALING_KOMMUNER.includes(a.kommune) ? `${a.kommune} har krav om malet udstyr (RAL). Tjek, at udskiftede dele har den rigtige farve.` : "";
  const ti = tilsynTider(d, c);
  const tidFelter = c ? `<dl class="fields">
      <div><dt>${c.anm ? "Fejlmeldt i AAMS" : "Fejl registreret"}</dt><dd>${ti.reg ? dkStamp(ti.reg) : "–"}</dd></div><div><dt>Arbejde startet</dt><dd>${ti.start ? dkStamp(ti.start) : "–"}</dd></div>
      <div><dt>Arbejde afsluttet</dt><dd>${ti.slut ? dkStamp(ti.slut) : "–"}</dd></div><div><dt>Tiderne</dt><dd class="hint">kommer fra ITS' sag</dd></div></dl>`
    : `<div class="fgrid">
      <div class="field"><label for="tf-anm-d">Fejl anmeldt</label>${dt24("tf-anm", d.anmeldt)}</div>
      <div class="field"><label for="tf-start-d">Arbejde påbegyndt på stedet</label>${dt24("tf-start", d.start)}</div>
      <div class="field"><label for="tf-slut-d">Arbejde afsluttet</label>${dt24("tf-slut", d.slut)}</div></div>`;
  body.innerHTML = `<form class="tform" id="tform" novalidate>
    <div class="row" style="justify-content:space-between"><button type="button" class="btn link" id="tf-back">← Alle tilsyn</button>${saved ? `<span class="hint">${esc(saved.nr)} · oprettet af ${esc(saved.af || "")} ${dkStamp(saved.oprettet)}</span>` : ""}</div>
    ${tv.gemt ? `<div class="ready" role="status">Tilsynet er gemt${saved?._venter ? " på enheden og sendes, når der er forbindelse" : ""}.</div>` : ""}
    ${tv.err ? `<div class="ferr box" role="alert">${esc(tv.err)}</div>` : ""}
    <section class="card"><div class="card-h">${ico("pin")}<h2>${c ? `Sag ${esc(c.sagsnr)}` : "Hvor og hvad"}</h2>${c ? `<button type="button" class="btn small" data-goto="${esc(c.id)}">Åbn sagen</button>` : ""}</div><div class="card-b">
      ${c ? `<p style="margin:0 0 8px"><b>${esc(c.anlaeg)} ${esc(ANL[c.anlaeg]?.navn || "")}</b> · ${esc(myndighed(c.anlaeg))}<br><span class="hint">${esc(c.arbejde)}</span></p>` : ""}
      <div class="fgrid">
        <div class="field"><label for="tf-dato">Tilsynsdato</label>${d24("tf-dato", d.dato)}</div>
        ${c ? "" : `<div class="field"><label for="tf-kryds">Kryds <span class="req">*</span></label><select id="tf-kryds"><option value="">Vælg kryds…</option>${KOMMUNER.map(k => `<optgroup label="${esc(k)}">${ANLAEG.filter(x => x.kommune === k).map(x => `<option value="${esc(x.kode)}" ${x.kode === d.kryds ? "selected" : ""}>${esc(x.kode)} – ${esc(x.navn)}</option>`).join("")}</optgroup>`).join("")}</select></div>
        <div class="field"><label for="tf-sagsnr">ITS sagsnr.</label><input type="text" id="tf-sagsnr" value="${esc(d.sagsnr)}" placeholder="Hvis der er en"></div>`}
        <div class="field wide"><label for="tf-komp">Komponent (mast, signalgruppe, detektor)</label><input type="text" id="tf-komp" value="${esc(d.komponent)}" placeholder="Fx Mast 1.1 · trykknap FL"></div>
      </div>
      ${farve ? `<div class="note" style="margin:8px 0 0">${esc(farve)}</div>` : ""}
    </div></section>
    <section class="card"><div class="card-h">${ico("tag")}<h2>Hvad har ITS udbedret?</h2></div><div class="card-b">
      <div class="fgrid">
        <div class="field"><label for="tf-omr">Anlægsdel <span class="req">*</span></label><select id="tf-omr"><option value="">Vælg…</option>${OMRAADER_TILSYN.map(o => `<option ${o === d.omr ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></div>
        <div class="field wide"><label for="tf-fejl">Fejltype <span class="req">*</span></label><select id="tf-fejl" ${d.omr ? "" : "disabled"}><option value="">${d.omr ? "Vælg…" : "Vælg anlægsdel først"}</option>${FEJLKATALOG.filter(x => x.omraade === d.omr).map(x => `<option value="${x.id}" ${x.id === d.fejl ? "selected" : ""}>${x.id} · ${esc(x.situation)}${x.kunTilsyn ? " (ikke i Appendix A)" : ""}</option>`).join("")}</select></div>
        ${fr && fr.tal.length > 1 ? `<div class="field wide"><label for="tf-klasse">${fr.fri ? "Fejlklasse (valgfri)" : "Hvilken fejlklasse gælder for denne sag?"}</label><select id="tf-klasse">${fr.fri ? `<option value="">Ingen frist</option>` : ""}${fr.tal.map(k => `<option value="${k}" ${k === fr.klasse ? "selected" : ""}>${klasseNavn(k)}</option>`).join("")}</select>
          <span class="hint">${fr.fri ? "Fejltypen står ikke i Appendix A. Vælg en klasse, hvis der er aftalt en frist." : `Fejltypen har to klasser i Appendix A. Den strengeste gælder, indtil du vælger en anden.${c ? " Valget gælder også sagens responstid." : ""}`}</span></div>` : ""}
      </div>
      ${f?.en ? `<p class="hint" lang="en" style="margin:4px 0 0">Appendix A: ${esc(f.en.omraade)} · ${esc(f.en.situation)}</p>` : ""}
    </div></section>
    ${f ? `<section class="card"><div class="card-h">${ico("check")}<h2>Kontrolpunkter</h2><span class="meta">${tilsynResultatPill(res)}</span></div><div class="card-b">
      ${f.tip ? `<p class="tip"><b>Husk:</b> ${esc(f.tip)}</p>` : ""}
      ${d.checks.map((ck, i) => `<div class="tcheck"><p>${esc(ck.t)}</p><div class="tri" role="group" aria-label="${esc(ck.t)}">${Object.entries(CHECK_STATUS).map(([s, l]) => `<button type="button" data-tri="${i}" data-s="${s}" aria-pressed="${ck.s === s}" class="tri-${s}">${l}</button>`).join("")}</div></div>`).join("")}
      <div class="fgrid" style="margin-top:8px"><div class="field"><label for="tf-metode">Kontrolmetode</label><select id="tf-metode">${METODER.map(m => `<option ${m === d.metode ? "selected" : ""}>${esc(m)}</option>`).join("")}</select></div></div>
    </div></section>` : ""}
    <section class="card"><div class="card-h">${ico("decision")}<h2>Responstid</h2>${c ? "" : `<span class="meta">valgfrit</span>`}</div><div class="card-b">
      ${tidFelter}
      ${fr?.aftale ? `<label class="row" style="margin-top:8px"><input type="checkbox" id="tf-aftalt" ${d.aftalt ? "checked" : ""}> Der er aftalt en anden frist med ITS</label>` : ""}
      ${fr?.respFrist ? `<div class="tfrist"><div><span>Responsfrist: <b>${dkStamp(fr.respFrist)}</b> <small class="hint">(${klasseNavn(fr.klasse)})</small></span>${fristPill(fr.resp)}</div>
        <div><span>Afsluttet inden for responstiden</span>${fristPill(fr.faerdig)}</div>
        <p class="hint" style="margin:0">Kræves kun ved fejl til fare eller med påvirkning af letbaneprioriteringen. Gjaldt det her, så marker det som afvigelse.</p></div>`
        : fr ? `<p class="hint" style="margin:8px 0 0">${fr.klasse ? "Skriv tidspunkterne, så beregnes responsfristen." : "Ingen frist for denne fejltype."}</p>` : ""}
    </div></section>
    <section class="card"><div class="card-h">${ico("form")}<h2>Fotos og bemærkning</h2></div><div class="card-b">
      ${d.fotos.length ? `<div class="tfotos">${d.fotos.map((p, i) => `<div class="tfoto"><img data-foto="${esc(p.id || "")}" alt="Foto ${i + 1}"><span>${esc(p.name)}</span><button type="button" data-delfoto="${i}" aria-label="Fjern foto ${i + 1}">×</button></div>`).join("")}</div>` : ""}
      <label class="filebtn"><input type="file" id="tf-foto" accept="image/*" multiple><span>Tag foto eller vælg billede</span></label>
      <div class="field" style="margin-top:10px"><label for="tf-note">Bemærkning</label><textarea id="tf-note" rows="3" placeholder="Hvad så du? Hvad mangler?">${esc(d.note)}</textarea></div>
      ${harAfv ? `<div class="fgrid" style="margin-top:8px"><div class="field"><label for="tf-status">Status på afvigelsen</label><select id="tf-status">${AFV_STATUS.map(s => `<option ${s === d.afvStatus ? "selected" : ""}>${s}</option>`).join("")}</select></div>
        ${d.afvStatus === "Lukket" ? `<div class="field"><label for="tf-lukket">Lukket dato</label>${d24("tf-lukket", d.lukket || TODAY)}</div>` : ""}</div>` : ""}
    </div></section>
    <div class="card tactions">
      <button type="submit" class="btn primary">${saved ? "Gem ændringer" : "Gem tilsyn"}</button>
      ${saved && harAfv && c && c.status === "afventer" ? `<button type="button" class="btn" data-tilsyn-retur="${esc(saved.id)}">Send retur til ITS med afvigelsen</button>` : ""}
      ${saved && harAfv && !saved.fejlmelding && !f?.kunTilsyn ? `<button type="button" class="btn" id="tf-fejlmeld" ${saved._venter ? "disabled title=\"Tilsynet skal først sendes til serveren\"" : ""}>Opret fejlmelding til ITS</button>` : ""}
      ${saved?.fejlmelding ? `<span class="hint">Fejlmelding ${esc(reports.find(r => r.id === saved.fejlmelding)?.nr || "")} er oprettet.</span>` : ""}
      ${saved ? `<button type="button" class="btn ${tv.slet ? "stop" : "link"}" id="tf-slet" style="margin-left:auto">${tv.slet ? "Tryk igen for at slette" : "Slet tilsyn"}</button>` : `<button type="button" class="btn link" id="tf-cancel">Annullér</button>`}
    </div>
  </form>`;
  hydrateFotos(body); bindJumps(body); bindTilsynLinks(body);
  const form = document.getElementById("tform"), y = () => window.scrollY;
  const again = () => { const sy = y(); tv.gemt = false; tv.err = ""; renderTilsynForm(body); window.scrollTo(0, sy); };
  const val = id => document.getElementById(id)?.value ?? "";
  // text fields update the draft without redrawing, so typing is not interrupted
  form.addEventListener("input", e => {
    const id = e.target.id;
    if (id === "tf-sagsnr") d.sagsnr = e.target.value; if (id === "tf-komp") d.komponent = e.target.value; if (id === "tf-note") d.note = e.target.value;
    if (id === "tf-dato") d.dato = parseDk(e.target.value) || d.dato;
    if (/^tf-(anm|start|slut)-/.test(id)) { d.anmeldt = dtValue("tf-anm"); d.start = dtValue("tf-start"); d.slut = dtValue("tf-slut"); }
    if (id === "tf-lukket") d.lukket = parseDk(e.target.value);
  });
  form.addEventListener("change", async e => {
    const id = e.target.id;
    if (id === "tf-kryds") { d.kryds = e.target.value; return again(); }
    if (id === "tf-omr") { d.omr = e.target.value; d.fejl = ""; d.checks = []; d.klasse = ""; return again(); }
    if (id === "tf-fejl") { d.fejl = e.target.value; d.checks = []; d.klasse = ""; return again(); }
    if (id === "tf-klasse") { d.klasse = e.target.value; return again(); }
    if (id === "tf-metode") d.metode = e.target.value;
    if (id === "tf-aftalt") { d.aftalt = e.target.checked; return again(); }
    if (id === "tf-status") { d.afvStatus = e.target.value; if (d.afvStatus === "Lukket" && !d.lukket) d.lukket = TODAY; return again(); }
    if (/^tf-(anm|start|slut)-/.test(id)) { d.anmeldt = dtValue("tf-anm"); d.start = dtValue("tf-start"); d.slut = dtValue("tf-slut"); return again(); }
    if (id === "tf-foto") {
      const files = [...e.target.files]; e.target.value = "";
      for (const file of files) { try { d.fotos.push(await nytFoto(file)); } catch (x) { toast(`${file.name} kunne ikke gemmes.`); } }
      return again();
    }
  });
  form.addEventListener("click", e => {
    const tri = e.target.closest("[data-tri]");
    if (tri) { const ck = d.checks[+tri.dataset.tri]; ck.s = ck.s === tri.dataset.s ? "" : tri.dataset.s; return again(); }
    const df = e.target.closest("[data-delfoto]");
    if (df) { d.fotos.splice(+df.dataset.delfoto, 1); return again(); }
  });
  document.getElementById("tf-back").addEventListener("click", () => { tv.view = "liste"; tv.d = null; render(); window.scrollTo(0, 0); });
  document.getElementById("tf-cancel")?.addEventListener("click", () => { tv.view = "liste"; tv.d = null; render(); });
  document.getElementById("tf-slet")?.addEventListener("click", async () => {
    if (!tv.slet) { tv.slet = true; return again(); }
    try { await tilsynStore.remove(saved); toast(`Tilsyn ${saved.nr} er slettet.`); tv.view = "liste"; tv.d = null; render(); } catch (x) { tv.err = x.message; again(); }
  });
  document.getElementById("tf-fejlmeld")?.addEventListener("click", async ev => {
    ev.target.disabled = true;
    try { const r = await fejlmeldingFraTilsyn(saved); toast(`Fejlmelding ${r.nr} er sendt til ITS Teknik.`); tv.d = editTilsynDraft(tilsyn.find(t => t.id === saved.id) || saved); again(); }
    catch (x) { ev.target.disabled = false; tv.err = x.message; again(); }
  });
  form.addEventListener("submit", async e => {
    e.preventDefault();
    d.dato = parseDk(val("tf-dato")) || d.dato;
    try {
      const t = await tilsynStore.save(d, c);
      tv.d = editTilsynDraft(tilsyn.find(x => x.id === t.id) || t); tv.gemt = true; tv.slet = false; tv.err = "";
      toast(`Tilsyn ${t.nr} er gemt.`); renderTilsynForm(body); window.scrollTo(0, 0);
    } catch (x) { tv.err = x.message; again(); window.scrollTo(0, 0); }
  });
}
const tilsynResultatPill = r => `<span class="pill ${r === "Godkendt" ? "gar-on" : r === "Afvigelse" ? "late" : ""}">${r || "Ikke færdig"}</span>`;
const fristPill = txt => `<span class="pill ${txt === "Overholdt" || txt === "Ja" ? "gar-on" : /^(Overskredet|Nej)/.test(txt) ? "late" : ""}">${esc(txt)}</span>`;

// A deviation found at inspection can be reported to ITS as a new fault report
async function fejlmeldingFraTilsyn(t) {
  const c = tCase(t), afv = tilsynAfvigelser(t, c);
  const beskrivelse = [`Fundet ved tilsyn ${t.nr} ${dk(t.dato)}${t.sagsnr ? ` (sag ${t.sagsnr})` : ""}.`, ...afv.map(x => `- ${x}`), t.note].filter(Boolean).join("\n");
  const r = await store.createReport({ anlaeg: t.kryds, lokalitet: t.komponent, fejl: { id: t.fejl }, observeret: t.oprettet, beskrivelse, kontakt: { navn: tilsynStore.who().navn, tlf: "" }, filer: (t.fotos || []).map(f => ({ ...f })), fraTilsyn: t.id });
  if (store.mode === "local") { const x = tilsyn.find(y => y.id === t.id); if (x) { x.fejlmelding = r.id; if (x.afvStatus === "Åben") x.afvStatus = "Meldt til ITS"; save(); } }
  return r;
}
// From a case with a deviation: open the decision with the message and photos filled in
function returForTilsyn(t) {
  const c = tCase(t); if (!c) return;
  if (t._venter) return toast("Tilsynet ligger kun på denne enhed endnu. Det sendes, når der er forbindelse, og så kan du sende sagen retur med det.");
  const dec = decFor(c);
  dec.msg = [`Tilsyn ${t.nr} den ${dk(t.dato)} har fundet afvigelser:`, ...tilsynAfvigelser(t, c).map(x => `- ${x}`), t.note ? `Bemærkning: ${t.note}` : ""].filter(Boolean).join("\n");
  dec.filer = (t.fotos || []).map(f => ({ ...f })); dec.confirm = null; dec.err = "";
  state.tab = "sager"; reveal(c); render();
  setTimeout(() => { const m = document.getElementById("d-msg"); m?.scrollIntoView({ behavior: "smooth", block: "center" }); m?.focus({ preventScroll: true }); }, 50);
  toast("Beskeden og fotos er udfyldt. Tjek dem, og tryk Send retur.");
}
function bindTilsynLinks(root) {
  root.querySelectorAll("[data-tilsyn-ny]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); openTilsyn(newTilsynDraft(cases.find(c => c.id === b.dataset.tilsynNy) || null)); }));
  root.querySelectorAll("[data-tilsyn-edit]").forEach(b => {
    const go = e => { e.stopPropagation(); const t = tilsyn.find(x => x.id === b.dataset.tilsynEdit); if (t) openTilsyn(editTilsynDraft(t)); };
    b.addEventListener("click", go); b.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(e); } });
  });
  root.querySelectorAll("[data-tilsyn-retur]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); const t = tilsyn.find(x => x.id === b.dataset.tilsynRetur); if (t) returForTilsyn(t); }));
}
// The inspection card on a case
function tilsynKort(c) {
  const list = tilsynFor(c);
  return `<section class="card"><div class="card-h">${ico("check")}<h2>Tilsyn</h2><span class="meta">${list.length ? `${list.length} ${list.length === 1 ? "tilsyn" : "tilsyn"}` : "Mangler tilsyn"}</span></div><div class="card-b">
    ${list.length ? `<ul class="tlist compact">${list.map(t => { const afv = tilsynAfvigelser(t, c); return `<li><div><b>${esc(t.nr)}</b> · ${dk(t.dato)} ${tResPill(t)}${t._venter ? ` <span class="pill">Venter på net</span>` : ""}
        ${afv.length ? `<ul class="afvlist">${afv.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${t.note ? `<small>${esc(t.note)}</small>` : ""}</div>
        <div class="tl-r"><button class="btn small" data-tilsyn-edit="${esc(t.id)}">Åbn</button>${tilsynHarAfv(t, c) && c.status === "afventer" ? `<button class="btn small" data-tilsyn-retur="${esc(t.id)}">Send retur med afvigelsen</button>` : ""}</div></li>`; }).join("")}</ul>
      <button class="btn link" data-tilsyn-ny="${esc(c.id)}">+ Lav et tilsyn mere</button>`
      : `<p class="hint" style="margin:0 0 8px">Der er ikke lavet tilsyn på sagen. Tilsyn er frivilligt, men giver dokumentation for, at arbejdet er i orden.</p><button class="btn" data-tilsyn-ny="${esc(c.id)}">Lav tilsyn</button>`}
  </div></section>`;
}

// ---------- INSPECTION REPORT (Excel) ----------
// Same workbook as the standalone inspection app. ExcelJS is loaded from this site only when needed.
const loadScript = src => new Promise((ok, bad) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => bad(new Error("Excel-modulet kunne ikke hentes.")); document.head.appendChild(s); });
const blobToDataUrl = b => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(b); });
async function fotoData(ref) {
  let blob = null;
  if (String(ref.id).startsWith("lf-")) blob = (await tGet("fotos", ref.id))?.blob;
  else if (store.mode === "server" && ref.id) { const r = await fetch(`api/files/${encodeURIComponent(ref.id)}`, { credentials: "same-origin" }); if (r.ok) blob = await r.blob(); }
  if (!blob || !/^image\//.test(blob.type)) return null;
  const data = await blobToDataUrl(blob), img = await loadImg(data).catch(() => null);
  return img ? { data, w: img.width, h: img.height } : null;
}
async function tilsynExcel(fra, til) {
  await loadScript("vendor/exceljs.min.js");
  const rows = tilsyn.filter(t => t.dato >= fra && t.dato <= til).sort((a, b) => a.dato.localeCompare(b.dato) || a.nr.localeCompare(b.nr));
  if (!rows.length) throw new Error("Der er ingen tilsyn i perioden.");
  const fotos = [];
  for (const t of rows) for (const f of t.fotos || []) { const x = await fotoData(f).catch(() => null); if (x) fotos.push({ ...x, tilsyn: t.id }); }
  const wb = await bygTilsynExcel(rows, fotos, { periode: `${dk(fra)} - ${dk(til)}`, navn: tilsynStore.who().navn });
  const buf = await wb.xlsx.writeBuffer();
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })), download: `ITS-tilsyn_${fra}_${til}.xlsx` });
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  toast(`Excel-rapporten med ${rows.length} tilsyn er hentet.`);
}

const XL = { navy: "FF12384A", teal: "FF0F5C73", light: "FFE2F0F4", zebra: "FFF5F8F9", line: "FFB5C1C7", okBg: "FFDFF2E5", okFg: "FF1F6B3A", badBg: "FFFBE3E1", badFg: "FF9B1C1C", warnBg: "FFFDF0CC", warnFg: "FF7A5200", grey: "FF5B6B73" };
const xDate = d => d ? new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))) : null;
const xStamp = s => isStamp(s) ? new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16))) : null;
const farve = v => /^(Godkendt|Overholdt|Lukket|OK|Ja$)/.test(v) ? [XL.okBg, XL.okFg] : /^(Afvigelse|Overskredet|Åben)/.test(v) ? [XL.badBg, XL.badFg] : /^(Ikke|Meldt|Aftalt|Nej)/.test(v) ? [XL.warnBg, XL.warnFg] : null;
function ark(wb, navn, titel, under, cols, opts = {}) {
  const ws = wb.addWorksheet(navn, { views: [{ state: "frozen", ySplit: 4, xSplit: opts.xSplit || 0, showGridLines: false }],
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 } },
    headerFooter: { oddFooter: `&L&8${navn} · Signalservice, Hovedstadens Letbane&R&8Side &P af &N` } });
  ws.columns = cols.map(c => ({ width: c.w }));
  const n = cols.length;
  ws.mergeCells(1, 1, 1, n); ws.mergeCells(2, 1, 2, n);
  Object.assign(ws.getCell(1, 1), { value: titel, font: { name: "Calibri", size: 16, bold: true, color: { argb: "FFFFFFFF" } }, alignment: { vertical: "middle", indent: 1 } });
  Object.assign(ws.getCell(2, 1), { value: under, font: { name: "Calibri", size: 10, color: { argb: "FFFFFFFF" } }, alignment: { vertical: "middle", indent: 1 } });
  for (const r of [1, 2]) for (let c = 1; c <= n; c++) ws.getCell(r, c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.navy } };
  ws.getRow(1).height = 30; ws.getRow(2).height = 18; ws.getRow(3).height = 6;
  const h = ws.getRow(4); h.height = 30;
  cols.forEach((c, i) => Object.assign(h.getCell(i + 1), { value: c.t, font: { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } }, fill: { type: "pattern", pattern: "solid", fgColor: { argb: XL.teal } },
    alignment: { vertical: "middle", wrapText: true, horizontal: c.c ? "center" : "left" }, border: { bottom: { style: "medium", color: { argb: XL.navy } } } }));
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: n } };
  ws.pageSetup.printTitlesRow = "4:4";
  let i = 0;
  ws.rk = (vals, height) => {
    const row = ws.addRow(vals); if (height) row.height = height;
    cols.forEach((c, k) => { const cell = row.getCell(k + 1); cell.font = { name: "Calibri", size: 10 }; cell.alignment = { vertical: "top", wrapText: true, horizontal: c.c ? "center" : "left" };
      cell.border = { bottom: { style: "thin", color: { argb: XL.line } } }; if (i % 2) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.zebra } };
      if (c.f) cell.numFmt = c.f;
      if (c.s && typeof cell.value === "string") { const fv = farve(cell.value); if (fv) { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fv[0] } }; cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: fv[1] } }; } } });
    i++; return row;
  };
  return ws;
}
async function bygTilsynExcel(rows, fotos, meta) {
  const frister = r => tilsynFrister(r, tCase(r)), harAfv = r => tilsynHarAfv(r, tCase(r)), aaben = r => tilsynAaben(r, tCase(r)), resultat = tilsynResultat;
  const tider = r => tilsynTider(r, tCase(r));
  const wb = new ExcelJS.Workbook(); wb.creator = meta.navn || "Signalservice"; wb.created = new Date();
  const under = `Periode: ${meta.periode} · Eksporteret ${dk(today())}${meta.navn ? " · Tilsynsførende: " + meta.navn : ""}`;
  const D = "dd-mm-yyyy", DT = "dd-mm-yyyy hh:mm";
  const fejlTxt = r => { const f = FEJL[r.fejl]; return f ? `${f.id} · ${f.situation}` : ""; };
  const klTxt = r => (FEJL[r.fejl]?.klasser || []).map(klasseNavn).join("\n");
  const pkt = r => (r.checks || []).map(c => `${c.s === "ok" ? "✓" : c.s === "afv" ? "✗" : "–"} ${c.t}`).join("\n");

  // --- Oversigt ---
  const ov = wb.addWorksheet("Oversigt", { views: [{ showGridLines: false }], pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ov.columns = [{ width: 3 }, { width: 38 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 3 }];
  const band = (r, txt, size, hgt) => { ov.mergeCells(r, 1, r, 6); const c = ov.getCell(r, 1); c.value = txt; c.font = { name: "Calibri", size, bold: size > 11, color: { argb: "FFFFFFFF" } }; c.alignment = { vertical: "middle", indent: 2 };
    for (let k = 1; k <= 6; k++) ov.getCell(r, k).fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.navy } }; ov.getRow(r).height = hgt; };
  band(1, "Tilsyn med ITS Tekniks arbejde", 20, 40); band(2, "Efterkontrol af udbedrede fejl på trafiksignalanlæg · Hovedstadens Letbane", 11, 20); band(3, under, 10, 20);
  let R = 5;
  const sektion = (t, heads) => { const row = ov.getRow(R++); row.height = 22; [t, ...heads].forEach((v, k) => { const c = row.getCell(k + 2); c.value = v; c.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.teal } }; c.alignment = { vertical: "middle", horizontal: k ? "center" : "left", indent: k ? 0 : 1 }; }); for (let k = heads.length + 1; k < 4; k++) ov.getRow(R - 1).getCell(k + 2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.teal } }; };
  const linje = (vals, tone) => { const row = ov.getRow(R++); row.height = 19; vals.forEach((v, k) => { const c = row.getCell(k + 2); c.value = v; c.font = { name: "Calibri", size: 11, bold: k === 1 && !!tone, color: { argb: k && tone ? tone[1] : "FF14232B" } };
    c.alignment = { vertical: "middle", horizontal: k ? "center" : "left", indent: k ? 0 : 1 }; c.border = { bottom: { style: "thin", color: { argb: XL.line } } }; if (k && tone) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: tone[0] } }; }); };
  const afv = rows.filter(harAfv), ok = [XL.okBg, XL.okFg], bad = [XL.badBg, XL.badFg], warn = [XL.warnBg, XL.warnFg];
  const pct = n => rows.length ? Math.round(n / rows.length * 100) + " %" : "";
  sektion("Nøgletal", ["Antal", "Andel"]);
  const godk = rows.filter(r => resultat(r) === "Godkendt").length, medAfv = rows.filter(r => resultat(r) === "Afvigelse").length;
  linje(["Tilsyn i alt", rows.length, ""]);
  linje(["Godkendt", godk, pct(godk)], ok);
  linje(["Med afvigelse", medAfv, pct(medAfv)], medAfv ? bad : null);
  linje(["Ikke færdigkontrolleret", rows.length - godk - medAfv, pct(rows.length - godk - medAfv)], rows.length - godk - medAfv ? warn : null);
  linje(["Åbne afvigelser (ikke lukket)", afv.filter(aaben).length, ""], afv.filter(aaben).length ? bad : null);
  const rs = rows.filter(r => /^Overskredet/.test(frister(r)?.resp || "")).length, us = rows.filter(r => /^Nej/.test(frister(r)?.faerdig || "")).length;
  linje(["Responsfrist overskredet", rs, ""], rs ? bad : null);
  linje(["Afsluttet efter responstiden (oplysning)", us, ""], us ? warn : null);
  linje(["Kryds kontrolleret", new Set(rows.map(r => r.kryds)).size, `af ${ANLAEG.length}`]);
  linje(["Fotos", fotos.length, ""]);
  const gruppe = (titel, key) => { R++; sektion(titel, ["Tilsyn", "Afvigelser", "Åbne"]); const g = new Map(); rows.forEach(r => { const k = key(r) || "Ukendt"; const o = g.get(k) || [0, 0, 0]; o[0]++; if (harAfv(r)) o[1]++; if (aaben(r)) o[2]++; g.set(k, o); });
    [...g].sort((a, b) => b[1][0] - a[1][0]).forEach(([k, o]) => linje([k, ...o])); };
  gruppe("Pr. kommune", r => ANL[r.kryds]?.kommune); gruppe("Pr. anlægsdel", r => FEJL[r.fejl]?.omraade);
  R++; ov.mergeCells(R, 2, R, 5); Object.assign(ov.getCell(R, 2), { value: "Responsfristerne er beregnet efter Appendix A (Response times) ud fra de indtastede tidspunkter. Efterkontrollen gælder det færdige resultat og kan ikke udelukke skjulte fejl.",
    font: { name: "Calibri", size: 9, italic: true, color: { argb: XL.grey } }, alignment: { wrapText: true, vertical: "top" } }); ov.getRow(R).height = 30;

  // --- Tilsynslog ---
  const log = ark(wb, "Tilsynslog", "Tilsynslog", under, [
    { t: "Tilsyn nr.", w: 12 }, { t: "Tilsynsdato", w: 12, f: D }, { t: "Kryds", w: 9 }, { t: "Krydsnavn", w: 30 }, { t: "Kommune", w: 12 }, { t: "Vejmyndighed", w: 20 }, { t: "ITS sagsnr.", w: 12 }, { t: "Komponent", w: 14 },
    { t: "Anlægsdel", w: 16 }, { t: "Fejltype (Appendix A)", w: 34 }, { t: "Fejlklasse", w: 24 }, { t: "Kontrolmetode", w: 16 }, { t: "Kontrolpunkter (✓ OK · ✗ afvigelse · – ikke kontrolleret)", w: 58 }, { t: "Resultat", w: 13, s: 1, c: 1 },
    { t: "Fejl anmeldt", w: 16, f: DT }, { t: "Arbejde påbegyndt", w: 16, f: DT }, { t: "Arbejde afsluttet", w: 16, f: DT }, { t: "Gældende fejlklasse", w: 22 }, { t: "Responsfrist", w: 16, f: DT }, { t: "Respons (arbejde påbegyndt)", w: 20, s: 1, c: 1 }, { t: "Afsluttet inden for responstid", w: 22, s: 1, c: 1 },
    { t: "Bemærkning", w: 40 }, { t: "Status på afvigelse", w: 14, s: 1, c: 1 }, { t: "Lukket dato", w: 12, f: D }, { t: "Fotos", w: 7, c: 1 }], { xSplit: 3 });
  rows.forEach(r => { const a = ANL[r.kryds], f = FEJL[r.fejl], fr = frister(r) || {}, ti = tider(r);
    log.rk([r.nr, xDate(r.dato), r.kryds, a?.navn || "", a?.kommune || "", myndighed(r.kryds), r.sagsnr, r.komponent, f?.omraade || "", fejlTxt(r), klTxt(r), r.metode, pkt(r), resultat(r),
      xStamp(ti.reg), xStamp(ti.start), xStamp(ti.slut), fr.reg && fr.klasse ? klasseNavn(fr.klasse) : "", xStamp(fr.respFrist), fr.resp || "", fr.faerdig || "", r.note, harAfv(r) ? r.afvStatus : "", harAfv(r) && r.afvStatus === "Lukket" ? xDate(r.lukket) : null, (r.fotos || []).length],
      Math.max(30, 13.5 * Math.max((r.checks || []).length, Math.ceil((r.note || "").length / 42)))); });

  // --- Afvigelser ---
  const av = ark(wb, "Afvigelser", "Afvigelser til opfølgning hos ITS Teknik", under, [
    { t: "Tilsyn nr.", w: 12 }, { t: "Tilsynsdato", w: 12, f: D }, { t: "Kryds", w: 9 }, { t: "Krydsnavn", w: 28 }, { t: "ITS sagsnr.", w: 12 }, { t: "Komponent", w: 14 }, { t: "Fejltype (Appendix A)", w: 32 },
    { t: "Konstateret afvigelse", w: 50 }, { t: "Bemærkning", w: 40 }, { t: "Status", w: 14, s: 1, c: 1 }, { t: "Lukket dato", w: 12, f: D }, { t: "ITS' svar / aftalt handling", w: 36 }, { t: "Fotos", w: 7, c: 1 }]);
  afv.forEach(r => { const fr = frister(r) || {}, pk = (r.checks || []).filter(c => c.s === "afv").map(c => "✗ " + c.t);
    if (/^Overskredet/.test(fr.resp || "")) pk.push(`✗ Responsfrist ${dkStamp(fr.respFrist)}: ${fr.resp.toLowerCase()}`);
    av.rk([r.nr, xDate(r.dato), r.kryds, ANL[r.kryds]?.navn || "", r.sagsnr, r.komponent, fejlTxt(r), pk.join("\n"), r.note, r.afvStatus, r.afvStatus === "Lukket" ? xDate(r.lukket) : null, "", (r.fotos || []).length],
      Math.max(30, 13.5 * Math.max(pk.length, Math.ceil((r.note || "").length / 42)))); });
  if (!afv.length) av.rk(["Ingen afvigelser i perioden"]);

  // --- Fotos ---
  const fo = ark(wb, "Fotos", "Fotodokumentation", under, [{ t: "Tilsyn nr.", w: 12 }, { t: "Tilsynsdato", w: 12, f: D }, { t: "Kryds", w: 9 }, { t: "Krydsnavn", w: 28 }, { t: "ITS sagsnr.", w: 12 }, { t: "Fejltype og resultat", w: 34 }, { t: "Foto", w: 46 }]);
  fo.autoFilter = undefined;
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  fotos.filter(f => byId[f.tilsyn]).sort((a, b) => (byId[a.tilsyn].nr).localeCompare(byId[b.tilsyn].nr)).forEach(f => { const r = byId[f.tilsyn];
    const row = fo.rk([r.nr, xDate(r.dato), r.kryds, ANL[r.kryds]?.navn || "", r.sagsnr, `${fejlTxt(r)}\n${r.komponent ? r.komponent + "\n" : ""}Resultat: ${resultat(r)}${r.note ? "\n" + r.note : ""}`, ""], 186);
    const k = Math.min(310 / f.w, 236 / f.h), id = wb.addImage({ base64: f.data, extension: /^data:image\/png/.test(f.data) ? "png" : "jpeg" });
    fo.addImage(id, { tl: { col: 6.08, row: row.number - 1 + 0.04 }, ext: { width: Math.round(f.w * k), height: Math.round(f.h * k) }, editAs: "oneCell" }); });
  if (!fotos.length) fo.rk(["Ingen fotos i perioden"]);

  // --- Kontrolpunkter ---
  const kp = ark(wb, "Kontrolpunkter", "Kontrolpunkter pr. fejltype", "Fejltyper og responstider fra Appendix A (Technical Requirements s. 85-86). Samme tabel gælder for fejl anmeldt kl. 01-05 og kl. 05-01.", [
    { t: "ID", w: 8 }, { t: "Anlægsdel", w: 18 }, { t: "Fejltype (Appendix A)", w: 44 }, { t: "Fejlklasse", w: 26 }, { t: "Kontrolpunkter", w: 64 }, { t: "Husk", w: 46 }]);
  FEJLKATALOG.forEach(f => kp.rk([f.id, f.omraade, f.situation, f.klasser.map(klasseNavn).join("\n") || "Ikke i Appendix A", f.checks.map(c => "• " + c).join("\n"), f.tip], 13.5 * f.checks.length + 4));

  // --- Kryds ---
  const kx = ark(wb, "Kryds", "Kryds langs letbanen", `${ANLAEG.length} anlæg`, [{ t: "Kryds", w: 10 }, { t: "Navn", w: 54 }, { t: "Kommune", w: 14 }, { t: "Vejmyndighed", w: 26 }, { t: "Særligt farvekrav", w: 18, c: 1 }, { t: "Tilsyn i perioden", w: 12, c: 1 }, { t: "Afvigelser", w: 12, c: 1 }]);
  ANLAEG.forEach(a => kx.rk([a.kode, a.navn, a.kommune, myndighed(a.kode), MALING_KOMMUNER.includes(a.kommune) ? "Ja (RAL)" : "", rows.filter(r => r.kryds === a.kode).length, rows.filter(r => r.kryds === a.kode && harAfv(r)).length]));
  return wb;
}

// ---------- RUNNING RESPONSE DEADLINE ----------
// Open fault reports count down to the response deadline until ITS starts the work. The text is refreshed
// every 30 seconds in place, so forms on the page are not redrawn.
const urTxt = m => m >= 0 ? `${fmtMin(m)} tilbage` : `${fmtMin(-m)} over fristen`;
const urKlasse = (rest, vindue) => rest < 0 ? "late" : rest <= Math.max(30, vindue * 0.25) ? "cd-warn" : "cd-ok";
function urFor(r) { return responsUr(r, r.sag ? cases.find(c => c.id === r.sag) : null); }
function urHtml(r) {
  const u = urFor(r);
  if (!u) return "–";
  if (u.aftale) return `<span class="pill">Efter aftale</span>`;
  if (u.slut) return u.rest >= 0 ? `<span class="pill gar-on">Startet til tiden</span>` : `<span class="pill late">Startet ${fmtMin(-u.rest)} for sent</span>`;
  return `<span class="pill cd ${urKlasse(u.rest, u.vindue)}" data-frist="${esc(u.frist)}" data-vindue="${u.vindue}" title="Responsfrist ${esc(dkStamp(u.frist))} (${esc(klasseNavn(u.klasse))})">${urTxt(u.rest)}</span>`;
}
// Reports whose deadline is still running, most urgent first
const loebende = () => reports.map(r => ({ r, u: urFor(r) })).filter(x => x.u && !x.u.aftale && !x.u.slut).sort((a, b) => a.u.rest - b.u.rest);
setInterval(() => {
  const nu = stampMin(nowStamp());
  document.querySelectorAll(".cd[data-frist]").forEach(el => { const rest = stampMin(el.dataset.frist) - nu; el.textContent = urTxt(rest); el.className = `pill cd ${urKlasse(rest, +el.dataset.vindue)}`; });
}, 30000);

// ---------- MAINTENANCE PLAN ----------
const eftPill = e => e.status === "bagud" && !e.sidst ? `<span class="pill late">Bagud · intet eftersyn registreret</span>` : e.status === "bagud" ? `<span class="pill late">Bagud ${e.dage === -1 ? "1 dag" : `${-e.dage} dage`}</span>` : e.status === "snart" ? `<span class="pill cd-warn">Om ${e.dage === 1 ? "1 dag" : `${e.dage} dage`}</span>` : `<span class="pill gar-on">OK</span>`;
function renderEftersyn(body) {
  const rows = ANLAEG.map(a => ({ a, e: eftersynStatus(cases, a.kode, TODAY) })).sort((x, y) => x.e.naeste.localeCompare(y.e.naeste) || x.a.kode.localeCompare(y.a.kode));
  const f = state.eftF || "alle", vis = rows.filter(x => f === "alle" || x.e.status === f);
  const n = k => rows.filter(x => x.e.status === k).length, aar = TODAY.slice(0, 4), udfoert = rows.reduce((t, x) => t + Math.min(RULES.eftersynPrAar, x.e.iAar), 0);
  body.innerHTML = `
    <section class="card page-h">${ico("pin", true)}<div><div class="obj">Anlæg</div><h1>Eftersynsplan</h1><div class="hint">Kontrakten dækker ${RULES.eftersynPrAar} eftersyn pr. kryds pr. år. Næste eftersyn forfalder 6 måneder efter det seneste (eller efter idriftsættelsen, hvis der ikke har været et). Afviste sager tæller ikke.</div></div>
      <div class="act"><div class="seg" role="group" aria-label="Visning"><button data-anlview="liste" aria-pressed="false">Signalanlæg</button><button data-anlview="eftersyn" aria-pressed="true">Eftersynsplan</button></div></div></section>
    <div class="tiles">
      <button class="tile" data-eftf="bagud"><span class="tl">Bagud</span><span class="tv">${n("bagud")}</span><span class="ts">kryds, hvor fristen er passeret</span></button>
      <button class="tile" data-eftf="snart"><span class="tl">Forfalder inden 30 dage</span><span class="tv">${n("snart")}</span><span class="ts">kryds</span></button>
      <button class="tile" data-eftf="ok"><span class="tl">I orden</span><span class="tv">${n("ok")}</span><span class="ts">kryds</span></button>
      <button class="tile" data-eftf="alle"><span class="tl">Eftersyn i ${aar}</span><span class="tv">${udfoert} af ${ANLAEG.length * RULES.eftersynPrAar}</span><span class="ts">${Math.round(udfoert / (ANLAEG.length * RULES.eftersynPrAar) * 100)} % af årets eftersyn</span></button>
    </div>
    <section class="card"><div class="card-h">${ico("check")}<h2>${{ alle: "Alle kryds", bagud: "Bagud", snart: "Forfalder inden 30 dage", ok: "I orden" }[f]}</h2><span class="meta">${vis.length} kryds, sorteret efter hvornår næste eftersyn forfalder</span>${f !== "alle" ? `<button class="btn link" data-eftf="alle">Vis alle</button>` : ""}</div>
      <div class="tbl-wrap"><table><thead><tr><th>Kode</th><th>Kryds</th><th>Vejmyndighed</th><th>Seneste eftersyn</th><th>Næste senest</th><th>Status</th><th class="r">Eftersyn i ${aar}</th></tr></thead>
      <tbody>${vis.map(({ a, e }) => `<tr class="anl-row" data-junc="${esc(a.kode)}" tabindex="0"><td style="color:var(--brand);font-weight:700">${esc(a.kode)}</td><td>${esc(a.navn)}</td><td>${esc(myndighed(a.kode))}</td>
        <td>${e.sidst ? `${dk(e.sidst.dato)} · <button class="btn link" data-goto="${esc(e.sidst.id)}" style="padding:0">${esc(e.sidst.sagsnr)}</button>` : `<span class="hint">Intet registreret</span>`}</td>
        <td class="num">${dk(e.naeste)}</td><td>${eftPill(e)}</td><td class="r num">${e.iAar} af ${RULES.eftersynPrAar}</td></tr>`).join("") || `<tr><td colspan="7" class="empty">Ingen kryds.</td></tr>`}</tbody></table></div></section>`;
  bindJumps(body); bindAnlView(body);
  body.querySelectorAll("[data-eftf]").forEach(b => b.addEventListener("click", () => { state.eftF = b.dataset.eftf; renderEftersyn(body); }));
  body.querySelectorAll(".anl-row").forEach(r => r.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); r.click(); } }));
}
function bindAnlView(root) { root.querySelectorAll("[data-anlview]").forEach(b => b.addEventListener("click", () => { state.anlView = b.dataset.anlview; render(); })); }

// ---------- INVOICING TO THE ROAD AUTHORITIES ----------
// Approved cases (except warranty) are invoiced monthly in arrears to the junction's own road authority. On the 1st the
// portal makes a draft per authority. HL's finance team (role "Økonomi") checks it, sends the e-invoice from the finance
// system, enters its number here and registers payments and reminders. Road authorities see their own sent invoices,
// key figures and can object to a single case. The Employer follows along and can answer objections.
const KEY_F = "signalservice-fakturaer-v1", KEY_S = "signalservice-stamdata-v1";
let fakturaer = [], stamdata = {}, ventende = [];
const newFid = () => "f" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// local prototype: the monthly run happens when the page is drawn
function finLocal() {
  if (store.mode !== "local") return;
  if (danKladder(fakturaer, cases, TODAY, newFid).length) save();
  ventende = ikkeFaktureret(fakturaer, cases);
}
const finStore = {
  who() {
    if (store.user) return `${store.user.name} (${{ okonomi: "Økonomi", kontrol: "Bygherre" }[store.user.role] || store.user.myndighed})`;
    return { okonomi: "HL Økonomi", kontrol: "Bygherre", myn: state.myn }[state.role];
  },
  async load() {
    if (store.mode !== "server" || !store.user || store.user.role === "lev") return;
    const j = await api("GET", "api/okonomi");
    fakturaer = j.fakturaer || []; stamdata = j.stamdata || {}; ventende = j.ventende || [];
  },
  async act(f, action, d) {
    if (store.mode === "server") {
      await api("POST", `api/fakturaer/${encodeURIComponent(f.id)}/${action}`, { ...d, rev: f.rev });
      await this.load(); return fakturaer.find(x => x.id === f.id);
    }
    const who = this.who();
    const e = action === "send" ? sendFaktura(f, d, who, stamdata[f.myndighed] || null, f.kreditFor ? fakturaer.find(x => x.nr === f.kreditFor) : null)
      : action === "betaling" ? registrerBetaling(f, d, who) : action === "rykker" ? registrerRykker(f, d, who) : action === "indsigelse" ? indsigelse(f, d, who)
      : svarIndsigelse(fakturaer, f, d, who, cases, newFid).error;
    if (e) throw new ApiError(e);
    save(); return f;
  },
  async stam(m, d) {
    if (store.mode === "server") { await api("POST", "api/stamdata", { ...d, myndighed: m }); await this.load(); return; }
    const r = normStam(d);
    if (r.error) throw new ApiError(r.error);
    stamdata[m] = { ...r.stam, opdateret: nowStamp(), af: this.who() }; save();
  },
};
// what the current role may see
function mineFakturaer() {
  if (state.role === "myn") return fakturaer.filter(f => f.myndighed === state.myn && f.status !== "kladde");
  return state.role === "lev" ? [] : fakturaer;
}
const FAK_PILL = { kladde: "tmangler", sendt: "", delvis: "cd-warn", forfalden: "late", betalt: "gar-on", krediteret: "gar-on", afregnet: "gar-on" };
const fakPill = f => { const s = fakturaStatus(f, TODAY), d = forfaldenDage(f, TODAY); return `<span class="pill ${FAK_PILL[s]}">${s === "forfalden" ? `Forfalden ${d} ${d === 1 ? "dag" : "dage"}` : FAKTURA_STATUS[s]}</span>`; };
const fakArt = f => f.type === "kredit" ? "Kreditnota" : "Faktura";
const fakPeriode = f => f.type === "kredit" ? `Kredit for ${f.kreditFor}` : maanedNavn(f.maaned);
const krInput = n => n.toLocaleString("da-DK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// "1.234,56", "1234,56" and "1234.56" are all read as 1234.56
const parseKr = v => { const s = String(v ?? "").replace(/\s|kr\.?/gi, ""); if (!s) return NaN; if (s.includes(",")) return Number(s.replace(/\./g, "").replace(",", ".")); return /^\d+\.\d{1,2}$/.test(s) ? Number(s) : Number(s.replace(/\./g, "")); };
const fakSort = (a, b) => (b.sendt?.dato || b.dannet).localeCompare(a.sendt?.dato || a.dannet) || b.nr.localeCompare(a.nr);
const naesteKoersel = () => dk(addMonths(TODAY.slice(0, 8) + "01", 1));
const harEan = m => !!stamdata[m]?.ean;

function fakTable(list, opts = {}) {
  const myn = !opts.egen;
  return `<div class="tbl-wrap"><table><thead><tr><th>Nr.</th>${myn ? "<th>Vejmyndighed</th>" : ""}<th>Periode</th><th>Nr. i økonomisystemet</th><th>Fakturadato</th><th>Forfald</th><th class="r">Beløb inkl. moms</th><th class="r">Mangler at betale</th><th>Status</th></tr></thead>
    <tbody>${list.map(f => { const t = fakturaTotal(f), k = f.type === "kredit";
      return `<tr class="clickrow" data-fak="${esc(f.id)}" tabindex="0"><td style="white-space:nowrap"><button class="btn link" style="padding:0" data-fak="${esc(f.id)}">${esc(f.nr)}</button>${k ? ` <small class="hint">kreditnota</small>` : ""}</td>${myn ? `<td>${esc(f.myndighed)}</td>` : ""}
        <td>${esc(fakPeriode(f))}</td><td>${esc(f.sendt?.fakturanr || "–")}</td><td class="num">${f.sendt ? dk(f.sendt.dato) : "–"}</td><td class="num">${f.forfald && !k ? dk(f.forfald) : "–"}</td>
        <td class="r num">${k ? "−" : ""}${kr(t.inkl)}</td><td class="r num">${f.status === "kladde" || k ? "–" : kr(t.rest)}</td><td>${fakPill(f)}</td></tr>`; }).join("") || `<tr><td colspan="${myn ? 9 : 8}" class="empty">${opts.tom || "Ingen fakturaer."}</td></tr>`}</tbody></table></div>`;
}
function bindFak(root, rerender) {
  root.querySelectorAll("[data-fak]").forEach(el => {
    const go = e => { e.stopPropagation(); state.fsel = el.dataset.fak; state.fform = null; rerender(); window.scrollTo(0, 0); };
    el.addEventListener("click", go);
    if (el.tagName === "TR") el.addEventListener("keydown", e => { if (e.key === "Enter") go(e); });
  });
}
const finTiles = (n, ekstra = "") => `<div class="tiles fin">
  <div class="tile"><span class="tl">Betalt i år</span><span class="tv num">${kr(n.betaltIAar)}</span><span class="ts">Indbetalt ${TODAY.slice(0, 4)} indtil nu</span></div>
  <div class="tile"><span class="tl">Betalt sidste år</span><span class="tv num">${kr(n.betaltSidsteAar)}</span><span class="ts">Hele ${+TODAY.slice(0, 4) - 1}</span></div>
  <div class="tile"><span class="tl">Venter på betaling</span><span class="tv num">${kr(n.venter)}</span><span class="ts">${n.venterAntal} ${n.venterAntal === 1 ? "faktura" : "fakturaer"}, ikke forfaldne</span></div>
  <div class="tile"${n.forfaldent ? ' style="border-color:var(--error)"' : ""}><span class="tl">Forfaldent</span><span class="tv num"${n.forfaldent ? ' style="color:var(--error)"' : ""}>${kr(n.forfaldent)}</span><span class="ts">${n.forfaldentAntal} ${n.forfaldentAntal === 1 ? "faktura" : "fakturaer"} over betalingsfristen</span></div>
  ${n.naeste ? `<button class="tile" data-fak="${esc(n.naeste.id)}"><span class="tl">Næste forfald</span><span class="tv num">${dk(n.naeste.dato)}</span><span class="ts">${kr(n.naeste.beloeb)} · ${esc(n.naeste.nr)}</span></button>`
    : `<div class="tile"><span class="tl">Næste forfald</span><span class="tv num">–</span><span class="ts">Intet udestående</span></div>`}${ekstra}</div>`;
// 12 months by invoice date: what is paid and what is not (credited amounts left out)
function finChart(list) {
  const months = Array.from({ length: 12 }, (_, i) => addMonths(TODAY.slice(0, 8) + "01", i - 11).slice(0, 7));
  const fk = list.filter(f => f.type === "faktura" && f.sendt);
  const v = (m, fn) => fk.filter(f => f.sendt.dato.slice(0, 7) === m).reduce((t, f) => t + fn(fakturaTotal(f)), 0);
  const series = [{ navn: "Betalt", vals: months.map(m => v(m, t => t.betalt)) }, { navn: "Ikke betalt", vals: months.map(m => v(m, t => t.rest)) }];
  if (!series.some(x => x.vals.some(Boolean))) return `<div class="empty">Ingen fakturaer med betalt eller udestående beløb de seneste 12 måneder.</div>`;
  return stackChart(months, series, kort, "kr");
}

// ---------- one invoice ----------
function renderFaktura(body, f, back) {
  const role = state.role, t = fakturaTotal(f), k = f.type === "kredit", sendt = f.status !== "kladde", form = state.fform || {};
  const okon = role === "okonomi", kan = role === "okonomi" || role === "kontrol";
  const stam = sendt && f.stamdata ? f.stamdata : stamdata[f.myndighed];
  const caseOf = id => role === "kontrol" ? cases.find(c => c.id === id) : null;
  const indOf = sag => f.indsigelser.filter(i => i.sag === sag).pop();
  const indTag = i => !i ? "" : !i.svar ? `<span class="pill cd-warn">Indsigelse åben</span>` : i.svar.udfald === "krediteres" ? `<span class="pill gar-on">Krediteret</span>` : `<span class="pill">Fastholdt</span>`;
  const kanInd = role === "myn" && !k && sendt;
  const st = fakturaStatus(f, TODAY);
  const kredit = fakturaer.filter(x => x.kreditFor === f.nr);
  const lines = `<div class="tbl-wrap"><table><thead><tr><th>Sag</th><th>Kryds</th><th>Type</th><th>Fejl registreret</th><th>Godkendt</th><th>Arbejde</th><th class="r">Beløb ekskl. moms</th>${kanInd || f.indsigelser.length ? "<th class=\"noprint\"></th>" : ""}</tr></thead>
    <tbody>${f.linjer.map(l => { const c = caseOf(l.sag), i = indOf(l.sag);
      return `<tr><td>${c ? `<button class="btn link" style="padding:0" data-goto="${esc(c.id)}">${esc(l.sagsnr)}</button>` : esc(l.sagsnr)}</td><td><b>${esc(l.anlaeg)}</b> ${esc(ANL[l.anlaeg]?.navn || "")}</td>
        <td><span class="tag ${tyClass(l.type)}">${esc(l.type)}</span></td><td class="num">${dk(l.dato)}</td><td class="num">${dk(l.godkendt)}</td><td>${esc(l.arbejde || "")}</td><td class="r num">${k ? "−" : ""}${kr(l.beloeb)}</td>
        ${kanInd || f.indsigelser.length ? `<td class="noprint">${indTag(i)}${kanInd && (!i || i.svar) && state.fins !== l.sag ? ` <button class="btn small" data-ind="${esc(l.sag)}">Gør indsigelse</button>` : ""}</td>` : ""}</tr>`; }).join("")}</tbody>
    <tfoot>
      <tr><td colspan="6">Beløb ekskl. moms</td><td class="r num">${kr(t.ekskl)}</td>${kanInd || f.indsigelser.length ? "<td class=\"noprint\"></td>" : ""}</tr>
      <tr><td colspan="6">Moms ${Math.round((f.momsSats || 0) * 100)} %</td><td class="r num">${kr(t.moms)}</td>${kanInd || f.indsigelser.length ? "<td class=\"noprint\"></td>" : ""}</tr>
      <tr class="sum"><td colspan="6"><b>${k ? "Krediteres i alt" : "I alt inkl. moms"}</b></td><td class="r num"><b>${k ? "−" : ""}${kr(t.inkl)}</b></td>${kanInd || f.indsigelser.length ? "<td class=\"noprint\"></td>" : ""}</tr>
      ${sendt && !k ? `${t.betalt ? `<tr><td colspan="6">Betalt</td><td class="r num">−${kr(t.betalt)}</td>${kanInd || f.indsigelser.length ? "<td class=\"noprint\"></td>" : ""}</tr>` : ""}
        ${t.krediteret ? `<tr><td colspan="6">Modregnet kreditnota</td><td class="r num">−${kr(t.krediteret)}</td>${kanInd || f.indsigelser.length ? "<td class=\"noprint\"></td>" : ""}</tr>` : ""}
        <tr class="sum"><td colspan="6"><b>Mangler at betale</b></td><td class="r num"><b>${kr(t.rest)}</b></td>${kanInd || f.indsigelser.length ? "<td class=\"noprint\"></td>" : ""}</tr>` : ""}
    </tfoot></table></div>
    ${state.fins ? `<form class="card-b decide noprint" id="fi-form"><div class="field"><label for="fi-txt">Indsigelse mod ${esc(f.linjer.find(l => l.sag === state.fins)?.sagsnr || "")}</label>
      <textarea id="fi-txt" rows="3" placeholder="Fx: Krydset er ikke vores, eller arbejdet er ikke udført.">${esc(form.tekst || "")}</textarea>
      <span class="hint">Indsigelsen gælder kun denne sag. Resten af fakturaen skal betales som normalt. Økonomi eller Bygherren svarer her på siden.</span></div>
      <div class="err" id="fi-err" ${form.err ? "" : "hidden"}>${esc(form.err || "")}</div>
      <div class="row"><button class="btn primary" type="submit">Send indsigelsen</button><button class="btn link" type="button" id="fi-cancel">Fortryd</button></div></form>` : ""}`;

  // what finance can do now
  const err = `<div class="err" id="fa-err" ${form.err && !state.fins ? "" : "hidden"}>${esc(state.fins ? "" : form.err || "")}</div>`;
  let handling = "";
  if (okon && !sendt) handling = `<form class="card-b decide" id="fa-send">
      <p class="hint" style="margin:0">Tjek sagerne og beløbene. Opret ${k ? "kreditnotaen" : "fakturaen"} i økonomisystemet med de samme linjer, send den som e-faktura, og skriv nummeret her. Først da kan ${esc(f.myndighed)} se den.</p>
      ${harEan(f.myndighed) ? `<div class="hint">EAN ${esc(stamdata[f.myndighed].ean)}${stamdata[f.myndighed].reference ? ` · Ref. ${esc(stamdata[f.myndighed].reference)}` : ""}</div>` : `<div class="note warn-note" style="margin:0"><b>${esc(f.myndighed)} mangler EAN-nummer.</b> Uden EAN kan e-fakturaen ikke sendes via NemHandel. <button class="btn small" type="button" id="fa-stam">Udfyld stamdata</button></div>
        <label class="checkrow"><input type="checkbox" id="fa-uden" ${form.uden ? "checked" : ""}> ${k ? "Kreditnotaen" : "Fakturaen"} er sendt på anden måde (fx som pdf)</label>`}
      <div class="field"><label for="fa-nr">Nummer i økonomisystemet</label><input type="text" id="fa-nr" maxlength="40" value="${esc(form.nr || "")}" autocomplete="off"></div>
      <div class="field"><label for="fa-dato">${k ? "Kreditnotadato" : "Fakturadato"}</label>${d24("fa-dato", form.dato || TODAY)}${k ? "" : `<span class="hint">Forfald: netto ${FAKTURA.betalingsfrist} dage fra fakturadatoen.</span>`}</div>
      ${err}<button class="btn go" type="submit">Marker som sendt</button></form>`;
  else if (okon && !k && t.rest > 0) handling = `<form class="card-b decide" id="fa-bet">
      <div class="field"><label for="fa-bdato">Betalingsdato</label>${d24("fa-bdato", form.bdato || TODAY)}</div>
      <div class="field"><label for="fa-beloeb">Beløb</label><input type="text" id="fa-beloeb" inputmode="decimal" value="${esc(form.beloeb ?? krInput(t.rest))}" autocomplete="off"><span class="hint">Mangler: ${kr(t.rest)}. Delbetalinger kan registreres hver for sig.</span></div>
      ${err}<button class="btn go" type="submit">Registrér betaling</button></form>
      ${st === "forfalden" ? `<form class="card-b decide" id="fa-ryk" style="border-top:1px solid var(--line)">
        <div class="field"><label for="fa-rdato">Rykker sendt den</label>${d24("fa-rdato", form.rdato || TODAY)}</div>
        <div class="field"><label for="fa-rnote">Note (valgfri)</label><input type="text" id="fa-rnote" maxlength="500" value="${esc(form.rnote || "")}" placeholder="Fx: Rykker 1 sendt fra økonomisystemet"></div>
        <button class="btn" type="submit">Registrér rykker</button><span class="hint">Rykkeren sendes fra økonomisystemet. Her noteres kun, at den er sendt.</span></form>` : ""}`;
  const status = `<section class="card"><div class="card-h">${ico("decision")}<h2>Status</h2>${fakPill(f)}</div><div class="card-b">
      <dl class="fields" style="grid-template-columns:minmax(0,1fr)">
        ${sendt ? `<div><dt>Nummer i økonomisystemet</dt><dd>${esc(f.sendt.fakturanr)}</dd></div><div><dt>${k ? "Kreditnotadato" : "Fakturadato"}</dt><dd>${dk(f.sendt.dato)}</dd></div>
          ${k ? `<div><dt>Afregning</dt><dd>${esc(f.afregning || "")}</dd></div>` : `<div><dt>Forfald</dt><dd>${dk(f.forfald)} <small class="hint">(netto ${FAKTURA.betalingsfrist} dage)</small></dd></div>`}`
          : `<div><dt>Dannet</dt><dd>${dkStamp(f.dannet)}</dd></div><div><dt>Synlig for myndigheden</dt><dd>Nej, først når den er markeret som sendt</dd></div>`}
        ${kredit.length ? `<div><dt>Kreditnotaer</dt><dd>${kredit.map(x => `<button class="btn link" style="padding:0" data-fak="${esc(x.id)}">${esc(x.nr)}</button> ${x.status === "kladde" ? "(kladde)" : ""}`).join(", ")}</dd></div>` : ""}
        ${f.kreditFor ? `<div><dt>Krediterer</dt><dd>${(o => o ? `<button class="btn link" style="padding:0" data-fak="${esc(o.id)}">${esc(o.nr)}</button>` : esc(f.kreditFor))(fakturaer.find(x => x.nr === f.kreditFor))}</dd></div>` : ""}
      </dl></div>${handling ? `<div class="noprint" style="border-top:1px solid var(--line)">${handling}</div>` : ""}</section>`;
  const stamCard = `<section class="card"><div class="card-h">${ico("pin")}<h2>Faktureres til</h2>${sendt ? `<span class="meta">Som ved afsendelsen</span>` : ""}</div><div class="card-b">
      <dl class="fields" style="grid-template-columns:minmax(0,1fr)"><div><dt>Vejmyndighed</dt><dd><b>${esc(f.myndighed)}</b></dd></div>
        <div><dt>EAN-nummer</dt><dd>${stam?.ean ? esc(stam.ean) : `<span class="pill late">Mangler</span>`}</dd></div>
        ${stam?.cvr ? `<div><dt>CVR</dt><dd>${esc(stam.cvr)}</dd></div>` : ""}${stam?.reference ? `<div><dt>Reference</dt><dd>${esc(stam.reference)}</dd></div>` : ""}
        ${stam?.kontakt ? `<div><dt>Kontaktperson</dt><dd>${esc(stam.kontakt)}${stam.email ? `<br><small>${esc(stam.email)}</small>` : ""}</dd></div>` : ""}</dl></div></section>`;
  const betalinger = f.betalinger.length || f.rykkere.length ? `<section class="card"><div class="card-h">${ico("check")}<h2>Betalinger og rykkere</h2></div><div class="tbl-wrap"><table><thead><tr><th>Dato</th><th>Hvad</th><th class="r">Beløb</th></tr></thead><tbody>
      ${[...f.betalinger.map(b => ({ dato: b.dato, hvad: b.kredit ? `Modregnet kreditnota ${esc(b.kredit)}` : "Betaling", beloeb: kr(b.beloeb) })), ...f.rykkere.map((r, i) => ({ dato: r.dato, hvad: `Rykker ${i + 1}${r.note ? `<br><small class="hint">${esc(r.note)}</small>` : ""}`, beloeb: "" }))]
        .sort((a, b) => a.dato.localeCompare(b.dato)).map(x => `<tr><td class="num">${dk(x.dato)}</td><td>${x.hvad}</td><td class="r num">${x.beloeb}</td></tr>`).join("")}</tbody></table></div></section>` : "";
  const ind = f.indsigelser.length ? `<section class="card"><div class="card-h">${ico("form")}<h2>Indsigelser</h2><span class="meta">${f.indsigelser.filter(i => !i.svar).length} åbne</span></div><div class="card-b" style="display:grid;gap:12px">
      ${f.indsigelser.map((i, n) => `<div class="ind${i.svar ? "" : " aaben"}"><div><b>${esc(i.sagsnr)}</b> · ${esc(i.af)} · ${dkStamp(i.tid)} ${indTag(i)}</div><p>${esc(i.tekst)}</p>
        ${i.svar ? `<div class="svar"><b>Svar: ${i.svar.udfald === "krediteres" ? "Sagen krediteres" : "Fakturaen fastholdes"}</b> · ${esc(i.svar.af)} · ${dkStamp(i.svar.tid)}<p>${esc(i.svar.tekst)}</p></div>`
          : kan ? `<form class="decide noprint" data-svar="${esc(i.sag)}"><div class="field"><span class="lbl">Svar</span><div class="row">
              <label class="checkrow"><input type="radio" name="sv-${n}" value="fastholdt"> Fakturaen fastholdes</label><label class="checkrow"><input type="radio" name="sv-${n}" value="krediteres"> Sagen krediteres</label></div></div>
            <div class="field"><label for="sv-t-${n}">Begrundelse til myndigheden</label><textarea id="sv-t-${n}" rows="2"></textarea><span class="hint">Krediteres sagen, dannes der en kreditnotakladde til økonomi.</span></div>
            <button class="btn primary" type="submit">Send svar</button></form>` : `<div class="hint">Afventer svar fra Hovedstadens Letbane.</div>`}</div>`).join("")}</div></section>` : "";
  const hist = `<section class="card noprint"><div class="card-h">${ico("form")}<h2>Historik</h2></div><ul class="timeline">${f.historik.slice().reverse().map(e => `<li class="bygherre"><span class="dot" aria-hidden="true">${e.af === "System" ? "⚙" : "HL"}</span><div><div class="meta"><b>${esc(e.af)}</b> · ${dkStamp(e.tid)}</div><p>${esc(e.tekst)}</p></div></li>`).join("")}</ul></section>`;

  body.innerHTML = `<section class="card page-h">${ico("sheet", true)}<div style="flex:1;min-width:260px"><div class="obj">${fakArt(f)}${sendt ? "" : " · kladde"}</div><h1>${esc(f.nr)} · ${esc(f.myndighed)}</h1><div class="hint">${esc(fakPeriode(f))} · ${f.linjer.length} ${f.linjer.length === 1 ? "sag" : "sager"} · ${k ? "−" : ""}${kr(t.inkl)} inkl. moms</div></div>
      <div class="act noprint"><button class="btn" id="fa-back">← ${esc(back)}</button><button class="btn" id="fa-print">Udskriv / gem som PDF</button><button class="btn" id="fa-xlsx">Hent som Excel</button></div></section>
    <div class="print-only">Fakturagrundlag fra Signalservice, Hovedstadens Letbane. ${sendt ? `Den gældende ${k ? "kreditnota" : "faktura"} er sendt fra Hovedstadens Letbanes økonomisystem med nr. ${esc(f.sendt.fakturanr)}.` : "Kladde, ikke sendt."} Udskrevet ${dk(TODAY)}.</div>
    ${!sendt ? `<div class="note">Kladden er dannet automatisk med ${f.type === "kredit" ? "beløbet, der skal krediteres" : `de sager, Bygherren godkendte i ${maanedNavn(f.maaned)}`}. Garantisager faktureres ikke. Myndigheden kan ikke se kladden.</div>` : ""}
    <div class="record">
      <div class="rec-main"><section class="card"><div class="card-h">${ico("case")}<h2>Sager</h2><span class="meta">Beløb i kr og øre</span></div>${lines}</section>${ind}${hist}</div>
      <aside class="rec-side">${status}${stamCard}${betalinger}</aside>
    </div>`;

  const again = () => { renderFaktura(body, f, back); };
  const keep = patch => { state.fform = { ...state.fform, ...patch }; };
  const fail = (x, patch = {}) => { keep({ ...patch, err: x.message }); const cur = fakturaer.find(y => y.id === f.id); if (cur) f = cur; again(); };
  const ok = (msg, nf) => { state.fform = null; state.fins = null; if (nf) f = nf; toast(msg); render(); };
  document.getElementById("fa-back").addEventListener("click", () => { state.fsel = null; state.fform = null; state.fins = null; render(); });
  document.getElementById("fa-print").addEventListener("click", () => window.print());
  document.getElementById("fa-xlsx").addEventListener("click", e => fakExcelKnap(e.target, [f], `${fakArt(f)} ${f.nr}`, `${fakArt(f)}_${f.nr}`));
  document.getElementById("fa-stam")?.addEventListener("click", () => { state.otab = "myndigheder"; state.stamSel = f.myndighed; state.fsel = null; render(); });
  document.getElementById("fa-uden")?.addEventListener("change", e => keep({ uden: e.target.checked }));
  document.getElementById("fa-send")?.addEventListener("submit", async e => {
    e.preventDefault();
    const nr = document.getElementById("fa-nr").value.trim(), dato = parseDk(document.getElementById("fa-dato").value), uden = document.getElementById("fa-uden")?.checked;
    if (!harEan(f.myndighed) && !uden) return fail(new Error("Udfyld EAN-nummeret under Myndigheder, eller sæt flueben ved, at den er sendt på anden måde."), { nr, dato });
    try { ok(`${fakArt(f)} ${f.nr} er markeret som sendt. ${f.myndighed} kan nu se den.`, await finStore.act(f, "send", { fakturanr: nr, dato })); } catch (x) { fail(x, { nr, dato }); }
  });
  document.getElementById("fa-bet")?.addEventListener("submit", async e => {
    e.preventDefault();
    const bdato = parseDk(document.getElementById("fa-bdato").value), raw = document.getElementById("fa-beloeb").value, beloeb = parseKr(raw);
    if (!Number.isFinite(beloeb)) return fail(new Error("Skriv beløbet som fx 1.234,56."), { bdato, beloeb: raw });
    try { ok(`Betaling på ${kr(beloeb)} er registreret på ${f.nr}.`, await finStore.act(f, "betaling", { dato: bdato, beloeb })); } catch (x) { fail(x, { bdato, beloeb: raw }); }
  });
  document.getElementById("fa-ryk")?.addEventListener("submit", async e => {
    e.preventDefault();
    const rdato = parseDk(document.getElementById("fa-rdato").value), rnote = document.getElementById("fa-rnote").value;
    try { ok(`Rykkeren er registreret på ${f.nr}.`, await finStore.act(f, "rykker", { dato: rdato, note: rnote })); } catch (x) { fail(x, { rdato, rnote }); }
  });
  body.querySelectorAll("[data-ind]").forEach(b => b.addEventListener("click", () => { state.fins = b.dataset.ind; state.fform = null; again(); document.getElementById("fi-txt")?.focus(); }));
  document.getElementById("fi-cancel")?.addEventListener("click", () => { state.fins = null; state.fform = null; again(); });
  document.getElementById("fi-form")?.addEventListener("submit", async e => {
    e.preventDefault();
    const tekst = document.getElementById("fi-txt").value;
    try { ok("Indsigelsen er sendt til Hovedstadens Letbane.", await finStore.act(f, "indsigelse", { sag: state.fins, tekst })); }
    catch (x) { keep({ tekst, err: x.message }); again(); }
  });
  body.querySelectorAll("[data-svar]").forEach(fm => fm.addEventListener("submit", async e => {
    e.preventDefault();
    const udfald = fm.querySelector("input[type=radio]:checked")?.value, tekst = fm.querySelector("textarea").value;
    try { ok(udfald === "krediteres" ? "Svaret er sendt. Der er dannet en kreditnotakladde til økonomi." : "Svaret er sendt.", await finStore.act(f, "svar", { sag: fm.dataset.svar, udfald, tekst })); }
    catch (x) { toast(x.message); }
  }));
  bindFak(body, () => render());
  bindJumps(body);
}

// ---------- Excel ----------
async function fakExcelKnap(btn, list, titel, filnavn) {
  const txt = btn.textContent; btn.disabled = true; btn.textContent = "Laver filen …";
  try { await fakExcel(list, titel, filnavn); } catch (x) { toast(x.message || "Filen kunne ikke laves."); }
  finally { btn.disabled = false; btn.textContent = txt; }
}
async function fakExcel(list, titel, filnavn) {
  await loadScript("vendor/exceljs.min.js");
  const wb = new ExcelJS.Workbook(); wb.creator = "Signalservice"; wb.created = new Date();
  const KR = '#,##0.00 "kr";-#,##0.00 "kr"', D = "dd-mm-yyyy", under = `Udtrukket ${dk(TODAY)} · Beløb i kr og øre · Kreditnotaer med minus`;
  const sg = f => f.type === "kredit" ? -1 : 1;
  const ov = ark(wb, "Fakturaer", titel, under, [{ t: "Nr.", w: 14 }, { t: "Type", w: 11 }, { t: "Vejmyndighed", w: 24 }, { t: "Periode", w: 18 }, { t: "Nr. i økonomisystemet", w: 16 },
    { t: "Fakturadato", w: 12, f: D }, { t: "Forfald", w: 12, f: D }, { t: "Ekskl. moms", w: 15, f: KR }, { t: "Moms", w: 13, f: KR }, { t: "Inkl. moms", w: 15, f: KR }, { t: "Betalt", w: 15, f: KR },
    { t: "Mangler at betale", w: 15, f: KR }, { t: "Status", w: 18, s: 1 }], { xSplit: 1 });
  list.forEach(f => { const t = fakturaTotal(f), s = fakturaStatus(f, TODAY);
    ov.rk([f.nr, fakArt(f), f.myndighed, fakPeriode(f), f.sendt?.fakturanr || "", xDate(f.sendt?.dato), f.type === "kredit" ? null : xDate(f.forfald), sg(f) * t.ekskl, sg(f) * t.moms, sg(f) * t.inkl, t.betalt, t.rest,
      s === "forfalden" ? `Ikke betalt, forfalden ${forfaldenDage(f, TODAY)} dage` : s === "betalt" ? "Godkendt: betalt" : FAKTURA_STATUS[s]]); });
  const tot = ov.rk(["I alt", "", "", "", "", null, null, ...["ekskl", "moms", "inkl"].map(k => list.reduce((x, f) => x + sg(f) * fakturaTotal(f)[k], 0)), list.reduce((x, f) => x + fakturaTotal(f).betalt, 0), list.reduce((x, f) => x + fakturaTotal(f).rest, 0), ""]);
  tot.font = { name: "Calibri", size: 10, bold: true };
  const ln = ark(wb, "Sager", `${titel}: sager`, under, [{ t: "Nr.", w: 14 }, { t: "Vejmyndighed", w: 24 }, { t: "Sagsnummer", w: 14 }, { t: "Kryds", w: 9 }, { t: "Krydsnavn", w: 32 }, { t: "Type", w: 10 },
    { t: "Fejl registreret", w: 13, f: D }, { t: "Godkendt", w: 12, f: D }, { t: "Arbejde", w: 46 }, { t: "Beløb ekskl. moms", w: 16, f: KR }], { xSplit: 3 });
  list.forEach(f => f.linjer.forEach(l => ln.rk([f.nr, f.myndighed, l.sagsnr, l.anlaeg, ANL[l.anlaeg]?.navn || "", l.type, xDate(l.dato), xDate(l.godkendt), l.arbejde || "", sg(f) * l.beloeb])));
  const buf = await wb.xlsx.writeBuffer();
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })), download: `${filnavn.replace(/[^\wæøåÆØÅ-]+/g, "_")}.xlsx` });
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  toast(`Excel-filen med ${list.length} ${list.length === 1 ? "faktura" : "fakturaer"} er hentet.`);
}

// ---------- list with filters (finance and the Employer) ----------
const FAK_FILTRE = [["alle", "Alle"], ["kladde", "Kladder"], ["aaben", "Ikke betalt"], ["forfalden", "Forfaldne"], ["betalt", "Betalt"], ["kredit", "Kreditnotaer"]];
const fakFilter = (f, k) => { const s = fakturaStatus(f, TODAY);
  return k === "alle" || (k === "kredit" ? f.type === "kredit" : f.type === "faktura" && (k === "aaben" ? ["sendt", "delvis", "forfalden"].includes(s) : k === "betalt" ? ["betalt", "krediteret"].includes(s) : s === k)); };
function fakListeHtml(alle) {
  const lf = state.flf ||= { k: "alle", m: "", q: "" }, q = lf.q.trim().toLowerCase();
  const pre = alle.filter(f => (!lf.m || f.myndighed === lf.m) && (!q || [f.nr, f.sendt?.fakturanr, f.myndighed, ...f.linjer.map(l => l.sagsnr + " " + l.anlaeg)].join(" ").toLowerCase().includes(q)));
  const list = pre.filter(f => fakFilter(f, lf.k)).sort(fakSort);
  return { list, html: `<section class="card"><div class="card-h">${ico("sheet")}<h2>Fakturaer og kreditnotaer</h2><span class="meta">${list.length} vist</span></div>
    <div class="card-b" style="display:grid;gap:10px">
      <div class="chips" role="group" aria-label="Status">${FAK_FILTRE.map(([k, l]) => `<button data-flk="${k}" aria-pressed="${lf.k === k}">${l}<span class="n">${pre.filter(f => fakFilter(f, k)).length}</span></button>`).join("")}</div>
      <div class="row"><select id="fl-m" aria-label="Vejmyndighed" style="width:auto"><option value="">Alle vejmyndigheder</option>${MYNDIGHEDER.filter(m => m !== HL_MYN).map(m => `<option ${m === lf.m ? "selected" : ""}>${esc(m)}</option>`).join("")}</select>
        <input type="search" id="fl-q" placeholder="Søg nr., sag eller kryds" value="${esc(lf.q)}" style="max-width:260px"><button class="btn" id="fl-xlsx" ${list.length ? "" : "disabled"}>Hent som Excel</button></div></div>
    ${fakTable(list, { tom: "Ingen fakturaer matcher filtrene." })}</section>` };
}
function bindFakListe(body, list, rerender) {
  body.querySelectorAll("[data-flk]").forEach(b => b.addEventListener("click", () => { state.flf.k = b.dataset.flk; rerender(); }));
  document.getElementById("fl-m").addEventListener("change", e => { state.flf.m = e.target.value; rerender(); });
  const qi = document.getElementById("fl-q");
  qi.addEventListener("input", () => { state.flf.q = qi.value; clearTimeout(bindFakListe.h); bindFakListe.h = setTimeout(() => { rerender(); const n = document.getElementById("fl-q"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); });
  document.getElementById("fl-xlsx").addEventListener("click", e => fakExcelKnap(e.target, list, "Fakturaer til vejmyndigheder", `Fakturaer_${TODAY}`));
  bindFak(body, rerender);
}
// per authority: invoiced, paid and outstanding
function prMyndighedHtml() {
  const ms = MYNDIGHEDER.filter(m => m !== HL_MYN), rows = ms.map(m => ({ m, n: fakNoegletal(fakturaer.filter(f => f.myndighed === m), TODAY) })).filter(x => fakturaer.some(f => f.myndighed === x.m));
  return `<section class="card"><div class="card-h">${ico("pin")}<h2>Pr. vejmyndighed</h2><span class="meta">Inkl. moms</span></div><div class="tbl-wrap"><table><thead><tr><th>Vejmyndighed</th><th class="r">Faktureret i år</th><th class="r">Betalt i år</th><th class="r">Betalt sidste år</th><th class="r">Venter</th><th class="r">Forfaldent</th><th>Næste forfald</th></tr></thead>
    <tbody>${rows.map(({ m, n }) => `<tr><td>${esc(m)}</td><td class="r num">${kr(n.faktureretIAar - n.krediteretIAar)}</td><td class="r num">${kr(n.betaltIAar)}</td><td class="r num">${kr(n.betaltSidsteAar)}</td><td class="r num">${kr(n.venter)}</td>
      <td class="r num"${n.forfaldent ? ' style="color:var(--error);font-weight:700"' : ""}>${kr(n.forfaldent)}</td><td class="num">${n.naeste ? dk(n.naeste.dato) : "–"}</td></tr>`).join("") || `<tr><td colspan="7" class="empty">Ingen fakturaer endnu.</td></tr>`}</tbody></table></div></section>`;
}
const ventendeHtml = () => {
  const ms = [...new Set(ventende.map(v => v.myndighed))].sort((a, b) => a.localeCompare(b, "da")), sum = l => l.reduce((t, v) => t + v.beloeb, 0);
  return `<section class="card"><div class="card-h">${ico("ready")}<h2>Kommer på næste kørsel ${naesteKoersel()}</h2><span class="meta">${ventende.length} ${ventende.length === 1 ? "sag" : "sager"} · ${kr(sum(ventende))} ekskl. moms</span></div>
    ${ms.length ? `<div class="tbl-wrap"><table><thead><tr><th>Vejmyndighed</th><th class="r">Sager</th><th class="r">Beløb ekskl. moms</th></tr></thead><tbody>
    ${ms.map(m => { const l = ventende.filter(v => v.myndighed === m); return `<tr><td>${esc(m)}</td><td class="r num">${l.length}</td><td class="r num">${kr(sum(l))}</td></tr>`; }).join("")}</tbody></table></div>`
      : `<div class="card-b hint">Ingen godkendte sager venter. Sager, Bygherren godkender i ${MAANEDER[+TODAY.slice(5, 7) - 1]}, kommer på kladden ${naesteKoersel()}.</div>`}</section>`;
};

// ---------- Økonomi (HL's finance team) ----------
function renderOkonomi() {
  finLocal();
  const otab = state.otab || "arbejde";
  const kladder = fakturaer.filter(f => f.status === "kladde"), forf = fakturaer.filter(f => fakturaStatus(f, TODAY) === "forfalden");
  const aabneInd = fakturaer.flatMap(f => f.indsigelser.filter(i => !i.svar).map(i => ({ f, i })));
  const udenEan = MYNDIGHEDER.filter(m => m !== HL_MYN && !harEan(m));
  const todo = kladder.length + forf.length + aabneInd.length;
  setNav([["arbejde", "Arbejdsliste", todo || null, todo > 0], ["fakturaer", "Fakturaer", fakturaer.length], ["myndigheder", "Myndigheder", udenEan.length || null, udenEan.some(m => kladder.some(f => f.myndighed === m))], ...(store.mode === "server" ? [["log", "Revisionslog"]] : [])],
    otab, "otab", k => { state.otab = k; state.fsel = null; state.fform = null; render(); });
  app.innerHTML = `<div id="obody"></div>`;
  const body = document.getElementById("obody");
  const sel = state.fsel && fakturaer.find(f => f.id === state.fsel);
  if (sel && otab !== "log") return renderFaktura(body, sel, otab === "arbejde" ? "Arbejdsliste" : otab === "myndigheder" ? "Myndigheder" : "Fakturaer");
  if (otab === "log") return renderAudit(body);
  if (otab === "myndigheder") return renderStamdata(body);
  if (otab === "fakturaer") {
    const { list, html } = fakListeHtml(fakturaer);
    body.innerHTML = `<section class="card page-h">${ico("sheet", true)}<div><div class="obj">Økonomi</div><h1>Fakturaer til vejmyndighederne</h1><div class="hint">Alle kladder, fakturaer og kreditnotaer. Klik på en for at se sagerne og registrere afsendelse, betaling eller rykker.</div></div></section>${html}`;
    return bindFakListe(body, list, () => render());
  }
  const n = fakNoegletal(fakturaer, TODAY);
  const blok = (titel, antal, indhold, tom) => `<section class="card"><div class="card-h">${ico(antal ? "decision" : "check")}<h2>${titel}</h2><span class="meta">${antal || "Intet at gøre"}</span></div>${antal ? indhold : `<div class="empty">${tom}</div>`}</section>`;
  body.innerHTML = `<section class="card page-h">${ico("check", true)}<div style="flex:1;min-width:260px"><div class="obj">Økonomi · Hovedstadens Letbane</div><h1>Arbejdsliste</h1>
      <div class="hint">Den 1. i hver måned danner portalen en kladde pr. vejmyndighed med sidste måneds godkendte sager (ikke garanti). Betaling netto ${FAKTURA.betalingsfrist} dage. Moms ${Math.round(FAKTURA.momsSats * 100)} %.</div></div></section>
    <div style="display:grid;gap:12px;margin-bottom:12px">
    ${blok("Kladder til kontrol og afsendelse", kladder.length, `<div class="tbl-wrap"><table><thead><tr><th>Nr.</th><th>Vejmyndighed</th><th>Periode</th><th class="r">Sager</th><th class="r">Inkl. moms</th><th>EAN</th></tr></thead><tbody>
      ${kladder.sort(fakSort).map(f => `<tr class="clickrow" data-fak="${esc(f.id)}" tabindex="0"><td><button class="btn link" style="padding:0" data-fak="${esc(f.id)}">${esc(f.nr)}</button>${f.type === "kredit" ? ` <small class="hint">kreditnota</small>` : ""}</td><td>${esc(f.myndighed)}</td><td>${esc(fakPeriode(f))}</td>
        <td class="r num">${f.linjer.length}</td><td class="r num">${f.type === "kredit" ? "−" : ""}${kr(fakturaTotal(f).inkl)}</td><td>${harEan(f.myndighed) ? `<span class="pill gar-on">OK</span>` : `<span class="pill late">Mangler</span>`}</td></tr>`).join("")}</tbody></table></div>`, "Alle kladder er sendt.")}
    ${blok("Forfaldne fakturaer", forf.length, `<div class="tbl-wrap"><table><thead><tr><th>Nr.</th><th>Vejmyndighed</th><th>Forfald</th><th class="r">Mangler</th><th>Rykkere</th><th>Status</th></tr></thead><tbody>
      ${forf.sort((a, b) => a.forfald.localeCompare(b.forfald)).map(f => `<tr class="clickrow" data-fak="${esc(f.id)}" tabindex="0"><td><button class="btn link" style="padding:0" data-fak="${esc(f.id)}">${esc(f.nr)}</button></td><td>${esc(f.myndighed)}</td><td class="num">${dk(f.forfald)}</td>
        <td class="r num">${kr(fakturaTotal(f).rest)}</td><td>${f.rykkere.length ? `${f.rykkere.length}, senest ${dk(f.rykkere.at(-1).dato)}` : "Ingen endnu"}</td><td>${fakPill(f)}</td></tr>`).join("")}</tbody></table></div>`, "Ingen fakturaer er over betalingsfristen.")}
    ${blok("Åbne indsigelser", aabneInd.length, `<div class="tbl-wrap"><table><thead><tr><th>Faktura</th><th>Vejmyndighed</th><th>Sag</th><th>Indsigelse</th><th>Modtaget</th></tr></thead><tbody>
      ${aabneInd.map(({ f, i }) => `<tr class="clickrow" data-fak="${esc(f.id)}" tabindex="0"><td><button class="btn link" style="padding:0" data-fak="${esc(f.id)}">${esc(f.nr)}</button></td><td>${esc(f.myndighed)}</td><td>${esc(i.sagsnr)}</td><td>${esc(i.tekst.length > 90 ? i.tekst.slice(0, 90) + " …" : i.tekst)}</td><td class="num">${dkStamp(i.tid)}</td></tr>`).join("")}</tbody></table></div>`, "Ingen indsigelser venter på svar.")}
    ${udenEan.length ? `<div class="note warn-note" style="margin:0"><b>${udenEan.length} ${udenEan.length === 1 ? "vejmyndighed mangler" : "vejmyndigheder mangler"} EAN-nummer:</b> ${udenEan.map(m => `${esc(m)}${kladder.some(f => f.myndighed === m) ? " (har en kladde)" : ""}`).join(", ")}. <button class="btn small" id="o-stam">Udfyld stamdata</button></div>` : ""}
    ${ventendeHtml()}
    </div>
    <h2 class="sec-h">Nøgletal, alle vejmyndigheder</h2>
    ${finTiles(n)}
    <div style="display:grid;gap:12px"><section class="card"><div class="card-h">${ico("check")}<h2>Fakturaer pr. måned</h2><span class="meta">Seneste 12 måneder efter fakturadato, kr inkl. moms</span></div>${finChart(fakturaer)}</section>${prMyndighedHtml()}</div>`;
  document.getElementById("o-stam")?.addEventListener("click", () => { state.otab = "myndigheder"; render(); });
  bindFak(body, () => render()); bindTips(body);
}
// Billing details per authority (finance keeps them)
function renderStamdata(body) {
  const ms = MYNDIGHEDER.filter(m => m !== HL_MYN), sel = state.stamSel, s = stamdata[sel] || {}, form = state.stamForm || {};
  body.innerHTML = `<section class="card page-h">${ico("pin", true)}<div><div class="obj">Økonomi</div><h1>Stamdata pr. vejmyndighed</h1><div class="hint">Bruges på e-fakturaen. EAN-nummeret er påkrævet for at sende via NemHandel. Ved afsendelse gemmes en kopi på fakturaen, så senere rettelser ikke ændrer sendte fakturaer.</div></div></section>
    ${sel ? `<section class="card" style="margin-bottom:12px"><div class="card-h">${ico("form")}<h2>${esc(sel)}</h2></div><form class="card-b" id="st-form"><div class="fgrid">
      <div class="field"><label for="st-ean">EAN-nummer</label><input type="text" id="st-ean" inputmode="numeric" maxlength="20" value="${esc(form.ean ?? s.ean ?? "")}"><span class="hint">13 cifre. Kontrolcifferet tjekkes.</span></div>
      <div class="field"><label for="st-cvr">CVR-nummer</label><input type="text" id="st-cvr" inputmode="numeric" maxlength="12" value="${esc(form.cvr ?? s.cvr ?? "")}"><span class="hint">8 cifre (valgfrit).</span></div>
      <div class="field"><label for="st-ref">Reference / ordrenummer</label><input type="text" id="st-ref" maxlength="60" value="${esc(form.reference ?? s.reference ?? "")}"><span class="hint">Det, myndigheden vil have på fakturaen.</span></div>
      <div class="field"><label for="st-kon">Kontaktperson</label><input type="text" id="st-kon" maxlength="80" value="${esc(form.kontakt ?? s.kontakt ?? "")}"></div>
      <div class="field"><label for="st-mail">E-mail</label><input type="email" id="st-mail" maxlength="120" value="${esc(form.email ?? s.email ?? "")}"></div></div>
      <div class="err" id="st-err" ${form.err ? "" : "hidden"}>${esc(form.err || "")}</div>
      <div class="row"><button class="btn primary" type="submit">Gem</button><button class="btn link" type="button" id="st-cancel">Luk</button></div></form></section>` : ""}
    <section class="card"><div class="tbl-wrap"><table><thead><tr><th>Vejmyndighed</th><th>EAN</th><th>CVR</th><th>Reference</th><th>Kontakt</th><th>Opdateret</th><th></th></tr></thead><tbody>
      ${ms.map(m => { const x = stamdata[m] || {}; return `<tr${m === sel ? ' class="sel"' : ""}><td><b>${esc(m)}</b></td><td>${x.ean ? esc(x.ean) : `<span class="pill late">Mangler</span>`}</td><td>${esc(x.cvr || "–")}</td><td>${esc(x.reference || "–")}</td>
        <td>${esc(x.kontakt || "–")}${x.email ? `<br><small>${esc(x.email)}</small>` : ""}</td><td>${x.opdateret ? `${dkStamp(x.opdateret)}<br><small class="hint">${esc(x.af || "")}</small>` : "–"}</td><td><button class="btn small" data-stam="${esc(m)}">Ret</button></td></tr>`; }).join("")}</tbody></table></div></section>`;
  body.querySelectorAll("[data-stam]").forEach(b => b.addEventListener("click", () => { state.stamSel = b.dataset.stam; state.stamForm = null; render(); window.scrollTo(0, 0); }));
  document.getElementById("st-cancel")?.addEventListener("click", () => { state.stamSel = null; state.stamForm = null; render(); });
  document.getElementById("st-form")?.addEventListener("submit", async e => {
    e.preventDefault();
    const d = { ean: document.getElementById("st-ean").value, cvr: document.getElementById("st-cvr").value, reference: document.getElementById("st-ref").value, kontakt: document.getElementById("st-kon").value, email: document.getElementById("st-mail").value };
    try { await finStore.stam(sel, d); state.stamSel = null; state.stamForm = null; toast(`Stamdata for ${sel} er gemt.`); render(); }
    catch (x) { state.stamForm = { ...d, err: x.message }; render(); }
  });
}

// ---------- the Employer: follows invoicing and answers objections ----------
function renderFakturering(body) {
  finLocal();
  const sel = state.fsel && fakturaer.find(f => f.id === state.fsel);
  if (sel) return renderFaktura(body, sel, "Fakturering");
  const aabneInd = fakturaer.flatMap(f => f.indsigelser.filter(i => !i.svar).map(i => ({ f, i })));
  const { list, html } = fakListeHtml(fakturaer);
  body.innerHTML = `<section class="card page-h">${ico("sheet", true)}<div style="flex:1;min-width:260px"><div class="obj">Fakturering</div><h1>Videre­fakturering til vejmyndighederne</h1>
      <div class="hint">Alt, du godkender, undtagen garantisager, faktureres månedsvis bagud til krydsets vejmyndighed. Økonomi sender fakturaerne og registrerer betalinger. Du kan følge med og svare på indsigelser. Fortryder du en afgørelse på en faktureret sag, dannes der straks en kreditnota.</div></div></section>
    ${aabneInd.length ? `<section class="card" style="margin-bottom:12px"><div class="card-h">${ico("decision")}<h2>Indsigelser, der venter på svar</h2><span class="meta">${aabneInd.length}</span></div><div class="tbl-wrap"><table><thead><tr><th>Faktura</th><th>Vejmyndighed</th><th>Sag</th><th>Indsigelse</th></tr></thead><tbody>
      ${aabneInd.map(({ f, i }) => `<tr class="clickrow" data-fak="${esc(f.id)}" tabindex="0"><td><button class="btn link" style="padding:0" data-fak="${esc(f.id)}">${esc(f.nr)}</button></td><td>${esc(f.myndighed)}</td><td>${esc(i.sagsnr)}</td><td>${esc(i.tekst)}</td></tr>`).join("")}</tbody></table></div></section>` : ""}
    ${finTiles(fakNoegletal(fakturaer, TODAY))}
    <div style="display:grid;gap:12px;margin-bottom:12px">${prMyndighedHtml()}${ventendeHtml()}</div>
    ${html}`;
  bindFakListe(body, list, () => render());
}

// ---------- road authority: own invoices and key figures ----------
function renderMynOkonomi(body) {
  finLocal();
  const egne = mineFakturaer();
  const sel = state.fsel && egne.find(f => f.id === state.fsel);
  if (sel) return renderFaktura(body, sel, "Økonomi");
  if (state.myn === HL_MYN) {
    body.innerHTML = `<section class="card page-h">${ico("sheet", true)}<div><div class="obj">Økonomi</div><h1>Fakturaer</h1></div></section>
      <div class="note">Hovedstadens Letbane betaler som bygherre og får ikke fakturaer her. Godkendte sager faktureres videre til krydsets egen vejmyndighed.</div>`;
    return;
  }
  const n = fakNoegletal(egne, TODAY), st = state.mfin ||= { fra: `${TODAY.slice(0, 4)}-01-01`, til: TODAY };
  const iPer = egne.filter(f => f.sendt && f.sendt.dato >= st.fra && f.sendt.dato <= st.til);
  const linjer = iPer.flatMap(f => f.linjer.map(l => ({ ...l, b: f.type === "kredit" ? -l.beloeb : l.beloeb })));
  const grp = key => Object.entries(linjer.reduce((m, l) => (m[key(l)] = (m[key(l)] || 0) + l.b, m), {})).filter(([, v]) => Math.abs(v) > 0.004).sort((a, b) => b[1] - a[1]);
  const kryds = grp(l => l.anlaeg), typer = grp(l => l.type), max = Math.max(1, ...kryds.map(x => x[1]), ...typer.map(x => x[1])), total = linjer.reduce((t, l) => t + l.b, 0);
  const krBars = rows => `<ul class="bars">${rows.map(([label, v]) => `<li><span class="bl">${label}</span><span class="bt"><i style="width:${Math.max(2, v / max * 100)}%"></i></span><span class="bn num">${kr(v)}</span></li>`).join("")}</ul>`;
  const forrige = addMonths(TODAY.slice(0, 8) + "01", -1), y = +TODAY.slice(0, 4);
  body.innerHTML = `<section class="card page-h">${ico("sheet", true)}<div style="flex:1;min-width:260px"><div class="obj">Økonomi</div><h1>Fakturaer til ${esc(state.myn)}</h1>
      <div class="hint">Signalservice, som Hovedstadens Letbane har godkendt på jeres kryds, faktureres månedsvis bagud. Betaling netto ${FAKTURA.betalingsfrist} dage. Garantisager betaler I ikke. Skadesager betaler I også, og I kan selv opkræve skadevolderen eller forsikringen bagefter. Er I uenige i en sag, kan I gøre indsigelse mod netop den sag på fakturaen.</div></div>
      <div class="act"><button class="btn" id="mo-xlsx" ${egne.length ? "" : "disabled"}>Hent alt som Excel</button></div></section>
    ${finTiles(n)}
    <div class="cols2" style="margin-bottom:12px">
      <section class="card"><div class="card-h">${ico("check")}<h2>Fakturaer pr. måned</h2><span class="meta">Seneste 12 måneder efter fakturadato, kr inkl. moms</span></div>${finChart(egne)}</section>
      <section class="card"><div class="card-h">${ico("pin")}<h2>Fordeling</h2><span class="meta">Kr ekskl. moms, efter fakturadato</span></div><div class="card-b">
        <div class="fgrid"><div class="field"><label for="mo-fra">Fra</label>${d24("mo-fra", st.fra)}</div><div class="field"><label for="mo-til">Til</label>${d24("mo-til", st.til)}</div></div>
        <div class="row" style="margin-bottom:12px"><button class="btn small primary" id="mo-vis">Vis</button><button class="btn small" data-mop="${y}-01-01|${TODAY}">I år</button><button class="btn small" data-mop="${y - 1}-01-01|${y - 1}-12-31">Sidste år</button><button class="btn small" data-mop="${forrige}|${TODAY}">Seneste 2 måneder</button></div>
        <div class="hint" style="margin-bottom:8px">${dk(st.fra)} – ${dk(st.til)} · ${iPer.length} ${iPer.length === 1 ? "faktura" : "fakturaer"} · <b>${kr(total)}</b></div>
        ${typer.length || kryds.length ? `<h3 class="sub-h">Pr. sagstype</h3>${krBars(typer)}<h3 class="sub-h">Pr. kryds</h3>${krBars(kryds.map(([k, v]) => [`<b>${esc(k)}</b> ${esc(ANL[k]?.navn || "")}`, v]))}` : `<div class="empty">${linjer.length ? "Alt faktureret i perioden er krediteret igen." : "Ingen fakturaer i perioden."}</div>`}
      </div></section></div>
    ${skadeHtml(egne)}
    <section class="card"><div class="card-h">${ico("sheet")}<h2>Fakturaer og kreditnotaer</h2><span class="meta">${egne.length}</span></div>${fakTable(egne.slice().sort(fakSort), { egen: true, tom: "I har ingen fakturaer endnu." })}</section>`;
  const per = (fra, til) => { if (!fra || !til || fra > til) return toast("Skriv en gyldig periode (dd.mm.åååå)."); st.fra = fra; st.til = til; render(); };
  document.getElementById("mo-vis").addEventListener("click", () => per(parseDk(document.getElementById("mo-fra").value), parseDk(document.getElementById("mo-til").value)));
  body.querySelectorAll("[data-mop]").forEach(b => b.addEventListener("click", () => per(...b.dataset.mop.split("|"))));
  body.querySelectorAll("[data-msag]").forEach(b => b.addEventListener("click", () => { state.mtab = "sager"; state.msel = b.dataset.msag; render(); window.scrollTo(0, 0); }));
  document.getElementById("mo-xlsx").addEventListener("click", e => fakExcelKnap(e.target, egne.slice().sort(fakSort), `Fakturaer til ${state.myn}`, `Fakturaer_${state.myn}_${TODAY}`));
  bindFak(body, () => render()); bindTips(body);
}
// Damage cases are paid by the road authority, which recovers the cost from the party at fault or its insurer
const betalesAf = c => c.type === "Garanti" ? "ITS Teknik (garanti)" : myndighed(c.anlaeg);
const skadeNote = c => `<b>Skadesag.</b> I betaler reparationen via fakturaen og kan selv opkræve skadevolderen eller forsikringen.${c.anmelder?.ref ? ` Anmelder: ${esc(c.anmelder.navn || c.anmelder.type)}, ref. ${esc(c.anmelder.ref)}.` : ""} Fotos og øvrig dokumentation ligger på sagen.`;
function skadeHtml(egne) {
  const l = egne.filter(f => f.type === "faktura" && f.sendt).flatMap(f => f.linjer.filter(x => x.type === "Skade" && linjeSum(egne, x.sag) > 0).map(x => ({ f, x, c: cases.find(c => c.id === x.sag) })));
  if (!l.length) return "";
  return `<section class="card" style="margin-bottom:12px"><div class="card-h">${ico("case")}<h2>Skadesager I kan opkræve videre</h2><span class="meta">${l.length} · ${kr(l.reduce((t, y) => t + y.x.beloeb, 0))} ekskl. moms</span></div>
    <div class="card-b hint" style="padding-bottom:0">I har betalt for reparationen. Brug sagen og anmelderens reference, når I opkræver skadevolderen eller forsikringen.</div>
    <div class="tbl-wrap"><table><thead><tr><th>Sag</th><th>Kryds</th><th>Skadedato</th><th>Anmelder og reference</th><th>Faktura</th><th class="r">Beløb ekskl. moms</th></tr></thead><tbody>
    ${l.map(({ f, x, c }) => `<tr><td>${c ? `<button class="btn link" style="padding:0" data-msag="${esc(c.id)}">${esc(x.sagsnr)}</button>` : esc(x.sagsnr)}</td><td><b>${esc(x.anlaeg)}</b> ${esc(ANL[x.anlaeg]?.navn || "")}</td><td class="num">${dk(x.dato)}</td>
      <td>${c ? `${esc(c.anmelder?.navn || c.anmelder?.type || "")}${c.anmelder?.ref ? `<br><small>${esc(c.anmelder.ref)}</small>` : ""}` : "–"}</td><td><button class="btn link" style="padding:0" data-fak="${esc(f.id)}">${esc(f.nr)}</button></td><td class="r num">${kr(x.beloeb)}</td></tr>`).join("")}</tbody></table></div></section>`;
}
// On the Employer's case page: where the case is invoiced, and what undoing the decision does
function fakInfo(c) {
  const fl = fakturaer.filter(f => f.linjer.some(l => l.sag === c.id));
  if (!fl.length) return isApproved(c) && c.type !== "Garanti" ? `<p class="hint" style="margin:0">Faktureres til ${esc(myndighed(c.anlaeg))} på kladden ${naesteKoersel()} (månedsvis bagud).</p>` : "";
  const sendtF = fl.filter(f => f.type === "faktura" && f.status !== "kladde"), net = linjeSum(fakturaer, c.id);
  return `<div class="hint" style="margin:0">Faktureret på ${fl.map(f => `<button class="btn link" style="padding:0" data-fakto="${esc(f.id)}">${esc(f.nr)}</button> (${esc(f.type === "kredit" ? "kreditnota, " : "")}${FAKTURA_STATUS[fakturaStatus(f, TODAY)].toLowerCase()})`).join(", ")}.</div>
    ${net > 0 ? `<div class="note warn-note" style="margin:0">${sendtF.length ? `Fortryder du afgørelsen, dannes der straks en kreditnota på ${kr(net)} ekskl. moms til ${esc(myndighed(c.anlaeg))}.` : "Sagen står på en kladde, der ikke er sendt. Fortryder du, tages den af kladden."}</div>` : ""}`;
}

// ---------- FAULT REPORTS ----------
// Road authorities and the Employer report faults in AAMS. ITS gets them in an inbox, opens them
// (which is recorded) and creates a case from them. Road authorities see only what they reported.
const nowLocal = nowStamp;
const klasseKort = f => { const x = fejlOpslag(f, "12:00"); return x ? x.klasser.map(k => klasseNavn(k).replace(/^Klasse \d · /, "")).join(" / ") : ""; };
const anmStatus = r => r.sag ? `<span class="pill gar-on">Sag ${esc(r.sagsnr || "")}</span>` : r.aabnet ? `<span class="pill">Åbnet ${dkStamp(r.aabnet.tid)}</span>` : `<span class="pill late">Ikke åbnet</span>`;
function myReports() {
  if (state.role !== "myn") return reports;
  return store.mode === "server" ? reports : reports.filter(r => r.anmelder.type === "Vejmyndighed" && r.anmelder.org === state.myn).map(publicReport);
}
function renderReports(body, role) {
  if (state.rview === "ny" && role === "kontrol") return renderReportForm(body, role);
  const q = state.rq.trim().toLowerCase();
  const list = myReports().filter(r => !q || [r.nr, r.anlaeg, ANL[r.anlaeg]?.navn, r.lokalitet, r.beskrivelse, r.anmelder.org, r.kontakt.navn, r.sagsnr].join(" ").toLowerCase().includes(q)).sort((x, y) => y.tid.localeCompare(x.tid));
  const sel = list.find(r => r.id === state.rsel);
  const cs = r => r.sag ? cases.find(c => c.id === r.sag) : null;
  const pub = role === "myn";
  const head = role === "lev" ? ["Fejlmelding", "Responsfrist", "Fejlmeldt", "Anmelder", "Kryds", "Lokalitet", "Beskrivelse", "Kategorisering", "Observeret", "Filer", "Åbnet af ITS", "ITS sagsnr.", "Start", "Slut"]
    : pub ? ["Fejlmelding", "Fejlmeldt", "Kryds", "Lokalitet", "Beskrivelse", "Kategorisering", "Observeret", "Filer"]
    : ["Fejlmelding", "Fejlmeldt", "Anmelder", "Kryds", "Beskrivelse", "Kategorisering", "Status", "Responsfrist"];
  const row = r => { const c = cs(r), a = `<b>${esc(r.anlaeg)}</b> ${esc(ANL[r.anlaeg]?.navn || "")}`, kat = `${esc(r.fejl?.id || "")} · ${esc(r.fejl?.situation || "")}<br><small class="hint">${esc(r.fejl?.omraade || "")} · ${esc(klasseKort(r.fejl))}</small>`;
    const cells = role === "lev" ? [esc(r.nr), urHtml(r), dkStamp(r.tid), `${esc(r.anmelder.org)}<br><small class="hint">${esc(r.kontakt.navn)}</small>`, a, esc(r.lokalitet), esc(r.beskrivelse), kat, dkStamp(r.observeret), r.filer.length || "–",
        r.aabnet ? dkStamp(r.aabnet.tid) : `<span class="pill late">Ny</span>`, c ? esc(c.sagsnr) : "–", c?.start ? dkStamp(c.start) : "–", c?.slut ? dkStamp(c.slut) : "–"]
      : pub ? [esc(r.nr), dkStamp(r.tid), a, esc(r.lokalitet), esc(r.beskrivelse), kat, dkStamp(r.observeret), r.filer.length || "–"]
      : [esc(r.nr), dkStamp(r.tid), `${esc(r.anmelder.org)}<br><small class="hint">${esc(r.kontakt.navn)}</small>`, a, esc(r.beskrivelse), kat, anmStatus(r), urHtml(r)];
    return `<tr class="anl-row${r.id === state.rsel ? " sel" : ""}${role === "lev" && !r.aabnet ? " unread" : ""}" data-rpick="${esc(r.id)}" tabindex="0">${cells.map(x => `<td>${x}</td>`).join("")}</tr>`; };
  const title = role === "lev" ? "Modtagne fejlmeldinger" : pub ? "Sendte fejlmeldinger" : "Fejlmeldinger";
  const hint = role === "lev" ? "Fejlmeldinger fra vejmyndigheder og Hovedstadens Letbane. Når du åbner en fejlmelding, registreres det. Opret sagen herfra, så overføres oplysningerne."
    : pub ? "De fejl, du har meldt. Du kan se sagen, når den er afsluttet og godkendt." : "Fejlmeldinger fra vejmyndighederne og jer selv, og hvordan ITS har reageret.";
  const detail = sel ? `<section class="card" style="margin-bottom:12px"><div class="card-h">${ico("form")}<h2>${esc(sel.nr)} · ${esc(sel.anlaeg)} ${esc(ANL[sel.anlaeg]?.navn || "")}</h2>${pub ? "" : `<span class="meta">${anmStatus(sel)}</span>`}</div><div class="card-b">
      <dl class="fields">
        <div><dt>Fejlmeldt</dt><dd>${dkStamp(sel.tid)}</dd></div><div><dt>Fejlen observeret</dt><dd>${dkStamp(sel.observeret)}</dd></div>
        ${pub ? "" : (u => u && !u.aftale ? `<div><dt>Responsfrist</dt><dd>${dkStamp(u.frist)} <small class="hint">(${esc(klasseNavn(u.klasse))})</small></dd></div><div><dt>Status</dt><dd>${urHtml(sel)}</dd></div>` : "")(urFor(sel))}
        <div><dt>Anmelder</dt><dd>${esc(sel.anmelder.org)}, ${esc(sel.kontakt.navn)}${sel.kontakt.tlf ? `, tlf. ${esc(sel.kontakt.tlf)}` : ""}</dd></div><div><dt>Lokalitet</dt><dd>${esc(sel.lokalitet) || "–"}</dd></div>
        <div class="wide"><dt>Fejltype (Appendix A)</dt><dd>${esc(sel.fejl?.omraade || "")} · ${esc(sel.fejl?.id || "")} ${esc(sel.fejl?.situation || "")} <small class="hint">(${esc(klasseKort(sel.fejl))})</small></dd></div>
        <div class="wide"><dt>Beskrivelse</dt><dd>${esc(sel.beskrivelse)}</dd></div>
        <div class="wide"><dt>Filer</dt><dd>${filesHtml(sel.filer) || "–"}</dd></div>
        ${pub ? "" : `<div><dt>Åbnet af ITS</dt><dd>${sel.aabnet ? `${dkStamp(sel.aabnet.tid)} (${esc(sel.aabnet.af)})` : "Ikke endnu"}</dd></div><div><dt>Sag</dt><dd>${cs(sel) ? `${esc(cs(sel).sagsnr)} · ${STATUS[cs(sel).status]}` : "Ingen endnu"}</dd></div>`}
      </dl>
      ${role === "lev" ? `<div class="row" style="margin-top:12px">${sel.sag ? `<button class="btn" id="r-case">Gå til sagen ${esc(sel.sagsnr || "")}</button>` : `<button class="btn primary" id="r-new">Opret skade- eller servicesag</button>`}</div>`
        : role === "kontrol" && sel.sag ? `<div class="row" style="margin-top:12px"><button class="btn" data-goto="${esc(sel.sag)}">Gå til sagen ${esc(sel.sagsnr || "")}</button></div>` : ""}
    </div></section>` : "";
  body.innerHTML = `
    <section class="card page-h">${ico("form", true)}<div><div class="obj">Fejlmeldinger</div><h1>${title}</h1><div class="hint">${hint}</div></div>
      <div class="act"><input type="search" id="r-q" placeholder="Søg fejlmelding, kryds eller tekst" value="${esc(state.rq)}" aria-label="Søg i fejlmeldinger" style="width:260px">${role === "kontrol" ? `<button class="btn primary" id="r-ny">Meld en fejl</button>` : ""}</div></section>
    ${detail}
    <section class="card"><div class="tbl-wrap"><table class="rtbl"><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead>
      <tbody>${list.map(row).join("") || `<tr><td colspan="${head.length}" class="empty">Ingen fejlmeldinger.</td></tr>`}</tbody></table></div></section>`;
  const qi = document.getElementById("r-q");
  qi.addEventListener("input", () => { state.rq = qi.value; renderReports(body, role); const n = document.getElementById("r-q"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
  document.getElementById("r-ny")?.addEventListener("click", () => { state.rview = "ny"; render(); });
  body.querySelectorAll("[data-rpick]").forEach(tr => {
    const pick = async () => {
      state.rsel = tr.dataset.rpick;
      const r = reports.find(x => x.id === state.rsel);
      if (role === "lev" && r && !r.aabnet) try { await store.openReport(r); } catch (e) { toast(e.message); }
      render(); window.scrollTo(0, 0);
    };
    tr.addEventListener("click", pick);
    tr.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
  });
  document.getElementById("r-new")?.addEventListener("click", () => { draft = draftFromReport(reports.find(r => r.id === state.rsel)); state.tried = false; state.pinfo = {}; state.vtab = "ny"; render(); window.scrollTo(0, 0); });
  document.getElementById("r-case")?.addEventListener("click", () => { const c = cases.find(x => x.id === sel.sag); if (c) { reveal(c, state.lf, "vsel"); state.vtab = "mine"; render(); window.scrollTo(0, 0); } });
  bindJumps(body);
}
// Form for a new fault report. Road authorities can only pick their own junctions.
function renderReportForm(body, role) {
  const d = state.rdraft ||= { anlaeg: "", lokalitet: "", fejl: null, observeret: nowLocal(), beskrivelse: "", kontakt: { navn: store.user?.name || "", tlf: "" }, filer: [], err: "" };
  const egne = role === "myn" ? ANLAEG.filter(a => egenMyndighed(a.kode, state.myn)) : ANLAEG;
  const org = role === "myn" ? state.myn : HL;
  const sit = d.fejl?.omraade ? FEJLKATALOG.filter(f => f.omraade === d.fejl.omraade && !f.kunTilsyn) : [];
  const rt = d.fejl?.id ? FEJL[d.fejl.id] : null;
  body.innerHTML = `
    <section class="card page-h">${ico("form", true)}<div><div class="obj">Fejlmelding</div><h1>Meld en fejl til ITS Teknik</h1><div class="hint">Fejlmeldingen får tidspunktet, når du sender den. Responstiden efter Appendix A regnes fra det tidspunkt.</div></div></section>
    <form class="form card" id="rform" novalidate style="padding:16px;max-width:880px">
      <div class="fgrid">
        <div class="field"><span class="lbl">Anmelder</span><b class="fval">${esc(org)}</b></div>
        <div class="field"><label for="r-anl">Kryds <span class="req">*</span></label><select id="r-anl"><option value="">Vælg kryds…</option>${[...new Set(egne.map(a => a.kommune))].map(k => `<optgroup label="${esc(k)}">${egne.filter(a => a.kommune === k).map(a => `<option value="${esc(a.kode)}" ${a.kode === d.anlaeg ? "selected" : ""}>${esc(a.kode)} – ${esc(a.navn)}</option>`).join("")}</optgroup>`).join("")}</select></div>
        <div class="field"><label for="r-lok">Lokalitet i krydset</label><input type="text" id="r-lok" value="${esc(d.lokalitet)}" placeholder="Fx fodgængerovergangen, nordlig side"><span class="hint">${d.anlaeg ? esc(ANL[d.anlaeg].navn) : ""}</span></div>
        <div class="field"><label for="r-omr">Anlægsdel <span class="req">*</span></label><select id="r-omr"><option value="">Vælg…</option>${OMRAADER.map(o => `<option ${o === d.fejl?.omraade ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></div>
        <div class="field wide"><label for="r-sit">Fejltype <span class="req">*</span></label><select id="r-sit" ${d.fejl?.omraade ? "" : "disabled"}><option value="">${d.fejl?.omraade ? "Vælg…" : "Vælg anlægsdel først"}</option>${sit.map(f => `<option value="${f.id}" ${f.id === d.fejl?.id ? "selected" : ""}>${f.id} · ${esc(f.situation)}</option>`).join("")}</select></div>
        <div class="field wide"><span class="hint">${rt ? `<b>${rt.klasser.map(klasseNavn).join(" eller ")}.</b> Fejltypen følger Appendix A. ITS kan rette den, hvis fejlen viser sig at være en anden.` : "Fejltypen følger Appendix A og bestemmer responstiden."}</span></div>
        <div class="field"><label for="r-obs-d">Fejlen observeret <span class="req">*</span></label>${dt24("r-obs", d.observeret)}</div>
        <div class="field"><label for="r-navn">Dit navn og evt. afdeling <span class="req">*</span></label><input type="text" id="r-navn" value="${esc(d.kontakt.navn)}"></div>
        <div class="field"><label for="r-tlf">Telefon</label><input type="tel" id="r-tlf" value="${esc(d.kontakt.tlf)}"></div>
        <div class="field wide"><label for="r-bes">Beskrivelse af fejlen <span class="req">*</span></label><textarea id="r-bes" rows="3">${esc(d.beskrivelse)}</textarea></div>
        <div class="field wide"><label for="r-filer">Fotos eller andre filer</label><label class="filebtn"><input type="file" id="r-filer" multiple><span>Vælg filer</span></label>${filesHtml(d.filer)}</div>
      </div>
      <div class="err" id="r-err" ${d.err ? "" : "hidden"} style="margin-top:10px">${esc(d.err)}</div>
      <div class="row" style="margin-top:12px"><button type="submit" class="btn primary">Send fejlmelding</button>${role === "kontrol" ? `<button type="button" class="btn" id="r-cancel">Annullér</button>` : ""}</div>
    </form>`;
  const keep = () => { d.lokalitet = document.getElementById("r-lok").value; d.observeret = dtValue("r-obs"); d.kontakt.navn = document.getElementById("r-navn").value; d.kontakt.tlf = document.getElementById("r-tlf").value; d.beskrivelse = document.getElementById("r-bes").value; };
  document.getElementById("r-anl").addEventListener("change", e => { keep(); d.anlaeg = e.target.value; renderReportForm(body, role); });
  document.getElementById("r-omr").addEventListener("change", e => { keep(); d.fejl = e.target.value ? { omraade: e.target.value, id: "" } : null; renderReportForm(body, role); });
  document.getElementById("r-sit").addEventListener("change", e => { keep(); d.fejl = { omraade: d.fejl.omraade, id: e.target.value, situation: FEJL[e.target.value]?.situation || "" }; renderReportForm(body, role); });
  document.getElementById("r-filer").addEventListener("change", e => { keep(); d.filer.push(...[...e.target.files].map(f => ({ id: null, name: f.name, blob: f }))); renderReportForm(body, role); });
  document.getElementById("r-cancel")?.addEventListener("click", () => { state.rdraft = null; state.rview = "liste"; render(); });
  document.getElementById("rform").addEventListener("submit", async e => {
    e.preventDefault(); keep();
    const err = reportProblem(d, { role, myndighed: state.myn });
    if (err) { d.err = err; return renderReportForm(body, role); }
    try {
      const r = await store.createReport(d);
      state.rdraft = null; state.rview = "liste"; state.rsel = r.id;
      if (role === "myn") state.mtab = "sendte";
      toast(`Fejlmelding ${r.nr} er sendt til ITS Teknik`); render();
    } catch (x) { d.err = x.message; renderReportForm(body, role); }
  });
}

// ---------- ROAD AUTHORITY VIEW ----------
// Road authorities see only finished, approved cases on their own installations, and only a cleaned
// copy: approved posts at approved quantities, no comments, no history and no rejected posts.
// In a real system this filtering must happen on the server, so nothing else ever leaves it.
const mynHead = () => `<section class="card page-h">${ico("pin", true)}<div><div class="obj">Logget ind som</div>
      ${store.mode === "server" ? `<b style="font-size:16px">${esc(state.myn)}</b>` : `<select id="myn" aria-label="Vejmyndighed" style="font-weight:700;font-size:16px;width:auto">${MYNDIGHEDER.map(m => `<option ${m === state.myn ? "selected" : ""}>${esc(m)}</option>`).join("")}</select>`}</div>
      <div class="hint" style="flex:1;min-width:240px">Du kan melde fejl på ${state.myn === HL_MYN ? "alle kryds langs letbanen" : `anlæg under ${esc(state.myn)}`} og se færdigbehandlede sager med de beløb, der er godkendt til betaling.${store.mode === "server" ? "" : " I prototypen vælger du myndighed her. I den rigtige løsning har hver myndighed sit eget login."}</div></section>`;
function renderMyn() {
  const visible = cases.filter(c => isApproved(c) && egenMyndighed(c.anlaeg, state.myn)).map(publicCase);
  const mtab = state.mtab || "sager";
  setNav([["sager", "Afsluttede sager", visible.length], ["ny", "Meld en fejl"], ["sendte", "Sendte fejlmeldinger", myReports().length], ["okonomi", "Økonomi"]], mtab, "mtab", k => { state.mtab = k; state.fsel = null; state.fform = null; state.fins = null; render(); });
  if (mtab !== "sager") {
    app.innerHTML = `${mynHead()}<div id="mbody"></div>`;
    document.getElementById("myn")?.addEventListener("change", e => { state.myn = e.target.value; state.fsel = null; state.msel = null; state.rsel = null; state.rdraft = null; state.mf = newFilter(["godkendt"]); render(); });
    const mb = document.getElementById("mbody");
    return mtab === "ny" ? renderReportForm(mb, "myn") : mtab === "okonomi" ? renderMynOkonomi(mb) : renderReports(mb, "myn");
  }
  const pane = listPane(visible.map(c => ({ c, checks: [] })), state.mf, { presets: [["alle", "Afsluttede sager", ["godkendt"]]], order: ["godkendt"], labels: { godkendt: "Afsluttet" }, showDev: false, selKey: "msel", defaults: ["godkendt"], obj: state.myn });
  const sel = pane.sel?.c;
  app.innerHTML = `${mynHead()}
    <div class="console">${pane.html}
      <div id="mdetail">${sel ? `<div class="record">
        <section class="card full">${recHeader(sel, { godkendt: "Afsluttet" })}</section>
        <div class="rec-main"><section class="card">${recTabs(sel, null)}</section></div>
        <aside class="rec-side"><section class="card"><div class="card-h">${ico("decision")}<h2>Betaling</h2></div><div class="card-b">
          <dl class="fields" style="grid-template-columns:minmax(0,1fr)">
            <div><dt>Godkendt til betaling ekskl. moms</dt><dd class="num" style="font-size:18px;font-weight:700;color:var(--success)">${kr(total(sel))}</dd></div>
            <div><dt>Betales af</dt><dd>${esc(betalesAf(sel))}</dd></div>
            <div><dt>Afsluttet</dt><dd>${sel.afgjort ? dk(sel.afgjort.slice(0, 10)) : "–"}</dd></div>
            ${(f => f ? `<div><dt>Faktureret på</dt><dd><button class="btn link" style="padding:0" data-mfak="${esc(f.id)}">${esc(f.nr)}</button> · ${FAKTURA_STATUS[fakturaStatus(f, TODAY)]}</dd></div>` : "")(mineFakturaer().find(f => f.type === "faktura" && f.linjer.some(l => l.sag === sel.id)))}
          </dl>${sel.type === "Skade" ? `<div class="note" style="margin:10px 0 0">${skadeNote(sel)}</div>` : ""}</div></section></aside>
      </div>` : `<div class="card empty">${esc(state.myn)} har ingen afsluttede sager endnu.</div>`}</div></div>`;
  document.getElementById("myn")?.addEventListener("change", e => { state.myn = e.target.value; state.fsel = null; state.msel = null; state.rsel = null; state.rdraft = null; state.mf = newFilter(["godkendt"]); render(); });
  pane.bind(app, () => render(), "mdetail");
  bindRtabs(app);
  app.querySelectorAll("[data-mfak]").forEach(b => b.addEventListener("click", () => { state.mtab = "okonomi"; state.fsel = b.dataset.mfak; render(); window.scrollTo(0, 0); }));
}

// ---------- SERVER: LOGIN AND AUDIT LOG ----------
function renderLogin() {
  document.getElementById("appnav").innerHTML = "";
  const step = state.login || { step: "pw" };
  app.innerHTML = `<section class="card" style="max-width:420px;margin:40px auto">
    <div class="card-h">${ico("check")}<h2>${step.step === "pw" ? "Log ind" : "Indtast kode fra SMS"}</h2></div>
    <form class="card-b decide" id="login" novalidate>
      ${step.step === "pw" ? `
        <div class="field"><label for="l-user">Brugernavn</label><input type="text" id="l-user" autocomplete="username" required></div>
        <div class="field"><label for="l-pass">Adgangskode</label><input type="password" id="l-pass" autocomplete="current-password" required></div>` : `
        <p class="hint" style="margin:0">Vi har sendt en kode med 6 cifre til ${esc(step.hint)}. Koden gælder i 5 minutter.</p>
        <div class="field"><label for="l-code">Kode</label><input type="text" id="l-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></div>`}
      <div class="err" id="l-err" ${step.err ? "" : "hidden"}>${esc(step.err || "")}</div>
      <button class="btn primary" type="submit">${step.step === "pw" ? "Fortsæt" : "Log ind"}</button>
      ${step.step === "code" ? `<button class="btn link" type="button" id="l-back">Start forfra</button>` : ""}
    </form></section>`;
  document.getElementById(step.step === "pw" ? "l-user" : "l-code").focus();
  document.getElementById("l-back")?.addEventListener("click", () => { state.login = null; render(); });
  document.getElementById("login").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      if (step.step === "pw") {
        const j = await api("POST", "api/login", { username: document.getElementById("l-user").value, password: document.getElementById("l-pass").value });
        state.login = { step: "code", hint: j.hint };
      } else {
        const j = await api("POST", "api/login/verify", { code: document.getElementById("l-code").value });
        store.user = j.user; state.login = null; await store.load(); state.tab = "overblik";
      }
    } catch (err) { state.login = { ...step, err: err.message }; }
    render();
  });
}
async function renderAudit(body) {
  body.innerHTML = `<section class="card page-h">${ico("form", true)}<div><div class="obj">Revisionslog</div><h1>Hvem gjorde hvad og hvornår</h1><div class="hint">Loggen kan ikke ændres eller slettes fra programmet.</div></div></section><section class="card"><div class="empty">Henter …</div></section>`;
  try {
    const { entries } = await api("GET", "api/audit");
    body.lastElementChild.innerHTML = `<div class="tbl-wrap"><table><thead><tr><th>Tidspunkt</th><th>Bruger</th><th>Handling</th><th>Sag</th><th>Detaljer</th></tr></thead>
      <tbody>${entries.map(e => `<tr><td class="num">${esc(new Date(e.ts).toLocaleString("da-DK", { dateStyle: "short", timeStyle: "short" }))}</td><td>${esc(e.user || "–")}</td><td>${esc(e.action)}</td><td>${esc(e.sagsnr || "")}</td><td>${esc(e.detail || "")}</td></tr>`).join("") || `<tr><td colspan="5" class="empty">Ingen hændelser endnu.</td></tr>`}</tbody></table></div>`;
  } catch (e) { body.lastElementChild.innerHTML = `<div class="empty err">${esc(e.message)}</div>`; }
}

// ---------- CHANGES FROM OTHERS ----------
// On the server other people change cases too. The page checks now and then and offers to refresh,
// without replacing what is on screen while someone is typing.
function hideStale() { document.getElementById("stale")?.remove(); }
function showStale() {
  if (document.getElementById("stale")) return;
  const el = document.createElement("div"); el.id = "stale"; el.className = "stale"; el.setAttribute("role", "status");
  el.innerHTML = `<span>Der er nye ændringer fra andre.</span><button type="button">Opdater</button>`;
  el.querySelector("button").addEventListener("click", async () => { try { await store.load(); } catch (e) { toast(e.message); } render(); });
  document.body.appendChild(el);
}
setInterval(async () => {
  if (store.mode !== "server" || !store.user || document.hidden) return;
  try {
    const r = await fetch("api/cases", { credentials: "same-origin" });
    if (r.status === 401) { store.user = null; hideStale(); return render(); }
    if (!r.ok) return;
    const j = await r.json();
    if (JSON.stringify([j.cases, j.reports]) !== store.snap) showStale();
  } catch (e) { /* offline: try again next time */ }
}, 45000);
window.addEventListener("unhandledrejection", e => { if (e.reason instanceof ApiError) toast(e.reason.message); });

// ---------- START ----------
const foot = document.createElement("div");
foot.className = "wrap foot";
foot.style.paddingBlock = "0 32px";
document.body.insertBefore(foot, document.getElementById("toast"));
document.getElementById("logout").addEventListener("click", async () => { try { await api("POST", "api/logout", {}); } catch (e) {} store.user = null; cases = []; tilsyn = []; fakturaer = []; stamdata = {}; ventende = []; state.fsel = null; render(); });
(async () => {
  await store.init();
  if (store.mode === "server") {
    foot.innerHTML = `<span>Data, filer og login ligger på serveren. Alle ændringer skrives i revisionsloggen.</span>`;
    try { await store.load(); } catch (e) { toast(e.message); }
    render();
    return;
  }
  // stored data that cannot be read (e.g. from an older version) is replaced by the example data
  try { cases = readKey(KEY, fresh).map(initCase); reports = readKey(KEY_R, freshReports); tilsyn = readKey(KEY_T, freshTilsyn); if (!Array.isArray(reports) || !Array.isArray(tilsyn)) throw new Error("reports"); reports = reports.map(initReport);
    fakturaer = readKey(KEY_F, () => seedFakturaer(cases)); stamdata = readKey(KEY_S, () => seedStamdata(fakturaer)); if (!Array.isArray(fakturaer)) throw new Error("fakturaer"); render(); }
  catch (e) { cases = fresh().map(initCase); reports = freshReports().map(initReport); tilsyn = freshTilsyn(); fakturaer = seedFakturaer(cases); stamdata = seedStamdata(fakturaer); save(); render(); toast("De gemte data kunne ikke læses. Eksempeldata er indlæst igen."); }
  foot.innerHTML = `<span>Prototype med eksempeldata. Anlæggene er jeres signalkryds fra Kryds-træneren, mens sager, teknikere og priser er opdigtede. Data gemmes kun i denne browser.</span><button class="btn small" id="reset">Nulstil eksempeldata</button>`;
  document.getElementById("reset").addEventListener("click", () => { cases = fresh().map(initCase); reports = freshReports().map(initReport); tilsyn = freshTilsyn(); fakturaer = seedFakturaer(cases); stamdata = seedStamdata(fakturaer); state.fsel = null; state.tv = { view: "liste" }; draft = null; state.dec = {}; state.rdraft = null; state.rsel = null; save(); state.selected = "c1"; state.vsel = "c4"; Object.assign(state, newFilter(["afventer", "retur", "igang"])); state.lf = newFilter(["retur", "igang", "afventer"]); render(); toast("Eksempeldata nulstillet"); });
})();
