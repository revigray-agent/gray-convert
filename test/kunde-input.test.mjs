// v0.2: kundenummer, kundemappe, aftalemapper og læsning af Uniconta-input. Alt i en midlertidig mappe.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { tempMiljoe, lavZip } from './hjaelp.mjs';

const rod = tempMiljoe();
const K = await import('../src/kunde.mjs');
const { laesInput, isoDato } = await import('../src/input.mjs');

const klient = path.join(rod, 'klientdata');
for (const d of ['002 Test', '104 Orkan Design ApS', '146-UD2021 Høgetrans', '300 Dublet A', '300 Dublet B', '1003 Søren']) fs.mkdirSync(path.join(klient, d), { recursive: true });

const GL_HEADER = 'Date;DocumentDate;Account;Name;AccountType;DCType;DCAccount;Voucher;VoucherLine;Invoice;JournalPostedId;Amount;Text;Origin;Correction;Canceled;Void;NumberSerie;Vat;AmountVat;AmountBase;Currency;AmountCur;DocumentRef;Project;PrCategory';
const gl = (dato, konto, beloeb, bilag) => `${dato};;${konto};Konto ${konto};Drift;Finans;;${bilag};1;;1;${beloeb};Tekst;;0;0;0;2025;;;;DKK;;0;;`;
const backup = (rows) => ({
  'CompanyClient.csv': 'PrimaryKeyId;CompanyName\n1;Testvirksomhed ApS\n',
  'GLTransClient.csv': [GL_HEADER, ...rows].join('\n') + '\n',
  'CreditorGroupClient.csv': 'Group;SummeryAccount\n',
  'DebtorGroupClient.csv': 'Group;SummeryAccount\n',
});

test('kundenummer skal være cifre; foranstillede nuller bevares', () => {
  assert.equal(K.tjekKundenr(' 002 '), '002');
  for (const v of ['', 'ab', '12a', '../1', '1 2']) assert.throws(() => K.tjekKundenr(v), /cifre/);
});

test('kundemappe: præcis ét træf på "<nr> <navn>"; ingen eller flere giver STOP', () => {
  assert.equal(path.basename(K.findKundemappe(klient, '002')), '002 Test');
  assert.equal(path.basename(K.findKundemappe(klient, '1003')), '1003 Søren');
  assert.throws(() => K.findKundemappe(klient, '146'), /ingen kundemappe/);   // "146-UD2021" er ikke "146 "
  assert.throws(() => K.findKundemappe(klient, '10'), /ingen kundemappe/);    // "104 ..." og "1003 ..." er ikke "10 "
  assert.throws(() => K.findKundemappe(klient, '300'), /flere mapper/);
  assert.throws(() => K.findKundemappe('', '002'), /ikke angivet/);
  assert.throws(() => K.findKundemappe(path.join(rod, 'findes-ikke'), '002'), /findes ikke/);
});

test('gem kundenummer: opretter kun GFinans\\<aftale> med input/output/work og kundefil; kundemappen oprettes aldrig', () => {
  const r = K.gemKundenr('2471807', '002', klient);
  const aftaleMappe = path.join(klient, '002 Test', 'GFinans', '2471807');
  assert.equal(r.aftaleMappe, aftaleMappe);
  for (const u of ['input', 'output', 'work']) assert.ok(fs.statSync(path.join(aftaleMappe, u)).isDirectory());
  const kf = JSON.parse(fs.readFileSync(path.join(aftaleMappe, K.KUNDEFIL), 'utf8'));
  assert.deepEqual([kf.aftalenummer, kf.kundenummer, kf.kundemappe], ['2471807', '002', '002 Test']);
  assert.equal(K.hentKundenr('2471807'), '002');
  assert.deepEqual(K.alleKundenr(), { 2471807: '002' });
  const foer = fs.readdirSync(klient).sort();
  assert.throws(() => K.gemKundenr('2460110', '999', klient), /ingen kundemappe/);
  assert.deepEqual(fs.readdirSync(klient).sort(), foer, 'ingen nye kundemapper');
  assert.equal(K.hentKundenr('2460110'), null);
});

test('isoDato læser Uniconta-datoer og afviser ugyldige', () => {
  assert.equal(isoDato('31-07-25'), '2025-07-31');
  assert.equal(isoDato('01-01-2026 00:00:00'), '2026-01-01');
  assert.equal(isoDato('31-02-25'), null);
  assert.equal(isoDato('2025-07-31'), null);
});

test('læs input: Totalbackup og bilags-ZIP opsummeres; originalfilerne ændres ikke', async () => {
  const st = K.stierForAftale('2471807', klient);
  const bz = await lavZip(path.join(st.input, 'Uniconta Totalbackup.zip'), backup([
    gl('02-01-25', '1000', '-1000,00', '1'), gl('02-01-25', '5600', '1000,00', '1'),
    gl('15-03-26', '1000', '-250,50', '2'), gl('15-03-26', '5600', '250,50', '2'),
  ]));
  const fz = await lavZip(path.join(st.input, 'Bilag.zip'), { 'bilag/00001.pdf': '%PDF-1', 'bilag/00002.jpg': 'jpg' });
  const hash = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const foer = [hash(bz), hash(fz)];
  const r = laesInput(st);
  assert.equal(r.totalbackup, 'Uniconta Totalbackup.zip');
  assert.equal(r.firmaUniconta, 'Testvirksomhed ApS');
  assert.deepEqual([r.finans.poster, r.finans.bilag, r.finans.konti], [4, 2, 2]);
  assert.deepEqual([r.finans.fra, r.finans.til], ['2025-01-02', '2026-03-15']);
  assert.deepEqual(r.finans.pr_aar, { 2025: 2, 2026: 2 });
  assert.equal(r.finans.debet, 1250.5);
  assert.equal(r.finans.kredit, 1250.5);
  assert.equal(r.finans.difference, 0);
  assert.deepEqual([r.bilag.fil, r.bilag.antal, r.bilag.typer], ['Bilag.zip', 2, { pdf: 1, jpg: 1 }]);
  assert.deepEqual([hash(bz), hash(fz)], foer, 'originalfilerne er uændrede');
  assert.ok(fs.existsSync(path.join(st.work, 'backup-finance', 'finansposter-fra-backup.csv')), 'afledt arbejdsfil i work');
});

test('læs input: to Totalbackups giver STOP (EconAgents regel)', async () => {
  const st = K.stierForAftale('2471807', klient);
  await lavZip(path.join(st.input, 'Ekstra backup.zip'), backup([gl('02-01-25', '1000', '0,00', '9')]));
  assert.throws(() => laesInput(st), /mere end én Uniconta total-backup/);
  fs.rmSync(path.join(st.input, 'Ekstra backup.zip'));
});

test('læs input: tom input-mappe giver en forståelig besked', () => {
  K.gemKundenr('2465930', '104', klient);
  const st = K.stierForAftale('2465930', klient);
  assert.throws(() => laesInput(st), /Input-mappen er tom/);
});

test('econagent-filer er uændrede (byte for byte som EconAgent 2.6.8)', () => {
  const kilde = fs.readFileSync(new URL('../econagent/KILDE.md', import.meta.url), 'utf8');
  const linjer = [...kilde.matchAll(/\| `([0-9a-f]{64})` \| `([^`]+)` \|/g)];
  assert.equal(linjer.length, 50);
  for (const [, sha, fil] of linjer) {
    const faktisk = crypto.createHash('sha256').update(fs.readFileSync(new URL(`../econagent/Program/${fil}`, import.meta.url))).digest('hex');
    assert.equal(faktisk, sha, fil);
  }
});
