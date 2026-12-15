// Web-Push ohne fremden Dienst: Der Worker verschlüsselt die Nachricht selbst
// (RFC 8291, aes128gcm) und meldet sich beim Push-Dienst des Browsers mit einem
// VAPID-Schlüssel an (RFC 8292). Der Schlüssel entsteht beim ersten Gebrauch und
// liegt in D1 – wie das Geheimnis des Zugangs-Cookies, nichts im Repo.
//
// Abos (push_subs): eins pro Gerät/Browser. Spiele merken sich nur die Abo-ID
// (pushId); Admins können Themen wählen ("konto" = neue Konto-Anfragen,
// "feedback" = neues Feedback).
//
// API unter /api/push:
//   GET  /key                          öffentlicher VAPID-Schlüssel
//   POST /subscribe   { subscription, topics?, id? } -> { id, topics }
//   POST /unsubscribe { id }
//   GET  /status?id=                   -> { exists, topics }
//   POST /test        { id }           Probe-Nachricht an dieses Gerät

import { getUser, hasPerm } from "./konto/auth.js";
import { json, securityHeaders, fail, str, rejectNonJsonWrites, bodyReader, handleErrors } from "./konto/http.js";

export const TOPICS = { konto: "Neue Konto-Anfragen", feedback: "Neues Feedback" };
const ADMIN_TOPICS = new Set(Object.keys(TOPICS));
const CONTACT = "mailto:goldi261104@gmail.com";
// Nur an echte Push-Dienste der Browser senden, nie an beliebige Adressen
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/, /^android\.googleapis\.com$/];
export const isPushId = (id) => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);

/* ---------- kleine Helfer ---------- */
const enc = new TextEncoder();
export function b64u(bytes) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function unb64u(str) {
  const s = String(str).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

/**
 * Nachricht für ein Abo verschlüsseln (RFC 8291). `fixed` nur für Tests:
 * { asPrivateJwk, salt } statt Zufall.
 */
export async function encryptPayload(payload, p256dh, auth, fixed = null) {
  const uaPublic = unb64u(p256dh);
  const authSecret = unb64u(auth);
  let asPrivate, asPublic;
  if (fixed) {
    asPrivate = await crypto.subtle.importKey("jwk", fixed.asPrivateJwk, { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    asPublic = concat(new Uint8Array([4]), unb64u(fixed.asPrivateJwk.x), unb64u(fixed.asPrivateJwk.y));
  } else {
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    asPrivate = pair.privateKey;
    asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  }
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, asPrivate, 256));
  const ikm = await hkdf(authSecret, shared, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = fixed ? unb64u(fixed.salt) : crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = typeof payload === "string" ? enc.encode(payload) : payload;
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, key, concat(body, new Uint8Array([2]))));
  const header = new Uint8Array(21 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, ct);
}

/* ---------- Tabellen und VAPID-Schlüssel ---------- */
let ready = false;
let vapidCache = null;
export async function ensurePush(env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS push_settings (id INTEGER PRIMARY KEY CHECK (id = 1), private_jwk TEXT NOT NULL, public_key TEXT NOT NULL)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS push_subs (
      id         TEXT PRIMARY KEY,
      endpoint   TEXT NOT NULL UNIQUE,
      p256dh     TEXT NOT NULL,
      auth       TEXT NOT NULL,
      user_id    INTEGER,
      topics     TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      last_used  INTEGER
    )`),
  ]);
  ready = true;
}

async function vapid(env) {
  if (vapidCache) return vapidCache;
  await ensurePush(env);
  let row = await env.DB.prepare("SELECT private_jwk, public_key FROM push_settings WHERE id = 1").first();
  if (!row) {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const pub = b64u(await crypto.subtle.exportKey("raw", pair.publicKey));
    await env.DB.prepare("INSERT OR IGNORE INTO push_settings (id, private_jwk, public_key) VALUES (1, ?, ?)").bind(JSON.stringify(jwk), pub).run();
    row = await env.DB.prepare("SELECT private_jwk, public_key FROM push_settings WHERE id = 1").first();
  }
  const key = await crypto.subtle.importKey("jwk", JSON.parse(row.private_jwk), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  vapidCache = { key, publicKey: row.public_key };
  return vapidCache;
}

/** VAPID-Anmeldung (JWT, ES256) für den Push-Dienst eines Endpunkts. */
export async function vapidHeader(signKey, publicKey, endpoint, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: CONTACT })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signKey, enc.encode(`${head}.${claims}`));
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${publicKey}`;
}

/* ---------- Senden ---------- */
/**
 * msg: { title, body, url, tag? }. Gibt true zurück, wenn der Dienst sie
 * angenommen hat. Abgelaufene Abos (404/410) werden gelöscht.
 */
async function sendOne(env, sub, msg, urgency = "normal") {
  try {
    const v = await vapid(env);
    const body = await encryptPayload(JSON.stringify(msg), sub.p256dh, sub.auth);
    const res = await fetch(sub.endpoint, {
      method: "POST",
      headers: {
        Authorization: await vapidHeader(v.key, v.publicKey, sub.endpoint),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: "86400",
        Urgency: urgency,
      },
      body,
    });
    if (res.status === 404 || res.status === 410) {
      await env.DB.prepare("DELETE FROM push_subs WHERE id = ?").bind(sub.id).run();
      return false;
    }
    if (res.ok) await env.DB.prepare("UPDATE push_subs SET last_used = ? WHERE id = ?").bind(Date.now(), sub.id).run();
    return res.ok;
  } catch {
    return false;
  }
}
// Senden darf nie länger als ein paar Sekunden aufhalten
const withTimeout = (p, ms = 4000) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);

/** An einzelne Geräte (Abo-IDs aus Spielen). */
export async function pushToIds(env, ids, msg, urgency = "high") {
  const list = [...new Set((ids || []).filter(isPushId))].slice(0, 30);
  if (!list.length || !env?.DB) return 0;
  await ensurePush(env);
  const rows = (await env.DB.prepare(`SELECT * FROM push_subs WHERE id IN (${list.map(() => "?").join(",")})`).bind(...list).all()).results;
  const r = await withTimeout(Promise.all(rows.map((s) => sendOne(env, s, msg, urgency))));
  return r ? r.filter(Boolean).length : 0;
}

/** An alle Admin-Geräte, die ein Thema abonniert haben (nur mit users.manage). */
export async function pushToTopic(env, topic, msg) {
  if (!ADMIN_TOPICS.has(topic) || !env?.DB) return 0;
  await ensurePush(env);
  const rows = (
    await env.DB.prepare(
      `SELECT s.* FROM push_subs s JOIN user_permissions p ON p.user_id = s.user_id AND p.permission = 'users.manage'
       WHERE s.topics LIKE ? LIMIT 20`
    ).bind(`%"${topic}"%`).all()
  ).results;
  const r = await withTimeout(Promise.all(rows.map((s) => sendOne(env, s, msg))));
  return r ? r.filter(Boolean).length : 0;
}

/* ---------- API ---------- */
function checkSubscription(sub) {
  const endpoint = str(sub?.endpoint, 1000);
  let host = "";
  try {
    const u = new URL(endpoint);
    if (u.protocol !== "https:") throw 0;
    host = u.hostname;
  } catch {
    fail(400, "Ungültiges Abo.");
  }
  if (!PUSH_HOSTS.some((re) => re.test(host))) fail(400, "Dieser Push-Dienst wird nicht unterstützt.");
  const p256dh = str(sub?.keys?.p256dh, 200), auth = str(sub?.keys?.auth, 100);
  if (unb64u(p256dh).length !== 65 || unb64u(auth).length !== 16) fail(400, "Ungültiges Abo.");
  return { endpoint, p256dh, auth };
}

export async function handlePushApi(request, env, path) {
  const rejected = rejectNonJsonWrites(request);
  if (rejected) return rejected;
  return handleErrors(async () => {
    await ensurePush(env);
    const method = request.method;
    if (path === "/key" && method === "GET") return securityHeaders(json({ publicKey: (await vapid(env)).publicKey }));

    if (path === "/status" && method === "GET") {
      const id = new URL(request.url).searchParams.get("id");
      if (!isPushId(id)) return securityHeaders(json({ exists: false }));
      const row = await env.DB.prepare("SELECT topics FROM push_subs WHERE id = ?").bind(id).first();
      return securityHeaders(json(row ? { exists: true, topics: JSON.parse(row.topics) } : { exists: false }));
    }

    const b = await bodyReader(request, 4_000)();
    if (path === "/subscribe" && method === "POST") {
      const { endpoint, p256dh, auth } = checkSubscription(b.subscription);
      const user = await getUser(request, env);
      const want = Array.isArray(b.topics) ? b.topics.filter((t) => ADMIN_TOPICS.has(t)) : [];
      const topics = user && hasPerm(user, "users.manage") ? [...new Set(want)] : [];
      const old = await env.DB.prepare("SELECT id FROM push_subs WHERE endpoint = ?").bind(endpoint).first();
      const id = old ? old.id : hex(16);
      await env.DB.prepare(
        `INSERT INTO push_subs (id, endpoint, p256dh, auth, user_id, topics, created_at) VALUES (?,?,?,?,?,?,?)
         ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id, topics = excluded.topics`
      ).bind(id, endpoint, p256dh, auth, user ? user.id : null, JSON.stringify(topics), Date.now()).run();
      return securityHeaders(json({ ok: true, id, topics }));
    }
    if (path === "/unsubscribe" && method === "POST") {
      if (isPushId(b.id)) await env.DB.prepare("DELETE FROM push_subs WHERE id = ?").bind(b.id).run();
      return securityHeaders(json({ ok: true }));
    }
    if (path === "/test" && method === "POST") {
      if (!isPushId(b.id)) fail(400, "Unbekanntes Gerät.");
      const n = await pushToIds(env, [b.id], { title: "Vereinsheim", body: "Benachrichtigungen sind an. So sieht eine Nachricht aus.", url: "/konto/", tag: "test" });
      if (!n) fail(502, "Der Push-Dienst hat die Nachricht nicht angenommen.");
      return securityHeaders(json({ ok: true }));
    }
    fail(404, "Nicht gefunden.");
  });
}
