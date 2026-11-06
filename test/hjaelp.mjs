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
  for (const [navn, indhold] of Object.entries(filer)) {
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
