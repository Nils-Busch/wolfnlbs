import { test } from "node:test";
import assert from "node:assert/strict";
import { openInfo } from "../worker/src/spiele/openRooms.js";

const room = (extra = {}) => ({
  game: "kniffel",
  phase: "LOBBY",
  round: 0,
  hostPlayer: "a",
  players: {
    a: { id: "a", name: "Anna", joined: 1 },
    b: { id: "b", name: "Ben", joined: 2 },
    x: { id: "x", name: "Computer", joined: 3, bot: true },
  },
  ...extra,
});

test("Gerade offen: Warteraum mit Leitung und Leuten", () => {
  const i = openInfo(room(), { online: 2, gameName: "Kniffel" });
  assert.deepEqual(i, { game: "kniffel", gameName: "Kniffel", host: "Anna", tv: false, names: ["Anna", "Ben"], players: 2, lobby: true, label: "Warteraum" });
});

test("Gerade offen: Stand im Spiel, Fernseher als Leitung", () => {
  assert.equal(openInfo(room({ phase: "PLAYING", round: 4 }), { online: 1 }).label, "Runde 4 von 13");
  assert.equal(openInfo(room({ phase: "PAUSED" }), { online: 1 }).label, "Pause");
  const slf = openInfo(room({ game: "slf", phase: "WRITING", hostPlayer: null }), { online: 3, gameName: "Stadt-Land-Fluss" });
  assert.equal(slf.label, "läuft");
  assert.equal(slf.host, null);
  assert.equal(slf.tv, true);
  assert.equal(slf.lobby, false);
});

test("Gerade offen: ausgeblendet oder niemand da", () => {
  assert.equal(openInfo(room({ listed: false }), { online: 2 }), null);
  assert.equal(openInfo(room(), { online: 0 }), null);
  assert.equal(openInfo(null, { online: 1 }), null);
});
