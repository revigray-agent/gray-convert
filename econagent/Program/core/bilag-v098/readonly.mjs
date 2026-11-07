function authHeaders(appSecretToken, agreementGrantToken) {
  return {
    'X-AppSecretToken': appSecretToken,
    'X-AgreementGrantToken': agreementGrantToken,
    'Accept': 'application/json',
    'Content-Type': 'application/json'
  };
}

async function getJson(url, appSecretToken, agreementGrantToken) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60000), method: 'GET', headers: authHeaders(appSecretToken, agreementGrantToken) });
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch {}
  if (!response.ok) {
    const msg = body?.message || body?.error || response.statusText || 'Ukendt API-fejl';
    throw new Error(`GET ${url} fejlede med HTTP ${response.status}: ${msg}`);
  }
  return body;
}

export async function getSelfReadonly({ baseUrl, appSecretToken, agreementGrantToken }) {
  return getJson(`${baseUrl.replace(/\/$/, '')}/self`, appSecretToken, agreementGrantToken);
}

export async function getCollection({ baseUrl, path, appSecretToken, agreementGrantToken }) {
  const root = baseUrl.replace(/\/$/, '');
  let url = path.startsWith('http') ? path : `${root}${path.startsWith('/') ? '' : '/'}${path}`;
  const u = new URL(url);
  if (!u.searchParams.has('pagesize')) u.searchParams.set('pagesize', '1000');
  if (!u.searchParams.has('skippages')) u.searchParams.set('skippages', '0');
  url = u.toString();

  const allowedOrigin = new URL(root).origin;
  const out = [];
  const seen = new Set();
  while (url) {
    if (new URL(url).origin !== allowedOrigin) throw new Error('API pagination peger paa en anden server.');
    if (seen.has(url)) throw new Error(`Pagination-loop opdaget for ${path}.`);
    seen.add(url);
    const body = await getJson(url, appSecretToken, agreementGrantToken);
    if (Array.isArray(body?.collection)) out.push(...body.collection);
    else if (Array.isArray(body)) out.push(...body);
    else throw new Error(`Endpoint ${path} returnerede ikke en collection.`);
    url = body?.pagination?.nextPage || null;
  }
  return out;
}
