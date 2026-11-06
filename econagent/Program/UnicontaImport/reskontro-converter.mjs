// ECONAGENT-HF2-20261015
import {legacyFullScope as hf1LegacyFullScope} from '../src/reskontro-hf1.mjs';
import {resolveDefaultGroups,buildReskontroPlan} from '../src/reskontro-hf2.mjs';
import fs from 'node:fs';
import {loadImportMaster} from '../src/import-master.mjs';
import path from 'node:path';
import { readUnicontaCsv, parseDanishNumber, parseUnicontaDate } from './uniconta-parser.mjs';
import { ensurePartyMappings, seedAgreementMappingSource, loadAccountMappings } from '../src/mapping-store.mjs';
import { loadUnicontaMasterdata } from '../src/uniconta-masterdata.mjs';
import { buildSourceSnapshots, sourceGroupId } from '../src/source-snapshots.mjs';
import { validateSourceScope, bindSourceScope } from '../src/import-history.mjs';
import { ensureAgreementData } from '../src/agent-data.mjs';
import { PROGRAM_ROOT } from '../src/paths.mjs';
import { vatModeFromEnv, applyGrossVat } from './gross-vat.mjs';

function fmtIso(d){return d.toISOString().slice(0,10);}
function fmtDate(d){return `${String(d.getUTCDate()).padStart(2,'0')}.${String(d.getUTCMonth()+1).padStart(2,'0')}.${d.getUTCFullYear()}`;}
function clean(v){return String(v??'').trim();}
function envIso(name){const v=clean(process.env[name]);if(!v)return '';if(!/^\d{4}-\d{2}-\d{2}$/.test(v))throw new Error(`STOP: ${name} skal være YYYY-MM-DD.`);return v;}
function inPeriod(iso,from,to){return (!from||iso>=from)&&(!to||iso<=to);}
function amtKey(n){return Number(n).toFixed(2);}
function signOf(n){return n>0?1:n<0?-1:0;}
function csvCell(v){const s=String(v??'');return /[;"\r\n]/.test(s)?`"${s.replaceAll('"','""')}"`:s;}
function writeCsv(file,headers,rows){const lines=[headers.map(csvCell).join(';')];for(const r of rows)lines.push(headers.map(h=>csvCell(r[h]??'')).join(';'));fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,Buffer.concat([Buffer.from([0xEF,0xBB,0xBF]),Buffer.from(lines.join('\r\n')+'\r\n','utf8')]));}

function buildTxPool(rows,side){
  return rows.map((r,i)=>({
    side,index:i,used:false,account:clean(r.Account),date:fmtIso(parseUnicontaDate(r.Date)),voucher:clean(r.Voucher),invoice:clean(r.Invoice)||'0',postType:clean(r.PostType),amount:parseDanishNumber(r.Amount),amountCur:parseDanishNumber(r.AmountCur),currency:clean(r.Currency),exchangeRegulated:parseDanishNumber(r.ExchangeRegulated),text:clean(r.Text),raw:r
  }));
}
function findTx(pool,src){
  const base=pool.filter(t=>!t.used&&t.side===src.side&&t.account===src.party&&t.date===src.isoDate&&t.voucher===src.voucher);
  let cand=base.filter(t=>t.invoice===src.invoice&&Math.abs(t.amount-src.amount)<0.011); let method='exact';
  if(cand.length!==1){cand=base.filter(t=>Math.abs(t.amount-src.amount)<0.011);method='no-invoice';}
  if(cand.length!==1){cand=base.filter(t=>signOf(t.amount)===signOf(src.amount));method='same-sign';}
  if(cand.length!==1){cand=base;method='unique-base';}
  if(cand.length!==1)return{tx:null,method,candidates:base};
  cand[0].used=true;return{tx:cand[0],method,candidates:base};
}
function targetType(side,postType){
  if(side==='Kreditor'){
    if(postType==='Faktura'||postType==='Kreditnota')return 'Leverandørfaktura';
    if(postType==='Betaling')return 'Leverandørbetaling';
  }
  if(side==='Debitor'){
    if(postType==='Faktura'||postType==='Kreditnota')return 'Manuel kundefaktura';
    if(postType==='Betaling')return 'Kundeindbetaling';
  }
  return null;
}
function saveMap(file,obj){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(obj,null,2),'utf8');}
function agreementFrom(root){
  const env=clean(process.env.ECONAGENT_AGREEMENT); if(/^\d+$/.test(env)) return env;
  try{const x=JSON.parse(fs.readFileSync(path.join(root,'config','import.json'),'utf8'));const a=clean(x.expectedAgreement);if(/^\d+$/.test(a))return a;}catch{}
  throw new Error('Aftalenummer mangler til aftalespecifik reskontro-mapping.');
}


export function prepareReskontroConversion({root,csvPath,backupZip,workDir,sourceMasterdata}){
  const hf1Scope=hf1LegacyFullScope();

  const src=readUnicontaCsv(csvPath);
  const required=['Beløb','Dato','Konto','Kontotype','Bilag','Faktura','Bogføringsnummer','Tekst','Oprindelse','Debitor/Kreditor','Ref til fysisk bilag'];
  for(const h of required)if(!src.headers.includes(h))throw new Error(`STOP: Kildedata mangler feltet '${h}'.`);
  const vatMode=vatModeFromEnv();
  if(vatMode==='gross')for(const h of ['Moms','Momsbeløb','Grundbeløb'])if(!src.headers.includes(h))throw new Error(`STOP: Bruttotilstand kræver feltet '${h}' i Finansposter.`);
  // v2.3.0: momsoplysninger læses altid, når felterne findes, så den anden momstilstand
  // kan beregnes til genkendelse i ImportHistorik. Output i netto er uændret.
  const hasVatCols=['Moms','Momsbeløb','Grundbeløb'].every(h=>src.headers.includes(h));let altInvalid=false;
  const agreement=agreementFrom(root);
  const rawData=sourceMasterdata||loadUnicontaMasterdata({root,backupZip,workDir,csvPath});
  const data=resolveDefaultGroups(rawData);
  // Snapshots below use unchanged raw GL data, never a derived account type.
  data.financeRows=src.rows;
  validateSourceScope(root,agreement,data.company);
  bindSourceScope(root,agreement,data.company);
  const sourceSnapshots=buildSourceSnapshots(src.rows);
  seedAgreementMappingSource(root,agreement,{sourceMasterdata:data});
  const accountMappings=loadAccountMappings(root,agreement);
  const mappedAccount=no=>{
    const value=clean(accountMappings.accounts.get(clean(no))?.EconomicKonto);
    if(!/^[1-9]\d{0,8}$/.test(value))throw new Error(`Konti: permanent mapping mangler/er ugyldig for ${no}.`);
    return value;
  };
  const tables={'DebtorTransClient.csv':data.debtorTransactions,'CreditorTransClient.csv':data.creditorTransactions,'DebtorClient.csv':data.debtors,'CreditorClient.csv':data.creditors,'DebtorGroupClient.csv':data.debtorGroups,'CreditorGroupClient.csv':data.creditorGroups};
  const periodFrom=envIso('ECONAGENT_DATE_FROM');
  const periodTo=envIso('ECONAGENT_DATE_TO');
  if(periodFrom&&periodTo&&periodFrom>periodTo)throw new Error('STOP: Fra-dato ligger efter til-dato.');
  const hf2Plan=buildReskontroPlan(src.rows,data,{from:periodFrom,to:periodTo});
  fs.mkdirSync(workDir,{recursive:true});
  fs.writeFileSync(path.join(workDir,'HF2-afstemning.json'),JSON.stringify({patch:'HF2',agreement,period:{from:periodFrom,to:periodTo},matched:hf2Plan.matchedCount,transactions:hf2Plan.transactionCount,consolidatedAdjustments:hf2Plan.adjustmentCount,defaultGroups:data.hf2DefaultGroupAudit,entries:hf2Plan.audit,unmatched:hf2Plan.unmatched},null,2),'utf8');
  console.log('HF2: '+hf2Plan.matchedCount+'/'+hf2Plan.transactionCount+' reskontroposter afstemt. '+hf2Plan.adjustmentCount+' dokumenterede samlekontojusteringer medtaget i reskontrobeloeb.');
  const debtors=new Map(tables['DebtorClient.csv'].map(r=>[clean(r.Account),r]));
  const creditors=new Map(tables['CreditorClient.csv'].map(r=>[clean(r.Account),r]));
  const debtorGroups=new Map(tables['DebtorGroupClient.csv'].map(r=>[clean(r.Group),r]));
  const creditorGroups=new Map(tables['CreditorGroupClient.csv'].map(r=>[clean(r.Group),r]));
  const nonOpeningRows=src.rows.filter(r=>clean(r['Bogføringsnummer'])!=='0');
  const sourceRows=nonOpeningRows.filter(r=>{const d=parseUnicontaDate(r.Dato);return d&&inPeriod(fmtIso(d),periodFrom,periodTo);});
  const skippedOpeningRows=src.rows.filter(r=>clean(r['Bogføringsnummer'])==='0');
  const skippedPeriodRows=nonOpeningRows.length-sourceRows.length;
  const debtorAccounts=new Set(),creditorAccounts=new Set();
  for(const m of hf2Plan.matches.values()){if(m.side==='Debitor')debtorAccounts.add(m.party);else creditorAccounts.add(m.party);}
  const debtorNames=new Map([...debtorAccounts].map(n=>[n,clean(debtors.get(n)?.Name)]));
  const creditorNames=new Map([...creditorAccounts].map(n=>[n,clean(creditors.get(n)?.Name)]));
  const debtorMapInfo=ensurePartyMappings(root,agreement,{kind:'customer',sourceAccounts:debtorAccounts,names:debtorNames,start:800000001});
  const creditorMapInfo=ensurePartyMappings(root,agreement,{kind:'supplier',sourceAccounts:creditorAccounts,names:creditorNames,start:900000001});
  const debtorNumberMap=debtorMapInfo.map, creditorNumberMap=creditorMapInfo.map;
  const mapsDir=path.join(workDir,'maps');
  saveMap(path.join(mapsDir,'debtor-number-map.json'),debtorNumberMap);
  saveMap(path.join(mapsDir,'creditor-number-map.json'),creditorNumberMap);

  const rows=[],matchAudit=[],errors=[],accounts=new Set(),years=new Set();let debit=0,credit=0,sum=0;
  for(const r of sourceRows){
    if(hf2Plan.skip.has(r.__rowNumber))continue;
    const hf2Match=hf2Plan.matches.get(r.__rowNumber);
    const d=parseUnicontaDate(r.Dato);const amount=parseDanishNumber(r['Beløb']);const dr=parseDanishNumber(r['Debet']);const cr=parseDanishNumber(r['Kredit']);
    if(!d||![amount,dr,cr].every(Number.isFinite))throw new Error(`STOP: Ugyldig dato/beløb på kildelinje ${r.__rowNumber}.`);
    const voucher=clean(r.Bilag),account=clean(r.Konto),text=clean(r.Tekst),invoice=clean(r.Faktura)||'0',origin=clean(r.Oprindelse),party=clean(r['Debitor/Kreditor']);
    const accountType=clean(r.Kontotype);
    const side=hf2Match?.side||origin;
    if(!/^\d{1,9}$/.test(voucher))throw new Error(`STOP: Bilagsnummer '${voucher}' på linje ${r.__rowNumber} kan ikke importeres.`);
    if(!/^\d{1,9}$/.test(account))throw new Error(`STOP: Finanskonto '${account}' på linje ${r.__rowNumber} er ugyldig.`);
    const isoDate=fmtIso(d);years.add(d.getUTCFullYear());
    let type='Finansbilag',targetAccount=mappedAccount(account),postType='',matchMethod='',sourceControlAccount='',matchedInvoice='',outputAmount=amount,outputAmountForeign=amount,outputCurrency='DKK';
    if(hf2Match){
      const found={tx:hf2Match.tx,method:'HF2-STABLE-SOURCE'};
      postType=found.tx.postType;matchMethod=found.method;matchedInvoice=found.tx.invoice;type=hf2Match.type;
      outputAmount=found.tx.amount;
      outputCurrency=found.tx.currency||'DKK';
      outputAmountForeign=(found.tx.currency&&Math.abs(found.tx.amountCur)>0.000001)?found.tx.amountCur:found.tx.amount;
      if(!type){errors.push(`Linje ${r.__rowNumber}: ukendt ${side} PostType '${postType}'.`);continue;}
      targetAccount=side==='Debitor'?debtorNumberMap[party]:creditorNumberMap[party];sourceControlAccount=account;
      matchAudit.push({sourceRow:r.__rowNumber,side,sourceParty:party,targetParty:targetAccount,date:isoDate,voucher,sourceInvoice:invoice,backupInvoice:found.tx.invoice,sourceAmount:amtKey(amount),backupAmount:amtKey(found.tx.amount),postType,type,matchMethod,sourceControlAccount,adjustmentAmount:hf2Match.adjustmentAmount,adjustmentRows:hf2Match.adjustmentRows});
    } else accounts.add(targetAccount);
    let vatInfo=hasVatCols?{code:clean(r.Moms),amount:parseDanishNumber(r['Momsbeløb']),base:parseDanishNumber(r['Grundbeløb'])}:null;
    if(vatInfo&&vatInfo.code&&![vatInfo.amount,vatInfo.base].every(Number.isFinite)){
      if(vatMode==='gross'){errors.push(`Linje ${r.__rowNumber}: ugyldigt Momsbeløb/Grundbeløb.`);continue;}
      altInvalid=true;vatInfo=null;
    }
    const bestInvoice=(matchedInvoice&&matchedInvoice!=='0')?matchedInvoice:(invoice!=='0'?invoice:'');
    const invoiceOut=(type==='Kundeindbetaling'||type==='Leverandørbetaling')?'':bestInvoice;
    rows.push({sourceRow:r.__rowNumber,sourceGroupId:sourceGroupId(r),type,date:fmtDate(d),isoDate,voucher,account:targetAccount,text,amount:outputAmount,amountForeign:outputAmountForeign,currency:outputCurrency,invoice:invoiceOut,side,party,sourceAccount:account,sourceControlAccount,physicalRef:clean(r['Ref til fysisk bilag']),...(vatInfo&&vatInfo.code?{_vat:vatInfo}:{})});
  }
  let vatResult=null,alternateRows=null;const alternateMode=vatMode==='gross'?'net':'gross';
  const stripVat=list=>list.map(({_vat,...x})=>x);
  if(!errors.length){
    const vatOpts={vatMaster:new Map((data.vats||[]).map(v=>[clean(v.Vat),v])),vatMappings:accountMappings.vats,mappedAccount};
    if(vatMode==='gross'){
      alternateRows=stripVat(rows);
      vatResult=applyGrossVat(rows,vatOpts);
      errors.push(...vatResult.errors);
      rows.splice(0,rows.length,...vatResult.rows);
    }else{
      // Bruttoversionen bruges kun til genkendelse. Kan den ikke dannes, genkendes intet.
      // Grupper med momsfejl forbliver uomregnede og kan derfor aldrig matche en bruttohistorik.
      if(hasVatCols&&!altInvalid)alternateRows=applyGrossVat(rows,vatOpts).rows;
      rows.splice(0,rows.length,...stripVat(rows));
    }
  }
  const unused=hf2Plan.unmatched;
  fs.writeFileSync(path.join(workDir,'reskontro-uden-finansmatch.json'),JSON.stringify({createdAt:new Date().toISOString(),period:{from:periodFrom,to:periodTo},count:unused.length,entries:unused},null,2),'utf8');
  if(unused.length)console.warn('HF2: '+unused.length+' reskontroposter uden finansmatch; dashboard og import er blokeret.');
  sum=rows.reduce((a,r)=>a+r.amount,0);debit=rows.reduce((a,r)=>a+(r.amount>0?r.amount:0),0);credit=rows.reduce((a,r)=>a+(r.amount<0?-r.amount:0),0);
  if(Math.abs(sum)>0.01||Math.abs(debit-credit)>0.01)errors.push(`Importdata balancerer ikke. Netto=${sum.toFixed(2)}, debet-kredit=${(debit-credit).toFixed(2)}.`);
  if(errors.length)throw new Error(`RESKONTRO-KONVERTERING STOPPET:\n- ${errors.join('\n- ')}`);

  const customerRows=[];for(const srcNo of [...debtorAccounts].sort()){
    const r=debtors.get(srcNo);if(!r)throw new Error(`Debitor ${srcNo} findes ikke i DebtorClient.csv.`);const group=clean(r.Group);const g=debtorGroups.get(group);if(!g)throw new Error(`Debitorgruppe ${group} findes ikke i DebtorGroupClient.csv.`);
    customerRows.push({SourceNumber:srcNo,CustomerNumber:debtorNumberMap[srcNo],NumberMappingSource:debtorMapInfo.sources[srcNo]||'',Group:group,SummaryAccount:mappedAccount(g.SummeryAccount),Name:clean(r.Name),Address:clean(r.Address1),Address2:clean(r.Address2),Address3:clean(r.Address3),VatZone:clean(r.VatZone),CountryCode:clean(r.Country),ContactPerson:clean(r.ContactPerson),Zip:clean(r.ZipCode),City:clean(r.City),Country:clean(r.CountryName||r.Country),CVR:clean(r.CompanyRegNo||r.VatNumber),Currency:clean(r.Currency)||'DKK',PaymentTerm:clean(r.Payment),PaymentMethod:clean(r.PaymentMethod),PaymentId:clean(r.PaymentId),Email:clean(r.InvoiceEmail||r.ContactEmail),Phone:clean(r.Phone),MobilePhone:clean(r.MobilPhone),EAN:clean(r.EAN)});
  }
  const supplierRows=[];for(const srcNo of [...creditorAccounts].sort()){
    const r=creditors.get(srcNo);if(!r)throw new Error(`Kreditor ${srcNo} findes ikke i CreditorClient.csv.`);const group=clean(r.Group);const g=creditorGroups.get(group);if(!g)throw new Error(`Kreditorgruppe ${group} findes ikke i CreditorGroupClient.csv.`);
    supplierRows.push({SourceNumber:srcNo,SupplierNumber:creditorNumberMap[srcNo],NumberMappingSource:creditorMapInfo.sources[srcNo]||'',Group:group,SummaryAccount:mappedAccount(g.SummeryAccount),Name:clean(r.Name),Address:clean(r.Address1),Address2:clean(r.Address2),Address3:clean(r.Address3),VatZone:clean(r.VatZone),CountryCode:clean(r.Country),ContactPerson:clean(r.ContactPerson),Zip:clean(r.ZipCode),City:clean(r.City),Country:clean(r.CountryName||r.Country),CVR:clean(r.CompanyRegNo||r.VatNumber),Currency:clean(r.Currency)||'DKK',PaymentTerm:clean(r.Payment),PaymentMethod:clean(r.PaymentMethod),PaymentId:clean(r.PaymentId),Email:clean(r.InvoiceEmail||r.ContactEmail),Phone:clean(r.Phone),MobilePhone:clean(r.MobilPhone),EAN:clean(r.EAN),BankAccount:clean(r.BankAccount),SWIFT:clean(r.SWIFT)});
  }
  const contactRows=data.contacts;
  const customerContacts=[],supplierContacts=[];
  for(const c of contactRows){
    const side=clean(c.DCType), srcNo=clean(c.DCAccount), name=clean(c.Name); if(!srcNo||!name) continue;
    const common={SourceNumber:srcNo,Name:name,Email:clean(c.Email),Phone:clean(c.Mobil||c.Phone),Title:clean(c.Title),Invoice:clean(c.Invoice),AccountStatement:clean(c.AccountStatement),CollectionLetter:clean(c.CollectionLetter),Offer:clean(c.Offer),Confirmation:clean(c.Confirmation),EAN:clean(c.EAN)};
    if(side==='Debitor' && debtorNumberMap[srcNo]) customerContacts.push({...common,TargetNumber:debtorNumberMap[srcNo]});
    if(side==='Kreditor' && creditorNumberMap[srcNo]) supplierContacts.push({...common,TargetNumber:creditorNumberMap[srcNo]});
  }
  const summary={unmatchedReskontroRows:unused.length,hf2AdjustmentRows:hf2Plan.adjustmentCount,hf2MatchedTransactions:hf2Plan.matchedCount,sourceRows:src.rows.length,selectedSourceRows:sourceRows.length,skippedOpeningRows:skippedOpeningRows.length,skippedPeriodRows,period:{from:periodFrom||null,to:periodTo||null},convertedRows:rows.length,financeRows:rows.filter(r=>r.type==='Finansbilag').length,manualCustomerInvoices:rows.filter(r=>r.type==='Manuel kundefaktura').length,customerPayments:rows.filter(r=>r.type==='Kundeindbetaling').length,supplierInvoices:rows.filter(r=>r.type==='Leverandørfaktura').length,supplierPayments:rows.filter(r=>r.type==='Leverandørbetaling').length,debtorCount:customerRows.length,creditorCount:supplierRows.length,matchedReskontroRows:matchAudit.length,debit,credit,years:[...years].sort(),financeAccounts:[...accounts].sort()};
  if(vatMode==='gross'){
    summary.financeAccounts=[...new Set(rows.filter(r=>r.type==='Finansbilag').map(r=>String(r.account)))].sort();
    Object.assign(summary,{vatMode,vatPlan:vatResult?.vatPlan||[],vatCodedRows:rows.filter(r=>r.vatCode).length,removedVatLines:vatResult?.removedVatLines||0,vatRoundingRows:vatResult?.roundingRows||0});
  }
  summary.unmatchedReskontroRows=unused.length;
  summary.conversionScope=hf1Scope;
  summary.hf1ClassifiedRows=0;
  const hf1UnmatchedReskontro=unused.map(t=>({side:t.side,account:t.account,date:t.date,voucher:t.voucher,invoice:t.invoice,amount:t.amount,postType:t.postType}));
  return{hf1UnmatchedReskontro,rows,alternateRows,alternateMode,customerRows,supplierRows,customerContacts,supplierContacts,matchAudit,summary,debtorNumberMap,creditorNumberMap,sourceCompany:data.company,sourceSnapshots,sourceMasterdata:data,accountMappings};
}

export function writeReskontroOutputs({conversion,workDir,agreement,root=PROGRAM_ROOT}){
  const outputDir=ensureAgreementData(root,agreement).outputDir;
  fs.mkdirSync(workDir,{recursive:true});
  const importCsv=path.join(outputDir,`EconAgent-reskontro-import-${agreement}.csv`);
  const gross=conversion.summary?.vatMode==='gross';
  // Faelles Agent-master: altid 10 kolonner. Kolonne 10 er tom ved NETTO.
  const headers=loadImportMaster().columns;
  const out=conversion.rows.map(r=>({
    'Type':r.type,'Dato':r.date,'Konto/Kunde/Leverandør':r.account,'Bilagsnr.':r.voucher,
    'Tekst':r.text,'Beløb (DKK)':Number(r.amount).toFixed(2).replace('.',','),
    'Valuta':r.currency,'Beløb':Number(r.amountForeign).toFixed(2).replace('.',','),
    'Momskode':gross?(r.vatCode||''):'','Modkonto':'','Modkonto-momskode':'',
    'Fakturanr.':r.invoice,'Forfaldsdato':''}));
  if(!gross&&conversion.rows.some(r=>r.vatCode))throw new Error('STOP: Nettofil må ikke indeholde momskoder.');
  writeCsv(importCsv,headers,out);
  const auditCsv=path.join(workDir,'reskontro-match-audit.csv');writeCsv(auditCsv,['sourceRow','side','sourceParty','targetParty','date','voucher','sourceInvoice','backupInvoice','sourceAmount','backupAmount','postType','type','matchMethod','sourceControlAccount'],conversion.matchAudit);
  // Preview-/kontrolfiler hører til work, ikke brugerens OUTPUT-arbejdsmappe.
  const customersCsv=path.join(workDir,'e-conomic-kunder-preview.csv');writeCsv(customersCsv,['SourceNumber','CustomerNumber','Group','SummaryAccount','Name','Address','Zip','City','Country','CVR','Currency','PaymentTerm','Email'],conversion.customerRows);
  const suppliersCsv=path.join(workDir,'e-conomic-leverandoerer-preview.csv');writeCsv(suppliersCsv,['SourceNumber','SupplierNumber','Group','SummaryAccount','Name','Address','Zip','City','Country','CVR','Currency','PaymentTerm','Email'],conversion.supplierRows);
  for(const old of ['e-conomic-kunder-preview.csv','e-conomic-leverandoerer-preview.csv']) fs.rmSync(path.join(outputDir,old),{force:true});
  const summaryJson=path.join(workDir,'reskontro-summary.json');fs.writeFileSync(summaryJson,JSON.stringify(conversion.summary,null,2),'utf8');
  let vatPlanCsv='';
  if(gross){vatPlanCsv=path.join(workDir,'momsplan.csv');writeCsv(vatPlanCsv,['sourceCode','economicCode','rate','reverse','sourceAccount','sourceOffsetAccount','targetAccount','targetOffsetAccount','baseLines','removedVatLines','roundingRows','roundingTotal'],conversion.summary.vatPlan||[]);}
  return{importCsv,auditCsv,customersCsv,suppliersCsv,summaryJson,vatPlanCsv};
}
