# The shelf

The row on the home page for things that can be bought, or will be.

**The rule for a tile:** one working piece is live, and its page has a button. Nobody
has to have pressed it. The piece is an MVP in the narrow sense: not the vision,
one component that does one specific thing, that can be shown running.

**The shape of a shelf page:** the project-page layout, plus a **stage** (the real
product, framed from its own subdomain and driven over `postMessage`, never a picture of
it) and an **offer** (one thing, one price, its stipulations, one button). The offer's
button reads its checkout link from `data-pay`; empty means it shows but is not open.

## On it

| project | the piece | price | stage |
|---|---|---|---|
| Stagecraft | text animation: lettering with a path run through it (`components/text-path`) | $5 | `stagecraft.discoverywritten.com/play/text/` |

## Nominated, not on it yet

Suggestions from the repository list. Strike freely. Each line names the smallest
piece that could earn a tile.

| project | smallest sellable piece | notes |
|---|---|---|
| fighter | the offline editor as a download | needs a build someone else can open |
| artist-lockers | the bot, installed on one server | a monthly price, not a one-off |
| reservations | one hosted booking page | stage could be a live demo calendar |
| zero-fall-challenge, bedshock | the Bedrock pack as a download | pay what you want |
| Stagecraft, again | more components, each its own tile on one page | the library she asked for: one `.stagecraft` folder per item |

## Intake, when an order needs more than a word

The pattern already settled on: a Cloudflare Worker whose only job is to write to an R2
bucket, and the station is the only other thing allowed to talk to it. The station drains
R2. Nothing is submitted anywhere except where it had to be held first. Not built. The
text animation does not need it yet, because the word travels with the payment as
`client_reference_id`.
