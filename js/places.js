// ══════════════════════════════════════════════════════════════════════════
//  KWPlaces — the five places (docs/LAYOUT_SPEC.md §2). Replaces the
//  community bar on desktop and the tab bar on phones.
//
//    🏡 Home       the painted settlement scene (a view), with its tools
//    👪 Families   the Families window
//    🌲 The Land   the world map (a view), with its tools
//    🧺 The Road   a window: Quests · Battles · Market
//    🛡 The Clan   a window: the clan hall · Chat
//
//  Social and meta things (Messages, Rankings, Online, World events,
//  Feedback) are in the profile menu. The game opens on Home.
//
//  The old community-bar buttons stay in the page, hidden: features still
//  light their unread dots there (.has-dot, .battle-badge) and call
//  KWShell.syncBadges(); the places read them and carry the dots up.
//
//    KWPlaces.go(key)        switch place ('home', 'families', 'land', 'road', 'clan')
//    KWPlaces.current()      the place shown ('home' or 'land' for views)
//    KWPlaces.start()        first sight after loading: Home, or the address's #place
//    KWPlaces.syncDots()     re-read the unread dots
//  Address: #home, #families, #land, #road, #clan (back and forward work).
//  Keys 1–5 switch place when nothing is being typed.
// ══════════════════════════════════════════════════════════════════════════
(function (global) {
  'use strict';
  const doc = global.document;
  const fn = name => typeof global[name] === 'function';
  const call = (name, ...a) => { if (fn(name)) return global[name](...a); };

  const PLACES = [
    { key: 'home',     label: 'Home',     icon: 'home',     view: true },
    { key: 'families', label: 'Families', icon: 'families' },
    { key: 'land',     label: 'The Land', icon: 'land',     view: true },
    { key: 'road',     label: 'The Road', icon: 'road' },
    { key: 'clan',     label: 'The Clan', icon: 'clan' },
  ];
  const KEYS = PLACES.map(p => p.key);
  // A town founded with the guide's tour sees The Road once it has a Tavern
  // and The Clan once it has a Guild Hall (js/guide.js says which are open);
  // every other town sees all five.
  let _locked = {};
  const locked = key => !!_locked[key];

  // What each place holds. `needs` hides an entry until it exists (a function
  // the page defines) or is unlocked (a building: _hasBuilding).
  const has = t => !fn('_hasBuilding') || global._hasBuilding(t);
  const TOOLS = {
    home: [
      // Phones have no room for the town card beside the scene: a chip opens it.
      // In the Neighbourhood: the way back (its signpost may be a long walk off screen).
      { key: 'totown',   label: 'To town',  glyph: 'back', unlock: () => inHood(), run: () => { const b = doc.querySelector('#sv-prop-signpost-hood .kwh-btn'); if (b) b.click(); else call('_svSwitchArea', 'town'); } },
      { key: 'town',     label: 'Town',     glyph: 'home', run: () => global.KWContext && global.KWContext.openTownWindow(), phone: true },
      // Every citizen in one list (js/families.js, the People tab): their job
      // to change in place, their profile, and Locate.
      // On a phone the town card is a window away, so the chip carries the
      // count of those who need the player and opens on that list.
      { key: 'people',   label: 'People',   glyph: 'people', unlock: () => !!global.KWFamilies,
        count: () => (isPhone() && global.KWFamilies.needsNow ? global.KWFamilies.needsNow().total : 0),
        run: () => { const n = isPhone() && global.KWFamilies.needsNow ? global.KWFamilies.needsNow().total : 0; global.KWFamilies.open(n ? { tab: 'people', filter: 'needs' } : { tab: 'people' }); } },
      // Build mode in the scene (docs/HOME_SCENE.md §2.3): plots show, buildings
      // move and open their manage panel. It reads "Done" while on.
      { key: 'build',    label: 'Build',    glyph: 'hammer', onLabel: 'Done', onGlyph: 'check', on: () => fn('_svIsBuildMode') && global._svIsBuildMode(),
        run: () => { if (!svOpen()) call('openSettlementView'); call('_svToggleBuildMode'); } },
      // In Build mode: the bar of decorations to place (js/decor.js). Pressed while it is open.
      { key: 'decorate', label: 'Decorate', glyph: 'flower', unlock: () => !!global.KWDecor && fn('_svIsBuildMode') && global._svIsBuildMode(), on: () => !!(global.KWDecor && global.KWDecor.open),
        run: () => { if (global.KWDecor) global.KWDecor.toggle(); } },
      // Nameplates on every building, on or off (the same setting as the
      // profile menu's Show names; N on the keyboard). Pressed while on.
      { key: 'names',    label: 'Names',    glyph: 'tag', on: () => !!(global.KWHome && global.KWHome.namesOn()),
        run: () => { if (global.KWHome) global.KWHome.setNames(!global.KWHome.namesOn()); } },
      // Every building see-through and click-through at once, or back
      // (js/building-menu.js); until the player leaves Home. Pressed while on.
      { key: 'seethrough', label: 'See through', glyph: 'eye', unlock: () => !inHood(), on: () => !!(global.KWBuildingMenu && global.KWBuildingMenu.allMin()),
        run: () => { if (global.KWBuildingMenu) global.KWBuildingMenu.toggleAll(); } },
      // Photo mode (js/photo.js): the interface steps aside, and the view can
      // be saved as a picture. Pressed while on.
      { key: 'photo',    label: 'Photo',    glyph: 'camera', unlock: () => !!global.KWPhoto, on: () => !!(global.KWPhoto && global.KWPhoto.on),
        run: () => { if (!svOpen()) call('openSettlementView'); if (global.KWPhoto) global.KWPhoto.toggle(); } },
      // The rest are the buildings themselves now (docs/HOME_SCENE.md §2,
      // js/home-scene.js), and a plain list in the profile menu.
    ],
    land: [
      { key: 'scout',    label: 'Scout',    glyph: 'spyglass', run: () => call('actionScout') },
      { key: 'outposts', label: 'Outposts', glyph: 'tent', run: () => { call('switchTab', 'outposts'); if (global.KWShell && isPhone()) global.KWShell.openPanel(); } },
      { key: 'journeys', label: 'Journeys', glyph: 'map', run: () => global.KWJourneys && global.KWJourneys.open(), unlock: () => !!global.KWJourneys },
      // The dungeons this town has found on the map (js/dungeons.js listOpen).
      { key: 'dungeons', label: 'Dungeons', glyph: 'skull', run: () => global.KWDungeon && global.KWDungeon.listOpen(), unlock: () => !!(global.KWDungeon && global.KWDungeon.listOpen) },
      // Centre on town is in the map's own stack now (js/hud.js).
    ],
  };
  // The Road and The Clan: each entry opens the screen it always has. `dot`
  // is the hidden old button whose badge it carries.
  const HUBS = {
    road: {
      title: 'The Road', icon: 'road', sub: 'Quests, battles and trade beyond your walls.',
      items: [
        { key: 'quests',  label: 'Quests',  glyph: 'quests', desc: 'The notice board: work for your citizens', run: () => call('openQuestsModal'), dot: 'nav-quests' },
        // Dungeons from the tavern's board (js/dungeons.js questsOpen): contracts, the story, a rumour.
        { key: 'dungeons', label: 'Dungeons', glyph: 'skull', desc: 'Contracts, The Lantern Road and tavern rumours', run: () => global.KWDungeon && global.KWDungeon.questsOpen(), unlock: () => !!(global.KWDungeon && global.KWDungeon.questsOpen && global.KWDungeon.on()) },
        { key: 'battles', label: 'Battles', glyph: 'battles', desc: 'Fights waiting for you', run: () => call('openBattlesModal'), dot: 'nav-battles' },
        { key: 'market',  label: 'Market',  glyph: 'market', desc: 'Buy and sell with other towns', run: () => call('showCommunityTab', 'market'), dot: 'nav-market' },
      ],
    },
    clan: {
      title: 'The Clan', icon: 'clan', sub: 'Your clan, its hall and its talk.',
      items: [
        { key: 'hall', label: 'Clan hall', glyph: 'clan', desc: 'Members, goals, treasury and land', run: () => call('openClanPanel'), dot: 'nav-clan' },
        { key: 'chat', label: 'Chat',      glyph: 'chat', desc: 'The town square and your clan', run: () => call('openChatHub'), dot: 'nav-chat' },
      ],
    },
  };

  let _current = 'land';   // the view on screen until start()
  let _started = false;
  const isPhone = () => doc.body && doc.body.classList.contains('kw-shell');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = k => `<svg class="kw-icon" aria-hidden="true"><use href="#kw-i-${k}"/></svg>`;
  // A tool's or a menu row's small icon: a drawn one from the sprite, by name.
  const glyph = k => global.KWIcon ? global.KWIcon.html(k) : '';

  // ── Dots ────────────────────────────────────────────────────────────────
  const lit = id => {
    const b = doc.getElementById(id);
    return !!(b && (b.classList.contains('has-dot') || b.querySelector('.battle-badge, .has-dot')));
  };
  function dotsFor(key) {
    const h = HUBS[key];
    return h ? h.items.some(i => i.dot && lit(i.dot)) : false;
  }
  function syncDots() {
    doc.querySelectorAll('[data-place]').forEach(b => b.classList.toggle('has-dot', dotsFor(b.getAttribute('data-place'))));
    doc.querySelectorAll('[data-hub-item]').forEach(b => { const id = b.getAttribute('data-dot'); b.classList.toggle('has-dot', !!id && lit(id)); });
    const prof = doc.getElementById('profile-trigger');
    if (prof) prof.classList.toggle('has-dot', lit('nav-messages'));
    const pm = doc.getElementById('pm-messages');
    if (pm) pm.classList.toggle('has-dot', lit('nav-messages'));
    const oc = doc.getElementById('online-count'), pmo = doc.getElementById('pm-online-count');
    if (oc && pmo) pmo.textContent = oc.textContent;
  }

  // ── Rendering ───────────────────────────────────────────────────────────
  function barHtml() {
    return PLACES.map((p, i) => locked(p.key) ? '' : `<button type="button" class="kwp-place" data-place="${p.key}" aria-keyshortcuts="${i + 1}" title="${esc(p.label)} (${i + 1})">`
      + `${icon(p.icon)}<span class="kwp-label">${esc(p.label)}</span><span class="kwp-dot" aria-hidden="true"></span></button>`).join('');
  }
  function toolsHtml(key) {
    return (TOOLS[key] || []).filter(t => (!t.unlock || t.unlock()) && (!t.phone || isPhone()))
      .map(t => {
        const on = !!(t.on && t.on()), n = t.count ? Number(t.count()) || 0 : 0;
        return `<button type="button" class="kwp-tool${on ? ' on' : ''}" data-tool="${t.key}"${t.on ? ` aria-pressed="${on}"` : ''}${n ? ` aria-label="${esc(t.label)}: ${n} need you"` : ''}>`
          + `${glyph(on && t.onGlyph ? t.onGlyph : t.glyph)} ${esc(on && t.onLabel ? t.onLabel : t.label)}${n ? ` <b class="kwp-tool-n" aria-hidden="true">${n}</b>` : ''}</button>`;
      }).join('');
  }
  function mark() {
    doc.querySelectorAll('[data-place]').forEach(b => {
      const on = b.getAttribute('data-place') === shownPlace();
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    placeTools();
    if (doc.body) { doc.body.classList.toggle('kwp-home', _current === 'home'); doc.body.classList.toggle('kwp-land', _current === 'land'); }
    if (global.KWContext) global.KWContext.refreshTown();
    const tools = doc.getElementById('kw-place-tools');
    if (tools) {
      tools.innerHTML = toolsHtml(_current);
      tools.setAttribute('aria-label', _current === 'home' ? 'Home' : 'The Land');
    }
  }
  // A window place counts as shown while its window is open.
  function shownPlace() {
    const W = global.KWWindow;
    if (W && W.isOpen) {
      if (W.isOpen('place-road')) return 'road';
      if (W.isOpen('place-clan')) return 'clan';
      if (W.isOpen('families')) return 'families';
    }
    return _current;
  }

  function build() {
    const screen = doc.getElementById('screen-game');
    if (!screen || doc.getElementById('kw-places')) return;
    const nav = doc.createElement('nav');
    nav.id = 'kw-places';
    nav.className = 'kwp-bar';
    nav.setAttribute('aria-label', 'Places');
    nav.innerHTML = barHtml();
    const tools = doc.createElement('div');
    tools.id = 'kw-place-tools';
    tools.className = 'kwp-tools';
    tools.setAttribute('role', 'toolbar');
    const old = screen.querySelector('.community-bar');
    const row = doc.createElement('div');
    row.className = 'kwp-row';
    // Gold filigree either side of the places (desktop): a line fading out to
    // the edges, a dot, a curl and a diamond by the buttons. currentColor.
    const orn = side => `<span class="kwp-orn kwp-orn-${side}" aria-hidden="true"><span class="kwp-orn-line"></span>`
      + '<svg class="kwp-orn-f" viewBox="0 0 64 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">'
      + '<path d="M0 8 H28"/><circle cx="32" cy="8" r="1.4" fill="currentColor" stroke="none"/>'
      + '<path d="M37 8 c3 -5.5 9.5 -5.5 11 -0.5 c-1.5 4.5 -7 4.5 -8 1"/><path d="M53 8 l4.5 -4.5 l4.5 4.5 l-4.5 4.5 z" fill="currentColor" stroke="none"/></svg></span>';
    row.insertAdjacentHTML('beforeend', orn('l'));
    row.appendChild(nav);
    row.insertAdjacentHTML('beforeend', orn('r'));
    if (old) { old.hidden = true; old.parentNode.insertBefore(row, old); }
    else screen.insertBefore(row, screen.firstChild);
    // The chips float at the top left of the view. They live on the game
    // screen itself, not in the row: the row is its own layer, which would
    // keep them under the Home scene.
    screen.appendChild(tools);
    doc.body.classList.add('kwp-on');
    placeTools();
    global.addEventListener('resize', placeTools);
    // The top bar grows as it fills in (a second row on phones): follow it.
    if (global.ResizeObserver) {
      const ro = new global.ResizeObserver(placeTools);
      [doc.querySelector('#screen-game .topbar'), row].forEach(n => { if (n) ro.observe(n); });
    }
    nav.addEventListener('click', e => { const b = e.target.closest('[data-place]'); if (b) go(b.getAttribute('data-place')); });
    tools.addEventListener('click', e => {
      const b = e.target.closest('[data-tool]');
      const t = b && (TOOLS[_current] || []).find(x => x.key === b.getAttribute('data-tool'));
      if (t && t.leave && svOpen()) call('closeSettlementView');
      if (t) { try { t.run(); } catch (err) { console.error('[places]', err); } }
    });
    mark();
    syncDots();
    // Dots: the old buttons change class or gain a badge.
    const bar = screen.querySelector('.community-bar');
    if (bar && global.MutationObserver) new MutationObserver(syncDots).observe(bar, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  }

  // The chips' line: just under the place row (desktop) or the top bar
  // (phones, where the places are at the bottom).
  function placeTools() {
    const tools = doc.getElementById('kw-place-tools');
    if (!tools || !doc.documentElement) return;
    const row = doc.querySelector('.kwp-row'), top = doc.querySelector('#screen-game .topbar');
    let y = 0;
    if (isPhone()) y = top ? top.getBoundingClientRect().bottom + 2 : 96;   // its bottom 20px is a fade
    else y = (row ? row.getBoundingClientRect().bottom : 100) + 16;
    doc.documentElement.style.setProperty('--kwp-tools-top', Math.round(y) + 'px');
  }

  // ── Switching ───────────────────────────────────────────────────────────
  const inHood = () => fn('_svActiveAreaName') && global._svActiveAreaName() === 'neighbourhood';
  const svOpen = () => { const v = doc.getElementById('settlement-view'); return !!(v && v.style.display !== 'none' && v.classList.contains('sv-visible')); };
  function toView(key) {
    // navGoMap re-selects the home tile; that is the game's doing, not a
    // choice of the player's, so it mustn't open the panel (js/context.js).
    const quiet = fn => (global.KWContext ? global.KWContext.mute(fn) : fn());
    if (global.KWContext) global.KWContext.close();
    // The player chose where to go: a full screen opened from Home (the
    // Tavern, the Market, Fishing) no longer brings them back to it.
    if (global.KWHome && global.KWHome.forgetReturn) global.KWHome.forgetReturn();
    if (key === 'home') {
      quiet(() => call('navGoMap'));    // closes the tavern, fishing and the community modal
      if (!svOpen()) call('openSettlementView');
    } else {
      if (svOpen()) call('closeSettlementView');
      quiet(() => call('navGoMap'));
    }
    _current = key;
  }
  function openHub(key) {
    const h = HUBS[key];
    global.KWWindow.open({
      id: 'place-' + key, title: h.title, icon: h.icon, size: 'M',
      render(body) {
        body.innerHTML = `<p class="kwp-hub-sub">${esc(h.sub)}</p><div class="kwp-hub">`
          + h.items.map(i => `<button type="button" class="kwp-hub-item" data-hub-item="${i.key}" data-dot="${i.dot || ''}">`
            + `<span class="kwp-hub-glyph" aria-hidden="true">${glyph(i.glyph)}</span><span class="kwp-hub-text"><b>${esc(i.label)}</b><span>${esc(i.desc)}</span></span>`
            + `<span class="kwp-dot" aria-hidden="true"></span></button>`).join('') + '</div>';
        body.querySelectorAll('[data-hub-item]').forEach(b => b.addEventListener('click', () => {
          const it = h.items.find(x => x.key === b.getAttribute('data-hub-item'));
          global.KWWindow.close('place-' + key);
          if (it) { try { it.run(); } catch (err) { console.error('[places]', err); } }
        }));
        syncDots();
      },
      onClose: () => { mark(); setHash(_current, true); },
    });
  }
  // Which places are not yet open to this town (js/guide.js). The bar is redrawn; a place being looked at stays.
  function setLocked(map) {
    const next = {}; for (const k of ['road', 'clan']) if (map && map[k]) next[k] = true;
    if (JSON.stringify(next) === JSON.stringify(_locked)) return;
    _locked = next;
    const nav = doc.getElementById('kw-places');
    if (nav) { nav.innerHTML = barHtml(); mark(); if (typeof syncDots === 'function') syncDots(); }
  }
  function go(key, opts = {}) {
    if (!KEYS.includes(key) || locked(key)) return;
    const W = global.KWWindow;
    // Leaving a window place: close it first.
    ['place-road', 'place-clan'].forEach(id => { if (W && W.isOpen(id) && id !== 'place-' + key) W.close(id); });
    if (global.KWContext) global.KWContext._wrap();
    if (key === 'home' || key === 'land') toView(key);
    else if (key === 'families') { if (global.KWFamilies) global.KWFamilies.open(); }
    else if (W) openHub(key);
    if (global.KWShell && global.KWShell.close) global.KWShell.close();
    mark();
    if (!opts.fromHash) setHash(key);
  }
  function setHash(key, replace) {
    if (!global.history || !global.location) return;
    const h = '#' + key;
    if (global.location.hash === h) return;
    try { (replace ? global.history.replaceState : global.history.pushState).call(global.history, null, '', h); } catch (e) { /* file:// */ }
  }
  function fromAddress() {
    const k = String(global.location && global.location.hash || '').replace(/^#/, '').split('/')[0];
    return KEYS.includes(k) ? k : null;
  }

  // First sight after loading: the town (or wherever the address points).
  function start() {
    build();
    if (_started) return;
    _started = true;
    // Other scripts wrap switchTab and selectWorldTile at boot too: the
    // context panel wraps them last, once the game is in (js/context.js).
    if (global.KWContext) global.KWContext._wrap();
    go(fromAddress() || 'home', { fromHash: false });
    note();
  }

  // Signing out: put everything away, so the sign-in screen is clean and the
  // next sign-in starts afresh on Home (main.js logout).
  function reset() {
    // Asleep first: closing the scene reports "The Land", which would set
    // #land in the address and send the next sign-in there.
    _started = false;
    if (svOpen()) call('closeSettlementView');
    if (global.KWContext) global.KWContext.close();
    if (global.KWWindow && global.KWWindow.closeAll) global.KWWindow.closeAll();
    if (global.KWShell && global.KWShell.close) global.KWShell.close();
    const m = doc.getElementById('kw-moments');
    if (m) m.innerHTML = '';
    if (doc.body) doc.body.classList.remove('kwp-home', 'kwp-land');
    _current = 'land';
    // The next sign-in opens on Home, not wherever this one left off.
    try { if (global.location && global.location.hash && global.history) global.history.replaceState(null, '', global.location.pathname + global.location.search); } catch (e) { /* file:// */ }
  }

  // A one-time note: where things moved (§8).
  const NOTE_KEY = 'kw-places-note';
  function note() {
    let seen = false;
    try { seen = global.localStorage.getItem(NOTE_KEY) === '1'; } catch (e) { seen = true; }
    if (seen || !global.KWWindow) return;
    try { global.localStorage.setItem(NOTE_KEY, '1'); } catch (e) { /* private mode */ }
    global.KWWindow.open({
      id: 'places-note', title: 'Where things moved', icon: 'help', size: 'S',
      render(body) {
        body.innerHTML = '<p>The buttons along the top are now five places:</p><ul class="kwp-note">'
          + '<li><b>Home</b>: your town, its stores, tavern, research and crafting.</li>'
          + '<li><b>Families</b>: your citizens, their families and the chronicle.</li>'
          + '<li><b>The Land</b>: the map, outposts, journeys and dungeons.</li>'
          + '<li><b>The Road</b>: quests, battles and the market.</li>'
          + '<li><b>The Clan</b>: your clan and chat.</li></ul>'
          + '<p>Messages, rankings, who is online and feedback are in the menu under your name. Keys 1–5 switch place.</p>'
          + '<button type="button" class="kw-btn primary" data-action="ok">Got it</button>';
      },
      actions: { ok() { global.KWWindow.close('places-note'); } },
    });
  }

  // ── Keys and the address ────────────────────────────────────────────────
  function onKey(e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const n = Number(e.key);
    if (!(n >= 1 && n <= 5)) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName || ''))) return;
    if (global.KWDialog && global.KWDialog.isOpen && global.KWDialog.isOpen()) return;
    const screen = doc.getElementById('screen-game');
    if (!screen || !screen.classList.contains('active')) return;
    e.preventDefault();
    go(KEYS[n - 1]);
  }

  function boot() {
    build();
    doc.addEventListener('keydown', onKey);
    global.addEventListener('hashchange', () => { const k = fromAddress(); if (k && _started) go(k, { fromHash: true }); });
    global.addEventListener('popstate', () => { const k = fromAddress(); if (k && _started) go(k, { fromHash: true }); });
    // A window closing (Families) puts the marker back on the view.
    doc.addEventListener('kww:close', () => mark());
    doc.addEventListener('kww:open', () => mark());
    // Features call KWShell.syncBadges() after changing a dot.
    const S = global.KWShell;
    if (S && S.syncBadges && !S._placesWrapped) {
      const orig = S.syncBadges;
      S.syncBadges = function () { try { orig.apply(this, arguments); } finally { syncDots(); } };
      S._placesWrapped = true;
    }
  }
  if (doc) { if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot); else boot(); }

  // The scene opened or closed some other way (its Back button, first steps,
  // the market's "Build a Market"): mark the view now on screen.
  function seen(key) {
    if (!KEYS.includes(key) || _current === key) return;
    _current = key;
    mark();
    if (_started) setHash(key, true);
  }

  // Re-draws the chips (a chip's label can follow state: Build / Done).
  function refreshTools() {
    const tools = doc.getElementById('kw-place-tools');
    if (tools) tools.innerHTML = toolsHtml(_current);
  }
  global.KWPlaces = { go, start, seen, reset, refreshTools, setLocked, locked, _started: () => _started, current: () => _current, shown: shownPlace, syncDots, PLACES, TOOLS, HUBS, _toolsHtml: toolsHtml, _barHtml: barHtml };
})(typeof window !== 'undefined' ? window : globalThis);
