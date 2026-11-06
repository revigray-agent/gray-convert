// ECONAGENT F10 - sumfra, gule strukturforslag og genkoersel
// F7: chart selection from actual posted movements, never ending balances.
const clean=v=>String(v??'').trim();
const sort=(a,b)=>a.localeCompare(b,'da',{numeric:true});
function rangeOf(row){
  const raw=clean(row.Sum||row.CalculationExpression);
  // Complex formulas are deliberately excluded from automatic range detection.
  const m=/^(\d{1,12})\s*(?:\.{1,2}|-|:)\s*(\d{1,12})$/.exec(raw);
  if(!m)return null;
  const low=Number(m[1]),high=Number(m[2]);
  return Number.isSafeInteger(low)&&Number.isSafeInteger(high)&&low<high?{from:m[1],to:m[2],low,high}:null;
}
export function selectRequiredChartAccounts({conversion,sourceAccounts=[],economicAccounts=[],savedAccountMappings={accounts:new Map()},sourcePostedAccounts=[]}){
  const mapped=no=>clean(savedAccountMappings.accounts?.get(clean(no))?.EconomicKonto)||clean(no);
  const existing=new Set(economicAccounts.map(r=>clean(r.accountNumber)));
  const master=new Map(sourceAccounts.filter(r=>clean(r.Account)).map(r=>[clean(r.Account),r]));
  // Tidligere importerede bilag er fjernet fra conversion.rows, men skal stadig
  // kunne udloese de samme relaterede strukturkonti ved gentagen KONTROL.
  const active=new Set([...((conversion.rows||[]).map(r=>clean(r.sourceAccount))),...sourcePostedAccounts.map(clean)].filter(no=>no&&master.has(no)&&!/^(?:sum|suminterval|overskrift)$/i.test(clean(master.get(no)?.AccountType))));
  const selected=new Set(active),groups=[];
  for(const r of master.values()){
    const range=rangeOf(r);if(!range)continue;
    if(![...active].some(no=>/^\d+$/.test(no)&&Number(no)>=range.low&&Number(no)<=range.high))continue;
    const summary=clean(r.Account);selected.add(summary);
    // A heading is the account at the interval start when it exists as a heading in the source chart.
    const headingRow=master.get(range.from);
    const heading=headingRow&&/overskrift/i.test(clean(headingRow.AccountType))?range.from:'';
    if(heading)selected.add(heading);
    groups.push({heading,summary,range:`${range.from}..${range.to}`});
  }
  const missingSource=[...selected].filter(no=>!master.has(no));
  const missing=[...selected].filter(no=>!existing.has(mapped(no))).sort(sort);
  const fallback=missingSource.map(no=>({Account:no,Name:'',AccountType:'',Vat:'',Sum:''}));
  return {active:[...active].sort(sort),selected:[...selected].sort(sort),missingNumbers:missing.map(mapped),sourceAccounts:[...sourceAccounts,...fallback],groups,missingSource};
}
