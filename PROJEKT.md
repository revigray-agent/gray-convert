# GRAY Convert – PROJEKT.md

Gældende kilde til krav, beslutninger, status, kendte fejl og seneste fungerende version (jf. projektinstruksen).

## 0. Status
| Version | Dato | Indhold | Testet |
|---|---|---|---|
| **v0.8.1** | 7.11.2026 | **Status på forsiden.** Kolonnen "Seneste kontrol" er erstattet af **"Status"**: den aktive konvertering og hvor langt den er (ikke kørt → prøvekørt → importeret med antal linjer → bilag lagt på, evt. antal bilag der kræver kontrol). Kontrollen før import står som lille linje under. Forsiden læser `Konverteringer-<aftale>.json` (eller ImportHistorik, hvis filen ikke findes) hos kunden og skriver intet dér. Rettet: stien i Programindstillinger viste `<kundemappe>GFinans<aftalenummer>` uden backslash. | Linux: 70/70 test (oversigt, forside, server læser uden at skrive) + browser. Afventer Windows. |
| **v0.8.0** | 7.11.2026 | **Konverteringer (B32).** Nyt trin 3 "Konvertering: periode og moms": periode vælges med knapper for årene i input, "Hele filen" eller "Anden periode", plus netto/brutto og omfang. Valget gemmes hos kunden i `Konverteringer-<aftale>.json` og bruges af prøvekonvertering, import og bilag (datofelterne er fjernet dér; serveren bruger altid den gemte konvertering). Status (prøvekørt, importeret, bilag) registreres på konverteringen; en importeret konvertering er låst – ny periode = "Ny konvertering". Tidligere importer i ImportHistorik bliver automatisk til låste konverteringer. Momskoder (trin 4) er kun et krav ved brutto. Trinene er nu 1 Forbindelse, 2 Kunde og input, 3 Konvertering, 4 MappingKilde og momskoder, 5 Klar i e-conomic, 6 Prøvekonvertering, 7 Import, 8 Bilag. | Linux: 69/69 test + browser (opret 2025 netto, ny 2026 brutto, momskrav skifter). **Windows 7.11.2026:** trin 3 viser den importerede "2025 netto" som låst. "Ny konvertering" er ikke afprøvet endnu. |
| **v0.7.0** | 7.11.2026 | **Bilag til kassekladden (trin 7).** EconAgents bilagsmotor (`core/bilag-v098`, 6 filer kopieret uændret, 50 i alt) kører i sandkasse med motorens egne hooks: tokens fra Convert (stdin) og bekræftelse fra siden. **Forbered bilag** (intet sendes): bilags-ZIP pakkes ud og kontrolleres, filer matches til bilagene i kladden 'EconAgent' (Documents API læses), kontrolrapport med status pr. bilag. **Læg bilag på** kræver aftalenummer og uændret liste over klare bilag; upload via Documents API (Plan A), motorens Plan B i brugerfladen kun ved LicenseIsReadOnly. **Bilagshistorik** (motorens checkpoint, så samme fil aldrig sendes igen) ligger hos kunden som `Bilagshistorik-<aftale>.json` og lægges tilbage efter hver kørsel – også ved fejl – kontrolleret mod den kopierede version. Bilagsrapport.xlsx/.csv og mapperne Bilag-til-manuel-behandling og Bilag-uden-mapping lægges i `output\Bilag` (tidligere indhold til `work\arkiv`). Input i sandkassen: Totalbackup og bilags-ZIP (hårdt link, ellers kopi) og finansposterne fra Totalbackup som Windows-1252 (B24). Kørselsmapper er nu unikke, også ved to kørsler i samme sekund. | Linux: 66/66 test (forbered, upload, genkørsel uden dobbelt-upload, ændret liste stopper) + UI med simuleret svar. Afventer første rigtige kørsel på 2471807 (2025). **Windows 7.11.2026, 2471807:** forbered bilag virker, 65 allerede lagt på, 43 uden for perioden, 34 fil uden mapping (mappen Bilag-uden-mapping har 28 filer; sandsynligvis fordi motoren kun kopierer identiske filer én gang – ikke kontrolleret). Jesper: nem adgang til kontrol. |
| **v0.6.1** | 7.11.2026 | **Forside i stil med GRAY Rapport:** GRAY Finans-logo (samme `logo.png`/`ikon.ico` som Rapport, i `public/`), ét bredt panel med søgefelt (Enter åbner ved ét hit eller et nyt aftalenummer), sortering ved klik på overskrift (huskes), knapperne "Adgang til e-conomic" og "⚙ Programindstillinger" som popup-vinduer, gul advarsel med knap, hvis adgang eller klientdata-mappe mangler. Firmanavn hentes automatisk (GET /self) for aftaler uden kendt navn. | Linux: 63/63 test + browser (popup, søgning, Enter). **Windows 7.11.2026:** forside og popups virker. |
| **v0.6.0** | 6.11.2026 | **Import til kassekladde (trin 6)** – første version, der skriver til e-conomic. Samme forløb og moduler som EconAgents `uniconta-import.mjs` (`journal-import-flow`, `economic-ui-import`, `browser-auth` kopieret uændret, 44 filer i alt). **Forbered import** (skriver intet): konvertering, fjernelse af tidligere importerede bilagsgrupper, importfil kontrolleret mod profilen Agent, dashboard-kontroller, konti, regnskabsår, kunder/leverandører og grupper, kladde præcis én gang og tom. MappingKilde, der skulle udfyldes, giver STOP. **Importér** kræver uændret plan (hash af alle linjer) og bekræftelse med aftalenummeret på siden. Edge åbner med Converts browserprofil (EconAgents `browserLauncher`-hook), import via profilen Agent, kladden bogføres aldrig, alle linjer verificeres via API. ImportHistorik gemmes i kundens aftalemappe som "påbegyndt" før browseren åbnes og igen efter verificeret import (kontrol mod den kopierede version). Tokens og agentlogin sendes til arbejdsprocessen via stdin og skrives ikke til disk. Status og log vises løbende på siden. **Kendt begrænsning:** et uafklaret importforsøg (fejl efter "påbegyndt") kan endnu ikke afsluttes fra Convert. | Linux: 63/63 test (inkl. at et browserstop efterlader "påbegyndt" hos kunden) + UI-gennemklik med simuleret svar. **Windows 7.11.2026, første rigtige import:** 2471807, 01-01-2025–31-12-2025, fuld, netto: 812 kladdelinjer (737 finans, 49 leverandørfakturaer, 26 leverandørbetalinger), 630.940,91 / 630.940,91, importeret via profilen Agent, verificeret via API, ImportHistorik gemt i aftalemappen. Jesper: "812 poster er kommet i econ". |
| **v0.5.2** | 6.11.2026 | **Kopiér sti og Vis i mappe.** Importfiler (Stamdata til e-conomic), prøvekonverteringens importfil og log vises med fuld sti som tekst og knapperne "Kopiér sti", "Vis i mappe" (Stifinder med filen markeret, `explorer.exe /select`) og "Åbn". Alle "Åbn"-knapper for mapper og MappingKilde har "Kopiér sti" ved siden af. Formål: ved upload i e-conomic indsættes stien i feltet Filnavn. | Linux: 60/60 test + browser (kopi til udklipsholder virker). Afventer Windows. |
| **v0.5.1** | 6.11.2026 | **Kunder, leverandører, konti og betalingsbetingelser i trin 4** (B29). Knappen "Kontrollér kunder, leverandører og betalingsbetingelser" kører EconAgents dashboard (`conversion-dashboard.mjs`, samme forløb som EconAgents `main`) i sandkasse: Convert læser de 9 samlinger fra e-conomic (GET) og giver dem til motoren som fil (slettes efter kørslen). Resultat på siden: mangler pr. område med Problem/Det skal du gøre, lister og knapper til filerne. **Filer i kundens `output\Stamdata til e-conomic`:** Dashboard.xlsx og EconAgents importfiler (leverandører, kunder, kontoplan, sumkonti, kontaktpersoner). Tidligere indhold i mappen flyttes til `work\arkiv\stamdata-<tid>` (intet slettes). Seneste resultat vises ved sideindlæsning. Excel-vagten dækker nu også `Export-PreviewWorkbook.ps1` og `Read-AccountImportTemplate.ps1`. 5 EconAgent-filer kopieret uændret (41 i alt). Kører med fuld konvertering, netto, hele filen. | Linux: 60/60 test + browser-gennemklik (ingen JS-fejl). **Windows 6.11.2026:** guiden virker ("super lækkert"). Prøvekonvertering af hele filen på 2471807: 1061 kildelinjer → 1048 kladdelinjer (917 finans, 83 leverandørfakturaer, 48 leverandørbetalinger), balancerer (814.878,74), 41 konti uden afvigelser. |
| **v0.5.0** | 6.11.2026 | **Ny aftaleside som guide** i den rækkefølge, arbejdet foregår: 1 Forbindelse, 2 Kunde og Uniconta-input, 3 MappingKilde og momskoder, 4 Klar i e-conomic?, 5 Prøvekonvertering, 6 Import (kommer i v0.4c). Trin 1–4 kontrolleres automatisk ved åbning (kun læsning). Hvert trin har status ✅/⚠️/❌, og fejl vises som **Problem – Det skal du gøre – knap til løsningen**. **Åbn mappe/fil** (`src/aaben.mjs`): Convert åbner Stifinder/Excel på pc'en; kun stier inden for aftalemappen. **Momskoder vælges på siden** fra e-conomics liste og gemmes i MappingKilde/Moms med EconAgents `applyMappingOperations` (mode manual, kontrol mod e-conomic før gem, sandkasse + `.previous`). Trin 4 viser regnskabsår (manglende periode), konti, momskoder på nye konti og kassekladde; kunder/leverandører kommer i v0.5.1. **Forsiden** viser firmanavn og seneste kontrolstatus pr. aftale. Diagnoseværktøjer er flyttet til "Værktøjer" nederst. | Linux: 59/59 test + gennemklikket i Chromium mod falsk e-conomic (ingen JS-fejl). **Windows 6.11.2026:** Jesper: "det virkede meget bedre". |
| **v0.4.3** | 6.11.2026 | **Kontrol før import viser brutto-krav for moms:** ny kolonne "Brutto (MappingKilde)" og fund "Moms (brutto)", når en momskode på linjerne mangler EconomicVærdi i MappingKilde/Moms (eller værdien ikke findes i e-conomic). Motoren kræver ved BRUTTO altid en valgt værdi, også når koden findes i e-conomic (`gross-vat.mjs`), mens EconAgents `resolveVat` godkender samme kode – kontrollen svarer nu til motoren. **Kort fejltekst:** motorens lange liste (ét bilag pr. punkt) samles pr. årsag med antal og eksempler (`src/fejltekst.mjs`); den fulde tekst står i `koersel.log` og `resultat.json` (`fejlFuld`). Fundet på 2471807 ved brutto 2025: EUv, EUy, I25 og U25 manglede EconomicVærdi. | Linux: 55/55 test. Afventer Windows. |
| **v0.4.2** | 6.11.2026 | **Nemmere datoindtastning** i prøvekonverteringen (`src/dato.mjs`): dansk dag-måned-år, fx `010125`, `01012025`, `1/1-25`, `1-1-25`, `1.1.25`, `1/1/2025` og `2025-01-01`; tocifret år = 20xx. Feltet rettes til `01-01-2025`, og datoen vises skrevet ud. Ukendte datoer og datoer uden år afvises (rødt felt), der gættes ikke. Samme funktion bruges i browser og på server. **Melding ved samtidig kørsel** siger nu, hvad der kører (prøvekonvertering eller udfyldning af MappingKilde). Hurtigknapper for regnskabsår afventer svar om Nevolas regnskabsår. | Linux: 52/52 test. Afventer Windows. |
| **v0.4.1** | 6.11.2026 | **Opret MappingKilde fra Uniconta** (ny knap under Kontrol før import). Kører EconAgents eget trin (`loadUnicontaMasterdata` → `resolveDefaultGroups` → `seedAgreementMappingSource`) i en sandkasse (`work\mappingkilde\<kørsel>`). Først når motoren har gemt og kontrolleret arket, lægges det i kundens aftalemappe (EconAgents `publishFile`: tidligere fil som `.previous`, kun tomme felter udfyldes). **Excel-vagt** (`src/excel-vagt.mjs`) for EconAgents Excel-trin (`Update-MappingWorkbook.ps1`) i både prøvekonvertering og MappingKilde: tidsgrænse 15 min i stedet for EconAgents 2 min, Excel-processer startet under kaldet lukkes ved fejl eller hvis de hænger, og en tidsgrænse meldes som tidsgrænse. EconAgents kode er uændret (spawnSync erstattes kun i arbejdsprocessen via Node `syncBuiltinESMExports`). | Linux: 47/47 test (heraf 4 for vagten og 2 for MappingKilde). **Windows 6.11.2026, 2471807 (kunde 002 Test, Nevolas input):** MappingKilde oprettet i aftalemappen. Prøvekonvertering 2025-01-01–2025-12-31, fuld, netto: 819 kildelinjer → 812 kladdelinjer (737 finans, 49 leverandørfakturaer, 26 leverandørbetalinger), balancerer (630.940,91), 38 konti uden afvigelser, 2 kreditorer, ingen bilagsgruppe delt af årsskiftet. |
| **v0.4.0** | 6.11.2026 | **Prøvekonvertering uden skrivning** (v0.4a). EconAgents konverteringsmotor (`conversion-engine` m.fl., 14 filer) er kopieret uændret. Motoren kører i en separat proces for hver kørsel med valg som miljøvariabler (aftale, periode, omfang, netto/brutto), præcis som EconAgents menu. Den arbejder i en **sandkasse** (`work\proevekonvertering\<kørsel>`) med kopier af MappingKilde og ImportHistorik og programmets standarder. Kundens egne filer bliver kun læst, og det kontrolleres efter kørslen, at de er uændrede. Resultat: kladdelinjer pr. type, balance, **afstemning kilde → resultat pr. e-conomic-konto** (ved brutto efter samme momsregel som EconAgents egen momstest), og EconAgents egen historikkontrol (`inspectImportHistory`): hvor mange linjer der er identiske med tidligere import, hvor mange er nye, og forskelle. Importfilen dannes i sandkassen til gennemsyn. Intet sendes til e-conomic. **Omlægning:** EconAgent-koden ligger nu som i EconAgent, `econagent\Program` og `econagent\EconStamdata` (B26), så motorens egne stier finder standarderne uden ændringer. | Linux: 41/41 test, heraf 5 nye med EconAgents anonymiserede testdata (2707 linjer netto, 1528 → 1160 brutto 2026 som EconAgents egen test, afstemning 0 afvigelser). **Windows 6.11.2026, Nevola 2465930, 2026, fuld, brutto:** 242 kildelinjer → 290 kladdelinjer (234 finans, 34 leverandørfakturaer, 22 leverandørbetalinger), balancerer (278.653,21), afstemning 15 konti uden afvigelser, alle 290 linjer (136 bilagsgrupper) identiske med ImportHistorik, 0 nye, 0 forskelle, kundens filer uændrede. **Paritet med EconAgent bekræftet.** |
| **v0.3.3** | 6.11.2026 | **Efterkontrol af kladde** som EconAgents [5] → [1]: den seneste import (eller et uafklaret forsøg) i ImportHistorik skal findes præcist i kladden 'EconAgent' (dato, bilag, type, konto, beløb og tekst), og linjer fra andre registrerede importer accepteres. Bruger EconAgents `journal-verification`, `fingerprintRow` og `assertDkkEntries` uændret. Convert skriver aldrig i ImportHistorik under kontrollen. Knap til at kopiere EconAgents ImportHistorik én gang (kontrolleres før kopiering, overskriver aldrig). Den grove sammenligning er omdøbt og forsynet med en advarsel. | 36 automatiske tests bestået (Linux). **Afprøvet på Windows 6.11.2026 mod 2465930: ImportHistorik kopieret fra EconAgent, efterkontrol OK (Jesper: "den er ok") – samme resultat som EconAgent.** |
| **v0.3.2** | 6.11.2026 | **Diagnose** (kun læsning). **Bilagsdiagnose pr. år:** linjer og bilag med fysisk reference, referencer der findes og mangler som fil i bilags-ZIP'en, tvetydige koblinger, filer uden postering og filer uden nummer. Bruger bilagsmotorens egen kobling (`buildAttachmentMap`) og filnavnsregel (`physicalRef`). **Kladden mod Uniconta:** kassekladden 'EconAgent' sammenlignes med Uniconta bilag for bilag (antal linjer og debetbeløb) for de år, der findes i kladden. Viser ens, beløbsforskel, kun i kladden og kun i Uniconta. Begge logges i `work\diagnose`. `Opdater Convert.cmd` genstarter nu også, når der ikke er en ny version. | 31 automatiske tests bestået (Linux). **Afprøvet på Windows 6.11.2026 mod 2465930 (Nevola).** Bilagsdiagnose: ny bilags-ZIP med 142 filer. 2025: 70 af 70 referencer findes som fil (5 tvetydige). 2026: 38 af 38 findes. 34 filer har ingen postering. Kladde mod Uniconta: 23 bilag ens, 57 afviger, og bilag 0 (15 primolinjer) findes kun i Uniconta. **Kendt begrænsning:** sammenligning af debetbeløb pr. bilag virker ikke for bilag med debitor/kreditor. EconAgents reskontrokonvertering ændrer linjer og fortegn (betalinger: 2 linjer bliver til 4 og debet ×2; fakturaer med moms: debet ×1,6). Skal erstattes af EconAgents rigtige efterkontrol (konvertering + journal-verification). |
| **v0.3.1** | 6.11.2026 | `Opdater Convert.cmd` (+ `drift\opdater.ps1`): stopper Convert (via `/api/stop`, ellers processen på porten), henter nyeste version fra GitHub (kun ren fremadopdatering, stopper ved lokale ændringer), installerer pakker ved behov, kører testene og starter Convert. Fejler testene, rulles tilbage til forrige version, og den startes. Ny endpoint `POST /api/stop` (kun fra denne maskine). | 26 automatiske tests bestået (Linux). **`opdater.ps1` er ikke kørt eller syntakskontrolleret med PowerShell, kun gennemlæst.** |
| **v0.3.0** | 6.11.2026 | **Kontrol før import** (kun læsning): konti med bevægelser og tilhørende sum- og overskriftskonti mod e-conomic, momskoder (STOP, når en kode ligger på en konto, der skal oprettes; KONTROLLÉR, når en kode på linjerne kun har betydning ved BRUTTO), kassekladden 'EconAgent' (skal findes præcis én gang; en kladde med indhold giver KONTROLLÉR) og regnskabsår, der skal dække alle datoer. Status KLAR/KONTROLLÉR/STOP. MappingKilde i aftalemappen bruges (fanerne Konti og Moms), og dubletter giver STOP. Knap til at kopiere EconAgents MappingKilde én gang (overskriver aldrig). Resultatet logges i `work\kontrol`. EconAgent-moduler genbrugt uændret: account-selection, vat-policy, xlsx-read, economic-readonly. | 25 automatiske tests bestået (Linux, falsk e-conomic). **Afprøvet på Windows mod rigtig e-conomic 6.11.2026, aftale 2465930 (Nevola ApS, kundenr. 225), som v0.3.1:** MappingKilde kopieret fra EconAgent (240 konti, 7 momskoder). 1.076 poster, 43 konti med bevægelser (77 inkl. sum/overskrift), ingen manglende konti. Momskoder: EUv→IVEU og EUy→IYEU mappet, I25 og U25 findes. Regnskabsår 2025 og 2026 findes. Status KONTROLLÉR: kladden 'EconAgent' (nr. 8) indeholder 290 linjer. |
| **v0.2.0** | 6.11.2026 | Kundenummer indtastes første gang og gemmes (B23). Kundemappen findes i klientdata-mappen ud fra "<nr> <navn>", og ingen eller flere træf giver STOP (B11). `GFinans\<aftale>` oprettes med input, output og work samt `GRAY-Convert-Kunde.json` (B3, B12). Klientdata-mappen angives under Indstillinger. **Læs Uniconta-input** med EconAgents egne moduler, kopieret uændret til `econagent\` (se `econagent/KILDE.md`). Viser Totalbackup, firma i Uniconta, antal poster, bilag og konti, periode, debet/kredit/difference og fysiske bilag. Finansposterne dannes i `work\backup-finance` som i EconAgent. **Ingen kontakt til e-conomic i de nye funktioner.** | 19 automatiske tests bestået (Linux). **Afprøvet på Windows 6.11.2026 med rigtige Uniconta-filer (Nevola ApS, lagt i input for 2471807 / kundenr. 002):** 1.076 poster, 389 bilag, 43 konti, periode 2025-05-01 til 2026-05-18, debet = kredit = 945.703,31 (difference 0,00), 135 fysiske bilag (pdf). Kundemappe fundet, og aftalemapper oprettet. Tallene er ikke sammenlignet med EconAgents dashboard. |
| **v0.1.0** | 6.11.2026 | Forside med aftalevalg. Engangskopi af adgangen fra EconAgent (login, AppSecretToken, aftaletokens). Hent token med agentbrugeren (EconAgents loginflow). Kontrol mod `GET /self` og visning af firmanavn. Krypteret lager og låsefil som GRAY Rapport. **Ingen skrivning til regnskabsdata.** Eneste ændring i e-conomic: "Hent token" kan give appen EconAgent adgang til en aftale, præcis som EconAgent gør. | 11 automatiske tests bestået (Linux, falsk e-conomic). **Afprøvet på Windows mod rigtig e-conomic 6.11.2026 (Jesper, gray-t16, kørt fra `F:\Convert`):** adgang hentet fra EconAgent (login, AppSecretToken og 3/3 aftaletokens kontrolleret: 2460110, 2465556, 2465930). Token hentet med agentbrugeren til testaftale 2471807 (appen EconAgent fik adgang, tokenet blev kontrolleret mod `/self` og gemt). |

**Seneste fungerende version:** v0.8.0 (commit `acd4f2b`), afprøvet på Windows 7.11.2026 (forside, bilag, trin 3 med importeret konvertering). v0.6.0 (commit `96b2ac8`): første rigtige import 7.11.2026 på 2471807. v0.4.0 afprøvet mod Nevola 2465930 (paritet). v0.3.0 afprøvet mod 2465930 (som v0.3.1).

**Kendte fejl:** ingen kendte i Convert. **Fundet 6.11.2026 (EconAgent 2.6.8, `mapping-store.mjs`):** Udfyldning af en tom MappingKilde via Excel har 2 minutters tidsgrænse. For en ny aftale (2471807 med Nevolas data) blev den overskredet; PowerShell blev stoppet, men Excel blev hængende med den midlertidige fil åben, og oprydningen gav "EPERM, Permission denied", som skjulte den egentlige fejl. Løst i Convert med Excel-vagten (v0.4.1). Om EconAgent 2.6.8, se afsnit 4a.

**Observation (bilag, 6.11.2026):** Bilagsmotoren i EconAgent (`archive.mjs` `inspectInputs` og `source-csv.mjs`) kræver præcis én posterings-CSV i input, eksporteret fra Uniconta i Windows-1252. Den bruger **ikke** finansposterne fra Totalbackup. Ligger der en gammel CSV (fx kun 2025) i input, findes 2026-referencerne ikke. **Verificeret 6.11.2026:** EconAgent 2.6.8 [3] BILAG for 2465930 stopper med "Input skal have praecis 1 postering-CSV. Fandt 0". Det er årsagen til, at bilagene til 2026 ikke blev tilknyttet. Finansposterne fra Totalbackup er UTF-8 og kan ikke læses direkte af bilagsmotoren. Convert laver derfor en Windows-1252-kopi til diagnosen.

**Afklaret 6.11.2026:** EconAgents efterkontrol (2.6.8, [5] → [1]) for 2465930 gav KLADDEKONTROL-SUCCES: de 290 linjer i kladden 'EconAgent' svarer til importplanen (heraf 172 linjer fra tidligere verificerede importer). Kladden beholdes.

**Bilag til Nevola 2026 (6.11.2026, EconAgent 2.6.8 [3] BILAG med posterings-CSV fra Uniconta):** 38 UPLOAD OK, 70 uden for perioden (2025) og 34 filer uden mapping. Det er de samme 34, som Converts bilagsdiagnose viste. Heraf er ref. 132–164 dokumenter dateret juni–oktober 2026, altså efter sidste postering i Totalbackup (18.5.2026). De er formentlig endnu ikke bogført i Uniconta. Ref. 33 ("Samlet Betaling faktura") er ikke afklaret. Diagnosen i Convert og EconAgents bilagsmotor gav samme resultat.

**Næste skridt (7.11.2026):**
1. Afprøv v0.8.1 på Windows (statuskolonnen på forsiden). Ny konvertering i trin 3 afprøves med 2026 brutto (punkt 4).
2. Bilag til 2025 på 2471807 (trin 8, konverteringen "2025 netto" fra ImportHistorik).
3. Jesper bogfører 2025 i e-conomic.
4. Ny konvertering "2026 brutto": momskoder (EUv, EUy, I25, U25) vælges i trin 4, regnskabsår 2026 skal findes, import (trin 7) og bilag (trin 8).
5. Derefter (rækkefølge aftales): afslutning af uafklarede importforsøg, oprydningsknap (B27), flere kilder og C5 (B31).

**Kendt (EconAgent 2.6.8):** EconAgents egne testdata stopper på HF2 ved fuld konvertering (`Kildekonto 6830 afviger fra samlekonto for Debitor 2`). Det er også tilfældet i EconAgent selv (se EconAgents VERSIONSLOG, test ikke godkendt). Converts test bruger derfor "Kun finans" til tal og fuld konvertering til at vise, at et STOP fra motoren vises korrekt. Fuld konvertering afprøves på Nevolas rigtige data.

**Kendt begrænsning:** Versionsmærker (tags) kan ikke lægges på GitHub fra Claudes miljø. Mærket `v0.1.0` mangler derfor på GitHub.

## 1. Grundlag

| Kilde | Læst? | Bemærkning |
|---|---|---|
| GitHub `revigray-agent/EconAgent`, `main` @ `442b3df` | Ja | = **EconAgent v2.6.3** (6.10.2026). 90 filer. |
| GitHub `revigray-agent/EconAgent`, gren `version/2.6.8` @ `4aebf63` | Ja | = **EconAgent v2.6.8**, overført byte for byte fra den installerede version, inkl. `EconAgent-Convert.xlsx` og `Importformat-Master.json`. Ingen tag, da testene ikke er godkendt. |
| Overdragelse v0.8 (Docker-webspor) | Ja | Kun dokumentation, ingen kode. |
| GitHub `revigray-agent/regatt`, `main` @ `0018b70` | Ja | = **GRAY Rapport v0.14.3** (5.11.2026). |

**Konsekvens:** Afsnit 4–6 er skrevet ud fra v2.6.3. Ændringerne i 2.6.8 står i afsnit 4a. 2.6.8 er grundlaget for Convert.

## 2. Formål
GRAY Convert er konverteringsmotoren i GRAY Finans (Uniconta → e-conomic: finans, reskontro, stamdata-filer og fysiske bilag), lavet som en lokal webapp. Convert afløser EconAgent, som kører videre, indtil Convert kan det samme.

## 3. Arkitektur (følger GRAY Rapport)
- **Standalone på Windows, uden Docker.** Hele login- og tokenflowet i EconAgent kører allerede på Windows (Edge + PowerShell + Playwright). GRAY Rapport har allerede kopieret det flow (`src/economic-browser.mjs`).
- **Driftsmodel som GRAY Rapport v0.11–v0.14:**
  - Programmet kører på én Windows-maskine ad gangen, direkte fra `F:\Convert` (B20).
  - Som standard lytter det kun på maskinen selv (`127.0.0.1`).
  - Slås **Netværk** til i Programindstillinger, kan andre pc'er bruge det i browseren. Login med egne brugere kræves så.
  - En låsefil sikrer, at programmet kun kører ét sted ad gangen (som `src/laas.js` i Rapport).
- **Pakke og drift som Rapport:**
  - `drift\lav-zip.cmd` laver en ren pakke uden kundedata.
  - `drift\lav-flytbar.cmd` lægger Node i programmappen.
  - Genveje, autostart og Start/Stop/Genstart.
  - `gem-github.ps1` committer og pusher, når testene er godkendt.
- Egen port (forslag 3071; Rapport bruger 3070).
- Brugermodul: genbrug Rapports model (`src/bruger.js`), så et senere fælles GRAY Finans-brugermodul ikke blokeres.
- Krav til maskinen: Windows, PowerShell 5.1, Microsoft Edge og Excel.
- Ingen faste stier i programmet. Datarod og andre stier står i Programindstillinger.
- Browserprofilen til Edge ligger lokalt på hver pc (`%LOCALAPPDATA%\GRAY\Convert\browser`, én profil til agentbrugeren som i GRAY Rapport).
- Teknisk: EconAgents genbrugte moduler er ESM (`.mjs`), og Rapport er CommonJS. Forslag: Convert skrives i ESM, så EconAgent-koden kan genbruges uændret. Rapports løsninger kopieres og tilpasses.

## 4. Det, der virker i EconAgent og skal med

| # | Funktion | Filer i v2.6.3 | Bemærkning |
|---|---|---|---|
| 1 | Aftalevalg, aftalemapper (`input`/`work`/`output`, MappingKilde, ImportHistorik) | `src/paths.mjs`, `src/agent-data.mjs` | Mappestrukturen skal afklares (se spørgsmål 3). |
| 2 | Login som agentbruger, hentning af AgreementGrantToken, `/self`-kontrol | `src/auth.mjs`, `core/browser-auth.mjs`, `core/economic-api.mjs`, `auth/*.ps1` | Genbruges uændret. Det er kernen i "agenten tilgår selv e-conomic". |
| 3 | Krypteret lager (app-token, login, token pr. aftale) | `auth/Portable-SecretCommon.ps1` m.fl. | Format: `secrets\auth.portable.json`, `secrets\agreements\<aftale>.portable.json`, `secrets\portable.key`. Læser også gamle DPAPI-filer. |
| 4 | Uniconta-indlæsning (Totalbackup-ZIP, GLTrans, reskontro) | `UnicontaImport/uniconta-parser.mjs`, `reskontro-converter.mjs`, `src/zip-read.mjs` | |
| 5 | NETTO/BRUTTO, momsmapping (EUv→IVEU, EUy→IYEU, U→U25, I→I25) | `UnicontaImport/gross-vat.mjs` | |
| 6 | Dashboard/kontrol før import | `src/conversion-dashboard.mjs`, `UnicontaImport/Export-PreviewWorkbook.ps1` | Kontrollogikken genbruges. Visningen flyttes til web. |
| 7 | MappingKilde og gemte mappings (konti, betalingsbetingelser) | `src/mapping-store.mjs`, `src/import-dashboard-mappings.mjs`, `Update-MappingWorkbook.ps1` | |
| 8 | Stamdata-importfiler (kunder, leverandører, kontakter, kontoplan) | `src/masterdata-export.mjs` | Laver kun filer. Ingen skrivning til e-conomic. |
| 9 | Finansimport til kladde (stop hvis profilen ikke er **Agent**, eller hvis kladden ikke er tom) | `src/uniconta-import.mjs`, `core/economic-ui-import.mjs` | |
| 10 | Efterkontrol af kladden via API | `src/journal-verification.mjs` | |
| 11 | ImportHistorik og tilbagekaldelse af periode | `src/import-history.mjs`, `src/uniconta-import.mjs` | Tilbagekaldelse ændrer kun historikken, intet i e-conomic. |
| 12 | Bilagsmotor (deterministisk match, idempotens, checkpoints, Bilagsrapport.xlsx) | `core/bilag-v098/*`, `src/uniconta-attachments.mjs` | Er markeret som beskyttet (`tests/fixtures/protected-engine-sha256.json`). Ændres ikke. |
| 13 | STATUS.txt, oprydning, lokal kontrol uden e-conomic | `src/status-report.mjs`, `src/cleanup.mjs`, `src/offline-check.mjs` | |
| 14 | Testsuite (9 testfiler) | `tests/*` | Jeg har ikke kørt den. Ifølge versionsloggen var den grøn på v2.6.3. |

## 4a. Ændringer fra 2.6.3 til 2.6.8 (kodesammenligning, linjeskift ignoreret)
**Uændret:**
- Login og token: `auth\*.ps1` og `auth.mjs`. `browser-auth.mjs` har kun fået en ny vinduesstørrelse.
- Bilagsmotoren (`core\bilag-v098\*`).
- Bilag via Documents API og plan B.

**Nyt og ændret:**
| Område | Hvad | Filer |
|---|---|---|
| Fælles standarddefinitioner | `EconStamdata\EconAgent-Convert.xlsx` er nu den **eneste** kilde til kontotyper, nøgletalskoder, kontotype- og nøgletalsmapping og standardkontoplan. Manglende faner giver STOP. | `src/convert-master.mjs`, `account-type-master.mjs`, `master-status.mjs` |
| Importprofil Agent | Kolonnemappingen læses nu fra `EconStamdata\Importformat-Master.json` (skemaversion 2), ikke fra koden. Momskode er altid mappet til kolonne 10 (tom ved NETTO). Import-CSV'en valideres mod masteren før upload. | `src/import-master.mjs`, `core/economic-ui-import.mjs` |
| Omfang og valuta | Valg mellem "Finans + debitorer + kreditorer" og "Kun finans". Kun DKK. Supplering er udtrykkelige, balancerede omposteringer, der aldrig sletter noget. | `conversion-options.mjs`, `conversion-plan.mjs`, `conversion-scope.mjs`, `conversion-engine.mjs` |
| Supplerende import | Import til en kladde, der ikke er tom, er tilladt for rækker markeret som SUPPLERING. Eksisterende linjer kontrolleres mod historikken. Andre imports kræver stadig en tom kladde. | `supplement-guard.mjs`, `journal-import-flow.mjs` |
| Finans fra Totalbackup | Finans-CSV dannes internt fra Totalbackup-ZIP'en (ingen separat finansfil). | `UnicontaImport/backup-finance.mjs` |
| Reskontro | Deterministisk debitor/kreditor-konvertering og afstemning mod samlekonti. | `reskontro-hf1.mjs`, `reskontro-hf2.mjs`, `reskontro-coverage.mjs` |
| Kontoplan og moms | Kontoplan vælges ud fra faktiske bevægelser. Live momskoder fra e-conomic har forrang. | `account-selection.mjs`, `vat-policy.mjs` |
| C5 | Moduler findes (`C5Import\src\*`), men er på pause. | – |
| Bekræftelser | Aftalenummeret skrives (uden "JA") for at bekræfte. | `uniconta-import.mjs` |

**Teststatus 2.6.8 (Linux, 6.11.2026, alle filer på plads): 91 bestået, 13 fejlet, 5 sprunget over (109 i alt)**
Fejlene er uoverensstemmelser i selve 2.6.8, ikke manglende filer:
- **Versionsnummer:** `START-ECONAGENT.cmd` viser stadig "EconAgent v2.6.3" (test 109).
- **Beskyttet hash:** `core\economic-ui-import.mjs` er ændret i 2.6.8, men den gemte kontrolværdi er ikke opdateret (test 27).
- **Bekræftelse:** Testen forventer "JA <aftale>", mens koden nu kun beder om aftalenummeret (test 38).
- **Reskontro og Totalbackup:** HF2-reglen stopper på testdataene ("Kildekonto 6830 afviger fra samlekonto for Debitor 2"). Det påvirker baseline-sammenligningen af de 2.707 linjer, dashboard- og kontoplantests samt API-efterkontrollen (test 34–36, 85, 89–91, 93).
- **Moms og testdata:** `vat.test.mjs` og testen "fixtures indeholder ingen kundedata" (test 95) fejler. Årsagen er ikke undersøgt.
- **Vurdering:** Koden i 2.6.8 er udviklet videre (HF2, supplering, importmaster), mens testene og testdataene ikke er fulgt med. Det skal afklares, før Convert overtager logikken, især reskontrodelen.

## 5. Det, der ikke skal med
- **Konsolmenuen** (`econagent-menu.mjs`, `console-ui.mjs`, `history-menu.mjs`, `date-input.mjs`) og de fleste `START-*.cmd`. De erstattes af web-UI. Logikken bag menupunkterne genbruges.
- **`setup/Copy-BaselineAccess.ps1`.** Den kopierer secrets fra `..\EconAgent` og forudsætter en fast relativ placering. Den erstattes af en aftalt engangsmigrering.
- **`expectedAgreement: 2460110`** hårdkodet i `config/settings.json`. Aftalen vælges altid aktivt.
- **Docker v0.8-sporet**: compose, `forbind-e-conomic.sh` med manuel tokenindtastning, `DEV_NO_LOGIN` og secrets-mount. Videreføres ikke.
- **C5** (på pause; modulerne findes i 2.6.8, men tages ikke med i Convert v1).
- Testdata og fixtures med kundedata.

## 6. e-conomic: API eller Playwright

| Handling | Metode | Læs/skriv | Fil |
|---|---|---|---|
| Login i Admin Central og valg af aftale | Playwright (Edge, fast browserprofil) | – | `core/browser-auth.mjs` |
| Godkend app på aftale og hent AgreementGrantToken | Playwright | **Skriver** (giver appen adgang) | `core/browser-auth.mjs` |
| `GET /self` (kontrol af aftalenummer) | REST | Læs | `core/economic-api.mjs` |
| Konti, regnskabsår, kladder, kunder, leverandører, grupper, betalingsbetingelser, momskoder | REST GET | Læs | `src/uniconta-import.mjs` |
| Kladdeposter og bilag før og efter import | REST GET `/journals/{n}/entries`, `/vouchers` | Læs | `src/uniconta-import.mjs`, `runner.mjs` |
| Bogførte poster pr. regnskabsår (kontrol ved tilbagekaldelse) | REST GET | Læs | `src/uniconta-import.mjs` |
| **Finansimport til kladde** (CSV-upload, profil Agent, kolonnemapping, "Importer") | **Playwright** | **Skriver** | `core/economic-ui-import.mjs` |
| **Bilag, plan A**: `POST AttachedDocuments` (Documents API v4.0.1, med Idempotency-Key) | **REST** | **Skriver** | `core/bilag-v098/documents.mjs` |
| **Bilag, plan B** (kun ved `LicenseIsReadOnly`): upload i kladden med backend-bekræftelse | **Playwright** | **Skriver** | `core/bilag-v098/planb.mjs` |
| Kontrol af tilknyttede bilag | REST GET (Documents API) | Læs | `documents.mjs` |
| Stamdata (konti, kunder, leverandører) | Ingen. Der laves kun importfiler. | – | `masterdata-export.mjs` |
| Bogføring | Ingen | – | – |

Den eneste skrivning via REST-API er altså bilag. Finansimporten sker i brugerfladen.

## 7. Observationer, som kræver beslutning
1. **Browserprofilen ligger i dag på O:.** Den ligger i `AgentData\<aftale>\work\edge-agent-profile`, som synkroniseres via Synology Drive. Projektreglen siger lokalt på maskinen. Forslag: `%LOCALAPPDATA%\GRAY\Convert\browser\<aftale>`.
2. **Nøglen ligger ved siden af de krypterede filer.** `portable.key` ligger i samme `secrets`-mappe. Alle, der kan læse mappen, kan altså dekryptere. Det opfylder formelt "krypteret", men beskyttelsen er reelt lav.
3. **Mappestrukturen er ikke ens i kilderne.** v2.6.3 bruger `<installation>\AgentData\<aftale>`, mens overdragelsen siger `O:\Agent\EconAgent\<aftale>` uden `AgentData`.
4. **Edge-stien er hårdkodet** (`C:\Program Files...\msedge.exe`). Det er acceptabelt på Windows, men skal stå som maskinkrav.

## 8. Åbne spørgsmål fra udkast 1 (alle besvaret – se afsnit 9)
1. **2.6.8:** Må jeg læse `O:\EconAgent`? Ellers kan du skubbe 2.6.8 til GitHub. Jeg skal sammenligne med 2.6.3, før noget genbruges.
2. **GRAY Rapport:** Giv adgang til `regatt` på GitHub eller til mappen `O:\GFinans\Rapport`.
3. **Kundedata:** Skal Convert bruge de samme aftalemapper som EconAgent, eller egne? Samme mapper giver risiko for, at begge programmer skriver i samme ImportHistorik. Mit forslag er egne mapper og en skrivebeskyttet læsning af EconAgents historik.
4. **Secrets:** Mit forslag er, at Convert kopierer EconAgents app-token, login og aftaletokens én gang til sit eget lokale lager. Så røres EconAgent ikke. Er det OK?
5. **Kryptering:** Portable nøgle (virker på flere maskiner, svag beskyttelse) eller Windows DPAPI (bundet til din Windows-bruger, stærkere, men skal sættes op pr. maskine)? Jeg anbefaler DPAPI, fordi browserprofilen alligevel er lokal pr. maskine.
6. **Finansimport:** Skal den fortsætte via brugerfladen som i dag? Jeg anbefaler ja til v1 og at vurdere REST senere som en separat forbedring.
7. **Testaftale:** Hvilken aftale? `settings.json` siger 2460110, overdragelsen nævner 2465930.
8. **Docker v0.8 på NAS'en:** Skal den blot stå urørt? Det anbefaler jeg. Sletning tager vi stilling til senere.
9. **Excel:** Er det OK, at Convert kræver Excel på maskinen? Alternativet er at skrive arbejdsbøger direkte fra Node. Det betyder ny kode i noget, der virker i dag.
10. **GitHub-repo `gray-convert`:** Det findes ikke i den adgang, jeg har. Skal det oprettes, og findes `F:\Convert` allerede?

## 9. Beslutninger (6.11.2026)

| # | Emne | Beslutning |
|---|---|---|
| B1 | EconAgent 2.6.8 | Lagt på GitHub-grenen `version/2.6.8` (6.11.2026). 2.6.8 er grundlaget for Convert. `main` er uændret (v2.6.3). |
| B2 | GRAY Rapport | Claude får adgang via GitHub (`revigray-agent/regatt`). |
| B3 | Kundedata | `O:\klientdata\<kunde>\GFinans\<aftalenummer>\` med `input\`, `output\` og `work\` (samme opbygning som EconAgent). `MappingKilde-<aftale>.xlsx`, `ImportHistorik-<aftale>.json` og kundeoplysninger ligger direkte i aftalemappen. Datarod (`O:\klientdata`) står i konfigurationen og er ikke hårdkodet. |
| B4 | Secrets | Convert kopierer én gang EconAgents app-token, agentlogin og aftaletokens til sit eget lokale lager. EconAgent røres ikke. |
| B5 | Kryptering | Som GRAY Rapport (`src/hemmelig.js`): AES-256-GCM med en nøgle i `secrets` i programmappen `F:\Convert`, uden PowerShell. `secrets` må aldrig ligge på O: eller i Git. Er forsvarligt, så længe kun Jesper har adgang til sharet `gfinans` (se B21). |
| B6 | Finansimport | Fortsætter via brugerfladen (Playwright) som i EconAgent. REST vurderes senere som en separat forbedring. Web-UI laves i samme stil som GRAY Rapport. |
| B7 | Docker v0.8 på NAS | Står urørt. Sletning besluttes senere. |
| B8 | Excel | Excel er et krav på maskinen. Excel-COM-scripts genbruges uændret. |
| B9 | GitHub | `revigray-agent/gray-convert` oprettes (privat). |
| B10 | Udviklingsmappe | `F:\Convert` findes. |
| B11 | Kundemappe | Findes ud fra kundenummer + mellemrum i starten af mappenavnet. Tre cifre er normalen, men andre numre accepteres. Ingen eller flere træf giver STOP. |
| B12 | Oprettelse af mapper | Convert opretter aldrig kundemappen. Den opretter kun `GFinans\<aftalenummer>` med undermapper, når de mangler. |
| B13 | Input | `input\` bruges kun til den aktuelle konvertering. |
| B14 | Output-historik | Beholdes som i EconAgent: `output\` indeholder de aktuelle filer. Før hver ny kørsel kopieres det tidligere output til `work\output-archive\<kørsels-id>` (`archiveCurrentOutput` i `src/agent-data.mjs`). Oprydning flytter til `ARKIV\<dato>`. Intet slettes. |
| B15 | Fælles stamdata-master | ~~`O:\GFinans\Convert\Stamdata`~~ Erstattet af B26. |
| B16 | Testaftale | **2471807** (tomt testregnskab). Al ny skrivelogik testes her først. 2465930 og 2460110 bruges kun til læsning og sammenligning. |
| B17 | Drift | Som GRAY Rapport: én Windows-maskine kører Convert. Andre bruger browseren, når Netværk er slået til (med login). |
| B18 | Kode fra GRAY Rapport | Driftsscripts, låsefil, brugermodel og layout genbruges fra Rapport. |
| B19 | Første version | Convert skal først virke på én maskine. Netværk, VM-drift, login og rettigheder på `secrets` kommer senere. |
| B20 | Udvikling og kørsel | Kildekoden ligger i `F:\Convert` (NAS-sharet `gfinans`, synkroniseres ikke). Versioner ligger i GitHub. Convert kører **direkte fra `F:\Convert`** og kan startes fra enhver pc. Det kan lade sig gøre, fordi Convert ikke har en database. Browserprofilen ligger lokalt på hver pc (`%LOCALAPPDATA%`). En låsefil forhindrer samtidig kørsel fra to pc'er. |
| B21 | Adgang til `gfinans` | Kun Jesper har adgang (6.11.2026). Får andre adgang, skal `secrets` først flyttes til et sted, kun Jesper kan læse. |
| B22 | Fejl i 2.6.8 | EconAgent rettes ikke, og der laves ingen 2.6.9. Fejlene kan ikke rettes enkelt: reskontrofejlen (HF2) kræver en afklaring af, om reglen eller testdataene er forkerte, og grenen `feature/full-reskontro-scope` indeholder allerede en anden, ikke-installeret "2.6.9". Convert overtager logikken med egne, opdaterede tests. HF2-reglen gennemgås, når reskontrodelen bygges. |
| B23 | Kundenummer | Jesper skriver REVI-GRAY-kundenummeret første gang, en aftale åbnes. Convert gemmer det og viser straks den kundemappe i `O:\klientdata`, nummeret passer til. Ingen eller flere træf giver STOP. Senere forbedring: aflæs "Kundenr. hos REVI-GRAY" i Admin Central og advar ved uoverensstemmelse. |
| B24 | Bilag i Convert | Bilagstilknytningen i Convert bruger finansposterne fra Totalbackup, ikke en separat posterings-CSV. Bilagsmotorens kobling (`buildAttachmentMap`) får en Windows-1252-kopi. Diagnosen har vist, at det virker (Nevola 2026: 38 af 38 referencer fundet). |
| B25 | Overgang fra EconAgent | Jesper vil frigøres fra EconAgent og arbejde direkte i Convert. EconAgent havde kun 3 testkunder (2460110, 2465556, 2465930). For hver aftale kopieres MappingKilde og ImportHistorik én gang til Convert, og derefter importeres der kun med Convert. EconAgent bliver installeret som tilbagevej, indtil Convert kan importere og tilknytte bilag. Herefter tages der særskilt stilling til at fjerne EconAgent. |
| B26 | Placering af data | Kundedata ligger hos kunden (`<klientdata>\<kunde>\GFinans\<aftale>`, uændret B3): input, output, work, MappingKilde, ImportHistorik og prøvekørsler. Programdata og standarder ligger i programmappen og i Git: `econagent\EconStamdata` (EconAgent-Convert.xlsx, Importformat-Master.json, Kontoplan_template.xls, MappingKilde-template.xlsx). Erstatter B15. |
| B27 | Oprydningsknap | Oprydning efter behov som i GRAY Rapport og EconAgents importarkiv: gamle kørsler (fx `work\proevekonvertering`) flyttes til ARKIV. Der slettes intet uden godkendelse. Bygges senere. |
| B28 | Import over flere år med forskellig moms | Import sker i flere kørsler (fx 2025 NETTO, 2026 BRUTTO). EconAgents regel bevares uændret: en ny import kræver en tom kassekladde. Forløb: kør 1 importerer 2025 netto til 'EconAgent' → efterkontrol OK → Jesper bogfører 2025 i e-conomic → kør 2 importerer 2026 brutto til samme kladde. Convert bogfører aldrig. Kun DKK: beløb fra Uniconta "Beløb" (bogført DKK); valutabeløb bruges ikke (EconAgent 2.6.8 M2, `assertNewDkkRows`). |
| B29 | Kontrol mod målaftalen (v0.4b) | Før import kontrolleres målaftalen med EconAgents dashboard uændret (kun læsning via API). Resultat: Dashboard.xlsx med oversigt over mangler og EconAgents importfiler til manglende kunder, leverandører, konti og kontakter i kundens `output`. Jesper importerer selv stamdata i e-conomic. Test: aftale 2471807 under kunde 002 Test med kopi af Nevolas input; kontoplan findes (kopi af 2465930), leverandører mangler. |
| B30 | Import i Convert (v0.6.0) | Første test: 2471807 (kunde 002), 01-01-2025–31-12-2025, fuld konvertering, netto, én import. Importen kommer før ny forside (v0.5.3). Bekræftelse med aftalenummer på siden; Converts egen Edge-profil; ImportHistorik i kundens aftalemappe. |
| B31 | Flere kilder og mål | Convert skal kunne importere fra flere systemer (ikke kun Uniconta) til både e-conomic og C5. Den nuværende motor er EconAgents Uniconta → e-conomic og bliver ét modul. Nye kilder/mål må ikke låses ude af valg i Convert (navngivning, mapper, guide). Detaljer (hvilke kilder, C5-version og importmetode) afventer Jesper. |
| B32 | Konvertering vælges én gang | Periode, moms og omfang vælges i trin 3 og bruges hele vejen (prøve, import, bilag). En importeret konvertering er låst; en anden periode kræver en ny konvertering. Gemmes hos kunden (`Konverteringer-<aftale>.json`). Senere kan kilde og mål indgå (B31). |

## 10. Åbne spørgsmål
1. **Flere kilder og mål (B31):** Hvilke kildesystemer kommer først (fx Dinero, Billy, e-conomic, C5)? Hvilken C5-version (C5 2012/2014 eller Business Central), og hvordan importeres der i dag?
2. **Uafklarede importforsøg:** Skal Convert kunne afslutte et "påbegyndt" importforsøg (som EconAgents efterkontrol med registrering), eller skal det ske manuelt?
3. **Regnskabsår:** Har Nevola forskudt regnskabsår (1.5–30.4)? Påvirker hurtigknapperne i trin 3, som i dag er kalenderår.

## 11. Praktisk
- Udvikling: Claude arbejder i en kopi af repoet i sit eget miljø og pusher til `main` på GitHub (`revigray-agent/gray-convert`). Jesper henter og afprøver med `Opdater Convert.cmd` i `F:\Convert` (stopper Convert, `git pull` kun fremad, `npm ci` ved behov, kører testene, ruller tilbage ved fejl, starter igen).
- Claude kan ikke åbne `F:\Convert` eller `O:\` direkte. Filer fra Jespers pc kan overføres via upload eller en tilkoblet mappe.
- Testaftaler: 2471807 (tomt testregnskab, kunde 002 Test, Nevolas input) til al skrivning. 2465930 (Nevola ApS, kunde 225) har rigtige data og bruges kun til læsning/sammenligning. 2460110 (kunde 349) og 2465556 (kunde 186) er EconAgents øvrige testkunder.
- Overdragelse til nye chats: se projektdokumentet `OVERDRAGELSE-v0.8.0.md`.
