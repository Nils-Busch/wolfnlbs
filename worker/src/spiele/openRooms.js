/**
 * „Gerade offen“: Liste der Gruppenspiel-Räume, in denen gerade jemand ist.
 *
 * Jeder Raum ist ein eigenes Durable Object und kennt nur sich selbst. Damit
 * die Seiten eine Liste zeigen können, trägt sich ein Raum in die D1-Tabelle
 * `open_rooms` ein, sobald sich etwas Sichtbares ändert (Spiel, Stand, Leute),
 * und trägt sich aus, wenn niemand mehr verbunden ist oder der Raum aufgeräumt
 * wird. Die Tabelle legt sich beim ersten Zugriff selbst an.
 */

export const OPEN_STALE_MS = 3 * 60 * 60 * 1000; // Einträge ohne Lebenszeichen fallen nach 3 h raus
export const OPEN_REFRESH_MS = 15 * 60 * 1000; // Lebenszeichen höchstens alle 15 Minuten

let ready = false;
async function ensure(env) {
  if (ready) return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS open_rooms (
    code       TEXT PRIMARY KEY,
    game       TEXT NOT NULL,
    info       TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`).run();
  ready = true;
}

/**
 * Was die Liste über einen Raum zeigt – oder null, wenn er nicht hinein soll
 * (ausgeblendet, niemand verbunden). Reine Funktion, damit sie testbar ist.
 */
export function openInfo(s, { online, gameName }) {
  if (!s || s.listed === false || !online) return null;
  const humans = Object.values(s.players || {})
    .filter((p) => !p.bot)
    .sort((a, b) => (a.joined || 0) - (b.joined || 0));
  const host = s.hostPlayer && s.players[s.hostPlayer] ? s.players[s.hostPlayer].name : null;
  let label;
  if (s.phase === "LOBBY") label = "Warteraum";
  else if (s.phase === "PAUSED") label = "Pause";
  else if (s.phase === "RESUME") label = "wird fortgesetzt";
  else if (s.phase === "END") label = "Spiel vorbei";
  else if (s.game === "kniffel") label = `Runde ${Math.min(13, Math.max(1, s.round || 1))} von 13`;
  else label = "läuft";
  return {
    game: s.game,
    gameName: gameName || s.game,
    host,
    tv: !s.hostPlayer,
    names: humans.slice(0, 6).map((p) => p.name),
    players: humans.length,
    lobby: s.phase === "LOBBY",
    label,
  };
}

export async function putOpenRoom(env, code, info) {
  await ensure(env);
  await env.DB.prepare(
    "INSERT INTO open_rooms (code, game, info, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(code) DO UPDATE SET game = excluded.game, info = excluded.info, updated_at = excluded.updated_at"
  )
    .bind(code, info.game, JSON.stringify(info), Date.now())
    .run();
}

export async function dropOpenRoom(env, code) {
  await ensure(env);
  await env.DB.prepare("DELETE FROM open_rooms WHERE code = ?").bind(code).run();
}

export async function listOpenRooms(env, now = Date.now()) {
  await ensure(env);
  // Alte Reste (Raum ohne Abmeldung verschwunden) gleich mit aufräumen
  await env.DB.prepare("DELETE FROM open_rooms WHERE updated_at < ?").bind(now - OPEN_STALE_MS).run();
  const rows = await env.DB.prepare("SELECT code, info, updated_at FROM open_rooms ORDER BY updated_at DESC LIMIT 20").all();
  return rows.results
    .map((r) => {
      try {
        return { code: r.code, ...JSON.parse(r.info) };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    // Warteräume zuerst – da kann man direkt mitmachen
    .sort((a, b) => Number(b.lobby) - Number(a.lobby));
}
