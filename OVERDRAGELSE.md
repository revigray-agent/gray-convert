# GRAY Convert – overdragelse (v0.8.0, 7.11.2026)

Til nye chats i projektet: en **snakke-chat** (sparring om features, import, nye systemer) og en **udviklingschat** (bygger, tester og pusher).
`PROJEKT.md` er den gældende kilde til versioner, beslutninger (B1–B32), kendte fejl og åbne spørgsmål. Dette dokument er indgangen.

---

## 1. Hvem og hvordan

**Jesper Gray, REVI-GRAY** (revision, regnskab og bogføring for SMV'er). Stor erfaring med IT, Excel og regnskab – forklar ikke det basale.

**Arbejdsform (vigtig):**
- Dansk. Direkte, kritisk og kort. Konkrete anbefalinger, ikke kun muligheder.
- **Vi sparrer, til detaljerne er på plads. Der bygges først, når Jesper skriver "kør" eller "go".** Et spørgsmål ("kan vi …?") besvares med forklaring og forslag – ikke med kode.
- "klar" = forrige trin er udført, fortsæt. "lige meget" = drop emnet.
- Ingen falsk sikkerhed: "virker" siges kun, når det er afprøvet. Skeln mellem testet på Linux (Claude) og afprøvet på Windows (Jesper).
- Fejlfinding: ét trin ad gangen, mindste ændring, byg på den fejl Jesper viser. Screenshots er dokumentation.
- Forklar valg i et sprog, Jesper kan bruge uden tekniske detaljer.

**Arbejdsdeling mellem chats:**
1. Snakke-chat: afklar en feature → skriv en kort beslutning/specifikation (hvad, hvorfor, hvilke valg, hvad der ikke er med).
2. Jesper tager den med til udviklingschatten og skriver "kør".
3. Udviklingschatten bygger, tester, pusher og opdaterer `PROJEKT.md` (ny række i status, nye B-beslutninger).

---

## 2. Hvad GRAY Convert er

Konverteringsmotor i GRAY Finans (søsterprogram til GRAY Rapport), lavet som lokal webapp. I dag: **Uniconta → e-conomic** (finans, debitorer/kreditorer, stamdatafiler, fysiske bilag). Afløser EconAgent (CMD-programmet). Fremtid: flere kildesystemer og også **C5** som mål (B31).

**Grundprincip:** Alt, der virker i EconAgent, genbruges **uændret**. EconAgent 2.6.8's moduler er kopieret byte for byte til `econagent/Program` og `econagent/EconStamdata` (samme opbygning som EconAgent). `econagent/KILDE.md` har SHA256 for alle 50 filer, og en test fejler, hvis én ændres. Convert bygger kun brugerflade, orkestrering og det, der er aftalt.

**Projektregler (fra projektinstruksen):**
- Standalone uden Docker. Ingen faste drevbogstaver i programmet. Kun lokal adgang i v1 (127.0.0.1:3071).
- Kundedata, tokens, nøgler og browserprofiler aldrig i GitHub. Tokens krypteret (AES-256-GCM som Rapport, `secrets/` i programmappen). Browserprofil lokalt (`%LOCALAPPDATA%\GRAY\Convert\browser`).
- Skriv kun til økonomisystemer efter kontrol af aftale og kunde og med Jespers godkendelse. Ny skrivelogik testes først på testaftalen **2471807**. **Bogfør aldrig.** Hver konvertering afstemmes og logges. En skrivning logges først som gennemført, når den er verificeret.
- Midlertidige filer kun i `_tmp` (ude af Git), ryddes op. Intet slettes/flyttes uden godkendelse. Versioner i GitHub, ikke som filkopier.

---

## 3. Status (v0.8.0)

| Område | Status |
|---|---|
| Forbindelse, tokens, adgang fra EconAgent | Afprøvet på Windows (v0.1) |
| Uniconta-input (Totalbackup + bilags-ZIP) | Afprøvet (v0.2) |
| Kontrol før import, MappingKilde (opret/udfyld via Excel), momskoder på siden | Afprøvet (v0.3–v0.5) |
| Prøvekonvertering | Afprøvet. **Paritet med EconAgent** på Nevola 2026 (290/290 linjer identiske) |
| Kunder/leverandører med EconAgents dashboard + importfiler | Afprøvet (v0.5.1) |
| **Import til kassekladde** | **Afprøvet 7.11.2026:** 2471807, 2025 netto, 812 linjer importeret og verificeret |
| Forside i Rapport-stil (v0.6.1), bilag (v0.7.0), konverteringer (v0.8.0) | Testet på Linux + browser. **Ikke afprøvet på Windows endnu** |

**Næste skridt:** se `PROJEKT.md` → "Næste skridt": afprøv v0.6.1–v0.8.0, bilag til 2025 på 2471807, Jesper bogfører 2025, ny konvertering "2026 brutto" (momskoder EUv/EUy/I25/U25, regnskabsår 2026), import og bilag.

**Åbne spørgsmål:** kildesystemer og C5-version/importmetode (B31), afslutning af uafklarede importforsøg i Convert, Nevolas regnskabsår.

---

## 4. Brugerfladen

**Forside:** aftaleliste (Kundenr., Aftalenr., Firma, Status) med søgning (Enter åbner ved ét hit eller nyt aftalenummer) og sortering. Knapper: "Adgang til e-conomic" og "⚙ Programindstillinger" (popup-vinduer). Firmanavn hentes automatisk.

**Aftaleside = guide i 8 trin.** Hvert trin har ✅/⚠️/❌, og fejl vises som **Problem – Det skal du gøre – knap til løsningen** (Åbn mappe, Kopiér sti, Vis i mappe).
1. Forbindelse til e-conomic
2. Kunde og Uniconta-input
3. **Konvertering**: periode, moms, omfang – vælges én gang, bruges hele vejen; importeret = låst; ny periode = ny konvertering
4. MappingKilde og momskoder (momskoder kun krav ved brutto)
5. Klar i e-conomic? (regnskabsår, konti, kladde; kunder/leverandører/betalingsbetingelser på knaptryk)
6. Prøvekonvertering (skriver intet)
7. Import til kassekladde (forbered → bekræft med aftalenummer → Edge, profil Agent → API-kontrol → ImportHistorik)
8. Bilag til kassekladden (forbered → bekræft → Documents API → Bilagshistorik)

Værktøjer (foldet sammen): efterkontrol, bilagsdiagnose, grov sammenligning, engangskopi fra EconAgent.

---

## 5. Data hos kunden

`<klientdata>\<kundenr> <navn>\GFinans\<aftale>\` (Convert opretter aldrig kundemappen):

| Fil/mappe | Indhold |
|---|---|
| `input\` | Uniconta Totalbackup-ZIP og ZIP med fysiske bilag |
| `MappingKilde-<aftale>.xlsx` | Konti, moms, debitorer, kreditorer, betaling (EconAgent-format) |
| `ImportHistorik-<aftale>.json` | Hvad der er importeret (EconAgent-format, v2) – forhindrer dobbeltimport |
| `Bilagshistorik-<aftale>.json` | Bilagsmotorens checkpoint – samme fil sendes aldrig to gange |
| `Konverteringer-<aftale>.json` | Konverteringer (periode, moms, status) |
| `GRAY-Convert-Kunde.json` | Kundeoplysninger |
| `output\Stamdata til e-conomic\` | Dashboard.xlsx og importfiler til kunder/leverandører/konti |
| `output\Bilag\` | Bilagsrapport og bilag til manuel behandling/uden mapping |
| `work\<art>\<kørsel>\` | Sandkasser pr. kørsel (proevekonvertering, import, bilag, stamdata, mappingkilde) med log og resultat |
| `work\arkiv\` | Tidligere output (intet slettes) |

Programdata og standarder ligger i programmappen og i Git (B26).

---

## 6. Teknik (til udviklingschatten)

**Repo:** `revigray-agent/gray-convert` (privat), branch `main`. Node ≥ 22.13, ESM, ingen database, `node:http` på 127.0.0.1:3071 med Host/Origin-kontrol. Låsefil `convert.laas`.

**Filer i `src/`:**
- `server.mjs` (ruter), `views.mjs` (al HTML/CSS/klient-JS som template literals), `stier.mjs` (VERSION, stier)
- `economic.mjs`, `economic-browser.mjs` (Edge/Playwright, fra Rapport), `hemmelig.mjs` (kryptering), `migrer.mjs` (engangskopi fra EconAgent)
- `kunde.mjs`, `input.mjs`, `kontrol.mjs`, `diagnose.mjs`, `efterkontrol.mjs`, `konvertering.mjs`, `dato.mjs`, `fejltekst.mjs`, `aaben.mjs`
- `proeve.mjs` – orkestrering: sandkasser, prøvekonvertering, MappingKilde, momsvalg, stamdata, import, bilag
- Arbejdsprocesser (én Node-proces pr. kørsel): `proeve-worker.mjs`, `import-worker.mjs`, `bilag-worker.mjs`
- `excel-vagt.mjs` – erstatter `spawnSync` for EconAgents Excel-scripts (15 min tidsgrænse, lukker hængende Excel)

**Mønstre, der skal holdes:**
- **Sandkasse:** motoren køres med `root = work\<art>\<kørsel>` i EconAgents mappemodel (`AgentData\<aftale>`, `EconStamdata`, `UnicontaImport\*.ps1`, evt. `config\`). MappingKilde/ImportHistorik/Bilagshistorik er **kopier**. Resultater lægges tilbage hos kunden med EconAgents `publishFile` efter kontrol af, at originalen er uændret siden kopien.
- **Valg via miljøvariabler** som EconAgents menu: `ECONAGENT_AGREEMENT`, `ECONAGENT_DATE_FROM/TO`, `ECONAGENT_IMPORT_SCOPE`, `ECONAGENT_VAT_MODE`, `ECONAGENT_CURRENCY_MODE=dkk`.
- **Hemmeligheder** sendes til arbejdsprocesser via stdin, aldrig til disk.
- **Skrivning i to faser:** "Forbered" (skriver intet, giver en plan-hash) → bekræftelse med aftalenummer + uændret plan → skrivning i baggrunden med status/log via polling.
- **EconAgents hooks** bruges i stedet for kodeændringer: `historyOverride`, `exportWorkbook`, `confirmOverride`, `browserLauncher`, `runtime.credentials/confirm`.
- Bilagsmotoren læser Windows-1252-CSV; finansposterne fra Totalbackup er UTF-8 → Convert laver en cp1252-kopi (B24).

**Test:** `npm test` (= `node --test "test/**/*.test.mjs"`), 102 tests. Falsk e-conomic i testene (`test/hjaelp.mjs`), EconAgents anonymiserede fixtures i `test/fixtures`. Excel og Edge findes ikke på Linux; tests, der ville åbne Edge, springes over på Windows. UI afprøves med Playwright/Chromium mod falsk e-conomic.

**Faldgruber, vi har mødt:**
- Klient-JS i `views.mjs` ligger i template literals: skriv `\\n` for `\n` og `/\\n/g` for et regex – kontroller den genererede side (`new Function(script)` i test).
- Kopier fra EconAgent skal være byte for byte (`.gitattributes`: `econagent/** -text`, `test/fixtures/** -text`). Opdatér `econagent/KILDE.md` og antallet i hash-testen ved nye filer.
- `.gitignore` udelukker `*.csv/*.zip/*.xlsx/*.xls` – undtagelser for `econagent/EconStamdata` og `test/fixtures`.
- EconAgents testdata stopper på HF2 ved fuld konvertering (kendt fejl i EconAgent 2.6.8, B22) – brug "Kun finans" i tests.
- Kørselsmapper skal være unikke (to kørsler i samme sekund).
- PowerShell ≠ CMD i instruktioner til Jesper. Giv PowerShell-syntaks.

**Drift hos Jesper:** Kode i `F:\Convert` (NAS-share `gfinans`, ikke synkroniseret). `Opdater Convert.cmd` → `drift/opdater.ps1`: stop Convert, `git pull --ff-only`, `npm ci` ved behov, kør tests, rul tilbage ved fejl, start. Claude kan ikke åbne `F:\` eller `O:\` direkte; filer fra Jespers pc kommer via upload eller tilkoblet mappe. Tags kan ikke pushes fra Claudes miljø.

**Relaterede repos:** `revigray-agent/EconAgent` (gren `version/2.6.8` = grundlaget), `revigray-agent/regatt` (GRAY Rapport – forbillede for opbygning, layout, `logo.png`).

---

## 7. Testaftaler

| Aftale | Kunde | Brug |
|---|---|---|
| **2471807** | 002 Test | Tomt testregnskab med Nevolas input. Al skrivning testes her. 2025 netto er importeret (812 linjer), ikke bogført |
| 2465930 | 225 Nevola ApS | Rigtige data. Kun læsning/sammenligning |
| 2460110 | 349 | EconAgent-testkunde |
| 2465556 | 186 | EconAgent-testkunde |
