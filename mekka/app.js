import { qibla, afstandKm, misvisning, retningFraVinkler, vinkel, norm360, verdenshjoerne } from './retning.js';

const $ = id => document.getElementById(id);
const krop = document.body;
const RAMT_IND = 5, RAMT_UD = 8; // grader; forskellen gør, at skærmen ikke blinker på grænsen

let sted = null;       // { lat, lon, navn, km, kilde: 'gps' | 'gemt' | 'cirka' }
let maal = 0;          // retning til Mekka fra geografisk nord
let misv = 0;          // magnetisk misvisning på stedet
let raa = null;        // seneste kompasretning, rettet til geografisk nord
let vist = null;       // den udjævnede retning, der tegnes
let kompas = 'venter'; // venter | virker | mangler | afvist
let upraecis = false, lodret = false, ramt = false, side = 1, startet = false;
let steder = null;

const gem = (k, v) => { try { localStorage.setItem('mekka.' + k, JSON.stringify(v)); } catch { /* privat visning */ } };
const hent = k => { try { return JSON.parse(localStorage.getItem('mekka.' + k)); } catch { return null; } };
const tal = n => Math.round(n).toLocaleString('fa-IR');
// Knappens navn i telefonens egen tilladelses-boks, som følger telefonens sprog
const TILLAD = { da: '«Tillad»', en: '«Allow»', de: '«Erlauben»', sv: '«Tillåt»', nb: '«Tillat»', no: '«Tillat»', nl: '«Sta toe»', fr: '«Autoriser»' }[navigator.language.slice(0, 2)] ?? 'دکمهٔ اجازه';
const skriv = (el, t) => { if (el.textContent !== t) el.textContent = t; };

/* ---------- Skiven ---------- */
$('streger').innerHTML = Array.from({ length: 72 }, (_, i) =>
  (i + 2) % 18 > 4 ? `<path class="${i % 9 ? '' : 'stor'}" d="M0-132V${i % 9 ? -124 : -117}" transform="rotate(${i * 5})"/>` : '').join('');
$('bogstaver').innerHTML = ['شمال', 'شرق', 'جنوب', 'غرب'].map((b, i) =>
  `<g transform="rotate(${i * 90}) translate(0 -104)"><text class="${i ? '' : 'n'}">${b}</text></g>`).join('');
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
    const vej = side < 0 ? 'چپ' : 'راست';
    skriv($('besked'), ramt ? 'قبله اینجاست' : a < 25 ? `کمی به ${vej}` : a > 150 ? 'به پشت سر بچرخید' : `به ${vej} بچرخید`);
    skriv($('under'), lodret ? 'گوشی را صاف کف دست نگه دارید' : ramt ? 'رو به کعبه هستید' : 'بچرخید تا کعبه بالا بیاید');
    $('pil').setAttribute('transform', `translate(0 -14) scale(${-side} 1)`);
    $('grader').setAttribute('y', 42);
    skriv($('grader'), tal(a) + '°');
    skriv($('hjaelp'), upraecis ? 'قطب‌نما دقیق نیست. گوشی را در هوا به شکل ∞ حرکت دهید.'
      : sted.kilde === 'cirka' && sted.km < 400 ? 'برای جهت دقیق، مکان‌یاب گوشی را روشن کنید.' : '');
  }
  requestAnimationFrame(tegn);
}

/** Alt, der ikke ændrer sig, når telefonen drejes. */
function visTilstand() {
  $('start').hidden = startet;
  if (!startet) return;
  if (sted) {
    const by = sted.navn && (sted.kilde === 'cirka' ? `حدود ${sted.navn}` : sted.navn);
    skriv($('sted'), (by ? `${by} · ` : '') + `${tal(sted.km)}\u00a0کیلومتر تا\u00a0مکه`);
  } else skriv($('sted'), '');
  if (sted && (kompas === 'mangler' || kompas === 'afvist')) {
    krop.dataset.trin = 'fast';
    krop.classList.remove('ramt'); ramt = false;
    tegnSkive(0, maal);
    skriv($('besked'), `قبله به سمت ${verdenshjoerne(maal)} است`);
    skriv($('under'), `${tal(maal)} درجه از شمال`);
    $('grader').setAttribute('y', 11);
    skriv($('grader'), tal(maal) + '°');
    skriv($('hjaelp'), kompas === 'afvist'
      ? `قطب‌نما خاموش است. صفحه را کامل ببندید، دوباره باز کنید و ${TILLAD} را بزنید.`
      : 'این دستگاه قطب‌نما ندارد. صفحه را با گوشی موبایل باز کنید.');
  } else if (!sted || kompas === 'venter') {
    krop.dataset.trin = 'vent';
    skriv($('besked'), 'یک لحظه…');
    skriv($('under'), sted ? 'در حال پیدا کردن شمال' : 'در حال پیدا کردن مکان شما');
    skriv($('hjaelp'), '');
  }
}

/* ---------- Sted ----------
   Alt sker af sig selv: GPS er bedst. Imens, eller hvis GPS ikke kan bruges, vises ud fra
   det sidste kendte sted, netforbindelsen eller (uden net) telefonens tidszone. */
async function hentSteder() {
  return steder ??= await fetch('steder.json').then(r => r.json()).catch(() => null) ?? { by: [], tz: {} };
}

/** Nærmeste by med persisk navn inden for 30 km, ellers tom. */
async function navngiv(lat, lon) {
  let navn = '', km = 30;
  for (const [n, la, lo] of (await hentSteder()).by) {
    if (Math.abs(la - lat) > 0.3) continue;
    const d = afstandKm(lat, lon, la, lo);
    if (d < km) { km = d; navn = n; }
  }
  return navn;
}

async function saetSted(lat, lon, kilde) {
  const navn = await navngiv(lat, lon);
  if (kilde !== 'gps' && sted?.kilde === 'gps') return; // GPS nåede det først
  sted = { lat, lon, navn, kilde, km: afstandKm(lat, lon) };
  maal = qibla(lat, lon);
  misv = misvisning(lat, lon);
  visTilstand();
}

const ensZone = z => { try { return new Intl.DateTimeFormat('en', { timeZone: z }).resolvedOptions().timeZone; } catch { return z; } };

/** Stedet uden GPS: { lat, lon } eller null. */
async function omtrentligtSted() {
  const { tz } = await hentSteder();
  const min = Intl.DateTimeFormat().resolvedOptions().timeZone, zone = tz[min];
  const net = await fetch('sted', { cache: 'no-store', signal: AbortSignal.timeout?.(5000) }).then(r => r.json()).catch(() => null);
  if (Number.isFinite(net?.lat) && Number.isFinite(net?.lon)) {
    // Med VPN ser nettet ud til at være i et andet land. Så passer tidszonen ikke, og telefonens ur vinder.
    if (!zone || ensZone(net.tz) === ensZone(min) || afstandKm(net.lat, net.lon, ...zone) < 300) return net;
  }
  return zone ? { lat: zone[0], lon: zone[1] } : null;
}

async function gaetSted() {
  const gemt = hent('gps');
  if (gemt && !sted) await saetSted(gemt.lat, gemt.lon, 'gemt');
  const o = await omtrentligtSted();
  if (!o || sted?.kilde === 'gps') return;
  // Det gemte GPS-sted er mere præcist, medmindre man er rejst siden
  if (!gemt || afstandKm(gemt.lat, gemt.lon, o.lat, o.lon) > 300) await saetSted(o.lat, o.lon, 'cirka');
}

let soeger = false;
function findSted(noejagtig = false, forsoeg = 1) {
  if (soeger || !navigator.geolocation) return;
  soeger = true;
  navigator.geolocation.getCurrentPosition(async p => {
    soeger = false;
    const { latitude: lat, longitude: lon } = p.coords;
    gem('gps', { lat, lon });
    await saetSted(lat, lon, 'gps');
    // Tæt på Mekka flytter få hundrede meter retningen meget
    if (sted.km < 50 && !noejagtig) findSted(true);
  }, fejl => {
    soeger = false;
    // Nej er nej, men et langsomt GPS-signal får flere chancer i baggrunden
    if (fejl.code !== 1 && forsoeg < 4) setTimeout(() => findSted(true, forsoeg + 1), 3000);
  }, { enableHighAccuracy: noejagtig, timeout: 15000, maximumAge: noejagtig ? 0 : 300000 });
}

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
  visTilstand();
  gaetSted();
  findSted();
  holdTaendt();
}
$('start').onclick = () => start(true);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !startet) return;
  holdTaendt();
  vist = null;
  findSted(); // man kan være rejst siden sidst
});

const brugtFoer = hent('brugt');
if (!brugtFoer) skriv($('hjaelp'), `هر بار که گوشی اجازه خواست، ${TILLAD} را بزنید.`);
tegnSkive(24, 24);
requestAnimationFrame(tegn);
if (brugtFoer) start(false);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
