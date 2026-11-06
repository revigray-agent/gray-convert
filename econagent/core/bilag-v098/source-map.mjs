import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { readUnicontaCsv, parseUnicontaDate } from './source-csv.mjs';

function csvCell(v) {
  const s = String(v ?? '');
  return /[;"\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function isoDate(d) { return d.toISOString().slice(0, 10); }

function sourceHash(csvPath) {
  return crypto.createHash('sha256').update(fs.readFileSync(csvPath)).digest('hex');
}

function numericOrInfinity(value) {
  const n = Number(String(value ?? '').trim());
  return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
}

/**
 * Build a deterministic sidecar mapping from Uniconta physical attachment ref -> imported voucher/date.
 * This does not modify the e-conomic import CSV or any bookkeeping data.
 */
export function buildAttachmentMap(csvPath) {
  const src = readUnicontaCsv(csvPath);
  for (const required of ['Dato', 'Bilag', 'Ref til fysisk bilag']) {
    if (!src.headers.includes(required)) throw new Error(`Kildedata mangler kolonnen '${required}'.`);
  }

  const byRef = new Map();
  for (const r of src.rows) {
    const ref = String(r['Ref til fysisk bilag'] ?? '').trim();
    if (!ref || ref === '0') continue;
    const d = parseUnicontaDate(r['Dato']);
    const voucher = String(r['Bilag'] ?? '').trim();
    if (!d || !/^\d{1,9}$/.test(voucher) || !/^\d+$/.test(ref)) {
      throw new Error(`Ugyldig fysisk reference/dato/bilagsnummer på Uniconta-linje ${r.__rowNumber}.`);
    }
    const year = String(d.getUTCFullYear());
    const date = isoDate(d);
    const targetKey = `${year}|${voucher}|${date}`;
    if (!byRef.has(ref)) byRef.set(ref, { physicalRef: ref, candidates: new Map(), sourceRows: [] });
    const group = byRef.get(ref);
    if (!group.candidates.has(targetKey)) {
      group.candidates.set(targetKey, {
        accountingYear: year,
        voucherNumber: voucher,
        date,
        sourceRows: [],
        bookkeepingNumber: numericOrInfinity(r['Bogføringsnummer']),
        hasReference: false,
        references: new Set(),
        texts: new Set()
      });
    }
    const c = group.candidates.get(targetKey);
    c.sourceRows.push(r.__rowNumber);
    c.bookkeepingNumber = Math.min(c.bookkeepingNumber, numericOrInfinity(r['Bogføringsnummer']));
    const sourceReference = String(r['Reference'] ?? '').trim();
    if (sourceReference) { c.hasReference = true; c.references.add(sourceReference); }
    const text = String(r['Tekst'] ?? '').trim();
    if (text) c.texts.add(text);
    group.sourceRows.push(r.__rowNumber);
  }

  const mappings = [];
  for (const group of [...byRef.values()].sort((a, b) => Number(a.physicalRef) - Number(b.physicalRef))) {
    let candidates = [...group.candidates.values()];
    let target = null;
    let rule = '';

    if (candidates.length === 1) {
      target = candidates[0]; rule = 'ENESTE BILAG';
    } else {
      const withReference = candidates.filter(c => c.hasReference);
      if (withReference.length === 1) {
        target = withReference[0]; rule = 'ENTYDIG UNICONTA REFERENCE';
      } else {
        const pool1 = withReference.length > 1 ? withReference : candidates;
        const minBook = Math.min(...pool1.map(c => c.bookkeepingNumber));
        const byBook = Number.isFinite(minBook) ? pool1.filter(c => c.bookkeepingNumber === minBook) : pool1;
        if (byBook.length === 1) {
          target = byBook[0]; rule = 'LAVESTE BOGFØRINGSNUMMER';
        } else {
          const minDate = [...byBook].sort((a,b) => a.date.localeCompare(b.date))[0]?.date;
          const byDate = byBook.filter(c => c.date === minDate);
          if (byDate.length === 1) { target = byDate[0]; rule = 'TIDLIGSTE DATO'; }
        }
      }
    }

    const serializeCandidate = c => ({
      accountingYear: c.accountingYear,
      voucherNumber: c.voucherNumber,
      date: c.date,
      bookkeepingNumber: Number.isFinite(c.bookkeepingNumber) ? c.bookkeepingNumber : null,
      hasReference: c.hasReference,
      references: [...c.references],
      texts: [...c.texts],
      sourceRows: c.sourceRows
    });

    mappings.push({
      physicalRef: group.physicalRef,
      status: target ? 'MAPPED' : 'TVETYDIG',
      targetRule: target ? rule : 'TVETYDIG',
      accountingYear: target?.accountingYear ?? '',
      voucherNumber: target?.voucherNumber ?? '',
      date: target?.date ?? '',
      bookkeepingNumber: target && Number.isFinite(target.bookkeepingNumber) ? target.bookkeepingNumber : null,
      sourceRows: group.sourceRows,
      candidates: candidates.map(serializeCandidate)
    });
  }

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    sourceCsv: path.basename(csvPath),
    sourceSha256: sourceHash(csvPath),
    mappingCount: mappings.length,
    mappedCount: mappings.filter(x => x.status === 'MAPPED').length,
    ambiguousCount: mappings.filter(x => x.status !== 'MAPPED').length,
    mappings
  };
}

export function writeAttachmentMap(map, jsonPath, csvPath) {
  fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
  fs.writeFileSync(jsonPath, JSON.stringify(map, null, 2), 'utf8');
  const headers = ['fysisk reference','regnskabsår','dato','bilagsnummer','bogføringsnummer','status','målregel','antal kandidater'];
  const lines = [headers.map(csvCell).join(';')];
  for (const m of map.mappings) {
    lines.push([
      m.physicalRef, m.accountingYear, m.date, m.voucherNumber,
      m.bookkeepingNumber ?? '', m.status, m.targetRule, m.candidates.length
    ].map(csvCell).join(';'));
  }
  fs.writeFileSync(csvPath, Buffer.concat([Buffer.from([0xEF,0xBB,0xBF]), Buffer.from(lines.join('\r\n') + '\r\n', 'utf8')]));
}

export function ensureAttachmentMap(csvPath, mapDir) {
  const jsonPath = path.join(mapDir, 'uniconta-attachment-map.json');
  const csvPathOut = path.join(mapDir, 'uniconta-attachment-map.csv');
  const currentHash = sourceHash(csvPath);
  if (fs.existsSync(jsonPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      if (existing?.schemaVersion === 1 && existing?.sourceSha256 === currentHash && Array.isArray(existing?.mappings)) {
        return { map: existing, jsonPath, csvPath: csvPathOut, reused: true };
      }
    } catch {}
  }
  const map = buildAttachmentMap(csvPath);
  writeAttachmentMap(map, jsonPath, csvPathOut);
  return { map, jsonPath, csvPath: csvPathOut, reused: false };
}
