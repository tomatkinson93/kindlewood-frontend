// ══════════════════════════════════════════════════════════════════════════
//  villager-path.js — the way from one place to another (docs/HOME_SCENE.md
//  build step 40). Pure: no DOM, no clock. `KWPath`.
//
//  A scene is a flat piece of ground with boxes standing on it: buildings,
//  the well, the pond. Nobody walks through the solid part of a box. The
//  shortest way round a set of boxes always turns at their corners, so the
//  map is small: the corners, the ends of the drawn lanes, and which of
//  those can see each other. A way is found over that map, and a long way
//  along a lane counts as shorter than the same way over grass.
//
//  The engine asks for a way when someone sets off, and walks it with an
//  eased pace and a heading that turns over a moment (`pace`, `heading`,
//  `facing`).
// ══════════════════════════════════════════════════════════════════════════
(function (global) {
  'use strict';

  const PATH = {
    SOLID: 0.7,     // the lower part of a building's picture that is wall, not roof
    SIDE: 0.08,     // of its width, each side, is bush and air
    PAD: 8,         // how near a walker comes to a wall, px
    ROAD: 0.7,      // a step along a lane counts as this much of one on grass
    NEAR: 140,      // a clear way shorter than this is walked straight, lane or no lane
    REACH: 70,      // how far from a lane someone will step over to join it
    KEEP: 6,        // walkers keep this far to the right of a lane's middle
    LANE_MIN: 30,   // a stretch of lane shorter than this is not worth keeping right on
    TURN: 10,       // within this of a corner, the next stretch begins
    REPLAN: 24,     // a goal that has moved this far needs a new way
    EASE_IN: 260,   // ms from a standstill to full pace
    START: 0.35,    // the pace of the first step
    EASE_OUT: 22,   // px from the end at which the pace starts to fall
    SLOW: 0.45,     // the pace of the last step
    HEAD_MS: 90,    // how fast the heading comes round
    STRAIGHT: 12,   // this near a point, walk straight at it
    ABOUT: 135,     // degrees: a turn sharper than this is made at once
    HYST: 9,        // degrees past an eighth of a turn before the figure faces the new way
    ASIDE: 26,      // someone this near, ahead, is walked round
    ASIDE_BY: 0.9,  // how hard the heading leans to the right of them, at most
    ASIDE_END: 30,  // this near the end of the walk, no stepping aside: the goal comes first
  };
  const DIRS = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];   // as js/villagers.js: E 0, S 90

  const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const within = (r, p) => p.x > r.l && p.x < r.r && p.y > r.t && p.y < r.b;

  // The part of a building's box that cannot be walked through. Its picture
  // is drawn from roof to foot; the foot end is the building itself.
  function solidOf(b, o = PATH) {
    const w = b.r - b.l, h = b.b - b.t;
    return { l: b.l + w * o.SIDE, r: b.r - w * o.SIDE, t: b.b - h * o.SOLID, b: b.b };
  }
  const grow = (r, by) => ({ l: r.l - by, r: r.r + by, t: r.t - by, b: r.b + by });

  // Does the straight line a → b pass through the inside of the box? Along
  // an edge does not count.
  function crosses(r, ax, ay, bx, by) {
    const e = 0.01, dx = bx - ax, dy = by - ay;
    let t0 = 0, t1 = 1;
    const clip = (p, q) => {
      if (p === 0) return q > 0;
      const t = q / p;
      if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
      return true;
    };
    return clip(-dx, ax - (r.l + e)) && clip(dx, (r.r - e) - ax) && clip(-dy, ay - (r.t + e)) && clip(dy, (r.b - e) - ay) && t1 - t0 > 1e-6;
  }
  const clearOf = (rects, a, b) => { for (let i = 0; i < rects.length; i++) if (crosses(rects[i], a.x, a.y, b.x, b.y)) return false; return true; };

  // How far a point is from a lane, and the nearest point on it.
  function onto(s, p) {
    const dx = s.x2 - s.x1, dy = s.y2 - s.y1, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / L)) : 0;
    const q = { x: s.x1 + t * dx, y: s.y1 + t * dy };
    return { q, d: dist(p, q) };
  }
  const tagsOf = (segs, p) => { const out = []; for (let i = 0; i < segs.length; i++) if (onto(segs[i], p).d < 1.5) out.push(i); return out; };
  const share = (a, b) => { for (let i = 0; i < a.length; i++) if (b.indexOf(a[i]) >= 0) return true; return false; };

  const sig = o => [o.w, o.h, ...(o.builds || []).map(b => (b.flat ? 'f' : '') + [b.l, b.r, b.t, b.b].map(Math.round).join(',')),
    '|', ...(o.walls || []).map(b => [b.l, b.r, b.t, b.b].map(Math.round).join(',')), '|', ...(o.segs || []).map(s => [s.x1, s.y1, s.x2, s.y2].map(Math.round).join(','))].join(' ');

  // The map of a scene. o: { w, h, ground: { l, t, r, b } (px), builds:
  // [{ l, r, t, b, flat? }] (picture boxes; a flat one is ground), walls:
  // [{ l, r, t, b }] (already solid), segs: the drawn lanes }.
  // → { key, rects, nodes: [{ x, y, tags }], adj: [[ [j, cost] ]], segs, ground }
  function build(o) {
    const ground = o.ground || { l: 0, t: 0, r: o.w, b: o.h };
    const rects = (o.builds || []).filter(b => !b.flat && b.r - b.l > 4 && b.b - b.t > 4).map(b => grow(solidOf(b), PATH.PAD))
      .concat((o.walls || []).map(b => grow(b, 2)));
    const segs = (o.segs || []).filter(s => Math.hypot(s.x2 - s.x1, s.y2 - s.y1) > 1);
    const onGround = p => p.x >= ground.l && p.x <= ground.r && p.y >= ground.t && p.y <= ground.b;
    const free = p => onGround(p) && !rects.some(r => within(r, p));
    const seen = new Set(), nodes = [];
    const add = p => { const k = Math.round(p.x) + ',' + Math.round(p.y); if (seen.has(k) || !free(p)) return; seen.add(k); nodes.push({ x: p.x, y: p.y, tags: tagsOf(segs, p) }); };
    for (const r of rects) { add({ x: r.l - 1, y: r.t - 1 }); add({ x: r.r + 1, y: r.t - 1 }); add({ x: r.l - 1, y: r.b + 1 }); add({ x: r.r + 1, y: r.b + 1 }); }
    for (const s of segs) { add({ x: s.x1, y: s.y1 }); add({ x: s.x2, y: s.y2 }); }
    const adj = nodes.map(() => []);
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      if (!clearOf(rects, nodes[i], nodes[j])) continue;
      const c = dist(nodes[i], nodes[j]) * (share(nodes[i].tags, nodes[j].tags) ? PATH.ROAD : 1);
      adj[i].push([j, c]); adj[j].push([i, c]);
    }
    return { key: sig(o), rects, nodes, adj, segs, ground, free };
  }
  const clear = (nav, a, b) => clearOf(nav.rects, a, b);

  // Someone standing inside a box (at a door, mostly): the nearest way out
  // of it, a step clear of its side. Outside every box: null.
  function wayOutOf(nav, p) {
    const r = nav.rects.find(r => within(r, p));
    if (!r) return null;
    const outs = [{ x: p.x, y: r.b + 1 }, { x: p.x, y: r.t - 1 }, { x: r.l - 1, y: p.y }, { x: r.r + 1, y: p.y }]
      .filter(q => nav.free(q)).sort((a, b) => dist(p, a) - dist(p, b));
    return outs[0] || null;
  }

  // The shortest way over the map between two free points: the points
  // between them, or null when there is no way.
  function search(nav, a, b) {
    const N = nav.nodes.length, temps = [];
    const temp = (p, end) => temps.push({ x: p.x, y: p.y, tags: tagsOf(nav.segs, p), end });
    temp(a, 'a'); temp(b, 'b');
    // Stepping over to a lane nearby, at either end.
    for (const [p, end] of [[a, 'a'], [b, 'b']]) for (const s of nav.segs) {
      const { q, d } = onto(s, p);
      if (d >= 1.5 && d <= PATH.REACH && nav.free(q) && clear(nav, p, q)) temp(q, null);
    }
    const all = nav.nodes.concat(temps), n = all.length;
    const cost = (i, j) => dist(all[i], all[j]) * (share(all[i].tags, all[j].tags) ? PATH.ROAD : 1);
    // Edges of the temporary points, found now.
    const extra = temps.map((t, k) => {
      const out = [];
      for (let j = 0; j < n; j++) if (j !== N + k && clear(nav, t, all[j])) out.push([j, cost(N + k, j)]);
      return out;
    });
    const edges = i => (i < N ? nav.adj[i] : extra[i - N]);
    const back = new Map();   // permanent node → the temporary points that see it
    extra.forEach((list, k) => list.forEach(([j, c]) => { if (j < N) { if (!back.has(j)) back.set(j, []); back.get(j).push([N + k, c]); } }));
    const best = new Array(n).fill(Infinity), from = new Array(n).fill(-1), done = new Array(n).fill(false);
    best[N] = 0;
    for (;;) {
      let u = -1, m = Infinity;
      for (let i = 0; i < n; i++) if (!done[i] && best[i] < m) { m = best[i]; u = i; }
      if (u < 0 || u === N + 1) break;
      done[u] = true;
      const relax = ([j, c]) => { if (m + c < best[j]) { best[j] = m + c; from[j] = u; } };
      edges(u).forEach(relax);
      if (u < N && back.has(u)) back.get(u).forEach(relax);
    }
    if (!isFinite(best[N + 1])) return null;
    const out = [];
    for (let i = from[N + 1]; i !== N && i >= 0; i = from[i]) out.unshift(all[i]);
    return out;
  }

  // Walkers keep to the right of a lane: every long stretch along one is
  // moved a little to the right of the way they are going. The two ends of
  // the whole way stay where they are. If that would cut a corner through
  // something, the way is left as it was.
  function keepRight(nav, pts, keep) {
    if (!keep || pts.length < 3) return pts;
    const tags = pts.map(p => p.tags || tagsOf(nav.segs, p));
    const off = pts.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i + 1 < pts.length; i++) {
      const d = dist(pts[i], pts[i + 1]);
      if (d < PATH.LANE_MIN || !share(tags[i], tags[i + 1])) continue;
      const nx = -(pts[i + 1].y - pts[i].y) / d * keep, ny = (pts[i + 1].x - pts[i].x) / d * keep;
      off[i].x += nx; off[i].y += ny; off[i + 1].x += nx; off[i + 1].y += ny;
    }
    const out = pts.map((p, i) => (i === 0 || i === pts.length - 1 ? { x: p.x, y: p.y } : { x: p.x + off[i].x, y: p.y + off[i].y }));
    const moved = i => i > 0 && i < pts.length - 1 && (off[i].x || off[i].y);
    for (let i = 0; i + 1 < out.length; i++) if ((moved(i) || moved(i + 1)) && !clear(nav, out[i], out[i + 1])) return pts;
    return out;
  }

  // The way from one point to another: the points to walk to in turn, the
  // last of them the goal. o.keep: how far right of a lane's middle (0: on
  // it). No way round: straight there, as before there were ways.
  function route(nav, from, to, o = {}) {
    const goal = { x: to.x, y: to.y };
    if (!nav) return [goal];
    const outA = wayOutOf(nav, from), outB = wayOutOf(nav, to);
    const a = outA || from, b = outB || to;
    let mid = [];
    if (!(clear(nav, a, b) && (dist(a, b) < PATH.NEAR || !nav.segs.length))) {
      mid = search(nav, a, b);
      if (!mid) return [goal];
    }
    let pts = [{ x: from.x, y: from.y }].concat(outA ? [outA] : [], mid, outB ? [outB] : [], [goal]);
    pts = keepRight(nav, pts, o.keep == null ? PATH.KEEP : o.keep);
    return pts.slice(1).map(p => ({ x: p.x, y: p.y }));
  }
  // How long a way is, from where it starts.
  const length = (from, pts) => pts.reduce((s, p, i) => s + dist(i ? pts[i - 1] : from, p), 0);

  // ── Walking a way ────────────────────────────────────────────────────────
  // The point to walk at now. way: { pts, i }. Within TURN of a corner the
  // next stretch begins; the last point is walked right up to.
  function aim(way, x, y, turn = PATH.TURN) {
    while (way.i < way.pts.length - 1 && Math.hypot(way.pts[way.i].x - x, way.pts[way.i].y - y) <= turn) way.i++;
    return way.pts[way.i];
  }
  // The pace, 0 to 1: up from a standstill, and down over the last few
  // steps when the walk ends in standing (not at a door, not in a chase).
  // was: the pace last frame (0 or less: standing). left: px to the end.
  function pace(was, dt, left, settle, o = PATH) {
    const up = Math.min(1, (was > 0 ? was : o.START) + dt / o.EASE_IN * (1 - o.START));
    const down = settle && left < o.EASE_OUT ? Math.max(o.SLOW, left / o.EASE_OUT) : 1;
    return { up, now: Math.min(up, down) };
  }
  // The heading this frame: the old one brought round toward the point
  // aimed at. Near the point, or from a standstill, straight at it.
  function heading(old, x, y, to, dt, o = PATH) {
    const dx = to.x - x, dy = to.y - y, d = Math.hypot(dx, dy);
    if (!d) return old || { x: 0, y: 1 };
    const want = { x: dx / d, y: dy / d };
    if (!old || d <= o.STRAIGHT) return want;
    const was = Math.atan2(old.y, old.x);
    let turn = Math.atan2(want.y, want.x) - was;
    turn = ((turn + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    if (Math.abs(turn) > o.ABOUT * Math.PI / 180) return want;   // right about: at once, not in a loop
    const a = was + turn * (1 - Math.exp(-dt / o.HEAD_MS));
    return { x: Math.cos(a), y: Math.sin(a) };
  }
  // Which of the eight ways the figure faces. It keeps the way it faces
  // until the heading is clearly past the line between two.
  function facing(prev, hx, hy, o = PATH) {
    if (!hx && !hy) return prev || 's';
    const a = Math.atan2(hy, hx) * 180 / Math.PI;
    const i = DIRS.indexOf(prev);
    if (i >= 0) { let d = a - i * 45; d = ((d + 540) % 360) - 180; if (Math.abs(d) < 22.5 + o.HYST) return prev; }
    return DIRS[((Math.round(a / 45) % 8) + 8) % 8];
  }

  // Walking round whoever is in the way: with someone near and ahead, the
  // heading leans to the right, more the nearer and the more squarely ahead
  // they are. Two walkers meeting head on each lean to their own right and
  // pass. me: { x, y }; others: [{ x, y }] (someone exactly where I stand is
  // me). free(p): may one stand there? A lean that would step into a wall
  // or off the ground is not taken.
  function aside(hd, me, others, free, o = PATH) {
    let lean = 0;
    for (let i = 0; i < others.length; i++) {
      const dx = others[i].x - me.x, dy = others[i].y - me.y, d = Math.hypot(dx, dy);
      if (d >= o.ASIDE || d < 0.01) continue;
      const ahead = (dx * hd.x + dy * hd.y) / d;   // 1: dead ahead; 0: beside
      if (ahead <= 0.2) continue;
      lean = Math.max(lean, (1 - d / o.ASIDE) * ahead);
    }
    if (!lean) return hd;
    const k = lean * o.ASIDE_BY, x = hd.x - hd.y * k, y = hd.y + hd.x * k, n = Math.hypot(x, y);   // right of the heading: (-y, x)
    const to = { x: x / n, y: y / n };
    return free && !free({ x: me.x + to.x * 8, y: me.y + to.y * 8 }) ? hd : to;
  }

  global.KWPath = { PATH, DIRS, solidOf, crosses, build, clear, wayOutOf, search, keepRight, route, length, aim, pace, heading, facing, aside, _sig: sig, _onto: onto };
})(typeof window !== 'undefined' ? window : globalThis);
