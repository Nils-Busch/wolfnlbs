// Rauchtest: startet die Seite lokal (wrangler dev), prüft das Eingangstor (Code,
// Einladungslink, Gastlinks mit Konto-Anfrage, Konto, Turnier-Gastlink), ruft die wichtigsten Seiten auf,
// speichert ein Aussehen am Konto und spielt kurze Runden Mäxchen, Agentenrunde,
// Erklärbär, Kniffel und „Wer würde eher“ ohne Fernseher über WebSockets
// (inklusive „Gruppe verlassen“ mit Übergabe der Spielleitung). Läuft lokal und im GitHub-Workflow:
//   npm run test:smoke
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}`;
const persist = mkdtempSync(join(tmpdir(), "vh-smoke-"));
const bin = process.platform === "win32" ? "wrangler.cmd" : "wrangler";
const ADMIN_PW = "smoke-test-passwort";
const dev = spawn(join("node_modules", ".bin", bin), ["dev", "--port", String(PORT), "--ip", "127.0.0.1", "--persist-to", persist, "--var", `ADMIN_PASSWORD:${ADMIN_PW}`], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CI: "1" } });
let log = "";
dev.stdout.on("data", (d) => (log += d));
dev.stderr.on("data", (d) => (log += d));

let failed = 0;
const ok = (msg) => console.log(`✔ ${msg}`);
const bad = (msg) => { failed++; console.log(`✘ ${msg}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(BASE + "/robots.txt"); if (r.ok) return; } catch {}
    await sleep(1000);
  }
  throw new Error("wrangler dev ist nicht gestartet:\n" + log.slice(-3000));
}

// Mini-Keksdose: merkt sich Cookies aus Set-Cookie-Kopfzeilen
function jar() {
  const c = new Map();
  return {
    take(res) { for (const line of res.headers.getSetCookie()) { const [kv] = line.split(";"); const i = kv.indexOf("="); c.set(kv.slice(0, i), kv.slice(i + 1)); } return res; },
    get header() { return [...c].filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join("; "); },
  };
}
const send = (path, j, opts = {}) => fetch(BASE + path, { redirect: "manual", ...opts, headers: { ...(opts.body ? { "content-type": "application/json" } : {}), ...(opts.headers || {}), cookie: j ? j.header : "" } }).then((r) => (j ? j.take(r) : r));
const admin = jar();

function client(code) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/api/spiele/party/${code}/ws`, { headers: { cookie: admin.header } });
  let seq = 0;
  const pending = new Map();
  const c = { ws, state: null, open: new Promise((r) => (ws.onopen = r)) };
  ws.onmessage = (e) => {
    if (e.data === "pong") return;
    const m = JSON.parse(e.data);
    if (m.t === "res") { pending.get(m.id)?.(m.res); pending.delete(m.id); }
    else if (m.event === "state") c.state = m.payload;
    else if (m.t === "evt") { (c.events ||= []).push(m.event); (c.evts ||= []).push(m); }
  };
  c.emit = (event, payload = {}) => new Promise((resolve) => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, event, payload })); });
  return c;
}

try {
  await waitReady();
  ok("wrangler dev läuft");

  // Eingangstor
  let r0 = await send("/", null, { headers: { accept: "text/html" } });
  r0.status === 401 && (await r0.text()).includes("Geschlossene Gesellschaft") ? ok("ohne Zugang nur das Tor") : bad(`Tor fehlt (${r0.status})`);
  r0 = await send("/api/tischtennis/tournaments");
  r0.status === 401 ? ok("API ohne Zugang gesperrt") : bad(`API ohne Zugang -> ${r0.status}`);
  r0 = await send("/impressum");
  r0.status === 401 ? ok("kein öffentliches Impressum/keine Inhalte") : bad(`/impressum -> ${r0.status}`);
  r0 = await send("/");
  (r0.headers.get("x-robots-tag") || "").includes("noindex") ? ok("noindex gesetzt") : bad("X-Robots-Tag fehlt");
  r0 = await send("/api/konto/auth/login", admin, { method: "POST", body: JSON.stringify({ username: "admin", password: ADMIN_PW }) });
  r0.ok && admin.header.includes("vh_zugang=") ? ok("Konto-Anmeldung öffnet das Tor") : bad(`Anmelden -> ${r0.status}`);
  (await send("/", admin)).ok ? ok("mit Konto drin") : bad("mit Konto nicht drin");

  (await send("/api/zugang/admin/code", admin, { method: "PUT", body: JSON.stringify({ code: "Würfel Becher" }) })).ok ? ok("Zugangscode festgelegt") : bad("Code festlegen");
  const gast = jar();
  (await send("/api/zugang/code", gast, { method: "POST", body: JSON.stringify({ code: "falsch" }) })).status === 401 ? ok("falscher Code abgewiesen") : bad("falscher Code");
  (await send("/api/zugang/code", gast, { method: "POST", body: JSON.stringify({ code: "würfelbecher" }) })).ok ? ok("richtiger Code") : bad("richtiger Code");
  (await send("/spiele/", gast)).ok ? ok("Gast mit Code drin") : bad("Gast mit Code nicht drin");

  const inv = await (await send("/api/zugang/admin/invites", admin, { method: "POST", body: JSON.stringify({ label: "Oma", days: 0 }) })).json();
  const oma = jar();
  const redeem = await send(new URL(inv.link).pathname, oma);
  redeem.status === 302 && oma.header.includes("vh_zugang=") ? ok("Einladungslink eingelöst") : bad(`Einladungslink -> ${redeem.status}`);
  (await send("/raetsel/", oma)).ok ? ok("mit Einladung drin") : bad("mit Einladung nicht drin");
  const list = await (await send("/api/zugang/admin", admin)).json();
  list.invites[0]?.uses === 1 ? ok("Einladung gezählt") : bad("Einladung nicht gezählt");
  (await send(`/api/zugang/admin/invites/${list.invites[0].id}`, admin, { method: "DELETE", body: "{}" })).ok ? ok("Einladung gelöscht") : bad("Einladung löschen");
  (await send("/raetsel/", oma)).status === 401 ? ok("gelöschte Einladung sperrt aus") : bad("gelöschte Einladung gilt noch");
  await send("/api/zugang/admin/code", admin, { method: "PUT", body: JSON.stringify({ code: "neuer code" }) });
  (await send("/spiele/", gast)).status === 401 ? ok("Code geändert: alter Code-Zugang gesperrt") : bad("alter Code gilt noch");
  (await send("/", admin)).ok ? ok("Konto bleibt drin") : bad("Konto ausgesperrt");

  // Gastlinks: Konto mit „invites.create“ erstellt Links (höchstens 7 Tage),
  // Gäste können darüber ein Konto anfragen, freischalten kann nur „users.manage“
  const gg = await send("/api/konto/users", admin, { method: "POST", body: JSON.stringify({ username: "gastgeber", display_name: "Gastgeberin", password: "gastgeber-pw-1", permissions: ["invites.create"] }) });
  const ggId = (await gg.json()).id;
  const host = jar();
  (await send("/api/konto/auth/login", host, { method: "POST", body: JSON.stringify({ username: "gastgeber", password: "gastgeber-pw-1" }) })).ok ? ok("Gastgeberin angemeldet") : bad("Gastgeberin-Anmeldung");
  (await send("/api/zugang/gastlinks", host, { method: "POST", body: JSON.stringify({ label: "zu lang", days: 8 }) })).status === 400 ? ok("Gastlink über 7 Tage abgelehnt") : bad("Gastlink 8 Tage angenommen");
  (await send("/api/zugang/gastlinks", host, { method: "POST", body: JSON.stringify({ label: "ohne Ablauf", days: 0 }) })).status === 400 ? ok("Gastlink ohne Ablauf abgelehnt") : bad("Gastlink ohne Ablauf angenommen");
  (await send("/api/zugang/admin", host)).status === 403 ? ok("Gastgeberin sieht die Zugangsverwaltung nicht") : bad("Gastgeberin sieht Zugangsverwaltung");
  const gl = await (await send("/api/zugang/gastlinks", host, { method: "POST", body: JSON.stringify({ label: "Spieleabend", days: 3 }) })).json();
  const besuch = jar();
  const gr = await send(new URL(gl.link).pathname, besuch);
  const age = Number((gr.headers.get("set-cookie") || "").match(/Max-Age=(\d+)/)?.[1]);
  gr.status === 302 && age > 2.9 * 86400 && age <= 3 * 86400 ? ok("Gastlink eingelöst, Cookie endet mit dem Link") : bad(`Gastlink -> ${gr.status}, Max-Age ${age}`);
  (await send("/quiz/", besuch)).ok ? ok("mit Gastlink drin") : bad("mit Gastlink nicht drin");
  (await send("/api/konto/auth/register", besuch, { method: "POST", body: JSON.stringify({ username: "besuch", display_name: "Besuch", password: "besuch-pw-12" }) })).status === 201 ? ok("über Gastlink Konto angefragt") : bad("Konto-Anfrage über Gastlink");
  const wart = (await (await send("/api/konto/users", admin)).json()).find((u) => u.username === "besuch");
  wart?.pending && /Gastlink von Gastgeberin/.test(wart.via || "") ? ok("Anfrage zeigt den Gastlink") : bad(`Herkunft fehlt: ${wart?.via}`);
  (await send(`/api/konto/users/${wart.id}/approve`, host, { method: "POST", body: "{}" })).status === 403 ? ok("Gastgeberin kann nicht freischalten") : bad("Gastgeberin konnte freischalten");
  const mine = await (await send("/api/zugang/gastlinks", host)).json();
  mine.links.length === 1 && mine.links[0].uses === 1 && mine.maxDays === 7 ? ok("eigene Gastlinks gelistet") : bad("Gastlink-Liste");
  (await send(`/api/zugang/gastlinks/${mine.links[0].id}`, admin, { method: "DELETE", body: "{}" })).status === 404 ? ok("fremde Gastlinks nicht über die Gastlink-Liste löschbar") : bad("fremden Gastlink gelöscht");
  await send(`/api/konto/users/${ggId}`, admin, { method: "PATCH", body: JSON.stringify({ permissions: [] }) });
  (await send("/quiz/", besuch)).status === 401 ? ok("Recht entzogen: Gastlinks gelten nicht mehr") : bad("Gastlink gilt nach Rechteentzug");
  (await send(`/api/konto/users/${wart.id}`, admin, { method: "DELETE", body: "{}" })).ok && (await send(`/api/konto/users/${ggId}`, admin, { method: "DELETE", body: "{}" })).ok ? ok("Testkonten gelöscht") : bad("Testkonten löschen");

  // Standardpasswörter: neue werden abgelehnt, bestehende markiert
  (await send("/api/konto/users", admin, { method: "POST", body: JSON.stringify({ username: "schwach", password: "passwort" }) })).status === 400 ? ok("Standardpasswort beim Anlegen abgelehnt") : bad("Standardpasswort angenommen");
  (await send("/api/konto/auth/password", admin, { method: "POST", body: JSON.stringify({ current: ADMIN_PW, next: "12345678" }) })).status === 400 ? ok("Standardpasswort beim Ändern abgelehnt") : bad("Standardpasswort beim Ändern angenommen");
  (await (await send("/api/konto/auth/me", admin)).json()).user?.weak_pw === false ? ok("starkes Admin-Passwort ohne Warnung") : bad("Warnung trotz starkem Passwort");

  // Feedback: alle im Vereinsheim dürfen schreiben, lesen nur der Admin
  const fbGast = jar();
  await send("/api/zugang/code", fbGast, { method: "POST", body: JSON.stringify({ code: "neuer code" }) });
  (await send("/api/feedback", null, { method: "POST", body: JSON.stringify({ kind: "idee", text: "von draußen" }) })).status === 401 ? ok("Feedback von draußen abgewiesen") : bad("Feedback ohne Zugang angenommen");
  (await send("/api/feedback", fbGast, { method: "POST", body: JSON.stringify({ kind: "idee", text: "Mehr Kniffel-Varianten bitte", page: "/spiele/" }) })).status === 201 ? ok("Feedback mit Zugangscode geschickt") : bad("Feedback schicken");
  (await send("/api/feedback", fbGast)).status === 401 ? ok("Feedback-Liste ohne Konto gesperrt") : bad("Feedback-Liste offen");
  const fbl = await (await send("/api/feedback", admin)).json();
  const fbi = fbl.items?.find((i) => i.text === "Mehr Kniffel-Varianten bitte");
  fbi && fbi.status === "neu" && fbi.page === "/spiele/" ? ok("Admin sieht das Feedback") : bad("Feedback fehlt beim Admin");
  (await send(`/api/feedback/${fbi.id}`, admin, { method: "PATCH", body: JSON.stringify({ status: "erledigt" }) })).ok && (await send(`/api/feedback/${fbi.id}`, admin, { method: "DELETE", body: "{}" })).ok ? ok("Feedback abgehakt und gelöscht") : bad("Feedback abhaken/löschen");

  // Konten-Übersicht nur für den Admin
  const ov = await (await send("/api/konto/overview", admin)).json();
  ov.accounts?.some((a) => a.username === "admin" && a.last_login && a.devices >= 1) ? ok("Konten-Übersicht mit letzter Anmeldung") : bad("Konten-Übersicht");
  (await send("/api/konto/overview", fbGast)).status === 401 ? ok("Übersicht ohne Konto gesperrt") : bad("Übersicht offen");

  // Push: Schlüssel, Gerät an- und abmelden, Themen nur für Admins, nur echte Push-Dienste
  const pk = await (await send("/api/push/key", admin)).json();
  pk.publicKey && pk.publicKey.length === 87 ? ok("Push-Schlüssel erzeugt") : bad("Push-Schlüssel");
  const pk2 = await (await send("/api/push/key", admin)).json();
  pk2.publicKey === pk.publicKey ? ok("Push-Schlüssel bleibt gleich") : bad("Push-Schlüssel wechselt");
  const ua = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const b64u = (b) => Buffer.from(b).toString("base64url");
  const keys = { p256dh: b64u(await crypto.subtle.exportKey("raw", ua.publicKey)), auth: b64u(crypto.getRandomValues(new Uint8Array(16))) };
  (await send("/api/push/subscribe", admin, { method: "POST", body: JSON.stringify({ subscription: { endpoint: "https://evil.example/x", keys } }) })).status === 400 ? ok("fremde Push-Adresse abgelehnt") : bad("fremde Push-Adresse angenommen");
  const ps = await (await send("/api/push/subscribe", admin, { method: "POST", body: JSON.stringify({ subscription: { endpoint: "https://fcm.googleapis.com/fcm/send/rauchtest", keys }, topics: ["konto", "feedback", "quatsch"] }) })).json();
  /^[a-f0-9]{32}$/.test(ps.id || "") && ps.topics.join() === "konto,feedback" ? ok("Admin-Gerät mit Themen angemeldet") : bad(`Push anmelden: ${JSON.stringify(ps)}`);
  const pg = await (await send("/api/push/subscribe", fbGast, { method: "POST", body: JSON.stringify({ subscription: { endpoint: "https://fcm.googleapis.com/fcm/send/gast", keys }, topics: ["konto"] }) })).json();
  pg.id && pg.topics.length === 0 ? ok("Gast bekommt keine Admin-Themen") : bad("Gast mit Admin-Thema");
  (await (await send(`/api/push/status?id=${ps.id}`, admin)).json()).exists ? ok("Push-Status abrufbar") : bad("Push-Status");
  for (const id of [ps.id, pg.id]) await send("/api/push/unsubscribe", admin, { method: "POST", body: JSON.stringify({ id }) });
  !(await (await send(`/api/push/status?id=${ps.id}`, admin)).json()).exists ? ok("Push-Gerät abgemeldet") : bad("Push abmelden");

  // Wortleiter: Weg wird auf dem Server nachgerechnet
  const L = await import("../client-assets/raetsel/js/wortleiter-core.js");
  const heute = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
  const lr = L.tagesRaetsel(heute);
  const lkey = `/api/spiele/scores/leiter${heute.replaceAll("-", "")}`;
  (await send(lkey, admin, { method: "POST", body: JSON.stringify({ name: "x", score: 1, path: [lr.start, lr.ziel] }) })).status === 400 ? ok("Wortleiter: Sprung abgelehnt") : bad("Wortleiter: Sprung angenommen");
  (await send(lkey, admin, { method: "POST", body: JSON.stringify({ name: "x", score: 42, path: L.bestweg(lr.start, lr.ziel) }) })).ok ? ok("Wortleiter: Bestweg eingetragen") : bad("Wortleiter: Bestweg abgelehnt");

  for (const path of ["/", "/spiele/", "/spiele/gruppe/", "/spiele/games/maexchen.html", "/spiele/games/kloetzchen.html", "/raetsel/puzzle.html", "/shared/theme.js", "/shared/look.js", "/quiz/", "/raetsel/", "/konto/", "/tischtennis/", "/tischtennis/rangliste", "/tischtennis/live", "/datenschutz", "/robots.txt", "/manifest.webmanifest", "/sw.js", "/woelfe/"]) {
    const r = await send(path, admin, { redirect: "follow" });
    r.ok ? ok(`GET ${path}`) : bad(`GET ${path} -> ${r.status}`);
  }
  for (const path of ["/api/tischtennis/tournaments", "/api/tischtennis/ranking?sport=tabletennis"]) {
    const r = await send(path, admin);
    r.ok ? ok(`GET ${path}`) : bad(`GET ${path} -> ${r.status}`);
  }

  // Mäxchen online: Raum eröffnen, mitspielen, Computer dazu, starten, ein paar Züge
  const r = await send("/api/spiele/party", admin, { method: "POST", body: JSON.stringify({ game: "maexchen" }) });
  const room = await r.json();
  room.ok ? ok(`Raum ${room.roomCode} eröffnet`) : bad("Raum eröffnen");
  const anna = client(room.roomCode), ben = client(room.roomCode);
  await Promise.all([anna.open, ben.open]);
  const j1 = await anna.emit("join", { name: "Anna", hostKey: room.hostKey });
  const j2 = await ben.emit("join", { name: "Ben" });
  j1.ok && j1.host && j2.ok && !j2.host ? ok("Beitreten (Anna leitet)") : bad("Beitreten");
  (await ben.emit("start")).ok ? bad("Ben darf nicht starten") : ok("nur die Spielleitung startet");
  (await anna.emit("addBot")).ok ? ok("Computer dazugeholt") : bad("Computer dazuholen");
  (await anna.emit("start")).ok ? ok("Spiel gestartet") : bad("Spiel starten");
  await sleep(300);
  let moves = 0;
  for (let i = 0; i < 40 && moves < 6; i++) {
    const s = anna.state;
    if (!s || s.phase !== "PLAYING") break;
    const me = [anna, ben].find((c) => c.state?.me?.id === s.mx.cur);
    if (me && s.mx.step === "decide") { await me.emit("mx", { action: s.mx.prev ? "reveal" : "roll" }); moves++; }
    else if (me && s.mx.step === "rolled") { const st = me.state; const min = st.mx.prev ? st.mx.ladder.findIndex((x) => x.v === st.mx.prev.value) + 1 : 0; await me.emit("mx", { action: "say", value: st.mx.ladder[min].v }); moves++; }
    await sleep(500);
  }
  moves >= 3 ? ok(`${moves} Mäxchen-Züge gespielt`) : bad("Mäxchen-Züge");
  // Spieleabend: Spiel wechseln
  await anna.emit("restart");
  const sw = await anna.emit("switchGame", { game: "kniffel" });
  await sleep(300);
  sw.ok && anna.state.game === "kniffel" && !anna.state.players.some((p) => p.bot) ? ok("Spiel gewechselt, Computer entfernt") : bad("Spiel wechseln");
  // Kniffel pausieren und an anderem Tag fortsetzen
  const knZug = async (cs) => {
    const s = cs[0].state;
    const me = cs.find((c) => c.state?.me?.id === s.kn.current);
    await me.emit("roll");
    await sleep(150);
    const free = me.state.cats.find((c) => me.state.kn.sheets[me.state.me.id]?.[c.key] == null);
    await me.emit("score", { key: free.key });
    await sleep(200);
  };
  (await anna.emit("start")).ok ? ok("Kniffel gestartet") : bad("Kniffel starten");
  await sleep(300);
  for (let i = 0; i < 3; i++) await knZug([anna, ben]);
  (await ben.emit("pause")).ok ? bad("Ben durfte pausieren") : ok("nur die Spielleitung pausiert");
  const pz = await anna.emit("pause");
  await sleep(300);
  const pcode = anna.state.pausedCode;
  pz.ok && anna.state.phase === "PAUSED" && /^K[A-Z0-9]{5}$/.test(pcode || "") ? ok(`Kniffel pausiert (${pcode})`) : bad("Kniffel pausieren");
  const annaToken = j1.token;
  const vorher = JSON.stringify(anna.state.kn.sheets);
  anna.ws.close(); ben.ws.close();
  const info = await (await send(`/api/spiele/party/pause/${pcode}`, admin)).json();
  info.exists && info.names.length === 2 ? ok("pausierter Stand abrufbar") : bad("pausierter Stand fehlt");
  const rs = await (await send("/api/spiele/party/resume", admin, { method: "POST", body: JSON.stringify({ code: pcode }) })).json();
  rs.ok && rs.hostKey && rs.roomCode !== room.roomCode && rs.seats.every((x) => x.away) ? ok("fortgesetzt in neuem Raum") : bad("Fortsetzen");
  const anna2 = client(rs.roomCode), ben2 = client(rs.roomCode);
  await Promise.all([anna2.open, ben2.open]);
  const ja = await anna2.emit("join", { token: annaToken, hostKey: rs.hostKey });
  await sleep(200);
  ja.ok && anna2.state.phase === "RESUME" && JSON.stringify(anna2.state.kn.sheets) === vorher ? ok("Platz per Gerät wieder eingenommen, Zettel unverändert") : bad("Platz einnehmen");
  const rs2 = await (await send("/api/spiele/party/resume", admin, { method: "POST", body: JSON.stringify({ code: pcode }) })).json();
  rs2.running && rs2.roomCode === rs.roomCode && rs2.seats.some((x) => x.name === "Anna" && !x.away) ? ok("zweites Fortsetzen führt in denselben Raum") : bad("doppelter Raum");
  (await anna2.emit("resumeGo")).ok ? ok("weiter ohne Ben") : bad("weiterspielen");
  await sleep(200);
  for (let i = 0; i < 2; i++) await knZug([anna2]);
  anna2.state.kn.current === anna2.state.me.id ? ok("fehlender Ben wird übersprungen") : bad("Ben nicht übersprungen");
  // Gast-Platz per Namen: nur mit Erlaubnis der Spielleitung
  const jbAsk = await ben2.emit("join", { name: "ben" });
  await sleep(200);
  const claim = anna2.state.claims?.[0];
  jbAsk.ok && jbAsk.pending && claim?.seat === "Ben" ? ok("Ben fragt per Namen an, die Spielleitung sieht die Anfrage") : bad("Platz-Anfrage fehlt");
  (await ben2.emit("roll")).ok ? bad("Ben spielt ohne Erlaubnis") : ok("vor der Erlaubnis kein Zugriff");
  (await anna2.emit("claimAnswer", { id: claim?.id, ok: true })).ok ? ok("Spielleitung erlaubt") : bad("Erlauben");
  await sleep(200);
  const granted = ben2.evts?.find((m) => m.event === "claim")?.payload;
  const jb = await ben2.emit("join", { token: granted?.token });
  await sleep(200);
  jb.ok && granted?.ok && !anna2.state.players.find((p) => p.name === "Ben").away ? ok("Ben steigt per Namen wieder ein") : bad("Ben wieder einsteigen");
  anna2.ws.close(); ben2.ws.close();

  // Teamspiele: Agentenrunde mit 4 Personen – Hinweis geben, Karte markieren und aufdecken
  const ag = await (await send("/api/spiele/party", admin, { method: "POST", body: JSON.stringify({ game: "agent" }) })).json();
  const four = ["Anna", "Ben", "Clara", "Dieter"].map(() => client(ag.roomCode));
  await Promise.all(four.map((c) => c.open));
  for (const [i, c] of four.entries()) await c.emit("join", { name: ["Anna", "Ben", "Clara", "Dieter"][i], hostKey: i === 0 ? ag.hostKey : undefined });
  await sleep(200);
  const teams = four[0].state.teams;
  [0, 1].every((t) => Object.values(teams).filter((x) => x === t).length === 2) ? ok("Agentenrunde: zwei Teams à 2") : bad("Teams nicht ausgeglichen");
  (await four[0].emit("start")).ok ? ok("Agentenrunde gestartet") : bad("Agentenrunde starten");
  await sleep(300);
  const st0 = four[0].state.ag;
  const spyC = four.find((c) => c.state.me.id === st0.spy[st0.turn]);
  const guessC = four.find((c) => c.state.me.team === st0.turn && c !== spyC);
  spyC.state.ag.cards.every((c) => c.k != null) && guessC.state.ag.cards.every((c) => c.k == null) ? ok("nur der Funker sieht die Geheimkarte") : bad("Geheimkarte sichtbar");
  (await spyC.emit("clue", { word: spyC.state.ag.cards[0].w, n: 1 })).ok ? bad("Wort vom Feld als Hinweis erlaubt") : ok("Wort vom Feld als Hinweis abgelehnt");
  (await spyC.emit("clue", { word: "Quatsch", n: 1 })).ok ? ok("Hinweis gegeben") : bad("Hinweis geben");
  await sleep(200);
  const own = spyC.state.ag.cards.findIndex((c) => c.k === st0.turn);
  const t1 = await guessC.emit("tap", { index: own });
  const t2 = await guessC.emit("tap", { index: own });
  t1.marked === own && t2.revealed === st0.turn ? ok("Karte markiert und aufgedeckt") : bad(`Aufdecken: ${JSON.stringify([t1, t2])}`);
  four.forEach((c) => c.ws.close());

  // Erklärbär: Runde starten, erraten, verbotenes Wort melden
  const ex = await (await send("/api/spiele/party", admin, { method: "POST", body: JSON.stringify({ game: "explain" }) })).json();
  const ex4 = [0, 1, 2, 3].map(() => client(ex.roomCode));
  await Promise.all(ex4.map((c) => c.open));
  for (const [i, c] of ex4.entries()) await c.emit("join", { name: "P" + i, hostKey: i === 0 ? ex.hostKey : undefined });
  await ex4[0].emit("start");
  await sleep(300);
  const e0 = ex4[0].state.ex;
  const expl = ex4.find((c) => c.state.me.id === e0.explainer);
  const opp = ex4.find((c) => c.state.me.team === 1 - e0.team);
  (await expl.emit("go")).ok ? ok("Erklärbär-Runde gestartet") : bad("Erklärbär starten");
  await sleep(200);
  const card = expl.state.ex.card;
  card && opp.state.ex.card?.t === card.t && !ex4.find((c) => c.state.me.team === e0.team && c !== expl).state.ex.card ? ok("Karte nur für Erklärer und Gegenteam") : bad("Karte falsch sichtbar");
  await expl.emit("mark", { result: "ok", pos: expl.state.ex.pos });
  await sleep(150);
  await opp.emit("mark", { result: "buzz", pos: opp.state.ex.pos });
  await sleep(200);
  expl.state.ex.scores[e0.team] === 0 && expl.state.ex.log.length === 2 ? ok("Erraten und „Verboten!“ gezählt") : bad(`Erklärbär-Punkte ${JSON.stringify(expl.state.ex.scores)}`);
  ex4.forEach((c) => c.ws.close());

  // Ohne Fernseher: Kniffel, Anna eröffnet, spielt mit und leitet – dann verlässt sie die Gruppe
  const knr = await (await send("/api/spiele/party", admin, { method: "POST", body: JSON.stringify({ game: "kniffel" }) })).json();
  const k3 = [0, 1, 2].map(() => client(knr.roomCode));
  await Promise.all(k3.map((c) => c.open));
  for (const [i, c] of k3.entries()) await c.emit("join", { name: ["Anna", "Ben", "Clara"][i], hostKey: i === 0 ? knr.hostKey : undefined });
  await sleep(200);
  k3[1].state.selfHost && k3[1].state.hostPlayer === k3[0].state.me.id ? ok("Kniffel ohne Fernseher: Anna spielt mit und leitet") : bad("Kniffel selbst leiten");
  (await k3[0].emit("start")).ok ? ok("Kniffel vom Handy gestartet") : bad("Kniffel starten");
  await sleep(200);
  const curC = k3.find((c) => c.state.me.id === c.state.kn.current);
  await curC.emit("roll");
  await sleep(150);
  (await curC.emit("score", { key: "chance" })).ok ? ok("Zug am Handy eingetragen") : bad("Kniffel eintragen");
  await sleep(200);
  (await k3[1].emit("next")).ok ? bad("Mitspieler darf Spielleitung spielen") : ok("nur die Spielleitung überspringt");
  (await k3[0].emit("leave")).ok ? ok("Gruppe verlassen") : bad("Verlassen");
  await sleep(300);
  const heir = k3.slice(1).find((c) => c.state.me.host);
  heir && heir.events?.includes("host") && !k3[1].state.players.some((p) => p.name === "Anna") ? ok(`Spielleitung an ${heir.state.me.name} übergeben`) : bad("Übergabe der Spielleitung");
  k3[1].state.phase === "PLAYING" && k3[1].state.players.length === 2 ? ok("Kniffel läuft zu zweit weiter") : bad(`Kniffel nach dem Verlassen: ${k3[1].state.phase}`);
  (await heir.emit("next")).ok ? ok("neue Spielleitung kann Zug überspringen") : bad("neue Spielleitung");
  k3.forEach((c) => c.ws.close());

  // Wer würde eher ohne Fernseher: Frage und Ergebnis kommen aufs Handy
  const wr = await (await send("/api/spiele/party", admin, { method: "POST", body: JSON.stringify({ game: "wwe" }) })).json();
  const w2 = [0, 1].map(() => client(wr.roomCode));
  await Promise.all(w2.map((c) => c.open));
  for (const [i, c] of w2.entries()) await c.emit("join", { name: ["Anna", "Ben"][i], hostKey: i === 0 ? wr.hostKey : undefined });
  await w2[0].emit("start");
  await sleep(200);
  w2[1].state.question ? ok("Frage auf dem Handy") : bad("Frage fehlt");
  for (const c of w2) await c.emit("vote", { targetId: w2[1].state.me.id });
  await sleep(300);
  w2[1].state.phase === "RESULT" && w2[1].state.result.winners[0] === "Ben" ? ok("Auflösung auf dem Handy") : bad(`Auflösung: ${w2[1].state.phase}`);
  (await w2[0].emit("next")).ok && (await sleep(200), w2[1].state.round === 2) ? ok("Spielleitung startet die nächste Frage am Handy") : bad("nächste Frage");
  w2.forEach((c) => c.ws.close());

  // Aussehen am Konto
  const pr = await send("/api/konto/prefs", admin, { method: "PUT", body: JSON.stringify({ look: { theme: "nacht", size: "l", font: "unsinn" } }) });
  const me = await (await send("/api/konto/auth/me", admin)).json();
  pr.ok && me.user.prefs?.look?.theme === "nacht" && me.user.prefs.look.font === "play" ? ok("Aussehen am Konto gespeichert") : bad("Aussehen speichern");
  (await send("/api/konto/prefs", null, { method: "PUT", body: JSON.stringify({ look: {} }) })).status === 401 ? ok("Aussehen ohne Zugang gesperrt") : bad("Aussehen ohne Zugang");

  // Angemeldet bleiben: 90 Tage statt 12 Stunden, „überall abmelden“ beendet alle Sitzungen
  const maxAge = (r) => Number((r.headers.getSetCookie().find((c) => c.startsWith("sid=")) || "").match(/Max-Age=(\d+)/)?.[1]);
  const kurz = jar(), lang = jar();
  const rk = await send("/api/konto/auth/login", kurz, { method: "POST", body: JSON.stringify({ username: "admin", password: ADMIN_PW }) });
  const rl = await send("/api/konto/auth/login", lang, { method: "POST", body: JSON.stringify({ username: "admin", password: ADMIN_PW, remember: true }) });
  maxAge(rk) === 12 * 3600 && maxAge(rl) === 90 * 86400 ? ok("Anmeldung: 12 Stunden bzw. 90 Tage mit „Angemeldet bleiben“") : bad(`Anmeldedauer ${maxAge(rk)} / ${maxAge(rl)}`);
  const ml = await (await send("/api/konto/auth/me", lang)).json();
  ml.user?.keep === true ? ok("„Angemeldet bleiben“ wird angezeigt") : bad("keep fehlt in /auth/me");
  await send("/api/konto/auth/logout-all", lang, { method: "POST", body: "{}" });
  (await (await send("/api/konto/auth/me", kurz)).json()).user === null ? ok("überall abgemeldet") : bad("andere Sitzung lebt noch");
  r0 = await send("/api/konto/auth/login", admin, { method: "POST", body: JSON.stringify({ username: "admin", password: ADMIN_PW }) });

  // Turnier-Gastlink: nur dieses Turnier, nur ansehen und tippen
  // Auslosung mit Vorschau (Update 34)
  {
    const dt = (await (await send("/api/tischtennis/tournaments", admin, { method: "POST", body: JSON.stringify({ name: "Losturnier", format: "ko", best_of: 1, sport: "tabletennis" }) })).json()).id;
    for (const n of ["Anna", "Ben", "Clara", "David", "Emil"]) await send(`/api/tischtennis/tournaments/${dt}/players`, admin, { method: "POST", body: JSON.stringify({ name: n }) });
    const pv = await (await send(`/api/tischtennis/tournaments/${dt}/draw-preview`, admin, { method: "POST", body: "{}" })).json();
    pv.kind === "ko" && pv.pairs.length === 4 && pv.order.length === 5 ? ok("Auslosung: Vorschau") : bad(`Vorschau ${JSON.stringify(pv)}`);
    const still = await (await send(`/api/tischtennis/tournaments/${dt}`, admin)).json();
    still.tournament.status === "draft" && !still.matches.length ? ok("Auslosung: Vorschau speichert nichts") : bad("Vorschau hat gespeichert");
    (await send(`/api/tischtennis/tournaments/${dt}/start`, admin, { method: "POST", body: JSON.stringify({ order: pv.order.slice(1) }) })).status === 409 ? ok("Auslosung: veraltete Vorschau abgewiesen") : bad("veraltete Vorschau angenommen");
    (await send(`/api/tischtennis/tournaments/${dt}/start`, admin, { method: "POST", body: JSON.stringify({ order: pv.order }) })).ok ? ok("Auslosung: mit Vorschau gestartet") : bad("Start mit Vorschau");
    const run = await (await send(`/api/tischtennis/tournaments/${dt}`, admin)).json();
    const r1 = run.matches.filter((x) => x.phase === "ko" && x.round === 1).sort((a, b) => a.position - b.position).map((x) => [x.player1_id, x.player2_id]);
    JSON.stringify(r1) === JSON.stringify(pv.pairs) ? ok("Auslosung: Baum wie in der Vorschau") : bad(`Baum ${JSON.stringify(r1)} ≠ ${JSON.stringify(pv.pairs)}`);
    const at = run.tournament.draw_show_at;
    at > 0 ? ok("Auslosung: Show für die Liveansicht vorgemerkt") : bad("draw_show_at fehlt");
    await new Promise((r) => setTimeout(r, 5));
    (await send(`/api/tischtennis/tournaments/${dt}/draw-show`, admin, { method: "POST", body: "{}" })).ok &&
    (await (await send(`/api/tischtennis/tournaments/${dt}`, admin)).json()).tournament.draw_show_at > at ? ok("Auslosung: nochmal zeigen") : bad("nochmal zeigen");
    (await send(`/api/tischtennis/tournaments/${dt}/draw-preview`, admin, { method: "POST", body: "{}" })).status === 409 ? ok("Auslosung: keine Vorschau nach dem Start") : bad("Vorschau nach Start");
  }

  const tid = (await (await send("/api/tischtennis/tournaments", admin, { method: "POST", body: JSON.stringify({ name: "Hallenturnier", format: "league", best_of: 3, sport: "tabletennis" }) })).json()).id;
  for (const n of ["Anna", "Ben"]) await send(`/api/tischtennis/tournaments/${tid}/players`, admin, { method: "POST", body: JSON.stringify({ name: n }) });
  await send(`/api/tischtennis/tournaments/${tid}/start`, admin, { method: "POST", body: "{}" });
  const vl = await (await send(`/api/tischtennis/tournaments/${tid}/visitor-link`, admin, { method: "POST", body: "{}" })).json();
  const zuschauer = jar();
  const in1 = await send(vl.path, zuschauer);
  in1.status === 302 && zuschauer.header.includes("vh_gast=") ? ok("Gastlink öffnet das Turnier") : bad(`Gastlink -> ${in1.status}`);
  const tp = await send("/tischtennis/", zuschauer, { headers: { accept: "text/html" } });
  const tpHtml = await tp.text();
  tp.ok && tpHtml.includes("vh-guest") && !tpHtml.includes('href="/quiz/"') ? ok("Gast sieht die Turnierseite ohne Menü") : bad(`Gast-Turnierseite -> ${tp.status}`);
  (await send(`/api/tischtennis/tournaments/${tid}`, zuschauer)).ok ? ok("Gast liest Turnierdaten") : bad("Gast Turnierdaten");
  (await send("/spiele/", zuschauer)).status === 401 ? ok("Gast kommt nicht in andere Bereiche") : bad("Gast in anderen Bereichen");
  (await send("/api/tischtennis/ranking?sport=tabletennis", zuschauer)).status === 403 ? ok("Gast ohne Vereinsrangliste") : bad("Gast Rangliste");
  await send(`/api/tischtennis/tournaments/${tid}/visitor-link`, admin, { method: "POST", body: JSON.stringify({ days: 0 }) });
  (await send("/tischtennis/", zuschauer)).status === 401 ? ok("beendeter Gastzugang sperrt aus") : bad("Gastzugang gilt nach dem Beenden noch");
} catch (e) {
  bad(e.message);
} finally {
  dev.kill("SIGTERM");
  await sleep(500);
  try { rmSync(persist, { recursive: true, force: true }); } catch {}
}
console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen.` : "\nAlles grün.");
process.exit(failed ? 1 : 0);
