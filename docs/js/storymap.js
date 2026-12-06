// Story Maps: search the catalog, configure one map, and save configs on this device under a You
// passkey account. Nothing is sold here yet and nothing is sent to a server: the passkey frame only
// names the account, and saves live in localStorage (storymap-saves.mjs).
import { embedYou } from './you-embed.mjs?v=20261206e';
import { makeSave, readSave, list, put, remove } from './storymap-saves.mjs?v=20261206e';
import * as favs from './storymap-favs.mjs?v=20261206e';
import * as box from './storymap-outbox.mjs?v=20261206e';
import { encrypt } from './vendor/you/age-seal.mjs';
import { workChallenge } from './vendor/you/verify.mjs';

const YOU = 'https://you.discoverywritten.com';

const $ = id => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) k === 'text' ? (e.textContent = v) : e.setAttribute(k, v);
  e.append(...kids);
  return e;
};

let catalog = { maps: [] };
let current = null;
let account = localStorage.getItem('storymaps.account') || '';
const sent = new Set();

// One signal per query per visit. Resolves true only when it was stored, so the page never
// says "noted" while /api/signal is off.
function signal(kind, q) {
  const key = kind + ':' + q;
  if (!q || sent.has(key)) return Promise.resolve(false);
  sent.add(key);
  return fetch('/api/signal', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind, q }) }).then(r => r.ok, () => false);
}

const haystack = m => [m.title, m.genre, ...m.archetypes, ...m.roles.map(r => r.label)].join(' ').toLowerCase();

function search(q, record) {
  q = q.trim().toLowerCase();
  const live = catalog.maps.filter(m => m.status === 'live');
  const words = q.split(/\s+/).filter(Boolean);
  const hits = favs.rank(words.length ? live.filter(m => words.every(w => haystack(m).includes(w))) : live, myFavs());
  const want = $('want');
  want.replaceChildren();
  if (q && !hits.length) {
    want.append('Nothing like that yet.');
    if (record) signal('miss', q).then(ok => ok && $('q').value.trim().toLowerCase() === q
      && want.append(' Noted: searches like this decide what we write next.'));
  } else if (q) {
    const more = el('button', { type: 'button', class: 'more' }, 'More like this');
    more.addEventListener('click', () => {
      more.disabled = true;
      signal('more', q).then(ok => more.replaceWith(ok ? 'Noted.' : ''));
    });
    want.append(`${hits.length} ${hits.length === 1 ? 'map' : 'maps'} for “${q}”. `, more);
    if (live.some(m => m.archetypes.includes(q))) want.append(' ', star('archetype', q, 'this archetype'));
  }
  favRow();
  $('maps').replaceChildren(...hits.map(card));
  if (hits.length && (!current || !hits.includes(current))) pick(hits[0]);
}

// ------------------------------------------------------------ favorites --
const myFavs = () => (account ? favs.list(localStorage, account) : []);

function star(kind, ref, what) {
  const on = favs.has(myFavs(), kind, ref);
  const b = el('button', { type: 'button', class: 'star' + (on ? ' on' : ''), 'aria-pressed': String(on),
    title: (on ? 'Unfavorite ' : 'Favorite ') + what }, on ? '★ Favorite' : '☆ Favorite');
  b.addEventListener('click', async () => {
    try {
      await signIn();
      favs.toggle(localStorage, account, kind, ref);
      search($('q').value, false);
      render();
    } catch (err) { say(err.message === 'cancelled' ? '' : 'Not changed: ' + err.message); }
  });
  return b;
}

// The archetypes a person favorited, as one-tap searches above the list.
function favRow() {
  const arch = myFavs().filter(f => f.kind === 'archetype').map(f => f.ref);
  $('fav-row').hidden = !arch.length;
  $('fav-row').replaceChildren(el('span', { class: 'label', text: 'Your archetypes' }), ...arch.map(a => {
    const b = el('button', { type: 'button', class: 'chip fav' }, '★ ' + a);
    b.addEventListener('click', () => { $('q').value = a; search(a, true); });
    return b;
  }));
}

function card(m) {
  const mine = new Set(myFavs().filter(f => f.kind === 'archetype').map(f => f.ref));
  const chips = el('p', { class: 'chips' }, ...m.archetypes.map(a => {
    const b = el('button', { type: 'button', class: 'chip' + (mine.has(a) ? ' fav' : '') }, (mine.has(a) ? '★ ' : '') + a);
    b.addEventListener('click', () => { $('q').value = a; search(a, true); });
    return b;
  }));
  const choose = el('button', { type: 'button', class: 'choose' }, current === m ? 'Chosen' : 'Choose');
  choose.addEventListener('click', () => pick(m));
  return el('article', { class: 'map-card' + (current === m ? ' on' : ''), role: 'listitem' },
    el('h3', { text: m.title }), el('p', { class: 'genre', text: m.genre }),
    el('ul', { class: 'preview' }, ...m.preview.map(t => el('li', { text: t }))), chips, choose, ' ', star('map', m.id, m.title));
}

function pick(m) {
  current = m;
  for (const c of $('maps').children) {
    const on = c.querySelector('h3').textContent === m.title;
    c.classList.toggle('on', on);
    c.querySelector('.choose').textContent = on ? 'Chosen' : 'Choose';
  }
  $('config').hidden = false;
  $('config-title').textContent = m.title;
  $('cast').replaceChildren(el('legend', { text: 'Your cast' }), ...m.roles.map(r => el('label', {}, r.label,
    el('input', Object.assign({ name: 'role:' + r.id, maxlength: '20', pattern: "[A-Za-z' -]{0,20}" },
      r.required ? { required: '' } : { placeholder: 'optional' })))));
  $('twists').replaceChildren(el('legend', { text: 'Twists' }), ...m.axes.map(a => el('label', {}, a.label,
    el('select', { name: 'axis:' + a.id }, el('option', { value: '' }, 'Leave it open'),
      ...a.options.map((o, i) => el('option', { value: String(i) }, o))))));
}

function read() {
  const f = $('config');
  const cast = {}, pins = {};
  for (const r of current.roles) cast[r.id] = f.elements['role:' + r.id].value;
  for (const a of current.axes) pins[a.id] = f.elements['axis:' + a.id].value;
  return { map: current.id, cast, pins };
}


// ---------------------------------------------------------------- saves --
let you = null;
const say = t => { $('save-status').textContent = t; };

function load(cfg) {
  const m = catalog.maps.find(x => x.id === cfg.map);
  if (!m) return;
  $('q').value = '';
  search('', false);
  pick(m);
  const f = $('config');
  for (const r of m.roles) f.elements['role:' + r.id].value = cfg.cast[r.id] || '';
  for (const a of m.axes) f.elements['axis:' + a.id].value = cfg.pins[a.id] == null ? '' : String(cfg.pins[a.id]);
  $('config').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function render() {
  $('who').hidden = !account;
  $('who-text').textContent = account ? 'Showing the configs saved under this passkey.' : '';
  const saves = account ? list(localStorage, account) : [];
  $('save-list').replaceChildren(...saves.map(s => {
    const cfg = readSave(catalog, s);
    const del = el('button', { type: 'button' }, 'Delete');
    del.addEventListener('click', () => { remove(localStorage, account, s.id); render(); });
    const open = el('button', { type: 'button' }, 'Load');
    if (cfg) open.addEventListener('click', () => load(cfg)); else open.disabled = true;
    const when = s.savedAt ? new Date(s.savedAt).toLocaleString() : '';
    return el('li', {}, el('strong', { text: s.name || '(unnamed)' }), ' ',
      el('span', { class: 'meta', text: [s.map?.title, when, cfg ? '' : `saved as ${s.v || 'unknown'}, which this page can't load`].filter(Boolean).join(' · ') }),
      ' ', open, ' ', del);
  }));
  if (account && !saves.length) say('Nothing saved under this passkey yet.');
}

// The device account. The passkey gesture happens once per device, through the You frame; after that
// this device remembers which account it is (and its public key and reply key), so the page works
// offline. A send asks for the gesture again, over the exact batch.
function remember(r) {
  const a = r && r.account;
  const id = String((a && typeof a === 'object' ? a.credId : a) || '');
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw new Error('No account came back.');
  account = id;
  localStorage.setItem('storymaps.account', id);
  if (a && a.spki) localStorage.setItem('storymaps.spki', JSON.stringify({ spki: a.spki, alg: a.alg ?? -7 }));
  if (r.recipient) localStorage.setItem('storymaps.reply', r.recipient);
}

const challenge32 = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function signIn() {
  if (account) return account;
  if (!you) throw new Error(navigator.onLine ? 'The passkey frame has not loaded.' : 'You are offline. Use your passkey here once while online.');
  say('Use a passkey in the box above, or make a new one for this device.');
  remember(await you.prove({ challenge: challenge32(), reason: 'keep your story map configs on this device' }));
  say('');
  search($('q').value, false);
  renderOutbox();
  return account;
}

$('save-form').addEventListener('submit', async e => {
  e.preventDefault();
  if (!current) return;
  try {
    await signIn();
    put(localStorage, account, makeSave(catalog, read(), $('save-name').value));
    $('save-name').value = '';
    say('Saved on this device.');
    render();
  } catch (err) { say(err.message === 'cancelled' ? 'Not saved.' : 'Not saved: ' + err.message); }
});
$('forget').addEventListener('click', () => {
  account = '';
  for (const k of ['storymaps.account', 'storymaps.spki', 'storymaps.reply']) localStorage.removeItem(k);
  say('This device no longer opens to that passkey. What it saved stays here, under it.');
  search($('q').value, false); render(); renderOutbox();
});

// The passkey frame needs the network. Offline, the page carries on under the remembered account,
// and the frame is loaded again when the connection comes back.
let loadingYou = null;
function loadYou() {
  if (you || loadingYou || !navigator.onLine) return;
  $('you-slot').replaceChildren();
  loadingYou = embedYou($('you-slot'), YOU, { height: 0 }).then(y => { you = y; })
    .catch(() => { if (!account) say('The passkey frame did not load. Use your passkey here once while online.'); })
    .finally(() => { loadingYou = null; });
}
loadYou();
addEventListener('online', loadYou);

$('config').addEventListener('submit', e => e.preventDefault());
$('find').addEventListener('submit', e => { e.preventDefault(); search($('q').value, true); });
$('q').addEventListener('input', () => search($('q').value, false));

fetch('storymaps/catalog.json', { cache: 'no-cache' }).then(r => r.json()).then(c => { catalog = c; search('', false); render(); renderOutbox(); })
  .catch(() => { $('want').textContent = 'The catalog did not load.'; });

// --------------------------------------------------------------- outbox --
// Queue configs with a number of shots, offline or not; send them all in one passkey gesture. The
// batch is sealed here to the station (storymaps/station.json) before it leaves; results come back
// sealed to this passkey and open through the You frame.
const tell = t => { $('outbox-status').textContent = t; };
let station = '';
const loadStation = () => fetch('storymaps/station.json', { cache: 'no-cache' }).then(r => r.json())
  .then(j => { station = /^age1[0-9a-z]{58}$/.test(j.recipient || '') ? j.recipient : ''; renderOutbox(); }).catch(() => {});
loadStation();
addEventListener('online', loadStation);

function renderOutbox() {
  const items = account ? box.listOutbox(localStorage, account) : [];
  const sent = account ? box.listSent(localStorage, account) : [];
  $('outbox-list').replaceChildren(...items.map(i => {
    const x = el('button', { type: 'button' }, 'Remove');
    x.addEventListener('click', () => { box.drop(localStorage, account, [i.id]); renderOutbox(); });
    return el('li', {}, el('strong', { text: i.save.name }), ' ',
      el('span', { class: 'meta', text: `${i.shots} ${i.shots === 1 ? 'shot' : 'shots'} · ${i.save.map?.title || ''}` }), ' ', x);
  }));
  $('outbox-empty').hidden = !!items.length;
  const why = !items.length ? '' : !station ? 'Sending opens soon. Your outbox keeps until then.'
    : !navigator.onLine ? 'Offline. Your outbox keeps; send when you are back.' : '';
  $('send').disabled = !items.length || !!why;
  if (why) tell(why);
  $('sent-list').replaceChildren(...sent.map(b => {
    const check = el('button', { type: 'button' }, 'Check');
    const out = el('span', { class: 'meta' });
    check.addEventListener('click', () => checkBatch(b.batch, out));
    return el('li', {}, el('strong', { text: new Date(b.at).toLocaleString() }), ' ',
      el('span', { class: 'meta', text: `${b.items} config(s), ${b.shots} shot(s) · ${b.batch}` }), ' ', check, ' ', out);
  }));
  $('sent-head').hidden = !sent.length;
}

$('outbox-add').addEventListener('click', async () => {
  if (!current) return;
  try {
    await signIn();
    const save = makeSave(catalog, read(), $('save-name').value);
    box.add(localStorage, account, save, Number($('shots').value));
    tell(`Added: ${$('shots').value} × ${save.name}.`);
    $('save-name').value = '';
    renderOutbox();
  } catch (err) { tell(err.message === 'cancelled' ? '' : 'Not added: ' + err.message); }
});

$('send').addEventListener('click', async () => {
  const items = box.listOutbox(localStorage, account);
  try {
    if (!station) throw new Error('sending is not open yet');
    if (!you) throw new Error('the passkey frame has not loaded');
    const reply = localStorage.getItem('storymaps.reply');
    const batch = box.newBatchId();
    const plain = box.buildBatch({ batch, items, account, reply, email: $('email').value });
    const sealed = await encrypt(station, new TextEncoder().encode(JSON.stringify(plain)));
    const { challenge, nonce } = await workChallenge(await box.batchWorkId(batch, sealed));
    tell('Confirm with your passkey to send.');
    const r = await you.prove({ challenge, reason: `send ${items.length} story map config(s)` });
    if (r.account?.credId !== account) throw new Error('use the same passkey this outbox belongs to');
    const known = JSON.parse(localStorage.getItem('storymaps.spki') || 'null');
    const acct = { credId: account, spki: r.account.spki || known?.spki, alg: r.account.alg ?? known?.alg ?? -7 };
    if (!acct.spki) throw new Error('this passkey was made on another device; make one on this device to send from it');
    let bin = ''; for (const b of sealed) bin += String.fromCharCode(b);
    const res = await fetch('/api/batch', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ v: box.BATCH, batch, sealed: btoa(bin), nonce, account: acct, proof: r.proof }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || 'the send was refused (' + res.status + ')');
    box.recordSent(localStorage, account, batch, items);
    tell('Sent. ' + (j.says || ''));
    renderOutbox();
  } catch (err) { tell(err.message === 'cancelled' ? 'Not sent.' : 'Not sent: ' + err.message + '. Your outbox keeps.'); }
});

async function checkBatch(batch, out) {
  out.textContent = '…';
  try {
    const r = await fetch('/api/batch/' + batch, { cache: 'no-store' });
    const j = await r.json();
    out.replaceChildren(j.says || j.state || ('not found (' + r.status + ')'));
    for (const f of j.files || []) {
      const b = el('button', { type: 'button' }, 'Open ' + f.replace(/\.age$/, ''));
      b.addEventListener('click', () => openResult(batch, f).catch(e => { out.append(' ' + (e.message === 'cancelled' ? '' : e.message)); }));
      out.append(' ', b);
    }
  } catch { out.textContent = navigator.onLine ? 'Could not check.' : 'Offline.'; }
}

async function openResult(batch, file) {
  if (!you) throw new Error('the passkey frame has not loaded');
  const bytes = new Uint8Array(await (await fetch(`/api/batch/${batch}/out/${encodeURIComponent(file)}`)).arrayBuffer());
  let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
  const r = await you.open(btoa(bin), { reason: 'open your story map results' });
  const plain = Uint8Array.from(atob(r.plaintext), c => c.charCodeAt(0));
  const a = el('a', { href: URL.createObjectURL(new Blob([plain])), download: file.replace(/\.age$/, '') });
  document.body.append(a); a.click(); a.remove();
}

addEventListener('online', renderOutbox);
addEventListener('offline', renderOutbox);

// Offline: a small service worker keeps this page and what it loaded, so it opens with no network.
// The first visit is not yet under the worker, so the page puts itself and what it loaded in the
// same cache the worker answers from.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('storymaps-sw.js', { scope: './storymaps' }).catch(() => {});
  addEventListener('load', () => setTimeout(async () => {
    if (!navigator.onLine || !('caches' in self)) return;
    const urls = [location.pathname, ...performance.getEntriesByType('resource').map(e => e.name)]
      .map(u => new URL(u, location.href)).filter(u => u.origin === location.origin && !u.pathname.startsWith('/api/'))
      .map(u => u.pathname + u.search);
    const cache = await caches.open('storymaps-v1');
    await Promise.all([...new Set(urls)].map(u => cache.add(u).catch(() => {})));
  }, 1500));
}
$('send-form').addEventListener('submit', e => e.preventDefault());
