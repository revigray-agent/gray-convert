// GRAY Convert – start uden vindue (v0.8.2).
// Bruges af "Start Convert.cmd": kører Convert allerede, sker der intet (browseren åbnes af .cmd-filen).
// Ellers startes serveren som en separat proces uden vindue, og output skrives til logs\convert.log i programmappen.
// Kan serveren ikke starte (fx spærret af en anden pc), vises slutningen af loggen, og exit-koden er 1.
// Stop sker under ⚙ Programindstillinger (POST /api/stop) eller med "Opdater Convert.cmd".
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { PROGRAM, NAVN, VERSION } from './stier.mjs';
import * as I from './indstillinger.mjs';

export const logMappe = () => process.env.GRAY_CONVERT_LOGS || path.join(PROGRAM, 'logs');
export const logFil = () => path.join(logMappe(), 'convert.log');
const MAKS_LOG = 1024 * 1024; // over 1 MB: den forrige log gemmes som convert.forrige.log
const VENT = 15000;

export async function koererAllerede(port, { timeout = 1500 } = {}) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/status`, { signal: AbortSignal.timeout(timeout) });
    const j = await r.json();
    return j?.navn === NAVN ? j : null;
  } catch { return null; }
}

function aabnLog() {
  fs.mkdirSync(logMappe(), { recursive: true });
  const fil = logFil();
  try { if (fs.statSync(fil).size > MAKS_LOG) fs.renameSync(fil, path.join(logMappe(), 'convert.forrige.log')); } catch { /* ingen log endnu */ }
  const start = (() => { try { return fs.statSync(fil).size; } catch { return 0; } })();
  fs.appendFileSync(fil, `\n=== ${new Date().toLocaleString('da-DK')} – start af ${NAVN} v${VERSION} ===\n`);
  return { fil, start };
}

const halen = (fil, fra) => { try { return fs.readFileSync(fil, 'utf8').slice(fra).trim().split(/\r?\n/).slice(-15).join('\n'); } catch { return ''; } };

export async function start({ port = Number(process.env.PORT || I.hent().port || 3071), server = path.join(PROGRAM, 'src', 'server.mjs'), vent = VENT } = {}) {
  const k = await koererAllerede(port);
  if (k) {
    if (k.version !== VERSION) return { ok: true, allerede: true, besked: `${NAVN} v${k.version} kører allerede, men programmappen har v${VERSION}. Stop Convert under ⚙ Programindstillinger og start igen for at bruge den nye version.` };
    return { ok: true, allerede: true, besked: `${NAVN} v${k.version} kører allerede.` };
  }
  const { fil, start: fra } = aabnLog();
  const fd = fs.openSync(fil, 'a');
  const barn = spawn(process.execPath, [server], { cwd: PROGRAM, detached: true, windowsHide: true, stdio: ['ignore', fd, fd], env: { ...process.env, PORT: String(port) } });
  fs.closeSync(fd);
  let slut = null;
  barn.on('exit', kode => { slut = kode ?? 1; });
  barn.unref();
  const t0 = Date.now();
  while (Date.now() - t0 < vent) {
    await new Promise(r => setTimeout(r, 300));
    if (slut !== null) return { ok: false, besked: `${NAVN} kunne ikke starte:\n${halen(fil, fra) || '(ingen besked)'}\n\nLog: ${fil}` };
    const j = await koererAllerede(port, { timeout: 800 });
    if (j) return { ok: true, besked: `${NAVN} v${j.version} er startet uden vindue. Stop under ⚙ Programindstillinger.`, log: fil };
  }
  return { ok: false, besked: `${NAVN} svarede ikke inden for ${Math.round(vent / 1000)} sekunder.\n${halen(fil, fra)}\n\nLog: ${fil}` };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(PROGRAM, 'src', 'start.mjs')) {
  const r = await start();
  console.log(r.besked);
  process.exit(r.ok ? 0 : 1);
}
