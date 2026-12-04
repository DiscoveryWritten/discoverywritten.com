// An order is a fold over its log. The log is the station's flat file: one line per event,
// `<iso time>\t<event>\t<json>`. The first event is `paid` and carries the private record
// (the buyer's email lives only here, never in R2 or git).
//
// publicView() is everything a buyer's browser may see. It is what the station writes to R2 as
// status/<session>.json and what /order renders.

import { STATES, KINDS, offerFor } from './offers.mjs';

export function line(event, data = {}, at = new Date()) {
  return `${at.toISOString()}\t${event}\t${JSON.stringify(data)}\n`;
}

export function parse(text) {
  return text.split('\n').filter(Boolean).map(l => {
    const [at, event, json] = l.split('\t');
    return { at, event, data: json ? JSON.parse(json) : {} };
  });
}

// What the station records when it first sees a completed checkout session.
export function paidFromSession(session, offers) {
  const { offer, parent, picks } = offerFor(session, offers);
  return {
    id: session.id,
    offer: offer.id,
    title: offer.title,
    kind: offer.kind,
    ref: session.client_reference_id || null,
    amount: session.amount_total,
    currency: session.currency,
    email: session.customer_details?.email || null,
    placed: new Date(session.created * 1000).toISOString(),
    ...(parent ? { parent, picks } : {}),
  };
}

export function fold(events) {
  const paid = events.find(e => e.event === 'paid');
  if (!paid) throw new Error('order log has no paid line');
  const o = { ...paid.data, state: 'received', timeline: [], items: [], children: [] };
  for (const e of events) {
    if (e.event === 'paid') o.timeline.push({ state: 'received', at: e.at });
    else if (e.event === 'state') { o.state = e.data.state; o.timeline.push({ state: e.data.state, at: e.at, note: e.data.note || undefined }); }
    else if (e.event === 'item') o.items = o.items.filter(i => i.name !== e.data.name).concat(e.data);
    else if (e.event === 'child') o.children.push(e.data.id);
    else if (e.event === 'published') o.published = e.at;
  }
  return o;
}

export function checkState(order, state) {
  const allowed = KINDS[order.kind] || [];
  if (!allowed.includes(state)) throw new Error(`"${state}" is not a state of a ${order.kind} order (${allowed.join(', ')})`);
}

export function publicView(o, offers) {
  const offer = offers?.find(x => x.id === o.offer);
  return {
    v: 1,
    id: o.id,
    offer: o.offer,
    title: o.title,
    kind: o.kind,
    ref: o.ref,
    placed: o.placed,
    state: o.state,
    says: STATES[o.state] || o.state,
    timeline: o.timeline,
    items: o.items.map(({ name, role, type, size }) => ({ name, role, type, size })),
    ...(o.parent ? { parent: o.parent, picks: o.picks } : {}),
    ...(o.children.length ? { children: o.children } : {}),
    ...(o.state === 'proofs' && offer?.pick?.url ? { pick: { url: offer.pick.url, ref: `pick__${o.id}__` } } : {}),
  };
}
