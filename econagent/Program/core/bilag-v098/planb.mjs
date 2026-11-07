import fs from 'node:fs';
import path from 'node:path';
import { matchesTargetCells } from './ui-target.mjs';


async function visible(loc) { return loc.isVisible().catch(() => false); }
function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

async function saveUiDiagnostics(page, diagnosticsDir, stem) {
  fs.mkdirSync(diagnosticsDir, { recursive: true });
  await page.screenshot({ path: path.join(diagnosticsDir, `${stem}.png`), fullPage: true }).catch(() => {});
  const safeHtml = await page.evaluate(() => {
    const doc = document.documentElement.cloneNode(true);
    doc.querySelectorAll('script').forEach(e => e.remove());
    doc.querySelectorAll('input').forEach(e => { if (['hidden','password','email'].includes(e.type)) e.setAttribute('value','[redacted]'); });
    doc.querySelectorAll('*').forEach(e => { for (const a of [...e.attributes]) if (/token|secret|password|^on/i.test(a.name)) e.removeAttribute(a.name); });
    return doc.outerHTML;
  }).catch(() => '');
  fs.writeFileSync(path.join(diagnosticsDir, `${stem}.html`), safeHtml, 'utf8');
  const controls = await page.evaluate(() => {
    const vis = e => { const r=e.getBoundingClientRect(), c=getComputedStyle(e); return r.width>1 && r.height>1 && c.display!=='none' && c.visibility!=='hidden'; };
    return [...document.querySelectorAll('button,a,input,[role="button"],[role="menuitem"],tr,[role="row"]')]
      .filter(vis).map((e,i)=>({i,tag:e.tagName,text:(e.innerText||e.textContent||'').replace(/\s+/g,' ').trim().slice(0,500),aria:e.getAttribute('aria-label')||'',title:e.getAttribute('title')||'',type:e.getAttribute('type')||''})).slice(0,1000);
  }).catch(() => []);
  fs.writeFileSync(path.join(diagnosticsDir, `${stem}-controls.json`), JSON.stringify(controls, null, 2), 'utf8');
}

function safeRequestUrl(raw) {
  try {
    const u=new URL(String(raw));
    return u.origin+u.pathname;
  } catch { return String(raw||'').split('?')[0].slice(0,500); }
}

function beginUploadTrace(page) {
  const events=[];
  const onResponse=response=>{
    try {
      const req=response.request();
      const method=String(req.method()||'').toUpperCase();
      if(!['POST','PUT','PATCH','DELETE'].includes(method))return;
      events.push({type:'response',method,status:response.status(),url:safeRequestUrl(response.url()),at:new Date().toISOString()});
    } catch {}
  };
  const onFailed=req=>{
    try {
      const method=String(req.method()||'').toUpperCase();
      if(!['POST','PUT','PATCH','DELETE'].includes(method))return;
      events.push({type:'requestfailed',method,url:safeRequestUrl(req.url()),failure:req.failure()?.errorText||'',at:new Date().toISOString()});
    } catch {}
  };
  page.on('response',onResponse);
  page.on('requestfailed',onFailed);
  return {
    events,
    stop(){
      page.off('response',onResponse);
      page.off('requestfailed',onFailed);
    }
  };
}

async function dismissOverlays(page) {
  const candidates = [
    page.locator('#react-joyride-portal button[data-action="close"]').first(),
    page.locator('#react-joyride-portal [data-test-id="button-close"]').first(),
    page.getByRole('button', { name: /^(Luk|Close|Spring over|Skip|Færdig|Done|OK)$/i }).first()
  ];
  for (const c of candidates) if (await visible(c)) { await c.click({ force:true }).catch(()=>{}); await page.waitForTimeout(300); }
}

async function findJournalSearch(page) {
  const candidates = [
    page.getByPlaceholder(/Søg|Search/i).first(),
    page.locator('input[type="search"]').first(),
    page.locator('input[placeholder*="Søg" i], input[placeholder*="Search" i]').first()
  ];
  for (const c of candidates) if (await visible(c)) return c;
  return null;
}

// v2.3.1: Udfylder kun soegefeltet, naar vaerdien er en anden end den aktuelle.
// Returnerer 'same' (filter allerede aktivt), 'filled' eller false (intet soegefelt).
async function filterJournal(page, value) {
  const search = await findJournalSearch(page);
  if (!search) return false;
  const current = await search.inputValue().catch(() => null);
  if (current === String(value)) return 'same';
  await search.fill(String(value));
  return 'filled';
}

async function clearJournalFilter(page) {
  const search = await findJournalSearch(page);
  if (!search) return;
  await search.fill('');
  await page.waitForTimeout(250);
}

// Laeser synlige raekkers dedikerede bilags-/datoceller i eet browserkald.
async function readVisibleRows(table) {
  return table.evaluate(el => {
    const vis = e => { const r=e.getBoundingClientRect(), c=getComputedStyle(e); return r.width>0 && r.height>0 && c.visibility!=='hidden' && c.display!=='none'; };
    const out = [];
    el.querySelectorAll('tr,[role="row"]').forEach((row, i) => {
      if (!vis(row)) return;
      const vc = row.querySelector('[data-cell-id="voucherNumber"]');
      const dc = row.querySelector('[data-cell-id="date"]');
      if (!vc || !dc) return;
      out.push({ i, v: vc.innerText, d: dc.innerText });
    });
    return out;
  }).catch(() => []);
}

// Returner den aktuelle DOM-raekke uden at genbruge nth()-positionen fra et tidligere
// scan. e-conomic virtualiserer tabellen og kan genbruge samme række-position til et
// andet bilag under rendering. Vi markerer derfor det element, der matcher
// bilagsnummer+dato atomisk i browseren og slår derefter op på markøren.
async function locateCurrentTargetRow(table, voucherNumber, sourceDate) {
  const token = `econagent-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const marked = await table.evaluate((el, { voucher, targetDate, token }) => {
    const vis = e => { const r=e.getBoundingClientRect(), c=getComputedStyle(e); return r.width>0 && r.height>0 && c.visibility!=='hidden' && c.display!=='none'; };
    const normalizeVoucher = v => {
      const s=String(v||'').trim();
      if(!/^\d+$/.test(s))return null;
      return s.replace(/^0+(?=\d)/,'');
    };
    const normalizeDate = v => {
      const s=String(v||'').trim();
      const m=/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2}|\d{4})$/.exec(s);
      if(!m)return s;
      const y=m[3].length===2?2000+Number(m[3]):Number(m[3]);
      return `${y}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
    };
    const wantVoucher=normalizeVoucher(voucher);
    for(const row of el.querySelectorAll('tr,[role="row"]')){
      if(!vis(row))continue;
      const vc=row.querySelector('[data-cell-id="voucherNumber"]');
      const dc=row.querySelector('[data-cell-id="date"]');
      if(!vc||!dc)continue;
      if(normalizeVoucher(vc.innerText)!==wantVoucher)continue;
      if(normalizeDate(dc.innerText)!==targetDate)continue;
      row.setAttribute('data-econagent-target',token);
      return true;
    }
    return false;
  }, { voucher:String(voucherNumber), targetDate:String(sourceDate||''), token }).catch(()=>false);
  if(!marked)return null;
  const row=table.locator(`[data-econagent-target="${token}"]`).first();
  if(!(await row.count()))return null;
  return row;
}

export async function findTargetRow(page, table, voucherNumber, accountingYear, sourceDate, info = {}) {
  const voucher = String(voucherNumber);
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(sourceDate || ''));
  const scan = async () => {
    const hits = (await readVisibleRows(table)).filter(r => matchesTargetCells(r.v, r.d, voucher, sourceDate));
    if (!hits.length) return null;
    const row = await locateCurrentTargetRow(table, voucher, sourceDate);
    if (!row) return null;
    const vc = row.locator('[data-cell-id="voucherNumber"]').first();
    const dc = row.locator('[data-cell-id="date"]').first();
    if (!(await vc.count()) || !(await dc.count())) return null;
    return matchesTargetCells(await vc.innerText(), await dc.innerText(), voucher, sourceDate) ? row : null;
  };
  // Efter nyt filter: mindst 300 ms ro, derefter scan hver 100 ms i op til 1,5 s.
  // Et fund skal staa paa samme raekke i to scan i traek, foer det bruges.
  const scanAfterFilter = async state => {
    if (state === 'same') return scan();
    const start = Date.now();
    await page.waitForTimeout(300);
    let consecutive = 0;
    while (Date.now() - start < 1500) {
      const found = (await readVisibleRows(table)).some(r => matchesTargetCells(r.v, r.d, voucher, sourceDate));
      consecutive = found ? consecutive + 1 : 0;
      if (consecutive >= 2) return scan();
      await page.waitForTimeout(100);
    }
    return consecutive ? scan() : null;
  };

  // Bilagsnummer foerst: et bilagsnummer giver normalt langt faerre raekker end
  // en dato og reducerer derfor risikoen for virtualisering/gen-rendering i e-conomic.
  // Datoen bruges stadig som obligatorisk identitetskontrol i matchesTargetCells().
  const state = await filterJournal(page, voucher);
  if (state) {
    const hit = await scanAfterFilter(state);
    if (hit) { info.method = 'bilagsnr'; return hit; }
  }
  const searchDate = dm ? `${dm[3]}.${dm[2]}.${dm[1].slice(-2)}` : '';
  if (searchDate) {
    const dateState = await filterJournal(page, searchDate);
    if (dateState) { const hit = await scanAfterFilter(dateState); if (hit) { info.method = 'dato-fallback'; return hit; } }
  }

  // Fallback hvis søgefeltet ikke findes/ikke filtrerer: scroll gennem den virtualiserede tabel.
  info.method = 'scroll';
  await clearJournalFilter(page).catch(()=>{});
  let hit = await scan();
  if (hit) return hit;
  for (let step=0; step<120 && !hit; step++) {
    await page.evaluate(({step}) => {
      const candidates=[...document.querySelectorAll('div,section,main')]
        .filter(e=>e.scrollHeight>e.clientHeight+100 && getComputedStyle(e).overflowY!=='hidden');
      const s=candidates.sort((a,b)=>(b.clientHeight*b.clientWidth)-(a.clientHeight*a.clientWidth))[0];
      if (s) s.scrollTop=Math.min(s.scrollHeight, step*450); else window.scrollTo(0, step*450);
    }, {step}).catch(()=>{});
    await page.waitForTimeout(70);
    hit = await scan();
  }
  return hit;
}

export async function findAttachmentAction(row) {
  const controls = row.locator('[data-cell-id="imageId"] button,[data-cell-id="imageId"] a,[data-cell-id="imageId"] [role="button"]');
  const n = await controls.count();
  const visibleControls = [];
  for (let i=0;i<n;i++) {
    const c=controls.nth(i); if (!(await visible(c))) continue;
    visibleControls.push(c);
    const meta = `${await c.getAttribute('aria-label').catch(()=> '')} ${await c.getAttribute('title').catch(()=> '')} ${await c.innerText().catch(()=> '')}`;
    if (/tilføj.*bilag|vedhæft|attach|add.*attachment/i.test(meta)) return c;
  }
  // e-conomic kan vise bilagsknappen som et rent ikon uden tekst/aria-label.
  // imageId er den dokumenterede bilagscelle; kun hvis præcis én synlig kontrol
  // findes i cellen, er det sikkert at bruge den som fallback.
  if (visibleControls.length === 1) return visibleControls[0];
  return null;
}

function computerOptionCandidates(page) {
  // v2.3.1: e-conomic viser popoveren "Tilføj bilag" med linket "Fra computeren".
  // "Fra Inbox" matcher ingen af kandidaterne.
  return [
    page.getByRole('button', { name: /fra (din )?computer|vælg.*computer|upload.*computer/i }).last(),
    page.getByRole('link', { name: /^\s*fra (din )?computer(en)?\s*$/i }).last(),
    page.getByRole('menuitem', { name: /fra (din )?computer|vælg.*computer|upload/i }).last(),
    page.getByText(/^(Fra (din )?computer(en)?|Vælg bilag fra computer(en)?|Upload fra computer(en)?)$/i).last()
  ];
}

// v2.3.1: Venter paa det, der kommer foerst (filvaelger, synligt filinput eller
// "Fra computeren"), i stedet for en fast timeout paa 1,8 s foer menuen undersoeges.
// Returnerer den anvendte vej: 'direkte', 'input' eller 'menu'.
export async function selectFileAfterAction(page, action, filePath, beforeSend = async () => {}, { timeout = 5000 } = {}) {
  // Et generelt input[type=file] er ikke sikkert i e-conomics SPA: skjulte/stale
  // inputs kan blive liggende i DOM'en og acceptere setInputFiles() uden at starte
  // den faktiske bilagsupload. Derfor accepterer vi kun et filechooser-event, der
  // kommer direkte fra det aktuelle klik.
  let chooser = null;
  const chooserPromise = page.waitForEvent('filechooser', { timeout }).then(c => { chooser = c; return c; }).catch(() => null);
  await action.click({ timeout: 10000, force: true });

  const options = computerOptionCandidates(page);
  let option = null;
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (chooser) break;
    for (const c of options) if (await visible(c)) { option = c; break; }
    if (option) break;
    await page.waitForTimeout(100);
  }

  if (chooser) {
    await beforeSend();
    await chooser.setFiles(filePath);
    return 'direkte';
  }
  if (!option) throw new Error('PLAN B: Kunne ikke finde valget "Fra computer" efter klik på bilagsikonet.');

  // Vigtigt: start lytteren FOER klik på "Fra computeren", og brug kun den chooser
  // dette klik udløser. Ingen fallback til et eksisterende input[type=file].
  const chooser2Promise = page.waitForEvent('filechooser', { timeout }).catch(() => null);
  await option.click({ force:true });
  const chooser2 = await chooser2Promise;
  void chooserPromise;
  if (!chooser2) throw new Error('PLAN B: "Fra computer" udløste ingen aktiv filvælger. Ingen fil sendes; forsøget kan gentages sikkert.');

  await beforeSend();
  await chooser2.setFiles(filePath);
  return 'menu';
}

export async function attachDraftDocumentsViaUi({ root, secrets, settings, journal, items, diagnosticsDir, log, beforeSend = async () => {}, afterSend = async () => false, onResult = async () => {} }) {
  const { launchAgentBrowser, switchAgreement } = await import('../browser-auth.mjs');
  const ctx = await launchAgentBrowser(root);
  const resultsByKey = new Map();
  let page = null;
  let anyStarted = false;
  const timing = { n: 0, total: 0 };
  const sec = ms => (ms / 1000).toFixed(2).replace('.', ',');
  const itemKey = item => `${item.accountingYear}|${item.voucherNumber}|${item.physicalRef}|${item.localPath}`;
  try {
    page = ctx.pages()[0] || await ctx.newPage();
    await switchAgreement(page, secrets, settings, log);
    const journalNumber = Number(journal.journalNumber);
    const journalName = String(journal.name || '');
    const journalUrl = `https://secure.e-conomic.com/accounting/journals/${journalNumber}`;
    let table = null;

    const openJournalTable = async ({ retryPass = 0 } = {}) => {
      if (retryPass) log(`PLAN B RETRY PASS ${retryPass}: Nulstiller UI og genåbner kassekladde '${journalName}' ...`);
      else log(`PLAN B BILAG: Åbner kassekladde '${journalName}' (nr. ${journalNumber}) ...`);

      await page.goto(journalUrl, { waitUntil:'domcontentloaded', timeout:120000 }).catch(()=>{});
      await page.waitForTimeout(retryPass ? 2000 : 3000);
      await dismissOverlays(page);
      table = page.locator(`#editable-draft-entries-table-${journalNumber}, table[data-taco^="table"]`).first();

      const tWait = Date.now();
      const tableVisible = await table.waitFor({ state: 'visible', timeout: 60000 }).then(() => true).catch(() => false);
      if (!tableVisible) {
        await saveUiDiagnostics(page, diagnosticsDir, retryPass ? `planb-retry-${retryPass}-journal-table-not-found` : 'planb-journal-table-not-found');
        throw new Error(`PLAN B STOP: Kassekladde-tabellen '${journalName}' blev ikke fundet inden for 60 s.`);
      }

      const ready = await page.locator(`#editable-draft-entries-table-${journalNumber}[data-table-status="ready"], table[data-taco^="table"][data-table-status="ready"]`).first()
        .waitFor({ state: 'attached', timeout: 30000 }).then(() => true).catch(() => false);
      const waited = ((Date.now() - tWait) / 1000).toFixed(1).replace('.', ',');
      if (retryPass) log(`PLAN B RETRY PASS ${retryPass}: Kassekladde-tabellen er ${ready ? 'klar' : 'synlig (status ready ikke set)'} efter ${waited} s.`);
      else log(`PLAN B BILAG: Kassekladde-tabellen er ${ready ? 'klar' : 'synlig (status ready ikke set)'} efter yderligere ${waited} s.`);

      if (!(await table.locator('th[data-cell-id="voucherNumber"]').count()) || !(await table.locator('th[data-cell-id="date"]').count())) {
        throw new Error('PLAN B STOP: De dokumenterede bilags-/datofelter findes ikke i kladden. Ingen gaettet raekkematch.');
      }
      return table;
    };

    await openJournalTable();

    const touched = new Set();
    const maxPasses = 3;
    let pendingItems = [...items];

    for (let pass = 1; pass <= maxPasses && pendingItems.length; pass++) {
      if (pass > 1) await openJournalTable({ retryPass: pass });
      const retryItems = [];

      for (const item of pendingItems) {
        const key = `${item.accountingYear}|${item.voucherNumber}`;
        let started = false;
        // e-conomics kladdetabel er virtualiseret. Vi maa derfor ikke stole paa en
        // tidligere locator til raekken: identiteten genfindes fra bunden lige foer
        // filen sendes.
        const checkIdentity = async () => {
          const verifyInfo = {};
          const freshRow = await findTargetRow(page, table, item.voucherNumber, item.accountingYear, item.date, verifyInfo);
          if (!freshRow) throw new Error('PLAN B STOP: Maalraekken kunne ikke genfindes lige foer filsendelse. Ingen fil sendes.');
          const vc = freshRow.locator('[data-cell-id="voucherNumber"]').first();
          const dc = freshRow.locator('[data-cell-id="date"]').first();
          if (!matchesTargetCells(await vc.innerText(), await dc.innerText(), item.voucherNumber, item.date)) {
            throw new Error('PLAN B STOP: Maalraekken skiftede dato/bilagsnummer. Ingen fil sendes.');
          }
          return freshRow;
        };
        // Identiteten er allerede kontrolleret umiddelbart foer klik paa den
        // konkrete "Tilfoej bilag"-knap. Naar filvaelgeren foerst er aaben, maa vi
        // IKKE genfiltrere/genfinde tabellen: det kan unmount'e raekken og dens
        // file-input, saa chooser.setFiles() teknisk lykkes uden at e-conomic
        // starter en upload. Fra dette punkt markeres kun checkpoint og filen sendes.
        const guardedSend = async () => { await beforeSend(item); started = true; };
        const t0 = Date.now();
        const findInfo = {};
        let tFound = t0, tSent = t0, filePathKind = '';

        try {
          log(`PLAN B${pass > 1 ? ` RETRY ${pass}` : ''}: Finder bilag ${item.voucherNumber}/${item.accountingYear} dato ${item.date || '?'} | ref ${item.physicalRef} ...`);
          await dismissOverlays(page);
          const row = await findTargetRow(page, table, item.voucherNumber, item.accountingYear, item.date, findInfo);
          tFound = Date.now();
          if (!row) throw new Error(`PLAN B: Bilag ${item.voucherNumber}/${item.accountingYear} blev ikke fundet i den synlige kladde.`);
          await row.scrollIntoViewIfNeeded().catch(()=>{});

          if (!touched.has(key)) {
            // Genfind raekke og bilagsknap umiddelbart foer klik. Den locator vi
            // fandt under soegningen kan allerede vaere blevet erstattet af React.
            const clickRow = await checkIdentity();
            await clickRow.scrollIntoViewIfNeeded().catch(()=>{});
            const action = await findAttachmentAction(clickRow);
            if (!action) throw new Error(`PLAN B: Plus/Vedhæft-ikon blev ikke fundet paa en frisk genfundet raekke for bilag ${item.voucherNumber}/${item.accountingYear}.`);
            const trace=beginUploadTrace(page);
            let confirmed=false;
            try {
              filePathKind = await selectFileAfterAction(
                page, action, item.localPath, guardedSend,
                { timeout: pass === 1 ? 5000 : 8000 }
              );
              // setFiles() betyder kun, at browseren har modtaget filen. Hvis vi
              // filtrerer videre med det samme, kan e-conomics asynkrone upload blive
              // afbrudt af tabel-renderingen. Vent derfor på backend-bekræftelse (eller
              // timeout) før næste bilag berøres.
              confirmed = await afterSend(item);
            } finally {
              trace.stop();
            }
            if (confirmed) {
              log(`PLAN B: ${item.voucherNumber}/${item.accountingYear} | ref ${item.physicalRef} er bekraeftet i e-conomic foer naeste bilag.`);
            } else {
              const stem=`planb-unconfirmed-${item.accountingYear}-${item.voucherNumber}-${item.physicalRef}`.replace(/[^0-9A-Za-z_-]/g,'_');
              fs.writeFileSync(path.join(diagnosticsDir,`${stem}-network.json`),JSON.stringify(trace.events,null,2),'utf8');
              await saveUiDiagnostics(page,diagnosticsDir,stem);
              const summary=trace.events.map(e=>e.type==='response'?`${e.method} ${e.status} ${e.url}`:`${e.method} FEJL ${e.url} ${e.failure||''}`).join(' | ');
              log(`PLAN B: ${item.voucherNumber}/${item.accountingYear} | ref ${item.physicalRef} er endnu ikke bekraeftet. Netvaerk: ${summary||'ingen POST/PUT/PATCH/DELETE registreret'}.`);
            }
          } else {
            throw new Error('PLAN B STOP: Flere uploads paa samme maal kraever manuel kontrol.');
          }

          tSent = Date.now();
          if (started) anyStarted = true;
          await page.waitForTimeout(800);
          touched.add(key);
          const result = { item, ok:true, started, pass };
          resultsByKey.set(itemKey(item), result);
          await onResult(result);
          const tEnd = Date.now();
          timing.n++; timing.total += tEnd - t0;
          log(`PLAN B BILAG: ${item.voucherNumber}/${item.accountingYear} | ref ${item.physicalRef} -> sendt via UI${pass > 1 ? ` i retry-pass ${pass}` : ''}. [tid: soeg ${sec(tFound - t0)} s (${findInfo.method || '?'}) | ikon+fil ${sec(tSent - tFound)} s (${filePathKind || '?'}) | i alt ${sec(tEnd - t0)} s]`);
        } catch (e) {
          if (started) anyStarted = true;
          const error = String(e.message || e);
          const stem = `planb-attach-failed-pass${pass}-${item.accountingYear}-${item.voucherNumber}-${item.physicalRef}`.replace(/[^0-9A-Za-z_-]/g,'_');
          await saveUiDiagnostics(page, diagnosticsDir, stem);

          if (!started && pass < maxPasses) {
            retryItems.push(item);
            log(`PLAN B RETRY: ${item.voucherNumber}/${item.accountingYear} | ref ${item.physicalRef} fejlede i pass ${pass}: ${error} Forsøges igen efter UI-reset.`);
          } else {
            const result = { item, ok:false, started, error, pass };
            resultsByKey.set(itemKey(item), result);
            await onResult(result);
            log(`PLAN B BILAG FEJL: ${item.voucherNumber}/${item.accountingYear} | ref ${item.physicalRef}: ${error}`);
          }
          await clearJournalFilter(page).catch(()=>{});
        }
      }

      pendingItems = retryItems;
      if (pendingItems.length && pass < maxPasses) {
        log(`PLAN B RETRY: ${pendingItems.length} bilag gaar videre til pass ${pass + 1} af ${maxPasses}.`);
      }
    }

    const results = items.map(item => resultsByKey.get(itemKey(item))).filter(Boolean);
    if (timing.n) log(`PLAN B TID: ${timing.n} bilag sendt, gennemsnit ${sec(timing.total / timing.n)} s pr. bilag.`);
    return results;
  } finally {
    // Lad den sidste upload blive faerdig, foer browseren lukkes (maks. 15 s).
    if (page && anyStarted) {
      log('PLAN B: Venter paa at sidste upload afsluttes, foer browseren lukkes ...');
      await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(()=>{});
    }
    await ctx.close().catch(()=>{});
  }
}
