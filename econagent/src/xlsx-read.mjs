import path from 'node:path';
import { readZip } from './zip-read.mjs';

function xmlText(s = '') {
  return s.replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
function attrs(s) { const o = {}; for (const m of s.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) o[m[1]] = xmlText(m[2]); return o; }
function textNodes(s) { return [...s.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(m => xmlText(m[1])).join(''); }
function colIndex(ref) { let n = 0; for (const c of (/^[A-Z]+/i.exec(ref)?.[0] || '').toUpperCase()) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; }
export function readXlsx(file) {
  const entries = readZip(file);
  const xml = name => {
    const e = entries.get(name); if (!e) throw new Error(`XLSX mangler ${name}: ${path.basename(file)}`);
    const s = e.read().toString('utf8'); if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw new Error('XLSX indeholder XML entities.'); return s;
  };
  const shared = entries.has('xl/sharedStrings.xml') ? [...xml('xl/sharedStrings.xml').matchAll(/<(?:\w+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?si>/g)].map(m => textNodes(m[1])) : [];
  const rels = new Map([...xml('xl/_rels/workbook.xml.rels').matchAll(/<(?:\w+:)?Relationship\b([^>]*?)\/?\s*>/g)].map(m => { const a = attrs(m[1]); return [a.Id, a]; }));
  const sheets = new Map();
  for (const m of xml('xl/workbook.xml').matchAll(/<(?:\w+:)?sheet\b([^>]*?)\/?\s*>/g)) {
    const a = attrs(m[1]), rel = rels.get(a['r:id']);
    if (!rel || rel.TargetMode === 'External') throw new Error('XLSX har ugyldig sheet-reference.');
    const target = rel.Target.startsWith('/') ? rel.Target.slice(1) : path.posix.normalize(path.posix.join('xl', rel.Target));
    const grid = [];
    for (const row of xml(target).matchAll(/<(?:\w+:)?row\b([^>]*?)>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
      const values = [], r = Number(attrs(row[1]).r);
      for (const cell of row[2].matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const c = attrs(cell[1]), content = cell[2] || '', v = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(content)?.[1] || '';
        const index = colIndex(c.r); if (index < 0) throw new Error('XLSX-celle mangler adresse.');
        if (c.t === 's' && v && shared[Number(v)] === undefined) throw new Error('XLSX shared string-reference er ugyldig.');
        values[index] = c.t === 's' ? shared[Number(v)] ?? '' : c.t === 'inlineStr' ? textNodes(content) : xmlText(v);
      }
      if (!Number.isInteger(r) || r < 1) throw new Error('XLSX-række mangler nummer.');
      grid[r - 1] = values;
    }
    const headers = grid[0] || [], used = headers.filter(Boolean);
    if (new Set(used).size !== used.length) throw new Error(`Dublerede kolonnenavne i ${a.name}.`);
    const rows = grid.slice(1).filter(r => r?.some(v => String(v ?? '').trim())).map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? '']).filter(([h]) => h)));
    sheets.set(a.name, { headers, rows, grid });
  }
  return sheets;
}
export function readXlsxRows(file, sheet, required = []) {
  const s = readXlsx(file).get(sheet); if (!s) throw new Error(`Fanen ${sheet} mangler i ${path.basename(file)}.`);
  for (const h of required) if (!s.headers.includes(h)) throw new Error(`Kolonnen ${h} mangler på ${sheet}.`);
  return s.rows;
}
