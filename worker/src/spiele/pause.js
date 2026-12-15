// Pausierte Spiele (bisher nur Kniffel): Der Spielstand liegt in D1 unter einem
// sechsstelligen Code (z. B. "K7F2QX") und hält 30 Tage. Fortsetzen erzeugt einen
// neuen Raum mit allen Punktezetteln; die Spielenden nehmen ihren Platz wieder ein.
// Solange der fortgesetzte Raum lebt, führt derselbe Code in diesen Raum.

export const PAUSE_DAYS = 30;
const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const DAY = 86_400_000;

let ready = false;
export async function ensurePaused(env) {
  if (ready) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS paused_games (
      code       TEXT PRIMARY KEY,
      game       TEXT NOT NULL,
      title      TEXT NOT NULL,
      names      TEXT NOT NULL,
      state      TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      room       TEXT,
      room_until INTEGER
    )`
  ).run();
  ready = true;
}

export const normPauseCode = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
export const isPauseCode = (c) => /^K[A-Z0-9]{5}$/.test(c);

function newCode() {
  const b = new Uint8Array(5);
  crypto.getRandomValues(b);
  return "K" + [...b].map((x) => CHARS[x % CHARS.length]).join("");
}

/**
 * Spielstand speichern. Mit code: denselben Eintrag aktualisieren (Laufzeit
 * beginnt neu), sonst einen neuen Code vergeben. Gibt den Code zurück.
 */
export async function savePaused(env, { code, game, title, names, state }) {
  await ensurePaused(env);
  const now = Date.now();
  await env.DB.prepare("DELETE FROM paused_games WHERE expires_at < ?").bind(now).run();
  const vals = [game, title.slice(0, 120), JSON.stringify(names), JSON.stringify(state), now, now + PAUSE_DAYS * DAY];
  if (code) {
    const r = await env.DB.prepare("UPDATE paused_games SET game = ?, title = ?, names = ?, state = ?, updated_at = ?, expires_at = ? WHERE code = ?")
      .bind(...vals, code)
      .run();
    if (r.meta.changes) return code;
  }
  for (let i = 0; i < 20; i++) {
    const c = code && i === 0 ? code : newCode();
    const r = await env.DB.prepare(
      "INSERT OR IGNORE INTO paused_games (game, title, names, state, updated_at, expires_at, code, created_at) VALUES (?,?,?,?,?,?,?,?)"
    )
      .bind(...vals, c, now)
      .run();
    if (r.meta.changes) return c;
  }
  throw new Error("Konnte keinen freien Code finden.");
}

export async function loadPaused(env, code) {
  await ensurePaused(env);
  const row = await env.DB.prepare("SELECT * FROM paused_games WHERE code = ? AND expires_at > ?").bind(code, Date.now()).first();
  if (!row) return null;
  return { ...row, names: JSON.parse(row.names), state: JSON.parse(row.state) };
}

/** Merken, in welchem Raum das Spiel gerade weiterläuft (Raum lebt höchstens 24 h). */
export async function markResumed(env, code, room) {
  await ensurePaused(env);
  await env.DB.prepare("UPDATE paused_games SET room = ?, room_until = ? WHERE code = ?").bind(room, Date.now() + DAY, code).run();
}

/** Spiel zu Ende: der gespeicherte Stand wird nicht mehr gebraucht. */
export async function dropPaused(env, code) {
  await ensurePaused(env);
  await env.DB.prepare("DELETE FROM paused_games WHERE code = ?").bind(code).run();
}
