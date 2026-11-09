// v0.9.2: forståelige fejltekster fra motoren og MappingKilde-skabelon ved oprettelse
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempMiljoe, lavZip } from './hjaelp.mjs';

const rod = tempMiljoe();
const { forklarFejl } = await import('../src/fejltekst.mjs');
const K = await import('../src/kunde.mjs');

const CSV = (hoved, ...rk) => [hoved.join(';'), ...rk.map(r => r.join(';'))].join('\r\n') + '\r\n';

test('dubleret kreditor: viser rækkerne fra backuppen og et konkret råd, ikke Excel', async () => {
  const z = await lavZip(path.join(rod, 'backup.zip'), {
    'CreditorClient.csv': CSV(['Account', 'Name', 'LegalIdent'], ['ARTICLE141OFTHEDIREC', 'Leverandør A GmbH', 'DE123'], ['ARTICLE141OFTHEDIREC', 'Leverandør B SARL', ''], ['100', 'Andet ApS', '1234']),
  });
  const work = path.join(rod, 'work');
  const f = await forklarFejl('HF2: Tom eller dubleret Kreditor-noegle: ARTICLE141OFTHEDIREC', { backupZip: z, workDir: work });
  assert.match(f.fejl, /^Leverandøren med nummer ARTICLE141OFTHEDIREC står 2 gange i Uniconta-backuppen \(CreditorClient\.csv\): "Leverandør A GmbH" \(CVR DE123\) og "Leverandør B SARL"/);
  assert.match(f.goer, /Ret i Uniconta.*ny Totalbackup/);
  assert.equal(f.excel, false);
  assert.deepEqual(fs.readdirSync(work), [], 'midlertidig fil er fjernet');
  // Uden backup: stadig forståelig
  const g = await forklarFejl('HF2: Tom eller dubleret Debitor-noegle: 77');
  assert.match(g.fejl, /^Kunden med nummer 77 står mere end én gang/);
  const tom = await forklarFejl('HF2: Tom eller dubleret Kreditor-noegle: ');
  assert.match(tom.fejl, /har intet nummer/);
});

test('øvrige kendte fejl og Excel-fejl', async () => {
  assert.match((await forklarFejl('HF2: Kreditor 55 har ukendt eksplicit gruppe X1.')).fejl, /Leverandøren 55 har gruppen X1, men den gruppe findes ikke/);
  assert.match((await forklarFejl('HF2: Debitorgruppe 2 mangler samlekonto.')).goer, /samlekontoen på gruppen/);
  const ex = await forklarFejl('Excel-trinnet overskred tidsgrænsen (15 min).');
  assert.equal(ex.excel, true); assert.match(ex.goer, /Luk MappingKilde/);
  const ukendt = await forklarFejl('Noget helt andet');
  assert.deepEqual(ukendt, { fejl: 'Noget helt andet', goer: null, excel: false });
});

test('MappingKilde-skabelonen kopieres ved oprettelse og overskrives aldrig', () => {
  const klient = path.join(rod, 'klientdata');
  fs.mkdirSync(path.join(klient, '6360 Test'), { recursive: true });
  const r = K.gemKundenr('2472396', '6360', klient);
  const mk = path.join(r.aftaleMappe, 'MappingKilde-2472396.xlsx');
  assert.equal(r.mappingKopieret, true);
  assert.deepEqual(fs.readFileSync(mk), fs.readFileSync(K.MAPPING_SKABELON()));
  fs.writeFileSync(mk, 'kundens egen');
  const r2 = K.gemKundenr('2472396', '6360', klient);
  assert.equal(r2.mappingKopieret, false);
  assert.equal(fs.readFileSync(mk, 'utf8'), 'kundens egen');
});
