// ECONAGENT-M1-MASTER-OMFANG-VALUTA
import {optionLabels,projectMasterdataView} from './conversion-options.mjs';
// ECONAGENT-HF2-20261015
import {completeMasterdataView as hf1CompleteMasterdataView} from './reskontro-hf1.mjs';
import {readMappingSheet as hf1ReadMappingSheet, loadAccountMappings as hf1LoadAccountMappings} from './mapping-store.mjs';
// ECONAGENT F10 - sumfra, gule strukturforslag og genkoersel
// ECONAGENT F9 - valideret konvertering
import { economicVatCodes as collectEconomicVatCodes, isManualVatMapping } from './vat-policy.mjs';
import { agreementPaths, VERSION } from './paths.mjs';
import { selectRequiredChartAccounts } from './account-selection.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { selectInputFiles, readUnicontaCsv } from '../UnicontaImport/uniconta-parser.mjs';
import { prepareReskontroConversion, writeReskontroOutputs } from './conversion-engine.mjs';
import { getCollection, getSelfReadonly } from '../core/economic-readonly.mjs';
import { validateGrossVatTargets, vatModeLabel } from '../UnicontaImport/gross-vat.mjs';
import { box, stopBox } from './console-ui.mjs';
import { recordStatus, publishLatest } from './status-report.mjs';
import { buildMasterdataPlan, writeMasterdataImportFiles, inferVatZone, buildPaymentTermPlan, buildMissingAccountRows } from './masterdata-export.mjs';
import { loadUnicontaMasterdata } from './uniconta-masterdata.mjs';
import { ensureAgreementData } from './agent-data.mjs';
import { loadPaymentMappings, loadAccountMappings } from './mapping-store.mjs';
import { inspectImportHistory, removePreviouslyImportedVoucherGroups } from './import-history.mjs';
import { fileDigest, publishFile } from './durable-store.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');

function clean(v){ return String(v ?? '').trim(); }
function readJsonSafe(file,fallback={}){ try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{return fallback;} }
function n2(v){ return Math.round((Number(v) + Number.EPSILON) * 100) / 100; }
function asRows(rows, headers){ return rows.map(r => headers.map(h => r[h] ?? '')); }
function runPs(root, scriptName, args=[], allowExit2=false){
  const script = path.join(root,'auth',scriptName);
  const r = spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',script,...args],{encoding:'utf8',windowsHide:true});
  if(allowExit2 && r.status===2) return null;
  if(r.status!==0) throw new Error(String(r.stderr||r.stdout||`${scriptName} fejlede`).trim());
  return String(r.stdout||'').trim().replace(/^\uFEFF/,'');
}
function loadCredentials(root, agreement){
  const s = JSON.parse(runPs(root,'Get-Secrets.ps1',['-EconAgentRoot',root]));
  const g = runPs(root,'Get-AgreementToken.ps1',['-AgreementNumber',agreement,'-EconAgentRoot',root],true);
  if(!g) throw new Error('Verified AgreementGrantToken mangler. Kør START.cmd først.');
  return { secrets:s, api:{appSecretToken:s.appSecretToken, agreementGrantToken:g} };
}
function groupAccountMap(rows, numberField){
  const m=new Map();
  for(const r of rows){
    const n=clean(r[numberField]);
    const a=clean(r.account?.accountNumber);
    if(n) m.set(n,a);
  }
  return m;
}
function sourceAccountInfo(csvPath, conversion){
  const all=readUnicontaCsv(csvPath).rows;
  const pf=conversion.summary?.period?.from||'', pt=conversion.summary?.period?.to||'';
  const src=all.filter(r=>{
    if(clean(r['Bogføringsnummer'])==='0') return false;
    const raw=clean(r.Dato);
    const m=/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{2,4})$/.exec(raw);
    if(!m) return true;
    const y=m[3].length===2?`20${m[3]}`:m[3];
    const iso=`${y}-${String(m[2]).padStart(2,'0')}-${String(m[1]).padStart(2,'0')}`;
    return (!pf||iso>=pf)&&(!pt||iso<=pt);
  });
  const financeSet=new Set(conversion.rows.filter(r=>r.type==='Finansbilag').map(r=>String(r.sourceAccount)));
  const debtorSummary=new Set(conversion.customerRows.map(r=>String(r.SummaryAccount)));
  const supplierSummary=new Set(conversion.supplierRows.map(r=>String(r.SummaryAccount)));
  const m=new Map();
  for(const r of src){
    const no=clean(r.Konto); if(!no) continue;
    if(!m.has(no)) m.set(no,{number:no,name:clean(r.Kontonavn),type:clean(r.Kontotype),vat:new Set(),count:0,amount:0,roles:new Set()});
    const a=m.get(no); a.count++;
    const amount=Number(String(r['Beløb']??'').replace(/\./g,'').replace(',','.'));
    if(Number.isFinite(amount)) a.amount+=amount;
    const vat=clean(r.Moms); if(vat) a.vat.add(vat);
    if(financeSet.has(no)) a.roles.add('FINANS');
    const mapped=clean(conversion.accountMappings?.accounts?.get(no)?.EconomicKonto)||no;
    if(debtorSummary.has(mapped)) a.roles.add('DEBITOR SAMLEKONTO');
    if(supplierSummary.has(mapped)) a.roles.add('KREDITOR SAMLEKONTO');
  }
  return [...m.values()].sort((a,b)=>Number(a.number)-Number(b.number));
}
function candidateGroups(groupRows, numberField, expectedAccount){
  return groupRows
    .filter(g=>clean(g.account?.accountNumber)===String(expectedAccount))
    .map(g=>`${clean(g[numberField])} ${clean(g.name)}`.trim())
    .filter(Boolean)
    .join(' | ');
}

export function buildConversionDashboardSpec({agreement,csvPath,conversion,ecoAccounts,ecoYears,journals,customers,suppliers,customerGroups,supplierGroups,economicPaymentTerms,economicVatAccounts=[],sourceAccountMasterRows,sourcePaymentTerms,targetJournalName,savedPaymentMappings=[],savedAccountMappings,historyCheck=null,sourceCompany=null}){
  const ecoAcc=new Map(ecoAccounts.map(a=>[String(a.accountNumber),a]));
  const sourceAccounts=sourceAccountInfo(csvPath,conversion);
  const accountRows=sourceAccounts.map(a=>{
    const target=clean(savedAccountMappings?.accounts?.get(a.number)?.EconomicKonto)||a.number;
    const e=ecoAcc.get(target);
    const required=a.roles.size>0;
    const status=!required?'INFO':e?'OK':'MANGLER';
    return {
      UnicontaKonto:a.number,EconomicKonto:target,UnicontaKontonavn:a.name,Kontotype:a.type,Importrolle:[...a.roles].join(' | ')||'KUN KILDE',AntalPosteringer:a.count,NettoBelob:n2(a.amount),UnicontaMoms:[...a.vat].join(','),
      EconomicFindes:e?'JA':'NEJ',EconomicKontonavn:e?.name||'',EconomicKontotype:e?.accountType||'',EconomicMoms:e?.vatAccount?.vatCode||'',Status:status,
      Handling:status==='MANGLER'?'OPRET ELLER MAP MANUELT I E-CONOMIC':status==='OK'?'INGEN':'KONTROL'
    };
  });
  const missingFinance=conversion.summary.financeAccounts.filter(a=>!ecoAcc.has(String(a)));
  const neededSummary=[...new Set([...conversion.customerRows.map(r=>String(r.SummaryAccount)),...conversion.supplierRows.map(r=>String(r.SummaryAccount))])];
  const missingSummary=neededSummary.filter(a=>a&&!ecoAcc.has(a));
  const economicVatCodes=collectEconomicVatCodes(economicVatAccounts,ecoAccounts);
  const vatUse=new Map();
  for(const r of sourceAccountMasterRows||[]){const code=clean(r.Vat);if(code)vatUse.set(code,(vatUse.get(code)||0)+1);}
  for(const a of sourceAccounts||[])for(const value of a.vat||[]){const code=clean(value);if(code&&!vatUse.has(code))vatUse.set(code,0);}
  const vatSourceCodes=[...new Set([...vatUse.keys(),...savedAccountMappings.vats?.keys()||[]])].sort();
  const vatRows=vatSourceCodes.map(code=>{
    const direct=economicVatCodes.has(code),savedRow=savedAccountMappings.vats?.get(code),saved=clean(savedRow?.EconomicVærdi);
    const validMapped=!direct&&Boolean(saved)&&economicVatCodes.has(saved);
    return {UnicontaKode:code,UnicontaNavn:'',EconomicValg:direct?'':saved,
      FindesDirekte:direct?'JA':'NEJ',AntalKonti:vatUse.get(code)||0,
      Status:direct?'SAMME KODE - AUTOMATISK':validMapped?'MAPPING OK':'MANGLER MAPPING',
      Handling:direct?'INGEN':validMapped?'GEMT':'OPRET KODE I E-CONOMIC ELLER VAELG MAPPING'};
  });
  const postedFromFullExport=sourceAccounts.filter(a=>a.count>0).map(a=>a.number);
  const selectedChart=selectRequiredChartAccounts({conversion,sourceAccounts:sourceAccountMasterRows,economicAccounts:ecoAccounts,savedAccountMappings,sourcePostedAccounts:postedFromFullExport});
  const accountStamdata=buildMissingAccountRows({missingNumbers:[...selectedChart.missingNumbers,...missingFinance,...missingSummary],sourceAccounts:selectedChart.sourceAccounts,economicVatCodes,savedAccountMappings});
  const missingChart=selectedChart.missingNumbers;

  const custByNo=new Map(customers.map(x=>[String(x.customerNumber),x]));
  const suppByNo=new Map(suppliers.map(x=>[String(x.supplierNumber),x]));
  const cGroupAccounts=groupAccountMap(customerGroups,'customerGroupNumber');
  const sGroupAccounts=groupAccountMap(supplierGroups,'supplierGroupNumber');
  const paymentPlan=buildPaymentTermPlan({conversion,sourcePaymentTerms,economicPaymentTerms,savedMappings:savedPaymentMappings,agreement});
  const masterdataPlan=buildMasterdataPlan({conversion,customers,suppliers,customerGroups,supplierGroups,paymentPlan});
  const missingCustomerPlan=new Map(masterdataPlan.missingCustomers.map(x=>[String(x.source.CustomerNumber),x]));
  const missingSupplierPlan=new Map(masterdataPlan.missingSuppliers.map(x=>[String(x.source.SupplierNumber),x]));

  const customerRows=conversion.customerRows.map(r=>{
    const n=String(r.CustomerNumber); const e=custByNo.get(n); const g=clean(e?.customerGroup?.customerGroupNumber); const actualSummary=cGroupAccounts.get(g)||''; const mp=missingCustomerPlan.get(n);
    const pay=clean(r.PaymentTerm)?paymentPlan.map.get(clean(r.PaymentTerm)):paymentPlan.blankFallback; const ecoPay=clean(e?.paymentTerms?.paymentTermsNumber);
    let status='OK',handling='INGEN';
    if(!e){status='MANGLER';handling=mp?.ready?'IMPORTFIL KLAR':'KONTROLLER GRUPPE/MOMSZONE/BETALINGSBETINGELSE';}
    else if(actualSummary!==String(r.SummaryAccount)){status='FORKERT GRUPPE/SAMLEKONTO';handling='RET DEBITORGRUPPE MANUELT';}
    else if(!pay){status='BETALINGSBETINGELSE MANGLER/MAPPING';handling='OPRET ELLER MAP BETALINGSBETINGELSE';}
    else if(ecoPay!==clean(pay.economicNumber)){status='FORKERT BETALINGSBETINGELSE';handling='RET BETALINGSBETINGELSE';}
    return {UnicontaNr:r.SourceNumber,EconomicNr:r.CustomerNumber,Navn:r.Name,CVR:r.CVR||'',Adresse:r.Address||'',Adresse2:r.Address2||'',Postnr:r.Zip||'',By:r.City||'',Land:r.Country||'',Email:r.Email||'',Telefon:r.Phone||'',Mobil:r.MobilePhone||'',Valuta:r.Currency||'DKK',Betalingsbetingelse:r.PaymentTerm||'',BetalingsbetingelseNavn:pay?.sourceName||'',EconomicBetalingsbetingelseNr:pay?.economicNumber||'',EconomicBetalingsbetingelseNavn:pay?.economicName||'',Momszone:inferVatZone(r,'customer'),ForventetSamlekonto:r.SummaryAccount,EconomicFindes:e?'JA':'NEJ',EconomicDebitorgruppe:g,EconomicSamlekonto:actualSummary,ImportDebitorgruppe:mp?.group?.groupNumber||'',GruppeForslag:candidateGroups(customerGroups,'customerGroupNumber',r.SummaryAccount),Status:status,Handling:handling};
  });
  const supplierRows=conversion.supplierRows.map(r=>{
    const n=String(r.SupplierNumber); const e=suppByNo.get(n); const g=clean(e?.supplierGroup?.supplierGroupNumber); const actualSummary=sGroupAccounts.get(g)||''; const mp=missingSupplierPlan.get(n);
    const pay=clean(r.PaymentTerm)?paymentPlan.map.get(clean(r.PaymentTerm)):paymentPlan.blankFallback; const ecoPay=clean(e?.paymentTerms?.paymentTermsNumber);
    let status='OK',handling='INGEN';
    if(!e){status='MANGLER';handling=mp?.ready?'IMPORTFIL KLAR':'KONTROLLER GRUPPE/MOMSZONE/BETALINGSBETINGELSE';}
    else if(actualSummary!==String(r.SummaryAccount)){status='FORKERT GRUPPE/SAMLEKONTO';handling='RET KREDITORGRUPPE MANUELT';}
    else if(!pay){status='BETALINGSBETINGELSE MANGLER/MAPPING';handling='OPRET ELLER MAP BETALINGSBETINGELSE';}
    else if(ecoPay!==clean(pay.economicNumber)){status='FORKERT BETALINGSBETINGELSE';handling='RET BETALINGSBETINGELSE';}
    return {UnicontaNr:r.SourceNumber,EconomicNr:r.SupplierNumber,Navn:r.Name,CVR:r.CVR||'',Adresse:r.Address||'',Adresse2:r.Address2||'',Postnr:r.Zip||'',By:r.City||'',Land:r.Country||'',Email:r.Email||'',Telefon:r.Phone||'',Mobil:r.MobilePhone||'',Valuta:r.Currency||'DKK',Betalingsbetingelse:r.PaymentTerm||'',BetalingsbetingelseNavn:pay?.sourceName||'',EconomicBetalingsbetingelseNr:pay?.economicNumber||'',EconomicBetalingsbetingelseNavn:pay?.economicName||'',Betalingstype:r.PaymentMethod||'',BetalingsID:r.PaymentId||'',Bankkonto:r.BankAccount||'',SWIFT:r.SWIFT||'',Momszone:inferVatZone(r,'supplier'),ForventetSamlekonto:r.SummaryAccount,EconomicFindes:e?'JA':'NEJ',EconomicKreditorgruppe:g,EconomicSamlekonto:actualSummary,ImportKreditorgruppe:mp?.group?.groupNumber||'',GruppeForslag:candidateGroups(supplierGroups,'supplierGroupNumber',r.SummaryAccount),Status:status,Handling:handling};
  });

  const yearSet=new Set(ecoYears.map(y=>Number(y.year)));
  const yearRows=conversion.summary.years.map(y=>({Regnskabsaar:y,EconomicFindes:yearSet.has(Number(y))?'JA':'NEJ',Status:yearSet.has(Number(y))?'OK':'MANGLER',Handling:yearSet.has(Number(y))?'INGEN':'OPRET REGNSKABSAAR MANUELT'}));
  const targetJournals=journals.filter(j=>String(j.name||'')===String(targetJournalName));
  const journalRows=journals.map(j=>({JournalNr:j.journalNumber??'',Navn:j.name??'',Spaerret:j.barred===true?'JA':'NEJ',Valgt:String(j.name||'')===String(targetJournalName)?'JA':'NEJ'}));

  const reskontroRows=conversion.matchAudit.map(r=>({Kildelinje:r.sourceRow,Type:r.type,Side:r.side,UnicontaNr:r.sourceParty,EconomicNr:r.targetParty,Dato:r.date,Bilag:r.voucher,Faktura:r.backupInvoice==='0'?'':r.backupInvoice,Belob:r.sourceAmount,PostType:r.postType,Samlekonto:r.sourceControlAccount,Match:r.matchMethod,Status:'OK'}));
  const kladdeRows=conversion.rows.map(r=>({Kildelinje:r.sourceRow,Type:r.type,Dato:r.date,Bilag:r.voucher,KontoKundeLeverandor:r.account,Tekst:r.text,Belob:n2(r.amount),Valuta:r.currency,Faktura:r.invoice,UnicontaKonto:r.sourceAccount,UnicontaRef:r.physicalRef||''}));

  const missingCustomers=customerRows.filter(x=>x.Status==='MANGLER');
  const wrongCustomers=customerRows.filter(x=>x.Status==='FORKERT GRUPPE/SAMLEKONTO');
  const missingSuppliers=supplierRows.filter(x=>x.Status==='MANGLER');
  const wrongSuppliers=supplierRows.filter(x=>x.Status==='FORKERT GRUPPE/SAMLEKONTO');
  const paymentCustomerProblems=customerRows.filter(x=>x.Status==='FORKERT BETALINGSBETINGELSE'||x.Status==='BETALINGSBETINGELSE MANGLER/MAPPING');
  const paymentSupplierProblems=supplierRows.filter(x=>x.Status==='FORKERT BETALINGSBETINGELSE'||x.Status==='BETALINGSBETINGELSE MANGLER/MAPPING');
  const missingYears=yearRows.filter(x=>x.Status==='MANGLER');
  const journalProblem=targetJournals.length!==1 || targetJournals[0]?.barred===true;

  const blockers=[...(historyCheck?.blockers||[]),...(conversion.summary?.optionBlockers||[])];
  const unreadyPosting=accountStamdata.filter(r=>r.Status!=='KLAR TIL KONTOPLANIMPORT' && !['sum','suminterval','overskrift'].includes(clean(r.UnicontaKontotype).toLowerCase()));
  if(unreadyPosting.length)blockers.push('Kontoplan - afklaring kræves: '+unreadyPosting.map(r=>r['Kontonr.']+': '+(r.Mangler||'Ukendt fejl')).join(' | '));
  if(missingFinance.length) blockers.push(`${missingFinance.length} finanskonti mangler`);
  // Strukturkonti er informative. Finans- og reskontrostop er uforandrede.
  const missingStructure=accountStamdata.filter(r=>['sum','suminterval','overskrift'].includes(clean(r.UnicontaKontotype).toLowerCase()));
  const warnings=missingStructure.length?[missingStructure.length+' overskrifts-/sumkonti mangler (kan importeres separat)']:[];
  if(missingSummary.length) blockers.push(`${missingSummary.length} samlekonti mangler`);
  if(missingCustomers.length) blockers.push(`${missingCustomers.length} debitorer mangler`);
  if(wrongCustomers.length) blockers.push(`${wrongCustomers.length} debitorer har forkert gruppe/samlekonto`);
  if(missingSuppliers.length) blockers.push(`${missingSuppliers.length} kreditorer mangler`);
  if(wrongSuppliers.length) blockers.push(`${wrongSuppliers.length} kreditorer har forkert gruppe/samlekonto`);
  if(paymentPlan.missing.length) blockers.push(`${paymentPlan.missing.length} betalingsbetingelser mangler/mapping`);
  if(paymentCustomerProblems.length) blockers.push(`${paymentCustomerProblems.length} debitorer har betalingsbetingelsesproblem`);
  if(paymentSupplierProblems.length) blockers.push(`${paymentSupplierProblems.length} kreditorer har betalingsbetingelsesproblem`);
  if(missingYears.length) blockers.push(`regnskabsår mangler: ${missingYears.map(x=>x.Regnskabsaar).join(', ')}`);
  if(targetJournals.length!==1) blockers.push(`kassekladde '${targetJournalName}' findes ${targetJournals.length} gange`);
  else if(targetJournals[0].barred===true) blockers.push(`kassekladde '${targetJournalName}' er spærret`);
  const vatMode=conversion.summary?.vatMode==='gross'?'gross':'net';
  const vatCheck=vatMode==='gross'?validateGrossVatTargets({vatPlan:conversion.summary.vatPlan||[],economicVatAccounts,ecoAccounts,rows:conversion.rows}):{blockers:[],warnings:[]};
  blockers.push(...vatCheck.blockers);
  warnings.push(...vatCheck.warnings);

  const summaryRows=[
    ['Version',VERSION+' + M2 DKK'],['Importomfang',optionLabels({scope:conversion.summary.importScope||'full',currencyMode:conversion.summary.currencyMode||'dkk'}).scope],['Valuta','Kun DKK'],['Afstemningsgrundlag','DKK'],['Master',conversion.summary.masterFile||'EconAgent-Convert.xlsx'],['Master SHA256',conversion.summary.masterDigest||''],['Momstilstand',vatModeLabel(vatMode)],['Aftale',agreement],['Uniconta-virksomhed',sourceCompany?.name||conversion.sourceCompany?.name||''],['Uniconta-id',sourceCompany?.id||conversion.sourceCompany?.id||''],['Kildedata SHA256',fileDigest(csvPath)],['Periode',`${conversion.summary?.period?.from||'hele eksporten'} -> ${conversion.summary?.period?.to||'hele eksporten'}`],['Kontrolstatus',blockers.length?'STOP - RET MANGLER':warnings.length?'KLAR TIL IMPORT - MED ADVARSLER':'KLAR TIL IMPORT'],['Blokeringer',blockers.join(' | ')||'Ingen'],['Advarsler',warnings.join(' | ')||'Ingen'],
    ['Kildelinjer',conversion.summary.sourceRows],['Tidligere importerede linjer sprunget over',historyCheck?.skippedRows||0],['Heraf bilagsgrupper importeret i anden momstilstand',historyCheck?.otherModeGroups||0],['Konverterede linjer',conversion.summary.convertedRows],['Finanslinjer',conversion.summary.financeRows],['Debitorfakturaer',conversion.summary.manualCustomerInvoices],['Debitorbetalinger',conversion.summary.customerPayments],['Kreditorfakturaer',conversion.summary.supplierInvoices],['Kreditorbetalinger',conversion.summary.supplierPayments],
    ['Debitorer',conversion.summary.debtorCount],['Kreditorer',conversion.summary.creditorCount],['Reskontrolinjer matchet',conversion.summary.matchedReskontroRows],['Debet',n2(conversion.summary.debit)],['Kredit',n2(conversion.summary.credit)],['Difference',n2(conversion.summary.debit-conversion.summary.credit)],
    ['Manglende finanskonti',missingFinance.join(', ')||'Ingen'],['Manglende konti i aktiv kontoplan',missingChart.join(', ')||'Ingen'],['Manglende samlekonti',missingSummary.join(', ')||'Ingen'],['Manglende debitorer',missingCustomers.length],['Debitorer forkert gruppe',wrongCustomers.length],['Manglende kreditorer',missingSuppliers.length],['Kreditorer forkert gruppe',wrongSuppliers.length],['Manglende regnskabsår',missingYears.map(x=>x.Regnskabsaar).join(', ')||'Ingen'],['Betalingsbetingelser mangler/mapping',paymentPlan.missing.length],['Kassekladde',journalProblem?'KONTROLLER':'OK']
  ];

  const sheets=[
    {name:'Dashboard',headers:['Kontrol','Resultat'],rows:summaryRows},
    {name:'Kontoplan',headers:['UnicontaKonto','EconomicKonto','UnicontaKontonavn','Kontotype','Importrolle','AntalPosteringer','NettoBelob','UnicontaMoms','EconomicFindes','EconomicKontonavn','EconomicKontotype','EconomicMoms','Status','Handling'],rows:asRows(accountRows,['UnicontaKonto','EconomicKonto','UnicontaKontonavn','Kontotype','Importrolle','AntalPosteringer','NettoBelob','UnicontaMoms','EconomicFindes','EconomicKontonavn','EconomicKontotype','EconomicMoms','Status','Handling'])},
    {name:'Manglende konti',headers:['UnicontaKonto','EconomicKonto','UnicontaKontonavn','Kontotype','Importrolle','AntalPosteringer','NettoBelob','UnicontaMoms','Status','Handling'],rows:asRows(accountRows.filter(x=>x.Status==='MANGLER'),['UnicontaKonto','EconomicKonto','UnicontaKontonavn','Kontotype','Importrolle','AntalPosteringer','NettoBelob','UnicontaMoms','Status','Handling'])},
    {name:'Debitorer',headers:['UnicontaNr','EconomicNr','Navn','CVR','Adresse','Adresse2','Postnr','By','Land','Email','Telefon','Mobil','Valuta','Betalingsbetingelse','BetalingsbetingelseNavn','EconomicBetalingsbetingelseNr','EconomicBetalingsbetingelseNavn','Momszone','ForventetSamlekonto','EconomicFindes','EconomicDebitorgruppe','EconomicSamlekonto','ImportDebitorgruppe','GruppeForslag','Status','Handling'],rows:asRows(customerRows,['UnicontaNr','EconomicNr','Navn','CVR','Adresse','Adresse2','Postnr','By','Land','Email','Telefon','Mobil','Valuta','Betalingsbetingelse','BetalingsbetingelseNavn','EconomicBetalingsbetingelseNr','EconomicBetalingsbetingelseNavn','Momszone','ForventetSamlekonto','EconomicFindes','EconomicDebitorgruppe','EconomicSamlekonto','ImportDebitorgruppe','GruppeForslag','Status','Handling'])},
    {name:'Kreditorer',headers:['UnicontaNr','EconomicNr','Navn','CVR','Adresse','Adresse2','Postnr','By','Land','Email','Telefon','Mobil','Valuta','Betalingsbetingelse','BetalingsbetingelseNavn','EconomicBetalingsbetingelseNr','EconomicBetalingsbetingelseNavn','Betalingstype','BetalingsID','Bankkonto','SWIFT','Momszone','ForventetSamlekonto','EconomicFindes','EconomicKreditorgruppe','EconomicSamlekonto','ImportKreditorgruppe','GruppeForslag','Status','Handling'],rows:asRows(supplierRows,['UnicontaNr','EconomicNr','Navn','CVR','Adresse','Adresse2','Postnr','By','Land','Email','Telefon','Mobil','Valuta','Betalingsbetingelse','BetalingsbetingelseNavn','EconomicBetalingsbetingelseNr','EconomicBetalingsbetingelseNavn','Betalingstype','BetalingsID','Bankkonto','SWIFT','Momszone','ForventetSamlekonto','EconomicFindes','EconomicKreditorgruppe','EconomicSamlekonto','ImportKreditorgruppe','GruppeForslag','Status','Handling'])},
    {name:'Aktiv kontoplan - udvalg',headers:['Konto','Rolle','Suminterval','Findes i e-conomic'],rows:selectedChart.selected.map(no=>[no,selectedChart.groups.some(g=>g.summary===no)?'SUM':selectedChart.groups.some(g=>g.heading===no)?'OVERSKRIFT':'BOGFOERING',selectedChart.groups.find(g=>g.summary===no)?.range||'',ecoAcc.has(clean(savedAccountMappings?.accounts?.get(no)?.EconomicKonto)||no)?'JA':'NEJ'])},
    {name:'Momskoder',headers:['UnicontaKode','UnicontaNavn','EconomicValg','FindesDirekte','AntalKonti','Status','Handling'],rows:asRows(vatRows,['UnicontaKode','UnicontaNavn','EconomicValg','FindesDirekte','AntalKonti','Status','Handling']),dropdowns:[{columnHeader:'EconomicValg',values:[...economicVatCodes].sort().map(code=>code+' - '+clean((economicVatAccounts||[]).find(v=>clean(v.vatCode||v.vatAccount?.vatCode||v.code)===code)?.name))}]},
    {name:'Kontoplan stamdata',headers:['Kontonr.','Kontonavn','UnicontaKontotype','e-conomic Kontotype','e-conomic Kontotypenavn','Uniconta Momskode','e-conomic Momskode','Sum/Interval','Beregningsudtryk','PrimoKonto','Valuta','EksterntNr','Nøgletalskode','MappingKilde','Status','Handling','Mangler'],rows:asRows(accountStamdata,['Kontonr.','Kontonavn','UnicontaKontotype','e-conomic Kontotype','e-conomic Kontotypenavn','Uniconta Momskode','e-conomic Momskode','Sum/Interval','Beregningsudtryk','PrimoKonto','Valuta','EksterntNr','Nøgletalskode','MappingKilde','Status','Handling','Mangler'])},
    {name:'Betalingsbetingelser',headers:['UnicontaNr','UnicontaNavn','UnicontaMetode','UnicontaDage','UnicontaUltimoMaaned','EconomicNr','EconomicNavn','EconomicType','EconomicDage','Forslag','MappingKilde','Status','Handling'],rows:paymentPlan.terms.map(x=>[x.sourceNumber,x.sourceName,x.sourceMethod,x.sourceDays,x.sourceEndOfMonth,x.economicNumber,x.economicName,x.economicType,x.economicDays,x.candidates||'',x.mappingSource||'',x.status,x.handling]),dropdowns:[{columnHeader:'EconomicNr',values:economicPaymentTerms.map(e=>`${clean(e.paymentTermsNumber)} - ${clean(e.name)}`).filter(Boolean)}]},
    {name:'Reskontro preview',headers:['Kildelinje','Type','Side','UnicontaNr','EconomicNr','Dato','Bilag','Faktura','Belob','PostType','Samlekonto','Match','Status'],rows:asRows(reskontroRows,['Kildelinje','Type','Side','UnicontaNr','EconomicNr','Dato','Bilag','Faktura','Belob','PostType','Samlekonto','Match','Status'])},
    {name:'Kladde preview',headers:['Kildelinje','Type','Dato','Bilag','KontoKundeLeverandor','Tekst','Belob','Valuta','Faktura','UnicontaKonto','UnicontaRef'],rows:asRows(kladdeRows,['Kildelinje','Type','Dato','Bilag','KontoKundeLeverandor','Tekst','Belob','Valuta','Faktura','UnicontaKonto','UnicontaRef'])},
    {name:'Regnskabsaar',headers:['Regnskabsaar','EconomicFindes','Status','Handling'],rows:asRows(yearRows,['Regnskabsaar','EconomicFindes','Status','Handling'])},
    {name:'Kassekladder',headers:['JournalNr','Navn','Spaerret','Valgt'],rows:asRows(journalRows,['JournalNr','Navn','Spaerret','Valgt'])}
  ];
  if(vatMode==='gross')sheets.push({name:'Momsplan',headers:['UnicontaMoms','EconomicMoms','Sats','OmvendtBetalingspligt','UnicontaMomskonto','UnicontaModkonto','EconomicMomskonto','EconomicModkonto','Grundlinjer','UdeladteMomslinjer','Afrundingslinjer','Afrunding','Status'],rows:[
    ...(conversion.summary.vatPlan||[]).map(p=>[p.sourceCode,p.economicCode,p.rate,p.reverse?'JA':'NEJ',p.sourceAccount,p.sourceOffsetAccount,p.targetAccount,p.targetOffsetAccount,p.baseLines,p.removedVatLines,p.roundingRows,n2(p.roundingTotal),vatCheck.blockers.some(b=>b.includes(` ${p.economicCode} `))?'STOP':'OK']),
    ...vatCheck.warnings.map(w=>['ADVARSEL','','','','','','','','','','','',w])]});

  sheets.push({name:'Supplering',headers:['Bilag','Dato','Omraade','Finansmodposter','Reskontroposter','DKK-difference','Allerede registreret'],rows:(conversion.summary.supplements||[]).map(a=>[a.voucher,a.date,a.side,a.financeReversals,a.partyRows,a.dkkDifference,a.alreadyImported?'JA':'NEJ'])});
  return {sheets,blockers,warnings,masterdataPlan,paymentPlan,accountStamdata,stats:{missingFinance,missingSummary,missingCustomers:missingCustomers.length,wrongCustomers:wrongCustomers.length,missingSuppliers:missingSuppliers.length,wrongSuppliers:wrongSuppliers.length,missingYears:missingYears.map(x=>x.Regnskabsaar),journalProblem}};
}

export function writeConversionDashboard({root=ROOT,agreement,csvPath,conversion,ecoAccounts,ecoYears,journals,customers,suppliers,customerGroups,supplierGroups,economicPaymentTerms,economicVatAccounts=[],sourceAccountMasterRows,sourcePaymentTerms,targetJournalName,savedPaymentMappings=[],savedAccountMappings,historyCheck=null,sourceCompany=null,exportWorkbook}){
  // Master-data coverage must be independent of journal/history filtering.
  const hf1View=hf1CompleteMasterdataView(conversion,{
    customerMappings:hf1ReadMappingSheet(root,agreement,'Debitorer'),
    supplierMappings:hf1ReadMappingSheet(root,agreement,'Leverandører'),
    accountMappings:savedAccountMappings||hf1LoadAccountMappings(root,agreement)
  });
  conversion=projectMasterdataView(hf1View.conversion);
  historyCheck={...(historyCheck||{}),blockers:[...(historyCheck?.blockers||[]),...hf1View.blockers]};
  console.log('HF2 AKTIV: Hele kildens valgte debitor-/kreditorstamdata kontrolleres: '+conversion.customerRows.length+' debitorer, '+conversion.supplierRows.length+' kreditorer.');

  const spec=buildConversionDashboardSpec({agreement,csvPath,conversion,ecoAccounts,ecoYears,journals,customers,suppliers,customerGroups,supplierGroups,economicPaymentTerms,economicVatAccounts,sourceAccountMasterRows,sourcePaymentTerms,targetJournalName,savedPaymentMappings,savedAccountMappings,historyCheck,sourceCompany});
  const outDir=ensureAgreementData(root,agreement).dashboardDir; fs.mkdirSync(outDir,{recursive:true});
  const jsonPath=path.join(outDir,`dashboard-${agreement}.json`);
  const xlsxPath=path.join(outDir,`EconAgent-Konverteringsdashboard-${agreement}.xlsx`);
  const summaryPath=path.join(outDir,`dashboard-summary-${agreement}.json`);
  fs.writeFileSync(jsonPath,JSON.stringify({sheets:spec.sheets},null,2),'utf8');
  const masterdata=writeMasterdataImportFiles({root,agreement,plan:spec.masterdataPlan,accountRows:spec.accountStamdata,paymentPlan:spec.paymentPlan,conversion});
  const script=path.join(root,'UnicontaImport','Export-PreviewWorkbook.ps1');
  const temporary=path.join(outDir,`dashboard-${agreement}-${process.pid}.xlsx`);
  if(exportWorkbook) exportWorkbook(jsonPath,temporary);
  else {
    const r=spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',script,'-JsonPath',jsonPath,'-OutputPath',temporary],{encoding:'utf8',windowsHide:true});
    if(r.error||r.status!==0) throw new Error(`Dashboard kunne ikke oprettes: ${String(r.stderr||r.stdout||r.error?.message).trim()}`);
  }
  if(!fs.existsSync(temporary)||fs.statSync(temporary).size<1000) throw new Error('Dashboard-generatoren oprettede ikke en gyldig Excel-fil.');
  publishFile(temporary,xlsxPath);
  fs.writeFileSync(summaryPath,JSON.stringify({generatedAt:new Date().toISOString(),agreement,source:conversion.sourceCompany,inputDigest:fileDigest(csvPath),backupDigest:conversion.sourceMasterdata?.backupDigest,mappingDigest:fileDigest(ensureAgreementData(root,agreement).mappingFile),dashboardDigest:fileDigest(xlsxPath),blockers:spec.blockers,stats:spec.stats,masterdata,historyReport:historyCheck?.reportFile||null},null,2),'utf8');
  try{fs.unlinkSync(jsonPath);}catch{}
  return {xlsxPath,summaryPath,blockers:spec.blockers,warnings:spec.warnings,stats:spec.stats,masterdata,accountStamdata:spec.accountStamdata};
}

function periodText(){const f=process.env.ECONAGENT_DATE_FROM||'',t=process.env.ECONAGENT_DATE_TO||'';return `${f||'første dato'} -> ${t||'sidste dato'}`;}

export function openDashboard(xlsxPath){
  if(process.platform!=='win32') return;
  spawnSync('powershell.exe',['-NoProfile','-Command',`Start-Process -FilePath '${String(xlsxPath).replaceAll("'","''")}'`],{encoding:'utf8',windowsHide:true});
}

async function main(){
  const settings=JSON.parse(fs.readFileSync(path.join(ROOT,'config','settings.json'),'utf8'));
  const cfg=JSON.parse(fs.readFileSync(path.join(ROOT,'config','uniconta.json'),'utf8'));
  const imp=JSON.parse(fs.readFileSync(path.join(ROOT,'config','import.json'),'utf8'));
  const agreement=String(process.env.ECONAGENT_AGREEMENT||imp.expectedAgreement||settings.expectedAgreement||'').trim();
  if(!agreement) throw new Error('SIKKERHEDSSTOP: Aftalenummer mangler.');
  const agreementData=ensureAgreementData(ROOT,agreement);
  console.log(`MappingKilde: ${agreementData.mappingFile}`);
  if(!process.env.ECONAGENT_AGREEMENT && String(settings.expectedAgreement||'').trim()!==agreement) throw new Error('SIKKERHEDSSTOP: expectedAgreement er forskelligt i settings/import.');
  console.log(`EconAgent v${VERSION} - KONVERTERINGSDASHBOARD`);
  console.log(`Aftale: ${agreement}`);
  console.log('Dashboardet er READ ONLY og skriver INTET til e-conomic.');
  const inputDir=agreementPaths(ROOT).inputDir;
  const workDir=path.join(agreementPaths(ROOT).workDir,'dashboard-data'); fs.mkdirSync(workDir,{recursive:true});
  const listZipScript=path.join(ROOT,'UnicontaImport','List-ZipEntries.ps1');
  const {csvPath,backupZipPath}=selectInputFiles(inputDir,listZipScript);
  if(!backupZipPath) throw new Error('STOP: Uniconta total-backup ZIP mangler i input-mappen.');
  const conversion=prepareReskontroConversion({root:ROOT,csvPath,backupZip:backupZipPath,workDir});
  const sourceMasterdata=conversion.sourceMasterdata;
  const historyCheck=inspectImportHistory(ROOT,agreement,conversion);
  if(!historyCheck.blockers.length)removePreviouslyImportedVoucherGroups(ROOT,agreement,conversion);
  const outFiles=writeReskontroOutputs({conversion,workDir,agreement});
  console.log(`MappingKilde er seedet fra ${sourceMasterdata.company.name}: ${sourceMasterdata.accounts.length} konti, ${sourceMasterdata.paymentTerms.length} betalingsbetingelser, ${sourceMasterdata.debtors.length} debitorer og ${sourceMasterdata.creditors.length} kreditorer.`);
  if(sourceMasterdata.missingOptionalTables.length)console.log('INFO: Ikke eksporterede valgfri CSV-tabeller: '+sourceMasterdata.missingOptionalTables.join(', ')+'. Ingen tomme stamdata opfindes. Kildeposter og mappings kontrolleres stadig foer import.');
  const {api}=loadCredentials(ROOT,agreement); const baseUrl=settings.apiBaseUrl;
  const self=await getSelfReadonly({baseUrl,...api}); if(String(self.agreementNumber)!==agreement) throw new Error(`SIKKERHEDSSTOP: /self=${self.agreementNumber}, forventet ${agreement}.`);
  const [ecoAccounts,ecoYears,journals,customers,suppliers,customerGroups,supplierGroups,economicPaymentTerms,economicVatAccounts]=await Promise.all([
    getCollection({baseUrl,path:'/accounts',...api}),getCollection({baseUrl,path:'/accounting-years',...api}),getCollection({baseUrl,path:'/journals',...api}),
    getCollection({baseUrl,path:'/customers',...api}),getCollection({baseUrl,path:'/suppliers',...api}),getCollection({baseUrl,path:'/customer-groups',...api}),getCollection({baseUrl,path:'/supplier-groups',...api}),getCollection({baseUrl,path:'/payment-terms',...api}),getCollection({baseUrl,path:'/vat-accounts',...api})
  ]);
  const savedPaymentMappings=loadPaymentMappings(ROOT,agreement);
  const result=writeConversionDashboard({root:ROOT,agreement,csvPath,conversion,ecoAccounts,ecoYears,journals,customers,suppliers,customerGroups,supplierGroups,economicPaymentTerms,economicVatAccounts,sourceAccountMasterRows:sourceMasterdata.accounts,sourcePaymentTerms:sourceMasterdata.paymentTerms,targetJournalName:imp.targetJournalName,savedPaymentMappings,savedAccountMappings:loadAccountMappings(ROOT,agreement),historyCheck,sourceCompany:conversion.sourceCompany});
  // Ryd gamle preview-artefakter fra OUTPUT. Dashboardet er den samlede kontrolvisning.
  fs.rmSync(path.join(agreementData.outputDir,`EconAgent-Kladde-og-bilag-preview-${agreement}.xlsx`),{force:true});
  console.log(`\nDashboard: ${result.xlsxPath}`);
  if(result.masterdata.customers.missing||result.masterdata.suppliers.missing||result.masterdata.accounts?.missing||result.masterdata.paymentTerms?.used){
    console.log(`Stamdata: ${result.masterdata.customers.ready}/${result.masterdata.customers.missing} manglende debitorer er klar i importfil.`);
    console.log(`Stamdata: ${result.masterdata.suppliers.ready}/${result.masterdata.suppliers.missing} manglende kreditorer er klar i importfil.`);
    if(result.masterdata.accounts?.missing) console.log(`Stamdata: ${result.masterdata.accounts.ready}/${result.masterdata.accounts.missing} manglende konti er klar i kontoplan-importfil.`);
    if(result.masterdata.customerFile) console.log(`Kundeimport: ${result.masterdata.customerFile}`);
    if(result.masterdata.supplierFile) console.log(`Leverandoerimport: ${result.masterdata.supplierFile}`);
    if(result.masterdata.customerContactFile) console.log(`Kundekontakter: ${result.masterdata.customerContactFile}`);
    if(result.masterdata.supplierContactFile) console.log(`Leverandoerkontakter: ${result.masterdata.supplierContactFile}`);
    if(result.masterdata.accountFile) console.log(`Kontoplan stamdata: ${result.masterdata.accountFile}`);
    if(result.masterdata.accountImportFile) console.log(`Kontoplan importklar: ${result.masterdata.accountImportFile}`);
    if(result.masterdata.paymentFile) console.log(`Betalingsbetingelser: ${result.masterdata.paymentFile}`);
    if(result.masterdata.customers.review||result.masterdata.suppliers.review) console.log('Poster markeret KONTROLLER mangler entydig gruppe/momszone og er derfor ikke taget med i importfilen.');
  }
  const accountProblems=result.accountStamdata?.filter(r=>r.Mangler&&!['sum','suminterval','overskrift'].includes(clean(r.UnicontaKontotype).toLowerCase()))||[];
  if(accountProblems.length){
    console.log('\nKONTOPLAN - KONKRETE MANGLER:');
    for(const r of accountProblems)console.log('  Konto '+r['Kontonr.']+': '+r.Mangler);
    console.log('Ret manglende momskoder i fanen Momskoder; gem under [4] MAPPINGS -> [2].');
  }
  if(result.warnings?.length)box('warn','DASHBOARD ADVARSEL',result.warnings);
  if(result.blockers.length){box('stop','DASHBOARD STOP',[...result.blockers.map(b=>'• '+b),'','Ret manglerne og kør dashboardet igen.']);process.exitCode=2;}
  else box('ok','DASHBOARD OK',['Alle obligatoriske kontroller er OK. Import kan køres.']);
  // Nyeste brugerfiler publiceres direkte i output, og STATUS.txt opdateres.
  const gross=conversion.summary?.vatMode==='gross';
  publishLatest(ROOT,agreement,[{from:result.xlsxPath,name:'Dashboard.xlsx'},{from:outFiles.importCsv,name:'Importfil.csv'},...(gross?[{from:outFiles.vatPlanCsv,name:'Momsplan.csv'}]:[])],{remove:gross?[]:['Momsplan.csv']});
  // Den gamle SENESTE-mappe er udfaset; output er brugerens arbejdsmappe.
  fs.rmSync(path.join(agreementData.agreementDir,'SENESTE'),{recursive:true,force:true});
  recordStatus(ROOT,agreement,'KONTROL',{result:result.blockers.length?'STOP':'OK',detail:agreementData.dashboardDir,
    text:`${periodText()} | ${gross?'BRUTTO':'NETTO'} | ${conversion.rows.length} nye linjer, ${historyCheck.skippedGroups||0} grupper allerede importeret${historyCheck.otherModeGroups?` (heraf ${historyCheck.otherModeGroups} i anden momstilstand)`:''}${result.blockers.length?` | ${result.blockers.length} stop: ${result.blockers[0]}`:''}`});
  openDashboard(result.xlsxPath);
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  main().catch(e=>{
    const a=String(process.env.ECONAGENT_AGREEMENT||'').trim();
    if(a)recordStatus(ROOT,a,'KONTROL',{result:'STOP',text:`${periodText()} | ${e?.message||String(e)}`});
    stopBox(e?.message||String(e));process.exitCode=1;
  });
}
