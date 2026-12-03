// Wortleiter: Wortliste, faire Tagesrätsel und die Prüfung eingereichter Wege.
import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../client-assets/raetsel/js/wortleiter-core.js";
import { RAETSEL } from "../client-assets/raetsel/js/wortleiter-daten.js";

test("Wortliste: genug Wörter, nur A–Z, bekannte sind enthalten", () => {
  assert.ok(C.alle.size > 700, `nur ${C.alle.size} Wörter`);
  for (const w of C.alle) assert.match(w, /^[A-Z]{4}$/);
  for (const w of C.bekannt) assert.ok(C.alle.has(w), `${w} fehlt in der Wortliste`);
  for (const w of ["HAUS", "MAUS", "WALD", "KALT", "ODER"]) assert.ok(C.alle.has(w), w);
  for (const w of ["AGFA", "NAZI", "LKWS"]) assert.ok(!C.alle.has(w), `${w} sollte raus sein`);
});

test("Jedes Tagesrätsel ist fair: 4–6 Schritte, nur über bekannte Wörter, kein kürzerer Weg", () => {
  const paare = RAETSEL.match(/.{8}/g);
  assert.ok(paare.length >= 730, "mindestens zwei Jahre Rätsel");
  for (const p of paare) {
    const a = p.slice(0, 4), b = p.slice(4);
    const k = C.weg(a, b, C.bekannt), g = C.weg(a, b, C.alle);
    assert.ok(k, `${a}→${b} nicht lösbar`);
    assert.ok(k.length - 1 >= 4 && k.length - 1 <= 6, `${a}→${b}: ${k.length - 1} Schritte`);
    assert.equal(g.length, k.length, `${a}→${b}: Abkürzung über seltene Wörter`);
  }
});

test("Tagesrätsel ist für ein Datum immer gleich und zählt ab START", () => {
  const r = C.tagesRaetsel(C.START);
  assert.equal(r.nr, 1);
  assert.deepEqual(C.tagesRaetsel(C.START), r);
  assert.notDeepEqual(C.tagesRaetsel("2027-01-15"), r);
});

test("pruefe: Bestweg gilt, Sprünge und erfundene Wörter nicht", () => {
  const r = C.tagesRaetsel("2026-12-10");
  const best = C.bestweg(r.start, r.ziel);
  assert.deepEqual(C.pruefe(best, r.start, r.ziel), { ok: true, schritte: r.optimum });
  assert.equal(C.pruefe([r.start, r.ziel], r.start, r.ziel).ok, false);
  assert.equal(C.pruefe(best.slice(1), r.start, r.ziel).ok, false, "Start fehlt");
  const kaputt = [...best];
  kaputt[1] = kaputt[1].slice(0, 3) + "Q";
  assert.equal(C.pruefe(kaputt, r.start, r.ziel).ok, false);
  assert.equal(C.pruefe("HAUS", r.start, r.ziel).ok, false);
});

test("Freies Spiel: zufällige Rätsel sind lösbar und fair", () => {
  let s = 7;
  const zufall = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 30; i++) {
    const r = C.zufallsRaetsel(zufall);
    assert.equal(C.weg(r.start, r.ziel, C.alle).length - 1, r.optimum);
    assert.ok(r.optimum >= 4 && r.optimum <= 6);
  }
});

test("Wertung: Umwege × 10000 + Sekunden", () => {
  assert.equal(C.wertung(0, 75), 75);
  assert.equal(C.wertung(2, 30), 20030);
  assert.equal(C.umwegeAus(20030), 2);
  assert.equal(C.sekundenAus(20030), 30);
  assert.equal(C.wertung(0, 50000), 9999, "Zeit gedeckelt");
});
