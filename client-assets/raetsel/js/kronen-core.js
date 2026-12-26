/**
 * Kronen-Kern: n × n Felder in n Farbbereichen. Pro Zeile, Spalte und Bereich
 * genau eine Krone, keine zwei Kronen berühren sich (auch nicht schräg).
 * Läuft im Browser und in den Tests.
 *
 *   KronenCore.erzeugen(zufall, n) → { n, bereiche, loesung }
 *       bereiche: n·n Zahlen 0 … n−1 (Bereich je Feld, zeilenweise)
 *       loesung:  n Spalten, loesung[zeile] = Spalte der Krone
 *   KronenCore.loesungen(n, bereiche, grenze) → Anzahl Lösungen (höchstens grenze)
 *   KronenCore.logisch(n, bereiche) → true, wenn es ohne Raten lösbar ist
 *   KronenCore.konflikte(n, bereiche, kronen) → Set der Felder, die gegen eine Regel verstoßen
 *
 * So entsteht ein Rätsel:
 *   1. gültige Kronen-Verteilung würfeln (eine je Zeile/Spalte, keine berühren sich)
 *   2. von jeder Krone aus einen Farbbereich zufällig wachsen lassen
 *   3. gibt es eine zweite Lösung, ein Feld dieser Lösung dem Nachbarbereich
 *      zuschlagen – dann hat der Nachbar dort zwei Kronen, die zweite Lösung
 *      ist kaputt, die gewollte bleibt heil. Wiederholen, bis nur eine übrig ist.
 *   4. nur Rätsel nehmen, die ein Löser mit menschlichen Schlüssen schafft.
 */
const KronenCore = (() => {
  'use strict';
  const GROESSEN = [6, 7, 8, 9]; // 10 × 10 wäre am Handy zu klein und zu langsam zu erzeugen

  const mischen = (arr, zufall) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(zufall() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  /* ---------- 1. Kronen-Verteilung ---------- */
  function verteilung(n, zufall) {
    const spalte = Array(n).fill(-1);
    const frei = Array(n).fill(true);
    const setze = (r) => {
      if (r === n) return true;
      for (const c of mischen([...Array(n).keys()], zufall)) {
        if (!frei[c] || (r > 0 && Math.abs(spalte[r - 1] - c) < 2)) continue;
        spalte[r] = c; frei[c] = false;
        if (setze(r + 1)) return true;
        frei[c] = true;
      }
      return false;
    };
    setze(0);
    return spalte;
  }

  /* ---------- 2. Bereiche wachsen lassen ---------- */
  const nachbarn4 = (n, i) => {
    const r = Math.floor(i / n), c = i % n, out = [];
    if (r > 0) out.push(i - n);
    if (r < n - 1) out.push(i + n);
    if (c > 0) out.push(i - 1);
    if (c < n - 1) out.push(i + 1);
    return out;
  };
  function wachsen(n, kronen, zufall) {
    const b = Array(n * n).fill(-1);
    kronen.forEach((c, r) => { b[r * n + c] = r; });
    // Jeder Bereich bekommt ein eigenes „Wachstumstempo“, damit große und kleine entstehen
    const tempo = Array.from({ length: n }, () => 0.4 + zufall() * 1.2);
    let rest = n * n - n;
    while (rest > 0) {
      // Bereich nach Tempo auswählen, dann ein freies Nachbarfeld nehmen
      const summe = tempo.reduce((a, t) => a + t, 0);
      let x = zufall() * summe, k = 0;
      while (x > tempo[k] && k < n - 1) { x -= tempo[k]; k++; }
      const rand = [];
      for (let i = 0; i < n * n; i++) if (b[i] === k) for (const j of nachbarn4(n, i)) if (b[j] === -1) rand.push(j);
      if (!rand.length) { tempo[k] = 0.0001; continue; }
      b[rand[Math.floor(zufall() * rand.length)]] = k;
      rest--;
    }
    return b;
  }

  /* ---------- Lösungen zählen (Rückverfolgung, Zeile für Zeile) ---------- */
  function loesungen(n, b, grenze = 2, sammeln = null) {
    let zahl = 0;
    const spalte = Array(n).fill(-1);
    let spalten = 0, bereiche = 0;
    const geh = (r) => {
      if (r === n) { zahl++; if (sammeln) sammeln.push(spalte.slice()); return zahl >= grenze; }
      for (let c = 0; c < n; c++) {
        const k = b[r * n + c];
        if (spalten & (1 << c) || bereiche & (1 << k)) continue;
        if (r > 0 && Math.abs(spalte[r - 1] - c) < 2) continue;
        spalte[r] = c; spalten |= 1 << c; bereiche |= 1 << k;
        if (geh(r + 1)) return true;
        spalten &= ~(1 << c); bereiche &= ~(1 << k);
      }
      return false;
    };
    geh(0);
    return zahl;
  }

  /* ---------- 3. zweite Lösungen wegschneiden ---------- */
  function zusammenhaengend(n, b, k, ohne) {
    const felder = [];
    for (let i = 0; i < n * n; i++) if (b[i] === k && i !== ohne) felder.push(i);
    if (!felder.length) return false;
    const gesehen = new Set([felder[0]]), stapel = [felder[0]];
    while (stapel.length) {
      const i = stapel.pop();
      for (const j of nachbarn4(n, i)) if (j !== ohne && b[j] === k && !gesehen.has(j)) { gesehen.add(j); stapel.push(j); }
    }
    return gesehen.size === felder.length;
  }
  function eindeutig(n, b, kronen, zufall) {
    const kronenFeld = new Set(kronen.map((c, r) => r * n + c));
    for (let runde = 0; runde < 80; runde++) {
      const alle = [];
      if (loesungen(n, b, 3, alle) < 2) return true;
      // Felder fremder Lösungen, die nicht zur gewollten gehören, in zufälliger Reihenfolge –
      // reicht eine fremde Lösung nicht, wird die nächste versucht
      let geschafft = false;
      for (const andere of alle.filter((s) => s.some((c, r) => c !== kronen[r]))) {
        const kandidaten = mischen(andere.map((c, r) => r * n + c).filter((i) => !kronenFeld.has(i)), zufall);
        for (const x of kandidaten) {
          const ziel = mischen(nachbarn4(n, x).filter((j) => b[j] !== b[x]), zufall);
          if (!ziel.length || !zusammenhaengend(n, b, b[x], x)) continue;
          b[x] = b[ziel[0]];
          geschafft = true;
          break;
        }
        if (geschafft) break;
      }
      if (!geschafft) return false;
    }
    return false;
  }

  /* ---------- 4. Löser mit menschlichen Schlüssen ----------
     Kandidaten werden gestrichen durch:
       a) gesetzte Krone sperrt Zeile, Spalte, Bereich und die 8 Nachbarn
       b) Zeile, Spalte oder Bereich mit nur einem Kandidaten → Krone
       c) liegen alle Kandidaten eines Bereichs in einer Zeile/Spalte, ist der Rest
          dieser Zeile/Spalte gesperrt (und umgekehrt)
       d) k Bereiche, die zusammen nur k Zeilen/Spalten belegen, sperren dort alles andere
       e) ein Feld, dessen Krone eine ganze Zeile, Spalte oder einen Bereich leerräumen würde */
  function logisch(n, b) { return bewerten(n, b) >= 0; }
  /** Wie viele „schwere“ Schlüsse (c, d, e) braucht das Rätsel? −1 = nicht ohne Raten lösbar. */
  function bewerten(n, b) {
    const N = n * n;
    const kand = Array(N).fill(true);
    const krone = Array(N).fill(false);
    const R = (i) => Math.floor(i / n), C = (i) => i % n;
    const einheiten = [];
    for (let r = 0; r < n; r++) einheiten.push([...Array(n).keys()].map((c) => r * n + c));
    for (let c = 0; c < n; c++) einheiten.push([...Array(n).keys()].map((r) => r * n + c));
    for (let k = 0; k < n; k++) einheiten.push([...Array(N).keys()].filter((i) => b[i] === k));
    const sperrtFeld = (i, j) => i !== j && (R(i) === R(j) || C(i) === C(j) || b[i] === b[j] || (Math.abs(R(i) - R(j)) <= 1 && Math.abs(C(i) - C(j)) <= 1));
    const setzen = (i) => {
      krone[i] = true; kand[i] = false;
      for (let j = 0; j < N; j++) if (sperrtFeld(i, j)) kand[j] = false;
    };
    const offen = (e) => e.filter((i) => kand[i]);
    const hatKrone = (e) => e.some((i) => krone[i]);
    let schritte = 0, schwer = 0;
    while (schritte++ < 500) {
      if (krone.filter(Boolean).length === n) return schwer;
      let weiter = false;
      // b) einzige Möglichkeit
      for (const e of einheiten) {
        if (hatKrone(e)) continue;
        const o = offen(e);
        if (!o.length) return -1;
        if (o.length === 1) { setzen(o[0]); weiter = true; break; }
      }
      if (weiter) continue;
      // c) + d) Bereiche, die sich auf wenige Zeilen/Spalten beschränken
      for (const achse of [R, C]) {
        const offeneBereiche = [];
        for (let k = 0; k < n; k++) {
          const e = einheiten[2 * n + k];
          if (hatKrone(e)) continue;
          offeneBereiche.push({ k, linien: new Set(offen(e).map(achse)) });
        }
        // Teilmengen bis Größe 3 reichen für Tagesrätsel
        const gruppen = [];
        for (let a = 0; a < offeneBereiche.length; a++) {
          gruppen.push([offeneBereiche[a]]);
          for (let z = a + 1; z < offeneBereiche.length; z++) {
            gruppen.push([offeneBereiche[a], offeneBereiche[z]]);
            for (let y = z + 1; y < offeneBereiche.length; y++) gruppen.push([offeneBereiche[a], offeneBereiche[z], offeneBereiche[y]]);
          }
        }
        for (const g of gruppen) {
          const linien = new Set(); g.forEach((x) => x.linien.forEach((l) => linien.add(l)));
          if (linien.size !== g.length) continue;
          const ks = new Set(g.map((x) => x.k));
          for (let i = 0; i < N; i++) if (kand[i] && linien.has(achse(i)) && !ks.has(b[i])) { kand[i] = false; weiter = true; }
          if (weiter) break;
        }
        if (weiter) break;
        // umgekehrt: k Zeilen/Spalten, deren Kandidaten in nur k Bereichen liegen
        const offeneLinien = [];
        for (let l = 0; l < n; l++) {
          const e = einheiten[(achse === R ? 0 : n) + l];
          if (hatKrone(e)) continue;
          offeneLinien.push({ l, ks: new Set(offen(e).map((i) => b[i])) });
        }
        for (let a = 0; a < offeneLinien.length && !weiter; a++) {
          const paare = [[offeneLinien[a]]];
          for (let z = a + 1; z < offeneLinien.length; z++) paare.push([offeneLinien[a], offeneLinien[z]]);
          for (const g of paare) {
            const ks = new Set(); g.forEach((x) => x.ks.forEach((k) => ks.add(k)));
            if (ks.size !== g.length) continue;
            const ls = new Set(g.map((x) => x.l));
            for (let i = 0; i < N; i++) if (kand[i] && ks.has(b[i]) && !ls.has(achse(i))) { kand[i] = false; weiter = true; }
            if (weiter) break;
          }
        }
        if (weiter) break;
      }
      if (weiter) { schwer++; continue; }
      // e) Vorausschau: diese Krone würde eine Einheit leerräumen
      for (let i = 0; i < N && !weiter; i++) {
        if (!kand[i]) continue;
        for (const e of einheiten) {
          if (hatKrone(e) || e.includes(i)) continue;
          if (offen(e).every((j) => sperrtFeld(i, j))) { kand[i] = false; weiter = true; break; }
        }
      }
      if (!weiter) return -1;
      schwer += 2;
    }
    return -1;
  }

  /* ---------- Rätsel erzeugen ---------- */
  // Einzelfeld-Bereiche verraten eine Krone sofort – höchstens einer, ab 8 × 8 keiner
  const MIN_SCHWER = { 6: 0, 7: 1, 8: 2, 9: 2, 10: 2 };
  function erzeugen(zufall, n = 8) {
    for (let versuch = 0; versuch < 2000; versuch++) {
      const kronen = verteilung(n, zufall);
      const b = wachsen(n, kronen, zufall);
      if (!eindeutig(n, b, kronen, zufall)) continue;
      const groesse = Array(n).fill(0);
      b.forEach((k) => groesse[k]++);
      const einzeln = groesse.filter((g) => g === 1).length;
      if (einzeln > (n >= 8 ? 0 : 1)) continue;
      const schwer = bewerten(n, b);
      if (schwer < (MIN_SCHWER[n] ?? 2)) continue;
      // Bereiche neu durchnummerieren: von oben links nach unten rechts (gleichmäßige Farbfolge)
      const neu = new Map();
      const bereiche = b.map((k) => { if (!neu.has(k)) neu.set(k, neu.size); return neu.get(k); });
      return { n, bereiche, loesung: kronen, schwer, versuche: versuch + 1 };
    }
    throw new Error('Kein Rätsel gefunden');
  }

  /* ---------- Regelverstöße für die Anzeige ---------- */
  function konflikte(n, b, kronen) {
    const bad = new Set();
    const liste = [];
    kronen.forEach((k, i) => { if (k) liste.push(i); });
    for (let a = 0; a < liste.length; a++) {
      for (let z = a + 1; z < liste.length; z++) {
        const i = liste[a], j = liste[z];
        const ri = Math.floor(i / n), ci = i % n, rj = Math.floor(j / n), cj = j % n;
        if (ri === rj || ci === cj || b[i] === b[j] || (Math.abs(ri - rj) <= 1 && Math.abs(ci - cj) <= 1)) { bad.add(i); bad.add(j); }
      }
    }
    return bad;
  }

  /** Gelöst, wenn n Kronen ohne Konflikt liegen (es gibt nur eine solche Lage). */
  function geloest(n, b, kronen) {
    return kronen.filter(Boolean).length === n && konflikte(n, b, kronen).size === 0;
  }

  return { erzeugen, loesungen, logisch, bewerten, konflikte, geloest, verteilung, GROESSEN };
})();
if (typeof module !== 'undefined') module.exports = KronenCore;
