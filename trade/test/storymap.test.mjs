// node --test trade/test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { encode, decode, quote, checkPrices, cleanName, SHOTS } from '../storymap.mjs';
import { offerFor } from '../offers.mjs';
import { handle as signal, normalize } from '../web/signal-api.mjs';

const root = new URL('../../', import.meta.url);
const catalog = JSON.parse(await readFile(new URL('docs/storymaps/catalog.json', root), 'utf8'));

test('the browser copy of the codec is the codec', async () => {
  const a = await readFile(new URL('trade/storymap.mjs', root), 'utf8');
  const b = await readFile(new URL('docs/js/storymap-ref.mjs', root), 'utf8');
  assert.equal(b, a, 'cp trade/storymap.mjs docs/js/storymap-ref.mjs');
});

test('catalog: every map, role, axis and option is encodable', () => {
  assert.equal(catalog.schema, 'storymaps-catalog/1');
  const ids = new Set();
  for (const m of catalog.maps) {
    assert.match(m.id, /^[a-z0-9-]{1,24}$/);
    assert.ok(!ids.has(m.id)); ids.add(m.id);
    assert.ok(m.roles.length <= 10 && m.axes.length >= 1);
    for (const a of m.axes) assert.ok(a.options.length >= 2 && a.options.length <= 10);
    assert.ok(m.archetypes.length > 0);
  }
});

const cfg = { map: 'low-toll', shots: 3, pins: { river: 1 },
  cast: { investigator: 'Ada Vane', claimant: 'Brom', 'ferry-master': 'Kell', magistrate: '' } };

test('a config round-trips through the order reference', () => {
  const r = encode(catalog, cfg);
  assert.deepEqual(r, { ok: true, ref: 'sm1__low-toll__3__x1x__0-Ada_Vane__1-Brom__2-Kell' });
  assert.deepEqual(decode(catalog, r.ref), { map: 'low-toll', shots: 3,
    pins: { culprit: null, river: 1, town: null },
    cast: { investigator: 'Ada Vane', claimant: 'Brom', 'ferry-master': 'Kell' } });
  assert.equal(offerFor({ client_reference_id: r.ref }).offer.id, 'storymaps/shots');
});

test('the longest legal config still fits in client_reference_id', () => {
  const long = 'Abcdefghij Klmnopqrst';
  const cast = Object.fromEntries(catalog.maps[0].roles.map(r => [r.id, long]));
  const r = encode(catalog, { map: 'low-toll', shots: SHOTS.max, pins: { culprit: 2, river: 1, town: 1 }, cast });
  assert.ok(r.ok, r.errors);
  assert.ok(r.ref.length <= 200 && /^[A-Za-z0-9_-]+$/.test(r.ref));
});

test('bad configs are refused, not guessed', () => {
  assert.deepEqual(encode(catalog, { ...cfg, map: 'nope' }).errors, ['unknown map']);
  assert.ok(encode(catalog, { ...cfg, shots: 0 }).errors[0].startsWith('shots'));
  assert.ok(encode(catalog, { ...cfg, shots: SHOTS.max + 1 }).errors[0].startsWith('shots'));
  assert.ok(encode(catalog, { ...cfg, cast: { investigator: 'Ada' } }).errors.includes('Claimant needs a name'));
  assert.ok(encode(catalog, { ...cfg, pins: { river: 5 } }).errors.includes('bad pin for river'));
  assert.equal(cleanName('  Mary-Jo  O\'Neil 3rd '), 'Mary_Jo_O_Neil_rd');
  for (const bad of ['sm2__low-toll__3__xxx__0-A__1-B__2-C', 'sm1__low-toll__3__xx__0-A__1-B__2-C',
    'sm1__low-toll__3__x9x__0-A__1-B__2-C', 'sm1__low-toll__3__xxx__0-A__1-B', 'sm1__low-toll__99__xxx__0-A__1-B__2-C'])
    assert.equal(decode(catalog, bad), null, bad);
});

test('tiers: one shot, a few, bulk queues', () => {
  assert.deepEqual(quote(1), { tier: 'one', unit: null, total: null, queued: false });
  assert.equal(quote(5).tier, 'each');
  assert.deepEqual(quote(SHOTS.bulkFrom), { tier: 'bulk', unit: null, total: null, queued: true });
  const p = { one: 7, each: 5, bulk: 4 };
  assert.equal(quote(1, p).total, 7);
  assert.equal(quote(3, p).total, 15);
  assert.equal(quote(12, p).total, 48);
  assert.deepEqual(checkPrices(p), []);
  assert.deepEqual(checkPrices({ one: 11, each: 5, bulk: 4 }), ['one shot should cost less than two']);
  assert.deepEqual(checkPrices(), ['prices are not set']);
});

const req = (body, method = 'POST') => new Request('https://x/api/signal', { method, body: method === 'POST' ? JSON.stringify(body) : undefined });

test('signals: tiny, anonymous, off until bound', async () => {
  const put = [];
  const bucket = { put: async (k, v) => put.push([k, JSON.parse(v)]) };
  assert.equal((await signal(req({ kind: 'miss', q: 'x' }), undefined)).status, 503);
  assert.equal((await signal(req(null, 'GET'), bucket)).status, 405);
  assert.equal((await signal(req({ kind: 'rant', q: 'x' }), bucket)).status, 400);
  const at = new Date('2026-12-06T19:00:00Z');
  assert.equal((await signal(req({ kind: 'miss', q: '  Depressed   SIDEKICK!! ' }), bucket, at)).status, 202);
  assert.match(put[0][0], /^signals\/2026-12-06\/miss\/\d+-[0-9a-f]{8}\.json$/);
  assert.deepEqual(put[0][1], { v: 1, kind: 'miss', q: 'depressed sidekick', at: at.toISOString() });
  assert.equal(normalize('a'.repeat(99)).length, 40);
});

const saves = await import('../../docs/js/storymap-saves.mjs');
const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m }; };

test('saves: versioned, complete, per account, and never migrated', () => {
  const s = memory();
  const at = new Date('2026-12-06T20:00:00Z');
  const save = saves.makeSave(catalog, { map: 'low-toll', pins: { culprit: '', river: '1' }, cast: { investigator: ' Ada Vane ', magistrate: '' } }, '', at, 'a1');
  assert.deepEqual(save, { v: 'storymap-config/1', id: 'a1', name: 'The Low Toll', savedAt: at.toISOString(),
    catalog: 'storymaps-catalog/1', map: { id: 'low-toll', title: 'The Low Toll' },
    pins: { culprit: null, river: 1, town: null }, cast: { investigator: 'Ada Vane' } });
  saves.put(s, 'acct-A', save);
  saves.put(s, 'acct-A', { ...save, name: 'renamed' });
  assert.equal(saves.list(s, 'acct-A').length, 1);
  assert.deepEqual(saves.list(s, 'acct-B'), []);
  assert.deepEqual(saves.readSave(catalog, save), { map: 'low-toll', pins: { culprit: null, river: 1, town: null }, cast: { investigator: 'Ada Vane' } });
  assert.equal(saves.readSave(catalog, { ...save, v: 'storymap-config/2' }), null);
  assert.equal(saves.readSave(catalog, { ...save, map: { id: 'gone' } }), null);
  saves.remove(s, 'acct-A', 'a1');
  assert.deepEqual(saves.list(s, 'acct-A'), []);
  assert.throws(() => saves.put(s, '', save));
});

const favs = await import('../../docs/js/storymap-favs.mjs');

test('favorites: per item versioned, unknown records kept, ranking', () => {
  const s = memory();
  s.setItem('storymaps.favs.acct-A', JSON.stringify([{ v: 'storymap-fav/9', kind: 'mood', ref: 'x' }]));
  favs.toggle(s, 'acct-A', 'archetype', 'ticking clock', new Date('2026-12-06T20:00:00Z'));
  favs.toggle(s, 'acct-A', 'map', 'b');
  assert.equal(JSON.parse(s.getItem('storymaps.favs.acct-A')).length, 3, 'the unknown record survives');
  assert.deepEqual(favs.list(s, 'acct-A').map(f => f.ref), ['b', 'ticking clock']);
  favs.toggle(s, 'acct-A', 'map', 'b');
  assert.deepEqual(favs.list(s, 'acct-A').map(f => f.ref), ['ticking clock']);
  assert.deepEqual(favs.list(s, 'acct-B'), []);
  const maps = [{ id: 'a', archetypes: ['mystery'] }, { id: 'b', archetypes: ['ticking clock'] }, { id: 'c', archetypes: [] }];
  assert.deepEqual(favs.rank(maps, favs.list(s, 'acct-A')).map(m => m.id), ['b', 'a', 'c']);
  assert.deepEqual(favs.rank(maps, [...favs.list(s, 'acct-A'), { v: 'storymap-fav/1', kind: 'map', ref: 'c' }]).map(m => m.id), ['c', 'b', 'a']);
  assert.throws(() => favs.toggle(s, '', 'map', 'a'));
});
