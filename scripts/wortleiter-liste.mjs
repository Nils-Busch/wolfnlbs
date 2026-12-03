// Erzeugt die Wortliste und die Tagesrätsel für die Wortleiter
// (client-assets/raetsel/js/wortleiter-daten.js).
//
// Quelle der Wörter: german-pos-dict von LanguageTool (CC BY-SA 4.0) über die
// npm-Pakete german-words-dict und german-adjectives-dict – dieselbe Quelle wie
// bei der Wordle-Liste. Genommen werden nur Grundformen (Nomen, Adjektive) und
// die Mehrzahl von Nomen, keine gebeugten Verben. Dazu kommen häufige
// Funktionswörter (EXTRA). Wörter mit Ä, Ö, Ü oder ß fallen weg.
//
// BEKANNT: von Hand ausgewählte Alltagswörter. Ein Tagesrätsel wird nur
// genommen, wenn der kürzeste Weg 4–6 Schritte lang ist und ausschließlich
// über bekannte Wörter führt – auch wenn man alle Wörter benutzen darf.
//
// Aufruf (Pakete nur dafür, nicht im Projekt):
//   npm install --no-save german-words-dict german-adjectives-dict
//   node scripts/wortleiter-liste.mjs
//
// Achtung: Das Ergebnis ist fest gemischt (SEED). Wer Wörter ändert, verschiebt
// alle kommenden Tagesrätsel. Neue Rätsel deshalb nur hinten anhängen.

import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const nomen = require("german-words-dict/dist/words.json");
const adjektive = require("german-adjectives-dict/dist/adjectives.json");

const RAUS = new Set(`
  AGFA OPEL COKE NATO GEMA LKWS PKWS ABCS AIDS NAZI JUDE INUK IREN IRIN ROMA SOZI OSSI BAZI ALBA DUMA
  CAPA ICHS RHOS SIRS TEDS UNTE FITE DIRN GELE KATS KAPS PAKS ECKS GINS DAUS DONS TAUS ODEM BOTS BOYS
  REPS TUTE COCA FIAT KAMP LAXE NOVA HIWI ZIVI OPIS OMIS SEXY GIRL HEHL TASK WRAP SPAM ITEM DEAL GAME
  GAMS GIGS CUPS POPS PUBS SKIN ARMY KING LADY SHOW TALK TOPS
`.split(/\s+/).filter(Boolean)); // Marken, Abkürzungen, Englisches, Abwertendes

const EXTRA = `
  ABER ALLE ALSO AUCH BALD BEIM DANN DASS DEIN DENN DIES DOCH DORT DREI EINE EINS ERST ETWA EUCH EUER
  FAST GERN HIER IHRE JEDE JENE KEIN MEHR MEIN NACH NEIN NOCH OBEN ODER OHNE SEHR SEIN SICH VIEL VIER
  WANN WEIL WENN WOHL ZWEI GANZ ACHT ZEHN NEUN MAUT TAGE
`.split(/\s+/).filter(Boolean);

const BEKANNT_LISTE = `
  AALE ABER ACHT AFFE ALGE ALLE ALPE ALTE ARME ARMS ATEM AUCH BAAR BACH BALD BALK BAND BANK BARS BART
  BASE BAST BAUM BAUS BEET BEIL BEIN BELT BERG BERN BEST BETT BIER BILD BIND BLAU BLEI BLUT BOLZ BOOT
  BORD BORG BOSE BOTE BRAT BREI BROT BUCH BUDE BUND BUNT BURG BUSS DACH DAME DAMM DANN DARM DATE DAUS
  DECK DEIN DIEB DING DOCH DORF DORN DORT DOSE DREI DUFT ECKE EHRE EIER EILE EINE ENDE ENTE ERDE ERST
  ESEL EULE FACH FADE FALL FARN FASS FAST FAUL FEHL FEIN FELD FELL FELS FERN FEST FETT FILM FILZ FLUG
  FLUR FORM FRAU FUND FUNK FUSS GABE GANG GANS GANZ GAST GELB GELD GELT GERN GIFT GLAS GOLD GOLF GRAB
  GRAD GRAS GRAU GROB GURT GUSS HAAR HAFT HAHN HAIE HAIN HALB HALL HALM HALS HALT HAND HANG HARM HARZ
  HASE HASS HAST HAUF HAUS HAUT HECK HEER HEFT HEIL HELD HELL HELM HEMD HERB HERD HERR HERZ HEXE HIER
  HIRN HOCH HOFF HOHL HOLD HOLZ HORN HOSE HUFE HUHN HUND HUPE IGEL JAGD JAHR JOCH KAHL KAHN KALB KALK
  KALT KAMM KANT KARO KARR KAUF KEHL KEIL KEIN KERN KIES KIND KINN KLAR KLEE KLUG KNIE KOCH KOHL KOLK
  KOPF KORB KORN KOST KRUG KURS KURZ KUSS LACH LACK LAGE LAHM LAND LANG LASS LAST LAUB LAUF LAUS LAUT
  LEER LEHM LEIB LEID LEIM LEIN LIED LIFT LIST LOCH LOHN LOOS LOSE LUFT LUST MAGD MAHL MAIS MANN MASS
  MAST MAUL MAUS MAUT MEER MEHL MEIL MEIN MILZ MIST MOHN MOLL MOND MOOR MOOS MORD MOSE MOST MUND MUSE
  MUSS NAHT NAME NARR NASE NASS NEID NEST NETZ NEUN NOCH NORM NOSE NOTE NUSS OBEN OBST ODER OFEN OPER
  PAAR PACK PAKT PARK PASS PECH PEIL PEIN PELZ PEST PILZ PLAN POST PULT RABE RAND RANG RAST RATE RAUB
  RAUF RAUM RAUS REIF REIN REIS REST RIND RING RISS RIST RITT ROCK ROHR ROLL ROOT ROSE ROST ROTE RUHE
  RUHM RUND RUSS SAAL SAAT SACH SACK SAFT SAGE SALZ SAND SATT SATZ SAUM SAUS SEEN SEHR SEIL SEIN SENF
  SINN SOHN SOLD STAB STAR STAU STEG STIL SURM TAAL TAGE TAKT TALG TANK TANZ TAUB TAUF TEIG TEIL TEST
  TIER TOLL TOPF TORE TORF TOTE TRAM TROG TUCH TURM UFER UNKE VASE VIEL VIER VOLK WABE WADE WAHL WALD
  WALK WALL WAND WARE WARM WART WEGE WEIL WEIN WEIT WELT WENN WERK WERT WEST WIND WOGE WOHL WOLF WORT
  WUND WURF WURM ZAHL ZAHN ZANK ZAUM ZAUN ZEHE ZEHN ZEIT ZELT ZIEL ZINK ZINN ZOLL ZOPF ZORN ZWEI
`.split(/\s+/).filter(Boolean);

const SEED = 20261203;
const ANZAHL = 1000;
const AB = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

const ok = (s) => typeof s === "string" && /^[A-Za-z]{4}$/.test(s);
const alle = new Set();
for (const [lemma, f] of Object.entries(nomen)) {
  if (!/^[A-Z][a-z]+$/.test(lemma)) continue;
  if (ok(lemma)) alle.add(lemma.toUpperCase());
  if (f && f.NOM && ok(f.NOM.PLU)) alle.add(f.NOM.PLU.toUpperCase());
}
for (const lemma of Object.keys(adjektive)) if (/^[a-z]{4}$/.test(lemma)) alle.add(lemma.toUpperCase());
for (const w of EXTRA) alle.add(w);
for (const w of RAUS) alle.delete(w);
const bekannt = new Set(BEKANNT_LISTE.filter((w) => alle.has(w)));

const nachbarn = (S, w) => {
  const r = [];
  for (let i = 0; i < 4; i++) for (const c of AB) {
    if (c === w[i]) continue;
    const v = w.slice(0, i) + c + w.slice(i + 1);
    if (S.has(v)) r.push(v);
  }
  return r;
};
function abstaende(S, a) {
  const d = new Map([[a, 0]]);
  const q = [a];
  for (let k = 0; k < q.length; k++) for (const v of nachbarn(S, q[k])) if (!d.has(v)) { d.set(v, d.get(q[k]) + 1); q.push(v); }
  return d;
}
let s = SEED;
const zufall = () => {
  s |= 0; s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const kandidaten = [];
for (const a of [...bekannt].sort()) {
  const dk = abstaende(bekannt, a), da = abstaende(alle, a);
  for (const [b, k] of dk) if (b > a && k >= 4 && k <= 6 && da.get(b) === k) kandidaten.push([a, b]);
}
for (let i = kandidaten.length - 1; i > 0; i--) {
  const j = Math.floor(zufall() * (i + 1));
  [kandidaten[i], kandidaten[j]] = [kandidaten[j], kandidaten[i]];
}
const benutzt = new Map(), raetsel = [];
let zuletzt = new Set();
for (const [a, b] of kandidaten) {
  if (raetsel.length >= ANZAHL) break;
  if ((benutzt.get(a) || 0) >= 8 || (benutzt.get(b) || 0) >= 8 || zuletzt.has(a) || zuletzt.has(b)) continue;
  raetsel.push(zufall() < 0.5 ? a + b : b + a);
  benutzt.set(a, (benutzt.get(a) || 0) + 1);
  benutzt.set(b, (benutzt.get(b) || 0) + 1);
  zuletzt = new Set([a, b]);
}

const zeilen = (text, n) => text.match(new RegExp(`.{1,${n}}`, "g")).map((x) => JSON.stringify(x)).join(" +\n  ");
const datei = `// Wortleiter: Wortliste und Tagesrätsel. Erzeugt von scripts/wortleiter-liste.mjs –
// nicht von Hand ändern. Wörter aus dem german-pos-dict von LanguageTool, Lizenz
// CC BY-SA 4.0; diese Liste steht damit ebenfalls unter CC BY-SA 4.0.
// ${alle.size} Wörter, davon ${bekannt.size} bekannte, ${raetsel.length} Tagesrätsel.

/** Alle erlaubten Wörter, je 4 Buchstaben hintereinander. */
export const WORTE =
  ${zeilen([...alle].sort().join(""), 100)};

/** Bekannte Alltagswörter (Bestweg und Tipps führen nur über diese). */
export const BEKANNT =
  ${zeilen([...bekannt].sort().join(""), 100)};

/** Tagesrätsel: je 8 Buchstaben = Startwort + Zielwort, ein Eintrag pro Tag. */
export const RAETSEL =
  ${zeilen(raetsel.join(""), 96)};
`;
writeFileSync(new URL("../client-assets/raetsel/js/wortleiter-daten.js", import.meta.url), datei);
console.log(`${alle.size} Wörter, ${bekannt.size} bekannt, ${kandidaten.length} mögliche Paare, ${raetsel.length} Tagesrätsel`);
