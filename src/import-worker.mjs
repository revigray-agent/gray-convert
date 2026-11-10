// GRAY Convert – import til kassekladde, arbejdsproces (v0.6.0).
// Startes af src/import.mjs for hver kørsel. Samme forløb som EconAgents uniconta-import.mjs (main), med EconAgents egne moduler:
//   konvertering -> fjern tidligere importerede bilagsgrupper -> importfil -> dashboard-kontrol -> stamdata-/konto-/årskontrol
//   -> (kun fase 'importer') importPreparedJournal: tom kladde, pending i ImportHistorik, UI-import med profilen Agent,
//      API-verifikation af alle linjer, og først derefter registrering i ImportHistorik.
// Convert bruger de hooks, EconAgents importforløb selv har:
//   confirmOverride  – bekræftelsen (aftalenummeret) er givet på siden i stedet for i CMD-vinduet
//   browserLauncher  – Converts egen Edge-profil (samme som "Hent token"), så agenten normalt allerede er logget ind
//   exportWorkbook   – dashboardets Excel-fil laves ikke her (kun kontrollerne bruges); Excel-filen laves i trin 4
// MappingKilde og ImportHistorik er kopier i sandkassen. ImportHistorik lægges tilbage i kundens aftalemappe
// lige efter "påbegyndt" og igen efter verificeret import (kontrolleret mod den version, der blev kopieret).
// Hemmeligheder (tokens og agentlogin) modtages på stdin og skrives aldrig til disk.
//
// Kald: node import-worker.mjs <job.json>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const job = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const resultatFil = path.join(job.sandkasse, 'resultat.json');
const digest = f => fs.existsSync(f) ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') : null;
const log = t => console.log(`[${new Date().toISOString().slice(11, 19)}] ${String(t)}`);
const skriv = o => fs.writeFileSync(resultatFil, JSON.stringify(o, null, 2), 'utf8');
const laesStdin = () => new Promise((ok, fejl) => { const d = []; process.stdin.on('data', x => d.push(x)); process.stdin.on('end', () => ok(Buffer.concat(d).toString('utf8'))); process.stdin.on('error', fejl); });

const { aktiverVagt } = await import('./excel-vagt.mjs');
aktiverVagt({ log });

let faseNaaet = 'forberedelse';
try {
  const hemmelig = JSON.parse(await laesStdin() || '{}');
  const api = { appSecretToken: hemmelig.app, agreementGrantToken: hemmelig.grant };
  const { agreementPaths } = await import('../econagent/Program/src/paths.mjs');
  const { ensureAgreementData } = await import('../econagent/Program/src/agent-data.mjs');
  const { prepareReskontroConversion, writeReskontroOutputs } = await import('../econagent/Program/src/conversion-engine.mjs');
  const { removePreviouslyImportedVoucherGroups, beginImportAttempt, recordImportedRows, fingerprintRow } = await import('../econagent/Program/src/import-history.mjs');
  const { loadPaymentMappings, loadAccountMappings } = await import('../econagent/Program/src/mapping-store.mjs');
  const { writeConversionDashboard } = await import('../econagent/Program/src/conversion-dashboard.mjs');
  const { validateGrossVatTargets, vatModeFromEnv } = await import('../econagent/Program/UnicontaImport/gross-vat.mjs');
  const { getCollection, getSelfReadonly } = await import('../econagent/Program/core/economic-readonly.mjs');
  const { checkJournalBeforeImport } = await import('../econagent/Program/src/supplement-guard.mjs');
  const { validateImportCsv } = await import('../econagent/Program/src/import-master.mjs');
  const { publishFile } = await import('../econagent/Program/src/durable-store.mjs');

  const root = job.sandkasse, aftale = process.env.ECONAGENT_AGREEMENT, baseUrl = job.baseUrl;
  const p = agreementPaths(root, aftale);
  if (path.resolve(p.installRoot) !== path.resolve(root)) throw new Error('STOP: Sandkassen blev ikke brugt som installationsrod.');
  ensureAgreementData(root, aftale);
  const mappingFoer = digest(p.mappingFile);
  const vatMode = vatModeFromEnv();
  const workDir = path.join(p.workDir, 'import');
  const diagnosticsDir = path.join(p.diagnosticsDir, 'import');
  fs.mkdirSync(workDir, { recursive: true }); fs.mkdirSync(diagnosticsDir, { recursive: true });
  log(`GRAY Convert – import til kassekladde. Aftale ${aftale}. Moms: ${vatMode === 'gross' ? 'BRUTTO' : 'NETTO'}. Fase: ${job.fase}.`);

  // 1) Konvertering og fjernelse af tidligere importerede bilagsgrupper (EconAgent)
  const conversion = prepareReskontroConversion({ root, csvPath: job.csvPath, backupZip: job.backupZip, workDir, sourceMasterdata: (await import('./kildedata.mjs')).stamdataTilMotor({ root, csvPath: job.csvPath, backupZip: job.backupZip, workDir }) });
  if (digest(p.mappingFile) !== mappingFoer) throw new Error('STOP: MappingKilde mangler udfyldning (motoren ville ændre den). Tryk "Udfyld manglende fra Uniconta" i trin 3, og forbered importen igen.');
  const historyCheck = removePreviouslyImportedVoucherGroups(root, aftale, conversion);
  if (historyCheck.skippedRows) log(`ImportHistorik: ${historyCheck.skippedRows} linjer i ${historyCheck.skippedGroups} bilagsgrupper er importeret før og springes over.`);
  const s = conversion.summary;
  const typer = {}; for (const r of conversion.rows) typer[r.type] = (typer[r.type] || 0) + 1;
  const oere = n => Math.round(Number(n) * 100);
  const debet = conversion.rows.reduce((a, r) => a + Math.max(0, oere(r.amount)), 0), kredit = conversion.rows.reduce((a, r) => a + Math.max(0, -oere(r.amount)), 0);
  const plan = crypto.createHash('sha256').update(JSON.stringify({ aftale, vatMode, rows: conversion.rows.map(fingerprintRow) })).digest('hex');
  const resume = { linjer: conversion.rows.length, typer, debet: debet / 100, kredit: kredit / 100, tidligereImporteret: historyCheck.skippedRows || 0, periode: s.period, moms: vatMode, kilde: conversion.sourceCompany?.name || '' };
  if (!conversion.rows.length) { skriv({ ok: true, fase: job.fase, intetNyt: true, resume, plan, blokeringer: [] }); log('Alle valgte poster er allerede importeret. Ingen nye kladdelinjer.'); process.exit(); }

  // 2) Importfil (EconAgent) og kontrol mod importprofilen
  const out = writeReskontroOutputs({ conversion, workDir, agreement: aftale, root });
  validateImportCsv(out.importCsv, { vatMode });
  if (fs.statSync(out.importCsv).size > 5 * 1024 * 1024) throw new Error('STOP: Importfilen overstiger 5 MB.');

  // 3) e-conomic (kun læsning) og EconAgents kontroller før import
  const self = await getSelfReadonly({ baseUrl, ...api });
  if (String(self.agreementNumber) !== String(aftale)) throw new Error(`SIKKERHEDSSTOP: /self=${self.agreementNumber}, forventet ${aftale}.`);
  const hent = sti => getCollection({ baseUrl, path: sti, ...api });
  const [ecoAccounts, ecoYears, journals, customers, suppliers, customerGroups, supplierGroups, economicPaymentTerms, economicVatAccounts] = await Promise.all(['/accounts', '/accounting-years', '/journals', '/customers', '/suppliers', '/customer-groups', '/supplier-groups', '/payment-terms', '/vat-accounts'].map(hent));
  const sm = conversion.sourceMasterdata;
  // v0.9.8: forskudte regnskabsår – dashboardet får de kalenderår, der er dækket af e-conomics regnskabsår (se regnskabsaar.mjs)
  const RA = await import('./regnskabsaar.mjs');
  const aarDaekket = RA.daekkedeKalenderaar(conversion.rows, ecoYears);
  const dashboard = writeConversionDashboard({ root, agreement: aftale, csvPath: job.csvPath, conversion, ecoAccounts, ecoYears: aarDaekket, journals, customers, suppliers, customerGroups, supplierGroups, economicPaymentTerms, economicVatAccounts, sourceAccountMasterRows: sm.accounts, sourcePaymentTerms: sm.paymentTerms, targetJournalName: job.kladdenavn, savedPaymentMappings: loadPaymentMappings(root, aftale), savedAccountMappings: loadAccountMappings(root, aftale), sourceCompany: conversion.sourceCompany, exportWorkbook: (_j, tmp) => fs.writeFileSync(tmp, Buffer.alloc(2048, 32)) });
  const blokeringer = dashboard.blockers.filter(b => !/^regnskabsår mangler:/i.test(b)); // v0.9.8: erstattes af datobaseret tekst nedenfor
  if (vatMode === 'gross') { const v = validateGrossVatTargets({ vatPlan: s.vatPlan, economicVatAccounts, ecoAccounts, rows: conversion.rows }); blokeringer.push(...v.blockers); }
  const ecoAcc = new Set(ecoAccounts.map(a => String(a.accountNumber)));
  const manglerKonti = (s.financeAccounts || []).filter(a => !ecoAcc.has(String(a)));
  if (manglerKonti.length) blokeringer.push(`${manglerKonti.length} finanskonti mangler i e-conomic: ${manglerKonti.slice(0, 30).join(', ')}`);
  const aarTekst = RA.aarTekst(conversion.rows, ecoYears);
  if (aarTekst) blokeringer.push(aarTekst);
  const groupAccountMap = (rows, f) => new Map(rows.map(r => [String(r[f] ?? ''), String(r.account?.accountNumber ?? '')]));
  const cG = groupAccountMap(customerGroups, 'customerGroupNumber'), sG = groupAccountMap(supplierGroups, 'supplierGroupNumber');
  const kunder = new Map(customers.map(x => [String(x.customerNumber), x])), lev = new Map(suppliers.map(x => [String(x.supplierNumber), x]));
  const partFejl = [];
  for (const r of conversion.customerRows) { const e = kunder.get(String(r.CustomerNumber)); if (!e) partFejl.push(`Kunde mangler: ${r.SourceNumber} -> ${r.CustomerNumber} ${r.Name}`); else { const g = String(e.customerGroup?.customerGroupNumber ?? ''); if (cG.get(g) !== String(r.SummaryAccount)) partFejl.push(`Kunde ${r.CustomerNumber}: gruppe ${g} posterer på ${cG.get(g) || '?'}, Uniconta kræver ${r.SummaryAccount}`); } }
  for (const r of conversion.supplierRows) { const e = lev.get(String(r.SupplierNumber)); if (!e) partFejl.push(`Leverandør mangler: ${r.SourceNumber} -> ${r.SupplierNumber} ${r.Name}`); else { const g = String(e.supplierGroup?.supplierGroupNumber ?? ''); if (sG.get(g) !== String(r.SummaryAccount)) partFejl.push(`Leverandør ${r.SupplierNumber}: gruppe ${g} posterer på ${sG.get(g) || '?'}, Uniconta kræver ${r.SummaryAccount}`); } }
  if (partFejl.length) blokeringer.push(...partFejl.slice(0, 30));
  const kladder = journals.filter(j => String(j.name || '') === String(job.kladdenavn));
  if (kladder.length !== 1) blokeringer.push(`Kassekladden '${job.kladdenavn}' skal findes præcis én gang (fundet ${kladder.length}).`);
  let kladdeFoer = [];
  if (kladder.length === 1) {
    kladdeFoer = await hent(`/journals/${kladder[0].journalNumber}/entries`);
    try { checkJournalBeforeImport({ root, agreement: aftale, rows: conversion.rows, before: kladdeFoer }); }
    catch (e) { blokeringer.push(e.message); }
  }
  const unikke = [...new Set(blokeringer)];
  resume.kladde = kladder.length === 1 ? { navn: kladder[0].name, nummer: kladder[0].journalNumber, linjer: kladdeFoer.length } : null;
  resume.importfil = out.importCsv;
  log(`Plan: ${resume.linjer} kladdelinjer (${Object.entries(typer).map(([t, n]) => `${t} ${n}`).join(', ')}). Debet ${resume.debet.toFixed(2)} / kredit ${resume.kredit.toFixed(2)}.`);
  for (const b of unikke) log(`BLOKERING: ${b}`);

  if (job.fase === 'forbered') { skriv({ ok: true, fase: 'forbered', klar: unikke.length === 0, blokeringer: unikke, resume, plan }); process.exit(); }

  // 4) Import (kun med bekræftelse og uændret plan)
  if (unikke.length) throw new Error(`STOP FØR IMPORT: ${unikke.join(' | ')}`);
  if (plan !== job.forventetPlan) throw new Error('STOP: Importplanen er ændret siden "Forbered import" (input, MappingKilde eller ImportHistorik). Forbered importen igen.');
  if (String(job.bekraeftelse) !== String(aftale)) throw new Error('STOP: Importen er ikke bekræftet med aftalenummeret.');

  let kundeDigest = job.kundeHistorikDigest;
  const publicerHistorik = hvad => {
    if (digest(job.kundeHistorik) !== kundeDigest) throw new Error('STOP: Kundens ImportHistorik er ændret af en anden kørsel. Intet er overskrevet.');
    const tmp = `${job.kundeHistorik}.${crypto.randomUUID()}.tmp`;
    fs.copyFileSync(p.historyFile, tmp);
    try { publishFile(tmp, job.kundeHistorik, kundeDigest); } finally { if (fs.existsSync(tmp)) fs.rmSync(tmp, { force: true }); }
    if (digest(job.kundeHistorik) !== digest(p.historyFile)) throw new Error('STOP: ImportHistorik kunne ikke verificeres efter gem.');
    kundeDigest = digest(job.kundeHistorik);
    log(`ImportHistorik gemt i aftalemappen (${hvad}).`);
  };
  const { importPreparedJournal } = await import('../econagent/Program/src/journal-import-flow.mjs');
  const { launchAgentBrowser } = await import('./economic-browser.mjs');
  const settings = { ...job.cfg, expectedAgreement: String(aftale), importProfileName: 'Agent' };
  const meta = { journalNumber: kladder[0].journalNumber, journalName: kladder[0].name, inputFile: path.basename(job.backupZip), vatMode, masterDigest: s.masterDigest, program: 'GRAY Convert', korsel: job.korsel };
  faseNaaet = 'import';
  const checked = await importPreparedJournal({
    root, agreement: aftale, journal: kladder[0], rows: conversion.rows, csvPath: out.importCsv, vatMode, masterDigest: s.masterDigest,
    settings, secrets: hemmelig.agent, api, baseUrl, diagnosticsDir, log,
    confirmOverride: async () => String(job.bekraeftelse),
    browserLauncher: () => launchAgentBrowser(job.browserMappe),
    onBegin: (context = {}) => { beginImportAttempt(root, aftale, conversion, { ...meta, verifiedBeforeRows: context.beforeExpected || [] }); publicerHistorik('importforsøg påbegyndt'); faseNaaet = 'påbegyndt'; },
    onVerified: () => { recordImportedRows(root, aftale, conversion.rows, { verified: true, journalNumber: kladder[0].journalNumber, journalName: kladder[0].name }); publicerHistorik('import verificeret'); },
  });
  log(`RESULTAT: ${conversion.rows.length} kladdelinjer importeret og verificeret via API. Kladden er IKKE bogført.`);
  skriv({ ok: true, fase: 'importer', importeret: true, resume, plan, verifikation: { ok: checked.ok, forventet: checked.expected ?? null, fundet: checked.actual ?? null } });
} catch (e) {
  const { forklarFejl } = await import('./fejltekst.mjs'); const fx = await forklarFejl(e.message, { backupZip: job.backupZip, workDir: job.sandkasse });
  log(`STOP: ${e.message}`);
  skriv({ ok: false, fase: job.fase, faseNaaet, fejl: fx.fejl, goer: fx.goer, excel: fx.excel, fejlFuld: e.message, uafklaret: faseNaaet === 'påbegyndt' });
  process.exitCode = 1;
}
process.exit();
