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
import { mappingFil } from './kontrol.mjs';
import { historikFil } from './efterkontrol.mjs';

const HER = path.dirname(fileURLToPath(import.meta.url));
const ECONAGENT = path.resolve(HER, '..', 'econagent');
const WORKER = path.join(HER, 'proeve-worker.mjs');
const MAKS_TID = 15 * 60 * 1000;
const igang = new Set();

export const OMFANG = Object.fromEntries(Object.entries(SCOPES).map(([k, v]) => [k, v.label]));
const digest = f => fs.existsSync(f) ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') : null;
const isoOk = v => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v);

export function tjekValg({ fra = '', til = '', omfang = 'full', moms = 'net' } = {}) {
  fra = String(fra || '').trim(); til = String(til || '').trim(); omfang = String(omfang || 'full'); moms = String(moms || 'net');
  if (!isoOk(fra) || !isoOk(til)) throw new Error('Datoer skal være åååå-mm-dd (eller tomme).');
  if (fra && til && fra > til) throw new Error('Fra-dato ligger efter til-dato.');
  if (!Object.hasOwn(SCOPES, omfang)) throw new Error(`Ukendt omfang: ${omfang}`);
  if (!['net', 'gross'].includes(moms)) throw new Error('Moms skal være netto eller brutto.');
  return { fra, til, omfang, moms };
}

function koer(job, env, logFil) {
  return new Promise((ok, fejl) => {
    const ud = fs.openSync(logFil, 'a');
    const p = spawn(process.execPath, [WORKER, job], { env, stdio: ['ignore', ud, ud], windowsHide: true });
    const t = setTimeout(() => { p.kill(); fejl(new Error('Prøvekonverteringen tog for lang tid og er stoppet.')); }, MAKS_TID);
    p.on('error', e => { clearTimeout(t); fs.closeSync(ud); fejl(e); });
    p.on('exit', code => { clearTimeout(t); fs.closeSync(ud); ok(code); });
  });
}

// stier: { aftaleMappe, input, work } fra kunde.stierForAftale()
// vaelgInput kan erstattes i test (EconAgents testdata har ingen GLTransClient i Totalbackup'en).
export async function proevekonvertering(aftale, stier, valg = {}, { vaelgInput = selectInputFiles } = {}) {
  aftale = String(aftale);
  const v = tjekValg(valg);
  if (igang.has(aftale)) throw new Error('Der kører allerede en prøvekonvertering for aftalen.');
  igang.add(aftale);
  const start = Date.now();
  try {
    const filer = vaelgInput(stier.input);
    if (!filer.backupZipPath) throw new Error('STOP: Uniconta Totalbackup-ZIP mangler i input-mappen.');

    const korsel = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const sandkasse = path.join(stier.work, 'proevekonvertering', korsel);
    const agentData = path.join(sandkasse, 'AgentData', aftale);
    fs.mkdirSync(agentData, { recursive: true });
    fs.cpSync(path.join(ECONAGENT, 'EconStamdata'), path.join(sandkasse, 'EconStamdata'), { recursive: true });
    fs.mkdirSync(path.join(sandkasse, 'UnicontaImport'), { recursive: true });
    fs.copyFileSync(path.join(ECONAGENT, 'Program', 'UnicontaImport', 'Update-MappingWorkbook.ps1'), path.join(sandkasse, 'UnicontaImport', 'Update-MappingWorkbook.ps1'));

    const originaler = { mapping: mappingFil(stier, aftale), historik: historikFil(stier, aftale) };
    const foer = { mapping: digest(originaler.mapping), historik: digest(originaler.historik) };
    if (foer.mapping) fs.copyFileSync(originaler.mapping, path.join(agentData, `MappingKilde-${aftale}.xlsx`));
    if (foer.historik) fs.copyFileSync(originaler.historik, path.join(agentData, `ImportHistorik-${aftale}.json`));

    const jobFil = path.join(sandkasse, 'job.json');
    fs.writeFileSync(jobFil, JSON.stringify({ sandkasse, csvPath: filer.csvPath, backupZip: filer.backupZipPath, historikKopieret: Boolean(foer.historik) }, null, 2), 'utf8');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('ECONAGENT_')));
    Object.assign(env, { ECONAGENT_AGREEMENT: aftale, ECONAGENT_DATE_FROM: v.fra, ECONAGENT_DATE_TO: v.til, ECONAGENT_IMPORT_SCOPE: v.omfang, ECONAGENT_VAT_MODE: v.moms, ECONAGENT_CURRENCY_MODE: 'dkk' });
    const logFil = path.join(sandkasse, 'koersel.log');
    const kode = await koer(jobFil, env, logFil);

    const resultatFil = path.join(sandkasse, 'resultat.json');
    const r = fs.existsSync(resultatFil) ? JSON.parse(fs.readFileSync(resultatFil, 'utf8')) : { ok: false, fejl: `Motoren stoppede uden resultat (kode ${kode}). Se ${logFil}` };
    const efter = { mapping: digest(originaler.mapping), historik: digest(originaler.historik) };
    const uroert = foer.mapping === efter.mapping && foer.historik === efter.historik;
    const samlet = {
      ...r, korsel, valg: v, omfangTekst: OMFANG[v.omfang], mappe: sandkasse, log: logFil,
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
