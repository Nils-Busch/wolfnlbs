/**
 * Kronen: In jede Zeile, jede Spalte und jeden Farbbereich gehört genau eine Krone,
 * und keine zwei Kronen berühren sich – auch nicht schräg.
 *   Tagesrätsel – 8 × 8, für alle gleich, Tagesbestenliste nach Zeit
 *   Freies Spiel – 6 × 6 bis 9 × 9, Bestenliste je Größe (kronen6 … kronen9)
 * Fortschritt bleibt im Browser: Tagesrätsel unter „kronen-day“, freies Spiel unter „kronen-frei“.
 * Feld antippen: leer → ✕ → Krone → leer. Über leere Felder wischen setzt ✕.
 */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const { esc, store } = Daily;
  const K = KronenCore;
  const START = '2026-12-26';
  const TAGES_N = 8;
  const today = Daily.today();
  const num = Daily.number(START, today);
  const lbKey = Daily.key('kronen', today);
  const fmtTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const params = new URLSearchParams(location.search);
  const FARBEN = ['#f4a99a', '#f6d27a', '#aedb96', '#9fcdea', '#c7b3ee', '#f3b3d1', '#dcc79b', '#94d6c6', '#bcc6d3'];
  const NAMEN = ['Koralle', 'Gold', 'Grün', 'Himmel', 'Flieder', 'Rosa', 'Sand', 'Minze', 'Grau'];
  const KRONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 8.5l4.2 3.6L12 5l4.3 7.1 4.2-3.6-1.7 9.5H5.2z" fill="currentColor"/><rect x="5.2" y="18.6" width="13.6" height="2.2" rx="1.1" fill="currentColor"/></svg>';

  let mode = params.get('modus') === 'frei' ? 'free' : 'daily';
  let groesse = K.GROESSEN.includes(+store.get('kronen-n')) ? +store.get('kronen-n') : 7;
  let autoX = store.get('kronen-auto') !== false;
  let P = null; // { n, bereiche, loesung, marken, elapsed, started, done, submitted, verlauf }
  let timer = null;

  /* ---------- Rätsel laden oder erzeugen ---------- */
  function laden(m, n) {
    Daily.ungate();
    mode = m;
    stopClock();
    if (m === 'daily') {
      const r = K.erzeugen(Daily.rng('kronen-' + today), TAGES_N);
      const s = store.get('kronen-day');
      P = s && s.date === today
        ? { ...r, marken: s.marken, elapsed: s.elapsed, done: s.done, submitted: s.submitted }
        : { ...r, marken: Array(r.n * r.n).fill(0), elapsed: 0, done: false };
      fertigLaden();
      return;
    }
    groesse = n || groesse;
    store.set('kronen-n', groesse);
    const s = store.get('kronen-frei');
    if (s && s.n === groesse && !s.done && !n) { P = { ...s }; fertigLaden(); return; }
    // 9 × 9 kann am Handy einen Moment dauern – erst Bescheid geben, dann rechnen
    $('krBoard').innerHTML = '<p class="kr-mische">Rätsel wird gemischt …</p>';
    setTimeout(() => {
      const r = K.erzeugen(Math.random, groesse);
      P = { ...r, marken: Array(r.n * r.n).fill(0), elapsed: 0, done: false };
      fertigLaden();
    }, 30);
  }
  function fertigLaden() {
    P.started = null;
    P.verlauf = [];
    P.sel = P.sel ?? 0;
    bauen();
    if (P.done) fertig(false);
    tick();
    save();
    sperren();
  }
  // Tagesrätsel: Farbbereiche erst nach „Los geht's“, ab da läuft die Uhr
  function sperren() {
    if (mode !== 'daily' || P.done) return;
    Daily.gate($('krPlay'), { elapsed: elapsed(), label: 'das Brett', onStart: startClock });
  }
  function save() {
    if (!P) return;
    const data = { marken: P.marken, elapsed: elapsed(), done: P.done };
    if (mode === 'daily') store.set('kronen-day', { date: today, ...data, submitted: P.submitted || null });
    else store.set('kronen-frei', { n: P.n, bereiche: P.bereiche, loesung: P.loesung, ...data });
  }
  const elapsed = () => P.elapsed + (P.started ? Math.floor((Date.now() - P.started) / 1000) : 0);
  function tick() { $('krTime').textContent = fmtTime(elapsed()); }
  function startClock() {
    if (P.started || P.done) return;
    P.started = Date.now();
    timer = setInterval(() => { tick(); if (elapsed() % 5 === 0) save(); }, 1000);
  }
  function stopClock() {
    if (!P || !P.started) return;
    P.elapsed = elapsed();
    P.started = null;
    clearInterval(timer);
  }

  /* ---------- Brett ---------- */
  function bauen() {
    const { n, bereiche: b } = P;
    let html = '';
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n), c = i % n, k = b[i];
      // dicke Linie, wo der Nachbar zu einem anderen Bereich gehört
      const kanten = (c < n - 1 && b[i + 1] !== k ? ' gr' : '') + (r < n - 1 && b[i + n] !== k ? ' gu' : '');
      html += `<button type="button" class="kr-zelle${kanten}" data-i="${i}" role="gridcell" style="--f:${FARBEN[k]}"></button>`;
    }
    const board = $('krBoard');
    board.style.setProperty('--n', n);
    board.innerHTML = html;
    board.classList.remove('geloest', 'still');
    document.querySelectorAll('#krModes [data-mode]').forEach((x) => { x.classList.toggle('on', x.dataset.mode === mode); x.setAttribute('aria-selected', String(x.dataset.mode === mode)); });
    $('krSizes').hidden = mode !== 'free';
    document.querySelectorAll('#krSizes [data-n]').forEach((x) => x.classList.toggle('on', +x.dataset.n === P.n));
    $('krNum').textContent = mode === 'daily' ? `#${num}` : `${P.n} × ${P.n}`;
    $('krDone').hidden = true;
    $('krAuto').setAttribute('aria-pressed', String(autoX));
    $('krAuto').classList.toggle('on', autoX);
    malen();
    seite();
  }
  // Felder, die eine gesetzte Krone sperrt (für Auto-✕)
  function gesperrt() {
    const { n, bereiche: b, marken } = P;
    const out = new Set();
    marken.forEach((m, i) => {
      if (m !== 2) return;
      const r = Math.floor(i / n), c = i % n;
      for (let j = 0; j < n * n; j++) {
        if (j === i || marken[j] === 2) continue;
        const rj = Math.floor(j / n), cj = j % n;
        if (rj === r || cj === c || b[j] === b[i] || (Math.abs(rj - r) <= 1 && Math.abs(cj - c) <= 1)) out.add(j);
      }
    });
    return out;
  }
  function malen() {
    const { n, bereiche: b, marken } = P;
    const bad = K.konflikte(n, b, marken.map((m) => (m === 2 ? 1 : 0)));
    const auto = autoX ? gesperrt() : new Set();
    document.querySelectorAll('#krBoard .kr-zelle').forEach((el) => {
      const i = +el.dataset.i, m = marken[i];
      const zeig = m === 2 ? 'krone' : m === 1 ? 'x' : auto.has(i) ? 'auto' : '';
      if (el.dataset.zeig !== zeig) {
        el.dataset.zeig = zeig;
        el.innerHTML = zeig === 'krone' ? `<span class="kr-krone">${KRONE}</span>` : zeig === 'x' ? '<span class="kr-x">✕</span>' : zeig === 'auto' ? '<span class="kr-x auto">✕</span>' : '';
      }
      el.classList.toggle('fehler', bad.has(i));
      el.classList.toggle('wahl', i === P.sel);
      const r = Math.floor(i / n) + 1, c = (i % n) + 1;
      el.setAttribute('aria-label', `Zeile ${r}, Spalte ${c}, ${NAMEN[b[i]]}: ${m === 2 ? 'Krone' + (bad.has(i) ? ', Konflikt' : '') : m === 1 ? 'gekreuzt' : 'leer'}`);
      el.tabIndex = i === P.sel ? 0 : -1;
      el.disabled = P.done;
    });
    const kronen = marken.filter((m) => m === 2).length;
    $('krCount').textContent = `${kronen} / ${n}`;
    $('krUndo').disabled = P.done || !P.verlauf.length;
    $('krClear').disabled = P.done || !marken.some(Boolean);
  }

  /* ---------- Eingaben ---------- */
  function merken() {
    P.verlauf.push(P.marken.slice());
    if (P.verlauf.length > 300) P.verlauf.shift();
  }
  function wechseln(i) {
    if (P.done) return;
    startClock();
    merken();
    P.marken[i] = (P.marken[i] + 1) % 3;
    P.sel = i;
    nachEingabe(i);
  }
  function setze(i, wert) {
    if (P.done || P.marken[i] === wert) return;
    startClock();
    merken();
    P.marken[i] = wert;
    P.sel = i;
    nachEingabe(i);
  }
  function nachEingabe(i) {
    malen();
    const el = document.querySelector(`#krBoard [data-i="${i}"]`);
    if (el && P.marken[i] === 2 && !reduced()) { el.classList.remove('neu'); void el.offsetWidth; el.classList.add('neu'); }
    save();
    if (K.geloest(P.n, P.bereiche, P.marken.map((m) => (m === 2 ? 1 : 0)))) fertig(true);
  }
  function zurueck() {
    if (P.done || !P.verlauf.length) return;
    P.marken = P.verlauf.pop();
    malen();
    save();
  }
  function leeren() {
    if (P.done || !P.marken.some(Boolean)) return;
    merken();
    P.marken = P.marken.map(() => 0);
    malen();
    save();
  }

  /* ---------- Gelöst ---------- */
  function fertig(frisch) {
    stopClock();
    P.done = true;
    // Lösung sauber zeigen: nur die Kronen, keine Kreuze
    P.marken = P.marken.map((m) => (m === 2 ? 2 : 0));
    malen();
    tick();
    save();
    const t = elapsed();
    $('krDone').hidden = false;
    $('krDone').innerHTML = `<b>Gelöst in ${fmtTime(t)}!</b>${mode === 'daily' ? '' : ' <button type="button" id="krAgain">Nächstes Rätsel</button>'}`;
    if ($('krAgain')) $('krAgain').onclick = () => laden('free', P.n);
    const board = $('krBoard');
    if (frisch && !reduced()) {
      board.querySelectorAll('.kr-zelle').forEach((el) => {
        const i = +el.dataset.i;
        el.style.animationDelay = (Math.floor(i / P.n) + (i % P.n)) * 35 + 'ms';
      });
      board.classList.add('geloest');
      if (window.VH) setTimeout(() => VH.confetti(), 500);
    } else board.classList.add('geloest', 'still');
    if (frisch && mode === 'daily') statistik(t);
    seite();
  }
  function statistik(t) {
    const st = store.get('kronen-stats') || { played: 0, best: null, streak: 0, last: null };
    if (st.lastCounted === today) return;
    st.played++;
    st.best = st.best === null ? t : Math.min(st.best, t);
    st.streak = st.last && Daily.number(st.last, today) === 2 ? st.streak + 1 : 1;
    st.last = today;
    st.lastCounted = today;
    store.set('kronen-stats', st);
  }

  /* ---------- Seitenleiste: Bestenliste ---------- */
  function seite() {
    const side = $('side');
    const key = mode === 'daily' ? lbKey : 'kronen' + P.n;
    if (mode === 'daily') {
      const st = store.get('kronen-stats') || { played: 0, best: null, streak: 0 };
      side.innerHTML = `
        <div class="panel"><h2>Tagesbestenliste</h2><p class="muted st-date">${esc(Daily.longDate(today))}</p>
          <div id="krForm"></div><div id="krLb"><p class="muted">Lade …</p></div><a class="side-lb-link" href="/raetsel/bestenliste.html">Ewige Bestenliste</a></div>
        <div class="panel st-stats"><h2>Deine Statistik</h2>
          <div class="nums"><div><b>${st.played}</b><span>gelöst</span></div><div><b>${st.best === null ? '–' : fmtTime(st.best)}</b><span>Bestzeit</span></div><div><b>${st.streak}</b><span>Serie</span></div></div>
          <p class="hint">Nur Tagesrätsel, gespeichert auf diesem Gerät.</p></div>`;
    } else {
      side.innerHTML = `
        <div class="panel"><h2>Bestenliste ${P.n} × ${P.n}</h2><p class="muted st-date">Schnellste Zeiten im freien Spiel</p>
          <div id="krForm"></div><div id="krLb"><p class="muted">Lade …</p></div></div>
        <div class="panel"><p class="muted" style="margin:0">Jedes Mal ein neues Rätsel mit genau einer Lösung, ohne Raten lösbar.</p>
          <p style="margin:.7rem 0 0"><button type="button" class="ghost" id="krNew">Neues Rätsel</button></p></div>`;
      $('krNew').onclick = () => laden('free', P.n);
    }
    Daily.board($('krLb'), key, fmtTime, P.submitted || null);
    if (P.done && !P.submitted) {
      const t = elapsed();
      $('krForm').innerHTML = `<form class="hs-form"><p>Deine Zeit: <b>${fmtTime(t)}</b></p><div class="row"><input name="n" maxlength="16" required placeholder="Dein Name" value="${esc(store.name())}"><button>Eintragen</button></div><p class="error"></p></form>`;
      const form = $('krForm').querySelector('form');
      form.onsubmit = async (e) => {
        e.preventDefault();
        const name = form.elements.n.value.trim();
        if (!name) return;
        store.setName(name);
        form.querySelector('button').disabled = true;
        try {
          const entries = await Daily.submit(key, name, t);
          P.submitted = { name, score: t };
          save();
          $('krForm').innerHTML = '';
          $('krLb').innerHTML = Daily.table(entries, fmtTime, P.submitted);
        } catch (err) {
          form.querySelector('.error').textContent = err.message;
          form.querySelector('button').disabled = false;
        }
      };
    }
  }

  /* ---------- Bedienung: Tippen und Wischen ---------- */
  const board = $('krBoard');
  let zug = null; // { start, letzte, bewegt }
  const zelleBei = (x, y) => document.elementFromPoint(x, y)?.closest?.('#krBoard [data-i]');
  board.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('[data-i]');
    if (!el || !P || P.done || e.button > 0) return;
    zug = { start: +el.dataset.i, letzte: +el.dataset.i, bewegt: false, leer: P.marken[+el.dataset.i] === 0 };
    try { board.setPointerCapture(e.pointerId); } catch {}
  });
  board.addEventListener('pointermove', (e) => {
    if (!zug || !zug.leer) return;
    const el = zelleBei(e.clientX, e.clientY);
    if (!el) return;
    const i = +el.dataset.i;
    if (i === zug.letzte) return;
    if (!zug.bewegt) { zug.bewegt = true; setze(zug.start, 1); }
    zug.letzte = i;
    if (P.marken[i] === 0) setze(i, 1);
  });
  const ende = () => {
    if (!zug) return;
    if (!zug.bewegt) wechseln(zug.start);
    zug = null;
  };
  board.addEventListener('pointerup', ende);
  board.addEventListener('pointercancel', () => { zug = null; });
  board.addEventListener('keydown', (e) => {
    if (!P || P.done || Daily.gated()) return;
    const n = P.n, i = P.sel;
    const ziel = { ArrowUp: i - n, ArrowDown: i + n, ArrowLeft: i % n ? i - 1 : -1, ArrowRight: i % n < n - 1 ? i + 1 : -1 }[e.key];
    if (ziel != null) {
      e.preventDefault();
      if (ziel >= 0 && ziel < n * n) { P.sel = ziel; malen(); document.querySelector(`#krBoard [data-i="${ziel}"]`)?.focus(); }
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); wechseln(i); }
    else if (e.key === 'x' || e.key === 'X') setze(i, 1);
    else if (e.key === 'k' || e.key === 'K') setze(i, 2);
    else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); setze(i, 0); }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey) && P && !P.done && !Daily.gated()) { e.preventDefault(); zurueck(); }
  });
  $('krUndo').onclick = zurueck;
  $('krClear').onclick = leeren;
  $('krAuto').onclick = () => { autoX = !autoX; store.set('kronen-auto', autoX); $('krAuto').setAttribute('aria-pressed', String(autoX)); $('krAuto').classList.toggle('on', autoX); malen(); };
  document.querySelectorAll('#krModes [data-mode]').forEach((x) => (x.onclick = () => laden(x.dataset.mode, null)));
  document.querySelectorAll('#krSizes [data-n]').forEach((x) => (x.onclick = () => laden('free', +x.dataset.n)));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && P && P.started) { stopClock(); save(); sperren(); }
  });
  laden(mode, null);
})();
