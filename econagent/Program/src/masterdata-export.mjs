// M2: new customer/supplier import files always use DKK. Source fields remain intact.
import {BOOKING_CURRENCY} from './conversion-options.mjs';
// EconAgent M1 - live Convert master; customer mappings never override standard types.
import {targetMetricFromConvert} from './convert-master.mjs';
// ECONAGENT F13 - CENTRAL MASTER, VERIFICERET CSV
import { accountTypeFromMaster, targetTypeFromMaster } from './account-type-master.mjs';
// ECONAGENT F10 - sumfra, gule strukturforslag og genkoersel
// ECONAGENT F9 - valideret konvertering
import { resolveVat } from './vat-policy.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ensureAgreementData } from './agent-data.mjs';
import { agreementPaths, PROGRAM_ROOT } from './paths.mjs';

function clean(v){ return String(v ?? '').trim(); }
function norm(v){ return clean(v).toLocaleLowerCase('da-DK').replace(/\s+/g,' ').trim(); }
function csvCell(v){ const s=String(v ?? ''); return /[;"\r\n]/.test(s) ? `"${s.replaceAll('"','""')}"` : s; }
function writeCsv(file, headers, rows){
  fs.mkdirSync(path.dirname(file), {recursive:true});
  const lines=[headers.map(csvCell).join(';')];
  for(const r of rows) lines.push(headers.map(h=>csvCell(r[h] ?? '')).join(';'));
  fs.writeFileSync(file, Buffer.concat([Buffer.from([0xEF,0xBB,0xBF]), Buffer.from(lines.join('\r\n')+'\r\n','utf8')]));
}

const EU_CODES=new Set(['AT','BE','BG','HR','CY','CZ','DE','DK','EE','ES','FI','FR','GR','EL','HU','IE','IT','LT','LU','LV','MT','NL','PL','PT','RO','SE','SI','SK']);
const EU_NAMES=new Set(['austria','belgium','bulgaria','croatia','cyprus','czech republic','czechia','germany','denmark','estonia','spain','finland','france','greece','hungary','ireland','italy','lithuania','luxembourg','latvia','malta','netherlands','holland','poland','portugal','romania','sweden','slovenia','slovakia','østrig','belgien','bulgarien','kroatien','cypern','tjekkiet','tyskland','danmark','estland','spanien','finland','frankrig','grækenland','ungarn','irland','italien','litauen','luxembourg','letland','malta','holland','nederlandene','polen','portugal','rumænien','sverige','slovenien','slovakiet']);

export function inferVatZone(row, side='customer'){
  const z=clean(row?.VatZone).toLowerCase();
  if(z){
    if(z.includes('uden moms')) return side==='customer' ? '4' : '';
    if(z.includes('indland')) return '1';
    if(z==='eu' || z.startsWith('eu ') || z.startsWith('eu(') || z.startsWith('eu-')) return '2';
    if(z.includes('udland') || z.includes('øvrig') || z.includes('ovrig')) return '3';
  }
  const code=clean(row?.CountryCode).toUpperCase();
  const name=clean(row?.Country).toLowerCase();
  if(code==='DK' || name==='denmark' || name==='danmark') return '1';
  if(EU_CODES.has(code) || EU_NAMES.has(name)) return '2';
  if(code || name) return '3';
  return '';
}

export function resolveGroupBySummary(groupRows, numberField, expectedAccount){
  const matches=groupRows.filter(g=>clean(g?.account?.accountNumber)===clean(expectedAccount));
  if(matches.length!==1) return {groupNumber:'', status:matches.length===0?'MANGLER GRUPPE':'FLERE GRUPPER', matches};
  return {groupNumber:clean(matches[0]?.[numberField]), status:'OK', matches};
}

export function paymentSourceSignature(src={}){
  return [norm(src.Name),norm(src.PaymentMethod),clean(src.Days),clean(src.EndOfMonth)].join('|');
}

export function buildPaymentTermPlan({conversion, sourcePaymentTerms=[], economicPaymentTerms=[], savedMappings=[], agreement}){
  const sourceByNo=new Map(sourcePaymentTerms.map(r=>[clean(r.Payment),r]));
  const saved=savedMappings||[];
  const mappingByNumber=new Map(saved.filter(x=>clean(x?.sourceNumber)).map(x=>[clean(x.sourceNumber),x]));
  const immediate=economicPaymentTerms.filter(e=>norm(e.paymentTermsType)==='net' && Number(e.daysOfCredit??-1)===0);
  const blankFallback=immediate.length===1 ? {
    sourceNumber:'',sourceName:'(tom i Uniconta)',sourceMethod:'',sourceDays:'',sourceEndOfMonth:'',
    economicNumber:clean(immediate[0].paymentTermsNumber),economicName:clean(immediate[0].name),economicType:clean(immediate[0].paymentTermsType),economicDays:clean(immediate[0].daysOfCredit),
    candidates:'',mappingSource:'FALLBACK KUN VED TOM BETALINGSBETINGELSE',status:'OK',handling:'INGEN'
  } : null;
  const used=[...new Set([...conversion.customerRows.map(r=>clean(r.PaymentTerm)),...conversion.supplierRows.map(r=>clean(r.PaymentTerm))].filter(Boolean))].sort();
  const terms=[]; const map=new Map();
  for(const no of used){
    const src=sourceByNo.get(no);
    if(!src){ terms.push({sourceNumber:no,sourceName:'',sourceMethod:'',sourceDays:'',sourceEndOfMonth:'',economicNumber:'',economicName:'',economicType:'',economicDays:'',status:'MANGLER I UNICONTA BACKUP',handling:'KONTROLLER KILDEDATA'}); continue; }
    let match=null; let mappingSource='';
    const sig=paymentSourceSignature(src);
    const savedCandidate=mappingByNumber.get(no);
    if(savedCandidate && clean(savedCandidate.lastValidatedAgreement)===String(agreement) && (!savedCandidate.sourceSignature || savedCandidate.sourceSignature===sig) && savedCandidate?.target){
      let candidates=[];
      if(clean(savedCandidate.lastValidatedEconomicNumber)) candidates=economicPaymentTerms.filter(e=>clean(e.paymentTermsNumber)===clean(savedCandidate.lastValidatedEconomicNumber));
      if(candidates.length===1){ match=candidates[0]; mappingSource='GEMT MAPPING'; }
    }
    const sameDays=economicPaymentTerms.filter(e=>Number(e.daysOfCredit??-999)===Number(src.Days??-998));
    const candidates=match?'':sameDays.slice(0,6).map(e=>`${e.paymentTermsNumber} ${e.name}`).join(' | ');
    const row={sourceNumber:no,sourceName:clean(src.Name),sourceMethod:clean(src.PaymentMethod),sourceDays:clean(src.Days),sourceEndOfMonth:clean(src.EndOfMonth),economicNumber:match?clean(match.paymentTermsNumber):'',economicName:match?clean(match.name):'',economicType:match?clean(match.paymentTermsType):'',economicDays:match?clean(match.daysOfCredit):'',candidates,mappingSource,status:match?'OK':'MANGLER/MAPNING',handling:match?'INGEN':'UDFYLDT I UNICONTA: SKAL MAPPES I DASHBOARD OG GEMMES MED [M]'};
    terms.push(row); if(match) map.set(no,row);
  }
  return {terms,map,missing:terms.filter(x=>x.status!=='OK'),blankFallback};
}

function paymentForSource(paymentPlan, paymentTerm){
  const key=clean(paymentTerm);
  if(key) return paymentPlan?.map?.get(key) || null;
  return paymentPlan?.blankFallback || null;
}

function customerImportRow(src, group, payment){
  return {'Kundenr.':src.CustomerNumber,'Kundegruppe':group.groupNumber,'Navn':src.Name,'Adr.1':src.Address,'Adr.2':src.Address2,'Postnr.':src.Zip,'By':src.City,'Land':src.Country,'E-mail':src.Email,'Telefon':src.Phone,'Mobil':src.MobilePhone,'CVR.nr.':src.CVR,'Valuta':BOOKING_CURRENCY,'Zone':inferVatZone(src,'customer'),'Betalingsbetingelse':payment?.economicName||'','BetalingsbetingelseNr':payment?.economicNumber||'','Betalingsbetingelse (Uniconta)':src.PaymentTerm,'EAN':src.EAN,'UnicontaNr':src.SourceNumber,'NummerMappingKilde':src.NumberMappingSource||'','Samlekonto':src.SummaryAccount};
}
function supplierImportRow(src, group, payment){
  return {'Leverandørnummer':src.SupplierNumber,'Leverandørgruppe':group.groupNumber,'Navn':src.Name,'Adr.1':src.Address,'Adr.2':src.Address2,'Postnr.':src.Zip,'By':src.City,'Land':src.Country,'E-mail':src.Email,'Telefon':src.Phone,'Mobil':src.MobilePhone,'CVR.nr.':src.CVR,'Valuta':BOOKING_CURRENCY,'Zone':inferVatZone(src,'supplier'),'Betalingsbetingelse':payment?.economicName||'','BetalingsbetingelseNr':payment?.economicNumber||'','Betalingsbetingelse (Uniconta)':src.PaymentTerm,'Betalingstype (Uniconta)':src.PaymentMethod,'Betalings-ID':src.PaymentId,'Bankkonto':src.BankAccount,'SWIFT':src.SWIFT,'UnicontaNr':src.SourceNumber,'NummerMappingKilde':src.NumberMappingSource||'','Samlekonto':src.SummaryAccount};
}

export function buildMasterdataPlan({conversion, customers=[], suppliers=[], customerGroups=[], supplierGroups=[], paymentPlan}){
  const existingCustomers=new Set(customers.map(x=>clean(x.customerNumber)));
  const existingSuppliers=new Set(suppliers.map(x=>clean(x.supplierNumber)));
  const missingCustomers=[]; const missingSuppliers=[];
  for(const src of conversion.customerRows){
    if(existingCustomers.has(clean(src.CustomerNumber))) continue;
    const group=resolveGroupBySummary(customerGroups,'customerGroupNumber',src.SummaryAccount);
    const payment=paymentForSource(paymentPlan,src.PaymentTerm);
    const row=customerImportRow(src,group,payment);
    const ready=Boolean(group.groupNumber && row['Navn'] && row['Valuta'] && row['Zone'] && payment);
    missingCustomers.push({source:src,group,payment,row,ready,reason:ready?'KLAR':'KONTROLLER GRUPPE/MOMSZONE/BETALINGSBETINGELSE'});
  }
  for(const src of conversion.supplierRows){
    if(existingSuppliers.has(clean(src.SupplierNumber))) continue;
    const group=resolveGroupBySummary(supplierGroups,'supplierGroupNumber',src.SummaryAccount);
    const payment=paymentForSource(paymentPlan,src.PaymentTerm);
    const row=supplierImportRow(src,group,payment);
    const ready=Boolean(group.groupNumber && row['Navn'] && row['Valuta'] && ['1','2','3'].includes(row['Zone']) && payment);
    missingSuppliers.push({source:src,group,payment,row,ready,reason:ready?'KLAR':'KONTROLLER GRUPPE/MOMSZONE/BETALINGSBETINGELSE'});
  }
  return {missingCustomers,missingSuppliers};
}

// KontoType hentes fra den REDIGERBARE centralmaster, aldrig fra kodekonstanter.
export function accountTypeSuggestion(type,sourceSystem='Uniconta'){
  return accountTypeFromMaster(PROGRAM_ROOT,sourceSystem,type);
}
function vatSuggestion(value,economicVatCodes,saved){return resolveVat(value,economicVatCodes,saved);}

export function buildMissingAccountRows({sourceSystem='Uniconta',missingNumbers=[], sourceAccounts=[], economicVatCodes=null, savedAccountMappings={accounts:new Map(),vats:new Map(),metrics:new Map()}}){
  const byNo=new Map(sourceAccounts.map(r=>[clean(savedAccountMappings.accounts?.get(clean(r.Account))?.EconomicKonto)||clean(r.Account),r]));
  return [...new Set(missingNumbers.map(String))].sort((a,b)=>Number(a)-Number(b)).map(no=>{
    const r=byNo.get(no)||{};
    const saved=savedAccountMappings.accounts?.get(clean(r.Account));
    const sourceType=norm(r.AccountType);
    const type={...accountTypeSuggestion(r.AccountType,sourceSystem)};
    // Source type mappings are authoritative in the central master.
    const vat=vatSuggestion(r.Vat,economicVatCodes,savedAccountMappings.vats?.get(clean(r.Vat)));
    const metric=clean(savedAccountMappings.metrics?.get(no)?.['Nøgletalskode']);
    if(metric){const checked=targetMetricFromConvert(PROGRAM_ROOT,metric);if(!checked.safe)throw Error(checked.reason+' Konto '+no);}
    const interval=clean(r.Sum);
    const range=/^(\d+)\s*(?:\.{1,2}|-|:)\s*(\d+)$/.exec(interval);
    const sumFrom=range && BigInt(range[1])<BigInt(range[2])?range[1]:'';
    const missing=[];
    if(!clean(r.Account))missing.push('Kildens kontonummer mangler');
    if(!clean(r.Name))missing.push('Kildens kontonavn mangler');
    if(!type.safe)missing.push(type.reason||('Kontotype-mapping mangler for '+clean(r.AccountType)));
    if(!vat.safe)missing.push(vat.reason||('Momskode '+clean(r.Vat)+' skal mappes'));
    if(sourceType==='sum'&&!sumFrom)missing.push('Sum skal have et gyldigt sammenhaengende interval, fx 2500..2599');
    const ready=missing.length===0;
    return {'Kildesystem':sourceSystem,'Kontonr.':no,'Kontonavn':clean(r.Name),'UnicontaKontotype':clean(r.AccountType),
      'e-conomic Kontotype':type.code,'e-conomic Kontotypenavn':type.label,
      'Uniconta Momskode':clean(r.Vat),'e-conomic Momskode':vat.code,
      'Sum/Interval':sourceType==='sum'?sumFrom:interval,
      'Beregningsudtryk':clean(r.CalculationExpression),'PrimoKonto':clean(r.PrimoAccount),
      'Valuta':clean(r.Currency),'EksterntNr':clean(r.ExternalNo),'Nøgletalskode':metric,
      'MappingKilde':'EconAgent-Convert.xlsx',
      'Status':ready?'KLAR TIL KONTOPLANIMPORT':'KONTROLLER',
      'Handling':ready?'KAN IMPORTERES':'RET KONKRETE MANGLER I MAPPING/DASHBOARD',
      'Mangler':missing.join(' | ')};
  });
}

// F13 validates the ACTUAL CSV against the live master after writing it.
function f13ReadCsv(file){
  const text=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'');
  const result=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==='"'){
      if(quoted&&text[i+1]==='"'){cell+='"';i++;}
      else quoted=!quoted;
    }else if(ch===';'&&!quoted){row.push(cell);cell='';}
    else if((ch==='\n'||ch==='\r')&&!quoted){
      if(ch==='\r'&&text[i+1]==='\n')i++;
      row.push(cell);cell='';
      if(row.some(v=>v!==''))result.push(row);
      row=[];
    }else cell+=ch;
  }
  if(quoted)throw Error('Struktur-CSV har uafsluttet tekstfelt.');
  if(cell!==''||row.length){row.push(cell);if(row.some(v=>v!==''))result.push(row);}
  return result;
}
function verifyStructureCsvAgainstMaster(file,sourceRows){
  const ready=sourceRows.filter(r=>r.Status==='KLAR TIL KONTOPLANIMPORT'&&
    ['sum','suminterval','overskrift'].includes(norm(r.UnicontaKontotype)));
  const csv=f13ReadCsv(file);
  if(csv.length!==ready.length+1)throw Error('Struktur-CSV har '+Math.max(0,csv.length-1)+' linjer, men '+ready.length+' er klar.');
  const hdr=csv[0].map(normalizeHeader);
  const numberIndex=hdr.findIndex(h=>['konto','kontonr','kontonummer'].includes(h));
  const typeIndex=hdr.indexOf('kontotype');
  const sumIndex=hdr.findIndex(h=>['sumfra','sumfrasuminterval','suminterval'].includes(h));
  if(numberIndex<0||typeIndex<0||sumIndex<0)throw Error('Struktur-CSV mangler kontonummer, kontotype eller sum fra-kolonne.');
  const expected=new Map(ready.map(r=>[clean(r['Kontonr.']),r]));
  const seen=new Set();let summed=0;
  for(const vals of csv.slice(1)){
    const no=clean(vals[numberIndex]),type=clean(vals[typeIndex]),sum=clean(vals[sumIndex]);
    const source=expected.get(no);
    if(!source||seen.has(no))throw Error('Struktur-CSV indeholder ukendt eller dubleret konto '+no);
    seen.add(no);
    const currentType=accountTypeSuggestion(source.UnicontaKontotype,source.Kildesystem||'Uniconta');
    if(!currentType.safe)throw Error(currentType.reason);
    let correct=currentType.code;
    if(norm(source.UnicontaKontotype)==='sum'){
      // Never accept a stale agreement mapping, a hardcoded value, or a stale CSV.
      const live=accountTypeSuggestion('Sum');
      if(!live.safe)throw Error('Uniconta/Sum mangler i EconAgent-Convert.xlsx.');
      correct=live.code;summed++;
      if(sum!==clean(source['Sum/Interval']))throw Error('Konto '+no+' har sum fra '+sum+'; forventet '+source['Sum/Interval']);
    }
    if(type!==correct)throw Error('Konto '+no+': faktisk CSV har type '+type+', men master/mapping kraever '+correct+'.');
  }
  if(seen.size!==expected.size)throw Error('Struktur-CSV mangler konti.');
  const live=accountTypeSuggestion('Sum');
  console.log('F13 MASTER CSV PASS: '+summed+' sumkonti; live Uniconta/Sum='+live.code+' fra EconAgent-Convert.xlsx');
}

function normalizeHeader(v){ return clean(v).toLocaleLowerCase('da-DK').replace(/[.]/g,'').replace(/[\s_\-/()]+/g,''); }
function templateCandidates(root){
  return [
    path.join(agreementPaths(root).installRoot,'EconStamdata','Kontoplan_template.xls'),path.join(agreementPaths(root).installRoot,'EconStamdata','Kontoplan_template.XLS'),path.join(agreementPaths(root).installRoot,'EconStamdata','Kontoplan_template.xlsx'),
    path.join(root,'econStamdata','Kontoplan_TilImport.XLS'),path.join(root,'stamdata','Kontoplan_TilImport.XLS')
  ];
}
function readAccountTemplateHeaders(root){
  const template=templateCandidates(root).find(f=>fs.existsSync(f));
  if(!template) throw new Error("Kontoplan-template mangler. Forventede EconStamdata\\Kontoplan_template.xls.");
  if(process.platform!=='win32') return {template,headers:['Konto','Kontonavn','Moms','Kontotype','Sum fra','Nøgletalskode']};
  const script=path.join(root,'UnicontaImport','Read-AccountImportTemplate.ps1');
  const r=spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',script,'-TemplatePath',template],{encoding:'utf8',windowsHide:true});
  if(r.status!==0) throw new Error(`Kontoplan-template kunne ikke læses: ${String(r.stderr||r.stdout).trim()}`);
  const obj=JSON.parse(String(r.stdout||'').trim().replace(/^\uFEFF/,''));
  if(!Array.isArray(obj.headers)||obj.headers.length<4) throw new Error('Kontoplan-template indeholder ikke en gyldig header-række.');
  return {template,headers:obj.headers};
}
function accountImportValue(row,header){
  const h=normalizeHeader(header);
  if(['konto','kontonr','kontonummer'].includes(h)) return row['Kontonr.'];
  if(['kontonavn','navn'].includes(h)) return row['Kontonavn'];
  if(['moms','momskode'].includes(h)) return row['e-conomic Momskode'];
  if(h==='kontotype') return row['e-conomic Kontotype'];
  if(['sumfra','sumfrasuminterval','sumframomsinterval','suminterval'].includes(h)) return row['Sum/Interval'];
  if(['nøgletalskode','noegletalskode'].includes(h)) return row['Nøgletalskode']||'';
  return '';
}
function buildAccountImportRows(accountRows,headers){
  return accountRows.filter(x=>x.Status==='KLAR TIL KONTOPLANIMPORT').map(x=>Object.fromEntries(headers.map(h=>[h,accountImportValue(x,h)])));
}

export function writeMasterdataImportFiles({root,agreement,plan,accountRows=[],paymentPlan,conversion=null}){
  const p=ensureAgreementData(root,agreement);
  // OUTPUT er brugerens arbejdsmappe: kun filer der faktisk skal bruges til import.
  // Dashboard-/kontrolunderlag bliver i work/dashboard.
  const outDir=p.outputDir; fs.mkdirSync(outDir,{recursive:true});
  const supportDir=p.dashboardDir; fs.mkdirSync(supportDir,{recursive:true});
  const oldReview=path.join(outDir,`EconAgent-kontoplan-kontrol-${agreement}.csv`);
  if(fs.existsSync(oldReview)){ const dest=path.join(supportDir,path.basename(oldReview)); if(!fs.existsSync(dest)) fs.copyFileSync(oldReview,dest); fs.rmSync(oldReview,{force:true}); }
  const oldStamDir=path.join(outDir,'stamdata');
  if(fs.existsSync(oldStamDir)) fs.rmSync(oldStamDir,{recursive:true,force:true});
  const customerFile=path.join(outDir,`EconAgent-kunder-import-${agreement}.csv`);
  const supplierFile=path.join(outDir,`EconAgent-leverandoerer-import-${agreement}.csv`);
  const accountFile=path.join(supportDir,`EconAgent-kontoplan-stamdata-${agreement}.csv`);
  const accountImportFile=path.join(outDir,`EconAgent-kontoplan-import-${agreement}.csv`);
  const sumImportFile=path.join(outDir,`EconAgent-sumkonti-import-${agreement}.csv`);
  const accountReviewFile=path.join(supportDir,`EconAgent-kontoplan-kontrol-${agreement}.csv`);
  const paymentFile=path.join(supportDir,`EconAgent-betalingsbetingelser-stamdata-${agreement}.csv`);
  const customerContactFile=path.join(outDir,`EconAgent-kundekontakter-import-${agreement}.csv`);
  const supplierContactFile=path.join(outDir,`EconAgent-leverandoerkontakter-import-${agreement}.csv`);
  const readyCustomers=plan.missingCustomers.filter(x=>x.ready).map(x=>x.row);
  const readySuppliers=plan.missingSuppliers.filter(x=>x.ready).map(x=>x.row);
  const ch=['Kundenr.','Kundegruppe','Navn','Adr.1','Adr.2','Postnr.','By','Land','E-mail','Telefon','Mobil','CVR.nr.','Valuta','Zone','Betalingsbetingelse','BetalingsbetingelseNr','Betalingsbetingelse (Uniconta)','EAN','UnicontaNr','Samlekonto'];
  const sh=['Leverandørnummer','Leverandørgruppe','Navn','Adr.1','Adr.2','Postnr.','By','Land','E-mail','Telefon','Mobil','CVR.nr.','Valuta','Zone','Betalingsbetingelse','BetalingsbetingelseNr','Betalingsbetingelse (Uniconta)','Betalingstype (Uniconta)','Betalings-ID','Bankkonto','SWIFT','UnicontaNr','Samlekonto'];
  if(readyCustomers.length) writeCsv(customerFile,ch,readyCustomers); else if(fs.existsSync(customerFile)) fs.rmSync(customerFile,{force:true});
  if(readySuppliers.length) writeCsv(supplierFile,sh,readySuppliers); else if(fs.existsSync(supplierFile)) fs.rmSync(supplierFile,{force:true});
  const ah=['Kontonr.','Kontonavn','UnicontaKontotype','e-conomic Kontotype','e-conomic Kontotypenavn','Uniconta Momskode','e-conomic Momskode','Sum/Interval','Beregningsudtryk','PrimoKonto','Valuta','EksterntNr','Status','Handling','Mangler'];
  if(accountRows.length){ writeCsv(accountFile,ah,accountRows); writeCsv(accountReviewFile,[...ah,'Nøgletalskode'],accountRows); } else { if(fs.existsSync(accountFile)) fs.rmSync(accountFile,{force:true}); if(fs.existsSync(accountReviewFile)) fs.rmSync(accountReviewFile,{force:true}); }
  let readyAccounts=[]; let accountImportHeaders=[]; let accountTemplate=null;
  if(accountRows.some(x=>x.Status==='KLAR TIL KONTOPLANIMPORT')){
    const templateInfo=readAccountTemplateHeaders(root); accountTemplate=templateInfo.template; accountImportHeaders=templateInfo.headers;
    readyAccounts=buildAccountImportRows(accountRows.filter(x=>!['sum','suminterval','overskrift'].includes(String(x.UnicontaKontotype||'').trim().toLowerCase())),accountImportHeaders);
    const readyStructure=buildAccountImportRows(accountRows.filter(x=>['sum','suminterval','overskrift'].includes(String(x.UnicontaKontotype||'').trim().toLowerCase())),accountImportHeaders);
    if(readyStructure.length) writeCsv(sumImportFile,accountImportHeaders,readyStructure); else if(fs.existsSync(sumImportFile)) fs.rmSync(sumImportFile,{force:true});
  }
  if(readyAccounts.length) writeCsv(accountImportFile,accountImportHeaders,readyAccounts); else if(fs.existsSync(accountImportFile)) fs.rmSync(accountImportFile,{force:true});
  if(!accountRows.some(x=>['sum','suminterval','overskrift'].includes(String(x.UnicontaKontotype||'').trim().toLowerCase()))) if(fs.existsSync(sumImportFile)) fs.rmSync(sumImportFile,{force:true});
    // Validate the final structure file; remove stale output when there are no ready rows.
  const expectedStructure=accountRows.filter(r=>r.Status==='KLAR TIL KONTOPLANIMPORT'&&
    ['sum','suminterval','overskrift'].includes(norm(r.UnicontaKontotype)));
  if(expectedStructure.length){
    if(!fs.existsSync(sumImportFile))throw Error('F13 STOP: Forventet strukturimportfil blev ikke dannet.');
    try{verifyStructureCsvAgainstMaster(sumImportFile,accountRows);}
    catch(e){fs.rmSync(sumImportFile,{force:true});throw e;}
  }else if(fs.existsSync(sumImportFile))fs.rmSync(sumImportFile,{force:true});
const paymentRows=(paymentPlan?.terms||[]).map(x=>({'UnicontaNr':x.sourceNumber,'UnicontaNavn':x.sourceName,'UnicontaMetode':x.sourceMethod,'UnicontaDage':x.sourceDays,'UnicontaUltimoMaaned':x.sourceEndOfMonth,'e-conomicNr':x.economicNumber,'e-conomicNavn':x.economicName,'e-conomicType':x.economicType,'e-conomicDage':x.economicDays,'Forslag':x.candidates||'','Status':x.status,'Handling':x.handling}));
  if(paymentRows.length) writeCsv(paymentFile,['UnicontaNr','UnicontaNavn','UnicontaMetode','UnicontaDage','UnicontaUltimoMaaned','e-conomicNr','e-conomicNavn','e-conomicType','e-conomicDage','Forslag','Status','Handling'],paymentRows); else if(fs.existsSync(paymentFile)) fs.rmSync(paymentFile,{force:true});
  const customerContacts=(conversion?.customerContacts||[]).filter(x=>x.TargetNumber&&x.Name).map(x=>({
    'Nr.':x.TargetNumber,'Navn':x.Name,'Telefonnummer':x.Phone||'','E-mail':x.Email||'','Note':x.Title||'','Eksternt id':x.EAN||'',
    'Modtag e-faktura':'0','Modtag faktura':x.Invoice||'0','Modtag rykker':x.CollectionLetter||'0','Modtag tilbud':x.Offer||'0','Modtag ordre':'0','Modtag kontoudtog':x.AccountStatement||'0'
  }));
  const supplierContacts=(conversion?.supplierContacts||[]).filter(x=>x.TargetNumber&&x.Name).map(x=>({
    'Leverandørnr':x.TargetNumber,'Navn':x.Name,'Modtag bestilling':'0','Telefonnummer':x.Phone||'','E-mail':x.Email||'','Note':x.Title||'','Eksternt ID':x.EAN||''
  }));
  const cch=['Nr.','Navn','Telefonnummer','E-mail','Note','Eksternt id','Modtag e-faktura','Modtag faktura','Modtag rykker','Modtag tilbud','Modtag ordre','Modtag kontoudtog'];
  const sch=['Leverandørnr','Navn','Modtag bestilling','Telefonnummer','E-mail','Note','Eksternt ID'];
  if(customerContacts.length) writeCsv(customerContactFile,cch,customerContacts); else if(fs.existsSync(customerContactFile)) fs.rmSync(customerContactFile,{force:true});
  if(supplierContacts.length) writeCsv(supplierContactFile,sch,supplierContacts); else if(fs.existsSync(supplierContactFile)) fs.rmSync(supplierContactFile,{force:true});
  const status={generatedAt:new Date().toISOString(),agreement,customerFile:readyCustomers.length?customerFile:null,supplierFile:readySuppliers.length?supplierFile:null,accountFile:accountRows.length?accountFile:null,accountImportFile:readyAccounts.length?accountImportFile:null,accountReviewFile:accountRows.length?accountReviewFile:null,paymentFile:paymentRows.length?paymentFile:null,customerContactFile:customerContacts.length?customerContactFile:null,supplierContactFile:supplierContacts.length?supplierContactFile:null,contacts:{customers:customerContacts.length,suppliers:supplierContacts.length},customers:{missing:plan.missingCustomers.length,ready:readyCustomers.length,review:plan.missingCustomers.length-readyCustomers.length},suppliers:{missing:plan.missingSuppliers.length,ready:readySuppliers.length,review:plan.missingSuppliers.length-readySuppliers.length},accounts:{missing:accountRows.length,ready:readyAccounts.length,review:accountRows.length-readyAccounts.length,template:accountTemplate},paymentTerms:{used:paymentRows.length,missing:(paymentPlan?.missing||[]).length}};
  fs.writeFileSync(path.join(supportDir,`EconAgent-stamdata-status-${agreement}.json`),JSON.stringify(status,null,2),'utf8');
  return status;
}
