import { test } from "node:test";
import assert from "node:assert/strict";
import { REACT_EMOJIS, REACT_PHRASES } from "../worker/src/spiele/partyExtra.js";
import { fakeRoom } from "./helpers.js";

test("Reaktionen: nur feste Auswahl, Schnellsätze nur bei Kniffel und Mäxchen", () => {
  const r = fakeRoom("kniffel", ["Anna", "Ben"]);
  const [a] = Object.keys(r.s.players);
  assert.deepEqual(r.reactMake(a, { k: "e", i: 1 }, 1000), { id: a, name: "Anna", k: "e", text: REACT_EMOJIS[1] });
  assert.equal(r.reactMake(a, { k: "p", i: 0 }, 2000).text, REACT_PHRASES.kniffel[0]);
  assert.throws(() => r.reactMake(a, { k: "p", i: 99 }, 3000), /Unbekannte/);
  assert.throws(() => r.reactMake(a, { k: "t", i: 0 }, 3000), /Unbekannte/);
  assert.throws(() => r.reactMake(a, { k: "e", i: "1" }, 3000), /Unbekannte/);
  const d = fakeRoom("draw", ["Anna", "Ben"]);
  const [da] = Object.keys(d.s.players);
  assert.throws(() => d.reactMake(da, { k: "p", i: 0 }), /Unbekannte/, "Montagsmaler hat keine Sätze");
  assert.equal(d.reactMake(da, { k: "e", i: 0 }).text, REACT_EMOJIS[0]);
});

test("Reaktionen: Bremse gegen Dauerfeuer", () => {
  const r = fakeRoom("maexchen", ["Anna", "Ben"]);
  const [a, b] = Object.keys(r.s.players);
  r.reactMake(a, { k: "e", i: 0 }, 10000);
  assert.throws(() => r.reactMake(a, { k: "e", i: 0 }, 10200), /schnell/);
  r.reactMake(b, { k: "e", i: 0 }, 10200);
  for (let t = 10600; t <= 13000; t += 600) r.reactMake(a, { k: "e", i: 0 }, t);
  assert.throws(() => r.reactMake(a, { k: "e", i: 0 }, 13400), /schnell/, "höchstens 6 in 8 Sekunden");
  assert.equal(r.reactMake(a, { k: "e", i: 0 }, 20000).k, "e");
});
