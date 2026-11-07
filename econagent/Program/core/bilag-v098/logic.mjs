import crypto from 'node:crypto';
import path from 'node:path';
import { physicalRef, ALLOWED } from './archive.mjs';
export const MAX_UPLOAD_BYTES=9*1024*1024;
export const SAME_FILE_STATUS='SAMME FIL SOM ANDEN REF';
export const digest=x=>crypto.createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex');
export function periodBound(v){
  if(!v)return '';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)throw new Error(`Ugyldig datograense: ${v}. Brug menuens datovalg.`);
  return v;
}
export function indexFiles(entries){
  const map=new Map();
  for(const f of entries){
    const ref=physicalRef(f.name);if(!ref)continue;
    if(!map.has(ref))map.set(ref,[]);
    const group=map.get(ref);
    // Identical repeated ZIP entries count as one document, not an ambiguous match.
    if(!group.some(e=>e.sha256===f.sha256&&e.length===f.length))group.push(f);
  }
  return map;
}
export const targetKey=r=>`${r.accountingYear}|${r.voucherNumber}`;
export const dateKey=r=>`${targetKey(r)}|${r.date}`;
export function targetIndex(vouchers){
  const byVoucher=new Map(),exact=new Map();
  let count=0;
  for(const v of vouchers){
    const rawYear=v.accountingYear?.year??v.accountingYear;
    const year=typeof rawYear==='string'||typeof rawYear==='number'?String(rawYear):'';
    for(const [kind,entries] of Object.entries(v.entries||{})){
      if(!Array.isArray(entries))continue;
      for(const e of entries){
        const date=String(e.date||'').slice(0,10);const voucher=String(e.voucherNumber??v.voucherNumber??'');
        if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d+$/.test(voucher))continue;
        const r={accountingYear:year||date.slice(0,4),voucherNumber:voucher,date};
        const fp={kind,date,voucher,entryNumber:e.entryNumber??null,id:e.id??null,self:e.self??v.self??'',account:e.account?.accountNumber??null,customer:e.customer?.customerNumber??null,supplier:e.supplier?.supplierNumber??null,amount:e.amount??null,amountBaseCurrency:e.amountBaseCurrency??null,currency:e.currency??null};
        const k=targetKey(r),dk=dateKey(r);
        if(!byVoucher.has(k))byVoucher.set(k,[]);byVoucher.get(k).push(fp);
        if(!exact.has(dk))exact.set(dk,[]);exact.get(dk).push(fp);count++;
      }
    }
  }
  const fingerprint=key=>digest((exact.get(key)||[]).map(x=>JSON.stringify(x)).sort());
  return {byVoucher,exact,count,fingerprint};
}
export function indexDocuments(docs){
  const map=new Map();
  for(const d of docs){
    if(!d||d.voucherNumber==null||d.accountingYear==null)continue;
    const k=targetKey(d);if(!map.has(k))map.set(k,[]);map.get(k).push(d);
  }
  return map;
}
export function stateKey(row){return digest([row.sourceSha256,row.accountingYear,row.voucherNumber,row.date,row.physicalRef,row.sha256,row.targetFingerprint]);}
export function localPlan(mapping,entries,{from='',to=''}={}){
  from=periodBound(from);to=periodBound(to);if(from&&to&&from>to)throw new Error('Til dato ligger foer fra dato.');
  const zip=indexFiles(entries),rows=[];
  for(const m of mapping.mappings){
    const r={physicalRef:String(m.physicalRef),accountingYear:String(m.accountingYear||''),voucherNumber:String(m.voucherNumber||''),date:m.date||'',targetRule:m.targetRule,sourceSha256:mapping.sourceSha256,fileName:'',error:'',status:'LOKALT KLAR'};
    if((from&&r.date<from)||(to&&r.date>to)){r.status='UDEN FOR PERIODE';rows.push(r);continue;}
    const files=zip.get(r.physicalRef)||[];
    if(m.status!=='MAPPED'){r.status='TVETYDIG MAPPING';r.error='Ingen entydig dato/bilagsnoegle.';}
    else if(!files.length){r.status='MANGLER FIL';r.error='Den fysiske reference findes ikke i dette arkiv.';}
    else if(files.length>1){r.status='TVETYDIG FIL';r.error='Flere forskellige dokumenter med samme reference.';r.fileName=files.map(f=>f.fullName).join(' | ');}
    else {
      const f=files[0];Object.assign(r,{fileName:f.name,fullName:f.fullName,localPath:f.localPath,sha256:f.sha256,length:f.length});
      if(!ALLOWED.has(path.extname(f.name).toLowerCase())||!f.length||f.length>MAX_UPLOAD_BYTES){r.status='FILTYPE/STOERRELSE';r.error='API-graense: PDF/JPG/PNG, hoejst 9 MiB pr. fil.';}
    }
    rows.push(r);
  }
  return rows;
}
export function livePlan(localRows,targets,documents,state,legacy={completed:{}}){
  const rows=localRows.map(x=>({...x}));
  const groups=new Map();
  for(const r of rows){if(r.status!=='LOKALT KLAR')continue;const k=targetKey(r);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
  // v2.3.1: Samme fil (SHA-256 + stoerrelse) paa samme aar/bilag/dato under flere referencer
  // uploades kun via laveste reference. Forskellige filer eller datoer forbliver blokeret.
  const primaryOf=new Map();
  for(const [k,g] of groups){
    if(g.length<2)continue;
    const f=g[0];
    if(!g.every(r=>r.sha256&&r.sha256===f.sha256&&r.length===f.length&&r.date===f.date))continue;
    primaryOf.set(k,[...g].sort((a,b)=>Number(a.physicalRef)-Number(b.physicalRef)||String(a.physicalRef).localeCompare(String(b.physicalRef)))[0]);
  }
  for(const r of rows){
    if(r.status!=='LOKALT KLAR')continue;
    if(!targets.exact.has(dateKey(r))){r.status=targets.byVoucher.has(targetKey(r))?'DATO MATCH FEJL':'MANGLER I KLADDE';r.error='Ingen aktuel kladdenoegle med den forventede dato/bilagsnummer.';continue;}
    r.targetFingerprint=targets.fingerprint(dateKey(r));r.stateKey=stateKey(r);
    const primary=primaryOf.get(targetKey(r));
    if(primary&&primary!==r){r.status=SAME_FILE_STATUS;r.error=`Identisk fil som ref ${primary.physicalRef} paa samme dato/bilag. Uploades kun via ref ${primary.physicalRef}.`;continue;}
    const docs=documents.get(targetKey(r))||[];
    const saved=state.completed?.[r.stateKey];
    const pending=state.pending?.[r.stateKey];
    if(saved&&docs.some(d=>String(d.number)===String(saved.documentNumber))){r.status='ALLEREDE UPLOAD OK';r.documentNumber=saved.documentNumber;continue;}
    if(docs.length){
      // Presence at a voucher is not proof of file content: unknown existing docs are not merged.
      if(pending&&docs.length===1&&(pending.documentNumber==null||String(docs[0].number)===String(pending.documentNumber))){r.status='BEKRAEFTET EFTER GENSTART';r.documentNumber=docs[0].number;}
      else {r.status='EKSISTERENDE BILAG - KONTROL';r.documentNumber=docs[0].number;r.error='Der findes et dokument paa maalbilaget. Upload springes over for at undgaa dubletter; filindhold er ikke verificeret.';}
      continue;
    }
    if(pending){r.status='UKLAR TIDLIGERE UPLOAD';r.error='En tidligere filoverfoersel blev startet uden sikker efterkontrol. Kontroller i e-conomic foer et nyt forsoeg.';continue;}
    if(groups.get(targetKey(r)).length>1&&!primaryOf.has(targetKey(r))){r.status='FLERE FILER PAA BILAG';r.error='Flere fysiske dokumenter paa samme aar/bilagsnummer kraever kontrolleret sammenfoejning. Ingen automatisk merge.';continue;}
    const old=legacy.completed?.[`${r.accountingYear}|${r.voucherNumber}|${r.physicalRef}`];
    r.status='KLAR';
    if(saved||old)r.error='Gammelt checkpoint findes, men der er intet dokument paa det aktuelle maal. Bilaget skal vedhaeftes igen.';
  }
  return rows;
}
export function counts(rows){const c={};for(const r of rows)c[r.status]=(c[r.status]||0)+1;return c;}
export function isLicenseReadOnly(e){return Number(e?.status)===403&&/LicenseIsReadOnly/i.test(JSON.stringify(e?.apiBody||{})+' '+String(e?.message||''));}
