/**
 * Wortleiter – Regeln, gemeinsam für Browser und Server (ES-Modul).
 * Vom Startwort zum Zielwort, bei jedem Schritt ändert sich genau ein Buchstabe,
 * und jedes Zwischenwort muss in der Wortliste stehen.
 *
 * Der Server (worker/src/spiele/router.js) prüft mit denselben Funktionen den
 * eingereichten Weg, bevor er in die Tagesbestenliste kommt.
 */
import { WORTE, BEKANNT, RAETSEL } from './wortleiter-daten.js';

export const START = '2026-12-03'; // Tagesrätsel #1
const AB = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const teile = (s) => s.match(/.{4}/g) || [];

export const alle = new Set(teile(WORTE));
export const bekannt = new Set(teile(BEKANNT));
const raetsel = RAETSEL.match(/.{8}/g) || [];

/** Ändert sich von a nach b genau ein Buchstabe? */
export function einSchritt(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== 4 || b.length !== 4) return false;
  let n = 0;
  for (let i = 0; i < 4; i++) if (a[i] !== b[i]) n++;
  return n === 1;
}

/** Alle Wörter, die sich in genau einem Buchstaben unterscheiden. */
export function nachbarn(w, menge = alle) {
  const r = [];
  for (let i = 0; i < 4; i++) {
    for (const c of AB) {
      if (c === w[i]) continue;
      const v = w.slice(0, i) + c + w.slice(i + 1);
      if (menge.has(v)) r.push(v);
    }
  }
  return r;
}

/** Kürzester Weg von a nach b (Breitensuche), mit Start und Ziel, oder null. */
export function weg(a, b, menge = alle) {
  if (!menge.has(a) && a !== b) return null;
  const vor = new Map([[a, null]]);
  const q = [a];
  for (let k = 0; k < q.length; k++) {
    const w = q[k];
    if (w === b) {
      const p = [];
      for (let x = w; x; x = vor.get(x)) p.unshift(x);
      return p;
    }
    for (const v of nachbarn(w, menge)) if (!vor.has(v)) { vor.set(v, w); q.push(v); }
  }
  return null;
}

/** Bestweg ab einem Wort: erst über bekannte Wörter, sonst über alle. */
export function bestweg(von, ziel) {
  return (bekannt.has(von) && weg(von, ziel, bekannt)) || weg(von, ziel, alle);
}

/** Rätselnummer (#1 am START) für ein Datum "JJJJ-MM-TT". */
export function nummer(datum) {
  return Math.round((Date.parse(datum + 'T12:00:00Z') - Date.parse(START + 'T12:00:00Z')) / 86400000) + 1;
}

/** Das Tagesrätsel: { nr, start, ziel, optimum } – für alle gleich. */
export function tagesRaetsel(datum) {
  const nr = nummer(datum);
  const i = (((nr - 1) % raetsel.length) + raetsel.length) % raetsel.length;
  const start = raetsel[i].slice(0, 4), ziel = raetsel[i].slice(4);
  return { nr, start, ziel, optimum: weg(start, ziel, bekannt).length - 1 };
}

/** Ein zufälliges faires Rätsel fürs freie Spiel (4–6 Schritte). */
export function zufallsRaetsel(zufall = Math.random) {
  const liste = [...bekannt];
  for (let versuch = 0; versuch < 200; versuch++) {
    const start = liste[Math.floor(zufall() * liste.length)];
    const dk = new Map([[start, 0]]);
    const q = [start];
    for (let k = 0; k < q.length; k++) for (const v of nachbarn(q[k], bekannt)) if (!dk.has(v)) { dk.set(v, dk.get(q[k]) + 1); q.push(v); }
    const ziele = [...dk].filter(([, d]) => d >= 4 && d <= 6).map(([w]) => w);
    if (!ziele.length) continue;
    const ziel = ziele[Math.floor(zufall() * ziele.length)];
    const optimum = dk.get(ziel);
    if (weg(start, ziel, alle).length - 1 === optimum) return { start, ziel, optimum };
  }
  return { start: 'HAUS', ziel: 'MOND', optimum: weg('HAUS', 'MOND', alle).length - 1 };
}

/**
 * Prüft einen eingereichten Weg. Gibt { ok: true, schritte } oder
 * { ok: false, fehler } zurück.
 */
export function pruefe(pfad, start, ziel) {
  if (!Array.isArray(pfad) || pfad.length < 2 || pfad.length > 60) return { ok: false, fehler: 'Ungültiger Weg.' };
  if (pfad[0] !== start || pfad[pfad.length - 1] !== ziel) return { ok: false, fehler: 'Der Weg passt nicht zum Rätsel.' };
  for (let i = 1; i < pfad.length; i++) {
    if (!einSchritt(pfad[i - 1], pfad[i])) return { ok: false, fehler: `Von ${pfad[i - 1]} nach ${pfad[i]} ist mehr als ein Buchstabe anders.` };
    if (!alle.has(pfad[i])) return { ok: false, fehler: `${pfad[i]} steht nicht in der Wortliste.` };
  }
  return { ok: true, schritte: pfad.length - 1 };
}

/** Wertung für die Bestenliste: Umwege × 10000 + Sekunden (höchstens 9999), weniger ist besser.
 *  Umwege = Schritte über dem Bestweg + benutzte Tipps. */
export const wertung = (umwege, sekunden) => Math.max(0, umwege) * 10000 + Math.max(0, Math.min(9999, Math.round(sekunden)));
export const umwegeAus = (raw) => Math.floor(raw / 10000);
export const sekundenAus = (raw) => raw % 10000;
