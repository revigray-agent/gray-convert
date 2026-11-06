// GRAY Convert – diagnose (v0.3.2). Kun læsning.
// 1) Bilagsdiagnose: hvilke posteringer har en fysisk reference, og findes referencen som fil i bilags-ZIP'en?
//    Kobling og filnavnsregel er bilagsmotorens egne (econagent/Program/core/bilag-v098: buildAttachmentMap og physicalRef).
// 2) Kladden mod Uniconta: e-conomic-kladden sammenlignes med Uniconta-posteringerne bilag for bilag (antal og beløb).
import fs from 'node:fs';
import path from 'node:path';
import { selectInputFiles, readUnicontaCsv, parseDanishNumber } from '../econagent/Program/UnicontaImport/uniconta-parser.mjs';
import { readZip } from '../econagent/Program/src/zip-read.mjs';
import { buildAttachmentMap } from '../econagent/Program/core/bilag-v098/source-map.mjs';
import { physicalRef } from '../econagent/Program/core/bilag-v098/archive.mjs';
import { getCollection } from '../econagent/Program/core/economic-readonly.mjs';
import { BASE, creds, kontrollerAftale } from './economic.mjs';
import { IMPORT } from './kontrol.mjs';
import { isoDato } from './input.mjs';

const clean = v => String(v ?? '').trim();
const oere = v => { const n = parseDanishNumber(v); return Number.isFinite(n) ? Math.round(n * 100) : 0; };
const kr = o => o / 100;
const sortNr = (a, b) => a.localeCompare(b, 'da', { numeric: true });
const harRef = r => { const s = clean(r['Ref til fysisk bilag']); return s !== '' && s !== '0'; };

// Bilagsmotorens CSV-læser (source-csv.mjs) læser altid Windows-1252, som Uniconta eksporterer.
// Finansposterne fra Totalbackup (backup-finance.mjs) er UTF-8. Til bilagskoblingen laves derfor en Windows-1252-kopi i work\diagnose.
// Tegn uden for Windows-1252 bliver til '?'. Det påvirker kun tekstfelter, ikke dato, bilag eller reference.
const CP1252 = new Map([[0x20AC, 0x80], [0x201A, 0x82], [0x0192, 0x83], [0x201E, 0x84], [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87], [0x02C6, 0x88], [0x2030, 0x89], [0x0160, 0x8A], [0x2039, 0x8B], [0x0152, 0x8C], [0x017D, 0x8E], [0x2018, 0x91], [0x2019, 0x92], [0x201C, 0x93], [0x201D, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97], [0x02DC, 0x98], [0x2122, 0x99], [0x0161, 0x9A], [0x203A, 0x9B], [0x0153, 0x9C], [0x017E, 0x9E], [0x0178, 0x9F]]);
export function tilWindows1252(tekst) {
  const ud = [];
  for (const ch of tekst) { const c = ch.codePointAt(0); ud.push(c < 0x80 || (c >= 0xA0 && c <= 0xFF) ? c : (CP1252.get(c) ?? 0x3F)); }
  return Buffer.from(ud);
}
function cp1252Kopi(utf8Fil, stier) {
  const ud = path.join(stier.work, 'diagnose', 'finansposter-windows-1252.csv');
  fs.mkdirSync(path.dirname(ud), { recursive: true });
  fs.writeFileSync(ud, tilWindows1252(fs.readFileSync(utf8Fil, 'utf8').replace(/^\uFEFF/, '')));
  return ud;
}

function log(stier, navn, data) {
  const mappe = path.join(stier.work, 'diagnose');
  fs.mkdirSync(mappe, { recursive: true });
  const fil = path.join(mappe, `${navn}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(fil, JSON.stringify(data, null, 2));
  return fil;
}

export function bilagsdiagnose(stier) {
  const valg = selectInputFiles(stier.input);
  const rows = readUnicontaCsv(valg.csvPath).rows;

  // Filer i bilags-ZIP'en og deres reference efter bilagsmotorens filnavnsregel
  let zip = null;
  if (valg.zipPath) {
    try {
      const navne = [...readZip(valg.zipPath).values()].map(e => e.name).filter(n => !n.endsWith('/'));
      const refs = new Map();
      const udenRef = [];
      for (const n of navne) { const r = physicalRef(n); if (r) refs.set(r, (refs.get(r) || 0) + 1); else udenRef.push(n); }
      zip = { fil: path.basename(valg.zipPath), filer: navne.length, refs, udenRef };
    } catch (e) { zip = { fil: path.basename(valg.zipPath), fejl: e.message }; }
  }

  // Bilagsmotorens kobling reference -> bilag/dato
  let kort = null, kortFejl = '';
  try { kort = buildAttachmentMap(cp1252Kopi(valg.csvPath, stier)); } catch (e) { kortFejl = e.message; }

  const aar = {};
  const a = y => (aar[y] ||= { linjer: 0, linjerMedRef: 0, bilag: new Set(), bilagMedRef: new Set(), refs: new Set(), refsIZip: 0, refsMangler: [], tvetydige: 0 });
  for (const r of rows) {
    const d = isoDato(r['Dato']); if (!d) continue;
    const o = a(d.slice(0, 4)), b = clean(r['Bilag']);
    o.linjer++; o.bilag.add(b);
    if (harRef(r)) { o.linjerMedRef++; o.bilagMedRef.add(b); }
  }
  const brugteRefs = new Set();
  for (const m of kort?.mappings || []) {
    brugteRefs.add(String(m.physicalRef));
    const y = m.accountingYear || m.candidates?.[0]?.accountingYear; if (!y) continue;
    const o = a(y); o.refs.add(String(m.physicalRef));
    if (m.status !== 'MAPPED') o.tvetydige++;
    if (zip?.refs?.has(String(m.physicalRef))) o.refsIZip++; else o.refsMangler.push(String(m.physicalRef));
  }
  const resultat = {
    totalbackup: path.basename(valg.backupZipPath),
    bilagsZip: zip ? { fil: zip.fil, filer: zip.filer ?? null, filerMedRef: zip.refs ? [...zip.refs.values()].reduce((s, n) => s + n, 0) : null, filerUdenRef: zip.udenRef?.length ?? null, eksemplerUdenRef: zip.udenRef?.slice(0, 10) || [], fejl: zip.fejl || '' } : null,
    koblingsfejl: kortFejl,
    aar: Object.keys(aar).sort().map(y => {
      const o = aar[y];
      return { aar: y, linjer: o.linjer, linjerMedRef: o.linjerMedRef, bilag: o.bilag.size, bilagMedRef: o.bilagMedRef.size, refs: o.refs.size, refsIZip: o.refsIZip, refsMangler: o.refsMangler.length, eksemplerMangler: o.refsMangler.sort(sortNr).slice(0, 15), tvetydige: o.tvetydige };
    }),
    filerUdenPostering: zip?.refs ? [...zip.refs.keys()].filter(r => !brugteRefs.has(r)).sort(sortNr) : [],
    laest: new Date().toISOString(),
  };
  resultat.filerUdenPostering = { antal: resultat.filerUdenPostering.length, eksempler: resultat.filerUdenPostering.slice(0, 15) };
  return { ...resultat, logFil: log(stier, 'bilagsdiagnose', resultat) };
}

const entryBeloeb = e => {
  for (const k of ['amountDefaultCurrency', 'amountBaseCurrency', 'amount']) if (e[k] !== null && e[k] !== undefined && Number.isFinite(Number(e[k]))) return Math.round(Number(e[k]) * 100);
  return 0;
};

export async function sammenlignKladde(aftale, stier, { api } = {}) {
  const c = creds(aftale);
  await kontrollerAftale(aftale, c);
  const hent = api || (sti => getCollection({ baseUrl: BASE(), path: sti, appSecretToken: c.app, agreementGrantToken: c.grant }));
  const kladder = (await hent('/journals')).filter(j => clean(j.name) === IMPORT.kladdenavn);
  if (kladder.length !== 1) throw new Error(`Kassekladden '${IMPORT.kladdenavn}' skal findes præcis én gang (fundet ${kladder.length}).`);
  const entries = await hent(`/journals/${kladder[0].journalNumber}/entries`);

  // Kladden grupperet pr. år|bilag
  const kl = new Map();
  for (const e of entries) {
    const d = clean(e.date).slice(0, 10), b = clean(e.voucher?.voucherNumber ?? e.voucherNumber);
    const k = `${d.slice(0, 4)}|${b}`, o = kl.get(k) || { linjer: 0, debet: 0, netto: 0, datoer: new Set() };
    const n = entryBeloeb(e); o.linjer++; o.netto += n; if (n > 0) o.debet += n; o.datoer.add(d); kl.set(k, o);
  }
  const aarIKladde = new Set([...kl.keys()].map(k => k.split('|')[0]));

  // Uniconta grupperet pr. år|bilag – kun de år, der findes i kladden
  const valg = selectInputFiles(stier.input);
  const un = new Map();
  for (const r of readUnicontaCsv(valg.csvPath).rows) {
    const d = isoDato(r['Dato']); if (!d || !aarIKladde.has(d.slice(0, 4))) continue;
    const k = `${d.slice(0, 4)}|${clean(r['Bilag'])}`, o = un.get(k) || { linjer: 0, debet: 0, datoer: new Set() };
    o.linjer++; o.debet += oere(r['Debet']); o.datoer.add(d); un.set(k, o);
  }

  const ens = [], forskel = [], kunKladde = [], kunUniconta = [];
  for (const k of new Set([...kl.keys(), ...un.keys()])) {
    const [y, b] = k.split('|'), x = kl.get(k), u = un.get(k);
    if (x && !u) kunKladde.push({ aar: y, bilag: b, linjer: x.linjer, debet: kr(x.debet) });
    else if (u && !x) kunUniconta.push({ aar: y, bilag: b, linjer: u.linjer, debet: kr(u.debet) });
    else if (x.debet === u.debet) ens.push(k);
    else forskel.push({ aar: y, bilag: b, kladdeDebet: kr(x.debet), unicontaDebet: kr(u.debet), kladdeLinjer: x.linjer, unicontaLinjer: u.linjer });
  }
  const sorter = l => l.sort((p, q) => p.aar.localeCompare(q.aar) || sortNr(p.bilag, q.bilag));
  const sum = (m, f) => kr([...m.values()].reduce((s, o) => s + o[f], 0));
  const resultat = {
    kladde: { navn: IMPORT.kladdenavn, nummer: kladder[0].journalNumber, linjer: entries.length, bilag: kl.size, aar: [...aarIKladde].sort(), debet: sum(kl, 'debet'), netto: sum(kl, 'netto') },
    uniconta: { totalbackup: path.basename(valg.backupZipPath), linjer: [...un.values()].reduce((s, o) => s + o.linjer, 0), bilag: un.size, debet: sum(un, 'debet') },
    ens: ens.length, forskel: sorter(forskel), kunKladde: sorter(kunKladde), kunUniconta: sorter(kunUniconta),
    konklusion: '',
    laest: new Date().toISOString(),
  };
  resultat.konklusion = !forskel.length && !kunKladde.length && !kunUniconta.length
    ? `Kladden svarer bilag for bilag til Uniconta for ${resultat.kladde.aar.join(', ')} (${ens.length} bilag, samme debetbeløb).`
    : `Kladden afviger fra Uniconta: ${forskel.length} bilag med beløbsforskel, ${kunKladde.length} kun i kladden, ${kunUniconta.length} kun i Uniconta.`;
  return { ...resultat, logFil: log(stier, 'kladde-mod-uniconta', resultat) };
}
