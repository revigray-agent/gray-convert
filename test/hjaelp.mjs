// Fælles testopsætning: alt i en midlertidig mappe, aldrig i programmappen
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function tempMiljoe() {
  const rod = fs.mkdtempSync(path.join(os.tmpdir(), 'gray-convert-test-'));
  process.env.GRAY_CONVERT_SECRETS = path.join(rod, 'secrets');
  process.env.GRAY_CONVERT_INDSTILLINGER = path.join(rod, 'indstillinger.json');
  process.env.GRAY_CONVERT_LAAS = path.join(rod, 'convert.laas');
  process.env.GRAY_CONVERT_BROWSER = path.join(rod, 'browser');
  process.env.GRAY_CONVERT_DATA = path.join(rod, 'data', 'aftaler.json');
  process.env.GRAY_CONVERT_LOGIN_FIL = path.join(rod, 'lokal', 'GFinans', 'Convert', 'login.json');
  process.env.GRAY_CONVERT_LOGS = path.join(rod, 'logs');
  return rod;
}

// Falsk e-conomic: GET /self svarer ud fra grant-tokenet ("grant-<aftale>-...")
export async function falskEconomic() {
  const http = await import('node:http');
  const kald = [];
  const server = http.createServer((req, res) => {
    kald.push({ url: req.url, app: req.headers['x-appsecrettoken'], grant: req.headers['x-agreementgranttoken'] });
    const m = /^grant-(\d+)-/.exec(String(req.headers['x-agreementgranttoken'] || ''));
    if (req.url !== '/self' || req.headers['x-appsecrettoken'] !== 'app-secret-12345678901234567890' || !m) {
      res.writeHead(401, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ message: 'Unauthorized' }));
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ agreementNumber: Number(m[1]), company: { name: `Testfirma ${m[1]} ApS` } }));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  process.env.GRAY_CONVERT_ECONOMIC_URL = `http://127.0.0.1:${server.address().port}`;
  return { server, kald, luk: () => new Promise(r => server.close(r)) };
}

// Minimal ZIP-skriver til testdata (ukomprimeret). filer: { 'navn': 'indhold' | Buffer }
export async function lavZip(fil, filer) {
  const zlib = await import('node:zlib');
  const lokale = [], central = []; let pos = 0;
  for (const [navn, indhold] of (Array.isArray(filer) ? filer : Object.entries(filer))) { // v0.9.1: liste af [navn, indhold] tillader dubletnavne
    const data = Buffer.isBuffer(indhold) ? indhold : Buffer.from(indhold, 'utf8');
    const n = Buffer.from(navn, 'utf8'), crc = zlib.crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    lokale.push(h, n, data);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(pos, 42);
    central.push(c, n);
    pos += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(pos, 16);
  fs.mkdirSync(path.dirname(fil), { recursive: true });
  fs.writeFileSync(fil, Buffer.concat([...lokale, cd, end]));
  return fil;
}

// v0.9.0: falsk GFinans-server (GRAY Rapport POST /api/gfinans/login). Svaret styres af brugernavnet.
// jesper/hemmelig → 200 admin, anne/hemmelig → 200, midl → 403, spaerret → 429, ugyldig → 200 uden JSON, langsom → svarer efter 3 sek.
export async function falskGFinans() {
  const http = await import('node:http');
  const kald = [];
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', d => b += d); req.on('end', () => {
      let j = {}; try { j = JSON.parse(b); } catch {}
      kald.push({ url: req.url, navn: j.navn, modul: j.modul, harKode: typeof j.kode === 'string' });
      const send = (st, o) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.url !== '/api/gfinans/login' || req.method !== 'POST') return send(404, { ok: false });
      if (j.navn === 'langsom') return setTimeout(() => send(200, { ok: true, bruger: { navn: 'Langsom', admin: false } }), 3000);
      if (j.navn === 'ugyldig') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<html>'); }
      if (j.navn === 'midl') return send(403, { ok: false, fejl: 'Adgangskoden skal skiftes i GRAY Rapport, før den kan bruges.' });
      if (j.navn === 'spaerret') return send(429, { ok: false, fejl: 'For mange forkerte forsøg. Prøv igen om lidt.' });
      if (j.kode === 'hemmelig' && j.navn === 'jesper') return send(200, { ok: true, bruger: { navn: 'Jesper', admin: true } });
      if (j.kode === 'hemmelig' && j.navn === 'anne') return send(200, { ok: true, bruger: { navn: 'Anne', admin: false } });
      return send(401, { ok: false, fejl: 'Forkert brugernavn eller adgangskode.' });
    });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${srv.address().port}`, kald, luk: () => new Promise(r => { srv.closeAllConnections?.(); srv.close(r); }) };
}
