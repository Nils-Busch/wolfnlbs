/* Feedback-Seite: Art wählen, schreiben, abschicken. Die Seite, von der man
   kam, steht in ?von=/pfad (der Link unten auf jeder Seite setzt sie). */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const form = $('fbForm');
  const von = new URLSearchParams(location.search).get('von') || '';
  const page = /^\/[^/]/.test(von) || von === '/' ? von.slice(0, 200) : '';
  if (page) {
    $('fbVon').hidden = false;
    $('fbVon').textContent = `Gesendet von der Seite ${page}`;
    $('fbZurueck').href = page;
  }
  // Angemeldet: Name kommt vom Konto
  const me = window.VHHead && window.VHHead.cache();
  if (me && me.name) $('fbNameField').hidden = true;
  fetch('/api/konto/auth/me', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => { $('fbNameField').hidden = !!(d && d.user); })
    .catch(() => {});
  form.text.addEventListener('input', () => { $('fbCount').textContent = `${form.text.value.length} / 2000`; });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = form.text.value.trim();
    if (text.length < 3) { $('fbErr').textContent = 'Schreib bitte ein paar Worte dazu.'; form.text.focus(); return; }
    $('fbErr').textContent = '';
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      const r = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: form.kind.value, text, name: form.name.value.trim(), page }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(r.status === 429 ? 'Gerade kamen viele Nachrichten von hier. Versuch es in ein paar Minuten wieder.' : data.error || 'Senden hat nicht geklappt.');
      form.reset();
      $('fbCount').textContent = '0 / 2000';
      $('fbZettel').hidden = true;
      $('fbDanke').hidden = false;
      $('fbDanke').focus();
    } catch (err) {
      $('fbErr').textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });
  $('fbNochmal').addEventListener('click', () => {
    $('fbDanke').hidden = true;
    $('fbZettel').hidden = false;
    form.text.focus();
  });
})();
