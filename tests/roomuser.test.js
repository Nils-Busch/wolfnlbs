import { test } from "node:test";
import assert from "node:assert/strict";
import { withRoomUser, roomUser, ROOM_USER_HEADER } from "../worker/src/konto/roomUser.js";

test("Konto im Spielraum: gefälschter Header vom Gerät wird verworfen", async () => {
  const req = new Request("https://x.test/api/spiele/party/ABCD/ws", { headers: { Upgrade: "websocket", [ROOM_USER_HEADER]: JSON.stringify({ id: 1, name: "admin" }) } });
  // ohne gültige Anmeldung (hier: keine Datenbank) gibt es kein Konto
  const out = await withRoomUser(req, {});
  assert.equal(out.headers.get(ROOM_USER_HEADER), null);
  assert.equal(out.headers.get("Upgrade"), "websocket", "WebSocket-Upgrade bleibt erhalten");
  assert.equal(roomUser(out), null);
});

test("Konto im Spielraum: Header lesen", () => {
  const ok = new Request("https://x.test/", { headers: { [ROOM_USER_HEADER]: JSON.stringify({ id: 7, name: "Jana" }) } });
  assert.deepEqual(roomUser(ok), { id: "7", name: "Jana", admin: false });
  const adm = new Request("https://x.test/", { headers: { [ROOM_USER_HEADER]: JSON.stringify({ id: 1, name: "admin", admin: true }) } });
  assert.equal(roomUser(adm).admin, true);
  const komisch = new Request("https://x.test/", { headers: { [ROOM_USER_HEADER]: JSON.stringify({ id: 1, admin: "ja" }) } });
  assert.equal(roomUser(komisch).admin, false, "nur echtes true zählt");
  assert.equal(roomUser(new Request("https://x.test/", { headers: { [ROOM_USER_HEADER]: "kaputt" } })), null);
  assert.equal(roomUser(new Request("https://x.test/", { headers: { [ROOM_USER_HEADER]: '{"name":"ohne id"}' } })), null);
});
