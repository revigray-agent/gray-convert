// GRAY Convert – engangskopi af adgangen fra EconAgent (B4).
// Bruger EconAgents egne PowerShell-scripts til at læse dens krypterede lager. EconAgent ændres ikke:
// scripts kaldes kun, når de nye (portable) filer findes, så EconAgents automatiske omkodning af gamle DPAPI-filer aldrig udløses.
// Hvert aftaletoken kontrolleres mod GET /self, før det gemmes i Convert. Værdier logges aldrig.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as H from './hemmelig.mjs';
import { CFG, gemToken } from './economic.mjs';

// Accepterer både installationsmappen (fx ...\EconAgent) og dens Program-mappe
export function findProgramMappe(sti) {
  const s = String(sti || '').trim();
  if (!s) throw new Error('Angiv EconAgent-mappen.');
  const kandidater = [path.join(s, 'Program'), s];
  const p = kandidater.find(k => fs.existsSync(path.join(k, 'auth', 'Get-Secrets.ps1')));
  if (!p) throw new Error('Mappen indeholder ikke en EconAgent-installation (Program\\auth\\Get-Secrets.ps1 mangler).');
  return p;
}

function standardPs(programMappe, script, args) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(programMappe, 'auth', script), ...args], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  if (r.error) throw new Error(`PowerShell kunne ikke startes: ${r.error.code || r.error.message}`);
  return { status: r.status, stdout: String(r.stdout || '').replace(/^﻿/, '').trim(), stderr: String(r.stderr || '').trim() };
}

export async function migrerFraEconAgent(sti, { ps = standardPs, platform = process.platform } = {}) {
  if (platform !== 'win32') throw new Error('Adgangen fra EconAgent kan kun hentes på Windows.');
  const programMappe = findProgramMappe(sti);
  const secrets = path.join(programMappe, 'secrets');
  for (const f of ['portable.key', 'auth.portable.json']) {
    if (!fs.existsSync(path.join(secrets, f))) {
      throw new Error(`STOP: EconAgents ${f} findes ikke i ${secrets}. Start EconAgent én gang på den maskine, hvor den er sat op, og prøv igen. Convert ændrer ikke EconAgents filer.`);
    }
  }

  const r = ps(programMappe, 'Get-Secrets.ps1', ['-EconAgentRoot', programMappe]);
  if (r.status !== 0) throw new Error('EconAgents login kunne ikke læses. Kontrollér, at nøglen i EconAgents secrets-mappe passer.');
  let s;
  try { s = JSON.parse(r.stdout); } catch { throw new Error('EconAgent returnerede ikke et gyldigt svar.'); }
  for (const k of ['email', 'password', 'appSecretToken']) if (!s?.[k]) throw new Error(`EconAgents opsætning mangler ${k === 'appSecretToken' ? 'AppSecretToken' : k === 'email' ? 'login-mail' : 'password'}.`);
  H.gem('app', { appSecret: s.appSecretToken, installationUrl: CFG.installationUrl, appName: CFG.appName });
  H.gem('agent', { email: s.email, password: s.password });
  s = null;

  const aftaleMappe = path.join(secrets, 'agreements');
  const filer = fs.existsSync(aftaleMappe) ? fs.readdirSync(aftaleMappe).filter(n => /^\d+\.portable\.json$/.test(n)) : [];
  const aftaler = [];
  for (const f of filer) {
    const nr = f.split('.')[0];
    const t = ps(programMappe, 'Get-AgreementToken.ps1', ['-AgreementNumber', nr, '-EconAgentRoot', programMappe]);
    if (t.status === 2) { aftaler.push({ nr, ok: false, tekst: 'Ikke verificeret i EconAgent – springes over' }); continue; }
    if (t.status !== 0 || !t.stdout) { aftaler.push({ nr, ok: false, tekst: 'Kunne ikke læses' }); continue; }
    try {
      const self = await gemToken(nr, t.stdout);
      aftaler.push({ nr, ok: true, tekst: 'Kontrolleret og gemt', firmanavn: String(self.company?.name || '') });
    } catch (e) { aftaler.push({ nr, ok: false, tekst: e.message }); }
  }
  const gamle = fs.existsSync(aftaleMappe) ? fs.readdirSync(aftaleMappe).filter(n => /^\d+\.dpapi\.json$/.test(n) && !filer.includes(n.replace('.dpapi.', '.portable.'))).map(n => n.split('.')[0]) : [];
  return { programMappe, app: true, agent: true, aftaler, gamleSprunget: gamle };
}
