// The public side of an order: read-only, from R2, keyed by the checkout session id.
//
//   GET /api/order/<session>               status/<session>.json, or 404 {state:"unseen"}
//   GET /api/order/<session>/out/<name>    a delivered or proof file
//
// The session id is the only key. It is unguessable and only the buyer has it.
// Nothing here holds a Stripe key or writes to R2.

const ID = /^cs_(live|test)_[A-Za-z0-9]{10,200}$/;
const NAME = /^[A-Za-z0-9._-]{1,200}$/;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
});

export async function handle(request, bucket) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'read only' }, 405);
  const parts = new URL(request.url).pathname.replace(/^\/api\/order\/?/, '').split('/').filter(Boolean);
  const [id, sub, name] = parts;
  if (!id || !ID.test(id)) return json({ error: 'not an order id' }, 400);
  if (!bucket) return json({ error: 'orders are not wired up yet' }, 503);

  if (parts.length === 1) {
    const obj = await bucket.get(`status/${id}.json`);
    if (!obj) return json({ v: 1, id, state: 'unseen', says: 'Payment noted. The order shows up here within a couple of minutes.' }, 404);
    return json(JSON.parse(await obj.text()));
  }
  if (parts.length === 3 && sub === 'out' && NAME.test(name)) {
    const obj = await bucket.get(`out/${id}/${name}`);
    if (!obj) return json({ error: 'no such file' }, 404);
    const headers = new Headers({ 'cache-control': 'private, max-age=3600', 'x-robots-tag': 'noindex',
      'content-disposition': `inline; filename="${name}"`, 'x-content-type-options': 'nosniff' });
    obj.writeHttpMetadata?.(headers);
    // Never let a delivered file run as a page on our origin.
    if (/html|svg|xml|javascript/i.test(headers.get('content-type') || '')) headers.set('content-disposition', `attachment; filename="${name}"`);
    headers.set('content-security-policy', "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
    return new Response(request.method === 'HEAD' ? null : obj.body, { headers });
  }
  return json({ error: 'not found' }, 404);
}
