// Kniffel-Computer: gültige Züge, Stufen spürbar verschieden, schnell genug
import { test } from "node:test";
import assert from "node:assert/strict";
import { knBotKeep, knBotPick } from "../worker/src/spiele/kniffelBot.js";
import { KN_CATS, knScore, knTotals } from "../worker/src/spiele/kniffel.js";
import { seeded } from "./helpers.js";

function spiel(level, rand, zeiten) {
  const sheet = {};
  const wurf = (dice, held) => dice.map((d, i) => (held[i] ? d : 1 + Math.floor(rand() * 6)));
  for (let r = 0; r < 13; r++) {
    let dice = wurf([1, 1, 1, 1, 1], [0, 0, 0, 0, 0]);
    for (let left = 2; left > 0; left--) {
      const t = performance.now();
      const held = knBotKeep(dice, left, sheet, level);
      zeiten.push(performance.now() - t);
      if (!held) break;
      assert.equal(held.length, 5);
      dice = wurf(dice, held);
    }
    const key = knBotPick(dice, sheet, level);
    assert.equal(sheet[key], undefined, "nur freie Felder");
    sheet[key] = knScore(key, dice);
  }
  assert.equal(Object.keys(sheet).length, KN_CATS.length, "alle 13 Felder belegt");
  return knTotals(sheet).total;
}

test("Kniffel-Computer: Stufen spielen gültig und unterschiedlich stark", () => {
  const schnitt = {};
  const zeiten = [];
  for (const level of ["easy", "medium", "hard"]) {
    const rand = seeded(2026);
    let sum = 0;
    for (let i = 0; i < 40; i++) sum += spiel(level, rand, zeiten);
    schnitt[level] = sum / 40;
  }
  assert.ok(schnitt.medium > schnitt.easy + 30, `mittel (${schnitt.medium}) deutlich besser als leicht (${schnitt.easy})`);
  assert.ok(schnitt.hard >= schnitt.medium - 10, `stark (${schnitt.hard}) nicht schwächer als mittel (${schnitt.medium})`);
  assert.ok(schnitt.hard > 200, "stark spielt ordentlich");
  zeiten.sort((a, b) => a - b);
  assert.ok(zeiten[Math.floor(zeiten.length * 0.99)] < 25, "Entscheidungen bleiben schnell");
});

test("Kniffel-Computer: Kniffel und große Straße bleiben liegen", () => {
  for (const level of ["easy", "medium", "hard"]) {
    assert.equal(knBotKeep([6, 6, 6, 6, 6], 2, {}, level), null, `${level}: Kniffel nicht neu würfeln`);
    assert.equal(knBotPick([6, 6, 6, 6, 6], {}, level), "kniffel");
    assert.equal(knBotPick([2, 3, 4, 5, 6], {}, level), "large");
  }
  // ohne Würfe übrig wird eingetragen
  assert.equal(knBotKeep([1, 2, 3, 5, 6], 0, {}, "hard"), null);
});
