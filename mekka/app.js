import { qibla, afstandKm, misvisning, retningFraVinkler, vinkel, norm360, verdenshjoerne } from './retning.js';

const $ = id => document.getElementById(id);
const krop = document.body;
const RAMT_IND = 5, RAMT_UD = 8; // grader; forskellen gør, at skærmen ikke blinker på grænsen

let sted = null;       // { lat, lon, navn, kilde: 'gps' | 'valgt' | 'gemt' }
let maal = 0;          // retning til Mekka fra geografisk nord
let misv = 0;          // magnetisk misvisning på stedet
let raa = null;        // seneste kompasretning, rettet til geografisk nord
let vist = null;       // den udjævnede retning, der tegnes
let kompas = 'venter'; // venter | virker | mangler | afvist
let upraecis = false, lodret = false, ramt = false, side = 1, startet = false;
let byer = null;

const gem = (k, v) => { try { localStorage.setItem('mekka.' + k, JSON.stringify(v)); } catch { /* privat visning */ } };
const hent = k => { try { return JSON.parse(localStorage.getItem('mekka.' + k)); } catch { return null; } };
const skriv = (el, t) => { if (el.textContent !== t) el.textContent = t; };

/* ---------- Skiven ---------- */
$('streger').innerHTML = Array.from({ length: 72 }, (_, i) =>
  (i + 1) % 18 > 2 ? `<path class="${i % 9 ? '' : 'stor'}" d="M0-132V${i % 9 ? -124 : -117}" transform="rotate(${i * 5})"/>` : '').join('');
$('bogstaver').innerHTML = ['N', 'Ø', 'S', 'V'].map((b, i) =>
  `<g transform="rotate(${i * 90}) translate(0 -116)"><text class="${i ? '' : 'n'}">${b}</text></g>`).join('');
const bogstaver = [...document.querySelectorAll('#bogstaver text')];

function tegnSkive(retning, mekka) {
  $('rose').setAttribute('transform', `rotate(${-retning})`);
  bogstaver.forEach((t, i) => t.setAttribute('transform', `rotate(${retning - i * 90})`));
  $('mekka').setAttribute('transform', `rotate(${mekka})`);
  $('kaaba').setAttribute('transform', `rotate(${-mekka})`); // Kaabaen står altid op
}

/* ---------- Hovedløkken ---------- */
let forrige = 0;
function tegn(nu) {
  const dt = Math.min(200, nu - forrige); forrige = nu;
  if (startet && sted && kompas === 'virker' && raa !== null) {
    vist = vist === null ? raa : norm360(vist + vinkel(raa - vist) * (1 - Math.exp(-dt / 110)));
    const d = vinkel(maal - vist), a = Math.abs(d);
    tegnSkive(vist, d);
    // Nær 180° skifter "venstre" og "højre" hele tiden, så behold den side, der blev vist først
    if (a < 165) side = d < 0 ? -1 : 1;
    const nytRamt = a <= (ramt ? RAMT_UD : RAMT_IND);
    if (nytRamt && !ramt) navigator.vibrate?.(180);
    ramt = nytRamt;
    krop.classList.toggle('ramt', ramt);
    document.querySelector('meta[name=theme-color]').content = ramt ? '#0c4a2b' : '#e6efe0';
    krop.dataset.trin = 'live';
    const vej = side < 0 ? 'venstre' : 'højre';
    skriv($('besked'), ramt ? 'Her er Mekka' : a < 25 ? `Lidt til ${vej}` : a > 150 ? 'Vend dig om' : `Drej til ${vej}`);
    skriv($('under'), lodret ? 'Hold telefonen fladt i hånden' : ramt ? 'Du vender mod Kaabaen' : 'Drej dig, til Kaabaen er øverst');
    $('pil').setAttribute('transform', `translate(0 -14) scale(${-side} 1)`);
    $('grader').setAttribute('y', 42);
    skriv($('grader'), Math.round(a) + '°');
    skriv($('hjaelp'), upraecis ? 'Kompasset er usikkert. Bevæg telefonen i et stort 8-tal i luften.' : '');
  }
  requestAnimationFrame(tegn);
}

/** Alt, der ikke ændrer sig, når telefonen drejes. */
function visTilstand() {
  $('start').hidden = startet;
  $('skift').hidden = !(startet && sted && sted.kilde !== 'gps');
  if (!startet) return;
  if (sted) {
    const km = Math.round(sted.km).toLocaleString('da-DK');
    skriv($('sted'), (sted.kilde === 'gemt' ? 'Sidst set ved ' : '') + (sted.navn ? `${sted.navn} · ` : '') + `${km}\u00a0km til\u00a0Mekka`);
  } else skriv($('sted'), '');
  if (sted && (kompas === 'mangler' || kompas === 'afvist')) {
    krop.dataset.trin = 'fast';
    krop.classList.remove('ramt'); ramt = false;
    tegnSkive(0, maal);
    skriv($('besked'), `Mekka er mod ${verdenshjoerne(maal)}`);
    skriv($('under'), `${Math.round(maal)}° fra nord`);
    $('grader').setAttribute('y', 11);
    skriv($('grader'), Math.round(maal) + '°');
    skriv($('hjaelp'), kompas === 'afvist'
      ? 'Kompasset er slået fra. Luk siden helt, åbn den igen, og tryk »Tillad«.'
      : 'Her er intet kompas. Åbn siden på en mobiltelefon.');
  } else if (!sted || kompas === 'venter') {
    krop.dataset.trin = 'vent';
    skriv($('besked'), 'Et øjeblik …');
    skriv($('under'), sted ? 'Finder nord' : 'Finder dit sted');
    skriv($('hjaelp'), '');
  }
}

/* ---------- Sted ---------- */
async function hentByer() {
  return byer ??= await fetch('byer.json').then(r => r.json()).catch(() => null) ?? [];
}

function saetSted(lat, lon, navn, kilde) {
  sted = { lat, lon, navn, kilde, km: afstandKm(lat, lon) };
  maal = qibla(lat, lon);
  misv = misvisning(lat, lon);
  visTilstand();
}

async function navngiv(lat, lon) {
  let bedst = null, km = 40;
  for (const b of await hentByer()) {
    if (Math.abs(b[2] - lat) > 0.4) continue;
    const d = afstandKm(lat, lon, b[2], b[3]);
    if (d < km) { km = d; bedst = b; }
  }
  return bedst ? bedst[0] : '';
}

let soeger = false;
function findSted(noejagtig = false) {
  if (soeger) return;
  if (!navigator.geolocation) return stedFejl();
  soeger = true;
  navigator.geolocation.getCurrentPosition(async p => {
    soeger = false;
    const { latitude: lat, longitude: lon } = p.coords;
    if ($('byvalg').open) $('byvalg').close();
    saetSted(lat, lon, sted?.kilde === 'gps' ? sted.navn : '', 'gps');
    // Tæt på Mekka flytter få hundrede meter retningen meget
    if (sted.km < 50 && !noejagtig) findSted(true);
    const navn = await navngiv(lat, lon);
    gem('sted', { lat, lon, navn });
    if (sted.lat === lat && sted.lon === lon) saetSted(lat, lon, navn, 'gps');
  }, () => { soeger = false; stedFejl(); },
  { enableHighAccuracy: noejagtig, timeout: 15000, maximumAge: noejagtig ? 0 : 300000 });
}

function stedFejl() {
  if (sted) return; // vi har et sted at vise ud fra
  aabnByvalg();
}

/* ---------- Vælg by (kun når telefonen ikke kan finde stedet) ---------- */
const land = (() => { try { const n = new Intl.DisplayNames('da', { type: 'region' }); return k => n.of(k); } catch { return k => k; } })();
const enkel = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/å|aa/g, 'a');

async function visByer() {
  const q = enkel($('soeg').value.trim()), alle = await hentByer();
  const fund = q
    ? alle.filter(b => enkel(b[0]).startsWith(q) || (b[4] && enkel(b[4]).startsWith(q))).slice(0, 30)
    : alle.filter(b => b[1] === 'DK').slice(0, 12);
  $('byer').replaceChildren(...fund.map(b => {
    const li = document.createElement('li'), k = document.createElement('button'), s = document.createElement('small');
    k.type = 'button';
    s.textContent = land(b[1]);
    k.append(b[0], s);
    k.onclick = () => { gem('sted', { lat: b[2], lon: b[3], navn: b[0], valgt: true }); $('byvalg').close(); saetSted(b[2], b[3], b[0], 'valgt'); };
    li.append(k);
    return li;
  }));
  if (!fund.length) {
    const li = document.createElement('li');
    li.className = 'tom';
    li.textContent = alle.length ? 'Byen findes ikke på listen. Prøv en større by i nærheden.' : 'Bylisten kunne ikke hentes. Tjek internettet, og prøv igen.';
    $('byer').append(li);
  }
}
function aabnByvalg() {
  $('soeg').value = '';
  visByer();
  if (!$('byvalg').open) $('byvalg').showModal();
}
$('soeg').oninput = visByer;
$('skift').onclick = aabnByvalg;
$('proevigen').onclick = () => { $('byvalg').close(); findSted(); visTilstand(); };
$('byvalg').oncancel = e => { if (!sted) e.preventDefault(); };

/* ---------- Kompas ---------- */
const skaermVinkel = () => screen.orientation?.angle ?? window.orientation ?? 0;

function vedDrejning(e) {
  let magnetisk;
  if (typeof e.webkitCompassHeading === 'number') { // iPhone
    if (e.webkitCompassAccuracy < 0) { upraecis = true; return; }
    magnetisk = e.webkitCompassHeading + skaermVinkel();
    upraecis = e.webkitCompassAccuracy > 30;
  } else if (e.absolute && e.alpha !== null) { // Android
    magnetisk = retningFraVinkler(e.alpha, e.beta, e.gamma, skaermVinkel());
  } else return;
  const haeldning = Math.max(Math.abs(e.beta ?? 0), Math.abs(e.gamma ?? 0));
  lodret = haeldning > (lodret ? 60 : 70);
  raa = norm360(magnetisk + misv); // både iPhone og Android måler fra magnetisk nord
  if (kompas !== 'virker') { kompas = 'virker'; vist = null; visTilstand(); }
}

let lytter = false;
function startKompas() {
  if (!lytter) {
    lytter = true;
    addEventListener('deviceorientationabsolute', vedDrejning);
    addEventListener('deviceorientation', vedDrejning);
  }
  setTimeout(() => { if (kompas === 'venter') { kompas = 'mangler'; visTilstand(); } }, 4000);
}

/** iPhone (og nyere Chrome) kræver, at kompasset godkendes med et tryk. Giver 'granted', 'denied' eller 'tryk'. */
async function spoergKompas() {
  const D = window.DeviceOrientationEvent;
  if (typeof D?.requestPermission !== 'function') return 'granted';
  try { return await D.requestPermission(true); } catch { return 'tryk'; }
}

/* ---------- Start ---------- */

async function holdTaendt() { try { await navigator.wakeLock?.request('screen'); } catch { /* ikke understøttet */ } }

async function start(medTryk) {
  // Kompasset først: iPhone godtager kun spørgsmålet lige efter trykket
  const svar = await spoergKompas();
  if (svar === 'tryk' && !medTryk) return; // vis startknappen
  startet = true;
  gem('brugt', true);
  if (svar !== 'granted') kompas = 'afvist';
  startKompas(); // lyt også efter et nej: kommer der målinger alligevel, bruges de
  const g = hent('sted');
  if (g) saetSted(g.lat, g.lon, g.navn, g.valgt ? 'valgt' : 'gemt');
  visTilstand();
  findSted();
  holdTaendt();
}
$('start').onclick = () => start(true);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !startet) return;
  holdTaendt();
  vist = null;
  if (!$('byvalg').open) findSted(); // man kan være rejst siden sidst
});

const brugtFoer = hent('brugt');
if (!brugtFoer) skriv($('hjaelp'), 'Telefonen spørger om lov. Tryk »Tillad« hver gang.');
tegnSkive(24, 24);
requestAnimationFrame(tegn);
if (brugtFoer) start(false);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
