/* „Gerade offen“: Gruppenspiel-Räume, in denen gerade jemand ist.
   Jedes Element mit [data-offen] bekommt die Liste; leer bleibt es unsichtbar.
   Aktualisiert sich alle 15 Sekunden, solange die Seite sichtbar ist. */
(function () {
  'use strict';
  var PALETTE = ['#e05252', '#3f7be0', '#22a06b', '#d99a00', '#8a5cf0', '#e0658f', '#1aa3a3', '#c4622d'];
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var colorFor = function (name) { var h = 0; for (var ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; };
  var initials = function (name) { var p = name.trim().split(/\s+/); return (p.length > 1 ? [...p[0]][0] + [...p[p.length - 1]][0] : [...p[0]].slice(0, 2).join('')).toUpperCase(); };
  var last = null, timer = null, busy = false;

  function card(r) {
    var who = r.host ? 'bei ' + r.host : r.tv ? 'am Fernseher' : '';
    var faces = r.names.map(function (n) { return '<span class="vo-av" style="--c:' + colorFor(n) + '" title="' + esc(n) + '">' + esc(initials(n)) + '</span>'; }).join('');
    var more = r.players > r.names.length ? '<span class="vo-more">+' + (r.players - r.names.length) + '</span>' : '';
    var count = r.players === 1 ? '1 Person' : r.players + ' Personen';
    return '<li class="vo-room' + (r.lobby ? ' lobby' : '') + '">' +
      '<div class="vo-text"><p class="vo-game"><b>' + esc(r.gameName) + '</b>' + (who ? ' ' + esc(who) : '') + '</p>' +
      '<p class="vo-state"><span class="vo-label">' + esc(r.label) + '</span><span class="vo-faces" aria-label="' + esc(count + ': ' + r.names.join(', ')) + '">' + faces + more + '</span></p></div>' +
      '<a class="vo-go" href="/spiele/gruppe/?room=' + encodeURIComponent(r.code) + '">' + (r.lobby ? 'Mitspielen' : 'Dazukommen') + '<span class="vh-sr"> – ' + esc(r.gameName) + ', Raum ' + esc(r.code) + '</span></a></li>';
  }

  function paint(rooms) {
    var sig = JSON.stringify(rooms);
    document.querySelectorAll('[data-offen]').forEach(function (el) {
      if (el.dataset.sig === sig) return;
      el.dataset.sig = sig;
      el.hidden = !rooms.length;
      el.innerHTML = rooms.length ? '<section class="vh-offen" aria-label="Gerade offen"><h2 class="vo-title"><span class="vo-dot" aria-hidden="true"></span>Gerade offen</h2><ul class="vo-list">' + rooms.map(card).join('') + '</ul></section>' : '';
    });
    var n = rooms.length;
    document.querySelectorAll('.vh-header nav a[href="/spiele/"]').forEach(function (a) {
      a.classList.toggle('vh-live', n > 0);
      var sr = a.querySelector('.vh-live-sr');
      if (n && !sr) { sr = document.createElement('span'); sr.className = 'vh-sr vh-live-sr'; a.appendChild(sr); }
      if (sr) sr.textContent = n ? (n === 1 ? ' (1 Gruppenspiel offen)' : ' (' + n + ' Gruppenspiele offen)') : '';
    });
    try { window.dispatchEvent(new CustomEvent('vh-offen', { detail: rooms })); } catch (e) {}
  }

  function load() {
    if (busy || document.visibilityState !== 'visible') return;
    busy = true;
    fetch('/api/spiele/party/open', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && Array.isArray(d.rooms)) { last = d.rooms; paint(last); } })
      .catch(function () {})
      .then(function () { busy = false; });
  }
  function schedule() {
    clearInterval(timer);
    // Mit Liste auf der Seite alle 15 Sekunden, sonst nur für den Punkt am Reiter jede Minute
    timer = setInterval(load, document.querySelector('[data-offen]') ? 15000 : 60000);
  }

  window.VHOffen = {
    // nach dem Neuzeichnen einer Seite: vorhandene Liste sofort einsetzen, dann frisch laden
    refresh: function () { if (last) { document.querySelectorAll('[data-offen]').forEach(function (el) { el.dataset.sig = ''; }); paint(last); } load(); schedule(); },
  };
  document.addEventListener('visibilitychange', load);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { load(); schedule(); });
  else { load(); schedule(); }
})();
