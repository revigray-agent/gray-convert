// Kopi af GRAY Rapports economic-browser.mjs (regatt v0.14.3), som selv er en kopi af EconAgents browser-auth.mjs (2.6.8). Loginflowet er bevidst uændret.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

export function edgeExecutablePath() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ];
  const found = candidates.find(fs.existsSync);
  if (!found) throw new Error('Microsoft Edge blev ikke fundet.');
  return found;
}

// Reklame-/spørgeskema-overlay fra e-conomics forside (<unless-overlay-...>) dækker knapperne og blokerer klik. Fjernes, så snart det dukker op.
export function fjernUnlessOverlay() {
  const fjern = () => document.querySelectorAll('*').forEach(e => { if (e.tagName.startsWith('UNLESS-')) e.remove(); });
  new MutationObserver(fjern).observe(document, { childList: true, subtree: true });
  fjern();
}

export async function launchAgentBrowser(browserDir) {
  const ctx = await chromium.launchPersistentContext(browserDir, {
    executablePath: edgeExecutablePath(),
    headless: false,
    viewport: null,
    args: ['--window-size=1200,850', '--window-position=80,60']
  });
  await ctx.addInitScript(fjernUnlessOverlay);
  return ctx;
}

function shortUrl(page) {
  try {
    const u = new URL(page.url());
    return `${u.origin}${u.pathname}`;
  } catch { return '(ukendt side)'; }
}

async function waitUntil(page, test, timeoutMs, message) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await test()) return;
    await page.waitForTimeout(500);
  }
  throw new Error(message || 'Tidsgrænsen blev overskredet.');
}

async function safeGoto(page, url) {
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
  } catch (e) {
    const msg = String(e?.message || e);
    if (!/interrupted by another navigation|ERR_ABORTED|Navigation to .* is interrupted/i.test(msg)) throw e;
    await page.waitForTimeout(1500);
  }
}

async function settle(page, maxMs = 12000, stableMs = 1200) {
  const start = Date.now();
  let last = page.url();
  let stableSince = Date.now();
  while (Date.now() - start < maxMs) {
    await page.waitForTimeout(300);
    const current = page.url();
    if (current !== last) {
      last = current;
      stableSince = Date.now();
    } else if (Date.now() - stableSince >= stableMs) {
      return;
    }
  }
}

export async function loginIfNeeded(page, secrets, settings, log) {
  await settle(page);
  log(`Login-kontrol: ${shortUrl(page)}`);

  if (page.url().includes('/Redirect.aspx')) {
    const ok = page.getByRole('button', { name: 'OK', exact: true });
    if (await ok.isVisible().catch(() => false)) await ok.click();
    await settle(page);
  }

  // Bevarer den loginmekanisme som blev verificeret i v0.1.5.
  const econLogin = page.getByText(/Log ind med/i).first();
  if (await econLogin.isVisible().catch(() => false)) {
    const field = page.locator('input[type="email"],input[name="Username"],input[autocomplete="username"],input[type="text"]').filter({ visible: true }).first();
    if (await field.isVisible().catch(() => false)) {
      log('e-conomic loginfelt fundet. Udfylder e-mail ...');
      await field.fill(secrets.email);
      const next = page.getByRole('button', { name: /^(Næste|Next)$/i }).first();
      if (await next.isVisible().catch(() => false)) await next.click();
      await settle(page, 15000, 800);
    }
  }

  if (!page.url().includes('connect.visma.com')) return;

  const user = page.locator('input[name="Username"],input[type="email"],input[autocomplete="username"]').filter({ visible: true }).first();
  if (await user.isVisible().catch(() => false)) {
    log('Visma-brugernavn fundet. Udfylder e-mail ...');
    await user.fill(secrets.email);
    const next = page.getByRole('button', { name: /^(Næste|Next|Fortsæt|Continue)$/i })
      .or(page.locator('input[type="submit"]').filter({ visible: true })).first();
    await next.click();
    await settle(page, 10000, 700);
  }

  const pass = page.locator('input[type="password"]').filter({ visible: true }).first();
  await pass.waitFor({ state: 'visible', timeout: 45000 });
  log('Visma-passwordfelt fundet. Udfylder password ...');
  await pass.fill(secrets.password);
  const sign = page.getByRole('button', { name: /^(Log ind|Sign in|Login)$/i })
    .or(page.locator('input[type="submit"]').filter({ visible: true })).first();
  await sign.click();

  log('Loginoplysninger er indsendt. Gennemfoer eventuel 2FA manuelt i Edge-vinduet.');
  const waitMs = Math.max(1, Number(settings.loginWaitMinutes || 10)) * 60 * 1000;
  await waitUntil(page,
    async () => !page.url().includes('connect.visma.com') && page.url().includes('e-conomic.com'),
    waitMs,
    'Login/2FA blev ikke faerdiggjort inden for den tilladte ventetid.'
  );
  await settle(page);
  log('Login/2FA er registreret som gennemfoert.');
}

export async function openAdminCentral(page, secrets, settings, log) {
  log('Aabner administratoroversigten ...');
  await safeGoto(page, settings.adminCentralUrl);
  await loginIfNeeded(page, secrets, settings, log);

  const quiet = Math.max(1, Number(settings.postLoginQuietSeconds || 5));
  log(`Giver e-conomic ${quiet} sekunders ro ...`);
  await page.waitForTimeout(quiet * 1000);

  const deadline = Date.now() + Math.max(30, Number(settings.adminReadyTimeoutSeconds || 120)) * 1000;
  let lastUrl = '';
  while (Date.now() < deadline) {
    try {
      const current = shortUrl(page);
      if (current !== lastUrl) {
        log(`Administrator-kontrol: ${current}`);
        lastUrl = current;
      }

      if (page.url().includes('connect.visma.com')) {
        await loginIfNeeded(page, secrets, settings, log);
        await page.waitForTimeout(quiet * 1000);
        continue;
      }

      const search = page.getByPlaceholder('Søg...', { exact: true });
      if (page.url().includes('/admin/central') && await search.isVisible().catch(() => false)) {
        await page.waitForTimeout(2000);
        if (page.url().includes('/admin/central') && await search.isVisible().catch(() => false)) {
          log('Administratoroversigten er stabil og klar.');
          return search;
        }
      }
    } catch (e) {
      const msg = String(e?.message || e);
      if (!/Execution context was destroyed|navigation/i.test(msg)) throw e;
      log('e-conomic navigerer stadig. Venter ...');
    }
    await page.waitForTimeout(2000);
  }
  throw new Error('Administratoroversigten blev ikke stabil inden for tidsgrænsen.');
}

export async function switchAgreement(page, secrets, settings, log) {
  const agreement = String(settings.expectedAgreement);
  log(`Vaelger KUN aftale ${agreement} ...`);
  const search = await openAdminCentral(page, secrets, settings, log);
  await search.fill(agreement);
  await search.press('Enter');

  const row = page.getByRole('row').filter({ hasText: agreement });
  await row.waitFor({ state: 'visible', timeout: 30000 });
  const administer = row.getByRole('button', { name: /Administrér|Administer/i })
    .or(row.getByRole('link', { name: /Administrér|Administer/i })).first();
  await administer.click({ timeout: 30000 });

  const quiet = Math.max(1, Number(settings.postAgreementClickQuietSeconds || 5));
  log(`Kundeskift er klikket. Giver e-conomic ${quiet} sekunders ro ...`);
  await page.waitForTimeout(quiet * 1000);

  const deadline = Date.now() + Math.max(30, Number(settings.agreementReadyTimeoutSeconds || 120)) * 1000;
  while (Date.now() < deadline) {
    try {
      const title = await page.title();
      if (title.includes(agreement)) {
        await page.waitForTimeout(2000);
        if ((await page.title()).includes(agreement)) {
          log(`Browserkontekst bekraeftet som aftale ${agreement}.`);
          return;
        }
      }
    } catch (e) {
      const msg = String(e?.message || e);
      if (!/Execution context was destroyed|navigation/i.test(msg)) throw e;
    }
    await page.waitForTimeout(2000);
  }
  throw new Error(`SIKKERHEDSSTOP: Aktiv aftale kunne ikke bekraeftes som ${agreement}.`);
}

function bodySaysAppNotFound(text) {
  const t = String(text || '').toLowerCase();
  return t.includes('appen blev ikke fundet') || t.includes('app was not found');
}

async function extractToken(page) {
  const tokenField = page.locator('#tokenText').first();
  if (await tokenField.isVisible().catch(() => false)) {
    const value = String(await tokenField.inputValue().catch(() => '')).trim();
    if (value.length >= 20) return value;
    const text = String(await tokenField.textContent().catch(() => '')).trim();
    if (text.length >= 20) return text;
  }

  // Fallback kun paa selve grant-siden: find en synlig input/textarea med en token-lignende vaerdi.
  const fields = page.locator('input, textarea');
  const count = await fields.count();
  for (let i = 0; i < count; i++) {
    const f = fields.nth(i);
    if (!(await f.isVisible().catch(() => false))) continue;
    const value = String(await f.inputValue().catch(() => '')).trim();
    if (/^[A-Za-z0-9_-]{30,}$/.test(value)) return value;
  }
  return null;
}

export async function acquireAgreementGrantToken(page, secrets, settings, log) {
  const agreement = String(settings.expectedAgreement);
  await switchAgreement(page, secrets, settings, log);

  const installUrl = `${settings.installationUrl}${settings.installationUrl.includes('?') ? '&' : '?'}locale=da-DK`;
  log(`Aabner den officielle installations-URL for ${settings.appName} ...`);
  await safeGoto(page, installUrl);
  await settle(page, 15000, 1200);
  await loginIfNeeded(page, secrets, settings, log);

  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    try {
      const bodyText = await page.locator('body').innerText().catch(() => '');
      if (bodySaysAppNotFound(bodyText)) {
        throw new Error(`${settings.appName} blev ikke fundet via appens officielle installations-URL.`);
      }

      const tokenNow = await extractToken(page);
      if (tokenNow) return tokenNow;

      const addName = /^\s*(Tilføj app|Add app)\s*$/i;
      const add = page.getByRole('button', { name: addName })
        .or(page.getByRole('link', { name: addName })).first();
      if (await add.isVisible().catch(() => false)) {
        // Sikkerhed: hvis siden viser et aftalenummer, skal det vaere det forventede.
        const numbers = bodyText.match(/\b\d{6,8}\b/g) || [];
        if (numbers.length > 0 && !numbers.includes(agreement)) {
          throw new Error(`SIKKERHEDSSTOP: App-adgangssiden viser ikke den forventede aftale ${agreement}.`);
        }
        const grantLine = bodyText.split(/\r?\n/).find(line => /tilf[oø]jet for brugeren|added for the user/i.test(line));
        if (grantLine) log(`Godkendelsesside: ${grantLine.trim()}`);
        log(`Godkendelsessiden er klar for aftale ${agreement}. Giver e-conomic 5 sekunders ro ...`);
        await page.waitForTimeout(5000);
        log(`${settings.appName} har endnu ikke adgang. Tilfoejer appen til aftale ${agreement} ...`);
        await add.click();
        await page.waitForTimeout(5000);
        continue;
      }
    } catch (e) {
      const msg = String(e?.message || e);
      if (/Execution context was destroyed|navigation/i.test(msg)) {
        await page.waitForTimeout(2000);
        continue;
      }
      throw e;
    }
    await page.waitForTimeout(1500);
  }

  throw new Error('e-conomic returnerede ikke et AgreementGrantToken inden for 90 sekunder.');
}
