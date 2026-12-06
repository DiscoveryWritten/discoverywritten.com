// The offer catalog: what a Stripe checkout session was for, and which lifecycle it follows.
//
// An order is one paid checkout session. Its offer decides its kind, and its kind decides the
// states it may pass through. Two kinds exist so far:
//
//   one-shot  pay, then we make the thing and deliver it.            ($5 Stagecraft text animation)
//   shots     pay for N shots of one config; all are delivered, big orders wait in a queue.
//                                                                    (Story Maps, not open)
//   n-shot    pay a small price for several drafts (proofs), the buyer picks some, and each
//             pick is its own paid order that names this one as its parent.     (wisps, coming)
//
// A pick is an order of kind "pick". Its client_reference_id is pick__<parent session id>__<n-m>,
// so the station can tie it back to the proofs it chose from.

export const STATES = {
  received:  'Paid. Your order is in the queue.',
  queued:    'A bulk order: waiting for its turn in the run.',
  cooking:   'Being made.',
  partner:   'Sent to the partner service that renders it.',
  proofs:    'Drafts are ready. Pick the ones you want finished.',
  picked:    'Picks received. Those are being finished as their own orders.',
  delivered: 'Delivered.',
  refunded:  'Refunded.',
  cancelled: 'Cancelled.',
};

export const KINDS = {
  'one-shot': ['received', 'cooking', 'partner', 'delivered', 'refunded', 'cancelled'],
  'n-shot':   ['received', 'cooking', 'partner', 'proofs', 'picked', 'delivered', 'refunded', 'cancelled'],
  'shots':    ['received', 'queued', 'cooking', 'partner', 'delivered', 'refunded', 'cancelled'],
  'pick':     ['received', 'cooking', 'partner', 'delivered', 'refunded', 'cancelled'],
};

// Keyed by Payment Link id. `ref` is the client_reference_id prefix the page sends, used when a
// session did not come through a known link (a Checkout Session made some other way).
export const OFFERS = [
  {
    id: 'stagecraft/text-path',
    title: 'Text animation',
    kind: 'one-shot',
    paymentLink: 'plink_1Uj1hOEiWGAFPovXO6UFB5r9',
    ref: 'text-path__',
  },
  // {
  //   id: 'wisps/four-up', title: 'Four drafts from a wisp', kind: 'n-shot', shots: 4,
  //   paymentLink: 'plink_…', ref: 'wisp__',
  //   pick: { paymentLink: 'plink_…', url: 'https://buy.stripe.com/…' },  // price per finished pick
  // },
  {
    // N shots of one Story Maps config (trade/storymap.mjs reads the sm1 reference). Not open:
    // no Payment Link until PRICES in storymap.mjs are set. Bulk orders (SHOTS.bulkFrom and up)
    // go to `queued` before `cooking`.
    id: 'storymaps/shots',
    title: 'Story map shots',
    kind: 'shots',
    paymentLink: null,
    ref: 'sm1__',
  },
];

const PICK = /^pick__(cs_(?:live|test)_[A-Za-z0-9]+)__([A-Za-z0-9-]+)$/;

export function offerFor(session, offers = OFFERS) {
  const ref = session.client_reference_id || '';
  const pick = ref.match(PICK);
  if (pick) return { offer: { id: 'pick', title: 'Finished picks', kind: 'pick' }, parent: pick[1], picks: pick[2].split('-') };
  const offer = offers.find(o => o.paymentLink && o.paymentLink === session.payment_link)
    || offers.find(o => o.ref && ref.startsWith(o.ref))
    || { id: 'unknown', title: 'Order', kind: 'one-shot' };
  return { offer };
}
