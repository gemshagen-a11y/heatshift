/* Signalservice core: master data, control rules and the case workflow.
   Shared by the browser (app.js) and the server (server/server.js), so every rule lives in one place. */
(function () {
"use strict";
// Descriptions of the cost items (beskrivelser.js), loaded before this file in the browser
const POSTTEKST = typeof module !== "undefined" && module.exports ? require("./beskrivelser.js") : globalThis.POSTTEKST || { tekster: {} };
// ---------- MASTER DATA ----------
// Anlæg from the Kryds-træner list; vd = state road (Vejdirektoratet is road authority)
const ANLAEG = [
  ["Ishøj","I0/I1","Ishøj Station/Vejlebrovej/Ishøj Stationsvej"],["Ishøj","I2","Ishøj Stationsvej/Ishøj Strandvej"],["Ishøj","I3","Ishøj Strand Station"],
  ["Vallensbæk","V4","Søndre Ringvej/Bækkeskovvej"],["Vallensbæk","V3/V2a","Vallensbæk Station/Søndre Ringvej"],["Vallensbæk","V2","Vallensbæk Torvevej/Søndre Ringvej"],["Vallensbæk","V1","Deltapark Station"],
  ["Brøndby","B5","Holbækmotorvej/Søndre Ringvej",1],["Brøndby","B4","Vallensbækvej/Søndre Ringvej",1],["Brøndby","B3","Park Allé/Søndre Ringvej"],["Brøndby","B7","Bromarksvej/Søndre Ringvej"],
  ["Glostrup","GL9a","Engtoftevej og Christiansvej"],["Glostrup","GL9","Hovedvejen (Glostrup)"],["Glostrup","GL8","Vestervej (gating for busser)"],["Glostrup","GL7","Kindebjergvej"],["Glostrup","GL6a","Kindebjergvej (Nordvang)"],["Glostrup","GL6","Gamle Landevej"],["Glostrup","GL5a","Station v/Hersted Industripark"],["Glostrup","GL5","Fabriksparken/Nordre Ringvej"],["Glostrup","GL3","Af- og tilkørsel Frederikssundmotorvejen/Jyllingevej",1],["Glostrup","GL2","Ejbydalsvej"],["Glostrup","GL11","Ejby Smedevej"],["Glostrup","GL1","Ejby Industrivej"],
  ["Rødovre","R1","Slotsherrensvej (CMC-adgang & Station Rødovre Nord)"],
  ["Herlev","H6","Lyskær"],["Herlev","H5","Mileparken/Herlev Ringvej"],["Herlev","H4a","v/Herlev Station"],["Herlev","H4","Herlev Hovedgade"],["Herlev","H3","Herlev Bygade"],["Herlev","H2","Hjortespringsvej"],["Herlev","H1","Tornerosevej"],
  ["Gladsaxe","G11","Ramper til M3",1],["Gladsaxe","G10","Dynamovej/Gladsaxe Ringvej"],["Gladsaxe","G9a+G9b","Hillerødmotorvejen/Gladsaxe Ringvej",1],["Gladsaxe","G8","Gladsaxe Møllevej/Gladsaxe Ringvej"],["Gladsaxe","G7","Tobaksvejen/Gladsaxe Ringvej"],["Gladsaxe","G6","Buddingevej/Søborg Hovedgade (Buddinge Rundkørslen)"],["Gladsaxe","G5+G4b","Buddingevej/Kildebakken/Fremtidsvej/Klausdalsbrovej"],["Gladsaxe","G4a","Buddingevej/Buddinge Station"],["Gladsaxe","G3","Kong Hans Allé/Buddingevej/Snogegårdsvej"],["Gladsaxe","G2a+G2b","Motorring 3/Buddingevej",1],["Gladsaxe","G1","Gammelmosevej/Buddingevej"],
  ["Lyngby","L10","Nybrovej/Buddingevej"],["Lyngby","L9","Christian X's Allé/Buddingevej"],["Lyngby","L8","Engelsborgvej/Buddingevej"],["Lyngby","L7","Banegårdspladsen Lyngby"],["Lyngby","L6","Lyngby Hovedgade"],["Lyngby","L5","Kanalvej/Klampenborgvej"],["Lyngby","L4","Firskovvej/Klampenborgvej"],["Lyngby","L3","Sorgenfrigårdsvej/Klampenborgvej"],["Lyngby","L2a","Fortunbyen Station"],["Lyngby","L2/L11","Klampenborgvej/Lundtoftegårdsvej/Lyngbygårdsvej"],["Lyngby","L12","Lundtoftegårdsvej ('Ferrari-krydset')"],["Lyngby","L13","Akademivej/Kollegiebakken"],["Lyngby","L14","Akademivej/Asmussens Allé"],["Lyngby","L15","Asmussens Allé/Anker Engelunds Vej/Knuth-Winterfeldts Allé"],["Lyngby","L17","Anker Engelunds Vej/Kollegiebakken"],["Lyngby","L18","Anker Engelunds Vej/Lundtoftegårdsvej"],["Lyngby","L19","Rævehøjvej/Lundtoftegårdsvej (station Rævehøjvej)"]
].map(([kommune, kode, navn, vd]) => ({ kommune, kode, navn, vd: !!vd }));
// lookup tables have no prototype, so keys like "constructor" or "__proto__" from a request find nothing
const dict = o => Object.assign(Object.create(null), o);
const ANL = dict(Object.fromEntries(ANLAEG.map(a => [a.kode, a])));
const KOMMUNER = [...new Set(ANLAEG.map(a => a.kommune))];
const KOMMUNE_NAVN = dict({ Lyngby: "Lyngby-Taarbæk Kommune" });
// Owners that are neither the municipality nor Vejdirektoratet (from the AAMS dropdown database)
const EJER = dict({ L13: "DTU", L14: "DTU" });
const myndighed = kode => { const a = ANL[kode]; if (!a) return ""; return EJER[kode] || (a.vd ? "Vejdirektoratet" : (KOMMUNE_NAVN[a.kommune] || a.kommune + " Kommune")); };

// Tilbudsliste: the posts from the tender (x.4, x.5, x.7 VO-0001). Prices are PLACEHOLDERS until the real ones are entered.
// perSag: false for monthly or general posts that are not billed on a service case.
const KATEGORIER = { "x.4.1": "Generelle drifts- og vedligeholdelsesomkostninger", "x.5.1": "Mandskab", "x.5.2": "Materiel med fører", "x.5.3": "Udstyr",
  "x.5.4": "Opgravning og retablering", "x.5.5": "Montage og installation", "x.5.6": "Nedtagning", "x.5.7": "Programmering og andet arbejde", "x.7.1": "VO-0001 reservedele" };
const P = (nr, tekst, enhed, pris, perSag = true) => ({ nr, tekst, enhed, pris, perSag });
const POSTER = [
  P("x.4.1.1", "Administration af drift og vedligehold inkl. vagtordning", "md.", 38000, false),
  P("x.4.1.2", "Drift af CMMS", "md.", 6500, false),
  P("x.4.1.3", "Udkaldsgebyr for arbejde uden for L3's normale driftstid (pr. hold pr. hændelse)", "stk", 1650),
  P("x.4.1.4", "Ekstra CMMS-kursus", "kursus", 7500, false),
  P("x.5.1.1", "Pladsleder / holdleder", "time", 795),
  P("x.5.1.2", "Elektrotekniker inkl. servicebil, normal tid", "time", 695),
  P("x.5.1.3", "Elektrotekniker inkl. servicebil, overtid", "time", 1045),
  P("x.5.1.4", "Elektrotekniker inkl. servicebil, nat og weekend", "time", 1250),
  P("x.5.1.5", "Specialarbejder inkl. servicebil, normal tid", "time", 595),
  P("x.5.1.6", "Specialarbejder inkl. servicebil, overtid", "time", 895),
  P("x.5.1.7", "Specialarbejder inkl. servicebil, nat og weekend", "time", 1075),
  P("x.5.1.8", "Programmør", "time", 950),
  P("x.5.1.9", "Trafikingeniør", "time", 1050),
  P("x.5.1.10", "Teknisk designer", "time", 850),
  P("x.5.2.1", "Lastbil med tip, grab og fører", "time", 1150),
  P("x.5.2.2", "Liftbil inkl. fører", "time", 1250),
  P("x.5.2.3", "Skiltevogn", "time", 450),
  P("x.5.3.1", "Levering af styreapparat (RTSC) type A inkl. fundament", "stk", 165000),
  P("x.5.3.2", "Levering af styreapparat (RTSC) type B inkl. fundament", "stk", 195000),
  P("x.5.3.3", "Levering af styreapparat (RTSC) type C inkl. fundament", "stk", 235000),
  P("x.5.3.4", "Første upload af program i RTSC", "stk", 6500),
  P("x.5.3.5", "RTSC-overvågning, opsætning i CMMS", "stk", 4500),
  P("x.5.3.6", "Signalstander, trykknap", "stk", 3800),
  P("x.5.3.7", "Signalstander, lav", "stk", 5200),
  P("x.5.3.8", "Signalstander, høj", "stk", 9800),
  P("x.5.3.9", "Signalstander, lav med udligger", "stk", 14500),
  P("x.5.3.10", "Signalstander, høj med udligger", "stk", 21500),
  P("x.5.3.11", "Signalstander, video/radar, 6 m", "stk", 12800),
  P("x.5.3.12", "Signalstander, video/radar, 8 m", "stk", 15600),
  P("x.5.3.13", "Signalhoved, 1-lys pil, LED, Ø200 mm", "stk", 2900),
  P("x.5.3.14", "Signalhoved, 3-lys fodgænger, LED, Ø200 mm", "stk", 5400),
  P("x.5.3.15", "Signalhoved, 2-lys fodgænger, bus/LRT, minus-grøn, LED, Ø200 mm", "stk", 4900),
  P("x.5.3.16", "Signalhoved, 3-lys, LED, Ø200 mm", "stk", 6200),
  P("x.5.3.17", "Signalhoved, 3-lys pile, LED, Ø200 mm", "stk", 6600),
  P("x.5.3.18", "Signalhoved, 3-lys bus/letbane, LED, Ø200 mm", "stk", 6900),
  P("x.5.3.19", "Signalhoved, 4-lys cykel, LED, Ø100 mm", "stk", 5600),
  P("x.5.3.20", "Trykknap med hvidt kvitteringslys", "stk", 2850),
  P("x.5.3.21", "Akustisk signal (ved signalhoved)", "stk", 2400),
  P("x.5.3.22", "Akustisk guidesignal og trykknap (hvidt kvitteringslys)", "stk", 4900),
  P("x.5.3.23", "Akustisk guidesignal uden trykknap", "stk", 3200),
  P("x.5.3.24", "LRT-nøgleafbryder til aktivering", "stk", 2700),
  P("x.5.3.25", "Signalhoved, 3-lys bus/letbane, LED, Ø200 mm, med kvitteringslys", "stk", 7600),
  P("x.5.3.26", "Signalkabel, 37 ledere", "m", 165),
  P("x.5.3.27", "Etablering af strømforsyning inkl. skab", "stk", 28500),
  P("x.5.3.28", "Levering og montage af kabelbøjle", "stk", 450),
  P("x.5.3.29", "Signalkabel, 10 ledere", "m", 75),
  P("x.5.3.30", "Signalkabel, 19 ledere", "m", 105),
  P("x.5.3.31", "Signalkabel, 27 ledere", "m", 135),
  P("x.5.3.32", "Datakabel, skærmet (Cat6)", "m", 35),
  P("x.5.3.33", "Baggrundsskærm til signalhoved, levering og montage", "stk", 1200),
  P("x.5.3.34", "Signalhovedenhed (LED-enhed)", "stk", 1150),
  P("x.5.3.35", "Signalgruppekort", "stk", 7400),
  P("x.5.3.36", "Detektorkort", "stk", 5900),
  P("x.5.3.37", "Maling af signalstander (RAL)", "stk", 1450),
  P("x.5.3.38", "Maling af signalhoveder (RAL) inkl. beslag", "stk", 950),
  P("x.5.3.39", "Maling af styreskab/RTSC-skab (RAL) inkl. fundament", "stk", 3900),
  P("x.5.3.40", "Radardetektor inkl. installation, tilslutning til RTSC og kalibrering", "stk", 8900),
  P("x.5.3.41", "Termisk videodetektor inkl. installation, tilslutning og kalibrering", "stk", 18500),
  P("x.5.3.42", "Termisk videodetektor, lille, inkl. installation, tilslutning og kalibrering", "stk", 14500),
  P("x.5.3.43", "Detektorkabel, radar", "m", 55),
  P("x.5.3.44", "Detektorkabel, video", "m", 65),
  P("x.5.4.1", "Opgravning og retablering for kabelrør i ubefæstet areal, d=70-90 cm", "m", 420),
  P("x.5.4.2", "Opgravning og retablering for kabelrør i befæstet areal, d=70-90 cm", "m", 780),
  P("x.5.4.3", "Opgravning og retablering for kabelrør i ubefæstet areal, d=30-50 cm", "m", 310),
  P("x.5.4.4", "Opgravning og retablering for kabelrør i befæstet areal, d=30-50 cm", "m", 590),
  P("x.5.4.5", "Levering og installation af kabelrør i udgravning (Ø110 mm)", "m", 85),
  P("x.5.4.6", "Styret underboring, etablering", "stk", 9500),
  P("x.5.4.7", "Styret underboring pr. meter", "m", 650),
  P("x.5.4.8", "Kabelbrønd Ø600 mm, støbejernsdæksel, levering og montage", "stk", 6800),
  P("x.5.4.9", "Detektorbrønd Ø160 mm, støbejernsdæksel, levering og montage", "stk", 2100),
  P("x.5.4.10", "Detektorbrønd Ø160 mm, plastdæksel, levering og montage", "stk", 1500),
  P("x.5.5.1", "Montage af RTSC inkl. skab", "stk", 9800),
  P("x.5.5.2", "Montage af signalhoved", "stk", 950),
  P("x.5.5.3", "Montage af akustisk signal", "stk", 650),
  P("x.5.5.4", "Montage af trykknap/akustisk guidesignal", "stk", 750),
  P("x.5.5.5", "Montage af signalstander, trykknap", "stk", 1800),
  P("x.5.5.6", "Montage af signalstander, lav", "stk", 2400),
  P("x.5.5.7", "Montage af signalstander, høj", "stk", 3600),
  P("x.5.5.8", "Montage af signalstander, lav med udligger", "stk", 5200),
  P("x.5.5.9", "Montage af signalstander, høj med udligger", "stk", 7800),
  P("x.5.5.10", "Montage af signalstander, video/radar, 6 m", "stk", 4200),
  P("x.5.5.11", "Montage af signalstander, video/radar, 8 m", "stk", 5100),
  P("x.5.5.12", "Induktiv detektorspole (1-3 m), etableret og tilsluttet", "stk", 3800),
  P("x.5.5.13", "Induktiv detektorspole (4-20 m), etableret og tilsluttet", "stk", 6400),
  P("x.5.5.14", "Klemrække", "stk", 850),
  P("x.5.5.15", "Montage af signalhovedenhed", "stk", 450),
  P("x.5.5.16", "Detektor- og datakabler", "m", 45),
  P("x.5.6.1", "Nedtagning af standere (trykknap, lav og høj) til affald eller depot", "stk", 1900),
  P("x.5.6.2", "Nedtagning af standere (video/radar, lav/høj med udligger) til affald eller depot", "stk", 3200),
  P("x.5.6.3", "Nedtagning af signalhoved, trykknapper mv. til affald eller depot", "stk", 650),
  P("x.5.6.4", "Tildækning af signalhoveder (gul plastpose)", "stk", 150),
  P("x.5.7.1", "Programmering, RTSC type A", "stk", 18500),
  P("x.5.7.2", "Programmering, RTSC type B", "stk", 24500),
  P("x.5.7.3", "Programmering, RTSC type C", "stk", 32500),
  P("x.5.7.4", "Niveau 1 periodisk eftersyn (enhedspris pr. kryds)", "kryds", 4850),
  P("x.5.7.5", "Niveau 2 periodisk eftersyn (enhedspris pr. kryds)", "kryds", 8900),
  P("x.5.7.6", "Programmering/kalibrering af ekstra video-/radardetektionsfelt", "stk", 1850),
  P("x.5.7.7", "Kalibrering af video-/radardetektionsfelt", "stk", 1250),
  P("x.7.1.1", "CLB detektor-backplane sX", "stk", 6900),
  P("x.7.1.2", "Pilmasker (rød, gul og grøn)", "stk", 390),
  P("x.7.1.3", "LSHS udgangskort sX", "stk", 7400),
  P("x.7.1.4", "CDBH MB udgangskort sX", "stk", 7900),
  P("x.7.1.5", "CPDH strømforsyning sX", "stk", 6200),
  P("x.7.1.6", "CIO I/O-kort", "stk", 5800),
  P("x.7.1.7", "CIAC fodgænger-kvitteringsprint", "stk", 1900),
  P("x.7.1.8", "Støtteholder til kort, sort", "stk", 120),
  P("x.7.1.9", "Frontlåge 100 mm", "stk", 340),
  P("x.7.1.10", "Top/bund til lanterne, sort, Ecolight", "stk", 280),
  P("x.7.1.11", "Bundskruekort", "stk", 210),
  P("x.7.1.12", "Skygge 200 mm, sort, Siemens", "stk", 190),
  P("x.7.1.13", "Pindbolt M10x30 rustfri A4 DIN 938", "stk", 18),
  P("x.7.1.14", "M10 flangemøtrik med spærretænder A4", "stk", 9),
  P("x.7.1.15", "Klemsko M10", "stk", 14),
  P("x.7.1.16", "Mærkat \"Tryk for grønt\"", "stk", 35),
  P("x.7.1.17", "Strømforsyning 24 VDC", "stk", 1450),
  P("x.7.1.18", "Finsikring", "stk", 25),
  P("x.7.1.19", "Sikring til printmontering", "stk", 30),
  P("x.7.1.20", "Retningspile", "stk", 85),
  P("x.7.1.21", "Kabelmuffe Gelsnap A", "stk", 260),
  P("x.7.1.22", "Mast alu-rund 3,3 m Ø135 med fodflange", "stk", 4100),
  P("x.7.1.23", "Mast alu-rund 5,5 m Ø165 med fodflange", "stk", 6300),
  P("x.7.1.24", "Mast alu-rund 6,3 m Ø165 med fodflange", "stk", 7100),
  P("x.7.1.25", "OMC2 CPU til styreapparat", "stk", 14800),
].map(p => ({ ...p, kategori: p.nr.split(".").slice(0, 3).join("."), beskrivelse: POSTTEKST.tekster[p.nr] || null }));
// Posts used by the control rules
const EFTERSYN_POSTER = ["x.5.7.4", "x.5.7.5"];
const TIME_POSTER = POSTER.filter(p => p.kategori === "x.5.1").map(p => p.nr);
const OOH_POSTER = ["x.4.1.3", "x.5.1.3", "x.5.1.4", "x.5.1.6", "x.5.1.7"];
const POST = dict(Object.fromEntries(POSTER.map(p => [p.nr, p])));
// Documentation per invoice line (AAMS workbook, sheet 03). filer: kinds of file that are required;
// mast: one pole number per unit (one per line for metres); fraTil: cable between two poles;
// retning and sn: direction and serial numbers of the old and new unit. Component posts get the pole,
// signal head, colour and serial numbers from the replaced component instead.
const FILTYPER = { fotoDN: "Fotos af defekt og ny", fotoAA: "Fotos ved ankomst og afslutning", ue: "Faktura fra UE med timer",
  koere: "Køreseddel", jord: "Kvittering for jord", defekt: "Dokumentation af defekten", kal: "Dokumentation af kalibrering",
  kabel: "Markering på as-built kabeltegning", dok: "Dokumentation" };
const range = (pre, a, b) => Array.from({ length: b - a + 1 }, (_, i) => `${pre}.${a + i}`);
const DOKKRAV = dict({});
const krav = (nrs, k) => nrs.forEach(n => { DOKKRAV[n] = k; });
krav(range("x.5.1", 5, 7), { filer: ["ue"] });
krav(["x.5.2.1"], { filer: ["ue", "koere", "jord", "fotoAA"] });
krav(["x.5.2.2", "x.5.2.3"], { filer: ["fotoAA"] });
krav([...range("x.5.3", 6, 12), "x.5.3.20", "x.5.3.22", "x.5.3.34", "x.5.3.35", "x.5.3.36"], { filer: ["fotoDN"] });
krav([...range("x.5.3", 13, 19), "x.5.3.25"], { filer: ["fotoDN", "defekt"] });
krav(["x.5.3.21", "x.5.3.23", "x.5.3.24", "x.5.3.28", "x.5.3.32", "x.5.3.43", "x.5.3.44"], { mast: true, filer: ["fotoDN"] });
krav(["x.5.3.26", "x.5.3.29", "x.5.3.30", "x.5.3.31"], { fraTil: true, filer: ["fotoDN", "kabel"] });
krav(["x.5.3.27"], { filer: ["fotoDN", "dok"] });
krav(["x.5.3.40"], { filer: ["fotoDN", "defekt", "kal"] });
krav(["x.5.3.41", "x.5.3.42"], { mast: true, retning: true, sn: true, filer: ["fotoDN", "defekt", "kal"] });
const dokKrav = nr => DOKKRAV[nr] || { filer: [] };
// Quantities: a positive, finite number; whole numbers for posts counted in pieces
const HELE_ENHEDER = ["stk", "kryds", "kursus"];
const MAKS_ANTAL = 10000;
const antalProblem = l => { const n = Number(l.antal), p = POST[l.post];
  if (!Number.isFinite(n) || n <= 0) return "skriv et antal større end 0, fx 1 eller 1,5";
  if (n > MAKS_ANTAL) return `antallet må højst være ${MAKS_ANTAL.toLocaleString("da-DK")}`;
  if (p && HELE_ENHEDER.includes(p.enhed) && !Number.isInteger(n)) return `skriv et helt antal (${p.enhed})`;
  return null; };
// one mast field per piece, at most 30 (no junction has more masts); an invalid quantity asks for one
const mastAntal = l => POST[l.post]?.enhed === "stk" && !antalProblem(l) ? Math.min(30, Math.max(1, Math.round(Number(l.antal)))) : 1;
// Painting in a RAL colour: only in these municipalities, and never more than the painted parts on the case
const MALING_KOMMUNER = ["Lyngby", "Rødovre"];
const MALING = [["x.5.3.37", range("x.5.3", 6, 12), "signalstandere"], ["x.5.3.38", [...range("x.5.3", 13, 19), "x.5.3.25"], "signalhoveder"], ["x.5.3.39", range("x.5.3", 1, 3), "styreapparater"]];
// Items whose unit price already includes another item (Supplementary Description of Cost Items)
const INDEHOLDT = [
  { har: p => p.startsWith("x.5.5."), ogsaa: p => p.startsWith("x.5.2."), titel: "Materiel indeholdt i montageposten", tekst: "Montageposterne (x.5.5) omfatter alt materiel, der skal bruges til arbejdet, fx lastbil, lift, afspærring og trafikregulering (afsnit 5.5)." },
  { har: p => ["x.5.3.40", "x.5.3.41", "x.5.3.42"].includes(p), ogsaa: p => ["x.5.7.6", "x.5.7.7"].includes(p), titel: "Kalibrering indeholdt i detektorposten", tekst: "Radar- og videodetektorposterne omfatter første programmering og kalibrering af detektorfelterne (afsnit 5.3.40-42)." },
  { har: p => ["x.5.3.40", "x.5.3.41", "x.5.3.42"].includes(p), ogsaa: p => p.startsWith("x.5.4."), titel: "Opgravning indeholdt i detektorposten", tekst: "Radar- og videodetektorposterne omfatter eventuel opgravning (afsnit 5.3.40-42)." },
  { har: p => p === "x.5.3.34", ogsaa: p => p === "x.5.5.15", titel: "Montage indeholdt i signalenheden", tekst: "x.5.3.34 omfatter både levering og installation af signalenheden, og x.5.5.15 dækker udskiftningen af den. Begge kan ikke faktureres for samme enhed." },
  { har: p => ["x.5.3.32", "x.5.3.43", "x.5.3.44"].includes(p), ogsaa: p => p === "x.5.5.16", titel: "Kabelinstallation faktureret to gange", tekst: "Kabelposterne x.5.3.32, x.5.3.43 og x.5.3.44 omfatter installation i opgravning og rør, ligesom x.5.5.16." },
];
const RULES = { eftersynPrAar: 2, minDageMellemEftersyn: 120, dobbeltVindueDage: 7, beloebsgraense: 25000, normalStart: "07:00", normalSlut: "15:30" };
const TYPER = ["Drift", "Skade", "Garanti", "Eftersyn"];
const TYPE_SLUG = dict({ Drift: "drift", Skade: "skade", Garanti: "garanti", Eftersyn: "eftersyn" });
const tyClass = t => TYPE_SLUG[t] ? `ty ty-${TYPE_SLUG[t]}` : "";
// Report documentation is required for every case type except these
const NO_ANM_DOC = ["Skade", "Garanti", "Eftersyn"];
// planned maintenance and warranty work do not come from a fault report
const NO_REPORT_TYPES = ["Eftersyn", "Garanti"];
const ANMELDERE = ["Vejmyndighed", "Politi", "OCC", "Bygherre", "Andet"];
const SIEMENS = ["Ja", "Nej", "OCC ved det ikke"];
const STATUS = dict({ igang: "I gang hos ITS", afventer: "Til kontrol", retur: "Retur til ITS", godkendt: "Godkendt", delvis: "Delvist godkendt", afvist: "Afvist" });
const DONE = ["godkendt", "delvis", "afvist"];
const LEV = "ITS Teknik", BYG = "Bygherre";

// ---------- COMPONENTS ----------
// Component types follow the price list. levetid: required minimum lifetime in years from Table 4-A of the
// technical requirements (PCBs 12, signal heads 10, push-buttons 15, detectors 10, poles and cabinet 30, RTSC 15).
// Warranty: parts in Table 4-A have the minimum lifetime as warranty; everything else 2 years.
// poster: posts that pay for a new one. sn: a serial number is required for the new part.
const KOMPONENTTYPER = [
  { id: "rtsc", navn: "Styreapparat (RTSC)", gruppe: "Styreskab", levetid: 15, poster: ["x.5.3.1", "x.5.3.2", "x.5.3.3"], sn: true },
  { id: "cpu", navn: "CPU, OMC2", gruppe: "Styreskab", levetid: 12, poster: ["x.7.1.25"], sn: true },
  { id: "psu", navn: "Strømforsyning", gruppe: "Styreskab", levetid: 12, poster: ["x.7.1.5", "x.7.1.17"], sn: true },
  { id: "udgang", navn: "Udgangskort / signalgruppekort", gruppe: "Styreskab", levetid: 12, poster: ["x.5.3.35", "x.7.1.3", "x.7.1.4"], sn: true },
  { id: "detkort", navn: "Detektorkort / backplane", gruppe: "Styreskab", levetid: 12, poster: ["x.5.3.36", "x.7.1.1"], sn: true },
  { id: "io", navn: "I/O-kort, CIO", gruppe: "Styreskab", levetid: 12, poster: ["x.7.1.6"], sn: true },
  { id: "st_lav", navn: "Signalstander, lav", gruppe: "Standere", levetid: 30, poster: ["x.5.3.7", "x.7.1.22"] },
  { id: "st_hoj", navn: "Signalstander, høj", gruppe: "Standere", levetid: 30, poster: ["x.5.3.8", "x.7.1.23"] },
  { id: "st_radar", navn: "Signalstander, video/radar", gruppe: "Standere", levetid: 30, poster: ["x.5.3.11", "x.5.3.12", "x.7.1.24"] },
  { id: "kombi", navn: "Kombimast", gruppe: "Standere", levetid: 30, poster: ["x.5.3.9", "x.5.3.10"] },
  { id: "st_tryk", navn: "Signalstander, trykknap", gruppe: "Standere", levetid: 30, poster: ["x.5.3.6"] },
  { id: "h3", navn: "Signalhoved, 3-lys", gruppe: "Signalhoveder", levetid: 10, poster: ["x.5.3.16"] },
  { id: "h3pil", navn: "Signalhoved, 3-lys pil", gruppe: "Signalhoveder", levetid: 10, poster: ["x.5.3.17"] },
  { id: "h1pil", navn: "Signalhoved, 1-lys pil", gruppe: "Signalhoveder", levetid: 10, poster: ["x.5.3.13"] },
  { id: "hfod", navn: "Fodgængersignal", gruppe: "Signalhoveder", levetid: 10, poster: ["x.5.3.14", "x.5.3.15"] },
  { id: "hcyk", navn: "Cykelsignal, 4-lys", gruppe: "Signalhoveder", levetid: 10, poster: ["x.5.3.19"] },
  { id: "hbus", navn: "Bus-/letbanesignal, 3-lys", gruppe: "Signalhoveder", levetid: 10, poster: ["x.5.3.18", "x.5.3.25"] },
  { id: "tryk", navn: "Trykknap med kvitteringslys", gruppe: "Trykknapper og akustik", levetid: 15, poster: ["x.5.3.20"] },
  { id: "trykas", navn: "Trykknap med akustisk guidesignal", gruppe: "Trykknapper og akustik", levetid: 15, poster: ["x.5.3.22"] },
  { id: "radar", navn: "Radardetektor", gruppe: "Detektorer", levetid: 10, poster: ["x.5.3.40"], sn: true },
  { id: "led", navn: "Signalenhed (LED)", gruppe: "Signalhoveder", levetid: 10, poster: ["x.5.3.34"], del: true },
].map(t => ({ ...t, garanti: t.levetid ? t.levetid * 12 : 24, vaerdi: POST[t.poster[0]].pris }));
const KTYPE = dict(Object.fromEntries(KOMPONENTTYPER.map(t => [t.id, t])));
const POST_KTYPE = Object.fromEntries(KOMPONENTTYPER.flatMap(t => t.poster.map(p => [p, t.id])));
// LED units in each kind of signal head; each unit is tracked as its own component
const ENHEDER = { h3: ["R", "Y", "G"], h3pil: ["R", "Y", "G"], h1pil: ["G"], hfod: ["R", "G"], hcyk: ["R", "Y", "G"], hbus: ["R", "Y", "G"] };
const FARVE = { R: "rød", Y: "gul", G: "grøn" };
const AARSAGER = ["Defekt komponent", "Slid/alder", "Påkørsel", "Hærværk", "Vejr/vand", "Ukendt"];
// Causes a manufacturer's warranty normally covers (not collisions, vandalism or weather)
const GARANTI_AARSAGER = ["Defekt komponent", "Ukendt"];

// Installed base read from the as-built signal placement drawings. Per pole: number, pole type, then
// equipment as "type:label". Equipment owned by the light rail (LRT signals, LET radars, Heimdall) is
// left out, as the drawings say it is not part of the RTSS contract.
const TEGNINGER = {
  "I2": { kilde: "Tegning L3-ITS-I2-SP-001 rev. B (20.08.2023)", master: [
    ["1.1", "st_lav", "h3:B1", "h3:B2"], ["2.1", "st_hoj", "h3pil:B1V", "h3pil:B1V", "h3:B1", "h3:B1"],
    ["3.1", "st_radar", "h3pil:B1V", "hcyk:A1Cy", "h3pil:A1H", "radar:Radar 1", "radar:Radar 4"],
    ["6.1", "st_hoj", "hcyk:A1Cy", "h3pil:A1H", "h3pil:A1H", "h3pil:A2V"], ["7.1", "kombi", "h3pil:A1H", "h3pil:A1H", "h3pil:A1L", "h3pil:A1L", "h3:B2"],
    ["8.1", "st_radar", "h3pil:A1L", "h3pil:A1L", "h3pil:A1V", "h3pil:A1V", "radar:Radar 2"], ["9.1", "st_lav", "h3pil:A1V"],
    ["10.2", "st_lav", "h3pil:B1V", "h3:B2", "hfod:ag"], ["11.2", "st_radar", "h3:A2", "hcyk:A2Cy", "h3:B2", "h3:B2", "radar:Radar 3"],
    ["12.2", "st_lav", "hfod:ag"], ["13.2", "st_lav", "h3pil:A1V", "h3:A2", "hcyk:A2Cy", "tryk:FL"],
    ["14.2", "kombi", "h3pil:A2V", "h3:A2", "hfod:bf", "hfod:bf", "tryk:FL"], ["15.2", "st_hoj", "h3pil:A2V", "h3pil:A2V", "h3:A2", "h3:A2"],
    ["16.2", "st_lav", "hfod:bf", "hfod:bf", "tryk:FL"], ["17.1", "kombi", "h3:B1", "h3pil:A2V"], ["18.2", "st_lav", "hfod:bf", "tryk:FL"]] },
  "I0/I1": { kilde: "Tegning L3-ITS-I1-SP-001 rev. B (22.05.2024)", master: [
    ["1.1", "st_lav", "h3:B2", "h1pil:B2v", "h3:B1", "h1pil:B1h"], ["2.1", "st_radar", "h3:B2", "h1pil:B2h", "h3:B2", "h3:B1", "h1pil:B1v", "h3:B1", "radar:Radar 4"],
    ["3.2", "st_lav", "h3:A2", "h1pil:A2h", "h3pil:A1V", "trykas:FL+AS", "hfod:bg"], ["4.2", "st_hoj", "h3pil:A2V", "h3pil:A2V", "h3:A2", "h3:A2"],
    ["5.2", "st_lav", "trykas:FL+AS", "hfod:bg", "hfod:bg"], ["6.1", "st_radar", "h3pil:A2V", "h3:B2", "h1pil:B2h", "radar:Radar 1"],
    ["7.2", "st_lav", "trykas:FL+AS", "hfod:bg"], ["8.1", "st_hoj", "h3:B2", "h1pil:B2h", "h3:B2", "h3:B1", "h1pil:B1v"],
    ["9.1", "st_lav", "h3:B2", "h1pil:B2v", "h3:B1", "h3:A1", "h1pil:A1h"], ["10.2", "st_hoj", "h3:A1", "h1pil:A1h", "h3:A1"],
    ["11.2", "st_radar", "h3:A1", "h3:A1", "h3pil:A2V", "h3pil:A1V", "h3pil:A1V", "radar:Radar 2", "radar:Radar 3"], ["12.1", "st_lav", "h3:B1", "h1pil:B1h", "h3pil:A1V"],
    ["15.4", "st_hoj", "h3:D2", "h3:C2", "h3:C2"], ["16.4", "st_hoj", "h3:D1", "h3:D1"],
    ["17.5", "st_radar", "h3:C1", "h3:C2", "h3:C2", "hbus:D2Bus", "radar:Radar 5"], ["19.5", "st_lav", "hbus:D2Bus"],
    ["20.5", "st_hoj", "h3:D2", "h3:D2", "h3:D1"], ["21.5", "st_radar", "h3:C1", "h3:C1", "h3:C2", "radar:Radar 6", "radar:Radar 8"]] },
};
// Every other junction gets EXAMPLE poles on the same pattern until its drawing is read.
const MONSTER = { st_lav: ["h3", "tryk", "hfod"], st_radar: ["h3", "radar"], st_hoj: ["h3", "h3pil"], kombi: ["h3", "h3pil", "hcyk"] };
const MONSTER_MASTER = ["st_lav", "st_radar", "st_hoj", "st_lav", "kombi", "st_hoj", "st_lav", "st_radar"];
const GRUPPER = ["A1", "A2", "B1", "B2"];

// ---------- RESPONSE TIMES (Appendix A) ----------
// Fault catalogue: the failure situations of Appendix A "Response times" (TR p. 85-86; the tables for
// 01-05 and 05-01 are identical) in Danish, with checkpoints for inspection (tilsyn). The English Appendix A
// text is kept as reference. Entries without classes are not in Appendix A and are used for inspection only.
// Classes: 1h, 2h, 1wd (1 workday), <n>wd (5-20 workdays), aftale (by appointment). Appendix A sets response
// times only. With two classes the one that fits the case applies; until it is chosen, the strictest (first).
const DOKPUNKT = "ITS' rapport og fotos dokumenterer reparationen";
const FEJLKATALOG = [
  ["F-01", "Samlet anlæg", "Anlæg slukket", "1h", ["Anlægget er i normal drift, og alle signalgrupper er aktive", "Årsagen til nedlukningen er fundet og afhjulpet", "Fejlen har ikke gentaget sig i SCALA-loggen"], "Normal status alene viser ikke, at årsagen er fjernet.", "Junction (RTSS)", "RTSS powered off"],
  ["F-02", "Samlet anlæg", "Funktionsfejl: omløbstid og programmer", "2h", ["Korrekt program er aktivt", "Omløbstid og signalgrupper svarer til det godkendte program"], "Trafikstyrede tider varierer legitimt. Sammenlign med programgrundlaget.", "Junction (RTSS)", "Error on function (cycle time, programs etc.)"],
  ["F-03", "Samlet anlæg", "Samordningsfejl / mindre afvigelse i grøntider", "1wd aftale", ["Samordning og grøntider er genoprettet", "Ur, offset og programvalg stemmer"], "Notér hvilken periode du har observeret.", "Junction (RTSS)", "Error on function (coordination, minor abrivation on greentimes)"],
  ["F-04", "Samlet anlæg", "Påkørsel eller skade uden fastlagt fejltype", "2h", ["Alle skadede dele er fundet og repareret, ingen synlig restskade", "Normal funktion er genoprettet", "Ingen restfare på stedet", "Skaden er fotodokumenteret før reparation (skadevoldersag)"], "", "RTSS, general", "Collision or damage not classified"],
  ["L-01", "Lanterner", "Beskadiget lanterne med fare", "1h", ["Ingen løse, skarpe eller nedfaldstruede dele", "Lanterne, beslag og skærm er intakte og sidder rigtigt", "Signalet ses korrekt fra tilkørslen"], "Kun visuel kontrol fra sikkert sted. Ingen klatring.", "Signal heads", "Damaged (hazard)"],
  ["L-02", "Lanterner", "Drejet lanterne, vildledende for konfliktende retninger", "1h", ["Lanternen peger mod den rigtige trafik", "Ingen vildledende visning set fra konfliktende tilkørsler"], "Kan kun ses på stedet, ikke i SCALA.", "Signal heads", "Rotated, misleading for conflicting directions"],
  ["L-03", "Lanterner", "Risiko for nedfald fra beskadiget lanterne", "1h", ["Den fysiske fare er fjernet", "Ophæng og komponenter er genskabt korrekt"], "", "Signal heads", "Risk of crash"],
  ["L-04", "Lanterner", "Afskærmende specialskygge mangler", "2h", ["Korrekt specialskygge er monteret og intakt", "Signalet kan ikke ses fra forkerte retninger"], "", "Signal heads", "Shielding hood (turned hood) missing"],
  ["L-05", "Lanterner", "Beskadiget lanterne uden fare", "1wd", ["Lanterne, front, skærm og beslag er uden restskader", "Signalet virker"], "", "Signal heads", "Damaged (non-hazard)"],
  ["L-06", "Lanterner", "Drejet lanterne, nedsat eller manglende synlighed", "1wd", ["Retning og hældning er korrekt", "Signalet er synligt for den relevante trafik"], "Notér beplantning eller andet, der stadig skjuler signalet.", "Signal heads", "Rotated, reduced or missing visibility"],
  ["L-07", "Lanterner", "Almindelig skygge mangler", "10wd", ["Korrekt skygge er monteret og sidder fast", "Signalet er læsbart"], "", "Signal heads", "Ordinary hood missing"],
  ["L-08", "Lanterner", "Mindre fejl, utæthed, snavs eller klistermærker", "10wd aftale", ["Den anmeldte mangel er fjernet", "Front, symbol og samlinger er rene og tætte"], "", "Signal heads", "Other minor failures, leaks or disturbing dirt/stickers"],
  ["M-01", "Signalmaster", "Beskadiget mast med vælterisiko eller fare", "1h 2h", ["Masten er repareret eller udskiftet, ingen deformation eller restfare", "Stabiliteten er dokumenteret af ITS", "Lanterner på masten sidder og peger rigtigt"], "En lodret mast beviser ikke bæreevne. Kræv dokumentation.", "Signal poles", "Damaged pole (risk of tilting or hazard)"],
  ["M-02", "Signalmaster", "Åben luge med adgang til klemmer", "2h", ["Lugen er lukket og fastgjort", "Ingen adgang til klemmer eller synlige ledninger"], "Rør ikke ved eksponerede dele.", "Signal poles", "Open hatch (access to terminal block)"],
  ["M-03", "Signalmaster", "Beskadiget mast med stoplinjesignal", "1wd", ["Mast og stoplinjesignal står i korrekt placering og højde", "Signalet er synligt og peger rigtigt"], "", "Signal poles", "Damaged poles with stop line signal"],
  ["M-04", "Signalmaster", "Beskadiget mast uden fare", "1wd 10wd", ["Skade og deformation er udbedret", "Luger, mastnummer og udstyr er i orden"], "", "Signal poles", "Damaged pole (non-hazard)"],
  ["M-05", "Signalmaster", "Defekt eller utæt luge", "1wd 5wd", ["Luge og fastgørelse er intakt og tæt", "Eventuel fugtskade indvendigt er behandlet (ifølge ITS' dokumentation)"], "", "Signal poles", "Defect or unsealed hatch"],
  ["M-06", "Signalmaster", "Mast ude af lod (over 5 cm pr. meter)", "10wd aftale", ["Masten står i lod", "Signaludstyr på masten sidder i korrekt retning og niveau"], "", "Signal poles", "Out of plumb (more than 5 cm per meter)"],
  ["M-07", "Signalmaster", "Mindre fejl, utæthed, snavs eller klistermærker", "10wd aftale", ["Den anmeldte mangel er fjernet", "Mastnummer er synligt, og overfladen er intakt"], "", "Signal poles", "Other minor failures, leaks or disturbing dirt/stickers"],
  ["T-01", "Trykknapper", "Ingen eller permanent anmeldelse", "2h", ["Tryk giver anmeldelse og kvitteringslys", "Anmeldelsen ophører, som den skal", "Fodgængeren får grønt"], "", "Pedestrian push buttons", "Failure (non or permanent demand)"],
  ["T-02", "Trykknapper", "Beskadiget eller åben trykknap", "1h", ["Kapslingen er lukket og intakt", "Knappen sidder fast", "Tryk og kvitteringslys virker"], "", "Pedestrian push buttons", "Damaged or open"],
  ["T-03", "Trykknapper", "Mindre fejl, utæthed, snavs eller klistermærker", "5wd aftale", ["Knap, mærkning og kvitteringslys er rene og synlige", "Anmeldt utæthed er udbedret"], "", "Pedestrian push buttons", "Other minor failures, leaks or disturbing dirt/stickers"],
  ["A-01", "Akustiske signaler", "Beskadiget, ingen lyd eller fejl på tilknyttet tryk", "2h", ["Lydsignalet virker i både rød og grøn fase", "Komponenten er intakt", "Tilknyttet tryk virker"], "Lyd kan kun kontrolleres på stedet.", "Acoustic signals", "Damaged, no sound or push button failure"],
  ["A-02", "Akustiske signaler", "Taktil pil mangler, er forkert rettet, løs eller defekt", "1wd", ["Pilen er monteret, intakt og sidder fast", "Pilen peger i krydsningsretningen"], "", "Acoustic signals", "Tactile arrow missing, wrong direction, loose or defect"],
  ["A-03", "Akustiske signaler", "Mindre fejl, snavs eller klistermærker", "10wd", ["Lydåbning, pil og tryk er fri for snavs og klistermærker", "Komponenten virker"], "", "Acoustic signals", "Other minor failures or disturbing dirt/stickers"],
  ["K-01", "Kabler", "Fejl på kommunikationskabel", "1wd 10wd", ["Kommunikation og data i SCALA er genoprettet", "Ingen gentagne udfald siden reparationen"], "Online-symbol alene viser ikke stabilitet. Se loggen.", "Cables", "Failure on communication cables"],
  ["K-02", "Kabler", "Signalringkabel: anlæg slukket eller risiko for nedlukning", "2h", ["Normal signalfunktion er genoprettet", "Kabelfejlen er dokumenteret udbedret (målerapport)"], "", "Cables", "Failure on signal ring cables (switch off RTSS or with risk of switching off)"],
  ["K-03", "Kabler", "Signalringkabel: fejl uden nedlukning", "10wd aftale", ["Kabelfejlen er udbedret uden følgefejl på signalgrupper", "Ingen synlige ubeskyttede kabler"], "", "Cables", "Failure on signal ring cables (without switch off RTSS)"],
  ["S-01", "Signallys", "Flere røde lys defekte i samme signalgruppe", "2h", ["Alle røde lys i gruppen lyser", "Årsag og følgefejl er afklaret"], "En ophørt alarm beviser ikke, at alle røde lys virker. Se efter.", "Signal units", "Several red lights out in same signal group"],
  ["S-02", "Signallys", "Første røde lys defekt i en signalgruppe", "1wd", ["Det konkrete røde lys lyser og ses tydeligt"], "", "Signal units", "1st red light out in a signal group"],
  ["S-03", "Signallys", "Flere grønne/gule lys defekte i samme signalgruppe", "1wd", ["Alle berørte lys virker i hver signalfase"], "", "Signal units", "Several green / yellow lights out in same signal group"],
  ["S-04", "Signallys", "Første grønne eller gule lys defekt i en signalgruppe", "5wd", ["Det konkrete lys virker med korrekt farve og symbol"], "Kontrollér den konkrete lanterne, ikke en anden i samme gruppe.", "Signal units", "1st green or 1st yellow out in a signal group"],
  ["S-05", "Signallys", "Grøn 1-lys pil defekt", "2h", ["Pilen lyser med korrekt symbol og retning", "Pilen hører til den rigtige signalgruppe"], "", "Signal units", "Green 1-light arrow out"],
  ["S-06", "Signallys", "Kvitteringslys eller lys i cykelsymbol defekt", "5wd", ["Kvitteringslys/cykelsymbol lyser tydeligt i korrekt tilstand"], "", "Signal units", "Acknowledgement light or light in bicycle symbol out"],
  ["D-01", "Detektorer", "Ikke klassificeret detektorfejl", "2h", ["Fejl, detektorfelt og berørt funktion er identificeret", "Fejlen er afhjulpet"], "", "Detectors", "Non-classified error"],
  ["D-02", "Detektorer", "Manglende køretøjsanmeldelse / signalgruppe aktiveres ikke", "1h", ["Køretøjer registreres i det rigtige felt", "Signalgruppen aktiveres af anmeldelsen"], "Sammenhold trafikken på stedet med indgangen i SCALA.", "Detectors", "Missing demand of vehicles (missing activation of signal group)"],
  ["D-03", "Detektorer", "Detektorfejl med påvirkning af omløb og programmer", "2h", ["Ingen falsk, manglende eller fastholdt anmeldelse", "Signalforløbet er normalt"], "", "Detectors", "Failure with consequence of cycle and programs"],
  ["D-04", "Detektorer", "Radar/video: opsætning eller kalibrering", "5wd aftale", ["Det rigtige felt er dækket", "Trafikanter registreres korrekt, ingen fejlanmeldelser"], "", "Detectors", "Defect radar/video setup and calibration (with minor consequences)"],
  ["D-05", "Detektorer", "Defekt induktiv sløjfe", "20wd", ["Sløjfen registrerer trafik", "Fræsning og forsegling er intakt"], "Ingen ophold i kørebanen.", "Detectors", "Defect inductive coil (with minor consequences)"],
  ["D-06", "Detektorer", "Defekt detektorkabel", "1wd 10wd", ["Detektorsignalet er stabilt på korrekt indgang", "Kabelreparationen er dokumenteret"], "", "Detectors", "Defect detector cable"],
  ["D-07", "Detektorer", "Manglende busprioritering", "5wd aftale", ["Bussen anmeldes korrekt", "Busprioriteringen virker for den berørte retning"], "Prioritering er ikke altid øjeblikkeligt grønt.", "Detectors", "Missing bus prioritisation"],
  ["R-01", "Styreapparat/skab", "Fejl på betjeningspanel uden kritisk skade", "5wd aftale", ["Betjenings- og visningsfunktioner virker (ifølge ITS' test)", "Normal drift er upåvirket"], "", "RTSCC", "Failure on control panel (non critical damage)"],
  ["R-02", "Styreapparat/skab", "Programur: fejl eller skade", "1wd aftale", ["Tid og dato er korrekt og synkroniseret", "Anlægget vælger de rigtige programmer"], "", "RTSCC", "Program clock (failure/damage)"],
  ["R-03", "Styreapparat/skab", "Åbent styreskab", "2h", ["Skabet er lukket og aflåst", "Ingen tilgængelige elektriske dele eller restskader"], "", "RTSCC", "Open cabinet"],
  ["R-04", "Styreapparat/skab", "Beskadiget styreskab", "5wd aftale", ["Kabinet, dør og fastgørelse er i orden", "Indvendige følgefejl er dokumenteret udbedret"], "", "RTSCC", "Damaged cabinat"],
  ["R-05", "Styreapparat/skab", "Mindre fejl, utæthed, snavs eller klistermærker", "10wd aftale", ["Den anmeldte mangel er fjernet", "Skabet er tæt"], "", "RTSCC", "Other minor failures, leaks or disturbing dirt/stickers"],
  ["P-01", "Manuel letbaneprioritering", "Kontakt til manuel letbaneprioritering (TR 4.10): fejl eller skade", "", ["Kontakten er intakt, fastgjort og lukket/aflåst", "Aktivering giver en prioriteringsanmodning, som kan ses i SCALA", "Letbanen får prioritering som specificeret, og anmodningen ophører igen"], "Står ikke i Appendix A. Påvirker fejlen letbaneprioriteringen, skal den udbedres inden for responstiden (note i Appendix A)."],
  ["X-02", "Tværgående", "Midlertidig løsning efter akut reparation", "", ["Sluttilstanden er sikker", "Midlertidige dele er erstattet med permanente inden for én uge"], ""],
  ["X-03", "Tværgående", "Dokumentation efter ændring", "", ["Komponent, signalgruppe og detektorfelt svarer til dokumentationen", "Tegninger og digital dokumentation er opdateret"], ""],
  ["X-04", "Tværgående", "Fejl med påvirkning af letbaneprioritering", "", ["Letbanens anmeldelse og prioritering virker igen", "Signalforløbet svarer til godkendt grundlag"], ""],
].map(([id, omraade, situation, klasser, checks, tip, enOmr, enSit]) => ({ id, omraade, situation, klasser: klasser ? klasser.split(" ") : [], checks: [...checks, DOKPUNKT], tip,
  en: enSit ? { omraade: enOmr, situation: enSit } : null, kunTilsyn: !klasser }));
const FEJL = dict(Object.fromEntries(FEJLKATALOG.map(f => [f.id, f])));
// Cases and reports store { id, omraade, situation }; older data stored the English Appendix A text
function normFejl(f) {
  if (!f) return null;
  const x = FEJL[f.id] || FEJLKATALOG.find(k => (k.en && k.en.omraade === f.omraade && k.en.situation === f.situation) || (k.omraade === f.omraade && k.situation === f.situation));
  return x ? { id: x.id, omraade: x.omraade, situation: x.situation } : null;
}
// Appendix A has one table for failures registered 01:00-05:00 and one for 05:00-01:00. The copies
// received are identical, so both windows use the same catalogue; a different night table goes here.
const RESPONSTABEL = { nat: FEJLKATALOG, dag: FEJLKATALOG };
// Areas ITS and reports choose from (Appendix A); inspection may also use the extra types
const OMRAADER = [...new Set(FEJLKATALOG.filter(f => !f.kunTilsyn).map(f => f.omraade))];
const OMRAADER_TILSYN = [...new Set(FEJLKATALOG.map(f => f.omraade))];
const vinduet = tid => tid >= "01:00" && tid < "05:00" ? "nat" : "dag";
const fejlOpslag = (f, tid) => { const n = normFejl(f); return n ? RESPONSTABEL[vinduet(tid || "")].find(x => x.id === n.id) : undefined; };
const KLASSE = { "1h": "Klasse 1 · 1 time", "2h": "Klasse 2 · 2 timer", "1wd": "Klasse 3 · 1 arbejdsdag", aftale: "Klasse 5 · efter aftale" };
const klasseNavn = k => KLASSE[k] || `Klasse 4 · ${parseInt(k)} arbejdsdage`;

// Danish public holidays, used when counting workdays
const paaske = y => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
  h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
  mon = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1; return `${y}-${pad(mon)}-${pad(day)}`; };
const HELLIGDAGE = {};
const helligdage = y => HELLIGDAGE[y] ||= new Set([`${y}-01-01`, ...[-3, -2, 0, 1, 39, 49, 50].map(n => addDays(paaske(y), n)), `${y}-06-05`, `${y}-12-25`, `${y}-12-26`]);
const arbejdsdag = d => { const w = weekday(d); return w >= 1 && w <= 5 && !helligdage(+d.slice(0, 4)).has(d); };
// Stamps are "YYYY-MM-DD HH:MM"
const stampMin = st => { const [d, t] = st.split(" "); const [h, m] = t.split(":").map(Number); return dayNo(d) * 1440 + h * 60 + m; };
const minStamp = n => { const d = new Date(Math.floor(n / 1440) * 864e5).toISOString().slice(0, 10), r = n % 1440; return `${d} ${pad(Math.floor(r / 60))}:${pad(r % 60)}`; };
function frist(reg, klasse) {
  if (klasse === "1h") return minStamp(stampMin(reg) + 60);
  if (klasse === "2h") return minStamp(stampMin(reg) + 120);
  const n = klasse === "1wd" ? 1 : parseInt(klasse);
  if (!n) return null;
  let [d, t] = reg.split(" ");
  for (let i = 0; i < n;) { d = addDays(d, 1); if (arbejdsdag(d)) i++; }
  return `${d} ${t}`;
}
const fmtMin = n => n < 60 ? `${n} min` : n < 1440 ? `${Math.floor(n / 60)} t ${n % 60} min` : `${Math.floor(n / 1440)} d ${Math.floor(n % 1440 / 60)} t`;
const isStamp = s => /^\d{4}-\d{2}-\d{2} ([01]\d|2[0-3]):[0-5]\d$/.test(s || "");
const isTime = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(s || "");
// Response time (Appendix A sets response times only). With two classes the case's chosen class applies
// (chosen at inspection), otherwise the strictest. Whether the work was finished within the response time
// is shown as information only: Appendix A requires it only for faults that are a hazard or affect light rail priority.
function responsTid(c) {
  const f = fejlOpslag(c.fejl, c.tid);
  if (!f || !c.dato || !isTime(c.tid)) return null;
  const reg = `${c.dato} ${c.tid}`, tal = f.klasser.filter(k => k !== "aftale"), aftale = f.klasser.includes("aftale");
  const valgt = tal.includes(c.klasse), klasse = valgt ? c.klasse : tal[0] || null;
  const r = { f, reg, vindue: vinduet(c.tid), aftale, klasse, valgt, flere: tal.length > 1, muligeKlasser: tal, respFrist: klasse ? frist(reg, klasse) : null };
  if (isStamp(c.start)) { r.respons = stampMin(c.start) - stampMin(reg); if (r.respFrist) r.respSent = Math.max(0, stampMin(c.start) - stampMin(r.respFrist)); }
  if (isStamp(c.start) && isStamp(c.slut)) r.varighed = stampMin(c.slut) - stampMin(c.start);
  if (isStamp(c.slut) && r.respFrist) r.faerdigSent = Math.max(0, stampMin(c.slut) - stampMin(r.respFrist));
  return r;
}

// ---------- EXAMPLE CASES ----------
// afvist: post rejected; gAntal: approved quantity when adjusted; komm: controller comment on the post
const L = (post, antal, o) => ({ post, antal, pris: POST[post].pris, afvist: false, gAntal: null, komm: "", ...o });
const sent = (dato, tid, extra) => [{ fra: LEV, tid: `${dato} ${tid}`, handling: "Indsendt", tekst: "", filer: [] }, ...(extra || [])];
const SEED = [
  { id: "h7", anmFiler: ["OCC_fejlmelding_feb.pdf"], sagsnr: "ITS-26-0218", anlaeg: "L14", dato: "2026-02-10", tid: "07:40", anmelder: { type: "OCC", navn: "OCC, vagthavende", ref: "OCC-26-02-044", siemens: "Ja", siemensRef: "SCS 4398811" }, type: "Drift", fejl: { omraade: "Detectors", situation: "Missing demand of vehicles (missing activation of signal group)" }, start: "2026-02-10 08:25", slut: "2026-02-10 10:10", anmeldelse: "Letbanen får ikke grønt fra nord.", arbejde: "Radar 2 (mast 2.1) defekt. Udskiftet og kalibreret.", tekniker: "Mads Krogh", linjer: [L("x.5.1.2", 1), L("x.5.3.40", 1)], filer: ["foto_radar_feb.jpg"], status: "godkendt", eksporteret: true,
    udskiftninger: [{ type: "radar", fjern: "L14/M2.1/2", aarsag: "Defekt komponent", serie: "RAD-26-10233", brugt: false, restLevetid: null }],
    log: sent("2026-02-10", "13:20", [{ fra: BYG, tid: "2026-02-12 09:00", handling: "Godkendt", tekst: "", filer: [] }]) },
  { id: "h8", anmFiler: ["OCC_fejlmelding_jun.pdf"], sagsnr: "ITS-26-0655", anlaeg: "L14", dato: "2026-06-18", tid: "16:05", anmelder: { type: "OCC", navn: "OCC, vagthavende", ref: "OCC-26-06-129", siemens: "Ja", siemensRef: "SCS 4430267" }, type: "Drift", fejl: { omraade: "Detectors", situation: "Missing demand of vehicles (missing activation of signal group)" }, start: "2026-06-18 17:40", slut: "2026-06-18 19:00", anmeldelse: "Letbanen får ikke grønt fra nord.", arbejde: "Radar 2 (mast 2.1) defekt igen. Udskiftet.", tekniker: "Ali Demir", linjer: [L("x.4.1.3", 1), L("x.5.3.40", 1), L("x.5.1.3", 1)], filer: ["foto_radar_jun.jpg"], status: "godkendt", eksporteret: true,
    udskiftninger: [{ type: "radar", fjern: "h7/0", aarsag: "Defekt komponent", serie: "RAD-26-11870", brugt: false, restLevetid: null }],
    log: sent("2026-06-19", "08:10", [{ fra: BYG, tid: "2026-06-22 10:40", handling: "Godkendt", tekst: "", filer: [] }]) },
  { id: "h1", anmFiler: ["serviceplan_2026.pdf"], sagsnr: "ITS-26-0412", anlaeg: "GL9", dato: "2026-03-12", tid: "09:00", anmelder: { type: "Bygherre", navn: "Serviceplan", ref: "" }, type: "Eftersyn", fejl: null, start: "2026-03-12 09:00", slut: "2026-03-12 12:30", anmeldelse: "Planlagt forårseftersyn.", arbejde: "Eftersyn udført jf. tjekliste. Lamper, knapper og detektorer testet.", tekniker: "Jonas Hviid", linjer: [L("x.5.7.4", 1)], filer: ["tjekliste_GL9_marts.pdf"], status: "godkendt", eksporteret: true,
    log: sent("2026-03-12", "15:10", [{ fra: BYG, tid: "2026-03-16 08:40", handling: "Godkendt", tekst: "", filer: [] }]) },
  { id: "h6", anmFiler: ["serviceplan_2026.pdf"], sagsnr: "ITS-26-0941", anlaeg: "B5", dato: "2026-09-02", tid: "07:30", anmelder: { type: "Bygherre", navn: "Serviceplan", ref: "" }, type: "Eftersyn", fejl: null, start: "2026-09-02 07:30", slut: "2026-09-02 10:45", anmeldelse: "Planlagt efterårseftersyn.", arbejde: "Eftersyn udført jf. tjekliste. Detektorer justeret.", tekniker: "Jonas Hviid", linjer: [L("x.5.7.4", 1)], filer: ["tjekliste_B5_sept.pdf"], status: "godkendt", eksporteret: true,
    log: sent("2026-09-02", "14:30", [{ fra: BYG, tid: "2026-09-04 10:15", handling: "Godkendt", tekst: "", filer: [] }]) },
  { id: "h2", anmFiler: ["serviceplan_2026.pdf"], sagsnr: "ITS-26-0988", anlaeg: "GL9", dato: "2026-09-08", tid: "08:30", anmelder: { type: "Bygherre", navn: "Serviceplan", ref: "" }, type: "Eftersyn", fejl: null, start: "2026-09-08 08:30", slut: "2026-09-08 11:40", anmeldelse: "Planlagt efterårseftersyn.", arbejde: "Eftersyn udført jf. tjekliste. 1 LED-lampe skiftet (indeholdt).", tekniker: "Jonas Hviid", linjer: [L("x.5.7.4", 1)], filer: ["tjekliste_GL9_sept.pdf"], status: "godkendt", eksporteret: true,
    log: sent("2026-09-08", "14:00", [{ fra: BYG, tid: "2026-09-10 09:05", handling: "Godkendt", tekst: "", filer: [] }]) },
  { id: "h5", udskiftninger: [{ type: "h3", fjern: "L3/M1.1/1", aarsag: "Defekt komponent", serie: "H3-26-30021", brugt: false, restLevetid: null }], anmFiler: ["mail_LTK_fejlmelding.eml"], sagsnr: "ITS-26-1121", anlaeg: "L3", dato: "2026-10-15", tid: "08:00", anmelder: { type: "Vejmyndighed", navn: "Lyngby-Taarbæk Kommune, Trafik", ref: "LTK-26-5502" }, type: "Drift", fejl: { omraade: "Signal units", situation: "1st red light out in a signal group" }, start: "2026-10-15 13:00", slut: "2026-10-15 16:00", anmeldelse: "Signalhoved for venstresving viser svagt rødt lys.", arbejde: "Flere LED-moduler udbrændt. Signalhoved udskiftet og anlæg testet.", tekniker: "Sara Lund", linjer: [L("x.5.1.2", 4, { gAntal: 3, komm: "Montage af ét signalhoved er normeret til 3 timer." }), L("x.5.3.16", 1), L("x.5.5.2", 1), L("x.5.2.3", 3), L("x.5.2.2", 2, { afvist: true, komm: "Liftbil ikke nødvendig. Signalhovedet sidder i 3 m højde på eksisterende mast." })], filer: ["foto_gammelt_signalhoved.jpg", "foto_nyt_signalhoved.jpg"], status: "delvis", eksporteret: true,
    log: sent("2026-10-15", "16:20", [{ fra: BYG, tid: "2026-10-17 10:30", handling: "Delvist godkendt", tekst: "Post 2.05 afvist og antal justeret på post 2.03. Se kommentarerne på linjerne.", filer: [] }]) },
  { id: "h3", anmFiler: ["mail_herlev_fejlmelding.eml"], sagsnr: "ITS-26-1162", anlaeg: "H4", dato: "2026-10-21", tid: "10:40", anmelder: { type: "Vejmyndighed", navn: "Herlev Kommune, Vej & Park", ref: "HK-2026-3318" }, type: "Drift", fejl: { omraade: "Junction (RTSS)", situation: "RTSS powered off" }, start: "2026-10-21 11:25", slut: "2026-10-21 13:10", anmeldelse: "Mørkt anlæg, Herlev Hovedgade.", arbejde: "Fejlsøgt styreapparat. Sikring udløst pga. fugt i kabelskab. Tørret ud og genstartet.", tekniker: "Mads Krogh", linjer: [L("x.5.1.2", 2)], filer: ["foto_kabelskab.jpg", "mail_herlev.eml"], status: "godkendt", eksporteret: false,
    log: sent("2026-10-21", "15:05", [{ fra: BYG, tid: "2026-10-23 09:12", handling: "Godkendt", tekst: "", filer: [] }]) },
  { id: "h4", udskiftninger: [{ type: "st_lav", fjern: "G6/M1.1", aarsag: "Påkørsel", serie: "STL-26-00412", brugt: false, restLevetid: null }], sagsnr: "ITS-26-1187", anlaeg: "G6", dato: "2026-10-24", tid: "02:40", anmelder: { type: "Politi", navn: "Københavns Vestegns Politi", ref: "J.nr. 0100-84321-00917-26" }, type: "Skade", fejl: { omraade: "Signal poles", situation: "Damaged pole (risk of tilting or hazard)" }, start: "2026-10-24 03:25", slut: "2026-10-24 04:35", anmeldelse: "Signalmast påkørt i Buddinge Rundkørslen. Mast ligger på cykelstien.", arbejde: "Pladsen sikret og afspærret. Mast nr. 4 fjernet, ny mast og fundament etableret, signalhoved genmonteret og anlæg testet.", tekniker: "Sara Lund", linjer: [L("x.4.1.3", 1), L("x.5.2.3", 2), L("x.5.3.7", 1), L("x.5.5.6", 1), L("x.5.2.2", 2), L("x.5.1.3", 3)], filer: ["foto_1.jpg", "foto_2.jpg", "foto_3.jpg", "foto_ny_mast.jpg", "politirapport.pdf"], status: "godkendt", eksporteret: false,
    log: sent("2026-10-24", "11:30", [{ fra: BYG, tid: "2026-10-26 08:55", handling: "Godkendt", tekst: "Sendes videre til regres hos skadevolders forsikring.", filer: [] }]) },
  { id: "c4", udskiftninger: [{ type: "tryk", fjern: "B3/M1.1/2", aarsag: "Påkørsel", serie: "TRY-26-77310", brugt: false, restLevetid: null }], sagsnr: "ITS-26-1191", anlaeg: "B3", dato: "2026-10-22", tid: "17:50", anmelder: { type: "Politi", navn: "Københavns Vestegns Politi", ref: "J.nr. 0100-84321-00954-26" }, type: "Skade", fejl: { omraade: "Pedestrian push buttons", situation: "Damaged or open" }, start: "2026-10-22 18:35", slut: "2026-10-22 20:00", anmeldelse: "Påkørt trykknapstander, Park Allé.", arbejde: "Stander rettet op, trykknapboks udskiftet.", tekniker: "Ali Demir", linjer: [L("x.4.1.3", 1), L("x.5.3.20", 1), L("x.5.1.3", 1.5)], filer: ["foto_efter.jpg"], status: "retur", eksporteret: false,
    log: sent("2026-10-23", "08:15", [{ fra: BYG, tid: "2026-10-24 13:20", handling: "Sendt retur", tekst: "Der mangler fotos af skaden før udbedring, og politiets kvittering. Vi skal bruge begge dele til regres. Se skabelonen for fotodokumentation.", filer: ["skabelon_fotodokumentation.pdf"] }]) },
  { id: "c1", udskiftninger: [{ type: "radar", fjern: "h8/0", aarsag: "Defekt komponent", serie: "RAD-26-12544", brugt: false, restLevetid: null }, { type: "udgang", fjern: "L14/S/udgang1", aarsag: "Defekt komponent", serie: "UDG-26-55120", brugt: false, restLevetid: null }], anmFiler: ["OCC_fejlmelding.pdf"], sagsnr: "ITS-26-1190", anlaeg: "L14", dato: "2026-10-23", tid: "10:15", anmelder: { type: "OCC", navn: "OCC, vagthavende", ref: "OCC-26-10-231", siemens: "Ja", siemensRef: "SCS 4471123" }, type: "Drift", fejl: { omraade: "Detectors", situation: "Missing demand of vehicles (missing activation of signal group)" }, start: "2026-10-23 10:58", slut: "2026-10-23 13:30", anmeldelse: "Letbanen får ikke grønt fra nord. Mistanke om defekt radar.", arbejde: "Radar 2 (mast 2.1) defekt. Udskiftet og kalibreret. Udgangskort 1 i styreskabet defekt og udskiftet.", tekniker: "Mads Krogh", linjer: [L("x.5.1.2", 1.5), L("x.5.3.40", 1, { filer: { fotoDN: ["foto_radar_defekt.jpg", "foto_radar_ny.jpg"], defekt: ["radar_fejllog.txt"], kal: ["kalibrering.pdf"] } }), L("x.7.1.3", 1)], filer: ["foto_styreskab.jpg"], status: "afventer", log: sent("2026-10-23", "15:40") },
  { id: "c2", anmFiler: ["mail_herlev_fejlmelding.eml"], sagsnr: "ITS-26-1193", anlaeg: "H4", dato: "2026-10-22", tid: "08:30", anmelder: { type: "Vejmyndighed", navn: "Herlev Kommune, Vej & Park", ref: "HK-2026-3318" }, type: "Drift", fejl: { omraade: "Junction (RTSS)", situation: "RTSS powered off" }, start: "2026-10-22 09:20", slut: "2026-10-22 10:45", anmeldelse: "Mørkt anlæg, Herlev Hovedgade.", arbejde: "Fejlsøgt styreapparat. Fugt i kabelskab, sikring genindkoblet.", tekniker: "Mads Krogh", linjer: [L("x.5.1.2", 2)], filer: ["foto_kabelskab.jpg"], status: "afventer", log: sent("2026-10-24", "09:02") },
  { id: "c3", anmFiler: ["serviceplan_2026.pdf"], sagsnr: "ITS-26-1195", anlaeg: "GL9", dato: "2026-10-20", tid: "09:15", anmelder: { type: "Bygherre", navn: "Serviceplan", ref: "" }, type: "Eftersyn", fejl: null, start: "2026-10-20 09:15", slut: "2026-10-20 12:20", anmeldelse: "Halvårligt eftersyn.", arbejde: "Eftersyn udført jf. tjekliste.", tekniker: "Jonas Hviid", linjer: [L("x.5.7.4", 1), L("x.5.1.2", 1)], filer: ["tjekliste_GL9_okt.pdf"], status: "afventer", log: sent("2026-10-25", "10:30") },
  { id: "c5", udskiftninger: [{ type: "tryk", fjern: "L7/M1.1/2", aarsag: "Hærværk", serie: "TRY-26-77402", brugt: false, restLevetid: null }], sagsnr: "ITS-26-1198", anlaeg: "L7", dato: "2026-10-27", tid: "14:05", anmelder: { type: "Vejmyndighed", navn: "Lyngby-Taarbæk Kommune", ref: "LTK-26-5611" }, type: "Skade", fejl: { omraade: "Pedestrian push buttons", situation: "Damaged or open" }, start: "2026-10-27 14:40", slut: "2026-10-27 15:20", anmeldelse: "Trykknapboks smadret ved Banegårdspladsen.", arbejde: "Trykknapboks udskiftet. Forbindelse testet.", tekniker: "Ali Demir", linjer: [L("x.4.1.3", 1), L("x.5.3.20", 1), L("x.5.1.3", 1)], filer: ["foto_skade.jpg"], status: "afventer", log: sent("2026-10-27", "16:10") },
  { id: "c6", udskiftninger: [{ type: "tryk", fjern: "GL5/M1.1/2", aarsag: "Vejr/vand", serie: "TRY-26-77455", brugt: false, restLevetid: null }], anmFiler: ["mail_glostrup.eml"], sagsnr: "ITS-26-1199", anlaeg: "GL5", dato: "2026-10-27", tid: "09:20", anmelder: { type: "Vejmyndighed", navn: "Glostrup Kommune", ref: "GK-26-771" }, type: "Drift", fejl: { omraade: "Pedestrian push buttons", situation: "Failure (non or permanent demand)" }, start: "2026-10-27 10:30", slut: "2026-10-27 11:45", anmeldelse: "Fodgængerknap reagerer ikke, Fabriksparken.", arbejde: "Trykknapboks defekt (vandindtrængning). Udskiftet og testet.", tekniker: "Ali Demir", linjer: [L("x.5.3.20", 1), L("x.5.5.4", 1), L("x.5.1.2", 1)], filer: ["foto_foer.jpg", "foto_efter.jpg"], status: "afventer", log: sent("2026-10-27", "13:45") },
  { id: "c7", udskiftninger: [{ type: "st_lav", fjern: "h4/0", aarsag: "Påkørsel", serie: "STL-26-00431", brugt: false, restLevetid: null }], sagsnr: "ITS-26-1200", anlaeg: "G6", dato: "2026-10-27", tid: "13:00", anmelder: { type: "Politi", navn: "Københavns Vestegns Politi", ref: "J.nr. 0100-84321-00917-26" }, type: "Skade", fejl: { omraade: "Signal poles", situation: "Damaged pole (non-hazard)" }, start: "2026-10-27 13:30", slut: "2026-10-27 16:00", anmeldelse: "Efterarbejde på påkørt mast.", arbejde: "Fundament efterjusteret og afspærring fjernet.", tekniker: "Sara Lund", linjer: [L("x.5.3.7", 1), L("x.5.2.3", 3), L("x.5.1.2", 2)], filer: ["foto_efterarbejde.jpg"], status: "afventer", log: sent("2026-10-27", "17:30") },
  { id: "c8", udskiftninger: [{ type: "udgang", fjern: "G9a+G9b/S/udgang2", aarsag: "Defekt komponent", serie: "UDG-26-55203", brugt: false, restLevetid: null }], anmFiler: ["VD_trafikcenter_fejlmelding.eml"], sagsnr: "ITS-26-1202", anlaeg: "G9a+G9b", dato: "2026-10-28", tid: "06:10", anmelder: { type: "Vejmyndighed", navn: "Vejdirektoratet, Trafikcenter", ref: "VD-TC-88213" }, type: "Drift", fejl: { omraade: "Junction (RTSS)", situation: "Error on function (cycle time, programs etc.)" }, start: "2026-10-28 07:05", slut: "2026-10-28 09:30", anmeldelse: "Gult blink på anlægget ved Hillerødmotorvejen.", arbejde: "Styreapparat-modul fejlede. Modul udskiftet, anlæg kører normalt program.", tekniker: "Mads Krogh", linjer: [L("x.4.1.3", 1), L("x.7.1.3", 1), L("x.5.1.3", 1)], filer: ["fejllog.txt", "foto_modul.jpg"], status: "afventer", log: sent("2026-10-28", "08:05") },
  { id: "c9", anm: "r3", observeret: "2026-10-29 08:40", aabnet: "2026-10-29 09:20", sagsnr: "ITS-26-1205", anlaeg: "L7", dato: "2026-10-29", tid: "09:05", anmelder: { type: "Bygherre", navn: "Hovedstadens Letbane, Mette Sørensen", ref: "AN-26-0040" }, type: "Drift", fejl: { omraade: "Detectors", situation: "Defect radar/video setup and calibration (with minor consequences)" }, start: "2026-10-29 11:10", slut: "", anmeldelse: "Letbanen får sent grønt ved Banegårdspladsen. Radar 2 ser ud til at miste letbanetoget.", arbejde: "Radar 2 fejlsøgt. Kalibrering hjalp ikke, ny radar er bestilt.", tekniker: "Ali Demir", linjer: [L("x.5.1.2", 1.5)], filer: [], status: "igang", log: [{ fra: LEV, tid: "2026-10-29 09:31", handling: "Oprettet", tekst: "", filer: [] }] },
].map((c, i) => ({ anmFiler: [], udskiftninger: [], estimat: [], ...c, seq: i + 1 }));
// Example inspections: one approved, one with a deviation that is still open
const SEED_TILSYN = [
  { id: "t1", nr: "T-2026-001", dato: "2026-10-28", sag: "c6", kryds: "GL5", sagsnr: "ITS-26-1199", komponent: "Mast 1.1 · trykknap FL", fejl: "T-01", klasse: "", metode: "Fysisk på stedet",
    checks: [{ t: "Tryk giver anmeldelse og kvitteringslys", s: "ok" }, { t: "Anmeldelsen ophører, som den skal", s: "ok" }, { t: "Fodgængeren får grønt", s: "ok" }, { t: DOKPUNKT, s: "ok" }],
    anmeldt: "", start: "", slut: "", aftalt: false, note: "Testet tre gange. Virker.", fotos: [], afvStatus: "Åben", lukket: "", fejlmelding: null, af: "Bygherre", oprettet: "2026-10-28 09:40", opdateret: "2026-10-28 09:40" },
  { id: "t2", nr: "T-2026-002", dato: "2026-10-28", sag: "c5", kryds: "L7", sagsnr: "ITS-26-1198", komponent: "Mast 1.1 · trykknap FL", fejl: "T-02", klasse: "", metode: "Fysisk på stedet",
    checks: [{ t: "Kapslingen er lukket og intakt", s: "afv" }, { t: "Knappen sidder fast", s: "ok" }, { t: "Tryk og kvitteringslys virker", s: "ok" }, { t: DOKPUNKT, s: "ik" }],
    anmeldt: "", start: "", slut: "", aftalt: false, note: "Låget er ikke skruet helt fast. Der kan komme vand ind.", fotos: [], afvStatus: "Åben", lukket: "", fejlmelding: null, af: "Bygherre", oprettet: "2026-10-28 10:15", opdateret: "2026-10-28 10:15" },
];

// Example fault reports made in AAMS by road authorities and the Employer
const SEED_REPORTS = [
  { id: "r3", nr: "AN-26-0040", tid: "2026-10-29 09:05", anlaeg: "L7", lokalitet: "Letbanens overkørsel, østlig side", fejl: { omraade: "Detectors", situation: "Defect radar/video setup and calibration (with minor consequences)" }, observeret: "2026-10-29 08:40",
    beskrivelse: "Letbanen får sent grønt ved Banegårdspladsen. Radar 2 ser ud til at miste letbanetoget.", kontakt: { navn: "Mette Sørensen", tlf: "" }, anmelder: { type: "Bygherre", org: "Hovedstadens Letbane" }, filer: ["OCC_logudtræk.pdf"], aabnet: { tid: "2026-10-29 09:20", af: "ITS Teknik" }, sag: "c9", sagsnr: "ITS-26-1205" },
  { id: "r1", nr: "AN-26-0041", tid: "2026-10-30 07:52", anlaeg: "GL7", lokalitet: "Fodgængerovergangen, nordlig side", fejl: { omraade: "Signal units", situation: "1st red light out in a signal group" }, observeret: "2026-10-30 07:30",
    beskrivelse: "Rødt lys er gået ud i fodgængersignalet over Kindebjergvej.", kontakt: { navn: "Peter Holm, Vej og Park", tlf: "" }, anmelder: { type: "Vejmyndighed", org: "Glostrup Kommune" }, filer: ["foto_fodgaengersignal.jpg"], aabnet: null, sag: null, sagsnr: null },
  { id: "r2", nr: "AN-26-0042", tid: "2026-10-30 21:40", anlaeg: "G2a+G2b", lokalitet: "Frakørselsrampen fra Motorring 3", fejl: { omraade: "Signal heads", situation: "Rotated, misleading for conflicting directions" }, observeret: "2026-10-30 21:15",
    beskrivelse: "Signalhovedet på rampen er drejet efter blæsten og kan ses fra den forkerte retning.", kontakt: { navn: "Trafikcentret, vagthavende", tlf: "" }, anmelder: { type: "Vejmyndighed", org: "Vejdirektoratet" }, filer: [], aabnet: { tid: "2026-10-30 21:52", af: "ITS Teknik" }, sag: null, sagsnr: null },
].map(r => ({ ...r, filer: r.filer.map(n => ({ id: null, name: n })) }));

// ---------- HELPERS ----------
const pad = n => String(n).padStart(2, "0");
// All timestamps are Danish time, whatever time zone the server or the browser runs in
const CPH = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const nowStamp = () => { const p = Object.fromEntries(CPH.formatToParts(new Date()).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`; };
const today = () => nowStamp().slice(0, 10);
const dkStamp = st => { if (!st) return ""; const [d, t] = st.split(" "); return `${dk(d)} kl. ${t}`; };
const dk = d => { if (!d) return ""; const [y, m, dd] = d.split("-"); return `${dd}.${m}.${y}`; };
const kr = n => n.toLocaleString("da-DK", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " kr";
const dayNo = d => { const [y, m, dd] = d.split("-").map(Number); return Date.UTC(y, m - 1, dd) / 86400000; };
const weekday = d => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); };
const WEEKDAYS = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
// a quantity that is not a number yet (being typed) counts as 0, never as NaN
const lineSum = l => Number.isFinite(Number(l.antal)) && l.antal !== null ? Math.round(Number(l.antal) * l.pris * 100) / 100 : 0;
const total = c => c.linjer.reduce((s, l) => s + lineSum(l), 0);
const lineApproved = l => l.afvist ? 0 : Math.round((l.gAntal ?? l.antal) * l.pris * 100) / 100;
const isApproved = c => c.status === "godkendt" || c.status === "delvis";
const approved = c => isApproved(c) ? c.linjer.reduce((s, l) => s + lineApproved(l), 0) : 0;
const isNormalHours = st => { const [d, t] = st.split(" "); return arbejdsdag(d) && t >= RULES.normalStart && t <= RULES.normalSlut; };
// A case needs sheet work when its approved amount or payer differs from what was transferred
const sheetPending = c => isApproved(c) ? !c.overfoert || c.overfoert.beloeb !== approved(c) : !!c.overfoert && c.overfoert.beloeb !== 0;
// Who pays: the junction's road authority, also for damage (it recovers the cost from the party at fault); ITS on warranty
const betalesAf = c => c.type === "Garanti" ? "Faktureres ikke (garanti)" : myndighed(c.anlaeg);
const addDays = (d, n) => new Date(Date.UTC(...d.split("-").map((x, i) => i === 1 ? x - 1 : +x)) + n * 864e5).toISOString().slice(0, 10);
const addMonths = (d, n) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, dd)).toISOString().slice(0, 10); };
const monthsBetween = (a, b) => (dayNo(b) - dayNo(a)) / 30.44;
const fmtAge = mdr => { if (mdr < 1) { const d = Math.round(mdr * 30.44); return `${d} ${d === 1 ? "dag" : "dage"}`; } if (mdr < 24) { const m = Math.round(mdr); return `${m} ${m === 1 ? "måned" : "måneder"}`; } return `${(mdr / 12).toFixed(1).replace(".", ",")} år`; };

// ---------- COMPONENT REGISTER ----------
// EXAMPLE installed base, generated the same way every time from the junction code. In the real system
// this comes from the as-built documentation. Each component sits in a slot, e.g. "L14/radar/N".
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hashSeed = s => [...s].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261);
let BASE = null;
// Ids are "<junction>/M<pole>" for poles, "<junction>/M<pole>/<n>" for equipment on a pole and
// "<junction>/S/<part>" for the controller cabinet; slot is the id without the junction.
function grundbestand() {
  if (BASE) return BASE;
  BASE = [];
  ANLAEG.forEach(a => {
    const r = mulberry(hashSeed(a.kode));
    const idrift = addDays("2023-06-01", Math.floor(r() * 730));
    const tegning = TEGNINGER[a.kode];
    const add = (slot, type, pos) => BASE.push({ id: `${a.kode}/${slot}`, anlaeg: a.kode, type, slot, pos, installeret: idrift, brugt: false, restLevetid: null,
      serie: `${type.replace(/_/g, "").slice(0, 3).toUpperCase()}-${idrift.slice(2, 4)}-${String(Math.floor(r() * 1e5)).padStart(5, "0")}`, garantiTil: addMonths(idrift, KTYPE[type].garanti), sag: null,
      kilde: tegning ? tegning.kilde : "Eksempel" });
    const n = 8 + Math.floor(r() * 8);
    const master = tegning ? tegning.master : Array.from({ length: n }, (_, i) => {
      const type = MONSTER_MASTER[i % MONSTER_MASTER.length], nr = `${i + 1}.${i < n / 2 ? 1 : 2}`;
      return [nr, type, ...MONSTER[type].filter((t, k) => !(type === "st_lav" && k > 0 && i % 2)).map((t, k) => `${t}:${t === "radar" ? `Radar ${i + 1}` : t === "tryk" ? "FL" : t === "hfod" ? "bf" : GRUPPER[(i + k) % 4]}`)];
    });
    add("S/rtsc", "rtsc", "Styreskab");
    add("S/cpu", "cpu", "Styreskab · CPU"); add("S/psu", "psu", "Styreskab · strømforsyning"); add("S/io", "io", "Styreskab · I/O-kort");
    add("S/udgang1", "udgang", "Styreskab · udgangskort 1"); add("S/udgang2", "udgang", "Styreskab · udgangskort 2"); add("S/detkort", "detkort", "Styreskab · detektorkort");
    master.forEach(([nr, type, ...udstyr]) => {
      add(`M${nr}`, type, `Mast ${nr}`);
      udstyr.forEach((u, k) => {
        const [t, label] = u.split(":"); add(`M${nr}/${k + 1}`, t, `Mast ${nr} · ${label}`);
        (ENHEDER[t] || []).forEach(f => add(`M${nr}/${k + 1}/${f}`, "led", `Mast ${nr} · ${label} · ${FARVE[f]}`));
      });
    });
  });
  return BASE;
}
const kildeFor = kode => TEGNINGER[kode]?.kilde || "Eksempel";
const idriftsat = kode => grundbestand().find(c => c.anlaeg === kode)?.installeret;
const caseBefore = (o, c) => o.dato < c.dato || (o.dato === c.dato && (o.seq ?? 0) < (c.seq ?? Infinity));
// The register is worked out from the installed base plus every replacement in the cases (rejected
// cases excluded). With upTo it shows the state just before that case, for checking it.
function register(cases, upTo) {
  const comps = new Map(grundbestand().map(c => [c.id, { ...c }]));
  cases.filter(c => c.status !== "afvist" && (!upTo || (c.id !== upTo.id && caseBefore(c, upTo))))
    .sort((a, b) => a.dato.localeCompare(b.dato) || (a.seq ?? 0) - (b.seq ?? 0))
    .forEach(c => (c.udskiftninger || []).forEach((u, i) => {
      const old = comps.get(u.fjern);
      if (!old || old.fjernet || old.anlaeg !== c.anlaeg) return;
      const id = `${c.id}/${i}`;
      const swap = (o, nid, extra) => {
        o.fjernet = { dato: c.dato, sag: c.id, sagsnr: c.sagsnr, aarsag: u.aarsag, ...extra };
        comps.set(nid, { id: nid, anlaeg: o.anlaeg, type: o.type, slot: o.slot, pos: o.pos, serie: extra ? "" : u.serie, installeret: c.dato, brugt: !!u.brugt,
          restLevetid: u.brugt ? Number(u.restLevetid) || null : null, garantiTil: u.brugt ? null : addMonths(c.dato, KTYPE[o.type].garanti), forgaenger: o.id, sag: c.id, sagsnr: c.sagsnr, ...(extra ? { med: old.type } : {}) });
      };
      // the LED units of a replaced signal head come with the new head
      const parts = ENHEDER[old.type] ? [...comps.values()].filter(x => x.anlaeg === old.anlaeg && !x.fjernet && x.type === "led" && x.slot.startsWith(old.slot + "/")) : [];
      swap(old, id);
      parts.forEach(x => swap(x, `${id}/${x.slot.slice(old.slot.length + 1)}`, { med: old.type }));
    }));
  return comps;
}
const aktive = (reg, kode, type) => [...reg.values()].filter(c => c.anlaeg === kode && !c.fjernet && (!type || c.type === type));
const underGaranti = (k, dato) => !!k.garantiTil && k.garantiTil >= dato;
// Replaced on its own (not just as part of a replaced signal head)
const udskiftet = k => !!k.fjernet && !k.fjernet.med;
// Pole numbers on a junction, for the documentation dropdowns
const masterFor = kode => grundbestand().filter(k => k.anlaeg === kode && /^M[^/]+$/.test(k.slot)).map(k => k.slot.slice(1));

// Files are { id, name }; id is null for example files and in the browser-only prototype
const fileRef = f => typeof f === "string" ? { id: null, name: f } : { id: f.id ?? null, name: String(f.name || "") };
const fileList = a => (a || []).map(fileRef);
// Normalises a stored case: seed flags, file references
function initCase(c) {
  if (c.eksporteret) c.overfoert = { beloeb: approved(c) };
  delete c.betaler;
  delete c.eksporteret; c.overfoert ??= null;
  c.anmFiler = fileList(c.anmFiler); c.filer = fileList(c.filer); c.udskiftninger ??= []; c.estimat ??= [];
  c.fejl = normFejl(c.fejl); c.klasse ??= null;
  c.linjer.forEach(l => { l.dok ??= {}; l.filer = Object.fromEntries(Object.entries(l.filer || {}).map(([k, v]) => [k, fileList(v)])); });
  c.log = (c.log || []).map(e => ({ ...e, filer: fileList(e.filer) }));
  return c;
}

// ---------- CONTROL RULES ----------
// block: true means the supplier cannot submit while the rule fails
function runChecks(c, all) {
  const out = [];
  // poster: the invoice posts a finding concerns, so the screen can mark those lines
  const add = (level, title, text, block, poster, felt) => out.push({ level, title, text, block: !!block, poster: poster || [], felt: felt || null });
  const others = all.filter(o => o.id !== c.id && o.status !== "afvist");
  // Duplicate checks only look back at cases submitted before this one
  const earlier = others.filter(o => (o.seq ?? 0) < (c.seq ?? Infinity));

  const sameNr = earlier.filter(o => o.sagsnr.trim().toLowerCase() === (c.sagsnr || "").trim().toLowerCase());
  if (c.sagsnr && sameNr.length) add("fejl", "Sagsnummeret er brugt før", sameNr.map(o => `${o.sagsnr} findes allerede på ${o.anlaeg}, ${dk(o.dato)}.`).join(" "), true);

  c.linjer.forEach(l => {
    const p = POST[l.post];
    if (!p) add("fejl", `Post ${l.post} findes ikke i tilbudslisten`, "Linjen kan ikke prisbekræftes.", true, [l.post]);
    else if (!p.perSag) add("fejl", `Post ${p.nr} faktureres ikke på servicesager`, `${p.tekst} afregnes ${p.enhed === "md." ? "månedligt" : "særskilt"}.`, true, [p.nr]);
    else if (Math.abs(l.pris - p.pris) > 0.005) add("fejl", `Pris afviger på post ${p.nr}`, `Faktureret ${kr(l.pris)} pr. ${p.enhed}, kontrakt ${kr(p.pris)}.`, true);
  });

  if (c.dato && c.dato > today()) add("fejl", "Datoen ligger i fremtiden", `${dk(c.dato)} er efter i dag. Ret datoen for udkaldet.`, true, null, "f-dato");
  else if (c.dato && isTime(c.tid) && stampMin(`${c.dato} ${c.tid}`) > stampMin(nowStamp())) add("fejl", "Klokkeslættet ligger i fremtiden", `${dk(c.dato)} kl. ${c.tid} er senere end nu.`, true, null, "f-tid");

  if (c.anmelder?.type === "OCC" && c.anmelder.siemens === "Nej") add("advarsel", "Ikke meldt til Siemens Customer Support", "OCC-fejl skal meldes til Siemens Customer Support, før ITS rykker ud. ITS har svaret nej.", false, null, "f-siemens");
  else if (c.anmelder?.type === "OCC" && c.anmelder.siemens === "OCC ved det ikke") add("info", "Uvist om fejlen er meldt til Siemens", "OCC vidste ikke, om fejlen var meldt til Siemens Customer Support.");
  if (c.type === "Eftersyn" && c.linjer.length && !c.linjer.some(l => EFTERSYN_POSTER.includes(l.post))) add("advarsel", "Eftersyn uden eftersynspost", `Sagen er et eftersyn, men fakturaen har ingen eftersynspost (${EFTERSYN_POSTER.join(" eller ")}).`);
  if (c.type === "Garanti" && total(c) > 0) add("fejl", "Garantisag med beløb", `Garantiarbejde er uden beregning, men der faktureres ${kr(total(c))}. Fjern linjerne eller vælg en anden sagstype.`, true);

  if (c.anlaeg && c.dato) earlier.filter(o => o.anlaeg === c.anlaeg && Math.abs(dayNo(o.dato) - dayNo(c.dato)) <= RULES.dobbeltVindueDage).forEach(o => {
    const shared = [...new Set(c.linjer.filter(l => o.linjer.some(m => m.post === l.post)).map(l => l.post))];
    if (!shared.length) return;
    const materiel = shared.filter(p => !TIME_POSTER.includes(p) && !p.startsWith("x.5.2.") && p !== "x.4.1.3");
    const sammeFejl = !!normFejl(c.fejl) && normFejl(c.fejl)?.id === normFejl(o.fejl)?.id, taet = Math.abs(dayNo(o.dato) - dayNo(c.dato)) <= 1;
    if (materiel.length || sammeFejl || taet) add("advarsel", "Mulig dobbeltfakturering", `${o.sagsnr} på samme anlæg ${dk(o.dato)} har de samme poster (${shared.join(", ")})${sammeFejl ? " og samme fejlsituation" : ""}. Anmeldelse dér: "${o.anmeldelse}"`, false, shared);
  });

  if (c.anlaeg && c.dato && c.linjer.some(l => EFTERSYN_POSTER.includes(l.post))) {
    const yr = c.dato.slice(0, 4);
    const prev = others.filter(o => o.anlaeg === c.anlaeg && o.dato.slice(0, 4) === yr && o.linjer.some(l => EFTERSYN_POSTER.includes(l.post)) && o.dato <= c.dato).sort((a, b) => a.dato.localeCompare(b.dato));
    if (prev.length >= RULES.eftersynPrAar) add("fejl", `${prev.length + 1}. eftersyn i ${yr}`, `Kontrakten dækker ${RULES.eftersynPrAar} eftersyn pr. anlæg pr. år. Tidligere: ${prev.map(o => `${o.sagsnr} (${dk(o.dato)})`).join(", ")}.`, true);
    const last = prev[prev.length - 1];
    if (last && dayNo(c.dato) - dayNo(last.dato) < RULES.minDageMellemEftersyn) add("advarsel", "Kort tid siden sidste eftersyn", `${dayNo(c.dato) - dayNo(last.dato)} dage siden ${last.sagsnr}. Forventet ca. 6 måneder.`);
    if (c.linjer.some(l => TIME_POSTER.includes(l.post))) add("advarsel", "Timer faktureret ved eftersyn", "Er arbejdet ikke indeholdt i fastprisen for eftersynet?", false, c.linjer.filter(l => TIME_POSTER.includes(l.post)).map(l => l.post));
  }

  const ooh = c.linjer.filter(l => OOH_POSTER.includes(l.post));
  if (ooh.length && c.dato && isTime(c.tid)) {
    const fra = isStamp(c.start) ? c.start : `${c.dato} ${c.tid}`, til = isStamp(c.slut) ? c.slut : fra;
    if (isNormalHours(fra) && isNormalHours(til) && fra.slice(0, 10) === til.slice(0, 10))
      add("advarsel", "Tillæg uden for arbejdstid i normal arbejdstid", `Arbejdet er udført ${WEEKDAYS[weekday(fra.slice(0, 10))]} ${dk(fra.slice(0, 10))} kl. ${fra.slice(11)}${til !== fra ? `-${til.slice(11)}` : ""}, men der faktureres ${ooh.map(l => l.post).join(" og ")} (normal arbejdstid ${RULES.normalStart}-${RULES.normalSlut} på arbejdsdage).`, false, ooh.map(l => l.post));
  }

  // Times and Appendix A response times
  if (isStamp(c.start) && c.dato && c.tid && stampMin(c.start) < stampMin(`${c.dato} ${c.tid}`)) add("fejl", "Arbejdet er startet før fejlen blev registreret", `Start ${dkStamp(c.start)} ligger før registreringen ${dk(c.dato)} kl. ${c.tid}.`, true, null, "f-start");
  if (isStamp(c.start) && isStamp(c.slut) && stampMin(c.slut) < stampMin(c.start)) add("fejl", "Arbejdet slutter før det starter", `Slut ${dkStamp(c.slut)} ligger før start ${dkStamp(c.start)}.`, true, null, "f-slut");
  if (isStamp(c.start) && stampMin(c.start) > stampMin(nowStamp())) add("fejl", "Starttidspunktet ligger i fremtiden", `${dkStamp(c.start)} er senere end nu.`, true, null, "f-start");
  if (isStamp(c.slut) && stampMin(c.slut) > stampMin(nowStamp())) add("fejl", "Sluttidspunktet ligger i fremtiden", `${dkStamp(c.slut)} er senere end nu.`, true, null, "f-slut");
  const rt = responsTid(c);
  if (rt && rt.respSent > 0) add(rt.aftale ? "info" : "advarsel", "Responstid overskredet", `${klasseNavn(rt.klasse)}${rt.flere && !rt.valgt ? " (strengeste klasse, indtil andet er valgt ved tilsyn)" : ""} (Appendix A, ${rt.vindue === "nat" ? "01-05" : "05-01"}): registreret ${dkStamp(rt.reg)}, frist ${dkStamp(rt.respFrist)}, arbejdet startet ${dkStamp(c.start)}. ${fmtMin(rt.respSent)} for sent${rt.aftale ? ", medmindre andet er aftalt" : ""}.`);

  // Replaced components: warranty, short lifetime, recurring faults, double replacement
  if ((c.udskiftninger || []).some(u => u.fjern)) {
    const reg = register(all, c), seen = new Set();
    c.udskiftninger.forEach((u, ui) => {
      if (!u.fjern) return;
      const uf = `u-${ui}-fjern`;
      const k = reg.get(u.fjern);
      if (!k || k.anlaeg !== c.anlaeg || k.type !== u.type) return add("fejl", "Ukendt komponent", `Den valgte komponent findes ikke som ${KTYPE[u.type]?.navn.toLowerCase() || "komponent"} på ${c.anlaeg}.`, true, null, uf);
      const t = KTYPE[k.type], navn = `${t.navn} (${k.pos}, SN ${k.serie})`;
      if (seen.has(k.id)) return add("fejl", "Samme komponent valgt to gange", `${navn} er valgt flere gange.`, true, null, uf);
      seen.add(k.id);
      if (k.fjernet) return add("fejl", "Komponenten er allerede udskiftet", `${navn} blev udskiftet ${dk(k.fjernet.dato)} i ${k.fjernet.sagsnr}.`, true, null, uf);
      if (c.type !== "Garanti" && underGaranti(k, c.dato) && GARANTI_AARSAGER.includes(u.aarsag))
        add("advarsel", "Komponent under garanti", `${navn} har garanti til ${dk(k.garantiTil)}, og årsagen er "${u.aarsag}". Udskiftningen bør være en garantisag uden beregning.`, false, c.linjer.filter(l => POST_KTYPE[l.post] === k.type).map(l => l.post));
      const mdr = monthsBetween(k.installeret, c.dato);
      if (k.sag && mdr < 1) add("advarsel", "Nyinstalleret komponent udskiftet igen", `${navn} blev installeret ${dk(k.installeret)} i ${k.sagsnr}, kun ${fmtAge(mdr)} før.`);
      else if (u.aarsag === "Slid/alder" && mdr < t.levetid * 12) add("advarsel", "Slidt før krævet levetid", `${navn} er udskiftet pga. slid efter ${fmtAge(mdr)}. Krævet minimumslevetid er ${t.levetid} år (Tabel 4-A).`);
      else if (u.aarsag === "Defekt komponent" && mdr < t.levetid * 12 * 0.25) add("advarsel", "Kort levetid", `${navn} holdt ${fmtAge(mdr)}. Krævet minimumslevetid er ${t.levetid} år (Tabel 4-A).`);
      const before = [...reg.values()].filter(x => x.anlaeg === c.anlaeg && x.type === k.type && x.slot === k.slot && udskiftet(x) && dayNo(c.dato) - dayNo(x.fjernet.dato) <= 365);
      if (before.length >= 2) add("advarsel", "Gentagen fejl", `${before.length + 1}. udskiftning af ${t.navn.toLowerCase()} på ${c.anlaeg}, ${k.pos} inden for 12 måneder (tidligere ${before.map(x => dk(x.fjernet.dato)).join(" og ")}).`);
    });
  }

  // Painting only in Lyngby and Rødovre, and only up to the number of painted parts
  const sumQ = nrs => c.linjer.filter(l => nrs.includes(l.post)).reduce((s, l) => s + (Number(l.antal) || 0), 0);
  MALING.forEach(([nr, dele, navn]) => {
    const n = sumQ([nr]); if (!n || !c.anlaeg) return;
    if (!MALING_KOMMUNER.includes(ANL[c.anlaeg]?.kommune)) add("fejl", `Maling (${nr}) kan ikke faktureres på ${c.anlaeg}`, `Maling i RAL-farve faktureres kun på kryds i ${MALING_KOMMUNER.join(" og ")}.`, true, [nr]);
    else if (n > sumQ(dele)) add("fejl", `Flere malede ${navn} end på sagen`, `${num(n)} × ${nr}, men kun ${num(sumQ(dele))} ${navn} på sagen.`, true, [nr]);
  });
  // Items that are already included in another item on the same case
  const nrs = c.linjer.map(l => l.post);
  INDEHOLDT.forEach(r => { const a = nrs.filter(r.har), b = nrs.filter(r.ogsaa); if (a.length && b.length) add("advarsel", r.titel, `${[...new Set(a)].join(", ")} og ${[...new Set(b)].join(", ")} på samme sag. ${r.tekst}`, false, [...new Set(b)]); });
  if (nrs.some(p => TIME_POSTER.includes(p)) && nrs.some(p => p.startsWith("x.5.5."))) add("info", "Timer ved siden af montageposter", "Mandskabsposterne dækker kun timer, der ikke er indeholdt i levering, montage og installation (afsnit 5.1).");

  if (total(c) > RULES.beloebsgraense) add("info", "Beløb over beløbsgrænsen", `${kr(total(c))} er over ${kr(RULES.beloebsgraense)}. Se ekstra på dokumentationen.`);

  if (!out.some(r => r.level === "fejl" || r.level === "advarsel")) out.unshift({ level: "ok", title: "Ingen afvigelser fundet", text: "Priser, sagsnummer, eftersyn og tidspunkt er i orden.", block: false, poster: [], felt: null });
  return out;
}
const num = n => Number(n).toLocaleString("da-DK");
const worst = checks => checks.some(r => r.level === "fejl") ? "fejl" : checks.some(r => r.level === "advarsel") ? "advarsel" : "ok";

// Required fields: [field id for highlighting, label, test]
// Required fields. Each item names the control it concerns (id) and says what to do (label), so the
// form can mark that control and the server can say the same thing in its error.
function missingFields(d) {
  const m = [];
  const need = (id, label, ok) => { if (!ok) m.push({ id, label }); };
  const a = d.anmelder || {};
  need("f-anlaeg", "Vælg anlægget", d.anlaeg);
  need("f-dato", d.type === "Eftersyn" ? "Skriv datoen for eftersynet (dd.mm.åååå)" : "Skriv datoen, fejlen blev registreret (dd.mm.åååå)", d.dato);
  need("f-tid", "Skriv klokkeslættet, fejlen blev registreret (tt:mm)", isTime(d.tid));
  need("f-type", "Vælg sagstype", d.type);
  const eft = d.type === "Eftersyn";
  if (!eft) {
  need("f-anm-type", "Vælg hvem der anmeldte fejlen", a.type);
  need("f-anm-navn", "Skriv anmelderens navn og evt. afdeling", String(a.navn || "").trim());
  if (d.type === "Skade" || a.type === "Politi") need("f-anm-ref", `Skriv anmelderens reference, fx politiets journalnummer (krævet ved ${d.type === "Skade" ? "skadesager" : "politianmeldelser"})`, String(a.ref || "").trim());
  if (a.type === "OCC") need("f-siemens", "Svar på, om fejlen er meldt til Siemens Customer Support", a.siemens);
  if (d.type && d.type !== "Eftersyn") { need("f-omr", "Vælg anlægsdel", d.fejl?.omraade); if (d.fejl?.omraade) need("f-sit", "Vælg fejltype", FEJL[d.fejl?.id] && !FEJL[d.fejl.id].kunTilsyn); }
  need("f-anmeldelse", "Beskriv, hvad der blev anmeldt", String(d.anmeldelse || "").trim());
  // a report made in AAMS is its own documentation
  if (d.type && !NO_ANM_DOC.includes(d.type) && !d.anm) need("f-anmfiler", "Vedhæft dokumentation for anmeldelsen, fx mailen, sms'en eller et skærmbillede", (d.anmFiler || []).length);
  }
  if (d.anm && NO_REPORT_TYPES.includes(d.type)) need("f-type", `En sag fra en fejlmelding kan ikke være ${d.type.toLowerCase()}`, false);
  need("f-arbejde", "Beskriv det udførte arbejde", String(d.arbejde || "").trim());
  need("f-tekniker", "Skriv teknikerens navn", String(d.tekniker || "").trim());
  need("f-start", "Skriv dato og klokkeslæt for, hvornår arbejdet startede", isStamp(d.start));
  need("f-slut", "Skriv dato og klokkeslæt for, hvornår arbejdet blev afsluttet", isStamp(d.slut));
  const used = d.type === "Garanti" ? [] : d.linjer.filter(l => l.post);
  if (d.type !== "Garanti" && !used.length) need("ln-0-post", "Vælg mindst én post fra tilbudslisten", false);
  used.forEach(l => {
    const i = d.linjer.indexOf(l), k = dokKrav(l.post), dok = l.dok || {}, p = `Post ${l.post}`;
    const ap = antalProblem(l); if (ap) need(`ln-${i}-antal`, `${p}: ${ap}`, false);
    if (k.mast) for (let j = 0; j < mastAntal(l); j++) need(`ld-${i}-mast-${j}`, `${p}: vælg mast nr.${mastAntal(l) > 1 ? ` (${j + 1})` : ""}`, (dok.master || [])[j]);
    if (k.fraTil) { need(`ld-${i}-fra`, `${p}: vælg masten, kablet går fra`, dok.fra); need(`ld-${i}-til`, `${p}: vælg masten, kablet går til`, dok.til); }
    if (k.retning) need(`ld-${i}-retning`, `${p}: skriv retning og høj/lav`, String(dok.retning || "").trim());
    if (k.sn) { need(`ld-${i}-snGl`, `${p}: skriv serienummeret på den defekte enhed`, String(dok.snGl || "").trim()); need(`ld-${i}-snNy`, `${p}: skriv serienummeret på den nye enhed`, String(dok.snNy || "").trim()); }
    k.filer.forEach(f => need(`ld-${i}-${f}`, `${p}: vedhæft ${FILTYPER[f].charAt(0).toLowerCase()}${FILTYPER[f].slice(1)}`, (l.filer?.[f] || []).length));
  });
  // every component post on the invoice needs a matching replaced component
  const krav = {}, udsk = d.udskiftninger || [];
  used.forEach(l => { const t = POST_KTYPE[l.post]; if (t) krav[t] = (krav[t] || 0) + Math.round(l.antal); });
  KOMPONENTTYPER.forEach(t => {
    const n = krav[t.id] || 0, har = udsk.filter(u => u.type === t.id).length;
    if (har < n) m.push({ id: "f-udsk", label: `Fakturaen har ${n} × ${t.navn.toLowerCase()}, men kun ${har} er registreret som udskiftet. Tilføj ${n - har === 1 ? "den" : "dem"} under Udskiftede komponenter` });
    if (har > n && d.type !== "Garanti") m.push({ id: "f-udsk", label: `Der er registreret flere udskiftede ${t.navn.toLowerCase()} (${har}) end på fakturaen (${n}). Fjern en linje eller ret fakturaen` });
  });
  udsk.forEach((u, i) => {
    const nr = `Komponent ${i + 1}${KTYPE[u.type] ? ` (${KTYPE[u.type].navn.toLowerCase()})` : ""}`;
    need(`u-${i}-type`, `${nr}: vælg type`, u.type);
    if (u.type) need(`u-${i}-fjern`, `${nr}: vælg hvilken komponent der er skiftet`, u.fjern);
    need(`u-${i}-aarsag`, `${nr}: vælg årsag`, u.aarsag);
    if (KTYPE[u.type]?.sn) need(`u-${i}-serie`, `${nr}: skriv serienummeret på den nye komponent`, String(u.serie || "").trim());
  });
  if (!used.some(l => dokKrav(l.post).filer.length)) need("f-filer", "Vedhæft dokumentation for det udførte arbejde, fx fotos eller målinger", (d.filer || []).length);
  if (d.editId) need("f-svar", "Skriv et svar til bygherren om, hvad du har rettet", String(d.svar || "").trim());
  return m;
}

// Hovedstadens Letbane is also a road authority user, with the same rights as the others but on every junction.
// Settlement still goes to each junction's own authority (myndighed()).
const HL_MYN = "Hovedstadens Letbane (HL)";
const MYNDIGHEDER = [...[...new Set(ANLAEG.map(a => myndighed(a.kode)))].sort((a, b) => (a === "Vejdirektoratet") - (b === "Vejdirektoratet") || a.localeCompare(b, "da")), HL_MYN];
const egenMyndighed = (kode, m) => !!ANL[kode] && (m === HL_MYN || myndighed(kode) === m);
function publicCase(c) {
  if (c.pub) return c;
  const linjer = c.linjer.filter(l => !l.afvist).map(l => ({ post: l.post, antal: l.gAntal ?? l.antal, pris: l.pris, afvist: false, gAntal: null, komm: "", dok: l.dok || {}, filer: l.filer || {} }));
  const afgjort = c.log.filter(e => e.fra === BYG && /odkendt/.test(e.handling)).pop()?.tid || "";
  return { pub: true, id: c.id, sagsnr: c.sagsnr, anlaeg: c.anlaeg, dato: c.dato, tid: c.tid, type: c.type, tekniker: c.tekniker,
    anmelder: { type: c.anmelder.type, navn: c.anmelder.navn, ref: c.anmelder.ref }, anmeldelse: c.anmeldelse, arbejde: c.arbejde, anm: c.anm || null, fejl: c.fejl || null,
    anmFiler: (c.anmFiler || []).slice(), filer: c.filer.slice(), linjer, status: "godkendt", afgjort, log: [] };
}
// ---------- WORKFLOW ----------
// Each operation validates and changes a case the same way in the browser and on the server.
// They return { error } when the change is not allowed.
const str = (v, n = 200) => String(v ?? "").trim().slice(0, n);
// Line documentation: only the kinds of file and fields the post asks for are kept
function lineDok(l) {
  const k = dokKrav(l.post), dok = l.dok || {}, filer = {};
  k.filer.forEach(f => { filer[f] = fileList(l.filer?.[f]); });
  const out = {};
  if (k.mast) out.master = Array.from({ length: mastAntal(l) }, (_, i) => str((dok.master || [])[i], 20));
  if (k.fraTil) { out.fra = str(dok.fra, 20); out.til = str(dok.til, 20); }
  if (k.retning) out.retning = str(dok.retning, 80);
  if (k.sn) { out.snGl = str(dok.snGl, 60); out.snNy = str(dok.snNy, 60); }
  return { dok: out, filer };
}
// Every file on a case: report documentation, general documentation and the files on each line
const allFiles = c => [...(c.anmFiler || []), ...(c.filer || []), ...(c.linjer || []).flatMap(l => Object.values(l.filer || {}).flat())];
function caseFields(d) {
  const a = d.anmelder || {};
  return {
    sagsnr: String(d.sagsnr || "").trim(), levRef: str(d.levRef, 60), anlaeg: String(d.anlaeg || ""), dato: String(d.dato || ""), tid: String(d.tid || ""), type: String(d.type || ""),
    anmelder: d.type === "Eftersyn" ? { type: "", navn: "", ref: "", siemens: "", siemensRef: "" } : { type: str(a.type, 40), navn: str(a.navn, 150), ref: str(a.ref, 60), siemens: str(a.siemens, 40), siemensRef: str(a.siemensRef, 60) },
    fejl: d.type === "Eftersyn" ? null : (n => n && !FEJL[n.id].kunTilsyn ? n : null)(normFejl(d.fejl)),
    start: isStamp(d.start) ? d.start : "", slut: isStamp(d.slut) ? d.slut : "",
    anmeldelse: d.type === "Eftersyn" ? "" : str(d.anmeldelse, 4000), arbejde: str(d.arbejde, 4000), tekniker: str(d.tekniker, 100),
    // prices always come from the contract, never from the request
    linjer: d.type === "Garanti" ? [] : (d.linjer || []).filter(l => POST[l.post]).map(l => ({ post: l.post, antal: Number.isFinite(Number(l.antal)) ? Number(l.antal) : 0, pris: POST[l.post].pris, afvist: false, gAntal: null, komm: "", ...lineDok(l) })),
    // the estimate is only used on damage cases
    estimat: d.type !== "Skade" ? [] : (d.estimat || []).filter(l => POST[l.post]?.perSag && !antalProblem(l)).map(l => ({ post: l.post, antal: Number(l.antal), pris: POST[l.post].pris })),
    anmFiler: d.type === "Eftersyn" ? [] : fileList(d.anmFiler), filer: fileList(d.filer),
    udskiftninger: (d.udskiftninger || []).map(u => ({ type: KTYPE[u.type] ? u.type : "", fjern: String(u.fjern || ""), aarsag: AARSAGER.includes(u.aarsag) ? u.aarsag : "",
      serie: String(u.serie || "").trim().slice(0, 60), brugt: false, restLevetid: null })),
    anm: d.anm ? String(d.anm) : null, observeret: isStamp(d.observeret) ? d.observeret : "", aabnet: isStamp(d.aabnet) ? d.aabnet : "",
  };
}
// A case opened from a report takes the registration time, reporter and description from the report
function withReport(d, r) {
  if (!r) return { ...d, anm: null };
  const [dato, tid] = r.tid.split(" ");
  return { ...d, anm: r.id, dato, tid, observeret: r.observeret, aabnet: r.aabnet?.tid || "", anlaeg: r.anlaeg,
    anmelder: { ...(d.anmelder || {}), type: r.anmelder.type, navn: `${r.anmelder.org}, ${r.kontakt.navn}`, ref: r.nr },
    anmeldelse: r.beskrivelse };
}
function basicProblem(d) {
  if (!ANL[d.anlaeg] && d.anlaeg) return "Ukendt anlæg.";
  if (d.type && !TYPER.includes(d.type)) return "Ukendt sagstype.";
  if ((d.fejl?.id || d.fejl?.situation) && (!normFejl(d.fejl) || FEJL[normFejl(d.fejl).id].kunTilsyn)) return "Ukendt fejltype.";
  if (d.anmelder?.type && !ANMELDERE.includes(d.anmelder.type)) return "Ukendt anmelder.";
  const badPost = (d.linjer || []).filter(l => l.post && !POST[l.post]?.perSag).map(l => l.post);
  if (badPost.length) return `Posten findes ikke på tilbudslisten eller kan ikke faktureres på en servicesag: ${badPost.join(", ")}.`;
  return null;
}
function draftProblem(d, all, self) {
  const basic = basicProblem(d);
  if (basic) return basic;
  const miss = missingFields({ ...d, anmelder: { siemens: "", siemensRef: "", ...d.anmelder }, svar: d.svar || "", editId: self && self.status === "retur" ? self.id : undefined });
  if (miss.length) return "Mangler: " + miss.map(m => m.label).join(", ") + ".";
  const probe = { ...caseFields(d), id: self ? self.id : "__draft", seq: self ? self.seq : Infinity };
  const block = runChecks(probe, all).filter(r => r.block);
  if (block.length) return "Kan ikke indsendes: " + block.map(r => r.title).join(", ") + ".";
  return null;
}
// Saving a case that is still in progress needs only a case number and a junction
function saveProblem(d, all, self) {
  if (!d.anlaeg) return "Vælg anlæg, før sagen kan gemmes.";
  const basic = basicProblem(d);
  if (basic) return basic;
  const bad = (d.linjer || []).filter(l => l.post && antalProblem(l)).map(l => `post ${l.post}: ${antalProblem(l)}`);
  if (bad.length) return `Ret antallet: ${bad.join(", ")}.`;
  return null;
}
// Case numbers are given by the system: ITS-<year>-<running number>, continuing from the highest one that year
function nextSagsnr(all) {
  const yy = today().slice(2, 4), re = new RegExp(`^ITS-${yy}-(\\d+)$`);
  const n = Math.max(0, ...all.map(c => Number((String(c.sagsnr || "").match(re) || [])[1]) || 0)) + 1;
  return `ITS-${yy}-${String(n).padStart(4, "0")}`;
}
const nextSeq = all => Math.max(0, ...all.map(x => x.seq || 0)) + 1;
// mode "save": the case stays in progress at ITS; "submit": it goes to the Employer for control
function createCase(all, d, id, mode, rep) {
  if (rep && rep.sag) return { error: `Anmeldelsen ${rep.nr} har allerede en sag.` };
  if (rep && NO_REPORT_TYPES.includes(d.type)) return { error: `En sag fra en fejlmelding kan ikke være ${String(d.type).toLowerCase()}.` };
  d = { ...withReport(d, rep), sagsnr: nextSagsnr(all) };
  const err = mode === "save" ? saveProblem(d, all, null) : draftProblem({ ...d, svar: "" }, all, null);
  if (err) return { error: err };
  const c = { ...caseFields(d), id, seq: nextSeq(all), status: mode === "save" ? "igang" : "afventer", overfoert: null,
    log: [{ fra: LEV, tid: nowStamp(), handling: mode === "save" ? "Oprettet" : "Indsendt", tekst: "", filer: [] }] };
  if (rep) { rep.sag = c.id; rep.sagsnr = c.sagsnr; }
  return { case: c };
}
const submitCase = (all, d, id) => createCase(all, d, id, "submit", null);
function updateCase(all, c, d, mode, rep) {
  if (c.status !== "igang") return { error: "Sagen er sendt til kontrol og kan ikke ændres." };
  d = withReport({ ...d, sagsnr: c.sagsnr }, c.anm ? rep : null);
  const err = mode === "save" ? saveProblem(d, all, c) : draftProblem({ ...d, svar: "" }, all, c);
  if (err) return { error: err };
  Object.assign(c, caseFields(d));
  if (mode !== "save") { c.status = "afventer"; c.log.push({ fra: LEV, tid: nowStamp(), handling: "Indsendt", tekst: "", filer: [] }); }
  return { case: c };
}
function resubmitCase(all, c, d, newFiles, rep) {
  if (c.status !== "retur") return { error: "Sagen er ikke sendt retur til dig og kan ikke ændres." };
  d = withReport({ ...d, sagsnr: c.sagsnr }, c.anm ? rep : null);
  const err = draftProblem(d, all, c);
  if (err) return { error: err };
  Object.assign(c, caseFields(d), { status: "afventer" });
  c.log.push({ fra: LEV, tid: nowStamp(), handling: "Genindsendt", tekst: String(d.svar || "").trim(), filer: fileList(newFiles) });
  return { case: c };
}

// ---------- REPORTS (fejlmeldinger) ----------
// Normalises a stored report (older data stored the English fault text)
function initReport(r) { r.fejl = normFejl(r.fejl); r.filer = fileList(r.filer); return r; }
// Road authorities and the Employer report faults in AAMS. The registration time is the system's own,
// so response times start from a time ITS cannot change.
const HL = "Hovedstadens Letbane";
// every problem with a fault report, each with the field it belongs to
function reportProblems(d, who) {
  const p = [], add = (id, msg) => p.push({ id, msg });
  if (!ANL[d.anlaeg]) add("r-anl", "Vælg krydset.");
  else if (who.role === "myn" && !egenMyndighed(d.anlaeg, who.myndighed)) add("r-anl", "Du kan kun melde fejl på kryds under din egen myndighed.");
  if (!d.fejl?.omraade) add("r-omr", "Vælg anlægsdel.");
  else if (!normFejl(d.fejl) || FEJL[normFejl(d.fejl).id].kunTilsyn) add("r-sit", "Vælg fejltype.");
  if (!isStamp(d.observeret)) add("r-obs-d", "Skriv dato (dd.mm.åååå) og klokkeslæt (tt:mm).");
  else if (stampMin(d.observeret) > stampMin(nowStamp())) add("r-obs-d", "Tidspunktet ligger i fremtiden.");
  else if (d.observeret.slice(0, 10) < addDays(today(), -365)) add("r-obs-d", "Tidspunktet ligger mere end et år tilbage.");
  if (!str(d.beskrivelse, 4000)) add("r-bes", "Beskriv fejlen.");
  if (!str(d.kontakt?.navn)) add("r-navn", "Skriv dit navn.");
  if (str(d.kontakt?.tlf, 30) && !/^\+?[\d\s()-]{6,}$/.test(str(d.kontakt.tlf, 30))) add("r-tlf", "Skriv et gyldigt telefonnummer, eller lad feltet stå tomt.");
  return p;
}
const reportProblem = (d, who) => reportProblems(d, who)[0]?.msg || null;
function createReport(all, d, who, id) {
  const err = reportProblem(d, who);
  if (err) return { error: err };
  const tid = nowStamp(), yy = tid.slice(2, 4);
  const n = Math.max(0, ...all.map(r => (r.nr.match(new RegExp(`^AN-${yy}-(\\d+)$`)) || [])[1] || 0).map(Number)) + 1;
  const r = { id, nr: `AN-${tid.slice(2, 4)}-${String(n).padStart(4, "0")}`, tid, anlaeg: d.anlaeg, lokalitet: str(d.lokalitet),
    fejl: normFejl(d.fejl), observeret: d.observeret, beskrivelse: str(d.beskrivelse, 4000),
    kontakt: { navn: str(d.kontakt.navn), tlf: str(d.kontakt.tlf, 30) },
    anmelder: who.role === "myn" ? { type: "Vejmyndighed", org: who.myndighed } : { type: "Bygherre", org: HL },
    filer: fileList(d.filer), aabnet: null, sag: null, sagsnr: null };
  return { report: r };
}
// ITS opening a report the first time is recorded; it counts as received
function openReport(r, navn) { if (!r.aabnet) r.aabnet = { tid: nowStamp(), af: String(navn || LEV) }; return { report: r }; }
// A road authority's own reports. Hovedstadens Letbane is one organisation: what it reports as the Employer
// and as a road authority is shown together.
// HL owns every junction on the line, so HL as road authority sees every fault report
const egenReport = (r, m) => m === HL_MYN || (r.anmelder?.type === "Vejmyndighed" && r.anmelder.org === m);
// Road authorities see what they reported and how far ITS has come (received, opened, case created), but nothing
// of the case until it is approved. c: the case made from the report, if any.
const publicReport = (r, c) => ({ pub: true, id: r.id, nr: r.nr, tid: r.tid, anlaeg: r.anlaeg, lokalitet: r.lokalitet, fejl: r.fejl, observeret: r.observeret,
  beskrivelse: r.beskrivelse, kontakt: r.kontakt, anmelder: r.anmelder, filer: r.filer,
  fremdrift: r.sag ? (c && isApproved(c) ? "afsluttet" : c?.status === "afvist" ? "afvist" : "sag") : r.aabnet ? "aabnet" : "modtaget", aabnetTid: r.aabnet?.tid || "",
  ...(c && isApproved(c) ? { sag: c.id, sagsnr: c.sagsnr } : {}) });
// p: { action: approve | retur | reject | undo, lines: [{ acc, qty, why }], msg, files }
function decideCase(c, p) {
  const msg = String(p.msg || "").trim(), files = fileList(p.files);
  const log = (handling, tekst) => c.log.push({ fra: BYG, tid: nowStamp(), handling, tekst, filer: files });
  if (p.action === "undo") {
    if (!DONE.includes(c.status) && c.status !== "retur") return { error: "Der er ingen afgørelse at fortryde." };
    const wasRetur = c.status === "retur";
    c.status = "afventer"; c.linjer.forEach(l => { l.afvist = false; l.gAntal = null; l.komm = ""; });
    log(wasRetur ? "Bygherre har hentet sagen tilbage" : "Afgørelse fortrudt", "");
    return { case: c };
  }
  if (c.status !== "afventer") return { error: "Sagen er ikke til kontrol." };
  if (p.action === "retur") {
    if (!msg) return { error: "Skriv i beskeden, hvad leverandøren skal rette eller sende." };
    c.status = "retur"; log("Sendt retur", msg); return { case: c };
  }
  if (p.action === "reject") {
    if (!msg) return { error: "Skriv hvorfor sagen afvises. Leverandøren ser begrundelsen." };
    c.linjer.forEach(l => { l.afvist = true; l.gAntal = null; l.komm = ""; });
    c.status = "afvist"; log("Afvist", msg); return { case: c };
  }
  if (p.action !== "approve") return { error: "Ukendt handling." };
  const lines = p.lines || [];
  if (lines.length !== c.linjer.length) return { error: "Posterne passer ikke med sagen. Genindlæs siden." };
  if (!c.linjer.length) {
    c.status = "godkendt"; log("Godkendt", msg); return { case: c };
  }
  const st = c.linjer.map((l, i) => {
    const qty = Number(lines[i]?.qty), acc = !!lines[i]?.acc;
    if (!(qty >= 0 && qty <= l.antal)) return { bad: true };
    if (HELE_ENHEDER.includes(POST[l.post]?.enhed) && !Number.isInteger(qty)) return { bad: true, hel: l.post };
    return { rej: !acc || qty === 0, adj: acc && qty !== 0 && qty !== l.antal, qty, why: str(lines[i]?.why, 2000) };
  });
  if (st.some(x => x.hel)) return { error: `Godkend et helt antal på post ${st.filter(x => x.hel).map(x => x.hel).join(" og ")}.` };
  if (st.some(x => x.bad)) return { error: "Et godkendt antal er større end det fakturerede." };
  if (st.every(x => x.rej)) return { error: "Alle poster er afvist. Brug \"Afvis hele sagen\" i stedet." };
  const missingWhy = c.linjer.filter((l, i) => (st[i].rej || st[i].adj) && !st[i].why).map(l => l.post);
  if (missingWhy.length) return { error: `Skriv en kommentar på post ${missingWhy.join(" og ")}, så leverandøren ved, hvorfor posten er afvist eller justeret.` };
  const all = st.every(x => !x.rej && !x.adj);
  c.linjer.forEach((l, i) => { l.afvist = st[i].rej; l.gAntal = st[i].adj ? st[i].qty : null; l.komm = st[i].why; });
  c.status = all ? "godkendt" : "delvis";
  log(all ? "Godkendt" : "Delvist godkendt", msg || (all ? "" : `Godkendt ${kr(approved(c))} af ${kr(total(c))}. Se kommentarerne på de afviste og justerede poster.`));
  return { case: c };
}
// Spreadsheet transfer: remember what was copied, or clear a correction
function markSheet(c) { c.overfoert = isApproved(c) ? { beloeb: approved(c) } : null; return { case: c }; }

// ---------- PLANNING AND SETTLEMENT ----------
// Scheduled maintenance: the contract covers two a year per junction; the next is due 6 months after the latest
// (or after commissioning when there has been none). Rejected cases do not count.
function eftersynStatus(cases, kode, idag = today()) {
  const list = cases.filter(c => c.anlaeg === kode && c.type === "Eftersyn" && c.status !== "afvist").sort((a, b) => b.dato.localeCompare(a.dato));
  const sidst = list[0] || null, naeste = addMonths(sidst ? sidst.dato : idriftsat(kode) || idag, 6), dage = dayNo(naeste) - dayNo(idag);
  return { sidst, naeste, dage, iAar: list.filter(c => c.dato.slice(0, 4) === idag.slice(0, 4)).length, status: dage < 0 ? "bagud" : dage <= 30 ? "snart" : "ok" };
}
// Running response deadline of a fault report: from the system's registration time, with the class of the case
// (chosen at inspection) or the strictest, until ITS starts the work. rest: minutes left (negative when late).
function responsUr(r, c, nu = nowStamp()) {
  const f = fejlOpslag(r.fejl, String(r.tid || "").split(" ")[1]); if (!f || !isStamp(r.tid)) return null;
  const tal = f.klasser.filter(k => k !== "aftale");
  if (!tal.length) return { aftale: true };
  const klasse = c && tal.includes(c.klasse) ? c.klasse : tal[0], fr = frist(r.tid, klasse), start = c && isStamp(c.start) ? c.start : "";
  return { klasse, frist: fr, start, slut: !!start, rest: stampMin(fr) - stampMin(start || nu), vindue: stampMin(fr) - stampMin(r.tid) };
}
// When a case was approved: the last approval in the log (the cleaned copy for road authorities carries it as afgjort)
const godkendtTid = c => c.afgjort || (c.log || []).filter(e => e.fra === BYG && /odkendt/.test(e.handling)).pop()?.tid || "";
// ---------- FINANCE: invoicing the road authorities ----------
// Everything the Employer approves on a junction, except warranty cases, is invoiced on to the junction's own road
// authority, monthly in arrears by approval date. On the 1st the portal makes a draft per authority; HL's finance
// team checks it, sends the real e-invoice from the finance system, enters its number here and registers payments.
// An undone decision on an invoiced case gives a credit note draft at once. Nothing here sends mail.
const FAKTURA = { momsSats: 0.25, betalingsfrist: 30 }; // VAT is switched off by setting momsSats to 0
// rounds to whole øre, half away from zero, without floating-point slips (1.005 → 1.01)
const r2 = n => { const v = Math.round(+(Math.abs(n) * 100).toFixed(6)) / 100; return n < 0 ? -v : v; };
const fakMaaned = c => godkendtTid(c).slice(0, 7);
// a case credited after an objection is not invoiced again, unless the decision is made again later
// afgAntal: how many decisions the Employer has made on the case. An objection answered "krediteres" keeps the case off
// invoices only until the Employer decides the case again (a new approval after an undo is billed as usual).
const afgAntal = c => (c.log || []).filter(e => e.fra === BYG).length;
const krediteretEfterIndsigelse = (fakt, c) => fakt.some(f => (f.indsigelser || []).some(i => i.sag === c.id && i.svar?.udfald === "krediteres" && (typeof i.svar.afg === "number" ? i.svar.afg === afgAntal(c) : i.svar.tid >= godkendtTid(c))));
const fakturerbar = (c, fakt) => isApproved(c) && c.type !== "Garanti" && approved(c) > 0 && !krediteretEfterIndsigelse(fakt, c);
// net amount on invoices for a case (credit notes count negative, drafts count too)
const linjeSum = (fakt, sag) => r2(fakt.reduce((t, f) => t + f.linjer.filter(l => l.sag === sag).reduce((s, l) => s + (f.type === "kredit" ? -l.beloeb : l.beloeb), 0), 0));
// betalt: real payments; krediteret: credit notes set off against this invoice.
// On a credit note, rest is what HL still has to pay back to the authority (the part that could not be set off).
function fakturaTotal(f) {
  // moms is computed in whole øre; momsFast is set on the last credit note for an invoice so credits never exceed it
  const ekskl = r2(f.linjer.reduce((t, l) => t + l.beloeb, 0)), moms = typeof f.momsFast === "number" ? f.momsFast : r2(ekskl * (f.momsSats || 0)), inkl = r2(ekskl + moms);
  const sum = fn => r2((f.betalinger || []).filter(fn).reduce((t, b) => t + b.beloeb, 0)), betalt = sum(b => !b.kredit), krediteret = sum(b => b.kredit);
  return { ekskl, moms, inkl, betalt, krediteret, rest: f.type === "kredit" ? r2(Math.max(0, (f.tilbage || 0) - betalt)) : r2(inkl - betalt - krediteret) };
}
// Amount incl. VAT on an invoice that is under an open objection: it is not overdue while the objection is open
const omtvistet = f => r2((f.indsigelser || []).filter(i => !i.svar).reduce((t, i) => t + (f.linjer.find(l => l.sag === i.sag)?.beloeb || 0), 0) * (1 + (f.momsSats || 0)));
// Credit notes not sent yet for an invoice: HL has decided to credit the amount, so it is paused like a disputed amount.
// Kept on the invoice as kreditKladde; syncKredit recomputes it from the list of invoices.
function syncKredit(fakt) {
  const m = new Map(), sager = new Map();
  fakt.forEach(k => { if (k.type === "kredit" && k.status === "kladde" && k.kreditFor) {
    m.set(k.kreditFor, r2((m.get(k.kreditFor) || 0) + fakturaTotal(k).inkl)); sager.set(k.kreditFor, [...(sager.get(k.kreditFor) || []), ...k.linjer.map(l => l.sag)]); } });
  fakt.forEach(f => { if (f.type === "faktura") { const v = m.get(f.nr) || 0; if (v) { f.kreditKladde = v; f.kreditSager = sager.get(f.nr); } else { delete f.kreditKladde; delete f.kreditSager; } } });
  return fakt;
}
// What of the unpaid amount is paused: first the disputed part, then what waits for a credit note
// udsat: a disputed amount HL has upheld gets its own due date 14 days after the answer (svar.forfald); until then it is not overdue
function pause(f, idag = today()) {
  const rest = fakturaTotal(f).rest, tvist = r2(Math.min(rest, omtvistet(f))), kredit = r2(Math.min(rest - tvist, f.kreditKladde || 0));
  const ud = r2((f.indsigelser || []).filter(i => i.svar?.udfald === "fastholdt" && i.svar.forfald && i.svar.forfald >= idag).reduce((t, i) => t + (f.linjer.find(l => l.sag === i.sag)?.beloeb || 0), 0) * (1 + (f.momsSats || 0)));
  return { tvist, kredit, udsat: r2(Math.min(rest - tvist - kredit, ud)) };
}
// the latest due date that applies to an invoice: its own, or a new one after an upheld objection
const sidsteForfald = f => [f.forfald, ...(f.indsigelser || []).map(i => i.svar?.forfald || "")].filter(Boolean).sort().pop() || "";
// When all that is unpaid (and not paused) is amounts HL upheld after an objection, their own due date applies,
// for the overdue days, for reminders and for "next due date"; otherwise the invoice's own due date.
function gaeldendeForfald(f) {
  const ophold = (f.indsigelser || []).filter(i => i.svar?.udfald === "fastholdt" && i.svar.forfald);
  if (!ophold.length) return f.forfald;
  const t = fakturaTotal(f), tvist = Math.min(t.rest, omtvistet(f)), kredit = Math.min(t.rest - tvist, f.kreditKladde || 0);
  const oph = r2(ophold.reduce((s, i) => s + (f.linjer.find(l => l.sag === i.sag)?.beloeb || 0), 0) * (1 + (f.momsSats || 0)));
  return t.rest - tvist - kredit <= oph + 0.004 ? ophold.map(i => i.svar.forfald).sort()[0] > f.forfald ? ophold.map(i => i.svar.forfald).sort()[0] : f.forfald : f.forfald;
}
const INDSIGELSE_SVARFRIST = 14;
// kladde, sendt, delvis (partly paid), forfalden (overdue), indsigelse (only the disputed part is unpaid after the due date),
// betalt, krediteret (fully credited). A sent credit note is afregnet, or tilbagebetales while a refund is owed.
function fakturaStatus(f, idag = today()) {
  if (f.status === "kladde") return "kladde";
  const t = fakturaTotal(f);
  if (f.type === "kredit") return t.rest > 0 ? "tilbagebetales" : "afregnet";
  if ((f.kreditSum || 0) >= t.inkl - 0.004) return "krediteret";
  if (t.rest <= 0) return t.betalt > 0 ? "betalt" : "krediteret";
  // when all that is unpaid is disputed or waits for a credit note, that is the status, before and after the due date
  const p = pause(f, idag);
  if (t.rest - p.tvist - p.kredit <= 0.004) return p.tvist > 0 ? "indsigelse" : "kreditventer";
  if (f.forfald && f.forfald < idag && t.rest - p.tvist - p.kredit - p.udsat > 0.004) return "forfalden";
  return t.betalt > 0 ? "delvis" : "sendt";
}
const FAKTURA_STATUS = { kladde: "Kladde", sendt: "Sendt", delvis: "Delvist betalt", forfalden: "Forfalden", indsigelse: "Afventer indsigelse", kreditventer: "Afventer kreditnota", betalt: "Betalt", krediteret: "Krediteret", afregnet: "Afregnet", tilbagebetales: "Skal tilbagebetales" };
const fakLinje = c => ({ sag: c.id, sagsnr: c.sagsnr, anlaeg: c.anlaeg, type: c.type, dato: c.dato, godkendt: godkendtTid(c).slice(0, 10), arbejde: str(c.arbejde, 200), beloeb: r2(approved(c)) });
function nytFakNr(fakt, type, maaned) {
  const pre = `${type === "kredit" ? "KG" : "FG"}-${maaned.slice(2, 4)}${maaned.slice(5, 7)}-`;
  const n = Math.max(0, ...fakt.filter(f => f.nr.startsWith(pre)).map(f => +f.nr.slice(pre.length) || 0)) + 1;
  return pre + String(n).padStart(3, "0");
}
function nyFaktura(fakt, type, myn, maaned, id, tekst) {
  return { id, nr: nytFakNr(fakt, type, maaned), type, myndighed: myn, maaned, status: "kladde", linjer: [], momsSats: FAKTURA.momsSats, dannet: nowStamp(), rev: 1,
    sendt: null, forfald: "", stamdata: null, betalinger: [], rykkere: [], indsigelser: [], kreditFor: null, historik: [{ tid: nowStamp(), af: "System", tekst }] };
}
const fakLog = (f, who, tekst) => { f.historik.push({ tid: nowStamp(), af: who, tekst }); f.rev = (f.rev || 0) + 1; };
// The monthly run: on or after the 1st, last month's approved cases go on a draft per authority. Cases from earlier
// months that are not invoiced yet come along. If last month's invoice is already sent, they wait for the next run.
function danKladder(fakt, cases, idag, newId) {
  const M = addMonths(idag.slice(0, 8) + "01", -1).slice(0, 7), changed = [];
  const nye = cases.filter(c => fakturerbar(c, fakt) && linjeSum(fakt, c.id) === 0 && fakMaaned(c) && fakMaaned(c) <= M);
  for (const m of [...new Set(nye.map(c => myndighed(c.anlaeg)))]) {
    let f = fakt.find(x => x.type === "faktura" && x.myndighed === m && x.maaned === M && x.status === "kladde");
    if (!f) {
      if (fakt.some(x => x.type === "faktura" && x.myndighed === m && x.maaned === M)) continue;
      f = nyFaktura(fakt, "faktura", m, M, newId(), `Kladde dannet automatisk for ${MAANEDER[+M.slice(5) - 1]} ${M.slice(0, 4)}.`); fakt.push(f);
    }
    nye.filter(c => myndighed(c.anlaeg) === m).forEach(c => f.linjer.push(fakLinje(c)));
    f.rev++; changed.push(f);
  }
  return changed;
}
const MAANEDER = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const maanedNavn = m => `${MAANEDER[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
// Credit note draft for what is invoiced on a case (or a smaller amount); org: the invoice it credits
function nyKredit(fakt, c, org, beloeb, grund, who, newId) {
  const line = org.linjer.find(l => l.sag === c.id) || fakLinje(c);
  const k = nyFaktura(fakt, "kredit", org.myndighed, today().slice(0, 7), newId(), `Kreditnota dannet: ${grund}`);
  k.kreditFor = org.nr; k.linjer.push({ ...line, beloeb: r2(beloeb) }); k.historik[0].af = who;
  // rounding: all credits for an invoice together never exceed the invoice incl. moms
  const tidl = fakt.filter(x => x.type === "kredit" && x.kreditFor === org.nr);
  const brugt = r2(tidl.reduce((t, x) => t + fakturaTotal(x).inkl, 0)), brugtEkskl = r2(tidl.reduce((t, x) => t + fakturaTotal(x).ekskl, 0));
  const t = fakturaTotal(k), max = r2(fakturaTotal(org).inkl - brugt);
  const sidste = r2(brugtEkskl + t.ekskl) >= fakturaTotal(org).ekskl - 0.004;
  if ((t.inkl > max || sidste) && max >= t.ekskl) k.momsFast = r2(max - t.ekskl);
  fakt.push(k); syncKredit(fakt); return k;
}
// The Employer undoes a decision: off the draft if not sent yet, otherwise a credit note draft at once
function fakturaVedFortryd(fakt, c, who, newId) {
  const out = { changed: [], removed: [] };
  if (linjeSum(fakt, c.id) <= 0) return out;
  for (const f of fakt.filter(f => f.status === "kladde" && f.type === "faktura" && f.linjer.some(l => l.sag === c.id))) {
    f.linjer = f.linjer.filter(l => l.sag !== c.id); fakLog(f, who, `${c.sagsnr} er taget af kladden, fordi afgørelsen er fortrudt.`);
    (f.linjer.length ? out.changed : out.removed).push(f.linjer.length ? f : f.id);
  }
  out.removed.forEach(id => fakt.splice(fakt.findIndex(f => f.id === id), 1));
  const rest = linjeSum(fakt, c.id);
  if (rest > 0) {
    const org = fakt.filter(f => f.type === "faktura" && f.status !== "kladde" && f.linjer.some(l => l.sag === c.id)).pop();
    if (org) { out.changed.push(nyKredit(fakt, c, org, rest, `afgørelsen på ${c.sagsnr} er fortrudt efter fakturering (${org.nr}).`, who, newId)); if (!out.changed.includes(org)) out.changed.push(org); }
  }
  // an open objection against the case is answered by the credit note
  fakt.filter(f => (f.indsigelser || []).some(i => i.sag === c.id && !i.svar)).forEach(f => {
    const i = f.indsigelser.find(x => x.sag === c.id && !x.svar);
    i.svar = { udfald: "krediteres", tekst: "Bygherren har fortrudt afgørelsen på sagen, og den krediteres.", af: who, tid: nowStamp(), afg: afgAntal(c) };
    fakLog(f, who, `Indsigelsen mod ${i.sagsnr} er lukket: sagen krediteres, fordi afgørelsen er fortrudt.`);
    if (!out.changed.includes(f)) out.changed.push(f);
  });
  return out;
}
const fakNr = v => str(v, 40);
const gyldigDato = v => /^\d{4}-\d{2}-\d{2}$/.test(v || "") && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v;
// org: for a credit note, the invoice it credits (the credit is set off against what is still unpaid there).
// alle: every invoice, so the finance system's number is not used twice
function sendFaktura(f, d, who, stam, org, alle) {
  if (f.status !== "kladde") return "Fakturaen er allerede sendt.";
  if (!f.linjer.length) return "Kladden har ingen sager.";
  const art = f.type === "kredit" ? "kreditnotaens" : "fakturaens";
  if (!fakNr(d.fakturanr)) return `Skriv ${art} nummer fra økonomisystemet.`;
  if ((alle || []).some(x => x.id !== f.id && x.sendt?.fakturanr && x.sendt.fakturanr.toLowerCase() === fakNr(d.fakturanr).toLowerCase())) return `Nummeret ${fakNr(d.fakturanr)} er allerede brugt på en anden faktura.`;
  if (!gyldigDato(d.dato)) return "Skriv datoen som dd.mm.åååå.";
  if (d.dato > today()) return "Datoen må ikke ligge i fremtiden.";
  if (d.dato < `${f.maaned}-01`) return `Datoen kan ikke ligge før ${maanedNavn(f.maaned)}.`;
  if (f.type === "kredit" && org?.sendt?.dato && d.dato < org.sendt.dato) return `Kreditnotaen kan ikke dateres før fakturaen ${org.nr} (${dk(org.sendt.dato)}).`;
  const sidst = f.linjer.map(l => l.godkendt || "").sort().pop();
  if (f.type !== "kredit" && sidst && d.dato < sidst) return `Fakturadatoen kan ikke ligge før den sidste godkendelse på fakturaen (${dk(sidst)}).`;
  f.status = "sendt"; f.sendt = { dato: d.dato, fakturanr: fakNr(d.fakturanr), af: who, tid: nowStamp() };
  f.forfald = f.type === "kredit" ? d.dato : addDays(d.dato, FAKTURA.betalingsfrist); f.stamdata = stam ? { ...stam } : null;
  fakLog(f, who, `Markeret som sendt. Nummer i økonomisystemet: ${f.sendt.fakturanr}, dato ${dk(d.dato)}${f.type === "kredit" ? "" : `, forfald ${dk(f.forfald)}`}.`);
  if (f.type === "kredit") {
    const k = fakturaTotal(f).inkl, rest = org && org.status !== "kladde" ? fakturaTotal(org).rest : 0, mod = r2(Math.min(k, Math.max(0, rest)));
    if (org) org.kreditSum = r2((org.kreditSum || 0) + k);
    if (mod > 0) {
      org.betalinger.push({ dato: d.dato, beloeb: mod, kredit: f.nr, af: who, tid: nowStamp() });
      if (fakturaTotal(org).rest <= 0) org.status = "betalt";
      fakLog(org, who, `Kreditnota ${f.nr} på ${kr(mod)} er modregnet i fakturaen.`);
    } else if (org) fakLog(org, who, `Kreditnota ${f.nr} på ${kr(k)} er sendt.`);
    // what could not be set off has already been paid by the authority and is paid back
    f.tilbage = r2(k - mod);
    if (alle) syncKredit(alle);
    f.afregning = mod >= k ? `Modregnet i ${org.nr}.` : mod > 0 ? `${kr(mod)} modregnet i ${org.nr}. ${kr(f.tilbage)} skal tilbagebetales.` : `${org ? org.nr : "Fakturaen"} var betalt. ${kr(f.tilbage)} skal tilbagebetales.`;
    fakLog(f, who, f.afregning);
  }
  return null;
}
// On an invoice: a payment from the authority. On a credit note: HL's refund to the authority.
function registrerBetaling(f, d, who) {
  const kredit = f.type === "kredit";
  if (f.status === "kladde") return `${kredit ? "Kreditnotaen" : "Fakturaen"} er ikke sendt endnu.`;
  const t = fakturaTotal(f), beloeb = r2(Number(d.beloeb));
  if (t.rest <= 0) return kredit ? "Der er intet at tilbagebetale på kreditnotaen." : "Fakturaen er allerede betalt.";
  if (!gyldigDato(d.dato) || d.dato > today() || d.dato < f.sendt.dato) return `Skriv en gyldig dato (ikke før ${kredit ? "kreditnotaens" : "fakturaens"} dato og ikke i fremtiden).`;
  if (!(beloeb > 0) || beloeb > t.rest) return `Beløbet skal være mellem 0,01 og ${kr(t.rest)}.`;
  f.betalinger.push({ dato: d.dato, beloeb, af: who, tid: nowStamp() });
  if (!kredit && fakturaTotal(f).rest <= 0) f.status = "betalt";
  fakLog(f, who, `${kredit ? "Tilbagebetaling" : "Betaling"} registreret: ${kr(beloeb)} den ${dk(d.dato)}.`);
  return null;
}
function registrerRykker(f, d, who) {
  if (fakturaStatus(f) !== "forfalden") return "Der kan kun sendes rykker på en forfalden faktura (ikke på et beløb under indsigelse).";
  if (!gyldigDato(d.dato)) return "Skriv datoen som dd.mm.åååå.";
  if (d.dato > today()) return "Datoen må ikke ligge i fremtiden.";
  const ff = gaeldendeForfald(f);
  if (d.dato <= ff) return `Rykkeren skal dateres efter forfaldsdatoen (${dk(ff)}).`;
  const forrige = f.rykkere.at(-1)?.dato;
  if (forrige && d.dato <= forrige) return `Rykkeren skal dateres efter den forrige rykker (${dk(forrige)}).`;
  f.rykkere.push({ dato: d.dato, note: str(d.note, 500), af: who, tid: nowStamp() });
  fakLog(f, who, `Rykker ${f.rykkere.length} registreret den ${dk(d.dato)}.`);
  return null;
}
function indsigelse(f, d, who, fakt) {
  if (f.type !== "faktura" || f.status === "kladde") return "Der kan kun gøres indsigelse mod en sendt faktura.";
  const l = f.linjer.find(x => x.sag === d.sag);
  if (!l) return "Sagen står ikke på fakturaen.";
  if (f.indsigelser.some(i => i.sag === d.sag && i.svar?.udfald === "krediteres") || (fakt && linjeSum(fakt, d.sag) <= 0) || (f.kreditSager || []).includes(d.sag)) return "Sagen er allerede krediteret.";
  // one objection per case on an invoice, and only until the invoice is due
  if (f.indsigelser.some(i => i.sag === d.sag && !i.svar)) return "Der er allerede en åben indsigelse mod sagen.";
  if (f.indsigelser.some(i => i.sag === d.sag)) return "Der er allerede gjort indsigelse mod sagen, og den er besvaret. Kontakt Hovedstadens Letbane, hvis I stadig er uenige.";
  if (f.forfald && f.forfald < today()) return `Fristen for indsigelse udløb ved forfald ${dk(f.forfald)}. Kontakt Hovedstadens Letbane.`;
  const tekst = str(d.tekst, 2000);
  if (tekst.length < 5) return "Skriv, hvad indsigelsen går ud på.";
  f.indsigelser.push({ sag: d.sag, sagsnr: l.sagsnr, tekst, af: who, tid: nowStamp(), svar: null });
  fakLog(f, who, `Indsigelse mod ${l.sagsnr}: ${tekst}`);
  return null;
}
// udfald "fastholdt" keeps the invoice; "krediteres" gives a credit note draft for the case
function svarIndsigelse(fakt, f, d, who, cases, newId) {
  const i = f.indsigelser.find(x => x.sag === d.sag && !x.svar);
  if (!i) return { error: "Der er ingen åben indsigelse mod sagen." };
  if (!["fastholdt", "krediteres"].includes(d.udfald)) return { error: "Vælg, om fakturaen fastholdes, eller sagen krediteres." };
  const tekst = str(d.tekst, 2000);
  if (tekst.length < 3) return { error: "Skriv et svar til myndigheden." };
  if (d.udfald === "fastholdt" && linjeSum(fakt, d.sag) <= 0) return { error: "Sagen krediteres allerede, fordi Bygherren har fortrudt afgørelsen. Vælg «Sagen krediteres»." };
  i.svar = { udfald: d.udfald, tekst, af: who, tid: nowStamp() };
  const sagen = cases.find(x => x.id === d.sag); if (sagen) i.svar.afg = afgAntal(sagen);
  // an upheld amount is due 14 days after the answer at the earliest
  if (d.udfald === "fastholdt") { const ny = addDays(today(), INDSIGELSE_SVARFRIST); i.svar.forfald = f.forfald && f.forfald > ny ? f.forfald : ny; }
  fakLog(f, who, `Svar på indsigelse mod ${i.sagsnr}: ${d.udfald === "krediteres" ? "krediteres" : `fastholdt, beløbet forfalder ${dk(i.svar.forfald)}`}. ${tekst}`);
  let kredit = null;
  if (d.udfald === "krediteres") {
    const c = cases.find(x => x.id === d.sag) || { id: d.sag, sagsnr: i.sagsnr };
    const rest = linjeSum(fakt, d.sag);
    if (rest > 0) kredit = nyKredit(fakt, c, f, rest, `indsigelse mod ${i.sagsnr} på ${f.nr} er imødekommet.`, who, newId);
  }
  return { kredit };
}
// What a road authority receives of its own sent invoice: amounts, dates and the answers to its objections,
// but not HL's internal history, reminder notes or the names of HL's staff
function publicFaktura(f) {
  const t = x => x || "";
  return { pub: true, id: f.id, nr: f.nr, type: f.type, myndighed: f.myndighed, maaned: f.maaned, status: f.status, rev: f.rev, dannet: f.dannet,
    linjer: f.linjer, momsSats: f.momsSats, ...(typeof f.momsFast === "number" ? { momsFast: f.momsFast } : {}), forfald: f.forfald, kreditFor: f.kreditFor,
    kreditSum: f.kreditSum || 0, tilbage: f.tilbage || 0, ...(f.kreditKladde ? { kreditKladde: f.kreditKladde, kreditSager: f.kreditSager } : {}), stamdata: null,
    sendt: f.sendt ? { dato: f.sendt.dato, fakturanr: f.sendt.fakturanr, tid: t(f.sendt.tid) } : null,
    betalinger: (f.betalinger || []).map(b => ({ dato: b.dato, beloeb: b.beloeb, ...(b.kredit ? { kredit: b.kredit } : {}), tid: t(b.tid) })),
    rykkere: (f.rykkere || []).map(r => ({ dato: r.dato, tid: t(r.tid) })),
    indsigelser: (f.indsigelser || []).map(i => ({ sag: i.sag, sagsnr: i.sagsnr, tekst: i.tekst, af: i.af, tid: i.tid,
      svar: i.svar ? { udfald: i.svar.udfald, tekst: i.svar.tekst, tid: i.svar.tid, af: "Hovedstadens Letbane", ...(i.svar.forfald ? { forfald: i.svar.forfald } : {}) } : null })),
    historik: [] };
}
// Approved cases not on any invoice yet: they go on next month's draft
const ikkeFaktureret = (fakt, cases) => cases.filter(c => fakturerbar(c, fakt) && linjeSum(fakt, c.id) === 0).map(c => ({ ...fakLinje(c), myndighed: myndighed(c.anlaeg), maaned: fakMaaned(c) }));
const forfaldenDage = (f, idag = today()) => fakturaStatus(f, idag) === "forfalden" ? dayNo(idag) - dayNo(gaeldendeForfald(f)) : 0;
// the authority can object to a case on a sent invoice until it is due, once per case
const kanIndsigelse = (f, sag, idag = today()) => f.type === "faktura" && f.status !== "kladde" && !(f.forfald && f.forfald < idag) && !(f.indsigelser || []).some(i => i.sag === sag) && !(f.kreditSager || []).includes(sag);
// Key figures for a set of invoices (one authority, or all). Paid means real payments, not credit set-off.
function fakNoegletal(fakt, idag = today()) {
  const y = idag.slice(0, 4), ly = String(+y - 1), sendt = fakt.filter(f => f.status !== "kladde"), sum = (l, fn) => r2(l.reduce((t, x) => t + fn(x), 0));
  const fk = sendt.filter(f => f.type === "faktura"), kn = sendt.filter(f => f.type === "kredit");
  const bet = fk.flatMap(f => f.betalinger.filter(b => !b.kredit));
  // the part under an open objection is not overdue: it waits with the rest
  const aabne = fk.map(f => { const t = fakturaTotal(f), p = pause(f, idag), hold = r2(p.tvist + p.kredit + p.udsat), due = f.forfald < idag; return { f, t, tvist: p.tvist, kv: p.kredit, due, forf: due ? r2(t.rest - hold) : 0, venter: due ? hold : t.rest }; }).filter(x => x.t.rest > 0);
  const forf = aabne.filter(x => x.forf > 0), venter = aabne.filter(x => x.venter > 0);
  // next due date: only invoices not yet due
  const kommende = aabne.map(x => { if (!x.due) return { ...x, dato: x.f.forfald, beloeb: x.t.rest };
      const ud = pause(x.f, idag).udsat; if (!(ud > 0)) return null;
      return { ...x, dato: (x.f.indsigelser || []).filter(i => i.svar?.udfald === "fastholdt" && i.svar.forfald >= idag).map(i => i.svar.forfald).sort()[0], beloeb: ud }; })
    .filter(x => x && x.dato).sort((a, b) => a.dato.localeCompare(b.dato));
  const naesteDato = kommende[0]?.dato, sammeDag = kommende.filter(x => x.dato === naesteDato);
  return {
    betaltIAar: sum(bet.filter(b => b.dato.startsWith(y)), b => b.beloeb), betaltSidsteAar: sum(bet.filter(b => b.dato.startsWith(ly)), b => b.beloeb),
    tilbagebetaltIAar: sum(kn.flatMap(f => f.betalinger.filter(b => !b.kredit && b.dato.startsWith(y))), b => b.beloeb),
    faktureretIAar: sum(fk.filter(f => f.sendt.dato.startsWith(y)), f => fakturaTotal(f).inkl), krediteretIAar: sum(kn.filter(f => f.sendt.dato.startsWith(y)), f => fakturaTotal(f).inkl),
    venter: sum(venter, x => x.venter), venterAntal: venter.length, forfaldent: sum(forf, x => x.forf), forfaldentAntal: forf.length,
    omtvistet: sum(aabne, x => x.tvist), afventerKredit: sum(aabne, x => x.kv),
    tilgode: sum(kn, f => fakturaTotal(f).rest), tilgodeAntal: kn.filter(f => fakturaTotal(f).rest > 0).length,
    naeste: naesteDato ? { dato: naesteDato, beloeb: sum(sammeDag, x => x.beloeb), antal: sammeDag.length, nr: sammeDag[0].f.nr, id: sammeDag[0].f.id } : null, kladder: fakt.filter(f => f.status === "kladde").length,
  };
}
// Billing details per authority, kept by finance. EAN (GLN) and CVR are checked with their check digits.
const eanOk = v => /^\d{13}$/.test(v) && (10 - [...v.slice(0, 12)].reduce((t, d, i) => t + +d * (i % 2 ? 3 : 1), 0) % 10) % 10 === +v[12];
const cvrOk = v => /^\d{8}$/.test(v) && [...v].reduce((t, d, i) => t + +d * [2, 7, 6, 5, 4, 3, 2, 1][i], 0) % 11 === 0;
function normStam(d) {
  const s = { ean: str(d?.ean, 20).replace(/\s/g, ""), cvr: str(d?.cvr, 20).replace(/\s/g, ""), reference: str(d?.reference, 60), kontakt: str(d?.kontakt, 80), email: str(d?.email, 120) };
  if (s.ean && !eanOk(s.ean)) return { error: "EAN-nummeret skal have 13 cifre og et gyldigt kontrolciffer." };
  if (s.cvr && !cvrOk(s.cvr)) return { error: "CVR-nummeret skal have 8 cifre og være gyldigt." };
  if (s.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.email)) return { error: "E-mailadressen er ikke gyldig." };
  return { stam: s };
}
// Example billing details: obviously fake EAN numbers (starting 000000), no CVR. One authority with a draft lacks EAN.
function seedStamdata(fakt) {
  const ean = n => { const b = "00000000" + String(n).padStart(4, "0"); return b + (10 - [...b].reduce((t, d, i) => t + +d * (i % 2 ? 3 : 1), 0) % 10) % 10; };
  const out = {};
  [...new Set(fakt.map(f => f.myndighed))].forEach((m, i) => {
    if (fakt.some(f => f.myndighed === m && f.status === "kladde")) return;
    out[m] = { ean: ean(101 + i), cvr: "", reference: "Signalanlæg Ring 3 (eksempel)", kontakt: "Kreditorbogholderiet (eksempel)", email: "", opdateret: "2026-01-15 09:00", af: "Økonomi (eksempel)" };
  });
  return out;
}
// Example invoices for the prototype, built from the example cases: older months paid, one overdue with a reminder,
// one with an objection, the latest month sent and one still a draft. Invoice numbers are marked EKS (example).
function seedFakturaer(cases) {
  const fakt = [], ids = (n => () => `f-eks-${++n}`)(0), grp = new Map();
  cases.filter(c => fakturerbar(c, [])).sort((a, b) => godkendtTid(a).localeCompare(godkendtTid(b))).forEach(c => { const k = `${fakMaaned(c)}|${myndighed(c.anlaeg)}`; grp.set(k, [...(grp.get(k) || []), c]); });
  const keys = [...grp.keys()], sidst = keys.at(-1).split("|")[0];
  let n = 100;
  // last year: two paid invoices per authority, with made-up cases, so "betalt sidste år" has something to show
  const ms = [...new Set(keys.map(k => k.split("|")[1]))].sort((a, b) => a.localeCompare(b, "da")), ty = String(+today().slice(0, 4) - 1);
  let sn = 300;
  [`${ty}-05`, `${ty}-11`].forEach((M, j) => ms.forEach((m, i) => {
    const kryds = ANLAEG.filter(a => myndighed(a.kode) === m), dato = addDays(addMonths(M + "-01", 1), 4), who = "Økonomi (eksempel)";
    const f = nyFaktura(fakt, "faktura", m, M, ids(), `Kladde dannet automatisk for ${maanedNavn(M)}.`);
    f.dannet = f.historik[0].tid = `${addMonths(M + "-01", 1)} 06:00`;
    [["Eftersyn", 4850, "Halvårligt eftersyn (eksempel)"], ["Drift", 2380 + 410 * ((i + j) % 4), "Udskiftning af defekt signalpære (eksempel)"]].slice(0, 1 + ((i + j) % 2)).forEach(([type, beloeb, arbejde], k) => {
      const d = addDays(M + "-01", 6 + 9 * k);
      f.linjer.push({ sag: `eks-${ty}-${++sn}`, sagsnr: `ITS-${ty.slice(2)}-0${sn}`, anlaeg: kryds[(i + k) % kryds.length].kode, type, dato: d, godkendt: addDays(d, 5), arbejde, beloeb });
    });
    const t = fakturaTotal(f), bd = addDays(dato, 24);
    Object.assign(f, { status: "betalt", sendt: { dato, fakturanr: `EKS-${++n}`, af: who, tid: `${dato} 10:00` }, forfald: addDays(dato, FAKTURA.betalingsfrist) });
    f.betalinger.push({ dato: bd, beloeb: t.inkl, af: who, tid: `${bd} 12:00` });
    f.historik.push({ tid: `${dato} 10:00`, af: who, tekst: `Markeret som sendt. Nummer i økonomisystemet: EKS-${n} (eksempel).` }, { tid: `${bd} 12:00`, af: who, tekst: `Betaling registreret: ${kr(t.inkl)} (eksempel).` });
    fakt.push(f);
  }));
  keys.forEach((k, i) => {
    const [M, m] = k.split("|"), f = nyFaktura(fakt, "faktura", m, M, ids(), `Kladde dannet automatisk for ${maanedNavn(M)}.`);
    f.dannet = `${addMonths(M + "-01", 1)} 06:00`; f.historik[0].tid = f.dannet;
    grp.get(k).forEach(c => f.linjer.push(fakLinje(c)));
    fakt.push(f);
    if (M === sidst && i === keys.length - 2) return; // one invoice of the latest month stays a draft
    const dato = addDays(addMonths(M + "-01", 1), 4), t = fakturaTotal(f), who = "Økonomi (eksempel)";
    f.status = "sendt"; f.sendt = { dato, fakturanr: `EKS-${++n}`, af: who, tid: `${dato} 10:00` }; f.forfald = addDays(dato, FAKTURA.betalingsfrist);
    f.historik.push({ tid: `${dato} 10:00`, af: who, tekst: `Markeret som sendt. Nummer i økonomisystemet: EKS-${n} (eksempel).` });
    if (M === sidst) {
      if (!fakt.some(x => x.indsigelser.length)) {
        const l = f.linjer[0], tid = `${addDays(dato, 6)} 13:20`;
        f.indsigelser.push({ sag: l.sag, sagsnr: l.sagsnr, tekst: "Vi mener, at fejlen skyldtes et strømudfald hos forsyningen og ikke anlægget. Kan I sende dokumentation for, hvad der blev udskiftet? (eksempel)", af: `${m} (eksempel)`, tid, svar: null });
        f.historik.push({ tid, af: `${m} (eksempel)`, tekst: `Indsigelse mod ${l.sagsnr}.` });
      }
      return;
    }
    if (m === "DTU" && M >= "2026-06") { f.rykkere.push({ dato: addDays(f.forfald, 10), note: "Rykker sendt fra økonomisystemet (eksempel).", af: who, tid: `${addDays(f.forfald, 10)} 09:00` }); return; }
    const bd = addDays(f.forfald, -5); f.betalinger.push({ dato: bd, beloeb: t.inkl, af: who, tid: `${bd} 12:00` }); f.status = "betalt";
    f.historik.push({ tid: `${bd} 12:00`, af: who, tekst: `Betaling registreret: ${kr(t.inkl)} (eksempel).` });
  });
  return fakt;
}

// ---------- INSPECTION (tilsyn) ----------
// The Employer checks ITS' repair before approving it. An inspection either belongs to a case in the portal
// (junction, case number, times and the fault type come from the case) or is made freely, e.g. for an older
// case or something seen on a round. Results, deadlines and deviations follow the standalone inspection app.
const METODER = ["Fysisk på stedet", "SCALA / log", "Kun dokumentation"];
const AFV_STATUS = ["Åben", "Meldt til ITS", "Lukket"];
const CHECK_STATUS = { ok: "OK", afv: "Afvigelse", ik: "Ikke kontrolleret" };
const ALLE_KLASSER = ["1h", "2h", "1wd", "5wd", "10wd", "20wd"];
// Times an inspection is judged on: the case's when it belongs to one, otherwise those typed in
const tilsynTider = (t, c) => c ? { reg: c.dato && isTime(c.tid) ? `${c.dato} ${c.tid}` : "", start: c.start || "", slut: c.slut || "" } : { reg: t.anmeldt || "", start: t.start || "", slut: t.slut || "" };
function tilsynFrister(t, c) {
  const f = FEJL[t.fejl]; if (!f) return null;
  const fri = !f.klasser.length, tal = fri ? ALLE_KLASSER : f.klasser.filter(k => k !== "aftale"), aftale = f.klasser.includes("aftale");
  const klasse = tal.includes(t.klasse) ? t.klasse : fri ? "" : tal[0];
  const ti = tilsynTider(t, c), o = { fri, tal, aftale, klasse, reg: isStamp(ti.reg) ? ti.reg : "" };
  if (!o.reg || !klasse) return o;
  o.respFrist = frist(o.reg, klasse);
  const over = (fr, x) => !isStamp(x) ? "Ikke oplyst" : stampMin(x) > stampMin(fr) ? (t.aftalt ? "Aftalt frist" : `Overskredet (${fmtMin(stampMin(x) - stampMin(fr))})`) : "Overholdt";
  o.resp = over(o.respFrist, ti.start);
  // finished within the response time: information only (required only for hazards or light rail priority)
  o.faerdig = !isStamp(ti.slut) ? "Ikke oplyst" : stampMin(ti.slut) > stampMin(o.respFrist) ? `Nej (${fmtMin(stampMin(ti.slut) - stampMin(o.respFrist))} efter)` : "Ja";
  o.sent = /^Overskredet/.test(o.resp);
  return o;
}
const tilsynResultat = t => { const s = (t.checks || []).map(x => x.s); return s.includes("afv") ? "Afvigelse" : s.length && s.every(Boolean) && s.includes("ok") ? "Godkendt" : "Ikke færdig"; };
const tilsynHarAfv = (t, c) => tilsynResultat(t) === "Afvigelse" || !!tilsynFrister(t, c)?.sent;
const tilsynAaben = (t, c) => tilsynHarAfv(t, c) && t.afvStatus !== "Lukket";
// The deviations of an inspection as lines of text, e.g. for a message to ITS
function tilsynAfvigelser(t, c) {
  // a checkpoint is written as what should be true, so a deviation says that it was not
  const out = (t.checks || []).filter(x => x.s === "afv").map(x => `Ikke OK: ${x.t}`);
  const fr = tilsynFrister(t, c);
  if (fr?.sent) out.push(`Responsfristen ${dkStamp(fr.respFrist)} er ${fr.resp.toLowerCase()}`);
  return out;
}
const nytTilsynNr = (all, dato) => { const y = String(dato || today()).slice(0, 4), n = Math.max(0, ...all.filter(t => String(t.nr || "").startsWith(`T-${y}-`)).map(t => +t.nr.slice(7) || 0)) + 1; return `T-${y}-${String(n).padStart(3, "0")}`; };
// Validates and stores an inspection. d: the form; c: the case it belongs to (or null); who: { navn }.
// Returns { tilsyn, klasse } where klasse is the fault class chosen for the case, or { error }.
function saveTilsyn(all, d, c, who) {
  // the client chooses the id of a new inspection, so a retry after a lost connection updates instead of duplicating
  const key = d.id || d.newId, old = key ? all.find(t => t.id === key) : null;
  // an inspection that was saved on a device but never reached the server keeps its own id (d.id === d.newId)
  if (d.id && !old && d.id !== d.newId) return { error: "Tilsynet findes ikke." };
  if (!old && !/^[A-Za-z0-9_-]{6,60}$/.test(String(d.newId || ""))) return { error: "Tilsynet mangler et id." };
  const f = FEJL[d.fejl];
  const kryds = c ? c.anlaeg : String(d.kryds || "");
  if (!ANL[kryds]) return { error: "Vælg krydset." };
  if (!f) return { error: "Vælg anlægsdel og fejltype." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.dato || "")) return { error: "Skriv tilsynsdatoen." };
  if (d.dato > today()) return { error: "Tilsynsdatoen ligger i fremtiden." };
  const st = Array.isArray(d.checks) ? d.checks : [];
  const checks = f.checks.map((tekst, i) => ({ t: tekst, s: CHECK_STATUS[st[i]?.s] ? st[i].s : "" }));
  const tal = f.klasser.length ? f.klasser.filter(k => k !== "aftale") : ALLE_KLASSER;
  const stamp = v => isStamp(v) ? v : "";
  const t = {
    id: old ? old.id : String(d.newId || ""), nr: old ? old.nr : nytTilsynNr(all, d.dato), dato: d.dato,
    sag: c ? c.id : null, kryds, sagsnr: c ? c.sagsnr : str(d.sagsnr, 40), komponent: str(d.komponent, 120),
    // the version the form was loaded from goes with it, so the server can refuse a stale copy
    ...(d.rev != null || old?.rev != null ? { rev: d.rev ?? old.rev } : {}),
    fejl: f.id, klasse: tal.includes(d.klasse) ? d.klasse : "", metode: METODER.includes(d.metode) ? d.metode : METODER[0], checks,
    anmeldt: c ? "" : stamp(d.anmeldt), start: c ? "" : stamp(d.start), slut: c ? "" : stamp(d.slut), aftalt: !!d.aftalt,
    note: str(d.note, 4000), fotos: fileList(d.fotos), afvStatus: AFV_STATUS.includes(d.afvStatus) ? d.afvStatus : "Åben",
    lukket: d.afvStatus === "Lukket" && /^\d{4}-\d{2}-\d{2}$/.test(d.lukket || "") ? d.lukket : "",
    fejlmelding: old?.fejlmelding || null, af: old?.af || str(who?.navn, 80), oprettet: old?.oprettet || nowStamp(), opdateret: nowStamp(),
  };
  if (!t.id) return { error: "Tilsynet mangler et id." };
  return { tilsyn: t, klasse: c && f.klasser.filter(k => k !== "aftale").length > 1 && t.klasse ? t.klasse : null };
}

const api = {
  ANLAEG, ANL, KOMMUNER, myndighed, POSTER, POST, RULES, TYPER, tyClass, NO_ANM_DOC, ANMELDERE, SIEMENS, betalesAf, STATUS, DONE, LEV, BYG, SEED,
  today, nowStamp, dk, kr, dayNo, weekday, WEEKDAYS, lineSum, total, lineApproved, isApproved, approved, isNormalHours, sheetPending, fileRef, fileList, initCase,
  FEJLKATALOG, FEJL, normFejl, initReport, OMRAADER, OMRAADER_TILSYN, fejlOpslag, klasseNavn, frist, responsTid, fmtMin, isStamp, isTime, dkStamp, arbejdsdag, vinduet,
  KATEGORIER, EFTERSYN_POSTER, TEGNINGER, kildeFor, KOMPONENTTYPER, KTYPE, POST_KTYPE, AARSAGER, GARANTI_AARSAGER, grundbestand, idriftsat, register, aktive, underGaranti, addMonths, monthsBetween, fmtAge,
  runChecks, worst, missingFields, HL_MYN, egenMyndighed, eftersynStatus, responsUr, godkendtTid, stampMin, FAKTURA, FAKTURA_STATUS, MAANEDER, maanedNavn, fakturerbar, linjeSum, fakturaTotal, fakturaStatus, danKladder, fakturaVedFortryd,
  sendFaktura, registrerBetaling, omtvistet, syncKredit, pause, r2, reportProblems, publicFaktura, sidsteForfald, gaeldendeForfald, kanIndsigelse, INDSIGELSE_SVARFRIST, gyldigDato, antalProblem, HELE_ENHEDER, MAKS_ANTAL, NO_REPORT_TYPES, egenReport, registrerRykker, indsigelse, svarIndsigelse, normStam, eanOk, cvrOk, seedFakturaer, seedStamdata, addDays, ikkeFaktureret, forfaldenDage, fakNoegletal, MYNDIGHEDER, publicCase, caseFields, draftProblem, submitCase, resubmitCase, decideCase, markSheet,
  POSTTEKST, EJER, FILTYPER, DOKKRAV, dokKrav, mastAntal, MALING_KOMMUNER, INDEHOLDT, ENHEDER, FARVE, udskiftet, masterFor, allFiles, lineDok,
  createCase, updateCase, saveProblem, nextSagsnr,
  METODER, AFV_STATUS, CHECK_STATUS, ALLE_KLASSER, tilsynTider, tilsynFrister, tilsynResultat, tilsynHarAfv, tilsynAaben, tilsynAfvigelser, nytTilsynNr, saveTilsyn, SEED_TILSYN, withReport, HL, reportProblem, createReport, openReport, publicReport, SEED_REPORTS,
};
if (typeof module !== "undefined" && module.exports) module.exports = api;
else Object.assign(globalThis, api);
})();
