/**
 * Konto an Spielräume weiterreichen.
 *
 * Beim Verbinden mit einem Spielraum (WebSocket) liest der Worker das
 * Anmelde-Cookie und gibt dem Raum die Konto-ID in einem eigenen Header mit.
 * Einen gleichnamigen Header vom Gerät wirft er vorher weg – der Raum kann
 * sich also darauf verlassen, dass die ID vom Server stammt.
 */
import { getUser, hasPerm } from "./auth.js";

export const ROOM_USER_HEADER = "X-VH-Room-User";

export async function withRoomUser(request, env) {
  const headers = new Headers(request.headers);
  headers.delete(ROOM_USER_HEADER);
  const user = await getUser(request, env).catch(() => null);
  // admin: darf z. B. Computer-Gegner bei Kniffel holen (Recht „Konten verwalten“)
  if (user) headers.set(ROOM_USER_HEADER, JSON.stringify({ id: user.id, name: user.display_name || user.username, admin: hasPerm(user, "users.manage") }));
  return new Request(request, { headers });
}

/** Im Raum: angemeldetes Konto der Verbindung (oder null). */
export function roomUser(request) {
  try {
    const u = JSON.parse(request.headers.get(ROOM_USER_HEADER) || "null");
    return u && (typeof u.id === "number" || typeof u.id === "string") ? { id: String(u.id), name: String(u.name || "").slice(0, 50), admin: u.admin === true } : null;
  } catch {
    return null;
  }
}
