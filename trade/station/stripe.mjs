// Read-only Stripe: completed checkout sessions created at or after a cursor.
// Wants a restricted key with Checkout Sessions: Read and nothing else.

export async function completedSince(key, since, { base = 'https://api.stripe.com', fetch: f = fetch } = {}) {
  const out = [];
  let after;
  for (;;) {
    const q = new URLSearchParams({ status: 'complete', limit: '100', 'created[gte]': String(since) });
    if (after) q.set('starting_after', after);
    const r = await f(`${base}/v1/checkout/sessions?${q}`, { headers: { authorization: `Bearer ${key}` } });
    if (!r.ok) throw new Error(`stripe ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const page = await r.json();
    out.push(...page.data);
    if (!page.has_more || !page.data.length) break;
    after = page.data[page.data.length - 1].id;
  }
  // Paid only: a complete session with payment_status "unpaid" is a delayed method still settling.
  return out.filter(s => s.payment_status === 'paid' || s.payment_status === 'no_payment_required');
}
