/**
 * Wortleiter: vom Startwort zum Zielwort, ein Buchstabe pro Schritt.
 *   Tagesrätsel – für alle gleich, Tagesbestenliste nach Umwegen, dann Zeit
 *   Freies Spiel – beliebig viele Rätsel, ohne Bestenliste
 * Fortschritt bleibt im Browser: „leiter-day“, „leiter-frei“, „leiter-stats“.
 */
import * as C from './wortleiter-core.js';

const $ = (id) => document.getElementById(id);
const { esc, store } = Daily;
const today = Daily.today();
const lbKey = Daily.key('leiter', today);
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const fmtWertung = (raw) => {
  const u = C.umwegeAus(raw), t = fmtTime(C.sekundenAus(raw));
  return u ? `+${u} · ${t}` : `Bestweg · ${t}`;
};
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
const ROWS = ['QWERTZUIOP', 'ASDFGHJKL', 'YXCVBNM'];

let mode = params.get('modus') === 'frei' ? 'free' : 'daily';
let R = null; // { start, ziel, optimum, nr? }
let P = null; // { pfad, tipps, elapsed, done, submitted }
let sel = -1; // gewählte Stelle im aktuellen Wort
let started = null, timer = null;

/* ---------- Laden und Speichern ---------- */
function laden(m, neu = false) {
  Daily.ungate();
  mode = m;
  stopClock();
  sel = -1;
  if (m === 'daily') {
    R = C.tagesRaetsel(today);
    const s = store.get('leiter-day');
    P = s && s.date === today && Array.isArray(s.pfad) && s.pfad[0] === R.start
      ? { pfad: s.pfad, tipps: s.tipps || 0, elapsed: s.elapsed || 0, done: !!s.done, submitted: s.submitted || null }
      : { pfad: [R.start], tipps: 0, elapsed: 0, done: false, submitted: null };
  } else {
    const s = store.get('leiter-frei');
    if (s && !s.done && !neu && Array.isArray(s.pfad)) {
      R = { start: s.start, ziel: s.ziel, optimum: s.optimum };
      P = { pfad: s.pfad, tipps: s.tipps || 0, elapsed: s.elapsed || 0, done: false };
    } else {
      R = C.zufallsRaetsel();
      P = { pfad: [R.start], tipps: 0, elapsed: 0, done: false };
    }
  }
  document.querySelectorAll('#wlModes [data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  $('wlNum').textContent = mode === 'daily' ? `#${R.nr}` : '';
  $('wlInfo').innerHTML = `Von <b>${R.start}</b> nach <b>${R.ziel}</b> geht es in <b>${R.optimum} Schritten</b>.`;
  $('wlDone').hidden = true;
  $('wlMsg').textContent = '';
  malen();
  if (P.done) fertig(false);
  tick();
  seite();
  save();
  sperren();
}
// Tagesrätsel: Start- und Zielwort erst nach „Los geht's“, ab da läuft die Uhr
function sperren() {
  if (mode !== 'daily' || P.done) return;
  Daily.gate($('wlPlay'), { elapsed: elapsed(), label: 'Start- und Zielwort', onStart: startClock });
}

function save() {
  const data = { pfad: P.pfad, tipps: P.tipps, elapsed: elapsed(), done: P.done };
  if (mode === 'daily') store.set('leiter-day', { date: today, ...data, submitted: P.submitted || null });
  else store.set('leiter-frei', { ...R, ...data });
}

const elapsed = () => P.elapsed + (started ? Math.floor((Date.now() - started) / 1000) : 0);
function tick() { $('wlTime').textContent = fmtTime(elapsed()); }
function startClock() {
  if (started || P.done) return;
  started = Date.now();
  timer = setInterval(tick, 1000);
}
function stopClock() {
  if (started) { P.elapsed = elapsed(); started = null; }
  clearInterval(timer);
}

/* ---------- Leiter zeichnen ---------- */
const aktuell = () => P.pfad[P.pfad.length - 1];

function sprosse(wort, cls, editierbar) {
  const tiles = [...wort].map((ch, i) => {
    const g = ch === R.ziel[i] ? ' g' : '';
    const s = editierbar && i === sel ? ' sel' : '';
    return editierbar
      ? `<button type="button" class="wl-t${g}${s}" data-i="${i}" aria-label="Stelle ${i + 1}: ${ch}" aria-pressed="${i === sel}">${ch}</button>`
      : `<span class="wl-t${g}">${ch}</span>`;
  }).join('');
  return `<div class="wl-sprosse ${cls}">${tiles}</div>`;
}

function malen(neu = false) {
  const n = P.pfad.length;
  const rest = P.done ? 0 : (C.bestweg(aktuell(), R.ziel) || []).length - 1;
  let html = '';
  P.pfad.forEach((w, i) => {
    const letzte = i === n - 1;
    const cls = [i === 0 ? 'start' : '', letzte && !P.done ? 'jetzt' : '', letzte && neu && !reduced() ? 'neu' : '', P.done && letzte ? 'ziel-erreicht' : '']
      .filter(Boolean).join(' ');
    html += `<div class="wl-zeile"><span class="wl-nr">${i === 0 ? 'Start' : i}</span>${sprosse(w, cls, letzte && !P.done)}</div>`;
  });
  if (!P.done) {
    html += `<div class="wl-zeile" aria-hidden="true"><span class="wl-nr"></span><div class="wl-luecke"><span>${rest > 0 ? `noch mindestens ${rest} Schritt${rest === 1 ? '' : 'e'}` : ''}</span></div></div>`;
    html += `<div class="wl-zeile"><span class="wl-nr">Ziel</span>${sprosse(R.ziel, 'ziel', false)}</div>`;
  }
  $('wlLeiter').innerHTML = html;
  $('wlUndo').disabled = P.done || n < 2;
  $('wlTipp').disabled = P.done;
  $('wlKb').hidden = P.done;
}

function meldung(text, fehler = false) {
  const m = $('wlMsg');
  m.textContent = text;
  m.classList.toggle('err', fehler);
}

function wackeln() {
  const z = $('wlLeiter').querySelector('.jetzt');
  if (!z || reduced()) return;
  z.classList.remove('shake');
  void z.offsetWidth;
  z.classList.add('shake');
}

/* ---------- Züge ---------- */
function waehlen(i) {
  if (P.done) return;
  sel = sel === i ? -1 : i;
  malen();
}

function buchstabe(ch) {
  if (P.done) return;
  if (sel < 0) { meldung('Tippe zuerst die Stelle an, die du ändern willst.'); wackeln(); return; }
  const alt = aktuell();
  if (alt[sel] === ch) return;
  const wort = alt.slice(0, sel) + ch + alt.slice(sel + 1);
  if (!C.alle.has(wort)) { meldung(`${wort} steht nicht in der Wortliste.`, true); wackeln(); return; }
  const frueher = P.pfad.indexOf(wort);
  if (frueher >= 0) {
    // Zurück zu einem früheren Wort: Umweg abschneiden statt im Kreis laufen
    P.pfad = P.pfad.slice(0, frueher + 1);
    meldung(`Zurück bei ${wort}.`);
  } else {
    P.pfad.push(wort);
    meldung('');
  }
  startClock();
  weiter();
}

function weiter() {
  if (aktuell() === R.ziel) return fertig(true);
  malen(true);
  save();
}

function zurueck() {
  if (P.done || P.pfad.length < 2) return;
  P.pfad.pop();
  sel = -1;
  meldung('');
  malen();
  save();
}

function tipp() {
  if (P.done) return;
  const b = C.bestweg(aktuell(), R.ziel);
  if (!b || b.length < 2) return;
  const naechstes = b[1];
  sel = -1;
  P.tipps++;
  P.pfad.push(naechstes);
  meldung(`Tipp: ${naechstes}. Zählt als ein Umweg.`);
  startClock();
  weiter();
}

/* ---------- Gelöst ---------- */
function fertig(frisch) {
  stopClock();
  P.done = true;
  sel = -1;
  malen(frisch);
  tick();
  save();
  const schritte = P.pfad.length - 1;
  const umwege = schritte - R.optimum + P.tipps;
  const best = C.bestweg(R.start, R.ziel);
  const t = elapsed();
  const lob = umwege === 0 ? 'Bestweg!' : `${umwege} Umweg${umwege === 1 ? '' : 'e'}`;
  $('wlDone').hidden = false;
  $('wlDone').innerHTML = `
    <p class="wl-ergebnis"><b>Geschafft in ${schritte} Schritten</b> <span>${lob} · ${fmtTime(t)}${P.tipps ? ` · ${P.tipps} Tipp${P.tipps === 1 ? '' : 's'}` : ''}</span></p>
    ${umwege ? `<p class="wl-best">Ein Bestweg: ${best.map((w) => `<span>${w}</span>`).join('')}</p>` : ''}
    ${mode === 'free' ? '<p><button type="button" id="wlAgain">Nächstes Rätsel</button></p>' : `<p class="muted">Morgen gibt es eine neue Leiter.</p>`}`;
  if ($('wlAgain')) $('wlAgain').onclick = () => laden('free', true);
  meldung('');
  if (frisch) {
    statistik(umwege);
    if (window.VH && !reduced()) setTimeout(() => VH.confetti(), 400);
  }
  seite();
}

function statistik(umwege) {
  const k = mode === 'daily' ? 'leiter-stats' : 'leiter-frei-stats';
  const st = store.get(k) || { played: 0, perfekt: 0, streak: 0, last: null };
  if (mode === 'daily' && st.lastCounted === today) return;
  st.played++;
  if (umwege === 0) st.perfekt++;
  if (mode === 'daily') {
    st.streak = st.last && Daily.number(st.last, today) === 2 ? st.streak + 1 : 1;
    st.last = today;
    st.lastCounted = today;
  }
  store.set(k, st);
}

/* ---------- Seitenleiste ---------- */
function seite() {
  const side = $('side');
  if (mode === 'free') {
    const st = store.get('leiter-frei-stats') || { played: 0, perfekt: 0 };
    side.innerHTML = `
      <div class="panel st-stats"><h2>Freies Spiel</h2>
        <div class="nums"><div><b>${st.played}</b><span>gelöst</span></div><div><b>${st.perfekt}</b><span>mit Bestweg</span></div></div>
        <p class="hint">Jedes Rätsel ist mit Alltagswörtern lösbar. Gespeichert auf diesem Gerät.</p>
        <p style="margin:.7rem 0 0"><button class="ghost" id="wlNew">Neues Rätsel</button></p></div>`;
    $('wlNew').onclick = () => laden('free', true);
    return;
  }
  const st = store.get('leiter-stats') || { played: 0, perfekt: 0, streak: 0 };
  side.innerHTML = `
    <div class="panel"><h2>Tagesbestenliste</h2><p class="muted st-date">${esc(Daily.longDate(today))}</p>
      <div id="wlForm"></div><div id="wlLb"><p class="muted">Lade …</p></div><a class="side-lb-link" href="/raetsel/bestenliste.html">Ewige Bestenliste</a></div>
    <div class="panel st-stats"><h2>Deine Statistik</h2>
      <div class="nums"><div><b>${st.played}</b><span>gelöst</span></div><div><b>${st.perfekt}</b><span>Bestweg</span></div><div><b>${st.streak}</b><span>Serie</span></div></div>
      <p class="hint">Nur Tagesrätsel, gespeichert auf diesem Gerät.</p></div>`;
  Daily.board($('wlLb'), lbKey, fmtWertung, P.submitted || null);
  if (!P.done || P.submitted) return;
  const wert = C.wertung(P.pfad.length - 1 - R.optimum + P.tipps, elapsed());
  $('wlForm').innerHTML = `<form class="hs-form"><p>Deine Wertung: <b>${fmtWertung(wert)}</b></p><div class="row"><input name="n" maxlength="16" required placeholder="Dein Name" value="${esc(store.name())}"><button>Eintragen</button></div><p class="error"></p></form>`;
  const form = $('wlForm').querySelector('form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const name = form.elements.n.value.trim();
    if (!name) return;
    store.setName(name);
    form.querySelector('button').disabled = true;
    try {
      const entries = await Daily.submit(lbKey, name, wert, { path: P.pfad });
      P.submitted = { name, score: wert };
      save();
      $('wlForm').innerHTML = '';
      $('wlLb').innerHTML = Daily.table(entries, fmtWertung, P.submitted);
    } catch (err) {
      form.querySelector('.error').textContent = err.message;
      form.querySelector('button').disabled = false;
    }
  };
}

/* ---------- Bedienung ---------- */
$('wlKb').innerHTML = ROWS.map((r) => `<div class="r">${[...r].map((k) => `<button type="button" data-k="${k}">${k}</button>`).join('')}</div>`).join('');
$('wlKb').addEventListener('click', (e) => {
  const b = e.target.closest('[data-k]');
  if (b) buchstabe(b.dataset.k);
});
$('wlLeiter').addEventListener('click', (e) => {
  const b = e.target.closest('.jetzt [data-i]');
  if (b) waehlen(+b.dataset.i);
});
$('wlUndo').onclick = zurueck;
$('wlTipp').onclick = tipp;
document.querySelectorAll('#wlModes [data-mode]').forEach((b) => (b.onclick = () => laden(b.dataset.mode)));
document.addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey || !P || P.done || Daily.gated()) return;
  if (e.key >= '1' && e.key <= '4') { waehlen(+e.key - 1); return; }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    sel = sel < 0 ? (e.key === 'ArrowLeft' ? 3 : 0) : (sel + (e.key === 'ArrowLeft' ? 3 : 1)) % 4;
    malen();
    return;
  }
  if (e.key === 'Backspace') { e.preventDefault(); zurueck(); return; }
  if (/^[a-zA-Z]$/.test(e.key)) buchstabe(e.key.toUpperCase());
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && P && started) { stopClock(); save(); sperren(); }
});
laden(mode);
