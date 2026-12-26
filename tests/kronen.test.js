// Kronen: Generator, Eindeutigkeit, Regeln (ohne Bildschirm)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { seeded } from "./helpers.js";

const K = vm.runInNewContext(`${readFileSync(new URL("../client-assets/raetsel/js/kronen-core.js", import.meta.url), "utf8")}\n;KronenCore`, {});

const pruefen = (p) => {
  const { n, bereiche, loesung } = p;
  assert.equal(bereiche.length, n * n);
  assert.equal(new Set(bereiche).size, n, "n Farbbereiche");
  assert.equal(new Set(loesung).size, n, "eine Krone je Spalte");
  for (let r = 1; r < n; r++) assert.ok(Math.abs(loesung[r] - loesung[r - 1]) >= 2, "Kronen berühren sich nicht");
  assert.equal(new Set(loesung.map((c, r) => bereiche[r * n + c])).size, n, "eine Krone je Bereich");
  assert.equal(K.loesungen(n, bereiche, 3), 1, "genau eine Lösung");
  assert.ok(K.logisch(n, bereiche), "ohne Raten lösbar");
};

test("Kronen: 60 Tagesrätsel 8 × 8, eindeutig und ohne Raten lösbar", () => {
  for (let d = 0; d < 60; d++) {
    const p = K.erzeugen(seeded(1000 + d), 8);
    pruefen(p);
    const groesse = Array(8).fill(0);
    p.bereiche.forEach((k) => groesse[k]++);
    assert.ok(Math.min(...groesse) >= 2, "kein Bereich mit nur einem Feld");
  }
});

test("Kronen: freies Spiel in jeder Größe", () => {
  for (const n of K.GROESSEN) for (let i = 0; i < 4; i++) pruefen(K.erzeugen(seeded(n * 100 + i), n));
});

test("Kronen: gleiches Datum, gleiches Rätsel", () => {
  const a = K.erzeugen(seeded(42), 8), b = K.erzeugen(seeded(42), 8);
  assert.deepEqual([...a.bereiche], [...b.bereiche]);
});

test("Kronen: Konflikte und gelöst", () => {
  const p = K.erzeugen(seeded(7), 8);
  const kronen = Array(64).fill(0);
  p.loesung.forEach((c, r) => { kronen[r * 8 + c] = 1; });
  assert.ok(K.geloest(8, p.bereiche, kronen));
  // zwei Kronen nebeneinander in einer Zeile → beide markiert
  const falsch = Array(64).fill(0);
  falsch[0] = 1; falsch[1] = 1;
  assert.deepEqual([...K.konflikte(8, p.bereiche, falsch)].sort(), [0, 1]);
  // schräg berühren ist auch verboten
  const schraeg = Array(64).fill(0);
  schraeg[0] = 1; schraeg[9] = 1;
  assert.equal(K.konflikte(8, p.bereiche, schraeg).size, 2);
  assert.equal(K.geloest(8, p.bereiche, falsch), false);
});
