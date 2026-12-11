// js/leaderboard.js — prestigious tabbed leaderboard modal.
//
// Categories are scaffolded; items with live:true pull data from their
// endpoint (Briarwood Court Wins, Clan Prestige). Others show a graceful
// "coming soon" so the structure is visible. Top 3 get trophy styling.
//
// Live item options: map(row) → [name, stat, secondary?]; columns; empty
// ({ icon, title, text }) for the no-data state; rowAction:'clan' for boards
// of clans (a click opens the public clan profile by the row's id) —
// otherwise a click opens the named player's profile;
// podium(row) → HTML for the stat line under a podium name.

(function () {
  // board: true → GET /api/stats/board/:id (server lib/rankings.js), which
  // sends { columns, rows: [{ rank, name, sub, values, you }], you }.
  // citizen: the row names a citizen, not a player (no profile to open).
  const B = (id, name, empty, extra) => Object.assign({ id, name, live: true, board: true, endpoint: '/api/stats/board/' + id, empty }, extra || {});
  const CATEGORIES = [
    { group: 'Settlements', items: [
      B('score', 'Overall Score', { icon: 'tower', title: 'No settlements yet', text: 'Found a settlement and grow it — tiers, buildings, citizens and research all count.' }),
      B('wealth', 'Wealth', { icon: 'wealth', title: 'No treasuries yet', text: 'Trade, quest and build to fill your coffers.' }),
      B('population', 'Population', { icon: 'people', title: 'No citizens yet', text: 'Grow your settlement and your people will follow.' }),
      B('greatworks', 'Great Works', { icon: 'wonder', title: 'No wonders yet', text: 'Grow to a City and raise the first Wonder.' }),
      B('trophies', 'Dungeon Trophies', { icon: 'rankings', title: 'No trophies yet', text: 'Be the first town to clear a dungeon on the map and its boss\'s trophy is yours.' }),
    ]},
    { group: 'Citizens', items: [
      B('skilled', 'Most Skilled', { icon: 'book', title: 'No careers yet', text: 'Give citizens jobs; they level up as they work.' }, { citizen: true }),
      B('adventurous', 'Most Adventurous', { icon: 'map', title: 'No quests won yet', text: 'Send parties out from the tavern board.' }, { citizen: true }),
      B('oldest', 'Oldest', { icon: 'clock', title: 'No elders yet', text: 'Look after your citizens and they will grow old.' }, { citizen: true }),
    ]},
    { group: 'Fishing', items: [
      B('biggest', 'Biggest Fish', { icon: 'fish', title: 'No catches yet', text: 'Cast a line at the Fishing Post.' }),
      B('mostfish', 'Most Fish', { icon: 'rod', title: 'No catches yet', text: 'Cast a line at the Fishing Post.' }),
    ]},
    { group: 'Tavern Games', items: [
      { id: 'briar',      name: 'Briarwood Court Wins', live: true,
        endpoint: '/api/stats/leaderboard?game=briar',
        columns: ['Wins', 'Games'], map: r => [r.username, r.wins, r.games] },
      B('squirrel', "Squirrel's Stash Wins", { icon: 'acorn', title: 'No champions yet', text: "Win a round of Squirrel's Stash at the tavern." }),
    ]},
    { group: 'Clans', items: [
      { id: 'clanprestige', name: 'Clan Prestige', live: true,
        endpoint: '/api/clans/leaderboard',
        columns: ['Prestige', 'Level'], map: r => [r.name, Number(r.prestige).toLocaleString(), r.level],
        rowAction: 'clan',
        podium: row => `${_esc(row[1])} prestige · Level ${_esc(row[2])}`,
        empty: { icon: 'clan', title: 'No clans yet',
                 text: 'Build a Guild Hall in a Town, found a clan, and raise its banner here.' } },
    ]},
  ];

  let _active = 'briar';

  function _esc(s) {
    return String(s == null ? '' : s).replace(/[<>&"']/g, c =>
      ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function _findItem(id) {
    for (const g of CATEGORIES) { const it = g.items.find(i => i.id === id); if (it) return it; }
    return null;
  }

  function openLeaderboard() {
    let modal = document.getElementById('leaderboard-modal');
    if (!modal) { modal = _build(); document.body.appendChild(modal); }
    modal.classList.add('open');
    _select(_active);
  }
  function closeLeaderboard() {
    document.getElementById('leaderboard-modal')?.classList.remove('open');
  }

  function _build() {
    const modal = document.createElement('div');
    modal.id = 'leaderboard-modal';
    modal.className = 'lb-backdrop';
    modal.onclick = (e) => { if (e.target === modal) closeLeaderboard(); };

    const tabs = CATEGORIES.map(g => `
      <div class="lb-tab-group">
        <div class="lb-tab-group-title">${_esc(g.group)}</div>
        ${g.items.map(it => `<button class="lb-tab" data-id="${it.id}" onclick="Leaderboard._select('${it.id}')">${_esc(it.name)}</button>`).join('')}
      </div>`).join('');

    modal.innerHTML = `
      <div class="lb-shell">
        <button class="lb-x" onclick="Leaderboard.close()" aria-label="Close">${kwi('close')}</button>
        <div class="lb-header">
          <div class="lb-crest">${kwi('rankings')}</div>
          <div>
            <div class="lb-title">Hall of Renown</div>
            <div class="lb-sub">The most storied names across Kindlewood</div>
          </div>
        </div>
        <div class="lb-body">
          <div class="lb-tabs">${tabs}</div>
          <div class="lb-content" id="lb-content"></div>
        </div>
      </div>`;
    return modal;
  }

  function _select(id) {
    _active = id;
    document.querySelectorAll('.lb-tab').forEach(t =>
      t.classList.toggle('active', t.dataset.id === id));
    const item = _findItem(id);
    const content = document.getElementById('lb-content');
    if (!content || !item) return;

    content.innerHTML = `<div class="lb-loading">Consulting the ledgers…</div>`;
    _loadLive(item, content);
  }

  async function _loadLive(item, content) {
    let rows = [], you = null, boardCols = null;
    try {
      const res = await apiFetch(item.endpoint);
      const data = await res.json();
      if (item.board) { rows = (data && data.rows) || []; you = data && data.you; boardCols = data && data.columns; }
      else rows = (data && data.leaderboard) || [];
    } catch (e) {}
    if (_active !== item.id) return;   // switched boards while this loaded

    if (!rows.length) {
      const e = item.empty || { icon: '🃏', title: 'No champions yet',
        text: 'Be the first to win at the Briarwood Court and claim this throne.' };
      content.innerHTML = `<div class="lb-soon">
        <div class="lb-soon-icon">${kwi(e.icon)}</div>
        <div class="lb-soon-title">${_esc(e.title)}</div>
        <div class="lb-soon-text">${_esc(e.text)}</div>
      </div>`;
      return;
    }
    // Player boards open a player profile on click; clan boards the clan's
    // public profile (i = index into the raw rows).
    const click = (name, i) => item.citizen ? ''
      : item.rowAction === 'clan'
      ? ` onclick="openClanProfile(${parseInt(rows[i].id, 10)})" title="View ${_esc(name)}"`
      : ` onclick="Leaderboard._viewProfile('${_esc(name)}')" title="View ${_esc(name)}"`;

    // Server boards: name + values; the town line and "you" ride alongside.
    const mapped = item.board ? rows.map(r => [r.name, ...r.values]) : rows.map(item.map);
    const sub = i => (item.board && rows[i] && rows[i].sub ? `<div class="lb-sub-line">${_esc(rows[i].sub)}</div>` : '');
    const mine = i => (item.board && rows[i] && rows[i].you ? ' lb-you' : '');
    const podium = mapped.slice(0, 3);
    const rest = mapped.slice(3);
    const cols = boardCols || item.columns;
    const statLine = row => item.board ? row.slice(1).map(_esc).join(' · ') : null;

    const medal = ['gold', 'silver', 'bronze'];
    const trophy = [1, 2, 3].map(n => kwi('praise', 'kw-medal-' + n));

    // Podium: render 2nd, 1st, 3rd for a classic raised-centre look
    const order = podium.length === 3 ? [1, 0, 2] : podium.map((_, i) => i);
    const podiumHtml = `<div class="lb-podium">
      ${order.map(i => {
        const row = podium[i];
        if (!row) return '';
        return `<div class="lb-podium-spot ${medal[i]} place-${i + 1}${mine(i)}"${click(row[0], i)}>
          <div class="lb-podium-trophy">${trophy[i]}</div>
          <div class="lb-podium-name">${_esc(row[0])}</div>${sub(i)}
          <div class="lb-podium-stat">${item.board ? statLine(row) : item.podium ? item.podium(row) : `${_esc(row[1])} ${_esc(cols[0].toLowerCase())}${row[2] != null ? ` <span class="lb-podium-games">(${_esc(row[2])} ${_esc((cols[1]||'games').toLowerCase())})</span>` : ''}`}</div>
          <div class="lb-podium-base">${i + 1}</div>
        </div>`;
      }).join('')}
    </div>`;

    const restHtml = rest.length ? `<table class="lb-table">
      <thead><tr><th>#</th><th>Name</th>${cols.map(c => `<th>${_esc(c)}</th>`).join('')}</tr></thead>
      <tbody>
        ${rest.map((row, idx) => `<tr class="${item.citizen ? '' : 'lb-row-click'}${mine(idx + 3)}"${click(row[0], idx + 3)}>
          <td class="lb-rank">${idx + 4}</td>
          <td class="lb-name">${_esc(row[0])}${sub(idx + 3)}</td>
          ${row.slice(1).map(v => `<td>${_esc(v)}</td>`).join('')}
        </tr>`).join('')}
      </tbody>
    </table>` : '';
    // Your own place when you're below the top rows.
    const youHtml = you ? `<div class="lb-you-row">Your place: <b>#${_esc(you.rank)}</b> — ${_esc(you.name)}${you.sub ? ` (${_esc(you.sub)})` : ''} · ${you.values.map(_esc).join(' · ')}</div>` : '';

    content.innerHTML = podiumHtml + restHtml + youHtml;
  }

  function _viewProfile(name) {
    if (!name) return;
    closeLeaderboard();
    // Uses the game's existing profile opener; later this can gate on whether
    // the viewer has scouted this settlement.
    if (typeof openProfileForUser === 'function') openProfileForUser(name, '', '', 'village', '', '');
  }

  window.Leaderboard = { open: openLeaderboard, close: closeLeaderboard, _select, _viewProfile };
  window.openLeaderboard = openLeaderboard;
})();
