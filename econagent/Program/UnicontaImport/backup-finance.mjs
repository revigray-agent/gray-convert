// ECONAGENT-HF2-20261015
// Uniconta Total backup is the sole financial source. Output is private derived work data.
import fs from 'node:fs';
import path from 'node:path';
import { readZip, findZipEntry } from '../src/zip-read.mjs';
import { readUnicontaCsv, parseDanishNumber } from './uniconta-parser.mjs';

const clean=v=>String(v??'').trim();
const cell=v=>{const s=String(v??'');return /[;"\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
const amount=v=>{const n=parseDanishNumber(v);if(!Number.isFinite(n))throw new Error('STOP: Ugyldigt belob i GLTransClient.csv.');return n;};
const readTable=(entries,name,dir)=>{
 const entry=findZipEntry(entries,name);
 const p=path.join(dir,name);
 fs.mkdirSync(path.dirname(p),{recursive:true});
 fs.writeFileSync(p,entry.read());
 return readUnicontaCsv(p,{allowEmpty:true}).rows;
};
const H=['Dato','Dokumentdato','Konto','Kontonavn','Kontotype','Kontotype#2','Bilag','Linjenr','Faktura','Bogføringsnummer','Beløb','Debet','Kredit','Tekst','Oprindelse','Rettelse','Annulleret','Ugyldig','Serie','Moms','Momsbeløb','Grundbeløb','Valuta','Beløb valuta','Fysisk bilag','Ref til fysisk bilag','Debitor/Kreditor','Projekt','Art'];

export function financeRowsFromBackup(gl, creditorGroups=[], debtorGroups=[]) {
 const creditorControl=new Set(creditorGroups.map(x=>clean(x.SummeryAccount)).filter(Boolean));
 const debtorControl=new Set(debtorGroups.map(x=>clean(x.SummeryAccount)).filter(Boolean));
 return gl.map((r,i)=>{
  const side=clean(r.DCType),origin=clean(r.Origin),account=clean(r.Account),party=clean(r.DCAccount);
  const isPrimary=(side==='Kreditor'&&origin==='Kreditor')||(side==='Debitor'&&origin==='Debitor');
  const isAdjustment=['Kursdifference','Øredifference'].includes(origin) &&
   ((side==='Kreditor'&&creditorControl.has(account))||(side==='Debitor'&&debtorControl.has(account)));
  if((isPrimary||isAdjustment)&&!party)throw new Error('STOP: Reskontro-finanslinje uden DCAccount, kilde '+(i+2));
  const typ=clean(r.AccountType); // First Kontotype is the GL type, NOT DCType.
  const n=amount(r.Amount);
  return {'Dato':r.Date,'Dokumentdato':r.DocumentDate,'Konto':account,'Kontonavn':r.Name,'Kontotype':typ,'Kontotype#2':side,
   'Bilag':r.Voucher,'Linjenr':r.VoucherLine,'Faktura':r.Invoice,'Bogføringsnummer':r.JournalPostedId,
   'Beløb':r.Amount,'Debet':clean(r.Correction)==='1'?(n<0?String(n).replace('.',','):'0'):(n>0?String(n).replace('.',','):'0'),'Kredit':clean(r.Correction)==='1'?(n>0?String(-n).replace('.',','):'0'):(n<0?String(-n).replace('.',','):'0'),
   'Tekst':r.Text,'Oprindelse':origin,'Rettelse':r.Correction,'Annulleret':r.Canceled,'Ugyldig':r.Void,
   'Serie':r.NumberSerie,'Moms':r.Vat,'Momsbeløb':r.AmountVat,'Grundbeløb':r.AmountBase,'Valuta':r.Currency,
   'Beløb valuta':r.AmountCur,'Fysisk bilag':clean(r.DocumentRef)&&clean(r.DocumentRef)!=='0'?'1':'0',
   'Ref til fysisk bilag':r.DocumentRef,
   'Debitor/Kreditor':party,'Projekt':r.Project,'Art':r.PrCategory};
 });
}
export function writeFinanceCsvFromBackup(backupZip,workDir){
 const entries=readZip(backupZip);
 // Fail closed on missing financial and creditor data, never silently use stale external CSV.
 const gl=readTable(entries,'GLTransClient.csv',workDir);
 const cgEntry=findZipEntry(entries,'CreditorGroupClient.csv',true);
 const dgEntry=findZipEntry(entries,'DebtorGroupClient.csv',true);
 const cg=cgEntry?readTable(entries,'CreditorGroupClient.csv',workDir):[];
 const dg=dgEntry?readTable(entries,'DebtorGroupClient.csv',workDir):[];
 // A finance-only Uniconta customer can lack reskontro groups; real reskontro rows cannot.
 for(const side of ['Kreditor','Debitor']){
   const groupSet=new Set((side==='Kreditor'?cg:dg).map(r=>clean(r.SummeryAccount)).filter(Boolean));
   for(const r of gl){
     if(clean(r.DCType)!==side || clean(r.Origin)!==side)continue;
     if(!groupSet.has(clean(r.Account)))throw new Error('STOP: '+side+'-kontrolpost paa konto '+clean(r.Account)+' mangler matchende samlekonto i Uniconta Backup.');
   }
 }
 if(!gl.length)throw new Error('STOP: Total backup indeholder ingen GLTransClient-poster.');
 const rows=financeRowsFromBackup(gl,cg,dg);
 const out=path.join(workDir,'finansposter-fra-backup.csv');
 fs.writeFileSync(out,Buffer.concat([Buffer.from([239,187,191]),Buffer.from([H.map(cell).join(';'),...rows.map(r=>H.map(h=>cell(r[h])).join(';'))].join('\r\n')+'\r\n','utf8')]));
 return out;
}
