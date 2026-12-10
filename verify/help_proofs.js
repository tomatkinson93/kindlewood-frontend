'use strict';
// The Help page (js/help.js).
//   node verify/help_proofs.js
//   1. Every topic renders; buttons only for screens that exist; going closes Help first.
//   2. The numbers it quotes match the game's own (server files when present).
//   3. Wiring: Help and Messages have real titles; help.js loads.
const fs = require('fs'), path = require('path'), vm = require('vm');
require('./_icons');   // sandboxes get the icon helper, as every page does
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
const check = (name, ok, extra) => { console.log((ok ? '  ✔ ' : '  ✘ ') + name + (extra ? ' — ' + extra : '')); ok ? pass++ : fail++; };

const calls = [];
// A stand-in for KWWindow: it keeps the window's options, draws into a body, and runs its actions.
const body = { innerHTML: '', classList: { add() {} }, querySelector: () => null };
let win = null;
const w = { console, document: { getElementById: () => null },
  KWWindow: { open(o) { win = { opts: o, state: o.state, body, refresh() { o.render(body, win.state, win); }, focus() { calls.push('front'); } }; win.refresh(); calls.push('window:' + o.id + ':' + o.size); return win; },
    get: id => (win && id === 'help' ? win : null), close: id => { if (win && id === 'help') { win = null; calls.push('close'); return true; } return false; } },
  openLibrary: () => calls.push('library'), openResourceModal: r => calls.push('res:' + r),
  KWMail: { open() { calls.push('mail:' + (this === w.KWMail)); } } };
w.window = w; vm.createContext(w);
vm.runInContext(read('js/help.js'), w);
const HJ = read('js/help.js'), WCSS = read('css/window.css');

console.log('1. Topics');
w.KWHelp.open('food');
const h = body.innerHTML;
check(`1a. Help is a window of its own (large), with all ${w.KWHelp.TOPICS.length} topics listed`, w.KWHelp.TOPICS.length >= 10 && calls[0] === 'window:help:L' && (h.match(/class="kwhelp-item/g) || []).length === w.KWHelp.TOPICS.length && win.opts.title === 'Help');
check('1b. opening on a topic shows that topic, marked in the list', /<h3 class="kwhelp-h" id="kwhelp-h">[^\n]*Food and starvation<\/h3>/.test(h) && /class="kwhelp-item is-on" data-action="topic" data-topic="food" aria-current="true"/.test(h) && win.state.view === 'topic');
w.KWHelp.open('research');
check('1c. buttons only for screens that exist here; no inline onclick', /data-action="go" data-go="openLibrary"/.test(body.innerHTML) && !/openMarket/.test(w.KWHelp.html({ topic: 'market' })) && !/visitTavern/.test(w.KWHelp.html({ topic: 'tavern' })) && /data-go="openResourceModal\|food"/.test(w.KWHelp.html({ topic: 'food' })) && !/onclick=/.test(w.KWHelp.html({ topic: 'food' })));
calls.length = 0;
w.KWHelp.go('openResourceModal', 'food'); w.KWHelp.open('safety'); win.opts.actions.go({ getAttribute: () => 'KWMail.open' });
check('1d. a button closes Help, then opens the screen (with its argument, on its owner)', calls.join() === 'close,res:food,window:help:L,close,mail:true', calls.join());
check('1e. covers food, research, trade, reporting', ['food', 'research', 'market', 'safety'].every(id => w.KWHelp.TOPICS.some(t => t.id === id)));
w.KWHelp.open();
check('1g. opened with no topic: the first topic, and on a phone the list of topics', win.state.topic === w.KWHelp.TOPICS[0].id && win.state.view === 'list' && /<div class="kwhelp" data-view="list">/.test(body.innerHTML)
  && /\.kwhelp\[data-view="list"\] \.kwhelp-page, \.kwhelp\[data-view="topic"\] \.kwhelp-nav \{ display: none; \}/.test(WCSS));
calls.length = 0; w.KWHelp.open('raids');
check('1h. asked for again while open: the same window comes to the front on the new topic', calls.join() === 'front' && win.state.topic === 'raids' && /raids<\/h3>/.test(body.innerHTML.match(/<h3[^\n]*/)[0]));
check('1i. the search finds topics by their words, a match in the title first; nothing typed lists them all', w.KWHelp.match('raid')[0] === 'raids' && w.KWHelp.match('raid').length > 1 && w.KWHelp.match('').length === w.KWHelp.TOPICS.length && w.KWHelp.match('zzzzqq').length === 0 && w.KWHelp.match('FOOD starv')[0] === 'food');
check('1j. each topic leads to the one before and the one after', /data-action="topic" data-topic="home"><span>‹ Before<\/span>/.test(w.KWHelp.html({ topic: 'food' })) && /class="kwhelp-next is-next" data-action="topic" data-topic="careers"/.test(w.KWHelp.html({ topic: 'food' })) && !/‹ Before/.test(w.KWHelp.html({ topic: 'start' })));
{
  const T = w.KWHelp.TOPICS, all = T.map(t => t.title + ' ' + t.body).join(' '), home = T.find(t => t.id === 'home');
  check('1k. Home has a topic of its own, second in the list: the three parts of town, the two menus, day and night, Locate, the Right now line, a home\'s name', T[1].id === 'home' && !!home
    && ['Outskirts', 'Neighbourhood', "Who's here", 'Minimise', 'Change work', 'Follow', 'Zzz', 'Locate', 'right now', 'pencil', 'quarter'].every(x => home.body.includes(x)));
  check('1l. the text points at places that exist (The Land, The Road, The Clan), not at the old Settlement panel; no long dashes', !/Settlement panel|settlement panel|tab beside Citizens/.test(all) && !/—/.test(all) && /on The Land/.test(all) && /The Road, then Quests/.test(all)
    && /Elders with no job are left to their rest/.test(all));
}
check('1k. it opens over whichever screen asked: windows stack above the older overlays, and Help no longer borrows one', /if \(!global\.KWWindow\) return null;/.test(HJ) && !/community-modal/.test(HJ) && !/kw-help-top/.test(read('css/dialog.css'))
  && /--z-window:\s+100200/.test(read('css/tokens.css')) && /w\.el\.style\.zIndex = `calc\(var\(--z-window\) \+ \$\{i\}\)`/.test(read('js/window.js')));

check('1f. every topic icon is a drawn one that the sprite has', w.KWHelp.TOPICS.every(t => /^[a-z][a-z0-9-]*$/.test(t.icon) && read('index.html').includes('<symbol id="kw-i-' + t.icon + '"'))
  && /\.kwhelp-ico \{ flex: none; width: 1\.6em; text-align: center; \}/.test(WCSS));

console.log('2. Numbers match the game');
const text = w.KWHelp.TOPICS.map(t => t.body).join(' ');
const srv = path.join(ROOT, '..', 'kindlewood-server');
if (fs.existsSync(srv)) {
  const pay = require(path.join(srv, 'lib', 'tavern_pay.js'));
  check('2a. tavern pay and the daily cap', text.includes(`<b>${pay.WIN_GOLD} wealth</b>`) && text.includes(`up to ${pay.DAILY_PAID_WINS} wins a day`));
  const trust = /const MIN_TRUST = (\d+)/.exec(fs.readFileSync(path.join(srv, 'lib', 'npc_trade.js'), 'utf8'))[1];
  check('2b. villages trade from Familiar trust', text.includes(`trust ${trust}+`));
  const cm = fs.readFileSync(path.join(srv, 'lib', 'career_math.js'), 'utf8');
  check('2c. career levels and the fork level', text.includes(`from 1 to ${/var MAX_LEVEL = (\d+)/.exec(cm)[1]}`) && text.includes(`<b>level ${/var FORK_LEVEL = (\d+)/.exec(cm)[1]}</b>`));
  const oc = require(path.join(srv, 'outposts_config.js'));
  check('2d. outposts upgrade to their real max level', text.includes(`upgraded to level ${oc.OUTPOST_MAX_LEVEL}`));
} else console.log('  (server checkout not found — number checks skipped)');

console.log('3. Wiring');
const main = read('js/main.js'), html = read('index.html');
check('3a. Help opens this page; Messages and Help have real titles', /tab === 'help' && window\.KWHelp\) \{ KWHelp\.open\(\); return; \}/.test(main) && /messages: \['letter', 'Letters'\]/.test(main) && /help: \['ask', 'Help'\]/.test(main));
check('3b. help.js loads', /<script defer src="\/js\/help\.js\?v=\w+"><\/script>/.test(html));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
