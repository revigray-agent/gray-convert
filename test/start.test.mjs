// v0.8.2: start uden vindue (src/start.mjs) og stop, der afvises under en kørsel
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { tempMiljoe } from './hjaelp.mjs';

const rod = tempMiljoe();
process.env.GRAY_CONVERT_LOGS = path.join(rod, 'logs');
const { start, koererAllerede, logFil } = await import('../src/start.mjs');
const { lavServer } = await import('../src/server.mjs');
const { VERSION } = await import('../src/stier.mjs');

const ledigPort = () => new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });

test('start: serveren startes som separat proces, output i logfilen, anden start gør intet', async () => {
  const port = await ledigPort();
  const server = path.join(rod, 'falsk-server.mjs');
  fs.writeFileSync(server, `import http from 'node:http';
const s = http.createServer((q, r) => { if (q.url === '/api/status') { r.writeHead(200, {'Content-Type':'application/json'}); return r.end(JSON.stringify({ navn: 'GRAY Convert', version: '${VERSION}' })); } if (q.url === '/api/stop') { r.end('{}'); return setTimeout(() => process.exit(0), 50); } r.end(); });
s.listen(Number(process.env.PORT), '127.0.0.1', () => console.log('falsk server lytter'));
setTimeout(() => process.exit(0), 20000).unref();`);
  const r = await start({ port, server, vent: 8000 });
  try {
    assert.equal(r.ok, true, r.besked);
    assert.match(r.besked, /startet uden vindue/);
    assert.ok(await koererAllerede(port));
    const r2 = await start({ port, server, vent: 8000 });
    assert.deepEqual([r2.ok, r2.allerede], [true, true]);
    await new Promise(ok => setTimeout(ok, 200));
    const log = fs.readFileSync(logFil(), 'utf8');
    assert.match(log, /=== .* start af GRAY Convert v/);
    assert.match(log, /falsk server lytter/);
  } finally { await fetch(`http://127.0.0.1:${port}/api/stop`, { method: 'POST' }).catch(() => {}); }
});

test('start: fejl ved opstart vises med slutningen af loggen', async () => {
  const port = await ledigPort();
  const server = path.join(rod, 'fejl-server.mjs');
  fs.writeFileSync(server, `console.error('SPÆRRET: GRAY Convert kører allerede på maskinen X.'); process.exit(2);`);
  const r = await start({ port, server, vent: 8000 });
  assert.equal(r.ok, false);
  assert.match(r.besked, /kunne ikke starte:[\s\S]*SPÆRRET[\s\S]*Log: /);
});

test('start: en ældre version, der kører, meldes', async () => {
  const port = await ledigPort();
  const s = (await import('node:http')).createServer((q, r) => r.end(JSON.stringify({ navn: 'GRAY Convert', version: '0.0.1' }))).listen(port, '127.0.0.1');
  try {
    const r = await start({ port, server: 'findes-ikke.mjs' });
    assert.equal(r.allerede, true);
    assert.match(r.besked, /v0\.0\.1 kører allerede, men programmappen har v/);
  } finally { s.close(); }
});

test('/api/stop afvises med 409, mens en kørsel er i gang', async () => {
  let stoppet = 0, g = [{ aftale: '2471807', hvad: 'en import' }];
  const srv = lavServer({ port: 0, stop: () => { stoppet++; }, igang: () => g });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  srv.removeAllListeners('request');
  const ny = lavServer({ port, stop: () => { stoppet++; }, igang: () => g });
  srv.on('request', (req, res) => ny.emit('request', req, res));
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/stop`, { method: 'POST' });
    assert.equal(r.status, 409);
    assert.match((await r.json()).fejl, /der kører en import for 2471807/);
    g = [];
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/stop`, { method: 'POST' })).status, 200);
    await new Promise(ok => setTimeout(ok, 300));
    assert.equal(stoppet, 1);
  } finally { await new Promise(r => srv.close(r)); }
});
