# Genbrugt kode fra EconAgent 2.6.8

Filerne her er kopieret **uændret, byte for byte** fra EconAgent 2.6.8 (`revigray-agent/EconAgent`, gren `version/2.6.8`, commit `6975352`, mappen `Program`).
Mappestrukturen er bevaret, så filernes egne imports virker uden ændringer. Ret dem ikke her: ændringer aftales særskilt og dokumenteres i `PROJEKT.md`.

`.gitattributes` beskytter mappen mod omkodning af linjeskift (`econagent/** -text`). Testen `econagent-filer er uændrede` kontrollerer SHA256.

| SHA256 | Fil |
|---|---|
| `0c84dcb33f4cd555c5a4b16a34f6d98ee67dbce3fc9c61a50a200b50b752462c` | `src/zip-read.mjs` |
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
