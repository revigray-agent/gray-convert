// v0.9.3: "Kun finans" bruger ikke kunder og leverandører – en dublet blandt leverandørerne stopper ikke
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempMiljoe, lavZip } from './hjaelp.mjs';
import { readZip } from '../econagent/Program/src/zip-read.mjs';

const rod = tempMiljoe();
const { proevekonvertering, opretMappingKilde, kontrolStamdata } = await import('../src/proeve.mjs');
const FIX = fileURLToPath(new URL('./fixtures/', import.meta.url));
const A = '2460110';

// Kopi af testbackuppen, hvor første leverandør står to gange
const dubletZip = await (async () => {
  const filer = [...readZip(path.join(FIX, 'Uniconta-backup.zip')).values()].map(e => [e.name, e.read()]);
  const c = filer.find(([n]) => n === 'CreditorClient.csv');
  const linjer = c[1].toString('latin1').split(/\r?\n/).filter(Boolean);
  c[1] = Buffer.from([...linjer, linjer[1]].join('\r\n') + '\r\n', 'latin1');
  return lavZip(path.join(rod, 'dublet.zip'), filer);
})();
const vaelgInput = () => ({ csvPath: path.join(FIX, 'Finansposter.csv'), backupZipPath: dubletZip, zipPath: null });
function kunde(navn, historik = null) {
  const aftaleMappe = path.join(rod, navn, 'GFinans', A);
  const st = { aftaleMappe, input: path.join(aftaleMappe, 'input'), output: path.join(aftaleMappe, 'output'), work: path.join(aftaleMappe, 'work') };
  for (const d of [st.input, st.output, st.work]) fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(path.join(FIX, 'MappingKilde.xlsx'), path.join(aftaleMappe, `MappingKilde-${A}.xlsx`));
  if (historik) fs.copyFileSync(path.join(FIX, historik), path.join(aftaleMappe, `ImportHistorik-${A}.json`));
  return st;
}

test('Kun finans: prøvekonvertering og MappingKilde kører trods dublet-leverandør; fuld stopper med forståelig tekst', async () => {
  const st = kunde('k1');
  const p = await proevekonvertering(A, st, { omfang: 'finance' }, { vaelgInput });
  assert.equal(p.ok, true, p.fejl);
  assert.ok(p.resultat.linjer > 0);
  const m = await opretMappingKilde(A, st, { vaelgInput, omfang: 'finance' });
  assert.equal(m.ok, true, m.fejl);
  const f = await opretMappingKilde(A, st, { vaelgInput, omfang: 'full' });
  assert.equal(f.ok, false);
  assert.match(f.fejl, /^Leverandøren med nummer \S+ står 2 gange i Uniconta-backuppen/);
});

test('Kun finans med tidligere reskontro i ImportHistorik: motoren går den fulde vej (som EconAgent)', async () => {
  const st = kunde('k2', 'ImportHistorik-test-efter-import.json');
  const h = JSON.parse(fs.readFileSync(path.join(st.aftaleMappe, `ImportHistorik-${A}.json`), 'utf8'));
  assert.ok(Object.values(h.entries).some(e => e.row?.type && e.row.type !== 'Finansbilag'), 'testdata har reskontro');
  const m = await opretMappingKilde(A, st, { vaelgInput, omfang: 'finance' });
  assert.equal(m.ok, false); assert.match(m.fejl, /står 2 gange/);
});

test('stamdata ved Kun finans: kunder og leverandører markeres som ikke relevante', async () => {
  process.env.GRAY_CONVERT_TEST_EKSPORT = '1';
  const st = kunde('k3');
  const tomEco = { ecoAccounts: [], ecoYears: [], journals: [{ journalNumber: 8, name: 'EconAgent' }], customers: [], suppliers: [], customerGroups: [], supplierGroups: [], economicPaymentTerms: [], economicVatAccounts: [] };
  const r = await kontrolStamdata(A, st, tomEco, { vaelgInput, omfang: 'finance', periode: { fra: '2026-01-01', til: '2026-12-31' } });
  assert.equal(r.ok, true, r.fejl);
  assert.deepEqual([r.omfang, r.sider], ['finance', []]);
  assert.deepEqual(r.periode, { fra: '2026-01-01', til: '2026-12-31' }, 'v0.9.7: perioden fra trin 3 bruges');
  delete process.env.GRAY_CONVERT_TEST_EKSPORT;
});
