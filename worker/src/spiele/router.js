export { DuelRoom } from "./duelRoom.js";
export { Leaderboard } from "./leaderboard.js";
export { Wordle } from "./wordle.js";
export { PartyRoom } from "./partyRoom.js";

import { withRoomUser } from "../konto/roomUser.js";
import { listOpenRooms } from "./openRooms.js";
import { games as DUEL_GAMES } from "./rules.js";
import { recordResult, dailyBoard, backfillIfEmpty, myStats } from "./dailyStats.js";
import { resolveName, NameError } from "./names.js";
import { loadPaused, markResumed, normPauseCode, isPauseCode } from "./pause.js";
import { pushToIds } from "../push.js";
import { tagesRaetsel as leiterRaetsel, pruefe as leiterPruefe, umwegeAus } from "../../../client-assets/raetsel/js/wortleiter-core.js";

// 'desc' = mehr ist besser, 'asc' = weniger ist besser (z.B. Züge bei Memory).
// superhirn = Versuche × 10000 + Sekunden, steckhalma = Reststifte × 10000 + Sekunden,
// patience, sudoku1/2/3 (freies Sudoku, je Stufe), kronen6–9 (freie Kronen, je Größe)
// und puzzle12/24/54 (Puzzle, je Teilezahl) = Sekunden
const SCORE_ORDER = {
  snake: "desc", "2048": "desc", memory: "asc", blockfall: "desc", kloetzchen: "desc", mines9: "asc", mines16: "asc",
  superhirn: "asc", steckhalma: "asc", patience: "asc", sudoku1: "asc", sudoku2: "asc", sudoku3: "asc",
  kronen6: "asc", kronen7: "asc", kronen8: "asc", kronen9: "asc", puzzle12: "asc", puzzle24: "asc", puzzle54: "asc",
};
// Tagesrätsel: eine Bestenliste pro Tag, z. B. "staedte20261026" (Punkte) oder "nono20261026" (Sekunden).
// conn = Connections: Fehler × 10000 + Sekunden (weniger ist besser)
// sudoku = Tagessudoku, kronen = Kronen 8 × 8: Sekunden (weniger ist besser)
// jig (Tagespuzzle) gibt es seit Dezember 2026 nicht mehr – alte Ergebnisse bleiben in der ewigen Liste
// leiter = Wortleiter: Umwege × 10000 + Sekunden; der Weg wird mitgeschickt und geprüft
const DAILY_ORDER = { staedte: "desc", nono: "asc", conn: "asc", sudoku: "asc", leiter: "asc", kronen: "asc" };
const DAILY_MAX = { staedte: 5000, nono: 24 * 3600, conn: 3 * 10000 + 24 * 3600, sudoku: 24 * 3600, leiter: 99 * 10000 + 9999, kronen: 24 * 3600 };

function scoreOrder(game) {
  if (Object.hasOwn(SCORE_ORDER, game)) return SCORE_ORDER[game];
  const m = game.match(/^([a-z]+)(\d{8})$/);
  if (!m || !Object.hasOwn(DAILY_ORDER, m[1])) return null;
  // nur heute und gestern (Zeitzone egal) annehmen
  const today = new Date();
  const ok = [0, 1, -1].some((d) => new Date(today.getTime() - d * 86400000).toISOString().slice(0, 10).replaceAll("-", "") === m[2]);
  return ok ? DAILY_ORDER[m[1]] : null;
}
function scoreMax(game) {
  const m = game.match(/^([a-z]+)\d{8}$/);
  return m && DAILY_MAX[m[1]] ? DAILY_MAX[m[1]] : 10_000_000;
}
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // ohne 0/O/1/I

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function randomCode(length = 4) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < length; i++) code += CODE_CHARS[bytes[i] % CODE_CHARS.length];
  return code;
}

function isValidCode(code) {
  return typeof code === "string" && /^[A-HJ-NP-Z2-9]{4}$/.test(code);
}

function leaderboardStub(env) {
  return env.LEADERBOARD.get(env.LEADERBOARD.idFromName("global"));
}
function duelStub(env, code) {
  return env.DUEL_ROOM.get(env.DUEL_ROOM.idFromName(code));
}

function wordleStub(env) {
  return env.WORDLE.get(env.WORDLE.idFromName("global"));
}

async function readJson(request) {
  try {
    const text = await request.text();
    if (text.length > 2000) return null;
    return text ? JSON.parse(text) : {};
  } catch {
    return null;
  }
}

// ---------- Wordle ----------
//   POST /wordle/start   { mode: "daily" | "free" }
//   GET  /wordle/session/:id
//   POST /wordle/guess   { sessionId, word }
//   POST /wordle/submit  { sessionId, name }
//   GET  /wordle/board[?date=JJJJ-MM-TT]
async function handleWordle(request, env, path) {
  const stub = wordleStub(env);
  const method = request.method;
  const asResult = (r) => (r && r.error ? json(r, 400) : json(r));

  if (path === "/wordle/board" && method === "GET") {
    return json(await stub.board(new URL(request.url).searchParams.get("date")));
  }
  const sm = path.match(/^\/wordle\/session\/([a-f0-9]{32})$/);
  if (sm && method === "GET") {
    const v = await stub.get(sm[1]);
    return v ? json(v) : json({ error: "Diese Runde gibt es nicht mehr." }, 404);
  }
  if (method !== "POST") return json({ error: "Nicht gefunden." }, 404);
  const body = await readJson(request);
  if (!body) return json({ error: "Ungültige Daten" }, 400);
  const id = typeof body.sessionId === "string" && /^[a-f0-9]{32}$/.test(body.sessionId) ? body.sessionId : null;

  if (path === "/wordle/start") return json(await stub.start(body.mode === "free" ? "free" : "daily"));
  if (path === "/wordle/guess") {
    if (!id) return json({ error: "Runde fehlt." }, 400);
    return asResult(await stub.guess(id, body.word));
  }
  if (path === "/wordle/submit") {
    if (!id) return json({ error: "Runde fehlt." }, 400);
    let who;
    try {
      who = await resolveName(request, env, body.name);
    } catch (e) {
      if (e instanceof NameError) return json({ error: e.message }, 403);
      throw e;
    }
    const r = await stub.submit(id, who.name);
    if (r && !r.error && r.entry) await recordResult(env, { game: "wordle", name: r.entry.name, userId: who.userId, date: r.date, raw: r.entry.attempts });
    return asResult(r);
  }
  return json({ error: "Nicht gefunden." }, 404);
}

function partyStub(env, code) {
  return env.PARTY_ROOM.get(env.PARTY_ROOM.idFromName(code));
}

// ---------- Gruppenspiele (Wer würde eher, Stadt-Land-Fluss) ----------
//   POST /party            { game: "wwe" | "slf" | "kniffel" | "maexchen" | "draw" | "agent" | "explain" } -> { roomCode, hostKey }
//   GET  /party/:code      Gibt es den Raum?
//   GET  /party/:code/ws   WebSocket für Bildschirm und Handys
//   POST /party/resume     { code } pausiertes Kniffel fortsetzen -> { roomCode, hostKey?, seats }
//   GET  /party/pause/:code   Gibt es den pausierten Spielstand noch?
async function handleParty(request, env, path) {
  if (path === "/party" && request.method === "POST") {
    const body = (await readJson(request)) || {};
    const game = ["slf", "wwe", "kniffel", "maexchen", "draw", "agent", "explain"].includes(body.game) ? body.game : null;
    if (!game) return json({ error: "Unbekanntes Spiel" }, 400);
    const hostKey = randomCode(12) + randomCode(12);
    for (let attempt = 0; attempt < 30; attempt++) {
      const code = randomCode();
      const r = await partyStub(env, code).init(code, { game, hostKey });
      if (r.created) return json({ ok: true, roomCode: code, hostKey });
    }
    return json({ error: "Konnte keinen freien Raum-Code finden." }, 503);
  }
  // Pausiertes Kniffel fortsetzen: läuft es schon wieder in einem Raum, dorthin;
  // sonst neuen Raum anlegen und den Stand hineinladen.
  if (path === "/party/resume" && request.method === "POST") {
    const body = (await readJson(request)) || {};
    const code = normPauseCode(body.code);
    if (!isPauseCode(code)) return json({ error: "Der Code hat 6 Zeichen und beginnt mit K." }, 400);
    const saved = await loadPaused(env, code);
    if (!saved) return json({ error: "Zu diesem Code gibt es kein pausiertes Spiel (mehr)." }, 404);
    if (saved.room && saved.room_until > Date.now()) {
      const info = await partyStub(env, saved.room).exists();
      if (info.exists && info.saveCode === code) return json({ ok: true, roomCode: saved.room, seats: info.seats, title: saved.title, running: true });
    }
    const seats = saved.names.map((name) => ({ name, away: true }));
    const hostKey = randomCode(12) + randomCode(12);
    for (let attempt = 0; attempt < 30; attempt++) {
      const room = randomCode();
      const stub = partyStub(env, room);
      const r = await stub.init(room, { game: saved.game, hostKey });
      if (!r.created) continue;
      const ok = await stub.restore(saved.state, code);
      if (!ok.ok) return json({ error: "Fortsetzen hat nicht geklappt." }, 500);
      await markResumed(env, code, room);
      // Alle anderen vom Tisch benachrichtigen (wer fortsetzt, schickt seine Abo-ID mit)
      const ids = saved.state.players.map((p) => p.pushId).filter((id) => id && id !== body.pushId);
      await pushToIds(env, ids, { title: "Kniffel geht weiter", body: `${saved.title} – tippe zum Mitspielen.`, url: `/spiele/gruppe/?fortsetzen=${code}`, tag: `kn-${code}` }).catch(() => {});
      return json({ ok: true, roomCode: room, hostKey, seats, title: saved.title });
    }
    return json({ error: "Konnte keinen freien Raum-Code finden." }, 503);
  }
  const pinfo = path.match(/^\/party\/pause\/([^/]+)$/);
  if (pinfo && request.method === "GET") {
    const saved = await loadPaused(env, normPauseCode(decodeURIComponent(pinfo[1])));
    if (!saved) return json({ exists: false });
    return json({ exists: true, title: saved.title, names: saved.names, updated: saved.updated_at, expires: saved.expires_at });
  }
  // „Gerade offen“: Gruppenspiel-Räume, in denen gerade jemand ist (für alle mit Zugang)
  if (path === "/party/open" && request.method === "GET") {
    const rooms = await listOpenRooms(env).catch(() => []);
    return json({ rooms });
  }
  const ws = path.match(/^\/party\/([^/]+)\/ws$/);
  if (ws) {
    const code = decodeURIComponent(ws[1]).toUpperCase();
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return json({ error: "WebSocket erwartet." }, 426);
    if (!isValidCode(code)) return json({ error: "Ungültiger Raum-Code." }, 404);
    return partyStub(env, code).fetch(await withRoomUser(request, env));
  }
  const info = path.match(/^\/party\/([^/]+)$/);
  if (info && request.method === "GET") {
    const code = decodeURIComponent(info[1]).toUpperCase();
    if (!isValidCode(code)) return json({ exists: false });
    return json(await partyStub(env, code).exists());
  }
  return json({ error: "Nicht gefunden." }, 404);
}

// path: der Teil nach "/api/spiele".
export async function handleSpiele(request, env, path) {
  if (path === "/party" || path.startsWith("/party/")) return handleParty(request, env, path);
  if (path.startsWith("/wordle/")) return handleWordle(request, env, path);

  // ---------- Ewige Bestenliste der Tagesrätsel ----------
  if (path === "/daily/board" && request.method === "GET") {
    const range = new URL(request.url).searchParams.get("range");
    await backfillIfEmpty(env, {
      leaderboardAll: () => leaderboardStub(env).all(),
      wordleBoard: (date) => wordleStub(env).board(date),
    });
    return json(await dailyBoard(env, range === "7" || range === "30" ? range : "all"));
  }
  if (path === "/daily/me" && request.method === "GET") {
    const { getUser } = await import("../konto/auth.js");
    const user = env.DB ? await getUser(request, env).catch(() => null) : null;
    if (!user) return json({ user: null });
    return json(await myStats(env, user));
  }

  // ---------- Bestenlisten ----------
  const scoreMatch = path.match(/^\/scores\/([a-z0-9]+)$/);
  if (scoreMatch) {
    const game = scoreMatch[1];
    const order = scoreOrder(game);
    if (!order) return json({ error: "Unbekanntes Spiel" }, 404);
    const lb = leaderboardStub(env);

    if (request.method === "GET") return json(await lb.list(game));

    if (request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: "Ungültige Daten" }, 400);
      }
      const score = Number(body?.score);
      let who;
      try {
        who = await resolveName(request, env, body?.name);
      } catch (e) {
        if (e instanceof NameError) return json({ error: e.message }, 403);
        throw e;
      }
      const name = who.name;
      if (!Number.isInteger(score) || score < 0 || score > scoreMax(game)) return json({ error: "Ungültige Punktzahl" }, 400);
      const lm = game.match(/^leiter(\d{4})(\d{2})(\d{2})$/);
      if (lm) {
        // Wortleiter: Weg nachrechnen, weniger Umwege als tatsächlich gegangen gibt es nicht
        const r = leiterRaetsel(`${lm[1]}-${lm[2]}-${lm[3]}`);
        const p = leiterPruefe(body?.path, r.start, r.ziel);
        if (!p.ok) return json({ error: p.fehler }, 400);
        if (umwegeAus(score) < p.schritte - r.optimum) return json({ error: "Die Wertung passt nicht zum Weg." }, 400);
      }
      const list = await lb.add(game, name, score, order);
      const dm = game.match(/^(staedte|nono|conn|sudoku|leiter|kronen)(\d{4})(\d{2})(\d{2})$/);
      if (dm) await recordResult(env, { game: dm[1], name, userId: who.userId, date: `${dm[2]}-${dm[3]}-${dm[4]}`, raw: score });
      return json(list);
    }
    return json({ error: "Methode nicht erlaubt" }, 405);
  }

  // ---------- Duell-Räume ----------
  if (path === "/rooms" && request.method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    const game = body?.game;
    if (!Object.hasOwn(DUEL_GAMES, game)) return json({ error: "Unbekanntes Spiel" }, 400);
    for (let attempt = 0; attempt < 30; attempt++) {
      const code = randomCode();
      const result = await duelStub(env, code).init(code, game);
      if (result.created) return json({ ok: true, roomCode: code });
    }
    return json({ error: "Konnte keinen freien Raum-Code finden. Bitte nochmal versuchen." }, 503);
  }

  const infoMatch = path.match(/^\/rooms\/([^/]+)$/);
  if (infoMatch && request.method === "GET") {
    const code = decodeURIComponent(infoMatch[1]).toUpperCase();
    if (!isValidCode(code)) return json({ exists: false });
    return json(await duelStub(env, code).exists());
  }

  const wsMatch = path.match(/^\/rooms\/([^/]+)\/ws$/);
  if (wsMatch) {
    const code = decodeURIComponent(wsMatch[1]).toUpperCase();
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return json({ error: "WebSocket erwartet." }, 426);
    }
    if (!isValidCode(code)) return json({ error: "Ungültiger Raum-Code." }, 404);
    return duelStub(env, code).fetch(await withRoomUser(request, env));
  }

  return json({ error: "Nicht gefunden." }, 404);
}
