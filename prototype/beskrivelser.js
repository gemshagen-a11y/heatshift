/* Descriptions of the cost items, from "RTSS - Supplementary Description of Cost Items in Schedule of Prices"
   (L3-RU-KOM=GEN-RU-DES-REP-222006, version 2.0, 2019-12-19). English is condensed from the document,
   Danish is a translation. The document has no descriptions for VO-0001 (x.7.1). Shared by browser and server. */
(function () {
"use strict";
const T = {};
const d = (nrs, da, en) => [].concat(nrs).forEach(n => { T[n] = { da, en }; });

// Repeated texts
const HOVED = ["Enhedsprisen omfatter alle ydelser ved levering af signalhovedet inkl. skærm, kabler, montagebeslag og kabel mellem signalhoved og klemrække.",
  "The unit price shall include all services related to the delivery of signal heads, including hood, cables and mounting bracket and cable between signal heads and terminal blocks."];
const KLEM = ["Klemrækker leveres med nødvendigt montage-, afskærmnings- og tætningsudstyr, så installationen overholder alle standarder.",
  "Terminal blocks shall be supplied with necessary mounting, shielding and sealing equipment, so that the installation meets all standards."];
const FUND = ["Leveres komplet med tilhørende fundament efter standerens specifikationer.",
  "Supply shall be complete with the provision of a pertinent foundation in accordance with the specifications of the pole."];
const UDSTYR = ["Prisen er den samme som for den tilsvarende post under hovedpost 2 og 3 (levering til brugsstedet).",
  "Equal to the unit price for the equivalent item under Cost Headings 2 and 3 (delivery to the place of use)."];
const MONT = ["Montageposterne omfatter montage og installation af nyt eller brugt udstyr inkl. al nødvendig opgravning og retablering, og alt materiel der skal bruges til arbejdet, fx lastbil, lift, afspærring og trafikregulering.",
  "Mounting and installation of new/used equipment incl. all necessary excavation and reinstatement. Each item includes all equipment costs necessary for the work, e.g. truck, lift vehicle, barrier, traffic control."];
const MAST_MONT = ["Omfatter montage og installation af standeren inkl. nummerering og installation af signalkabel til klemrækken samt øvrige kabler i standeren.",
  "Includes mounting and installation of the pole incl. numbering and installation of signal cable to the terminal block as well as any other cables in poles."];
const MAST_MONT_F = ["Omfatter montage og installation af standeren inkl. montage på fundament, nummerering og installation af signalkabel til klemrækken samt øvrige kabler i standeren.",
  "Includes mounting and installation of the pole incl. mounting on foundation, numbering and installation of signal cable to the terminal block as well as any other cables in poles."];
const RETAB = ["Befæstede og ubefæstede arealer skal retableres til samme stand som før arbejdet eller bedre.",
  "Paved and unpaved areas shall be reinstated to the same condition or better than before the works began."];
const TIME = ["Timeprisen omfatter alle tillæg, herunder administration, arbejdsledelse mv.",
  "The hourly rate shall be inclusive of all supplements, including supplements to administration, work management etc."];
const MANDSKAB = ["Mandskabsposterne gælder kun timer, der ikke er dækket af levering, montage og installation af udstyr (hovedpost 2-3).",
  "Labour items only cover hours not covered by delivery, mounting and installation of equipment (Cost Heading 2-3)."];
const KUN_DAG = ["Arbejde uden for normal dagtid forventes ikke, medmindre andet er aftalt med bygherren.",
  "Work outside the normal daytime is not expected unless otherwise agreed with the Employer."];
const DETEKTOR = (da, en) => [`Omfatter levering af ${da} inkl. montagebeslag og levering, montage og installation af nødvendigt kabel eller udstyr til tilslutning til styreapparatet, eventuel opgravning samt første programmering og kalibrering af detektorfelter. Se de tekniske krav.`,
  `Includes delivery of ${en} incl. mounting bracket and delivery, mounting and installation of necessary cable or equipment to connect it with the traffic signal controller, excavations if any, and initial programming and calibration of detector fields. See the Technical Requirements.`];
const j = (...parts) => [parts.map(p => p[0]).join(" "), parts.map(p => p[1]).join(" ")];
const dd = (nrs, pair) => d(nrs, pair[0], pair[1]);

// 4 Operation & Maintenance
d("x.4.1.1", "Månedlige aktiviteter til administration af drift og vedligehold inkl. vagtordning: planlægning, administration, dokumentation af arbejder, tilladelser og dokumentation af skader på anlægget. Overvågning af krydsene i CMMS (fejl, trafikstyring, trafikafvikling og notifikationer) er indeholdt.",
  "Monthly activities to administrate the O&M service incl. the on-call service: planning, administration, documentation of works, permits and documentation of damages inflicted on the system. Supervision of junctions in CMMS (errors/faults, traffic actuation, traffic flow and notifications) is included.");
d("x.4.1.2", "Månedlig drift og vedligehold af CMMS. CMMS skal altid være opdateret og fuldt funktionsdygtigt, bortset fra servicevinduer til opdatering.",
  "Monthly activities to operate and maintain the CMMS. The CMMS shall at all times be up to date and fully functional, except for service windows for updating the system.");
d("x.4.1.3", "Fast beløb til leverandøren, når der skal mobiliseres til vedligeholdelsesarbejde, der er planlagt uden for letbanens normale driftstid. Betales pr. udrykningshold pr. hændelse ud over mandskab, materiel og materialer.",
  "A fixed sum payable when mobilisation for maintenance works scheduled outside the light rail system's normal operating hours is required. Paid per response team per event in addition to the cost of labour, plant and materials.");
d("x.4.1.4", "Alle omkostninger ved en gentagelse af det første CMMS-kursus for nye eller eksisterende medarbejdere hos bygherren.",
  "All costs for repetition of the initial CMMS training session for the Employer's new or existing personnel.");

// 5.1 Labour
d("x.5.1.1", ...j(["Alle ydelser fra en pladsleder til timepris. Timeprisen omfatter alle tillæg, herunder administration, arbejdsledelse, transport mv.", "All services of a site manager at hourly rate. The hourly rate shall be inclusive of all supplements, including administration, work management, transport etc."], MANDSKAB));
d(["x.5.1.2", "x.5.1.3", "x.5.1.4"], ...j(["Alle ydelser fra en elektrotekniker inkl. servicebil til timepris.", "All services of an electrical technician incl. service vehicle at hourly rate."], TIME, MANDSKAB));
d(["x.5.1.5", "x.5.1.6", "x.5.1.7"], ...j(["Alle ydelser fra en specialarbejder inkl. servicebil til timepris.", "All services of a special worker incl. service vehicle at hourly rate."], TIME, MANDSKAB));
d("x.5.1.8", ...j(["Alle ydelser fra en programmør til timepris, fx ændring af signalprogrammer eller anden programmering.", "All services of a programmer at hourly rate, e.g. modification of signal programs or other programming tasks."], TIME, KUN_DAG));
d("x.5.1.9", ...j(["Alle ydelser fra en trafikingeniør til timepris.", "All services of a traffic engineer at hourly rate."], TIME, KUN_DAG));
d("x.5.1.10", ...j(["Alle ydelser fra en teknisk designer til timepris.", "All services of a technical designer at hourly rate."], KUN_DAG));

// 5.2 Working equipment & labour
d("x.5.2.1", "Alle omkostninger ved lastbil med tip, grab og fører til timepris.", "All costs of services related to the provision of a truck with tip, grab and driver at hourly rate.");
d("x.5.2.2", "Alle omkostninger ved liftbil inkl. fører til timepris.", "All costs of services related to the provision of a lift vehicle incl. driver at hourly rate.");
d("x.5.2.3", "Alle omkostninger ved skiltevogn til timepris.", "All costs of services related to the provision of a warning trailer/car (skiltevogn) at hourly rate.");

// 5.3 Equipment (5.3.1-5.3.26 mirror Cost Headings 2 and 3)
const RTSC = (t) => j([`Levering af styreapparat type "${t}" inkl. styreskab og fundament. Omfatter alle licenser, betalinger og biblioteker, der er nødvendige for bygherrens fulde adgang til at programmere styreapparatet og uploade program via CMMS. Direkte upload udføres altid af leverandøren.`,
  `Delivery of RTSC type "${t}" incl. RTSC cabinet and foundation/substructure. Includes any and all license fees, other payments and libraries necessary for the Employer's full access to programming the RTSC and uploading programs via CMMS. Direct upload shall always be performed by the Contractor.`], UDSTYR);
d("x.5.3.1", ...RTSC("A")); d("x.5.3.2", ...RTSC("B")); d("x.5.3.3", ...RTSC("C"));
d("x.5.3.4", ...j(["Alle omkostninger, ydelser og værktøjer til at implementere/uploade et LISA+-program i styreapparatet inkl. konfiguration af ind- og udgange (detektorer, TEU-boks, trykknapper mv.), så styreapparatet fungerer fuldt ud.", "All cost, services and tools to implement/upload a LISA+ program to the RTSC incl. configuration of input/output (detectors, TEU-box, pushbuttons etc.) to obtain a complete functioning RTSC."], UDSTYR));
d("x.5.3.5", ...j(["Alle omkostninger ved opsætning af et kryds i CMMS ud fra signalprojekt og program, inkl. grafisk visning af krydset (geometri, signaler, detektorfelter mv.).", "All costs associated with setting up a junction in CMMS based on the signal project/program, including the graphical representation of the junction (geometry, signals, detector fields etc.)."], UDSTYR));
d("x.5.3.6", ...j(["Levering af aluminiumsstander til trykknap inkl. montagebeslag, klemrække(r), hætter og propper.", "Delivery of the aluminium pushbutton signal pole including mounting brackets, terminal block(s), caps and plugs."], KLEM, UDSTYR));
d("x.5.3.7", ...j(["Levering af lav signalstander til 2 signalhoveder inkl. montagebeslag, klemrække(r), hætter og propper.", "Delivery of a low signal pole for 2-mounted signal heads including mounting brackets, terminal block(s), caps and plugs."], KLEM, UDSTYR));
d("x.5.3.8", ...j(["Levering af høj signalstander til 2 signalhoveder inkl. montagebeslag, klemrække(r), hætter og propper.", "Delivery of a high signal pole for 2-mounted signal heads including mounting brackets, terminal block(s), caps and plugs."], KLEM, UDSTYR));
d("x.5.3.9", ...j(["Levering af lav stander med udligger inkl. montagebeslag, klemrækker, hætter og propper.", "Delivery of low poles with cantilever, including mounting brackets, terminal blocks, caps and plugs."], KLEM, FUND, UDSTYR));
d("x.5.3.10", ...j(["Levering af høj stander med udligger inkl. montagebeslag, klemrække(r), hætter og propper.", "Delivery of ordinary high poles with cantilever, including mounting brackets, terminal block(s), caps and plugs."], KLEM, FUND, UDSTYR));
d("x.5.3.11", ...j(["Levering af 6 m stander til video/radar inkl. montagebeslag, klemrække(r), hætter og propper.", "Delivery of 6 m high poles for video/radar, including mounting brackets, terminal block(s), caps and plugs."], KLEM, FUND, UDSTYR));
d("x.5.3.12", ...j(["Levering af høj stander til video/radar (posten hedder 8 m, beskrivelsen siger 9 m) inkl. montagebeslag, klemrække(r), hætter og propper.", "Delivery of high poles for video/radar (the item says 8 m, the description says 9 m), including mounting brackets, terminal block(s), caps and plugs."], KLEM, FUND, UDSTYR));
dd(["x.5.3.13", "x.5.3.16", "x.5.3.17", "x.5.3.18"], j(HOVED, UDSTYR));
d("x.5.3.14", ...j(["Gælder fodgængersignaler med dobbelt rød mand.", "Applies to pedestrian signal heads with double red man."], HOVED, UDSTYR));
d("x.5.3.15", ...j(["Gælder fodgængersignaler, kollektiv trafik uden stopsignal og minus-grøn-signaler, med farvede eller hvide signalenheder.", "Applies to pedestrian, public transport without stop signal unit and minus green signal heads, with coloured or white signal unit lights."], HOVED, UDSTYR));
d("x.5.3.19", ...j(HOVED, ["Gælder også 3-lys pilecykelsignaler.", "Shall also apply for 3-light arrow bicycle signals."], UDSTYR));
d("x.5.3.20", ...j(["Levering af trykknap med hvidt kvitteringslys til fodgængere og/eller cyklister inkl. kabler, montagebeslag og kabel til signalhoveder og/eller klemrække.", "Delivery of pushbutton with white receipt signal for demand of pedestrians and/or bicycles, incl. cables and mounting bracket and cable between signal heads and/or terminal blocks."], UDSTYR));
d("x.5.3.21", ...j(["Levering af akustisk signal inkl. montagebeslag og kabel mellem det akustiske signal og klemrækker mv.", "Delivery of acoustic signal incl. mounting brackets and cable between the acoustic signal and terminal blocks etc."], UDSTYR));
d("x.5.3.22", ...j(["Levering af akustisk guidesignal med trykknap og hvidt kvitteringslys. Guidesignalet har en knap i bunden, der aktiverer eller forstærker det akustiske signal ved signalhovederne. Inkl. montagebeslag og kabel til klemrækker mv.", "Delivery of acoustic guide signal with pushbutton and white receipt signal. The guide signal has a pushbutton in the bottom to activate or increase the acoustic signal at the signal heads. Incl. mounting brackets and cable to terminal blocks etc."], UDSTYR));
d("x.5.3.23", ...j(["Levering af akustisk guidesignal uden fodgængertrykknap og hvidt kvitteringslys. Guidesignalet har en knap i bunden, der aktiverer eller forstærker det akustiske signal. Inkl. montagebeslag og kabel til klemrækker mv.", "Delivery of acoustic guide signal without pedestrian pushbutton and white receipt signal. The guide signal has a pushbutton in the bottom to activate or increase the acoustic signal. Incl. mounting brackets and cable to terminal blocks etc."], UDSTYR));
d("x.5.3.24", ...j(["Levering og installation af nøgleafbryder til aktivering for letbanen inkl. montagebeslag og kabler mellem boks og klemrækker, boks og signalhoved mv.", "Delivery and installation of LRT key operated activation-box incl. mounting brackets and cables between the box and terminal blocks, box and signal head etc."], UDSTYR));
d("x.5.3.25", ...j(["Levering af signalhoved inkl. skærm og kvitteringslys, kabler, montagebeslag og kabel mellem signalhoved og klemrække.", "Delivery of signal heads, including hood and confirmation light indicator, cables and mounting bracket and cable between signal heads and terminal blocks."], UDSTYR));
d("x.5.3.26", ...j(["Levering og installation af signalringkablet efter leverandørens planlægning af signalringen. Der skal være 2 m ekstra kabel på hver side af signalstanderne (kabelkvejling).", "Delivery and installation of the signal ring cable according to the Contractor's planning and design of the signal ring. All signal ring cables shall be installed with 2 metres additional cable length on each side of the signal poles (kabelkvejling)."], UDSTYR));
d("x.5.3.27", "Levering og installation af strømforsyning inkl. skab og tilladelser/blanketter til elselskabet.", "Delivery and installation of a power supply incl. cabinet and permits/forms to the power supply company.");
d("x.5.3.28", "Installation af kabelmuffe i kabelgrav, kabelbrønd mv.", "Installation of cable bracket (kabelmuffe) in cable trench or cable well etc.");
d(["x.5.3.29", "x.5.3.30", "x.5.3.31"], "Levering og installation i kabelgrav, trækning i kabelrør, tilslutning til klemrækker mv.", "Delivering and installation in cable trench, pulling the cable in cable ducts, connecting to terminal blocks, etc.");
d("x.5.3.32", "Etablering af datakabel mellem styreapparat og detektor, inkl. udlægning i kabelgrav, kabelrør/kabelblokke og indføring i standere (også eksisterende belysningsmaster) og alle nødvendige tilslutninger.", "Establishing data cable between the traffic signal controller and the detector, including laying in cable trenches, cable ducts/cable blocks and insertion in poles (also existing lighting poles) and all necessary connections.");
d("x.5.3.33", "Levering og montage af baggrundsskærm inkl. nødvendige montagebeslag.", "Delivery and installation of background screen incl. required mounting brackets.");
d("x.5.3.34", "Levering og installation af én signalenhed til udskiftning af en eksisterende signalenhed i et signalhoved.", "Delivery and installation of a single signal head unit for replacement of an existing signal unit in a signal head.");
d("x.5.3.35", "Levering og installation af et signalgruppekort i styreapparatet, enten som udskiftning eller supplement.", "Delivery and installation of a signal group card in the RTSC, either replacement or supplementary.");
d("x.5.3.36", "Levering og installation af et detektorkort i styreapparatet, enten som udskiftning eller supplement. (Dokumentet gentager her teksten for signalgruppekort.)", "Delivery and installation of a detector card in the RTSC, either replacement or supplementary. (The document repeats the signal group card text here.)");
d("x.5.3.37", "Alle ekstra omkostninger ved levering af en signalstander malet i en bestemt RAL-farve.", "All additional cost related to delivery of a painted signal pole in a specific RAL colour.");
d("x.5.3.38", "Alle ekstra omkostninger ved levering af et signalhoved malet i en bestemt RAL-farve, inkl. montagebeslag.", "All additional cost related to delivery of a painted signal head in a specific RAL colour. The painting shall include mounting brackets.");
d("x.5.3.39", "Alle ekstra omkostninger ved levering af et styreskab inkl. fundament malet i en bestemt RAL-farve.", "All additional cost related to delivery of a painted RTSC cabinet incl. foundation in a specific RAL colour.");
dd("x.5.3.40", DETEKTOR("radardetektor", "radar detector"));
dd(["x.5.3.41", "x.5.3.42"], DETEKTOR("termisk videodetektor", "thermal video detector"));
d("x.5.3.43", "Installation af kabel til radardetektor i opgravning og kabelrør.", "Installations of radar detector cable in excavations and ducts.");
d("x.5.3.44", "Installation af kabel til videodetektor i opgravning og kabelrør.", "Installations of video detector cable in excavations and ducts.");

// 5.4 Excavation and reinstatement
d("x.5.4.1", ...j(["Opgravning i ubefæstet areal til 70 cm dybde inkl. retablering.", "Excavations to a depth of 70 cm in unpaved areas incl. reinstatement of same areas."], RETAB));
d("x.5.4.2", ...j(["Opgravning i befæstet areal til 70 cm dybde inkl. retablering.", "Excavations to a depth of 70 cm in paved areas incl. reinstatement of same areas."], RETAB));
d("x.5.4.3", ...j(["Opgravning i ubefæstet areal til 30 cm dybde inkl. retablering.", "Excavations to a depth of 30 cm in unpaved areas incl. reinstatement of same areas."], RETAB));
d("x.5.4.4", ...j(["Opgravning i befæstet areal til 40 cm dybde inkl. retablering.", "Excavations to a depth of 40 cm in paved areas incl. reinstatement of same areas."], RETAB));
d("x.5.4.5", "Levering og installation af Ø110 mm kabelrør i udgravning inkl. sand/grus omkring røret uden større sten (over 20 mm).", "Delivery and installation of Ø110 mm cable ducts in excavations incl. filling of sand/gravel around the duct without larger stones (above 20 mm).");
d("x.5.4.6", "Opgravning til styret underboring (start- og slutstation) inkl. retablering.", "Excavation for horizontal directional drilling (start and end station) incl. reinstatement of areas.");
d("x.5.4.7", "Styret underboring pr. meter inkl. levering og installation af kabelrør (Ø110 mm).", "Horizontal directional drilling per metre incl. provision and installation of cable duct (Ø110 mm).");
d("x.5.4.8", "Levering og installation af kabelbrønd Ø600 mm med støbejernsdæksel. Brønden skal kunne bære køretøjer.", "Provisioning and installation of a cable well Ø600 mm with cast iron cap. The well shall be able to carry vehicles.");
d("x.5.4.9", "Levering og installation af detektorbrønd Ø160 mm med støbejernsdæksel til arealer med køretøjer eller cykler.", "Provisioning and installation of a cable well Ø160 mm with cast iron cap intended for areas with vehicles/bicycles.");
d("x.5.4.10", "Levering og installation af detektorbrønd Ø160 mm til arealer uden køretøjer (skal godkendes af bygherren).", "Provisioning and installation of a cable well Ø160 mm intended for areas without vehicles (to be accepted by Employer).");

// 5.5 Mounting and installation
d("x.5.5.1", ...j(["Montage og installation af styreapparat, styreskab og fundament inkl. ledningsføring, jording og beskyttelse mod dyr, insekter, fugt mv. samt kabler mellem styreapparat og strømforsyning.", "Mounting and installation of the RTSC, RTSC cabinet and foundation incl. wiring, earthing, protection against animals, insects, moisture etc., and any cables between the RTSC and power supply."], MONT));
d("x.5.5.2", ...j(["Installation af signalhoveder inkl. kabeltilslutning til klemrækken og mellem klemrækkens dele.", "Installation of signal heads including the cable connection to the terminal block and between the parts of the terminal block."], MONT));
d("x.5.5.3", ...j(["Montage, installation og justering af akustiske signaler inkl. kabeltilslutning til klemrækken og/eller akustisk guidesignal.", "Mounting, installation and adjustment of acoustic signals including the cable connection to the terminal block and/or to acoustic guide signal."], MONT));
d("x.5.5.4", ...j(["Montage, installation og justering af akustisk guidesignal inkl. kabeltilslutning til klemrækken og/eller akustisk signal.", "Mounting, installation and adjustment of acoustic guide signal including the cable connection to the terminal block and/or to acoustic signal."], MONT));
dd(["x.5.5.5", "x.5.5.6", "x.5.5.7"], j(MAST_MONT, MONT));
dd(["x.5.5.8", "x.5.5.9", "x.5.5.10", "x.5.5.11"], j(MAST_MONT_F, MONT));
d(["x.5.5.12", "x.5.5.13"], ...j(["Levering, fræsning og installation af detektorspoler, føring af spolekabel til kabelmuffe eller kabelbrønd ved vejkanten og retablering af overfladen, inkl. vandtæt kabelmuffe. Omfatter også opmåling og trafikregulering.", "Delivery, milling and installation of detector coils, forwarding of coil cable to cable bracket or cable wells at the road side, and re-establishing the affected surface, incl. a waterproof cable bracket. Includes all services for measuring and traffic regulation."], MONT));
d("x.5.5.14", ...j(["Montage af klemrække i en stander inkl. installation af kabler.", "Mounting of a terminal block in a pole including installation of cables."], MONT));
d("x.5.5.15", ...j(["Alt arbejde med at udskifte en signalenhed i et signalhoved.", "All works related to replacing a signal unit in a signal head."], MONT));
d("x.5.5.16", ...j(["Installation af detektorkabel (vaselinekabel til spoler) eller datakabel (Cat6) i opgravning og kabelrør.", "Installation of Vaseline detector cable (for inductive detector coils) or data cable (Cat6) in excavations and ducts."], MONT));

// 5.6 Demounting
d("x.5.6.1", "Nedtagning af standeren inkl. afmontering af signalkabel fra klemrækken og øvrige kabler i standeren, transport og bortskaffelse eller opbevaring i depot.", "Demounting of the pole incl. de-installation of signal cable from the terminal block and any other cables in poles, transportation and disposal or storage at depot.");
d("x.5.6.2", "Nedtagning af standeren inkl. afmontering fra fundament og af signalkabel fra klemrækken og øvrige kabler, transport og bortskaffelse eller opbevaring i depot.", "Demounting of the pole incl. demounting from the foundation and de-installation of signal cable from the terminal block and any other cables, transportation and disposal or storage at depot.");
d("x.5.6.3", "Nedtagning af signalhoveder, trykknapper, akustiske signaler, guidesignaler mv. inkl. transport og bortskaffelse eller opbevaring i depot.", "Demounting of signal heads, pushbuttons, acoustic signals, acoustic guide signals etc. incl. transportation and disposal or storage at depot.");
d("x.5.6.4", "Tildækning af signalhoveder med gul plastpose, der kan modstå normalt vejr og er sikkert fastgjort. Signalenhederne må ikke kunne ses gennem plasten.", "Blinding of signal heads with a yellow plastic bag that withstands normal weather and is securely attached. Signal units shall not be visible through the plastic.");

// 5.7 Programming and other works
const PROG = s => [`Endelig programmering af styreapparatet i LISA+ ver. 7 eller nyere inkl. trafikstyring i OML 1.3+ (integreret i LISA+) ud fra detailprojekt for ${s[0]} signalanlæg.`, `Final programming of control unit in LISA+ ver. 7 (or later) incl. traffic control in OML 1.3+ (integrated in LISA+) based on detailed project for ${s[1]} signal system.`];
dd("x.5.7.1", PROG(["lille", "small"])); dd("x.5.7.2", PROG(["mellemstort", "medium"])); dd("x.5.7.3", PROG(["stort", "large"]));
d("x.5.7.4", "Alle omkostninger ved et niveau 1 periodisk eftersyn. Pris pr. kryds pr. eftersyn, efter leverandørens skabelon for eftersyn.", "All costs related to a level one recurring inspection. Per junction and per inspection, based on the Contractor's template for inspection.");
d("x.5.7.5", "Alle omkostninger ved et niveau 2 periodisk eftersyn. Pris pr. kryds pr. eftersyn, efter leverandørens skabelon for eftersyn.", "All costs related to a level two recurring inspection. Per junction and per inspection, based on the Contractor's template for inspection.");
d("x.5.7.6", "Programmering og kalibrering af et ekstra video- eller radardetektionsfelt.", "Programming and calibration of an extra video or radar detection field.");
d("x.5.7.7", "Kalibrering af et eksisterende video- eller radardetektionsfelt.", "Calibration of an existing video or radar detection field.");

const POSTTEKST = { kilde: "L3-RU-KOM=GEN-RU-DES-REP-222006 v2.0", tekster: T };
if (typeof module !== "undefined" && module.exports) module.exports = POSTTEKST;
else globalThis.POSTTEKST = POSTTEKST;
})();
