# Signalservice-portal

Leverandørportal og kontrolværktøj til servicesager på trafiksignalanlæg. ITS Teknik indberetter servicerapport, proforma-faktura og dokumentation pr. besøg i stedet for på mail, og hver sag kontrolleres automatisk mod kontraktens tilbudsliste.

## Prototype

`prototype/index.html` (med `beskrivelser.js`, `core.js` og `app.js`) er en klikbar prototype. Åbn den i en browser, så gemmes data kun i browseren.

Den samme brugerflade kan også køre mod en rigtig server med database, filupload, login med SMS-kode, roller og revisionslog. Se [`server/README.md`](server/README.md).

Design: én header med hovedmenu, en enkel sidetitel med brødkrummer og knapper, og kort med indholdet. Sagerne vises som liste til venstre og sagen til højre (med afgørelsen øverst, når der er lidt plads). Alt andet åbner som en hel side med en vej tilbage øverst. Farverne er petrol som i Excel-rapporterne, og der er mørk tilstand, der følger computerens indstilling. På mobil bliver tabeller til kort med én række pr. kort.

Menu pr. rolle:
- *Bygherre:* Overblik · Sager · Fejlmeldinger · Tilsyn · Anlæg (Signalanlæg, Eftersynsplan, Komponenter) · Økonomi (Regneark, Fakturering) · Kontrakt (Tilbudsliste, Responstider).
- *ITS Teknik:* Fejlmeldinger · Sager (med knappen Ny sag).
- *Vejmyndighed:* Fejlmeldinger (med knappen Meld en fejl) · Sager · Fakturaer. I prototypen vælges myndigheden øverst i headeren.
- *Økonomi:* Arbejdsliste · Fakturaer · Stamdata.

Siden husker rolle og side ved genindlæsning. En sag, ITS er i gang med at skrive eller rette, gemmes i browseren, og browseren spørger, før man forlader en side med arbejde, der ikke er gemt.

- **Overblik (bygherre):** forside med nøgletal for de seneste 12 måneder: sager til kontrol, sager hos ITS, fejlmeldinger uden sag, andel af sager med overholdt responstid, godkendt og afvist beløb og mulige garantikrav. To grafer viser responstid og beløb pr. måned (med tabelvisning), og der er lister over kryds med flest sager og de seneste garantikrav. Nøgletallene er genveje til de relevante sager.
- **Fejlmeldinger:** Vejmyndigheder (kun egne kryds) og Hovedstadens Letbane melder fejl direkte i systemet: kryds, lokalitet, kategorisering efter Appendix A, hvornår fejlen blev observeret, beskrivelse og filer. Tidspunktet for fejlmeldingen sættes af systemet, så responstiden regnes fra et tidspunkt, ITS ikke kan ændre. ITS har en indbakke med alle fejlmeldinger. Når ITS åbner en fejlmelding, registreres tidspunktet. ITS opretter sagen fra fejlmeldingen, og kryds, tidspunkt, anmelder og beskrivelse overføres og låses. Der kan kun oprettes én sag pr. fejlmelding. Vejmyndigheden ser kun det, den selv har meldt, og hvor langt ITS er nået (Modtaget, Åbnet af ITS, Sag oprettet), men først indholdet af sagen, når den er godkendt. Hovedstadens Letbane er én organisation: fejl, HL melder som bygherre og som vejmyndighed, vises samlet. Kommer sagen fra en fejlmelding i portalen, er fejlmeldingen dokumentationen, og feltet til dokumentation for anmeldelsen vises ikke. Ved en sag, ITS opretter efter et opkald eller en mail, skal mailen, sms'en eller et skærmbillede vedhæftes.
- **Sagstyper:** Eftersyn er planlagt arbejde og har ingen anmelder, så afsnittet Anmeldelse vises ikke. En garantisag faktureres ikke og har ingen proforma-faktura. Eftersyn og garanti kan ikke vælges på en sag, der er oprettet fra en fejlmelding. Antal skal være positive tal på højst 10.000 og hele tal for poster i stk. Svarer ITS, at en OCC-fejl ikke er meldt til Siemens Customer Support, og fakturerer ITS en komponent, der stadig er under garanti, får bygherren en advarsel i kontrollen.
- **Sager i gang:** ITS kan gemme en sag undervejs (status "I gang hos ITS") og sende den til kontrol, når den er færdig. Bygherren kan følge sagen, men ikke afgøre den. Sagen låses, når den sendes til kontrol. ITS kan også lægge et estimat (anslåede arbejder og materiel) på sagen. Estimatet er til orientering og vises ved siden af det fakturerede.
- **Kontrol (bygherre):** sagsliste til venstre, grupperet efter status, med en rullemenu til visning (Åbne sager, Til kontrol, Retur til ITS, Godkendte, Afviste, Alle; menuen åbner på Til kontrol), og søgning, sagen i midten og automatisk kontrol og afgørelse til højre. Godkend hele sagen, afvis enkelte poster eller justér det godkendte antal (med kommentar pr. post), send retur med besked og filer, eller afvis. Efter en afgørelse vælges den næste sag i køen. En garantisag uden poster godkendes uden beløb.
- **Tilsyn (bygherre):** efterkontrol af ITS' arbejde, bygget ind fra den selvstændige tilsynsapp og lavet til mobilen. Fanen viser sager til kontrol uden tilsyn og alle tilsyn med filtre (med afvigelse, åbne afvigelser, venter på at blive sendt) og søgning. Et tilsyn laves fra en sag (kryds, sagsnummer, tider, fejltype og udskiftede komponenter hentes fra sagen) eller frit, fx på en ældre sag eller noget set på en tur. Kontrolpunkterne pr. fejltype markeres OK, Afvigelse eller Ikke kontrolleret, og resultatet bliver Godkendt, Afvigelse eller Ikke færdig. Fotos tages med telefonen og gøres mindre på enheden. Har fejltypen to fejlklasser, vælges klassen her, og den gælder så også for sagens responstid. Tilsyn er frivilligt: sagen kan godkendes uden. Ved afvigelse kan sagen sendes retur med afvigelserne og fotos udfyldt i beskeden, eller der kan oprettes en fejlmelding til ITS med ét tryk (ikke for fejltyper, der kun findes i tilsynet). Uden net gemmes tilsyn og fotos på telefonen og sendes automatisk, når der er forbindelse igen. Excel-rapporten er den samme som i tilsynsappen (oversigt, tilsynslog, afvigelser, fotos, kontrolpunkter og kryds). Tilsyn vises også på sagen, på krydsets side og som nøgletal på overblikket. ITS og vejmyndighederne ser ikke tilsynene, kun det, der sendes til ITS.
- **Responsfrist løber:** åbne fejlmeldinger tæller ned til responsfristen (fra systemets tidspunkt for fejlmeldingen, med sagens fejlklasse eller den strengeste), indtil ITS har startet arbejdet. Nedtællingen er blå, orange når der er under en fjerdedel af tiden (mindst 30 min) tilbage, og rød når fristen er overskredet. Den vises for bygherren på fejlmeldingerne og på overblikket og for ITS i indbakken.
- **Eftersynsplan (bygherre):** under Anlæg. Viser for hvert kryds seneste eftersyn, hvornår det næste senest skal laves (6 måneder efter det seneste, eller efter idriftsættelsen hvis der ikke har været et), om krydset er bagud eller forfalder inden 30 dage, og hvor mange af årets 2 eftersyn der er lavet. Bagud-tallet står også på overblikket og på krydsets side. I prototypen er kun få eftersyn registreret, så de fleste kryds står som bagud.
- **Fakturering til vejmyndighederne (ny rolle: Økonomi):** Alt, bygherren godkender, undtagen garantisager, faktureres månedsvis bagud til krydsets egen vejmyndighed. Måneden er godkendelsesdatoen. Den 1. i måneden danner portalen en kladde pr. myndighed med sidste måneds sager. Ældre sager, der ikke er kommet med, tages med. HL's økonomi kontrollerer kladden, sender e-fakturaen fra økonomisystemet og skriver nummeret og fakturadatoen i portalen. Først da kan myndigheden se fakturaen. Betaling netto 30 dage. Økonomi registrerer betalinger (også delbetalinger) og rykkere. Fakturaer over fristen står som "Forfalden X dage". Der sendes ingen mails automatisk. Myndigheden kan gøre indsigelse mod en sag på en faktura, én gang pr. sag og kun indtil fakturaens forfaldsdato. Økonomi eller bygherren svarer "fastholdt" eller "krediteres", og ved kreditering dannes en kreditnotakladde. Et fastholdt beløb forfalder tidligst 14 dage efter svaret: der kan først sendes rykker derefter, og "forfalden X dage" tælles fra den nye dato. Mens en kreditnota venter på at blive sendt, står beløbet som "Afventer kreditnota" og er hverken forfaldent eller kan rykkes for. Moms regnes i hele øre, og flere kreditnotaer på samme faktura giver tilsammen præcis fakturaens beløb. Skadesager faktureres også til vejmyndigheden, som selv opkræver skadevolderen eller forsikringen bagefter. Myndigheden har en liste over sine skadesager med anmelderens reference (fx politiets journalnummer) og adgang til sagens fotos og dokumentation. Fortryder bygherren en afgørelse på en sag, der er faktureret, dannes der straks en kreditnota. Står sagen kun på en kladde, tages den af kladden. En sendt kreditnota modregnes i det, der ikke er betalt på fakturaen. Den del, der ikke kan modregnes, er betalt af myndigheden og skal tilbagebetales: den står på økonomis arbejdsliste under "Skal tilbagebetales", indtil økonomi registrerer tilbagebetalingen, og myndigheden ser beløbet som til gode. En faktura, der er krediteret helt, står som Krediteret. Mens en indsigelse er åben, er den omstridte sag ikke forfalden og kan ikke rykkes for. Resten af fakturaen skal betales til tiden. Fortryder bygherren en afgørelse, besvares en åben indsigelse mod sagen automatisk med "krediteres". Bliver en sag krediteret efter en indsigelse, betaler HL stadig ITS: sagen bliver i regnearket og står som "Krediteret myndighed" på sagen.
  - *Økonomi* har en arbejdsliste med kun det, der skal gøres: kladder til afsendelse, forfaldne fakturaer, tilbagebetalinger, åbne indsigelser og myndigheder uden EAN, samt de sager, der kommer med på næste kladde. Fanen Fakturaer har nøgletal, en graf, en tabel pr. myndighed og fakturalisten med filtre og Excel. Stamdata pr. myndighed (EAN og CVR tjekkes med kontrolciffer). Mangler EAN, advares der, før en faktura markeres som sendt. Nummeret fra økonomisystemet kan kun bruges én gang, og datoen skal være en rigtig dato i eller efter fakturaens måned. Knapperne låses, mens en handling sendes, så et dobbeltklik ikke registrerer noget to gange.
  - *Vejmyndigheden* ser fakturanummeret fra e-fakturaen (ikke portalens interne nummer) og har fanen Fakturaer med betalt i år (med det, HL har tilbagebetalt, som eget tal), betalt sidste år, venter på betaling, forfaldent og næste forfald (i kr og øre), en graf over de seneste 12 måneder (betalt og ikke betalt) og fordeling pr. sagstype og pr. kryds for en valgfri periode. Fakturalisten kan hentes som Excel, og hver faktura kan udskrives eller gemmes som PDF (fakturagrundlag).
  - *Bygherren* har Økonomi › Fakturering med nøgletal, en tabel pr. myndighed, indsigelser, der venter på svar, og alle fakturaer. Sagens side viser, hvilken faktura sagen står på, og advarer om kreditnotaen, før en afgørelse fortrydes.
  - Moms (25 %) og betalingsfristen (30 dage) står ét sted i `core.js` (`FAKTURA`). Der er ikke noget felt for, hvem der betaler. Det følger af sagen: krydsets vejmyndighed. Garantisager faktureres ikke.
  - Eksempeldata: fakturaer for 2025 og 2026 med blandet status (betalt, én forfalden med rykker, sendte, én kladde og én indsigelse). Fakturanumre fra økonomisystemet hedder EKS-…, og EAN-numre starter med 000000, så de ikke kan forveksles med rigtige.
- **Hovedstadens Letbane (HL) som vejmyndighed:** HL kan logge ind som vejmyndighed med de samme rettigheder som kommunerne, men på alle 59 kryds: melde fejl, se egne fejlmeldinger (også dem, HL har meldt som bygherre) og se godkendte sager i renset form. HL får ingen fakturaer, fordi HL betaler som bygherre.
- **Regneark:** kun sagsnummer, godkendt beløb, vejmyndighed og jobtype. Kopiér nye rækker med ét klik. Systemet husker, hvad der er overført, og viser sager, der er ændret efter overførsel, så rækken kan rettes.
- **Leverandør:** samme sagsliste som bygherren med egne visninger (Kræver handling, Åbne sager, Til kontrol hos bygherren, Godkendte, Afviste, Alle) og søgning. Formular til ny servicesag, som ikke kan indsendes, før alle felter og dokumentation er på plads. Sager sendt retur rettes og genindsendes med svar og nye filer.
- **Vejmyndighed:** hver kommune og Vejdirektoratet ser kun færdigbehandlede (godkendte) sager på anlæg under deres myndighed. De får en renset kopi: sagens detaljer, dokumentation og kun de godkendte poster med godkendt antal og beløb. Historik, beskeder, afviste poster, faktureret beløb og den automatiske kontrol er ikke med. I en rigtig løsning skal den filtrering ske på serveren.
- **Anlæg:** hvert signalkryds har en side med installerede komponenter (position, serienummer, installationsdato, alder, garanti), alle udskiftninger, sager og fejlårsager, samt opmærksomhedspunkter: gentagne fejl på samme position, komponenter med kort levetid og udskiftninger under garanti, der er faktureret.
- **Komponenter:** oversigt over alle anlæg pr. komponenttype (levetid, garanti, antal installeret og udskiftet, gennemsnitlig alder ved udskiftning, hyppigste årsag), positioner med gentagne fejl og mulige garantikrav.
- **Tilbudsliste:** kontraktpriserne (eksempelpriser), beskrivelsen af hver post på dansk og engelsk fra "Supplementary Description of Cost Items" (L3-RU-KOM=GEN-RU-DES-REP-222006 v2.0), dokumentationskrav og kontrolreglerne. Beskrivelsen kan også åbnes (ⓘ) på hver linje i ITS' formular.

### Dokumentation pr. post

Hver post på fakturaen kræver sin egen dokumentation (AAMS-arbejdsbogen, fane 03), fx:
- specialarbejder (x.5.1.5-7): underentreprenørens faktura med timer
- lastbil (x.5.2.1): underentreprenørens faktura, køreseddel, kvittering for jord og fotos ved ankomst og afslutning; lift og skiltevogn: fotos ved ankomst og afslutning
- standere, signalhoveder, trykknapper, kort, LED-enheder og radar: fotos af defekt og ny (signalhoveder og radar også dokumentation af defekten, radar også af kalibreringen). Mast, signalhoved, farve og serienumre kommer fra den udskiftede komponent.
- akustik, nøgleafbryder, kabelmuffe, data- og detektorkabler: mast nr. og fotos; signalkabler: mast nr. fra og til, fotos og markering på as-built kabeltegningen
- termiske videodetektorer: mast nr., retning, serienumre på defekt og ny, fotos og dokumentation

Sagens generelle dokumentation kræves kun, når ingen af posterne har egne krav.

**Maling** (x.5.3.37-39) kan kun faktureres på kryds i Lyngby og Rødovre og højst for det antal standere, signalhoveder og styreapparater, der er på sagen.

**Poster, der indeholder hinanden** (advarsel): materiel (x.5.2) sammen med montage (x.5.5), kalibrering eller opgravning sammen med radar/video (x.5.3.40-42), x.5.3.34 sammen med x.5.5.15, og kabelinstallation to gange. Timer sammen med montageposter giver en info.

### Komponentregister (første del af AAMS)

ITS angiver på hver sag, hvilke komponenter der er udskiftet (position, årsag, nyt serienummer, ny eller brugt med restlevetid). Hver komponentpost på fakturaen (fx x.5.3.16 signalhoved, x.5.3.40 radar, x.7.1.3 udgangskort) kræver en udskiftet komponent af samme type. Registret regnes ud fra grundbestanden plus alle udskiftninger i sagerne (afviste sager tæller ikke med), så det altid passer med sagerne, også når en afgørelse fortrydes.

Nye kontroller: komponent under garanti (hvis årsagen er en, garantien dækker), kort levetid, gentagen fejl (3. udskiftning på samme position inden for 12 måneder), nyinstalleret komponent udskiftet igen, og komponent der allerede er udskiftet.

**Tilbudslisten** er udbuddets poster (x.4, x.5 og VO-0001 x.7.1) med **midlertidige eksempelpriser**. Månedlige poster (x.4.1.1, x.4.1.2, x.4.1.4) kan ikke faktureres på servicesager.

**Komponenttyperne** følger tilbudslisten (styreskab og kort, standere, signalhoveder, signalenheder, trykknapper, radarer). Levetiderne er minimumslevetiderne i Tabel 4-A. **Garantien** er minimumslevetiden for dele i Tabel 4-A og ellers 2 år. Det betyder, at næsten alle udskiftninger pga. defekt bliver markeret som "under garanti".

**Signalenheder (LED)** registreres pr. farve (rød, gul, grøn) i hvert signalhoved. Skiftes hele signalhovedet, følger nye enheder med. Serienummer kræves kun for styreapparat, kort, strømforsyning og radar.

**Vejmyndighed** følger arbejdsbogens ejerliste: L13 og L14 ejes af DTU.

**Grundbestanden** pr. kryds ligger i `TEGNINGER` og `grundbestand()` i `prototype/core.js`:
- **I0/I1 og I2** er aflæst fra signalplaceringstegningerne L3-ITS-I1-SP-001 rev. B og L3-ITS-I2-SP-001 rev. B: standertype pr. mast, signalhoveder pr. signalgruppe, trykknapper, fodgængersignaler og radarer. Letbanens udstyr (LRT-signaler, LET-radarer, Heimdall) er udeladt, da tegningerne angiver, at det ikke er en del af RTSS-kontrakten. Aflæsningen skal verificeres.
- **Øvrige kryds** har eksempeldata efter samme mønster, indtil deres tegninger er aflæst.
- Styreskabets indhold (CPU, strømforsyning, I/O-kort, 2 udgangskort, detektorkort) og installationsdatoerne er antagelser for alle kryds.

### Responstider (Appendix A) og levetider (Tabel 4-A)

Der er ét dansk fejlkatalog (`FEJLKATALOG` i `core.js`), fælles for sager, fejlmeldinger og tilsyn. Hver fejltype har et nummer (fx L-01), anlægsdel, fejlklasse(r) og kontrolpunkter til tilsynet, og den engelske tekst fra Appendix A vises som hjælp. Fire fejltyper findes kun i tilsynet (fx P-01) og kan ikke vælges på sager og fejlmeldinger.

ITS vælger på hver sag anlægsdel og fejltype (ikke påkrævet ved eftersyn) og angiver hvornår fejlen blev registreret, hvornår arbejdet startede og hvornår det blev afsluttet. Systemet finder fejlklassen og responsfristen: 1 time, 2 timer, 1 arbejdsdag, 5-20 arbejdsdage eller efter aftale. Fristen gælder for, hvornår arbejdet skal være påbegyndt på stedet. Har fejltypen to klasser, gælder den strengeste, indtil bygherren vælger en anden ved tilsyn. Om arbejdet blev afsluttet inden for responstiden, vises kun som oplysning (det kræves kun ved fejl til fare eller med påvirkning af letbaneprioriteringen). Arbejdsdage tæller ikke weekender og danske helligdage. Fejl registreret 01:00-05:00 bruger nattabellen, ellers dagtabellen. De to tabeller i det modtagne Appendix A er ens.

Kontrollen markerer overskredet responstid (som info, hvis fristen kan aftales), tidspunkter der ikke hænger sammen, og komponenter udskiftet pga. slid før den krævede minimumslevetid i Tabel 4-A.

Sagstyper: Drift (gul), Skade (rød), Eftersyn (blå), Garanti (grøn). Sager, teknikere og priser er opdigtede. Data gemmes kun i browserens localStorage (tilsynsfotos i IndexedDB).

### Sagsforløb

(Fejlmelding →) I gang hos ITS → Til kontrol → Godkendt / Delvist godkendt / Afvist, eller Retur til ITS (sendt retur) → genindsendt → Til kontrol. ITS kan også sende en sag direkte til kontrol uden at gemme den først.

Godkendelse og afvisning skal bekræftes en ekstra gang. En afgørelse kan altid fortrydes: sagen åbner igen med de tidligere valg på posterne, så de kan rettes. Bygherren kan fortryde "send retur" og hente sagen tilbage til kontrol.

Leverandøren kan ikke trække en indsendt sag tilbage eller ændre i den. Sagen er låst for ITS, indtil bygherren sender den retur med kommentarer, og den låses igen, når ITS genindsender den.

### Hjælp til at udfylde

- Et påkrævet felt, der forlades tomt eller udfyldt forkert, bliver rødt med en kort forklaring lige under feltet. Ved "Send til kontrol" markeres alle resterende felter, og siden hopper til det første.
- Hvert afsnit viser enten "✓ Udfyldt" eller "N mangler".
- Listen "Klar til at sende?" viser det, der mangler, grupperet efter afsnit i formularens rækkefølge. Et klik på et punkt fører til feltet.
- Send-knappen viser, hvor mange ting der mangler. På telefonen viser en bjælke nederst antallet og har en knap til det næste felt.

### Spærrer for indsendelse

- Manglende felter: anlæg, dato, tidspunkt, sagstype, anmelder (type og navn), beskrivelser, tekniker, mindst én post og dokumentationen pr. post.
- Dokumentation for anmeldelsen, undtagen ved skade, garanti og eftersyn, og når sagen er oprettet fra en fejlmelding.
- Maling uden for Lyngby og Rødovre, eller flere malede dele end på sagen.
- Ved anmeldelse fra OCC: svar på, om fejlen er anmeldt til Siemens Customer Support.
- Reference fra politi eller myndighed ved skadesager og politianmeldelser.
- Sagsnummer brugt før, dato i fremtiden, garantisag med beløb, flere end 2 eftersyn pr. anlæg pr. år.

### Advarsler til kontrollen

- Samme anlæg og samme poster inden for 7 dage (mulig dobbeltfakturering). Timer og materiel alene udløser ikke advarslen; det gør samme fejlsituation, sager med højst én dags mellemrum eller de samme udstyrsposter.
- Under 120 dage mellem eftersyn, eller timer oven i et eftersyn.
- Tillæg uden for arbejdstid, når arbejdet er startet og afsluttet på en arbejdsdag 07:00–15:30 (helligdage tæller ikke som arbejdsdage).
- Sager over 25.000 kr.

Fund, der handler om bestemte poster (fx garanti, maling eller poster der indeholder hinanden), vises også som mærker på posterne i fakturaen.

**Sagsnummeret** tildeles af systemet (ITS-år-løbenummer), når sagen gemmes første gang. ITS kan skrive deres egen reference i et valgfrit felt. Datoer skrives og vises som dd.mm.åååå og klokkeslæt som tt:mm (24 timer), uanset computerens sprogindstilling.

Alle tidsstempler er dansk tid, uanset hvilken tidszone serveren eller browseren kører i. En ny sag, som ITS er ved at skrive, gemmes som kladde i browseren, så den ikke går tabt ved genindlæsning (filer skal vælges igen).

Reglerne og grænserne står i `RULES`, `runChecks()` og `missingFields()` i `prototype/core.js`. Samme fil bruges af serveren, så reglerne kun findes ét sted.

## Næste skridt

Testserveren i `server/` viser, at løsningen virker med rigtige brugere og data. Til drift skal IT vælge mellem at bygge videre på den (HTTPS, Entra ID-login, backup, virusscanning) eller genopbygge den i Microsoft 365 (Power Apps/Power Pages og SharePoint/Dataverse). Se listen i `server/README.md`.
