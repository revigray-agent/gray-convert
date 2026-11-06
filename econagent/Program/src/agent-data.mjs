import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { agreementPaths } from './paths.mjs';
import { writeJsonDurably } from './durable-store.mjs';

export function ensureAgreementData(root,agreement){
  const p=agreementPaths(root,agreement);
  const {mappingFile,historyFile}=p;
  for(const d of [p.agreementDir,p.inputDir,p.outputDir,p.workDir,p.dashboardDir,p.diagnosticsDir]) fs.mkdirSync(d,{recursive:true});
  const template=path.join(p.masterDir,'MappingKilde-template.xlsx');
  if(!fs.existsSync(mappingFile)){
    if(!fs.existsSync(template)) throw new Error(`MappingKilde-template mangler: ${template}`);
    fs.copyFileSync(template,mappingFile,fs.constants.COPYFILE_EXCL);
  }
  if(!fs.existsSync(historyFile)) writeJsonDurably(historyFile,{version:2,agreement:p.agreement,source:null,imports:[],entries:{},groups:{},pending:null,legacyReviewRequired:false});
  return p;
}

export function makeRunId(){
  return `${new Date().toISOString().replace(/[:.]/g,'-')}-${crypto.randomBytes(3).toString('hex')}`;
}
function copyTree(src,dst){
  if(!fs.existsSync(src)) return;
  fs.mkdirSync(dst,{recursive:true});
  for(const e of fs.readdirSync(src,{withFileTypes:true})){
    if(e.name==='.gitkeep'||e.name.toLowerCase()==='arkiv') continue;
    const a=path.join(src,e.name), b=path.join(dst,e.name);
    if(e.isDirectory()) copyTree(a,b); else fs.copyFileSync(a,b);
  }
}
export function snapshotCurrentInput(root,agreement,runId){
  const p=ensureAgreementData(root,agreement);
  const id=runId||makeRunId(); const dst=path.join(p.inputDir,id);
  if(!fs.existsSync(dst)){
    fs.mkdirSync(dst,{recursive:true});
    for(const e of fs.readdirSync(p.inputDir,{withFileTypes:true})) if(e.isFile()&&e.name!=='.gitkeep') fs.copyFileSync(path.join(p.inputDir,e.name),path.join(dst,e.name));
  }
  return dst;
}
export function archiveCurrentOutput(root,agreement,runId){
  const p=ensureAgreementData(root,agreement); const id=runId||makeRunId(); const dst=path.join(p.workDir,'output-archive',id);
  if(!fs.existsSync(dst)) copyTree(p.outputDir,dst); return dst;
}
