// GRAY Convert – krypteret lager til tokens og login. Samme model og filformat som GRAY Rapport (src/hemmelig.js, B5):
// AES-256-GCM med Nodes indbyggede crypto og en nøgle (portable.key) i mappen secrets.
// Krypteringen beskytter mod uheld (kopi, upload af en enkelt fil). Den beskytter ikke mod en, der har adgang til hele mappen.
// Værdier må aldrig skrives i logs, fejlbeskeder eller sendes til browseren.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { secretsMappe } from './stier.mjs';

export const mappe = () => secretsMappe();

const fil = navn => {
  if (!/^[a-z0-9-]+$/.test(navn)) throw new Error('Ugyldigt navn på hemmelighed.');
  return path.join(mappe(), navn + '.json');
};

function skrivAtomisk(sti, indhold) {
  const tmp = sti + '.tmp';
  fs.writeFileSync(tmp, indhold, { mode: 0o600 });
  fs.renameSync(tmp, sti);
}

function noegle() {
  fs.mkdirSync(mappe(), { recursive: true });
  const sti = path.join(mappe(), 'portable.key');
  if (!fs.existsSync(sti)) skrivAtomisk(sti, crypto.randomBytes(32).toString('base64'));
  const k = Buffer.from(fs.readFileSync(sti, 'utf8').trim(), 'base64');
  if (k.length !== 32) throw new Error('Nøglen i mappen secrets er ugyldig.');
  return k;
}

export function gem(navn, vaerdi) {
  const sti = fil(navn);
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', noegle(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(vaerdi), 'utf8'), c.final()]);
  skrivAtomisk(sti, JSON.stringify({ v: 1, gemt: new Date().toISOString(), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') }));
}

export function hent(navn) {
  if (!fs.existsSync(fil(navn))) return null;
  const o = JSON.parse(fs.readFileSync(fil(navn), 'utf8'));
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', noegle(), Buffer.from(o.iv, 'base64'));
    d.setAuthTag(Buffer.from(o.tag, 'base64'));
    return JSON.parse(Buffer.concat([d.update(Buffer.from(o.data, 'base64')), d.final()]).toString('utf8'));
  } catch { throw new Error(`Hemmeligheden "${navn}" kan ikke læses. Nøglen passer ikke, eller filen er beskadiget.`); }
}

export const findes = navn => fs.existsSync(fil(navn));

// Navne på gemte hemmeligheder (uden indhold)
export function liste() {
  if (!fs.existsSync(mappe())) return [];
  return fs.readdirSync(mappe()).filter(n => /^[a-z0-9-]+\.json$/.test(n)).map(n => n.slice(0, -5));
}

// v0.9.0: kryptering af en værdi uden at gemme den i secrets (bruges til husket login lokalt på pc'en, samme nøgle)
export function krypter(vaerdi) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', noegle(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(vaerdi), 'utf8'), c.final()]);
  return { v: 1, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
}
export function dekrypter(o) {
  const d = crypto.createDecipheriv('aes-256-gcm', noegle(), Buffer.from(o.iv, 'base64'));
  d.setAuthTag(Buffer.from(o.tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(o.data, 'base64')), d.final()]).toString('utf8'));
}
