// ECONAGENT-M1-MASTER-OMFANG-VALUTA
import {checkJournalBeforeImport,assertDkkEntries} from './supplement-guard.mjs';
import {loadConvertMaster} from './convert-master.mjs';
// Shared, source-independent EconAgent journal import stage. No booking.
import fs from 'node:fs';
import readline from 'node:readline/promises';
import {stdin as input,stdout as output} from 'node:process';
import {launchAgentBrowser} from '../core/browser-auth.mjs';
import {importCsvToExistingJournal} from '../core/economic-ui-import.mjs';
import {getCollection} from '../core/economic-readonly.mjs';
import {verifyJournalEntries} from './journal-verification.mjs';
import {box} from './console-ui.mjs';

export async function importPreparedJournal({root,agreement,journal,rows,csvPath,vatMode='net',masterDigest=null,
  settings,secrets,api,baseUrl,diagnosticsDir,log,onBegin,onVerified,
  browserLauncher=launchAgentBrowser,uiImporter=importCsvToExistingJournal,collectionReader=getCollection,
  confirmOverride=null,waitMs=3000}){
  if(String(settings.expectedAgreement)!==String(agreement)) throw new Error('STOP: Aftalenummer i indstillinger afviger.');
  if(settings.importProfileName!=='Agent')throw new Error('STOP: Kun importprofil Agent er tilladt.');
  if(!rows?.length)throw new Error('STOP: Importplanen er tom.');
  if(!csvPath||!fs.existsSync(csvPath))throw new Error('STOP: Importfil mangler.');
  if(fs.statSync(csvPath).size>5*1024*1024)throw new Error('STOP: Importfilen overstiger 5 MB.');
  if(typeof onBegin!=='function'||typeof onVerified!=='function')throw new Error('STOP: Fælles importhistorik-callbacks mangler.');
  const journalPath=`/journals/${encodeURIComponent(String(journal.journalNumber))}/entries`;
  // Always check the journal again immediately before confirmation, not just during dashboard.
  const before=await collectionReader({baseUrl,path:journalPath,...api});
  const beforeExpected=checkJournalBeforeImport({root,agreement,rows,before});
  if(beforeExpected.length)log('SUPPLERING: '+beforeExpected.length+' eksisterende kladdelinjer bevares og efterkontrolleres sammen med de nye linjer.');
  box('warn','BEKRÆFT IMPORT',[`Aftale ${agreement}, kladde '${journal.name}'.`,`${rows.length} kladdelinjer oprettes${vatMode==='gross'?' med momskoder (BRUTTO)':' (NETTO)'}.`,'Kladden bliver IKKE bogført.']);
  let answer;
  if(confirmOverride){answer=await confirmOverride(agreement,rows.length);}
  else {const rl=readline.createInterface({input,output});try{answer=(await rl.question(`\nSkriv aftalenummer ${agreement} for at oprette ${rows.length} kladdelinjer i '${journal.name}'. Kladden bliver IKKE bogført:\n> `)).trim();}finally{rl.close();}}
  if(String(answer).trim()!==String(agreement))throw new Error('STOP: Importen blev ikke bekræftet.');
  // Durable pending record MUST exist before any possible writes; never retry an ambiguous attempt.
  const currentMaster=masterDigest?loadConvertMaster(root):null;
  if(masterDigest&&currentMaster.digest!==masterDigest)throw new Error('MASTER STOP: Masteren er aendret siden konverteringen. Ingen import er startet.');
  const freshBefore=await collectionReader({baseUrl,path:journalPath,...api});
  checkJournalBeforeImport({root,agreement,rows,before:freshBefore});
  if(beforeExpected.length&&!verifyJournalEntries(beforeExpected,freshBefore).ok)throw new Error('SUPPLERING STOP: Kladden blev aendret under bekraeftelsen. Ingen import.');
  await onBegin({beforeExpected});
  const context=await browserLauncher(root),page=context.pages()[0]||await context.newPage();
  try{await uiImporter({page,secrets,settings,journal,csvPath,diagnosticsDir,log,vatMode});}
  catch(e){console.error(`\nSTOP I BROWSERFLOW: ${e.message}`);if(process.stdin.isTTY){const rl=readline.createInterface({input,output});try{await rl.question('Tryk ENTER efter du har undersøgt browseren ... ');}finally{rl.close();}}throw e;}
  finally{await context.close().catch(()=>{});}
  log('Verificerer alle kladdetyper via API ...');
  if(waitMs)await new Promise(r=>setTimeout(r,waitMs));
  const after=await collectionReader({baseUrl,path:journalPath,...api});
  assertDkkEntries(after);
  const checked=verifyJournalEntries([...beforeExpected,...rows],after);
  if(!checked.ok){fs.writeFileSync(`${diagnosticsDir}/verification.json`,JSON.stringify({...checked,expectedRows:beforeExpected.length+rows.length,actualRows:after.length,entryTypes:after.reduce((m,e)=>(m[e.entryType]=(m[e.entryType]||0)+1,m),{})},null,2),'utf8');throw new Error(`STOP EFTER IMPORT: kontrol fejlede. Forventet ${beforeExpected.length+rows.length}, fundet ${after.length}, mangler ${checked.missing}, ekstra ${checked.extra}. Kladden er IKKE bogført.`);}
  await onVerified(checked);
  return checked;
}
