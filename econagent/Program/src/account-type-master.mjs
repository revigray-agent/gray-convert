// M1 compatibility interface. All definitions live in EconAgent-Convert.xlsx.
import {loadConvertMaster,accountTypeFromConvert,targetTypeFromConvert,validateConvertTables} from './convert-master.mjs';
export function loadAccountTypeMaster(root){const m=loadConvertMaster(root);return {targets:m.accountTypes,mappings:m.accountMappings};}
export const accountTypeFromMaster=accountTypeFromConvert;
export const targetTypeFromMaster=targetTypeFromConvert;
// Preserved pure account-only test interface; no target values are supplied by code.
export function validateAccountTypeTables(economicTypes,sourceMappings){
 const targets=new Map(),mappings=new Map();
 const clean=v=>String(v??'').trim(),norm=v=>clean(v).normalize('NFC').toLocaleLowerCase('da-DK').replace(/\s+/g,' ');
 for(const r of economicTypes){const code=clean(r.EconomicKode),label=clean(r.EconomicKontotype);if(!code&&!label)continue;if(!/^[1-9]\d*$/.test(code)||!label||targets.has(code))throw Error('EconKontotyper: ugyldig eller dubleret kode '+code);targets.set(code,label);}
 if(!targets.size)throw Error('EconKontotyper er tom.');
 for(const r of sourceMappings){const a=clean(r.Kildesystem),b=clean(r.KildeKontotype),code=clean(r.EconomicKode);if(!a&&!b&&!code)continue;const key=norm(a)+'\0'+norm(b);if(!a||!b||!targets.has(code)||mappings.has(key))throw Error('KontotypeMapping: ugyldig eller dubleret mapping '+a+'/'+b);mappings.set(key,{code,label:targets.get(code),safe:true,origin:'EconAgent-Convert.xlsx'});}
 if(!mappings.size)throw Error('KontotypeMapping er tom.');return {targets,mappings};
}
