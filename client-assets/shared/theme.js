/*
 * Aussehen (Design-Auswahl): Farbthema, Schrift, Schriftgröße, Animationen.
 *
 * Wird auf jeder Seite ganz oben im <head> geladen – ohne defer, damit die
 * Seite gleich im gewählten Aussehen erscheint und nichts kurz aufblitzt.
 * Die Wahl liegt im Browser (localStorage "vh-look"); mit Konto wird sie
 * zusätzlich am Konto gespeichert und gilt dann auf allen Geräten
 * (Abgleich über /shared/account-link.js, Speichern über PUT /api/konto/prefs).
 *
 * Ein Thema setzt nur CSS-Variablen am <html>-Element:
 *   --vh-*    Wand, Flächen und Schrift der normalen Seiten, die Filztafel
 *   --vh-g-*  die Spieltische (Spielseiten, Gruppenspiele, Rätsel)
 * Farben, die zum Spiel gehören (Spielsteine, Würfel, Karten), bleiben gleich.
 */
(function () {
  'use strict';
  var KEY = 'vh-look';
  var root = document.documentElement;

  // Felder je Thema: Wand (--vh-board), helle Flächen, Schrift, Linien, die Filztafel
  // (--vh-table) und die Spieltische der Spielseiten (--vh-g-*). Die Grundwerte
  // („Vereinsheim“) stehen in vereinsheim.css und spiele/css/style.css.
  var THEMES = {
    vereinsheim: { name: 'Vereinsheim', hint: 'Salbei und Filz', meta: '#e6ebe3', swatch: ['#e6ebe3', '#203029', '#17694a'], vars: {} },
    nacht: {
      name: 'Nachtschicht', hint: 'Dunkel', dark: true, meta: '#141c18', swatch: ['#141c18', '#1c2722', '#f2c230'],
      vars: {
        '--vh-board': '#141c18', '--vh-surface': '#1c2722', '--vh-surface-2': '#25332c', '--vh-ink': '#e6ece6',
        '--vh-ink-soft': '#9db0a4', '--vh-line': '#2d3d35', '--vh-line-strong': '#42574b', '--vh-table': '#0d1411',
        '--vh-table-2': '#18231d', '--vh-letter': '#e9e6da', '--vh-shadow': 'rgba(0, 0, 0, .5)', '--vh-edge': '#070b09',
        '--vh-g-bg': '#121a16', '--vh-g-panel': '#1b2620', '--vh-g-panel2': '#24322b', '--vh-g-line': '#33463c',
        '--vh-g-input': '#0f1612', '--vh-g-edge': '#070b09', '--vh-g-muted': '#95a99c',
      },
    },
    // Die Kennung „filz“ bleibt (gespeicherte Einstellungen), das Thema heißt jetzt Turnhalle
    filz: {
      name: 'Turnhalle', hint: 'Blau und kühl', meta: '#e5eaf0', swatch: ['#e5eaf0', '#1b2638', '#24529f'],
      vars: {
        '--vh-board': '#e5eaf0', '--vh-surface': '#f7f9fb', '--vh-surface-2': '#dde3ea', '--vh-ink': '#141c26',
        '--vh-ink-soft': '#536173', '--vh-line': '#cbd3dd', '--vh-line-strong': '#a7b2c0', '--vh-table': '#1d2a3e',
        '--vh-table-2': '#26354d', '--vh-letter': '#eef1f6', '--vh-shadow': 'rgba(20, 28, 38, .18)', '--vh-edge': '#0e1522',
        '--vh-club': '#24529f',
        '--vh-g-bg': '#1b2638', '--vh-g-panel': '#243149', '--vh-g-panel2': '#2d3b56', '--vh-g-line': '#3a4a68',
        '--vh-g-input': '#172133', '--vh-g-edge': '#0e1522', '--vh-g-muted': '#a3aec4',
      },
    },
    bonbon: {
      name: 'Bonbon', hint: 'Bunt', meta: '#f7eef6', swatch: ['#f7eef6', '#3d1d4b', '#d6457c'],
      vars: {
        '--vh-board': '#f7eef6', '--vh-surface': '#fffafd', '--vh-surface-2': '#f0e1ee', '--vh-ink': '#2b1530',
        '--vh-ink-soft': '#6e5374', '--vh-line': '#ead6e6', '--vh-line-strong': '#d4b5cf', '--vh-table': '#4a2259',
        '--vh-table-2': '#5a2c6b', '--vh-letter': '#fbeef8', '--vh-shadow': 'rgba(74, 34, 89, .2)', '--vh-edge': '#220e2c',
        '--vh-club': '#b8336a',
        '--vh-g-bg': '#3d1d4b', '--vh-g-panel': '#4b2759', '--vh-g-panel2': '#5a3169', '--vh-g-line': '#6d4280',
        '--vh-g-input': '#341842', '--vh-g-edge': '#220e2c', '--vh-g-muted': '#dcc6e4',
      },
    },
    kontrast: {
      name: 'Kontrast', hint: 'Gut lesbar', meta: '#ffffff', swatch: ['#ffffff', '#000000', '#0040c0'],
      vars: {
        '--vh-board': '#ffffff', '--vh-surface': '#ffffff', '--vh-surface-2': '#ececec', '--vh-ink': '#000000',
        '--vh-ink-soft': '#1f1f1f', '--vh-line': '#000000', '--vh-line-strong': '#000000', '--vh-table': '#000000',
        '--vh-table-2': '#1c1c1c', '--vh-letter': '#ffffff', '--vh-shadow': 'rgba(0, 0, 0, .35)', '--vh-edge': '#000000',
        '--vh-club': '#0040c0',
        '--vh-g-bg': '#000000', '--vh-g-panel': '#141414', '--vh-g-panel2': '#262626', '--vh-g-line': '#8c8c8c',
        '--vh-g-input': '#0d0d0d', '--vh-g-edge': '#000000', '--vh-g-muted': '#e6e6e6', '--vh-g-text': '#ffffff',
      },
    },
  };
  var OPTIONS = {
    theme: Object.keys(THEMES),
    night: ['off', 'auto'],   // abends: Thema behalten oder dem Gerät folgen (dunkel = Nachtschicht)
    font: ['play', 'calm'],   // schmal (Barlow Condensed) oder breit (Barlow) für Überschriften
    size: ['m', 'l'],         // normal oder groß
    motion: ['full', 'less'], // alle Animationen oder weniger
    turn: ['hold', 'free'],   // Handy: Hochformat halten oder frei drehen
  };
  var DEFAULTS = { theme: 'vereinsheim', night: 'off', font: 'play', size: 'm', motion: 'full', turn: 'hold' };

  function clean(p) {
    var out = {};
    for (var k in DEFAULTS) out[k] = p && OPTIONS[k].indexOf(p[k]) >= 0 ? p[k] : DEFAULTS[k];
    return out;
  }
  function read() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  function write() {
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) {}
  }

  var prefs = clean(read());
  var mm = window.matchMedia ? window.matchMedia.bind(window) : null;
  var darkMq = mm ? mm('(prefers-color-scheme: dark)') : null;
  var setVars = [];
  var listeners = [];

  // „Weniger Animationen“: Skripte fragen prefers-reduced-motion ab – die Antwort
  // passen wir an, damit Konfetti, Würfelrollen & Co. überall still bleiben.
  if (mm) {
    window.matchMedia = function (q) {
      if (prefs.motion === 'less' && /prefers-reduced-motion\s*:\s*reduce/.test(String(q))) {
        var fake = { matches: true, media: String(q), onchange: null };
        fake.addListener = fake.removeListener = fake.addEventListener = fake.removeEventListener = function () {};
        fake.dispatchEvent = function () { return false; };
        return fake;
      }
      return mm(q);
    };
  }

  var MOTION_CSS = '*,*::before,*::after{animation-duration:.01ms!important;animation-delay:0s!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}' +
    '::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none!important}.vh-confetti{display:none!important}';

  function themeId() {
    return prefs.night === 'auto' && darkMq && darkMq.matches ? 'nacht' : prefs.theme;
  }
  function apply() {
    var id = themeId();
    var t = THEMES[id];
    setVars.forEach(function (k) { root.style.removeProperty(k); });
    setVars = [];
    var vars = Object.assign({}, t.vars);
    if (prefs.font === 'calm') {
      vars['--vh-display'] = '"Barlow", system-ui, -apple-system, "Segoe UI", sans-serif';
      vars['--vh-g-display'] = vars['--vh-display'];
    }
    Object.keys(vars).forEach(function (k) { root.style.setProperty(k, vars[k]); setVars.push(k); });
    root.setAttribute('data-theme', id);
    root.setAttribute('data-font', prefs.font);
    root.setAttribute('data-motion', prefs.motion);
    root.setAttribute('data-size', prefs.size);
    root.setAttribute('data-turn', prefs.turn);
    turnLock();
    root.style.fontSize = prefs.size === 'l' ? '112.5%' : '';
    root.style.colorScheme = t.dark ? 'dark' : '';
    var st = document.getElementById('vh-look-css');
    if (prefs.motion === 'less') {
      if (!st) {
        st = document.createElement('style');
        st.id = 'vh-look-css';
        (document.head || root).appendChild(st);
      }
      st.textContent = MOTION_CSS;
    } else if (st) st.textContent = '';
    metaColor();
  }
  /* ---------- Hochformat halten (Handys) ----------
     Webseiten dürfen die Drehung nur als installierte App sperren (Android).
     Überall sonst zeigt ein Hinweis „Handy hochkant halten“, sobald ein Handy
     quer liegt. Seiten, auf denen quer sinnvoll ist (Montagsmaler), erlauben es
     mit VHLook.allowTurn(true). */
  var TURN_MQ = '(orientation: landscape) and (max-height: 500px) and (pointer: coarse)';
  var turnAllowed = false;
  function turnLock() {
    var o = screen.orientation;
    if (!o || !o.lock || !mm) return;
    var phone = Math.min(screen.width, screen.height) < 500;
    var app = mm('(display-mode: standalone)').matches || mm('(display-mode: fullscreen)').matches;
    if (!phone || !app) return;
    try {
      if (prefs.turn === 'hold' && !turnAllowed) o.lock('portrait').catch(function () {});
      else if (o.unlock) o.unlock();
    } catch (e) {}
  }
  var TURN_CSS =
    '.vh-turn{display:none}' +
    '@media ' + TURN_MQ + '{html[data-turn=hold]:not(.vh-turn-ok):not(.vh-turn-page) .vh-turn{display:grid}}' +
    '.vh-turn{position:fixed;inset:0;z-index:2147483000;place-items:center;padding:1.5rem;text-align:center;' +
    'background:var(--vh-board,#e6ebe3);color:var(--vh-ink,#16201b);font:600 1.05rem/1.4 var(--vh-body,system-ui,sans-serif)}' +
    '.vh-turn svg{width:64px;height:64px;margin:0 auto .8rem;display:block;color:var(--vh-club,#1f6b4a);animation:vh-turn-r 2.4s ease-in-out infinite}' +
    '@keyframes vh-turn-r{0%,25%{transform:rotate(-90deg)}55%,100%{transform:rotate(0)}}' +
    '.vh-turn p{margin:0 0 .3rem}.vh-turn small{display:block;font-weight:400;opacity:.75;margin-bottom:1rem}' +
    '.vh-turn button{font:inherit;font-size:.92rem;padding:.55rem 1rem;border-radius:999px;border:1.5px solid currentColor;background:transparent;color:inherit;cursor:pointer}' +
    '@media (prefers-reduced-motion: reduce){.vh-turn svg{animation:none}}' +
    'html[data-motion=less] .vh-turn svg{animation:none}';
  function turnHint() {
    if (document.querySelector('.vh-turn') || !document.body) return;
    try { if (sessionStorage.getItem('vh-turn-ok')) root.classList.add('vh-turn-ok'); } catch (e) {}
    var st = document.createElement('style');
    st.textContent = TURN_CSS;
    document.head.appendChild(st);
    var d = document.createElement('div');
    d.className = 'vh-turn';
    d.setAttribute('role', 'status');
    d.innerHTML = '<div><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" aria-hidden="true"><rect x="14" y="4" width="20" height="40" rx="4"/><path d="M21 38h6"/></svg>' +
      '<p>Bitte das Handy hochkant halten</p><small>Das Vereinsheim ist fürs Hochformat gebaut. Unter „Aussehen“ kannst du das abschalten.</small>' +
      '<button type="button">Diesmal quer nutzen</button></div>';
    d.querySelector('button').onclick = function () {
      root.classList.add('vh-turn-ok');
      try { sessionStorage.setItem('vh-turn-ok', '1'); } catch (e) {}
    };
    document.body.appendChild(d);
  }
  document.addEventListener('DOMContentLoaded', turnHint);

  /* ---------- Kein Zoom durch Doppeltippen ----------
     „manipulation“ erlaubt Wischen und Zwei-Finger-Zoom, schaltet aber das
     Vergrößern per Doppeltipp ab (und die kurze Klick-Verzögerung gleich mit).
     Elemente mit eigener Regel (Spielfelder mit touch-action: none) behalten sie. */
  var tap = document.createElement('style');
  tap.id = 'vh-tap';
  tap.textContent = '*{touch-action:manipulation}';
  (document.head || root).appendChild(tap);
  /* iPhone/iPad: beim Antippen kleiner Eingabefelder nicht automatisch hineinzoomen.
     iOS ignoriert maximum-scale für das Zoomen mit zwei Fingern – das bleibt also möglich.
     Android bekommt den Zusatz nicht, dort würde er auch das Fingerzoomen sperren. */
  var ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function noFocusZoom() {
    var m = document.querySelector('meta[name="viewport"]');
    if (!ios || !m || /maximum-scale/.test(m.content)) return;
    m.content += ', maximum-scale=1';
  }
  noFocusZoom();
  document.addEventListener('DOMContentLoaded', noFocusZoom);
  // Am Handy: Fußleiste ausblenden, solange getippt wird (sonst sitzt sie über der Tastatur)
  document.addEventListener('focusin', function (e) {
    var t = e.target;
    if (t && (t.tagName === 'TEXTAREA' || t.isContentEditable || (t.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|range|color|file)$/.test(t.type)))) root.classList.add('vh-typing');
  });
  document.addEventListener('focusout', function () { root.classList.remove('vh-typing'); });

  function metaColor() {
    var m = document.querySelector('meta[name="theme-color"]');
    if (!m) return;
    if (!m.hasAttribute('data-orig')) m.setAttribute('data-orig', m.getAttribute('content') || '');
    var id = themeId();
    m.setAttribute('content', id === 'vereinsheim' ? m.getAttribute('data-orig') : THEMES[id].meta);
  }

  function push() {
    if (!api.account) return;
    try {
      fetch('/api/konto/prefs', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ look: prefs }),
      }).catch(function () {});
    } catch (e) {}
  }
  function changed() {
    write();
    apply();
    listeners.forEach(function (fn) { try { fn(api.get()); } catch (e) {} });
  }

  var api = {
    THEMES: THEMES,
    OPTIONS: OPTIONS,
    DEFAULTS: DEFAULTS,
    account: false,
    get: function () { return Object.assign({}, prefs); },
    current: themeId,
    /** Einstellung ändern (z. B. { theme: 'nacht' }); mit Konto auch dort speichern. */
    set: function (next) {
      prefs = clean(Object.assign({}, prefs, next));
      changed();
      push();
    },
    /** Stand vom Konto übernehmen (nach dem Anmelden bzw. auf einem neuen Gerät). */
    sync: function (server) {
      api.account = true;
      if (!server) {
        // Noch nichts am Konto gespeichert: die Wahl dieses Geräts mitnehmen
        if (JSON.stringify(prefs) !== JSON.stringify(DEFAULTS)) push();
        return;
      }
      var c = clean(server);
      if (JSON.stringify(c) === JSON.stringify(prefs)) return;
      prefs = c;
      changed();
    },
    onChange: function (fn) { listeners.push(fn); },
  };
  api.allowTurn = function (on) {
    turnAllowed = !!on;
    root.classList.toggle('vh-turn-page', turnAllowed);
    turnLock();
  };
  window.VHLook = api;

  apply();
  if (darkMq) {
    var re = function () { if (prefs.night === 'auto') changed(); };
    if (darkMq.addEventListener) darkMq.addEventListener('change', re); else if (darkMq.addListener) darkMq.addListener(re);
  }
  document.addEventListener('DOMContentLoaded', metaColor);
  // Andere Tabs: Änderungen sofort übernehmen
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY) return;
    prefs = clean(read());
    apply();
    listeners.forEach(function (fn) { try { fn(api.get()); } catch (er) {} });
  });
  // Kopfzeile: Name (und wartende Konten) aus dem Zwischenspeicher eintragen.
  // Die Seiten rufen VHHead() direkt nach </header> auf – also vor dem ersten
  // Bild. So springt die Kopfzeile beim Seitenwechsel nicht von „Anmelden“ auf
  // den Namen. /shared/account-link.js prüft danach beim Server nach.
  function headShow(a, v) {
    a.textContent = '';
    if (v) {
      var ini = String(v.name || '?').trim().split(/\s+/);
      var av = document.createElement('span');
      av.className = 'vh-acc-av';
      av.setAttribute('aria-hidden', 'true');
      av.textContent = (ini.length > 1 ? Array.from(ini[0])[0] + Array.from(ini[ini.length - 1])[0] : Array.from(ini[0]).slice(0, 2).join('')).toUpperCase();
      a.appendChild(av);
    }
    var nm = document.createElement('span');
    nm.className = v ? 'vh-acc-name' : 'vh-acc-login';
    nm.textContent = v ? v.name : 'Anmelden';
    a.appendChild(nm);
    a.title = v ? 'Mein Konto' : '';
    var p = (v && v.pending) || 0, f = (v && v.fb) || 0;
    a.href = p > 0 ? '/konto/#users' : f > 0 ? '/konto/#feedback' : '/konto/';
    if (p + f > 0) {
      var b = document.createElement('span');
      b.className = 'vh-badge';
      b.textContent = String(p + f);
      b.title = [p ? p + ' Konto/Konten warten auf Freischaltung' : '', f ? f + ' neue Rückmeldung(en)' : ''].filter(Boolean).join(', ');
      a.appendChild(b);
    }
  }
  function headCache(v) {
    try {
      if (v === undefined) return JSON.parse(localStorage.getItem('vh-me') || 'null');
      if (v) localStorage.setItem('vh-me', JSON.stringify(v)); else localStorage.removeItem('vh-me');
    } catch (er) {}
    return null;
  }
  // Symbole und Kurznamen für die Fußleiste am Handy (die Seiten liefern nur Text)
  var NAV = [
    ['/woelfe', 'WoWölfe', '<path d="M19.5 14.6A8 8 0 1 1 9.4 4.5a6.5 6.5 0 0 0 10.1 10.1z"/><path d="M16.5 4.5v3M15 6h3"/>'],
    ['/quiz', 'Quiz', '<path d="M4.5 5h15v10.5H10L5.5 19.5V15.5h-1z"/><path d="M10 8.6a2.1 2.1 0 1 1 2.8 2c-.5.2-.8.6-.8 1.1v.3"/><path d="M12 14.2v.1"/>'],
    ['/spiele', 'Spiele', '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M8.6 8.6h.01M15.4 8.6h.01M12 12h.01M8.6 15.4h.01M15.4 15.4h.01" stroke-width="2.8"/>'],
    ['/raetsel', 'Rätsel', '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M14 16.5l2 2 3.5-4"/>'],
    ['/tischtennis', 'Turniere', '<path d="M8 4.5h8V9a4 4 0 0 1-8 0z"/><path d="M8 6.5H5.5a2.5 2.5 0 0 0 2.6 3.4M16 6.5h2.5a2.5 2.5 0 0 1-2.6 3.4M12 13v3.5M9 20h6M10 16.5h4"/>'],
  ];
  var svg = function (cls, d) { return '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + d + '</svg>'; };
  function headNav(h) {
    var nav = h.querySelector('nav');
    if (nav && !nav.dataset.vhNav) {
      nav.dataset.vhNav = '1';
      nav.setAttribute('aria-label', 'Bereiche');
      nav.style.setProperty('--n', String(nav.children.length || 5));
      Array.prototype.forEach.call(nav.querySelectorAll('a'), function (a) {
        var href = a.getAttribute('href') || '';
        var hit = NAV.filter(function (n) { return href.indexOf(n[0]) === 0; })[0];
        var full = a.textContent.trim();
        a.innerHTML = (hit ? svg('vh-nav-ic', hit[2]) : '') + '<span class="vh-nav-txt">' + full.replace(/[&<]/g, '') + '</span>' +
          '<span class="vh-nav-short" aria-hidden="true">' + (hit ? hit[1] : full).replace(/[&<]/g, '') + '</span>';
        if (a.classList.contains('is-active')) a.setAttribute('aria-current', 'page');
      });
    }
    var b = h.querySelector('.vh-look-btn');
    if (b && !b.querySelector('svg')) {
      b.innerHTML = svg('vh-look-ic', '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1 0 1.6-.8 1.3-1.7-.3-1 .3-1.8 1.3-1.8h2a3.9 3.9 0 0 0 3.9-3.9c0-5-3.8-9.6-8.5-9.6z"/><path d="M7.8 11.2h.01M10.2 7.6h.01M14.4 7.6h.01" stroke-width="2.6"/>') + '<span class="vh-look-txt">Aussehen</span>';
    }
  }
  window.VHHead = function () {
    var h = document.querySelector('.vh-header');
    if (!h) return;
    headNav(h);
    var a = h.querySelector('.vh-account');
    if (a) headShow(a, headCache());
  };
  window.VHHead.nav = headNav;
  window.VHHead.show = headShow;
  window.VHHead.cache = headCache;
})();

/* „Gerade offen“: Liste offener Gruppenspiele und Punkt am Reiter Spielegalerie.
   Wird auf jeder Seite mit Kopfzeile nachgeladen, damit nichts den Seitenaufbau bremst. */
(function () {
  function add() {
    if (window.VHOffen || !document.querySelector('.vh-header') || document.querySelector('script[src="/shared/offen.js"]')) return;
    var s = document.createElement('script');
    s.src = '/shared/offen.js';
    s.async = true;
    document.head.appendChild(s);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add);
  else add();
})();
