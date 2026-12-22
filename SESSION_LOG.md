# SESSION_LOG — gateracer_web

## Neste prioritet
Magnus tester «tegn rett på kartet» på PC og telefon. Mulig neste store steg: kart som lastes videre mens man kjører
(se vurdering i runde 11). Se etter: steder der Kartverket mangler laserdata,
tette byer på 4–5 km (byggetid og bildefrekvens), og om anslaget på byggetid treffer på vanlig hjemmenett. Kjente svakheter: kameraet kan henge seg opp i liggende
mobilvisning (Magnus rapporterte det, ikke fikset, mobil er nedprioritert). Videre: toppliste (Supabase, krever
bevisst beslutning om persondata), «mal huset ditt».

---

## 2026-09-11 — Sesjon 1: fra idé til kjørbar MVP

**Bakgrunn.** Magnus spurte om en app der man tegner en F1-bane på Google Maps-gatebilder og kjører den.
Konklusjon: Street View kan ikke brukes som spillverden (ToS forbyr lagring/avledede verk, og bildene er
stillbilder). Valgt retning: stilisert lavpoly-verden fra åpne kartdata, med ekte høyder fra Kartverkets laserdata.

**Beslutninger.**
- Web-først (three.js i nettleser), ingen app-butikk, ingen backend. Fysikk er egen arkademodell, ingen fysikkmotor.
- Ekte høyder: Kartverkets overflatemodell (DOM) minus terrengmodell (DTM) gir høyde på hus og enkelttrær.
  Takhøyde tas som absolutt 80-persentil av DOM i fotavtrykket (robust på skrå tomter).
- Google-bilder på fasader: nei, ToS. Alternativer notert i README/samtale (OSM-tagger, brukeren maler selv).
- Prosjektnavn `gateracer_web`, mappe `~/Magnus_Tobiassen_local/Developer/gateracer_web/`.

**Gjort.**
- Konseptrender i Python (ren PIL) fra OSM-data, mot sør fra 59.6655, 9.6408 → bekreftet at layout er gjenkjennbart.
- `tools/build_world.py`: OSM + GeoTIFF → `data/world.json` (terreng 2 m, 601 bygninger, 375 veier, 3323 trær).
- `tools/fetch_kartverket.sh`: henter DTM/DOM via WCS med retry. Kartverket ga 503/504 i ca. 40 min, så kom det.
- `web/`: tegnemodus (klikk på kart, Dijkstra-snapping til kjørbare veier, auto-lukking), kjøremodus
  (terreng, ekstruderte hus, instanserte trær, bane med kantsteiner og mållinje, chase-kamera, skygger),
  bilfysikk (sykkelmodell, gress bremser, kollisjon mot husfotavtrykk), runde-/bestetid med checkpoints.
- Testet med headless Chrome (Chrome-utvidelsen var ikke tilkoblet). Fikset feil vindingsrekkefølge på terrenget
  (usynlig terreng).

**Resultat fra lidar.** 543 av 601 hus fikk høyde fra laser (median 5,0 m, maks 13,7 m). 3323 trær med ekte høyde.

**Ikke testet.** Selve kjørefølelsen (kan ikke kjøres headless). Touch/mobil finnes ikke ennå.

**Commits.**
- `5825b51 Initial MVP: draw a track on real Kongsberg streets and race it` — verden, app, verktøy, README.

### Runde 2 samme dag — «Sykt bra. Jeg vil ha mer.»
Magnus testet: morsomt. Ønsker: større kart (mer av Kongsberg, Funkelia), hus som ikke står i veien,
flere/lagrede baner, minikart, sektortider.

**Gjort.**
- Område utvidet til 3,6 × 3,2 km (`tools/area.json`): sentrum, Lågen, Funkelia, Skimore. 32 Kartverket-fliser
  à 1 km hentet med `tools/fetch_kartverket.py` (Kartverket svarte denne gangen). OSM: 5 361 hus, 2 939 veier.
- `build_world.py` skrevet om: asymmetrisk område, fliser, multipolygon-relasjoner (elva!), elver som linjer,
  terreng til binærfil (3 m), tretynning (tett nær vei, glissent i skog, 55 063 trær). 4 822 hus med laserhøyde.
- App: indeksert terreng, sprint-modus (punkt til punkt) i tillegg til sløyfe, hus innen 4,5 m fra banesenter
  skjules automatisk (og kolliderer ikke), «Fjern hus»-modus med lagring, lagrede løyper med navn, minikart,
  tre sektorer med blå porter og differanse mot beste sektor, to eksempelløyper (sentrum, Funkelia-sprint).
- Testet med headless Chrome: begge moduser rendrer uten feil.

**Ikke testet.** Kjørefølelse og ytelse i ekte nettleser med det store datasettet.

### Runde 3 samme dag — hele Kongsberg + GitHub Pages
Magnus: «sykt morsomt». Ønsker Skarpåsveien, Madsebakken, Kjennerudvannet, Teknologiparken/Kongsberg bru, og en
lenke å dele.

**Gjort.**
- Område 5,5 × 5,4 km (`tools/area.json`). 72 Kartverket-fliser. OBS: gamle fliser med samme navn måtte slettes
  først (fetch-scriptet hopper over filer som finnes). 10 842 hus (9 677 laser), 5 157 veier, 90 000 trær
  (alle nær vei + tilfeldig utvalg i skog).
- Terreng i biter à 450 m med to detaljnivåer (full/1:4) som byttes etter avstand til bilen. Nødvendig: 3,3 M punkter.
- Mobil: touch-knapper, pinch-zoom, ingen skygger, halve trærne. `?mobile=1` for test.
- Attribusjon OSM/Kartverket i spillet og README. Eksempel 3: sløyfe over Kongsberg bru ved Teknologiparken.
- Repo opprettet offentlig: github.com/magnustobiassen1904/gateracer_web, GitHub Pages fra main.
  Offentlig var nødvendig for gratis Pages. Ingen persondata i repoet.

**Ikke testet.** Ytelse på ekte mobil. Datamengden per innlasting er ca. 16 MB ukomprimert.

### Runde 4 samme dag — telefon + løype i lenken
Spørsmål fra Magnus: ser andre løypene jeg lagrer? Svar: nei, alt er lokalt (ingen server). Tre alternativer lagt
fram; Magnus valgte 1 (løype i lenken) og ba om at det skal fungere på telefon.

**Gjort.**
- Responsivt: verktøylinjen brytes over flere rader, mindre HUD/minikart under 700 px, ingen zoom ved dobbelttrykk.
- Terreng i full oppløsning bygges nå lat (bare biter innen 330 m på mobil / 700 m på desktop) og kastes når
  bilen kjører videre. Før lå 3,3 M punkter i minnet fra start, som trolig hadde knekt iPhone-Safari.
- Touch-knapper bruker pointer capture (slapp gassen når fingeren gled litt før).
- «Del lenke»: løypa (node-id-er + sløyfe/sprint + navn) i URL-hash, lastes ved åpning.

**Ikke testet.** Fortsatt ingen ekte telefon i hus. Headless-test i 390 px bredde ser riktig ut.

### Runde 5 samme dag — liggende telefon + fotgjengere
Magnus bekreftet at mobil funker. Ønsker: kjøre med telefonen liggende, og «dummy folk» i gatene som flyr
av gårde «helt jelly» når man treffer dem.

**Gjort.**
- Mobil under kjøring: verktøylinjen skjules, egen «← Tegn»-knapp, forsøk på fullskjerm + orientation.lock
  (fungerer på Android, ikke iOS; på iOS må man snu telefonen selv). Egen CSS for lav høyde (liggende).
- Fotgjengere (64 på desktop, 28 på mobil) med enkel lavpoly-kropp, går langs banen på begge sider og krysser
  veien av og til. Treff (< 1,9 m, fart > 5 km/h): kastes i bilens retning med spinn og squash/stretch-«jelly»,
  spretter, blir liggende 5 s, respawner. Teller i HUD, morsomme utrop.
- `b93eb2e Expand to 3.6x3.2 km of Kongsberg; sprint mode, sectors, minimap, saved tracks`
- `46474a1 Whole Kongsberg (5.5x5.4 km), LOD terrain, touch controls, GitHub Pages`
- `f43cc76 Phone support and share links`
- `337e0a6 Pedestrians with jelly ragdoll, landscape phone mode`

### Runde 6 (12.09) — F1-følelse, startlys, ghost, kjøretøy, free roam
Magnus: «funker knallbra på PC». Ønsket startlys, ghost av beste runde, mer F1-look, valgbare biler med spaker,
færre hus revet, rett linje der det ikke er vei, free roam, og publikum som heier.

**Gjort.**
- **Startlys:** fem røde lyspar på en portal over startlinja (og i HUD), fylles ett per 0,9 s, tilfeldig pause
  0,3–3 s, så slukkes alle. Gass før det = 2 sekunders straff (ikke omstart, som ga evig løkke).
- **Ghost:** beste runde lagres som posisjonsspor (20 Hz, kvantisert) i localStorage per løype. Neste runde
  spilles den av som gjennomsiktig bil, og HUD viser live differanse mot ghosten per baneposisjon.
- **Kjøretøy:** fem presets (Formel 1, rask bil, tung bil, motorsykkel, sykkel) med egne 3D-modeller og
  fysikkparametre, pluss «Egen bil» med fem spaker. Dra i en spake og presetet kopieres til din egen bil.
- **F1-look:** ny F1-modell (halo, sidekasser, vinger med endeplater, oppheng), dashbord med gir og turtallslys,
  FOV og kamerahøyde som følger farten, kameraskjelving, fartsvignett, dekkrøyk, sektorfarger (lilla/grønn/gul),
  hvite kantlinjer langs banen.
- **Smalere bane i stedet for husriving:** midtlinja skyves mot midten av korridoren mellom husene, og bredden
  varierer 4,6–7,0 m. Hus fjernes bare når de står inne i minstebredden: 4 mot 13 før på sentrumsløypa.
- **Rett linje / hopp:** «Rett linje» gir punkter utenfor veinettet, og manglende rute gir automatisk rett linje.
  Ny lufthåndtering: bilen tar av over kuler og mister fart i landingen.
- **Free roam:** kjør fritt uten løype/klokke, start på nærmeste ordentlige gate, minikart følger bilen.
- **Publikum:** grupper på 3–8 som står og heier med flagg og bannere langs banen. Fotgjengere flyttet fra
  banerelativ til veirelativ utplassering, så de finnes overalt (også i free roam), og hver person er nå én
  sammenslått mesh av ytelsesgrunner.

**Feil funnet og rettet underveis (alle funnet med den nye simuleringstesten, ikke synlige i skjermbilder):**
1. Baneposisjonen låste seg til motsatt kjøreretning der løypa går tilbake langs samme gate. Nå søkes det i et
   smalt vindu framover, og retningen må stemme med bilens.
2. Hus kunne stå inne i den smale banen. Nå måles faktisk avstand til fotavtrykket (2,55 m fra midtlinja).
3. Treff i husvegg ga full stopp. Nå skraper bilen langs veggen, og kiler den seg helt fast, bergers den tilbake.
4. Startportalens bjelker sto langs banen i stedet for på tvers, og lampene vendte bort fra bilen.
5. Lyssekvensen ble drevet av bildefrekvens og stoppet i headless. Nå drives all spilltid av en klokkefunksjon
   som kan simuleres.

**Ny testinfrastruktur.** `?sim=N&auto=V` kjører fysikken med fast tidssteg og virtuell klokke uten å tegne, og
logger runder, sektorer, ghost, treff, banebredde og lukkegap. Dette avslørte alle fem feilene over; ingen av dem
var synlige i skjermbilder. Dokumentert i README.

**Ikke gjort.** Kamerafeilen i liggende mobilvisning. Mobil er nedprioritert etter Magnus' beskjed.
- `6ea3c88 F1 start lights, best-lap ghost, vehicle garage, free roam, narrower track`

### Runde 7 (12.09) — hopp fjernet, free roam uten bremsing
Magnus: bilen fløy opp i ulendt terreng og mistet bakkekontakt, «likte det bedre som det var før». Ville også
kjøre like fort overalt i free roam, og ikke bremses av å treffe folk.

**Gjort.**
- All lufthåndtering fjernet. Bilen følger bakken hele tiden (`car.z = terrengZ + 0,18`). Dette reverserer
  hoppene fra runde 6 med vilje, på Magnus' beskjed. «Rett linje» finnes fortsatt, men gir nå bare snarveier.
- Free roam: `onRoad` er alltid sant, så gress og grus bremser ikke. Asfalt måles fortsatt separat, men bare
  for å velge farge på støvet.
- Fotgjengertreff koster ikke lenger fart. NB: Magnus' formulering var tvetydig («gjerne også at du blir bremset
  ... det synes jeg er dumt, for da går det så sakte»); tolket som at fartstapet skulle bort. Flagget til ham.

**Feil funnet og rettet.** Bergingen ved fastkiling utløstes aldri: telleren ble nullstilt hvert bilde så lenge
bilens egen posisjon var klar, selv om ingen bevegelse var mulig. Nå nullstilles den bare når bilen faktisk
flytter seg, eller når spilleren ikke gir gass. Bergingen bruker også veirutenettet i stedet for å skanne alle
20 000 veisegmenter. Funnet med free roam-simuleringen (`?free=1&sim=3000`), som nå også holder gassen inne.
- `0c48acf Keep the car on the ground, no speed loss off-road or from hits`

### Runde 8 (14.09) — hele Norge: søk, sirkel eller tegn selv, bygges i nettleseren
Magnus: søk på byen sin eller klikk på kartet, velg størrelse, og kartet bygges og åpnes. Underveis: sirkel med
diameter-spake eller tegn området selv, og anslått byggetid både ved valg og under bygging.

**Beslutninger.**
- Byggingen flyttes til nettleseren (Web Worker). Ingen server, ingen kostnad, GitHub Pages holder. Mulig fordi
  Kartverket (WCS, stedsnavn, adresser, kartfliser) og OSM-flisene tillater direkte henting fra nettsider (CORS), testet.
- **Overpass droppet som datakilde.** Den offentlige serveren svarte med tidsavbrudd selv på en bitte liten
  forespørsel hele formiddagen 14.09, og to reservespeil var nede. Byttet til OpenStreetMaps offisielle vektorfliser
  (CDN, under et halvt sekund per flis), med VersaTiles som reserve. Pris: ingen hustyper/farger fra OSM (hushøyde
  kommer uansett fra laser), og veinettet må kobles ved å slå sammen punkter.
- **maps.mail.ru bevisst utelatt** (Overpass-speil drevet av VK i Russland) av personvernhensyn. Flagget.
- Kartverket-WCS gir 0 over hav/utenfor Norge og float32-minimum der data mangler. Håndteres, med reserve til
  åpne terrengfliser og gjettede hushøyder.
- Område som sirkel (0,5–5 km, mobil maks 3 km) eller polygon. Utenfor området tegnes dempet terreng uten hus, trær
  og veier, og bilen stoppes ved grensen.
- Byggetidsanslag kalibrert mot testbygg i Node: 1 km 3–6 s, 2 km ca. 4 s, 4 km 7,7 s. I Chrome: 2 km 7,6 s.
  Anslaget legger på margin for 5 MB/s hjemmenett og 3D-tegning. Under bygging vises brukt tid og gjenstående tid,
  som går over fra anslag til faktisk tempo etter 15 %.
- Løyper, bestetider og ghost lagres per sted. Kongsberg beholder gamle nøkler, så eksisterende tider overlever.

**Verifisert.**
- Hushøyder fra nettleserbygget mot Python-bygget for samme 1 km-område: 543 hus matchet, median avvik 0,00 m,
  99 % under 0,5 m. Høyde i origo 171,4 m i begge.
- Bygget Kongsberg (1, 2 og 4 km), Bergen, Tromsø og Gjøvik. Søk, sirkel, tegn selv, bygging, lagret kart (0,5 s
  andre gang), delelenke med sted og løype, løypekjøring og free roam på generert kart, mobil-intro.
- Regresjon: ferdigbygd Kongsberg gir identisk rundetid i simuleringen (95,37 s).

**Feil funnet og rettet underveis.**
1. Protobuf-dekoderen leste posisjonen før lengdefeltet (JavaScript evaluerer `pos + varint()` fra venstre).
2. Tromsø fikk laveste høyde −1,3 × 10³⁸: Kartverkets nodata-verdi. Nå satt til 0.
3. Bergen fikk nesten ikke vann: havet ligger i et eget `ocean`-lag. Lagt til, og havbunn under vann flates til 0.
4. Stedsnavn fra tegnemodus lekket over til sirkelmodus.
5. Node-testen ble avvist av Overpass uten User-Agent (406/429). Gjaldt bare testen, ikke nettleseren.

**Nye verktøy.** `tools/gen_test.mjs` (bygger i Node med tider) og `tools/browser_test.py` (styrer ekte Chrome).
- `7892628 Build a map of any place in Norway in the browser`

### Runde 9 (14.09) — bug: kan ikke kjøre fremover på mobil
Rapport fra en spiller via Magnus. Reprodusert med emulert telefon i `tools/browser_test.py`.

**Årsak (bekreftet).** Berøringsknappene hadde fast størrelse (74 px) og tre knapper i høyre gruppe. I stående format
fikk de ikke plass, og gassknappen, som lå ytterst, havnet utenfor skjermen: på 390 px var 22 av 74 px utenfor, på
360 px var bare 22 px synlige. Venstre, høyre og brems virket, derfor opplevdes det som at bare «fremover» var død.

**Mulig årsak i tillegg (ikke testbar her).** På iPhone kan et langt trykk utløse tekstmeny/forstørrelse og sende
`pointercancel`, som slapp gassen etter ca. et halvt sekund. Liggende iPhone legger også hjørner og hjemstrek over
kantene (siden bruker `viewport-fit=cover`).

**Gjort.**
- Knappene skalerer med skjermen (clamp på vw/vh) og holder seg innenfor safe-area på iPhone.
- Gassknappen er størst og grønn. R er flyttet ut av raden og opp over gassen.
- Touch-hendelser med `preventDefault` på telefoner (tåler langt trykk og flere fingre), pointer-hendelser for mus/penn.
  `-webkit-touch-callout: none`, kontekstmeny blokkert. Alle kjøretaster slippes når appen mister fokus.
- Eget stående oppsett: smalere dashbord, mindre HUD og minikart.

**Verifisert** på 320, 360, 390 og 430 px stående og 667 og 844 px liggende: alle knapper innenfor skjermen, ingen
overlapp, gassen holdes inne, gass og sving samtidig med to fingre, løft én finger og den andre holder. PC-regresjon uendret.

**Ikke verifisert.** Ekte iPhone. Spilleren som rapporterte bør teste igjen.
- `eb848ea Fix gas button unreachable on phones; iOS-safe touch controls`

### Runde 10 (14.09) — «Kjør Kongsberg med en gang» fjernet
Magnus ba om å fjerne knappen fra startsiden. Knappen, «eller»-skillet og tilhørende kode er fjernet. Ferdigbygd
Kongsberg lastes fortsatt for gamle delte lenker og `?map=kongsberg`, så lenker folk allerede har fått, virker. Verifisert.
- `9a2c365 Remove 'Kjør Kongsberg med en gang' from the start page`

### Runde 11 (14.09) — tegn løypa rett på startkartet, ett lag mindre
Magnus: «bare tegner rett i kartet … ikke først lager kart, også tegner løype. det er ett lag for mye.» Spurte også om
kartet kan lastes videre mens man kjører.

**Beslutninger.**
- Startsiden henter OSM-vektorfliser for det synlige kartet fra zoom 13 og bygger veinettet i nettleseren. Klikk
  snapper til nærmeste vei innen ca. 26 skjermpiksler, og løypa rutes live (Dijkstra). Klikk langt fra vei gir rett linje.
- «Kjør!» bygger rektangelet rundt løypa + 200 m og starter løpet direkte. Et lagret område gjenbrukes hvis løypa
  (med 80 m margin) får plass i det. Det minste passende velges.
- Tegnesiden inne i spillet brukes ikke lenger for tegnede kart. Den er beholdt for ferdigbygd Kongsberg (gamle lenker).
- Bestetider og ghost nøkles på løypas punkter i grader, og ghost-sporet lagrer områdets origo og forskyves ved
  lasting. Da overlever tidene at en redigert løype gir et nytt område.
- Free roam er en egen fane med sirkel og diameter-spake.
- Kartbyggerens flis-kode flyttet til `web/osmtiles.js`, delt mellom startside og bygger. Verifisert identisk resultat.

**Feil funnet og rettet.** Gjøvik fikk alltid gjettede hushøyder og brukte 20–28 s. Kartverket leverer «glisne»
GeoTIFF-filer der fliser uten data (her over Mjøsa) har adresse 0. Leseren prøvde å lese dem, feilet, prøvde tre
ganger og falt tilbake til reserveterreng. Nå leses manglende fliser som 0, og overflate 0 over land/innsjø regnes som
manglende. Gjøvik: 3,2 s med laserdata. `GEN_VERSION` økt til 3 så kart bygget med feilen bygges på nytt.

**Verifisert i ekte Chrome.** Søk Kongsberg → gater lastet på 1,2 s → fire klikk, alle snappet → «Kjør!» → i løpet
etter 3,3 s (anslag 5 s) → løypa har samme form i spillet → «Ny løype» → løypa gjenopprettet → «Kjør!» gjenbrukte
området, 1,4 s. Free roam-fanen, tilbake fra free roam, mobilpanel og Kongsberg-regresjon (95,37 s) virker.

**Vurdering: kart som lastes videre mens man kjører.** Mulig, men en stor ombygging (se svar til Magnus). Ikke startet.
- `dccb8c5 Draw the track directly on the start map; fix sparse Kartverket files`

### Rydding (15.09) — skjermbilder ut av Downloads
19 `gateracer_*.png` (skjermbilder fra testingen) er flyttet fra Downloads til `bilder/`, og `bilder/` er lagt i `.gitignore`. Grunn: bildene er private arbeidsfiler for Magnus og skal ikke ligge på GitHub. Gjort under søndagspatchen i NTNU-ukesprepen, etter beskjed fra Magnus.
- `17bd857 Ignore local screenshot folder bilder/`

### Runde 12 (05.10) — fjern utsikt, himmel og vær, raskere natur
Magnus: free roam i naturen tar lang tid å laste. Vil kjøre i store fjellområder, eller i det minste se langt (render
distance som i Minecraft), med vær, soloppgang, solnedgang og nordlys.

**Målt før endring (Gaustatoppen, 5 km).** 3D-byggingen tar under 0,1 s. Ventetiden er nedlasting: ca. 33 MB rå
laserdata fra Kartverket (7 s på rask linje, mye mer hjemme/mobil), og første bygg brukte 32 s på OSM-flisene fordi én
flis hang til 30 s-fristen. Andre gang tok flisene 0,4 s.

**Beslutninger.**
- Det kjørbare området holdes på maks 5 km. I stedet vises terreng 9–45 km ut som grov utsikt. Billigere enn å bygge
  mer kjørbart kart, og det er utsikten som gir følelsen av store fjell.
- Utsikten hentes fra Terrarium-flisene (S3), ikke Kartverket: Kartverkets WCS svarer med tomme filer for grove utsnitt
  av store områder (testet 10–40 km). Terrarium var allerede reserve i spillet; nå brukes den fast når sikt ≥ Middels.
  Ca. 2–4 MB, hentes etter at løpet har startet, så starttiden er uendret. README-tabellen over eksterne tjenester er oppdatert.
- Natur (under 40 hus/km²) bygges med 3–4 m laserdata. Gaustatoppen: 4,1 → 1,6 mill. punkter, laserdata 7,2 → 2,3 s.
  Trær blir litt færre (33 700 → 17 200 her) fordi grovere data finner færre enkelttopper. Byer uendret.
- OSM-fliser: 8 s frist, så reserven, så 30 s. `GEN_VERSION` ikke økt: gamle lagrede kart er fortsatt gyldige.
- Sikt-standard: Lang på PC, Middels på telefon.

**Feil funnet og rettet.** Free roam krasjet når området ikke hadde én eneste kjørbar vei (f.eks. 3 km rundt
Gaustatoppen): startpunktet ble hentet fra første veistykke, som ikke fantes. Bilen starter nå midt i området.

**Verifisert (headless Chrome).** Dag/solnedgang/natt med nordlys/regn/snø/tåke og alle fire sikt-nivåer på Gaustatoppen.
Natt med frontlys og fjern utsikt på ferdigbygd Kongsberg. Panel på PC og telefon (liggende og stående). Kjøresimulering
på Kongsberg gir samme resultat før og etter endringen. Kongsberg 1 km bygges som før (629 hus, full oppløsning).

**Ikke verifisert.** Ytelse på ekte telefon: logaritmisk dybdebuffer og horisonten koster litt GPU. Blir det hakkete,
er første tiltak sikt Kort/Middels på mobil.
- `38416bc Far view, sky, weather and time of day; faster nature maps` (pushet sammen med de to upushede commitene fra 15.09)

### Runde 13 (06.10) — utredning: free roam over hele Norge, flymodus, multiplayer
Ingen kode endret. Bare samtale, lagret som underlag.

**Free roam hvor man vil.** I dag bygges ett fast område (maks 5 km, 3 km på mobil), og bilen stopper ved kanten.
Ubegrenset free roam krever at verden lastes i ruter (f.eks. 1 × 1 km) mens man kjører. Anslag 3–5 økter, fordi
`app.js` antar én ferdig blokk (terrengoppslag, huskollisjon, meshene). I tillegg: bygge ruter raskt nok (ca. 3 s/km²,
trangt på mobil), flytte nullpunktet med bilen etter noen titalls km, og belastningen på OSM-flisene og Kartverket.
Billigere mellomsteg: «myk kant» (kjør ut i grovt horisont-terreng, ca. 1 økt) eller «bygg videre her» (nytt område
rundt bilen, kort ventetid, ca. 1 økt).

**Flymodus.** Drone eller fly i arkadestil innenfor dagens område: ca. 1 økt. Horisonten (50 km) gjør det allerede
pent fra høyden. Fly og strømming passer godt sammen: full detalj nær bakken, grovt høyt oppe.

**Hele Norge ferdigbygd i skyen.** Målt på Kongsberg (ca. 30 km²): 16 MB rå, 4–6 MB komprimert, altså 0,13–0,2 MB/km².
Fastlands-Norge (ca. 324 000 km²) blir ca. 40–65 GB, trolig 20–30 GB med smartere terreng-lagring. Lagring som
Cloudflare R2 ca. 1–2 USD/mnd uten pris for nedlasting. GitHub Pages har en grense på 1 GB. Per spiller: 100 km kjøring
med et belte på 3 km gir ca. 60 MB. Det dyre er å *bygge* alt (flere døgn og masse kall mot Kartverket, så det bør
gjøres med bulk-nedlasting fra hoydedata.no). Alternativ: bygg en rute første gang noen kjører der og lagre den i
skyen (bare spilte områder bygges). Skyen løser byggetid og API-belastning, men ikke ombyggingen av spillmotoren.
Må avklares først: ODbL (deling av en avledet OSM-database krever trolig samme lisens og kreditering), Kartverket
CC BY 4.0, og ny ekstern tjeneste med betaling.

**Anbefalt rekkefølge:** flymodus → myk kant / bygg videre → full strømming (eventuelt fra skyen) bare hvis det
viser seg verdt det.
- Runde 13 committet og pushet 10.10 under opprydding av økter på Mac-en (bare logg, ingen kode).

## 2026-12-11 – Større berøringsknapper på iPad
- Magnus testet på iPad: knappene var vanskelige å treffe. De var låst til maks 78/94 px (laget for telefon).
- Ny regel for nettbrett (skjerm minst 700×600): styring/brems 100–130 px, gass 116–150 px, 20 px luft mellom
  knappene og fra kanten, R-knappen 64 px. «← Tegn» og dashbordet (stående) flyttes opp tilsvarende. Telefon uendret.
- Ikke testet på ekte iPad før push; Magnus sjekker på brettet.
- Delt knappeoppsett: ny ⇄-knapp (over R, høyre side) bytter mellom «samlet» (◀ ▶ venstre, ▼ ▲ høyre) og «delt»
  (◀ ▼ venstre, ▲ ▶ høyre, styring ytterst). Valget huskes på enheten (localStorage). Testlenke: `?split=1`.
  Skjermbilder i 1180×740 (iPad liggende) tatt med Edge headless og sendt Magnus. Ulempe ved delt oppsett:
  sving til høyre + gass må tas med samme tommel.
- Knappeinnstillinger: ⇄ erstattet med ⚙, som åpner et panel med «Samlet/Delt» og en glidebryter for knappestørrelse
  (70–150 %, huskes på enheten). Størrelsen er en CSS-faktor (--k) som også flytter dashbord og «← Tegn»; knappene er
  kappet til 20/24 % av skjermbredden så de ikke går utenfor på telefon. Testlenker: `?size=130&panel=1`.
  Skjermbilde (iPad 1180×740) sendt Magnus. Glidebryteren er ikke testet med finger på ekte iPad.
- Tilbakemelding: styringen for følsom på berøring. På mobil/nettbrett er rattutslaget fra knappene nå 80 % og
  opptrappingen roligere (dt*5 mot dt*9). Tastatur på PC er uendret.
- Gyrostyring (valg «Styring: Knapper/Gyro» i ⚙-panelet): brettet holdes som et ratt. Leser tyngdekraften
  (devicemotion), regner om etter skjermretning, full sving ved 28°, 2° dødsone. Midten settes der brettet holdes når
  Gyro velges, og kan nullstilles. iOS spør om tilgang til bevegelsessensor (ved valg, og ved første trykk etter
  omlasting). ◀ ▶ skjules når gyro er aktiv. Ikke testet på ekte enhet: retning og følsomhet må sjekkes på iPaden.
- Fem nye biler i garasjen, hver med egen 3D-modell, farge, navneskilt bak og kjøreegenskaper:
  Per Olve Spesial (50-tallsbil, mint/krem, middels), Svein Ivar Turbo (svart muskelbil, best akselerasjon),
  Sander Racer (lime kilebil, høyest toppfart), Quick-Odne (gul gokart, best veigrep, lav toppfart),
  Iver-gigante (lilla monstertruck, treg men nesten ingen straff utenfor asfalt). Testlenke: `?demo=1&veh=sander`.
  Oversiktsbilde sendt Magnus.
- Den roligere styringen (80 % utslag, opptrapping dt*5) gjelder nå også tastatur på PC, etter ønske fra Magnus.
  Gyro: iOS krever at brukeren godkjenner bevegelsessensoren; det kan ikke skrus av fra nettsiden.
- Ny bilvalgskjerm «Velg bil» (Garasje-knappen eller G): fullskjerm med roterende 3D-modell på en plattform,
  egenskaper som stolper (toppfart, akselerasjon, veigrep, vekt, terreng), og en rad med bilkort med småbilder.
  Bla med pilene, piltastene, sveip på bilen eller trykk på et kort; Velg/Enter tar bilen i bruk, Esc lukker.
  «Tilpass» åpner de gamle spakene. Egen renderer, så den virker også midt i et løp. Testlenke: `?garage=1&veh=iver`.
  Inspirert av sjangerens oppsett (bla og se stats), men egen design og farger.
- Morobiler: Handlekurv, Sofaen, Badekaret (med badeand og dusj) og Gressklipperen, alle i bilvalget.
- Hopp og boost. Hopp: J/E eller ⤒-knappen (ca. 1,1 m høyt, 0,7 s i lufta, bare fra bakken, støvsky ved landing).
  Boost: Shift/B eller ⚡ (holdes inne): ekstra kraft og 35 % høyere toppfart, tømmer en måler på ca. 3 s som fylles
  på ca. 10 s; flammer bak bilen og en oransje målerstripe over fartsmåleren. Hopp gir ikke sprang over hus
  (kollisjon med bygg gjelder fortsatt). Testlenker: `?demo=1&veh=kurv&boost=1&jumpat=3`.
- Toppmeny på mobil/iPad under løpet (Magnus fant ikke Garasje-knappen på mobil – toppbaren skjules i løpet på mobil, så den fantes bare som G-tast): ny meny øverst i midten med ← Tegn, Garasje, ☀︎ (vær og sikt) og ⚙ (knappeinnstillinger). ⚙-panelet åpner seg nå under menyen. Styreknappene nederst er urørt. I stående format legger menyen seg under rundetid/minikart. Testet med skjermbilder på telefon liggende, iPad og med panelet åpent.

## 2026-12-22 – Biler til August og Ida, raskere rygging
- To nye biler i garasjen: **August Rally** (blå rallybil med lysrampe, takluke og gjørme; godt veigrep og lite straff utenfor asfalt) og **Ida Lyn** (korall elbil med turkise lynstriper; nest best akselerasjon). Testlenker: `?garage=1&veh=august`, `?garage=1&veh=ida`. Sjekket med skjermbilde i bilvalget, ingen feil i konsollen.
- Rygging (Magnus: «går for sakte når man kjører race»): ryggeakselerasjon 0,35 → 0,6 × akselerasjon (minst 5 m/s²), ryggefart 18 % → 30 % av toppfart, mellom 30 og 60 km/t, og ingen terrengstraff når man rygger (i race regnes alt utenfor løypa som terreng og bremset ryggingen ekstra). Ikke prøvekjørt med tastatur i testen; Magnus sjekker i spillet.
- Danmark (spørsmål): OSM virker, men danske laserdata (Dataforsyningen/Datafordeler) krever gratis nøkkel – testet, svarer 401/403 uten. Venter på Magnus.

### Mer ekte grafikk (22.12, kveld)
- Magnus: «kan vi gjøre det bedre grafikk? Mer ekte?» → «Kjør alt som du vurderer som bra.» Gjort: lys og farger, hus, trær, veier, bakke, vann, vær, biler.
- Nye filer `web/houses.js` og `web/looks.js`. Takformen måles fra Kartverkets laserdata. Vinduer, panel og takstein tegnes i shaderen, så de koster lite.
- Biler: avrundede former, lakk og ruter som speiler himmelen, felger med eiker. Kjøreegenskapene er ikke endret.
- Snø legger seg, regn gir våt asfalt, vinduer og gatelys lyser om natta.
- **Feil funnet og rettet:** (1) sviktet Kartverket én gang, ble reservekartet med gjettede hushøyder lagret for godt på enheten. Nå lagres det ikke, så neste besøk prøver på nytt.
  (2) Vei og bane skar gjennom hverandre i bakker (lyse flekker i asfalten). (3) Trær kunne stå midt i banen eller veien.
- Hushøyder uten laserdata gjettes nå høyere der husene står tett (gjelder bl.a. Danmark).
- `GEN_VERSION` 3 → 4: alle lagrede kart bygges på nytt første gang de åpnes. Løyper, tider og ghost beholdes.
- Flyfoto valgt bort: Norge digitalt-lisens og begrenset tilgang.
- Testet i Edge på PC-en: Kongsberg, Oslo, Bergen og Tromsø, dag/kveld/natt, snø og regn, mobilvisning, 60 bilder/s. Simulerte runder fullfører (89,0 s og 239,6 s).
  **Ikke testet på ekte telefon eller iPad**: ytelsen der er ukjent.
