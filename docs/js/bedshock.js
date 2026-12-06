// Bedshock page: renders bedshock/reports.jsonl into #reports.
//
// Everything goes in through textContent, never innerHTML: the file is committed by
// hand and the page should not care what is in a note.
import { parse, tally, newestFirst } from './bedshock-reports.mjs?v=20261206';

const SOURCE = 'bedshock/reports.jsonl';

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

function day(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().slice(0, 10);
}

function renderReport(r) {
  const t = tally(r);
  const item = el('li', { class: 'report' });
  const details = el('details');
  const summary = el('summary');
  summary.append(
    el('span', { class: 'when' }, day(r.at)),
    el('span', { class: 'what' }, `${r.minecraft} · ${r.platform}${r.device ? ` · ${r.device}` : ''}`),
    el('span', { class: 'tally', 'aria-label': `${t.YES} yes, ${t.NO} no, ${t.INCONCLUSIVE} inconclusive` },
      `${t.YES} yes · ${t.NO} no · ${t.INCONCLUSIVE} ?`),
  );
  details.append(summary);

  const meta = el('dl', { class: 'meta' });
  for (const [label, value] of [['subject', r.subject], ['rig', r.rig], ['id', r.id]]) {
    if (!value) continue;
    meta.append(el('dt', {}, label), el('dd', {}, value));
  }
  details.append(meta);
  if (r.note) details.append(el('p', { class: 'report-note' }, r.note));

  const table = el('table', { class: 'results' });
  const head = el('tr');
  for (const h of ['capability', 'verdict', 'outcome / note']) head.append(el('th', { scope: 'col' }, h));
  const thead = el('thead');
  thead.append(head);
  table.append(thead);
  const body = el('tbody');
  for (const x of r.results) {
    const row = el('tr');
    row.append(
      el('td', { class: 'cap' }, x.capability),
      el('td', { class: `verdict ${x.verdict.toLowerCase()}` }, x.verdict),
      el('td', {}, [x.outcome, x.note].filter(Boolean).join(' · ')),
    );
    body.append(row);
  }
  table.append(body);
  details.append(table);
  item.append(details);
  return item;
}

async function load() {
  const list = document.getElementById('report-list');
  const status = document.getElementById('report-status');
  if (!list || !status) return;
  let text;
  try {
    const res = await fetch(SOURCE, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${res.status}`);
    text = await res.text();
  } catch (e) {
    status.textContent = 'Reports could not be loaded.';
    return;
  }
  const { reports, errors } = parse(text);
  for (const err of errors) console.warn(`[bedshock] ${SOURCE}:${err.line} skipped: ${err.message}`);
  list.replaceChildren(...newestFirst(reports).map(renderReport));
  const skipped = errors.length ? ` ${errors.length} line(s) skipped.` : '';
  status.textContent = reports.length
    ? `${reports.length} report${reports.length === 1 ? '' : 's'}.${skipped}`
    : `No reports yet.${skipped}`;
}

load();
