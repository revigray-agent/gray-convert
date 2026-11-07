# GRAY Convert

Konverteringsmotor i GRAY Finans (Uniconta → e-conomic). Afløser EconAgent, som kører videre, indtil Convert kan det samme.
Krav, beslutninger og status står i `PROJEKT.md`.

## Hvad kan den? (v0.8.0)

Aftalesiden er en guide i otte trin (forbindelse, kunde og input, konvertering, MappingKilde og momskoder, klar i e-conomic, prøvekonvertering, import, bilag). Periode og moms vælges én gang i trin 3. Trin 1–4 kontrolleres automatisk, og hver fejl vises med hvad du skal gøre og en knap til løsningen (fx Åbn mappe). Kunder, leverandører og betalingsbetingelser kontrolleres på knaptryk med EconAgents dashboard, som laver importfiler i `output\Stamdata til e-conomic`.


- Forside med valg af e-conomic-aftale.
- Engangskopi af adgangen fra EconAgent: agentens login, AppSecretToken og alle verificerede aftaletokens. EconAgent ændres ikke.
- Hent token med agentbrugeren (samme loginflow som EconAgent og GRAY Rapport).
- Kontrol af aftalen mod e-conomic (`GET /self`) og visning af firmanavnet.
- Kundenummer pr. aftale: indtastes første gang. Convert finder kundemappen `<klientdata>\<nr> <navn>` og opretter `GFinans\<aftale>\input`, `output` og `work`.
- Læs Uniconta-input: Totalbackup-ZIP og ZIP med fysiske bilag fra `input`. Viser poster, periode, konti, debet/kredit og bilag. Bruger EconAgents egne moduler uændret (`econagent\Program`).
- Kontrol før import: konti, momskoder, kassekladden 'EconAgent' og regnskabsår mod e-conomic med status KLAR / KONTROLLÉR / STOP. Bruger MappingKilde i aftalemappen (kan kopieres én gang fra EconAgent). Kun læsning.
- Opret MappingKilde fra Uniconta-backuppen (EconAgents eget trin via Excel). Findes arket, udfyldes kun tomme felter.
- Prøvekonvertering: konverterer input med EconAgents motor uden at skrive noget. Viser kladdelinjer pr. type, balance, afstemning mod kilden pr. e-conomic-konto og sammenligning med ImportHistorik. Motoren arbejder på kopier af MappingKilde og ImportHistorik i `work\proevekonvertering\<kørsel>`; kundens egne filer bliver kun læst.
- Diagnose: efterkontrol af kladden mod ImportHistorik (som EconAgent), bilagsdiagnose pr. år og grov sammenligning af kladden med Uniconta. Kun læsning.

Convert skriver kun til e-conomic i trin 6 (import til kassekladden 'EconAgent' med profilen Agent) og trin 7 (bilag på kladdens bilag via Documents API), hver gang efter "Forbered" og din bekræftelse med aftalenummeret. Kladden bogføres aldrig. Desuden kan "Hent token" give appen EconAgent adgang til en aftale, ligesom EconAgent selv gør.

## Krav til maskinen

- Windows med PowerShell 5.1 og Microsoft Edge.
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
Convert kan kun åbnes fra den pc, den kører på. Luk CMD-vinduet for at stoppe.

En låsefil (`convert.laas`) sikrer, at Convert kun kører på én pc ad gangen. Efter et nedbrud frigives den af sig selv efter 3 minutter.

## Første gang: hent adgangen fra EconAgent

1. På forsiden: skriv EconAgent-mappen (fx `O:\EconAgent`) og klik **Hent adgang fra EconAgent**.
2. Convert læser EconAgents krypterede lager med EconAgents egne scripts og kontrollerer hvert aftaletoken mod e-conomic, før det gemmes.
3. Åbn en aftale og klik **Kontrollér forbindelse og hent firmanavn**.

Mangler en aftale et token, så åbn aftalen og klik **Hent token med agentbruger**. Edge åbnes på pc'en, og loginet kører som i EconAgent. Beder e-conomic om en bekræftelse, så gør det i Edge-vinduet.

## Første gang: klientdata og kundenummer

1. På forsiden under **Indstillinger**: angiv klientdata-mappen (fx `O:\klientdata`) og klik **Gem**.
2. Åbn en aftale, skriv kundenummeret (fx `002`) og klik **Gem kundenummer**. Convert viser kundemappen, den har fundet.
3. Læg Uniconta Totalbackup-ZIP og ZIP med fysiske bilag i aftalens `input`-mappe og klik **Læs Uniconta-input**.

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
