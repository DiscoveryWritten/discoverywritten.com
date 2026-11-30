// The stage: drives a framed product page over postMessage, and keeps the buy
// button in step with what is on it.
//
// Protocol "play/1" is owned by the product (stagecraft docs/play/text/). This
// side only speaks it. Messages go to the frame's own origin and are accepted
// only from it.
(() => {
  const PROTO = 'play/1';
  const frame = document.getElementById('stage');
  if (!frame) return;

  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if (local && frame.dataset.local) frame.src = frame.dataset.local;
  const origin = new URL(frame.src).origin;

  const status = document.getElementById('stage-status');
  const form = document.getElementById('drive');
  const word = document.getElementById('word');
  const buy = document.getElementById('buy');
  let live = false;

  const send = msg => frame.contentWindow.postMessage(Object.assign({ stagecraft: PROTO }, msg), origin);

  // The order carries the word. client_reference_id allows letters, digits,
  // dashes and underscores, so spaces become underscores.
  function priceTag() {
    const pay = buy.dataset.pay;
    if (!pay) return;
    const ref = 'text-path__' + word.value.trim().toUpperCase().replace(/ +/g, '_');
    const url = new URL(pay);
    url.searchParams.set('client_reference_id', ref.slice(0, 200));
    buy.href = url.toString();
  }
  if (buy.dataset.pay) {
    buy.removeAttribute('aria-disabled');
    buy.textContent = 'Buy';
    buy.rel = 'noopener';
    priceTag();
  } else {
    buy.addEventListener('click', e => e.preventDefault());
  }

  window.addEventListener('message', e => {
    if (e.origin !== origin || e.source !== frame.contentWindow) return;
    const m = e.data;
    if (!m || m.stagecraft !== PROTO) return;
    if (m.hello) { live = true; status.textContent = 'live · ' + m.hello.ins.join(' · '); }
    if (m.refused) status.textContent = m.refused[0];
    if (m.ok) { status.textContent = 'live'; send({ play: true }); priceTag(); }
    if (m.ended) status.textContent = 'live · click the stage to replay';
  });

  // Say hello until the stage answers; a lazy frame may not be listening yet.
  frame.addEventListener('load', () => {
    let tries = 0;
    const knock = setInterval(() => {
      if (live || ++tries > 20) { clearInterval(knock); if (!live) status.textContent = 'the stage did not answer'; return; }
      send({ hello: true });
    }, 250);
  });

  form.addEventListener('submit', e => {
    e.preventDefault();
    if (!live) return;
    send({ set: { text: word.value.trim().toUpperCase() || 'ANTIBODY' } });
  });
})();
