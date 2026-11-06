import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const HERE=path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_MASTER=path.resolve(HERE,'../../EconStamdata/Importformat-Master.json');
const EXPECTED=["Type", "Dato", "Konto/Kunde/Leverandør", "Bilagsnr.", "Tekst", "Beløb (DKK)", "Valuta", "Beløb", "Momskode", "Modkonto", "Modkonto-momskode", "Fakturanr.", "Forfaldsdato"];
const DEST=Array.from({length:13},(_,i)=>i+1);
export function loadImportMaster(file=DEFAULT_MASTER){
  const m=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  if(m.schemaVersion!==2 || m.profileName!=='Agent'||m.separator!==';'||m.headerRow!==1||
    JSON.stringify(m.columns)!==JSON.stringify(EXPECTED)||
    JSON.stringify(Array.from({length:13},(_,i)=>m.destinationToSource?.[String(i+1)]))!==JSON.stringify(DEST))
    throw new Error('SIKKERHEDSSTOP: Agent-importmaster er ukendt eller uforenelig. Ret masteren kontrolleret foer import.');
  return m;
}
// Quote-aware CSV reader: strips a BOM, respects quoted semicolons/newlines and doubled quotes.
export function parseImportCsv(text){
  text=String(text).replace(/^\uFEFF/,'');
  const rows=[];let row=[],field='',quoted=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==='"') {if(quoted&&text[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}
    else if(ch===';'&&!quoted){row.push(field);field='';}
    else if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(field);field='';rows.push(row);row=[];}
    else field+=ch;
  }
  if(quoted)throw new Error('SIKKERHEDSSTOP: CSV har uafsluttet citationstegn.');
  if(field!==''||row.length){row.push(field);rows.push(row);}
  return rows;
}
export function validateImportCsv(file,{vatMode='net',masterPath}={}){
  if(!['net','gross'].includes(vatMode))throw new Error('SIKKERHEDSSTOP: Ukendt momstilstand.');
  const m=loadImportMaster(masterPath);
  const rows=parseImportCsv(fs.readFileSync(file,'utf8'));
  if(!rows.length || JSON.stringify(rows[0])!==JSON.stringify(m.columns))throw new Error('SIKKERHEDSSTOP: Importfilens kolonner stemmer ikke praecist med Agent-masteren (13 kolonner).');
  if(rows.length<2)throw new Error('SIKKERHEDSSTOP: Importfilen har ingen posteringer.');
  for(let i=1;i<rows.length;i++){
    const row=rows[i];
    if(row.length!==m.columns.length)throw new Error(`SIKKERHEDSSTOP: Importfil linje ${i+1} har ${row.length} i stedet for 13 felter.`);
    if(!row[0]||!row[1]||!row[2]||!row[3]||!row[5]||!row[6])throw new Error(`SIKKERHEDSSTOP: Obligatoriske felter mangler paa linje ${i+1}.`);
    if(vatMode==='net' && row[8].trim())throw new Error(`SIKKERHEDSSTOP: NETTO maa ikke indeholde momskode paa linje ${i+1}.`);
  }
  return {lines:rows.length-1,columns:m.columns.length,vatMode};
}
