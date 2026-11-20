// GRAY Convert – konverteringer (v0.8.0).
// En konvertering er ét valg af periode, moms og omfang for en aftale, fx "2025 netto". Den vælges én gang (trin 3) og bruges
// af prøvekonvertering, import og bilag. Når en konvertering er importeret, er den låst; en ny periode kræver en ny konvertering.
// Gemmes hos kunden: <aftalemappe>\Konverteringer-<aftale>.json. Senere kan en konvertering også få kilde og mål (B31).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { tjekValg, OMFANG } from './proeve.mjs';
import { historikFil } from './efterkontrol.mjs';

export const konverteringFil = (stier, aftale) => path.join(stier.aftaleMappe, `Konverteringer-${aftale}.json`);
const tom = aftale => ({ version: 1, aftale: String(aftale), aktiv: null, konverteringer: [] });

function skriv(fil, data) {
  const tmp = `${fil}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, fil);
}
function laes(stier, aftale) {
  const fil = konverteringFil(stier, aftale);
  if (!fs.existsSync(fil)) return null;
  const d = JSON.parse(fs.readFileSync(fil, 'utf8'));
  if (d.version !== 1 || String(d.aftale) !== String(aftale) || !Array.isArray(d.konverteringer)) throw new Error(`STOP: ${path.basename(fil)} har forkert format eller aftale.`);
  return d;
}

const dk = iso => iso ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : '';
// Navn ud fra valget: "2025 netto", "Hele filen brutto" eller "01-05-2025 – 30-04-2026 netto"
export function navnFor({ fra, til, moms }) {
  const m = moms === 'gross' ? 'brutto' : 'netto';
  if (!fra && !til) return `Hele filen ${m}`;
  if (fra && til && fra.slice(5) === '01-01' && til.slice(5) === '12-31' && fra.slice(0, 4) === til.slice(0, 4)) return `${fra.slice(0, 4)} ${m}`;
  return `${dk(fra) || 'første dato'} – ${dk(til) || 'sidste dato'} ${m}`;
}

// Første gang: tidligere importer (ImportHistorik) bliver til låste konverteringer, så status ikke går tabt
function fraImportHistorik(stier, aftale) {
  const fil = historikFil(stier, aftale);
  if (!fs.existsSync(fil)) return [];
  let h; try { h = JSON.parse(fs.readFileSync(fil, 'utf8')); } catch { return []; }
  return (h.imports || []).filter(i => Number(i.rowCount) > 0).map((i, n) => {
    const datoer = (i.groupIds || []).flatMap(g => h.groups?.[g]?.dates || []).sort();
    let fra = datoer[0] || '', til = datoer[datoer.length - 1] || '';
    if (fra && til && fra.slice(0, 4) === til.slice(0, 4)) { fra = `${fra.slice(0, 4)}-01-01`; til = `${til.slice(0, 4)}-12-31`; }
    const moms = i.vatMode === 'gross' ? 'gross' : 'net';
    return { id: `historik-${n + 1}`, navn: navnFor({ fra, til, moms }), fra, til, moms, omfang: 'full', oprettet: i.importedAt, laast: true, fraHistorik: true,
      status: { import: { tid: i.importedAt, linjer: i.rowCount, kladde: i.journalName || '' } } };
  });
}

export function hentKonverteringer(stier, aftale) {
  aftale = String(aftale);
  const d = laes(stier, aftale);
  if (d) return d;
  const fra = fraImportHistorik(stier, aftale);
  if (!fra.length) return tom(aftale);
  const ny = { ...tom(aftale), konverteringer: fra, aktiv: fra[fra.length - 1].id };
  skriv(konverteringFil(stier, aftale), ny);
  return ny;
}

export function aktivKonvertering(stier, aftale, id = null) {
  const d = hentKonverteringer(stier, aftale);
  const k = d.konverteringer.find(x => x.id === (id || d.aktiv));
  if (!k) throw new Error('Vælg en konvertering (periode og moms) i trin 3 først.');
  return k;
}
export const valgFor = k => ({ fra: k.fra, til: k.til, omfang: k.omfang, moms: k.moms });

export function gemKonvertering(stier, aftale, { id = null, fra, til, moms, omfang }) {
  aftale = String(aftale);
  const v = tjekValg({ fra, til, moms, omfang });
  const d = hentKonverteringer(stier, aftale);
  let k;
  if (id) {
    k = d.konverteringer.find(x => x.id === id);
    if (!k) throw new Error('Konverteringen findes ikke.');
    if (k.laast) throw new Error('Konverteringen er importeret og kan ikke ændres. Opret en ny konvertering for en anden periode.');
    Object.assign(k, v, { navn: navnFor(v), aendret: new Date().toISOString() });
    delete k.status?.proeve;
  } else {
    k = { id: `k-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`, navn: navnFor(v), ...v, oprettet: new Date().toISOString(), laast: false, status: {} };
    d.konverteringer.push(k);
  }
  d.aktiv = k.id;
  skriv(konverteringFil(stier, aftale), d);
  return { ...d, omfangTekst: OMFANG };
}

export function vaelgKonvertering(stier, aftale, id) {
  const d = hentKonverteringer(stier, aftale);
  if (!d.konverteringer.some(x => x.id === id)) throw new Error('Konverteringen findes ikke.');
  d.aktiv = id;
  skriv(konverteringFil(stier, aftale), d);
  return d;
}

// Status fra prøvekonvertering, import og bilag. Import låser konverteringen.
export function registrer(stier, aftale, id, felt, data) {
  const d = hentKonverteringer(stier, aftale);
  const k = d.konverteringer.find(x => x.id === id);
  if (!k) return null;
  k.status = { ...(k.status || {}), [felt]: { tid: new Date().toISOString(), ...data } };
  if (felt === 'import') k.laast = true;
  skriv(konverteringFil(stier, aftale), d);
  return k;
}

// v0.9.9: tilbagekaldt import – konverteringen låses op; importstatus flyttes til historik på konverteringen (intet slettes)
export function registrerTilbagekald(stier, aftale, id, data) {
  const d = hentKonverteringer(stier, aftale);
  const k = d.konverteringer.find(x => x.id === id);
  if (!k) return null;
  const st = k.status || {};
  k.tilbagekaldt = [...(k.tilbagekaldt || []), { tid: new Date().toISOString(), ...data, import: st.import || null, bilag: st.bilag || null }];
  delete st.import; delete st.bilag;
  k.status = st; k.laast = false;
  skriv(konverteringFil(stier, aftale), d);
  return k;
}

// v0.8.1: oversigt til forsiden. Læser kun (opretter ikke filen, heller ikke ud fra ImportHistorik).
// Viser den aktive konvertering og hvor langt den er nået: ikke kørt → prøvekørt → importeret → bilag.
export function oversigtKonvertering(stier, aftale) {
  aftale = String(aftale);
  const d = laes(stier, aftale) || { aktiv: null, konverteringer: fraImportHistorik(stier, aftale) };
  const liste = d.konverteringer || [];
  if (!liste.length) return null;
  const k = liste.find(x => x.id === d.aktiv) || liste[liste.length - 1];
  const s = k.status || {};
  let trin = 'ikke kørt', tid = k.oprettet || '';
  if (s.proeve) { trin = 'prøvekørt'; tid = s.proeve.tid; }
  if (s.import) { trin = 'importeret'; tid = s.import.tid; }
  return {
    navn: k.navn, trin, tid, laast: Boolean(k.laast), antal: liste.length,
    importLinjer: s.import?.linjer ?? null, importBruger: s.import?.bruger || null,
    bilag: s.bilag ? { tid: s.bilag.tid, lagtPaa: (s.bilag.lagtPaa || 0) + (s.bilag.allerede || 0), kontrol: s.bilag.kontrol || 0 } : null,
  };
}
