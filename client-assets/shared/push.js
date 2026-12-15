/* Benachrichtigungen (Web-Push) für dieses Gerät.
 *   VHPush.state()            -> 'unsupported' | 'ios-install' | 'denied' | 'on' | 'off'
 *   VHPush.enable(topics?)    -> fragt den Browser, meldet das Gerät an, gibt die Abo-ID zurück
 *   VHPush.disable()          -> abmelden
 *   VHPush.id()               -> Abo-ID dieses Geräts oder null
 *   VHPush.test()             -> Probe-Nachricht
 * Die Abo-ID liegt in localStorage („vh-push“). Spiele merken sich nur diese ID. */
(function () {
  'use strict';
  const KEY = 'vh-push';
  const get = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
  const set = (v) => { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch { /* privat */ } };
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  function urlKey(b64) {
    const s = b64.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  }
  async function api(path, body) {
    const r = await fetch('/api/push' + path, body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) }
      : { credentials: 'same-origin' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Benachrichtigungen gehen gerade nicht.');
    return d;
  }

  function state() {
    if (!supported) return ios && !standalone ? 'ios-install' : 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    return get() && Notification.permission === 'granted' ? 'on' : 'off';
  }

  async function enable(topics) {
    if (!supported) throw new Error(ios ? 'Auf dem iPhone gehen Benachrichtigungen nur, wenn das Vereinsheim zum Home-Bildschirm hinzugefügt ist.' : 'Dieser Browser kann keine Benachrichtigungen.');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Benachrichtigungen wurden nicht erlaubt. Du kannst das in den Browser-Einstellungen ändern.');
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const { publicKey } = await api('/key');
    let sub = await reg.pushManager.getSubscription();
    // Altes Abo mit anderem Schlüssel ersetzen
    if (sub && sub.options && sub.options.applicationServerKey) {
      const k = new Uint8Array(sub.options.applicationServerKey);
      const want = urlKey(publicKey);
      if (k.length !== want.length || k.some((b, i) => b !== want[i])) { await sub.unsubscribe(); sub = null; }
    }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlKey(publicKey) });
    const prev = get();
    const d = await api('/subscribe', { subscription: sub.toJSON(), topics: topics || (prev && prev.topics) || [] });
    set({ id: d.id, topics: d.topics });
    window.dispatchEvent(new CustomEvent('vh-push', { detail: { id: d.id } }));
    return d.id;
  }

  async function disable() {
    const prev = get();
    set(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg && (await reg.pushManager.getSubscription());
      if (sub) await sub.unsubscribe();
    } catch { /* egal */ }
    if (prev) await api('/unsubscribe', { id: prev.id }).catch(() => {});
    window.dispatchEvent(new CustomEvent('vh-push', { detail: { id: null } }));
  }

  // Abo beim Server noch bekannt? (z. B. nach Abmelden auf einem anderen Weg)
  async function check() {
    const prev = get();
    if (!prev) return null;
    const d = await api('/status?id=' + encodeURIComponent(prev.id)).catch(() => null);
    if (d && !d.exists) { set(null); return null; }
    if (d && d.topics) set({ id: prev.id, topics: d.topics });
    return get();
  }

  window.VHPush = {
    state,
    enable,
    disable,
    check,
    id: () => (state() === 'on' ? get().id : null),
    topics: () => (get() && get().topics) || [],
    test: () => api('/test', { id: get() && get().id }),
    ios,
    standalone,
  };
})();
