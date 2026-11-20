// v0.5.0: guide – åbn mappe/fil, momsvalg og kontroloplysninger
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tempMiljoe } from './hjaelp.mjs';

const rod = tempMiljoe();
const { tilladtSti, aabn } = await import('../src/aaben.mjs');
const { gemMomsValg } = await import('../src/proeve.mjs');
const { momskodeListe } = await import('../src/kontrol.mjs');
const { aftaleSide, forside } = await import('../src/views.mjs');

const aftaleMappe = path.join(rod, '002 Test', 'GFinans', '2471807');
const st = { aftaleMappe, input: path.join(aftaleMappe, 'input'), output: path.join(aftaleMappe, 'output'), work: path.join(aftaleMappe, 'work') };
for (const d of [st.input, st.output, st.work]) fs.mkdirSync(d, { recursive: true });

test('åbn: kun stier i aftalemappen, og kun Windows starter Stifinder', () => {
  assert.equal(tilladtSti(aftaleMappe, 'input'), st.input);
  assert.throws(() => tilladtSti(aftaleMappe, '..'), /uden for aftalemappen/);
  assert.throws(() => tilladtSti(aftaleMappe, os.tmpdir()), /uden for aftalemappen/);
  assert.throws(() => tilladtSti(aftaleMappe, 'findesikke'), /Findes ikke/);
  const kald = [];
  const r = aabn(st, '2471807', { hvad: 'output' }, { start: (exe, a) => kald.push([exe, a]) });
  assert.equal(r.sti, st.output);
  assert.equal(r.aabnet, process.platform === 'win32');
  assert.equal(kald.length, process.platform === 'win32' ? 1 : 0);
  assert.throws(() => aabn(st, '2471807', { hvad: 'mappingkilde' }), /Findes ikke/);
  const fil = path.join(st.output, 'leverandoerer.csv'); fs.writeFileSync(fil, 'x');
  const kald2 = [];
  const v = aabn(st, '2471807', { hvad: 'sti', sti: fil, marker: true }, { start: (exe, a, verbatim) => kald2.push([exe, a, verbatim]) });
  assert.equal(v.markeret, true);
  if (process.platform === 'win32') assert.deepEqual(kald2, [['explorer.exe', [`/select,"${fil}"`], true]]);
  assert.equal(aabn(st, '2471807', { hvad: 'output', marker: true }, { start: () => {} }).markeret, false, 'en mappe åbnes som mappe');
  assert.throws(() => aabn(st, '2471807', { hvad: 'noget' }), /Ukendt/);
});

test('momsvalg kontrolleres mod e-conomic før gem', async () => {
  const gyldige = new Set(['I25', 'U25']);
  await assert.rejects(gemMomsValg('2471807', st, {}, gyldige), /ikke valgt nogen/);
  await assert.rejects(gemMomsValg('2471807', st, { EUv: 'IVEU' }, gyldige), /IVEU \(valgt for EUv\) findes ikke i e-conomic/);
  await assert.rejects(gemMomsValg('2471807', st, { 'a b': 'I25' }, gyldige), /Ugyldig Uniconta-momskode/);
  const r = await gemMomsValg('2471807', st, { U25: 'U25' }, gyldige).catch(e => e);
  assert.match(String(r.message || r.fejl), /MappingKilde findes ikke/);
});

test('e-conomics momskoder til valglisten', () => {
  assert.deepEqual(momskodeListe([{ vatCode: 'U25', name: 'Udgående', ratePercentage: 25 }, { vatCode: 'I25', name: 'Indgående' }, { vatCode: 'U25' }, {}]).map(k => k.kode), ['I25', 'U25']);
});

test('siderne kan fortolkes og indeholder guidens trin', () => {
  const h = aftaleSide({ nr: '2471807', status: { token: true, harApp: true, harAgent: true }, kunde: { kundenr: '002', kundemappe: 'x', aftaleMappe: 'y', input: 'z', mappingKilde: true }, indst: { klientdataRod: 'O:' } });
  new Function(h.split('<script>')[1].split('</script>')[0]);
  for (const t of ['Forbindelse til e-conomic', 'Kunde og Uniconta-input', 'Konvertering: periode og moms', 'Analyse: fejl og mangler', 'Prøvekonvertering', 'Import til kassekladde', 'Bilag til kassekladden', 'Værktøjer']) assert.ok(h.includes(t), t);
  const f = forside({ aftaler: ['2471807'], kundenr: { 2471807: '002' }, aftaleStatus: { 2471807: { firmanavn: 'TEST', kontrol: { status: 'STOP', fejl: 3, tid: '2026-11-06T14:00:00Z' } } }, status: {}, indst: {} });
  assert.ok(f.includes('3 skal rettes') && f.includes('TEST'));
  new Function(f.split('<script>')[1].split('</script>')[0]);
  // v0.8.1: status viser konverteringen, kontrollen står som lille linje, og stien i indstillinger har backslash
  const g = forside({ aftaler: ['2471807'], kundenr: { 2471807: '002' }, aftaleStatus: { 2471807: { firmanavn: 'TEST', kontrol: { status: 'KONTROLLÉR', tid: '2026-11-07T10:00:00Z' } } },
    konv: { 2471807: { navn: '2025 netto', trin: 'importeret', tid: '2026-11-07T09:00:00Z', laast: true, antal: 1, importLinjer: 812, bilag: { lagtPaa: 65, kontrol: 34 } } }, status: {}, indst: {} });
  assert.ok(g.includes('<b>2025 netto</b> – importeret 07-11-2026 (812 linjer) · bilag 65'), 'konvertering vises');
  assert.ok(g.includes('kontrol: ⚠️ bør tjekkes (07-11-2026)'), 'kontrol som lille linje');
  assert.ok(g.includes('class="srt">Status</th>'));
  assert.ok(g.includes('&lt;kundemappe&gt;\\GFinans\\&lt;aftalenummer&gt;'), 'backslash i stien');
  assert.ok(forside({ aftaler: ['1'], aftaleStatus: {}, status: {}, indst: {} }).includes('ingen konvertering'));
  // v0.8.2: kundenr. er første kolonne, og Stop-knappen findes i Programindstillinger
  assert.ok(g.includes('<tr data-nr="2471807" data-skjult="0" class=""><td>002</td><td>2471807</td><td>TEST</td>'));
  assert.ok(g.includes('<th data-s="0" class="srt">Kundenr.</th><th data-s="1" class="srt">e-conomic-aftale</th><th data-s="2" class="srt">Navn</th>'));
  assert.ok(g.includes('<h1>Kunder</h1>') && g.includes('class="sec ret"') && g.includes('id="dlgRet"'), 'v0.10.0');
  assert.ok(g.includes('id="stopConvert"'));
  new Function(g.split('<script>')[1].split('</script>')[0]);
});

test('v0.9.6: analysen er ét trin med knap, og den gamle MappingKilde- og "Klar i e-conomic"-opdeling er væk', () => {
  const h = aftaleSide({ nr: '2471807', status: { token: true, harApp: true, harAgent: true }, kunde: { kundenr: '002', kundemappe: 'x', aftaleMappe: 'y', input: 'z', mappingKilde: false }, indst: { klientdataRod: 'O:' } });
  const sc = h.split('<script>')[1].split('</script>')[0];
  new Function(sc);
  assert.ok(!h.includes('id="t3"'), 'trin 3 (MappingKilde) er slået sammen med analysen');
  assert.ok(sc.includes("'/api/aftale/' + NR + '/analyse'"));
  assert.match(h, /<span class="nr">4<\/span><b>Analyse: fejl og mangler/);
  assert.match(h, /<span class="nr">7<\/span><b>Bilag til kassekladden/);
});
