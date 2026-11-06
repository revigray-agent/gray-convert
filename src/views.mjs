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
`;

const KLIENT = `
async function api(url, data){
  const r = await fetch(url, {method: data === undefined ? 'GET' : 'POST', headers: {'Content-Type':'application/json'}, body: data === undefined ? undefined : JSON.stringify(data)});
  let j = {}; try { j = await r.json(); } catch {}
  if (!r.ok) throw new Error(j.fejl || ('HTTP ' + r.status));
  return j;
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function besked(el, tekst, slags){ el.innerHTML = tekst ? '<div class="msg ' + (slags||'') + '">' + tekst + '</div>' : ''; }
`;

export function layout(titel, indhold, script = '') {
  return `<!doctype html><html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titel)} – ${NAVN}</title><style>${CSS}</style></head><body>
<header><b>${NAVN} <span class="ver">v${VERSION}</span></b><a href="/">Aftaler</a><span class="small" style="margin-left:auto;color:#fff;opacity:.75">Kun læsning af regnskabsdata – der bogføres og importeres intet</span></header>
<main>${indhold}</main><script>${KLIENT}${script}</script></body></html>`;
}

export function forside({ aftaler, kundenr = {}, status, indst }) {
  const liste = aftaler.length
    ? `<table><thead><tr><th>Aftalenr.</th><th>Kundenr.</th><th></th></tr></thead><tbody>${aftaler.map(nr => `<tr><td>${esc(nr)}</td><td>${kundenr[nr] ? esc(kundenr[nr]) : '<span class="small">ikke angivet</span>'}</td><td style="text-align:right"><a class="btn sec" href="/aftale/${esc(nr)}">Åbn</a></td></tr>`).join('')}</tbody></table>`
    : '<p class="small">Ingen aftaler med token endnu. Hent adgangen fra EconAgent, eller åbn en aftale og hent token med agentbrugeren.</p>';
  const s = (b, ja, nej) => b ? `<span class="ok">${ja}</span>` : `<span class="err">${nej}</span>`;
  return layout('Aftaler', `<h1>Aftaler</h1><p class="sub">Vælg en e-conomic-aftale. Convert kontrollerer aftalen og henter firmanavnet med agentens eksisterende adgang.</p>
<div class="grid">
<div class="panel"><h2>Vælg aftale</h2>
<form class="row" id="valg" onsubmit="return false"><input type="text" id="nr" placeholder="Aftalenummer, fx 2471807" style="max-width:240px" autofocus inputmode="numeric"><button id="aabn">Åbn</button></form>
<div id="valgMsg"></div><div style="margin-top:12px">${liste}</div></div>
<div class="panel"><h2>Adgang til e-conomic</h2>
<table><tr><td>App (EconAgent)</td><td>${s(status.harApp, 'AppSecretToken gemt', 'Mangler')}</td></tr>
<tr><td>Agentbruger</td><td>${s(status.harAgent, 'Login gemt', 'Mangler')}</td></tr>
<tr><td>Aftaletokens</td><td>${aftaler.length}</td></tr></table>
<p class="small" style="margin-top:12px">Engangskopi fra EconAgent: login, AppSecretToken og alle verificerede aftaletokens. Hvert token kontrolleres mod e-conomic, før det gemmes. EconAgent ændres ikke.</p>
<div class="row"><input type="text" id="eaMappe" value="${esc(indst.econagentMappe)}" placeholder="EconAgent-mappe, fx O:\\EconAgent" style="flex:1;min-width:220px"><button id="migrer">Hent adgang fra EconAgent</button></div>
<div id="migMsg"></div></div>
<div class="panel"><h2>Indstillinger</h2>
<p class="small">Klientdata-mappen indeholder kundemapperne "&lt;kundenr&gt; &lt;navn&gt;". Convert lægger aftalens filer i &lt;kundemappe&gt;\GFinans\&lt;aftalenummer&gt;.</p>
<div class="row"><input type="text" id="rod" value="${esc(indst.klientdataRod)}" placeholder="Klientdata-mappe, fx O:\\klientdata" style="flex:1;min-width:220px"><button id="gemRod">Gem</button></div>
<div id="rodMsg"></div></div>
</div>`, `
document.getElementById('aabn').onclick = () => {
  const nr = document.getElementById('nr').value.trim();
  if (!/^[1-9]\\d{0,11}$/.test(nr)) return besked(document.getElementById('valgMsg'), 'Aftalenummeret skal være et positivt heltal uden foranstillede nuller.', 'err');
  location.href = '/aftale/' + nr;
};
document.getElementById('gemRod').onclick = async (e) => {
  const msg = document.getElementById('rodMsg'); e.target.disabled = true;
  try { const r = await api('/api/indstillinger', {klientdataRod: document.getElementById('rod').value}); besked(msg, 'Gemt: ' + esc(r.klientdataRod || '(tom)'), 'ok'); }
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
  const kundePanel = kundeHtml(kunde, indst);
  return layout(`Aftale ${nr}`, `<h1>Aftale ${esc(nr)}</h1><p class="sub"><a href="/">← Aftaler</a></p>
<div class="grid"><div class="panel"><h2>Forbindelse</h2>
<table><tr><td style="width:160px">Aftalenummer</td><td><b>${esc(nr)}</b></td></tr>
<tr><td>Token</td><td id="tok">${status.token ? '<span class="ok">Gemt</span>' : '<span class="err">Mangler</span>'}</td></tr>
<tr><td>Firmanavn</td><td id="firma" class="small">ikke kontrolleret</td></tr></table>
<div class="row" style="margin-top:12px"><button id="kontrol" ${status.token ? '' : 'disabled'}>Kontrollér forbindelse og hent firmanavn</button>
<button class="sec" id="hent" ${status.harApp && status.harAgent ? '' : 'disabled'}>${status.token ? 'Hent nyt token' : 'Hent token med agentbruger'}</button></div>
${status.harApp && status.harAgent ? '' : '<p class="small">Agentens login eller AppSecretToken mangler. Hent adgangen fra EconAgent på forsiden.</p>'}
<div id="msg"></div><div id="log" class="log"></div></div>
${kundePanel}
<div class="panel"><h2>Hvad sker der?</h2><p class="small"><b>Kontrollér</b> spørger e-conomic (GET /self), hvilken aftale tokenet hører til. Passer aftalenummeret ikke præcist, stopper Convert.</p>
<p class="small"><b>Hent token</b> åbner Edge på denne pc og logger ind som agentbrugeren, præcis som EconAgent gør. Giver appen EconAgent adgang til aftalen, hvis den ikke har det. Beder e-conomic om en bekræftelse, skal du gøre det i Edge-vinduet.</p></div></div>`, `
const NR = ${JSON.stringify(String(nr))};
const msg = document.getElementById('msg'), logEl = document.getElementById('log');
document.getElementById('kontrol').onclick = async (e) => {
  e.target.disabled = true; besked(msg, 'Kontrollerer …');
  try {
    const r = await api('/api/aftale/' + NR + '/kontroller', {});
    document.getElementById('firma').innerHTML = '<span class="firma">' + esc(r.firmanavn || '(uden navn)') + '</span>';
    besked(msg, 'OK: e-conomic bekræfter aftale ' + esc(r.aftalenummer) + '.', 'ok');
  } catch (err) { besked(msg, esc(err.message), 'err'); }
  e.target.disabled = false;
};
document.getElementById('hent').onclick = async (e) => {
  e.target.disabled = true; besked(msg, 'Edge åbnes på denne pc …'); logEl.textContent = '';
  try { await api('/api/aftale/' + NR + '/hent-token', {}); } catch (err) { besked(msg, esc(err.message), 'err'); e.target.disabled = false; return; }
  const t = setInterval(async () => {
    let s; try { s = await api('/api/hent-token/status'); } catch { return; }
    logEl.textContent = s.log.join('\\n');
    if (s.koerer) return;
    clearInterval(t); e.target.disabled = false;
    if (s.ok) {
      document.getElementById('tok').innerHTML = '<span class="ok">Gemt</span>';
      document.getElementById('kontrol').disabled = false;
      document.getElementById('firma').innerHTML = '<span class="firma">' + esc(s.firmanavn || '(uden navn)') + '</span>';
      besked(msg, 'Tokenet er kontrolleret mod e-conomic og gemt.', 'ok');
    } else besked(msg, esc(s.fejl || 'Ukendt fejl'), 'err');
  }, 1500);
};
${KUNDE_SCRIPT}
${KONTROL_SCRIPT}
${PROEVE_SCRIPT}
${DIAGNOSE_SCRIPT}`);
}

// Kunde og input (v0.2): kundenummer indtastes første gang (B23), kundemappen findes i klientdata-mappen (B11)
function kundeHtml(kunde, indst) {
  const rodMangler = !String(indst.klientdataRod || '').trim();
  const status = kunde.fejl ? `<div class="msg err">${esc(kunde.fejl)}</div>`
    : kunde.kundemappe ? `<table><tr><td style="width:160px">Kundemappe</td><td>${esc(kunde.kundemappe)}</td></tr><tr><td>Aftalemappe</td><td>${esc(kunde.aftaleMappe)}</td></tr><tr><td>Input</td><td>${esc(kunde.input)}</td></tr></table>`
    : '';
  return `<div class="panel"><h2>Kunde og input</h2>
${rodMangler ? '<div class="msg err">Klientdata-mappen er ikke angivet. Angiv den under Indstillinger på <a href="/">forsiden</a>.</div>' : ''}
<div class="row"><label for="kundenr" style="width:160px">Kundenr. hos REVI-GRAY</label><input type="text" id="kundenr" value="${esc(kunde.kundenr || '')}" placeholder="fx 002" inputmode="numeric" style="max-width:120px"><button id="gemKunde" ${rodMangler ? 'disabled' : ''}>Gem kundenummer</button></div>
<div id="kundeMsg">${status}</div>
<div class="row" style="margin-top:12px"><button id="laesInput" ${kunde.kundemappe ? '' : 'disabled'}>Læs Uniconta-input</button><span class="small">Læser kun filerne i input-mappen. Intet sendes til e-conomic.</span></div>
<div id="inputMsg"></div></div>
<div class="panel"><h2>Kontrol før import</h2>
<p class="small">Sammenligner Uniconta-input med e-conomic: konti, momskoder, kassekladden '${esc(KLADDE)}' og regnskabsår. Læser kun – der skrives intet til e-conomic. Resultatet gemmes i work\\kontrol.</p>
<table><tr><td style="width:160px">MappingKilde</td><td id="mkStatus">${kunde.kundemappe ? (kunde.mappingKilde ? '<span class="ok">Findes i aftalemappen</span>' : '<span class="warn">Ingen – kontrollen kører uden gemte mappings</span>') : '–'}</td></tr></table>
<div class="row" style="margin-top:8px"><button id="kontrolKnap" ${kunde.kundemappe ? '' : 'disabled'}>Kør kontrol</button><button class="sec" id="mkOpret" ${kunde.kundemappe ? '' : 'disabled'}>${kunde.mappingKilde ? 'Udfyld manglende i MappingKilde' : 'Opret MappingKilde fra Uniconta'}</button>${kunde.kundemappe && !kunde.mappingKilde ? '<button class="sec" id="mkKnap">Kopiér MappingKilde fra EconAgent</button>' : ''}</div>
<p class="small"><b>Opret MappingKilde</b> udfylder arket med konti, momskoder, debitorer, kreditorer og betalingsbetingelser fra Uniconta-backuppen (EconAgents eget trin, via Excel – kan tage nogle minutter). Findes arket, udfyldes kun tomme felter; dine valg overskrives aldrig, og den tidligere fil gemmes som .previous. Intet sendes til e-conomic.</p>
<div id="kontrolMsg"></div></div>
<div class="panel"><h2>Prøvekonvertering</h2>
<p class="small">Konverterer Uniconta-input med EconAgents motor – <b>uden at skrive noget</b>. Der sendes intet til e-conomic, og kundens MappingKilde og ImportHistorik bliver kun læst (motoren arbejder på kopier). Resultatet afstemmes mod kilden pr. e-conomic-konto og sammenlignes med ImportHistorik. Alt gemmes i work\\proevekonvertering.</p>
<table><tr><td style="width:160px">Periode</td><td><div class="row"><input type="text" id="pkFra" placeholder="fra, fx 010125" style="max-width:150px"><span class="small" id="pkFraTekst"></span></div><div class="row" style="margin-top:4px"><input type="text" id="pkTil" placeholder="til, fx 311225" style="max-width:150px"><span class="small" id="pkTilTekst"></span></div><div class="small">Fx 010125, 1/1-25 eller 01-01-2025. Tom = første/sidste dato.</div></td></tr>
<tr><td>Omfang</td><td><select id="pkOmfang" style="max-width:320px">${Object.entries(OMFANG).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('')}</select></td></tr>
<tr><td>Moms</td><td><select id="pkMoms" style="max-width:320px"><option value="net">Netto (som EconAgents standard)</option><option value="gross">Brutto (momskoder i kladden)</option></select></td></tr></table>
<div class="row" style="margin-top:8px"><button id="pkKnap" ${kunde.kundemappe ? '' : 'disabled'}>Kør prøvekonvertering</button></div>
<div id="pkMsg"></div></div>
<div class="panel"><h2>Diagnose</h2>
<p class="small"><b>Efterkontrol</b> er EconAgents egen kontrol: kladden skal svare præcist til den seneste import i ImportHistorik (dato, bilag, type, konto, beløb og tekst). <b>Bilagsdiagnose</b> viser pr. år, hvor mange posteringer der har en fysisk reference, og om referencen findes som fil i bilags-ZIP'en (bilagsmotorens egen regel). <b>Grov sammenligning</b> holder kladden op mod Uniconta bilag for bilag på debetbeløb. Den passer ikke for bilag med debitorer/kreditorer. Alle tre læser kun.</p>
<table style="margin-top:6px"><tr><td style="width:160px">ImportHistorik</td><td id="ihStatus">${kunde.kundemappe ? (kunde.historik ? '<span class="ok">Findes i aftalemappen</span>' : '<span class="warn">Ingen – efterkontrollen kræver den</span>') : '–'}</td></tr></table>
<div class="row" style="margin-top:6px"><button id="efterKnap" ${kunde.kundemappe ? '' : 'disabled'}>Efterkontrol af kladde</button>${kunde.kundemappe && !kunde.historik ? '<button class="sec" id="ihKnap">Kopiér ImportHistorik fra EconAgent</button>' : ''}</div>
<div class="row" style="margin-top:6px"><button class="sec" id="bilagKnap" ${kunde.kundemappe ? '' : 'disabled'}>Bilagsdiagnose</button><button class="sec" id="kladdeKnap" ${kunde.kundemappe ? '' : 'disabled'}>Grov sammenligning med Uniconta</button></div>
<div id="diagMsg"></div></div>`;
}

const KUNDE_SCRIPT = `
const kr = n => Number(n).toLocaleString('da-DK', {minimumFractionDigits: 2, maximumFractionDigits: 2});
document.getElementById('gemKunde').onclick = async (e) => {
  const m = document.getElementById('kundeMsg'); e.target.disabled = true;
  try {
    const r = await api('/api/aftale/' + NR + '/kunde', {kundenr: document.getElementById('kundenr').value});
    besked(m, 'Gemt. Kundemappe: <b>' + esc(r.kundemappe) + '</b><br>Aftalemappe: ' + esc(r.aftaleMappe) + ' (input, output og work er klar).', 'ok');
    document.getElementById('laesInput').disabled = false;
  } catch (err) { besked(m, esc(err.message), 'err'); }
  e.target.disabled = false;
};
document.getElementById('laesInput').onclick = async (e) => {
  const m = document.getElementById('inputMsg'); e.target.disabled = true; besked(m, 'Læser input …');
  try {
    const r = await api('/api/aftale/' + NR + '/input', {});
    const f = r.finans, aar = Object.entries(f.pr_aar).map(([y, n]) => esc(y) + ': ' + n).join(', ');
    const diff = Math.abs(f.difference) < 0.005 ? '<span class="ok">0,00</span>' : '<span class="err">' + kr(f.difference) + '</span>';
    let h = '<table>' +
      '<tr><td style="width:160px">Totalbackup</td><td>' + esc(r.totalbackup) + '</td></tr>' +
      '<tr><td>Firma i Uniconta</td><td>' + esc(r.firmaUniconta || '(ikke angivet)') + '</td></tr>' +
      '<tr><td>Finansposter</td><td>' + f.poster + ' poster, ' + f.bilag + ' bilag, ' + f.konti + ' konti</td></tr>' +
      '<tr><td>Periode</td><td>' + esc(f.fra || '?') + ' til ' + esc(f.til || '?') + (aar ? ' <span class="small">(' + aar + ')</span>' : '') + '</td></tr>' +
      '<tr><td>Debet / kredit</td><td>' + kr(f.debet) + ' / ' + kr(f.kredit) + '</td></tr>' +
      '<tr><td>Difference</td><td>' + diff + '</td></tr>' +
      (f.ugyldigeDatoer ? '<tr><td>Ugyldige datoer</td><td class="err">' + f.ugyldigeDatoer + '</td></tr>' : '') +
      '<tr><td>Fysiske bilag</td><td>' + (r.bilag ? esc(r.bilag.fil) + ': ' + (r.bilag.antal === null ? esc(r.bilag.bemaerkning) : r.bilag.antal + ' filer (' + Object.entries(r.bilag.typer).map(([t, n]) => esc(t) + ': ' + n).join(', ') + ')') : '<span class="warn">Ingen bilags-ZIP i input</span>') + '</td></tr>' +
      '</table><div class="small" style="margin-top:6px">Filer i input: ' + r.filer.map(x => esc(x.navn)).join(', ') + '. Arbejdsfil: ' + esc(f.arbejdsfil) + '.</div>';
    besked(m, h, 'ok');
  } catch (err) { besked(m, esc(err.message), 'err'); }
  e.target.disabled = false;
};`;

const KONTROL_SCRIPT = `
const mkKnap = document.getElementById('mkKnap');
if (mkKnap) mkKnap.onclick = async (e) => {
  const m = document.getElementById('kontrolMsg'); e.target.disabled = true;
  try { const r = await api('/api/aftale/' + NR + '/mappingkilde', {}); document.getElementById('mkStatus').innerHTML = '<span class="ok">Kopieret fra EconAgent</span>'; besked(m, 'Kopieret: ' + esc(r.kilde) + ' → ' + esc(r.maal), 'ok'); e.target.remove(); }
  catch (err) { besked(m, esc(err.message), 'err'); e.target.disabled = false; }
};
document.getElementById('mkOpret').onclick = async (e) => {
  const m = document.getElementById('kontrolMsg'); e.target.disabled = true; besked(m, 'Udfylder MappingKilde via Excel … (kan tage nogle minutter)');
  try {
    const r = await api('/api/aftale/' + NR + '/mappingkilde-opret', {});
    if (!r.ok) besked(m, '<b>STOP:</b> ' + esc(r.fejl).replace(/\\n/g, '<br>') + '<div class="small" style="margin-top:6px">Log: ' + esc(r.log) + '</div>', 'err');
    else {
      if (r.gemt) document.getElementById('mkStatus').innerHTML = '<span class="ok">Findes i aftalemappen</span>';
      const antal = Object.entries(r.antal || {}).map(([k, n]) => esc(k) + ' ' + n).join(', ');
      besked(m, (r.gemt ? (r.fandtesFoer ? 'MappingKilde er udfyldt og gemt' : 'MappingKilde er oprettet og gemt') + ': ' + esc(r.fil) : 'MappingKilde var allerede fuldt udfyldt – intet ændret.') + '<div class="small" style="margin-top:6px">Linjer fra Uniconta: ' + antal + (r.aendredeFaner && r.aendredeFaner.length ? ' · Udfyldte faner: ' + r.aendredeFaner.map(esc).join(', ') : '') + ' · ' + r.varighedSek + ' sek. · log: ' + esc(r.log) + '</div><div class="small">Momskoder og betalingsbetingelser skal stadig vælges i arket (EconAgents regel: aldrig gættet).</div>', 'ok');
    }
  } catch (err) { besked(m, esc(err.message), 'err'); }
  e.target.disabled = false;
};
document.getElementById('kontrolKnap').onclick = async (e) => {
  const m = document.getElementById('kontrolMsg'); e.target.disabled = true; besked(m, 'Kontrollerer mod e-conomic …');
  try {
    const r = await api('/api/aftale/' + NR + '/kontrol', {});
    const farve = r.status === 'KLAR' ? 'ok' : r.status === 'STOP' ? 'err' : 'warn';
    const tekst = {KLAR: 'KLAR TIL IMPORT', KONTROLLER: 'KONTROLLÉR', STOP: 'STOP – RET MANGLER'}[r.status];
    let h = '<div style="font-size:16px;margin-bottom:8px" class="' + farve + '">' + tekst + '</div>';
    h += '<div class="small">' + esc(r.firmanavn) + ' · ' + esc(r.kilde.totalbackup) + ' · ' + r.kilde.poster + ' poster · ' + r.kilde.kontiMedBevaegelse + ' konti med bevægelser (' + r.kilde.kontiValgt + ' inkl. sum/overskrift) · MappingKilde: ' + (r.mappingKilde ? r.mappingKilde.konti + ' konti, ' + r.mappingKilde.moms + ' momskoder' : 'ingen') + '</div>';
    if (r.fund.length) h += '<ul>' + r.fund.map(f => '<li class="' + (f.niveau === 'STOP' ? 'err' : 'warn') + '">' + esc(f.omraade) + ': ' + esc(f.tekst) + '</li>').join('') + '</ul>';
    if (r.konti.mangler.length) h += '<h2 style="margin-top:12px">Konti, der mangler i e-conomic (' + r.konti.mangler.length + ')</h2><table><tr><th>Uniconta</th><th>e-conomic</th><th>Navn</th><th>Type</th><th>Moms</th></tr>' + r.konti.mangler.map(k => '<tr><td>' + esc(k.uniconta) + '</td><td>' + esc(k.economic) + (k.mappet ? ' <span class="small">(mappet)</span>' : '') + '</td><td>' + esc(k.navn) + '</td><td>' + esc(k.type) + '</td><td>' + esc(k.moms) + '</td></tr>').join('') + '</table>';
    if (r.moms.length) h += '<h2 style="margin-top:12px">Momskoder</h2><table><tr><th>Uniconta</th><th>e-conomic</th><th>Linjer</th><th>Nye konti</th><th>Status</th><th>Brutto (MappingKilde)</th></tr>' + r.moms.map(v => '<tr><td>' + esc(v.uniconta) + '</td><td>' + esc(v.economic) + '</td><td>' + v.linjer + '</td><td>' + v.nyeKonti + '</td><td class="' + (v.ok ? 'ok' : 'err') + '">' + (v.ok ? (v.maade === 'mapped' ? 'Mappet' : 'Findes') : esc(v.tekst)) + '</td><td class="' + ({ok: 'ok', mangler: 'warn', ugyldig: 'err'}[v.brutto] || 'small') + '">' + ({ok: esc(v.bruttoMapping), mangler: 'Mangler EconomicVærdi', ugyldig: esc(v.bruttoMapping) + ' findes ikke i e-conomic', 'ikke relevant': '–'}[v.brutto] || '') + '</td></tr>').join('') + '</table>';
    h += '<h2 style="margin-top:12px">Kassekladde og regnskabsår</h2><table><tr><td style="width:160px">Kladde</td><td>' + esc(r.kladde.navn) + (r.kladde.antal === 1 ? ' (nr. ' + esc(r.kladde.nummer) + '): ' + r.kladde.linjer + ' linjer' : ': fundet ' + r.kladde.antal + ' gange') + '</td></tr><tr><td>Regnskabsår</td><td>' + r.regnskabsaar.map(y => esc(y.navn) + ' (' + esc(y.fra) + ' – ' + esc(y.til) + ')').join(', ') + '</td></tr></table>';
    h += '<div class="small" style="margin-top:6px">Gemt: ' + esc(r.logFil) + '</div>';
    besked(m, h, '');
  } catch (err) { besked(m, esc(err.message), 'err'); }
  e.target.disabled = false;
};`;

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
const tjekFra = datoFelt('pkFra'), tjekTil = datoFelt('pkTil');
document.getElementById('pkKnap').onclick = async (e) => {
  const m = document.getElementById('pkMsg');
  if (!tjekFra() || !tjekTil()) { besked(m, 'Ret datoen, før kørslen startes.', 'err'); return; }
  e.target.disabled = true; besked(m, 'Konverterer … (kan tage et par minutter)');
  const valg = {fra: document.getElementById('pkFra').value, til: document.getElementById('pkTil').value, omfang: document.getElementById('pkOmfang').value, moms: document.getElementById('pkMoms').value};
  try {
    const r = await api('/api/aftale/' + NR + '/proeve', valg);
    if (!r.ok) { besked(m, '<b>STOP:</b> ' + esc(r.fejl).replace(/\\n/g, '<br>') + '<div class="small" style="margin-top:6px">Log: ' + esc(r.log) + '</div>', 'err'); e.target.disabled = false; return; }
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
    h += '<div class="small" style="margin-top:6px">Importfil (kun til gennemsyn): ' + esc(r.sandkasse.importfil) + '<br>Gemt i: ' + esc(r.sandkasse ? r.korsel : '') + ' · ' + esc(r.log) + '</div>';
    besked(m, h, '');
  } catch (err) { besked(m, esc(err.message), 'err'); }
  e.target.disabled = false;
};`;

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
