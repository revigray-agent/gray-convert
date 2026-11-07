// v0.8.0: konverteringer – periode og moms vælges én gang
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempMiljoe } from './hjaelp.mjs';

const rod = tempMiljoe();
const K = await import('../src/konvertering.mjs');
const FIX = fileURLToPath(new URL('./fixtures/', import.meta.url));
const stier = navn => { const aftaleMappe = path.join(rod, navn, 'GFinans', '2460110'); fs.mkdirSync(aftaleMappe, { recursive: true }); return { aftaleMappe, input: path.join(aftaleMappe, 'input'), output: path.join(aftaleMappe, 'output'), work: path.join(aftaleMappe, 'work') }; };

test('navn ud fra valget', () => {
  assert.equal(K.navnFor({ fra: '2025-01-01', til: '2025-12-31', moms: 'net' }), '2025 netto');
  assert.equal(K.navnFor({ fra: '', til: '', moms: 'gross' }), 'Hele filen brutto');
  assert.equal(K.navnFor({ fra: '2025-05-01', til: '2026-04-30', moms: 'net' }), '01-05-2025 – 30-04-2026 netto');
  assert.equal(K.navnFor({ fra: '2026-01-01', til: '', moms: 'gross' }), '01-01-2026 – sidste dato brutto');
});

test('opret, vælg, ret og lås efter import', () => {
  const st = stier('k1');
  assert.deepEqual(K.hentKonverteringer(st, '2460110').konverteringer, []);
  assert.equal(fs.existsSync(K.konverteringFil(st, '2460110')), false, 'ingen fil, før der vælges noget');
  assert.throws(() => K.aktivKonvertering(st, '2460110'), /Vælg en konvertering/);
  const d1 = K.gemKonvertering(st, '2460110', { fra: '010125', til: '31/12-25', moms: 'net', omfang: 'full' });
  const k1 = d1.konverteringer[0];
  assert.deepEqual([k1.navn, k1.fra, k1.til, d1.aktiv], ['2025 netto', '2025-01-01', '2025-12-31', k1.id]);
  assert.deepEqual(K.valgFor(K.aktivKonvertering(st, '2460110')), { fra: '2025-01-01', til: '2025-12-31', omfang: 'full', moms: 'net' });
  const d2 = K.gemKonvertering(st, '2460110', { fra: '010126', til: '', moms: 'gross', omfang: 'full' });
  assert.equal(d2.konverteringer.length, 2);
  assert.equal(K.aktivKonvertering(st, '2460110').moms, 'gross');
  K.vaelgKonvertering(st, '2460110', k1.id);
  K.registrer(st, '2460110', k1.id, 'proeve', { ok: true, linjer: 812 });
  K.gemKonvertering(st, '2460110', { id: k1.id, fra: '010125', til: '301125', moms: 'net', omfang: 'full' });
  assert.equal(K.aktivKonvertering(st, '2460110').status.proeve, undefined, 'ændret periode nulstiller prøvekørsel');
  K.registrer(st, '2460110', k1.id, 'import', { linjer: 812 });
  assert.equal(K.aktivKonvertering(st, '2460110').laast, true);
  assert.throws(() => K.gemKonvertering(st, '2460110', { id: k1.id, fra: '010125', til: '311225', moms: 'net', omfang: 'full' }), /importeret og kan ikke ændres/);
  assert.throws(() => K.gemKonvertering(st, '2460110', { fra: '310225', moms: 'net' }), /kan ikke forstås/);
});

test('tidligere import i ImportHistorik bliver til en låst konvertering', () => {
  const st = stier('k2');
  fs.copyFileSync(path.join(FIX, 'ImportHistorik-test-efter-import.json'), path.join(st.aftaleMappe, 'ImportHistorik-2460110.json'));
  const d = K.hentKonverteringer(st, '2460110');
  assert.equal(d.konverteringer.length, 1);
  const k = d.konverteringer[0];
  assert.deepEqual([k.laast, k.moms, k.status.import.linjer, d.aktiv], [true, 'net', 2707, k.id]);
  assert.match(k.navn, /netto$/);
  assert.ok(fs.existsSync(K.konverteringFil(st, '2460110')));
});

test('v0.8.1: oversigt til forsiden læser kun og viser trin', () => {
  const st = stier('k3');
  assert.equal(K.oversigtKonvertering(st, '2460110'), null, 'ingen konvertering');
  fs.copyFileSync(path.join(FIX, 'ImportHistorik-test-efter-import.json'), path.join(st.aftaleMappe, 'ImportHistorik-2460110.json'));
  const o1 = K.oversigtKonvertering(st, '2460110');
  assert.deepEqual([o1.trin, o1.importLinjer, o1.laast, o1.bilag], ['importeret', 2707, true, null]);
  assert.equal(fs.existsSync(K.konverteringFil(st, '2460110')), false, 'forsiden opretter ikke filen');
  const d = K.hentKonverteringer(st, '2460110');
  K.registrer(st, '2460110', d.aktiv, 'bilag', { lagtPaa: 0, allerede: 65, kontrol: 34 });
  const o2 = K.oversigtKonvertering(st, '2460110');
  assert.deepEqual([o2.trin, o2.bilag.lagtPaa, o2.bilag.kontrol, o2.antal], ['importeret', 65, 34, 1]);
  K.gemKonvertering(st, '2460110', { fra: '010126', til: '311226', moms: 'gross', omfang: 'full' });
  const o3 = K.oversigtKonvertering(st, '2460110');
  assert.deepEqual([o3.navn, o3.trin, o3.antal], ['2026 brutto', 'ikke kørt', 2]);
});
