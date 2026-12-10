'use strict';
// ══════════════════════════════════════════════════════════════════════════
//  KWPlan: one plan a day for everyone in town (docs/HOME_SCENE.md, build
//  step 38). The Home scene (js/villager-engine.js) asks it where someone is
//  and what they are doing; the scene only acts the plan out.
//
//  A plan is a list of stretches that cover one day, from 09:00 (dawn) to
//  09:00 the next morning, on the game clock (UTC):
//    { from, to, kind, area, key, what, with, host }
//    kind   sleep   in bed at home (what: 'nap' by day)
//           home    up and about at home (what: breakfast, lunch, supper,
//                   host, evening, early, play)
//           work    at their workplace           break   resting beside it
//           watch   the night watch, at the post
//           meal    at the Tavern (what: lunch, supper, drink)
//           errand  at a building in town (what: lessons for children)
//           visit   in a friend's or a relative's house (host: whose)
//           out     out of doors (what: night, street)
//    area   the part of town: 'town', 'outskirts' or the Neighbourhood
//    key    the building, if any ('tavern', 'house-12', …)
//    with   who they are with
//
//  What shapes a day:
//    their job    the working day (js/villager-rules.js: routine), with a
//                 meal at the Tavern or an errand in some of the breaks;
//                 the tavernkeep works the evening, one guard in three
//                 keeps the night watch and sleeps by day
//    their needs  hungry: the meal is certain; tired: up later, to bed
//                 sooner, a nap; unhappy: more time at home, fewer visits;
//                 happy: out more
//    their bonds  partners spend most of their free time together; friends
//                 and relatives who live apart meet (a visit, a meal, a
//                 walk); a child goes where a parent with time for them goes
//    their traits a night worker keeps late hours, a wanderer is out more,
//                 a loyal one home more, a greedy one eats longer
//
//  Everything is seeded by the person (or the pair) and the day, so a reload
//  shows the same town, and a change to one person leaves the others' days
//  as they were. Pure: nothing here reads the page or keeps anything.
// ══════════════════════════════════════════════════════════════════════════
(function (global) {
  const R = global.KWRules;
  const HOOD = R.HOOD;
  const DAWN = 9, END = 33;   // a plan's hours: 09:00 to 09:00 the next morning (33)
  const PLAN = {
    WAKE: [9.0, 9.9], BED: [24.4, 25.6], CHILD_BED: [23.2, 24.0], ELDER_BED: [23.6, 24.6],
    BLOCK: [0.4, 1.2],                                      // one thing after another, each this long (hours)
    OUT: { dawn: 0.5, day: 0.6, dusk: 0.4, night: 0.1 },     // the share of free time spent out in Town
    MEET: { partners: 0.55, bonded: 0.55, close: 0.4, friends: 0.25, kin: 0.3 },   // the chance two meet on a day
    MEET_LEN: [0.6, 1.2], MEET_MIN: 0.7, MEETS: 2,                         // how long, and how many meetings one person has in a day
    TOGETHER: 0.7,                                          // partners: the share of their common free time spent together
    WALK: 0.3, WALK_LEN: [1.2, 2.6],                       // night walks: the share of grown-ups, and how long
    EARLY: 0.15,                                            // up before dawn
    LESSONS: 0.6,                                           // a child with no parent free: the share of days with lessons
    NAP: 1.2,
  };
  const SHOPS = ['market', 'library', 'hearth_shrine', 'smithy', 'workshop', 'jeweller'];   // where an errand goes
  const PLACES = ['tavern', 'granary'].concat(SHOPS);
  const GUARDS = { soldier: 1, archer: 1 };

  // A number from a few whole numbers, well mixed; and a random source from it.
  function hash(...n) {
    let h = 2166136261 >>> 0;
    for (const x of n) { h ^= (Number(x) | 0) + 0x9e3779b9 + (h << 6) + (h >>> 2); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  const rng = (...n) => { const r = R.seeded(hash(...n)); r(); r(); return r; };
  const lerp = ([a, b], t) => a + (b - a) * t;
  const has = (p, t) => !!(p.traits && p.traits.includes(t));
  const kid = p => p.age === 'child' || p.age === 'youth';
  const homeKey = p => (p.house != null ? 'house-' + p.house : null);

  // The plan's clock from the game clock: before 09:00 it is still yesterday's plan. Pure.
  function clockOf(c) {
    const hour = Number(c && c.hour) || 0, day = Number(c && c.day) || 0;
    return hour < DAWN ? { day: day - 1, h: hour + 24 } : { day, h: hour };
  }
  // The time of day at a plan hour (js/day-cycle.js: dawn 09–11, day 11–23, dusk 23–01, night 01–09). Pure.
  const phaseAt = h => (h < 11 ? 'dawn' : h < 23 ? 'day' : h < 25 ? 'dusk' : 'night');

  // Up before dawn on this day (so the night before ends early for them). Pure.
  const earlyOn = (p, day) => !kid(p) && rng(p.id, day, 7)() < PLAN.EARLY;

  // The working day. Pure. → { start, end, breaks, night } or null.
  function shiftOf(p, day, info) {
    if (!p.job) return null;
    const r = rng(p.id, day, 2);
    if (p.role === 'tavernkeep') {   // the evening is their trade
      const start = 14 + r(), end = 25 + r() * 0.5, at = start + (end - start) * (0.35 + r() * 0.2);
      return { start, end, breaks: [[at, at + 0.7 + r() * 0.3]] };
    }
    if (info.watch && info.watch.has(p.id)) {   // the night watch
      const start = 23 + r() * 0.4, at = 27 + r() * 2;
      return { start, end: END, breaks: [[at, at + 0.5]], night: true };
    }
    return R.routine(p.id, day);
  }
  // Which guards keep the night watch: every third, by id, so it is always the same ones. Pure.
  function nightWatch(people) {
    const g = people.filter(p => p.job && GUARDS[p.role]).map(p => p.id).sort((a, b) => a - b);
    return new Set(g.filter((_, i) => i % 3 === 2));
  }

  // A place in town for an errand at this hour: the Market around midday,
  // else any of the shops that stand. Pure.
  function errandPlace(h, r, info) {
    const open = SHOPS.filter(k => info.places[k]);
    if (!open.length) return null;
    const x = r();
    if (info.places.market && h >= 12 && h < 15.5 && x < 0.6) return { key: 'market', area: info.places.market };
    // (The Market, the Library and the Shrine count double: more go there than to a workshop.)
    const pool = open.concat(open.filter(k => k === 'market' || k === 'library' || k === 'hearth_shrine'));
    const key = pool[Math.floor(x * pool.length) % pool.length];
    return { key, area: info.places[key] };
  }

  // The day's frame for one person: when they wake and go to bed, their
  // working day with its breaks decided, a nap, a night walk. → their fixed
  // stretches, in order, with gaps where the day is their own. Pure.
  function frame(p, day, info) {
    const r = rng(p.id, day, 1);
    const young = kid(p), late = has(p, 'night_worker') && !young;
    let wake = lerp(PLAN.WAKE, r()), bed = lerp(young ? PLAN.CHILD_BED : p.age === 'elder' ? PLAN.ELDER_BED : PLAN.BED, r());
    if (p.age === 'elder') wake = DAWN + (wake - DAWN) * 0.4;   // the old are up first
    if (p.tired) { wake += 0.3; bed -= 0.5; }
    if (late) { wake += 1; bed += 1.6; }
    if (earlyOn(p, day)) wake = DAWN;
    const shift = shiftOf(p, day, info);
    const home = homeKey(p), fixed = [];
    const sleep = (a, b, what) => { if (b - a > 0.01) fixed.push({ from: a, to: b, kind: 'sleep', area: HOOD, key: home, ...(what ? { what } : {}) }); };
    if (shift && shift.night) { wake = 15.4 + r() * 1.2; bed = END; }
    else if (shift) { wake = Math.min(wake, shift.start - 0.3); bed = Math.max(bed, shift.end + 0.4); }
    wake = wake - DAWN < 0.05 ? DAWN : wake;   // no sliver of a lie-in
    sleep(DAWN, wake);
    if (shift) {
      const at = { area: p.job.area, key: p.job.key };
      // The morning before work is spent at home (the watch's "morning" is the afternoon: theirs to spend).
      // (A late start, the tavernkeep's: breakfast, and then the morning is theirs.)
      if (!shift.night && shift.start > wake) fixed.push({ from: wake, to: shift.start - wake <= 2 ? shift.start : wake + 0.6, kind: 'home', area: HOOD, key: home, what: 'breakfast' });
      let t = shift.start;
      const n = shift.breaks.length;
      shift.breaks.forEach(([a, b], i) => {
        if (a > t) fixed.push({ from: t, to: a, kind: shift.night ? 'watch' : 'work', ...at });
        fixed.push(breakOf(p, a, Math.min(b, shift.end), i, n, r, info, shift));
        t = Math.min(b, shift.end);
      });
      if (shift.end > t) fixed.push({ from: t, to: shift.end, kind: shift.night ? 'watch' : 'work', ...at });
    }
    // A nap in the afternoon: the old, and the tired with the day to themselves.
    if (!shift && (p.age === 'elder' || p.tired)) { const a = 14.6 + r() * 1.2; sleep(a, a + PLAN.NAP * (0.7 + r() * 0.5), 'nap'); }
    if (bed < END) {
      // A walk in the night: out for a while, in their own street or in Town, then to bed (or back to it).
      const walks = !young && p.age !== 'elder' && r() < (late ? 0.6 : PLAN.WALK + (p.glum ? 0.08 : 0));
      const len = lerp(PLAN.WALK_LEN, r()), from = bed + r() * Math.max(0, 31.6 - len - bed), town = r() < 0.45;
      // Up before dawn tomorrow: the last of the night is spent up at home.
      const up = earlyOn(p, day + 1) ? END - 0.25 - rng(p.id, day + 1, 8)() * 0.9 : END;
      if (walks && from + len < up - 0.3) {
        sleep(bed, from);
        fixed.push({ from: Math.max(bed, from), to: from + len, kind: 'out', area: town ? 'town' : HOOD, key: null, what: 'night' });
        sleep(from + len, up);
      } else sleep(bed, up);
      if (up < END) fixed.push({ from: up, to: END, kind: 'home', area: HOOD, key: home, what: 'early' });
    }
    return { p, wake, bed, shift, fixed };
  }
  // One break of the working day: the middle one is the meal (at the Tavern,
  // if it stands and the town has food), another is now and then an errand
  // in town, the rest are spent beside the workplace. Pure.
  function breakOf(p, a, b, i, n, r, info, shift) {
    const base = { from: a, to: b, kind: 'break', area: p.job.area, key: p.job.key };
    const mealRoll = r(), errandRoll = r(), pick = r();
    if (b - a < 0.5 || shift.night || p.role === 'tavernkeep') return base;
    if (i === Math.floor(n / 2)) {
      if (info.places.tavern && info.hungry === 'ok' && mealRoll < (p.hungry ? 0.9 : 0.55)) return { from: a, to: b, kind: 'meal', area: info.places.tavern, key: 'tavern', what: a < 16 ? 'lunch' : 'meal' };
      return base;
    }
    if (errandRoll < 0.2) { const e = errandPlace(a, () => pick, info); if (e) return { from: a, to: b, kind: 'errand', area: e.area, key: e.key }; }
    return base;
  }

  // The gaps in someone's fixed stretches between two hours. Pure.
  function gaps(fixed, a, b) {
    const out = [];
    let t = a;
    for (const s of fixed.slice().sort((x, y) => x.from - y.from)) {
      if (s.to <= t) continue;
      if (s.from >= b) break;
      if (s.from > t) out.push([t, Math.min(s.from, b)]);
      t = Math.max(t, s.to);
    }
    if (t < b) out.push([t, b]);
    return out.filter(([x, y]) => y - x > 0.01);
  }
  // The hours two people both have free. Pure.
  function common(ga, gb) {
    const out = [];
    for (const [a, b] of ga) for (const [c, d] of gb) { const x = Math.max(a, c), y = Math.min(b, d); if (y - x > 0.01) out.push([x, y]); }
    return out.sort((p, q) => p[0] - q[0]);
  }
  const put = (f, seg) => { f.fixed.push(seg); f.fixed.sort((x, y) => x.from - y.from); };
  const ate = (f, a, b) => f.fixed.some(s => (s.kind === 'meal' || (s.kind === 'home' && (s.what === 'lunch' || s.what === 'supper'))) && s.to > a && s.from < b);

  // Friends and relatives meet. `pairs`: [[a, b, state]] (state: friends,
  // close, bonded, partners or kin). Each pair has its own chance by how close
  // they are; an unhappy one of the two halves it. They meet when both are
  // free: one visits the other at home, or they eat at the Tavern, or they
  // walk in Town. At most MEETS meetings a day for anyone. Pure.
  function meetings(frames, pairs, day, info) {
    const count = new Map();
    const list = pairs.map(([a, b, state]) => [Math.min(a, b), Math.max(a, b), state]).filter(([a, b]) => a !== b && frames.has(a) && frames.has(b))
      .sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    const seen = new Set();
    for (const [a, b, state] of list) {
      const k = a + '_' + b;
      if (seen.has(k)) continue;
      seen.add(k);
      const A = frames.get(a), B = frames.get(b), r = rng(a, b, day, 3);
      const chance = (PLAN.MEET[state] || 0) * (A.p.glum || B.p.glum ? 0.5 : 1) * (has(A.p, 'charming') || has(B.p, 'charming') ? 1.3 : 1);
      const roll = r(), lenRoll = r(), atRoll = r(), howRoll = r(), hostRoll = r();
      if (kid(A.p) || kid(B.p) || roll >= chance) continue;
      if ((count.get(a) || 0) >= PLAN.MEETS || (count.get(b) || 0) >= PLAN.MEETS) continue;
      // (When both are free: any stretch of 40 minutes or more; a short one is a short meeting.)
      const free = common(gaps(A.fixed, A.wake + 0.5, A.bed - 0.4), gaps(B.fixed, B.wake + 0.5, B.bed - 0.4)).filter(([x, y]) => y - x >= PLAN.MEET_MIN && phaseAt(x) !== 'night');
      if (!free.length) continue;
      const [x, y] = free[Math.floor(atRoll * free.length) % free.length];
      const len = Math.min(lerp(PLAN.MEET_LEN, lenRoll), y - x - 0.1);
      const from = x + 0.05 + atRoll * Math.max(0, y - x - len - 0.1), to = from + len;
      const ph = phaseAt(from), tav = info.places.tavern && info.hungry === 'ok';
      const homes = [A, B].filter(f => f.p.house != null);
      // A different household: a visit. The same one (partners, family under one roof): out together.
      const apart = A.p.house !== B.p.house && homes.length;
      if (tav && howRoll < 0.3 && !ate(A, from - 1.5, to + 1.5) && !ate(B, from - 1.5, to + 1.5)) {
        const what = ph === 'dusk' ? 'supper' : from >= 12 && from < 16 ? 'lunch' : 'drink';
        put(A, { from, to, kind: 'meal', area: info.places.tavern, key: 'tavern', what, with: b });
        put(B, { from, to, kind: 'meal', area: info.places.tavern, key: 'tavern', what, with: a });
      } else if (apart && howRoll < 0.8) {
        const host = homes.length === 2 ? (hostRoll < 0.5 ? A : B) : homes[0], guest = host === A ? B : A;
        put(host, { from, to, kind: 'home', area: HOOD, key: homeKey(host.p), what: 'host', with: guest.p.id });
        put(guest, { from, to, kind: 'visit', area: HOOD, key: homeKey(host.p), host: host.p.id, with: host.p.id });
      } else {
        put(A, { from, to, kind: 'out', area: 'town', key: null, with: b });
        put(B, { from, to, kind: 'out', area: 'town', key: null, with: a });
      }
      count.set(a, (count.get(a) || 0) + 1); count.set(b, (count.get(b) || 0) + 1);
    }
  }

  // What someone does with a stretch of time that is their own, one thing
  // after another. `st`: { r, mix: the two of a couple (traits of both) }.
  // → stretches covering [a, b). Pure.
  function freeTime(p, a, b, r, info, f, mate) {
    const out = [], home = homeKey(p), young = kid(p);
    const push = s => { const l = out[out.length - 1]; if (l && l.kind === s.kind && l.key === s.key && l.area === s.area && l.what === s.what) l.to = s.to; else out.push(s); };
    const bias = (p.merry ? 0.08 : 0) - (p.glum ? 0.2 : 0) - (p.tired ? 0.15 : 0) + (has(p, 'wanderer') ? 0.15 : 0) - (has(p, 'loyal') ? 0.05 : 0) - (p.age === 'elder' ? 0.05 : 0);
    let t = a, first = true;
    while (t < b - 0.01) {
      let len = Math.min(b - t, lerp(PLAN.BLOCK, r()));
      if (b - t - len < 0.3) len = b - t;
      const ph = phaseAt(t), roll = r(), pick = r(), more = r();
      const to = t + len;
      const at = (kind, area, key, what) => push({ from: t, to, kind, area, key, ...(what ? { what } : {}), ...(mate != null ? { with: mate } : {}) });
      const fed = (x, y) => ate(f, x, y) || out.some(s => (s.kind === 'meal' || s.what === 'lunch' || s.what === 'supper') && s.to > x && s.from < y);
      const tav = info.places.tavern && info.hungry === 'ok';
      if (ph === 'night') at('home', HOOD, home, 'evening');                       // the last of the evening, before bed
      else if (first && !f.shift && t < 10.2 && a <= DAWN + 1) at('home', HOOD, home, 'breakfast');   // the day starts at home
      else if (!f.shift && t >= 12.3 && t < 15.5 && !fed(11.5, 16.5)) {              // the midday meal
        if (tav && roll < (p.hungry ? 0.75 : p.glum ? 0.3 : 0.5)) at('meal', info.places.tavern, 'tavern', 'lunch'); else at('home', HOOD, home, 'lunch');
      } else if (t >= 22.3 && t < 24.8 && !fed(21.5, 26) && !young) {                // supper
        if (tav && roll < (p.merry ? 0.6 : p.glum ? 0.25 : 0.45)) at('meal', info.places.tavern, 'tavern', 'supper'); else at('home', HOOD, home, 'supper');
      } else if (info.hungry !== 'ok' && info.places.granary && ph !== 'dusk' && roll < 0.25) at('errand', info.places.granary, 'granary', 'wait');   // short food: they wait at the granary
      else if (roll < PLAN.OUT[ph] + bias) {
        // Out in Town: a walk, an errand by day, a drink in the evening.
        const e = ph !== 'dusk' && pick < 0.3 ? errandPlace(t, () => more, info) : null;
        if (e) at('errand', e.area, e.key);
        else if (ph === 'dusk' && tav && !young && pick < 0.3) at('meal', info.places.tavern, 'tavern', 'drink');
        else at('out', 'town', null);
      } else if (pick < 0.2) at('out', HOOD, null, 'street');   // about their own street
      else at('home', HOOD, home);
      t = to; first = false;
    }
    return out;
  }

  // Everyone's plan for one day. `people`: [{ id, age: 'adult' | 'elder' |
  // 'youth' | 'child', role, job: { key, area } | null (a job whose building
  // stands; grown-ups only), house, partner, parents: [ids], hungry, tired,
  // glum, merry, traits: [ids] }]. `info`: { places: { key: area } (the
  // buildings that stand), hungry: 'ok' | 'low' | 'famine', bonds: [[a, b,
  // state]] }. → Map id → [stretch, …] covering 9 to 33. Pure.
  function town(day, people, info0) {
    const info = { places: {}, hungry: 'ok', bonds: [], ...(info0 || {}) };
    info.places = info.places || {}; info.bonds = info.bonds || []; info.hungry = info.hungry || 'ok';
    info.watch = nightWatch(people);
    const frames = new Map(people.map(p => [p.id, frame(p, day, info)]));
    const grown = people.filter(p => !kid(p));
    // Who meets whom: bonds, couples, and parents with grown children who live elsewhere.
    const pairs = (info.bonds || []).filter(b => PLAN.MEET[b[2]]).map(b => [Number(b[0]), Number(b[1]), b[2]]);
    for (const p of grown) {
      for (const q of p.parents || []) { const o = frames.get(q); if (o && o.p.house !== p.house) pairs.push([p.id, q, 'kin']); }
    }
    meetings(frames, pairs, day, info);
    // Couples: much of the time both have free is spent together.
    const done = new Set();
    for (const p of grown) {
      const q = p.partner != null ? frames.get(p.partner) : null;
      if (!q || kid(q.p) || done.has(p.id) || q.p.partner !== p.id) continue;
      done.add(p.id); done.add(q.p.id);
      const A = frames.get(Math.min(p.id, q.p.id)), B = frames.get(Math.max(p.id, q.p.id)), r = rng(A.p.id, B.p.id, day, 4);
      const both = { ...A.p, hungry: A.p.hungry || B.p.hungry, tired: A.p.tired || B.p.tired, glum: A.p.glum && B.p.glum, merry: A.p.merry || B.p.merry, age: A.p.age === 'elder' && B.p.age === 'elder' ? 'elder' : 'adult' };
      for (const [x, y] of common(gaps(A.fixed, A.wake + 0.4, A.bed - 0.4), gaps(B.fixed, B.wake + 0.4, B.bed - 0.4))) {
        const roll = r();
        if (y - x < 0.5 || roll >= PLAN.TOGETHER || A.p.house !== B.p.house) continue;
        const segs = freeTime(both, x, y, r, info, { fixed: A.fixed.concat(B.fixed), shift: A.shift || B.shift }, null);
        for (const s of segs) { put(A, { ...s, key: s.kind === 'home' ? homeKey(A.p) : s.key, with: B.p.id }); put(B, { ...s, key: s.kind === 'home' ? homeKey(B.p) : s.key, with: A.p.id }); }
      }
    }
    // The rest of each grown-up's day is their own.
    const plans = new Map();
    for (const p of grown) {
      const f = frames.get(p.id), r = rng(p.id, day, 5);
      for (const [x, y] of gaps(f.fixed, DAWN, END)) for (const s of freeTime(p, x, y, r, info, f, null)) put(f, s);
      plans.set(p.id, tidy(f.fixed, p));
    }
    // A child goes where a parent with time for them goes; with nobody free
    // they are at lessons (if the Library stands) or at home.
    for (const p of people.filter(kid)) plans.set(p.id, tidy(childDay(p, frames.get(p.id), plans, day, info), p));
    return plans;
  }
  function childDay(p, f, plans, day, info) {
    const home = homeKey(p), r = rng(p.id, day, 6), out = [];
    const folks = (p.parents || []).map(id => ({ id, plan: plans.get(id) })).filter(x => x.plan);
    if (r() < 0.5) folks.reverse();
    const lessons = info.places.library && r() < PLAN.LESSONS ? [11.3 + r() * 2, 0] : null;
    if (lessons) lessons[1] = lessons[0] + 1.4 + r() * 0.8;
    const marks = new Set([f.wake, f.bed]);
    for (const x of folks) for (const s of x.plan) { marks.add(s.from); marks.add(s.to); }
    if (lessons) { marks.add(lessons[0]); marks.add(lessons[1]); }
    const ts = [...marks].filter(t => t > f.wake && t < f.bed).sort((a, b) => a - b);
    const cuts = [f.wake].concat(ts, [f.bed]);
    if (f.wake > DAWN) out.push({ from: DAWN, to: f.wake, kind: 'sleep', area: HOOD, key: home });
    let minder = null;   // the parent they are with: the same one for as long as that parent is free
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1], mid = (a + b) / 2;
      if (b - a < 0.001) continue;
      let seg = null;
      for (const x of folks.slice().sort((p1, p2) => (p2.id === minder) - (p1.id === minder))) {
        const s = at(x.plan, mid);
        if (!s || s.kind === 'work' || s.kind === 'watch' || s.kind === 'break' || s.kind === 'sleep' || s.what === 'night') continue;
        const there = s.kind === 'home';
        seg = { from: a, to: b, kind: s.kind, area: s.area, key: there ? home : s.key, ...(s.what && s.what !== 'host' && s.what !== 'early' ? { what: s.what } : {}), ...(s.host != null ? { host: s.host } : {}), ...(there ? {} : { with: x.id }) };
        minder = x.id;
        break;
      }
      if (!seg && lessons && mid >= lessons[0] && mid < lessons[1]) seg = { from: a, to: b, kind: 'errand', area: info.places.library, key: 'library', what: 'lessons' };
      if (!seg) seg = { from: a, to: b, kind: 'home', area: HOOD, key: home, what: 'play' };
      // (A few minutes of something is not worth the walk: it goes to what came before.)
      const last = out[out.length - 1];
      if (b - a < 0.3 && last && last.kind !== 'sleep') last.to = b; else out.push(seg);
    }
    out.push({ from: f.bed, to: END, kind: 'sleep', area: HOOD, key: home });
    return out;
  }
  // In order, without gaps or overlaps, like stretches joined. Someone with no
  // home is about the Neighbourhood where others are at home. Pure.
  function tidy(segs, p) {
    const list = segs.filter(s => s.to - s.from > 0.001).sort((a, b) => a.from - b.from), out = [];
    let t = DAWN;
    const same = (a, b) => a.kind === b.kind && a.area === b.area && a.key === b.key && a.what === b.what && a.with === b.with && a.host === b.host;
    const add = s => { const l = out[out.length - 1]; if (l && same(l, s)) l.to = s.to; else out.push(s); };
    for (const s0 of list) {
      const s = { ...s0, from: Math.max(s0.from, t) };
      if (s.to - s.from <= 0.001) continue;
      if (s.from > t + 0.001) add({ from: t, to: s.from, kind: 'home', area: HOOD, key: homeKey(p) });
      add(s); t = s.to;
    }
    if (t < END - 0.001) add({ from: t, to: END, kind: 'sleep', area: HOOD, key: homeKey(p) });
    if (out.length) { out[0].from = DAWN; out[out.length - 1].to = END; }
    return out;
  }

  // The stretch someone is in at a plan hour; the one after it; and the next
  // that is something else to say (not the same thing in another place). Pure.
  function at(plan, h) {
    if (!plan || !plan.length) return null;
    for (const s of plan) if (h >= s.from && h < s.to) return s;
    return h >= END ? plan[plan.length - 1] : plan[0];
  }
  function next(plan, h) {
    const cur = at(plan, h);
    if (!cur) return null;
    const i = plan.indexOf(cur);
    for (let k = i + 1; k < plan.length; k++) if (plan[k].kind !== cur.kind || plan[k].key !== cur.key || plan[k].what !== cur.what) return plan[k];
    return null;
  }
  // Indoors for the whole stretch (the scene keeps them in), as against
  // coming and going. Pure.
  const SETTLED = { sleep: 1, visit: 1, meal: 1, watch: 0, work: 0, break: 0, out: 0, errand: 0, home: 0 };
  const settled = s => !!s && (!!SETTLED[s.kind] || (s.kind === 'home' && (s.what === 'breakfast' || s.what === 'lunch' || s.what === 'supper' || s.what === 'host')) || (s.kind === 'errand' && s.what === 'lessons'));
  const asleep = s => !!s && s.kind === 'sleep';
  // Out of doors by the plan (nothing to go into). Pure.
  const abroad = s => !!s && (s.kind === 'out' || s.kind === 'watch');

  // The same in words, with a picture. `o`: { name(key) → a building's name,
  // who(id) → a first name, line: what their outdoor work is called, child,
  // work: their own workplace }. Pure.
  function say(s, o = {}) {
    if (!s) return null;
    const the = k => 'the ' + ((o.name && o.name(k)) || 'building');
    const mate = s.with != null && o.who ? o.who(s.with) : null, withMate = mate ? ' with ' + mate : '';
    const host = s.host != null && o.who ? o.who(s.host) : null;
    switch (s.kind) {
      case 'sleep':
        if (!s.key) return { icon: 'moon', text: 'Asleep out of doors' };
        return s.what === 'nap' ? { icon: 'sleep', text: 'Having a nap at home' } : { icon: 'sleep', text: 'Asleep at home' };
      case 'home':
        if (!s.key) return { icon: 'nohome', text: 'About the Neighbourhood' };
        if (s.what === 'breakfast') return { icon: 'meal', text: 'Having breakfast at home' };
        if (s.what === 'lunch') return { icon: 'meal', text: 'Having lunch at home' };
        if (s.what === 'supper') return { icon: 'meal', text: 'Having supper at home' };
        if (s.what === 'host') return { icon: 'home', text: mate ? 'At home, with ' + mate + ' visiting' : 'At home, with a visitor' };
        if (s.what === 'early') return { icon: 'home', text: 'Up early at home' };
        if (s.what === 'play') return { icon: 'home', text: 'Playing at home' };
        return { icon: 'home', text: 'At home' + (o.child ? '' : withMate) };
      case 'work': return { icon: 'hammer', text: (o.line || 'Working') + ' at ' + the(s.key) };
      case 'break': return { icon: 'dots', text: 'On a break by ' + the(s.key) };
      case 'watch': return { icon: 'tower', text: 'On the night watch at ' + the(s.key) };
      case 'meal':
        if (s.what === 'drink') return o.child ? { icon: 'tankard', text: 'In the Tavern' + withMate } : { icon: 'tankard', text: 'Having a drink in the Tavern' + withMate };
        return { icon: 'meal', text: 'Having ' + (s.what && s.what !== 'meal' ? s.what : 'a meal') + ' in the Tavern' + withMate };
      case 'errand':
        if (s.what === 'lessons') return { icon: 'book', text: 'At lessons in ' + the(s.key) };
        if (s.what === 'wait') return { icon: 'basket', text: 'Waiting at ' + the(s.key) };
        if (s.key === 'market') return { icon: 'basket', text: 'Shopping at ' + the(s.key) + withMate };
        if (s.key === 'library') return { icon: 'book', text: 'Reading in ' + the(s.key) + withMate };
        return { icon: 'shop', text: 'Calling at ' + the(s.key) + withMate };
      case 'visit': return { icon: 'door', text: host ? 'Visiting ' + host + (mate && mate !== host ? withMate : '') : 'Visiting a friend' };
      default:
        if (s.what === 'night') return { icon: 'moon', text: s.area === 'town' ? 'Out for a night walk in Town' : 'Out for a night walk' };
        if (s.what === 'errand') return { icon: 'basket', text: 'On an errand in Town' };
        if (s.area === HOOD) return { icon: 'walk', text: s.key || s.what === 'street' ? 'Out in the Neighbourhood' + withMate : 'About the Neighbourhood' };
        return { icon: 'walk', text: (mate ? 'Out walking in Town' : 'Out in Town') + withMate };
    }
  }
  // Their day so far, one line for each thing done, the time first: what is
  // behind them told as done, what they are at now as it is. Pure.
  const hhmm = h => { const m = Math.round(h * 60); return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  function did(s, o, worked) {
    const the = k => 'the ' + ((o.name && o.name(k)) || 'building');
    const mate = s.with != null && o.who ? o.who(s.with) : null, withMate = mate ? ' with ' + mate : '';
    const host = s.host != null && o.who ? o.who(s.host) : null;
    switch (s.kind) {
      case 'sleep': return s.what === 'nap' ? 'Had a nap' : 'Went to bed';
      case 'home':
        if (s.what === 'breakfast' || s.what === 'lunch' || s.what === 'supper') return 'Had ' + s.what + ' at home';
        if (s.what === 'host') return mate ? mate + ' came to visit' : 'Had a visitor';
        if (s.what === 'early') return 'Got up early';
        if (s.what === 'play') return 'Played at home';
        return s.key ? 'Went home' : 'Was about the Neighbourhood';
      case 'work': return worked ? 'Back to work' : 'Went to work at ' + the(s.key);
      case 'break': return 'Took a break';
      case 'watch': return worked ? 'Back on watch' : 'Took up the night watch at ' + the(s.key);
      case 'meal': return s.what === 'drink' ? 'Had a drink in the Tavern' + withMate : 'Had ' + (s.what && s.what !== 'meal' ? s.what : 'a meal') + ' in the Tavern' + withMate;
      case 'errand': return s.what === 'lessons' ? 'Had lessons in ' + the(s.key) : s.what === 'wait' ? 'Waited at ' + the(s.key) : 'Called at ' + the(s.key) + withMate;
      case 'visit': return host ? 'Visited ' + host : 'Visited a friend';
      default: return s.what === 'night' ? 'Went for a night walk' : s.area === HOOD ? 'Was out in the Neighbourhood' : 'Went out in Town' + withMate;
    }
  }
  function log(plan, h, o = {}) {
    const out = [];
    let worked = false;
    (plan || []).forEach((s, i) => {
      if (s.from > h || (i === 0 && s.kind === 'sleep')) return;   // (still to come; or the night before)
      const now = h < s.to, t = say(s, o);
      out.push(hhmm(s.from) + '  ' + (now && t ? t.text : did(s, o, worked)));
      if (s.kind === 'work' || s.kind === 'watch') worked = true;
    });
    return out;
  }
  // "in a few minutes", "in about an hour", "in about 3 hours". Pure.
  function inWords(hours) {
    const m = Math.round(hours * 60);
    if (m < 8) return 'in a few minutes';
    if (m < 50) return 'in about ' + (m < 25 ? 'a quarter of an hour' : 'half an hour');
    const h = Math.round(hours);
    return 'in about ' + (h <= 1 ? 'an hour' : h + ' hours');
  }

  global.KWPlan = {
    PLAN, DAWN, END, SHOPS, PLACES, town, at, next, say, log, settled, asleep, abroad, clockOf, phaseAt, inWords,
    _hash: hash, _shiftOf: shiftOf, _nightWatch: nightWatch, _frame: frame, _gaps: gaps, _common: common, _tidy: tidy, _earlyOn: earlyOn,
  };
})(typeof window !== 'undefined' ? window : globalThis);
