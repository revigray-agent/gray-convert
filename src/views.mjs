// GRAY Convert – sider. Layout og farver som GRAY Rapport (src/views.js).
import { NAVN, VERSION } from './stier.mjs';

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
input[type=text]{padding:5px 7px;border:1px solid var(--line);border-radius:6px;background:var(--panel);color:var(--ink);font:inherit;width:100%}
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

export function forside({ aftaler, status, indst }) {
  const liste = aftaler.length
    ? `<table><thead><tr><th>Aftalenr.</th><th>Firma</th><th></th></tr></thead><tbody>${aftaler.map(nr => `<tr><td>${esc(nr)}</td><td class="small" data-firma="${esc(nr)}">ikke kontrolleret</td><td style="text-align:right"><a class="btn sec" href="/aftale/${esc(nr)}">Åbn</a></td></tr>`).join('')}</tbody></table>`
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
</div>`, `
document.getElementById('aabn').onclick = () => {
  const nr = document.getElementById('nr').value.trim();
  if (!/^[1-9]\\d{0,11}$/.test(nr)) return besked(document.getElementById('valgMsg'), 'Aftalenummeret skal være et positivt heltal uden foranstillede nuller.', 'err');
  location.href = '/aftale/' + nr;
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

export function aftaleSide({ nr, status }) {
  return layout(`Aftale ${nr}`, `<h1>Aftale ${esc(nr)}</h1><p class="sub"><a href="/">← Aftaler</a></p>
<div class="grid"><div class="panel"><h2>Forbindelse</h2>
<table><tr><td style="width:160px">Aftalenummer</td><td><b>${esc(nr)}</b></td></tr>
<tr><td>Token</td><td id="tok">${status.token ? '<span class="ok">Gemt</span>' : '<span class="err">Mangler</span>'}</td></tr>
<tr><td>Firmanavn</td><td id="firma" class="small">ikke kontrolleret</td></tr></table>
<div class="row" style="margin-top:12px"><button id="kontrol" ${status.token ? '' : 'disabled'}>Kontrollér forbindelse og hent firmanavn</button>
<button class="sec" id="hent" ${status.harApp && status.harAgent ? '' : 'disabled'}>${status.token ? 'Hent nyt token' : 'Hent token med agentbruger'}</button></div>
${status.harApp && status.harAgent ? '' : '<p class="small">Agentens login eller AppSecretToken mangler. Hent adgangen fra EconAgent på forsiden.</p>'}
<div id="msg"></div><div id="log" class="log"></div></div>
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
};`);
}
