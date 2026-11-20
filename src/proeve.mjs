// GRAY Convert – prøvekonvertering (v0.4a). Konverterer aftalens Uniconta-input med EconAgents motor uden at skrive noget.
//  - Der kaldes intet i e-conomic.
//  - Kundens MappingKilde og ImportHistorik bliver kun LÆST: motoren arbejder på kopier i en sandkasse
//    (<aftale>\work\proevekonvertering\<kørsel>). Det kontrolleres efter kørslen, at originalerne er uændrede.
//  - Motoren kører i en separat proces (src/proeve-worker.mjs), fordi den læser sine valg fra miljøvariabler
//    og har egne cache-værdier. Én kørsel ad gangen pr. aftale.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { selectInputFiles } from '../econagent/Program/UnicontaImport/uniconta-parser.mjs';
import { SCOPES } from '../econagent/Program/src/conversion-options.mjs';
import { historikFil } from './efterkontrol.mjs';
import { publishFile } from '../econagent/Program/src/durable-store.mjs';
import { mappingFil, laesMappinger, IMPORT } from './kontrol.mjs';
import { fortolkDato } from './dato.mjs';
import { tilWindows1252 } from './diagnose.mjs';

const HER = path.dirname(fileURLToPath(import.meta.url));
const ECONAGENT = path.resolve(HER, '..', 'econagent');
const WORKER = path.join(HER, 'proeve-worker.mjs');
const MAKS_TID = 15 * 60 * 1000;
const igang = new Map(); // aftale -> hvad der kører
// v0.8.2: bruges af /api/stop – Convert må ikke stoppes midt i en kørsel
export const igangNu = () => [...igang].map(([aftale, hvad]) => ({ aftale, hvad }));
function startKoersel(aftale, hvad) {
  if (igang.has(aftale)) throw new Error(`Der kører allerede ${igang.get(aftale)} for aftalen. Vent, til den er færdig.`);
  igang.set(aftale, hvad);
}

export const OMFANG = Object.fromEntries(Object.entries(SCOPES).map(([k, v]) => [k, v.label]));
const digest = f => fs.existsSync(f) ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') : null;

export function tjekValg({ fra = '', til = '', omfang = 'full', moms = 'net' } = {}) {
  const f = fortolkDato(fra), t = fortolkDato(til);
  if (f === null) throw new Error(`Fra-datoen '${String(fra).trim()}' kan ikke forstås. Skriv fx 010525, 1/5-25 eller 01-05-2025.`);
  if (t === null) throw new Error(`Til-datoen '${String(til).trim()}' kan ikke forstås. Skriv fx 300426, 30/4-26 eller 30-04-2026.`);
  fra = f; til = t; omfang = String(omfang || 'full'); moms = String(moms || 'net');
  if (fra && til && fra > til) throw new Error('Fra-dato ligger efter til-dato.');
  if (!Object.hasOwn(SCOPES, omfang)) throw new Error(`Ukendt omfang: ${omfang}`);
  if (!['net', 'gross'].includes(moms)) throw new Error('Moms skal være netto eller brutto.');
  return { fra, til, omfang, moms };
}

function koer(job, env, logFil, { worker = WORKER, stdin = null, maksTid = MAKS_TID } = {}) {
  return new Promise((ok, fejl) => {
    const ud = fs.openSync(logFil, 'a');
    const p = spawn(process.execPath, [worker, job], { env, stdio: [stdin === null ? 'ignore' : 'pipe', ud, ud], windowsHide: true });
    if (stdin !== null) { p.stdin.on('error', () => {}); p.stdin.end(stdin); }
    const t = setTimeout(() => { p.kill(); fejl(new Error('Kørslen tog for lang tid og er stoppet.')); }, maksTid);
    p.on('error', e => { clearTimeout(t); fs.closeSync(ud); fejl(e); });
    p.on('exit', code => { clearTimeout(t); fs.closeSync(ud); ok(code); });
  });
}

// Sandkasse i EconAgents mappemodel med kopier af kundens MappingKilde og ImportHistorik (kun læsning af originalerne)
export function lavSandkasse(aftale, stier, art) {
  // Kørselsnavn ud fra tidspunktet; to kørsler i samme sekund får hver sin mappe
  const basis = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  let korsel = basis;
  for (let i = 2; fs.existsSync(path.join(stier.work, art, korsel)) || fs.existsSync(path.join(stier.work, 'arkiv', `${art}-${korsel}`)); i++) korsel = `${basis}-${i}`;
  const sandkasse = path.join(stier.work, art, korsel);
  const agentData = path.join(sandkasse, 'AgentData', aftale);
  fs.mkdirSync(agentData, { recursive: true });
  fs.cpSync(path.join(ECONAGENT, 'EconStamdata'), path.join(sandkasse, 'EconStamdata'), { recursive: true });
  fs.mkdirSync(path.join(sandkasse, 'UnicontaImport'), { recursive: true });
  for (const ps of ['Update-MappingWorkbook.ps1', 'Export-PreviewWorkbook.ps1', 'Read-AccountImportTemplate.ps1'])
    fs.copyFileSync(path.join(ECONAGENT, 'Program', 'UnicontaImport', ps), path.join(sandkasse, 'UnicontaImport', ps));
  const originaler = { mapping: mappingFil(stier, aftale), historik: historikFil(stier, aftale) };
  const foer = { mapping: digest(originaler.mapping), historik: digest(originaler.historik) };
  if (foer.mapping) fs.copyFileSync(originaler.mapping, path.join(agentData, `MappingKilde-${aftale}.xlsx`));
  if (foer.historik) fs.copyFileSync(originaler.historik, path.join(agentData, `ImportHistorik-${aftale}.json`));
  return { korsel, sandkasse, agentData, originaler, foer };
}
const motorEnv = (aftale, ekstra = {}) => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('ECONAGENT_')));
  return Object.assign(env, { ECONAGENT_AGREEMENT: aftale, ECONAGENT_CURRENCY_MODE: 'dkk' }, ekstra);
};

// Kører et MappingKilde-job i sandkassen og lægger resultatet i kundens aftalemappe, når motoren har gemt og kontrolleret det.
// Tidligere fil gemmes som .previous (EconAgents publishFile). Der skrives intet til e-conomic.
async function koerMappingJob(aftale, stier, { tilstand, hvad, art, filer = null, ekstra = {}, excelMinutter = 15 }) {
  startKoersel(aftale, hvad);
  const start = Date.now();
  try {
    const { korsel, sandkasse, agentData, originaler, foer } = lavSandkasse(aftale, stier, art);
    if (tilstand === 'moms' && !foer.mapping) throw new Error('STOP: MappingKilde findes ikke. Opret den først.');
    const jobFil = path.join(sandkasse, 'job.json');
    fs.writeFileSync(jobFil, JSON.stringify({ tilstand, sandkasse, csvPath: filer?.csvPath, backupZip: filer?.backupZipPath, excelMinutter, ...ekstra }, null, 2), 'utf8');
    const logFil = path.join(sandkasse, 'koersel.log');
    const kode = await koer(jobFil, motorEnv(aftale), logFil);
    const resultatFil = path.join(sandkasse, 'resultat.json');
    const r = fs.existsSync(resultatFil) ? JSON.parse(fs.readFileSync(resultatFil, 'utf8')) : { ok: false, fejl: `Motoren stoppede uden resultat (kode ${kode}). Se ${logFil}` };
    const samlet = { ...r, korsel, mappe: sandkasse, log: logFil, fil: originaler.mapping, fandtesFoer: Boolean(foer.mapping), gemt: false, varighedSek: 0 };
    if (r.ok && r.aendret) {
      if (digest(originaler.mapping) !== foer.mapping) throw new Error('STOP: Kundens MappingKilde blev ændret under kørslen. Intet er overskrevet.');
      const ny = path.join(agentData, `MappingKilde-${aftale}.xlsx`);
      laesMappinger(ny); // samme dubletkontrol som Converts kontrol før kopiering
      const tmp = `${originaler.mapping}.${crypto.randomUUID()}.tmp`;
      fs.copyFileSync(ny, tmp);
      try { publishFile(tmp, originaler.mapping, foer.mapping); }
      finally { if (fs.existsSync(tmp)) fs.rmSync(tmp, { force: true }); }
      if (digest(originaler.mapping) !== digest(ny)) throw new Error('STOP: MappingKilde kunne ikke verificeres efter gem.');
      samlet.gemt = true;
    }
    samlet.varighedSek = Math.round((Date.now() - start) / 1000);
    fs.writeFileSync(resultatFil, JSON.stringify(samlet, null, 2), 'utf8');
    return samlet;
  } finally {
    igang.delete(aftale);
  }
}

// v0.4.1: Opret/udfyld kundens MappingKilde fra Uniconta-stamdata med EconAgents eget trin (seedAgreementMappingSource).
// Findes filen, udfyldes kun tomme felter (EconAgents regel).
export async function opretMappingKilde(aftale, stier, { vaelgInput = selectInputFiles, excelMinutter = 15, omfang = 'full' } = {}) {
  aftale = String(aftale);
  if (igang.has(aftale)) throw new Error(`Der kører allerede ${igang.get(aftale)} for aftalen. Vent, til den er færdig.`);
  const filer = vaelgInput(stier.input);
  if (!filer.backupZipPath) throw new Error('STOP: Uniconta Totalbackup-ZIP mangler i input-mappen.');
  if (!Object.hasOwn(SCOPES, omfang)) throw new Error(`Ukendt omfang: ${omfang}`);
  return koerMappingJob(aftale, stier, { tilstand: 'mapping', hvad: 'en udfyldning af MappingKilde', art: 'mappingkilde', filer, excelMinutter, ekstra: { omfang } });
}

// v0.5.0: Gem valgte momskoder i MappingKilde/Moms (EconomicVærdi) med EconAgents eget gem-trin (applyMappingOperations, mode 'manual').
// valg: { <Uniconta-kode>: <e-conomic-kode> }. gyldige: Set med e-conomics momskoder (kontrolleres før gem).
export async function gemMomsValg(aftale, stier, valg, gyldige, { excelMinutter = 15 } = {}) {
  aftale = String(aftale);
  const linjer = Object.entries(valg || {}).map(([k, v]) => [String(k).trim(), String(v ?? '').trim()]).filter(([k, v]) => k && v);
  if (!linjer.length) throw new Error('Der er ikke valgt nogen momskoder.');
  for (const [k, v] of linjer) {
    if (!/^[\wÆØÅæøå.+-]{1,20}$/.test(k)) throw new Error(`Ugyldig Uniconta-momskode: ${k}`);
    if (!gyldige.has(v)) throw new Error(`Momskoden ${v} (valgt for ${k}) findes ikke i e-conomic.`);
  }
  return koerMappingJob(aftale, stier, { tilstand: 'moms', hvad: 'en gemning af momskoder', art: 'mappingkilde', ekstra: { valg: Object.fromEntries(linjer) }, excelMinutter });
}

// stier: { aftaleMappe, input, work } fra kunde.stierForAftale()
// vaelgInput kan erstattes i test (EconAgents testdata har ingen GLTransClient i Totalbackup'en).
export async function proevekonvertering(aftale, stier, valg = {}, { vaelgInput = selectInputFiles } = {}) {
  aftale = String(aftale);
  const v = tjekValg(valg);
  startKoersel(aftale, 'en prøvekonvertering');
  const start = Date.now();
  try {
    const filer = vaelgInput(stier.input);
    if (!filer.backupZipPath) throw new Error('STOP: Uniconta Totalbackup-ZIP mangler i input-mappen.');

    const { korsel, sandkasse, originaler, foer } = lavSandkasse(aftale, stier, 'proevekonvertering');
    const jobFil = path.join(sandkasse, 'job.json');
    fs.writeFileSync(jobFil, JSON.stringify({ tilstand: 'konverter', sandkasse, csvPath: filer.csvPath, backupZip: filer.backupZipPath, historikKopieret: Boolean(foer.historik) }, null, 2), 'utf8');
    const env = motorEnv(aftale, { ECONAGENT_DATE_FROM: v.fra, ECONAGENT_DATE_TO: v.til, ECONAGENT_IMPORT_SCOPE: v.omfang, ECONAGENT_VAT_MODE: v.moms });
    const logFil = path.join(sandkasse, 'koersel.log');
    const kode = await koer(jobFil, env, logFil);

    const resultatFil = path.join(sandkasse, 'resultat.json');
    const r = fs.existsSync(resultatFil) ? JSON.parse(fs.readFileSync(resultatFil, 'utf8')) : { ok: false, fejl: `Motoren stoppede uden resultat (kode ${kode}). Se ${logFil}` };
    const efter = { mapping: digest(originaler.mapping), historik: digest(originaler.historik) };
    const uroert = foer.mapping === efter.mapping && foer.historik === efter.historik;
    const samlet = {
      ...r, korsel, valg: v, omfangTekst: OMFANG[v.omfang], mappe: sandkasse, log: logFil, importfilSti: r.sandkasse?.importfil ? path.join(sandkasse, r.sandkasse.importfil) : null,
      input: { totalbackup: path.basename(filer.backupZipPath), finansfil: path.relative(stier.aftaleMappe, filer.csvPath) },
      originaler: { mappingKilde: Boolean(foer.mapping), importHistorik: Boolean(foer.historik), uroert },
      varighedSek: Math.round((Date.now() - start) / 1000),
    };
    fs.writeFileSync(resultatFil, JSON.stringify(samlet, null, 2), 'utf8');
    if (!uroert) throw new Error(`STOP: Kundens MappingKilde eller ImportHistorik blev ændret under prøvekonverteringen. Se ${resultatFil}`);
    return samlet;
  } finally {
    igang.delete(aftale);
  }
}

// v0.5.1: Kontrol af kunder, leverandører, konti og betalingsbetingelser med EconAgents dashboard (conversion-dashboard.mjs).
// e-conomic læses (GET) af serveren og gives til motoren som fil i sandkassen (slettes efter kørslen).
// Resultat: Dashboard.xlsx og EconAgents importfiler i kundens output\Stamdata til e-conomic. Tidligere indhold i den mappe
// flyttes til work\arkiv\stamdata-<tid> (intet slettes). Der skrives intet til e-conomic, og MappingKilde/ImportHistorik er urørte.
export const STAMDATA_MAPPE = 'Stamdata til e-conomic';
export async function kontrolStamdata(aftale, stier, economic, { vaelgInput = selectInputFiles, excelMinutter = 15, omfang = 'full', periode = null } = {}) {
  aftale = String(aftale);
  startKoersel(aftale, 'en kontrol af stamdata');
  const start = Date.now();
  let ecoFil = null;
  try {
    const filer = vaelgInput(stier.input);
    if (!filer.backupZipPath) throw new Error('STOP: Uniconta Totalbackup-ZIP mangler i input-mappen.');
    const { korsel, sandkasse, originaler, foer } = lavSandkasse(aftale, stier, 'stamdata');
    ecoFil = path.join(sandkasse, 'economic.json');
    fs.writeFileSync(ecoFil, JSON.stringify(economic), 'utf8');
    const jobFil = path.join(sandkasse, 'job.json');
    fs.writeFileSync(jobFil, JSON.stringify({ tilstand: 'stamdata', sandkasse, csvPath: filer.csvPath, backupZip: filer.backupZipPath, economicFil: ecoFil, kladdenavn: IMPORT.kladdenavn, excelMinutter }, null, 2), 'utf8');
    const logFil = path.join(sandkasse, 'koersel.log');
    const kode = await koer(jobFil, motorEnv(aftale, { ECONAGENT_IMPORT_SCOPE: omfang, ECONAGENT_VAT_MODE: 'net', ECONAGENT_DATE_FROM: periode?.fra || '', ECONAGENT_DATE_TO: periode?.til || '' }) /* v0.9.7: perioden fra trin 3 */, logFil);
    const resultatFil = path.join(sandkasse, 'resultat.json');
    const r = fs.existsSync(resultatFil) ? JSON.parse(fs.readFileSync(resultatFil, 'utf8')) : { ok: false, fejl: `Motoren stoppede uden resultat (kode ${kode}). Se ${logFil}` };
    const uroert = digest(originaler.mapping) === foer.mapping && digest(originaler.historik) === foer.historik;
    // v0.9.3: omfanget følger resultatet, så siden kan vise kunder/leverandører som "ikke relevant" ved Kun finans
    const samlet = { ...r, korsel, mappe: sandkasse, log: logFil, filer: [], uroert, varighedSek: 0, omfang, sider: SCOPES[omfang]?.sides || [], periode: periode && (periode.fra || periode.til) ? periode : null };
    if (r.ok) {
      const maal = path.join(stier.output, STAMDATA_MAPPE);
      if (fs.existsSync(maal) && fs.readdirSync(maal).length) {
        const arkiv = path.join(stier.work, 'arkiv', `stamdata-${korsel}`);
        fs.mkdirSync(path.dirname(arkiv), { recursive: true });
        fs.renameSync(maal, arkiv);
        samlet.arkiveret = arkiv;
      }
      fs.mkdirSync(maal, { recursive: true });
      for (const f of r.filer || []) {
        const kilde = path.join(sandkasse, f.sandkasse);
        fs.copyFileSync(kilde, path.join(maal, f.navn));
        if (digest(kilde) !== digest(path.join(maal, f.navn))) throw new Error(`STOP: ${f.navn} kunne ikke kopieres korrekt.`);
        samlet.filer.push({ ...f, sti: path.join(maal, f.navn) });
      }
      samlet.mappeOutput = maal;
    }
    samlet.varighedSek = Math.round((Date.now() - start) / 1000);
    fs.writeFileSync(resultatFil, JSON.stringify(samlet, null, 2), 'utf8');
    if (!uroert) throw new Error(`STOP: Kundens MappingKilde eller ImportHistorik blev ændret under kontrollen. Se ${resultatFil}`);
    return samlet;
  } finally {
    if (ecoFil) fs.rmSync(ecoFil, { force: true });
    igang.delete(aftale);
  }
}

// Seneste stamdatakontrol (til visning ved sideindlæsning). Returnerer null, hvis der ingen er.
export function senesteStamdata(stier) {
  const rod = path.join(stier.work, 'stamdata');
  if (!fs.existsSync(rod)) return null;
  for (const d of fs.readdirSync(rod).sort().reverse()) {
    const f = path.join(rod, d, 'resultat.json');
    if (!fs.existsSync(f)) continue;
    try { const r = JSON.parse(fs.readFileSync(f, 'utf8')); if (r.korsel) return r; } catch { /* ufuldstændig kørsel springes over */ }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// v0.6.0: Import til kassekladde (src/import-worker.mjs). To faser:
//  forberedImport: alle EconAgents kontroller før import i en sandkasse – skriver intet (hverken e-conomic eller kundens filer).
//  startImport:    ny sandkasse, samme kontroller, planen skal være uændret, bekræftet med aftalenummeret. Kører i baggrunden;
//                  status hentes med importStatus(). ImportHistorik lægges i kundens aftalemappe som "påbegyndt" og efter
//                  verificeret import. Kladden bogføres aldrig.
const IMPORT_WORKER = path.join(HER, 'import-worker.mjs');
const importer = new Map(); // aftale -> { koerer, korsel, log, resultat, start }

function importJob(aftale, stier, v, { fase, plan = null, bekraeftelse = null, filer, ekstra = {} }) {
  const { korsel, sandkasse, originaler, foer } = lavSandkasse(aftale, stier, 'import');
  const jobFil = path.join(sandkasse, 'job.json');
  fs.writeFileSync(jobFil, JSON.stringify({ fase, korsel, sandkasse, csvPath: filer.csvPath, backupZip: filer.backupZipPath, kladdenavn: IMPORT.kladdenavn,
    baseUrl: ekstra.baseUrl, cfg: ekstra.cfg, browserMappe: ekstra.browserMappe, forventetPlan: plan, bekraeftelse,
    kundeHistorik: originaler.historik, kundeHistorikDigest: foer.historik }, null, 2), 'utf8');
  const env = motorEnv(aftale, { ECONAGENT_DATE_FROM: v.fra, ECONAGENT_DATE_TO: v.til, ECONAGENT_IMPORT_SCOPE: v.omfang, ECONAGENT_VAT_MODE: v.moms });
  return { korsel, sandkasse, jobFil, env, logFil: path.join(sandkasse, 'koersel.log'), resultatFil: path.join(sandkasse, 'resultat.json'), originaler, foer };
}

// hemmelig: { app, grant, agent: { email, password } } – sendes kun til arbejdsprocessen via stdin
export async function forberedImport(aftale, stier, valg, hemmelig, ekstra, { vaelgInput = selectInputFiles } = {}) {
  aftale = String(aftale);
  const v = tjekValg(valg);
  if (importer.get(aftale)?.koerer) throw new Error('Der kører allerede en import for aftalen.');
  startKoersel(aftale, 'en forberedelse af import');
  try {
    const filer = vaelgInput(stier.input);
    if (!filer.backupZipPath) throw new Error('STOP: Uniconta Totalbackup-ZIP mangler i input-mappen.');
    const j = importJob(aftale, stier, v, { fase: 'forbered', filer, ekstra });
    const kode = await koer(j.jobFil, j.env, j.logFil, { worker: IMPORT_WORKER, stdin: JSON.stringify({ app: hemmelig.app, grant: hemmelig.grant }) });
    const r = fs.existsSync(j.resultatFil) ? JSON.parse(fs.readFileSync(j.resultatFil, 'utf8')) : { ok: false, fejl: `Kørslen stoppede uden resultat (kode ${kode}). Se ${j.logFil}` };
    const uroert = digest(j.originaler.mapping) === j.foer.mapping && digest(j.originaler.historik) === j.foer.historik;
    if (!uroert) throw new Error('STOP: Kundens MappingKilde eller ImportHistorik blev ændret under forberedelsen.');
    return { ...r, valg: v, korsel: j.korsel, mappe: j.sandkasse, log: j.logFil };
  } finally { igang.delete(aftale); }
}

// v0.9.0: brugernavn (GFinans-login) i Converts egen kørselslog og resultat.json for import og bilag. EconAgents filer røres ikke.
function noterBruger(j, resultat, bruger) {
  if (resultat && typeof resultat === 'object') resultat.bruger = bruger;
  try { fs.appendFileSync(j.logFil, `\nKørt af bruger: ${bruger}\n`); } catch {}
  try { if (fs.existsSync(j.resultatFil)) { const o = JSON.parse(fs.readFileSync(j.resultatFil, 'utf8')); o.bruger = bruger; fs.writeFileSync(j.resultatFil, JSON.stringify(o, null, 2)); } } catch {}
}

export function startImport(aftale, stier, valg, { plan, bekraeftelse }, hemmelig, ekstra, { vaelgInput = selectInputFiles, efter = null, bruger = null } = {}) {
  aftale = String(aftale);
  const v = tjekValg(valg);
  if (!/^[0-9a-f]{64}$/.test(String(plan || ''))) throw new Error('Forbered importen først.');
  if (String(bekraeftelse ?? '').trim() !== aftale) throw new Error(`Skriv aftalenummeret ${aftale} for at bekræfte importen.`);
  if (!hemmelig.agent?.email || !hemmelig.agent?.password) throw new Error('Agentens login mangler. Hent adgangen fra EconAgent på forsiden.');
  if (importer.get(aftale)?.koerer) throw new Error('Der kører allerede en import for aftalen.');
  startKoersel(aftale, 'en import');
  const filer = (() => { try { return vaelgInput(stier.input); } catch (e) { igang.delete(aftale); throw e; } })();
  let j;
  try { j = importJob(aftale, stier, v, { fase: 'importer', plan, bekraeftelse: String(bekraeftelse).trim(), filer, ekstra }); }
  catch (e) { igang.delete(aftale); throw e; }
  const tilstand = { koerer: true, korsel: j.korsel, log: j.logFil, mappe: j.sandkasse, resultat: null, start: Date.now() };
  importer.set(aftale, tilstand);
  (async () => {
    try {
      const kode = await koer(j.jobFil, j.env, j.logFil, { worker: IMPORT_WORKER, stdin: JSON.stringify(hemmelig), maksTid: 45 * 60 * 1000 });
      tilstand.resultat = fs.existsSync(j.resultatFil) ? JSON.parse(fs.readFileSync(j.resultatFil, 'utf8')) : { ok: false, fejl: `Importen stoppede uden resultat (kode ${kode}). Se loggen.` };
    } catch (e) { tilstand.resultat = { ok: false, fejl: e.message }; }
    finally {
      if (bruger) noterBruger(j, tilstand.resultat, bruger);
      if (efter) { try { efter(tilstand.resultat); } catch (e) { tilstand.resultat.efterFejl = e.message; } }
      tilstand.koerer = false; igang.delete(aftale);
    }
  })();
  return { startet: true, korsel: j.korsel };
}

// Status til siden: om importen kører, de seneste loglinjer og resultatet
export function importStatus(aftale) {
  const t = importer.get(String(aftale));
  if (!t) return { ingen: true };
  let linjer = [];
  try { linjer = fs.readFileSync(t.log, 'utf8').split(/\r?\n/).filter(Boolean).slice(-25); } catch { /* ingen log endnu */ }
  return { koerer: t.koerer, korsel: t.korsel, log: linjer, logFil: t.log, mappe: t.mappe, resultat: t.resultat, sek: Math.round((Date.now() - t.start) / 1000) };
}

// ---------------------------------------------------------------------------------------------------------------
// v0.7.0: Bilag til kassekladden (src/bilag-worker.mjs, EconAgents bilagsmotor uændret). To faser som importen:
//  forberedBilag: kontrolrapport – hvilke filer passer til kladdens bilag. Intet sendes.
//  startBilag:    samme kørsel med bekræftelse; kun hvis listen over klare bilag er uændret. Kører i baggrunden.
// Bilagshistorikken (motorens checkpoint, så samme fil aldrig sendes to gange) ligger hos kunden som Bilagshistorik-<aftale>.json
// og lægges tilbage efter hver kørsel (også ved fejl), kontrolleret mod den version, der blev kopieret.
// Rapporter: Bilagsrapport.xlsx og mapperne med bilag til manuel behandling/uden mapping i kundens output\Bilag.
const BILAG_WORKER = path.join(HER, 'bilag-worker.mjs');
export const BILAG_MAPPE = 'Bilag';
const bilagKoersler = new Map();
export const bilagshistorikFil = (stier, aftale) => path.join(stier.aftaleMappe, `Bilagshistorik-${aftale}.json`);
const linkEllerKopi = (fra, til) => { try { fs.linkSync(fra, til); } catch { fs.copyFileSync(fra, til); } };

function bilagJob(aftale, stier, v, { fase, plan = null, bekraeftelse = null, filer, ekstra }) {
  const { korsel, sandkasse, agentData } = lavSandkasse(aftale, stier, 'bilag');
  // Motorens konfiguration i sandkassen (som EconAgents config-mappe)
  fs.mkdirSync(path.join(sandkasse, 'config'), { recursive: true });
  fs.writeFileSync(path.join(sandkasse, 'config', 'settings.json'), JSON.stringify({ ...ekstra.cfg, apiBaseUrl: ekstra.baseUrl, expectedAgreement: aftale }, null, 2));
  fs.writeFileSync(path.join(sandkasse, 'config', 'import.json'), JSON.stringify({ targetJournalName: IMPORT.kladdenavn, importProfileName: 'Agent', expectedAgreement: aftale }, null, 2));
  fs.writeFileSync(path.join(sandkasse, 'config', 'uniconta.json'), JSON.stringify({ bemaerkning: 'Læses af bilagsmotoren, men bruges ikke.' }));
  // Input: Totalbackup, bilags-ZIP og finansposterne som Windows-1252 (bilagsmotorens CSV-læser)
  const input = path.join(agentData, 'input');
  fs.mkdirSync(input, { recursive: true });
  linkEllerKopi(filer.backupZipPath, path.join(input, path.basename(filer.backupZipPath)));
  linkEllerKopi(filer.zipPath, path.join(input, path.basename(filer.zipPath)));
  fs.writeFileSync(path.join(input, 'Finansposter-fra-backup.csv'), tilWindows1252(fs.readFileSync(filer.csvPath, 'utf8').replace(/^﻿/, '')));
  // Bilagshistorik (checkpoint)
  const kundeHist = bilagshistorikFil(stier, aftale), histFoer = digest(kundeHist);
  const sandHist = path.join(agentData, 'work', 'attachments', `attachment-state-${aftale}-v098.json`);
  fs.mkdirSync(path.dirname(sandHist), { recursive: true });
  if (histFoer) fs.copyFileSync(kundeHist, sandHist);
  const jobFil = path.join(sandkasse, 'job.json');
  fs.writeFileSync(jobFil, JSON.stringify({ fase, korsel, sandkasse, forventetPlan: plan, bekraeftelse }, null, 2), 'utf8');
  const env = motorEnv(aftale, { ECONAGENT_DATE_FROM: v.fra, ECONAGENT_DATE_TO: v.til });
  return { korsel, sandkasse, agentData, jobFil, env, logFil: path.join(sandkasse, 'koersel.log'), resultatFil: path.join(sandkasse, 'resultat.json'), kundeHist, histFoer, sandHist };
}

// Efter kørslen: bilagshistorik tilbage hos kunden og rapporter i output\Bilag
function bilagEfter(j, stier, r) {
  const ud = { historikGemt: false, filer: [] };
  if (fs.existsSync(j.sandHist) && digest(j.sandHist) !== j.histFoer) {
    if (digest(j.kundeHist) !== j.histFoer) throw new Error('STOP: Kundens Bilagshistorik er ændret af en anden kørsel. Den nye historik er bevaret i sandkassen: ' + j.sandHist);
    const tmp = `${j.kundeHist}.${crypto.randomUUID()}.tmp`;
    fs.copyFileSync(j.sandHist, tmp);
    try { publishFile(tmp, j.kundeHist, j.histFoer); } finally { if (fs.existsSync(tmp)) fs.rmSync(tmp, { force: true }); }
    if (digest(j.kundeHist) !== digest(j.sandHist)) throw new Error('STOP: Bilagshistorikken kunne ikke verificeres efter gem.');
    ud.historikGemt = true;
  }
  if (!r?.rapportMappe) return ud;
  const maal = path.join(stier.output, BILAG_MAPPE);
  if (fs.existsSync(maal) && fs.readdirSync(maal).length) {
    const arkiv = path.join(stier.work, 'arkiv', `bilag-${j.korsel}`);
    fs.mkdirSync(path.dirname(arkiv), { recursive: true });
    fs.renameSync(maal, arkiv);
    ud.arkiveret = arkiv;
  }
  fs.mkdirSync(maal, { recursive: true });
  const rapport = path.join(r.rapportMappe, 'attachment-report.xlsx');
  if (fs.existsSync(rapport)) { fs.copyFileSync(rapport, path.join(maal, 'Bilagsrapport.xlsx')); ud.filer.push({ navn: 'Bilagsrapport.xlsx', sti: path.join(maal, 'Bilagsrapport.xlsx'), beskrivelse: 'status for hvert bilag' }); }
  const csv = path.join(r.rapportMappe, 'attachment-report.csv');
  if (fs.existsSync(csv)) { fs.copyFileSync(csv, path.join(maal, 'Bilagsrapport.csv')); ud.filer.push({ navn: 'Bilagsrapport.csv', sti: path.join(maal, 'Bilagsrapport.csv'), beskrivelse: 'samme som CSV' }); }
  for (const [mappe, tekst] of [['Bilag-til-manuel-behandling', 'filer, du skal lægge på i hånden'], ['Bilag-uden-mapping', 'filer uden bilag i kladden']]) {
    const kilde = path.join(j.agentData, 'output', mappe);
    if (fs.existsSync(kilde) && fs.readdirSync(kilde).length) { fs.cpSync(kilde, path.join(maal, mappe), { recursive: true }); ud.filer.push({ navn: mappe, sti: path.join(maal, mappe), beskrivelse: `${fs.readdirSync(kilde).length} ${tekst}`, mappe: true }); }
  }
  ud.mappeOutput = maal;
  return ud;
}

function bilagValg(valg) { const v = tjekValg({ ...valg, omfang: 'full', moms: 'net' }); return { fra: v.fra, til: v.til }; }
function bilagFiler(stier, vaelgInput) {
  const filer = vaelgInput(stier.input);
  if (!filer.backupZipPath) throw new Error('STOP: Uniconta Totalbackup-ZIP mangler i input-mappen.');
  if (!filer.zipPath) throw new Error('STOP: Der er ingen ZIP med fysiske bilag i input-mappen. Læg bilags-ZIP fra Uniconta i input-mappen.');
  return filer;
}

export async function forberedBilag(aftale, stier, valg, hemmelig, ekstra, { vaelgInput = selectInputFiles } = {}) {
  aftale = String(aftale);
  const v = bilagValg(valg);
  if (bilagKoersler.get(aftale)?.koerer) throw new Error('Der kører allerede en bilagskørsel for aftalen.');
  startKoersel(aftale, 'en forberedelse af bilag');
  try {
    const filer = bilagFiler(stier, vaelgInput);
    const j = bilagJob(aftale, stier, v, { fase: 'forbered', filer, ekstra });
    const kode = await koer(j.jobFil, j.env, j.logFil, { worker: BILAG_WORKER, stdin: JSON.stringify({ app: hemmelig.app, grant: hemmelig.grant }) });
    const r = fs.existsSync(j.resultatFil) ? JSON.parse(fs.readFileSync(j.resultatFil, 'utf8')) : { ok: false, fejl: `Kørslen stoppede uden resultat (kode ${kode}). Se ${j.logFil}` };
    const efter = bilagEfter(j, stier, r);
    return { ...r, ...efter, valg: v, korsel: j.korsel, mappe: j.sandkasse, log: j.logFil };
  } finally { igang.delete(aftale); }
}

export function startBilag(aftale, stier, valg, { plan, bekraeftelse }, hemmelig, ekstra, { vaelgInput = selectInputFiles, efter = null, bruger = null } = {}) {
  aftale = String(aftale);
  const v = bilagValg(valg);
  if (!/^[0-9a-f]{64}$/.test(String(plan || ''))) throw new Error('Forbered bilagene først.');
  if (String(bekraeftelse ?? '').trim() !== aftale) throw new Error(`Skriv aftalenummeret ${aftale} for at bekræfte.`);
  if (bilagKoersler.get(aftale)?.koerer) throw new Error('Der kører allerede en bilagskørsel for aftalen.');
  startKoersel(aftale, 'en upload af bilag');
  let j;
  try { j = bilagJob(aftale, stier, v, { fase: 'upload', plan, bekraeftelse: String(bekraeftelse).trim(), filer: bilagFiler(stier, vaelgInput), ekstra }); }
  catch (e) { igang.delete(aftale); throw e; }
  const tilstand = { koerer: true, korsel: j.korsel, log: j.logFil, mappe: j.sandkasse, resultat: null, start: Date.now() };
  bilagKoersler.set(aftale, tilstand);
  (async () => {
    let r;
    try {
      const kode = await koer(j.jobFil, j.env, j.logFil, { worker: BILAG_WORKER, stdin: JSON.stringify(hemmelig), maksTid: 60 * 60 * 1000 });
      r = fs.existsSync(j.resultatFil) ? JSON.parse(fs.readFileSync(j.resultatFil, 'utf8')) : { ok: false, fejl: `Kørslen stoppede uden resultat (kode ${kode}). Se loggen.` };
    } catch (e) { r = { ok: false, fejl: e.message }; }
    try { Object.assign(r, bilagEfter(j, stier, r)); } catch (e) { r = { ...r, ok: false, fejl: e.message }; }
    if (bruger) noterBruger(j, r, bruger);
    if (efter) { try { efter(r); } catch (e) { r.efterFejl = e.message; } }
    tilstand.resultat = r; tilstand.koerer = false; igang.delete(aftale);
  })();
  return { startet: true, korsel: j.korsel };
}

export function bilagStatus(aftale) {
  const t = bilagKoersler.get(String(aftale));
  if (!t) return { ingen: true };
  let linjer = [];
  try { linjer = fs.readFileSync(t.log, 'utf8').split(/\r?\n/).filter(Boolean).slice(-25); } catch { /* ingen log endnu */ }
  return { koerer: t.koerer, korsel: t.korsel, log: linjer, logFil: t.log, mappe: t.mappe, resultat: t.resultat, sek: Math.round((Date.now() - t.start) / 1000) };
}
