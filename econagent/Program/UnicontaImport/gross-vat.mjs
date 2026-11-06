// EconAgent v2.1.0 - valgfri BRUTTO MED MOMSKODER.
// Netto-tilstanden (standard) bruger ikke dette modul og er uændret.
//
// Uniconta eksporterer momsen som par pr. bilag og momskode:
//   grundlinje: driftskonto, Moms=kode, Momsbeløb<>0, Grundbeløb=0
//   momslinje : momskonto,   Moms=kode, Momsbeløb=0,  Grundbeløb<>0
// I bruttotilstand bliver grundlinjen til én kladdelinje med momskode, og
// momslinjerne udelades, fordi e-conomic selv danner dem. Afviger Unicontas
// bogførte moms fra e-conomics beregning med højst toleransen, dannes en
// restlinje uden momskode på momskontoen, så saldi forbliver øre-identiske.
// Alt andet giver STOP. Der gættes ikke.

const clean=v=>String(v??'').trim();
const VAT_MODES=new Set(['net','gross']);
export const DEFAULT_VAT_TOLERANCE_ORE=5;

export function vatModeFromEnv(env=process.env){
  const v=clean(env.ECONAGENT_VAT_MODE).toLowerCase()||'net';
  if(!VAT_MODES.has(v))throw new Error(`STOP: ECONAGENT_VAT_MODE skal være 'net' eller 'gross', ikke '${v}'.`);
  return v;
}
export function vatModeLabel(mode){return mode==='gross'?'BRUTTO MED MOMSKODER':'NETTO UDEN MOMSKODER';}

function ore(n){const x=Math.round(Number(n)*100);if(!Number.isFinite(x))throw new Error('Ugyldigt beløb i momsberegning.');return x;}
function kr(o){return o/100;}
// Afrunding af en brøk til hele øre, halv op væk fra nul. Kun heltal.
function roundDiv(num,den){const s=Math.sign(num)||1,a=Math.abs(num);return s*Math.floor((2*a+den)/(2*den));}
function parseNumber(v){const s=clean(v);if(!s)return 0;const n=Number(s.replace(/\./g,'').replace(',','.'));return n;}
// e-conomic: normal kode beregner moms af bruttobeløbet; omvendt betalingspligt af beløbet.
export function economicVatOre(amountOre,ratePercent,reverse){
  const rate=Math.round(Number(ratePercent)*100); // i hundrededele procent
  if(!Number.isInteger(rate)||rate<=0)throw new Error('Ugyldig momssats.');
  return reverse?roundDiv(amountOre*rate,10000):roundDiv(amountOre*rate,10000+rate);
}

function vatMasterInfo(code,master){
  if(!master)return {error:`Momskode '${code}' findes ikke i Uniconta-backuppens GLVatClient.csv.`};
  const rate=parseNumber(master.Rate),rate2=parseNumber(master.Rate2),exempt=parseNumber(master.Exempt);
  const account=clean(master.Account),offset=clean(master.OffsetAccount);
  if(!(rate>0))return {error:`Momskode '${code}' har ingen gyldig sats i Uniconta.`};
  if(rate2||exempt)return {error:`Momskode '${code}' bruger sats 2 eller delvis fradrag (${exempt}%). Det understøttes ikke i bruttotilstand.`};
  if(!account)return {error:`Momskode '${code}' har ingen momskonto i Uniconta.`};
  return {rate,account,offset,reverse:Boolean(offset)};
}

// rows: konverterede rækker. Finansrækker i bruttotilstand bærer _vat={code,amount,base}.
// Returnerer nye rækker; input muteres ikke.
export function applyGrossVat(rows,{vatMaster,vatMappings,mappedAccount,toleranceOre=DEFAULT_VAT_TOLERANCE_ORE}){
  const errors=[],plan=new Map(),removed=new Set(),inserts=new Map(),changed=new Map();
  const groups=new Map();
  for(const r of rows){if(!r._vat?.code)continue;if(!groups.has(r.sourceGroupId))groups.set(r.sourceGroupId,new Map());const g=groups.get(r.sourceGroupId);if(!g.has(r._vat.code))g.set(r._vat.code,[]);g.get(r._vat.code).push(r);}
  let roundingRows=0;
  for(const [groupId,byCode] of groups){
    for(const [code,list] of byCode){
      const where=`bilag ${list[0].voucher} (${list[0].isoDate}), momskode ${code}`;
      const info=vatMasterInfo(code,vatMaster.get(code));if(info.error){errors.push(`${where}: ${info.error}`);continue;}
      const eco=clean(vatMappings.get(code)?.EconomicVærdi);
      if(!eco){errors.push(`${where}: MappingKilde fanen Moms mangler EconomicVærdi for '${code}'.`);continue;}
      const base=[],vatLines=[];let bad=false;
      for(const r of list){
        if(r.type!=='Finansbilag'){errors.push(`${where}: momskode på ${r.type}-linje (kildelinje ${r.sourceRow}) understøttes ikke.`);bad=true;continue;}
        if(clean(r.currency||'DKK')!=='DKK'){errors.push(`${where}: momslinje i valuta ${r.currency} understøttes ikke.`);bad=true;continue;}
        const va=ore(r._vat.amount),vb=ore(r._vat.base);
        if(va!==0&&vb===0)base.push(r);
        else if(va===0&&vb!==0)vatLines.push(r);
        else if(va===0&&vb===0&&ore(r.amount)===0)continue;
        else{errors.push(`${where}: kildelinje ${r.sourceRow} har et ukendt momsmønster (Momsbeløb ${r._vat.amount}, Grundbeløb ${r._vat.base}).`);bad=true;}
      }
      if(bad)continue;
      if(!base.length||!vatLines.length){errors.push(`${where}: ${base.length} grundlinjer og ${vatLines.length} momslinjer kan ikke parres.`);continue;}
      const allowed=new Set([info.account,info.offset].filter(Boolean));
      const foreign=vatLines.filter(r=>!allowed.has(clean(r.sourceAccount)));
      if(foreign.length){errors.push(`${where}: momslinje på konto ${foreign.map(r=>r.sourceAccount).join(',')} svarer ikke til Unicontas momskonti ${[...allowed].join('/')}.`);continue;}
      let ev=0;const newAmounts=new Map();
      for(const r of base){
        const net=ore(r.amount),vat=ore(r._vat.amount);
        const lineAmount=info.reverse?net:net+vat;
        newAmounts.set(r,lineAmount);ev+=economicVatOre(lineAmount,info.rate,info.reverse);
      }
      const sumOn=acc=>vatLines.filter(r=>clean(r.sourceAccount)===acc).reduce((a,r)=>a+ore(r.amount),0);
      const residuals=[[info.account,sumOn(info.account)-ev]];
      if(info.reverse)residuals.push([info.offset,sumOn(info.offset)+ev]);
      const tooBig=residuals.filter(([,res])=>Math.abs(res)>toleranceOre);
      if(tooBig.length){errors.push(`${where}: Unicontas moms afviger fra e-conomics beregning med ${tooBig.map(([a,res])=>`${kr(res).toFixed(2)} på ${a}`).join(', ')} (tolerance ${kr(toleranceOre).toFixed(2)}).`);continue;}
      for(const [r,amt] of newAmounts)changed.set(r,{amount:kr(amt),amountForeign:kr(amt),vatCode:eco,sourceVatCode:code});
      const anchor=vatLines[0];for(const r of vatLines)removed.add(r);
      const extra=[];
      for(const [acc,res] of residuals){
        if(res===0)continue;
        const tpl=vatLines.find(r=>clean(r.sourceAccount)===acc)||anchor;
        const {_vat,...plain}=tpl;
        extra.push({...plain,account:mappedAccount(acc),sourceAccount:acc,amount:kr(res),amountForeign:kr(res),currency:'DKK',vatRole:'afrunding',sourceVatCode:code});
        roundingRows++;
      }
      if(extra.length)inserts.set(anchor,extra);
      const p=plan.get(code)||{sourceCode:code,economicCode:eco,rate:info.rate,reverse:info.reverse,sourceAccount:info.account,sourceOffsetAccount:info.offset||'',targetAccount:mappedAccount(info.account),targetOffsetAccount:info.offset?mappedAccount(info.offset):'',baseLines:0,removedVatLines:0,roundingRows:0,roundingTotal:0};
      p.baseLines+=base.length;p.removedVatLines+=vatLines.length;p.roundingRows+=extra.length;p.roundingTotal=Math.round((p.roundingTotal*100+extra.reduce((a,x)=>a+ore(x.amount),0)))/100;
      plan.set(code,p);
      void groupId;
    }
  }
  const out=[];
  for(const r of rows){
    if(removed.has(r)){if(inserts.has(r))out.push(...inserts.get(r));continue;}
    const {_vat,...plain}=r;
    out.push(changed.has(r)?{...plain,...changed.get(r)}:plain);
  }
  // Invariant: hver Uniconta-bilagsgruppe har samme sum før og efter omregning.
  const sums=list=>{const m=new Map();for(const r of list)m.set(r.sourceGroupId,(m.get(r.sourceGroupId)||0)+ore(r.amount));return m;};
  const before=sums(rows),after=sums(out);
  if(!errors.length)for(const [id,s] of before)if((after.get(id)||0)!==s)errors.push(`Bilagsgruppe ${id}: summen ændres af momsomregningen (${kr(s).toFixed(2)} -> ${kr(after.get(id)||0).toFixed(2)}).`);
  return {rows:out,errors,vatPlan:[...plan.values()].sort((a,b)=>a.sourceCode.localeCompare(b.sourceCode)),roundingRows,removedVatLines:removed.size};
}

// Kontrol mod e-conomic (kun læsning). Returnerer blokeringer og advarsler.
export function validateGrossVatTargets({vatPlan=[],economicVatAccounts=[],ecoAccounts=[],rows=[]}){
  const blockers=[],warnings=[];
  const vatByCode=new Map(economicVatAccounts.map(v=>[clean(v.vatCode),v]));
  const acc=v=>clean(v?.accountNumber);
  for(const p of vatPlan){
    const v=vatByCode.get(p.economicCode);
    if(!v){blockers.push(`MOMS: e-conomic momskode ${p.economicCode} (Uniconta ${p.sourceCode}) findes ikke.`);continue;}
    if(v.barred===true)blockers.push(`MOMS: e-conomic momskode ${p.economicCode} er spærret.`);
    if(Number(v.ratePercentage)!==Number(p.rate))blockers.push(`MOMS: ${p.economicCode} har sats ${v.ratePercentage}% i e-conomic, Uniconta ${p.sourceCode} har ${p.rate}%.`);
    if(acc(v.account)!==clean(p.targetAccount))warnings.push(`MOMS: ${p.economicCode} posterer på konto ${acc(v.account)||'?'} i e-conomic, men Uniconta ${p.sourceCode} har momsen på ${p.sourceAccount} (mappet til ${p.targetAccount}).`);
    if(p.reverse&&acc(v.contraAccount)!==clean(p.targetOffsetAccount))warnings.push(`MOMS: ${p.economicCode} har modkonto ${acc(v.contraAccount)||'(ingen)'} i e-conomic, men Uniconta ${p.sourceCode} bruger ${p.sourceOffsetAccount} (mappet til ${p.targetOffsetAccount}).`);
    if(!p.reverse&&acc(v.contraAccount))warnings.push(`MOMS: ${p.economicCode} har modkonto ${acc(v.contraAccount)} i e-conomic, men Uniconta ${p.sourceCode} er en almindelig momskode.`);
  }
  // Konti med en anden standardmoms i e-conomic: advarsel, ikke stop (ikke live-verificeret).
  const ecoByNo=new Map(ecoAccounts.map(a=>[clean(a.accountNumber),a]));const seen=new Set();
  for(const r of rows){
    if(!r.vatCode)continue;const k=`${r.account}|${r.vatCode}`;if(seen.has(k))continue;seen.add(k);
    const std=clean(ecoByNo.get(clean(r.account))?.vatAccount?.vatCode);
    if(std&&std!==r.vatCode)warnings.push(`Konto ${r.account} har standardmoms ${std} i e-conomic, men linjer importeres med ${r.vatCode}.`);
  }
  return {blockers,warnings};
}
