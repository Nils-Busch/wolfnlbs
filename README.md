# Vereinsheim

Eine private Seite für Freunde und Familie mit Party- und Spiele-Apps:

- **WoWölfe** – Werwolf-Rollenspiel, jeder mit eigenem Handy. Mit Rollen-Vorlagen
  (Einsteiger, Klassisch, Liebesdrama, Chaos) und einer **Erzähleransicht**: Wer „Ich leite nur“
  ankreuzt, sieht Vorlesetexte für jede Phase, alle Rollen (verdeckbar) und was nachts passiert.
- **Party-Quiz** – Fragen auf dem Fernseher, Antworten am Handy; Quizze pflegt man mit Konto
- **Spielegalerie** – kleine Spiele für zwischendurch: Solo-Highscores (neu: **Superhirn**, **Steckhalma** und **Patience**), **Mäxchen** am Tisch, Duelle zu zweit (auch **gegen den Computer**, inkl. **Gomoku**), Gruppenspiele mit Handys – neu die Teamspiele **Agentenrunde** und **Erklärbär**
- **Tagesrätsel** – jeden Tag neu: **Wordle**, **Städteraten**, **Connections**, **Nonogramm**, **Sudoku**, **Wortleiter** und **Kronen**, dazu eine **ewige Bestenliste**
- **Turniere** – **Tischtennis oder Fußball**: Gruppen-/KO-Modus, **Gastlink mit QR-Code** für Zuschauer, **Liveansicht für den Bildschirm**
- **Konten** – ein gemeinsames Login für alles; neue Konten muss der Admin freischalten
- **Aussehen** – fünf Farbthemen (auch dunkel), Schrift, Schriftgröße und Animationen, gespeichert am Konto
- **Geschlossene Gesellschaft** – nur mit Zugangscode, Einladungslink oder Konto erreichbar (siehe unten)

Technisch ist alles **ein einziges Cloudflare-Projekt** (ein Worker + eine
Konfigurationsdatei) und läuft im kostenlosen Cloudflare-Plan.

## Projektstruktur

```
client-assets/          Alles, was der Browser direkt lädt (HTML/CSS/JS)
  shared/                  Gemeinsames Design, Konto-Link oben rechts, QR-Code-Bibliothek
  index.html, hub.css/js   Die Startseite
  konto/                   Anmelden, Registrieren, Freischalten & Rechte
  quiz/                    Quiz-Übersicht + Editor, Bildschirm (screen), Handy (play)
  spiele/                  Spielegalerie (inkl. games/wordle.html), js/ai.js = Computergegner
  raetsel/                 Tagesrätsel: Übersicht, Städteraten, Connections, Nonogramm, Sudoku, Wortleiter, Kronen, ewige Bestenliste; Puzzle (Spielegalerie)
  spiele/gruppe/           Gruppenspiele mit Handys (Wer würde eher, Stadt-Land-Fluss, Kniffel, Mäxchen online, Montagsmaler, Agentenrunde, Erklärbär)
  tischtennis/             Turniere (Tischtennis + Fußball): Besucheransicht, Turnierleitung, Liveansicht
  woelfe/                  Gebaute Werwolf-Oberfläche (entsteht automatisch beim Deploy)
clients/woelfe-src/     Quellcode der Werwolf-Oberfläche (React), wird vorm Deploy gebaut
worker/src/             Der Cloudflare Worker
  konto/                   Gemeinsame Konten (Registrierung, Login, Rechte)
  zugang/                  Eingangstor: Zugangscode, Einladungslinks, Zugangs-Cookie
  quiz/                    Quiz-Speicher (D1) + Live-Quiz-Raum (Durable Object)
  spiele/                  Bestenlisten, Duelle, Wordle (+ Wortliste)
  tischtennis/, woelfe/    Turnier- und Werwolf-Logik
  index.js                 Verteilt Anfragen an die Bereiche
wrangler.jsonc          Die komplette Cloudflare-Konfiguration
```

## Konten & Rechte

- **Registrieren:** Oben rechts auf „Anmelden“ → „Registrieren“. Das neue Konto
  wartet danach auf Freischaltung und kann sich erst dann anmelden.
- **Freischalten:** Wer das Recht „Konten freischalten & Rechte vergeben“ hat, sieht
  oben rechts eine Zahl mit wartenden Anfragen. Unter **Konto → Konten & Rechte**
  lassen sich Anfragen freischalten (mit Rechten) oder ablehnen.
- **Rechte** werden pro Person vergeben:

  | Bereich | Recht | Bedeutung |
  |---|---|---|
  | Konten | Konten freischalten & Rechte vergeben | Admin |
  | Zugang | Gastlinks erstellen (höchstens 7 Tage) | für Leute, die selbst Gäste einladen |
  | Quiz | Eigene Quizze erstellen & bearbeiten | Standard für neue Leute |
  | Quiz | Alle Quizze bearbeiten & löschen | Moderation |
  | Turniere | Turniere anlegen / Teilnehmer verwalten / Ergebnisse eintragen | wie bisher |

- **Angemeldet bleiben:** Beim Anmelden ist das Häkchen gesetzt. Dann hält die Anmeldung 90 Tage
  und verlängert sich jedes Mal, wenn man die Seite öffnet – wer regelmäßig vorbeischaut, muss sich
  nicht mehr neu anmelden. Ohne Häkchen (z. B. an fremden Geräten) endet sie nach 12 Stunden.
  Beide Werte stehen in `wrangler.jsonc` (`KEEP_DAYS`, `SESSION_HOURS`).
- **Passwörter:** mindestens 8 Zeichen. Standard- und Allerweltspasswörter (`admin`, `passwort`,
  `12345678`, der eigene Benutzername …) werden beim Registrieren, Anlegen und Ändern abgelehnt.
  Wer sich noch mit so einem alten Passwort anmeldet, sieht auf der Konto-Seite eine rote Warnung,
  bis es geändert ist. Ein Test (`tests/geheimnisse.test.js`) schlägt an, sobald in
  `wrangler.jsonc` ein Eintrag wie `PASSWORD`, `SECRET` oder `TOKEN` auftaucht.
- **Benachrichtigungen (Web-Push):** ohne fremden Dienst – `worker/src/push.js` verschlüsselt
  nach RFC 8291 (aes128gcm) und meldet sich mit VAPID (RFC 8292) beim Push-Dienst des Browsers.
  Der VAPID-Schlüssel entsteht beim ersten Aufruf und liegt in D1 (`push_settings`), nichts im
  Repo, nichts bei Cloudflare einzustellen. Abos in `push_subs` (eins pro Gerät, nur an echte
  Push-Dienste: Google, Mozilla, Apple, Microsoft). Einschalten unter **Konto → Benachrichtigungen**
  oder direkt bei Kniffel; Browser-Teil `shared/push.js`, Anzeige im Service Worker.
  - **Kniffel:** „Du bist dran!“, wenn man an der Reihe ist und die Seite gerade nicht offen hat;
    „Kniffel geht weiter“ an alle vom Tisch, wenn jemand ein pausiertes Spiel fortsetzt.
  - **Admin:** „Neue Konto-Anfrage“ und „Neues Feedback“ (einzeln wählbar, nur mit
    `users.manage`).
  - **iPhone/iPad:** nur, wenn das Vereinsheim zum Home-Bildschirm hinzugefügt wurde.
  - API `/api/push`: `key`, `subscribe`, `unsubscribe`, `status`, `test` (Probe-Nachricht).
- **Feedback:** „Feedback geben“ steht unten auf jeder normalen Seite (`/feedback/`). Alle im
  Vereinsheim können Ideen, Fehler oder Lob schicken (höchstens 5 in 10 Minuten pro Gerät).
  Lesen, abhaken und löschen kann nur, wer Konten verwaltet: **Konto → Feedback**, neue
  Rückmeldungen zählen im roten Abzeichen oben rechts mit. Erledigtes verschwindet nach 180 Tagen.
  Gespeichert werden Art, Text, Herkunftsseite und Name bzw. Konto, keine IP (`worker/src/feedback.js`).
- **Übersicht aller Konten:** **Konto → Übersicht** (nur mit „Konten freischalten & Rechte
  vergeben“) zeigt pro Konto Status, zuletzt aktiv, letzte Anmeldung, angemeldete Geräte,
  Rechte, Tagesrätsel (Tage, Punkte, Spiele), Quizze, Gastlinks/Einladungen und Feedback,
  sortierbar; aufklappen zeigt die Details. „Zuletzt aktiv“ wird höchstens alle 10 Minuten
  gespeichert (`users.last_seen`), die letzte Anmeldung beim Einloggen (`users.last_login`).
- **Auf allen Geräten abmelden:** unter **Konto → Mein Konto**, z. B. wenn ein Handy verloren ging.
- Ohne besondere Rechte kann man sich anmelden und **freigegebene Quizze starten**.
- **Mitspielen** bei Quiz, Werwolf und Spielen geht immer **ohne Konto**.
- Bestehende Konten aus dem Tischtennis-Turnier funktionieren unverändert weiter;
  wer dort Benutzer verwalten durfte, bekommt automatisch auch die Quiz-Rechte.

### Erster Admin-Zugang (nur bei einer ganz neuen Datenbank)

Gibt es noch gar kein Konto, legt der Server beim ersten Aufruf `admin` mit einem
Zufallspasswort an und schreibt es **einmalig** in die Cloudflare-Logs (Dashboard →
Worker → Logs, Zeile „Erster Admin angelegt …“). Alternativ vorher im Dashboard unter
**Worker → Einstellungen → Variablen und Geheimnisse** ein **Secret** namens
`ADMIN_PASSWORD` anlegen. **Passwörter nie in `wrangler.jsonc` schreiben** – die
Datei ist auf GitHub öffentlich lesbar.

## Party-Quiz

1. Mit Konto auf **Quiz** → „Neues Quiz erstellen“: Fragen mit 2–4 Antworten, die
   richtige markieren, Zeit pro Frage wählen. Optional „Für alle freigeben“.
2. Auf dem Fernseher/Beamer anmelden, beim Quiz **▶ Starten** klicken. Der Bildschirm
   zeigt einen 4-stelligen Code und einen **QR-Code**.
3. Alle anderen scannen den QR-Code oder gehen auf `…/quiz` und geben den Code ein.
4. Weiter geht's mit dem Knopf unten rechts (oder Leertaste/Pfeil rechts). Eine Frage
   löst sich automatisch auf, wenn alle geantwortet haben oder die Zeit um ist.
   Richtige Antworten geben 500–1000 Punkte, je schneller desto mehr.

Die richtige Antwort wird erst bei der Auflösung an die Handys geschickt. Der
Bildschirm lässt sich nur in dem Browser steuern, in dem das Quiz gestartet wurde.
Wer sein Handy neu lädt, landet wieder auf seinem Platz.

## Spielegalerie: Computergegner, Mäxchen, Einzelspiele

- **Gegen den Computer** (Tic-Tac-Toe, Vier gewinnt, Reversi, Käsekästchen, Gomoku) in
  drei Stufen: Leicht, Mittel, Schwer. Läuft komplett im Browser (`client-assets/spiele/js/ai.js`).
- **Mäxchen**: 2–6 Plätze an einem Handy, Menschen und Computer gemischt. Würfel heimlich
  unter dem Becher anschauen, ansagen, bluffen; wer auffliegt, verliert einen Deckel.
- **Gomoku**: fünf in einer Reihe auf 15 × 15, auch online per Raumcode.
- **Klötzchen**: Blöcke auf ein 8 × 8-Feld ziehen, volle Reihen und Spalten verschwinden.
  Mehrere Reihen auf einmal bringen mehr (80, 240, 480 …), Abräumen in Folge baut eine Kombo
  auf (×2, ×3 …), ein leeres Feld gibt 300 extra. Vorbei, wenn keiner der drei Blöcke passt.
  Ein angefangenes Spiel bleibt nach dem Neuladen erhalten. Bestenliste wie bei den anderen Solo-Spielen.
- **Superhirn**: vier versteckte Farben aus sechs (doppelte erlaubt) in höchstens zehn Versuchen;
  schwarze Stifte = richtige Stelle, weiße = richtige Farbe. Bestenliste nach Versuchen, dann Zeit.
- **Steckhalma**: englisches Brett mit 33 Löchern, Stifte überspringen, bis einer übrig ist
  (am besten in der Mitte). Rückgängig geht. Bestenliste nach Reststiften, dann Zeit.
- **Patience**: Klondike mit einer Karte pro Zug. Antippen legt eine Karte dorthin, wo sie passt,
  Ziehen geht auch; zum Schluss legt sich der Rest von selbst ab. Bestenliste nach Zeit.
  Die Regeln der drei Spiele liegen ohne Bildschirm in `spiele/js/solo-regeln.js` (getestet).
- **Gruppenspiele** (`/spiele/gruppe/`): **Alle Spiele gehen nur mit Handys.** Wer den Raum
  eröffnet („Raum eröffnen & mitspielen“), spielt selbst mit und leitet das Spiel am Handy; die
  anderen treten per Code oder QR-Code bei – ohne Konto. Die Handys zeigen alles, was sonst der
  Fernseher zeigt (Kniffel: Würfel der anderen live, Rangliste und „Block aller“; Wer würde eher:
  Frage, Abstimmungsstand, Auflösung mit Balken; Stadt-Land-Fluss: Abgabestand, Prüfung,
  Rangliste nach jeder Runde). Wenn das Spiel auf die Spielleitung wartet, hat sie einen großen
  Knopf („Nächste Frage“, „Punkte vergeben“ …), alle anderen sehen, auf wen gewartet wird.
  - **Fernseher optional:** „Zusätzlich auf einem Fernseher zeigen“ im Warteraum, oder beim
    Eröffnen „Nur als Bildschirm“ – dann leitet der Fernseher und spielt nicht mit (wie früher).
  - **Gruppe verlassen:** „Verlassen“ oben rechts am Handy – jederzeit, auch mitten im Spiel. Das Spiel
    läuft ohne die Person weiter. Geht die Spielleitung, übernimmt automatisch die nächste Person
    (👑, klappt auch nach dem Neuladen).
  - **Wer würde eher …?** – 60 eingebaute Fragen, Abstimmung am Handy, Auflösung mit Balken,
    am Ende die „Titel des Abends“.
  - **Stadt-Land-Fluss** – Buchstabe wird gewürfelt, Kategorien frei wählbar (18 zur Auswahl).
    „Stopp!“ verkürzt auf 10 Sekunden. Antworten mit falschem Anfangsbuchstaben zählen
    automatisch nicht, Unsinn wird am Handy angezweifelt (ab der Hälfte der Stimmen ungültig).
    Punkte: 20 als Einzige, 10 eigene Idee, 5 doppelt.
  - **Gerade offen** – Gruppenspiel-Räume (inkl. Kniffel), in denen jemand verbunden ist, erscheinen
    für alle mit Zugang auf der Startseite (Tafelzeile), in der Spielegalerie und auf der
    Gruppenspiele-Startseite; dazu ein grüner Punkt am Reiter „Spielegalerie“. Die Räume tragen sich
    selbst in die D1-Tabelle `open_rooms` ein und wieder aus (`worker/src/spiele/openRooms.js`,
    legt sich selbst an), API `GET /api/spiele/party/open`, Anzeige `shared/offen.js` (lädt
    `theme.js` nach). Die Spielleitung kann den Raum im Warteraum ausblenden.
  - **Plätze schützen** (Gruppenspiele, Kniffel, Quiz, WoWölfe, Duelle) – beim Verbinden gibt der
    Worker dem Spielraum die Konto-ID aus dem Anmelde-Cookie mit (`worker/src/konto/roomUser.js`,
    Header `X-VH-Room-User`; ein mitgeschickter Header vom Gerät wird verworfen).
    - **Mit Konto:** gleiches Konto = gleicher Platz, auch vom neuen Gerät. Den Namen eines
      Konto-Platzes kann niemand anderes übernehmen. Pausiertes Kniffel merkt sich die Konto-ID mit.
    - **Gäste:** zurück mit dem Schlüssel im Browser. Wer den Namen eines nicht verbundenen
      Gast-Platzes eintippt, wartet auf „Erlauben“ der Spielleitung; danach gilt nur das neue Gerät.
    - **Duelle:** 60 Sekunden Gnadenfrist (`DUEL_GRACE_MS` in `duelRoom.js`), zurück mit dem
      Platz-Schlüssel des Tabs (auch nach Neuladen) oder demselben Konto. „Zur Lobby“ beendet sofort.
  - **Reaktionen** (alle Gruppenspiele) – runder Knopf unten rechts am Handy: 8 Emojis steigen bei
    allen über den Bildschirm, bei Kniffel und Mäxchen gibt es zusätzlich Schnellsätze („Glückwurf!“,
    „Bin gleich da“ …) als Sprechblase. Kein freier Text; nichts wird gespeichert. Auswahl und Bremse
    (höchstens 6 in 8 Sekunden) stehen oben in `worker/src/spiele/partyExtra.js` (`REACT_EMOJIS`, `REACT_PHRASES`).
  - **Kniffel** – reihum würfelt die Person, die dran ist, am eigenen Handy (bis zu drei Würfe,
    Würfel antippen = festhalten) und trägt in eines der 13 Felder ein. Der Bildschirm zeigt die
    Würfel groß und den Block aller. Bonus 35 ab 63 Punkten oben. „Zug überspringen“ trägt für
    abwesende Personen den besten freien Wert ein. Am Ende zeigen Bildschirm und Handys neben dem
    Treppchen noch einmal den kompletten Block aller (mit Summe oben, Summe unten und Gesamt).
    - **Computer-Gegner:** Nur Admins (Recht „Konten verwalten“) sehen im Kniffel-Warteraum
      „Computer dazuholen“ samt Stufe (Leicht, Mittel, Stark); der Server prüft das Recht über den
      Konto-Header (`admin` in `X-VH-Room-User`). Der Computer würfelt, hält sichtbar fest und
      trägt ein, mit gut einer Sekunde Pause je Schritt; ohne Zuschauer spielt er nicht weiter.
      Beim Pausieren bleibt sein Platz besetzt; beim Spielwechsel fliegt er raus (sonst ließe sich
      die Admin-Sperre über Mäxchen umgehen). Logik in `worker/src/spiele/kniffelBot.js`:
      Erwartungswerte über Würfel-Mehrfachmengen, Stark rechnet beide Würfe voraus (Ø ~232 Punkte,
      unter 5 ms je Entscheidung), Mittel einen (Ø ~226), Leicht hält nur die häufigste Zahl (Ø ~160).
    - **Raum-Lebensdauer:** Kniffel-Räume bleiben 24 Stunden bestehen, auch wenn zwischendurch
      niemand verbunden ist (übrige Gruppenspiele: 1 Stunde leer, höchstens 24 Stunden). Die Werte
      stehen oben in `worker/src/spiele/partyRoom.js` (`KNIFFEL_EMPTY_CLEANUP_MS`, `KNIFFEL_MAX_AGE_MS`).
    - **Pausieren und an einem anderen Tag weiterspielen:** Die Spielleitung tippt „Pause –
      später weiterspielen“. Der Stand landet unter einem Code wie `KMH3V9` in D1
      (`paused_games`, 30 Tage, `worker/src/spiele/pause.js`), alle sehen den Code, und jedes
      Gerät merkt sich das Spiel samt eigenem Platz. Unter **Gruppenspiele → Spiel fortsetzen**
      (oder `/spiele/gruppe/?fortsetzen=KMH3V9`) entsteht ein neuer Raum mit allen Zetteln:
      Auf dem alten Gerät sitzt man sofort wieder auf seinem Platz, sonst tippt man seinen Namen an.
      Wer fehlt, wird übersprungen und kann später einsteigen. Solange der neue Raum lebt, führt
      derselbe Code dorthin. Nach jedem Zug wird der Stand nachgezogen, am Spielende gelöscht.
  - **Mäxchen online** – jede Person am eigenen Handy, auch über die Ferne. Wer den Raum eröffnet,
    spielt selbst mit und leitet das Spiel (Start, Deckelzahl, Entfernen, Zug überspringen).
    Würfel verdeckt, Becher antippen zum heimlichen Schauen, ansagen, glauben oder aufdecken.
    Auf der lokalen Mäxchen-Seite gibt es dafür den Knopf „Online spielen“.
  - **Montagsmaler** – eine Person zeichnet am Handy (Farben, Stiftgrößen, Radierer, Füll-Eimer,
    Rückgängig),
    alle anderen sehen die Zeichnung live und raten. Schnelles Raten bringt mehr Punkte, die
    zeichnende Person bekommt Punkte für jede richtige Antwort, nach der Hälfte der Zeit
    erscheinen Buchstaben als Tipp. Der Füll-Eimer füllt die angetippte Fläche in der gewählten
    Farbe (höchstens 40 Füllungen pro Bild; jedes Gerät füllt selbst). Ein Fernseher ist optional („Zusätzlich auf einem Fernseher zeigen“).
  - **Agentenrunde** (Team Rot gegen Team Blau, ab 4 Personen) – 25 Wörter liegen aus. Je Team
    sieht eine Person (Funker, wechselt jede Partie) am Handy, welche Karten zum eigenen Team
    gehören, und gibt einen Hinweis aus **einem Wort plus Zahl**. Das Team tippt Karten an: einmal
    tippen markiert (alle sehen es), nochmal tippen deckt auf. Wer zuerst alle eigenen Agenten
    findet, gewinnt; wer den Doppelagenten 💣 aufdeckt, verliert sofort. Hinweise, die in einem
    Wort auf dem Feld stecken, lehnt das Spiel ab. Einstellbar: 1–3 Partien, Zeit pro Zug, eigene
    Wörter (bis zu 10 pro Feld gemischt oder nur eigene) und **Frühere Hinweise**: „für alle
    sichtbar“ (Standard) zeigt alle Hinweise der Partie mit den aufgedeckten Karten – am großen
    Bildschirm als Spalte neben dem Feld, am Handy als aufklappbare Liste unter dem Feld; „aus“
    zeigt nur den laufenden Hinweis. Logik in `worker/src/spiele/teamGames.js`.
  - **Erklärbär** (Teams, ab 4 Personen) – reihum erklärt eine Person ihrem Team Begriffe gegen
    die Uhr (45/60/90 Sekunden), ohne die fünf verbotenen Wörter zu sagen. Das andere Team sieht
    die Karte am Handy mit und drückt **„Verboten!“** (−1). Erraten +1, Überspringen 0. Eigene
    Karten im Warteraum: eine pro Zeile, `Begriff: verboten, verboten, …`.
  - **Teams:** Im Warteraum zwei Spalten; jede Person kann wechseln, die Spielleitung verschiebt
    Leute (⇄) oder mischt neu. Im Spieleabend teilt sich das ganze Gewinnerteam Platz 1.
  - Bildschirm und Handys aktualisieren sich per DOM-Abgleich: nur Geändertes wird neu gezeichnet,
    nichts ploppt bei jedem Spielzug neu auf.
  - **Computer bei Mäxchen online:** Im Warteraum „🤖 Computer dazuholen“ (bis zu 6, Stärke
    Leicht/Mittel/Schwer). So geht auch eine Runde allein gegen Computer.
  - **Eigene Montagsmaler-Wörter:** Im Warteraum unter „Eigene Wörter“ (eins pro Zeile), wahlweise
    gemischt, nur eigene oder nur eingebaute. Die anderen sehen die Liste nicht.
  - **Bilder des Abends:** Alle Zeichnungen landen in einer Galerie (Spielende und Siegerehrung),
    jedes Bild lässt sich als PNG speichern.
  - **Spieleabend:** Nach einem Spiel wählt die Spielleitung im selben Raum das nächste – niemand
    muss neu beitreten. Jede Partie bringt Abendpunkte (Platz 1: 10, dann 7, 5, 3, 2, 1).
    „Siegerehrung“ zeigt Gesamtsieg, Titel (Würfelkönig, Bluff-Profi, Picasso des Abends,
    Wortakrobat, Gesprächsthema des Abends, Meisterspion, Plaudertasche) und die Bilder des Abends.
  - **Geräusche am Fernseher:** synthetisch erzeugt (keine Dateien), Knopf 🔊 unten links schaltet sie ab.
  - **Bildschirm bleibt an:** Während der Spiele geht das Handy nicht in den Standby (wo der Browser es kann).
  - Läuft im Durable Object `PartyRoom` (Migration `v3` in wrangler.jsonc).

## Tagesrätsel

Unter `/raetsel/`: Wordle, Städteraten, Connections, Nonogramm, Sudoku, Wortleiter und Kronen, für alle am selben Tag
gleich (deutsche Zeit, neue Rätsel um Mitternacht).

- **Städteraten**: fünf Städte auf der Deutschlandkarte antippen, bis zu 1000 Punkte je
  Stadt nach Entfernung. Dazu „Freies Spiel“ und „Gegen den Computer“.
  Karte: [Natural Earth](https://www.naturalearthdata.com/) (gemeinfrei);
  Städte: [GeoNames](https://www.geonames.org/) (CC BY 4.0). Die Daten in
  `client-assets/raetsel/js/staedte-data.js` sind daraus vereinfacht erzeugt.
- **Nonogramm**: täglich ein 10 × 10-Bild, Bestenliste nach Zeit; im freien Spiel auch
  5 × 5 und 15 × 15.
- **Connections**: 16 Begriffe, vier Gruppen (gelb leicht bis lila knifflig), vier Fehler erlaubt.
  Jeden Tag wird pro Stufe eine Gruppe aus `client-assets/raetsel/js/connections-data.js`
  gezogen (96 Gruppen) – neue Gruppen dort einfach anhängen.
- **Puzzle** (`/raetsel/puzzle.html`, seit Update 32 in der Spielegalerie unter „Allein“, kein
  Tagesrätsel mehr): ein Bild in 12, 24 oder 54 Teilen, jedes Mal ein neues Motiv, Bestenliste je
  Teilezahl (`puzzle12`, `puzzle24`, `puzzle54`). Alte Tagespuzzle-Ergebnisse („jig“) bleiben in der
  ewigen Bestenliste. Die Bilder malt `client-assets/raetsel/js/puzzle-art.js` selbst aus einem Zufallswert
  (Bergsee, Ballonfahrt, Stadt am Fluss, Korallenriff, Leuchtturm, Sommerwiese in wechselnden
  Tageszeiten) – keine Bilddateien, keine fremden Rechte. Teile rasten am richtigen Platz ein;
  „Vorlage“ zeigt das Bild blass im Rahmen, „Ränder zuerst“ legt die Randteile nach vorne.
- **Sudoku** (`/raetsel/sudoku.html`): täglich ein Sudoku der Stufe „Mittel“, für alle gleich
  (erzeugt aus dem Datum, genau eine Lösung, `raetsel/js/sudoku-core.js`), Bestenliste nach Zeit.
  Notizen, Rückgängig, Konflikte werden rot. Im freien Spiel Leicht, Mittel oder Schwer mit
  eigener Bestenliste je Stufe (`sudoku1` … `sudoku3`); in der Spielegalerie unter „Allein“.
- **Kronen** (`/raetsel/kronen.html`): n × n Felder in n Farbbereichen, je Zeile, Spalte und Bereich
  genau eine Krone, keine zwei Kronen berühren sich (auch nicht schräg). Täglich 8 × 8, für alle
  gleich, Bestenliste nach Zeit. Im freien Spiel 6 × 6 bis 9 × 9 mit Bestenliste je Größe
  (`kronen6` … `kronen9`); in der Spielegalerie unter „Allein“. Antippen: leer → ✕ → Krone,
  Wischen setzt ✕, „Auto-✕“ kreuzt gesperrte Felder blass mit.
  - `raetsel/js/kronen-core.js` würfelt eine gültige Kronen-Verteilung, lässt die Farbbereiche
    von jeder Krone aus wachsen und schneidet zweite Lösungen weg (ein Feld der fremden Lösung
    wechselt in den Nachbarbereich). Genommen werden nur Rätsel, die ein Löser mit menschlichen
    Schlüssen ohne Raten schafft; ab 8 × 8 kein Bereich mit nur einem Feld. 8 × 8 dauert im
    Schnitt etwa 13 ms. 10 × 10 fehlt absichtlich (am Handy zu klein, zu langsam zu erzeugen).
- **Wortleiter** (`/raetsel/wortleiter.html`): vom Start- zum Zielwort mit 4 Buchstaben, pro
  Schritt ändert sich genau ein Buchstabe, jedes Zwischenwort muss in der Wortliste stehen.
  Wertung: erst Umwege (Schritte über dem Bestweg plus benutzte Tipps), dann Zeit. Der Server
  rechnet den mitgeschickten Weg nach, bevor er in die Bestenliste kommt. Im freien Spiel
  beliebig viele Rätsel; in der Spielegalerie unter „Allein“.
  - Wortliste (778 Wörter, nur Grundformen und Mehrzahl, ohne Umlaute) und 782 Tagesrätsel
    stehen in `raetsel/js/wortleiter-daten.js`, erzeugt von `scripts/wortleiter-liste.mjs` aus
    dem german-pos-dict von LanguageTool (CC BY-SA 4.0). Jedes Tagesrätsel hat 4–6 Schritte und
    ist allein mit Alltagswörtern lösbar; es gibt keinen kürzeren Weg über seltene Wörter.
  - Regeln für Browser und Server stehen einmal in `raetsel/js/wortleiter-core.js`
    (ES-Modul, der Worker importiert es direkt).
- **Startknopf** (Connections, Sudoku, Nonogramm, Kronen, Wortleiter – nur Tagesrätsel): Das Rätsel
  liegt hinter einer verschwommenen Fläche mit „Los geht's“; der Tipp deckt es auf und startet die
  Uhr. Bis dahin steht nichts vom Rätsel im HTML (`Daily.gate()` in `raetsel/js/daily.js` nimmt den
  Spielbereich aus der Seite). Nach Neuladen oder Tab-Wechsel erscheint „Pausiert bei …“ mit
  „Weiter“. Gelöste Rätsel und das freie Spiel haben keine Fläche.
- Die Tagesbestenlisten werden 14 Tage aufgehoben, pro Name zählt der beste Eintrag.
- **Ewige Bestenliste** (`/raetsel/bestenliste.html`): Punkte, Serien, Tagessiege und Rekorde
  über alle Tage (D1-Tabelle `daily_results`). Wordle bis 600, Städteraten bis 500,
  Nonogramm bis 600, Connections bis 600, Sudoku bis 600, Wortleiter bis 600, Kronen bis 600 Punkte (alte Puzzle-Punkte zählen weiter) – Details stehen auf der Seite.
- **Mit Konto**: Wer angemeldet ist, trägt sich in allen Bestenlisten automatisch unter dem
  Kontonamen ein. Namen, die zu einem Konto gehören, können ohne Anmeldung nicht mehr benutzt
  werden. Angemeldete sehen auf der ewigen Bestenliste ihre eigene Statistik.

## Wordle

In den Tagesrätseln: jeden Tag (deutsche Zeit) ein neues Wort mit 5 Buchstaben,
dazu „Freies Spiel“ zum Üben. Das Lösungswort bleibt auf dem Server; in die
Tagesbestenliste kommt nur, wer das Rätsel dort wirklich gelöst hat (sortiert nach
Versuchen, dann Zeit). Wörter mit Ä, Ö, Ü und ß kommen nicht vor.

Die Liste der erlaubten Rateversuche stammt aus dem
[german-pos-dict](https://github.com/languagetool-org/german-pos-dict) von
LanguageTool (Lizenz **CC BY-SA 4.0**) und steht in
`worker/src/spiele/wordleWords.js` ebenfalls unter dieser Lizenz. Die Lösungswörter
sind von Hand ausgewählt; neue Wörter bitte nur hinten anhängen.

## Turniere: Tischtennis oder Fußball

Beim Anlegen eines Turniers wählt man die **Sportart**. Die Adresse bleibt
`/tischtennis` (alte Links funktionieren weiter), im Menü heißt der Bereich „Turniere“.

| | 🏓 Tischtennis | ⚽ Fußball |
|---|---|---|
| Ergebnis | Sätze bis 11, Best of 1/3/5/7 | Tore, z. B. 3:1 |
| Unentschieden | gibt es nicht | in Gruppe/Liga erlaubt; im K.-o. mit Elfmeterschießen |
| Tabelle | Sieg 2, Niederlage 1; Satz- und Balldifferenz | Sieg 3, Remis 1, Niederlage 0; Tordifferenz, Tore |
| Teilnehmer | Einzelspieler (oder zufällige Doppel) | **Teams mit Kader** |
| Extras | – | **Torschützen** pro Spiel, **Torschützenliste** |
| Liveansicht | „An den Tischen“ | „Auf den Plätzen“ + Torschützen |

- Den **Kader** eines Teams kann man auch nach dem Turnierstart noch ändern.
- Beim Ergebnis erscheint für jedes Tor ein Feld für den Torschützen (optional),
  mit Vorschlägen aus dem Kader. „Max“ zweimal eintragen = zwei Tore von Max.
- Bestehende Turniere sind automatisch Tischtennis-Turniere.

### Auslosung

In der Turnierleitung auf **„🎲 Auslosen“**: Die Auslosung erscheint erst als **Vorschau**
(erste Runde mit Freilosen, die Gruppen oder bei der Liga die erste Runde). Gespeichert ist
noch nichts – **„Neu losen“** lost komplett neu, **„So starten“** übernimmt genau diese
Auslosung. Ändern sich die Teilnehmer, verfällt die Vorschau.

Beim Start zeigt die **Liveansicht die Auslosung als Show**: Die Namen laufen durch eine
Lostrommel und fliegen nacheinander an ihren Platz. Klick oder Taste zeigt alles sofort.
Jeder Bildschirm spielt eine Auslosung nur einmal (innerhalb von 10 Minuten nach dem Start);
**„🎬 Auslosung auf dem Bildschirm zeigen“** spielt sie noch einmal ab.

### Turnierbaum am Handy

Am Handy zeigt der Turnierbaum **eine Runde auf einmal**: oben Reiter für die Runden (mit
„erledigt/gesamt“ und rotem Punkt bei Live-Spielen), seitlich wischen wechselt die Runde.
Vorgewählt ist die aktuelle Runde. Freilose stehen als eine Zeile unter der Runde. Am
Rechner bleibt der ganze Baum mit Linien.

### Liveticker, Tippspiel, Spielerprofile

- **Liveticker**: In der Turnierleitung bei einem offenen Spiel auf „▶ Live schalten“ – dann
  zählt man mit großen +/−-Knöpfen mit (Tischtennis mit „Satz abschließen“). Besucher- und
  Liveansicht zeigen den Stand fast in Echtzeit. „In Ergebnis übernehmen“ füllt das
  Ergebnisformular, das Speichern beendet den Liveticker.
- **Tippspiel**: Besucher tippen ohne Konto auf den Sieger offener Spiele (Fußball-Gruppenspiele
  auch Remis). Läuft ein Spiel live, ist der Tipp gesperrt. Reiter „Tippspiel“ mit Tipp-Tabelle.
- **Spielerprofil**: Ein Klick auf einen Namen zeigt Bilanz, Form der letzten Spiele, nächsten
  Gegner und alle Partien.
- **Turnierbaum** mit Verbindungslinien; Maus über einen Namen zeigt dessen Weg durch den Baum.
- Schriften (Roboto Condensed, Open Sans) liegen jetzt selbst unter `/shared/fonts` – keine
  Anfragen mehr an Google.

### Vereinsrangliste

**`/tischtennis/rangliste`** (oben „Vereinsrangliste“): Elo-Wertung über alle Turniere, getrennt
für Tischtennis und Fußball. Alle starten bei 1000, Siege gegen Stärkere bringen mehr. Personen
werden am Namen erkannt – in jedem Turnier gleich schreiben. Tischtennis-Doppel zählen nicht mit.
Dazu Bilanz, Verlauf der letzten Spiele und Turniersiege.

### Gastlink mit QR-Code

In der Turnierleitung beim Turnier auf **„🔗 Gastlink & QR-Code“** klicken:
Es erscheint ein QR-Code mit dem festen Link zum Turnier, dazu „Link kopieren“ und
„Drucken“ (druckt nur QR-Code, Turniername und Link – gut als Aushang).

- **Zuschauer ohne Zugangscode:** Solange der Gastzugang offen ist, kommen Gäste über den
  QR-Code **nur in dieses Turnier**: Spielplan, Tabelle, Liveansicht und Tippspiel. Menü,
  Vereinsrangliste und alle anderen Bereiche bleiben zu (Cookie `vh_gast`, siehe
  `worker/src/zugang/gate.js`). Wer schon Zugang hat, landet einfach im Turnier.
- **Dauer:** Beim ersten Erzeugen 3 Tage, im Dialog umstellbar auf 1, 3 oder 7 Tage oder
  sofort beenden. Nach dem letzten Spiel bleibt er höchstens noch 12 Stunden offen.
- **Neuer Link:** „Neuen Link erzeugen“ macht den alten QR-Code und alle bisherigen
  Gastzugänge ungültig.

## Turniere: Liveansicht

Für einen Fernseher in der Halle: **`/tischtennis/live`** (auch verlinkt in
Besucheransicht und Turnierleitung). Zeigt groß, was an welchem Tisch läuft, die
nächsten Spiele, Tabellen bzw. die aktuelle K.-o.-Runde und die letzten Ergebnisse.
Aktualisiert sich alle 5 Sekunden, die rechte Spalte blättert automatisch weiter,
am Ende erscheint der Turniersieg mit Konfetti. Knopf „Vollbild“ unten rechts.

- Bekommt ein Spiel eine Tischnummer, blendet der Bildschirm einen **Aufruf** ein:
  „Bitte an Tisch 4 – Clara Wolf gegen Hugo Feld“.
- Sobald ein Spiel **live** gezählt wird, erscheint es als große **Anzeigetafel**: Namen,
  gewonnene Sätze und die Punkte im aktuellen Satz (Fußball: Tore), dazu „Satzball“/
  „Matchball“, die bisherigen Sätze und wie lange das Spiel läuft. Bis zu vier Tafeln
  gleichzeitig, darunter die übrigen Tische und die nächsten Spiele.
- Unten läuft eine **Laufschrift** mit den letzten Ergebnissen.

Tipp: Tisch- bzw. Platznummern in der Turnierleitung eintragen – dann erscheinen
die Spiele unter „An den Tischen“ bzw. „Auf den Plätzen“.

## Auf Cloudflare veröffentlichen / aktualisieren

Ist das Projekt schon mit GitHub verbunden, reicht es, die geänderten Dateien ins
Repo hochzuladen – Cloudflare baut und veröffentlicht automatisch. Neue Tabellen in
der Datenbank und die neuen Durable Objects legt das Projekt beim Deploy bzw. beim
ersten Aufruf selbst an. Bestehende Konten, Turniere und Bestenlisten bleiben erhalten.

Wichtig beim Hochladen über die GitHub-Webseite: Die Datei **`.gitignore`** beginnt
mit einem Punkt und ist auf dem Mac/PC oft unsichtbar. Falls sie nach dem Hochladen
im Repo fehlt: auf GitHub „Add file → Create new file“, Name `.gitignore`, Inhalt aus
der Zip-Datei hineinkopieren.

Ganz neu einrichten:
1. Auf [dash.cloudflare.com](https://dash.cloudflare.com) registrieren (kostenloser Plan reicht).
2. **Speicher & Datenbanken → D1 → Datenbank erstellen**, die **Database ID** in
   `wrangler.jsonc` bei `database_id` eintragen.
3. Inhalt dieses Ordners in ein GitHub-Repo hochladen (`wrangler.jsonc` auf oberster Ebene).
4. **Workers & Pages → Erstellen → Repository importieren**, Worker-Name `vereinsheim`.

## Geschlossene Gesellschaft (privater Zugang)

Das Vereinsheim ist eine **private Seite für Freunde und Familie**. Wer keinen Zugang hat, sieht
für jede Adresse nur das Eingangstor („Geschlossene Gesellschaft“) – keine Spiele, keine Namen,
keine Bestenlisten. Suchmaschinen sind ausgesperrt (`robots.txt`, `X-Robots-Tag: noindex`).

Reinkommen geht auf drei Wegen:

1. **Gemeinsamer Zugangscode** – unter **Konto → Zugang** festlegen. Groß-/Kleinschreibung und
   Leerzeichen sind egal. Ändern oder Abschalten sperrt alle Geräte aus, die nur mit dem alten
   Code drin waren.
2. **Persönlicher Einladungslink** – ebenfalls unter **Konto → Zugang**: Name eintragen,
   Gültigkeit wählen (ohne Ablauf, 1 Tag für Partygäste, 7/30/365 Tage), Link kopieren oder als
   QR-Code zeigen. Wer ihn öffnet, ist auf diesem Gerät drin. Löschen sperrt sofort wieder aus.
3. **Konto** – Anmelden öffnet das Tor automatisch. Registrieren können sich nur Leute, die schon
   drin sind.

**Gastlinks:** Wer das Recht „Gastlinks erstellen“ hat, bekommt unter **Konto → Gastlinks** einen
eigenen Reiter. Dort entstehen Einladungslinks mit 1 bis 7 Tagen Laufzeit – länger oder ohne Ablauf
geht nicht. Jede Person sieht und löscht nur ihre eigenen Links (höchstens 20 gleichzeitig gültige),
Admins sehen sie zusätzlich unter **Konto → Zugang** mit dem Hinweis „Gastlink“. Gäste können über
den Link ein Konto anfragen; die Anfrage zeigt, über wessen Link sie kam. Freischalten kann nur, wer
„Konten freischalten & Rechte vergeben“ hat. Wird das Recht entzogen, das Konto gesperrt oder
gelöscht, gelten dessen Gastlinks sofort nicht mehr. Abgelaufene Gastlinks verschwinden nach 30 Tagen.

Dazu kommt der **Turnier-Gastlink** (siehe Turniere): Er öffnet für kurze Zeit nur Spielplan,
Liveansicht und Tippspiel eines einzigen Turniers.

Der Zugang gilt pro Gerät/Browser 180 Tage und verlängert sich bei Benutzung von selbst.
Bei Einladungen und Gastlinks mit Ablauf endet er spätestens mit dem Link.
QR-Codes und Links aus Quiz, Werwolf, Gruppenspielen und Turnieren funktionieren weiter: Neue
Gäste sehen zuerst das Tor, geben den Code ein und landen dann direkt auf der richtigen Seite.

**Nach dem Update einmal einrichten:** Auf der Seite „Ich habe ein Konto“ aufklappen, als Admin
anmelden, dann unter **Konto → Zugang** einen Code festlegen und/oder Einladungen erstellen.
Bis dahin kommen nur Konten herein.

### Warum kein Impressum?

Eine Impressumspflicht besteht für Seiten, die geschäftsmäßig betrieben werden (§ 5 DDG) oder
nicht ausschließlich persönlichen oder familiären Zwecken dienen (§ 18 MStV). Eine
passwortgeschützte Seite für einen festgelegten Kreis von Freunden und Familie gilt nach Auskunft
der Landesanstalt für Medien NRW als davon befreit. Damit das so bleibt:

- Code und Einladungslinks **nur im privaten Kreis** weitergeben, nirgends öffentlich posten
- **keine Werbung, keine Affiliate-Links, keine Spendenaufrufe** und kein Bezug zu Firma oder Verein
- die Seite **nicht** für einen eingetragenen Verein oder für die Firma nutzen (dann wäre wieder
  ein Impressum nötig)
- den **Turnier-Gastlink** nur bei Turnieren im eigenen Kreis aushängen, nicht bei offenen
  Veranstaltungen mit fremdem Publikum, und den Gastzugang danach beenden

Das ist keine Rechtsberatung. Wer unsicher ist, legt trotzdem ein Impressum an.

## Design

Die Seite sieht aus wie ein Vereinsheim: helle, salbeigrüne Wand, die Bereiche sind Abteilungen
mit eigenem **Filz-Wimpel** (Farbe und Symbol), Spielseiten liegen auf einem **Spieltisch aus
Filz**. Schrift ist Barlow (Fließtext) und Barlow Condensed (Überschriften, Wimpel, Steckbuchstaben),
selbst gehostet unter `shared/fonts`. Keine Emojis als Symbole: Spiele und Rätsel haben eigene,
gezeichnete Symbole (SVG), die beim Drüberfahren eine kleine Szene aus dem Spiel zeigen.

- **Startseite:** Stecktafel mit Datum, Stand der Tagesrätsel und nächstem Turnier; der Würfel
  steckt einen Spielvorschlag dazu. Daneben das Regal mit den Vereinsrekorden (Klick auf einen
  Pokal öffnet die Ehrentafel), darunter die Abteilungen als wehende Wimpel (`shared/wimpel.js`).
- **Spielegalerie:** Spiele nach Spielart, mit Personenzahl und Rekord; „Wie viele seid ihr?“
  blendet alle Spiele aus, die nicht zur Gruppengröße passen.
- Die Liveansicht der Turniere (Fernseher in der Halle) und WoWölfe behalten ihr eigenes Design.

## Aussehen

Oben rechts in der Kopfzeile öffnet der Knopf **Aussehen** die Auswahl, mit Konto gibt es dafür
auch den Reiter **Konto → Aussehen**:

- **Farbthema:** Vereinsheim (Salbei und Filz), Nachtschicht (dunkel), Turnhalle (blau, intern
  weiter `filz`), Bonbon, Kontrast.
- **Abends:** Thema behalten oder dunkel, sobald das Gerät auf dunkel umstellt.
- **Überschriften** schmal oder breit, **Schriftgröße** normal oder groß, **Animationen** alle
  oder weniger (Konfetti, Würfelrollen & Co. bleiben dann still).
- **Handy quer:** „Hochkant halten“ (Standard) oder „Frei drehen“. Liegt ein Handy quer, zeigt
  jede Seite einen Hinweis mit „Diesmal quer nutzen“ (gilt bis der Tab zu ist). Als installierte
  App sperrt Android zusätzlich die Drehung; iPhones erlauben Webseiten das nicht. Montagsmaler
  erlaubt quer (`VHLook.allowTurn(true)`).

**Kein Doppeltipp-Zoom:** `theme.js` setzt überall `touch-action: manipulation` (Wischen und
Zwei-Finger-Zoom bleiben, Doppeltipp vergrößert nicht mehr). Auf iPhone/iPad hängt es zusätzlich
`maximum-scale=1` an den Viewport, damit beim Antippen kleiner Eingabefelder nicht hineingezoomt
wird – iOS lässt das Fingerzoomen trotzdem zu, Android bekommt den Zusatz nicht.

**Layout nach Größe:** Ab 761 px Breite (Tablet, Laptop, PC) stehen die Bereiche oben in der
Kopfzeile; zwischen 761 und 1100 px wird sie enger (Aussehen nur als Symbol, kurzer Name). Am
Handy (bis 760 px) hat die Kopfzeile eine Zeile (Logo, Aussehen, Konto-Avatar), die Bereiche sitzen
als Fußleiste mit Symbolen unten. In Spielräumen und beim Tippen ist die Fußleiste weg. Symbole und
Kurznamen setzt `VHHead()` in `theme.js` vor dem ersten Bild ein, die Seiten liefern nur Text.

Die Wahl liegt im Browser und – mit Konto – zusätzlich am Konto (`PUT /api/konto/prefs`), gilt
also auf allen Geräten, mit denen man angemeldet ist. `client-assets/shared/theme.js` steht in
jeder Seite ganz oben und setzt nur CSS-Variablen (`--vh-*` für normale Seiten, `--vh-g-*` für die
Spieltische), damit nichts kurz aufblitzt. Spielfarben (Spielsteine, Würfel, Karten)
bleiben in jedem Thema gleich, WoWölfe behält sein Nachtdorf.

## Als App, Datenschutz

- **App installieren:** Die Seite hat ein Manifest und einen Service Worker. Auf dem Handy über
  „Zum Startbildschirm hinzufügen“, am Rechner über den Knopf „Als App installieren“ unten auf
  der Startseite. Besuchte Seiten der Spielegalerie funktionieren dann auch offline.
- **Datenschutz** liegt unter `/datenschutz` und ist auch ohne Zugang erreichbar. Die Seite
  beschreibt, was die Seite technisch tatsächlich speichert – bei neuen Funktionen, die Daten
  speichern, `client-assets/datenschutz.html` mit anpassen und das „Stand“-Datum ändern.
- **Missbrauchsschutz:** Pro IP-Adresse höchstens 30 neue Spielräume in 10 Minuten, 60 Tipps pro
  Minute, 10 Anmeldeversuche und 10 Zugangscode-Versuche in 5 Minuten (`worker/src/ratelimit.js`).

## Tests

```
npm test            # Spielregeln: Kniffel, Mäxchen, Montagsmaler, Teamspiele, Spieleabend, Turniere, Elo, WoWölfe, Zugang, Aussehen
npm run test:smoke  # startet die Seite lokal und prüft Tor, Gastlink, Seiten, API und Runden Mäxchen, Agentenrunde, Erklärbär
```

Automatisch bei jedem Push: Datei `tests.yml` aus Update 10 im GitHub-Webinterface unter
`.github/workflows/tests.yml` anlegen (Add file → Create new file, Inhalt einfügen). Danach zeigt
GitHub bei jedem Push einen grünen Haken oder ein rotes Kreuz. Veröffentlicht wird dabei nichts.

## Lokal ausprobieren (optional)

Voraussetzung: Node.js 20 oder neuer.

```
npm install
npm run dev
```

Danach ist alles unter `http://localhost:8787` erreichbar – mit lokaler
Test-Datenbank. Für ein festes lokales Admin-Passwort eine Datei `.dev.vars` mit
`ADMIN_PASSWORD=…` anlegen (wird nicht hochgeladen, steht in `.gitignore`).

## Bekannte Grenzen

- Login-Sperre nach Fehlversuchen und die Begrenzung von Registrierungen gelten pro
  Worker-Instanz, nicht global synchronisiert – für einen Verein ausreichend.
- Die kleinen Statistiken auf den Rätselseiten werden nur auf dem Gerät gespeichert; die ewige Bestenliste liegt auf dem Server.
- Bestenlisten der Solo-Spiele, von Städteraten, Connections und Nonogramm (außer Wordle) lassen sich mit etwas Technikwissen fälschen.
- Das Werwolf-Design (dunkles Nacht-Theme) weicht bewusst vom Vereinsheim-Stil ab.
