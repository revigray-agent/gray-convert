// GRAY Convert – omdøbning på Windows med genforsøg (v0.10.1).
// Fundet 20.11.2026 (2471807, bilag 2026): bilagsmotorens udpakning stoppede med "EPERM: operation not permitted, rename"
// for den midlertidige mappe → work\attachments\source\<sha>. Windows afviser at omdøbe en mappe, mens en fil i den er åben
// i et andet program (typisk Synology Drive, der synkroniserer de nye filer på O:, eller antivirus).
// Vagten ændrer ikke EconAgents kode. Den bruges kun i bilagsprocessen og erstatter fs.promises.rename (motoren bruger
// `import fsp from 'node:fs/promises'` og kalder fsp.rename) med en udgave, der prøver igen ved EPERM/EBUSY/EACCES.
// fs.renameSync røres ikke: motorens checkpoint bruger en fejl fra renameSync til at vælge en anden vej.
import fsp from 'node:fs/promises';

const original = fsp.rename;
const MIDLERTIDIG = new Set(['EPERM', 'EBUSY', 'EACCES']);

export function lavOmdoeb({ forsoeg = 10, startMs = 100, maksMs = 2000, log = () => {}, rename = original } = {}) {
  return async function omdoebMedGenforsoeg(fra, til) {
    let vent = startMs;
    for (let i = 1; ; i++) {
      try { return await rename(fra, til); }
      catch (e) {
        if (!MIDLERTIDIG.has(e?.code) || i >= forsoeg) throw e;
        log(`Omdøbning gav ${e.code} (forsøg ${i} af ${forsoeg}) – en fil er formentlig åben i et andet program (fx Synology Drive eller antivirus). Prøver igen om ${vent} ms.`);
        await new Promise(r => setTimeout(r, vent));
        vent = Math.min(vent * 2, maksMs);
      }
    }
  };
}

export function aktiverOmdoebVagt(valg) { fsp.rename = lavOmdoeb(valg); }
export function deaktiverOmdoebVagt() { fsp.rename = original; }
