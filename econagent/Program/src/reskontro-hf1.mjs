// EconAgent HF1. Pure source/mapping logic: no network and no filesystem writes.
// Source references and test limits are documented in LAES-MIG.txt.
const clean = v => String(v ?? '').trim();
const PARTY = 'Debitor/Kreditor';
const AMOUNT = 'Bel\u00f8b';
const OPENING = 'Bogf\u00f8ringsnummer';

// Only for the structurally verified legacy engine, which always converts both sides.
// A conflicting request is rejected before reading/mutating any customer files.
export function legacyFullScope(value = process.env.ECONAGENT_CONVERSION_SCOPE) {
  const requested = clean(value).toLowerCase() || 'full';
  if (requested !== 'full') throw new Error('HF1-R2: Denne motor understotter fuld reskontro. Et andet omfang (' + requested + ') kan ikke vaelges stiltiende. Ingen konvertering er startet.');
  return 'full';
}

export function scopeSides(value = process.env.ECONAGENT_CONVERSION_SCOPE) {
  const s = clean(value).toLowerCase() || 'full';
  const scopes = {full: ['Debitor', 'Kreditor'], finance: [], debtor: ['Debitor'], creditor: ['Kreditor']};
  if (!Object.hasOwn(scopes, s)) throw new Error('HF1: Ukendt konverteringsomfang: ' + s);
  return new Set(scopes[s]);
}
function iso(value) {
  const s = clean(value);
  const m = /^(\d{1,2})[.-](\d{1,2})[.-](\d{4}|\d{2})$/.exec(s);
  if (!m) return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
  let y = Number(m[3]); if (y < 100) y += y >= 70 ? 1900 : 2000;
  const d = new Date(Date.UTC(y, Number(m[2])-1, Number(m[1])));
  return d.getUTCFullYear() === y && d.getUTCMonth() === Number(m[2])-1 && d.getUTCDate() === Number(m[1]) ? d.toISOString().slice(0,10) : '';
}
function number(value) {
  let s = clean(value).replace(/\s/g, '');
  if (!s) return NaN; // Missing amount is not an inferred zero.
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s); return Number.isFinite(n) ? n : NaN;
}
function cents(value) {
  const n = number(value);
  if (!Number.isFinite(n) || Math.abs(n * 100 - Math.round(n * 100)) > 0.00001) return null;
  const c = Math.round(n * 100);
  return Number.isSafeInteger(c) ? c : null;
}
function uniqueMap(rows, field, label) {
  const m = new Map();
  for (const r of rows || []) {
    const key = clean(r[field]);
    if (!key) throw new Error('HF1: Tom noegle i ' + label + '.');
    if (m.has(key)) throw new Error('HF1: Dubleret noegle ' + key + ' i ' + label + '.');
    m.set(key, r);
  }
  return m;
}
function sourceTables(data, side) {
  return side === 'Kreditor'
    ? {parties: data.creditors || [], groups: data.creditorGroups || [], tx: data.creditorTransactions || [], type: 'Kreditorer'}
    : {parties: data.debtors || [], groups: data.debtorGroups || [], tx: data.debtorTransactions || [], type: 'Debitorer'};
}
function txKey(side, party, date, voucher, amount) {return JSON.stringify([side, party, date, voucher, amount]);}

// Repair ONLY a missing/wrong control-account classification, supported by:
// explicit source party + that party's group control account + unique same-day,
// same-voucher, same-amount transaction in the SAME source backup.
// No date tolerance, fuzzy text match, guessed party, new posting or changed amount.
export function repairSourceClassification(sourceRows, data, scope) {
  const sides = scopeSides(scope);
  const tables = new Map(), index = new Map();
  for (const side of sides) {
    const t = sourceTables(data, side);
    t.partiesByNo = uniqueMap(t.parties, 'Account', side + '-stamdata');
    t.groupsByNo = uniqueMap(t.groups, 'Group', side + '-grupper');
    tables.set(side, t);
    for (const tx of t.tx) {
      const date = iso(tx.Date), amount = cents(tx.Amount), party = clean(tx.Account), voucher = clean(tx.Voucher);
      if (!date || amount === null || !party || !voucher) continue;
      const key = txKey(side, party, date, voucher, amount);
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(tx);
    }
  }
  const proposals = [], claims = new Map(), audit = [];
  const rows = sourceRows.map(r => ({...r}));
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (clean(r[OPENING]) === '0') continue; // Preserve existing opening exclusion.
    const party = clean(r[PARTY]), account = clean(r.Konto), date = iso(r.Dato), amount = cents(r[AMOUNT]), voucher = clean(r.Bilag);
    if (!party || !date || amount === null || !voucher) continue;
    const existing = clean(r.Kontotype);
    const candidates = [];
    for (const [side, t] of tables) {
      const src = t.partiesByNo.get(party), group = src && t.groupsByNo.get(clean(src.Group));
      if (!group || !account || clean(group.SummeryAccount) !== account) continue;
      // An explicit opposite side is contradictory; never reinterpret it.
      const declared = ['Kreditor', 'Kreditorer'].includes(existing) ? 'Kreditor' : ['Debitor', 'Debitorer'].includes(existing) ? 'Debitor' : '';
      if (declared && declared !== side) continue;
      const key = txKey(side, party, date, voucher, amount);
      const txs = index.get(key) || [];
      if (txs.length !== 1) continue; // Includes identical duplicated source transactions.
      const invoice = clean(r.Faktura), targetInvoice = clean(txs[0].Invoice);
      if (invoice && invoice !== '0' && targetInvoice && targetInvoice !== '0' && invoice !== targetInvoice) continue;
      const proposed = {i, key, side, type: t.type, tx: txs[0]};
      candidates.push(proposed);
    }
    if (candidates.length !== 1) continue; // Cross-side ambiguity is never guessed.
    const p = candidates[0];
    if (!claims.has(p.key)) claims.set(p.key, []);
    claims.get(p.key).push(p);
    if (existing !== p.type) proposals.push(p);
  }
  for (const p of proposals) {
    if (claims.get(p.key).length !== 1) continue; // Never claim one source tx twice.
    const r = rows[p.i], before = clean(r.Kontotype);
    // FX/rounding adjustments are handled by the existing converter, not this patch.
    if (['Kursdifference', '\u00d8redifference'].includes(clean(r.Oprindelse))) continue;
    r.Kontotype = p.type;
    audit.push({sourceRow: r.__rowNumber ?? p.i+2, side: p.side, party: clean(r[PARTY]), date: iso(r.Dato), voucher: clean(r.Bilag), account: clean(r.Konto), amount: r[AMOUNT], from: before, to: p.type, match: 'SAMME KILDE: GRUPPESAMLEKONTO + PART + DATO + BILAG + BELOEB (ENTYDIG)'});
  }
  return {rows, audit};
}

function targetNumber(value) {
  const s = clean(value);
  return /^\d{1,9}$/.test(s) && BigInt(s) > 0n ? BigInt(s).toString() : '';
}
function mappedMasterRow(src, group, mapping, accountMappings, side) {
  const sourceSummary = clean(group?.SummeryAccount);
  const summary = clean(accountMappings?.accounts?.get(sourceSummary)?.EconomicKonto);
  return {
    SourceNumber: clean(src.Account), [side === 'Kreditor' ? 'SupplierNumber' : 'CustomerNumber']: targetNumber(mapping?.EconomicNr),
    NumberMappingSource: clean(mapping?.MappingKilde), Group: clean(src.Group), SummaryAccount: summary,
    Name: clean(src.Name), Address: clean(src.Address1), Address2: clean(src.Address2), Address3: clean(src.Address3),
    VatZone: clean(src.VatZone), CountryCode: clean(src.Country), ContactPerson: clean(src.ContactPerson), Zip: clean(src.ZipCode),
    City: clean(src.City), Country: clean(src.CountryName || src.Country), CVR: clean(src.CompanyRegNo || src.VatNumber),
    Currency: clean(src.Currency) || 'DKK', PaymentTerm: clean(src.Payment), PaymentMethod: clean(src.PaymentMethod),
    PaymentId: clean(src.PaymentId), Email: clean(src.InvoiceEmail || src.ContactEmail), Phone: clean(src.Phone),
    MobilePhone: clean(src.MobilPhone), EAN: clean(src.EAN), BankAccount: clean(src.BankAccount), SWIFT: clean(src.SWIFT)
  };
}
// This creates a separate dashboard/master-data view AFTER history filtering.
// It does not reinsert any imported journal row or modify ImportHistorik.
export function completeMasterdataView(conversion, {customerMappings = [], supplierMappings = [], accountMappings, scope} = {}) {
  const data = conversion.sourceMasterdata;
  if (!data) throw new Error('HF1: Kildestamdata mangler; en fuld stamdatakontrol kan ikke gennemfoeres.');
  const sides = scopeSides(scope ?? conversion.summary?.conversionScope);
  const blockers = [], view = {...conversion, summary: {...conversion.summary}};
  for (const side of ['Debitor', 'Kreditor']) {
    const field = side === 'Kreditor' ? 'supplierRows' : 'customerRows';
    const numberField = side === 'Kreditor' ? 'SupplierNumber' : 'CustomerNumber';
    if (!sides.has(side)) {view[field] = []; continue;}
    const t = sourceTables(data, side), parties = uniqueMap(t.parties, 'Account', side + '-stamdata');
    const groups = uniqueMap(t.groups, 'Group', side + '-grupper');
    const mappings = uniqueMap((side === 'Kreditor' ? supplierMappings : customerMappings).filter(r => clean(r.UnicontaNr)), 'UnicontaNr', side + '-mapping');
    const selected = uniqueMap(conversion[field] || [], 'SourceNumber', side + '-konvertering');
    const targetOwners = new Map();
    view[field] = [];
    for (const [source, src] of parties) {
      const group = groups.get(clean(src.Group)), mapping = mappings.get(source);
      const row = mappedMasterRow(src, group, mapping, accountMappings, side);
      if (!row[numberField]) blockers.push(side + ' ' + source + ': permanent nummermapping mangler eller er ugyldig');
      if (!group) blockers.push(side + ' ' + source + ': kildegruppe ' + clean(src.Group) + ' mangler');
      if (!/^[1-9]\d{0,8}$/.test(row.SummaryAccount)) blockers.push(side + ' ' + source + ': mapping af samlekonto mangler');
      const old = selected.get(source);
      if (old && (clean(old[numberField]) !== row[numberField] || clean(old.SummaryAccount) !== row.SummaryAccount)) blockers.push(side + ' ' + source + ': stamdata og posteringer har forskellig mapping');
      const target = row[numberField];
      if (target && targetOwners.has(target)) blockers.push(side + ': flere kilder er mappet til ' + target);
      if (target) targetOwners.set(target, source);
      view[field].push(row);
    }
    for (const [source, row] of selected) if (!parties.has(source)) {
      blockers.push(side + ' ' + source + ': anvendt i posteringer men mangler i kildestamdata');
      view[field].push({...row});
    }
  }
  view.summary.debtorCount = view.customerRows.length;
  view.summary.creditorCount = view.supplierRows.length;
  const unmatched = Number(conversion.summary?.unmatchedReskontroRows ?? conversion.hf1UnmatchedReskontro?.length ?? 0);
  if (!Number.isInteger(unmatched) || unmatched < 0) throw new Error('HF1: Ugyldigt antal reskontroposter uden finansmatch.');
  if (unmatched && sides.size) blockers.push(unmatched + ' reskontroposter i valgt omfang uden finansmatch. Se reskontro-uden-finansmatch.json; de maa ikke forsvinde fra konverteringen.');
  return {conversion: view, blockers: [...new Set(blockers)]};
}
