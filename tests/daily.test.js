import { test } from "node:test";
import assert from "node:assert/strict";
import { pointsFor, GAMES } from "../worker/src/spiele/dailyStats.js";

test("Tagesrätsel: Punkte für Kronen, alte Puzzle-Punkte bleiben", () => {
  assert.ok(GAMES.includes("kronen"));
  assert.equal(pointsFor("kronen", 0), 600);
  assert.equal(pointsFor("kronen", 180), 510, "3 Minuten = 510 Punkte");
  assert.equal(pointsFor("kronen", 5000), 100, "nie unter 100");
  assert.ok(GAMES.includes("jig"), "alte Tagespuzzle-Ergebnisse zählen weiter");
  assert.equal(pointsFor("jig", 0), 600);
  assert.equal(pointsFor("jig", 300), 500, "5 Minuten = 500 Punkte");
  assert.equal(pointsFor("jig", 5000), 100, "nie unter 100");
});

test("Tagesrätsel: bisherige Wertungen unverändert", () => {
  assert.equal(pointsFor("wordle", 3), 400);
  assert.equal(pointsFor("nono", 200), 500);
  assert.equal(pointsFor("staedte", 4200), 420);
});

test("Tagesrätsel: Punkte fürs Sudoku", () => {
  assert.ok(GAMES.includes("sudoku"));
  assert.equal(pointsFor("sudoku", 0), 600);
  assert.equal(pointsFor("sudoku", 600), 450, "10 Minuten = 450 Punkte");
  assert.equal(pointsFor("sudoku", 9000), 100, "nie unter 100");
  assert.ok(GAMES.includes("leiter"));
  assert.equal(pointsFor("leiter", 0), 600, "Bestweg in 0 Sekunden");
  assert.equal(pointsFor("leiter", 90), 570, "Bestweg in 1:30");
  assert.equal(pointsFor("leiter", 2 * 10000 + 600), 300, "zwei Umwege, Zeitabzug höchstens 100");
  assert.equal(pointsFor("leiter", 9 * 10000), 100, "nie unter 100");
});
