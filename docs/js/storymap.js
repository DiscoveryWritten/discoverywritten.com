// Story Maps: search the catalog, configure one map, and save configs on this device under a You
// passkey account. Nothing is sold here yet and nothing is sent to a server: the passkey frame only
// names the account, and saves live in localStorage (storymap-saves.mjs).
import { embedYou } from './you-embed.mjs?v=20261206d';
import { makeSave, readSave, list, put, remove } from './storymap-saves.mjs?v=20261206d';
import * as favs from './storymap-favs.mjs?v=20261206d';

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
let account = sessionStorage.getItem('storymaps.account') || '';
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

async function signIn() {
  if (account) return account;
  if (!you) throw new Error('The passkey frame has not loaded.');
  const challenge = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  say('Use a passkey in the box above, or make a new one for this device.');
  const r = await you.prove({ challenge, reason: 'keep your story map configs on this device' });
  account = String(r.account || '');
  if (!account) throw new Error('No account came back.');
  sessionStorage.setItem('storymaps.account', account);
  say('');
  search($('q').value, false);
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
  account = ''; sessionStorage.removeItem('storymaps.account'); say('Closed. Your configs and favorites stay on this device.'); search($('q').value, false); render();
});

embedYou($('you-slot'), YOU, { height: 0 }).then(y => { you = y; })
  .catch(() => say('The passkey frame did not load, so saving is off.'));

$('config').addEventListener('submit', e => e.preventDefault());
$('find').addEventListener('submit', e => { e.preventDefault(); search($('q').value, true); });
$('q').addEventListener('input', () => search($('q').value, false));

fetch('storymaps/catalog.json', { cache: 'no-cache' }).then(r => r.json()).then(c => { catalog = c; search('', false); render(); })
  .catch(() => { $('want').textContent = 'The catalog did not load.'; });
