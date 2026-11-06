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
