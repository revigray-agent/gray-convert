// v0.9.1 (B34): dubletnavne for fysiske bilag i ZIP stopper ikke; dubletter af data stopper fortsat
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempMiljoe, lavZip } from './hjaelp.mjs';
import { readZip, findZipEntry } from '../econagent/Program/src/zip-read.mjs';
import { listZipEntries } from '../econagent/Program/UnicontaImport/uniconta-parser.mjs';
import { indexFiles } from '../econagent/Program/core/bilag-v098/logic.mjs';

const rod = tempMiljoe();
const PDF = '%PDF-1.4 bilag';

test('bilags-ZIP med samme fil to gange kan læses; begge vises, motoren tæller én', async () => {
  const z = await lavZip(path.join(rod, 'bilag.zip'), [['1377_260005 Årsafslutning 2025-2026.PDF', PDF], ['1377_260005 Årsafslutning 2025-2026.PDF', PDF], ['1378_260006 Faktura.pdf', '%PDF-1.4 anden']]);
  const e = readZip(z);
  assert.equal(e.size, 3);
  assert.equal([...e.values()].filter(x => x.name.startsWith('1377_')).length, 2);
  for (const x of e.values()) assert.ok(x.read().length > 0);
  assert.equal(listZipEntries(z).length, 3);
  // Bilagsmotorens egen regel: identiske filer med samme reference er ét dokument (logic.mjs indexFiles)
  const crypto = await import('node:crypto');
  const filer = [...e.values()].map(x => { const b = x.read(); return { name: x.name, fullName: x.name, length: b.length, sha256: crypto.createHash('sha256').update(b).digest('hex') }; });
  const idx = indexFiles(filer);
  assert.equal(idx.get('1377').length, 1);
});

test('dubletter af data (CSV) i ZIP stopper fortsat', async () => {
  const z = await lavZip(path.join(rod, 'backup.zip'), [['GLTransClient.csv', 'a'], ['GLTransClient.csv', 'b']]);
  assert.throws(() => readZip(z), /Dubletfil i ZIP: GLTransClient\.csv/);
  const z2 = await lavZip(path.join(rod, 'backup2.zip'), [['x/GLTransClient.csv', 'a'], ['y/GLTransClient.csv', 'b']]);
  assert.throws(() => findZipEntry(readZip(z2), 'GLTransClient.csv'), /findes 2 gange/);
});
