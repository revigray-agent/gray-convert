// v0.9.5: åben / privat / skjult / slet (fjern fra listen) – samme regler som GRAY Rapport
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempMiljoe, falskGFinans } from './hjaelp.mjs';

const rod = tempMiljoe();
const { lavServer } = await import('../src/server.mjs');
const I = await import('../src/indstillinger.mjs');
const K = await import('../src/kunde.mjs');

async function convert() {
  const srv = lavServer({ port: 0, loginTimeout: 800 });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  srv.removeAllListeners('request');
  const ny = lavServer({ port, loginTimeout: 800 });
  srv.on('request', (req, res) => ny.emit('request', req, res));
  const base = `http://127.0.0.1:${port}`;
  return {
    luk: () => new Promise(r => { srv.closeAllConnections?.(); srv.close(r); }),
    post: (p, data, cookie) => fetch(base + p, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(data ?? {}) }),
    get: (p, cookie) => fetch(base + p, { redirect: 'manual', headers: { Cookie: cookie } }),
  };
}
const cookieAf = r => (r.headers.get('set-cookie') || '').split(';')[0];

test('privat, overtag, skjul og slet', async () => {
  const g = await falskGFinans();
  const klient = path.join(rod, 'klientdata');
  fs.mkdirSync(path.join(klient, '412 Kunde ApS'), { recursive: true });
  I.gem({ gfinansServer: g.url, klientdataRod: klient });
  const st = K.gemKundenr('2500001', '412', klient);
  const c = await convert();
  try {
    const anne = cookieAf(await c.post('/api/login', { navn: 'anne', kode: 'hemmelig' }));
    const jesper = cookieAf(await c.post('/api/login', { navn: 'jesper', kode: 'hemmelig' }));
    // Anne gør den privat: Anne og admin (Jesper) ser den
    let r = await c.post('/api/aftale/2500001/synlighed', { felt: 'privat', v: true }, anne);
    assert.deepEqual(await r.json(), { privat: true, ejer: 'Anne', skjult: false, fjernet: false });
    assert.match(await (await c.get('/', anne)).text(), /data-nr="2500001"/);
    assert.match(await (await c.get('/', jesper)).text(), /data-nr="2500001"[\s\S]*class="sec overtag"/, 'admin ser den og kan overtage');
    // Admin overtager; nu ser Anne den ikke længere (svarer "findes ikke")
    r = await c.post('/api/aftale/2500001/synlighed', { felt: 'overtag', v: true }, anne);
    assert.equal(r.status, 403);
    await c.post('/api/aftale/2500001/synlighed', { felt: 'overtag', v: true }, jesper);
    assert.doesNotMatch(await (await c.get('/', anne)).text(), /data-nr="2500001"/);
    assert.equal((await c.get('/aftale/2500001', anne)).status, 404);
    assert.equal((await c.post('/api/aftale/2500001/kontrol', {}, anne)).status, 404);
    // Åben igen
    await c.post('/api/aftale/2500001/synlighed', { felt: 'privat', v: false }, jesper);
    assert.equal((await c.get('/aftale/2500001', anne)).status, 200);
    // Slet kræver admin, skjult og rigtig bekræftelse
    assert.match((await (await c.post('/api/aftale/2500001/slet', { bekraeft: '2500001' }, jesper)).json()).fejl, /Skjul aftalen først/);
    await c.post('/api/aftale/2500001/synlighed', { felt: 'skjult', v: true }, anne);
    assert.match(await (await c.get('/', anne)).text(), /data-nr="2500001" data-skjult="1" class="skj"/);
    assert.equal((await c.post('/api/aftale/2500001/slet', { bekraeft: '2500001' }, anne)).status, 403);
    assert.match((await (await c.post('/api/aftale/2500001/slet', { bekraeft: 'forkert' }, jesper)).json()).fejl, /passer ikke/);
    r = await c.post('/api/aftale/2500001/slet', { bekraeft: '412' }, jesper);
    assert.deepEqual(await r.json(), { ok: true });
    assert.doesNotMatch(await (await c.get('/', jesper)).text(), /data-nr="2500001"/, 'fjernet fra listen');
    for (const u of ['input', 'output', 'work']) assert.ok(fs.existsSync(path.join(st.aftaleMappe, u)), 'kundens data er urørt');
    assert.ok(fs.existsSync(path.join(st.aftaleMappe, 'MappingKilde-2500001.xlsx')));
    // Kan oprettes igen
    r = await c.post('/api/ny-aftale', { aftale: '2500001', kundenr: '412' }, jesper);
    assert.equal(r.status, 200);
    assert.match(await (await c.get('/', jesper)).text(), /data-nr="2500001" data-skjult="0"/);
  } finally { await c.luk(); await g.luk(); }
});

test('v0.10.0: visningsnavn i oversigten; tomt navn = e-conomics navn', async () => {
  const K2 = await import('../src/kunde.mjs');
  K2.gemStatus('2500002', { firmanavn: 'Kims Gulvbelægning ApS' });
  assert.equal(K2.gemVisningsnavn('2500002', '  Kims  Gulv '), 'Kims Gulv');
  const { forside } = await import('../src/views.mjs');
  const st = K2.alleStatus();
  let h = forside({ aftaler: ['2500002'], tokens: ['2500002'], kundenr: {}, aftaleStatus: st, status: {}, indst: {} });
  assert.match(h, /Kims Gulv<br><span class="small" title="Navn i e-conomic">e-conomic: Kims Gulvbelægning ApS/);
  assert.equal(K2.gemVisningsnavn('2500002', ''), '');
  h = forside({ aftaler: ['2500002'], tokens: ['2500002'], kundenr: {}, aftaleStatus: K2.alleStatus(), status: {}, indst: {} });
  assert.match(h, /<td>Kims Gulvbelægning ApS<\/td>/);
});
