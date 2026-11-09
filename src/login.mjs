// GRAY Convert – login mod GFinans-serveren (GRAY Rapport v0.17.0+, POST /api/gfinans/login), v0.9.0.
// Brugerne ligger i GRAY Rapport. Convert har sin egen login-side og sin egen session (cookie på localhost).
// Adgangskoden gemmes aldrig og skrives aldrig i log, svar eller filer.
// Husket login (nødadgang): efter et godkendt serverlogin gemmes brugernavn, admin, tidspunkt og en scrypt-hash
// af adgangskoden krypteret lokalt på pc'en (loginFil). Bruges kun, når serveren ikke svarer, og højst 7 dage.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loginFil } from './stier.mjs';
import * as H from './hemmelig.mjs';

export const COOKIE = 'gconvert';
export const SESSION_TID = 7 * 24 * 3600 * 1000;
export const HUSKET_TID = 7 * 24 * 3600 * 1000;
const MAKS_FORSOEG = 5, SPAERRETID = 60 * 1000;

const sessioner = new Map(); // sha256(token) -> { navn, admin, udloeb, husket, gyldigTil }
const forsoeg = new Map();   // lokal spærring for husket login: navn -> { antal, til }

const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const noegleNavn = navn => String(navn).trim().toLowerCase();
const log = linje => console.log(`${new Date().toLocaleString('da-DK')} ${linje}`);

// ---- Sessioner (kun i hukommelsen; nulstilles ved genstart af Convert) ----
export function opretSession(bruger) {
  const token = crypto.randomBytes(32).toString('base64url');
  sessioner.set(sha(token), { navn: bruger.navn, admin: Boolean(bruger.admin), husket: Boolean(bruger.husket), gyldigTil: bruger.gyldigTil || null, udloeb: Date.now() + SESSION_TID });
  return token;
}
function cookieToken(req) {
  const c = String(req.headers.cookie || '');
  for (const del of c.split(';')) { const [k, ...v] = del.trim().split('='); if (k === COOKIE) return v.join('='); }
  return null;
}
export function session(req) {
  const t = cookieToken(req); if (!t) return null;
  const s = sessioner.get(sha(t));
  if (!s) return null;
  if (s.udloeb < Date.now()) { sessioner.delete(sha(t)); return null; }
  return s;
}
export function logUd(req) {
  const t = cookieToken(req); if (t) sessioner.delete(sha(t));
}
export const cookieSaet = token => `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TID / 1000}`;
export const cookieSlet = () => `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;

// ---- Kald til GFinans-serveren ----
// Returnerer { status, data } eller kaster en fejl med .art = 'ingen-forbindelse' | 'tidsgraense' | 'ugyldigt-svar'
export async function serverLogin(server, navn, kode, { timeout = 5000 } = {}) {
  let r;
  try {
    r = await fetch(`${server}/api/gfinans/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ navn, kode, modul: 'Convert' }), signal: AbortSignal.timeout(timeout), redirect: 'manual' });
  } catch (e) {
    const err = new Error('ingen svar'); err.art = (e?.name === 'TimeoutError' || e?.name === 'AbortError') ? 'tidsgraense' : 'ingen-forbindelse'; throw err;
  }
  let data;
  try { data = await r.json(); } catch { data = null; }
  if (!data || typeof data !== 'object' || (r.status === 200 && !(data.ok === true && data.bruger && typeof data.bruger.navn === 'string'))) {
    const err = new Error('ugyldigt svar'); err.art = 'ugyldigt-svar'; err.status = r.status; throw err;
  }
  return { status: r.status, data };
}

// ---- Husket login (lokalt på pc'en) ----
function laesHusket() {
  try { const o = JSON.parse(fs.readFileSync(loginFil(), 'utf8')); return H.dekrypter(o) || { brugere: {} }; }
  catch { return { brugere: {} }; }
}
function skrivHusket(d) {
  fs.mkdirSync(path.dirname(loginFil()), { recursive: true });
  const tmp = loginFil() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(H.krypter(d)), { mode: 0o600 });
  fs.renameSync(tmp, loginFil());
}
function husk(bruger, kode) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(kode), salt, 32);
  const d = laesHusket();
  d.brugere = d.brugere || {};
  d.brugere[noegleNavn(bruger.navn)] = { navn: bruger.navn, admin: Boolean(bruger.admin), tid: Date.now(), salt: salt.toString('base64'), hash: hash.toString('base64') };
  skrivHusket(d);
}
function glem(navn) {
  const d = laesHusket();
  if (d.brugere?.[noegleNavn(navn)]) { delete d.brugere[noegleNavn(navn)]; skrivHusket(d); }
}
function proevHusket(navn, kode) {
  const k = noegleNavn(navn), f = forsoeg.get(k);
  if (f && f.til > Date.now()) return { spaerret: true };
  const b = laesHusket().brugere?.[k];
  if (!b || Date.now() - b.tid > HUSKET_TID) return { ingen: true };
  const ok = crypto.timingSafeEqual(crypto.scryptSync(String(kode), Buffer.from(b.salt, 'base64'), 32), Buffer.from(b.hash, 'base64'));
  if (!ok) {
    const n = (f && f.til <= Date.now() && f.til ? 0 : f?.antal || 0) + 1;
    forsoeg.set(k, { antal: n, til: n >= MAKS_FORSOEG ? Date.now() + SPAERRETID : 0 });
    return { forkert: true };
  }
  forsoeg.delete(k);
  return { bruger: { navn: b.navn, admin: b.admin, husket: true, gyldigTil: new Date(b.tid + HUSKET_TID).toISOString() } };
}

// ---- Login ----
// Returnerer { ok: true, token, bruger } eller { ok: false, status, fejl }
export async function login(server, navn, kode, { timeout = 5000 } = {}) {
  navn = String(navn ?? '').trim(); kode = String(kode ?? '');
  if (!server) return { ok: false, status: 400, fejl: 'GFinans-serveren er ikke angivet.' };
  if (!navn || !kode) return { ok: false, status: 400, fejl: 'Skriv brugernavn og adgangskode.' };
  let svar;
  try { svar = await serverLogin(server, navn, kode, { timeout }); }
  catch (e) {
    if (e.art === 'ugyldigt-svar') { log(`Login: ugyldigt svar fra GFinans-serveren (${server}, HTTP ${e.status}) for ${navn}`); return { ok: false, status: 502, fejl: `GFinans-serveren gav et ugyldigt svar (${server}). Kontrollér adressen.` }; }
    const ikkeSvar = `GFinans-serveren svarer ikke (${server}). Kontrollér, at GRAY Rapport kører med Netværk slået til.`;
    const h = proevHusket(navn, kode);
    if (h.bruger) {
      log(`Login uden server (husket login) for ${h.bruger.navn}, gyldigt til ${h.bruger.gyldigTil} – serveren svarede ikke (${e.art})`);
      return { ok: true, token: opretSession(h.bruger), bruger: h.bruger };
    }
    log(`Login: GFinans-serveren svarede ikke (${e.art}) for ${navn}${h.forkert ? '; husket login afvist' : h.spaerret ? '; husket login spærret' : ''}`);
    if (h.spaerret) return { ok: false, status: 429, fejl: `${ikkeSvar} For mange forkerte forsøg. Prøv igen om lidt.` };
    if (h.forkert) return { ok: false, status: 401, fejl: `${ikkeSvar} Husket login: forkert brugernavn eller adgangskode.` };
    return { ok: false, status: 503, fejl: ikkeSvar };
  }
  const { status, data } = svar;
  if (status === 200) {
    const bruger = { navn: data.bruger.navn, admin: Boolean(data.bruger.admin) };
    try { husk(bruger, kode); } catch (e) { log(`Husket login kunne ikke gemmes: ${e.message}`); }
    log(`Login: ${bruger.navn}${bruger.admin ? ' (admin)' : ''} godkendt af GFinans-serveren`);
    return { ok: true, token: opretSession(bruger), bruger };
  }
  if (status === 401 || status === 403) { try { glem(navn); } catch {} }
  log(`Login afvist af GFinans-serveren for ${navn} (HTTP ${status})`);
  return { ok: false, status, fejl: String(data.fejl || `Login afvist (HTTP ${status}).`).slice(0, 300) };
}

// Kun til test
export function _nulstil() { sessioner.clear(); forsoeg.clear(); }
