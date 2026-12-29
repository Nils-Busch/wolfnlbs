'use strict';
/* Liveansicht für einen Bildschirm: laufende Tische, nächste Spiele, Tabellen
   bzw. Turnierbaum und letzte Ergebnisse. Aktualisiert sich alle 5 Sekunden,
   die rechte Spalte blättert alle 12 Sekunden weiter. */

const app = document.getElementById('app');
const REFRESH_MS = 5000;
const ROTATE_MS = 12000;
const L = { id: null, data: null, page: 0, pages: [], lastOk: 0, timers: [], turned: false, seenTables: null, calls: [], calling: false, champShown: null, drawing: false, drawSeen: 0 };
const isLive = (m) => !!m.live && m.status === 'pending';

function currentId() {
  const m = location.hash.match(/t=(\d+)/) || location.search.match(/[?&]t=(\d+)/);
  return m ? Number(m[1]) : null;
}

function clock() {
  return new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

function nameOf(P, id) {
  return P[id] ? esc(P[id].name) : '<span style="color:var(--muted)">offen</span>';
}

function winnerId(d) {
  if (d.tournament.status !== 'finished') return null;
  if (d.tournament.format === 'league') return d.standings[0]?.rows[0]?.player_id;
  if (d.tournament.double_elim) {
    const gf1 = d.matches.find((m) => m.bracket === 'gf' && m.round === 1);
    const gf2 = d.matches.find((m) => m.bracket === 'gf' && m.round === 2);
    return (gf2 && gf2.status === 'done' ? gf2 : gf1)?.winner_id;
  }
  return d.matches.find((m) => m.phase === 'ko' && !m.next_match_id)?.winner_id;
}

function sortMatches(a, b) {
  const phase = (m) => (m.phase === 'group' ? 0 : 1);
  return phase(a) - phase(b) || (a.group_no || 0) - (b.group_no || 0) || a.round - b.round || a.position - b.position;
}

/* ---------- rechte Spalte: Seiten zum Durchblättern ---------- */
function buildPages(d) {
  const P = nameMap(d.players);
  const pages = [];
  const fb = isFb(d);
  for (const g of d.standings) {
    const title = d.tournament.format === 'group' ? `Gruppe ${String.fromCharCode(64 + g.group_no)}` : 'Tabelle';
    if (fb) {
      pages.push({
        title,
        html: `<table class="standings"><thead><tr><th>#</th><th class="l">Team</th><th>Sp</th><th>S-U-N</th><th>Tore</th><th>Diff</th><th>Pkt</th></tr></thead><tbody>${g.rows
          .map(
            (r, i) => `<tr class="${d.tournament.format === 'group' && i < d.tournament.advance_per_group ? 'q' : ''}" data-key="r${r.player_id}">
              <td>${i + 1}</td><td class="l">${nameOf(P, r.player_id)}</td><td>${r.played}</td><td>${r.won}-${r.drawn}-${r.lost}</td>
              <td>${r.goalsFor}:${r.goalsAgainst}</td><td>${r.goalsFor - r.goalsAgainst > 0 ? '+' : ''}${r.goalsFor - r.goalsAgainst}</td><td class="pts">${r.points}</td></tr>`
          )
          .join('')}</tbody></table>`,
      });
      continue;
    }
    pages.push({
      title,
      html: `<table class="standings"><thead><tr><th>#</th><th class="l">Spieler</th><th>Sp</th><th>S:N</th><th>Sätze</th><th>Pkt</th></tr></thead><tbody>${g.rows
        .map(
          (r, i) => `<tr class="${d.tournament.format === 'group' && i < d.tournament.advance_per_group ? 'q' : ''}" data-key="r${r.player_id}">
            <td>${i + 1}</td><td class="l">${nameOf(P, r.player_id)}</td><td>${r.played}</td><td>${r.won}:${r.lost}</td>
            <td>${r.setsFor}:${r.setsAgainst}</td><td class="pts">${r.points}</td></tr>`
        )
        .join('')}</tbody></table>`,
    });
  }
  const ko = d.matches.filter((m) => m.phase === 'ko' && m.status !== 'bye');
  if (ko.length) {
    const buckets = d.tournament.double_elim ? ['wb', 'lb', 'gf'] : ['wb'];
    for (const b of buckets) {
      const ms = ko.filter((m) => (m.bracket || 'wb') === b);
      if (!ms.length) continue;
      // Aktuelle Runde = früheste Runde mit offenem Spiel, sonst die letzte.
      const open = ms.filter((m) => m.status === 'pending');
      const round = open.length ? Math.min(...open.map((m) => m.round)) : Math.max(...ms.map((m) => m.round));
      const names = (d.koRoundNames || {})[b] || {};
      const label = names[round] || `Runde ${round}`;
      const prefix = b === 'lb' ? 'Verliererbaum: ' : b === 'gf' ? '' : d.tournament.double_elim ? 'Gewinnerbaum: ' : '';
      pages.push({
        title: prefix + label,
        html: `<div class="bracket-round">${ms
          .filter((m) => m.round === round)
          .sort((a, c) => a.position - c.position)
          .map(
            (m) => `<div class="m">
              <span class="${m.winner_id && m.winner_id === m.player1_id ? 'w' : ''}">${nameOf(P, m.player1_id)}</span>
              <span class="s">${m.status === 'done' ? setScore(m).split(':')[0] : ''}</span>
              <span class="${m.winner_id && m.winner_id === m.player2_id ? 'w' : ''}">${nameOf(P, m.player2_id)}</span>
              <span class="s">${m.status === 'done' ? setScore(m).split(':')[1] : ''}</span>
            </div>`
          )
          .join('')}</div>`,
      });
    }
  }
  if (fb && d.scorers && d.scorers.length) {
    pages.push({
      title: 'Torschützen',
      html: `<table class="standings"><thead><tr><th>#</th><th class="l">Spieler</th><th class="l">Team</th><th>Tore</th></tr></thead><tbody>${d.scorers
        .slice(0, 8)
        .map((x, i) => `<tr><td>${i + 1}</td><td class="l">${esc(x.name)}</td><td class="l" style="color:var(--muted)">${nameOf(P, x.team_id)}</td><td class="pts">${x.goals}</td></tr>`)
        .join('')}</tbody></table>`,
    });
  }
  const done = d.matches.filter((m) => m.status === 'done').sort((a, b) => b.updated_at - a.updated_at).slice(0, 7);
  if (done.length) {
    pages.push({
      title: 'Letzte Ergebnisse',
      html: `<ul class="results">${done
        .map(
          (m) => `<li>
            <span class="${m.winner_id === m.player1_id ? 'w' : ''}">${nameOf(P, m.player1_id)}</span>
            <span class="score">${setScore(m)}</span>
            <span class="r ${m.winner_id === m.player2_id ? 'w' : ''}">${nameOf(P, m.player2_id)}</span>
            <span class="sets">${[esc(setDetail(m)), scorerLine(m)].filter(Boolean).join(' · ')}</span>
          </li>`
        )
        .join('')}</ul>`,
    });
  }
  return pages;
}

function render() {
  const d = L.data;
  if (!d) return;
  const t = d.tournament;
  const P = nameMap(d.players);
  const W = words(d);
  const champ = winnerId(d);

  const ready = d.matches.filter((m) => m.status === 'pending' && m.player1_id && m.player2_id);
  const atTables = ready.filter((m) => m.table_no || isLive(m)).sort((a, b) => (a.table_no || 99) - (b.table_no || 99));
  const next = ready.filter((m) => !m.table_no && !isLive(m)).sort(sortMatches);
  const waiting = d.matches.filter((m) => m.status === 'pending' && !(m.player1_id && m.player2_id)).length;
  const maxTables = 6;
  const maxNext = 7;

  L.pages = buildPages(d);
  if (L.page >= L.pages.length) L.page = 0;
  const page = L.pages[L.page];

  const liveNow = atTables.filter(isLive);
  let main;
  if (t.status === 'draft') {
    main = `<div class="cols" style="grid-template-columns:1fr"><div class="col"><p class="live-empty">Das Turnier startet gleich – ${d.players.length} ${W.entrants} gemeldet.</p></div></div>`;
  } else if (liveNow.length) {
    main = liveLayout(d, P, W, liveNow, atTables.filter((m) => !isLive(m)), next, waiting, page);
  } else {
    main = `<div class="cols">
      <section class="col">
        <h2>${W.tables}</h2>
        ${
          atTables.length
            ? atTables
                .slice(0, maxTables)
                .map(
                  (m) => {
                    const lp = isLive(m) ? liveParts(m) : null;
                    return `<div class="tablecard ${lp ? 'is-live' : ''}" data-key="tc${m.id}"><div class="no">${m.table_no ? `<small>${W.table}</small>${m.table_no}` : '<small>Live</small>●'}</div>
                    <div class="who"><span class="round">${lp ? '<span class="lt">Live</span>' : ''}${esc(matchTitle(m, d))}</span>
                      <span class="pname">${nameOf(P, m.player1_id)}</span><span class="vs">gegen</span><span class="pname">${nameOf(P, m.player2_id)}</span></div>
                    ${lp ? `<div class="ls"><span class="sc"><b data-val="${lp.main[0]}" data-vkey="a${m.id}">${lp.main[0]}</b>:<b data-val="${lp.main[1]}" data-vkey="b${m.id}">${lp.main[1]}</b></span>${lp.cur ? `<small>${lp.setNo}. Satz <em data-val="${lp.cur.join(':')}" data-vkey="c${m.id}">${lp.cur[0]}:${lp.cur[1]}</em></small>` : ''}</div>` : ''}</div>`;
                  }
                )
                .join('') + (atTables.length > maxTables ? `<p class="more">+ ${atTables.length - maxTables} weitere</p>` : '')
            : `<p class="more">Gerade ${isFb(d) ? 'läuft auf keinem Platz ein Spiel' : 'ist kein Tisch belegt'}.${next.length ? ' Die nächsten Spiele stehen rechts daneben.' : ''}</p>`
        }
      </section>
      <section class="col">
        <h2 class="cyan">Als Nächstes</h2>
        ${
          next.length
            ? `<ul class="next">${next
                .slice(0, maxNext)
                .map((m) => `<li data-key="n${m.id}"><span class="round">${esc(matchTitle(m, d))}</span><span class="pair">${nameOf(P, m.player1_id)} – ${nameOf(P, m.player2_id)}</span></li>`)
                .join('')}</ul>${next.length > maxNext ? `<p class="more">+ ${next.length - maxNext} weitere Spiele</p>` : ''}`
            : '<p class="more">Keine weiteren Spiele bereit.</p>'
        }
        ${waiting ? `<p class="more">${waiting} Spiel${waiting === 1 ? '' : 'e'} warten noch auf Sieger aus der Vorrunde.</p>` : ''}
      </section>
      <section class="col">
        ${page ? `<div class="pagebox ${L.turned ? 'turn' : ''}"><h2>${esc(page.title)}${L.pages.length > 1 ? `<span class="page">${L.pages.map((_, i) => `<i class="${i === L.page ? 'on' : ''}"></i>`).join('')}</span>` : ''}</h2>${page.html}</div>` : '<h2>Tabelle</h2><p class="more">Noch keine Ergebnisse.</p>'}
      </section>
    </div>`;
  }

  const stale = Date.now() - L.lastOk > REFRESH_MS * 3;
  const recent = d.matches.filter((m) => m.status === 'done').sort((a, b) => b.updated_at - a.updated_at).slice(0, 8);
  const tick = recent.map((m) => `<span class="ti"><b class="${m.winner_id === m.player1_id ? 'w' : ''}">${nameOf(P, m.player1_id)}</b> ${esc(setScore(m))} <b class="${m.winner_id === m.player2_id ? 'w' : ''}">${nameOf(P, m.player2_id)}</b></span>`).join('');
  const html = `
    <header class="bar"><span class="logo">${W.icon} Live</span><h1>${esc(t.name)}</h1>
      <span class="meta">${esc(modeParts(t).slice(1).join(' · '))}</span>
      <span class="clock">${clock()}</span></header>
    ${main}
    <footer class="ticker ${stale ? 'stale' : ''}"><span class="st"><span class="dot"></span>${stale ? 'Verbindung unterbrochen …' : 'Live'}</span>
      <span class="marq">${tick ? `<span class="marq-in" style="--n:${recent.length}">${tick}${tick}</span>` : '<span class="ti">Die ersten Ergebnisse erscheinen hier.</span>'}</span>
      <span class="host">${esc(location.host)}/tischtennis</span></footer>
    ${champ ? `<div class="champ"><div class="cup"><svg class="cup-ico" viewBox="0 0 100 106" aria-hidden="true"><defs><linearGradient id="cupG" x1="0" x2="1"><stop offset="0" stop-color="#9b6a14"/><stop offset=".32" stop-color="#f4d98a"/><stop offset=".5" stop-color="#e2b94c"/><stop offset="1" stop-color="#94640f"/></linearGradient></defs><path d="M27 28C9 28 9 58 35 62M73 28c18 0 18 30-8 34" fill="none" stroke="url(#cupG)" stroke-width="5" stroke-linecap="round"/><path d="M24 22h52v8c0 26-12 40-26 42-14-2-26-16-26-42z" fill="url(#cupG)"/><rect x="21" y="17" width="58" height="7" rx="3" fill="url(#cupG)"/><path d="M45 72h10l-2 16h-6z" fill="url(#cupG)"/><path d="M33 92h34l4 9H29z" fill="url(#cupG)"/></svg></div><div class="label">Turniersieg</div><div class="name">${esc(P[champ]?.name || '')}</div><div class="t">${esc(t.name)}</div></div>` : ''}`;
  // Laufschrift nicht bei jeder Aktualisierung neu starten
  const oldMarq = app.querySelector('.marq-in');
  const sameTick = oldMarq && oldMarq.dataset.sig === tick;
  const pos = sameTick ? oldMarq.getAnimations()[0]?.currentTime : null;
  morph(app, html);
  L.turned = false;
  const mq = app.querySelector('.marq-in');
  if (mq) { mq.dataset.sig = tick; if (pos != null && mq.getAnimations()[0]) mq.getAnimations()[0].currentTime = pos; }
  if (champ && L.champShown !== champ && window.VH) {
    L.champShown = champ;
    VH.sound?.play('fanfare');
    VH.confetti({ colors: ['#ff2b08', '#3ec2dc', '#ffffff', '#f1c40f'], count: 140 });
  }
  detectCalls(d, P, W);
  maybeDrawShow(d);
}

/* ---------- Große Anzeigetafel für laufende Spiele ----------
   Sobald ein Spiel live gezählt wird, rückt es groß in die Mitte: Namen, gewonnene
   Sätze und die Punkte im aktuellen Satz (Fußball: Tore). Bis zu vier Tafeln,
   daneben klein die übrigen Tische, die nächsten Spiele und die blätternde Spalte. */
const MAX_BOARDS = 4;
function ballBadge(m, d, lp) {
  if (m.fb || !lp.cur) return '';
  const need = (d.tournament.best_of + 1) / 2;
  const [a, b] = lp.cur;
  const lead = a > b ? 0 : b > a ? 1 : -1;
  if (lead < 0 || Math.max(a, b) < 10) return '';
  return lp.main[lead] + 1 === need ? '<span class="bd-ball match">Matchball</span>' : '<span class="bd-ball">Satzball</span>';
}
function board(m, d, P, W) {
  const lp = liveParts(m);
  const fb = !!m.fb;
  const pts = fb ? lp.main : lp.cur;
  const lead = pts[0] > pts[1] ? 1 : pts[1] > pts[0] ? 2 : 0;
  const prev = fb ? [] : ((m.live && m.live.sets) || []).slice(0, -1);
  const mins = m.live && m.live.since ? Math.max(0, Math.floor((Date.now() - m.live.since) / 60000)) : null;
  const row = (idx) => `<div class="bd-row ${lead === idx ? 'lead' : ''}">
      <span class="bd-name">${nameOf(P, idx === 1 ? m.player1_id : m.player2_id)}</span>
      ${fb ? '' : `<span class="bd-sets" title="Sätze"><b data-val="${lp.main[idx - 1]}" data-vkey="bs${idx}${m.id}">${lp.main[idx - 1]}</b></span>`}
      <span class="bd-pts"><b data-val="${pts[idx - 1]}" data-vkey="bp${idx}${m.id}">${pts[idx - 1]}</b></span>
    </div>`;
  return `<article class="board ${fb ? 'fb' : ''}" data-key="bd${m.id}">
    <header class="bd-head"><span class="lt">Live</span><span class="bd-t">${esc(matchTitle(m, d))}</span>
      ${m.table_no ? `<span class="bd-no">${esc(W.table)} ${m.table_no}</span>` : ''}</header>
    <div class="bd-cols">${fb ? '<span></span><span>Tore</span>' : '<span></span><span>Sätze</span><span>Punkte</span>'}</div>
    ${row(1)}${row(2)}
    <footer class="bd-foot">${fb ? '' : `<span>${lp.setNo}. Satz</span>${ballBadge(m, d, lp)}`}
      ${prev.length ? `<span class="bd-prev">${prev.map(([a, b]) => `${a}:${b}`).join(' · ')}</span>` : ''}
      ${mins != null ? `<span class="bd-min">seit ${mins} Min.</span>` : ''}</footer>
  </article>`;
}
function liveLayout(d, P, W, live, others, next, waiting, page) {
  const shown = live.slice(0, MAX_BOARDS);
  const rest = [...live.slice(MAX_BOARDS), ...others];
  const k = shown.length === 1 ? 4 : 2; // bei mehreren Tafeln weniger Platz darunter
  const tables = rest.length
    ? `<div><h2>${esc(W.tables)}</h2><ul class="mini">${rest.slice(0, k).map((m) => `<li data-key="tc${m.id}"><span class="mno">${m.table_no ? `${esc(W.table)} ${m.table_no}` : 'Live'}</span><span class="pair">${nameOf(P, m.player1_id)} – ${nameOf(P, m.player2_id)}</span>${isLive(m) ? `<span class="msc">${esc(liveText(m))}</span>` : ''}</li>`).join('')}</ul>${rest.length > k ? `<p class="more">+ ${rest.length - k} weitere</p>` : ''}</div>`
    : '';
  const nextBox = `<div class="next-col"><h2 class="cyan">Als Nächstes</h2>${
    next.length
      ? `<ul class="mini">${next.slice(0, k).map((m) => `<li data-key="n${m.id}"><span class="mno">${esc(matchTitle(m, d))}</span><span class="pair">${nameOf(P, m.player1_id)} – ${nameOf(P, m.player2_id)}</span></li>`).join('')}</ul>${next.length > k ? `<p class="more">+ ${next.length - k} weitere Spiele</p>` : ''}`
      : `<p class="more">${waiting ? `${waiting} Spiel${waiting === 1 ? '' : 'e'} warten auf Sieger.` : 'Keine weiteren Spiele bereit.'}</p>`
  }</div>`;
  return `<div class="cols has-live">
    <section class="col boards-col">
      <div class="boards n${shown.length}">${shown.map((m) => board(m, d, P, W)).join('')}</div>
      <div class="sub ${tables ? '' : 'only-next'}">${tables}${nextBox}</div>
    </section>
    <section class="col">
      ${page ? `<div class="pagebox ${L.turned ? 'turn' : ''}"><h2>${esc(page.title)}${L.pages.length > 1 ? `<span class="page">${L.pages.map((_, i) => `<i class="${i === L.page ? 'on' : ''}"></i>`).join('')}</span>` : ''}</h2>${page.html}</div>` : '<h2>Tabelle</h2><p class="more">Noch keine Ergebnisse.</p>'}
    </section>
  </div>`;
}

/* ---------- Auslosung als Show ----------
   Nach dem Start (oder „Auslosung auf dem Bildschirm zeigen“ in der Turnierleitung)
   werden die Namen nacheinander aus der Lostrommel gezogen und fliegen an ihren
   Platz: erste Runde im K.-o., Gruppen oder erste Runde der Liga. Klick oder Taste
   überspringt. Jede Auslosung läuft auf einem Bildschirm nur einmal. */
const DRAW_FRESH_MS = 10 * 60_000;
function maybeDrawShow(d) {
  const at = d.tournament.draw_show_at || 0;
  if (!at || d.tournament.status === 'draft' || Date.now() - at > DRAW_FRESH_MS || L.drawing) return;
  const key = `tt-drawshow-${d.tournament.id}`;
  let seen = 0;
  try { seen = Number(localStorage.getItem(key)) || 0; } catch {}
  if (seen >= at || L.drawSeen >= at) return;
  L.drawSeen = at;
  try { localStorage.setItem(key, String(at)); } catch {}
  const plan = drawFromData(d);
  if (plan) runDrawShow(d, plan);
}
function drawFromData(d) {
  const t = d.tournament;
  if (t.format === 'group') {
    const gs = [...new Set(d.players.map((p) => p.group_no).filter(Boolean))].sort((a, b) => a - b);
    if (!gs.length) return null;
    return { kind: 'groups', groups: gs.map((g) => d.players.filter((p) => p.group_no === g).map((p) => p.id)) };
  }
  const first = t.format === 'league'
    ? d.matches.filter((m) => m.phase === 'group' && m.round === 1)
    : d.matches.filter((m) => m.phase === 'ko' && (m.bracket || 'wb') === 'wb' && m.round === 1);
  if (!first.length) return null;
  // Freilos: Der Sieger steht schon im Spiel, das zweite Feld bleibt leer.
  const pairs = first.sort((a, b) => a.position - b.position).map((m) => [m.player1_id ?? null, m.player2_id ?? null]);
  return { kind: t.format === 'league' ? 'league' : 'ko', pairs };
}
function runDrawShow(d, plan) {
  const P = nameMap(d.players);
  const W = words(d);
  const nm = (id) => (id == null ? null : P[id]?.name || '?');
  // Felder in Ziehreihenfolge
  const slots = [];
  let html;
  if (plan.kind === 'groups') {
    const size = Math.max(...plan.groups.map((g) => g.length));
    html = `<div class="ds-groups" style="--cols:${plan.groups.length};--rows:${size}">${plan.groups
      .map((g, k) => `<div class="ds-group"><h3>Gruppe ${String.fromCharCode(65 + k)}</h3>${g.map(() => '<div class="ds-slot"></div>').join('')}</div>`)
      .join('')}</div>`;
    // reihum ziehen: erst je Gruppe der erste, dann der zweite …
    for (let r = 0; r < size; r++) plan.groups.forEach((g, k) => { if (g[r] !== undefined) slots.push({ sel: [k, r], name: nm(g[r]) }); });
  } else {
    const n = plan.pairs.length;
    const cols = n <= 2 ? n : n <= 4 ? 2 : n <= 6 || n === 9 ? 3 : 4;
    html = `<div class="ds-pairs" style="--cols:${cols};--rows:${Math.ceil(n / cols)}">${plan.pairs
      .map((_, i) => `<div class="ds-pair"><span class="ds-nr">Spiel ${i + 1}</span><div class="ds-slot"></div><span class="ds-vs">gegen</span><div class="ds-slot"></div></div>`)
      .join('')}</div>`;
    plan.pairs.forEach((p, i) => p.forEach((id, j) => slots.push({ sel: [i, j], name: nm(id) })));
  }
  const el = document.createElement('div');
  el.className = 'drawshow';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Auslosung');
  el.innerHTML = `<header class="ds-head"><span class="ds-k">Auslosung</span><h1>${esc(d.tournament.name)}</h1>
      <span class="ds-sub">${plan.kind === 'groups' ? `${plan.groups.length} Gruppen` : plan.kind === 'league' ? '1. Runde' : (d.koRoundNames?.wb || {})[1] || 'Erste Runde'}</span></header>
    <div class="ds-drum"><span class="ds-cur">&nbsp;</span></div>
    <div class="ds-board">${html}</div>
    <p class="ds-skip">Klick oder Taste: alles sofort zeigen</p>`;
  document.body.appendChild(el);
  L.drawing = true;
  const slotOf = (s) => (plan.kind === 'groups'
    ? el.querySelectorAll('.ds-group')[s.sel[0]].querySelectorAll('.ds-slot')[s.sel[1]]
    : el.querySelectorAll('.ds-pair')[s.sel[0]].querySelectorAll('.ds-slot')[s.sel[1]]);
  const cur = el.querySelector('.ds-cur');
  const pool = slots.filter((s) => s.name).map((s) => s.name);
  const real = pool.length;
  const per = Math.max(650, Math.min(1600, 30000 / Math.max(1, real)));
  const timers = [];
  let i = 0;
  let done = false;
  const fill = (s, animate) => {
    const box = slotOf(s);
    box.innerHTML = s.name ? `<span>${esc(s.name)}</span>` : '<span class="free">Freilos</span>';
    box.classList.add('on');
    if (animate && s.name && !prefersReduced()) {
      const a = cur.getBoundingClientRect(), b = box.getBoundingClientRect();
      box.animate([
        { transform: `translate(${a.left + a.width / 2 - (b.left + b.width / 2)}px, ${a.top + a.height / 2 - (b.top + b.height / 2)}px) scale(1.6)`, opacity: .2 },
        { transform: 'none', opacity: 1 },
      ], { duration: Math.min(600, per * 0.45), easing: 'cubic-bezier(.22, 1, .36, 1)' });
    }
  };
  const finish = () => {
    if (done) return;
    done = true;
    timers.forEach(clearTimeout);
    slots.forEach((s) => { if (!slotOf(s).classList.contains('on')) fill(s, false); });
    cur.textContent = 'Viel Erfolg!';
    cur.classList.add('end');
    window.VH?.sound?.play('reveal');
    timers.push(setTimeout(() => el.classList.add('out'), 9000));
    timers.push(setTimeout(close, 9700));
  };
  const close = () => {
    timers.forEach(clearTimeout);
    window.removeEventListener('keydown', skip);
    el.remove();
    L.drawing = false;
  };
  const skip = () => (done ? close() : finish());
  el.addEventListener('click', skip);
  window.addEventListener('keydown', skip);
  const step = () => {
    while (i < slots.length && !slots[i].name) fill(slots[i++], false); // Freilos ohne Trommel
    if (i >= slots.length) return finish();
    const s = slots[i++];
    pool.splice(pool.indexOf(s.name), 1);
    const left = pool.concat(s.name); // noch nicht gezogene Namen für die Trommel
    if (prefersReduced()) {
      cur.textContent = s.name;
      fill(s, false);
      return timers.push(setTimeout(step, per));
    }
    // Lostrommel: Namen flackern durch, dann bleibt der gezogene stehen
    const spin = per * 0.55;
    const t0 = performance.now();
    cur.classList.remove('hit');
    const roll = () => {
      if (done) return;
      if (performance.now() - t0 < spin && left.length > 1) {
        cur.textContent = left[Math.floor(Math.random() * left.length)];
        timers.push(setTimeout(roll, 70));
      } else {
        cur.textContent = s.name;
        cur.classList.add('hit');
        window.VH?.sound?.play('tick');
        timers.push(setTimeout(() => { fill(s, true); timers.push(setTimeout(step, per * 0.35)); }, per * 0.1));
      }
    };
    roll();
  };
  window.VH?.sound?.play('start');
  timers.push(setTimeout(step, 1200));
}

/* ---------- Aufruf: „Jetzt an Tisch 3“ ---------- */
function detectCalls(d, P, W) {
  const now = new Map(d.matches.filter((m) => m.status === 'pending' && m.table_no && m.player1_id && m.player2_id).map((m) => [m.id, m.table_no]));
  if (L.seenTables) {
    for (const [id, tn] of now) {
      if (L.seenTables.get(id) !== tn) {
        const m = d.matches.find((x) => x.id === id);
        L.calls.push({ tn, title: matchTitle(m, d), a: P[m.player1_id]?.name || '', b: P[m.player2_id]?.name || '' });
      }
    }
  }
  L.seenTables = now;
  showCall(W);
}
function showCall(W) {
  if (L.calling || !L.calls.length) return;
  const c = L.calls.shift();
  L.calling = true;
  const el = document.createElement('div');
  el.className = 'callup';
  el.setAttribute('role', 'alert');
  el.innerHTML = `<div class="cu-no"><small>${esc(W.table)}</small>${c.tn}</div><div class="cu-txt"><span class="cu-k">Bitte an ${esc(W.table)} ${c.tn} · ${esc(c.title)}</span><span class="cu-p">${esc(c.a)} <i>gegen</i> ${esc(c.b)}</span></div>`;
  document.body.appendChild(el);
  window.VH?.sound?.play('gong');
  setTimeout(() => el.classList.add('out'), 8000);
  setTimeout(() => { el.remove(); L.calling = false; showCall(W); }, 8600);
}

async function refresh() {
  try {
    L.data = await api(`/api/tournaments/${L.id}`);
    L.lastOk = Date.now();
  } catch (e) {
    if (e.status === 404) {
      app.innerHTML = `<p class="live-empty">Dieses Turnier gibt es nicht (mehr).<br><a href="/tischtennis/live" style="color:var(--cyan)">Anderes Turnier wählen</a></p>`;
      L.data = null;
      return;
    }
  }
  render();
}

async function pickView() {
  let list = [];
  try {
    list = await api('/api/tournaments');
  } catch {}
  const shown = list.filter((t) => t.status !== 'finished');
  app.innerHTML = `<div class="pick">
    <h1>Liveansicht</h1>
    <p>Welches Turnier soll auf dem Bildschirm laufen?</p>
    ${
      (shown.length ? shown : list).length
        ? `<ul>${(shown.length ? shown : list)
            .map((t) => `<li><a href="#t=${t.id}">${esc(t.name)} <span>${esc(STATUS_LABEL[t.status])} · ${t.player_count} ${t.sport === 'football' ? 'Teams' : 'Teilnehmer'}</span></a></li>`)
            .join('')}</ul>`
        : '<p>Noch keine Turniere angelegt.</p>'
    }
    <p><a href="/tischtennis/" style="color:var(--cyan)">← Zur Turnierseite</a></p></div>`;
}

// Geräusche: Aufruf-Gong, Fanfare beim Turniersieg (Knopf unten links schaltet sie ab)
if (window.VH && VH.sound) VH.sound.toggleButton();

function route() {
  L.timers.forEach(clearInterval);
  L.timers = [];
  L.id = currentId();
  L.page = 0;
  L.data = null;
  L.seenTables = null;
  L.calls = [];
  L.champShown = null;
  if (!L.id) return pickView();
  app.innerHTML = '<p class="live-empty">Lädt …</p>';
  refresh();
  L.timers.push(setInterval(refresh, REFRESH_MS));
  L.timers.push(
    setInterval(() => {
      if (L.pages.length > 1) {
        L.page = (L.page + 1) % L.pages.length;
        L.turned = true;
        render();
      }
    }, ROTATE_MS)
  );
  // Uhr jede halbe Minute auffrischen, auch wenn sich sonst nichts ändert.
  L.timers.push(setInterval(() => document.querySelector('.clock') && (document.querySelector('.clock').textContent = clock()), 30000));
}

/* Vollbild + Mauszeiger ausblenden, wenn er nicht bewegt wird */
document.getElementById('fs').addEventListener('click', () => {
  const el = document.documentElement;
  if (!document.fullscreenElement) el.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.();
});
let idleTimer;
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => document.body.classList.add('idle'), 3000);
}
['mousemove', 'touchstart', 'keydown'].forEach((ev) => window.addEventListener(ev, wake, { passive: true }));
wake();

window.addEventListener('hashchange', route);
route();
