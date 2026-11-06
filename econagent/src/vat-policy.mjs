// F9: Live e-conomic momskoder har forrang for eventuelle kundemappings.
const clean=v=>String(v??'').trim();
export function economicVatCodes(vatAccounts=[],accounts=[]){
  return new Set([
    ...vatAccounts.map(v=>clean(v?.vatCode||v?.vatAccount?.vatCode||v?.code)),
    ...accounts.map(a=>clean(a?.vatAccount?.vatCode))
  ].filter(Boolean));
}
export function isManualVatMapping(mappingRow){return /MANUEL|BRUGER/i.test(clean(mappingRow?.MappingKilde));}
export function resolveVat(sourceCode,validCodes,mappingRow=null){
  const source=clean(sourceCode);
  if(!source)return {code:'',safe:true,reason:'',mode:'none'};
  const available=validCodes instanceof Set?validCodes:new Set();
  if(available.has(source))return {code:source,safe:true,reason:'',mode:'same'};
  const target=clean(mappingRow?.EconomicVærdi); /* Godkendt MappingKilde er autoritativ uanset MappingKilde-tekst */
  if(target&&available.has(target))return {code:target,safe:true,reason:'',mode:'mapped'};
  if(!available.size)return {code:'',safe:false,reason:'Ingen verificerbare momskoder modtaget fra e-conomic.',mode:'missing'};
  if(target)return {code:'',safe:false,reason:`Mapping ${source} -> ${target} findes ikke i e-conomic. Ret den under Momskoder.`,mode:'missing'};
  return {code:'',safe:false,reason:`Momskode ${source} findes ikke i e-conomic. Opret koden eller vaelg mapping under Momskoder.`,mode:'missing'};
}
export function parseVatChoice(choice){
  return clean(choice).split(' - ')[0].trim();
}
export function validateVatChoices({rows=[],sourceCodes=new Set(),validCodes=new Set()}){
  const accepted=[],problems=[],seen=new Map();
  for(const row of rows){
    const source=clean(row.UnicontaKode),raw=clean(row.EconomicValg);
    if(!source||!raw||validCodes.has(source))continue;
    const target=parseVatChoice(raw);
    if(!sourceCodes.has(source)){problems.push(`${source}: ikke i backup`);continue;}
    if(!validCodes.has(target)){problems.push(`${source} -> ${target}: ikke i e-conomic`);continue;}
    if(seen.has(source) && seen.get(source)!==target){problems.push(`${source}: flere forskellige valg`);continue;}
    if(seen.has(source))continue;
    seen.set(source,target);
    accepted.push({source,target});
  }
  return {accepted,problems};
}
