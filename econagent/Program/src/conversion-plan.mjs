// M1 source-neutral planner. No I/O or API operations.
// Scope supplements are explicit, balanced DKK reclassifications; never deletes.
import crypto from 'node:crypto';
import {SCOPES,projectCurrency,dkkCents,masterdataScope} from './conversion-options.mjs';
const clean=v=>String(v??'').trim(),hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const sideOf=r=>['Manuel kundefaktura','Kundeindbetaling'].includes(r.type)?'Debitor':['Leverand\u00f8rfaktura','Leverand\u00f8rbetaling'].includes(r.type)?'Kreditor':'';
function groups(rows){const m=new Map();for(const r of rows){if(!r.sourceGroupId)throw Error('STOP: Stabil kildegruppe mangler.');if(!m.has(r.sourceGroupId))m.set(r.sourceGroupId,[]);m.get(r.sourceGroupId).push(r);}return m;}
function signature(r){return JSON.stringify([r.type,r.isoDate,clean(r.voucher),clean(r.account),dkkCents(r.amount),clean(r.invoice),clean(r.text),clean(r.party),clean(r.sourceAccount),clean(r.physicalRef),clean(r.vatCode),clean(r.vatRole)]);}
function sameRows(a,b){return JSON.stringify(a.map(signature).sort())===JSON.stringify(b.map(signature).sort());}
function storedRows(h,id){return h.groups[id].rowFingerprints.map(fp=>{const r=h.entries[fp]?.row;if(!r)throw Error('HISTORIK STOP: Registreret post mangler.');return {...r,sourceGroupId:id};});}
function multiset(rows){const m=new Map();for(const r of rows){const k=signature(r);m.set(k,(m.get(k)||0)+1);}return m;}
function ledger(rows,mappedAccount){const m=new Map();for(const r of rows){const a=sideOf(r)?mappedAccount(r.sourceAccount):clean(r.account);m.set(a,(m.get(a)||0)+dkkCents(r.amount));}return [...m].filter(([,n])=>n!==0).sort(([a],[b])=>a.localeCompare(b));}
function sid(base,side){return JSON.stringify(['EconAgent-Convert',1,base,side]);}
function supplementSnapshot(base,side,id,deps,original){
 const rowHashes=deps.map(k=>hash([original[k].fingerprint,side,'reskontro-supplement',1])).sort();
 return {...base,id,rowHashes,sourceRows:rowHashes.length,fingerprint:hash(rowHashes),dates:[...new Set(deps.flatMap(k=>original[k].dates))].sort(),component:{version:1,baseGroupId:base.id,baseGroupIds:deps,side,kind:'reskontro-supplement'}};
}
function dependencySnapshot(base,deps,original){
 if(!deps.length)return base;
 const ids=[...new Set([base.id,...deps])].sort(),rowHashes=ids.flatMap(k=>original[k].rowHashes).sort();
 return {...base,rowHashes,sourceRows:rowHashes.length,fingerprint:hash(rowHashes),dates:[...new Set(ids.flatMap(k=>original[k].dates))].sort(),m1Dependencies:ids};
}
function summaryFor(rows,s){
 const out={...s,convertedRows:rows.length};
 for(const [key,type] of [['financeRows','Finansbilag'],['manualCustomerInvoices','Manuel kundefaktura'],['customerPayments','Kundeindbetaling'],['supplierInvoices','Leverand\u00f8rfaktura'],['supplierPayments','Leverand\u00f8rbetaling']])out[key]=rows.filter(r=>r.type===type).length;
 out.debit=rows.reduce((n,r)=>n+Math.max(dkkCents(r.amount),0),0)/100;out.credit=rows.reduce((n,r)=>n+Math.max(-dkkCents(r.amount),0),0)/100;
 out.financeAccounts=[...new Set(rows.filter(r=>!sideOf(r)).map(r=>clean(r.account)))].sort();
 out.years=[...new Set(rows.map(r=>Number(r.isoDate.slice(0,4))))].sort();out.matchedReskontroRows=rows.filter(r=>sideOf(r)).length;
 return out;
}
export function assembleConversion({conversion,financeRows,fullNetRows,options,history,mappedAccount,partyNumber,transformVat,vatMode='net'}){
 options={...options,currencyMode:'dkk'};
 const wanted=SCOPES[options.scope];if(!wanted)throw Error('STOP: Ukendt omfang.');
 const rawGroups=groups(financeRows),rawByRow=new Map(financeRows.map(r=>[r.sourceRow,r]));
 const originalSnapshots=structuredClone(conversion.sourceSnapshots.groups),snapshots=structuredClone(conversion.sourceSnapshots);
 const fullControls=fullNetRows.filter(sideOf),controlByRow=new Map(fullControls.map(r=>[r.sourceRow,r]));
 const matchByRow=new Map((conversion.matchAudit||[]).map(r=>[r.sourceRow,r]));
 const oldRows=new Map(Object.keys(history.groups||{}).map(id=>[id,storedRows(history,id)]));
 const out=[],alt=[],audit=[],blockers=[],priorKept=[];let altValid=true;
 const importedControls=new Set(),importedAdjustments=new Set(),newAdjustments=new Set();
 const oldCounts=new Map([...oldRows].filter(([id])=>rawGroups.has(id)).map(([id,rs])=>[id,multiset(rs)]));
 // Classifications in already verified base groups must be preserved even when
 // this run selects finance only. Adjustment lines may have a different SERIES.
 for(const r of fullControls){
  const count=oldCounts.get(r.sourceGroupId),k=signature(r),n=count?.get(k)||0;
  if(n){count.set(k,n-1);importedControls.add(r.sourceRow);for(const a of matchByRow.get(r.sourceRow)?.adjustmentRows||[])importedAdjustments.add(a);}
  if(wanted.sides.includes(sideOf(r)))for(const a of matchByRow.get(r.sourceRow)?.adjustmentRows||[])newAdjustments.add(a);
 }
 function variant(id,prior=false){
  return (rawGroups.get(id)||[]).filter(r=>!(prior?importedAdjustments: newAdjustments).has(r.sourceRow)).map(r=>{
   const c=controlByRow.get(r.sourceRow),use=c&&(prior?importedControls.has(r.sourceRow):wanted.sides.includes(sideOf(c)));
   return use?{...c}:{...r};
  });
 }
 function transform(rows,mode){return projectCurrency(transformVat(projectCurrency(rows,'dkk'),mode),'dkk');}
 function validatePrior(id){
  const previous=oldRows.get(id),base=snapshots.groups[id],old=history.groups[id];
  if(!base||base.fingerprint!==old.fingerprint)throw Error('HISTORIK STOP: Kildegruppen '+id+' er aendret.');
  for(const r of previous){const side=sideOf(r),target=side?partyNumber(side,r.party):mappedAccount(r.sourceAccount);if(clean(target)!==clean(r.account))throw Error('HISTORIK STOP: Kontomapping er aendret i '+id+'.');}
  const mode=previous.some(r=>r.vatCode||r.vatRole)?'gross':'net';
  if(!sameRows(previous,transform(variant(id,true),mode)))throw Error('HISTORIK STOP: Konvertering eller DKK-beloeb afviger i '+id+'.');
 }
 // Rebuild old dependency snapshots from current ORIGINAL data, never from stored
 // hashes alone. An altered companion adjustment therefore cannot disappear.
 for(const [id,g] of Object.entries(history.groups||{})){
  if(g.m1Dependencies&&originalSnapshots[id]&&g.m1Dependencies.every(k=>originalSnapshots[k]))snapshots.groups[id]=dependencySnapshot(originalSnapshots[id],g.m1Dependencies,originalSnapshots);
  if(g.component?.kind==='reskontro-supplement'){
   const deps=g.component.baseGroupIds||[g.component.baseGroupId],base=originalSnapshots[g.component.baseGroupId];
   if(base&&deps.every(k=>originalSnapshots[k]))snapshots.groups[id]=supplementSnapshot(base,g.component.side,id,deps,originalSnapshots);
  }
 }
 for(const [id,raw] of rawGroups){
  const needed=fullControls.filter(r=>r.sourceGroupId===id&&wanted.sides.includes(sideOf(r)));
  if(!history.groups[id]){
   if(!wanted.finance){if(needed.length)blockers.push('Bilag '+raw[0].voucher+': finansgrundlaget er ikke registreret. Vaelg finans sammen med reskontro.');continue;}
   // An old full import may already contain these adjustments consolidated in
   // another source group. Selecting finance must not import them a second time.
   const planned=variant(id).filter(r=>!importedAdjustments.has(r.sourceRow));
   if(!planned.length)continue;
   const deps=needed.flatMap(r=>(matchByRow.get(r.sourceRow)?.adjustmentRows||[]).map(n=>rawByRow.get(n)?.sourceGroupId)).filter(k=>k&&k!==id);
   snapshots.groups[id]=dependencySnapshot(originalSnapshots[id],deps,originalSnapshots);
   out.push(...transform(planned,vatMode));
   try{alt.push(...transform(planned,vatMode==='gross'?'net':'gross'));}catch{altValid=false;}
   continue;
  }
  validatePrior(id);
  const previous=oldRows.get(id);out.push(...previous);alt.push(...previous);priorKept.push(id);
  for(const side of wanted.sides){
   const partyRows=needed.filter(r=>sideOf(r)===side&&!importedControls.has(r.sourceRow));if(!partyRows.length)continue;
   // Reskontro amounts are source-booked DKK regardless of the finance VAT mode.
   // Gross VAT may rewrite/remove financial rows: only exact surviving source controls may be reversed.
   const indices=new Set();for(const r of partyRows){indices.add(r.sourceRow);for(const a of matchByRow.get(r.sourceRow)?.adjustmentRows||[])indices.add(a);}
   const controls=[...indices].map(n=>{const r=rawByRow.get(n);if(!r)throw Error('SUPPLERING STOP: Samlekontopost mangler.');return r;});
   const deps=[...new Set(controls.map(r=>r.sourceGroupId))].sort();
   if(deps.some(k=>!history.groups[k])){blockers.push('Bilag '+raw[0].voucher+': ikke alle tilhoerende finans-/justeringsgrupper er registreret.');continue;}
   for(const k of deps)validatePrior(k);
   const candidates=deps.flatMap(k=>oldRows.get(k)).filter(r=>r.type==='Finansbilag');
   const used=new Set();
   for(const r of controls){
    const matching=candidates.map((old,i)=>({old,i})).filter(({old,i})=>!used.has(i)&&old.sourceRow===r.sourceRow&&old.sourceGroupId===r.sourceGroupId&&clean(old.account)===clean(mappedAccount(r.sourceAccount))&&dkkCents(old.amount)===dkkCents(r.amount)&&!old.vatCode&&!old.vatRole);
    if(matching.length!==1)throw Error('SUPPLERING STOP: Samlekontoposten er ikke entydigt verificeret som uforandret finans i den tidligere NETTO/BRUTTO-import.');
    used.add(matching[0].i);
   }
   const id2=sid(id,side),snapshot=supplementSnapshot(originalSnapshots[id],side,id2,deps,originalSnapshots);
   const reverse=controls.map(r=>({...r,amount:-r.amount,amountForeign:-r.amount,currency:'DKK',originalCurrency:'DKK',originalAmount:-r.amount,baseSourceGroupId:r.sourceGroupId,sourceGroupId:id2,conversionAction:'MODPOST TIL TIDLIGERE FINANS'}));
   const additions=projectCurrency(partyRows,options.currencyMode).map(r=>({...r,baseSourceGroupId:r.sourceGroupId,sourceGroupId:id2,conversionAction:'SUPPLERING '+side}));
   let delta=[...reverse,...additions].map(({_vat,...r})=>r);
   if(delta.reduce((n,r)=>n+dkkCents(r.amount),0)!==0||ledger(delta,mappedAccount).length)throw Error('SUPPLERING STOP: Ikke DKK-neutral pr. samlekonto.');
   snapshots.groups[id2]=snapshot;
   if(history.groups[id2]){const prior=oldRows.get(id2);if(history.groups[id2].fingerprint!==snapshot.fingerprint||!sameRows(prior,delta))throw Error('HISTORIK STOP: Registreret supplering er aendret.');delta=prior;}
   out.push(...delta);alt.push(...delta);audit.push({baseGroupId:id,groupId:id2,side,voucher:raw[0].voucher,date:raw[0].isoDate,financeReversals:reverse.length,partyRows:additions.length,dkkDifference:0,alreadyImported:!!history.groups[id2]});
  }
 }
 const summary=summaryFor(out,conversion.summary);
 Object.assign(summary,{importScope:options.scope,conversionScope:masterdataScope(options),currencyMode:options.currencyMode,optionVersion:'M2-DKK',optionBlockers:[...new Set(blockers)],supplements:audit,previouslyVerifiedGroups:priorKept.length});
 if(Math.abs(summary.debit-summary.credit)>0.001)throw Error('STOP: Planen balancerer ikke i DKK.');
 const customerRows=wanted.sides.includes('Debitor')?(conversion.customerRows||[]):[],supplierRows=wanted.sides.includes('Kreditor')?(conversion.supplierRows||[]):[];
 summary.debtorCount=customerRows.length;summary.creditorCount=supplierRows.length;
 return {...conversion,rows:out,alternateRows:altValid?alt:null,alternateMode:vatMode==='gross'?'net':'gross',sourceSnapshots:snapshots,summary,customerRows,supplierRows,
 customerContacts:wanted.sides.includes('Debitor')?(conversion.customerContacts||[]):[],supplierContacts:wanted.sides.includes('Kreditor')?(conversion.supplierContacts||[]):[]};
}
