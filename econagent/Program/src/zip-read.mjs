// Read-only ZIP support for source backups and MappingKilde. No Excel process is
// needed to verify the actual saved XLSX. The attachment engine keeps its reader.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { crcUpdate } from '../core/bilag-v098/archive.mjs';

export function readZip(file) {
  const b = fs.readFileSync(file);
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
    if (b.readUInt32LE(i) === 0x06054b50 && i + 22 + b.readUInt16LE(i + 20) === b.length) { end = i; break; }
  }
  if (end < 0) throw new Error(`Ugyldig ZIP: ${file}`);
  const n = b.readUInt16LE(end + 10), start = b.readUInt32LE(end + 16);
  if (n === 65535 || start === 0xffffffff || b.readUInt16LE(end + 4) !== 0) throw new Error('ZIP64/multidisk kræver bilagsmotorens arkivlæser.');
  const entries = new Map(); let pos = start;
  for (let i = 0; i < n; i++) {
    if (pos + 46 > b.length || b.readUInt32LE(pos) !== 0x02014b50) throw new Error('ZIP directory er ugyldig.');
    const flags = b.readUInt16LE(pos + 8), method = b.readUInt16LE(pos + 10), crc = b.readUInt32LE(pos + 16);
    let packed = b.readUInt32LE(pos + 20), size = b.readUInt32LE(pos + 24), local = b.readUInt32LE(pos + 42);
    const nameLen = b.readUInt16LE(pos + 28), extraLen = b.readUInt16LE(pos + 30), commentLen = b.readUInt16LE(pos + 32);
    // Uniconta uses ZIP64 size fields even for small backup CSVs.
    if ([packed,size,local].includes(0xffffffff)) {
      let extra = pos + 46 + nameLen, found = false;
      const limit = extra + extraLen;
      while (extra + 4 <= limit) {
        const tag=b.readUInt16LE(extra), len=b.readUInt16LE(extra+2); extra+=4;
        if(extra+len>limit)throw new Error('Ugyldig ZIP extra field.');
        if(tag===1){
          let offset=extra;
          const read64=()=>{if(offset+8>extra+len)throw new Error('ZIP64-size mangler.');const n=b.readBigUInt64LE(offset);offset+=8;if(n>BigInt(Number.MAX_SAFE_INTEGER))throw new Error('ZIP64-size er for stor.');return Number(n);};
          if(size===0xffffffff)size=read64();
          if(packed===0xffffffff)packed=read64();
          if(local===0xffffffff)local=read64();
          found=true;break;
        }
        extra+=len;
      }
      if(!found)throw new Error('ZIP64-referencen mangler extra field.');
    }
    const name = b.subarray(pos + 46, pos + 46 + nameLen).toString('utf8').replaceAll('\\', '/');
    // GRAY Convert v0.9.1 (B34): Uniconta kan eksportere samme fysiske bilag flere gange i bilags-ZIP'en.
    // Dubletnavne for dokumenter springes ikke ud: de gemmes under en ekstra noegle, saa listen viser dem,
    // og bilagsmotoren taeller identiske filer som et dokument. Dubletter af data (CSV/XML m.m.) stopper fortsat.
    let key = name;
    if (entries.has(name)) {
      if (!/\.(pdf|png|jpe?g|tiff?|bmp|gif|webp|heic|docx?|xlsx?|odt|ods|rtf|eml|msg)$/i.test(name)) throw new Error(`Dubletfil i ZIP: ${name}`);
      key = `${name}\u0000${i}`;
    }
    entries.set(key, { name, size, read() {
      if (flags & 1 || ![0, 8].includes(method) || size > 100 * 1024 * 1024) throw new Error(`ZIP-fil kan ikke læses sikkert: ${name}`);
      if (local + 30 > b.length || b.readUInt32LE(local) !== 0x04034b50) throw new Error('ZIP local header er ugyldig.');
      const from = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
      if (from + packed > b.length) throw new Error('ZIP-data er afkortet.');
      const bytes = method === 0 ? b.subarray(from, from + packed) : zlib.inflateRawSync(b.subarray(from, from + packed), { maxOutputLength: Math.max(1, size) });
      if (bytes.length !== size || ((crcUpdate(0xffffffff, bytes) ^ 0xffffffff) >>> 0) !== crc) throw new Error(`ZIP-kontrolsum fejlede: ${name}`);
      return bytes;
    } });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}
export function findZipEntry(entries, name, optional = false) {
  const found = [...entries.values()].filter(e => e.name.split('/').pop().toLowerCase() === name.toLowerCase());
  if (!found.length && optional) return null;
  if (found.length !== 1) throw new Error(`${name} findes ${found.length} gange i Uniconta-backupen.`);
  return found[0];
}
