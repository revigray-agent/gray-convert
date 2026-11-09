// GRAY Convert – kort fejltekst fra motoren (v0.4.3).
// EconAgents motor samler fejl som én lang tekst med ét bilag pr. punkt ("- bilag 250004 (2025-06-19), momskode EUv: …").
// Her samles punkterne pr. ens årsag med antal og eksempler. Den fulde tekst bevares i log og resultat.
export function samlFejl(tekst, eksempler = 5) {
  const s = String(tekst ?? '');
  const dele = s.split(/\s+-\s+(?=bilag\s)/);
  if (dele.length < 3) return s;
  const hoved = dele.shift().replace(/[\s:-]+$/, '');
  const grupper = new Map(), andre = [];
  for (const d of dele) {
    const m = /^bilag\s+(\S+)\s+\(([^)]*)\),\s*(.+?)\s*$/s.exec(d);
    if (!m) { andre.push(d.trim()); continue; }
    const g = grupper.get(m[3]) || { aarsag: m[3], bilag: [] };
    g.bilag.push(m[1]); grupper.set(m[3], g);
  }
  if (!grupper.size) return s;
  const linjer = [...grupper.values()].sort((a, b) => b.bilag.length - a.bilag.length).map(g =>
    `• ${g.aarsag} – ${g.bilag.length} bilag (fx ${g.bilag.slice(0, eksempler).join(', ')}${g.bilag.length > eksempler ? ' …' : ''})`);
  return [`${hoved}:`, ...linjer, ...andre.map(a => `• ${a}`), 'Den fulde liste står i loggen.'].join('\n');
}

// v0.9.2: forståelige fejltekster for kendte fejl fra motoren (EconAgents tekster ændres ikke).
// Returnerer { fejl, goer, excel }: fejl = Problem, goer = Det skal du gøre (null = brug standardteksten),
// excel = fejlen handler om Excel (kun da vises rådet om at lukke Excel).
import fs from 'node:fs';
import path from 'node:path';

const PART = {
  Kreditor: { navn: 'leverandør', fil: 'CreditorClient.csv', noegle: 'Account', hvad: 'Leverandøren' },
  Debitor: { navn: 'kunde', fil: 'DebtorClient.csv', noegle: 'Account', hvad: 'Kunden' },
  Kreditorgruppe: { navn: 'leverandørgruppe', fil: 'CreditorGroupClient.csv', noegle: 'Group', hvad: 'Leverandørgruppen' },
  Debitorgruppe: { navn: 'kundegruppe', fil: 'DebtorGroupClient.csv', noegle: 'Group', hvad: 'Kundegruppen' },
};
const NY_BACKUP = 'tag en ny Totalbackup, og læg den i input-mappen i stedet for den gamle';

// Rækkerne i Uniconta-backuppen med en bestemt nøgle (kun læsning, midlertidig fil i workDir slettes igen)
async function rækker(backupZip, workDir, fil, noegle, vaerdi) {
  if (!backupZip || !workDir) return null;
  try {
    const { readZip, findZipEntry } = await import('../econagent/Program/src/zip-read.mjs');
    const { readUnicontaCsv } = await import('../econagent/Program/UnicontaImport/uniconta-parser.mjs');
    const e = findZipEntry(readZip(backupZip), fil, true); if (!e) return null;
    fs.mkdirSync(workDir, { recursive: true });
    const tmp = path.join(workDir, `fejltekst-${process.pid}-${fil}`);
    fs.writeFileSync(tmp, e.read());
    try { return readUnicontaCsv(tmp, { allowEmpty: true }).rows.filter(r => String(r[noegle] ?? '').trim() === vaerdi); }
    finally { fs.rmSync(tmp, { force: true }); }
  } catch { return null; }
}
const beskriv = r => {
  const navn = String(r.Name ?? '').trim(), cvr = String(r.LegalIdent ?? r.VatNumber ?? '').trim();
  return `"${navn || '(uden navn)'}"${cvr ? ` (CVR ${cvr})` : ''}`;
};

export async function forklarFejl(tekst, { backupZip = null, workDir = null } = {}) {
  const s = String(tekst ?? '').trim();
  let m;
  if ((m = /^HF2: Tom eller dubleret (Kreditor|Debitor|Kreditorgruppe|Debitorgruppe)-noegle: ?(.*)$/s.exec(s))) {
    const p = PART[m[1]], k = m[2].trim();
    if (!k) return { fejl: `En ${p.navn} i Uniconta-backuppen (${p.fil}) har intet nummer.`, goer: `Giv ${p.navn}n et nummer i Uniconta, ${NY_BACKUP}.`, excel: false };
    const r = await rækker(backupZip, workDir, p.fil, p.noegle, k);
    const liste = r && r.length ? `: ${r.slice(0, 5).map(beskriv).join(' og ')}${r.length > 5 ? ' …' : ''}` : '';
    return {
      fejl: `${p.hvad} med nummer ${k} står ${r && r.length > 1 ? r.length + ' gange' : 'mere end én gang'} i Uniconta-backuppen (${p.fil})${liste}. Convert kan ikke vide, hvilken der er den rigtige.`,
      goer: `Ret i Uniconta, så hver ${p.navn} har sit eget nummer (fx ved at sammenlægge dubletten), ${NY_BACKUP}. Kører udfyldningen igen bagefter, findes fejlen ikke længere.`,
      excel: false,
    };
  }
  if ((m = /^HF2: (Kreditor|Debitor) (\S+) har ukendt eksplicit gruppe (\S+)\.$/.exec(s))) {
    const p = PART[m[1]];
    return { fejl: `${p.hvad} ${m[2]} har gruppen ${m[3]}, men den gruppe findes ikke blandt ${p.navn}grupperne i Uniconta-backuppen.`, goer: `Opret gruppen ${m[3]}, eller ret ${p.navn}ns gruppe i Uniconta, ${NY_BACKUP}.`, excel: false };
  }
  if ((m = /^HF2: (Kreditor|Debitor) (\S+) har tom gruppe og (\d+) standardgrupper/.exec(s))) {
    const p = PART[m[1]];
    return { fejl: `${p.hvad} ${m[2]} har ingen gruppe, og Uniconta har ${m[3]} standardgrupper for ${p.navn}r. Convert gætter ikke på en gruppe.`, goer: `Giv ${p.navn}n en gruppe i Uniconta (eller sørg for præcis én standardgruppe), ${NY_BACKUP}.`, excel: false };
  }
  if ((m = /^HF2: (Kreditor|Debitor)gruppe (\S+) mangler samlekonto\.$/.exec(s))) {
    const p = PART[m[1] + 'gruppe'];
    return { fejl: `${p.hvad} ${m[2]} har ingen samlekonto i Uniconta.`, goer: `Angiv samlekontoen på gruppen i Uniconta, ${NY_BACKUP}.`, excel: false };
  }
  if (/tidsgr(æ|ae)nse|EPERM|Permission denied|Excel/i.test(s)) {
    return { fejl: samlFejl(s), goer: 'Luk MappingKilde og andre Excel-filer fra aftalen, og prøv igen. Fortsætter fejlen, så send loggen.', excel: true };
  }
  return { fejl: samlFejl(s), goer: null, excel: false };
}
