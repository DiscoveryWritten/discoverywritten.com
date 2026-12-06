// Story Maps batches: the one thing a buyer's device sends, and where it checks back.
//
//   POST /api/batch                       { v, batch, sealed, nonce, account: { credId, spki, alg }, proof }
//   GET  /api/batch/<batch>               batches/<batch>/status.json
//   GET  /api/batch/<batch>/out/<name>    a result, sealed to the buyer's passkey
//
// `sealed` is an age file (base64) the page sealed to the station, so this handler and R2 only ever
// hold ciphertext. A send is accepted only with a passkey proof from you.discoverywritten.com over
// the batch id and the exact sealed bytes; that is what makes it a person's deliberate send. The
// public key comes with the proof (the server keeps no accounts), so the proof says a real passkey
// gesture sent exactly these bytes, not who the person is.
//
// Writes inbox/<batch>.age, inbox/<batch>.json (when, which account, size) and a first status, to
// the bucket bound as BATCHES. Unbound, every route answers 503: sending is off until that is set.
import { verifyProof, workChallenge } from '../vendor/you/verify.mjs';

export const YOU = { rpId: 'you.discoverywritten.com', origin: 'https://you.discoverywritten.com' };
export const SITE = 'https://discoverywritten.com';
export const BATCH = 'storymap-batch/1';
const ID = /^b[A-Za-z0-9_-]{22}$/;
const NAME = /^[A-Za-z0-9._-]{1,120}$/;
const MAX_SEALED = 256 * 1024;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
});

export async function batchWorkId(batch, sealed) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', sealed));
  return `${BATCH}\n${batch}\n${[...h].map(b => b.toString(16).padStart(2, '0')).join('')}`;
}

export const STATES = {
  received: 'Received. It is in the queue.',
  working: 'Being made.',
  delivered: 'Results are ready. Open them with the passkey you sent with.',
  declined: 'Not taken on. You will hear by email if you left one.',
};

export async function handle(request, bucket, { you = YOU, site = SITE, now = () => new Date() } = {}) {
  const parts = new URL(request.url).pathname.replace(/^\/api\/batch\/?/, '').split('/').filter(Boolean);
  if (request.method === 'GET' || request.method === 'HEAD') {
    const [id, sub, name] = parts;
    if (!id || !ID.test(id)) return json({ error: 'not a batch id' }, 400);
    if (!bucket) return json({ error: 'batches are not wired up yet' }, 503);
    if (parts.length === 1) {
      const o = await bucket.get(`batches/${id}/status.json`);
      return o ? json(JSON.parse(await o.text())) : json({ batch: id, state: 'unseen' }, 404);
    }
    if (parts.length === 3 && sub === 'out' && NAME.test(name)) {
      const o = await bucket.get(`batches/${id}/out/${name}`);
      if (!o) return json({ error: 'no such file' }, 404);
      return new Response(o.body, { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
    }
    return json({ error: 'not found' }, 404);
  }
  if (request.method !== 'POST' || parts.length) return json({ error: 'method not allowed' }, 405);
  if (!bucket) return json({ error: 'sending is not open yet' }, 503);
  if (Number(request.headers.get('content-length') || 0) > MAX_SEALED * 1.5) return json({ error: 'too large' }, 413);

  let b;
  try { b = JSON.parse(await request.text()); } catch { return json({ error: 'not json' }, 400); }
  if (!b || b.v !== BATCH || !ID.test(b.batch || '')) return json({ error: 'not a batch' }, 400);
  if (typeof b.sealed !== 'string' || typeof b.nonce !== 'string' || !b.account || !b.proof) return json({ error: 'incomplete' }, 400);
  let sealed;
  try { sealed = Uint8Array.from(atob(b.sealed), c => c.charCodeAt(0)); } catch { return json({ error: 'sealed is not base64' }, 400); }
  if (!sealed.length || sealed.length > MAX_SEALED) return json({ error: 'sealed is empty or too large' }, 413);
  if (!new TextDecoder().decode(sealed.subarray(0, 21)).startsWith('age-encryption.org/v1')) return json({ error: 'not an age file' }, 400);
  if (b.proof.credId !== b.account.credId) return json({ error: 'proof and account disagree' }, 400);

  const { challenge } = await workChallenge(await batchWorkId(b.batch, sealed), b.nonce);
  try {
    await verifyProof({ proof: b.proof, spki: b.account.spki, alg: b.account.alg ?? -7, challenge,
      rpId: you.rpId, youOrigin: you.origin, siteOrigin: site });
  } catch (e) { return json({ error: String(e.message || e) }, 403); }

  if (await bucket.get(`inbox/${b.batch}.json`)) return json({ error: 'already sent' }, 409);
  const at = now().toISOString();
  await bucket.put(`inbox/${b.batch}.age`, sealed, { httpMetadata: { contentType: 'application/octet-stream' } });
  await bucket.put(`inbox/${b.batch}.json`, JSON.stringify({ v: 'storymap-inbox/1', batch: b.batch, at, account: b.account.credId, bytes: sealed.length }),
    { httpMetadata: { contentType: 'application/json' } });
  const status = { v: 1, batch: b.batch, state: 'received', says: STATES.received, at, files: [] };
  await bucket.put(`batches/${b.batch}/status.json`, JSON.stringify(status), { httpMetadata: { contentType: 'application/json' } });
  return json(status, 202);
}
