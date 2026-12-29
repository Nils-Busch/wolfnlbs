// Kniffel-Computer: entscheidet, welche Würfel er hält und wo er einträgt.
// Reine Logik (auch in Node testbar), keine Abhängigkeit vom Raum.
//
//   knBotKeep(dice, rollsLeft, sheet, level) → held-Array (5 × true/false) oder null = jetzt eintragen
//   knBotPick(dice, sheet, level)            → Feld-Schlüssel zum Eintragen
//
// Stufen:
//   easy   – hält die häufigste Augenzahl, trägt den höchsten Wert ein
//   medium – rechnet einen Wurf voraus, Faustregeln für Bonus und Streichfelder
//   hard   – rechnet beide restlichen Würfe voraus (Erwartungswert)
//
// Sparsam: Würfel werden als sortierte Mehrfachmenge betrachtet (nur 252 Würfe mit
// fünf Würfeln), Zwischenergebnisse je Zug zwischengespeichert. Eine Entscheidung
// kostet so wenige Millisekunden – auch im kostenlosen Cloudflare-Tarif.

import { KN_CATS, knScore } from "./kniffel.js";

// Grober Durchschnittswert eines Feldes im späteren Spiel – so teuer ist es,
// ein Feld jetzt „billig“ zu verbrauchen.
const WERT = { ones: 2.1, twos: 5.3, threes: 8.6, fours: 12.2, fives: 15.7, sixes: 19.2, three: 21.5, four: 13, full: 22.6, small: 29.5, large: 32.7, kniffel: 16.9, chance: 22 };
const UPPER = Object.fromEntries(KN_CATS.filter((c) => c.upper).map((c) => [c.key, c.upper]));

/** Wie gut ist es, diese Würfel in dieses Feld einzutragen? */
function nutzen(key, dice, sheet) {
  const pts = knScore(key, dice);
  let n = pts - WERT[key];
  const v = UPPER[key];
  if (v) {
    // Bonus oben (63 Punkte): drei gleiche sind der Soll, vier ein Gewinn
    const oben = KN_CATS.filter((c) => c.upper).reduce((a, c) => a + (sheet[c.key] || 0), 0);
    const offen = KN_CATS.filter((c) => c.upper && sheet[c.key] == null).length;
    if (oben < 63 && offen > 0) n += (pts - 3 * v) * 1.1;
  }
  // Chance ist der Joker – nicht für mittelmäßige Würfe verschwenden
  if (key === "chance" && pts < 22) n -= 4;
  return n;
}

function freieFelder(sheet) {
  return KN_CATS.filter((c) => sheet[c.key] == null).map((c) => c.key);
}

/** Bestes Feld für diese Würfel. */
export function knBotPick(dice, sheet, level = "medium") {
  const frei = freieFelder(sheet);
  if (!frei.length) throw new Error("Keine freien Felder.");
  if (level === "easy") {
    // höchster Wert, bei Gleichstand das erste Feld von oben
    return frei.reduce((b, k) => (knScore(k, dice) > knScore(b, dice) ? k : b), frei[0]);
  }
  return frei.reduce((b, k) => (nutzen(k, dice, sheet) > nutzen(b, dice, sheet) ? k : b), frei[0]);
}

/* ---------- Erwartungswerte über Würfel-Mehrfachmengen ---------- */
// Schlüssel einer Mehrfachmenge: je Augenzahl 3 Bit für die Anzahl (unabhängig von der Reihenfolge)
const key = (arr) => { let k = 0; for (const d of arr) k += 1 << (3 * (d - 1)); return k + arr.length * (1 << 18); };
// Alle Ergebnisse von k neu geworfenen Würfeln mit Wahrscheinlichkeit
const WUERFE = [];
for (let k = 0; k <= 5; k++) {
  const map = new Map();
  const geh = (rest, cur) => {
    if (!rest) { const s = key(cur); const e = map.get(s); if (e) e[1]++; else map.set(s, [cur.slice().sort((a, b) => a - b), 1]); return; }
    for (let d = 1; d <= 6; d++) { cur.push(d); geh(rest - 1, cur); cur.pop(); }
  };
  geh(k, []);
  const total = 6 ** k;
  WUERFE[k] = [...map.values()].map(([arr, c]) => [arr, c / total]);
}
// Alle verschiedenen Teilmengen (als Mehrfachmengen) einer Würfelhand
function halteMoeglichkeiten(dice) {
  const seen = new Map();
  for (let m = 0; m < 32; m++) {
    const keep = dice.filter((_, i) => m & (1 << i));
    const s = key(keep);
    if (!seen.has(s)) seen.set(s, keep.slice().sort((a, b) => a - b));
  }
  return [...seen.values()];
}

/** Rechnet für einen Zug: Wert(Würfel, Würfe übrig). Speicher je Zug, weil er vom Block abhängt. */
function rechner(sheet) {
  const frei = freieFelder(sheet);
  const ende = new Map(); // fertige Hand → bester Nutzen
  const wert = (hand) => {
    const s = key(hand);
    if (!ende.has(s)) ende.set(s, Math.max(...frei.map((k) => nutzen(k, hand, sheet))));
    return ende.get(s);
  };
  const memo = [null, new Map(), new Map()];
  const haltMemo = [null, new Map(), new Map()];
  // erwarteter Wert, wenn man `keep` hält und noch `r` Würfe hat (r ≥ 1);
  // hängt nur von den gehaltenen Würfeln ab – deshalb einmal je Zug ausrechnen
  const halten = (keep, r) => {
    const s = key(keep);
    if (haltMemo[r].has(s)) return haltMemo[r].get(s);
    let e = 0;
    for (const [neu, p] of WUERFE[5 - keep.length]) {
      const hand = keep.concat(neu);
      e += p * (r === 1 ? wert(hand) : bester(hand, r - 1));
    }
    haltMemo[r].set(s, e);
    return e;
  };
  // bester erwarteter Wert mit dieser Hand und `r` Würfen übrig (darf auch stehen bleiben)
  const bester = (hand, r) => {
    const s = key(hand);
    if (memo[r].has(s)) return memo[r].get(s);
    let b = wert(hand);
    for (const keep of halteMoeglichkeiten(hand)) if (keep.length < 5) b = Math.max(b, halten(keep, r));
    memo[r].set(s, b);
    return b;
  };
  return { wert, halten };
}

/**
 * Welche Würfel halten? null = nicht mehr würfeln, sofort eintragen.
 * rollsLeft: noch erlaubte Würfe (2 oder 1 nach dem ersten Wurf).
 */
export function knBotKeep(dice, rollsLeft, sheet, level = "medium") {
  if (rollsLeft <= 0) return null;
  if (level === "easy") {
    // häufigste Augenzahl halten (bei Gleichstand die höhere), Kniffel/große Straße stehen lassen
    if (knScore("kniffel", dice) || knScore("large", dice)) return null;
    const counts = [0, 0, 0, 0, 0, 0, 0];
    dice.forEach((d) => counts[d]++);
    let best = 6;
    for (let v = 6; v >= 1; v--) if (counts[v] > counts[best]) best = v;
    return dice.map((d) => d === best);
  }
  const { wert, halten } = rechner(sheet);
  // mittel: nur einen Wurf vorausdenken
  const tiefe = level === "hard" ? rollsLeft : 1;
  let bestKeep = null, bestE = wert(dice);
  for (const keep of halteMoeglichkeiten(dice)) {
    if (keep.length === 5) continue;
    const e = halten(keep, tiefe);
    if (e > bestE + 1e-9) { bestE = e; bestKeep = keep; }
  }
  if (!bestKeep) return null;
  // Mehrfachmenge auf konkrete Würfel abbilden
  const rest = bestKeep.slice();
  return dice.map((d) => {
    const i = rest.indexOf(d);
    if (i < 0) return false;
    rest.splice(i, 1);
    return true;
  });
}
