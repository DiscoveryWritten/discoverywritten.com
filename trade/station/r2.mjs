// R2 through its S3 API, signed with AWS Signature V4. No SDK.
import { createHash, createHmac } from 'node:crypto';

const sha = b => createHash('sha256').update(b).digest('hex');
const hmac = (k, s) => createHmac('sha256', k).update(s).digest();
const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

// Pure signer, testable against AWS's published vectors.
export function sign({ method, host, path, query = {}, headers = {}, body = '', key, secret, region = 'auto', service = 's3', date = new Date(), payloadHash }) {
  const amz = date.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = amz.slice(0, 8);
  const h = { ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()])), host, 'x-amz-date': amz };
  if (payloadHash !== null) h['x-amz-content-sha256'] = payloadHash || sha(body);
  const names = Object.keys(h).sort();
  const canonQuery = Object.keys(query).sort().map(k => `${enc(k)}=${enc(query[k])}`).join('&');
  const canon = [method, path.split('/').map(enc).join('/'), canonQuery,
    names.map(n => `${n}:${h[n]}\n`).join(''), names.join(';'), h['x-amz-content-sha256'] || sha(body)].join('\n');
  const scope = `${day}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amz, scope, sha(canon)].join('\n');
  const kSig = hmac(hmac(hmac(hmac('AWS4' + secret, day), region), service), 'aws4_request');
  const signature = createHmac('sha256', kSig).update(toSign).digest('hex');
  h.authorization = `AWS4-HMAC-SHA256 Credential=${key}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`;
  delete h.host;
  return { headers: h, signature };
}

export function bucket({ account, key, secret, name, endpoint, fetch: f = fetch }) {
  const base = new URL(endpoint || `https://${account}.r2.cloudflarestorage.com`);
  async function call(method, objectKey, { body = '', headers = {}, query = {} } = {}) {
    const path = `/${name}/${objectKey}`;
    const signed = sign({ method, host: base.host, path, query, headers, body, key, secret });
    const qs = new URLSearchParams(query).toString();
    const url = `${base.origin}${path.split('/').map(enc).join('/')}${qs ? '?' + qs : ''}`;
    const r = await f(url, { method, headers: signed.headers, body: method === 'PUT' ? body : undefined });
    if (!r.ok && !(method === 'GET' && r.status === 404)) throw new Error(`r2 ${method} ${objectKey}: ${r.status} ${(await r.text()).slice(0, 300)}`);
    return r;
  }
  return {
    put: (k, body, type = 'application/octet-stream') => call('PUT', k, { body, headers: { 'content-type': type, 'cache-control': 'no-store' } }),
    get: async k => { const r = await call('GET', k); return r.status === 404 ? null : Buffer.from(await r.arrayBuffer()); },
    del: k => call('DELETE', k),
    // Every key under a prefix (ListObjectsV2, followed to the end).
    list: async prefix => {
      const keys = [];
      let token = null;
      do {
        const query = { 'list-type': '2', prefix };
        if (token) query['continuation-token'] = token;
        const xml = await (await call('GET', '', { query })).text();
        for (const m of xml.matchAll(/<Key>([^<]*)<\/Key>/g)) keys.push(m[1].replace(/&amp;/g, '&'));
        const t = xml.match(/<NextContinuationToken>([^<]*)<\/NextContinuationToken>/);
        token = /<IsTruncated>true<\/IsTruncated>/.test(xml) && t ? t[1] : null;
      } while (token);
      return keys;
    },
  };
}
