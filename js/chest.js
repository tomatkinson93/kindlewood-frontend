// ════════════════════════════════════════════════════════════════════════
//  KWChest — opening a chest (docs/DUNGEONS.md §20.3).
//
//  A chest sits in the middle of the screen, rocking and hopping. Tapped, it
//  bursts open, light pours out of it, and a reel of shadowed pieces spins
//  in the light, slows and stops: the last shadow takes its colour and is
//  what the party won. The rarer the piece, the bigger the show: more rays,
//  more sparks, a flash and rings for the purple things, and the screen
//  itself shakes for the orange ones.
//
//  Nothing is decided here. The server settled what the chest holds the
//  moment it was found (lib/dungeon_loot.js there) and sends the reel too:
//  this is only the opening of it.
//
//    KWChest.open(chest, { where }) → Promise, resolved when it is put away
//      chest: { kind: 'wooden' | 'iron' | 'gilded', chest: { name, icon },
//               name, icon, rarity, reel: [{ icon, rarity }, …] }
//    KWChest.html(chest, opts)       the screen as a string (for the proofs)
//    KWChest.plan(chest, reduced)    how long each part lasts, and how big the show is
// ════════════════════════════════════════════════════════════════════════
(function (global) {
  'use strict';
  const doc = global.document;
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
  const WORDS = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' };
  const KINDS = { wooden: 'A wooden chest', iron: 'An iron-bound chest', gilded: 'A gilded chest' };
  const CELL = 96;      // the height of one piece on the reel, in px (css/chest.css --kwch-cell)
  const rank = r => Math.max(0, RARITIES.indexOf(r));
  const sfx = f => { try { if (typeof global.playSfx === 'function') global.playSfx(f); } catch (e) { /* no sound */ } };
  const still = () => { try { return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };

  // How long each part lasts (ms) and how big the show is, by how rare the piece is.
  function plan(chest, reduced) {
    const r = rank(chest && chest.rarity);
    if (reduced) return { burst: 0, spin: 0, settle: 0, sparks: 0, rays: r >= 2, flash: false, rings: 0, quake: false, rank: r };
    return {
      burst: 650,                              // the lid flies up and the light comes
      spin: 2400 + r * 450,                    // the reel: the rarer, the longer it keeps you
      settle: 350,                             // the last shadow holds a breath before it shows itself
      sparks: [8, 14, 24, 40, 70][r],
      rays: r >= 1, flash: r >= 3, rings: [0, 0, 1, 2, 3][r], quake: r >= 4, rank: r,
    };
  }
  // What a piece is and does, in a line: "Weapon · Combat +7" (the server's `about`: slot, stats, says).
  const cap = t => String(t || '').replace(/_/g, ' ').replace(/^./, m => m.toUpperCase());
  function aboutLine(about) {
    const a = about || {}, stats = Object.entries(a.stats || {}).filter(([, v]) => Number(v)).map(([k, v]) => `${cap(k)} ${Number(v) > 0 ? '+' : ''}${Number(v)}`);
    return [a.slot ? cap(a.slot) : '', stats.join(', ')].filter(Boolean).join(' · ');
  }
  // A boss's own named piece (the server's lib/dungeon_loot.js NAMED): whose it was, in a line.
  const namedLine = c => (c && c.named ? `${c.named.name || 'A boss'}'s own. Only that chest gives it.${c.named.first ? ' Your town\'s first.' : ''}` : '');
  // The bubble shown over a piece: its name and rarity, that line, and its own words.
  function bubbleHtml(c) {
    const line = aboutLine(c && c.about), says = (c && c.about && c.about.says) || '', own = namedLine(c);
    if (!line && !says && !own) return '';
    return `<span class="kwch-bubble" role="tooltip"><b>${esc(c.name || '')}</b>${own ? `<span class="kwch-bubble-own">${kwi('crest')} ${esc(own)}</span>` : ''}${line ? `<span class="kwch-bubble-line">${esc(line)}</span>` : ''}${says ? `<span class="kwch-bubble-says">${esc(says)}</span>` : ''}</span>`;
  }
  const reelOf = c => (Array.isArray(c && c.reel) && c.reel.length ? c.reel : [{ icon: (c && c.icon) || '📦', rarity: (c && c.rarity) || 'common' }]);
  function html(chest, opts) {
    const c = chest || {}, o = opts || {}, kind = KINDS[c.kind] ? c.kind : 'wooden', rar = RARITIES.includes(c.rarity) ? c.rarity : 'common';
    const title = (c.chest && c.chest.name) ? c.chest.name : KINDS[kind];
    return `<div class="kwch is-waiting is-${kind} kwch-${rar}" role="dialog" aria-modal="true" aria-label="${esc(KINDS[kind])}" tabindex="-1" style="--kwch-n:${reelOf(c).length}">`
      + `<button type="button" class="kwch-skip" data-kwch="skip">Skip</button>`
      + `<div class="kwch-flash" aria-hidden="true"></div>`
      + `<div class="kwch-stage">`
      + `<div class="kwch-rays" aria-hidden="true"></div>`
      + `<div class="kwch-rings" aria-hidden="true"><i></i><i></i><i></i></div>`
      + `<div class="kwch-sparks" aria-hidden="true"></div>`
      + `<div class="kwch-head"><h2 class="kwch-title">${esc(title)}</h2>${o.where ? `<p class="kwch-where">${esc(o.where)}</p>` : ''}</div>`
      // The reel: shadows of pieces, in a window one piece tall, above the open chest.
      + `<div class="kwch-reel" aria-hidden="true"><div class="kwch-strip">`
      + reelOf(c).map((x, i, all) => `<span class="kwch-piece kwch-${RARITIES.includes(x.rarity) ? x.rarity : 'common'}${i === all.length - 1 ? ' is-won' : ''}">${(x.icon ? esc(x.icon) : kwi('crate'))}</span>`).join('')
      + `</div></div>`
      // Hovering it (or tabbing to it; always, on a touch screen) shows a bubble that says what the piece does.
      + `<div class="kwch-won" role="status" aria-live="polite" tabindex="0"><b class="kwch-won-name">${esc(c.name || 'Something')}</b><i class="kwch-won-rarity">${c.named ? kwi('crest') + ' ' : ''}${esc(WORDS[rar])}${c.named ? ` · ${esc((c.named.name || '').split(',')[0])}'s own` : ''}</i>${bubbleHtml(c)}</div>`
      + `<div class="kwch-beam" aria-hidden="true"></div>`
      // The chest itself: a lid, a body with its bands, a lock. It is the button that opens it.
      + `<div class="kwch-seat"><button type="button" class="kwch-chest" data-kwch="open" aria-label="Open the chest"><span class="kwch-lid"><i></i></span><span class="kwch-body"><i></i><i></i></span><span class="kwch-lock"></span></button>`
      + `<p class="kwch-hint">Tap the chest to open it</p></div>`
      + `<div class="kwch-foot"><button type="button" class="kw-btn primary kwch-take" data-kwch="take">Take it</button></div>`
      + `</div></div>`;
  }
  // Sparks thrown out from the chest: each a dot with its own direction, reach and delay (set as CSS variables).
  function sparksHtml(n, seed) {
    let s = (seed >>> 0) || 1; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    let out = '';
    for (let i = 0; i < n; i++) {
      const a = Math.round(rnd() * 360), far = 90 + Math.round(rnd() * 240), d = Math.round(rnd() * 500), size = 3 + Math.round(rnd() * 5);
      out += `<i style="--a:${a}deg;--far:${far}px;--d:${d}ms;--sz:${size}px"></i>`;
    }
    return out;
  }

  let _open = null;
  function open(chest, opts) {
    if (!doc || !doc.body) return Promise.resolve();
    if (_open) return _open.then(() => open(chest, opts));
    _open = new Promise(resolve => {
      const host = doc.createElement('div');
      host.className = 'kwch-host';
      host.innerHTML = html(chest, opts);
      doc.body.appendChild(host);
      const root = host.firstElementChild, strip = root.querySelector('.kwch-strip'), sparks = root.querySelector('.kwch-sparks');
      const p = plan(chest, still()), n = reelOf(chest).length, timers = [];
      const was = doc.activeElement;
      let phase = 'waiting';
      const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
      const set = cls => { root.classList.remove('is-waiting', 'is-opening', 'is-spinning', 'is-settling', 'is-revealed'); root.classList.add(cls); phase = cls.slice(3); };
      function reveal() {
        timers.splice(0).forEach(clearTimeout);
        strip.style.transition = 'none';
        strip.style.transform = `translateY(${-(n - 1) * CELL}px)`;
        set('is-revealed');
        if (p.sparks) sparks.innerHTML = sparksHtml(p.sparks, n * 7919 + p.rank);
        if (p.quake) root.classList.add('is-quake');
        sfx(p.rank >= 3 ? 'fishcatch.wav' : 'bowl.wav');
        const take = root.querySelector('.kwch-take'); if (take) { try { take.focus(); } catch (e) { /* no focus */ } }
      }
      function start() {
        if (phase !== 'waiting') return;
        set('is-opening'); sfx('card-flip.wav');
        if (!p.spin) return reveal();
        later(() => {
          set('is-spinning'); sfx('reel.wav');
          // The reel runs from its first shadow to its last and slows as it comes to it.
          strip.style.transition = `transform ${p.spin}ms cubic-bezier(.12, .62, .1, 1)`;
          strip.style.transform = `translateY(${-(n - 1) * CELL}px)`;
          later(() => { set('is-settling'); later(reveal, p.settle); }, p.spin);
        }, p.burst);
      }
      function done() {
        timers.splice(0).forEach(clearTimeout);
        doc.removeEventListener('keydown', key, true);
        root.classList.add('is-leaving');
        setTimeout(() => { try { host.remove(); } catch (e) { /* gone */ } try { if (was && was.focus) was.focus(); } catch (e) { /* gone */ } _open = null; resolve(); }, p.spin ? 220 : 0);
      }
      function key(ev) {
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); if (phase === 'revealed') done(); else reveal(); }
        else if ((ev.key === 'Enter' || ev.key === ' ') && phase === 'waiting') { ev.preventDefault(); ev.stopPropagation(); start(); }
      }
      root.addEventListener('click', ev => {
        const t = ev.target.closest('[data-kwch]'), a = t && t.getAttribute('data-kwch');
        if (a === 'open') start();
        else if (a === 'skip') { if (phase === 'revealed') done(); else reveal(); }
        else if (a === 'take' && phase === 'revealed') done();
      });
      doc.addEventListener('keydown', key, true);
      try { root.focus(); } catch (e) { /* no focus */ }
    });
    return _open;
  }

  global.KWChest = { open, html, plan, aboutLine, bubbleHtml, namedLine, RARITIES, WORDS, _sparksHtml: sparksHtml, _cell: CELL };
})(typeof window !== 'undefined' ? window : globalThis);
