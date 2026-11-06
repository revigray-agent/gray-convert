// ECONAGENT-HF2-20261015
import fs from 'node:fs';
import path from 'node:path';
import { readZip } from '../src/zip-read.mjs';
import {writeFinanceCsvFromBackup} from './backup-finance.mjs';

function decodeWindows1252(buffer) {
  if (buffer[0] === 0xEF && buffer[1] === 0xBB && buffer[2] === 0xBF) return buffer.subarray(3).toString('utf8');
  if (buffer[0] === 0xFF && buffer[1] === 0xFE) return buffer.subarray(2).toString('utf16le');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); } catch {}
  return new TextDecoder('windows-1252').decode(buffer);
}

function parseDelimited(text, delimiter = ';') {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
      continue;
    }
    if (c === '"') { inQuotes = true; continue; }
    if (c === delimiter) { row.push(field); field = ''; continue; }
    if (c === '\r') continue;
    if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; continue; }
    field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(v => v !== ''));
}

function uniqueHeaders(headers) {
  const counts = new Map();
  return headers.map(h => {
    const base = (h || '').trim();
    const n = (counts.get(base) || 0) + 1;
    counts.set(base, n);
    return n === 1 ? base : `${base}#${n}`;
  });
}

export function readUnicontaCsv(csvPath, { allowEmpty = false } = {}) {
  const text = decodeWindows1252(fs.readFileSync(csvPath)).replace(/^\uFEFF/, '');
  const grid = parseDelimited(text, ';');
  if (!grid.length || (!allowEmpty && grid.length < 2)) throw new Error('Uniconta CSV er tom eller mangler datalinjer.');
  const headers = uniqueHeaders(grid[0]);
  const rows = grid.slice(1).map((values, idx) => {
    const obj = { __rowNumber: idx + 2 };
    headers.forEach((h, i) => { obj[h] = values[i] ?? ''; });
    return obj;
  });
  return { headers, rows };
}

export function parseDanishNumber(value) {
  let s = String(value ?? '').trim();
  if (!s) return 0;
  s = s.replace(/\s/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

export function parseUnicontaDate(value) {
  const s = String(value ?? '').trim();
  const m = /^(\d{1,2})-(\d{1,2})-(\d{2}|\d{4})$/.exec(s);
  if (!m) return null;
  let y = Number(m[3]);
  if (y < 100) y += y >= 70 ? 1900 : 2000;
  const d = new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[1])));
  if (d.getUTCFullYear() !== y || d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[1])) return null;
  return d;
}

export function listZipEntries(zipPath, scriptPath) {
  return [...readZip(zipPath).values()].map(e => ({ name: e.name.split('/').pop(), fullName: e.name }));
}

export function selectInputFiles(inputDir, listZipScript = null) {
  if (!fs.existsSync(inputDir)) fs.mkdirSync(inputDir, { recursive: true });
  const files = fs.readdirSync(inputDir, { withFileTypes: true }).filter(x => x.isFile()).map(x => path.join(inputDir, x.name));
  const csv = files.filter(f => /\.csv$/i.test(f));
  const zips = files.filter(f => /\.zip$/i.test(f));
  if (csv.length) console.log('HF2: Ekstern CSV bruges ikke. Originale filer bevares; finans laeses fra Total backup.');
  if (zips.length < 1) throw new Error('Input-mappen skal indeholde mindst 1 ZIP-fil.');

  // Table presence identifies data, including backups without debtor/creditor tables.
  // Missing required master data remains the responsibility of the existing checks.
  const dataTables = new Set([
    'companyclient.csv', 'glaccountclient.csv', 'gltransclient.csv',
    'debtorclient.csv', 'creditorclient.csv', 'debtorgroupclient.csv',
    'creditorgroupclient.csv', 'debtortransclient.csv', 'creditortransclient.csv',
    'paymenttermclient.csv', 'glvatclient.csv', 'companyfinanceyearclient.csv'
  ]);
  const backups = [], physical = [], unknown = [];
  for (const z of zips) {
    let entries;
    try { entries = listZipEntries(z, listZipScript); }
    catch (e) { throw new Error(`ZIP-filen '${path.basename(z)}' kunne ikke undersøges: ${e.message}`); }
    if (!Array.isArray(entries)) entries = entries ? [entries] : [];
    const names = entries.map(e => String(e.fullName || e.name || '').replaceAll('\\', '/'))
      .filter(n => n && !n.endsWith('/'))
      .map(n => n.split('/').pop().toLowerCase());
    if (names.some(n => dataTables.has(n))) backups.push(z);
    else if (names.some(n => /\.(pdf|png|jpe?g|tiff?|bmp|gif|webp|heic|docx?|xlsx?|odt|ods|rtf|eml|msg)$/i.test(n))) physical.push(z);
    else unknown.push(z);
  }
  if (backups.length > 1) throw new Error(`Der blev fundet mere end én Uniconta total-backup ZIP i input-mappen: ${backups.map(z => path.basename(z)).join(' | ')}.`);
  if (physical.length > 1) throw new Error(`Der blev fundet mere end én ZIP med fysiske bilag i input-mappen: ${physical.map(z => path.basename(z)).join(' | ')}.`);
  if (unknown.length) throw new Error(`Ukendt ZIP-indhold i input-mappen: ${unknown.map(z => path.basename(z)).join(' | ')}. Filen kan ikke sikkert identificeres som Uniconta-data eller fysiske bilag.`);
  if(backups.length!==1)throw new Error('HF2: Der skal findes praecis en Uniconta Total backup ZIP.');
  const derived=writeFinanceCsvFromBackup(backups[0],path.join(inputDir,'..','work','backup-finance'));
  return { csvPath: derived, zipPath: physical[0] || null, backupZipPath: backups[0], zipPaths: zips };
}
