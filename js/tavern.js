// ══════════════════════════════════════════════
//  TAVERN SYSTEM — Kindlewood
// ══════════════════════════════════════════════

const INNKEEPER_GREETINGS = [
  "Welcome, traveller! Pull up a stool.",
  "Ah, good to see you! The fire's warm tonight.",
  "Come in, come in! What'll it be?",
  "A fine evening for a visit, friend.",
  "You look like you could use a rest. Sit down!",
  "The hearth is lit and the cards are ready.",
  "Good timing — I just swept the place out.",
  "Welcome back. Your usual spot is open.",
];

const INNKEEPER_SPECIES_EMOJI = {
  mouse: '🐭', badger: '🦡', otter: '🦦',
  mole: '🐾', fox: '🦊', hare: '🐇',
};

// ── Open / Close ──────────────────────────────

async function visitTavern() {
  // Close any other full-screen overlays first
  if (typeof leaveFishingPost === 'function') leaveFishingPost();
  const overlay = document.getElementById('tavern-overlay');
  if (!overlay) return;
  overlay.style.display = 'flex';

  // Reset to main menu
  document.getElementById('tavern-card-menu').style.display = 'none';
  document.getElementById('tavern-game-area').style.display = 'none';
  document.getElementById('tavern-menu').style.display = 'flex';

  // Ensure citizensData is fresh so tavernkeep renders correctly
  if (typeof loadCitizens === 'function') await loadCitizens();
  _renderTavernkeep();
}

function leaveTavern() {
  const overlay = document.getElementById('tavern-overlay');
  if (overlay) overlay.style.display = 'none';
  _currentGame = null;
  if (typeof stopQuestTimers === 'function') stopQuestTimers();
  // Reset quest mode
  if (typeof _questMode !== 'undefined') window._questMode = null;
  const menu = document.getElementById('tavern-menu');
  if (menu) menu.style.display = 'flex';
}

// ── Tavernkeep rendering ───────────────────────

function _renderTavernkeep() {
  const msgEl = document.getElementById('tavern-innkeeper-msg');
  const portraitEl = document.getElementById('tavern-innkeeper-portrait');
  if (!msgEl || !portraitEl) return;

  // Find tavernkeep citizen from gameData
  const citizens = (typeof citizensData !== 'undefined' ? citizensData : []);
  const tavernkeep = citizens.find(c => c.role === 'tavernkeep');

  if (!tavernkeep) {
    portraitEl.textContent = '🪑';
    msgEl.innerHTML = '<em>Nobody is tending the bar.</em> '
      + '<button class="tavern-assign-btn" onclick="(window.openPeople || openAllCitizens)()">Assign a Tavernkeep</button>';
    if (typeof setTavernKeeperSprite === 'function') setTavernKeeperSprite(null);
    return;
  }

  // Prefer the keeper's own species; settlement species is the fallback
  // Species resolution: the citizen's own, then the settlement's,
  // then the legacy top-level field (can be stale after account remakes)
  let species = ((tavernkeep.species || gameData?.settlement?.species || gameData?.species || 'mouse') + '').toLowerCase();
  if (typeof normalizeSpecies === 'function') species = normalizeSpecies(species);
  const emoji = INNKEEPER_SPECIES_EMOJI[species] || '🦔';
  const greeting = INNKEEPER_GREETINGS[Math.floor(Math.random() * INNKEEPER_GREETINGS.length)];

  portraitEl.textContent = emoji;
  msgEl.innerHTML = `<strong>${tavernkeep.name}</strong> says: <em>"${greeting}"</em>`;
  if (typeof setTavernKeeperSprite === 'function') setTavernKeeperSprite(species);
}

// ── Card game menu ────────────────────────────

function openCardGameMenu() {
  document.getElementById('tavern-menu').style.display = 'none';
  const el = document.getElementById('tavern-card-menu');
  renderGameSelect(el);   // data-driven (KWGames.META) — overwrites any stale static markup
  el.style.display = 'flex';
  document.getElementById('tavern-game-area').style.display = 'none';
  _kwStartCounts();       // live "open tables / in progress" badges (spec 19 §5.4)
}

// Two-crest game select (spec 19 §5). Built from KWGames.META so the game list
// is the single source of truth and can't drift with a stale index.html. Crest
// images fall back to the game's emoji when the asset isn't uploaded yet.
function renderGameSelect(el) {
  if (!el) return;
  const meta = (window.KWGames && KWGames.META) || {};
  const order = ['briar', 'squirrel'];
  const cards = order.filter(k => meta[k]).map(k => {
    const m = meta[k];
    const themeCls = m.accent === 'court' ? ' theme-court' : '';
    return `
      <div class="kw-gs-card${themeCls}">
        <div class="kw-gs-crest">
          <img src="${m.crest}" alt="" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'">
          <span class="kw-gs-crest-fallback">${m.icon || '🎴'}</span>
        </div>
        <div class="kw-gs-name">${_esc(m.displayName)}</div>
        <div class="kw-gs-tagline">${_esc(m.tagline)}</div>
        <div class="kw-gs-meta"><span class="kw-gs-reward">Reward: ${_esc(m.reward)}</span><span class="kw-gs-counts" data-game="${k}"></span></div>
        <div class="kw-gs-actions">
          <button class="kw-gs-btn host" onclick="LobbySystem.createForm('${k}')">Host a table</button>
          <button class="kw-gs-btn join" onclick="LobbySystem.browse('${k}')">Join</button>
        </div>
      </div>`;
  }).join('');
  el.innerHTML = `
    <div class="kw-game-select">
      <div class="kw-gs-eyebrow">Card Table</div>
      <h2 class="kw-gs-heading">The Woodland Tavern</h2>
      <div class="kw-gs-bramble">
        <div class="kw-gs-bramble-av">🦔</div>
        <div class="kw-gs-bramble-line">Fancy a game, friend? Pull up a stool and try your luck.</div>
      </div>
      <div id="kw-gs-resume" class="kw-gs-resume"></div>
      <div class="kw-gs-crests">${cards}</div>
      <button class="kw-gs-back" onclick="closeCardGameMenu()">← Back to the Tavern</button>
    </div>`;
  // Any game you still hold a seat in gets a Rejoin / Forfeit row up top.
  if (typeof LobbySystem !== 'undefined' && LobbySystem.renderResume) LobbySystem.renderResume(document.getElementById('kw-gs-resume'));
}

function closeCardGameMenu() {
  document.getElementById('tavern-card-menu').style.display = 'none';
  document.getElementById('tavern-menu').style.display = 'flex';
  _kwStopCounts();
}

// ── Live table counts on the select screen (spec 19 §5.4) ──
// Polls the server's /summary while the two-crest menu is open and fills the
// per-game count badges. Fails silently (solo play still works with no server).
let _kwCountsTimer = null;
function _kwStartCounts() {
  _kwLoadCounts();
  clearInterval(_kwCountsTimer);
  _kwCountsTimer = setInterval(_kwLoadCounts, 8000);
}
function _kwStopCounts() {
  clearInterval(_kwCountsTimer);
  _kwCountsTimer = null;
}
function _kwLoadCounts() {
  if (typeof LobbySystem === 'undefined' || !LobbySystem.summary) return;
  // Only fetch while the menu is actually visible.
  const menu = document.getElementById('tavern-card-menu');
  if (!menu || menu.style.display === 'none') { _kwStopCounts(); return; }
  LobbySystem.summary().then(sum => {
    document.querySelectorAll('.kw-gs-counts[data-game]').forEach(span => {
      span.innerHTML = _kwCountsText(sum[span.getAttribute('data-game')]);
    });
  }).catch(() => {});
}
function _kwCountsText(c) {
  if (!c) return '';
  const parts = [];
  if (c.openTables) {
    let t = `<span class="kw-gs-live">● ${c.openTables} open</span>`;
    if (c.waiting) t += ` · ${c.waiting} waiting`;
    parts.push(t);
  }
  if (c.playing) parts.push(`${kwi('dice')} ${c.playing} in progress`);
  if (!parts.length) return '<span class="kw-gs-quiet">Quiet — host the first table</span>';
  return parts.join(' · ');
}

// ══════════════════════════════════════════════
//  CARD GAMES
// ══════════════════════════════════════════════

let _currentGame = null;


// ── Tavern winnings ───────────────────────────
// The server decides and pays (lib/tavern_pay.js, up to 10 paid wins a day).
// Multiplayer: it pays the winner when the match ends and sends us
// { type: 'payout' }. Solo games run here in the browser, so each one starts
// with a ticket from the server and hands it back with the result.

function _tvSoloStart(game) {
  return apiFetch('/api/game/tavern/solo-start', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game }),
  }).then(r => r.json()).then(d => d.ticket || null).catch(() => null);
}

async function _tvSoloFinish(ticketPromise, won) {
  const ticket = await ticketPromise;
  if (!ticket) return null;
  try {
    const r = await apiFetch('/api/game/tavern/solo-finish', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticket, won: !!won }),
    });
    const d = await r.json();
    if (!r.ok) { if (won && d.error) _tvToast(d.error); return null; }
    _tvShowPayout(d.paid, d.capped, d.wealth);
    return d;
  } catch (e) { return null; }
}

// Show what the server paid (and the new total when it sends one).
function _tvShowPayout(paid, capped, wealth) {
  const res = gameData?.settlement?.resources;
  if (res) {
    if (wealth != null) res.wealth = Math.max(res.wealth || 0, Number(wealth));
    else if (paid > 0) res.wealth = (res.wealth || 0) + paid;
  }
  updateTopbarDisplay?.();
  if (capped) _tvToast('No more tavern winnings today — the win still counts.');
}
function _tvToast(msg) {
  if (typeof showToastNotification === 'function') showToastNotification('🍺 ' + msg, 'info');
}

// ══════════════════════════════════════════════
//  GAME 4: THE BRIAR COURT (Coup-style bluffing)
// ══════════════════════════════════════════════
//  You + 4 AI courtiers. Everyone holds 2 hidden roles. Claim roles
//  to act — truthfully or not. Challenges and blocks decide who
//  keeps their seat. Last courtier standing wins 4 gold.
//
//  MULTIPLAYER SEAM: every decision (human or AI) flows through two
//  interfaces — _bcPrompt() for the human, the _bcAi* heuristics for
//  bots. State changes all happen in _bcDoAction / _bcLoseInfluence.
//  A networked version replaces prompts/heuristics with messages and
//  runs the same state transitions server-side.

const BC_ROLES = {
  elder:     { name: 'Elder',      icon: '\u{1F98C}', power: 'Decree (take 3) \u00b7 blocks Gather' },
  adder:     { name: 'Adder',      icon: '\u{1F40D}', power: 'Sting (pay 3, strike a rival)' },
  magpie:    { name: 'Magpie',     icon: '\u{1F426}', power: 'Pilfer (steal 2) \u00b7 blocks Pilfer' },
  owl:       { name: 'Owl',        icon: '\u{1F989}', power: 'Consult (swap cards) \u00b7 blocks Pilfer' },
  hedgewitch:{ name: 'Hedgewitch', icon: '\u{1F33F}', power: 'blocks Sting' },
};
const BC_AI_NAMES = ['Old Bracken', 'Sly Whisper', 'Marigold', 'Thorn'];

// Role defs for the server-engine table (multiplayer + solo). Kept apart from
// BC_ROLES, which also deals the legacy local game: the Heron exists only at
// 5–6 player tables on the shared engine, and Ward is an engine-only action.
const BC_ROLES_ALL = {
  ...BC_ROLES,
  hedgewitch: { ...BC_ROLES.hedgewitch, power: 'Ward (pay 2, shield a seat from Pilfer & Sting) \u00b7 blocks Sting' },
  heron:      { name: 'Heron', icon: '\u{1FAB6}', power: 'Tithe (every rival pays 1 \u2014 or refuses by claiming Heron) \u00b7 5\u20136 players' },
};
// The roles actually dealt in this game (the engine's view carries `roster`).
const _bcRoster = s => (s && s.roster) ? s.roster : Object.keys(BC_ROLES);

// Court Seasons (variant) — display copy for the season banner.
// Art:   /assets/images/season_<key>.png  (falls back to the icon until uploaded)
// Sound: /assets/audio/season_<key>.mp3   (silently skipped until uploaded)
const BC_SEASONS = {
  harvest:  { name: 'Harvest Moon', icon: '\u{1F315}', text: 'Forage yields 2, Gather yields 3' },
  frost:    { name: 'Frost',        icon: '\u2744\uFE0F', text: 'Forage yields nothing, Gather only 1' },
  festival: { name: 'Festival',     icon: '\u{1F389}', text: 'Gather cannot be blocked' },
  shadows:  { name: 'Long Shadows', icon: '\u{1F318}', text: 'Consult draws 3' },
  quiet:    { name: 'Quiet Court',  icon: '\u{1F343}', text: 'No effect this round' },
};
const BC_SEASON_IMG = key => `/assets/images/season_${key}.png`;
// Season art (or the icon stand-in if the image isn't there yet).
// Art that failed to load is remembered, so later renders draw the icon
// straight away. (The table re-renders on every pass; re-trying a missing
// image each time flashed a broken image before the icon and made the
// season box jump.)
const _bcArtMissing = new Set();
function _bcSeasonArtMissing(img, key) {
  _bcArtMissing.add(key);
  if (img.parentNode) img.parentNode.classList.add('noart');
  img.remove();
}
function _bcSeasonArt(key, cls) {
  const k = BC_SEASONS[key];
  if (_bcArtMissing.has(key)) return `<span class="${cls} noart"><span class="bc-season-art-fallback">${k.icon}</span></span>`;
  return `<span class="${cls}"><img src="${BC_SEASON_IMG(key)}" alt="${k.name}" onerror="_bcSeasonArtMissing(this,'${key}')"><span class="bc-season-art-fallback">${k.icon}</span></span>`;
}

// Which role backs each claim-bearing action (for Safe vs Bluff labelling).
const BC_ACTION_CLAIM = { decree: 'elder', pilfer: 'magpie', sting: 'adder', consult: 'owl', ward: 'hedgewitch', tithe: 'heron' };

let _bc = null;
let _bcResolver = null;
let _bcMultiplayer = null;

// Public entry point — single-player passes nothing, the lobby passes a
// seating descriptor { seats, code, channel }.
function startBriarCourt(seating) { _startBriarCourt(seating); }

function _bcOpenTable() {
  const bd = document.getElementById('bcmp-backdrop');
  if (bd) bd.style.display = 'flex';
  // Reset chat drawer state (a prior solo game may have hidden it).
  const chatEl = document.getElementById('bcmp-chat'); if (chatEl) chatEl.style.display = '';
  const chatToggleEl = document.getElementById('bcmp-chat-toggle'); if (chatToggleEl) chatToggleEl.style.display = '';
  const shellEl = document.querySelector('.bcmp-shell'); if (shellEl) shellEl.classList.remove('chat-open');
  _bcChatUnread = 0; _bcChatRenderUnread();
  if (typeof startBriarMusic === 'function') startBriarMusic();
  // Populate whisper targets from the human players in the room
  const sel = document.getElementById('bcmp-chat-to');
  if (sel && _bcMultiplayer) {
    const me = _bcMyUserId();
    const humans = (_bcMultiplayer.players || []).filter(p => !p.isAI && String(p.id) !== String(me));
    sel.innerHTML = '<option value="">\u{1F310} All</option>'
      + humans.map(p => `<option value="${p.id}">\u{1F92B} ${p.name}</option>`).join('');
  }
  const log = document.getElementById('bcmp-chat-log');
  if (log) log.innerHTML = '';
  const input = document.getElementById('bcmp-chat-input');
  if (input) {
    input.oninput = () => _bcTyping(true);
    input.onkeydown = e => { if (e.key === 'Enter') bcSendChat(); };
    input.onblur = () => _bcTyping(false);
  }
}

// The on the table. Mid-game it asks first: leaving a live multiplayer game
// forfeits your seat to an AI (and if you were the last human there, the game
// ends and counts as a loss). Solo leaves count as a loss too. After the game
// ends it just closes.
function bcRequestLeave() {
  const s = _bcmp && _bcmp.state;
  const live = s && s.phase !== 'gameover' && !_bcmp.over;
  if (!live) { bcLeaveTable(); return; }
  const me = s.players.find(p => p.seat === _bcmp.mySeat);
  const out = me && !me.alive;
  const text = _bcmp.solo
    ? 'Leave this game? It will count as a loss.'
    : (out ? 'Leave the table? You\'re already out — the courtiers will finish without you.'
           : 'Leave this game? An AI takes your seat for the rest of the game, and it counts as a loss.');
  _bcConfirm(text, 'Leave game', bcForfeitAndLeave);
}
function bcForfeitAndLeave() {
  if (_bcmp && _bcmp.solo) {
    if (_spGame && _spGame.phase !== 'gameover') _tvSoloFinish(_bcmp.ticket, false);   // leaving counts as a loss
  } else if (_bcmp && _bcmp.code && typeof LobbySystem !== 'undefined' && LobbySystem.forfeit) {
    LobbySystem.forfeit(_bcmp.code);
  }
  bcLeaveTable();
}
// Small in-table confirm (body-level overlay, reuses the help overlay panel look).
function _bcConfirm(text, okLabel, onOk) {
  const el = _bcOverlay();
  el.dataset.kind = 'confirm';
  el.innerHTML = `<div class="bc-overlay-panel bc-confirm">
    <div class="bc-help-title">Are you sure?</div>
    <div class="bc-help-note">${_esc(text)}</div>
    <div class="bc-options">
      <button class="cg-btn" id="bc-confirm-ok">${_esc(okLabel)}</button>
      <button class="cg-btn secondary" onclick="bcCloseOverlay()">Stay</button>
    </div>
  </div>`;
  el.classList.add('open');
  document.getElementById('bc-confirm-ok').onclick = () => { bcCloseOverlay(); onOk(); };
}

function bcLeaveTable() {
  const bd = document.getElementById('bcmp-backdrop');
  if (bd) bd.style.display = 'none';
  if (typeof stopBriarMusic === 'function') stopBriarMusic();
  _bcmpClearAi();
  clearInterval(_bcmpDeadlineTimer); _bcmpDeadlineTimer = null;
  _bc = null; _bcmp = null; _currentGame = null; _bcMultiplayer = null; _spGame = null;
  const chat = document.getElementById('bcmp-chat'); if (chat) chat.style.display = '';
  const shell = document.querySelector('.bcmp-shell'); if (shell) shell.classList.remove('chat-open');
  _bcChatUnread = 0; _bcChatRenderUnread();
  if (typeof LobbySystem !== 'undefined') LobbySystem.close();
}

function _bcTyping(on) {
  const m = _bcMultiplayer; if (!m || !m.channel) return;
  if (on) {
    if (!m.typingOn) { m.typingOn = true; m.channel.typing(true); }
    clearTimeout(m.typingTimer);
    m.typingTimer = setTimeout(() => _bcTyping(false), 2500);
  } else {
    clearTimeout(m.typingTimer);
    if (m.typingOn) { m.typingOn = false; m.channel.typing(false); }
  }
}

function bcSendChat() {
  const m = _bcMultiplayer; if (!m || !m.channel) return;
  const input = document.getElementById('bcmp-chat-input');
  const to = document.getElementById('bcmp-chat-to');
  const text = (input.value || '').trim();
  if (!text) return;
  m.channel.chat(text, to.value || null);
  input.value = '';
  _bcTyping(false);
}

// ── Chat drawer (§6.1) ── collapsible right drawer with an unread badge.
// Closed by default so the table has the full width; opens over the right edge.
let _bcChatUnread = 0;
function bcToggleChatDrawer(force) {
  const shell = document.querySelector('.bcmp-shell');
  if (!shell) return;
  const open = (force === true || force === false) ? force : !shell.classList.contains('chat-open');
  shell.classList.toggle('chat-open', open);
  if (open) {
    _bcChatUnread = 0;
    _bcChatRenderUnread();
    const inp = document.getElementById('bcmp-chat-input');
    if (inp) setTimeout(() => inp.focus(), 60);
    const log = document.getElementById('bcmp-chat-log');
    if (log) log.scrollTop = log.scrollHeight;
  }
}
function _bcChatBumpUnread() {
  const shell = document.querySelector('.bcmp-shell');
  if (shell && shell.classList.contains('chat-open')) return;  // already reading
  _bcChatUnread++;
  _bcChatRenderUnread();
}
function _bcChatRenderUnread() {
  const b = document.getElementById('bcmp-chat-unread');
  if (!b) return;
  b.textContent = _bcChatUnread > 9 ? '9+' : String(_bcChatUnread);
  b.style.display = _bcChatUnread ? '' : 'none';
}

// Inbound chat / typing events (routed from lobby.js onEvent)
function bcOnRoomEvent(msg) {
  // Networked game state takes priority (these arrive even before _bc exists)
  if (msg.type === 'game_state') { if (typeof bcmpOnState === 'function') bcmpOnState(msg.state); return; }
  if (msg.type === 'match_over') { if (typeof bcmpOnOver === 'function') bcmpOnOver(msg); return; }
  if (msg.type === 'payout') { _tvShowPayout(msg.paid, msg.capped); return; }
  if (msg.type === 'presence') { if (typeof bcmpOnPresence === 'function') bcmpOnPresence(msg); return; }
  // Host migrated mid-match (§3.3) — recompute our host status so the End /
  // Run-it-back controls appear for the new host.
  if (msg.type === 'host_changed') {
    if (_bcmp) { _bcmp.isHost = String(msg.hostId) === String(_bcmpMyUserId()); _bcmpRender(); }
    return;
  }
  // A disconnected seat was handed to (or reclaimed from) the AI (§3.3). The
  // pushed game_state already carries the new isAI flag; just clear any stale
  // "waiting for them" banner and re-render.
  if (msg.type === 'seat_converted') {
    if (_bcmp) { if (_bcmp.absent) delete _bcmp.absent[msg.seat]; _bcmpRender(); }
    return;
  }
  if (msg.type === 'seat_restored') { if (_bcmp) _bcmpRender(); return; }
  if (!_bc && !_bcmp) return;
  if (msg.type === 'chat') {
    const log = document.getElementById('bcmp-chat-log');
    if (!log) return;
    const mine = String(msg.fromId) === String(_bcMyUserId());
    const whisper = msg.scope === 'whisper';
    const tag = whisper ? '<span class="bcmp-whisper-tag">whisper</span>' : '';
    const who = mine ? 'You' : _esc(msg.fromName);
    const line = document.createElement('div');
    line.className = 'bcmp-chat-line' + (whisper ? ' whisper' : '');
    line.innerHTML = `${tag}<b>${who}:</b> ${_esc(msg.text)}`;
    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
    if (!mine) _bcChatBumpUnread();
  } else if (msg.type === 'typing') {
    _bc = _bc || {};
    _bc._typing = _bc._typing || {};
    _bc._typing[msg.userId] = msg.on;
    if (_bcmp) _bcmpRender(); else if (_bc.players) _bcRender();
  }
}

function _bcMyUserId() {
  try {
    const t = localStorage.getItem('kw_token');
    if (!t) return null;
    return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).userId;
  } catch (e) { return null; }
}

function _startBriarCourt(seating) {
  const deck = [];
  for (const r of Object.keys(BC_ROLES)) deck.push(r, r, r);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const mk = (name, isHuman) => ({
    name, isHuman, acorns: 2, alive: true,
    cards: [{ role: deck.pop(), revealed: false }, { role: deck.pop(), revealed: false }],
  });

  let players;
  if (seating && Array.isArray(seating.seats)) {
    // Multiplayer seating. "You" is the seat whose id === our userId.
    // Human ids are numeric; AI ids look like 'ai:Name'. Compare loosely
    // since JWT userId may be number while seat id is string.
    const myId = _bcMyUserId();
    players = seating.seats.map(s => {
      const isYou = !s.isAI && myId != null && String(s.id) === String(myId);
      const p = mk(isYou ? s.name : s.name, !s.isAI && isYou);
      p.seatId = s.id;       // keep for chat targeting
      p.isAI = !!s.isAI;
      p.isYou = isYou;
      return p;
    });
    if (!players.some(p => p.isYou)) {
      // Couldn't match (shouldn't happen) — don't silently mislabel; warn.
      console.warn('Briarwood Court: could not match your seat; defaulting to seat 0');
      players[0].isHuman = true; players[0].isYou = true;
    }
    _bcMultiplayer = { code: seating.code, channel: seating.channel,
      myName: players.find(p => p.isYou)?.name,
      players: seating.players || [], typingTimer: null, typingOn: false };
    _bcOpenTable();
  } else {
    players = [mk('You', true), ...BC_AI_NAMES.map(n => mk(n, false))];
    players.forEach(p => { p.isYou = p.isHuman; p.isAI = !p.isHuman; });
    _bcMultiplayer = null;
  }

  _bc = {
    deck, players,
    turn: 0, over: false, log: [], help: false, promptHtml: '', ticket: _tvSoloStart('briar'),
  };
  _currentGame = { type: 'briar' };  // the turn loop's guard checks this
  _bcLog('Briarwood Court convenes. Two acorns each \u2014 and two secrets.');
  _bcRender();
  _bcTurnLoop();
}

function _bcLog(msg) {
  _bc.log.push(msg);
  if (_bc.log.length > 30) _bc.log.shift();
}

const _bcSleep = ms => new Promise(r => setTimeout(r, ms));
const _esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));

// Sound effects: routes through the game's audio system if it exposes
// playSfx(); otherwise plays directly. Files live in /assets/audio/.
function _bcSfx(file) {
  try {
    // Follow the in-game volume slider (which drives getMusicVolume / mute), so
    // muting silences SFX too — the draw sound used to ignore it.
    const gv = (typeof getMusicVolume === 'function') ? getMusicVolume() : 0.55;
    if (gv <= 0) return;
    const a = new Audio('/assets/audio/' + file);
    a.volume = Math.max(0, Math.min(1, gv * 1.4));
    a.play().catch(() => {});
  } catch (e) {}
}

// Suspense pause with a thinking bubble over the player's seat
async function _bcThink(p, min, max, texts) {
  const opts = texts || ['{ thinking\u2026 }', '{ counting acorns\u2026 }', '{ eyeing the table\u2026 }', '{ hmm\u2026 }'];
  _bc.thinking = { p, text: opts[Math.floor(Math.random() * opts.length)] };
  _bcRender();
  await _bcSleep(min + Math.random() * (max - min));
  _bc.thinking = null;
  _bcRender();
}
const _bcAlive = () => _bc.players.filter(p => p.alive);
const _bcHidden = p => p.cards.filter(c => !c.revealed);
const _bcHasRole = (p, role) => p.cards.some(c => !c.revealed && c.role === role);

// ── Rendering ─────────────────────────────────

const BC_CARD_IMG = role => `/assets/images/card_${role}.png`;
// Until card_heron.png is uploaded, any Heron <img> swaps to the vector
// stand-in. One capture-phase listener covers every place a card renders.
document.addEventListener('error', e => {
  const t = e.target;
  if (t && t.tagName === 'IMG' && /\/card_heron\.png(\?|$)/.test(t.src)) t.src = '/assets/images/card_heron.svg';
}, true);

function _bcCardHtml(card) {
  if (card.revealed) {
    const r = BC_ROLES[card.role];
    return `<div class="bc-card revealed-img" title="${r.name} \u2014 eliminated">
      <img src="${BC_CARD_IMG(card.role)}" alt="${r.name}" onerror="this.replaceWith(this.alt)"></div>`;
  }
  return `<div class="bc-card back">\u2738</div>`;
}

// Your hand: full card art, fanned, enlarges on hover
function _bcHandCardHtml(card) {
  const r = BC_ROLES[card.role];
  return `<div class="bc-hand-card ${card.revealed ? 'dead' : ''}" title="${r.name} \u2014 ${r.power}">
    <img src="${BC_CARD_IMG(card.role)}" alt="${r.icon} ${r.name}" onerror="this.replaceWith(this.alt)">
  </div>`;
}

// Court ledger: 3 copies of each role exist; revealed copies grey out
function _bcTrackerHtml() {
  const dead = {};
  for (const p of _bc.players)
    for (const c of p.cards)
      if (c.revealed) dead[c.role] = (dead[c.role] || 0) + 1;
  return '<div class="bc-tracker" onclick="bcToggleLedger()" title="The Court ledger \u2014 click to inspect. Three of each role exist; greyed copies have been revealed.">'
    + Object.entries(BC_ROLES).map(([k, r]) => {
        const d = dead[k] || 0;
        const pips = [0, 1, 2].map(i => `<span class="bc-pip ${i < d ? 'dead' : ''}"></span>`).join('');
        return `<span class="bc-tracker-role" title="${r.name}: ${3 - d} of 3 remain">${r.icon}${pips}</span>`;
      }).join('')
    + '</div>';
}

function _bcRender(promptHtml) {
  const area = document.getElementById(_bcMultiplayer ? 'bcmp-game' : 'tavern-game-area');
  if (!area || !_bc) return;
  if (promptHtml !== undefined) _bc.promptHtml = promptHtml;
  const me = _bc.players.find(p => p.isYou) || _bc.players[0];
  const current = _bc.players[_bc.turn];

  const helpHtml = !_bc.help ? '' : `
    <div class="bc-help">
      <div class="bc-help-title">How the Court works</div>
      ${Object.entries(BC_ROLES).map(([k, r]) => `<div class="bc-help-row"><img class="bc-mini-card" src="${BC_CARD_IMG(k)}" alt="${r.name}" onclick="bcInspect('${k}')"><b>${r.name}</b><span>${r.power}</span></div>`).join('')}
      <div class="bc-help-row"><b>\u{1F330} Forage</b><span>+1 acorn \u00b7 always safe</span></div>
      <div class="bc-help-row"><b>\u{1F33E} Gather</b><span>+2 \u00b7 anyone may block as Elder</span></div>
      <div class="bc-help-row"><b>\u2696 Banish</b><span>pay 7 \u00b7 unblockable \u00b7 forced at 10 acorns</span></div>
      <div class="bc-help-note">Role actions and blocks are claims \u2014 truthful or not. Anyone may <b>challenge</b> a claim: if the claimant proves it, the challenger loses a card; if they were bluffing, they lose one. Lose both cards and you leave the Court. Last courtier standing wins <b>4 gold</b>.</div>
      <button class="cg-btn secondary" onclick="bcToggleHelp()">Close rules</button>
    </div>`;

  const ledgerHtml = !_bc.ledger ? '' : (() => {
    const dead = {};
    for (const pl of _bc.players)
      for (const c of pl.cards)
        if (c.revealed) dead[c.role] = (dead[c.role] || 0) + 1;
    return `<div class="bc-help bc-ledger-modal">
      <div class="bc-help-title">The Court Ledger</div>
      <div class="bc-ledger-grid">
        ${Object.entries(BC_ROLES).map(([k, r]) => {
          const d = dead[k] || 0;
          return `<div class="bc-ledger-role">
            <div class="bc-ledger-cards">${[0, 1, 2].map(i =>
              `<img class="bc-mini-card ${i < d ? 'dead' : ''}" src="${BC_CARD_IMG(k)}" alt="${r.name}" onclick="bcInspect('${k}')">`).join('')}</div>
            <div class="bc-ledger-name">${r.name} \u00b7 ${3 - d} left</div>
          </div>`;
        }).join('')}
      </div>
      <button class="cg-btn secondary" onclick="bcToggleLedger()">Close ledger</button>
    </div>`;
  })();

  const inspectHtml = !_bc.inspect ? ''
    : `<div class="bc-inspect" onclick="bcInspect('')"><img src="${BC_CARD_IMG(_bc.inspect)}" alt="${BC_ROLES[_bc.inspect].name}"></div>`;

  const seats = _bc.players.filter(p => p !== me).map(p => `
    <div class="bc-seat ${!p.alive ? 'out' : ''} ${p === current ? 'acting' : ''}">
      ${(_bc._typing && p.seatId && _bc._typing[p.seatId]) ? '<div class="bc-bubble whisper">{ whispering\u2026 }</div>' : (_bc.thinking && _bc.thinking.p === p ? `<div class="bc-bubble">${_bc.thinking.text}</div>` : '')}
      <div class="bc-seat-name">${p.name}</div>
      <div class="bc-seat-acorns">\u{1F330} ${p.acorns}</div>
      <div class="bc-seat-cards">${p.cards.map(c => _bcCardHtml(c)).join('')}</div>
    </div>`).join('');

  area.innerHTML = `
    <div class="card-game briar">
      <div class="card-game-title">\u{1F33F} Briarwood Court <button class="bc-help-btn" onclick="bcToggleHelp()" title="Rules &amp; roles" aria-label="Rules &amp; roles">?</button>${typeof gameAudioControlHtml === 'function' ? gameAudioControlHtml() : ''}</div>
      ${helpHtml}
      ${ledgerHtml}
      ${inspectHtml}
      <div class="bc-seats">${seats}</div>
      ${_bcTrackerHtml()}
      <div class="bc-log">${_bc.log.slice(-7).map(l => `<div>${l}</div>`).join('')}</div>
      <div class="bc-you ${me === current ? 'acting' : ''} ${!me.alive ? 'out' : ''}">
        <span class="bc-seat-name">${me.isYou ? 'You' : _esc(me.name)}</span>
        <span class="bc-seat-acorns">\u{1F330} ${me.acorns}</span>
      </div>
      <div class="bc-hand">${me.cards.map(c => _bcHandCardHtml(c)).join('')}</div>
      <div class="bc-prompt" id="bc-prompt">${_bc.promptHtml || ''}</div>
    </div>`;
}

// One promise-based prompt; bcChoose() resolves it.
function _bcPrompt(question, options) {
  const html = `<div class="bc-question">${question}</div>
    <div class="bc-options">${options.map(o =>
      `<button class="cg-btn ${o.cls || ''}" onclick="bcChoose('${o.value}')">${o.label}</button>`).join('')}</div>`;
  _bcRender(html);
  return new Promise(res => { _bcResolver = res; });
}
function bcChoose(value) {
  if (_bcResolver) {
    _bc.promptHtml = '';
    const r = _bcResolver; _bcResolver = null; r(value);
  }
}

// Active game state, whichever mode is running (MP redacted view or SP _bc)
function _bcActiveState() {
  if (_bcmp && _bcmp.state) return _bcmp.state;
  if (_bc && _bc.players) return _bc;
  return null;
}

// One body-level overlay element, reused for help / ledger / inspect, so it
// always stacks above the game modal regardless of mode.
function _bcOverlay() {
  let el = document.getElementById('bc-overlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'bc-overlay';
    el.className = 'bc-overlay-backdrop';
    el.onclick = (e) => { if (e.target === el) bcCloseOverlay(); };
    document.body.appendChild(el);
  }
  return el;
}
function bcCloseOverlay() {
  const el = document.getElementById('bc-overlay');
  if (el) { el.classList.remove('open'); el.innerHTML = ''; }
}

function bcToggleHelp() {
  const el = _bcOverlay();
  if (el.classList.contains('open') && el.dataset.kind === 'help') { bcCloseOverlay(); return; }
  el.dataset.kind = 'help';
  // The shared engine table (multiplayer/solo) has Ward, the Heron, Banish
  // Legacy and Seasons; the legacy local game keeps its original sheet.
  const eng = !!(_bcmp && _bcmp.state);
  const s = eng ? _bcmp.state : null;
  const defs = eng ? BC_ROLES_ALL : BC_ROLES;
  const roles = eng ? ['elder', 'adder', 'magpie', 'owl', 'hedgewitch', 'heron'] : Object.keys(BC_ROLES);
  const inPlay = k => !eng || _bcRoster(s).includes(k);
  el.innerHTML = `<div class="bc-overlay-panel">
    <div class="bc-help-title">How the Court works</div>
    ${roles.map(k => { const r = defs[k]; return `<div class="bc-help-row ${inPlay(k) ? '' : 'bc-help-absent'}"><img class="bc-mini-card" src="${BC_CARD_IMG(k)}" alt="${r.name}" onclick="bcInspect('${k}')"><b>${r.name}</b><span>${r.power}${inPlay(k) ? '' : ' <i>(not dealt at this table)</i>'}</span></div>`; }).join('')}
    <div class="bc-help-row"><span style="min-width:54px">${kwi('acorn')}</span><b>Forage</b><span>+1 acorn · always safe</span></div>
    <div class="bc-help-row"><span style="min-width:54px">${kwi('food')}</span><b>Gather</b><span>+2 · anyone may block as Elder</span></div>
    <div class="bc-help-row"><span style="min-width:54px">${kwi('market')}</span><b>Banish</b><span>pay 7 · unblockable · forced at 10 acorns</span></div>
    ${eng ? `<div class="bc-help-row"><span style="min-width:54px">${kwi('clan')}</span><b>Ward</b><span>claim Hedgewitch · pay 2 · choose any seat (even yours): Pilfer &amp; Sting against it fail until your next turn. Challengeable, never blockable. Banish ignores it.</span></div>
    <div class="bc-help-row"><span style="min-width:54px">${kwi('wealth')}</span><b>Legacy</b><span>when your Banish or Sting takes a courtier's last card, claim up to 2 of their acorns; the rest of their purse is lost.</span></div>
    <div class="bc-help-row"><span style="min-width:54px">${kwi('quill')}</span><b>Tithe</b><span>claim Heron (5–6 player tables) · every rival pays you 1 acorn, or refuses by claiming the Heron themselves. Refusals can't be challenged — but the Court remembers them.</span></div>
    <div class="bc-help-row"><span style="min-width:54px">🟣</span><b>Bluffs</b><span>on your turn, actions your hidden cards back are listed as <b>Safe</b>; the rest are <b>Bluffs</b> (purple) — legal, but a challenge will catch you.</span></div>
    ${s && s.seasonsEnabled ? `<div class="bc-help-note"><b>Court Seasons</b> — each round a new season turns: ${Object.values(BC_SEASONS).map(x => `${x.icon} <b>${x.name}</b> (${x.text.toLowerCase()})`).join(' · ')}.</div>` : ''}` : ''}
    <div class="bc-help-note">Role actions and blocks are claims — true or not. Anyone may <b>challenge</b>: if the claimant proves it, the challenger loses a card; if they bluffed, they do. Lose both cards and you leave the Court. Last courtier standing wins <b>4 gold</b>.</div>
    <button class="cg-btn secondary" onclick="bcCloseOverlay()">Close</button>
  </div>`;
  el.classList.add('open');
}

function bcToggleLedger() {
  const el = _bcOverlay();
  if (el.classList.contains('open') && el.dataset.kind === 'ledger') { bcCloseOverlay(); return; }
  const s = _bcActiveState();
  const dead = {};
  if (s) s.players.forEach(p => p.cards.forEach(c => { if (c.revealed && c.role) dead[c.role] = (dead[c.role] || 0) + 1; }));
  el.dataset.kind = 'ledger';
  el.innerHTML = `<div class="bc-overlay-panel">
    <div class="bc-help-title">The Court Ledger</div>
    <div class="bc-ledger-grid">
      ${(_bcmp && _bcmp.state ? _bcRoster(s).map(k => [k, BC_ROLES_ALL[k]]) : Object.entries(BC_ROLES)).map(([k, r]) => {
        const d = dead[k] || 0;
        return `<div class="bc-ledger-role">
          <div class="bc-ledger-cards">${[0,1,2].map(i => `<img class="bc-mini-card ${i < d ? 'dead' : ''}" src="${BC_CARD_IMG(k)}" alt="${r.name}" onclick="bcInspect('${k}')">`).join('')}</div>
          <div class="bc-ledger-name">${r.name} · ${3 - d} left</div>
        </div>`;
      }).join('')}
    </div>
    <button class="cg-btn secondary" onclick="bcCloseOverlay()">Close</button>
  </div>`;
  el.classList.add('open');
}

// Full-size single-card inspect, on its own top-most layer
function bcInspect(role) {
  let el = document.getElementById('bc-inspect-layer');
  if (!role) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'bc-inspect-layer';
    el.className = 'bc-inspect';
    el.onclick = () => el.remove();
    document.body.appendChild(el);
  }
  el.innerHTML = `<img src="${BC_CARD_IMG(role)}" alt="${BC_ROLES_ALL[role].name}">`;
}

// ── AI heuristics (the other half of the multiplayer seam) ──

function _bcAiChallengeP(ai, role) {
  // Copies the AI can account for: its own hidden + everyone's revealed
  let known = ai.cards.filter(c => !c.revealed && c.role === role).length;
  for (const p of _bc.players) known += p.cards.filter(c => c.revealed && c.role === role).length;
  return [0.15, 0.3, 0.6, 0.9][Math.min(known, 3)];
}

function _bcAiAction(ai) {
  const rivals = _bcAlive().filter(p => p !== ai);
  const target = rivals.reduce((a, b) => (b.acorns > a.acorns ? b : a), rivals[0]);
  if (ai.acorns >= 10) return { action: 'banish', target };
  if (ai.acorns >= 7 && Math.random() < 0.8) return { action: 'banish', target };
  if (ai.acorns >= 3 && (_bcHasRole(ai, 'adder') || Math.random() < 0.1)) return { action: 'sting', target };
  if (_bcHasRole(ai, 'elder') || Math.random() < 0.2) return { action: 'decree' };
  if (_bcHasRole(ai, 'magpie') && target.acorns >= 2 && Math.random() < 0.7) return { action: 'pilfer', target };
  if (_bcHasRole(ai, 'owl') && Math.random() < 0.35) return { action: 'consult' };
  return Math.random() < 0.6 ? { action: 'gather' } : { action: 'forage' };
}

// ── Influence loss / win check ────────────────

async function _bcLoseInfluence(p, why) {
  const hidden = _bcHidden(p);
  if (!hidden.length) return;
  let card;
  if (p.isHuman && hidden.length > 1) {
    const v = await _bcPrompt(`${why} \u2014 choose a card to turn face-up:`,
      hidden.map((c, i) => ({ label: `${BC_ROLES[c.role].icon} ${BC_ROLES[c.role].name}`, value: String(i) })));
    card = hidden[parseInt(v)];
  } else {
    card = hidden[Math.floor(Math.random() * hidden.length)];
  }
  card.revealed = true;
  _bcLog(`${p.name} loses influence \u2014 the ${BC_ROLES[card.role].name} is revealed.`);
  if (!_bcHidden(p).length) {
    p.alive = false;
    _bcLog(`\u{1F342} ${p.name} is cast out of the Court.`);
  }
  _bcRender();
}

function _bcWinner() {
  const alive = _bcAlive();
  return alive.length === 1 ? alive[0] : null;
}

// Return a (possibly proven) card to the deck and redraw
function _bcRecycleRole(p, role) {
  const card = p.cards.find(c => !c.revealed && c.role === role);
  if (!card) return;
  _bc.deck.push(card.role);
  _bc.deck.sort(() => Math.random() - 0.5);
  card.role = _bc.deck.pop();
  _bcSfx('card-flip.wav');
}

// ── Challenge phase ───────────────────────────
// Returns true if the claim DIED (claimant caught bluffing).

async function _bcChallengePhase(claimant, role, claimText) {
  for (const p of _bcAlive()) {
    if (p === claimant) continue;
    let challenges = false;
    if (p.isHuman) {
      const v = await _bcPrompt(`${claimText}. Challenge?`,
        [{ label: '\u2694 Challenge', value: 'yes' }, { label: 'Let it pass', value: 'no', cls: 'secondary' }]);
      challenges = v === 'yes';
    } else {
      challenges = Math.random() < _bcAiChallengeP(p, role);
    }
    if (!challenges) continue;

    _bcLog(`${p.name} challenges ${claimant.name}'s claim to the ${BC_ROLES[role].name}!`);
    await _bcThink(claimant, 900, 2400, ['{ a tense hush falls\u2026 }', '{ all eyes turn\u2026 }', '{ someone swallows hard\u2026 }']);
    if (_bcHasRole(claimant, role)) {
      _bcLog(`${claimant.name} reveals the ${BC_ROLES[role].name} \u2014 the challenge fails.`);
      _bcRecycleRole(claimant, role);
      await _bcLoseInfluence(p, 'A failed challenge');
      return false;
    } else {
      _bcLog(`${claimant.name} was bluffing!`);
      await _bcLoseInfluence(claimant, 'Caught bluffing');
      return true;
    }
  }
  return false;
}

// ── Block phase ───────────────────────────────
// Returns true if the action was blocked.

async function _bcBlockPhase(actor, action, target) {
  // Who may block, and with what
  let blockers = [];
  if (action === 'gather') blockers = _bcAlive().filter(p => p !== actor).map(p => ({ p, roles: ['elder'] }));
  if (action === 'pilfer') blockers = [{ p: target, roles: ['magpie', 'owl'] }];
  if (action === 'sting') blockers = [{ p: target, roles: ['hedgewitch'] }];

  for (const { p, roles } of blockers) {
    if (!p || !p.alive) continue;
    let blockRole = null;
    if (p.isHuman) {
      const opts = roles.map(r => ({ label: `\u{1F6E1} Block as ${BC_ROLES[r].name}`, value: r }));
      opts.push({ label: 'Allow it', value: 'no', cls: 'secondary' });
      const v = await _bcPrompt(`${actor.name} uses ${action.toUpperCase()}${target === p ? ' on you' : ''}. Block?`, opts);
      if (v !== 'no') blockRole = v;
    } else {
      blockRole = roles.find(r => _bcHasRole(p, r)) || (Math.random() < 0.12 ? roles[0] : null);
    }
    if (!blockRole) continue;

    _bcLog(`${p.name} claims the ${BC_ROLES[blockRole].name} to block!`);
    // The actor may challenge the block
    let challenge = false;
    if (actor.isHuman) {
      const v = await _bcPrompt(`${p.name} blocks as the ${BC_ROLES[blockRole].name}. Challenge the block?`,
        [{ label: '\u2694 Challenge', value: 'yes' }, { label: 'Accept the block', value: 'no', cls: 'secondary' }]);
      challenge = v === 'yes';
    } else {
      challenge = Math.random() < _bcAiChallengeP(actor, blockRole);
    }
    if (!challenge) {
      _bcLog('The block stands.');
      if (action === 'pilfer' || action === 'sting') _bcSfx('bowl.wav');
      return true;
    }

    _bcLog(`${actor.name} challenges the block!`);
    await _bcThink(p, 900, 2400, ['{ a tense hush falls\u2026 }', '{ the Court leans in\u2026 }']);
    if (_bcHasRole(p, blockRole)) {
      _bcLog(`${p.name} truly holds the ${BC_ROLES[blockRole].name}.`);
      _bcRecycleRole(p, blockRole);
      await _bcLoseInfluence(actor, 'A failed challenge');
      if (action === 'pilfer' || action === 'sting') _bcSfx('bowl.wav');
      return true;
    } else {
      _bcLog(`${p.name} was bluffing the block!`);
      await _bcLoseInfluence(p, 'Caught bluffing');
      return false;
    }
  }
  return false;
}

// ── Actions ───────────────────────────────────

async function _bcDoAction(actor, action, target) {
  const A = {
    forage:  { cost: 0, claim: null },
    gather:  { cost: 0, claim: null, blockable: true },
    decree:  { cost: 0, claim: 'elder' },
    pilfer:  { cost: 0, claim: 'magpie', blockable: true },
    sting:   { cost: 3, claim: 'adder', blockable: true },
    consult: { cost: 0, claim: 'owl' },
    banish:  { cost: 7, claim: null },
  }[action];

  actor.acorns -= A.cost;  // costs are paid on declaration, Coup-style

  const names = { forage: 'forages (+1 acorn)', gather: 'gathers from the commons (+2)',
    decree: 'issues a Decree (+3)', pilfer: `pilfers from ${target?.name}`,
    sting: `sends the Adder after ${target?.name}`, consult: 'consults the Owl',
    banish: `spends 7 acorns to banish ${target?.name}` };
  _bcLog(`${actor.name} ${names[action]}.`);
  _bcRender();
  await _bcSleep(500);

  if (A.claim) {
    const died = await _bcChallengePhase(actor, A.claim, `${actor.name} claims the ${BC_ROLES[A.claim].name}`);
    if (died || !actor.alive) return;
  }
  if (A.blockable && target !== undefined || action === 'gather') {
    if (A.blockable) {
      const blocked = await _bcBlockPhase(actor, action, target);
      if (blocked || !actor.alive) return;
    }
  }
  if (target && !target.alive && (action === 'pilfer' || action === 'sting' || action === 'banish')) return;

  switch (action) {
    case 'forage': actor.acorns += 1; _bcSfx('coins.mp3'); break;
    case 'gather': actor.acorns += 2; _bcSfx('coins.mp3'); break;
    case 'decree': actor.acorns += 3; _bcSfx('coins.mp3'); break;
    case 'pilfer': {
      const take = Math.min(2, target.acorns);
      target.acorns -= take; actor.acorns += take;
      if (take > 0) _bcSfx('coins.mp3');
      _bcLog(`${actor.name} pilfers ${take} acorn${take === 1 ? '' : 's'} from ${target.name}.`);
      break;
    }
    case 'sting': _bcSfx('stab.wav'); await _bcLoseInfluence(target, 'The Adder strikes'); break;
    case 'banish': await _bcLoseInfluence(target, 'Banished by decree of acorns'); break;
    case 'consult': await _bcConsult(actor); break;
  }
  _bcRender();
}

async function _bcConsult(p) {
  const drawn = [_bc.deck.pop(), _bc.deck.pop()].filter(Boolean);
  const hidden = _bcHidden(p);
  const pool = [...hidden.map(c => c.role), ...drawn];
  let keep = [];
  if (p.isHuman) {
    const need = hidden.length;
    const remaining = [...pool];
    for (let k = 0; k < need; k++) {
      const v = await _bcPrompt(`The Owl shows you the cards. Keep ${need - k} more:`,
        remaining.map((r, i) => ({ label: `${BC_ROLES[r].icon} ${BC_ROLES[r].name}`, value: String(i) })));
      keep.push(remaining.splice(parseInt(v), 1)[0]);
    }
    remaining.forEach(r => _bc.deck.push(r));
  } else {
    const prio = ['elder', 'hedgewitch', 'adder', 'magpie', 'owl'];
    pool.sort((a, b) => prio.indexOf(a) - prio.indexOf(b));
    keep = pool.slice(0, hidden.length);
    pool.slice(hidden.length).forEach(r => _bc.deck.push(r));
  }
  hidden.forEach((c, i) => { c.role = keep[i]; });
  _bc.deck.sort(() => Math.random() - 0.5);
  _bcLog(`${p.name} consults the Owl and rearranges their secrets.`);
}

// ── Turn loop ─────────────────────────────────

async function _bcHumanAction(me) {
  const rivals = _bcAlive().filter(p => p !== me);
  const opts = [];
  if (me.acorns < 10) {
    opts.push({ label: '\u{1F330} Forage (+1)', value: 'forage' });
    opts.push({ label: '\u{1F33E} Gather (+2)', value: 'gather' });
    opts.push({ label: `${BC_ROLES.elder.icon} Decree (+3)`, value: 'decree' });
    opts.push({ label: `${BC_ROLES.magpie.icon} Pilfer 2`, value: 'pilfer' });
    if (me.acorns >= 3) opts.push({ label: `${BC_ROLES.adder.icon} Sting (3)`, value: 'sting' });
    opts.push({ label: `${BC_ROLES.owl.icon} Consult`, value: 'consult' });
  }
  if (me.acorns >= 7) opts.push({ label: '\u2696 Banish (7)', value: 'banish', cls: me.acorns >= 10 ? '' : 'secondary' });

  const action = await _bcPrompt(me.acorns >= 10 ? 'Ten acorns \u2014 you MUST banish someone:' : 'Your move at Court:', opts);

  let target;
  if (['pilfer', 'sting', 'banish'].includes(action)) {
    const v = await _bcPrompt('Choose your target:',
      rivals.map((r, i) => ({ label: `${r.name} (\u{1F330}${r.acorns})`, value: String(i) })));
    target = rivals[parseInt(v)];
  }
  return { action, target };
}

async function _bcTurnLoop() {
  const session = _bc;
  while (!session.over) {
    if (_currentGame?.type !== 'briar' || _bc !== session) return; // left the table
    const p = session.players[session.turn];
    if (p.alive) {
      _bcRender();
      let action, target;
      if (p.isHuman) {
        _bcSfx('next.wav');
        ({ action, target } = await _bcHumanAction(p));
      } else {
        await _bcThink(p, 800, 2200);
        ({ action, target } = _bcAiAction(p));
      }
      await _bcDoAction(p, action, target);

      const w = _bcWinner();
      if (w) {
        session.over = true;
        if (w.isHuman) {
          _tvSoloFinish(session.ticket, true);
          _bcSfx('success.mp3');
          _bcLog('\u{1F451} You hold the last seat at the Briarwood Court! <strong>+4 gold</strong>');
        } else {
          _tvSoloFinish(session.ticket, false);
          _bcLog(`\u{1F451} ${w.name} holds the last seat. The Court adjourns.`);
        }
        _bcRender(`<div class="bc-options">
          <button class="cg-btn" onclick="startCardGame('briar')">Play Again</button>
          <button class="cg-btn secondary" onclick="openCardGameMenu()">\u2190 Games</button>
        </div>`);
        return;
      }
    }
    session.turn = (session.turn + 1) % session.players.length;
  }
}

// ── Entry point ───────────────────────────────

function startCardGame(type) {
  document.getElementById('tavern-card-menu').style.display = 'none';
  document.getElementById('tavern-menu').style.display = 'none';
  const area = document.getElementById('tavern-game-area');
  area.style.display = 'flex';

  if (type === 'briar') _startBriarCourt();
}

// ── Tavern celebration modal ──────────────────

function showTavernCelebration() {
  const modal = document.getElementById('tavern-cel-modal');
  if (modal) modal.style.display = 'flex';
}

function closeTavernCelebration() {
  const modal = document.getElementById('tavern-cel-modal');
  if (modal) modal.style.display = 'none';
}

// ══════════════════════════════════════════════
//  BRIAR COURT — MULTIPLAYER CLIENT (thin renderer)
// ══════════════════════════════════════════════
//  The server (lib/briar_engine.js) is authoritative. This renders the
//  redacted state it pushes and sends the local player's intents back.
//  AI seats advance on the SERVER clock (lib/game_rooms.js _serverTick); the
//  client never drives AI in multiplayer. A server-enforced per-phase deadline
//  (state.deadlineAt) guarantees no window stalls on an absent player.
//
//  Reuses the single-player visuals: BC_ROLES, BC_CARD_IMG, the .bc-* CSS.

let _bcmp = null;  // { code, channel, seats, mySeat, isHost, state }

function startBriarCourtMultiplayerNet({ code, channel, seats, isHost }) {
  const mySeat = _bcmpMySeat(seats);
  _bcmp = { code, channel, seats, mySeat, isHost, state: null, lastPhaseSig: '', _seenLog: 0 };
  _bcMultiplayer = { code, channel, players: seats };  // chat/typing reuse this
  // Let the lobby close this modal when a rematch drops us back to the room view.
  window.__closeActiveGameModal = _bcmpCloseGameOnly;
  _bcOpenTable();   // big modal + chat dock (from single-player MP path)
  const g = document.getElementById('bcmp-game');
  if (g) g.innerHTML = '<div class="bc-wait">Dealing the Court…</div>';
  // Drain any state that arrived before this setup completed
  if (_bcmpPendingState) { const s = _bcmpPendingState; _bcmpPendingState = null; bcmpOnState(s); }
}
let _bcmpPendingState = null;

function _bcmpMySeat(seats) {
  const me = (window._authUser && window._authUser.userId != null)
    ? window._authUser.userId : _bcMyUserId();
  const s = seats.find(x => !x.isAI && String(x.id) === String(me));
  return s ? s.seat : null;
}

// Inbound game state from the server
function bcmpOnPresence(msg) {
  if (!_bcmp) return;
  _bcmp.absent = _bcmp.absent || {};
  if (msg.present) delete _bcmp.absent[msg.seat];
  else _bcmp.absent[msg.seat] = msg.name;
  _bcmpRender();
}

function bcmpOnState(state) {
  if (!_bcmp) { _bcmpPendingState = state; return; }  // arrived before setup; buffer
  _bcmp.state = state;
  _bcmpRender();

  // Sounds on phase transitions (best-effort, host or not)
  _bcmpSounds(state);

  // Host drives any AI seat the engine is waiting on
  if (_bcmp.isHost) _bcmpMaybeDriveAI(state);
}

// Host-only "Run it back" button (§3.4), plus the always-present Leave.
function _bcmpEndOptions() {
  const rematch = _bcmp && _bcmp.isHost
    ? `<button class="cg-btn" onclick="bcmpRematch()">↻ Run it back</button>` : '';
  return `<div class="bc-options">${rematch}<button class="cg-btn secondary" onclick="bcLeaveTable()">← Leave table</button></div>`;
}

function bcmpOnOver(msg) {
  if (!_bcmp) return;
  _bcmp.over = true;   // leaving now just closes (no forfeit prompt)
  if (msg.ended) {
    const g = document.getElementById('bcmp-game');
    if (g) g.innerHTML = '<div class="bc-wait">The host ended the game.</div>'
      + `<div style="justify-content:center;margin-top:12px">${_bcmpEndOptions()}</div>`;
    return;
  }
  const mineWon = msg.winnerSeat === _bcmp.mySeat;
  if (mineWon) _bcSfx('success.mp3');   // the server pays the winner (a 'payout' event follows)
  const g = document.getElementById('bcmp-game');
  if (g) {
    const banner = mineWon
      ? kwi('crown') + ' You hold the last seat at the Briarwood Court! <strong>+4 gold</strong>'
      : `${kwi('crown')} ${_esc(msg.winnerName || 'A rival')} holds the last seat.`;
    _bcPromptSet(`<div class="card-game-message">${banner}</div>${_bcmpEndOptions()}`, true, true);
  }
}

function _bcmpMyUserId() {
  return (window._authUser && window._authUser.userId != null)
    ? window._authUser.userId
    : (typeof _bcMyUserId === 'function' ? _bcMyUserId() : null);
}

// Host runs it back (§3.4): the server resets the room to the lobby and
// broadcasts lobby_update, which reopens the lobby room view. We only close the
// game modal here — the SSE stays open (LobbySystem owns it) so that update
// arrives.
function bcmpRematch() {
  if (!_bcmp || !_bcmp.code) return;
  const code = _bcmp.code;
  apiFetch('/api/rooms/' + code + '/rematch', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  }).then(r => { if (r && r.ok) _bcmpCloseGameOnly(); }).catch(() => {});
}

// Close the game modal WITHOUT tearing down the lobby SSE (unlike bcLeaveTable,
// which calls LobbySystem.close()). Used on rematch so the lobby can reopen.
function _bcmpCloseGameOnly() {
  const bd = document.getElementById('bcmp-backdrop');
  if (bd) bd.style.display = 'none';
  if (typeof stopBriarMusic === 'function') stopBriarMusic();
  _bcmpClearAi();
  clearInterval(_bcmpDeadlineTimer); _bcmpDeadlineTimer = null;
  _bcmp = null; _spGame = null;
}

// ── Render the server's redacted view ──
function _bcmpRender() {
  const area = document.getElementById('bcmp-game');
  const s = _bcmp && _bcmp.state;
  if (!area || !s) return;

  const meSeat = _bcmp.mySeat;
  const me = s.players.find(p => p.seat === meSeat) || s.players[0];
  const myTurn = s.turnSeat === meSeat && s.phase === 'action';

  // A seat's reaction badge (wax seal / pill) animates only when that seat's
  // reaction CHANGES. The table re-renders on every state push — several a
  // second while AIs answer — and replaying the stamp on every seal each time
  // made the whole table pulse.
  const rxSeen = _bcmp._rxSeen || (_bcmp._rxSeen = {});
  const seatHtml = s.players.filter(p => p.seat !== meSeat).map(p => {
    const acting = p.seat === s.turnSeat;
    const typingBubble = (_bc && _bc._typing && p.id && _bc._typing[p.id])
      ? '<div class="bc-bubble whisper">{ whispering… }</div>' : '';
    const rx = _bcReactionClass(p);
    const rxLabel = _bcReactionLabel(p);
    const rxNew = !!p.reaction && rxSeen[p.seat] !== p.reaction;
    rxSeen[p.seat] = p.reaction || null;
    const warded = s.ward && s.ward.protectedSeat === p.seat;
    return `<div class="bc-seat ${!p.alive ? 'out' : ''} ${acting ? 'acting' : ''} ${warded ? 'warded' : ''} ${rx} ${rxNew ? 'rx-new' : ''}" data-seat="${p.seat}">
      ${typingBubble}
      ${rxLabel ? `<div class="bc-seat-react">${rxLabel}</div>` : ''}
      ${warded ? _bcWardBadge(s) : ''}
      <div class="bc-seat-name">${_esc(p.name)}${p.isAI ? ' <span class="lobby-ai-tag">AI</span>' : ''}</div>
      <div class="bc-seat-acorns">${kwi('acorn')} ${p.acorns}</div>
      <div class="bc-seat-cards">${p.cards.map(c => _bcmpCardHtml(c)).join('')}</div>
    </div>`;
  }).join('');

  const prompt = _bcmpPrompt(s, me, myTurn);
  // A prompt with buttons is a decision for you. On phones it becomes a bottom
  // sheet over the table (with your cards in its header), collapsible so you
  // can look at the table first; elsewhere it sits in the centre column.
  const hasDecision = /<button/.test(prompt);
  const sheetSig = [s.phase, s.turnSeat, P_sig(s)].join('|');
  if (_bcmp._sheetSig !== sheetSig) { _bcmp._sheetSig = sheetSig; _bcmp.sheetMin = false; }
  const sheetHead = hasDecision ? `<div class="bc-sheet-head" onclick="bcSheetToggle()">
      <span class="bc-sheet-hand">${me.cards.map(c => c.role
        ? `<img class="${c.revealed ? 'dead' : ''}" src="${BC_CARD_IMG(c.role)}" alt="${BC_ROLES_ALL[c.role].name}">` : '').join('')}</span>
      <span class="bc-sheet-acorns">${kwi('acorn')} ${me.acorns}</span>
      <span class="bc-sheet-label">${_bcmp.sheetMin ? 'Your move — tap to decide' : ''}</span>
      <span class="bc-sheet-min">${_bcmp.sheetMin ? '▴' : '▾'}</span>
    </div>` : '';

  const absent = _bcmp.absent && Object.keys(_bcmp.absent).length ? Object.values(_bcmp.absent) : null;
  const absentBanner = absent ? `<div class="bcmp-absent">${kwi('warn')} ${absent.map(_esc).join(', ')} disconnected — waiting for them to return…${_bcmp.isHost ? ' <button class="cg-btn secondary" onclick="bcmpEndGame()">End game</button>' : ''}</div>` : '';
  const meActing = s.turnSeat === meSeat && s.phase === 'action';
  const meWarded = s.ward && s.ward.protectedSeat === meSeat;
  area.innerHTML = `
    <div class="card-game briar">
      <div class="card-game-title">
        <span class="bc-title-name">${kwi('leaf')} Briarwood Court</span>
        <span id="bcmp-deadline" class="bcmp-deadline">${_bcmpDeadlineText(s)}</span>
        <span class="bc-title-tools"><button class="bc-help-btn" onclick="bcToggleHelp()" aria-label="Help">?</button>${typeof gameAudioControlHtml === 'function' ? gameAudioControlHtml() : ''}</span>
      </div>
      ${absentBanner}
      <div class="bc-seats">${seatHtml}</div>
      ${_bcmpTracker(s)}
      <div class="bc-log-scribe">
        <div class="bc-log-head">The Scribe's Ledger</div>
        <div class="bc-log">${s.log.map(l => `<div>${l}</div>`).join('')}</div>
      </div>
      <div class="bc-you-seat bc-seat you ${meActing ? 'acting' : ''} ${!me.alive ? 'out' : ''} ${meWarded ? 'warded' : ''}" data-seat="${meSeat}">
        ${meWarded ? _bcWardBadge(s) : ''}
        <div class="bc-seat-name">You${meActing ? ' <span class="bc-you-turn">— your move</span>' : ''}</div>
        <div class="bc-seat-acorns">${kwi('acorn')} ${me.acorns}</div>
        <div class="bc-hand">${me.cards.map(c => _bcmpHandCard(c)).join('')}</div>
      </div>
      <div class="bc-center">
        ${_bcSeasonBanner(s)}
        <div class="bc-prompt ${hasDecision ? 'has-decision' : 'waiting'} ${hasDecision && _bcmp.sheetMin ? 'min' : ''}">${sheetHead}<div class="bc-prompt-body">${prompt}</div></div>
      </div>
    </div>`;
  const lg = area.querySelector('.bc-log');
  if (lg) lg.scrollTop = lg.scrollHeight;
  _bcApplyPassTints(s);
  _bcFlashFromLog(s);
  _bcmpEnsureDeadlineTimer();
  _bcSeasonReveal(s);
  _bcChallengeFx(s);
}

// Phone decision sheet: collapse to peek at the table, tap again to decide.
function P_sig(s) { const P = s.pending || {}; return [P.action, P.actorSeat, P.targetSeat, P.blockerSeat, P.loserSeat].join(','); }
function bcSheetToggle() {
  if (!_bcmp || !document.body.classList.contains('kw-shell')) return;
  _bcmp.sheetMin = !_bcmp.sheetMin;
  _bcmpRender();
}

// ── Challenge arrow ──
// When anyone challenges anyone (AI vs AI included), draw a purple
// "Challenge" arrow from challenger to challenged, then stamp the result on
// the challenged seat: green "holds the X" or red "Bluff!". Driven by the
// engine's lastChallenge event (deduped on seq), on a body-level layer so
// table re-renders underneath don't cut it short.
function _bcChallengeFx(s) {
  const ev = s.lastChallenge;
  // First render of this table: note where we start, so joining mid-game
  // doesn't replay an old challenge (but a fresh game's first one still shows).
  if (_bcmp._chSeq === undefined) { _bcmp._chSeq = ev ? ev.seq : 0; return; }
  if (!ev || ev.seq <= _bcmp._chSeq) return;
  _bcmp._chSeq = ev.seq;
  const seatEl = seat => document.querySelector(`#bcmp-game .bc-seat[data-seat="${seat}"]`);
  const a = seatEl(ev.challengerSeat), b = seatEl(ev.targetSeat);
  if (!a || !b) return;
  const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
  const x1 = ra.left + ra.width / 2, y1 = ra.top + ra.height / 2;
  const x2 = rb.left + rb.width / 2, y2 = rb.top + rb.height / 2;
  // Stop the arrow at the target plaque's edge rather than its centre.
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const pad = Math.min(rb.width, rb.height) * 0.45;
  const ex = x2 - (x2 - x1) / len * pad, ey = y2 - (y2 - y1) / len * pad;
  // Arc it (bowing up/left) so it passes over the seats in between rather
  // than through them; the label sits on the arc's midpoint.
  let nx = -(ey - y1), ny = ex - x1;
  const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
  if (ny > 0 || (ny === 0 && nx > 0)) { nx = -nx; ny = -ny; }
  const bow = Math.min(90, len * 0.35);
  const cx = (x1 + ex) / 2 + nx * bow, cy = (y1 + ey) / 2 + ny * bow;
  const mx = 0.25 * x1 + 0.5 * cx + 0.25 * ex, my = 0.25 * y1 + 0.5 * cy + 0.25 * ey;
  const role = (BC_ROLES_ALL[ev.role] || { name: ev.role }).name;
  const layer = document.createElement('div');
  layer.className = 'bc-fx-layer';
  layer.innerHTML = `
    <svg class="bc-fx-svg" width="100%" height="100%">
      <defs><marker id="bcfx-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M0,0 L10,5 L0,10 z" class="bc-fx-head"></path></marker></defs>
      <path class="bc-fx-line" d="M${x1},${y1} Q${cx},${cy} ${ex},${ey}" pathLength="100" fill="none"
        marker-end="url(#bcfx-head)" style="--len:100"></path>
    </svg>
    <div class="bc-fx-label" style="left:${mx}px;top:${my}px">${kwi('battles')} Challenge</div>
    <div class="bc-fx-result ${ev.held ? 'held' : 'bluff'}" style="left:${x2}px;top:${rb.top}px">
      ${ev.held ? `${kwi('check')} Holds the ${_esc(role)}` : kwi('close') + ' Bluff!'}</div>`;
  document.body.appendChild(layer);
  setTimeout(() => layer.classList.add('leaving'), 2400);
  setTimeout(() => layer.remove(), 3000);
}

// Shield badge on a warded seat plaque (the ward was cast in the open).
function _bcWardBadge(s) {
  const caster = s.players.find(p => p.seat === s.ward.expiresOnSeat);
  const by = caster ? (caster.seat === _bcmp.mySeat ? 'you' : caster.name) : 'a Hedgewitch';
  return `<div class="bc-ward-badge" title="Warded by ${_esc(by)} — Pilfer and Sting fail against this seat until ${_esc(by)}'s next turn">${kwi('clan')}</div>`;
}

// Court Seasons banner. Flips in when the season changes (tracked per table so
// ordinary re-renders don't replay the animation).
function _bcSeasonBanner(s) {
  if (!s.seasonsEnabled || !s.season || !BC_SEASONS[s.season]) return '';
  const k = BC_SEASONS[s.season];
  // seasonSeq (not the key) marks a new draw — a season can repeat across a reshuffle.
  const flip = _bcmp._bannerSeq !== undefined && _bcmp._bannerSeq !== s.seasonSeq;
  _bcmp._bannerSeq = s.seasonSeq;
  return `<div class="bc-season ${flip ? 'flip' : ''}" title="Court Seasons — a new season turns each round">
    ${_bcSeasonArt(s.season, 'bc-season-thumb')}
    <span class="bc-season-body"><span class="bc-season-name">${k.name}</span><span class="bc-season-text">${k.text}</span></span>
  </div>`;
}

// ── Season draw reveal ──
// When a new season turns (seasonSeq changes — including the opening draw),
// the card flips up centre-table over a themed burst of particles, its sound
// plays, then it shrinks away toward the banner. A body-level layer, so table
// re-renders underneath never interrupt it.
const BC_SEASON_FX = {
  harvest:  { n: 34, glyphs: ['🌾', '🍂', '✦', '✦'], mode: 'rise' },
  frost:    { n: 44, glyphs: ['❄', '❅', '❆', '·'],   mode: 'fall' },
  festival: { n: 60, glyphs: null,                    mode: 'burst' },   // confetti chips
  shadows:  { n: 30, glyphs: ['✧', '·', '✦'],         mode: 'wisp' },
  quiet:    { n: 14, glyphs: ['🍃', '🍂'],             mode: 'drift' },
};
// While a reveal plays the table holds still: solo AI timers wait for it
// (multiplayer: the server holds AI for the same window, see game_rooms).
let _bcRevealUntil = 0;
const BC_REVEAL_MS = 3300, BC_REVEAL_MS_REDUCED = 2100;
function _bcSeasonReveal(s) {
  if (!s.seasonsEnabled || !s.season || !BC_SEASONS[s.season]) return;
  if (_bcmp._revealSeq === s.seasonSeq) return;
  _bcmp._revealSeq = s.seasonSeq;
  const key = s.season, k = BC_SEASONS[key], fx = BC_SEASON_FX[key];
  _bcSfx(`season_${key}.mp3`);
  document.querySelectorAll('.bc-season-reveal').forEach(el => el.remove());
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rnd = (a, b) => a + Math.random() * (b - a);
  let parts = '';
  if (!reduced) {
    for (let i = 0; i < fx.n; i++) {
      const style = [
        `--x:${rnd(-48, 48).toFixed(1)}vw`, `--y:${rnd(-40, 40).toFixed(1)}vh`,
        `--dx:${rnd(-18, 18).toFixed(1)}vw`, `--rot:${Math.round(rnd(-540, 540))}deg`,
        `--d:${rnd(1.6, 3.2).toFixed(2)}s`, `--delay:${rnd(0, 0.9).toFixed(2)}s`,
        `--s:${rnd(0.6, 1.5).toFixed(2)}`, `--hue:${Math.round(rnd(0, 360))}`,
      ].join(';');
      const glyph = fx.glyphs ? fx.glyphs[i % fx.glyphs.length] : '';
      parts += `<span class="bc-sfx-p ${fx.mode}" style="${style}">${glyph}</span>`;
    }
  }
  const el = document.createElement('div');
  el.className = `bc-season-reveal season-${key}${reduced ? ' reduced' : ''}`;
  el.innerHTML = `<div class="bc-sfx-glow"></div>${parts}
    <div class="bc-season-reveal-card">
      ${_bcSeasonArt(key, 'bc-season-reveal-art')}
      <div class="bc-season-reveal-name">${k.name}</div>
      <div class="bc-season-reveal-text">${k.text}</div>
    </div>`;
  const total = reduced ? BC_REVEAL_MS_REDUCED : BC_REVEAL_MS;
  _bcRevealUntil = Date.now() + total;
  const finish = () => {
    if (!el.isConnected) return;
    el.remove();
    _bcRevealUntil = 0;
    // Solo: re-plan AI timers now that the table is live again.
    if (_bcmp && _bcmp.solo) { _bcmpClearAi(); _bcmpMaybeDriveAI(_bcmp.state); }
  };
  el.addEventListener('click', finish);   // tap to dismiss early
  document.body.appendChild(el);
  setTimeout(() => {
    // Fly the card into the season banner at the centre of the table.
    const banner = document.querySelector('#bcmp-game .bc-season');
    const card = el.querySelector('.bc-season-reveal-card');
    if (banner && card) {
      const b = banner.getBoundingClientRect(), c = card.getBoundingClientRect();
      card.style.setProperty('--tx', `${Math.round(b.left + b.width / 2 - (c.left + c.width / 2))}px`);
      card.style.setProperty('--ty', `${Math.round(b.top + b.height / 2 - (c.top + c.height / 2))}px`);
    }
    el.classList.add('leaving');
  }, total - 700);
  setTimeout(finish, total);
}

// ── Decision-timer countdown (§3.2) ──
// The server stamps deadlineAt onto each pushed multiplayer state (solo has no
// server clock, so deadlineAt is absent and no countdown shows). A single 500ms
// interval refreshes just the countdown text IN PLACE — the element is always
// present and keeps a reserved height (CSS min-height), never toggling display,
// so the modal doesn't expand/contract as it ticks or re-renders.
let _bcmpDeadlineTimer = null;
function _bcmpDeadlineText(s) {
  if (!s || s.phase === 'gameover' || !s.deadlineAt) return '';
  const remain = Math.max(0, Math.ceil((s.deadlineAt - Date.now()) / 1000));
  return `${kwi('hourglass')} auto-resolves in ${remain}s`;
}
function _bcmpEnsureDeadlineTimer() {
  if (_bcmpDeadlineTimer) return;
  _bcmpDeadlineTimer = setInterval(_bcmpUpdateDeadline, 500);
}
function _bcmpUpdateDeadline() {
  const el = document.getElementById('bcmp-deadline');
  if (!el) { clearInterval(_bcmpDeadlineTimer); _bcmpDeadlineTimer = null; return; }
  const s = _bcmp && _bcmp.state;
  const text = _bcmpDeadlineText(s);
  if (el.textContent !== text) el.textContent = text;   // update in place, no reflow of the whole modal
  const remain = (s && s.deadlineAt) ? Math.ceil((s.deadlineAt - Date.now()) / 1000) : 999;
  el.className = 'bcmp-deadline' + (text && remain <= 5 ? ' urgent' : '');
}

function _bcReactionClass(p) {
  if (!p.reaction) return '';
  return { passed: 'react-passed', challenging: 'react-challenge', blocking: 'react-block',
           paid: 'react-passed', refused: 'react-block' }[p.reaction] || '';
}
function _bcReactionLabel(p) {
  // 'passed' renders as a wax-seal stamp (styled in CSS via .react-passed);
  // the others stay as small status pills.
  return { passed: 'PASSED', challenging: kwi('battles') + ' Challenging', blocking: kwi('clan') + ' Blocking',
           paid: 'PAID', refused: kwi('quill') + ' Refused' }[p.reaction] || '';
}

// After each render, scan the newest log line for a just-resolved challenge
// and briefly flash the loser's seat red. Tracked so we only flash once.
// Drive ALL reaction tints from the log, since challenges resolve too fast
// for a mid-challenge state to ever be pushed. We scan log lines added since
// the last render and flash the relevant seat the relevant colour.
function _bcFlashFromLog(s) {
  if (!s || !s.log || !s.log.length) return;
  if (!_bcmp._seenLog) _bcmp._seenLog = 0;
  // Only react to genuinely new lines (the log is a sliding window of ~14)
  const newLines = s.log.slice(_bcmp._seenLog);
  _bcmp._seenLog = s.log.length;

  const seatByName = who => s.players.find(p =>
    p.name === who || (p.seat === _bcmp.mySeat && who === 'You'));
  const flash = (seat, cls, ms) => {
    if (!seat) return;
    const el = document.querySelector(`#bcmp-game .bc-seat[data-seat="${seat.seat}"]`);
    if (!el) return;  // it's our own seat (not rendered as a .bc-seat) or gone
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms || 1100);
  };

  for (const line of newLines) {
    let m;
    if ((m = line.match(/^(.+?) challenges /))) {
      flash(seatByName(m[1]), 'react-challenge', 1300);     // purple
    } else if ((m = line.match(/^(.+?) claims the .+ to block/))) {
      flash(seatByName(m[1]), 'react-block', 1300);          // blue
    } else if ((m = line.match(/^(.+?) (was bluffing|loses influence|is cast out)/))) {
      flash(seatByName(m[1]), 'react-fail', 900);            // red
    } else if ((m = line.match(/^The (block stands|challenge fails)/))) {
      // a successful defence — briefly green the actor/blocker if we can tell
    }
  }
}

// When several players PASS (no log line per pass), tint passers green from
// the pushed reaction state — brief but better than nothing.
function _bcApplyPassTints(s) {
  if (!s) return;
  for (const p of s.players) {
    if (p.reaction === 'passed' || p.reaction === 'paid') {
      const el = document.querySelector(`#bcmp-game .bc-seat[data-seat="${p.seat}"]`);
      if (el) el.classList.add('react-passed');
    }
  }
}

function _bcmpCardHtml(c) {
  if (c.revealed && c.role) {
    return `<div class="bc-card revealed-img"><img src="${BC_CARD_IMG(c.role)}" alt="${BC_ROLES_ALL[c.role].name}"></div>`;
  }
  return `<div class="bc-card back">${kwi('spark')}</div>`;
}
function _bcmpHandCard(c) {
  if (!c.role) return `<div class="bc-hand-card back-lg">${kwi('spark')}</div>`;
  const r = BC_ROLES_ALL[c.role];
  return `<div class="bc-hand-card ${c.revealed ? 'dead' : ''}" title="${r.name} — ${r.power}">
    <img src="${BC_CARD_IMG(c.role)}" alt="${r.name}"></div>`;
}
function _bcmpTracker(s) {
  const dead = {};
  s.players.forEach(p => p.cards.forEach(c => { if (c.revealed && c.role) dead[c.role] = (dead[c.role] || 0) + 1; }));
  // Each role has three copies. Filled pips = copies still hidden somewhere in
  // the Court; hollow pips = copies already revealed (cast out). So a role with
  // three hollow pips can no longer be truthfully claimed by anyone.
  const roles = _bcRoster(s).map(k => [k, BC_ROLES_ALL[k]]).map(([k, r]) => {
    const d = dead[k] || 0;
    const remain = 3 - d;
    const pips = [0, 1, 2].map(i => `<span class="bc-pip ${i < remain ? 'live' : 'spent'}"></span>`).join('');
    return `<span class="bc-tracker-role ${remain === 0 ? 'gone' : ''}" title="${r.name}: ${remain} of 3 still hidden">${r.icon}${pips}</span>`;
  }).join('');
  return `<div class="bc-tracker-wrap">
    <div class="bc-tracker" onclick="bcToggleLedger()" title="The Court ledger — filled pips are copies still hidden">${roles}</div>
    <div class="bc-tracker-legend"><span class="bc-pip live"></span> hidden <span class="bc-pip spent"></span> revealed</div>
  </div>`;
}

// ── Decide what this player can do in the current phase ──
function _bcmpPrompt(s, me, myTurn) {
  if (!me.alive) {
    if (_bcmp.spectating) return `<div class="bc-question bc-waiting">${kwi('eye')} Spectating — the Court plays on without you.</div>
      <div class="bc-options">${_b('← Leave table', 'bcForfeitAndLeave()', 'secondary')}</div>`;
    const humansIn = s.players.some(p => p.alive && !p.isAI);
    return `<div class="bc-question">${kwi('leaffall')} You have been cast out of the Court.${humansIn ? '' : ' Only courtiers remain.'}</div>
      <div class="bc-options">${_b(kwi('eye') + ' Spectate', 'bcSpectate()')}${_b('← Leave table', 'bcForfeitAndLeave()', 'secondary')}</div>`;
  }
  const P = s.pending;

  // My action turn
  if (myTurn) {
    // Costs/yields come from the view, so Seasons (Frost, Harvest Moon) show true.
    const costs = s.costs || { sting: 3, ward: 2, banish: 7 };
    const fg = s.forageGain != null ? s.forageGain : 1, gg = s.gatherGain != null ? s.gatherGain : 2;
    const acts = [];   // { action, label, onclick }
    if (me.acorns < 10) {
      acts.push({ action: 'forage', label: `${kwi('acorn')} Forage (+${fg})`, onclick: `bcmpAct('forage')` });
      acts.push({ action: 'gather', label: `${kwi('food')} Gather (+${gg})${s.gatherBlockable === false ? ' · unblockable' : ''}`, onclick: `bcmpAct('gather')` });
      acts.push({ action: 'decree', label: `${BC_ROLES_ALL.elder.icon} Decree (+3)`, onclick: `bcmpAct('decree')` });
      acts.push({ action: 'pilfer', label: `${BC_ROLES_ALL.magpie.icon} Pilfer`, onclick: `bcmpTarget('pilfer')` });
      if (me.acorns >= costs.sting) acts.push({ action: 'sting', label: `${BC_ROLES_ALL.adder.icon} Sting (${costs.sting})`, onclick: `bcmpTarget('sting')` });
      acts.push({ action: 'consult', label: `${BC_ROLES_ALL.owl.icon} Consult`, onclick: `bcmpAct('consult')` });
      if (me.acorns >= costs.ward) acts.push({ action: 'ward', label: `${kwi('clan')} Ward (${costs.ward})`, onclick: `bcmpTarget('ward')` });
      if (_bcRoster(s).includes('heron')) acts.push({ action: 'tithe', label: `${BC_ROLES_ALL.heron.icon} Tithe`, onclick: `bcmpAct('tithe')` });
    }
    if (me.acorns >= costs.banish) acts.push({ action: 'banish', label: `${kwi('market')} Banish (${costs.banish})`, onclick: `bcmpTarget('banish')` });
    // Safe = needs no claim, or a hidden card of yours backs the claim.
    // Bluff = claims a role you don't hold (legal, but a challenge catches it).
    const safe = [], bluff = [];
    for (const a of acts) {
      const role = BC_ACTION_CLAIM[a.action];
      if (!role) safe.push(_bt(a.label, a.onclick, '', 'Safe — no role claim needed'));
      else if (_bcHolds(me, role)) safe.push(_bt(a.label, a.onclick, 'bc-safe-claim', `Safe — you hold the ${BC_ROLES_ALL[role].name}`));
      else bluff.push(_bt(a.label, a.onclick, 'bc-bluff', `Bluff — you don't hold the ${BC_ROLES_ALL[role].name}. A challenge will catch you.`));
    }
    const q = me.acorns >= 10 ? 'Ten acorns — you MUST banish someone:' : 'Your move at Court:';
    return `<div class="bc-question">${q}</div>
      <div class="bc-act-group"><div class="bc-act-group-label">Safe</div><div class="bc-options">${safe.join('')}</div></div>
      ${bluff.length ? `<div class="bc-act-group bluff"><div class="bc-act-group-label">Bluff</div><div class="bc-options">${bluff.join('')}</div></div>` : ''}`;
  }

  if (!P) return _waiting(s);

  // Challenge an action claim (anyone but the actor who hasn't yet decided)
  if (s.phase === 'challengeAction' && P.actorSeat !== me.seat && !(P.passes || []).includes(me.seat)) {
    const actor = s.players.find(p => p.seat === P.actorSeat);
    return `<div class="bc-question">${_esc(actor.name)} claims the ${BC_ROLES_ALL[P.claim].name}. Challenge?</div>
      <div class="bc-options">${_b(kwi('battles') + ' Challenge', `bcmpReact('challengeAction',true)`)}${_b('Let it pass', `bcmpReact('challengeAction',false)`, 'secondary')}</div>`;
  }

  // Block (only eligible blocker who hasn't passed)
  if (s.phase === 'block' && _bcmpCanBlock(s, me) && !(P.passes || []).includes(me.seat)) {
    const actor = s.players.find(p => p.seat === P.actorSeat);
    const roles = P.action === 'gather' ? ['elder'] : (P.action === 'pilfer' ? ['magpie', 'owl'] : ['hedgewitch']);
    const onYou = P.targetSeat === me.seat;
    const opts = roles.map(r => _bcHolds(me, r)
        ? _bt(`${kwi('clan')} Block as ${BC_ROLES_ALL[r].name}`, `bcmpBlock('${r}')`, 'bc-safe-claim', `Safe — you hold the ${BC_ROLES_ALL[r].name}`)
        : _bt(`${kwi('clan')} Block as ${BC_ROLES_ALL[r].name}`, `bcmpBlock('${r}')`, 'bc-bluff', `Bluff — you don't hold the ${BC_ROLES_ALL[r].name}. A challenge will catch you.`)).join('')
      + _b('Allow it', `bcmpBlock('')`, 'secondary');
    return `<div class="bc-question">${_esc(actor.name)} uses ${P.action.toUpperCase()}${onYou ? ' on you' : ''}. Block?</div><div class="bc-options">${opts}</div>`;
  }

  // Challenge a block (only the actor decides)
  if (s.phase === 'challengeBlock' && P.actorSeat === me.seat) {
    const blocker = s.players.find(p => p.seat === P.blockerSeat);
    return `<div class="bc-question">${_esc(blocker.name)} blocks as the ${BC_ROLES_ALL[P.blockRole].name}. Challenge the block?</div>
      <div class="bc-options">${_b(kwi('battles') + ' Challenge', `bcmpReact('challengeBlock',true)`)}${_b('Accept', `bcmpReact('challengeBlock',false)`, 'secondary')}</div>`;
  }

  // Lose influence (only the loser)
  if (s.phase === 'loseInfluence' && P.loserSeat === me.seat) {
    const hidden = me.cards.map((c, i) => ({ c, i })).filter(x => !x.c.revealed && x.c.role);
    return `<div class="bc-question">${_esc(P.why || 'Choose a card to reveal')}:</div>
      <div class="bc-options">${hidden.map(x => _b(`${BC_ROLES_ALL[x.c.role].icon} ${BC_ROLES_ALL[x.c.role].name}`, `bcmpLose(${x.i})`)).join('')}</div>`;
  }

  // Consult (Owl) — only the actor, with the revealed pool
  if (s.phase === 'consult' && P.actorSeat === me.seat && P.consultPool) {
    return _bcmpConsultPrompt(P);
  }

  // Heron tithe. Two independent parts, shown together:
  //  • answer the tithe (everyone but the tither): pay 1, or refuse by
  //    claiming the Heron;
  //  • refusals stack up as they come in — challenge any one of them, or
  //    pass on all you've seen (a later refusal asks again).
  if (s.phase === 'titheBlock') {
    const actor = s.players.find(p => p.seat === P.actorSeat);
    const mustAnswer = P.actorSeat !== me.seat && !(P.responded || []).includes(me.seat);
    const open = P.titheOpen || [];
    if (mustAnswer || open.length) {
      let html = '';
      if (open.length) {
        const rows = open.map(r => {
          const who = s.players.find(p => p.seat === r);
          return `<div class="bc-refusal">
            <span class="bc-refusal-text">${BC_ROLES_ALL.heron.icon} <b>${_esc(who.name)}</b> refuses, claiming the Heron</span>
            ${_b(`${kwi('battles')} Challenge`, `bcmpTitheChallenge(${r})`)}
          </div>`;
        }).join('');
        html += `<div class="bc-question">${open.length === 1 ? 'A refusal — challenge it?' : 'Refusals — challenge one?'}</div>
          <div class="bc-refusals">${rows}</div>
          <div class="bc-options">${_b(open.length === 1 ? 'Let it stand' : 'Let them stand', 'bcmpTithePass()', 'secondary')}</div>`;
      }
      if (mustAnswer) {
        html += `<div class="bc-question">${_esc(actor.name)} claims the Heron and demands a tithe of 1 acorn.</div>
          <div class="bc-options">${_b(kwi('acorn') + ' Pay 1 acorn', `bcmpTithe(true)`)}${_bcHolds(me, 'heron')
            ? _bt(`${kwi('clan')} Refuse — claim the ${BC_ROLES_ALL.heron.name}`, `bcmpTithe(false)`, 'bc-safe-claim', 'Safe — you hold the Heron')
            : _bt(`${kwi('clan')} Refuse — claim the ${BC_ROLES_ALL.heron.name}`, `bcmpTithe(false)`, 'bc-bluff', "Bluff — you don't hold the Heron. Anyone may challenge a refusal.")}</div>
          <div class="bc-claim-warn">Anyone may challenge a refusal — caught bluffing, you lose a card and pay anyway.</div>`;
      }
      return html;
    }
  }

  return _waiting(s);
}

function _waiting(s) {
  const who = s.players.find(p => p.seat === s.turnSeat);
  const phaseLabel = {
    action: `Waiting for ${who ? who.name : 'a player'}…`,
    challengeAction: 'Awaiting challenges…',
    block: 'Awaiting a possible block…',
    challengeBlock: 'Awaiting the challenge decision…',
    loseInfluence: 'A courtier is choosing what to reveal…',
    consult: 'The Owl is consulted…',
    titheBlock: 'The Court answers the Heron\'s tithe…',
  }[s.phase] || 'Waiting…';
  return `<div class="bc-question bc-waiting">${phaseLabel}</div>`;
}

function _bcmpConsultPrompt(P) {
  // Pick `consultKeep` of the pool. Simple multi-step: tap to keep.
  _bcmp._consultKeep = _bcmp._consultKeep || [];
  const chosen = _bcmp._consultKeep;
  const need = P.consultKeep;
  const cards = P.consultPool.map((r, i) => {
    const sel = chosen.includes(i) ? ' selected' : '';
    return `<div class="bc-consult-card${sel}" onclick="bcmpConsultPick(${i})" title="${BC_ROLES_ALL[r].name}">
      <img src="${BC_CARD_IMG(r)}" alt="${BC_ROLES_ALL[r].name}"></div>`;
  }).join('');
  const ready = chosen.length === need;
  return `<div class="bc-question">The Owl shows you the cards. Keep ${need} (${chosen.length}/${need} chosen):</div>
    <div class="bc-consult-pool" style="--n:${P.consultPool.length}">${cards}</div>
    <div class="bc-options">${_b('Confirm', `bcmpConsultConfirm()`, ready ? '' : 'secondary disabled')}</div>`;
}
function bcmpConsultPick(i) {
  const k = _bcmp._consultKeep = _bcmp._consultKeep || [];
  const at = k.indexOf(i);
  const need = _bcmp.state.pending.consultKeep;
  if (at >= 0) k.splice(at, 1);
  else if (k.length < need) k.push(i);
  _bcmpRender();
}
function bcmpEndGame() {
  if (!_bcmp) return;
  apiFetch('/api/rooms/' + _bcmp.code + '/end', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
}

function bcmpConsultConfirm() {
  const k = _bcmp._consultKeep || [];
  if (k.length !== _bcmp.state.pending.consultKeep) return;
  _bcmp.channel.send({ kind: 'consult', keepIndices: k });
  _bcmp._consultKeep = [];
}

const _b = (label, onclick, cls) => `<button class="cg-btn ${cls || ''}" onclick="${onclick}">${label}</button>`;
// Button with a hover tooltip (Safe / Bluff labelling).
const _bt = (label, onclick, cls, title) => `<button class="cg-btn ${cls || ''}" onclick="${onclick}" title="${_esc(title)}">${label}</button>`;
// Does this player hold `role` among their still-hidden cards?
const _bcHolds = (p, role) => (p.cards || []).some(c => !c.revealed && c.role === role);

// Optimistic feedback: replace my prompt with a waiting note the instant I
// act, so I'm not left staring at live buttons until everyone else clicks.
function _bcmpAwait(text) {
  // Solo applies intents synchronously and re-renders the correct next state,
  // so an await message would just clobber it. Only show it in multiplayer,
  // where there's a real network round-trip to wait on.
  if (_bcmp && _bcmp.solo) return;
  _bcPromptSet(`<div class="bc-question bc-waiting">${_esc(text)}</div>`, false);
}

// Write into the decision area outside a full render (waiting notes, the
// target picker, game-over banners), keeping the phone sheet's state right:
// decision → sheet open; waiting → plain status line.
function _bcPromptSet(html, decision, append) {
  const el = document.querySelector('#bcmp-game .bc-prompt');
  if (!el) return;
  const body = el.querySelector('.bc-prompt-body') || el;
  if (append) body.insertAdjacentHTML('beforeend', html); else body.innerHTML = html;
  el.classList.toggle('has-decision', !!decision);
  el.classList.toggle('waiting', !decision);
  el.classList.remove('min');
  if (!decision) { const h = el.querySelector('.bc-sheet-head'); if (h) h.remove(); }
}

function _bcmpCanBlock(s, me) {
  const P = s.pending;
  if (P.action === 'gather') return me.seat !== P.actorSeat && me.alive;
  return P.targetSeat === me.seat;  // pilfer / sting target
}

// ── Send intents ──
function bcmpAct(action) { _bcmp.channel.send({ kind: 'action', action }); _bcmpAwait('Your move is in…'); }
function bcmpReact(kind, challenge) {
  _bcmp.channel.send({ kind, challenge });
  _bcmpAwait(challenge ? 'Your challenge is in…' : 'You let it pass. Waiting for the others to decide…');
}
function bcmpBlock(role) {
  _bcmp.channel.send({ kind: 'block', blockRole: role || null });
  _bcmpAwait(role ? 'You declare your block…' : 'You allow it. Waiting for the others…');
}
function bcSpectate() { if (_bcmp) { _bcmp.spectating = true; _bcmpRender(); } }
function bcmpLose(i) { _bcmp.channel.send({ kind: 'loseInfluence', cardIndex: i }); }
function bcmpTitheChallenge(seat) {
  _bcmp.channel.send({ kind: 'titheChallenge', targetSeat: seat });
  _bcmpAwait('Your challenge is in…');
}
function bcmpTithePass() {
  _bcmp.channel.send({ kind: 'tithePass' });
  _bcmpAwait('You let the refusals stand. Waiting for the others…');
}
function bcmpTithe(pay) {
  _bcmp.channel.send({ kind: 'titheRespond', pay: !!pay });
  _bcmpAwait(pay ? 'You pay the tithe. Waiting for the others…' : 'You refuse, claiming the Heron. Waiting for the others…');
}

// Targeted action: ask for a target first
function bcmpTarget(action) {
  const s = _bcmp.state;
  // Ward may shield anyone, including yourself; every other targeted action is rivals only.
  const self = action === 'ward';
  const targets = s.players.filter(p => p.alive && (self || p.seat !== _bcmp.mySeat));
  const label = r => r.seat === _bcmp.mySeat ? 'Yourself' : _esc(r.name);
  const shield = r => (s.ward && s.ward.protectedSeat === r.seat) ? ' ' + kwi('clan') : '';
  _bcPromptSet(`<div class="bc-question">${self ? 'Whom will you ward?' : `Choose a target for ${action}:`}</div>
    <div class="bc-options">${targets.map(r => _b(`${label(r)} (${kwi('acorn')}${r.acorns})${shield(r)}`, `bcmpActOn('${action}',${r.seat})`)).join('')}
    ${_b('← Back', 'bcmpBack()', 'secondary')}</div>`, true);
}
function bcmpActOn(action, targetSeat) { _bcmp.channel.send({ kind: 'action', action, targetSeat }); _bcmpAwait('Your move is in…'); }
function bcmpBack() { _bcmpRender(); }

// ── AI driver (SOLO ONLY) ──
// In multiplayer, AI seats advance on the SERVER clock (lib/game_rooms.js
// _serverTick) — the client no longer pings /ai-action. This tick only runs
// for solo, where the whole engine lives in the browser. "Who's next" comes
// straight from the shared engine (pendingSeats), so there is no client-side
// mirror of the server's logic to drift out of sync.
// Each pending AI seat gets its own timer. In a reaction window (challenge,
// block, tithe) every AI answers on its own short random clock, so sign-offs
// land together in a scattered order; single-actor decisions keep a longer
// "thinking" pause. Timers survive re-renders while the window is unchanged
// (the signature ignores passes), mirroring the server's _driveAi.
let _bcmpAiTimers = {};
let _bcmpAiSig = '';
function _bcmpClearAi() {
  for (const t of Object.values(_bcmpAiTimers)) clearTimeout(t);
  _bcmpAiTimers = {}; _bcmpAiSig = '';
}
function _bcmpMaybeDriveAI(s) {
  if (!_bcmp || !_bcmp.solo || !_spGame || !s || s.phase === 'gameover') { _bcmpClearAi(); return; }
  const g = _spGame, E = window.BriarEngine, P = g.pending || {};
  const sig = [g.phase, g.turn, P.action, P.actorSeat, P.targetSeat, P.blockerSeat, P.loserSeat].join('|');
  if (sig !== _bcmpAiSig) { _bcmpClearAi(); _bcmpAiSig = sig; }
  const react = ['challengeAction', 'block', 'titheBlock'].includes(g.phase);
  const hold = Math.max(0, _bcRevealUntil - Date.now());   // let a season reveal finish first
  for (const seat of E.pendingSeats(g)) {
    const o = _bcmp.seats.find(x => x.seat === seat);
    if (!o || !o.isAI || _bcmpAiTimers[seat]) continue;
    const delay = hold + (react ? 350 + Math.random() * 1300 : 1400 + Math.random() * 1800);
    _bcmpAiTimers[seat] = setTimeout(() => {
      delete _bcmpAiTimers[seat];   // a later decision in this window (a new refusal) gets its own timer
      if (!_bcmp || !_bcmp.solo || !_spGame) return;
      if (!E.pendingSeats(_spGame).includes(seat)) return;   // window moved on
      const d = E.aiResolve(_spGame, seat);
      if (d) _spApplyAiLocal(seat, d);
    }, delay);
  }
}

// ── Sounds on transitions ──
function _bcmpSounds(s) {
  const sig = s.phase + ':' + (s.pending ? s.pending.action : '') + ':' + s.log.length;
  if (sig === _bcmp.lastPhaseSig) return;
  _bcmp.lastPhaseSig = sig;
  const last = s.log[s.log.length - 1] || '';
  if (/pilfers|\+\d|Decree|gathers|forages/.test(last)) _bcSfx('coins.mp3');
  if (/Adder strikes|Sting/.test(last)) _bcSfx('stab.wav');
  if (/ward flares|wards /.test(last)) _bcSfx('bowl.wav');
  if (/tithe|estate/.test(last)) _bcSfx('coins.mp3');
  if (/block stands|truly holds/.test(last)) _bcSfx('bowl.wav');
  if (s.turnSeat === _bcmp.mySeat && s.phase === 'action') _bcSfx('next.wav');
}

// ══════════════════════════════════════════════
//  SINGLE-PLAYER on the shared engine (local)
// ══════════════════════════════════════════════
//  Runs window.BriarEngine entirely in the browser: you are seat 0, the
//  rest are AI played locally. Reuses the bcmp renderer by feeding it the
//  engine's redacted view() — identical visuals & rules to multiplayer,
//  one source of truth. Difficulty: 'smart' | 'simple'.

let _spGame = null;



// SINGLE-PLAYER reuses the EXACT multiplayer machinery. The only difference
// is the channel: instead of POSTing to the server, it applies intents to a
// local BriarEngine instance, then re-pushes state — identical to how the
// server pushes game_state. AI is driven by the same _bcmpMaybeDriveAI tick;
// in solo mode that tick resolves locally. One code path, no divergence.
// A Court is always six seats: you plus five courtiers drawn at random from
// the roster (Bramblefoot and Quill are personality-neutral). Seasons and the
// Heron are always in play.
const BC_SOLO_COURTIERS = ['Old Bracken', 'Sly Whisper', 'Marigold', 'Thorn', 'Bramblefoot', 'Quill'];
function startBriarCourtSolo(difficulty) {
  if (!window.BriarEngine) { console.error('BriarEngine not loaded'); return; }
  const pool = window.BriarEngine.shuffle(BC_SOLO_COURTIERS.slice()).slice(0, 5);
  const seats = [
    { seat: 0, id: 'you', name: 'You', isAI: false },
    ...pool.map((n, i) => ({ seat: i + 1, id: 'ai' + i, name: n, isAI: true })),
  ];
  _spGame = window.BriarEngine.create(seats, { difficulty: difficulty || 'smart' });

  // Local channel mirrors the network one. send() applies my intent to the
  // local engine and re-pushes state, exactly like the server round-trip.
  const channel = {
    send: (payload) => { _spApplyLocal(0, payload); },
    chat: () => {}, typing: () => {},
  };
  _bcmp = { code: null, channel, seats, mySeat: 0, isHost: true, state: null,
            lastPhaseSig: '', solo: true, _seenLog: 0, difficulty: difficulty || 'smart', ticket: _tvSoloStart('briar') };
  _bcMultiplayer = null;
  _bcOpenTable();
  const chat = document.getElementById('bcmp-chat');
  if (chat) chat.style.display = 'none';
  const chatToggle = document.getElementById('bcmp-chat-toggle');
  if (chatToggle) chatToggle.style.display = 'none';   // no table talk in solo
  _spPushLocal();          // first state → render + (maybe) start the AI tick
}

// Push the local engine's redacted view through the SAME handler the network
// uses, so rendering / sounds / AI-driving are 100% shared with multiplayer.
function _spPushLocal() {
  if (!_spGame || !_bcmp) return;
  const view = window.BriarEngine.view(_spGame, 'you');
  bcmpOnState(view);       // ← shared MP path: renders, sounds, drives AI
}

// Apply a HUMAN intent to the local engine (seat 0), then re-push.
function _spApplyLocal(seat, payload) {
  const g = _spGame, E = window.BriarEngine;
  _spDispatch(g, E, seat, payload);
  _spPushLocal();
  if (g.phase === 'gameover') _spOver();
}

// Apply an AI intent to the local engine (called by the shared AI tick).
function _spApplyAiLocal(seat, payload) {
  const g = _spGame, E = window.BriarEngine;
  _spDispatch(g, E, seat, payload);
  _spPushLocal();
  if (g.phase === 'gameover') _spOver();
}

function _spDispatch(g, E, seat, payload) {
  switch (payload.kind) {
    case 'action': E.doAction(g, seat, payload.action, payload.targetSeat); break;
    case 'challengeAction': E.challengeAction(g, seat, !!payload.challenge); break;
    case 'block': E.block(g, seat, payload.blockRole || null); break;
    case 'challengeBlock': E.challengeBlock(g, seat, !!payload.challenge); break;
    case 'loseInfluence': E.resolveLoss(g, seat, payload.cardIndex | 0); break;
    case 'consult': E.resolveConsult(g, seat, payload.keepIndices || []); break;
    case 'titheRespond': E.titheRespond(g, seat, !!payload.pay); break;
    case 'titheChallenge': E.titheChallenge(g, seat, payload.targetSeat); break;
    case 'tithePass': E.tithePass(g, seat); break;
  }
}

// Same difficulty as the game just finished (a fresh set of courtiers).
function bcSoloAgain() { startBriarCourtSolo(_bcmp ? _bcmp.difficulty : 'smart'); }

function _spOver() {
  const g = _spGame;
  const won = g.winner === 0;
  if (won) _bcSfx('success.mp3');
  // The server pays a win and records the result for the rankings.
  _tvSoloFinish(_bcmp.ticket, won);
  const area = document.getElementById('bcmp-game');
  if (area) {
    const banner = won
      ? kwi('crown') + ' You hold the last seat at the Briarwood Court! <strong>+4 gold</strong>'
      : `${kwi('crown')} ${_esc((g.players.find(p=>p.seat===g.winner)||{}).name || 'A rival')} holds the last seat.`;
    _bcPromptSet(`<div class="card-game-message">${banner}</div>
      <div class="bc-options">
        <button class="cg-btn" onclick="bcSoloAgain()">Play Again</button>
        <button class="cg-btn secondary" onclick="bcLeaveTable()">← Leave</button>
      </div>`, true);
  }
}

// ══════════════════════════════════════════════
//  BRIAR COURT — background music
//  Loops briar1.mp3 / briar2.mp3, random first track. Respects the
//  game's music-volume slider; ducks main music while a Court is open.
// ══════════════════════════════════════════════
let _briarMusic = null;
let _briarMusicWasPlaying = false;

function _briarVolume() {
  if (typeof getMusicVolume === 'function') return getMusicVolume();
  const v = document.getElementById('music-volume');
  return v ? parseFloat(v.value) : 0.4;
}

function startBriarMusic() {
  if (_briarMusic) return;
  if (typeof stopMenuMusic === 'function') stopMenuMusic();
  const tracks = ['briar1.mp3', 'briar2.mp3'];
  let idx = Math.floor(Math.random() * tracks.length); // random first track
  // Duck the main game music if it's playing
  try {
    const main = document.getElementById('bg-music') || document.querySelector('audio#music, audio.bg-music');
    if (main && !main.paused) { _briarMusicWasPlaying = true; main.pause(); }
  } catch (e) {}

  const a = new Audio('/assets/audio/' + tracks[idx]);
  a.volume = _briarVolume();
  a.addEventListener('ended', () => {
    idx = (idx + 1) % tracks.length;       // loop through both, alternating
    a.src = '/assets/audio/' + tracks[idx];
    a.volume = _briarVolume();
    a.play().catch(() => {});
  });
  a.play().catch(() => {});  // may be blocked until a click; that's fine
  _briarMusic = a;

  // Live-follow volume from either slider via the global event from audio.js
  _briarMusic._volHandler = () => { if (_briarMusic) _briarMusic.volume = _briarVolume(); };
  window.addEventListener('kw-music-volume', _briarMusic._volHandler);
  const slider = document.getElementById('music-volume');
  if (slider) slider.addEventListener('input', _briarMusic._volHandler);
}

function stopBriarMusic() {
  if (!_briarMusic) return;
  try {
    const slider = document.getElementById('music-volume');
    if (slider && _briarMusic._volHandler) slider.removeEventListener('input', _briarMusic._volHandler);
    if (_briarMusic._volHandler) window.removeEventListener('kw-music-volume', _briarMusic._volHandler);
    _briarMusic.pause();
  } catch (e) {}
  _briarMusic = null;
  // Resume main music if we ducked it
  if (_briarMusicWasPlaying) {
    _briarMusicWasPlaying = false;
    try {
      const main = document.getElementById('bg-music') || document.querySelector('audio#music, audio.bg-music');
      if (main) main.play().catch(() => {});
    } catch (e) {}
  }
}

// ══════════════════════════════════════════════
//  SQUIRREL'S STASH — client renderer (thin)
// ══════════════════════════════════════════════
//  Renders the server's (or local engine's) public view. Single-player and
//  multiplayer share this exact path, mirroring the Briar approach. Stashes
//  are PUBLIC — everyone's cards are face-up.

let _sq = null;            // { code, channel, seats, mySeat, isHost, state, solo }
let _sqGame = null;        // local engine instance (solo only)
let _sqPendingState = null;

function _sqImgKey(c) {
  const map = { number: String(c.num), lucky7: '7', rotten: 'rotten', golden: '20',
    magpie: 'magpie', burrow: 'burrow', pact: 'pact', badger: 'badger',
    squirrel: 'squirrel', storm: 'storm', foxdare: 'fox' };
  return map[c.kind] || 'back';
}
const SQ_IMG = c => {
  // Filenames match the uploaded asset names:
  //   numbers sq_1..sq_10, golden sq_20, lucky seven sq_7, fox's dare sq_fox.
  const map = {
    number: String(c.num), lucky7: '7', rotten: 'rotten', golden: '20',
    magpie: 'magpie', burrow: 'burrow', pact: 'pact', badger: 'badger',
    squirrel: 'squirrel', storm: 'storm', foxdare: 'fox',
  };
  return '/assets/images/sq_' + (map[c.kind] || 'back') + '.png';
};

// ── Entry points ──
function startSquirrelSolo(difficulty) {
  if (!window.SquirrelEngine) {
    console.error('SquirrelEngine not loaded — deploy js/squirrel_engine.js');
    KWDialog.alert({ title: 'Still loading', message: 'This game is still loading. Please refresh and try again.' });
    return;
  }
  const names = ['Old Bracken', 'Sly Whisper', 'Marigold', 'Thorn'];
  const seats = [
    { seat: 0, id: 'you', name: 'You', isAI: false },
    ...names.slice(0, 3).map((n, i) => ({ seat: i + 1, id: 'ai' + i, name: n, isAI: true })),
  ];
  _sqGame = window.SquirrelEngine.create(seats, { difficulty: difficulty || 'smart' });
  const channel = { send: (p) => _sqApplyLocal(0, p), chat: () => {}, typing: () => {} };
  _sq = { code: null, channel, seats, mySeat: 0, isHost: true, state: null, solo: true, difficulty, ticket: _tvSoloStart('squirrel') };
  _sqOpenTable();
  _sqPushLocal();
}

function startSquirrelMultiplayerNet({ code, channel, seats, isHost }) {
  const me = (window._authUser && window._authUser.userId != null) ? window._authUser.userId : (typeof _bcMyUserId === 'function' ? _bcMyUserId() : null);
  const mine = seats.find(s => !s.isAI && String(s.id) === String(me));
  _sq = { code, channel, seats, mySeat: mine ? mine.seat : null, isHost, state: null, solo: false };
  _sqOpenTable();
  _sqStartCursorBroadcast();
  const g = document.getElementById('sq-game');
  if (g) g.innerHTML = '<div class="sq-wait">Tipping out the pile…</div>';
  if (_sqPendingState) { const s = _sqPendingState; _sqPendingState = null; sqOnState(s); }
}

function sqOnRoomEvent(msg) {
  if (msg.type === 'game_state') { sqOnState(msg.state); return; }
  if (msg.type === 'match_over') { sqOnOver(msg); return; }
  if (msg.type === 'payout') { _tvShowPayout(msg.paid, msg.capped); return; }
  if (msg.type === 'cursor') { _sqRemoteCursor(msg); return; }
}

// ── Multiplayer cursors ──────────────────────────────────────────────────
// Each player gets a stable color from their id. We render a small pointer +
// name tag that eases toward their latest reported position.
const _SQ_CURSOR_COLORS = ['#e8c87a','#9fc97a','#7da7d9','#d98c4a','#c88ad9','#5fc9b0'];
function _sqCursorColor(id) {
  let h = 0; const s = String(id);
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return _SQ_CURSOR_COLORS[Math.abs(h) % _SQ_CURSOR_COLORS.length];
}
function _sqRemoteCursor(msg) {
  if (!_sq || _sq.solo) return;
  const shell = document.querySelector('.sq-shell');
  if (!shell) return;
  let layer = document.getElementById('sq-cursors');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'sq-cursors';
    layer.className = 'sq-cursor-layer';
    shell.appendChild(layer);
  }
  let el = document.getElementById('sq-cursor-' + msg.userId);
  if (!el) {
    el = document.createElement('div');
    el.id = 'sq-cursor-' + msg.userId;
    el.className = 'sq-cursor';
    const color = _sqCursorColor(msg.userId);
    el.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 2 L3 20 L8 15 L11 22 L14 21 L11 14 L18 14 Z" fill="${color}" stroke="#1d150d" stroke-width="1"/></svg><span class="sq-cursor-name" style="background:${color}">${_esc(msg.name || 'Player')}</span>`;
    layer.appendChild(el);
  }
  // Position from normalized coords relative to the shell
  const r = shell.getBoundingClientRect();
  el.style.left = (msg.x * r.width) + 'px';
  el.style.top = (msg.y * r.height) + 'px';
  el.classList.add('active');
  // Fade out if no updates for a bit
  clearTimeout(el._fadeTimer);
  el._fadeTimer = setTimeout(() => { el.classList.remove('active'); }, 2500);
}

// Start broadcasting my cursor while in a multiplayer game (throttled).
function _sqStartCursorBroadcast() {
  if (!_sq || _sq.solo || _sq._cursorWired) return;
  const shell = document.querySelector('.sq-shell');
  if (!shell) return;
  _sq._cursorWired = true;
  let last = 0;
  shell.addEventListener('pointermove', (e) => {
    const now = performance.now();
    if (now - last < 60) return;   // ~16/sec cap
    last = now;
    const r = shell.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    apiFetch('/api/rooms/' + _sq.code + '/cursor', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ x, y }),
    }).catch(() => {});
  });
}

// ── Local engine plumbing (solo) ──
function _sqPushLocal() {
  if (!_sqGame || !_sq) return;
  sqOnState(window.SquirrelEngine.view(_sqGame, 'you'));
}
function _sqApplyLocal(seat, payload) {
  _sqDispatch(_sqGame, seat, payload);
  _sqPushLocal();
  if (_sqGame.phase === 'gameover') _sqOver();
}
function _sqApplyAiLocal(seat, payload) { _sqApplyLocal(seat, payload); }
function _sqDispatch(g, seat, p) {
  const E = window.SquirrelEngine;
  switch (p.kind) {
    case 'draw': E.draw(g, seat); break;
    case 'bank': E.bank(g, seat); break;
    case 'squirrel': E.resolveSquirrel(g, seat, p.keepIndex | 0); break;
    case 'storm': E.resolveStorm(g, seat, p.cardIndex | 0); break;
    case 'magpie': E.resolveMagpie(g, seat, p.targetSeat, p.cardIndex | 0); break;
    case 'foxdare': E.resolveFoxDare(g, seat, p.targetSeat); break;
    case 'daredraw': E.dareDraw(g, seat); break;
  }
}

// ── State handler (shared) ──
function sqOnState(state) {
  if (!_sq) { _sqPendingState = state; return; }
  _sq.state = state;
  _sqRender();
  _sqSounds(state);
  _sqMaybeReveal(state);
  _sqMaybeSteal(state);
  if (_sq.isHost) _sqMaybeDriveAI(state);
}

// Animate stolen cards flying from the victim's stash to the stealer's.
function _sqMaybeSteal(s) {
  const st = s.lastSteal;
  if (!st || !st.seq) return;
  if (_sq._lastStealSeq === st.seq) return;
  _sq._lastStealSeq = st.seq;

  const shell = document.querySelector('.sq-shell');
  if (!shell) return;
  const fromEl = _sqStashEl(st.fromSeat);
  const toEl = _sqStashEl(st.toSeat);
  if (!fromEl || !toEl) return;
  const fr = fromEl.getBoundingClientRect();
  const tr = toEl.getBoundingClientRect();
  const sr = shell.getBoundingClientRect();
  if (typeof _bcSfx === 'function') _bcSfx('card-flip.wav');

  const n = Math.min(st.count, 5);
  for (let i = 0; i < n; i++) {
    const ghost = document.createElement('img');
    ghost.src = '/assets/images/sq_back.png';
    ghost.className = 'sq-steal-ghost';
    ghost.style.left = (fr.left - sr.left + 12 + i * 6) + 'px';
    ghost.style.top = (fr.top - sr.top + 12 + i * 6) + 'px';
    shell.appendChild(ghost);
    void ghost.offsetWidth;
    setTimeout(() => {
      ghost.classList.add('flying');
      ghost.style.left = (tr.left - sr.left + 20 + i * 6) + 'px';
      ghost.style.top = (tr.top - sr.top + 20 + i * 6) + 'px';
    }, 30 + i * 110);
    setTimeout(() => { ghost.style.opacity = '0'; }, 30 + i * 110 + 750);
    setTimeout(() => ghost.remove(), 30 + i * 110 + 1100);
  }
  // Flash both stashes so the steal reads clearly.
  fromEl.classList.add('sq-stash-flash-out'); setTimeout(() => fromEl.classList.remove('sq-stash-flash-out'), 900);
  toEl.classList.add('sq-stash-flash-in'); setTimeout(() => toEl.classList.remove('sq-stash-flash-in'), 1200);
}

// Make hoard cards draggable within the board. A small movement threshold
// distinguishes a drag from a click (so clicking still draws). Works with
// pointer events (mouse + touch).
function _sqEnableDrag() {
  const hoard = document.querySelector('#sq-game .sq-hoard');
  if (!hoard) return;
  hoard.querySelectorAll('.sq-hoard-card').forEach(card => {
    if (card._dragWired) return;
    card._dragWired = true;

    let startX, startY, origLeft, origTop, moved = false, down = false;

    card.addEventListener('pointerdown', (e) => {
      down = true; moved = false;
      startX = e.clientX; startY = e.clientY;
      origLeft = card.offsetLeft; origTop = card.offsetTop;
      card.setPointerCapture(e.pointerId);   // route all further events here
      card.style.zIndex = 600;
      card.style.cursor = 'grabbing';
    });

    card.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (!moved && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) moved = true;
      if (!moved) return;
      const hw = hoard.clientWidth, hh = hoard.clientHeight;
      let nx = Math.max(0, Math.min(hw, origLeft + dx));
      let ny = Math.max(0, Math.min(hh, origTop + dy));
      card.style.left = nx + 'px';
      card.style.top = ny + 'px';
      card.style.transform = 'translate(-50%,-50%)';  // drop spin while dragging
    });

    const endDrag = (e) => {
      if (!down) return;
      down = false;
      card.style.cursor = '';
      try { card.releasePointerCapture(e.pointerId); } catch (err) {}
      // If we actually dragged, suppress the click that would otherwise draw.
      if (moved) { card._suppressClick = true; setTimeout(() => { card._suppressClick = false; }, 50); }
    };
    card.addEventListener('pointerup', endDrag);
    card.addEventListener('pointercancel', endDrag);

    // Guard the draw click: swallow it if it was the tail of a drag.
    card.addEventListener('click', (e) => {
      if (card._suppressClick) { e.stopPropagation(); e.preventDefault(); }
    }, true);
  });
}

// Find the on-screen stash element for a seat (mine vs opponents).
function _sqStashEl(seat) {
  if (seat === _sq.mySeat) return document.querySelector('#sq-game .sq-my-stash');
  return document.querySelector(`#sq-game .sq-stash[data-seat="${seat}"]`);
}

// Flip the freshly-drawn card up, large, in the center — tinted by outcome.
// Shows for every player's draw so you can follow the action.
function _sqMaybeReveal(s) {
  const ld = s.lastDraw;
  if (!ld || !ld.seq) return;
  if (_sq._lastRevealSeq === ld.seq) return;
  _sq._lastRevealSeq = ld.seq;

  const who = s.players.find(p => p.seat === ld.seat);
  const mine = ld.seat === _sq.mySeat;
  const tint = ld.outcome === 'bust' ? 'reveal-bust' : ld.outcome === 'steal' ? 'reveal-steal' : '';

  let layer = document.getElementById('sq-reveal');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'sq-reveal';
    layer.className = 'sq-reveal-layer';
    const sh = document.querySelector('.sq-shell');
    (sh || document.body).appendChild(layer);
  }
  const caption = ld.outcome === 'bust' ? kwi('burst') + ' Bust!' : ld.outcome === 'steal' ? kwi('quill') + ' Steal!' : (mine ? 'You drew' : _esc(who ? who.name : '') + ' drew');
  layer.innerHTML = `<div class="sq-reveal-card ${tint}">
      <img src="${SQ_IMG(ld.card)}" alt="${_esc(ld.card.label)}">
      <div class="sq-reveal-label">${caption} — ${_esc(ld.card.label)}</div>
    </div>`;
  layer.classList.add('show');

  // If it's a bust, also flash the culprit duplicate red in the stash briefly.
  if (ld.outcome === 'bust' && mine) {
    setTimeout(() => {
      document.querySelectorAll('.sq-my-stash .sq-card').forEach(el => el.classList.add('sq-card-bust'));
    }, 50);
  }

  clearTimeout(_sq._revealTimer);
  // My own draws: hold until clicked. Others' draws: auto-dismiss.
  if (mine) {
    layer.onclick = () => { layer.classList.remove('show'); layer.onclick = null; };
    // Safety auto-dismiss after a while
    _sq._revealTimer = setTimeout(() => layer.classList.remove('show'), 4000);
  } else {
    layer.onclick = null;
    _sq._revealTimer = setTimeout(() => layer.classList.remove('show'), 1300);
  }
}

function sqOnOver(msg) {
  if (!_sq) return;
  const mineWon = msg.winnerSeat === _sq.mySeat;
  if (mineWon && typeof _bcSfx === 'function') _bcSfx('success.mp3');
  // Solo: hand the ticket back for pay and rankings. Multiplayer: the server
  // already paid the winner (a 'payout' event).
  if (_sq.solo) _tvSoloFinish(_sq.ticket, mineWon);
  _sqShowEndScreen(msg, mineWon);
}

// End screen: a placements table with scores, plus a few fun facts.
function _sqShowEndScreen(msg, mineWon) {
  const s = _sq.state || {};
  const final = s.final || null;
  const standings = final ? final.standings : ([...(s.players || [])].sort((a, b) => b.score - a.score));
  const facts = final ? final.facts : [];

  let back = document.getElementById('sq-endscreen');
  if (!back) {
    back = document.createElement('div');
    back.id = 'sq-endscreen';
    back.className = 'sq-end-backdrop';
    (document.querySelector('.sq-shell') || document.body).appendChild(back);
  }
  const medals = [1, 2, 3].map(n => kwi('praise', 'kw-medal-' + n));
  const rows = standings.map((p, i) => `
    <div class="sq-end-row ${p.seat === _sq.mySeat ? 'me' : ''} ${i === 0 ? 'winner' : ''}">
      <span class="sq-end-rank">${medals[i] || (i + 1)}</span>
      <span class="sq-end-name">${_esc(p.name)}${p.isAI ? ' <span class="lobby-ai-tag">AI</span>' : ''}</span>
      <span class="sq-end-score">${p.score} ${kwi('acorn')}</span>
    </div>`).join('');
  const factHtml = facts.length ? `<div class="sq-end-facts">
      ${facts.map(f => `<div class="sq-end-fact"><span class="sq-fact-emoji">${f.emoji}</span> <span class="sq-fact-label">${_esc(f.label)}</span><span class="sq-fact-who">${_esc(f.name)} (${f.value})</span></div>`).join('')}
    </div>` : '';

  back.innerHTML = `<div class="sq-end-card">
    <div class="sq-end-title">${mineWon ? kwi('rankings') + ' Victory!' : 'The Hoard is Counted'}</div>
    <div class="sq-end-sub">${mineWon ? 'You gathered the greatest hoard — <strong>+4 gold</strong>!' : _esc((standings[0] && standings[0].name) || 'A rival') + ' wins with the greatest hoard.'}</div>
    <div class="sq-end-table">${rows}</div>
    ${factHtml}
    <div class="sq-end-actions">
      ${_sq.solo ? `<button class="cg-btn" onclick="document.getElementById('sq-endscreen').remove(); startSquirrelSolo('${_sq.difficulty}')">Play Again</button>` : ''}
      <button class="cg-btn secondary" onclick="document.getElementById('sq-endscreen').remove(); sqLeaveTable()">← Leave Table</button>
    </div>
  </div>`;
  back.classList.add('open');
}

function sqLeaveTable() {
  const bd = document.getElementById('sq-backdrop');
  if (bd) bd.style.display = 'none';
  _sq = null; _sqGame = null;
  stopSquirrelMusic();
  if (typeof LobbySystem !== 'undefined') LobbySystem.close();
}

function _sqOpenTable() {
  const bd = document.getElementById('sq-backdrop');
  if (!bd) { console.error("Squirrel modal (#sq-backdrop) not found in DOM"); return false; }
  bd.style.display = 'flex';
  startSquirrelMusic();
  return true;
}

// ── Render ──
function _sqRender() {
  const area = document.getElementById('sq-game');
  const s = _sq && _sq.state;
  if (!area || !s) return;
  const meSeat = _sq.mySeat;
  const me = s.players.find(p => p.seat === meSeat) || s.players[0];
  const myDare = s.phase === 'turn' && s.dare && s.dare.victimSeat === meSeat;
  const myTurn = s.turnSeat === meSeat && s.phase === 'turn' && !s.dare;
  const canDrawHoard = myTurn || myDare;
  const foxSelf = s.phase === 'foxdare' && s.pending && s.pending.actorSeat === meSeat;
  const badgerCount = me.stash.filter(c => c.kind === 'badger').length;
  const stormMine = s.phase === 'storm' && me.stash.length && !((s.pending && s.pending.stormResolved) || []).includes(meSeat);

  const others = s.players.filter(p => p.seat !== meSeat).map(p => _sqPlayerBox(p, s)).join('');

  // The hoard: a scattered spread of face-down cards. One per remaining card
  // (capped for layout), each clickable on your turn. Purely visual — the
  // engine decides which card you actually get. Positions are deterministic
  // per index so the spread is stable between renders and shrinks as drawn.
  const pileCount = s.deckLeft;
  // Shuffle seed: bumps whenever cards return to the pile, re-scattering the
  // hoard so it visibly "shuffles" rather than looking static.
  const shuffleSeed = (s._returnedToPile != null) ? s._returnedToPile : (_sq._shuffleSeed || 0);
  const pile = _sqHoardHtml(pileCount, shuffleSeed, canDrawHoard, myDare ? 'sqDareDraw()' : 'sqDraw()');

  const prompt = _sqPrompt(s, me, myTurn);
  const turnName = (s.players.find(p => p.seat === s.turnSeat) || {}).name || '';

  area.innerHTML = `
    <div class="sq-table">
      <div class="sq-roundbar">
        <span>Round ${s.round}</span>
        <button class="sq-hoard-btn" onclick="sqToggleHoard()" title="See what's left in the pile">${kwi('acorn')} ${pileCount} in pile ▾</button>
        <button class="bc-help-btn" onclick="sqToggleLedger()" title="The hoard ledger" aria-label="The hoard ledger">${kwi('quests')}</button>
        <button class="bc-help-btn" onclick="sqToggleHelp()" title="Rules" aria-label="Rules">?</button>
        ${typeof gameAudioControlHtml === 'function' ? gameAudioControlHtml() : ''}
      </div>

      ${_sqTurnStrip(s, meSeat)}

      <div class="sq-scroll">
        <div class="sq-others">${others}</div>

        <div class="sq-center">
          <div class="sq-hoard ${canDrawHoard ? 'drawable' : ''}">${pile}</div>
          ${_sqActionBanner(s, me)}
          ${_sqCenterChoices(s, me)}
          <div class="sq-center-caption">${myTurn ? (me.drawsThisTurn < 3 ? '🐿️ Grab a card — safe draw ' + (me.drawsThisTurn + 1) + ' of 3' : 'Grab another, or stop to leave your stash on the table') : 'Waiting for ' + _esc(turnName) + '…'}</div>
        </div>

        <div class="sq-me ${myTurn ? 'active' : ''} ${foxSelf ? 'fox-self-target' : ''} ${badgerCount ? 'badger-shield' : ''}" ${foxSelf ? `onclick="sqFoxDare(${meSeat})" title="Dare yourself"` : ''}>
          ${badgerCount ? `<div class="sq-shield-label">${kwi('clan')} BADGER'S PROTECTION${badgerCount > 1 ? ' ×' + badgerCount : ''}</div>` : ''}
          <div class="sq-me-header">
            <span class="sq-me-name">Your stash</span>
            ${badgerCount ? `<span class="sq-badge">🦡 Badger ready${badgerCount > 1 ? ' ×' + badgerCount : ''}</span>` : ''}
            <span class="sq-me-hoard"><span class="sq-hoard-lbl">Hoard</span><span class="sq-hoard-val">${me.score}</span><span class="sq-hoard-ac">${kwi('acorn')}</span></span>
          </div>
          <div class="sq-stash sq-my-stash ${stormMine ? 'storm-pick' : ''}">${me.stash.length ? _sqStashGrouped(me.stash, {
            cardClass: stormMine ? () => 'storm-target' : null,
            wrap: stormMine ? (c, i) => `onclick="sqStorm(${i})" title="Return ${_esc(c.label)} stack"` : null,
          }) : ''}</div>
        </div>
      </div>

      <div class="sq-prompt">${prompt}</div>
    </div>`;

  const lg = area.querySelector('.bc-log');
  if (lg) lg.scrollTop = lg.scrollHeight;
  _sqEnableDrag();
  _sqRefreshLedger();   // keep an open ledger modal live as play advances
}

// Hoard tracker overlay — what's left in the pile, by card.
function sqToggleHoard() {
  const el = (typeof _bcOverlay === 'function') ? _bcOverlay() : null;
  if (!el || !_sq || !_sq.state) return;
  if (el.classList.contains('open') && el.dataset.kind === 'sqhoard') { bcCloseOverlay(); return; }
  el.dataset.kind = 'sqhoard';
  const comp = _sq.state.deckComposition || {};
  // Order: numbers 1-10, then 7/rotten/golden, then specials
  const order = ['n1','n2','n3','n4','n5','n6','lucky7','n8','n9','n10','rotten','golden','magpie','burrow','pact','badger','squirrel','storm','foxdare'];
  const imgFor = key => {
    const m = { lucky7:'7', golden:'20', foxdare:'fox' };
    if (key[0] === 'n') return '/assets/images/sq_' + key.slice(1) + '.png';
    return '/assets/images/sq_' + (m[key] || key) + '.png';
  };
  const zoomKey = key => { const m = { lucky7:'7', golden:'20', foxdare:'fox' }; return key[0] === 'n' ? key.slice(1) : (m[key] || key); };
  const cells = order.filter(k => comp[k]).map(k => `
    <div class="sq-hoard-cell" onclick="sqZoomCard('${zoomKey(k)}','')">
      <img src="${imgFor(k)}" alt="">
      <span class="sq-hoard-n">×${comp[k].n}</span>
    </div>`).join('');
  el.innerHTML = `<div class="bc-overlay-panel sq-hoard-panel">
    <div class="bc-help-title">What's left in the pile (${_sq.state.deckLeft})</div>
    <div class="sq-hoard-grid">${cells || '<div class="sq-empty">The pile is empty.</div>'}</div>
    <button class="cg-btn secondary" onclick="bcCloseOverlay()">Close</button>
  </div>`;
  el.classList.add('open');
}

// Build the scattered hoard HTML. Cached by (count, seed, clickable) so it
// isn't regenerated on every render — that rebuild was the screen "flash".
function _sqHoardHtml(count, seed, clickable, clickExpr) {
  clickExpr = clickExpr || 'sqDraw()';
  const key = count + ':' + seed + ':' + (clickable ? 1 : 0) + ':' + clickExpr;
  if (_sq._hoardKey === key && _sq._hoardHtml) return _sq._hoardHtml;
  const shown = Math.min(count, 100);
  let pile = '';
  for (let i = 0; i < shown; i++) {
    const s0 = i + seed * 1000;
    const a = Math.sin(s0 * 127.1) * 43758.5453; const rx = a - Math.floor(a);
    const b = Math.sin(s0 * 311.7) * 24634.633;  const ry = b - Math.floor(b);
    const c = Math.sin(s0 * 74.7) * 9823.1;       const rr = c - Math.floor(c);
    const x = (4 + rx * 92).toFixed(1);
    const y = (6 + ry * 88).toFixed(1);
    const rot = (rr * 360).toFixed(1);
    pile += `<img class="sq-hoard-card" src="/assets/images/sq_back.png"
      style="left:${x}%; top:${y}%; transform:translate(-50%,-50%) rotate(${rot}deg); z-index:${i}"
      ${clickable ? `onclick="${clickExpr}"` : ''} alt="card">`;
  }
  _sq._hoardKey = key; _sq._hoardHtml = pile;
  return pile;
}

// Up-to-two-letter monogram for a turn-strip circle.
function sqInitials(name) {
  const parts = String(name || '?').trim().split(/\s+/);
  if (parts.length >= 2 && parts[1]) return (parts[0][0] + parts[1][0]).toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

// ── Turn-order strip (§ turn order) ──
// A row of initial-circles in the fixed turn order. The circle whose turn it
// really is glows gold; during a Fox's Dare the victim glows fox-amber (they
// draw temporarily) while the caller's circle shows a "held" ring, and a note
// spells out that control returns to the caller.
function _sqTurnStrip(s, meSeat) {
  const order = (s.order && s.order.length) ? s.order : s.players.map(p => p.seat);
  const dare = s.dare || null;
  const homeSeat = (s.homeSeat != null) ? s.homeSeat : s.turnSeat;
  const circles = order.map(seat => {
    const p = s.players.find(x => x.seat === seat);
    if (!p) return '';
    const isHome = seat === homeSeat;
    const isVictim = dare && seat === dare.victimSeat;
    const isMe = seat === meSeat;
    const cls = ['sq-turn-seat',
      isVictim ? 'dare-victim' : (isHome && !dare ? 'current' : ''),
      (dare && isHome) ? 'held' : '',
      isMe ? 'me' : ''].filter(Boolean).join(' ');
    return `<div class="${cls}" title="${_esc(p.name)}${isMe ? ' (you)' : ''}">
      <span class="sq-turn-initials">${_esc(sqInitials(p.name))}</span>
      ${isVictim ? '<span class="sq-turn-fox">🦊</span>' : ''}
      <span class="sq-turn-label">${isMe ? 'You' : _esc(p.name.split(/\s+/)[0])}</span>
    </div>`;
  }).join('<span class="sq-turn-arrow">›</span>');
  let note = '';
  if (dare) {
    const v = (s.players.find(x => x.seat === dare.victimSeat) || {}).name || '';
    const c = (s.players.find(x => x.seat === dare.returnSeat) || {}).name || '';
    note = `<div class="sq-turn-note">🦊 <b>${_esc(v)}</b> must draw ${dare.remaining} more — then the turn returns to <b>${_esc(c)}</b></div>`;
  }
  return `<div class="sq-turnbar">
    <div class="sq-turn-strip">${circles}</div>
    ${note}
  </div>`;
}

// ── The Hoard Ledger (§ turn order) — popout modal recording every move ──
function _sqLedgerHtml() {
  const entries = (_sq && _sq.state && _sq.state.ledger) || [];
  const rows = entries.map(e => {
    const t = e.text || '';
    let cls = 'sq-led-row';
    if (e.kind === 'turn') cls += ' turn';
    else if (/BUST|busts/.test(t)) cls += ' bust';
    else if (/Fox|dare|Dare/.test(t)) cls += ' fox';
    else if (/steal|stole|steals/.test(t)) cls += ' steal';
    else if (/bank|Bank/.test(t)) cls += ' bank';
    return `<div class="${cls}">${_esc(t)}</div>`;
  }).join('') || '<div class="sq-empty">No moves yet — draw a card to begin the tale.</div>';
  return `<div class="bc-overlay-panel sq-ledger-panel">
    <div class="bc-help-title">${kwi('quests')} The Hoard Ledger</div>
    <div class="sq-ledger-scroll">${rows}</div>
    <button class="cg-btn secondary" onclick="bcCloseOverlay()">Close</button>
  </div>`;
}
function sqToggleLedger() {
  const el = (typeof _bcOverlay === 'function') ? _bcOverlay() : null;
  if (!el || !_sq || !_sq.state) return;
  if (el.classList.contains('open') && el.dataset.kind === 'sqledger') { bcCloseOverlay(); return; }
  el.dataset.kind = 'sqledger';
  el.innerHTML = _sqLedgerHtml();
  el.classList.add('open');
  const sc = el.querySelector('.sq-ledger-scroll'); if (sc) sc.scrollTop = sc.scrollHeight;
}
// Keep an open ledger live as the game advances (called from _sqRender).
function _sqRefreshLedger() {
  const el = document.getElementById('bc-overlay') || document.querySelector('.bc-overlay');
  if (!el || !el.classList.contains('open') || el.dataset.kind !== 'sqledger') return;
  const sc0 = el.querySelector('.sq-ledger-scroll');
  const atBottom = sc0 ? (sc0.scrollHeight - sc0.scrollTop - sc0.clientHeight < 30) : true;
  el.innerHTML = _sqLedgerHtml();
  const sc = el.querySelector('.sq-ledger-scroll');
  if (sc && atBottom) sc.scrollTop = sc.scrollHeight;
}

function _sqPlayerBox(p, s) {
  const acting = p.seat === s.turnSeat;
  const stashVal = p.stash.reduce((a, c) => a + (c.value || 0), 0);
  // During my Magpie steal, this player's cards become clickable targets.
  const magpieActive = s.phase === 'magpie' && s.pending && s.pending.actorSeat === _sq.mySeat && p.seat !== _sq.mySeat;
  // During my Fox's Dare, the whole player box is a clickable target.
  const foxActive = s.phase === 'foxdare' && s.pending && s.pending.actorSeat === _sq.mySeat;
  const stashCards = _sqStashGrouped(p.stash, {
    mini: true,
    cardClass: magpieActive ? (c) => (c.kind !== 'lucky7' ? 'magpie-target' : '') : null,
    wrap: magpieActive ? (c, i) => (c.kind !== 'lucky7' ? `onclick="sqMagpie(${p.seat},${i})" title="Steal ${_esc(c.label)} stack"` : `title="${_esc(c.label)}"`) : null,
  });
  return `<div class="sq-player ${acting ? 'acting' : ''} ${magpieActive ? 'magpie-targetable' : ''} ${foxActive ? 'fox-targetable' : ''}" ${foxActive ? `onclick="sqFoxDare(${p.seat})" title="Dare ${_esc(p.name)}"` : ''}>
    <div class="sq-player-head">
      <span class="sq-player-name">${_esc(p.name)}${p.isAI ? ' <span class="lobby-ai-tag">AI</span>' : ''}</span>
      <span class="sq-player-score">${p.score}${kwi('acorn')} hoard</span>
    </div>
    <div class="sq-stash" data-seat="${p.seat}">${stashCards}</div>
    <div class="sq-player-stashval">${p.stash.length ? `🤏 ${stashVal}` : ''}</div>
  </div>`;
}

function _sqCardHtml(c, mini) {
  return `<div class="sq-card zoomable ${mini ? 'mini' : ''} ${c.kind}" title="${_esc(c.label)}" onclick="sqZoomCard('${_sqImgKey(c)}',&quot;${_esc(c.label)}&quot;)">
    <img src="${SQ_IMG(c)}" alt="${_esc(c.label)}"></div>`;
}

// Render a stash with same cards stacked vertically (solitaire-style). Each
// group is a vertical pile; different cards sit side by side. `wrap` is an
// optional (card, originalIndex) => html-attrs string for click handlers.
function _sqStashGrouped(stash, opts) {
  opts = opts || {};
  if (!stash.length) return '';
  // Group consecutive-by-key while preserving a representative index for clicks
  const groups = [];
  const keyOf = c => (c.kind === 'number' ? 'n' + c.num : c.kind === 'rotten' ? 'rotten' : c.kind === 'golden' ? 'golden' : c.kind + ':' + Math.random());
  const map = {};
  stash.forEach((c, i) => {
    const k = keyOf(c);
    if (!map[k]) { map[k] = { cards: [], firstIndex: i, card: c }; groups.push(map[k]); }
    map[k].cards.push({ c, i });
  });
  // Show ONE card per group with a count badge — cleaner than a physical stack.
  return groups.map(g => {
    const n = g.cards.length;
    const rep = g.cards[0];   // representative card; clicks use its index
    const zoomable = !opts.wrap;
    const attrs = opts.wrap ? opts.wrap(rep.c, rep.i)
      : `title="${_esc(rep.c.label)}${n > 1 ? ' ×' + n : ''}" onclick="sqZoomCard('${_sqImgKey(rep.c)}',&quot;${_esc(rep.c.label)}&quot;)"`;
    const cls = opts.cardClass ? opts.cardClass(rep.c, rep.i) : '';
    return `<div class="sq-stack" data-n="${n}">
      <div class="sq-card ${zoomable ? 'zoomable' : ''} ${opts.mini ? 'mini' : ''} ${rep.c.kind} ${cls}" ${attrs}>
        <img src="${SQ_IMG(rep.c)}" alt="${_esc(rep.c.label)}"></div>
      ${n > 1 ? `<div class="sq-stack-count">${n}</div>` : ''}
    </div>`;
  }).join('');
}

// A big, color-coded floating banner over the table telling the player what a
// special effect is doing and prompting their choice.
function _sqActionBanner(s, me) {
  const P = s.pending;
  if (!P) return '';
  const mine = (seat) => seat === me.seat;
  let cls = '', big = '', sub = '';
  if (s.phase === 'magpie' && mine(P.actorSeat)) {
    cls = 'magpie'; big = '🐦 MAGPIE'; sub = 'Click a highlighted card to steal that stack.';
  } else if (s.phase === 'squirrel' && mine(P.actorSeat)) {
    cls = 'squirrel'; big = '🐿️ SQUIRREL'; sub = 'Choose which of the two cards to keep.';
  } else if (s.phase === 'foxdare' && mine(P.actorSeat)) {
    cls = 'foxdare'; big = "🦊 FOX'S DARE"; sub = 'Choose a player to draw three — even yourself.';
  } else if (s.phase === 'storm' && me.stash.length && !((P.stormResolved) || []).includes(me.seat)) {
    cls = 'storm'; big = '⛈ STORM'; sub = 'Click a card in your stash to return that stack.';
  } else {
    return '';
  }
  return `<div class="sq-action-banner ${cls}"><div class="sq-action-big">${big}</div><div class="sq-action-sub">${sub}</div></div>`;
}

// The two Squirrel cards, shown large & highlighted in the center (under the
// SQUIRREL banner) instead of cramped in the bottom prompt.
function _sqCenterChoices(s, me) {
  const P = s.pending;
  if (!(s.phase === 'squirrel' && P && P.actorSeat === me.seat && P.choices)) return '';
  return `<div class="sq-center-choices">
    ${P.choices.map((c, i) => `<div class="sq-choice-card" onclick="sqKeep(${i})" title="Keep ${_esc(c.label)}">
      <img src="${SQ_IMG(c)}" alt="${_esc(c.label)}">
      <span class="sq-choice-label">${_esc(c.label)}</span>
    </div>`).join('')}
  </div>`;
}

// Persistent action row (spec 19 §7.1). Draw + Bank are ALWAYS rendered so the
// player sees the full decision space; they enable/disable by state instead of
// mounting/unmounting, and carry a disabled-reason title. (Steal is NOT a turn
// action in this game — it's the Magpie card's effect, resolved by clicking a
// target's stash during the magpie phase — so it is not a button here.)
function _sqActionRow(s, me) {
  const myTurn = s.turnSeat === me.seat && s.phase === 'turn' && !s.dare;
  const myDare = s.phase === 'turn' && s.dare && s.dare.victimSeat === me.seat;
  const canDraw = myTurn || myDare;
  const canBank = myTurn && me.drawsThisTurn >= 3;
  const drawExpr = myDare ? 'sqDareDraw()' : 'sqDraw()';
  const drawTitle = canDraw ? 'Draw a card from the pile' : 'Not your turn';
  const bankTitle = canBank ? 'Bank your stash and end your turn'
    : (myTurn ? 'Bank unlocks after three safe draws' : 'Not your turn');
  return `<div class="sq-actions">
      <button class="cg-btn ${canDraw ? '' : 'disabled'}"${canDraw ? ` onclick="${drawExpr}"` : ''} title="${_esc(drawTitle)}">${kwi('acorn')} Draw</button>
      <button class="cg-btn secondary ${canBank ? '' : 'disabled'}"${canBank ? ' onclick="sqBank()"' : ''} title="${_esc(bankTitle)}">${kwi('wave')} Bank</button>
    </div>`;
}

// ── Prompt for the active phase ── (action row always on top, §7.1)
function _sqPrompt(s, me, myTurn) {
  const P = s.pending;
  const row = _sqActionRow(s, me);

  // Dare in progress: the victim draws (via the action row's Draw).
  if (s.phase === 'turn' && s.dare && s.dare.victimSeat === me.seat)
    return row + `<div class="sq-question">🦊 You've been dared! Draw from the pile — ${s.dare.remaining} more to go.</div>`;

  // No hint here — the centre caption already shows draw progress, and a second
  // line under the buttons pushed the row below the shell's fold once your
  // stash had cards.
  if (myTurn) return row;

  if (s.phase === 'squirrel' && P && P.actorSeat === me.seat && P.choices)
    return row + `<div class="sq-question">🐿️ The Squirrel offers two — click one above to keep it.</div>`;
  if (s.phase === 'storm' && me.stash.length && !((P && P.stormResolved) || []).includes(me.seat))
    return row + `<div class="sq-question">${kwi('storm')} Storm! Click a card in <em>your stash</em> below to return that stack to the pile.</div>`;
  if (s.phase === 'magpie' && P && P.actorSeat === me.seat) {
    const any = s.players.some(p => p.seat !== me.seat && p.stash.some(c => c.kind !== 'lucky7'));
    return row + `<div class="sq-question">🐦 Magpie — click a highlighted card above to steal it${any ? '' : ' (nothing to steal — drawing continues)'}.</div>`;
  }
  if (s.phase === 'foxdare' && P && P.actorSeat === me.seat)
    return row + `<div class="sq-question">🦊 Fox's Dare — click any player (or your own stash) to make them draw three.</div>`;

  return row + _sqWaiting(s);
}

function _sqWaiting(s) {
  const who = s.players.find(p => p.seat === s.turnSeat);
  const label = {
    turn: `Waiting for ${who ? who.name : 'a player'} to draw…`,
    squirrel: 'A squirrel rummages…', storm: 'The storm rages — players are choosing…',
    magpie: 'A magpie circles…', foxdare: 'The fox makes a dare…',
  }[s.phase] || 'Waiting…';
  return `<div class="sq-question sq-waiting">${_esc(label)}</div>`;
}

// ── Intents ──
function sqDraw() { _sq.channel.send({ kind: 'draw' }); }
function sqBank() { _sq.channel.send({ kind: 'bank' }); }
function sqKeep(i) { _sq.channel.send({ kind: 'squirrel', keepIndex: i }); }
function sqStorm(i) { _sq.channel.send({ kind: 'storm', cardIndex: i }); }
function sqMagpie(seat, i) { _sq.channel.send({ kind: 'magpie', targetSeat: seat, cardIndex: i }); }
function sqFoxDare(seat) { _sq.channel.send({ kind: 'foxdare', targetSeat: seat }); }
function sqDareDraw() { _sq.channel.send({ kind: 'daredraw' }); }

// ── Host / solo AI driver ──
let _sqAiTimer = null;
function _sqMaybeDriveAI(s) {
  clearTimeout(_sqAiTimer);
  if (!s || s.phase === 'gameover') return;
  const seat = _sqAiPendingSeat(s);
  if (seat == null) return;
  _sqAiTimer = setTimeout(() => {
    if (!_sq) return;                       // table was closed / failed to open
    // Multiplayer AI now advances on the server clock; only solo drives locally.
    if (!_sq.solo) return;
    if (!_sqGame) return;
    const d = window.SquirrelEngine.aiResolve(_sqGame, seat);
    if (d) _sqApplyAiLocal(seat, d);
  }, 1100 + Math.random() * 1400);
}

function _sqAiPendingSeat(s) {
  const isAi = seat => { const o = _sq.seats.find(x => x.seat === seat); return o && o.isAI; };
  const P = s.pending;
  if (s.phase === 'turn') { const a = (s.dare ? s.dare.victimSeat : s.turnSeat); return isAi(a) ? a : null; }
  if (!P) return null;
  if (s.phase === 'squirrel' || s.phase === 'magpie' || s.phase === 'foxdare')
    return isAi(P.actorSeat) ? P.actorSeat : null;
  if (s.phase === 'storm') {
    const need = s.players.filter(p => p.stash.length > 0 && !(P.stormResolved || []).includes(p.seat));
    const ai = need.find(p => isAi(p.seat));
    return ai ? ai.seat : null;
  }
  return null;
}

// ── Sounds ──
function _sqSounds(s) {
  const seq = s.lastDraw ? s.lastDraw.seq : 0;
  const last = s.log[s.log.length - 1] || '';
  const sig = seq + '|' + last;
  if (sig === _sq._lastSig) return;
  const prevSeq = _sq._lastSeq || 0;
  _sq._lastSig = sig;
  _sq._lastSeq = seq;
  if (typeof _bcSfx !== 'function') return;

  // Bust / bank sounds come from the log (they're outcomes, not draws).
  if (/BUSTS|busts/.test(last)) { _bcSfx('stab.wav'); return; }

  // Card-specific sounds fire on a genuinely new draw.
  if (s.lastDraw && seq !== prevSeq) {
    const kind = s.lastDraw.card.kind;
    if (kind === 'storm') { _bcSfx('wind.mp3'); _sqWindEffect(); return; }
    if (kind === 'foxdare') { _bcSfx('giggle.wav'); return; }
    if (kind === 'rotten') { _bcSfx('splat.wav'); return; }
    _bcSfx('card-flip.wav');
    return;
  }
  if (/banks|Lucky/.test(last)) _bcSfx('coins.mp3');
}

// Storm visual: leaves/gusts streak horizontally across the table for ~3.5s.
function _sqWindEffect() {
  const shell = document.querySelector('.sq-shell');
  if (!shell) return;
  const layer = document.createElement('div');
  layer.className = 'sq-wind-layer';
  // A scattering of gust streaks + drifting leaves
  let html = '';
  const leaves = ['🍂','🍁','🌿'];
  for (let i = 0; i < 18; i++) {
    const top = (Math.random() * 90 + 2).toFixed(1);
    const delay = (Math.random() * 1.4).toFixed(2);
    const dur = (1.6 + Math.random() * 1.2).toFixed(2);
    const size = (14 + Math.random() * 20).toFixed(0);
    const leaf = leaves[i % leaves.length];
    html += `<span class="sq-wind-leaf" style="top:${top}%; font-size:${size}px; animation-delay:${delay}s; animation-duration:${dur}s">${leaf}</span>`;
  }
  for (let i = 0; i < 8; i++) {
    const top = (Math.random() * 90 + 2).toFixed(1);
    const delay = (Math.random() * 1.2).toFixed(2);
    const dur = (1.2 + Math.random() * 0.9).toFixed(2);
    html += `<span class="sq-wind-gust" style="top:${top}%; animation-delay:${delay}s; animation-duration:${dur}s"></span>`;
  }
  layer.innerHTML = html;
  shell.appendChild(layer);
  // Darken/tint briefly for storm mood
  layer.classList.add('active');
  setTimeout(() => layer.remove(), 3800);
}

// ── Rules overlay (reuses the body-level overlay) ──
const SQ_CARD_INFO = [
  { img: 'magpie', name: 'Magpie', desc: 'Steal a card (and all its matching copies) from any player.' },
  { img: 'burrow', name: 'Burrow', desc: 'Immediately bank your whole stash. Your turn ends.' },
  { img: 'pact', name: 'Forest Pact', desc: 'If another player also draws a Forest Pact, you both bank everything at once.' },
  { img: 'badger', name: 'Badger', desc: 'Guards against your next bust. Stack several for several saves.' },
  { img: 'squirrel', name: 'Squirrel', desc: 'Draw two, keep one, shuffle the other back into the pile.' },
  { img: 'storm', name: 'Storm', desc: 'Every player returns one card (and its matching stack) to the pile.' },
  { img: 'fox', name: "Fox's Dare", desc: 'Force any player — even yourself — to immediately draw three.' },
  { img: '7', name: 'Lucky Seven', desc: 'Auto-banks at the end of your turn and can never be stolen.' },
  { img: 'rotten', name: 'Rotten Acorn', desc: 'Worth −7 when hoarded. Its own unique number for duplicates.' },
  { img: '20', name: 'Golden Acorn', desc: 'Worth a hefty 20 acorns. Only two exist.' },
];

function sqToggleHelp() {
  let el = document.getElementById('sq-help-modal');
  if (el && el.classList.contains('open')) { el.classList.remove('open'); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'sq-help-modal';
    el.className = 'sq-help-backdrop';
    el.onclick = (e) => { if (e.target === el) el.classList.remove('open'); };
    (document.querySelector('.sq-shell') || document.body).appendChild(el);
  }
  el.innerHTML = `<div class="sq-help-card">
    <button class="sq-help-x" onclick="document.getElementById('sq-help-modal').classList.remove('open')" aria-label="Close">${kwi('close')}</button>
    <div class="sq-help-h">Squirrel's Stash</div>
    <div class="sq-help-rules">
      <p>Draw acorns from the pile to build your <b>stash</b>. Your first <b>3 draws each turn are safe</b>. After that, drawing a number already in your stash <b>busts</b> you — the whole stash is lost.</p>
      <p>Draw a number another player holds and you <b>steal all their copies</b>. <b>Stop</b> any time after 3 draws to leave your stash on the table; it banks at the start of your next turn — but rivals can steal from it until then.</p>
      <p>When the pile is empty, the highest <b>hoard</b> wins <b>4 gold</b>. Watch out for the <b>Rotten Acorn (−7)</b>!</p>
    </div>
    <div class="sq-help-gallery">
      ${SQ_CARD_INFO.map(c => `<div class="sq-help-item">
        <img src="/assets/images/sq_${c.img}.png" alt="${c.name}" onclick="sqZoomCard('${c.img}',&quot;${_esc(c.name)}&quot;)">
        <div class="sq-help-item-text"><b>${c.name}</b><span>${c.desc}</span></div>
      </div>`).join('')}
    </div>
  </div>`;
  el.classList.add('open');
}

// Full-screen zoom of a single card (used by help + hover/click magnify).
function sqZoomCard(imgKey, label) {
  let z = document.getElementById('sq-zoom');
  if (!z) {
    z = document.createElement('div');
    z.id = 'sq-zoom';
    z.className = 'sq-zoom-backdrop';
    z.onclick = () => z.classList.remove('open');
    (document.querySelector('.sq-shell') || document.body).appendChild(z);
  }
  z.innerHTML = `<img src="/assets/images/sq_${imgKey}.png" alt="${_esc(label || '')}">`;
  z.classList.add('open');
}

function _sqOver() { /* solo: sqOnOver is triggered via state→gameover path */
  const g = _sqGame;
  if (!g) return;
  const winnerSeat = g.winner;
  const wp = g.players.find(p => p.seat === winnerSeat);
  sqOnOver({ winnerSeat, winnerName: wp ? wp.name : null });
}


// ── Squirrel's Stash music (squirrel1.mp3, loops) ──
let _sqMusic = null;
let _sqMusicDucked = false;
function _sqVol() { if (typeof getMusicVolume === 'function') return getMusicVolume(); const v = document.getElementById('music-volume'); return v ? parseFloat(v.value) : 0.4; }
function startSquirrelMusic() {
  if (_sqMusic) return;
  if (typeof stopMenuMusic === 'function') stopMenuMusic();
  try {
    const main = document.getElementById('bg-music') || document.querySelector('audio#music, audio.bg-music');
    if (main && !main.paused) { _sqMusicDucked = true; main.pause(); }
  } catch (e) {}
  const a = new Audio('/assets/audio/squirrel1.mp3');
  a.loop = true;
  a.volume = _sqVol();
  a.play().catch(() => {});
  _sqMusic = a;
  // React to volume changes from EITHER slider (settings or music bar) via the
  // global event dispatched by audio.js's setVolume.
  _sqMusic._vh = () => { if (_sqMusic) _sqMusic.volume = _sqVol(); };
  window.addEventListener('kw-music-volume', _sqMusic._vh);
  const slider = document.getElementById('music-volume');
  if (slider) slider.addEventListener('input', _sqMusic._vh);
}
function stopSquirrelMusic() {
  if (!_sqMusic) return;
  try {
    const slider = document.getElementById('music-volume');
    if (slider && _sqMusic._vh) slider.removeEventListener('input', _sqMusic._vh);
    if (_sqMusic._vh) window.removeEventListener('kw-music-volume', _sqMusic._vh);
    _sqMusic.pause();
  } catch (e) {}
  _sqMusic = null;
  if (_sqMusicDucked) { _sqMusicDucked = false; try { const main = document.getElementById('bg-music') || document.querySelector('audio#music, audio.bg-music'); if (main) main.play().catch(()=>{}); } catch(e){} }
}

