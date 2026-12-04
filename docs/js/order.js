// /order?s=<checkout session id>: show the order number, then follow the status the station
// publishes at /api/order/<id>. Polls while the order is moving and stops when it is settled.
(() => {
  const s = new URLSearchParams(location.search).get('s') || '';
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(s)) return;
  const $ = id => document.getElementById(id);
  $('order-id').textContent = s;
  $('order-paid').hidden = false;
  $('order-none').hidden = true;

  const SETTLED = ['delivered', 'refunded', 'cancelled'];
  const api = '/api/order/' + s;
  let wait = 5000, last = '';

  function el(tag, text, attrs = {}) {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  }

  function render(o) {
    $('order-live').hidden = false;
    $('order-title').textContent = o.title || 'Your order';
    $('order-says').textContent = o.says || o.state;
    $('order-timeline').replaceChildren(...(o.timeline || []).map(t =>
      el('li', `${t.state} · ${new Date(t.at).toLocaleString()}${t.note ? ' · ' + t.note : ''}`)));
    const items = o.items || [];
    $('order-items').replaceChildren(...items.map(i => {
      const li = el('li');
      li.append(el('a', i.name, { href: `${api}/out/${encodeURIComponent(i.name)}`, rel: 'noopener' }),
        document.createTextNode(i.role === 'proof' ? ' (draft)' : ''));
      return li;
    }));
    const proofs = items.filter(i => i.role === 'proof');
    const form = $('order-pick');
    form.hidden = !(o.state === 'proofs' && o.pick && proofs.length);
    if (!form.hidden && !form.dataset.ready) {
      form.dataset.ready = '1';
      $('order-pick-boxes').replaceChildren(...proofs.map((p, n) => {
        const label = el('label');
        label.append(el('input', null, { type: 'checkbox', value: String(n + 1) }), document.createTextNode(' ' + p.name));
        return label;
      }));
      form.addEventListener('submit', e => {
        e.preventDefault();
        const picked = [...form.querySelectorAll('input:checked')].map(b => b.value);
        if (!picked.length) return;
        const url = new URL(o.pick.url);
        url.searchParams.set('client_reference_id', o.pick.ref + picked.join('-'));
        location.href = url.toString();
      });
    }
  }

  async function poll() {
    try {
      const r = await fetch(api, { cache: 'no-store' });
      if (r.status === 400 || r.status === 503) return; // not wired up: the plain message stands
      const o = await r.json();
      const sig = JSON.stringify(o);
      if (sig !== last) { last = sig; wait = 5000; render(r.ok ? o : { says: o.says }); }
      else wait = Math.min(wait * 1.5, 60000);
      if (r.ok && SETTLED.includes(o.state)) return;
    } catch { wait = Math.min(wait * 2, 60000); }
    setTimeout(poll, wait);
  }
  poll();
})();
