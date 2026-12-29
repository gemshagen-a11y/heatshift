# Mekka (قبله‌نما)

Webapp på persisk til telefonen, der viser retningen til Mekka, hvor end i verden man er. Lavet til ældre: ét skærmbillede, store ord, ingen menuer, reklamer eller login. Den har ikke noget at gøre med Signalservice-portalen i resten af repoet.

- Drej dig, til Kaabaen står under mærket. Så bliver hele skærmen grøn (inden for 5°), og Android vibrerer.
- Retningen følger storcirklen til Kaabaen. Kompasset måler fra magnetisk nord, så appen retter med World Magnetic Model 2025 (`wmm.js`, gælder til udgangen af 2029, skal derefter opdateres).
- Stedet findes altid automatisk; der er intet at taste ind. GPS bruges, når den må. Ellers det sidste GPS-sted, så netforbindelsen (`netlify/edge-functions/sted.js`) og til sidst telefonens tidszone. Passer nettets sted ikke med tidszonen (VPN), vinder tidszonen. Et omtrentligt sted står med «حدود» foran bynavnet.
- GPS-stedet sendes ingen steder hen. Persiske bynavne og tidszonernes koordinater ligger i `steder.json`.
- Efter første besøg virker appen uden internet (`sw.js`). **Skift navnet i `LAGER` ved hver ny version**, ellers bliver telefonerne ved den gamle.
- Er der intet kompas, vises retningen i ord og på en fast skive.

## Kør og test

Kompas og placering kræver HTTPS (eller `localhost`). Der er intet byggetrin: læg mappen på en webserver.

```sh
python3 -m http.server 8000   # http://localhost:8000
npm test                      # retning, afstand, misvisning og hældning
```

Appen ligger på https://find-mekka.netlify.app (Netlify-projektet `find-mekka`, udgives manuelt). Udgiv kun appens egne filer, ikke resten af repoet.

## Kilder

Bykoordinater: [GeoNames](https://www.geonames.org/) (CC BY 4.0). Tidszoner: IANA tz og Unicode CLDR. Skrift: Vazirmatn (SIL OFL). Magnetmodel: NOAA/BGS.
