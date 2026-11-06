// GRAY Convert – efterkontrol af kassekladden mod ImportHistorik (v0.3.3). Kun læsning.
// Samme kontrol som EconAgents [5] VÆRKTØJER -> [1] Efterkontrol (verifyExisting i uniconta-import.mjs):
// den seneste import (eller et uafklaret forsøg) skal findes præcis i kladden; linjer fra andre registrerede
// importer accepteres. Sammenligningen er EconAgents egen (econagent/Program/src/journal-verification.mjs).
// Forskel fra EconAgent: Convert skriver aldrig i ImportHistorik under efterkontrollen.
import fs from 'node:fs';
import path from 'node:path';
import { fingerprintRow } from '../econagent/Program/src/import-history.mjs';
import { verifyJournalEntries } from '../econagent/Program/src/journal-verification.mjs';
import { assertDkkEntries } from '../econagent/Program/src/supplement-guard.mjs';
import { getCollection } from '../econagent/Program/core/economic-readonly.mjs';
import { BASE, creds, kontrollerAftale } from './economic.mjs';
import { IMPORT } from './kontrol.mjs';

const clean = v => String(v ?? '').trim();
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const digest = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
export const historikFil = (stier, aftale) => path.join(stier.aftaleMappe, `ImportHistorik-${aftale}.json`);

// Læser ImportHistorik (version 2). Kontrollen er en forenklet udgave af EconAgents loadImportHistory:
// aftale, format, grupper og hver posterings fingerprint (EconAgents fingerprintRow). Ugyldige filer giver STOP; filen ændres aldrig.
export function laesHistorik(fil, aftale) {
  let h;
  try { h = JSON.parse(fs.readFileSync(fil, 'utf8').replace(/^﻿/, '')); }
  catch { throw new Error(`Ugyldig eller utilgængelig ${path.basename(fil)}. Filen bevares.`); }
  if (!object(h) || clean(h.agreement) !== String(aftale) || !object(h.entries) || !Array.isArray(h.imports)) throw new Error('ImportHistorik har forkert aftale eller format. Filen bevares.');
  if (h.version === 1) throw new Error('ImportHistorik er i det gamle format (version 1) og skal afklares i EconAgent ([5] → [2] Historik), før Convert kan bruge den.');
  if (h.version !== 2 || !object(h.groups) || !Object.hasOwn(h, 'pending') || typeof h.legacyReviewRequired !== 'boolean') throw new Error('Ukendt/ugyldig ImportHistorik-version. Filen bevares.');
  const refs = new Map();
  for (const [id, g] of Object.entries(h.groups)) {
    if (!object(g) || g.id !== id || !digest(g.fingerprint) || !Array.isArray(g.rowFingerprints) || g.rowFingerprints.length < 1) throw new Error(`ImportHistorik: gruppe ${id} er ugyldig. Filen bevares.`);
    for (const fp of g.rowFingerprints) { if (!digest(fp) || !object(h.entries[fp])) throw new Error('ImportHistorik mangler en registreret postering. Filen bevares.'); refs.set(fp, (refs.get(fp) || 0) + 1); }
  }
  for (const [fp, e] of Object.entries(h.entries)) {
    if (!digest(fp) || !object(e) || !object(e.row) || !Number.isInteger(e.count) || e.count < 1 || e.count !== refs.get(fp) || fingerprintRow(e.row) !== fp) throw new Error('En postering i ImportHistorik er ugyldig. Filen bevares.');
  }
  if (h.pending !== null && (!object(h.pending) || !Array.isArray(h.pending.rows) || !h.pending.rows.length)) throw new Error('Det uafklarede importforsøg i ImportHistorik er ugyldigt. Filen bevares.');
  return h;
}

// Kopiér EconAgents ImportHistorik for aftalen én gang. Overskriver aldrig. Kontrolleres før kopiering.
export function kopierHistorikFraEconAgent(econagentMappe, aftale, stier) {
  const rod = clean(econagentMappe);
  if (!rod) throw new Error('EconAgent-mappen er ikke angivet. Angiv den på forsiden (Hent adgang fra EconAgent).');
  const kandidater = [path.join(rod, 'AgentData', String(aftale), `ImportHistorik-${aftale}.json`), path.join(rod, String(aftale), `ImportHistorik-${aftale}.json`)];
  const kilde = kandidater.find(f => fs.existsSync(f));
  if (!kilde) throw new Error(`EconAgent har ingen ImportHistorik for aftale ${aftale}. Søgt i: ${kandidater.join(' | ')}`);
  const maal = historikFil(stier, aftale);
  if (fs.existsSync(maal)) throw new Error(`Convert har allerede en ImportHistorik for aftalen (${maal}). Den overskrives ikke.`);
  const h = laesHistorik(kilde, aftale);
  fs.copyFileSync(kilde, maal, fs.constants.COPYFILE_EXCL);
  return { kilde, maal, importer: h.imports.length, grupper: Object.keys(h.groups).length, uafklaret: !!h.pending };
}

// Hvilke rækker kontrolleres: et uafklaret forsøg, ellers den seneste import med rækker (som EconAgent)
export function kontrolraekker(h) {
  if (h.pending) return { rows: h.pending.rows, kilde: 'uafklaret importforsøg' };
  const last = [...h.imports].reverse().find(x => x.rowCount > 0 && x.groupIds);
  if (!last) throw new Error('Ingen verificeret importplan findes i ImportHistorik.');
  const rows = last.groupIds.filter(id => h.groups[id]).flatMap(id => h.groups[id].rowFingerprints.map(fp => h.entries[fp].row));
  if (!rows.length) throw new Error('Den seneste import er tilbagekaldt. Der er ingen aktiv importplan at kontrollere.');
  return { rows, kilde: `seneste import${last.at ? ' ' + String(last.at).slice(0, 10) : ''}` };
}

export async function efterkontrol(aftale, stier, { api } = {}) {
  const fil = historikFil(stier, aftale);
  if (!fs.existsSync(fil)) throw new Error('Convert har ingen ImportHistorik for aftalen endnu. Kopiér den fra EconAgent først.');
  const h = laesHistorik(fil, aftale);
  const c = creds(aftale);
  const self = await kontrollerAftale(aftale, c);
  const hent = api || (sti => getCollection({ baseUrl: BASE(), path: sti, appSecretToken: c.app, agreementGrantToken: c.grant }));
  const kladder = (await hent('/journals')).filter(j => clean(j.name) === IMPORT.kladdenavn);
  if (kladder.length !== 1) throw new Error(`Kassekladden '${IMPORT.kladdenavn}' skal findes præcis én gang (fundet ${kladder.length}).`);
  if (h.pending && String(h.pending.meta?.journalNumber ?? '') && String(h.pending.meta.journalNumber) !== String(kladder[0].journalNumber)) throw new Error('Kladden afviger fra det uafklarede importforsøg i ImportHistorik.');
  const entries = await hent(`/journals/${kladder[0].journalNumber}/entries`);

  const { rows, kilde } = kontrolraekker(h);
  const kontrolleret = new Set(rows.map(r => r.sourceGroupId));
  const tolerated = Object.entries(h.groups).filter(([id]) => !kontrolleret.has(id)).flatMap(([, g]) => g.rowFingerprints.map(fp => h.entries[fp].row));
  assertDkkEntries(entries);
  const foer = h.pending?.meta?.verifiedBeforeRows || [];
  const check = foer.length ? verifyJournalEntries([...foer, ...rows], entries) : verifyJournalEntries(rows, entries, { tolerated });

  const resultat = {
    aftale: String(aftale), firmanavn: clean(self.company?.name),
    kladde: { navn: IMPORT.kladdenavn, nummer: kladder[0].journalNumber },
    kontrolleret: kilde, uafklaret: !!h.pending, ...check,
    konklusion: check.ok
      ? `Kladden svarer til importplanen (${check.expectedRows} linjer${check.toleratedRows ? `, ${check.toleratedRows} fra tidligere registrerede importer` : ''}).`
      : `EFTERKONTROL STOP: forventet ${check.expectedRows}, fundet ${check.actualRows} (heraf ${check.toleratedRows} fra tidligere importer), mangler ${check.missing}, ekstra ${check.extra}.`,
    laest: new Date().toISOString(),
  };
  const mappe = path.join(stier.work, 'kontrol');
  fs.mkdirSync(mappe, { recursive: true });
  const logFil = path.join(mappe, `efterkontrol-${resultat.laest.replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(logFil, JSON.stringify(resultat, null, 2));
  return { ...resultat, logFil };
}
