// GRAY Convert – lokale indstillinger (config/indstillinger.json, udelukket fra Git). Ingen hemmeligheder her.
import fs from 'node:fs';
import path from 'node:path';
import { indstillingsFil } from './stier.mjs';

const STANDARD = { port: 3071, econagentMappe: '', klientdataRod: '', gfinansServer: '' };

export function hent() {
  try { return { ...STANDARD, ...JSON.parse(fs.readFileSync(indstillingsFil(), 'utf8')) }; } catch { return { ...STANDARD }; }
}

export function gem(aendringer) {
  const ny = { ...hent() };
  for (const k of ['econagentMappe', 'klientdataRod']) if (typeof aendringer[k] === 'string') ny[k] = aendringer[k].trim();
  if (typeof aendringer.gfinansServer === 'string') ny.gfinansServer = tjekServer(aendringer.gfinansServer);
  fs.mkdirSync(path.dirname(indstillingsFil()), { recursive: true });
  const tmp = indstillingsFil() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(ny, null, 2));
  fs.renameSync(tmp, indstillingsFil());
  return ny;
}

// v0.9.0: GFinans-serverens adresse (GRAY Rapport), fx http://192.168.30.8:3070. Kun http/https + vært + evt. port.
export function tjekServer(v) {
  const s = String(v ?? '').trim().replace(/\/+$/, '');
  if (!s) return '';
  if (!/^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$/.test(s)) throw new Error('GFinans-serveren skal angives som http://vært:port, fx http://192.168.30.8:3070.');
  return s;
}
