// Load guard helper (index.html); falls back to plain DOMContentLoaded where the page's guard isn't loaded.
var kwWhenReady = (typeof kwWhenReady === 'function' && kwWhenReady) || function (f, t) { (t || document).addEventListener('DOMContentLoaded', f); };
const API = window.KINDLEWOOD_API || '';

let chosenSpecies = null;
let gameData = null;
// A top-level `let` is not a property of window, and a dozen modules read the
// town as window.gameData (the Home scene's state, the town's species, the
// raid on its way, the stores after a card or a clan gift). They all got
// undefined: the scene believed every town was a Camp with no famine and no
// festival. This makes window.gameData the same value, always.
try { Object.defineProperty(window, 'gameData', { get: function () { return gameData; }, set: function (v) { gameData = v; }, configurable: true }); } catch (e) { /* an old engine: as before */ }
let worldMapData = null;
let _selectedFogTile = null; // {wx, wy} — persists across re-renders

function getStoredToken() {
  return localStorage.getItem('kw_token') || '';
}

function setStoredToken(token) {
  if (token) localStorage.setItem('kw_token', token);
}

function clearStoredToken() {
  localStorage.removeItem('kw_token');
}

function apiFetch(path, options = {}) {
  const token = getStoredToken();

  const headers = {
    ...(options.headers || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  return fetch(API + path, {
    credentials: 'include',
    ...options,
    headers,
  });
}


// ══════════════════════════════════════════════
//  LOADING SCREEN
// ══════════════════════════════════════════════
function showLoadingScreen() {
  const el = document.getElementById('loading-screen');
  if (!el) return;
  window.__kwLoadingOwned = true;   // the early file ticker (index.html) stops
  if (!_gameShownOnce) window.__kwHoldToasts = true;   // toasts wait for Start playing
  const play = document.getElementById('ls-play'); if (play) play.hidden = true;
  el.style.display = 'flex';
  el.style.opacity = '1';
  if (window.KWMusic) KWMusic.loading();   // loading.mp3 (js/music.js)
  setLoadingProgress(Math.max(_lsPct(), 30), 'Entering the realm…');
}

function _lsPct() { const b = document.getElementById('ls-bar'); return b ? parseFloat(b.style.width) || 0 : 0; }
function setLoadingProgress(pct, status) {
  const bar = document.getElementById('ls-bar');
  const txt = document.getElementById('ls-status');
  if (bar) bar.style.width = pct + '%';
  if (txt && status) txt.textContent = status;
}

// ── Loading checklist ─────────────────────────────────────────────────────
// Rows under the bar ("Drawing the world map"); each step is awaited for
// real, capped so a slow one never strands the player (it's marked and the
// game carries on).
const LS_STEPS = [];
function lsStep(key, label) {
  const row = LS_STEPS.find(r => r.key === key);
  if (row) Object.assign(row, { label, state: 'run', note: '' }); else LS_STEPS.push({ key, label, state: 'run', note: '' });
  _lsRender();
}
function lsDone(key, state = 'ok', note = '') {
  const row = LS_STEPS.find(r => r.key === key);
  if (row) { row.state = state; row.note = note; _lsRender(); }
}
function _lsRender() {
  const ul = document.getElementById('ls-steps');
  if (!ul) return;
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const icon = { run: '<span class="ls-spin" aria-hidden="true"></span>', ok: kwi('check'), warn: kwi('warn'), fail: kwi('close') };
  ul.innerHTML = LS_STEPS.map(r => `<li class="ls-step ls-${r.state}"><span class="ls-ic">${icon[r.state]}</span><span>${esc(r.label)}${r.note ? ` <small>— ${esc(r.note)}</small>` : ''}</span></li>`).join('');
}
// Await `p`, but give up waiting after `ms` (returns 'timeout').
function lsWithin(p, ms) {
  return Promise.race([Promise.resolve(p).then(() => 'ok', () => 'error'), new Promise(r => setTimeout(() => r('timeout'), ms))]);
}
async function lsRun(key, label, p, ms = 15000) {
  lsStep(key, label);
  const out = await lsWithin(p, ms);
  lsDone(key, out === 'ok' ? 'ok' : 'warn', out === 'timeout' ? 'slow — carrying on' : out === 'error' ? 'didn\u2019t answer — carrying on' : '');
  return out;
}
// The API sleeps when nobody has played for a while (Render) and takes up to a
// minute to wake: retry network errors and 5xx with a message saying so.
const WAKE_DELAYS = [2000, 4000, 6000, 8000, 10000, 15000, 15000];
async function apiFetchWaking(path, onWait) {
  for (let i = 0; ; i++) {
    let res = null;
    try { res = await apiFetch(path); } catch (e) { res = null; }
    if (res && res.status < 500) return res;
    if (i >= WAKE_DELAYS.length) { if (res) return res; throw new Error('The realm\u2019s server did not answer.'); }
    if (onWait) onWait(i + 1, WAKE_DELAYS.length + 1);
    await new Promise(r => setTimeout(r, WAKE_DELAYS[i]));
  }
}
// Friendly names for game files that never arrived.
const LS_FILE_NAMES = { 'market.js': 'the Market', 'chat-hub.js': 'chat', 'travel.js': 'travel paths', 'realtime.js': 'live updates',
  'settlement-view.js': 'your settlement view', 'mobile-shell.js': 'the phone layout', 'main.js': 'the core game', 'clans.js': 'clans',
  'research.js': 'research', 'crafting.js': 'crafting', 'careers.js': 'careers', 'raids.js': 'raids', 'quests.js': 'quests', 'tavern.js': 'the tavern' };
// When files are still missing after their retries: say which, and let the
// player reload or carry on without them. Resolves when they choose to carry on.
function lsProblem(files) {
  const box = document.getElementById('ls-problem');
  if (!box) return Promise.resolve();
  const what = files.map(f => LS_FILE_NAMES[f] ? `${LS_FILE_NAMES[f]} (${f})` : f);
  box.innerHTML = `<p><b>Some of the game didn\u2019t arrive:</b> ${what.map(w => w.replace(/[&<>]/g, '')).join(', ')}.</p>
    <p class="ls-problem-sub">The game host was busy. Reloading usually fixes it; you can also carry on without ${files.length === 1 ? 'it' : 'them'} for now.</p>
    <div class="ls-problem-btns"><button type="button" class="ls-btn ls-btn-main" data-ls="reload">Reload</button><button type="button" class="ls-btn" data-ls="go">Carry on</button></div>`;
  box.hidden = false;
  return new Promise(resolve => {
    box.onclick = e => {
      const b = e.target.closest('[data-ls]');
      if (!b) return;
      if (b.dataset.ls === 'reload') return location.reload();
      if (window.KWLoad) KWLoad.acknowledged = true;
      box.hidden = true;
      resolve();
    };
    const first = box.querySelector('.ls-btn-main'); if (first) first.focus();
  });
}

// Everything has loaded: swap the checklist's spinner for a big "Start playing"
// button. Resolves when the player presses it (Enter/Space work, it has focus).
function lsReadyToPlay() {
  const btn = document.getElementById('ls-play');
  if (!btn) return Promise.resolve();
  btn.hidden = false;
  try { btn.focus({ preventScroll: true }); } catch (e) { btn.focus(); }
  return new Promise(resolve => {
    btn.onclick = () => { btn.onclick = null; btn.hidden = true; if (window.KWMusic) KWMusic.startPlaying(); resolve(); };
  });
}

function hideLoadingScreen() {
  const el = document.getElementById('loading-screen');
  releaseHeldToasts();
  if (window.KWMusic) KWMusic.loadingDone();
  if (!el) return;
  el.style.transition = 'opacity 0.6s ease';
  el.style.opacity = '0';
  setTimeout(() => { el.style.display = 'none'; el.style.transition = ''; }, 650);
}

function showScreen(id) {
  console.log('showScreen called with:', id);

  // Page-turn UI sound on screen transitions (spec 20 §B5). Silent no-op until
  // the asset ships (audio.js swallows missing-file errors).
  if (typeof playSfx === 'function') playSfx('page_turn.mp3');

  // Cinematic transition for welcome → login
  if (id === 'login') {
    const welcome = document.getElementById('screen-welcome');
    if (welcome && welcome.classList.contains('active')) {
      transitionToLogin();
      return;
    }
  }

  // Clean up leftover login-cinematic state whenever we're NOT going to login.
  // Otherwise the welcome screen keeps its `to-login` class (hero faded to 0) and
  // renders "blank" — e.g. after logout, or after register↔login↔back hops.
  if (id !== 'login') {
    document.body.classList.remove('login-mode');
    const w = document.getElementById('screen-welcome');
    if (w) w.classList.remove('to-login');
    const l = document.getElementById('screen-login');
    if (l) l.classList.remove('login-visible');
    stopLoginArtCycle();
  }

  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));

  const target = document.getElementById('screen-' + id);
  if (!target) {
    console.error('showScreen: target screen not found:', 'screen-' + id);
    return;
  }

  target.classList.add('active');
  // Signed out and in again: the places start as soon as the game shows
  // (the very first load waits for Start playing instead). js/places.js
  if (id === 'game' && _gameShownOnce && window.KWPlaces && !KWPlaces._started()) KWPlaces.start();

  // Mobile: lock document scroll only while the game screen is active so map
  // touch-pan can't fight page scroll / pull-to-refresh (mobile.css keys the
  // overflow lock on body.in-game; a :has() twin covers browsers that support
  // it). Harmless on desktop where the screen never scrolls anyway.
  document.body.classList.toggle('in-game', id === 'game');

  if (id === 'register') populateRegisterChip();

  // Non-cinematic login entry (e.g. from register): the cinematic sets
  // `login-visible`; here we must add it ourselves or the fixed login screen
  // stays at opacity 0 and looks blank.
  if (id === 'login') {
    stopLoginArtCycle(); startLoginArtCycle();
    const l = document.getElementById('screen-login');
    if (l) requestAnimationFrame(() => l.classList.add('login-visible'));
  }

  console.log(
    'now active:',
    [...document.querySelectorAll('.screen.active')].map(s => s.id)
  );

  if (id !== 'register') {
    chosenSpecies = null;
    document.querySelectorAll('.sp-option').forEach(o => o.classList.remove('picked'));
  }

  ['reg-error', 'reg-success', 'login-error', 'login-success'].forEach(msgId => {
    const el = document.getElementById(msgId);
    if (el) {
      el.style.display = 'none';
      el.textContent = '';
    }
  });
}

function showMsg(id, text) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text;
  el.style.display = 'block';
}

// Register species carry-through chip (spec 20 §B2 / §D7). Populated from the
// welcome-screen choice; hidden when none was made.
function populateRegisterChip() {
  const chip = document.getElementById('reg-species-chip');
  if (!chip) return;
  let sp = window.KW_PENDING_SPECIES || null;
  if (!sp) { try { sp = sessionStorage.getItem('kw_pending_species'); } catch (e) {} }
  const data = (sp && typeof SPECIES_DATA !== 'undefined') ? SPECIES_DATA[sp] : null;
  if (!sp || !data) { chip.style.display = 'none'; return; }
  const img = document.getElementById('reg-species-chip-img');
  const label = document.getElementById('reg-species-chip-label');
  if (img) { img.src = `/assets/${sp}.png`; img.alt = data.name; }
  if (label) label.innerHTML = `Leading the <strong>${data.name}</strong>`;
  chip.style.display = 'inline-flex';
}

// Show/hide password toggle (spec 20 §B1).
function togglePassword(btn) {
  const wrap = btn.closest('.pw-wrap');
  const input = wrap && wrap.querySelector('input');
  if (!input) return;
  const reveal = input.type === 'password';
  input.type = reveal ? 'text' : 'password';
  const eye = btn.querySelector('.pw-eye');
  const eyeOff = btn.querySelector('.pw-eye-off');
  if (eye) eye.style.display = reveal ? 'none' : '';
  if (eyeOff) eyeOff.style.display = reveal ? '' : 'none';
  btn.setAttribute('aria-label', reveal ? 'Hide password' : 'Show password');
}

// Wood-tap UI sound on primary gold buttons (spec 20 §B5). Delegated so it
// covers the hero CTA and any future .kw-cta-gold buttons. Silent until asset.
document.addEventListener('mousedown', (e) => {
  const t = e.target;
  if (t && t.closest && t.closest('.kw-cta-gold') && typeof playSfx === 'function') {
    playSfx('wood_tap.mp3');
  }
});

function pickSpecies(el) {
  document.querySelectorAll('.sp-option').forEach(o => o.classList.remove('picked'));
  el.classList.add('picked');
  chosenSpecies = el.dataset.sp;
}

async function submitRegister() {
  const username = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-pass').value;

  document.getElementById('reg-error').style.display = 'none';
  document.getElementById('reg-success').style.display = 'none';

  if (!username || !email || !password) {
    showMsg('reg-error', 'Please fill in all fields.');
    return;
  }

  try {
    const res = await apiFetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, email, password, remember: _keepSignedIn('reg-keep') }),
    });

    const data = await res.json();

    if (!res.ok) {
      showMsg('reg-error', data.error || 'Registration failed.');
      return;
    }

    if (data.token) setStoredToken(data.token);
    if (window.KWSession) KWSession.remember(_keepSignedIn('reg-keep'));

    showMsg('reg-success', `Welcome, ${username}! Your realm awaits...`);
    setTimeout(() => loadGame(true), 700);
  } catch (err) {
    console.error('submitRegister error:', err);
    showMsg('reg-error', 'Could not reach the server. Please try again.');
  }
}

// The "Keep me signed in" tick box (js/session.js); ticked when it isn't there.
function _keepSignedIn(id) { const b = document.getElementById(id); return !b || b.checked; }

async function submitLogin() {
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-pass').value;

  document.getElementById('login-error').style.display = 'none';
  document.getElementById('login-success').style.display = 'none';

  if (!email || !password) {
    showMsg('login-error', 'Please enter your email and password.');
    return;
  }

  try {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, remember: _keepSignedIn('login-keep') }),
    });

    const data = await res.json();

    if (!res.ok) {
      showMsg('login-error', data.error || 'Login failed.');
      return;
    }

    if (data.token) setStoredToken(data.token);
    if (window.KWSession) KWSession.remember(_keepSignedIn('login-keep'));

    showMsg('login-success', `Welcome back, ${data.username}. Loading your realm...`);
    setTimeout(() => loadGame(true), 500);
  } catch (err) {
    console.error('submitLogin error:', err);
    showMsg('login-error', 'Could not reach the server. Please try again.');
  }
}

// A fresh test account in one press (the server's lib/test_accounts.js): no
// form, a brand-new player. Signing out deletes it.
async function startTestAccount() {
  const btn = document.getElementById('login-test-btn');
  if (btn) btn.disabled = true;
  try {
    const res = await apiFetch('/api/auth/test-account', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.token) { showMsg('login-error', data.error || 'Could not make a test account.'); return; }
    setStoredToken(data.token);
    if (window.KWSession) KWSession.remember(true);   // it lasts until you sign out, which deletes it
    try { localStorage.setItem('kw_test_account', '1'); } catch (e) { /* private mode */ }
    showMsg('login-success', `A fresh test account: ${data.username}. Loading…`);
    setTimeout(() => loadGame(true), 400);
  } catch (err) {
    console.error('startTestAccount error:', err);
    showMsg('login-error', 'Could not reach the server. Please try again.');
  } finally { if (btn) btn.disabled = false; }
}
// The button shows only while the server offers it (a switch in Dev Tools).
async function offerTestAccount() {
  const box = document.getElementById('login-test');
  if (!box || typeof apiFetch !== 'function') return;
  try { const res = await apiFetch('/api/auth/test-account'); const d = await res.json().catch(() => ({})); box.hidden = !(res.ok && d.available); } catch (e) { box.hidden = true; }
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(offerTestAccount, 300)); else setTimeout(offerTestAccount, 300);
}

const SIGNED_OUT_NOTE = 'kw_signed_out_note';   // said once on the fresh page after signing out: { toast } or { login }
if (typeof document !== 'undefined') {
  const sayNote = () => {
    try {
      const raw = sessionStorage.getItem(SIGNED_OUT_NOTE);
      if (!raw) return;
      sessionStorage.removeItem(SIGNED_OUT_NOTE);
      const n = JSON.parse(raw);
      if (n.login && !getStoredToken()) { showScreen('login'); showMsg('login-success', n.login); }
      if (n.toast && typeof showToastNotification === 'function') showToastNotification(n.toast, 'default');
    } catch (e) { /* private mode */ }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(sayNote, 900)); else setTimeout(sayNote, 900);
}
// opts.login: a line for the sign-in screen on the fresh page (js/session.js: signed out after being away).
async function logout(opts) {
  let wasTest = false;
  try {
    const res = await apiFetch('/api/auth/logout', { method: 'POST' });
    const d = await res.json().catch(() => ({}));
    wasTest = !!(d && d.test_account_deleted);
  } catch (e) {
    console.error('logout error:', e);
  }
  try { localStorage.removeItem('kw_test_account'); } catch (e) { /* private mode */ }
  try { const n = {}; if (wasTest) n.toast = '🧪 The test account was deleted.'; if (opts && opts.login) n.login = String(opts.login); if (n.toast || n.login) sessionStorage.setItem(SIGNED_OUT_NOTE, JSON.stringify(n)); } catch (e) { /* private mode */ }

  clearStoredToken();
  if (window.KWSession) KWSession.forget();
  stopResourceTick();
  if (window.KWPlaces) KWPlaces.reset();   // the Home scene, windows and cards (js/places.js)
  gameData = null;
  worldMapData = null;
  _loadGameLock = false;
  // A clean page for whoever signs in next. Dozens of modules keep the last player's town in memory (their
  // citizens, their homes, their tour): signing in as someone else on the same page showed "No bed for 88"
  // in a brand-new camp and never started its tour. Reloading is the one reset that cannot miss a module.
  try { if (typeof location !== 'undefined' && typeof location.reload === 'function') { location.reload(); return; } } catch (e) { /* fall through */ }
  showScreen('welcome');
}

let _loadGameLock = false;

let _gameShownOnce = false;   // the first load gets the full checklist; later reloads are quick
async function loadGame(force = false) {
  if (_loadGameLock && !force) {
    console.log('loadGame blocked by lock');
    return;
  }

  _loadGameLock = true;
  console.log('loadGame called at', Date.now());
  const first = !_gameShownOnce;

  try {
    if (first) {
      showLoadingScreen();
      LS_STEPS.length = 0;
      // 1. Every game file (the load guard retries the ones the host turned away).
      if (window.KWLoad) {
        lsStep('files', 'Fetching the game files');
        const p0 = KWLoad.progress();
        lsDone('files', p0.failed.length ? 'warn' : 'ok', p0.failed.length ? `${p0.failed.length} missing` : `${p0.total} files`);
      }
      lsStep('settlement', 'Reading your settlement');
    }
    const res = await apiFetchWaking('/api/game/settlement', (n, of) => {
      if (first) setLoadingProgress(Math.max(_lsPct(), 32), `The realm's server is waking up — this can take up to a minute (try ${n + 1} of ${of})…`);
    });
    console.log('settlement response:', res.status);

    if (!res.ok) {
      _loadGameLock = false;
      if (first) hideLoadingScreen();
      showScreen('login');
      return;
    }

    gameData = await res.json();
    console.log('gameData loaded, tile_q:', gameData?.settlement?.tile_q);

    const needsPlacement =
      (gameData?.settlement?.tile_q == null && gameData?.settlement?.tile_x == null) ||
      gameData?.settlement?.needsResettlement === true;

    if (needsPlacement) {
      console.log('loadGame -> showing ARRIVAL screen');
      if (first) hideLoadingScreen();
      showArrivalScreen(gameData.settlement.name);
      _loadGameLock = false;
      return;
    }

    console.log('loadGame -> showing GAME screen');
    if (first) lsDone('settlement'); else showLoadingScreen();
    setLoadingProgress(40, first ? 'Laying out the town…' : 'Loading settlement data…');

    showScreen('game');
    renderTopbar();
    if (window.KWClock) KWClock.sync();   // refresh /time/me for this login (admin flag → Dev Tools button)
    if (typeof renderFamineBanner === 'function') renderFamineBanner(gameData.settlement.famine);
    if (window.KWTown) KWTown.onSettlement(gameData.settlement);   // festival / unpaid upkeep banner
    if (window.KWRaids) KWRaids.onSettlement(gameData.settlement); // raid on its way banner
    const tiles = preloadTileImages();
    if (typeof generatePixelArtTiles === 'function') generatePixelArtTiles();

    setLoadingProgress(50, 'Drawing the world map…');
    const map = loadWorldMap();
    if (first) await lsRun('map', 'Drawing the world map', map);

    setLoadingProgress(62, 'Waking your citizens…');
    const cit = typeof loadCitizens === 'function' ? loadCitizens() : null;
    initGuardArt();
    if (typeof initProfileDisplay === 'function') initProfileDisplay(gameData.username, gameData.species);
    const bld = loadBuildings();
    const exp = loadExpeditions();
    startExpeditionPoll();
    if (first) {
      setLoadingProgress(70, 'Counting heads, checking buildings, finding your scouts…');
      await Promise.all([
        lsRun('citizens', 'Waking your citizens', cit),
        lsRun('buildings', 'Checking your buildings', bld),
        lsRun('expeditions', 'Finding your scouts', exp),
      ]);
      setLoadingProgress(84, 'Painting the land…');
      await lsRun('art', 'Painting the land', tiles, 5000);
    }

    setLoadingProgress(92, 'Finishing up…');
    startResourceTick(gameData.settlement.resources, gameData.settlement.rates);
    // Stores pill now; a "New discovery!" card once the away report is closed.
    if (window.KWStores) {
      KWStores.render();
      const waitForSplash = (n = 0) => {
        const ar = document.getElementById('away-report-modal');
        if (ar && ar.offsetParent !== null && n < 600) return setTimeout(() => waitForSplash(n + 1), 1000);
        KWStores.onSettlement(gameData.settlement);
      };
      setTimeout(waitForSplash, 2500);
    }
    initSeasons(gameData.settlement);
    if (typeof startEventsPoll === 'function') startEventsPoll();
    if (window.KWRequests) KWRequests.start();   // village request alerts (js/village-requests.js)
    if (window.KWMail) KWMail.start();           // unread letters badge (js/mail.js)
    if (typeof startGlobalQuestTimer === 'function') startGlobalQuestTimer();
    if (typeof _refreshDiploEnvoys === 'function') { _refreshDiploEnvoys(); setInterval(_refreshDiploEnvoys, 30000); }
    if (typeof preloadAllAudio === 'function') {
      try { preloadAllAudio(); } catch(e) {}
    }
    // The battles badge has its own auto-start that fires 1.5s after
    // DOMContentLoaded — which is usually on the login screen, before the
    // user has authenticated. That first call gets a 401 and the badge
    // stays at 0. Trigger a fresh fetch now that we have a valid session.
    if (typeof refreshBattleBadge === 'function') {
      try { refreshBattleBadge(); } catch(e) {}
    }
    // Open the SSE stream so the server can push events (quest done,
    // combat triggered, etc) instead of us polling. Polling stays as a
    // safety net at a longer interval — see startGlobalQuestTimer and the
    // battles badge poller.
    if (typeof startRealtime === 'function') {
      try { startRealtime(); } catch(e) {}
    }
    // Pending clan invites light a dot on the Clan button (and More on phones).
    if (typeof refreshClanBadge === 'function') {
      try { refreshClanBadge(); } catch(e) {}
    }
    // Unread clan chat lights a dot on Chat.
    if (window.ChatHub) {
      try { window.ChatHub.refreshBadge(); } catch(e) {}
    }
    _populateProfileTrigger();
    setTimeout(selectHomeTile2, 800);

    // Anything the host still hasn't sent after its retries: say so here,
    // rather than leaving buttons that do nothing.
    if (first && window.KWLoad) {
      await lsWithin(KWLoad.ready(), 12000);
      const missing = KWLoad.progress().failed;
      if (missing.length) {
        lsDone('files', 'fail', `${missing.length} missing`);
        setLoadingProgress(96, 'Some of the game didn’t arrive.');
        await lsProblem(missing);
      }
    }

    _gameShownOnce = true;
    _loadGameLock = false;
    // "Since you were gone…" splash + the last-seen heartbeat (js/away-report.js).
    // After GET /settlement above, so the server's away ledger is up to date.
    const startAway = () => { if (window.KWAwayReport) setTimeout(() => window.KWAwayReport.start(), 500); };
    if (first) {
      // First load: everything is in — wait for the player to press Start.
      setLoadingProgress(100, 'Everything is ready.');
      await lsReadyToPlay();
      hideLoadingScreen();
      if (window.KWPlaces) KWPlaces.start();   // the game opens on Home (js/places.js)
      startAway();
    } else {
      setTimeout(() => { setLoadingProgress(100, 'Welcome back!'); setTimeout(hideLoadingScreen, 400); }, 600);
      startAway();
    }
  } catch (err) {
    console.error('loadGame error:', err);
    _loadGameLock = false;
    // Only bounce to login if we never actually got the player's data.
    // A throw in a late, non-critical step (audio preload, a badge fetch,
    // profile widget) must NOT eject a player with a valid session.
    if (!gameData || !gameData.settlement) {
      if (first && /did not answer/.test(err && err.message)) {
        // The server never woke: say so on the loading screen and offer a retry.
        lsDone('settlement', 'fail', 'no answer');
        setLoadingProgress(_lsPct(), 'The realm’s server isn’t answering.');
        const box = document.getElementById('ls-problem');
        if (box) {
          box.innerHTML = '<p><b>The realm’s server isn’t answering.</b></p><p class="ls-problem-sub">It may be restarting. Try again in a minute.</p><div class="ls-problem-btns"><button type="button" class="ls-btn ls-btn-main" onclick="location.reload()">Try again</button></div>';
          box.hidden = false;
        }
        return;
      }
      if (first) hideLoadingScreen();
      showScreen('login');
    } else {
      console.warn('loadGame: late non-critical step failed; staying in game.');
      _gameShownOnce = true;
      try { hideLoadingScreen(); } catch (e) {}
    }
  }
}

function switchTab(tab) {
  document.querySelectorAll('.sidebar-tab').forEach(t => t.classList.remove('active'));
  const activeTab = document.getElementById('tab-' + tab);
  if (activeTab) activeTab.classList.add('active');

  if (tab === 'citizens') {
    showCitizensPanel();
  } else if (tab === 'outposts') {
    if (window.KWOutposts) KWOutposts.show();   // js/outposts.js
  } else if (tab === 'buildings') {
    showMapPanel();
    const title = document.getElementById('panel-title');
    const sub = document.getElementById('panel-sub');
    if (title) title.textContent = 'Construct';
    if (sub) sub.textContent = 'Build and upgrade structures';
    loadBuildings();
  } else if (tab === 'tier') {
    showMapPanel();
    const title = document.getElementById('panel-title');
    const sub = document.getElementById('panel-sub');
    const tier = gameData?.settlement?.tier || 'camp';
    const nextMap = { camp:'village', village:'town', town:'city', city:null };
    const next = nextMap[tier];
    if (title) title.textContent = 'Settlement Tier';
    if (sub) sub.textContent = next ? `${tier} → ${next}` : 'Maximum tier reached';
    renderTierPanel();
  } else {
    showMapPanel();
    if (gameData?.settlement) {
      const title = document.getElementById('panel-title');
      const sub = document.getElementById('panel-sub');
      if (title) title.textContent = gameData.settlement.name;
      if (sub) sub.textContent = `${gameData.species} · ${gameData.settlement.tier}`;
      // Update panel body to show home settlement info without moving camera
      const home = worldMapData?.tiles?.find(t => t.settlement && t.settlement.isOwn);
      if (home) selectWorldTile(home);
    }
  }
}

/* ── Login background art cycler ── */
/* Prefer WebP, fall back to PNG via a one-time Image() probe (spec 20 §A5).
   Defaults to PNG so first paint is always safe; if the probe confirms WebP
   support + asset presence, the array is swapped before the cycler needs it. */
const LOGIN_ART_BASES = ['login_art1', 'login_art2', 'login_art3', 'login_art4'];
let LOGIN_ARTS = LOGIN_ART_BASES.map(b => `/assets/images/${b}.png`);
(function probeLoginArtWebp() {
  const probe = new Image();
  probe.onload = () => {
    if (probe.naturalWidth > 0) {
      LOGIN_ARTS = LOGIN_ART_BASES.map(b => `/assets/images/${b}.webp`);
    }
  };
  probe.onerror = () => { /* keep PNG paths */ };
  probe.src = `/assets/images/${LOGIN_ART_BASES[0]}.webp`;
})();
let _loginArtIndex = 0;
let _loginArtTimer = null;
let _loginArtActive = 'a'; // which layer is currently visible

function startLoginArtCycle() {
  const layerA = document.getElementById('login-bg-a');
  const layerB = document.getElementById('login-bg-b');
  if (!layerA || !layerB) return;

  // Show first image immediately
  layerA.style.backgroundImage = `url('${LOGIN_ARTS[0]}')`;
  layerA.classList.add('visible');
  _loginArtIndex = 0;
  _loginArtActive = 'a';

  // Cycle every 6 seconds
  _loginArtTimer = setInterval(() => {
    _loginArtIndex = (_loginArtIndex + 1) % LOGIN_ARTS.length;
    const nextArt = LOGIN_ARTS[_loginArtIndex];

    if (_loginArtActive === 'a') {
      layerB.style.backgroundImage = `url('${nextArt}')`;
      layerB.classList.add('visible');
      setTimeout(() => { layerA.classList.remove('visible'); }, 1600);
      _loginArtActive = 'b';
    } else {
      layerA.style.backgroundImage = `url('${nextArt}')`;
      layerA.classList.add('visible');
      setTimeout(() => { layerB.classList.remove('visible'); }, 1600);
      _loginArtActive = 'a';
    }
  }, 6000);
}

function stopLoginArtCycle() {
  if (_loginArtTimer) { clearInterval(_loginArtTimer); _loginArtTimer = null; }
}


/* ── Ambient music player ── */
(function initMusicPlayer() {
  // Register is a pre-login screen too — keep the menu music playing and the
  // pill visible there (bug fix: register used to pause the track).
  const MENU_SCREENS = ['screen-welcome', 'screen-login', 'screen-register'];

  function getAudio()  { return document.getElementById('bg-music'); }
  function getPlayer() { return document.getElementById('music-player'); }

  function updatePlayerVisibility(activeScreenId) {
    const player = getPlayer();
    if (!player) return;
    const show = MENU_SCREENS.includes('screen-' + activeScreenId);
    player.style.display = show ? 'flex' : 'none';
  }

  // Music starts here (a user gesture: navigating to login/register, or the
  // play button). It never auto-starts on arbitrary page clicks.
  const AUTOSTART_SCREENS = ['screen-login', 'screen-register'];

  // Begin the menu track. No-op if already playing; the guard blocks it off
  // pre-login screens. Called from within a click handler so autoplay is allowed.
  function startMenuMusic() {
    const audio = getAudio();
    if (!audio || !audio.paused) return;
    const p = audio.play();
    if (p && p.catch) p.catch(() => {});
  }
  window.startMenuMusic = startMenuMusic;

  // Patch showScreen to update pill visibility + drive playback.
  const _origShowScreen = window.showScreen;
  window.showScreen = function(id) {
    _origShowScreen(id);
    updatePlayerVisibility(id);
    if (AUTOSTART_SCREENS.includes('screen-' + id)) {
      startMenuMusic();                       // begin on login / register
    } else if (!MENU_SCREENS.includes('screen-' + id)) {
      const audio = getAudio();               // stop when leaving pre-login (game)
      if (audio && !audio.paused) audio.pause();
    }
    // Welcome: leave playback untouched — stays silent on first landing, keeps
    // playing if the user already started it.
  };

  // First-gesture music start ramps 0 → volume over 2s (spec 20 §B5). The menu
  // track is #bg-music (owned by welcome-music-guard.js), so the fade lives here
  // rather than in audio.js. Fires once, on the first time the track plays;
  // re-reads the slider each frame so a live volume drag is respected.
  let _bgFadedIn = false;
  function _bgFadeIn(audio) {
    if (_bgFadedIn) return;
    _bgFadedIn = true;
    const dur = 2000, start = performance.now();
    audio.volume = 0;
    const step = () => {
      const t = Math.min(1, (performance.now() - start) / dur);
      const target = parseFloat(document.getElementById('music-volume')?.value || 0.4);
      audio.volume = target * t;
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // Init on page load. Drive the pill icon from the ACTUAL audio state so it can
  // never disagree with what's playing (whoever calls play/pause).
  kwWhenReady(() => {
    const audio = getAudio();
    if (audio) {
      audio.addEventListener('play',  () => { _bgFadeIn(audio); setMusicPlaying(true); });
      audio.addEventListener('pause', () => setMusicPlaying(false));
    }
    const active = document.querySelector('.screen.active');
    updatePlayerVisibility(active ? active.id.replace('screen-', '') : 'welcome');
  });
})();

function setMusicPlaying(playing) {
  const player = document.getElementById('music-player');
  const iconPlay  = document.getElementById('music-icon-play');
  const iconPause = document.getElementById('music-icon-pause');
  const waves     = document.getElementById('mp-waves');
  if (!player) return;
  if (playing) {
    player.classList.add('playing');
    if (iconPlay)  iconPlay.style.display  = 'none';
    if (iconPause) iconPause.style.display = '';
    if (waves)     waves.classList.add('active');
  } else {
    player.classList.remove('playing');
    if (iconPlay)  iconPlay.style.display  = '';
    if (iconPause) iconPause.style.display = 'none';
    if (waves)     waves.classList.remove('active');
  }
}

function toggleMusic() {
  const audio = document.getElementById('bg-music');
  if (!audio) return;
  // Play/pause only — the 'play'/'pause' event listeners update the pill icon,
  // so the button state always matches reality.
  if (audio.paused) audio.play().catch(() => {});
  else audio.pause();
}

function setMusicVolume(val) {
  const audio = document.getElementById('bg-music');
  if (audio) audio.volume = parseFloat(val);
}


/* ── Welcome → Login cinematic transition ── */
function transitionToLogin() {
  const welcome = document.getElementById('screen-welcome');
  const login = document.getElementById('screen-login');
  if (!welcome || !login) return;

  document.body.classList.add('login-mode');

  welcome.classList.add('to-login');
  login.classList.add('active');

  requestAnimationFrame(() => {
    login.classList.add('login-visible');
  });

  startLoginArtCycle();
}

function loginTransitionBack() {
  const welcome = document.getElementById('screen-welcome');
  const login = document.getElementById('screen-login');
  if (!welcome || !login) return;

  stopLoginArtCycle();

  login.classList.remove('login-visible');
  welcome.classList.remove('to-login');
  document.body.classList.remove('login-mode');

  setTimeout(() => {
    login.classList.remove('active');
  }, 450);
}

// Back from login. If we arrived via the welcome→login cinematic, reverse it;
// otherwise (e.g. reached login from register) just return to welcome. This
// keeps the login back button working regardless of how login was entered.
function loginBack() {
  const welcome = document.getElementById('screen-welcome');
  const cinematic = document.body.classList.contains('login-mode')
                 && welcome && welcome.classList.contains('active');
  if (cinematic) {
    loginTransitionBack();
  } else {
    stopLoginArtCycle();
    const login = document.getElementById('screen-login');
    if (login) login.classList.remove('login-visible');
    document.body.classList.remove('login-mode');
    showScreen('welcome');
  }
}

// Register chip: (?) opens the species detail modal; "Change" returns to the
// welcome carousel to re-pick (spec 20 §B2 follow-up).
function openPendingSpeciesInfo() {
  let sp = window.KW_PENDING_SPECIES || null;
  if (!sp) { try { sp = sessionStorage.getItem('kw_pending_species'); } catch (e) {} }
  if (sp && typeof openModal === 'function') openModal(sp);
}
function changePendingSpecies() {
  showScreen('welcome');
  setTimeout(() => { if (typeof scrollToSpecies === 'function') scrollToSpecies(); }, 60);
}



function renderTopbar() {
  if (!gameData) return;
  updateTopbarDisplay();
}

// ── World map ──
const WORLD_BG = {
  plains: '#3D3820', forest: '#2a3d1a', hills: '#4a4035',
  river: '#1a3d35', ruins: '#3d3530', mountain: '#2a2a2a',
  marsh: '#2d3d20', fog: '#111',
};
const WORLD_EMOJI = {
  plains: '🌿', forest: '🌲', hills: '⛰', river: '🌊',
  ruins: '🏚', mountain: '🗻', marsh: '🌾',
};
const TERRAIN_LABELS = {
  plains: 'Open Plains', forest: 'Dense Forest', hills: 'Rocky Hills',
  river: 'Riverside', ruins: 'Ancient Ruins', mountain: 'Mountain Base', marsh: 'Misty Marshland',
};
const TERRAIN_BONUSES_DISPLAY = {
  plains: '+3 food/hr', forest: '+4 timber/hr', hills: '+3 stone, +2 iron/hr',
  river: '+4 wealth/hr', ruins: '+2 stone, +3 wealth/hr',
  mountain: '+4 stone, +4 iron/hr', marsh: '+2 food, +2 timber/hr',
};

// ── Camera system ──
// Tile sizes per zoom level — tile count is calculated to fill available space
const TILE_PX_VAL = 48;  // fixed tile size — no zoom
const GAP = 0;
// camera — MOVED to kwmap-core.js (shared global, same name & object).

function TILE_PX() { return TILE_PX_VAL; }

const MAP_FRAME_W = 1400;  // fallback — actual size read from DOM
const MAP_FRAME_H = 800;

function getMapDimensions() {
  const tpx = TILE_PX() + GAP;
  return {
    cols: Math.ceil(MAP_FRAME_W / tpx),
    rows: Math.ceil(MAP_FRAME_H / tpx)
  };
}

function VIEW_W() { return getMapDimensions().cols; }
function VIEW_H() { return getMapDimensions().rows; }
function applyGridTransform() {
  // Hex renderer handles its own sizing inside renderWorldMap — nothing to do here.
}
function setZoom(delta) { /* zoom removed */ }

function centreCamera() {
  KWMap.controller.centreOnPlayer();
}

function panCamera(dx, dy) {
  KWMap.controller.pan(dx, dy);
}

// Keyboard panning — MOVED to kwmap-core.js (controller.initInput).


// ── Drag to pan ──
// _drag — MOVED into controller.initInput's closure (kwmap-core.js).

// _canvasPixelToHex — MOVED to kwmap-topdown.js (TopDownRenderer.screenToHex);
// this delegate keeps every existing caller working and never branches on view.
function _canvasPixelToHex(mouseX, mouseY) {
  return KWMap.controller.screenToHex(mouseX, mouseY);
}

// _initMapDrag — MOVED to kwmap-core.js (controller.initInput): click,
// hover, drag-pan, keyboard-pan, gating, and persisted view restore.
function _initMapDrag() {
  KWMap.controller.initInput();
}

async function loadWorldMap() {
  try {
    const res = await apiFetch('/api/map/world');
    if (!res.ok) return;
    const data = await res.json();
    worldMapData = data;
    // Adopt server's authoritative map dimensions. The server resizes via
    // Dev Tools → World Map Tools, so these can change between loads.
    if (Number.isFinite(data.mapW)) HEX_MAP_W = data.mapW;
    if (Number.isFinite(data.mapH)) HEX_MAP_H = data.mapH;
    console.log(`[map] loaded ${data.tiles?.length || 0} tiles · world ${HEX_MAP_W}×${HEX_MAP_H} (server reported mapW=${data.mapW}, mapH=${data.mapH})`);
    if (data.playerSettlement) {
      camera.q = data.playerSettlement.q;
      camera.r = data.playerSettlement.r;
    }
    renderWorldMap(data);
    _initMapDrag();
    _startFogAnimation();
  } catch (e) { console.error(e); }
}


// ── Seeded per-tile RNG (deterministic, no re-randomize on redraw) ──────────
function _tileRng(q, r, index) {
  let h = (q * 374761393 + r * 1073741789 + index * 31337) | 0;
  h ^= h >>> 16; h = Math.imul(h, 0x45d9f3b); h ^= h >>> 16;
  return ((h >>> 0) / 0xFFFFFFFF);
}

// ── Draw rich terrain detail into a clipped hex ──────────────────────────────
function _drawTerrainDetail(ctx, x, y, hexW, hexH, terrain, q, r) {
  const cx = x + hexW / 2, cy = y + hexH / 2;

  ctx.save();
  _hexPathLT(ctx, x, y, hexW, hexH);
  ctx.clip();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (terrain === 'forest') {
    // Base dark green ground
    ctx.fillStyle = 'rgba(18,32,12,0.55)';
    ctx.fill();
    // Draw 3-5 trees scattered within hex
    const count = 3 + Math.floor(_tileRng(q, r, 0) * 3);
    const variants = ['🌲','🌲','🌳','🌲','🌿'];
    for (let i = 0; i < count; i++) {
      const rx = _tileRng(q, r, i * 3 + 1);
      const ry = _tileRng(q, r, i * 3 + 2);
      const rs = _tileRng(q, r, i * 3 + 3);
      const vi = Math.floor(_tileRng(q, r, i + 20) * variants.length);
      const tx = x + hexW * 0.15 + rx * hexW * 0.7;
      const ty = y + hexH * 0.1 + ry * hexH * 0.75;
      const fs = Math.round(hexH * (0.28 + rs * 0.22));
      ctx.font = fs + 'px serif';
      ctx.globalAlpha = 0.82 + rs * 0.18;
      ctx.fillText(variants[vi], tx, ty);
    }
    ctx.globalAlpha = 1;

  } else if (terrain === 'plains') {
    // Warm earth tones
    ctx.fillStyle = 'rgba(45,38,14,0.4)';
    ctx.fill();
    const variants = ['🌾','🌿','🌱','🌾','🌻'];
    const count = 2 + Math.floor(_tileRng(q, r, 0) * 3);
    for (let i = 0; i < count; i++) {
      const rx = _tileRng(q, r, i * 3 + 1);
      const ry = _tileRng(q, r, i * 3 + 2);
      const rs = _tileRng(q, r, i * 3 + 3);
      const vi = Math.floor(_tileRng(q, r, i + 20) * variants.length);
      const tx = x + hexW * 0.1 + rx * hexW * 0.8;
      const ty = y + hexH * 0.15 + ry * hexH * 0.7;
      const fs = Math.round(hexH * (0.22 + rs * 0.15));
      ctx.font = fs + 'px serif';
      ctx.globalAlpha = 0.7 + rs * 0.3;
      ctx.fillText(variants[vi], tx, ty);
    }
    ctx.globalAlpha = 1;

  } else if (terrain === 'hills') {
    ctx.fillStyle = 'rgba(50,40,25,0.45)';
    ctx.fill();
    const variants = ['⛰','🪨','🪨','⛰'];
    const count = 1 + Math.floor(_tileRng(q, r, 0) * 2);
    for (let i = 0; i < count; i++) {
      const rx = _tileRng(q, r, i * 3 + 1);
      const ry = _tileRng(q, r, i * 3 + 2);
      const rs = _tileRng(q, r, i * 3 + 3);
      const vi = Math.floor(_tileRng(q, r, i + 20) * variants.length);
      const tx = x + hexW * 0.2 + rx * hexW * 0.6;
      const ty = y + hexH * 0.2 + ry * hexH * 0.55;
      const fs = Math.round(hexH * (0.32 + rs * 0.2));
      ctx.font = fs + 'px serif';
      ctx.globalAlpha = 0.75 + rs * 0.25;
      ctx.fillText(variants[vi], tx, ty);
    }
    ctx.globalAlpha = 1;

  } else if (terrain === 'mountain') {
    ctx.fillStyle = 'rgba(35,30,25,0.5)';
    ctx.fill();
    const variants = ['🏔','⛰','🏔'];
    const count = 1 + Math.floor(_tileRng(q, r, 0) * 2);
    for (let i = 0; i < count; i++) {
      const rx = _tileRng(q, r, i * 3 + 1);
      const ry = _tileRng(q, r, i * 3 + 2);
      const rs = _tileRng(q, r, i * 3 + 3);
      const vi = Math.floor(_tileRng(q, r, i + 20) * variants.length);
      const tx = x + hexW * 0.15 + rx * hexW * 0.7;
      const ty = y + hexH * 0.1 + ry * hexH * 0.65;
      const fs = Math.round(hexH * (0.36 + rs * 0.2));
      ctx.font = fs + 'px serif';
      ctx.globalAlpha = 0.8 + rs * 0.2;
      ctx.fillText(variants[vi], tx, ty);
    }
    ctx.globalAlpha = 1;

  } else if (terrain === 'river') {
    ctx.fillStyle = 'rgba(10,25,50,0.35)';
    ctx.fill();
    // Draw wavy water lines
    ctx.strokeStyle = 'rgba(80,160,220,0.4)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      const oy = y + hexH * (0.25 + i * 0.22);
      const amp = hexH * 0.04;
      ctx.beginPath();
      ctx.moveTo(x + hexW * 0.1, oy);
      for (let xi = 0; xi <= 8; xi++) {
        const px = x + hexW * 0.1 + (hexW * 0.8 / 8) * xi;
        const py = oy + Math.sin(xi * 0.9 + _tileRng(q, r, i) * 6) * amp;
        xi === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    // Water emoji
    const fs = Math.round(hexH * 0.28);
    ctx.font = fs + 'px serif';
    ctx.globalAlpha = 0.6;
    ctx.fillText('🌊', cx + (_tileRng(q,r,5)-0.5)*hexW*0.3, cy + (_tileRng(q,r,6)-0.5)*hexH*0.3);
    ctx.globalAlpha = 1;

  } else if (terrain === 'marsh') {
    ctx.fillStyle = 'rgba(20,30,15,0.45)';
    ctx.fill();
    const variants = ['🌿','🍃','🌱','🪷'];
    const count = 2 + Math.floor(_tileRng(q, r, 0) * 3);
    for (let i = 0; i < count; i++) {
      const rx = _tileRng(q, r, i * 3 + 1);
      const ry = _tileRng(q, r, i * 3 + 2);
      const rs = _tileRng(q, r, i * 3 + 3);
      const vi = Math.floor(_tileRng(q, r, i + 20) * variants.length);
      const tx = x + hexW * 0.1 + rx * hexW * 0.8;
      const ty = y + hexH * 0.1 + ry * hexH * 0.8;
      const fs = Math.round(hexH * (0.2 + rs * 0.18));
      ctx.font = fs + 'px serif';
      ctx.globalAlpha = 0.7 + rs * 0.3;
      ctx.fillText(variants[vi], tx, ty);
    }
    ctx.globalAlpha = 1;

  } else if (terrain === 'ruins') {
    ctx.fillStyle = 'rgba(30,25,20,0.5)';
    ctx.fill();
    const variants = ['🏚','🪨','🏛'];
    const vi = Math.floor(_tileRng(q, r, 1) * variants.length);
    const fs = Math.round(hexH * (0.35 + _tileRng(q,r,2) * 0.15));
    ctx.font = fs + 'px serif';
    ctx.globalAlpha = 0.75;
    ctx.fillText(variants[vi], cx + (_tileRng(q,r,3)-0.5)*hexW*0.2, cy + (_tileRng(q,r,4)-0.5)*hexH*0.2);
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

function renderMap() { loadWorldMap(); }

// Redraw map on window resize so tiles always fill the container
let _resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(_resizeTimer);
  _resizeTimer = setTimeout(() => {
    if (worldMapData) renderWorldMap(worldMapData);
  }, 120);
});

// ── Hex geometry helpers (pointy-top hexes) ──────────────────────────────────
function hexToPixel(q, r, size) {
  // Pointy-top hex: pixel position from axial coords
  const x = size * (Math.sqrt(3) * q + Math.sqrt(3) / 2 * r);
  const y = size * (3 / 2 * r);
  return { x, y };
}

function pixelToHex(px, py, size) {
  // Inverse of hexToPixel — returns fractional axial coords
  const q = (Math.sqrt(3) / 3 * px - 1 / 3 * py) / size;
  const r = (2 / 3 * py) / size;
  return hexRoundAxial(q, r);
}

function hexRoundAxial(fq, fr) {
  const fs = -fq - fr;
  let rq = Math.round(fq), rr = Math.round(fr), rs = Math.round(fs);
  const dq = Math.abs(rq - fq), dr = Math.abs(rr - fr), ds = Math.abs(rs - fs);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return { q: rq, r: rr };
}

// Map size — these defaults are overwritten by /api/map/world response in
// loadWorldMap(). Kept mutable so a world resize takes effect without reload
// (though current UX is to prompt for reload after regenerate).
let HEX_MAP_W = 40;
let HEX_MAP_H = 40;

// ══════════════════════════════════════════════
//  CANVAS MAP RENDERER
// ══════════════════════════════════════════════

// ── Terrain colours and emoji ──────────────────
const TERRAIN_COLORS = {
  plains: '#3D3820', forest: '#2a3d1a', hills: '#4a4035',
  river: '#1a3d35', ruins: '#3d3530', mountain: '#2a2a2a', marsh: '#2d3d20',
};
const TERRAIN_EMOJI_FONT = {
  plains: '🌿', forest: '🌲', hills: '⛰', river: '🌊',
  ruins: '🏚', mountain: '🗻', marsh: '🌾',
};

// ── Tileset images (preloaded at startup) ──────
const TILE_IMAGES = {};
const TILE_IMAGE_SRCS = {
  plains:   '/assets/images/tiles/plains.png',
  forest:   '/assets/images/tiles/forest.png',
  hills:    '/assets/images/tiles/hills.png',
  river:    '/assets/images/tiles/river.png',
  ruins:    '/assets/images/tiles/ruins.png',
  mountain: '/assets/images/tiles/mountain.png',
  marsh:    '/assets/images/tiles/marsh.png',
};
let _tileImagesLoaded = false;

function preloadTileImages() {
  const promises = Object.entries(TILE_IMAGE_SRCS).map(([terrain, src]) =>
    new Promise(resolve => {
      const img = new Image();
      img.onload  = () => { TILE_IMAGES[terrain] = img; resolve(); };
      img.onerror = () => resolve(); // fail gracefully — colour fallback used
      img.src = src;
    })
  );
  return Promise.all(promises).then(() => { _tileImagesLoaded = true; });
}

// ── Fog texture ────────────────────────────────
const _fogImg = new Image();
_fogImg.onload = () => {
  console.log('Fog image loaded:', _fogImg.naturalWidth, 'x', _fogImg.naturalHeight);
  if (worldMapData) _doRenderCanvas();
};
_fogImg.onerror = () => console.error('Fog image FAILED to load:', _fogImg.src);
// Painted cloud fog (visual direction §10.5) — pixelart.js loads before
// main.js, so the generator is available here. Falls back to the PNG when
// the flag is off or the function is missing.
if (typeof generatePaintedCloudFog === 'function'
    && (typeof USE_PAINTED_FOG === 'undefined' || USE_PAINTED_FOG)) {
  _fogImg._painted = true;
  _fogImg.src = generatePaintedCloudFog().toDataURL();
} else {
  _fogImg.src = '/assets/fog/fog_base.png';
}
// _fogOffset/_fogAnimId + _startFogAnimation — MOVED to kwmap-core.js: the
// controller's render loop advances fog drift and is visibility-gated
// (hidden map no longer burns CPU — sanctioned Phase-1 change).
function _startFogAnimation() {
  KWMap.controller.startLoop();
}

// ── Canvas state ───────────────────────────────
// _canvas/_ctx — MOVED to kwmap-core.js.
let _hoveredTile  = null;  // {wq, wr} of hovered hex
let _selectedTile = null;  // {wq, wr} of clicked hex

// _getCanvas — MOVED to kwmap-core.js (controller owns the canvas).

// ── Hex path helper ────────────────────────────
// _hexPath / _hexPathLT — MOVED to kwmap-core.js (shared by the renderer
// and the uifx stroke pass). Same global names, defined there.
// ── Main render ────────────────────────────────
// renderWorldMap — Phase 1: the rAF coalescing (_renderPending) now lives in
// the controller's loop; this delegate just updates the data reference and
// asks for a frame.
function renderWorldMap(data) {
  worldMapData = data || worldMapData;
  KWMap.controller.requestRender();
}

// _doRenderCanvas — MOVED to kwmap-topdown.js (TopDownRenderer.render) +
// kwmap-core.js (HiDPI preamble in controller._prepFrame). Phase 1.
// Kept as a delegate: outposts handlers and others call it for an
// immediate redraw after state changes.
function _doRenderCanvas() {
  KWMap.controller.requestRender();
}



// ── Settlement tier card helpers ────────────────────────────────────────
function _tierImgLoad(img) { img.style.display = 'block'; if (img.nextElementSibling) img.nextElementSibling.style.display = 'none'; }
function _tierImgErr(img)  { img.style.display = 'none';  if (img.nextElementSibling) img.nextElementSibling.style.display = 'flex'; }

// ── Settlement tier card with banner overlay ─────────────────────────────
function _settlementTierCard(tier, settlementName, isOwn) {
  // The five places (js/places.js): the panel is a context panel, and the
  // tier card shrinks to a header strip (docs/LAYOUT_SPEC.md §2.4).
  if (window.KWPlaces) {
    return '<div class="kwc-strip"><span class="kwc-strip-ic" aria-hidden="true">' + (TIER_EMOJI[tier] || kwi('tent')) + '</span>'
      + '<span class="kwc-strip-t"><b>' + escHtml(settlementName || '') + '</b><span>' + escHtml((tier || 'camp').charAt(0).toUpperCase() + (tier || 'camp').slice(1)) + '</span></span>'
      + (isOwn ? '<button type="button" class="kwc-strip-btn" onclick="openTierUpgradeModal()">Upgrade</button>' : '') + '</div>';
  }
  const tierMeta = {
    camp:    { label: 'Camp',    num: 'Tier 0', bannerColor: '#2a3a1a', bannerBorder: '#4a6a2a', textColor: '#c8e090' },
    village: { label: 'Village', num: 'Tier 1', bannerColor: '#1a3a1a', bannerBorder: '#3a6a2a', textColor: '#8ecf7e' },
    town:    { label: 'Town',    num: 'Tier 2', bannerColor: '#1a2a3a', bannerBorder: '#2a4a7a', textColor: '#70a8e0' },
    city:    { label: 'City',    num: 'Tier 3', bannerColor: '#3a1a1a', bannerBorder: '#7a2a2a', textColor: '#e07070' },
  };
  const meta = tierMeta[tier] || tierMeta.village;
  const imgSrc = '/assets/images/tiers/tier_' + (tier || 'village') + '.png';

  return '<div class="tier-card-wrap">'
    + '<div class="tier-card-img-wrap">'
    + '<img class="tier-card-img" src="' + imgSrc + '" alt="' + meta.label + '" onload="_tierImgLoad(this)" onerror="_tierImgErr(this)">'
    + '<div class="tier-card-placeholder" style="display:none"><span style="font-size:32px">' + (TIER_EMOJI[tier] || kwi('tent')) + '</span></div>'
    + '<div class="tier-card-banner">'
    + '<div class="tier-card-tier-num" style="color:' + meta.textColor + '">' + meta.num + '</div>'
    + '<div class="tier-card-tier-name" style="color:' + meta.textColor + '">' + meta.label + '</div>'
    + (settlementName ? '<div class="tier-card-sett-name">' + escHtml(settlementName) + '</div>' : '')
    + '</div>'
    + '</div>'
    + '</div>';
}

// ── Dev tile editor ─────────────────────────────────────────────────────
// Returns HTML for a small terrain-change dropdown that's appended to any
// tile info panel — admins only (the endpoint is admin-gated too).
const _DEV_TERRAIN_OPTIONS = [
  ['plains', '🌾 Plains'],
  ['forest', '🌳 Forest'],
  ['hills', '⛰ Hills'],
  ['mountain', '🏔 Mountain'],
  ['river', '💧 River'],
  ['marsh', '🪴 Marsh'],
  ['ruins', '🏛 Ruins'],
];
function _devTileEditorHtml(tile) {
  if (typeof _kwIsAdmin !== 'function' || !_kwIsAdmin()) return '';
  const opts = _DEV_TERRAIN_OPTIONS.map(([val, label]) => {
    const sel = val === tile.terrain ? ' selected' : '';
    return `<option value="${val}"${sel}>${label}</option>`;
  }).join('');
  return `
    <div class="dev-tile-editor">
      <div class="dev-tile-editor-label">${kwi('flask')} Dev: change terrain</div>
      <div class="dev-tile-editor-row">
        <select id="dev-tile-terrain-select" data-q="${tile.q}" data-r="${tile.r}">${opts}</select>
        <button class="dev-tile-editor-btn" onclick="_applyDevTileTerrain()">Apply</button>
      </div>
    </div>
  `;
}
async function _applyDevTileTerrain() {
  const sel = document.getElementById('dev-tile-terrain-select');
  if (!sel) return;
  const q = parseInt(sel.dataset.q, 10);
  const r = parseInt(sel.dataset.r, 10);
  const terrain = sel.value;
  try {
    const res = await apiFetch('/api/map/tile-terrain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q, r, terrain }),
    });
    const data = await res.json();
    if (!res.ok) {
      alert('Failed: ' + (data.error || res.status));
      return;
    }
    // Patch the cached tile so we don't need a full refetch
    if (worldMapData && Array.isArray(worldMapData.tiles)) {
      const t = worldMapData.tiles.find(x => x.q === q && x.r === r);
      if (t) t.terrain = terrain;
      // Invalidate cached river flow ranks — terrain change may have added
      // or removed a river tile, which alters the network topology.
      delete worldMapData._riverFlow;
    }
    // Re-render so the new terrain (and any river-connection changes) shows
    if (typeof renderWorldMap === 'function' && worldMapData) {
      renderWorldMap(worldMapData);
    }
    // If this tile is still selected, refresh its panel too
    if (_selectedTile && _selectedTile.wq === q && _selectedTile.wr === r) {
      const tileMap = {};
      worldMapData.tiles.forEach(t => { tileMap[`${t.q},${t.r}`] = t; });
      const fresh = tileMap[`${q},${r}`];
      if (fresh) selectWorldTile(fresh);
    }
  } catch (e) {
    alert('Error: ' + e.message);
  }
}


// ══════════════════════════════════════════════════════════════════════════
//  OUTPOSTS (010) — tile side-panel + handlers
//  Server truth lives at GET /api/game/outposts (yields, costs, cap, range —
//  cached in _outpostStatus so the panel never hardcodes numbers). Buttons
//  use data-* + addEventListener; no inline onclick.
// ══════════════════════════════════════════════════════════════════════════

// Display glyphs only (map stamps + panel flair). Numbers come from the server.
const OUTPOST_ICONS = {
  plains: 'food', forest: 'axe', hills: 'pick', mountain: 'hammer',
  river: 'rod', marsh: 'leaf', ruins: 'wonder',
};
// The five stock resources have drawn icons of their own (js/icons.js).
const RES_GLYPHS = { food: kwi('food'), timber: kwi('timber'), stone: kwi('stone'), metal: kwi('metal'), wealth: kwi('wealth') };
// In plain text (a toast, a dialog) they are named in words.
const _resWords = o => Object.entries(o).map(([r, v]) => v + ' ' + r).join(', ');

let _outpostStatus = null;      // last GET /api/game/outposts payload
let _outpostStatusLoading = false;

async function _refreshOutpostStatus(rerenderTile) {
  if (_outpostStatusLoading) return;
  _outpostStatusLoading = true;
  try {
    const res = await apiFetch('/api/game/outposts');
    if (res.ok) {
      _outpostStatus = await res.json();
      // Re-render the panel for the tile that triggered the load, if still selected
      if (rerenderTile && _selectedTile
          && _selectedTile.wq === rerenderTile.q && _selectedTile.wr === rerenderTile.r) {
        selectWorldTile(rerenderTile);
      }
    }
  } catch (e) { /* panel shows loading state; next select retries */ }
  finally { _outpostStatusLoading = false; }
}

// Wrap-aware axial distance on the client (mirrors mapgen.hexDistanceWrapped)
function _hexDistWrappedClient(q1, r1, q2, r2) {
  const dist = (a, b, c, d) => {
    const dq = a - c, dr = b - d;
    return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
  };
  let min = Infinity;
  for (let dq = -1; dq <= 1; dq++) for (let dr = -1; dr <= 1; dr++) {
    const d = dist(q1, r1, q2 + dq * HEX_MAP_W, r2 + dr * HEX_MAP_H);
    if (d < min) min = d;
  }
  return min;
}

function _liveResources() {
  // Prefer the ticking copy (game.js), fall back to the last /settlement load.
  if (typeof tickResources !== 'undefined' && tickResources) return tickResources;
  return gameData?.settlement?.resources || {};
}

function _yieldChips(yields) {
  return Object.entries(yields || {})
    .map(([res, v]) => `<span class="op-chip op-chip-plus">${RES_GLYPHS[res] || ''} +${v}/hr</span>`)
    .join('');
}

// Ores a hills / mountain outpost turns up (server outposts_config `ores`):
// named once discovered, otherwise one "??" chip.
function _oreChips(ores) {
  const R = window.KWResources;
  if (!R || !ores) return '';
  const known = R.knownSet(gameData?.settlement?.discovered || []);
  const keys = Object.keys(ores).filter(k => R.isResource(k));
  const shown = keys.filter(k => known[k]).map(k => `<span class="op-chip op-chip-plus" title="${R.label(k)}">${R.icon(k)} +${ores[k]}/hr</span>`);
  const hidden = keys.length - shown.length;
  if (hidden) shown.push(`<span class="op-chip res-unknown" title="${hidden} undiscovered find${hidden === 1 ? '' : 's'} — some need research">?? ×${hidden}</span>`);
  return shown.join('');
}

function _costChips(cost, have) {
  return Object.entries(cost || {})
    .filter(([, v]) => v > 0)
    .map(([res, v]) => {
      const short = (have[res] ?? 0) < v;
      // Ores and alloys (an upgrade's bronze): registry icon, or ?? until discovered.
      return `<span class="op-chip ${short ? 'op-chip-short' : ''}">${RES_GLYPHS[res] || (typeof _resIcon === 'function' ? _resIcon(res, 14) : res)} ${v}</span>`;
    }).join('');
}

// A Withered camp on this tile (server lib/raid_camps): burn it with a party.
function _campSectionHtml(tile) {
  const c = tile.camp;
  const people = _opFreeCitizens().sort((a, b) => ((b.role === 'soldier' || b.role === 'archer') - (a.role === 'soldier' || a.role === 'archer')));
  const opts = people.map(p => `<option value="${p.id}">${p.name}${p.role === 'soldier' ? ' (Guard)' : p.role === 'archer' ? ' (Archer)' : ''}</option>`).join('');
  return `<div class="op-section op-camp">
      <div class="op-title">${kwi('tent')} Withered camp</div>
      <div class="op-note op-note-warn">Raiders gather here. Strength about ${c.strength_min}–${c.strength_max}.</div>
      <div class="op-worker-hint">Burn it with a party of up to four — a battle on the board. Win, and every town within 6 tiles gets 3 days of peace, and you take the spoils.</div>
      ${people.length ? `<div class="op-worker-pick op-camp-pick">${[0, 1, 2, 3].map(i => `<select class="op-worker-select" data-camp-pick="${i}"><option value="">${i ? '— and —' : '— Who goes? —'}</option>${opts}</select>`).join('')}</div>
        <button class="action-btn op-worker-btn" data-camp-assault="${c.id}">${kwi('fire')} Burn the camp</button>`
        : `<div class="op-worker-hint op-worker-none">${(typeof citizensData !== 'undefined' && citizensData.length) ? 'Everyone is busy right now.' : 'Calling the townsfolk…'}</div>`}
      <div class="op-reason" data-op-reason style="display:none"></div>
    </div>`;
}
async function _assaultCamp(btn, tile) {
  const ids = [...new Set(Array.from(btn.closest('.op-camp').querySelectorAll('[data-camp-pick]')).map(s => Number(s.value)).filter(Boolean))];
  if (!ids.length) { _opShowReason(btn, 'Choose who goes.'); return; }
  btn.disabled = true;
  try {
    const res = await apiFetch(`/api/raids/camps/${btn.dataset.campAssault}/assault`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ citizen_ids: ids }) });
    const data = await res.json();
    if (!res.ok || !data.ok) { btn.disabled = false; _opShowReason(btn, data.error || 'They could not go.'); return; }
    if (typeof refreshBattleBadge === 'function') { try { refreshBattleBadge(); } catch (_) {} }
    if (typeof startBattleFromQuest === 'function') startBattleFromQuest(data.quest_run_id);
  } catch (e) { btn.disabled = false; _opShowReason(btn, 'Connection hiccup — try again.'); }
}

function _outpostSectionHtml(tile) {
  if (tile.camp) return _campSectionHtml(tile);
  // A dungeon on this tile (js/dungeons.js; the server's lib/dungeon_map.js): its card, and a party to send in.
  if (tile.dungeon && window.KWDungeon && KWDungeon.tileHtml) return KWDungeon.tileHtml(tile, _opFreeCitizens());
  // My outpost here — production at its level, the next level, dismantle
  if (tile.outpost?.mine) {
    const st = _outpostStatus;
    const cfg = st?.config?.[tile.outpost.terrain];
    const mine = (st?.outposts || []).find(o => o.id === tile.outpost.id);
    // Just founded (or no status yet): fetch once for its level and upgrade.
    if (!mine && !_opRefreshedFor.has(tile.outpost.id)) { _opRefreshedFor.add(tile.outpost.id); _refreshOutpostStatus(tile); }
    const lvl = mine?.level || tile.outpost.level || 1;
    return `
      <div class="op-section">
        <div class="op-title">${kwi(OUTPOST_ICONS[tile.outpost.terrain] || 'tent')} ${cfg?.name || 'Outpost'} <span class="op-level">Lv ${lvl}/${mine?.max_level || 3}</span> <button type="button" class="kw-help-q" aria-label="How this works" title="How this works" onclick="KWHelp.open('outposts')">?</button></div>
        <button type="button" class="action-btn op-manage" data-kwop="manage" data-id="${tile.outpost.id}">${kwi('tent')} Manage outpost — buildings, crew, store</button>
        <div class="op-chips">${_yieldChips(mine?.yields || cfg?.yields)}${_oreChips(mine?.ores || cfg?.ores)}<span class="op-chip op-chip-minus">${kwi('food')} −${mine?.upkeep_food_per_hr ?? st?.upkeep_food_per_hr ?? 1}/hr upkeep</span></div>
        ${(mine?.notes || []).filter(n => n.key !== 'worker').map(n => `<div class="op-note op-note-warn">${n.key === 'unfed' ? kwi('leaffall') : kwi('fire')} ${n.label}</div>`).join('')}
        ${_outpostRaidHtml(mine)}
        ${window.KWOutposts && mine ? KWOutposts.storeHtml(mine) + KWOutposts.haulHtml(mine) : ''}
        ${_outpostDefenceHtml(mine)}
        ${_outpostWorkerHtml(mine)}
        ${_outpostUpgradeHtml(mine)}
        <button class="action-btn op-dismantle" data-op-dismantle="${tile.outpost.id}" data-q="${tile.q}" data-r="${tile.r}">Dismantle outpost</button>
        <div class="op-reason" data-op-reason style="display:none"></div>
      </div>`;
  }

  // Someone else's outpost / claim — informational only
  if (tile.outpost) {
    // A clanmate's outpost: help carry its goods home (js/outposts.js).
    if (tile.outpost.clanmate && window.KWOutposts) return KWOutposts.helpHtml(tile);
    return `<div class="op-section"><div class="op-note">${kwi('tent')} ${escHtml(tile.outpost.owner)}'s outpost stands here.</div></div>`;
  }
  if (tile.claim_owner) {
    return `<div class="op-section"><div class="op-note">This tile is claimed by ${escHtml(tile.claim_owner)}.</div></div>`;
  }

  // Buildable? Needs status + a placed settlement.
  const home = gameData?.settlement;
  if (!home || home.tile_q == null) return '';

  const st = _outpostStatus;
  if (!st) {
    // Kick the fetch and show a quiet placeholder; the fetch re-renders.
    _refreshOutpostStatus(tile);
    return `<div class="op-section"><div class="op-note">Surveying the land…</div></div>`;
  }

  const cfg = st.config?.[tile.terrain];
  if (!cfg) return ''; // unknown terrain (shouldn't happen)

  const d = _hexDistWrappedClient(home.tile_q, home.tile_r, tile.q, tile.r);
  const have = _liveResources();
  const affordable = Object.entries(st.cost || {}).every(([res, v]) => (have[res] ?? 0) >= v);

  let disabled = '';
  let reason = '';
  if (d > st.range) {
    disabled = 'disabled';
    reason = `Too far from your settlement (needs ≤ ${st.range}, this is ${d}).`;
  } else if (st.used >= st.cap) {
    disabled = 'disabled';
    reason = `Your ${st.tier} can support ${st.cap} outpost${st.cap === 1 ? '' : 's'}. Grow your settlement tier to found more.`;
  } else if (!affordable) {
    disabled = 'disabled';
    reason = 'Not enough resources.';
  }

  return `
    <div class="op-section">
      <div class="op-title">${kwi(OUTPOST_ICONS[tile.terrain] || 'tent')} ${cfg.name} <button type="button" class="kw-help-q" aria-label="How this works" title="How this works" onclick="KWHelp.open('outposts')">?</button></div>
      <div class="op-chips">${_yieldChips(cfg.yields)}${_oreChips(cfg.ores)}<span class="op-chip op-chip-minus">${kwi('food')} −${st.upkeep_food_per_hr}/hr upkeep</span></div>
      <div class="op-cost-label">Cost</div>
      <div class="op-chips">${_costChips(st.cost, have)}</div>
      <button class="action-btn op-build" data-op-build="1" data-q="${tile.q}" data-r="${tile.r}" ${disabled}>Found ${cfg.name}</button>
      <div class="op-cap-note">${st.used}/${st.cap} outposts · range ${st.range}</div>
      <div class="op-reason" data-op-reason ${reason ? '' : 'style="display:none"'}>${reason}</div>
    </div>`;
}

// The next level for one of my outposts (GET /api/game/outposts `next`):
// what it adds, what it costs, and why it can't be done yet.
function _outpostUpgradeHtml(o) {
  if (!o) return '';
  const n = o.next;
  if (!n) return `<div class="op-cap-note">At its highest level.</div>`;
  const have = _liveResources();
  const affordable = Object.entries(n.cost || {}).every(([res, v]) => (have[res] ?? 0) >= v);
  const reason = !n.tierMet ? `Level ${n.level} needs a ${n.tier.charAt(0).toUpperCase() + n.tier.slice(1)}.` : !affordable ? 'Not enough resources.' : '';
  return `
        <div class="op-cost-label">Level ${n.level}</div>
        <div class="op-chips">${_yieldChips(n.yields)}${_oreChips(n.ores)}<span class="op-chip op-chip-minus">${kwi('food')} −${n.upkeep_food_per_hr}/hr upkeep</span></div>
        <div class="op-chips">${_costChips(n.cost, have)}</div>
        <button class="action-btn op-upgrade" data-op-upgrade="${o.id}" ${reason ? 'disabled' : ''}>Upgrade to Lv ${n.level}</button>
        ${reason ? `<div class="op-reason">${reason}</div>` : ''}`;
}
const _opRefreshedFor = new Set();

// A Withered raid on its way to this outpost (settlement.raid, js/raids.js).
function _outpostRaidHtml(mine) {
  const r = gameData?.settlement?.raid;
  if (!mine || !r || r.outpost_id !== mine.id || r.resolved_at) return '';
  const left = window.KWRaids ? KWRaids._left(r.arrives_at) : '';
  return `<div class="op-note op-note-warn op-raid" onclick="KWRaids.openSheet()" role="button">${kwi('fire')} Raiders from ${r.from} will strike here in ${left}. Raise its fort and garrison it — tap for details.</div>`;
}

// The worker row: who works here (and bring them home), or post someone.
// A worker adds +25%, or +50% when their class knows the land.
const OP_CLASS_LABELS = { farmer: 'Farmer', woodcutter: 'Woodcutter', miner: 'Miner', fisher: 'Fisher', forager: 'Forager', scout: 'Scout' };
function _opFreeCitizens() {
  const list = (typeof citizensData !== 'undefined' && Array.isArray(citizensData)) ? citizensData : [];
  return list.filter(c => (c.life_stage || 'adult') === 'adult' && !c.expedition && !c.active_quest && !c.trade && !c.outpost && !c.haul && !c.dungeon);   // c.dungeon: in a dungeon, or walking to or from one
}
// The Outposts tab shares the last GET /api/game/outposts (js/outposts.js).
function _setOutpostStatus(d) { _outpostStatus = d; }
function _outpostWorkerHtml(mine) {
  if (!mine) return '';
  const st = _outpostStatus || {};
  const wb = st.worker_bonus || { base: 0.25, fit: 0.5, fit_class: {} };
  const fitKey = (wb.fit_class || {})[mine.terrain];
  const fitLabel = OP_CLASS_LABELS[fitKey] || null;
  const workers = mine.workers || (mine.worker ? [mine.worker] : []);
  const slots = mine.worker_slots || 1;
  const rows = workers.map(w => `<div class="op-crew-row"><span>${w.arriving ? kwi('walk') : kwi('spade')} <b>${w.name}</b> ${w.arriving ? `<span class="op-arriving">on the way · <span data-kwop-end="${w.arrives_at}">${window.KWOutposts ? KWOutposts.fmtLeft(w.arrives_at) : ''}</span></span>` : `+${Math.round((w.fit ? wb.fit : wb.base) * 100)}%${w.fit ? ' ' + kwi('star') : ''}`}</span>`
    + `<button class="action-btn op-worker-btn" data-op-unassign="${mine.id}" data-cid="${w.id}">Home</button></div>`).join('');
  const free = _opFreeCitizens();
  const sorted = free.slice().sort((a, b) => (b.role === fitKey) - (a.role === fitKey) || String(a.name).localeCompare(String(b.name)));
  const opts = sorted.map(c => `<option value="${c.id}">${c.name}${c.role === fitKey ? ' (best fit)' : ''}</option>`).join('');
  const pick = workers.length >= slots ? ''
    : sorted.length
      ? `<div class="op-worker-pick"><select class="op-worker-select" data-op-worker-select="${mine.id}"><option value="">— Choose a citizen —</option>${opts}</select>`
        + `<button class="action-btn op-worker-btn" data-op-assign="${mine.id}" data-post="worker">Post</button></div>`
      : `<div class="op-worker-hint op-worker-none">${(typeof citizensData !== 'undefined' && citizensData.length) ? 'Everyone is busy right now.' : 'Calling the townsfolk…'}</div>`;
  return `<div class="op-worker${workers.length ? '' : ' op-worker-empty'}">`
    + `<div class="op-crew-head">${kwi('spade')} Workers <span>${workers.length}/${slots}</span></div>`
    + (workers.length ? rows : `<div class="op-worker-hint">No one works here. A worker adds +${Math.round(wb.base * 100)}%${fitLabel ? ` (+${Math.round(wb.fit * 100)}% for a ${fitLabel} ${kwi('star')})` : ''}.</div>`)
    + pick + `</div>`;
}
// Defence: the fort (and its next level), the garrison (Guards and Archers),
// and the total — red "Undefended" when there's nothing.
const OP_FORT_ICON = { 1: kwi('timber'), 2: kwi('tower'), 3: kwi('tower') };
function _outpostDefenceHtml(mine) {
  if (!mine || !mine.fort) return '';
  const f = mine.fort, d = mine.defence || { own: 0 };
  const garrison = mine.garrison || [];
  const head = d.own > 0
    ? `<div class="op-crew-head">${kwi('clan')} Defence <b class="op-def-total">${d.own}</b></div>`
    : `<div class="op-crew-head">${kwi('clan')} Defence <b class="op-def-total op-undefended">Undefended</b></div>`;
  const fortLine = f.level
    ? `<div class="op-fort">${OP_FORT_ICON[f.level] || kwi('clan')} <b>${f.name}</b> +${f.defence} · holds ${f.slots}</div>`
    : `<div class="op-worker-hint">No fort. Raiders walk straight in.</div>`;
  let up = '';
  if (f.next) {
    const n = f.next;
    up = n.researchMet
      ? `<div class="op-fort-next"><div class="op-chips">${_costChips(n.cost, _liveResources())}</div><button class="action-btn op-worker-btn" data-op-fortify="${mine.id}" ${_opAffordable(n.cost) ? '' : 'disabled'}>${f.level ? 'Raise' : 'Build'} a ${n.name} (+${n.defence})</button></div>`
      : `<div class="op-worker-hint">${kwi('lock')} A ${n.name} needs ${n.research}.</div>`;
  }
  const rows = garrison.map(g => `<div class="op-crew-row"><span>${g.arriving ? kwi('walk') : g.role === 'archer' ? kwi('bow') : kwi('clan')} <b>${g.name}</b> ${g.arriving ? `<span class="op-arriving">on the way · <span data-kwop-end="${g.arrives_at}">${window.KWOutposts ? KWOutposts.fmtLeft(g.arrives_at) : ''}</span></span>` : `+${8 + (g.class_level || 1)}`}</span>`
    + `<button class="action-btn op-worker-btn" data-op-unassign="${mine.id}" data-cid="${g.id}">Home</button></div>`).join('');
  const guards = _opFreeCitizens().filter(c => c.role === 'soldier' || c.role === 'archer');
  const pick = f.slots && garrison.length < f.slots
    ? (guards.length
      ? `<div class="op-worker-pick"><select class="op-worker-select" data-op-garrison-select="${mine.id}"><option value="">— Choose a Guard or Archer —</option>${guards.map(c => `<option value="${c.id}">${c.name} (${c.role === 'archer' ? 'Archer' : 'Guard'})</option>`).join('')}</select>`
        + `<button class="action-btn op-worker-btn" data-op-assign="${mine.id}" data-post="garrison">Garrison</button></div>`
      : `<div class="op-worker-hint">No Guards or Archers free to stand here.</div>`)
    : '';
  return `<div class="op-worker op-defence">${head}${fortLine}${up}${f.slots ? `<div class="op-crew-head op-sub">Garrison <span>${garrison.length}/${f.slots}</span></div>` : ''}${rows}${pick}</div>`;
}
function _opAffordable(cost) {
  const have = _liveResources();
  return Object.entries(cost || {}).every(([r, v]) => (have[r] ?? 0) >= v);
}
async function _fortifyOutpost(btn, tile) {
  const id = Number(btn.dataset.opFortify);
  btn.disabled = true;
  try {
    const res = await apiFetch(`/api/game/outposts/${id}/fortify`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok || !data.ok) { btn.disabled = false; _opShowReason(btn, data.error || 'That didn\'t work.'); return; }
    _applyOutpostResponse(data);
    if (_outpostStatus?.outposts) _outpostStatus.outposts = _outpostStatus.outposts.map(o => (o.id === id ? data.outpost : o));
    if (typeof showToastNotification === 'function') showToastNotification(`🛡️ ${data.outpost.name} now has a ${data.outpost.fort.name} (+${data.outpost.fort.defence}).`, 'outpost');
    selectWorldTile(tile);
  } catch (e) { btn.disabled = false; _opShowReason(btn, 'Connection hiccup — try again.'); }
}
async function _assignOutpostWorker(btn, tile, unassign) {
  const id = Number(btn.dataset.opAssign || btn.dataset.opUnassign);
  const post = btn.dataset.post === 'garrison' ? 'garrison' : 'worker';
  let body;
  if (!unassign) {
    const sel = btn.closest('.op-worker-pick')?.querySelector('select');
    const cid = Number(sel && sel.value);
    if (!cid) { _opShowReason(btn, post === 'garrison' ? 'Choose a Guard or Archer.' : 'Choose who should go.'); return; }
    body = JSON.stringify({ citizen_id: cid, post });
  } else {
    body = JSON.stringify(btn.dataset.cid ? { citizen_id: Number(btn.dataset.cid) } : {});
  }
  btn.disabled = true;
  try {
    const res = await apiFetch(`/api/game/outposts/${id}/${unassign ? 'unassign' : 'assign'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    const data = await res.json();
    if (!res.ok || !data.ok) { btn.disabled = false; _opShowReason(btn, data.error || 'That didn\'t work.'); return; }
    _applyOutpostResponse(data);
    if (_outpostStatus?.outposts) _outpostStatus.outposts = _outpostStatus.outposts.map(o => (o.id === id ? data.outpost : o));
    if (typeof loadCitizens === 'function') await loadCitizens();
    if (typeof showToastNotification === 'function') showToastNotification(unassign ? `🏠 They head home from ${data.outpost.name}.` : post === 'garrison' ? `🛡️ A defender takes their post at ${data.outpost.name}.` : `👷 A worker sets out for ${data.outpost.name}.`, 'outpost');
    selectWorldTile(tile);
  } catch (e) {
    btn.disabled = false;
    _opShowReason(btn, 'Connection hiccup — try again.');
  }
}
let _opCitizensAsked = false;

async function _upgradeOutpost(btn, tile) {
  btn.disabled = true;
  try {
    const id = Number(btn.dataset.opUpgrade);
    const res = await apiFetch(`/api/game/outposts/${id}/upgrade`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      btn.disabled = false;
      _opShowReason(btn, data.error || 'Failed to upgrade.');
      return;
    }
    _applyOutpostResponse(data);
    if (_outpostStatus?.outposts) _outpostStatus.outposts = _outpostStatus.outposts.map(o => (o.id === id ? data.outpost : o));
    const t = worldMapData?.tiles?.find(x => x.q === tile.q && x.r === tile.r);
    if (t?.outpost) t.outpost.level = data.outpost.level;
    if (tile.outpost) tile.outpost.level = data.outpost.level;
    if (typeof showToastNotification === 'function') showToastNotification(`⛺ ${data.outpost.name} is now level ${data.outpost.level}.`, 'outpost');
    selectWorldTile(tile);
  } catch (e) {
    btn.disabled = false;
    _opShowReason(btn, 'Connection hiccup — try again.');
  }
}

function _wireOutpostSection(body, tile) {
  const buildBtn = body.querySelector('[data-op-build]');
  if (buildBtn) {
    buildBtn.addEventListener('click', () => _foundOutpostHere(buildBtn, tile));
  }
  const upBtn = body.querySelector('[data-op-upgrade]');
  if (upBtn) upBtn.addEventListener('click', () => _upgradeOutpost(upBtn, tile));
  const disBtn = body.querySelector('[data-op-dismantle]');
  if (disBtn) {
    disBtn.addEventListener('click', () => _dismantleOutpost(disBtn, tile));
  }
  body.querySelectorAll('[data-op-assign]').forEach(b => b.addEventListener('click', () => _assignOutpostWorker(b, tile, false)));
  body.querySelectorAll('[data-op-unassign]').forEach(b => b.addEventListener('click', () => _assignOutpostWorker(b, tile, true)));
  const campBtn = body.querySelector('[data-camp-assault]');
  if (campBtn) campBtn.addEventListener('click', () => _assaultCamp(campBtn, tile));
  if (tile.dungeon && window.KWDungeon && KWDungeon.wireTile) KWDungeon.wireTile(body, tile);
  if (body.querySelector('.op-camp .op-worker-none') && !_opCitizensAsked && typeof loadCitizens === 'function') {
    _opCitizensAsked = true;
    loadCitizens().then(() => { if ((typeof citizensData !== 'undefined') && citizensData.length) selectWorldTile(tile); });
  }
  const fortBtn = body.querySelector('[data-op-fortify]');
  if (fortBtn) fortBtn.addEventListener('click', () => _fortifyOutpost(fortBtn, tile));
  // The citizen list feeds the worker picker; fetch it once if it's empty.
  if (body.querySelector('.op-worker-none') && !_opCitizensAsked && typeof loadCitizens === 'function') {
    _opCitizensAsked = true;
    loadCitizens().then(() => { if ((typeof citizensData !== 'undefined') && citizensData.length) selectWorldTile(tile); });
  }
}

// Apply a build/dismantle response to local state. Crucial spend-sync note:
// updateTopbarDisplay only syncs tickResources UPWARD from gameData (the
// one-time-award path), so a spend would never propagate — restart the tick
// from the server's fresh resources + rates instead, which also resets the
// floater baseline so no spurious "−120" flashes.
function _applyOutpostResponse(data) {
  if (data.resources && gameData?.settlement) {
    gameData.settlement.resources = { ...data.resources };
  }
  if (data.rates && gameData?.settlement) {
    gameData.settlement.rates = { ...data.rates };
  }
  if (data.resources && data.rates && typeof startResourceTick === 'function') {
    startResourceTick(data.resources, data.rates);
  }
  if (typeof invalidateResourceBreakdown === 'function') invalidateResourceBreakdown();
  if (typeof updateTopbarDisplay === 'function') updateTopbarDisplay();
}

function _opShowReason(btn, msg) {
  const box = btn.closest('.op-section')?.querySelector('[data-op-reason]');
  if (box) { box.textContent = msg; box.style.display = 'block'; }
}

async function _foundOutpostHere(btn, tile) {
  btn.disabled = true;
  try {
    const res = await apiFetch('/api/game/outposts/build', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: tile.q, r: tile.r }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      btn.disabled = false;
      _opShowReason(btn, data.error || 'Failed to found outpost.');
      return;
    }

    _applyOutpostResponse(data);
    if (_outpostStatus) { _outpostStatus.used = data.used; }

    // Patch the cached world tile so the map + panel update without a refetch
    if (worldMapData?.tiles) {
      const t = worldMapData.tiles.find(x => x.q === tile.q && x.r === tile.r);
      if (t) {
        t.outpost = { id: data.outpost.id, terrain: data.outpost.terrain, level: data.outpost.level, mine: true, owner: gameData?.settlement?.name || '' };
        t.claimed_by_me = true;
        t.claim_owner = null;
        tile.outpost = t.outpost;
        tile.claimed_by_me = true;
      }
    }
    if (typeof _doRenderCanvas === 'function') _doRenderCanvas();
    selectWorldTile(tile); // re-render panel into the "your outpost" state
  } catch (e) {
    btn.disabled = false;
    _opShowReason(btn, 'Connection hiccup — try again.');
  }
}

async function _dismantleOutpost(btn, tile) {
  const mine = (_outpostStatus?.outposts || []).find(o => String(o.id) === String(btn.dataset.opDismantle));
  const back = mine?.refund ? _resWords(mine.refund) : '';
  if (!await KWDialog.confirm({ title: 'Dismantle this outpost?', message: (back ? `About half of what it cost comes back: ${back}.` : 'Its crew comes home.') + (mine && mine.store && Object.keys(mine.store.items || {}).length ? ' Its crew carry its store home too.' : ''), ok: 'Dismantle', danger: true })) return;
  btn.disabled = true;
  try {
    const id = btn.dataset.opDismantle;
    const res = await apiFetch(`/api/game/outposts/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      btn.disabled = false;
      _opShowReason(btn, data.error || 'Failed to dismantle.');
      return;
    }
    _applyOutpostResponse(data);
    if (_outpostStatus) { _outpostStatus.used = data.used; }
    if (data.refund && Object.keys(data.refund).length && typeof showToastNotification === 'function') {
      showToastNotification('⛺ Outpost dismantled — recovered ' + _resWords(data.refund) + '.', 'outpost');
    }
    if (worldMapData?.tiles) {
      const t = worldMapData.tiles.find(x => x.q === tile.q && x.r === tile.r);
      if (t) { t.outpost = null; t.claimed_by_me = false; tile.outpost = null; tile.claimed_by_me = false; }
    }
    if (typeof _doRenderCanvas === 'function') _doRenderCanvas();
    selectWorldTile(tile);
  } catch (e) {
    btn.disabled = false;
    _opShowReason(btn, 'Connection hiccup — try again.');
  }
}

function selectWorldTile(tile) {
  _selectWorldTileImpl(tile);
  // The outpost window (js/outposts.js) redraws from the same status.
  if (window.KWOutposts) KWOutposts.refreshModal();
  // Append dev terrain editor to whatever the impl just rendered. Lives
  // outside the branched logic so it's visible on every tile (player,
  // NPC, unoccupied) without having to inject it in three places.
  const body = document.getElementById('panel-body');
  if (body && tile && Number.isFinite(tile.q) && Number.isFinite(tile.r)) {
    body.insertAdjacentHTML('beforeend', _devTileEditorHtml(tile));
  }
}

// The festival buff, in your settlement's status list (the map shows the
// fireworks; there is no banner).
function _festivalStatusRow() {
  const f = gameData?.settlement?.town?.festival;
  if (!f || !f.active) return '';
  const left = window.KWTown && KWTown.left ? KWTown.left(f.until) : '';
  return '<div class="sett-status-row sett-status-clickable sett-festival-row" onclick="KWTown.open(\'festival\')" title="Your town is celebrating">'
    + '<span class="sett-status-icon">' + kwi('cheer') + '</span><span class="sett-status-label">Festival</span>'
    + '<span class="sett-status-val">+' + f.happiness + ' happiness, +' + Math.round(f.production * 100) + '% production' + (left ? ' · ' + left + ' left' : '') + '</span></div>';
}

// ── Settlement panel: buttons that need a building ──────────────────────
// Without the building the button is greyed, padlocked and just says
// "Locked" — what it opens stays a mystery until it's built.
const TIER_ORDER_CLIENT = ['camp', 'village', 'town', 'city'];
const CRAFT_STATIONS = ['smithy', 'workshop', 'jeweller', 'smelter'];
function _hasBuilding(type) {
  // 'craft:any' — any crafting station (Crafting).
  if (type === 'craft:any') return CRAFT_STATIONS.some(t => _hasBuilding(t));
  // 'tier:city' — a settlement tier rather than a building (Wonders).
  if (String(type).startsWith('tier:')) {
    const need = TIER_ORDER_CLIENT.indexOf(type.slice(5));
    return TIER_ORDER_CLIENT.indexOf((gameData?.settlement?.tier) || 'camp') >= need;
  }
  if (typeof buildingsData !== 'undefined' && Array.isArray(buildingsData) && buildingsData.length) {
    const b = buildingsData.find(x => x.id === type);
    if (b) return (b.currentLevel || 0) > 0;
  }
  return (gameData?.buildings || []).some(b => b.type === type && (b.level || 0) > 0);
}
function _gatedAction(type, icon, label, onclick) {
  return _hasBuilding(type)
    ? '<button class="sett-action" data-sett-gate="' + type + '" data-icon="' + icon + '" data-label="' + label + '" data-onclick="' + onclick + '" onclick="' + onclick + '">' + kwi(icon) + ' ' + label + '</button>'
    : '<button class="sett-action locked" data-sett-gate="' + type + '" data-icon="' + icon + '" data-label="' + label + '" data-onclick="' + onclick + '" disabled aria-disabled="true" title="Locked">' + kwi('lock') + ' Locked</button>';
}
// Crafting from the settlement panel: the first station the town has.
function openCraftingAny() {
  const t = CRAFT_STATIONS.find(x => _hasBuilding(x));
  if (t && typeof openCrafting === 'function') openCrafting(t);
}
window.openCraftingAny = openCraftingAny;
// After building something, unlock its button in place (no re-render needed).
function refreshSettlementActions() {
  document.querySelectorAll('[data-sett-gate]').forEach(el => {
    const open = _hasBuilding(el.dataset.settGate);
    el.classList.toggle('locked', !open);
    el.disabled = !open;
    el.title = open ? '' : 'Locked';
    el.innerHTML = open ? kwi(el.dataset.icon) + ' ' + escHtml(el.dataset.label) : kwi('lock') + ' Locked';
    el.setAttribute('onclick', open ? el.dataset.onclick : '');
  });
}
window.refreshSettlementActions = refreshSettlementActions;

// "3 dungeon trophies": first clears of dungeons on the map (the server's lib/dungeon_trophies.js). Nothing for none.
function _trophyTag(s) {
  const n = Number(s && s.trophies) || 0;
  return n > 0 ? '<span class="sett-tag sett-tag-trophy" title="Won by being the first town to clear a dungeon">' + kwi('rankings') + ' ' + n + ' dungeon ' + (n === 1 ? 'trophy' : 'trophies') + '</span>' : '';
}
function _selectWorldTileImpl(tile) {
  window._lastSelectedTile = tile;
  const title = document.getElementById('panel-title');
  const sub   = document.getElementById('panel-sub');
  const body  = document.getElementById('panel-body');
  if (!title || !sub || !body || !tile) return;

  if (!tile.settlement) {
    // ── No settlement — terrain info ──────────────────────────────────────
    // For river tiles, use neighbor count to distinguish River / Lake / Great Lake.
    let label = TERRAIN_LABELS[tile.terrain] || tile.terrain;
    if (tile.terrain === 'river' && worldMapData?.tiles) {
      const HEX_NB = [[+1,0],[-1,0],[0,+1],[0,-1],[+1,-1],[-1,+1]];
      const W = HEX_MAP_W, H = HEX_MAP_H;
      const tm = {};
      worldMapData.tiles.forEach(t => { tm[`${t.q},${t.r}`] = t; });
      const countN = (q,r) => {
        let n = 0;
        for (const [dq,dr] of HEX_NB) {
          const nq = ((q+dq)%W+W)%W, nr = ((r+dr)%H+H)%H;
          if (tm[`${nq},${nr}`]?.terrain === 'river') n++;
        }
        return n;
      };
      const myN = countN(tile.q, tile.r);
      // Same lake-detection logic as the renderer
      let isLake = myN >= 4;
      if (!isLake && myN >= 3) {
        for (const [dq,dr] of HEX_NB) {
          const nq = ((tile.q+dq)%W+W)%W, nr = ((tile.r+dr)%H+H)%H;
          if (tm[`${nq},${nr}`]?.terrain === 'river' && countN(nq, nr) >= 4) { isLake = true; break; }
        }
      }
      // Count the lake size by flood-filling lake-tagged neighbours
      if (isLake) {
        const seen = new Set();
        const stack = [[tile.q, tile.r]];
        let size = 0;
        while (stack.length && size < 32) {
          const [q, r] = stack.pop();
          const k = `${q},${r}`;
          if (seen.has(k)) continue;
          if (tm[k]?.terrain !== 'river') continue;
          // Lake-ish if ≥3 river neighbours (loose check, fast enough)
          if (countN(q, r) < 3) continue;
          seen.add(k);
          size++;
          for (const [dq,dr] of HEX_NB) {
            stack.push([((q+dq)%W+W)%W, ((r+dr)%H+H)%H]);
          }
        }
        label = size >= 6 ? 'Great Lake' : 'Lake';
      } else if (myN === 0) {
        label = 'Pond';
      }
    }
    title.textContent = label;
    sub.textContent = `(${tile.q}, ${tile.r}) · ${
      tile.outpost?.mine ? 'Your outpost'
      : tile.outpost ? `${tile.outpost.owner}'s outpost`
      : tile.claimed_by_me ? 'Your claim'
      : tile.claim_owner ? `Claimed by ${tile.claim_owner}`
      : tile.clan_territory ? `${tile.clan_territory.name} territory`
      : 'Unoccupied'}`;
    body.innerHTML = `
      <div class="info-row"><span class="info-label">Terrain bonus</span><span class="info-val" style="font-size:11px;">${TERRAIN_BONUSES_DISPLAY[tile.terrain] || 'None'}</span></div>
      ${window.ClanUI && tile.clan_territory ? `<div class="info-row"><span class="info-label">Territory</span><span class="info-val" style="font-size:11px;">${window.ClanUI.territoryLineHtml(tile)}</span></div>` : ''}
      ${window.ClanUI ? window.ClanUI.claimButtonHtml(tile) : ''}
      <hr class="sdivider">
      ${_outpostSectionHtml(tile)}
    `;
    _wireOutpostSection(body, tile);
    return;
  }

  const s = tile.settlement;

  // ── NPC / Kingdom / Hostile settlements ──────────────────────────────────
  const sType2 = s.settlement_type || (s.is_kingdom ? 'kingdom' : s.disposition === 'hostile' ? 'hostile' : (s.npc_id ? 'npc' : 'player'));
  if (sType2 === 'kingdom' || sType2 === 'npc' || sType2 === 'hostile') {
    title.textContent = '';
    sub.innerHTML = '';
    if (document.getElementById('panel-title')) document.getElementById('panel-title').textContent = s.is_kingdom_annex ? 'Ironhaven' : s.name;
    // Inject npc ID for diplomacy lookups — stored on tile data
    s._npcId = s.npc_id || s._npcId;
    if (typeof renderDiplomacyPanel === 'function') {
      renderDiplomacyPanel(s, tile);
    } else {
      const typeLabel = s.settlement_type === 'kingdom' ? kwi('crown') + ' Great Kingdom'
        : s.settlement_type === 'hostile' ? kwi('skull') + ' Hostile'
        : kwi('bond') + ' NPC Village';
      sub.innerHTML = '<span style="font-size:11px">' + typeLabel + '</span>';
      body.innerHTML = '<div style="font-size:11px;color:rgba(192,221,151,.4)">' + (s.description || '') + '</div>';
    }
    return;
  }

  // ── Player settlement ─────────────────────────────────────────────────────
  title.textContent = s.name;
  sub.textContent   = s.username ? `@${s.username} · ${s.tier || 'village'}` : s.tier || 'village';

  if (s.isOwn) {
    const citizens = typeof citizensData !== 'undefined' ? citizensData : [];
    // Stages come from the server (lib/life.js: youth = child aged 7+, elder =
    // adult aged 60+). The dead are in citizensData too, so leave them out.
    const stageOf  = c => c.stage || (c.life_stage === 'deceased' ? 'deceased' : c.life_stage === 'child' ? 'child' : 'adult');
    const living   = citizens.filter(c => stageOf(c) !== 'deceased');
    const children = living.filter(c => stageOf(c) === 'child');
    const youths   = living.filter(c => stageOf(c) === 'youth');
    const elders   = living.filter(c => stageOf(c) === 'elder');
    // Working age: adults and elders (elders still work, at part strength).
    const adults   = living.filter(c => stageOf(c) === 'adult' || stageOf(c) === 'elder');
    const beds     = gameData && gameData.settlement && typeof gameData.settlement.beds === 'number' ? gameData.settlement.beds : null;
    // Count diplomatic envoys from _diploRelations cache (populated by diplomacy.js)
    const diploEnvoys = (typeof _diploEnvoyIds !== 'undefined' ? _diploEnvoyIds : new Set());
    const onMission = adults.filter(c => (typeof citizenAway === 'function' ? citizenAway(c) : (c.expedition || c.active_quest || (c.trade && c.trade.on_road) || diploEnvoys.has(c.id)))).length;
    const idle      = adults.filter(c => !c.expedition && !c.active_quest && !diploEnvoys.has(c.id) && (!c.role || c.role === 'idle')).length;

    // Attention pills — citizen states that may need the player's eye.
    // Render only when count > 0: absence is good news, zeros are noise.
    // unhoused/sick light up automatically once the server includes
    // housed / conditions on citizens.
    const unhoused = citizens.filter(c => c.housed === false).length;
    const sick     = citizens.filter(c => (c.conditions && c.conditions.length) || c.injured).length;
    const _pill = (label, n, cls) => n > 0
      ? '<button class="sett-pill ' + (cls||'') + '" onclick="switchTab(\'citizens\')" title="View citizens">' + label + ' <b>' + n + '</b></button>'
      : '';
    const pillsHtml = _pill('Idle', idle, idle > 3 ? 'sett-pill--warn' : '')
      + _pill('Away', onMission, '')
      + _pill('Unhoused', unhoused, 'sett-pill--alert')
      + _pill('Sick', sick, 'sett-pill--alert');
    const pillsRow = pillsHtml ? '<div class="sett-pills">' + pillsHtml + '</div>' : '';

    // Happiness
    const avgHappiness = adults.length
      ? Math.round(adults.reduce((sum, c) => sum + (c.life?.happiness ?? c.happiness ?? 70), 0) / adults.length)
      : 50;
    const happyColor = avgHappiness >= 70 ? '#8ecf7e' : avgHappiness >= 40 ? '#e8c76a' : '#e07a6a';
    const happyLabel = avgHappiness >= 70 ? 'Content' : avgHappiness >= 40 ? 'Unsettled' : 'Struggling';

    // Food supply trend from gameData rates
    const gd = typeof gameData !== 'undefined' ? gameData : {};
    const foodRate = gd.food_rate ?? 0;
    const foodColor = foodRate >= 0 ? '#8ecf7e' : '#e07a6a';
    const foodLabel = foodRate > 5 ? 'Plentiful' : foodRate >= 0 ? 'Stable' : foodRate > -5 ? 'Dwindling' : 'Critical';

    // Tags: settlement modifiers
    const tagHtml = '<div class="sett-tags">'
      + '<span class="sett-tag">' + (s.tier||'village').charAt(0).toUpperCase()+(s.tier||'village').slice(1) + '</span>'
      + '<span class="sett-tag">' + (s.species||'Mice').charAt(0).toUpperCase()+(s.species||'Mice').slice(1) + '</span>'
      + _trophyTag(s)
      + '</div>';

    body.innerHTML = _settlementTierCard(s.tier, s.name, true)
      // First steps live on Home's town card once the places are in (js/context.js).
      + (window.KWPlaces ? '' : '<div id="fs-slot">' + (window.KWFirstSteps ? KWFirstSteps.cardHtml() : '') + '</div>')
      + '<div class="sett-panel">'

      // Name + tags
      + tagHtml

      // Status section
      + '<div class="sett-divider"></div>'
      + '<div class="sett-section-label">Settlement Status</div>'
      + '<div class="sett-status-list">'
      + '<div class="sett-status-row sett-status-clickable" onclick="switchTab(\'citizens\');setTimeout(()=>sortCitizensByHappiness(),200)" title="Click to view citizens by happiness">' + '<span class="sett-status-icon">' + kwi('happy') + '</span><span class="sett-status-label">Happiness <span style=\"font-size:9px;opacity:.4\">▶</span></span>' + '<span class="sett-status-val" style="color:' + happyColor + '">' + avgHappiness + '% · ' + happyLabel + '</span></div>'
      + '<div class="sett-status-row"><span class="sett-status-icon">' + kwi('meal') + '</span><span class="sett-status-label">Food Supply</span><span class="sett-status-val" style="color:' + foodColor + '">' + foodLabel + '</span></div>'
      + _festivalStatusRow()
      + '</div>'

      // Population section
      + '<div class="sett-divider"></div>'
      + '<div class="sett-section-label">Population</div>'
      + '<div class="sett-stat-row">'
      + '<div class="sett-stat"><div class="sett-stat-val">' + children.length + '</div><div class="sett-stat-key">Children</div></div>'
      + '<div class="sett-stat"><div class="sett-stat-val">' + youths.length + '</div><div class="sett-stat-key">Youths</div></div>'
      + '<div class="sett-stat"><div class="sett-stat-val">' + (adults.length - elders.length) + '</div><div class="sett-stat-key">Adults</div></div>'
      + '<div class="sett-stat"><div class="sett-stat-val">' + elders.length + '</div><div class="sett-stat-key">Elders</div></div>'
      + '</div>'
      // The life proofs name this line with its old character, so the line keeps it and the icon is swapped in.
      + (beds != null ? ('<div class="sett-beds" title="Births need a free bed in town. Build Willow Huts for more.">🛏 Beds <b>' + living.length + '/' + beds + '</b></div>').replace('🛏', kwi('bed')) : '')
      + pillsRow

      // Actions — with hierarchy. With the five places each of these has a
      // place of its own (Home's chips, Families, The Land), so the grid goes.
      + (window.KWPlaces ? '</div>' : '<div class="sett-divider"></div>'
      + '<div class="sett-actions-grid">'
      + '<button class="sett-action" onclick="openSettlementView()">' + kwi('hammer') + ' Manage Settlement</button>'
      + '<button class="sett-action" onclick="(window.openPeople || openAllCitizens)()">' + kwi('people') + ' Manage Citizens</button>'
      + '<button class="sett-action" onclick="openTierUpgradeModal()">' + (TIER_EMOJI[s.tier]||kwi('tent')) + ' Upgrade</button>'
      + '<button class="sett-action" onclick="visitTavern()">' + kwi('tankard') + ' Tavern</button>'
      + '<button class="sett-action" onclick="visitFishingPost()">' + kwi('rod') + ' Fishing</button>'
      + _gatedAction('library', 'book', 'Research', 'openLibrary()')
      + _gatedAction('market', 'market', 'Market', 'openMarket()')
      + '<button class="sett-action" onclick="KWTown.open(\'festival\')">' + kwi('cheer') + ' Festival</button>'
      + _gatedAction('tier:city', 'wonder', 'Wonders', "KWTown.open('wonders')")
      + _gatedAction('craft:any', 'hammer', 'Crafting', 'openCraftingAny()')
      + '<button class="sett-action" onclick="KWJourneys.open()">' + kwi('events') + ' Journeys</button>'
      + '</div>'
      + '</div>');

    if (window.KWFirstSteps) KWFirstSteps.load();
    title.textContent = '';
    sub.innerHTML = '';

  } else {
    // ── Other player's settlement ──
    body.innerHTML = _settlementTierCard(s.tier, s.name, false)
      + '<div class="sett-panel">'
      + '<div class="sett-stat-row" style="margin-top:4px">'
      + '<div class="sett-stat"><div class="sett-stat-val" style="font-size:13px">' + escHtml(s.username||'—') + '</div><div class="sett-stat-key">Ruler</div></div>'
      + '<div class="sett-stat"><div class="sett-stat-val" style="font-size:13px">' + (s.tier||'village') + '</div><div class="sett-stat-key">Tier</div></div>'
      + '</div>'
      + (s.festival ? '<div class="sett-festival-note">' + kwi('cheer') + ' Holding a festival — fireworks over the town.</div>' : '')
      + (s.trophies ? '<div class="sett-tags" style="margin-top:8px">' + _trophyTag(s) + '</div>' : '')
      + '<div class="sett-actions" style="margin-top:10px">'
      + '<button class="sett-action-btn vp-trigger" data-username="' + escHtml(s.username||'') + '" data-species="' + escHtml(s.species||'') + '" data-name="' + escHtml(s.name||'') + '" data-tier="' + escHtml(s.tier||'village') + '" data-q="' + tile.q + '" data-r="' + tile.r + '" onclick="openProfileForUser(this.dataset.username,this.dataset.species,this.dataset.name,this.dataset.tier,this.dataset.q,this.dataset.r)">' + kwi('person') + ' View Profile</button>'
      // Market: towns that have discovered each other (or clanmates) can trade.
      + (s.can_trade && s.settlement_id && typeof openMarket === 'function'
        ? '<button class="sett-action-btn" data-sid="' + s.settlement_id + '" data-name="' + escHtml(s.name||'') + '" onclick="openMarket({seller:this.dataset.sid,sellerName:this.dataset.name})">' + kwi('market') + ' Trade</button>'
        : '')
      + '</div>'
      + (!s.can_trade && s.settlement_id
        ? '<div class="sett-trade-note">' + kwi('market') + ' You can trade once they have discovered your town too.</div>'
        : '')
      + '</div>';
    title.textContent = '';
    sub.innerHTML = '';
  }
}

function selectHomeTile2() {
  centreCamera();
  if (!worldMapData) return;
  const home = worldMapData.tiles.find(t => t.settlement && t.settlement.isOwn);
  if (home) selectWorldTile(home);
}

// ── Species modal data ──
const SPECIES_DATA = {
  mouse: {
    name: 'Mice', role: 'Economy & Growth',
    flavor: '"Prosper through trade and unity"',
    art: '/assets/mouse.png',
    stats: [['Food production',4],['Trade income',5],['Combat strength',2],['Build speed',3],['Population growth',5],['Stealth',2]],
    lore: 'Mice are the most numerous folk of the woodland realm. Gifted traders and tireless farmers, their settlements grow swiftly and their markets bustle with life. What they lack in brawn they make up for in numbers, cunning, and an unshakeable sense of community.'
  },
  badger: {
    name: 'Badgers', role: 'Defense & Infantry',
    flavor: '"Unyielding guardians of the realm"',
    art: '/assets/badger.png',
    stats: [['Food production',3],['Trade income',2],['Combat strength',5],['Build speed',4],['Population growth',3],['Stealth',1]],
    lore: 'Badgers are the ancient wardens of the deep forest. Slow to rouse but fearsome in battle, their warriors are among the hardest to fell in all the land. No creature invades a Badger stronghold twice.'
  },
  fox: {
    name: 'Foxes', role: 'Stealth & Raids',
    flavor: '"Cunning and swift in the shadows"',
    art: '/assets/fox.png',
    stats: [['Food production',3],['Trade income',4],['Combat strength',3],['Build speed',2],['Population growth',3],['Stealth',5]],
    lore: 'Foxes are the shadow-walkers of Kindlewood. Their scouts move unseen through enemy territory, their raiders strike without warning, and their spies turn the tide of wars before a single blade is drawn.'
  },
  otter: {
    name: 'Otters', role: 'Trade & Rivers',
    flavor: '"Masters of water and commerce"',
    art: '/assets/otter.png',
    stats: [['Food production',4],['Trade income',5],['Combat strength',3],['Build speed',3],['Population growth',3],['Stealth',3]],
    lore: 'Otters hold dominion over the rivers and waterways of the realm. Their trade fleets carry goods faster than any land route, and their river forts are nearly impossible to siege.'
  },
  hare: {
    name: 'Hares', role: 'Speed & Response',
    flavor: '"Fast to act, faster to strike"',
    art: '/assets/hare.png',
    stats: [['Food production',4],['Trade income',3],['Combat strength',4],['Build speed',4],['Population growth',4],['Stealth',3]],
    lore: 'Hares are the swiftest of the woodland peoples — in thought, in deed, and in battle. Their armies can mobilise faster than any other species, making them fearsome defenders and devastating raiders.'
  },
  mole: {
    name: 'Moles', role: 'Infrastructure',
    flavor: '"Builders beneath the earth"',
    art: '/assets/mole.png',
    stats: [['Food production',3],['Trade income',3],['Combat strength',3],['Build speed',5],['Population growth',3],['Stealth',4]],
    lore: 'Moles are the master engineers of Kindlewood. Their tunnels run beneath entire kingdoms, their mines yield the richest ore, and their buildings rise in half the time of any other species.'
  },
};

function openModal(species) {
  const d = SPECIES_DATA[species];
  if (!d) return;
  window._kwModalSpecies = species;   // remembered for the modal CTA (spec 20 §A7)
  document.getElementById('modal-art').src = d.art;
  document.getElementById('modal-name').textContent = d.name;
  document.getElementById('modal-role').textContent = d.role;
  document.getElementById('modal-flavor').textContent = d.flavor;
  document.getElementById('modal-stats').innerHTML = d.stats
    .map(([k, v]) => `<div class="modal-stat"><strong>${k}</strong><br><span class="kw-stars" role="img" aria-label="${v} out of 5">${kwi('star').repeat(v)}${kwi('star-o').repeat(5 - v)}</span></div>`).join('');
  document.getElementById('modal-lore').textContent = d.lore;
  document.getElementById('modal-backdrop').classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  document.getElementById('modal-backdrop').classList.remove('open');
  document.body.style.overflow = '';
}

// "Begin As This Species" in the species modal — carry the choice through
// to registration / Arrival (spec 20 §A7 / §D7).
function beginAsThisSpecies() {
  const sp = window._kwModalSpecies;
  if (sp) {
    window.KW_PENDING_SPECIES = sp;
    try { sessionStorage.setItem('kw_pending_species', sp); } catch (e) {}
  }
  closeModal();
  showScreen('register');
}

document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });


// ── Map flanking guard art ──
// Add more filenames to each array as you upload more assets
const GUARD_LEFT  = ['foxleft.png'];   // face right → placed on LEFT side
const GUARD_RIGHT = ['mouseright.png']; // face left → placed on RIGHT side

let _guardRotateTimer = null;

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function initGuardArt() {
  setGuardArt();
  // Rotate to a new random pair every 3 minutes for variety
  if (_guardRotateTimer) clearInterval(_guardRotateTimer);
  _guardRotateTimer = setInterval(cycleGuardArt, 3 * 60 * 1000);
}

function showGuard(el, src) {
  el.style.transition = 'none';
  el.style.opacity = '0';
  el.onerror = () => console.warn('Guard art not found:', src);
  el.onload = () => {
    el.style.transition = 'opacity 1.4s ease';
    el.style.opacity = '0.7';
  };
  el.src = src;
  // Fallback for cached images where onload may not fire
  if (el.complete && el.naturalWidth) {
    el.style.transition = 'opacity 1.4s ease';
    el.style.opacity = '0.7';
  }
}

function setGuardArt(leftFile, rightFile) {
  const leftEl  = document.getElementById('map-decor-left');
  const rightEl = document.getElementById('map-decor-right');
  if (!leftEl || !rightEl) return;

  const lf = leftFile  || pickRandom(GUARD_LEFT);
  const rf = rightFile || pickRandom(GUARD_RIGHT);
  const base = '/assets/';  // assets are on the frontend domain, not the API

  showGuard(leftEl,  base + lf);
  showGuard(rightEl, base + rf);
}

function cycleGuardArt() {
  const leftEl  = document.getElementById('map-decor-left');
  const rightEl = document.getElementById('map-decor-right');
  const base = '/assets/';  // assets are on the frontend domain, not the API

  let newLeft  = pickRandom(GUARD_LEFT);
  let newRight = pickRandom(GUARD_RIGHT);

  if (GUARD_LEFT.length > 1) {
    const cur = leftEl?.src.split('/assets/').pop();
    while (newLeft === cur) newLeft = pickRandom(GUARD_LEFT);
  }
  if (GUARD_RIGHT.length > 1) {
    const cur = rightEl?.src.split('/assets/').pop();
    while (newRight === cur) newRight = pickRandom(GUARD_RIGHT);
  }

  // Fade out then swap
  if (leftEl)  { leftEl.style.opacity  = '0'; }
  if (rightEl) { rightEl.style.opacity = '0'; }
  setTimeout(() => setGuardArt(newLeft, newRight), 1000);
}

setInterval(() => {
  fetch(API + '/health', { credentials: 'include' }).catch(() => {});
}, 14 * 60 * 1000);

kwWhenReady(async () => {
  const token = localStorage.getItem('kw_token');
  if (!token) return;
  try {
    const res = await apiFetchWaking('/api/auth/me', (n, of) => {
      window.__kwLoadingOwned = true;   // stop the file counter (index.html) overwriting this
      setLoadingProgress(Math.max(_lsPct(), 30), `The realm's server is waking up — this can take up to a minute (try ${n + 1} of ${of})…`);
    });
    if (res.ok) {
      try {
        const me = await res.json();
        window._authUser = { userId: me.userId, username: me.username, species: me.species };
      } catch (e) {}
      await loadGame();
    } else {
      if (res.status === 401) localStorage.removeItem('kw_token');
      hideLoadingScreen();   // the early loading screen (index.html): back to the welcome screen
    }
  } catch (e) {
    // Network error — keep the token, don't log the user out on a blip.
    console.error('DOMContentLoaded auth check failed:', e);
    hideLoadingScreen();
  }
}, window);

// ── Action bar ──
function actionScout() {
  // Highlight fog tiles as targets
  const btn = document.getElementById('action-scout');
  const isActive = btn?.classList.contains('active');
  document.querySelectorAll('.action-bar-btn').forEach(b => b.classList.remove('active'));
  if (!isActive) {
    btn?.classList.add('active');
    showBuildToast('Click any fog tile 🌫 to send a scout', 'success');
  }
}

// ── Community panel ──
// [icon, words] for each tab's title.
const COMM_TITLES = {
  news: ['quests', 'Realm News'],
  board: ['pin', 'Notice Board'],
  chat: ['chat', 'Chatroom'],
  realms: ['globe', 'All Realms'],
  market: ['market', 'Market'],
  messages: ['letter', 'Letters'],
  help: ['ask', 'Help'],
};


// ══════════════════════════════════════════════
//  NAV — MAP LINK
// ══════════════════════════════════════════════
function navGoMap() {
  // Close any open overlays
  closeCommunity();
  closeQuestsModal();
  const tavern = document.getElementById('tavern-overlay');
  const fishing = document.getElementById('fishing-overlay');
  if (tavern) tavern.style.display = 'none';
  if (fishing) fishing.style.display = 'none';
  // Return to map tab
  switchTab('map');
}

// ══════════════════════════════════════════════
//  QUESTS MODAL — active quest tracker
// ══════════════════════════════════════════════
function openQuestsModal() {
  const modal = document.getElementById('quests-modal');
  if (!modal) return;
  modal.style.display = 'flex';
  _renderQuestsModal();
}

function closeQuestsModal() {
  const modal = document.getElementById('quests-modal');
  if (modal) modal.style.display = 'none';
}


async function _qmCollect(btn) {
  const runId = btn?.dataset?.id;
  if (!runId) return;
  btn.textContent = '…';
  btn.disabled = true;
  try {
    const res = await apiFetch('/api/quests/collect/' + runId, { method: 'POST' });
    if (!res.ok) {
      // Surface the actual error. Previously a 400 here would just trigger
      // a silent re-render against stale _questData, leaving the Collect
      // button visible — so the player would click again and get the same
      // 400, repeatedly, with no feedback.
      let detail = res.status + '';
      try { const j = await res.json(); if (j?.error) detail = j.error; } catch(e) {}
      console.error('[_qmCollect] collect failed for run', runId, '→', detail);
      if (typeof showToastNotification === 'function') {
        showToastNotification('⚠️ ' + detail, 'quest_error');
      }
      // Force a server resync. A 400 here almost always means our cached
      // _questData disagrees with the server (we think it's collectible,
      // server thinks it's still in progress or already collected). Pulling
      // fresh state re-renders with whatever the server actually has, so
      // the player isn't stuck looping on a phantom button.
      if (typeof refreshActiveQuests === 'function') {
        try { await refreshActiveQuests(); } catch(e) {}
      }
      return; // skip the cached re-render below — refresh already re-rendered
    }
    // Success path: parse the response so we can update the wealth display.
    try {
      const data = await res.json();
      if (data?.gold_awarded > 0) {
        if (gameData?.settlement?.resources) {
          gameData.settlement.resources.wealth += data.gold_awarded;
        }
        if (data.wealth_after != null && typeof tickResources !== 'undefined' && tickResources != null) {
          tickResources.wealth = data.wealth_after;
        } else if (typeof tickResources !== 'undefined' && tickResources != null) {
          tickResources.wealth = (tickResources.wealth || 0) + data.gold_awarded;
        }
        if (typeof updateTopbarDisplay === 'function') updateTopbarDisplay();
      }
    } catch(e) {}
    // Refresh from server rather than just re-rendering from cache — the
    // server flipped status to 'collected' and the row should disappear
    // from /api/quests results entirely.
    if (typeof refreshActiveQuests === 'function') {
      try { await refreshActiveQuests(); } catch(e) {}
    } else {
      await _renderQuestsModal();
    }
  } catch(e) {
    console.error('[_qmCollect] network error', e);
    if (typeof showToastNotification === 'function') {
      showToastNotification('⚠️ Network error', 'quest_error');
    }
  }
}

async function _renderQuestsModal() {
  const body = document.getElementById('qm-body');
  if (!body) return;

  // We share _questData with quests.js (top-level let in that file → global
  // scope via script tags). When the modal is re-rendered because SSE pushed
  // a state change, refreshActiveQuests() has already fetched fresh data and
  // updated _questData. Re-fetching here would: (a) waste a request, and
  // (b) replace the rendered DOM with "Loading…" until the second fetch
  // completes — which is the flash the user reported. So: render straight
  // from _questData if it's populated; fetch only when we have nothing.
  let data;
  if (typeof _questData !== 'undefined' && _questData && Array.isArray(_questData.active)) {
    data = _questData;
  } else {
    body.innerHTML = '<div class="qm-loading">Loading…</div>';
    try {
      const res = await apiFetch('/api/quests');
      if (!res.ok) throw new Error('Failed');
      data = await res.json();
      // Cache for subsequent renders. Without this, opening the modal once
      // never populates _questData and we'd re-fetch every time.
      if (typeof window !== 'undefined') window._questData = data;
    } catch (e) {
      body.innerHTML = '<div class="qm-empty">Could not load quests.</div>';
      return;
    }
  }

  try {
    const active = (data.active || []).filter(q => q.status === 'active');
    const collectible = (data.active || []).filter(q => q.status === 'completed' || q.status === 'failed');

    if (!active.length && !collectible.length) {
      body.innerHTML = '<div class="qm-empty">No active quests right now.<br><span>Head to the Tavern to find work.</span></div>';
      return;
    }

    const formatTime = secs => {
      if (secs <= 0) return 'Done';
      if (secs < 60) return secs + 's';
      const m = Math.floor(secs / 60), s = secs % 60;
      return m + 'm ' + (s > 0 ? s + 's' : '');
    };

    const questCard = (q, ready) => {
      const def = q.quest_def || {};
      const isParty = q.quest_type === 'party' || (q.party_members && q.party_members.length > 1);
      const members = isParty
        ? (q.party_members || []).map(m => m.name).join(', ')
        : (q.citizen_name || 'Unknown');
      const remaining = Math.max(0, Math.ceil((new Date(q.completes_at) - Date.now()) / 1000));
      const total     = def.duration_s || 120;

      // Combat-pause state: when the server has paused the quest clock
      // waiting on a battle, neither the timer nor the progress bar should
      // advance. Freeze the bar at the % at trigger time.
      const isPaused = ['pending', 'in_progress'].includes(q.combat_status);
      let pct;
      if (isPaused && q.combat_clock_paused_at) {
        const start = new Date(q.started_at).getTime();
        const end = new Date(q.completes_at).getTime();
        const pausedAt = new Date(q.combat_clock_paused_at).getTime();
        const totalMs = end - start;
        pct = totalMs > 0
          ? Math.min(100, Math.max(0, Math.round(((pausedAt - start) / totalMs) * 100)))
          : 0;
      } else {
        const elapsed = total - remaining;
        pct = Math.min(100, Math.round((elapsed / total) * 100));
      }
      const barColor  = ready ? (q.status === 'completed' ? '#5ec45e' : '#e87a6a') : '#e8c76a';

      // Did this quest have a combat encounter that resolved? If so, the
      // player can review the after-action report.
      const hadCombat = q.combat_outcome === 'victory' || q.combat_outcome === 'defeat';

      let rightEl;
      if (ready) {
        // If this quest had combat, give the player a way to review the
        // after-action report. Otherwise the report data is buried and
        // they may collect without ever seeing what happened.
        const battleBtn = hadCombat
          ? '<button class="qm-report-btn" onclick="openBattleReport(' + q.id + ')">' + kwi('quests') + ' View Battle</button>'
          : '';
        if (q.status === 'completed') {
          rightEl = battleBtn + '<button class="qm-collect-btn" data-id="' + q.id + '" onclick="_qmCollect(this)">' + kwi('energy') + ' Collect</button>';
        } else {
          rightEl = battleBtn + '<button class="qm-collect-btn qm-dismiss-btn" data-id="' + q.id + '" onclick="_qmCollect(this)">' + kwi('close') + ' Dismiss</button>';
        }
      } else if (isPaused) {
        // Paused for combat. Show a clickable "Awaiting combat" tag that
        // links to the Battles modal so the player can engage directly.
        const label = kwi('battles') + (q.combat_status === 'in_progress' ? ' In battle' : ' Awaiting combat');
        rightEl = '<button class="qm-battle-link" onclick="openBattlesModal()">' + label + '</button>';
      } else {
        rightEl = '<span class="qm-quest-timer" id="qm-timer-' + q.id + '">' + formatTime(remaining) + '</span>';
      }

      return '<div class="qm-quest' + (ready ? ' qm-quest-ready' : '') + '">'
        + '<div class="qm-quest-top">'
        + '<span class="qm-quest-icon">' + (def.icon ? KWIcon.rich(def.icon) : kwi('quests')) + '</span>'
        + '<div class="qm-quest-info">'
        + '<div class="qm-quest-title">' + (def.title || q.quest_id) + '</div>'
        + '<div class="qm-quest-members">' + (isParty ? kwi('people') + ' ' : kwi('person') + ' ') + members + '</div>'
        + '</div>'
        + rightEl
        + '</div>'
        + '<div class="qm-quest-bar-wrap">'
        + '<div class="qm-quest-bar" id="qm-bar-' + q.id + '" style="width:' + (ready ? 100 : pct) + '%;background:' + barColor + '"></div>'
        + '</div>'
        + '</div>';
    };

    let html = '';
    if (collectible.length) {
      html += '<div class="qm-section">' + kwi('energy') + ' Ready to Collect — <a onclick="closeQuestsModal();openNoticeboard()" class="qm-link">Go to Tavern →</a></div>';
      html += collectible.map(q => questCard(q, true)).join('');
    }
    if (active.length) {
      html += '<div class="qm-section">' + kwi('hourglass') + ' In Progress</div>';
      html += active.map(q => questCard(q, false)).join('');
    }
    body.innerHTML = html;

    // Live-update timers + progress bars are driven by the unified loop in
    // quests.js (startGlobalQuestTimer). It scans the document for the
    // qm-timer-* / qm-bar-* elements this render produced and updates them
    // on its 1Hz tick. No per-modal interval needed.
    //
    // Defensive cleanup: if an older build left a _qmTimerInterval handle
    // on window, clear it so we don't have two loops fighting on the same
    // elements during an old-tab-stays-open hot deploy.
    if (window._qmTimerInterval) {
      clearInterval(window._qmTimerInterval);
      window._qmTimerInterval = null;
    }
  } catch(e) {
    body.innerHTML = '<div class="qm-empty">Could not load quests.</div>';
  }
}

function showCommunityTab(tab) {
  if (tab === 'market' && typeof openMarket === 'function') { openMarket(); return; }
  if (tab === 'messages' && window.KWMail) { KWMail.open(); return; }   // js/mail.js
  if (tab === 'help' && window.KWHelp) { KWHelp.open(); return; }       // js/help.js
  document.querySelectorAll('.comm-btn').forEach(b => b.classList.remove('active'));
  // The click can land on the button's icon or label — mark the button.
  const btn = window.event && window.event.target && window.event.target.closest
    ? window.event.target.closest('.comm-btn') : null;
  if (btn) btn.classList.add('active');
  document.getElementById('community-title').innerHTML = COMM_TITLES[tab] ? kwi(COMM_TITLES[tab][0]) + ' ' + COMM_TITLES[tab][1] : escHtml(tab);
  document.getElementById('community-modal').classList.add('open');
}

function closeCommunity() {
  document.getElementById('community-modal').classList.remove('open');
  document.querySelectorAll('.comm-btn').forEach(b => b.classList.remove('active'));
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeCommunity();
});

// ══════════════════════════════════════════════
//  TOAST NOTIFICATION SYSTEM
//  Tavern's Rest style — bottom-left stack
// ══════════════════════════════════════════════

// The drawn icon in front of each kind of toast (js/icons.js).
const EVENT_TOAST_ICONS = {
  quest_success: 'battles', quest_fail: 'skull', quest_return: 'bell', child_born: 'child',
  partnership: 'bond', bond_formed: 'bond', close_bond: 'heart',
  expedition_complete: 'map', harvest: 'leaf', default: 'quests',
};

// Toasts that arrive while the loading screen is up (village offers, market
// news, …) wait until the player presses Start playing, then play in turn.
const _heldToasts = [];
function _holdToast(fn, args) {
  if (!window.__kwHoldToasts) return false;
  _heldToasts.push([fn, Array.prototype.slice.call(args)]);
  return true;
}
function releaseHeldToasts() {
  if (!window.__kwHoldToasts) return;
  window.__kwHoldToasts = false;
  const list = _heldToasts.splice(0);
  list.forEach(([fn, args], i) => setTimeout(() => { try { fn.apply(null, args); } catch (e) { /* one bad toast never blocks the rest */ } }, 300 + i * 700));
}

function showToastNotification(message, type) {
  if (_holdToast(showToastNotification, arguments)) return;
  const stack = document.getElementById('toast-stack');
  if (!stack) return;

  // Play pop sound
  _playToastSound();

  const icon = EVENT_TOAST_ICONS[type] || EVENT_TOAST_ICONS.default;
  const toast = document.createElement('div');
  toast.className = 'toast-item toast-item--in';
  // Messages can carry player names (SECURITY_REVIEW S1): KWIcon.rich escapes
  // the text first, then draws any picture character it knows.
  const body = KWIcon.rich(message);
  // A message that opens with its own icon does not need the plain scroll too.
  const lead = body.startsWith('<svg') && !EVENT_TOAST_ICONS[type] ? '' : '<span class="toast-icon">' + kwi(icon) + '</span>';
  toast.innerHTML = lead + '<span class="toast-msg"></span>';
  toast.querySelector('.toast-msg').innerHTML = body;
  stack.appendChild(toast);

  // Force reflow for animation
  toast.getBoundingClientRect();

  // Auto-dismiss after 4s
  setTimeout(() => {
    toast.classList.remove('toast-item--in');
    toast.classList.add('toast-item--out');
    setTimeout(() => toast.remove(), 500);
  }, 4000);
}

function _playToastSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.35);
  } catch(e) { /* no audio context */ }
}

// ── Profile dropdown menu ──────────────────────
function toggleProfileMenu() {
  const wrap = document.getElementById('profile-dropdown-wrap');
  if (!wrap) return;
  const isOpen = wrap.classList.contains('open');
  if (isOpen) {
    closeProfileMenu();
  } else {
    if (window.KWHome) KWHome.fillProfile();   // the town's screens, Show names
    wrap.classList.add('open');
    setTimeout(() => document.addEventListener('click', _profileMenuClickOutside), 50);
  }
}
function closeProfileMenu() {
  document.getElementById('profile-dropdown-wrap')?.classList.remove('open');
  document.removeEventListener('click', _profileMenuClickOutside);
}
function _profileMenuClickOutside(e) {
  if (!document.getElementById('profile-dropdown-wrap')?.contains(e.target)) {
    closeProfileMenu();
  }
}

function _populateProfileTrigger() {
  if (!gameData) return;
  const mini = document.getElementById('profile-avatar-mini');
  const label = document.getElementById('profile-username-label');
  if (mini)  mini.textContent  = (gameData.username || '?')[0].toUpperCase();
  if (label) label.textContent = gameData.username || '—';
}

// ── Tavernkeep sprite ──
// Show the assigned keeper's species art behind the tavern dock.
// Call setTavernKeeperSprite(keeper.species) when rendering the
// tavern (and setTavernKeeperSprite(null) when nobody is assigned).
// Art lives at /assets/images/tavernkeep_<species>.png; if a species
// has no art yet, the onerror handler hides the slot gracefully.
// Species fields in game data are display names and often PLURAL
// ('Hares', 'Mice') — normalize to the singular lowercase keys that
// asset filenames and emoji maps use.
function normalizeSpecies(name) {
  let s = String(name || '').toLowerCase().replace(/[^a-z]/g, '');
  const irregular = { mice: 'mouse', foxes: 'fox' };
  if (irregular[s]) return irregular[s];
  if (s.endsWith('s')) s = s.slice(0, -1);
  return s;
}

function setTavernKeeperSprite(species) {
  const el = document.getElementById('tavern-keeper-sprite');
  if (!el) return;
  if (!species) {
    el.style.display = 'none';
    el.removeAttribute('src');
    return;
  }
  const safe = normalizeSpecies(species);
  el.onerror = () => { el.style.display = 'none'; };
  el.src = '/assets/images/tavernkeep_' + safe + '.png';
  el.style.display = 'block';
}
