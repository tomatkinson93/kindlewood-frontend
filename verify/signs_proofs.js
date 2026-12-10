'use strict';
// Who is inside, on the sign (js/home-signs.js; docs/HOME_SCENE.md build
// step 41).
//   node verify/signs_proofs.js
//   1. What a sign says.
//   2. Writing it on the plates.
//   3. Wiring and looks.
require('./_icons');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
const check = (name, ok, extra) => { console.log((ok ? '  ✔ ' : '  ✘ ') + name + (extra ? ' — ' + extra : '')); ok ? pass++ : fail++; };

// A page small enough to hold a plate.
function el(cls) {
  const n = { className: cls || '', children: [], attrs: {}, innerHTML: '', parent: null,
    classList: { toggle: (c, on) => { const set = new Set(n.className.split(' ').filter(Boolean)); on ? set.add(c) : set.delete(c); n.className = [...set].join(' '); } },
    appendChild: c => { c.parent = n; n.children.push(c); return c; },
    remove: () => { if (n.parent) n.parent.children = n.parent.children.filter(c => c !== n); },
    setAttribute: (k, v) => { n.attrs[k] = String(v); }, getAttribute: k => (k in n.attrs ? n.attrs[k] : null),
    querySelector: sel => { const c = sel.replace('.', ''); const find = x => { for (const ch of x.children) { if (ch.className.split(' ').includes(c)) return ch; const d = find(ch); if (d) return d; } return null; }; return find(n); } };
  return n;
}
const e = { console, Math, JSON, Number, String, Array, Object, document: { createElement: () => el('') } };
e.window = e; e.KWIcon = { html: (name, cls) => `<svg class="kwi kwi-${name} ${cls}"></svg>` };
vm.createContext(e);
vm.runInContext(read('js/home-signs.js'), e);
const K = e.KWSigns, SJ = read('js/home-signs.js'), E = require('./_engine').source(), CSS = read('css/home-scene.css'), H = read('index.html');
const P = (name, why) => ({ id: name.length, name, why: why || 'at work' });

console.log('1. What a sign says');
{
  check('1a. nobody there: nothing on the sign', K.words([]) === null && K.words(null) === null);
  const one = K.words([P('Hazel Oakroot')]);
  check('1b. one: a figure, the number 1, and the first name', one.n === 1 && one.short === '1' && one.icon === 'people' && one.long === 'Here: Hazel');
  check('1c. two and three are named in full', K.words([P('Hazel A'), P('Bram B')]).long === 'Here: Hazel and Bram' && K.words([P('Hazel A'), P('Bram B'), P('Wren C')]).long === 'Here: Hazel, Bram and Wren');
  const many = K.words([P('Hazel A'), P('Bram B'), P('Wren C'), P('Kip D'), P('Una E')]);
  check('1d. more than three: three names and how many more', many.long === 'Here: Hazel, Bram, Wren and 2 more' && many.short === '5' && K.SIGNS.NAMES === 3);
  const abed = K.words([P('Hazel A', 'asleep'), P('Bram B', 'asleep')]);
  check('1e. all asleep: the sleeper\'s mark, and "Asleep"', abed.asleep && abed.icon === 'sleep' && abed.long === 'Asleep: Hazel and Bram');
  const mixed = K.words([P('Hazel A', 'asleep'), P('Bram B', 'at home')], 3, true);
  check('1f. one still up: not asleep; a home says "At home"', !mixed.asleep && mixed.icon === 'people' && mixed.long === 'At home: Hazel and Bram');
  check('1g. homes are the houses and the way to them', K.isHome('house-12') && K.isHome('neighbourhood') && !K.isHome('tavern') && !K.isHome('guild_hall'));
  check('1h. a name with nothing in it still reads', K.words([{ id: 1, name: '', why: 'x' }]).long === 'Here: Villager' && K._first('  Wren  Lakestride ') === 'Wren');
}

console.log('2. Writing it on the plates');
{
  const door = key => { const btn = el('kwh-btn'), plate = el('kwh-plate'); btn.appendChild(plate); return { key, btn, plate }; };
  const doors = [door('tavern'), door('smithy'), door('house-3'), { key: 'bare', btn: el('kwh-btn') }, { key: 'none', btn: null }];
  let here = { tavern: [P('Hazel A'), P('Bram B')], smithy: [], 'house-3': [P('Kip D', 'asleep')] };
  let calls = 0;
  const at = key => { calls++; return here[key] || []; };
  const n1 = K.sync(doors, at);
  const line = d => d.plate.querySelector('.kwh-plate-in');
  check('2a. each plate with someone there gets one line; an empty building gets none', n1 === 2 && line(doors[0]) && !line(doors[1]) && line(doors[2]) && doors[0].plate.children.length === 1);
  check('2b. the line holds the picture, the number and the names', /kwi-people kwh-in-ico/.test(line(doors[0]).innerHTML) && /<span class="kwh-in-n">2<\/span>/.test(line(doors[0]).innerHTML) && /<span class="kwh-in-who">Here: Hazel and Bram<\/span>/.test(line(doors[0]).innerHTML));
  check('2c. a home asleep is marked so', /kwi-sleep/.test(line(doors[2]).innerHTML) && /Asleep: Kip/.test(line(doors[2]).innerHTML) && line(doors[2]).className.split(' ').includes('kwh-in-asleep'));
  check('2d. a building with no plate, or not on the page, is passed over', calls === 3);
  const html0 = line(doors[0]).innerHTML; line(doors[0]).innerHTML = html0 + '<!--same-->';
  check('2e. nothing changed: nothing is written', K.sync(doors, at) === 0 && /<!--same-->/.test(line(doors[0]).innerHTML));
  here = { tavern: [P('Hazel A')], smithy: [P('Wren C')], 'house-3': [] };
  const n3 = K.sync(doors, at);
  check('2f. someone leaves, someone arrives, a house empties: three plates change', n3 === 3 && /Here: Hazel</.test(line(doors[0]).innerHTML) && /Here: Wren</.test(line(doors[1]).innerHTML) && !line(doors[2]));
  doors[0].plate.children = [];   // the scene was drawn again
  check('2g. a plate drawn again gets its line back', K.sync(doors, at) === 1 && line(doors[0]));
  check('2h. a "who is here" that fails leaves the plate bare, and the rest still written', K.sync([doors[0], doors[1]], key => { if (key === 'tavern') throw new Error('x'); return here[key]; }) === 1 && !line(doors[0]) && line(doors[1]));
  check('2i. names are written as text, never as markup', /&lt;b&gt;/.test(K._html(K.words([P('<b>x</b>')]))));
}

console.log('3. Wiring and looks');
{
  check('3a. the engine reads the signs every two seconds, while Home shows', /const SIGN_MS = 2000;/.test(E) && /if \(\(S\.signT = \(S\.signT \|\| 0\) \+ dt\) > SIGN_MS\) \{ S\.signT = 0; signs\(\); \}/.test(E) && /if \(!K \|\| !S\.shown \|\| !S\.layer \|\| S\.paused\) return;/.test(E));
  check('3b. from the same list as Who\'s here, with everyone\'s place worked out once', /const people = peopleNow\(\);\n    K\.sync\(S\.doors, key => hereAt\(key, people\)\);/.test(E) && /function hereAt\(key, people\) \{/.test(E) && /inside: key => hereAt\(key\)/.test(E));
  check('3c. and at once after a change of place or of the town', /S\.signT = SIGN_MS;   \/\/ and the signs are read again at the next tick/.test(E));
  check('3d. at rest the plate shows the number; with the pointer or the focus on the building, the names', /#settlement-view \.kwh-in-who \{ display: none; \}/.test(CSS)
    && /\.kwh-btn:hover \.kwh-in-who, #settlement-view \.kwh-btn:focus-visible \.kwh-in-who \{ display: inline; \}/.test(CSS) && /\.kwh-btn:hover \.kwh-in-n, #settlement-view \.kwh-btn:focus-visible \.kwh-in-n \{ display: none; \}/.test(CSS));
  check('3e. it is left out of photos', /body\.kw-photo #settlement-view \.kwh-plate-in \{ display: none !important; \}/.test(CSS.replace(/, body\.kw-photo #settlement-view \.kwh-plate-in/, '\nbody.kw-photo #settlement-view .kwh-plate-in')));
  check('3f. the file is on the page before the engine', H.indexOf('/js/home-signs.js') > 0 && H.indexOf('/js/home-signs.js') < H.indexOf('/js/villager-engine.js'));
  check('3g. drawn icons, no picture characters, no long dashes', !/[\u{1F300}-\u{1FAFF}]/u.test(SJ) && !/[—–]/.test(SJ.replace(/\/\/[^\n]*/g, '')) && /I\.html\(w\.icon, 'kwh-in-ico'\)/.test(SJ));
  check('3h. both pictures are in the sprite', /id="kw-i-people"/.test(H) && /id="kw-i-sleep"/.test(H));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
