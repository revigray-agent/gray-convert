// GRAY Convert – adgang til e-conomic. Kun læsning i v0.1 (GET /self).
// Tokens: AppSecretToken er bundet til appen (EconAgent), AgreementGrantToken til én aftale.
// Et token gemmes kun, når GET /self har bekræftet præcis det forventede aftalenummer. Tokens står aldrig i fejlbeskeder.
import fs from 'node:fs';
import * as H from './hemmelig.mjs';
import { browserMappe } from './stier.mjs';

export const CFG = JSON.parse(fs.readFileSync(new URL('../config/economic.json', import.meta.url), 'utf8'));
export const BASE = () => (process.env.GRAY_CONVERT_ECONOMIC_URL || CFG.apiBaseUrl).replace(/\/$/, '');

// Navne i det krypterede lager – samme som i GRAY Rapport
export function aftaleNavn(nr) {
  if (!/^[1-9]\d{0,11}$/.test(String(nr ?? ''))) throw new Error('Aftalenummer skal være et positivt heltal uden foranstillede nuller.');
  return `aftale-${nr}`;
}

function appSecret() {
  const a = H.hent('app');
  if (!a?.appSecret) throw new Error('AppSecretToken mangler. Hent adgangen fra EconAgent på forsiden.');
  return a.appSecret;
}

export function creds(nr) {
  const grant = H.hent(aftaleNavn(nr));
  if (!grant) throw new Error(`Der er intet token til aftale ${nr}. Hent det med agentbrugeren eller fra EconAgent.`);
  return { app: appSecret(), grant };
}

async function hentSelf({ app, grant }) {
  let res;
  try {
    res = await fetch(`${BASE()}/self`, {
      method: 'GET',
      headers: { 'X-AppSecretToken': app, 'X-AgreementGrantToken': grant, Accept: 'application/json' },
      signal: AbortSignal.timeout(30000),
    });
  } catch (e) { throw new Error(`e-conomic svarer ikke (${e.name === 'TimeoutError' ? 'tidsgrænse' : 'netværksfejl'}).`); }
  const tekst = await res.text();
  let body = null;
  try { body = tekst ? JSON.parse(tekst) : null; } catch { body = null; }
  if (!res.ok) {
    const hint = String(body?.message || body?.errorCode || res.statusText || 'ukendt fejl').slice(0, 200);
    throw new Error(`GET /self fejlede med HTTP ${res.status}: ${hint}`);
  }
  if (!body || body.agreementNumber === undefined || body.agreementNumber === null) throw new Error('GET /self returnerede ikke et aftalenummer.');
  return body;
}

// Tokenet skal høre til den forventede aftale (sikkerhedsregel fra EconAgent)
export async function kontrollerAftale(nr, c) {
  aftaleNavn(nr);
  const self = await hentSelf(c);
  const faktisk = String(self.agreementNumber);
  if (faktisk !== String(nr)) throw new Error(`SIKKERHEDSSTOP: Tokenet hører til aftale ${faktisk}, ikke ${nr}.`);
  return self;
}

// Gem kun et token, der er kontrolleret mod aftalen
export async function gemToken(nr, token) {
  const navn = aftaleNavn(nr);
  const t = String(token || '').trim();
  if (t.length < 20) throw new Error('Tokenet er for kort.');
  const self = await kontrollerAftale(nr, { app: appSecret(), grant: t });
  H.gem(navn, t);
  return self;
}

// Læser aftalen og firmanavnet. Skriver intet.
export async function kontroller(nr) {
  const self = await kontrollerAftale(nr, creds(nr));
  return { aftalenummer: String(self.agreementNumber), firmanavn: String(self.company?.name || ''), kontrolleret: new Date().toISOString() };
}

export function kendteAftaler() {
  return H.liste().map(n => /^aftale-(\d+)$/.exec(n)?.[1]).filter(Boolean).sort((a, b) => Number(a) - Number(b));
}

export function status(nr) {
  let token = false;
  try { token = !!nr && H.findes(aftaleNavn(nr)); } catch { /* ugyldigt nummer */ }
  return { harApp: H.findes('app'), harAgent: H.findes('agent'), token };
}

// Hent token med agentbrugeren (EconAgents loginflow). Kører synligt i Edge på denne pc, fordi e-conomic kan kræve en bekræftelse.
const hentning = { koerer: false, aftale: null, log: [], fejl: null, ok: false, firmanavn: '' };
export function hentTokenStatus() { return { ...hentning, log: hentning.log.slice(-10) }; }

export function startHentToken(nr, { browserModul } = {}) {
  aftaleNavn(nr);
  if (hentning.koerer) throw new Error(`Der hentes allerede token til aftale ${hentning.aftale}.`);
  appSecret();
  const agent = H.hent('agent');
  if (!agent?.email || !agent?.password) throw new Error('Agentens login mangler. Hent adgangen fra EconAgent på forsiden.');
  Object.assign(hentning, { koerer: true, aftale: String(nr), log: [], fejl: null, ok: false, firmanavn: '' });
  const log = t => hentning.log.push(String(t).replace(/(token=)[^&\s]+/gi, '$1[SKJULT]'));
  return (async () => {
    let ctx = null;
    try {
      let m = browserModul;
      if (!m) {
        try { m = await import('./economic-browser.mjs'); } catch (e) { throw new Error(/playwright/i.test(e.message) ? 'Playwright mangler. Start Convert med "Start Convert.cmd", så installeres det.' : e.message); }
      }
      ctx = await m.launchAgentBrowser(browserMappe());
      const page = ctx.pages()[0] || await ctx.newPage();
      const token = await m.acquireAgreementGrantToken(page, agent, { ...CFG, expectedAgreement: String(nr) }, log);
      log('Token modtaget. Kontrollerer GET /self, før det gemmes ...');
      const self = await gemToken(nr, token);
      hentning.firmanavn = String(self.company?.name || '');
      hentning.ok = true;
      log('Tokenet er kontrolleret og gemt.');
    } catch (e) {
      hentning.fejl = String(e.message).replace(/\u001b\[[0-9;]*m/g, '').split(/\r?\n/)[0].slice(0, 400);
    } finally {
      if (ctx) await ctx.close().catch(() => {});
      hentning.koerer = false;
    }
  })();
}
