// Story Maps shelf page: search the catalog, configure one map, and keep the order reference
// and the buy button in step. The reference is built by storymap-ref.mjs, the same code the
// station reads it back with. Until data-pay is set the button shows but does nothing.
import { encode, quote, SHOTS } from './storymap-ref.mjs?v=20261206b';

const $ = id => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) k === 'text' ? (e.textContent = v) : e.setAttribute(k, v);
  e.append(...kids);
  return e;
};
const money = n => '$' + (Number.isInteger(n) ? n : n.toFixed(2));

let catalog = { maps: [] };
let current = null;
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
  const hits = words.length ? live.filter(m => words.every(w => haystack(m).includes(w))) : live;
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
  }
  $('maps').replaceChildren(...hits.map(card));
  if (hits.length && (!current || !hits.includes(current))) pick(hits[0]);
}

function card(m) {
  const chips = el('p', { class: 'chips' }, ...m.archetypes.map(a => {
    const b = el('button', { type: 'button', class: 'chip' }, a);
    b.addEventListener('click', () => { $('q').value = a; search(a, true); });
    return b;
  }));
  const choose = el('button', { type: 'button', class: 'choose' }, current === m ? 'Chosen' : 'Choose');
  choose.addEventListener('click', () => pick(m));
  return el('article', { class: 'map-card' + (current === m ? ' on' : ''), role: 'listitem' },
    el('h3', { text: m.title }), el('p', { class: 'genre', text: m.genre }),
    el('ul', { class: 'preview' }, ...m.preview.map(t => el('li', { text: t }))), chips, choose);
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
    el('select', { name: 'axis:' + a.id }, el('option', { value: '' }, 'Vary across shots'),
      ...a.options.map((o, i) => el('option', { value: String(i) }, o))))));
  update();
}

function read() {
  const f = $('config');
  const cast = {}, pins = {};
  for (const r of current.roles) cast[r.id] = f.elements['role:' + r.id].value;
  for (const a of current.axes) pins[a.id] = f.elements['axis:' + a.id].value;
  return { map: current.id, shots: Number($('shots').value), cast, pins };
}

function update() {
  if (!current) return;
  const cfg = read();
  const n = cfg.shots;
  const q = quote(n);
  const varying = current.axes.filter(a => cfg.pins[a.id] === '').length;
  $('tier').textContent = [
    q.tier === 'one' ? 'One shot: a single telling, at a small premium.'
      : q.tier === 'bulk' ? `Bulk: ${SHOTS.bulkFrom}–${SHOTS.max} shots, made in a queued run.`
      : `${n} shots, priced per shot.`,
    n > 1 && !varying ? 'Every twist is pinned, so the shots differ only in the telling.' : '',
  ].filter(Boolean).join(' ');
  $('offer-title').textContent = `${n} ${n === 1 ? 'shot' : 'shots'} of ${current.title}`;
  $('price').textContent = q.total == null ? '$—' : money(q.total);
  const r = encode(catalog, cfg);
  $('ref').textContent = r.ok ? 'Order reference: ' + r.ref : r.errors.join(' · ');
  $('ref').classList.toggle('bad', !r.ok);
  const buy = $('buy');
  if (buy.dataset.pay && r.ok && q.total != null) {
    const url = new URL(buy.dataset.pay);
    url.searchParams.set('client_reference_id', r.ref);
    buy.href = url.toString();
    buy.removeAttribute('aria-disabled');
    buy.textContent = 'Buy';
  } else {
    buy.href = '#';
    buy.setAttribute('aria-disabled', 'true');
    buy.textContent = buy.dataset.pay ? 'Finish the config' : 'Not open yet';
  }
}

$('buy').addEventListener('click', e => { if ($('buy').getAttribute('aria-disabled')) e.preventDefault(); });
$('config').addEventListener('input', update);
$('config').addEventListener('submit', e => e.preventDefault());
$('shots').max = SHOTS.max;
$('find').addEventListener('submit', e => { e.preventDefault(); search($('q').value, true); });
$('q').addEventListener('input', () => search($('q').value, false));

fetch('storymaps/catalog.json', { cache: 'no-cache' }).then(r => r.json()).then(c => { catalog = c; search('', false); })
  .catch(() => { $('want').textContent = 'The catalog did not load.'; });
