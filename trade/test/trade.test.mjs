// node --test trade/test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sign, bucket } from '../station/r2.mjs';
import { queue } from '../station/queue.mjs';
import { station } from '../station/station.mjs';
import { handle } from '../web/order-api.mjs';

test('SigV4 matches the AWS get-vanilla vector', () => {
  const { signature } = sign({ method: 'GET', host: 'example.amazonaws.com', path: '/', key: 'AKIDEXAMPLE',
    secret: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', region: 'us-east-1', service: 'service',
    date: new Date('2015-08-30T12:36:00Z'), payloadHash: null });
  assert.equal(signature, '5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31');
});

const ID = n => 'cs_test_' + 'a'.repeat(20) + n;
const session = (n, over = {}) => ({ id: ID(n), object: 'checkout.session', created: Math.floor(Date.now() / 1000) - 60,
  status: 'complete', payment_status: 'paid', amount_total: 500, currency: 'usd',
  client_reference_id: 'text-path__ANTIBODY', payment_link: 'plink_1Uj1hOEiWGAFPovXO6UFB5r9',
  customer_details: { email: 'buyer@example.com' }, ...over });

async function listen(handler) {
  const server = createServer(handler);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

async function rig(sessions, offers) {
  const seen = [];
  const stripe = await listen((req, res) => {
    seen.push(req.url);
    assert.equal(req.headers.authorization, 'Bearer rk_test_x');
    res.end(JSON.stringify({ object: 'list', data: sessions, has_more: false }));
  });
  const objects = new Map();
  const r2 = await listen(async (req, res) => {
    assert.match(req.headers.authorization, /^AWS4-HMAC-SHA256 Credential=kid\//);
    const key = decodeURIComponent(req.url.replace(/^\/dw-trade\//, '').split('?')[0]);
    if (req.method === 'PUT') {
      const chunks = []; for await (const c of req) chunks.push(c);
      objects.set(key, { body: Buffer.concat(chunks), type: req.headers['content-type'] }); res.end();
    } else if (objects.has(key)) res.end(objects.get(key).body);
    else { res.statusCode = 404; res.end(); }
  });
  const store = bucket({ endpoint: r2.url, key: 'kid', secret: 'sec', name: 'dw-trade' });
  const q = queue(await mkdtemp(join(tmpdir(), 'trade-')));
  const st = station({ stripeKey: 'rk_test_x', stripeBase: stripe.url, store, q, offers, log: () => {} });
  // What the Pages Function sees: an R2 binding over the same objects.
  const binding = { async get(k) { const o = objects.get(k); return o && {
    text: async () => o.body.toString(), body: o.body, writeHttpMetadata: h => h.set('content-type', o.type) }; } };
  const api = path => handle(new Request('https://discoverywritten.com/api/order/' + path), binding);
  const close = () => { stripe.server.close(); r2.server.close(); };
  return { st, q, objects, api, seen, close };
}

test('a $5 one-shot goes from payment to delivery, and the public view never carries the email', async () => {
  const unpaid = session(2, { payment_status: 'unpaid' });
  const { st, q, objects, api, seen, close } = await rig([session(1), unpaid]);
  try {
    assert.equal((await api(ID(1))).status, 404);
    assert.equal((await st.tick()).length, 1, 'the unpaid session is not an order');
    assert.equal((await st.tick()).length, 0, 'a second tick queues nothing twice');
    assert.match(seen[0], /status=complete/);
    assert.equal((await q.read(ID(1))).email, 'buyer@example.com');
    assert.ok(!objects.get(`status/${ID(1)}.json`).body.toString().includes('@'));

    let o = await (await api(ID(1))).json();
    assert.equal(o.state, 'received');
    assert.equal(o.offer, 'stagecraft/text-path');
    assert.equal(o.ref, 'text-path__ANTIBODY');

    await st.mark('a1', 'cooking');
    await assert.rejects(st.mark(ID(1), 'proofs'), /not a state of a one-shot/);
    const file = join(q.dir, '..', 'antibody.mp4'); await writeFile(file, 'video');
    await st.attach(ID(1), file);
    await st.mark(ID(1), 'delivered', 'emailed');
    o = await (await api(ID(1))).json();
    assert.deepEqual(o.timeline.map(t => t.state), ['received', 'cooking', 'delivered']);
    assert.deepEqual(o.items, [{ name: 'antibody.mp4', role: 'final', type: 'video/mp4', size: 5 }]);
    const dl = await api(`${ID(1)}/out/antibody.mp4`);
    assert.equal(dl.headers.get('content-type'), 'video/mp4');
    assert.equal(await dl.text(), 'video');
  } finally { close(); }
});

test('an n-shot order takes proofs, and a pick comes back as its own order tied to the parent', async () => {
  const offers = [{ id: 'wisps/four-up', title: 'Four drafts', kind: 'n-shot', shots: 4, paymentLink: 'plink_w', ref: 'wisp__',
    pick: { paymentLink: 'plink_p', url: 'https://buy.stripe.com/pick' } }];
  const deposit = session(3, { payment_link: 'plink_w', client_reference_id: 'wisp__MOTH', amount_total: 200 });
  const sessions = [deposit];
  const { st, api, close } = await rig(sessions, offers);
  try {
    await st.tick();
    await st.mark(ID(3), 'cooking');
    for (const n of [1, 2, 3, 4]) { const f = join(tmpdir(), `draft-${n}.png`); await writeFile(f, 'p'); await st.attach(ID(3), f, 'proof'); }
    let o = await st.mark(ID(3), 'proofs');
    assert.equal(o.pick.ref, `pick__${ID(3)}__`);
    assert.equal(o.items.filter(i => i.role === 'proof').length, 4);

    sessions.push(session(4, { payment_link: 'plink_p', client_reference_id: `pick__${ID(3)}__1-3`, amount_total: 1000 }));
    await st.tick();
    const child = await (await api(ID(4))).json();
    assert.equal(child.kind, 'pick');
    assert.equal(child.parent, ID(3));
    assert.deepEqual(child.picks, ['1', '3']);
    o = await (await api(ID(3))).json();
    assert.equal(o.state, 'picked');
    assert.deepEqual(o.children, [ID(4)]);
  } finally { close(); }
});

test('the public API refuses bad ids and unknown paths, and says so when R2 is not bound', async () => {
  const get = (p, b = {}) => handle(new Request('https://x/api/order/' + p), b);
  assert.equal((await get('../../etc')).status, 400);
  assert.equal((await get(ID(9), null)).status, 503);
  assert.equal((await get(`${ID(9)}/out/..%2Fstatus`)).status, 404);
  assert.equal((await handle(new Request('https://x/api/order/' + ID(9), { method: 'POST' }), {})).status, 405);
});
