// GRAY Convert – "Åbn mappe" / "Åbn fil" (v0.5.0).
// Browseren må ikke selv åbne mapper på pc'en. Convert kører på samme pc (kun lokal adgang, B19) og åbner
// derfor Stifinder (eller standardprogrammet for en fil, fx Excel) via explorer.exe.
// Kun stier inden for aftalemappen kan åbnes.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export function tilladtSti(aftaleMappe, sti) {
  const rod = path.resolve(aftaleMappe), maal = path.resolve(rod, String(sti ?? ''));
  const rel = path.relative(rod, maal);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Stien ligger uden for aftalemappen og kan ikke åbnes.');
  if (!fs.existsSync(maal)) throw new Error(`Findes ikke: ${maal}`);
  return maal;
}

// hvad: input | output | work | aftale | mappingkilde | sti (relativ eller absolut inden for aftalemappen)
export function aabn(stier, aftale, { hvad, sti } = {}, { start = (exe, args) => spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: false }).unref() } = {}) {
  const kendte = { input: stier.input, output: stier.output, work: stier.work, aftale: stier.aftaleMappe, mappingkilde: path.join(stier.aftaleMappe, `MappingKilde-${aftale}.xlsx`) };
  const maal = tilladtSti(stier.aftaleMappe, hvad === 'sti' ? sti : kendte[hvad] ?? (() => { throw new Error(`Ukendt: ${hvad}`); })());
  if (process.platform === 'win32') start('explorer.exe', [maal]);
  return { aabnet: process.platform === 'win32', sti: maal };
}
