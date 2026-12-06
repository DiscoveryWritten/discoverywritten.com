// node --test tools/bedshock-reports.test.mjs
//
// Checks the real docs/bedshock/reports.jsonl first (run it before committing a report),
// then the parser itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, check, tally, newestFirst } from '../docs/js/bedshock-reports.mjs';

const FILE = new URL('../docs/bedshock/reports.jsonl', import.meta.url);

const good = {
  schema: 1,
  id: '2026-12-06-ipad-1',
  at: '2026-12-06T20:00:00Z',
  minecraft: '1.26.30',
  platform: 'ios',
  results: [
    { capability: 'item.icon.animates_from_flipbook', verdict: 'YES', outcome: 'one_cycles' },
    { capability: 'render.attachable.reads_held_item_durability', verdict: 'NO' },
  ],
};

test('docs/bedshock/reports.jsonl: every line is a valid report', () => {
  const { errors } = parse(readFileSync(FILE, 'utf8'));
  assert.deepEqual(errors, [], errors.map((e) => `line ${e.line}: ${e.message}`).join('\n'));
});

test('a complete report passes', () => {
  assert.deepEqual(check(good), []);
});

test('comments, blank lines and CRLF are skipped', () => {
  const { reports, errors } = parse(`# header\r\n\r\n${JSON.stringify(good)}\r\n`);
  assert.equal(reports.length, 1);
  assert.deepEqual(errors, []);
});

test('a bad line is reported by number and does not take the good ones down', () => {
  const text = [JSON.stringify(good), '{not json', JSON.stringify({ ...good, id: 'b', platform: 'toaster' })].join('\n');
  const { reports, errors } = parse(text);
  assert.equal(reports.length, 1);
  assert.deepEqual(errors.map((e) => e.line), [2, 3]);
  assert.match(errors[1].message, /platform/);
});

test('duplicate ids keep the first', () => {
  const { reports, errors } = parse([good, { ...good, minecraft: '1.21.120' }].map((r) => JSON.stringify(r)).join('\n'));
  assert.equal(reports.length, 1);
  assert.equal(reports[0].minecraft, '1.26.30');
  assert.match(errors[0].message, /duplicate/);
});

test('verdicts are the three bedshock knows, and LOOK is not one of them', () => {
  const bad = { ...good, results: [{ capability: 'item.x.y', verdict: 'LOOK' }] };
  assert.match(check(bad).join(), /verdict/);
});

test('a report needs at least one result and a timezone on its time', () => {
  assert.match(check({ ...good, results: [] }).join(), /results/);
  assert.match(check({ ...good, at: '2026-12-06T20:00:00' }).join(), /at:/);
});

test('tally and order', () => {
  assert.deepEqual(tally(good), { YES: 1, NO: 1, INCONCLUSIVE: 0 });
  const older = { ...good, id: 'old', at: '2026-11-01T00:00:00Z' };
  assert.deepEqual(newestFirst([older, good]).map((r) => r.id), [good.id, 'old']);
});
