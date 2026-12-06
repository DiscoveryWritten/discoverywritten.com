// Saved Story Maps configs: kept in this browser's localStorage, under a You passkey account made on
// this device. Nothing is sent anywhere; the account is only a name for the shelf the saves sit on,
// so one device can hold several people's (or one person's several) collections.
//
// EACH SAVE CARRIES ITS OWN VERSION and is complete as written: the map id and title, the catalog
// schema it was made against, its twists and cast by id. There are no migrations. A tool that meets
// a save whose version it does not know shows it as unreadable and leaves it alone; what loading an
// old version into a newer tool means is decided when that happens.

export const VERSION = 'storymap-config/1';
const KEY = account => 'storymaps.saves.' + account;
const ID = /^[A-Za-z0-9_-]{1,200}$/;

export function makeSave(catalog, config, name, now = new Date(), id = null) {
  const map = (catalog.maps || []).find(m => m.id === config.map);
  if (!map) throw new Error('unknown map');
  const pins = {}, cast = {};
  for (const a of map.axes) {
    const p = config.pins?.[a.id];
    pins[a.id] = p === '' || p == null ? null : Number(p);
  }
  for (const r of map.roles) {
    const n = String(config.cast?.[r.id] || '').trim().slice(0, 40);
    if (n) cast[r.id] = n;
  }
  return {
    v: VERSION,
    id: id || now.getTime().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
    name: String(name || '').trim().slice(0, 60) || map.title,
    savedAt: now.toISOString(),
    catalog: catalog.schema,
    map: { id: map.id, title: map.title },
    pins,
    cast,
  };
}

// The config a current page can load from a save, or null when this tool cannot read that version
// or the map is gone from the catalog.
export function readSave(catalog, save) {
  if (!save || save.v !== VERSION) return null;
  const map = (catalog.maps || []).find(m => m.id === save.map?.id);
  if (!map) return null;
  const pins = {};
  for (const a of map.axes) {
    const p = save.pins?.[a.id];
    pins[a.id] = Number.isInteger(p) && p >= 0 && p < a.options.length ? p : null;
  }
  return { map: map.id, pins, cast: { ...save.cast } };
}

export function list(storage, account) {
  if (!ID.test(account || '')) return [];
  try {
    const all = JSON.parse(storage.getItem(KEY(account)) || '[]');
    return Array.isArray(all) ? all.filter(s => s && typeof s === 'object') : [];
  } catch { return []; }
}

export function put(storage, account, save) {
  if (!ID.test(account || '')) throw new Error('no account');
  const all = list(storage, account).filter(s => s.id !== save.id);
  all.unshift(save);
  storage.setItem(KEY(account), JSON.stringify(all));
  return all;
}

export function remove(storage, account, id) {
  const all = list(storage, account).filter(s => s.id !== id);
  storage.setItem(KEY(account), JSON.stringify(all));
  return all;
}
