// M1 pre-write gate. This module reads local history only; callers supply the
// freshly read e-conomic journal. No booking, deleting or speculative retries.
import {assertNewDkkRows} from './conversion-options.mjs';
import {loadImportHistory} from './import-history.mjs';
import {actualSignature,expectedSignature,verifyJournalEntries} from './journal-verification.mjs';
const action=r=>String(r.conversionAction||'');
export function checkJournalBeforeImport({root,agreement,rows,before,history}){
 assertNewDkkRows(rows);
 assertDkkEntries(before);
 const supplement=rows.some(r=>action(r).startsWith('SUPPLERING '));
 if(!supplement){if(before.length)throw Error('STOP: Kassekladden er ikke tom. Ingen automatisk sammenblanding med en ny finansimport.');return [];}
 if(!before.length)throw Error('SUPPLERING STOP: Det tidligere finansgrundlag skal fortsat ligge i den samme kladde. Bogfoert eller fjernet grundlag haandteres ikke automatisk.');
 const h=history||loadImportHistory(root,agreement);
 if(h.pending||h.legacyReviewRequired)throw Error('SUPPLERING STOP: Historikken indeholder et uafklaret forloeb.');
 const all=[];
 for(const [id,g] of Object.entries(h.groups||{}))for(const fp of g.rowFingerprints){const r=h.entries[fp]?.row;if(!r)throw Error('SUPPLERING STOP: Ufuldstaendig historik.');all.push({...r,sourceGroupId:id});}
 const queues=new Map();for(const r of all){const k=expectedSignature(r,false);if(!queues.has(k))queues.set(k,[]);queues.get(k).push(r);}
 const beforeExpected=[];
 for(const e of before){const k=actualSignature(e,false),q=queues.get(k);if(!q?.length)throw Error('SUPPLERING STOP: Kladden indeholder en post, som ikke svarer til verificeret ImportHistorik.');beforeExpected.push(q.pop());}
 if(!verifyJournalEntries(beforeExpected,before).ok)throw Error('SUPPLERING STOP: Det eksisterende finansgrundlag stemmer ikke i DKK.');
 const baseIds=new Set(rows.filter(r=>action(r)).map(r=>r.baseSourceGroupId));
 if(baseIds.has(undefined)||baseIds.has(''))throw Error('SUPPLERING STOP: Stabil reference til finansgrundlaget mangler.');
 const expectedCounts=new Map();
 for(const id of baseIds){const g=h.groups[id];if(!g)throw Error('SUPPLERING STOP: Finansgrundlaget er ikke registreret.');for(const fp of g.rowFingerprints){const k=expectedSignature(h.entries[fp].row,false);expectedCounts.set(k,(expectedCounts.get(k)||0)+1);}}
 const actualCounts=new Map();for(const e of before){const k=actualSignature(e,false);actualCounts.set(k,(actualCounts.get(k)||0)+1);}
 for(const [k,n] of expectedCounts)if((actualCounts.get(k)||0)<n)throw Error('SUPPLERING STOP: Ikke hele det tidligere finansgrundlag er til stede i kladden. Ingen ompostering.');
 return beforeExpected;
}
export function assertDkkEntries(entries){
 const valid=v=>v!==null&&v!==undefined&&typeof v!=='boolean'&&String(v).trim()!==''&&Number.isFinite(Number(v));
 for(const e of entries){
  const currency=String(e.currency?.code||e.currency||'').trim().toUpperCase();
  if(e.amountDefaultCurrency!==undefined&&e.amountDefaultCurrency!==null){if(!valid(e.amountDefaultCurrency))throw Error('DKK STOP: Ugyldigt amountDefaultCurrency.');continue;}
  if(e.amountBaseCurrency!==undefined&&e.amountBaseCurrency!==null){if(!valid(e.amountBaseCurrency))throw Error('DKK STOP: Ugyldigt amountBaseCurrency.');continue;}
  if(currency==='DKK'&&valid(e.amount))continue;
  throw Error('DKK STOP: Regnskabsbeloeb mangler. Valutabeloeb bruges ikke som DKK.');
 }
}
