// GRAY Convert – bilag til kassekladden, arbejdsproces (v0.7.0).
// Kører EconAgents bilagsmotor uændret (econagent/Program/core/bilag-v098/runner.mjs, main) i en sandkasse.
// Motoren finder de fysiske bilag i bilags-ZIP'en, matcher dem til bilagene i kladden 'EconAgent' og lægger dem på via
// e-conomics Documents API (Plan A). Kun ved "LicenseIsReadOnly" bruges motorens Plan B i brugerfladen.
// Convert bruger motorens egne hooks:
//   runtime.credentials – tokens fra Convert (modtaget på stdin, skrives aldrig til disk)
//   runtime.confirm     – fase 'forbered': ingen bekræftelse (intet sendes, kun kontrolrapport)
//                         fase 'upload':   bekræftelse med aftalenummeret, kun hvis listen over klare bilag er uændret
// Bilagshistorikken (motorens checkpoint) er en kopi; Convert lægger den tilbage hos kunden efter kørslen.
//
// Kald: node bilag-worker.mjs <job.json>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const job = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const resultatFil = path.join(job.sandkasse, 'resultat.json');
const skriv = o => fs.writeFileSync(resultatFil, JSON.stringify(o, null, 2), 'utf8');
const laesStdin = () => new Promise((ok, fejl) => { const d = []; process.stdin.on('data', x => d.push(x)); process.stdin.on('end', () => ok(Buffer.concat(d).toString('utf8'))); process.stdin.on('error', fejl); });
const planAf = (aftale, rows) => crypto.createHash('sha256').update(JSON.stringify({ aftale, klar: rows.map(r => r.stateKey).sort() })).digest('hex');

const { aktiverVagt } = await import('./excel-vagt.mjs');
aktiverVagt({ log: t => console.log(t) });
// v0.10.1: omdøbning med genforsøg ved låste filer (EPERM/EBUSY) – se omdoeb-vagt.mjs
const { aktiverOmdoebVagt } = await import('./omdoeb-vagt.mjs');
aktiverOmdoebVagt({ log: t => console.log(t) });

let plan = null, klar = 0, afvist = false;
try {
  const hemmelig = JSON.parse(await laesStdin() || '{}');
  const { main } = await import('../econagent/Program/core/bilag-v098/runner.mjs');
  const aftale = process.env.ECONAGENT_AGREEMENT;
  const runtime = {
    credentials: async () => ({ secrets: hemmelig.agent || {}, api: { appSecretToken: hemmelig.app, agreementGrantToken: hemmelig.grant } }),
    confirm: async (agr, ready) => {
      plan = planAf(agr, ready); klar = ready.length;
      if (job.fase !== 'upload') { console.log(`FORBEREDT: ${ready.length} bilag er klar. Intet er sendt.`); return ''; }
      if (plan !== job.forventetPlan) { afvist = true; console.log('STOP: Listen over klare bilag er ændret siden "Forbered bilag". Intet er sendt.'); return ''; }
      return String(job.bekraeftelse);
    },
  };
  // Kun i Converts egne test: falske svar fra Documents API (ingen netværk)
  if (process.env.GRAY_CONVERT_TEST_DOKUMENTER) {
    const t = JSON.parse(fs.readFileSync(process.env.GRAY_CONVERT_TEST_DOKUMENTER, 'utf8'));
    let nr = 1000; const oprettet = [];
    runtime.getAllAttachedDocuments = async () => [...t.eksisterende, ...oprettet];
    runtime.attachDocument = async a => { const d = { number: ++nr, accountingYear: a.accountingYear, voucherNumber: a.voucherNumber }; oprettet.push(d); return d; };
    runtime.getAttachedDocument = async ({ number }) => oprettet.find(d => d.number === number);
    runtime.skipWait = true;
  }
  const r = await main({ root: job.sandkasse, runtime });
  const rapport = r.report || [];
  const tael = {}; for (const x of rapport) tael[x.status] = (tael[x.status] || 0) + 1;
  skriv({
    ok: !afvist, fase: job.fase, plan, klar, afvist,
    fejl: afvist ? 'Listen over klare bilag er ændret siden "Forbered bilag". Forbered igen.' : undefined,
    kode: r.code, status: tael, rapportMappe: r.dir,
    linjer: rapport.slice(0, 400).map(x => ({ aar: x.accountingYear, dato: x.date || '', bilag: x.voucherNumber, ref: x.physicalRef, fil: x.fileName, status: x.status, dokument: x.documentNumber || '', bemaerkning: x.error || '' })),
    antalLinjer: rapport.length,
  });
} catch (e) {
  const { forklarFejl } = await import('./fejltekst.mjs'); const fx = await forklarFejl(e.message, { backupZip: job.backupZip, workDir: job.sandkasse });
  console.log(`STOP: ${e.message}`);
  skriv({ ok: false, fase: job.fase, plan, klar, fejl: fx.fejl, goer: fx.goer, excel: fx.excel, fejlFuld: e.message });
  process.exitCode = 1;
}
process.exit();
