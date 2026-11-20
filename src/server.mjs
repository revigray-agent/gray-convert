// GRAY Convert – webserver (node:http). Lytter kun på denne maskine (127.0.0.1) i v0.1 (B19).
// Start: node src/server.mjs   (port 3071, kan ændres med PORT)
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import * as E from './economic.mjs';
import * as I from './indstillinger.mjs';
import * as L from './laas.mjs';
import { migrerFraEconAgent } from './migrer.mjs';
import * as K from './kunde.mjs';
import { laesInput } from './input.mjs';
import { kontrol, kopierMappingFraEconAgent, mappingFil, laesMappinger, hentGyldigeMomskoder, hentEconomicStamdata } from './kontrol.mjs';
import { aabn } from './aaben.mjs';
import { bilagsdiagnose, sammenlignKladde } from './diagnose.mjs';
import { efterkontrol, kopierHistorikFraEconAgent, historikFil } from './efterkontrol.mjs';
import { proevekonvertering, opretMappingKilde, gemMomsValg, kontrolStamdata, senesteStamdata, forberedImport, startImport, importStatus, forberedBilag, startBilag, bilagStatus, igangNu } from './proeve.mjs';
import * as H from './hemmelig.mjs';
import { hentKonverteringer, gemKonvertering, vaelgKonvertering, aktivKonvertering, valgFor, registrer, oversigtKonvertering, registrerTilbagekald } from './konvertering.mjs';
import { NAVN, VERSION, laasFil, browserMappe } from './stier.mjs';
import { forside, aftaleSide, loginSide } from './views.mjs';
import * as LOGIN from './login.mjs';

const MAX_BODY = 64 * 1024;

function svar(res, status, type, body) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
  res.end(body);
}
const html = (res, body, s = null) => svar(res, 200, 'text/html; charset=utf-8', s ? body.replace('<!--bruger-->', brugerHtml(s)) : body);
const escH = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dkTid = iso => { try { return new Date(iso).toLocaleString('da-DK', { dateStyle: 'short', timeStyle: 'short' }); } catch { return ''; } };
// v0.9.0: indlogget bruger og Log ud i topmenuen; husket login vises tydeligt
function brugerHtml(s) {
  const husket = s.husket ? ` <span style="background:#f6c343;color:#000;border-radius:4px;padding:1px 6px">uden server (husket login, gyldigt til ${escH(dkTid(s.gyldigTil))})</span>` : '';
  return `<span class="small" style="margin-left:16px;color:#fff">👤 ${escH(s.navn)}${s.admin ? ' (admin)' : ''}${husket} · <a href="#" id="logud" style="color:#fff">Log ud</a></span>`;
}
const json = (res, status, obj) => svar(res, status, 'application/json; charset=utf-8', JSON.stringify(obj));

function laesJson(req) {
  return new Promise((ok, fejl) => {
    let n = 0; const dele = [];
    req.on('data', d => { n += d.length; if (n > MAX_BODY) { fejl(new Error('For stor forespørgsel.')); req.destroy(); } else dele.push(d); });
    req.on('end', () => { try { ok(dele.length ? JSON.parse(Buffer.concat(dele).toString('utf8')) : {}); } catch { fejl(new Error('Ugyldig forespørgsel.')); } });
    req.on('error', fejl);
  });
}

// Kun forespørgsler fra denne maskine og med en lokal Host-header (beskytter mod DNS-rebinding)
function lokal(req, port) {
  const ip = req.socket.remoteAddress;
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip)) return false;
  const host = String(req.headers.host || '');
  if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(host)) return false;
  if (req.method === 'POST') {
    const o = req.headers.origin;
    if (o && ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(o)) return false;
  }
  return true;
}

// Kundenummer og stier for aftalesiden. Fejl (fx manglende kundemappe) vises på siden i stedet for at stoppe den.
function kundeInfo(nr) {
  const kundenr = K.hentKundenr(nr);
  if (!kundenr) return { kundenr: null };
  try {
    const st = K.stierForAftale(nr, I.hent().klientdataRod), mk = fs.existsSync(mappingFil(st, nr));
    // v0.9.2: en MappingKilde uden konti (fx kopieret skabelon) regnes som tom
    let mappingTom = false; if (mk) { try { mappingTom = laesMappinger(mappingFil(st, nr)).accounts.size === 0; } catch { mappingTom = false; } }
    return { kundenr, ...st, mappingFil: mappingFil(st, nr), mappingKilde: mk, mappingTom, historik: fs.existsSync(historikFil(st, nr)) };
  }
  catch (e) { return { kundenr, fejl: e.message }; }
}

// v0.9.3: omfanget i den aktive konvertering (trin 3); uden konvertering: fuld som hidtil
// v0.9.7: perioden i den aktive konvertering (fra/til i samme format som prøvekonverteringen)
function periodeFor(st, nr) { try { const k = aktivKonvertering(st, nr); return k ? { fra: k.fra || '', til: k.til || '' } : null; } catch { return null; } }
function omfangFor(st, nr) { try { return aktivKonvertering(st, nr)?.omfang || 'full'; } catch { return 'full'; } }

export function lavServer({ port, stop = () => process.exit(0), igang = igangNu, kraevLogin = true, loginTimeout = 5000 }) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    try {
      if (!lokal(req, port)) return svar(res, 403, 'text/plain; charset=utf-8', 'Kun adgang fra denne maskine.');
      // Logo og ikon (samme filer som GRAY Rapport)
      if (req.method === 'GET' && (p === '/static/logo.png' || p === '/static/ikon.ico')) {
        const f = new URL(`../public/${p.endsWith('.ico') ? 'ikon.ico' : 'logo.png'}`, import.meta.url);
        res.writeHead(200, { 'Content-Type': p.endsWith('.ico') ? 'image/x-icon' : 'image/png', 'Cache-Control': 'max-age=86400' });
        return res.end(fs.readFileSync(f));
      }
      // ---- v0.9.0: login mod GFinans-serveren. Åbne ruter: statiske filer, login, /api/status og /api/stop (start/opdatering). ----
      if (req.method === 'GET' && p === '/api/status') return json(res, 200, { navn: NAVN, version: VERSION });
      if (req.method === 'POST' && p === '/api/stop') {
        const g = igang();
        if (g.length) return json(res, 409, { fejl: `Convert kan ikke stoppes nu: der kører ${g.map(x => `${x.hvad} for ${x.aftale}`).join(', ')}. Vent, til den er færdig.`, igang: g });
        json(res, 200, { stopper: true });
        setTimeout(stop, 200);
        return;
      }
      if (req.method === 'GET' && p === '/login') {
        if (kraevLogin && LOGIN.session(req)) { res.writeHead(302, { Location: '/' }); return res.end(); }
        return html(res, loginSide({ server: I.hent().gfinansServer }));
      }
      if (req.method === 'POST' && p === '/api/login/server') {
        // Serveradressen kan kun angives her, når den mangler. Derefter kun af en indlogget admin (Programindstillinger).
        if (I.hent().gfinansServer) return json(res, 403, { fejl: 'GFinans-serveren er allerede angivet. Den kan ændres af en admin under ⚙ Programindstillinger.' });
        const b = await laesJson(req);
        return json(res, 200, { gfinansServer: I.gem({ gfinansServer: String(b.gfinansServer || '') }).gfinansServer });
      }
      if (req.method === 'POST' && p === '/api/login') {
        const b = await laesJson(req);
        const r = await LOGIN.login(I.hent().gfinansServer, b.navn, b.kode, { timeout: loginTimeout });
        if (!r.ok) return json(res, r.status || 401, { fejl: r.fejl });
        res.setHeader('Set-Cookie', LOGIN.cookieSaet(r.token));
        return json(res, 200, { ok: true, bruger: { navn: r.bruger.navn, admin: r.bruger.admin, husket: Boolean(r.bruger.husket), gyldigTil: r.bruger.gyldigTil || null } });
      }
      if (req.method === 'POST' && p === '/api/logud') {
        LOGIN.logUd(req);
        res.setHeader('Set-Cookie', LOGIN.cookieSlet());
        return json(res, 200, { ok: true });
      }
      const s = kraevLogin ? LOGIN.session(req) : { navn: 'test', admin: true };
      if (!s) {
        if (p.startsWith('/api/')) return json(res, 401, { fejl: 'Du er ikke logget ind. Opdatér siden og log ind.', login: true });
        res.writeHead(302, { Location: '/login' }); return res.end();
      }
      // v0.9.5: private aftaler – svarer som om aftalen ikke findes (som GRAY Rapport)
      const am = /^\/(?:api\/)?aftale\/(\d+)(?:\/|$)/.exec(p);
      if (am && !K.maaSe(am[1], s)) return p.startsWith('/api/') ? json(res, 404, { fejl: 'Aftalen findes ikke.' }) : svar(res, 404, 'text/plain; charset=utf-8', 'Siden findes ikke.');
      const kunAdmin = () => { if (!s.admin) { const e = new Error('Kun en admin kan ændre dette.'); e.status = 403; throw e; } };
      if (req.method === 'GET' && p === '/') {
        // v0.8.3: aftaler med token og aftaler oprettet med kundenummer (endnu uden token)
        const tokens = E.kendteAftaler(), rod = I.hent().klientdataRod;
        const aftaler = [...new Set([...tokens, ...Object.entries(K.alleKundenr()).filter(([, v]) => v).map(([k]) => k)])]
          .filter(nr => !K.erFjernet(nr) && K.maaSe(nr, s)) // v0.9.5
          .sort((a, b) => Number(a) - Number(b));
        // v0.8.1: seneste konvertering pr. aftale (kun læsning hos kunden; fejl giver blot ingen visning)
        const konv = {};
        for (const nr of aftaler) { try { const st = K.stierForAftale(nr, rod); if (st) konv[nr] = oversigtKonvertering(st, nr); } catch {} }
        return html(res, forside({ aftaler, kundenr: K.alleKundenr(), aftaleStatus: K.alleStatus(), konv, tokens, status: E.status(), indst: I.hent(), admin: s.admin, bruger: s }), kraevLogin ? s : null);
      }
      let m;
      if (req.method === 'GET' && (m = /^\/aftale\/([1-9]\d{0,11})$/.exec(p))) {
        return html(res, aftaleSide({ nr: m[1], status: E.status(m[1]), kunde: kundeInfo(m[1]), indst: I.hent() }), kraevLogin ? s : null);
      }
      // /api/stop og /api/status: se login-blokken ovenfor (åbne ruter)
      if (req.method === 'GET' && p === '/api/hent-token/status') return json(res, 200, E.hentTokenStatus());
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/kontroller$/.exec(p))) {
        await laesJson(req);
        const r = await E.kontroller(m[1]);
        try { K.gemStatus(m[1], { firmanavn: r.firmanavn || null }); } catch {}
        return json(res, 200, r);
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/hent-token$/.exec(p))) {
        await laesJson(req);
        E.startHentToken(m[1]);
        return json(res, 202, { startet: true });
      }
      // v0.8.3: Opret ny kunde på forsiden. Kundemappen slås op, mens der skrives (kun læsning).
      if (req.method === 'GET' && p === '/api/kundemappe') {
        const nr = K.tjekKundenr(url.searchParams.get('nr'));
        return json(res, 200, { kundenr: nr, kundemappe: path.basename(K.findKundemappe(I.hent().klientdataRod, nr)) });
      }
      // Opretter kun GFinans\<aftale> med undermapper og gemmer kundenummeret (B12). Token hentes i trin 1.
      if (req.method === 'POST' && p === '/api/ny-aftale') {
        const b = await laesJson(req), nr = String(b.aftale ?? '').trim();
        if (!/^[1-9]\d{3,11}$/.test(nr)) throw new Error('Aftalenummeret skal være 4–12 cifre uden foranstillet nul, fx 2471807.');
        const har = K.hentKundenr(nr);
        if (har) return json(res, 409, { fejl: `Aftale ${nr} findes allerede i Convert (kundenr. ${har}).`, findes: true, url: `/aftale/${nr}` });
        const r = K.gemKundenr(nr, b.kundenr, I.hent().klientdataRod);
        return json(res, 200, { aftale: nr, kundenr: r.kundenr, kundemappe: path.basename(r.kundemappe), url: `/aftale/${nr}` });
      }
      // v0.9.5: Gør privat / åben, Overtag, Skjul / Vis og Slet (fjern fra listen) – som GRAY Rapport
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/synlighed$/.exec(p))) {
        const b = await laesJson(req);
        return json(res, 200, K.saetSynlighed(m[1], String(b.felt || ''), Boolean(b.v), s));
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/slet$/.exec(p))) {
        const b = await laesJson(req);
        K.fjernAftale(m[1], s, b.bekraeft);
        console.log(`${new Date().toLocaleString('da-DK')} Aftale ${m[1]} fjernet fra listen af ${s.navn} (kundens data er urørt)`);
        return json(res, 200, { ok: true });
      }
      // v0.10.0: Ret kunde i oversigten – visningsnavn (kundenummer bruger /kunde som i trin 2)
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/visningsnavn$/.exec(p))) {
        const b = await laesJson(req);
        return json(res, 200, { visningsnavn: K.gemVisningsnavn(m[1], b.navn) });
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/kunde$/.exec(p))) {
        const b = await laesJson(req);
        const r = K.gemKundenr(m[1], b.kundenr, I.hent().klientdataRod);
        return json(res, 200, { kundenr: r.kundenr, kundemappe: r.kundemappe, aftaleMappe: r.aftaleMappe });
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/input$/.exec(p))) {
        await laesJson(req);
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        return json(res, 200, laesInput(st));
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/kontrol$/.exec(p))) {
        await laesJson(req);
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        // v0.9.4: kontrollen gælder perioden i den aktive konvertering (trin 3)
        let periode = null; try { const k = aktivKonvertering(st, m[1]); periode = k ? { fra: k.fra, til: k.til } : null; } catch {}
        const r = await kontrol(m[1], st, { periode });
        try { K.gemStatus(m[1], { firmanavn: r.firmanavn || null, kontrol: { status: r.status, fejl: r.fund.filter(f => f.niveau === 'STOP').length, bemaerkninger: r.fund.filter(f => f.niveau !== 'STOP').length, tid: r.kontrolleret } }); } catch {}
        return json(res, 200, r);
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/mappingkilde$/.exec(p))) {
        await laesJson(req);
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        return json(res, 200, kopierMappingFraEconAgent(I.hent().econagentMappe, m[1], st));
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/proeve$/.exec(p))) {
        const b = await laesJson(req);
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        const k = aktivKonvertering(st, m[1], b.id);
        const r = await proevekonvertering(m[1], st, valgFor(k));
        try { registrer(st, m[1], k.id, 'proeve', { ok: Boolean(r.ok && r.afstemning?.ok), linjer: r.resultat?.linjer ?? null, korsel: r.korsel }); } catch {}
        return json(res, 200, { ...r, konvertering: k.navn });
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/(import-forbered|import-start|import-status)$/.exec(p))) {
        const b = await laesJson(req);
        if (m[2] === 'import-status') return json(res, 200, importStatus(m[1]));
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        const c = E.creds(m[1]);
        const ekstra = { baseUrl: E.BASE(), cfg: E.CFG, browserMappe: browserMappe() };
        const k = aktivKonvertering(st, m[1], b.id), valg = valgFor(k);
        if (m[2] === 'import-forbered') return json(res, 200, { ...(await forberedImport(m[1], st, valg, { app: c.app, grant: c.grant }, ekstra)), konvertering: k.navn });
        return json(res, 202, startImport(m[1], st, valg, { plan: b.plan, bekraeftelse: b.bekraeftelse }, { app: c.app, grant: c.grant, agent: H.hent('agent') }, ekstra,
          { bruger: s.navn, efter: r => { if (r?.ok && r.importeret) registrer(st, m[1], k.id, 'import', { linjer: r.resume?.linjer, korsel: r.korsel || null, bruger: s.navn }); } }));
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/konverteringer$/.exec(p))) {
        const b = await laesJson(req);
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        if (b.handling === 'gem') return json(res, 200, gemKonvertering(st, m[1], b));
        if (b.handling === 'vaelg') return json(res, 200, vaelgKonvertering(st, m[1], b.id));
        return json(res, 200, hentKonverteringer(st, m[1]));
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/(bilag-forbered|bilag-start|bilag-status)$/.exec(p))) {
        const b = await laesJson(req);
        if (m[2] === 'bilag-status') return json(res, 200, bilagStatus(m[1]));
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        const c = E.creds(m[1]);
        const ekstra = { baseUrl: E.BASE(), cfg: E.CFG };
        const k = aktivKonvertering(st, m[1], b.id), valg = { fra: k.fra, til: k.til };
        if (m[2] === 'bilag-forbered') return json(res, 200, { ...(await forberedBilag(m[1], st, valg, { app: c.app, grant: c.grant }, ekstra)), konvertering: k.navn });
        return json(res, 202, startBilag(m[1], st, valg, { plan: b.plan, bekraeftelse: b.bekraeftelse }, { app: c.app, grant: c.grant, agent: H.hent('agent') }, ekstra,
          { bruger: s.navn, efter: r => { if (r?.ok) registrer(st, m[1], k.id, 'bilag', { bruger: s.navn, lagtPaa: r.status?.['UPLOAD OK'] || 0, allerede: r.status?.['ALLEREDE UPLOAD OK'] || 0, kontrol: Object.entries(r.status || {}).filter(([s]) => !['UPLOAD OK', 'ALLEREDE UPLOAD OK', 'UDEN FOR PERIODE', 'KLAR'].includes(s)).reduce((a, [, n]) => a + n, 0) }); } }));
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/stamdata$/.exec(p))) {
        await laesJson(req);
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        return json(res, 200, await kontrolStamdata(m[1], st, await hentEconomicStamdata(m[1]), { omfang: omfangFor(st, m[1]), periode: periodeFor(st, m[1]) }));
      }
      // v0.9.6: Analyse – ét tryk kører hele forberedelsen uden at skrive i e-conomic:
      // 1) MappingKilde udfyldes (kun tomme felter), 2) kontrol mod e-conomic (periode fra trin 3), 3) EconAgents dashboard:
      // Dashboard.xlsx og CSV-importfiler til det, der mangler. En fejl i ét trin stopper ikke de næste.
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/analyse$/.exec(p))) {
        await laesJson(req);
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        const omfang = omfangFor(st, m[1]);
        let periode = null; try { const k = aktivKonvertering(st, m[1]); periode = k ? { fra: k.fra, til: k.til } : null; } catch {}
        const fejl = e => ({ ok: false, fejl: String(e?.message || e).slice(0, 500) });
        const start = Date.now();
        let mapping; try { K.kopierMappingSkabelon(st, m[1]); mapping = await opretMappingKilde(m[1], st, { omfang }); } catch (e) { mapping = fejl(e); }
        let kontrolR; try { kontrolR = await kontrol(m[1], st, { periode }); try { K.gemStatus(m[1], { firmanavn: kontrolR.firmanavn || null, kontrol: { status: kontrolR.status, fejl: kontrolR.fund.filter(f => f.niveau === 'STOP').length, bemaerkninger: kontrolR.fund.filter(f => f.niveau !== 'STOP').length, tid: kontrolR.kontrolleret } }); } catch {} } catch (e) { kontrolR = fejl(e); }
        let stamdata; try { stamdata = await kontrolStamdata(m[1], st, await hentEconomicStamdata(m[1]), { omfang, periode }); } catch (e) { stamdata = fejl(e); }
        console.log(`${new Date().toLocaleString('da-DK')} Analyse af ${m[1]} (${s.navn}): MappingKilde ${mapping.ok ? 'ok' : 'fejl'}, kontrol ${kontrolR.status || 'fejl'}, importfiler ${stamdata.ok ? 'ok' : 'fejl'}`);
        return json(res, 200, { mapping, kontrol: kontrolR, stamdata, omfang, varighedSek: Math.round((Date.now() - start) / 1000) });
      }
      // v0.9.9: Nulstil import (tilbagekald periode) – EconAgents kontrollerede tilbagekaldelse. Sletter intet i e-conomic.
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/tilbagekald\/(forbered|udfoer)$/.exec(p))) {
        const b = await laesJson(req);
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        if (igang().some(x => x.aftale === m[1])) throw new Error('Der kører allerede noget for aftalen. Vent, til det er færdigt.');
        const k = hentKonverteringer(st, m[1]).konverteringer.find(x => x.id === String(b.id || ''));
        if (!k) throw new Error('Konverteringen findes ikke.');
        const TB = await import('./tilbagekald.mjs');
        if (m[2] === 'forbered') return json(res, 200, await TB.forberedTilbagekald(m[1], st, k));
        const r = await TB.udfoerTilbagekald(m[1], st, k, { planHash: b.planHash, bekraeftelse: b.bekraeftelse, bruger: s.navn });
        registrerTilbagekald(st, m[1], k.id, { bruger: s.navn, linjer: r.linjer, grupper: r.grupper, periode: r.periode });
        console.log(`${new Date().toLocaleString('da-DK')} Import nulstillet for ${m[1]} (${k.navn}) af ${s.navn}: ${r.grupper} bilagsgrupper, ${r.linjer} linjer`);
        return json(res, 200, { ok: true, ...r });
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/stamdata-seneste$/.exec(p))) {
        await laesJson(req);
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        return json(res, 200, senesteStamdata(st) || { ingen: true });
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/aaben$/.exec(p))) {
        const b = await laesJson(req);
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        return json(res, 200, aabn(st, m[1], b));
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/moms-valg$/.exec(p))) {
        const b = await laesJson(req);
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        return json(res, 200, await gemMomsValg(m[1], st, b.valg, await hentGyldigeMomskoder(m[1])));
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/mappingkilde-opret$/.exec(p))) {
        await laesJson(req);
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        K.kopierMappingSkabelon(st, m[1]); // v0.9.2: skabelonen ligger hos kunden, også hvis udfyldningen fejler
        return json(res, 200, await opretMappingKilde(m[1], st, { omfang: omfangFor(st, m[1]) }));
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/(bilagsdiagnose|kladde-sammenligning)$/.exec(p))) {
        await laesJson(req);
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        return json(res, 200, m[2] === 'bilagsdiagnose' ? bilagsdiagnose(st) : await sammenlignKladde(m[1], st));
      }
      if (req.method === 'POST' && (m = /^\/api\/aftale\/(\d+)\/(efterkontrol|importhistorik)$/.exec(p))) {
        await laesJson(req);
        const st = K.stierForAftale(m[1], I.hent().klientdataRod);
        if (!st) throw new Error('Kundenummeret er ikke angivet for aftalen.');
        return json(res, 200, m[2] === 'efterkontrol' ? await efterkontrol(m[1], st) : kopierHistorikFraEconAgent(I.hent().econagentMappe, m[1], st));
      }
      if (req.method === 'POST' && p === '/api/indstillinger') {
        kunAdmin();
        const b = await laesJson(req);
        if (typeof b.gfinansServer === 'string') return json(res, 200, I.gem({ gfinansServer: b.gfinansServer }));
        const rod = String(b.klientdataRod || '').trim();
        if (rod) { let st; try { st = fs.statSync(rod); } catch { throw new Error(`Mappen findes ikke: ${rod}`); } if (!st.isDirectory()) throw new Error(`Stien er ikke en mappe: ${rod}`); }
        return json(res, 200, I.gem({ klientdataRod: rod }));
      }
      if (req.method === 'POST' && p === '/api/migrer') {
        kunAdmin();
        const b = await laesJson(req);
        const r = await migrerFraEconAgent(b.econagentMappe);
        I.gem({ econagentMappe: String(b.econagentMappe || '') });
        return json(res, 200, { aftaler: r.aftaler, gamleSprunget: r.gamleSprunget });
      }
      return svar(res, 404, 'text/plain; charset=utf-8', 'Siden findes ikke.');
    } catch (e) {
      return json(res, e.status === 403 ? 403 : 400, { fejl: String(e.message || e).slice(0, 500) });
    }
  });
}

async function main() {
  const port = Number(process.env.PORT || I.hent().port || 3071);
  try { L.tag(laasFil()); } catch (e) { console.error(e.message); process.exit(2); }
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0));
  lavServer({ port }).listen(port, '127.0.0.1', () => {
    console.log(`${new Date().toLocaleString('da-DK')} ${NAVN} v${VERSION} kører på http://localhost:${port} (kun denne maskine). Stop under ⚙ Programindstillinger. GFinans-server: ${I.hent().gfinansServer || '(ikke angivet)'}.`);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
