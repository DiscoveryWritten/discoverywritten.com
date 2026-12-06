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
| fighter | the offline editor as a download | needs a build someone else can open; draft page `fighter.html` (no stage, no offer), its background a live minimap of its own source (`js/minimap.js`) |
| artist-lockers | the bot, installed on one server | a monthly price, not a one-off |
| reservations | one hosted booking page | stage could be a live demo calendar |
| zero-fall-challenge, bedshock | the Bedrock pack as a download | pay what you want |
| Story Maps | first public step: a config planner, no shots. Search maps by archetype, cast the roles, pin or leave the twists, save configs on the device under a You passkey (`docs/js/storymap-saves.mjs`, `storymap-config/1`) | the shots offer and `sm1` reference stay in `trade/` for later; `/api/signal` off until SIGNALS is bound |
| Stagecraft, again | more components, each its own tile on one page | the library she asked for: one `.stagecraft` folder per item |

## Orders, payment, video, the tab

See [`payments.md`](payments.md): where a payment takes place, the working list, the video
tier that spends a partner's credits, and the tab model.
