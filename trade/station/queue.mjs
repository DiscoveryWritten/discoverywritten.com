// The working list: one flat file per order in the queue directory, named by session id.
// `ls queue/` is the queue. These files hold buyers' emails: keep them off git and off R2.
import { readFile, appendFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse, fold, line } from '../order.mjs';

const ID = /^cs_(live|test)_[A-Za-z0-9]+$/;

export function queue(dir) {
  const file = id => { if (!ID.test(id)) throw new Error(`not a session id: ${id}`); return join(dir, id); };
  return {
    dir,
    async init() { await mkdir(dir, { recursive: true }); },
    async has(id) { try { await readFile(file(id)); return true; } catch { return false; } },
    async read(id) { return fold(parse(await readFile(file(id), 'utf8'))); },
    async append(id, event, data) { await appendFile(file(id), line(event, data)); },
    async ids() { return (await readdir(dir)).filter(n => ID.test(n)).sort(); },
  };
}
