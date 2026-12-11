'use strict';
// ══════════════════════════════════════════════════════════════════════════
//  KWRules: the rules the Home scene's villagers go by, on their own
//  (docs/HOME_SCENE.md). Every function here is pure: numbers in, an answer
//  out, nothing read from the page and nothing kept between calls. The
//  scene itself is js/villager-engine.js (KWCast), which reads these.
//
//  Loaded before js/villager-engine.js. verify/scene_proofs.js checks them.
// ══════════════════════════════════════════════════════════════════════════
(function (global) {
  // ── Pure rules (verify/scene_proofs.js) ─────────────────────────────────

  // The ground people may walk on, per area, in percent of the layer.
  // The whole flat meadow below the horizon (25 %), less a margin
  // (docs/ART_GUIDE.md §4.3). x is percent of the world's width.
  const MEADOW = [[1, 31], [99, 31], [99, 97], [1, 97]];
  const GROUND = { town: MEADOW, outskirts: MEADOW, neighbourhood: MEADOW };
  const BUILDERS_SHOWN = 4;         // builders always in the cast while they have a site here
  const HOOD = 'neighbourhood';   // the Neighbourhood scene (js/neighbourhood.js): the cast is who lives there
  // Named spots worth walking to (percent). Placeholders until the new art.
  const SPOTS = {
    // In the gaps between the front row's buildings, and along the front.
    town:      [{ id: 'lane-west', x: 29.5, y: 70 }, { id: 'lane-mid', x: 48.5, y: 72 }, { id: 'lane-east', x: 67.5, y: 70 }, { id: 'front', x: 50, y: 96 }, { id: 'east-end', x: 92, y: 74 }],
    outskirts: [{ id: 'track-west', x: 28.5, y: 70 }, { id: 'track-mid', x: 47.5, y: 72 }, { id: 'track-east', x: 66.5, y: 70 }, { id: 'front', x: 46, y: 96 }],
  };
  const CAP = { desktop: 14, phone: 8 };
  // A job's building (the server's ROLE_BUILDING_MAP, plus foragers).
  const ROLE_BUILDING = { farmer: 'farm', woodcutter: 'lumber_camp', scout: 'scout_post', miner: 'mine', fisher: 'fishing_post',
    soldier: 'watchtower', archer: 'watchtower', wizard: 'wizard_tower', hearthkeeper: 'hearth_shrine', tavernkeep: 'tavern', blacksmith: 'smithy', jeweller: 'jeweller',
    carpenter: 'workshop', smelter: 'smelter', scholar: 'library', forager: 'forager_hut' };
  const SPEED = { adult: 40, elder: 30, child: 55 };
  const IDLE_MS = [6000, 18000];   // how long someone stands before the next errand
  const ROTATE_MS = 60000;
  // A family's look: gentle filters (a bigger hue turn made fur pink or
  // green, since it moves the whole sprite). The first is none.
  const TINTS = ['', 'hue-rotate(10deg)', 'hue-rotate(-9deg) saturate(0.9)', 'saturate(0.8) brightness(1.04)', 'brightness(0.92) saturate(1.1)', 'hue-rotate(16deg) saturate(0.85)'];

  const living = c => c && c.life_stage !== 'deceased' && c.stage !== 'deceased';
  const isChild = c => c.stage === 'child' || c.stage === 'youth' || (!c.stage && c.life_stage === 'child');
  const isElder = c => c.stage === 'elder' || !!c.elder;
  const parentsOf = c => { const p = c.parent_ids; return (Array.isArray(p) ? p : typeof p === 'string' ? (() => { try { return JSON.parse(p); } catch (_) { return []; } })() : []).map(Number); };

  // Which area someone belongs to. `builtArea(buildingId)` → the area the
  // building stands in, or null when it isn't built (or isn't placed).
  function areaOf(c, builtArea) {
    if (isChild(c) || isElder(c)) return 'town';
    const b = ROLE_BUILDING[c.role];
    return (b && builtArea(b)) || 'town';
  }

  // → ids, in the order they were chosen. opts: { cap, area, areaOf(c),
  // away(c), momentIds: [ids], rand, keep: [ids], last: [ids], front: [ids],
  // spare, alone(c): this child may be out without a parent (at play in
  // their own street) }.
  // `keep`: whoever is out already. They stay while they still belong here,
  // so the cast changes slowly: a change in the town replaces only the people
  // it concerns, never the whole street. `last`: people seen a moment ago in
  // another part of town; they are chosen only if nobody else is left, so
  // nobody is in two places at once.
  function pickCast(citizens, opts) {
    const rand = opts.rand || Math.random;
    const away = opts.away || (() => null);
    const pool = citizens.filter(c => living(c) && !away(c) && opts.areaOf(c) === opts.area);
    const byId = new Map(pool.map(c => [Number(c.id), c]));
    const out = [], has = id => out.includes(id), room = n => out.length + n <= opts.cap;
    const parentIn = c => parentsOf(c).some(has);
    const add = c => {
      const id = Number(c.id);
      if (has(id)) return true;
      if (!isChild(c) || (opts.alone && opts.alone(c))) { if (!room(1)) return false; out.push(id); return true; }
      if (parentIn(c)) { if (!room(1)) return false; out.push(id); return true; }
      const p = parentsOf(c).map(i => byId.get(i)).find(Boolean);
      if (!p || isChild(p) || !room(2)) return false;   // never a child alone
      out.push(Number(p.id), id);
      return true;
    };
    // 1. Anyone with an open moment.
    for (const id of opts.momentIds || []) { const c = byId.get(Number(id)); if (c) add(c); }
    // 1a. Starred citizens who are in this part of town: always in the
    // scene, up to `stars` of them (the first starred, by id, so it is steady).
    let stars = 0;
    for (const c of pool.filter(c => c.starred).sort((a, b) => Number(a.id) - Number(b.id))) { if (stars >= (opts.stars || 0)) break; if (has(Number(c.id)) || add(c)) stars++; }
    // 1b. Whoever is out already.
    for (const id of opts.keep || []) { const c = byId.get(Number(id)); if (c) add(c); }
    // 1c. Those working where they can be seen (a field, the wood pile, a
    // post), leaving `spare` places for whoever else is about.
    // (In the order given: the caller takes one from each workplace in turn.)
    for (const id of opts.front || []) { if (out.length >= opts.cap - (opts.spare || 0)) break; const c = byId.get(Number(id)); if (c) add(c); }
    // (A child counts as seen elsewhere when every parent of theirs here was.)
    const late = new Set((opts.last || []).map(Number));
    const soon = c => !late.has(Number(c.id)) && !(late.size && isChild(c) && !parentsOf(c).some(p => has(p) || (byId.has(p) && !late.has(p))));
    // 2. An elder, if there is one.
    const elders = pool.filter(isElder), eldersSoon = elders.filter(soon);
    if (elders.length && !out.some(id => isElder(byId.get(id)))) { const list = eldersSoon.length ? eldersSoon : elders; add(list[Math.floor(rand() * list.length)]); }
    // 3. One grown-up per family in turn, families in a shuffled order.
    const fams = new Map();
    for (const c of pool) if (!isChild(c) && soon(c)) { const k = c.family_id != null ? 'f' + c.family_id : 'c' + c.id; (fams.get(k) || fams.set(k, []).get(k)).push(c); }
    const groups = [...fams.values()].map(g => shuffle(g, rand));
    shuffle(groups, rand);
    for (let i = 0; out.length < opts.cap && groups.some(g => i < g.length); i++) for (const g of groups) { if (g[i]) add(g[i]); if (out.length >= opts.cap) break; }
    // 4. Children, with a parent who is there (or comes along).
    for (const c of shuffle(pool.filter(c => isChild(c) && soon(c)), rand)) { if (out.length >= opts.cap) break; add(c); }
    // 5. Those seen elsewhere a moment ago, while there is still room.
    for (const c of shuffle(pool.filter(c => !soon(c)), rand)) { if (out.length >= opts.cap) break; add(c); }
    return out;
  }
  // How someone no longer wanted in the scene goes. `here`: the part of town
  // showing; `to`: the part they are in now (null: they have left town, or
  // the cast is only changing). → 'exit' (off to another part of town: by
  // the signpost), 'hood' (home, from Town: by the Neighbourhood's door) or
  // 'door' (into the nearest building). Pure.
  function wayOut(here, to) {
    if (!to || to === here) return 'door';
    return here === 'town' && to === 'neighbourhood' ? 'hood' : 'exit';
  }
  // Who is on the way to this part of town: people seen walking out of
  // another part toward it a moment ago. `list`: [{ id, from, to, at, eta }]
  // (times in ms; eta: when they reached, or will reach, the way out).
  // → [{ id, from, home, wait }], the first to leave first, each arriving at
  // least GAP after the one before so nobody walks in as a crowd. Pure.
  const TRANSIT = { MS: 120000, GAP: 1100, WAIT: 6000 };
  function arrivals(list, area, now) {
    const due = (list || []).filter(t => t && t.to === area && now - t.at <= TRANSIT.MS).sort((a, b) => a.eta - b.eta || a.id - b.id);
    let prev = -TRANSIT.GAP;
    return due.map(t => { const wait = Math.max(prev + TRANSIT.GAP, Math.min(TRANSIT.WAIT, Math.max(0, t.eta - now))); prev = wait; return { id: Number(t.id), from: t.from, home: !!t.home, wait }; });
  }
  function shuffle(a, rand) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  function inPolygon(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  // A random point on the ground (percent).
  function groundPoint(area, rand) {
    const poly = GROUND[area] || GROUND.town;
    const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    for (let k = 0; k < 50; k++) {
      const x = x0 + rand() * (x1 - x0), y = y0 + rand() * (y1 - y0);
      if (inPolygon(x, y, poly)) return { x, y };
    }
    return { x: (x0 + x1) / 2, y: y1 - 3 };
  }
  // The nearest point on the ground to (x, y): the point itself if it is
  // inside, else the closest of a few steps toward the middle of the band.
  function onGround(area, x, y) {
    const poly = GROUND[area] || GROUND.town;
    if (inPolygon(x, y, poly)) return { x, y };
    const cy = 90;
    for (let t = 0.1; t <= 1.0001; t += 0.1) {
      const px = Math.min(95, Math.max(5, x)), py = y + (cy - y) * t;
      if (inPolygon(px, py, poly)) return { x: px, y: py };
    }
    return { x: 50, y: cy };
  }

  // A building's door in layer pixels, from where its art is drawn (`rect`,
  // relative to the layer) and the art itself: the manifest's door scaled to
  // the drawn size, else the placeholder hut's door, else the bottom centre.
  function doorPoint(rect, art) {
    if (art && art.w && art.h && art.door) return { x: rect.left + art.door.x * rect.width / art.w, y: rect.top + art.door.y * rect.height / art.h };
    if (art && art.hut) return { x: rect.left + rect.width * 55 / 120, y: rect.top + rect.height * 98 / 105 };
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height };
  }

  // A seeded random source (mulberry32), so tests can replay a scene.
  function seeded(seed) {
    let a = seed >>> 0;
    return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  // ── Behaviour rules (§3.5), pure ────────────────────────────────────────
  // Time of day from the game clock: dawn, day, dusk (evening) or night.
  const CHAT_RANGE = 200, CHAT_GAP = 40, CHAT_COOLDOWN = 120000, CHAT_MS = [4000, 7000];
  const INDOORS_MS = [20000, 60000];
  const NIGHT_OUT = 3;   // at night most are indoors; two or three stay out
  // Night is quiet, not silent: those still out now and then walk over to
  // one another (SEEK, of their strolls) and stop to talk, far less often
  // than by day (CHAT, of the day's chance).
  const NIGHT = { SEEK: 0.4, CHAT: 0.3, NEAR: 46 };
  const SAY = ['…', '…', '…', '🐟', '❤', '🌰', '♪'];

  // One step toward (tx, ty), going round what stands in the way. `walls`:
  // [{ l, r, t, b }] (the well, the pond, big scenery). A step that would
  // land inside one slides along its side instead, by the shorter way round;
  // someone already inside one (it was put down on top of them) walks out
  // straight, and a target inside one is walked to as it is. Pure.
  function stepRound(x, y, tx, ty, step, walls) {
    const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy) || 1, nx = x + dx / d * step, ny = y + dy / d * step;
    const inside = (w, px, py) => px > w.l && px < w.r && py > w.t && py < w.b;
    const hit = (walls || []).find(w => inside(w, nx, ny) && !inside(w, x, y) && !inside(w, tx, ty));
    if (!hit) return { x: nx, y: ny };
    if (x <= hit.l || x >= hit.r) {   // coming at its side: go over or under
      const under = Math.abs(hit.b - y) + Math.abs(hit.b - ty) <= Math.abs(hit.t - y) + Math.abs(hit.t - ty);
      return { x, y: y + (under ? 1 : -1) * step };
    }
    const right = Math.abs(hit.r - x) + Math.abs(hit.r - tx) <= Math.abs(hit.l - x) + Math.abs(hit.l - tx);   // coming from above or below: go round an end
    return { x: x + (right ? 1 : -1) * step, y };
  }
  const SIT_MS = [14000, 28000];   // how long someone sits at a bench
  // A calmer street (build step 31). Errands on open ground are strolls: to
  // a place between NEAR and FAR px away (of TRY random places, the first
  // that fits), and only LONG of the time right across town. SPOT: how often
  // an outdoor errand goes to a named spot (a lane, the well, a bench) when
  // one is within REACH px, and then to one of the SPOTS nearest. STAY: how
  // much longer someone stands at a spot than on open ground. DRAW: how far
  // the Market's midday stalls draw people from.
  const STROLL = { NEAR: 60, FAR: 280, TRY: 8, LONG: 0.12, SPOT: 0.5, SPOTS: 3, REACH: 420, STAY: 1.6, DRAW: 800 };
  // Where a stroll goes. points: random places on the ground. Pure.
  function strollPoint(from, points, rand, o = STROLL) {
    if (!points || !points.length) return { x: from.x, y: from.y };
    if (rand() < o.LONG) return points[0];
    const d = q => Math.hypot(q.x - from.x, q.y - from.y);
    return points.find(q => d(q) >= o.NEAR && d(q) <= o.FAR)
      || points.filter(q => d(q) >= o.NEAR).sort((a, b) => d(a) - d(b))[0] || points[0];
  }
  // The named spots someone would walk to from where they stand: the few
  // nearest within reach, but not the one they are at. None in reach: none
  // (they stroll instead). Pure.
  function nearSpots(from, spots, n = STROLL.SPOTS, reach = STROLL.REACH) {
    if (!from) return spots;
    const d = q => Math.hypot(q.x - from.x, q.y - from.y);
    return spots.filter(q => d(q) > 30 && d(q) <= reach).sort((a, b) => d(a) - d(b)).slice(0, n);
  }

  // Where someone goes next. ctx: { phase, work (door or null), tavern, home,
  // doors: [door], spots: [{x,y}], ground() → {x,y}, owl (stays out at night),
  // from: {x,y} where they stand (a spot is then one of the nearest) }.
  // → { kind: 'door' | 'spot' | 'ground', key?, x, y }.
  // Indoors lasts 20–60 s against about 15 s for an outdoor errand, so doors
  // are chosen sparingly by day (about a third of the cast inside at once).
  function chooseErrand(ctx, rand) {
    const door = d => ({ kind: 'door', key: d.key, x: d.x, y: d.y });
    const near = nearSpots(ctx.from, ctx.spots);
    const spot = () => { const s = near[Math.floor(rand() * near.length)]; return { kind: 'spot', x: s.x, y: s.y, ...(s.rest ? { rest: true } : {}) }; };
    const outdoors = () => (near.length && rand() < STROLL.SPOT ? spot() : { kind: 'ground', ...ctx.ground() });
    const r = rand();
    if (ctx.phase === 'night') {
      if (ctx.owl) {   // the two or three still out stay out, and sometimes seek company
        const mates = ctx.company || [];
        if (mates.length && r < NIGHT.SEEK) { const m = mates[Math.floor(rand() * mates.length)]; return { kind: 'ground', x: m.x + (rand() < 0.5 ? -NIGHT.NEAR : NIGHT.NEAR), y: m.y }; }
        return outdoors();
      }
      return ctx.home ? door(ctx.home) : ctx.doors.length ? door(ctx.doors[Math.floor(rand() * ctx.doors.length)]) : outdoors();
    }
    if (ctx.phase === 'dusk') {   // the evening: the tavern fills up
      if (ctx.tavern && r < 0.5) return door(ctx.tavern);
      if (ctx.home && r < 0.65) return door(ctx.home);
      return outdoors();
    }
    // Morning sends workers to their buildings; by day now and then.
    if (ctx.work && r < (ctx.phase === 'dawn' ? 0.4 : 0.1)) return door(ctx.work);
    if (ctx.doors.length && r < (ctx.phase === 'dawn' ? 0.45 : 0.14)) return door(ctx.doors[Math.floor(rand() * ctx.doors.length)]);
    return outdoors();
  }

  // ── The working day (§3.5a), pure ──────────────────────────────────────
  // Someone whose job has a building here spends most of the day inside it:
  // in during the morning (10:00–11:00 game time), out in the evening
  // (22:24–23:00), with two or three breaks adding up to about a quarter of
  // it, each in its own part of the day so different villagers break at
  // different times. From a seed fixed to the villager and the game day, so
  // a reload shows the same day. Hours are the game clock's (UTC).
  // → { start, end, breaks: [[from, to], …] }.
  function routine(id, day) {
    const r = seeded(((Number(id) || 0) * 2654435761 ^ (Number(day) || 0) * 40503) >>> 0);
    r(); r();
    const start = 10 + r(), end = 22.4 + r() * 0.6, len = end - start;
    const n = r() < 0.5 ? 2 : 3, seg = len / n, total = len * (0.22 + r() * 0.06);
    const breaks = [];
    for (let i = 0; i < n; i++) {
      const b = total / n * (0.8 + r() * 0.4);
      const from = start + seg * i + 0.15 + r() * (seg - b - 0.3);
      breaks.push([from, from + b]);
    }
    return { start, end, breaks };
  }
  // At work at this hour: inside the day and not on a break. Pure.
  const atWork = (rt, hour) => hour >= rt.start && hour < rt.end && !rt.breaks.some(([a, b]) => hour >= a && hour < b);
  // On a break right now: inside the working day, between two spells. Pure.
  const onBreak = (rt, hour) => hour >= rt.start && hour < rt.end && rt.breaks.some(([a, b]) => hour >= a && hour < b);
  // Inside the working day, breaks included: the hours they are by their workplace. Pure.
  const inWorkDay = (rt, hour) => hour >= rt.start && hour < rt.end;
  // A break out of town (the Outskirts): they rest beside their workplace.
  // R, D: how far to either side of the door and in front of it; SPOT: the
  // share who go to a bench or the like close by instead; REACH: how close.
  const BREAK = { R: 150, D: 60, SPOT: 0.35, REACH: 300 };

  // ── Work done outdoors (HOME_SCENE.md build step 29), pure ─────────────
  // A farmer, a woodcutter, a fisher and a forager do their work where it
  // can be seen, as a builder does at a site: at a place by their building
  // with the tool of the trade going up in a bubble in a steady beat, then a
  // short rest and another place. Now and then they go indoors with what
  // they have gathered. In the rain and at night they work indoors.
  //   patch: a field beside the building (two rows of three places)
  //   pile:  either side of the door
  //   water: the pond's near bank if this part of town has one, else `pile`
  //   roam:  about the meadow, a short stop at each place, never far from the last
  //   post:  in front of the door, a little apart
  const OUTDOOR = {
    farmer:     { say: '🌾', where: 'patch', line: 'Working in the field' },
    woodcutter: { say: '🪓', where: 'pile',  line: 'Chopping wood', dust: true },
    fisher:     { say: '🎣', where: 'water', line: 'Fishing' },
    forager:    { say: '🍄', where: 'roam',  line: 'Foraging', ms: [5000, 9000] },
    // The watch stands post in front of the tower, looking out (no bubble).
    soldier:    { say: null, where: 'post',  line: 'Standing guard', ms: [20000, 40000], face: 's' },
    archer:     { say: null, where: 'post',  line: 'Standing guard', ms: [20000, 40000], face: 's' },
  };
  // MS: a spell at one place; REST: the pause after it; IN: the share of
  // spells spent indoors instead; BEAT/ON: the bubble's rhythm.
  // ROAM: how far a forager goes for the next place; FRONT: how many places
  // in the cast are kept for whoever else is about (the rest go first to
  // those working where they can be seen); CREW: how many of one workplace's
  // people are chosen that way.
  const WORK = { MS: [12000, 26000], REST: [1500, 4000], IN: 0.15, BEAT: 1700, ON: 950, PLACES: 6, ROAM: [70, 260], FRONT: 4, CREW: 3 };
  // One from each workplace in turn, those already in the scene first, at
  // most `crew` from any one. list: [{ id, at, on }]. → ids. Pure.
  function byTurns(list, crew, rand) {
    const by = new Map();
    for (const p of list) (by.get(p.at) || by.set(p.at, []).get(p.at)).push(p);
    const groups = [...by.values()].map(g => shuffle(g.slice(), rand).sort((a, b) => (b.on ? 1 : 0) - (a.on ? 1 : 0)).slice(0, crew));
    shuffle(groups, rand);
    const out = [];
    for (let i = 0; groups.some(g => i < g.length); i++) for (const g of groups) if (g[i]) out.push(g[i].id);
    return out;
  }
  // The next place for someone who roams: of a few points on the ground, the
  // nearest that is a fair step from where they stand. Pure.
  function roamPoint(from, points, [near, far] = WORK.ROAM) {
    const d = q => Math.hypot(q.x - from.x, q.y - from.y);
    const ok = points.filter(q => d(q) >= near && d(q) <= far);
    return (ok.length ? ok : points.filter(q => d(q) >= near).length ? points.filter(q => d(q) >= near) : points).slice().sort((a, b) => d(a) - d(b))[0] || from;
  }
  // Place `i` of a kind, from a door (or the pond's bank) in layer pixels.
  // `side`: -1 the field lies to the left of the building, 1 to the right
  // (it starts just beyond the building: `at.half` is half its width).
  // → { x, y, fx: what they face }.
  function workPlace(where, at, i, side = 1) {
    i = Math.max(0, Number(i) || 0);
    if (where === 'patch') { const col = i % 3, row = Math.floor(i / 3) % 2, x = at.x + side * ((at.half || 46) + 30 + 60 * col + 30 * row); return { x, y: at.y + 12 + 34 * row, fx: x + 20 }; }   // (the back row stands in the gaps of the front)
    if (where === 'post') return { x: at.x + (i % 2 ? 1 : -1) * (36 + 34 * Math.floor(i / 2)), y: at.y + 20, fx: at.x };
    if (where === 'bank') return { x: at.x + (i % 2 ? 1 : -1) * (18 + 32 * Math.floor(i / 2)), y: at.y + 2, fx: at.x };
    return { x: at.x + (i % 2 ? 1 : -1) * (40 + 34 * Math.floor(i / 2)), y: at.y + 10 + 6 * (i % 3), fx: at.x };   // pile
  }
  // Everyone whose job is at a building, and where each is now, for Who's
  // here. list: [{ id, name, cast: where the scene has them ('in' the
  // building, in the 'field', 'coming' to work, 'out' on a break or off
  // work) or null (not in the scene), atWork, onBreak, outdoor (their trade
  // is worked outside just now), errand (in town for a while), free (no
  // working day: an elder), away: label | null, doing: what the day's plan
  // has someone who is elsewhere doing, in words }]. Those here first. Pure.
  function staffNow(list) {
    const off = p => (p.free ? 'about town' : p.atWork || p.onBreak ? 'on a break' : 'off work');   // (at work by the clock but out: an extra break)
    const why = p => (p.away ? p.away : p.cast === 'in' ? 'working' : p.cast === 'field' ? 'working outside' : p.cast === 'coming' ? 'on the way in' : p.cast === 'out' ? off(p)
      : p.doing ? p.doing : p.free ? 'about town' : p.errand ? 'on an errand in town' : p.atWork ? (p.outdoor ? 'working outside' : 'working') : off(p));
    const here = p => !p.away && (p.cast === 'in' || p.cast === 'field' || p.cast === 'coming' || (p.cast == null && !p.free && !!p.atWork && !p.errand));
    return (list || []).map(p => ({ id: Number(p.id), name: p.name || 'Villager', why: why(p), here: here(p), away: !!p.away }))
      .sort((a, b) => (b.here - a.here) || (a.away - b.away) || String(a.name).localeCompare(String(b.name)) || a.id - b.id);
  }
  // Keep the town from looking empty: by day at least `min` villagers out
  // whenever that many are present. Who comes out first: those inside on an
  // errand (children, elders, the idle, anyone visiting), then workers, the
  // one inside longest first (an extra break). vs: [{ id, inside, worker,
  // since }]. → ids to bring out. Pure.
  function callOut(vs, min) {
    if (vs.length < min) return [];   // a town with fewer present: no rule
    const need = min - vs.filter(v => !v.inside).length;
    if (need <= 0) return [];
    const visitors = vs.filter(v => v.inside && !v.worker).sort((a, b) => a.since - b.since || a.id - b.id);
    const workers = vs.filter(v => v.inside && v.worker).sort((a, b) => a.since - b.since || a.id - b.id);
    return visitors.concat(workers).slice(0, need).map(v => v.id);
  }
  const MIN_OUT = { desktop: 4, phone: 3 };
  // How long a stay indoors lasts: the evening at the tavern is a long one.
  function stayMs(key, phase, rand) {
    if (key === 'tavern' && phase === 'dusk') return 90000 + rand() * 150000;
    return INDOORS_MS[0] + rand() * (INDOORS_MS[1] - INDOORS_MS[0]);
  }

  // Who may stay out at night: up to NIGHT_OUT grown-ups, the same ones all
  // night (lowest ids first, so it never flickers). → Set of ids.
  function nightOwls(ids, n = NIGHT_OUT) {
    return new Set([...ids].map(Number).sort((a, b) => a - b).slice(0, n));
  }

  // Two free grown-ups within range, not chatted together lately.
  // vs: [{ id, x, y, free, child, selected }]. → [[idA, idB], …], nearest first.
  function chatPairs(vs, now, cooldowns, range = CHAT_RANGE) {
    const ok = v => v.free && !v.child && !v.selected;
    const out = [];
    for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) {
      const a = vs[i], b = vs[j];
      if (!ok(a) || !ok(b)) continue;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const key = Math.min(a.id, b.id) + '_' + Math.max(a.id, b.id);
      if (d > range || (cooldowns[key] && now - cooldowns[key] < CHAT_COOLDOWN)) continue;
      out.push({ pair: [a.id, b.id], d });
    }
    return out.sort((p, q) => p.d - q.d).map(p => p.pair);
  }
  const pairKey = (a, b) => Math.min(a, b) + '_' + Math.max(a, b);

  // ── Keeping apart: nobody stops on top of anyone else ──────────────────
  const APART = 30;
  // The nearest point to `p` at least `min` px from every point in `others`
  // (other villagers' positions and targets), searched on rings round p;
  // `ok(q)` says whether a point is allowed (on the ground). Pure.
  function spreadPoint(p, others, { min = APART, ok = () => true, rings = 6, step = 16 } = {}) {
    const clear = q => others.every(o => Math.hypot(o.x - q.x, o.y - q.y) >= min);
    if (clear(p) && ok(p)) return p;
    for (let r = 1; r <= rings; r++) {
      const n = 8 * r, rad = min + (r - 1) * step;
      for (let i = 0; i < n; i++) {
        const a = i / n * Math.PI * 2;
        const q = { x: p.x + Math.cos(a) * rad, y: p.y + Math.sin(a) * rad * 0.6 };   // flatter rings: the meadow is seen from above at a slant
        if (ok(q) && clear(q)) return q;
      }
    }
    return p;
  }
  // Where someone waits at a door: the doorstep first, then fanning out in an
  // arc in front of it, never within 30 px of anyone. Pure.
  const DOOR_FAN = [[0, 6], [-30, 12], [30, 12], [-54, 24], [54, 24], [-22, 36], [22, 36], [-70, 40], [70, 40], [0, 52]];
  function doorSpot(door, others, min = APART) {
    for (const [dx, dy] of DOOR_FAN) {
      const q = { x: door.x + dx, y: door.y + dy };
      if (others.every(o => Math.hypot(o.x - q.x, o.y - q.y) >= min)) return q;
    }
    return spreadPoint({ x: door.x, y: door.y + 24 }, others, { min });
  }
  // Two chatting: side by side `gap` apart on one line, facing each other,
  // round a meeting point clear of everyone else. Pure.
  function chatSpots(a, b, others = [], gap = CHAT_GAP) {
    const mid = spreadPoint({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, others, { min: APART + gap / 2 });
    const side = a.x <= b.x ? -1 : 1;
    return [{ x: mid.x + side * gap / 2, y: mid.y }, { x: mid.x - side * gap / 2, y: mid.y }];
  }

  // Where a child walking with a parent aims: a little behind them (beyond
  // the 30 px everyone keeps).
  function followPoint(parent, behind = 34) {
    const dx = parent.tx - parent.x, dy = parent.ty - parent.y, d = Math.hypot(dx, dy);
    if (d < 1) return { x: parent.x - behind * 0.7, y: parent.y + 6 };
    return { x: parent.x - dx / d * behind, y: parent.y - dy / d * behind + 4 };
  }

  global.KWRules = {
    MEADOW, GROUND, BUILDERS_SHOWN, HOOD, SPOTS, CAP, ROLE_BUILDING, SPEED,
    IDLE_MS, ROTATE_MS, TINTS, living, isChild, isElder, parentsOf, areaOf,
    pickCast, wayOut, TRANSIT, arrivals, shuffle, inPolygon, groundPoint, onGround,
    doorPoint, seeded, CHAT_RANGE, CHAT_GAP, CHAT_COOLDOWN, CHAT_MS, INDOORS_MS, NIGHT_OUT,
    NIGHT, SAY, stepRound, SIT_MS, STROLL, strollPoint, nearSpots, chooseErrand,
    routine, atWork, onBreak, inWorkDay, BREAK, OUTDOOR, WORK, byTurns,
    roamPoint, workPlace, staffNow, callOut, MIN_OUT, stayMs, nightOwls, chatPairs,
    pairKey, APART, spreadPoint, DOOR_FAN, doorSpot, chatSpots, followPoint,
  };
})(typeof window !== 'undefined' ? window : globalThis);
