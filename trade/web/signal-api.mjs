// Demand signals: what buyers looked for and did not find, and which archetypes they want more
// of. Write-only and tiny on purpose: no feedback text, no identity, no IP. One object per signal.
//
//   POST /api/signal  {"kind":"miss","q":"depressed sidekick"}   a search with no live map
//   POST /api/signal  {"kind":"more","q":"ticking clock"}        "more like this" on an archetype
//
// Writes signals/<yyyy-mm-dd>/<kind>/<time>-<random>.json to the bucket bound as SIGNALS. That
// binding is separate from TRADE so turning this on is its own decision; until it is set the
// endpoint answers 503 and the page carries on.

const KINDS = new Set(['miss', 'more']);
const Q = /^[a-z0-9][a-z0-9 '-]{0,39}$/;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
});

export function normalize(q) {
  return String(q || '').toLowerCase().replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
}

export async function handle(request, bucket, now = new Date()) {
  if (request.method !== 'POST') return json({ error: 'post only' }, 405);
  if (!bucket) return json({ error: 'signals are not wired up yet' }, 503);
  const len = Number(request.headers.get('content-length') || 0);
  if (len > 256) return json({ error: 'too long' }, 413);
  let body;
  try { body = JSON.parse((await request.text()).slice(0, 256)); } catch { return json({ error: 'not json' }, 400); }
  const kind = body && body.kind;
  const q = normalize(body && body.q);
  if (!KINDS.has(kind) || !Q.test(q)) return json({ error: 'not a signal' }, 400);
  const day = now.toISOString().slice(0, 10);
  const key = `signals/${day}/${kind}/${now.getTime()}-${crypto.randomUUID().slice(0, 8)}.json`;
  await bucket.put(key, JSON.stringify({ v: 1, kind, q, at: now.toISOString() }), {
    httpMetadata: { contentType: 'application/json' },
  });
  return json({ ok: true }, 202);
}
