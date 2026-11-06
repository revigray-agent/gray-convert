// EconAgent M1: the workbook is the only standard-definition source.
// No imports from customer data, no network, no workbook writes, no fallback tables.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {readXlsx} from './xlsx-read.mjs';
import {readZip} from './zip-read.mjs';
const clean=v=>String(v??'').trim();
const norm=v=>clean(v).normalize('NFC').toLocaleLowerCase('da-DK').replace(/\s+/g,' ');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
let cache;
export function convertMasterPath(root){
 const p=path.resolve(root),install=path.basename(p).toLowerCase()==='program'?path.dirname(p):p;
 return path.join(install,'EconStamdata','EconAgent-Convert.xlsx');
}
function requiredSheet(sheets,name,headers){
 const s=sheets.get(name);if(!s)throw Error('MASTER STOP: Fanen '+name+' mangler i EconAgent-Convert.xlsx.');
 for(const h of headers)if(!s.headers.includes(h))throw Error('MASTER STOP: '+name+' mangler kolonnen '+h+'.');
 return s.rows;
}
function targets(rows,codeField,labelField,name){
 const result=new Map();
 for(const r of rows){const code=clean(r[codeField]),label=clean(r[labelField]);if(!code&&!label)continue;
  if(!/^[1-9]\d*$/.test(code)||!label)throw Error('MASTER STOP: '+name+' har ufuldstaendig kode/navn: '+code+'.');
  if(result.has(code))throw Error('MASTER STOP: Dubleret kode '+code+' i '+name+'.');
  result.set(code,label);
 }
 if(!result.size)throw Error('MASTER STOP: '+name+' er tom.');
 return result;
}
function mappings(rows,sourceField,valid,name){
 const result=new Map();
 for(const r of rows){const system=clean(r.Kildesystem),source=clean(r[sourceField]),code=clean(r.EconomicKode);
  // Formula-only spare rows are not mappings. Never trust cached name or Status.
  if(!system&&!source&&!code)continue;
  if(!system||!source||!code)throw Error('MASTER STOP: Ufuldstaendig '+name+': '+system+'/'+source+'.');
  if(!valid.has(code))throw Error('MASTER STOP: '+name+' '+system+'/'+source+' henviser til ukendt kode '+code+'.');
  const key=norm(system)+'\0'+norm(source);
  if(result.has(key))throw Error('MASTER STOP: Dublet i '+name+': '+system+'/'+source+'.');
  result.set(key,Object.freeze({code,label:valid.get(code),safe:true,origin:'EconAgent-Convert.xlsx'}));
 }
 return result;
}
export function validateConvertTables(sheets){
 const accountTypes=targets(requiredSheet(sheets,'EconKontotyper',['EconomicKode','EconomicKontotype']),'EconomicKode','EconomicKontotype','EconKontotyper');
 const metrics=targets(requiredSheet(sheets,'EconNogletal',['Noegletalskode','Beskrivelse']),'Noegletalskode','Beskrivelse','EconNogletal');
 const accountMappings=mappings(requiredSheet(sheets,'KontotypeMapping',['Kildesystem','KildeKontotype','EconomicKode']),'KildeKontotype',accountTypes,'KontotypeMapping');
 if(!accountMappings.size)throw Error('MASTER STOP: KontotypeMapping er tom.');
 const metricMappings=mappings(requiredSheet(sheets,'NogletalMapping',['Kildesystem','KildeNogletal','EconomicKode']),'KildeNogletal',metrics,'NogletalMapping');
 const standardAccounts=new Map();
 for(const r of requiredSheet(sheets,'EconKontoplan',['Kontonummer','Kontonavn','EconomicKode','Nogletalskode','Momskode'])){
  const no=clean(r.Kontonummer),name=clean(r.Kontonavn),type=clean(r.EconomicKode),metric=clean(r.Nogletalskode),vat=clean(r.Momskode);
  if(!no&&!name&&!type&&!metric&&!vat)continue;
  if(!/^[1-9]\d*$/.test(no)||!name||!accountTypes.has(type))throw Error('MASTER STOP: Ugyldig/ufuldstaendig EconKontoplan-konto '+no+'.');
  if(standardAccounts.has(no))throw Error('MASTER STOP: Dubleret EconKontoplan-konto '+no+'.');
  if(metric&&!metrics.has(metric))throw Error('MASTER STOP: EconKontoplan '+no+' har ukendt noegletalskode '+metric+'.');
  standardAccounts.set(no,Object.freeze({number:no,name,typeCode:type,typeName:accountTypes.get(type),metricCode:metric,metricName:metrics.get(metric)||'',vatCode:vat,note:clean(r['Bem\u00e6rkning'])}));
 }
 return {accountTypes,metrics,accountMappings,metricMappings,standardAccounts};
}
function rejectExternalSources(file){
 const entries=readZip(file);
 for(const [name,e] of entries){
  if(/^xl\/(externalLinks\/|queryTables\/|connections\.xml)/i.test(name))throw Error('MASTER STOP: Masteren indeholder ekstern datatilknytning: '+name);
  if(/^xl\/worksheets\/.*\.xml$/i.test(name)){
   const xml=e.read().toString('utf8');
   for(const m of xml.matchAll(/<f\b[^>]*>([\s\S]*?)<\/f>/g)){
    if(/\[[^\]]+\.(?:xlsx|xlsm|xlsb|xls)\]|\[\d+\][^!]*!|\b(?:WEBSERVICE|RTD|CUBEVALUE|CUBEMEMBER)\s*\(/i.test(m[1]))throw Error('MASTER STOP: Formel med ekstern datakilde er ikke tilladt.');
   }
  }
 }
}
export function loadConvertMaster(root){
 const file=convertMasterPath(root);
 if(!fs.existsSync(file))throw Error('MASTER STOP: '+file+' mangler. Ingen alternativ master benyttes.');
 const digest=hash(fs.readFileSync(file));
 if(cache?.file===file&&cache.digest===digest)return cache;
 rejectExternalSources(file);
 const tables=validateConvertTables(readXlsx(file));
 if(hash(fs.readFileSync(file))!==digest)throw Error('MASTER STOP: Masteren blev aendret under laesning. Gem og gentag kontrollen.');
 cache={file,digest,...tables};return cache;
}
export function accountTypeFromConvert(root,system,source){
 const m=loadConvertMaster(root),r=m.accountMappings.get(norm(system)+'\0'+norm(source));
 return r?{...r}:{code:'',label:'',safe:false,reason:'Manglende KontotypeMapping for '+clean(system)+'/'+clean(source)+'. Ret masteren.'};
}
export function targetTypeFromConvert(root,code){
 const value=clean(code),label=loadConvertMaster(root).accountTypes.get(value);
 return label?{code:value,label,safe:true}:{code:value,label:'',safe:false,reason:'Ukendt EconomicKode '+value+' i EconKontotyper.'};
}
export function targetMetricFromConvert(root,code){
 const value=clean(code),label=loadConvertMaster(root).metrics.get(value);
 return label?{code:value,label,safe:true}:{code:value,label:'',safe:false,reason:'Ukendt noegletalskode '+value+' i EconNogletal.'};
}
export function metricFromConvert(root,system,source){
 const r=loadConvertMaster(root).metricMappings.get(norm(system)+'\0'+norm(source));
 return r?{...r}:{code:'',label:'',safe:false,reason:'Manglende NogletalMapping for '+clean(system)+'/'+clean(source)+'.'};
}
export function standardChartFromConvert(root){return [...loadConvertMaster(root).standardAccounts.values()].map(r=>({...r}));}
