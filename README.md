# GRAY Convert

Konverteringsmotor i GRAY Finans (Uniconta → e-conomic). Afløser EconAgent, som kører videre, indtil Convert kan det samme.
Krav, beslutninger og status står i `PROJEKT.md`.

## v0.1.0 – hvad kan den?

- Forside med valg af e-conomic-aftale.
- Engangskopi af adgangen fra EconAgent: agentens login, AppSecretToken og alle verificerede aftaletokens. EconAgent ændres ikke.
- Hent token med agentbrugeren (samme loginflow som EconAgent og GRAY Rapport).
- Kontrol af aftalen mod e-conomic (`GET /self`) og visning af firmanavnet.

Convert **læser kun**. Der importeres og bogføres intet. Den eneste ændring i e-conomic er, at "Hent token" kan give appen EconAgent adgang til en aftale, ligesom EconAgent selv gør.

## Krav til maskinen

- Windows med PowerShell 5.1 og Microsoft Edge.
- Node.js 22.13 eller nyere (`node -v`).
- Internetadgang første gang, hvor pakkerne installeres.

## Hent koden til F:\Convert

Første gang (mappen skal være tom):

```
git clone https://github.com/revigray-agent/gray-convert F:\Convert
```

Senere opdateringer:

```
cd /d F:\Convert
git pull
```

## Start

Dobbeltklik på `Start Convert.cmd`. Første gang installeres pakkerne (`npm ci`). Browseren åbner http://localhost:3071.
Convert kan kun åbnes fra den pc, den kører på. Luk CMD-vinduet for at stoppe.

En låsefil (`convert.laas`) sikrer, at Convert kun kører på én pc ad gangen. Efter et nedbrud frigives den af sig selv efter 3 minutter.

## Første gang: hent adgangen fra EconAgent

1. På forsiden: skriv EconAgent-mappen (fx `O:\EconAgent`) og klik **Hent adgang fra EconAgent**.
2. Convert læser EconAgents krypterede lager med EconAgents egne scripts og kontrollerer hvert aftaletoken mod e-conomic, før det gemmes.
3. Åbn en aftale og klik **Kontrollér forbindelse og hent firmanavn**.

Mangler en aftale et token, så åbn aftalen og klik **Hent token med agentbruger**. Edge åbnes på pc'en, og loginet kører som i EconAgent. Beder e-conomic om en bekræftelse, så gør det i Edge-vinduet.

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
