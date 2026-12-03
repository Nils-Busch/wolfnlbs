// Das Repo ist öffentlich: Passwörter und Schlüssel gehören in Cloudflare-Secrets
// (wrangler secret put …) bzw. lokal in .dev.vars, niemals in die Konfiguration.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { weakPassword } from "../worker/src/konto/auth.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const VERBOTEN = /"([A-Z0-9_]*(PASSWORD|PASSWORT|SECRET|TOKEN|API_?KEY|PRIVATE)[A-Z0-9_]*)"\s*:/i;

test("wrangler.jsonc enthält keine Passwörter oder Schlüssel", () => {
  // Kommentarzeilen dürfen erklären, wie man Secrets setzt
  const code = read("wrangler.jsonc").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
  const m = code.match(VERBOTEN);
  assert.equal(m, null, m ? `${m[1]} gehört in ein Secret, nicht in wrangler.jsonc` : "");
});

test("lokale Geheimnis-Dateien stehen in .gitignore", () => {
  const ignore = read(".gitignore").split("\n").map((l) => l.trim());
  for (const f of [".dev.vars", ".env"]) assert.ok(ignore.includes(f), `${f} fehlt in .gitignore`);
});

test("Standardpasswörter werden erkannt", () => {
  for (const pw of ["admin", "Passwort", "12345678", "qwertz123", "aaaaaaaa"]) assert.ok(weakPassword(pw), pw);
  assert.ok(weakPassword("nilsbusch", "nilsbusch"), "Benutzername als Passwort");
  for (const pw of ["Wolf-im-Vereinsheim-7", "korrekt pferd batterie"]) assert.ok(!weakPassword(pw), pw);
});
