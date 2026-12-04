#!/usr/bin/env node
// The station: the one place that holds the Stripe key and the R2 write key.
//
//   node trade/station/station.mjs tick                 poll Stripe once, queue and publish new orders
//   node trade/station/station.mjs watch [seconds]      tick forever (default every 60s)
//   node trade/station/station.mjs list                 one line per order: id, state, offer, ref
//   node trade/station/station.mjs show <id>            the whole order, private fields included
//   node trade/station/station.mjs mark <id> <state> [note]
//   node trade/station/station.mjs attach <id> <file> [proof|final]
//   node trade/station/station.mjs publish <id>         rewrite status/<id>.json from the log
//
// <id> may be a unique prefix or suffix of the session id.
//
// Environment: STRIPE_KEY (restricted, Checkout Sessions: Read), R2_ACCOUNT, R2_KEY_ID, R2_SECRET,
// R2_BUCKET (default dw-trade), TRADE_QUEUE (default ~/.trade/queue).
import { readFile, stat } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { completedSince } from './stripe.mjs';
import { bucket } from './r2.mjs';
import { queue } from './queue.mjs';
import { paidFromSession, publicView, checkState } from '../order.mjs';
import { OFFERS } from '../offers.mjs';

// Checkout Sessions live at most 24 hours, so one paid now was created within the last day.
// Looking back 25 hours every tick, and skipping what is already queued, misses nothing.
const WINDOW = 25 * 3600;

const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.html': 'text/html',
  '.json': 'application/json', '.zip': 'application/zip', '.pdf': 'application/pdf', '.txt': 'text/plain' };

export function station({ stripeKey, stripeBase, store, q, offers = OFFERS, now = () => Date.now(), log = console.log }) {
  async function publish(id) {
    const view = publicView(await q.read(id), offers);
    await store.put(`status/${id}.json`, JSON.stringify(view), 'application/json');
    return view;
  }
  async function resolve(part) {
    const ids = await q.ids();
    if (ids.includes(part)) return part;
    const hits = ids.filter(i => i.startsWith(part) || i.endsWith(part));
    if (hits.length !== 1) throw new Error(hits.length ? `"${part}" matches ${hits.length} orders` : `no order matches "${part}"`);
    return hits[0];
  }
  return {
    publish,
    resolve,
    async tick() {
      await q.init();
      const since = Math.floor(now() / 1000) - WINDOW;
      const sessions = await completedSince(stripeKey, since, stripeBase ? { base: stripeBase } : {});
      const fresh = [];
      for (const s of sessions.sort((a, b) => a.created - b.created)) {
        if (await q.has(s.id)) continue;
        const rec = paidFromSession(s, offers);
        await q.append(s.id, 'paid', rec);
        await publish(s.id);
        if (rec.parent && await q.has(rec.parent)) {
          await q.append(rec.parent, 'child', { id: s.id, picks: rec.picks });
          if ((await q.read(rec.parent)).state === 'proofs') await q.append(rec.parent, 'state', { state: 'picked' });
          await publish(rec.parent);
        }
        fresh.push(rec);
        log(`new order ${s.id} · ${rec.offer} · ${rec.ref ?? ''} · ${(rec.amount / 100).toFixed(2)} ${rec.currency}`);
      }
      return fresh;
    },
    async mark(part, state, note) {
      const id = await resolve(part);
      checkState(await q.read(id), state);
      await q.append(id, 'state', note ? { state, note } : { state });
      return publish(id);
    },
    async attach(part, file, role = 'final') {
      if (!['proof', 'final'].includes(role)) throw new Error('role is proof or final');
      const id = await resolve(part);
      const name = basename(file).replace(/[^A-Za-z0-9._-]/g, '_');
      const type = TYPES[extname(name).toLowerCase()] || 'application/octet-stream';
      const body = await readFile(file);
      await store.put(`out/${id}/${name}`, body, type);
      await q.append(id, 'item', { name, role, type, size: (await stat(file)).size });
      return publish(id);
    },
    async list() {
      await q.init();
      const rows = [];
      for (const id of await q.ids()) { const o = await q.read(id); rows.push([id, o.state, o.offer, o.ref || '', o.placed]); }
      return rows;
    },
  };
}

function fromEnv() {
  const need = k => { if (!process.env[k]) throw new Error(`set ${k}`); return process.env[k]; };
  const endpoint = process.env.R2_ENDPOINT;
  const store = bucket({ account: endpoint ? undefined : need('R2_ACCOUNT'), endpoint, key: need('R2_KEY_ID'),
    secret: need('R2_SECRET'), name: process.env.R2_BUCKET || 'dw-trade' });
  const q = queue(process.env.TRADE_QUEUE || join(homedir(), '.trade', 'queue'));
  return { st: station({ stripeKey: process.env.STRIPE_KEY, stripeBase: process.env.STRIPE_BASE, store, q }), q };
}

async function main([cmd, ...args]) {
  const { st, q } = fromEnv();
  if (cmd === 'tick' || cmd === 'watch') {
    if (!process.env.STRIPE_KEY) throw new Error('set STRIPE_KEY');
    if (cmd === 'tick') return void await st.tick();
    const every = Number(args[0] || 60) * 1000;
    for (;;) {
      try { await st.tick(); } catch (e) { console.error(new Date().toISOString(), e.message); }
      await new Promise(r => setTimeout(r, every));
    }
  }
  if (cmd === 'list') return (await st.list()).forEach(r => console.log(r.join('\t')));
  if (cmd === 'show') return console.log(JSON.stringify(await q.read(await st.resolve(args[0])), null, 2));
  if (cmd === 'mark') return console.log(JSON.stringify(await st.mark(args[0], args[1], args.slice(2).join(' ')), null, 2));
  if (cmd === 'attach') return console.log(JSON.stringify(await st.attach(args[0], args[1], args[2]), null, 2));
  if (cmd === 'publish') return console.log(JSON.stringify(await st.publish(await st.resolve(args[0])), null, 2));
  console.log((await readFile(new URL(import.meta.url), 'utf8')).split('\n').filter(l => l.startsWith('//')).join('\n'));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
}
