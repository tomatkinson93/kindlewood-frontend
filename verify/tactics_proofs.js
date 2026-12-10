// Proofs for the tactics battle prototype (docs/TACTICS.md):
// the rules in js/tactics-engine.js, and the screen's wiring in js/tactics.js.
//   node verify/tactics_proofs.js
'use strict';
const fs = require('fs');
const vm = require('vm');
require('./_icons');   // sandboxes get the icon helper, as every page does
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const E = require(path.join(ROOT, 'js', 'tactics-engine.js'));
let pass = 0, fail = 0;
const check = (name, ok, extra) => { console.log(`  ${ok ? '✔' : '✘'} ${name}${extra ? ' — ' + extra : ''}`); ok ? pass++ : fail++; };

// A flat 8 × 8 field and plain units, so each rule can be shown by itself.
const flat = (w = 8, h = 8) => ({ w, h, land: 'plains', tiles: Array.from({ length: w * h }, () => ({ h: 0, t: 'grass' })) });
const strike = (x = {}) => ({ key: 'strike', name: 'Strike', kind: 'attack', target: 'enemy', min: 1, max: 1, shape: 'single', dmg: 10, fx: {}, cooldown: 0, ...x });
const man = (id, x = {}) => ({ id, name: id, cls: 'guard', icon: '🛡️', maxHp: 50, armour: 0, agility: 10, move: 3, jump: 1, abilities: [strike()], ...x });
const battle = (party, enemies, map) => E.createBattle({ seed: 5, map: map || flat(), party, enemies });
const put = (st, id, x, y, face) => { const u = E.unit(st, id); u.x = x; u.y = y; if (face) u.face = face; return u; };

console.log('1. The map');
{
  const lands = Object.keys(E.LANDS);
  let bad = 0, steep = 0, startsBlocked = 0;
  for (const land of lands) for (let seed = 1; seed <= 150; seed++) {
    const m = E.makeMap(seed, land);
    if (!E.connected(m)) bad++;
    for (const [x, y] of E.starts(m.w, m.h).player.concat(E.starts(m.w, m.h).enemy)) if (x >= 0 && x < m.w && !E.passable(E.tileAt(m, x, y))) startsBlocked++;
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w - 1; x++) { const a = E.tileAt(m, x, y), b = E.tileAt(m, x + 1, y); if (E.passable(a) && E.passable(b) && Math.abs(a.h - b.h) > 1) steep++; }
  }
  check('1a. seven lands; on 1,050 maps the two sides can always walk to each other', lands.length === 7 && bad === 0, `${bad} cut off`);
  check('1b. nobody starts on water, a tree or a rock', startsBlocked === 0);
  check('1c. every slope can be walked: neighbouring ground never differs by more than one level', steep === 0, `${steep} cliffs`);
  check('1d. the same seed and land give the same map', JSON.stringify(E.makeMap(77, 'hills')) === JSON.stringify(E.makeMap(77, 'hills')) && JSON.stringify(E.makeMap(77, 'hills')) !== JSON.stringify(E.makeMap(78, 'hills')));
  const hilly = E.makeMap(3, 'mountain'), wet = E.makeMap(3, 'river');
  check('1e. mountains have height; a river has water with a way across', Math.max(...hilly.tiles.map(t => t.h)) >= 2 && wet.tiles.some(t => t.t === 'water') && E.connected(wet));
}

console.log('2. Turns and moving');
{
  let st = battle([man('a', { agility: 12 }), man('b', { agility: 6 })], [man('x', { agility: 9 })]);
  check('2a. the quickest goes first; the party first on a tie', st.order.join() === 'a,x,b' && E.current(st).id === 'a' && battle([man('a')], [man('x')]).order.join() === 'a,x');
  const a = E.current(st), R = E.reach(st, a);
  const far = [...R.values()].map(n => n.cost);
  check('2b. a unit walks up to its Move in steps, no diagonals', Math.max(...far) === 3 && R.has(`${a.x},${a.y - 3}`) && !R.has(`${a.x},${a.y - 4}`) && R.get(`${a.x + 1},${a.y - 1}`).cost === 2);
  const ev = E.move(st, a.x, a.y - 2);
  check('2c. moving walks a path and turns the unit the way it went', ev && ev[0].type === 'move' && ev[0].path.length === 3 && a.face === 'n' && st.turn.moved);
  // Two of its three steps are walked: one is left, and it may be walked now or after acting.
  const Rleft = E.reach(st, a);
  check('2d. a unit walks as far as its steps allow, in as many goes as it likes: one step is left, and no more', E.movesLeft(st) === 1 && Math.max(...[...Rleft.values()].map(n => n.cost)) === 1 && E.move(st, a.x, a.y - 2) === null
    && !!E.move(st, a.x, a.y - 1) && a.y === 3 && E.movesLeft(st) === 0 && E.move(st, a.x, a.y - 1) === null);
  check('2e. each walk can be taken back, the last first, until the unit does something else', E.canUndo(st) && E.undoMove(st) === true && a.y === 4 && E.movesLeft(st) === 1 && st.turn.moved && E.undoMove(st) === true && !st.turn.moved && a.y === 6 && E.movesLeft(st) === 3
    && E.undoMove(st) === false && !E.canUndo(st));
  // Height, obstacles, friends and foes.
  const m = flat(); m.tiles[5 * 8 + 3] = { h: 2, t: 'grass' }; m.tiles[5 * 8 + 4] = { h: 0, t: 'water' }; m.tiles[6 * 8 + 2] = { h: 1, t: 'grass' };
  st = battle([man('a'), man('b')], [man('x')], m);
  put(st, 'a', 3, 6); put(st, 'b', 4, 6); put(st, 'x', 3, 7);
  const R2 = E.reach(st, E.unit(st, 'a'));
  check('2f. a step climbs one level, not two; water, trees and rocks cannot be entered', R2.has('2,6') && !R2.has('3,5') && !R2.has('4,5'));
  check('2g. a unit may pass a friend but not stop there, and cannot pass a foe', R2.get('4,6').stop === false && R2.has('5,6') && !R2.has('3,7'));
  E.unit(st, 'a').st.slow = 2;
  check('2h. a slowed unit walks one step less', E.moveOf(E.unit(st, 'a')) === 2);
  // Facing at the end of a turn.
  st = battle([man('a', { agility: 12 })], [man('x', { agility: 5 })]);
  put(st, 'a', 3, 6, 'n'); put(st, 'x', 6, 6, 's');
  check('2i. left to itself a unit ends its turn watching the nearest foe', E.facingFor(st, E.unit(st, 'a')) === 'e' && (E.endTurn(st), E.unit(st, 'a').face === 'e'));
  E.endTurn(st);
  const turned = E.endTurn(st, 'w');
  check('2j. …or the way its player chooses', E.unit(st, 'a').face === 'w' && turned.some(e => e.type === 'face' && e.face === 'w') && (E.endTurn(st), E.endTurn(st, 'sideways'), E.unit(st, 'a').face === 'e'));
}

console.log('3. Reach, facing and height');
{
  const bow = strike({ key: 'bow', min: 2, max: 4 });
  let st = battle([man('a', { abilities: [strike(), bow] })], [man('x', { agility: 1 })]);
  const a = put(st, 'a', 3, 6), x = put(st, 'x', 3, 5, 's');
  const tiles = ab => E.targetTiles(st, a, E.ability(a, ab)).map(t => t.x + ',' + t.y).join(' ');
  check('3a. a melee blow reaches the next tile; a bow cannot shoot the tile beside it', tiles('strike') === '3,5' && tiles('bow') === '');
  put(st, 'x', 3, 2, 's');
  check('3b. a bow reaches four tiles on the flat', tiles('bow') === '3,2' && (put(st, 'x', 3, 1), tiles('bow') === ''));
  st.map.tiles[6 * 8 + 3].h = 1;
  check('3c. …and one further for each level it stands above its target', tiles('bow') === '3,1');
  const hi = E.forecast(st, a, E.ability(a, 'bow'), 3, 1)[0];
  check('3d. a hit from higher ground does 15% more', hi.high === true && hi.dmg === 12, `${hi.dmg}`);
  st.map.tiles[6 * 8 + 3].h = 0;
  // Facing: x at 3,5 looks south (towards y+).
  put(st, 'x', 3, 5, 's');
  const from = (ax, ay) => E.hitOf(st, a, strike(), x, 1, { x: ax, y: ay });
  check('3e. a hit from the front does its number, from the side a quarter more, from behind half as much again',
    from(3, 6).side === 'front' && from(3, 6).dmg === 10 && from(2, 5).side === 'side' && from(2, 5).dmg === 13 && from(3, 4).side === 'back' && from(3, 4).dmg === 15);
  put(st, 'a', 3, 6); put(st, 'x', 3, 5, 'n');
  const ev = E.use(st, 'strike', 3, 5);
  check('3f. the hit lands: health drops, the screen is told from which side', ev.some(e => e.type === 'hit' && e.side === 'back' && e.dmg === 15) && x.hp === 35 && st.turn.acted);
  check('3g. one action a turn', E.use(st, 'strike', 3, 5) === null);
  st.map.tiles[5 * 8 + 3].h = 2;
  check('3h. a melee blow cannot reach two levels up', E.targetTiles(st, a, strike()).length === 0);
}

console.log('4. Block, lasting effects, cooldowns');
{
  const guard = { key: 'guard', name: 'Guard', kind: 'block', target: 'self', min: 0, max: 0, shape: 'single', block: 8, fx: {}, cooldown: 1 };
  const curse = strike({ key: 'curse', dmg: 0, kind: 'debuff', fx: { weak: 3, vulnerable: 2 }, cooldown: 2 });
  let st = battle([man('a', { agility: 12, abilities: [strike(), guard, curse], armour: 4 })], [man('x', { agility: 5 })]);
  const a = put(st, 'a', 3, 6, 'n'), x = put(st, 'x', 3, 5, 's');
  E.use(st, 'guard');
  check('4a. block is gained on oneself', a.block === 8);
  E.endTurn(st);                                    // x's turn
  const h = E.forecast(st, x, E.ability(x, 'strike'), 3, 6)[0];
  check('4b. armour turns half its class, then block soaks the rest', h.armoured === 2 && h.blocked === 8 && h.dmg === 0, JSON.stringify(h));
  E.use(st, 'strike', 3, 6);
  check('4c. a soaked hit uses the block up', a.block === 0 && a.hp === 50);
  E.endTurn(st);                                    // a again
  check('4d. block is gone at the start of the bearer\'s next turn, and a cooldown of 1 skips one turn', a.block === 0 && E.canUse(st, a, E.ability(a, 'guard')).why === 'cooldown');
  E.use(st, 'curse', 3, 5);
  check('4e. weak and vulnerable are laid on', x.st.weak === 3 && x.st.vulnerable === 2);
  check('4f. a vulnerable target takes that much more; a weak attacker deals that much less', E.hitOf(st, a, strike(), x, 1).dmg === 12 && E.hitOf(st, x, strike(), a, 1).dmg + E.hitOf(st, x, strike(), a, 1).armoured === 7);
  E.endTurn(st);                                    // x: both drop by one as its turn starts
  check('4g. both wear off by one at the start of the bearer\'s turn', x.st.weak === 2 && x.st.vulnerable === 1);
  E.endTurn(st); E.endTurn(st); E.endTurn(st);      // a, x, a
  check('4h. a cooldown of 2 is ready again two turns later', E.canUse(st, a, E.ability(a, 'curse')).ok === false && (E.endTurn(st), E.endTurn(st), E.canUse(st, a, E.ability(a, 'curse')).ok === true));
  // Stun and poison.
  st = battle([man('a', { agility: 12 })], [man('x', { agility: 5 })]);
  E.unit(st, 'x').st.stun = 1; E.unit(st, 'x').st.poison = 3;
  const ev = E.endTurn(st);
  check('4i. poison bites at the start of the turn and wanes; a stunned unit loses the turn', ev.some(e => e.type === 'poison' && e.amount === 3) && ev.some(e => e.type === 'skip') && E.unit(st, 'x').hp === 47 && E.unit(st, 'x').st.poison === 2 && E.current(st).id === 'a');
}

console.log('5. Shapes, pushing, uses');
{
  const burst = strike({ key: 'burst', min: 1, max: 4, shape: 'burst', radius: 1 });
  const line = strike({ key: 'line', min: 1, max: 5, shape: 'line', falloff: 0.6 });
  const shove = strike({ key: 'shove', fx: { push: 1 } });
  const part = strike({ key: 'part', min: 1, max: 3, fx: { step: 1 } });
  const cheer = { key: 'cheer', name: 'Cheer', kind: 'block', target: 'ally_or_self', min: 0, max: 0, shape: 'around', radius: 2, block: 4, fx: {} };
  const heal = { key: 'heal', name: 'Heal', kind: 'heal', target: 'ally_or_self', min: 0, max: 3, shape: 'single', heal: 9, fx: {}, uses: 1 };
  let st = battle([man('a', { agility: 12, abilities: [burst, line, shove, part, cheer, heal] }), man('b', { agility: 11 })], [man('x'), man('y'), man('z')]);
  const a = put(st, 'a', 3, 6, 'n'); put(st, 'b', 4, 6); put(st, 'x', 3, 4, 's'); put(st, 'y', 3, 3, 's'); put(st, 'z', 4, 4, 's');
  const names = (k, x, y) => E.touched(st, a, E.ability(a, k), x, y).map(h => h.u.id + (h.mult < 1 ? '×' + h.mult.toFixed(2) : '')).join(' ');
  check('5a. a burst hits the tile and those beside it, foes only', names('burst', 3, 4) === 'x y z' && names('burst', 4, 5) === 'z');
  check('5b. a line runs down a row from the unit, each hit weaker; never off the row', names('line', 3, 5) === 'x y×0.60' && names('line', 4, 4) === '');
  check('5c. "around" touches every friend near the user, the user too', names('cheer', 3, 6) === 'a b');
  put(st, 'x', 3, 5, 's');
  let ev = E.use(st, 'shove', 3, 5);
  check('5d. a shove pushes the target one tile straight back', ev.some(e => e.type === 'push') && E.unit(st, 'x').y === 4);
  E.endTurn(st); E.endTurn(st); while (E.current(st).id !== 'a') E.endTurn(st);
  put(st, 'x', 3, 5, 's'); put(st, 'y', 3, 4, 's');
  ev = E.use(st, 'shove', 3, 5);
  check('5e. …but not into someone standing behind', !ev.some(e => e.type === 'push') && E.unit(st, 'x').y === 5);
  while (E.current(st).id !== 'a' || st.turn.acted) E.endTurn(st);
  ev = E.use(st, 'part', 3, 5);
  check('5f. a parting shot steps the shooter one tile back', ev.some(e => e.type === 'push' && e.step) && a.y === 7);
  while (E.current(st).id !== 'a' || st.turn.acted) E.endTurn(st);
  a.hp = 30;
  E.use(st, 'heal', a.x, a.y);
  check('5g. healing mends up to full health and no further; an ability with one use is then spent', a.hp === 39 && E.canUse(st, a, E.ability(a, 'heal')).why === 'spent');
}

console.log('6. A whole battle');
{
  const party = [man('a', { agility: 12 }), man('b', { agility: 11, abilities: [strike({ key: 'bow', min: 2, max: 4 })] }), man('c'), man('d')];
  const foes = [man('x', { maxHp: 30 }), man('y', { maxHp: 30 }), man('z', { maxHp: 30 })];
  const one = E.autoplay({ seed: 9, land: 'hills', party, enemies: foes }), two = E.autoplay({ seed: 9, land: 'hills', party, enemies: foes });
  check('6a. the mind plays a battle to its end', one.status === 'victory' || one.status === 'defeat', `${one.status} in ${one.round} rounds`);
  check('6b. the same seed and the same choices give the same battle', JSON.stringify(one.units.map(u => [u.id, u.hp, u.x, u.y])) === JSON.stringify(two.units.map(u => [u.id, u.hp, u.x, u.y])) && one.round === two.round);
  let stuck = 0, wins = 0;
  for (let s = 1; s <= 60; s++) { const r = E.autoplay({ seed: s, land: Object.keys(E.LANDS)[s % 7], party, enemies: foes }, 600); if (r.status === 'active') stuck++; if (r.status === 'victory') wins++; }
  check('6c. sixty battles on every kind of land all finish', stuck === 0, `${wins} won`);
  const st = E.createBattle({ seed: 3, land: 'plains', party: [man('a')], enemies: [man('x', { maxHp: 5 })] });
  put(st, 'a', 3, 6); put(st, 'x', 3, 5);
  const ev = E.use(st, 'strike', 3, 5);
  check('6d. the last foe down ends the battle at once', st.status === 'victory' && ev.some(e => e.type === 'down') && ev[ev.length - 1].type === 'end' && E.current(st) === null);
  check('6e. the engine uses no clock and no Math.random', !/Math\.random|Date\.now|performance/.test(read('js/tactics-engine.js').replace(/\/\/.*$/gm, '')));
}

console.log('7. The screen');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css'), HTML = read('index.html'), D = read('js/dungeons.js');
  check('7a. on the page: the rules before the screen, both after the dungeon screen', /css\/tactics\.css\?v=/.test(HTML) && HTML.indexOf('/js/tactics-engine.js') < HTML.indexOf('/js/tactics.js') && HTML.indexOf('/js/dungeons.js') < HTML.indexOf('/js/tactics-engine.js'));
  check('7b. a full-screen scene, on the window layer', /\.kwtc \{\s*position: fixed; inset: 0; z-index: var\(--z-window\);/.test(CSS));
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  check('7c. the stylesheet uses tokens only', !/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|z-index:\s*-?\d|!important/.test(bare));
  check('7d. its class names are its own (travel.css uses kwt-)', !/[.\s"'`]kwt-/.test(J.replace(/data-kwt/g, '')) && !/\.kwt-/.test(CSS));
  check('7e. with a mouse a click acts and hovering shows the outcome; on touch the first tap asks and a second confirms', /if \(same \|\| viaMouse\) return void doUse\(x, y\);/.test(J) && /if \(same \|\| viaMouse\) return void doMove\(x, y\);/.test(J) && /S\.pointer = ev\.pointerType === 'mouse' \? 'mouse' : 'touch';/.test(J));
  check('7f. the view turns a quarter at a time, and drawing, tapping and the arrow keys all follow it', /function view\(x, y\)/.test(J) && /function rotate\(by\) \{ S\.rot = \(S\.rot \+ by \+ 4\) & 3;/.test(J) && /turn\(arrow\[0\], arrow\[1\], true\)/.test(J) && /data-kwt="rot-l"/.test(J) && /data-kwt="rot-r"/.test(J));
  check('7g. a body that covers the ground behind it does not steal the tap', /if \(wf !== wb\) return wf \? face : body;/.test(J) && /return body\.upper \? body : face;/.test(J));
  check('7h. keys: arrows, Enter, Escape, 1–9 for abilities, E to end the turn, Q and R to turn the view', ["ev.key === 'Escape'", "ev.key === 'Enter'", '/^[1-9]$/.test(ev.key)', "ev.key === 'e'", "ev.key === 'q'", "ev.key === 'r'"].every(x => J.includes(x)));
  check('7i. what happens is also said in words for a screen reader', /class="kwtc-log kw-sr" role="status" aria-live="polite"/.test(J) && /\.kwtc-log \{ position: absolute; width: 1px; height: 1px;/.test(CSS));
  check('7j. reduced motion: no walking tweens, no bobbing, short waits', /const still = \(\) =>/.test(J) && /if \(still\(\) \|\| ms <= 0\) \{ Object\.assign\(v, to\); return resolve\(\); \}/.test(J));
  check('7k. started from Dev Tools: a box in the Dungeons tab, a class for each of the four, their level, the skull, the land and the fight', /<div id="kwt-dev-box"><\/div>/.test(D) && /KWTactics\.devMount\(doc\.getElementById\('kwt-dev-box'\)\)/.test(D)
    && /SLOTS = \['Front, left', 'Front, right', 'Back, left', 'Back, right'\]/.test(J) && ["sel('level'", "sel('tier'", "sel('terrain'", "sel('fight'"].every(x => J.includes(x)));
  check('7l. the two sides and the battle come from the server; a bare setup is no longer asked for', /apiFetch\('\/api\/tactics\/battles', \{ method: 'POST'/.test(J) && !/admin\/setup/.test(J));
  check('7m. on a phone the panel stacks and buttons are big enough to tap', /@media \(max-width: 640px\)[\s\S]*?\.kwtc-panel \{ grid-template-columns: minmax\(0, 1fr\);[\s\S]*?min-height: var\(--kw-touch\)/.test(CSS));
}

console.log('8. Facing, zoom, a phone on its side, art and sound');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css'), HTML = read('index.html');
  check('8a. ending a turn asks which way to face: from the End turn button, and by itself once the action is used and there is no step left to take',
    /else if \(k === 'end'\) \{ S\.defend = false; askFacing\(\); \}/.test(J) && /st\.turn\.acted && !canWalk\(st\)\) return askFacing\(\);/.test(J) && /const ev = E\(\)\.endTurn\(S\.state, face, defend\);/.test(J));
  check('8b. the way shown first is towards the nearest foe; the citizen turns to show the way chosen', /aimFace\(e\.facingFor\(S\.state, u\)\);/.test(J) && /S\.view\[u\.id\]\.face = dir;/.test(J));
  check('8c. four arrows on the board and four buttons below, set out as they point; one tap ends the turn that way', /function drawFaceArrows/.test(J) && /data-kwt="face" data-dir="\$\{d\}"/.test(J) && /if \(S\.mode === 'face'\) \{ const d = faceAt\(q\.x, q\.y\); if \(d\) \{ sfx\('confirm'\); endTurn\(d\); \} return; \}/.test(J)
    && /\.kwtc-faces \{ display: grid; grid-template-areas: "tl tr" "bl br";/.test(CSS));
  check('8d. zoom: two fingers pinch, the wheel, + and − buttons and keys; the point under the fingers stays put', /function zoomAt\(z, sx, sy\)/.test(J) && /P\.pinch = \{ d: Math\.hypot/.test(J) && /addEventListener\('wheel'/.test(J) && /data-kwt="zoom-in"/.test(J) && /data-kwt="zoom-out"/.test(J) && /ev\.key === '\+'/.test(J));
  check('8e. one finger (or the mouse) drags the zoomed board, and a drag is never a tap', /if \(!P\.drag && Math\.hypot\(dx, dy\) > \(S\.pointer === 'mouse' \? 6 : 10\)\) P\.drag = true;/.test(J) && /const tapped = !P\.drag && ev\.type === 'pointerup';/.test(J));
  check('8f. zoomed all the way out the board is centred again', /if \(G\.zoom <= 1\.001\) \{ G\.px = 0; G\.py = 0; \}/.test(J));
  check('8g. a phone on its side: the board at full height, the panel a column beside it', /@media \(orientation: landscape\) and \(max-height: 520px\) \{\s*\.kwtc \{ grid-template-columns: minmax\(0, 1fr\) minmax\(240px, 38%\);[^}]*grid-template-areas: "top top" "board panel";/.test(CSS));
  const P = require(path.join(ROOT, 'scripts', 'pack_tactics.js'));
  const built = P.build(), onDisk = JSON.parse(read('assets/tactics/manifest.json'));
  check('8h. the list of art and sound is the packer\'s, and it is up to date', JSON.stringify(built) === JSON.stringify(onDisk) && Array.isArray(built.music) && typeof built.creatures === 'object' && typeof built.sounds === 'object');
  check('8i. a foe with art is drawn from its sheet, the frame for the way it faces; one without keeps its icon', /function creatureArt\(u, v, t\)/.test(J) && /dir = tv\[0\] > 0 \? 'se' : tv\[0\] < 0 \? 'nw' : tv\[1\] > 0 \? 'sw' : 'ne';/.test(J)
    && /const i = Math\.max\(0, \(a\.dirs \|\| \[\]\)\.indexOf\(dir\)\);/.test(J) && /c\.fillText\(u\.icon \|\| '👹'/.test(J));
  check('8j. sounds: its own file when there is one, an older sound until then, silence otherwise', /const own = ASSETS\.sounds\[name\] \|\| ASSETS\.sounds\[PLAINER\[name\]\], file = own \? 'tactics\/' \+ own : \(STAND_IN\[name\] \|\| STAND_IN\[PLAINER\[name\]\]\);/.test(J) && /if \(file\) global\.playSfx\(file\);/.test(J));
  check('8j2. a blade rings and a club thuds: the sword sound for blades, falling back to the plain blow when there is no such file', /const PLAINER = \{ sword: 'melee', down_friend: 'down_foe' \};/.test(J) && /slash: 'sword', thrust: 'sword', smash: 'melee'/.test(J) && /v_swing: 'smash', t_tool: 'smash'/.test(J));
  check('8k. music: its own tracks when there are any (a "boss" file for boss fights), else the card battles\'; it stops when the battle ends or is left', /const pick = tracksFor\(S\.setup \|\| \{\}, ASSETS\.tracks\.length \? ASSETS\.tracks :/.test(J) && /\? 'TACTICS' : 'BATTLE'\)/.test(J) && /music\(false\); sfx\(st\.status === 'victory'/.test(J) && /if \(S\.open\) music\(false\);/.test(J) && /global\.registerMusic\s+=/.test(read('js/audio.js')));
  // A phone that loaded the game before a sheet was re-packed kept the old picture (every row the front pose), so
  // every citizen was drawn facing the camera whatever way they looked. Sheets now carry a stamp of their contents.
  const VJ = JSON.parse(read('assets/sprites/villagers/villagers.json')), sha = f => require('crypto').createHash('sha1').update(fs.readFileSync(path.join(ROOT, f))).digest('hex').slice(0, 8);
  const stale = [];
  for (const [sp, v] of Object.entries(VJ.species)) for (const [an, a] of Object.entries(v.anims)) if (!a.v || a.v !== sha('assets/sprites/villagers/' + a.file)) stale.push(sp + ' ' + an);
  check('8m. every villager sheet carries a stamp of its contents, and the stamps are up to date', stale.length === 0, stale.join(', '));
  check('8n. the game asks for sheet?v=stamp, and the packers write the stamps', /BASE \+ a\.file \+ \(a\.v \? '\?v=' \+ a\.v : ''\)/.test(read('js/villagers.js')) && /meta\.anims\[anim\]\.v = /.test(read('scripts/pack_sprites.js')) && /const stamped = \(dir, f\) => f \+ '\?v=' \+/.test(read('scripts/pack_tactics.js')));
  check('8o. into a battle: something closes over the screen, the battle is named on it, it opens; nothing acts until it has lifted',
    /open\(setup, new Promise\(r => \{ lifted = r; \}\)\);/.test(J) && /animate\(T\.inMs, p => T\.cover\(C, p\)\)/.test(J) && /await animate\(T\.outMs, p => T\.reveal\(C, p\)\);/.test(J)
    && /Promise\.all\(\[hold \|\| Promise\.resolve\(\), loadAssets\(\)\]\)\.then\(\(\) => \{ if \(S\.open && S\.el === el && !S\.ended\) \{ music\(true\); nextTurn\(\); \} \}\);/.test(J));
  check('8p. five ways in, a different one each battle (never the one before, never "none") unless Dev Tools asks for one; with reduced motion the screen only goes dark',
    ['fade: {', 'page: {', 'tiles: {', 'leaves: {', 'iris: {', 'none: {'].every(x => J.includes(x)) && /const WAYS = Object\.keys\(ENTRANCES\)\.filter\(k => k !== 'none'\);/.test(J)
    && /const pool = WAYS\.filter\(k => k !== lastWay\);/.test(J) && /sel\('way', \[\{ key: 'any', label: 'A different one each time' \}\]/.test(J) && /way: 'any' \}/.test(J)
    && /const closing = quiet \? \(C\.el\.classList\.add\('is-solid'\), wait\(60\)\) : animate/.test(J) && !/drawSwirl/.test(J));
  check('8q. leaving fades the scene out; a second start while one is coming up is ignored', /S\.el\.classList\.add\('is-leaving'\);/.test(J) && /\.kwtc\.is-leaving \{ opacity: 0; \}/.test(CSS) && /if \(entering\) return null;/.test(J));
  check('8l. on a narrow phone Dev Tools is in the profile menu, for admins only', /id="pm-devtools" style="display:none" onclick="openCheatMenu\(\); closeProfileMenu\(\)"/.test(HTML) && /querySelectorAll\('\.btn-cheat, \.kw-admin-only'\)/.test(read('js/buildings.js')));
}

console.log('9. The server keeps the battle');
{
  const J = read('js/tactics.js');
  const party = [man('a', { agility: 12 }), man('b', { agility: 11, abilities: [strike({ key: 'bow', min: 2, max: 4 })] }), man('c'), man('d')];
  const foes = [man('x', { maxHp: 30 }), man('y', { maxHp: 30 }), man('z', { maxHp: 30 })];
  const setup = { seed: 21, land: 'hills', party, enemies: foes };
  // Play a battle, writing down only what the party chose; then play the list again.
  const st = E.replay(setup, []).state, log = [];
  for (let g = 0; g < 400 && st.status === 'active'; g++) {
    const u = E.current(st), keep = st.r, p = E.plan(st); st.r = keep;
    const acts = [];
    if (p && p.to && (p.to.x !== u.x || p.to.y !== u.y)) acts.push({ t: 'move', x: p.to.x, y: p.to.y });
    if (p && p.ability) acts.push({ t: 'use', key: p.ability, x: p.x, y: p.y });
    acts.push({ t: 'end', face: 'ensw'[g % 4] });
    for (const a of acts) if (st.status === 'active' && E.apply(st, a)) log.push(a);
  }
  const again = E.replay(setup, log);
  check('9a. a battle is its two sides and the player\'s choices: played again, it comes out the same', st.status !== 'active' && again.bad === -1 && E.checksum(again.state) === E.checksum(st) && log.length > 10, `${log.length} choices, ${st.status}`);
  check('9b. creatures need no entries: after "end" they act until a citizen\'s turn', log.every(a => ['move', 'use', 'undo', 'end'].includes(a.t)) && E.current(E.replay(setup, log.slice(0, 3)).state).side === 'player');
  check('9c. a choice the rules refuse stops the replay there', E.replay(setup, [{ t: 'move', x: 0, y: 0 }]).bad === 0 && E.replay(setup, log.slice(0, 2).concat([{ t: 'use', key: 'nothing', x: 1, y: 1 }])).bad === 2 && E.apply(E.replay(setup, []).state, { t: 'fly' }) === null);
  const one = E.replay(setup, log.slice(0, 5)).state, two = E.replay(setup, log.slice(0, 5)).state, moved = E.replay(setup, log.slice(0, 6)).state;
  check('9d. the fingerprint is the same for the same board and differs once anything has changed', E.checksum(one) === E.checksum(two) && E.checksum(one) !== E.checksum(moved));
  const res = E.resultOf(st);
  check('9e. the result says who won, the rounds and each citizen\'s health', res.status === st.status && res.rounds === st.round && res.party.length === 4 && res.party.every(x => x.hp >= 0 && x.maxHp > 0 && typeof x.down === 'boolean'));
  check('9f. the screen plays each choice at once and sends it in order; the server\'s answer is checked against its own board',
    /const n = b\.n\+\+, mark = action\.t === 'end' \|\| action\.t === 'place' \? null : E\(\)\.checksum\(S\.state\);/.test(J) && /b\.queue = b\.queue\.then\(async \(\) =>/.test(J) && /if \(mark && d\.battle\.count === n \+ 1 && d\.battle\.check !== mark\) return resync\(b, d\.battle\);/.test(J));
  check('9g. every kind of choice is sent: a move, an ability, a move taken back, the end of a turn with its facing',
    ["send({ t: 'move', x, y });", "send({ t: 'use', key, x, y });", "send({ t: 'undo' });", "send({ t: 'end', ...(E().DIRS[face] ? { face } : {}), ...(defend ? { defend: true } : {}) });"].every(x => J.includes(x)));
  check('9h. refused, or out of step, the screen is put back to the battle as the server has it', /if \(!res\.ok \|\| !d\.ok\) return resync\(b, d\.battle\);/.test(J) && /const r = E\(\)\.replay\(S\.setup, battle\.actions\);/.test(J) && /S\.epoch\+\+;/.test(J));
  check('9i. a battle left part-played is picked up where it was', /S\.state = done\.length \? e\.replay\(setup, done\)\.state :/.test(J) && /data-kwt-dev="resume"/.test(J) && /apiFetch\('\/api\/tactics\/battles\/current'\)/.test(J));
  check('9j. the end screen says whether the result reached the server; walking out of an unfinished battle ends it there', /'✓ The result is recorded\.'/.test(J) && /\/leave`, \{ method: 'POST' \}/.test(J));
  check('9k. "Let them fight": the mind plays the party to the end through the same choices, looking ahead without using up the battle\'s dice', /function autoFinish\(\)/.test(J) && /const keep = st\.r, p = e\.plan\(st\);\s*st\.r = keep;/.test(J) && /if \(e\.apply\(st, a\)\) send\(a\);/.test(J));
  const server = path.join(ROOT, '..', 'kindlewood-server', 'lib', 'tactics_engine.js');
  if (fs.existsSync(server)) check('9l. the server runs the same rules, byte for byte', fs.readFileSync(server, 'utf8') === read('js/tactics-engine.js'));
}

console.log('10. A steady screen, and things that fly');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css');
  check('10a. the panel is one fixed height while a battle is fought (a taller one while the party is placed), so the board above it does not move from turn to turn', /\.kwtc-panel \{ height: 140px; align-content: start; overflow-y: auto; \}/.test(CSS) && /\.kwtc\.is-placing \.kwtc-panel \{ height: 196px; \}/.test(CSS) && /\.kwtc-panel \{ height: 236px; \}/.test(CSS) && /S\.el\.classList\.toggle\('is-placing', placing\);/.test(J));
  check('10b. what an action would do, and its Confirm, float over the board; the hint below is one steady line with no buttons', /function paintAsk\(\)/.test(J) && /\.kwtc-ask \{ position: absolute;/.test(CSS)
    && !/hint\.innerHTML = [^;]*data-kwt="confirm"/.test(J));
  check('10c. moving the pointer redraws only that floating box, and only when it changes', /if \(\(t && t\.x\) !== \(was && was\.x\) \|\| \(t && t\.y\) !== \(was && was\.y\)\) paintAsk\(\);/.test(J) && /if \(box\._html === html\) return;/.test(J));
  check('10d. a canvas that is resized is drawn at once: never an empty frame', /if \(resized && S\.ctx\) draw\(now\(\)\);/.test(J));
  // Effects: every look has a painter, and every ability in a kit has a look that suits it.
  const look = src => [...src.matchAll(/(\w+): '(\w+)'/g)].map(m => m[2]);
  const LOOKS = look(J.slice(J.indexOf('const LOOK = {'), J.indexOf('const FLIES')));
  const LAND = look(J.slice(J.indexOf('const LANDS_AS'), J.indexOf('function lookOf')));
  const painters = [...J.slice(J.indexOf('const PAINT = {'), J.indexOf('function drawFx')).matchAll(/^    (\w+)\(c, f, p, k/gm)].map(m => m[1]);
  // A look that only lands (a blade, a club, teeth) has no painter of its own: it is drawn as what it lands as.
  const landsOnly = [...J.slice(J.indexOf('const LANDS_AS'), J.indexOf('const BLOOMS')).matchAll(/(\w+): '/g)].map(m => m[1]);
  const missing = [...new Set(LOOKS.concat(LAND, ['shield', 'heal', 'cheer', 'reticle', 'droop', 'bubbles', 'stars', 'dust', 'boom', 'ice', 'slash']))].filter(k => !painters.includes(k) && !landsOnly.includes(k));
  check('10e. every effect named has a painter', missing.length === 0 && painters.length >= 28, missing.join(', ') || `${painters.length} painters`);
  check('10f. an arrow for the Archer, fire and frost for the Wizard, a shield for a ward, a glow for healing', /a_shoot: 'arrow'/.test(J) && /w_bolt: 'fire'/.test(J) && /w_burst: 'fireburst'/.test(J) && /w_chill: 'frost'/.test(J) && /h_ward: 'shield'/.test(J) && /h_kindle: 'heal'/.test(J));
  check('10g. what flies is waited for, so the hit lands when it arrives; a burst blooms where it lands', /if \(FLIES\[look\] && !still\(\)\) await launch\(look,/.test(J) && /if \(BLOOMS\[look\]\) fx\(BLOOMS\[look\]\[0\], to, BLOOMS\[look\]\[1\]\);/.test(J) && /fireburst: \['boom', 460\]/.test(J));
  check('10h. an ability with no look of its own takes one from what it does', /return far \? \(u\.side === 'enemy' \? 'hex' : 'spark'\) : \(u\.side === 'enemy' \? 'bite' : 'slash'\);/.test(J));
  check('10i. with reduced motion no effect is drawn and nothing is waited for', /function fx\(kind, at, ms, more\) \{\s*if \(still\(\)\) return;/.test(J));
  check('10j. no stand-in sound for going in (the old one was the fishing reel)', !/tension\.wav/.test(J));
}

console.log('11. A dungeon on the board');
{
  const J = read('js/tactics.js'), D = read('js/dungeons.js');
  check('11a. a dungeon from Dev Tools is fought on the board: fights with cards are no longer on offer', !/kwdg-dev-combat/.test(D) && !/With cards/.test(D) && /Every fight is on the board\./.test(D) && !/combat: DEV\.pick/.test(D));
  check('11b. the dungeon\'s Fight opens the room\'s battle on the board, and nothing else', /global\.KWTactics\.openById\(p\.battle_id\)/.test(D) && !/startBattle\(/.test(D) && !/quest_run_id/.test(D));
  check('11c. the path screen has no class-cards button: there are no cards in a dungeon', !/data-action="cards"/.test(D) && !/Class cards<\/button>/.test(D));
  check('11d. ✕ only steps away from a dungeon\'s battle (it stays open) and the dungeon\'s screen comes back', /if \(!inDungeon && !inQuest && b && b\.id && S\.state && !E\(\)\.over\(S\.state\)\)/.test(J) && /if \(inDungeon\) after\.then\(\(\) => \{ if \(global\.KWDungeon && global\.KWDungeon\.open\) global\.KWDungeon\.open\(\); \}\);/.test(J));
  check('11e. its end screen says what was found and whether the way on is open, and its one button goes back to the dungeon', /class="kwtc-found"/.test(J) && /'The way on is open\.'/.test(J) && /won \? 'Back to the dungeon' : 'See how it ended'/.test(J));
  check('11f. the server\'s answer to the last choice carries what became of the run', /if \(d\.dungeon\) b\.dungeon = d\.dungeon;/.test(J));
  check('11g. the practice box does not offer to pick up a dungeon\'s battle', /d\.battle\.source !== 'dungeon' \? d\.battle : null/.test(J));
}

console.log('12. The foes of the board, and art that can be dropped in');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css'), P = read('scripts/pack_tactics.js');
  check('12a. a foe\'s ability says how it looks, and the screen draws that', /const own = \(u\.abilities \|\| \[\]\)\.find\(x => x\.key === ev\.key\);\s*if \(own && own\.look\) return own\.look;/.test(J));
  const paints = (J.match(/const PAINT = \{([\s\S]*?)\n  \};/) || [])[1] || '';
  const looks = ['slash', 'claw', 'stone', 'dart', 'vial', 'sand', 'heal', 'shield', 'smash', 'cheer', 'wail', 'arrow', 'spark', 'gale', 'quake', 'thunder', 'hex', 'boulder', 'spores', 'thrust', 'curse'];
  const flies = (J.match(/const FLIES = \{([\s\S]*?)\};/) || [])[1] || '', lands = (J.match(/const LANDS_AS = \{([\s\S]*?)\};/) || [])[1] || '', rings = (J.match(/const RINGS = \{([\s\S]*?)\};/) || [])[1] || '';
  const drawn = k => new RegExp(`\\b${k}\\(c, f, p, k`).test(paints) || new RegExp(`\\b${k}:`).test(lands) || new RegExp(`\\b${k}:`).test(rings);
  check('12b. every look a foe can have (lib/tactics_foes.js on the server) is drawn: in flight, on landing, or as a ring', looks.every(drawn), looks.filter(k => !drawn(k)).join(' ') || `${looks.length} looks`);
  check('12c. what flies has a painter, and so has what it lands as', (flies.match(/[a-z_]+(?=:)/g) || []).every(k => new RegExp(`\\b${k}\\(c, f, p, k`).test(paints))
    && [...new Set((lands.match(/'[a-z_]+'/g) || []).map(x => x.slice(1, -1)))].every(k => new RegExp(`\\b${k}\\(c, f, p, k`).test(paints)));
  check('12d. the sound follows the look: a stone or a dart sounds as an arrow, a spell as magic, a blade as a blade', /const SOUND_OF = \{ arrow: 'arrow', stone: 'arrow', dart: 'arrow',/.test(J) && /return SOUND_OF\[look\] \|\| \(u\.side === 'enemy' \? 'bite' : 'melee'\);/.test(J));
  check('12e. an ability shows its own picture when assets/tactics/icons has one (a foe\'s: the one for its look), else its emoji', /const file = ASSETS\.icons && \(ASSETS\.icons\[a\.key\] \|\| \(a\.look && ASSETS\.icons\['look_' \+ a\.look\]\)\);/.test(J) && /<span class="kwtc-slot-i" aria-hidden="true">\$\{ico\(x\)\}<\/span>/.test(J)
    && /\.kwtc-ic \{ width: 1\.35em; height: 1\.35em;/.test(CSS) && /list\('assets\/tactics\/icons', \/\^\[a-z0-9_\]\+\\\.png\$\/\)/.test(P));
  check('12f. Dev Tools can ask for one band\'s showcase fight', /sel\('band', o\.bands \|\|/.test(J) && /band: p\.band \|\| undefined/.test(J));
  let manifest = null; try { manifest = JSON.parse(read('assets/tactics/manifest.json')); } catch (e) { /* none */ }
  check('12g. the manifest lists ability icons beside creatures, sounds and music', !!manifest && typeof manifest.icons === 'object' && typeof manifest.creatures === 'object');
}

console.log('13. The fallen');
{
  const mend = (x = {}) => ({ key: 'mend', name: 'Mend', kind: 'heal', target: 'ally', min: 1, max: 3, shape: 'single', heal: 12, fx: {}, cooldown: 0, ...x });
  const healer = (id, x = {}) => man(id, { abilities: [strike(), mend()], ...x });
  // A citizen struck down lies where they fell.
  let st = battle([healer('a', { agility: 12 }), man('b', { agility: 11, maxHp: 8 })], [man('x', { agility: 9, abilities: [strike({ dmg: 20 })] }), man('y', { agility: 3 })]);
  put(st, 'a', 1, 4); put(st, 'b', 3, 4, 'e'); put(st, 'x', 4, 4, 'w'); put(st, 'y', 7, 0);
  E.endTurn(st, 'e'); E.endTurn(st, 'e');                       // a and b wait; x strikes b down
  E.aiTurn(st);
  const b = E.unit(st, 'b');
  check('13a. a citizen struck down lies where they fell: no turn, out of the order from the next round', b.down && b.fell && b.hp === 0 && !!E.bodyAt(st, 3, 4) && !E.unitAt(st, 3, 4) && st.status === 'active');
  const x = E.unit(st, 'x');
  check('13b. no foe can strike the fallen', !E.targetTiles(st, x, x.abilities[0], x).some(t => t.x === 3 && t.y === 4));
  while (E.current(st) && E.current(st).id !== 'a') E.aiTurn(st);
  const a = E.unit(st, 'a'), R = E.reach(st, a), over = R.get('3,4');
  check('13c. anyone may step over them, and nobody may stop there', !E.computeOrder(st).includes('b') && (!over || over.stop === false) && E.move(st, 3, 4) === null);
  put(st, 'a', 2, 4, 'e'); put(st, 'x', 6, 6); put(st, 'y', 7, 7);
  const fc = E.forecast(st, a, a.abilities[1], 3, 4);
  check('13d. a heal can be aimed at them, and says it will stand them up', E.targetTiles(st, a, a.abilities[1], a).some(t => t.x === 3 && t.y === 4) && fc.length === 1 && fc[0].raise === true && fc[0].heal === 8);
  b.st.poison = 3;
  const ev = E.use(st, 'mend', 3, 4);
  check('13e. healing stands them back up with what was healed; what ailed them is gone', ev.some(e => e.type === 'raise' && e.id === 'b') && !b.down && b.hp === 8 && !b.st.poison && !E.bodyAt(st, 3, 4) && E.unitAt(st, 3, 4) === b);
  E.endTurn(st, 'e');
  let acted = false;
  for (let g = 0; g < 12 && st.status === 'active' && !acted; g++) { if (E.current(st).id === 'b') acted = true; else E.aiTurn(st); }
  check('13f. and they take their turn again when it comes', acted && E.resultOf(st).party.find(p => p.id === 'b').fell === true, 'the record still says they went down');
  // A creature that goes down is gone: nothing to step round, nothing to raise.
  st = battle([man('a', { agility: 12, abilities: [strike({ dmg: 99 })] })], [healer('x', { agility: 9 }), man('y', { agility: 8, maxHp: 5 })]);
  put(st, 'a', 3, 4, 'e'); put(st, 'y', 4, 4, 'w'); put(st, 'x', 5, 4, 'w');
  E.use(st, 'strike', 4, 4);
  const xx = E.unit(st, 'x');
  check('13g. a creature that goes down is gone: no body, and its friends cannot raise it', E.unit(st, 'y').down && !E.bodyAt(st, 4, 4) && !E.targetTiles(st, xx, xx.abilities[1], xx).some(t => t.x === 4 && t.y === 4));
  // Carried in already down.
  st = battle([man('a'), man('b', { down: true }), healer('c')], [man('x')]);
  const lying = E.unit(st, 'b');
  check('13h. a citizen carried in down lies at their place, and the battle is lost only when nobody is standing', lying.down && lying.hp === 0 && !st.order.includes('b') && st.status === 'active' && E.living(st, 'player').length === 2);
  // The mind uses a heal to raise a friend.
  let raised = 0, tried = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const s2 = E.createBattle({ seed, land: 'plains', party: [healer('a', { maxHp: 60 }), man('b', { down: true }), man('c', { maxHp: 60 })], enemies: [man('x', { maxHp: 40 }), man('y', { maxHp: 40 })] });
    for (let g = 0; g < 400 && s2.status === 'active'; g++) E.aiTurn(s2);
    tried++; if (!E.unit(s2, 'b').down) raised++;
  }
  check('13i. left to itself, a party with a healer usually stands its fallen friend back up', raised >= 20, `${raised} of ${tried}`);
  const J = read('js/tactics.js');
  check('13j. on the screen a fallen citizen lies greyed in a broken ring, marked Down, and does not block a tap', /function drawFallen\(c, v, t\)/.test(J) && /if \(v\.lying\) return part === 'hud' \? undefined : drawFallen\(c, v, t\);/.test(J) && /c\.rotate\(Math\.PI \/ 2\);/.test(J)
    && /filter\(v => !v\.gone && !v\.lying\)\.sort/.test(J) && /lying: u\.down && u\.side === 'player'/.test(J));
  check('13k. going down, a citizen stays on the board; a creature fades away', /if \(foe\) \{ await tween\(v, \{ alpha: 0 \}, 380\); v\.gone = true; \}\s*else \{ v\.hp = 0; v\.block = 0; v\.st = \{\}; v\.lying = true;/.test(J));
  check('13l. being raised is shown and said, and the forecast says "stands back up"', /ev\.type === 'raise'\) \{ v\.lying = false;/.test(J) && /'Back up!'/.test(J) && /l\.raise \? `<b>stands back up with \$\{l\.heal\}<\/b>`/.test(J));
  check('13m. after a dungeon fight that is won, the end screen says who is down and how they get up', /class="kwtc-fallen"/.test(J) && /A rest stands them up; so does healing them in the next fight\./.test(J));
  check('13n. both copies of the rules are the same file', !fs.existsSync(path.join(ROOT, '..', 'kindlewood-server', 'lib', 'tactics_engine.js')) || read('js/tactics-engine.js') === fs.readFileSync(path.join(ROOT, '..', 'kindlewood-server', 'lib', 'tactics_engine.js'), 'utf8'));
}

console.log('14. After the battle: the word, the party, experience and injuries');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css'), L = read('js/life.js');
  check('14a. a big word comes first, over the board as it ended: Victory or Defeat, with the party\'s box held back', /class="kwtc-splash is-\$\{won \? 'won' : 'lost'\}" aria-hidden="true"><span>\$\{won \? 'Victory' : 'Defeat'\}<\/span>/.test(J)
    && /box\.classList\.toggle\('is-splash', !quiet\);/.test(J) && /\.kwtc-end\.is-splash \.kwtc-end-box \{ opacity: 0;[^}]*pointer-events: none; \}/.test(CSS) && /@keyframes kwtc-splash \{/.test(CSS) && /const SPLASH_MS = 1900;/.test(J));
  check('14b. then the party, one to a row: a face from the villager sheet, the name, the class', /function heroRows\(st, won\)/.test(J) && /<ul class="kwtc-roster">\$\{heroRows\(st, won\)\}<\/ul>/.test(J) && /class="kwtc-hero-face"/.test(J)
    && /KV\.spriteFor\(KV\.meta, species \|\| \(S\.setup && S\.setup\.species\) \|\| 'Mice', 'idle', 'sw'\)/.test(J) && /\.kwtc-hero-face\.has-art canvas \{ display: block; \}/.test(CSS));
  check('14c. won: each bar grows from where the citizen was to where they are while the number beside it counts down', /function growXp\(li, r, delay\)/.test(J) && /show\(from \+ \(to - from\) \* e\); gain\.textContent = '\+' \+ Math\.max\(0, Math\.round\(total \* \(1 - e\)\)\);/.test(J)
    && /fill\.style\.width = pct\.toFixed\(1\) \+ '%';/.test(J) && /const ms = Math\.max\(900, Math\.min\(2400, 700 \+ total \* 4\)\);/.test(J));
  check('14d. the bar follows the careers\' own levels, and a level gained is said once for each', /const lvlOf = xp => \{ const KM = global\.KWCareerMath; return KM && KM\.levelProgress \? KM\.levelProgress\(xp\) : null; \};/.test(J)
    && /if \(p\.level > level\) \{/.test(J) && /<span class="kwtc-up">Level up!<\/span>/.test(J) && /@keyframes kwtc-up \{/.test(CSS));
  check('14e. the numbers are the server\'s: nothing grows until its answer has come, and each part plays once', /if \(won && !A\.xp && b\.rewards\) \{\s*A\.xp = true;/.test(J) && /if \(d\.rewards \|\| kept\.rewards\) b\.rewards = d\.rewards \|\| kept\.rewards;/.test(J)
    && /if \(!A \|\| !A\.ready \|\| !root \|\| !b\) return;/.test(J) && /    aftermath\(\);\n  \}/.test(J));
  check('14f. a practice field says the experience is not kept', /b\.rewards\.kept \? '' : 'A practice field: this is what the battle would have taught\. Nothing is kept\.'/.test(J));
  check('14g. lost, or a run ended with someone fallen: each injury roll in turn, the words spinning and slowing before they stop', /async function rollInjury\(li, r\)/.test(J) && /await wait\(60 \+ i \* 9\);/.test(J)
    && /for \(const r of b\.rolls\) \{ const li = rowOf\(r\.citizen_id\); if \(li && S\.open\) await rollInjury\(li, r\); \}/.test(J) && /keys = Object\.keys\(SEVERITY\)\.filter\(k => !\(r\.no_fatal && k === 'fatal'\)\)/.test(J));
  check('14h. what it stops on is named and coloured by how bad it is, with its line', /const SEVERITY = \{ none: \['Unhurt', 'good'\], scratch: \['A scratch', 'warn'\], wound: \['A wound', 'warn'\], scar: \['A scar', 'bad'\], crippling: \['Crippled', 'bad'\], fatal: \['Died of their wounds', 'bad'\] \};/.test(J)
    && /\.kwtc-roll\.is-good \.kwtc-roll-word \{ color: var\(--kw-good\); \}/.test(CSS) && /\.kwtc-roll\.is-bad \.kwtc-roll-word \{ color: var\(--kw-bad\); \}/.test(CSS));
  check('14i. with reduced motion there is no splash, the bars are simply full, and the rolls are simply shown', /const quiet = still\(\), epoch = S\.epoch;/.test(J) && /if \(still\(\) \|\| total <= 0\) return settle\(\);/.test(J) && /if \(!still\(\)\) \{\s*for \(let i = 0, spins/.test(J)
    && /\.kwtc-splash span, \.kwtc-up, \.kwtc-learned, \.kwtc-hero\.is-up \{ animation: none; \}/.test(CSS));
  check('14j. once the battle is over the panel of abilities goes, so the box has the whole height (a phone)', /S\.el\.classList\.add\('is-over'\);/.test(J) && /\.kwtc\.is-over \.kwtc-panel, \.kwtc\.is-over \.kwtc-turnview, \.kwtc\.is-over \.kwtc-ask, \.kwtc\.is-over \.kwtc-who \{ display: none; \}/.test(CSS));
  check('14k. a memorial waits for the battle to close: it must not cover the end, or tell of a death before its roll is shown', /function whenClosed\(fn\) \{ if \(S\.open \|\| S\.el\) LATER\.push\(fn\); else fn\(\); \}/.test(J)
    && /if \(!quiet\) for \(const fn of LATER\.splice\(0\)\)/.test(J) && /T\.whenClosed\(\(\) => openMemorial\(ids\[0\]\)\)/.test(L));
  const man = JSON.parse(read('assets/tactics/manifest.json'));
  const need = ['start', 'select', 'confirm', 'cancel', 'step', 'melee', 'sword', 'arrow', 'magic', 'bite', 'block', 'heal', 'buff', 'push', 'down_foe', 'victory', 'defeat'];
  check('14l. the sounds the owner added are listed for the game, under the names it plays', need.every(k => man.sounds[k]) && !man.sounds.shove, need.filter(k => !man.sounds[k]).join(' ') || `${Object.keys(man.sounds).length} sounds`);
}

console.log('15. The class ladder on the screen, and a check on what is live');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css'), D = read('js/dungeons.js');
  check('15a. the next ability the class will teach sits at the end of the citizen\'s own row, greyed, saying the level that brings it', /\(u\.next && tab && !tab\.off \? `<div class="kwtc-slot is-locked"/.test(J) && /learned at \$\{esc\(u\.label \|\| 'class'\)\} level \$\{u\.next\.at\}/.test(J)
    && /\.kwtc-slot\.is-locked \{ opacity: \.5; cursor: default; border-style: dashed; \}/.test(CSS));
  check('15b. it is no button: it cannot be chosen, and the number keys count the abilities of the open school', !/class="kwtc-slot is-locked"[^>]*data-kwt/.test(J) && /const lt = listTab\(u\), a = lt && lt\.list\[Number\(ev\.key\) - 1\];/.test(J));
  check('15c. tapping anyone shows what they brought, school by school, and greyed the next they will learn', /tabsOf\(look\)\.map\(t =>/.test(J) && /\(look\.next \? `<span class="kwtc-kit-a is-locked">🔒 <b>\$\{esc\(look\.next\.name\)\}<\/b> <i>at level \$\{look\.next\.at\}<\/i><\/span>` : ''\)/.test(J));
  check('15d. on the victory screen a level gained says what it taught, once the bar has reached that level', /for \(const x of \(r\.learned \|\| \[\]\)\.filter\(x => x\.at <= level && !li\.querySelector\(`\.kwtc-learned\[data-key="\$\{x\.key\}"\]`\)\)\)/.test(J)
    && /<span class="kwtc-learned" data-key="\$\{esc\(x\.key\)\}">Learned: /.test(J));
  check('15e. fights with cards are not on offer for a dungeon any more', !/With cards/.test(D) && !/kwdg-dev-combat/.test(D));
  const C = require(path.join(ROOT, 'scripts', 'check_live.js')), want = C.wanted();
  check('15f. the check on the live site covers the page, every script and stylesheet it names, and the battle\'s lists and sounds', want.includes('index.html') && want.includes('css/tactics.css') && want.includes('js/tactics-engine.js') && want.includes('js/tactics.js')
    && want.includes('assets/tactics/manifest.json') && want.some(f => /^assets\/audio\/tactics\/[a-z_]+\.(mp3|wav|ogg)$/.test(f)) && want.length > 150, `${want.length} files`);
  check('15g. it tells a stale file from one whose line endings an upload changed', C.fingerprint('a.css', Buffer.from('a{}\r\nb{}\r\n')) === C.fingerprint('a.css', Buffer.from('a{}\nb{}\n')) && C.fingerprint('a.css', Buffer.from('a{}\n')) !== C.fingerprint('a.css', Buffer.from('b{}\n'))
    && C.fingerprint('a.mp3', Buffer.from('a\r\n')) !== C.fingerprint('a.mp3', Buffer.from('a\n')));
  const CL = read('scripts/check_live.js');
  check('15h. asked to, it packs every file the site lacks into one zip to extract at the site\'s root, so none is left behind', /const ZIP = ARGS\.includes\('--zip'\)/.test(CL) && /const todo = stale\.concat\(missing\)\.map\(x => x\.f\)\.sort\(\);/.test(CL) && /z\.write\(sys\.argv\[2\] \+ "\/" \+ f, f\)/.test(CL));
}

console.log('16. Icons, pips, music by place, and the jukebox page');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css'), man = JSON.parse(read('assets/tactics/manifest.json'));
  const KITS = ['g_strike', 'g_shield', 'g_cover', 'g_shove', 'g_heavy', 'a_shoot', 'a_side', 'a_part', 'a_pierce', 'a_mark', 'w_spark', 'w_ward', 'w_bolt', 'w_burst', 'w_chill', 'h_cinder', 'h_ward', 'h_kindle', 'h_steady', 'h_bold'];
  const png = f => { const b = fs.readFileSync(path.join(ROOT, f)); return b.toString('ascii', 1, 4) === 'PNG' ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20), alpha: b[25] === 6 || b[25] === 4 } : null; };
  check('16a. each of the four classes\' twenty abilities has its picture, listed for the game', KITS.every(k => man.icons[k] && fs.existsSync(path.join(ROOT, 'assets/tactics/icons', k + '.png'))), KITS.filter(k => !man.icons[k]).join(' ') || '20 icons');
  check('16b. each is a square PNG with a see-through background', KITS.every(k => { const p = png('assets/tactics/icons/' + k + '.png'); return p && p.w === p.h && p.w >= 48 && p.alpha; }));
  const ST = ['weak', 'vulnerable', 'slow', 'poison', 'stun', 'bold'];
  check('16c. the six statuses have their pips, and the board draws a pip with how much of it (its glyph until the picture is there)', ST.every(k => man.status[k] && png('assets/tactics/status/' + k + '.png'))
    && /const img = ASSETS\.status\[s\] \? sheet\('\/assets\/tactics\/status\/' \+ ASSETS\.status\[s\]\) : null/.test(J) && /text: img \? n : STATUS\[s\]\[1\] \+ n/.test(J));
  const P = require(path.join(ROOT, 'scripts', 'pack_tactics.js')), tracks = man.tracks || [];
  check('16d. every piece of music is named for its place and has a title read from its file\'s name', tracks.length === man.music.length && tracks.length >= 13 && tracks.every(t => P.PLACES.includes(t.place) && t.title && /^[A-Z]/.test(t.title) && t.key && man.music.includes(t.file)),
    tracks.filter(t => !P.PLACES.includes(t.place)).map(t => t.key).join(' ') || `${tracks.length} pieces`);
  check('16e. no piece is larger than about three megabytes', tracks.every(t => fs.statSync(path.join(ROOT, 'assets/audio/tactics/music', t.file.replace(/\?.*$/, ''))).size < 3.2e6));
  // The rule itself, lifted out of the screen's code and run.
  const src = J.slice(J.indexOf('  const BORROWS = {'), J.indexOf('  function music(on) {'));
  const tracksFor = new Function(src + '; return tracksFor;')();
  const places = l => [...new Set(tracksFor(l, tracks).map(t => t.place))].join();
  check('16f. a battle plays its own land\'s music; a land with none borrows a neighbour\'s (hills the mountains\', ruins the marsh\'s)', places({ land: 'forest' }) === 'forest' && places({ land: 'mountain' }) === 'mountain' && places({ land: 'hills' }) === 'mountain' && places({ land: 'ruins' }) === 'marsh' && places({ land: 'plains' }) === 'plains');
  check('16g. a boss has the boss\'s music, and a boss of the Withered theirs', places({ land: 'plains', fight: 'boss' }) === 'boss' && places({ land: 'ruins', fight: 'boss', band: 'withered' }) === 'boss-withered'
    && places({ land: 'marsh', fight: 'boss', enemies: [{ band: 'withered' }, { band: 'withered' }, { band: 'mire' }] }) === 'boss-withered' && places({ land: 'forest', fight: 'fight' }) === 'forest');
  check('16h. the battle screen can play itself inside another page: both sides by the mind, no panel, no end screen, silent', /if \(u\.side === 'player' && !S\.demo\)/.test(J) && /demo: \(setup, mount, o\) => open\(setup, null, \{ mount, demo: true/.test(J)
    && /if \(S\.demo\) \{      \/\/ no end screen/.test(J) && /if \(S\.demo \|\| S\.busy \|\| !u \|\| st\.status !== 'active'\) return;/.test(J) && /\.kwtc\.is-demo \.kwtc-top, \.kwtc\.is-demo \.kwtc-panel/.test(CSS) && /if \(S\.demo\) return;      \/\/ a battle shown for its own sake/.test(J));
  const H = read('jukebox.html'), JB = read('js/jukebox.js'), JC = read('css/jukebox.css'), demo = JSON.parse(read('assets/tactics/demo.json'));
  check('16i. the jukebox is a page of its own with nothing to sign in to, and asks search engines to leave it be', /<title>Kindlewood: the battle jukebox<\/title>/.test(H) && !/type="password"/.test(H) && /<meta name="robots" content="noindex">/.test(H)
    && ['/js/tactics-engine.js', '/js/tactics.js', '/js/villagers.js', '/js/jukebox.js', '/css/tactics.css', '/css/jukebox.css', '/css/tokens.css'].every(f => H.includes(f + '?v=h')));
  check('16j. its stylesheet uses tokens only', !/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|z-index:\s*-?\d|!important/.test(JC.replace(/\/\*[\s\S]*?\*\//g, '')));
  check('16k. every place a piece can belong to has a battle to show: a land, a band, and that band\'s foes', P.PLACES.every(p => demo.places[p] && demo.bands[demo.places[p].band] && demo.bands[demo.places[p].band][demo.places[p].fight || 'hard'].length >= 3)
    && demo.party.length === 4 && demo.party.every(u => u.abilities.length === 5) && Object.keys(E.LANDS).includes(demo.places.mountain.land));
  {
    // Each of them plays through to an end by the rules, on its own land.
    let done = 0, n = 0;
    for (const p of P.PLACES) { n++; const pl = demo.places[p]; const st = E.autoplay({ seed: 40 + n, land: pl.land, party: JSON.parse(JSON.stringify(demo.party)), enemies: JSON.parse(JSON.stringify(demo.bands[pl.band][pl.fight || 'hard'])) }, 900); if (st.status !== 'active') done++; }
    check('16l. and each of those battles plays through to an end', done === n, `${done} of ${n}`);
  }
  check('16m. what a listener types is shown back as text, never as markup', /const esc = s => String\(s == null \? '' : s\)\.replace\(\/\[&<>"'\]\/g/.test(JB) && /<td>\$\{esc\(x\.comment \|\| ''\)\}<\/td>/.test(JB) && /<td>\$\{esc\(x\.name \|\| '—'\)\}<\/td>/.test(JB) && !/innerHTML = [^`'"]*(comment|name)\b/.test(JB)
    && /\$\('jb-comment'\)\.value = mine \? mine\.comment \|\| '' : '';/.test(JB));
  check('16n. a listener is a random id this browser keeps; nothing else is asked of them', /getRandomValues\(bytes\)/.test(JB) && /localStorage\.setItem\('kw_jukebox_id', id\)/.test(JB) && /visitor: J\.visitor, track: t\.key, stars: J\.stars/.test(JB));
  check('16o. the comments table is asked for only with the game\'s own sign-in, and shown only if the server allows it', /Authorization: 'Bearer ' \+ token/.test(JB) && /if \(!r\.ok\) return;/.test(JB) && /<section class="jb-admin" id="jb-admin" hidden/.test(H));
  const SV = require(path.join(ROOT, 'scripts', 'stamp_versions.js')), C2 = require(path.join(ROOT, 'scripts', 'check_live.js')).wanted();
  check('16p. the jukebox\'s scripts and stylesheets are stamped like the game\'s, and none is stale', SV.PAGES.includes('jukebox.html') && SV.stamps(H).length >= 9 && SV.stamps(H).every(x => x.want && x.current === x.want));
  check('16q. the check on the live site covers the jukebox, the icons, the pips and the music', ['jukebox.html', 'js/jukebox.js', 'css/jukebox.css', 'assets/tactics/demo.json', 'assets/tactics/icons/g_strike.png', 'assets/tactics/status/weak.png'].every(f => C2.includes(f))
    && tracks.every(t => C2.includes('assets/audio/tactics/music/' + t.file.replace(/\?.*$/, ''))));
}

console.log('17. Foes with art');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css'), man = JSON.parse(read('assets/tactics/manifest.json'));
  const foes = JSON.parse(read('assets/sprites/creatures/foes.json')), sizes = JSON.parse(read('art/tactics/foes/sizes.json'));
  const png = f => { const b = fs.readFileSync(path.join(ROOT, f)); return b.toString('ascii', 1, 4) === 'PNG' ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20) } : null; };
  const keys = Object.keys(foes);
  check('17a. the seven Brigands the owner drew are packed, the Stoat Captain and Redtooth among them: a sheet and a face each', ['rat_cutpurse', 'weasel_slinger', 'fox_footpad', 'polecat_sawbones', 'boar_bruiser', 'stoat_captain', 'redtooth'].every(k => foes[k] && man.creatures[k] && man.creatures[k].file && man.creatures[k].face), keys.join(' '));
  check('17b. a sheet is one row of four frames, one for each way a unit can face on the board, so nothing is mirrored', keys.every(k => { const p = png('assets/sprites/creatures/' + foes[k].file); return p && foes[k].dirs.join() === 'se,sw,ne,nw' && p.w === foes[k].w * 4 && p.h === foes[k].h; }));
  check('17c. each foe stands at the height set for it against a citizen: a rat smaller than a mouse, a boar a third taller', keys.every(k => Math.abs(foes[k].scale * foes[k].tall / 59 - (sizes[k] || 1)) < 0.02)
    && foes.rat_cutpurse.scale * foes.rat_cutpurse.tall < 59 && foes.boar_bruiser.scale * foes.boar_bruiser.tall > 59 * 1.25, keys.map(k => `${k} ${(foes[k].scale * foes[k].tall / 59).toFixed(2)}`).join(', '));
  check('17d. its feet are on its tile: the foot point is inside the frame, near its bottom', keys.every(k => foes[k].foot.x > foes[k].w * 0.25 && foes[k].foot.x < foes[k].w * 0.75 && foes[k].foot.y > foes[k].h * 0.85 && foes[k].foot.y <= foes[k].h));
  check('17e. the screen draws it at that size from that foot, with its health bar over its head', /const z = 0\.62 \* k \* art\.scale, hop = !art\.moving && v\.walking && !still\(\) \? Math\.abs\(Math\.sin\(t \/ 85\)\) \* 3\.5 \* k : 0;/.test(J)
    && /p\.x - art\.foot\.x \* z, p\.y \+ 3 \* k - hop - art\.foot\.y \* z \* breath, art\.w \* z, art\.h \* z \* breath\);/.test(J) && /Math\.max\(30 \* k, \(v\.tall \|\| 34 \* k\) \+ 2 \* k\)/.test(J) && /v\.tall = art\.tall \* z;/.test(J));
  check('17f. a foe with a face shows it in the row of who acts next', /const face = u\.side === 'enemy' \? faceOf\(u\) : portraitOf\(u\);/.test(J) && /\.kwtc-chip\.has-face img \{[^}]*object-fit: cover;/.test(CSS) && keys.every(k => { const p = png('assets/sprites/creatures/' + foes[k].face); return p && p.w === 64 && p.h === 64; }));
  check('17g. the source exports are kept, each with its eight rotations', keys.every(k => ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'].every(d => fs.existsSync(path.join(ROOT, 'art/tactics/foes', k, 'rotations', d + '.png')))));
  const C3 = require(path.join(ROOT, 'scripts', 'check_live.js')).wanted();
  check('17h. the check on the live site covers every foe\'s sheet and face', keys.every(k => C3.includes('assets/sprites/creatures/' + foes[k].file) && C3.includes('assets/sprites/creatures/' + foes[k].face)));
  check('17i. a boss stands as a boss: Redtooth is nearly twice a citizen\'s height, the Captain a quarter taller', foes.redtooth.scale * foes.redtooth.tall > 59 * 1.8 && Math.abs(foes.stoat_captain.scale * foes.stoat_captain.tall / 59 - 1.25) < 0.02);
  const PF = read('scripts/pack_foes.py');
  const walkers = keys.filter(k => foes[k].walk);
  check('17k. each foe that came with a walk has it packed: a sheet with a row of eight frames for each way it goes, feet on the same line', walkers.length === 11 && walkers.every(k => { const wk = foes[k].walk, p = png('assets/sprites/creatures/' + wk.file);
    return p && wk.frames === 8 && p.w === wk.w * wk.frames && p.h === wk.h * wk.foot.length && ['se', 'sw', 'ne', 'nw'].every(d => wk.rows[d] < wk.foot.length) && wk.foot.every(f => f.y === wk.h - 2 && f.x > wk.w * 0.25 && f.x < wk.w * 0.75) && man.creatures[k].walk && man.creatures[k].walk.frames === 8; }));
  check('17l. the first exports walk only to the sides, so the walk east serves both ways right and the walk west both ways left; diagonal walks are used as soon as they are exported', walkers.every(k => foes[k].walk.diagonal === false && foes[k].walk.rows.se === foes[k].walk.rows.ne && foes[k].walk.rows.sw === foes[k].walk.rows.nw && foes[k].walk.rows.se !== foes[k].walk.rows.sw)
    && /src = next\(\(\(c, False\) for c in \(\(long, side\) if sides else \(long,\)\) if frames_of\(folder, anim, c\)\), None\)/.test(PF) && /for anim, name in \(\('walking', 'walk'\), \('idle', 'idle'\)\):/.test(PF));
  check('17m. moving, a foe is drawn in its walk\'s frames; standing, in its idle\'s if it has one', /const m = still\(\) \? null : v\.walking \? a\.walk : a\.idle;/.test(J) && /n = Math\.floor\(\(t \|\| 0\) \/ \(v\.walking \? WALK_MS : IDLE_MS\) \+ \(v\.seed \|\| 0\) \* m\.frames\) % m\.frames;/.test(J)
    && /sx: n \* m\.w, sy: row \* m\.h/.test(J));
  check('17n. with no idle frames it breathes by itself, from the feet up; nothing moves for someone who asked for less motion', /const breath = art\.moving \|\| v\.walking \|\| still\(\) \? 1 : 1 \+ Math\.sin\(t \/ 560 \+ v\.seed \* 6\.3\) \* 0\.014;/.test(J));
  check('17o. the check on the live site covers the walk sheets', walkers.every(k => C3.includes('assets/sprites/creatures/' + foes[k].walk.file)));
  const PACK = ['wolf_raider', 'wolf_bowhunter', 'pack_chieftain', 'greyfeather'];
  check('17p. the Night Pack the owner drew is packed: the Raider, the Bowhunter, the Chieftain and Old Greyfeather, a sheet, a face and a walk each', PACK.every(k => foes[k] && foes[k].walk && man.creatures[k] && man.creatures[k].file && man.creatures[k].face && man.creatures[k].walk));
  check('17q. they stand as the asset list says: a Raider a third taller than a citizen, the Chieftain two thirds, Greyfeather a boss', sizes.wolf_raider === 1.3 && sizes.wolf_bowhunter === 1.25 && sizes.pack_chieftain === 1.65 && sizes.greyfeather === 1.9
    && foes.greyfeather.scale * foes.greyfeather.tall > 59 * 1.8);
  check('17r. standing is never side on: an idle drawn only for the side views is kept in art/ and not packed, so which way a foe faces can be read', PACK.every(k => !foes[k].idle && !man.creatures[k].idle && fs.existsSync(path.join(ROOT, 'art/tactics/foes', k, 'idle', 'east')))
    && /a = animation\(key, folder, anim, f'\{key\}_\{name\}\.png', sides=\(name == 'walk'\)\)/.test(PF));
  check('17s. a side walk missing from an export is the other side\'s, mirrored (the Raider came without its walk west)', foes.wolf_raider.walk.mirrored === true && PACK.filter(k => k !== 'wolf_raider').every(k => foes[k].walk.mirrored === false)
    && !fs.existsSync(path.join(ROOT, 'art/tactics/foes/wolf_raider/walking/west')) && /frames = \[f\.transpose\(Image\.FLIP_LEFT_RIGHT\) for f in frames\]/.test(PF));
  check('17j. a face is one piece: the tip of a blade or a tail that pokes into its square is taken out', /def lone\(im\):/.test(PF) && /face = lone\(s\.crop\(/.test(PF));
}

console.log('18. Knowing and readying: the higher rungs, and the Abilities tab on a citizen');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css'), A = read('js/abilities.js'), ACSS = read('css/abilities.css'), H = read('index.html'), CZ = read('js/citizens.js');
  const w = { console, Math, JSON, Number, String, Array, Object, document: { getElementById() { return null; }, querySelector() { return null; } } }; w.window = w; w.globalThis = w;
  w._kwIsAdmin = () => true;
  // The battle screen's words, as the page borrows them.
  w.KWTactics = { icon: a => '[' + a.key + ']', effectText: a => (a.dmg ? a.dmg + ' damage' : a.block ? a.block + ' block' : ''), reachText: a => 'reach ' + a.max };
  vm.createContext(w); vm.runInContext(A, w);
  const K = w.KWAbilities;
  const ab = (key, name, at, x = {}) => ({ key, name, at, icon: '•', kind: 'attack', desc: name + ' does a thing.', dmg: 10, block: 0, heal: 0, fx: {}, min: 1, max: 1, cooldown: 0, quick: false, uses: null, known: true, school: 'arms', ...x });
  const hearth = ready => ({ cls: 'hearthkeeper', label: 'Hearthkeeper', icon: '🔥', level: 10, school: { key: 'hearth', name: 'Hearth magic', icon: '🔥' },
    abilities: ['h_cinder', 'h_kindle', 'h_ward', 'h_bold', 'h_steady', 'h_ember_ward', 'h_banish'].map((k, i) => ab(k, 'H' + i, i, { school: 'hearth', off: true, dmg: 7, ready: ready.includes(k) })) });
  const archer = ready => ({ cls: 'archer', label: 'Archer', icon: '🏹', level: 4, school: { key: 'archery', name: 'Archery', icon: '🏹' }, abilities: ['a_shoot', 'a_side', 'a_part', 'a_mark'].map((k, i) => ab(k, 'A' + i, i, { school: 'archery', off: true, ready: ready.includes(k) })) });
  const FIVE = ['h_cinder', 'h_kindle', 'h_ward', 'h_bold', 'h_steady'];
  const guard = (x = {}) => ({ citizen: { id: 7, name: 'Hazel <b>' }, cls: 'guard', label: 'Guard', icon: '🛡️', career: 'soldier', level: 10, xp: { into: 30, need: 120 }, school: { key: 'arms', name: 'Arms', icon: '⚔️' },
    abilities: [ab('g_strike', 'Strike', 1), ab('g_shield', 'Shield Up', 1, { cooldown: 1 }), ab('g_cover', 'Cover', 2), ab('g_shove', 'Shove', 4), ab('g_heavy', 'Heavy Blow', 6), ab('g_stand_fast', 'Stand Fast', 8), ab('g_shield_bash', 'Shield Bash', 10)],
    ahead: [ab('g_oath', "Guard's Oath", 13, { known: false }), ab('g_hold_line', 'Hold the Line', 16, { known: false, uses: 1 }), ab('g_hammer', 'Hammer Blow', 20, { known: false })],
    second: { max: 5, strength: 0.75, busy: false, cls: 'hearthkeeper', chosen: null, options: [hearth(FIVE), archer([])] }, ...x });
  const html = K._pageHtml(guard());
  check('18a. the page has three parts: everything of their own school, what is still to learn with its level, and the second school', /⚔️ Arms <span class="kwab-h-sub">7 known: all of them go into battle/.test(html) && /Still to learn/.test(html) && /Second school/.test(html)
    && (html.match(/kwab-row is-locked/g) || []).length === 3 && /<svg class="kwi kwi-lock".*?<\/svg> Level 13/.test(html) && /<svg class="kwi kwi-lock".*?<\/svg> Level 20/.test(html));
  check('18b. it says the class, the level, how far to the next, and what the next level teaches', /Guard · level 10/.test(html) && /style="width:25%"/.test(html) && /Next: <b>Guard&#39;s Oath<\/b> at level 13\./.test(html));
  check('18c. everything of their own is brought: no tick boxes there, each marked brought', (html.match(/<span class="kwab-when is-on"><svg class="kwi kwi-check".*?<\/svg> Brought<\/span>/g) || []).length === 7 && !/data-key="g_strike"/.test(html));
  const wiz = K._pageHtml(guard({ cls: 'wizard', label: 'Wizard', school: { key: 'wild', name: 'Wild magic', icon: '🔮' }, abilities: [ab('v_swing', 'Swing', 1, { school: 'basics', school_name: 'Basics' }), ab('w_spark', 'Spark', 1, { school: 'wild' })] }));
  check('18d. an ability of another school among their own says which: the plain blow is Basics', /🔮 Wild magic/.test(wiz) && /<span class="kwab-when is-on">Basics<\/span>/.test(wiz) && (wiz.match(/<svg class="kwi kwi-check".*?<\/svg> Brought/g) || []).length === 1);
  check('18e. the second school: each old career to choose from, the furthest along first, and None', /up to 5 abilities from an old career, at 75% strength/.test(html) && (html.match(/data-kwab="school"/g) || []).length === 3
    && /value="hearthkeeper" checked/.test(html) && /🔥 Hearth magic<\/b> <i>Hearthkeeper level 10<\/i>/.test(html) && /🏹 Archery<\/b> <i>Archer level 4<\/i>/.test(html) && /value="none"/.test(html) && html.indexOf('value="hearthkeeper"') < html.indexOf('value="archer"'));
  check('18f. its abilities have tick boxes: five ticked, a sixth cannot be, and Save waits for a change', (html.match(/data-kwab="toggle"/g) || []).length === 7 && (html.match(/data-kwab="toggle"[^>]* checked/g) || []).length === 5
    && (html.match(/data-kwab="toggle"[^>]* disabled/g) || []).length === 2 && /5 of 5 chosen/.test(html) && /data-kwab="save" disabled/.test(html) && (html.match(/kwab-row is-ready is-off/g) || []).length === 5);
  const three = K._pageHtml(guard(), { cls: 'hearthkeeper', keys: ['h_kindle', 'h_ward', 'h_banish'] });
  check('18g. with a different choice Save is on; fewer than five is allowed', /3 of 5 chosen/.test(three) && /data-kwab="save">Save</.test(three) && !/data-kwab="toggle"[^>]* disabled/.test(three) && /data-key="h_banish" checked/.test(three));
  const other = K._pageHtml(guard(), { cls: 'archer', keys: ['a_shoot', 'a_side', 'a_part', 'a_mark'] });
  check('18h. another old career shows its own abilities; none shows no list', /value="archer" checked/.test(other) && /data-key="a_mark" checked/.test(other) && !/data-key="h_kindle"/.test(other) && /4 of 5 chosen/.test(other)
    && !/data-kwab="toggle"/.test(K._pageHtml(guard(), { cls: 'none', keys: [] })) && /Nothing from another class/.test(K._pageHtml(guard(), { cls: 'none', keys: [] })) && /data-kwab="save">Save</.test(K._pageHtml(guard(), { cls: 'none', keys: [] }))
    && /data-kwab="save" disabled/.test(K._pageHtml(guard(), { cls: 'hearthkeeper', keys: [] })));
  check('18i. each row says what the ability does in the battle screen\'s own words, how often, and shows the battle\'s picture', /\[g_strike\]/.test(html) && /10 damage · reach 1/.test(html) && /every other turn/.test(html) && /7 damage · reach 1/.test(html)
    && K._pace({ uses: 1 }) === 'once a battle' && K._pace({ uses: 2 }) === 'twice a battle' && K._pace({ cooldown: 2 }) === 'every 3rd turn' && /quick/.test(K._pace({ quick: true, cooldown: 2 })));
  const lone = K._pageHtml(guard({ second: { max: 5, strength: 0.75, busy: false, cls: null, chosen: null, options: [] } }));
  check('18j. someone who has never been anything else is told how a second school comes about', !/data-kwab="school"/.test(lone) && !/kwab-bar/.test(lone) && /has never been anything else/.test(lone) && /changes career keeps what the old class taught them/.test(lone));
  const away = K._pageHtml(guard({ second: { ...guard().second, busy: true } }));
  check('18h2. away at a dungeon the choice cannot be changed', (away.match(/data-kwab="toggle"[^>]* disabled/g) || []).length === 7 && !/data-kwab="save"/.test(away) && /is away at a dungeon\. Abilities are chosen at home\./.test(away) && (away.match(/data-kwab="school"[^>]* disabled/g) || []).length === 3);
  const farmer = K._pageHtml({ citizen: { id: 8, name: 'Oakley' }, cls: 'villager', label: 'Villager', icon: '🧺', career: null, level: 1, xp: { into: 0, need: 0 }, school: { key: 'basics', name: 'Basics', icon: '🪵' },
    abilities: [ab('v_swing', 'Swing', 1, { school: 'basics' }), ab('v_duck', 'Duck', 1, { school: 'basics' }), ab('t_ration', 'Ration', 1, { school: 'field', school_name: 'Fieldcraft' })], ahead: [], second: { max: 5, strength: 0.75, busy: false, cls: null, chosen: null, options: [] } });
  check('18i2. someone with no class is told so, and what a class would teach; their trade\'s trick is Fieldcraft', /Villager/.test(farmer) && /a swing, a duck, and what their trade taught them/.test(farmer) && /would learn ten more/.test(farmer) && />Fieldcraft<\/span>/.test(farmer) && !/Still to learn/.test(farmer));
  check('18j2. names are escaped', lone.includes('Hazel &lt;b&gt;') && !lone.includes('Hazel <b>') && away.includes('Hazel &lt;b&gt;'));
  check('18k. the tab is on every grown citizen\'s page (every battle is on the board), and not on a child\'s', /data-cp="abilities"/.test(K.tabHtml({ id: 7, life_stage: 'adult' })) && K.tabHtml({ id: 7, life_stage: 'child' }) === ''
    && /id="cp-tab-abilities"/.test(K.panelHtml({ id: 7 })) && K.available() === true
    && /\$\{window\.KWAbilities \? KWAbilities\.tabHtml\(c\) : ''\}/.test(CZ) && /\$\{window\.KWAbilities \? KWAbilities\.panelHtml\(c\) : ''\}/.test(CZ));
  w._kwIsAdmin = () => false;
  check('18l. a player who is no admin sees it too', K.available() === true && /data-cp="abilities"/.test(K.tabHtml({ id: 7, life_stage: 'adult' })));
  check('18m. the server is asked what is known and told the second school; nothing is worked out here', /call\(String\(id\)\)/.test(A) && /call\(S\.id \+ '\/second', \{ cls: S\.pick\.cls, keys: S\.pick\.keys \}\)/.test(A) && /'\/api\/tactics\/abilities\/' \+ path/.test(A) && !/\.at\s*<=/.test(A));
  check('18n. the script and its stylesheet are on the page, after the battle screen it borrows from; the stylesheet uses the shared colours only', /<script defer src="\/js\/tactics\.js\?v=h[0-9a-f]{8}"><\/script>[^\n]*\n\s*<script defer src="\/js\/abilities\.js\?v=h[0-9a-f]{8}"><\/script>/.test(H)
    && /<link rel="stylesheet" href="\/css\/abilities\.css\?v=h[0-9a-f]{8}">/.test(H) && !/#[0-9a-fA-F]{3,8}\b/.test(ACSS) && !/rgba?\(/.test(ACSS) && /\.kwab-tick \{[^}]*min-height: var\(--kw-touch\)/.test(ACSS));
  check('18o. the battle screen lends its pictures and words', /loadAssets, icon: ico, effectText, reachText,/.test(J));
  // In a battle.
  check('18p. the ten from the higher rungs have their looks: a bash thuds, rain and hail are arrows, a fireball bursts, a battle cry cheers', /g_shield_bash: 'smash', g_hammer: 'smash', g_hold_line: 'ward_ring',/.test(J) && /a_arrow_rain: 'arrow', a_pin: 'arrow', a_hail: 'arrow',/.test(J)
    && /w_chain: 'spark', w_fireball: 'fireburst',/.test(J) && /h_battle_cry: 'cheer', h_hearthlight: 'ward_ring',/.test(J));
  // Schools in a battle: a tab for the citizen's own and one for their second school.
  {
    const src = J.slice(J.indexOf('  const SCHOOLS = {'), J.indexOf('  function paintPanel() {'));
    const S2 = { tab: {} };
    const fn = new Function('S', src + '; return { tabsOf, tabOf, SCHOOLS };')(S2);
    const own = [{ key: 'v_swing', school: 'basics' }, { key: 'a_shoot', school: 'archery' }], off = [{ key: 'h_kindle', school: 'hearth', off: true }, { key: 'h_ward', school: 'hearth', off: true }];
    const one = fn.tabsOf({ id: 'c1', school: 'archery', abilities: own }), two = fn.tabsOf({ id: 'c2', school: 'archery', second: { school: 'hearth' }, abilities: own.concat(off) });
    check('18q. a citizen with no second school has one tab; with one, two: their own (Basics with it), then the second, marked', one.length === 1 && one[0].name === 'Archery' && one[0].list.length === 2
      && two.length === 2 && two[0].key === 'own' && two[0].list.map(a => a.key).join() === 'v_swing,a_shoot' && two[1].key === 'second' && two[1].name === 'Hearth magic' && two[1].off === true && two[1].list.length === 2);
    const u2 = { id: 'c2', school: 'archery', second: { school: 'hearth' }, abilities: own.concat(off) };
    S2.tab.c2 = 'second';
    check('18q2. their own tab is open until the player opens the other; a foe\'s abilities are one unnamed list', fn.tabOf({ id: 'c9', school: 'arms', abilities: own }).key === 'own' && fn.tabOf(u2).key === 'second'
      && fn.tabsOf({ id: 'e1', abilities: [{ key: 'bite' }] }).length === 1 && Object.keys(fn.SCHOOLS).join() === 'basics,arms,archery,wild,hearth,field,lore');
    check('18q3. the action bar shows the tabs only when there are two, and the open school\'s abilities; 0 swaps school', /const tabsRow = skills\.length > 1 \? `<div class="kwtc-schools" role="tablist"/.test(J) && /tab\.list\.map\(\(x, i\) => slot\(x, i < 9 \? i \+ 1 : '', schoolName\(tab\)\)\)/.test(J)
      && /data-kwt="school" data-school="\$\{t\.key\}"/.test(J) && /k === 'school'/.test(J) && /if \(ev\.key === '0' && mine && !open && tabsOf\(u\)\.filter\(t => !t\.pack\)\.length > 1\)/.test(J) && /\$\{t\.off \? ' <em>¾<\/em>' : ''\}/.test(J));
    check('18q5. the open tab is the one marked (by its key: the tabs are made afresh each time)', /class="kwtc-school\$\{tab && t\.key === tab\.key \? ' is-on' : ''\}"/.test(J) && /aria-selected="\$\{!!tab && t\.key === tab\.key\}"/.test(J));
    check('18q4. an ability from the second school is marked on its slot and in the list shown for a tapped citizen', /\$\{x\.off \? ' is-off' : ''\}\$\{!can\.ok \? ' is-spent' : none \? ' is-idle' : ''\}" data-kwt="ability"/.test(J) && /second school, three-quarters strength/.test(J)
      && /\.kwtc-slot\.is-off \{/.test(CSS) && /\.kwtc-school\.is-on \{/.test(CSS));
  }
  // Mastery (stage B): an ability used enough in battle is ✦ for that citizen.
  {
    const mPage = guard({ mastery: { uses: 25, edge: 1.2 }, abilities: [ab('g_strike', 'Strike', 1, { used: 25, star: true }), ab('g_shield', 'Shield Up', 1, { used: 10, star: false, uses: 2 })] });
    const mh = K._pageHtml(mPage);
    check('18u. the Abilities tab shows how near each ability is to mastery, and a spark on one that is mastered', /Strike <span class="kwab-star"[^>]*><svg class="kwi kwi-spark".*?<\/svg><\/span>/.test(mh) && /<svg class="kwi kwi-spark".*?<\/svg> Mastered: 20% stronger/.test(mh) && /10 of 25 uses to <svg class="kwi kwi-spark".*?<\/svg>/.test(mh) && /style="width:40%"/.test(mh) && /twice a battle/.test(mh) && !/0 times a battle|25 times a battle|10 times a battle/.test(mh)
      && !/kwab-mastery/.test(K._pageHtml(guard())) && !/uses to <svg class="kwi kwi-spark".*?<\/svg>/.test(K._pageHtml(guard({ mastery: { uses: 25, edge: 1.2 } })).split('Still to learn')[1].split('Second school')[0]));
    check('18v. in battle a mastered ability wears a ✦ on its slot and in a tapped citizen\'s list', /\$\{x\.star \? '<b class="kwtc-star" title="Mastered: a fifth stronger">✦<\/b>' : ''\}/.test(J) && /\$\{a\.star \? ' ✦' : ''\}/.test(J) && /\.kwtc-star \{/.test(CSS));
    check('18w. the end screen says what was mastered with this battle, under the citizen, won or lost', /if \(!A\.mastered && b\.mastered && b\.mastered\.length && \(!won \|\| A\.xp\)\)/.test(J) && /Mastered: \$\{esc\(m\.icon \|\| ''\)\} <b>\$\{esc\(m\.name\)\} ✦<\/b> <i>a fifth stronger from now on<\/i>/.test(J)
      && /b\.mastered = d\.mastered && d\.mastered\.length \? d\.mastered : kept\.mastered;/.test(J));
    check('18x. Help says what mastery is', /used about 25 times in battle is <b>mastered<\/b> \(\$\{kwi\('spark'\)\}\): a fifth stronger/.test(read('js/help.js')));
  }
  // Gear (stage C): the kind of weapon and the shield change what abilities do.
  {
    const kinds = [{ key: 'sword', name: 'Sword', says: 'Arms abilities are ready a turn sooner.' }, { key: 'staff', name: 'Staff', says: 'Wild and Hearth magic is a fifth stronger.' }];
    const gp = K._pageHtml(guard({ kinds, gear: { weapon: { key: 'iron_sword', name: 'Iron <Sword>', icon: '⚔️', kind: 'sword', kind_name: 'Sword', says: kinds[0].says }, shield: { key: 'tower_shield', name: 'Tower Shield', icon: '🧱', block: 8, says: 'Arms blocks are 8 stronger.' }, armour: { key: 'chainmail', name: 'Chainmail', icon: '🔗' } } }));
    check('18y. the Abilities tab says what they hold and wear, and what each does', /Gear <span class="kwab-h-sub">what they hold changes what their abilities do/.test(gp) && /<b>Iron &lt;Sword&gt;<\/b> <i>Sword<\/i> Arms abilities are ready a turn sooner\./.test(gp)
      && /<b>Tower Shield<\/b> Arms blocks are 8 stronger\./.test(gp) && /<b>Chainmail<\/b> Takes the edge off every hit\./.test(gp) && gp.indexOf('kwab-gear') < gp.indexOf('all of them go into battle'));
    const none = K._pageHtml(guard({ kinds, gear: null }));
    check('18z. with nothing carried it says so; the guide to every kind is there either way; an older page with no kinds shows no gear part', /carries nothing that changes a fight/.test(none) && /<summary>What each kind of weapon does<\/summary>/.test(none) && (none.match(/<li><b>(Sword|Staff|Shield)<\/b>/g) || []).length === 3
      && /read the school of an ability, not the class/.test(none) && !/kwab-kinds/.test(K._pageHtml(guard())));
    const src = J.slice(J.indexOf('  function gearBits(u) {'), J.indexOf('  function unitCard(u, v) {'));
    const gearLine = new Function('esc', src + '; return gearLine;')(x => String(x).replace(/</g, '&lt;'));
    check('18A. in battle a citizen\'s card names what they hold; the words for what it does are in its title and in the tapped list', /🪄 Oak Staff/.test(gearLine({ gear: { weapon: { name: 'Oak Staff', icon: '🪄', says: 'Wild and Hearth magic is a fifth stronger.' }, shield: { name: 'Buckler', icon: '🛡️', says: 'Arms blocks are 3 stronger.' } } }))
      && /title="Wild and Hearth magic is a fifth stronger\."/.test(gearLine({ gear: { weapon: { name: 'Oak Staff', icon: '🪄', says: 'Wild and Hearth magic is a fifth stronger.' } } })) && gearLine({}) === '' && gearLine({ gear: { armour: { name: 'Mail' } } }) === ''
      && /\$\{gearLine\(u\)\}<\/div><\/div>`;/.test(J) && /class="kwtc-kit-a is-gear"/.test(J));
    check('18B. a dagger\'s blow from behind is forecast at its own worth', /from behind \(\+\$\{Math\.round\(\(\(a\.back \|\| 1\.5\) - 1\) \* 100\)\}%\)/.test(J));
    const EN = read('js/tactics-engine.js');
    check('18C. the rules: an ability may carry its own worth for a blow from behind, else half as much again', /d \*= side === 'back' \? \(a\.back \|\| RULES\.BACK\) : side === 'side' \? RULES\.FLANK : 1;/.test(EN));
    check('18D. Help says that what is carried matters', /a longbow reaches further, a hammer hits harder and slows its wielder, a polearm strikes two tiles away, a dagger doubles a blow from behind, a staff strengthens Wild magic, an ember lantern strengthens Hearth magic, a shield strengthens a block/.test(read('js/help.js')));
  }
  // The Attack (2026-11-27): its own button, apart from the abilities; two hands; the ember lantern.
  {
    const src = J.slice(J.indexOf('  const SCHOOLS = {'), J.indexOf('  function paintPanel() {'));
    const fn = new Function('S', src + '; return { tabsOf, tabOf, attackOf };')({ tab: {} });
    const unit = { id: 'c1', school: 'arms', second: { school: 'hearth' }, abilities: [{ key: 'g_strike', school: 'arms', attack: true }, { key: 'g_shield', school: 'arms' }, { key: 'h_kindle', school: 'hearth', off: true }] };
    check('18E. a citizen\'s Attack is found apart from their abilities, and is in no tab', fn.attackOf(unit).key === 'g_strike' && fn.tabsOf(unit)[0].list.map(a => a.key).join() === 'g_shield' && fn.tabsOf(unit)[1].list.map(a => a.key).join() === 'h_kindle'
      && fn.attackOf({ abilities: [{ key: 'bite' }] }) === null && fn.attackOf(null) === null);
    check('18F. the bar begins with the Attack: a slot of its own, edged in gold, whose card says what it is and does', /class="kwtc-slot\$\{x\.attack \? ' kwtc-attack' : ''\}/.test(J)
      && /\(atk \? slot\(atk, 'A', 'Attack'\) \+ sep : ''\)/.test(J) && /x\.attack \? `Attack: \$\{x\.name\}` : x\.name/.test(J) && /`<div class="kwtc-attack-row kwtc-cmds" role="group" aria-label="What to do this turn">`/.test(J) && /\.kwtc-slot\.kwtc-attack \{/.test(CSS));
    check('18F2. the bar is a row of pictures: the Attack, the open school\'s abilities, Defend and the pack; the pack opens in the row\'s place with a way back; each says what it does in a card', ['data-kwt="ability" data-key=', "plain('defend', ''", "plain('menu', ' data-menu=\"items\"'", "plain('menu', ' data-menu=\"\"', '←'"].every(x => J.includes(x))
      && /function menuOf\(u\) \{\s+if \(!u\) return '';\s+if \(S\.menu\.id !== u\.id\) S\.menu = \{ id: u\.id, key: '' \};/.test(J) && /\.kwtc-slot \{\s+position: relative; flex: none; width: 60px; height: 60px;/.test(CSS)
      && /const tipHtml = \(icon, title, sub, text, facts\) => `<span class="kwtc-note-tip" role="tooltip">/.test(J) && /\.kwtc-tipbox\.is-act \{/.test(CSS) && /\.kwtc-slot \{ width: 46px; height: 46px; \}/.test(CSS));
    check('18F3. Defend: says how much block it gives, is closed once the action is used, asks which way to face, and is sent as a defended end of turn', /\[`🛡 \+\$\{guard\} block`, 'ends the turn'\], !!st\.turn\.acted\)/.test(J)
      && /else if \(k === 'defend'\) \{ S\.defend = true; sfx\('select'\); askFacing\(\); \}/.test(J) && /const defend = !!S\.defend && !S\.state\.turn\.acted; S\.defend = false;/.test(J) && /\$\{S\.defend \? '🛡️ Defend facing this way' : 'End turn facing this way'\}/.test(J)
      && /DEFEND: 0\.08, DEFEND_MIN: 3/.test(read('js/tactics-engine.js')) && /function endTurn\(state, face, defend\) \{/.test(read('js/tactics-engine.js')));
    check('18F4. 1 to 9 choose from the row (the pack\'s while it is open), I opens the pack, D defends, E ends the turn, F changes the pace', /\(ev\.key === 'i' \|\| ev\.key === 'I'\)/.test(J) && /\(ev\.key === 'd' \|\| ev\.key === 'D'\) && !st\.turn\.acted/.test(J) && /if \(\/\^\[1-9\]\$\/\.test\(ev\.key\) && mine\) \{ const lt = listTab\(u\)/.test(J) && /if \(ev\.key === 'f' \|\| ev\.key === 'F'\) \{ ev\.preventDefault\(\); nextSpeed\(\); \}/.test(J));
    check('18G. A is the Attack\'s key; a tapped citizen\'s list names their Attack first', /if \(\(ev\.key === 'a' \|\| ev\.key === 'A'\) && u && u\.side === 'player' && attackOf\(u\)\) \{ ev\.preventDefault\(\); choose\(attackOf\(u\)\.key\); \}/.test(J)
      && /<span class="kwtc-kit-a is-attack">\$\{ico\(lookAtk\)\} <b>Attack/.test(J));
    const atk = ab('g_strike', 'Strike', 1, { attack: true, dmg: 17 });
    const page = K._pageHtml(guard({ attack: atk }));
    check('18H. the Abilities tab shows the Attack on its own, before the abilities, and says whose it is', /Attack <span class="kwab-h-sub">a fighter&#39;s: it hits well|Attack <span class="kwab-h-sub">a fighter's: it hits well/.test(page) && /kwab-row is-ready is-attack/.test(page) && />Always<\/span>/.test(page)
      && page.indexOf('is-attack') < page.indexOf('all of them go into battle') && /their craft is magic: a blow from them is a feeble thing/.test(K._pageHtml(guard({ cls: 'wizard', attack: atk })))
      && /a swing with whatever is to hand/.test(K._pageHtml(guard({ cls: 'villager', attack: atk }))) && !/is-attack/.test(K._pageHtml(guard())));
    const kinds = [{ key: 'hammer', name: 'Hammer', says: 'Blows land a quarter harder.', hands: 2 }, { key: 'lantern', name: 'Lantern', says: 'Hearth magic is a fifth stronger.', hands: 1 }];
    const gp = K._pageHtml(guard({ kinds, gear: null }));
    check('18I. the guide marks the kinds that take two hands, and says a shield does not go with them', /<li><b>Hammer<\/b> <i>two hands<\/i> Blows land a quarter harder\.<\/li>/.test(gp) && /<li><b>Lantern<\/b> Hearth magic is a fifth stronger\.<\/li>/.test(gp) && /Not with a weapon that takes two hands\./.test(gp)
      && /a lantern helps a Guard&#39;s borrowed healing|a lantern helps a Guard's borrowed healing/.test(gp));
    check('18I2. a shield left on the back by a two-handed weapon is named as doing nothing', /On their back/.test(K._pageHtml(guard({ kinds, gear: { weapon: { name: 'Halberd', kind_name: 'Polearm', says: 'x' }, idle: { name: 'Tower Shield', icon: '🧱', says: 'On their back: no shield goes with a weapon that takes two hands.' } } }))));
    check('18J. equipping says when a shield or a two-handed weapon went back to the stores', /if \(d\.note && typeof showBuildToast === 'function'\) showBuildToast\(d\.note, 'success'\);/.test(read('js/inventory.js')));
    check('18K. Help: everyone has an Attack; a caster\'s is feeble; two hands, no shield', /Everyone also has an <b>Attack<\/b>, first in the bar/.test(read('js/help.js')) && /can only manage a feeble knock/.test(read('js/help.js')) && /take two hands, so no shield goes with them/.test(read('js/help.js')));
  }
  // Study and the passive slot (stage D).
  {
    const st = (x = {}) => ({ citizen: { id: 7, name: 'Hazel <b>' }, building: { type: 'watchtower', name: 'Watchtower', level: 2, seats: 2, used: 1 }, level: 6, wealth: 500, studying: null, passive: 'brace',
      passives: [{ key: 'brace', name: 'Brace', icon: '🧱', says: 'The first hit they take each round does a third less.' }, { key: 'sure_footed', name: 'Sure-footed', icon: '🥾', says: 'Jumps one step higher.' }],
      lessons: [{ key: 'brace', kind: 'passive', name: 'Brace', icon: '🧱', says: 'First hit a third less.', tier: 1, hours: 2, wealth: 50, need_level: 3, need_building: 1, state: 'known', why: null },
        { key: 'c_second_wind', kind: 'ability', name: 'Second Wind', icon: '💨', says: 'Heal yourself.', tier: 1, hours: 2, wealth: 50, need_level: 3, need_building: 1, state: 'open', why: null },
        { key: 'c_cleave', kind: 'ability', name: 'Cleave', icon: '🪓', says: 'A wide swing.', tier: 2, hours: 6, wealth: 150, need_level: 8, need_building: 2, state: 'locked', why: 'Needs class level 8.' }], ...x });
    const now = Date.parse('2026-11-27T12:00:00Z'), at = sec => new Date(now + sec * 1000).toISOString();
    const sh = K._studyHtml(st(), now);
    check('18L. the Study part names the building, its level and its seats, and lists each lesson: known, open with a button and its cost, or closed with the reason', /Study <span class="kwab-h-sub">at the Watchtower · level 2 · 1 of 2 seats taken/.test(sh)
      && /kwab-lesson is-known/.test(sh) && /<svg class="kwi kwi-check".*?<\/svg> Known/.test(sh) && /data-kwab="study" data-key="c_second_wind">Study <span class="kwab-cost">2 hours · 50 wealth<\/span>/.test(sh) && /<svg class="kwi kwi-lock".*?<\/svg> Needs class level 8\./.test(sh)
      && (sh.match(/data-kwab="study"/g) || []).length === 1 && /Cleave <i class="kwab-kind">Ability<\/i>/.test(sh) && /Brace <i class="kwab-kind">Passive<\/i>/.test(sh) && /6 hours · 150 wealth/.test(sh));
    const going = K._studyHtml(st({ studying: { key: 'c_second_wind', name: 'Second Wind', done_at: at(5530) } }), now);
    check('18M. while a lesson is under way: what, a countdown, that they carry on as normal, and a way to stop with the fee back', /Studying <b>Second Wind<\/b>: done in <b class="kwab-clock" data-kwab-clock="[^"]+">1:32:10<\/b>/.test(going) && /They carry on as normal/.test(going)
      && /data-kwab="study-stop">Stop \(the fee comes back\)</.test(going) && K._untilWords(at(65), now) === '1:05' && K._untilWords(at(-5), now) === 'now');
    check('18N. no building: it says to build one; a villager has no Study part', /The town has no Watchtower\. Build one/.test(K._studyHtml(st({ building: { type: 'watchtower', name: 'Watchtower', level: 0, seats: 0, used: 0 } }), now))
      && K._studyHtml(st({ building: null }), now) === '' && K._studyHtml(null, now) === '' && /Hazel &lt;b&gt;/.test(K._studyHtml(st({ building: { type: 'watchtower', name: 'Watchtower', level: 0, seats: 0, used: 0 } }), now)));
    const ph = K._passiveHtml(st());
    check('18O. the Passive part: the ones learned to choose among, the one carried marked, and None', /Passive <span class="kwab-h-sub">one always-on trait in battle/.test(ph) && (ph.match(/data-kwab="passive"/g) || []).length === 3 && /value="brace" checked/.test(ph)
      && /🥾 Sure-footed<\/b> <i>Jumps one step higher\.<\/i>/.test(ph) && /value="none"/.test(ph) && /value="none" checked/.test(K._passiveHtml(st({ passive: null })))
      && /None yet\. Passives are learned by study at the Watchtower\./.test(K._passiveHtml(st({ passives: [] }))) && K._passiveHtml(null) === '');
    const whole = K._pageHtml(guard(), null, st());
    check('18P. both parts are on the Abilities tab, between what is still to learn and the second school', whole.indexOf('Still to learn') < whole.indexOf('kwab-passives') && whole.indexOf('kwab-passives') < whole.indexOf('kwab-lesson') && whole.indexOf('kwab-lesson') < whole.indexOf('Second school')
      && !/kwab-lesson/.test(K._pageHtml(guard())));
    check('18Q. the server is asked and told; nothing about study is worked out here', /apiFetch\('\/api\/tactics\/study\/' \+ path/.test(A) && /study\('', \{ lesson: st\.getAttribute\('data-key'\) \}/.test(A) && /study\('cancel', \{\}/.test(A)
      && /study\('passive', \{ key: pa\.value === 'none' \? null : pa\.value \}/.test(A) && /Promise\.all\(\[call\(String\(id\)\), studyCall\(String\(id\)\)/.test(A));
    check('18R. the countdown ticks once a second and reads the page again when the lesson is done; a live event does too', /setInterval\(tick, 1000\)/.test(A) && /if \(t === 'now' && !S\.busy && S\.id\)/.test(A) && /ev\.type !== 'study_done'/.test(A)
      && /study_done\(ev\) \{ if \(global\.KWAbilities && global\.KWAbilities\.onEvent\) global\.KWAbilities\.onEvent\(ev\); \}/.test(read('js/realtime.js')));
    const src2 = J.slice(J.indexOf('  function gearBits(u) {'), J.indexOf('  function unitCard(u, v) {'));
    const gl = new Function('esc', src2 + '; return gearLine;')(x => String(x).replace(/</g, '&lt;'));
    check('18S. in battle a citizen\'s card names their passive; a tapped citizen\'s list says what it does', /<span class="kwtc-passive" title="Strikes back\.">↩️ Counter<\/span>/.test(gl({ passive_info: { name: 'Counter', icon: '↩️', says: 'Strikes back.' } }))
      && /Oak Staff<\/span> · <span class="kwtc-passive"/.test(gl({ gear: { weapon: { name: 'Oak Staff', icon: '🪄', says: 'x' } }, passive_info: { name: 'Focus', icon: '🔆', says: 'y' } })) && gl({}) === '' && /Passive: \$\{esc\(look\.passive_info\.says/.test(J));
    const EN2 = read('js/tactics-engine.js');
    check('18T. the rules: Brace takes a third off the first hit of a round; Counter strikes back once a round at half strength and never fells; both are ready again at the unit\'s turn', /BRACE: 2 \/ 3, COUNTER: 0\.5/.test(EN2)
      && /const braced = t\.passive === 'brace' && !t\.braced;/.test(EN2) && /\(\(v\.passive === 'counter' && !v\.countered\) \|\| v\.riposte\) && isBlow\(a\) && foeOf\(u, v\) && Math\.abs\(u\.x - v\.x\) \+ Math\.abs\(u\.y - v\.y\) === 1/.test(EN2)
      && /n = Math\.min\(c\.dmg, u\.hp - 1\)/.test(EN2) && /if \(u\.braced\) u\.braced = false;\n\s+if \(u\.countered\) u\.countered = false;/.test(EN2));
    check('18U. a counter and a braced hit are shown on the board', /ev\.type === 'counter'\) \{[^}]*float\(v, 'Counter!'/.test(J) && /if \(ev\.braced\) float\(v, 'Braced'/.test(J));
    check('18V. Dev Tools can finish every lesson being studied', /data-kwt-dev="study">📖 Finish studies now</.test(J) && /apiFetch\('\/api\/tactics\/admin\/study\/finish', \{ method: 'POST' \}\)/.test(J));
    const lore = K._pageHtml(guard({ kinds: [], gear: null, research: [{ key: 'fletching', name: 'Fletching', icon: '🏹', says: 'Archery reaches one tile further.' }] }));
    check('18X. what the town has researched for battle is named on the tab, as from the Library', /<b>Fletching<\/b> <i>from the Library<\/i> Archery reaches one tile further\./.test(lore) && !/kwab-lore/.test(K._pageHtml(guard({ kinds: [], gear: null })))
      && /Library's <b>Battlecraft<\/b> research helps the whole town in battle/.test(read('js/help.js')));
    const sigPage = K._pageHtml(guard({ abilities: [ab('g_shield', 'Shield Up', 1), ab('g_shove', 'Shove', 4, { signature: true, taught_by: 'Hazel <i>' })] }));
    check('18Y. a family signature is marked on the Abilities tab, with who taught it', /Shove <span class="kwab-sig"[^>]*><svg class="kwi kwi-crest".*?<\/svg><\/span>/.test(sigPage) && /A family signature, taught by Hazel &lt;i&gt;: theirs for life, whatever work they take up\./.test(sigPage) && /><svg class="kwi kwi-crest".*?<\/svg> Signature<\/span>/.test(sigPage)
      && (sigPage.match(/<svg class="kwi kwi-crest".*?<\/svg> Signature/g) || []).length === 1);
    check('18Z2. in battle it wears the same mark; Dev Tools can hand signatures down', /x\.signature \? `<b class="kwtc-sig" title="Their family's signature/.test(J) && /\$\{a\.signature \? ' ⚜' : ''\}/.test(J)
      && /data-kwt-dev="sigs">⚜ Hand down family signatures</.test(J) && /apiFetch\('\/api\/tactics\/admin\/signatures', \{ method: 'POST' \}\)/.test(J) && /their family's <b>signature<\/b> \(\$\{kwi\('crest'\)\}\)/.test(read('js/help.js')));
    // Village lore (stage G).
    {
      const DJ = read('js/diplomacy.js');
      const fn = new Function('document', 'citizensData', DJ.slice(DJ.indexOf('function _teachingHtml(npcId, t) {'), DJ.indexOf('async function diplomacyTeachLore')) + '; return _teachingHtml;')({}, [{ id: 3, name: 'Ivy <b>', life_stage: 'adult' }, { id: 4, name: 'Pip', life_stage: 'child' }, { id: 5, name: 'Bram', life_stage: 'adult', dungeon: { name: 'x' } }]);
      const ability = { key: 'l_riptide', name: 'Riptide', icon: '🌊', says: 'Knocks a foe back.' };
      const far = fn(9, { allied: false, ability, fee: 200, every_days: 7, needs_trust: 71, available: false, next_at: null });
      const ally = fn(9, { allied: true, ability, fee: 200, every_days: 7, needs_trust: 71, available: true, next_at: null });
      const done = fn(9, { allied: true, ability, fee: 200, every_days: 7, needs_trust: 71, available: false, next_at: '2026-12-05T10:00:00Z' });
      check('18Z3. a village\'s window says what it teaches; below Allied, that it is something to work towards', /<svg class="kwi kwi-home".*?<\/svg> Village lore/.test(far) && /<b>🌊 Riptide<\/b> Knocks a foe back\./.test(far) && /At Allied trust \(71\) this village will teach it/.test(far) && !/data-lore-teach/.test(far));
      check('18Z4. Allied: choose a grown citizen who is home, and Teach for the fee; once taught, when they will teach again', /data-lore-pick="9"/.test(ally) && /<option value="3">Ivy &lt;b&gt;<\/option>/.test(ally) && !/Pip|Bram/.test(ally)
        && /data-lore-teach="9"[^>]*>Teach \(200 wealth\)</.test(ally) && /<svg class="kwi kwi-check".*?<\/svg> Taught one of yours\. They will teach again on /.test(done) && !/data-lore-teach/.test(done) && fn(9, null) === '');
      check('18Z5. the lesson is asked of the server, and the section is drawn again from its answer', /apiFetch\(`\/api\/diplomacy\/\$\{npcId\}\/teach`, \{ method: 'POST'/.test(DJ) && /box\.outerHTML = _teachingHtml\(npcId, data\.teaching\)/.test(DJ) && /\$\{_teachingHtml\(npcId, data\.teaching\)\}/.test(DJ));
      const lorePage = K._pageHtml(guard({ abilities: [ab('g_shield', 'Shield Up', 1), ab('c_rally', 'Rally', 1, { lore: true, school: 'lore', school_name: 'Village lore', taught_by: 'Mossford' })] }));
      check('18Z6. village lore is marked on the Abilities tab and in battle, with the village that taught it', /Village lore, taught at Mossford: theirs for life/.test(lorePage) && /><svg class="kwi kwi-home".*?<\/svg> Village lore<\/span>/.test(lorePage) && /x\.lore \? `<b class="kwtc-sig" title="Village lore\$\{x\.taught_by \? ': taught at '/.test(J)
        && /lore: \['Village lore', '🏡'\]/.test(J) && /An <b>Allied village<\/b> will teach one of your citizens its <b>lore<\/b>/.test(read('js/help.js')));
    }
    check('18W. Help says where to study and that one passive is carried', /can <b>study<\/b> at the Watchtower/.test(read('js/help.js')) && /carries one passive at a time/.test(read('js/help.js')));
  }
  check('18r. a level that teaches an ability says so on the victory screen', /Learned: \$\{esc\(x\.icon \|\| ''\)\} <b>\$\{esc\(x\.name\)\}<\/b>/.test(J));
  check('18s. a burst that reaches two tiles says so', /a\.radius > 1 \? `and all within \$\{a\.radius\} of them` : 'and those beside'/.test(J));
  const C4 = require(path.join(ROOT, 'scripts', 'check_live.js')).wanted();
  check('18t. the check on the live site covers the new script and stylesheet', C4.includes('js/abilities.js') && C4.includes('css/abilities.css'));
}

console.log('19. A quest\'s battle is fought on the board; the cards are gone');
{
  const J = read('js/tactics.js'), B = read('js/battles.js'), H = read('index.html'), RT = read('js/realtime.js');
  // The Battles list.
  const el = { innerHTML: '' };
  const toasts = [];
  const w = { console, Math, JSON, Number, String, Array, Object, Date, Promise, setInterval() { return 1; }, clearInterval() {}, setTimeout() { return 1; }, showToastNotification: m => toasts.push(m),
    document: { readyState: 'complete', getElementById: id => (id === 'battles-list' ? el : null), addEventListener() {}, createElement: () => ({ style: {}, appendChild() {}, querySelector: () => null }), body: { appendChild() {} } } };
  w.window = w; w.globalThis = w;
  vm.createContext(w); vm.runInContext(B, w);
  const K = w.KWBattles;
  const battle = (x = {}) => ({ id: 7, quest_title: 'Gather herbs', quest_icon: '🌿', citizen_name: 'Ivy', combat_encounter: ['night_wolf'], combat_trigger_at: new Date().toISOString(), board_battle: null, board_foes: ['Wolf Raider'], ...x });
  const list = b => { K._renderList([b || battle()]); return el.innerHTML; };
  check('19a. a waiting battle has one button, Engage, and a way to give it up', (list().match(/class="bm-engage/g) || []).length === 1 && /onclick="engageBattle\(7\)"><svg class="kwi kwi-battles".*?<\/svg> Engage</.test(list()) && /onclick="forfeitBattle\(7\)"/.test(list()) && !/With cards|bm-board/.test(list()));
  check('19b. one already begun offers the way back to it', /onclick="engageBattle\(7\)"><svg class="kwi kwi-battles".*?<\/svg> Back to the battle</.test(list(battle({ board_battle: 31 }))));
  check('19c. the list names the foes of the board, not the old creatures', /has encountered Wolf Raider/.test(list()) && /has encountered Night Wolf/.test(list(battle({ board_foes: [] }))));
  check('19d. the battle is asked of the server for that quest, then opened on the board by its number', /apiFetch\('\/api\/tactics\/quest\/' \+ questRunId, \{ method: 'POST' \}\)/.test(B) && /await global\.KWTactics\.openById\(d\.battle\.id\);/.test(B));
  check('19e. startBattleFromQuest is the one way in, for the list, a camp assault and a sally', typeof w.startBattleFromQuest === 'function' && /global\.startBattleFromQuest = startBattleFromQuest;/.test(B)
    && /startBattleFromQuest\(data\.quest_run_id\)/.test(read('js/main.js')) && /global\.startBattleFromQuest\(runId\)/.test(read('js/raids.js')));
  K.onSpoils({ items: [{ name: 'Iron Ore', icon: '⛏️', qty: 2 }] });
  check('19f. a fight decided for the player says what it left in the stores', toasts.length === 1 && /From the fight: ⛏️ Iron Ore ×2/.test(toasts[0]) && /battle_spoils\(ev\) \{ if \(global\.KWBattles && global\.KWBattles\.onSpoils\) global\.KWBattles\.onSpoils\(ev\); \}/.test(RT));
  check('19g. the battle report names who was fought on the board', /data\.foes && data\.foes\.length \? data\.foes : \(data\.encounter \|\| \[\]\)\.map\(_titleCase\)/.test(B));
  // The battle screen.
  check('19h. what became of the quest comes with the answer to the last choice', /if \(d\.quest\) b\.quest = d\.quest;/.test(J));
  check('19i. won: what it paid, who came back better, and that the quest goes on', /found\.textContent = \(bits\.length \? `Won: \$\{bits\.join\(', '\)\}\. ` : ''\) \+ \(better\.length \? `\$\{better\.join\(' and '\)\} came back a better fighter\. ` : ''\) \+ 'The quest goes on\.';/.test(J));
  check('19j. lost: the quest has failed', /inQuest \? 'The party is driven off, and the quest has failed\.'/.test(J));
  check('19k. a quest\'s battle is fought once: the only button leads back to the town', /\(inQuest\n\s+\/\/ A quest's battle is fought once: the way on is back to the town\.\n\s+\? `<button type="button" class="kw-btn primary" data-kwt="close">Back to the town<\/button>`/.test(J));
  check('19l. ✕ only steps away from it: the quest still waits on its battle', /if \(!inDungeon && !inQuest && b && b\.id && S\.state && !E\(\)\.over\(S\.state\)\)/.test(J));
  check('19m. back in the town the quest, the Battles list, the stores and the citizens are read again', /for \(const fn of \['refreshBattleBadge', 'refreshActiveQuests', 'refreshResources', 'loadCitizens'\]\)/.test(J));
  // The cards are gone.
  const gone = ['js/cards.js', 'js/card-admin.js', 'js/card-combat.js', 'js/card-definitions.js', 'js/card-engine.js', 'js/card-formula.js', 'js/card-hand-ui.js', 'js/card-registry.js', 'js/combat-engine.js', 'js/combat-ui.js', 'js/deck-builder.js',
    'css/card-admin.css', 'css/card-hand-ui.css', 'css/deck-feedback.css'];
  check('19n. the card battler is deleted: its engine, hand, battle screen, deck builder, collection and editor', gone.every(f => !fs.existsSync(path.join(ROOT, f))), gone.filter(f => fs.existsSync(path.join(ROOT, f))).join());
  const srcs = fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js')).map(f => read('js/' + f)).join('\n');
  check('19o. nothing on the page or in a script asks for them', !/card-hand-ui|deck-builder|combat-ui\.js|combat-engine\.js|card-engine|card-registry|deck-feedback/.test(H) && !/id="nav-decks"/.test(H)
    && !/openDeckBuilder|KWCards\b|CardHandUI|CombatEngine\b|\/api\/decks|\/api\/cards\b|\/api\/card-admin|\/api\/combat\/(engage|action|resolve)/.test(srcs));
  check('19p. Dev Tools has no switch for it any more: there is nothing to switch', !/quests-switch|data-kwt-dev="quests"/.test(J));
  const C5 = require(path.join(ROOT, 'scripts', 'check_live.js')).wanted();
  check('19q. the check on the live site no longer expects the card scripts', !C5.some(f => gone.includes(f)) && C5.includes('js/battles.js'));
}

console.log('20. The board itself: ground, cover, the season, hiding, and placing the party');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css');
  // The rules (the server's scripts/tactics_ground_test.js proves them at length; here, that the browser's copy has them).
  const kinds = k => ({ w: 6, h: 6, land: 'plains', season: 'summer', tiles: Array.from({ length: 36 }, (_, i) => ({ h: 0, t: k[(i % 6) + ',' + Math.floor(i / 6)] || 'grass' })) });
  const st = battle([man('a', { move: 3 })], [man('x', { agility: 1 })], kinds({ '1,0': 'mire', '3,3': 'tree', '0,4': 'leaves' }));
  put(st, 'a', 0, 0); put(st, 'x', 3, 4, 's');
  const R = E.reach(st, E.unit(st, 'a'));
  check('20a. slow ground takes two steps to walk into', E.stepCost({ t: 'mire' }) === 2 && E.stepCost({ t: 'snow' }) === 2 && E.stepCost({ t: 'shallows' }) === 2 && E.stepCost({ t: 'ice' }) === 1 && R.get('1,0').cost === 2 && R.get('0,1').cost === 1);
  const bow = strike({ key: 'shoot', max: 4, dmg: 40 }), a = E.unit(st, 'a'), x = E.unit(st, 'x');
  put(st, 'a', 3, 0);
  const covered = E.hitOf(st, a, bow, x, 1); put(st, 'a', 0, 4);
  const open = E.hitOf(st, a, bow, x, 1);
  check('20b. a tree on the side a shot comes from takes a quarter off it', covered.cover === true && open.cover === false && E.RULES.COVER === 0.75 && E.forecast(st, a, bow, 3, 4)[0].cover === false);
  check('20c. a map is made for a season: winter has ice and snow and no water, autumn has leaves, spring keeps one ford',
    (() => { const w = E.makeMap(11, 'river', 8, 8, 'winter'), au = E.makeMap(11, 'forest', 8, 8, 'autumn'), sp = E.makeMap(11, 'river', 8, 8, 'spring'), su = E.makeMap(11, 'river', 8, 8, 'summer'); const n = (m, k) => m.tiles.filter(t => t.t === k).length;
      return n(w, 'water') === 0 && n(w, 'ice') > 0 && n(w, 'snow') === 5 && n(au, 'leaves') > 0 && n(su, 'shallows') === 2 && n(sp, 'shallows') <= 1 + 2 && w.season === 'winter' && E.makeMap(11, 'river').season === 'summer'; })());
  const h = battle([man('a', { agility: 90 })], [man('x', { agility: 1, abilities: [bow] })], kinds({ '2,3': 'leaves' }));
  put(h, 'a', 2, 3); put(h, 'x', 2, 0);
  const ev = E.endTurn(h);
  check('20d. still on fallen leaves, a unit is hidden: a foe further off than a tile cannot single it out', E.unit(h, 'a').hidden === true && ev.some(e => e.type === 'hide') && E.touched(h, E.unit(h, 'x'), bow, 2, 3).length === 0);
  const p = E.createBattle({ seed: 5, map: flat(), place: true, party: [man('a'), man('b')], enemies: [man('x', { agility: 99 })] });
  const before = [E.unit(p, 'a').x, E.unit(p, 'a').y];
  check('20e. a battle may begin with placing: nobody\'s turn, the party\'s two rows, and one choice that begins it', p.status === 'placing' && E.current(p) === null && E.zone(p).length === 16 && E.apply(p, { t: 'end' }) === null
    && E.place(JSON.parse(JSON.stringify(p)), { a: [0, 0] }) === null && !!E.apply(p, { t: 'place', at: { a: [0, 7] } }) && p.status === 'active' && E.unit(p, 'a').x === 0 && E.unit(p, 'a').y === 7 && before.join() !== '0,7');
  // The screen.
  check('20f. the season is on the title and colours the ground and the trees', /\$\{placeOf\(\)\[1\]\} \$\{esc\(placeOf\(\)\[0\]\)\}/.test(J) && /const placeOf = \(\) => lairOf\(\) \|\| SEASON\[seasonOf\(\)\];/.test(J) && /SEASON_GROUND\[season\]/.test(J) && /const blobs = TREE\[seasonOf\(\)\] \|\| TREE\.summer;/.test(J));
  check('20g. every kind of ground the rules know is drawn and has its words', Object.keys(E.SLOW).concat(['ice', 'bridge']).filter(k => k !== 'bramble').every(k => new RegExp('\\b' + k + ':\\s+\\{ top:').test(J)) && /else if \(t\.t === 'bramble'\)/.test(J)
    && ['tree', 'rock', 'water', 'shallows', 'mire', 'snow', 'ice', 'leaves', 'tent', 'crate', 'barrel', 'fire', 'bramble', 'rapids', 'bridge'].every(k => new RegExp('\\b' + k + ': \\[\'').test(J)));
  check('20h. tapping ground says what it does, and so does "Walk here?"', /function groundNote\(x, y\)/.test(J) && /Walk here\?\$\{note \?/.test(J) && /Beside cover: a quarter less/.test(J));
  check('20i. a forecast and a hit both say when the target is in cover; a hidden unit is drawn half seen and its card says so', /l\.cover \? ', in cover \(−25%\)' : ''/.test(J) && /if \(ev\.cover\) float\(v, 'In cover'/.test(J) && /\* \(v\.hidden \? 0\.5 : 1\)/.test(J) && /🍂 Hidden<\/span>/.test(J) && /ev\.type === 'hide'/.test(J));
  check('20j. placing: tap one of yours then a tile, or two of yours to change places; the tiles allowed are tinted', /function placeTap\(x, y\)/.test(J) && /if \(!S\.demo && st\.status === 'placing'\) return placeTap\(x, y\);/.test(J) && /for \(const z of e\.zone\(st\)\) \{ add\(z\.x, z\.y, TINT\.move\); S\.range\.add\(z\.x \+ ',' \+ z\.y\); \}/.test(J) && /change places/.test(J));
  check('20k. nothing is sent until Start, which is the battle\'s first choice and carries where everyone stands', /const at = placesOf\(st\), ev = e\.place\(st, \{\}\);/.test(J) && /send\(\{ t: 'place', at \}\);/.test(J) && /data-kwt="place-go"/.test(J) && /data-kwt="place-reset"/.test(J));
  check('20l. a battle that begins with placing waits for it; put back by the server, it waits again', /if \(st\.status === 'placing'\) \{ S\.busy = false; S\.mode = 'idle'; S\.sel = null; paint\(\);/.test(J) && /if \(E\(\)\.over\(S\.state\)\) return finish\(\);/.test(J) && /season: setup\.season, sky: setup\.sky, w: setup\.w, h: setup\.h, lair: setup\.lair, place: setup\.place,/.test(J));
  check('20m. the placing panel lists the party, the season and the ground of this field', /class="kwtc-place"/.test(J) && /data-kwt="place-pick"/.test(J) && /class="kwtc-notes" role="group" aria-label="About this fight"/.test(J) && /\.kwtc-place-who \{/.test(CSS) && /\.kwtc-notes \{/.test(CSS));
  check('20n. Dev Tools can ask for a season', /sel\('season', o\.seasons/.test(J) && /season: p\.season \|\| undefined/.test(J));
}

console.log('21. Fields by land, walking in several goes, shots from above, and a lair and a trick for each boss');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css');
  // The rules (the server's scripts/tactics_lair_test.js proves them at length; here, that the browser's copy has them).
  const stat = land => { let high = 0, trees = 0, n = 0, top = 0; for (let seed = 1; seed <= 60; seed++) { const z = E.sizeFor(seed, land), m = E.makeMap(seed, land, z.w, z.h); for (const t of m.tiles) { high += t.h; n++; top = Math.max(top, t.h); if (t.t === 'tree') trees += 64 / (m.w * m.h) / 60; } } return { mean: high / n, trees, top }; };      // (trees: for a field of 64 tiles)
  const P = stat('plains'), Fo = stat('forest'), M = stat('mountain');
  check('21a. the plains are all but flat, a forest is thick with trees, and mountains tower', P.mean < 0.08 && Fo.trees >= 8 && Fo.trees > P.trees * 4 && M.mean > 1 && M.top === 4 && P.top <= 1, `plains ${P.mean.toFixed(2)}, forest ${Fo.trees.toFixed(1)} trees, mountain ${M.mean.toFixed(2)}`);
  const sizes = new Set(); for (const land of Object.keys(E.LANDS)) for (let seed = 1; seed <= 8; seed++) { const z = E.sizeFor(seed, land); sizes.add(z.w + 'x' + z.h); }
  check('21b. fields come in different sizes, nine to twelve tiles each way', sizes.size >= 6 && [...sizes].every(k => { const [w, h] = k.split('x').map(Number); return w >= 9 && w <= 12 && h >= 9 && h <= 12; }), [...sizes].sort().join(' '));
  const lairs = Object.keys(E.LAIRS);
  check('21c. seven lairs, each walkable from end to end, indoors, and only the Owl\'s Hollow dark', lairs.length === 7 && lairs.every(k => [1, 2].every(seed => { const m = E.makeLair(seed, k); return E.connected(m) && m.season === null && m.lair === k; })) && lairs.filter(k => E.makeLair(1, k).dark).join() === 'greyfeather');
  // Walking in several goes, on the rules.
  const st = battle([man('a', { move: 4 })], [man('x', { agility: 1 })]);
  put(st, 'a', 3, 5); put(st, 'x', 3, 2, 's');
  E.move(st, 3, 3);
  const used = E.use(st, 'strike', 3, 2);
  check('21d. walk, strike, and walk on with what is left', !!used && E.movesLeft(st) === 2 && !!E.move(st, 3, 5) && E.movesLeft(st) === 0 && E.unit(st, 'a').y === 5);
  // The tricks, on the rules.
  const bow = strike({ key: 'shoot', max: 5, dmg: 40 });
  const up = { w: 6, h: 6, land: 'plains', tiles: Array.from({ length: 36 }, (_, i) => ({ h: i === 0 ? 3 : 0, t: 'grass' })) };
  const h1 = battle([man('a')], [man('x', { agility: 1 })], up); put(h1, 'a', 0, 0); put(h1, 'x', 0, 3, 'n');
  check('21e. a shot from three levels up does 45% more', E.hitOf(h1, E.unit(h1, 'a'), bow, E.unit(h1, 'x'), 1).dmg === 58 && E.hitOf(h1, E.unit(h1, 'a'), bow, E.unit(h1, 'x'), 1).above === 45);
  const t1 = battle([man('a', { agility: 90 })], [man('x', { agility: 1, shell: 0.5, rises: 0.5, maxHp: 60 })]); put(t1, 'a', 3, 4); put(t1, 'x', 3, 3, 's');
  const front = E.hitOf(t1, E.unit(t1, 'a'), strike({ dmg: 40 }), E.unit(t1, 'x'), 1);
  E.unit(t1, 'a').abilities[0].dmg = 500;
  const evR = E.use(t1, 'strike', 3, 3);
  check('21f. a shell halves a blow to the front; one that rises stands again the first time it falls', front.shell && front.dmg === 20 && evR.some(e => e.type === 'rise') && !E.unit(t1, 'x').down && E.unit(t1, 'x').hp === 30);
  const d1 = battle([man('a', { abilities: [bow] }), man('l', { light: true })], [man('x', { agility: 1 })]); d1.dark = 3; put(d1, 'a', 3, 7); put(d1, 'l', 0, 0); put(d1, 'x', 3, 2, 's');
  const blind = E.touched(d1, E.unit(d1, 'a'), bow, 3, 2).length; put(d1, 'l', 4, 7);
  check('21g. in the dark nobody aims past three tiles, unless a lantern is carried beside them', blind === 0 && E.touched(d1, E.unit(d1, 'a'), bow, 3, 2).length === 1);
  // The screen.
  check('21h. a citizen may walk again after acting: the tiles left are tinted, and tapping one walks there', /if \(S\.mode === 'idle' && e\.movesLeft\(st\) > 0 && !S\.info\)/.test(J) && /const node = e\.reach\(st, u\)\.get\(x \+ ',' \+ y\);/.test(J) && !/st\.turn\.moved \? null : e\.reach/.test(J));
  check('21i. the hint counts the steps left; Undo takes back the last walk while it can be', /Blue tiles: \$\{left\} step\$\{left === 1 \? '' : 's'\} left to walk\./.test(J) && /\$\{e\.canUndo\(st\) \? `<button type="button" class="kw-btn quiet" data-kwt="undo">/.test(J));
  check('21j. a lair is named in the title and has its own floor, props and dark behind it', /const lairOf = \(\) =>/.test(J) && /flag:\s+\{ top:/.test(J) && /earth:\s+\{ top:/.test(J) && /if \(t\.t === 'pillar'\)/.test(J) && /else if \(t\.t === 'root'\)/.test(J) && /SKY\[st\.map\.lair \? \(st\.dark \? 'dark' : 'lair'\) : sko\.time === 'night' \? 'night'/.test(J));
  check('21k. the boss\'s trick is said before the fight, on its card, and in its list', /if \(boss\) out\.push\(noteHtml\(boss\.trick\.icon \|\| '👑', boss\.trick\.name, `\$\{boss\.name\}: \$\{boss\.trick\.name\}`, boss\.trick\.says \|\| '', 'is-boss'\)\);/.test(J) && /Its trick: \$\{esc\(look\.trick\.says/.test(J) && /tr \? `<span class="kwtc-passive" title="\$\{esc\(tr\.says/.test(J) && /\.kwtc-ground-k\.is-trick b, \.kwtc-kit-a\.is-trick b/.test(CSS));
  check('21l. a forecast says how much a shot gains from above, and when a trick halves it or the foe will rise', /from above \(\+\$\{l\.above \|\| 15\}%\)/.test(J) && /from below her \(half\)/.test(J) && /on the shell \(half\)/.test(J) && /falls, and rises again/.test(J));
  check('21m. the tricks are shown as they happen: rising, a boulder that stays, a citizen dragged', /ev\.type === 'rise'/.test(J) && /ev\.type === 'rubble'/.test(J) && /if \(ev\.pull\) \{ float\(v, 'Dragged!'/.test(J) && /else if \(k === 'pull'\) bits\.push\('drags them to it'\); else if \(k === 'rubble'\) bits\.push\('leaves a rock'\);/.test(J));
  check('21n. in the dark the hint says why an ability reaches less, and a lantern\'s bearer is marked as a light', /It is dark: \$\{st\.dark\} tiles at most/.test(J) && /🏮 Light<\/span>/.test(J));
  check('21o. the field is the size the battle was stored with, and its lair', /w: setup\.w, h: setup\.h, lair: setup\.lair, place: setup\.place, pool: setup\.pool,/.test(J));
}

console.log('22. Counter answers only a blow; the turn card and the forecast card; dragging the party into place');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css');
  // The rules.
  const counter = (ability, facing) => { const st = battle([man('a', { agility: 90, abilities: [ability] })], [man('x', { agility: 1, riposte: 0.5, maxHp: 500 })]); put(st, 'a', 3, 4); put(st, 'x', 3, 3, facing || 'n'); const ev = E.use(st, ability.key, 3, 3); return { ev, x: E.unit(st, 'x') }; };
  const blow = counter(strike()), shot = counter(strike({ key: 'shoot', min: 1, max: 4 })), spell = counter(strike({ key: 'spark', school: 'wild' }));
  check('22a. a blow in melee is answered; a shot loosed from the next tile and a spell are not', blow.ev.some(e => e.type === 'counter') && !shot.ev.some(e => e.type === 'counter') && !spell.ev.some(e => e.type === 'counter') && E.isBlow(strike()) && !E.isBlow(strike({ max: 3 })) && !E.isBlow(strike({ school: 'hearth' })));
  check('22b. whoever answers turns to face the one who struck them, and stays that way', blow.x.face === 's' && blow.ev.some(e => e.type === 'face' && e.id === 'x' && e.face === 's') && shot.x.face === 'n');
  // The screen: the card.
  check('22c. the unit card is over the board (lower left), not in the panel, and slides in when the turn changes hands', /<div class="kwtc-who" aria-live="polite"><\/div><div class="kwtc-ask"><\/div>/.test(J) && !/<footer class="kwtc-panel"><div class="kwtc-who">/.test(J)
    && /\.kwtc-who \{ position: absolute; left: var\(--kw-s-3\); bottom: var\(--kw-s-3\);/.test(CSS) && /if \(S\.shown !== shown\) \{ S\.shown = shown; who\.classList\.remove\('is-in'\); void who\.offsetWidth; who\.classList\.add\('is-in'\); \}/.test(J) && /@keyframes kwtc-card-in/.test(CSS));
  check('22d. it has a face, the name, the class and level (a foe: its rank), health, and the steps left this turn', /function faceHtml\(u\)/.test(J) && /\$\{faceHtml\(u\)\}<div class="kwtc-card-body">/.test(J) && /' · Lv ' \+ u\.class_level/.test(J) && /RANKS\[u\.rank\] \|\| 'Creature'/.test(J)
    && /class="kwtc-hp-l" aria-hidden="true">HP<\/span>/.test(J) && /👣 \$\{left\} of \$\{e\.moveOf\(u\)\} step/.test(J));
  check('22e. a citizen\'s face is drawn from the villager sheet, a foe\'s is its picture where it has one, else its emoji', /root\.querySelectorAll\('\.kwtc-hero-face canvas'\)/.test(J) && /art \? `<img src="\$\{esc\(art\)\}" alt="" draggable="false">`/.test(J) && /function paint\(\) \{ paintTop\(\); paintPanel\(\); paintAsk\(\); paintLesson\(\); drawFaces\(\); \}/.test(J));
  // The forecast.
  check('22f. what an action would do is a card over the lower right: a row for each it would touch, with the number and their health now and after', /\.kwtc-ask \{ position: absolute; right: var\(--kw-s-3\); bottom: var\(--kw-s-3\);/.test(CSS) && /class="kwtc-fore-row is-\$\{t\.side\}/.test(J)
    && /<span class="kwtc-fore-num is-dmg">−\$\{l\.dmg\}<\/span>/.test(J) && /<span class="kwtc-fore-num is-heal">\+\$\{l\.heal\}<\/span>/.test(J) && /\$\{t\.hp\}\$\{after !== t\.hp \? ` → \$\{after\}` : ''\} \/ \$\{max\}/.test(J));
  check('22g. the bar shows the stretch that would be lost or gained, and the reasons stay in words beneath, each on its own line, with what comes after', /<s style="left:\$\{pct\(lo\)\}%;width:\$\{pct\(hi\) - pct\(lo\)\}%"><\/s>/.test(J) && /class="kwtc-fore-why">\$\{bits\.map\(x => `<span>\$\{x\}<\/span>`\)\.join\(''\)\}\$\{thenLine\(u, a, t, after\)\}<\/div>/.test(J) && /\.kwtc-bar s \{/.test(CSS) && /\.kwtc-fore-row\.is-mend \.kwtc-bar s/.test(CSS) && /function thenLine\(u, a, t, after\)/.test(J));
  check('22h. the view buttons moved to the top right, out of the forecast\'s way', /\.kwtc-turnview \{ position: absolute; right: var\(--kw-s-3\); top: var\(--kw-s-3\);/.test(CSS));
  // Dragging.
  check('22i. placing: a press on one of yours picks them up, and they follow the pointer tile by tile; the board does not slide', /if \(mine\) P\.unit = \{ id: mine\.id, moved: false \};/.test(J) && /placeDragTo\(P\.unit\.id, g\);/.test(J) && /function placeDragTo\(id, tile\)/.test(J) && /const ok = tile && e\.zone\(st\)\.some\(z => z\.x === tile\.x && z\.y === tile\.y\);/.test(J));
  check('22j. let go on a tile of the party\'s rows they stand there (changing places with a friend already there); anywhere else they go back', /function placeDrop\(id\)/.test(J) && /if \(other\) \{ other\.x = u\.x; other\.y = u\.y;/.test(J) && /if \(ev\.type !== 'pointerup'\) S\.dragAt = null; placeDrop\(id\); return;/.test(J) && /if \(S\.dragAt\) add\(S\.dragAt\.x, S\.dragAt\.y, TINT\.path\);/.test(J));
  check('22k. tapping still works, and the hint says both ways', /Drag one of yours to a blue tile, or tap them and then the tile\./.test(J) && /function placeTap\(x, y\)/.test(J));
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  check('22l. the stylesheet still uses tokens only', !/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|z-index:\s*-?\d|!important/.test(bare));
}

console.log('23. A boss\'s second form, and bosses hard to hold');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css');
  // The rules, on the copy of the engine the browser runs.
  const form = { name: 'Cornered', icon: '🩸', says: 'He stops playing.', set: { riposte: 0.75 } };
  const boss = (x = {}) => man('x', { agility: 1, maxHp: 100, steady: 2, form, riposte: 0.5, abilities: [strike({ dmg: 1 }), strike({ key: 'whirl', dmg: 1, form: true })], ...x });
  const hero = (x = {}) => man('a', { agility: 90, maxHp: 900, abilities: [strike({ dmg: 60 }), strike({ key: 'tap', dmg: 1 }), strike({ key: 'stun', dmg: 1, fx: { stun: 1 } }), strike({ key: 'shove', dmg: 1, fx: { push: 1 } }), strike({ key: 'hex', dmg: 1, fx: { weak: 3 } })], ...x });
  let st = battle([hero()], [boss()]); put(st, 'a', 3, 4, 'n'); const X = put(st, 'x', 3, 3, 's');
  check('23a. above half health a boss cannot use what it keeps for its second form', E.canUse(st, X, E.ability(X, 'whirl')).why === 'form' && !X.formed);
  E.use(st, 'hex', 3, 3); E.endTurn(st); while (E.current(st).side !== 'player') E.aiTurn(st); put(st, 'x', 3, 3, 's'); put(st, 'a', 3, 4, 'n');
  const weak = X.st.weak, ev = E.use(st, 'strike', 3, 3), f = ev.find(e => e.type === 'form');
  check('23b. the blow that takes it to half brings the form: it is named, what ailed it is gone, its trick is sharper, the kept-back ability is its own', weak > 0 && !!f && f.name === 'Cornered' && X.formed === true && !X.st.weak && X.riposte === 0.75 && E.canUse(st, X, E.ability(X, 'whirl')).ok && E.RULES.FORM === 0.5);
  st = battle([hero(), hero({ id: 'b', agility: 89 })], [boss({ maxHp: 5000 })]); put(st, 'a', 3, 4, 'n'); put(st, 'b', 2, 3, 'e'); const Y = put(st, 'x', 3, 3, 's');
  const e1 = E.use(st, 'stun', 3, 3); E.endTurn(st);
  const fore = E.forecast(st, E.current(st), E.ability(E.current(st), 'stun'), 3, 3)[0], e2 = E.use(st, 'stun', 3, 3);
  check('23c. hard to hold: a stun takes once; the next is shrugged off, and the forecast says so beforehand', e1.some(e => e.type === 'status' && e.name === 'stun') && Y.firm.stun === 2 && fore.holds.includes('stun') && e2.some(e => e.type === 'hold' && e.what === 'stun') && Y.st.stun === 1 && E.RULES.STEADY === 2);
  st = battle([hero(), hero({ id: 'b', agility: 89 })], [boss({ maxHp: 5000 })]); put(st, 'a', 3, 4, 'n'); put(st, 'b', 3, 5, 'n'); const Z = put(st, 'x', 3, 3, 's');
  const s1 = E.use(st, 'shove', 3, 3); E.endTurn(st); const movedTo = Z.y; put(st, 'x', 3, 3, 's'); put(st, 'a', 2, 4); put(st, 'b', 3, 4, 'n');
  const s2 = E.use(st, 'shove', 3, 3);
  check('23d. and a shove: it moves the first time, and stands firm the next', s1.some(e => e.type === 'push') && movedTo === 2 && s2.some(e => e.type === 'hold' && e.what === 'push') && Z.y === 3);
  // The screen.
  check('23e. the change is played: the banner names it, the board shakes, the line says what it does', /else if \(ev\.type === 'form'\) \{/.test(J) && /banner\(`\$\{ev\.icon \|\| ''\} \$\{name\(ev\.id\)\.split\(','\)\[0\]\}: \$\{ev\.name\}`\);/.test(J) && /say\(`\$\{name\(ev\.id\)\} changes\. \$\{ev\.says\}`\);/.test(J) && /S\.shake = now\(\) \+ 420;/.test(J));
  check('23f. a stun or a shove that does not take says so over the boss', /else if \(ev\.type === 'hold'\) \{ float\(v, ev\.what === 'stun' \? 'Shrugs it off' : 'Stands firm'/.test(J));
  check('23g. the forecast says what a boss would shrug off before the action is spent', /k === 'stun' && holds\.includes\('stun'\) \? '<i>shrugs off the stun<\/i>'/.test(J) && /holds\.includes\('push'\) \? '<i>stands firm: not moved<\/i>'/.test(J));
  check('23h. looked at, a boss shows its second form and when it comes, what it keeps back for it, and that it is hard to hold', /const formSays = u => \(u\.formed \? `Its second form, now: \$\{u\.form\.says\}` : `Its second form, \$\{formWhen\(u\)\}: \$\{u\.form\.says\}`\);/.test(J)
    && /a\.form && !look\.formed \? ' · kept for its second form' : ''/.test(J) && /⚓ <b>Hard to hold<\/b> <i>\$\{esc\(HOLD_SAYS\)\}/.test(J) && /u\.form && u\.form\.on === 'rise' \? 'as it rises' : 'at half health'/.test(J));
  check('23i. its card has a mark at half on the health bar until it has changed, and says when it is standing firm', /u\.form && !u\.formed && u\.form\.on !== 'rise' \? '<u class="kwtc-bar-form" aria-hidden="true"><\/u>' : ''/.test(J) && /\.kwtc-bar-form \{[^}]*left: 50%;/.test(CSS)
    && /firmNow\(u\) \? 'Standing firm' : 'Hard to hold'/.test(J));
  check('23j. before the first turn, the placing screen tells of the second form and of hard to hold beside the trick', /noteHtml\(boss\.form\.icon \|\| '🌓', 'Second form', `Second form, \$\{formWhen\(boss\)\}: \$\{boss\.form\.name\}`, boss\.form\.says \|\| '', 'is-boss'\)/.test(J) && /noteHtml\('⚓', 'Hard to hold', 'Hard to hold', HOLD_SAYS, 'is-boss'\)/.test(J));
}

console.log('24. Block that lasts, and the defences that are not block');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css'), TOK = read('css/tokens.css');
  const guard = (key, fx, x = {}) => strike({ key, dmg: 0, kind: 'block', target: 'ally_or_self', min: 0, max: 4, fx, ...x });
  const hero = (id, x = {}) => man(id, { agility: 90, maxHp: 200, abilities: [strike({ dmg: 20 }), guard('shield', {}, { target: 'self', max: 0, block: 30 }), guard('ward', { ward: 2 }, { wardPct: 0.3 }), guard('side', { dodge: 1 }, { target: 'self', max: 0, dodgePct: 1 }), guard('cover', { cover: 1 }, { target: 'ally' }), guard('oath', { share: 3 }, { target: 'ally', sharePct: 0.5 })], ...x });
  const foe = (x = {}) => man('x', { agility: 1, maxHp: 500, abilities: [strike({ dmg: 20 })], ...x });
  const next = st => { E.endTurn(st); };
  // Block.
  let st = battle([hero('a')], [foe()]); put(st, 'a', 3, 4, 'n'); put(st, 'x', 3, 3, 's');
  E.use(st, 'shield', 3, 4); next(st); put(st, 'x', 3, 3, 's'); put(st, 'a', 3, 4, 'n');
  const hit = E.use(st, 'strike', 3, 4).find(e => e.type === 'hit'), left = E.unit(st, 'a').block, ev = E.endTurn(st);
  check('24a. block is there when the blow comes, is used up by it, and what is left is halved at the bearer\'s turn, not taken away', hit.blocked === 20 && left === 10 && E.unit(st, 'a').block === 5 && ev.some(e => e.type === 'fade' && e.id === 'a' && e.block === 5) && E.RULES.BLOCK_KEEP === 0.5);
  // A ward and a dodge.
  st = battle([hero('a')], [foe()]); put(st, 'a', 3, 4, 'n'); put(st, 'x', 3, 3, 's');
  E.use(st, 'ward', 3, 4); next(st); put(st, 'x', 3, 3, 's'); put(st, 'a', 3, 4, 'n');
  const wh = E.use(st, 'strike', 3, 4).find(e => e.type === 'hit');
  st = battle([hero('a')], [foe()]); put(st, 'a', 3, 4, 'n'); put(st, 'x', 3, 3, 's');
  E.use(st, 'side', 3, 4); next(st); put(st, 'x', 3, 3, 's'); put(st, 'a', 3, 4, 'n');
  const dv = E.use(st, 'strike', 3, 4);
  check('24b. a ward takes its share off a hit; a dodge makes the next one miss', wh.dmg === 14 && wh.warded === 30 && dv.some(e => e.type === 'dodge' && e.id === 'a') && !dv.some(e => e.type === 'hit') && E.unit(st, 'a').hp === 200);
  // Cover and an oath.
  st = battle([hero('a'), hero('b', { agility: 89 })], [foe()]); put(st, 'a', 3, 4, 'n'); put(st, 'b', 4, 4, 'n'); put(st, 'x', 4, 3, 's');
  E.use(st, 'cover', 4, 4); next(st); next(st); put(st, 'x', 4, 3, 's'); put(st, 'a', 3, 4, 'n'); put(st, 'b', 4, 4, 'n');
  const fore = E.forecast(st, E.unit(st, 'x'), E.ability(E.unit(st, 'x'), 'strike'), 4, 4)[0], cv = E.use(st, 'strike', 4, 4);
  check('24c. cover: the hit aimed at a friend lands on the one who stepped in front, and the forecast names them', fore.coverer && fore.coverer.id === 'a' && cv.some(e => e.type === 'cover' && e.id === 'a' && e.for === 'b') && cv.find(e => e.type === 'hit').id === 'a' && E.unit(st, 'b').hp === 200 && E.unit(st, 'a').hp === 180);
  st = battle([hero('a'), hero('b', { agility: 89 })], [foe()]); put(st, 'a', 3, 4, 'n'); put(st, 'b', 4, 4, 'n'); put(st, 'x', 4, 3, 's');
  E.use(st, 'oath', 4, 4); next(st); next(st); put(st, 'x', 4, 3, 's'); put(st, 'a', 0, 6, 'n'); put(st, 'b', 4, 4, 'n');
  const sv = E.use(st, 'strike', 4, 4);
  check('24d. an oath: half of every hit on the friend is taken by the one who swore it, wherever they stand', sv.find(e => e.type === 'hit').dmg === 10 && sv.some(e => e.type === 'share' && e.id === 'a' && e.dmg === 10) && E.unit(st, 'a').hp === 190 && E.unit(st, 'b').hp === 190);
  // The screen.
  check('24e. on the board block is a blue bar over the health bar, as long as the share of their health it would soak', /cap\(by, bb, '#6fb6ff', Math\.max\(0\.06, Math\.min\(1, v\.block \/ u\.maxHp\)\)\);/.test(J) && /const bb = Math\.max\(3, 3\.2 \* k\), by = top - bb - 3;/.test(J));
  check('24f. and on a unit\'s card: a bar of its own above the health bar, with its number and what block is', /class="kwtc-hp kwtc-blockrow"/.test(J) && /class="kwtc-bar kwtc-bar-block"/.test(J) && /What is left is halved at the start of each of their turns\./.test(J) && /\.kwtc-bar-block i \{ background: var\(--kw-block\); \}/.test(CSS) && /--kw-block:\s+#6fb6ff;/.test(TOK));
  check('24g. left-over block shortens as the turn begins, without a word', /else if \(ev\.type === 'fade'\) \{ v\.block = ev\.block; \}/.test(J));
  check('24h. the new defences are played: a ward, a dodge readied, a cover, an oath, mending, a cleanse', /else if \(ev\.type === 'guard'\) \{/.test(J) && /cover: \['🤝 Covered', 'shield'\]/.test(J) && /else if \(ev\.type === 'cover'\) \{ fx\('shield', v, 520\); float\(v, '🤝 Steps in!'/.test(J) && /else if \(ev\.type === 'dodge'\) \{ v\.st\.dodge = 0; float\(v, '💨 Dodged!'/.test(J)
    && /else if \(ev\.type === 'share'\) \{ v\.hp = ev\.hp;/.test(J) && /else if \(ev\.type === 'regen'\) \{ v\.hp = ev\.hp;/.test(J));
  check('24i. each says in words what it does, on the ability and in the forecast', /function guardText\(k, n, o\)/.test(J) && /else if \(guardText\(k, a\.fx\[k\], a\)\) bits\.push\(guardText\(k, a\.fx\[k\], a\)\);/.test(J) && /<b>\$\{esc\(l\.coverer\.name\)\} steps in<\/b> and takes it for \$\{esc\(l\.name\)\}/.test(J)
    && /<b>dodged<\/b>: it misses, and nothing it carries sticks/.test(J) && /warded \(−\$\{l\.warded\}%\)/.test(J));
  check('24j. a card says who covers the unit and whose oath it is under; the statuses show their turns', /function coverChip\(u\)/.test(J) && /🤝 Covered by \$\{esc\(by\.name\.split\(' '\)\[0\]\)\}/.test(J) && /ward: \['Warded', '🔰'\], dodge: \['Ready to dodge', '💨'\], share: \['Hurt shared', '🤞'\], regen: \['Mending', '💗'\]/.test(J));
}

console.log('25. The placing screen: icons that say their piece, not lines of text');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css');
  const src = J.slice(J.indexOf('  const noteHtml = '), J.indexOf('  // Hard to hold (the engine\'s rule of that name)'));
  const esc = x => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const mk = (boss, carried) => new Function('esc', 'bossOf', 'S', 'formWhen', 'HOLD_SAYS', 'KIND', 'COVER_SAYS', 'SKY_WORDS', src + '; return { noteHtml, notesHtml };')(esc, () => boss, { setup: { carried } }, () => 'at half health', 'A stun or a shove works once.', { tree: ['Tree', '🌳', 'cover'], rock: ['Rock', '🪨', 'cover'], mire: ['Mire', '🟤', 'two steps to walk into'] }, 'cover: whoever stands beside one takes a quarter less from shots that come from its side',
    { rain: ['🌧️', 'Rain', 'A shot from far off does less.'], fog: ['🌫️', 'Fog', 'Nobody aims far.'], night: ['🌙', 'Night', 'Nobody aims far without a light.'], dusk: ['🌆', 'Dusk', 'The light is going.'] });
  const units = [{ name: 'Rook Oakenshade', citizen_id: 1, bond_info: [{ id: 2, name: 'Violet Amberleaf', kind_name: 'Partners' }] }, { name: 'Violet Amberleaf', citizen_id: 2, bond_info: [{ id: 1, name: 'Rook Oakenshade', kind_name: 'Partners' }, { id: 3, name: 'Violet Brightburrow', kind_name: 'Close friend' }] }, { name: 'Violet Brightburrow', citizen_id: 3, bond_info: [{ id: 2, name: 'Violet Amberleaf', kind_name: 'Close friend' }] }];
  const boss = { name: 'Old <Greyfeather>', trick: { name: 'Night Eyes', icon: '🌙', says: 'His hollow is dark.' }, form: { name: 'Moonless', icon: '🌑', says: 'The dark closes in.' }, steady: 2 };
  const N = mk(boss, [{ icon: '🥀', name: 'Slighted', says: 'Foes hit a little harder.', kind: 'curse' }, { icon: '🌿', name: 'The Wood\'s Favour', says: 'Endurance +2.', kind: 'blessing' }]);
  const h = N.notesHtml({ units }, ['tree', 'rock'], ['mire']);
  const notes = h.match(/<button type="button" class="kwtc-note[^>]*>/g) || [];
  check('25a. what to know about a fight is a row of icons with a word or two each: bonds, each thing carried, the trick, the second form, hard to hold, cover, the ground, high ground', notes.length === 9 && /class="kwtc-notes" role="group" aria-label="About this fight"/.test(h)
    && /<span class="kwtc-note-l">Bonds ×2<\/span>/.test(h) && /<span class="kwtc-note-l">Slighted<\/span>/.test(h) && /<span class="kwtc-note-l">Night Eyes<\/span>/.test(h) && /<span class="kwtc-note-l">Second form<\/span>/.test(h) && /<span class="kwtc-note-l">Hard to hold<\/span>/.test(h)
    && /<span class="kwtc-note-l">Cover<\/span>/.test(h) && /<span class="kwtc-note-l">Mire<\/span>/.test(h) && /<span class="kwtc-note-l">High ground<\/span>/.test(h), String(notes.length));
  check('25b. each has a bubble that says the rest, and the same words for a screen reader', (h.match(/class="kwtc-note-tip" role="tooltip"/g) || []).length === 9 && /aria-label="Second form, at half health: Moonless: The dark closes in\."/.test(h) && /<b>🌑 Second form, at half health: Moonless<\/b>The dark closes in\./.test(h)
    && /Old &lt;Greyfeather&gt;: Night Eyes/.test(h) && !/<Greyfeather>/.test(h));
  check('25c. two of a party with the same first name are told apart in the bonds\' bubble', /Rook and Violet Amberleaf \(partners\), Violet Amberleaf and Violet Brightburrow \(close friend\)\. Side by side, each takes a tenth less from every hit\./.test(h));
  check('25d. a curse carried into the fight is marked as one; a blessing as carried', /class="kwtc-note is-curse" aria-label="Slighted \(a curse\): Carried into this fight\. Foes hit a little harder\."/.test(h) && /class="kwtc-note is-carried" aria-label="The Wood&#39;s Favour \(a blessing\)|class="kwtc-note is-carried" aria-label="The Wood's Favour \(a blessing\)/.test(h));
  const plain = mk(null, []).notesHtml({ units: [{ name: 'Ash', citizen_id: 1 }] }, [], []);
  check('25e. a fight with no boss, no bonds and nothing carried has only the ground\'s notes', (plain.match(/class="kwtc-note/g) || []).filter(x => !/tip/.test(x)).length >= 1 && !/is-boss|is-curse|Bonds/.test(plain) && /High ground/.test(plain));
  check('25f. a note says its piece in a box over the board (the panel scrolls and would cut a bubble off) while it is hovered over or focused; a tap shows it', /\.kwtc-note-tip \{ display: none; \}/.test(CSS) && /\.kwtc-tipbox \{ position: absolute; right: var\(--kw-s-3\); bottom: var\(--kw-s-3\);/.test(CSS) && /\.kwtc-tipbox\.is-on \{ visibility: visible; opacity: 1; \}/.test(CSS)
    && /<div class="kwtc-tipbox" aria-hidden="true"><\/div>/.test(J) && /el\.addEventListener\('mouseover', ev => \{ const n = !fromTouch\(ev\) && ev\.target\.closest && ev\.target\.closest\('\.kwtc-note, \.kwtc-slot'\); if \(n\) tipFor\(n\); \}\);/.test(J) && /tipFor\(slot && fromTouch\(ev\) \? null : n \|\| null\);/.test(J) && /el\.addEventListener\('focusin'/.test(J) && /el\.addEventListener\('focusout'/.test(J));
  check('25g. the placing panel uses them in place of the lines, and keeps the teaching dungeon\'s lesson in words', /\+ lessonHtml\(\) \+ notesHtml\(st, cover, kinds\)/.test(J) && !/<b>Carried into this fight<\/b>/.test(J));
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  check('25h. the stylesheet still uses tokens only', !/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|z-index:\s*-?\d|!important/.test(bare));
}

console.log('26. Battlefields: bigger, a landmark on each, hazard ground, things to break, and the sky');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css');
  // The rules, on the browser's copy.
  const kinds = {}; let none = 0, linked = true;
  for (const land of Object.keys(E.LANDS)) for (let seed = 1; seed <= 40; seed++) { const z = E.sizeFor(seed, land), m = E.makeMap(seed, land, z.w, z.h, 'summer'); if (!m.feature) none++; if (!E.connected(m)) linked = false; for (const t of m.tiles) kinds[t.t] = 1; }
  check('26a. every field out of doors has a landmark and can be walked from end to end; between them they hold tents, fires, crates, barrels, bridges, rapids and brambles', none === 0 && linked && ['tent', 'fire', 'crate', 'barrel', 'bridge', 'rapids', 'bramble', 'pillar'].every(k => kinds[k]) && Object.keys(E.FEATURES).length === 5);
  const flatMap = (kindsAt, sky) => { const m = flat(); for (const k of Object.keys(kindsAt)) { const [x, y] = k.split(',').map(Number), t = m.tiles[y * m.w + x]; t.t = kindsAt[k]; if (E.BREAKS[t.t]) t.hp = t.t === 'barrel' ? E.RULES.BARREL_HP : E.RULES.CRATE_HP; } if (sky) m.sky = sky; m.ground = 'grass'; return m; };
  const hero = (x = {}) => man('a', { agility: 90, maxHp: 200, abilities: [strike({ dmg: 20 }), strike({ key: 'shove', dmg: 5, fx: { push: 1 } }), strike({ key: 'shot', min: 2, max: 6, dmg: 20 })], ...x });
  let st = battle([hero()], [man('x', { agility: 1, maxHp: 200 })], flatMap({ '3,2': 'fire' })); put(st, 'a', 3, 4, 'n'); put(st, 'x', 3, 3, 's');
  const sv = E.use(st, 'shove', 3, 3);
  check('26b. a fire cannot be walked into, but a unit shoved into it burns', !E.passable(st.map.tiles[2 * st.map.w + 3]) && E.unit(st, 'x').y === 2 && sv.some(e => e.type === 'hazard' && e.kind === 'fire' && e.id === 'x' && e.amount === 20));
  st = battle([hero()], [man('x', { agility: 1, maxHp: 200 })], flatMap({ '3,3': 'bramble' })); put(st, 'a', 3, 4, 'n'); put(st, 'x', 3, 0, 's');
  E.move(st, 3, 3); const br = E.endTurn(st);
  check('26c. brambles are slow, and scratch whoever ends a turn in them', E.SLOW.bramble === 1 && br.some(e => e.type === 'hazard' && e.kind === 'bramble' && e.id === 'a') && E.unit(st, 'a').hp === 190);
  st = battle([hero()], [man('x', { agility: 1, maxHp: 200 })], flatMap({ '3,2': 'barrel' })); put(st, 'a', 3, 5, 'n'); put(st, 'x', 3, 1, 's');
  const aim = E.targetTiles(st, E.unit(st, 'a'), E.ability(E.unit(st, 'a'), 'shot')), bang = E.use(st, 'shot', 3, 2);
  check('26d. a barrel can be aimed at; struck, it bursts on everyone within a tile and leaves a fire', aim.some(p => p.x === 3 && p.y === 2 && p.prop) && bang.some(e => e.type === 'broke' && e.kind === 'barrel') && bang.some(e => e.type === 'hit' && e.id === 'x' && e.burst && e.dmg === 40) && st.map.tiles[2 * st.map.w + 3].t === 'fire');
  const rainy = battle([hero()], [man('x', { agility: 1, maxHp: 200 })], flatMap({}, { weather: 'rain', time: 'day' })); put(rainy, 'a', 3, 7, 'n'); put(rainy, 'x', 3, 2, 's');
  const foggy = battle([hero()], [man('x', { agility: 1 })], flatMap({}, { weather: 'fog', time: 'day' })), night = battle([hero()], [man('x', { agility: 1 })], flatMap({}, { weather: 'clear', time: 'night' }));
  const shot = E.hitOf(rainy, E.unit(rainy, 'a'), E.ability(E.unit(rainy, 'a'), 'shot'), E.unit(rainy, 'x'), 1, E.unit(rainy, 'a'), 0);
  check('26e. the sky: rain takes 15% off a far shot, fog stops anyone aiming past three tiles, night past four without a light', shot.dmg === 17 && shot.rained && foggy.fog === 3 && night.dark === 4 && !rainy.dark);
  // The screen.
  check('26f. the new ground is drawn: planks, white water, a tangle of brambles', /bridge:\s+\{ top:/.test(J) && /rapids:\s+\{ top:/.test(J) && /else if \(t\.t === 'bridge'\) \{\s+\/\/ planks, across/.test(J) && /else if \(t\.t === 'rapids'\)/.test(J) && /else if \(t\.t === 'bramble'\)/.test(J));
  check('26g. and what stands on it: a tent, a crate and a barrel (the worse for a blow already taken), a fire that moves', /if \(t\.t === 'tent'\)/.test(J) && /else if \(t\.t === 'crate' \|\| t\.t === 'barrel'\)/.test(J) && /const worn = t\.hp != null && t\.hp </.test(J) && /else if \(t\.t === 'fire'\)/.test(J) && /if \(E\(\)\.COVER\[tile\.t\] \|\| tile\.t === 'fire'\) drawProp\(c, q\.x, q\.y, tile\);/.test(J));
  check('26h. open ground has a little life: tufts and a flower on grass, pebbles on stone, reeds on mud', /else if \(t\.t === kind && !GROUND_PLAIN\[kind\] && !tex\)/.test(J) && /if \(kind === 'grass' && season !== 'winter'\)/.test(J) && /else if \(kind === 'stone'\)/.test(J) && /else if \(kind === 'mud'\)/.test(J));
  check('26i. the sky is drawn: its colour by the hour and the weather, the dark of night with each fire\'s warm pool, rain, fog, and what drifts by the season', /function drawSky\(c, t\)/.test(J) && /night: \['#0d1430'/.test(J) && /if \(sky\.weather === 'rain'\)/.test(J) && /else if \(sky\.weather === 'fog'\)/.test(J)
    && /c\.globalCompositeOperation = 'lighter';/.test(J) && /const flakes = season === 'winter'/.test(J) && /flies = sky\.time === 'night'/.test(J) && /drawSky\(c, t\);\s+\/\/ Over each head, after the light[^\n]*\n\s+for \(const v of units\) drawUnit\(c, v, t, 'hud'\);\s+drawIntent\(c, t\);\s+drawFx\(c, t\);/.test(J));
  check('26j. nothing of it moves for someone who asked for less motion', /const sky = skyOf\(\), k = G\.scale, W = G\.w, H = G\.h, season = seasonOf\(\), quiet = still\(\);/.test(J) && /if \(quiet\) return;\s+\/\/ What falls or drifts/.test(J) && /const fl = still\(\) \? 0 :/.test(J));
  check('26k. hazards and breakables are played: a burn, a scratch, a crate breaking, a barrel bursting, being carried downstream', /else if \(ev\.type === 'hazard'\)/.test(J) && /else if \(ev\.type === 'broke'\)/.test(J) && /say\('The barrel bursts\.'\)/.test(J) && /if \(ev\.swept\) \{ float\(v, '🌀 Carried downstream'/.test(J) && /if \(ev\.burst\) float\(v, '💥 The barrel!'/.test(J));
  const src = J.slice(J.indexOf('  const noteHtml = '), J.indexOf('  // Hard to hold (the engine\'s rule of that name)'));
  const esc = x => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const N = new Function('esc', 'bossOf', 'S', 'formWhen', 'HOLD_SAYS', 'KIND', 'COVER_SAYS', 'SKY_WORDS', src + '; return { notesHtml };')(esc, () => null, { setup: { carried: [] } }, () => '', '', { fire: ['Fire', '🔥', 'burns'], bramble: ['Brambles', '🌿', 'scratch'] }, 'cover: x',
    { rain: ['🌧️', 'Rain', 'A shot from far off does less.'], night: ['🌙', 'Night', 'Nobody aims far without a light.'] });
  const h = N.notesHtml({ units: [{ name: 'Ash', citizen_id: 1 }], map: { feature: { key: 'camp', name: 'A brigand camp', says: 'A fire, two tents.' }, sky: { weather: 'rain', time: 'night' } } }, [], ['fire', 'bramble']);
  check('26l. the placing screen\'s notes say where this is: the landmark, the weather and the hour, and the hazards of the field', /class="kwtc-note is-place"[^>]*><span class="kwtc-note-i" aria-hidden="true">🏕️<\/span><span class="kwtc-note-l">Brigand camp<\/span>/.test(h) && /<span class="kwtc-note-l">Rain<\/span>/.test(h) && /<span class="kwtc-note-l">Night<\/span>/.test(h)
    && /<span class="kwtc-note-l">Fire<\/span>/.test(h) && /<span class="kwtc-note-l">Brambles<\/span>/.test(h) && /\.kwtc-note\.is-place \{/.test(CSS));
  check('26n. a battle played back or begun on the screen has the sky it was made with, and the title names it', /season: setup\.season, sky: setup\.sky, w: setup\.w/.test(J) && /season: setup\.season, sky: setup\.sky, w: setup\.w/.test(read('js/tactics-engine.js')) && /\[skyOf\(\)\.weather, skyOf\(\)\.time\]\.filter\(k => SKY_WORDS\[k\]\)/.test(J));
  check('26m. every new kind of ground and thing has its words', ['tent', 'crate', 'barrel', 'fire', 'bramble', 'rapids', 'bridge'].every(k => new RegExp('\\b' + k + ': \\[\'').test(J)) && /SKY_WORDS = \{ rain:/.test(J));
}

// ── 27. The board, drawn better: ground, light, what a turn shows, bars, a hit ─────────────────────────
console.log('27. The board: ground, light, what a turn shows, bars, a hit');
{
  const J = read('js/tactics.js');
  check('27a. the ground has earth under it by its kind, turf over a tall face, a lit rim and a soft dark one in place of a grid', /const FACE = \{/.test(J) && ['grass', 'mud', 'stone', 'earth'].every(k => new RegExp('\\b' + k + ': \\[').test(J.slice(J.indexOf('const FACE = {'), J.indexOf('const FACE = {') + 600))) && /if \(face && drop > 14 \* k\)/.test(J));
  check('27b. where the unit can walk is outlined along its outer edge, not only tinted', /S\.range = new Set\(/.test(J) && /if \(S\.range && S\.range\.has\(/.test(J));
  check('27c. the way to walk is a dotted line with an arrowhead, and a ghost of the unit stands where it would stop', /function drawTurn\(c, t\)/.test(J) && /S\.way = \{ id: u\.id, path:/.test(J) && /alpha: 0\.42, ghost: true/.test(J) && /c\.setLineDash\(\[1, 8 \* k\]\)/.test(J));
  check('27d. a shot shows its arc before it flies, a ring marks the tile aimed at, and a line joins a Guard to whoever they cover', /if \(from && A\.ranged && A\.dmg\)/.test(J) && /c\.quadraticCurveTo\(/.test(J) && /const A = S\.aimAt;/.test(J) && /if \(!u\.coverBy \|\| u\.down\) continue;/.test(J));
  check('27e. bodies are drawn in depth under the light; health, block and class over each head after it', /drawUnit\(c, v, t, 'body'\);\s+\}\s+drawTurn\(c, t\);/.test(J) && /for \(const v of units\) drawUnit\(c, v, t, 'hud'\);/.test(J) && /if \(part === 'body'\) \{ c\.restore\(\); return; \}/.test(J));
  check('27f. the health bar is a capsule marked in quarters, and shows what the action aimed would cost or mend', /for \(const q of \[0\.25, 0\.5, 0\.75\]\) c\.fillRect\(x0 \+ bw \* q, top, 1, bh\);/.test(J) && /const fore = S\.aimAt && S\.aimAt\.lines\[v\.id\];/.test(J) && /lines\[l\.coverer \? l\.coverer\.id : l\.id\] = l;/.test(J));
  check('27g. the foe who acts next says what it has in mind: the rules\' own mind asked on a copy, once per change of the board, worded as a guess', /function intentNow\(\)/.test(J) && /const copy = JSON\.parse\(JSON\.stringify\(st\)\); copy\.index = idx;/.test(J) && /const p = e\.plan\(copy\)/.test(J) && /if \(S\.intent && S\.intent\.sum === sum\) return S\.intent\.v;/.test(J) && /eyes \$\{tgt\.name/.test(J));
  // The mind asked on a copy leaves the battle as it was.
  const st = E.createBattle({ seed: 3, land: 'plains', party: [man('a', { agility: 99 }), man('b')], enemies: [man('x'), man('y')] });
  const before = E.checksum(st), copy = JSON.parse(JSON.stringify(st)); copy.index = st.order.indexOf('x'); copy.turn = { moved: false, acted: false, from: null, spent: 0, trail: [] };
  const p = E.plan(copy);
  check('27h. asking it changes nothing in the battle itself', !!p && E.checksum(st) === before && E.current(st).id === 'a');
  check('27i. light: warm from the upper left by day, a pool round a fire and round whoever carries a light at night, the corners darker', /if \(sky\.time === 'day' && sky\.weather === 'clear'\)/.test(J) && /c\.globalCompositeOperation = 'soft-light';/.test(J) && /for \(const u of st\.units\) if \(u\.light && !u\.down && S\.view\[u\.id\]\)/.test(J) && /The corners fall away a little/.test(J));
  check('27j. a hit: a large outlined number, sparks, and for a heavy one a jolt, a push of the view and a breath of stillness', /const hurt = \/\^−\\d\/\.test\(f\.text\)/.test(J) && /sparks\(c, f, p, k\) \{/.test(J) && /S\.punch = now\(\) \+ 260; await wait\(70\);/.test(J));
  check('27k. none of it moves for someone who asked for less motion', /const punch = S\.punch && t < S\.punch && !still\(\)/.test(J) && /blink = still\(\) \? 1 :/.test(J) && /off = still\(\) \? 0 :/.test(J) && /hurt && !still\(\) \?/.test(J));
}

// ── 28. The screen round the board: faces in the row, the goal, what just happened, the pace ───────────
console.log('28. The screen round the board');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css');
  check('28a. who acts next is a row of faces: a citizen\'s drawn from the villager sheet and ringed in their class\'s colour, the one acting larger, a mark where the next round begins', /class="kwtc-chip is-\$\{u\.side\}\$\{i === 0 \? ' is-now' : ''\}\$\{face \? ' has-face' : ''\}\$\{u\.side === 'player' \? ' kwtc-hero-face' : ''\}" data-kwt="who"/.test(J)
    && /<span class="kwtc-next" title="The next round begins here"/.test(J) && /\.kwtc-chip\.is-now, \.kwtc-chip\.kwtc-hero-face\.is-now \{ width: 46px; height: 46px;/.test(CSS) && /<b class="kwtc-chip-cls" aria-hidden="true">/.test(J));
  check('28b. a face in the row is a button: it shows that unit\'s card', /else if \(k === 'who'\) \{ const w = E\(\)\.unit\(S\.state, b\.getAttribute\('data-id'\)\)/.test(J) && /aria-label="\$\{esc\(u\.name\)\}\$\{i === 0 \? ', acting now' : ''\}"/.test(J));
  // The goal, as the page writes it.
  const src = J.slice(J.indexOf('  function goalHtml(st) {'), J.indexOf('  function paintTop() {'));
  const esc = x => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const mk = boss => new Function('esc', 'bossOf', src + '; return goalHtml;')(esc, () => boss);
  const foes = [{ side: 'enemy', down: true, name: 'A' }, { side: 'enemy', name: 'B' }, { side: 'enemy', name: 'Redtooth, Chieftain', trick: {} }, { side: 'player', name: 'Ash' }];
  const plain = mk(null)({ units: foes }), withBoss = mk(foes[2])({ units: foes });
  check('28c. the goal is on the board with how far along it is: every foe down, counted; a boss is named', /Defeat them all <b>1 of 3<\/b>/.test(plain) && /Bring down Redtooth and its band <b>1 of 3<\/b>/.test(withBoss) && /<div class="kwtc-goal"><\/div>/.test(J) && /\.kwtc-goal \{ position: absolute;/.test(CSS));
  check('28d. the last three things that happened are in words over the board (hidden from a screen reader, which has the live line), and not on a phone', /S\.lines = \(S\.lines \|\| \[\]\)\.filter\(l => l !== text\)\.concat\(\[text\]\)\.slice\(-3\);/.test(J) && /<div class="kwtc-feed" aria-hidden="true"><\/div>/.test(J) && /class="kwtc-log kw-sr" role="status" aria-live="polite"/.test(J) && /\.kwtc-feed \{ display: none; \}/.test(CSS));
  check('28e. the pace: once, twice or three times as fast, kept between battles; waits and walks are divided by it, and less motion still wins', /const SPEED_MARK = \{ 1: '1×', 2: '2×', 3: '3×' \};/.test(J) && /localStorage\.setItem\('kwt_speed', String\(S\.speed\)\)/.test(J) && /still\(\) \? Math\.min\(ms, 60\) : ms \/ speedOf\(\)/.test(J) && /ms = ms \/ speedOf\(\);/.test(J) && /data-kwt="speed"/.test(J));
  check('28f. the steps left this turn are pips on the card, with the count for a screen reader', /<span class="kwtc-steps" role="img" aria-label="👣 \$\{left\} of \$\{e\.moveOf\(u\)\} step/.test(J) && /\.kwtc-steps i\.is-on \{ background: var\(--kw-block\); \}/.test(CSS));
  check('28g. a slot that cannot be used is not disabled (so it can still be pointed at and tabbed to, and says why): it is marked, and choosing it does nothing', /\$\{can\.ok \? '' : ' aria-disabled="true"'\}/.test(J) && /if \(!a \|\| !e\.canUse\(st, u, a\)\.ok\) return;/.test(J) && /'🚫 ' \+ why/.test(J));
  check('28h. on a touch screen a tapped slot shows no card: the hint under the bar says what it does and how far', /reachText\(a\)\]\.filter\(Boolean\)\.join\(' · '\)/.test(J) && /tipFor\(slot && fromTouch\(ev\) \? null : n \|\| null\)/.test(J));
  check('28i. the stylesheet keeps to tokens: no colour written out, no layer by number, nothing forced', !/#[0-9a-fA-F]{3,8}\b/.test(CSS) && !/rgba?\(/.test(CSS) && !/z-index:\s*\d/.test(CSS) && !/!important/.test(CSS));
}

// ── 29. Art that can be dropped in: ground, things, backdrops, portraits, effects, a skin ──────────────
console.log('29. Art that can be dropped in');
{
  const J = read('js/tactics.js'), CSS = read('css/tactics.css'), P = read('scripts/pack_tactics.js');
  const fs = require('fs'), path = require('path'), os = require('os');
  // `pick`, as the page has it: the season's own first, then the plain one; numbered variants by the tile, always the same for a tile.
  const src = J.slice(J.indexOf('  const VARIANTS = {};'), J.indexOf('  // A citizen\'s portrait, where one has been made'));
  const mk = (assets) => new Function('ASSETS', 'hash', 'sheet', src + '; return pick;')(assets, (x, y) => ((x * 73856093) ^ (y * 19349663)) >>> 0, url => ({ url }));
  const A = { got: true, props: { tree: { file: 'tree.png' }, tree_2: { file: 'tree_2.png' }, 'tree-autumn': { file: 'tree-autumn.png' }, treehouse: { file: 'no.png' }, rock: { file: 'rock.png' } }, tiles: {} };
  const pick = mk(A), seen = new Set();
  for (let x = 0; x < 12; x++) for (let y = 0; y < 12; y++) seen.add(pick('props', 'tree', 'summer', x, y).a.file);
  check('29a. a thing with numbered variants shows one or another by the tile, the same one for the same tile; a name that only begins alike is not a variant', seen.size === 2 && seen.has('tree.png') && seen.has('tree_2.png') && pick('props', 'tree', 'summer', 3, 4).a.file === pick('props', 'tree', 'summer', 3, 4).a.file);
  check('29b. a season\'s own picture is used in that season; what has no picture gives nothing, and the board draws its own', pick('props', 'tree', 'autumn', 1, 1).a.file === 'tree-autumn.png' && pick('props', 'rock', 'autumn', 1, 1).a.file === 'rock.png' && pick('props', 'tent', null, 1, 1) === null && pick('tiles', 'grass', 'summer', 0, 0) === null
    && mk({ got: false, props: A.props })('props', 'tree', null, 0, 0) === null);
  check('29c. the ground takes a picture for its top, under the light, the shade and the rims; a thing takes its own in place of the drawn one, a strip of frames playing', /const tex = pick\('tiles', kind, season, x, y, season !== 'spring' && !!\(SEASON_GROUND\[season\] && SEASON_GROUND\[season\]\[kind\]\)\);/.test(J) && /c\.drawImage\(tex\.img, p\.x - hw, p\.y, 2 \* hw, 2 \* hh\);/.test(J) && /const art = pick\('props', t\.t, sn, x, y, sn === 'autumn' \|\| sn === 'winter'\);/.test(J) && /Math\.floor\(now\(\) \/ 110\) % n : 0;/.test(J) && /&& !GROUND_PLAIN\[kind\] && !tex\)/.test(J));
  check('29d. a land\'s backdrop covers the screen behind the board; without one of its own for the hour it is tinted towards night or dusk, and greyed under rain and fog', /function backdropOf\(st, sky\)/.test(J) && /own = B\[land \+ '-' \+ sky\.time\], a = own \|\| B\[land\];/.test(J) && /const r = Math\.max\(G\.w \/ bd\.img\.naturalWidth, G\.h \/ bd\.img\.naturalHeight\)/.test(J) && /!bd\.own && sko\.time === 'night' \?/.test(J));
  check('29e. a class\'s portrait, for the citizen\'s kind first, stands on the card, in the row of who acts next and in the forecast', /const a = u && u\.side === 'player' \? \(P\[sp \+ '_' \+ u\.cls\] \|\| P\[u\.cls\]\) : null;/.test(J) && /const art = u\.side === 'enemy' \? faceOf\(u\) : portraitOf\(u\);/.test(J) && /const face = u\.side === 'enemy' \? faceOf\(u\) : portraitOf\(u\);/.test(J));
  check('29f. an effect that lands can be a strip of square frames; what flies stays drawn', /const art = !f\.to && ASSETS\.fx\[f\.kind\]/.test(J) && /Math\.min\(n - 1, Math\.floor\(p \* n\)\) \* fw/.test(J) && /else if \(paint\) paint\(c, f, p, G\.scale\);/.test(J));
  check('29g. a nine-slice skin for the panels and the slots is used by the stylesheet once its file is there', /S\.el\.classList\.toggle\('has-skin-' \+ part, on\)/.test(J) && /\.kwtc\.has-skin-panel \.kwtc-card,[^{]*\{ border: 14px solid transparent; border-image: var\(--kwtc-skin-panel\) 32 fill \/ 14px;/.test(CSS) && /\.kwtc\.has-skin-slot \.kwtc-slot \{ border: 8px solid transparent; border-image: var\(--kwtc-skin-slot\) 16 fill \/ 8px;/.test(CSS));
  // The packer, on a folder of its own: names, sizes and frames.
  const { build } = require('../scripts/pack_tactics.js'), m = build();
  check('29h. the manifest lists the six kinds, and whatever is in their folders (nothing has to be)', ['tiles', 'props', 'backdrops', 'portraits', 'fx', 'ui'].every(k => m[k] && typeof m[k] === 'object') && /const NAME = \/\^\[a-z\]\+\(-\[a-z\]\+\)\?\(_\\d\+\)\?\(_strip\\d\+\)\?\\\.png\$\/;/.test(P) && /frames: strip \? Number\(strip\[1\]\) : 1/.test(P) && /Math\.max\(1, Math\.round\(z\.w \/ z\.h\)\)/.test(P));
  check('29i. the page takes the six lists from the manifest and looks for nothing before it has come', /for \(const k of \['tiles', 'props', 'backdrops', 'portraits', 'fx', 'ui'\]\) ASSETS\[k\] = j\[k\] \|\| \{\}; ASSETS\.got = true;/.test(J) && /if \(!ASSETS\.got \|\| !all\) return null;/.test(J));
  check('29k. a picture made for summer stands aside in a season that gives the piece its own look, until that season has its own picture', pick('props', 'tree', 'winter', 1, 1, true) === null && pick('props', 'tree', 'autumn', 1, 1, true).a.file === 'tree-autumn.png' && pick('props', 'tree', 'spring', 1, 1, false).a.file !== 'tree-autumn.png' && pick('props', 'rock', null, 1, 1, false).a.file === 'rock.png');
  { const M = JSON.parse(read('assets/tactics/manifest.json')), dir = k => fs.existsSync(path.join(__dirname, '..', 'assets/tactics', k)) ? fs.readdirSync(path.join(__dirname, '..', 'assets/tactics', k)).filter(f => f.endsWith('.png')).map(f => f.slice(0, -4)).sort() : [];
    check('29l. every picture in the ground and things folders is in the manifest, a top is 128 by 64, and the cutter that made them is in the repo', ['tiles', 'props'].every(k => JSON.stringify(dir(k)) === JSON.stringify(Object.keys(M[k]).sort())) && Object.values(M.tiles).every(a => a.w === 128 && a.h === 64) && fs.existsSync(path.join(__dirname, '..', 'scripts/cut_art.py')));
    const want = [...require('../scripts/check_live.js').wanted()].map(x => String(x.path || x));
    check('29m. the check of the live site, and so the upload, asks for every picture of the battle\'s own art', ['tiles', 'props'].every(k => Object.values(M[k]).every(a => want.includes(`assets/tactics/${k}/` + a.file.split('?')[0])))); }
  const doc = read('docs/TACTICS_ASSETS.md');
  check('29j. the asset guide says, for each kind, the folder, the size, the names and the tool to make it with', ['assets/tactics/tiles/', 'assets/tactics/props/', 'assets/tactics/backdrops/', 'assets/tactics/portraits/', 'assets/tactics/fx/', 'assets/tactics/ui/'].every(x => doc.includes(x)) && /### 8\.0 Where to make each piece/.test(doc) && /128 × 64/.test(doc) && /fire_strip6\.png/.test(doc));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
