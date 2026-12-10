/* ══════════════════════════════════════════════════════════════════════════
 * mobile-shell.js — Kindlewood mobile game shell
 * ══════════════════════════════════════════════════════════════════════════
 * Builds the phone layout for the game screen: a five-slot bottom tab bar, a
 * grouped "More" sheet replacing the 12-tab community bar, floating map
 * buttons, and an optional analog stick for panning. Styling lives in
 * css/mobile-shell.css.
 *
 * Design notes
 *  - Vanilla IIFE on window.KWShell, no modules (constraint 1).
 *  - Purely additive: it injects new DOM and reuses the game's existing entry
 *    points. It never removes or rewrites an existing handler.
 *  - The More sheet is built FROM the live .comm-btn elements and dispatches
 *    their own click(), so no navigation destination can be lost to a typo or
 *    drift in this file. Grouping is cosmetic; anything unrecognised still
 *    shows up, under "Other".
 *  - Panning goes through KWMap.controller.pan() — the same integer-axial
 *    path the mouse drag, arrows and keyboard already use (constraint 4).
 *  - The DOM is always built; css/mobile-shell.css hides it above 768px, so
 *    rotation and resizing need no teardown. Behaviour that would affect
 *    desktop is additionally gated on the media query at call time.
 * ══════════════════════════════════════════════════════════════════════════ */
(function (window, document) {
  'use strict';

  /* When the shell is on. A phone in landscape is ~915px WIDE but only ~412px
     tall, so a width-only test would hand it the desktop layout — hence the
     second clause. `pointer: coarse` keeps a merely-short desktop window on
     the desktop layout. This single query is the source of truth: it drives
     body.kw-shell, which is what every rule in mobile-shell.css keys off. */
  var SHELL_MQ = '(max-width: 768px), (max-height: 560px) and (pointer: coarse)';
  var MQ = window.matchMedia(SHELL_MQ);
  var STICK_KEY = 'kw-map-stick';
  var built = false;

  function isMobile() { return MQ.matches; }

  function syncShellClass() {
    document.body.classList.toggle('kw-shell', MQ.matches);
    if (!MQ.matches) closeSheets();   // don't leave a sheet open on desktop
  }

  /* Auto-opening the sheet must only ever follow a real user action.
     `_ready` blocks it during boot (main.js calls switchTab while setting the
     game up, which would otherwise raise a sheet over the map on arrival);
     `_mute` blocks the internal cascade when the Map tab runs navGoMap(),
     which itself calls switchTab('map') -> selectWorldTile(). */
  var _ready = false;
  var _mute = 0;

  function autoOpenAllowed() { return isMobile() && _ready && !_mute; }

  function muted(fn) {
    _mute++;
    try { fn(); } finally { _mute--; }
  }
  function byId(id) { return document.getElementById(id); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // One drawn icon from the sprite (js/icons.js), as an element.
  function iconEl(name) {
    var holder = document.createElement('span');
    holder.innerHTML = window.KWIcon ? window.KWIcon.html(name) : '';
    return holder.firstChild || document.createTextNode('');
  }

  /* ── Reading the existing nav ────────────────────────────────────────── */

  function labelFor(btn) {
    var s = btn.querySelector('span:not(.online-count)');
    var t = s ? s.textContent : btn.textContent;
    return (t || '').trim();
  }

  function iconFor(btn) {
    var svg = btn.querySelector('svg');
    if (svg) return svg.cloneNode(true);
    for (var n = btn.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3 && n.textContent.trim()) {
        return document.createTextNode(n.textContent.trim());
      }
    }
    return document.createTextNode('•');
  }

  // Which group each community-bar destination belongs to. Labels are matched
  // case-insensitively; anything not listed lands in "Other" rather than being
  // dropped. Map/Battles are omitted because they are their own tabs.
  var GROUP_OF = {
    quests: 'Adventure',
    inventory: 'Trade', market: 'Trade',
    rankings: 'Community', events: 'Community', messages: 'Community',
    chat: 'Community', clan: 'Community', online: 'Community',
    feedback: 'You'
  };
  var GROUP_ORDER = ['Places', 'Adventure', 'Trade', 'Community', 'You', 'Other'];
  var TAB_LABELS = { map: 1, battles: 1 };   // already on the tab bar

  // Extra destinations that aren't community-bar buttons. Each is skipped
  // silently if the function isn't present, so a missing feature can't break
  // the sheet.
  // Settlement and Scout are deliberately absent: Settlement is its own tab and
  // Scout is a floating map button, so listing them here would be duplication.
  var EXTRAS = [
    // Places are otherwise only reachable by finding their tile on the map or
    // going through the settlement panel.
    { group: 'Places', label: 'Tavern',  glyph: 'tankard', fn: function () { window.visitTavern(); },      needs: 'visitTavern' },
    { group: 'Places', label: 'Fishing', glyph: 'rod', fn: function () { window.visitFishingPost(); }, needs: 'visitFishingPost' },
    { group: 'Adventure', label: 'Journeys', glyph: 'events', fn: function () { window.KWJourneys.open(); }, needs: 'openJourneys' },
    { group: 'Places', label: 'Outposts', glyph: 'tent', fn: function () { window.switchTab('outposts'); }, needs: 'switchTab', sheet: true },
    { group: 'You',   label: 'Profile',    glyph: 'person', fn: function () { window.openProfile(); },           needs: 'openProfile' },
    { group: 'You',   label: 'Settings',   glyph: 'gear', fn: function () { window.openSettingsPopover(); },   needs: 'openSettingsPopover' },
    { group: 'You',   label: 'Help',       glyph: 'ask', fn: function () { window.showCommunityTab('help'); },needs: 'showCommunityTab' }
  ];

  /* ── Sheets ─────────────────────────────────────────────────────────── */

  function sidebar() { return byId('sidebar'); }
  function moreSheet() { return byId('kw-more'); }

  function closeSheets() {
    var sb = sidebar(), ms = moreSheet();
    if (sb) sb.classList.remove('kw-open', 'kw-collapsed');
    if (ms) ms.classList.remove('kw-open');
  }

  /* On Home the sheet starts collapsed to its handle, so Home opens on the
     town; the player's last choice (pulled up or down) is remembered on this
     device. Elsewhere it opens as before. */
  var HOME_SHEET_KEY = 'kw-home-sheet';
  function onHome() { return typeof window._svIsOpen === 'function' && window._svIsOpen(); }
  function homeSheetPref() { try { return localStorage.getItem(HOME_SHEET_KEY) === 'open' ? 'open' : 'collapsed'; } catch (e) { return 'collapsed'; } }
  function setHomeSheetPref(v) { try { localStorage.setItem(HOME_SHEET_KEY, v); } catch (e) { /* private mode */ } }
  function syncGrab(sb) {
    var g = sb && sb.querySelector('.kw-grab');
    if (!g) return;
    var collapsed = sb.classList.contains('kw-collapsed');
    g.setAttribute('aria-label', collapsed ? 'Show the panel' : onHome() ? 'Lower the panel' : 'Close panel');
    g.setAttribute('aria-expanded', String(!collapsed));
  }

  function openSidebarSheet() {
    var sb = sidebar();
    if (!sb) return;
    var ms = moreSheet();
    if (ms) ms.classList.remove('kw-open');
    sb.classList.add('kw-open');
    sb.classList.toggle('kw-collapsed', onHome() && homeSheetPref() !== 'open');
    syncGrab(sb);
  }
  // The handle: on Home it pulls the sheet up or lets it down to the handle
  // (and remembers which); elsewhere it closes the sheet.
  function grabSheet() {
    var sb = sidebar();
    if (!sb) return;
    if (sb.classList.contains('kw-collapsed')) { sb.classList.remove('kw-collapsed'); if (onHome()) setHomeSheetPref('open'); }
    else if (onHome()) { sb.classList.add('kw-collapsed'); setHomeSheetPref('collapsed'); }
    else { closeSheets(); setActiveTab('map'); }
    syncGrab(sb);
  }

  function openMoreSheet() {
    var ms = moreSheet(), sb = sidebar();
    if (!ms) return;
    if (sb) sb.classList.remove('kw-open');
    ms.classList.add('kw-open');
  }

  function setActiveTab(name) {
    var bar = byId('kw-tabbar');
    if (!bar) return;
    var tabs = bar.querySelectorAll('.kw-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('on', tabs[i].getAttribute('data-tab') === name);
    }
  }

  /* ── Build: More sheet ──────────────────────────────────────────────── */

  function buildMoreBody(body) {
    body.innerHTML = '';
    var buckets = {};
    GROUP_ORDER.forEach(function (g) { buckets[g] = []; });

    // From the live community bar — dispatch the real button's click.
    var commBtns = document.querySelectorAll('.community-bar .comm-btn');
    Array.prototype.forEach.call(commBtns, function (btn) {
      var label = labelFor(btn);
      var key = label.toLowerCase();
      if (!label || TAB_LABELS[key]) return;
      var group = GROUP_OF[key] || 'Other';
      buckets[group].push({
        label: label,
        icon: iconFor(btn),
        dot: btn.classList.contains('has-dot'),
        run: function () { btn.click(); }
      });
    });

    // Extras that live outside the community bar.
    EXTRAS.forEach(function (x) {
      if (x.needs && typeof window[x.needs] !== 'function') return;
      buckets[x.group].push({
        label: x.label,
        icon: iconEl(x.glyph),
        run: x.fn,
        sheet: x.sheet
      });
    });

    GROUP_ORDER.forEach(function (gname) {
      var items = buckets[gname];
      if (!items.length) return;
      var grp = el('div', 'kw-grp');
      grp.appendChild(el('div', 'kw-grp-label', gname));
      var grid = el('div', 'kw-grid');
      items.forEach(function (it) {
        var b = el('button', 'kw-item' + (it.dot ? ' has-dot' : ''));
        b.type = 'button';
        var g = el('span', 'kw-item-g');
        g.appendChild(it.icon);
        b.appendChild(g);
        b.appendChild(el('span', 'kw-item-t', it.label));
        b.addEventListener('click', function () {
          closeSheets();
          setActiveTab(it.sheet ? 'more' : 'map');
          try { it.run(); } catch (e) { /* never let one entry break the sheet */ }
          if (it.sheet) openSidebarSheet();
        });
        grid.appendChild(b);
      });
      grp.appendChild(grid);
      body.appendChild(grp);
    });

    // Map-stick toggle.
    var row = el('div', 'kw-grp');
    row.appendChild(el('div', 'kw-grp-label', 'Map'));
    var tg = el('div', 'kw-toggle-row');
    tg.appendChild(el('span', 'kw-tg-label', 'Pan stick'));
    var sw = el('div', 'kw-switch');
    sw.setAttribute('role', 'switch');
    sw.setAttribute('tabindex', '0');
    sw.setAttribute('aria-checked', String(stickEnabled()));
    var flip = function () {
      var next = !(sw.getAttribute('aria-checked') === 'true');
      sw.setAttribute('aria-checked', String(next));
      setStickEnabled(next);
    };
    sw.addEventListener('click', flip);
    sw.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); }
    });
    tg.appendChild(sw);
    row.appendChild(tg);
    body.appendChild(row);
  }

  /* ── Build: shell DOM ───────────────────────────────────────────────── */

  var TABS = [
    { id: 'map',        glyph: 'map', label: 'Map' },
    { id: 'settlement', glyph: 'wonder', label: 'Settlement' },
    { id: 'citizens',   glyph: 'people', label: 'Citizens' },
    { id: 'battles',    glyph: 'battles', label: 'Battles' },
    { id: 'more',       glyph: 'menu', label: 'More' }
  ];

  function onTab(id) {
    switch (id) {
      case 'map':
        setActiveTab('map');
        // navGoMap -> switchTab('map') -> selectWorldTile(home); mute so that
        // internal chain can't re-raise the sheet we're about to close.
        muted(function () {
          if (typeof window.navGoMap === 'function') window.navGoMap();
        });
        closeSheets();
        break;
      case 'settlement':
        setActiveTab('settlement');
        if (typeof window.switchTab === 'function') window.switchTab('settlement');
        openSidebarSheet();
        break;
      case 'citizens':
        setActiveTab('citizens');
        if (typeof window.switchTab === 'function') window.switchTab('citizens');
        openSidebarSheet();
        break;
      case 'battles':
        // Opens a full-screen modal that covers the shell; leave the bar on Map
        // so it reads correctly once the modal closes.
        closeSheets();
        setActiveTab('map');
        if (typeof window.openBattlesModal === 'function') window.openBattlesModal();
        break;
      case 'more':
        setActiveTab('more');
        buildMoreBody(byId('kw-more-body'));
        openMoreSheet();
        break;
    }
  }

  function build() {
    if (built) return;
    var screen = byId('screen-game');
    if (!screen) return;
    built = true;

    /* Grab bar on the sidebar so it reads as a dismissable sheet. */
    var sb = sidebar();
    if (sb && !sb.querySelector('.kw-grab')) {
      var grab = el('div', 'kw-grab');
      grab.setAttribute('role', 'button');
      grab.setAttribute('tabindex', '0');
      grab.setAttribute('aria-label', 'Close panel');
      grab.addEventListener('click', grabSheet);
      grab.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); grabSheet(); }
      });
      sb.insertBefore(grab, sb.firstChild);
    }

    /* More sheet. */
    var sheet = el('div', 'kw-sheet');
    sheet.id = 'kw-more';
    var sGrab = el('div', 'kw-grab');
    sGrab.addEventListener('click', function () { closeSheets(); setActiveTab('map'); });
    sheet.appendChild(sGrab);
    var head = el('div', 'kw-sheet-head');
    var htxt = el('div');
    htxt.appendChild(el('div', 'kw-sheet-title', 'Everything'));
    htxt.appendChild(el('div', 'kw-sheet-sub', 'grouped, one tap away'));
    head.appendChild(htxt);
    var close = el('button', 'kw-sheet-close');
    close.appendChild(iconEl('close'));
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', function () { closeSheets(); setActiveTab('map'); });
    head.appendChild(close);
    sheet.appendChild(head);
    var body = el('div', 'kw-sheet-body');
    body.id = 'kw-more-body';
    sheet.appendChild(body);
    screen.appendChild(sheet);

    /* Floating map buttons — Scout and Centre, from the old action bar. */
    var fabs = el('div', 'kw-fabs');
    fabs.id = 'kw-fabs';
    [
      { g: 'spyglass', t: 'Scout',  fn: 'actionScout' },
      { g: 'home', t: 'Centre', fn: 'centreCamera' }
    ].forEach(function (f) {
      var b = el('button', 'kw-fab');
      b.appendChild(iconEl(f.g));
      b.type = 'button';
      b.title = f.t;
      b.setAttribute('aria-label', f.t);
      b.addEventListener('click', function () {
        if (typeof window[f.fn] === 'function') window[f.fn]();
      });
      fabs.appendChild(b);
    });
    screen.appendChild(fabs);

    /* Analog stick. */
    screen.appendChild(buildStick());

    /* Bottom tab bar: replaced by the five places (js/places.js), which
       are the tab bar on phones. Kept here, unbuilt, until Phase 4 removes
       the rest of this file's old navigation. */
    if (window.KWPlaces) { wireIntegrations(); wireGameToggles(); watchOverlays(); watchStickCover(); applyStickVisibility(); return; }
    var bar = el('nav', 'kw-tabbar');
    bar.id = 'kw-tabbar';
    bar.setAttribute('aria-label', 'Main');
    TABS.forEach(function (t) {
      var b = el('button', 'kw-tab' + (t.id === 'map' ? ' on' : ''));
      b.type = 'button';
      b.setAttribute('data-tab', t.id);
      var tg = el('span', 'kw-tab-g');
      tg.appendChild(iconEl(t.glyph));
      b.appendChild(tg);
      b.appendChild(el('span', 'kw-tab-t', t.label));
      b.appendChild(el('span', 'kw-tab-dot'));
      b.addEventListener('click', function () { onTab(t.id); });
      bar.appendChild(b);
    });
    screen.appendChild(bar);

    wireIntegrations();
    wireGameToggles();
    watchOverlays();
    watchStickCover();
    applyStickVisibility();
  }

  /* ── Analog stick ───────────────────────────────────────────────────── */

  var vec = { x: 0, y: 0 };
  var acc = { q: 0, r: 0 };
  var raf = null;
  var stickEl = null, knobEl = null, stickId = null;
  var MAXR = 30, DEAD = 6, SPEED = 0.18;

  function stickEnabled() {
    try {
      // Off unless chosen in Settings (docs/LAYOUT_SPEC.md §2.7): dragging pans.
      var v = localStorage.getItem(STICK_KEY);
      return v === '1';
    } catch (_) { return false; }
  }
  function setStickEnabled(on) {
    try { localStorage.setItem(STICK_KEY, on ? '1' : '0'); } catch (_) {}
    applyStickVisibility();
  }
  function applyStickVisibility() {
    // Lets other things make room for it (the moment cards, css/hud.css).
    document.body.classList.toggle('kw-stick-on', stickEnabled());
    if (!stickEl) return;
    var show = stickEnabled() && !stickCovered();
    // Only touch the DOM on a change: the cover watcher observes it.
    if (show === !stickEl.hasAttribute('hidden')) return;
    if (show) stickEl.removeAttribute('hidden');
    else { stickEl.setAttribute('hidden', ''); vec.x = vec.y = 0; setKnob(0, 0); }
  }

  // The stick belongs to the map: it shows only while the map itself is
  // what's on screen where the stick sits. Any panel, sheet, modal or
  // full-screen view above that spot (the Library, a workshop, the
  // settlement sheet, Dev Tools…) hides it — no list of ids to keep up to
  // date. Probes the spot the stick occupies (its CSS: left 14px, above the
  // tab bar), looking straight through the stick (elementsFromPoint).
  function stickCovered() {
    if (document.body.classList.contains('kw-overlay')) return true;
    var screen = byId('screen-game');
    if (!screen || !screen.classList.contains('active')) return true;
    // The stick sits above the places' bar (js/places.js), or the old tab bar.
    // (The places' chips are at the top of the view since the mockup.)
    var bar = document.querySelector('.kwp-bar') || document.querySelector('.kw-tabbar');
    var bottom = bar ? bar.getBoundingClientRect().top : window.innerHeight;
    var size = stickEl.offsetWidth || 104;
    var x = 14 + size / 2, y = bottom - 12 - size / 2;
    if (!(y > 0)) return true;
    var hits = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [document.elementFromPoint(x, y)];
    var hit = null;
    for (var i = 0; i < hits.length; i++) if (hits[i] && !stickEl.contains(hits[i])) { hit = hits[i]; break; }
    return !(hit && hit.closest && hit.closest('#map-frame'));
  }
  // Re-check whenever the page changes (throttled to one check a frame).
  var _coverPending = false;
  function watchStickCover() {
    var check = function () {
      if (_coverPending) return;
      _coverPending = true;
      window.requestAnimationFrame(function () {
        _coverPending = false;
        // Mid-drag the stick keeps going; it is re-checked when let go.
        if (stickEl && !stickEl.classList.contains('kw-active')) applyStickVisibility();
      });
    };
    new MutationObserver(check).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    window.addEventListener('resize', check);
    check();
  }

  function setKnob(dx, dy) {
    if (knobEl) knobEl.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  }

  function tick() {
    if (!vec.x && !vec.y) { raf = null; return; }
    acc.q += vec.x;
    acc.r += vec.y;
    var dq = acc.q > 0 ? Math.floor(acc.q) : Math.ceil(acc.q);
    var dr = acc.r > 0 ? Math.floor(acc.r) : Math.ceil(acc.r);
    if (dq || dr) {
      acc.q -= dq; acc.r -= dr;
      if (window.KWMap && window.KWMap.controller && window.KWMap.controller.pan) {
        window.KWMap.controller.pan(dq, dr);
      }
    }
    raf = window.requestAnimationFrame(tick);
  }
  function kick() { if (raf === null) raf = window.requestAnimationFrame(tick); }

  function buildStick() {
    stickEl = el('div', 'kw-stick');
    stickEl.id = 'kw-stick';
    stickEl.appendChild(el('div', 'kw-stick-base'));
    knobEl = el('div', 'kw-stick-knob');
    stickEl.appendChild(knobEl);

    stickEl.addEventListener('pointerdown', function (e) {
      if (!isMobile()) return;
      stickId = e.pointerId;
      stickEl.classList.add('kw-active');
      try { stickEl.setPointerCapture(e.pointerId); } catch (_) {}
      aim(e);
      e.preventDefault();
    });
    stickEl.addEventListener('pointermove', function (e) {
      if (e.pointerId !== stickId) return;
      aim(e);
      e.preventDefault();
    });
    var release = function (e) {
      if (e.pointerId !== stickId) return;
      stickId = null;
      stickEl.classList.remove('kw-active');
      setKnob(0, 0);
      vec.x = vec.y = 0;
      acc.q = acc.r = 0;
      try { stickEl.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    stickEl.addEventListener('pointerup', release);
    stickEl.addEventListener('pointercancel', release);
    return stickEl;
  }

  function aim(e) {
    var b = stickEl.getBoundingClientRect();
    var dx = e.clientX - (b.left + b.width / 2);
    var dy = e.clientY - (b.top + b.height / 2);
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d > MAXR) { dx = dx / d * MAXR; dy = dy / d * MAXR; d = MAXR; }
    setKnob(dx, dy);
    var mag = d < DEAD ? 0 : (d - DEAD) / (MAXR - DEAD);
    if (mag === 0) { vec.x = vec.y = 0; return; }
    var ang = Math.atan2(dy, dx);
    vec.x = Math.cos(ang) * mag * SPEED;
    vec.y = Math.sin(ang) * mag * SPEED;
    kick();
  }

  /* ── Integrations with existing game code ───────────────────────────── */

  function wireIntegrations() {
    // switchTab drives the sidebar's content; on mobile it should also raise
    // the sheet so the panel it just populated is actually visible. 'map' is
    // excluded — it means "show me the map", not "show me a panel".
    if (typeof window.switchTab === 'function' && !window.switchTab._kwShell) {
      var origSwitch = window.switchTab;
      window.switchTab = function (tab) {
        var r = origSwitch.apply(this, arguments);
        if (autoOpenAllowed() && tab !== 'map') {
          openSidebarSheet();
          if (tab === 'settlement') setActiveTab('settlement');
          else if (tab === 'citizens') setActiveTab('citizens');
        }
        return r;
      };
      window.switchTab._kwShell = true;
    }

    // Selecting a tile is an explicit request to see that tile — raise the
    // sheet. Drags never reach here (kwmap-core only fires the click path on a
    // real tap), so this can't fight panning.
    ['selectWorldTile', 'selectFogTile'].forEach(function (name) {
      var fn = window[name];
      if (typeof fn !== 'function' || fn._kwShell) return;
      var wrapped = function () {
        var r = fn.apply(this, arguments);
        if (autoOpenAllowed()) openSidebarSheet();
        return r;
      };
      wrapped._kwShell = true;
      window[name] = wrapped;
    });
  }

  /* Tavern-game affordances that the phone layout depends on. Both are
     delegated, because these games re-render their whole subtree on every
     state change. */
  function wireGameToggles() {
    document.addEventListener('click', function (e) {
      if (!isMobile() || !e.target.closest) return;

      // Squirrel: opponent chips collapse to save room, so a tap expands one to
      // show that player's stash (which is public information anyway). Skipped
      // when the row carries a targeting handler for the current phase — Fox's
      // Dare and Magpie put an onclick on it, and that must win — and when the
      // tap landed on a card, which has its own zoom handler.
      var opp = e.target.closest('.sq-others .sq-player');
      if (opp && !opp.hasAttribute('onclick') && !e.target.closest('.sq-card')) {
        opp.classList.toggle('kw-open');
        return;
      }

      // Briarwood Court: the Scribe's Ledger shows its latest line and expands
      // on tap. The class goes on <body> so a re-render can't collapse it
      // mid-read.
      if (e.target.closest('.bc-log-scribe')) {
        document.body.classList.toggle('kw-led-open');
      }
    }, false);
  }

  // Full-screen overlays (tavern, fishing, combat) must not have the tab bar
  // floating over them.
  function watchOverlays() {
    // Anything that takes over the whole screen. The shell's tab bar, floating
    // buttons and stick must not hover above these, and an open sheet must not
    // be left behind them. Several are created on demand rather than living in
    // index.html, so the body is watched for them appearing too.
    var ids = [
      'tavern-overlay', 'fishing-overlay', 'combat-modal',
      'sq-backdrop', 'bcmp-backdrop',   // (the settlement scene is Home now: a view, not an overlay)
      'clan-panel', 'chat-hub', 'clan-profile', 'market-panel', 'tw-overlay', 'kwop-modal',
      // R5: dialogs that go full screen on phones
      'diplomacy-modal', 'noticeboard-modal', 'quests-modal', 'away-report-modal', 'tier-upgrade-modal',
      'jn-overlay', 'rs-overlay', 'cr-overlay', 'cf-overlay', 'raid-sheet', 'call-sheet', 'community-modal', 'events-panel'
    ];
    var wasOpen = false;

    var sync = function () {
      var open = ids.some(function (id) {
        var n = byId(id);
        if (!n) return false;
        // A panel that fades in reads as hidden at the instant its class flips.
        if (n.classList.contains('open')) return true;
        var cs = window.getComputedStyle(n);
        return cs.display !== 'none' && cs.visibility !== 'hidden';
      });
      // KWWindow windows (js/window.js) need no id here: any open one counts.
      if (!open && document.querySelector('.kww-backdrop')) open = true;
      document.body.classList.toggle('kw-overlay', open);
      // Opening one should dismiss whatever sheet launched it, so the game
      // isn't sharing the screen with the More list.
      if (open && !wasOpen) closeSheets();
      wasOpen = open;
    };

    // A panel that fades out still reads as visible at the instant its class
    // flips, so check again once the fade ends (or shortly after, in case
    // there is no transition event): otherwise the page stays marked as
    // covered and the places' bar never comes back (the bell, 2026-11-13).
    var later = null;
    var syncSoon = function () {
      sync();
      if (later) clearTimeout(later);
      later = setTimeout(function () { later = null; sync(); }, 450);
    };
    document.addEventListener('transitionend', function (e) {
      if (e.target && e.target.id && ids.indexOf(e.target.id) >= 0) sync();
    }, true);
    var attrMo = new MutationObserver(syncSoon);
    var attach = function () {
      ids.forEach(function (id) {
        var n = byId(id);
        if (n && !n._kwWatched) {
          n._kwWatched = true;
          attrMo.observe(n, { attributes: true, attributeFilter: ['style', 'class'] });
        }
      });
    };
    attach();

    new MutationObserver(function () { attach(); sync(); })
      .observe(document.body, { childList: true });

    sync();
  }

  /* ── Boot ───────────────────────────────────────────────────────────── */

  function boot() {
    build();
    syncShellClass();
    // Arm auto-open only once the player actually touches something, so the
    // game opens on a clean full-screen map rather than behind a sheet.
    var arm = function () { _ready = true; };
    document.addEventListener('pointerdown', arm, { once: true, capture: true });
    document.addEventListener('keydown', arm, { once: true, capture: true });
    // Rotation / resize flips the shell on and off without a teardown, since
    // every rule hangs off body.kw-shell.
    if (MQ.addEventListener) MQ.addEventListener('change', syncShellClass);
    else if (MQ.addListener) MQ.addListener(syncShellClass);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  // Lights the More tab's dot while any community-bar button carries a
  // .has-dot badge (e.g. a pending clan invite). Features call this after
  // toggling their own button's badge.
  function syncBadges() {
    var bar = byId('kw-tabbar');
    if (!bar) return;
    var more = bar.querySelector('.kw-tab[data-tab="more"]');
    if (more) more.classList.toggle('has-dot', !!document.querySelector('.community-bar .comm-btn.has-dot'));
  }

  window.KWShell = {
    openMore: function () { buildMoreBody(byId('kw-more-body')); openMoreSheet(); },
    syncBadges: syncBadges,
    openPanel: openSidebarSheet,
    close: closeSheets,
    setStick: setStickEnabled
  };
})(window, document);
