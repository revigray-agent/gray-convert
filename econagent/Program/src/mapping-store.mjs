// ECONAGENT F9 - valideret konvertering
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { ensureAgreementData } from './agent-data.mjs';
import { readXlsx, readXlsxRows } from './xlsx-read.mjs';
import { acquireLock, fileDigest, publishFile } from './durable-store.mjs';
import { paymentSourceSignature, accountTypeSuggestion } from './masterdata-export.mjs';
const clean = v => String(v ?? '').trim();
const today = () => new Date().toISOString().slice(0,10);
const tail = ['MappingKilde','Status','Sidst ændret','Bemærkning'];
export const MAPPING_SCHEMA = {
  Moms: ['Kildeværdi','Kildebeskrivelse','EconomicVærdi','EconomicBeskrivelse',...tail],
  Betaling: ['UnicontaKode','UnicontaNavn','EconomicNr','EconomicNavn',...tail,'UnicontaMetode','UnicontaDage','UnicontaUltimoMaaned','MappingSignatur','EconomicType','EconomicDage','Aftale'],
  'Leverandører': ['UnicontaNr','Navn','EconomicNr',...tail,'Gruppe','Samlekonto','Betaling','Momszone','Moms','CVR','Adresse','Adresse2','Postnr','By','Land','Email','Telefon','Mobil','Valuta','Kontaktperson','Betalingstype','BetalingsID'],
  Debitorer: ['UnicontaNr','Navn','EconomicNr',...tail,'Gruppe','Samlekonto','Betaling','Momszone','Moms','CVR','Adresse','Adresse2','Postnr','By','Land','Email','Telefon','Mobil','Valuta','Kontaktperson'],
  Konti: ['UnicontaKonto','Kontonavn','EconomicKonto',...tail,'UnicontaKontotype','EconomicKontotype','UnicontaMoms','Sum','PrimoKonto','Valuta'],
  'Nøgletal': ['EconomicKonto','Kontonavn','Nøgletalskode','Nøgletalsnavn',...tail],
  Andet: ['Type','Kildeværdi','EconomicVærdi',...tail,'Kildenøgle','Kildebeskrivelse'],
  Kontaktpersoner: ['Kildenøgle','Side','UnicontaNr','Navn','Email','Telefon','Titel','EconomicNr',...tail]
};
function number(v) { const s=clean(v); return /^\d{1,9}$/.test(s) && BigInt(s)>0n ? BigInt(s).toString() : ''; }
export function readMappingSheet(root, agreement, sheet) {
  const {mappingFile}=ensureAgreementData(root,agreement);
  return readXlsxRows(mappingFile,sheet);
}
function validateKeys(rows, key, sheet) {
  const keys = new Set();
  for (const row of rows) {
    const k=clean(row[key]); if (!k) continue;
    if (keys.has(k)) throw new Error(`Dubleret nøgle '${k}' i MappingKilde/${sheet}. Ret filen før videre kørsel.`);
    keys.add(k);
  }
}
export function mergeMappingRows(existing, incoming, keyColumn, mode='fill') {
  validateKeys(existing,keyColumn,'eksisterende'); validateKeys(incoming,keyColumn,'nye');
  const out=existing.map(r=>({...r})); const byKey=new Map(out.map(r=>[clean(r[keyColumn]),r]));
  for (const row of incoming) {
    const key=clean(row[keyColumn]); if (!key) continue;
    let target=byKey.get(key);
    if (!target) { target={}; out.push(target); byKey.set(key,target); }
    for (const [k,v] of Object.entries(row)) if (mode==='manual' || !clean(target[k])) target[k]=String(v??'');
  }
  return out;
}
export function applyMappingOperations(root, agreement, operations, {editor}={}) {
  operations=operations.filter(o=>o.rows?.length || o.ensureSchema);
  if (!operations.length) return;
  const p=ensureAgreementData(root,agreement), release=acquireLock(p.mappingFile);
  const tmp=path.join(p.workDir,`mapping-${crypto.randomUUID()}.xlsx`);
  const request=path.join(p.workDir,`mapping-${crypto.randomUUID()}.json`);
  try {
    const before=fileDigest(p.mappingFile), sheets=readXlsx(p.mappingFile);
    const expected=new Map();
    for (const o of operations) {
      const current=expected.get(o.sheet) ?? sheets.get(o.sheet)?.rows ?? [];
      expected.set(o.sheet,mergeMappingRows(current,o.rows||[],o.keyColumn,o.mode||'fill'));
    }
    const schema={...MAPPING_SCHEMA};
    for (const o of operations) schema[o.sheet]=[...new Set([...(schema[o.sheet]||[]),...o.rows.flatMap(r=>Object.keys(r))])];
    fs.writeFileSync(request,JSON.stringify({schema,operations},null,2),'utf8');
    if (editor) editor({source:p.mappingFile,destination:tmp,request});
    else {
      if (process.platform!=='win32') throw new Error('MappingKilde gemmes via Excel på Windows. Den permanente fil er ikke ændret.');
      const r=spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(p.programRoot,'UnicontaImport','Update-MappingWorkbook.ps1'),'-SourcePath',p.mappingFile,'-OutputPath',tmp,'-OperationsPath',request],{encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:8*1024*1024});
      if (r.error || r.status!==0) throw new Error(clean(r.stderr||r.stdout||r.error?.message||'MappingKilde kunne ikke gemmes.'));
    }
    const result=readXlsx(tmp);
    for (const [sheet,rows] of expected) {
      const o=operations.find(x=>x.sheet===sheet), actual=result.get(sheet);
      if (!actual) throw new Error(`Fanen ${sheet} blev ikke gemt.`);
      validateKeys(actual.rows,o.keyColumn,sheet);
      const actualByKey=new Map(actual.rows.map(r=>[clean(r[o.keyColumn]),r]));
      for (const row of rows) {
        const key=clean(row[o.keyColumn]); if (!key) continue;
        const found=actualByKey.get(key);
        for (const [k,v] of Object.entries(row)) if (clean(found?.[k])!==clean(v)) throw new Error(`Gem kunne ikke verificeres: ${sheet}/${key}/${k}. Den tidligere MappingKilde er bevaret.`);
      }
    }
    publishFile(tmp,p.mappingFile,before);
    // Verify from the permanent path, not from the Excel/temporary object.
    const saved=readXlsx(p.mappingFile);
    for (const [sheet,rows] of expected) {
      const keyColumn=operations.find(o=>o.sheet===sheet).keyColumn;
      const byKey=new Map(saved.get(sheet).rows.map(r=>[clean(r[keyColumn]),r]));
      for (const row of rows) for (const [k,v] of Object.entries(row)) {
        if (clean(row[keyColumn]) && clean(byKey.get(clean(row[keyColumn]))?.[k])!==clean(v)) throw new Error('MappingKilde kunne ikke verificeres efter genindlæsning. Stop.');
      }
    }
    return p.mappingFile;
  } finally {
    for (const f of [tmp,request]) if (fs.existsSync(f)) fs.rmSync(f);
    release();
  }
}
export function upsertMappingRows(root, agreement, sheet, keyColumn, rows, options={}) {
  return applyMappingOperations(root,agreement,[{sheet,keyColumn,rows,mode:options.mode||'fill'}],options);
}
export function planPartyMappings(existing, {kind,sourceAccounts,names=new Map(),start,legacyMap={}}) {
  const sheet=kind==='supplier'?'Leverandører':'Debitorer';
  validateKeys(existing,'UnicontaNr',sheet);
  const bySource=new Map(existing.filter(r=>clean(r.UnicontaNr)).map(r=>[clean(r.UnicontaNr),r]));
  const owners=new Map(), used=new Set(), map={}, sources={}, updates=[];
  for (const r of existing) {
    const src=clean(r.UnicontaNr), raw=clean(r.EconomicNr), t=number(raw);
    if (raw && !t) throw new Error(`${sheet}: ugyldigt e-conomic-nummer '${raw}' for ${src}.`);
    if (t && owners.has(t) && owners.get(t)!==src) throw new Error(`${sheet}: ${t} er tildelt både ${owners.get(t)} og ${src}.`);
    if (t) {owners.set(t,src);used.add(t);}
  }
  for (const [src,raw] of Object.entries(legacyMap)) {
    const t=number(raw); if(!t)throw new Error(`${sheet}: ugyldigt nummer i baseline-mapping.`);
    if(owners.has(t)&&owners.get(t)!==src)throw new Error(`${sheet}: baseline-nummer ${t} kolliderer med en permanent mapping.`);
    owners.set(t,src);used.add(t);
  }
  const all=[...new Set([...sourceAccounts,...Object.keys(legacyMap)].map(clean).filter(Boolean))].sort();
  const reserved=new Set(all.map(number).filter(Boolean));
  let next=start;
  for (const src of all) {
    const old=bySource.get(src); let target=number(old?.EconomicNr), mapping=clean(old?.MappingKilde);
    const legacy=number(legacyMap[src]);
    if (target && legacy && target!==legacy) throw new Error(`${sheet}: permanent mapping ${src}->${target} afviger fra den tidligere nummermap ${legacy}. Kontrollér manuelt.`);
    if (!target && legacy) {target=legacy;mapping='BEVARET FRA BASELINE';}
    const numeric=number(src);
    if (!target && numeric && (!owners.has(numeric)||owners.get(numeric)===src)) {target=numeric;mapping='SAMME NUMMER';}
    if (!target) {
      while ((used.has(String(next))||reserved.has(String(next))) && next<=999999999) next++;
      if (next>999999999) throw new Error(`${sheet}: ingen ledige permanente numre.`);
      target=String(next++);mapping='AUTO TILDELT';
    }
    if (owners.has(target) && owners.get(target)!==src) throw new Error(`${sheet}: ${target} er allerede tildelt ${owners.get(target)}.`);
    owners.set(target,src);used.add(target);map[src]=target;sources[src]=mapping||'MANUEL';
    const row={UnicontaNr:src,Navn:clean(names.get(src)),EconomicNr:target,MappingKilde:sources[src],Status:'OK','Sidst ændret':today(),Bemærkning:''};
    if (!old || Object.entries(row).some(([k,v])=>clean(v)&&!clean(old[k]))) updates.push(row);
  }
  return {map,sources,updates};
}
export function ensurePartyMappings(root,agreement,args,options={}) {
  const sheet=args.kind==='supplier'?'Leverandører':'Debitorer';
  const plan=planPartyMappings(readMappingSheet(root,agreement,sheet),args);
  upsertMappingRows(root,agreement,sheet,'UnicontaNr',plan.updates,options);
  return plan;
}
export function buildMappingSeedPlan({agreement,sourceMasterdata,existingSheets=new Map(),legacyPaymentMappings=[],legacyPartyMaps={}}) {
  const data=sourceMasterdata, d=data.debtors||[], c=data.creditors||[], accounts=data.accounts||[];
  const get=sheet=>existingSheets.get(sheet)?.rows || [];
  const dg=new Map((data.debtorGroups||[]).map(r=>[clean(r.Group),clean(r.SummeryAccount)]));
  const cg=new Map((data.creditorGroups||[]).map(r=>[clean(r.Group),clean(r.SummeryAccount)]));
  const debtor=planPartyMappings(get('Debitorer'),{kind:'customer',sourceAccounts:d.map(r=>r.Account),names:new Map(d.map(r=>[clean(r.Account),clean(r.Name)])),start:800000001,legacyMap:legacyPartyMaps.debtor||{}});
  const creditor=planPartyMappings(get('Leverandører'),{kind:'supplier',sourceAccounts:c.map(r=>r.Account),names:new Map(c.map(r=>[clean(r.Account),clean(r.Name)])),start:900000001,legacyMap:legacyPartyMaps.creditor||{}});
  const partyRows=(rows,groups,info)=>rows.map(r=>({UnicontaNr:clean(r.Account),Navn:clean(r.Name),EconomicNr:info.map[clean(r.Account)],MappingKilde:info.sources[clean(r.Account)],Status:'OK','Sidst ændret':today(),Bemærkning:'Kilde fra Uniconta-backup',Gruppe:clean(r.Group),Samlekonto:groups.get(clean(r.Group))||'',Betaling:clean(r.Payment),Momszone:clean(r.VatZone),Moms:clean(r.Vat),CVR:clean(r.CompanyRegNo||r.VatNumber),Adresse:clean(r.Address1),Adresse2:clean(r.Address2),Postnr:clean(r.ZipCode),By:clean(r.City),Land:clean(r.CountryName||r.Country),Email:clean(r.InvoiceEmail||r.ContactEmail),Telefon:clean(r.Phone),Mobil:clean(r.MobilPhone),Valuta:clean(r.Currency)||'DKK',Kontaktperson:clean(r.ContactPerson),Betalingstype:clean(r.PaymentMethod),BetalingsID:clean(r.PaymentId)}));
  const terms=new Map((data.paymentTerms||[]).map(r=>[clean(r.Payment),r]));
  for (const r of [...d,...c]) if (clean(r.Payment)&&!terms.has(clean(r.Payment))) terms.set(clean(r.Payment),{Payment:clean(r.Payment)});
  const paymentRows=[...terms].sort(([a],[b])=>a.localeCompare(b,'da')).map(([code,r])=>{
    // Only explicitly saved, agreement-scoped codes can be migrated. Never infer
    // an LB14 mapping from its name, days, or another agreement.
    const legacy=legacyPaymentMappings.filter(x=>clean(x.sourceNumber)===code && clean(x.lastValidatedAgreement)===String(agreement));
    const targets=new Set(legacy.map(x=>clean(x.lastValidatedEconomicNumber)).filter(Boolean));
    if (targets.size>1) throw new Error(`Tidligere mappings er uenige om Betaling/${code}.`);
    const saved=legacy.find(x=>number(x.lastValidatedEconomicNumber));
    return {UnicontaKode:code,UnicontaNavn:clean(r.Name),UnicontaMetode:clean(r.PaymentMethod),UnicontaDage:clean(r.Days),UnicontaUltimoMaaned:clean(r.EndOfMonth),EconomicNr:saved?number(saved.lastValidatedEconomicNumber):'',EconomicNavn:clean(saved?.target?.name),EconomicType:clean(saved?.target?.type),EconomicDage:clean(saved?.target?.days),MappingSignatur:saved?paymentSourceSignature(r):'',Aftale:String(agreement),MappingKilde:saved?'BEVARET MANUEL MAPPING':'MANGLER',Status:saved?'SKAL VALIDERE MOD AFTALE':'MANGLER MAPPING','Sidst ændret':today(),Bemærkning:'Kilde fra Uniconta-backup'};
  });
  const vatMaster=new Map((data.vats||[]).map(r=>[clean(r.Vat),r]));
  const vatCodes=new Set([...vatMaster.keys(),...accounts.map(r=>clean(r.Vat)),...d.map(r=>clean(r.Vat)),...c.map(r=>clean(r.Vat)),...(data.financeRows||[]).map(r=>clean(r.Moms))].filter(Boolean));
  const approved={}; // F9: Kildens momskoder ma aldrig forhaandsmappes uden brugerens valg.
  const vatRows=[...vatCodes].sort().map(code=>({Kildeværdi:code,Kildebeskrivelse:clean(vatMaster.get(code)?.Name),EconomicVærdi:approved[code]||'',MappingKilde:approved[code]?'GODKENDT PROJEKTMAPPING':'MANGLER',Status:approved[code]?'SKAL VALIDERE MOD AFTALE':'MANGLER MAPPING','Sidst ændret':today(),Bemærkning:'Kilde fra Uniconta-backup'}));
  const accountRows=accounts.map(r=>{const no=clean(r.Account), t=accountTypeSuggestion(r.AccountType);return {UnicontaKonto:no,Kontonavn:clean(r.Name),EconomicKonto:number(no),UnicontaKontotype:clean(r.AccountType),EconomicKontotype:t.code,UnicontaMoms:clean(r.Vat),Sum:clean(r.Sum),PrimoKonto:clean(r.PrimoAccount),Valuta:clean(r.Currency),MappingKilde:number(no)?'SAMME NUMMER':'MANGLER',Status:number(no)?'SKAL VALIDERE MOD AFTALE':'KRÆVER MAPPING','Sidst ændret':today(),Bemærkning:'Kilde fra Uniconta-backup'};});
  const metricRows=accountRows.filter(r=>r.EconomicKonto).map(r=>({EconomicKonto:r.EconomicKonto,Kontonavn:r.Kontonavn,MappingKilde:'MANGLER',Status:'VALGFRIT VALG','Sidst ændret':today(),Bemærkning:'Kilde fra Uniconta-backup'}));
  const otherRows=[...(data.debtorGroups||[]).map(r=>({Type:'Debitorgruppe',Kildeværdi:clean(r.Group),Kildebeskrivelse:clean(r.Name),EconomicVærdi:'',Bemærkning:`Samlekonto: ${clean(r.SummeryAccount)}`})),...(data.creditorGroups||[]).map(r=>({Type:'Kreditorgruppe',Kildeværdi:clean(r.Group),Kildebeskrivelse:clean(r.Name),EconomicVærdi:'',Bemærkning:`Samlekonto: ${clean(r.SummeryAccount)}`}))].map(r=>({...r,Kildenøgle:`${r.Type}|${r.Kildeværdi}`,MappingKilde:'MANGLER',Status:'KRÆVER MAPPING'}));
  const contactRows=(data.contacts||[]).map((r,i)=>{const side=clean(r.DCType),no=clean(r.DCAccount),name=clean(r.Name);return {Kildenøgle:JSON.stringify([side,no,name,clean(r.Email),clean(r.Mobil||r.Phone)]),Side:side,UnicontaNr:no,Navn:name,Email:clean(r.Email),Telefon:clean(r.Mobil||r.Phone),Titel:clean(r.Title),EconomicNr:side==='Debitor'?debtor.map[no]||'':side==='Kreditor'?creditor.map[no]||'':'',MappingKilde:'FØLGER DEBITOR/KREDITOR',Status:'KILDEDATA'};});
  const contacts=[...new Map(contactRows.map(r=>[r.Kildenøgle,r])).values()];
  return {debtorNumberMap:debtor.map,creditorNumberMap:creditor.map,operations:[
    {sheet:'Betaling',keyColumn:'UnicontaKode',rows:paymentRows},{sheet:'Moms',keyColumn:'Kildeværdi',rows:vatRows},
    {sheet:'Debitorer',keyColumn:'UnicontaNr',rows:partyRows(d,dg,debtor)},{sheet:'Leverandører',keyColumn:'UnicontaNr',rows:partyRows(c,cg,creditor)},
    {sheet:'Konti',keyColumn:'UnicontaKonto',rows:accountRows},{sheet:'Nøgletal',keyColumn:'EconomicKonto',rows:metricRows},
    {sheet:'Andet',keyColumn:'Kildenøgle',rows:otherRows},{sheet:'Kontaktpersoner',keyColumn:'Kildenøgle',rows:contacts,ensureSchema:true}
  ].map(o=>({...o,mode:'fill'}))};
}
export function seedAgreementMappingSource(root,agreement,{sourceMasterdata,...options}={}) {
  if (!sourceMasterdata) throw new Error('Komplet Uniconta-stamdata mangler til seedning af MappingKilde.');
  const p=ensureAgreementData(root,agreement), before=readXlsx(p.mappingFile);
  const plan=buildMappingSeedPlan({agreement,sourceMasterdata,existingSheets:before,...options});
  const changed=plan.operations.filter(o=>{
    const old=before.get(o.sheet); if(!old) return true;
    const merged=mergeMappingRows(old.rows,o.rows,o.keyColumn);
    return JSON.stringify(merged)!==JSON.stringify(old.rows) || (MAPPING_SCHEMA[o.sheet]||[]).some(h=>!old.headers.includes(h));
  });
  applyMappingOperations(root,agreement,changed,options);
  return {counts:Object.fromEntries(plan.operations.map(o=>[o.sheet,o.rows.length])),changedSheets:changed.map(o=>o.sheet)};
}
export function loadPaymentMappings(root,agreement) {
  const rows=readMappingSheet(root,agreement,'Betaling'); validateKeys(rows,'UnicontaKode','Betaling');
  return rows.filter(r=>clean(r.UnicontaKode)&&clean(r.EconomicNr)).map(r=>{
    const n=number(r.EconomicNr);if(!n)throw new Error(`Betaling/${r.UnicontaKode}: EconomicNr er ugyldigt.`);
    const a=clean(r.Aftale)||String(agreement);if(a!==String(agreement))throw new Error(`Betaling/${r.UnicontaKode}: mapping tilhører aftale ${a}.`);
    return {sourceNumber:clean(r.UnicontaKode),sourceSignature:clean(r.MappingSignatur),source:{name:clean(r.UnicontaNavn)},target:{name:clean(r.EconomicNavn),type:clean(r.EconomicType),days:clean(r.EconomicDage)},lastValidatedAgreement:String(agreement),lastValidatedEconomicNumber:n,mappingSource:clean(r.MappingKilde)||'MANUEL'};
  });
}
export function loadAccountMappings(root,agreement) {
  const sheets=readXlsx(ensureAgreementData(root,agreement).mappingFile);
  for(const [s,k] of [['Konti','UnicontaKonto'],['Moms','Kildeværdi'],['Nøgletal','EconomicKonto']]) validateKeys(sheets.get(s)?.rows||[],k,s);
  return {accounts:new Map((sheets.get('Konti')?.rows||[]).map(r=>[clean(r.UnicontaKonto),r])),vats:new Map((sheets.get('Moms')?.rows||[]).map(r=>[clean(r.Kildeværdi),r])),metrics:new Map((sheets.get('Nøgletal')?.rows||[]).map(r=>[clean(r.EconomicKonto),r]))};
}
