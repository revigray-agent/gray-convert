import fs from 'node:fs';
import path from 'node:path';
import { switchAgreement } from './browser-auth.mjs';

function norm(s='') {
  return String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
}

async function visible(locator) { return locator.isVisible().catch(()=>false); }

async function saveUiDiagnostics(page, diagnosticsDir, stem) {
  fs.mkdirSync(diagnosticsDir,{recursive:true});
  await page.screenshot({path:path.join(diagnosticsDir,`${stem}.png`),fullPage:true}).catch(()=>{});
  fs.writeFileSync(path.join(diagnosticsDir,`${stem}.html`),await page.content().catch(()=>''),'utf8');
  const controls=await page.evaluate(()=>{
    const vis=e=>{const r=e.getBoundingClientRect();const cs=getComputedStyle(e);return r.width>1&&r.height>1&&cs.visibility!=='hidden'&&cs.display!=='none'};
    return [...document.querySelectorAll('button,a,input,select,[role="button"],[role="combobox"]')].filter(vis).map((e,i)=>({
      i,tag:e.tagName,text:(e.innerText||e.textContent||'').replace(/\s+/g,' ').trim(),aria:e.getAttribute('aria-label')||'',title:e.getAttribute('title')||'',name:e.getAttribute('name')||'',type:e.getAttribute('type')||''
    })).slice(0,500);
  }).catch(()=>[]);
  fs.writeFileSync(path.join(diagnosticsDir,`${stem}-controls.json`),JSON.stringify(controls,null,2),'utf8');
}


async function dismissJoyrideOverlay(page, log, diagnosticsDir) {
  const portal = page.locator('#react-joyride-portal');
  const portalCount = await portal.count().catch(() => 0);
  if (!portalCount) return false;

  // VIGTIGT: #react-joyride-portal kan have 0x0 som container, selv om
  // tooltip/overlay-børnene er synlige og opsnapper pointer-events. Derfor må
  // vi ikke bruge portal.isVisible() som eneste detektion.
  log('E-conomic guide/popup registreret. Forsøger at lukke den ...');

  const closeCandidates = [
    portal.locator('button[data-action="close"]'),
    portal.locator('[data-test-id="button-close"]'),
    portal.locator('button[aria-label="Close"],button[aria-label="Luk"]'),
    portal.locator('button[title="Close"],button[title="Luk"]'),
    portal.getByRole('button', { name: /^(Luk|Close|Spring over|Skip|Afslut|Done|Færdig|Forstået|Got it|OK)$/i })
  ];

  for (const loc of closeCandidates) {
    const n = await loc.count().catch(() => 0);
    for (let i = 0; i < n; i++) {
      const b = loc.nth(i);
      if (!(await b.isVisible().catch(() => false))) continue;
      const text = (await b.innerText().catch(() => '')) ||
                   (await b.getAttribute('aria-label').catch(() => '')) ||
                   (await b.getAttribute('title').catch(() => ''));
      log(`Lukker e-conomic guide via '${String(text).trim() || 'X/luk-knap'}' ...`);
      await b.click({ timeout: 5000, force: true }).catch(() => {});
      await page.waitForTimeout(600);
      if (!(await page.locator('#react-joyride-portal').count().catch(() => 0))) return true;
      const blockers = await page.locator('#react-joyride-portal [role="dialog"], #react-joyride-portal [data-test-id="tooltip"]').count().catch(() => 0);
      if (!blockers) return true;
    }
  }

  // React-Joyride viser ofte en ikon-knap (X) uden tekst. Find i så fald den
  // lille synlige knap nær øverste højre hjørne af tooltippen og klik den.
  const clickedIconClose = await page.evaluate(() => {
    const portal = document.querySelector('#react-joyride-portal');
    if (!portal) return false;
    const visible = el => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 1 && r.height > 1 && cs.display !== 'none' && cs.visibility !== 'hidden';
    };
    const containers = [...portal.querySelectorAll('[role="dialog"], [data-test-id="tooltip"], div')]
      .filter(visible)
      .map(el => ({el, r: el.getBoundingClientRect()}))
      .filter(x => x.r.width > 180 && x.r.height > 100)
      .sort((a,b) => (a.r.width*a.r.height) - (b.r.width*b.r.height));
    const c = containers[0];
    if (!c) return false;
    const buttons = [...c.el.querySelectorAll('button,[role="button"]')]
      .filter(visible)
      .map(el => ({el, r: el.getBoundingClientRect(), text:(el.innerText||el.textContent||'').trim()}))
      .filter(x => x.r.width <= 70 && x.r.height <= 70)
      .sort((a,b) => {
        const da = Math.abs(c.r.right-a.r.right) + Math.abs(c.r.top-a.r.top);
        const db = Math.abs(c.r.right-b.r.right) + Math.abs(c.r.top-b.r.top);
        return da-db;
      });
    if (!buttons.length) return false;
    buttons[0].el.click();
    return true;
  }).catch(() => false);

  if (clickedIconClose) {
    log('Lukker e-conomic guide via X-knappen i øverste højre hjørne ...');
    await page.waitForTimeout(700);
    const remainingDialog = await page.locator('#react-joyride-portal [role="dialog"], #react-joyride-portal [data-test-id="tooltip"]').count().catch(() => 0);
    if (!remainingDialog) return true;
  }

  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(500);
  const remainingDialog = await page.locator('#react-joyride-portal [role="dialog"], #react-joyride-portal [data-test-id="tooltip"]').count().catch(() => 0);
  if (!remainingDialog) {
    log('E-conomic guide blev lukket med Escape.');
    return true;
  }

  // Sidste sikre fallback: fjern kun onboarding-portalen lokalt i denne fane.
  // Det ændrer ingen e-conomic-data; det fjerner kun hjælpelaget, der ligger
  // oven på kassekladden og blokerer klik.
  await page.evaluate(() => {
    const p = document.querySelector('#react-joyride-portal');
    if (p) p.remove();
  }).catch(() => {});
  await page.waitForTimeout(500);

  if (!(await page.locator('#react-joyride-portal').count().catch(() => 0))) {
    log('E-conomic guide-overlay blev fjernet lokalt fra browserfanen.');
    return true;
  }

  await saveUiDiagnostics(page, diagnosticsDir, 'joyride-overlay-blocking');
  throw new Error('E-conomic guide/popup blokerer stadig siden og kunne ikke lukkes sikkert.');
}

async function findImportButton(page) {
  // e-conomic viser Importér som et ikon i kassekladdens værktøjslinje.
  // VIGTIGT: Match kun klikbare elementer og kun et EKSAKT navn/title.
  // Den tidligere brede [title*="Import"] ramte kundens logo, hvis firmanavnet
  // indeholdt ordet "import".
  const direct=[
    page.getByRole('button',{name:/^Import[eé]r$/i}),
    page.getByRole('link',{name:/^Import[eé]r$/i}),
    page.locator('button[title="Importér"],button[title="Importer"],button[aria-label="Importér"],button[aria-label="Importer"]'),
    page.locator('[role="button"][title="Importér"],[role="button"][title="Importer"],[role="button"][aria-label="Importér"],[role="button"][aria-label="Importer"]'),
    page.locator('a[title="Importér"],a[title="Importer"],a[aria-label="Importér"],a[aria-label="Importer"]')
  ];
  for(const loc of direct){
    const n=await loc.count().catch(()=>0);
    for(let i=0;i<n;i++){
      const x=loc.nth(i);
      if(await visible(x)) return x;
    }
  }

  // Nogle UI-komponenter sætter title/aria-label på SVG/ikonet inde i knappen.
  // Find da den nærmeste klikbare ancestor, men accepter aldrig selve IMG/SVG'en.
  const icon=page.locator('[title="Importér"],[title="Importer"],[aria-label="Importér"],[aria-label="Importer"]');
  const n=await icon.count().catch(()=>0);
  for(let i=0;i<n;i++){
    const el=icon.nth(i);
    if(!await visible(el)) continue;
    const clickable=el.locator('xpath=ancestor-or-self::button[1] | ancestor-or-self::*[@role="button"][1] | ancestor-or-self::a[1]').first();
    if(await visible(clickable)) return clickable;
  }
  return null;
}


async function findTemplateSelect(page) {
  // Observeret e-conomic-flow 24.09.2026:
  // Skabelonen findes som <select id="iTemplate"> på mappingsiden efter
  // CSV-filen er indlæst. Brug dette konkrete felt først; fallback er kun
  // tilladt hvis samme side senere ændrer id men stadig viser et entydigt
  // skabelonfelt.
  const exact = page.locator('#iTemplate').filter({visible:true}).first();
  if (await visible(exact)) return exact;

  const selects = page.locator('select').filter({visible:true});
  const n = await selects.count().catch(() => 0);
  for (let i = 0; i < n; i++) {
    const sel = selects.nth(i);
    const opts = await sel.locator('option').allTextContents().catch(() => []);
    if (opts.some(t => norm(t) === 'agent') || opts.some(t => /^gem som ny/i.test(String(t).trim()))) return sel;
  }
  return null;
}

async function getSelectedTemplateName(select) {
  return String(await select.locator('option:checked').textContent().catch(() => '')).replace(/\s+/g,' ').trim();
}

async function getTemplateState(page) {
  const sel = await findTemplateSelect(page);
  if (!sel) return { mode:'missing', select:null, selected:'', name:'' };
  const selected = await getSelectedTemplateName(sel);
  const value = String(await sel.inputValue().catch(() => ''));
  const nameInput = page.locator('#vcTemplateName').filter({visible:true}).first();
  const name = await visible(nameInput) ? String(await nameInput.inputValue().catch(() => '')).trim() : '';
  if (norm(selected) === 'agent') return { mode:'existing-agent', select:sel, selected, name:'' };
  if (value === '0' && norm(name) === 'agent') return { mode:'new-agent', select:sel, selected, name };
  return { mode:'other', select:sel, selected, name };
}

async function prepareAgentTemplate(page, diagnosticsDir, log) {
  const sel = await findTemplateSelect(page);
  if (!sel) {
    await saveUiDiagnostics(page, diagnosticsDir, 'template-select-not-found');
    throw new Error("SIKKERHEDSSTOP: Skabelonfeltet blev ikke fundet på mappingsiden. Ingen import er gennemført.");
  }

  const options = await sel.locator('option').evaluateAll(opts => opts.map(o => ({
    text:(o.textContent||'').replace(/\s+/g,' ').trim(), value:o.value
  }))).catch(() => []);
  const agent = options.find(o => norm(o.text) === 'agent');

  if (agent) {
    await sel.selectOption(agent.value);
    await page.waitForTimeout(700);
    const state = await getTemplateState(page);
    if (state.mode !== 'existing-agent') {
      await saveUiDiagnostics(page, diagnosticsDir, 'agent-template-not-selected');
      throw new Error(`SIKKERHEDSSTOP: Forventede aktiv skabelon 'Agent', men UI viser '${state.selected || '(tom)'}'.`);
    }
    log("Skabelon valgt og verificeret: Agent");
    return state;
  }

  // Agent findes ikke: opret KUN en ny skabelon ved at vælge den observerede
  // option "Gem som ny" og udfylde det observerede felt #vcTemplateName.
  // e-conomic gemmer den nye skabelon automatisk, når "Importér data" bruges.
  const saveAsNew = options.find(o => /^gem som ny/i.test(o.text));
  if (!saveAsNew) {
    await saveUiDiagnostics(page, diagnosticsDir, 'agent-create-save-as-new-not-found');
    throw new Error("SIKKERHEDSSTOP: 'Agent' mangler og 'Gem som ny' blev ikke fundet. Ingen anden profil røres.");
  }
  await sel.selectOption(saveAsNew.value);
  await page.waitForTimeout(300);
  const nameInput = page.locator('#vcTemplateName').filter({visible:true}).first();
  if (!await visible(nameInput)) {
    await saveUiDiagnostics(page, diagnosticsDir, 'agent-create-name-input-not-found');
    throw new Error("SIKKERHEDSSTOP: Navnefeltet til en ny skabelon blev ikke fundet. Ingen profil er ændret.");
  }
  await nameInput.fill('Agent');
  const state = await getTemplateState(page);
  if (state.mode !== 'new-agent') {
    await saveUiDiagnostics(page, diagnosticsDir, 'agent-create-name-not-confirmed');
    throw new Error("SIKKERHEDSSTOP: Kunne ikke verificere navnet 'Agent' på den nye skabelon.");
  }
  log("Skabelonen 'Agent' findes ikke. Ny skabelon er forberedt som 'Agent' og gemmes først ved 'Importér data'.");
  return state;
}

async function verifyAgentWriteTarget(page, diagnosticsDir, stage) {
  const state = await getTemplateState(page);
  if (state.mode === 'existing-agent' || state.mode === 'new-agent') return state;
  await saveUiDiagnostics(page, diagnosticsDir, `agent-verify-${stage}-failed`);
  throw new Error(`SIKKERHEDSSTOP: Før ${stage} kan EconAgent ikke bevise, at skrive-målet er 'Agent'. Aktiv skabelon: '${state.selected || '(tom)'}'.`);
}

// Observeret destination-rækkefølge på e-conomics Match data-side 24.09.2026:
//   1 Type
//   2 Dato
//   3 Konto/Kunde/Leverandør
//   4 Bilagsnr.
//   5 Tekst
//   6 Beløb (DKK)
//   7 Valuta
//   8 Beløb
//   9 Momskode
//  10 Modkonto
//  11 Modkonto-momskode
//  12 Fakturanr.
//  13 Forfaldsdato
//
// EconAgent-CSV'en har:
//   1 Type, 2 Dato, 3 Bilagsnr., 4 Konto/Kunde/Leverandør, 5 Tekst,
//   6 Beløb (DKK), 7 Beløb (Udenlandsk valuta), 8 Valuta, 9 Fakturanr.
// The only authoritative Agent mapping comes from EconStamdata/Importformat-Master.json.
import {loadImportMaster, validateImportCsv} from '../src/import-master.mjs';
export function importMappingFor(vatMode) {
  if (!['net','gross'].includes(vatMode)) throw new Error(`SIKKERHEDSSTOP: Ukendt momstilstand '${vatMode}'.`);
  const master=loadImportMaster();
  return new Map(Object.entries(master.destinationToSource).map(([destination,source])=>[Number(destination),source]));
}
async function setExactMappings(page, diagnosticsDir, mapping = EXACT_IMPORT_MAPPING) {
  await verifyAgentWriteTarget(page, diagnosticsDir, 'kolonnemapping');

  // Første CSV-række er overskrift og skal altid springes over.
  const skip = page.locator('#iSkipLines').filter({visible:true}).first();
  if (await visible(skip)) {
    await skip.fill('1');
    await skip.dispatchEvent('change').catch(()=>{});
  }

  for (const [dest, source] of mapping.entries()) {
    // Kontroller skrive-målet før hver ændring. Det er bevidst konservativt:
    // en UI-hændelse må aldrig få os til at ændre en anden skabelon.
    await verifyAgentWriteTarget(page, diagnosticsDir, `mapping af felt ${dest}`);
    const sel = page.locator(`#colSource${dest}`).filter({visible:true}).first();
    if (!await visible(sel)) {
      await saveUiDiagnostics(page, diagnosticsDir, `mapping-field-${dest}-not-found`);
      throw new Error(`Kolonnemapping kunne ikke fastlægges: #colSource${dest} blev ikke fundet.`);
    }
    const values = await sel.locator('option').evaluateAll(os => os.map(o => String(o.value))).catch(()=>[]);
    if (!values.includes(String(source))) {
      await saveUiDiagnostics(page, diagnosticsDir, `mapping-field-${dest}-source-${source}-missing`);
      throw new Error(`Kolonnemapping kunne ikke fastlægges: destination ${dest} kan ikke bruge kildekolonne ${source}.`);
    }
    await sel.selectOption(String(source));
    await sel.dispatchEvent('change').catch(()=>{});
  }

  // Kontrollér den faktiske DOM-værdi for alle 13 destinationsfelter.
  const errors=[];
  for (const [dest, source] of mapping.entries()) {
    const val = String(await page.locator(`#colSource${dest}`).inputValue().catch(()=>''));
    if (val !== String(source)) errors.push(`colSource${dest}=${val || '(tom)'} (forventet ${source})`);
  }
  const skipVal = String(await page.locator('#iSkipLines').inputValue().catch(()=>''));
  if (skipVal !== '1') errors.push(`iSkipLines=${skipVal || '(tom)'} (forventet 1)`);

  if (errors.length) {
    await saveUiDiagnostics(page, diagnosticsDir, 'exact-mapping-verification-failed');
    throw new Error(`Kolonnemapping kunne ikke verificeres: ${errors.join(', ')}`);
  }

  await verifyAgentWriteTarget(page, diagnosticsDir, 'efter kolonnemapping');
}

async function verifyMappedPreview(page, diagnosticsDir, vatMode = 'net') {
  // Kontrollér kolonneoverskrifterne i previewets første data-række. Det giver
  // en ekstra uafhængig kontrol af, at Type/Konto/Bilag/Faktura ikke er byttet.
  const rows = page.locator('#previewTable tbody tr');
  const n = await rows.count().catch(()=>0);
  if (n < 4) return; // DOM-verifikationen ovenfor er stadig gældende.

  // Previewets "Data:"-række efterfølges af header-rækken fra CSV'en.
  let headerCells = null;
  for (let i=0;i<n;i++) {
    const row = rows.nth(i);
    const text = norm(await row.innerText().catch(()=>''));
    if (text === 'data:' || text.startsWith('data:')) {
      if (i+1 < n) headerCells = await rows.nth(i+1).locator('td').allTextContents().catch(()=>null);
      break;
    }
  }
  if (!headerCells || headerCells.length < 14) return;
  const got = headerCells.map(x => String(x).replace(/\s+/g,' ').trim());
  const expected = new Map(loadImportMaster().columns.map((label,i)=>[i+1,label]));
  const errors=[];
  for (const [dest, label] of expected.entries()) {
    const actual = got[dest] || '';
    if (norm(actual) !== norm(label)) errors.push(`${dest}: '${actual}' != '${label}'`);
  }
  if (errors.length) {
    await saveUiDiagnostics(page, diagnosticsDir, 'mapped-preview-verification-failed');
    throw new Error(`Preview-verifikation af mapping fejlede: ${errors.join('; ')}`);
  }
}

async function chooseFile(page, csvPath) {
  const input=page.locator('input[type="file"]').filter({visible:true}).first();
  if(await visible(input)){await input.setInputFiles(csvPath);return;}
  const browse=page.getByRole('button',{name:/Gennemse|V[æa]lg fil|Browse|Choose file/i})
    .or(page.getByText(/^(Gennemse|V[æa]lg fil|Browse|Choose file)$/i)).first();
  if(await visible(browse)){
    const chooser=page.waitForEvent('filechooser');
    await browse.click();
    (await chooser).setFiles(csvPath);
    return;
  }
  throw new Error('CSV-filvælgeren blev ikke fundet i importdialogen.');
}

async function clickLoadFile(page) {
  const b=page.getByRole('button',{name:/Indl[æa]s fil|Load file/i})
    .or(page.getByText(/^(Indl[æa]s fil|Load file)$/i)).first();
  if(!await visible(b)) throw new Error("Knappen 'Indlæs fil' blev ikke fundet.");
  await b.click();
  await page.waitForTimeout(1600);
}

async function selectMappingInRow(page,row,headerName,columnNumber){
  const select=row.locator('select').first();
  if(await visible(select)){
    const opts=await select.locator('option').allTextContents();
    let idx=opts.findIndex(t=>norm(t).includes(norm(headerName)));
    if(idx<0) idx=opts.findIndex(t=>new RegExp(`(^|\\D)${columnNumber}(\\D|$)`).test(t));
    if(idx>=0){await select.selectOption({index:idx});return true;}
  }
  const combo=row.locator('[role="combobox"]').filter({visible:true}).first();
  if(await visible(combo)){
    await combo.click();
    await page.waitForTimeout(150);
    let option=page.getByRole('option',{name:new RegExp(headerName.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i')}).first();
    if(!await visible(option)) option=page.getByRole('option',{name:new RegExp(`(^|\\D)${columnNumber}(\\D|$)`) }).first();
    if(await visible(option)){await option.click();return true;}
    await page.keyboard.press('Escape').catch(()=>{});
  }
  return false;
}

async function mapField(page,labelRegex,headerName,columnNumber){
  const rows=page.locator('tr,[role="row"]').filter({hasText:labelRegex});
  for(let i=0;i<await rows.count();i++){
    const row=rows.nth(i); if(!await visible(row))continue;
    if(await selectMappingInRow(page,row,headerName,columnNumber))return true;
  }
  // Fallback for div-based tables: find the label then nearest parent containing a select/combobox.
  const label=page.getByText(labelRegex).filter({visible:true}).first();
  if(await visible(label)){
    let parent=label;
    for(let depth=1;depth<=5;depth++){
      parent=parent.locator('xpath=..');
      if(await selectMappingInRow(page,parent,headerName,columnNumber))return true;
    }
  }
  return false;
}

async function applyMappings(page){
  // Stabilt historisk 1:1-format. Vi mapper kun felter, der har en naturlig
  // modpart i e-conomic. Momskode, modkonto og modkonto-momskode mappes
  // bevidst IKKE, så e-conomic ikke genberegner historisk moms.
  const mappings=[
    [/^Type$/i,'Type',1],
    [/^Dato$/i,'Dato',2],
    [/Bilagsnr/i,'Bilagsnr.',3],
    [/Konto\/Kunde\/Leverandør|Konto.*Kunde.*Leverandør/i,'Konto/Kunde/Leverandør',4],
    [/^Tekst$/i,'Tekst',5],
    [/Beløb.*DKK/i,'Beløb (DKK)',6],
    [/Beløb.*Udenlandsk|Udenlandsk valuta/i,'Beløb (Udenlandsk valuta)',7],
    [/^Valuta$/i,'Valuta',8],
    [/Fakturanr/i,'Fakturanr.',9]
  ];
  const failed=[];
  for(const [label,header,col] of mappings){
    if(!await mapField(page,label,header,col))failed.push(`${header} -> kolonne ${col}`);
  }
  return failed;
}

async function clickFinalImport(page){
  // Bevidst aldrig Bogfør. Kun knapper der tydeligt betyder import/indlæsning.
  const all=page.getByRole('button').filter({visible:true});
  for(let i=0;i<await all.count();i++){
    const b=all.nth(i); const text=norm(await b.innerText().catch(()=>'')); const aria=norm(await b.getAttribute('aria-label').catch(()=>''));
    const s=`${text} ${aria}`;
    if(s.includes('bogfor')||s.includes('book')) continue;
    if(/^importer( posteringer| data)?$/.test(text)||/^import( entries| data)?$/.test(text)||text==='indlæs'||text==='indlaes'){
      await b.click(); return true;
    }
  }
  const txt=page.getByText(/^(Import[eé]r( data)?|Import( data)?|Indl[æa]s)$/i).filter({visible:true}).first();
  if(await visible(txt)){await txt.click();return true;}
  return false;
}

export async function importCsvToExistingJournal({page,secrets,settings,journal,csvPath,diagnosticsDir,log,vatMode='net'}){
  const columnMapping=importMappingFor(vatMode);
  validateImportCsv(csvPath,{vatMode});
  await switchAgreement(page,secrets,settings,log);
  const journalNumber=Number(journal.journalNumber);
  const journalName=String(journal.name||'');
  log(`Åbner kassekladde '${journalName}' (nr. ${journalNumber}) ...`);
  await page.goto(`https://secure.e-conomic.com/accounting/journals/${journalNumber}`,{waitUntil:'domcontentloaded',timeout:120000}).catch(()=>{});
  await page.waitForTimeout(3500);
  const h1=page.locator('h1').filter({hasText:journalName}).first();
  const table=page.locator(`#editable-draft-entries-table-${journalNumber}, table[data-taco^="table"]`).first();
  if(!await visible(h1) && !await visible(table)){
    await saveUiDiagnostics(page,diagnosticsDir,'journal-open-failed');
    throw new Error(`Kassekladden '${journalName}' kunne ikke bekræftes i UI.`);
  }

  await dismissJoyrideOverlay(page,log,diagnosticsDir);
  const importButton=await findImportButton(page);
  if(!importButton){
    await saveUiDiagnostics(page,diagnosticsDir,'import-button-not-found');
    throw new Error("Knappen 'Importér posteringer' blev ikke fundet. UI-diagnostik er gemt.");
  }
  const importMeta=await importButton.evaluate(el=>({tag:el.tagName,title:el.getAttribute('title')||'',aria:el.getAttribute('aria-label')||'',text:(el.innerText||el.textContent||'').trim()})).catch(()=>({}));
  log(`Klikker Importér i værktøjslinjen (${importMeta.tag||'ukendt'}${importMeta.title?`, title=${importMeta.title}`:''}${importMeta.aria?`, aria=${importMeta.aria}`:''}) ...`);
  const browserContext = page.context();
  const pagesBefore = new Set(browserContext.pages());
  try {
    await importButton.click({timeout:10000});
  } catch (e) {
    if (/intercepts pointer events|Timeout/i.test(String(e?.message||e))) {
      await dismissJoyrideOverlay(page,log,diagnosticsDir);
      const retryImportButton = await findImportButton(page);
      if (!retryImportButton) throw new Error("Importér-knappen forsvandt efter lukning af e-conomic-guiden.");
      await retryImportButton.click({timeout:10000, force:true});
    } else throw e;
  }

  // e-conomic åbner CSV-importen i en NY side/fane (legacy importdata.asp).
  // Vent derfor på den nye page og arbejd videre dér. Fallback til samme page,
  // hvis e-conomic en dag ændrer navigationen til samme fane.
  let importPage = null;
  for (let i=0; i<30 && !importPage; i++) {
    for (const p of browserContext.pages()) {
      if (p !== page && !pagesBefore.has(p) && /\/secure\/generelt\/importdata\.asp/i.test(p.url())) { importPage = p; break; }
      if (p !== page && /\/secure\/generelt\/importdata\.asp/i.test(p.url())) { importPage = p; break; }
    }
    if (!importPage && /\/secure\/generelt\/importdata\.asp/i.test(page.url())) importPage = page;
    if (!importPage) await page.waitForTimeout(200);
  }
  if (!importPage) {
    await saveUiDiagnostics(page,diagnosticsDir,'import-page-not-found');
    throw new Error('CSV-importsiden blev ikke fundet efter klik på Importér.');
  }
  await importPage.waitForLoadState('domcontentloaded',{timeout:30000}).catch(()=>{});
  await importPage.bringToFront().catch(()=>{});
  log(`CSV-importside fundet: ${importPage.url()}`);

  const importProfileName = String(settings.importProfileName || 'Agent').trim();
  if (norm(importProfileName) !== 'agent') {
    throw new Error(`SIKKERHEDSSTOP: EconAgent må kun bruge importprofilen 'Agent'. Config angiver '${importProfileName}'. Ingen CSV er indlæst.`);
  }

  // KORREKT observeret flow:
  // 1) På første importside vælges KUN CSV-filen.
  // 2) Klik Indlæs fil.
  // 3) På mappingsiden vælges skabelonen Agent i feltet "Valgte skabelon".
  // Før mappingsiden findes der ikke et sikkert profilvalg.
  try{await chooseFile(importPage,csvPath);}catch(e){await saveUiDiagnostics(importPage,diagnosticsDir,'file-picker-failed');throw e;}
  log(`CSV valgt: ${path.basename(csvPath)}`);
  try{await clickLoadFile(importPage);}catch(e){await saveUiDiagnostics(importPage,diagnosticsDir,'load-file-failed');throw e;}
  log("CSV er indlæst. Mappingsiden er åben. Vælger nu skabelonen 'Agent' ...");

  await prepareAgentTemplate(importPage, diagnosticsDir, log);

  log("Sætter den verificerede EconAgent-mapping i KUN skabelonen 'Agent' ...");
  await setExactMappings(importPage, diagnosticsDir, columnMapping);
  await verifyMappedPreview(importPage, diagnosticsDir, vatMode);
  log('Kolonnemapping verificeret: Type, Dato, Konto/Kunde/Leverandør, Bilagsnr., Tekst, beløb, valuta og Fakturanr.');
  log('Agent-master: Momskode er altid mappet til kolonne 10 (tom ved NETTO). Modkonto og Modkonto-momskode er ikke mappet.');

  // e-conomic har ingen separat "Gem skabelon"-knap i dette flow.
  // Den valgte/nyoprettede Agent-skabelon gemmes automatisk ved Importér data.
  await verifyAgentWriteTarget(importPage, diagnosticsDir, 'klik på Importér data');
  await importPage.waitForTimeout(400);
  if(!await clickFinalImport(importPage)){
    await saveUiDiagnostics(importPage,diagnosticsDir,'final-import-button-not-found');
    throw new Error('Den endelige Importér-knap blev ikke fundet. Ingen import er gennemført.');
  }
  log('Import er aktiveret i e-conomic. Venter på at kladden bliver klar ...');
  await importPage.waitForTimeout(5000).catch(()=>{});
  if (!importPage.isClosed()) await saveUiDiagnostics(importPage,diagnosticsDir,'after-import');
}
