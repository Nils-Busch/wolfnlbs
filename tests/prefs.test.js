import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanLook, parsePrefs, LOOK_OPTIONS } from "../worker/src/konto/prefs.js";
import { readFileSync } from "node:fs";

test("Aussehen: nur bekannte Werte, Rest fällt auf Standard zurück", () => {
  assert.deepEqual(cleanLook({ theme: "nacht", night: "auto", font: "calm", size: "l", motion: "less", turn: "free" }), { theme: "nacht", night: "auto", font: "calm", size: "l", motion: "less", turn: "free" });
  assert.deepEqual(cleanLook({ theme: "<script>", size: "xxl", extra: 1 }), { theme: "vereinsheim", night: "off", font: "play", size: "m", motion: "full", turn: "hold" });
  assert.equal(cleanLook(null), null);
  assert.equal(cleanLook("nacht"), null);
  assert.equal(cleanLook([1, 2]), null);
});

test("Aussehen: gespeicherte Einstellungen lesen", () => {
  assert.deepEqual(parsePrefs(JSON.stringify({ look: { theme: "filz" } })).look.theme, "filz");
  assert.equal(parsePrefs(null), null);
  assert.equal(parsePrefs("{kaputt"), null);
  assert.equal(parsePrefs("{}"), null);
});

test("Aussehen: Server und Browser kennen dieselben Themen", () => {
  const js = readFileSync(new URL("../client-assets/shared/theme.js", import.meta.url), "utf8");
  for (const id of LOOK_OPTIONS.theme) assert.ok(js.includes(`${id}: {`), `Thema ${id} fehlt in theme.js`);
  for (const [k, vals] of Object.entries(LOOK_OPTIONS)) assert.ok(js.includes(`${k}: ${k === "theme" ? "Object.keys(THEMES)" : JSON.stringify(vals).replace(/"/g, "'").replace(/,/g, ", ")}`), `Optionen ${k} weichen ab`);
});

test("Angemeldet bleiben: Längen und Verlängerung höchstens einmal am Tag", async () => {
  const { sessionLengths, needsRenewal } = await import("../worker/src/konto/auth.js");
  const L = sessionLengths({ SESSION_HOURS: "12", KEEP_DAYS: "90" });
  assert.equal(L.shortMs, 12 * 3600e3);
  assert.equal(L.keepMs, 90 * 86400e3);
  assert.deepEqual(sessionLengths({}), L); // Standardwerte
  const now = 1_000_000_000_000;
  assert.equal(needsRenewal(now + L.keepMs - 3600e3, L.keepMs, now), false); // vor einer Stunde angemeldet
  assert.equal(needsRenewal(now + L.keepMs - 2 * 86400e3, L.keepMs, now), true); // vor zwei Tagen
});
