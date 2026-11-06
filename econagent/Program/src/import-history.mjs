import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ensureAgreementData } from './agent-data.mjs';
import { acquireLock, readJsonStrict, writeJsonDurably } from './durable-store.mjs';
const clean=v=>String(v??'').trim();
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v),'utf8').digest('hex');
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export function fingerprintRow(r) {
  if (!Number.isFinite(Number(r.amount)) || !Number.isFinite(Number(r.amountForeign??r.amount))) throw new Error('Ugyldigt beløb i importhistorik.');
  const fields=[r.type,r.isoDate,r.voucher,r.account,Number(r.amount).toFixed(2),Number(r.amountForeign??r.amount).toFixed(2),r.currency||'DKK',r.invoice||'',r.text||'',r.side||'',r.party||'',r.sourceAccount||'',r.physicalRef||''];
  // v2.1.0: momsfelter indgår kun, når de findes. Netto-rækker får uændret fingerprint.
  if(clean(r.vatCode)||clean(r.vatRole))fields.push(`moms:${clean(r.vatCode)}|${clean(r.vatRole)}|${clean(r.sourceVatCode)}`);
  return hash(fields.map(clean));
}
export function loadImportHistory(root,agreement) {
  const {historyFile}=ensureAgreementData(root,agreement), h=readJsonStrict(historyFile);
  if (!object(h)||clean(h.agreement)!==String(agreement) || !object(h.entries) || !Array.isArray(h.imports)) throw new Error('ImportHistorik har forkert aftale eller format. Filen bevares.');
  if (h.version===1) {
    if (Object.keys(h.entries).length || h.imports.length) return {...h,version:2,source:null,groups:{},pending:null,legacyReviewRequired:true,legacyEntries:h.entries,entries:{}};
    return {...h,version:2,source:null,groups:{},pending:null,legacyReviewRequired:true};
  }
  if (h.version!==2 || !object(h.groups) || !Object.hasOwn(h,'pending') || typeof h.legacyReviewRequired!=='boolean') throw new Error('Ukendt/ugyldig ImportHistorik-version. Den bliver ikke nulstillet.');
  // v2.1.6: antal importerede linjer pr. gruppe kan afvige fra antal kildelinjer i bruttotilstand
  // (momslinjer udelades, evt. afrundingslinje). Kildeindholdet kontrolleres stadig via rowHashes.
  const references=new Map();
  for (const [id,g] of Object.entries(h.groups)) {
    if (!object(g)||g.id!==id || !digest(g.fingerprint) || !Array.isArray(g.rowFingerprints) || !Array.isArray(g.dates) || !Array.isArray(g.rowHashes) || !Number.isInteger(g.sourceRows) || g.sourceRows<1 || g.rowHashes.length!==g.sourceRows || g.rowFingerprints.length<1 || !g.rowHashes.every(digest) || hash([...g.rowHashes].sort())!==g.fingerprint) throw new Error('En bilagsgruppe i ImportHistorik er ugyldig.');
    for(const fp of g.rowFingerprints){if(!digest(fp)||!object(h.entries[fp]))throw new Error('ImportHistorik mangler en registreret postering. Filen bevares.');references.set(fp,(references.get(fp)||0)+1);}
  }
  for(const [fp,e] of Object.entries(h.entries))if(!digest(fp)||!object(e)||!object(e.row)||!Number.isInteger(e.count)||e.count<1||e.count!==references.get(fp)||fingerprintRow(e.row)!==fp)throw new Error('En postering i ImportHistorik er ugyldig. Filen bevares.');
  if(Object.hasOwn(h,'withdrawals')&&!Array.isArray(h.withdrawals))throw new Error('ImportHistorik: tilbagekaldelser har forkert format. Filen bevares.');
  if(h.pending!==null){const p=h.pending;if(!object(p)||!p.attemptId||!object(p.meta)||!object(p.sourceGroups)||!p.source?.id||!Array.isArray(p.rows)||!p.rows.length||p.rows.some(r=>!p.sourceGroups[r.sourceGroupId]||!digest(fingerprintRow(r))))throw new Error('Det uafklarede importforsøg i ImportHistorik er ugyldigt. Filen bevares.');}
  return h;
}
export function validateSourceScope(root,agreement,source) {
  if (!source?.id || source.system!=='Uniconta') throw new Error('Stabil kildevirksomhed mangler.');
  const h=loadImportHistory(root,agreement);
  if (h.source && (h.source.id!==source.id || h.source.system!==source.system)) throw new Error(`KILDESTOP: Aftale ${agreement} er knyttet til Uniconta ${h.source.name} (${h.source.id}), men input er ${source.name} (${source.id}). Vælg en anden aftale; eksisterende mappings/historik bevares.`);
  return h;
}
export function bindSourceScope(root,agreement,source) {
  const h=validateSourceScope(root,agreement,source);
  if(!h.source)mutate(root,agreement,current=>{if(current.source && current.source.id!==source.id)throw new Error('Kilden blev ændret under opstart.');current.source ||= source;});
}
function rowGroups(rows) {
  const groups=new Map();
  for (const r of rows) {
    if (!r.sourceGroupId) throw new Error('Posteringen mangler stabil Uniconta-bilagsgruppe.');
    if (!groups.has(r.sourceGroupId)) groups.set(r.sourceGroupId,[]);
    groups.get(r.sourceGroupId).push(r);
  }
  return groups;
}
function sameArray(a,b) {return JSON.stringify([...a].sort())===JSON.stringify([...b].sort());}
export function inspectImportHistory(root,agreement,conversion) {
  const h=validateSourceScope(root,agreement,conversion.sourceCompany), problems=[];
  const source=conversion.sourceSnapshots;
  if (!source?.groups || !source.coverage) throw new Error('Kildesnapshots mangler til historikkontrol.');
  for (const [id,old] of Object.entries(h.groups)) {
    const current=source.groups[id];
    if (current && current.fingerprint!==old.fingerprint) problems.push({id,reason:'ÆNDRET KILDEGRUPPE',voucher:old.voucher,dates:old.dates,oldFingerprint:old.fingerprint,newFingerprint:current.fingerprint,previousRows:old.sourceRows,currentRows:current.sourceRows});
    if (!current && (old.dates.some(d=>d>=source.coverage.from&&d<=source.coverage.to) || Object.values(source.groups).some(g=>g.posting===old.posting))) problems.push({id,reason:'TIDLIGERE GRUPPE MANGLER/ER OMNUMMERERET I EKSPORTEN',voucher:old.voucher,dates:old.dates});
  }
  let skippedRows=0,skippedGroups=0,otherModeGroups=0,otherModeRows=0; const keep=[];
  // v2.3.0: grupper, der er importeret i den anden momstilstand, genkendes, når den
  // anden tilstands konvertering af SAMME kildegruppe matcher historikken præcist.
  const altGroups=conversion.alternateRows?rowGroups(conversion.alternateRows):new Map();
  for (const [id,rows] of rowGroups(conversion.rows)) {
    const snapshot=source.groups[id]; if(!snapshot)throw new Error('Kildegruppe mangler i snapshot.');
    const period=conversion.summary.period||{};
    if (snapshot.dates.some(d=>(period.from&&d<period.from)||(period.to&&d>period.to))) problems.push({id,reason:'PERIODEFILTER DELER EN UNICONTA-BILAGSGRUPPE',voucher:snapshot.voucher,dates:snapshot.dates});
    const old=h.groups[id];
    if (old) {
      if (sameArray(old.rowFingerprints,rows.map(fingerprintRow))) {skippedRows+=rows.length;skippedGroups++;}
      else if (altGroups.has(id) && old.fingerprint===snapshot.fingerprint && sameArray(old.rowFingerprints,altGroups.get(id).map(fingerprintRow))) {skippedRows+=rows.length;skippedGroups++;otherModeGroups++;otherModeRows+=rows.length;}
      else problems.push({id,reason:'TIDLIGERE IMPORTERET GRUPPE ELLER MAPPING ER ÆNDRET/DELVIST VALGT',voucher:old.voucher,dates:old.dates});
    } else keep.push(...rows);
  }
  const blockers=[];
  if(h.pending)blockers.push('UAFKLARET IMPORTFORSØG: Kør [5] VÆRKTØJER -> [1] Efterkontrol før ny import.');
  if(h.legacyReviewRequired)blockers.push('GAMMEL IMPORTHISTORIK SKAL AFKLARES: Vælg [5] VÆRKTØJER -> [2] Historik før første import.');
  if(problems.length)blockers.push(`${problems.length} historikforskel(le). Ingen automatisk genimport.`);
  const p=ensureAgreementData(root,agreement);
  const reportFile=path.join(p.diagnosticsDir,'importhistorik-kontrol.json');
  writeJsonDurably(reportFile,{agreement,source:conversion.sourceCompany,checkedAt:new Date().toISOString(),blockers,problems,skippedRows,skippedGroups,otherModeGroups,otherModeMode:conversion.alternateMode||null,remainingRows:keep.length});
  return {history:h,keep,skippedRows,skippedGroups,otherModeGroups,otherModeRows,otherModeMode:conversion.alternateMode||null,problems,blockers,reportFile,historyFile:p.historyFile};
}
function recompute(conversion) {
  const rows=conversion.rows,s={...conversion.summary};
  s.convertedRows=rows.length;
  for(const [key,type] of [['financeRows','Finansbilag'],['manualCustomerInvoices','Manuel kundefaktura'],['customerPayments','Kundeindbetaling'],['supplierInvoices','Leverandørfaktura'],['supplierPayments','Leverandørbetaling']])s[key]=rows.filter(r=>r.type===type).length;
  s.debit=rows.reduce((a,r)=>a+Math.max(0,Number(r.amount)),0);s.credit=rows.reduce((a,r)=>a+Math.max(0,-Number(r.amount)),0);
  s.years=[...new Set(rows.map(r=>Number(r.isoDate.slice(0,4))))].sort();
  s.financeAccounts=[...new Set(rows.filter(r=>r.type==='Finansbilag').map(r=>String(r.account)))].sort((a,b)=>Number(a)-Number(b));
  s.matchedReskontroRows=rows.filter(r=>r.type!=='Finansbilag').length;
  const customers=new Set(rows.filter(r=>r.type==='Manuel kundefaktura'||r.type==='Kundeindbetaling').map(r=>r.party));
  const suppliers=new Set(rows.filter(r=>r.type==='Leverandørfaktura'||r.type==='Leverandørbetaling').map(r=>r.party));
  conversion.customerRows=conversion.customerRows.filter(r=>customers.has(r.SourceNumber));
  conversion.supplierRows=conversion.supplierRows.filter(r=>suppliers.has(r.SourceNumber));
  conversion.matchAudit=conversion.matchAudit.filter(r=>rows.some(x=>x.sourceRow===r.sourceRow));
  s.debtorCount=conversion.customerRows.length;s.creditorCount=conversion.supplierRows.length;
  return s;
}
export function removePreviouslyImportedVoucherGroups(root,agreement,conversion) {
  const check=inspectImportHistory(root,agreement,conversion);
  if(check.blockers.length)throw new Error(`IMPORTHISTORIK STOP: ${check.blockers.join(' ')} Rapport: ${check.reportFile}`);
  conversion.rows=check.keep;conversion.summary=recompute(conversion);
  conversion.summary.skippedHistoryRows=check.skippedRows;conversion.summary.skippedHistoryGroups=check.skippedGroups;conversion.summary.skippedOtherModeGroups=check.otherModeGroups;
  if(Math.abs(conversion.summary.debit-conversion.summary.credit)>0.01)throw new Error('De nye, ikke tidligere importerede grupper balancerer ikke. Ingen import.');
  return {...check,remainingRows:conversion.rows.length};
}
function mutate(root,agreement,fn) {
  const {historyFile}=ensureAgreementData(root,agreement),release=acquireLock(historyFile);
  try{const h=loadImportHistory(root,agreement);const result=fn(h);writeJsonDurably(historyFile,h);return result??historyFile;}finally{release();}
}
export function beginImportAttempt(root,agreement,conversion,meta={}) {
  if(!conversion.rows.length)throw new Error('En tom importplan kan ikke registreres.');
  const check=inspectImportHistory(root,agreement,conversion);if(check.blockers.length)throw new Error(check.blockers.join(' '));
  if(check.skippedRows)throw new Error('Importplanen indeholder allerede registrerede poster. Kør kontrollen igen før import.');
  return mutate(root,agreement,h=>{
    if(h.pending)throw new Error('Et importforsøg er allerede startet.');
    const ids=new Set(conversion.rows.map(r=>r.sourceGroupId));
    if(h.legacyReviewRequired||[...ids].some(id=>h.groups[id]))throw new Error('Historikken blev ændret under importforberedelsen. Ingen import er startet.');
    const attempt={attemptId:crypto.randomUUID(),startedAt:new Date().toISOString(),source:conversion.sourceCompany,rows:conversion.rows,sourceGroups:Object.fromEntries([...ids].map(id=>[id,conversion.sourceSnapshots.groups[id]])),meta};
    h.source ||= conversion.sourceCompany;h.pending=attempt;return attempt;
  });
}
function appendVerified(h,rows,sourceGroups,source,meta) {
  const now=new Date().toISOString(), groups=rowGroups(rows);
  for(const [id,groupRows] of groups){
    const snapshot=sourceGroups[id];if(!snapshot)throw new Error('Kildesnapshot mangler ved historikregistrering.');
    const fingerprints=groupRows.map(fingerprintRow).sort(),old=h.groups[id];
    if(old && (old.fingerprint!==snapshot.fingerprint || !sameArray(old.rowFingerprints,fingerprints)))throw new Error('Eksisterende importhistorik må ikke overskrives med ændrede data.');
    if(old)continue;
    h.groups[id]={...snapshot,rowFingerprints:fingerprints,importedAt:now};
    for(const r of groupRows){const fp=fingerprintRow(r);const e=h.entries[fp] ||= {count:0,importedAt:now,row:r};e.count++;}
  }
  h.source ||= source;h.legacyReviewRequired=false;
  h.imports.push({importedAt:now,rowCount:rows.length,runId:process.env.ECONAGENT_RUN_ID||'',...meta,groupIds:[...groups.keys()]});
}
export function recordImportedRows(root,agreement,rows,meta={}) {
  if(meta.verified!==true)throw new Error('ImportHistorik må kun registreres efter verificeret import.');
  return mutate(root,agreement,h=>{
    if(!h.pending)throw new Error('Importforsøgets permanente plan mangler. Historik opdateres ikke.');
    const pending=h.pending;
    if(!sameArray(rows.map(fingerprintRow),pending.rows.map(fingerprintRow)))throw new Error('Verificerede poster afviger fra den gemte importplan.');
    appendVerified(h,pending.rows,pending.sourceGroups,pending.source,{...pending.meta,...meta,attemptId:pending.attemptId});h.pending=null;
  });
}
export function adoptVerifiedBaseline(root,agreement,conversion,meta={}) {
  if(meta.verified!==true && meta.manuallyConfirmed!==true)throw new Error('Den tidligere import skal verificeres eller udtrykkeligt bekræftes.');
  if(!conversion.rows.length)throw new Error('Den valgte kildeperiode indeholder ingen poster til registrering.');
  const check=inspectImportHistory(root,agreement,conversion);
  if(check.problems.length || check.history.pending)throw new Error('Historikforskel/uafklaret import: baseline kan ikke registreres.');
  return mutate(root,agreement,h=>appendVerified(h,conversion.rows,conversion.sourceSnapshots.groups,conversion.sourceCompany,{...meta,method:meta.verified?'API VERIFICERET BASELINE':'MANUELT BEKRÆFTET BASELINE'}));
}
export function confirmNoLegacyImports(root,agreement,source,{confirmed=false}={}) {
  if(!confirmed)throw new Error('Udtrykkelig bekræftelse mangler.');
  validateSourceScope(root,agreement,source);
  return mutate(root,agreement,h=>{
    if(h.pending || Object.keys(h.groups).length || Object.keys(h.entries).length || h.legacyEntries && Object.keys(h.legacyEntries).length)throw new Error('Eksisterende posteringer/forsøg må ikke nulstilles.');
    h.source ||= source;h.legacyReviewRequired=false;
    h.imports.push({at:new Date().toISOString(),method:'BEKRÆFTET INGEN TIDLIGERE IMPORT',rowCount:0});
  });
}
export function cancelEmptyPendingAttempt(root,agreement,{verifiedEmpty=false,journalNumber}={}) {
  if(!verifiedEmpty)throw new Error('Kladden skal være verificeret tom før et forsøg annulleres.');
  return mutate(root,agreement,h=>{
    if(!h.pending || String(h.pending.meta.journalNumber)!==String(journalNumber))throw new Error('Aftale/kladde matcher ikke det uafklarede forsøg.');
    h.imports.push({at:new Date().toISOString(),method:'FORSØG ANNULLERET EFTER TOM KLADDE',attemptId:h.pending.attemptId,rowCount:0});h.pending=null;
  });
}

// v2.1.0: Kontrolleret tilbagekaldelse af en importeret periode.
// Bruges når registrerede kladdelinjer er fjernet manuelt i e-conomic (fx for at
// genimportere med momskoder). Agenten sletter aldrig selv i e-conomic.
// journalEntries: [{journalNumber,name,entries}] for ALLE kassekladder i aftalen.
// bookedEntries: bogførte posteringer for de berørte regnskabsår.
export function planPeriodWithdrawal(h,{from,to,journalEntries,bookedEntries,signature}){
  if(!from)throw new Error('Tilbagekaldelse kræver en fra-dato.');
  if(to&&from>to)throw new Error('Fra-dato ligger efter til-dato.');
  if(h.pending)throw new Error('Et uafklaret importforsøg skal afklares med [5] VÆRKTØJER -> [1] Efterkontrol først.');
  const inside=d=>d>=from&&(!to||d<=to);
  const selected=[],partial=[];
  for(const [id,g] of Object.entries(h.groups)){
    const n=g.dates.filter(inside).length;
    if(n===g.dates.length)selected.push(id);else if(n)partial.push(id);
  }
  const problems=[];
  if(partial.length)problems.push(`${partial.length} registrerede bilagsgrupper ligger delvist i perioden. Vælg en periode, der ikke deler en Uniconta-bilagsgruppe.`);
  if(!selected.length)problems.push('Ingen registrerede bilagsgrupper ligger i den valgte periode.');
  const rowsOf=ids=>ids.flatMap(id=>h.groups[id].rowFingerprints.map(fp=>h.entries[fp].row));
  const selectedSet=new Set(selected);
  const withdrawRows=rowsOf(selected),keepRows=rowsOf(Object.keys(h.groups).filter(id=>!selectedSet.has(id)));
  const count=(list,sig)=>{const m=new Map();for(const x of list){const k=sig(x);m.set(k,(m.get(k)||0)+1);}return m;};
  const actual=count(journalEntries.flatMap(j=>j.entries),e=>signature.actual(e));
  const stillPresent=[];for(const [k,n] of count(withdrawRows,r=>signature.expected(r)))if(actual.get(k))stillPresent.push({signature:k,expected:n,found:actual.get(k)});
  const keepMissing=[];for(const [k,n] of count(keepRows,r=>signature.expected(r)))if((actual.get(k)||0)<n)keepMissing.push({signature:k,expected:n,found:actual.get(k)||0});
  if(stillPresent.length)problems.push(`${stillPresent.length} af periodens registrerede linjer findes stadig i en kassekladde. Slet dem manuelt i e-conomic først.`);
  if(keepMissing.length)problems.push(`${keepMissing.length} registrerede linjer UDEN FOR perioden findes ikke længere i nogen kassekladde. Er der slettet for meget, eller er de bogført? Ingen tilbagekaldelse.`);
  const vouchers=new Set(withdrawRows.map(r=>String(r.voucher)));
  const booked=bookedEntries.filter(e=>inside(String(e.date||'').slice(0,10))&&vouchers.has(String(e.voucher?.voucherNumber??e.voucherNumber??'')));
  if(booked.length)problems.push(`${booked.length} bogførte posteringer i perioden har samme bilagsnumre. Bogførte linjer kan ikke tilbagekaldes.`);
  return {from,to:to||null,selected,partial,withdrawRows:withdrawRows.length,keepRows:keepRows.length,stillPresent,keepMissing,booked:booked.length,problems,ok:!problems.length};
}
export function withdrawImportedPeriod(root,agreement,{from,to,journalEntries,bookedEntries,signature,meta={}}){
  return mutate(root,agreement,h=>{
    const plan=planPeriodWithdrawal(h,{from,to,journalEntries,bookedEntries,signature});
    if(!plan.ok)throw new Error(`TILBAGEKALDELSE STOP: ${plan.problems.join(' ')}`);
    const now=new Date().toISOString(),groups={},entries={};
    for(const id of plan.selected){
      const g=h.groups[id];groups[id]=g;
      for(const fp of g.rowFingerprints){
        const e=h.entries[fp];entries[fp]=entries[fp]||{count:0,row:e.row,importedAt:e.importedAt};entries[fp].count++;
        e.count--;if(e.count===0)delete h.entries[fp];
      }
      delete h.groups[id];
    }
    h.withdrawals ||= [];
    h.withdrawals.push({at:now,method:'API VERIFICERET TILBAGEKALDELSE',period:{from:plan.from,to:plan.to},groupCount:plan.selected.length,rowCount:plan.withdrawRows,journalsChecked:journalEntries.map(j=>({journalNumber:j.journalNumber,name:j.name,entries:j.entries.length})),...meta,groups,entries});
    h.imports.push({at:now,method:'TILBAGEKALDT PERIODE',rowCount:0,withdrawnRows:plan.withdrawRows,withdrawnGroups:plan.selected.length,period:{from:plan.from,to:plan.to}});
    return plan;
  });
}
