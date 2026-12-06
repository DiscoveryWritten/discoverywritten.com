// Bedshock test reports: parse and check docs/bedshock/reports.jsonl.
//
// Shared by the page (js/bedshock.js) and the check (tools/bedshock-reports.test.mjs),
// so the file the test passes is exactly the file the page can render. The format is
// written down in docs/bedshock/README.md.

export const PLATFORMS = ['windows', 'ios', 'android', 'xbox', 'playstation', 'switch', 'bds', 'other'];
export const VERDICTS = ['YES', 'NO', 'INCONCLUSIVE'];

const ID = /^[A-Za-z0-9._-]{1,80}$/;
const CAPABILITY = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/;
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/;
const VERSION = /^\d+(\.\d+){1,4}$/;

const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const optionalText = (v) => v === undefined || typeof v === 'string';

// One report object -> a list of problems (empty when it is fine).
export function check(r) {
  const out = [];
  if (r === null || typeof r !== 'object' || Array.isArray(r)) return ['not a JSON object'];
  if (r.schema !== 1) out.push('schema must be 1');
  if (!isText(r.id) || !ID.test(r.id)) out.push('id: letters, digits, . _ - only');
  if (!isText(r.at) || !ISO.test(r.at) || Number.isNaN(Date.parse(r.at))) {
    out.push('at: ISO 8601 with a timezone, e.g. 2026-12-06T20:00:00Z');
  }
  if (!isText(r.minecraft) || !VERSION.test(r.minecraft)) out.push('minecraft: a version like 1.26.30');
  if (!PLATFORMS.includes(r.platform)) out.push(`platform: one of ${PLATFORMS.join(', ')}`);
  for (const k of ['device', 'subject', 'rig', 'note']) {
    if (!optionalText(r[k])) out.push(`${k}: text if present`);
  }
  if (!Array.isArray(r.results) || r.results.length === 0) {
    out.push('results: at least one');
  } else {
    r.results.forEach((x, i) => {
      if (x === null || typeof x !== 'object') { out.push(`results[${i}]: not an object`); return; }
      if (!isText(x.capability) || !CAPABILITY.test(x.capability)) {
        out.push(`results[${i}].capability: a bedshock id like item.max_durability.int16_ceiling`);
      }
      if (!VERDICTS.includes(x.verdict)) out.push(`results[${i}].verdict: one of ${VERDICTS.join(', ')}`);
      for (const k of ['outcome', 'note']) {
        if (!optionalText(x[k])) out.push(`results[${i}].${k}: text if present`);
      }
    });
  }
  return out;
}

// The whole file -> { reports, errors }. A bad line is reported and left out; it never
// takes the good ones down with it. Duplicate ids keep the first and report the rest.
export function parse(text) {
  const reports = [];
  const errors = [];
  const seen = new Set();
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    let r;
    try { r = JSON.parse(line); } catch (e) {
      errors.push({ line: i + 1, message: `not JSON (${e.message})` });
      return;
    }
    const problems = check(r);
    if (problems.length) {
      errors.push({ line: i + 1, message: problems.join('; ') });
      return;
    }
    if (seen.has(r.id)) {
      errors.push({ line: i + 1, message: `duplicate id ${r.id}` });
      return;
    }
    seen.add(r.id);
    reports.push(r);
  });
  return { reports, errors };
}

export function tally(report) {
  const t = { YES: 0, NO: 0, INCONCLUSIVE: 0 };
  for (const x of report.results) t[x.verdict] += 1;
  return t;
}

// Newest first, by when the test was played.
export function newestFirst(reports) {
  return [...reports].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
