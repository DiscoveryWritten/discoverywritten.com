// Reads the Stripe checkout session id from ?s= and shows it as the order number.
(() => {
  const s = new URLSearchParams(location.search).get('s') || '';
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(s)) return;
  document.getElementById('order-id').textContent = s;
  document.getElementById('order-paid').hidden = false;
  document.getElementById('order-none').hidden = true;
})();
