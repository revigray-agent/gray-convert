// v0.7.0: bilag til kassekladden med EconAgents bilagsmotor (falsk e-conomic og Documents API, EconAgents testdata)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { tempMiljoe } from './hjaelp.mjs';

const rod = tempMiljoe();
const { forberedBilag, startBilag, bilagStatus, bilagshistorikFil, BILAG_MAPPE } = await import('../src/proeve.mjs');
const FIX = fileURLToPath(new URL('./fixtures/', import.meta.url));
const A = '2460110';
const vaelgInput = () => ({ csvPath: path.join(FIX, 'Bilag-source-test.csv'), backupZipPath: path.join(FIX, 'Uniconta-backup.zip'), zipPath: path.join(FIX, 'Bilag-test.zip') });
const eco = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/self') return send({ agreementNumber: Number(A) });
  if (u.pathname === '/journals') return send({ collection: [{ journalNumber: 1, name: 'EconAgent' }], pagination: {} });
  if (u.pathname === '/journals/1/vouchers') return send({ collection: [{ accountingYear: { year: 2025 }, voucherNumber: 777, entries: { financeVouchers: [{ entryNumber: 1, date: '2025-01-10', voucherNumber: 777, amountBaseCurrency: 100, account: { accountNumber: 1000 } }] } }], pagination: {} });
  send({ collection: [], pagination: {} });
});
await new Promise(r => eco.listen(0, '127.0.0.1', r));
test.after(() => eco.close());
const ekstra = { baseUrl: `http://127.0.0.1:${eco.address().port}`, cfg: { adminCentralUrl: 'https://x' } };
const dok = path.join(rod, 'dokumenter.json');
fs.writeFileSync(dok, JSON.stringify({ eksisterende: [] }));
process.env.GRAY_CONVERT_TEST_DOKUMENTER = dok;

const aftaleMappe = path.join(rod, '002 Test', 'GFinans', A);
const st = { aftaleMappe, input: path.join(aftaleMappe, 'input'), output: path.join(aftaleMappe, 'output'), work: path.join(aftaleMappe, 'work') };
for (const d of [st.input, st.output, st.work]) fs.mkdirSync(d, { recursive: true });
const hemmelig = { app: 'a', grant: 'g' };

test('forbered: kontrolrapport uden upload; bilags-ZIP kræves', async () => {
  await assert.rejects(forberedBilag(A, st, {}, hemmelig, ekstra, { vaelgInput: () => ({ ...vaelgInput(), zipPath: null }) }), /ingen ZIP med fysiske bilag/);
  const r = await forberedBilag(A, st, {}, hemmelig, ekstra, { vaelgInput });
  assert.equal(r.ok, true, r.fejl);
  assert.equal(r.klar, 1);
  assert.match(r.plan, /^[0-9a-f]{64}$/);
  assert.deepEqual(r.status, { KLAR: 1 });
  assert.equal(r.linjer[0].bilag, '777');
  assert.equal(fs.existsSync(bilagshistorikFil(st, A)), false, 'intet er sendt, så ingen historik');
  assert.ok(r.filer.some(f => f.navn === 'Bilagsrapport.csv'));
});

test('upload: kræver bekræftelse; uploader, gemmer bilagshistorik hos kunden og sender aldrig samme fil igen', async () => {
  const f = await forberedBilag(A, st, {}, hemmelig, ekstra, { vaelgInput });
  assert.throws(() => startBilag(A, st, {}, { plan: f.plan, bekraeftelse: '1' }, hemmelig, ekstra, { vaelgInput }), /Skriv aftalenummeret/);
  startBilag(A, st, {}, { plan: f.plan, bekraeftelse: A }, hemmelig, ekstra, { vaelgInput, bruger: 'Jesper' });
  while (bilagStatus(A).koerer) await new Promise(r => setTimeout(r, 100));
  const r = bilagStatus(A).resultat;
  assert.equal(r.ok, true, r.fejl);
  assert.equal(r.bruger, 'Jesper', 'v0.9.0: brugernavn i resultatet');
  { const korsler = fs.readdirSync(path.join(st.work, 'bilag')).sort(); const sidste = path.join(st.work, 'bilag', korsler.at(-1));
    assert.match(fs.readFileSync(path.join(sidste, 'koersel.log'), 'utf8'), /Kørt af bruger: Jesper/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(sidste, 'resultat.json'), 'utf8')).bruger, 'Jesper'); }
  assert.deepEqual(r.status, { 'UPLOAD OK': 1 });
  assert.equal(r.historikGemt, true);
  const h = JSON.parse(fs.readFileSync(bilagshistorikFil(st, A), 'utf8'));
  assert.equal(Object.keys(h.completed).length, 1);
  assert.ok(fs.existsSync(path.join(st.output, BILAG_MAPPE, 'Bilagsrapport.csv')));
  // Næste forberedelse: Documents API viser dokumentet, og historikken husker det
  fs.writeFileSync(dok, JSON.stringify({ eksisterende: [{ number: 1001, accountingYear: '2025', voucherNumber: 777 }] }));
  const igen = await forberedBilag(A, st, {}, hemmelig, ekstra, { vaelgInput });
  assert.equal(igen.klar, 0);
  assert.deepEqual(igen.status, { 'ALLEREDE UPLOAD OK': 1 });
});

test('upload stopper, hvis listen over klare bilag er ændret', async () => {
  fs.writeFileSync(dok, JSON.stringify({ eksisterende: [] }));
  fs.rmSync(bilagshistorikFil(st, A));
  startBilag(A, st, {}, { plan: 'b'.repeat(64), bekraeftelse: A }, hemmelig, ekstra, { vaelgInput });
  while (bilagStatus(A).koerer) await new Promise(r => setTimeout(r, 100));
  const r = bilagStatus(A).resultat;
  assert.equal(r.ok, false);
  assert.match(r.fejl, /ændret siden "Forbered bilag"/);
  assert.equal(fs.existsSync(bilagshistorikFil(st, A)), false);
});
