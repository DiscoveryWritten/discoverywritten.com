# vendor/you

Pinned copies from the You control point, fetched 2026-12-06 from `you.discoverywritten.com`
(`/anecdote.channel/composer/*.mjs` and `/frame/verify.mjs`), which serves
FCCN-ANTIBODY/you.anecdote.channel and its anecdote.channel mount. Do not edit them here; copy them
again. `docs/js/vendor/you/` is the same files for the browser, and `trade/test/storymap.test.mjs`
fails if the two folders differ.

| File | Used for |
| --- | --- |
| `age-seal.mjs` (+ `age-mint.mjs`, `chacha20poly1305.mjs`, `gesture.mjs`, `sign.mjs`, `anecdote.mjs`) | age v1 encrypt and decrypt: the page seals a batch to the station; the station opens it and seals results to the buyer's passkey |
| `verify.mjs` | `workChallenge` (page and server) and `verifyProof` (server): the passkey gesture that sends a batch |
