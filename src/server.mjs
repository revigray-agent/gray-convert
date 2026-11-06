// GRAY Convert – webserver (node:http). Lytter kun på denne maskine (127.0.0.1) i v0.1 (B19).
// Start: node src/server.mjs   (port 3071, kan ændres med PORT)
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import * as E from './economic.mjs';
import * as I from './indstillinger.mjs';
import * as L from './laas.mjs';
import { migrerFraEconAgent } from './migrer.mjs';
import { NAVN, VERSION, laasFil } from './stier.mjs';
import { forside, aftaleSide } from './views.mjs';

const MAX_BODY = 64 * 1024;

function svar(res, status, type, body) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
  res.end(body);
}
const html = (res, body) => svar(res, 200, 'text/html; charset=utf-8', body);
const json = (res, status, obj) => svar(res, status, 'application/json; charset=utf-8', JSON.stringify(obj));

function laesJson(req) {
  return new Promise((ok, fejl) => {
    let n = 0; const dele = [];
    req.on('data', d => { n += d.length; if (n > MAX_BODY) { fejl(new Error('For stor forespørgsel.')); req.destroy(); } else dele.push(d); });
    req.on('end', () => { try { ok(dele.length ? JSON.parse(Buffer.concat(dele).toString('utf8')) : {}); } catch { fejl(new Error('Ugyldig forespørgsel.')); } });
    req.on('error', fejl);
  });
}

// Kun forespørgsler fra denne maskine og med en lokal Host-header (beskytter mod DNS-rebinding)
function lokal(req, port) {
  const ip = req.socket.remoteAddress;
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip)) return false;
  const host = String(req.headers.host || '');
  if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(host)) return false;
  if (req.method === 'POST') {
    const o = req.headers.origin;
    if (o && ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(o)) return false;
  }
  return true;
}

export function lavServer({ port }) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    try {
      if (!lokal(req, port)) return svar(res, 403, 'text/plain; charset=utf-8', 'Kun adgang fra denne maskine.');
      if (req.method === 'GET' && p === '/') {
        return html(res, forside({ aftaler: E.kendteAftaler(), status: E.status(), indst: I.hent() }));
      }
      let m;
      if (req.method === 'GET' && (m = /^\/aftale\/([1-9]\d{0,11})$/.exec(p))) {
        return html(res, aftaleSide({ nr: m[1], status: E.status(m[1]) }));
      }
      if (req.method === 'GET' && p === '/api/status') return json(res, 200, { navn: NAVN, version: VERSION });
      if (req.method === 'GET' && p === '/api/hent-token/status') return json(res, 200, E.hentTokenStatus());
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/kontroller$/.exec(p))) {
        await laesJson(req);
        return json(res, 200, await E.kontroller(m[1]));
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/hent-token$/.exec(p))) {
        await laesJson(req);
        E.startHentToken(m[1]);
        return json(res, 202, { startet: true });
      }
      if (req.method === 'POST' && p === '/api/migrer') {
        const b = await laesJson(req);
        const r = await migrerFraEconAgent(b.econagentMappe);
        I.gem({ econagentMappe: String(b.econagentMappe || '') });
        return json(res, 200, { aftaler: r.aftaler, gamleSprunget: r.gamleSprunget });
      }
      return svar(res, 404, 'text/plain; charset=utf-8', 'Siden findes ikke.');
    } catch (e) {
      return json(res, 400, { fejl: String(e.message || e).slice(0, 500) });
    }
  });
}

async function main() {
  const port = Number(process.env.PORT || I.hent().port || 3071);
  try { L.tag(laasFil()); } catch (e) { console.error(e.message); process.exit(2); }
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0));
  lavServer({ port }).listen(port, '127.0.0.1', () => {
    console.log(`${NAVN} v${VERSION} kører på http://localhost:${port} (kun denne maskine). Luk vinduet for at stoppe.`);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
