// ECONAGENT-M2-DKK-ONLY
// M1 Uniconta adapter -> shared scope/currency planner -> unchanged import stage.
// The established HF2 accounting matcher and HF3 live verification are preserved.
import fs from 'node:fs';
import path from 'node:path';
import {prepareReskontroConversion as prepareFull,writeReskontroOutputs as writeOutputs} from '../UnicontaImport/reskontro-converter.mjs';
import {readUnicontaCsv,parseUnicontaDate,parseDanishNumber} from '../UnicontaImport/uniconta-parser.mjs';
import {loadUnicontaMasterdata} from './uniconta-masterdata.mjs';
import {loadAccountMappings,seedAgreementMappingSource,readMappingSheet} from './mapping-store.mjs';
import {buildSourceSnapshots,sourceGroupId} from './source-snapshots.mjs';
import {loadImportHistory,validateSourceScope,bindSourceScope} from './import-history.mjs';
import {agreementNumber} from './paths.mjs';
import {vatModeFromEnv,applyGrossVat} from '../UnicontaImport/gross-vat.mjs';
import {conversionOptions,SCOPES,dkkCents,optionLabels,projectCurrency,projectMasterdataView} from './conversion-options.mjs';
import {assembleConversion} from './conversion-plan.mjs';
import {loadConvertMaster} from './convert-master.mjs';
const clean=v=>String(v??'').trim();
function mapAccount(m,no){const v=clean(m.accounts.get(clean(no))?.EconomicKonto);if(!/^[1-9]\d{0,8}$/.test(v))throw Error('STOP: Kontomapping mangler for '+no);return v;}
function makeFinanceRows(src,m,from,to){
 const rows=[];
 for(const r of src.rows){if(clean(r['Bogf\u00f8ringsnummer'])==='0')continue;
  const d=parseUnicontaDate(r.Dato);if(!d)throw Error('STOP: Ugyldig dato paa kildelinje '+r.__rowNumber);
  const iso=d.toISOString().slice(0,10);if(from&&iso<from||to&&iso>to)continue;
  if(!clean(r['Bel\u00f8b']))throw Error('STOP: Bogfoert DKK-beloeb mangler paa kildelinje '+r.__rowNumber);
  const amount=parseDanishNumber(r['Bel\u00f8b']);dkkCents(amount);
  // Amount is already in the source ledger currency (DKK); never use AmountCur as DKK.
  const sourceCurrency=clean(r.Valuta)||'DKK';
  const sourceForeignRaw=r['Bel\u00f8b valuta'];
  const parsedForeign=parseDanishNumber(sourceForeignRaw);
  const sourceForeign=Number.isFinite(parsedForeign)?parsedForeign:sourceForeignRaw;
  const currency='DKK',foreign=amount;
  const voucher=clean(r.Bilag),sourceAccount=clean(r.Konto);
  if(!/^\d{1,9}$/.test(voucher))throw Error('STOP: Ugyldigt bilagsnummer '+voucher);
  const vat=clean(r.Moms)?{code:clean(r.Moms),amount:parseDanishNumber(r['Momsbel\u00f8b']),base:parseDanishNumber(r['Grundbel\u00f8b'])}:null;
  rows.push({sourceRow:r.__rowNumber,sourceGroupId:sourceGroupId(r),type:'Finansbilag',isoDate:iso,date:iso.slice(8,10)+'.'+iso.slice(5,7)+'.'+iso.slice(0,4),voucher,account:mapAccount(m,sourceAccount),text:clean(r.Tekst),amount,amountForeign:foreign,currency,originalCurrency:sourceCurrency,originalAmount:sourceForeign,sourceCurrencyHint:sourceCurrency,invoice:clean(r.Faktura)==='0'?'':clean(r.Faktura),side:clean(r.Oprindelse),party:clean(r['Debitor/Kreditor']),sourceAccount,sourceControlAccount:'',physicalRef:clean(r['Ref til fysisk bilag']),...(vat?{_vat:vat}:{})});
 }
 return rows;
}
export function prepareReskontroConversion(args){
 const options=conversionOptions(args.optionsOverride?{ECONAGENT_IMPORT_SCOPE:args.optionsOverride.scope}:process.env),wanted=SCOPES[options.scope],vatMode=vatModeFromEnv();
 const master=loadConvertMaster(args.root);
 const from=clean(process.env.ECONAGENT_DATE_FROM),to=clean(process.env.ECONAGENT_DATE_TO);
 const src=readUnicontaCsv(args.csvPath),agreement=agreementNumber(args.root);
 const h=args.historyOverride||loadImportHistory(args.root,agreement);
 const hasPriorReskontro=Object.values(h.entries||{}).some(e=>e.row?.type&&e.row.type!=='Finansbilag');
 let c,data,m;
 if(wanted.sides.length||hasPriorReskontro){
  const old=process.env.ECONAGENT_CONVERSION_SCOPE;
  try{process.env.ECONAGENT_CONVERSION_SCOPE='full';c=prepareFull(args);}finally{if(old===undefined)delete process.env.ECONAGENT_CONVERSION_SCOPE;else process.env.ECONAGENT_CONVERSION_SCOPE=old;}
  data=c.sourceMasterdata;m=c.accountMappings;
 }else{
  data={...(args.sourceMasterdata||loadUnicontaMasterdata({...args})),financeRows:src.rows};
  validateSourceScope(args.root,agreement,data.company);bindSourceScope(args.root,agreement,data.company);
  seedAgreementMappingSource(args.root,agreement,{sourceMasterdata:data});m=loadAccountMappings(args.root,agreement);
  c={sourceMasterdata:data,sourceCompany:data.company,sourceSnapshots:buildSourceSnapshots(src.rows),accountMappings:m,rows:[],matchAudit:[],customerRows:[],supplierRows:[],customerContacts:[],supplierContacts:[],hf1UnmatchedReskontro:[],summary:{sourceRows:src.rows.length,period:{from:from||null,to:to||null},vatMode}};
 }
 const raw=makeFinanceRows(src,m,from,to),rawByRow=new Map(raw.map(r=>[r.sourceRow,r]));
 const net=vatMode==='gross'?(c.alternateRows||raw):(c.rows.length?c.rows:raw);
 const fullNet=net.map(r=>r.type==='Finansbilag'&&rawByRow.has(r.sourceRow)?{...rawByRow.get(r.sourceRow)}:{...r,...(rawByRow.get(r.sourceRow)?._vat?{_vat:rawByRow.get(r.sourceRow)._vat}:{})});
 const vatPlansByGroup=new Map();
 const vatOptions={vatMaster:new Map((data.vats||[]).map(r=>[clean(r.Vat),r])),vatMappings:m.vats,mappedAccount:no=>mapAccount(m,no)};
 function transformVat(rows,mode){
  const cloned=projectCurrency(rows,'dkk').map(r=>({...r,...(r._vat?{_vat:{...r._vat}}:{})}));
  if(mode==='net')return cloned.map(({_vat,...r})=>r);
  const result=applyGrossVat(cloned,vatOptions);
  if(result.errors.length)throw Error('STOP: Momsplan: '+result.errors.join(' | '));
  const ids=[...new Set(cloned.map(r=>r.sourceGroupId))];
  if(ids.length===1)vatPlansByGroup.set(ids[0],result);
  return projectCurrency(result.rows,'dkk');
 }
 const maps={Debitor:new Map(readMappingSheet(args.root,agreement,'Debitorer').map(r=>[clean(r.UnicontaNr),clean(r.EconomicNr)])),Kreditor:new Map(readMappingSheet(args.root,agreement,'Leverand\u00f8rer').map(r=>[clean(r.UnicontaNr),clean(r.EconomicNr)]))};
 const result=assembleConversion({conversion:c,financeRows:raw,fullNetRows:fullNet,options,history:h,mappedAccount:no=>mapAccount(m,no),partyNumber:(side,no)=>maps[side].get(clean(no)),transformVat,vatMode});
 result.summary.masterFile=master.file;result.summary.masterDigest=master.digest;
 result.summary.unmatchedReskontroRows=(c.hf1UnmatchedReskontro||[]).filter(t=>wanted.sides.includes(t.side)).length;
 result.hf1UnmatchedReskontro=(c.hf1UnmatchedReskontro||[]).filter(t=>wanted.sides.includes(t.side));
 result.summary.selectedSourceRows=raw.length;
 result.summary.skippedOpeningRows=src.rows.filter(r=>clean(r['Bogf\u00f8ringsnummer'])==='0').length;
 result.summary.skippedPeriodRows=src.rows.length-raw.length-result.summary.skippedOpeningRows;
 // Gross finance is a complete GL import; it does not require a reskontro supplement.
 // Only actual gross groups in the selected plan contribute VAT target checks.
 result.summary.vatMode=vatMode;
 if(vatMode==='gross'){
  const used=new Set(result.rows.filter(r=>r.vatCode||r.vatRole).map(r=>r.sourceGroupId));
  const plans=new Map();let removed=0,rounding=0;
  for(const id of used){const part=vatPlansByGroup.get(id);if(!part)throw Error('STOP: Momsplan mangler for en BRUTTO-gruppe.');
   removed+=part.removedVatLines;rounding+=part.roundingRows;
   for(const p of part.vatPlan){const old=plans.get(p.sourceCode);
    if(!old){plans.set(p.sourceCode,{...p});continue;}
    for(const k of ['economicCode','rate','reverse','sourceAccount','sourceOffsetAccount','targetAccount','targetOffsetAccount'])if(old[k]!==p[k])throw Error('STOP: Modstridende momsdefinition.');
    for(const k of ['baseLines','removedVatLines','roundingRows'])old[k]+=p[k];
    old.roundingTotal=(dkkCents(old.roundingTotal)+dkkCents(p.roundingTotal))/100;
   }
  }
  Object.assign(result.summary,{vatPlan:[...plans.values()],removedVatLines:removed,vatRoundingRows:rounding,vatCodedRows:result.rows.filter(r=>r.vatCode).length});
  // Reskontro supplements are VAT-neutral and validated against existing financial controls.
 }
 const masterdata=projectMasterdataView(result);result.customerRows=masterdata.customerRows;result.supplierRows=masterdata.supplierRows;
 const labels=optionLabels(options);
 console.log('M2 DKK AKTIV: '+labels.scope+' | '+labels.currency+'. Master: '+master.file);
 const newSupp=result.summary.supplements.filter(a=>!a.alreadyImported);
 if(newSupp.length)console.log('SUPPLERING: '+newSupp.length+' grupper, '+newSupp.reduce((n,a)=>n+a.financeReversals,0)+' finansmodposter og '+newSupp.reduce((n,a)=>n+a.partyRows,0)+' reskontroposter. DKK-neutral pr. samlekonto. Se dashboardet foer bekraeftelse.');
 fs.mkdirSync(args.workDir,{recursive:true});
 fs.writeFileSync(path.join(args.workDir,'konverteringsvalg.json'),JSON.stringify({options,master:{file:master.file,digest:master.digest},blockers:result.summary.optionBlockers,supplements:result.summary.supplements},null,2),'utf8');
 return result;
}
export function writeReskontroOutputs(args){return writeOutputs(args);}
