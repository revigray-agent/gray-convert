// v0.4.2: datoindtastning (dansk dag-måned-år)
import test from 'node:test';
import assert from 'node:assert/strict';
import { fortolkDato } from '../src/dato.mjs';
import { tjekValg } from '../src/proeve.mjs';
import { aftaleSide } from '../src/views.mjs';

test('godtagne formater', () => {
  for (const s of ['010125', '01012025', '1/1-25', '1/1-2025', '1-1-25', '1.1.25', '1/1/2025', '2025-01-01', ' 1 / 1 - 25 ', '20250101'])
    assert.equal(fortolkDato(s), '2025-01-01', s);
  assert.equal(fortolkDato('300426'), '2026-04-30');
  assert.equal(fortolkDato('31.12.2025'), '2025-12-31');
  assert.equal(fortolkDato(''), '');
  assert.equal(fortolkDato(undefined), '');
});

test('der gættes ikke', () => {
  for (const s of ['310225', '1/1', '0101', '32-01-25', '1/13-25', 'i går', '2025-02-30', '0101251'])
    assert.equal(fortolkDato(s), null, s);
});

test('serveren fortolker og afviser som browseren', () => {
  assert.deepEqual(tjekValg({ fra: '010525', til: '30/4-26' }), { fra: '2025-05-01', til: '2026-04-30', omfang: 'full', moms: 'net' });
  assert.throws(() => tjekValg({ fra: '310225' }), /Fra-datoen '310225' kan ikke forstås/);
  assert.throws(() => tjekValg({ til: '1/1' }), /Til-datoen/);
  assert.throws(() => tjekValg({ fra: '010226', til: '010126' }), /efter/);
});

test('siden bruger samme fortolkning som serveren', () => {
  const h = aftaleSide({ nr: '1', status: {}, kunde: { kundenr: '1', kundemappe: 'x', aftaleMappe: 'y', input: 'z' } });
  const kilde = /const fortolkDato = (function fortolkDato[\s\S]*?\n})/.exec(h)[1];
  const klient = new Function(`return (${kilde})`)();
  for (const s of ['010125', '1/1-25', '20250101', '310225', '1/1', '']) assert.equal(klient(s), fortolkDato(s), s);
});
