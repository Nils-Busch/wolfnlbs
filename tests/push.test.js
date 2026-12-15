// Web-Push: Verschlüsselung nach RFC 8291 (Testvektor aus Anhang A) und VAPID-Signatur.
import test from "node:test";
import assert from "node:assert/strict";
import { encryptPayload, vapidHeader, b64u, unb64u, isPushId } from "../worker/src/push.js";

const AS_PUBLIC = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
const pub = unb64u(AS_PUBLIC);
const AS_JWK = { kty: "EC", crv: "P-256", d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33)), ext: true };
const UA_PUBLIC = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
const AUTH = "BTBZMqHH6r4Tts7J_aSIgg";
const SALT = "DGv6ra1nlYgDCS1FRnbzlw";
const EXPECTED =
  "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN";

test("Push: Verschlüsselung entspricht dem Testvektor aus RFC 8291", async () => {
  const out = await encryptPayload("When I grow up, I want to be a watermelon", UA_PUBLIC, AUTH, { asPrivateJwk: AS_JWK, salt: SALT });
  assert.equal(b64u(out), EXPECTED);
});

test("Push: Empfänger kann eine zufällig verschlüsselte Nachricht entschlüsseln", async () => {
  const subtle = crypto.subtle;
  const ua = await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const uaPub = new Uint8Array(await subtle.exportKey("raw", ua.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const msg = JSON.stringify({ title: "Du bist dran!", body: "Kniffel mit Anna und Ben", url: "/spiele/gruppe/?room=ABCD" });
  const data = await encryptPayload(msg, b64u(uaPub), b64u(auth));
  // Empfängerseite nach RFC 8291
  const salt = data.slice(0, 16), idlen = data[20], asPub = data.slice(21, 21 + idlen), ct = data.slice(21 + idlen);
  const asKey = await subtle.importKey("raw", asPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await subtle.deriveBits({ name: "ECDH", public: asKey }, ua.privateKey, 256));
  const h = async (s, ikm, info, n) => new Uint8Array(await subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: s, info: new TextEncoder().encode(info) }, await subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), n * 8));
  const keyInfo = new Uint8Array([...new TextEncoder().encode("WebPush: info\0"), ...uaPub, ...asPub]);
  const ikm = new Uint8Array(await subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: auth, info: keyInfo }, await subtle.importKey("raw", shared, "HKDF", false, ["deriveBits"]), 256));
  const cek = await h(salt, ikm, "Content-Encoding: aes128gcm\0", 16);
  const nonce = await h(salt, ikm, "Content-Encoding: nonce\0", 12);
  const plain = new Uint8Array(await subtle.decrypt({ name: "AES-GCM", iv: nonce }, await subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]), ct));
  assert.equal(plain[plain.length - 1], 2, "Abschluss-Begrenzer");
  assert.equal(new TextDecoder().decode(plain.slice(0, -1)), msg);
});

test("Push: VAPID-Anmeldung ist gültig signiert", async () => {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pubKey = b64u(await crypto.subtle.exportKey("raw", pair.publicKey));
  const h = await vapidHeader(pair.privateKey, pubKey, "https://fcm.googleapis.com/fcm/send/abc", 1_800_000_000_000);
  const [, t, k] = h.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(k, pubKey);
  const [head, claims, sig] = t.split(".");
  const c = JSON.parse(new TextDecoder().decode(unb64u(claims)));
  assert.equal(c.aud, "https://fcm.googleapis.com");
  assert.equal(c.exp, 1_800_000_000 + 12 * 3600);
  assert.match(c.sub, /^mailto:/);
  const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pair.publicKey, unb64u(sig), new TextEncoder().encode(`${head}.${claims}`));
  assert.ok(ok);
  assert.ok(isPushId("0123456789abcdef0123456789abcdef"));
  assert.ok(!isPushId("../etc"));
});
