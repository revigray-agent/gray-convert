import fs from 'node:fs';
import path from 'node:path';
import { readZip, findZipEntry } from './zip-read.mjs';
import { readUnicontaCsv } from '../UnicontaImport/uniconta-parser.mjs';
import { sourceCompany } from './source-snapshots.mjs';
import { fileDigest } from './durable-store.mjs';
const clean=v=>String(v??'').trim();
export function loadUnicontaMasterdata({root,backupZip,workDir,csvPath}) {
  const entries=readZip(backupZip), missing=[];
  const read=(name,optional=false)=>{
    const e=findZipEntry(entries,name,optional);
    if(!e){missing.push(name);return [];}
    const dest=path.join(workDir,'masterdata-backup',name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,e.read());
    return readUnicontaCsv(dest,{allowEmpty:true}).rows;
  };
  const company=sourceCompany(read('CompanyClient.csv'));
  const data={company,accounts:read('GLAccountClient.csv',true),paymentTerms:read('PaymentTermClient.csv',true),debtors:read('DebtorClient.csv',true),creditors:read('CreditorClient.csv',true),debtorGroups:read('DebtorGroupClient.csv',true),creditorGroups:read('CreditorGroupClient.csv',true),debtorTransactions:read('DebtorTransClient.csv',true),creditorTransactions:read('CreditorTransClient.csv',true),vats:read('GLVatClient.csv',true),contacts:read('ContactClient.csv',true),missingOptionalTables:missing};
  data.backupDigest=fileDigest(backupZip);
  if(csvPath)data.financeRows=readUnicontaCsv(csvPath).rows;
  return data;
}
export function buildAccountSourceMap(rows){return new Map(rows.map(r=>[clean(r.Account),r]));}
