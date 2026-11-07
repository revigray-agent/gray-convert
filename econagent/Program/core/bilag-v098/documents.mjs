import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DOCUMENTS_BASE = 'https://apis.e-conomic.com/documentsapi/v4.0.1';

function headers(appSecretToken, agreementGrantToken, extra = {}) {
  return {
    'X-AppSecretToken': appSecretToken,
    'X-AgreementGrantToken': agreementGrantToken,
    'Accept': 'application/json',
    ...extra
  };
}

function safeApiMessage(status, body, fallback = '') {
  if (body && typeof body === 'object') {
    const errors = Array.isArray(body.errors)
      ? body.errors.map(x => x?.errorCode || x?.message).filter(Boolean).join(', ')
      : '';
    return [body.errorCode, body.title, body.detail, body.message, errors].filter(Boolean).join(' | ') || fallback || `HTTP ${status}`;
  }
  return fallback || `HTTP ${status}`;
}

async function parseResponse(response) {
  const text = await response.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return text; }
}

async function fetchWithRetry(url, options, { retries = 3, retryPost = false } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, { ...options, signal: AbortSignal.timeout(options.method === 'POST' ? 300000 : 60000) });
      if (response.status !== 429 && response.status < 500) return response;
      if (options.method === 'POST' && !retryPost) return response;
      if (attempt === retries) return response;
      const retryAfter = Number(response.headers.get('retry-after'));
      const delay = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : Math.min(1000 * (2 ** attempt), 8000);
      await new Promise(r => setTimeout(r, delay));
    } catch (e) {
      lastError = e;
      if (attempt === retries || (options.method === 'POST' && !retryPost)) throw e;
      await new Promise(r => setTimeout(r, Math.min(1000 * (2 ** attempt), 8000)));
    }
  }
  throw lastError || new Error(`Kunne ikke kalde ${url}`);
}

export async function getAllAttachedDocuments({ appSecretToken, agreementGrantToken }) {
  const all = [];
  const seen = new Set();
  let cursor = null;
  do {
    const u = new URL(`${DOCUMENTS_BASE}/AttachedDocuments`);
    if (cursor) u.searchParams.set('cursor', cursor);
    const response = await fetchWithRetry(u.toString(), {
      method: 'GET',
      headers: headers(appSecretToken, agreementGrantToken)
    });
    const body = await parseResponse(response);
    if (!response.ok) throw new Error(`Documents API GET fejlede med HTTP ${response.status}: ${safeApiMessage(response.status, body)}`);
    if (!body || !Array.isArray(body.items)) throw new Error('Documents API returnerede ikke det forventede items-array.');
    all.push(...body.items);
    cursor = body.cursor ? String(body.cursor) : null;
    if (cursor) {
      if (seen.has(cursor)) throw new Error('Documents API pagination-loop opdaget.');
      seen.add(cursor);
    }
  } while (cursor);
  return all;
}

export async function getAttachedDocument({ number, appSecretToken, agreementGrantToken }) {
  const response = await fetchWithRetry(`${DOCUMENTS_BASE}/AttachedDocuments/${encodeURIComponent(String(number))}`, {
    method: 'GET',
    headers: headers(appSecretToken, agreementGrantToken)
  });
  const body = await parseResponse(response);
  if (!response.ok) throw new Error(`Documents API GET #${number} fejlede med HTTP ${response.status}: ${safeApiMessage(response.status, body)}`);
  return body;
}

export function attachmentIdempotencyKey({ agreement, accountingYear, voucherNumber, physicalRef, zipEntryName, size }) {
  const input = [agreement, accountingYear, voucherNumber, physicalRef, zipEntryName, size].map(v => String(v ?? '')).join('|');
  return `econagent-${crypto.createHash('sha256').update(input).digest('hex')}`;
}

function mimeFor(filename) {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.png') return 'image/png';
  return null;
}

export async function attachDocument({
  filePath,
  originalFilename,
  accountingYear,
  voucherNumber,
  note,
  onConflict = 1,
  idempotencyKey,
  appSecretToken,
  agreementGrantToken
}) {
  const contentType = mimeFor(originalFilename || filePath);
  if (!contentType) throw new Error(`Filtypen understøttes ikke af e-conomic Documents API: ${originalFilename || filePath}`);
  const stat = fs.statSync(filePath);
  if (stat.size <= 0) throw new Error(`Bilagsfilen er tom: ${originalFilename || filePath}`);
  if (stat.size > 9 * 1024 * 1024) throw new Error(`Bilagsfilen overstiger 9 MB: ${originalFilename || filePath}`);

  const form = new FormData();
  // Field names follow e-conomic's official multipart request sample.
  form.append('File', new Blob([fs.readFileSync(filePath)], { type: contentType }), originalFilename || path.basename(filePath));
  form.append('VoucherNumber', String(voucherNumber));
  form.append('AccountingYear', String(accountingYear));
  if (note) form.append('Note', String(note).slice(0, 250));
  form.append('OnConflict', String(onConflict));

  const extra = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
  const response = await fetchWithRetry(`${DOCUMENTS_BASE}/AttachedDocuments`, {
    method: 'POST',
    headers: headers(appSecretToken, agreementGrantToken, extra),
    body: form
  }, { retries: 0, retryPost: false });
  const body = await parseResponse(response);
  if (!response.ok) {
    const error = new Error(`Documents API POST fejlede med HTTP ${response.status}: ${safeApiMessage(response.status, body)}`);
    error.status = response.status;
    error.apiBody = body;
    throw error;
  }
  if (!body || (!Number.isInteger(Number(body.number)) || Number(body.number)<1)) throw new Error('Documents API oprettede bilaget, men returnerede ikke et dokumentnummer.');
  return { number: Number(body.number), fromCache: response.headers.get('x-resultfromcache') === 'true' };
}

export const documentsApiInfo = Object.freeze({
  baseUrl: DOCUMENTS_BASE,
  version: '4.0.1',
  maxFileBytes: 9 * 1024 * 1024,
  allowedExtensions: ['.pdf', '.jpg', '.jpeg', '.png']
});
