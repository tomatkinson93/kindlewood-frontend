// ══════════════════════════════════════════════════════════════════════════
//  tactics — the tactics battle's screen (docs/TACTICS.md).
//
//  A full-screen scene: an isometric board drawn on a canvas, the party's
//  citizens as their villager sprites, creatures as their icons. The rules
//  are js/tactics-engine.js; this file draws, listens and animates.
//
//  A turn on screen: the unit whose turn it is has a gold marker. Blue tiles
//  are where it can walk. The buttons below are its abilities; choosing one
//  marks who it can reach. With a mouse a click acts at once (hovering shows
//  what it would do); on a touch screen the first tap shows what it would do
//  and a second tap (or Confirm) does it.
//
//  Started from Dev Tools → 💀 Dungeons (devMount). The server keeps the
//  battle (/api/tactics/battles): every choice is played here at once and
//  sent there in order, where the same rules check it. A battle left
//  part-played is picked up where it was.
//
//  Exports: KWTactics { start, close, devMount, _state, _geom, _tapTile, … }.
// ══════════════════════════════════════════════════════════════════════════
(function (global) {
  'use strict';
  const doc = global.document;
  const E = () => global.KWTacticsEngine;
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const toast = (m, t) => { if (typeof global.showToastNotification === 'function') global.showToastNotification(m, t || 'default'); };
  const now = () => (global.performance ? global.performance.now() : Date.now());
  const still = () => !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // mode: 'idle' (choose where to walk or what to do), 'target' (an ability is chosen) or
  // 'face' (the turn is ending: which way to look; faceAim is the way shown).
  // pick: the tile tapped once and waiting for a second tap. info: a unit being looked at.
  const S = { open: false, setup: null, opts: null, state: null, view: {}, floats: [], fx: [], cast: null, shake: 0, mode: 'idle', ability: null, pick: null, hover: null, cursor: null,
    info: null, tab: {}, menu: { id: null, key: '' }, defend: false, busy: false, pointer: 'mouse', rot: 0, faceAim: null, started: 0, ended: 0, raf: 0, banner: null, el: null, canvas: null, ctx: null, round: 1 };
  // scale = base (the whole board fits) × zoom (1 to ZOOM_MAX); px, py: how far the board has been dragged.
  const G = { tw: 64, th: 32, lift: 16, scale: 1, base: 1, zoom: 1, px: 0, py: 0, ox: 0, oy: 0, w: 0, h: 0, dpr: 1 };
  const ZOOM_MAX = 3.2;

  // ── The board's colours (drawn on a canvas, so they live here) ────────────
  const GROUND = {
    grass: { top: ['#7fae52', '#86b558', '#78a84d'], left: '#5a7f3a', right: '#4a6c30' },
    mud:   { top: ['#8a7a52', '#84744c', '#907f58'], left: '#63573a', right: '#52482f' },
    stone: { top: ['#a39c8e', '#aaa396', '#9c9587'], left: '#7a7468', right: '#666056' },
    water: { top: ['#4f8fc4', '#5797ca', '#4a89bd'], left: '#3a6d98', right: '#305c82' },
    // Ground that slows (the engine's "Ground" rule), and what winter makes of water.
    shallows: { top: ['#79b0d2', '#82b7d7', '#72aacd'], left: '#4f86a8', right: '#437592' },
    mire:     { top: ['#5f5238', '#665840', '#594c33'], left: '#463c28', right: '#3a3120' },
    snow:     { top: ['#eef3f6', '#e6edf2', '#f4f7f9'], left: '#b9c6cf', right: '#a3b2bd' },
    ice:      { top: ['#bfe0ee', '#c8e6f2', '#b6d9e9'], left: '#86b3c7', right: '#739fb3' },
    // A landmark's own ground: the planks of a bridge or a jetty, and a ford of rapids.
    bridge:   { top: ['#a67c4e', '#ad8354', '#9f7548'], left: '#6f5030', right: '#5c4227' },
    rapids:   { top: ['#8fc4e0', '#9acbe5', '#86bcd9'], left: '#4f86a8', right: '#437592' },
    // Indoors (a boss's lair): flagstones, and the trodden earth inside a hollow tree.
    flag:     { top: ['#7d7b86', '#85838e', '#75737e'], left: '#56545e', right: '#47454e' },
    earth:    { top: ['#6f5a40', '#776147', '#67533a'], left: '#4c3d2a', right: '#3f3222' },
  };
  // The faces of a raised tile: [left top, right top, left bottom, right bottom]. Earth under grass, darker stone under stone.
  const FACE = { grass: ['#7a5a3a', '#5e442c', '#3a2c1e', '#2a2016'], mud: ['#6a5a3c', '#54472e', '#352c1c', '#281f14'], stone: ['#858073', '#6c675c', '#4c483f', '#3c3932'], earth: ['#5e4a34', '#4a3a28', '#30261a', '#241c13'] };
  const GROUND_PLAIN = { flag: true, earth: true, water: true, shallows: true, snow: true, ice: true, mire: true, bridge: true, rapids: true };      // ground that takes no tufts or pebbles
  // What is behind the board: dusk over open country; in a lair, the dark of the place.
  const SKY = { open: ['#31465c', '#3a3a36', '#1d150d'], lair: ['#15131c', '#1c1a22', '#0c0a0e'], dark: ['#07070c', '#0d0c14', '#040406'],
    // Out of doors, by the time of day and the weather (the engine's "Sky").
    day: ['#5d8fb5', '#6f8f86', '#27301f'], dusk: ['#5a4a66', '#8a5a48', '#241812'], night: ['#0d1430', '#141a2c', '#06080f'], rain: ['#4a5560', '#454a4c', '#1a1c1c'], fog: ['#8d979c', '#7d8588', '#3a3e3f'] };
  const skyOf = () => { const k = S.state && S.state.map && S.state.map.sky; return k || { weather: 'clear', time: 'day' }; };
  const SKY_WORDS = { rain: ['🌧️', 'Rain', 'A shot loosed from more than three tiles away does 15% less, and fires are out.'], fog: ['🌫️', 'Fog', 'Nobody aims further than three tiles.'],
    night: ['🌙', 'Night', 'Nobody aims further than four tiles unless they carry a light, stand beside someone who does, or stand within two tiles of a fire.'], dusk: ['🌆', 'Dusk', 'The light is going. Nothing else changes.'] };
  // The season the map was made for colours the open ground and the trees.
  const SEASON_GROUND = {
    spring: { grass: { top: ['#8cc060', '#94c767', '#85b95a'], left: '#628a40', right: '#527634' } },
    autumn: { grass: { top: ['#a39a4c', '#aba253', '#9b9246'], left: '#746d36', right: '#625c2c' } },
    winter: {
      grass: { top: ['#b9c9b4', '#c2d0bd', '#b1c2ad'], left: '#8a9a86', right: '#768673' },
      mud:   { top: ['#a39a88', '#aba290', '#9b9280'], left: '#786f60', right: '#665e51' },
      stone: { top: ['#bcbcb8', '#c4c4c0', '#b4b4b0'], left: '#8e8e8a', right: '#7a7a76' },
    },
  };
  const LEAVES = ['#c8642a', '#d98a2b', '#b5451f', '#e0a83a'];
  const TREE = {
    spring: [[0, -24, 15, '#5a9a4a'], [-8, -30, 11, '#6fb05c'], [8, -31, 11, '#6fb05c'], [0, -39, 11, '#8cc474'], [-6, -27, 2.2, '#f3c6d8'], [7, -34, 2.2, '#f3c6d8'], [1, -41, 2.2, '#f7dbe6']],
    summer: [[0, -24, 15, '#3f7a3a'], [-8, -30, 11, '#4b8a43'], [8, -31, 11, '#4b8a43'], [0, -39, 11, '#5c9c50']],
    autumn: [[0, -24, 15, '#b5651d'], [-8, -30, 11, '#c9772b'], [8, -31, 11, '#c0492b'], [0, -39, 11, '#d98a2b']],
    winter: [[0, -24, 14, '#8b958f'], [-8, -30, 10, '#dfe7ec'], [8, -31, 10, '#dfe7ec'], [0, -39, 10, '#f1f5f8']],
  };
  // The seasons and the kinds of ground, in words (the rules are the engine's).
  const SEASON = {
    spring: ['Spring', '🌱', 'The stream runs high and keeps one ford; there is mud after the thaw.'],
    summer: ['Summer', '☀️', 'The land as it is.'],
    autumn: ['Autumn', '🍂', 'Leaves lie under the trees: stand still on them to hide.'],
    winter: ['Winter', '❄️', 'Water is ice and can be walked; drifts of snow slow the way.'],
  };
  const COVER_SAYS = 'cover: whoever stands beside one takes a quarter less from shots that come from its side';
  const KIND = {
    tree: ['Tree', '🌳', COVER_SAYS], rock: ['Rock', '🪨', COVER_SAYS], pillar: ['Pillar', '🏛️', COVER_SAYS], root: ['Root', '🪵', COVER_SAYS], water: ['Water', '💧', 'cannot be crossed'],
    shallows: ['Shallows', '🌊', 'two steps to wade into'], mire: ['Mire', '🟤', 'two steps to walk into'], snow: ['Deep snow', '❄️', 'two steps to walk into'],
    ice: ['Ice', '🧊', 'frozen hard: it walks as open ground'],
    leaves: ['Fallen leaves', '🍂', 'end a turn here without moving or striking and you are hidden: no foe further than one tile away can single you out'],
    // Landmarks, hazards and what can be broken (the engine's "Hazards", "Breakables").
    tent: ['Tent', '⛺', COVER_SAYS], crate: ['Crate', '📦', 'cover, and in the way: strike it and it breaks'], barrel: ['Barrel', '🛢️', 'cover, and in the way: strike it and it bursts on everyone within a tile, friend and foe, and leaves a fire'],
    fire: ['Fire', '🔥', 'cannot be walked into; a unit shoved into it burns, and burns again each turn it stays; at night it lights those within two tiles'],
    bramble: ['Brambles', '🌿', 'two steps to walk into, and whoever ends a turn in them is scratched'], rapids: ['Rapids', '🌀', 'two steps to wade into, and whoever ends a turn in them is carried a tile downstream'],
    bridge: ['Bridge', '🪵', 'the dry way over the water'],
  };
  const seasonOf = () => (S.state && S.state.map && SEASON[S.state.map.season] ? S.state.map.season : 'summer');
  // Where the battle is, in three parts: [name, icon, a line about it]. A boss's lair, or the season out of doors.
  const lairOf = () => { const m = S.state && S.state.map, L = m && m.lair && E().LAIRS[m.lair]; return L ? [L.name, '🏰', L.says] : null; };
  const placeOf = () => lairOf() || SEASON[seasonOf()];
  // The boss on the board, if there is one with a trick.
  const bossOf = () => (S.state ? S.state.units.find(u => u.side === 'enemy' && u.trick) : null) || null;
  // A boss's second form (the engine's "Second form"): when it comes, in words; and the line that tells of it.
  const formWhen = u => (u.form && u.form.on === 'rise' ? 'as it rises' : 'at half health');
  const formSays = u => (u.formed ? `Its second form, now: ${u.form.says}` : `Its second form, ${formWhen(u)}: ${u.form.says}`);
  // The teaching dungeon (the server's lib/dungeon_quests.js LESSON): what this fight teaches, in a few lines.
  const lessonOf = () => (S.setup && S.setup.lesson && S.setup.lesson.title ? S.setup.lesson : null);
  const lessonHtml = () => { const l = lessonOf(); return l ? `<span class="kwtc-ground-k is-lesson">📖 <b>${esc(l.title)}</b> ${esc(l.text)}</span>` : ''; };
  // One note of the placing screen: an icon and a word or two; its bubble says the rest. cls: 'is-curse', 'is-boss' …
  const noteHtml = (icon, label, title, text, cls) => `<button type="button" class="kwtc-note${cls ? ' ' + cls : ''}" aria-label="${esc(title)}: ${esc(text)}"><span class="kwtc-note-i" aria-hidden="true">${esc(icon)}</span><span class="kwtc-note-l">${esc(label)}</span>`
    + `<span class="kwtc-note-tip" role="tooltip"><b>${esc(icon)} ${esc(title)}</b>${esc(text)}</span></button>`;
  // The notes of a fight: bonds, what the run carries, the boss's trick, its second form and that it is hard to hold,
  // and the ground of this field. cover, kinds: the cover and the other kinds of ground the field has.
  function notesHtml(st, cover, kinds) {
    const out = [], boss = bossOf(), names = st.units.map(o => o.name.split(' ')[0]), short = o => (names.filter(n => n === o.split(' ')[0]).length > 1 ? o : o.split(' ')[0]);
    const seen = new Set(), pairs = [];
    for (const o of st.units) for (const b of o.bond_info || []) { const key = [o.citizen_id, b.id].sort().join(':'); if (!seen.has(key)) { seen.add(key); pairs.push(`${short(o.name)} and ${short(b.name)} (${b.kind_name.toLowerCase()})`); } }
    if (pairs.length) out.push(noteHtml('🤝', `Bonds ×${pairs.length}`, 'Bonds', `${pairs.join(', ')}. Side by side, each takes a tenth less from every hit.`, 'is-bond'));
    for (const c of S.setup.carried || []) out.push(noteHtml(c.icon || '🎒', c.name, `${c.name}${c.kind === 'curse' ? ' (a curse)' : c.kind === 'blessing' ? ' (a blessing)' : ''}`, `Carried into this fight. ${c.says || ''}`, c.kind === 'curse' ? 'is-curse' : 'is-carried'));
    if (boss) out.push(noteHtml(boss.trick.icon || '👑', boss.trick.name, `${boss.name}: ${boss.trick.name}`, boss.trick.says || '', 'is-boss'));
    if (boss && boss.form) out.push(noteHtml(boss.form.icon || '🌓', 'Second form', `Second form, ${formWhen(boss)}: ${boss.form.name}`, boss.form.says || '', 'is-boss'));
    if (boss && boss.steady) out.push(noteHtml('⚓', 'Hard to hold', 'Hard to hold', HOLD_SAYS, 'is-boss'));
    // Where this is: the landmark of the field, and the sky over it.
    const m = st.map || {}, sky = m.sky || {};
    if (m.feature) out.push(noteHtml({ camp: '🏕️', stones: '🗿', tower: '🏚️', pond: '🪷', bridge: '🌉' }[m.feature.key] || '📍', m.feature.name.replace(/^A |^An /, '').replace(/^./, x => x.toUpperCase()), m.feature.name, m.feature.says, 'is-place'));
    for (const key of [sky.weather, sky.time]) if (SKY_WORDS[key]) out.push(noteHtml(SKY_WORDS[key][0], SKY_WORDS[key][1], SKY_WORDS[key][1], SKY_WORDS[key][2], 'is-place'));
    if (cover.length) out.push(noteHtml(KIND[cover[0]][1], 'Cover', cover.map(k => KIND[k][0]).join(', '), COVER_SAYS.replace(/^cover: /, '').replace(/^./, m => m.toUpperCase()) + '.'));
    for (const k of kinds) out.push(noteHtml(KIND[k][1], KIND[k][0], KIND[k][0], KIND[k][2].replace(/^./, m => m.toUpperCase()) + '.'));
    out.push(noteHtml('⛰', 'High ground', 'High ground', 'A blow from above does 15% more; a shot 15% more for each level, and it reaches further.'));
    return `<div class="kwtc-notes" role="group" aria-label="About this fight">${out.join('')}</div>`;
  }
  // Hard to hold (the engine's rule of that name): what it is, and how things stand with this one right now.
  const HOLD_SAYS = 'A stun or a shove works once, then not again until it has begun two turns of its own. Stuns do not add up on it.';
  const firmNow = u => { const f = (u && u.firm) || {}, n = k => (f[k] || 0) > 0, stunned = ((u && u.st && u.st.stun) || 0) > 0;
    return [n('stun') || stunned ? 'cannot be stunned again yet' : '', n('push') ? 'cannot be shoved again yet' : ''].filter(Boolean).join('; '); };
  // What the ground at a tile does, in a line; '' for open ground with nothing beside it.
  function groundNote(x, y) {
    const e = E(), m = S.state.map, t = e.tileAt(m, x, y);
    if (!t) return '';
    if (KIND[t.t]) return `${KIND[t.t][1]} ${KIND[t.t][0]}: ${KIND[t.t][2]}.`;
    if (e.DIR_KEYS.some(d => { const o = e.tileAt(m, x + e.DIRS[d][0], y + e.DIRS[d][1]); return o && e.COVER[o.t]; })) return '🌳 Beside cover: a quarter less from shots that come from that side.';
    return '';
  }
  const INK = 'rgba(30, 20, 10, 0.28)';
  const TINT = { move: 'rgba(100, 180, 255, 0.24)', path: 'rgba(255, 255, 255, 0.5)', range: 'rgba(255, 214, 120, 0.2)', foe: 'rgba(240, 90, 70, 0.55)', friend: 'rgba(120, 220, 140, 0.55)', danger: 'rgba(240, 90, 70, 0.26)' };
  const TEAM = { player: '#f0cf7a', enemy: '#e0705f' };
  const CLASS_COLOUR = { guard: '#7fa3c9', archer: '#8fc070', wizard: '#b18ae0', hearthkeeper: '#f0a058', villager: '#cdb48a', creature: '#e0705f' };
  const STATUS = { weak: ['Weak', '↓'], vulnerable: ['Vulnerable', '◎'], slow: ['Slowed', '🐌'], poison: ['Poisoned', '☠'], stun: ['Stunned', '💫'], bold: ['Emboldened', '⬆'],
    // The defences that are not block (the engine's "Defences"): how many turns are left of each.
    ward: ['Warded', '🔰'], dodge: ['Ready to dodge', '💨'], share: ['Hurt shared', '🤞'], regen: ['Mending', '💗'] };
  // What one of those defences does, in words. o: the ability, or a forecast line (wardPct, dodgePct, sharePct in hundredths there).
  const pctOf = (o, k) => { const v = o && o[k]; return v == null ? null : v <= 1 ? Math.round(v * 100) : Math.round(v); };
  function guardText(k, n, o) {
    if (k === 'ward') return `${pctOf(o, 'wardPct') || 25}% less from every hit for ${n} turn${n === 1 ? '' : 's'}${o && o.wardChill ? ', and whoever strikes them up close is slowed' : ''}`;
    if (k === 'dodge') return (pctOf(o, 'dodgePct') == null || pctOf(o, 'dodgePct') >= 100) ? 'the next blow or shot at them misses' : `the next blow or shot at them does ${100 - pctOf(o, 'dodgePct')}%`;
    if (k === 'cover') return 'until your next turn, hits aimed at them land on you (within two tiles)';
    if (k === 'share') return `for ${n} turns you take ${pctOf(o, 'sharePct') || 50}% of every hit on them`;
    if (k === 'regen') return `${n} health back at the start of each of their next three turns`;
    if (k === 'cleanse') return 'weakness, vulnerability, slowness and poison are burned off';
    return null;
  }

  // ── Geometry ──────────────────────────────────────────────────────────────
  // The board can be turned a quarter at a time (S.rot), because a hill in
  // front hides what stands behind it. view(x, y): where a tile sits on the
  // turned board; turn(dx, dy): a direction, turned the same way.
  function view(x, y) {
    const m = S.state.map, W = m.w - 1, H = m.h - 1;
    switch (S.rot & 3) { case 1: return [H - y, x]; case 2: return [W - x, H - y]; case 3: return [y, W - x]; default: return [x, y]; }
  }
  function turn(dx, dy, back) {
    switch ((back ? 4 - S.rot : S.rot) & 3) { case 1: return [-dy, dx]; case 2: return [-dx, -dy]; case 3: return [dy, -dx]; default: return [dx, dy]; }
  }
  const depth = (x, y) => { const v = view(x, y); return v[0] + v[1]; };
  // The top corner of a tile's face on the canvas, in CSS pixels.
  function tileXY(x, y, h) {
    const v = view(x, y);
    return { x: G.ox + (v[0] - v[1]) * G.tw / 2 * G.scale, y: G.oy + (v[0] + v[1]) * G.th / 2 * G.scale - (h || 0) * G.lift * G.scale };
  }
  // The middle of the face of the tile a unit stands on (fractions allowed, while walking).
  function standXY(vx, vy) {
    const m = S.state.map, e = E();
    const hAt = (x, y) => { const t = e.tileAt(m, Math.max(0, Math.min(m.w - 1, x)), Math.max(0, Math.min(m.h - 1, y))); return t ? t.h : 0; };
    const x0 = Math.floor(vx), y0 = Math.floor(vy), fx = vx - x0, fy = vy - y0;
    const h = hAt(x0, y0) * (1 - fx) * (1 - fy) + hAt(x0 + 1, y0) * fx * (1 - fy) + hAt(x0, y0 + 1) * (1 - fx) * fy + hAt(x0 + 1, y0 + 1) * fx * fy;
    const p = tileXY(vx, vy, h);
    return { x: p.x, y: p.y + G.th / 2 * G.scale };
  }
  function layout() {
    if (!S.canvas || !S.state) return;
    const wrap = S.canvas.parentNode, cw = wrap.clientWidth, ch = wrap.clientHeight, m = S.state.map;
    const peak = Math.max(...m.tiles.map(t => t.h));
    const bw = (m.w + m.h) * G.tw / 2, head = 58, foot = 22;
    const bh = (m.w + m.h) * G.th / 2 + peak * G.lift + head + foot;
    G.base = Math.max(0.3, Math.min(2.4, Math.min((cw - 8) / bw, (ch - 8) / bh)));
    G.scale = G.base * G.zoom;
    G.dpr = Math.min(2, global.devicePixelRatio || 1);
    G.w = cw; G.h = ch;
    const pw = Math.round(cw * G.dpr), ph = Math.round(ch * G.dpr);
    const resized = S.canvas.width !== pw || S.canvas.height !== ph;
    if (resized) { S.canvas.width = pw; S.canvas.height = ph; S.canvas.style.width = cw + 'px'; S.canvas.style.height = ch + 'px'; }
    // Dragging: the board may slide until its middle is a quarter of the box from an edge, and no further.
    const lx = Math.max(0, (bw * G.scale - cw) / 2 + cw * 0.25), ly = Math.max(0, (bh * G.scale - ch) / 2 + ch * 0.25);
    if (G.zoom <= 1.001) { G.px = 0; G.py = 0; }
    G.px = Math.max(-lx, Math.min(lx, G.px)); G.py = Math.max(-ly, Math.min(ly, G.py));
    G.ox = (cw - bw * G.scale) / 2 + ((S.rot & 1) ? m.w : m.h) * G.tw / 2 * G.scale + G.px;
    G.oy = (ch - bh * G.scale) / 2 + (head + peak * G.lift) * G.scale + G.py;
    // Resizing a canvas wipes it: draw at once, so there is never an empty frame (it showed as a flash).
    if (resized && S.ctx) draw(now());
  }
  // Zoom to z, keeping the point of the board under (sx, sy) where it is.
  function zoomAt(z, sx, sy) {
    const z0 = G.zoom, z1 = Math.max(1, Math.min(ZOOM_MAX, z));
    if (Math.abs(z1 - z0) < 1e-4) return;
    const cx = G.w / 2 + G.px, cy = G.h / 2 + G.py;
    G.px = sx - (sx - cx) * z1 / z0 - G.w / 2; G.py = sy - (sy - cy) * z1 / z0 - G.h / 2;
    G.zoom = z1;
    layout();
  }
  const zoomBy = f => zoomAt(G.zoom * f, G.w / 2, G.h / 2);
  // Every tile, the farthest from the viewer first (as the board is turned now).
  function tilesByDepth() {
    const m = S.state.map, out = [];
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) out.push({ x, y, d: depth(x, y) });
    return out.sort((a, b) => a.d - b.d);
  }
  // What is under a point: the tile whose face it is on (nearest the viewer
  // first), and the unit whose body it is on. A body stands above its tile and
  // so covers the tile behind it; tileAtPoint decides which the player means.
  function underPoint(px, py) {
    const m = S.state.map, k = G.scale;
    let face = null, body = null;
    for (const q of tilesByDepth().reverse()) {
      const t = m.tiles[q.y * m.w + q.x], p = tileXY(q.x, q.y, t.h);
      if (Math.abs(px - p.x) / (G.tw / 2 * k) + Math.abs(py - (p.y + G.th / 2 * k)) / (G.th / 2 * k) <= 1) { face = { x: q.x, y: q.y }; break; }
    }
    const units = Object.values(S.view).filter(v => !v.gone && !v.lying).sort((a, b) => depth(b.x, b.y) - depth(a.x, a.y));
    for (const v of units) {
      const p = standXY(v.x, v.y);
      if (Math.abs(px - p.x) <= 13 * k && py <= p.y + 6 * k && py >= p.y - 44 * k) { body = { x: Math.round(v.x), y: Math.round(v.y), upper: py < p.y - 11 * k }; break; }
    }
    return { face, body };
  }
  // A tile the player could mean by tapping it now: with an ability chosen,
  // one it can be aimed at; otherwise one with someone on it or one to walk to.
  function wanted(t) {
    const e = E(), st = S.state, u = e.current(st);
    if (!t) return false;
    if (u && u.side === 'player' && S.mode === 'target' && S.ability) return e.targetTiles(st, u, e.ability(u, S.ability)).some(p => p.x === t.x && p.y === t.y);
    if (e.unitAt(st, t.x, t.y)) return true;
    if (!u || u.side !== 'player') return false;
    const n = e.reach(st, u).get(t.x + ',' + t.y);
    return !!(n && n.stop && n.cost);
  }
  function tileAtPoint(px, py) {
    const { face, body } = underPoint(px, py);
    if (!body || !face || (body.x === face.x && body.y === face.y)) return face || body;
    const wf = wanted(face), wb = wanted(body);
    if (wf !== wb) return wf ? face : body;
    // Both make sense (or neither): the head and shoulders mean the unit, the feet mean the ground.
    return body.upper ? body : face;
  }

  // ── What art and sound there is (assets/tactics/manifest.json) ───────────
  // Written by scripts/pack_tactics.js from the files in assets/sprites/
  // creatures and assets/audio/tactics. Whatever is missing has a stand-in:
  // a creature's icon, an older sound, the card battles' music.
  const ASSETS = { loaded: false, got: false, creatures: {}, sounds: {}, music: [], icons: {}, status: {}, tracks: [], tiles: {}, props: {}, backdrops: {}, portraits: {}, fx: {}, ui: {} };
  function loadAssets() {
    if (ASSETS.loaded || typeof global.fetch !== 'function') return Promise.resolve(ASSETS);
    ASSETS.loaded = true;
    return global.fetch('/assets/tactics/manifest.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null).then(j => {
      if (j) { ASSETS.creatures = j.creatures || {}; ASSETS.sounds = j.sounds || {}; ASSETS.music = j.music || []; ASSETS.icons = j.icons || {}; ASSETS.status = j.status || {}; ASSETS.tracks = j.tracks || []; for (const k of ['tiles', 'props', 'backdrops', 'portraits', 'fx', 'ui']) ASSETS[k] = j[k] || {}; ASSETS.got = true; }
      return ASSETS;
    });
  }
  // name → a sound that exists today, used until assets/audio/tactics/<name>.mp3 is there.
  const STAND_IN = { select: 'card_click.wav', confirm: 'next.wav', melee: 'stab.wav', arrow: 'stab.wav', magic: 'stab.wav', bite: 'stab.wav',
    down_foe: 'splat.wav', down_friend: 'fail.wav', victory: 'success.mp3', defeat: 'fail.wav' };
  // Some sounds are a finer kind of another: when the finer one has no file, the plainer one plays.
  const PLAINER = { sword: 'melee', down_friend: 'down_foe' };
  function sfx(name) {
    if (typeof global.playSfx !== 'function' || (S.demo && !S.demoSound)) return;
    const own = ASSETS.sounds[name] || ASSETS.sounds[PLAINER[name]], file = own ? 'tactics/' + own : (STAND_IN[name] || STAND_IN[PLAINER[name]]);
    if (file) global.playSfx(file);
  }
  // Which tracks suit a battle. Lands with none of their own borrow a neighbour's: hills the mountain's, ruins the marsh's.
  const BORROWS = { hills: ['mountain'], mountain: ['hills'], ruins: ['marsh'], marsh: ['ruins'], plains: ['forest'], forest: ['plains'], river: ['marsh', 'plains'] };
  function tracksFor(setup, all) {
    const of = place => all.filter(t => t.place === place);
    if (setup.fight === 'boss') {
      const foes = setup.enemies || [], withered = setup.band === 'withered' || (foes.length && foes.filter(u => u.band === 'withered').length * 2 > foes.length);
      const mine = withered ? of('boss-withered') : of('boss');
      if (mine.length) return mine;
      const any = all.filter(t => /^boss/.test(t.place || ''));
      if (any.length) return any;
    }
    const own = of(setup.land);
    if (own.length) return own;
    for (const near of BORROWS[setup.land] || []) { const got = of(near); if (got.length) return got; }
    const rest = all.filter(t => !/^boss/.test(t.place || ''));
    return rest.length ? rest : all;
  }
  function music(on) {
    if (S.demo) return;      // a battle shown for its own sake (the jukebox page) brings its own music
    try {
      if (!on) { if (typeof global.stopMusic === 'function') global.stopMusic(); return; }
      // Its own tracks when there are any, else the card battles'. A track belongs to a place (its file is named
      // <place>-<title>): a land's tracks play on that land, the boss's for a boss, the Withered boss's for theirs.
      const pick = tracksFor(S.setup || {}, ASSETS.tracks.length ? ASSETS.tracks : ASSETS.music.map(f => ({ file: f, place: /^boss/i.test(f) ? 'boss' : null })));
      const list = pick.map(t => t.file);
      if (list.length && typeof global.registerMusic === 'function') global.registerMusic('TACTICS', list.map(f => '/assets/audio/tactics/music/' + f));
      if (typeof global.playMusic === 'function') global.playMusic(list.length && typeof global.registerMusic === 'function' ? 'TACTICS' : 'BATTLE');
    } catch (e) { /* no sound is fine */ }
  }
  // The sound of an ability, from what it is and what it looks like.
  const SOUND_OF = { arrow: 'arrow', stone: 'arrow', dart: 'arrow',
    spark: 'magic', fire: 'magic', fireburst: 'magic', frost: 'magic', ember: 'magic', hex: 'magic', venom: 'magic', gale: 'magic', thunder: 'magic', spores: 'magic', curse: 'magic', vial: 'magic', sand: 'magic',
    // A blade rings (sword); a club, a fist or a boulder thuds (melee).
    slash: 'sword', thrust: 'sword', smash: 'melee', quake: 'melee', boulder: 'melee', claw: 'bite', bite: 'bite', wail: 'bite' };
  function soundOf(u, ev, look) {
    if (ev.kind === 'block') return 'block';
    if (ev.kind === 'heal') return 'heal';
    if (ev.kind === 'buff') return 'buff';
    if (ev.kind === 'debuff') return 'debuff';
    return SOUND_OF[look] || (u.side === 'enemy' ? 'bite' : 'melee');
  }
  // An ability's picture: its own icon when there is one (assets/tactics/icons/<key>.png), else its emoji.
  // A foe's ability with no picture of its own takes the one for how it looks (look_<look>.png).
  function ico(a) {
    const file = ASSETS.icons && (ASSETS.icons[a.key] || (a.look && ASSETS.icons['look_' + a.look]));
    return file ? `<img class="kwtc-ic" src="/assets/tactics/icons/${esc(file)}" alt="" draggable="false">` : esc(a.icon || '•');
  }

  // ── Sprites ───────────────────────────────────────────────────────────────
  const IMG = {};
  function sheet(url) {
    if (!IMG[url]) { const i = new global.Image(); i.src = url; IMG[url] = i; }
    return IMG[url].complete && IMG[url].naturalWidth ? IMG[url] : null;
  }
  // Art that can be dropped in (docs/TACTICS_ASSETS.md §8; scripts/pack_tactics.js lists what is there): a picture for
  // a kind of ground, a thing on the board, a land's backdrop, an effect. Until a file is there the board draws its
  // own. `pick` gives the picture for this tile: the season's own if there is one ("tree-autumn"), else the plain
  // one; and among numbered variants ("tree_2") the same one for the same tile every time.
  const VARIANTS = {};
  // `own`: the season gives this piece a look of its own (autumn's grass, a bare winter tree), so a picture made for
  // summer is not used then: the season's own picture, or the drawn one.
  function pick(set, base, season, x, y, own) {
    const all = ASSETS[set];
    if (!ASSETS.got || !all) return null;
    for (const b of season ? (own ? [base + '-' + season] : [base + '-' + season, base]) : [base]) {
      const id = set + ':' + b, list = VARIANTS[id] || (VARIANTS[id] = Object.keys(all).filter(k => k === b || (k.startsWith(b + '_') && /^\d+$/.test(k.slice(b.length + 1)))).sort());
      if (!list.length) continue;
      const a = all[list[hash(x, y) % list.length]], img = sheet(`/assets/tactics/${set}/${a.file}`);
      return img ? { a, img } : null;
    }
    return null;
  }
  // A citizen's portrait, where one has been made for their class (for their kind first: "mice_guard", then "guard").
  function portraitOf(u) {
    const P = ASSETS.portraits || {}, sp = String((S.setup && S.setup.species) || 'mice').toLowerCase().replace(/[^a-z]/g, '');
    const a = u && u.side === 'player' ? (P[sp + '_' + u.cls] || P[u.cls]) : null;
    return a ? '/assets/tactics/portraits/' + a.file : null;
  }
  // The picture behind the board: the land's, and the hour's own where there is one ("forest-night").
  function backdropOf(st, sky) {
    const B = ASSETS.backdrops || {}, land = st.map.lair ? 'lair' : st.map.land, own = B[land + '-' + sky.time], a = own || B[land];
    const img = a ? sheet('/assets/tactics/backdrops/' + a.file) : null;
    return img ? { img, own: !!own } : null;
  }
  function spriteOf(v, t) {
    const KV = global.KWVillagers;
    if (!KV || !KV.meta || !KV.spriteFor) return null;
    const f = E().DIRS[v.face] || [0, 1], tv = turn(f[0], f[1]);
    const s = KV.spriteFor(KV.meta, (S.setup && S.setup.species) || 'Mice', v.walking ? 'walk' : 'idle', tv[0] > 0 ? 'se' : tv[0] < 0 ? 'nw' : tv[1] > 0 ? 'sw' : 'ne');
    if (!s) return null;
    const img = sheet(s.url);
    return img ? { img, s, frame: still() ? 0 : Math.floor(t / s.ms) % s.frames } : null;
  }

  // A creature's picture, if it has one: the front view when it looks towards
  // the viewer, the back view when it looks away; mirrored for the other two ways.
  // WALK_MS, IDLE_MS: how long one frame of a foe's walk and of its standing breath is shown.
  const WALK_MS = 65, IDLE_MS = 150;
  function creatureArt(u, v, t) {
    const a = ASSETS.creatures[u.key];
    if (!a || !a.file) return null;
    const f = E().DIRS[v.face] || [0, 1], tv = turn(f[0], f[1]), dir = tv[0] > 0 ? 'se' : tv[0] < 0 ? 'nw' : tv[1] > 0 ? 'sw' : 'ne';
    // Moving, its walk; standing, its breathing, if it was drawn one: a sheet with a row of frames for each way it goes.
    const m = still() ? null : v.walking ? a.walk : a.idle;
    const strip = m && sheet('/assets/sprites/creatures/' + m.file);
    if (strip) {
      const row = (m.rows && m.rows[dir]) || 0, n = Math.floor((t || 0) / (v.walking ? WALK_MS : IDLE_MS) + (v.seed || 0) * m.frames) % m.frames;
      return { img: strip, sx: n * m.w, sy: row * m.h, w: m.w, h: m.h, foot: (m.foot && m.foot[row]) || { x: m.w / 2, y: m.h }, scale: a.scale || 1, moving: true, tall: a.h };
    }
    const img = sheet('/assets/sprites/creatures/' + a.file);
    if (!img) return null;
    // The standing sheet is one row, a frame for each of the four ways a unit can look on the board (scripts/pack_foes.py).
    const i = Math.max(0, (a.dirs || []).indexOf(dir));
    return { img, sx: i * a.w, sy: 0, w: a.w, h: a.h, foot: a.foot || { x: a.w / 2, y: a.h }, scale: a.scale || 1, moving: false, tall: a.h };
  }
  // A foe's face for the row of who acts next, if it has one.
  const faceOf = u => { const a = u && ASSETS.creatures[u.key]; return a && a.face ? '/assets/sprites/creatures/' + a.face : null; };

  // ── Drawing ───────────────────────────────────────────────────────────────
  const hash = (x, y) => ((x * 73856093) ^ (y * 19349663)) >>> 0;
  function diamond(c, p, k) {
    c.beginPath();
    c.moveTo(p.x, p.y); c.lineTo(p.x + G.tw / 2 * k, p.y + G.th / 2 * k); c.lineTo(p.x, p.y + G.th * k); c.lineTo(p.x - G.tw / 2 * k, p.y + G.th / 2 * k);
    c.closePath();
  }
  function drawTile(c, x, y, t, tint, tNow) {
    const k = G.scale, wet = t.t === 'water' || t.t === 'shallows' || t.t === 'rapids', season = seasonOf();
    // A tree, a rock or fallen leaves stand on the land's own ground; the season colours it.
    const kind = GROUND[t.t] ? t.t : (S.state.map.ground || (E().LANDS[S.state.map.land] || {}).ground || 'grass');
    const g = (SEASON_GROUND[season] && SEASON_GROUND[season][kind]) || GROUND[kind];
    const p = tileXY(x, y, t.h - (t.t === 'water' ? 0.25 : t.t === 'shallows' || t.t === 'rapids' ? 0.12 : t.t === 'ice' ? 0.1 : 0)), drop = (t.h + 0.9) * G.lift * k;
    // The two faces towards the viewer, down to the slab the board sits on: earth under turf (stone under stone),
    // darker towards the bottom and to the right, in bands; and the turf hangs a little over the edge.
    const face = FACE[kind], hw = G.tw / 2 * k, hh = G.th / 2 * k;
    for (const side of [-1, 1]) {
      const fx = p.x + side * hw;
      if (face) { const fg = c.createLinearGradient(0, p.y + hh, 0, p.y + 2 * hh + drop); fg.addColorStop(0, face[side < 0 ? 0 : 1]); fg.addColorStop(1, face[side < 0 ? 2 : 3]); c.fillStyle = fg; }
      else c.fillStyle = side < 0 ? g.left : g.right;
      c.beginPath(); c.moveTo(fx, p.y + hh); c.lineTo(p.x, p.y + 2 * hh); c.lineTo(p.x, p.y + 2 * hh + drop); c.lineTo(fx, p.y + hh + drop); c.closePath(); c.fill();
      if (face && drop > 14 * k) {
        c.strokeStyle = 'rgba(20,12,6,0.28)'; c.lineWidth = 1;
        for (let i = 1; i * 12 * k < drop - 4 * k; i++) { const yy = i * 12 * k + ((hash(x * 7 + i, y) % 5) - 2) * k; c.beginPath(); c.moveTo(fx, p.y + hh + yy); c.lineTo(p.x, p.y + 2 * hh + yy + ((hash(x, y * 5 + i) % 5) - 2) * k); c.stroke(); }
        c.fillStyle = side < 0 ? g.left : g.right; c.beginPath(); c.moveTo(fx, p.y + hh);
        for (let i = 0; i <= 6; i++) { const q = i / 6; c.lineTo(fx + (p.x - fx) * q, p.y + hh + hh * q + (i % 2 ? (4 + hash(x + i, y) % 3) * k : 1.5 * k)); }
        c.lineTo(p.x, p.y + 2 * hh); c.closePath(); c.fill();
      }
    }
    c.fillStyle = g.top[hash(x, y) % g.top.length];
    diamond(c, p, k); c.fill();
    // A picture of this ground, where one has been made (assets/tactics/tiles): it fills the top, and the light, the
    // shade and the rims below are drawn over it as they are over the plain colour.
    const tex = pick('tiles', kind, season, x, y, season !== 'spring' && !!(SEASON_GROUND[season] && SEASON_GROUND[season][kind]));
    if (tex) { c.save(); diamond(c, p, k); c.clip(); c.drawImage(tex.img, p.x - hw, p.y, 2 * hw, 2 * hh); c.restore(); diamond(c, p, k); }
    // Lit from the upper left: a little lighter there, a little darker away from it.
    const lg = c.createLinearGradient(p.x - hw, p.y, p.x + hw, p.y + 2 * hh); lg.addColorStop(0, 'rgba(255,250,220,0.10)'); lg.addColorStop(1, 'rgba(10,20,30,0.10)'); c.fillStyle = lg; c.fill();
    // Where higher ground stands behind it, its foot is in shade.
    const m0 = S.state.map;
    for (const [bd, ex] of [[turn(-1, 0, true), -1], [turn(0, -1, true), 1]]) {
      const nb = E().tileAt(m0, x + bd[0], y + bd[1]);
      if (!nb || nb.h <= t.h) continue;
      const sg = c.createLinearGradient(p.x + ex * hw / 2, p.y + hh / 2, p.x, p.y + hh); sg.addColorStop(0, 'rgba(8,16,6,0.42)'); sg.addColorStop(1, 'rgba(8,16,6,0)');
      c.save(); diamond(c, p, k); c.clip(); c.fillStyle = sg; c.fillRect(p.x - hw, p.y, 2 * hw, 2 * hh); c.restore();
    }
    // No hard grid: a lit rim on the two edges towards the light, a soft dark one on the two away from it.
    c.lineWidth = Math.max(1, 1.3 * k); c.strokeStyle = wet ? 'rgba(225,245,255,0.45)' : 'rgba(255,255,225,0.26)'; c.beginPath(); c.moveTo(p.x - hw, p.y + hh); c.lineTo(p.x, p.y); c.lineTo(p.x + hw, p.y + hh); c.stroke();
    c.lineWidth = 1; c.strokeStyle = 'rgba(10,18,8,0.24)'; c.beginPath(); c.moveTo(p.x - hw, p.y + hh); c.lineTo(p.x, p.y + 2 * hh); c.lineTo(p.x + hw, p.y + hh); c.stroke();
    // Where water meets land: a line of foam.
    if (wet) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nb = E().tileAt(m0, x + dx, y + dy);
      if (!nb || nb.t === 'water' || nb.t === 'shallows' || nb.t === 'rapids' || nb.t === 'bridge') continue;
      const tv = turn(dx, dy), e1 = tv[0] > 0 ? [hw, hh, 0, 2 * hh] : tv[0] < 0 ? [-hw, hh, 0, 0] : tv[1] > 0 ? [-hw, hh, 0, 2 * hh] : [0, 0, hw, hh];
      c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = Math.max(1.5, 2 * k); c.setLineDash([6 * k, 4 * k]); c.beginPath(); c.moveTo(p.x + e1[0], p.y + e1[1]); c.lineTo(p.x + e1[2], p.y + e1[3]); c.stroke(); c.setLineDash([]);
    }
    if (wet && !still()) {   // a glint that drifts
      const ph = (tNow / 900 + hash(x, y) % 7) % 3;
      c.strokeStyle = 'rgba(255,255,255,0.35)'; c.beginPath();
      c.moveTo(p.x - 10 * k + ph * 4 * k, p.y + G.th / 2 * k); c.lineTo(p.x - 2 * k + ph * 4 * k, p.y + G.th / 2 * k); c.stroke();
    }
    const mid = p.y + G.th / 2 * k, spot = (i, r) => ({ x: p.x + (((hash(x + i, y) % 21) - 10) * 1.6) * k, y: mid + (((hash(x, y + i) % 11) - 5) * 0.9) * k, r: r * k });
    if (t.t === 'mire') {             // dark puddles
      c.fillStyle = 'rgba(30,22,10,0.45)';
      for (let i = 1; i <= 3; i++) { const q = spot(i, 5); c.beginPath(); c.ellipse(q.x, q.y, q.r, q.r * 0.45, 0, 0, 6.3); c.fill(); }
    } else if (t.t === 'snow') {      // the shadowed hollows of a drift
      c.fillStyle = 'rgba(120,150,175,0.35)';
      for (let i = 1; i <= 3; i++) { const q = spot(i, 6); c.beginPath(); c.ellipse(q.x, q.y, q.r, q.r * 0.4, 0, 0, 6.3); c.fill(); }
    } else if (t.t === 'ice') {       // a crack and a glint
      c.strokeStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); c.moveTo(p.x - 12 * k, mid + 1 * k); c.lineTo(p.x - 2 * k, mid - 2 * k); c.lineTo(p.x + 9 * k, mid + 2 * k); c.stroke();
    } else if (t.t === 'leaves') {    // a scatter of fallen leaves
      for (let i = 1; i <= 9; i++) { const q = spot(i, 2.4); c.fillStyle = LEAVES[hash(x + i, y + i) % LEAVES.length]; c.beginPath(); c.ellipse(q.x, q.y, q.r, q.r * 0.6, (i % 3) * 0.9, 0, 6.3); c.fill(); }
    } else if (t.t === 'bridge') {    // planks, across
      c.strokeStyle = 'rgba(60,40,20,0.55)'; c.lineWidth = 1;
      for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(p.x - 12 * k + i * 5 * k, mid + i * 2.4 * k - 5 * k); c.lineTo(p.x + 12 * k + i * 5 * k, mid + i * 2.4 * k + 5 * k); c.stroke(); }
    } else if (t.t === 'rapids') {    // white water, running east
      c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) { const ph = still() ? 0 : ((tNow / 260 + i * 1.3 + hash(x, y) % 5) % 4) - 2, yy = mid + (i - 1) * 4 * k; c.beginPath(); c.moveTo(p.x + (ph * 5 - 6) * k, yy + ph * 1.2 * k); c.quadraticCurveTo(p.x + ph * 5 * k, yy - 2 * k + ph * 1.2 * k, p.x + (ph * 5 + 6) * k, yy + ph * 1.2 * k + 2 * k); c.stroke(); }
      c.lineWidth = 1;
    } else if (t.t === 'bramble') {   // a dark tangle with thorns
      c.strokeStyle = '#3f5a2a'; c.lineWidth = 1.6 * k; c.lineCap = 'round';
      for (let i = 1; i <= 5; i++) { const q = spot(i, 1), q2 = spot(i + 5, 1); c.beginPath(); c.moveTo(q.x, q.y); c.quadraticCurveTo((q.x + q2.x) / 2, Math.min(q.y, q2.y) - 9 * k, q2.x, q2.y); c.stroke(); }
      c.fillStyle = '#8a2f3c'; for (let i = 1; i <= 4; i++) { const q = spot(i + 11, 1.5); c.beginPath(); c.arc(q.x, q.y - 4 * k, q.r, 0, 6.3); c.fill(); }
      c.lineWidth = 1; c.lineCap = 'butt';
    } else if (t.t === kind && !GROUND_PLAIN[kind] && !tex) {
      // Open ground has a little life of its own: tufts and a flower on grass, pebbles on stone, reeds on mud.
      const hsh = hash(x * 7 + 3, y * 13 + 5);
      if (kind === 'grass' && season !== 'winter') {
        c.strokeStyle = season === 'autumn' ? 'rgba(90,80,30,0.55)' : 'rgba(50,90,35,0.6)'; c.lineWidth = 1;
        for (let i = 1; i <= 2 + (hsh % 2); i++) { const q = spot(i + 20, 1); c.beginPath(); c.moveTo(q.x - 2 * k, q.y); c.lineTo(q.x - 1 * k, q.y - 4 * k); c.moveTo(q.x, q.y); c.lineTo(q.x, q.y - 5 * k); c.moveTo(q.x + 2 * k, q.y); c.lineTo(q.x + 1.5 * k, q.y - 3.5 * k); c.stroke(); }
        if (hsh % 5 === 0 && season !== 'autumn') { const q = spot(31, 1.5); c.fillStyle = ['#f3e27a', '#f0f0f0', '#e79ab8'][hsh % 3]; c.beginPath(); c.arc(q.x, q.y - 3 * k, q.r, 0, 6.3); c.fill(); }
      } else if (kind === 'stone') {
        c.fillStyle = 'rgba(60,56,50,0.35)';
        for (let i = 1; i <= 1 + (hsh % 3); i++) { const q = spot(i + 20, 1.6); c.beginPath(); c.ellipse(q.x, q.y, q.r * 1.3, q.r * 0.7, 0, 0, 6.3); c.fill(); }
      } else if (kind === 'mud') {
        c.strokeStyle = 'rgba(70,90,40,0.6)'; c.lineWidth = 1;
        if (hsh % 3 === 0) for (let i = 1; i <= 3; i++) { const q = spot(i + 20, 1); c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x + (i - 2) * k, q.y - 7 * k); c.stroke(); }
      }
    }
    for (const col of tint) { c.fillStyle = col; diamond(c, p, k); c.fill(); }
    // Where the unit can walk is one shape with a bright edge: this tile's edges that are the shape's.
    if (S.range && S.range.has(x + ',' + y)) {
      c.save(); c.strokeStyle = 'rgba(160,220,255,0.95)'; c.lineWidth = Math.max(2, 2.4 * k); c.lineCap = 'round'; c.shadowColor = '#6fc8ff'; c.shadowBlur = 8 * k;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (S.range.has((x + dx) + ',' + (y + dy))) continue;
        const tv = turn(dx, dy), e1 = tv[0] > 0 ? [hw, hh, 0, 2 * hh] : tv[0] < 0 ? [-hw, hh, 0, 0] : tv[1] > 0 ? [-hw, hh, 0, 2 * hh] : [0, 0, hw, hh];
        c.beginPath(); c.moveTo(p.x + e1[0], p.y + e1[1]); c.lineTo(p.x + e1[2], p.y + e1[3]); c.stroke();
      }
      c.restore();
    }
    return p;
  }
  function drawProp(c, x, y, t) {
    const k = G.scale, p = tileXY(x, y, t.h), cx = p.x, cy = p.y + G.th / 2 * k;
    // Its shadow falls away from the light, to the lower right; a tree's is the longest.
    { const tallp = t.t === 'tree' ? 1.7 : t.t === 'pillar' || t.t === 'tent' ? 1.3 : 1, sx = cx + 10 * k * tallp, sy = cy + 4 * k * tallp, sr = 20 * k * tallp;
      const sh = c.createRadialGradient(sx, sy, 1, sx, sy, sr); sh.addColorStop(0, 'rgba(10,18,8,0.40)'); sh.addColorStop(1, 'rgba(10,18,8,0)');
      c.save(); c.translate(0, sy); c.scale(1, 0.48); c.translate(0, -sy); c.fillStyle = sh; c.beginPath(); c.arc(sx, sy, sr, 0, 6.3); c.fill(); c.restore(); }
    // Its own picture, where one has been made (assets/tactics/props): drawn at half its size (it is made for a tile
    // 128 wide), its foot at the tile's middle; a strip of frames plays.
    const leafy = t.t === 'tree' || t.t === 'bramble', sn = leafy ? seasonOf() : null;
    const art = pick('props', t.t, sn, x, y, sn === 'autumn' || sn === 'winter');
    if (art) {
      const n = art.a.frames || 1, fw = art.a.w / n, sc = k / 2, fr = n > 1 && !still() ? Math.floor(now() / 110) % n : 0;
      if (t.hp != null && t.hp < (t.t === 'barrel' ? E().RULES.BARREL_HP : E().RULES.CRATE_HP)) c.globalAlpha = 0.8;      // the worse for a blow already taken
      c.drawImage(art.img, fr * fw, 0, fw, art.a.h, cx - fw * sc / 2, cy + 9 * k - art.a.h * sc, fw * sc, art.a.h * sc); c.globalAlpha = 1;
      return;
    }
    if (t.t === 'tent') {              // a ridge tent: two slopes of canvas, a dark door
      c.fillStyle = '#b89a6a'; c.beginPath(); c.moveTo(cx - 17 * k, cy + 3 * k); c.lineTo(cx - 2 * k, cy - 24 * k); c.lineTo(cx + 6 * k, cy + 7 * k); c.closePath(); c.fill();
      c.fillStyle = '#8f744b'; c.beginPath(); c.moveTo(cx - 2 * k, cy - 24 * k); c.lineTo(cx + 17 * k, cy - 1 * k); c.lineTo(cx + 6 * k, cy + 7 * k); c.closePath(); c.fill();
      c.fillStyle = '#3a2a1a'; c.beginPath(); c.moveTo(cx - 8 * k, cy + 4 * k); c.lineTo(cx - 3 * k, cy - 9 * k); c.lineTo(cx + 1 * k, cy + 6 * k); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(40,28,14,0.5)'; c.beginPath(); c.moveTo(cx - 17 * k, cy + 3 * k); c.lineTo(cx - 2 * k, cy - 24 * k); c.lineTo(cx + 17 * k, cy - 1 * k); c.stroke();
    } else if (t.t === 'crate' || t.t === 'barrel') {
      // A crate: a box of planks. A barrel: staves and two hoops, marked. Either looks the worse for a blow already taken.
      const worn = t.hp != null && t.hp < (t.t === 'barrel' ? E().RULES.BARREL_HP : E().RULES.CRATE_HP);
      if (t.t === 'crate') {
        c.fillStyle = '#8a6238'; c.fillRect(cx - 11 * k, cy - 16 * k, 22 * k, 19 * k);
        c.fillStyle = '#a57a48'; c.beginPath(); c.moveTo(cx - 11 * k, cy - 16 * k); c.lineTo(cx - 5 * k, cy - 21 * k); c.lineTo(cx + 17 * k, cy - 21 * k); c.lineTo(cx + 11 * k, cy - 16 * k); c.closePath(); c.fill();
        c.fillStyle = '#6f4d2a'; c.beginPath(); c.moveTo(cx + 11 * k, cy - 16 * k); c.lineTo(cx + 17 * k, cy - 21 * k); c.lineTo(cx + 17 * k, cy - 3 * k); c.lineTo(cx + 11 * k, cy + 3 * k); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(40,26,12,0.6)'; c.strokeRect(cx - 11 * k, cy - 16 * k, 22 * k, 19 * k); c.beginPath(); c.moveTo(cx - 11 * k, cy - 16 * k); c.lineTo(cx + 11 * k, cy + 3 * k); c.stroke();
      } else {
        c.fillStyle = '#7a4a2a'; c.beginPath(); c.ellipse(cx, cy - 1 * k, 10 * k, 4.5 * k, 0, 0, 6.3); c.fill(); c.fillRect(cx - 10 * k, cy - 19 * k, 20 * k, 18 * k);
        c.fillStyle = '#93603a'; c.beginPath(); c.ellipse(cx, cy - 19 * k, 10 * k, 4.5 * k, 0, 0, 6.3); c.fill();
        c.strokeStyle = '#3d3a3a'; c.lineWidth = 2 * k; c.beginPath(); c.moveTo(cx - 10 * k, cy - 14 * k); c.quadraticCurveTo(cx, cy - 10 * k, cx + 10 * k, cy - 14 * k); c.moveTo(cx - 10 * k, cy - 6 * k); c.quadraticCurveTo(cx, cy - 2 * k, cx + 10 * k, cy - 6 * k); c.stroke(); c.lineWidth = 1;
        c.fillStyle = '#e0705f'; c.beginPath(); c.moveTo(cx, cy - 13 * k); c.lineTo(cx + 3.5 * k, cy - 7 * k); c.lineTo(cx - 3.5 * k, cy - 7 * k); c.closePath(); c.fill();      // it says what it is
      }
      if (worn) { c.strokeStyle = 'rgba(20,12,6,0.8)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(cx - 6 * k, cy - 15 * k); c.lineTo(cx - 1 * k, cy - 9 * k); c.lineTo(cx - 5 * k, cy - 4 * k); c.moveTo(cx + 4 * k, cy - 16 * k); c.lineTo(cx + 2 * k, cy - 10 * k); c.stroke(); c.lineWidth = 1; }
    } else if (t.t === 'fire') {        // a ring of stones, logs, and a flame that moves
      c.fillStyle = '#5b5750'; for (let i = 0; i < 6; i++) { const a = i * 1.047; c.beginPath(); c.ellipse(cx + Math.cos(a) * 10 * k, cy + Math.sin(a) * 4.5 * k, 3 * k, 2 * k, 0, 0, 6.3); c.fill(); }
      c.strokeStyle = '#4a3320'; c.lineWidth = 3 * k; c.lineCap = 'round'; c.beginPath(); c.moveTo(cx - 7 * k, cy + 1 * k); c.lineTo(cx + 6 * k, cy - 3 * k); c.moveTo(cx - 6 * k, cy - 3 * k); c.lineTo(cx + 7 * k, cy + 1 * k); c.stroke(); c.lineWidth = 1; c.lineCap = 'butt';
      const fl = still() ? 0 : Math.sin(now() / 110 + x * 3 + y) * 2 * k, fl2 = still() ? 0 : Math.sin(now() / 73 + y * 5) * 1.5 * k;
      const glow = c.createRadialGradient(cx, cy - 8 * k, 1, cx, cy - 8 * k, 34 * k); glow.addColorStop(0, 'rgba(255,170,60,0.38)'); glow.addColorStop(1, 'rgba(255,170,60,0)');
      c.fillStyle = glow; c.beginPath(); c.arc(cx, cy - 8 * k, 34 * k, 0, 6.3); c.fill();
      c.fillStyle = '#e8622a'; c.beginPath(); c.moveTo(cx - 7 * k, cy - 1 * k); c.quadraticCurveTo(cx - 9 * k, cy - 12 * k, cx + fl2, cy - 24 * k + fl); c.quadraticCurveTo(cx + 9 * k, cy - 12 * k, cx + 7 * k, cy - 1 * k); c.closePath(); c.fill();
      c.fillStyle = '#ffd24a'; c.beginPath(); c.moveTo(cx - 3.5 * k, cy - 1 * k); c.quadraticCurveTo(cx - 4 * k, cy - 8 * k, cx - fl2, cy - 15 * k + fl); c.quadraticCurveTo(cx + 4 * k, cy - 8 * k, cx + 3.5 * k, cy - 1 * k); c.closePath(); c.fill();
    } else if (t.t === 'pillar') {           // a stone column: base, shaft, cap
      c.fillStyle = '#5d5b66'; c.fillRect(cx - 9 * k, cy - 4 * k, 18 * k, 7 * k);
      c.fillStyle = '#8f8d98'; c.fillRect(cx - 6 * k, cy - 34 * k, 12 * k, 31 * k);
      c.fillStyle = '#a9a7b2'; c.fillRect(cx - 6 * k, cy - 34 * k, 4 * k, 31 * k);
      c.fillStyle = '#6f6d78'; c.fillRect(cx - 9 * k, cy - 39 * k, 18 * k, 6 * k);
      c.strokeStyle = 'rgba(20,18,26,0.5)'; c.strokeRect(cx - 6 * k, cy - 34 * k, 12 * k, 31 * k);
    } else if (t.t === 'root') {      // a great root, arched out of the earth
      c.strokeStyle = '#4a3320'; c.lineWidth = 7 * k; c.lineCap = 'round';
      c.beginPath(); c.moveTo(cx - 13 * k, cy + 1 * k); c.quadraticCurveTo(cx - 4 * k, cy - 30 * k, cx + 4 * k, cy - 10 * k); c.quadraticCurveTo(cx + 8 * k, cy - 2 * k, cx + 13 * k, cy + 2 * k); c.stroke();
      c.strokeStyle = '#6b4a2e'; c.lineWidth = 3 * k;
      c.beginPath(); c.moveTo(cx - 12 * k, cy - 1 * k); c.quadraticCurveTo(cx - 4 * k, cy - 29 * k, cx + 3 * k, cy - 11 * k); c.stroke();
      c.fillStyle = '#c9b458'; c.beginPath(); c.arc(cx + 9 * k, cy - 6 * k, 2.6 * k, 0, 6.3); c.fill();      // a toadstool's glow
      c.lineWidth = 1; c.lineCap = 'butt';
    } else if (t.t === 'tree') {
      c.fillStyle = '#6b4a2e'; c.fillRect(cx - 3 * k, cy - 16 * k, 6 * k, 18 * k);
      const blobs = TREE[seasonOf()] || TREE.summer;
      for (const [dx, dy, r, col] of blobs) { c.fillStyle = col; c.beginPath(); c.arc(cx + dx * k, cy + dy * k, r * k, 0, 6.3); c.fill(); }
      c.strokeStyle = 'rgba(20,40,20,0.35)'; c.beginPath(); c.arc(cx, cy - 24 * k, 15 * k, 0.3, 2.8); c.stroke();
    } else {
      c.fillStyle = '#8d877b'; c.beginPath();
      c.moveTo(cx - 14 * k, cy + 2 * k); c.lineTo(cx - 9 * k, cy - 14 * k); c.lineTo(cx + 2 * k, cy - 19 * k); c.lineTo(cx + 13 * k, cy - 9 * k); c.lineTo(cx + 14 * k, cy + 3 * k); c.closePath(); c.fill();
      c.fillStyle = '#a9a396'; c.beginPath(); c.moveTo(cx - 9 * k, cy - 14 * k); c.lineTo(cx + 2 * k, cy - 19 * k); c.lineTo(cx + 3 * k, cy - 6 * k); c.lineTo(cx - 6 * k, cy - 3 * k); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(30,25,20,0.4)'; c.stroke();
      if (seasonOf() === 'winter') { c.fillStyle = '#f1f5f8'; c.beginPath(); c.moveTo(cx - 9 * k, cy - 14 * k); c.lineTo(cx + 2 * k, cy - 19 * k); c.lineTo(cx + 9 * k, cy - 12 * k); c.lineTo(cx - 1 * k, cy - 12 * k); c.closePath(); c.fill(); }      // a cap of snow
    }
  }
  // A fallen citizen: lying on their side where they fell, greyed, in a broken ring.
  function drawFallen(c, v, t) {
    const k = G.scale, u = E().unit(S.state, v.id), p = standXY(v.x, v.y);
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.22)'; c.beginPath(); c.ellipse(p.x, p.y, 17 * k, 8 * k, 0, 0, 6.3); c.fill();
    c.strokeStyle = TEAM[u.side]; c.lineWidth = 1.6 * Math.max(1, k * 0.8); c.setLineDash([4 * k, 4 * k]);
    c.beginPath(); c.ellipse(p.x, p.y, 17 * k, 8 * k, 0, 0, 6.3); c.stroke(); c.setLineDash([]);
    const sp = spriteOf(v, 0);
    if ('filter' in c) c.filter = 'grayscale(0.7) brightness(0.85)';
    if (sp) {
      const s = sp.s, z = 0.62 * k;
      c.imageSmoothingEnabled = false;
      c.translate(p.x - 15 * k, p.y - 3 * k); c.rotate(Math.PI / 2);      // feet to the left, head to the right
      c.drawImage(sp.img, 0, s.row * s.h, s.w, s.h, -s.foot.x * z, -s.foot.y * z, s.w * z, s.h * z);
    } else {
      c.fillStyle = CLASS_COLOUR[u.cls] || CLASS_COLOUR.villager; c.beginPath(); c.ellipse(p.x, p.y - 5 * k, 14 * k, 7 * k, 0, 0, 6.3); c.fill();
    }
    c.restore();
    c.save();
    c.font = `bold ${Math.round(Math.max(9, 9.5 * k))}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 3; c.strokeStyle = 'rgba(20,12,6,0.85)'; c.strokeText('Down', p.x, p.y - 22 * k);
    c.fillStyle = '#ffd9d0'; c.fillText('Down', p.x, p.y - 22 * k);
    c.restore();
  }
  // part: 'body' (its ring, its shadow and itself: before the light is laid over the board), 'hud' (what is over its
  // head: after it, so it reads the same at noon and at midnight), or both when left out.
  function drawUnit(c, v, t, part) {
    if (v.lying) return part === 'hud' ? undefined : drawFallen(c, v, t);
    const k = G.scale, u = E().unit(S.state, v.id), p = standXY(v.x + (v.lx || 0), v.y + (v.ly || 0));
    const active = (E().current(S.state) === u || (S.state.status === 'placing' && S.sel === v.id)) && !S.busy;
    c.save();
    c.globalAlpha = (v.alpha == null ? 1 : v.alpha) * (v.hidden ? 0.5 : 1);      // hidden in the leaves: half seen
    // The ring it stands in (its side's colour) and the notch that shows where it faces.
    const pulse = active && !still() ? 0.5 + 0.5 * Math.sin(t / 220) : 0;
    if (part !== 'hud') {
    // Its shadow falls away from the light, to the lower right.
    if (!v.ghost) { const sh = c.createRadialGradient(p.x + 9 * k, p.y + 4 * k, 1, p.x + 9 * k, p.y + 4 * k, 22 * k); sh.addColorStop(0, 'rgba(10,18,8,0.42)'); sh.addColorStop(1, 'rgba(10,18,8,0)'); c.save(); c.translate(0, p.y + 4 * k); c.scale(1, 0.5); c.translate(0, -(p.y + 4 * k)); c.fillStyle = sh; c.beginPath(); c.arc(p.x + 9 * k, p.y + 4 * k, 22 * k, 0, 6.3); c.fill(); c.restore(); }
    if (!v.ghost) {
    if (active) { c.shadowColor = TEAM[u.side]; c.shadowBlur = 12 * k; }
    c.fillStyle = 'rgba(0,0,0,0.28)'; c.beginPath(); c.ellipse(p.x, p.y, 17 * k, 8 * k, 0, 0, 6.3); c.fill();
    c.strokeStyle = TEAM[u.side]; c.lineWidth = (active ? 2.5 + pulse : 1.8) * Math.max(1, k * 0.8);
    c.beginPath(); c.ellipse(p.x, p.y, 17 * k, 8 * k, 0, 0, 6.3); c.stroke();
    const f0 = E().DIRS[v.face] || [0, 1], f = turn(f0[0], f0[1]), fx = (f[0] - f[1]) * 17 * k, fy = (f[0] + f[1]) * 8 * k;
    // An arrowhead on the ground, pointing where it looks (its back is the other way).
    const fl = Math.hypot(fx, fy) || 1, ux = fx / fl, uy = fy / fl;
    c.fillStyle = TEAM[u.side]; c.beginPath();
    c.moveTo(p.x + fx + ux * 12 * k, p.y + fy + uy * 12 * k);
    c.lineTo(p.x + fx - ux * 1 * k - uy * 4 * k, p.y + fy - uy * 1 * k + ux * 4 * k);
    c.lineTo(p.x + fx - ux * 1 * k + uy * 4 * k, p.y + fy - uy * 1 * k - ux * 4 * k);
    c.closePath(); c.fill();
    c.strokeStyle = 'rgba(20,12,6,0.7)'; c.lineWidth = 1; c.stroke();
    c.shadowBlur = 0;
    }
    // The body.
    const flash = v.flash && t < v.flash;
    const sp = u.side === 'player' ? spriteOf(v, t) : null;
    if (flash && 'filter' in c) c.filter = 'brightness(2.2)';
    if (sp) {
      const s = sp.s, z = 0.62 * k, dw = s.w * z, dh = s.h * z;
      c.imageSmoothingEnabled = false;
      c.save();
      c.translate(p.x, p.y);
      if (s.flip) c.scale(-1, 1);
      c.drawImage(sp.img, sp.frame * s.w, s.row * s.h, s.w, s.h, -s.foot.x * z, -s.foot.y * z, dw, dh);
      c.restore();
    } else if (u.side === 'player') {
      c.fillStyle = CLASS_COLOUR[u.cls] || CLASS_COLOUR.villager; c.beginPath(); c.arc(p.x, p.y - 16 * k, 12 * k, 0, 6.3); c.fill();
      c.font = `${Math.round(15 * k)}px serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(u.icon || '•', p.x, p.y - 15 * k);
    } else {
      const bob = still() ? 0 : Math.sin(t / 380 + v.seed) * 1.5 * k, art = creatureArt(u, v, t);
      if (art) {
        // Its height on the board is set against a citizen's (the packer's `scale`). With frames of its own it walks
        // and breathes in them. Without: walking, it hops along; standing, it breathes (it grows and settles by a
        // hair from the feet up), so nobody on the board stands frozen.
        const z = 0.62 * k * art.scale, hop = !art.moving && v.walking && !still() ? Math.abs(Math.sin(t / 85)) * 3.5 * k : 0;
        const breath = art.moving || v.walking || still() ? 1 : 1 + Math.sin(t / 560 + v.seed * 6.3) * 0.014;
        c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
        c.drawImage(art.img, art.sx, art.sy, art.w, art.h, p.x - art.foot.x * z, p.y + 3 * k - hop - art.foot.y * z * breath, art.w * z, art.h * z * breath);
        v.tall = art.tall * z;      // the health bar keeps its place while the foe moves under it
      } else {
        c.font = `${Math.round(28 * k)}px serif`; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
        c.fillText(u.icon || '👹', p.x, p.y + 2 * k + bob);
      }
    }
    if ('filter' in c) c.filter = 'none';
    // A ward: a thin dome of light over whoever is warded.
    if ((v.st.ward || 0) > 0 && !v.ghost) {
      const hgt = (u.side === 'player' ? 40 : Math.max(30, (v.tall || 34 * k) / k)) * k, cy = p.y - hgt * 0.52;
      const wg = c.createRadialGradient(p.x - 6 * k, cy - hgt * 0.3, 2, p.x, cy, hgt * 0.8); wg.addColorStop(0, 'rgba(215,232,255,0.30)'); wg.addColorStop(0.75, 'rgba(120,170,255,0.08)'); wg.addColorStop(1, 'rgba(150,200,255,0.45)');
      c.fillStyle = wg; c.beginPath(); c.ellipse(p.x, cy, 20 * k, hgt * 0.72, 0, 0, 6.3); c.fill(); c.strokeStyle = 'rgba(190,220,255,0.75)'; c.lineWidth = 1.2; c.stroke();
    }
    }
    if (part === 'body') { c.restore(); return; }
    // Health, block, class and what ails it.
    // The health bar sits just over the head: a tall foe's higher, a small one's lower. A capsule, marked in quarters.
    const top = p.y - (u.side === 'player' ? 44 * k : Math.max(30 * k, (v.tall || 34 * k) + 2 * k)), bw = 34 * k, bh = Math.max(5, 5 * k), x0 = p.x - bw / 2;
    const pill = (x, y, w, h) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, h / 2); else c.rect(x, y, w, h); };
    const cap = (y, h, fill, share) => {
      c.fillStyle = 'rgba(0,0,0,0.6)'; pill(x0 - 1.5, y - 1.5, bw + 3, h + 3); c.fill(); c.fillStyle = '#140e07'; pill(x0, y, bw, h); c.fill();
      c.save(); pill(x0, y, bw, h); c.clip(); c.fillStyle = fill; c.fillRect(x0, y, bw * Math.max(0, Math.min(1, share)), h); c.fillStyle = 'rgba(255,255,255,0.28)'; c.fillRect(x0, y, bw * Math.max(0, Math.min(1, share)), h * 0.4); c.restore();
    };
    const share = Math.max(0, Math.min(1, v.hp / u.maxHp));
    cap(top, bh, u.side === 'player' ? '#8fd070' : '#e0705f', share);
    // What the action being aimed would cost them (or mend), on their own bar.
    const fore = S.aimAt && S.aimAt.lines[v.id];
    if (fore && (fore.dmg || fore.heal)) {
      const after = Math.max(0, Math.min(1, (v.hp - (fore.dmg || 0) + (fore.heal || 0)) / u.maxHp)), lo = Math.min(share, after), hi = Math.max(share, after), blink = still() ? 1 : 0.65 + 0.35 * Math.sin(t / 160);
      c.save(); pill(x0, top, bw, bh); c.clip(); c.globalAlpha *= blink; c.fillStyle = fore.heal && !fore.dmg ? '#d8ffb8' : '#ffe08a'; c.fillRect(x0 + bw * lo, top, bw * (hi - lo), bh); c.restore();
    }
    c.fillStyle = 'rgba(0,0,0,0.42)'; for (const q of [0.25, 0.5, 0.75]) c.fillRect(x0 + bw * q, top, 1, bh);
    c.textBaseline = 'middle'; c.font = `bold ${Math.round(Math.max(9, 9.5 * k))}px sans-serif`;
    // A citizen's class, as a badge beside the bar.
    if (u.side === 'player') { c.fillStyle = '#140e07'; c.beginPath(); c.arc(x0 - 6.5 * k, top + bh / 2, 5 * k, 0, 6.3); c.fill(); c.fillStyle = CLASS_COLOUR[u.cls] || CLASS_COLOUR.villager; c.beginPath(); c.arc(x0 - 6.5 * k, top + bh / 2, 3.8 * k, 0, 6.3); c.fill(); }
    // Block: a blue bar over the health bar, as long as the share of their health it would soak, with its number.
    if (v.block > 0) {
      const bb = Math.max(3, 3.2 * k), by = top - bb - 3;
      cap(by, bb, '#6fb6ff', Math.max(0.06, Math.min(1, v.block / u.maxHp)));
      c.textAlign = 'left'; c.fillStyle = '#9fd0ff'; c.fillText(String(v.block), p.x + bw / 2 + 3, by + bb / 2);
    }
    const blockUp = v.block > 0 ? Math.max(3, 3.2 * k) + 4 : 0;
    const ails = Object.keys(STATUS).filter(s => (v.st[s] || 0) > 0);
    if (ails.length) {
      // Each as its pip (assets/tactics/status/<name>.png) with how much of it; its glyph until the picture is there.
      const sz = Math.max(11, 13 * k), gap = 3 * k, y = top - 9 * k - blockUp;
      c.fillStyle = '#fff3d6'; c.textAlign = 'left';
      const parts = ails.map(s => { const img = ASSETS.status[s] ? sheet('/assets/tactics/status/' + ASSETS.status[s]) : null, n = String(v.st[s]); return { img, text: img ? n : STATUS[s][1] + n }; });
      for (const q of parts) q.w = (q.img ? sz + 1 : 0) + c.measureText(q.text).width;
      let x = p.x - (parts.reduce((n, q) => n + q.w, 0) + gap * (parts.length - 1)) / 2;
      for (const q of parts) {
        if (q.img) { c.imageSmoothingEnabled = true; c.drawImage(q.img, x, y - sz / 2, sz, sz); c.fillText(q.text, x + sz + 1, y); }
        else c.fillText(q.text, x, y);
        x += q.w + gap;
      }
    }
    if (active) {
      const dy = still() ? 0 : Math.sin(t / 180) * 3 * k;
      c.fillStyle = '#ffd27a'; c.beginPath(); c.moveTo(p.x - 6 * k, top - 20 * k + dy); c.lineTo(p.x + 6 * k, top - 20 * k + dy); c.lineTo(p.x, top - 12 * k + dy); c.closePath(); c.fill();
    }
    c.restore();
  }
  // Choosing a facing: four arrows round the unit, the chosen one gold.
  function faceSpots() {
    const e = E(), u = e.current(S.state);
    if (!u) return [];
    const h = e.heightOf(S.state, u.x, u.y), k = G.scale;
    return e.DIR_KEYS.map(d => {
      const p = tileXY(u.x + e.DIRS[d][0] * 0.95, u.y + e.DIRS[d][1] * 0.95, h);
      return { dir: d, x: p.x, y: p.y + G.th / 2 * k };
    });
  }
  function faceAt(px, py) {
    let best = null;
    for (const f of faceSpots()) { const d = Math.hypot(px - f.x, py - f.y); if (d <= 24 * G.scale && (!best || d < best.d)) best = { d, dir: f.dir }; }
    return best ? best.dir : null;
  }
  function drawFaceArrows(c) {
    const e = E(), u = e.current(S.state), k = G.scale;
    if (!u) return;
    const me = standXY(u.x, u.y);
    for (const f of faceSpots()) {
      const on = f.dir === S.faceAim, dx = f.x - me.x, dy = f.y - me.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
      c.fillStyle = on ? '#ffd27a' : 'rgba(30,20,10,0.72)'; c.strokeStyle = on ? '#2a1d0c' : '#ffd27a'; c.lineWidth = 1.5;
      c.beginPath(); c.ellipse(f.x, f.y, 15 * k, 9 * k, 0, 0, 6.3); c.fill(); c.stroke();
      // A chevron pointing away from the unit: long and narrow, so its direction cannot be mistaken.
      c.strokeStyle = on ? '#2a1d0c' : '#ffd27a'; c.lineWidth = Math.max(2, 2.6 * k); c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath();
      c.moveTo(f.x - ux * 3 * k - uy * 5 * k, f.y - uy * 3 * k + ux * 5 * k); c.lineTo(f.x + ux * 7 * k, f.y + uy * 7 * k); c.lineTo(f.x - ux * 3 * k + uy * 5 * k, f.y - uy * 3 * k - ux * 5 * k);
      c.moveTo(f.x - ux * 8 * k, f.y - uy * 8 * k); c.lineTo(f.x + ux * 7 * k, f.y + uy * 7 * k);
      c.stroke(); c.lineCap = 'butt'; c.lineJoin = 'miter';
    }
  }
  // What each tile is tinted with just now.
  function tints() {
    const out = {}, add = (x, y, col) => { (out[x + ',' + y] = out[x + ',' + y] || []).push(col); };
    const e = E(), st = S.state, u = e.current(st);
    S.range = null; S.way = null; S.aimAt = null;      // what the turn shows besides tints: the range's edge, the way, the aim
    if (S.info && S.info.side === 'enemy' && !S.info.down) for (const n of e.reach(st, S.info).values()) add(n.x, n.y, TINT.danger);
    // Placing the party: the tiles it may stand on, and whoever is picked up.
    if (st.status === 'placing' && !S.busy) {
      S.range = new Set();
      for (const z of e.zone(st)) { add(z.x, z.y, TINT.move); S.range.add(z.x + ',' + z.y); }
      const sel = S.sel && e.unit(st, S.sel);
      if (S.dragAt) add(S.dragAt.x, S.dragAt.y, TINT.path);      // where the one being dragged would stand
      else if (sel) add(sel.x, sel.y, TINT.path);
      return out;
    }
    if (!u || u.side !== 'player' || S.busy || S.mode === 'face') return out;
    if (S.mode === 'idle' && e.movesLeft(st) > 0 && !S.info) {
      const R = e.reach(st, u);
      S.range = new Set([u.x + ',' + u.y]);
      for (const n of R.values()) if (n.stop && n.cost) { add(n.x, n.y, TINT.move); S.range.add(n.x + ',' + n.y); }
      // The way there is a dotted line with an arrowhead, and a ghost of the unit where it would stand (drawTurn).
      const aim = S.pick || (S.pointer === 'mouse' ? S.hover : null);
      if (aim && R.get(aim.x + ',' + aim.y) && R.get(aim.x + ',' + aim.y).stop && R.get(aim.x + ',' + aim.y).cost) S.way = { id: u.id, path: e.pathTo(R, aim.x, aim.y) };
    }
    if (S.mode === 'target' && S.ability) {
      const a = e.ability(u, S.ability);
      for (const p of e.rangeTiles(st, u, a)) add(p.x, p.y, TINT.range);
      const col = a.target === 'enemy' ? TINT.foe : TINT.friend;
      for (const p of e.targetTiles(st, u, a)) add(p.x, p.y, col);
      const aim = S.pick || (S.pointer === 'mouse' ? S.hover : null);
      if (aim) {
        const hits = e.touched(st, u, a, aim.x, aim.y);
        for (const h of hits) add(h.u.x, h.u.y, TINT.path);
        // Whom it would touch and what it would cost them: the arc of a shot, a ring on the tile, and the loss shown
        // on their own health bars (drawTurn, drawUnit).
        if (hits.length || e.propsAt(st, u, a, aim.x, aim.y).length) {
          const lines = {}; for (const l of e.forecast(st, u, a, aim.x, aim.y)) lines[l.coverer ? l.coverer.id : l.id] = l;
          S.aimAt = { from: u.id, x: aim.x, y: aim.y, ranged: e.isRanged(a), foe: a.target === 'enemy', dmg: !!a.dmg, lines };
        }
      }
    }
    return out;
  }
  // The weather and the hour, over the board: the dark of a night (with the warm pool of each fire left in it), the
  // grey of rain or fog, and what falls or drifts: rain, fog banks, snow in winter, leaves in autumn, fireflies at night.
  // Nothing moves for someone who asked for less motion.
  function drawSky(c, t) {
    const st = S.state, m = st.map;
    if (m.lair) return;
    const sky = skyOf(), k = G.scale, W = G.w, H = G.h, season = seasonOf(), quiet = still();
    // By day the light comes from the upper left: warm where it falls, cooler away from it.
    if (sky.time === 'day' && sky.weather === 'clear') {
      c.save(); c.globalCompositeOperation = 'soft-light'; const dg = c.createLinearGradient(0, 0, W, H); dg.addColorStop(0, 'rgba(255,214,150,0.38)'); dg.addColorStop(0.55, 'rgba(255,230,190,0.05)'); dg.addColorStop(1, 'rgba(60,70,130,0.32)'); c.fillStyle = dg; c.fillRect(0, 0, W, H); c.restore();
    }
    if (sky.time === 'night' || sky.time === 'dusk') {
      c.save();
      c.fillStyle = sky.time === 'night' ? 'rgba(10,16,48,0.42)' : 'rgba(70,30,20,0.16)'; c.fillRect(0, 0, W, H);
      if (sky.time === 'night') {
        c.globalCompositeOperation = 'lighter';
        for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.tiles[y * m.w + x].t === 'fire') {
          const p = tileXY(x, y, m.tiles[y * m.w + x].h), g = c.createRadialGradient(p.x, p.y, 2, p.x, p.y, 120 * k);
          g.addColorStop(0, 'rgba(255,170,70,0.30)'); g.addColorStop(1, 'rgba(255,170,70,0)'); c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, 120 * k, 0, 6.3); c.fill();
        }
        // Whoever carries a light stands in a small pool of it.
        for (const u of st.units) if (u.light && !u.down && S.view[u.id]) { const q = standXY(S.view[u.id].x, S.view[u.id].y), g = c.createRadialGradient(q.x, q.y - 20 * k, 2, q.x, q.y - 20 * k, 70 * k); g.addColorStop(0, 'rgba(255,200,110,0.26)'); g.addColorStop(1, 'rgba(255,200,110,0)'); c.fillStyle = g; c.beginPath(); c.arc(q.x, q.y - 20 * k, 70 * k, 0, 6.3); c.fill(); }
      }
      c.restore();
    }
    if (sky.weather === 'rain') {
      c.save(); c.fillStyle = 'rgba(40,50,60,0.14)'; c.fillRect(0, 0, W, H);
      c.strokeStyle = 'rgba(200,220,240,0.42)'; c.lineWidth = 1;
      for (let i = 0; i < 90; i++) { const sx = (hash(i, 7) % 1000) / 1000 * (W + 120) - 60, sp = 0.5 + (hash(i, 11) % 100) / 200, yy = quiet ? (hash(i, 3) % 1000) / 1000 * H : ((t * sp * 0.9 + (hash(i, 3) % 1000) / 1000 * H * 2) % (H + 40)) - 20; c.beginPath(); c.moveTo(sx - yy * 0.12, yy); c.lineTo(sx - yy * 0.12 - 2.2, yy + 13); c.stroke(); }
      c.restore();
    } else if (sky.weather === 'fog') {
      c.save();
      for (let i = 0; i < 5; i++) { const drift = quiet ? 0 : Math.sin(t / 5200 + i * 1.7) * 60, yy = H * (0.18 + i * 0.16), g = c.createLinearGradient(0, yy - 70, 0, yy + 70); g.addColorStop(0, 'rgba(210,216,220,0)'); g.addColorStop(0.5, 'rgba(210,216,220,0.20)'); g.addColorStop(1, 'rgba(210,216,220,0)'); c.fillStyle = g; c.fillRect(drift - 80, yy - 70, W + 160, 140); }
      c.restore();
    }
    // The corners fall away a little, so the eye stays on the board.
    { const vg = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,6,2,0.42)'); c.fillStyle = vg; c.fillRect(0, 0, W, H); }
    if (quiet) return;
    // What falls or drifts, by the season and the hour.
    const flakes = season === 'winter' && sky.weather !== 'rain' ? 46 : 0, leaves = season === 'autumn' ? 12 : 0, flies = sky.time === 'night' && season !== 'winter' && sky.weather === 'clear' ? 14 : 0;
    c.save();
    for (let i = 0; i < flakes; i++) { const sx = (hash(i, 21) % 1000) / 1000 * W, sp = 0.02 + (hash(i, 23) % 100) / 4000, yy = (t * sp + (hash(i, 29) % 1000) / 1000 * H) % H; c.fillStyle = 'rgba(245,248,252,0.8)'; c.beginPath(); c.arc(sx + Math.sin(t / 900 + i) * 9, yy, 1.4 + (i % 3) * 0.5, 0, 6.3); c.fill(); }
    for (let i = 0; i < leaves; i++) { const sx = ((hash(i, 31) % 1000) / 1000 * W + t * 0.02) % W, sp = 0.03 + (hash(i, 37) % 100) / 5000, yy = (t * sp + (hash(i, 41) % 1000) / 1000 * H) % H; c.fillStyle = LEAVES[i % LEAVES.length]; c.beginPath(); c.ellipse(sx + Math.sin(t / 700 + i) * 14, yy, 3.2, 1.8, t / 500 + i, 0, 6.3); c.fill(); }
    for (let i = 0; i < flies; i++) { const bx = (hash(i, 43) % 1000) / 1000 * W, by = H * 0.25 + (hash(i, 47) % 1000) / 1000 * H * 0.6, a = 0.35 + 0.45 * Math.sin(t / 420 + i * 2.1); if (a <= 0) continue; c.fillStyle = `rgba(210,240,120,${a.toFixed(2)})`; c.beginPath(); c.arc(bx + Math.sin(t / 1500 + i) * 22, by + Math.cos(t / 1900 + i * 3) * 14, 1.8, 0, 6.3); c.fill(); }
    c.restore();
  }
  // What the turn shows on the ground besides tints (tints() says what): the way the unit would walk as a dotted line
  // with an arrowhead and a ghost of it where it would stand; the arc of a shot before it flies; a ring on the tile
  // aimed at; and a blue line from a Guard to whoever they cover.
  function drawTurn(c, t) {
    const st = S.state, k = G.scale, e = E();
    if (S.way && S.way.path && S.way.path.length > 1 && !S.busy) {
      const pts = S.way.path.map(q => standXY(q.x, q.y)), last = pts[pts.length - 1], prev = pts[pts.length - 2];
      c.save(); c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = Math.max(3, 3.5 * k); c.lineCap = 'round'; c.lineJoin = 'round'; c.setLineDash([1, 8 * k]);
      c.beginPath(); pts.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); c.stroke(); c.setLineDash([]);
      const a = Math.atan2(last.y - prev.y, last.x - prev.x), r = 8 * k;
      c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(last.x + Math.cos(a) * r, last.y + Math.sin(a) * r); c.lineTo(last.x + Math.cos(a + 2.5) * r, last.y + Math.sin(a + 2.5) * r); c.lineTo(last.x + Math.cos(a - 2.5) * r, last.y + Math.sin(a - 2.5) * r); c.closePath(); c.fill(); c.restore();
      const v = S.view[S.way.id], end = S.way.path[S.way.path.length - 1];
      if (v && !v.walking) drawUnit(c, { ...v, x: end.x, y: end.y, lx: 0, ly: 0, alpha: 0.42, ghost: true, flash: 0 }, t, 'body');
    }
    const A = S.aimAt;
    if (A && !S.busy) {
      const from = S.view[A.from], tp = tileXY(A.x, A.y, e.heightOf(st, A.x, A.y)), col = A.foe ? '#ff6a54' : '#7fe08a';
      c.save(); c.strokeStyle = col; c.shadowColor = col; c.shadowBlur = 10 * k; c.lineWidth = Math.max(2.5, 3 * k); diamond(c, { x: tp.x, y: tp.y + 1 }, k * 0.9); c.stroke(); c.restore();
      // A shot or a spell from afar: its arc, drawn before it flies.
      if (from && A.ranged && A.dmg) {
        const a = standXY(from.x, from.y), b = standXY(A.x, A.y), lift = Math.min(170 * k, 40 * k + Math.hypot(b.x - a.x, b.y - a.y) * 0.45), off = still() ? 0 : -(t / 40) % (11 * k);
        c.save(); c.setLineDash([2, 9 * k]); c.lineDashOffset = off; c.lineCap = 'round'; c.lineWidth = Math.max(3, 3.2 * k); c.strokeStyle = 'rgba(255,235,180,0.95)'; c.shadowColor = '#ffd27a'; c.shadowBlur = 6 * k;
        c.beginPath(); c.moveTo(a.x, a.y - 30 * k); c.quadraticCurveTo((a.x + b.x) / 2, Math.min(a.y, b.y) - lift, b.x, b.y - 26 * k); c.stroke(); c.restore();
      }
    }
    // Cover: who stands in front of whom.
    for (const u of st.units) {
      if (!u.coverBy || u.down) continue;
      const g = e.unit(st, u.coverBy), a = g && !g.down && S.view[g.id], b = S.view[u.id];
      if (!a || !b) continue;
      const p1 = standXY(a.x, a.y), p2 = standXY(b.x, b.y);
      c.save(); c.strokeStyle = 'rgba(130,190,255,0.9)'; c.lineWidth = 2.5 * Math.max(0.8, k); c.setLineDash([2 * k, 6 * k]); c.lineCap = 'round'; c.beginPath(); c.moveTo(p1.x, p1.y - 2 * k); c.lineTo(p2.x, p2.y - 2 * k); c.stroke(); c.restore();
    }
  }
  // What the foe who acts next would do if it acted now (the rules' own mind, asked on a copy of the battle): a tag
  // over its head naming whom it has its eye on. Worked out when the board changes, not every frame; a guess that
  // can change with every move the party makes, and it says "eyes", not "will".
  function intentNow() {
    const e = E(), st = S.state;
    if (!st || st.status !== 'active' || S.busy) return null;
    const cur = e.current(st);
    if (!cur || cur.side !== 'player') return null;
    const sum = e.checksum(st);
    if (S.intent && S.intent.sum === sum) return S.intent.v;
    let v = null;
    try {
      const n = st.order.length;
      for (let i = 1; i < n && !v; i++) {
        const idx = (st.index + i) % n, o = e.unit(st, st.order[idx]);
        if (!o || o.down || o.side !== 'enemy') continue;
        if ((o.st.stun || 0) > 0) { v = { id: o.id, text: '💫 stunned' }; break; }
        const copy = JSON.parse(JSON.stringify(st)); copy.index = idx; copy.turn = { moved: false, acted: false, from: null, spent: 0, trail: [] };
        const p = e.plan(copy), a = p && p.ability ? e.ability(o, p.ability) : null, tgt = a && a.target === 'enemy' ? e.unitAt(copy, p.x, p.y) : null;
        v = { id: o.id, text: tgt ? `${a.dmg ? '⚔' : '☠'} eyes ${tgt.name.split(' ')[0]}` : a ? `${a.icon || '✦'} ${a.name}` : '👣 closing in', target: tgt ? tgt.id : null };
      }
    } catch (err) { v = null; }
    S.intent = { sum, v };
    return v;
  }
  function drawIntent(c, t) {
    const it = intentNow(), v = it && S.view[it.id];
    if (!v || v.gone) return;
    const k = G.scale, p = standXY(v.x, v.y), y = p.y - Math.max(30 * k, (v.tall || 34 * k) + 2 * k) - 20 * k, size = Math.round(Math.max(10, 10.5 * k));
    c.save(); c.font = `${size}px Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    const w = c.measureText(it.text).width + 14 * k, h = size + 8 * k;
    c.fillStyle = 'rgba(30,14,10,0.9)'; c.strokeStyle = '#e0705f'; c.lineWidth = 1.2; c.beginPath(); if (c.roundRect) c.roundRect(p.x - w / 2, y - h / 2, w, h, h / 2); else c.rect(p.x - w / 2, y - h / 2, w, h); c.fill(); c.stroke();
    c.fillStyle = '#ffd9d0'; c.fillText(it.text, p.x, y + 1); c.restore();
  }
  function draw(t) {
    const c = S.ctx, st = S.state;
    if (!c || !st) return;
    c.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    c.clearRect(0, 0, G.w, G.h);
    const jolt = S.shake && t < S.shake && !still() ? (S.shake - t) / 180 : 0;
    // Behind the board: dusk above, dark earth below.
    const sky = c.createLinearGradient(0, 0, 0, G.h);
    const sko = skyOf(), sk = SKY[st.map.lair ? (st.dark ? 'dark' : 'lair') : sko.time === 'night' ? 'night' : sko.weather !== 'clear' ? sko.weather : (SKY[sko.time] ? sko.time : 'open')];
    sky.addColorStop(0, sk[0]); sky.addColorStop(0.55, sk[1]); sky.addColorStop(1, sk[2]);
    c.fillStyle = sky; c.fillRect(0, 0, G.w, G.h);
    // The land's own picture behind the board, where one has been made (assets/tactics/backdrops): it covers the
    // screen, and without one of its own for the hour or the weather it is tinted towards them.
    const bd = backdropOf(st, sko);
    if (bd) {
      const r = Math.max(G.w / bd.img.naturalWidth, G.h / bd.img.naturalHeight), bw = bd.img.naturalWidth * r, bh = bd.img.naturalHeight * r;
      c.drawImage(bd.img, (G.w - bw) / 2, (G.h - bh) / 2, bw, bh);
      const wash = !bd.own && sko.time === 'night' ? 'rgba(8,12,44,0.62)' : !bd.own && sko.time === 'dusk' ? 'rgba(150,70,40,0.26)' : sko.weather !== 'clear' ? 'rgba(96,106,116,0.38)' : null;
      if (wash) { c.fillStyle = wash; c.fillRect(0, 0, G.w, G.h); }
    }
    if (jolt) c.translate(Math.sin(t / 14) * 3 * jolt * G.scale, Math.cos(t / 11) * 2 * jolt * G.scale);      // a heavy blow jolts the board
    // …and the view pushes in a touch, about the middle, and eases back.
    const punch = S.punch && t < S.punch && !still() ? Math.sin(Math.PI * (S.punch - t) / 260) * 0.018 : 0;
    if (punch) { c.translate(G.w / 2, G.h / 2); c.scale(1 + punch, 1 + punch); c.translate(-G.w / 2, -G.h / 2); }
    const m = st.map, tint = tints(), k = G.scale;
    const units = Object.values(S.view).filter(v => !v.gone), order = tilesByDepth();
    for (let d = 0, i = 0; d <= m.w + m.h - 2; d++) {
      const row = [];
      while (i < order.length && order[i].d === d) row.push(order[i++]);
      for (const q of row) {
        const tile = m.tiles[q.y * m.w + q.x];
        const p = drawTile(c, q.x, q.y, tile, tint[q.x + ',' + q.y] || [], t);
        const cur = S.cursor && S.cursor.x === q.x && S.cursor.y === q.y, pick = S.pick && S.pick.x === q.x && S.pick.y === q.y;
        if (cur || pick) { c.strokeStyle = pick ? '#ffffff' : 'rgba(255,255,255,0.75)'; c.lineWidth = pick ? 2.5 : 1.5; diamond(c, { x: p.x, y: p.y + 1 }, k * 0.94); c.stroke(); }
      }
      for (const q of row) { const tile = m.tiles[q.y * m.w + q.x]; if (E().COVER[tile.t] || tile.t === 'fire') drawProp(c, q.x, q.y, tile); }
      for (const v of units) if (Math.ceil(depth(v.x, v.y) - 0.01) === d) drawUnit(c, v, t, 'body');
    }
    drawTurn(c, t);
    // Two who are bound and stand side by side: a soft tether between them, so it can be seen at a glance.
    for (const v of units) {
      const u = E().unit(st, v.id), o = u && u.side === 'player' && !v.lying ? E().besideBond(st, u) : null;
      if (!o || o.id < u.id) continue;      // once for each pair
      const p1 = standXY(v.x, v.y), ov = S.view[o.id], p2 = ov ? standXY(ov.x, ov.y) : null;
      if (!p2) continue;
      c.save(); c.strokeStyle = 'rgba(240, 207, 122, 0.75)'; c.lineWidth = 2.5 * Math.max(0.8, k); c.setLineDash([2 * k, 5 * k]); c.lineCap = 'round';
      c.beginPath(); c.moveTo(p1.x, p1.y - 2 * k); c.lineTo(p2.x, p2.y - 2 * k); c.stroke(); c.restore();
    }
    drawSky(c, t);
    // Over each head, after the light: health, block, class, what ails it; and what the foe who acts next has in mind.
    for (const v of units) drawUnit(c, v, t, 'hud');
    drawIntent(c, t);
    drawFx(c, t);
    if (S.mode === 'face' && !S.busy) drawFaceArrows(c);
    // Numbers that rise from a unit and fade.
    S.floats = S.floats.filter(f => t - f.t0 < 1000);
    for (const f of S.floats) {
      const age = (t - f.t0) / 1000, p = standXY(f.x, f.y);
      c.globalAlpha = Math.max(0, 1 - age * age);
      // A number of damage is the biggest thing on the board for a moment: it lands large and settles.
      const hurt = /^−\d/.test(f.text), size = (hurt ? 24 : f.big ? 17 : 13) * Math.max(0.85, k) * (hurt && !still() ? 1 + Math.max(0, 0.35 - age * 2.4) : 1);
      c.font = `bold ${Math.round(size)}px Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
      c.lineWidth = Math.max(3, size * 0.22); c.strokeStyle = 'rgba(42,18,6,0.95)';
      const y = p.y - (50 + (still() ? 12 : age * 26) + (f.row || 0) * (hurt ? 22 : 15)) * k;
      c.strokeText(f.text, p.x, y); c.fillStyle = hurt ? '#ffe08a' : f.col; c.fillText(f.text, p.x, y);
      c.globalAlpha = 1;
    }
  }
  function loop() {
    if (!S.open) return;
    draw(now());
    S.raf = global.requestAnimationFrame(loop);
  }

  // ── Effects: what flies and what bursts ───────────────────────────────────
  // Arrows, bolts, slashes, shields, sparkles: drawn by code on the board,
  // from what the ability is. S.fx holds whatever is in flight or fading:
  // { kind, from, to | at (board places, fractions allowed), t0, ms, seed }.
  // With reduced motion none of it is drawn; the numbers still appear.
  //
  // LOOK: ability → how it looks. Anything not listed is read from what it
  // does: a blow beside the user is a slash (a bite, from a creature), a hit
  // from afar a spark, block a shield, healing a glow, a boon a cheer, a
  // curse a mark.
  const LOOK = {
    a_shoot: 'arrow', a_part: 'arrow', a_pierce: 'arrow', a_aimed: 'arrow', a_mark: 'reticle', t_spot: 'reticle',
    w_spark: 'spark', w_bolt: 'fire', w_burst: 'fireburst', w_chill: 'frost', h_cinder: 'ember',
    w_ward: 'shield', h_ward: 'shield', h_steady: 'ward_ring', h_kindle: 'heal', t_ration: 'heal', t_drink: 'heal', h_bold: 'cheer',
    hex: 'hex', venom: 'venom', mend: 'heal', shriek: 'wail', howl: 'wail',
    v_swing: 'smash', t_tool: 'smash', g_shove: 'smash',      // a stick, a tool, a shoulder: a thud, where a Guard's blade rings
    // The higher rungs of the ladder (class levels 8 to 20). A block is a shield and a heal a glow without being listed.
    g_shield_bash: 'smash', g_hammer: 'smash', g_hold_line: 'ward_ring',
    a_hamstring: 'arrow', a_arrow_rain: 'arrow', a_pin: 'arrow', a_hail: 'arrow',
    w_scorch: 'fire', w_frost_lance: 'frost', w_chain: 'spark', w_fireball: 'fireburst',
    h_banish: 'ember', h_battle_cry: 'cheer', h_hearthlight: 'ward_ring',
  };
  const FLIES = { arrow: 1, spark: 1, fire: 1, fireburst: 1, frost: 1, ember: 1, hex: 1, venom: 1,
    stone: 1, dart: 1, vial: 1, gale: 1, sand: 1, spores: 1, curse: 1, boulder: 1, thunder: 1 };
  const LANDS_AS = { arrow: 'puff', spark: 'flare', fire: 'flare', fireburst: 'flare', ember: 'flare', frost: 'ice', hex: 'hexpop', venom: 'splat', slash: 'slash', bite: 'claw', wail: 'claw', claw: 'claw',
    stone: 'puff', dart: 'puff', vial: 'splat', gale: 'gust', sand: 'puff', spores: 'splat', curse: 'hexpop', boulder: 'thud', thunder: 'flare', thrust: 'poke', smash: 'thud', quake: 'thud' };
  // What an area ability leaves over the place it lands, and the ring one spreads when it is used around oneself.
  const BLOOMS = { fireburst: ['boom', 460], frost: ['ice', 380], spores: ['cloud', 620], curse: ['murk', 560], boulder: ['crack', 460], thunder: ['crack', 420] };
  const RINGS = { ward_ring: '#9fd0ff', wail: '#ff8a70', spores: '#9fdc5a', smash: '#f4efe2', quake: '#d8c39a', cheer: '#ffd27a', curse: '#b77cf0' };
  function lookOf(u, ev) {
    // A foe's ability says how it looks (lib/tactics_foes.js on the server); a class ability is in the table above.
    const own = (u.abilities || []).find(x => x.key === ev.key);
    if (own && own.look) return own.look;
    if (LOOK[ev.key]) return LOOK[ev.key];
    if (ev.kind === 'block') return 'shield';
    if (ev.kind === 'heal') return 'heal';
    if (ev.kind === 'buff') return 'cheer';
    if (ev.kind === 'debuff') return 'reticle';
    const far = Math.abs(ev.x - u.x) + Math.abs(ev.y - u.y) > 1;
    return far ? (u.side === 'enemy' ? 'hex' : 'spark') : (u.side === 'enemy' ? 'bite' : 'slash');
  }
  function fx(kind, at, ms, more) {
    if (still()) return;
    S.fx.push(Object.assign({ kind, at: { x: at.x, y: at.y }, t0: now(), ms, seed: Math.random() }, more || {}));
  }
  // A point above a board place: `up` pixels (at scale 1) above the ground there.
  const above = (m, up) => { const p = standXY(m.x, m.y); return { x: p.x, y: p.y - up * G.scale }; };
  const mix = (a, b, p) => ({ x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p });
  // Where something in flight is: from chest to chest, lifted in an arc.
  function flight(f, p) {
    const A = above(f.at, 24), B = above(f.to, 20), q = mix(A, B, p);
    q.y -= Math.sin(Math.PI * p) * Math.min(46, f.far * (f.arc || 6)) * G.scale;
    return q;
  }
  function glow(c, x, y, r, inner, outer) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, inner); g.addColorStop(0.45, outer); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill();
  }
  const PAINT = {
    // Sparks off a blow: a few bright bits thrown out and falling.
    sparks(c, f, p, k) {
      const o = above(f.at, 22), n = f.n || 5;
      c.save(); c.globalAlpha = 1 - p; c.fillStyle = '#ffe9a8';
      for (let i = 0; i < n; i++) { const a = f.seed * 6.3 + i * 6.283 / n + (i % 2) * 0.4, far = (10 + 22 * p + (i % 3) * 5) * k, r = Math.max(1, (2.4 - 1.6 * p) * k); c.beginPath(); c.arc(o.x + Math.cos(a) * far, o.y + Math.sin(a) * far * 0.7 + 18 * p * p * k, r, 0, 6.3); c.fill(); }
      c.restore();
    },
    arrow(c, f, p, k) {
      const a = flight(f, p), b = flight(f, Math.min(1, p + 0.04)), ang = Math.atan2(b.y - a.y, b.x - a.x);
      c.save(); c.translate(a.x, a.y); c.rotate(ang);
      c.strokeStyle = '#6b4a2e'; c.lineWidth = 2 * k; c.beginPath(); c.moveTo(-9 * k, 0); c.lineTo(6 * k, 0); c.stroke();
      c.fillStyle = '#e6e0d2'; c.beginPath(); c.moveTo(10 * k, 0); c.lineTo(4 * k, -3 * k); c.lineTo(4 * k, 3 * k); c.closePath(); c.fill();
      c.strokeStyle = '#f4efe2'; c.lineWidth = 1.5 * k; c.beginPath(); c.moveTo(-9 * k, 0); c.lineTo(-12 * k, -3 * k); c.moveTo(-9 * k, 0); c.lineTo(-12 * k, 3 * k); c.stroke();
      c.restore();
    },
    orb(c, f, p, k, r, inner, outer, tail) {
      for (let i = 5; i >= 1; i--) { const q = flight(f, Math.max(0, p - i * 0.045)); c.globalAlpha = 0.5 * (1 - i / 6); c.fillStyle = tail; c.beginPath(); c.arc(q.x, q.y, r * k * (1 - i / 9), 0, 6.3); c.fill(); }
      c.globalAlpha = 1;
      const a = flight(f, p); glow(c, a.x, a.y, r * 2.4 * k, inner, outer);
    },
    fire(c, f, p, k) { PAINT.orb(c, f, p, k, 5, '#fff6c0', '#ff8a2a', '#ff7a2a'); },
    fireburst(c, f, p, k) { PAINT.orb(c, f, p, k, 7, '#fff6c0', '#ff6a1a', '#ff5a1a'); },
    ember(c, f, p, k) { PAINT.orb(c, f, p, k, 4, '#ffe9a8', '#ff9a4a', '#ffa860'); },
    hex(c, f, p, k) { f.arc = 3; PAINT.orb(c, f, p, k, 5, '#f3dcff', '#a368e8', '#8d54d4'); },
    venom(c, f, p, k) { f.arc = 11; PAINT.orb(c, f, p, k, 4.5, '#eaffc0', '#7fc93a', '#6cb42c'); },
    sand(c, f, p, k) { f.arc = 2; PAINT.orb(c, f, p, k, 3.5, '#fff1c9', '#d9b877', '#cfa860'); },
    spores(c, f, p, k) { f.arc = 8; PAINT.orb(c, f, p, k, 5, '#f0ffd0', '#8fbf4a', '#7aa83c'); },
    curse(c, f, p, k) { f.arc = 4; PAINT.orb(c, f, p, k, 6, '#e9d0ff', '#6a3fa8', '#55308c'); },
    // Something solid thrown: a stone, a boulder, a little bottle.
    lump(c, f, p, k, r, fill, shine) {
      const a = flight(f, p);
      c.fillStyle = fill; c.strokeStyle = '#2a180c'; c.lineWidth = 1.2 * k; c.beginPath(); c.arc(a.x, a.y, r * k, 0, 6.3); c.fill(); c.stroke();
      c.fillStyle = shine; c.beginPath(); c.arc(a.x - r * 0.3 * k, a.y - r * 0.35 * k, r * 0.35 * k, 0, 6.3); c.fill();
    },
    stone(c, f, p, k) { f.arc = 9; PAINT.lump(c, f, p, k, 3.2, '#8d8678', '#c9c3b4'); },
    boulder(c, f, p, k) { f.arc = 13; PAINT.lump(c, f, p, k, 7.5, '#7d766a', '#b3ac9c'); },
    vial(c, f, p, k) { f.arc = 12; PAINT.lump(c, f, p, k, 3.8, '#6fcdb8', '#e6fff8'); },
    dart(c, f, p, k) {
      f.arc = 2;
      const a = flight(f, p), b = flight(f, Math.min(1, p + 0.04)), ang = Math.atan2(b.y - a.y, b.x - a.x);
      c.save(); c.translate(a.x, a.y); c.rotate(ang);
      c.strokeStyle = '#3d4a2a'; c.lineWidth = 1.6 * k; c.beginPath(); c.moveTo(-6 * k, 0); c.lineTo(5 * k, 0); c.stroke();
      c.fillStyle = '#d6f09a'; c.beginPath(); c.moveTo(8 * k, 0); c.lineTo(4 * k, -2 * k); c.lineTo(4 * k, 2 * k); c.closePath(); c.fill();
      c.fillStyle = '#c0524a'; c.fillRect(-8 * k, -1.6 * k, 3 * k, 3.2 * k);
      c.restore();
    },
    gale(c, f, p, k) {      // three pale curls of wind, one behind another
      f.arc = 1;
      c.strokeStyle = '#eaf6ff'; c.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const q = flight(f, Math.max(0, p - i * 0.09)), t = p * 14 + i * 2;
        c.globalAlpha = 0.9 - i * 0.25; c.lineWidth = (2.4 - i * 0.5) * k;
        c.beginPath(); c.arc(q.x, q.y, (5 + i * 2) * k, t, t + 3.6); c.stroke();
      }
      c.lineCap = 'butt'; c.globalAlpha = 1;
    },
    thunder(c, f, p, k) {      // a bolt out of the sky onto the place
      const B = above(f.to, 16), A = { x: B.x + 14 * k, y: B.y - 150 * k }, reach = Math.min(1, p * 2.4), n = 7;
      c.globalAlpha = p < 0.5 ? 1 : Math.max(0, 1 - (p - 0.5) / 0.5);
      for (const [w, col] of [[7, 'rgba(190,220,255,0.4)'], [2.6, '#ffffff']]) {
        c.strokeStyle = col; c.lineWidth = w * k; c.lineJoin = 'round'; c.beginPath(); c.moveTo(A.x, A.y);
        for (let i = 1; i <= n; i++) { const q = mix(A, B, reach * i / n), j = i === n ? 0 : (Math.sin(f.seed * 40 + i * 5.1) * 10 * k); c.lineTo(q.x + j, q.y); }
        c.stroke();
      }
      c.globalAlpha = 1;
    },
    frost(c, f, p, k) {
      for (let i = 4; i >= 0; i--) {
        const q = flight(f, Math.max(0, p - i * 0.05)), r = (6 - i) * k;
        c.globalAlpha = 1 - i / 5; c.fillStyle = i ? '#bfe6ff' : '#f2fbff';
        c.beginPath(); c.moveTo(q.x, q.y - r); c.lineTo(q.x + r * 0.6, q.y); c.lineTo(q.x, q.y + r); c.lineTo(q.x - r * 0.6, q.y); c.closePath(); c.fill();
      }
      c.globalAlpha = 1;
    },
    spark(c, f, p, k) {      // a jagged line that leaps the gap and fades
      const A = above(f.at, 24), B = above(f.to, 20), reach = Math.min(1, p * 1.8), n = 6;
      c.globalAlpha = p < 0.55 ? 1 : Math.max(0, 1 - (p - 0.55) / 0.45);
      for (const [w, col] of [[5, 'rgba(255,240,150,0.35)'], [2, '#fffbe0']]) {
        c.strokeStyle = col; c.lineWidth = w * k; c.lineJoin = 'round'; c.beginPath(); c.moveTo(A.x, A.y);
        for (let i = 1; i <= n; i++) { const q = mix(A, B, reach * i / n), j = i === n ? 0 : (Math.sin(f.seed * 40 + i * 7.3) * 7 * k); c.lineTo(q.x + j, q.y - j * 0.6); }
        c.stroke();
      }
      c.globalAlpha = 1;
    },
    // What lands: at a place, growing and fading.
    slash(c, f, p, k) {
      const a = above(f.at, 20), start = -2.4 + f.seed * 0.8, sweep = 2.2 * Math.min(1, p * 1.6);
      c.globalAlpha = 1 - p; c.strokeStyle = '#ffffff'; c.lineCap = 'round';
      for (const [r, w] of [[17, 3.5], [12, 2]]) { c.lineWidth = w * k; c.beginPath(); c.arc(a.x, a.y, r * k, start, start + sweep); c.stroke(); }
      c.lineCap = 'butt'; c.globalAlpha = 1;
    },
    claw(c, f, p, k) {
      const a = above(f.at, 20), len = 22 * k * Math.min(1, p * 2);
      c.globalAlpha = 1 - p * p; c.strokeStyle = '#ff6a55'; c.lineWidth = 2.6 * k; c.lineCap = 'round';
      for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(a.x - 8 * k + i * 6 * k, a.y - 10 * k); c.lineTo(a.x - 8 * k + i * 6 * k + len * 0.7, a.y - 10 * k + len); c.stroke(); }
      c.lineCap = 'butt'; c.globalAlpha = 1;
    },
    burst(c, f, p, k, ring, core, rays) {
      const a = above(f.at, f.low ? 4 : 18), r = (6 + 30 * p * (f.big || 1)) * k;
      c.globalAlpha = (1 - p) * 0.55; c.fillStyle = core; c.beginPath(); c.arc(a.x, a.y, r * 0.8, 0, 6.3); c.fill();
      c.globalAlpha = 1 - p; c.strokeStyle = ring; c.lineWidth = 3 * k * (1 - p * 0.6); c.beginPath(); c.arc(a.x, a.y, r, 0, 6.3); c.stroke();
      c.lineWidth = 2 * k;
      for (let i = 0; i < rays; i++) { const t = f.seed * 6 + i * 6.283 / rays; c.beginPath(); c.moveTo(a.x + Math.cos(t) * r * 0.7, a.y + Math.sin(t) * r * 0.7); c.lineTo(a.x + Math.cos(t) * r * 1.25, a.y + Math.sin(t) * r * 1.25); c.stroke(); }
      c.globalAlpha = 1;
    },
    puff(c, f, p, k) { PAINT.burst(c, Object.assign(f, { big: 0.45 }), p, k, '#f4efe2', 'rgba(255,255,255,0.5)', 0); },
    flare(c, f, p, k) { PAINT.burst(c, Object.assign(f, { big: 0.7 }), p, k, '#ffb347', '#ffd98a', 7); },
    boom(c, f, p, k) { PAINT.burst(c, Object.assign(f, { big: 1.5, low: true }), p, k, '#ff9a3c', '#ffc76a', 10); },
    ice(c, f, p, k) { PAINT.burst(c, Object.assign(f, { big: 0.8 }), p, k, '#cfeeff', '#eaf8ff', 6); },
    hexpop(c, f, p, k) { PAINT.burst(c, Object.assign(f, { big: 0.7 }), p, k, '#b77cf0', '#dcc0ff', 5); },
    splat(c, f, p, k) { PAINT.burst(c, Object.assign(f, { big: 0.6 }), p, k, '#8fd24a', '#c8f09a', 5); },
    gust(c, f, p, k) { PAINT.burst(c, Object.assign(f, { big: 0.75 }), p, k, '#eaf6ff', 'rgba(255,255,255,0.45)', 0); },
    thud(c, f, p, k) { PAINT.burst(c, Object.assign(f, { big: 0.9, low: true }), p, k, '#e8dcc0', '#fff4dc', 6); },
    crack(c, f, p, k) { PAINT.burst(c, Object.assign(f, { big: 1.4, low: true }), p, k, '#b89a6a', '#e2cfa8', 9); },
    cloud(c, f, p, k) { PAINT.burst(c, Object.assign(f, { big: 1.5, low: true }), p, k, '#9fdc5a', 'rgba(170,220,110,0.55)', 0); PAINT.bubbles(c, f, p, k); },
    murk(c, f, p, k) { PAINT.burst(c, Object.assign(f, { big: 1.5, low: true }), p, k, '#b77cf0', 'rgba(140,90,200,0.5)', 0); },
    poke(c, f, p, k) {      // a spear point: one straight flash through the place
      const a = above(f.at, 20), t = -0.5 + f.seed * 0.4, len = 22 * k * Math.min(1, p * 2.2);
      c.globalAlpha = 1 - p; c.strokeStyle = '#ffffff'; c.lineWidth = 3 * k; c.lineCap = 'round';
      c.beginPath(); c.moveTo(a.x - Math.cos(t) * len, a.y - Math.sin(t) * len); c.lineTo(a.x + Math.cos(t) * len * 0.5, a.y + Math.sin(t) * len * 0.5); c.stroke();
      c.lineCap = 'butt'; c.globalAlpha = 1;
    },
    shield(c, f, p, k) {
      const a = above(f.at, 22), s = (0.55 + 0.55 * Math.min(1, p * 1.7)) * k;
      c.save(); c.translate(a.x, a.y); c.scale(s, s); c.globalAlpha = (1 - p) * 0.9;
      c.beginPath(); c.moveTo(-13, -14); c.lineTo(13, -14); c.lineTo(13, 2); c.quadraticCurveTo(13, 14, 0, 20); c.quadraticCurveTo(-13, 14, -13, 2); c.closePath();
      c.fillStyle = 'rgba(120,180,255,0.45)'; c.fill(); c.strokeStyle = '#e6f3ff'; c.lineWidth = 2.2; c.stroke();
      c.beginPath(); c.moveTo(0, -14); c.lineTo(0, 20); c.moveTo(-13, -2); c.lineTo(13, -2); c.strokeStyle = 'rgba(230,243,255,0.6)'; c.lineWidth = 1.4; c.stroke();
      c.restore();
    },
    rising(c, f, p, k, col, draw) {      // small things rising round a unit
      const a = above(f.at, 8);
      for (let i = 0; i < 6; i++) {
        const ph = (p + i * 0.13) % 1, x = a.x + Math.sin(f.seed * 9 + i * 2.1) * 13 * k, y = a.y - ph * 38 * k;
        c.globalAlpha = Math.sin(Math.PI * ph) * (1 - p * 0.5); c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 2 * k; c.lineCap = 'round';
        draw(x, y, 4 * k);
      }
      c.lineCap = 'butt'; c.globalAlpha = 1;
    },
    heal(c, f, p, k) {
      const g = above(f.at, 0);
      c.globalAlpha = (1 - p) * 0.8; c.strokeStyle = '#a8e890'; c.lineWidth = 2.5 * k; c.beginPath(); c.ellipse(g.x, g.y, (10 + 16 * p) * k, (5 + 8 * p) * k, 0, 0, 6.3); c.stroke();
      PAINT.rising(c, f, p, k, '#b8f0a0', (x, y, r) => { c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); c.stroke(); });
    },
    cheer(c, f, p, k) { PAINT.rising(c, f, p, k, '#ffd27a', (x, y, r) => { c.beginPath(); c.moveTo(x - r, y + r * 0.6); c.lineTo(x, y - r * 0.6); c.lineTo(x + r, y + r * 0.6); c.stroke(); }); },
    bubbles(c, f, p, k) { PAINT.rising(c, f, p, k, '#9fdc5a', (x, y, r) => { c.beginPath(); c.arc(x, y, r * 0.6, 0, 6.3); c.stroke(); }); },
    droop(c, f, p, k) {
      const a = above(f.at, 44);
      for (let i = 0; i < 3; i++) {
        const ph = (p + i * 0.2) % 1, x = a.x + (i - 1) * 9 * k, y = a.y + ph * 26 * k;
        c.globalAlpha = Math.sin(Math.PI * ph); c.strokeStyle = '#c79af0'; c.lineWidth = 2 * k; c.lineCap = 'round';
        c.beginPath(); c.moveTo(x - 4 * k, y - 3 * k); c.lineTo(x, y + 3 * k); c.lineTo(x + 4 * k, y - 3 * k); c.stroke();
      }
      c.lineCap = 'butt'; c.globalAlpha = 1;
    },
    reticle(c, f, p, k) {
      const a = above(f.at, 20), r = (30 - 18 * Math.min(1, p * 1.5)) * k;
      c.globalAlpha = p < 0.7 ? 1 : (1 - p) / 0.3; c.strokeStyle = '#ff6a55'; c.lineWidth = 2 * k;
      c.beginPath(); c.arc(a.x, a.y, r, 0, 6.3); c.stroke();
      c.beginPath(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(a.x + dx * r * 0.6, a.y + dy * r * 0.6); c.lineTo(a.x + dx * r * 1.35, a.y + dy * r * 1.35); } c.stroke();
      c.globalAlpha = 1;
    },
    stars(c, f, p, k) {
      const a = above(f.at, 46);
      c.fillStyle = '#ffe27a'; c.globalAlpha = 1 - p * p;
      for (let i = 0; i < 3; i++) { const t = p * 5 + i * 2.094, x = a.x + Math.cos(t) * 12 * k, y = a.y + Math.sin(t) * 4 * k; c.beginPath(); for (let j = 0; j < 5; j++) { const q = j * 1.2566 - 1.5708, r = j % 2 ? 2 * k : 4.5 * k; c.lineTo(x + Math.cos(q) * r, y + Math.sin(q) * r); const q2 = q + 0.628; c.lineTo(x + Math.cos(q2) * 2 * k, y + Math.sin(q2) * 2 * k); } c.closePath(); c.fill(); }
      c.globalAlpha = 1;
    },
    dust(c, f, p, k) {
      const a = above(f.at, 2);
      c.fillStyle = '#d8cdb8';
      for (let i = 0; i < 6; i++) { const t = i * 1.047 + f.seed * 3, d = (6 + 22 * p) * k; c.globalAlpha = (1 - p) * 0.7; c.beginPath(); c.arc(a.x + Math.cos(t) * d, a.y + Math.sin(t) * d * 0.5 - p * 6 * k, (5 - 3 * p) * k, 0, 6.3); c.fill(); }
      c.globalAlpha = 1;
    },
    // A ring that spreads over the ground from someone: a ward on all friends, a howl at all foes.
    ring(c, f, p, k, col) {
      const g = above(f.at, 0), r = (f.tiles || 2) * G.tw * 0.5 * p * k;
      c.globalAlpha = (1 - p) * 0.9; c.strokeStyle = col; c.lineWidth = 3 * k;
      c.beginPath(); c.ellipse(g.x, g.y, r, r * 0.5, 0, 0, 6.3); c.stroke();
      c.globalAlpha = (1 - p) * 0.4; c.beginPath(); c.ellipse(g.x, g.y, r * 0.7, r * 0.35, 0, 0, 6.3); c.stroke();
      c.globalAlpha = 1;
    },
    ward_ring(c, f, p, k) { PAINT.ring(c, f, p, k, f.col || '#9fd0ff'); },
    wail(c, f, p, k) { PAINT.ring(c, f, p, k, f.col || '#ff8a70'); },
  };
  function drawFx(c, t) {
    S.fx = S.fx.filter(f => t - f.t0 < f.ms);
    for (const f of S.fx) {
      const paint = PAINT[f.kind], p = Math.max(0, Math.min(1, (t - f.t0) / f.ms));
      // A drawn effect, where one has been made (assets/tactics/fx): a strip of square frames, played once over the place.
      const art = !f.to && ASSETS.fx[f.kind], img = art ? sheet('/assets/tactics/fx/' + art.file) : null;
      if (img) { const n = Math.max(1, art.frames || 1), fw = art.w / n, o = above(f.at, 22), side = 96 * G.scale; c.drawImage(img, Math.min(n - 1, Math.floor(p * n)) * fw, 0, fw, art.h, o.x - side / 2, o.y - side / 2, side, side); }
      else if (paint) paint(c, f, p, G.scale);
    }
  }
  // Something leaves the user for a place and is waited for; then what it does on arriving.
  async function launch(look, from, to) {
    const far = Math.hypot(to.x - from.x, to.y - from.y), quick = look === 'spark' || look === 'thunder', ms = quick ? 280 : Math.max(200, Math.min(520, 95 * far));
    fx(look, from, ms, { to: { x: to.x, y: to.y }, far });
    await wait(quick ? 150 : ms);
    if (BLOOMS[look]) fx(BLOOMS[look][0], to, BLOOMS[look][1]);
  }

  // ── Showing what the engine did ───────────────────────────────────────────
  const wait = ms => new Promise(r => global.setTimeout(r, still() ? Math.min(ms, 60) : ms / speedOf()));
  function tween(v, to, ms) {
    return new Promise(resolve => {
      if (still() || ms <= 0) { Object.assign(v, to); return resolve(); }
      ms = ms / speedOf();
      const from = {}, t0 = now();
      for (const key of Object.keys(to)) from[key] = v[key] || 0;
      const step = () => {
        const q = Math.min(1, (now() - t0) / ms);
        for (const key of Object.keys(to)) v[key] = from[key] + (to[key] - from[key]) * q;
        if (q < 1 && S.open) global.requestAnimationFrame(step); else resolve();
      };
      step();
    });
  }
  function float(v, text, col, big) {
    const row = S.floats.filter(f => f.id === v.id && now() - f.t0 < 350).length;
    S.floats.push({ id: v.id, x: v.x, y: v.y, text, col, big: !!big, t0: now(), row });
  }
  function syncView() {
    for (const u of S.state.units) {
      const v = S.view[u.id] || (S.view[u.id] = { id: u.id, seed: Math.random() * 6 });
      Object.assign(v, { x: u.x, y: u.y, face: u.face, hp: u.hp, block: u.block, st: { ...u.st }, gone: u.down && u.side !== 'player', lying: u.down && u.side === 'player', hidden: !!u.hidden, alpha: u.down && u.side !== 'player' ? 0 : 1, walking: false, lx: 0, ly: 0 });
    }
  }
  function banner(text) {
    const b = S.el && S.el.querySelector('.kwtc-banner');
    if (!b) return;
    b.textContent = text; b.classList.add('is-on');
    global.clearTimeout(S.banner);
    S.banner = global.setTimeout(() => b.classList.remove('is-on'), 1100);
  }
  // What just happened, in words: the latest for a screen reader (the live region), and the last three over the board.
  const say = text => {
    const h = S.el && S.el.querySelector('.kwtc-log'); if (h) h.textContent = text;
    const f = S.el && S.el.querySelector('.kwtc-feed');
    if (!f || !text || S.demo || (S.state && S.state.status === 'placing')) return;      // the placing screen says its own piece
    S.lines = (S.lines || []).filter(l => l !== text).concat([text]).slice(-3);
    f.innerHTML = S.lines.map(l => `<p>${esc(l)}</p>`).join('');
  };
  async function play(events) {
    const e = E(), name = id => (e.unit(S.state, id) || {}).name || '', epoch = S.epoch;
    for (const ev of events || []) {
      if (!S.open || S.epoch !== epoch) return;
      const v = S.view[ev.id];
      if (ev.type === 'move') {
        v.walking = true; v.hidden = false; sfx('step');
        for (let i = 1; i < ev.path.length; i++) {
          v.face = e.DIR_KEYS.find(d => e.DIRS[d][0] === ev.path[i].x - ev.path[i - 1].x && e.DIRS[d][1] === ev.path[i].y - ev.path[i - 1].y) || v.face;
          await tween(v, { x: ev.path[i].x, y: ev.path[i].y }, 150);
        }
        v.walking = false; v.face = ev.face;
      } else if (ev.type === 'face') v.face = ev.face;
      else if (ev.type === 'use') {
        banner(`${name(ev.id)}: ${ev.icon || ''} ${ev.name}`); say(`${name(ev.id)} uses ${ev.name}.`);
        const user = e.unit(S.state, ev.id);
        const look = lookOf({ x: Math.round(v.x), y: Math.round(v.y), side: user.side, abilities: user.abilities }, ev), aimed = ev.x !== Math.round(v.x) || ev.y !== Math.round(v.y);
        sfx(soundOf(user, ev, look));
        S.cast = look;
        if (aimed) {
          const dx = Math.sign(ev.x - v.x) * 0.22, dy = Math.sign(ev.y - v.y) * 0.22;
          await tween(v, { lx: dx, ly: dy }, 90);
          // What flies is waited for, so the hit lands when it arrives.
          if (FLIES[look] && !still()) await launch(look, { x: v.x, y: v.y }, { x: ev.x, y: ev.y });
          await tween(v, { lx: 0, ly: 0 }, 110);
        } else {
          if (RINGS[look]) fx('wail', v, 520, { tiles: 2.4, col: RINGS[look] });
          await wait(160);
        }
      } else if (ev.type === 'hit') {
        v.flash = now() + 240; v.hp = ev.hp;
        fx(LANDS_AS[S.cast] || 'slash', v, 300); fx('sparks', v, 420, { n: ev.dmg >= 20 ? 9 : 5 });
        // A heavy blow: the board jolts, the view pushes in a touch, and everything holds for a breath.
        if (ev.dmg >= 20 || ev.side === 'back') { S.shake = now() + 180; S.punch = now() + 260; await wait(70); }
        float(v, '−' + ev.dmg, '#ffd9d0', true);
        if (ev.side !== 'front') float(v, ev.side === 'back' ? 'From behind!' : 'Flanked', '#ffd27a');
        if (ev.blocked) float(v, 'blocked ' + ev.blocked, '#9fd0ff');
        if (ev.braced) float(v, 'Braced', '#9fd0ff');       // a passive: the first hit of the round does a third less
        if (ev.cover) float(v, 'In cover', '#bfe3a8');        // a tree or a rock on the side the shot came from
        if (ev.beside) float(v, '🤝 Side by side', '#bfe3a8');      // beside someone they are bound to: a tenth less
        if (ev.above > 15) float(v, 'From above', '#ffd27a');
        if (ev.aloft) float(v, 'Too high: half', '#9fd0ff');    // a boss's trick: a shot from below her
        if (ev.shell) float(v, 'Shell: half', '#9fd0ff');       // a boss's trick: a blow to his front
        if (ev.warded) float(v, `🔰 Warded: −${ev.warded}%`, '#9fd0ff');
        if (ev.burst) float(v, '💥 The barrel!', '#ffd27a');
        if (ev.dodged) { float(v, 'Ducked: half', '#9fd0ff'); v.st.dodge = 0; }
        v.block = Math.max(0, (v.block || 0) - ev.blocked);
        say(`${name(ev.id)} takes ${ev.dmg}${ev.side === 'back' ? ', struck from behind' : ev.side === 'side' ? ', flanked' : ''}.`);
        await wait(360);
      } else if (ev.type === 'block') { v.block = ev.block; fx('shield', v, 520); float(v, '🛡 +' + ev.amount, '#9fd0ff'); await wait(220); }
      // Block left over is halved as its bearer's turn begins: the bar shortens, and nothing is said.
      else if (ev.type === 'fade') { v.block = ev.block; }
      // The defences that are not block.
      else if (ev.type === 'guard') {
        const W = { ward: [`🔰 Warded${ev.pct ? ` −${ev.pct}%` : ''}`, 'shield'], dodge: [ev.pct >= 100 ? '💨 Ready to dodge' : '🙇 Ducking', 'shield'], cover: ['🤝 Covered', 'shield'], share: ['🤞 Oath sworn', 'cheer'], regen: ['💗 Mending', 'heal'], cleanse: ['✨ Cleansed', 'heal'] }[ev.what] || ['🛡', 'shield'];
        if (ev.what === 'ward') v.st.ward = ev.turns; else if (ev.what === 'dodge') v.st.dodge = 2; else if (ev.what === 'share') v.st.share = ev.turns; else if (ev.what === 'regen') v.st.regen = ev.turns;
        else if (ev.what === 'cleanse') for (const k of ev.gone || []) v.st[k] = 0;
        fx(W[1], v, 620); float(v, W[0], '#9fd0ff', true);
        say(ev.what === 'cover' ? `${name(ev.by)} steps in front of ${name(ev.id)}.` : ev.what === 'share' ? `${name(ev.by)} swears to take half of what lands on ${name(ev.id)}.` : `${name(ev.id)}: ${W[0].replace(/^\S+\s/, '').toLowerCase()}.`);
        await wait(240);
      }
      // Hazard ground, and what can be broken.
      else if (ev.type === 'hazard') { v.hp = ev.hp; v.flash = now() + 220; fx(ev.kind === 'fire' ? 'cheer' : 'slash', v, 420); float(v, `${ev.kind === 'fire' ? '🔥' : '🌿'} −${ev.amount}`, '#ffd9d0', true); say(ev.kind === 'fire' ? `${name(ev.id)} is in the fire.` : `${name(ev.id)} is scratched by the brambles.`); await wait(300); }
      else if (ev.type === 'prop') { fx('dust', { x: ev.x, y: ev.y }, 360); sfx('push'); await wait(120); }
      else if (ev.type === 'broke') { fx('dust', { x: ev.x, y: ev.y }, 620); if (ev.kind === 'barrel') { fx('cheer', { x: ev.x, y: ev.y }, 700); S.shake = now() + 360; say('The barrel bursts.'); } else say('The crate breaks.'); sfx('down_foe'); await wait(ev.kind === 'barrel' ? 320 : 200); }
      else if (ev.type === 'cover') { fx('shield', v, 520); float(v, '🤝 Steps in!', '#9fd0ff', true); say(`${name(ev.id)} takes the hit meant for ${name(ev.for)}.`); await wait(200); }
      else if (ev.type === 'dodge') { v.st.dodge = 0; float(v, '💨 Dodged!', '#bfe3a8', true); say(`${name(ev.id)} is somewhere else: it misses.`); sfx('push'); await wait(320); }
      else if (ev.type === 'share') { v.hp = ev.hp; v.block = Math.max(0, (v.block || 0) - (ev.blocked || 0)); v.flash = now() + 200; float(v, ev.dmg ? `🤞 −${ev.dmg}` : `🤞 blocked ${ev.blocked}`, '#ffd9d0', true); say(`${name(ev.id)} takes ${ev.dmg + (ev.blocked || 0)} of it, as sworn.`); await wait(260); }
      else if (ev.type === 'regen') { v.hp = ev.hp; v.st.regen = Math.max(0, (v.st.regen || 1) - 1); if (ev.amount) { fx('heal', v, 600); float(v, '💗 +' + ev.amount, '#a8e890', true); await wait(220); } }
      else if (ev.type === 'heal') { v.hp = ev.hp; fx('heal', v, 800); float(v, '+' + ev.amount, '#a8e890', true); await wait(300); }
      else if (ev.type === 'status') {
        v.st[ev.name] = ev.now;
        fx({ bold: 'cheer', vulnerable: 'reticle', weak: 'droop', slow: 'ice', poison: 'bubbles', stun: 'stars' }[ev.name] || 'droop', v, 700);
        float(v, (STATUS[ev.name] || [ev.name])[0] + ' ' + ev.amount, '#fff3d6'); await wait(180);
      }
      else if (ev.type === 'edge') { fx('cheer', v, 700); float(v, '🧪 Tonic', '#ffd27a', true); say(`${name(ev.id)} drinks a tonic.`); await wait(260); }
      else if (ev.type === 'light') { fx('cheer', v, 900); float(v, '🕯️ Lit!', '#ffd27a', true); say('A torch is lit: the lair is dark no longer.'); await wait(320); }
      else if (ev.type === 'rise') { v.hp = ev.hp; v.st = {}; v.block = 0; fx('cheer', v, 900); S.shake = now() + 260; float(v, 'Rises again!', '#e0b0ff', true); say(`${name(ev.id)} rises again.`); sfx('down_friend'); await wait(520); }
      else if (ev.type === 'form') {
        // The second form: what ailed it is gone, the board shakes, and the banner names it.
        v.st = (v.st && v.st.bold) ? { bold: v.st.bold } : {};
        fx('cheer', v, 1200); S.shake = now() + 420; banner(`${ev.icon || ''} ${name(ev.id).split(',')[0]}: ${ev.name}`);
        float(v, `${ev.icon || ''} ${ev.name}!`, '#ffb070', true); say(`${name(ev.id)} changes. ${ev.says}`); sfx('down_friend'); paintTop(); await wait(1100);
      }
      else if (ev.type === 'hold') { float(v, ev.what === 'stun' ? 'Shrugs it off' : 'Stands firm', '#fff3d6', true); say(`${name(ev.id)} is hard to hold: ${ev.what === 'stun' ? 'the stun does not take' : 'it is not moved'}.`); await wait(320); }
      else if (ev.type === 'rubble') { fx('dust', { x: ev.x, y: ev.y }, 520); say('The boulder stays where it fell.'); await wait(160); }
      else if (ev.type === 'hide') { v.hidden = true; float(v, 'Hidden', '#e0a83a', true); say(`${name(ev.id)} is hidden in the leaves.`); await wait(260); }
      else if (ev.type === 'show') { v.hidden = false; }
      else if (ev.type === 'push') { v.hidden = false; if (!ev.step) sfx('push'); if (ev.swept) { float(v, '🌀 Carried downstream', '#9fd0ff', true); say(`${name(ev.id)} is carried a tile downstream.`); } if (ev.pull) { float(v, 'Dragged!', '#ffd27a', true); say(`${name(ev.id)} is dragged across the board.`); } await tween(v, { x: ev.to.x, y: ev.to.y }, 140); }
      else if (ev.type === 'poison') { v.hp = ev.hp; fx('bubbles', v, 700); float(v, '☠ −' + ev.amount, '#c8e070', true); await wait(300); }
      else if (ev.type === 'skip') { fx('stars', v, 900); float(v, 'Stunned', '#fff3d6'); say(`${name(ev.id)} is stunned and loses the turn.`); await wait(420); }
      else if (ev.type === 'down') {
        const foe = e.unit(S.state, ev.id).side === 'enemy';
        say(`${name(ev.id)} is down.`); sfx(foe ? 'down_foe' : 'down_friend'); fx('dust', v, 520);
        // A creature is gone; a citizen lies where they fell, and can be healed back up.
        if (foe) { await tween(v, { alpha: 0 }, 380); v.gone = true; }
        else { v.hp = 0; v.block = 0; v.st = {}; v.lying = true; float(v, 'Down', '#ffd9d0', true); await wait(380); }
      }
      else if (ev.type === 'raise') { v.lying = false; v.st = {}; fx('cheer', v, 800); float(v, 'Back up!', '#ffd27a', true); say(`${name(ev.id)} is back on their feet.`); await wait(260); }
      else if (ev.type === 'counter') { fx('slash', S.view[ev.target] || v, 300); float(v, 'Counter!', '#ffd27a', true); sfx('hit'); say(`${name(ev.id)} strikes back.`); await wait(260); }
      else if (ev.type === 'round') { S.round = ev.n; paintTop(); }
      else if (ev.type === 'turn') { paintTop(); await wait(90); }
    }
    if (S.epoch !== epoch) return;
    syncView();
  }

  // ── The screen around the board ───────────────────────────────────────────
  const land = l => (l ? l[0].toUpperCase() + l.slice(1) : '');
  function shell() {
    const s = S.setup;
    return `<header class="kwtc-top">`
      + `<div class="kwtc-title"><b>⚔ ${esc(s.name || 'A battle')}</b><span>${esc(s.skull || '')} ${esc(land(s.land))} · <span title="${esc(placeOf()[2])}">${placeOf()[1]} ${esc(placeOf()[0])}</span>${lairOf() ? '' : [skyOf().weather, skyOf().time].filter(k => SKY_WORDS[k]).map(k => ` · <span title="${esc(SKY_WORDS[k][2])}">${SKY_WORDS[k][0]} ${esc(SKY_WORDS[k][1])}</span>`).join('')} · seed ${esc(s.seed)} · practice field</span></div>`
      + `<div class="kwtc-order" aria-label="Who acts next"></div>`
      + `<button type="button" class="kw-btn quiet kwtc-x" data-kwt="close" aria-label="Leave the battle">✕</button></header>`
      + `<div class="kwtc-board"><canvas class="kwtc-canvas" tabindex="0" aria-label="The battlefield. Arrow keys move the cursor, Enter chooses, Escape cancels."></canvas>`
      + `<div class="kwtc-banner" aria-hidden="true"></div><div class="kwtc-who" aria-live="polite"></div><div class="kwtc-ask"></div><div class="kwtc-goal"></div><div class="kwtc-teach"></div><div class="kwtc-feed" aria-hidden="true"></div><div class="kwtc-tipbox" aria-hidden="true"></div>`
      + `<div class="kwtc-turnview"><button type="button" class="kw-btn" data-kwt="zoom-out" aria-label="Zoom out" title="Zoom out (−)">−</button><button type="button" class="kw-btn" data-kwt="zoom-in" aria-label="Zoom in" title="Zoom in (+)">＋</button>`
      + `<button type="button" class="kw-btn" data-kwt="rot-l" aria-label="Turn the view left" title="Turn the view (Q)">⟲</button><button type="button" class="kw-btn" data-kwt="rot-r" aria-label="Turn the view right" title="Turn the view (R)">⟳</button>`
      + `<button type="button" class="kw-btn kwtc-speed" data-kwt="speed" aria-label="How fast turns are played: ${speedOf()} times" title="How fast turns are played (F)">${SPEED_MARK[speedOf()]}</button></div>`
      + `<div class="kwtc-end" hidden></div></div>`
      + `<footer class="kwtc-panel"><div class="kwtc-acts"></div><div class="kwtc-hint"></div><div class="kwtc-log kw-sr" role="status" aria-live="polite"></div></footer>`;
  }
  // How fast turns are played: 1, 2 or 3 times (kept between battles). Waits and walks are divided by it.
  const SPEED_MARK = { 1: '1×', 2: '2×', 3: '3×' };
  function speedOf() {
    if (S.speed == null) { let v = 1; try { v = Number(global.localStorage.getItem('kwt_speed')) || 1; } catch (e) { /* private window */ } S.speed = v >= 1 && v <= 3 ? Math.round(v) : 1; }
    return S.speed;
  }
  function nextSpeed() {
    S.speed = speedOf() % 3 + 1;
    try { global.localStorage.setItem('kwt_speed', String(S.speed)); } catch (e) { /* private window */ }
    const b = S.el && S.el.querySelector('.kwtc-speed');
    if (b) { b.textContent = SPEED_MARK[S.speed]; b.setAttribute('aria-label', `How fast turns are played: ${S.speed} times`); }
    say(`Turns are played ${S.speed === 1 ? 'at their own pace' : S.speed === 2 ? 'twice as fast' : 'three times as fast'}.`);
  }
  // What winning takes, and how far along it is: every foe down (the engine's rule), counted.
  function goalHtml(st) {
    const foes = st.units.filter(u => u.side === 'enemy'), down = foes.filter(u => u.down).length, boss = bossOf();
    return `<span class="kwtc-goal-chip" title="The battle is won when every foe is down."><span aria-hidden="true">🎯</span> ${boss ? `Bring down ${esc(boss.name.split(',')[0])}${foes.length > 1 ? ' and its band' : ''}` : 'Defeat them all'} <b>${down} of ${foes.length}</b></span>`;
  }
  function paintTop() {
    const e = E(), st = S.state, box = S.el && S.el.querySelector('.kwtc-order');
    if (!box || !st) return;
    // A skin for the panels and the bar's slots, where one has been made (assets/tactics/ui): the stylesheet uses it.
    for (const part of ['panel', 'slot']) {
      const a = (ASSETS.ui || {})[part], on = !!a;
      if (S.el.classList.contains('has-skin-' + part) !== on) { S.el.classList.toggle('has-skin-' + part, on); if (on) S.el.style.setProperty('--kwtc-skin-' + part, `url("/assets/tactics/ui/${a.file}")`); }
    }
    // Who is left to act this round, then the round after: a mark stands between them.
    const alive = id => { const u = e.unit(st, id); return u && !u.down; };
    const now = st.order.slice(st.index).filter(alive), ids = now.concat(e.computeOrder(st).filter(alive)).slice(0, 9);
    box.innerHTML = `<span class="kwtc-round">Round ${st.round}</span>` + ids.map((id, i) => {
      const u = e.unit(st, id);
      const face = u.side === 'enemy' ? faceOf(u) : portraitOf(u);
      // A citizen's face is their class's portrait where one has been made (assets/tactics/portraits); else it is drawn from the villager sheet (drawFaces), ringed in their class's colour, with the class's mark at its foot.
      return (i === now.length && i > 0 ? '<span class="kwtc-next" title="The next round begins here" aria-hidden="true"></span>' : '')
        + `<button type="button" class="kwtc-chip is-${u.side}${i === 0 ? ' is-now' : ''}${face ? ' has-face' : ''}${u.side === 'player' ? ' kwtc-hero-face' : ''}" data-kwt="who" data-id="${esc(u.id)}" style="--kwtc-class:${CLASS_COLOUR[u.cls] || CLASS_COLOUR.creature}" title="${esc(u.name)}" aria-label="${esc(u.name)}${i === 0 ? ', acting now' : ''}">`
        + (face ? `<img src="${esc(face)}" alt="" draggable="false">` : u.side === 'player' ? `<i aria-hidden="true">${esc(u.icon || '•')}</i><canvas width="88" height="88" aria-hidden="true"></canvas><b class="kwtc-chip-cls" aria-hidden="true">${esc(u.icon || '')}</b>` : esc(u.icon || '•')) + `</button>`;
    }).join('');
    const goal = S.el.querySelector('.kwtc-goal'), gh = st.status === 'active' || st.status === 'placing' ? goalHtml(st) : '';
    if (goal && goal.innerHTML !== gh) goal.innerHTML = gh;
  }
  const reachText = a => (a.shape === 'around' ? (a.radius >= 20 ? 'the whole party' : `all within ${a.radius}`) : !a.min && a.max === 1 && a.target !== 'enemy' ? 'self or beside' : a.target === 'self' || !a.max ? 'self' : a.min === a.max ? `reach ${a.max}` : `reach ${Math.max(1, a.min)}–${a.max}`);
  function effectText(a) {
    const bits = [];
    if (a.dmg) bits.push(a.dmg + ' damage');
    if (a.block) bits.push(a.block + ' block');
    if (a.heal) bits.push('heal ' + a.heal);
    if (a.healPct) bits.push(`heals ${a.healPct > 0.3 ? 'a third' : a.healPct >= 0.2 ? 'a fifth' : 'a tenth'} of their health${a.shape === 'around' ? ', everyone' : ''}`);
    for (const k of Object.keys(a.fx || {})) {
      if (k === 'push') bits.push('pushes back'); else if (k === 'step') bits.push('steps back'); else if (k === 'bold') bits.push('next attack +' + a.fx[k]);
      else if (k === 'pull') bits.push('drags them to it'); else if (k === 'rubble') bits.push('leaves a rock');
      else if (k === 'edge') bits.push('blows a fifth stronger this fight'); else if (k === 'light') bits.push('lights the lair');
      else if (guardText(k, a.fx[k], a)) bits.push(guardText(k, a.fx[k], a));
      else bits.push((STATUS[k] || [k])[0].toLowerCase() + ' ' + a.fx[k]);
    }
    if (a.shape === 'line') bits.push('down the line'); if (a.shape === 'burst') bits.push(a.radius > 1 ? `and all within ${a.radius} of them` : 'and those beside');
    return bits.join(', ');
  }
  // What a citizen holds: the kind of weapon and the shield change what their abilities do (the server's
  // lib/gear_kinds.js). One short line; the full words are in its title.
  function gearBits(u) {
    const g = u && u.gear, bits = [];
    if (!g) return '';
    if (g.weapon) bits.push(`<span title="${esc(g.weapon.says || '')}">${esc(g.weapon.icon || '')} ${esc(g.weapon.name)}</span>`);
    if (g.shield) bits.push(`<span title="${esc(g.shield.says || '')}">${esc(g.shield.icon || '')} ${esc(g.shield.name)}</span>`);
    return bits.join(' · ');
  }
  // The line under a citizen's facts: what they hold, and the passive they carry (the server's lib/tactics_study.js).
  // What a citizen's bonds are worth, in a sentence (the server's lib/dungeon_bonds.js; the engine's "Bonds").
  const bondSays = u => `Bound to ${u.bond_info.map(b => `${b.name} (${b.label})`).join(', ')}. Standing beside one of them, every hit on this citizen does a tenth less. Being in the party together already gave them a little more health.`;
  function gearLine(u) {
    const p = u && u.passive_info, tr = u && u.trick;
    const parts = [gearBits(u), p ? `<span class="kwtc-passive" title="${esc(p.says || '')}">${esc(p.icon || '')} ${esc(p.name)}</span>` : '', tr ? `<span class="kwtc-passive" title="${esc(tr.says || '')}">${esc(tr.icon || '')} ${esc(tr.name)}</span>` : '',
      u && u.form ? `<span class="kwtc-passive kwtc-form${u.formed ? ' is-on' : ''}" title="${esc(formSays(u))}">${esc(u.form.icon || '')} ${u.formed ? esc(u.form.name) : 'Changes ' + formWhen(u)}</span>` : '',
      u && u.steady ? `<span class="kwtc-passive kwtc-firm${firmNow(u) ? ' is-on' : ''}" title="${esc(HOLD_SAYS)}">⚓ ${firmNow(u) ? 'Standing firm' : 'Hard to hold'}</span>` : '',
      u && u.light ? '<span class="kwtc-passive" title="Lights the way in a dark place, for them and whoever stands beside them">🏮 Light</span>' : '',
      u && u.bond_info && u.bond_info.length ? `<span class="kwtc-passive kwtc-bond${E().besideBond(S.state, u) ? ' is-on' : ''}" title="${esc(bondSays(u))}">🤝 ${esc(u.bond_info.map(b => b.name.split(' ')[0]).join(', '))}</span>` : ''].filter(Boolean);
    return parts.length ? `<div class="kwtc-card-gear">${parts.join(' · ')}</div>` : '';
  }
  // A face for a card: a citizen's head from the villager sheet (drawFaces fills the canvas; their class's emoji until
  // then), a foe's picture where there is one, else its emoji. Ringed in the class's colour.
  function faceHtml(u) {
    const art = u.side === 'enemy' ? faceOf(u) : portraitOf(u);
    return `<span class="kwtc-hero-face kwtc-mug${art ? ' has-img' : ''}${u.side === 'enemy' ? ' is-foe' : ''}" style="--kwtc-class:${CLASS_COLOUR[u.cls] || CLASS_COLOUR.creature}" aria-hidden="true">`
      + (art ? `<img src="${esc(art)}" alt="" draggable="false">` : `<i>${esc(u.icon || '•')}</i>${u.side === 'player' ? '<canvas width="88" height="88"></canvas>' : ''}`) + `</span>`;
  }
  const RANKS = { minion: 'Minion', regular: 'Creature', heavy: 'Heavy', elite: 'Elite', boss: 'Boss' };
  // Who a unit is, in a few words: "Guard · Lv 4", or a foe's rank.
  const whoLine = u => (u.side === 'player' ? `${u.label || 'Villager'}${u.class_level ? ' · Lv ' + u.class_level : ''}` : (RANKS[u.rank] || 'Creature'));
  // Who stands in front of this unit (Cover), or shares its hurt (an Oath), as a chip on its card.
  function coverChip(u) {
    const st = S.state, by = u.coverBy && st ? E().unit(st, u.coverBy) : null, sh = (u.st.share || 0) > 0 && u.shareBy && st ? E().unit(st, u.shareBy) : null;
    return (by && !by.down ? `<span class="kwtc-ail" title="Until ${esc(by.name)}'s next turn, hits aimed at them land on ${esc(by.name)}, if within two tiles.">🤝 Covered by ${esc(by.name.split(' ')[0])}</span>` : '')
      + (sh && !sh.down ? `<span class="kwtc-ail" title="${esc(sh.name)} takes ${Math.round((u.sharePct || 0.5) * 100)}% of every hit on them.">🤞 ${esc(sh.name.split(' ')[0])}'s oath</span>` : '');
  }
  function unitCard(u, v) {
    const e = E(), now = e.current(S.state) === u && u.side === 'player', left = now ? e.movesLeft(S.state) : 0;
    const ails = Object.keys(STATUS).filter(s => (u.st[s] || 0) > 0).map(s => `<span class="kwtc-ail">${ASSETS.status[s] ? `<img class="kwtc-ic" src="/assets/tactics/status/${esc(ASSETS.status[s])}" alt="" draggable="false"> ` : ''}${esc(STATUS[s][0])} ${u.st[s]}</span>`).join('');
    return `<div class="kwtc-card is-${u.side}">${faceHtml(u)}<div class="kwtc-card-body"><div class="kwtc-card-name"><b>${esc(u.name)}</b> <span>${esc(whoLine(u))}</span></div>`
      + (u.block > 0 ? `<div class="kwtc-hp kwtc-blockrow"><span class="kwtc-hp-l" aria-hidden="true">🛡</span><div class="kwtc-bar kwtc-bar-block" role="img" aria-label="Block ${u.block}: it soaks hits, and what is left is halved each turn" title="Block soaks hits until it is used up. What is left is halved at the start of each of their turns."><i style="width:${Math.max(4, Math.min(100, Math.round(100 * u.block / u.maxHp)))}%"></i><em>${u.block}</em></div></div>` : '')
      + `<div class="kwtc-hp"><span class="kwtc-hp-l" aria-hidden="true">HP</span><div class="kwtc-bar" role="img" aria-label="Health ${u.hp} of ${u.maxHp}${u.form && !u.formed && u.form.on !== 'rise' ? ', its second form at half' : ''}"><i style="width:${Math.round(100 * u.hp / u.maxHp)}%"></i>${u.form && !u.formed && u.form.on !== 'rise' ? '<u class="kwtc-bar-form" aria-hidden="true"></u>' : ''}<em>${u.hp} / ${u.maxHp}</em></div></div>`
      + `<div class="kwtc-card-facts">${now ? `<span class="kwtc-steps" role="img" aria-label="👣 ${left} of ${e.moveOf(u)} step${e.moveOf(u) === 1 ? '' : 's'} left" title="${left} of ${e.moveOf(u)} step${e.moveOf(u) === 1 ? '' : 's'} left">Steps ${Array.from({ length: e.moveOf(u) }, (_, i) => `<i${i < left ? ' class="is-on"' : ''}></i>`).join('')}</span>` : `Move ${e.moveOf(u)}`} · Jump ${u.jump || 1}${u.armour ? ' · Armour ' + u.armour : ''} ${ails}${coverChip(u)}${u.hidden ? `<span class="kwtc-ail" title="${esc(KIND.leaves[2])}">🍂 Hidden</span>` : ''}</div>${gearLine(u)}</div></div>`;
  }
  // What comes after a blow, as far as can be said: the foe falls, or it is left standing and near enough to answer.
  function thenLine(u, a, t, after) {
    if (!a.dmg || t.side === u.side) return '';
    if (after <= 0) return '<span class="kwtc-fore-then">Then: it falls.</span>';
    const e = E(), far = e.dist(t.x, t.y, u.x, u.y), stunned = (t.st.stun || 0) > 0 || (a.fx && a.fx.stun), arm = Math.max(1, ...(t.abilities || []).filter(x => x.dmg && !x.item).map(x => x.max || 1));
    if (stunned) return '';
    return `<span class="kwtc-fore-then">Then: ${far <= e.moveOf(t) + arm ? `it can still reach ${esc(u.name.split(' ')[0])}` : `it is too far to answer ${esc(u.name.split(' ')[0])} next turn`}.</span>`;
  }
  function forecastHtml(u, a, tile) {
    const lines = E().forecast(S.state, u, a, tile.x, tile.y);
    if (!lines.length) return '';
    return `<div class="kwtc-fore">` + lines.map(l => {
      const bits = [];
      if (a.dmg) bits.push(`<b>${l.dmg} damage</b>${l.side === 'back' ? ` from behind (+${Math.round(((a.back || 1.5) - 1) * 100)}%)` : l.side === 'side' ? ' on the flank (+25%)' : ''}${l.high ? `, from above (+${l.above || 15}%)` : ''}${l.cover ? ', in cover (−25%)' : ''}${l.beside ? ', side by side with someone they are bound to (−10%)' : ''}${l.aloft ? ', from below her (half)' : ''}${l.shell ? ', on the shell (half)' : ''}${l.blocked ? `, ${l.blocked} blocked` : ''}${l.kill ? ' — <b>down</b>' : l.rises ? ' — <b>falls, and rises again</b>' : ''}`);
      // A dodge, a ward, a cover, an oath: what of the hit they would turn.
      if (a.dmg && l.dodged >= 1) { bits.length = 0; bits.push('<b>dodged</b>: it misses, and nothing it carries sticks'); }
      else if (a.dmg) { if (l.rained) bits.push('in the rain (−15%)'); if (l.dodged) bits.push('ducked (half)'); if (l.warded) bits.push(`warded (−${l.warded}%)`); if (l.shared) bits.push(`${l.shared} more taken by ${esc((E().unit(S.state, l.sharer) || {}).name || 'their oath')}`); }
      if (a.dmg && l.coverer) bits.unshift(`<b>${esc(l.coverer.name)} steps in</b> and takes it for ${esc(l.name)}`);
      if (l.block) bits.push(`<b>${l.block} block</b>`);
      if (l.heal != null) bits.push(l.raise ? `<b>stands back up with ${l.heal}</b>` : `<b>heals ${l.heal}</b>`);
      const holds = l.holds || [];      // a boss, hard to hold: what of this it would shrug off
      for (const k of Object.keys(l.fx)) bits.push(guardText(k, l.fx[k], l) ? guardText(k, l.fx[k], l) : k === 'stun' && holds.includes('stun') ? '<i>shrugs off the stun</i>' : (k === 'push' || k === 'pull') && holds.includes('push') ? '<i>stands firm: not moved</i>' : k === 'push' ? 'pushed back' : k === 'pull' ? 'dragged to it' : k === 'edge' ? 'blows a fifth stronger for the rest of this fight' : k === 'light' ? 'the lair is lit: everyone can see to aim' : k === 'bold' ? `next attack +${l.fx[k]}` : `${(STATUS[k] || [k])[0].toLowerCase()} ${l.fx[k]}`);
      // Their health now and after: the bar shows what would be lost (or gained) as a lighter stretch.
      const t = E().unit(S.state, a.dmg && l.coverer ? l.coverer.id : l.id), max = t.maxHp || 1, pct = v => Math.max(0, Math.min(100, Math.round(100 * v / max)));      // covered: the row is the one who takes it
      const after = a.dmg ? Math.max(0, t.hp - (l.dmg || 0)) : l.heal != null ? Math.min(max, t.hp + l.heal) : t.hp;
      const num = a.dmg ? `<span class="kwtc-fore-num is-dmg">−${l.dmg}</span>` : l.heal != null ? `<span class="kwtc-fore-num is-heal">+${l.heal}</span>` : l.block ? `<span class="kwtc-fore-num is-block">🛡 +${l.block}</span>` : '';
      const lo = Math.min(t.hp, after), hi = Math.max(t.hp, after);
      return `<div class="kwtc-fore-row is-${t.side}${after < t.hp ? ' is-hurt' : after > t.hp ? ' is-mend' : ''}">${faceHtml(t)}<div class="kwtc-fore-body">`
        + `<div class="kwtc-fore-top"><b>${esc(t.name)}</b>${num}</div>`
        + `<div class="kwtc-hp"><span class="kwtc-hp-l" aria-hidden="true">HP</span><div class="kwtc-bar" role="img" aria-label="Health ${t.hp} of ${max}, ${after} after"><i style="width:${pct(lo)}%"></i><s style="left:${pct(lo)}%;width:${pct(hi) - pct(lo)}%"></s><em>${t.hp}${after !== t.hp ? ` → ${after}` : ''} / ${max}</em></div></div>`
        + `<div class="kwtc-fore-why">${bits.map(x => `<span>${x}</span>`).join('')}${thenLine(u, a, t, after)}</div></div></div>`;
    }).join('') + `</div>`;
  }
  // ── Schools (docs/TACTICS.md §6) ────────────────────────────────────────
  // A citizen brings everything their class has taught them, and up to five
  // from a second school at three-quarters strength (marked `off`). The
  // action bar has a tab for each, so the row stays short on a phone.
  const SCHOOLS = { basics: ['Basics', '🪵'], arms: ['Arms', '⚔️'], archery: ['Archery', '🏹'], wild: ['Wild magic', '🔮'], hearth: ['Hearth magic', '🔥'], field: ['Fieldcraft', '🧰'], lore: ['Village lore', '🏡'] };
  // The tabs of a unit: its own school (Basics and a trade's trick with it), then its second. One tab when it has no second.
  function tabsOf(u) {
    // The Attack has a button of its own (attackOf): it is in no tab.
    // What the party carries (the server's lib/dungeon_supplies.js) has a tab of its own, the Pack: it is nobody's school.
    const all = ((u && u.abilities) || []).filter(a => !a.attack), pack = all.filter(a => a.item), list = all.filter(a => !a.item), own = list.filter(a => !a.off), off = list.filter(a => a.off);
    const main = (u && u.school) || (own.find(a => a.school && a.school !== 'basics') || own[0] || {}).school || 'basics';
    const tabs = [{ key: 'own', school: main, name: (SCHOOLS[main] || SCHOOLS.basics)[0], icon: (SCHOOLS[main] || SCHOOLS.basics)[1], list: own }];
    if (off.length) { const sec = (u.second && u.second.school) || off[0].school || 'basics'; tabs.push({ key: 'second', school: sec, name: (SCHOOLS[sec] || SCHOOLS.basics)[0], icon: (SCHOOLS[sec] || SCHOOLS.basics)[1], list: off, off: true }); }
    if (pack.length) tabs.push({ key: 'pack', school: 'supplies', name: 'Pack', icon: '🎒', list: pack, pack: true });
    return tabs;
  }
  // A citizen's Attack: their class's own (a Guard's Strike, an Archer's shot, a caster's feeble knock). Foes have none marked.
  const attackOf = u => ((u && u.abilities) || []).find(a => a.attack) || null;
  // The tab that is open for this unit (its own, until the player opens the other).
  function tabOf(u) { const tabs = tabsOf(u); return tabs.find(t => t.key === S.tab[u.id]) || tabs[0]; }
  // Whether the pack is open in the bar's place for this unit: '' (the Attack and their abilities) or 'items'. It closes when the turn changes hands.
  function menuOf(u) {
    if (!u) return '';
    if (S.menu.id !== u.id) S.menu = { id: u.id, key: '' };
    return S.menu.key === 'items' && tabsOf(u).some(t => t.pack) ? 'items' : '';
  }
  // The tab whose abilities that list shows: the pack, or the open school (their own until the other is chosen).
  function listTab(u) {
    const tabs = tabsOf(u), menu = menuOf(u);
    if (menu === 'items') return tabs.find(t => t.pack) || null;
    const skills = tabs.filter(t => !t.pack);
    return skills.find(t => t.key === S.tab[u.id]) || skills[0] || null;
  }
  function paintPanel() {
    if (!S.el || !S.state) return;
    const e = E(), st = S.state, u = e.current(st), who = S.el.querySelector('.kwtc-who'), acts = S.el.querySelector('.kwtc-acts'), hint = S.el.querySelector('.kwtc-hint');
    const placing = st.status === 'placing';
    S.el.classList.toggle('is-placing', placing);      // the placing screen has more to say: its panel is taller
    if (!u && !placing) { who.innerHTML = ''; acts.innerHTML = ''; hint.textContent = ''; return; }
    const look = S.info && !S.info.down ? S.info : (u || (S.sel && e.unit(st, S.sel)) || null);
    const sea = placeOf();
    // A new unit's card slides in (its turn has come, or it has been tapped), as the turn changes hands.
    const shown = look ? look.id : 'place';
    if (S.shown !== shown) { S.shown = shown; who.classList.remove('is-in'); void who.offsetWidth; who.classList.add('is-in'); }
    who.innerHTML = look ? unitCard(look, S.view[look.id])
      : `<div class="kwtc-card is-player"><div class="kwtc-card-name"><b>Place your party</b> <span>${sea[1]} ${esc(sea[0])}</span></div><div class="kwtc-card-facts">${esc(sea[2])}</div></div>`;
    if (S.info && S.info !== u) {
      // Everything they brought, school by school; the second school's are marked as working at three-quarters.
      const lookAtk = attackOf(look);
      acts.innerHTML = `<div class="kwtc-kit">${lookAtk ? `<span class="kwtc-kit-a is-attack">${ico(lookAtk)} <b>Attack${lookAtk.star ? ' ✦' : ''}</b> ${esc(lookAtk.name)}: ${esc(effectText(lookAtk))} <i>${esc(reachText(lookAtk))}</i></span>` : ''}${tabsOf(look).map(t => (look.side === 'player' ? `<span class="kwtc-kit-s">${t.icon} ${esc(t.name)}${t.off ? ' · second school, three-quarters strength' : ''}</span>` : '')
          + t.list.map(a => `<span class="kwtc-kit-a${a.off ? ' is-off' : ''}${a.form && !look.formed ? ' is-locked' : ''}">${a.form && !look.formed ? '🔒 ' : ''}${ico(a)} <b>${esc(a.name)}${a.signature ? ' ⚜' : ''}${a.lore ? ' 🏡' : ''}${a.star ? ' ✦' : ''}</b> ${esc(effectText(a))} <i>${esc(reachText(a))}${a.form && !look.formed ? ' · kept for its second form' : ''}</i></span>`).join('')).join('')}`
        + (look.next ? `<span class="kwtc-kit-a is-locked">🔒 <b>${esc(look.next.name)}</b> <i>at level ${look.next.at}</i></span>` : '')
        + (look.gear ? [look.gear.weapon, look.gear.shield].filter(x => x && x.says).map(x => `<span class="kwtc-kit-a is-gear">${esc(x.icon || '')} <b>${esc(x.name)}</b> <i>${esc(x.says)}</i></span>`).join('') : '')
        + (look.passive_info ? `<span class="kwtc-kit-a is-gear">${esc(look.passive_info.icon || '')} <b>${esc(look.passive_info.name)}</b> <i>Passive: ${esc(look.passive_info.says || '')}</i></span>` : '')
        + (look.bond_info && look.bond_info.length ? `<span class="kwtc-kit-a is-gear">🤝 <b>Bonds</b> <i>${esc(bondSays(look))}</i></span>` : '')
        + (look.trick ? `<span class="kwtc-kit-a is-gear is-trick">${esc(look.trick.icon || '')} <b>${esc(look.trick.name)}</b> <i>Its trick: ${esc(look.trick.says || '')}</i></span>` : '')
        + (look.form ? `<span class="kwtc-kit-a is-gear is-trick">${esc(look.form.icon || '')} <b>${esc(look.form.name)}</b> <i>${esc(formSays(look))}</i></span>` : '')
        + (look.steady ? `<span class="kwtc-kit-a is-gear">⚓ <b>Hard to hold</b> <i>${esc(HOLD_SAYS)}${firmNow(look) ? ` Right now it ${esc(firmNow(look))}.` : ''}</i></span>` : '') + `</div>`
        + `<button type="button" class="kw-btn quiet" data-kwt="back">Back</button>`;
      hint.textContent = look.side === 'enemy' ? 'The red tiles are where it can walk this turn.' : '';
      return;
    }
    if (placing) {
      // Before the first turn: who stands where. The party, as buttons; the ground of this field, in words; and Start.
      const sel = S.sel && e.unit(st, S.sel), has = k => st.map.tiles.some(t => t.t === k), kinds = Object.keys(KIND).filter(k => has(k) && !e.COVER[k]);
      // A tree and a rock do the same thing: one line for both. (The season is on the card beside this.)
      const cover = Object.keys(e.COVER).filter(has), coverLine = cover.length ? `<span class="kwtc-ground-k">${cover.map(k => `${KIND[k][1]} <b>${esc(KIND[k][0])}</b>`).join(', ')} ${esc(COVER_SAYS)}</span>` : '';
      acts.innerHTML = `<div class="kwtc-place" role="group" aria-label="Your party">` + st.units.filter(o => o.side === 'player').map(o =>
          `<button type="button" class="kwtc-place-who${sel === o ? ' is-on' : ''}" data-kwt="place-pick" data-id="${esc(o.id)}" aria-pressed="${sel === o}"><span class="kwtc-dot" style="--kwtc-class:${CLASS_COLOUR[o.cls] || CLASS_COLOUR.villager}"></span>${esc(o.name)}${o.down ? ' <i>(down)</i>' : ''}</button>`).join('') + `</div>`
        // What to know about this fight, as a row of icons: each says its piece when hovered over, tabbed to or tapped
        // (the owner, 2026-12-03: the lines of text here were overwhelming). The teaching dungeon's lesson stays in words.
        + lessonHtml() + notesHtml(st, cover, kinds)
        + `<div class="kwtc-turn"><button type="button" class="kw-btn quiet" data-kwt="place-reset"${S.busy ? ' disabled' : ''}>↶ As suggested</button><button type="button" class="kw-btn primary" data-kwt="place-go"${S.busy ? ' disabled' : ''}>⚔ Start the battle</button></div>`;
      hint.innerHTML = sel ? `<div><b>${esc(sel.name)}</b>: tap a blue tile to stand there, or another of your party to change places with them.</div>`
        : `<div><b>Place your party.</b> Drag one of yours to a blue tile, or tap them and then the tile. The foes stand where they will start: tap one to see what it can do.</div>`;
      return;
    }
    if (u.side !== 'player' || S.busy) { acts.innerHTML = ''; hint.textContent = u.side === 'player' ? '' : `${u.name} is taking a turn…`; return; }
    if (S.mode === 'face') {
      // Four arrows, laid out as the board is turned: each button is the way the arrow on the board points.
      const where = d => { const f = turn(e.DIRS[d][0], e.DIRS[d][1]); return f[0] > 0 ? ['↘', 'br', 'down and right'] : f[0] < 0 ? ['↖', 'tl', 'up and left'] : f[1] > 0 ? ['↙', 'bl', 'down and left'] : ['↗', 'tr', 'up and right']; };
      acts.innerHTML = `<div class="kwtc-faces" role="group" aria-label="Which way to face">` + e.DIR_KEYS.map(d => { const w = where(d); return `<button type="button" class="kw-btn kwtc-face is-${w[1]}${d === S.faceAim ? ' is-on' : ''}" data-kwt="face" data-dir="${d}" aria-label="Face ${w[2]}" aria-pressed="${d === S.faceAim}">${w[0]}</button>`; }).join('') + `</div>`
        + `<div class="kwtc-turn"><button type="button" class="kw-btn quiet" data-kwt="cancel">Back</button><button type="button" class="kw-btn primary" data-kwt="face-ok">${S.defend ? '🛡️ Defend facing this way' : 'End turn facing this way'}</button></div>`;
      hint.innerHTML = `<div><b>Which way should ${esc(u.name)} face?</b> Tap an arrow. A hit from the side does a quarter more, from behind half as much again.</div>`;
      return;
    }
    const a = S.mode === 'target' ? e.ability(u, S.ability) : null;
    const tabs = tabsOf(u), atk = attackOf(u), menu = menuOf(u), tab = listTab(u);
    const skills = tabs.filter(t => !t.pack), pack = tabs.find(t => t.pack) || null;
    // The bar is a row of pictures (the owner, 2026-12-06: "icons with hotkeys, a tooltip card"): the Attack, the
    // abilities of the open school, Defend, the pack, then End turn. Each says what it does in a card over the board
    // when pointed at, tabbed to or tapped (the same box as the placing screen's notes), so the bar is one row and the
    // board has the room. The pack opens in the row's place, with a way back.
    const nPack = pack ? pack.list.reduce((n, x) => n + ((st.pool || {})[x.pool] || 0), 0) : 0;
    const guard = Math.max(e.RULES.DEFEND_MIN, Math.round((u.maxHp || 0) * e.RULES.DEFEND));
    const tipHtml = (icon, title, sub, text, facts) => `<span class="kwtc-note-tip" role="tooltip"><b>${icon} ${esc(title)}${sub ? ` <i>${esc(sub)}</i>` : ''}</b>${esc(text)}${facts.length ? `<span class="kwtc-tip-facts">${facts.map(f => `<span>${esc(f)}</span>`).join('')}</span>` : ''}</span>`;
    const slot = (x, key, school) => {
      const can = e.canUse(st, u, x), none = can.ok && !e.targetTiles(st, u, x).length, left = x.pool ? (st.pool || {})[x.pool] || 0 : x.uses != null ? x.uses - (u.used[x.key] || 0) : null;
      const why = !can.ok ? (can.why === 'cooldown' ? `ready in ${can.turns}` : can.why === 'spent' ? 'used up' : 'done this turn') : none ? 'no one in reach' : '';
      const facts = [effectText(x) ? '🎯 ' + effectText(x) : '', '↔ ' + reachText(x), x.quick ? '⚡ quick: does not end the turn' : '', x.cooldown ? `⏳ ${why && can.why === 'cooldown' ? why : 'every ' + (x.cooldown + 1) + ' turns'}` : '', left != null ? `× ${left} left` : '', why && can.why !== 'cooldown' ? '🚫 ' + why : ''].filter(Boolean);
      const marks = `${x.signature ? `<b class="kwtc-sig" title="Their family's signature${x.taught_by ? ': taught by ' + esc(x.taught_by) : ''}">⚜</b>` : ''}${x.lore ? `<b class="kwtc-sig" title="Village lore${x.taught_by ? ': taught at ' + esc(x.taught_by) : ''}">🏡</b>` : ''}${x.star ? '<b class="kwtc-star" title="Mastered: a fifth stronger">✦</b>' : ''}`;
      return `<button type="button" class="kwtc-slot${x.attack ? ' kwtc-attack' : ''}${a === x ? ' is-on' : ''}${x.quick ? ' is-quick' : ''}${x.off ? ' is-off' : ''}${!can.ok ? ' is-spent' : none ? ' is-idle' : ''}" data-kwt="ability" data-key="${esc(x.key)}" aria-pressed="${a === x}"${can.ok ? '' : ' aria-disabled="true"'} aria-label="${esc(`${x.attack ? 'Attack: ' : ''}${x.name}. ${why || effectText(x)}. ${reachText(x)}`)}">`
        + `<span class="kwtc-slot-i" aria-hidden="true">${ico(x)}</span><kbd aria-hidden="true">${key}</kbd>`
        + (!can.ok && can.why === 'cooldown' ? `<em class="kwtc-cd" aria-hidden="true">${can.turns}</em>` : '') + (left != null ? `<i class="kwtc-left">×${left}</i>` : '') + (marks ? `<span class="kwtc-slot-m">${marks}</span>` : '')
        + tipHtml(ico(x), x.attack ? `Attack: ${x.name}` : x.name, school, x.desc || effectText(x), facts) + `</button>`;
    };
    const plain = (kwt, extra, icon, key, title, text, facts, off, badge) => `<button type="button" class="kwtc-slot kwtc-cmd${off ? ' is-spent' : ''}" data-kwt="${kwt}"${extra}${off ? ' aria-disabled="true"' : ''} aria-label="${esc(title)}: ${esc(text)}">`
      + `<span class="kwtc-slot-i" aria-hidden="true">${icon}</span>${key ? `<kbd aria-hidden="true">${key}</kbd>` : ''}${badge || ''}` + tipHtml(icon, title, '', text, facts) + `</button>`;
    const schoolName = t => (t ? t.name + (t.off ? ' (¾)' : '') : '');
    const tabsRow = skills.length > 1 ? `<div class="kwtc-schools" role="tablist" aria-label="Schools of abilities">` + skills.map(t =>
        `<button type="button" role="tab" class="kwtc-school${tab && t.key === tab.key ? ' is-on' : ''}" data-kwt="school" data-school="${t.key}" aria-selected="${!!tab && t.key === tab.key}" title="${t.off ? 'From an old career: these work at three-quarters strength' : 'What their class has taught them'}">`
        + `<span aria-hidden="true">${t.icon}</span> <span class="kwtc-school-n">${esc(t.name)}</span> <i>${t.list.length}</i>${t.off ? ' <em>¾</em>' : ''}</button>`).join('') + `<kbd aria-hidden="true">0</kbd></div>` : '';
    const sep = '<span class="kwtc-sep" aria-hidden="true"></span>';
    const cmds = menu === 'items' && tab
      ? `<div class="kwtc-attack-row kwtc-cmds is-pack" role="group" aria-label="The party's pack">`
        + plain('menu', ' data-menu=""', '←', 'I', 'Back', 'Back to their abilities.', [], false) + sep
        + tab.list.map((x, i) => slot(x, i + 1, 'Pack')).join('') + `</div>`
      : `<div class="kwtc-attack-row kwtc-cmds" role="group" aria-label="What to do this turn">`
        + (atk ? slot(atk, 'A', 'Attack') + sep : '')
        + (tab ? tab.list.map((x, i) => slot(x, i < 9 ? i + 1 : '', schoolName(tab))).join('') : '')
        // The next ability this citizen's class will teach, at the end of their own row: greyed, with the level that brings it.
        + (u.next && tab && !tab.off ? `<div class="kwtc-slot is-locked" aria-label="${esc(u.next.name)}: learned at ${esc(u.label || 'class')} level ${u.next.at}" title="${esc(u.next.name)}: learned at ${esc(u.label || 'class')} level ${u.next.at}"><span class="kwtc-slot-i" aria-hidden="true">🔒</span><em class="kwtc-cd is-at" aria-hidden="true">Lv ${u.next.at}</em></div>` : '')
        + sep
        + plain('defend', '', '🛡️', 'D', 'Defend', 'End the turn on guard: a little block, which soaks hits and is halved each turn. It is the turn\'s action.', [`🛡 +${guard} block`, 'ends the turn'], !!st.turn.acted)
        + plain('menu', ' data-menu="items"', '🎒', 'I', 'Items', pack ? 'What the party carries. Using one takes this citizen\'s action, and the pack is shared.' : 'Nothing was packed for this fight.', pack ? [`${nPack} left in the pack`] : [], !pack, pack ? `<i class="kwtc-left">×${nPack}</i>` : '')
        + `</div>`;
    acts.innerHTML = tabsRow + cmds
      + `<div class="kwtc-turn">${e.canUndo(st) ? `<button type="button" class="kw-btn quiet" data-kwt="undo">↶ Undo move</button>` : ''}`
      + (a || S.pick ? `<button type="button" class="kw-btn quiet" data-kwt="cancel">Cancel</button>`
        : `<button type="button" class="kw-btn quiet" data-kwt="auto" title="The party fights the rest of the battle by itself">Let them fight</button>`)
      + `<button type="button" class="kw-btn primary kwtc-endturn" data-kwt="end">End turn <kbd aria-hidden="true">E</kbd></button></div>`;
    // One steady line of guidance. What an action would do, and the buttons that confirm it, float over
    // the board (paintAsk), so this panel keeps its height and the board never jumps.
    const dim = a && st.dark && (a.max || 0) > st.dark && !e.lit(st, u, u);
    hint.innerHTML = a ? `<div><b>${esc(a.name)}</b>: ${esc(a.desc || effectText(a))} <i class="kwtc-ground-note">${esc([a.desc ? effectText(a) : '', reachText(a)].filter(Boolean).join(' · '))}.</i> ${a.target === 'self' || a.shape === 'around' ? 'Confirm to use it.' : 'Choose a marked target.'}${dim ? ` <i class="kwtc-ground-note">🌙 It is dark: ${st.dark} tiles at most, unless a lantern is carried beside them.</i>` : ''}</div>`
      : `<div>${esc(u.name)}'s turn. ${stepsText(st)} ${st.turn.acted ? 'The action is used.' : 'Choose an action below.'}</div>`;
  }
  // The teaching dungeon: through the fight the lesson is a card over the top left of the board, open until it is put
  // away (on a narrow screen it begins put away, so the board is not covered: one tap shows it).
  const lessonShut = () => (S.lessonShut == null ? !!(global.matchMedia && global.matchMedia('(max-width: 640px)').matches) : !!S.lessonShut);
  function paintLesson() {
    const box = S.el && S.el.querySelector('.kwtc-teach');
    if (!box) return;
    const l = lessonOf(), on = !!l && !!S.state && S.state.status === 'active', shut = lessonShut();
    const html = !on ? '' : `<div class="kwtc-lesson${shut ? '' : ' is-open'}"><button type="button" class="kwtc-lesson-t" data-kwt="lesson" aria-expanded="${!shut}">📖 ${esc(l.title)} <i>${shut ? 'show' : 'hide'}</i></button>${shut ? '' : `<p>${esc(l.text)}</p>`}</div>`;
    if (box.innerHTML !== html) box.innerHTML = html;
  }
  // What the chosen action would do to whoever is under the pointer (or was tapped), with Confirm on a
  // touch screen; or "Walk here?". Drawn over the top of the board; redrawn only when it changes.
  function paintAsk() {
    const box = S.el && S.el.querySelector('.kwtc-ask');
    if (!box || !S.state) return;
    const e = E(), st = S.state, u = e.current(st);
    let html = '';
    // What the ground under the pointer (or the tile last tapped) does, when nobody stands on it.
    const groundAt = tile => (tile && !st.units.some(o => o.x === tile.x && o.y === tile.y && (!o.down || o.side === 'player')) ? groundNote(tile.x, tile.y) : '');
    if (st.status === 'placing' && !S.busy) {
      const note = groundAt(S.pointer === 'mouse' ? S.hover : S.cursor);
      if (note) html = `<div class="kwtc-fore"><div>${esc(note)}</div></div>`;
    }
    if (u && u.side === 'player' && !S.busy && st.status === 'active') {
      const ok = label => `<div class="kwtc-confirm"><button type="button" class="kw-btn primary" data-kwt="confirm">${label}</button><button type="button" class="kw-btn quiet" data-kwt="cancel">Cancel</button></div>`;
      if (S.mode === 'target' && S.ability) {
        const a = e.ability(u, S.ability), tile = S.pick || (S.pointer === 'mouse' ? S.hover : null), fore = tile ? forecastHtml(u, a, tile) : '';
        if (fore) html = fore + (S.pick ? ok('Confirm') : '');
      } else if (S.mode === 'idle' && S.pick) {
        const note = groundNote(S.pick.x, S.pick.y);
        html = `<div class="kwtc-fore"><div>Walk here?${note ? ` <i class="kwtc-ground-note">${esc(note)}</i>` : ''}</div></div>` + ok('Move here');
      } else if (S.mode === 'idle' && !S.info) {
        const note = groundAt(S.pointer === 'mouse' ? S.hover : S.cursor);
        if (note) html = `<div class="kwtc-fore"><div>${esc(note)}</div></div>`;
      }
    }
    if (box._html === html) return;
    box._html = html;
    box.innerHTML = html ? `<div class="kwtc-ask-box">${html}</div>` : '';
    drawFaces();
  }
  function paint() { paintTop(); paintPanel(); paintAsk(); paintLesson(); drawFaces(); }

  // A citizen walks as far as their steps allow, in as many goes as they like: before acting, after, or both.
  const canWalk = st => { const e = E(), u = e.current(st); return !!u && e.movesLeft(st) > 0 && [...e.reach(st, u).values()].some(n => n.stop && n.cost); };
  function stepsText(st) {
    const e = E(), u = e.current(st), left = e.movesLeft(st), all = u ? e.moveOf(u) : 0;
    if (!canWalk(st)) return st.turn.moved ? 'No steps left.' : '';
    return left === all ? 'Blue tiles: where to walk.' : `Blue tiles: ${left} step${left === 1 ? '' : 's'} left to walk.`;
  }

  // ── Taking a turn ─────────────────────────────────────────────────────────
  async function afterAction() {
    const e = E(), st = S.state;
    if (st.status !== 'active') return finish();
    const u = e.current(st);
    // Nothing left to do (no step to take and the action used): the turn is ending, so ask which way to face.
    if (u && u.side === 'player' && st.turn.acted && !canWalk(st)) return askFacing();
    paint();
  }
  // The turn is ending: ask which way to look. The way shown first is towards the nearest foe.
  function askFacing() {
    const e = E(), u = e.current(S.state);
    if (S.busy || !u || u.side !== 'player') return;
    S.mode = 'face'; S.ability = null; S.pick = null; S.info = null;
    aimFace(e.facingFor(S.state, u));
  }
  function aimFace(dir) {
    const u = E().current(S.state);
    if (!u || !E().DIRS[dir]) return;
    S.faceAim = dir;
    if (S.view[u.id]) S.view[u.id].face = dir;      // the citizen turns to show it
    paint();
  }
  async function endTurn(face) {
    if (S.busy || !E().current(S.state)) return;
    S.busy = true; S.mode = 'idle'; S.ability = null; S.pick = null; S.info = null; S.faceAim = null;
    // Defend: the turn ends on guard, for a little block (the engine's endTurn). Only where no action was used.
    const defend = !!S.defend && !S.state.turn.acted; S.defend = false;
    paintPanel();
    const ev = E().endTurn(S.state, face, defend);
    send({ t: 'end', ...(E().DIRS[face] ? { face } : {}), ...(defend ? { defend: true } : {}) });
    await play(ev);
    S.busy = false;
    await nextTurn();
  }
  // Creatures take their turns by themselves until it is a citizen's.
  async function nextTurn() {
    const e = E(), st = S.state, epoch = S.epoch;
    // A battle that begins with placing waits for the player to say where the party stands (placeGo).
    if (st.status === 'placing') { S.busy = false; S.mode = 'idle'; S.sel = null; paint(); say('Place your party, then start the battle.'); return; }
    for (let guard = 0; guard < 60 && S.open && S.epoch === epoch; guard++) {
      if (st.status !== 'active') return finish();
      const u = e.current(st);
      // On the jukebox page nobody plays: the mind takes the party's turns too.
      if (u.side === 'player' && !S.demo) { S.cursor = { x: u.x, y: u.y }; S.mode = 'idle'; paint(); say(`${u.name}'s turn.`); sfx('turn'); return; }
      S.busy = true; paint();
      await wait(260);
      if (S.epoch !== epoch) return;
      await play(e.aiTurn(st));
      if (S.epoch !== epoch) return;
      S.busy = false;
    }
  }

  // ── The server keeps the battle (lib/tactics_battles.js) ──────────────────
  // Every choice is played here at once, so the screen never waits, and sent
  // to the server in order. The server plays it with the same rules. If it
  // refuses one, or the two sides ever disagree, the screen is put back to
  // the battle as the server has it.
  const jsonOf = async res => res.json().catch(() => ({}));
  function send(action) {
    const b = S.battle;
    if (!b || !b.id) return;
    // (After 'end' and 'place' the server has played the creatures' turns too, which the screen has yet to show.)
    const n = b.n++, mark = action.t === 'end' || action.t === 'place' ? null : E().checksum(S.state);
    b.queue = b.queue.then(async () => {
      if (S.battle !== b || b.stale) return;
      try {
        const res = await global.apiFetch(`/api/tactics/battles/${b.id}/act`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ n, action }) });
        const d = await jsonOf(res);
        if (!res.ok || !d.ok) return resync(b, d.battle);
        b.saved = d.battle.count; b.status = d.battle.status;
        if (d.dungeon) b.dungeon = d.dungeon;      // a dungeon's battle that has ended: the run after it, what was found
        if (d.quest) b.quest = d.quest;            // a quest's battle that has ended: what it paid, who came back better
        // What the battle taught, and any injury rolls; a repeated answer carries them in the battle's record.
        const kept = d.battle.result || {};
        if (d.rewards || kept.rewards) b.rewards = d.rewards || kept.rewards;
        // Abilities used often enough in battle to be mastered with this one (the server's lib/tactics_mastery.js).
        if ((d.mastered && d.mastered.length) || (kept.mastered && kept.mastered.length)) b.mastered = d.mastered && d.mastered.length ? d.mastered : kept.mastered;
        if ((d.rolls && d.rolls.length) || (kept.rolls && kept.rolls.length)) b.rolls = d.rolls && d.rolls.length ? d.rolls : kept.rolls;
        if (mark && d.battle.count === n + 1 && d.battle.check !== mark) return resync(b, d.battle);
        noteSaved();
      } catch (e) { return resync(b, null); }
    });
  }
  // Put the screen back to the battle as the server has it.
  async function resync(b, battle) {
    if (S.battle !== b) return;
    b.stale = true;
    try {
      if (!battle) { const d = await jsonOf(await global.apiFetch(`/api/tactics/battles/${b.id}`)); battle = d.battle; }
    } catch (e) { battle = null; }
    if (S.battle !== b || !S.open) return;
    if (!battle) { toast('⚠️ The battle could not be reached. What happens now is not being saved.'); b.id = null; return; }
    S.epoch++;
    const r = E().replay(S.setup, battle.actions);
    S.state = r.state;
    S.battle = { id: b.id, n: battle.actions.length, saved: battle.actions.length, status: battle.status, queue: Promise.resolve() };
    S.busy = false; S.mode = 'idle'; S.ability = null; S.pick = null; S.info = null; S.faceAim = null; S.floats = [];
    for (const k of Object.keys(S.view)) delete S.view[k];
    syncView();
    toast('The battle was put back to where the server has it.');
    S.sel = null; S.placeFrom = placesOf(S.state);
    if (E().over(S.state)) return finish();
    nextTurn();
  }
  // The end screen says whether the result reached the server.
  function noteSaved() {
    const b = S.battle, line = S.el && S.el.querySelector('.kwtc-saved');
    if (!line || !b) return;
    const done = b.id && b.saved === b.n && b.status && b.status !== 'active';
    line.textContent = !b.id ? 'This battle was not saved.' : done ? '✓ The result is recorded.' : 'Recording the result…';
    // In a dungeon: what the fight gave, and whether the run goes on.
    const found = S.el.querySelector('.kwtc-found'), dn = b.dungeon;
    if (found && dn) {
      const f = dn.found, bits = f ? [f.wealth ? `${f.wealth} wealth` : ''].concat((f.items || []).map(i => `${i.qty} × ${i.name || i.item}`)).filter(Boolean) : [];
      found.textContent = (bits.length ? `Found: ${bits.join(', ')}. ` : '') + (f && f.chest ? `${f.chest.icon} ${f.chest.name}, still shut. ` : '') + ((f && f.gained) || []).map(g => `Gained: ${g} `).join('') + (dn.road ? `On the road home: ${dn.road.text || ''}${(dn.road.lines || []).length ? ` (${dn.road.lines.join(', ')})` : ''} They walk on.` : dn.ended ? (dn.run && dn.run.status === 'cleared' ? 'The dungeon is cleared!' : '') : 'The way on is open.');
    }
    // A quest's fight: what it paid and what the foes carried, and that the quest goes on.
    const qd = b.quest;
    if (found && qd && qd.outcome === 'victory') {
      const bits = [qd.wealth ? `${qd.wealth} wealth` : ''].concat((qd.items || []).map(i => `${i.qty} × ${i.name || i.item_key}`)).filter(Boolean);
      const better = (qd.upgraded || []).map(u => u.name);
      found.textContent = (bits.length ? `Won: ${bits.join(', ')}. ` : '') + (better.length ? `${better.join(' and ')} came back a better fighter. ` : '') + 'The quest goes on.';
    }
    aftermath();
  }
  // The party fights the rest by itself: the mind chooses for every citizen, at once, with no animation.
  function autoFinish() {
    const e = E(), st = S.state;
    if (!st || S.busy || st.status !== 'active') return;
    S.epoch++; S.mode = 'idle'; S.ability = null; S.pick = null; S.info = null; S.faceAim = null;
    for (let guard = 0; guard < 600 && st.status === 'active'; guard++) {
      const u = e.current(st);
      if (u.side !== 'player') { e.aiTurn(st); continue; }      // only at the very start; afterwards 'end' settles them
      const keep = st.r, p = e.plan(st);
      st.r = keep;                                               // looking ahead must not use up the battle's dice
      const list = [];
      if (p && p.to && !st.turn.moved && (p.to.x !== u.x || p.to.y !== u.y)) list.push({ t: 'move', x: p.to.x, y: p.to.y });
      if (p && p.ability && !st.turn.acted) list.push({ t: 'use', key: p.ability, x: p.x, y: p.y });
      list.push({ t: 'end' });
      for (const a of list) { if (st.status !== 'active') break; if (e.apply(st, a)) send(a); }
    }
    for (const k of Object.keys(S.view)) delete S.view[k];
    syncView();
    if (st.status !== 'active') finish(); else nextTurn();
  }
  async function doMove(x, y) {
    const ev = E().move(S.state, x, y);
    if (!ev) return;
    send({ t: 'move', x, y });
    S.busy = true; S.pick = null; paintPanel();
    await play(ev);
    S.busy = false; S.cursor = { x, y };
    await afterAction();
  }
  async function doUse(x, y) {
    const key = S.ability, ev = E().use(S.state, key, x, y);
    if (!ev) return;
    send({ t: 'use', key, x, y });
    S.busy = true; S.pick = null; S.mode = 'idle'; S.ability = null; paintPanel();
    await play(ev);
    S.busy = false;
    await afterAction();
  }
  function choose(key) {
    const e = E(), st = S.state, u = e.current(st);
    if (S.busy || !u || u.side !== 'player') return;
    const a = e.ability(u, key);
    if (!a || !e.canUse(st, u, a).ok) return;
    if (S.mode === 'target' && S.ability === key && S.pick) return void doUse(S.pick.x, S.pick.y);
    S.mode = 'target'; S.ability = key; S.info = null; sfx('select');
    // An ability with only one place to go is aimed already: Confirm does it.
    S.pick = (a.target === 'self' || a.shape === 'around') ? { x: u.x, y: u.y } : null;
    paint();
  }
  function cancel() {
    if (S.mode === 'face') { const u = E().current(S.state); if (u && S.view[u.id]) S.view[u.id].face = u.face; S.defend = false; }
    if (S.mode !== 'idle' || S.pick) sfx('cancel');
    S.mode = 'idle'; S.ability = null; S.pick = null; S.info = null; S.faceAim = null; paint();
  }
  function commit() {
    if (S.busy || !S.pick) return;
    if (S.mode === 'target') return void doUse(S.pick.x, S.pick.y);
    return void doMove(S.pick.x, S.pick.y);
  }
  function tapTile(x, y, viaMouse) {
    const e = E(), st = S.state, u = e.current(st);
    if (!S.demo && st.status === 'placing') return placeTap(x, y);
    if (S.demo || S.busy || !u || st.status !== 'active') return;
    S.cursor = { x, y };
    const same = S.pick && S.pick.x === x && S.pick.y === y;
    if (u.side !== 'player') return;
    if (S.mode === 'target') {
      const a = e.ability(u, S.ability);
      if (e.touched(st, u, a, x, y).length && e.targetTiles(st, u, a).some(p => p.x === x && p.y === y)) {
        if (same || viaMouse) return void doUse(x, y);
        S.pick = { x, y };
      } else S.pick = null;
      return paint();
    }
    const there = e.unitAt(st, x, y);
    if (there && there !== u) { S.info = S.info === there ? null : there; S.pick = null; return paint(); }
    S.info = null;
    const node = e.reach(st, u).get(x + ',' + y);
    if (node && node.stop && node.cost) {
      if (same || viaMouse) return void doMove(x, y);
      S.pick = { x, y };
    } else S.pick = null;
    paint();
  }

  // ── After the battle ──────────────────────────────────────────────────────
  // A big word over the board (Victory, Defeat), then the party: who they are
  // and, when it was won, what the battle taught each of them, the bar growing
  // as the number beside it counts down; when a run has ended, each injury roll
  // shown one at a time. The numbers come from the server's answer to the last
  // choice (lib/tactics_xp.js, lib/dungeons.js), so the screen waits for it.
  const SPLASH_MS = 1900;
  const SEVERITY = { none: ['Unhurt', 'good'], scratch: ['A scratch', 'warn'], wound: ['A wound', 'warn'], scar: ['A scar', 'bad'], crippling: ['Crippled', 'bad'], fatal: ['Died of their wounds', 'bad'] };
  const lvlOf = xp => { const KM = global.KWCareerMath; return KM && KM.levelProgress ? KM.levelProgress(xp) : null; };
  // A head and shoulders from the villager sheet, looking at the viewer; the class's emoji until it has loaded.
  function drawFaces(elsewhere, species) {
    const KV = global.KWVillagers, root = elsewhere || S.el;
    if (!root || !KV || !KV.meta || !KV.spriteFor) return false;
    const s = KV.spriteFor(KV.meta, species || (S.setup && S.setup.species) || 'Mice', 'idle', 'sw');
    const img = s && sheet(s.url);
    if (!img) { if (s && !elsewhere && S.open && !S.facesTried) { S.facesTried = true; global.setTimeout(drawFaces, 400); } return false; }
    for (const cv of root.querySelectorAll('.kwtc-hero-face canvas')) {
      if (cv._drawn === img) continue;      // already this face (cards are repainted often)
      cv._drawn = img;
      const c = cv.getContext('2d'), side = 44;
      c.imageSmoothingEnabled = false; c.clearRect(0, 0, cv.width, cv.height);
      c.drawImage(img, s.foot.x - side / 2, s.row * s.h + s.foot.y - 62, side, side, 0, 0, cv.width, cv.height);
      cv.parentNode.classList.add('has-art');
    }
    return true;
  }
  // Faces for another screen (the dungeon's path): the same heads, drawn into any `.kwtc-hero-face canvas` under an element.
  // The villager sheet may still be loading, so it tries a few times.
  function facesIn(el, species, tries) {
    if (!el) return;
    if (global.KWVillagers && global.KWVillagers.load && !global.KWVillagers.meta) { try { global.KWVillagers.load(); } catch (e) { /* not there */ } }
    if (!drawFaces(el, species) && (tries || 0) < 6) global.setTimeout(() => { if (el.isConnected !== false) facesIn(el, species, (tries || 0) + 1); }, 350);
  }
  function heroRows(st, won) {
    return st.units.filter(u => u.side === 'player').map(u => `<li class="kwtc-hero${u.down ? ' is-down' : ''}" data-cid="${esc(u.citizen_id || '')}">`
      + `<span class="kwtc-hero-face" style="--kwtc-class:${CLASS_COLOUR[u.cls] || CLASS_COLOUR.villager}"><i aria-hidden="true">${esc(u.icon || '•')}</i><canvas width="88" height="88" aria-hidden="true"></canvas></span>`
      + `<span class="kwtc-hero-who"><b>${esc(u.name)}</b><span class="kwtc-hero-cls">${esc(u.icon || '')} ${esc(u.label || u.cls || '')}${u.down ? ' · down' : ` · ${u.hp}/${u.maxHp}`}</span></span>`
      + `<span class="kwtc-hero-what">`
      + (won ? `<span class="kwtc-xp-line" hidden><span class="kwtc-xp-lvl"></span><span class="kwtc-xp" role="progressbar" aria-valuemin="0" aria-valuemax="100"><span class="kwtc-xp-fill"></span></span><span class="kwtc-xp-gain" aria-live="off"></span></span>`
        + `<span class="kwtc-xp-note">…</span>` : '')
      + `<span class="kwtc-roll" hidden><b class="kwtc-roll-word"></b><span class="kwtc-roll-tale"></span></span>`
      + `</span></li>`).join('');
  }
  // One citizen's bar: from where they were to where they are, level by level.
  function growXp(li, r, delay) {
    const line = li.querySelector('.kwtc-xp-line'), note = li.querySelector('.kwtc-xp-note');
    if (!line) return Promise.resolve();
    const fill = line.querySelector('.kwtc-xp-fill'), bar = line.querySelector('.kwtc-xp'), gain = line.querySelector('.kwtc-xp-gain'), lvl = line.querySelector('.kwtc-xp-lvl');
    const from = Number(r.before.xp) || 0, to = Number(r.after.xp) || from, total = Math.round(r.gain) || 0;
    let level = r.before.level;
    const show = xp => {
      const p = lvlOf(xp) || (xp >= to ? { level: r.after.level, into: r.after.into, need: r.after.need, pct: r.after.need ? r.after.into / r.after.need : 1 } : { level: r.before.level, into: r.before.into, need: r.before.need, pct: r.before.need ? r.before.into / r.before.need : 1 });
      const pct = Math.max(0, Math.min(100, (p.need ? p.pct : 1) * 100));
      fill.style.width = pct.toFixed(1) + '%'; bar.setAttribute('aria-valuenow', String(Math.round(pct)));
      if (p.level > level) {      // a level gained: say so, once for each
        level = p.level; li.classList.remove('is-up'); void li.offsetWidth; li.classList.add('is-up'); sfx('buff');
        if (!li.querySelector('.kwtc-up')) line.insertAdjacentHTML('afterend', '<span class="kwtc-up">Level up!</span>');
        // What that level taught (the class ladder), once the bar has reached it.
        for (const x of (r.learned || []).filter(x => x.at <= level && !li.querySelector(`.kwtc-learned[data-key="${x.key}"]`))) {
          (li.querySelector('.kwtc-hero-what') || li).insertAdjacentHTML('beforeend', `<span class="kwtc-learned" data-key="${esc(x.key)}">Learned: ${esc(x.icon || '')} <b>${esc(x.name)}</b>${x.spare ? ' <i>ready it on their Abilities page</i>' : ''}</span>`);
        }
      }
      lvl.textContent = `${r.class_label}${r.own ? '' : ' training'} · level ${level}`;
      return p;
    };
    note.hidden = true; line.hidden = false;
    show(from); gain.textContent = '+' + total;
    return new Promise(resolve => {
      const settle = () => { const p = show(to); gain.textContent = p.need ? `${Math.round(p.into)} / ${p.need}` : 'Master'; gain.classList.add('is-done'); line.title = `+${total} experience`; resolve(); };
      if (still() || total <= 0) return settle();
      const ms = Math.max(900, Math.min(2400, 700 + total * 4));
      global.setTimeout(() => {
        const t0 = now();
        const step = () => {
          if (!S.open || !li.isConnected) return resolve();
          const q = Math.min(1, (now() - t0) / ms), e = 1 - Math.pow(1 - q, 2);
          show(from + (to - from) * e); gain.textContent = '+' + Math.max(0, Math.round(total * (1 - e)));
          if (q < 1) global.requestAnimationFrame(step); else settle();
        };
        step();
      }, delay || 0);
    });
  }
  // One citizen's injury roll: the words spin, then stop on what came of it.
  async function rollInjury(li, r) {
    const box = li.querySelector('.kwtc-roll');
    if (!box) return;
    const word = box.querySelector('.kwtc-roll-word'), tale = box.querySelector('.kwtc-roll-tale'), keys = Object.keys(SEVERITY).filter(k => !(r.no_fatal && k === 'fatal'));
    box.hidden = false; box.className = 'kwtc-roll is-rolling';
    if (!still()) {
      for (let i = 0, spins = 12 + Math.floor(Math.random() * 4); i < spins && S.open; i++) {
        word.textContent = SEVERITY[keys[i % keys.length]][0];
        if (i % 3 === 0) sfx('select');
        await wait(60 + i * 9);      // slowing as it comes to rest
      }
    }
    const [label, tone] = SEVERITY[r.severity] || SEVERITY.none;
    word.textContent = label + (r.body_part && r.severity !== 'none' && r.severity !== 'fatal' ? ` (${String(r.body_part).replace(/_/g, ' ')})` : '');
    tale.textContent = r.severity === 'none' ? 'Walked away from it.' : (r.narrative || '');
    box.className = 'kwtc-roll is-' + tone;
    sfx(r.severity === 'none' ? 'heal' : 'debuff');
    await wait(650);
  }
  // Run what there is to show, once the splash has gone and the server has answered. Each part runs once.
  async function aftermath() {
    const b = S.battle, A = S.after, root = S.el;
    if (!A || !A.ready || !root || !b) return;
    const rowOf = id => root.querySelector(`.kwtc-hero[data-cid="${id}"]`);
    const won = S.state.status === 'victory';
    if (won && !A.xp && b.rewards) {
      A.xp = true;
      const note = root.querySelector('.kwtc-end-note');
      if (note) note.textContent = b.rewards.kept ? '' : 'A practice field: this is what the battle would have taught. Nothing is kept.';
      A.busy = Promise.all((b.rewards.party || []).map((r, i) => { const li = rowOf(r.citizen_id); return li ? growXp(li, r, i * 160) : null; }));
      await A.busy;
    }
    // Mastered with this battle: said under the citizen, won or lost.
    if (!A.mastered && b.mastered && b.mastered.length && (!won || A.xp)) {
      A.mastered = true;
      for (const m of b.mastered) {
        const li = rowOf(m.citizen_id);
        if (li && !li.querySelector(`.kwtc-mastered[data-key="${m.key}"]`)) (li.querySelector('.kwtc-hero-what') || li).insertAdjacentHTML('beforeend', `<span class="kwtc-learned kwtc-mastered" data-key="${esc(m.key)}">Mastered: ${esc(m.icon || '')} <b>${esc(m.name)} ✦</b> <i>a fifth stronger from now on</i></span>`);
      }
      sfx('buff');
    }
    if (!A.rolls && b.rolls && b.rolls.length && (!won || A.xp)) {
      A.rolls = true;
      if (A.busy) await A.busy;
      const head = root.querySelector('.kwtc-end-note');
      if (head && !won) head.textContent = 'Each of them rolls for what the defeat cost them.';
      else if (head) head.textContent = (head.textContent ? head.textContent + ' ' : '') + 'Whoever went down in the dungeon rolls for it now.';
      for (const r of b.rolls) { const li = rowOf(r.citizen_id); if (li && S.open) await rollInjury(li, r); }
    }
  }
  function finish() {
    const st = S.state, box = S.el && S.el.querySelector('.kwtc-end');
    if (!box || S.ended) return;
    if (S.demo) {      // no end screen: say how it went, and hand back to whoever is showing it
      S.ended = now(); S.busy = false;
      const cb = S.demoEnd, epoch = S.epoch;
      banner(st.status === 'victory' ? 'Victory' : 'Defeat');
      global.setTimeout(() => { if (S.open && S.epoch === epoch && cb) cb(st.status); }, 2200);
      return;
    }
    S.ended = now(); S.busy = false; S.mode = 'idle';
    music(false); sfx(st.status === 'victory' ? 'victory' : 'defeat');
    const secs = Math.round((S.ended - S.started) / 1000), won = st.status === 'victory', inDungeon = !!S.setup.dungeon, inQuest = !!S.setup.quest;
    const left = st.units.filter(u => u.side === 'player' && !u.down), all = st.units.filter(u => u.side === 'player').length;
    S.after = { ready: false, xp: false, rolls: false, busy: null }; S.facesTried = false;
    box.innerHTML = `<div class="kwtc-splash is-${won ? 'won' : 'lost'}" aria-hidden="true"><span>${won ? 'Victory' : 'Defeat'}</span></div>`
      + `<div class="kw-box kwtc-end-box" role="group" aria-label="${won ? 'Victory' : 'Defeat'}"><div class="kw-box-title">${won ? '🏆 Victory' : '💀 Defeat'}</div>`
      + `<p class="kwtc-end-sum">${st.round} round${st.round === 1 ? '' : 's'} · ${st.stats.turns} of your turns · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</p>`
      + `<ul class="kwtc-roster">${heroRows(st, won)}</ul>`
      + `<p class="kwtc-end-note kw-note" role="status">${won ? '' : inDungeon && S.setup.road ? 'Beaten on the road: the party walks on with what that leaves it.' : inDungeon ? 'The dungeon run is over.' : inQuest ? 'The party is driven off, and the quest has failed.' : 'A practice field: nobody is hurt and nothing is lost.'}</p>`
      // Who is down comes along: a rest stands them up, and so does a heal in the next fight.
      + (inDungeon && !S.setup.road && won && left.length < all ? `<p class="kwtc-fallen">${esc(st.units.filter(u => u.side === 'player' && u.down).map(u => u.name).join(' and '))} ${all - left.length === 1 ? 'is' : 'are'} down, and will be carried on. A rest stands them up; so does healing them in the next fight.</p>` : '')
      + (inDungeon || inQuest ? `<p class="kwtc-found" role="status"></p>` : '')
      + `<p class="kwtc-saved kw-note" role="status"></p>`
      // A dungeon's battle is not fought again from here: the only way on is back to the dungeon.
      + `<div class="kwtc-confirm">` + (inQuest
        // A quest's battle is fought once: the way on is back to the town.
        ? `<button type="button" class="kw-btn primary" data-kwt="close">Back to the town</button>`
        : inDungeon
        ? `<button type="button" class="kw-btn primary" data-kwt="close">${S.setup.road ? 'Back to the road' : won ? 'Back to the dungeon' : 'See how it ended'}</button>`
        : `<button type="button" class="kw-btn primary" data-kwt="again">Same battle again</button><button type="button" class="kw-btn" data-kwt="new">A new field</button><button type="button" class="kw-btn quiet" data-kwt="close">Leave</button>`)
      + `</div></div>`;
    box.hidden = false;
    // The word first, over the battle as it ended; then the party.
    const quiet = still(), epoch = S.epoch;
    box.classList.toggle('is-splash', !quiet);
    paint();
    drawFaces();
    noteSaved();
    global.setTimeout(() => {
      if (!S.open || S.epoch !== epoch || !box.isConnected) return;
      box.classList.remove('is-splash');
      // The battle is over: the panel of abilities goes, and the party's box has the whole height.
      S.el.classList.add('is-over');
      S.after.ready = true;
      const b = box.querySelector('button'); if (b) b.focus();
      aftermath();
    }, quiet ? 0 : SPLASH_MS);
  }

  // ── Placing the party (the engine's "Placing") ────────────────────────────
  // Before the first turn the player says where each of the party stands: any
  // open tile of its own two rows. Tap one of yours, then a tile; tap another
  // of yours to change places. Nothing is sent until Start, which is the
  // battle's first choice ({ t: 'place', at }).
  const placesOf = st => Object.fromEntries(st.units.filter(u => u.side === 'player').map(u => [u.id, [u.x, u.y]]));
  function placeTap(x, y) {
    const e = E(), st = S.state;
    if (S.busy || st.status !== 'placing') return;
    S.cursor = { x, y };
    const mine = st.units.find(o => o.side === 'player' && o.x === x && o.y === y), foe = mine ? null : e.unitAt(st, x, y);
    if (foe) { S.info = S.info === foe ? null : foe; S.sel = null; return paint(); }
    S.info = null;
    const sel = S.sel ? e.unit(st, S.sel) : null;
    if (mine && !sel) { S.sel = mine.id; sfx('select'); return paint(); }
    if (mine && sel) {
      if (mine !== sel) { const p = [sel.x, sel.y]; sel.x = mine.x; sel.y = mine.y; mine.x = p[0]; mine.y = p[1]; sfx('step'); say(`${sel.name} and ${mine.name} change places.`); }
      S.sel = null; syncView(); return paint();
    }
    if (sel && e.zone(st).some(z => z.x === x && z.y === y)) { sel.x = x; sel.y = y; S.sel = null; sfx('step'); say(`${sel.name} stands there.`); syncView(); return paint(); }
    if (sel) say('Only the blue tiles: your own two rows.');
    paint();
  }
  // Dragging (the board's pointer handlers call these): the one picked up follows the pointer from tile to tile,
  // snapping to each tile of the party's rows; a friend on that tile is shown where the two would change places.
  function placeDragTo(id, tile) {
    const e = E(), st = S.state, u = e.unit(st, id);
    if (!u || st.status !== 'placing') return;
    const ok = tile && e.zone(st).some(z => z.x === tile.x && z.y === tile.y);
    S.dragAt = ok ? { x: tile.x, y: tile.y } : null;
    syncView();
    if (!ok) return;
    const other = st.units.find(o => o.side === 'player' && o !== u && o.x === tile.x && o.y === tile.y);
    S.view[id].x = tile.x; S.view[id].y = tile.y;
    if (other) { S.view[other.id].x = u.x; S.view[other.id].y = u.y; }
  }
  function placeDrop(id) {
    const e = E(), st = S.state, u = e.unit(st, id), at = S.dragAt;
    S.dragAt = null;
    if (u && at && st.status === 'placing' && (at.x !== u.x || at.y !== u.y)) {
      const other = st.units.find(o => o.side === 'player' && o !== u && o.x === at.x && o.y === at.y);
      if (other) { other.x = u.x; other.y = u.y; say(`${u.name} and ${other.name} change places.`); } else say(`${u.name} stands there.`);
      u.x = at.x; u.y = at.y; sfx('step');
    }
    S.sel = null; S.info = null; S.cursor = u ? { x: u.x, y: u.y } : S.cursor;
    syncView(); paint();
  }
  function placePick(id) {
    const u = E().unit(S.state, id);
    if (S.busy || S.state.status !== 'placing' || !u || u.side !== 'player') return;
    S.info = null;
    if (S.sel && S.sel !== id) return placeTap(u.x, u.y);      // one is already picked up: they change places
    S.sel = S.sel === id ? null : id; S.cursor = { x: u.x, y: u.y }; sfx('select'); paint();
  }
  function placeReset() {
    const st = S.state;
    if (S.busy || st.status !== 'placing' || !S.placeFrom) return;
    for (const u of st.units) if (S.placeFrom[u.id]) { u.x = S.placeFrom[u.id][0]; u.y = S.placeFrom[u.id][1]; }
    S.sel = null; syncView(); paint();
  }
  async function placeGo() {
    const e = E(), st = S.state;
    if (S.busy || st.status !== 'placing') return;
    const at = placesOf(st), ev = e.place(st, {});
    if (!ev) return toast('⚠️ The party cannot stand like that.');
    send({ t: 'place', at });
    S.sel = null; S.info = null; S.busy = true; sfx('confirm'); paint();
    await play(ev);
    S.busy = false;
    await nextTurn();
  }

  // ── Opening and closing ───────────────────────────────────────────────────
  function begin(setup) {
    const e = E();
    S.lessonShut = null;
    S.setup = setup; S.view = {}; S.floats = []; S.fx = []; S.cast = null; S.shake = 0; S.punch = 0; S.intent = null; S.lines = []; S.rot = 0; G.zoom = 1; G.px = 0; G.py = 0; S.faceAim = null; S.mode = 'idle'; S.ability = null; S.pick = null; S.info = null; S.hover = null; S.busy = false; S.ended = 0; S.round = 1;
    // A battle picked up again is played back to where it was; a new one starts with the creatures yet to move.
    const done = Array.isArray(setup.actions) ? setup.actions : [];
    S.state = done.length ? e.replay(setup, done).state : e.createBattle({ seed: setup.seed, land: setup.land, season: setup.season, sky: setup.sky, w: setup.w, h: setup.h, lair: setup.lair, place: setup.place, pool: setup.pool, party: setup.party, enemies: setup.enemies });
    S.sel = null; S.placeFrom = placesOf(S.state);
    S.battle = { id: setup.battle_id || null, n: done.length, saved: done.length, status: 'active', queue: Promise.resolve() };
    S.epoch = (S.epoch || 0) + 1;
    syncView();
    S.started = now(); S.ended = 0; S.after = null;
  }
  // `hold`: a promise the first turn waits on (the curtain lifting), so nothing happens unseen.
  // opts (the jukebox page): { mount: an element to sit in, in place of the whole screen; demo: true, both sides
  // are played by the mind; onEnd(status): called a moment after it ends; sound: play the battle's sounds }.
  function open(setup, hold, opts) {
    if (!E()) return toast('⚠️ The battle engine did not load.');
    close(true);
    begin(setup);
    const el = doc.createElement('div');
    el.id = 'kw-tactics'; el.className = 'kwtc'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Tactics battle');
    el.innerHTML = shell();
    const o = opts || {};
    S.demo = !!o.demo; S.demoEnd = o.onEnd || null; S.demoSound = !!o.sound;
    if (S.demo) { el.classList.add('is-demo'); el.removeAttribute('aria-modal'); el.setAttribute('role', 'img'); el.setAttribute('aria-label', 'A battle on the board, playing by itself'); }
    (o.mount || doc.body).appendChild(el);
    S.el = el; S.canvas = el.querySelector('canvas'); S.ctx = S.canvas.getContext('2d'); S.open = true;
    // A note of the placing screen says its piece in a box over the board (the panel scrolls, and would cut a bubble
    // of its own off): shown while the note is hovered over or focused; a tap focuses it, and a tap elsewhere ends it.
    const tipFor = (note) => { const box = el.querySelector('.kwtc-tipbox'), tip = note && note.querySelector('.kwtc-note-tip'); if (box) { box.innerHTML = tip ? tip.innerHTML : ''; box.classList.toggle('is-on', !!tip); box.classList.toggle('is-act', !!tip && note.classList.contains('kwtc-slot')); } };
    // (A touch makes mouse events of its own afterwards, and they can land on another note: those are not listened to.)
    let touched = 0;
    el.addEventListener('touchstart', () => { touched = Date.now(); }, { passive: true, capture: true });
    const fromTouch = ev => !!(ev.sourceCapabilities && ev.sourceCapabilities.firesTouchEvents) || Date.now() - touched < 1200;
    el.addEventListener('mouseover', ev => { const n = !fromTouch(ev) && ev.target.closest && ev.target.closest('.kwtc-note, .kwtc-slot'); if (n) tipFor(n); });
    el.addEventListener('mouseout', ev => { const n = !fromTouch(ev) && ev.target.closest && ev.target.closest('.kwtc-note, .kwtc-slot'); if (n && !(ev.relatedTarget && n.contains(ev.relatedTarget))) tipFor(doc.activeElement && doc.activeElement.classList && doc.activeElement.classList.contains('kwtc-note') ? doc.activeElement : null); });
    el.addEventListener('focusin', ev => { const n = ev.target.closest && ev.target.closest('.kwtc-note, .kwtc-slot'); if (n) tipFor(n); });
    el.addEventListener('focusout', ev => { if (ev.target.closest && ev.target.closest('.kwtc-note, .kwtc-slot')) tipFor(null); });
    // A tap on a note shows it (a tap on anything else of the screen puts it away).
    // A tap shows a note's words. A slot of the bar tapped with a finger shows no card: the bar is painted afresh as it
    // is chosen, the hint under it says the same, and the board on a phone is too small to cover.
    el.addEventListener('click', ev => { const n = ev.target.closest && ev.target.closest('.kwtc-note, .kwtc-slot'), slot = n && n.classList.contains('kwtc-slot'); tipFor(slot && fromTouch(ev) ? null : n || null); if (n && n.focus && !slot) n.focus(); }, true);
    el.addEventListener('click', ev => {
      const b = ev.target.closest('[data-kwt]');
      if (!b || b.disabled) return;
      const k = b.getAttribute('data-kwt');
      if (k === 'close') leave();
      else if (k === 'face') { sfx('confirm'); endTurn(b.getAttribute('data-dir')); }
      else if (k === 'face-ok') { sfx('confirm'); endTurn(S.faceAim); }
      else if (k === 'zoom-in') zoomBy(1.35);
      else if (k === 'zoom-out') zoomBy(1 / 1.35);
      else if (k === 'ability') choose(b.getAttribute('data-key'));
      else if (k === 'school') { const cur = E().current(S.state); if (cur) { S.tab[cur.id] = b.getAttribute('data-school'); sfx('select'); paintPanel(); } }
      else if (k === 'end') { S.defend = false; askFacing(); }
      else if (k === 'defend') { S.defend = true; sfx('select'); askFacing(); }
      else if (k === 'menu') { const cur = E().current(S.state); if (cur) { S.menu = { id: cur.id, key: b.getAttribute('data-menu') || '' }; S.ability = null; if (S.mode === 'target') S.mode = 'idle'; sfx('select'); paint(); } }
      else if (k === 'undo') { if (E().undoMove(S.state)) { send({ t: 'undo' }); syncView(); S.pick = null; S.mode = 'idle'; S.faceAim = null; paint(); } }
      else if (k === 'auto') autoFinish();
      else if (k === 'speed') nextSpeed();
      else if (k === 'who') { const w = E().unit(S.state, b.getAttribute('data-id')), cur = E().current(S.state); if (w) { S.info = w === cur ? null : w; if (S.mode === 'target') { S.mode = 'idle'; S.ability = null; S.pick = null; } paint(); } }
      else if (k === 'lesson') { S.lessonShut = !lessonShut(); paintLesson(); }
      else if (k === 'confirm') { sfx('confirm'); commit(); }
      else if (k === 'cancel' || k === 'back') cancel();
      else if (k === 'rot-l') rotate(-1);
      else if (k === 'rot-r') rotate(1);
      else if (k === 'place-pick') placePick(b.getAttribute('data-id'));
      else if (k === 'place-reset') placeReset();
      else if (k === 'place-go') placeGo();
      else if (k === 'again') restart(false);
      else if (k === 'new') restart(true);
    });
    // One finger or the mouse: a tap chooses, a drag slides the board. Two fingers: pinch to zoom. The wheel zooms too.
    const xy = ev => { const r = S.canvas.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
    const P = { down: new Map(), drag: false, pinch: null, start: null };
    S.canvas.addEventListener('pointerdown', ev => {
      S.pointer = ev.pointerType === 'mouse' ? 'mouse' : 'touch';
      try { S.canvas.setPointerCapture(ev.pointerId); } catch (e) { /* not capturable */ }
      const q = xy(ev);
      P.down.set(ev.pointerId, q);
      if (P.down.size === 1) {
        P.drag = false; P.start = { x: q.x, y: q.y, px: G.px, py: G.py }; P.unit = null;
        // Placing the party: a press on one of yours picks them up, to be dragged to a tile.
        if (!S.demo && !S.busy && S.state && S.state.status === 'placing') {
          const t = tileAtPoint(q.x, q.y), mine = t && S.state.units.find(o => o.side === 'player' && o.x === t.x && o.y === t.y);
          if (mine) P.unit = { id: mine.id, moved: false };
        }
      }
      else if (P.down.size === 2) { if (P.unit && P.unit.moved) { S.dragAt = null; syncView(); } P.unit = null; const [a, b] = [...P.down.values()]; P.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: G.zoom }; P.drag = true; }
    });
    S.canvas.addEventListener('pointermove', ev => {
      S.pointer = ev.pointerType === 'mouse' ? 'mouse' : 'touch';
      const q = xy(ev);
      if (P.down.has(ev.pointerId)) {
        P.down.set(ev.pointerId, q);
        if (P.pinch && P.down.size >= 2) {
          const [a, b] = [...P.down.values()];
          return zoomAt(P.pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y) / P.pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2);
        }
        if (P.unit && P.start && P.down.size === 1) {
          // Dragging one of the party: they follow the pointer, tile by tile; the board itself stays put.
          if (!P.unit.moved && Math.hypot(q.x - P.start.x, q.y - P.start.y) > (S.pointer === 'mouse' ? 6 : 10)) { P.unit.moved = true; S.sel = P.unit.id; S.info = null; paintPanel(); }
          if (P.unit.moved) { const g = underPoint(q.x, q.y).face, was = S.dragAt; placeDragTo(P.unit.id, g); if ((was && was.x) !== (S.dragAt && S.dragAt.x) || (was && was.y) !== (S.dragAt && S.dragAt.y)) S.hover = S.dragAt; }
          return;
        }
        if (P.start && P.down.size === 1) {
          const dx = q.x - P.start.x, dy = q.y - P.start.y;
          if (!P.drag && Math.hypot(dx, dy) > (S.pointer === 'mouse' ? 6 : 10)) P.drag = true;
          if (P.drag) { G.px = P.start.px + dx; G.py = P.start.py + dy; layout(); }
        }
        return;
      }
      if (S.pointer !== 'mouse') return;
      if (S.mode === 'face') { const d = faceAt(q.x, q.y); if (d && d !== S.faceAim) aimFace(d); return; }
      const t = tileAtPoint(q.x, q.y), was = S.hover;
      S.hover = t;
      if ((t && t.x) !== (was && was.x) || (t && t.y) !== (was && was.y)) paintAsk();
    });
    S.canvas.addEventListener('pointerleave', () => { S.hover = null; paintAsk(); });
    const lift = ev => {
      if (!P.down.has(ev.pointerId)) return;
      const q = xy(ev);
      P.down.delete(ev.pointerId);
      if (P.down.size < 2) P.pinch = null;
      if (P.down.size === 1) { const r = [...P.down.values()][0]; P.start = { x: r.x, y: r.y, px: G.px, py: G.py }; return; }   // one finger stays down after a pinch: it drags, it does not tap
      // One of the party was being dragged: they are put down where they were held (or back where they stood).
      if (P.unit && P.unit.moved) { const id = P.unit.id; P.unit = null; P.drag = false; P.start = null; if (ev.type !== 'pointerup') S.dragAt = null; placeDrop(id); return; }
      P.unit = null;
      const tapped = !P.drag && ev.type === 'pointerup';
      P.drag = false; P.start = null;
      if (!tapped) return;
      if (S.mode === 'face') { const d = faceAt(q.x, q.y); if (d) { sfx('confirm'); endTurn(d); } return; }
      const t = tileAtPoint(q.x, q.y);
      if (t) tapTile(t.x, t.y, S.pointer === 'mouse');
    };
    S.canvas.addEventListener('pointerup', lift);
    S.canvas.addEventListener('pointercancel', lift);
    S.canvas.addEventListener('wheel', ev => { ev.preventDefault(); const q = xy(ev); zoomAt(G.zoom * Math.exp(-ev.deltaY * 0.0016), q.x, q.y); }, { passive: false });
    el.addEventListener('keydown', onKey);
    // The board is laid out again whenever its box changes size (the window, or the panel below growing).
    S.onResize = () => { layout(); };
    global.addEventListener('resize', S.onResize);
    if (global.ResizeObserver) { S.watch = new global.ResizeObserver(() => layout()); S.watch.observe(S.canvas.parentNode); }
    layout(); paint();
    if (global.KWVillagers && global.KWVillagers.load) global.KWVillagers.load();
    loop();
    if (!S.demo) S.canvas.focus();
    Promise.all([hold || Promise.resolve(), loadAssets()]).then(() => { if (S.open && S.el === el && !S.ended) { music(true); nextTurn(); } });
  }
  function rotate(by) { S.rot = (S.rot + by + 4) & 3; S.hover = null; layout(); say('The view is turned.'); }
  function onKey(ev) {
    const e = E(), st = S.state;
    if (!st || S.demo) return;
    if (ev.key === 'Escape') { ev.preventDefault(); if (S.mode !== 'idle' || S.pick || S.info) cancel(); else leave(); return; }
    if (ev.key === '+' || ev.key === '=') { ev.preventDefault(); return zoomBy(1.35); }
    if (ev.key === '-' || ev.key === '_') { ev.preventDefault(); return zoomBy(1 / 1.35); }
    if (ev.target && ev.target.closest && ev.target.closest('button') && (ev.key === 'Enter' || ev.key === ' ')) return;
    if (ev.key === 'q' || ev.key === 'Q') { ev.preventDefault(); return rotate(-1); }
    if (ev.key === 'r' || ev.key === 'R') { ev.preventDefault(); return rotate(1); }
    // The arrows follow the board as it is turned: up is away from the viewer, to the right.
    const arrow = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[ev.key];
    const move = arrow ? turn(arrow[0], arrow[1], true) : null;
    if (move && S.mode === 'face') { ev.preventDefault(); return aimFace(e.DIR_KEYS.find(d => e.DIRS[d][0] === move[0] && e.DIRS[d][1] === move[1])); }
    if (S.mode === 'face' && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); sfx('confirm'); return endTurn(S.faceAim); }
    if (move) {
      ev.preventDefault();
      const c = S.cursor || { x: 0, y: 0 };
      S.cursor = { x: Math.max(0, Math.min(st.map.w - 1, c.x + move[0])), y: Math.max(0, Math.min(st.map.h - 1, c.y + move[1])) };
      S.hover = S.cursor; S.pointer = 'mouse'; paintAsk();
      return;
    }
    if ((ev.key === 'Enter' || ev.key === ' ') && S.cursor) { ev.preventDefault(); return tapTile(S.cursor.x, S.cursor.y, true); }
    const u = e.current(st);
    // A: the Attack. 1 to 9: the abilities of the open school; 0: the other school.
    if ((ev.key === 'a' || ev.key === 'A') && u && u.side === 'player' && attackOf(u)) { ev.preventDefault(); choose(attackOf(u).key); }
    // 1 to 9: the abilities in the row (the pack's, while it is open); 0: the other school; I: the pack; D: defend.
    const mine = u && u.side === 'player' && !S.busy && S.mode !== 'face', open = mine ? menuOf(u) : '';
    const setMenu = key => { S.menu = { id: u.id, key }; S.ability = null; if (S.mode === 'target') S.mode = 'idle'; paint(); };
    if (mine && (ev.key === 'i' || ev.key === 'I') && tabsOf(u).some(t => t.pack)) { ev.preventDefault(); setMenu(open === 'items' ? '' : 'items'); }
    if (mine && (ev.key === 'd' || ev.key === 'D') && !st.turn.acted) { ev.preventDefault(); S.defend = true; askFacing(); }
    if (/^[1-9]$/.test(ev.key) && mine) { const lt = listTab(u), a = lt && lt.list[Number(ev.key) - 1]; if (a) { ev.preventDefault(); choose(a.key); } }
    if (ev.key === '0' && mine && !open && tabsOf(u).filter(t => !t.pack).length > 1) { ev.preventDefault(); const ts = tabsOf(u).filter(t => !t.pack), at = listTab(u); S.tab[u.id] = ts[(ts.findIndex(t => t.key === at.key) + 1) % ts.length].key; paintPanel(); }
    if ((ev.key === 'e' || ev.key === 'E') && u && u.side === 'player') { ev.preventDefault(); S.defend = false; askFacing(); }
    if (ev.key === 'f' || ev.key === 'F') { ev.preventDefault(); nextSpeed(); }
  }
  function close(quiet) {
    if (!S.open && !S.el) return;
    if (S.open) music(false);
    S.open = false;
    global.cancelAnimationFrame(S.raf);
    if (S.onResize) global.removeEventListener('resize', S.onResize);
    if (S.watch) { S.watch.disconnect(); S.watch = null; }
    if (S.el && S.el.parentNode) S.el.parentNode.removeChild(S.el);
    S.el = null; S.canvas = null; S.ctx = null; S.state = quiet ? S.state : null;
    // Whatever waited for the battle to be over (a memorial, say) happens now, unless another battle is taking its place.
    if (!quiet) for (const fn of LATER.splice(0)) { try { fn(); } catch (e) { /* its own trouble */ } }
  }
  // Run something once no battle is on the screen: at once if none is. The news of a death must not cover,
  // or give away, an injury roll that is still being shown.
  const LATER = [];
  function whenClosed(fn) { if (S.open || S.el) LATER.push(fn); else fn(); }
  // A battle as the screen takes it: the two sides, with the server's id and the choices so far.
  const asSetup = battle => ({ ...battle.setup, battle_id: battle.id, actions: battle.actions || [] });
  // Ask the server for a new battle: { classes, level, tier, terrain, seed, fight }.
  async function fetchBattle(opts) {
    const res = await global.apiFetch('/api/tactics/battles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(opts || {}) });
    const d = await jsonOf(res);
    if (!res.ok || !d.ok) throw new Error(d.error || 'The battle could not be set up.');
    return asSetup(d.battle);
  }
  // The town's open battle, if it has one (to pick up after a reload).
  async function openBattle() {
    try { const d = await jsonOf(await global.apiFetch('/api/tactics/battles/current')); return d && d.ok && d.battle && d.battle.source !== 'dungeon' ? d.battle : null; } catch (e) { return null; }
  }
  // ── Into a battle, and out of one ─────────────────────────────────────────
  // Something closes over whatever was on screen, the battle's name is shown
  // on it, and it opens onto the board. There are several ways of doing it
  // (ENTRANCES), chosen in Dev Tools while the owner decides which suits the
  // game; 'fade' is the quiet default. With reduced motion the screen simply
  // goes dark and then shows the board.
  const DARK = '#1d150d', PAPER = '#eadcbd';
  function curtain() {
    const el = doc.createElement('div');
    el.className = 'kwtc-curtain';
    el.innerHTML = '<canvas aria-hidden="true"></canvas><div class="kwtc-curtain-title" role="status"></div>';
    doc.body.appendChild(el);
    const cv = el.firstChild, dpr = Math.min(2, global.devicePixelRatio || 1);
    cv.width = Math.max(1, Math.round(global.innerWidth * dpr)); cv.height = Math.max(1, Math.round(global.innerHeight * dpr));
    return { el, c: cv.getContext('2d'), w: cv.width, h: cv.height, dpr, title: el.lastChild };
  }
  // Run draw(p) for p from 0 to 1 over ms.
  function animate(ms, draw) {
    return new Promise(resolve => {
      const t0 = now();
      const step = () => { const p = Math.min(1, (now() - t0) / ms); draw(p); if (p < 1) global.requestAnimationFrame(step); else resolve(); };
      step();
    });
  }
  const ease = p => 1 - Math.pow(1 - p, 3), clamp01 = v => Math.max(0, Math.min(1, v));
  const rnd = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  // Each way in: cover(C, p) draws it closing (p = 1: nothing shows through);
  // reveal(C, p) draws it opening (p = 1: nothing is left). `paper`: the title sits on parchment.
  const ENTRANCES = {
    fade: { label: 'A fade through dark', inMs: 260, outMs: 340,
      cover(C, p) { const c = C.c; c.clearRect(0, 0, C.w, C.h); c.globalAlpha = p; c.fillStyle = DARK; c.fillRect(0, 0, C.w, C.h); c.globalAlpha = 1; },
      reveal(C, p) { this.cover(C, 1 - p); } },
    page: { label: 'A page turning', paper: true, inMs: 520, outMs: 520,
      // A sheet of parchment sweeps in from the right behind a slanted edge, and leaves to the left.
      sheet(C, left, right, slant) {
        const c = C.c;
        c.clearRect(0, 0, C.w, C.h);
        c.fillStyle = PAPER; c.beginPath(); c.moveTo(left + slant, 0); c.lineTo(right + slant, 0); c.lineTo(right - slant, C.h); c.lineTo(left - slant, C.h); c.closePath(); c.fill();
        for (const x of [left, right]) {      // the shadow each edge throws on what is under it
          if (x <= -C.w * 0.4 || x >= C.w * 1.4) continue;
          const dir = x === left ? -1 : 1, g = c.createLinearGradient(x, 0, x + dir * 46 * C.dpr, 0);
          g.addColorStop(0, 'rgba(20,12,6,0.45)'); g.addColorStop(1, 'rgba(20,12,6,0)');
          c.fillStyle = g; c.beginPath(); c.moveTo(x + slant, 0); c.lineTo(x + slant + dir * 46 * C.dpr, 0); c.lineTo(x - slant + dir * 46 * C.dpr, C.h); c.lineTo(x - slant, C.h); c.closePath(); c.fill();
        }
      },
      cover(C, p) { const sl = C.w * 0.12; this.sheet(C, (C.w + sl * 2) * (1 - ease(p)) - sl, C.w + sl * 2, p >= 1 ? 0 : sl); },
      reveal(C, p) { const sl = C.w * 0.12; this.sheet(C, -sl * 2, (C.w + sl * 2) * (1 - ease(p)) - sl, p <= 0 ? 0 : sl); } },
    tiles: { label: 'Tiles turning over', inMs: 620, outMs: 620,
      // The screen turns dark tile by tile, as the board's own diamonds, in a wave from the middle.
      wave(C, grow) {
        const c = C.c, tw = 112 * C.dpr, th = tw / 2, far = Math.hypot(C.w, C.h) / 2;
        c.clearRect(0, 0, C.w, C.h); c.fillStyle = DARK;
        for (let j = -1; j * th / 2 < C.h + th; j++) for (let i = -1; i * tw < C.w + tw; i++) {
          const x = i * tw + (j % 2 ? tw / 2 : 0), y = j * th / 2, q = grow(Math.hypot(x - C.w / 2, y - C.h / 2) / far);
          if (q <= 0) continue;
          const w = tw / 2 * q * 1.02, h = th / 2 * q * 1.02;
          c.beginPath(); c.moveTo(x, y - h); c.lineTo(x + w, y); c.lineTo(x, y + h); c.lineTo(x - w, y); c.closePath(); c.fill();
        }
      },
      cover(C, p) { this.wave(C, d => clamp01(p * 2 - d)); },
      reveal(C, p) { this.wave(C, d => 1 - clamp01(p * 2 - d)); } },
    leaves: { label: 'Leaves blowing across', inMs: 760, outMs: 640,
      // A gust of autumn leaves crosses the screen as it darkens behind them; another carries the dark away.
      gust(C, t, dark, fade) {
        const c = C.c, cols = ['#c8642a', '#d9982e', '#8a9a3c', '#a8442a', '#e0b050'];
        c.clearRect(0, 0, C.w, C.h);
        c.globalAlpha = dark; c.fillStyle = DARK; c.fillRect(0, 0, C.w, C.h);
        for (let i = 0; i < 110; i++) {
          const along = (t * (0.9 + rnd(i, 1) * 0.8) + rnd(i, 2)) % 1.3, x = C.w * (-0.15 + along), y = C.h * rnd(i, 3) + Math.sin(t * 9 + i) * 26 * C.dpr;
          const r = (9 + rnd(i, 4) * 15) * C.dpr;
          c.save(); c.translate(x, y); c.rotate(t * 7 * (rnd(i, 5) - 0.5) * 2 + i);
          c.globalAlpha = fade; c.fillStyle = cols[i % cols.length];
          c.beginPath(); c.moveTo(-r, 0); c.quadraticCurveTo(0, -r * 0.7, r, 0); c.quadraticCurveTo(0, r * 0.7, -r, 0); c.fill();
          c.strokeStyle = 'rgba(60,30,10,0.45)'; c.lineWidth = Math.max(1, C.dpr); c.beginPath(); c.moveTo(-r * 0.8, 0); c.lineTo(r * 0.8, 0); c.stroke();
          c.restore();
        }
        c.globalAlpha = 1;
      },
      cover(C, p) { this.gust(C, p, clamp01((p - 0.2) / 0.7), clamp01(p * 5)); },
      reveal(C, p) { this.gust(C, 1 + p, 1 - clamp01(p / 0.6), 1 - clamp01((p - 0.5) / 0.5)); } },
    iris: { label: 'A closing circle', inMs: 440, outMs: 500,
      hole(C, r) {
        const c = C.c;
        c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, C.w, C.h); c.fillStyle = DARK; c.fillRect(0, 0, C.w, C.h);
        if (r > 0) { c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(C.w / 2, C.h / 2, r, 0, 6.3); c.fill(); c.globalCompositeOperation = 'source-over'; }
      },
      cover(C, p) { this.hole(C, (Math.hypot(C.w, C.h) / 2 + 4) * (1 - ease(p))); },
      reveal(C, p) { this.hole(C, (Math.hypot(C.w, C.h) / 2 + 4) * ease(p)); } },
    none: { label: 'Nothing: straight in' },
  };
  // The way in: a different one each battle, picked from all of them, unless
  // one is asked for (Dev Tools → Going in). Which one is the screen's own
  // business, so it is not drawn from the battle's seed.
  const WAYS = Object.keys(ENTRANCES).filter(k => k !== 'none');
  let lastWay = null;
  function entrance() {
    let key = null;
    try { key = global.localStorage.getItem('kwt_way'); } catch (e) { /* private window */ }
    key = key || loadPick().way;
    if (!ENTRANCES[key]) {
      const pool = WAYS.filter(k => k !== lastWay);
      key = pool[Math.floor(Math.random() * pool.length)] || 'fade';
    }
    lastWay = key;
    return { key, ...ENTRANCES[key] };
  }
  const FIGHT = { fight: 'A fight', elite: 'An elite fight', boss: 'The boss' };
  let entering = false;
  // Bring up a battle from a promise of its two sides.
  async function enter(setupPromise) {
    if (entering) return null;
    entering = true;
    const T = entrance();
    if (T.key === 'none') {      // straight in: no curtain, no title card
      try { const setup = await setupPromise; if (typeof global.closeCheatMenu === 'function') global.closeCheatMenu(); open(setup); return setup; }
      finally { entering = false; }
    }
    const C = curtain(), quiet = still();
    try {
      loadAssets().then(() => sfx('start'));
      const closing = quiet ? (C.el.classList.add('is-solid'), wait(60)) : animate(T.inMs, p => T.cover(C, p));
      const [setup] = await Promise.all([setupPromise, closing]);
      if (!quiet) T.cover(C, 1);
      // The screen is covered: Dev Tools, where the battle was started, is put away behind it.
      if (typeof global.closeCheatMenu === 'function') global.closeCheatMenu();
      C.title.innerHTML = `<b>⚔ ${esc(setup.name || 'A battle')}</b><span>${esc(setup.skull || '')} ${esc(land(setup.land))} · ${esc(FIGHT[setup.fight] || 'A fight')}</span>`;
      C.title.classList.toggle('is-paper', !!T.paper && !quiet);
      C.title.classList.add('is-on');
      let lifted;
      open(setup, new Promise(r => { lifted = r; }));
      await new Promise(r => global.setTimeout(r, 700));      // long enough to read the name, with or without motion
      C.title.classList.remove('is-on');
      if (quiet) C.el.classList.remove('is-solid'); else await animate(T.outMs, p => T.reveal(C, p));
      C.el.remove();
      lifted();
      return setup;
    } catch (e) { C.el.remove(); throw e; }
    finally { entering = false; }
  }
  // Start a battle: { classes, level, tier, terrain, seed, fight }.
  async function start(opts) {
    const setup = await enter(fetchBattle(opts));
    if (setup) S.opts = opts || {};
    return setup;
  }
  // Pick up the town's open battle where it was left.
  async function resume(battle) {
    const b = battle || await openBattle();
    return b ? enter(Promise.resolve(asSetup(b))) : null;
  }
  // Open one of the town's battles by its id (the dungeon's "Fight" does this), part-played or not.
  async function openById(id) {
    const d = await jsonOf(await global.apiFetch(`/api/tactics/battles/${id}`));
    if (!d || !d.ok || !d.battle) throw new Error((d && d.error) || 'That battle could not be reached.');
    return enter(Promise.resolve(asSetup(d.battle)));
  }
  async function restart(fresh) {
    try {
      // The same battle again is a new battle on the same seed: the same field and the same creatures.
      await start({ ...(S.opts || {}), seed: fresh ? undefined : S.setup.seed, tier: (S.opts || {}).tier || S.setup.tier, terrain: (S.opts || {}).terrain || S.setup.land });
    } catch (e) { toast('⚠️ ' + e.message); }
  }
  // Leaving: the scene fades, then goes.
  function leave() {
    if (!S.open || !S.el || S.leaving) return;
    S.leaving = true;
    music(false);
    // Walking out of a battle that is not over ends it on the server too.
    // (A dungeon's battle is only stepped away from: it stays open, and fleeing is done from the dungeon's own screen.)
    // A quest's battle is stepped away from in the same way: its quest still waits on it, in the Battles list.
    const b = S.battle, inDungeon = !!(S.setup && S.setup.dungeon), inQuest = !!(S.setup && S.setup.quest);
    if (!inDungeon && !inQuest && b && b.id && S.state && !E().over(S.state)) b.queue.then(() => global.apiFetch(`/api/tactics/battles/${b.id}/leave`, { method: 'POST' })).catch(() => {});
    const after = (inDungeon || inQuest) && b ? b.queue : Promise.resolve();
    // Back to the dungeon: its screen is put up first, over this one, and only then is the battle taken away, so
    // the land behind never shows between the two (it used to flash by while the run was read again).
    if (inDungeon && global.KWDungeon && global.KWDungeon.open) {
      const done = () => { S.leaving = false; close(); };
      after.then(() => global.KWDungeon.open()).then(done, done);
      return;
    }
    S.el.classList.add('is-leaving');
    global.setTimeout(() => {
      S.leaving = false; close();
      if (inDungeon) after.then(() => { if (global.KWDungeon && global.KWDungeon.open) global.KWDungeon.open(); });
      // Back in the town: the quest, the Battles list, the stores and the citizens are read again.
      if (inQuest) after.then(() => { for (const fn of ['refreshBattleBadge', 'refreshActiveQuests', 'refreshResources', 'loadCitizens']) { try { if (typeof global[fn] === 'function') global[fn](); } catch (e) { /* not loaded */ } } });
    }, still() ? 0 : 300);
  }

  // ── Dev Tools → 💀 Dungeons → the tactics battle ──────────────────────────
  const DEV = { options: null, pick: null, open: null };
  const SLOTS = ['Front, left', 'Front, right', 'Back, left', 'Back, right'];
  function loadPick() {
    if (DEV.pick) return DEV.pick;
    let saved = null;
    try { saved = JSON.parse(global.localStorage.getItem('kwt_dev_pick') || 'null'); } catch (e) { /* private window */ }
    DEV.pick = Object.assign({ classes: ['guard', 'hearthkeeper', 'archer', 'wizard'], level: 'skull', tier: 'green', terrain: 'forest', fight: 'first', seed: '', way: 'any' }, saved || {});
    return DEV.pick;
  }
  function devHtml(o, p) {
    if (!o) return `<div class="cheat-section-label" style="margin-top:10px">Tactics battle</div><div class="cheat-desc">Loading…</div>`;
    const sel = (id, list, val, label) => `<label>${esc(label)} <select class="ce-input" data-kwt-dev="${id}">${list.map(x => `<option value="${esc(x.key)}"${x.key === val ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>`;
    return `<div class="cheat-section-label" style="margin-top:10px">Tactics battle</div>`
      + `<div class="cheat-desc">A practice battle: four of your grown-up citizens with the classes chosen here, against whoever is chosen. It costs nothing and changes nothing. (A quest's battle is fought the same way, from the Battles list.)</div>`
      + `<div class="kwdg-dev-row">${SLOTS.map((s, i) => sel('class' + i, o.classes.map(c => ({ key: c.key, label: `${c.icon} ${c.label}` })), p.classes[i], s)).join('')}</div>`
      + `<div class="kwdg-dev-row">${sel('level', o.levels, p.level, 'Their level')}${sel('tier', o.tiers.map(t => ({ key: t.key, label: `${t.skull} ${t.name}` })), p.tier, 'Skull')}`
      + `${sel('terrain', o.lands.map(l => ({ key: l, label: land(l) })), p.terrain, 'Land')}${sel('season', o.seasons || [{ key: '', label: 'The season it is now' }], p.season || '', 'Season')}${sel('fight', o.fights, p.fight, 'Against')}${sel('band', o.bands || [{ key: '', label: 'Whoever lives in that land' }], p.band || '', 'Whose')}`
      + `<label>Seed <input class="ce-input" type="number" min="1" inputmode="numeric" placeholder="any" data-kwt-dev="seed" value="${esc(p.seed || '')}"></label>`
      + `${sel('way', [{ key: 'any', label: 'A different one each time' }].concat(Object.keys(ENTRANCES).map(k => ({ key: k, label: ENTRANCES[k].label }))), p.way || 'any', 'Going in')}</div>`
      + `<button type="button" class="cheat-all-btn" data-kwt-dev="start">⚔ Start a tactics battle</button>`
      + (DEV.open ? `<button type="button" class="cheat-all-btn" data-kwt-dev="resume">↩ Pick up the battle that is open: ${esc(DEV.open.setup.name || 'a battle')} (${DEV.open.count} choice${DEV.open.count === 1 ? '' : 's'} in)</button>` : '')
      + `<div class="cheat-section-label" style="margin-top:10px">Study</div>`
      + `<div class="cheat-desc">A lesson at a class building takes 2, 6 or 12 hours. This finishes every lesson your citizens are studying.</div>`
      + `<button type="button" class="cheat-all-btn" data-kwt-dev="study">📖 Finish studies now</button>`
      + `<div class="cheat-desc">A child who comes of age is taught one ability by a parent. This does the same now for every grown citizen who has none and whose parents can teach.</div>`
      + `<button type="button" class="cheat-all-btn" data-kwt-dev="sigs">⚜ Hand down family signatures</button>`
      + `<div class="cheat-rel-feedback" data-kwt-dev="msg" role="status"></div>`;
  }
  // Fill the box Dev Tools gives us, and keep what was chosen.
  async function devMount(box) {
    if (!box) return;
    const p = loadPick();
    box.innerHTML = devHtml(DEV.options, p);
    if (!box._kwt) {
      box._kwt = true;
      const keep = ev => {
        const k = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-kwt-dev');
        if (!k || k === 'start' || k === 'resume') return;
        if (/^class\d$/.test(k)) p.classes[Number(k.slice(5))] = ev.target.value; else p[k] = ev.target.value;
        try { global.localStorage.setItem('kwt_dev_pick', JSON.stringify(p)); } catch (e) { /* private window */ }
      };
      box.addEventListener('change', keep); box.addEventListener('input', keep);
      box.addEventListener('click', async ev => {
        const b = ev.target.closest('[data-kwt-dev="start"], [data-kwt-dev="resume"], [data-kwt-dev="study"], [data-kwt-dev="sigs"]');
        if (!b) return;
        const msg = box.querySelector('[data-kwt-dev="msg"]');
        try {
          if (b.getAttribute('data-kwt-dev') === 'sigs') {
            const res = await global.apiFetch('/api/tactics/admin/signatures', { method: 'POST' }), d = await res.json().catch(() => ({}));
            if (msg) msg.textContent = res.ok && d.ok ? `${d.taught} citizen${d.taught === 1 ? '' : 's'} taught.` : '⚠️ ' + (d.error || 'That did not work.');
            return;
          }
          if (b.getAttribute('data-kwt-dev') === 'study') {
            const res = await global.apiFetch('/api/tactics/admin/study/finish', { method: 'POST' }), d = await res.json().catch(() => ({}));
            if (msg) msg.textContent = res.ok && d.ok ? `${d.finished} lesson${d.finished === 1 ? '' : 's'} finished.` : '⚠️ ' + (d.error || 'That did not work.');
            return;
          }
          if (b.getAttribute('data-kwt-dev') === 'resume') return void await resume(DEV.open);
          const seed = parseInt(p.seed, 10);
          await start({ classes: p.classes, level: p.level, tier: p.tier, terrain: p.terrain, season: p.season || undefined, fight: p.fight, band: p.band || undefined, seed: seed > 0 ? seed : undefined });
          if (typeof global.closeCheatMenu === 'function') global.closeCheatMenu();
        } catch (e) { if (msg) msg.textContent = '⚠️ ' + e.message; }
      });
    }
    // Each time the tab is shown: is a battle open?
    if (DEV.options) openBattle().then(o => { DEV.open = o; box.innerHTML = devHtml(DEV.options, p); });
    if (!DEV.options) {
      try {
        const res = await global.apiFetch('/api/tactics/admin/options');
        const d = await res.json().catch(() => ({}));
        if (res.ok && d.ok) { DEV.options = d; DEV.open = await openBattle(); box.innerHTML = devHtml(d, p); }
        else box.innerHTML = `<div class="cheat-desc">⚠️ ${esc(d.error || 'The tactics battle could not be loaded.')}</div>`;
      } catch (e) { box.innerHTML = `<div class="cheat-desc">⚠️ ${esc(e.message)}</div>`; }
    }
  }

  global.KWTactics = {
    start, resume, openById, open, close, leave, devMount, whenClosed,
    // A battle that plays itself inside an element (jukebox.html): demo(setup, element, { onEnd, sound }).
    demo: (setup, mount, o) => open(setup, null, { mount, demo: true, onEnd: o && o.onEnd, sound: !!(o && o.sound) }),
    // For the proofs and the browser checks.
    _state: S, _geom: G, _tapTile: tapTile, _choose: choose, _confirm: commit, _endTurn: endTurn, _tileXY: tileXY, _standXY: standXY, _tileAtPoint: tileAtPoint, _rotate: rotate, _view: view, _zoomAt: zoomAt, _askFacing: askFacing, _aimFace: aimFace, _faceSpots: faceSpots, _assets: ASSETS, _sfx: sfx, _auto: autoFinish, _send: send, _resync: resync, _lookOf: lookOf, _LOOK: LOOK, _PAINT: PAINT, _fx: fx, _ENTRANCES: ENTRANCES, _way: entrance, _tracksFor: tracksFor, _curtain: curtain,
    // For the Abilities page on a citizen (js/abilities.js): the same pictures and words as the battle's own row.
    loadAssets, icon: ico, effectText, reachText, faces: facesIn,
    _devHtml: devHtml, _effectText: effectText, _reachText: reachText, _layout: layout, _begin: begin, _forecastHtml: forecastHtml, CLASS_COLOUR,
    _canWalk: canWalk, _stepsText: stepsText, _placeOf: placeOf, _bossOf: bossOf, _placeDragTo: placeDragTo, _placeDrop: placeDrop, _faceHtml: faceHtml, _unitCard: unitCard, _placeTap: placeTap, _placePick: placePick, _placeGo: placeGo, _placeReset: placeReset, _groundNote: groundNote, _SEASON: SEASON, _KIND: KIND,
  };
})(typeof window !== 'undefined' ? window : globalThis);
