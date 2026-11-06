// v0.4.3: motorens lange fejlliste samles pr. årsag
import test from 'node:test';
import assert from 'node:assert/strict';
import { samlFejl } from '../src/fejltekst.mjs';

const punkt = (b, d, k) => `- bilag ${b} (${d}), momskode ${k}: MappingKilde fanen Moms mangler EconomicVærdi for '${k}'.`;

test('lang liste samles pr. momskode med antal og eksempler', () => {
  const tekst = 'STOP: RESKONTRO-KONVERTERING STOPPET: ' + [
    ...['250004', '250005', '250006', '250001', '250026', '250027'].map(b => punkt(b, '2025-06-19', 'EUv')),
    punkt('250003', '2025-05-23', 'I25'), punkt('800002', '2025-06-27', 'U25'), punkt('800003', '2025-06-27', 'U25'),
  ].join(' ');
  const k = samlFejl(tekst).split('\n');
  assert.equal(k[0], 'STOP: RESKONTRO-KONVERTERING STOPPET:');
  assert.equal(k[1], "• momskode EUv: MappingKilde fanen Moms mangler EconomicVærdi for 'EUv'. – 6 bilag (fx 250004, 250005, 250006, 250001, 250026 …)");
  assert.equal(k[2], "• momskode U25: MappingKilde fanen Moms mangler EconomicVærdi for 'U25'. – 2 bilag (fx 800002, 800003)");
  assert.equal(k[3], "• momskode I25: MappingKilde fanen Moms mangler EconomicVærdi for 'I25'. – 1 bilag (fx 250003)");
  assert.equal(k.at(-1), 'Den fulde liste står i loggen.');
});

test('korte og andre fejl vises uændret', () => {
  assert.equal(samlFejl('HF2: Kildekonto 6830 afviger.'), 'HF2: Kildekonto 6830 afviger.');
  assert.equal(samlFejl('STOP: x - bilag 1 (d), a'), 'STOP: x - bilag 1 (d), a');
});
