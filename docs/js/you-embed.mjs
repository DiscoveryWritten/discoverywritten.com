// Copied from https://you.discoverywritten.com/frame/embed.mjs on 2026-12-06, as that file asks: a page
// pins what it runs. Refresh by copying it again; do not edit here.
// frame/embed.mjs — THE PAGE'S HALF. Copy this file into a page on your domain that wants the passkey;
// it is not imported cross-origin (the node sends no CORS headers), and a page should pin what it runs.
//
//   import { embedYou } from "./embed.mjs";
//   import { workChallenge, verifyProof } from "./verify.mjs";
//   const you = await embedYou(document.querySelector("#passkey"), "https://you.discoverywritten.com");
//   const { challenge, nonce } = await workChallenge(orderId);        // keep the nonce with the job
//   const { account, recipient, proof } = await you.prove({ challenge, reason: "start this order" });
//   // send { orderId, nonce, account, proof } to whoever dispatches the work; it runs verifyProof.
//   // seal deliveries for this account to `recipient`; later: const { plaintext } = await you.open(sealed)
//   // the person's own tools: const { values } = await you.release(["CLOUDFLARE_PAGES_TOKEN"], { reason: "deploy you" })
//
// The frame shows its own buttons; the person taps there. Calls resolve with the frame's answer or reject
// with its error ("cancelled", "superseded…"). Only pages on the control point's own domain are answered.
const PROTOCOL = "you.frame/v2";

export function embedYou(slot, youOrigin, { height = 140 } = {}) {
  const origin = new URL(youOrigin).origin;
  const iframe = document.createElement("iframe");
  iframe.src = origin + "/frame/";
  iframe.allow = `publickey-credentials-get ${origin}; publickey-credentials-create ${origin}`;
  iframe.title = "passkey";
  iframe.style.cssText = `border:0;width:100%;height:${height}px;color-scheme:normal`;
  const waiting = new Map(); let n = 0, ready;
  const isReady = new Promise((r) => (ready = r));
  window.addEventListener("message", (ev) => {
    if (ev.origin !== origin || ev.source !== iframe.contentWindow || !ev.data || ev.data.protocol !== PROTOCOL) return;
    const m = ev.data;
    if (m.op === "ready") return ready();
    if (m.op === "size") { iframe.style.height = Math.max(40, Math.min(420, m.height | 0)) + "px"; return; }
    const w = waiting.get(m.id); if (!w) return; waiting.delete(m.id);
    m.ok ? w.resolve(m) : w.reject(new Error(m.error || "refused"));
  });
  const ask = (op, args = {}) => new Promise((resolve, reject) => {
    const id = "r" + ++n + "-" + Date.now().toString(36);
    waiting.set(id, { resolve, reject });
    iframe.contentWindow.postMessage({ protocol: PROTOCOL, id, op, ...args }, origin);
  });
  slot.appendChild(iframe);
  return isReady.then(() => ({
    iframe,
    hello: () => ask("hello"),
    prove: ({ challenge, reason } = {}) => ask("prove", { challenge, reason }),
    open: (sealed, { reason } = {}) => ask("open", { sealed, reason }),
    release: (want, { reason } = {}) => ask("release", { want, reason }),
  }));
}
