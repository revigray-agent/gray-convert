// GRAY Convert – lokale indstillinger (config/indstillinger.json, udelukket fra Git). Ingen hemmeligheder her.
import fs from 'node:fs';
import path from 'node:path';
import { indstillingsFil } from './stier.mjs';

const STANDARD = { port: 3071, econagentMappe: '', klientdataRod: '' };

export function hent() {
  try { return { ...STANDARD, ...JSON.parse(fs.readFileSync(indstillingsFil(), 'utf8')) }; } catch { return { ...STANDARD }; }
}

export function gem(aendringer) {
  const ny = { ...hent() };
  for (const k of ['econagentMappe', 'klientdataRod']) if (typeof aendringer[k] === 'string') ny[k] = aendringer[k].trim();
  fs.mkdirSync(path.dirname(indstillingsFil()), { recursive: true });
  const tmp = indstillingsFil() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(ny, null, 2));
  fs.renameSync(tmp, indstillingsFil());
  return ny;
}
