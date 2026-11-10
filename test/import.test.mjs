// v0.6.0: import til kassekladde – forberedelse og sikkerhed (falsk e-conomic, EconAgents anonymiserede testdata)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { tempMiljoe } from './hjaelp.mjs';

const rod = tempMiljoe();
const { forberedImport, startImport, importStatus } = await import('../src/proeve.mjs');
const { readUnicontaCsv } = await import('../econagent/Program/UnicontaImport/uniconta-parser.mjs');
const { readXlsx } = await import('../econagent/Program/src/xlsx-read.mjs');
const FIX = fileURLToPath(new URL('./fixtures/', import.meta.url));
const A = '2460110';
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const vaelgInput = () => ({ csvPath: path.join(FIX, 'Finansposter.csv'), backupZipPath: path.join(FIX, 'Uniconta-backup.zip'), zipPath: null });

// Alle konti fra testdata (kildekonti og deres mapping) findes i den falske e-conomic
const konti = new Set(readUnicontaCsv(path.join(FIX, 'Finansposter.csv')).rows.map(r => String(r.Konto).trim()));
for (const r of readXlsx(path.join(FIX, 'MappingKilde.xlsx')).get('Konti').rows) if (String(r.EconomicKonto || '').trim()) konti.add(String(r.EconomicKonto).trim());
let samlinger = {};
const eco = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/self') return send({ agreementNumber: Number(A), company: { name: 'Testvirksomhed ApS' } });
  send({ collection: samlinger[u.pathname] || [], pagination: {} });
});
await new Promise(r => eco.listen(0, '127.0.0.1', r));
test.after(() => eco.close());
const ekstra = { baseUrl: `http://127.0.0.1:${eco.address().port}`, cfg: { adminCentralUrl: 'https://x' }, browserMappe: path.join(rod, 'browser') };
const hemmelig = { app: 'app', grant: 'grant' };

function kunde(navn) {
  const aftaleMappe = path.join(rod, navn, 'GFinans', A);
  const st = { aftaleMappe, input: path.join(aftaleMappe, 'input'), output: path.join(aftaleMappe, 'output'), work: path.join(aftaleMappe, 'work') };
  for (const d of [st.input, st.output, st.work]) fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(path.join(FIX, 'MappingKilde.xlsx'), path.join(aftaleMappe, `MappingKilde-${A}.xlsx`));
  return st;
}
const valg = { omfang: 'finance', moms: 'net' };

test('forbered: mangler i e-conomic blokerer, og intet skrives hos kunden', async () => {
  samlinger = { '/journals': [{ journalNumber: 4, name: 'EconAgent' }] };
  const st = kunde('k1');
  const mk = path.join(st.aftaleMappe, `MappingKilde-${A}.xlsx`), foer = sha(mk);
  const r = await forberedImport(A, st, valg, hemmelig, ekstra, { vaelgInput });
  assert.equal(r.ok, true, r.fejl);
  assert.equal(r.klar, false);
  assert.ok(r.blokeringer.some(b => /finanskonti mangler/.test(b)), JSON.stringify(r.blokeringer));
  assert.ok(r.blokeringer.some(b => /Regnskabsår mangler/i.test(b)));
  assert.equal(r.resume.linjer, 2707);
  assert.equal(sha(mk), foer);
  assert.equal(fs.existsSync(path.join(st.aftaleMappe, `ImportHistorik-${A}.json`)), false);
});

test('forbered: klar, når alt findes; kladde med indhold blokerer', async () => {
  samlinger = { '/accounts': [...konti].map(k => ({ accountNumber: Number(k) })), '/accounting-years': [{ year: '2025', fromDate: '2025-01-01', toDate: '2025-12-31' }, { year: '2026', fromDate: '2026-01-01', toDate: '2026-12-31' }], '/journals': [{ journalNumber: 4, name: 'EconAgent' }], '/journals/4/entries': [] };
  const st = kunde('k2');
  const r = await forberedImport(A, st, valg, hemmelig, ekstra, { vaelgInput });
  assert.equal(r.klar, true, JSON.stringify(r.blokeringer));
  assert.match(r.plan, /^[0-9a-f]{64}$/);
  assert.deepEqual([r.resume.debet, r.resume.kredit, r.resume.kladde.linjer], [4364484.75, 4364484.75, 0]);
  samlinger['/journals/4/entries'] = [{ entryNumber: 1, amountDefaultCurrency: 1 }];
  const r2 = await forberedImport(A, st, valg, hemmelig, ekstra, { vaelgInput });
  assert.equal(r2.klar, false);
  assert.ok(r2.blokeringer.some(b => /ikke tom/.test(b)));
});

test('v0.9.8: forskudte regnskabsår (2024/2025 …) godkendes; en dato uden regnskabsår blokerer med datoerne', async () => {
  const skaev = [['2024/2025', '2024-07-01', '2025-06-30'], ['2025/2026', '2025-07-01', '2026-06-30'], ['2026/2027', '2026-07-01', '2027-06-30']].map(([year, fromDate, toDate]) => ({ year, fromDate, toDate }));
  samlinger = { '/accounts': [...konti].map(k => ({ accountNumber: Number(k) })), '/accounting-years': skaev, '/journals': [{ journalNumber: 4, name: 'EconAgent' }], '/journals/4/entries': [] };
  const st = kunde('k2b');
  const r = await forberedImport(A, st, valg, hemmelig, ekstra, { vaelgInput });
  assert.equal(r.klar, true, JSON.stringify(r.blokeringer));
  samlinger['/accounting-years'] = skaev.slice(0, 2);
  const r2 = await forberedImport(A, st, valg, hemmelig, ekstra, { vaelgInput });
  assert.equal(r2.klar, false);
  assert.ok(r2.blokeringer.some(b => /^Regnskabsår mangler i e-conomic for \d+ bogføringsdato(er)? \(2026-07-/.test(b)), JSON.stringify(r2.blokeringer));
  assert.ok(!r2.blokeringer.some(b => /2024|2025/.test(b) && /regnskabsår/i.test(b) && !/2026-07/.test(b)), 'dækkede år meldes ikke');
});

test('import: kræver bekræftelse og plan; fejl i browserdelen efterlader "påbegyndt" i ImportHistorik', async () => {
  samlinger = { '/accounts': [...konti].map(k => ({ accountNumber: Number(k) })), '/accounting-years': [{ year: '2025', fromDate: '2025-01-01', toDate: '2025-12-31' }, { year: '2026', fromDate: '2026-01-01', toDate: '2026-12-31' }], '/journals': [{ journalNumber: 4, name: 'EconAgent' }], '/journals/4/entries': [] };
  const st = kunde('k3');
  const f = await forberedImport(A, st, valg, hemmelig, ekstra, { vaelgInput });
  assert.equal(f.klar, true);
  const agent = { ...hemmelig, agent: { email: 'a@b.dk', password: 'x' } };
  assert.throws(() => startImport(A, st, valg, { plan: f.plan, bekraeftelse: '123' }, agent, ekstra, { vaelgInput }), /Skriv aftalenummeret/);
  assert.throws(() => startImport(A, st, valg, { plan: null, bekraeftelse: A }, agent, ekstra, { vaelgInput }), /Forbered importen først/);
  assert.throws(() => startImport(A, st, valg, { plan: f.plan, bekraeftelse: A }, hemmelig, ekstra, { vaelgInput }), /Agentens login mangler/);
  // Forkert plan: stopper før noget registreres
  startImport(A, st, valg, { plan: 'a'.repeat(64), bekraeftelse: A }, agent, ekstra, { vaelgInput });
  while (importStatus(A).koerer) await new Promise(r => setTimeout(r, 100));
  assert.match(importStatus(A).resultat.fejl, /ændret siden "Forbered import"/);
  assert.equal(fs.existsSync(path.join(st.aftaleMappe, `ImportHistorik-${A}.json`)), false);
  // Rigtig plan: på Linux findes Edge ikke, så browserdelen fejler EFTER "påbegyndt" er gemt hos kunden.
  // Køres ikke på Windows, hvor Edge ville blive åbnet.
  if (process.platform !== 'win32') {
    startImport(A, st, valg, { plan: f.plan, bekraeftelse: A }, agent, ekstra, { vaelgInput });
    while (importStatus(A).koerer) await new Promise(r => setTimeout(r, 100));
    const s = importStatus(A);
    assert.equal(s.resultat.ok, false);
    assert.equal(s.resultat.uafklaret, true, JSON.stringify(s.resultat));
    const h = JSON.parse(fs.readFileSync(path.join(st.aftaleMappe, `ImportHistorik-${A}.json`), 'utf8'));
    assert.ok(h.pending && h.pending.rows.length === 2707, 'påbegyndt importforsøg er registreret hos kunden');
    assert.ok(s.log.some(l => /påbegyndt/.test(l)));
  }
});
