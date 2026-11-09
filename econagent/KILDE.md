# Genbrugt kode fra EconAgent 2.6.8

Filerne her er kopieret **uændret, byte for byte** fra EconAgent 2.6.8 (`revigray-agent/EconAgent`, gren `version/2.6.8`, commit `6975352`).
Opbygningen er den samme som i EconAgent: `Program` (koden) og `EconStamdata` (standarderne) ved siden af hinanden. Så finder motorens egne stier og imports filerne uden ændringer. Ret dem ikke her: ændringer aftales særskilt og dokumenteres i `PROJEKT.md`.

**Undtagelse (B34, Convert v0.9.1, 9.11.2026):** `src/zip-read.mjs` er ændret ét sted: dubletnavne for dokumenter (PDF, billeder m.m.) i en ZIP stopper ikke længere læsningen, fordi Uniconta kan eksportere samme fysiske bilag flere gange. Dubletter af data (CSV/XML) stopper fortsat. SHA256 i tabellen er den ændrede fil.

`.gitattributes` beskytter mappen mod omkodning af linjeskift (`econagent/** -text`). Testen `econagent-filer er uændrede` kontrollerer SHA256.

| SHA256 | Fil |
|---|---|
| `cbf3ff03cdc86c51e39ae8f5d6fde72fb54505709ecf3bb7a535752987461e59` | `src/zip-read.mjs` |
| `ac831afeeb461b34d1222e61694d4d4ea7ca2406acbfb4a8a652f6dd93f70712` | `core/bilag-v098/archive.mjs` |
| `0d271a8c70f1b58fb226cc6aac7ec0150efabeb1310f329b9c6fd8f1d69cd1f9` | `core/bilag-v098/vendor/zip-reader.cjs` |
| `24c5f7aaefb6887246a624000dea5735caf8be0e18b9dae6fa4a17c3693e9161` | `UnicontaImport/uniconta-parser.mjs` |
| `01e337e43079d6c5ea3e505ad905a3e05c2c97734fc1313c349d130a78f9d5aa` | `UnicontaImport/backup-finance.mjs` |
| `36a1101ef753af7e21981ada95388582c1a9b2ac79bc0358a66c87a202f397b2` | `src/account-selection.mjs` |
| `0adccbbbc0f534a860c9d461217b7232e3ed7bcc9b953d9b37112defa4fd8dcf` | `src/vat-policy.mjs` |
| `6a6b720bc359ea8823164654da1e542f00bca68bb901ceabba370718cb07ec77` | `src/xlsx-read.mjs` |
| `4d3a7ce8172958b795d64f852b55e77d1c76d3be04152ccd72baa07425541bbf` | `core/economic-readonly.mjs` |
| `8ef246a614706ab89f4ae5e70b11fdb81446276d5e6fd7c4a84f50e773c7ef2b` | `core/bilag-v098/source-map.mjs` |
| `78725659defa5f52aa84a0d0f8047770859237e2e23deeb3b154c8a2d23d223a` | `core/bilag-v098/source-csv.mjs` |
| `7276ca8adafb99114fcbd8646de288d5b13190827b8c2ce93699b2d2811613c5` | `src/journal-verification.mjs` |
| `cb2598a78838e135b7f7b4c6e66857377c846cb9af438bfa6e71d3753fdd18c7` | `src/import-history.mjs` |
| `e75ab59b9569cdb52ab89426a834f76da2f5efbfecd86bd2b303a44f63f09e6e` | `src/agent-data.mjs` |
| `ebc85f18b59c4925a3f537ebd56014446e334c7e3e80dab9133e186c3ad942f6` | `src/paths.mjs` |
| `74384939f92bba02f17c0c3aca20f5df5dddc0da3691d7af8fd02e0d25f68e3d` | `src/durable-store.mjs` |
| `2bbbb3031e7919387291099393240ec36e10481c8fd28bf2e10d7b2ee189da79` | `src/supplement-guard.mjs` |
| `409d47d031387320a8d04e0ea9da6189fc642839f694229fba0385165212e83e` | `src/conversion-options.mjs` |
| `aaf5d99f6e43cb17b182cdbbedaa6f774306f9521abb3f912f1dcb47b589ca22` | `UnicontaImport/gross-vat.mjs` |
| `d5ebecd71bc9105ffb77c907a0ba43f6af6b61a85ac6c594046d813fd97d4366` | `UnicontaImport/reskontro-converter.mjs` |
| `e2d265dcf0fd3c5f6fda2e599174a71498a0f634e81437e4d91e3df209e0a50d` | `UnicontaImport/Update-MappingWorkbook.ps1` |
| `f53f15518d95c4939c14f7d1145da64b404e6866ef38ba4db4e3b1299644efe6` | `src/account-type-master.mjs` |
| `89909640708eb4f4029e5cb5f6cc0563b7e380f781f1fd199738b1b67567ef23` | `src/conversion-engine.mjs` |
| `bf70eb6acdb27c24b00fb937c131e8cd87589aebecc5581fd37822201ca14ff9` | `src/conversion-plan.mjs` |
| `8cf2e532bf8242d15c7817fc07a7110b2486a7f732a48bbdb08df97f1e6857d2` | `src/convert-master.mjs` |
| `85162cbd129a68a0f36531d17881a430904e4c80f455327d44a314900a6d8bea` | `src/import-master.mjs` |
| `64f3127409cf673f01fbf04ba89fe416a852214c864b46f91bfe25233dde104f` | `src/mapping-store.mjs` |
| `6b1373b3230a2d42d18fedbbfb8545b84147edbc384612aa0dbec5d4370b464f` | `src/masterdata-export.mjs` |
| `707cd1ee3233791c70c66f8cfcf2a4471e48034c77235c42f7d47424a9176779` | `src/reskontro-hf1.mjs` |
| `4dda83a77e818f6c31fef707af14fe3869218aef3c20486682b65f8831158340` | `src/reskontro-hf2.mjs` |
| `a1afca5e6e05ab15b6918bc17b4435ba2927099d4bdbfd35c1e4e842df7a6c80` | `src/source-snapshots.mjs` |
| `a4b26d630336d1a336bc34f89026e86ee7e8631aa1ea1af5d683d1362a120e0f` | `src/uniconta-masterdata.mjs` |
| `43c9fe1a3244f2292480000a355d29681dc538d91c9720278fc209c3881fbed7` | `UnicontaImport/Export-PreviewWorkbook.ps1` |
| `56a538349e637e6b78a7717c9d8a45b9b6ee62c0c3bd95689d10ed1dc0b482c0` | `UnicontaImport/Read-AccountImportTemplate.ps1` |
| `0097ed460e2c89b9bbb2527063a3fe72056e6d1045f03a83404a3bc147e7a8ef` | `src/conversion-dashboard.mjs` |
| `752b439f25e2548d82ebc59981274aed69ec6833fa584373df2ab1d9ac0adf6e` | `src/console-ui.mjs` |
| `19518cc1cf6b716ace31a6f306ddb955120d0e2b157295fa176f92ea40e951f9` | `src/status-report.mjs` |
| `1e6a8ff8ecf66111af0a4f3c5f2289f7f71818f4a88b1ab083a404b67701dcf4` | `src/journal-import-flow.mjs` |
| `3f7de9938df705b9a5da2e634f0a0f67d3ab75fb33dd71bef6b983c046bacb81` | `core/economic-ui-import.mjs` |
| `ca14c18fcfcf7545a639a1bea76e9b7f920ca312e83d326a99fa33491354b6d3` | `core/browser-auth.mjs` |
| `ec552a1e5b3f5fa75431d22e9aa9bc7d7337d7356f5b2cc4b08192982edce191` | `core/bilag-v098/documents.mjs` |
| `8904724a71fbfca5bf758c79d44e81217f28f93be6ff26955f58a475e1e8282b` | `core/bilag-v098/logic.mjs` |
| `401655fff1505f6943c2b6151a8ac23239aec0506ada839cfe5c82a5e997e8d6` | `core/bilag-v098/planb.mjs` |
| `ef49aa1003666b2cbec443b7d884cee3468afef5f7de3e5988972eef56c3169c` | `core/bilag-v098/readonly.mjs` |
| `c63a331a4ad26a8e5c29dc0c19e449f36ff6236f88edf24917d4156ac9297edd` | `core/bilag-v098/runner.mjs` |
| `fe6abbfd2769dcddd4090c8b6a6682f1ba63c57ef06a3b85ac0bfd1eb9ebdecd` | `core/bilag-v098/ui-target.mjs` |

## Standarder (EconStamdata)

Programmets standarder (B26). Stierne er relative til `Program`, som i EconAgent.

| SHA256 | Fil |
|---|---|
| `d8fcbbe75f76f6aa20f7d786b11a7ae1928614a533f040ddc0964fc11c38ed75` | `../EconStamdata/EconAgent-Convert.xlsx` |
| `963984e4b4d8b0d59aedac61d840fad8660bcc0722bf1bf1d7d8f83e3496f32c` | `../EconStamdata/Importformat-Master.json` |
| `316f2a3b0ff97898f549a9bdb7b38cc77e7d0a21428bf8b14d876e7ca494695c` | `../EconStamdata/Kontoplan_template.xls` |
| `58bff7fe618ef25b968971b2c3450f24fbf54828dd0d41d25889989a54a3e5e4` | `../EconStamdata/MappingKilde-template.xlsx` |
