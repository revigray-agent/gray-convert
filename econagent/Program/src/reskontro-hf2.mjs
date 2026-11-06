// HF2: deterministic Uniconta reskontro conversion. Pure functions; no I/O.
// Default-group rule: https://www.uniconta.com/da/unipedia/kreditorgrupper/
// Raw source rows are NEVER reclassified or changed. Snapshots use original data.
const clean = v => String(v ?? '').trim();
const AMOUNT='Bel\u00f8b', POSTING='Bogf\u00f8ringsnummer', PARTY='Debitor/Kreditor';
const adjustmentOrigins=new Set(['Kursdifference','\u00d8redifference']);
const bool=v=>v===true||['1','true','ja'].includes(clean(v).toLowerCase());
function unique(rows, key, label) {
  const out=new Map();
  for(const r of rows||[]) {const k=clean(r[key]);if(!k||out.has(k))throw Error('HF2: Tom eller dubleret '+label+'-noegle: '+k);out.set(k,r);}
  return out;
}
export function sourceDate(value) {
  const s=clean(value);const m=/^(\d{1,2})[.-](\d{1,2})[.-](\d{2}|\d{4})$/.exec(s);
  let y,mo,day;
  if(m){y=Number(m[3]);if(y<100)y+=y>=70?1900:2000;mo=Number(m[2]);day=Number(m[1]);}
  else{const n=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s);if(!n)throw Error('HF2: Ugyldig kildedato: '+s);y=Number(n[1]);mo=Number(n[2]);day=Number(n[3]);}
  const d=new Date(Date.UTC(y,mo-1,day));
  if(d.getUTCFullYear()!==y||d.getUTCMonth()!==mo-1||d.getUTCDate()!==day)throw Error('HF2: Ugyldig kildedato: '+s);
  return d.toISOString().slice(0,10);
}
export function sourceCents(value) {
  let s=clean(value).replace(/\s/g,'');
  if(!s)throw Error('HF2: Manglende kildebeloeb er ikke nul.');
  if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');
  if(!/^[+-]?\d+(?:\.\d+)?$/.test(s))throw Error('HF2: Ugyldigt kildebeloeb: '+s);
  const n=Number(s)*100,c=Math.round(n);
  if(!Number.isSafeInteger(c)||Math.abs(n-c)>0.00001)throw Error('HF2: Kildebeloeb med mere end to decimaler: '+s);
  return c;
}
function optionalCents(v){return clean(v)?sourceCents(v):0;}
export function resolveDefaultGroups(data) {
  const view={...data},audit=[];
  for(const [side,field,gfield] of [['Kreditor','creditors','creditorGroups'],['Debitor','debtors','debtorGroups']]) {
    const groups=unique(data[gfield]||[],'Group',side+'gruppe');
    const defaults=[...groups.values()].filter(g=>bool(g.IsDefault));
    unique(data[field]||[],'Account',side);
    view[field]=(data[field]||[]).map(r=>{
      const given=clean(r.Group);let group=given?groups.get(given):null;
      if(given&&!group)throw Error('HF2: '+side+' '+r.Account+' har ukendt eksplicit gruppe '+given+'.');
      if(!given){
        if(defaults.length!==1)throw Error('HF2: '+side+' '+r.Account+' har tom gruppe og '+defaults.length+' standardgrupper. Ingen gruppe gaettes.');
        group=defaults[0];audit.push({side,party:clean(r.Account),sourceGroup:'',resolvedGroup:clean(group.Group),summaryAccount:clean(group.SummeryAccount),basis:'EN ENTYDIG IsDefault-STANDARDGRUPPE I KILDEN'});
      }
      if(!clean(group.SummeryAccount))throw Error('HF2: '+side+'gruppe '+group.Group+' mangler samlekonto.');
      return {...r,Group:clean(group.Group),hf2OriginalGroup:given,hf2GroupBasis:given?'EXPLICIT':'SOURCE DEFAULT'};
    });
  }
  view.hf2DefaultGroupAudit=audit;
  return view;
}
function key(side,party,date,voucher,posting){return JSON.stringify([side,party,date,voucher,posting]);}
function rawKey(r,side){return key(side,clean(r[PARTY]),sourceDate(r.Dato),clean(r.Bilag),clean(r[POSTING]));}
function inside(date,from,to){return (!from||date>=from)&&(!to||date<=to);}
function kind(side,p) {
  const t=clean(p);
  if(t==='Faktura'||t==='Kreditnota')return side==='Kreditor'?'Leverand\u00f8rfaktura':'Manuel kundefaktura';
  if(t==='Betaling')return side==='Kreditor'?'Leverand\u00f8rbetaling':'Kundeindbetaling';
  throw Error('HF2: Ukendt reskontroposttype '+t+'.');
}
// One GL primary -> one source reskontro transaction. Accounting adjustments
// may be consolidated ONLY when every companion is explicit in the same source,
// on the same control account, party, date, voucher AND posting batch.
export function buildReskontroPlan(sourceRows,data,{from='',to=''}={}) {
  if(from)sourceDate(from);if(to)sourceDate(to);
  if(from&&to&&from>to)throw Error('HF2: Fra-dato ligger efter til-dato.');
  const primary=new Map(),adjustments=new Map(),masters=new Map(),txIndex=new Map();
  const selected=sourceRows.filter(r=>clean(r[POSTING])!=='0'&&inside(sourceDate(r.Dato),from,to));
  const seenRow=new Set();
  for(const r of selected){if(!Number.isInteger(r.__rowNumber)||seenRow.has(r.__rowNumber))throw Error('HF2: Kildelinjenummer mangler eller er dubleret.');seenRow.add(r.__rowNumber);sourceCents(r[AMOUNT]);}
  for(const [side,pfield,gfield,tfield] of [['Kreditor','creditors','creditorGroups','creditorTransactions'],['Debitor','debtors','debtorGroups','debtorTransactions']]) {
    const parties=unique(data[pfield]||[],'Account',side),groups=unique(data[gfield]||[],'Group',side+'gruppe');
    masters.set(side,{parties,groups});
    const ids=new Set();
    for(const r of data[tfield]||[]) {
      const date=sourceDate(r.Date);if(!inside(date,from,to)||clean(r.JournalPostedId)==='0')continue;
      const party=clean(r.Account),voucher=clean(r.Voucher),posting=clean(r.JournalPostedId),id=clean(r.PrimaryKeyId);
      if(!party||!voucher||!posting)throw Error('HF2: Reskontropost mangler part, bilag eller bogfoeringsnummer.');
      if(id&&ids.has(id))throw Error('HF2: Dubleret reskontro PrimaryKeyId '+id);if(id)ids.add(id);
      const amount=sourceCents(r.Amount),currency=clean(r.Currency)||'DKK';
      const foreign=currency==='DKK'?amount:sourceCents(r.AmountCur);
      const tx={side,account:party,date,voucher,posting,invoice:clean(r.Invoice)||'0',postType:clean(r.PostType),amount:amount/100,amountCents:amount,amountCur:foreign/100,currency,exchangeRegulated:optionalCents(r.ExchangeRegulated)/100,raw:r,used:false};
      const k=key(side,party,date,voucher,posting);if(!txIndex.has(k))txIndex.set(k,[]);txIndex.get(k).push(tx);
    }
  }
  for(const r of selected) {
    const origin=clean(r.Oprindelse),declared=clean(r['Kontotype#2']),party=clean(r[PARTY]),account=clean(r.Konto);
    let side=origin==='Kreditor'?'Kreditor':origin==='Debitor'?'Debitor':'';
    if(side) {
      if(declared&&declared!=='Finans'&&declared!==side&&declared!==side+'er')throw Error('HF2: Modstridende reskontrotype paa kildelinje '+r.__rowNumber);
      const {parties,groups}=masters.get(side),src=parties.get(party),g=src&&groups.get(clean(src.Group));
      if(!party||!src||!g)throw Error('HF2: Reskontro-finanslinje mangler entydig part/gruppe: '+r.__rowNumber);
      if(clean(g.SummeryAccount)!==account)throw Error('HF2: Kildekonto '+account+' afviger fra samlekonto for '+side+' '+party+'.');
      const k=rawKey(r,side);if(!primary.has(k))primary.set(k,[]);primary.get(k).push(r);
    } else if(adjustmentOrigins.has(origin)&&party) {
      const sides=[...masters].filter(([s,{parties,groups}])=>{const p=parties.get(party),g=p&&groups.get(clean(p.Group));return g&&clean(g.SummeryAccount)===account&&(!declared||declared==='Finans'||declared===s||declared===s+'er');}).map(([s])=>s);
      if(sides.length>1)throw Error('HF2: Tvetydig samlekonto paa justeringslinje '+r.__rowNumber);
      if(sides.length===1){side=sides[0];const k=rawKey(r,side);if(!adjustments.has(k))adjustments.set(k,[]);adjustments.get(k).push(r);}
    }
  }
  const matches=new Map(),skip=new Set(),audit=[],usedTx=new Set();
  for(const [k,gls] of primary) {
    const txs=txIndex.get(k)||[],adj=adjustments.get(k)||[];
    if(adj.length&&gls.length!==1)throw Error('HF2: Justeringer kan ikke fordeles entydigt paa flere hovedposter: '+k);
    for(const gl of gls) {
      const invoice=clean(gl.Faktura)||'0',series=clean(gl.Serie);
      const cand=txs.filter(t=>!usedTx.has(t)&&(!series||!clean(t.raw.NumberSerie)||series===clean(t.raw.NumberSerie))&&(invoice==='0'||t.invoice==='0'||invoice===t.invoice));
      const base=sourceCents(gl[AMOUNT]),adjustment=adj.reduce((s,r)=>s+sourceCents(r[AMOUNT]),0);
      const exact=cand.filter(t=>t.amountCents===base+adjustment);
      if(exact.length!==1)throw Error('HF2: Intet entydigt beloebsmatch for kildelinje '+gl.__rowNumber+' ('+exact.length+' kandidater).');
      const tx=exact[0];
      if(adj.length&&optionalCents(tx.raw.ExchangeRegulated)!==adjustment)throw Error('HF2: Kurs/oerejustering afviger fra ExchangeRegulated paa '+k);
      if(clean(gl.Valuta)&&clean(gl.Valuta)!==tx.currency)throw Error('HF2: Valuta afviger paa kildelinje '+gl.__rowNumber);
      if(clean(gl.Valuta)&&tx.currency!=='DKK'&&sourceCents(gl['Bel\u00f8b valuta'])!==sourceCents(tx.raw.AmountCur))throw Error('HF2: Valutabeloeb afviger paa kildelinje '+gl.__rowNumber);
      for(const a of adj){if(skip.has(a.__rowNumber))throw Error('HF2: Justering brugt to gange.');skip.add(a.__rowNumber);}
      tx.used=true;usedTx.add(tx);
      const m={tx,type:kind(tx.side,tx.postType),side:tx.side,party:tx.account,sourceAmount:base/100,adjustmentAmount:adjustment/100,adjustmentRows:adj.map(a=>a.__rowNumber)};
      matches.set(gl.__rowNumber,m);
      audit.push({sourceRow:gl.__rowNumber,side:tx.side,party:tx.account,date:tx.date,voucher:tx.voucher,posting:tx.posting,sourceAccount:clean(gl.Konto),sourceAmount:base/100,adjustmentAmount:adjustment/100,adjustmentRows:m.adjustmentRows,convertedAmount:tx.amount,invoice:tx.invoice,postType:tx.postType,currency:tx.currency,foreignAmount:tx.amountCur,match:'PART+DATO+BILAG+BOGFOERINGSNUMMER+FAKTURA+BELOEB MED DOKUMENTERET JUSTERING'});
    }
  }
  for(const [k,rs] of adjustments)for(const r of rs)if(!skip.has(r.__rowNumber))throw Error('HF2: Samlekontojustering uden verificeret hovedpost: '+k);
  const all=[...txIndex.values()].flat(),unmatched=all.filter(t=>!t.used).map(t=>({side:t.side,account:t.account,date:t.date,voucher:t.voucher,posting:t.posting,invoice:t.invoice,amount:t.amount,postType:t.postType}));
  return {matches,skip,audit,unmatched,transactionCount:all.length,matchedCount:matches.size,adjustmentCount:skip.size,selectedSourceRows:selected.length};
}
