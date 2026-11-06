// v0.3.3: efterkontrol af kladden mod ImportHistorik (EconAgents journal-verification). Falsk e-conomic.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { tempMiljoe, falskEconomic } from './hjaelp.mjs';

const rod = tempMiljoe();
const fe = await falskEconomic();
const H = await import('../src/hemmelig.mjs');
const K = await import('../src/kunde.mjs');
const { fingerprintRow } = await import('../econagent/Program/src/import-history.mjs');
const { efterkontrol, laesHistorik, kopierHistorikFraEconAgent, historikFil } = await import('../src/efterkontrol.mjs');
test.after(() => fe.luk());

H.gem('app', { appSecret: 'app-secret-12345678901234567890' });
H.gem('aftale-2465930', 'grant-2465930-abcdefghijklmnopqrstuvwxyz');
const klient = path.join(rod, 'klientdata');
fs.mkdirSync(path.join(klient, '225 Nevola ApS'), { recursive: true });
const st = K.gemKundenr('2465930', '225', klient);

const row = (g, dato, bilag, konto, beloeb, tekst) => ({ sourceGroupId: g, type: 'Finansbilag', isoDate: dato, voucher: bilag, account: konto, amount: beloeb, text: tekst, currency: 'DKK' });
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
function historik(grupper, imports, pending = null) {
  const entries = {}, groups = {};
  for (const [id, rows] of Object.entries(grupper)) {
    const fps = rows.map(r => { const fp = fingerprintRow(r); entries[fp] = entries[fp] ? { ...entries[fp], count: entries[fp].count + 1 } : { row: r, count: 1 }; return fp; });
    groups[id] = { id, fingerprint: sha(id), rowFingerprints: fps, dates: [], rowHashes: rows.map(() => sha('x')), sourceRows: rows.length };
  }
  return { version: 2, agreement: '2465930', source: null, imports, entries, groups, pending, legacyReviewRequired: false };
}
const g25 = [row('g25', '2025-03-01', '1', '1000', -100, 'Salg'), row('g25', '2025-03-01', '1', '5600', 100, 'Salg')];
const g26 = [row('g26', '2026-02-01', '2', '1000', -50, 'Salg 26'), row('g26', '2026-02-01', '2', '5600', 50, 'Salg 26')];
const h = historik({ g25, g26 }, [{ at: '2025-12-01', rowCount: 2, groupIds: ['g25'] }, { at: '2026-03-01', rowCount: 2, groupIds: ['g26'] }]);
const entry = r => ({ date: r.isoDate, voucher: { voucherNumber: Number(r.voucher) }, entryType: 'financeVoucher', account: { accountNumber: Number(r.account) }, amountDefaultCurrency: r.amount, text: r.text });
const kladde = entries => async sti => sti === '/journals' ? [{ journalNumber: 8, name: 'EconAgent' }] : sti === '/journals/8/entries' ? entries : (() => { throw new Error(sti); })();

test('kopiér ImportHistorik fra EconAgent: kontrolleres, kopieres én gang og overskrives aldrig', () => {
  const ea = path.join(rod, 'EconAgent'), kilde = path.join(ea, 'AgentData', '2465930', 'ImportHistorik-2465930.json');
  fs.mkdirSync(path.dirname(kilde), { recursive: true });
  fs.writeFileSync(kilde, JSON.stringify(h));
  const r = kopierHistorikFraEconAgent(ea, '2465930', st);
  assert.deepEqual([r.maal, r.importer, r.grupper, r.uafklaret], [historikFil(st, '2465930'), 2, 2, false]);
  assert.throws(() => kopierHistorikFraEconAgent(ea, '2465930', st), /overskrives ikke/);
});

test('OK: seneste import findes præcist i kladden; tidligere import accepteres', async () => {
  const r = await efterkontrol('2465930', st, { api: kladde([...g25, ...g26].map(entry)) });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.expectedRows, r.actualRows, r.toleratedRows, r.missing, r.extra], [2, 4, 2, 0, 0]);
  assert.match(r.konklusion, /svarer til importplanen \(2 linjer, 2 fra tidligere/);
  assert.ok(fs.existsSync(r.logFil));
});

test('STOP: ændret beløb og ekstra linje opdages; ImportHistorik ændres ikke', async () => {
  const foer = fs.readFileSync(historikFil(st, '2465930'));
  const forkert = [...g25.map(entry), { ...entry(g26[0]), amountDefaultCurrency: -49 }, entry(g26[1]), { ...entry(g26[1]), text: 'Ekstra' }];
  const r = await efterkontrol('2465930', st, { api: kladde(forkert) });
  assert.equal(r.ok, false);
  assert.equal(r.missing, 1);
  assert.equal(r.extra, 2);
  assert.match(r.konklusion, /EFTERKONTROL STOP/);
  assert.deepEqual(fs.readFileSync(historikFil(st, '2465930')), foer);
});

test('ugyldig ImportHistorik giver STOP (forkert aftale, version 1, manipuleret postering)', () => {
  const f = path.join(rod, 'h.json');
  fs.writeFileSync(f, JSON.stringify({ ...h, agreement: '1' })); assert.throws(() => laesHistorik(f, '2465930'), /forkert aftale/);
  fs.writeFileSync(f, JSON.stringify({ ...h, version: 1 })); assert.throws(() => laesHistorik(f, '2465930'), /gamle format/);
  const m = structuredClone(h); const fp = Object.keys(m.entries)[0]; m.entries[fp].row.amount = 999;
  fs.writeFileSync(f, JSON.stringify(m)); assert.throws(() => laesHistorik(f, '2465930'), /ugyldig/);
});

test('uden ImportHistorik i aftalemappen gives en forståelig besked', async () => {
  fs.mkdirSync(path.join(klient, '186 MVB Holding ApS'), { recursive: true });
  const st2 = K.gemKundenr('2465556', '186', klient);
  H.gem('aftale-2465556', 'grant-2465556-abcdefghijklmnopqrstuvwxyz');
  await assert.rejects(efterkontrol('2465556', st2, { api: kladde([]) }), /Kopiér den fra EconAgent/);
});
