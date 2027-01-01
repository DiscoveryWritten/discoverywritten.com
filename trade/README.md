# trade

The order lifecycle behind every paid offer. It follows `notes/discoverywritten.com/study/payments.md`: Stripe hosts the
checkout, the station polls Stripe and keeps the working list, and R2 is the mailbox between the
station and the buyer's browser. Nothing in the cloud holds a Stripe key.

    buyer ─▶ Payment Link ─▶ /order?s=<session> ─ polls ─▶ /api/order/<session> ─ reads ─▶ R2 status/<session>.json
                                                                                           R2 out/<session>/<file>
    station ─ every minute ─▶ Stripe: paid sessions in the last 25 h ─▶ queue/<session> ─ publishes ─▶ R2

This folder does not depend on `docs/`. The only site-specific pieces are `functions/api/order/`
(a three-line Pages binding) and `docs/order.html` + `docs/js/order.js`, so it moves as a unit
when the site is restarted.

| File | What it is |
| --- | --- |
| `offers.mjs` | The catalog: which Payment Link is which offer, and each kind's states |
| `order.mjs` | An order as a fold over its log, and the public view of it |
| `station/station.mjs` | The CLI that runs on the station |
| `station/stripe.mjs`, `station/r2.mjs`, `station/queue.mjs` | Stripe read, R2 write (SigV4, no SDK), the flat-file queue |
| `web/order-api.mjs` | The read-only `/api/order/*` handler |
| `storymap.mjs` | Story Maps: the `sm1` order reference (one config, N shots), shot tiers and prices. `docs/js/storymap-ref.mjs` is a copy the test keeps equal |
| `web/batch-api.mjs` | `/api/batch`: a buyer's device sends a Story Maps batch, sealed to the station, with a passkey proof over the exact bytes; buyers check status and fetch results sealed to their passkey. Off until the `BATCHES` binding is set |
| `station/storymaps.mjs` | The Story Maps job queue on the station: `pull`, `list`, `show`, `mark`, `answer` |
| `vendor/you/` | Pinned age and passkey-proof code from the You control point (`docs/js/vendor/you/` is the browser's copy) |
| `web/signal-api.mjs` | `POST /api/signal`: anonymous demand signals (search misses, "more like this") to R2 `signals/`, off until the `SIGNALS` binding is set |
| `test/` | `node --test trade/test/*.test.mjs`: a fake Stripe and a fake R2, end to end |

## Kinds of order

- **one-shot**: received → cooking → (partner) → delivered. The $5 Stagecraft text animation.
- **n-shot**: received → cooking → proofs → picked. The buyer pays a nominal price for several
  drafts. When the station marks it `proofs`, `/order` shows the drafts with checkboxes, and
  "Finish these" opens the offer's pick Payment Link with `client_reference_id =
  pick__<parent session>__1-3`.
- **shots**: received → (queued) → cooking → delivered. N shots of one Story Maps config, all
  delivered; bulk orders wait in `queued`.
- **pick**: each paid pick is its own order with `parent` and `picks`. The station adds it to the
  parent's `children` and moves the parent to `picked`. Finals are delivered on the pick order.

To add an offer, create its Payment Link (redirect to
`https://discoverywritten.com/order?s={CHECKOUT_SESSION_ID}`) and add a row to `OFFERS`. For an
n-shot offer, also create the pick link with an adjustable quantity and put it under `pick`.

## Running the station

    export STRIPE_KEY=rk_live_…        # restricted: Checkout Sessions → Read, nothing else
    export R2_ACCOUNT=…  R2_KEY_ID=…  R2_SECRET=…   # R2 token: Object Read & Write on dw-trade only
    node trade/station/station.mjs watch            # or `tick` from cron every minute

Then, as you work an order:

    node trade/station/station.mjs list
    node trade/station/station.mjs mark <id> cooking
    node trade/station/station.mjs attach <id> ./antibody.mp4          # final (default) or: proof
    node trade/station/station.mjs mark <id> delivered "emailed"

`<id>` can be any unique part of the start or end of the session id. The queue lives in
`~/.trade/queue` (override with `TRADE_QUEUE`). It holds buyers' emails: keep it off git and R2.

## One-time setup

1. **Stripe restricted key**: Dashboard → Developers → API keys → Create restricted key,
   Checkout Sessions: Read. Lives on the station only.
2. **R2**: the `dw-trade` bucket exists. Create an R2 API token with Object Read & Write scoped to
   it, and add a lifecycle rule that deletes prefix `out/` after 30 days.
3. **Pages binding**: Pages project → Settings → Bindings → R2 bucket, variable `TRADE`, bucket
   `dw-trade`. Until it is set, `/api/order` answers 503 and `/order` shows the plain paid message.

## Story Maps jobs

A buyer queues configs in the page's outbox (offline is fine) and sends them in one passkey gesture.
The page seals the batch to the station's age recipient (`docs/storymaps/station.json`) and posts
it with a proof from `you.discoverywritten.com` over the batch id and the exact sealed bytes, so R2
holds ciphertext only:

    R2 inbox/<batch>.age              the sealed batch (configs, shots, optional email, reply key)
    R2 inbox/<batch>.json             when, which passkey account, size
    R2 batches/<batch>/status.json    what the buyer's page reads
    R2 batches/<batch>/out/<file>.age a result, sealed to the buyer's passkey

On the station, with `STATION_AGE_IDENTITY` set to the identity whose recipient is in
`station.json`:

    node trade/station/storymaps.mjs pull                  # open new batches into ~/.trade/storymaps
    node trade/station/storymaps.mjs list
    node trade/station/storymaps.mjs show <batch>          # every config; the email, if one was left
    node trade/station/storymaps.mjs mark <batch> working
    node trade/station/storymaps.mjs answer <batch> ./outline-1.md
    node trade/station/storymaps.mjs mark <batch> delivered "emailed"

Notifying is by hand, by email, for now. The buyer opens results with the passkey they sent with.
To open sending: put the station's recipient in `station.json` and bind `BATCHES` (R2, `dw-trade`)
on the Pages project. No price is taken; Stripe is a later leg.
