// GRAY Convert – faste stier ud fra programmappen. Ingen drevbogstaver.
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION = '0.8.0';
export const NAVN = 'GRAY Convert';
export const PROGRAM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Krypterede hemmeligheder ligger i programmappen (B5). Kan flyttes med GRAY_CONVERT_SECRETS.
export const secretsMappe = () => process.env.GRAY_CONVERT_SECRETS || path.join(PROGRAM, 'secrets');

// Lokale indstillinger pr. installation (udelukket fra Git)
export const indstillingsFil = () => process.env.GRAY_CONVERT_INDSTILLINGER || path.join(PROGRAM, 'config', 'indstillinger.json');

// Låsefil: programmet må kun køre ét sted ad gangen (B20)
export const laasFil = () => process.env.GRAY_CONVERT_LAAS || path.join(PROGRAM, 'convert.laas');

// Browserprofilen til Edge ligger lokalt på den pc, der kører Convert – aldrig på F: eller O: (B20)
export function browserMappe() {
  if (process.env.GRAY_CONVERT_BROWSER) return process.env.GRAY_CONVERT_BROWSER;
  const lokal = process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share');
  return path.join(lokal, 'GRAY', 'Convert', 'browser');
}
