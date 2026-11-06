// GRAY Convert – låsefil i programmappen: programmet må kun køre ét sted ad gangen (B20). Model fra GRAY Rapport (src/laas.js).
// Låsen opfriskes hvert minut. En lås uden opfriskning i 3 minutter regnes som efterladt (nedbrud, sluk).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const FRIST = 3 * 60 * 1000;
const OPFRISK = 60 * 1000;
const lever = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

// Returnerer null, hvis låsen må tages, ellers beskrivelse af den, der har den
export function optaget(fil, { maskine = os.hostname(), pid = process.pid, nu = Date.now(), erILive = lever } = {}) {
  let l;
  try { l = JSON.parse(fs.readFileSync(fil, 'utf8')); } catch { return null; }
  if (!(nu - l.tid < FRIST)) return null;
  if (l.maskine !== maskine) return l;
  return l.pid !== pid && erILive(l.pid) ? l : null;
}

const skriv = (fil, maskine, pid, nu = Date.now()) => fs.writeFileSync(fil, JSON.stringify({ maskine, pid, tid: nu }));

// Tager låsen og holder den opdateret. Kaster en fejl, hvis programmet kører et andet sted.
export function tag(fil) {
  fs.mkdirSync(path.dirname(fil), { recursive: true });
  const o = optaget(fil);
  if (o) throw new Error(`SPÆRRET: GRAY Convert kører allerede på maskinen ${o.maskine}. Stop den først. Efter et nedbrud frigives spærringen af sig selv efter 3 minutter.`);
  skriv(fil, os.hostname(), process.pid);
  setInterval(() => { try { skriv(fil, os.hostname(), process.pid); } catch (e) { console.error('Låsefil:', e.message); } }, OPFRISK).unref();
  process.on('exit', () => { try { fs.rmSync(fil, { force: true }); } catch { /* frigives efter fristen */ } });
  return fil;
}
