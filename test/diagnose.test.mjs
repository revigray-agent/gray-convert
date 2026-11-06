// v0.3.2: bilagsdiagnose og sammenligning af kladden med Uniconta. Falsk e-conomic og syntetiske filer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempMiljoe, falskEconomic, lavZip } from './hjaelp.mjs';

const rod = tempMiljoe();
const fe = await falskEconomic();
const H = await import('../src/hemmelig.mjs');
const K = await import('../src/kunde.mjs');
const { bilagsdiagnose, sammenlignKladde } = await import('../src/diagnose.mjs');
test.after(() => fe.luk());

H.gem('app', { appSecret: 'app-secret-12345678901234567890' });
H.gem('aftale-2465930', 'grant-2465930-abcdefghijklmnopqrstuvwxyz');
const klient = path.join(rod, 'klientdata');
fs.mkdirSync(path.join(klient, '225 Nevola ApS'), { recursive: true });
const st = K.gemKundenr('2465930', '225', klient);

const GL = 'Date;DocumentDate;Account;Name;AccountType;DCType;DCAccount;Voucher;VoucherLine;Invoice;JournalPostedId;Amount;Text;Origin;Correction;Canceled;Void;NumberSerie;Vat;AmountVat;AmountBase;Currency;AmountCur;DocumentRef;Project;PrCategory';
const gl = (dato, konto, beloeb, bilag, ref = '0') => `${dato};;${konto};K;Drift;Finans;;${bilag};1;;${bilag};${beloeb};T;;0;0;0;2025;;;;DKK;;${ref};;`;
await lavZip(path.join(st.input, 'Uniconta Backup.zip'), {
  'CompanyClient.csv': 'PrimaryKeyId;CompanyName\n1;Nevola ApS\n',
  'GLTransClient.csv': [GL,
    gl('02-01-25', '1000', '-100,00', '1', '11'), gl('02-01-25', '5600', '100,00', '1', '11'),
    gl('03-02-25', '1000', '-40,00', '2', '12'), gl('03-02-25', '5600', '40,00', '2', '12'),
    gl('05-01-26', '1000', '-75,00', '10', '21'), gl('05-01-26', '5600', '75,00', '10', '21'),
    gl('06-01-26', '1000', '-30,00', '11'), gl('06-01-26', '5600', '30,00', '11'),
    gl('07-01-26', '1000', '-20,00', '12', '23'), gl('07-01-26', '5600', '20,00', '12', '23'),
  ].join('\n') + '\n',
  'CreditorGroupClient.csv': 'Group;SummeryAccount\n', 'DebtorGroupClient.csv': 'Group;SummeryAccount\n',
});
// Bilags-ZIP indeholder kun 2025-filerne (ref 11 og 12) + en fil uden postering (99) + en fil uden nummer
await lavZip(path.join(st.input, 'Export fysiske bilag.zip'), { 'a/00011_faktura.pdf': '%PDF', 'a/12.pdf': '%PDF', 'a/99_x.pdf': '%PDF', 'a/kvittering.pdf': '%PDF' });

test('bilagsdiagnose: referencer pr. år, filer der findes og mangler (bilagsmotorens regler)', () => {
  const r = bilagsdiagnose(st);
  assert.equal(r.koblingsfejl, '');
  assert.deepEqual([r.bilagsZip.filer, r.bilagsZip.filerMedRef, r.bilagsZip.filerUdenRef], [4, 3, 1]);
  const a25 = r.aar.find(a => a.aar === '2025'), a26 = r.aar.find(a => a.aar === '2026');
  assert.deepEqual([a25.linjer, a25.linjerMedRef, a25.bilag, a25.refs, a25.refsIZip, a25.refsMangler], [4, 4, 2, 2, 2, 0]);
  assert.deepEqual([a26.linjer, a26.linjerMedRef, a26.bilag, a26.bilagMedRef, a26.refs, a26.refsIZip, a26.refsMangler], [6, 4, 3, 2, 2, 0, 2]);
  assert.deepEqual(a26.eksemplerMangler, ['21', '23']);
  assert.deepEqual(r.filerUdenPostering, { antal: 1, eksempler: ['99'] });
  assert.ok(fs.existsSync(r.logFil));
});

const kladde = entries => async sti => {
  if (sti === '/journals') return [{ journalNumber: 8, name: 'EconAgent' }];
  if (sti === '/journals/8/entries') return entries;
  throw new Error('ukendt ' + sti);
};
const e = (dato, bilag, beloeb) => ({ date: dato, voucher: { voucherNumber: Number(bilag) }, amountDefaultCurrency: beloeb, entryType: 'financeVoucher' });

test('kladde mod Uniconta: ens bilag giver konklusion uden afvigelser (kun kladdens år sammenlignes)', async () => {
  const r = await sammenlignKladde('2465930', st, { api: kladde([e('2026-01-05', 10, -75), e('2026-01-05', 10, 75), e('2026-01-06', 11, -30), e('2026-01-06', 11, 30), e('2026-01-07', 12, -20), e('2026-01-07', 12, 20)]) });
  assert.deepEqual(r.kladde.aar, ['2026']);
  assert.deepEqual([r.kladde.linjer, r.kladde.bilag, r.kladde.debet, r.kladde.netto], [6, 3, 125, 0]);
  assert.deepEqual([r.uniconta.linjer, r.uniconta.bilag, r.uniconta.debet], [6, 3, 125]);
  assert.equal(r.ens, 3);
  assert.match(r.konklusion, /svarer bilag for bilag/);
});

test('kladde mod Uniconta: beløbsforskel, kun i kladden og kun i Uniconta vises', async () => {
  const r = await sammenlignKladde('2465930', st, { api: kladde([e('2026-01-05', 10, -70), e('2026-01-05', 10, 70), e('2026-01-09', 50, 5), e('2026-01-09', 50, -5)]) });
  assert.deepEqual(r.forskel.map(x => [x.bilag, x.kladdeDebet, x.unicontaDebet]), [['10', 70, 75]]);
  assert.deepEqual(r.kunKladde.map(x => x.bilag), ['50']);
  assert.deepEqual(r.kunUniconta.map(x => x.bilag), ['11', '12']);
  assert.match(r.konklusion, /afviger/);
});

test('kladde mod Uniconta: manglende kladde giver en forståelig fejl', async () => {
  await assert.rejects(sammenlignKladde('2465930', st, { api: async sti => (sti === '/journals' ? [] : []) }), /præcis én gang/);
});

test('Windows-1252-kopi: æøå og € bevares, ukendte tegn bliver ?', async () => {
  const { tilWindows1252 } = await import('../src/diagnose.mjs');
  assert.deepEqual([...tilWindows1252('æøåÆØÅ€✓')], [0xE6, 0xF8, 0xE5, 0xC6, 0xD8, 0xC5, 0x80, 0x3F]);
  assert.equal(new TextDecoder('windows-1252').decode(tilWindows1252('Bogføringsnummer – €')), 'Bogføringsnummer – €');
});
