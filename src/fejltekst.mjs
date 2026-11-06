// GRAY Convert – kort fejltekst fra motoren (v0.4.3).
// EconAgents motor samler fejl som én lang tekst med ét bilag pr. punkt ("- bilag 250004 (2025-06-19), momskode EUv: …").
// Her samles punkterne pr. ens årsag med antal og eksempler. Den fulde tekst bevares i log og resultat.
export function samlFejl(tekst, eksempler = 5) {
  const s = String(tekst ?? '');
  const dele = s.split(/\s+-\s+(?=bilag\s)/);
  if (dele.length < 3) return s;
  const hoved = dele.shift().replace(/[\s:-]+$/, '');
  const grupper = new Map(), andre = [];
  for (const d of dele) {
    const m = /^bilag\s+(\S+)\s+\(([^)]*)\),\s*(.+?)\s*$/s.exec(d);
    if (!m) { andre.push(d.trim()); continue; }
    const g = grupper.get(m[3]) || { aarsag: m[3], bilag: [] };
    g.bilag.push(m[1]); grupper.set(m[3], g);
  }
  if (!grupper.size) return s;
  const linjer = [...grupper.values()].sort((a, b) => b.bilag.length - a.bilag.length).map(g =>
    `• ${g.aarsag} – ${g.bilag.length} bilag (fx ${g.bilag.slice(0, eksempler).join(', ')}${g.bilag.length > eksempler ? ' …' : ''})`);
  return [`${hoved}:`, ...linjer, ...andre.map(a => `• ${a}`), 'Den fulde liste står i loggen.'].join('\n');
}
