import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempMiljoe, falskEconomic } from './hjaelp.mjs';

const rod = tempMiljoe();
const H = await import('../src/hemmelig.mjs');
const E = await import('../src/economic.mjs');
const L = await import('../src/laas.mjs');
const { migrerFraEconAgent, findProgramMappe } = await import('../src/migrer.mjs');
const { lavServer } = await import('../src/server.mjs');
const fe = await falskEconomic();
test.after(() => fe.luk());

const APP = 'app-secret-12345678901234567890';

test('hemmeligheder krypteres og kan læses igen; værdien står ikke i klartekst på disken', () => {
  H.gem('agent', { email: 'agent@eksempel.dk', password: 'meget-hemmeligt' });
  assert.deepEqual(H.hent('agent'), { email: 'agent@eksempel.dk', password: 'meget-hemmeligt' });
  const raa = fs.readFileSync(path.join(rod, 'secrets', 'agent.json'), 'utf8');
  assert.ok(!raa.includes('meget-hemmeligt') && !raa.includes('agent@eksempel.dk'));
  assert.ok(fs.existsSync(path.join(rod, 'secrets', 'portable.key')));
});

test('samme filformat som GRAY Rapport (v, gemt, iv, tag, data)', () => {
  const o = JSON.parse(fs.readFileSync(path.join(rod, 'secrets', 'agent.json'), 'utf8'));
  assert.deepEqual(Object.keys(o).sort(), ['data', 'gemt', 'iv', 'tag', 'v']);
  assert.equal(o.v, 1);
});

test('ugyldige aftalenumre afvises', () => {
  for (const nr of ['', '0', '012', 'abc', '12a', '1234567890123']) assert.throws(() => E.aftaleNavn(nr));
  assert.equal(E.aftaleNavn('2471807'), 'aftale-2471807');
});

test('token gemmes kun, når GET /self bekræfter præcis den aftale', async () => {
  H.gem('app', { appSecret: APP });
  await assert.rejects(E.gemToken('2471807', 'grant-2465930-aaaaaaaaaaaaaaaa'), /SIKKERHEDSSTOP: Tokenet hører til aftale 2465930, ikke 2471807/);
  assert.equal(H.findes('aftale-2471807'), false);
  const self = await E.gemToken('2471807', 'grant-2471807-aaaaaaaaaaaaaaaa');
  assert.equal(self.company.name, 'Testfirma 2471807 ApS');
  assert.equal(H.findes('aftale-2471807'), true);
});

test('kontroller() læser aftale og firmanavn og giver aldrig tokens tilbage', async () => {
  const r = await E.kontroller('2471807');
  assert.equal(r.aftalenummer, '2471807');
  assert.equal(r.firmanavn, 'Testfirma 2471807 ApS');
  assert.ok(!JSON.stringify(r).includes('grant-') && !JSON.stringify(r).includes(APP));
  assert.deepEqual(E.kendteAftaler(), ['2471807']);
});

test('afvist token giver en fejl uden tokenværdien', async () => {
  H.gem('aftale-2460110', 'grant-ugyldigt-xxxxxxxxxxxxxxxx');
  await assert.rejects(E.kontroller('2460110'), e => /HTTP 401/.test(e.message) && !e.message.includes('grant-'));
});

test('låsefil: en anden maskine med frisk lås spærrer, en gammel lås gør ikke', () => {
  const fil = path.join(rod, 'test.laas');
  fs.writeFileSync(fil, JSON.stringify({ maskine: 'ANDEN-PC', pid: 1, tid: Date.now() }));
  assert.equal(L.optaget(fil).maskine, 'ANDEN-PC');
  fs.writeFileSync(fil, JSON.stringify({ maskine: 'ANDEN-PC', pid: 1, tid: Date.now() - L.FRIST - 1000 }));
  assert.equal(L.optaget(fil), null);
});

test('hent token med agentbruger: tokenet kontrolleres før det gemmes', async () => {
  H.gem('agent', { email: 'agent@eksempel.dk', password: 'x' });
  const falskBrowser = {
    launchAgentBrowser: async () => ({ pages: () => [{}], newPage: async () => ({}), close: async () => {} }),
    acquireAgreementGrantToken: async (page, agent, settings, log) => { log(`Aftale ${settings.expectedAgreement}`); return 'grant-2465930-bbbbbbbbbbbbbbbb'; },
  };
  await E.startHentToken('2465930', { browserModul: falskBrowser });
  const s = E.hentTokenStatus();
  assert.equal(s.ok, true);
  assert.equal(s.firmanavn, 'Testfirma 2465930 ApS');
  assert.equal(H.findes('aftale-2465930'), true);

  const forkert = { ...falskBrowser, acquireAgreementGrantToken: async () => 'grant-9999999-cccccccccccccccc' };
  await E.startHentToken('2465931', { browserModul: forkert });
  assert.match(E.hentTokenStatus().fejl, /SIKKERHEDSSTOP/);
  assert.equal(H.findes('aftale-2465931'), false);
});

function lavEconAgent(mappe, { portable = true } = {}) {
  const p = path.join(mappe, 'Program');
  fs.mkdirSync(path.join(p, 'auth'), { recursive: true });
  fs.mkdirSync(path.join(p, 'secrets', 'agreements'), { recursive: true });
  fs.writeFileSync(path.join(p, 'auth', 'Get-Secrets.ps1'), '');
  if (portable) {
    fs.writeFileSync(path.join(p, 'secrets', 'portable.key'), 'x');
    fs.writeFileSync(path.join(p, 'secrets', 'auth.portable.json'), '{}');
  }
  for (const nr of ['2460110', '2465930', '2471807']) fs.writeFileSync(path.join(p, 'secrets', 'agreements', `${nr}.portable.json`), '{}');
  fs.writeFileSync(path.join(p, 'secrets', 'agreements', '1111111.dpapi.json'), '{}');
  return p;
}

test('adgang fra EconAgent: læser via EconAgents scripts, kontrollerer hvert token og ændrer ingen filer i EconAgent', async () => {
  const ea = path.join(rod, 'EconAgent');
  const p = lavEconAgent(ea);
  const foer = fs.readdirSync(path.join(p, 'secrets'), { recursive: true }).sort();
  const kald = [];
  const ps = (programMappe, script, args) => {
    kald.push(script);
    assert.equal(programMappe, p);
    if (script === 'Get-Secrets.ps1') return { status: 0, stdout: JSON.stringify({ email: 'agent@eksempel.dk', password: 'pw', appSecretToken: APP }) };
    const nr = args[1];
    if (nr === '2460110') return { status: 2, stdout: '' };
    if (nr === '2465930') return { status: 0, stdout: 'grant-2465930-dddddddddddddddd' };
    return { status: 0, stdout: 'grant-1234567-eeeeeeeeeeeeeeee' };
  };
  const r = await migrerFraEconAgent(ea, { ps, platform: 'win32' });
  assert.deepEqual(r.aftaler.map(a => [a.nr, a.ok]), [['2460110', false], ['2465930', true], ['2471807', false]]);
  assert.match(r.aftaler[2].tekst, /SIKKERHEDSSTOP/);
  assert.deepEqual(r.gamleSprunget, ['1111111']);
  assert.equal(H.hent('agent').email, 'agent@eksempel.dk');
  assert.equal(H.hent('app').appSecret, APP);
  assert.deepEqual(fs.readdirSync(path.join(p, 'secrets'), { recursive: true }).sort(), foer);
  assert.equal(kald.filter(k => k === 'Get-AgreementToken.ps1').length, 3);
});

test('adgang fra EconAgent stopper uden at kalde scripts, når kun gamle filer findes', async () => {
  const ea = path.join(rod, 'EconAgentGammel');
  lavEconAgent(ea, { portable: false });
  let kaldt = false;
  await assert.rejects(migrerFraEconAgent(ea, { ps: () => { kaldt = true; }, platform: 'win32' }), /STOP: EconAgents portable.key findes ikke/);
  assert.equal(kaldt, false);
  assert.throws(() => findProgramMappe(path.join(rod, 'findes-ikke')), /indeholder ikke en EconAgent-installation/);
  await assert.rejects(migrerFraEconAgent(ea, { platform: 'linux' }), /kun hentes på Windows/);
});

test('webserver: forside og aftaleside virker, fremmed Host-header afvises', async () => {
  const srv = lavServer({ port: 0 });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  srv.removeAllListeners('request');
  const ny = lavServer({ port, kraevLogin: false });
  srv.on('request', (req, res) => ny.emit('request', req, res));
  const base = `http://127.0.0.1:${port}`;
  // v0.8.1: forsiden viser konverteringen ud fra kundens ImportHistorik (kun læsning)
  const klient = path.join(rod, 'klientdata'), aftMappe = path.join(klient, '002 Test', 'GFinans', '2471807');
  fs.mkdirSync(aftMappe, { recursive: true });
  fs.copyFileSync(new URL('./fixtures/ImportHistorik-test-efter-import.json', import.meta.url), path.join(aftMappe, 'ImportHistorik-2471807.json'));
  (await import('../src/indstillinger.mjs')).gem({ klientdataRod: klient });
  (await import('../src/kunde.mjs')).gemKundenr('2471807', '002', klient);
  try {
    const f = await fetch(`${base}/`);
    assert.equal(f.status, 200);
    const t = await f.text();
    assert.match(t, /GRAY Convert/);
    assert.match(t, /2471807/);
    assert.match(t, /netto<\/b> – importeret \d\d-\d\d-\d{4} \(2707 linjer\)/);
    assert.ok(!fs.existsSync(path.join(aftMappe, 'Konverteringer-2471807.json')), 'forsiden skriver ikke hos kunden');
    assert.ok(!t.includes('grant-') && !t.includes(APP));
    assert.equal((await fetch(`${base}/aftale/2471807`)).status, 200);
    const k = await fetch(`${base}/api/aftale/2471807/kontroller`, { method: 'POST', body: '{}' });
    assert.equal((await k.json()).firmanavn, 'Testfirma 2471807 ApS');
    const http = await import('node:http');
    const fremmed = await new Promise((ok, fejl) => http.get({ host: '127.0.0.1', port, path: '/', headers: { Host: 'ondsindet.example:80' } }, r => { r.resume(); ok(r.statusCode); }).on('error', fejl));
    assert.equal(fremmed, 403);
    const csrf = await fetch(`${base}/api/aftale/2471807/kontroller`, { method: 'POST', body: '{}', headers: { Origin: 'http://ondsindet.example' } });
    assert.equal(csrf.status, 403);
    assert.equal((await fetch(`${base}/aftale/0123`)).status, 404);
  } finally { await new Promise(r => srv.close(r)); }
});

test('webserver: /api/stop stopper kun ved kald fra denne maskine', async () => {
  let stoppet = 0;
  const srv = lavServer({ port: 0, stop: () => { stoppet++; } });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  srv.removeAllListeners('request');
  const ny = lavServer({ port, stop: () => { stoppet++; } });
  srv.on('request', (req, res) => ny.emit('request', req, res));
  try {
    const fremmed = await fetch(`http://127.0.0.1:${port}/api/stop`, { method: 'POST', headers: { Origin: 'http://ondsindet.example' } });
    assert.equal(fremmed.status, 403);
    const r = await fetch(`http://127.0.0.1:${port}/api/stop`, { method: 'POST' });
    assert.equal((await r.json()).stopper, true);
    await new Promise(r2 => setTimeout(r2, 300));
    assert.equal(stoppet, 1);
  } finally { await new Promise(r => srv.close(r)); }
});
