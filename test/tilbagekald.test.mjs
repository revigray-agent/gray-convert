// v0.9.9: Nulstil import – EconAgents kontrollerede tilbagekaldelse, med bogførte linjer uden for perioden godkendt
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempMiljoe } from './hjaelp.mjs';
import { expectedEntryType } from '../econagent/Program/src/journal-verification.mjs';

const rod = tempMiljoe();
const { forberedTilbagekald, udfoerTilbagekald } = await import('../src/tilbagekald.mjs');
const KV = await import('../src/konvertering.mjs');
const FIX = fileURLToPath(new URL('./fixtures/', import.meta.url));
const A = '2460110';
const H0 = JSON.parse(fs.readFileSync(path.join(FIX, 'ImportHistorik-test-efter-import.json'), 'utf8'));
const raekker = Object.values(H0.groups).flatMap(g => g.rowFingerprints.map(fp => H0.entries[fp].row));

// e-conomic-linje med samme signatur som en registreret række (kladde- eller bogført post)
const somPost = r => {
  const t = expectedEntryType(r.type);
  const part = t === 'financeVoucher' ? { account: { accountNumber: Number(r.account) } } : t.startsWith('customer') || t === 'manualCustomerInvoice' ? { customer: { customerNumber: Number(r.account) } } : { supplier: { supplierNumber: Number(r.account) } };
  return { entryType: t, date: r.isoDate, voucher: { voucherNumber: Number(r.voucher) }, voucherNumber: Number(r.voucher), amountDefaultCurrency: r.amount, text: r.text, ...part };
};
function fakeHent({ kladde = [], bogfoert = [] }) {
  return async sti => {
    if (sti === '/journals') return [{ journalNumber: 8, name: 'EconAgent' }];
    if (sti === '/journals/8/entries') return kladde.map(somPost);
    if (sti === '/accounting-years') return [{ year: '2025', fromDate: '2025-01-01', toDate: '2025-12-31' }, { year: '2026', fromDate: '2026-01-01', toDate: '2026-12-31' }];
    if (/^\/accounting-years\/\d+\/entries$/.test(sti)) { const y = sti.split('/')[2]; return bogfoert.filter(r => r.isoDate.startsWith(y)).map(somPost); }
    throw new Error('ukendt sti ' + sti);
  };
}
function kunde(navn) {
  const aftaleMappe = path.join(rod, navn, 'GFinans', A);
  const st = { aftaleMappe, input: path.join(aftaleMappe, 'input'), output: path.join(aftaleMappe, 'output'), work: path.join(aftaleMappe, 'work') };
  for (const d of [st.input, st.output, st.work]) fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(path.join(FIX, 'ImportHistorik-test-efter-import.json'), path.join(aftaleMappe, `ImportHistorik-${A}.json`));
  return st;
}

test('hele importen: linjerne står stadig i kladden → stop; kladden tom → nulstilles, historikken bevares, konverteringen låses op', async () => {
  const st = kunde('k1');
  const k = KV.hentKonverteringer(st, A).konverteringer[0];
  assert.ok(k.status.import && k.laast);
  const r1 = await forberedTilbagekald(A, st, k, { hent: fakeHent({ kladde: raekker }) });
  assert.equal(r1.ok, false);
  assert.match(r1.problemer.join(' '), /findes stadig i en kassekladde/);
  const r2 = await forberedTilbagekald(A, st, k, { hent: fakeHent({}) });
  assert.equal(r2.ok, true, r2.problemer.join(' '));
  assert.equal(r2.linjer, raekker.length);
  await assert.rejects(udfoerTilbagekald(A, st, k, { planHash: r2.planHash, bekraeftelse: 'forkert', hent: fakeHent({}) }), /Skriv aftalenummeret/);
  await assert.rejects(udfoerTilbagekald(A, st, k, { planHash: 'x', bekraeftelse: A, hent: fakeHent({}) }), /ændret siden kontrollen/);
  const r3 = await udfoerTilbagekald(A, st, k, { planHash: r2.planHash, bekraeftelse: A, bruger: 'Jesper', hent: fakeHent({}) });
  assert.equal(r3.grupper, Object.keys(H0.groups).length);
  const h = JSON.parse(fs.readFileSync(path.join(st.aftaleMappe, `ImportHistorik-${A}.json`), 'utf8'));
  assert.deepEqual(Object.keys(h.groups), []);
  assert.equal(h.withdrawals.length, 1);
  assert.equal(h.withdrawals[0].bruger, 'Jesper');
  assert.ok(fs.existsSync(path.join(st.aftaleMappe, `ImportHistorik-${A}.json.previous`)), 'tidligere version gemt');
  const k2 = KV.registrerTilbagekald(st, A, k.id, { bruger: 'Jesper', linjer: r3.linjer });
  assert.equal(k2.laast, false); assert.equal(k2.status.import, undefined); assert.equal(k2.tilbagekaldt.length, 1);
});

test('delperiode: andre importers linjer er bogført (ikke i kladden) → godkendes; mangler de helt → stop', async () => {
  const st = kunde('k2');
  // Periode = de sidste datoer; grupper der deler bilagsgruppe med perioden undgås ved at vælge måned efter sidste
  const datoer = [...new Set(raekker.map(r => r.isoDate))].sort();
  const sidsteMaaned = datoer[datoer.length - 1].slice(0, 7);
  const k = { id: 'x', navn: 'test', fra: `${sidsteMaaned}-01`, til: `${sidsteMaaned}-31`, status: { import: { tid: 'nu' } } };
  const iP = r => r.isoDate >= k.fra && r.isoDate <= k.til;
  const udenfor = raekker.filter(r => !iP(r));
  const r1 = await forberedTilbagekald(A, st, k, { hent: fakeHent({ bogfoert: udenfor }) });
  assert.ok(!r1.problemer.some(p => /delvist i perioden/.test(p)), 'testdata: sidste måned deler ingen bilagsgruppe');
  assert.equal(r1.ok, true, r1.problemer.join(' '));
  const r2 = await forberedTilbagekald(A, st, k, { hent: fakeHent({}) });
  assert.equal(r2.ok, false);
  assert.match(r2.problemer.join(' '), /UDEN FOR perioden findes ikke længere/);
});
