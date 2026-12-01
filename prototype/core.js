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
const ANL = Object.fromEntries(ANLAEG.map(a => [a.kode, a]));
const KOMMUNER = [...new Set(ANLAEG.map(a => a.kommune))];
const KOMMUNE_NAVN = { Lyngby: "Lyngby-Taarbæk Kommune" };
// Owners that are neither the municipality nor Vejdirektoratet (from the AAMS dropdown database)
const EJER = { L13: "DTU", L14: "DTU" };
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
const POST = Object.fromEntries(POSTER.map(p => [p.nr, p]));
// Documentation per invoice line (AAMS workbook, sheet 03). filer: kinds of file that are required;
// mast: one pole number per unit (one per line for metres); fraTil: cable between two poles;
// retning and sn: direction and serial numbers of the old and new unit. Component posts get the pole,
// signal head, colour and serial numbers from the replaced component instead.
const FILTYPER = { fotoDN: "Fotos af defekt og ny", fotoAA: "Fotos ved ankomst og afslutning", ue: "Faktura fra UE med timer",
  koere: "Køreseddel", jord: "Kvittering for jord", defekt: "Dokumentation af defekten", kal: "Dokumentation af kalibrering",
  kabel: "Markering på as-built kabeltegning", dok: "Dokumentation" };
const range = (pre, a, b) => Array.from({ length: b - a + 1 }, (_, i) => `${pre}.${a + i}`);
const DOKKRAV = {};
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
const mastAntal = l => POST[l.post]?.enhed === "stk" ? Math.max(1, Math.round(Number(l.antal) || 0)) : 1;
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
const TYPE_SLUG = { Drift: "drift", Skade: "skade", Garanti: "garanti", Eftersyn: "eftersyn" };
const tyClass = t => TYPE_SLUG[t] ? `ty ty-${TYPE_SLUG[t]}` : "";
// Report documentation is required for every case type except these
const NO_ANM_DOC = ["Skade", "Garanti", "Eftersyn"];
const ANMELDERE = ["Vejmyndighed", "Politi", "OCC", "Bygherre", "Andet"];
const SIEMENS = ["Ja", "Nej", "OCC ved det ikke"];
const BETALERE = ["Bygherre", "Vejmyndighed", "Skadevolder / forsikring", "Leverandør (garanti)"];
const DEFAULT_BETALER = { Drift: "Bygherre", Eftersyn: "Bygherre", Skade: "Skadevolder / forsikring", Garanti: "Leverandør (garanti)" };
const STATUS = { igang: "I gang hos ITS", afventer: "Til kontrol", retur: "Hos leverandør", godkendt: "Godkendt", delvis: "Delvist godkendt", afvist: "Afvist" };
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
const KTYPE = Object.fromEntries(KOMPONENTTYPER.map(t => [t.id, t]));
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
// Failure classes: 1h, 2h, 1wd (1 workday), <n>wd (5-20 workdays), aftale (after appointment).
// With two classes the first is the response deadline (work started) and the last the repair deadline
// (work finished). "aftale" means the deadline can be agreed instead.
const FEJLKATALOG = [
  ["Junction (RTSS)", "RTSS powered off", "1h"],
  ["Junction (RTSS)", "Error on function (cycle time, programs etc.)", "2h"],
  ["Junction (RTSS)", "Error on function (coordination, minor abrivation on greentimes)", "1wd aftale"],
  ["RTSS, general", "Collision or damage not classified", "2h"],
  ["Signal heads", "Damaged (hazard)", "1h"],
  ["Signal heads", "Rotated, misleading for conflicting directions", "1h"],
  ["Signal heads", "Risk of crash", "1h"],
  ["Signal heads", "Shielding hood (turned hood) missing", "2h"],
  ["Signal heads", "Damaged (non-hazard)", "1wd"],
  ["Signal heads", "Rotated, reduced or missing visibility", "1wd"],
  ["Signal heads", "Ordinary hood missing", "10wd"],
  ["Signal heads", "Other minor failures, leaks or disturbing dirt/stickers", "10wd aftale"],
  ["Signal poles", "Damaged pole (risk of tilting or hazard)", "1h 2h"],
  ["Signal poles", "Open hatch (access to terminal block)", "2h"],
  ["Signal poles", "Damaged poles with stop line signal", "1wd"],
  ["Signal poles", "Damaged pole (non-hazard)", "1wd 10wd"],
  ["Signal poles", "Defect or unsealed hatch", "1wd 5wd"],
  ["Signal poles", "Out of plumb (more than 5 cm per meter)", "10wd aftale"],
  ["Signal poles", "Other minor failures, leaks or disturbing dirt/stickers", "10wd aftale"],
  ["Pedestrian push buttons", "Failure (non or permanent demand)", "2h"],
  ["Pedestrian push buttons", "Damaged or open", "1h"],
  ["Pedestrian push buttons", "Other minor failures, leaks or disturbing dirt/stickers", "5wd aftale"],
  ["Acoustic signals", "Damaged, no sound or push button failure", "2h"],
  ["Acoustic signals", "Tactile arrow missing, wrong direction, loose or defect", "1wd"],
  ["Acoustic signals", "Other minor failures or disturbing dirt/stickers", "10wd"],
  ["Cables", "Failure on communication cables", "1wd 10wd"],
  ["Cables", "Failure on signal ring cables (switch off RTSS or with risk of switching off)", "2h"],
  ["Cables", "Failure on signal ring cables (without switch off RTSS)", "10wd aftale"],
  ["Signal units", "Several red lights out in same signal group", "2h"],
  ["Signal units", "1st red light out in a signal group", "1wd"],
  ["Signal units", "Several green / yellow lights out in same signal group", "1wd"],
  ["Signal units", "1st green or 1st yellow out in a signal group", "5wd"],
  ["Signal units", "Green 1-light arrow out", "2h"],
  ["Signal units", "Acknowledgement light or light in bicycle symbol out", "5wd"],
  ["Detectors", "Non-classified error", "2h"],
  ["Detectors", "Missing demand of vehicles (missing activation of signal group)", "1h"],
  ["Detectors", "Failure with consequence of cycle and programs", "2h"],
  ["Detectors", "Defect radar/video setup and calibration (with minor consequences)", "5wd aftale"],
  ["Detectors", "Defect inductive coil (with minor consequences)", "20wd"],
  ["Detectors", "Defect detector cable", "1wd 10wd"],
  ["Detectors", "Missing bus prioritisation", "5wd aftale"],
  ["RTSCC", "Failure on control panel (non critical damage)", "5wd aftale"],
  ["RTSCC", "Program clock (failure/damage)", "1wd aftale"],
  ["RTSCC", "Open cabinet", "2h"],
  ["RTSCC", "Damaged cabinat", "5wd aftale"],
  ["RTSCC", "Other minor failures, leaks or disturbing dirt/stickers", "10wd aftale"],
].map(([omraade, situation, klasser]) => ({ omraade, situation, klasser: klasser.split(" ") }));
// Appendix A has one table for failures registered 01:00-05:00 and one for 05:00-01:00. The copies
// received are identical, so both windows use the same catalogue; a different night table goes here.
const RESPONSTABEL = { nat: FEJLKATALOG, dag: FEJLKATALOG };
const OMRAADER = [...new Set(FEJLKATALOG.map(f => f.omraade))];
const vinduet = tid => tid >= "01:00" && tid < "05:00" ? "nat" : "dag";
const fejlOpslag = (f, tid) => f && RESPONSTABEL[vinduet(tid || "")].find(x => x.omraade === f.omraade && x.situation === f.situation);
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
// Works out deadlines, response time, duration and whether the deadlines were met
function responsTid(c) {
  const f = fejlOpslag(c.fejl, c.tid);
  if (!f || !c.dato || !isTime(c.tid)) return null;
  const reg = `${c.dato} ${c.tid}`, tal = f.klasser.filter(k => k !== "aftale"), aftale = f.klasser.includes("aftale");
  const respFrist = tal[0] ? frist(reg, tal[0]) : null, udbFrist = tal.length > 1 ? frist(reg, tal[tal.length - 1]) : null;
  const r = { f, reg, vindue: vinduet(c.tid), aftale, respFrist, udbFrist, respKlasse: tal[0], udbKlasse: tal.length > 1 ? tal[tal.length - 1] : null };
  if (isStamp(c.start)) { r.respons = stampMin(c.start) - stampMin(reg); if (respFrist) r.respSent = Math.max(0, stampMin(c.start) - stampMin(respFrist)); }
  if (isStamp(c.start) && isStamp(c.slut)) r.varighed = stampMin(c.slut) - stampMin(c.start);
  if (isStamp(c.slut) && udbFrist) r.udbSent = Math.max(0, stampMin(c.slut) - stampMin(udbFrist));
  return r;
}

// ---------- EXAMPLE CASES ----------
// afvist: post rejected; gAntal: approved quantity when adjusted; komm: controller comment on the post
const L = (post, antal, o) => ({ post, antal, pris: POST[post].pris, afvist: false, gAntal: null, komm: "", ...o });
const sent = (dato, tid, extra) => [{ fra: LEV, tid: `${dato} ${tid}`, handling: "Indsendt", tekst: "", filer: [] }, ...(extra || [])];
const SEED = [
  { id: "h7", anmFiler: ["OCC_fejlmelding_feb.pdf"], sagsnr: "ITS-26-0218", anlaeg: "L14", dato: "2026-02-10", tid: "07:40", anmelder: { type: "OCC", navn: "OCC, vagthavende", ref: "OCC-26-02-044", siemens: "Ja", siemensRef: "SCS 4398811" }, type: "Drift", fejl: { omraade: "Detectors", situation: "Missing demand of vehicles (missing activation of signal group)" }, start: "2026-02-10 08:25", slut: "2026-02-10 10:10", anmeldelse: "Letbanen får ikke grønt fra nord.", arbejde: "Radar 2 (mast 2.1) defekt. Udskiftet og kalibreret.", tekniker: "Mads Krogh", linjer: [L("x.5.1.2", 1), L("x.5.3.40", 1)], filer: ["foto_radar_feb.jpg"], status: "godkendt", betaler: "Bygherre", eksporteret: true,
    udskiftninger: [{ type: "radar", fjern: "L14/M2.1/2", aarsag: "Defekt komponent", serie: "RAD-26-10233", brugt: false, restLevetid: null }],
    log: sent("2026-02-10", "13:20", [{ fra: BYG, tid: "2026-02-12 09:00", handling: "Godkendt", tekst: "", filer: [] }]) },
  { id: "h8", anmFiler: ["OCC_fejlmelding_jun.pdf"], sagsnr: "ITS-26-0655", anlaeg: "L14", dato: "2026-06-18", tid: "16:05", anmelder: { type: "OCC", navn: "OCC, vagthavende", ref: "OCC-26-06-129", siemens: "Ja", siemensRef: "SCS 4430267" }, type: "Drift", fejl: { omraade: "Detectors", situation: "Missing demand of vehicles (missing activation of signal group)" }, start: "2026-06-18 17:40", slut: "2026-06-18 19:00", anmeldelse: "Letbanen får ikke grønt fra nord.", arbejde: "Radar 2 (mast 2.1) defekt igen. Udskiftet.", tekniker: "Ali Demir", linjer: [L("x.4.1.3", 1), L("x.5.3.40", 1), L("x.5.1.3", 1)], filer: ["foto_radar_jun.jpg"], status: "godkendt", betaler: "Bygherre", eksporteret: true,
    udskiftninger: [{ type: "radar", fjern: "h7/0", aarsag: "Defekt komponent", serie: "RAD-26-11870", brugt: false, restLevetid: null }],
    log: sent("2026-06-19", "08:10", [{ fra: BYG, tid: "2026-06-22 10:40", handling: "Godkendt", tekst: "", filer: [] }]) },
  { id: "h1", anmFiler: ["serviceplan_2026.pdf"], sagsnr: "ITS-26-0412", anlaeg: "GL9", dato: "2026-03-12", tid: "09:00", anmelder: { type: "Bygherre", navn: "Serviceplan", ref: "" }, type: "Eftersyn", fejl: null, start: "2026-03-12 09:00", slut: "2026-03-12 12:30", anmeldelse: "Planlagt forårseftersyn.", arbejde: "Eftersyn udført jf. tjekliste. Lamper, knapper og detektorer testet.", tekniker: "Jonas Hviid", linjer: [L("x.5.7.4", 1)], filer: ["tjekliste_GL9_marts.pdf"], status: "godkendt", betaler: "Bygherre", eksporteret: true,
    log: sent("2026-03-12", "15:10", [{ fra: BYG, tid: "2026-03-16 08:40", handling: "Godkendt", tekst: "", filer: [] }]) },
  { id: "h6", anmFiler: ["serviceplan_2026.pdf"], sagsnr: "ITS-26-0941", anlaeg: "B5", dato: "2026-09-02", tid: "07:30", anmelder: { type: "Bygherre", navn: "Serviceplan", ref: "" }, type: "Eftersyn", fejl: null, start: "2026-09-02 07:30", slut: "2026-09-02 10:45", anmeldelse: "Planlagt efterårseftersyn.", arbejde: "Eftersyn udført jf. tjekliste. Detektorer justeret.", tekniker: "Jonas Hviid", linjer: [L("x.5.7.4", 1)], filer: ["tjekliste_B5_sept.pdf"], status: "godkendt", betaler: "Bygherre", eksporteret: true,
    log: sent("2026-09-02", "14:30", [{ fra: BYG, tid: "2026-09-04 10:15", handling: "Godkendt", tekst: "", filer: [] }]) },
  { id: "h2", anmFiler: ["serviceplan_2026.pdf"], sagsnr: "ITS-26-0988", anlaeg: "GL9", dato: "2026-09-08", tid: "08:30", anmelder: { type: "Bygherre", navn: "Serviceplan", ref: "" }, type: "Eftersyn", fejl: null, start: "2026-09-08 08:30", slut: "2026-09-08 11:40", anmeldelse: "Planlagt efterårseftersyn.", arbejde: "Eftersyn udført jf. tjekliste. 1 LED-lampe skiftet (indeholdt).", tekniker: "Jonas Hviid", linjer: [L("x.5.7.4", 1)], filer: ["tjekliste_GL9_sept.pdf"], status: "godkendt", betaler: "Bygherre", eksporteret: true,
    log: sent("2026-09-08", "14:00", [{ fra: BYG, tid: "2026-09-10 09:05", handling: "Godkendt", tekst: "", filer: [] }]) },
  { id: "h5", udskiftninger: [{ type: "h3", fjern: "L3/M1.1/1", aarsag: "Defekt komponent", serie: "H3-26-30021", brugt: false, restLevetid: null }], anmFiler: ["mail_LTK_fejlmelding.eml"], sagsnr: "ITS-26-1121", anlaeg: "L3", dato: "2026-10-15", tid: "08:00", anmelder: { type: "Vejmyndighed", navn: "Lyngby-Taarbæk Kommune, Trafik", ref: "LTK-26-5502" }, type: "Drift", fejl: { omraade: "Signal units", situation: "1st red light out in a signal group" }, start: "2026-10-15 13:00", slut: "2026-10-15 16:00", anmeldelse: "Signalhoved for venstresving viser svagt rødt lys.", arbejde: "Flere LED-moduler udbrændt. Signalhoved udskiftet og anlæg testet.", tekniker: "Sara Lund", linjer: [L("x.5.1.2", 4, { gAntal: 3, komm: "Montage af ét signalhoved er normeret til 3 timer." }), L("x.5.3.16", 1), L("x.5.5.2", 1), L("x.5.2.3", 3), L("x.5.2.2", 2, { afvist: true, komm: "Liftbil ikke nødvendig. Signalhovedet sidder i 3 m højde på eksisterende mast." })], filer: ["foto_gammelt_signalhoved.jpg", "foto_nyt_signalhoved.jpg"], status: "delvis", betaler: "Bygherre", eksporteret: true,
    log: sent("2026-10-15", "16:20", [{ fra: BYG, tid: "2026-10-17 10:30", handling: "Delvist godkendt", tekst: "Post 2.05 afvist og antal justeret på post 2.03. Se kommentarerne på linjerne.", filer: [] }]) },
  { id: "h3", anmFiler: ["mail_herlev_fejlmelding.eml"], sagsnr: "ITS-26-1162", anlaeg: "H4", dato: "2026-10-21", tid: "10:40", anmelder: { type: "Vejmyndighed", navn: "Herlev Kommune, Vej & Park", ref: "HK-2026-3318" }, type: "Drift", fejl: { omraade: "Junction (RTSS)", situation: "RTSS powered off" }, start: "2026-10-21 11:25", slut: "2026-10-21 13:10", anmeldelse: "Mørkt anlæg, Herlev Hovedgade.", arbejde: "Fejlsøgt styreapparat. Sikring udløst pga. fugt i kabelskab. Tørret ud og genstartet.", tekniker: "Mads Krogh", linjer: [L("x.5.1.2", 2)], filer: ["foto_kabelskab.jpg", "mail_herlev.eml"], status: "godkendt", betaler: "Bygherre", eksporteret: false,
    log: sent("2026-10-21", "15:05", [{ fra: BYG, tid: "2026-10-23 09:12", handling: "Godkendt", tekst: "", filer: [] }]) },
  { id: "h4", udskiftninger: [{ type: "st_lav", fjern: "G6/M1.1", aarsag: "Påkørsel", serie: "STL-26-00412", brugt: false, restLevetid: null }], sagsnr: "ITS-26-1187", anlaeg: "G6", dato: "2026-10-24", tid: "02:40", anmelder: { type: "Politi", navn: "Københavns Vestegns Politi", ref: "J.nr. 0100-84321-00917-26" }, type: "Skade", fejl: { omraade: "Signal poles", situation: "Damaged pole (risk of tilting or hazard)" }, start: "2026-10-24 03:25", slut: "2026-10-24 04:35", anmeldelse: "Signalmast påkørt i Buddinge Rundkørslen. Mast ligger på cykelstien.", arbejde: "Pladsen sikret og afspærret. Mast nr. 4 fjernet, ny mast og fundament etableret, signalhoved genmonteret og anlæg testet.", tekniker: "Sara Lund", linjer: [L("x.4.1.3", 1), L("x.5.2.3", 2), L("x.5.3.7", 1), L("x.5.5.6", 1), L("x.5.2.2", 2), L("x.5.1.3", 3)], filer: ["foto_1.jpg", "foto_2.jpg", "foto_3.jpg", "foto_ny_mast.jpg", "politirapport.pdf"], status: "godkendt", betaler: "Skadevolder / forsikring", eksporteret: false,
    log: sent("2026-10-24", "11:30", [{ fra: BYG, tid: "2026-10-26 08:55", handling: "Godkendt", tekst: "Sendes videre til regres hos skadevolders forsikring.", filer: [] }]) },
  { id: "c4", udskiftninger: [{ type: "tryk", fjern: "B3/M1.1/2", aarsag: "Påkørsel", serie: "TRY-26-77310", brugt: false, restLevetid: null }], sagsnr: "ITS-26-1191", anlaeg: "B3", dato: "2026-10-22", tid: "17:50", anmelder: { type: "Politi", navn: "Københavns Vestegns Politi", ref: "J.nr. 0100-84321-00954-26" }, type: "Skade", fejl: { omraade: "Pedestrian push buttons", situation: "Damaged or open" }, start: "2026-10-22 18:35", slut: "2026-10-22 20:00", anmeldelse: "Påkørt trykknapstander, Park Allé.", arbejde: "Stander rettet op, trykknapboks udskiftet.", tekniker: "Ali Demir", linjer: [L("x.4.1.3", 1), L("x.5.3.20", 1), L("x.5.1.3", 1.5)], filer: ["foto_efter.jpg"], status: "retur", betaler: "", eksporteret: false,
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
const dk = d => { if (!d) return ""; const [y, m, dd] = d.split("-"); return `${+dd}.${+m}.${y}`; };
const kr = n => n.toLocaleString("da-DK", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " kr";
const dayNo = d => { const [y, m, dd] = d.split("-").map(Number); return Date.UTC(y, m - 1, dd) / 86400000; };
const weekday = d => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); };
const WEEKDAYS = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
const lineSum = l => Math.round(l.antal * l.pris * 100) / 100;
const total = c => c.linjer.reduce((s, l) => s + lineSum(l), 0);
const lineApproved = l => l.afvist ? 0 : Math.round((l.gAntal ?? l.antal) * l.pris * 100) / 100;
const isApproved = c => c.status === "godkendt" || c.status === "delvis";
const approved = c => isApproved(c) ? c.linjer.reduce((s, l) => s + lineApproved(l), 0) : 0;
const isNormalHours = st => { const [d, t] = st.split(" "); return arbejdsdag(d) && t >= RULES.normalStart && t <= RULES.normalSlut; };
// A case needs sheet work when its approved amount or payer differs from what was transferred
const sheetPending = c => isApproved(c) ? !c.overfoert || c.overfoert.beloeb !== approved(c) || c.overfoert.betaler !== c.betaler : !!c.overfoert && c.overfoert.beloeb !== 0;
const addDays = (d, n) => new Date(Date.UTC(...d.split("-").map((x, i) => i === 1 ? x - 1 : +x)) + n * 864e5).toISOString().slice(0, 10);
const addMonths = (d, n) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, dd)).toISOString().slice(0, 10); };
const monthsBetween = (a, b) => (dayNo(b) - dayNo(a)) / 30.44;
const fmtAge = mdr => mdr < 1 ? `${Math.round(mdr * 30.44)} dage` : mdr < 24 ? `${Math.round(mdr)} måneder` : `${(mdr / 12).toFixed(1).replace(".", ",")} år`;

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
  if (c.eksporteret) c.overfoert = { beloeb: approved(c), betaler: c.betaler };
  delete c.eksporteret; c.overfoert ??= null;
  c.anmFiler = fileList(c.anmFiler); c.filer = fileList(c.filer); c.udskiftninger ??= []; c.estimat ??= [];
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

  if (c.type === "Garanti" && total(c) > 0) add("fejl", "Garantisag med beløb", `Garantiarbejde er uden beregning, men der faktureres ${kr(total(c))}. Fjern linjerne eller vælg en anden sagstype.`, true);

  if (c.anlaeg && c.dato) earlier.filter(o => o.anlaeg === c.anlaeg && Math.abs(dayNo(o.dato) - dayNo(c.dato)) <= RULES.dobbeltVindueDage).forEach(o => {
    const shared = [...new Set(c.linjer.filter(l => o.linjer.some(m => m.post === l.post)).map(l => l.post))];
    if (!shared.length) return;
    const materiel = shared.filter(p => !TIME_POSTER.includes(p) && !p.startsWith("x.5.2.") && p !== "x.4.1.3");
    const sammeFejl = !!c.fejl && !!o.fejl && c.fejl.situation === o.fejl.situation, taet = Math.abs(dayNo(o.dato) - dayNo(c.dato)) <= 1;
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
  if (isStamp(c.slut) && c.slut.slice(0, 10) > today()) add("fejl", "Sluttidspunktet ligger i fremtiden", `${dkStamp(c.slut)} er efter i dag.`, true, null, "f-slut");
  const rt = responsTid(c);
  if (rt && rt.respSent > 0) add(rt.aftale ? "info" : "advarsel", "Responstid overskredet", `${klasseNavn(rt.respKlasse)} (Appendix A, ${rt.vindue === "nat" ? "01-05" : "05-01"}): registreret ${dkStamp(rt.reg)}, frist ${dkStamp(rt.respFrist)}, arbejdet startet ${dkStamp(c.start)}. ${fmtMin(rt.respSent)} for sent${rt.aftale ? ", medmindre andet er aftalt" : ""}.`);
  if (rt && rt.udbSent > 0) add(rt.aftale ? "info" : "advarsel", "Udbedringsfrist overskredet", `${klasseNavn(rt.udbKlasse)}: frist ${dkStamp(rt.udbFrist)}, afsluttet ${dkStamp(c.slut)}. ${fmtMin(rt.udbSent)} for sent${rt.aftale ? ", medmindre andet er aftalt" : ""}.`);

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
        add("fejl", "Komponent under garanti", `${navn} har garanti til ${dk(k.garantiTil)}, og årsagen er "${u.aarsag}". Udskiftningen bør være en garantisag uden beregning.`, false, c.linjer.filter(l => POST_KTYPE[l.post] === k.type).map(l => l.post));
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

  if (!out.some(r => r.level === "fejl" || r.level === "advarsel")) out.unshift({ level: "ok", title: "Ingen afvigelser fundet", text: "Priser, sagsnummer, eftersyn og tidspunkt er i orden." });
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
  need("f-dato", "Skriv datoen, fejlen blev registreret (dd.mm.åååå)", d.dato);
  need("f-tid", "Skriv klokkeslættet, fejlen blev registreret (tt:mm)", isTime(d.tid));
  need("f-type", "Vælg sagstype", d.type);
  need("f-anm-type", "Vælg hvem der anmeldte fejlen", a.type);
  need("f-anm-navn", "Skriv anmelderens navn og evt. afdeling", String(a.navn || "").trim());
  if (d.type === "Skade" || a.type === "Politi") need("f-anm-ref", `Skriv anmelderens reference, fx politiets journalnummer (krævet ved ${d.type === "Skade" ? "skadesager" : "politianmeldelser"})`, String(a.ref || "").trim());
  if (a.type === "OCC") need("f-siemens", "Svar på, om fejlen er meldt til Siemens Customer Support", a.siemens);
  if (d.type && d.type !== "Eftersyn") { need("f-omr", "Vælg fejlområde fra Appendix A", d.fejl?.omraade); if (d.fejl?.omraade) need("f-sit", "Vælg fejlsituation", d.fejl?.situation); }
  need("f-anmeldelse", "Beskriv, hvad der blev anmeldt", String(d.anmeldelse || "").trim());
  // a report made in AAMS is its own documentation
  if (d.type && !NO_ANM_DOC.includes(d.type) && !d.anm) need("f-anmfiler", "Vedhæft dokumentation for anmeldelsen, fx mailen, sms'en eller et skærmbillede", (d.anmFiler || []).length);
  need("f-arbejde", "Beskriv det udførte arbejde", String(d.arbejde || "").trim());
  need("f-tekniker", "Skriv teknikerens navn", String(d.tekniker || "").trim());
  need("f-start", "Skriv dato og klokkeslæt for, hvornår arbejdet startede", isStamp(d.start));
  need("f-slut", "Skriv dato og klokkeslæt for, hvornår arbejdet blev afsluttet", isStamp(d.slut));
  const used = d.linjer.filter(l => l.post);
  if (d.type !== "Garanti" && !used.length) need("ln-0-post", "Vælg mindst én post fra tilbudslisten", false);
  used.forEach(l => {
    const i = d.linjer.indexOf(l), k = dokKrav(l.post), dok = l.dok || {}, p = `Post ${l.post}`;
    if (!(l.antal > 0)) need(`ln-${i}-antal`, `${p}: skriv et antal større end 0`, false);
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

const MYNDIGHEDER = [...new Set(ANLAEG.map(a => myndighed(a.kode)))].sort((a, b) => (a === "Vejdirektoratet") - (b === "Vejdirektoratet") || a.localeCompare(b, "da"));
function publicCase(c) {
  if (c.pub) return c;
  const linjer = c.linjer.filter(l => !l.afvist).map(l => ({ post: l.post, antal: l.gAntal ?? l.antal, pris: l.pris, afvist: false, gAntal: null, komm: "", dok: l.dok || {}, filer: l.filer || {} }));
  const afgjort = c.log.filter(e => e.fra === BYG && /odkendt/.test(e.handling)).pop()?.tid || "";
  return { pub: true, id: c.id, sagsnr: c.sagsnr, anlaeg: c.anlaeg, dato: c.dato, tid: c.tid, type: c.type, tekniker: c.tekniker,
    anmelder: { type: c.anmelder.type, navn: c.anmelder.navn, ref: c.anmelder.ref }, anmeldelse: c.anmeldelse, arbejde: c.arbejde,
    anmFiler: (c.anmFiler || []).slice(), filer: c.filer.slice(), linjer, status: "godkendt", betaler: c.betaler, afgjort, log: [] };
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
    anmelder: { type: String(a.type || ""), navn: String(a.navn || ""), ref: String(a.ref || ""), siemens: String(a.siemens || ""), siemensRef: String(a.siemensRef || "") },
    fejl: d.fejl?.situation ? { omraade: String(d.fejl.omraade), situation: String(d.fejl.situation) } : null,
    start: isStamp(d.start) ? d.start : "", slut: isStamp(d.slut) ? d.slut : "",
    anmeldelse: String(d.anmeldelse || ""), arbejde: String(d.arbejde || ""), tekniker: String(d.tekniker || ""),
    // prices always come from the contract, never from the request
    linjer: (d.linjer || []).filter(l => POST[l.post]).map(l => ({ post: l.post, antal: Number(l.antal) || 0, pris: POST[l.post].pris, afvist: false, gAntal: null, komm: "", ...lineDok(l) })),
    // the estimate is only used on damage cases
    estimat: d.type !== "Skade" ? [] : (d.estimat || []).filter(l => POST[l.post]?.perSag).map(l => ({ post: l.post, antal: Number(l.antal) || 0, pris: POST[l.post].pris })),
    anmFiler: fileList(d.anmFiler), filer: fileList(d.filer),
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
  if (d.fejl?.situation && !FEJLKATALOG.some(f => f.omraade === d.fejl.omraade && f.situation === d.fejl.situation)) return "Ukendt fejlsituation.";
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
  d = { ...withReport(d, rep), sagsnr: nextSagsnr(all) };
  const err = mode === "save" ? saveProblem(d, all, null) : draftProblem({ ...d, svar: "" }, all, null);
  if (err) return { error: err };
  const c = { ...caseFields(d), id, seq: nextSeq(all), status: mode === "save" ? "igang" : "afventer", betaler: "", overfoert: null,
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
// Road authorities and the Employer report faults in AAMS. The registration time is the system's own,
// so response times start from a time ITS cannot change.
const HL = "Hovedstadens Letbane";
function reportProblem(d, who) {
  if (!ANL[d.anlaeg]) return "Vælg krydset.";
  if (who.role === "myn" && myndighed(d.anlaeg) !== who.myndighed) return "Du kan kun melde fejl på kryds under din egen myndighed.";
  if (!FEJLKATALOG.some(f => f.omraade === d.fejl?.omraade && f.situation === d.fejl?.situation)) return "Vælg fejlområde og fejlsituation.";
  if (!isStamp(d.observeret)) return "Angiv hvornår fejlen blev observeret.";
  if (d.observeret.slice(0, 10) > today()) return "Tidspunktet for observationen ligger i fremtiden.";
  if (!str(d.beskrivelse, 4000)) return "Beskriv fejlen.";
  if (!str(d.kontakt?.navn)) return "Skriv dit navn.";
  return null;
}
function createReport(all, d, who, id) {
  const err = reportProblem(d, who);
  if (err) return { error: err };
  const tid = nowStamp(), yy = tid.slice(2, 4);
  const n = Math.max(0, ...all.map(r => (r.nr.match(new RegExp(`^AN-${yy}-(\\d+)$`)) || [])[1] || 0).map(Number)) + 1;
  const r = { id, nr: `AN-${tid.slice(2, 4)}-${String(n).padStart(4, "0")}`, tid, anlaeg: d.anlaeg, lokalitet: str(d.lokalitet),
    fejl: { omraade: d.fejl.omraade, situation: d.fejl.situation }, observeret: d.observeret, beskrivelse: str(d.beskrivelse, 4000),
    kontakt: { navn: str(d.kontakt.navn), tlf: str(d.kontakt.tlf, 30) },
    anmelder: who.role === "myn" ? { type: "Vejmyndighed", org: who.myndighed } : { type: "Bygherre", org: HL },
    filer: fileList(d.filer), aabnet: null, sag: null, sagsnr: null };
  return { report: r };
}
// ITS opening a report the first time is recorded; it counts as received
function openReport(r, navn) { if (!r.aabnet) r.aabnet = { tid: nowStamp(), af: String(navn || LEV) }; return { report: r }; }
// Road authorities see only what they reported themselves, not how ITS handles it
const publicReport = r => ({ pub: true, id: r.id, nr: r.nr, tid: r.tid, anlaeg: r.anlaeg, lokalitet: r.lokalitet, fejl: r.fejl, observeret: r.observeret,
  beskrivelse: r.beskrivelse, kontakt: r.kontakt, anmelder: r.anmelder, filer: r.filer });
// p: { action: approve | retur | reject | undo, lines: [{ acc, qty, why }], betaler, msg, files }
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
    c.linjer.forEach(l => { l.afvist = true; l.gAntal = null; l.komm = ""; }); c.betaler = "";
    c.status = "afvist"; log("Afvist", msg); return { case: c };
  }
  if (p.action !== "approve") return { error: "Ukendt handling." };
  const lines = p.lines || [];
  if (lines.length !== c.linjer.length) return { error: "Posterne passer ikke med sagen. Genindlæs siden." };
  if (!BETALERE.includes(p.betaler)) return { error: "Vælg hvem der skal betale." };
  const st = c.linjer.map((l, i) => {
    const qty = Number(lines[i].qty), acc = !!lines[i].acc;
    if (!(qty >= 0 && qty <= l.antal)) return { bad: true };
    return { rej: !acc || qty === 0, adj: acc && qty !== 0 && qty !== l.antal, qty, why: String(lines[i].why || "").trim() };
  });
  if (st.some(x => x.bad)) return { error: "Et godkendt antal er større end det fakturerede." };
  if (st.every(x => x.rej)) return { error: "Alle poster er afvist. Brug \"Afvis hele sagen\" i stedet." };
  const missingWhy = c.linjer.filter((l, i) => (st[i].rej || st[i].adj) && !st[i].why).map(l => l.post);
  if (missingWhy.length) return { error: `Skriv en kommentar på post ${missingWhy.join(" og ")}, så leverandøren ved, hvorfor posten er afvist eller justeret.` };
  const all = st.every(x => !x.rej && !x.adj);
  c.linjer.forEach((l, i) => { l.afvist = st[i].rej; l.gAntal = st[i].adj ? st[i].qty : null; l.komm = st[i].why; });
  c.betaler = p.betaler;
  c.status = all ? "godkendt" : "delvis";
  log(all ? "Godkendt" : "Delvist godkendt", msg || (all ? "" : `Godkendt ${kr(approved(c))} af ${kr(total(c))}. Se kommentarerne på de afviste og justerede poster.`));
  return { case: c };
}
// Spreadsheet transfer: remember what was copied, or clear a correction
function markSheet(c) { c.overfoert = isApproved(c) ? { beloeb: approved(c), betaler: c.betaler } : null; return { case: c }; }

const api = {
  ANLAEG, ANL, KOMMUNER, myndighed, POSTER, POST, RULES, TYPER, tyClass, NO_ANM_DOC, ANMELDERE, SIEMENS, BETALERE, DEFAULT_BETALER, STATUS, DONE, LEV, BYG, SEED,
  today, nowStamp, dk, kr, dayNo, weekday, WEEKDAYS, lineSum, total, lineApproved, isApproved, approved, isNormalHours, sheetPending, fileRef, fileList, initCase,
  FEJLKATALOG, RESPONSTABEL, OMRAADER, fejlOpslag, klasseNavn, frist, responsTid, fmtMin, isStamp, isTime, dkStamp, arbejdsdag, vinduet,
  KATEGORIER, EFTERSYN_POSTER, TEGNINGER, kildeFor, KOMPONENTTYPER, KTYPE, POST_KTYPE, AARSAGER, GARANTI_AARSAGER, grundbestand, idriftsat, register, aktive, underGaranti, addMonths, monthsBetween, fmtAge,
  runChecks, worst, missingFields, MYNDIGHEDER, publicCase, caseFields, draftProblem, submitCase, resubmitCase, decideCase, markSheet,
  POSTTEKST, EJER, FILTYPER, DOKKRAV, dokKrav, mastAntal, MALING_KOMMUNER, INDEHOLDT, ENHEDER, FARVE, udskiftet, masterFor, allFiles, lineDok,
  createCase, updateCase, saveProblem, nextSagsnr, withReport, HL, reportProblem, createReport, openReport, publicReport, SEED_REPORTS,
};
if (typeof module !== "undefined" && module.exports) module.exports = api;
else Object.assign(globalThis, api);
})();
