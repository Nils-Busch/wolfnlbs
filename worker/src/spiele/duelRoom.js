// Ein Durable Object = ein Duell-Raum (Tic-Tac-Toe, Vier gewinnt, Reversi, Käsekästchen, Gomoku).
// Nach dem Vorbild von "WoWölfe": WebSocket-Hibernation, Zustand im Storage,
// Aufräum-Alarm nach einer Stunde Leerstand.
// Gnadenfrist: Bricht eine Verbindung ab, bleibt der Platz 60 Sekunden frei.
// Zurück kommt nur, wer den Platz-Schlüssel dieses Geräts hat oder mit
// demselben Konto angemeldet ist. Danach (oder bei „Zur Lobby“) ist die Partie vorbei.

import { DurableObject } from "cloudflare:workers";
import { games, isOver } from "./rules.js";
import { roomUser } from "../konto/roomUser.js";

const ROOM_CLEANUP_MS = 60 * 60 * 1000;
export const DUEL_GRACE_MS = 60 * 1000;
const newKey = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join("");
const MAX_MESSAGE_BYTES = 4096;

export class DuelRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = null;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get("room")) || null;
      // Räume von vor der Gnadenfrist: Plätze nachtragen
      if (this.room && !this.room.seats) this.room.seats = [0, 1].map((i) => (i < (this.room.playerCount || 0) ? { key: newKey(), uid: null, away: false, awaySince: null } : null));
    });
  }

  async init(code, game) {
    if (this.room) return { created: false };
    if (!Object.hasOwn(games, game)) return { created: false, error: "Unbekanntes Spiel." };
    this.room = {
      code,
      game,
      names: ["Spieler 1", "…"],
      wins: [0, 0],
      starter: 0,
      state: null,
      rematch: [false, false],
      seats: [null, null],
      emptySince: Date.now(),
    };
    await this.persist();
    return { created: true };
  }

  async exists() {
    return this.room ? { exists: true, game: this.room.game, full: this.room.seats.every(Boolean) } : { exists: false };
  }

  openSockets() {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN);
  }

  attachment(ws) {
    try {
      return ws.deserializeAttachment() || {};
    } catch {
      return {};
    }
  }

  send(ws, msg) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // Verbindung ist schon weg.
    }
  }

  broadcastState() {
    const room = this.room;
    for (const ws of this.openSockets()) {
      const { idx } = this.attachment(ws);
      if (idx === 0 || idx === 1) {
        this.send(ws, { type: "state", state: room.state, names: room.names, wins: room.wins, you: idx, code: room.code, key: room.seats[idx]?.key, away: room.seats[1 - idx]?.away || false });
      }
    }
  }

  async persist() {
    const room = this.room;
    if (!room) return;
    const taken = room.seats.filter(Boolean);
    if (!taken.length) room.emptySince = room.emptySince || Date.now();
    else room.emptySince = null;
    await this.ctx.storage.put("room", room);
    const due = [];
    if (room.emptySince) due.push(room.emptySince + ROOM_CLEANUP_MS);
    for (const st of taken) if (st.away) due.push(st.awaySince + DUEL_GRACE_MS);
    if (due.length) await this.ctx.storage.setAlarm(Math.min(...due));
    else await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const room = this.room;
    if (!room) return;
    const now = Date.now();
    const gone = room.seats.some((st) => st && st.away && now - st.awaySince >= DUEL_GRACE_MS);
    const empty = !room.seats.some(Boolean) && room.emptySince && now - room.emptySince >= ROOM_CLEANUP_MS;
    if (gone || empty) {
      if (gone) for (const ws of this.openSockets()) this.send(ws, { type: "opponent_left" });
      await this.ctx.storage.deleteAll();
      this.room = null;
      return;
    }
    await this.persist();
  }

  async fetch(request) {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("WebSocket erwartet.", { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    const u = roomUser(request);
    server.serializeAttachment({ idx: null, uid: u ? u.id : null });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > MAX_MESSAGE_BYTES) return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    try {
      this.handle(ws, msg);
    } catch (err) {
      this.send(ws, { type: "error", message: err?.message || "Unbekannter Fehler." });
    }
    if (this.ended) {
      this.ended = false;
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.persist();
  }

  handle(ws, msg) {
    const room = this.room;
    const { idx } = this.attachment(ws);

    if (msg.type === "hello") {
      if (!room) return this.send(ws, { type: "error", message: "Raum nicht gefunden oder schon abgelaufen." });
      if (msg.game && msg.game !== room.game) return this.send(ws, { type: "error", message: "Dieser Raum gehört zu einem anderen Spiel." });
    }
    if (!room) return;

    switch (msg.type) {
      case "hello": {
        if (idx !== null) return; // schon beigetreten
        const { uid } = this.attachment(ws);
        const key = typeof msg.key === "string" ? msg.key : "";
        // Rückkehr innerhalb der Gnadenfrist: Schlüssel dieses Geräts oder gleiches Konto
        const back = room.seats.findIndex((st) => st && st.away && ((key && st.key === key) || (uid && st.uid === uid)));
        if (back !== -1) {
          const st = room.seats[back];
          st.away = false;
          st.awaySince = null;
          if (uid && !st.uid) st.uid = uid;
          ws.serializeAttachment({ idx: back, uid });
          if (room.state) this.broadcastState();
          else this.send(ws, { type: "waiting", code: room.code, you: back, key: st.key });
          break;
        }
        const slot = room.seats.findIndex((st) => !st);
        if (slot === -1) return this.send(ws, { type: "error", message: room.seats.some((st) => st.away) ? "Der Raum ist voll – hier wartet gerade jemand darauf, dass sein Gegner zurückkommt." : "Der Raum ist schon voll." });
        room.names[slot] = String(msg.name || "").trim().slice(0, 16) || `Spieler ${slot + 1}`;
        room.seats[slot] = { key: newKey(), uid: uid || null, away: false, awaySince: null };
        ws.serializeAttachment({ idx: slot, uid });
        const both = room.seats.every(Boolean);
        if (both && !room.state) room.state = games[room.game].init(room.starter);
        if (both) this.broadcastState();
        else this.send(ws, { type: "waiting", code: room.code, you: slot, key: room.seats[slot].key });
        break;
      }

      case "leave": {
        // bewusst gegangen („Zur Lobby“): Partie sofort beenden
        if (idx === null) return;
        for (const other of this.openSockets()) if (other !== ws) this.send(other, { type: "opponent_left" });
        this.room = null;
        this.ended = true;
        break;
      }

      case "move": {
        if (idx === null || !room.state) return;
        const rules = games[room.game];
        const next = rules.move(room.state, idx, msg.move || {});
        if (!next) return;
        room.state = next;
        if (next.winner !== null) room.wins[next.winner]++;
        this.broadcastState();
        break;
      }

      case "rematch": {
        if (idx === null || !room.state || !isOver(room.state) || !room.seats.every((st) => st && !st.away)) return;
        room.rematch[idx] = true;
        if (room.rematch[0] && room.rematch[1]) {
          room.rematch = [false, false];
          room.starter = 1 - room.starter;
          room.state = games[room.game].init(room.starter);
          this.broadcastState();
        } else {
          for (const other of this.openSockets()) {
            const a = this.attachment(other);
            if (a.idx === 1 - idx) this.send(other, { type: "rematch_requested" });
          }
        }
        break;
      }
    }
  }

  async webSocketClose(ws) {
    await this.handleLeave(ws);
  }
  async webSocketError(ws) {
    await this.handleLeave(ws);
  }

  async handleLeave(ws) {
    const room = this.room;
    const { idx } = this.attachment(ws);
    if (!room || idx === null || !room.seats[idx]) return;
    // noch ein anderes Fenster auf diesem Platz offen? Dann bleibt alles, wie es ist.
    if (this.openSockets().some((o) => o !== ws && this.attachment(o).idx === idx)) return;
    room.seats[idx].away = true;
    room.seats[idx].awaySince = Date.now();
    for (const other of this.openSockets()) {
      if (other !== ws) this.send(other, { type: "opponent_away", seconds: Math.round(DUEL_GRACE_MS / 1000) });
    }
    await this.persist();
  }
}
