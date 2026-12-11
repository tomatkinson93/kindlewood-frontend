'use strict';
// The way from one place to another (js/villager-path.js; docs/HOME_SCENE.md
// build step 40).
//   node verify/path_proofs.js
//   1. The map of a scene: what is solid, where a way may turn.
//   2. Ways: round the buildings, never through one.
//   3. Lanes: long trips follow them, on the right.
//   4. Doors, and goals inside a wall.
//   5. Walking a way: pace, heading, facing.
//   6. The lane that joins two rows runs between the buildings.
//   7. Wiring.
require('./_icons');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
const check = (name, ok, extra) => { console.log((ok ? '  ✔ ' : '  ✘ ') + name + (extra ? ' — ' + extra : '')); ok ? pass++ : fail++; };

const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, document: null };
e.window = e; vm.createContext(e);
vm.runInContext(read('js/villager-path.js'), e);
vm.runInContext(read('js/home-ground.js'), e);
const W = e.KWPath, G = e.KWGround, PATH = W.PATH;
const PJ = read('js/villager-path.js'), E = require('./_engine').source(), H = read('index.html');

// Two real layouts: the Town (two rows, the green at the lower left, the
// signpost at the lower right) and the Neighbourhood (sixteen houses).
const FIX = {"town":{"w":2600,"h":809,"builds":[[22,342,610,769],[113,459,111,453],[324,716,504,744],[589,920,133,453],[820,1208,480,744],[1048,1500,38,453],[1312,1704,417,744],[1548,1988,226,453],[1859,2145,439,744],[2070,2403,104,453],[2473,2572,642,752]],"doors":[["granary",286,449],["workshop",504,740],["tavern",751,449],["smithy",979,740],["guild_hall",1279,449],["market",1508,740],["neighbourhood",1753,446],["jeweller",1942,740],["library",2233,449]],"exits":[[2522,752]]},"neighbourhood":{"w":4900,"h":809,"builds":[[47,146,642,752],[1441,1660,260,469],[1684,1896,273,469],[1922,2138,261,469],[2161,2380,260,469],[2402,2618,261,469],[2644,2856,273,469],[2880,3099,260,469],[3122,3338,261,469],[1564,1776,548,744],[1802,2018,536,744],[2041,2260,535,744],[2284,2496,548,744],[2520,2739,535,744],[2762,2978,536,744],[3004,3216,548,744],[3240,3459,535,744]],"doors":[["house-13",1533,465],["house-9",1773,465],["house-5",2011,465],["house-1",2253,465],["house-2",2491,465],["house-6",2733,465],["house-10",2972,465],["house-14",3211,465],["house-15",1653,740],["house-11",1891,740],["house-7",2133,740],["house-3",2373,740],["house-4",2612,740],["house-8",2851,740],["house-12",3093,740],["house-16",3332,740]],"exits":[[97,752]]}};
function scene(name) {
  const f = FIX[name];
  const builds = f.builds.map(([l, r, t, b], i) => ({ l, r, t, b, ...(name === 'town' && i === 0 ? { flat: true } : {}) }));
  const doors = f.doors.map(([key, x, y]) => ({ key, x, y })), exits = f.exits.map(([x, y]) => ({ x, y }));
  const segs = G.planPaths({ doors, exits, h: f.h, blocks: builds });
  const ground = { l: f.w * 0.01, r: f.w * 0.99, t: f.h * 0.31, b: f.h * 0.97 };
  const nav = W.build({ w: f.w, h: f.h, ground, builds, walls: [], segs });
  return { f, builds, doors, exits, segs, ground, nav };
}
const T = scene('town'), N = scene('neighbourhood');
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const walls = s => s.builds.filter(b => !b.flat).map(b => W.solidOf(b));
const inWall = (s, p, in_ = 0) => walls(s).some(r => p.x > r.l + in_ && p.x < r.r - in_ && p.y > r.t + in_ && p.y < r.b - in_);
function seeded(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function openPoints(s, n, seed) {
  const r = seeded(seed), out = [];
  while (out.length < n) { const p = { x: s.ground.l + r() * (s.ground.r - s.ground.l), y: s.ground.t + r() * (s.ground.b - s.ground.t) }; if (s.nav.free(p)) out.push(p); }
  return out;
}

console.log('1. The map of a scene');
{
  const b = { l: 100, r: 300, t: 200, b: 500 }, so = W.solidOf(b);
  check('1a. a building stands on the lower 70% of its picture, less 8% at each side; its foot is its foot', so.b === 500 && Math.abs(so.t - 290) < 1e-9 && Math.abs(so.l - 116) < 1e-9 && Math.abs(so.r - 284) < 1e-9 && PATH.SOLID === 0.7 && PATH.SIDE === 0.08);
  check('1b. walkers keep 8 px from a wall: the map\'s boxes are the walls and that much more', T.nav.rects.length === 10 && T.nav.rects.every((r, i) => { const w = walls(T)[i]; return Math.abs(r.l - (w.l - 8)) < 1e-9 && Math.abs(r.b - (w.b + 8)) < 1e-9; }) && PATH.PAD === 8);
  check('1c. flat things (the village green) are ground, not walls', T.builds[0].flat && T.nav.free({ x: 180, y: 700 }) && !T.nav.free({ x: 1279, y: 400 }));
  check('1d. a way may turn at the corners of the boxes and at the ends of the lanes; no such point is in a wall or off the ground',
    T.nav.nodes.length > 30 && N.nav.nodes.length > 50 && [T, N].every(s => s.nav.nodes.every(p => s.nav.free(p))));
  check('1e. points that see each other are joined both ways; along a lane the join is cheaper (0.7)', T.nav.adj.every((list, i) => list.every(([j, c]) => T.nav.adj[j].some(([k, c2]) => k === i && c2 === c)))
    && T.nav.adj.some((list, i) => list.some(([j, c]) => Math.abs(c - dist(T.nav.nodes[i], T.nav.nodes[j]) * 0.7) < 1e-9 && c > 50)) && PATH.ROAD === 0.7);
  const again = scene('town');
  check('1f. the same ground gives the same map, and the same key; a moved building gives another key', again.nav.key === T.nav.key && again.nav.nodes.length === T.nav.nodes.length
    && W._sig({ w: 2600, h: 809, builds: T.builds.map((b, i) => (i === 3 ? { ...b, l: b.l + 40, r: b.r + 40 } : b)), walls: [], segs: T.segs }) !== W._sig({ w: 2600, h: 809, builds: T.builds, walls: [], segs: T.segs }));
  check('1g. a line through a box crosses it; a line along its side, or past it, does not', W.crosses({ l: 0, r: 10, t: 0, b: 10 }, -5, 5, 15, 5) && !W.crosses({ l: 0, r: 10, t: 0, b: 10 }, -5, 0, 15, 0)
    && !W.crosses({ l: 0, r: 10, t: 0, b: 10 }, -5, -5, 15, -5) && W.crosses({ l: 0, r: 10, t: 0, b: 10 }, 5, -5, 5, 15) && !W.crosses({ l: 0, r: 10, t: 0, b: 10 }, 10, -5, 10, 15) && W.crosses({ l: 0, r: 10, t: 0, b: 10 }, -1, -1, 11, 11));
  const well = W.build({ w: 600, h: 400, builds: [], walls: [{ l: 250, r: 350, t: 150, b: 250 }], segs: [] });
  check('1h. the well and the pond are walked round too', well.rects.length === 1 && W.route(well, { x: 100, y: 200 }, { x: 500, y: 200 }).length === 3);
}

console.log('2. Ways');
{
  let n = 0, bad = 0, ends = 0, straightOk = 0, straight = 0, longer = 0, worst = 0, ms = 0;
  for (const s of [T, N]) {
    const pts = s.doors.concat(openPoints(s, 30, 11));
    for (const a of pts) for (const b of pts) {
      if (a === b) continue;
      const t0 = process.hrtime.bigint();
      const r = W.route(s.nav, a, b);
      ms += Number(process.hrtime.bigint() - t0) / 1e6; n++;
      const full = [a].concat(r);
      if (dist(r[r.length - 1], b) < 1e-9) ends++;
      for (let i = 0; i + 1 < full.length; i++) if (!W.wayOutOf(s.nav, full[i]) && !W.wayOutOf(s.nav, full[i + 1]) && !W.clear(s.nav, full[i], full[i + 1])) { bad++; break; }
      if (r.length === 1) { straight++; if (W.clear(s.nav, a, b)) straightOk++; }
      const L = W.length(a, r), D = dist(a, b);
      if (D > 150) worst = Math.max(worst, L / D);
      if (L < D - 1e-6) longer++;
    }
  }
  check('2a. every way ends at the goal', ends === n, n + ' ways');
  check('2b. no stretch of any way passes through a wall (the step out of a door aside)', bad === 0, 'bad ' + bad);
  check('2c. a way is one straight stretch only when nothing stands between', straight > 50 && straightOk === straight, straight + ' straight');
  check('2d. no way is shorter than the straight line, and none is a wild detour', longer === 0 && worst < 4, 'longest ' + worst.toFixed(2) + ' times the straight line');
  check('2e. finding a way is quick', ms / n < 2, (ms / n).toFixed(3) + ' ms a way');
  const door = k => T.doors.find(d => d.key === k);
  const r = W.route(T.nav, door('tavern'), door('smithy'));
  check('2f. from the Tavern to the Smithy: out of the door, round the corner, in at the door', r.length >= 3 && r.slice(0, -1).every(p => !inWall(T, p, 1)) && dist(r[r.length - 1], door('smithy')) === 0);
  const boxed = W.build({ w: 600, h: 400, builds: [], walls: [{ l: 100, r: 500, t: 100, b: 140 }, { l: 100, r: 140, t: 100, b: 300 }, { l: 460, r: 500, t: 100, b: 300 }, { l: 100, r: 500, t: 260, b: 300 }], segs: [] });
  check('2g. somewhere walled in on every side: no way, so straight there, as before there were ways', W.search(boxed, { x: 50, y: 50 }, { x: 300, y: 200 }) === null && W.route(boxed, { x: 50, y: 50 }, { x: 300, y: 200 }).length === 1);
  check('2h. no map: straight there', W.route(null, { x: 0, y: 0 }, { x: 9, y: 9 }).length === 1);
}

console.log('3. Lanes');
{
  const lane = N.segs.filter(s => s.kind === 'lane').sort((a, b) => a.y1 - b.y1)[1];   // the front lane
  const a = N.doors.find(d => d.key === 'house-15'), b = N.doors.find(d => d.key === 'house-16');
  const east = W.route(N.nav, a, b), west = W.route(N.nav, b, a);
  const onLane = r => r.filter(p => Math.abs(p.y - lane.y1) <= PATH.KEEP + 0.01 && Math.abs(p.y - lane.y1) > 0.5);
  check('3a. a long trip along a row goes down to the lane and along it', onLane(east).length >= 2 && onLane(west).length >= 2 && W.length(a, east) < dist(a, b) + 120);
  check('3b. walkers keep right: going east they are below the middle of the lane, going west above it', onLane(east).every(p => p.y > lane.y1) && onLane(west).every(p => p.y < lane.y1) && PATH.KEEP === 6);
  check('3c. keep 0 walks the middle; the two ends of a way never move', W.route(N.nav, a, b, { keep: 0 }).some(p => Math.abs(p.y - lane.y1) < 1e-6) && dist(east[east.length - 1], b) === 0);
  const p = { x: 2000, y: lane.y1 + 12 }, q = { x: 2100, y: lane.y1 + 14 };
  check('3d. a short clear hop is walked straight, lane or no lane (under 140 px)', W.route(N.nav, p, q).length === 1 && PATH.NEAR === 140);
  const far1 = { x: 300, y: lane.y1 + 20 }, far2 = { x: 1500, y: lane.y1 + 18 };
  const r = W.route(N.nav, far1, far2);
  check('3e. a long way over open ground steps over to a lane nearby and back', r.length >= 3 && r.slice(0, -1).some(p => Math.abs(p.y - lane.y1) <= PATH.KEEP + 0.01) && W.length(far1, r) < dist(far1, far2) * 1.1);
  const bare = W.build({ w: N.f.w, h: N.f.h, ground: N.ground, builds: N.builds, walls: [], segs: [] });
  check('3f. with no lanes drawn the ways are simply the shortest', W.length(a, W.route(bare, a, b)) <= W.length(a, east) + 1e-6);
  const cut = W.keepRight(T.nav, [{ x: 0, y: 0 }, { x: 10, y: 0 }], 6);
  check('3g. a way of one stretch is left alone', cut.length === 2 && cut[1].x === 10 && cut[1].y === 0);
}

console.log('4. Doors, and goals inside a wall');
{
  const d = T.doors.find(x => x.key === 'guild_hall');
  const out = W.wayOutOf(T.nav, d);
  check('4a. a door is in its wall: the way out is straight down, a step clear of it', out && out.x === d.x && out.y > d.y && out.y - d.y < 30 && T.nav.free(out));
  const r = W.route(T.nav, d, { x: 1900, y: 500 });
  check('4b. so a way from a door starts straight out of it', Math.abs(r[0].x - d.x) < 1e-9 && r[0].y > d.y);
  const r2 = W.route(T.nav, { x: 1900, y: 500 }, d);
  check('4c. and a way to a door ends straight in at it', r2.length >= 2 && Math.abs(r2[r2.length - 2].x - d.x) < 1e-9 && dist(r2[r2.length - 1], d) === 0);
  const deep = { x: 1279, y: 300 }, o2 = W.wayOutOf(T.nav, deep);
  check('4d. anywhere else in a wall: the nearest way out on the ground', o2 && T.nav.free(o2) && W.wayOutOf(T.nav, { x: 1900, y: 500 }) === null);
  check('4e. the engine moves a goal out of a wall unless it is a door: nobody stands in a wall',
    /if \(!\(v\.goal && v\.goal\.door\)\) \{ const out = WAY\.wayOutOf\(N, \{ x: v\.tx, y: v\.ty \}\); if \(out\) \{ v\.tx = out\.x; v\.ty = out\.y; \} \}/.test(E));
}

console.log('5. Walking a way');
{
  // One walker at 60 frames a second, as the engine steps them.
  function walk(s, from, to, o = {}) {
    const speed = o.speed || 40, dt = 1000 / 60, settle = o.settle !== false;
    const v = { x: from.x, y: from.y, dir: 's', pace: 0, head: null }, way = { pts: W.route(s.nav, from, to), i: 0 };
    const log = [];
    for (let f = 0; f < 60 * 240; f++) {
      const aim = W.aim(way, v.x, v.y), left = dist(v, to);
      const pc = W.pace(v.pace, dt, way.i === way.pts.length - 1 ? left : Infinity, settle);
      v.pace = pc.up;
      const step = speed * dt / 1000 * pc.now;
      if (left <= step) { log.push({ x: to.x, y: to.y, step: left, dir: v.dir, pace: pc.now }); return { log, way, arrived: true, frames: f }; }
      const hd = W.heading(v.head, v.x, v.y, aim, dt), ad = dist(v, aim), st = ad <= PATH.STRAIGHT ? Math.min(step, ad) : step;
      const turn = v.head ? Math.acos(Math.max(-1, Math.min(1, hd.x * v.head.x + hd.y * v.head.y))) * 180 / Math.PI : 0;
      v.head = hd; v.x += hd.x * st; v.y += hd.y * st; v.dir = W.facing(v.dir, hd.x, hd.y);
      log.push({ x: v.x, y: v.y, step: st, dir: v.dir, pace: pc.now, turn });
    }
    return { log, way, arrived: false };
  }
  const door = (s, k) => s.doors.find(d => d.key === k);
  const trips = [[T, door(T, 'granary'), door(T, 'jeweller')], [T, door(T, 'library'), door(T, 'workshop')], [T, door(T, 'tavern'), door(T, 'smithy')], [N, door(N, 'house-13'), door(N, 'house-16')], [N, door(N, 'house-3'), door(N, 'house-5')], [T, { x: 150, y: 490 }, { x: 2400, y: 600 }]]
    .concat(openPoints(T, 12, 5).map((p, i, all) => [T, p, all[(i + 5) % all.length]]));
  const runs = trips.map(([s, a, b]) => ({ s, a, b, ...walk(s, a, b) }));
  check('5a. every walk arrives', runs.every(r => r.arrived));
  check('5b. nobody walks through a wall, corners cut or not (the doorway aside)', runs.every(r => r.log.every(p => !inWall(r.s, p, 1) || dist(p, r.a) < 40 || dist(p, r.b) < 40)));
  check('5c. the pace: slow from a standstill (about a third), full within 0.3 s, never more than full', runs.every(r => r.log[0].pace < 0.45 && r.log[20].pace > 0.99 && r.log.every(p => p.pace <= 1 + 1e-9)) && PATH.START === 0.35 && PATH.EASE_IN === 260);
  check('5d. and slow again over the last 22 px, to no less than 0.45', runs.every(r => { const l = r.log[r.log.length - 2]; return l.pace < 0.6 && l.pace >= 0.45 - 1e-9; }) && PATH.EASE_OUT === 22 && PATH.SLOW === 0.45);
  const dash = walk(T, { x: 150, y: 490 }, { x: 600, y: 520 }, { settle: false });
  check('5e. a walk that does not end in standing (a door, a chase, the way out) keeps its pace to the end', dash.log[dash.log.length - 2].pace > 0.99
    && /const settles = v => !\(v\.goal && v\.goal\.door\) && !v\.run && v\.state !== 'leave' && v\.state !== 'chase' && v\.state !== 'ahead';/.test(E));
  const maxTurn = Math.max(...runs.flatMap(r => r.log.map(p => p.turn || 0)).filter(t => t <= PATH.ABOUT));
  check('5f. the heading comes round over a few frames: no frame turns more than a sixth of a turn (right about aside)', maxTurn < 60 && maxTurn > 5, 'most in one frame ' + maxTurn.toFixed(1) + '°');
  const corners = runs.reduce((n, r) => n + r.way.pts.length - 1, 0), faces = runs.reduce((n, r) => n + r.log.filter((p, i) => i && p.dir !== r.log[i - 1].dir).length, 0);
  check('5g. the figure turns to face the way it goes, a few times a corner and no more', faces >= runs.length && faces <= corners * 3 + runs.length, faces + ' turns of the figure over ' + corners + ' corners');
  check('5h. the figure keeps its facing until the heading is clearly past the line between two', W.facing('e', Math.cos(25 * Math.PI / 180), Math.sin(25 * Math.PI / 180)) === 'e'
    && W.facing('e', Math.cos(35 * Math.PI / 180), Math.sin(35 * Math.PI / 180)) === 'se' && W.facing('se', Math.cos(20 * Math.PI / 180), Math.sin(20 * Math.PI / 180)) === 'se'
    && W.facing(null, 0, -1) === 'n' && W.facing('n', 0, 0) === 'n' && W.facing('w', -1, 0.01) === 'w' && W.facing('w', -1, -0.01) === 'w' && PATH.HYST === 9);
  check('5i. the eight ways are named as the pictures are', W.DIRS.join() === 'e,se,s,sw,w,nw,n,ne' && /\['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'\]/.test(read('js/villagers.js')));
  const about = W.heading({ x: 1, y: 0 }, 0, 0, { x: -100, y: 0 }, 16);
  const part = W.heading({ x: 1, y: 0 }, 0, 0, { x: 0, y: 100 }, 16);
  check('5j. turning right about (past 135°) is done at once; a quarter turn comes round bit by bit', about.x === -1 && about.y === 0 && part.x > 0.9 && part.y > 0.1 && part.y < 0.5 && Math.abs(Math.hypot(part.x, part.y) - 1) < 1e-9 && PATH.ABOUT === 135);
  const way = { pts: [{ x: 100, y: 0 }, { x: 100, y: 100 }], i: 0 };
  check('5k. within 10 px of a corner the next stretch begins; the last point is walked right up to', W.aim(way, 80, 0) === way.pts[0] && W.aim(way, 91, 0) === way.pts[1] && W.aim(way, 100, 99) === way.pts[1] && PATH.TURN === 10);
}

console.log('5x. Stepping aside');
{
  const east = { x: 1, y: 0 }, me = { x: 100, y: 100 };
  const lean = W.aside(east, me, [{ x: 115, y: 100 }]);
  check('5l. someone near and ahead: the heading leans to the right (south, going east)', lean.y > 0.2 && lean.x > 0.5 && Math.abs(Math.hypot(lean.x, lean.y) - 1) < 1e-9);
  check('5m. the nearer they are the more it leans; beyond 26 px, behind or beside, not at all', W.aside(east, me, [{ x: 106, y: 100 }]).y > lean.y
    && W.aside(east, me, [{ x: 127, y: 100 }]) === east && W.aside(east, me, [{ x: 85, y: 100 }]) === east && W.aside(east, me, [{ x: 100, y: 115 }]) === east && PATH.ASIDE === 26);
  check('5n. nobody about, or only oneself: straight on', W.aside(east, me, []) === east && W.aside(east, me, [me]) === east && W.aside(east, me, [{ x: 100, y: 100 }]) === east);
  check('5o. a lean into a wall or off the ground is not taken', W.aside(east, me, [{ x: 115, y: 100 }], () => false) === east && W.aside(east, me, [{ x: 115, y: 100 }], () => true) !== east);
  // Two walkers head on along one line pass each other without touching.
  const a = { x: 0, y: 0, hd: { x: 1, y: 0 }, to: { x: 200, y: 0 } }, b = { x: 200, y: 0, hd: { x: -1, y: 0 }, to: { x: 0, y: 0 } };
  let nearest = Infinity, arrived = 0;
  for (let f = 0; f < 60 * 12 && arrived < 2; f++) {
    arrived = 0;
    for (const [w, other] of [[a, b], [b, a]]) {
      const left = dist(w, w.to);
      if (left < 1) { arrived++; continue; }
      let hd = W.heading(w.hd, w.x, w.y, w.to, 1000 / 60);
      if (left > PATH.ASIDE_END) hd = W.aside(hd, w, [other]);
      w.hd = hd; w.x += hd.x * 40 / 60; w.y += hd.y * 40 / 60;
    }
    nearest = Math.min(nearest, dist(a, b));
  }
  check('5p. two walkers meeting head on each lean to their own right, pass, and both arrive', arrived === 2 && nearest > 8, 'nearest ' + nearest.toFixed(1) + ' px');
  check('5q. the engine: plain walks step aside, with everyone out of doors in view; not within 30 px of the goal; a chat, a child after a parent and a chase keep their line',
    /const STEPS_ASIDE = \{ walk: 1, towork: 1, tosite: 1, totend: 1, leave: 1 \};/.test(E) && /if \(S\.afoot && dist > WAY\.PATH\.ASIDE_END && STEPS_ASIDE\[v\.state\]\) hd = WAY\.aside\(hd, v, S\.afoot, S\.nav\.free\);/.test(E)
    && /S\.afoot = \[\.\.\.S\.vs\.values\(\)\]\.filter\(v => v\.state !== 'gone' && v\.state !== 'indoors'\);/.test(E) && PATH.ASIDE_END === 30);
}

console.log('6. The lane that joins two rows');
{
  const join = N.segs.find(s => s.kind === 'join'), old = G.planPaths({ doors: N.doors, exits: N.exits, h: N.f.h }).find(s => s.kind === 'join');
  const under = x => walls(N).some(r => x > r.l - 14 && x < r.r + 14 && r.b > join.y1 && r.t < join.y2);
  check('6a. it runs between two houses of the front row, not under one', join && !under(join.x1) && under(old.x1), 'at x ' + Math.round(join.x1) + ', was ' + Math.round(old.x1));
  check('6b. both lanes reach it', N.segs.filter(s => s.kind === 'lane').every(l => l.x1 <= join.x1 + 0.01 && l.x2 >= join.x1 - 0.01));
  const tj = T.segs.find(s => s.kind === 'join'), told = G.planPaths({ doors: T.doors, exits: T.exits, h: T.f.h }).find(s => s.kind === 'join');
  check('6c. where it was already clear it stays where it was', tj.x1 === told.x1);
  check('6d. the nearest gap is chosen; nothing in the way, no change', G.gapNear(150, 0, 100, [{ l: 0, r: 200, t: 0, b: 90 }, { l: 260, r: 460, t: 0, b: 90 }]) === 230 && G.gapNear(30, 0, 100, [{ l: 0, r: 200, t: 0, b: 90 }, { l: 260, r: 460, t: 0, b: 90 }]) < 0
    && G.gapNear(500, 0, 100, [{ l: 0, r: 200, t: 0, b: 90 }]) === 500 && G.gapNear(100, 0, 100, []) === 100 && G.gapNear(100, 0, 100, [{ l: 0, r: 200, t: 0, b: 90, flat: true }]) === 100);
  check('6e. so the lanes can all be walked: every drawn lane is clear of the walls', N.segs.concat(T.segs).filter(s => s.kind !== 'door' && s.kind !== 'exit').every(s => { const nav = N.segs.includes(s) ? N.nav : T.nav; return W.clear(nav, { x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }); }));
  check('6f. the scene hands the buildings to the lanes', /planPaths\(\{ doors, exits, h, blocks \}\)/.test(read('js/home-ground.js')));
}

console.log('7. Wiring');
{
  check('7a. the map is made when the scene is surveyed, and again only when the ground has changed', /S\.blocks\.push\(\.\.\.S\.propBlocks\);\n    mapGround\(\);/.test(E) && /if \(!S\.nav \|\| S\.nav\.key !== WAY\._sig\(o\)\) S\.nav = WAY\.build\(o\);/.test(E));
  check('7b. it holds the buildings\' boxes (the green is flat), the big things on the ground and the lanes', /builds: S\.builds \|\| \[\], walls: S\.walls \|\| \[\], segs: S\.segs \|\| \[\]/.test(E) && /\.\.\.\(flat \? \{ flat: true \} : \{\}\)/.test(E)
    && /S\.segs = \(g && g\.segs\) \|\| \[\];\n    S\.builds = S\.blocks\.slice\(\);/.test(E));
  check('7c. a new way when someone sets off, when the goal has moved 24 px, and when the ground has changed', /if \(!w \|\| w\.nav !== N\.key \|\| Math\.hypot\(w\.tx - v\.tx, w\.ty - v\.ty\) > WAY\.PATH\.REPLAN\)/.test(E)
    && /v\.state = 'walk'; v\.way = null;/.test(E) && PATH.REPLAN === 24);
  check('7d. walkers on a lane are spread a little: 3, 6 or 9 px right of its middle', /keep: WAY\.PATH\.KEEP \+ \(\(Number\(v\.id\) \|\| 0\) % 3 - 1\) \* 3/.test(E));
  check('7e. the step: the pace, then along the heading, then the facing', /const pc = WAY\.pace\(v\.pace \|\| 0, dt, v\.way\.i === v\.way\.pts\.length - 1 \? dist : Infinity, settles\(v\)\);/.test(E)
    && /let hd = WAY\.heading\(v\.head, v\.x, v\.y, aim, dt\);/.test(E) && /v\.dir = WAY\.facing\(v\.dir, hd\.x, hd\.y\);/.test(E));
  check('7f. someone who has stood a quarter of a second starts again from a standstill', /if \(now - \(v\.movedAt \|\| 0\) > 250\) \{ v\.pace = 0; v\.head = null; \}/.test(E));
  check('7g. without the file the old step still stands (straight, round the well and the pond)', /const WAY = global\.KWPath \|\| null;/.test(E) && /if \(!N\) return null;/.test(E) && /const to = stepRound\(v\.x, v\.y, v\.tx, v\.ty, stepPx, S\.walls \|\| \[\]\);/.test(E));
  check('7h. the file is loaded before the engine, and the proofs read it with the rest', H.indexOf('/js/villager-path.js') > 0 && H.indexOf('/js/villager-path.js') < H.indexOf('/js/villager-engine.js') && require('./_engine').PARTS.includes('js/villager-path.js'));
  check('7i. pure: no page, no clock, no chance', !/document|Date\.now|Math\.random|performance/.test(PJ.replace(/\/\/[^\n]*/g, '')));
  check('7j. no long dashes in the file', !/[—–]/.test(PJ.replace(/\/\/[^\n]*/g, '')));
  const t0 = process.hrtime.bigint(); scene('neighbourhood'); const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  check('7k. the map of the largest scene is made in a blink', ms < 60, ms.toFixed(1) + ' ms');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
