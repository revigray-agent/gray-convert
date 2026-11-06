// GRAY Convert – vagt omkring EconAgents Excel-trin (v0.4.1).
// EconAgent bruger Excel via PowerShell til MappingKilde, Excel-dashboardet og kontoplan-skabelonen.
// EconAgent gemmer MappingKilde via Excel (UnicontaImport/Update-MappingWorkbook.ps1) med spawnSync og 2 minutters
// tidsgrænse. Ved en ny aftale skal hele arket udfyldes, og det tager længere tid. Når tidsgrænsen rammes, stopper
// Node PowerShell, men Excel bliver hængende med den midlertidige fil åben, og den egentlige fejl skjules af en
// "Permission denied" ved oprydningen.
//
// Vagten ændrer ikke EconAgents kode. Den bruges kun i arbejdsprocessen (proeve-worker.mjs) og erstatter
// spawnSync for netop dette script via Node's syncBuiltinESMExports (motorens `import { spawnSync }` følger med):
//  - længere tidsgrænse (standard 15 minutter)
//  - Excel-processer, som er startet under kaldet, lukkes, hvis kaldet fejler eller Excel ikke lukker af sig selv
//    (Excel-vinduer, der var åbne før kaldet, røres ikke)
//  - en tidsgrænse rapporteres som tidsgrænse.
import cp from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';

// EconAgents Excel-scripts: MappingKilde, Excel-dashboard og læsning af kontoplan-skabelonen (v0.5.1)
const SCRIPTS = ['update-mappingworkbook.ps1', 'export-previewworkbook.ps1', 'read-accountimporttemplate.ps1'];
const original = cp.spawnSync;

export function erExcelScript(cmd, args) {
  return /powershell(\.exe)?$/i.test(String(cmd)) && Array.isArray(args) && args.some(a => SCRIPTS.some(sc => String(a).toLowerCase().endsWith(sc)));
}

// Kørende EXCEL.EXE-processer (kun Windows). Returnerer et Set af PID'er.
export function excelPids(spawn = original) {
  if (process.platform !== 'win32') return new Set();
  const r = spawn('tasklist.exe', ['/FI', 'IMAGENAME eq EXCEL.EXE', '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true });
  return new Set([...String(r.stdout || '').matchAll(/^"EXCEL\.EXE","(\d+)"/gim)].map(m => Number(m[1])));
}

const vent = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Lav en erstatning for spawnSync. hjaelp kan erstattes i test.
export function lavVagt({ tidsgraense = 15 * 60 * 1000, log = () => {}, spawn = original, pids = () => excelPids(spawn), luk = pid => spawn('taskkill.exe', ['/PID', String(pid), '/F'], { windowsHide: true }), ventMs = vent } = {}) {
  return function vagtSpawnSync(cmd, args, opts = {}) {
    if (!erExcelScript(cmd, args)) return spawn(cmd, args, opts);
    const foer = pids();
    const start = Date.now();
    const navn = String(args.find(a => SCRIPTS.some(sc => String(a).toLowerCase().endsWith(sc))) || '').split(/[\\/]/).pop();
    log(`Excel: ${navn} (tidsgrænse ${Math.round(tidsgraense / 60000)} min) …`);
    const r = spawn(cmd, args, { ...opts, timeout: tidsgraense });
    const fejlede = Boolean(r.error) || r.status !== 0;
    // Nye Excel-processer skal være væk. Efter et vellykket kald får Excel lidt tid til at lukke selv.
    let nye = [...pids()].filter(p => !foer.has(p));
    for (let i = 0; !fejlede && nye.length && i < 20; i++) { ventMs(500); nye = [...pids()].filter(p => !foer.has(p)); }
    for (const pid of nye) { luk(pid); log(`Excel: lukkede hængende Excel-proces ${pid}.`); }
    if (nye.length) ventMs(1500);
    const sek = Math.round((Date.now() - start) / 1000);
    if (r.error && /ETIMEDOUT/i.test(String(r.error.code || r.error.message))) {
      log(`Excel: tidsgrænsen blev nået efter ${sek} sek.`);
      return { ...r, status: 1, error: undefined, stderr: `Excel (${navn}) blev ikke færdig inden for ${Math.round(tidsgraense / 60000)} minutter. Ingen permanent fil er ændret.` };
    }
    log(`Excel: ${fejlede ? 'fejl' : 'færdig'} efter ${sek} sek.`);
    return r;
  };
}

// Aktivér vagten for hele processen (også for moduler, der allerede har importeret spawnSync).
export function aktiverVagt(valg) {
  cp.spawnSync = lavVagt(valg);
  syncBuiltinESMExports();
}
