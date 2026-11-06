import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

export function fileDigest(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
export function acquireLock(file) {
  const dir = `${file}.lock`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try { fs.mkdirSync(dir); }
  catch (e) {
    if (e.code !== 'EEXIST') throw e;
    let owner;
    try { owner = JSON.parse(fs.readFileSync(path.join(dir, 'owner.json'), 'utf8')); } catch {}
    let dead = false;
    if (owner?.host === os.hostname() && Number.isInteger(owner.pid)) {
      try { process.kill(owner.pid, 0); } catch (err) { dead = err.code === 'ESRCH'; }
    }
    if (!dead) throw new Error(`En anden kørsel låser ${path.basename(file)}. Luk den før du fortsætter.`);
    fs.renameSync(dir, `${dir}.stale-${crypto.randomUUID()}`);
    fs.mkdirSync(dir);
  }
  fs.writeFileSync(path.join(dir, 'owner.json'), JSON.stringify({ host: os.hostname(), pid: process.pid, at: new Date().toISOString() }));
  return () => fs.rmSync(dir, { recursive: true, force: true });
}
export function publishFile(tmp, file, expectedDigest = null) {
  if (expectedDigest && fileDigest(file) !== expectedDigest) throw new Error(`${path.basename(file)} blev ændret under gem. Intet overskrives.`);
  const bytes = fs.readFileSync(tmp);
  const backup = `${file}.previous`;
  if (fs.existsSync(file)) fs.copyFileSync(file, backup);
  // Never truncate the permanent destination. A locked Excel/SMB file is a stop.
  try { fs.renameSync(tmp, file); }
  catch (e) { throw new Error(`${path.basename(file)} kunne ikke erstattes sikkert. Luk filen i Excel og prøv igen. Den tidligere fil er bevaret. (${e.code})`); }
  if (!fs.readFileSync(file).equals(bytes)) throw new Error(`Verifikation af ${path.basename(file)} fejlede. Sikkerhedskopi: ${backup}`);
}
export function writeJsonDurably(file, value) {
  const tmp = `${file}.${crypto.randomUUID()}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const bytes = Buffer.from(JSON.stringify(value, null, 2) + '\n', 'utf8');
  const fd = fs.openSync(tmp, 'wx');
  try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try { JSON.parse(fs.readFileSync(tmp, 'utf8')); publishFile(tmp, file); }
  finally { if (fs.existsSync(tmp)) fs.rmSync(tmp); }
}
export function readJsonStrict(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
  catch { throw new Error(`Ugyldig eller utilgængelig ${path.basename(file)}. Filen bevares og bliver ikke nulstillet.`); }
}
