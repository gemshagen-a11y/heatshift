# Signalservice – testserver

En rigtig server bag prototypen: database, filupload, login med adgangskode og SMS-kode, roller med adgangskontrol og en revisionslog, der ikke kan ændres. Den er lavet til **test på én maskine** og som udgangspunkt for IT. Den er ikke klar til drift på internettet uden de punkter, der står under "Før den kan bruges i drift".

Serveren bruger kun det, der er indbygget i Node.js 22 (http, SQLite og kryptografi). Der er ingen eksterne pakker at installere eller holde opdateret.

## Kom i gang

Kræver Node.js 22.5 eller nyere.

```bash
cd server
npm run seed      # eksempelsager + én testbruger pr. rolle (adgangskoderne vises én gang)
npm start         # http://127.0.0.1:3000
```

Login sker i to trin: brugernavn og adgangskode, derefter en kode med 6 cifre pr. SMS. I testtilstand (`SMS_MODE=console`) sendes der ingen SMS. Koden står i serverens log og i `data/sms-outbox.log`.

### Brugere

```bash
npm run admin -- add-user hanne --name "Hanne Jensen" --role kontrol --phone +4512345678
npm run admin -- add-user its-mads --name "Mads Krogh" --role lev --phone +4523456789
npm run admin -- add-user herlev --name "Herlev Kommune" --role myn --myndighed "Herlev Kommune" --phone +4534567890
npm run admin -- add-user hl-okonomi --name "HL Økonomi" --role okonomi --phone +4556789012
npm run admin -- add-user hl-drift --name "HL Drift" --role myn --myndighed "Hovedstadens Letbane (HL)" --phone +4545678901
npm run admin -- list-users
npm run admin -- set-password hanne
npm run admin -- disable-user its-mads
npm run admin -- audit --limit 50
```

Adgangskoden spørges der om uden at den vises. Den skal være mindst 12 tegn.

| Rolle | Hvem | Må |
|---|---|---|
| `kontrol` | Bygherre | Melde fejl, se alle fejlmeldinger og sager, lave tilsyn, godkende, afvise, sende retur, fortryde, regneark, følge faktureringen og svare på indsigelser, revisionslog |
| `lev` | ITS Teknik | Se og åbne fejlmeldinger, oprette sager (også fra en fejlmelding), gemme dem undervejs, sende til kontrol, rette og genindsende sager, der er sendt retur |
| `myn` | Kommune, Vejdirektoratet, DTU eller Hovedstadens Letbane (HL) | Melde fejl på egne anlæg, se egne fejlmeldinger, se godkendte sager på egne anlæg i renset form, se egne sendte fakturaer og nøgletal, gøre indsigelse mod en sag på en faktura (én gang pr. sag, indtil forfald). HL har alle 59 kryds som egne anlæg, ser alle fejlmeldinger, men får ingen fakturaer (HL betaler som bygherre) |
| `okonomi` | HL Økonomi | Fakturering til vejmyndighederne: kontrollere og sende kladder (med nummeret fra økonomisystemet), registrere betalinger og rykkere, svare på indsigelser, vedligeholde stamdata (EAN, CVR, reference, kontakt), revisionslog. Ser ingen sager eller fejlmeldinger |

### Indstillinger (miljøvariabler)

| Variabel | Standard | Betydning |
|---|---|---|
| `PORT` | `3000` | Port |
| `HOST` | `127.0.0.1` | Lytter kun på maskinen selv. Sæt `0.0.0.0` bag en reverse proxy |
| `DATA_DIR` | `server/data` | Database og filer |
| `SMS_MODE` | `console` | `console` skriver koden i loggen. Andet kræver en SMS-udbyder i `sms.js` |
| `TRUST_PROXY` | – | `1` når serveren står bag en proxy med HTTPS (bruger `X-Forwarded-*`). Klientens IP-adresse er den sidste adresse i `X-Forwarded-For`, altså den, proxyen selv har tilføjet. Står der flere proxyer i kæde, skal den yderste sætte headeren |
| `COOKIE_SECURE` | – | `1` tvinger `Secure` på login-cookien |

## Sådan er sikkerheden bygget

- **Adgangskoder** gemmes kun som scrypt-hash med salt. Konti låses ikke ved forkerte forsøg, for så kunne enhver, der kender et brugernavn, spærre en kollega ude. Gæt stoppes i stedet af bremsen herunder. Forkert adgangskode og ukendt bruger får samme svar, så man ikke kan se, om en bruger findes. Hvert forkert forsøg skrives i revisionsloggen.
- **Bremse på login**: højst 10 mislykkede forsøg pr. IP-adresse og brugernavn og 100 pr. IP-adresse pr. 15 minutter (svar 429). Kun mislykkede forsøg tæller, så kolleger bag samme IP-adresse ikke spærrer for hinanden. Når en bremse slår til, skrives det én gang i revisionsloggen ("Login bremset").
- **SMS-kode** med 6 cifre, gyldig i 5 minutter, højst 5 forsøg pr. kode. Forkerte koder tæller med i bremsen, så et nyt login ikke giver nye gæt. Login-cookien skiftes ud, når koden er godkendt. Cookien er `HttpOnly` og `SameSite=Strict` og udløber efter 8 timer.
- **Adgangskontrol på serveren.** Serveren afgør, hvad hver rolle får at se. Vejmyndigheder får kun en renset kopi af godkendte sager på egne anlæg, uden historik, beskeder, afviste poster eller fakturerede beløb. Filer udleveres kun, hvis brugeren må se sagen.
- **Reglerne køres igen på serveren.** Påkrævede felter, kontrolregler og godkendelsesregler kommer fra den samme `core.js` som i browseren, og serveren kører dem igen. Priser tages altid fra tilbudslisten, aldrig fra det, browseren sender.
- **Filer**: kun tilladte typer (pdf, jpg, png, heic, eml, msg, txt, docx, xlsx, csv), højst 10 MB, gemt uden for webmappen med tilfældigt navn og SHA-256. Styretegn og tegn, der vender skriveretningen (fx U+202E), fjernes fra filnavne. Filer, der ikke kobles til en sag inden for et døgn, slettes. Pr. bruger højst 3 uploads ad gangen og højst 30 filer eller 100 MB, der endnu ikke er knyttet til en sag, fejlmelding eller et tilsyn (ellers svar 429).
- **Revisionslog**: login, uploads, indsendelser, afgørelser, regneark og alle økonomihandlinger (kladde dannet og ændret, sendt, sendt uden EAN, betaling, rykker, indsigelse, svar, kreditnota, stamdata) logges med bruger, tid og IP. Tabellen har databaseregler, der forhindrer ændring, sletning og overskrivning (også med INSERT OR REPLACE). Siden viser de nyeste 500 hændelser, og "Vis ældre" henter de næste. Økonomi ser kun økonomihandlingerne og sine egne login i loggen, ikke hvad der sker på sagerne.
- **Vejmyndigheder** får en renset kopi af deres egne sendte fakturaer: beløb, datoer og svar på indsigelser, men ikke HL's interne historik, noter på rykkere eller navne på HL's medarbejdere.
- **Skrifttyper** leveres af serveren selv (`prototype/vendor/fonts`, IBM Plex, SIL Open Font License), så siden ikke henter noget fra Google eller andre.
- **Database optaget**: holder en anden proces (fx en backup eller `admin.js`) databasen i mere end 5 sekunder, svarer serveren 503 "Systemet er optaget".
- **Samtidige ændringer**: hver sag, faktura, hvert tilsyn og hver myndigheds stamdata har et versionsnummer. Rettelser, genindsendelser, afgørelser og alle fakturahandlinger skal sende versionsnummeret med. Mangler det, afvises ændringen (422, "Siden er forældet"). En afgørelse eller rettelse, der sendes fra en forældet side, afvises (409), og siden henter den nye version. Siden tjekker også selv for ændringer fra andre og tilbyder at opdatere.
- **Robusthed**: forkert udformede forespørgsler (ugyldig JSON, adresse eller `Origin`) afvises med en fejlbesked i stedet for at give serverfejl. For store forespørgsler får svaret 413, før forbindelsen lukkes.
- **Beskyttelse i browseren**: Content-Security-Policy, `X-Frame-Options`, `nosniff` og krav om en særlig header på alle ændringer (mod CSRF).

## Før den kan bruges i drift

1. **HTTPS** via reverse proxy (fx IIS, nginx eller Azure App Service) med `TRUST_PROXY=1`.
2. **Login**: Brug Microsoft Entra ID (gæster til ITS og myndigheder) med Conditional Access, eller tilslut en rigtig SMS-udbyder i `sms.js`. Entra er det anbefalede.
3. **Backup** af `DATA_DIR` (database og filer) og en plan for genskabelse.
4. **Virusscanning** af uploadede filer.
5. **Opbevaring og sletning** efter bogføringsloven og Metroselskabets arkivregler, og en GDPR-vurdering.
6. **Flere leverandører**: I dag ser leverandør-rollen alle sager. Med flere leverandører skal sager knyttes til en leverandør.
7. **Overvågning, logopsamling og sikkerhedstest** (penetrationstest), før systemet åbnes udadtil.
8. **Økonomisystemet**: Portalen laver fakturagrundlaget. Selve e-fakturaen (OIOUBL via NemHandel) sendes fra HL's økonomisystem, og nummeret skrives i portalen. Næste skridt kan være at sende grundlaget til økonomisystemet automatisk og hente betalinger derfra i stedet for at taste dem.
9. **Moms** er sat til 25 % oven i det godkendte beløb (`FAKTURA.momsSats` i `core.js`). Det skal afklares med HL's økonomi, om viderefaktureringen er momspligtig.
10. **Database**: SQLite er fint til én server. Til flere servere eller høj tilgængelighed bør der skiftes til fx Azure SQL eller PostgreSQL.

## Filer

| Fil | Indhold |
|---|---|
| `server.js` | HTTP-server, API og adgangskontrol |
| `lib.js` | Database, adgangskoder, brugere, sager, filer, revisionslog |
| `sms.js` | Afsendelse af SMS-koder (testtilstand eller udbyder) |
| `admin.js` | Kommandolinje til brugere, eksempeldata og revisionslog |
| `../prototype/core.js` | Data, kontrolregler, fejlmeldinger og sagsgang, fælles for browser og server |
| `../prototype/beskrivelser.js` | Beskrivelserne af posterne i tilbudslisten |
| `../prototype/app.js` | Brugerfladen. Kører som prototype i browseren eller mod serveren |
| `../prototype/vendor/exceljs.min.js` | ExcelJS 4.4.0 (MIT) til tilsynsrapporten. Ligger på serveren, fordi sikkerhedspolitikken ikke tillader scripts fra andre adresser |

## API

| Metode | Adresse | Rolle |
|---|---|---|
| POST | `/api/login`, `/api/login/verify`, `/api/logout` | alle |
| GET | `/api/me`, `/api/cases` (sager, fejlmeldinger og, for bygherren, tilsyn) | alle (indhold afhænger af rolle) |
| POST | `/api/files` · GET `/api/files/:id` | alle · alle med adgang til sagen eller fejlmeldingen |
| POST | `/api/reports` | kontrol, myn (kun egne anlæg) |
| POST | `/api/reports/:id/open` | lev |
| POST | `/api/cases` (`mode`: `save` eller `submit`) · `/api/cases/:id/update` · `/api/cases/:id/resubmit` | lev |
| POST | `/api/cases/:id/decision` · `/api/sheet` (højst 500 sager pr. kald) | kontrol |
| GET | `/api/audit` | kontrol, okonomi (kun økonomihandlinger og egne login) |
| POST | `/api/tilsyn` (opret eller ret, idempotent med klientens `newId`) · `/api/tilsyn/:id/delete` | kontrol |
| GET | `/api/okonomi` (fakturaer, stamdata, godkendte sager der ikke er faktureret endnu; danner sidste måneds kladder, hvis de mangler) | okonomi, kontrol, myn (kun egne sendte) |
| POST | `/api/fakturaer/:id/send` · `/betaling` · `/rykker` · `/api/stamdata` | okonomi |
| POST | `/api/fakturaer/:id/indsigelse` | myn (egne sendte fakturaer) |
| POST | `/api/fakturaer/:id/svar` (`udfald`: `fastholdt` eller `krediteres`) | okonomi, kontrol |

Tilsyn og deres fotos er kun for bygherren. ITS kan først se et tilsynsfoto, når det er sendt med en besked på en sag eller med en fejlmelding. Det gælder også, når tilsynet er slettet.
