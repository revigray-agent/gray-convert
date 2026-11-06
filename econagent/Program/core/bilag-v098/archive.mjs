/** Single Node ZIP path on Windows and Linux. No PowerShell or shell ZIP output. */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import zipBundle from './vendor/zip-reader.cjs';
const { yauzl } = zipBundle;
export const READER_VERSION = '0.9.8-node-zip-2';
export const ALLOWED = new Set(['.pdf', '.jpg', '.jpeg', '.png']);
const MAX_ENTRIES = 50000;
const MAX_ARCHIVE_BYTES = 8 * 1024 ** 3;
const MAX_TOTAL_BYTES = 4 * 1024 ** 3;
const MAX_ENTRY_BYTES = 100 * 1024 ** 2;
const crcTable = Uint32Array.from({length: 256}, (_, n) => {
  for (let i=0;i<8;i++) n=(n&1)?0xedb88320^(n>>>1):n>>>1;
  return n>>>0;
});
export function crcUpdate(crc, chunk) {
  for (const b of chunk) crc = crcTable[(crc ^ b)&255] ^ (crc>>>8);
  return crc>>>0;
}
export async function sha256File(filePath) {
  const h=crypto.createHash('sha256');
  for await (const b of fs.createReadStream(filePath)) h.update(b);
  return h.digest('hex');
}
export function physicalRef(name) {
  const m=/^(\d+)(?:_|(?=\.(?:pdf|jpe?g|png)$))/i.exec(path.posix.basename(String(name).replaceAll('\\','/')));
  return m ? BigInt(m[1]).toString() : null;
}
export function entryInfo(e) {
  const fullName=e.fileName.replaceAll('\\','/');
  const mode=(e.externalFileAttributes>>>16)&0xf000;
  if (mode===0xa000) throw new Error(`ZIP indeholder et symbolsk link: ${fullName}`);
  if (fullName.includes('\0') || /^(?:\/|[A-Za-z]:)/.test(fullName) || fullName.split('/').includes('..')) {
    throw new Error(`Usikker filsti i ZIP: ${fullName}`);
  }
  return {fullName, name:path.posix.basename(fullName), length:e.uncompressedSize,
    compressedLength:e.compressedSize, crc32:e.crc32>>>0, compression:e.compressionMethod,
    directory:fullName.endsWith('/') || (e.externalFileAttributes&0x10)!==0 && !e.uncompressedSize,
    encrypted:(e.generalPurposeBitFlag&1)!==0, physicalRef:physicalRef(fullName)};
}
async function openZip(file) {
  const s=await fsp.stat(file);
  if (!s.isFile() || s.size===0 || s.size>MAX_ARCHIVE_BYTES) throw new Error(`Ugyldig ZIP-stoerrelse: ${file} (${s.size} bytes)`);
  return new Promise((resolve,reject)=>yauzl.open(file,{lazyEntries:true,autoClose:false,decodeStrings:true,validateEntrySizes:true},(e,z)=>e?reject(e):resolve(z)));
}
async function walkZip(file, onEntry) {
  const z=await openZip(file);
  try {
    await new Promise((resolve,reject)=>{
      let done=false,n=0;
      const fail=e=>{if(!done){done=true;reject(new Error(`ZIP ${path.basename(file)}: ${e.message||e}`));}};
      z.on('error',fail);
      z.on('end',()=>{if(!done){done=true;resolve();}});
      z.on('entry', e=>{
        if(done)return;
        if(++n>MAX_ENTRIES){fail(new Error('For mange filer i arkivet.'));return;}
        Promise.resolve().then(()=>onEntry(e,z,n)).then(()=>{if(!done)z.readEntry();},fail);
      });
      z.readEntry();
    });
  } finally {z.close();}
}
export async function listArchive(file) {
  const entries=[];
  await walkZip(file,e=>entries.push(entryInfo(e)));
  return entries;
}
/** Inspect top-level input files. Never infer archive roles from a customer name. */
export async function inspectInputs(inputDir, choose) {
  const dir=path.resolve(inputDir);
  const entries=await fsp.readdir(dir,{withFileTypes:true});
  const files=entries.filter(e=>e.isFile()).map(e=>path.join(dir,e.name));
  const csv=files.filter(f=>/\.csv$/i.test(f));
  if(csv.length!==1)throw new Error(`Input skal have praecis 1 postering-CSV. Fandt ${csv.length}. Ingen filer omdoebes automatisk.`);
  const zips=files.filter(f=>/\.zip$/i.test(f)).sort();
  if(!zips.length)throw new Error('Input indeholder ingen ZIP-filer.');
  const inventories=[];
  for(const f of zips){
    const es=await listArchive(f);
    const names=new Set(es.filter(x=>!x.directory).map(x=>x.name.toLowerCase()));
    const isBackup=names.has('gltransclient.csv') && (names.has('debtorclient.csv')||names.has('creditorclient.csv'));
    const documents=es.filter(x=>!x.directory&&ALLOWED.has(path.extname(x.name).toLowerCase()));
    inventories.push({path:f,entries:es,kind:isBackup?'backup':documents.length?'documents':'other',documentCount:documents.length});
  }
  const backups=inventories.filter(x=>x.kind==='backup');
  if(backups.length>1)throw new Error('Flere total-backups i input. Behold kun den aktuelle kundes backup i input.');
  const candidates=inventories.filter(x=>x.kind==='documents');
  let selected;
  if(candidates.length===1)selected=candidates[0];
  else if(candidates.length>1 && choose){
    const ix=await choose(candidates);
    if(!Number.isInteger(ix)||ix<0||ix>=candidates.length)throw new Error('Bilagsarkiv ikke valgt.');
    selected=candidates[ix];
  } else if(candidates.length>1)throw new Error('Flere mulige bilagsarkiver. Start interaktivt og vaelg arkivet.');
  if(!selected)throw new Error('Ingen PDF/JPG/PNG-filer fundet i input-arkiverne. Arkiver: '+inventories.map(x=>`${path.basename(x.path)} (${x.entries.filter(e=>!e.directory).length} filer)`).join(', '));
  return {csvPath:csv[0],zipPath:selected.path,backupZipPath:backups[0]?.path||null,inventory:inventories,zipEntries:selected.entries};
}
function magicOK(ext, b) {
  if(ext==='.pdf')return b.subarray(0,1024).includes(Buffer.from('%PDF-'));
  if(ext==='.png')return b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  return b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255;
}
async function regularDirectory(dir) {
  await fsp.mkdir(dir,{recursive:true});
  const s=await fsp.lstat(dir);
  if(!s.isDirectory()||s.isSymbolicLink())throw new Error(`Usikker arbejdsmappe: ${dir}`);
}
export async function validateExtractedFile(entry) {
  if(!entry.localPath)throw new Error('Bilagsfilen har ingen lokal sti.');
  const s=await fsp.lstat(entry.localPath);
  if(!s.isFile()||s.isSymbolicLink()||s.size!==entry.length)throw new Error(`Udpakket fil er aendret/mangler: ${entry.name}`);
  if(await sha256File(entry.localPath)!==entry.sha256)throw new Error(`Kontrolsum fejler for udpakket bilag: ${entry.name}`);
  return true;
}
/** Extract into an archive-fingerprint-specific folder; only publish a complete manifest. */
export async function prepareArchive(zipPath, sourceRoot, log=()=>{}) {
  zipPath=path.resolve(zipPath);
  const archiveSha256=await sha256File(zipPath);
  await regularDirectory(sourceRoot);
  const dest=path.join(sourceRoot,archiveSha256);
  const manifestPath=path.join(dest,'manifest.json');
  if(fs.existsSync(manifestPath)){
    let m;
    try{m=JSON.parse(await fsp.readFile(manifestPath,'utf8'));}catch{}
    if(m?.readerVersion===READER_VERSION&&m.archiveSha256===archiveSha256&&Array.isArray(m.entries)&&m.entries.length){
      let valid=true;
      for(const e of m.entries){
        if(path.dirname(e.relativePath)!=='files'||path.basename(e.relativePath)!==e.relativePath.split('/').at(-1)){valid=false;break;}
        try{await validateExtractedFile({...e,localPath:path.join(dest,e.relativePath)});}catch{valid=false;break;}
      }
      if(valid){log(`Udpakning: ${m.entries.length} lokale filer genkontrolleret (SHA-256).`);return {...m,manifestPath,entries:m.entries.map(e=>({...e,localPath:path.join(dest,e.relativePath)})),reused:true};}
    }
    // Keep invalid/old data for diagnostics, not a blind overwrite or deletion.
    await fsp.rename(dest,`${dest}.invalid-${crypto.randomUUID()}`);
  } else if(fs.existsSync(dest)) {
    await fsp.rename(dest,`${dest}.incomplete-${crypto.randomUUID()}`);
  }
  const temp=`${dest}.tmp-${crypto.randomUUID()}`;
  await regularDirectory(path.join(temp,'files'));
  const out=[],ignored=[];let total=0,totalEntries=0;
  try {
    await walkZip(zipPath,async(e,z,n)=>{
      const info=entryInfo(e);if(info.directory)return;
      totalEntries++;
      const ext=path.extname(info.name).toLowerCase();
      if(!ALLOWED.has(ext)){ignored.push(info);return;}
      if(info.encrypted)throw new Error(`Krypteret bilag: ${info.fullName}`);
      if(![0,8].includes(info.compression))throw new Error(`Ikke-understoettet ZIP-komprimering ${info.compression}: ${info.fullName}`);
      if(info.length<1||info.length>MAX_ENTRY_BYTES)throw new Error(`Ugyldig bilagsstoerrelse: ${info.fullName} (${info.length} bytes)`);
      total+=info.length;
      if(total>MAX_TOTAL_BYTES)throw new Error('Udpakket bilagsmateriale overstiger 4 GiB.');
      // Never use an archive filename as a filesystem path (long paths/accents/collisions).
      const rel=`files/${String(n).padStart(6,'0')}${ext}`;
      const destFile=path.join(temp,rel);
      const stream=await new Promise((res,rej)=>z.openReadStream(e,(err,s)=>err?rej(err):res(s)));
      const h=crypto.createHash('sha256');let crc=0xffffffff,size=0,prefix=Buffer.alloc(0);
      const check=new Transform({transform(b,_enc,cb){
        size+=b.length;
        if(size>info.length||size>MAX_ENTRY_BYTES){cb(new Error('Udpakket fil er stoerre end ZIP-oplysningerne.'));return;}
        h.update(b);crc=crcUpdate(crc,b);
        if(prefix.length<1024)prefix=Buffer.concat([prefix,b.subarray(0,1024-prefix.length)]);
        cb(null,b);
      }});
      await pipeline(stream,check,fs.createWriteStream(destFile,{flags:'wx'}));
      if(size!==info.length||((crc^0xffffffff)>>>0)!==info.crc32)throw new Error(`CRC/stoerrelseskontrol fejler: ${info.fullName}`);
      if(!magicOK(ext,prefix))throw new Error(`Filindhold passer ikke til filtypen: ${info.fullName}`);
      out.push({...info,relativePath:rel,sha256:h.digest('hex')});
    });
    if(!out.length)throw new Error('Arkivet gav 0 fysiske bilagsfiler. Upload stoppet.');
    if(await sha256File(zipPath)!==archiveSha256)throw new Error('ZIP-filen blev aendret under udpakningen. Proev igen naar kopieringen er faerdig.');
    const m={schemaVersion:1,readerVersion:READER_VERSION,archiveSha256,sourceZip:path.basename(zipPath),sourceBytes:(await fsp.stat(zipPath)).size,generatedAt:new Date().toISOString(),totalEntries,entries:out,ignored};
    await fsp.writeFile(path.join(temp,'manifest.json'),JSON.stringify(m,null,2),'utf8');
    await fsp.rename(temp,dest);
    log(`Udpakning: ${out.length} filer skrevet og CRC-kontrolleret.`);
    return {...m,manifestPath,entries:out.map(e=>({...e,localPath:path.join(dest,e.relativePath)})),reused:false};
  } catch(e){
    // The partially extracted folder has a .tmp suffix and is never used for uploads.
    throw new Error(`Bilagsudpakning stoppet: ${e.message}. Diagnosemappe: ${temp}`);
  }
}
