// HF3 DKK-first verification
export function expectedEntryType(type) {
  return ({Finansbilag:'financeVoucher','Manuel kundefaktura':'manualCustomerInvoice',Kundeindbetaling:'customerPayment','Leverandørfaktura':'supplierInvoice','Leverandørbetaling':'supplierPayment'})[type]||'';
}
// v2.1.0: i bruttotilstand (mindst én række med momskode) indgår momskoden i signaturen.
// Netto-signaturen er uændret.
export function expectedSignature(r, withVat=false) {
  const base=[r.isoDate,String(r.voucher),expectedEntryType(r.type),String(r.account),Number(r.amount).toFixed(2),String(r.text)];
  return JSON.stringify(withVat?[...base,String(r.vatCode||'')]:base);
}
export function actualSignature(e, withVat=false) {
  const type=String(e.entryType||'');
  const account=type==='financeVoucher'?e.account?.accountNumber:type.startsWith('customer')||type==='manualCustomerInvoice'?e.customer?.customerNumber:e.supplier?.supplierNumber;
  const amount=e.amountDefaultCurrency!==null&&e.amountDefaultCurrency!==undefined&&Number.isFinite(Number(e.amountDefaultCurrency))?Number(e.amountDefaultCurrency):(e.amountBaseCurrency!==null&&e.amountBaseCurrency!==undefined&&Number.isFinite(Number(e.amountBaseCurrency))?Number(e.amountBaseCurrency):Number(e.amount));
  const base=[String(e.date||'').slice(0,10),String(e.voucher?.voucherNumber??e.voucherNumber??''),type,String(account??''),Number(amount).toFixed(2),String(e.text||'')];
  // v2.1.5: e-conomic returnerer momskoden højrefyldt med mellemrum (fx 'I25  '); trimmes.
  return JSON.stringify(withVat?[...base,String(e.vatAccount?.vatCode||'').trim()]:base);
}
function multiset(rows,signature){const m=new Map();for(const r of rows){const key=signature(r);m.set(key,(m.get(key)||0)+1);}return m;}
const entryAmount=e=>e.amountDefaultCurrency!==null&&e.amountDefaultCurrency!==undefined&&Number.isFinite(Number(e.amountDefaultCurrency))?Number(e.amountDefaultCurrency):(e.amountBaseCurrency!==null&&e.amountBaseCurrency!==undefined&&Number.isFinite(Number(e.amountBaseCurrency))?Number(e.amountBaseCurrency):Number(e.amount));
// rows: den import, der kontrolleres (streng: hver linje skal findes præcis).
// tolerated (v2.1.4, valgfri): allerede verificerede og registrerede linjer fra andre
// importer. Kladdelinjer, der svarer præcist til dem, tælles som "tidligere import" i
// stedet for "ekstra". Uden tolerated er kontrollen uændret.
export function verifyJournalEntries(rows,entries,{tolerated=[],sampleSize=20}={}){
  const withVat=rows.some(r=>r.vatCode);
  const expected=multiset(rows,r=>expectedSignature(r,withVat));
  const unmatched=[];
  for(const e of entries){const k=actualSignature(e,withVat),n=expected.get(k)||0;if(n>0)expected.set(k,n-1);else unmatched.push(e);}
  const missingRows=[];{const left=new Map(expected);for(const r of rows){const k=expectedSignature(r,withVat),n=left.get(k)||0;if(n>0){left.set(k,n-1);missingRows.push(r);}}}
  const tol=multiset(tolerated,r=>expectedSignature(r,false));let toleratedRows=0;const extraEntries=[];
  for(const e of unmatched){const k=actualSignature(e,false),n=tol.get(k)||0;if(n>0){tol.set(k,n-1);toleratedRows++;}else extraEntries.push(e);}
  const missing=missingRows.length,extra=extraEntries.length;
  const total=entries.reduce((a,e)=>a+entryAmount(e),0);
  const ok=entries.length===rows.length+toleratedRows&&!missing&&!extra&&Number.isFinite(total)&&Math.abs(total)<0.011;
  const result={withVat,ok,expectedRows:rows.length,actualRows:entries.length,toleratedRows,missing,extra,total};
  if(!ok){
    // Diagnose: hvilke linjer mangler, hvilke er ekstra, og det rå API-svar for linjer,
    // der matcher på alt undtagen momskoden.
    const base=multiset(missingRows,r=>expectedSignature(r,false));const sameButVat=[];
    for(const e of extraEntries){const k=actualSignature(e,false),n=base.get(k)||0;if(n>0&&sameButVat.length<5){base.set(k,n-1);sameButVat.push(e);}}
    Object.assign(result,{
      missingSamples:missingRows.slice(0,sampleSize).map(r=>({expected:JSON.parse(expectedSignature(r,withVat)),vatCode:r.vatCode||'',vatRole:r.vatRole||''})),
      extraSamples:extraEntries.slice(0,sampleSize).map(e=>JSON.parse(actualSignature(e,withVat))),
      sameExceptVatRawEntries:sameButVat,
      firstRawEntry:entries[0]||null
    });
  }
  return result;
}
