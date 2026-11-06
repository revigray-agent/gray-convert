// GRAY Convert – læsning af Uniconta-input fra aftalens input-mappe. Kun læsning af kildefilerne.
// Udvælgelse og STOP-regler er EconAgents egne (selectInputFiles i econagent/Program/UnicontaImport/uniconta-parser.mjs):
// præcis én Totalbackup-ZIP, højst én ZIP med fysiske bilag, ukendt ZIP-indhold giver STOP.
// EconAgent danner finansposterne fra Totalbackup i work\backup-finance (afledte arbejdsfiler, originalerne røres ikke).
import fs from 'node:fs';
import path from 'node:path';
import { selectInputFiles, readUnicontaCsv, parseDanishNumber } from '../econagent/Program/UnicontaImport/uniconta-parser.mjs';
import { readZip, findZipEntry } from '../econagent/Program/src/zip-read.mjs';

const clean = v => String(v ?? '').trim();

// Uniconta-datoer er dd-mm-åå eller dd-mm-åååå (evt. med klokkeslæt). Returnerer åååå-mm-dd eller null.
export function isoDato(v) {
  const m = /^(\d{1,2})-(\d{1,2})-(\d{2}|\d{4})(?:\s|$)/.exec(clean(v));
  if (!m) return null;
  let y = Number(m[3]); if (y < 100) y += y >= 70 ? 1900 : 2000;
  const d = new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[1])));
  if (d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[1])) return null;
  return d.toISOString().slice(0, 10);
}

const oere = v => { const n = parseDanishNumber(v); if (!Number.isFinite(n)) throw new Error(`Ugyldigt beløb: ${v}`); return Math.round(n * 100); };

function inputFiler(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isFile()).map(e => {
    const st = fs.statSync(path.join(dir, e.name));
    return { navn: e.name, bytes: st.size, aendret: st.mtime.toISOString() };
  });
}

function firmaFraBackup(backupZip, workDir) {
  const entries = readZip(backupZip);
  const e = findZipEntry(entries, 'CompanyClient.csv', true);
  if (!e) return '';
  const p = path.join(workDir, 'backup-finance', 'CompanyClient.csv');
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, e.read());
  const r = readUnicontaCsv(p, { allowEmpty: true }).rows[0];
  return clean(r?.CompanyName || r?.Name || '');
}

function bilagsOversigt(zipPath) {
  if (!zipPath) return null;
  try {
    const filer = [...readZip(zipPath).values()].filter(e => !e.name.endsWith('/'));
    const typer = {};
    for (const f of filer) { const t = (path.extname(f.name).slice(1) || '(uden endelse)').toLowerCase(); typer[t] = (typer[t] || 0) + 1; }
    return { fil: path.basename(zipPath), antal: filer.length, typer };
  } catch (e) {
    return { fil: path.basename(zipPath), antal: null, bemaerkning: `Indholdet kan ikke tælles med den enkle læser (${e.message}). Bilagsmotoren bruger sin egen læser.` };
  }
}

// Læs og opsummér input for en aftale. stier: { input, work } fra kunde.aftaleStier().
export function laesInput(stier) {
  const filer = inputFiler(stier.input);
  if (!filer.length) throw new Error(`Input-mappen er tom: ${stier.input}. Læg Uniconta Totalbackup-ZIP og ZIP med fysiske bilag dér.`);
  const valg = selectInputFiles(stier.input);
  const { rows } = readUnicontaCsv(valg.csvPath);
  let debet = 0, kredit = 0, fra = null, til = null, ugyldigeDatoer = 0;
  const konti = new Set(), bilag = new Set(), aar = {};
  for (const r of rows) {
    debet += oere(r['Debet']); kredit += oere(r['Kredit']);
    konti.add(clean(r['Konto']));
    bilag.add(`${clean(r['Serie'])}|${clean(r['Bilag'])}`);
    const d = isoDato(r['Dato']);
    if (!d) { ugyldigeDatoer++; continue; }
    if (!fra || d < fra) fra = d;
    if (!til || d > til) til = d;
    const y = d.slice(0, 4); aar[y] = (aar[y] || 0) + 1;
  }
  return {
    inputMappe: stier.input,
    filer,
    totalbackup: path.basename(valg.backupZipPath),
    firmaUniconta: firmaFraBackup(valg.backupZipPath, stier.work),
    finans: {
      poster: rows.length, konti: konti.size, bilag: bilag.size,
      fra, til, pr_aar: aar, ugyldigeDatoer,
      debet: debet / 100, kredit: kredit / 100, difference: (debet - kredit) / 100,
      arbejdsfil: path.relative(stier.aftaleMappe || path.dirname(stier.input), valg.csvPath),
    },
    bilag: bilagsOversigt(valg.zipPath),
    laest: new Date().toISOString(),
  };
}
