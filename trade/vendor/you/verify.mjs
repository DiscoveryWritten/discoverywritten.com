// frame/verify.mjs — THE SITE'S HALF OF THE PROOF. Runs anywhere WebCrypto does: a page, a Worker, the
// station under Node. No dependency.
//
// A proof is the passkey's assertion over a challenge the site chose. Checking it says: the person who
// holds account `credId` was present (user verification), at the control point `youOrigin`, answering
// exactly this challenge. Bind the challenge to the work -- e.g. sha256 of the order id plus a nonce --
// and the proof is what dispatches it. Nothing here learns who the person is; an account is a key.
//
//   const r = await verifyProof({ proof, spki, alg, challenge, rpId: "you.discoverywritten.com",
//                                 youOrigin: "https://you.discoverywritten.com", siteOrigin: "https://discoverywritten.com" });
//   // r = { account, signCount, userVerified: true }   -- or it throws, saying what failed
//
// `spki`/`alg` are the account's public key, which the site keeps the first time it sees the account
// (the frame passes them along when this device made the passkey). A site that sees the same credId
// later with a different key refuses it: that is the whole of account continuity.
const subtle = globalThis.crypto.subtle;
const te = new TextEncoder(), td = new TextDecoder();
const unb64u = (s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const b64u = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const sha256 = async (u8) => new Uint8Array(await subtle.digest("SHA-256", u8));
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

// ECDSA signatures from authenticators are DER; WebCrypto wants r||s, 32 bytes each for P-256.
export function derToRaw(der) {
  let i = 0; if (der[i++] !== 0x30) throw new Error("signature: not DER");
  if (der[i] & 0x80) i += (der[i] & 0x7f) + 1; else i++;
  const int = () => { if (der[i++] !== 0x02) throw new Error("signature: bad DER integer"); const n = der[i++]; let v = der.subarray(i, i + n); i += n;
    while (v.length > 32 && v[0] === 0) v = v.subarray(1); if (v.length > 32) throw new Error("signature: integer too long");
    const out = new Uint8Array(32); out.set(v, 32 - v.length); return out; };
  const r = int(), s = int(); const raw = new Uint8Array(64); raw.set(r); raw.set(s, 32); return raw;
}

export async function verifyProof({ proof, spki, alg = -7, challenge, rpId, youOrigin, siteOrigin = null }) {
  if (!proof || !spki || !challenge || !rpId || !youOrigin) throw new Error("verify: proof, spki, challenge, rpId and youOrigin are all required");
  const cdBytes = unb64u(proof.clientDataJSON), cd = JSON.parse(td.decode(cdBytes));
  if (cd.type !== "webauthn.get") throw new Error("verify: not an assertion (" + cd.type + ")");
  if (cd.challenge !== (typeof challenge === "string" ? challenge : b64u(challenge))) throw new Error("verify: the proof answers a different challenge");
  if (cd.origin !== youOrigin) throw new Error("verify: made at " + cd.origin + ", not " + youOrigin);
  if (siteOrigin && cd.topOrigin && cd.topOrigin !== siteOrigin) throw new Error("verify: asked for by " + cd.topOrigin + ", not " + siteOrigin);

  const ad = unb64u(proof.authenticatorData);
  if (ad.length < 37) throw new Error("verify: authenticator data too short");
  if (!eq(ad.subarray(0, 32), await sha256(te.encode(rpId)))) throw new Error("verify: the passkey belongs to a different domain than " + rpId);
  const flags = ad[32];
  if (!(flags & 0x01)) throw new Error("verify: no user presence");
  if (!(flags & 0x04)) throw new Error("verify: no user verification (Face ID, fingerprint or PIN)");
  const signCount = ((ad[33] << 24) | (ad[34] << 16) | (ad[35] << 8) | ad[36]) >>> 0;

  const signed = new Uint8Array(ad.length + 32); signed.set(ad); signed.set(await sha256(cdBytes), ad.length);
  const sig = unb64u(proof.signature), key = unb64u(spki);
  let ok;
  if (alg === -7) {
    const k = await subtle.importKey("spki", key, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    ok = await subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, derToRaw(sig), signed);
  } else if (alg === -257) {
    const k = await subtle.importKey("spki", key, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    ok = await subtle.verify("RSASSA-PKCS1-v1_5", k, sig, signed);
  } else if (alg === -8) {
    const k = await subtle.importKey("spki", key, { name: "Ed25519" }, false, ["verify"]);
    ok = await subtle.verify("Ed25519", k, sig, signed);
  } else throw new Error("verify: unsupported algorithm " + alg);
  if (!ok) throw new Error("verify: the signature does not match this account's key");
  return { account: proof.credId, signCount, userVerified: true };
}

// A challenge bound to a piece of work: sha256("you/work/v1" || work id || nonce), base64url. The site
// keeps the nonce with the job, and recomputes the challenge when the proof comes back.
export async function workChallenge(workId, nonce = b64u(globalThis.crypto.getRandomValues(new Uint8Array(16)))) {
  const h = await sha256(te.encode("you/work/v1\n" + workId + "\n" + nonce));
  return { challenge: b64u(h), nonce };
}
