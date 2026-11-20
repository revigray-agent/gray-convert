# GRAY Convert

Konverteringsmotor i GRAY Finans (Uniconta → e-conomic). Afløser EconAgent, som kører videre, indtil Convert kan det samme.
Krav, beslutninger og status står i `PROJEKT.md`.

## Hvad kan den? (v0.10.1)

**Login:** man logger ind med sin GFinans-bruger (brugerne ligger i GRAY Rapport, GFinans-serveren). Adressen angives første gang på login-siden og kan derefter kun ændres af en admin under ⚙ Programindstillinger. Svarer serveren ikke, kan en bruger, der har logget ind på pc'en inden for 7 dage, komme ind med husket login.

**Forsiden** viser aftalerne med søgning og sortering. Under listen oprettes en ny kunde med kundenummer og aftalenummer (kundemappen skal findes i klientdata). Kolonnen Status viser den aktive konvertering (prøvekørt, importeret, bilag) og under den seneste kontrol før import. Knapperne "Adgang til e-conomic" og "⚙ Programindstillinger" åbner popup-vinduer.

**Aftalesiden** er en guide i otte trin. Trin 1–5 kontrolleres automatisk, og hver fejl vises med hvad du skal gøre og en knap til løsningen (Åbn mappe, Kopiér sti, Vis i mappe):

1. **Forbindelse til e-conomic** – token og firmanavn (`GET /self`). "Hent token" med agentbrugeren, hvis det mangler.
2. **Kunde og Uniconta-input** – kundenummer, kundemappe `<klientdata>\<nr> <navn>\GFinans\<aftale>`, Totalbackup og bilags-ZIP i `input`.
3. **Konvertering** – periode (årsknapper, hele filen eller anden periode), netto/brutto og omfang vælges én gang og bruges hele vejen. Importeret = låst; ny periode = ny konvertering.
4. **MappingKilde og momskoder** – opret/udfyld MappingKilde fra Uniconta (Excel), vælg momskoder (kræves ved brutto).
5. **Klar i e-conomic?** – regnskabsår, konti, kassekladde og (på knaptryk) kunder, leverandører og betalingsbetingelser med EconAgents dashboard og importfiler i `output\Stamdata til e-conomic`.
6. **Prøvekonvertering** – EconAgents motor uden skrivning, med afstemning pr. konto og sammenligning med ImportHistorik.
7. **Import til kassekladde** – forbered, bekræft med aftalenummer, Edge importerer med profilen Agent, API-kontrol, ImportHistorik.
8. **Bilag til kassekladden** – forbered, bekræft, bilag lægges på via Documents API, Bilagshistorik og rapport i `output\Bilag`.

Under **Værktøjer**: efterkontrol af kladden, bilagsdiagnose, grov sammenligning og engangskopi fra EconAgent.

Convert skriver kun til e-conomic i trin 7 og 8, hver gang efter "Forbered" og din bekræftelse med aftalenummeret. Kladden bogføres aldrig. Desuden kan "Hent token" give appen EconAgent adgang til en aftale, ligesom EconAgent selv gør. EconAgents moduler bruges uændret (`econagent\Program`, se `econagent/KILDE.md`).

## Krav til maskinen

- Windows med PowerShell 5.1, Microsoft Edge og Excel.
- Node.js 22.13 eller nyere (`node -v`).
- Internetadgang første gang, hvor pakkerne installeres.

## Hent koden til F:\Convert

Første gang (mappen skal være tom):

```
git clone https://github.com/revigray-agent/gray-convert F:\Convert
```

Senere opdateringer: dobbeltklik på `Opdater Convert.cmd`. Den stopper Convert, henter den nyeste version, kører testene og starter Convert igen. Fejler testene, startes den forrige version igen.

## Start

Dobbeltklik på `Start Convert.cmd`. Første gang installeres pakkerne (`npm ci`). Browseren åbner http://localhost:3071.
Convert kører uden vindue og kan kun åbnes fra den pc, den kører på. Kører den allerede, åbnes kun browseren. Stop den under ⚙ Programindstillinger → "Stop Convert" (afvises, mens en kørsel er i gang). Kan den ikke starte, vises fejlen, og loggen ligger i `logs\convert.log`.

En låsefil (`convert.laas`) sikrer, at Convert kun kører på én pc ad gangen. Efter et nedbrud frigives den af sig selv efter 3 minutter.

## Første gang

1. Klik **⚙ Programindstillinger** på forsiden, angiv klientdata-mappen (fx `O:\klientdata`) og klik **Gem**.
2. Klik **Adgang til e-conomic**, skriv EconAgent-mappen (fx `O:\EconAgent`) og klik **Hent adgang fra EconAgent**. Hvert aftaletoken kontrolleres mod e-conomic, før det gemmes.
3. Åbn en aftale (eller skriv et nyt aftalenummer i søgefeltet og tryk Enter), og følg trinene. Mangler et token, så klik **Hent token med agentbruger**; Edge åbnes og logger ind som i EconAgent.

## Sikkerhed

- Tokens og agentens login ligger krypteret (AES-256-GCM) i `secrets` i programmappen, sammen med nøglen – samme model som GRAY Rapport.
  Krypteringen beskytter mod uheld, ikke mod en, der har adgang til hele mappen. Derfor må kun Jesper have adgang til sharet `gfinans`.
- `secrets`, `config\indstillinger.json`, kundedata og logs kommer aldrig i Git (`.gitignore`).
- Browserprofilen til Edge ligger lokalt på hver pc i `%LOCALAPPDATA%\GRAY\Convert\browser`.

## Test

```
npm test
```

Testene kører mod en falsk e-conomic i en midlertidig mappe. De rører hverken `secrets`, EconAgent eller rigtige aftaler.
