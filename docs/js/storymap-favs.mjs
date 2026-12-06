// Favorites: maps and archetypes a person marked, kept in this browser's localStorage under the same
// You device account as their saved configs. The page sorts and surfaces by them; nothing is sent.
//
// One record per favorite, each with its own version, so a newer page can add kinds or fields
// without touching what is here. Records this page can't read are kept exactly as they are when it
// writes: it never drops what it doesn't understand.

export const VERSION = 'storymap-fav/1';
export const KINDS = ['map', 'archetype'];
const KEY = account => 'storymaps.favs.' + account;
const ID = /^[A-Za-z0-9_-]{1,200}$/;

function raw(storage, account) {
  if (!ID.test(account || '')) return [];
  try { const all = JSON.parse(storage.getItem(KEY(account)) || '[]'); return Array.isArray(all) ? all : []; }
  catch { return []; }
}

const known = f => f && f.v === VERSION && KINDS.includes(f.kind) && typeof f.ref === 'string';

// The favorites this page can read.
export function list(storage, account) {
  return raw(storage, account).filter(known);
}

export function has(favs, kind, ref) {
  return favs.some(f => f.kind === kind && f.ref === ref);
}

// Adds or removes one favorite. Returns the readable list after.
export function toggle(storage, account, kind, ref, now = new Date()) {
  if (!ID.test(account || '')) throw new Error('no account');
  if (!KINDS.includes(kind)) throw new Error('unknown kind');
  ref = String(ref).slice(0, 60);
  const all = raw(storage, account);
  const i = all.findIndex(f => known(f) && f.kind === kind && f.ref === ref);
  if (i >= 0) all.splice(i, 1);
  else all.unshift({ v: VERSION, kind, ref, at: now.toISOString() });
  storage.setItem(KEY(account), JSON.stringify(all));
  return all.filter(known);
}

// Maps in the order a person would want them: favorited maps first, then by how many favorited
// archetypes a map carries, then catalog order.
export function rank(maps, favs) {
  const arch = new Set(favs.filter(f => f.kind === 'archetype').map(f => f.ref));
  const score = m => (has(favs, 'map', m.id) ? 1000 : 0) + m.archetypes.filter(a => arch.has(a)).length;
  return maps.map((m, i) => [m, score(m), i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(x => x[0]);
}
