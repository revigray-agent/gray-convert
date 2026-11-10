// v0.3: kontrol før import (konti, moms, kladde, regnskabsår). Falsk e-conomic og syntetiske Uniconta-filer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempMiljoe, falskEconomic, lavZip } from './hjaelp.mjs';

const rod = tempMiljoe();
const fe = await falskEconomic();
const H = await import('../src/hemmelig.mjs');
const K = await import('../src/kunde.mjs');
const { kontrol, laesMappinger, kopierMappingFraEconAgent, mappingFil } = await import('../src/kontrol.mjs');
test.after(() => fe.luk());

H.gem('app', { appSecret: 'app-secret-12345678901234567890' });
H.gem('aftale-2465930', 'grant-2465930-abcdefghijklmnopqrstuvwxyz');
const klient = path.join(rod, 'klientdata');
fs.mkdirSync(path.join(klient, '225 Nevola ApS'), { recursive: true });
const st = K.gemKundenr('2465930', '225', klient);

const GL = 'Date;DocumentDate;Account;Name;AccountType;DCType;DCAccount;Voucher;VoucherLine;Invoice;JournalPostedId;Amount;Text;Origin;Correction;Canceled;Void;NumberSerie;Vat;AmountVat;AmountBase;Currency;AmountCur;DocumentRef;Project;PrCategory';
const gl = (dato, konto, beloeb, bilag, moms = '') => `${dato};;${konto};K${konto};Drift;Finans;;${bilag};1;;1;${beloeb};T;;0;0;0;2025;${moms};;;DKK;;0;;`;
await lavZip(path.join(st.input, 'Uniconta Backup.zip'), {
  'CompanyClient.csv': 'PrimaryKeyId;CompanyName\n1;Nevola ApS\n',
  'GLTransClient.csv': [GL, gl('02-01-25', '1000', '-100,00', '1', 'U'), gl('02-01-25', '5600', '100,00', '1'), gl('03-02-26', '1000', '-50,00', '2', 'EUv'), gl('03-02-26', '7000', '50,00', '2')].join('\n') + '\n',
  'GLAccountClient.csv': 'Account;Name;AccountType;Vat;Sum\n1000;Salg;Indtægt;U;\n5600;Bank;Bank;;\n7000;EU-køb;Udgift;EUy;\n',
  'CreditorGroupClient.csv': 'Group;SummeryAccount\n', 'DebtorGroupClient.csv': 'Group;SummeryAccount\n',
});

const eco = ({ konti = ['1000', '5600', '7000'], kladder = [{ journalNumber: 3, name: 'EconAgent' }], linjer = [], aar = [['2025', '2025-01-01', '2025-12-31'], ['2026', '2026-01-01', '2026-12-31']] } = {}) => async sti => {
  if (sti === '/accounts') return konti.map(n => ({ accountNumber: Number(n), vatAccount: n === '1000' ? { vatCode: 'U25' } : undefined }));
  if (sti === '/vat-accounts') return [{ vatCode: 'U25' }, { vatCode: 'IVEU' }, { vatCode: 'IYEU' }];
  if (sti === '/journals') return kladder;
  if (sti === '/accounting-years') return aar.map(([year, fromDate, toDate]) => ({ year, fromDate, toDate }));
  if (/^\/journals\/\d+\/entries$/.test(sti)) return linjer;
  throw new Error('ukendt ' + sti);
};

// Minimal XLSX (inline strings) til MappingKilde
async function lavMappingKilde(fil, faner) {
  const filer = { 'xl/_rels/workbook.xml.rels': '<Relationships>' + Object.keys(faner).map((_, i) => `<Relationship Id="r${i}" Target="worksheets/s${i}.xml"/>`).join('') + '</Relationships>' };
  filer['xl/workbook.xml'] = '<workbook><sheets>' + Object.keys(faner).map((n, i) => `<sheet name="${n}" r:id="r${i}"/>`).join('') + '</sheets></workbook>';
  Object.values(faner).forEach((rows, i) => {
    filer[`xl/worksheets/s${i}.xml`] = '<worksheet><sheetData>' + rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => `<c r="${String.fromCharCode(65 + ci)}${ri + 1}" t="inlineStr"><is><t>${v}</t></is></c>`).join('') + '</row>').join('') + '</sheetData></worksheet>';
  });
  return lavZip(fil, filer);
}

test('KLAR: konti og momskoder findes, kladden er tom, regnskabsår dækker; resultatet logges i work', async () => {
  const r = await kontrol('2465930', st, { api: eco() });
  assert.equal(r.firmanavn, 'Testfirma 2465930 ApS');
  assert.equal(r.status, 'KONTROLLER', JSON.stringify(r.fund)); // U og EUv på linjer uden mapping (kun betydning ved BRUTTO)
  assert.deepEqual(r.fund.map(f => f.omraade), ['Moms', 'Moms (brutto)']);
  assert.match(r.fund[1].tekst, /EUv, U\./);
  assert.deepEqual(r.konti.mangler, []);
  assert.deepEqual([r.kladde.nummer, r.kladde.linjer], [3, 0]);
  assert.ok(fs.existsSync(r.logFil) && r.logFil.startsWith(path.join(st.work, 'kontrol')));
});

test('STOP: manglende konto, kladde og regnskabsår; momskode på ny konto uden mapping', async () => {
  const r = await kontrol('2465930', st, { api: eco({ konti: ['1000', '5600'], kladder: [], aar: [['2025', '2025-01-01', '2025-12-31']] }) });
  assert.equal(r.status, 'STOP');
  assert.deepEqual(r.konti.mangler.map(k => [k.uniconta, k.moms]), [['7000', 'EUy']]);
  const omr = r.fund.filter(f => f.niveau === 'STOP').map(f => f.omraade);
  assert.deepEqual(omr.sort(), ['Kladde', 'Konti', 'Moms', 'Regnskabsår']);
  assert.match(r.fund.find(f => f.omraade === 'Regnskabsår').tekst, /2026-02-03/);
  assert.deepEqual(r.regnskabsaarMangler, { antal: 1, fra: '2026-02-03', til: '2026-02-03' });
});

test('v0.9.4: regnskabsår kontrolleres kun for perioden i trin 3', async () => {
  const api = eco({ aar: [['2025', '2025-01-01', '2025-12-31']] });
  const alt = await kontrol('2465930', st, { api });
  assert.ok(alt.regnskabsaarMangler, 'uden periode: 2026-datoen mangler');
  const r = await kontrol('2465930', st, { api, periode: { fra: '2025-01-01', til: '2025-12-31' } });
  assert.equal(r.regnskabsaarMangler, null);
  assert.ok(!r.fund.some(f => f.omraade === 'Regnskabsår'));
  assert.ok(r.periode && r.kilde.poster < r.periode.posterIAlt);
});

test('ikke-tom kladde giver KONTROLLER, ikke STOP', async () => {
  const r = await kontrol('2465930', st, { api: eco({ linjer: [{ entryNumber: 1 }] }) });
  assert.ok(r.fund.some(f => f.omraade === 'Kladde' && f.niveau === 'KONTROLLER'));
  assert.notEqual(r.status, 'STOP');
});

test('MappingKilde: kontomapping og momsmapping bruges; dubletter giver STOP', async () => {
  const fil = mappingFil(st, '2465930');
  await lavMappingKilde(fil, {
    Konti: [['UnicontaKonto', 'Kontonavn', 'EconomicKonto'], ['7000', 'EU-køb', '7010']],
    Moms: [['Kildeværdi', 'Kildebeskrivelse', 'EconomicVærdi'], ['U', '', 'U25'], ['EUv', '', 'IVEU'], ['EUy', '', 'IYEU']],
  });
  const r = await kontrol('2465930', st, { api: eco({ konti: ['1000', '5600', '7010'] }) });
  assert.equal(r.status, 'KLAR', JSON.stringify(r.fund));
  assert.deepEqual(r.moms.map(m => [m.uniconta, m.economic, m.maade]), [['EUv', 'IVEU', 'mapped'], ['U', 'U25', 'mapped']]);
  assert.deepEqual([r.mappingKilde.konti, r.mappingKilde.moms], [1, 3]);
  assert.deepEqual(r.moms.map(m => [m.uniconta, m.brutto, m.bruttoMapping]), [['EUv', 'ok', 'IVEU'], ['U', 'ok', 'U25']]);
  await lavMappingKilde(fil, { Konti: [['UnicontaKonto', 'EconomicKonto'], ['7000', '7010'], ['7000', '7020']] });
  assert.throws(() => laesMappinger(fil), /Dubleret nøgle '7000'/);
  fs.rmSync(fil);
});

test('kopiér MappingKilde fra EconAgent: kopierer én gang og overskriver aldrig', async () => {
  const ea = path.join(rod, 'EconAgent');
  const kilde = path.join(ea, 'AgentData', '2465930', 'MappingKilde-2465930.xlsx');
  await lavMappingKilde(kilde, { Konti: [['UnicontaKonto', 'EconomicKonto'], ['7000', '7010']] });
  const r = kopierMappingFraEconAgent(ea, '2465930', st);
  assert.equal(r.maal, mappingFil(st, '2465930'));
  assert.deepEqual(fs.readFileSync(r.maal), fs.readFileSync(kilde));
  assert.throws(() => kopierMappingFraEconAgent(ea, '2465930', st), /overskrives ikke/);
  assert.throws(() => kopierMappingFraEconAgent(ea, '2460110', st), /ingen MappingKilde/);
});

test('kontrollen sender kun GET til e-conomic', async () => {
  const metoder = new Set();
  const orig = globalThis.fetch;
  globalThis.fetch = (url, o = {}) => { metoder.add(o.method || 'GET'); return orig(url, o); };
  try { await kontrol('2465930', st, { api: eco() }); } finally { globalThis.fetch = orig; }
  assert.deepEqual([...metoder], ['GET']);
});

test('brutto kræver valgt EconomicVærdi, også når koden findes i e-conomic (som motoren)', async () => {
  const fil = mappingFil(st, '2465930');
  await lavMappingKilde(fil, { Moms: [['Kildeværdi', 'EconomicVærdi'], ['EUv', 'FINDESIKKE']] });
  const r = await kontrol('2465930', st, { api: eco({ konti: ['1000', '5600', '7000'] }) });
  const m = Object.fromEntries(r.moms.map(x => [x.uniconta, x.brutto]));
  assert.equal(m.EUv, 'ugyldig');
  assert.equal(m.U, 'mangler');
  assert.match(r.fund.find(f => f.omraade === 'Moms (brutto)').tekst, /EUv \(FINDESIKKE findes ikke i e-conomic\), U\./);
  fs.rmSync(fil);
});

test('v0.9.7: primoposteringer (bogføringsnr. 0) kræver ingen konti – som motoren', async () => {
  fs.mkdirSync(path.join(klient, '226 Primo ApS'), { recursive: true });
  const st2 = K.gemKundenr('2465931', '226', klient);
  H.gem('aftale-2465931', 'grant-2465931-abcdefghijklmnopqrstuvwxyz');
  const glP = (dato, konto, beloeb, bilag, bogf) => `${dato};;${konto};K${konto};Status;Finans;;${bilag};1;;${bogf};${beloeb};T;;0;0;0;2025;;;;DKK;;0;;`;
  await lavZip(path.join(st2.input, 'Uniconta Backup.zip'), {
    'CompanyClient.csv': 'PrimaryKeyId;CompanyName\n1;Primo ApS\n',
    'GLTransClient.csv': [GL, glP('01-01-25', '9681', '-10,00', '0', '0'), glP('01-01-25', '5600', '10,00', '0', '0'), glP('02-01-25', '1000', '-100,00', '1', '1'), glP('02-01-25', '5600', '100,00', '1', '1')].join('\n') + '\n',
    'GLAccountClient.csv': 'Account;Name;AccountType;Vat;Sum\n1000;Salg;Indtægt;;\n5600;Bank;Bank;;\n9681;Skyldig moms primo året;Status;;\n',
    'CreditorGroupClient.csv': 'Group;SummeryAccount\n', 'DebtorGroupClient.csv': 'Group;SummeryAccount\n',
  });
  const r = await kontrol('2465931', st2, { api: eco({ konti: ['1000', '5600'] }), periode: { fra: '2025-01-01', til: '2025-12-31' } });
  assert.equal(r.primoUdeladt, 2);
  assert.ok(!r.fund.some(f => f.omraade === 'Konti'), JSON.stringify(r.fund));
  assert.equal(r.kilde.poster, 2);
});
