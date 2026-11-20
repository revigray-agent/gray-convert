// v0.10.1: omdøbning med genforsøg ved låste filer (EPERM/EBUSY/EACCES)
import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import { lavOmdoeb, aktiverOmdoebVagt, deaktiverOmdoebVagt } from '../src/omdoeb-vagt.mjs';

const fejl = code => Object.assign(new Error(`${code}: operation not permitted, rename`), { code });

test('prøver igen ved EPERM og lykkes', async () => {
  let n = 0; const log = [];
  const r = lavOmdoeb({ startMs: 1, log: t => log.push(t), rename: async () => { if (++n < 3) throw fejl('EPERM'); return 'ok'; } });
  assert.equal(await r('a', 'b'), 'ok');
  assert.equal(n, 3); assert.equal(log.length, 2); assert.match(log[0], /EPERM \(forsøg 1 af 10\)/);
});

test('giver op efter maks forsøg og kaster den oprindelige fejl', async () => {
  let n = 0;
  const r = lavOmdoeb({ forsoeg: 4, startMs: 1, rename: async () => { n++; throw fejl('EBUSY'); } });
  await assert.rejects(r('a', 'b'), /EBUSY/); assert.equal(n, 4);
});

test('andre fejl (fx ENOENT) gentages ikke', async () => {
  let n = 0;
  const r = lavOmdoeb({ startMs: 1, rename: async () => { n++; throw fejl('ENOENT'); } });
  await assert.rejects(r('a', 'b'), /ENOENT/); assert.equal(n, 1);
});

test('aktivering erstatter fs.promises.rename, som bilagsmotoren bruger (import fsp from node:fs/promises)', async () => {
  const foer = fsp.rename;
  aktiverOmdoebVagt();
  assert.notEqual(fsp.rename, foer);
  assert.equal((await import('node:fs')).default.promises.rename, fsp.rename, 'samme objekt som fs.promises');
  deaktiverOmdoebVagt();
  assert.equal(fsp.rename, foer);
});
