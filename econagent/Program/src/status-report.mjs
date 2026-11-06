// EconAgent - STATUS.txt samt nyeste brugerfiler direkte i output\ pr. aftale.
// Kun visning og kopier. Fejl her må aldrig stoppe en kørsel: alle funktioner er fejltolerante.
import fs from 'node:fs';
import path from 'node:path';
import { agreementPaths } from './paths.mjs';
import { writeJsonDurably } from './durable-store.mjs';

export const STATUS_KINDS = ['KONTROL','IMPORT','EFTERKONTROL','BILAG','TILBAGEKALD','OPRYDNING'];
const clean = v => String(v ?? '').trim();

export function statusPaths(root, agreement) {
  const p = agreementPaths(root, agreement);
  return { ...p, statusJson: path.join(p.workDir, 'status.json'), statusTxt: path.join(p.agreementDir, 'STATUS.txt'), latestDir: p.outputDir };
}
function readStatus(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { version: 1, entries: {} }; } }
function stamp(iso) {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return '';
  const z = n => String(n).padStart(2, '0');
  return `${z(d.getDate())}-${z(d.getMonth() + 1)}-${d.getFullYear()} ${z(d.getHours())}:${z(d.getMinutes())}`;
}

// Bygger teksten. history: { groups, pending } eller null.
export function renderStatus(agreement, entries, history) {
  const lines = [`EconAgent - status for aftale ${agreement}`, `Opdateret: ${stamp(new Date().toISOString())}`, ''];
  for (const kind of STATUS_KINDS) {
    const e = entries[kind]; if (!e) continue;
    lines.push(`${kind.padEnd(13)}${stamp(e.at).padEnd(18)}${clean(e.result).padEnd(8)}${clean(e.text)}`);
    if (e.detail) lines.push(`${''.padEnd(13)}Detaljer: ${e.detail}`);
  }
  if (history) lines.push(`${'HISTORIK'.padEnd(13)}${''.padEnd(18)}${''.padEnd(8)}${history.groups} bilagsgrupper registreret, ${history.pending ? 'UAFKLARET IMPORTFORSØG - kør [5] -> [1] Efterkontrol' : 'intet uafklaret forsøg'}`);
  lines.push('', 'Nyeste arbejdsfiler ligger direkte i output. Teknik og historik ligger i work.');
  return lines.join('\r\n') + '\r\n';
}

function historySummary(root, agreement) {
  try {
    const raw = JSON.parse(fs.readFileSync(agreementPaths(root, agreement).historyFile, 'utf8').replace(/^\uFEFF/, ''));
    return { groups: Object.keys(raw.groups || {}).length, pending: Boolean(raw.pending) };
  } catch { return null; }
}

export function writeStatusText(root, agreement) {
  const p = statusPaths(root, agreement), s = readStatus(p.statusJson);
  const tmp = `${p.statusTxt}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, '\uFEFF' + renderStatus(agreement, s.entries || {}, historySummary(root, agreement)), 'utf8');
  fs.renameSync(tmp, p.statusTxt);
}

export function recordStatus(root, agreement, kind, { result, text, detail = '' }) {
  try {
    if (!STATUS_KINDS.includes(kind)) throw new Error(`Ukendt statustype ${kind}`);
    const p = statusPaths(root, agreement); fs.mkdirSync(p.workDir, { recursive: true });
    const s = readStatus(p.statusJson); s.entries ||= {};
    s.entries[kind] = { at: new Date().toISOString(), result: clean(result), text: clean(text).replace(/\s+/g, ' '), detail: clean(detail) };
    writeJsonDurably(p.statusJson, s);
    writeStatusText(root, agreement);
    return true;
  } catch (e) { console.log(`(STATUS.txt kunne ikke opdateres: ${e.message})`); return false; }
}

// Efter oprydning: detaljestier, der er flyttet til arkivet, peger på den nye placering.
export function rewriteStatusPaths(root, agreement, moves) {
  try {
    const p = statusPaths(root, agreement), s = readStatus(p.statusJson);
    for (const e of Object.values(s.entries || {})) {
      for (const m of moves) if (e.detail && (e.detail === m.from || e.detail.startsWith(m.from + path.sep))) e.detail = m.to + e.detail.slice(m.from.length);
    }
    writeJsonDurably(p.statusJson, s); writeStatusText(root, agreement);
  } catch (e) { console.log(`(STATUS.txt kunne ikke opdateres: ${e.message})`); }
}

// files: [{ from, name }] ; remove: navne der skal fjernes, fordi de ikke længere er aktuelle.
// subdir: hvis angivet, erstattes hele undermappen (fx Stamdata).
export function publishLatest(root, agreement, files = [], { remove = [], subdir = '' } = {}) {
  try {
    const p = statusPaths(root, agreement), dir = subdir ? path.join(p.latestDir, subdir) : p.latestDir;
    fs.mkdirSync(dir, { recursive: true });
    if (subdir) for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { force: true, recursive: true });
    for (const name of remove) fs.rmSync(path.join(dir, name), { force: true });
    const copied = [];
    for (const f of files) {
      if (!f?.from || !fs.existsSync(f.from)) continue;
      const dest = path.join(dir, f.name), tmp = `${dest}.${process.pid}.tmp`;
      fs.copyFileSync(f.from, tmp); fs.renameSync(tmp, dest); copied.push(dest);
    }
    return copied;
  } catch (e) { console.log(`(OUTPUT kunne ikke opdateres: ${e.message})`); return []; }
}
