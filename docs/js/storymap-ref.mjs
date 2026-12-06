// Story Maps: one config, N shots. The buyer picks a map from the catalog (trade-node
// story-maps/catalog.json), casts its roles, pins each attempt axis or leaves it to vary, and
// orders N shots of that config. This module is the one reading of that config, used by the page
// to build the order reference and by the station to read it back. docs/js/storymap-ref.mjs is a
// byte-for-byte copy the browser loads; trade/test/storymap.test.mjs fails if the two differ.
//
// The order reference rides in Stripe's client_reference_id (letters, digits, - and _, 200 max):
//
//   sm1__<map>__<shots>__<axes>[__<role#>-<Name>]...
//
//   axes   one character per axis in catalog order: x = vary across shots, 0-9 = pinned option
//   cast   role index in catalog order, then the name: letters, words joined by single _
//
//   sm1__low-toll__3__x1x__0-Ada_Vane__1-Brom__2-Kell
//
// Because indices, not labels, are encoded, the catalog may only grow: never reorder or rename.

export const VERSION = 'sm1';
export const MAX_REF = 200;
export const NAME_MAX = 20;
const NAME = /^[A-Za-z]+(?:_[A-Za-z]+)*$/;

// Shot tiers. Prices are null until set: a null price means the offer is not open.
//   one    1 shot, a mild premium: more than one shot's share of two, less than two
//   each   2..bulkFrom-1, per shot
//   bulk   bulkFrom..max, per shot, queued for fulfilment
export const SHOTS = { min: 1, bulkFrom: 10, max: 20 };
export const PRICES = { one: null, each: null, bulk: null };

export function cleanName(v) {
  return String(v || '').replace(/[^A-Za-z ]/g, ' ').trim().split(/ +/).filter(Boolean).join('_').slice(0, NAME_MAX).replace(/_+$/, '');
}

export function findMap(catalog, id) {
  return (catalog.maps || []).find(m => m.id === id) || null;
}

// config: { map, shots, pins: { axisId: optionIndex|null }, cast: { roleId: name } }
// Returns { ok: true, ref } or { ok: false, errors: [...] }.
export function encode(catalog, config, shots = SHOTS) {
  const errors = [];
  const map = findMap(catalog, config.map);
  if (!map) return { ok: false, errors: ['unknown map'] };
  if (map.status !== 'live') errors.push('map is not on sale');
  const n = Number(config.shots);
  if (!Number.isInteger(n) || n < shots.min || n > shots.max) errors.push(`shots must be ${shots.min} to ${shots.max}`);
  const pins = config.pins || {};
  const axes = map.axes.map(a => {
    const p = pins[a.id];
    if (p == null || p === '') return 'x';
    const i = Number(p);
    if (!Number.isInteger(i) || i < 0 || i >= a.options.length || i > 9) { errors.push(`bad pin for ${a.id}`); return 'x'; }
    return String(i);
  }).join('');
  const cast = [];
  map.roles.forEach((r, i) => {
    const name = cleanName((config.cast || {})[r.id]);
    if (!name) { if (r.required) errors.push(`${r.label} needs a name`); return; }
    cast.push(`${i}-${name}`);
  });
  const ref = [VERSION, map.id, n, axes, ...cast].join('__');
  if (ref.length > MAX_REF) errors.push('names are too long to fit the order');
  return errors.length ? { ok: false, errors } : { ok: true, ref };
}

export function decode(catalog, ref, shots = SHOTS) {
  const parts = String(ref || '').split('__');
  if (parts[0] !== VERSION || parts.length < 4) return null;
  const [, id, n, axes, ...rest] = parts;
  const map = findMap(catalog, id);
  if (!map || axes.length !== map.axes.length) return null;
  const count = Number(n);
  if (!/^\d+$/.test(n) || count < shots.min || count > shots.max) return null;
  const pins = {};
  for (let i = 0; i < map.axes.length; i++) {
    const c = axes[i];
    if (c === 'x') { pins[map.axes[i].id] = null; continue; }
    if (!/^\d$/.test(c) || Number(c) >= map.axes[i].options.length) return null;
    pins[map.axes[i].id] = Number(c);
  }
  const cast = {};
  for (const seg of rest) {
    const m = seg.match(/^(\d+)-(.+)$/);
    if (!m || !NAME.test(m[2]) || !map.roles[Number(m[1])]) return null;
    cast[map.roles[Number(m[1])].id] = m[2].replace(/_/g, ' ');
  }
  if (map.roles.some(r => r.required && !cast[r.id])) return null;
  return { map: map.id, shots: count, pins, cast };
}

// What N shots cost, and whether they queue. total is null while prices are unset.
export function quote(n, prices = PRICES, shots = SHOTS) {
  const tier = n <= 1 ? 'one' : n >= shots.bulkFrom ? 'bulk' : 'each';
  const unit = prices[tier];
  const total = unit == null ? null : tier === 'one' ? unit : unit * n;
  return { tier, unit, total, queued: tier === 'bulk' };
}

// The rules the user set for the tiers, checked whenever prices are filled in.
export function checkPrices(p = PRICES, shots = SHOTS) {
  if (p.one == null || p.each == null || p.bulk == null) return ['prices are not set'];
  const errs = [];
  if (!(p.one > p.each)) errs.push('one shot should cost more than a shot in a pair');
  if (!(p.one < 2 * p.each)) errs.push('one shot should cost less than two');
  if (!(p.bulk < p.each)) errs.push('bulk shots should cost less each');
  if (!(shots.max >= shots.bulkFrom)) errs.push('bulk needs room under the cap');
  return errs;
}
