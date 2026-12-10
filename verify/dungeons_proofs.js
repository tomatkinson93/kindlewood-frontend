'use strict';
// The dungeon path screen (docs/DUNGEONS.md §3, §9.4; js/dungeons.js). The
// server decides what is in a room, where the party may go and how a run
// ends (lib/dungeons.js there); this file shows it and sends each step.
//   node verify/dungeons_proofs.js
const fs = require('fs'), path = require('path'), vm = require('vm');
require('./_icons');   // sandboxes get the icon helper, as every page does
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
const check = require('./_devmarkup').devAware((name, ok, extra) => { console.log((ok ? '  ✔ ' : '  ✘ ') + name + (extra ? ' — ' + extra : '')); ok ? pass++ : fail++; });
const J = read('js/dungeons.js'), CSS = read('css/dungeons.css'), CZ = read('js/citizens.js'), H = read('index.html');
const DEV = require('./_devmarkup').devMarkup();

const w = { console, Date, Math, JSON, Number, String, Array, Object, document: { getElementById() { return null; } } }; w.window = w; vm.createContext(w);
vm.runInContext(J, w);
// The chest's screen and the party picker are their own files; the dungeon screen uses both.
vm.runInContext(read('js/chest.js'), w); vm.runInContext(read('js/citizen-picker.js'), w);
const K = w.KWDungeon;

// A run as the server sends it: a green dungeon, the party past the first fight.
const room = (id, step, lane, type, next, x = {}) => ({ id, step, lane, type, icon: '?', label: type[0].toUpperCase() + type.slice(1), next, visited: false, current: false, can_enter: false, enemies: [], ...x });
const run = (x = {}) => ({
  id: 1, status: 'active', combat: 'board', floor: 0, room: 'a', room_open: false, moves: ['b1', 'b2'],
  dungeon: { name: 'The Hollow under the Oak', tier: 'green', tier_name: 'Easy', skull: '🟢', floors: 1, intro: 'Roots and damp earth.', boss: 'an ogre', test: true, suggested_party: 'villagers' },
  rooms: [
    room('a', 1, 2, 'fight', ['b1', 'b2'], { visited: true, current: true, enemies: [{ key: 'wolf_raider', name: 'Wolf Raider' }, { key: 'boar_bruiser', name: 'Boar Bruiser' }] }),
    room('b1', 2, 1, 'treasure', ['boss'], { can_enter: true }),
    room('b2', 2, 3, 'fight', ['boss'], { can_enter: true, enemies: [{ key: 'newt_darter', name: 'Newt Darter' }] }),
    room('boss', 3, 2, 'boss', [], { enemies: [{ key: 'hill_ogre', name: 'Hill Ogre' }] }),
  ],
  party: [{ id: 1, name: 'Hazel', hp: 30, max: 60, down: false, was_down: false }, { id: 2, name: 'Bram', hp: 0, max: 50, down: true, was_down: true },
    { id: 3, name: 'Ivy', hp: 44, max: 44, down: false, was_down: true }, { id: 4, name: 'Oak <b>', hp: 10, max: 70, down: false, was_down: false }],
  loot: { wealth: 12, items: [{ item: 'hide', name: 'Hide', icon: '🦌', qty: 2 }] },
  pending: null, can_leave: true, can_flee: false, flee_keeps: 0.5, result: null, ...x,
});

console.log('1. The server decides');
{
  check('1a. the run is read from the server', /apiFetch\('\/api\/dungeons\/run'\)/.test(J));
  check('1b. each step is sent: enter a room, answer it, turn back, flee', ["post('run/move', { room:", "post('run/choose', { option:", "post('run/leave')", "post('run/flee')"].every(s => J.includes(s)));
  check('1c. the screen is redrawn from the answer, never from its own sums', /take\(d\);\n      return d;/.test(J) && !/\.hp\s*[-+]?=[^=]/.test(J) && !/\.wealth\s*[-+]=/.test(J) && !/Math\.random/.test(J));
  check('1d. a refusal is shown and the run is read again', /toast\('⚠️ ' \+ \(d\.error \|\| 'That did not work\. Try again\.'\)\); await load\(\); return null;/.test(J));
  check('1e. one step at a time', /if \(S\.busy\) return null;\n    S\.busy = true;/.test(J));
  check('1f. when a run ends, stores and citizens are read again', /function afterEnd\(\) \{[\s\S]*?refreshResources\(\)[\s\S]*?loadCitizens\(\)/.test(J) && /if \(was \|\| \(wasWalking && [^\n]*\) afterEnd\(\);/.test(J));
  const S = K._state;
  K._take({ on: true, run: run() });
  const live = S.run && S.run.id === 1 && S.last === null;
  K._take({ run: run({ status: 'cleared', result: {} }) });
  check('1g. an unfinished run is kept as the run; a finished one becomes the last run', live && S.run === null && S.last && S.last.status === 'cleared');
  K._take({ run: null, last: null });
  check('1h. no run at all is remembered as none', S.run === null && S.last === null);
}

console.log('2. Words');
{
  check('2a. what the party carries, in plain words', K._lootLine({ wealth: 12, items: [{ name: 'Hide', icon: '🦌', qty: 2 }] }) === '12 wealth · 🦌 Hide ×2');
  check('2b. nothing carried says so', K._lootLine({ wealth: 0, items: [] }) === 'Nothing yet' && K._lootLine(null, 'Nothing') === 'Nothing');
  check('2c. the heading: the name of the difficulty, and that it is a test (its colour is a dot on the screen, not an emoji in the title)', K._subtitle(run()) === 'Easy · Test dungeon');
  const deep = run({ floor: 1 }); deep.dungeon = { ...deep.dungeon, floors: 3, test: false, skull: '🟣', tier_name: 'Nightmare' };
  check('2d. with more than one floor it says which', K._subtitle(deep) === 'Nightmare · Floor 2 of 3');
  const r = run().rooms;
  check('2e. a room in words: what it is, what lives there, and whether the party can go', K._roomWords(r[0]) === 'Fight: Wolf Raider and Boar Bruiser. The party is here.' && K._roomWords(r[1]) === 'Treasure. You can go here.' && K._roomWords(r[3]) === 'Boss: Hill Ogre.');
}

console.log('3. The floor');
{
  const html = K._mapHtml(run());
  check('3a. every room of the floor is drawn', (html.match(/class="kwdg-room /g) || []).length === 4);
  check('3b. only rooms the server says can be entered can be pressed', (html.match(/<button[^>]*data-room="b1"[^>]*>/)[0].indexOf(' disabled') === -1) && / disabled/.test(html.match(/<button[^>]*data-room="boss"[^>]*>/)[0]) && / disabled/.test(html.match(/<button[^>]*data-room="a"[^>]*>/)[0]));
  check('3c. the room the party stands in is marked for screen readers', /data-room="a"[^>]*aria-current="step"/.test(html));
  check('3d. rooms are placed by step (left to right) and lane', /class="kwdg-room kwdg-fight is-here" style="left:16\.67%;top:50\.00%"/.test(html) && /style="left:50\.00%;top:16\.67%" data-action="enter" data-room="b1"/.test(html) && /style="left:83\.33%;top:50\.00%" data-action="enter" data-room="boss"/.test(html));
  check('3e. a line for every link, the open ways marked', (html.match(/<line /g) || []).length === 4 && (html.match(/class="is-open"/g) || []).length === 2);
  check('3f. every room has its words as a label', (html.match(/aria-label="/g) || []).length === 5 && /aria-label="Fight: Newt Darter\. You can go here\."/.test(html));
  const ended = K._mapHtml(run({ status: 'left' }));
  check('3g. on a finished run nothing can be pressed', !/<button(?![^>]* disabled)[^>]*data-room/.test(ended));
  check('3i. a long floor scrolls sideways inside its own frame, not the window', /^<div class="kwdg-map-wrap"><div class="kwdg-map"/.test(html) && /\.kwdg-map-wrap \{ flex: none; overflow-x: auto;/.test(CSS));
  check('3h. a walked link is drawn as walked', /class="is-walked"/.test(K._mapHtml(run({ rooms: [room('a', 1, 2, 'fight', ['b'], { visited: true }), room('b', 2, 2, 'rest', [], { visited: true, current: true })] }))));
}

console.log('4. The party');
{
  const html = K._partyHtml(run().party);
  check('4a. four citizens with their health in numbers and as a bar', (html.match(/class="kwdg-member/g) || []).length >= 4 && />30 \/ 60</.test(html) && /<span style="width:50%"><\/span>/.test(html));
  check('4b. a downed citizen says Down, with an empty bar', /kwdg-member is-down"[^>]*aria-label="Bram: Down"/.test(html) && />Down</.test(html) && /<span style="width:0%"><\/span>/.test(html));
  check('4c. one who went down and was stood back up is marked (they roll for injury at the end)', /aria-label="Ivy: 44 of 44 health, went down earlier"/.test(html) && (html.match(/kwdg-mark/g) || []).length === 2);
  check('4d. names are escaped', html.includes('Oak &lt;b&gt;') && !html.includes('Oak <b>'));
}

console.log('5. What the room wants');
{
  const fight = K._runHtml(run({ room_open: true, moves: [], can_leave: false, can_flee: true, pending: { kind: 'battle', board: true, battle_id: 77, room: 'fight' } }));
  check('5a. an open fight: Fight, or Flee the dungeon, and what fleeing costs', /data-action="fight"><svg class="kwi kwi-battles".*?<\/svg> Fight</.test(fight) && /data-action="flee"><svg class="kwi kwi-walk".*?<\/svg> Flee the dungeon</.test(fight) && /drops half of what it carries/.test(fight));
  check('5b. no turning back in a fight', !/data-action="leave"/.test(fight));
  check('5c. it names what blocks the way', /Wolf Raider and Boar Bruiser block the way\./.test(fight));
  const boss = K._pendingHtml(run({ pending: { kind: 'battle', board: true, battle_id: 78, room: 'boss' } }));
  check('5d. the boss is announced as the boss', /<svg class="kwi kwi-crown".*?<\/svg> The boss/.test(boss));
  const rest = K._pendingHtml(run({ pending: { kind: 'rest', options: [{ key: 'rest', label: 'Rest by the fire', text: 'Everyone gets back 50%.' }] } }));
  check('5e. a rest room offers its choices in the server\'s words', /data-action="choose" data-option="rest">Rest by the fire</.test(rest) && /Everyone gets back 50%\./.test(rest));
  const land = K._pendingHtml(run({ pending: { kind: 'landing', options: [{ key: 'rest', label: 'Rest by the fire', text: 'a' }, { key: 'deeper', label: 'Go deeper', text: 'b' }] } }));
  check('5f. a landing: rest, or go deeper', /A landing between floors/.test(land) && /data-option="rest"/.test(land) && /data-option="deeper">Go deeper</.test(land));
  const path = K._runHtml(run());
  check('5g. between rooms: choose the next room, or turn back and keep it', /Choose the next room: there are 2 ways on\./.test(path) && /data-action="leave">↩ Turn back and keep it</.test(path));
  check('5h. what the party carries is always on the screen', /<b>Carried:<\/b> 12 wealth · 🦌 Hide ×2/.test(path) && /Carried:/.test(fight));
  check('5i. who the dungeon is written for is said plainly', /Written for a party of villagers\./.test(path) && !/Creatures here have/.test(path));
  check('5j. turning back and fleeing ask first', /title: 'Turn back\?'/.test(J) && /title: 'Flee the dungeon\?', danger: true/.test(J) && /if \(ok\) await post\('run\/leave'\);/.test(J) && /if \(!ok\) return false;\n    return !!\(await post\('run\/flee'\)\);/.test(J));
}

console.log('6. How it ended');
{
  const kept = { wealth: 40, items: [{ name: 'Rare Sap', icon: '🍯', qty: 1 }] };
  const end = (status, result) => K._endHtml(run({ status, result: { kept, lost: { wealth: 0, items: [] }, rolled: [], injuries: [], upgraded: [], ...result } }));
  check('6a. each ending has its own heading', ['cleared', 'left', 'fled', 'defeat', 'timed_out'].every(s => end(s, {}).includes(w.KWIcon.rich(K.ENDINGS[s].title))));
  check('6b. what came home is listed', /Came home<\/div><p>40 wealth · 🍯 Rare Sap ×1</.test(end('cleared', {})));
  const fled = end('fled', { half: true, lost: { wealth: 21, items: [{ name: 'Hide', icon: '🦌', qty: 1 }] } });
  check('6c. what was lost is listed when something was', /Lost<\/div><p>21 wealth · 🦌 Hide ×1</.test(fled) && !/Lost<\/div>/.test(end('left', {})));
  check('6d. nobody down: nobody hurt', /Nobody went down, so nobody was hurt\./.test(end('left', {})));
  const hurt = end('cleared', { rolled: [{ id: 2, no_fatal: true }], injuries: [{ citizen_id: 2, severity: 'wound', narrative: 'Bram took a deep cut to the arm.' }] });
  check('6e. who was at risk, and what happened to them', /Bram was at risk of injury\./.test(hurt) && /kwdg-inj-wound">Bram took a deep cut to the arm\./.test(hurt));
  check('6f. at risk but unhurt says so', /Hazel and Bram were at risk of injury\./.test(end('fled', { rolled: [{ id: 1 }, { id: 2 }] })) && /got away without a wound/.test(end('fled', { rolled: [{ id: 1 }] })));
  check('6g. left idle in a fight: the words say half was kept', /in the middle of a fight, so the party came home with half/.test(end('timed_out', { half: true })) && !/half/.test(end('timed_out', { half: false })));
  check('6h. a citizen who came back a better fighter is named', /Hazel came back a better fighter\./.test(end('cleared', { upgraded: [{ id: 1, name: 'Hazel', combat: 3 }] })));
}

console.log('10. No cards: every fight is on the board');
{
  // The card battles left the dungeons on 2026-11-23 (docs/TACTICS.md §8): the decks, the draft at the door,
  // the card after a fight, honing and the "Class cards" window went with them.
  check('10a. the path screen draws no card and asks for none', !/kwdg-card|kwdg-pick|kwdg-deck|kwdg-coll/.test(J) && !/data-action="(deck|hone|hone-open|pick-door|pick-reward|cards|prepare)"/.test(J)
    && ['_cardHtml', '_deckHtml', '_doorHtml', '_rewardHtml', '_honeHtml', '_collectionHtml', 'openCards', 'battleResult', 'fleeFromBattle'].every(k => !(k in K)));
  check('10b. it calls no card route: nothing to pick, no class cards to read or prepare', !/run\/pick/.test(J) && !/dungeons\/cards/.test(J) && !/quest_run_id/.test(J) && !/startBattleFromQuest/.test(J));
  const old = run({ party: run().party.map(m => ({ ...m, deck: { label: 'Guard', size: 11, cards: [] } })), pending: { kind: 'door', citizens: [] } });
  check('10c. a run that still came with decks or a door to choose at would show neither', !/cards/.test(K._partyHtml(old.party)) && !/🚪/.test(K._runHtml(old)));
  check('10d. a rest room is a rest and nothing else', /data-action="choose" data-option="\$\{esc\(o\.key\)\}"/.test(J) && !/hone/i.test(J.replace(/^\s*\/\/.*$/gm, '')));
  check('10e. Fight closes the path window and opens the room\'s battle on the board', /if \(S\.win\) \{ const w = S\.win; S\.win = null; try \{ w\.close\(\); \} catch \(e\) \{ \/\* gone \*\/ \} \}\n      global\.KWTactics\.openById\(p\.battle_id\)/.test(J));
  check('10f. the stylesheet carries no card rules', !/kwdg-card|kwdg-pick|kwdg-coll|kwdg-prep|cm-dungeon-flee/.test(CSS));
  check('10g. the card battle screen is gone altogether (2026-11-26): its script is not in the folder or on the page', !fs.existsSync(path.join(ROOT, 'js/combat-ui.js')) && !/combat-ui\.js|card-hand-ui|deck-builder/.test(H));
  check('10h. Dev Tools offers no class cards, and says where the skull numbers are', !/data-kwdg="cards"/.test(J) && /How tough each skull's foes are \(health and power\)/.test(J));
}

console.log('8. On the page');
{
  check('8a. the script and the stylesheet are on the page', /<script defer src="\/js\/dungeons\.js\?v=h[0-9a-f]{8}"><\/script>/.test(H) && /<link rel="stylesheet" href="\/css\/dungeons\.css\?v=h[0-9a-f]{8}">/.test(H));
  check('8b. the stylesheet uses the shared colours only', !/#[0-9a-fA-F]{3,8}\b/.test(CSS) && !/rgba?\(/.test(CSS) && /var\(--kw-/.test(CSS));
  check('8c. the pulse on the ways on stops for reduced motion', /@media \(prefers-reduced-motion: reduce\) \{ \.kwdg-room\.can-enter:not\(:disabled\) \{ animation: none; \} \}/.test(CSS));
  check('8d. on a phone: two citizens a row, bigger buttons', /@media \(max-width: 640px\)[\s\S]*?\.kwdg-party \{ grid-template-columns: repeat\(2,[\s\S]*?min-height: var\(--kw-touch\)/.test(CSS));
  check('8e. it is one KWWindow; no inline handlers in its markup', /KWWindow\.open\(\{\s*id: 'dungeon'/.test(J) && !/onclick=/.test(J));
  check('8f. a citizen in a dungeon is shown as away: walking there, inside, or walking home', /if \(c\.dungeon\) return \{ icon: 'skull', label: \(c\.dungeon\.walking === 'out' \? 'Walking to ' : c\.dungeon\.walking === 'home' \? 'Walking home from ' : 'In '\) \+ \(c\.dungeon\.name \|\| 'a dungeon'\) \};/.test(CZ));
}

console.log('9. Dev Tools');
{
  check('9a. a Dungeons tab in Dev Tools (from kindlewood-server)', /cheatSwitchTab\('ct-dungeons',this\);KWDungeon\.devOpen\(\)/.test(DEV) && /id="ct-dungeons-body"/.test(DEV));
  const d = { on: false, party: 4, free_adults: 6, tiers: [{ key: 'green', name: 'Easy', skull: '🟢' }, { key: 'purple', name: 'Nightmare', skull: '🟣' }], lands: ['forest', 'marsh'], stories: [{ key: 'test_green', name: 'The Hollow under the Oak', skull: '🟢', floors: 1 }, { key: 'test_orange', name: 'The Stair below the Crag', skull: '🟠', floors: 2 }], run: null, last: null };
  const html = K._devHtml(d);
  check('9b. it says dungeons are off for players and offers the switch', /Dungeons are <b>off<\/b> for players/.test(html) && /data-kwdg="switch" data-on="1">Turn dungeons on for players</.test(html));
  check('9c. a button for each test dungeon', /data-kwdg="start" data-story="test_green">🟢 Start: The Hollow under the Oak \(1 floor\)</.test(html) && /data-story="test_orange">🟠 Start: The Stair below the Crag \(2 floors\)</.test(html));
  check('9d. nobody free: the start buttons are off; three free: they are on (a party is one to four)', (K._devHtml({ ...d, free_adults: 0 }).match(/data-kwdg="start"[^>]* disabled/g) || []).length === 2 && !/data-kwdg="start"[^>]* disabled/.test(K._devHtml({ ...d, free_adults: 3 })));
  const live = K._devHtml({ ...d, on: true, run: run({ can_flee: true, pending: { kind: 'battle', board: true, battle_id: 1, room: 'fight' } }) });
  check('9e. with a run under way: open it, win the fight, heal, or leave it idle', ['open', 'win', 'heal', 'idle'].every(a => live.includes(`data-kwdg="${a}"`)) && /a fight is open/.test(live) && (live.match(/data-kwdg="start"[^>]* disabled/g) || []).length === 2);
  check('9h. a generated dungeon: choose the skull and the land, give a seed or leave it, and start', /<select id="kwdg-dev-tier"[^>]*><option value="green">🟢 Easy<\/option><option value="purple">🟣 Nightmare<\/option>/.test(html) && /<select id="kwdg-dev-land"[^>]*><option value="forest">Forest<\/option><option value="marsh">Marsh<\/option>/.test(html) && /id="kwdg-dev-seed"[^>]*placeholder="any"/.test(html) && /data-kwdg="generate">Generate and start</.test(html));
  check('9i. the choice is sent to the admin route; an empty seed is left to the server', /devCall\('POST', 'generate', \{ tier: val\('kwdg-dev-tier'\), terrain: val\('kwdg-dev-land'\), seed: seed > 0 \? seed : undefined \}\)/.test(J));
  const made = run({ can_flee: false }); made.dungeon = { ...made.dungeon, generated: true, terrain: 'marsh', seed: 1234 };
  check('9j. a generated run says its skull, land and seed, so it can be made again', /\(🟢 marsh, seed 1234\)/.test(K._devHtml({ ...d, on: true, run: made })) && (K._devHtml({ ...d, on: true, run: made }).match(/data-kwdg="generate"[^>]* disabled/) || []).length === 1);
  const picked = K._devHtml(d, { tier: 'purple', land: 'marsh', seed: '77' });
  check('9k. what was chosen stays chosen when the panel is redrawn', /<option value="purple" selected>/.test(picked) && /<option value="marsh" selected>/.test(picked) && /id="kwdg-dev-seed"[^>]*value="77"/.test(picked) && /el\.addEventListener\('change', keep\);\s*el\.addEventListener\('input', keep\);/.test(J) && /devHtml\(DEV\.data, DEV\.pick\)/.test(J));
  check('9f. one click listener, no inline handlers', /el\.addEventListener\('click', ev => \{ const t = ev\.target\.closest\('\[data-kwdg\]'\);/.test(J));
  check('9g. the admin routes are the ones used', /apiFetch\('\/api\/dungeons\/admin\/' \+ path/.test(J) && ["devCall('GET', 'status')", "devCall('POST', 'test'", "devCall('POST', 'win')", "devCall('POST', 'heal')", "devCall('POST', 'sweep', { idle_run: true })", "devCall('POST', 'switch'"].every(s => J.includes(s)));
}

console.log('11. The class buildings in the Home scene');
{
  const SV = read('js/settlement-view.js'), VE = require('./_engine').source(), CZ = read('js/citizens.js');
  check('11a. the Hearth Shrine has a plot in Town and a look', /id:'town-shrine',\s+area:'town',[^}]*accepts:\['hearth_shrine'\]/.test(SV) && /hearth_shrine: *\{ emoji:/.test(SV));
  check('11b. the Wizard\'s Tower has a plot in the Outskirts and a look', /id:'out-tower',\s+area:'outskirts',[^}]*accepts:\['wizard_tower'\]/.test(SV) && /wizard_tower: *\{ emoji:/.test(SV));
  check('11c. Wizards and Hearthkeepers walk to their own buildings', /wizard: 'wizard_tower', hearthkeeper: 'hearth_shrine'/.test(VE));
  check('11d. both jobs have an icon on a citizen\'s card', /wizard: 'orb', hearthkeeper: 'fire'/.test(CZ));
  const slots = [...SV.matchAll(/\{ id:'([a-z-]+)',\s+area:'(town|outskirts)',\s+x:([\d.]+),\s+y:([\d.]+)/g)].map(m => ({ id: m[1], area: m[2], x: +m[3], y: +m[4] }));
  const near = slots.filter(a => slots.some(b => b !== a && b.area === a.area && b.y === a.y && Math.abs(b.x - a.x) < 10));
  check('11e. no two plots in a row stand closer than a tenth of the field', slots.length === 20 && near.length === 0, near.map(q => q.id).join());
}

console.log('12. Dungeons on the world map');
{
  const L = read('js/kwmap-dungeons.js'), CORE = read('js/kwmap-core.js'), MAIN = read('js/main.js'), PL = read('js/places.js'), RT = read('js/realtime.js'), TOK = read('css/tokens.css');
  const d = (x = {}) => ({ id: 7, q: 5, r: 6, name: 'Windscar <Hollow>', tier: 'green', tier_name: 'Easy', skull: '🟢', terrain: 'hills', floors: 2, intro: 'A cold draught.', suggested_party: 'villagers', band: 'The Night Pack',
    hours_left: 70.4, distance: 3, in_reach: true, mine: null, cleared_by: 0, first_clear: null, busy: false, ...x });
  const people = [{ id: 1, name: 'Ivy', role: 'idle' }, { id: 2, name: 'Hazel', role: 'soldier' }, { id: 3, name: 'Bram <i>', role: 'archer' }, { id: 4, name: 'Oak', role: 'idle' }, { id: 5, name: 'Fern', role: 'idle' }];
  check('12a. the map draws a skull on each tile with a dungeon, after the raid layer', /if \(window\.KWDungeonLayer && this\._uifxCtx\) window\.KWDungeonLayer\.draw\(/.test(CORE) && CORE.indexOf('KWDungeonLayer.draw') > CORE.indexOf('KWRaidLayer.draw')
    && /tiles\.filter\(t => t\.dungeon\)/.test(L) && /<script defer src="\/js\/kwmap-dungeons\.js\?v=h[0-9a-f]+"><\/script>/.test(H));
  check('12b. the map layer asks the server nothing and rolls nothing', !/fetch\(|apiFetch|XMLHttpRequest|Math\.random/.test(L) && /if \(!list\.length\) return;/.test(L));
  check('12c. the ring is the skull\'s colour; gold while the party is inside, faint once the town has been', /inside \? '#f4c95d' : \(RING\[d\.tier\]/.test(L) && /ctx\.globalAlpha = done \? 0\.45 : 1/.test(L)
    && ['green', 'yellow', 'orange', 'red', 'purple'].every(k => new RegExp(k + ": '(#[0-9a-f]{6})'").test(L) && TOK.includes(`--kw-skull-${k}:`) && TOK.match(new RegExp(`--kw-skull-${k}:\\s*(#[0-9a-f]{6})`))[1] === L.match(new RegExp(k + ": '(#[0-9a-f]{6})'"))[1]));
  check('12d. how long is left, in words', K._leftWords(70.4) === 'gone in 3 days' && K._leftWords(30) === 'gone in 30 hours' && K._leftWords(1.2) === 'gone within the hour' && K._leftWords(0) === 'gone');
  check('12e. the facts under the name', K._factsLine(d()) === '2 floors · The Night Pack · written for villagers · gone in 3 days' && K._factsLine(d({ floors: 1, band: null })) === '1 floor · written for villagers · gone in 3 days');
  const open = K.tileHtml({ dungeon: d() }, people);
  check('12f. the tile\'s panel has one short entry for a dungeon: its name, its skull as a dot, one line, and a button to the dungeon\'s own window', /<svg class="kwi kwi-skull".*?<\/svg> Windscar &lt;Hollow&gt; <span class="op-level"><span class="kwdg-dot kwdg-skull-green" aria-hidden="true"><\/span>Easy<\/span>/.test(open)
    && /data-dungeon-about="7"><svg class="kwi kwi-skull".*?<\/svg> The dungeon</.test(open) && /class="op-section op-dungeon kwdg-skull-green"/.test(open) && /3 tiles away · gone in 3 days/.test(open) && !/<Hollow>|<i>/.test(open)
    && !/data-dungeon-crew|data-dungeon-enter|kwdg-packing|No town has cleared|Send up to/.test(open) && open.replace(/<svg class="kwi[\s\S]*?<\/svg>/g, '').length < 600);
  check('12g. that button opens the dungeon\'s window; a party already inside has Open the dungeon in its place', /if \(about\) about\.addEventListener\('click', \(\) => aboutOpen\(tile\.dungeon\)\);/.test(J) && /data-dungeon-open><svg class="kwi kwi-skull".*?<\/svg> Open the dungeon</.test(K.tileHtml({ dungeon: d({ mine: 'active' }) })) && !/data-dungeon-about/.test(K.tileHtml({ dungeon: d({ mine: 'active' }) })));
  const about = K._aboutHtml(d(), false);
  check('12g2. the dungeon\'s window: what it is, in a few facts, the race for it, and one thing to do: Dispatch a party', /class="kwdg kwdg-about kwdg-skull-green"/.test(about) && (about.match(/class="kwdg-fact"/g) || []).length >= 4 && /<dt>Who lives there<\/dt><dd>The Night Pack<\/dd>/.test(about)
    && /<dt>Gone<\/dt><dd>in 3 days<\/dd>/.test(about) && /<svg class="kwi kwi-rankings".*?<\/svg> The race/.test(about) && /data-action="a-dispatch"><svg class="kwi kwi-walk".*?<\/svg> Dispatch a party</.test(about) && /<svg class="kwi kwi-walk".*?<\/svg> 3 tiles away/.test(about) && !/kwcrew|data-crew|data-pack-item/.test(about));
  check('12g3. nobody is listed until Dispatch is pressed: then the party picker and the pack, with a way back', /'a-dispatch'\(\) \{\s+AB\.step = 'send'; AB\.pick = \{ who: \[\], pack: \{\}, view: \{\} \};/.test(J) && /if \(AB\.step === 'send' && AB\.pick\) return sendHtml\(/.test(J) && /back: 'a-back', backLabel: '← The dungeon', send: 'a-send'/.test(J));
  const three = K.tileHtml({ dungeon: d() }, people.slice(0, 3));
  check('12h. where the town cannot go, the window says why and offers no dispatch; a party inside can be opened from it', !/a-dispatch/.test(K._aboutHtml(d({ mine: 'left' }), false)) && /Each town goes in once/.test(K._aboutHtml(d({ mine: 'left' }), false)) && !/a-dispatch/.test(K._aboutHtml(d(), true))
    && /already has a party in another dungeon/.test(K._aboutHtml(d(), true)) && /data-action="a-inside">Open the dungeon</.test(K._aboutHtml(d({ mine: 'active' }), false)));
  const st = (x, busy) => K._standing(d(x), busy);
  check('12i. what the town may do there', st({}).state === 'open' && st({ mine: 'active' }).state === 'inside' && st({ mine: 'cleared' }).words === 'Your town has been here: dungeon cleared. Each town goes in once.'
    && st({ mine: 'fled' }).state === 'done' && st({ in_reach: false, distance: 11 }).words === 'Too far to walk: 11 tiles away. A party goes up to 8 tiles from the town.' && st({}, true).state === 'busy');
  const inside = K.tileHtml({ dungeon: d({ mine: 'active' }) }, people), been = K.tileHtml({ dungeon: d({ mine: 'left' }) }, people), busy = K.tileHtml({ dungeon: d({ busy: true }) }, people);
  check('12j. party inside: open the dungeon; been already, too far or busy: no way in', /data-dungeon-open><svg class="kwi kwi-skull".*?<\/svg> Open the dungeon</.test(inside) && !/data-dungeon-enter/.test(inside) && /turned back\. Each town goes in once\./.test(been) && !/data-dungeon-enter/.test(been)
    && /already has a party in another dungeon/.test(busy) && !/data-dungeon-enter/.test(busy));
  check('12k. who cleared it', /Cleared by 2 towns\. Mossford was first\./.test(K._aboutHtml(d({ cleared_by: 2, first_clear: 'Mossford' }), false)) && /Cleared by 1 town\. /.test(K._aboutHtml(d({ cleared_by: 1, first_clear: 'A' }), false)));
  check('12l. the tile\'s panel shows the card and wires its buttons', /if \(tile\.dungeon && window\.KWDungeon && KWDungeon\.tileHtml\) return KWDungeon\.tileHtml\(tile, _opFreeCitizens\(\)\);/.test(MAIN)
    && /if \(tile\.dungeon && window\.KWDungeon && KWDungeon\.wireTile\) KWDungeon\.wireTile\(body, tile\);/.test(MAIN));
  check('12m. the party is sent to the server, which decides; then the path screen opens', /apiFetch\('\/api\/dungeons\/' \+ encodeURIComponent\(id\) \+ '\/enter', \{ method: 'POST'[^}]*\}, body: JSON\.stringify\(\{ citizen_ids: ids, pack: pack \|\| \{\} \}\)/.test(J)
    && /if \(!ids\.length\) \{ AB\.error = 'Choose who goes\.'; return aboutDraw\(\); \}/.test(J) && /Press again to send them\./.test(J) && /if \(!res\.ok \|\| !d\.ok\) \{ refused\(d\.error\); return \{ error: d\.error \|\| 'They could not go\.' \}; \}/.test(J) && /const d = await enter\(AB\.d\.id, ids, AB\.pick\.pack \|\| \{\}\);/.test(J));
  check('12n. choosing again clears the "only so many" warning', /if \(AB\.pick\) AB\.pick\.short = null;/.test(J) && /AB\.pick\.short !== ids\.length/.test(J));
  const list = K._listHtml([d(), d({ id: 8, name: 'Thornhall', tier: 'red', tier_name: 'Deadly', skull: '🔴', mine: 'active' }), d({ id: 9, mine: 'defeat' })], 8);
  check('12o. The Land → Dungeons lists them: skull, facts, distance, state', (list.match(/class="kwdg-entry /g) || []).length === 3 && /kwdg-entry kwdg-skull-red/.test(list) && /· 3 tiles away/.test(list)
    && /data-action="inside">Open the dungeon</.test(list) && /kwdg-entry kwdg-skull-green is-done/.test(list) && /Your town already has a party in another dungeon\./.test(list) && /data-action="show" data-q="5" data-r="6"/.test(list));
  check('12p. the list leads to the dungeon\'s window, and can show it on the map', /data-action="about" data-id="7"><svg class="kwi kwi-skull".*?<\/svg> The dungeon</.test(K._listHtml([d()], null)) && />Show on the map</.test(list) && /about\(el\) \{ const d = \(MAP\.list \|\| \[\]\)\.find/.test(J));
  check('12q. none found: it says how they are found', /Your town has found no dungeon yet\./.test(K._listHtml([], null)) && /a skull marks each one on the map/.test(K._listHtml([], null)) && /Looking over the land/.test(K._listHtml(null, null)));
  check('12r. the list is read from the server and is one KWWindow', /apiFetch\('\/api\/dungeons'\)/.test(J) && /KWWindow\.open\(\{\s*id: 'dungeon-list'/.test(J));
  check('12s. showing one on the map centres there and opens the tile\'s panel, on a desk and on a phone', /camera\.q = q; camera\.r = r;/.test(J) && /selectWorldTile\(tile\);/.test(J) && /KWShell\.openPanel\(\)/.test(J) && /KWContext\.open\(\)/.test(J));
  check('12t. Dungeons is in The Land\'s menu', /\{ key: 'dungeons', label: 'Dungeons', glyph: 'skull', run: \(\) => global\.KWDungeon && global\.KWDungeon\.listOpen\(\)/.test(PL));
  check('12u. word of a new dungeon: a toast and the map is read again; a run ended by itself is read again', /dungeon_found\(ev\) \{ if \(global\.KWDungeon && global\.KWDungeon\.onEvent\) global\.KWDungeon\.onEvent\(ev\); \}/.test(RT)
    && /dungeon_ended\(ev\)/.test(RT) && /if \(ev\.type === 'dungeon_found'\) \{\s*if \(ev\.message\) toast\(ev\.message\);/.test(J));
  check('12v. when a run ends the map is read again, so the skull goes faint', /MAP\.in_dungeon = null;\s*mapAgain\(\);/.test(J) && /Promise\.resolve\(global\.loadWorldMap\(\)\)\.then/.test(J) && /if \(t && typeof selectWorldTile === 'function'\) selectWorldTile\(t\);/.test(J));
  const dev = K._devHtml({ on: true, party: 4, free_adults: 6, tiers: [], lands: [], stories: [], run: null, last: null, map: { live: 12 } });
  check('12w. Dev Tools: how many are on the map, top it up, or clear them and make new ones', /<b>12<\/b> on the map now\./.test(dev) && /data-kwdg="map-fill">Top the map up now</.test(dev) && /data-kwdg="map-new">Clear them all and make new ones</.test(dev)
    && /devCall\('POST', 'map', \{ expire: a === 'map-new' \}\)/.test(J));
  check('12y. Help explains dungeons, and the dungeon\'s window and the list both lead there', /id: 'dungeons', icon: 'skull', title: 'Dungeons'/.test(read('js/help.js')) && /Flee<\/b> a fight and they drop half/.test(read('js/help.js'))
    && /data-action="help">\?<\/button>/.test(about) && /KWHelp\.open\('dungeons'\)/.test(J) && /data-action="help">\?<\/button>/.test(list));
  const prize = { title: 'Greyfeather\'s Pinion, on silver', icon: '🪶', wealth: 160, from: 'Old Greyfeather' };
  check('12z. a dungeon nobody has cleared says what the first town wins; once cleared it names the town', /No town has cleared it yet\. The first wins 🪶 Greyfeather&#39;s Pinion, on silver \(\+160 wealth\)\./.test(K._aboutHtml(d({ prize }), false))
    && /The first wins 🪶 Greyfeather&#39;s Pinion, on silver/.test(K._listHtml([d({ prize })], null)) && !/The first wins/.test(K._aboutHtml(d({ cleared_by: 1, first_clear: 'A', prize: null }), false)));
  const hall = { have: 2, kinds: 35, total: 3, trophies: [{ tier: 'red', icon: '🪶', title: 'Greyfeather\'s Pinion, on silver', count: 2, words: 'One grey <feather>.', last: { dungeon: 'Thornhall' } }, { tier: 'green', icon: '👑', title: 'Redtooth\'s Crown, on oak', count: 1, words: 'A crown.', last: { dungeon: 'Windmill Deeps' } }] };
  const hh = K._hallHtml(hall);
  check('12A. the trophy hall: how many of the full hall, a chip for each kind in its skull\'s colour, a count for more than one', /<svg class="kwi kwi-rankings".*?<\/svg> Trophy hall <span class="kwdg-hall-count">2 of 35<\/span>/.test(hh) && (hh.match(/class="kwdg-trophy-chip /g) || []).length === 2
    && /kwdg-trophy-chip kwdg-skull-red" title="One grey &lt;feather&gt;\. Won in Thornhall\.">🪶 Greyfeather&#39;s Pinion, on silver <b>×2<\/b>/.test(hh) && !/×1/.test(hh));
  check('12B. an empty hall says how to fill it; the hall is at the foot of the list, and there with no dungeon found', /Empty so far\. Be the first town to clear a dungeon/.test(K._hallHtml({ have: 0, kinds: 35, trophies: [] }))
    && /kwdg-hall/.test(K._listHtml([d()], null, hall)) && /kwdg-hall/.test(K._listHtml([], null, hall)) && K._hallHtml(null) === '' && /MAP\.hall = d\.hall \|\| null/.test(J));
  const won = K._endHtml(run({ status: 'cleared', result: { kept: { wealth: 30, items: [] }, first_clear: true, trophy: { icon: '🪶', title: 'Greyfeather\'s Pinion, on silver', words: 'One grey flight feather.', wealth: 160 } } }));
  check('12C. the last screen of a first clear shows the trophy and the wealth that came with it', /<svg class="kwi kwi-rankings".*?<\/svg> First of any town to clear it/.test(won) && /<b>🪶 Greyfeather&#39;s Pinion, on silver<\/b> now hangs in your trophy hall, and the town is 160 wealth richer\./.test(won)
    && /One grey flight feather\./.test(won) && !/kwdg-trophy/.test(K._endHtml(run({ status: 'cleared', result: { kept: { wealth: 30, items: [] } } }))));
  {
    const MAIN2 = read('js/main.js'), LB = read('js/leaderboard.js');
    const tag = new Function('kwi', MAIN2.match(/function _trophyTag\(s\) \{[\s\S]*?\n\}/)[0] + '; return _trophyTag;')(w.kwi);
    check('12D. a town\'s panel shows how many dungeon trophies it has, yours and other towns\'', /<svg class="kwi kwi-rankings".*?<\/svg> 3 dungeon trophies/.test(tag({ trophies: 3 })) && /<svg class="kwi kwi-rankings".*?<\/svg> 1 dungeon trophy</.test(tag({ trophies: 1 })) && tag({ trophies: 0 }) === '' && tag({}) === ''
      && (MAIN2.match(/_trophyTag\(s\)/g) || []).length >= 3);
    check('12E. Rankings has a Dungeon Trophies board', /B\('trophies', 'Dungeon Trophies', \{ icon: 'rankings'/.test(LB) && /Rankings → Dungeon Trophies/.test(read('js/help.js')));
  }
  check('12x. the list and the card take the skull\'s colour from the shared tokens', ['green', 'yellow', 'orange', 'red', 'purple'].every(k => CSS.includes(`.kwdg-skull-${k}`) && CSS.includes(`var(--kw-skull-${k})`)) && /\.kwdg-entry \{[^}]*border-left: 4px solid var\(--kwdg-skull/.test(CSS));
}

console.log('13. The walk to a dungeon and home');
{
  const KT = read('js/kwmap-travel.js'), RT = read('js/realtime.js'), L = read('js/kwmap-dungeons.js');
  const now = Date.parse('2026-11-26T12:00:00Z'), at = s => new Date(now + s * 1000).toISOString();
  check('13a. the countdown: minutes and seconds, then "now"', K._clock(at(92), now) === '1:32' && K._clock(at(5), now) === '0:05' && K._clock(at(0), now) === 'now' && K._clock(at(-30), now) === 'now');
  check('13b. how long a walk is, in words', K._walkWords(30) === '30 seconds' && K._walkWords(120) === '2 minutes' && K._walkWords(210) === 'about 4 minutes' && K._walkWords(0) === '');
  const road = run({ status: 'travelling', arrives_at: at(92), can_recall: true, moves: [], can_leave: false });
  const th = K._travelHtml(road, now);
  check('13c. on the road: who is walking, how long to the door, and Call them back', /<svg class="kwi kwi-walk".*?<\/svg> On the road/.test(th) && /They reach the door in <b class="kwdg-clock" data-kwdg-clock="[^"]+">1:32<\/b>/.test(th) && /data-action="recall">↩ Call them back</.test(th)
    && (th.match(/class="kwdg-member/g) || []).length >= 4 && !/data-action="enter"/.test(th) && /the dungeon is not used up/.test(th));
  check('13d. a party on the road is the live run: its screen is the road, its subtitle says so', K._subtitle(road) === 'Easy · On the road' && /run\.status === 'travelling' \? travelHtml\(run\) : run\.status === 'active' \? runHtml\(run\) : endHtml\(run\)/.test(J)
    && /run\.status === 'active' \|\| run\.status === 'travelling'\)\) \{ S\.run = run;/.test(J));
  const homing = K._endHtml(run({ status: 'cleared', walking_home: true, home_at: at(150), result: { kept: { wealth: 30, items: [] } } }), now);
  check('13e. after the run: walking home with a countdown, and what they carry', /<svg class="kwi kwi-walk".*?<\/svg> Walking home/.test(homing) && /Back in <b class="kwdg-clock" data-kwdg-clock="[^"]+">2:30<\/b>\. What they carry reaches your stores when they arrive\./.test(homing)
    && /Carrying home/.test(homing) && !/Came home/.test(homing) && /Came home/.test(K._endHtml(run({ status: 'cleared', result: { kept: { wealth: 30, items: [] } } }), now)));
  const back = K._endHtml(run({ status: 'recalled', walking_home: true, home_at: at(20), result: { ending: 'recalled' } }), now);
  check('13f. called back: only the walk home, and the dungeon can still be tried', /↩ Called back/.test(back) && /can still try this dungeon/.test(back) && /Back in <b[^>]*>0:20<\/b>\.<\/p>/.test(back) && !/Injuries|Carrying home|Came home/.test(back));
  check('13g. Call them back asks first, then tells the server', /post\('run\/recall'\)/.test(J) && /title: 'Call them back\?'/.test(J));
  check('13h. the clock ticks once a second while the window is open and asks the server when the time is up', /setInterval\(tickClock, 1000\)/.test(J) && /if \(due && Date\.now\(\) - _asked > 3000 && !S\.busy\) \{ _asked = Date\.now\(\); load\(\); \}/.test(J)
    && /if \(!S\.win\) \{ if \(_clock\) \{ clearInterval\(_clock\); _clock = null; \} return; \}/.test(J));
  const d = (x = {}) => ({ id: 7, q: 5, r: 6, name: 'Windscar Hollow', tier: 'green', tier_name: 'Easy', skull: '🟢', floors: 2, intro: 'A cold draught.', suggested_party: 'villagers', band: 'The Night Pack', hours_left: 70, distance: 3, in_reach: true, mine: null, cleared_by: 0, walk_secs: 90, ...x });
  const people = [1, 2, 3, 4].map(i => ({ id: i, name: 'C' + i, role: 'idle' }));
  check('13i. the dungeon\'s window says how long the walk is', /about 2 minutes each way/.test(K._aboutHtml(d(), false)) && /30 seconds each way/.test(K._aboutHtml(d({ walk_secs: 30 }), false)) && !/each way/.test(K._aboutHtml(d({ walk_secs: 0 }), false)));
  check('13j. on its way: open the dungeon; called back: wait for them', K._standing(d({ mine: 'travelling' })).state === 'inside' && /on its way there/.test(K._standing(d({ mine: 'travelling' })).words)
    && K._standing(d({ mine: 'recalled' })).state === 'wait' && /data-dungeon-open/.test(K.tileHtml({ dungeon: d({ mine: 'travelling' }) }, people)) && !/data-dungeon-enter/.test(K.tileHtml({ dungeon: d({ mine: 'recalled' }) }, people)));
  check('13k. the map\'s ring is gold for a party on its way as well as inside; a called-back party does not fade the skull', /inside = d\.mine === 'active' \|\| d\.mine === 'travelling', done = !!d\.mine && !inside && d\.mine !== 'recalled'/.test(L));
  check('13l. the travel layer names the party and opens the dungeon from its card', /dungeon: 'Dungeon party'/.test(KT) && /dungeon: \['skull', 'Open the dungeon'\]/.test(KT) && /j\.open === 'dungeon' && global\.KWDungeon\) global\.KWDungeon\.open\(\)/.test(KT));
  check('13m. the travel layer is read again when a party sets out, is called back or ends its run', (J.match(/roads\(\);/g) || []).length >= 4 && /KWTravel\.refresh\(\)/.test(J));
  check('13n. arriving at the door and getting home are live events', /dungeon_arrived\(ev\)/.test(RT) && /dungeon_home\(ev\)/.test(RT) && /ev\.type === 'dungeon_arrived'/.test(J) && /ev\.type === 'dungeon_home'/.test(J) && /load\(\); afterEnd\(\);/.test(J));
  const dev = K._devHtml({ on: true, party: 4, free_adults: 6, tiers: [], lands: [], stories: [], run: road, last: null });
  const devHome = K._devHtml({ on: true, party: 4, free_adults: 6, tiers: [], lands: [], stories: [], run: null, last: run({ status: 'left', walking_home: true, home_at: at(50) }) });
  check('13q. when the party that was walking home is in, the stores and citizens are read again', /wasWalking = !!\(S\.last && S\.last\.walking_home\)/.test(J) && /if \(was \|\| \(wasWalking && !\(S\.last && S\.last\.walking_home\)\)\) afterEnd\(\);/.test(J));
  check('13o. Dev Tools can finish the walk, there or home', /data-kwdg="arrive">Finish the walk now</.test(dev) && /walking home with what it found/.test(devHome) && /data-kwdg="arrive"/.test(devHome) && /devCall\('POST', 'arrive'\)/.test(J)
    && !/data-kwdg="arrive"/.test(K._devHtml({ on: true, party: 4, free_adults: 6, tiers: [], lands: [], stories: [], run: run(), last: null })));
  check('13p. Help says the party walks there and home', /walk there<\/b>, half a minute a tile/.test(read('js/help.js')) && /walks home<\/b>, and what it carries reaches your stores when it arrives/.test(read('js/help.js')));
}

console.log('14. Event rooms, blessings and curses, keepsakes');
{
  const ev = { kind: 'event', key: 'mossy_shrine', title: 'The Mossy <Shrine>', icon: '⛩️', text: 'A shrine to the old wood.', options: [
    { key: 'offer', label: 'Leave an offering', kind: 'certain', cost: 15, disabled: true, why: 'The party is carrying 10 wealth; this takes 15.' },
    { key: 'tend', label: 'Tend it', kind: 'try', chance: 81, who: { id: 2, name: 'Hazel', role: 'Hearthkeeper', suited: true }, suits: 'a Hearthkeeper', stat: 'charisma', win: 'blessing: The Wood\'s Favour (Endurance +2), everyone heals 10%', lose: 'curse: Slighted (Agility −1)' },
    { key: 'dig', label: 'Dig under it', kind: 'try', chance: 31, who: { id: 1, name: 'Ash', role: 'Farmer', suited: false }, suits: 'a Miner', stat: 'strength', win: 'a keepsake', lose: 'they lose 15% health' },
    { key: 'wager', label: 'Wager', kind: 'gamble', chance: 50, cost: 20, win: '40 wealth', lose: 'nothing' },
    { key: 'pass', label: 'Walk on', kind: 'certain', text: 'nothing' },
  ] };
  const html = K._pendingHtml(run({ room_open: true, moves: [], pending: ev }));
  check('14a. an event room shows its situation and a button for each option', /⛩ The Mossy &lt;Shrine&gt;/.test(html) && /A shrine to the old wood\./.test(html) && (html.match(/data-action="choose"/g) || []).length === 5 && /data-option="tend"/.test(html) && !/<Shrine>/.test(html));
  check('14b. a try shows its chance and who would try, and what each end brings', />81%<\/span> <b>Hazel<\/b> \(Hearthkeeper\) tries/.test(html) && /<b>If it comes off:<\/b> blessing: The Wood&#39;s Favour \(Endurance \+2\), everyone heals 10%\./.test(html) && /<b>If not:<\/b> curse: Slighted/.test(html));
  check('14c. good odds and poor odds look different; a try by the wrong citizen says who would do it better', /kwdg-odds is-good"[^>]*>81%/.test(html) && /kwdg-odds is-poor"[^>]*>31%/.test(html) && /<i>\(better with a Miner\)<\/i>/.test(html) && !/better with a Hearthkeeper/.test(html) && /\.kwdg-odds\.is-good/.test(CSS) && /\.kwdg-odds\.is-poor/.test(CSS));
  check('14d. a gamble shows plain odds; a cost is on the button; an option the party cannot pay for is greyed and says why', />50%<\/span> A gamble/.test(html) && /Wager <span class="kwdg-cost"><svg class="kwi kwi-wealth".*?<\/svg> 20<\/span>/.test(html) && /data-option="offer" disabled/.test(html) && /The party is carrying 10 wealth; this takes 15\./.test(html));
  check('14e. a certain option says what it does, or that nothing happens', /Nothing happens\./.test(html) && /Nothing here can take the last of anyone&#39;s health|Nothing here can take the last of anyone's health/.test(html));
  const hap = { key: 'mossy_shrine', title: 'The Mossy Shrine', icon: '⛩️', option: 'tend', label: 'Tend it', kind: 'try', won: true, chance: 81, roll: 40, who: { id: 2, name: 'Hazel', role: 'Hearthkeeper' }, text: 'Cleared of dead leaves.', lines: ['A blessing: 🌿 The Wood\'s Favour. Endurance +2 for the rest of the run.', 'Everyone gets back 10% of their health.'] };
  const after = K._runHtml(run({ happened: hap, carried: [{ key: 'woods_favour', kind: 'blessing', name: 'The Wood\'s Favour', icon: '🌿', says: 'Endurance +2 for the rest of the run.' }, { key: 'spores', kind: 'curse', name: 'Blight Spores', icon: '🍄', says: 'Everyone starts the next fight poisoned.', fights: 1 }, { key: 'old_banner', kind: 'keepsake', name: 'Old Banner', icon: '🚩', says: 'First attack +4.' }] }));
  check('14f. once answered, the screen says what came of it: who tried, the chance, how it went, and each thing it changed', /kwdg-happened/.test(after) && /The Mossy Shrine: Tend it/.test(after) && /Hazel tried it: a 81% chance\. <b>It came off\.<\/b>/.test(after) && /Cleared of dead leaves\./.test(after) && (after.match(/<li>/g) || []).length === 2);
  check('14g. a miss is said as plainly', /It did not come off\./.test(K._happenedHtml({ ...hap, won: false })) && /is-lost/.test(K._happenedHtml({ ...hap, won: false })) && !/tried it/.test(K._happenedHtml({ ...hap, kind: 'certain', won: null })) && /The party took the gamble/.test(K._happenedHtml({ ...hap, kind: 'gamble', who: null })));
  check('14h. what the run carries is listed under the path: blessings, curses and keepsakes, each saying what it does', /kwdg-carried/.test(after) && /kwdg-chip is-blessing"[^>]*title="Endurance \+2 for the rest of the run\."/.test(after) && /kwdg-chip is-curse/.test(after) && /Blight Spores <i>\(next fight\)<\/i>/.test(after) && /kwdg-chip is-keepsake/.test(after)
    && K._carriedHtml([]) === '' && /\.kwdg-chip\.is-curse/.test(CSS) && /\.kwdg-chip\.is-keepsake/.test(CSS));
  check('14i. while an event waits for an answer, the last room\'s result is not shown over it', !/kwdg-happened/.test(K._runHtml(run({ room_open: true, moves: [], pending: ev, happened: hap }))));
  const fightHtml = K._pendingHtml(run({ room_open: true, moves: [], pending: { kind: 'battle', board: true, battle_id: 9, room: 'event', foes: [{ key: 'rat_cutpurse', name: 'Rat Cutpurse' }] } }));
  check('14j. a fight an event wakes names whoever was woken, not the room\'s own list', /Rat Cutpurse block the way/.test(fightHtml) && !/Wolf Raider/.test(fightHtml) && /data-action="fight"/.test(fightHtml));
  check('14k. a keepsake found in a treasure room is in the toast', /and a keepsake: \$\{d\.found\.keepsake\.icon\} \$\{d\.found\.keepsake\.name\}/.test(J));
  const T = read('js/tactics.js');
  check('14l. the battle says what the run carried into it, and what keepsake a fight brought', /Carried into this fight/.test(T) && /\(\(f && f\.gained\) \|\| \[\]\)\.map\(g => `Gained: \$\{g\} `\)/.test(T));
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  check('14m. the stylesheet still uses tokens only', !/#[0-9a-fA-F]{3,8}\b|rgba?\(|!important/.test(bare) && !/var\(--kw-ok\)/.test(bare));
  check('14n. Help says what an event is, a try, a blessing, a curse and a keepsake', /Some rooms are <b>events<\/b>/.test(read('js/help.js')) && /the chance is shown before you choose/.test(read('js/help.js')) && /<b>keepsake<\/b>/.test(read('js/help.js')));
}

console.log('15. Supplies: packing, the pack on the path, and in a fight');
{
  const T = read('js/tactics.js');
  const list = [{ key: 'bandage', name: 'Bandage', icon: '🩹', says: 'Heals a third.', have: 3 }, { key: 'rope', name: 'Rope', icon: '🪢', says: 'Catches a miss.', have: 0 }, { key: 'tonic', name: 'Tonic <b>', icon: '🧪', says: 'Stronger.', have: 1 }];
  const pk = K._packingHtml(list);
  check('15a. the dungeon\'s card offers what the town has in store, with how many to take', (pk.match(/data-pack-item=/g) || []).length === 2 && /data-pack-item="bandage"/.test(pk) && /max="3"/.test(pk) && /\(3 in store\)/.test(pk) && !/data-pack-item="rope"/.test(pk) && /Tonic &lt;b&gt;/.test(pk) && /data-pack-count/.test(pk));
  check('15b. with nothing in store it says who makes supplies', /Nothing to pack\. A carpenter makes bandages, rations, torches, rope and tonic at the workshop/.test(K._packingHtml([])) && /Nothing to pack/.test(K._packingHtml(list.map(x => ({ ...x, have: 0 })))));
  check('15c. what is packed is sent with the party, and too many for the party is said before it is sent', /body: JSON\.stringify\(\{ citizen_ids: ids, pack: pack \|\| \{\} \}\)/.test(J) && /keepPack\(AB\.pick, 'dungeon-about'\);/.test(J) && /supplies at most\. Pack fewer, or send more\./.test(J) && /apiFetch\('\/api\/dungeons\/supplies'\)/.test(J));
  const pack = [{ key: 'bandage', name: 'Bandage', icon: '🩹', says: 'Heals a third.', qty: 2, use: 'one', why: null }, { key: 'field_rations', name: 'Field Rations', icon: '🥖', says: 'A tenth.', qty: 1, use: 'all', why: null }, { key: 'rope', name: 'Rope', icon: '🪢', says: 'Catches a miss.', qty: 1, use: null, why: 'A rope is used by itself, when a try in an event misses.' }];
  const on = K._packHtml(run({ pack, can_use: true })), off = K._packHtml(run({ pack, can_use: false }));
  check('15d. the path lists the pack: a bandage with who to use it on, rations for everyone, a rope that is not used from here', /kwdg-pack/.test(on) && /🩹 Bandage <i>×2<\/i>/.test(on) && /data-supply-who="bandage"/.test(on) && (on.match(/<option /g) || []).length === 4 && /Bram \(down\)/.test(on) && /Hazel \(30\/60\)/.test(on)
    && (on.match(/data-action="use"/g) || []).length === 2 && /data-item="field_rations"/.test(on) && !/data-supply-who="field_rations"/.test(on) && /A rope is used by itself/.test(on) && !/data-item="rope"/.test(on));
  check('15e. in a fight nothing is used from the path; an empty pack shows nothing', !/data-action="use"/.test(off) && /In a fight, use it from the battle\./.test(off) && K._packHtml(run({ pack: [] })) === '' && K._packHtml(run({})) === '');
  check('15f. using one asks the server, which says what came of it', /post\('run\/use', \{ item, citizen: sel \? Number\(sel\.value\) : undefined \}\)/.test(J) && /toast\('🎒 ' \+ d\.used\.line\)/.test(J) && /\+ packHtml\(run\)/.test(J));
  const evp = K._pendingHtml(run({ room_open: true, moves: [], pending: { kind: 'event', key: 'x', title: 'X', icon: '❓', text: 'T', rope: true, options: [{ key: 'pass', label: 'Walk on', kind: 'certain', text: 'nothing' }] } }));
  check('15g. an event says when a rope in the pack will catch a miss', /There is a rope in the pack: the first try that misses costs nothing/.test(evp) && !/rope in the pack/.test(K._pendingHtml(run({ room_open: true, moves: [], pending: { kind: 'event', key: 'x', title: 'X', icon: '❓', text: 'T', options: [] } }))));
  check('15h. a tonic drunk on the way is shown as that citizen\'s', /Tonic: Hazel/.test(K._carriedHtml([{ key: 'tonic', kind: 'blessing', name: 'Tonic', icon: '🧪', says: 'Stronger.', fights: 1, who: 1, who_name: 'Hazel' }])));
  check('15i. in a battle the pack is a tab of its own, with how many are left, shared by the party', /tabs\.push\(\{ key: 'pack', school: 'supplies', name: 'Pack', icon: '🎒', list: pack, pack: true \}\)/.test(T) && /left = x\.pool \? \(st\.pool \|\| \{\}\)\[x\.pool\] \|\| 0 :/.test(T) && /`× \$\{left\} left`/.test(T) && /Using one takes this citizen\\'s action, and the pack is shared/.test(T));
  check('15j. a supply says what it does, and is shown as it is used', /heals \$\{a\.healPct > 0\.3 \? 'a third'/.test(T) && /blows a fifth stronger this fight/.test(T) && /ev\.type === 'edge'/.test(T) && /ev\.type === 'light'/.test(T));
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  check('15k. the stylesheet still uses tokens only', !/#[0-9a-fA-F]{3,8}\b|rgba?\(|!important/.test(bare) && /\.kwdg-supply \{/.test(CSS) && /\.kwdg-packing-row \{/.test(CSS));
}

console.log('16. Bonds in the party, the talk by the fire, the omen at the door');
{
  const T = read('js/tactics.js');
  const party = [{ id: 1, name: 'Hazel Ashby', hp: 60, max: 66, down: false, was_down: false, bond_health: 10, bonds: [{ id: 2, name: 'Bram Ashby', kind: 'partners', kind_name: 'Partners', icon: '💞', label: 'partner', health: 6 }, { id: 3, name: 'Cob Ashby', kind: 'kin', kind_name: 'Kin', icon: '🌳', label: 'child', health: 4 }] },
    { id: 2, name: 'Bram Ashby', hp: 50, max: 53, down: false, was_down: false, bond_health: 6, bonds: [{ id: 1, name: 'Hazel Ashby', kind: 'partners', kind_name: 'Partners', icon: '💞', label: 'partner', health: 6 }] },
    { id: 4, name: 'Ivy', hp: 44, max: 44, down: false, was_down: false, bond_health: 0, bonds: [] }];
  const ph = K._partyHtml(party);
  check('16a. each of the party has a face, and those who are bound show to whom and what it is worth', (ph.match(/kwtc-hero-face kwdg-face/g) || []).length === 3 && (ph.match(/class="kwdg-bonds"/g) || []).length === 2 && /💞 Bram<\/span>/.test(ph) && /🌳 Cob<\/span>/.test(ph) && /\+10% health/.test(ph) && /\+6% health/.test(ph)
    && /Bound to Bram Ashby \(partner\) and Cob Ashby \(child\): 10% more health in this party, and side by side in a fight each takes a tenth less from every hit\./.test(ph));
  check('16b. the faces are the battle screen\'s own, drawn after each paint', /global\.KWTactics\.faces\(el,/.test(J) && /render\(body\) \{ body\.innerHTML = bodyHtml\(\); faces\(body\); \}/.test(J) && /faces: facesIn,/.test(T) && /function facesIn\(el, species, tries\)/.test(T) && /\.kwdg-member > \.kwdg-face \{ grid-row: 1 \/ span 3; \}/.test(CSS));
  const omen = K._pendingHtml(run({ room: null, moves: [], pending: { kind: 'omen', cards: 3, text: 'Before the party goes in, it draws an omen.' } }));
  check('16c. at the door: three cards face down, each a button, and nothing of what they hold', (omen.match(/data-action="choose" data-option="omen:/g) || []).length === 3 && /data-option="omen:2"/.test(omen) && /aria-label="Draw the first card"/.test(omen) && (omen.match(/kwdg-omen-back/g) || []).length === 3 && !/kwdg-omen-front/.test(omen) && /draws an omen/.test(omen));
  const drawn = { picked: 1, cards: [{ key: 'sodden', kind: 'curse', name: 'Sodden', icon: '💧', says: 'Agility −2.' }, { key: 'keen_edges', kind: 'blessing', name: 'Keen Edges', icon: '⚔️', says: 'Strength +2.' }, { key: 'warmed', kind: 'blessing', name: 'Warmed <b>', icon: '🔥', says: 'Endurance +1.' }] };
  const shown = K._omenShownHtml(drawn);
  check('16d. drawn: all three are turned over, the one drawn first; it says what the party now carries', (shown.match(/kwdg-omen-front/g) || []).length === 3 && /is-shown is-blessing is-drawn/.test(shown) && (shown.match(/is-left/g) || []).length === 2 && /The omen: a blessing/.test(shown) && /<b>⚔️ Keen Edges\.<\/b> Strength \+2\./.test(shown) && /Warmed &lt;b&gt;/.test(shown)
    && /\.kwdg-omen-c\.is-shown\.is-left \.kwdg-omen-in \{ animation-delay: 1\.1s; \}/.test(CSS) && /@keyframes kwdg-turn/.test(CSS));
  check('16e. the drawn cards are shown while the party stands at the door, and a curse is named as one', /atDoor && run\.omen && run\.status === 'active' \? omenShownHtml\(run\.omen\)/.test(J) && K._runHtml(run({ room: null, moves: [], pending: { kind: 'omen', cards: 3, text: 't' } })).indexOf('kwdg-omen') < K._runHtml(run({ room: null, moves: [], pending: { kind: 'omen', cards: 3, text: 't' } })).indexOf('kwdg-map') && /The omen: a curse/.test(K._omenShownHtml({ picked: 0, cards: drawn.cards })) && K._omenShownHtml(null) === '');
  const tk = { topics: [{ key: 'fishing', label: 'Fishing', icon: '🎣' }, { key: 'music', label: 'Music', icon: '🎵' }], gain: 6, loss: -2, members: [{ id: 1, name: 'Hazel Ashby', known: { likes: ['fishing'], dull: null, fine: [] } }, { id: 2, name: 'Bram Ashby', known: { likes: [], dull: 'music', fine: [] } }, { id: 4, name: 'Ivy', known: { likes: [], dull: null, fine: [] } }] };
  const rest = { kind: 'rest', talk: tk, options: [{ key: 'rest', label: 'Rest by the fire', text: 'Everyone gets back 50%.' }, { key: 'talk', label: 'Let two of them talk', text: 'Everyone rests a while (25%).' }] };
  const restHtml = K._pendingHtml(run({ room_open: true, moves: [], pending: rest }));
  check('16f. a rest offers a full rest, or a talk: the talk opens a chooser and is not sent as it is', /data-action="choose" data-option="rest"/.test(restHtml) && /data-action="talk-open"/.test(restHtml) && !/data-option="talk"/.test(restHtml));
  const pick0 = K._talkPickHtml(tk, { open: true, who: [], topic: null }), pick2 = K._talkPickHtml(tk, { open: true, who: [1, 2], topic: 'fishing' });
  check('16g. the chooser: tap two of the party (the first speaks), then a topic; it cannot be sent until all three are chosen', (pick0.match(/data-action="talk-who"/g) || []).length === 3 && (pick0.match(/data-action="talk-topic"/g) || []).length === 2 && /data-action="talk-go" disabled/.test(pick0) && /Hazel <i>speaks<\/i>/.test(pick2) && /Bram <i>listens<\/i>/.test(pick2)
    && !/data-action="talk-go" disabled/.test(pick2) && /kwdg-topic is-on" data-action="talk-topic" data-topic="fishing"/.test(pick2));
  check('16h. what is known of what each likes is marked on the topics, for the two who are chosen', /🎣 Fishing <span title="Hazel is known to like this"><svg class="kwi kwi-heart".*?<\/svg><\/span>/.test(pick2) && /🎵 Music <span title="Bram is known to find this dull"><svg class="kwi kwi-sleep".*?<\/svg><\/span>/.test(pick2) && (pick0.match(/<svg class="kwi kwi-heart".*?<\/svg>/g) || []).length === 1 && /bond grows by 6; if not it slips by 2/.test(pick2));
  check('16i. the talk is asked of the server with who and what; the first chosen speaks', /post\('run\/talk', \{ a: t\.who\[0\], b: t\.who\[1\], topic: t\.topic \}\)/.test(J) && /if \(S\.talk\.who\.length >= 2\) S\.talk\.who\.shift\(\); S\.talk\.who\.push\(id\);/.test(J));
  const told = { a: { id: 1, name: 'Hazel Ashby', felt: 'likes' }, b: { id: 2, name: 'Bram Ashby', felt: 'fine' }, topic: 'fishing', topic_label: 'Fishing', icon: '🎣', chance: 60, roll: 12, got_along: true, delta: 6, bond: 61, bond_state: 'close', was_state: 'friends', rested: 25, rested_full: 50,
    lines: [{ who: 1, text: 'Did I ever tell you about the pike?' }, { who: 2, text: 'Is that so?' }, { who: 1, text: 'It is good to talk.' }] };
  const scene = K._talkedHtml(told), flat = K._talkedHtml({ ...told, got_along: false, delta: -2, bond_state: 'friends' });
  check('16j. the scene: the two of them with their faces, what was said in turn, and what came of it', /By the fire: Hazel and Bram talk about fishing/.test(scene) && (scene.match(/kwdg-face is-big/g) || []).length === 2 && (scene.match(/class="kwdg-say /g) || []).length === 3 && /kwdg-say is-a" style="--kwdg-i:0">Did I ever tell you about the pike\?/.test(scene) && /kwdg-say is-b" style="--kwdg-i:1"/.test(scene)
    && /<b>They got along\.<\/b> Their bond grows by 6: they are close friends now\. The two of them rested in full \(50%\); everyone else 25%\./.test(scene));
  check('16k. a talk that fell flat says so, and that everyone rested a while', /<b>It fell flat\.<\/b> Their bond slips by 2\. Everyone rested a while \(25%\)\./.test(flat) && /is-flat/.test(flat) && K._talkedHtml(null) === '' && /\+ talkedHtml\(run\.talked\)/.test(J));
  check('16l. in a battle: the bond is on the card, in the forecast and on a hit, and a tether is drawn between two who stand side by side', /class="kwtc-passive kwtc-bond/.test(T) && /side by side with someone they are bound to \(−10%\)/.test(T) && /if \(ev\.beside\) float\(v, '🤝 Side by side'/.test(T) && /E\(\)\.besideBond\(st, u\) : null;/.test(T) && /🤝 <b>Bonds<\/b>/.test(T));
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  check('16m. the stylesheet still uses tokens only, and keeps still for those who ask', !/#[0-9a-fA-F]{3,8}\b|rgba?\(|!important/.test(bare) && /@media \(prefers-reduced-motion: reduce\) \{\s+\.kwdg-omen-c\.is-shown \.kwdg-omen-in \{ animation: none; transform: rotateY\(180deg\); \}/.test(CSS));
}

console.log('17. Dungeons from the tavern\'s board: contracts, The Lantern Road, a rumour');
{
  const card = (o) => ({ key: 'contract:2026-11-30:easy', kind: 'contract', dungeon_id: 9, title: 'The Root Cellar', name: 'The Root Cellar', tier: 'green', tier_name: 'Easy', skull: '🟢', terrain: 'forest', floors: 1, intro: 'Roots and damp earth.',
    boss: 'Greyfeather', suggested_party: 'villagers', band: 'The Night Pack', who: 'A tinker will pay to have it quiet again.', tiles: 5, walk_secs: 150, reward: { wealth: 40, items: [] }, state: 'open', ending: null, ...(o || {}) });
  const chapter = card({ key: 'story:lantern_1:2026-11-30', kind: 'story', title: 'The Lantern Road: The Dark Mile', name: 'The Hollow by the Dark Mile', band: null, who: null, tiles: 4, walk_secs: 120,
    reward: { wealth: 50, items: [{ item_key: 'brass_lantern', name: 'Brass Hearth-lantern', icon: '🏮', qty: 1 }] } });
  const story = { key: 'lantern_road', title: 'The Lantern Road', icon: '🏮', giver: 'Maren Tallowick, the lamplighter', about: 'There used to be a lit lamp at every mile.', honour: 'the Lantern-keepers', done: false,
    chapters: [{ n: 1, key: 'lantern_1', title: 'The Dark Mile', pitch: 'The lamps on the east road have gone out.', state: 'open', card: chapter }, { n: 2, key: 'lantern_2', title: 'The Drowned Lamps', pitch: null, state: 'locked' }, { n: 3, key: 'lantern_3', title: 'The First Flame', pitch: null, state: 'locked' }] };
  const data = { ok: true, day: '2026-11-30', rotates_at: new Date(Date.now() + 5 * 3600e3 + 12 * 60e3).toISOString(), in_dungeon: null, contracts: [card(), card({ key: 'contract:2026-11-30:hard', tier: 'red', tier_name: 'Deadly', skull: '🔴', name: 'Mosswell', reward: { wealth: 260, items: [] } })],
    story, rumour: { cost: 25, reach: 8, far: 16, on_map: true, heard: null }, rules: { party: 4, walk_secs: 30 } };
  const html = K._questsHtml(data, null, [], [], '', '');
  check('17a. the board: the story, two contracts and a rumour, and when the contracts turn over', (html.match(/class="kwdg-q kwdg-skull-/g) || []).length === 3 && /kwdg-story/.test(html) && /kwdg-contracts/.test(html) && /kwdg-rumour/.test(html) && /New contracts in 5 h 1[12] min\./.test(html) && /Looking over the board/.test(K._questsHtml(null)));
  const c = K._questCardHtml(card(), false);
  check('17b. a contract: its skull, how far and how long the walk is, who is paying, and what a clear pays', /kwdg-skull-green is-open/.test(c) && /<span class="kwdg-dot kwdg-skull-green" aria-hidden="true"><\/span>Easy/.test(c) && /5 tiles off · about 3 minutes each way/.test(c) && /A tinker will pay/.test(c) && /The Night Pack/.test(c) && /written for villagers/.test(c)
    && /A clear pays<\/span><span class="kwdg-pay-chip"><svg class="kwi kwi-wealth".*?<\/svg> 40 wealth<\/span><span class="kwdg-q-pay-note">on top of what they find/.test(c) && /data-action="q-pick" data-key="contract:2026-11-30:easy">Choose a party/.test(c));
  check('17c. a card says where it stands: under way, cleared, or spent; and a town with a party out cannot send another', /data-action="q-inside"/.test(K._questCardHtml(card({ state: 'underway' }), false)) && />Cleared\. The contract is paid\./.test(K._questCardHtml(card({ state: 'done' }), false))
    && /Your town has been: turned back\. One go at each contract\./.test(K._questCardHtml(card({ state: 'spent', ending: 'left' }), false)) && !/q-pick/.test(K._questCardHtml(card({ state: 'spent', ending: 'left' }), false))
    && /data-action="q-pick" data-key="[^"]+" disabled>/.test(K._questCardHtml(card(), true)) && /already has a party in a dungeon/.test(K._questCardHtml(card(), true)));
  const st = K._storyHtml(story, false);
  check('17d. The Lantern Road: a lamp for each chapter, the one on the board with its pitch and what it pays', (st.match(/class="kwdg-lamp is-/g) || []).length === 3 && /kwdg-lamp is-open/.test(st) && (st.match(/kwdg-lamp is-locked/g) || []).length === 2 && /0 of 3/.test(st)
    && /class="kwdg-pitch">The lamps on the east road/.test(st) && /is-story/.test(st) && /kwdg-pay-chip is-item">🏮 Brass Hearth-lantern/.test(st) && /Maren Tallowick/.test(st));
  const stDone = K._storyHtml({ ...story, done: true, chapters: story.chapters.map(x => ({ ...x, state: 'done', card: undefined })) }, false);
  const stLate = K._storyHtml({ ...story, chapters: [{ ...story.chapters[0], state: 'tomorrow', card: { ...chapter, state: 'spent', ending: 'defeat' } }, story.chapters[1], story.chapters[2]] }, false);
  check('17e. a chapter that went badly is up again tomorrow; a road that is done says so, with the party\'s name', /kwdg-lamp is-tomorrow/.test(stLate) && /Again tomorrow/.test(stLate) && /Maren will ask again when the board turns over/.test(stLate) && !/q-pick/.test(stLate)
    && (stDone.match(/kwdg-lamp is-done/g) || []).length === 3 && /3 of 3/.test(stDone) && /Every lamp on the road burns/.test(stDone) && /<b>the Lantern-keepers<\/b>/.test(stDone) && !/kwdg-q /.test(stDone));
  const ru = K._rumourHtml(data.rumour), heard = K._rumourHtml({ ...data.rumour, heard: { dungeon_id: 4, name: 'The Old Sett', skull: '🟡', tier_name: 'Moderate', q: 3, r: 9, distance: 12, gone: false } });
  check('17f. a rumour: its price and what it is; once bought, what was heard and a way to see it on the map', /data-action="q-rumour"><svg class="kwi kwi-tankard".*?<\/svg> Buy a round \(25 wealth\)/.test(ru) && /up to 16 tiles, where a party normally walks 8/.test(ru) && /The Old Sett<\/b> \(Moderate\), 12 tiles off/.test(heard)
    && /data-action="q-show" data-q="3" data-r="9"/.test(heard) && !/q-rumour/.test(heard) && /not on the map yet/.test(K._rumourHtml({ ...data.rumour, on_map: false })) && !/q-rumour/.test(K._rumourHtml({ ...data.rumour, on_map: false })));
  const people = [{ id: 1, name: 'Hazel', role: 'soldier' }, { id: 2, name: 'Bram', role: 'farmer' }, { id: 3, name: 'Cob', role: 'archer' }, { id: 4, name: 'Dee', role: 'idle' }, { id: 5, name: 'Elm', role: 'idle' }];
  const supplies = [{ key: 'bandage', name: 'Bandage', icon: '🩹', says: 'Heals.', have: 3 }];
  const send = K._questsHtml(data, { key: 'contract:2026-11-30:easy', who: [1, 3], pack: { bandage: 2 } }, people, supplies, '', '');
  const full = K._sendHtml(card(), { key: 'x', who: [1, 2, 3, 4], pack: {} }, people, supplies, 4, 'Choose who goes.');
  check('17g. choosing a party: each free adult is a button pressed in or out, with how many are going; what was packed is kept', /kwdg-send/.test(send) && (send.match(/data-crew-id="/g) || []).length === 5 && (send.match(/kwcrew-row is-on/g) || []).length === 2 && /2 of 4/.test(send) && /data-crew-mount/.test(send)
    && /kwcrew-name">Hazel<\/b><span class="kwcrew-class">🛡️ Guard</.test(send) && /value="2" data-pack-item="bandage"/.test(send) && /data-action="q-send"><svg class="kwi kwi-skull".*?<\/svg> Send them: about 3 minutes on foot/.test(send) && /data-action="q-back"/.test(send) && !/kwdg-contracts/.test(send));
  check('17h. a full party closes the rest; nobody chosen cannot be sent; what went wrong is said', /data-crew-id="5" aria-pressed="false" disabled/.test(full) && /role="alert">Choose who goes\./.test(full) && /data-action="q-send" disabled/.test(K._sendHtml(card(), { key: 'x', who: [], pack: {} }, people, supplies, 4, ''))
    && /No adult is free to go/.test(K._sendHtml(card(), { key: 'x', who: [], pack: {} }, [], supplies, 4, '')));
  check('17i. the party is sent with the card\'s key, who goes and the pack; a rumour is bought from the server', /apiFetch\('\/api\/dungeons\/quests\/accept', \{ method: 'POST'[^\n]+body: JSON\.stringify\(\{ key: QB\.pick\.key, citizen_ids: ids, pack: QB\.pick\.pack \|\| \{\} \}\)/.test(J)
    && /apiFetch\('\/api\/dungeons\/quests\/rumour', \{ method: 'POST' \}\)/.test(J) && /apiFetch\('\/api\/dungeons\/quests'\)/.test(J) && /SUPPLY\.slots \* ids\.length/.test(J));
  const q = { kind: 'contract', title: 'The Root Cellar', chapter: null, of: null, tiles: 5, reward: { wealth: 40, items: [] } };
  const sq = { kind: 'story', title: 'The Lantern Road: The Dark Mile', chapter: 1, of: 3, tiles: 4, reward: chapter.reward };
  const going = K._runHtml(run({ dungeon: { ...run().dungeon, source: 'quest', quest: q } }));
  check('17j. on the path a quest\'s dungeon says what it is and what a clear pays, and the title says so too', /class="kwdg-quest-line"><svg class="kwi kwi-quests".*?<\/svg> <b>A contract from the tavern<\/b>: a clear pays 40 wealth on top of what they find\./.test(going)
    && / · Contract$/.test(K._subtitle(run({ dungeon: { ...run().dungeon, quest: q } }))) && / · The Lantern Road 1 of 3$/.test(K._subtitle(run({ dungeon: { ...run().dungeon, quest: sq } }))) && K._questLineHtml(null) === '' && K._questTag(null) === '');
  const paid = K._questEndHtml({ kind: 'story', title: 'The Lantern Road: The First Flame', chapter: 3, of: 3, paid: { wealth: 220, items: [{ name: 'Everburning Lantern', icon: '🔥', qty: 1 }] }, outro: 'carried the first flame home.', honour: 'the Lantern-keepers' });
  check('17k. at the end: a chapter is told in the story\'s words with what it paid and the name it gave; a contract that was not cleared says it is spent', /is-paid/.test(paid) && /chapter 3 of 3/.test(paid) && /class="kwdg-pitch">They carried the first flame home\./.test(paid)
    && /<b>Paid:<\/b> 220 wealth · 🔥 Everburning Lantern ×1\./.test(paid) && /calls them <b>the Lantern-keepers<\/b>/.test(paid) && /A contract pays only for a clear\. This one is spent\./.test(K._questEndHtml({ kind: 'contract', title: 'x', paid: null }))
    && /on the board again when the board next turns over/.test(K._questEndHtml({ kind: 'story', title: 'x', paid: null })) && K._questEndHtml(null) === '' && /\+ questEndHtml\(r\.quest\)/.test(J));
  const QS = read('js/quests.js'), PL = read('js/places.js'), HP = read('js/help.js');
  check('17l. the notice board and The Road both lead to it, where dungeons are on; Dev Tools can put the board up again', /qb-mode-btn-dungeon" onclick="closeNoticeboard\(\);KWDungeon\.questsOpen\(\)"/.test(QS) && /KWDungeon\.questsOpen && KWDungeon\.on\(\)/.test(QS)
    && /key: 'dungeons', label: 'Dungeons', glyph: 'skull', desc: 'Contracts, The Lantern Road and tavern rumours'/.test(PL) && /link\('KWDungeon\.questsOpen'\)/.test(HP) && /The tavern's board<\/b> has dungeons of its own/.test(HP)
    && /data-kwdg="quests-new"/.test(J) && /data-kwdg="quests-story"/.test(J) && /devCall\('POST', 'quests\/reset', \{ story: a === 'quests-story' \}\)/.test(J));
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  check('17m. the board\'s styles: two contracts side by side (one column on a phone), lamps that light, tokens only', /\.kwdg-contracts \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/.test(CSS) && /\.kwdg-contracts \{ grid-template-columns: minmax\(0, 1fr\); \}/.test(CSS)
    && /\.kwdg-lamp\.is-done \.kwdg-lamp-glass/.test(CSS) && /\.kwdg-goer\.is-on/.test(CSS) && !/#[0-9a-fA-F]{3,8}\b|rgba?\(|!important/.test(bare) && !/z-index:\s*\d/.test(bare) && /prefers-reduced-motion: reduce\) \{ \.kwdg-lamp \.kwdg-lamp-glass \{ animation: none; \} \}/.test(CSS));
}

console.log('18. Chests, the loot table, the party picker and the full screen');
{
  const CH = read('js/chest.js'), CCSS = read('css/chest.css'), TOK = read('css/tokens.css'), PK = read('js/citizen-picker.js'), PCSS = read('css/citizen-picker.css'), T = read('js/tactics.js');
  const C = w.KWChest, CR = w.KWCrew;
  const chest = { id: '0:boss', kind: 'gilded', chest: { name: 'Gilded chest', icon: '👑' }, item: 'mithril_blade', name: 'Mithril <Blade>', icon: '⚔️', rarity: 'epic', seen: false,
    reel: [{ icon: '🗡️', rarity: 'common' }, { icon: '🛡️', rarity: 'uncommon' }, { icon: '🏹', rarity: 'rare' }, { icon: '⚔️', rarity: 'epic' }] };
  const ch = C.html(chest, { where: '🔴 Deadly · The Keep' });
  check('18a. a chest waits shut: its kind and where it was found, a button to open it, and a way to skip', /class="kwch is-waiting is-gilded kwch-epic"/.test(ch) && /<h2 class="kwch-title">Gilded chest<\/h2>/.test(ch) && /🔴 Deadly · The Keep/.test(ch)
    && /class="kwch-chest" data-kwch="open" aria-label="Open the chest"/.test(ch) && /data-kwch="skip"/.test(ch) && /Tap the chest to open it/.test(ch) && /role="dialog" aria-modal="true"/.test(ch));
  check('18b. the reel is the pieces the server sent, the last of them what was won; its name is escaped', (ch.match(/class="kwch-piece /g) || []).length === 4 && /kwch-piece kwch-epic is-won">⚔️<\/span><\/div>/.test(ch) && /kwch-won-name">Mithril &lt;Blade&gt;</.test(ch) && /kwch-won-rarity">Epic</.test(ch) && !/<Blade>/.test(ch));
  check('18c. until it is revealed nothing on the screen is in the piece\'s colour, and every piece on the reel is a shadow', /\.kwch \{\s+--kwch-c: var\(--kw-gold\)/.test(CCSS) && /\.kwch\.is-revealed\.kwch-epic\s+\{ --kwch-c: var\(--kw-rarity-epic\)/.test(CCSS)
    && !/\.kwch\.kwch-(common|uncommon|rare|epic|legendary)\s*\{/.test(CCSS) && /\.kwch-piece \{[^}]*filter: brightness\(0\)/.test(CCSS) && /\.kwch\.is-revealed \.kwch-piece\.is-won \{\s+visibility: visible; filter: drop-shadow/.test(CCSS));
  const p = r => C.plan({ rarity: r }, false);
  check('18d. the rarer the piece the bigger the show: more sparks and a longer reel each step, a flash from epic, the screen shakes for legendary', ['common', 'uncommon', 'rare', 'epic', 'legendary'].every((r, i, a) => i === 0 || (p(r).sparks > p(a[i - 1]).sparks && p(r).spin > p(a[i - 1]).spin && p(r).rings >= p(a[i - 1]).rings))
    && p('common').sparks === 8 && p('legendary').sparks === 70 && !p('rare').flash && p('epic').flash && !p('epic').quake && p('legendary').quake && p('legendary').rings === 3 && p('common').rings === 0);
  const calm = C.plan(chest, true);
  check('18e. for those who ask for stillness there is no reel and no sparks: the chest is open and says what it held', calm.spin === 0 && calm.sparks === 0 && !calm.flash && !calm.quake && /@media \(prefers-reduced-motion: reduce\) \{\s+\.kwch, \.kwch \*, \.kwch \*::after \{ animation: none; transition: none; \}/.test(CCSS) && /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/.test(CH));
  check('18f. the chest rocks and hops while it waits, sits large in the middle, and its lid is thrown back when opened', /\.kwch\.is-waiting \.kwch-chest \{ animation: kwch-rock/.test(CCSS) && /@keyframes kwch-rock/.test(CCSS) && /\.kwch\.is-waiting \.kwch-seat \{ transform: translateY\(-130px\) scale\(1\.3\); \}/.test(CCSS)
    && /\.kwch\.is-opening \.kwch-lid,[^{]*\{ transform: perspective\(420px\) rotateX\(-74deg\); \}/.test(CCSS) && /strip\.style\.transition = `transform \$\{p\.spin\}ms cubic-bezier/.test(CH));
  const bareC = CCSS.replace(/\/\*[\s\S]*?\*\//g, '');
  check('18g. the chest\'s styles use tokens only; the five rarities and the chest\'s wood are tokens', !/#[0-9a-fA-F]{3,8}\b|rgba?\(|!important/.test(bareC) && !/z-index:\s*\d/.test(bareC) && ['common', 'uncommon', 'rare', 'epic', 'legendary'].every(r => new RegExp(`--kw-rarity-${r}:\\s+#[0-9a-f]{6}`).test(TOK))
    && /--kw-chest-wood:/.test(TOK) && /--kw-veil:/.test(TOK) && /href="\/css\/chest\.css\?v=/.test(H) && /src="\/js\/chest\.js\?v=/.test(H));
  check('18h. the dungeon screen opens a chest it has not shown yet, one at a time, then tells the server; never over a battle', /const next = \(run\.chests \|\| \[\]\)\.find\(c => !c\.seen && !CH\.shown\[run\.id \+ ':' \+ c\.id\]\)/.test(J) && /if \(!run \|\| !S\.win \|\| CH\.playing \|\| !global\.KWChest\) return;/.test(J)
    && /apiFetch\('\/api\/dungeons\/run\/chest', \{ method: 'POST'[^\n]+body: JSON\.stringify\(\{ run_id: run\.id, id: next\.id \}\)/.test(J) && /S\.win\.refresh\(\); \} catch \(e\) \{ \/\* closed \*\/ \}\n    chestCheck\(\);/.test(J));
  const shut = K._lootShown({ wealth: 16, items: [{ item: 'mithril_blade', name: 'Mithril Blade', icon: '⚔️', qty: 1 }, { item: 'hide', name: 'Hide', icon: '🟫', qty: 2 }] }, [chest]);
  const keptShut = K._lootShown({ wealth: 5, items: [{ item_key: 'mithril_blade', name: 'Mithril Blade', qty: 2 }] }, [chest]);
  check('18i. what a shut chest holds is not listed with what the run carries, so the list does not give it away', shut.items.length === 1 && shut.items[0].item === 'hide' && keptShut.items[0].qty === 1 && K._lootShown({ wealth: 1, items: [{ item: 'mithril_blade', qty: 1 }] }, [{ ...chest, seen: true }]).items.length === 1
    && /lootLine\(lootShown\(run\.loot, run\.chests\)\)/.test(J) && /lootLine\(lootShown\(r\.kept, run\.chests\), 'Nothing'\)/.test(J) && /f\.chest \? `\$\{f\.chest\.icon\} \$\{f\.chest\.name\}, still shut\. `/.test(T));
  const chips = K._chestsHtml([{ ...chest, seen: true }, { ...chest, id: '0:e', kind: 'iron', chest: { name: 'Iron-bound chest', icon: '🧰' }, seen: false }]);
  check('18j. the chests a run has found are listed: an opened one in its piece\'s colour, a shut one as shut', /kwdg-chest-chip kwdg-rar-epic/.test(chips) && /Mithril &lt;Blade&gt; <i>Epic<\/i>/.test(chips) && /kwdg-chest-chip is-shut">🧰 Iron-bound chest <i>still shut<\/i>/.test(chips) && K._chestsHtml([]) === '' && /\+ chestsHtml\(run\.chests\)/.test(J));
  const lt = K._lootHtml({ ok: true, luck: 1, rarities: ['common', 'uncommon', 'rare', 'epic', 'legendary'], tiers: [{ key: 'green', name: 'Easy', skull: '🟢' }, { key: 'purple', name: 'Nightmare', skull: '🟣' }],
    table: [{ kind: 'gilded', name: 'Gilded chest', icon: '👑', says: 'The boss\'s own.', tiers: [{ tier: 'green', odds: [20, 62, 18, 0, 0] }, { tier: 'purple', odds: [0, 5, 50, 37, 8] }] }] });
  check('18k. the loot table can be read in the game: each chest, each skull, each rarity in its colour, a dash where there is no chance', /<th scope="row"><span class="kwdg-dot kwdg-skull-purple" aria-hidden="true"><\/span>Nightmare<\/th>/.test(lt) && /<td class="kwdg-rar-legendary">8%<\/td>/.test(lt) && /<td class="kwdg-rar-epic"><span class="kwdg-lt-none">–<\/span><\/td>/.test(lt)
    && /<th scope="col" class="kwdg-rar-rare">Rare<\/th>/.test(lt) && /settled when it is found/.test(lt) && /data-action="loot">\$\{kwi\('gift'\)\} What chests hold/.test(J) && /apiFetch\('\/api\/dungeons\/loot'\)/.test(J));

  const people = [{ id: 1, name: 'Hazel', role: 'soldier', career: { level: 3 }, starred: false }, { id: 2, name: 'Bram <i>', role: 'farmer', career: { level: 9 }, starred: false }, { id: 3, name: 'Cob', role: 'archer', career: { level: 5 }, starred: true },
    { id: 4, name: 'Dee', role: 'idle', starred: false }, { id: 5, name: 'Elm', role: 'farmer', career: { level: 2 }, starred: false }];
  const names = (who, view) => CR.shown(people, who, view).map(x => x.id).join();
  check('18l. the picker lists by level, the starred always first, those already chosen before both; or by name', names([], {}) === '3,2,1,5,4' && names([5], {}) === '5,3,2,1,4' && names([], { sort: 'name' }) === '3,2,4,5,1');
  check('18m. a search by name and a class (or the fighters) narrow it; whoever is chosen stays listed', names([], { q: 'ha' }) === '1' && names([], { cls: 'farmer' }) === '2,5' && names([], { cls: 'fighters' }) === '3,1' && names([2], { cls: 'fighters' }) === '2,3,1' && names([], { q: 'zz' }) === '');
  const ph = CR.html(people, [1], {}, 4);
  check('18n. each citizen shows their class and level and has a star to press; the tools are a search box, an order, and the classes with how many', (ph.match(/data-crew-id="/g) || []).length === 5 && (ph.match(/data-crew-star="/g) || []).length === 5 && /kwcrew-row is-on"/.test(ph)
    && /<b class="kwcrew-name">Hazel<\/b><span class="kwcrew-class">🛡️ Guard<\/span><span class="kwcrew-level"[^>]*>Lv 3</.test(ph) && /data-crew-star="3" aria-pressed="true"[^>]*><svg class="kwi kwi-star".*?<\/svg></.test(ph) && /data-crew-q placeholder="Search by name"/.test(ph)
    && /data-crew-sort="level" aria-pressed="true"/.test(ph) && /data-crew-cls="fighters"[^>]*><svg class="kwi kwi-battles".*?<\/svg> Fighters <i>2<\/i>/.test(ph) && /data-crew-cls=""[^>]*>Everyone <i>5<\/i>/.test(ph) && /Bram &lt;i&gt;/.test(ph) && !/Bram <i>/.test(ph));
  const fullP = CR.listHtml(people, [1, 2, 3, 4], {}, 4);
  check('18o. a full party closes the rest; nobody free, or nobody matching, says so', /data-crew-id="5" aria-pressed="false" disabled/.test(fullP) && !/data-crew-id="1" aria-pressed="true" disabled/.test(fullP) && /No adult is free to go/.test(CR.listHtml([], [], {}, 4)) && /Nobody free matches that/.test(CR.listHtml(people, [], { q: 'zz' }, 4)));
  check('18p. the star is kept by the server and honoured by the tavern\'s own picker', /apiFetch\(`\/api\/citizens\/\$\{encodeURIComponent\(id\)\}\/star`, \{ method: 'POST'/.test(PK) && /sort\(\(a, b\) => \(starred\(b\.id\) \? 1 : 0\) - \(starred\(a\.id\) \? 1 : 0\)\)/.test(PK) && /class="kwp-star"/.test(PK));
  check('18q. both places a dungeon party is chosen use it: the tavern\'s board and the map\'s panel', /global\.KWCrew\.mount\(m, \{ people: freePeople, who: pick\.who, view: pick\.view, max: party,/.test(J) && /mountCrew\(body, QB\.pick,/.test(J) && /mountCrew\(body, AB\.step === 'send' \? AB\.pick : null, MAP\.party,/.test(J) && !/data-dungeon-pick=/.test(J));
  const bareP = PCSS.slice(PCSS.indexOf('KWCrew')).replace(/\/\*[\s\S]*?\*\//g, '');
  check('18r. the picker\'s styles use tokens only, and it is one column on a phone and in the map\'s panel', !/#[0-9a-fA-F]{3,8}\b|rgba?\(|!important/.test(bareP) && /\.op-dungeon \.kwcrew-list \{ grid-template-columns: minmax\(0, 1fr\)/.test(PCSS) && /@media \(max-width: 640px\) \{ \.kwcrew-list \{ grid-template-columns: minmax\(0, 1fr\)/.test(PCSS));

  const rh = K._runHtml(run({ rooms: [room('a', 1, 2, 'fight', ['b'], { visited: true }), room('b', 2, 2, 'fight', [], { can_enter: true, enemies: [{ key: 'wolf', name: 'Wolf Raider', icon: '🐺' }] })], moves: ['b'] }));
  const order = ['kwdg-col-party', 'kwdg-col-map', 'kwdg-col-room', 'kwdg-col-kit'].map(c => rh.indexOf(c));
  check('18s. the run is four parts in order: the party, the path, the room, what they carry', /class="kwdg kwdg-run"/.test(rh) && order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1])) && /<section class="kwdg-col kwdg-col-map" aria-label="The path">/.test(rh));
  check('18t. with nothing to decide the room\'s side lists the ways on, each a button that says what the room is', /class="kw-box kwdg-ways"/.test(rh) && /class="kwdg-way kwdg-way-fight" data-action="enter" data-room="b"/.test(rh) && /<i>Wolf Raider<\/i>/.test(rh) && K._waysHtml(run({ room_open: true, moves: [], pending: { kind: 'rest', options: [] } })) === '');
  check('18u. the dungeon\'s window is the whole screen; wide, the four parts are three columns; narrow, they stack', /const sizeFor = run => \(run && run\.status === 'active' \? 'full' : run && run\.status === 'travelling' \? 'M' : 'L'\);/.test(J) && /icon: 'skull', size: S\.size,/.test(J) && /\.kww-backdrop:has\(> \.kww-full\[data-kww="dungeon"\]\) \{ padding: 0; \}/.test(CSS)
    && /@media \(min-width: 1000px\) \{\s+\.kwdg-cols \{\s+display: grid; grid-template-columns: minmax\(230px, 290px\) minmax\(0, 1fr\) minmax\(300px, 400px\)/.test(CSS) && /grid-template-areas: "party map room" "kit map room"/.test(CSS)
    && /\.kwdg-cols \{ display: flex; flex-direction: column;/.test(CSS) && /\.kwdg-col-party \.kwdg-party \{ grid-template-columns: minmax\(0, 1fr\); \}/.test(CSS));
}

console.log('19. From the owner\'s play, 2026-12-01: the road, the window\'s size, what a piece does, the land that flashed by');
{
  const T = read('js/tactics.js'), CH = read('js/chest.js'), CCSS = read('css/chest.css'), TOK = read('css/tokens.css');
  const walking = run({ status: 'travelling', started_at: new Date(Date.now() - 30e3).toISOString(), arrives_at: new Date(Date.now() + 90e3).toISOString(), walk_secs: 120, can_recall: true });
  const road = K._roadHtml(walking, false);
  check('19a. the road is a strip from home to the door with the party walking along it, as far as the walk has gone', /class="kwdg-roadway" data-kwdg-road/.test(road) && /style="--kwdg-go:25%"/.test(road) && (road.match(/kwdg-face/g) || []).length === walking.party.length && /<i>Home<\/i>/.test(road) && /<i>The door<\/i>/.test(road)
    && K._goPct('2026-01-01T00:00:00Z', '2026-01-01T00:01:40Z', Date.parse('2026-01-01T00:00:50Z')) === 50 && K._goPct('2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z') === 100);
  check('19b. the clock\'s tick moves them; walking home is the same strip the other way', /doc\.querySelectorAll\('\[data-kwdg-road\]'\)\.forEach\(el => \{ el\.style\.setProperty\('--kwdg-go'/.test(J) && /class="kwdg-roadway is-home"/.test(K._roadHtml({ ...walking, ended_at: walking.started_at, home_at: walking.arrives_at }, true))
    && /\.kwdg-roadway\.is-home \.kwdg-road-walker \{ left: calc\(100% - var\(--kwdg-go, 0%\)\); \}/.test(CSS) && /\$\{roadHtml\(run, true, now\)\}<p>Back in/.test(J));
  check('19c. the window is the whole screen only while the party is inside: a window on the road, and when the run is over', K._sizeFor({ status: 'active' }) === 'full' && K._sizeFor({ status: 'travelling' }) === 'M' && K._sizeFor({ status: 'cleared' }) === 'L' && K._sizeFor(null) === 'L'
    && /if \(S\.size !== sizeFor\(run\)\) \{ const w = S\.win; S\.win = null; try \{ w\.close\(\); \} catch \(e\) \{ \/\* gone \*\/ \} openWin\(\); return; \}/.test(J));
  check('19d. back from a battle, the dungeon\'s screen is put up before the battle is taken away, so the land never shows between them', /after\.then\(\(\) => global\.KWDungeon\.open\(\)\)\.then\(done, done\);/.test(T) && /const done = \(\) => \{ S\.leaving = false; close\(\); \};/.test(T));
  const piece = { name: 'Mithril Blade', icon: '⚔️', rarity: 'epic', kind: 'gilded', chest: { name: 'Gilded chest' }, seen: true, about: { slot: 'weapon', stats: { combat: 7, scouting: 0 }, says: 'Light as a reed, and it never dulls.' } };
  check('19e. what a piece is and does, in a line: where it is worn and what it adds', w.KWChest.aboutLine(piece.about) === 'Weapon · Combat +7' && w.KWChest.aboutLine({ slot: 'trinket', stats: { fishing: 2, scouting: 2 } }) === 'Trinket · Fishing +2, Scouting +2' && w.KWChest.aboutLine(null) === '');
  const shown = w.KWChest.html({ ...piece, reel: [{ icon: '⚔️', rarity: 'epic' }] }, {});
  check('19f. on the chest\'s screen a bubble over what was won says so, and gives the piece\'s own words: on hover or focus, always on a touch screen', /class="kwch-bubble" role="tooltip"><b>Mithril Blade<\/b><span class="kwch-bubble-line">Weapon · Combat \+7<\/span><span class="kwch-bubble-says">Light as a reed, and it never dulls\.<\/span>/.test(shown)
    && /class="kwch-won" role="status" aria-live="polite" tabindex="0"/.test(shown) && /\.kwch\.is-revealed \.kwch-won:hover \.kwch-bubble,/.test(CCSS) && /@media \(hover: none\) \{ \.kwch\.is-revealed \.kwch-bubble \{ opacity: 1;/.test(CCSS) && w.KWChest.bubbleHtml({ name: 'x' }) === '');
  const chip = K._chestsHtml([piece]);
  check('19g. a chest\'s chip has the same bubble, with how rare the piece is and which chest it came from', /class="kwdg-chest-chip kwdg-rar-epic" tabindex="0">/.test(chip) && /class="kwdg-tip" role="tooltip"><b>Mithril Blade<\/b><span class="kwdg-tip-from">Epic · from gilded chest<\/span><span class="kwdg-tip-line">Weapon · Combat \+7<\/span>/.test(chip)
    && /\.kwdg-chest-chip:hover \.kwdg-tip, \.kwdg-chest-chip:focus \.kwdg-tip \{ display: flex; \}/.test(CSS));
  check('19h. a skull\'s colour is a dot drawn by the page, and newer emoji fall back to a web font where a device has none', K._dot('red') === '<span class="kwdg-dot kwdg-skull-red" aria-hidden="true"></span>' && /\.kwdg-dot \{ display: inline-block;/.test(CSS)
    && /--kw-font-emoji: 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji';/.test(TOK) && /--kw-font-body:  'Crimson Pro', Georgia, serif, var\(--kw-font-emoji\);/.test(TOK) && /family=Noto\+Color\+Emoji/.test(H));
  const deeper = K._runHtml(run({ floor: 1, room: null, moves: [], omens: 1, omen: null, pending: { kind: 'omen', cards: 3, floor: 1, text: 'A new floor, and a new omen: one of three cards, face down. Whatever it is, it is added to what the party already carries.' } }));
  check('19i. a floor deeper there are three new cards to draw, face down: the first floor\'s are not turned over again', (deeper.match(/data-action="choose" data-option="omen:/g) || []).length === 3 && /added to what the party already carries/.test(deeper) && !/kwdg-omen-front/.test(deeper));
}

console.log('20. A start the server refuses is never silent (the owner\'s report, 2026-12-01)');
{
  const RT = read('js/realtime.js');
  check('20a. a refusal is a toast as well as words beside the button, from the map, the tavern\'s board and Dev Tools', /function refused\(msg\) \{\s+const why = msg \|\| 'They could not go\.';\s+toast\('⚠️ ' \+ why/.test(J)
    && /if \(!res\.ok \|\| !d\.ok\) \{ QB\.error = d\.error \|\| 'They could not go\.'; refused\(d\.error\); return questsDraw\(\); \}/.test(J) && /if \(a === 'start' \|\| a === 'generate'\) \{ refused\(e\.message\);/.test(J));
  check('20b. refused because the town\'s party is already out: that party\'s dungeon is opened, and the lists are read again', /const PARTY_OUT = \/already has a party in a dungeon\/i;/.test(J)
    && /load\(\)\.then\(\(\) => \{ mapAgain\(\); if \(S\.run && !S\.win\) openWin\(\); if \(MAP\.win\) listLoad\(\); if \(QB\.win && !QB\.pick\) questsLoad\(\); \}\)/.test(J) && /PARTY_OUT\.test\(why\) \? ' Opening it\.' : ''/.test(J));
  check('20c. a party setting out is news to every dungeon screen: the map, the lists and Dev Tools are read again', /dungeon_started\(ev\) \{ if \(global\.KWDungeon && global\.KWDungeon\.onEvent\) global\.KWDungeon\.onEvent\(\{ \.\.\.ev, type: 'dungeon_started' \}\); \}/.test(RT)
    && /if \(ev\.type === 'dungeon_started'\) \{\s+if \(!S\.busy && !S\.run\) load\(\);\s+mapAgain\(\);/.test(J) && /if \(DEV\.el && DEV\.el\.isConnected && DEV\.el\.offsetParent !== null\) devOpen\(\);/.test(J));
  const out = K._devHtml({ on: true, party: 4, free_adults: 9, stories: [{ key: 'test_green', name: 'The Hollow', skull: '🟢', floors: 1 }], tiers: [], lands: [], run: run({ status: 'travelling' }) }, {});
  const free = K._devHtml({ on: true, party: 4, free_adults: 9, stories: [{ key: 'test_green', name: 'The Hollow', skull: '🟢', floors: 1 }], tiers: [], lands: [], run: null, last: null }, {});
  check('20d. Dev Tools says why its start buttons are closed while a party is out', /A party is already out<\/b> \(in [^)]*, on the road\)\. A town sends one party at a time/.test(out) && /data-kwdg="start" data-story="test_green" disabled/.test(out) && !/A party is already out/.test(free) && !/data-story="test_green" disabled/.test(free));
  const busy = K._aboutHtml({ id: 7, name: 'W', tier: 'green', tier_name: 'Easy', floors: 1, hours_left: 60, distance: 3, in_reach: true, mine: null, cleared_by: 0 }, true);
  check('20e. a dungeon\'s window, while the town\'s party is in another, has no Dispatch and leads to where the party is', !/a-dispatch/.test(busy) && /already has a party in another dungeon/.test(busy) && /data-action="a-inside">See where your party is</.test(busy));
}

console.log('21. Something met on the road home');
{
  const T = read('js/tactics.js'), RT = read('js/realtime.js');
  const opt = (o) => ({ key: 'pay', label: 'Pay the toll', kind: 'certain', safe: false, text: 'lose 15% of the wealth carried', ...o });
  const meeting = { key: 'bridge_toll', title: 'Brigands at the <Bridge>', icon: '🌉', text: 'A plank bridge.', state: 'waiting', idle_hours: 24, safe: 'pay', battle_id: null, carrying: { wealth: 122, items: [{ name: 'Hide', icon: '🟫', qty: 2 }] },
    options: [opt({ safe: true }), opt({ key: 'talk', label: 'Talk them down', kind: 'try', chance: 57, who: { id: 2, name: 'Bram', role: 'Merchant', suited: true }, suits: 'a Merchant', stat: 'charisma', win: 'nothing', lose: 'lose 30% of the wealth carried' }),
      opt({ key: 'fight', label: 'Fight them', text: 'a fight with brigands, won: 30 wealth, lost: lose 50% of the wealth carried' })] };
  const stopped = run({ status: 'cleared', meeting, walking_home: false, on_road: true, ended_at: new Date().toISOString(), home_at: null, result: { ending: 'cleared', kept: { wealth: 122, items: [] } } });
  const mh = K._meetHtml(stopped);
  check('21a. a party stopped on the road: the road with the party standing half way, the meeting, and that they are waiting', /class="kwdg-roadway is-home is-stopped" style="--kwdg-go:50%"/.test(mh) && /class="kwdg-road-met">🌉</.test(mh) && !/data-kwdg-road/.test(mh) && /They are waiting for you\./.test(mh)
    && /Brigands at the &lt;Bridge&gt;/.test(mh) && !/<Bridge>/.test(mh) && /class="kwdg-pitch">A plank bridge\./.test(mh));
  check('21b. its choices are buttons with their odds, as an event room\'s; and what they are carrying is said', (mh.match(/data-action="meet" data-option="/g) || []).length === 3 && /data-action="meet" data-option="talk"/.test(mh) && /class="kwdg-odds"[^>]*>57%</.test(mh) && /<b>Bram<\/b> \(Merchant\) tries/.test(mh)
    && /They are carrying:<\/b> 122 wealth · 🟫 Hide ×2/.test(mh) && /Lose 15% of the wealth carried\./.test(mh));
  check('21c. it says nothing reaches the stores until it is settled, and what the party does if nobody answers', /Nothing they carry reaches your stores until this is settled/.test(mh) && /never more than half/.test(mh) && /Left for 24 hours, they will pay the toll and walk on\./.test(mh));
  const off = K._meetHtml({ ...stopped, meeting: { ...meeting, options: [opt({ safe: true }), opt({ key: 'fight', label: 'Fight them', disabled: true, why: 'Nobody is on their feet to fight.' })] } });
  check('21d. a choice the party cannot take is closed, and says why', /data-action="meet" data-option="fight" disabled/.test(off) && /Nobody is on their feet to fight\./.test(off));
  const fighting = K._meetHtml({ ...stopped, meeting: { ...meeting, state: 'fighting', battle_id: 91, options: [] } });
  check('21e. where it came to a fight that is not over, the only way on is back into it', /data-action="meet-fight" data-battle="91"><svg class="kwi kwi-battles".*?<\/svg> To the fight</.test(fighting) && !/data-action="meet" /.test(fighting) && /the fight is not over/.test(fighting));
  check('21f. the window shows a stopped party before anything else, and its heading says so', /const shownRun = \(\) => \(S\.road && S\.road\.meeting \? S\.road : \(S\.run \|\| S\.last\)\);/.test(J) && /if \(run\.meeting\) return meetHtml\(run\);/.test(J) && /if \('road' in d\) S\.road = d\.road \|\| null;/.test(J)
    && K._subtitle(stopped) === 'Easy · Stopped on the road home');
  check('21g. the answer is sent to the server; a choice to fight opens the battle', /const d = await post\('run\/meet', \{ option: el\.getAttribute\('data-option'\) \}\);/.test(J) && /if \(d && d\.board_battle_id\) ACTIONS\['meet-fight'\]/.test(J) && /global\.KWTactics\.openById\(Number\(el\.getAttribute\('data-battle'\)\)\)/.test(J));
  const told = { key: 'bridge_toll', title: 'Brigands at the Bridge', icon: '🌉', option: 'talk', label: 'Talk them down', kind: 'try', won: false, chance: 57, roll: 80, who: { id: 2, name: 'Bram', role: 'Merchant' }, text: 'They did not like the tone.', lines: ['−37 wealth'] };
  const met = K._metHtml(told, null), fought = K._metHtml({ ...told, option: 'fight', label: 'Fight them', kind: 'certain', won: null, chance: null, who: null, text: 'The hat goes into the river.', fought: true, won_fight: true, after_text: 'The hat was not empty.', lines: ['+30 wealth'] }, { injuries: [{ severity: 'scratch', narrative: 'Bram took a glancing blow.' }] });
  check('21h. the run\'s last screen tells what happened on the road: the choice, the roll, what changed', /On the road home: 🌉 Brigands at the Bridge/.test(met) && /<b>Talk them down\.<\/b> They did not like the tone\./.test(met) && /Bram tried it: a 57% chance\. <b>It did not come off\.<\/b>/.test(met) && /<li>−37 wealth<\/li>/.test(met) && K._metHtml(null) === ''
    && /\+ metHtml\(run\.met, r\.road\)/.test(J));
  check('21i. and of a fight: that it was won or lost, what came of it, and who was hurt', /<b>They won the fight\.<\/b>/.test(fought) && /The hat goes into the river\. The hat was not empty\./.test(fought) && /<li>\+30 wealth<\/li>/.test(fought) && /Bram took a glancing blow\./.test(fought)
    && /They lost the fight/.test(K._metHtml({ ...told, fought: true, won_fight: false }, null)) && /Nobody answered, so they took the cautious way/.test(K._metHtml({ ...told, kind: 'certain', idle: true }, null)));
  check('21j. the battle\'s last screen speaks of the road, not of a dungeon run ending', /dn\.road \? `On the road home: \$\{dn\.road\.text \|\| ''\}/.test(T) && /inDungeon && S\.setup\.road \? 'Beaten on the road: the party walks on with what that leaves it\.'/.test(T) && /S\.setup\.road \? 'Back to the road' :/.test(T));
  check('21k. a party stopping, and a meeting settled, are live news: the screen reads again and says so', /dungeon_met\(ev\)/.test(RT) && /dungeon_road\(ev\)/.test(RT) && /else if \(ev\.type === 'dungeon_met'\) \{ if \(ev\.message\) toast\(ev\.message\); if \(!S\.busy\) load\(\); roads\(\); \}/.test(J));
  const dev = K._devHtml({ on: true, party: 4, free_adults: 9, stories: [], tiers: [], lands: [], run: null, last: run({ status: 'cleared', walking_home: true }), road: null }, {});
  check('21l. Dev Tools can make the party walking home meet something now, and choose which', /data-kwdg="meet">Meet something on the road now</.test(dev) && /<option value="wolves">Wolves on the Scent<\/option>/.test(dev) && /devCall\('POST', 'meet', \{ key: sel \? sel\.value : '' \}\)/.test(J)
    && /stopped on the road home/.test(K._devHtml({ on: true, party: 4, free_adults: 9, stories: [], tiers: [], lands: [], run: null, last: null, road: stopped }, {})));
  check('21m. stopped, the party stands still on the strip and the meeting\'s mark pulses above it; still for those who ask', /\.kwdg-roadway\.is-stopped \.kwdg-road-walker \{ animation: none; \}/.test(CSS) && /\.kwdg-road-met \{[^}]*animation: kwdg-met/.test(CSS) && /\.kwdg-road-met \{ animation: none; \}/.test(CSS));
}

console.log('22. The bosses\' own named pieces');
{
  const CJ = read('js/chest.js'), CCSS = read('css/chest.css');
  const piece = { id: '0:boss', kind: 'gilded', chest: { name: 'Gilded chest', icon: '👑' }, item: 'redtooths_cutlass', name: 'Redtooth\'s <Cutlass>', icon: '⚔️', rarity: 'legendary', seen: true,
    about: { slot: 'weapon', stats: { combat: 8 }, says: 'One of the pair.' }, named: { boss: 'redtooth', name: 'Redtooth, the Brigand King', first: true }, reel: [{ icon: '⚔️', rarity: 'legendary' }] };
  check('22a. a named piece says whose it was: in a line, and that it is the town\'s first when it is', w.KWChest.namedLine(piece) === 'Redtooth, the Brigand King\'s own. Only that chest gives it. Your town\'s first.' && w.KWChest.namedLine({ ...piece, named: { ...piece.named, first: false } }) === 'Redtooth, the Brigand King\'s own. Only that chest gives it.' && w.KWChest.namedLine({ name: 'x' }) === '');
  const shown = w.KWChest.html(piece, {});
  check('22b. the chest\'s reveal marks it: under the name, and in the bubble over it', /class="kwch-won-rarity"><svg class="kwi kwi-crest".*?<\/svg> Legendary · Redtooth(&#39;|')s own<\/i>/.test(shown) && /class="kwch-bubble-own"><svg class="kwi kwi-crest".*?<\/svg> Redtooth, the Brigand King(&#39;|')s own\./.test(shown) && /Redtooth&#39;s &lt;Cutlass&gt;|Redtooth's &lt;Cutlass&gt;/.test(shown) && !/<Cutlass>/.test(shown)
    && /\.kwch-bubble-own \{ color: var\(--kwch-c\);/.test(CCSS) && !/⚜/.test(w.KWChest.html({ ...piece, named: null }, {})));
  const chips = K._chestsHtml([piece, { ...piece, id: '0:e', named: null, name: 'Mithril Blade', rarity: 'epic' }]);
  check('22c. among a run\'s chests a named piece is marked, and its tip says whose it was', /kwdg-chest-chip kwdg-rar-legendary is-named" tabindex="0"><svg class="kwi kwi-crest".*?<\/svg> ⚔️/.test(chips) && /class="kwdg-tip-own"><svg class="kwi kwi-crest".*?<\/svg> Redtooth, the Brigand King(&#39;|')s own\./.test(chips) && (chips.match(/is-named/g) || []).length === 1 && /\.kwdg-chest-chip\.is-named \{/.test(CSS));
  const named = { odds: [{ tier: 'green', chance: 3 }, { tier: 'purple', chance: 20 }], weapon: 30, won: 1, of: 14, bosses: [
    { boss: 'redtooth', name: 'Redtooth, the Brigand King', icon: '👑', lands: ['plains'], pieces: [{ item: 'brigand_kings_coat', rarity: 'epic', name: 'The Brigand King\'s Coat', icon: '🧥', about: { slot: 'armour', stats: { combat: 5 }, says: 'Far too fine for him.' }, won: true }, { item: 'redtooths_cutlass', rarity: 'legendary', name: 'Redtooth\'s Cutlass', icon: '⚔️', about: { slot: 'weapon', stats: { combat: 8 }, says: 'One of the pair.' }, won: false }] },
    { boss: 'greyfeather', name: 'Old <Greyfeather>', icon: '🦉', lands: ['forest'], pieces: [{ item: 'cloak_of_stars', rarity: 'epic', name: 'Cloak of Stars', icon: '✨', about: { slot: 'trinket', stats: { scouting: 4 }, says: '' }, won: false }] }] };
  const nh = K._namedHtml(named);
  check('22d. the loot table has the bosses\' own: how many the town has won, the chance by skull, and that the worn piece is the likelier', /<svg class="kwi kwi-crest".*?<\/svg> The bosses' own <span class="kwdg-hall-count">1 of 14 won<\/span>/.test(nh) && /<b>3%<\/b>/.test(nh) && /<b>20%<\/b>/.test(nh) && /About 70 in a hundred of them are the worn piece and 30 the weapon/.test(nh) && /They are not for trade\./.test(nh));
  check('22e. each boss with its two pieces: what each is and does, in its rarity\'s colour, and whether it has been won', (nh.match(/class="kwdg-named-boss"/g) || []).length === 2 && /class="kwdg-named-piece kwdg-rar-epic is-won">/.test(nh) && /class="kwdg-named-piece kwdg-rar-legendary">/.test(nh) && /Armour · Combat \+5/.test(nh) && /Far too fine for him\./.test(nh)
    && /<svg class="kwi kwi-check".*?<\/svg> won/.test(nh) && /not yet/.test(nh) && /<i>plains<\/i>/.test(nh) && /Old &lt;Greyfeather&gt;/.test(nh) && !/<Greyfeather>/.test(nh));
  check('22f. it is part of the loot table\'s window, and nothing is shown where the server sends none', /\+ namedHtml\(d\.named\)/.test(J) && K._namedHtml(null) === '' && K._namedHtml({ bosses: [] }) === '' && /<svg class="kwi kwi-crest".*?<\/svg> The bosses' own/.test(K._lootHtml({ ok: true, luck: 1, rarities: [], tiers: [], table: [], named })));
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, ''), bareC = CCSS.replace(/\/\*[\s\S]*?\*\//g, '');
  check('22g. the stylesheets still use tokens only', !/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|z-index:\s*-?\d|!important/.test(bare) && !/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|z-index:\s*\d|!important/.test(bareC));
}

console.log('23. The first lesson: the teaching dungeon');
{
  const T = read('js/tactics.js'), TCSS = read('css/tactics.css');
  const card = { key: 'lesson:1', kind: 'lesson', dungeon_id: 9, title: 'A first lesson: The Cellar Under the Hill', name: 'The Cellar Under the Hill', tier: 'green', tier_name: 'Easy', skull: '🟢', floors: 1, tiles: 1, walk_secs: 60, reward: { wealth: 30, items: [{ item_key: 'bandage', name: 'Bandage', icon: '🩹', qty: 2 }] }, state: 'open' };
  const lesson = { key: 'cellar', title: 'The Cellar <Under> the Hill', icon: '📖', giver: 'Old Bram', pitch: 'A cellar nobody has swept.', done: false, tried: 0, teaches: ['Walking and striking', 'Sides, backs and high ground', 'Resting', 'Chests', 'Abilities, Defend'], card };
  const lh = K._lessonHtml(lesson, false);
  check('23a. until it is cleared the board offers the first lesson: what it is, who asks, and what each room teaches', /class="kw-box kwdg-lesson"/.test(lh) && /A first lesson: The Cellar &lt;Under&gt; the Hill/.test(lh) && !/<Under>/.test(lh) && /A cellar nobody has swept\. <i>Old Bram<\/i>/.test(lh)
    && (lh.match(/<li>/g) || []).length === 5 && /<li>Walking and striking<\/li>/.test(lh));
  check('23b. it says it is safe, what a clear pays, and has the way to send a party', /<svg class="kwi kwi-clan".*?<\/svg> <b>A safe place\.<\/b> Nobody who falls there is hurt/.test(lh) && /A clear pays/.test(lh) && /data-action="q-pick" data-key="lesson:1">Choose a party</.test(lh) && !/tried/.test(lh)
    && /tried 2 times so far/.test(K._lessonHtml({ ...lesson, tried: 2 }, false)) && /tried 1 time so far/.test(K._lessonHtml({ ...lesson, tried: 1 }, false)));
  check('23c. with a party already out the button is closed and says why; under way, it opens the dungeon', /data-action="q-pick" data-key="lesson:1" disabled/.test(K._lessonHtml(lesson, true)) && /already has a party in a dungeon/.test(K._lessonHtml(lesson, true))
    && /data-action="q-inside">Open the dungeon</.test(K._lessonHtml({ ...lesson, card: { ...card, state: 'underway' } }, false)));
  check('23d. learned, it is a line and nothing more; a board without one shows nothing', /class="kwdg-lesson-done"><svg class="kwi kwi-book".*?<\/svg> The Cellar &lt;Under&gt; the Hill: learned\./.test(K._lessonHtml({ key: 'cellar', title: 'The Cellar <Under> the Hill', icon: '📖', done: true }, false)) && K._lessonHtml(null, false) === '' && K._lessonHtml({ done: false }, false) === '');
  check('23e. it is the first thing on the board, and its card can be sent like a contract', /\+ lessonHtml\(d\.lesson, busy && !\(d\.lesson && d\.lesson\.card && d\.lesson\.card\.state === 'underway'\)\)\s+\+ storyHtml\(d\.story, busy\)/.test(J) && /\.\.\.\(d\.lesson && d\.lesson\.card \? \[d\.lesson\.card\] : \[\]\)\] : \[\];/.test(J));
  // On the path.
  const L = (title) => ({ title, text: `What ${title} teaches, in <a few> lines.` });
  const rooms = [room('a', 1, 2, 'fight', ['b'], { lesson: L('Walking') }), room('b', 2, 2, 'fight', ['boss'], { lesson: L('Sides') }), room('boss', 3, 2, 'boss', [], { lesson: L('Defend') })];
  const atDoor = run({ rooms: rooms.map(r => ({ ...r, can_enter: r.id === 'a', current: false })), room: null, pending: null });
  const inA = run({ rooms: rooms.map(r => ({ ...r, can_enter: false, current: r.id === 'a' })), room: 'a', pending: { kind: 'battle' } });
  const pastA = run({ rooms: rooms.map(r => ({ ...r, can_enter: r.id === 'b', current: r.id === 'a', visited: r.id === 'a' })), room: 'a', pending: null });
  check('23f. on the path a box says what the room ahead teaches; in a room that waits on something, what that room teaches', /<svg class="kwi kwi-book".*?<\/svg> Walking <span class="kwdg-hall-count">the next room: /.test(K._lessonBoxHtml(atDoor)) && /<svg class="kwi kwi-book".*?<\/svg> Walking <span class="kwdg-hall-count">this room: /.test(K._lessonBoxHtml(inA)) && /<svg class="kwi kwi-book".*?<\/svg> Sides <span class="kwdg-hall-count">the next room: /.test(K._lessonBoxHtml(pastA))
    && /in &lt;a few&gt; lines\./.test(K._lessonBoxHtml(atDoor)) && !/<a few>/.test(K._lessonBoxHtml(atDoor)));
  check('23g. a dungeon whose rooms teach nothing has no such box, nor has a run that is over', K._lessonBoxHtml(run({})) === '' && K._lessonBoxHtml({ ...atDoor, status: 'cleared' }) === '' && /\+ lessonBoxHtml\(run\)\s+\+ \(run\.pending && run\.pending\.kind === 'event' \? '' : happenedHtml\(run\.happened\)\)/.test(J));
  check('23h. a safe place says so at the top of the run', /d\.safe \? ' <span class="kwdg-scale">' \+ kwi\('clan'\) \+ ' A safe place: nobody who falls here is hurt\.<\/span>' : ''/.test(J));
  // In the fight.
  check('23i. the fight carries its lesson: first on the placing screen', /const lessonOf = \(\) => \(S\.setup && S\.setup\.lesson && S\.setup\.lesson\.title \? S\.setup\.lesson : null\);/.test(T) && /\+ lessonHtml\(\) \+ notesHtml\(st, cover, kinds\)/.test(T) && /class="kwtc-ground-k is-lesson">📖 <b>\$\{esc\(l\.title\)\}<\/b> \$\{esc\(l\.text\)\}/.test(T) && /\.kwtc-ground-k\.is-lesson \{ flex: 1 1 100%;/.test(TCSS));
  check('23j. and through the fight it is a card over the top left of the board, which can be put away; on a narrow screen it begins put away', /function paintLesson\(\)/.test(T) && /<div class="kwtc-teach"><\/div>/.test(T) && /data-kwt="lesson" aria-expanded="\$\{!shut\}"/.test(T) && /else if \(k === 'lesson'\) \{ S\.lessonShut = !lessonShut\(\); paintLesson\(\); \}/.test(T)
    && /S\.lessonShut == null \? !!\(global\.matchMedia && global\.matchMedia\('\(max-width: 640px\)'\)\.matches\) : !!S\.lessonShut/.test(T) && /\.kwtc-teach \{ position: absolute; left: var\(--kw-s-3\); top: var\(--kw-s-3\);/.test(TCSS) && /const l = lessonOf\(\), on = !!l && !!S\.state && S\.state\.status === 'active'/.test(T));
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, ''), bareT = TCSS.replace(/\/\*[\s\S]*?\*\//g, '');
  check('23k. the stylesheets still use tokens only', !/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|z-index:\s*-?\d|!important/.test(bare) && !/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|z-index:\s*-?\d|!important/.test(bareT) && /\.kwdg-lesson \{ border-color: var\(--kw-good\);/.test(CSS));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
