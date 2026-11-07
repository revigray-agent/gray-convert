import { ensureAgreementData } from '../../src/agent-data.mjs';
import { loadUnicontaMasterdata } from '../../src/uniconta-masterdata.mjs';
import { validateSourceScope } from '../../src/import-history.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline/promises';
import { inspectInputs, prepareArchive, validateExtractedFile, physicalRef } from './archive.mjs';
import { buildAttachmentMap, writeAttachmentMap } from './source-map.mjs';
import { localPlan, livePlan, targetIndex, indexDocuments, counts, targetKey, isLicenseReadOnly, digest, SAME_FILE_STATUS } from './logic.mjs';
// v2.6.0: Ét fælles versionsnummer for hele programmet (src/paths.mjs).
import { VERSION } from '../../src/paths.mjs';
import * as reads from './readonly.mjs';
import * as docs from './documents.mjs';
export { VERSION };
const OK_STATUSES=['UPLOAD OK','ALLEREDE UPLOAD OK','UDEN FOR PERIODE',SAME_FILE_STATUS];
const REVIEW_STATUSES=new Set([SAME_FILE_STATUS]);
const requiresAction=row=>REVIEW_STATUSES.has(String(row.status||''))||!OK_STATUSES.includes(String(row.status||''));
const DEFAULT_ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
function readJson(file,fallback){
  if(!fs.existsSync(file)){if(fallback!==undefined)return fallback;throw new Error(`Mangler fil: ${file}`);}
  try{return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));}
  catch{throw new Error(`Ugyldig JSON-fil: ${file}. Filen er bevaret; den bliver ikke nulstillet.`);}
}
function sleepSync(ms){
  const sab=new SharedArrayBuffer(4);const ia=new Int32Array(sab);Atomics.wait(ia,0,0,ms);
}
export function atomicJson(file,obj,{forceFallback=false}={}){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const data=Buffer.from(JSON.stringify(obj,null,2),'utf8');
  const tmp=`${file}.${crypto.randomUUID()}.tmp`;
  const backup=`${file}.${crypto.randomUUID()}.bak`;
  const writeTmp=()=>{
    const fd=fs.openSync(tmp,'wx');
    try{fs.writeFileSync(fd,data);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
    if(!fs.readFileSync(tmp).equals(data))throw new Error('Checkpoint-tempfil kunne ikke verificeres.');
  };
  writeTmp();
  let lastError=null;
  try{
    // Fast path: a new destination can normally be installed with rename.
    if(!forceFallback&&!fs.existsSync(file)){
      for(let attempt=0;attempt<3;attempt++){
        try{fs.renameSync(tmp,file);if(!fs.readFileSync(file).equals(data))throw new Error('Checkpoint kunne ikke verificeres efter rename.');return;}
        catch(e){lastError=e;if(attempt<2)sleepSync(100*(attempt+1));}
      }
    }
    // Windows/SMB does not reliably allow rename() to replace an existing file.
    // Preserve the previous checkpoint, write in place, fsync and verify byte-for-byte.
    for(let attempt=0;attempt<6;attempt++){
      let hadOld=false;
      try{
        if(fs.existsSync(file)){fs.copyFileSync(file,backup);hadOld=true;}
        const fd=fs.openSync(file,'w');
        try{fs.writeFileSync(fd,data);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
        if(!fs.readFileSync(file).equals(data))throw new Error('Checkpoint kunne ikke verificeres efter skrivning.');
        if(fs.existsSync(tmp))fs.unlinkSync(tmp);
        if(fs.existsSync(backup))fs.unlinkSync(backup);
        return;
      }catch(e){
        lastError=e;
        if(hadOld&&fs.existsSync(backup)){
          try{fs.copyFileSync(backup,file);}catch{}
        }
        if(attempt<5)sleepSync(150*(attempt+1));
      }
    }
    throw lastError||new Error('Checkpoint kunne ikke gemmes.');
  }finally{
    if(fs.existsSync(tmp))try{fs.unlinkSync(tmp);}catch{}
    if(fs.existsSync(backup))try{fs.unlinkSync(backup);}catch{}
  }
}
function lock(dataPaths){
  const dir=path.join(dataPaths.workDir,'attachments','bilag-v098.lock');fs.mkdirSync(path.dirname(dir),{recursive:true});
  try{fs.mkdirSync(dir);}catch(e){
    if(e.code!=='EEXIST')throw e;
    const old=readJson(path.join(dir,'owner.json'),{});
    let dead=false;
    if(old.host===os.hostname()&&Number.isInteger(old.pid)){
      try{process.kill(old.pid,0);}catch(err){dead=err.code==='ESRCH';}
    }
    if(!dead)throw new Error(`En bilagskoersel holder laasen: ${dir}. Ejer: ${old.host||'?'} / PID ${old.pid||'?'}. Luk den anden koersel foerst.`);
    fs.renameSync(dir,`${dir}.stale-${crypto.randomUUID()}`);fs.mkdirSync(dir);
  }
  fs.writeFileSync(path.join(dir,'owner.json'),JSON.stringify({host:os.hostname(),pid:process.pid,at:new Date().toISOString()}));
  let closed=false;
  return ()=>{if(closed)return;closed=true;fs.rmSync(dir,{recursive:true,force:true});};
}
async function question(text){
  if(!process.stdin.isTTY)throw new Error('Interaktiv bekraeftelse kraeves. Start CMD-filen i et synligt vindue.');
  const rl=readline.createInterface({input:process.stdin,output:process.stdout});
  try{return (await rl.question(text)).trim();}finally{rl.close();}
}
function credentials(root,agreement){
  const run=(name,args)=>{
    const r=spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(root,'auth',name),...args],{encoding:'utf8',windowsHide:true,timeout:30000,maxBuffer:2*1024*1024});
    if(r.error||r.status!==0)throw new Error(`${name} kunne ikke hente gemt adgang paa denne Windows-bruger. Ingen tokens skrives i loggen.`);
    const value=String(r.stdout||'').trim().replace(/^\uFEFF/,'');
    if(!value)throw new Error(`${name} returnerede tomt resultat. Kontroller adgang for aftalen.`);
    return value;
  };
  const secrets=JSON.parse(run('Get-Secrets.ps1',['-EconAgentRoot',root]));
  const token=run('Get-AgreementToken.ps1',['-AgreementNumber',agreement,'-EconAgentRoot',root]);
  if(!secrets.appSecretToken)throw new Error('App-token mangler.');
  return {secrets,api:{appSecretToken:secrets.appSecretToken,agreementGrantToken:token}};
}
function csv(v){let s=String(v??'');if(/^[=+@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
const REPORT_HEADERS=['Regnskabsaar','Dato','Bilagsnummer','Fysisk reference','Fil','Status','Dokumentnr','Bemaerkning'];
function excelNumber(v){
  const s=String(v??'').trim();
  return /^\d+$/.test(s)?Number(s):s;
}
function reportValues(r){
  return [excelNumber(r.accountingYear),r.date,excelNumber(r.voucherNumber),excelNumber(r.physicalRef),r.fileName,r.status,r.documentNumber||'',r.error||''];
}
function writeReport(dir,rows){
  atomicJson(path.join(dir,'attachment-report.json'),rows);
  const lines=[REPORT_HEADERS, ...rows.map(reportValues)];
  fs.writeFileSync(path.join(dir,'attachment-report.csv'),'\uFEFF'+lines.map(r=>r.map(csv).join(';')).join('\r\n')+'\r\n','utf8');
}

export function addUnmappedArchiveRows(localRows,mapping,entries){
  const mappedRefs=new Set((mapping?.mappings||[]).map(m=>String(m.physicalRef||'')).filter(Boolean));
  const orphanByRef=new Map();
  for(const f of entries||[]){
    const ref=physicalRef(f.name);
    if(!ref||mappedRefs.has(String(ref)))continue;
    if(!orphanByRef.has(String(ref)))orphanByRef.set(String(ref),[]);
    orphanByRef.get(String(ref)).push(f);
  }
  const extra=[...orphanByRef.entries()].sort((a,b)=>Number(a[0])-Number(b[0])||a[0].localeCompare(b[0])).map(([ref,files])=>({
    physicalRef:ref,accountingYear:'',voucherNumber:'',date:'',
    targetRule:'INGEN MAPPING',sourceSha256:mapping?.sourceSha256||'',
    fileName:files.map(f=>f.name).join(' | '),
    fullName:files.map(f=>f.fullName||f.name).join(' | '),
    error:'Filen findes i bilagsarkivet, men der findes ingen tilsvarende Ref til fysisk bilag i finansdata.',
    status:'FIL UDEN MAPPING'
  }));
  return [...localRows,...extra];
}

const MANUAL_OUTPUT_STATUSES=new Set([
  'UI FEJL',
  'UPLOAD IKKE BEKRAEFTET',
  'FLERE FILER PAA BILAG',
  'MANGLER I KLADDE',
  'DATO MATCH FEJL',
  'TVETYDIG FIL',
  'TVETYDIG MAPPING',
  'FILTYPE/STOERRELSE',
  'FLERE KLADDER - KONTROL'
]);
function copyRowsToFolder(dir,rows,entries,accept){
  fs.rmSync(dir,{recursive:true,force:true});
  fs.mkdirSync(dir,{recursive:true});
  const byRef=new Map();
  for(const f of entries||[]){
    const ref=physicalRef(f.name);
    if(!ref)continue;
    if(!byRef.has(String(ref)))byRef.set(String(ref),[]);
    byRef.get(String(ref)).push(f);
  }
  const selected=[],seen=new Set();
  for(const row of rows||[]){
    if(!accept(row))continue;
    const candidates=row.localPath?[row]:(byRef.get(String(row.physicalRef||''))||[]);
    for(const f of candidates){
      const src=f.localPath;
      if(!src||!fs.existsSync(src))continue;
      const key=String(f.sha256||src);
      if(seen.has(key))continue;
      seen.add(key);
      let name=path.basename(f.name||f.fullName||src);
      let dest=path.join(dir,name);
      if(fs.existsSync(dest)){
        const ext=path.extname(name),base=path.basename(name,ext);
        name=`${base}-ref-${row.physicalRef||'ukendt'}${ext}`;
        dest=path.join(dir,name);
      }
      fs.copyFileSync(src,dest);
      selected.push(dest);
    }
  }
  if(!selected.length)fs.rmSync(dir,{recursive:true,force:true});
  return {dir,count:selected.length,files:selected};
}
export function writeManualAttachmentFolders(outputDir,rows,entries){
  const unmapped=copyRowsToFolder(
    path.join(outputDir,'Bilag-uden-mapping'),
    rows,entries,
    row=>String(row.status||'')==='FIL UDEN MAPPING'
  );
  const manual=copyRowsToFolder(
    path.join(outputDir,'Bilag-til-manuel-behandling'),
    rows,entries,
    row=>MANUAL_OUTPUT_STATUSES.has(String(row.status||''))
  );
  return {unmapped,manual};
}
export function attachmentAction(row){
  switch(String(row.status||'')){
    case 'UPLOAD IKKE BEKRAEFTET': return 'Kan forsoeges igen';
    case 'UI FEJL': return 'Koer igen eller kontroller UI';
    case 'EFTERKONTROL UKLAR':
    case 'UKLAR TIDLIGERE UPLOAD':
    case 'EKSISTERENDE BILAG - KONTROL':
    case 'FLERE KLADDER - KONTROL': return 'Kontroller manuelt i e-conomic';
    case 'FLERE FILER PAA BILAG': return 'Merge eller manuel behandling';
    case 'MANGLER FIL': return 'Find manglende kildefil';
    case 'FIL UDEN MAPPING': return 'Kontroller fysisk reference mod Uniconta finansdata og kladde';
    case 'TVETYDIG FIL':
    case 'TVETYDIG MAPPING': return 'Kontroller kilde og mapping';
    case 'DATO MATCH FEJL':
    case 'MANGLER I KLADDE': return 'Kontroller kladde og dato';
    case 'FILTYPE/STOERRELSE': return 'Kontroller filtype eller stoerrelse';
    case 'API FEJL': return 'Kontroller API-fejl foer nyt forsoeg';
    case SAME_FILE_STATUS: return 'Kontroller at samme dokument korrekt daekker begge referencer';
    default: return OK_STATUSES.includes(String(row.status||''))?'Ingen handling':'Kontroller manuelt';
  }
}
export function buildAttachmentWorkbookSpec(rows){
  const headers=[...REPORT_HEADERS,'Handling'];
  const values=r=>[...reportValues(r),attachmentAction(r)];
  const unmapped=rows.filter(r=>String(r.status||'')==='FIL UDEN MAPPING');
  const errors=rows.filter(r=>String(r.status||'')!=='FIL UDEN MAPPING'&&requiresAction(r));
  return {
    sheets:[
      {name:'Alle bilag',headers,rows:rows.map(values),numericColumns:['Regnskabsaar','Bilagsnummer','Fysisk reference']},
      {name:'Kraever handling',headers,rows:errors.map(values),numericColumns:['Regnskabsaar','Bilagsnummer','Fysisk reference']},
      {name:'Fil uden mapping',headers,rows:unmapped.map(values),numericColumns:['Regnskabsaar','Bilagsnummer','Fysisk reference']}
    ]
  };
}
export function writeAttachmentExtras(dir,rows,root,{exportWorkbook}={}){
  const specPath=path.join(dir,'attachment-report-workbook.json');
  const xlsxPath=path.join(dir,'attachment-report.xlsx');
  atomicJson(specPath,buildAttachmentWorkbookSpec(rows));
  const runExport=exportWorkbook||((spec,dest)=>{
    const ps1=path.join(root,'UnicontaImport','Export-PreviewWorkbook.ps1');
    const r=spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',ps1,'-JsonPath',spec,'-OutputPath',dest],{encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:4*1024*1024});
    if(r.error||r.status!==0)throw new Error(String(r.stderr||r.stdout||r.error?.message||'Excel-eksport fejlede').trim());
  });
  runExport(specPath,xlsxPath);
  return {xlsxPath,specPath};
}
function writeFinalReports(dir,report,root,log){
  try{
    const extra=writeAttachmentExtras(dir,report,root);
    log(`Excelrapport: ${extra.xlsxPath}`);
  }catch(e){
    log(`RAPPORT ADVARSEL: Kunne ikke oprette Excelrapporten: ${String(e.message||e)}`);
    log(`CSV-rapporten er stadig gemt: ${path.join(dir,'attachment-report.csv')}`);
  }
}
export function attachmentSummaryLines(rows){
  const relevant=rows.filter(r=>r.status!=='UDEN FOR PERIODE');
  const action=relevant.filter(r=>String(r.status||'')!=='FIL UDEN MAPPING'&&requiresAction(r));
  const unmapped=relevant.filter(r=>String(r.status||'')==='FIL UDEN MAPPING');
  const summary=counts(relevant);
  const lines=[
    '============================================================',
    'RESUME',
    '------------------------------------------------------------',
    `Bilag kontrolleret i perioden : ${relevant.length}`,
    `Allerede OK                  : ${summary['ALLEREDE UPLOAD OK']||0}`,
    `Nye uploads OK               : ${summary['UPLOAD OK']||0}`,
    `Samme fil som anden ref      : ${summary[SAME_FILE_STATUS]||0}`,
    `Kraever handling             : ${action.length}`,
    `Fil uden mapping             : ${unmapped.length}`,
    '',
    'KONKLUSION:'
  ];
  if(!action.length){
    lines.push('OK - Alle relevante bilag er i orden. Ingen manuel handling nødvendig.');
  }else{
    lines.push(`ADVARSEL - ${action.length} bilag kraever handling:`);
    const byStatus=counts(action);
    for(const [status,n] of Object.entries(byStatus))lines.push(`  - ${n} x ${status}`);
    if(action.length<=10){
      lines.push('');
      for(const r of action)lines.push(`  Bilag ${r.voucherNumber} | Ref ${r.physicalRef} | ${r.status}`);
    }
  }
  lines.push('============================================================');
  return lines;
}
function saveEntry(row,documentNumber,method){return {physicalRef:row.physicalRef,accountingYear:row.accountingYear,voucherNumber:row.voucherNumber,date:row.date,sha256:row.sha256,fileName:row.fileName,targetFingerprint:row.targetFingerprint,documentNumber,method,at:new Date().toISOString()};}
export function releaseStalePendingWithoutDocument(state,documents,{nowMs=Date.now(),minAgeMs=120000}={}){
  const released=[];
  for(const [key,pending] of Object.entries(state.pending||{})){
    const at=Date.parse(String(pending?.at||''));
    if(!Number.isFinite(at)||nowMs-at<minAgeMs)continue;
    const target={accountingYear:String(pending.accountingYear||''),voucherNumber:String(pending.voucherNumber||'')};
    if(!target.accountingYear||!target.voucherNumber)continue;
    if((documents.get(targetKey(target))||[]).length)continue;
    delete state.pending[key];
    released.push({...pending,stateKey:key});
  }
  return released;
}
export async function main({root=DEFAULT_ROOT,localOnly=false,runtime={}}={}) {
  root=path.resolve(root);
  if(Number(process.versions.node.split('.')[0])<18)throw new Error('Node.js 18 eller nyere kraeves.');
  const cfg=readJson(path.join(root,'config','uniconta.json'));
  const imp=readJson(path.join(root,'config','import.json'));
  const baseSettings=readJson(path.join(root,'config','settings.json'));
  const agreement=String(process.env.ECONAGENT_AGREEMENT||imp.expectedAgreement||baseSettings.expectedAgreement||'').trim();
  if(!/^\d+$/.test(agreement))throw new Error('Et numerisk aftalenummer kraeves.');
  if(!process.env.ECONAGENT_AGREEMENT&&String(baseSettings.expectedAgreement)!==agreement)throw new Error('settings/import har forskellige aftalenumre. Brug menuens aftalevalg.');
  const settings={...baseSettings,expectedAgreement:agreement};
  const dataPaths=ensureAgreementData(root,agreement);
  const inputDir=dataPaths.inputDir;
  const from=process.env.ECONAGENT_DATE_FROM||'',to=process.env.ECONAGENT_DATE_TO||'';
  const dir=path.join(dataPaths.diagnosticsDir,`attachments-${new Date().toISOString().replace(/[:.]/g,'-')}-${crypto.randomBytes(3).toString('hex')}`);
  fs.mkdirSync(dir,{recursive:true});
  const log=s=>{const line=String(s);console.log(line);fs.appendFileSync(path.join(dir,'run.log'),`[${new Date().toISOString()}] ${line}\n`,'utf8');};
  const release=lock(dataPaths);
  const interrupted=()=>{release();process.exit(130);};
  process.once('SIGINT',interrupted);process.once('SIGTERM',interrupted);
  let report=[];
  try{
    log(`EconAgent v${VERSION} - SAMLET BILAGSFLOW (NODE ZIP -> LOKALE FILER -> MATCH -> UPLOAD)`);
    log(`Aftale: ${agreement} | Kladde: ${imp.targetJournalName||'EconAgent'} | Periode: ${from||'hele eksporten'} - ${to||'hele eksporten'}`);
    log('Finansposteringer, inputfiler og importprofiler aendres IKKE. Ingen bogfoering.');
    const files=await inspectInputs(inputDir,async candidates=>{
      candidates.forEach((c,i)=>log(`[${i+1}] ${path.basename(c.path)} (${c.documentCount} dokumenter)`));
      return Number(await question('Vaelg bilagsarkiv (nummer, blank = stop): '))-1;
    });
    log(`Bilagsarkiv: ${files.zipPath}`);
    log(`Total-backup: ${files.backupZipPath?path.basename(files.backupZipPath):'ikke fundet (bilagsdelen laeser postering-CSV)'}`);
    const source=await prepareArchive(files.zipPath,path.join(dataPaths.workDir,'attachments','source'),log);
    const mapping=buildAttachmentMap(files.csvPath);
    const mapDir=path.join(dataPaths.workDir,'attachments','maps',agreement,mapping.sourceSha256);
    writeAttachmentMap(mapping,path.join(mapDir,'uniconta-attachment-map.json'),path.join(mapDir,'uniconta-attachment-map.csv'));
    log(`ZIP: ${source.totalEntries} filer. Udpakket og kontrolleret: ${source.entries.length} dokumenter.`);
    log(`Sidecar: ${mapping.mappingCount} referencer, ${mapping.mappedCount} mapped, ${mapping.ambiguousCount} tvetydige. Nyopbygget fra aktuel CSV.`);
    const localRows=addUnmappedArchiveRows(localPlan(mapping,source.entries,{from,to}),mapping,source.entries);
    report=localRows;writeReport(dir,report);
    atomicJson(path.join(dir,'local-check.json'),{version:VERSION,node:process.version,platform:process.platform,agreement,inputDir,zipPath:files.zipPath,archiveSha256:source.archiveSha256,sourceSha256:mapping.sourceSha256,totalZipFiles:source.totalEntries,documents:source.entries.length,physicalReferences:mapping.mappingCount,counts:counts(localRows),manifest:source.manifestPath});
    log('LOKAL KONTROL: '+Object.entries(counts(localRows)).map(([k,v])=>`${k}=${v}`).join(', '));
    if(localOnly){log(`Lokal test faerdig. Ingen e-conomic-kald. Rapport: ${dir}`);return {code:0,dir,report,source};}
    if(!files.backupZipPath)throw new Error('Total-backup kræves for at verificere kildevirksomheden før bilag sendes.');
    const master=loadUnicontaMasterdata({root,backupZip:files.backupZipPath,workDir:path.join(dataPaths.workDir,'attachment-source-check'),csvPath:files.csvPath});
    const history=validateSourceScope(root,agreement,master.company);
    if(history.pending)throw new Error('Et importforsøg er uafklaret. Kør EFTERKONTROL før bilagstilknytning.');
    if(!localRows.some(r=>r.status==='LOKALT KLAR'))throw new Error('Ingen lokale bilag kan matches i den valgte periode. Upload er ikke startet.');
    // Authentication and network access only occur after successful local extraction.
    const {secrets,api}=runtime.credentials?await runtime.credentials(agreement):credentials(root,agreement);
    const apiRead={...reads,...runtime};
    const apiDoc={...docs,...runtime};
    const self=await apiRead.getSelfReadonly({baseUrl:settings.apiBaseUrl,...api});
    if(String(self.agreementNumber)!==agreement)throw new Error(`SIKKERHEDSSTOP: /self=${self.agreementNumber}, forventet ${agreement}.`);
    log(`/self=${agreement} - OK.`);
    const journals=await apiRead.getCollection({baseUrl:settings.apiBaseUrl,path:'/journals',...api});
    const js=journals.filter(j=>String(j.name)===String(imp.targetJournalName||'EconAgent'));
    if(js.length!==1)throw new Error(`Kassekladden skal findes praecis en gang; fandt ${js.length}.`);
    const journal=js[0];
    const vouchers=await apiRead.getCollection({baseUrl:settings.apiBaseUrl,path:`/journals/${journal.journalNumber}/vouchers`,...api});
    const targets=targetIndex(vouchers);
    log(`Kladde: ${targets.count} linjer, ${targets.byVoucher.size} aar/bilag og ${targets.exact.size} dato-noegler.`);
    if(!targets.count)throw new Error('Kladden er tom. Bilag kan ikke tilknyttes. Genskab/kontroller importen foerst.');
    // Documents API identifies year/voucher, not journal. Detect overlapping targets.
    const desired = new Set(localRows.filter(r=>r.status==='LOKALT KLAR').map(targetKey));
    const collisions = new Map();
    for (const other of journals.filter(j=>String(j.journalNumber)!==String(journal.journalNumber))) {
      const otherVouchers = await apiRead.getCollection({baseUrl:settings.apiBaseUrl,path:`/journals/${other.journalNumber}/vouchers`,...api});
      for (const key of targetIndex(otherVouchers).byVoucher.keys()) {
        if (desired.has(key)) collisions.set(key, String(other.name||other.journalNumber));
      }
    }
    const beforeDocs=await apiDoc.getAllAttachedDocuments(api);
    const before=indexDocuments(beforeDocs);
    const statePath=path.join(dataPaths.workDir,'attachments',`attachment-state-${agreement}-v098.json`);
    const legacyPath=path.join(dataPaths.workDir,'attachments',`attachment-state-${agreement}.json`);
    const state=readJson(statePath,{schemaVersion:2,agreement,completed:{},pending:{}});
    if(state.schemaVersion!==2||state.agreement!==agreement||!state.completed||!state.pending)throw new Error('Checkpoint har forkert format/aftale. Checkpoint er bevaret.');
    let legacy=readJson(legacyPath,{completed:{}});
    if(legacy.agreement&&legacy.agreement!==agreement)legacy={completed:{}};

    // Et pending-checkpoint fra en tidligere koersel maa ikke blokere permanent,
    // naar e-conomic efter god ventetid stadig ikke har noget dokument paa maalet.
    // Kun gamle pending-poster frigives automatisk; helt nye/usikre forsog bevares.
    const releasedPending=releaseStalePendingWithoutDocument(state,before);
    if(releasedPending.length){
      atomicJson(statePath,state);
      for(const p of releasedPending)log(`CHECKPOINT: Frigiver tidligere uklar upload for bilag ${p.voucherNumber}/${p.accountingYear} | ref ${p.physicalRef}. Intet dokument findes i e-conomic; nyt forsog er tilladt.`);
    }

    report=livePlan(localRows,targets,before,state,legacy);
    for(const row of report)if(collisions.has(targetKey(row))){
      row.status='FLERE KLADDER - KONTROL';
      row.error='Samme aar/bilagsnummer findes ogsaa i kladden '+collisions.get(targetKey(row))+'. Intet dokument sendes.';
    }
    const saveState=()=>atomicJson(statePath,state);
    const complete=(row,num,method)=>{
      row.status='UPLOAD OK';row.documentNumber=num;row.error='';
      state.completed[row.stateKey]=saveEntry(row,num,method);delete state.pending[row.stateKey];saveState();
    };
    for(const r of report)if(r.status==='BEKRAEFTET EFTER GENSTART')complete(r,r.documentNumber,'GENSTART KONTROL');
    writeReport(dir,report);
    log('PREVIEW: '+Object.entries(counts(report)).map(([k,v])=>`${k}=${v}`).join(', '));
    log(`Kontrolrapport: ${path.join(dir,'attachment-report.csv')}`);
    const ready=report.filter(r=>r.status==='KLAR');
    if(!ready.length){
      log('Ingen sikre nye uploads. Eksisterende eller uklare dokumenter bliver ikke uploadet igen.');
      const summary=counts(report);
      log('RESULTAT: '+Object.entries(summary).map(([k,v])=>`${k}=${v}`).join(', '));
      for(const line of attachmentSummaryLines(report))log(line);
      writeFinalReports(dir,report,root,log);
      const folders=writeManualAttachmentFolders(dataPaths.outputDir,report,source.entries);
      log(folders.unmapped.count?`Fil uden mapping: ${folders.unmapped.count} bilagsfiler kopieret til ${folders.unmapped.dir}`:'Fil uden mapping: Ingen filer.');
      log(folders.manual.count?`Manuel behandling: ${folders.manual.count} bilagsfiler kopieret til ${folders.manual.dir}`:'Manuel behandling: Ingen bilagsfiler at kopiere.');
      log('Kladden er IKKE bogfoert.');
      log(`Kontrolrapport: ${path.join(dir,'attachment-report.csv')}`);
      return {code:report.some(r=>!OK_STATUSES.includes(r.status))?2:0,dir,report};
    }
    const answer=runtime.confirm?await runtime.confirm(agreement,ready):await question(`\n${ready.length} bilag er KLAR. Skriv ${agreement} for at vedhaefte dem (blank = stop). Kladden bogfoeres IKKE:\n> `);
    if(String(answer)!==agreement){log('Upload ikke bekraeftet. Ingen dokumenter er sendt.');return {code:0,dir,report};}
    const markPending=async row=>{
      await validateExtractedFile(row);
      state.pending[row.stateKey]={...saveEntry(row,null,'STARTET'),attemptId:crypto.randomUUID()};saveState();
    };
    const refresh=async ()=>indexDocuments(await apiDoc.getAllAttachedDocuments(api));
    const ensureNoExisting=async row=>{
      const now=await refresh();
      if((now.get(targetKey(row))||[]).length){row.status='EKSISTERENDE BILAG - KONTROL';row.error='Dokument opstod efter preview. Ingen ekstra upload.';writeReport(dir,report);return false;}
      return true;
    };
    let useUi=false;
    log('PLAN A: Officiel Documents API. Plan B aktiveres kun ved HTTP 403 LicenseIsReadOnly.');
    for(const row of ready){
      if(!await ensureNoExisting(row))continue;
      await markPending(row);
      try{
        const created=await apiDoc.attachDocument({filePath:row.localPath,originalFilename:row.fileName,accountingYear:row.accountingYear,voucherNumber:Number(row.voucherNumber),note:`EconAgent | Uniconta ref ${row.physicalRef}`,
          onConflict:1,idempotencyKey:'econagent-'+digest([agreement,journal.journalNumber,row.stateKey,state.pending[row.stateKey].attemptId]),...api});
        state.pending[row.stateKey].documentNumber=created.number;saveState();
        const checked=await apiDoc.getAttachedDocument({number:created.number,...api});
        if(targetKey(checked)!==targetKey(row))throw new Error('Dokumentnummer peger ikke paa det forventede maal.');
        complete(row,created.number,'PLAN A');log(`Bilag ${row.voucherNumber}/${row.accountingYear} | ref ${row.physicalRef} -> UPLOAD OK (#${created.number})`);
      }catch(e){
        if(isLicenseReadOnly(e)){
          delete state.pending[row.stateKey];saveState();useUi=true;row.status='KLAR';
          log('PLAN A: LicenseIsReadOnly. Fortsaetter med PLAN B i brugerfladen.');break;
        }
        row.status='API FEJL';row.error=String(e.message||e);
        // Definitive rejection did not accept a file. Transport/5xx/verification failures stay pending.
        if([400,401,403,404,409,413,422,429].includes(Number(e.status))){delete state.pending[row.stateKey];saveState();}
        log(`STOP ved API: ${row.error}`);writeReport(dir,report);
        throw new Error('API afviste/kunne ikke bekraefte uploaden. Ingen automatisk gentagelse eller UI-fallback paa denne fejl.');
      }
      writeReport(dir,report);
    }
    if(useUi){
      // One last read before the batch prevents ordinary restart duplicates.
      const now=await refresh();
      const items=[];
      for(const r of ready.filter(x=>x.status==='KLAR')){
        if((now.get(targetKey(r))||[]).length){r.status='EKSISTERENDE BILAG - KONTROL';continue;}items.push(r);
      }
      const ui=runtime.attachDraftDocumentsViaUi || (await import('./planb.mjs')).attachDraftDocumentsViaUi;
      const waitForUiUploadConfirmation=async row=>{
        const delays=runtime.skipWait?[0]:[500,1000,1500,2000,3000,4000];
        for(const delay of delays){
          if(delay)await new Promise(r=>setTimeout(r,delay));
          const now=await refresh();
          if((now.get(targetKey(row))||[]).length)return true;
        }
        return false;
      };
      const results=await ui({root,secrets,settings,journal,items,diagnosticsDir:dir,log,beforeSend:markPending,afterSend:waitForUiUploadConfirmation,onResult:async result=>{
        result.item.status=result.ok?'UI SENDT':result.started?'UKLAR TIDLIGERE UPLOAD':'UI FEJL';
        result.item.error=result.error||'';writeReport(dir,report);
      }});
      const checkRows=results.filter(r=>r.ok||r.started).map(r=>r.item);
      let after=new Map();
      for(let attempt=0;attempt<3;attempt++){
        if(!runtime.skipWait)await new Promise(r=>setTimeout(r,attempt?4000:1500));
        after=await refresh();
        if(checkRows.every(r=>(after.get(targetKey(r))||[]).length))break;
      }
      for(const result of results){
        const row=result.item,found=after.get(targetKey(row))||[];
        if(found.length===1&&(result.ok||result.started)){
          complete(row,found[0].number,'PLAN B');
          log(`Bilag ${row.voucherNumber}/${row.accountingYear} | ref ${row.physicalRef} -> UPLOAD OK (#${row.documentNumber})`);
        }else if(result.ok&&found.length===0){
          // UI-flowet naaede helt igennem, men e-conomic viser stadig intet dokument
          // efter gentagne API-efterkontroller. Det er ikke en bekræftet upload.
          // Frigiv checkpointet, saa næste kørsel må forsøge igen.
          delete state.pending[row.stateKey];saveState();
          row.status='UPLOAD IKKE BEKRAEFTET';
          row.error='UI-flow afsluttet, men intet dokument blev fundet i e-conomic efter efterkontrol. Checkpoint er frigivet; bilaget kan forsoeges igen.';
          log(`Bilag ${row.voucherNumber}/${row.accountingYear} | ref ${row.physicalRef} -> UPLOAD IKKE BEKRAEFTET. Intet dokument fundet; checkpoint frigivet.`);
        }else if(result.ok||result.started){
          row.status='EFTERKONTROL UKLAR';
          row.error='Upload kan vaere sket eller flere dokumenter blev fundet. Pending-checkpoint forhindrer blind gen-upload.';
        }else {row.status='UI FEJL';row.error=result.error||'Ingen fil blev sendt.';}
      }
      writeReport(dir,report);
    }
    const summary=counts(report);
    log('RESULTAT: '+Object.entries(summary).map(([k,v])=>`${k}=${v}`).join(', '));
    for(const line of attachmentSummaryLines(report))log(line);
    writeFinalReports(dir,report,root,log);
    const folders=writeManualAttachmentFolders(dataPaths.outputDir,report,source.entries);
    log(folders.unmapped.count?`Fil uden mapping: ${folders.unmapped.count} bilagsfiler kopieret til ${folders.unmapped.dir}`:'Fil uden mapping: Ingen filer.');
    log(folders.manual.count?`Manuel behandling: ${folders.manual.count} bilagsfiler kopieret til ${folders.manual.dir}`:'Manuel behandling: Ingen bilagsfiler at kopiere.');
    log('Kladden er IKKE bogfoert.');
    log(`Kontrolrapport: ${path.join(dir,'attachment-report.csv')}`);
    return {code:report.some(r=>!OK_STATUSES.includes(r.status))?2:0,dir,report};
  }catch(e){
    log(`STOP: ${e.message}`);if(report.length)writeReport(dir,report);
    atomicJson(path.join(dir,'error.json'),{version:VERSION,error:String(e.message||e),at:new Date().toISOString()});
    throw e;
  }finally{release();process.removeListener('SIGINT',interrupted);process.removeListener('SIGTERM',interrupted);}
}
