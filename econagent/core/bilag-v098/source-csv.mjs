import fs from 'node:fs';
import path from 'node:path';

function decodeWindows1252(buffer) {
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

export function readUnicontaCsv(csvPath) {
  const text = decodeWindows1252(fs.readFileSync(csvPath)).replace(/^\uFEFF/, '');
  const grid = parseDelimited(text, ';');
  if (grid.length < 2) throw new Error('Uniconta CSV er tom eller mangler datalinjer.');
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

