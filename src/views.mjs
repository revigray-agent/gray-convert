// GRAY Convert – sider. Layout og farver som GRAY Rapport (src/views.js).
import { NAVN, VERSION } from './stier.mjs';
import { IMPORT } from './kontrol.mjs';
import { OMFANG } from './proeve.mjs';
import { fortolkDato } from './dato.mjs';
const KLADDE = IMPORT.kladdenavn;

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
:root{--bg:#f6f7f9;--panel:#fff;--ink:#1d2330;--quiet:#5d6675;--line:#d9dde4;--accent:#1f4e8c;--ok:#2e7d32;--err:#c62828;--warn:#b26a00}
@media (prefers-color-scheme:dark){:root{--bg:#15181e;--panel:#1e232b;--ink:#e6e9ee;--quiet:#9aa3b1;--line:#343b46;--accent:#7fb0ff;--ok:#7bd88f;--err:#ff8a80;--warn:#ffcc80}}
*{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,Segoe UI,Arial,sans-serif;background:var(--bg);color:var(--ink)}
header{background:var(--accent);color:#fff;padding:10px 20px;display:flex;gap:14px;align-items:center;flex-wrap:wrap}
header a{color:#fff;text-decoration:none;opacity:.85}header a:hover{opacity:1;text-decoration:underline}
header b{font-size:16px;margin-right:12px}.ver{font-weight:400;font-size:12px;opacity:.75}main{max-width:1100px;margin:0 auto;padding:20px 16px}
h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:0 0 10px}.sub{color:var(--quiet);margin:0 0 18px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:16px}
table{border-collapse:collapse;width:100%}td,th{padding:4px 8px;text-align:left;vertical-align:top}
th{color:var(--quiet);font-weight:600;border-bottom:1px solid var(--line)}
.ok{color:var(--ok);font-weight:600}.err{color:var(--err);font-weight:600}.warn{color:var(--warn)}
input[type=text],select{padding:5px 7px;border:1px solid var(--line);border-radius:6px;background:var(--panel);color:var(--ink);font:inherit;width:100%}
button,.btn{background:var(--accent);color:#fff;border:0;border-radius:6px;padding:7px 14px;font:inherit;cursor:pointer;text-decoration:none;display:inline-block}
button.sec,.btn.sec{background:transparent;color:var(--accent);border:1px solid var(--accent)}button:disabled{opacity:.5;cursor:default}
.small{font-size:12px;color:var(--quiet)}.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.msg{padding:10px 12px;border-radius:6px;border:1px solid var(--line);margin:12px 0;background:var(--panel)}
.msg.ok{border-color:#b7dfb9;background:#e8f5e9;color:#1b5e20;font-weight:400}.msg.err{border-color:#f3b9b2;background:#fdecea;color:#8a1c12;font-weight:400}
.log{font:12px/1.4 Consolas,monospace;white-space:pre-wrap;color:var(--quiet);margin-top:8px}
.firma{font-size:18px;font-weight:600}
.guide{display:flex;flex-direction:column;gap:12px}
.trin{background:var(--panel);border:1px solid var(--line);border-left:5px solid var(--line);border-radius:8px}
.trin.s-ok{border-left-color:var(--ok)}.trin.s-warn{border-left-color:var(--warn)}.trin.s-err{border-left-color:var(--err)}.trin.s-vent,.trin.s-ny{border-left-color:var(--accent)}.trin.s-graa{opacity:.6}
.trinHoved{display:flex;gap:12px;align-items:center;padding:12px 16px;cursor:pointer;flex-wrap:wrap}.trinHoved .st{margin-left:auto}
.nr{display:inline-flex;width:26px;height:26px;border-radius:50%;background:var(--accent);color:#fff;align-items:center;justify-content:center;font-weight:600}
.trinKrop{padding:0 16px 14px 54px}
.pl{border:1px solid #f3b9b2;background:#fdecea;color:#5c1a12;border-radius:6px;padding:10px 12px;margin:8px 0}.pl .lbl{display:inline-block;min-width:150px;font-weight:600;color:#8a1c12}
@media (prefers-color-scheme:dark){.pl{background:#3a1f1d;color:#ffd9d4;border-color:#6b3a35}.pl .lbl{color:#ff8a80}}
.punkt{padding:8px 0;border-bottom:1px solid var(--line)}.punkt:last-of-type{border-bottom:0}.pTekst{margin:4px 0 0 26px}
.punkt.s-graa{opacity:.7}
.kv{background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:8px 10px;margin:6px 0}button.periode.valgt{background:var(--accent);color:#fff;border-color:var(--accent)}
.pl.gul{border-color:#f0d58a;background:#fff8e1;color:#5a4300}.pl.gul .lbl{color:#8a6100}
@media (prefers-color-scheme:dark){.pl.gul{background:#3a3220;color:#ffe9b0;border-color:#6b5a30}.pl.gul .lbl{color:#ffcc80}}
details summary{cursor:pointer}
.fil{border:1px solid var(--line);border-radius:6px;padding:8px 10px;margin-top:6px}.sti{font:12px/1.4 Consolas,monospace;color:var(--quiet);word-break:break-all;margin:2px 0 6px;user-select:all}
`;

const KLIENT = `
// v0.9.2: "Det skal du gøre" fra Converts forklaring af motorens fejl; rådet om Excel kun ved Excel-fejl
function goerTekst(r) { return r.goer ? esc(r.goer) : r.excel ? 'Luk MappingKilde og andre Excel-filer fra aftalen, og prøv igen. Fortsætter fejlen, så send loggen.' : 'Se loggen for detaljer. Kan du ikke se årsagen, så send loggen.'; }
async function api(url, data){
  const r = await fetch(url, {method: data === undefined ? 'GET' : 'POST', headers: {'Content-Type':'application/json'}, body: data === undefined ? undefined : JSON.stringify(data)});
  let j = {}; try { j = await r.json(); } catch {}
  if (r.status === 401 && j.login) { location.href = '/login'; throw new Error(j.fejl); }
  if (!r.ok) throw new Error(j.fejl || ('HTTP ' + r.status));
  return j;
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function besked(el, tekst, slags){ el.innerHTML = tekst ? '<div class="msg ' + (slags||'') + '">' + tekst + '</div>' : ''; }
`;

export function layout(titel, indhold, script = '') {
  return `<!doctype html><html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titel)} – ${NAVN}</title><link rel="icon" href="/static/ikon.ico"><style>${CSS}</style></head><body>
<header><b>${NAVN} <span class="ver">v${VERSION}</span></b><a href="/">Kunder</a><span class="small" style="margin-left:auto;color:#fff;opacity:.75">Import kun efter din bekræftelse – der bogføres aldrig</span><!--bruger--></header>
<main>${indhold}</main><script>${KLIENT}
// v0.9.0: Log ud
document.getElementById('logud')?.addEventListener('click', async e => { e.preventDefault(); try { await api('/api/logud', {}); } catch {} location.href = '/login'; });
${script}</script></body></html>`;
}

export function forside({ aftaler, kundenr = {}, aftaleStatus = {}, konv = {}, tokens = aftaler, status, indst, admin = true, bruger = { navn: '', admin: true } }) {
  const kunAdm = admin ? '' : ' disabled title="Kun en admin kan ændre dette"';
  const harToken = new Set(tokens.map(String));
  // v0.6.1: samme opbygning som forsiden i GRAY Rapport – logo, søgning, sortering og popup-vinduer til adgang og indstillinger
  const dkDato = t => { const x = String(t || ''); return /^\d{4}-\d{2}-\d{2}/.test(x) ? `${x.slice(8, 10)}-${x.slice(5, 7)}-${x.slice(0, 4)}` : ''; };
  const kontrolTekst = a => { const k = a?.kontrol; if (!k) return 'ikke kontrolleret'; const ikon = k.status === 'KLAR' ? '✅' : k.status === 'STOP' ? '❌' : '⚠️'; return ikon + ' ' + (k.status === 'KLAR' ? 'klar' : k.status === 'STOP' ? `${k.fejl} skal rettes` : 'bør tjekkes') + (k.tid ? ` (${esc(dkDato(k.tid))})` : ''); };
  // v0.8.1: status = seneste konvertering (prøvekørt/importeret/bilag) med kontrollen før import som lille linje under
  const stTekst = nr => {
    const o = konv[nr], a = aftaleStatus[nr];
    let linje1 = '<span class="small">ingen konvertering</span>';
    if (o) {
      const ikon = o.trin === 'importeret' ? '✅' : o.trin === 'prøvekørt' ? '🔹' : '○';
      const trin = o.trin === 'importeret' ? `importeret ${esc(dkDato(o.tid))}` + (o.importLinjer != null ? ` (${esc(o.importLinjer)} linjer)` : '') + (o.importBruger ? ` af ${esc(o.importBruger)}` : '') : o.trin === 'prøvekørt' ? `prøvekørt ${esc(dkDato(o.tid))}` : 'ikke kørt';
      const bilag = o.bilag ? ` · bilag ${esc(o.bilag.lagtPaa)}` + (o.bilag.kontrol ? ` <span title="bilag der kræver kontrol">(⚠️ ${esc(o.bilag.kontrol)})</span>` : '') : '';
      linje1 = `${ikon} <b>${esc(o.navn)}</b> – ${trin}${bilag}` + (o.antal > 1 ? ` <span class="small">(${esc(o.antal)} konverteringer)</span>` : '');
    }
    return `${linje1}<br><span class="small">kontrol: ${kontrolTekst(a)}</span>`;
  };
  const sortV = nr => konv[nr]?.tid || aftaleStatus[nr]?.kontrol?.tid || '';
  // v0.9.5: Åbn · Gør privat/🔒 Privat · Overtag (admin) · Skjul/Vis · Slet (admin, kun skjulte) – som GRAY Rapport
  const sy = nr => aftaleStatus[nr] || {};
  // v0.10.0: eget visningsnavn; e-conomics firmanavn vises småt, hvis det afviger
  const navnCelle = nr => { const a = sy(nr), eco = a.firmanavn || '', vis = a.visningsnavn || '';
    if (!harToken.has(String(nr)) && !vis) return '<span class="small">afventer token – åbn aftalen og tryk "Hent token"</span>';
    if (!vis) return esc(eco);
    return esc(vis) + (eco && eco !== vis ? '<br><span class="small" title="Navn i e-conomic">e-conomic: ' + esc(eco) + '</span>' : ''); };
  const egen = nr => String(sy(nr).ejer || '').toLowerCase() === String(bruger?.navn || '').toLowerCase();
  const knapper = nr => { const a = sy(nr);
    return `<a class="btn" href="/aftale/${esc(nr)}">Åbn</a> <button type="button" class="sec ret" data-kundenr="${esc(kundenr[nr] || '')}" data-navn="${esc(a.visningsnavn || '')}" data-eco="${esc(a.firmanavn || '')}">Ret</button> <button type="button" class="sec priv" style="width:98px;padding-left:0;padding-right:0;text-align:center" data-v="${a.privat ? 0 : 1}" title="${a.privat ? `Privat – ejer: ${esc(a.ejer || 'ingen')}. Klik for at gøre åben.` : 'Gør privat, så kun du og administrator kan se den'}">${a.privat ? '🔒 Privat' : 'Gør privat'}</button>` +
      (a.privat && admin && !egen(nr) ? ` <button type="button" class="sec overtag" title="Ejer: ${esc(a.ejer || 'ingen')}">Overtag</button>` : '') +
      ` <button type="button" class="sec skjul" style="width:60px;padding-left:0;padding-right:0;text-align:center" title="${a.skjult ? 'Vis i listen igen' : 'Skjul i listen (slettes ikke)'}">${a.skjult ? 'Vis' : 'Skjul'}</button>` +
      (a.skjult && admin ? ` <button type="button" class="sec sletr" data-nr="${esc(kundenr[nr] || '')}" title="Fjern aftalen fra listen. Kundens data røres ikke.">Slet</button>` : ''); };
  const rows = aftaler.map(nr => `<tr data-nr="${esc(nr)}" data-skjult="${sy(nr).skjult ? 1 : 0}" class="${sy(nr).skjult ? 'skj' : ''}"><td>${kundenr[nr] ? esc(kundenr[nr]) : '<span class="small">–</span>'}</td><td>${esc(nr)}</td><td>${navnCelle(nr)}</td><td data-v="${esc(sortV(nr))}">${stTekst(nr)}</td><td style="text-align:right;white-space:nowrap">${knapper(nr)}</td></tr>`).join('');
  const s = (b, ja, nej) => b ? `<span class="ok">${ja}</span>` : `<span class="err">${nej}</span>`;
  const advarsler = [];
  if (!status.harApp || !status.harAgent) advarsler.push(`<b>Adgangen til e-conomic er ikke sat op</b> (${!status.harApp ? 'AppSecretToken' : ''}${!status.harApp && !status.harAgent ? ' og ' : ''}${!status.harAgent ? 'agentens login' : ''} mangler). <button type="button" class="sec" data-dlg="dlgAdgang">Adgang til e-conomic</button>`);
  if (!String(indst.klientdataRod || '').trim()) advarsler.push('<b>Klientdata-mappen er ikke angivet.</b> <button type="button" class="sec" data-dlg="dlgIndst">⚙ Programindstillinger</button>');
  return layout('Kunder', `<img src="/static/logo.png" alt="GRAY Finans" style="float:right;height:54px;margin:2px 0 6px 16px"><h1>Kunder</h1><p class="sub">Én række pr. e-conomic-aftale. Søg på kundenr., aftalenr. eller navn. – Enter åbner, når der kun er ét hit. Et nyt aftalenummer åbnes også med Enter. Klik på en overskrift for at sortere.</p>
${advarsler.map(a => `<div class="pl gul" style="margin-bottom:10px">${a}</div>`).join('')}
<div class="panel"><div class="row" style="margin-bottom:10px"><input type="text" id="sog" placeholder="Søg, eller skriv et aftalenummer …" autofocus style="max-width:340px"><label><input type="checkbox" id="visSkjulte"> Vis skjulte</label><span id="antal" class="small"></span>
<span style="margin-left:auto" class="row"><button type="button" class="sec" data-dlg="dlgAdgang">Adgang til e-conomic</button><button type="button" class="sec" data-dlg="dlgIndst">⚙ Programindstillinger</button></span></div>
<div id="sogMsg"></div>
<table id="liste"><colgroup><col style="width:100px"><col style="width:110px"><col><col style="width:400px"><col style="width:380px"></colgroup>
<thead><tr><th data-s="0" class="srt">Kundenr.</th><th data-s="1" class="srt">e-conomic-aftale</th><th data-s="2" class="srt">Navn</th><th data-s="3" class="srt">Status</th><th></th></tr></thead>
<tbody>${rows || '<tr><td colspan="5" class="small">Ingen aftaler endnu. Opret en ny kunde nedenfor, eller hent adgangen fra EconAgent under "Adgang til e-conomic".</td></tr>'}</tbody></table></div>
<div class="panel" style="margin-top:14px"><h2 style="margin:0 0 4px">Opret ny kunde</h2>
<p class="small" style="margin:0 0 10px">Kundemappen "&lt;kundenr&gt; &lt;navn&gt;" skal findes i klientdata-mappen. Convert opretter kun &lt;kundemappe&gt;\\GFinans\\&lt;aftalenummer&gt; med input, output og work. Token til e-conomic hentes bagefter i trin 1 ("Hent token").</p>
<div class="row" style="align-items:flex-start"><div><label for="nyKunde" class="small">REVI-GRAY kundenummer</label><br><input type="text" id="nyKunde" placeholder="fx 002" inputmode="numeric" style="width:160px"><div id="nyKundeMappe" class="small" style="margin-top:4px;min-height:1.2em"></div></div>
<div><label for="nyAftale" class="small">e-conomic-aftalenummer</label><br><input type="text" id="nyAftale" placeholder="fx 2471807" inputmode="numeric" style="width:200px"></div>
<div><br><button id="opretKunde">Opret og åbn</button></div></div>
<div id="nyMsg"></div></div>
<dialog id="dlgAdgang" class="dlg"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Adgang til e-conomic</h2><button type="button" class="sec luk" title="Luk">✕</button></div>
<table style="margin-top:8px"><tr><td style="width:170px">App (EconAgent)</td><td>${s(status.harApp, 'AppSecretToken gemt', 'Mangler')}</td></tr>
<tr><td>Agentbruger</td><td>${s(status.harAgent, 'Login gemt', 'Mangler')}</td></tr>
<tr><td>Aftaletokens</td><td>${tokens.length}</td></tr></table>
<p class="small" style="margin-top:12px">Engangskopi fra EconAgent: login, AppSecretToken og alle verificerede aftaletokens. Hvert token kontrolleres mod e-conomic, før det gemmes. EconAgent ændres ikke. Nye aftaler får token med knappen "Hent token" på aftalesiden.</p>
<div class="row"><input type="text" id="eaMappe"${kunAdm} value="${esc(indst.econagentMappe)}" placeholder="EconAgent-mappe, fx O:\\EconAgent" style="flex:1;min-width:220px"><button id="migrer"${kunAdm}>Hent adgang fra EconAgent</button></div>
<div id="migMsg"></div></dialog>
<dialog id="dlgRet" class="dlg"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Ret kunde <span class="small" id="retAftale"></span></h2><button type="button" class="sec luk" aria-label="Luk">✕</button></div>
<label class="small" for="retKunde">REVI-GRAY kundenummer</label><br><input type="text" id="retKunde" style="width:160px"><div id="retMappe" class="small" style="min-height:1.2em;margin:4px 0 8px"></div>
<label class="small" for="retNavn">Navn i oversigten</label><br><input type="text" id="retNavn" style="width:100%" placeholder=""><div class="small" id="retEco" style="margin:4px 0 10px"></div>
<p class="small" style="margin:0 0 8px">Skifter du kundenummer, bruger Convert fremover den nye kundemappe. Filer i den gamle kundemappe flyttes ikke. Tomt navn = navnet fra e-conomic.</p>
<div class="row"><button id="retGem">Gem</button></div><div id="retMsg"></div></dialog>
<dialog id="dlgIndst" class="dlg"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Programindstillinger <span class="small">gælder alle aftaler</span></h2><button type="button" class="sec luk" title="Luk">✕</button></div>
<p class="small" style="margin-top:8px">Klientdata-mappen indeholder kundemapperne "&lt;kundenr&gt; &lt;navn&gt;". Convert lægger aftalens filer i &lt;kundemappe&gt;\\GFinans\\&lt;aftalenummer&gt;.</p>
<div class="row"><input type="text" id="rod"${kunAdm} value="${esc(indst.klientdataRod)}" placeholder="Klientdata-mappe, fx O:\\klientdata" style="flex:1;min-width:220px"><button id="gemRod"${kunAdm}>Gem</button></div>
<div id="rodMsg"></div>
<h3 style="margin:18px 0 4px">GFinans-server</h3>
<p class="small" style="margin:0 0 8px">Brugere og login kommer fra GRAY Rapport (GFinans-serveren). ${admin ? '' : 'Kun en admin kan ændre adressen.'}</p>
<div class="row"><input type="text" id="gfServer"${kunAdm} value="${esc(indst.gfinansServer || '')}" placeholder="fx http://192.168.30.8:3070" style="flex:1;min-width:220px"><button id="gemServer"${kunAdm}>Gem</button></div>
<div id="serverMsg"></div>
<h3 style="margin:18px 0 4px">Stop GRAY Convert</h3>
<p class="small" style="margin:0 0 8px">Convert kører uden vindue. Stop den her, fx før du starter den på en anden pc. Start igen med "Start Convert.cmd". Stop afvises, mens en kørsel er i gang.</p>
<div class="row"><button type="button" class="sec" id="stopConvert">Stop Convert</button></div>
<div id="stopMsg"></div></dialog>
<style>main{max-width:none}tr.skj td{opacity:.55}th.srt{cursor:pointer}th.asc::after{content:' ▲';font-size:9px}th.desc::after{content:' ▼';font-size:9px}
.dlg{border:1px solid var(--line);border-radius:10px;padding:18px;background:var(--panel);color:var(--ink);width:min(620px,94vw);box-shadow:0 12px 40px rgba(0,0,0,.25)}.dlg::backdrop{background:rgba(0,0,0,.35)}</style>`, `
// Popup-vinduer (lukkes med ✕, Esc eller klik udenfor)
document.querySelectorAll('[data-dlg]').forEach(b => b.onclick = () => document.getElementById(b.dataset.dlg).showModal());
document.querySelectorAll('dialog.dlg').forEach(dl => { dl.querySelector('.luk').onclick = () => dl.close(); dl.addEventListener('click', e => { if (e.target === dl) dl.close(); }); });
// Søgning
const tb = document.querySelector('#liste tbody'), sog = document.getElementById('sog'), vs = document.getElementById('visSkjulte');
// v0.9.5: "Vis skjulte" huskes i browseren
try { vs.checked = localStorage.getItem('gray-convert-vis-skjulte') === '1'; } catch (e) {}
vs.addEventListener('change', () => { try { localStorage.setItem('gray-convert-vis-skjulte', vs.checked ? '1' : '0'); } catch (e) {} filtrer(); });
// v0.10.0: Ret kundenummer og navn
let retNr = null, retT = null;
const dRet = document.getElementById('dlgRet'), rK = document.getElementById('retKunde'), rM = document.getElementById('retMappe');
rK.addEventListener('input', () => { clearTimeout(retT); const v = rK.value.trim(); if (!v) { rM.innerHTML = ''; return; }
  retT = setTimeout(async () => { try { const r = await api('/api/kundemappe?nr=' + encodeURIComponent(v)); if (rK.value.trim() === v) rM.innerHTML = '<span class="ok">✅ ' + esc(r.kundemappe) + '</span>'; } catch (e) { if (rK.value.trim() === v) rM.innerHTML = '<span class="err">' + esc(e.message).slice(0, 220) + '</span>'; } }, 300); });
document.getElementById('retGem').onclick = async (e) => {
  const msg = document.getElementById('retMsg'), b = dRet.dataset; e.target.disabled = true;
  try {
    if (rK.value.trim() && rK.value.trim() !== b.kundenr) await api('/api/aftale/' + retNr + '/kunde', {kundenr: rK.value.trim()});
    if (document.getElementById('retNavn').value.trim() !== b.navn) await api('/api/aftale/' + retNr + '/visningsnavn', {navn: document.getElementById('retNavn').value});
    location.reload();
  } catch (err) { besked(msg, esc(err.message), 'err'); e.target.disabled = false; }
};
async function synl(tr, data) { try { await api('/api/aftale/' + tr.dataset.nr + '/synlighed', data); location.reload(); } catch (e) { alert(e.message); } }
tb.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; const tr = b.closest('tr');
  if (b.classList.contains('ret')) { retNr = tr.dataset.nr; Object.assign(dRet.dataset, {kundenr: b.dataset.kundenr, navn: b.dataset.navn}); document.getElementById('retAftale').textContent = 'e-conomic-aftale ' + retNr; rK.value = b.dataset.kundenr; rM.innerHTML = ''; document.getElementById('retNavn').value = b.dataset.navn; document.getElementById('retNavn').placeholder = b.dataset.eco || ''; document.getElementById('retEco').textContent = b.dataset.eco ? 'Navn i e-conomic: ' + b.dataset.eco : ''; document.getElementById('retMsg').innerHTML = ''; dRet.showModal(); return; }
  if (b.classList.contains('skjul')) return synl(tr, {felt: 'skjult', v: tr.dataset.skjult !== '1'});
  if (b.classList.contains('priv')) { const v = Number(b.dataset.v); if (!confirm(v ? 'Gør aftalen privat? Kun du og administrator kan så se den.' : 'Gør aftalen åben for alle brugere?')) return; return synl(tr, {felt: 'privat', v: Boolean(v)}); }
  if (b.classList.contains('overtag')) { if (!confirm('Overtag den private aftale? Den nuværende ejer mister adgangen.')) return; return synl(tr, {felt: 'overtag', v: true}); }
  if (b.classList.contains('sletr')) {
    const s = prompt('Fjern aftale ' + tr.dataset.nr + ' fra listen?\\n\\nKundens data (MappingKilde, ImportHistorik, filer) røres ikke.\\nSkriv aftalenummer eller kundenummer for at bekræfte:'); if (s === null) return;
    try { await api('/api/aftale/' + tr.dataset.nr + '/slet', {bekraeft: s}); location.reload(); } catch (err) { alert(err.message); }
  }
});
function filtrer() {
  const q = sog.value.trim().toLowerCase().split(/\\s+/).filter(Boolean); let n = 0, sidst = null;
  tb.querySelectorAll('tr[data-nr]').forEach(tr => { const ok = q.every(w => tr.textContent.toLowerCase().includes(w)) && (vs.checked || q.length || tr.dataset.skjult !== '1'); tr.style.display = ok ? '' : 'none'; if (ok) { n++; sidst = tr; } });
  document.getElementById('antal').textContent = tb.querySelector('tr[data-nr]') ? n + ' aftale' + (n === 1 ? '' : 'r') : '';
  return n === 1 ? sidst : null;
}
sog.addEventListener('input', () => { filtrer(); besked(document.getElementById('sogMsg'), ''); });
sog.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const tr = filtrer(), v = sog.value.trim();
  if (tr) { location.href = '/aftale/' + tr.dataset.nr; return; }
  if (/^[1-9]\\d{3,11}$/.test(v)) { location.href = '/aftale/' + v; return; }
  if (v) besked(document.getElementById('sogMsg'), 'Flere eller ingen hit. Skriv et helt aftalenummer for at åbne en ny aftale.', 'warn');
});
// Sortering (huskes i browseren)
let S = {k: 0, r: 1}; try { S = JSON.parse(localStorage.getItem('gray-convert-sort-v2')) || S; } catch (e) {}
function sorter() {
  const rk = [...tb.querySelectorAll('tr[data-nr]')];
  const v = tr => { const td = tr.children[S.k]; return (td.dataset.v ?? td.textContent).trim(); };
  rk.sort((a, b) => { const x = v(a), y = v(b), nx = Number(x), ny = Number(y); const c = (x !== '' && y !== '' && !isNaN(nx) && !isNaN(ny)) ? nx - ny : x.localeCompare(y, 'da', {numeric: true}); return c * S.r; }).forEach(tr => tb.appendChild(tr));
  document.querySelectorAll('th.srt').forEach(th => { th.classList.remove('asc', 'desc'); if (Number(th.dataset.s) === S.k) th.classList.add(S.r > 0 ? 'asc' : 'desc'); });
}
document.querySelectorAll('th.srt').forEach(th => th.addEventListener('click', () => { const k = Number(th.dataset.s); S = S.k === k ? {k, r: -S.r} : {k, r: 1}; try { localStorage.setItem('gray-convert-sort-v2', JSON.stringify(S)); } catch (e) {} sorter(); }));
sorter(); filtrer();
// Firmanavn hentes fra e-conomic (GET /self, kun læsning) for aftaler, hvor det ikke er kendt endnu
(async () => {
  for (const tr of tb.querySelectorAll('tr[data-nr]')) {
    const td = tr.children[2]; if (td.textContent.trim()) continue;
    td.innerHTML = '<span class="small">henter …</span>';
    try { const r = await api('/api/aftale/' + tr.dataset.nr + '/kontroller', {}); td.textContent = r.firmanavn || ''; }
    catch (e) { td.innerHTML = '<span class="small err">' + esc(e.message).slice(0, 80) + '</span>'; }
  }
})();
// v0.8.3: Opret ny kunde – kundemappen slås op, mens der skrives
let nyT = null, nyOk = false;
const nyK = document.getElementById('nyKunde'), nyA = document.getElementById('nyAftale'), nyM = document.getElementById('nyKundeMappe');
nyK.addEventListener('input', () => {
  clearTimeout(nyT); nyOk = false; const v = nyK.value.trim();
  if (!v) { nyM.innerHTML = ''; return; }
  nyT = setTimeout(async () => {
    try { const r = await api('/api/kundemappe?nr=' + encodeURIComponent(v)); if (nyK.value.trim() !== v) return; nyOk = true; nyM.innerHTML = '<span class="ok">✅ ' + esc(r.kundemappe) + '</span>'; }
    catch (e) { if (nyK.value.trim() === v) nyM.innerHTML = '<span class="err">' + esc(e.message).slice(0, 220) + '</span>'; }
  }, 300);
});
document.getElementById('opretKunde').onclick = async (e) => {
  const msg = document.getElementById('nyMsg'); e.target.disabled = true; besked(msg, '');
  try { const r = await api('/api/ny-aftale', {aftale: nyA.value.trim(), kundenr: nyK.value.trim()}); location.href = r.url; }
  catch (err) {
    const t = esc(err.message); const m = /^Aftale (\\d+) findes allerede/.exec(err.message);
    besked(msg, t + (m ? ' <a class="btn" href="/aftale/' + m[1] + '">Åbn aftalen</a>' : ''), m ? 'warn' : 'err'); e.target.disabled = false;
  }
};
[nyK, nyA].forEach(el => el.addEventListener('keydown', ev => { if (ev.key === 'Enter') document.getElementById('opretKunde').click(); }));
document.getElementById('stopConvert').onclick = async (e) => {
  const msg = document.getElementById('stopMsg'); e.target.disabled = true;
  try { await api('/api/stop', {}); besked(msg, 'GRAY Convert er stoppet. Du kan lukke fanen. Start igen med "Start Convert.cmd".', 'ok'); document.body.style.opacity = '.85'; }
  catch (err) { besked(msg, esc(err.message), 'err'); e.target.disabled = false; }
};
document.getElementById('gemServer').onclick = async (e) => {
  const msg = document.getElementById('serverMsg'); e.target.disabled = true;
  try { const r = await api('/api/indstillinger', {gfinansServer: document.getElementById('gfServer').value}); besked(msg, 'Gemt: ' + esc(r.gfinansServer || '(tom)'), 'ok'); }
  catch (err) { besked(msg, esc(err.message), 'err'); }
  e.target.disabled = false;
};
document.getElementById('gemRod').onclick = async (e) => {
  const msg = document.getElementById('rodMsg'); e.target.disabled = true;
  try { const r = await api('/api/indstillinger', {klientdataRod: document.getElementById('rod').value}); besked(msg, 'Gemt: ' + esc(r.klientdataRod || '(tom)') + ' <a href="/">Opdatér siden</a>', 'ok'); }
  catch (err) { besked(msg, esc(err.message), 'err'); }
  e.target.disabled = false;
};
document.getElementById('migrer').onclick = async (e) => {
  const knap = e.target, msg = document.getElementById('migMsg');
  knap.disabled = true; besked(msg, 'Henter og kontrollerer adgangen …');
  try {
    const r = await api('/api/migrer', {econagentMappe: document.getElementById('eaMappe').value});
    const linjer = r.aftaler.map(a => '<tr><td>' + esc(a.nr) + '</td><td class="' + (a.ok ? 'ok' : 'err') + '">' + esc(a.tekst) + '</td><td>' + esc(a.firmanavn || '') + '</td></tr>').join('');
    besked(msg, 'Login og AppSecretToken er gemt. ' + r.aftaler.filter(a => a.ok).length + ' af ' + r.aftaler.length + ' aftaletokens er kontrolleret og gemt.' +
      (linjer ? '<table style="margin-top:8px">' + linjer + '</table>' : '') +
      (r.gamleSprunget.length ? '<div class="small">Sprunget over (gammelt format i EconAgent): ' + esc(r.gamleSprunget.join(', ')) + '</div>' : '') +
      '<div style="margin-top:8px"><a href="/">Opdatér siden</a></div>', 'ok');
  } catch (err) { besked(msg, esc(err.message), 'err'); }
  knap.disabled = false;
};`);
}

export function aftaleSide({ nr, status, kunde = { kundenr: null }, indst = {} }) {
  const rodMangler = !String(indst.klientdataRod || '').trim();
  const trin = (n, titel, krop = '', vis = n) => `<div class="trin" id="t${n}"><div class="trinHoved" data-trin="${n}"><span class="nr">${vis}</span><b>${titel}</b><span class="st" id="t${n}s"><span class="small">venter …</span></span></div><div class="trinKrop" id="t${n}k">${krop}</div></div>`;
  const proeve = `<p class="small">Konverterer Uniconta-input med EconAgents motor – <b>uden at skrive noget</b>. Intet sendes til e-conomic; kundens MappingKilde og ImportHistorik bliver kun læst. Resultatet afstemmes mod kilden pr. e-conomic-konto og sammenlignes med ImportHistorik.</p>
<div class="kvlinje"><span class="small">Konvertering vælges i trin 3.</span></div>
<div class="row" style="margin-top:8px"><button id="pkKnap" disabled>Kør prøvekonvertering</button></div>
<div id="pkMsg"></div>`;
  const vaerktoejer = `<details class="panel" style="margin-top:16px"><summary><b>Værktøjer</b> <span class="small">– efterkontrol, bilagsdiagnose, sammenligning og kopi fra EconAgent</span></summary>
<p class="small" style="margin-top:10px"><b>Efterkontrol</b> er EconAgents egen kontrol: kladden skal svare præcist til den seneste import i ImportHistorik. <b>Bilagsdiagnose</b> viser pr. år, om de fysiske referencer findes som filer i bilags-ZIP'en. <b>Grov sammenligning</b> holder kladden op mod Uniconta bilag for bilag (passer ikke for bilag med debitorer/kreditorer). Alle læser kun.</p>
<table><tr><td style="width:160px">ImportHistorik</td><td id="ihStatus">${kunde.kundemappe ? (kunde.historik ? '<span class="ok">Findes i aftalemappen</span>' : '<span class="warn">Ingen endnu</span>') : '–'}</td></tr></table>
<div class="row" style="margin-top:6px"><button class="sec" id="efterKnap" ${kunde.kundemappe ? '' : 'disabled'}>Efterkontrol af kladde</button><button class="sec" id="bilagKnap" ${kunde.kundemappe ? '' : 'disabled'}>Bilagsdiagnose</button><button class="sec" id="kladdeKnap" ${kunde.kundemappe ? '' : 'disabled'}>Grov sammenligning med Uniconta</button></div>
<div class="row" style="margin-top:6px">${kunde.kundemappe && !kunde.historik ? '<button class="sec" id="ihKnap">Kopiér ImportHistorik fra EconAgent</button>' : ''}${kunde.kundemappe && !kunde.mappingKilde ? '<button class="sec" id="mkKnap">Kopiér MappingKilde fra EconAgent</button>' : ''}</div>
<div id="diagMsg"></div>
<h3 style="margin:18px 0 4px">Nulstil import</h3>
<p class="small" style="margin:0 0 8px">Bruges, når en importeret periode skal importeres igen (fx med andre momskoder). <b>Slet først linjerne i kassekladden i e-conomic</b> – Convert sletter aldrig i e-conomic. Convert kontrollerer derefter via API, at periodens linjer er væk fra alle kladder, at intet er bogført på bilagsnumrene, og at alle andre registrerede linjer stadig findes (i en kladde eller bogført). Kun da markeres perioden som tilbagekaldt i ImportHistorik (historikken bevares), og konverteringen låses op.</p>
<div class="row"><select id="tbKonv" ${kunde.kundemappe ? '' : 'disabled'}><option value="">Vælg importeret konvertering …</option></select><button class="sec" id="tbKontrol" ${kunde.kundemappe ? '' : 'disabled'}>Kontrollér</button></div>
<div id="tbMsg"></div></details>`;
  return layout(`Aftale ${nr}`, `<h1>Aftale ${esc(nr)} <span id="firmaTop" class="firma"></span></h1><p class="sub"><a href="/">← Kunder</a> · Trinene kontrolleres automatisk ovenfra. Det, du skal gøre, står med fed under hvert trin.</p>
<div class="guide">
${trin(1, 'Forbindelse til e-conomic')}
${trin(2, 'Kunde og Uniconta-input')}
${trin('k', 'Konvertering: periode og moms', '', 3)}
${trin(4, 'Analyse: fejl og mangler', '', 4)}
${trin(5, 'Prøvekonvertering (skriver intet)', proeve, 5)}
${trin(6, 'Import til kassekladde', `<p class="small">Importerer til kassekladden <b>'${esc(KLADDE)}'</b> med importprofilen Agent – præcis som EconAgent. <b>Kladden bogføres aldrig.</b> Først forberedes importen (alle kontroller, intet skrives). Derefter bekræfter du med aftalenummeret, Edge åbner og importerer, og alle linjer kontrolleres via API, før ImportHistorik opdateres.</p>
<div class="kvlinje"><span class="small">Konvertering vælges i trin 3.</span></div>
<div class="row" style="margin-top:8px"><button id="imForbered" disabled>Forbered import</button><span class="small">Skriver intet</span></div>
<div id="imMsg"></div>`, 6)}
${trin(7, 'Bilag til kassekladden', `<p class="small">Lægger de fysiske bilag fra Uniconta på bilagene i kassekladden <b>'${esc(KLADDE)}'</b> via e-conomics Documents API – EconAgents bilagsmotor uændret. Gøres <b>før kladden bogføres</b>. Først forberedes (kontrolrapport, intet sendes); derefter bekræfter du med aftalenummeret. Samme fil sendes aldrig to gange (Bilagshistorik i aftalemappen).</p>
<div class="kvlinje"><span class="small">Konvertering vælges i trin 3.</span></div>
<div class="row" style="margin-top:8px"><button id="biForbered" disabled>Forbered bilag</button><span class="small">Skriver intet</span></div>
<div id="biMsg"></div>`, 7)}
</div>${vaerktoejer}`, `
const NR = ${JSON.stringify(String(nr))};
const START = ${JSON.stringify({ token: !!status.token, harApp: !!status.harApp, harAgent: !!status.harAgent, kundenr: kunde.kundenr || '', kundemappe: kunde.kundemappe || '', mappingTom: Boolean(kunde.mappingTom), aftaleMappe: kunde.aftaleMappe || '', input: kunde.input || '', stier: { input: kunde.input || '', output: kunde.output || '', work: kunde.work || '', aftale: kunde.aftaleMappe || '', mappingkilde: kunde.mappingFil || '' }, kundeFejl: kunde.fejl || '', mappingKilde: !!kunde.mappingKilde, rodMangler })};
${GUIDE_SCRIPT}
${PROEVE_SCRIPT}
${IMPORT_SCRIPT}
${BILAG_SCRIPT}
${DIAGNOSE_SCRIPT}`);
}

// Guiden (v0.5.0): trin 1–4 kontrolleres automatisk i rækkefølge. Alle kald læser kun, undtagen de knapper, der skriver i
// kundens MappingKilde (Opret/Gem momskoder). Fejl vises som Problem + Hvad du skal gøre + knap til løsningen.
const GUIDE_SCRIPT = `
const kr = n => Number(n).toLocaleString('da-DK', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const IKON = {ok: '✅', warn: '⚠️', err: '❌', vent: '⏳', graa: '⚪', ny: '▶️'};
const TEKST = {ok: 'OK', warn: 'Bør tjekkes', err: 'Skal rettes', vent: 'Kontrollerer …', graa: 'Venter på forrige trin', ny: 'Klar til brug'};
const krop = n => document.getElementById('t' + n + 'k');
function saet(n, st, kort) {
  const t = document.getElementById('t' + n);
  t.className = 'trin s-' + st;
  document.getElementById('t' + n + 's').innerHTML = IKON[st] + ' <b>' + TEKST[st] + '</b>' + (kort ? ' <span class="small">· ' + kort + '</span>' : '');
  krop(n).style.display = (st === 'ok' || st === 'graa') && n !== 5 ? 'none' : '';
}
document.querySelectorAll('.trinHoved').forEach(h => h.onclick = () => { const k = krop(h.dataset.trin); k.style.display = k.style.display === 'none' ? '' : 'none'; });
// Link til et trin (fx "skift i trin 3") folder trinnet ud
document.addEventListener('click', ev => { const a = ev.target.closest('a[href^="#t"]'); if (!a) return; const k = document.getElementById(a.getAttribute('href').slice(1) + 'k'); if (k) k.style.display = ''; });
// Problem / Hvad du skal gøre / knapper
function pl(problem, hvad, knapper, gul) {
  return '<div class="pl' + (gul ? ' gul' : '') + '"><div><span class="lbl">' + (gul ? 'Bemærk' : 'Problem') + '</span>' + problem + '</div>' + (hvad ? '<div><span class="lbl">Det skal du gøre</span><b>' + hvad + '</b></div>' : '') + (knapper ? '<div class="row" style="margin-top:8px">' + knapper + '</div>' : '') + '</div>';
}
// Åbn (Stifinder/Excel), Vis i mappe (filen markeret) og Kopiér sti – v0.5.2
const stiFor = (hvad, sti) => sti || (START.stier || {})[hvad] || '';
const kopiKnap = sti => sti ? '<button class="sec" data-kopi="' + esc(sti) + '" title="' + esc(sti) + '">Kopiér sti</button>' : '';
const aabnKnap = (hvad, tekst, sti) => '<button class="sec" data-aaben="' + hvad + '"' + (sti ? ' data-sti="' + esc(sti) + '"' : '') + '>' + tekst + '</button>' + kopiKnap(stiFor(hvad, sti));
const visKnap = sti => '<button class="sec" data-aaben="sti" data-marker="1" data-sti="' + esc(sti) + '">Vis i mappe</button>';
// En fil med sti som tekst og de tre knapper
const filLinje = (navn, sti, beskrivelse) => '<div class="fil"><div><b>' + esc(navn) + '</b>' + (beskrivelse ? ' <span class="small">– ' + esc(beskrivelse) + '</span>' : '') + '</div><div class="sti">' + esc(sti) + '</div><div class="row">' + kopiKnap(sti) + visKnap(sti) + '<button class="sec" data-aaben="sti" data-sti="' + esc(sti) + '">Åbn</button></div></div>';
async function kopier(tekst) {
  try { await navigator.clipboard.writeText(tekst); return true; }
  catch { const t = document.createElement('textarea'); t.value = tekst; document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok; }
}
document.addEventListener('click', async ev => {
  const k = ev.target.closest('[data-kopi]');
  if (k) { ev.stopPropagation(); const ok = await kopier(k.dataset.kopi); const gl = k.textContent; k.textContent = ok ? 'Kopieret ✓' : 'Kunne ikke kopiere'; setTimeout(() => { k.textContent = gl; }, 1800); return; }
  const b = ev.target.closest('[data-aaben]'); if (!b) return;
  ev.stopPropagation();
  try { const r = await api('/api/aftale/' + NR + '/aaben', {hvad: b.dataset.aaben, sti: b.dataset.sti, marker: b.dataset.marker === '1'}); if (!r.aabnet) alertSti(b, r.sti); }
  catch (err) { alertSti(b, err.message); }
});
function alertSti(b, t) { const s = document.createElement('div'); s.className = 'small'; s.textContent = t; b.parentNode.appendChild(s); }

// 1. Forbindelse
async function trin1() {
  saet(1, 'vent');
  const hentKnap = START.harApp && START.harAgent ? '<button id="hentTok">Hent token med agentbruger</button>' : '';
  const ingenAgent = 'Agentens login eller AppSecretToken mangler i Convert. Hent adgangen fra EconAgent på <a href="/">forsiden</a>.';
  if (!START.token) { krop(1).innerHTML = pl('Der er ikke gemt et token for aftale ' + NR + '.', hentKnap ? 'Tryk "Hent token med agentbruger". Edge åbner og logger ind som agentbrugeren.' : ingenAgent, hentKnap) + '<div id="tokLog" class="log"></div>'; bindHent(); saet(1, 'err', 'token mangler'); return false; }
  try {
    const r = await api('/api/aftale/' + NR + '/kontroller', {});
    document.getElementById('firmaTop').textContent = '– ' + (r.firmanavn || '');
    krop(1).innerHTML = '<table><tr><td style="width:160px">Firma i e-conomic</td><td><b>' + esc(r.firmanavn || '(uden navn)') + '</b></td></tr><tr><td>Aftale</td><td>' + esc(r.aftalenummer) + ' (bekræftet af e-conomic)</td></tr></table><div class="row" style="margin-top:8px">' + (hentKnap ? hentKnap.replace('Hent token med agentbruger', 'Hent nyt token') : '') + '</div><div id="tokLog" class="log"></div>';
    bindHent(); saet(1, 'ok', esc(r.firmanavn || ''));
    return true;
  } catch (err) {
    krop(1).innerHTML = pl(esc(err.message), hentKnap ? 'Tokenet virker ikke. Tryk "Hent nyt token".' : ingenAgent, hentKnap.replace('Hent token med agentbruger', 'Hent nyt token')) + '<div id="tokLog" class="log"></div>';
    bindHent(); saet(1, 'err', 'ingen forbindelse'); return false;
  }
}
function bindHent() {
  const k = document.getElementById('hentTok'); if (!k) return;
  k.onclick = async (e) => {
    e.stopPropagation(); k.disabled = true; const log = document.getElementById('tokLog'); log.textContent = 'Edge åbnes på denne pc …';
    try { await api('/api/aftale/' + NR + '/hent-token', {}); } catch (err) { log.textContent = err.message; k.disabled = false; return; }
    const t = setInterval(async () => {
      let s; try { s = await api('/api/hent-token/status'); } catch { return; }
      log.textContent = s.log.join('\\n');
      if (s.koerer) return;
      clearInterval(t); k.disabled = false;
      if (s.ok) { START.token = true; koerAlt(); } else log.textContent += '\\n' + (s.fejl || 'Ukendt fejl');
    }, 1500);
  };
}

// 2. Kunde og input
let INPUT = null;
async function trin2() {
  saet(2, 'vent');
  const kundeForm = '<div class="row"><label for="kundenr" style="width:180px">Kundenr. hos REVI-GRAY</label><input type="text" id="kundenr" value="' + esc(START.kundenr) + '" placeholder="fx 002" inputmode="numeric" style="max-width:120px"><button id="gemKunde">Gem kundenummer</button></div><div id="kundeMsg"></div>';
  if (START.rodMangler) { krop(2).innerHTML = pl('Klientdata-mappen er ikke angivet.', 'Angiv klientdata-mappen (fx O:\\\\klientdata) under Indstillinger på forsiden.', '<a class="btn" href="/">Til forsiden</a>'); saet(2, 'err', 'klientdata-mappe mangler'); return false; }
  if (!START.kundemappe) {
    krop(2).innerHTML = (START.kundeFejl ? pl(esc(START.kundeFejl), 'Ret kundenummeret eller mappenavnet i klientdata, og gem igen.') : pl('Kundenummeret er ikke angivet for aftalen.', 'Skriv REVI-GRAY-kundenummeret og tryk "Gem kundenummer". Convert finder kundemappen "&lt;nr&gt; &lt;navn&gt;".')) + kundeForm;
    bindKunde(); saet(2, 'err', 'kundenummer mangler'); return false;
  }
  const mapper = '<table><tr><td style="width:180px">Kundemappe</td><td>' + esc(START.kundemappe) + '</td></tr><tr><td>Aftalemappe</td><td>' + esc(START.aftaleMappe) + '</td></tr></table>';
  try {
    const r = await api('/api/aftale/' + NR + '/input', {}); INPUT = r;
    const f = r.finans, aar = Object.entries(f.pr_aar).map(([y, n]) => esc(y) + ': ' + n).join(', ');
    const fejl = Math.abs(f.difference) >= 0.005 || f.ugyldigeDatoer;
    let h = mapper + '<table style="margin-top:6px"><tr><td style="width:180px">Firma i Uniconta</td><td><b>' + esc(r.firmaUniconta || '(ikke angivet)') + '</b></td></tr>' +
      '<tr><td>Totalbackup</td><td>' + esc(r.totalbackup) + '</td></tr>' +
      '<tr><td>Finansposter</td><td>' + f.poster + ' poster · ' + esc(f.fra || '?') + ' til ' + esc(f.til || '?') + (aar ? ' <span class="small">(' + aar + ')</span>' : '') + '</td></tr>' +
      '<tr><td>Debet / kredit</td><td>' + kr(f.debet) + ' / ' + kr(f.kredit) + (Math.abs(f.difference) < 0.005 ? ' <span class="ok">balancerer</span>' : ' <span class="err">difference ' + kr(f.difference) + '</span>') + '</td></tr>' +
      '<tr><td>Fysiske bilag</td><td>' + (r.bilag ? esc(r.bilag.fil) + (r.bilag.antal !== null ? ': ' + r.bilag.antal + ' filer' : '') : '<span class="warn">Ingen bilags-ZIP i input</span>') + '</td></tr></table>';
    if (!r.bilag) h += pl('Der er ingen ZIP med fysiske bilag i input-mappen.', 'Læg bilags-ZIP fra Uniconta i input-mappen, hvis bilagene skal med (trin 7). Konvertering og import kan køre uden.', '', true);
    if (fejl) h += pl('Uniconta-posterne balancerer ikke' + (f.ugyldigeDatoer ? ' eller har ' + f.ugyldigeDatoer + ' ugyldige datoer' : '') + '.', 'Tag en ny Totalbackup fra Uniconta og læg den i input-mappen.', aabnKnap('input', 'Åbn input-mappen'));
    h += '<div class="row" style="margin-top:8px">' + aabnKnap('input', 'Åbn input-mappen') + aabnKnap('aftale', 'Åbn aftalemappen') + '<button class="sec" id="skiftKunde">Skift kundenummer</button></div><div id="kundeSkift" style="display:none;margin-top:8px">' + kundeForm + '</div>';
    krop(2).innerHTML = h;
    document.getElementById('skiftKunde').onclick = e => { e.stopPropagation(); document.getElementById('kundeSkift').style.display = ''; };
    bindKunde();
    saet(2, fejl ? 'err' : r.bilag ? 'ok' : 'warn', esc(r.firmaUniconta || '') + ' · ' + f.poster + ' poster');
    return !fejl;
  } catch (err) {
    krop(2).innerHTML = mapper + pl(esc(err.message), 'Læg Uniconta Totalbackup-ZIP (og evt. ZIP med fysiske bilag) i input-mappen. Tryk derefter "Kontrollér igen".', aabnKnap('input', 'Åbn input-mappen') + '<button id="igen2">Kontrollér igen</button>');
    document.getElementById('igen2').onclick = e => { e.stopPropagation(); koerAlt(); };
    saet(2, 'err', 'input mangler'); return false;
  }
}
function bindKunde() {
  const k = document.getElementById('gemKunde'); if (!k) return;
  k.onclick = async (e) => {
    e.stopPropagation(); k.disabled = true;
    try { await api('/api/aftale/' + NR + '/kunde', {kundenr: document.getElementById('kundenr').value}); location.reload(); }
    catch (err) { besked(document.getElementById('kundeMsg'), esc(err.message), 'err'); k.disabled = false; }
  };
}

// 3. MappingKilde (filen) – momskoderne udfyldes, når kontrollen (trin 4) har hentet e-conomics koder
// v0.9.6: MappingKilde er en del af analysen (trin 4). Viser status og evt. fejl fra seneste analyse.
let ANALYSE = null;
function mappingPunkt() {
  const a = ANALYSE && ANALYSE.mapping;
  if (a && !a.ok) return { st: 'err', html: pl(esc(a.fejl).replace(/\\n/g, '<br>'), goerTekst(a), aabnKnap('mappingkilde', 'Åbn MappingKilde') + (a.log ? aabnKnap('sti', 'Åbn loggen', a.log) : '')) };
  if (!START.mappingKilde) return { st: 'warn', html: pl('Aftalen har ingen MappingKilde endnu.', 'Tryk &quot;Kør analyse&quot;. Convert opretter og udfylder den fra Uniconta-backuppen.', '', true) };
  if (START.mappingTom) return { st: 'warn', html: pl('MappingKilde er tom (oprettet fra skabelonen).', 'Tryk &quot;Kør analyse&quot;, så udfyldes de tomme felter fra Uniconta-backuppen. Du kan også udfylde den selv i Excel.', aabnKnap('mappingkilde', 'Åbn MappingKilde'), true) };
  return { st: 'ok', html: (a && a.ok ? 'Udfyldt fra Uniconta ved seneste analyse (kun tomme felter). ' : 'Findes i aftalemappen. ') + '<span class="row" style="display:inline-flex">' + aabnKnap('mappingkilde', 'Åbn MappingKilde') + '</span>' };
}
let MOMS = { st: 'ok', kort: '' };
function trin3moms(r) {
  const el = document.getElementById('momsValg'); if (!el) return;
  const brugt = r.moms.filter(v => v.linjer > 0 || v.nyeKonti > 0);
  if (!brugt.length) { el.innerHTML = '<span class="small">Ingen momskoder på posterne.</span>'; MOMS = { st: 'ok', kort: '' }; saet4(); return; }
  const koder = r.economicMomskoder || [];
  const aktivK = (KONV.konverteringer || []).find(x => x.id === KONV.aktiv), brutto = aktivK?.moms === 'gross';
  // Netto: momskoder på posterne er ikke et krav – kun på konti, der skal oprettes. Brutto: alle momskoder på posterne skal være valgt.
  const mangler = brugt.filter(v => v.linjer > 0 && brutto ? v.brutto !== 'ok' : v.nyeKonti > 0 ? !v.ok : false);
  const valgListe = v => { const forslag = v.bruttoMapping || (koder.some(k => k.kode === v.uniconta) ? v.uniconta : ''); return '<select data-moms="' + esc(v.uniconta) + '"><option value="">– vælg –</option>' + koder.map(k => '<option value="' + esc(k.kode) + '"' + (k.kode === forslag ? ' selected' : '') + '>' + esc(k.kode) + (k.navn ? ' – ' + esc(k.navn) : '') + '</option>').join('') + '</select>'; };
  let h = '<b>Momskoder</b> <span class="small">– ' + (brutto ? 'konverteringen er <b>brutto</b>, så alle momskoder på posterne skal være valgt.' : 'konverteringen er <b>netto</b>, så momskoderne er kun nødvendige for konti, der skal oprettes. Du kan vælge dem nu til en senere brutto-konvertering.') + '</span>';
  h += '<table style="margin-top:6px"><tr><th>Uniconta</th><th>Poster</th><th>Gemt i MappingKilde</th><th>e-conomic-momskode</th></tr>' + brugt.map(v => '<tr><td><b>' + esc(v.uniconta) + '</b></td><td>' + v.linjer + (v.nyeKonti ? ' <span class="small">+ ' + v.nyeKonti + ' konto(er), der skal oprettes</span>' : '') + '</td><td>' + (v.brutto === 'ok' || (!v.linjer && v.ok) ? '<span class="ok">' + esc(v.bruttoMapping) + '</span>' : v.brutto === 'ugyldig' ? '<span class="err">' + esc(v.bruttoMapping) + ' findes ikke</span>' : '<span class="warn">ikke valgt</span>') + '</td><td>' + valgListe(v) + '</td></tr>').join('') + '</table>';
  if (mangler.length) h += pl(mangler.length + ' momskode(r) er ikke valgt: ' + mangler.map(v => esc(v.uniconta)).join(', ') + '.', 'Vælg e-conomic-momskoden for hver linje og tryk "Gem momskoder". Forslaget er samme kode, hvis den findes i e-conomic – kontrollér det.', '<button id="gemMoms">Gem momskoder i MappingKilde</button>', !brutto && !mangler.some(v => v.nyeKonti > 0 && !v.ok));
  else h += '<div class="row" style="margin-top:8px"><button class="sec" id="gemMoms">Gem ændrede momskoder</button></div>';
  h += '<div id="momsMsg"></div>';
  el.innerHTML = h;
  document.getElementById('gemMoms').onclick = async (e) => {
    e.stopPropagation(); const k = e.target; k.disabled = true; const m = document.getElementById('momsMsg');
    const valg = {}; document.querySelectorAll('[data-moms]').forEach(s => { if (s.value) valg[s.dataset.moms] = s.value; });
    besked(m, '⏳ Gemmer i MappingKilde via Excel … Luk MappingKilde i Excel, hvis den er åben.');
    try {
      const g = await api('/api/aftale/' + NR + '/moms-valg', {valg});
      if (!g.ok) { besked(m, pl(esc(g.fejl).replace(/\\n/g, '<br>'), goerTekst(g), aabnKnap('sti', 'Åbn loggen', g.log)), ''); k.disabled = false; return; }
      koerAlt();
    } catch (err) { besked(m, esc(err.message), 'err'); k.disabled = false; }
  };
  MOMS = { st: mangler.length ? (brutto ? 'err' : 'warn') : 'ok', kort: mangler.length ? 'momskoder mangler' + (brutto ? ' (brutto)' : '') : '' };
  saet4();
}

// 4. Klar i e-conomic
// v0.9.6: trin 4 = Analyse. Ved sideindlæsning køres den hurtige kontrol mod e-conomic (læser kun) og seneste importfiler vises.
// "Kør analyse" kører hele forberedelsen på én gang: MappingKilde, kontrol og EconAgents dashboard (Dashboard.xlsx + CSV-filer).
async function trin4(fast) {
  saet(4, 'vent');
  try {
    const r = fast || await api('/api/aftale/' + NR + '/kontrol', {});
    if (r && r.ok === false && !r.fund) throw new Error(r.fejl || 'Kontrollen fejlede.');
    const linjer = []; let vaerst = 'ok';
    const punkt = (st, titel, tekst) => { linjer.push('<div class="punkt s-' + st + '"><div>' + IKON[st] + ' <b>' + titel + '</b></div><div class="pTekst">' + tekst + '</div></div>'); if (st === 'err' || (st === 'warn' && vaerst === 'ok')) vaerst = st; };
    // MappingKilde
    const mp = mappingPunkt(); punkt(mp.st, 'MappingKilde', mp.html);
    // Regnskabsår
    const aarListe = r.regnskabsaar.length ? r.regnskabsaar.map(y => esc(y.navn) + ' (' + esc(y.fra) + ' – ' + esc(y.til) + ')').join(', ') : 'ingen';
    if (r.regnskabsaarMangler) punkt('err', 'Regnskabsår', pl('Bogføringsdatoer fra ' + esc(r.regnskabsaarMangler.fra) + ' til ' + esc(r.regnskabsaarMangler.til) + ' er ikke dækket af et regnskabsår (' + r.regnskabsaarMangler.antal + ' datoer). Regnskabsår i e-conomic: ' + aarListe + '.', 'Opret de manglende regnskabsår i e-conomic, så de dækker perioden. Tryk derefter "Kontrollér igen".'));
    else punkt('ok', 'Regnskabsår', aarListe + (r.periode ? ' <span class="small">(kontrolleret for perioden i trin 3: ' + r.kilde.poster + ' af ' + r.periode.posterIAlt + ' poster' + (r.primoUdeladt ? '; ' + r.primoUdeladt + ' primoposteringer (bogføringsnr. 0) springes over som i motoren' : '') + ')</span>' : r.primoUdeladt ? ' <span class="small">(' + r.primoUdeladt + ' primoposteringer (bogføringsnr. 0) springes over som i motoren)</span>' : ''));
    // Konti
    const kontiStop = r.fund.filter(f => f.omraade === 'Konti');
    if (r.konti.mangler.length || kontiStop.length) {
      const tabel = r.konti.mangler.length ? '<table style="margin-top:6px"><tr><th>Uniconta</th><th>e-conomic</th><th>Navn</th><th>Moms</th></tr>' + r.konti.mangler.slice(0, 50).map(k => '<tr><td>' + esc(k.uniconta) + '</td><td>' + esc(k.economic) + (k.mappet ? ' <span class="small">(mappet)</span>' : '') + '</td><td>' + esc(k.navn) + '</td><td>' + esc(k.moms) + '</td></tr>').join('') + '</table>' : '';
      punkt('err', 'Konti', pl(kontiStop.map(f => esc(f.tekst)).join(' '), 'Tryk &quot;Lav importfiler til e-conomic&quot; og importér kontoplan-filen i e-conomic. Eller skriv den e-conomic-konto, de skal bogføres på, i MappingKilde (fanen Konti, kolonnen EconomicKonto). Tryk derefter &quot;Kontrollér igen&quot;.', '<button type="button" class="lavImport">Lav importfiler til e-conomic</button>' + aabnKnap('mappingkilde', 'Åbn MappingKilde')) + tabel);
    } else punkt('ok', 'Konti', 'Alle ' + r.kilde.kontiValgt + ' konti (heraf ' + r.kilde.kontiMedBevaegelse + ' med bevægelser) findes i e-conomic.');
    // Momskoder på nye konti (altid nødvendigt)
    const momsStop = r.fund.filter(f => f.omraade === 'Moms' && f.niveau === 'STOP');
    if (momsStop.length) punkt('err', 'Momskoder på konti, der skal oprettes', pl(momsStop.map(f => esc(f.tekst)).join(' '), 'Vælg momskoden under Momskoder nedenfor, eller opret den i e-conomic.'));
    // Kassekladde
    const k = r.kladde;
    if (k.antal !== 1) punkt('err', 'Kassekladde', pl('Kassekladden \\'' + esc(k.navn) + '\\' findes ' + k.antal + ' gange i e-conomic (skal findes præcis én gang).', k.antal === 0 ? 'Opret en kassekladde med navnet \\'' + esc(k.navn) + '\\' i e-conomic.' : 'Omdøb, så kun én kladde hedder \\'' + esc(k.navn) + '\\'.'));
    else if (k.linjer) punkt('warn', 'Kassekladde', pl('\\'' + esc(k.navn) + '\\' (nr. ' + esc(k.nummer) + ') indeholder ' + k.linjer + ' linjer. En import kræver en tom kladde.', 'Hvis linjerne er en tidligere import, så kør Efterkontrol under Værktøjer og bogfør dem i e-conomic, før næste import.', '', true));
    else punkt('ok', 'Kassekladde', '\\'' + esc(k.navn) + '\\' (nr. ' + esc(k.nummer) + ') er tom.');
    // Kunder og leverandører
    krop(4).innerHTML = analyseHoved() + linjer.join('') + '<div id="stamdataPunkt"></div><div id="momsValg" style="margin-top:10px"></div><div class="row" style="margin-top:10px"><button class="sec" id="igen4">Kontrollér igen (hurtig, uden Excel)</button>' + aabnKnap('sti', 'Åbn kontrolrapporten', r.logFil) + '</div>';
    document.getElementById('igen4').onclick = e => { e.stopPropagation(); koerAlt(); };
    bindAnalyse();
    TRIN4 = { fejl: linjer.filter(l => l.includes('punkt s-err')).length, vaerst };
    let seneste = ANALYSE ? ANALYSE.stamdata : null;
    if (!seneste) { try { seneste = await api('/api/aftale/' + NR + '/stamdata-seneste', {}); } catch {} if (seneste && seneste.ingen) seneste = null; }
    visStamdata(seneste);
    trin3moms(r);
  } catch (err) {
    krop(4).innerHTML = analyseHoved() + pl(esc(err.message), 'Ret fejlen og tryk "Kør analyse" eller "Kontrollér igen".', '<button class="sec" id="igen4">Kontrollér igen</button>');
    document.getElementById('igen4').onclick = e => { e.stopPropagation(); koerAlt(); }; bindAnalyse();
    saet(4, 'err', 'kontrollen kunne ikke køre');
  }
}

let TRIN4 = { fejl: 0, vaerst: 'ok' }, STAM = { fejl: false, ukendt: true };
function saet4(stamFejl, stamUkendt) {
  if (stamFejl !== undefined) STAM = { fejl: Boolean(stamFejl), ukendt: Boolean(stamUkendt) };
  const fejl = TRIN4.fejl + (STAM.fejl ? 1 : 0) + (MOMS.st === 'err' ? 1 : 0);
  const st = fejl ? 'err' : (TRIN4.vaerst === 'warn' || STAM.ukendt || MOMS.st === 'warn') ? 'warn' : 'ok';
  saet(4, st, fejl ? fejl + ' område(r) skal rettes' : STAM.ukendt ? 'kør analysen for at lave importfilerne' : MOMS.st === 'warn' ? MOMS.kort : TRIN4.vaerst === 'warn' ? 'bør tjekkes' : 'klar til prøvekonvertering');
}
// Analyse: ét tryk – MappingKilde, kontrol og importfiler (Excel; kan tage nogle minutter)
function analyseHoved() {
  const a = ANALYSE;
  return '<div class="pl gul" style="margin-bottom:10px"><div><b>Analyse</b> – ét tryk gennemgår alt, uden at skrive i e-conomic: MappingKilde udfyldes (kun tomme felter), aftalen kontrolleres mod e-conomic for perioden i trin 3, og der laves <b>Dashboard.xlsx</b> med fejl og mangler og <b>CSV-filer</b> til de konti, kunder og leverandører, du skal importere i e-conomic. Fejl i ét område stopper ikke resten.</div>' +
    '<div class="row" style="margin-top:8px"><button id="analyseKnap">' + (a ? 'Analysér igen' : 'Kør analyse') + '</button>' + (a ? '<span class="small">Seneste analyse tog ' + esc(a.varighedSek) + ' sek.</span>' : '<span class="small">Bruger Excel og kan tage nogle minutter. Luk MappingKilde i Excel først.</span>') + '</div><div id="analyseMsg"></div></div>';
}
function bindAnalyse() {
  const k = document.getElementById('analyseKnap'); if (!k) return;
  k.onclick = async (e) => {
    e.stopPropagation(); k.disabled = true; besked(document.getElementById('analyseMsg'), '⏳ Analyserer: MappingKilde, kontrol mod e-conomic og importfiler (Excel) … kan tage nogle minutter.');
    try {
      const r = await api('/api/aftale/' + NR + '/analyse', {});
      ANALYSE = r;
      if (r.mapping && r.mapping.ok) { START.mappingKilde = true; START.mappingTom = false; }
      if (r.stamdata && !r.stamdata.ok && r.mapping && !r.mapping.ok && r.stamdata.fejlFuld && r.stamdata.fejlFuld === r.mapping.fejlFuld) r.stamdata = { ...r.stamdata, fejl: 'Samme årsag som under MappingKilde ovenfor: ' + r.stamdata.fejl, goer: r.mapping.goer || r.stamdata.goer };
      await trin4(r.kontrol && r.kontrol.fund ? r.kontrol : null);
    } catch (err) { besked(document.getElementById('analyseMsg'), esc(err.message), 'err'); k.disabled = false; }
  };
}
// Kunder, leverandører, konti og betalingsbetingelser (EconAgents dashboard). Kører kun på knaptryk (Excel, kan tage minutter).
function visStamdata(r) {
  const el = document.getElementById('stamdataPunkt'); if (!el) return;
  // v0.9.5: knappen laver importfilerne (konti, kunder, leverandører, kontakter) – navnet siger nu det
  const knap = '<button id="stamKnap">' + (r ? 'Lav importfilerne igen' : 'Lav importfiler til e-conomic') + '</button>';
  const hoved = (st, tekst) => '<div class="punkt s-' + st + '"><div>' + IKON[st] + ' <b>Importfiler til e-conomic: konti, kunder, leverandører og betalingsbetingelser</b></div><div class="pTekst">' + tekst + '</div></div>';
  if (!r) { el.innerHTML = hoved('warn', pl('Ikke lavet endnu. Convert sammenligner med e-conomic (EconAgents dashboard) og laver CSV-filer til det, der mangler: konti, kunder og leverandører (kunder og leverandører kun, når omfanget i trin 3 omfatter dem). Den bruger Excel og kan tage et par minutter.', 'Tryk på knappen, og importér filerne i e-conomic.', knap, true)) + '<div id="stamMsg"></div>'; bindStam(); saet4(false, true); return; }
  if (!r.ok) { el.innerHTML = hoved('err', pl(esc(r.fejl).replace(/\\n/g, '<br>'), goerTekst(r), knap + aabnKnap('sti', 'Åbn loggen', r.log))) + '<div id="stamMsg"></div>'; bindStam(); saet4(true); return; }
  const tid = String(r.korsel || '').replace('T', ' ').slice(0, 16);
  const tabel = (rows, felter, navne) => rows.length ? '<table style="margin-top:6px"><tr>' + navne.map(n => '<th>' + n + '</th>').join('') + '</tr>' + rows.map(x => '<tr>' + felter.map(f => '<td>' + esc(x[f]) + '</td>').join('') + '</tr>').join('') + '</table>' : '';
  const fil = navn => (r.filer || []).find(f => f.navn.startsWith(navn));
  const filKnap = f => f ? kopiKnap(f.sti) + visKnap(f.sti) : '';
  const dele = [];
  const sd = r.stamdata || {};
  const sider = Array.isArray(r.sider) ? r.sider : ['Debitor', 'Kreditor'];
  const part = (titel, liste, tal, filnavn, gruppetekst, side) => {
    if (!sider.includes(side)) return '<div class="small">– ' + titel + ': ikke relevant ved ' + esc(r.omfang === 'finance' ? 'Kun finans' : 'det valgte omfang') + ' (kontrolleres ikke).</div>';
    if (!liste.length) return '<div class="small">✅ ' + titel + ': alle findes i e-conomic med rigtig gruppe og betalingsbetingelse.</div>';
    const f = fil(filnavn);
    const mangler = liste.filter(x => x.Status === 'MANGLER').length;
    return pl(liste.length + ' ' + titel.toLowerCase() + ' skal rettes' + (mangler ? ' – heraf ' + mangler + ' mangler i e-conomic (' + (tal?.ready || 0) + ' klar i importfil' + (tal?.review ? ', ' + tal.review + ' kræver kontrol af ' + gruppetekst : '') + ')' : '') + '.',
      (f ? 'Importér filen ' + esc(f.navn) + ' i e-conomic. ' : '') + (tal?.review ? 'Opret de ' + tal.review + ', der ikke er med i filen, manuelt. ' : '') + 'Linjer med "FORKERT GRUPPE" eller betalingsbetingelse rettes på kunden/leverandøren i e-conomic. Tryk derefter "Kontrollér igen".',
      filKnap(f)) + tabel(liste, ['UnicontaNr', 'EconomicNr', 'Navn', 'Status', 'Handling'], ['Uniconta', 'e-conomic', 'Navn', 'Status', 'Handling']);
  };
  dele.push(part('Leverandører', r.lister.kreditorer, sd.leverandoerer, 'EconAgent-leverandoerer-import', 'gruppe, momszone eller betalingsbetingelse', 'Kreditor'));
  dele.push(part('Kunder', r.lister.debitorer, sd.kunder, 'EconAgent-kunder-import', 'gruppe, momszone eller betalingsbetingelse', 'Debitor'));
  if (r.lister.betaling.length) dele.push(pl(r.lister.betaling.length + ' betalingsbetingelse(r) fra Uniconta har ingen sikker modpart i e-conomic.', 'Opret betalingsbetingelsen i e-conomic, eller skriv e-conomic-nummeret i MappingKilde (fanen Betaling, kolonnen EconomicNr).', aabnKnap('mappingkilde', 'Åbn MappingKilde')) + tabel(r.lister.betaling, ['UnicontaNr', 'UnicontaNavn', 'Forslag', 'Status'], ['Uniconta', 'Navn', 'Forslag i e-conomic', 'Status']));
  if (sd.konti && sd.konti.missing) { const f = fil('EconAgent-kontoplan-import'); dele.push(pl(sd.konti.missing + ' konti mangler i e-conomic (' + sd.konti.ready + ' klar i importfil).', (f ? 'Importér ' + esc(f.navn) + ' i e-conomic' : 'Opret kontiene i e-conomic') + ', eller map dem i MappingKilde (fanen Konti).', filKnap(f) + filKnap(fil('EconAgent-sumkonti-import')))); }
  const kendt = /debitorer|kreditorer|betalingsbetingelse|finanskonti|regnskabsår|kassekladde|Kontoplan/i;
  const andre = (r.blokeringer || []).filter(b => !kendt.test(b));
  if (andre.length) dele.push(pl(andre.map(esc).join('<br>'), 'Se fanen Dashboard i Dashboard.xlsx for detaljer.', ''));
  const fejl = (r.lister.kreditorer.length + r.lister.debitorer.length + r.lister.betaling.length + (sd.konti?.missing || 0) + andre.length) > 0;
  const filer = (r.filer || []).map(f => filLinje(f.navn, f.sti, f.beskrivelse)).join('');
  el.innerHTML = hoved(fejl ? 'err' : 'ok', '<div class="small">Kontrolleret ' + esc(tid) + ' · ' + (r.lister.antal.kreditorer) + ' leverandører og ' + (r.lister.antal.debitorer) + ' kunder i Uniconta' + (r.arkiveret ? ' · tidligere filer flyttet til arkiv' : '') + '</div>' + dele.join('') +
    (filer ? '<div style="margin-top:10px"><b>Filer til e-conomic</b> <span class="small">– tryk "Kopiér sti" og indsæt stien i feltet Filnavn, når e-conomic beder om filen</span>' + filer + '</div>' : '') +
    '<div class="row" style="margin-top:8px">' + knap + (r.mappeOutput ? aabnKnap('sti', 'Åbn mappen med filerne', r.mappeOutput) : '') + '</div>') + '<div id="stamMsg"></div>';
  bindStam(); saet4(fejl);
}
// "Lav importfiler til e-conomic" i boksen Konti bruger samme knap som afsnittet nedenfor
document.addEventListener('click', e => { const b = e.target.closest('button.lavImport'); if (!b) return; e.stopPropagation(); const k = document.getElementById('stamKnap'); if (k) { k.scrollIntoView({behavior: 'smooth', block: 'center'}); k.click(); } });
function bindStam() {
  const k = document.getElementById('stamKnap'); if (!k) return;
  k.onclick = async (e) => {
    e.stopPropagation(); k.disabled = true; besked(document.getElementById('stamMsg'), '⏳ Kontrollerer mod e-conomic og laver importfiler (Excel) … kan tage et par minutter.');
    try { visStamdata(await api('/api/aftale/' + NR + '/stamdata', {})); }
    catch (err) { besked(document.getElementById('stamMsg'), esc(err.message), 'err'); k.disabled = false; }
  };
}

// Trin 3: konvertering – periode, moms og omfang vælges én gang og bruges af prøvekonvertering, import og bilag (v0.8.0)
let KONV = { konverteringer: [], aktiv: null };
// v0.9.9: Nulstil import (Værktøjer)
function tbFyld() {
  const sel = document.getElementById('tbKonv'); if (!sel) return;
  const imp = (KONV.konverteringer || []).filter(k => k.status && k.status.import);
  sel.innerHTML = '<option value="">' + (imp.length ? 'Vælg importeret konvertering …' : 'Ingen importerede konverteringer') + '</option>' + imp.map(k => '<option value="' + esc(k.id) + '">' + esc(k.navn) + ' – importeret ' + esc(String(k.status.import.tid || '').slice(0, 10)) + (k.status.import.linjer ? ' (' + esc(k.status.import.linjer) + ' linjer)' : '') + '</option>').join('');
}
document.addEventListener('click', async e => {
  const b = e.target.closest('#tbKontrol, #tbUdfoer'); if (!b) return;
  const msg = document.getElementById('tbMsg'), id = document.getElementById('tbKonv').value;
  if (!id) { besked(msg, 'Vælg en importeret konvertering.', 'err'); return; }
  b.disabled = true;
  try {
    if (b.id === 'tbKontrol') {
      besked(msg, '⏳ Læser kassekladder og bogførte posteringer i e-conomic …');
      const r = await api('/api/aftale/' + NR + '/tilbagekald/forbered', {id});
      const p = 'Periode ' + esc(r.periode.from) + ' – ' + esc(r.periode.to || 'sidste dato') + ': ' + r.grupper + ' bilagsgrupper (' + r.linjer + ' linjer). Kladder: ' + r.kladder.map(k => esc(k.navn) + ' (' + k.linjer + ')').join(', ') + '.';
      if (!r.ok) besked(msg, pl(p + '<ul>' + r.problemer.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>', 'Ret forholdene i e-conomic (slet periodens linjer i kladden), og tryk &quot;Kontrollér&quot; igen. Intet er ændret.'), '');
      else { window.TBPLAN = r.planHash; besked(msg, '<div class="pl gul"><b>Klar til at nulstille.</b> ' + p + '<div class="row" style="margin-top:8px"><input type="text" id="tbBekr" placeholder="Skriv aftalenummeret" style="width:200px"><button id="tbUdfoer">Nulstil import</button></div></div>'); }
    } else {
      const r = await api('/api/aftale/' + NR + '/tilbagekald/udfoer', {id, planHash: window.TBPLAN, bekraeftelse: document.getElementById('tbBekr').value});
      besked(msg, '✅ Importen er nulstillet: ' + r.grupper + ' bilagsgrupper (' + r.linjer + ' linjer) er tilbagekaldt i ImportHistorik. Konverteringen er låst op. Siden opdateres …', 'ok');
      setTimeout(() => location.reload(), 2500);
    }
  } catch (err) { besked(msg, esc(err.message), 'err'); }
  b.disabled = false;
});
const OMFANG_TEKST = ${JSON.stringify(OMFANG)};
const dkDato = iso => iso ? iso.slice(8, 10) + '-' + iso.slice(5, 7) + '-' + iso.slice(0, 4) : '';
const periodeTekst = k => (k.fra || k.til) ? (dkDato(k.fra) || 'første dato') + ' – ' + (dkDato(k.til) || 'sidste dato') : 'hele filen';
const momsTekst = m => m === 'gross' ? 'Brutto' : 'Netto';
function konvStatus(k) {
  const st = k.status || {}, d = [];
  if (st.import) d.push('importeret ' + (st.import.linjer ?? '?') + ' linjer ' + dkDato(String(st.import.tid || '').slice(0, 10)));
  if (st.bilag) d.push(st.bilag.lagtPaa + ' bilag lagt på' + (st.bilag.kontrol ? ', ' + st.bilag.kontrol + ' til kontrol' : ''));
  if (!st.import && st.proeve) d.push('prøvekørt ' + (st.proeve.ok ? 'OK' : 'med bemærkninger'));
  return d.join(' · ') || 'ikke kørt endnu';
}
function visKonvLinjer() {
  const k = KONV.konverteringer.find(x => x.id === KONV.aktiv);
  document.querySelectorAll('.kvlinje').forEach(el => {
    el.innerHTML = k ? '<div class="kv"><b>Konvertering: ' + esc(k.navn) + '</b> · ' + esc(periodeTekst(k)) + ' · ' + momsTekst(k.moms) + ' · ' + esc(OMFANG_TEKST[k.omfang] || k.omfang) + (k.laast ? ' · <span class="small">låst (importeret)</span>' : '') + ' <a href="#tk" class="small">skift i trin 3</a></div>'
      : '<div class="pl gul"><b>Vælg først periode og moms i trin 3.</b></div>';
  });
  for (const id of ['pkKnap', 'imForbered', 'biForbered']) document.getElementById(id).disabled = !k;
}
function konvForm(k) {
  const aar = INPUT ? Object.keys(INPUT.finans.pr_aar || {}).sort() : [];
  const v = k || { fra: '', til: '', moms: 'net', omfang: 'full' };
  const valgtAar = aar.find(y => v.fra === y + '-01-01' && v.til === y + '-12-31');
  return '<div class="konvForm" style="margin-top:10px"><table>' +
    '<tr><td style="width:120px">Periode</td><td><div class="row">' + aar.map(y => '<button type="button" class="sec periode' + (y === valgtAar ? ' valgt' : '') + '" data-fra="' + y + '-01-01" data-til="' + y + '-12-31">' + y + ' <span class="small">(' + INPUT.finans.pr_aar[y] + ' poster)</span></button>').join('') +
    '<button type="button" class="sec periode' + (k && !v.fra && !v.til ? ' valgt' : '') + '" data-fra="" data-til="">Hele filen</button><button type="button" class="sec periode' + (k && !valgtAar && (v.fra || v.til) ? ' valgt' : '') + '" data-anden="1">Anden periode</button></div>' +
    '<div class="row anden" style="margin-top:6px;' + (k && !valgtAar && (v.fra || v.til) ? '' : 'display:none') + '"><input type="text" id="kfFra" value="' + esc(dkDato(v.fra)) + '" placeholder="fra, fx 010525" style="max-width:150px"><span class="small" id="kfFraTekst"></span><input type="text" id="kfTil" value="' + esc(dkDato(v.til)) + '" placeholder="til, fx 300426" style="max-width:150px"><span class="small" id="kfTilTekst"></span></div></td></tr>' +
    '<tr><td>Moms</td><td><label><input type="radio" name="kfMoms" value="net"' + (v.moms !== 'gross' ? ' checked' : '') + '> Netto</label> &nbsp; <label><input type="radio" name="kfMoms" value="gross"' + (v.moms === 'gross' ? ' checked' : '') + '> Brutto (momskoder i kladden)</label></td></tr>' +
    '<tr><td>Omfang</td><td><select id="kfOmfang" style="max-width:320px">' + Object.entries(OMFANG_TEKST).map(([o, t]) => '<option value="' + esc(o) + '"' + (o === v.omfang ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select></td></tr></table>' +
    '<div class="row" style="margin-top:8px"><button id="kfGem" data-id="' + esc(k ? k.id : '') + '">' + (k ? 'Gem ændringer' : 'Gem konvertering') + '</button>' + (KONV.aktiv ? '<button type="button" class="sec" id="kfFortryd">Fortryd</button>' : '') + '</div><div id="kfMsg"></div></div>';
}
function bindKonvForm() {
  const f = krop('k').querySelector('.konvForm'); if (!f) return;
  let periode = null;
  const valgt = f.querySelector('.periode.valgt'); if (valgt && !valgt.dataset.anden) periode = {fra: valgt.dataset.fra, til: valgt.dataset.til};
  const tjF = datoFelt('kfFra'), tjT = datoFelt('kfTil');
  f.querySelectorAll('.periode').forEach(b => b.onclick = e => {
    e.stopPropagation(); f.querySelectorAll('.periode').forEach(x => x.classList.remove('valgt')); b.classList.add('valgt');
    f.querySelector('.anden').style.display = b.dataset.anden ? '' : 'none';
    periode = b.dataset.anden ? 'anden' : {fra: b.dataset.fra, til: b.dataset.til};
  });
  const fortryd = document.getElementById('kfFortryd'); if (fortryd) fortryd.onclick = e => { e.stopPropagation(); trinKonv(); };
  document.getElementById('kfGem').onclick = async e => {
    e.stopPropagation(); const m = document.getElementById('kfMsg');
    if (!periode) { besked(m, 'Vælg en periode.', 'err'); return; }
    let fra = '', til = '';
    if (periode === 'anden') { if (!tjF() || !tjT()) { besked(m, 'Ret datoen.', 'err'); return; } fra = document.getElementById('kfFra').value; til = document.getElementById('kfTil').value; if (!fra && !til) { besked(m, 'Skriv en fra- og/eller til-dato.', 'err'); return; } }
    else { fra = periode.fra; til = periode.til; }
    try {
      await api('/api/aftale/' + NR + '/konverteringer', {handling: 'gem', id: e.target.dataset.id || null, fra, til, moms: f.querySelector('[name=kfMoms]:checked').value, omfang: document.getElementById('kfOmfang').value});
      koerAlt();
    } catch (err) { besked(m, esc(err.message), 'err'); }
  };
}
async function trinKonv() {
  saet('k', 'vent');
  try { KONV = await api('/api/aftale/' + NR + '/konverteringer', {}); tbFyld(); }
  catch (err) { krop('k').innerHTML = pl(esc(err.message), 'Ret fejlen og genindlæs siden.'); saet('k', 'err', 'kunne ikke læses'); visKonvLinjer(); return false; }
  const k = KONV.konverteringer.find(x => x.id === KONV.aktiv);
  visKonvLinjer();
  if (!k) {
    krop('k').innerHTML = pl('Der er ikke valgt en konvertering for aftalen.', 'Vælg periode og moms herunder og tryk "Gem konvertering". Valget bruges af prøvekonvertering, import og bilag – du skal ikke taste datoer igen.', '', true) + konvForm(null);
    bindKonvForm(); saet('k', 'err', 'vælg periode og moms'); return false;
  }
  const andre = KONV.konverteringer.filter(x => x.id !== k.id);
  krop('k').innerHTML = '<table><tr><td style="width:160px">Konvertering</td><td><b>' + esc(k.navn) + '</b>' + (k.laast ? ' <span class="small">· låst, fordi den er importeret</span>' : '') + '</td></tr>' +
    '<tr><td>Periode</td><td>' + esc(periodeTekst(k)) + '</td></tr><tr><td>Moms</td><td>' + momsTekst(k.moms) + '</td></tr><tr><td>Omfang</td><td>' + esc(OMFANG_TEKST[k.omfang] || k.omfang) + '</td></tr>' +
    '<tr><td>Status</td><td>' + esc(konvStatus(k)) + '</td></tr></table>' +
    '<div class="row" style="margin-top:8px"><button class="sec" id="kNy">Ny konvertering</button>' + (k.laast ? '' : '<button class="sec" id="kRet">Ret</button>') + '</div>' +
    (andre.length ? '<div style="margin-top:10px"><b>Andre konverteringer</b><table style="margin-top:4px">' + andre.map(x => '<tr><td>' + esc(x.navn) + '</td><td class="small">' + esc(periodeTekst(x)) + '</td><td class="small">' + esc(konvStatus(x)) + '</td><td style="text-align:right"><button class="sec" data-kvaelg="' + esc(x.id) + '">Vælg</button></td></tr>').join('') + '</table></div>' : '') +
    '<div id="kForm"></div>';
  document.getElementById('kNy').onclick = e => { e.stopPropagation(); document.getElementById('kForm').innerHTML = '<h2 style="margin-top:12px">Ny konvertering</h2>' + konvForm(null); bindKonvForm(); };
  const ret = document.getElementById('kRet'); if (ret) ret.onclick = e => { e.stopPropagation(); document.getElementById('kForm').innerHTML = konvForm(k); bindKonvForm(); };
  krop('k').querySelectorAll('[data-kvaelg]').forEach(b => b.onclick = async e => { e.stopPropagation(); try { await api('/api/aftale/' + NR + '/konverteringer', {handling: 'vaelg', id: b.dataset.kvaelg}); koerAlt(); } catch (err) { alert(err.message); } });
  saet('k', 'ok', esc(k.navn) + ' · ' + esc(konvStatus(k)));
  return true;
}

let KOERER = false;
async function koerAlt() {
  if (KOERER) return; KOERER = true;
  try {
    for (const n of [2, 'k', 4]) saet(n, 'graa');
    for (const id of ['pkKnap', 'imForbered', 'biForbered']) document.getElementById(id).disabled = true;
    if (!(await trin1())) return;
    if (!(await trin2())) return;
    await trinKonv();
    await trin4();
  } finally { KOERER = false; }
}
saet(5, 'ny'); document.getElementById('t5s').innerHTML = '<span class="small">Bruger konverteringen fra trin 3</span>';
saet(6, 'ny'); document.getElementById('t6s').innerHTML = '<span class="small">Når trin 1–4 er grønne</span>';
const mkKnap = document.getElementById('mkKnap');
if (mkKnap) mkKnap.onclick = async (e) => {
  const m = document.getElementById('diagMsg'); e.target.disabled = true;
  try { const r = await api('/api/aftale/' + NR + '/mappingkilde', {}); besked(m, 'Kopieret: ' + esc(r.kilde) + ' → ' + esc(r.maal), 'ok'); e.target.remove(); START.mappingKilde = true; koerAlt(); }
  catch (err) { besked(m, esc(err.message), 'err'); e.target.disabled = false; }
};
koerAlt();
`;

const PROEVE_SCRIPT = `
const fortolkDato = ${fortolkDato.toString()};
const MDR = ['januar','februar','marts','april','maj','juni','juli','august','september','oktober','november','december'];
function datoFelt(id) {
  const el = document.getElementById(id), tekst = document.getElementById(id + 'Tekst');
  const tjek = () => {
    const iso = fortolkDato(el.value);
    if (iso === null) { el.style.borderColor = 'var(--err)'; tekst.innerHTML = '<span class="err">Datoen kan ikke forstås</span>'; return false; }
    el.style.borderColor = '';
    if (!iso) { tekst.textContent = ''; return true; }
    const [y, mm, d] = iso.split('-');
    el.value = d + '-' + mm + '-' + y;
    tekst.textContent = Number(d) + '. ' + MDR[Number(mm) - 1] + ' ' + y;
    return true;
  };
  el.addEventListener('blur', tjek);
  el.addEventListener('keydown', ev => { if (ev.key === 'Enter') tjek(); });
  return tjek;
}
document.getElementById('pkKnap').onclick = async (e) => {
  const m = document.getElementById('pkMsg');
  if (!KONV.aktiv) { besked(m, 'Vælg en konvertering i trin 3 først.', 'err'); return; }
  e.target.disabled = true; besked(m, 'Konverterer … (kan tage et par minutter)');
  const valg = {id: KONV.aktiv};
  try {
    const r = await api('/api/aftale/' + NR + '/proeve', valg);
    if (!r.ok) { besked(m, '<b>STOP:</b> ' + esc(r.fejl).replace(/\\n/g, '<br>') + (r.goer ? '<div style="margin-top:6px"><b>Det skal du gøre:</b> ' + esc(r.goer) + '</div>' : '') + '<div class="small" style="margin-top:6px">Log: ' + esc(r.log) + '</div>', 'err'); e.target.disabled = false; return; }
    const res = r.resultat, af = r.afstemning, hi = r.historik, k = r.kilde;
    const god = af.ok && !res.blokeringer.length && !hi.forskelle && !hi.blokeringer.length && r.originaler.uroert;
    let h = '<div style="font-size:16px;margin-bottom:8px" class="' + (god ? 'ok' : 'warn') + '">' + (god ? 'PRØVEKONVERTERING OK' : 'PRØVEKONVERTERING – SE BEMÆRKNINGER') + '</div>';
    h += '<div class="small">' + esc(r.omfangTekst) + ' · ' + (r.valg.moms === 'gross' ? 'Brutto' : 'Netto') + ' · periode ' + esc(r.valg.fra || 'første dato') + ' til ' + esc(r.valg.til || 'sidste dato') + ' · ' + esc(r.input.totalbackup) + ' · ' + r.varighedSek + ' sek.</div>';
    h += '<table style="margin-top:8px">';
    h += '<tr><td style="width:200px">Kilde (Uniconta)</td><td>' + k.valgte + ' valgte linjer af ' + k.linjerIAlt + ' (' + k.aabningsposter + ' åbningsposter og ' + k.udenforPerioden + ' uden for perioden er sprunget over)</td></tr>';
    h += '<tr><td>Resultat (kladdelinjer)</td><td><b>' + res.linjer + '</b>: ' + Object.entries(res.typer).map(([t, n]) => esc(t) + ' ' + n).join(', ') + '</td></tr>';
    h += '<tr><td>Debet / kredit</td><td>' + kr(res.debet) + ' / ' + kr(res.kredit) + ' – ' + (res.balance === 0 ? '<span class="ok">balancerer</span>' : '<span class="err">difference ' + kr(res.balance) + '</span>') + '</td></tr>';
    h += '<tr><td>Afstemning pr. konto</td><td>' + (af.antalAfvigelser === 0 ? '<span class="ok">OK – ' + af.konti + ' e-conomic-konti stemmer med kilden</span>' : '<span class="err">' + af.antalAfvigelser + ' konti afviger</span>') + '</td></tr>';
    h += '<tr><td>Debitorer / kreditorer</td><td>' + res.debitorer + ' / ' + res.kreditorer + (res.reskontroUdenMatch ? ' · <span class="warn">' + res.reskontroUdenMatch + ' reskontroposter uden match</span>' : '') + '</td></tr>';
    if (res.suppleringer) h += '<tr><td>Suppleringer</td><td class="warn">' + res.suppleringer + ' bilagsgrupper</td></tr>';
    h += '<tr><td>ImportHistorik</td><td>' + (hi.fandtes ? hi.tidligereImporteretLinjer + ' linjer (' + hi.tidligereImporteretGrupper + ' bilagsgrupper) er identiske med tidligere import' + (hi.andenMomstilstandGrupper ? ', heraf ' + hi.andenMomstilstandGrupper + ' grupper i den anden momstilstand' : '') + ' · <b>' + hi.nyeLinjer + ' nye linjer</b>' + (hi.forskelle ? ' · <span class="err">' + hi.forskelle + ' forskelle</span>' : '') : '<span class="warn">Ingen ImportHistorik – alle ' + hi.nyeLinjer + ' linjer er nye</span>') + '</td></tr>';
    h += '<tr><td>Kundens filer</td><td>' + (r.originaler.uroert ? '<span class="ok">Uændrede</span>' : '<span class="err">ÆNDRET</span>') + (r.sandkasse.mappingAendret ? ' · <span class="warn">Motoren ville udfylde MappingKilde (kun gjort i kopien)</span>' : '') + '</td></tr>';
    h += '</table>';
    const bem = [...res.blokeringer, ...hi.blokeringer];
    if (bem.length) h += '<ul>' + bem.map(b => '<li class="warn">' + esc(b) + '</li>').join('') + '</ul>';
    if (af.afvigelser.length) h += '<h2 style="margin-top:10px">Afvigelser pr. konto' + (af.antalAfvigelser > af.afvigelser.length ? ' (første ' + af.afvigelser.length + ')' : '') + '</h2><table><tr><th>Konto</th><th>Kilde</th><th>Resultat</th><th>Forskel</th></tr>' + af.afvigelser.map(x => '<tr><td>' + esc(x.konto) + '</td><td>' + kr(x.kilde) + '</td><td>' + kr(x.resultat) + '</td><td class="err">' + kr(x.forskel) + '</td></tr>').join('') + '</table>';
    if (hi.forskelEksempler && hi.forskelEksempler.length) h += '<h2 style="margin-top:10px">Forskelle mod ImportHistorik (eksempler)</h2><table><tr><th>Bilag</th><th>Datoer</th><th>Årsag</th></tr>' + hi.forskelEksempler.map(x => '<tr><td>' + esc(x.voucher) + '</td><td>' + esc((x.dates || []).join(', ')) + '</td><td>' + esc(x.reason) + '</td></tr>').join('') + '</table>';
    h += '<div class="small" style="margin-top:6px">Kørsel ' + esc(r.korsel) + '. Importfilen er kun til gennemsyn – den importeres ikke.</div>' + filLinje('Importfil (gennemsyn)', r.importfilSti, 'kladdelinjerne som CSV') + filLinje('Log', r.log, '');
    besked(m, h, '');
  } catch (err) { besked(m, esc(err.message), 'err'); }
  e.target.disabled = false;
};`;

// Trin 6: import til kassekladde (v0.6.0)
const IMPORT_SCRIPT = `
const imValg = () => ({id: KONV.aktiv});
let IMPLAN = null;
function imResume(r) {
  const x = r.resume || {};
  return '<table style="margin-top:6px"><tr><td style="width:200px">Kilde</td><td>' + esc(x.kilde || '') + ' · periode ' + esc((x.periode && x.periode.from) || 'første dato') + ' til ' + esc((x.periode && x.periode.to) || 'sidste dato') + ' · ' + (x.moms === 'gross' ? 'Brutto' : 'Netto') + '</td></tr>' +
    '<tr><td>Nye kladdelinjer</td><td><b>' + (x.linjer || 0) + '</b>' + (x.typer ? ': ' + Object.entries(x.typer).map(([t, n]) => esc(t) + ' ' + n).join(', ') : '') + '</td></tr>' +
    '<tr><td>Debet / kredit</td><td>' + kr(x.debet || 0) + ' / ' + kr(x.kredit || 0) + '</td></tr>' +
    (x.tidligereImporteret ? '<tr><td>Allerede importeret</td><td>' + x.tidligereImporteret + ' linjer springes over (ImportHistorik)</td></tr>' : '') +
    (x.kladde ? '<tr><td>Kassekladde</td><td>' + esc(x.kladde.navn) + ' (nr. ' + esc(x.kladde.nummer) + '): ' + x.kladde.linjer + ' linjer nu</td></tr>' : '') + '</table>';
}
document.getElementById('imForbered').onclick = async (e) => {
  const m = document.getElementById('imMsg');
  if (!KONV.aktiv) { besked(m, 'Vælg en konvertering i trin 3 først.', 'err'); return; }
  e.target.disabled = true; IMPLAN = null; besked(m, '⏳ Forbereder import: konverterer og kontrollerer mod e-conomic … (skriver intet)');
  try {
    const r = await api('/api/aftale/' + NR + '/import-forbered', imValg());
    if (!r.ok) { besked(m, pl(esc(r.fejl).replace(/\\n/g, '<br>'), (r.goer ? esc(r.goer) : 'Ret fejlen og forbered igen.'), aabnKnap('sti', 'Åbn loggen', r.log)), ''); }
    else if (r.intetNyt) { besked(m, '✅ Alle valgte poster er allerede importeret (ImportHistorik). Der er intet nyt at importere.' + imResume(r), 'ok'); }
    else if (!r.klar) { besked(m, imResume(r) + pl('Importen kan ikke køre endnu:<ul style="margin:4px 0">' + r.blokeringer.map(b => '<li>' + esc(b) + '</li>').join('') + '</ul>', 'Ret manglerne (se trin 4 Analyse), og tryk "Forbered import" igen.', aabnKnap('sti', 'Åbn loggen', r.log)), ''); }
    else {
      IMPLAN = {plan: r.plan, id: KONV.aktiv};
      besked(m, '<div class="ok" style="font-size:16px">KLAR TIL IMPORT</div>' + imResume(r) +
        '<div class="pl gul" style="margin-top:10px"><div><span class="lbl">Bekræft</span><b>Skriv aftalenummer ' + esc(NR) + ' for at oprette ' + r.resume.linjer + ' kladdelinjer i \\'' + esc(r.resume.kladde.navn) + '\\'. Kladden bliver IKKE bogført.</b></div>' +
        '<div class="row" style="margin-top:8px"><input type="text" id="imBekraeft" placeholder="aftalenummer" style="max-width:160px" autocomplete="off"><button id="imStart" disabled>Importér</button></div>' +
        '<div class="small" style="margin-top:6px">Edge åbner på denne pc og logger ind som agentbrugeren. Beder e-conomic om en bekræftelse (2FA), skal du gøre det i Edge-vinduet.</div></div>', '');
      const inp = document.getElementById('imBekraeft'), knap = document.getElementById('imStart');
      inp.oninput = () => { knap.disabled = inp.value.trim() !== NR; };
      knap.onclick = async (ev) => {
        ev.stopPropagation(); knap.disabled = true; inp.disabled = true;
        try { await api('/api/aftale/' + NR + '/import-start', {id: IMPLAN.id, plan: IMPLAN.plan, bekraeftelse: inp.value.trim()}); folgImport(); }
        catch (err) { besked(m, esc(err.message), 'err'); }
      };
    }
  } catch (err) { besked(m, esc(err.message), 'err'); }
  e.target.disabled = false;
};
function folgImport() {
  const m = document.getElementById('imMsg'); krop(6).style.display = '';
  document.getElementById('imForbered').disabled = true;
  const t = setInterval(async () => {
    let s; try { s = await api('/api/aftale/' + NR + '/import-status', {}); } catch { return; }
    if (s.ingen) { clearInterval(t); document.getElementById('imForbered').disabled = false; return; }
    const logHtml = '<div class="log" style="max-height:260px;overflow:auto">' + esc(s.log.join('\\n')) + '</div>';
    if (s.koerer) { besked(m, '⏳ Importen kører (' + s.sek + ' sek.) – luk ikke Edge-vinduet.' + logHtml, ''); saet(6, 'vent', 'importen kører'); return; }
    clearInterval(t); document.getElementById('imForbered').disabled = false;
    const r = s.resultat || {};
    if (r.ok && r.importeret) { besked(m, '<div class="ok" style="font-size:16px">✅ IMPORT GENNEMFØRT OG VERIFICERET</div>' + imResume(r) + '<p>Alle linjer er kontrolleret via API og registreret i ImportHistorik. <b>Kladden er ikke bogført.</b> Gennemgå kladden i e-conomic.</p>' + filLinje('Log', s.logFil, '') + logHtml, ''); saet(6, 'ok', r.resume.linjer + ' linjer importeret'); }
    else if (r.ok && r.intetNyt) { besked(m, 'Intet nyt at importere.', 'ok'); saet(6, 'ok'); }
    else if (r.uafklaret) { besked(m, pl('Importen blev påbegyndt, men ikke verificeret: ' + esc(r.fejl), 'Kør IKKE importen igen. Se kladden i e-conomic, og kør "Efterkontrol af kladde" under Værktøjer. Uafklarede importforsøg kan endnu ikke afsluttes fra Convert (kommer i næste version).', aabnKnap('sti', 'Åbn loggen', s.logFil)) + logHtml, ''); saet(6, 'err', 'uafklaret importforsøg'); }
    else { besked(m, pl(esc(r.fejl || 'Ukendt fejl').replace(/\\n/g, '<br>'), 'Intet er importeret. Ret fejlen og forbered igen.', aabnKnap('sti', 'Åbn loggen', s.logFil)) + logHtml, ''); saet(6, 'err', 'import stoppet'); }
  }, 2000);
}
api('/api/aftale/' + NR + '/import-status', {}).then(s => { if (s && !s.ingen) folgImport(); }).catch(() => {});
`;

// Trin 7: bilag til kassekladden (v0.7.0)
const BILAG_SCRIPT = `
saet(7, 'ny'); document.getElementById('t7s').innerHTML = '<span class="small">Efter import – før bogføring</span>';
const BI_TEKST = {'KLAR': 'klar til at blive lagt på', 'UPLOAD OK': 'lagt på nu', 'ALLEREDE UPLOAD OK': 'lå der allerede', 'UDEN FOR PERIODE': 'uden for perioden', 'FIL UDEN MAPPING': 'fil i ZIP uden bilag i Uniconta-posterne', 'LOKALT KLAR': 'fundet lokalt'};
const BI_OK = new Set(['KLAR', 'UPLOAD OK', 'ALLEREDE UPLOAD OK', 'UDEN FOR PERIODE', 'LOKALT KLAR']);
function biResume(r) {
  const st = r.status || {};
  let h = '<table style="margin-top:6px">' + Object.entries(st).sort((a, b) => b[1] - a[1]).map(([k, n]) => '<tr><td style="width:260px">' + (BI_OK.has(k) ? '' : '⚠️ ') + esc(k) + '</td><td><b>' + n + '</b> <span class="small">' + esc(BI_TEKST[k] || 'kræver kontrol – se Bilagsrapport') + '</span></td></tr>').join('') + '</table>';
  const aaben = (r.linjer || []).filter(x => !BI_OK.has(x.status)).slice(0, 100);
  if (aaben.length) h += '<details style="margin-top:6px"><summary>' + aaben.length + ' bilag kræver kontrol</summary><table style="margin-top:6px"><tr><th>År</th><th>Bilag</th><th>Ref</th><th>Fil</th><th>Status</th><th>Bemærkning</th></tr>' + aaben.map(x => '<tr><td>' + esc(x.aar) + '</td><td>' + esc(x.bilag) + '</td><td>' + esc(x.ref) + '</td><td>' + esc(x.fil) + '</td><td>' + esc(x.status) + '</td><td class="small">' + esc(x.bemaerkning) + '</td></tr>').join('') + '</table></details>';
  if ((r.filer || []).length) h += '<div style="margin-top:8px"><b>Filer</b>' + r.filer.map(f => filLinje(f.navn, f.sti, f.beskrivelse)).join('') + '</div>';
  return h;
}
document.getElementById('biForbered').onclick = async (e) => {
  const m = document.getElementById('biMsg');
  if (!KONV.aktiv) { besked(m, 'Vælg en konvertering i trin 3 først.', 'err'); return; }
  e.target.disabled = true; besked(m, '⏳ Forbereder bilag: pakker bilags-ZIP ud og matcher til kladden … (skriver intet)');
  try {
    const r = await api('/api/aftale/' + NR + '/bilag-forbered', {id: KONV.aktiv});
    if (!r.ok) besked(m, pl(esc(r.fejl).replace(/\\n/g, '<br>'), (r.goer ? esc(r.goer) : 'Ret fejlen og forbered igen.'), aabnKnap('sti', 'Åbn loggen', r.log)), '');
    else if (!r.klar) besked(m, '<b>Ingen nye bilag at lægge på.</b>' + biResume(r), r.kode === 2 ? '' : 'ok');
    else {
      besked(m, '<div class="ok" style="font-size:16px">' + r.klar + ' BILAG ER KLAR</div>' + biResume(r) +
        '<div class="pl gul" style="margin-top:10px"><div><span class="lbl">Bekræft</span><b>Skriv aftalenummer ' + esc(NR) + ' for at lægge ' + r.klar + ' bilag på kladden. Kladden bliver IKKE bogført.</b></div>' +
        '<div class="row" style="margin-top:8px"><input type="text" id="biBekraeft" placeholder="aftalenummer" style="max-width:160px" autocomplete="off"><button id="biStart" disabled>Læg bilag på</button></div></div>', '');
      const inp = document.getElementById('biBekraeft'), knap = document.getElementById('biStart');
      inp.oninput = () => { knap.disabled = inp.value.trim() !== NR; };
      knap.onclick = async (ev) => {
        ev.stopPropagation(); knap.disabled = true; inp.disabled = true;
        try { await api('/api/aftale/' + NR + '/bilag-start', {id: KONV.aktiv, plan: r.plan, bekraeftelse: inp.value.trim()}); folgBilag(); }
        catch (err) { besked(m, esc(err.message), 'err'); }
      };
    }
  } catch (err) { besked(m, esc(err.message), 'err'); }
  e.target.disabled = false;
};
function folgBilag() {
  const m = document.getElementById('biMsg'); krop(7).style.display = '';
  document.getElementById('biForbered').disabled = true;
  const t = setInterval(async () => {
    let s; try { s = await api('/api/aftale/' + NR + '/bilag-status', {}); } catch { return; }
    if (s.ingen) { clearInterval(t); document.getElementById('biForbered').disabled = false; return; }
    const logHtml = '<div class="log" style="max-height:220px;overflow:auto">' + esc(s.log.join('\\n')) + '</div>';
    if (s.koerer) { besked(m, '⏳ Bilag lægges på (' + s.sek + ' sek.) …' + logHtml, ''); saet(7, 'vent', 'bilag lægges på'); return; }
    clearInterval(t); document.getElementById('biForbered').disabled = false;
    const r = s.resultat || {};
    const aabne = Object.entries(r.status || {}).filter(([k]) => !BI_OK.has(k)).reduce((a, [, n]) => a + n, 0);
    if (r.ok) { besked(m, '<div class="' + (aabne ? 'warn' : 'ok') + '" style="font-size:16px">' + (aabne ? '⚠️ BILAG LAGT PÅ – ' + aabne + ' KRÆVER KONTROL' : '✅ BILAG LAGT PÅ OG KONTROLLERET') + '</div>' + biResume(r) + '<p>Kladden er ikke bogført.</p>' + filLinje('Log', s.logFil, '') + logHtml, ''); saet(7, aabne ? 'warn' : 'ok', (r.status['UPLOAD OK'] || 0) + ' bilag lagt på'); }
    else { besked(m, pl(esc(r.fejl || 'Ukendt fejl').replace(/\\n/g, '<br>'), 'Se loggen. Bilag, der nåede at blive lagt på, er registreret i Bilagshistorik og sendes ikke igen.', aabnKnap('sti', 'Åbn loggen', s.logFil)) + logHtml, ''); saet(7, 'err', 'stoppet'); }
  }, 2000);
}
api('/api/aftale/' + NR + '/bilag-status', {}).then(s => { if (s && !s.ingen) folgBilag(); }).catch(() => {});
`;

const DIAGNOSE_SCRIPT = `
const ihKnap = document.getElementById('ihKnap');
if (ihKnap) ihKnap.onclick = async (e) => {
  const m = document.getElementById('diagMsg'); e.target.disabled = true;
  try { const r = await api('/api/aftale/' + NR + '/importhistorik', {}); document.getElementById('ihStatus').innerHTML = '<span class="ok">Kopieret fra EconAgent</span>'; besked(m, 'Kopieret: ' + esc(r.kilde) + ' (' + r.importer + ' importer, ' + r.grupper + ' bilagsgrupper' + (r.uafklaret ? ', uafklaret forsøg' : '') + ')', 'ok'); e.target.remove(); }
  catch (err) { besked(m, esc(err.message), 'err'); e.target.disabled = false; }
};
document.getElementById('efterKnap').onclick = async (e) => {
  const m = document.getElementById('diagMsg'); e.target.disabled = true; besked(m, 'Efterkontrol mod e-conomic …');
  try {
    const r = await api('/api/aftale/' + NR + '/efterkontrol', {});
    let h = '<div style="font-size:16px" class="' + (r.ok ? 'ok' : 'err') + '">' + (r.ok ? 'KLADDEKONTROL OK' : 'EFTERKONTROL STOP') + '</div><div>' + esc(r.konklusion) + '</div>' +
      '<table style="margin-top:8px"><tr><td style="width:200px">Kladde</td><td>' + esc(r.kladde.navn) + ' (nr. ' + esc(r.kladde.nummer) + ')</td></tr><tr><td>Kontrolleret</td><td>' + esc(r.kontrolleret) + (r.withVat ? ' · med momskoder' : '') + '</td></tr>' +
      '<tr><td>Forventet / fundet</td><td>' + r.expectedRows + ' / ' + r.actualRows + '</td></tr><tr><td>Tidligere importer</td><td>' + r.toleratedRows + '</td></tr><tr><td>Mangler / ekstra</td><td>' + r.missing + ' / ' + r.extra + '</td></tr><tr><td>Kladdens saldo</td><td>' + fmt(r.total) + '</td></tr></table>';
    if (r.missingSamples && r.missingSamples.length) h += '<h2 style="margin-top:10px">Mangler i kladden (eksempler)</h2><table>' + r.missingSamples.map(x => '<tr><td>' + x.expected.map(esc).join(' · ') + '</td></tr>').join('') + '</table>';
    if (r.extraSamples && r.extraSamples.length) h += '<h2 style="margin-top:10px">Ekstra i kladden (eksempler)</h2><table>' + r.extraSamples.map(x => '<tr><td>' + x.map(esc).join(' · ') + '</td></tr>').join('') + '</table>';
    h += '<div class="small" style="margin-top:6px">Gemt: ' + esc(r.logFil) + '</div>';
    besked(m, h, '');
  } catch (err) { besked(m, esc(err.message), 'err'); }
  e.target.disabled = false;
};
const fmt = n => Number(n).toLocaleString('da-DK', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const liste = (l, f) => l.length ? '<table>' + l.slice(0, 25).map(f).join('') + '</table>' + (l.length > 25 ? '<div class="small">… og ' + (l.length - 25) + ' flere (se logfilen)</div>' : '') : '';
document.getElementById('bilagKnap').onclick = async (e) => {
  const m = document.getElementById('diagMsg'); e.target.disabled = true; besked(m, 'Undersøger bilag …');
  try {
    const r = await api('/api/aftale/' + NR + '/bilagsdiagnose', {});
    let h = '<div class="small">' + esc(r.totalbackup) + (r.bilagsZip ? ' · ' + esc(r.bilagsZip.fil) + ': ' + (r.bilagsZip.fejl ? esc(r.bilagsZip.fejl) : r.bilagsZip.filer + ' filer, ' + r.bilagsZip.filerMedRef + ' med referencenummer i navnet') : ' · <span class="err">ingen bilags-ZIP</span>') + '</div>';
    if (r.koblingsfejl) h += '<div class="err">Koblingsfejl: ' + esc(r.koblingsfejl) + '</div>';
    h += '<table style="margin-top:8px"><tr><th>År</th><th>Linjer</th><th>Linjer med ref.</th><th>Bilag</th><th>Bilag med ref.</th><th>Referencer</th><th>Fil findes</th><th>Fil mangler</th><th>Tvetydige</th></tr>' +
      r.aar.map(a => '<tr><td>' + esc(a.aar) + '</td><td>' + a.linjer + '</td><td>' + a.linjerMedRef + '</td><td>' + a.bilag + '</td><td>' + a.bilagMedRef + '</td><td>' + a.refs + '</td><td class="ok">' + a.refsIZip + '</td><td class="' + (a.refsMangler ? 'err' : '') + '">' + a.refsMangler + '</td><td>' + a.tvetydige + '</td></tr>').join('') + '</table>';
    for (const a of r.aar) if (a.eksemplerMangler.length) h += '<div class="small">' + esc(a.aar) + ' – referencer uden fil, fx: ' + a.eksemplerMangler.map(esc).join(', ') + '</div>';
    if (r.filerUdenPostering.antal) h += '<div class="small">Filer i ZIP uden postering: ' + r.filerUdenPostering.antal + ' (fx ' + r.filerUdenPostering.eksempler.map(esc).join(', ') + ')</div>';
    if (r.bilagsZip && r.bilagsZip.filerUdenRef) h += '<div class="small">Filer uden referencenummer i navnet: ' + r.bilagsZip.filerUdenRef + ' (fx ' + r.bilagsZip.eksemplerUdenRef.map(esc).join(', ') + ')</div>';
    h += '<div class="small" style="margin-top:6px">Gemt: ' + esc(r.logFil) + '</div>';
    besked(m, h, '');
  } catch (err) { besked(m, esc(err.message), 'err'); }
  e.target.disabled = false;
};
document.getElementById('kladdeKnap').onclick = async (e) => {
  const m = document.getElementById('diagMsg'); e.target.disabled = true; besked(m, 'Henter kladden fra e-conomic …');
  try {
    const r = await api('/api/aftale/' + NR + '/kladde-sammenligning', {});
    const ok = !r.forskel.length && !r.kunKladde.length && !r.kunUniconta.length;
    let h = '<div style="font-size:15px" class="' + (ok ? 'ok' : 'warn') + '">' + esc(r.konklusion) + '</div>' +
      '<table style="margin-top:8px"><tr><th></th><th>Linjer</th><th>Bilag</th><th>Debet</th></tr>' +
      '<tr><td>Kladde ' + esc(r.kladde.navn) + ' (nr. ' + esc(r.kladde.nummer) + ', år ' + r.kladde.aar.map(esc).join(', ') + ')</td><td>' + r.kladde.linjer + '</td><td>' + r.kladde.bilag + '</td><td>' + fmt(r.kladde.debet) + '</td></tr>' +
      '<tr><td>Uniconta, samme år</td><td>' + r.uniconta.linjer + '</td><td>' + r.uniconta.bilag + '</td><td>' + fmt(r.uniconta.debet) + '</td></tr></table>' +
      '<div class="small">Bilag med samme debetbeløb: ' + r.ens + '. Kladdens nettobeløb: ' + fmt(r.kladde.netto) + '.</div>';
    if (r.forskel.length) h += '<h2 style="margin-top:10px">Beløbsforskel (' + r.forskel.length + ')</h2>' + liste(r.forskel, x => '<tr><td>' + esc(x.aar) + '</td><td>Bilag ' + esc(x.bilag) + '</td><td>Kladde ' + fmt(x.kladdeDebet) + '</td><td>Uniconta ' + fmt(x.unicontaDebet) + '</td></tr>');
    if (r.kunKladde.length) h += '<h2 style="margin-top:10px">Kun i kladden (' + r.kunKladde.length + ')</h2>' + liste(r.kunKladde, x => '<tr><td>' + esc(x.aar) + '</td><td>Bilag ' + esc(x.bilag) + '</td><td>' + x.linjer + ' linjer</td><td>' + fmt(x.debet) + '</td></tr>');
    if (r.kunUniconta.length) h += '<h2 style="margin-top:10px">Kun i Uniconta (' + r.kunUniconta.length + ')</h2>' + liste(r.kunUniconta, x => '<tr><td>' + esc(x.aar) + '</td><td>Bilag ' + esc(x.bilag) + '</td><td>' + x.linjer + ' linjer</td><td>' + fmt(x.debet) + '</td></tr>');
    h += '<div class="small" style="margin-top:6px">Gemt: ' + esc(r.logFil) + '</div>';
    besked(m, h, '');
  } catch (err) { besked(m, esc(err.message), 'err'); }
  e.target.disabled = false;
};`;

// v0.9.0: login med GFinans-bruger (brugerne ligger i GRAY Rapport)
export function loginSide({ server = '' }) {
  return layout('Log ind', `<div class="panel" style="max-width:440px;margin:40px auto">
<img src="/static/logo.png" alt="GRAY Finans" style="height:46px;margin-bottom:8px"><h1 style="margin:0 0 4px">Log ind</h1>
<p class="small" style="margin:0 0 12px">Brug din GFinans-bruger (samme som i GRAY Rapport).</p>
${server ? '' : `<div class="pl gul" style="margin-bottom:12px"><b>GFinans-serveren er ikke angivet.</b><br>Skriv adressen på GRAY Rapport (GFinans-serveren). Den kan bagefter kun ændres af en admin.
<div class="row" style="margin-top:8px"><input type="text" id="server" placeholder="fx http://192.168.30.8:3070" style="flex:1"><button id="gemServer">Gem</button></div><div id="serverMsg"></div></div>`}
<label for="navn" class="small">Brugernavn</label><input type="text" id="navn" autocomplete="username" ${server ? 'autofocus' : ''} style="width:100%;margin-bottom:8px">
<label for="kode" class="small">Adgangskode</label><input type="password" id="kode" autocomplete="current-password" style="width:100%;margin-bottom:12px">
<button id="logind"${server ? '' : ' disabled'}>Log ind</button>
<div id="msg" style="margin-top:10px"></div>
<p class="small" style="margin-top:14px">Server: ${server ? esc(server) : '(ikke angivet)'}</p></div>`, `
const gs = document.getElementById('gemServer');
if (gs) gs.onclick = async () => {
  const msg = document.getElementById('serverMsg'); gs.disabled = true;
  try { await api('/api/login/server', {gfinansServer: document.getElementById('server').value}); location.reload(); }
  catch (e) { besked(msg, esc(e.message), 'err'); gs.disabled = false; }
};
async function logInd() {
  const b = document.getElementById('logind'), msg = document.getElementById('msg'); if (b.disabled) return; b.disabled = true; besked(msg, 'Logger ind …');
  try {
    const r = await api('/api/login', {navn: document.getElementById('navn').value, kode: document.getElementById('kode').value});
    document.getElementById('kode').value = '';
    if (r.bruger && r.bruger.husket) { besked(msg, 'Logget ind uden server (husket login, gyldigt til ' + esc(new Date(r.bruger.gyldigTil).toLocaleString('da-DK')) + '). <a class="btn" href="/">Fortsæt</a>', 'warn'); return; }
    location.href = '/';
  } catch (e) { besked(msg, esc(e.message), 'err'); b.disabled = false; }
}
document.getElementById('logind').onclick = logInd;
['navn', 'kode'].forEach(id => document.getElementById(id).addEventListener('keydown', e => { if (e.key === 'Enter') logInd(); }));
`).replace('<a href="/">Kunder</a>', '');
}
