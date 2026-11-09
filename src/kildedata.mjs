// GRAY Convert – kildedata til motoren efter omfang (v0.9.3).
// Ved "Kun finans" bruger EconAgents motor ikke kunder, leverandører og reskontroposter (conversion-engine: finans-grenen),
// men den udfylder stadig MappingKilde med alle parter. En dublet blandt leverandørerne stopper derfor også "Kun finans".
// Convert giver i stedet motoren stamdata uden parter via motorens eget hook (sourceMasterdata). EconAgents kode er uændret.
// Har aftalen tidligere fået importeret reskontro, går motoren den fulde vej, og så gives intet (motoren læser selv alt).
import { SCOPES } from '../econagent/Program/src/conversion-options.mjs';
import { loadUnicontaMasterdata } from '../econagent/Program/src/uniconta-masterdata.mjs';
import { loadImportHistory } from '../econagent/Program/src/import-history.mjs';
import { agreementNumber } from '../econagent/Program/src/paths.mjs';

export function brugerParter(root, scope) {
  if (!SCOPES[scope] || SCOPES[scope].sides.length) return true;
  const h = loadImportHistory(root, agreementNumber(root));
  return Object.values(h.entries || {}).some(e => e.row?.type && e.row.type !== 'Finansbilag'); // samme regel som motoren
}

export function udenParter(data) {
  return { ...data, debtors: [], creditors: [], contacts: [], debtorTransactions: [], creditorTransactions: [], gcConvertKunFinans: true };
}

// sourceMasterdata til motoren, eller undefined når motoren selv skal læse alt
export function stamdataTilMotor(args, scope = process.env.ECONAGENT_IMPORT_SCOPE) {
  return brugerParter(args.root, scope) ? undefined : udenParter(loadUnicontaMasterdata(args));
}
