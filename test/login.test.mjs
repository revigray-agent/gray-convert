// v0.9.0: login i Convert mod GFinans-serveren (falsk server), sessioner, husket login og adgangskontrol
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { tempMiljoe, falskGFinans } from './hjaelp.mjs';

const rod = tempMiljoe();
const { lavServer } = await import('../src/server.mjs');
const I = await import('../src/indstillinger.mjs');
const LOGIN = await import('../src/login.mjs');

const KODE = 'hemmelig';
const ledigPort = () => new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });

async function convert(opt = {}) {
  const srv = lavServer({ port: 0, loginTimeout: 800, ...opt });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  srv.removeAllListeners('request');
  const ny = lavServer({ port, loginTimeout: 800, ...opt });
  srv.on('request', (req, res) => ny.emit('request', req, res));
  const base = `http://127.0.0.1:${port}`;
  return {
    base, luk: () => new Promise(r => { srv.closeAllConnections?.(); srv.close(r); }),
    post: (p, data, cookie) => fetch(base + p, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(data ?? {}) }),
    get: (p, cookie) => fetch(base + p, { redirect: 'manual', headers: cookie ? { Cookie: cookie } : {} }),
  };
}
const cookieAf = r => (r.headers.get('set-cookie') || '').split(';')[0];
const alleFiler = d => fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).map(f => path.join(d, String(f))).filter(f => fs.statSync(f).isFile()) : [];

test('uden server angivet: login-side med feltet, adressen kan kun angives én gang uden login', async () => {
  LOGIN._nulstil();
  const c = await convert();
  try {
    let r = await c.get('/');
    assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/login');
    const t = await (await c.get('/login')).text();
    assert.match(t, /GFinans-serveren er ikke angivet/);
    assert.equal((await c.post('/api/login/server', { gfinansServer: 'http://x/y' })).status, 400);
    r = await c.post('/api/login/server', { gfinansServer: 'http://127.0.0.1:1/' });
    assert.deepEqual(await r.json(), { gfinansServer: 'http://127.0.0.1:1' });
    r = await c.post('/api/login/server', { gfinansServer: 'http://ond.server:80' });
    assert.equal(r.status, 403, 'kan ikke ændres uden login, når den er angivet');
    assert.equal(I.hent().gfinansServer, 'http://127.0.0.1:1');
  } finally { await c.luk(); }
});

test('login mod serveren: 200, 401, 403, 429, ugyldigt svar, ingen forbindelse og tidsgrænse', async () => {
  LOGIN._nulstil();
  const g = await falskGFinans();
  I.gem({ gfinansServer: g.url });
  const c = await convert();
  try {
    // Uden login: API giver 401 JSON, sider omdirigeres; åbne ruter virker
    let r = await c.get('/api/hent-token/status');
    assert.equal(r.status, 401); assert.equal((await r.json()).login, true);
    assert.equal((await c.get('/aftale/2471807')).status, 302);
    assert.equal((await c.get('/api/status')).status, 200);
    assert.equal((await c.get('/static/logo.png')).status, 200);

    r = await c.post('/api/login', { navn: 'jesper', kode: 'forkert' });
    assert.equal(r.status, 401); assert.match((await r.json()).fejl, /Forkert brugernavn/);
    r = await c.post('/api/login', { navn: 'midl', kode: 'x' });
    assert.equal(r.status, 403); assert.match((await r.json()).fejl, /skal skiftes i GRAY Rapport/);
    r = await c.post('/api/login', { navn: 'spaerret', kode: 'x' });
    assert.equal(r.status, 429); assert.match((await r.json()).fejl, /For mange forkerte forsøg/);
    r = await c.post('/api/login', { navn: 'ugyldig', kode: 'x' });
    assert.equal(r.status, 502); assert.match((await r.json()).fejl, /ugyldigt svar/);
    r = await c.post('/api/login', { navn: 'langsom', kode: 'x' });
    assert.equal(r.status, 503); assert.match((await r.json()).fejl, /svarer ikke .* Netværk slået til/);
    assert.ok(g.kald.every(k => k.modul === 'Convert' && k.harKode));

    r = await c.post('/api/login', { navn: 'jesper', kode: KODE });
    assert.equal(r.status, 200);
    assert.deepEqual((await r.json()).bruger, { navn: 'Jesper', admin: true, husket: false, gyldigTil: null });
    const ck = cookieAf(r);
    assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
    r = await c.get('/', ck);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /👤 Jesper \(admin\)/);
    assert.equal((await c.get('/api/hent-token/status', ck)).status, 200);
    assert.equal((await c.get('/login', ck)).status, 302, 'allerede logget ind');

    // Log ud
    await c.post('/api/logud', {}, ck);
    assert.equal((await c.get('/api/hent-token/status', ck)).status, 401);
  } finally { await c.luk(); await g.luk(); }

  // Ingen forbindelse (serveren er lukket) og ingen husket bruger for "anne"
  const c2 = await convert();
  try {
    const r = await c2.post('/api/login', { navn: 'anne', kode: KODE });
    assert.equal(r.status, 503); assert.match((await r.json()).fejl, /svarer ikke/);
  } finally { await c2.luk(); }
});

test('admin-krav: kun admin kan ændre indstillinger og hente adgang fra EconAgent', async () => {
  LOGIN._nulstil();
  const g = await falskGFinans();
  I.gem({ gfinansServer: g.url });
  const c = await convert();
  try {
    const anne = cookieAf(await c.post('/api/login', { navn: 'anne', kode: KODE }));
    let r = await c.post('/api/indstillinger', { gfinansServer: 'http://ond.server:80' }, anne);
    assert.equal(r.status, 403); assert.match((await r.json()).fejl, /Kun en admin/);
    assert.equal((await c.post('/api/migrer', { econagentMappe: '/x' }, anne)).status, 403);
    assert.match(await (await c.get('/', anne)).text(), /id="gfServer" disabled/);
    const jesper = cookieAf(await c.post('/api/login', { navn: 'jesper', kode: KODE }));
    r = await c.post('/api/indstillinger', { gfinansServer: g.url + '/' }, jesper);
    assert.equal((await r.json()).gfinansServer, g.url);
  } finally { await c.luk(); await g.luk(); }
});

test('husket login: kun når serveren ikke svarer, højst 7 dage, slettes ved 401, lokal spærring', async () => {
  LOGIN._nulstil();
  const g = await falskGFinans();
  I.gem({ gfinansServer: g.url });
  const c = await convert();
  try {
    assert.equal((await c.post('/api/login', { navn: 'jesper', kode: KODE })).status, 200);
    assert.ok(fs.existsSync(process.env.GRAY_CONVERT_LOGIN_FIL), 'husket login gemt lokalt');
  } finally { await g.luk(); }
  try {
    // Serveren er nede: husket login virker med rigtig kode (navn uanset store/små bogstaver)
    let r = await c.post('/api/login', { navn: 'JESPER', kode: KODE });
    assert.equal(r.status, 200);
    const b = (await r.json()).bruger;
    assert.equal(b.husket, true); assert.equal(b.navn, 'Jesper'); assert.ok(Date.parse(b.gyldigTil) > Date.now() + 6 * 24 * 3600e3);
    assert.match(await (await c.get('/', cookieAf(r))).text(), /uden server \(husket login, gyldigt til/);
    // Forkert kode: afvist, og efter 5 forsøg spærret
    for (let i = 0; i < 4; i++) assert.equal((await c.post('/api/login', { navn: 'jesper', kode: 'nej' })).status, 401);
    assert.equal((await c.post('/api/login', { navn: 'jesper', kode: 'nej' })).status, 401);
    r = await c.post('/api/login', { navn: 'jesper', kode: KODE });
    assert.equal(r.status, 429, 'spærret efter 5 forkerte');
  } finally { await c.luk(); }

  // Ældre end 7 dage: afvises
  LOGIN._nulstil();
  const H = await import('../src/hemmelig.mjs');
  const o = JSON.parse(fs.readFileSync(process.env.GRAY_CONVERT_LOGIN_FIL, 'utf8'));
  const d = H.dekrypter(o); d.brugere.jesper.tid -= 8 * 24 * 3600e3;
  fs.writeFileSync(process.env.GRAY_CONVERT_LOGIN_FIL, JSON.stringify(H.krypter(d)));
  const c2 = await convert();
  try { assert.equal((await c2.post('/api/login', { navn: 'jesper', kode: KODE })).status, 503); } finally { await c2.luk(); }

  // 401 fra serveren sletter det huskede login
  LOGIN._nulstil();
  const g2 = await falskGFinans();
  I.gem({ gfinansServer: g2.url });
  const c3 = await convert();
  try {
    await c3.post('/api/login', { navn: 'jesper', kode: KODE });
    assert.equal((await c3.post('/api/login', { navn: 'jesper', kode: 'forkert' })).status, 401);
  } finally { await g2.luk(); }
  try { assert.equal((await c3.post('/api/login', { navn: 'jesper', kode: KODE })).status, 503, 'husket login er slettet'); } finally { await c3.luk(); }
});

test('adgangskoden findes ikke i log, svar eller filer', async () => {
  LOGIN._nulstil();
  const KODE2 = 'hemmelig';
  const g = await falskGFinans();
  I.gem({ gfinansServer: g.url });
  const logs = [];
  const orig = console.log; console.log = (...a) => { logs.push(a.join(' ')); };
  const c = await convert();
  try {
    const svar = [];
    for (const [n, k] of [['jesper', KODE2], ['jesper', 'MinFORKERTEkode1'], ['midl', 'MinMIDLkode2']]) svar.push(await (await c.post('/api/login', { navn: n, kode: k })).text());
    for (const k of [KODE2, 'MinFORKERTEkode1', 'MinMIDLkode2']) {
      assert.ok(!logs.join('\n').includes(k), 'ikke i log');
      assert.ok(!svar.join('\n').includes(k), 'ikke i svar');
      for (const f of alleFiler(rod)) assert.ok(!fs.readFileSync(f).includes(k), `ikke i ${f}`);
    }
    assert.ok(logs.some(l => /Login: Jesper \(admin\) godkendt/.test(l)));
  } finally { console.log = orig; await c.luk(); await g.luk(); }
});
