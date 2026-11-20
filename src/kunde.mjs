// GRAY Convert – kundenummer og kundemappe (B3, B11, B12, B23).
// Kundenummeret indtastes første gang og gemmes i data/aftaler.json i programmappen (udelukket fra Git).
// Kundemappen findes i klientdata-roden ud fra "<kundenr> <navn>". Ingen eller flere træf giver STOP.
// Convert opretter aldrig kundemappen, kun GFinans\<aftalenummer> med input, output og work.
import fs from 'node:fs';
import path from 'node:path';
import { PROGRAM } from './stier.mjs';
import { aftaleNavn } from './economic.mjs';

export const dataFil = () => process.env.GRAY_CONVERT_DATA || path.join(PROGRAM, 'data', 'aftaler.json');
export const KUNDEFIL = 'GRAY-Convert-Kunde.json';
const UNDERMAPPER = ['input', 'output', 'work'];

// Kundenummer: kun cifre (foranstillede nuller bevares, fx 002)
export function tjekKundenr(nr) {
  const s = String(nr ?? '').trim();
  if (!/^\d{1,9}$/.test(s)) throw new Error('Kundenummeret skal bestå af cifre, fx 002 eller 104.');
  return s;
}

function laesData() {
  try {
    const d = JSON.parse(fs.readFileSync(dataFil(), 'utf8'));
    return d && typeof d === 'object' && d.aftaler ? d : { version: 1, aftaler: {} };
  } catch (e) {
    if (e.code === 'ENOENT') return { version: 1, aftaler: {} };
    throw new Error(`Filen med kundenumre (${dataFil()}) kan ikke læses. Den er ikke ændret.`);
  }
}

function skrivData(d) {
  fs.mkdirSync(path.dirname(dataFil()), { recursive: true });
  const tmp = dataFil() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
  fs.renameSync(tmp, dataFil());
}

export function hentKundenr(aftale) {
  aftaleNavn(aftale);
  return laesData().aftaler[String(aftale)]?.kundenr || null;
}

// Seneste kendte status pr. aftale til forsiden (firmanavn og resultat af seneste kontrol). Kun visning.
export function gemStatus(aftale, felter) {
  aftaleNavn(aftale);
  const d = laesData(), a = d.aftaler[String(aftale)] || {};
  d.aftaler[String(aftale)] = { ...a, ...felter };
  skrivData(d);
}
export function alleStatus() {
  return laesData().aftaler;
}

// ---- v0.9.5: åben / privat / skjult / fjernet – samme regler som GRAY Rapport (faelles/bruger.js maaSe, server.js) ----
// Privat: kun ejeren (GFinans-brugernavn) og admin kan se aftalen. Skjult: vises kun med "Vis skjulte".
// Fjernet ("Slet"): aftalen fjernes kun fra Convert-listen. Kundens data og aftalens token røres ikke.
const sammeBruger = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
export function synlighed(aftale) {
  const a = laesData().aftaler[String(aftale)] || {};
  return { privat: Boolean(a.privat), ejer: a.ejer || null, skjult: Boolean(a.skjult), fjernet: Boolean(a.fjernet) };
}
export function maaSe(aftale, bruger) {
  const s = synlighed(aftale);
  return !s.privat || Boolean(bruger?.admin) || sammeBruger(s.ejer, bruger?.navn);
}
export function erFjernet(aftale) { return synlighed(aftale).fjernet; }
// v0.10.0: eget visningsnavn i oversigten (tomt = e-conomics firmanavn)
export function gemVisningsnavn(aftale, navn) {
  aftaleNavn(aftale);
  const v = String(navn ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const d = laesData(), a = d.aftaler[String(aftale)] || {};
  if (v) a.visningsnavn = v; else delete a.visningsnavn;
  d.aftaler[String(aftale)] = a; skrivData(d);
  return a.visningsnavn || '';
}
export function saetSynlighed(aftale, felt, v, bruger) {
  aftaleNavn(aftale);
  const d = laesData(), a = d.aftaler[String(aftale)] || {};
  if (felt === 'privat') { if (v) { a.privat = true; a.ejer = a.ejer || bruger.navn; } else { a.privat = false; delete a.ejer; } }
  else if (felt === 'overtag') { if (!bruger.admin) { const e = new Error('Det kræver en administrator.'); e.status = 403; throw e; } a.ejer = bruger.navn; }
  else if (felt === 'skjult') a.skjult = Boolean(v);
  else throw new Error('Ukendt felt.');
  d.aftaler[String(aftale)] = a; skrivData(d);
  return synlighed(aftale);
}
export function fjernAftale(aftale, bruger, bekraeft) {
  aftaleNavn(aftale);
  if (!bruger?.admin) { const e = new Error('Det kræver en administrator.'); e.status = 403; throw e; }
  const d = laesData(), a = d.aftaler[String(aftale)] || {};
  if (!a.skjult) throw new Error('Skjul aftalen først.');
  const svar = String(bekraeft ?? '').trim().toLowerCase();
  if (!svar || ![String(aftale), a.kundenr].filter(Boolean).some(x => String(x).trim().toLowerCase() === svar)) throw new Error('Det indtastede passer ikke til aftalen. Intet er fjernet.');
  d.aftaler[String(aftale)] = { fjernet: true, fjernetAf: bruger.navn, fjernetTid: new Date().toISOString(), tidligereKundenr: a.kundenr || null };
  skrivData(d);
  return true;
}

export function alleKundenr() {
  const a = laesData().aftaler;
  return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v.kundenr]));
}

// Find præcis én mappe "<kundenr> <navn>" (eller præcis "<kundenr>") i klientdata-roden
export function findKundemappe(rod, kundenr) {
  const nr = tjekKundenr(kundenr);
  const r = String(rod || '').trim();
  if (!r) throw new Error('Klientdata-mappen er ikke angivet. Angiv den under Indstillinger på forsiden.');
  let st;
  try { st = fs.statSync(r); } catch { throw new Error(`Klientdata-mappen findes ikke: ${r}`); }
  if (!st.isDirectory()) throw new Error(`Klientdata-stien er ikke en mappe: ${r}`);
  const traef = fs.readdirSync(r, { withFileTypes: true })
    .filter(e => e.isDirectory() && (e.name === nr || e.name.startsWith(nr + ' ')))
    .map(e => e.name);
  if (traef.length === 0) throw new Error(`STOP: Der findes ingen kundemappe for kundenummer ${nr} i ${r}. Mappen skal hedde "${nr} <navn>". Convert opretter ikke kundemapper.`);
  if (traef.length > 1) throw new Error(`STOP: Kundenummer ${nr} passer på flere mapper i ${r}: ${traef.join(' | ')}. Ret mappenavnene, så nummeret er entydigt.`);
  return path.join(r, traef[0]);
}

export function aftaleStier(kundemappe, aftale) {
  aftaleNavn(aftale);
  const aftaleMappe = path.join(kundemappe, 'GFinans', String(aftale));
  return {
    kundemappe, aftaleMappe,
    input: path.join(aftaleMappe, 'input'),
    output: path.join(aftaleMappe, 'output'),
    work: path.join(aftaleMappe, 'work'),
    kundefil: path.join(aftaleMappe, KUNDEFIL),
  };
}

// Opretter kun GFinans\<aftale> og undermapperne – aldrig kundemappen (B12)
export function opretAftaleMapper(stier) {
  if (!fs.existsSync(stier.kundemappe)) throw new Error('STOP: Kundemappen findes ikke. Convert opretter ikke kundemapper.');
  for (const d of [stier.aftaleMappe, ...UNDERMAPPER.map(u => stier[u])]) fs.mkdirSync(d, { recursive: true });
}

// Stier for en aftale med gemt kundenummer, eller null hvis kundenummeret ikke er gemt
export function stierForAftale(aftale, rod) {
  const kundenr = hentKundenr(aftale);
  if (!kundenr) return null;
  return { kundenr, ...aftaleStier(findKundemappe(rod, kundenr), aftale) };
}

// Gem kundenummer: kræver præcis én kundemappe. Opretter aftalemapperne og en lille kundefil i aftalemappen.
// v0.9.2: MappingKilde-skabelonen kopieres til aftalemappen, når den mangler (som EconAgents ensureAgreementData).
// Overskriver aldrig. "Udfyld fra Uniconta" udfylder bagefter kun tomme felter.
export const MAPPING_SKABELON = () => path.join(PROGRAM, 'econagent', 'EconStamdata', 'MappingKilde-template.xlsx');
export function kopierMappingSkabelon(stier, aftale) {
  const maal = path.join(stier.aftaleMappe, `MappingKilde-${aftale}.xlsx`);
  if (fs.existsSync(maal)) return false;
  fs.copyFileSync(MAPPING_SKABELON(), maal, fs.constants.COPYFILE_EXCL);
  return true;
}

export function gemKundenr(aftale, kundenr, rod) {
  aftaleNavn(aftale);
  const nr = tjekKundenr(kundenr);
  const stier = aftaleStier(findKundemappe(rod, nr), aftale);
  opretAftaleMapper(stier);
  const d = laesData();
  const foer = d.aftaler[String(aftale)];
  d.aftaler[String(aftale)] = { ...(foer || {}), kundenr: nr, gemt: new Date().toISOString(), ...(foer && foer.kundenr && foer.kundenr !== nr ? { tidligere: foer.kundenr } : {}) };
  for (const k of ['fjernet', 'fjernetAf', 'fjernetTid', 'tidligereKundenr']) delete d.aftaler[String(aftale)][k]; // v0.9.5: oprettet igen efter "Slet"
  skrivData(d);
  const kunde = { aftalenummer: String(aftale), kundenummer: nr, kundemappe: path.basename(stier.kundemappe), opdateret: new Date().toISOString(), program: 'GRAY Convert' };
  const tmp = stier.kundefil + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(kunde, null, 2));
  fs.renameSync(tmp, stier.kundefil);
  const mappingKopieret = kopierMappingSkabelon(stier, aftale);
  return { kundenr: nr, ...stier, mappingKopieret };
}
