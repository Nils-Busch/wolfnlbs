// Feedback: Wer im Vereinsheim ist, kann Ideen, Fehler oder Lob schicken.
// Lesen, abhaken und löschen kann nur, wer Konten verwaltet ("users.manage",
// also der Admin). Gespeichert werden Art, Text, Seite, Name und – wenn
// angemeldet – das Konto. Keine IP, kein Browser.
//
// API unter /api/feedback:
//   POST   /              { kind, text, page?, name? }   (alle im Vereinsheim)
//   GET    /                                             (users.manage)
//   PATCH  /:id           { status }                     (users.manage)
//   DELETE /:id                                          (users.manage)

import { getUser, hasPerm } from "./konto/auth.js";
import { pushToTopic } from "./push.js";
import { fail, intId, str, json, securityHeaders, rejectNonJsonWrites, bodyReader, handleErrors } from "./konto/http.js";

export const KINDS = { idee: "Idee", fehler: "Fehler", lob: "Lob", sonstiges: "Sonstiges" };
export const STATUS = ["neu", "gelesen", "erledigt"];
const MAX_OPEN = 500; // mehr ungelesene nimmt der Kasten nicht an
const KEEP_DONE_DAYS = 180; // Erledigtes wird nach einem halben Jahr gelöscht

let ready = false;
export async function ensureFeedback(env) {
  if (ready) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS feedback (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at INTEGER NOT NULL,
      user_id    INTEGER,
      name       TEXT NOT NULL DEFAULT '',
      kind       TEXT NOT NULL,
      text       TEXT NOT NULL,
      page       TEXT NOT NULL DEFAULT '',
      status     TEXT NOT NULL DEFAULT 'neu',
      done_at    INTEGER
    )`
  ).run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_feedback_status ON feedback(status)").run();
  ready = true;
}

/** Anzahl neuer Rückmeldungen (für das Zähler-Abzeichen beim Admin). */
export async function newFeedbackCount(env) {
  await ensureFeedback(env);
  return (await env.DB.prepare("SELECT count(*) AS n FROM feedback WHERE status = 'neu'").first()).n;
}

/** Nur eigene Seitenpfade merken, nichts von außerhalb. */
function cleanPage(p) {
  const s = str(p, 200);
  return /^\/[\w\-./%äöüÄÖÜß]*$/.test(s) ? s : "";
}

export async function handleFeedbackApi(request, env, path) {
  const rejected = rejectNonJsonWrites(request);
  if (rejected) return rejected;
  return handleErrors(async () => {
    await ensureFeedback(env);
    const method = request.method;
    const user = await getUser(request, env);

    if (path === "/" && method === "POST") {
      const b = await bodyReader(request, 10_000)();
      const kind = Object.hasOwn(KINDS, b.kind) ? b.kind : "sonstiges";
      const text = str(b.text, 2000);
      if (text.length < 3) fail(400, "Schreib bitte ein paar Worte dazu.");
      const name = user ? user.display_name : str(b.name, 40);
      const { n } = await env.DB.prepare("SELECT count(*) AS n FROM feedback WHERE status = 'neu'").first();
      if (n >= MAX_OPEN) fail(503, "Der Feedback-Kasten ist gerade voll. Versuch es in ein paar Tagen wieder.");
      await env.DB.prepare("INSERT INTO feedback (created_at, user_id, name, kind, text, page) VALUES (?,?,?,?,?,?)")
        .bind(Date.now(), user ? user.id : null, name, kind, text, cleanPage(b.page))
        .run();
      await pushToTopic(env, "feedback", { title: `Neues Feedback: ${KINDS[kind]}`, body: `${name ? `${name}: ` : ""}${text.slice(0, 140)}`, url: "/konto/#feedback", tag: "feedback" }).catch(() => {});
      return securityHeaders(json({ ok: true }, 201));
    }

    if (!user) fail(401, "Bitte anmelden.");
    if (!hasPerm(user, "users.manage")) fail(403, "Feedback kann nur der Admin lesen.");

    if (path === "/" && method === "GET") {
      await env.DB.prepare("DELETE FROM feedback WHERE status = 'erledigt' AND done_at < ?").bind(Date.now() - KEEP_DONE_DAYS * 86_400_000).run();
      const rows = await env.DB.prepare(
        `SELECT f.id, f.created_at, f.user_id, f.name, f.kind, f.text, f.page, f.status, u.username
         FROM feedback f LEFT JOIN users u ON u.id = f.user_id
         ORDER BY CASE f.status WHEN 'neu' THEN 0 WHEN 'gelesen' THEN 1 ELSE 2 END, f.created_at DESC LIMIT 300`
      ).all();
      return securityHeaders(json({ kinds: KINDS, items: rows.results }));
    }

    const m = path.match(/^\/(\d+)$/);
    if (m && method === "PATCH") {
      const b = await bodyReader(request, 1_000)();
      if (!STATUS.includes(b.status)) fail(400, "Unbekannter Status.");
      const r = await env.DB.prepare("UPDATE feedback SET status = ?, done_at = ? WHERE id = ?")
        .bind(b.status, b.status === "erledigt" ? Date.now() : null, intId(m[1]))
        .run();
      if (!r.meta.changes) fail(404, "Diese Rückmeldung gibt es nicht (mehr).");
      return securityHeaders(json({ ok: true }));
    }
    if (m && method === "DELETE") {
      const r = await env.DB.prepare("DELETE FROM feedback WHERE id = ?").bind(intId(m[1])).run();
      if (!r.meta.changes) fail(404, "Diese Rückmeldung gibt es nicht (mehr).");
      return securityHeaders(json({ ok: true }));
    }
    fail(404, "Nicht gefunden.");
  });
}
