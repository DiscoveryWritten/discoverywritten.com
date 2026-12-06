#!/usr/bin/env node
// Story Maps jobs, on the station: the batches buyers sent, worked by hand for now.
//
//   node trade/station/storymaps.mjs pull                 fetch new batches from R2 and open them here
//   node trade/station/storymaps.mjs list                 one line per job: batch, state, items, shots, email
//   node trade/station/storymaps.mjs show <batch>         the whole job: every config, cast and twist
//   node trade/station/storymaps.mjs mark <batch> <state> [note]    received | working | delivered | declined
//   node trade/station/storymaps.mjs answer <batch> <file>          seal a result to the buyer's passkey, post it
//
// <batch> may be any unique part of the start or end of the id.
//
// A batch arrives sealed to this station (STATION_AGE_IDENTITY, an AGE-SECRET-KEY-1… made with
// age-keygen; its recipient goes in docs/storymaps/station.json). `pull` opens it into
// ~/.trade/storymaps/<batch>/ (override with STORYMAPS_JOBS): batch.json is the buyer's whole
// request, email included, so keep that folder off git and R2. A result is sealed to the buyer's own
// passkey (the batch's `reply`), so R2 holds only what that passkey opens. Notifying is by email,
// by hand: `show` prints the address when the buyer left one.
//
// Environment: R2_ACCOUNT, R2_KEY_ID, R2_SECRET, R2_BUCKET (default dw-trade), STATION_AGE_IDENTITY.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { bucket } from './r2.mjs';
import { encrypt, decrypt } from '../vendor/you/age-seal.mjs';
import { STATES } from '../web/batch-api.mjs';

const NAME = /^[A-Za-z0-9._-]{1,120}$/;

export function jobs({ store, dir, identity, now = () => new Date(), log = console.log }) {
  const path = (b, f) => join(dir, b, f);
  const readJson = async f => JSON.parse(await readFile(f, 'utf8'));

  async function all() {
    let names = [];
    try { names = await readdir(dir); } catch { return []; }
    const out = [];
    for (const b of names.sort()) {
      try { out.push({ batch: await readJson(path(b, 'batch.json')), job: await readJson(path(b, 'job.json')) }); } catch {}
    }
    return out;
  }
  async function resolve(part) {
    const hits = (await all()).filter(j => j.batch.batch.startsWith(part) || j.batch.batch.endsWith(part));
    if (hits.length !== 1) throw new Error(hits.length ? `"${part}" matches ${hits.length} jobs` : `no job matches "${part}"`);
    return hits[0];
  }
  async function publish(job) {
    const status = { v: 1, batch: job.batch, state: job.state, says: STATES[job.state], at: job.log.at(-1).at, files: job.files };
    await store.put(`batches/${job.batch}/status.json`, JSON.stringify(status), 'application/json');
    await writeFile(path(job.batch, 'job.json'), JSON.stringify(job, null, 2));
    return status;
  }

  return {
    async pull() {
      const have = new Set((await all()).map(j => j.batch.batch));
      const ids = (await store.list('inbox/')).filter(k => k.endsWith('.json')).map(k => basename(k, '.json'));
      const fresh = [];
      for (const id of ids.filter(i => !have.has(i))) {
        const sealed = await store.get(`inbox/${id}.age`);
        if (!sealed) { log(`${id}  no sealed file yet`); continue; }
        const batch = JSON.parse(new TextDecoder().decode(await decrypt(identity, new Uint8Array(sealed))));
        if (batch.batch !== id) { log(`${id}  sealed batch names ${batch.batch}; skipped`); continue; }
        const meta = JSON.parse((await store.get(`inbox/${id}.json`)).toString());
        await mkdir(join(dir, id), { recursive: true });
        await writeFile(path(id, 'batch.json'), JSON.stringify(batch, null, 2));
        await writeFile(path(id, 'job.json'), JSON.stringify({ v: 1, batch: id, state: 'received', files: [],
          log: [{ at: meta.at, state: 'received', note: 'sent from the buyer\'s device' }] }, null, 2));
        fresh.push(id);
        log(`${id}  new  ${batch.items.length} config(s), ${batch.items.reduce((n, i) => n + i.shots, 0)} shot(s)${batch.email ? '  email ' + batch.email : ''}`);
      }
      if (!fresh.length) log('nothing new');
      return fresh;
    },
    async list() {
      const rows = (await all()).map(({ batch, job }) => [batch.batch, job.state.padEnd(9), `${batch.items.length} config(s)`,
        `${batch.items.reduce((n, i) => n + i.shots, 0)} shot(s)`, batch.email || '-', job.files.length ? job.files.join(',') : ''].join('  '));
      log(rows.length ? rows.join('\n') : 'no jobs');
      return rows;
    },
    async show(part) {
      const { batch, job } = await resolve(part);
      log(`${batch.batch}  ${job.state}  sent ${batch.at}  email ${batch.email || '(none)'}`);
      for (const [i, it] of batch.items.entries()) {
        const s = it.save;
        const pins = Object.entries(s.pins || {}).map(([k, v]) => `${k}=${v == null ? 'open' : v}`).join(' ');
        const cast = Object.entries(s.cast || {}).map(([k, v]) => `${k}: ${v}`).join(', ');
        log(`  ${i + 1}. ${it.shots} × ${s.map?.title || s.map?.id} (${s.v})  "${s.name}"\n     twists ${pins}\n     cast   ${cast || '(none)'}`);
      }
      for (const l of job.log) log(`  ${l.at}  ${l.state}${l.note ? '  ' + l.note : ''}`);
      return { batch, job };
    },
    async mark(part, state, note = '') {
      if (!STATES[state]) throw new Error(`state must be one of ${Object.keys(STATES).join(', ')}`);
      const { job } = await resolve(part);
      job.state = state;
      job.log.push({ at: now().toISOString(), state, note });
      const s = await publish(job);
      log(`${job.batch}  ${state}`);
      return s;
    },
    async answer(part, file) {
      const { batch, job } = await resolve(part);
      const name = basename(file) + '.age';
      if (!NAME.test(name)) throw new Error('name the file with letters, digits, . _ - only');
      const sealed = await encrypt(batch.reply, new Uint8Array(await readFile(file)));
      await store.put(`batches/${job.batch}/out/${name}`, sealed, 'application/octet-stream');
      if (!job.files.includes(name)) job.files.push(name);
      job.log.push({ at: now().toISOString(), state: job.state, note: 'posted ' + name });
      await publish(job);
      log(`${job.batch}  posted ${name}, sealed to the buyer's passkey`);
      return name;
    },
  };
}

async function main([cmd, ...args]) {
  const need = k => { if (!process.env[k]) throw new Error(`set ${k}`); return process.env[k]; };
  const endpoint = process.env.R2_ENDPOINT;
  const store = bucket({ account: endpoint ? undefined : need('R2_ACCOUNT'), endpoint, key: need('R2_KEY_ID'),
    secret: need('R2_SECRET'), name: process.env.R2_BUCKET || 'dw-trade' });
  const j = jobs({ store, dir: process.env.STORYMAPS_JOBS || join(homedir(), '.trade', 'storymaps'),
    identity: cmd === 'pull' ? need('STATION_AGE_IDENTITY') : null });
  if (!j[cmd]) throw new Error('usage: pull | list | show <batch> | mark <batch> <state> [note] | answer <batch> <file>');
  await j[cmd](...args);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
}
