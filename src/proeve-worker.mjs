// GRAY Convert – prøvekonvertering, arbejdsproces (v0.4a).
// Startes af src/proeve.mjs som en separat Node-proces for hver kørsel. Kører EconAgents konverteringsmotor
// uændret (econagent/Program/src/conversion-engine.mjs) mod en sandkasse, hvor MappingKilde og ImportHistorik er KOPIER.
// Motoren skriver kun i sandkassen. Der kaldes intet i e-conomic, og kundens egne filer røres ikke.
//
// Sandkassen efterligner EconAgents mappemodel (installationsrod = sandkassen):
//   <sandkasse>/EconStamdata/…                      kopi af programmets standarder
//   <sandkasse>/UnicontaImport/Update-MappingWorkbook.ps1   bruges kun, hvis motoren vil udfylde MappingKilde
//   <sandkasse>/AgentData/<aftale>/MappingKilde-<aftale>.xlsx og ImportHistorik-<aftale>.json (kopier)
// Valg (aftale, periode, omfang, moms) gives som miljøvariabler, præcis som EconAgents menu gjorde.
//
// Kald: node proeve-worker.mjs <job.json>   job: { sandkasse, csvPath, backupZip, tilstand: 'konverter' | 'mapping' }
//  - konverter: prøvekonvertering (v0.4a)
//  - mapping:   kun EconAgents udfyldning af MappingKilde fra Uniconta-stamdata (v0.4.1), samme trin som motoren
//               selv kører først (reskontro-converter: loadUnicontaMasterdata -> resolveDefaultGroups -> seedAgreementMappingSource).
// Excel-trinnet kører under vagten i excel-vagt.mjs (længere tidsgrænse, hængende Excel lukkes).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const job = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const resultatFil = path.join(job.sandkasse, 'resultat.json');
const digest = f => fs.existsSync(f) ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') : null;
const oere = n => Math.round(Number(n) * 100);
const { aktiverVagt } = await import('./excel-vagt.mjs');
aktiverVagt({ tidsgraense: job.excelMinutter ? job.excelMinutter * 60000 : undefined, log: t => console.log(t) });

if (job.tilstand === 'moms') {
  try {
    const { agreementPaths } = await import('../econagent/Program/src/paths.mjs');
    const { applyMappingOperations, loadAccountMappings } = await import('../econagent/Program/src/mapping-store.mjs');
    const root = job.sandkasse, aftale = process.env.ECONAGENT_AGREEMENT;
    const p = agreementPaths(root, aftale);
    if (path.resolve(p.installRoot) !== path.resolve(root)) throw new Error('STOP: Sandkassen blev ikke brugt som installationsrod.');
    const foer = digest(p.mappingFile);
    const idag = new Date().toISOString().slice(0, 10);
    const rows = Object.entries(job.valg).map(([k, v]) => ({ 'Kildeværdi': k, 'EconomicVærdi': v, MappingKilde: 'MANUEL VALG (GRAY Convert)', Status: 'OK', 'Sidst ændret': idag }));
    applyMappingOperations(root, aftale, [{ sheet: 'Moms', keyColumn: 'Kildeværdi', rows, mode: 'manual' }]);
    const m = loadAccountMappings(root, aftale);
    for (const [k, v] of Object.entries(job.valg)) if (String(m.vats.get(k)?.['EconomicVærdi'] ?? '').trim() !== v) throw new Error(`Momskode ${k} blev ikke gemt som ${v}.`);
    fs.writeFileSync(resultatFil, JSON.stringify({ ok: true, tilstand: 'moms', aftale, valg: job.valg, aendret: foer !== digest(p.mappingFile) }, null, 2), 'utf8');
  } catch (e) {
    const { samlFejl } = await import('./fejltekst.mjs');
    fs.writeFileSync(resultatFil, JSON.stringify({ ok: false, tilstand: 'moms', fejl: samlFejl(e.message), fejlFuld: e.message }, null, 2), 'utf8');
    process.exitCode = 1;
  }
  process.exit();
}

if (job.tilstand === 'mapping') {
  try {
    const { agreementPaths } = await import('../econagent/Program/src/paths.mjs');
    const { loadUnicontaMasterdata } = await import('../econagent/Program/src/uniconta-masterdata.mjs');
    const { resolveDefaultGroups } = await import('../econagent/Program/src/reskontro-hf2.mjs');
    const { seedAgreementMappingSource, loadAccountMappings } = await import('../econagent/Program/src/mapping-store.mjs');
    const { readUnicontaCsv } = await import('../econagent/Program/UnicontaImport/uniconta-parser.mjs');
    const root = job.sandkasse, aftale = process.env.ECONAGENT_AGREEMENT;
    const p = agreementPaths(root, aftale);
    if (path.resolve(p.installRoot) !== path.resolve(root)) throw new Error('STOP: Sandkassen blev ikke brugt som installationsrod.');
    const foer = digest(p.mappingFile);
    const workDir = path.join(p.workDir, 'mapping');
    const data = resolveDefaultGroups(loadUnicontaMasterdata({ root, backupZip: job.backupZip, workDir, csvPath: job.csvPath }));
    data.financeRows = readUnicontaCsv(job.csvPath).rows;
    const r = seedAgreementMappingSource(root, aftale, { sourceMasterdata: data });
    const m = loadAccountMappings(root, aftale); // dubletkontrol og læsning som motoren
    fs.writeFileSync(resultatFil, JSON.stringify({ ok: true, tilstand: 'mapping', aftale, antal: r.counts, aendredeFaner: r.changedSheets, aendret: foer !== digest(p.mappingFile), fil: path.relative(root, p.mappingFile), konti: m.accounts.size }, null, 2), 'utf8');
  } catch (e) {
    const { samlFejl } = await import('./fejltekst.mjs');
    console.log(`STOP (fuld tekst): ${e.message}`);
    fs.writeFileSync(resultatFil, JSON.stringify({ ok: false, tilstand: 'mapping', fejl: samlFejl(e.message), fejlFuld: e.message, stak: String(e.stack || '').split('\n').slice(0, 6) }, null, 2), 'utf8');
    process.exitCode = 1;
  }
  process.exit();
}

try {
  const { prepareReskontroConversion, writeReskontroOutputs } = await import('../econagent/Program/src/conversion-engine.mjs');
  const { inspectImportHistory } = await import('../econagent/Program/src/import-history.mjs');
  const { agreementPaths } = await import('../econagent/Program/src/paths.mjs');
  const { readUnicontaCsv, parseDanishNumber, parseUnicontaDate } = await import('../econagent/Program/UnicontaImport/uniconta-parser.mjs');
  const { economicVatOre } = await import('../econagent/Program/UnicontaImport/gross-vat.mjs');

  const root = job.sandkasse, aftale = process.env.ECONAGENT_AGREEMENT;
  const p = agreementPaths(root, aftale);
  if (path.resolve(p.installRoot) !== path.resolve(root)) throw new Error('STOP: Sandkassen blev ikke brugt som installationsrod.');
  const foer = { mapping: digest(p.mappingFile), historik: digest(p.historyFile) };

  const workDir = path.join(p.workDir, 'konvertering');
  const c = prepareReskontroConversion({ root, csvPath: job.csvPath, backupZip: job.backupZip, workDir });
  const h = inspectImportHistory(root, aftale, c);
  const out = writeReskontroOutputs({ root, conversion: c, workDir, agreement: aftale });

  // Afstemning kilde -> resultat pr. e-conomic-konto:
  //  kilde:    bogført DKK-beløb i de valgte Uniconta-linjer, lagt på den mappede e-conomic-konto (MappingKilde/Konti)
  //  resultat: finanslinjer på deres konto, debitor/kreditorlinjer på den mappede samlekonto (kildens sourceAccount),
  //            og ved BRUTTO deles linjer med momskode som e-conomic gør det (samme regel som EconAgents egen momstest).
  const from = String(process.env.ECONAGENT_DATE_FROM || '').trim(), to = String(process.env.ECONAGENT_DATE_TO || '').trim();
  const konto = k => String(c.accountMappings?.accounts?.get(String(k ?? '').trim())?.EconomicKonto ?? '').trim() || `uden mapping (${String(k ?? '').trim()})`;
  const kilde = new Map(); let kildeLinjer = 0;
  for (const r of readUnicontaCsv(job.csvPath).rows) {
    if (String(r['Bogføringsnummer'] ?? '').trim() === '0') continue;
    const iso = parseUnicontaDate(r.Dato).toISOString().slice(0, 10);
    if ((from && iso < from) || (to && iso > to)) continue;
    const k = konto(r.Konto);
    kilde.set(k, (kilde.get(k) || 0) + oere(parseDanishNumber(r['Beløb']))); kildeLinjer++;
  }
  const resultat = new Map(), laeg = (k, o) => resultat.set(String(k), (resultat.get(String(k)) || 0) + o);
  const planPrKode = new Map((c.summary.vatPlan || []).map(p => [p.economicCode, p]));
  for (const r of c.rows) {
    const o = oere(r.amount), k = r.type === 'Finansbilag' ? r.account : konto(r.sourceAccount);
    if (!r.vatCode) { laeg(k, o); continue; }
    const p = planPrKode.get(r.vatCode);
    if (!p) throw new Error(`STOP: Momskode ${r.vatCode} findes ikke i momsplanen.`);
    const v = economicVatOre(o, p.rate, p.reverse);
    if (p.reverse) { laeg(k, o); laeg(p.targetAccount, v); laeg(p.targetOffsetAccount, -v); }
    else { laeg(k, o - v); laeg(p.targetAccount, v); }
  }
  const konti = [...new Set([...kilde.keys(), ...resultat.keys()])].sort((a, b) => a.localeCompare(b, 'da', { numeric: true }));
  const afvigelser = konti.map(k => ({ konto: k, kilde: (kilde.get(k) || 0) / 100, resultat: (resultat.get(k) || 0) / 100, forskel: ((resultat.get(k) || 0) - (kilde.get(k) || 0)) / 100 })).filter(x => x.forskel !== 0);
  const debet = c.rows.reduce((a, r) => a + Math.max(0, oere(r.amount)), 0), kredit = c.rows.reduce((a, r) => a + Math.max(0, -oere(r.amount)), 0);

  const typer = {};
  for (const r of c.rows) typer[r.type] = (typer[r.type] || 0) + 1;
  const s = c.summary;
  const efter = { mapping: digest(p.mappingFile), historik: digest(p.historyFile) };
  fs.writeFileSync(resultatFil, JSON.stringify({
    ok: true,
    aftale,
    valg: { fra: from || null, til: to || null, omfang: process.env.ECONAGENT_IMPORT_SCOPE, moms: s.vatMode },
    kilde: { linjerIAlt: s.sourceRows, valgte: s.selectedSourceRows, aabningsposter: s.skippedOpeningRows, udenforPerioden: s.skippedPeriodRows, firma: c.sourceCompany },
    resultat: {
      linjer: c.rows.length, typer, debet: debet / 100, kredit: kredit / 100, balance: (debet - kredit) / 100,
      aar: s.years, finanskonti: (s.financeAccounts || []).length, debitorer: c.customerRows.length, kreditorer: c.supplierRows.length,
      reskontroUdenMatch: s.unmatchedReskontroRows || 0, blokeringer: s.optionBlockers || [],
      suppleringer: (s.supplements || []).filter(a => !a.alreadyImported).length,
      momsplan: s.vatPlan || null, master: { fil: path.basename(s.masterFile || ''), digest: s.masterDigest },
    },
    afstemning: { kildeLinjer, konti: konti.length, afvigelser: afvigelser.slice(0, 50), antalAfvigelser: afvigelser.length, ok: afvigelser.length === 0 && debet === kredit },
    historik: {
      fandtes: Boolean(job.historikKopieret),
      tidligereImporteretLinjer: h.skippedRows, tidligereImporteretGrupper: h.skippedGroups,
      andenMomstilstandGrupper: h.otherModeGroups, nyeLinjer: h.keep.length,
      forskelle: h.problems.length, forskelEksempler: h.problems.slice(0, 20), blokeringer: h.blockers,
    },
    sandkasse: {
      mappingAendret: foer.mapping !== efter.mapping, historikAendret: foer.historik !== efter.historik,
      importfil: path.relative(root, out.importCsv), kunderPreview: path.relative(root, out.customersCsv), leverandoererPreview: path.relative(root, out.suppliersCsv),
    },
  }, null, 2), 'utf8');
} catch (e) {
  const { samlFejl } = await import('./fejltekst.mjs');
  console.log(`STOP (fuld tekst): ${e.message}`);
  fs.writeFileSync(resultatFil, JSON.stringify({ ok: false, fejl: samlFejl(e.message), fejlFuld: e.message, stak: String(e.stack || '').split('\n').slice(0, 6) }, null, 2), 'utf8');
  process.exitCode = 1;
}
