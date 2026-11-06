// GRAY Convert – fortolkning af indtastede datoer (v0.4.2). Dansk rækkefølge: dag, måned, år.
// Godtager fx 010125, 01012025, 1/1-25, 1-1-25, 1.1.25, 1/1/2025 og 2025-01-01. Tocifret år = 20xx.
// Uden årstal eller med en dato, der ikke findes, returneres null (der gættes ikke).
// Funktionen bruges både på serveren og i browseren (kildeteksten indsættes i siden), så den må ikke bruge imports.
export function fortolkDato(tekst) {
  const s = String(tekst ?? '').trim();
  if (!s) return '';
  const lav = (d, m, y) => {
    d = Number(d); m = Number(m); y = Number(y);
    if (y < 100) y += 2000;
    if (y < 1900 || y > 2099) return null;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return dt.toISOString().slice(0, 10);
  };
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return lav(m[3], m[2], m[1]);
  m = /^(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{2}|\d{4})$/.exec(s);
  if (m) return lav(m[1], m[2], m[3]);
  if (/^\d{6}$/.test(s)) return lav(s.slice(0, 2), s.slice(2, 4), s.slice(4));
  if (/^\d{8}$/.test(s)) return lav(s.slice(0, 2), s.slice(2, 4), s.slice(4)) || lav(s.slice(6), s.slice(4, 6), s.slice(0, 4));
  return null;
}
