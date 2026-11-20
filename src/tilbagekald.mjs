// GRAY Convert – nulstil (tilbagekald) en importeret periode (v0.9.9).
// Genindfører EconAgents kontrollerede tilbagekaldelse (uniconta-import.mjs --withdraw-period, import-history.mjs
// planPeriodWithdrawal/withdrawImportedPeriod – brugt uændret). Convert sletter aldrig i e-conomic:
// kladdelinjerne slettes manuelt i e-conomic først. Derefter kontrolleres via API, at
//  - ingen af periodens linjer står i en kassekladde,
//  - intet i perioden er bogført på de samme bilagsnumre,
//  - alle andre registrerede linjer stadig findes – i en kassekladde ELLER som bogførte posteringer (Converts udvidelse:
//    EconAgent stoppede, når tidligere importer var bogført),
//  - perioden ikke deler en Uniconta-bilagsgruppe.
// Kun da markeres perioden som tilbagekaldt i ImportHistorik (bevares under "withdrawals") – i en sandkasse og lagt
// tilbage hos kunden med publishFile efter kontrol af, at originalen er uændret.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { planPeriodWithdrawal, withdrawImportedPeriod } from '../econagent/Program/src/import-history.mjs';
import { expectedSignature, actualSignature } from '../econagent/Program/src/journal-verification.mjs';
import { publishFile } from '../econagent/Program/src/durable-store.mjs';
import { getCollection } from '../econagent/Program/core/economic-readonly.mjs';
import { BASE, creds, kontrollerAftale } from './economic.mjs';
import { historikFil, laesHistorik } from './efterkontrol.mjs';
import { lavSandkasse } from './proeve.mjs';

const signature = { expected: r => expectedSignature(r, false), actual: e => actualSignature(e, false) };
const dag = v => String(v ?? '').slice(0, 10);
const sha = v => crypto.createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex');

// Periode for konverteringen; "hele filen" = første til sidste registrerede dato
function periodeFor(h, konv) {
  const datoer = Object.values(h.groups).flatMap(g => g.dates).sort();
  const from = dag(konv.fra) || datoer[0] || '';
  const to = dag(konv.til) || null;
  if (!from) throw new Error('ImportHistorik har ingen registrerede linjer. Der er intet at nulstille.');
  return { from, to };
}

async function laesEconomic(aftale, h, { from, to }, hent) {
  if (!hent) {
    const c = creds(aftale);
    await kontrollerAftale(aftale, c);
    hent = sti => getCollection({ baseUrl: BASE(), path: sti, appSecretToken: c.app, agreementGrantToken: c.grant });
  }
  const journals = await hent('/journals');
  const journalEntries = [];
  for (const j of journals) journalEntries.push({ journalNumber: j.journalNumber, name: j.name, entries: await hent(`/journals/${j.journalNumber}/entries`) });
  // Bogførte posteringer for alle regnskabsår, der rører periode eller historikkens datoer
  const alle = Object.values(h.groups).flatMap(g => g.dates).concat([from, to].filter(Boolean)).sort();
  const lo = alle[0], hi = alle[alle.length - 1];
  const years = (await hent('/accounting-years')).filter(y => dag(y.toDate || '9999') >= lo && dag(y.fromDate || '0000') <= hi);
  const booked = [];
  for (const y of years) { const sti = y.self ? new URL(y.self).pathname : `/accounting-years/${encodeURIComponent(String(y.year))}`; booked.push(...await hent(`${sti}/entries`)); }
  const inside = d => d >= from && (!to || d <= to);
  // Bogførte linjer uden for perioden tæller som "findes stadig" (som en ekstra, kun-læst "kladde")
  const bogfoertUdenfor = booked.filter(e => !inside(dag(e.date)));
  return { journalEntries, bookedEntries: booked, planJournals: [...journalEntries, { journalNumber: 0, name: 'Bogførte posteringer (uden for perioden)', entries: bogfoertUdenfor }], years: years.map(y => y.year) };
}

export async function forberedTilbagekald(aftale, stier, konv, { hent = null } = {}) {
  if (!konv?.status?.import) throw new Error('Konverteringen er ikke importeret. Der er intet at nulstille.');
  const fil = historikFil(stier, aftale);
  if (!fs.existsSync(fil)) throw new Error('Aftalen har ingen ImportHistorik.');
  const h = laesHistorik(fil, aftale);
  if (h.pending) throw new Error('Der er et uafklaret importforsøg i ImportHistorik. Afklar det med "Efterkontrol af kladde", før en import kan nulstilles.');
  const periode = periodeFor(h, konv);
  const e = await laesEconomic(aftale, h, periode, hent);
  const plan = planPeriodWithdrawal(h, { ...periode, journalEntries: e.planJournals, bookedEntries: e.bookedEntries, signature });
  const historikSha = sha(fs.readFileSync(fil));
  const planHash = sha({ aftale, konv: konv.id, periode, selected: plan.selected, historikSha });
  return {
    ok: plan.ok, periode, problemer: plan.problems, grupper: plan.selected.length, linjer: plan.withdrawRows, oevrigeLinjer: plan.keepRows,
    kladder: e.journalEntries.map(j => ({ nummer: j.journalNumber, navn: j.name, linjer: j.entries.length })), regnskabsaar: e.years, planHash: plan.ok ? planHash : null,
  };
}

export async function udfoerTilbagekald(aftale, stier, konv, { planHash, bekraeftelse, bruger = null, hent = null } = {}) {
  if (String(bekraeftelse ?? '').trim() !== String(aftale)) throw new Error('Skriv aftalenummeret for at bekræfte. Intet er ændret.');
  const f = await forberedTilbagekald(aftale, stier, konv, { hent });
  if (!f.ok) throw new Error(`Nulstilling stoppet: ${f.problemer.join(' ')}`);
  if (!planHash || f.planHash !== planHash) throw new Error('Kladden, historikken eller e-conomic er ændret siden kontrollen. Tryk "Kontrollér" igen. Intet er ændret.');
  const sk = lavSandkasse(aftale, stier, 'tilbagekald');
  const h = laesHistorik(historikFil(stier, aftale), aftale);
  const e = await laesEconomic(aftale, h, f.periode, hent);
  withdrawImportedPeriod(sk.sandkasse, aftale, { ...f.periode, journalEntries: e.planJournals, bookedEntries: e.bookedEntries, signature, meta: { kilde: 'GRAY Convert', bruger, konvertering: konv.id } });
  const ny = path.join(sk.agentData, `ImportHistorik-${aftale}.json`);
  laesHistorik(ny, aftale); // kontrol af den nye fil før den lægges hos kunden
  const tmp = `${historikFil(stier, aftale)}.convert-${process.pid}.tmp`;
  fs.copyFileSync(ny, tmp);
  try { publishFile(tmp, historikFil(stier, aftale), sk.foer.historik); } finally { if (fs.existsSync(tmp)) fs.rmSync(tmp, { force: true }); }
  fs.writeFileSync(path.join(sk.sandkasse, 'tilbagekald.json'), JSON.stringify({ aftale, konvertering: konv.id, bruger, ...f, tid: new Date().toISOString() }, null, 2));
  return { ...f, mappe: sk.sandkasse };
}
