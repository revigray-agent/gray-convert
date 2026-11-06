// Source-independent conversion choices. These are operations, not customer rules.
export const SCOPES=Object.freeze({
 full:{label:'Finans + debitorer + kreditorer',finance:true,sides:['Debitor','Kreditor']},
 finance:{label:'Kun finans',finance:true,sides:[]},
 debtor:{label:'Kun debitorer (supplement til finans)',finance:false,sides:['Debitor']},
 creditor:{label:'Kun kreditorer (supplement til finans)',finance:false,sides:['Kreditor']},
 reskontro:{label:'Debitorer + kreditorer (supplement til finans)',finance:false,sides:['Debitor','Kreditor']},
 'finance-debtor':{label:'Finans + debitorer',finance:true,sides:['Debitor']},
 'finance-creditor':{label:'Finans + kreditorer',finance:true,sides:['Kreditor']}
});
// M2: only new import rows are projected to DKK. Existing history is not rewritten.
export const BOOKING_CURRENCY='DKK';
export function conversionOptions(env=process.env){
 const scope=String(env.ECONAGENT_IMPORT_SCOPE||'full').trim();
 if(!Object.hasOwn(SCOPES,scope))throw Error('STOP: Ukendt importomfang '+scope);
 // Old currency settings cannot silently reactivate foreign-currency posting.
 return {scope,currencyMode:'dkk'};
}
export function optionEnv(o){const v=conversionOptions({ECONAGENT_IMPORT_SCOPE:o.scope});return {ECONAGENT_IMPORT_SCOPE:v.scope,ECONAGENT_CURRENCY_MODE:'dkk',ECONAGENT_CONVERSION_SCOPE:masterdataScope(v)};}
export function optionLabels(o){return {scope:SCOPES[o.scope].label,currency:'Kun DKK - kildens bogfoerte DKK er facit'};}
export function masterdataScope(o){const s=SCOPES[o.scope].sides;return s.length===2?'full':s[0]==='Debitor'?'debtor':s[0]==='Kreditor'?'creditor':'finance';}
export async function askConversionOptions(rl,source='1'){
 const keys=Object.keys(SCOPES);
 console.log('\nImportomfang:');keys.forEach((k,i)=>console.log('  ['+(i+1)+'] '+SCOPES[k].label));
 let scope;
 while(!scope){const a=(await rl.question('Vaelg [1-7], standard = 1: ')).trim()||'1';if(/^[1-7]$/.test(a))scope=keys[Number(a)-1];else console.log('Vaelg 1-7.');}
 if(String(source)==='2'&&scope!=='finance')throw Error('C5-adapteren er endnu kun dokumenteret for ren finans i DKK. Vaelg Kun finans.');
 console.log('Bogfoeringsvaluta: DKK (fast).');
 return {scope,currencyMode:'dkk'};
}
export function showConversionOptions(o){const l=optionLabels(o);console.log('Omfang : '+l.scope);console.log('Valuta : '+l.currency);}
export function dkkCents(value,label='DKK'){
 if(value===null||value===undefined||typeof value==='boolean'||String(value).trim()==='')throw Error('STOP: Manglende '+label+'-beloeb.');
 const n=Number(value),c=Math.round(n*100);
 if(!Number.isFinite(n)||!Number.isSafeInteger(c)||Math.abs(n*100-c)>0.00001)throw Error('STOP: Ugyldigt '+label+'-beloeb.');
 return c;
}
export function projectCurrency(rows,_legacyMode='dkk'){
 return rows.map(r=>{
  dkkCents(r.amount);
  return {...r,originalCurrency:r.originalCurrency??r.currency??BOOKING_CURRENCY,
   originalAmount:r.originalAmount??r.amountForeign??r.amount,
   currency:BOOKING_CURRENCY,amountForeign:r.amount};
 });
}
export function projectMasterdataView(c){
 const party=r=>({...r,OriginalCurrency:r.OriginalCurrency??r.Currency??BOOKING_CURRENCY,Currency:BOOKING_CURRENCY});
 return {...c,customerRows:(c.customerRows||[]).map(party),supplierRows:(c.supplierRows||[]).map(party)};
}
export function assertNewDkkRows(rows){
 for(const r of rows){
  const value=dkkCents(r.amount),foreign=dkkCents(r.amountForeign);
  if(r.currency!==BOOKING_CURRENCY||value!==foreign)throw Error('DKK STOP: Ny importpost er ikke udelukkende i DKK. Bilag '+String(r.voucher||'?'));
 }
}
