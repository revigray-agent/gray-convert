// v0.8.3: Opret ny kunde på forsiden (kundemappe slås op, aftalemapper oprettes, kundemappe oprettes aldrig)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempMiljoe } from './hjaelp.mjs';

const rod = tempMiljoe();
const { lavServer } = await import('../src/server.mjs');
const I = await import('../src/indstillinger.mjs');
const K = await import('../src/kunde.mjs');

async function server() {
  const srv = lavServer({ port: 0 });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  srv.removeAllListeners('request');
  const ny = lavServer({ port, kraevLogin: false });
  srv.on('request', (req, res) => ny.emit('request', req, res));
  return { srv, base: `http://127.0.0.1:${port}` };
}
const post = (base, p, data) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });

test('opret ny kunde: opslag, oprettelse, dublet og fejl', async () => {
  const klient = path.join(rod, 'klientdata');
  fs.mkdirSync(path.join(klient, '412 Ny Kunde ApS'), { recursive: true });
  fs.mkdirSync(path.join(klient, '500 A'), { recursive: true });
  fs.mkdirSync(path.join(klient, '500 B'), { recursive: true });
  I.gem({ klientdataRod: klient });
  const { srv, base } = await server();
  try {
    let r = await fetch(`${base}/api/kundemappe?nr=412`);
    assert.deepEqual(await r.json(), { kundenr: '412', kundemappe: '412 Ny Kunde ApS' });
    r = await fetch(`${base}/api/kundemappe?nr=999`);
    assert.equal(r.status, 400); assert.match((await r.json()).fejl, /ingen kundemappe for kundenummer 999/);
    r = await fetch(`${base}/api/kundemappe?nr=500`);
    assert.match((await r.json()).fejl, /flere mapper/);

    r = await post(base, '/api/ny-aftale', { aftale: '012', kundenr: '412' });
    assert.equal(r.status, 400); assert.match((await r.json()).fejl, /4–12 cifre/);
    r = await post(base, '/api/ny-aftale', { aftale: '2500001', kundenr: '999' });
    assert.equal(r.status, 400);
    assert.equal(fs.existsSync(path.join(klient, '999')), false, 'kundemappe oprettes aldrig');
    assert.equal(K.hentKundenr('2500001'), null);

    r = await post(base, '/api/ny-aftale', { aftale: '2500001', kundenr: '412' });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { aftale: '2500001', kundenr: '412', kundemappe: '412 Ny Kunde ApS', url: '/aftale/2500001' });
    for (const u of ['input', 'output', 'work']) assert.ok(fs.existsSync(path.join(klient, '412 Ny Kunde ApS', 'GFinans', '2500001', u)));

    r = await post(base, '/api/ny-aftale', { aftale: '2500001', kundenr: '412' });
    assert.equal(r.status, 409);
    const j = await r.json(); assert.equal(j.findes, true); assert.match(j.fejl, /^Aftale 2500001 findes allerede i Convert \(kundenr\. 412\)/);

    // Forsiden viser den nye aftale uden token
    const t = await (await fetch(`${base}/`)).text();
    assert.match(t, /<tr data-nr="2500001" data-skjult="0" class=""><td>412<\/td><td>2500001<\/td><td><span class="small">afventer token/);
    assert.ok(t.includes('id="opretKunde"'));
    new Function(t.split('<script>')[1].split('</script>')[0]);
  } finally { await new Promise(r => srv.close(r)); }
});

test('v0.9.6: /api/aftale/:nr/analyse kører alle tre dele og fortsætter ved fejl', async () => {
  const { srv, base } = await server();
  try {
    const r = await post(base, '/api/aftale/2500001/analyse', {});
    assert.equal(r.status, 200);
    const j = await r.json();
    for (const k of ['mapping', 'kontrol', 'stamdata']) assert.ok(k in j, k);
    assert.equal(typeof j.varighedSek, 'number');
    // Uden Uniconta-input fejler delene hver for sig, men svaret kommer samlet
    assert.equal(j.mapping.ok, false);
  } finally { await new Promise(r => srv.close(r)); }
});
