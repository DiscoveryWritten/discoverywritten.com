// The outbox: configs queued on this device, with how many shots of each, ready to send in one
// passkey gesture. Works offline; nothing leaves the device until Send. Kept in localStorage under
// the same You device account as saves and favorites.
//
// Records, each versioned on its own (no migrations; records this page can't read are kept as they
// are when it writes):
//   storymap-outbox/1  { v, id, at, shots, save }   save is a storymap-config/1 record, copied whole
//   storymap-sent/1    { v, batch, at, items, shots }  what was sent, to check back on
//
// A batch is sealed on this device to the station's age recipient before it is sent, so the server
// and R2 only ever hold ciphertext:
//   storymap-batch/1   { v, batch, at, account, reply, email, items: [{ shots, save }] }
// `reply` is this passkey's own age recipient: results come back sealed to it, and only this passkey
// opens them (through the You frame's `open`).

export const ITEM = 'storymap-outbox/1';
export const SENT = 'storymap-sent/1';
export const BATCH = 'storymap-batch/1';
export const MAX_ITEMS = 20;
export const MAX_SHOTS = 20;
const ID = /^[A-Za-z0-9_-]{1,200}$/;
const OUT = a => 'storymaps.outbox.' + a, DONE = a => 'storymaps.sent.' + a;

function raw(storage, key) {
  try { const v = JSON.parse(storage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
const need = account => { if (!ID.test(account || '')) throw new Error('no account'); };

export const listOutbox = (storage, account) => (ID.test(account || '') ? raw(storage, OUT(account)).filter(i => i && i.v === ITEM) : []);
export const listSent = (storage, account) => (ID.test(account || '') ? raw(storage, DONE(account)).filter(i => i && i.v === SENT) : []);

export function add(storage, account, save, shots, now = new Date()) {
  need(account);
  const n = Number(shots);
  if (!Number.isInteger(n) || n < 1 || n > MAX_SHOTS) throw new Error(`shots must be 1 to ${MAX_SHOTS}`);
  if (!save || !save.v || !save.map) throw new Error('not a saved config');
  const all = raw(storage, OUT(account));
  if (all.filter(i => i && i.v === ITEM).length >= MAX_ITEMS) throw new Error(`the outbox holds ${MAX_ITEMS} at most`);
  const item = { v: ITEM, id: now.getTime().toString(36) + '-' + Math.random().toString(36).slice(2, 8), at: now.toISOString(), shots: n, save };
  all.push(item);
  storage.setItem(OUT(account), JSON.stringify(all));
  return item;
}

export function drop(storage, account, ids) {
  need(account);
  const gone = new Set(ids);
  storage.setItem(OUT(account), JSON.stringify(raw(storage, OUT(account)).filter(i => !(i && i.v === ITEM && gone.has(i.id)))));
}

export function recordSent(storage, account, batch, items, now = new Date()) {
  need(account);
  const all = raw(storage, DONE(account));
  all.unshift({ v: SENT, batch, at: now.toISOString(), items: items.length, shots: items.reduce((n, i) => n + i.shots, 0) });
  storage.setItem(DONE(account), JSON.stringify(all));
  drop(storage, account, items.map(i => i.id));
}

const b64u = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const newBatchId = () => 'b' + b64u(crypto.getRandomValues(new Uint8Array(16)));
export const BATCH_ID = /^b[A-Za-z0-9_-]{22}$/;

export function buildBatch({ batch, items, account, reply, email = '', now = new Date() }) {
  if (!BATCH_ID.test(batch)) throw new Error('bad batch id');
  if (!items.length) throw new Error('the outbox is empty');
  if (!/^age1[0-9a-z]{58}$/.test(reply || '')) throw new Error('no reply key: use your passkey once first');
  const e = String(email || '').trim();
  if (e && !/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e)) throw new Error('that email does not look right');
  return { v: BATCH, batch, at: now.toISOString(), account, reply, email: e || null,
    items: items.map(i => ({ shots: i.shots, save: i.save })) };
}

// What the passkey signs to send a batch: the batch id and the exact sealed bytes. The server
// recomputes it (trade/web/batch-api.mjs); a test keeps the two equal.
export async function batchWorkId(batch, sealed) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', sealed));
  return `${BATCH}\n${batch}\n${[...h].map(b => b.toString(16).padStart(2, '0')).join('')}`;
}
