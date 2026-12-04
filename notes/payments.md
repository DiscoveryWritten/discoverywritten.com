# Payments

Where money changes hands across Discovery Written properties, and the shapes we are
willing to use. A working document: append, strike, argue in place.

*Started 2026-11-30.*

## The rule underneath everything

**Free is what costs nobody anything. Paid is what spends someone's money, and it is paid
for before it is spent.** A static render costs the station a few seconds; give it away. A
video generation spends a partner's credits; take the money first.

## Where a payment takes place

The checkout is Stripe's page, not ours. Nothing on our side handles a card.

    buyer ─▶ Stripe Payment Link ─▶ redirect: discoverywritten.com/order?s={CHECKOUT_SESSION_ID}
                                                      │  polls
                                                      ▼
                                   Worker ─ reads ─▶ R2  status/<session>   out/<session>/…
                                                      ▲
                                   station ─ writes ──┘   (every minute or so)
                                      │
                                      └─ asks Stripe: sessions completed since my cursor?
                                         (restricted key, read-only, lives on the station only)

- **No payment webhook.** The station polls Stripe on a timer. Periodic execution over
  realtime pipes: nothing has to be listening when a payment lands, and a missed minute is
  caught up on the next one.
- **Stripe secrets never touch the cloud.** The Worker holds no Stripe key and cannot write
  anything a member of the public sends it, until an offer needs uploads.
- **The session id is the order id and the delivery key.** It is unguessable, it is in the
  redirect, and the buyer already has it.
- **What was ordered** travels with the payment: `client_reference_id` for a word (letters,
  digits, `-`, `_`, up to 200 characters), Payment Link custom fields for a little more,
  R2 uploads through the Worker only when an order needs a file.

## The working list

**On the station, not in R2 and not in git.** One flat file per order, named by session id,
state appended as lines. `ls queue/` is the queue.

    queue/cs_a1b2…    received · cooking · sent-to-partner · delivered

Not in git because an order carries a buyer's email. R2 is the mailbox: the station writes
status and deliveries into it, and drains uploads out of it.

R2, last checked: free tier around 10 GB storage, 1M writes/lists and 10M reads a month,
no egress fees. Recheck before relying on it. A one-a-minute station poll is ~43k lists a
month. **Video storage is the quota risk**, so deliveries get a lifecycle rule that
deletes them after ~30 days.

## Tiers that spend a partner's credits

Video through a partner's model (an AI video service a friend is starting, with his own
credit system) is more states on the same order: cook the base → submit → poll his job →
deliver. Slow is fine because the order page shows where it is.

- The static artifact is free. Video is paid at checkout, before submission.
- The price covers his credit cost plus ours. When his prices move, ours move.
- He wants usage; we want a reason to pay. Same transaction.

## The tab

For a game first, and anything with zero marginal cost.

**Every item has a price, say 10¢. Nobody is charged until what they owe reaches the
threshold, say $1. The item that crosses it is the one you pay for, and you pay the whole
tab.** The first nine felt like getting away with something; the tenth is catching up, not
being charged. Precedent: Laterpay, now Supertab, put small charges on a tab settled at a
threshold.

What makes it hold:

1. **The items live on the tab.** With no accounts a tab is per device, and a device can be
   wiped. So unpaid items are stored with the tab, and wiping one wipes the other. The tab
   is the inventory; it enforces itself. Settling moves items to *owned*.
2. **Exposure is capped by the threshold.** The most anyone can walk away with is one
   step short of it. That is a marketing cost, not a leak.
3. **The meter shows from the first item.** `40¢ on your tab · the 10th settles it`. The
   good feeling only survives if the bill was never hidden; otherwise the tenth item is
   an ambush.
4. **The threshold depends on the payment rail.** Stripe card pricing (US standard
   2.9% + 30¢) takes about a third of $1 and about 9% of $5, so on the web the
   threshold wants to be nearer $5. Store fees are a percentage, so $1 works inside an
   app store. Check whether Apple and Google accept "settle your tab" as an in-app
   purchase before a game depends on it.

**Not for anything that spends partner credits.** Those are pay-first, always.

## Built

The lifecycle above is `trade/` (see its README): the station CLI, the `/api/order` reader,
and one-shot, n-shot and pick orders.

## To be written

- *(more payment notes coming)*
