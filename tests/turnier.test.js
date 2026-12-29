import { test } from "node:test";
import assert from "node:assert/strict";
import * as L from "../worker/src/tischtennis/logic.js";

test("Turnier: Satz-Prüfung", () => {
  assert.equal(L.validateSets([[11, 5], [11, 9]], 3).ok, true);
  assert.equal(L.validateSets([[11, 5], [11, 9]], 3).winner, 1);
  assert.equal(L.validateSets([[11, 10]], 1).ok, false, "zwei Punkte Abstand nötig");
  assert.equal(L.validateSets([[12, 10], [5, 11], [13, 11]], 3).winner, 1);
});

test("Turnier: Jeder gegen jeden – alle Paarungen genau einmal", () => {
  const ids = [1, 2, 3, 4, 5];
  const games = L.roundRobin(ids);
  assert.equal(games.length, 10);
  const pairs = new Set(games.map((g) => [g.a, g.b].sort().join("-")));
  assert.equal(pairs.size, 10);
});

test("Turnier: Setzliste und Zweierpotenzen", () => {
  assert.deepEqual(L.seedOrder(4), [1, 4, 2, 3]);
  assert.equal(L.nextPow2(5), 8);
  assert.equal(L.isPow2(16), true);
  assert.equal(L.isPow2(12), false);
});

test("Vereinsrangliste: Elo", () => {
  const r = L.eloRanking([{ a: "anna", b: "ben", result: 1 }]);
  assert.equal(r[0].key, "anna");
  assert.equal(r[0].rating + r[1].rating, 2000, "Punkte wandern nur zwischen den beiden");
  assert.equal(r[0].rating, 1020);
  const upset = L.eloRanking([
    ...Array.from({ length: 10 }, () => ({ a: "profi", b: "x", result: 1 })),
    { a: "neu", b: "profi", result: 1 },
  ]);
  const neu = upset.find((p) => p.key === "neu");
  assert.ok(neu.rating > 1020, "Sieg gegen Stärkere bringt mehr");
  const draw = L.eloRanking([{ a: "a", b: "b", result: 0.5 }]);
  assert.equal(draw[0].rating, 1000);
  assert.equal(draw[0].draws, 1);
});

test("Auslosung: Vorschau-Plan für K.-o., Doppel-K.-o., Gruppen und Liga", () => {
  const ids = [11, 12, 13, 14, 15, 16];
  const ko = L.drawPlan({ format: "ko" }, ids);
  assert.equal(ko.kind, "ko");
  assert.equal(ko.pairs.length, 4);
  assert.deepEqual(ko.pairs[0], [11, null], "Erster bekommt das Freilos");
  assert.deepEqual(ko.pairs.flat().filter((x) => x != null).sort(), [...ids].sort(), "jeder genau einmal");
  assert.equal(ko.pairs.flat().filter((x) => x == null).length, 2);

  assert.equal(L.drawPlan({ format: "ko", double_elim: true }, ids).ok, false, "Loserbracket nur mit Zweierpotenz");
  assert.equal(L.drawPlan({ format: "ko", double_elim: true }, ids.slice(0, 4)).pairs.length, 2);

  const g = L.drawPlan({ format: "group", group_count: 2, advance_per_group: 2 }, ids);
  assert.deepEqual(g.groups, [[11, 14, 15], [12, 13, 16]], "Schlangenlinie");
  assert.equal(L.drawPlan({ format: "group", group_count: 4, advance_per_group: 1 }, ids).ok, false);
  assert.equal(L.drawPlan({ format: "group", group_count: 2, advance_per_group: 4 }, ids).ok, false);

  const lg = L.drawPlan({ format: "league" }, ids.slice(0, 5));
  assert.equal(lg.kind, "league");
  assert.equal(lg.pairs.length, 2, "bei 5 Leuten hat Runde 1 zwei Spiele");
  assert.equal(L.drawPlan({ format: "ko" }, [1]).ok, false);
});

test("Auslosung: übernommene Reihenfolge muss genau die Teilnehmer enthalten", () => {
  assert.ok(L.isPermutationOf([3, 1, 2], [1, 2, 3]));
  assert.ok(!L.isPermutationOf([1, 2], [1, 2, 3]), "jemand fehlt");
  assert.ok(!L.isPermutationOf([1, 1, 2], [1, 2, 3]), "doppelt");
  assert.ok(!L.isPermutationOf([1, 2, 4], [1, 2, 3]), "fremd");
  assert.ok(!L.isPermutationOf("1,2,3", [1, 2, 3]));
});
