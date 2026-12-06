// Story Maps: keeps the buy button in step with the cast typed into the roles.
//
// The order carries the map and the cast as client_reference_id, which allows letters, digits,
// dashes and underscores (200 at most): storymap__<map>__<role>-<Name>__... Empty optional roles
// are left out. Until data-pay is set, the button shows but does nothing.
(() => {
  const buy = document.getElementById('buy');
  const cast = document.getElementById('cast');
  if (!buy || !cast) return;

  const clean = v => v.trim().replace(/[^A-Za-z -]/g, '').replace(/[ -]+/g, '_');

  function priceTag() {
    const pay = buy.dataset.pay;
    if (!pay) return;
    const parts = [buy.dataset.ref];
    for (const input of cast.elements) {
      const name = clean(input.value || '');
      if (name) parts.push(input.name + '-' + name);
    }
    const url = new URL(pay);
    url.searchParams.set('client_reference_id', parts.join('__').slice(0, 200));
    buy.href = url.toString();
  }

  if (buy.dataset.pay) {
    buy.removeAttribute('aria-disabled');
    buy.textContent = 'Buy';
    buy.rel = 'noopener';
    priceTag();
    cast.addEventListener('input', priceTag);
    buy.addEventListener('click', e => {
      if (!cast.checkValidity()) { e.preventDefault(); cast.reportValidity(); }
    });
  } else {
    buy.addEventListener('click', e => e.preventDefault());
  }
})();
