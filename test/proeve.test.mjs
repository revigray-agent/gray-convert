// Prøvekonvertering (v0.4a): EconAgents motor i sandkasse. Testdata er EconAgents anonymiserede fixtures (Testvirksomhed ApS).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { tempMiljoe } from './hjaelp.mjs';

const rod = tempMiljoe();
const { proevekonvertering, tjekValg, OMFANG } = await import('../src/proeve.mjs');
const FIX = fileURLToPath(new URL('./fixtures/', import.meta.url));
const A = '2460110';
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

function kunde(navn, { historik = false } = {}) {
  const aftaleMappe = path.join(rod, navn, 'GFinans', A);
  const st = { aftaleMappe, input: path.join(aftaleMappe, 'input'), output: path.join(aftaleMappe, 'output'), work: path.join(aftaleMappe, 'work') };
  for (const d of [st.input, st.output, st.work]) fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(path.join(FIX, 'MappingKilde.xlsx'), path.join(aftaleMappe, `MappingKilde-${A}.xlsx`));
  if (historik) fs.copyFileSync(path.join(FIX, 'ImportHistorik-test-efter-import.json'), path.join(aftaleMappe, `ImportHistorik-${A}.json`));
  return st;
}
const vaelgInput = () => ({ csvPath: path.join(FIX, 'Finansposter.csv'), backupZipPath: path.join(FIX, 'Uniconta-backup.zip'), zipPath: null });

test('valg kontrolleres før kørsel', () => {
  assert.deepEqual(tjekValg({}), { fra: '', til: '', omfang: 'full', moms: 'net' });
  assert.throws(() => tjekValg({ fra: '2026-02-30' }), /kan ikke forstås/);
  assert.throws(() => tjekValg({ fra: '2026-02-01', til: '2026-01-01' }), /efter/);
  assert.throws(() => tjekValg({ omfang: 'alt' }), /Ukendt omfang/);
  assert.throws(() => tjekValg({ moms: 'brutto' }), /netto eller brutto/);
  assert.equal(OMFANG.finance, 'Kun finans');
});

test('kun finans, netto: alle linjer, balance, afstemning pr. konto og kundens filer urørte', async () => {
  const st = kunde('k1');
  const mk = path.join(st.aftaleMappe, `MappingKilde-${A}.xlsx`), foer = sha(mk);
  const r = await proevekonvertering(A, st, { omfang: 'finance', moms: 'net' }, { vaelgInput });
  assert.equal(r.ok, true, r.fejl);
  assert.equal(r.kilde.valgte, 2707);
  assert.equal(r.resultat.linjer, 2707);
  assert.deepEqual(r.resultat.typer, { Finansbilag: 2707 });
  assert.equal(r.resultat.balance, 0);
  assert.equal(r.afstemning.ok, true);
  assert.equal(r.afstemning.antalAfvigelser, 0);
  assert.equal(r.historik.fandtes, false);
  assert.equal(r.historik.nyeLinjer, 2707);
  assert.equal(r.originaler.uroert, true);
  assert.equal(sha(mk), foer);
  assert.equal(fs.existsSync(path.join(st.aftaleMappe, `ImportHistorik-${A}.json`)), false, 'ImportHistorik må ikke oprettes hos kunden');
  assert.ok(r.sandkasse.importfil.endsWith(`EconAgent-reskontro-import-${A}.csv`));
  assert.equal(r.mappe, path.join(st.work, 'proevekonvertering', r.korsel));
  assert.ok(fs.existsSync(path.join(r.mappe, r.sandkasse.importfil)));
  assert.equal(r.importfilSti, path.join(r.mappe, r.sandkasse.importfil));
  assert.ok(fs.existsSync(path.join(st.work, 'proevekonvertering', r.korsel, 'resultat.json')));
  assert.deepEqual(fs.readdirSync(st.output), [], 'output-mappen hos kunden røres ikke');
});

test('brutto 2026 giver samme tal som EconAgents egen momstest (1528 kildelinjer -> 1160) og afstemmer', async () => {
  const st = kunde('k2');
  const r = await proevekonvertering(A, st, { fra: '2026-01-01', omfang: 'finance', moms: 'gross' }, { vaelgInput });
  assert.equal(r.ok, true, r.fejl);
  assert.equal(r.kilde.valgte, 1528);
  assert.equal(r.resultat.linjer, 1160);
  assert.equal(r.resultat.balance, 0);
  assert.equal(r.afstemning.antalAfvigelser, 0);
  assert.deepEqual(r.resultat.momsplan.map(x => [x.sourceCode, x.economicCode]).sort(), [['EUv', 'IVEU'], ['I', 'I25'], ['U', 'U25']]);
});

test('motorens STOP vises som resultat, og kundens ImportHistorik er urørt', async () => {
  const st = kunde('k3', { historik: true });
  const ih = path.join(st.aftaleMappe, `ImportHistorik-${A}.json`), foer = sha(ih);
  // EconAgent 2.6.8 stopper på HF2 med testdataene ved fuld konvertering (kendt, se EconAgents VERSIONSLOG).
  const r = await proevekonvertering(A, st, { omfang: 'full' }, { vaelgInput });
  assert.equal(r.ok, false);
  assert.match(r.fejl, /HF2/);
  assert.equal(r.originaler.uroert, true);
  assert.equal(sha(ih), foer);
});

test('kun én kørsel ad gangen pr. aftale', async () => {
  const st = kunde('k4');
  const a = proevekonvertering(A, st, { omfang: 'finance' }, { vaelgInput });
  await assert.rejects(proevekonvertering(A, st, { omfang: 'finance' }, { vaelgInput }), /allerede/);
  await a;
});

test('Opret MappingKilde: fuldt udfyldt ark ændres ikke og gemmes ikke', async () => {
  const { opretMappingKilde } = await import('../src/proeve.mjs');
  const st = kunde('k5');
  const mk = path.join(st.aftaleMappe, `MappingKilde-${A}.xlsx`), foer = sha(mk);
  const r = await opretMappingKilde(A, st, { vaelgInput });
  assert.equal(r.ok, true, r.fejl);
  assert.equal(r.aendret, false);
  assert.equal(r.gemt, false);
  assert.ok(r.konti > 0);
  assert.equal(sha(mk), foer);
  assert.equal(fs.existsSync(`${mk}.previous`), false);
});

test('Opret MappingKilde uden ark: Excel-trinnet kræves; kunden får ingen halv fil', { skip: process.platform === 'win32' && 'kræver Excel – afprøves manuelt på 2471807' }, async () => {
  const { opretMappingKilde } = await import('../src/proeve.mjs');
  const st = kunde('k6');
  const mk = path.join(st.aftaleMappe, `MappingKilde-${A}.xlsx`);
  fs.rmSync(mk);
  const r = await opretMappingKilde(A, st, { vaelgInput });
  assert.equal(r.ok, false);
  assert.match(r.fejl, /Excel på Windows/);
  assert.equal(r.gemt, false);
  assert.equal(fs.existsSync(mk), false);
});

test('meldingen siger, hvad der allerede kører', async () => {
  const { opretMappingKilde } = await import('../src/proeve.mjs');
  const st = kunde('k7');
  const a = opretMappingKilde(A, st, { vaelgInput });
  await assert.rejects(proevekonvertering(A, st, { omfang: 'finance' }, { vaelgInput }), /allerede en udfyldning af MappingKilde/);
  await a;
  const b = proevekonvertering(A, st, { omfang: 'finance' }, { vaelgInput });
  await assert.rejects(opretMappingKilde(A, st, { vaelgInput }), /allerede en prøvekonvertering/);
  await b;
});

const tomEco = (ekstra = {}) => ({ ecoAccounts: [], ecoYears: [], journals: [{ journalNumber: 8, name: 'EconAgent' }], customers: [], suppliers: [], customerGroups: [], supplierGroups: [], economicPaymentTerms: [], economicVatAccounts: [], ...ekstra });

test('stamdata (EconAgents dashboard): blokeringer, filer i output og intet ændret hos kunden', async () => {
  const { kontrolStamdata, STAMDATA_MAPPE } = await import('../src/proeve.mjs');
  process.env.GRAY_CONVERT_TEST_EKSPORT = '1';
  const st = kunde('k8', { historik: false });
  const mk = path.join(st.aftaleMappe, `MappingKilde-${A}.xlsx`), foer = sha(mk);
  const r = await kontrolStamdata(A, st, tomEco(), { vaelgInput, omfang: 'finance' });
  assert.equal(r.ok, true, r.fejl);
  assert.equal(r.uroert, true);
  assert.equal(sha(mk), foer);
  assert.ok(r.blokeringer.some(b => /finanskonti mangler/.test(b)), JSON.stringify(r.blokeringer));
  assert.ok(r.blokeringer.some(b => /regnskabsår mangler/.test(b)));
  assert.ok(r.lister.konti.length > 0);
  const maal = path.join(st.output, STAMDATA_MAPPE);
  assert.equal(r.mappeOutput, maal);
  assert.ok(r.filer.some(f => f.navn === 'Dashboard.xlsx') && r.filer.every(f => fs.existsSync(f.sti)));
  assert.equal(fs.existsSync(path.join(r.mappe, 'economic.json')), false, 'e-conomic-data slettes efter kørslen');
  // Anden kørsel: tidligere indhold flyttes til work\arkiv (intet slettes)
  const r2 = await kontrolStamdata(A, st, tomEco(), { vaelgInput, omfang: 'finance' });
  assert.ok(r2.arkiveret && fs.existsSync(path.join(r2.arkiveret, 'Dashboard.xlsx')));
  delete process.env.GRAY_CONVERT_TEST_EKSPORT;
});

test('v0.9.2: kopieret skabelon regnes som tom og bevares, hvis udfyldningen fejler', { skip: process.platform === 'win32' && 'kræver Excel – afprøves manuelt' }, async () => {
  const { opretMappingKilde } = await import('../src/proeve.mjs');
  const { laesMappinger } = await import('../src/kontrol.mjs');
  const K = await import('../src/kunde.mjs');
  const st = kunde('k8');
  const mk = path.join(st.aftaleMappe, `MappingKilde-${A}.xlsx`);
  fs.rmSync(mk);
  assert.equal(K.kopierMappingSkabelon(st, A), true);
  assert.equal(laesMappinger(mk).accounts.size, 0, 'tom');
  const foer = sha(mk);
  const r = await opretMappingKilde(A, st, { vaelgInput });
  assert.equal(r.ok, false);
  assert.equal(r.excel, true, 'Excel-fejl giver Excel-råd');
  assert.equal(sha(mk), foer, 'skabelonen er uændret hos kunden');
});
