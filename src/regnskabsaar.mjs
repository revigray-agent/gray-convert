// GRAY Convert – forskudte regnskabsår (v0.9.8).
// EconAgents dashboard sammenligner kalenderårene på linjerne med e-conomics "year" som tal. Et forskudt regnskabsår
// hedder "2023/2024" (Number = NaN), så dashboardet melder alle år som manglende. EconAgents kode ændres ikke:
// Convert giver i stedet dashboardet de kalenderår, hvor ALLE linjer ligger i et af e-conomics regnskabsår (fromDate–toDate).
// Et kalenderår med blot én dato uden regnskabsår gives ikke med og bliver stadig meldt som manglende.
const dag = v => String(v ?? '').slice(0, 10);

export function udaekkedeDatoer(rows, ecoYears) {
  const perioder = (ecoYears || []).map(y => ({ fra: dag(y.fromDate), til: dag(y.toDate) })).filter(p => p.fra && p.til);
  const ud = new Set();
  for (const r of rows || []) { const d = dag(r.isoDate); if (d && !perioder.some(p => d >= p.fra && d <= p.til)) ud.add(d); }
  return [...ud].sort();
}

export function daekkedeKalenderaar(rows, ecoYears) {
  const ud = new Set(udaekkedeDatoer(rows, ecoYears).map(d => d.slice(0, 4)));
  const aar = new Set((rows || []).map(r => dag(r.isoDate).slice(0, 4)).filter(Boolean));
  return [...aar].filter(y => !ud.has(y)).sort().map(y => ({ year: Number(y), gcKalenderaarDaekket: true }));
}

export function aarTekst(rows, ecoYears) {
  const ud = udaekkedeDatoer(rows, ecoYears);
  if (!ud.length) return null;
  return `Regnskabsår mangler i e-conomic for ${ud.length} bogføringsdato${ud.length === 1 ? '' : 'er'} (${ud[0]}${ud.length > 1 ? ' – ' + ud[ud.length - 1] : ''}).`;
}
