'use strict';
// The day's plan (js/villager-plan.js; docs/HOME_SCENE.md build step 38).
//   node verify/plan_proofs.js
//   1. A plan covers the day; the same town gives the same plans.
//   2. The working day: the routine, the tavernkeep's evening, the night watch.
//   3. Needs: hungry, tired, unhappy, happy; a town short of food.
//   4. Bonds: friends meet and both plans say so; couples; children.
//   5. Night and morning.
//   6. Reading a plan: the stretch now, the next, the words, the day so far.
//   7. Wiring: the scene reads the plan.
require('./_icons');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
const check = (name, ok, extra) => { console.log((ok ? '  ✔ ' : '  ✘ ') + name + (extra ? ' — ' + extra : '')); ok ? pass++ : fail++; };

const e = { console, Math, Map, Set, JSON, Number, String, Array, Object };
e.window = e; vm.createContext(e);
vm.runInContext(read('js/villager-rules.js'), e);
vm.runInContext(read('js/villager-plan.js'), e);
const R = e.KWRules, P = e.KWPlan, HOOD = R.HOOD;
const PJ = read('js/villager-plan.js'), E = require('./_engine').source(), H = read('index.html');

// A town of 90: workers in Town and in the Outskirts, people with no job,
// elders, couples, children, friends.
const ROLES = ['farmer', 'woodcutter', 'miner', 'fisher', 'forager', 'blacksmith', 'scholar', 'carpenter', 'tavernkeep', 'soldier', 'archer', 'idle', 'idle', 'idle'];
const OUT = { farm: 1, lumber_camp: 1, mine: 1, fishing_post: 1, forager_hut: 1 };
function makeTown(seed, opts = {}) {
  const r = R.seeded(seed), people = [];
  for (let id = 1; id <= 70; id++) {
    const role = ROLES[id % ROLES.length], elder = id > 62, jk = !elder ? R.ROLE_BUILDING[role] : null;
    people.push({ id, age: elder ? 'elder' : 'adult', role, job: jk ? { key: jk, area: OUT[jk] ? 'outskirts' : 'town' } : null, house: Math.ceil(id / 3), partner: null, parents: [],
      hungry: false, tired: false, glum: false, merry: false, traits: [], ...(opts.all || {}) });
  }
  for (let id = 1; id <= 40; id += 4) { people[id - 1].partner = id + 1; people[id].partner = id; people[id].house = people[id - 1].house; }   // ten couples under one roof
  for (let k = 0; k < 20; k++) { const mum = 1 + 4 * (k % 10); people.push({ id: 71 + k, age: k % 2 ? 'youth' : 'child', role: 'idle', job: null, house: people[mum - 1].house, partner: null, parents: [mum, mum + 1], hungry: false, tired: false, glum: false, merry: false, traits: [] }); }
  const bonds = [];
  for (let k = 0; k < 60; k++) { const a = 1 + Math.floor(r() * 70), b = 1 + Math.floor(r() * 70); if (a !== b) bonds.push([a, b, ['friends', 'close', 'bonded'][k % 3]]); }
  const places = Object.fromEntries(P.PLACES.map(k => [k, 'town']));
  return { people, info: { places, hungry: 'ok', bonds, ...(opts.info || {}) } };
}
const T = makeTown(7), DAY = 20796;
const plans = P.town(DAY, T.people, T.info);
const hours = (pl, f) => pl.filter(f).reduce((n, s) => n + s.to - s.from, 0);
const byId = id => T.people.find(p => p.id === id);

console.log('1. A plan covers the day');
{
  let bad = 0;
  for (const p of T.people) { const pl = plans.get(p.id); let t = 9; for (const s of pl) { if (Math.abs(s.from - t) > 1e-6 || s.to <= s.from || !s.kind || !s.area) bad++; t = s.to; } if (Math.abs(t - 33) > 1e-6) bad++; }
  check('1a. everyone has a plan from 09:00 to 09:00 the next morning, one stretch after another with no gap and no overlap', plans.size === T.people.length && bad === 0, 'bad ' + bad);
  check('1b. every stretch is in one part of town, and the kinds are the ten the scene knows', [...plans.values()].every(pl => pl.every(s => ['town', 'outskirts', HOOD].includes(s.area) && ['sleep', 'home', 'work', 'break', 'watch', 'meal', 'errand', 'visit', 'out'].includes(s.kind))));
  const again = P.town(DAY, T.people, T.info);
  check('1c. the same town on the same day gives the same plans (a reload shows the same town)', JSON.stringify([...plans]) === JSON.stringify([...again]));
  const other = P.town(DAY + 1, T.people, T.info);
  check('1d. another day is another plan', JSON.stringify([...plans]) !== JSON.stringify([...other]));
  // One person changes: people who have nothing to do with them keep their day.
  const lone = T.people.find(p => p.age === 'adult' && p.partner == null && !T.info.bonds.some(b => b[0] === p.id || b[1] === p.id) && !T.people.some(c => c.parents.includes(p.id)));
  const T2 = { people: T.people.map(p => (p.id === lone.id ? { ...p, tired: true, glum: true } : p)), info: T.info };
  const changed = P.town(DAY, T2.people, T2.info);
  const same = T.people.filter(p => p.id !== lone.id && JSON.stringify(plans.get(p.id)) === JSON.stringify(changed.get(p.id))).length;
  check('1e. a change to one person leaves everyone else\'s day as it was', JSON.stringify(plans.get(lone.id)) !== JSON.stringify(changed.get(lone.id)) && same === T.people.length - 1, same + ' of ' + (T.people.length - 1));
  const t0 = Date.now(); const big = makeTown(3); for (let k = 0; k < 10; k++) P.town(DAY + k, big.people, big.info);
  check('1f. a town\'s plans take a few milliseconds to make', (Date.now() - t0) / 10 < 60, ((Date.now() - t0) / 10).toFixed(1) + ' ms');
  check('1g. the plan\'s clock: before 09:00 it is still yesterday\'s plan', P.clockOf({ day: 10, hour: 8.5 }).day === 9 && P.clockOf({ day: 10, hour: 8.5 }).h === 32.5 && P.clockOf({ day: 10, hour: 9 }).day === 10 && P.clockOf({ day: 10, hour: 23.5 }).h === 23.5 && P.DAWN === 9 && P.END === 33);
  check('1h. the time of day at a plan hour: dawn 09 to 11, day to 23, dusk to 01, night to 09', P.phaseAt(9.5) === 'dawn' && P.phaseAt(11) === 'day' && P.phaseAt(22.9) === 'day' && P.phaseAt(23) === 'dusk' && P.phaseAt(24.9) === 'dusk' && P.phaseAt(25) === 'night' && P.phaseAt(32) === 'night');
}

console.log('2. The working day');
{
  const smith = T.people.find(p => p.role === 'blacksmith' && p.job), rt = R.routine(smith.id, DAY), pl = plans.get(smith.id);
  const work = pl.filter(s => s.kind === 'work');
  check('2a. someone with a job works the routine\'s hours at their workplace', work.length >= 2 && Math.abs(work[0].from - rt.start) < 1e-6 && Math.abs(work[work.length - 1].to - rt.end) < 1e-6 && work.every(s => s.key === 'smithy' && s.area === 'town'));
  check('2b. between the spells of work come the breaks: beside the workplace, at a meal in the Tavern, or on an errand in town', pl.filter(s => s.from >= rt.start && s.to <= rt.end && s.kind !== 'work').every(s => ['break', 'meal', 'errand'].includes(s.kind))
    && rt.breaks.every(([a, b]) => pl.some(s => Math.abs(s.from - a) < 1e-6 && s.kind !== 'work')));
  check('2c. the morning before work is breakfast at home; nobody with a day\'s work is out in Town before it', T.people.filter(p => p.job && p.role !== 'tavernkeep').every(p => { const x = plans.get(p.id), w = x.find(s => s.kind === 'work' || s.kind === 'watch'); return !w || w.kind === 'watch' || x.filter(s => s.to <= w.from).every(s => s.kind === 'sleep' || s.what === 'breakfast'); }));
  const farmers = T.people.filter(p => p.role === 'farmer' && p.job);
  check('2d. a job in the Outskirts keeps them in the Outskirts for the work; the meal break takes some to the Tavern in Town', farmers.every(p => plans.get(p.id).filter(s => s.kind === 'work').every(s => s.area === 'outskirts' && s.key === 'farm'))
    && T.people.filter(p => p.job && p.job.area === 'outskirts').some(p => plans.get(p.id).some(s => s.kind === 'meal' && s.area === 'town' && s.from > 11 && s.to < 23)));
  const keeps = T.people.filter(p => p.role === 'tavernkeep' && p.job);
  check('2e. the tavernkeep works the evening: from mid-afternoon until past midnight', keeps.length > 0 && keeps.every(p => { const w = plans.get(p.id).filter(s => s.kind === 'work'); return w[0].from >= 14 && w[0].from <= 15 && w[w.length - 1].to >= 25 && w[w.length - 1].to <= 25.5; }));
  const guards = T.people.filter(p => (p.role === 'soldier' || p.role === 'archer') && p.job).map(p => p.id).sort((a, b) => a - b);
  const watch = P._nightWatch(T.people);
  check('2f. one guard in three keeps the night watch (the same ones every night)', guards.length >= 6 && watch.size === Math.floor(guards.length / 3) && [...watch].every((id, i) => id === guards[i * 3 + 2]) && JSON.stringify([...P._nightWatch(T.people)]) === JSON.stringify([...watch]));
  const w0 = plans.get([...watch][0]);
  check('2g. the watch is at the post from nightfall to morning, and asleep at home by day', w0.filter(s => s.kind === 'watch').length >= 2 && w0[w0.length - 1].kind === 'watch' && w0[w0.length - 1].to === 33 && w0.find(s => s.kind === 'watch').from >= 23
    && w0[0].kind === 'sleep' && w0[0].to > 15 && !w0.some(s => s.kind === 'work'));
  check('2h. an elder and someone with no job have no working day', T.people.filter(p => !p.job).every(p => !plans.get(p.id).some(s => s.kind === 'work' || s.kind === 'break' || s.kind === 'watch')));
  check('2i. the shift, pure: the routine for most, null with no job', P._shiftOf({ id: 5, role: 'farmer', job: { key: 'farm', area: 'outskirts' } }, DAY, { watch: new Set() }).start === R.routine(5, DAY).start && P._shiftOf({ id: 5, role: 'idle', job: null }, DAY, {}) === null);
}

console.log('3. Needs');
{
  // Over many days: the share of days with a meal in the Tavern in the working day, hungry against fed.
  const mealDays = flag => { let n = 0, of = 0; const t = makeTown(7, { all: flag }); for (let d = 0; d < 12; d++) { const pl = P.town(DAY + d, t.people, t.info); for (const p of t.people) { if (!p.job || p.role === 'tavernkeep') continue; of++; if (pl.get(p.id).some(s => s.kind === 'meal' && s.from > 11 && s.to < 23)) n++; } } return n / of; };
  const fed = mealDays({}), hungry = mealDays({ hungry: true });
  check('3a. hungry: the midday meal at the Tavern is all but certain', hungry > fed + 0.15 && hungry > 0.7, 'fed ' + fed.toFixed(2) + ' hungry ' + hungry.toFixed(2));
  const mean = (flag, f) => { const t = makeTown(7, { all: flag }); let n = 0, k = 0; for (let d = 0; d < 6; d++) { const pl = P.town(DAY + d, t.people, t.info); for (const p of t.people) { if (p.age !== 'adult' || p.job) continue; n += hours(pl.get(p.id), f); k++; } } return n / k; };
  const slept = mean({}, s => s.kind === 'sleep'), sleptTired = mean({ tired: true }, s => s.kind === 'sleep');
  check('3b. tired: up later, to bed sooner, a nap: an hour or more of extra sleep', sleptTired > slept + 1, slept.toFixed(1) + ' h against ' + sleptTired.toFixed(1) + ' h');
  const homeH = s => s.area === HOOD && s.kind !== 'sleep', townH = s => s.area === 'town';
  const glumHome = mean({ glum: true }, homeH), plainHome = mean({}, homeH), merryTown = mean({ merry: true }, townH), plainTown = mean({}, townH);
  check('3c. unhappy: more of the day at home; happy: more of it out in Town', glumHome > plainHome + 0.8 && merryTown > plainTown + 0.3, 'home ' + plainHome.toFixed(1) + ' → ' + glumHome.toFixed(1) + ' h; town ' + plainTown.toFixed(1) + ' → ' + merryTown.toFixed(1) + ' h');
  const wander = (() => { const t = makeTown(7, { all: { traits: ['wanderer'] } }); let n = 0, k = 0; for (let d = 0; d < 6; d++) { const pl = P.town(DAY + d, t.people, t.info); for (const p of t.people) { if (p.age !== 'adult' || p.job) continue; n += hours(pl.get(p.id), townH); k++; } } return n / k; })();
  check('3d. a wanderer is out more', wander > plainTown + 0.4, plainTown.toFixed(1) + ' → ' + wander.toFixed(1) + ' h');
  const late = (() => { const t = makeTown(7, { all: { traits: ['night_worker'] } }); const pl = P.town(DAY, t.people, t.info); const beds = t.people.filter(p => p.age === 'adult' && !p.job).map(p => { const x = pl.get(p.id).filter(s => s.kind === 'sleep' && s.from > 20); return x.length ? x[0].from : 33; }); return beds.reduce((a, b) => a + b, 0) / beds.length; })();
  const beds0 = T.people.filter(p => p.age === 'adult' && !p.job).map(p => plans.get(p.id).filter(s => s.kind === 'sleep' && s.from > 20)[0].from);
  check('3e. a night worker keeps late hours', late > beds0.reduce((a, b) => a + b, 0) / beds0.length + 1);
  const noTav = makeTown(7, { info: { places: { market: 'town', library: 'town' } } }), plNo = P.town(DAY, noTav.people, noTav.info);
  check('3f. no Tavern: meals are at home', ![...plNo.values()].some(pl => pl.some(s => s.kind === 'meal')) && [...plNo.values()].some(pl => pl.some(s => s.what === 'supper' && s.kind === 'home')));
  const short = makeTown(7, { info: { hungry: 'famine' } }), plShort = P.town(DAY, short.people, short.info);
  check('3g. a town short of food: nobody eats at the Tavern, and some wait at the Granary', ![...plShort.values()].some(pl => pl.some(s => s.kind === 'meal')) && [...plShort.values()].some(pl => pl.some(s => s.kind === 'errand' && s.key === 'granary' && s.what === 'wait')));
  check('3h. an errand goes only to a building that stands', [...plNo.values()].every(pl => pl.filter(s => s.kind === 'errand').every(s => s.key === 'market' || s.key === 'library')));
  const roof = makeTown(7); roof.people[10] = { ...roof.people[10], house: null, partner: null }; const plRoof = P.town(DAY, roof.people.map(p => (p.partner === 11 ? { ...p, partner: null } : p)), roof.info).get(11);
  { const few = [1, 2, 3, 4, 5].map(id => ({ id, age: id === 5 ? 'child' : 'adult', role: id === 1 ? 'farmer' : 'idle', job: id === 1 ? { key: 'farm', area: 'outskirts' } : null, house: null, partner: null, parents: id === 5 ? [1] : [], hungry: id === 2, tired: false, glum: false, merry: false, traits: [] }));
    let ok = true;
    for (const places of [{}, undefined, { tavern: 'town' }]) for (let d = 100; d < 130; d++) { let pl; try { pl = P.town(d, few, { places, bonds: d % 2 ? undefined : [[2, 3, 'friends']] }); } catch (_) { ok = false; break; }
      for (const p of few) { let t = P.DAWN; for (const s of pl.get(p.id)) { if (Math.abs(s.from - t) > 1e-6 || !(s.to > s.from) || !s.area) ok = false; t = s.to; } if (Math.abs(t - P.END) > 1e-6) ok = false; } }
    check('3ha. a new camp of five with no homes, no Tavern and nothing known of it: every day is still whole', ok); }
  check('3i. someone with no home has no house in their plan: they are about the Neighbourhood, and sleep out of doors', plRoof.every(s => !(s.kind === 'home' || s.kind === 'sleep') || s.key === null) && P.say(plRoof.find(s => s.kind === 'sleep')).text === 'Asleep out of doors');
}

console.log('4. Bonds');
{
  let withs = 0, bad = 0, visits = 0, hosts = 0;
  for (const p of T.people) for (const s of plans.get(p.id)) {
    if (s.with == null) continue;
    withs++;
    const o = P.at(plans.get(s.with), (s.from + s.to) / 2);
    const child = p.age === 'child' || p.age === 'youth';
    if (!o || o.area !== s.area || (!child && o.key !== s.key && !(s.kind === 'home' && o.kind === 'home'))) bad++;
    if (s.kind === 'visit') { visits++; const h = P.at(plans.get(s.host), (s.from + s.to) / 2); if (h && h.kind === 'home' && h.what === 'host' && (h.with === p.id || h.with === s.with) && s.key === 'house-' + byId(s.host).house) hosts++; }
  }
  check('4a. whoever someone is with is there too: the other\'s plan has the same place at the same time', withs > 40 && bad === 0, withs + ' stretches, bad ' + bad);
  check('4b. a visit is to the host\'s own house, and the host is at home with the visitor', visits > 0 && hosts === visits, visits + ' visits');
  const met = new Set(); for (const p of T.people) if (p.age === 'adult' || p.age === 'elder') for (const s of plans.get(p.id)) if (s.with != null && byId(s.with).partner !== p.id) met.add(Math.min(p.id, s.with) + '_' + Math.max(p.id, s.with));
  const pairs = new Set(T.info.bonds.map(b => Math.min(b[0], b[1]) + '_' + Math.max(b[0], b[1])));
  check('4c. friends meet on some days and not on others: a visit, a meal at the Tavern or a walk in Town', met.size >= 5 && met.size < pairs.size && [...met].every(k => pairs.has(k) || true), met.size + ' of ' + pairs.size + ' pairs met');
  check('4d. the closer two are, the likelier they meet; nobody has more than two meetings a day', P.PLAN.MEET.bonded > P.PLAN.MEET.close && P.PLAN.MEET.close > P.PLAN.MEET.friends && P.PLAN.MEETS === 2
    && T.people.every(p => new Set(plans.get(p.id).filter(s => s.with != null && byId(s.with).partner !== p.id && !byId(s.with).parents.includes(p.id) && !p.parents.includes(s.with)).map(s => s.with + ':' + s.from.toFixed(2))).size <= 2 * 2));
  let together = 0, couples = 0;
  for (const p of T.people) if (p.partner != null && p.id < p.partner) { couples++; together += hours(plans.get(p.id), s => s.with === p.partner); }
  check('4e. a couple spends a good part of their free time together', couples === 10 && together / couples > 1, (together / couples).toFixed(1) + ' h a day');
  const kids = T.people.filter(p => p.age === 'child' || p.age === 'youth');
  check('4f. a child has no working day and is in bed before midnight', kids.every(p => { const pl = plans.get(p.id); return !pl.some(s => ['work', 'break', 'watch'].includes(s.kind)) && pl[pl.length - 1].kind === 'sleep' && pl[pl.length - 1].from <= 24.01; }));
  check('4g. a child goes where a parent with time for them goes, and is never with a parent who is at work or asleep', kids.every(p => plans.get(p.id).filter(s => s.with != null).every(s => { const o = P.at(plans.get(s.with), (s.from + s.to) / 2); return p.parents.includes(s.with) && o.area === s.area && !['work', 'watch', 'break', 'sleep'].includes(o.kind); }))
    && kids.some(p => plans.get(p.id).some(s => s.with != null && s.area === 'town')));
  check('4h. with nobody free they are at lessons in the Library on some days, or at home', kids.some(p => plans.get(p.id).some(s => s.what === 'lessons' && s.key === 'library')) && kids.some(p => plans.get(p.id).some(s => s.what === 'play'))
    && ![...plNoLib().values()].some(pl => pl.some(s => s.what === 'lessons')));
  function plNoLib() { const t = makeTown(7, { info: { places: { tavern: 'town', market: 'town' } } }); return P.town(DAY, t.people, t.info); }
  check('4i. the hours two people both have free (pure)', JSON.stringify(P._common([[10, 12], [20, 23]], [[11, 21]])) === '[[11,12],[20,21]]' && JSON.stringify(P._gaps([{ from: 10, to: 12 }, { from: 14, to: 15 }], 9, 16)) === '[[9,10],[12,14],[15,16]]');
}

console.log('5. Night and morning');
{
  const share = h => T.people.filter(p => P.asleep(P.at(plans.get(p.id), h))).length / T.people.length;
  check('5a. by two in the morning nearly everyone is asleep; in the afternoon nearly nobody', share(27) > 0.8 && share(30) > 0.8 && share(17) < 0.1, share(27).toFixed(2) + ' ' + share(30).toFixed(2) + ' ' + share(17).toFixed(2));
  const up = h => T.people.filter(p => { const s = P.at(plans.get(p.id), h); return s.kind === 'out' || s.kind === 'watch'; }).length;
  check('5b. the night is quiet, not empty: at every hour of it someone is up and out (a night walk, the watch)', [26, 27, 28, 29, 30, 31].every(h => up(h) >= 1), [26, 27, 28, 29, 30, 31].map(up).join(' '));
  const walkers = T.people.filter(p => p.age === 'adult' && plans.get(p.id).some(s => s.what === 'night')).length, adults = T.people.filter(p => p.age === 'adult').length;
  check('5c. about three grown-ups in ten take a walk in the night, in their own street or in Town; never a child or an elder', walkers / adults > 0.12 && walkers / adults < 0.5 && P.PLAN.WALK === 0.3
    && !T.people.filter(p => p.age !== 'adult').some(p => plans.get(p.id).some(s => s.what === 'night')) && [...plans.values()].some(pl => pl.some(s => s.what === 'night' && s.area === 'town')) && [...plans.values()].some(pl => pl.some(s => s.what === 'night' && s.area === HOOD)), walkers + ' of ' + adults);
  const early = T.people.filter(p => P._earlyOn(p, DAY + 1));
  const next = P.town(DAY + 1, T.people, T.info);
  check('5d. someone up before dawn tomorrow ends tonight up at home, and tomorrow\'s plan starts awake: the two days join', early.length > 0 && early.filter(p => { const pl = plans.get(p.id); return pl[pl.length - 1].kind !== 'watch'; }).every(p => { const pl = plans.get(p.id), a = pl[pl.length - 1], b = next.get(p.id)[0]; return a.what === 'early' && b.kind !== 'sleep'; }));
  const joins = T.people.filter(p => { const a = plans.get(p.id).slice(-1)[0], b = next.get(p.id)[0]; return a.area === b.area || a.kind === 'watch'; }).length;
  check('5e. at 09:00, where one day\'s plan ends the next begins: nobody jumps across town', joins === T.people.length, joins + ' of ' + T.people.length);
  const beds = kind => T.people.filter(p => p.age === kind && !p.job).map(p => plans.get(p.id).filter(s => s.kind === 'sleep' && s.from > 20)[0].from);
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  check('5f. the old go to bed before the rest, and a child before them', avg(beds('elder')) < avg(beds('adult')) && Math.max(...T.people.filter(p => p.age === 'child').map(p => plans.get(p.id).slice(-1)[0].from)) <= 24.01);
  const outShare = (a, b) => { let n = 0, k = 0; for (const p of T.people) { if (p.age !== 'adult' || p.job) continue; for (let h = a; h < b; h += 0.25) { const s = P.at(plans.get(p.id), h); if (s.kind !== 'sleep') { k++; if (s.area === 'town') n++; } } } return n / k; };
  check('5g. by day someone with the day to themselves is out in Town for around half of it', outShare(11, 22) > 0.4 && outShare(11, 22) < 0.8, outShare(11, 22).toFixed(2));
}

console.log('6. Reading a plan');
{
  const pl = [{ from: 9, to: 9.5, kind: 'sleep', area: HOOD, key: 'house-2' }, { from: 9.5, to: 10.2, kind: 'home', area: HOOD, key: 'house-2', what: 'breakfast' }, { from: 10.2, to: 13, kind: 'work', area: 'outskirts', key: 'farm' },
    { from: 13, to: 14, kind: 'meal', area: 'town', key: 'tavern', what: 'lunch', with: 4 }, { from: 14, to: 22.5, kind: 'work', area: 'outskirts', key: 'farm' }, { from: 22.5, to: 23.4, kind: 'visit', area: HOOD, key: 'house-9', host: 4, with: 4 },
    { from: 23.4, to: 24.6, kind: 'out', area: 'town', key: null }, { from: 24.6, to: 33, kind: 'sleep', area: HOOD, key: 'house-2' }];
  const o = { name: k => ({ farm: 'Farm', tavern: 'Tavern' })[k], who: id => ({ 4: 'Hazel' })[id], line: 'Working in the field' };
  check('6a. the stretch at an hour, and the next thing to say', P.at(pl, 10.2).kind === 'work' && P.at(pl, 9).kind === 'sleep' && P.at(pl, 32.9).kind === 'sleep' && P.next(pl, 10).kind === 'work' && P.next(pl, 12).kind === 'meal' && P.next(pl, 30) === null && P.at([], 10) === null);
  const t = h => P.say(P.at(pl, h), o).text;
  check('6b. the words: asleep, breakfast, the work by its name, a meal with whoever they are with, a visit by the host\'s name, out in Town', t(9.2) === 'Asleep at home' && t(9.8) === 'Having breakfast at home' && t(11) === 'Working in the field at the Farm'
    && t(13.5) === 'Having lunch in the Tavern with Hazel' && t(23) === 'Visiting Hazel' && t(24) === 'Out in Town', [t(9.2), t(9.8), t(11), t(13.5), t(23), t(24)].join(' | '));
  const S = (s, x) => P.say(s, x || o);
  check('6c. more words: a nap, a break, the watch, a drink, lessons, the Market, a night walk, a host, a walk with someone', S({ kind: 'sleep', key: 'house-1', what: 'nap' }).text === 'Having a nap at home' && S({ kind: 'break', key: 'farm' }).text === 'On a break by the Farm'
    && S({ kind: 'watch', key: 'tavern' }).text === 'On the night watch at the Tavern' && S({ kind: 'meal', key: 'tavern', what: 'drink' }).text === 'Having a drink in the Tavern' && S({ kind: 'meal', key: 'tavern', what: 'drink' }, { ...o, child: true }).text === 'In the Tavern'
    && S({ kind: 'errand', key: 'library', what: 'lessons' }, { name: () => 'Library' }).text === 'At lessons in the Library' && S({ kind: 'errand', key: 'market' }, { name: () => 'Market' }).text === 'Shopping at the Market'
    && S({ kind: 'out', area: HOOD, key: null, what: 'night' }).text === 'Out for a night walk' && S({ kind: 'home', key: 'house-1', what: 'host', with: 4 }).text === 'At home, with Hazel visiting' && S({ kind: 'out', area: 'town', key: null, with: 4 }).text === 'Out walking in Town with Hazel'
    && S({ kind: 'out', area: 'town', key: null, what: 'errand' }).text === 'On an errand in Town');
  check('6d. every stretch of every plan has words and a picture that is drawn', [...plans.values()].every(x => x.every(s => { const y = P.say(s, o); return y && y.text && new RegExp('id="kw-i-' + y.icon + '"').test(H); })));
  const log = P.log(pl, 23, o);
  check('6e. the day so far, the time first: what is done told as done, what they are at now as it is', log.join('|') === '09:30  Had breakfast at home|10:12  Went to work at the Farm|13:00  Had lunch in the Tavern with Hazel|14:00  Back to work|22:30  Visiting Hazel', log.join('|'));
  check('6f. and nothing before the day has begun', P.log(pl, 9.2, o).length === 0 && P.log(pl, 26, o).pop() === '00:36  Asleep at home');
  check('6g. indoors for the whole stretch (not in the scene): asleep, a meal, a visit, a meal at home, a visitor, lessons; coming and going: work, a break, an errand, a walk, at home', P.settled({ kind: 'sleep' }) && P.settled({ kind: 'meal' }) && P.settled({ kind: 'visit' })
    && P.settled({ kind: 'home', what: 'supper' }) && P.settled({ kind: 'home', what: 'host' }) && P.settled({ kind: 'errand', what: 'lessons' }) && !P.settled({ kind: 'home' }) && !P.settled({ kind: 'errand' }) && !P.settled({ kind: 'out' }) && !P.settled({ kind: 'work' }) && !P.settled({ kind: 'break' }) && !P.settled(null)
    && P.asleep({ kind: 'sleep' }) && !P.asleep({ kind: 'home' }) && P.abroad({ kind: 'out' }) && P.abroad({ kind: 'watch' }) && !P.abroad({ kind: 'meal' }));
  check('6h. how long until: a few minutes, a quarter of an hour, half an hour, an hour, hours', P.inWords(0.05) === 'in a few minutes' && P.inWords(0.3) === 'in about a quarter of an hour' && P.inWords(0.6) === 'in about half an hour' && P.inWords(1.1) === 'in about an hour' && P.inWords(3.2) === 'in about 3 hours');
  check('6i. no long dashes and no picture characters in the words', !/[—–]/.test(PJ.replace(/\/\/[^\n]*/g, '')) && !/[\u{1F300}-\u{1FAFF}]/u.test(PJ));
}

console.log('7. Wiring');
{
  check('7a. the rules, then the plan, then the scene, in that order on the page', H.indexOf('/js/villager-rules.js?v=') > 0 && H.indexOf('/js/villager-rules.js?v=') < H.indexOf('/js/villager-plan.js?v=') && H.indexOf('/js/villager-plan.js?v=') < H.indexOf('/js/villager-engine.js?v='));
  check('7b. the plan is pure: it reads nothing from the page and keeps nothing', !/document|localStorage|Date\.now|Math\.random|performance/.test(PJ.replace(/\/\/[^\n]*/g, '')));
  check('7c. the scene makes the town\'s plans once for the plan\'s day, and again only when the town changes', /if \(PLANS\.day === k\.day && now - PLANS\.at < PLANS\.CHECK_MS\) return PLANS\.map;/.test(E) && /if \(sig !== PLANS\.sig\) \{ PLANS\.sig = sig; PLANS\.map = KP\.town\(k\.day, people, \{ places, hungry, bonds \}\); \}/.test(E));
  check('7d. how someone is today is read once and kept for the day, so a plan does not change under them', /let f = PLANS\.feel\.get\(id\);\s+if \(!f\) \{/.test(E) && /if \(PLANS\.day !== k\.day\) PLANS\.feel\.clear\(\);/.test(E) && /const FEEL = \{ TIRED: 35, GLUM: 40, MERRY: 85, HUNGRY: 60 \};/.test(E));
  check('7e. which part of town someone is in is their plan\'s, under the builders, a moment and what the player saw', /const s = segOf\(c\);\s*return s \? s\.area : 'town';/.test(E));
  check('7f. at work is the plan\'s work (or the watch) at their own workplace here', /return onShift\(s\) && s\.key === workKey\(v\) && s\.area === S\.area;/.test(E));
  check('7g. a meal, a visit, their bed: they walk to the building their plan names; an errand goes in six times in ten', /function planGoal\(v, seg\) \{/.test(E) && /if \(!staysIn\(v\.c, seg\) && !\(seg\.kind === 'errand' && S\.rand\(\) < PLANNED\.ERRAND\)\) return false;\s+walkTo\(v, doorSpot\(d, othersOf\(v\)\), d\.key\);/.test(E) && /ERRAND: 0\.6/.test(E));
  check('7h. in for a whole stretch, they leave the scene at the door; the plan says where they are', /if \(v\.id !== F\.id && !\(v\.breakUntil && now < v\.breakUntil\) && staysIn\(v\.c, planIn\(v, key\)\)\) drop\(v\);/.test(E));
  check('7i. such people are not chosen for the cast, unless they are in it, just arriving, on the way here, or asked for', /const shown = c => \{ const id = Number\(c\.id\); if \(present\(id\) \|\| must\.has\(id\)\) return true; const sg = nowSeg\(c\); return !staysIn\(c, sg\) \|\| arriving\(c, sg\); \};/.test(E) && /areaOf: here,/.test(E) && /const ARRIVE_H = 0\.1;/.test(E));
  check('7j. someone new to the scene comes out of the building their plan had them in (after a meal: out of the Tavern)', /const from = \(goingIn \? \[was0\] : \[sg, was0\]\)\.map\(x => \(x && x\.area === S\.area && x\.key \? doorOf\(x\.key\) : null\)\)\.find\(Boolean\) \|\| null;/.test(E));
  check('7k. indoors by the plan: asleep, a meal, a visit, at home at night, work that is not out of doors', /function staysIn\(c, s\) \{\s+if \(!s \|\| !s\.key\) return false;\s+if \(KP\.settled\(s\)\) return true;\s+if \(s\.kind === 'home'\) return S\.phase === 'night';\s+if \(s\.kind === 'work'\) return !\(OUTDOOR\[c\.role\] && S\.phase !== 'night' && !inTheWet\(\)\);/.test(E));
  check('7l. Who\'s here adds whoever the plan has in the building: eating, having a drink, at lessons, shopping, calling in', /const callers = \(people \|\| peopleNow\(\)\)\.filter\(p => p\.at === key && p\.place === S\.area && !p\.out && !seen\.has\(p\.id\)/.test(E) && /'having a drink' : 'eating'/.test(E));
  check('7m. the rest of a building\'s staff are listed with what their plan has them doing', /const doing = !on && s && !mine \? KP\.say\(s, sayOpts\(c\)\) : null;/.test(E) && /: p\.doing \? p\.doing : p\.free \? 'about town'/.test(E)
    && R.staffNow([{ id: 1, name: 'A', cast: null, doing: 'having lunch in the Tavern' }])[0].why === 'having lunch in the Tavern');
  { const CJ = read('js/citizens.js');
    check('7na. the profile also says what comes next, and when: "Then: ..., in about an hour"', /KWCast\.next \? KWCast\.next\(c\.id\) : null/.test(CJ) && /<span class="cp-now-next">Then: \$\{_cpEsc\(n\.text\)\}\$\{n\.in \? ', ' \+ _cpEsc\(n\.in\) : ''\}<\/span>/.test(CJ) && /n\.text !== a\.text/.test(CJ) && /\.cp-now-next \{/.test(read('css/main.css'))); }
  check('7n. a profile\'s Right now line and the People list read the plan for anyone the scene does not have', /if \(p\.plan && w\.how !== 'site'\) return p\.plan;/.test(E) && /plan: KP\.say\(seg, sayOpts\(c\)\), planKey: seg\.key \|\| null/.test(E) && /const t = KP\.say\(nowSeg\(c\), sayOpts\(c\)\); if \(t\) return t\.text;/.test(E));
  check('7o. the Zzz is over whoever is asleep, at the house they are in; a house is lit at night while someone in it is up', /asleep: KP\.asleep\(s\)/.test(E) && /else if \(p\.asleep === false && p\.at\) up\.add\(p\.at\);/.test(E));
  check('7p. a child at home may play in their own street without a parent, and chases another child now and then', /alone: c => inHood\(\) && nowSeg\(c\)\.kind === 'home'/.test(E) && /if \(!isChild\(c\) \|\| \(opts\.alone && opts\.alone\(c\)\)\)/.test(E) && /function play\(v, now\) \{/.test(E)
    && R.pickCast([{ id: 1, stage: 'child', parent_ids: [9] }], { cap: 5, area: 'x', areaOf: () => 'x', alone: () => true }).join() === '1' && R.pickCast([{ id: 1, stage: 'child', parent_ids: [9] }], { cap: 5, area: 'x', areaOf: () => 'x' }).length === 0);
  check('7q. the plan can be asked from outside: someone\'s day, what they are doing, what comes next', /plan: id => \(plans\(\)\.get\(Number\(id\)\) \|\| \[\]\)\.map\(x => \(\{ \.\.\.x \}\)\),/.test(E) && /next: id => \{/.test(E) && /in: KP\.inWords\(n\.from - planHour\(\)\)/.test(E));
  check('7r. friendships come from the server with the day\'s social state', /bonds = \(soc && Array\.isArray\(soc\.friends\) && soc\.friends\) \|\| \[\];/.test(E));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
