// GRAY Convert – kontrol før import (v0.3.0): konti, momskoder, kladde og regnskabsår.
// Læser kun: Uniconta-filerne i input, MappingKilde i aftalemappen og e-conomic via GET. Der skrives intet til e-conomic.
// Logikken for valg af konti og momskoder er EconAgents egen (econagent/Program/src/account-selection.mjs og vat-policy.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { selectInputFiles, readUnicontaCsv } from '../econagent/Program/UnicontaImport/uniconta-parser.mjs';
import { readZip, findZipEntry } from '../econagent/Program/src/zip-read.mjs';
import { readXlsx } from '../econagent/Program/src/xlsx-read.mjs';
import { selectRequiredChartAccounts } from '../econagent/Program/src/account-selection.mjs';
import { economicVatCodes, resolveVat } from '../econagent/Program/src/vat-policy.mjs';
import { getCollection } from '../econagent/Program/core/economic-readonly.mjs';
import { BASE, creds, kontrollerAftale } from './economic.mjs';
import { isoDato } from './input.mjs';

const clean = v => String(v ?? '').trim();
const sortNr = (a, b) => a.localeCompare(b, 'da', { numeric: true });
export const IMPORT = JSON.parse(fs.readFileSync(new URL('../config/import.json', import.meta.url), 'utf8'));
export const mappingFil = (stier, aftale) => path.join(stier.aftaleMappe, `MappingKilde-${aftale}.xlsx`);

// MappingKilde: samme faner, nøgler og dubletkontrol som EconAgent (mapping-store.mjs, loadAccountMappings)
export function laesMappinger(fil) {
  const tom = { fil: null, accounts: new Map(), vats: new Map() };
  if (!fs.existsSync(fil)) return tom;
  const sheets = readXlsx(fil);
  const fane = (navn, noegle) => {
    const rows = sheets.get(navn)?.rows || [], set = new Set();
    for (const r of rows) {
      const k = clean(r[noegle]); if (!k) continue;
      if (set.has(k)) throw new Error(`STOP: Dubleret nøgle '${k}' i MappingKilde/${navn}. Ret filen før kontrollen.`);
      set.add(k);
    }
    return new Map(rows.filter(r => clean(r[noegle])).map(r => [clean(r[noegle]), r]));
  };
  return { fil, accounts: fane('Konti', 'UnicontaKonto'), vats: fane('Moms', 'Kildeværdi') };
}

// Kopiér EconAgents MappingKilde for aftalen til Convert. Overskriver aldrig en eksisterende fil.
export function kopierMappingFraEconAgent(econagentMappe, aftale, stier) {
  const rod = clean(econagentMappe);
  if (!rod) throw new Error('EconAgent-mappen er ikke angivet. Angiv den på forsiden (Hent adgang fra EconAgent).');
  const kandidater = [path.join(rod, 'AgentData', String(aftale), `MappingKilde-${aftale}.xlsx`), path.join(rod, String(aftale), `MappingKilde-${aftale}.xlsx`)];
  const kilde = kandidater.find(f => fs.existsSync(f));
  if (!kilde) throw new Error(`EconAgent har ingen MappingKilde for aftale ${aftale}. Søgt i: ${kandidater.join(' | ')}`);
  const maal = mappingFil(stier, aftale);
  if (fs.existsSync(maal)) throw new Error(`Convert har allerede en MappingKilde for aftalen (${maal}). Den overskrives ikke.`);
  laesMappinger(kilde); // stop før kopiering, hvis filen har dubletter eller ikke kan læses
  fs.copyFileSync(kilde, maal, fs.constants.COPYFILE_EXCL);
  return { kilde, maal };
}

function kildeKontoplan(backupZip, workDir) {
  const e = findZipEntry(readZip(backupZip), 'GLAccountClient.csv', true);
  if (!e) return [];
  const p = path.join(workDir, 'masterdata-backup', 'GLAccountClient.csv');
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, e.read());
  return readUnicontaCsv(p, { allowEmpty: true }).rows;
}

// e-conomics momskoder til valg på siden (kode, navn og sats fra /vat-accounts)
export function momskodeListe(vatAccounts = []) {
  const m = new Map();
  for (const v of vatAccounts) { const k = clean(v?.vatCode); if (k && !m.has(k)) m.set(k, { kode: k, navn: clean(v?.name), sats: v?.ratePercentage ?? null }); }
  return [...m.values()].sort((a, b) => a.kode.localeCompare(b.kode, 'da'));
}

// Gyldige momskoder i e-conomic (samme regel som EconAgent: /vat-accounts og kontoernes momskoder)
export async function hentGyldigeMomskoder(aftale, { api } = {}) {
  const c = creds(aftale);
  await kontrollerAftale(aftale, c);
  const hent = api || (sti => getCollection({ baseUrl: BASE(), path: sti, appSecretToken: c.app, agreementGrantToken: c.grant }));
  const [accounts, vatAccounts] = await Promise.all(['/accounts', '/vat-accounts'].map(hent));
  return economicVatCodes(vatAccounts, accounts);
}

// Stamdata fra e-conomic til EconAgents dashboard (samme 9 GET-kald som EconAgents conversion-dashboard main). Kun læsning.
export async function hentEconomicStamdata(aftale, { api } = {}) {
  const c = creds(aftale);
  await kontrollerAftale(aftale, c);
  const hent = api || (sti => getCollection({ baseUrl: BASE(), path: sti, appSecretToken: c.app, agreementGrantToken: c.grant }));
  const stier = { ecoAccounts: '/accounts', ecoYears: '/accounting-years', journals: '/journals', customers: '/customers', suppliers: '/suppliers', customerGroups: '/customer-groups', supplierGroups: '/supplier-groups', economicPaymentTerms: '/payment-terms', economicVatAccounts: '/vat-accounts' };
  const svar = await Promise.all(Object.values(stier).map(hent));
  return Object.fromEntries(Object.keys(stier).map((k, i) => [k, svar[i]]));
}

export async function kontrol(aftale, stier, { api, periode = null } = {}) {
  const fund = [];  // { niveau: 'STOP'|'KONTROLLER', omraade, tekst }
  const c = creds(aftale);
  const self = await kontrollerAftale(aftale, c);
  const hent = api || (sti => getCollection({ baseUrl: BASE(), path: sti, appSecretToken: c.app, agreementGrantToken: c.grant }));
  const [accounts, vatAccounts, journals, years] = await Promise.all(['/accounts', '/vat-accounts', '/journals', '/accounting-years'].map(hent));

  // Kilde
  const valg = selectInputFiles(stier.input);
  const alle = readUnicontaCsv(valg.csvPath).rows;
  // v0.9.4: kun posteringer i den valgte periode (trin 3) – som motoren (makeFinanceRows med fra/til).
  // Regnskabsår, konti med bevægelser og momskoder på linjerne kontrolleres derfor kun for perioden. Linjer uden gyldig dato tælles med.
  const pFra = clean(periode?.fra), pTil = clean(periode?.til);
  const iPeriode = (pFra || pTil) ? alle.filter(r => { const d = isoDato(r['Dato']); return !d || ((!pFra || d >= pFra) && (!pTil || d <= pTil)); }) : alle;
  // v0.9.7: primoposteringer (Bogføringsnummer 0) importeres ikke af motoren (reskontro-converter, conversion-dashboard) og kræver derfor ingen konti
  const finans = iPeriode.filter(r => clean(r['Bogføringsnummer']) !== '0');
  const primo = iPeriode.length - finans.length;
  const kontoplan = kildeKontoplan(valg.backupZipPath, stier.work);
  const mapping = laesMappinger(mappingFil(stier, aftale));

  // Konti (EconAgent: bevægelseskonti + tilhørende sum-/overskriftskonti)
  const bevaegelser = [...new Set(finans.map(r => clean(r['Konto'])).filter(Boolean))];
  const valgte = selectRequiredChartAccounts({ conversion: { rows: [] }, sourceAccounts: kontoplan, economicAccounts: accounts, savedAccountMappings: { accounts: mapping.accounts }, sourcePostedAccounts: bevaegelser });
  const master = new Map(valgte.sourceAccounts.map(r => [clean(r.Account), r]));
  const mapped = no => clean(mapping.accounts.get(no)?.EconomicKonto) || no;
  const eco = new Set(accounts.map(a => clean(a.accountNumber)));
  const manglendeKonti = valgte.selected.filter(no => !eco.has(mapped(no))).sort(sortNr).map(no => ({
    uniconta: no, economic: mapped(no), navn: clean(master.get(no)?.Name), type: clean(master.get(no)?.AccountType), moms: clean(master.get(no)?.Vat),
    mappet: mapped(no) !== no, bevaegelse: valgte.active.includes(no),
  }));
  if (valgte.missingSource.length) fund.push({ niveau: 'STOP', omraade: 'Konti', tekst: `Konti med bevægelser mangler i Uniconta-kontoplanen: ${valgte.missingSource.join(', ')}` });
  if (manglendeKonti.length) fund.push({ niveau: 'STOP', omraade: 'Konti', tekst: `${manglendeKonti.length} konti findes ikke i e-conomic.` });

  // Momskoder (EconAgent: kode i e-conomic, ellers godkendt mapping i MappingKilde/Moms).
  // NETTO importerer ingen momskoder på linjerne, så koder på linjer har kun betydning ved BRUTTO.
  // Koder på konti, der skal oprettes, skal altid kunne mappes.
  const gyldige = economicVatCodes(vatAccounts, accounts);
  const kodeBrug = new Map();
  const tael = (k, felt) => { const s = clean(k); if (!s) return; const o = kodeBrug.get(s) || { linjer: 0, nyeKonti: 0 }; o[felt]++; kodeBrug.set(s, o); };
  for (const r of finans) tael(r['Moms'], 'linjer');
  for (const k of manglendeKonti) tael(k.moms, 'nyeKonti');
  const moms = [...kodeBrug.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([kode, brug]) => {
    const r = resolveVat(kode, gyldige, mapping.vats.get(kode));
    // Ved BRUTTO kræver motoren altid en valgt EconomicVærdi i MappingKilde/Moms, også når koden findes i e-conomic
    // (econagent/Program/UnicontaImport/gross-vat.mjs, applyGrossVat). Vises separat, så kontrollen svarer til motoren.
    const valgt = clean(mapping.vats.get(kode)?.EconomicVærdi);
    const brutto = !brug.linjer ? 'ikke relevant' : !valgt ? 'mangler' : gyldige.has(valgt) ? 'ok' : 'ugyldig';
    return { uniconta: kode, economic: r.code, ok: r.safe, maade: r.mode, tekst: r.reason, bruttoMapping: valgt, brutto, ...brug };
  });
  const momsStop = moms.filter(m => !m.ok && m.nyeKonti), momsBrutto = moms.filter(m => !m.ok && !m.nyeKonti);
  if (momsStop.length) fund.push({ niveau: 'STOP', omraade: 'Moms', tekst: `Momskoder på konti, der skal oprettes, kan ikke mappes sikkert: ${momsStop.map(m => m.uniconta).join(', ')}` });
  if (momsBrutto.length) fund.push({ niveau: 'KONTROLLER', omraade: 'Moms', tekst: `Momskoder på linjer uden sikker mapping: ${momsBrutto.map(m => m.uniconta).join(', ')}. Har kun betydning ved BRUTTO (import med momskoder).` });
  const bruttoMangler = moms.filter(m => m.brutto === 'mangler' || m.brutto === 'ugyldig');
  if (bruttoMangler.length) fund.push({ niveau: 'KONTROLLER', omraade: 'Moms (brutto)', tekst: `Ved BRUTTO skal EconomicVærdi være udfyldt i MappingKilde, fanen Moms, for: ${bruttoMangler.map(m => m.uniconta + (m.brutto === 'ugyldig' ? ` (${m.bruttoMapping} findes ikke i e-conomic)` : '')).join(', ')}. Netto påvirkes ikke.` });

  // Kladde: præcis én med det aftalte navn. Indhold læses, men ændres ikke.
  const navn = IMPORT.kladdenavn;
  const kladder = journals.filter(j => clean(j.name) === navn);
  let kladde = { navn, antal: kladder.length, nummer: null, linjer: null };
  if (kladder.length !== 1) fund.push({ niveau: 'STOP', omraade: 'Kladde', tekst: `Kassekladden '${navn}' skal findes præcis én gang i e-conomic (fundet ${kladder.length}).` });
  else {
    const linjer = await hent(`/journals/${kladder[0].journalNumber}/entries`);
    kladde = { ...kladde, nummer: kladder[0].journalNumber, linjer: linjer.length };
    if (linjer.length) fund.push({ niveau: 'KONTROLLER', omraade: 'Kladde', tekst: `Kassekladden '${navn}' er ikke tom (${linjer.length} linjer). En almindelig import kræver en tom kladde.` });
  }

  // Regnskabsår skal dække alle datoer i kilden
  const aar = years.map(y => ({ navn: clean(y.year), fra: clean(y.fromDate).slice(0, 10), til: clean(y.toDate).slice(0, 10) })).sort((a, b) => a.fra.localeCompare(b.fra));
  const datoer = [...new Set(finans.map(r => isoDato(r['Dato'])).filter(Boolean))];
  const udenfor = datoer.filter(d => !aar.some(y => y.fra <= d && d <= y.til)).sort();
  if (udenfor.length) fund.push({ niveau: 'STOP', omraade: 'Regnskabsår', tekst: `${udenfor.length} datoer ligger uden for e-conomics regnskabsår (${udenfor[0]} – ${udenfor[udenfor.length - 1]}). Opret de manglende regnskabsår i e-conomic.` });

  const status = fund.some(f => f.niveau === 'STOP') ? 'STOP' : fund.length ? 'KONTROLLER' : 'KLAR';
  const resultat = {
    aftale: String(aftale), firmanavn: clean(self.company?.name), status, fund,
    periode: (pFra || pTil) ? { fra: pFra || null, til: pTil || null, posterIAlt: alle.length } : null, primoUdeladt: primo,
    kilde: { totalbackup: path.basename(valg.backupZipPath), poster: finans.length, kontiMedBevaegelse: valgte.active.length, kontiValgt: valgte.selected.length },
    mappingKilde: mapping.fil ? { fil: path.basename(mapping.fil), konti: mapping.accounts.size, moms: mapping.vats.size } : null,
    konti: { economic: accounts.length, mangler: manglendeKonti },
    moms, kladde, regnskabsaar: aar, kontrolleret: new Date().toISOString(),
    regnskabsaarMangler: udenfor.length ? { antal: udenfor.length, fra: udenfor[0], til: udenfor[udenfor.length - 1] } : null,
    economicMomskoder: momskodeListe(vatAccounts),
  };
  // Log i work\kontrol (projektregel: hver kørsel logges)
  const logMappe = path.join(stier.work, 'kontrol');
  fs.mkdirSync(logMappe, { recursive: true });
  const logFil = path.join(logMappe, `kontrol-${resultat.kontrolleret.replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(logFil, JSON.stringify(resultat, null, 2));
  return { ...resultat, logFil };
}
