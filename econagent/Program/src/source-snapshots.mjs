import crypto from 'node:crypto';
import { parseDanishNumber, parseUnicontaDate } from '../UnicontaImport/uniconta-parser.mjs';
const clean = v => String(v ?? '').trim();
const hash = v => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function sourceCompany(rows) {
  if (rows.length !== 1) throw new Error('CompanyClient.csv skal identificere præcis én Uniconta-virksomhed.');
  const r = rows[0], id = clean(r.PrimaryKeyId || r.CompanyId);
  if (!id) throw new Error('Uniconta-virksomhedens stabile id mangler i backupen.');
  return { system: 'Uniconta', id, name: clean(r.CompanyName || r.Name), registrationNumber: clean(r.Id || r.VatNumber) };
}
export function sourceGroupId(r) {
  const posting = clean(r['Bogføringsnummer']);
  if (!posting || !clean(r.Bilag)) throw new Error(`Stabil kildereference mangler på linje ${r.__rowNumber}.`);
  return JSON.stringify([posting, clean(r.Serie), clean(r.Bilag)]);
}
function sourceContent(r) {
  const d = parseUnicontaDate(r.Dato);
  const amount = parseDanishNumber(r['Beløb']), foreign = parseDanishNumber(r['Beløb valuta']);
  if (!d || !Number.isFinite(amount) || !Number.isFinite(foreign)) throw new Error(`Ugyldig kildedata på linje ${r.__rowNumber}.`);
  // Rows can move when older years are added. Neither file row numbers nor target
  // numbering identify source records. Preserve multiplicity, including duplicates.
  return [d.toISOString().slice(0,10), clean(r.Dokumentdato), clean(r.Bilag), clean(r.Linjenr), clean(r.Konto), clean(r.Kontotype), amount.toFixed(2),
    clean(r.Tekst), clean(r.Faktura), clean(r['Debitor/Kreditor']), clean(r.Oprindelse), clean(r.Valuta), foreign.toFixed(2), clean(r.Moms),
    clean(r['Momsbeløb']), clean(r['Ref til fysisk bilag']), clean(r.Annulleret), clean(r.Ugyldig), clean(r.Rettelse), clean(r.Projekt), clean(r.Art)];
}
export function buildSourceSnapshots(rows) {
  const groups = {};
  for (const r of rows) {
    if (clean(r['Bogføringsnummer']) === '0') continue;
    const id = sourceGroupId(r), content = sourceContent(r), date = content[0];
    const g = groups[id] ||= { id, rowHashes: [], dates: [], sourceRows: 0, voucher: clean(r.Bilag), posting: clean(r['Bogføringsnummer']) };
    g.rowHashes.push(hash(content)); g.dates.push(date); g.sourceRows++;
  }
  for (const g of Object.values(groups)) {
    g.rowHashes.sort(); g.dates = [...new Set(g.dates)].sort();
    g.fingerprint = hash(g.rowHashes);
  }
  const dates = Object.values(groups).flatMap(g => g.dates).sort();
  return { groups, coverage: { from: dates[0] || '', to: dates.at(-1) || '' } };
}
