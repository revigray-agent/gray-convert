/** Match actual dedicated e-conomic cells, never arbitrary numbers in row text. */
export function matchesTargetCells(voucherCell,dateCell,targetVoucher,targetDate){
  const vn=String(voucherCell).trim(),target=String(targetVoucher).trim();
  if(!/^\d+$/.test(vn)||!/^\d+$/.test(target)||BigInt(vn)!==BigInt(target))return false;
  const m=/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2}|\d{4})$/.exec(String(dateCell).trim());
  if(!m)return String(dateCell).trim()===targetDate;
  const year=m[3].length===2?2000+Number(m[3]):Number(m[3]);
  return `${year}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`===targetDate;
}
