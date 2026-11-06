// v0.4.1: vagt omkring EconAgents Excel-trin (falske processer, ingen Excel).
import test from 'node:test';
import assert from 'node:assert/strict';
import { lavVagt, erExcelScript } from '../src/excel-vagt.mjs';

const PS = ['powershell.exe', ['-NoProfile', '-File', 'C:\\s\\UnicontaImport\\Update-MappingWorkbook.ps1', '-SourcePath', 'a']];

function miljoe({ svar, efter = [[]] }) {
  const kald = [], lukket = []; let n = 0;
  const pidsListe = [[1], ...efter.map(e => [1, ...e])];
  return {
    kald, lukket,
    vagt: lavVagt({ tidsgraense: 60000, spawn: (c, a, o) => { kald.push({ c, a, o }); return svar; }, pids: () => new Set(pidsListe[Math.min(n++, pidsListe.length - 1)]), luk: pid => lukket.push(pid), ventMs: () => {} }),
  };
}

test('kun EconAgents MappingKilde-script fanges', () => {
  assert.equal(erExcelScript(...PS), true);
  assert.equal(erExcelScript('powershell.exe', ['-File', 'C:\\x\\List-ZipEntries.ps1']), false);
  assert.equal(erExcelScript('powershell.exe', ['-File', 'C:\\x\\Export-PreviewWorkbook.ps1']), true);
  assert.equal(erExcelScript('powershell.exe', ['-File', 'C:\\x\\Read-AccountImportTemplate.ps1']), true);
  assert.equal(erExcelScript('node', ['x.mjs']), false);
  const { vagt, kald } = miljoe({ svar: { status: 0 } });
  vagt('tasklist.exe', [], { a: 1 });
  assert.deepEqual(kald[0].o, { a: 1 }, 'andre kald sendes uændret videre');
});

test('længere tidsgrænse sendes til PowerShell; Excel, der lukker selv, røres ikke', () => {
  const { vagt, kald, lukket } = miljoe({ svar: { status: 0 }, efter: [[2], []] });
  const r = vagt(...PS, { timeout: 120000, encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.equal(kald[0].o.timeout, 60000);
  assert.equal(kald[0].o.encoding, 'utf8');
  assert.deepEqual(lukket, []);
});

test('tidsgrænse: kun den nye Excel-proces lukkes, og fejlen siger tidsgrænse', () => {
  const { vagt, lukket } = miljoe({ svar: { status: null, error: Object.assign(new Error('spawnSync powershell.exe ETIMEDOUT'), { code: 'ETIMEDOUT' }) }, efter: [[7]] });
  const r = vagt(...PS, {});
  assert.deepEqual(lukket, [7], 'Excel-proces 1 fandtes før og røres ikke');
  assert.equal(r.status, 1);
  assert.equal(r.error, undefined);
  assert.match(r.stderr, /Update-MappingWorkbook\.ps1\) blev ikke færdig inden for 1 minutter/);
});

test('Excel der hænger efter et vellykket kald lukkes', () => {
  const { vagt, lukket } = miljoe({ svar: { status: 0 }, efter: [[9]] });
  vagt(...PS, {});
  assert.deepEqual(lukket, [9]);
});
