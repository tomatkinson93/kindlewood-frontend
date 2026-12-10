'use strict';
// Drawn icons (docs/HOME_SCENE.md, build step 36): one sprite in index.html,
// one helper (js/icons.js), and Home, the citizen and building menus, the
// profile and Help name their icons instead of using picture characters.
//   node verify/icons_proofs.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
const check = (name, ok, extra) => { console.log((ok ? '  ✔ ' : '  ✘ ') + name + (extra ? ' — ' + extra : '')); ok ? pass++ : fail++; };

const H = read('index.html'), IJ = read('js/icons.js');
const symbols = [...H.matchAll(/<symbol id="kw-i-([a-z0-9-]+)"([^>]*)>/g)].map(m => ({ name: m[1], attrs: m[2] }));
const have = new Set(symbols.map(s => s.name));
// Picture characters, outside comments.
const PICTURE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u;
const code = f => read(f).split('\n').filter(l => !l.trim().startsWith('//')).map(l => l.split(/\s{2,}\/\//)[0]).join('\n');

console.log('1. The sprite');
{
  check('1a. every icon is drawn once, on the same 32 by 32 grid, in the colour of the text', symbols.length >= 100 && have.size === symbols.length
    && symbols.every(s => /viewBox="0 0 32 32"/.test(s.attrs) && /fill="none"/.test(s.attrs) && /stroke="currentColor"/.test(s.attrs) && /stroke-linecap="round"/.test(s.attrs)), symbols.length + ' icons');
  const used = [...H.matchAll(/href="#kw-i-([a-z0-9-]+)"/g)].map(m => m[1]).filter(n => !have.has(n));
  check('1b. the page itself asks for no icon the sprite lacks', used.length === 0, used.join(' '));
  check('1c. the helper loads before the windows and menus that use it', H.indexOf('/js/icons.js?v=') > 0 && H.indexOf('/js/icons.js?v=') < H.indexOf('/js/window.js?v='));
}

console.log('2. The helper');
{
  const w = {}; w.window = w; vm.createContext(w); vm.runInContext(IJ, w);
  const K = w.KWIcon;
  check('2a. html(): an svg that points at the sprite, hidden from screen readers; an extra class if asked', K.html('pin') === '<svg class="kwi kwi-pin" aria-hidden="true" focusable="false"><use href="#kw-i-pin"></use></svg>' && / big"/.test(K.html('pin', 'big')));
  check('2b. html() draws nothing for anything that is not a plain name', K.html('') === '' && K.html(null) === '' && K.html('"><script>') === '' && K.html('📍') === '');
  check('2c. rich(): text is escaped, known picture characters are drawn, the rest is kept', K.rich('<b> ❤️ +2') === '&lt;b&gt; ' + K.html('heart') + ' +2' && K.rich('…') === '…' && K.rich(null) === '' && K.rich('plain & simple') === 'plain &amp; simple');
  check('2d. rich(): a pair is one icon, with or without the variation mark', K.rich('🏠❓') === K.html('nohome') && K.rich('🛡️') === K.html('clan') && K.rich('🛡') === K.html('clan') && K.nameOf('🕯️') === 'candle' && K.nameOf('x') === null);
  const lost = K.PICTURES.map(p => p[1]).filter(n => !have.has(n));
  check('2e. every picture character it knows becomes an icon the sprite has', lost.length === 0 && K.PICTURES.length >= 40, lost.join(' '));
  // What the villagers say (js/villager-engine.js) and the chat topics the server sends.
  const E = read('js/villager-engine.js');
  const said = ['❤️', '😊', '🎵', '⭐', '💬', '😄', '👏', '🏮', '🎒', '🔨', '🎉', '🛡️', '🐟', '🌰', '🌾', '🪓', '🎣', '🍄', '😴', '🙂', '💗', '🌩️', '😕', '😒', '☹️', '🌧️', '🥣', '🏠❓', '🕯️', '👋', '✨', '😢', '😌', '♪', '🌱', '🍲', '📖', '🪵', '🌦️', '🗣️'];
  const plain = said.filter(t => PICTURE.test(K.rich(t)) || !/<svg/.test(K.rich(t)));
  check('2f. everything a villager says in a bubble, and every chat topic, is drawn', plain.length === 0, plain.join(' '));
  check('2g. bubbles and floating notes are written through it', /b\.innerHTML = pic\(text\);/.test(E) && /f\.innerHTML = pic\(text\);/.test(E) && /const pic = t => global\.KWIcon \? global\.KWIcon\.rich\(t\)/.test(E));
}

console.log('3. Who names an icon');
{
  const names = (src, re) => [...src.matchAll(re)].map(m => m[1]);
  const PL = read('js/places.js'), BM = read('js/building-menu.js'), E = read('js/villager-engine.js'), HS = read('js/home-scene.js'), FJ = read('js/families.js'), CJ = read('js/citizens.js'), HP = read('js/help.js'), CX = read('js/context.js'), PH = read('js/photo.js');
  const asked = [].concat(
    names(PL, /[gG]lyph: '([^']+)'/g), names(BM, /icon: (?:x\.icon \|\| )?'([^']+)'/g),
    names(E.slice(E.indexOf("const items = [{ key: 'inspect'"), E.indexOf("const items = [{ key: 'inspect'") + 1500), /icon: '([^']+)'/g),
    names(HS.slice(HS.indexOf('function townList()'), HS.indexOf('function fillProfile()')), /icon: '([^']+)'/g),
    names(HP, /\{ id: '[a-z]+', icon: '([^']+)'/g),
    names(CJ.slice(CJ.indexOf('function citizenAway(c) {'), CJ.indexOf('// ── Citizen Profile Modal')), /'([a-z]+)'(?= :| \}|,)/g).filter(n => !['out', 'home', 'post', 'return', 'returning', 'ironhaven', 'garrison', 'hauler'].includes(n) || n === 'home'),
    names(CJ, /_cpIco\((?:ready \? )?'([a-z0-9-]+)'/g), names(CJ, /cpTabLabel\('([^']+)'/g),
    names(CJ.slice(CJ.indexOf('const TRAIT_ICONS = {'), CJ.indexOf('const TRAIT_LABELS = {')), /:\s*'([^']+)'/g),
    names(FJ, /ico\('([a-z0-9-]+)'/g), names(FJ.slice(FJ.indexOf('const KIND = {'), FJ.indexOf('const KIND = {') + 400).split('\n')[0], /: '([^']+)'/g),
    names(FJ.slice(FJ.indexOf('const STAGE = {'), FJ.indexOf('const stage = k')), /\['([a-z]*)',/g).filter(Boolean),
    names(FJ.slice(FJ.indexOf('const NEEDS = ['), FJ.indexOf('const noAway')), /', '([a-z]+)', '[A-Za-z ]+'\]/g),
    names(E, /ico\('([a-z0-9-]+)'/g), names(HS, /ico\('([a-z0-9-]+)'/g), names(CX, /ico\('([a-z0-9-]+)'/g), names(PH, /ico\('([a-z0-9-]+)'/g),
    names(read('js/abilities.js'), /cpTabLabel\('([^']+)'/g), names(read('js/settlement-view.js'), /key: 'news', icon: '([^']+)'/g));
  const lost = [...new Set(asked.filter(n => !have.has(n)))];
  check('3a. every icon named by Home, the menus, the profile, People and Help is in the sprite', asked.length > 120 && lost.length === 0, lost.length ? 'missing: ' + lost.join(' ') : asked.length + ' uses');
  const left = ['js/places.js', 'js/building-menu.js', 'js/context.js', 'js/photo.js'].filter(f => PICTURE.test(code(f)));
  check('3b. the toolbar and its menus, the building menu, the town card and the Photo bar hold no picture characters', left.length === 0, left.join(' '));
  check('3c. the citizen menu names its icons', /\{ key: 'inspect', icon: 'inspect', label: 'Inspect' \}/.test(E) && /icon: 'spade', label: 'Change work'/.test(E) && /<span class="kwv-rb-i" aria-hidden="true">\$\{ico\(it\.icon\)\}<\/span>/.test(E) && /pin\.innerHTML = ico\('pin'\);/.test(E));
  check('3d. the building menu: a name is drawn, anything else is shown as text (escaped)', /const ico = n => global\.KWIcon && \/\^\[a-z\]\[a-z0-9-\]\*\$\/\.test\(n\) \? global\.KWIcon\.html\(n\) : esc\(n\);/.test(BM) && /icon: 'door', label: 'Enter'/.test(BM));
  check('3e. Help: topics name their icons, and the buttons that open a screen are words', !PICTURE.test(HP.slice(HP.indexOf('function navHtml'))) && !/open: \[\['[^A-Za-z]/.test(HP) && /\$\{ico\(t\.icon\)\}/.test(HP));
  check('3f. who is away: an icon name and plain words (the words are read out and shown elsewhere)', !PICTURE.test(CJ.slice(CJ.indexOf('function citizenAway(c) {'), CJ.indexOf('// ── Citizen Profile Modal'))) && /\$\{ico\(away\.icon\)\} \$\{esc\(away\.label \|\| 'Away'\)\}/.test(FJ));
  check('3g. a list of jobs is words only (a drop-down cannot hold a drawing)', !PICTURE.test(read('js/careers.js').slice(read('js/careers.js').indexOf('function roleOptionsHtml'), read('js/careers.js').indexOf('function roleOptionsHtml') + 1400).split('\n').filter(l => /<option/.test(l)).join('\n')));
  const profile = CJ.slice(CJ.indexOf('function renderCitizenProfile(c) {'), CJ.indexOf('async function loadFamilyTree'));
  const still = [...new Set((profile.match(new RegExp(PICTURE.source, 'gu')) || []))].filter(c => c !== '♀' && c !== '♂');
  check('3h. the profile holds no picture characters of its own', still.length === 0, still.join(' '));
  check('3i. the account menu is drawn too', !PICTURE.test(H.slice(H.indexOf('id="profile-menu"'), H.indexOf('logout()') + 200)));
}

console.log('4. Styles');
{
  const MC = read('css/main.css'), SC = read('css/home-scene.css');
  check('4a. an icon is sized by the text beside it', /\.kwi \{ display: inline-block; width: 1\.25em; height: 1\.25em; vertical-align: -0\.25em; flex: none; overflow: visible; \}/.test(MC));
  check('4b. Home sizes them for the menus, the name tag and the bubbles; a heart is red', /#settlement-view \.kwv-rb-i \.kwi \{ display: block; width: 24px; height: 24px; \}/.test(SC) && /#settlement-view \.kwv-say \.kwi \{ width: 18px; height: 18px;/.test(SC) && /:is\(\.kwi-heart, \.kwi-bond\) \{ color: #b3362f; \}/.test(SC));
}

// ── 5. A soft colour inside the drawn icons (step 37) ──
console.log('5. Tints');
{
  const bodies = [...H.matchAll(/<symbol id="kw-i-([a-z0-9-]+)"[^>]*>(.*?)<\/symbol>/g)].map(m => ({ name: m[1], body: m[2] }));
  const tinted = bodies.filter(b => /class="kw-w"/.test(b.body));
  const shapes = bodies.flatMap(b => [...b.body.matchAll(/<(?:path|circle|rect|ellipse)\b[^>]*class="kw-w"[^>]*>/g)].map(m => m[0]));
  check('5a. most icons carry a tint: chosen shapes are filled with a colour of their own at part strength, the line drawing unchanged over it', tinted.length >= 75 && shapes.length >= 120
    && shapes.every(x => / fill="#[0-9a-f]{6}" fill-opacity="\.\d+"\/>$/.test(x)), tinted.length + ' icons, ' + shapes.length + ' shapes');
  const of = n => (bodies.find(b => b.name === n) || { body: '' }).body, hue = (n, c) => new RegExp('class="kw-w" fill="' + c + '"').test(of(n));
  check('5b. the colours mean something: a red heart and fire, green leaves, gold coin and star, blue fish, steel anvil', hue('heart', '#e2604d') && hue('fire', '#e2604d') && hue('food', '#7fbf5a') && hue('sprout', '#7fbf5a')
    && hue('wealth', '#f0b93f') && hue('star', '#f0b93f') && hue('fish', '#62a6de') && hue('anvil', '#9fb0bf'));
  check('5c. plain marks stay plain (check, close, back, up, dots, ask); a solid dot is never tinted', ['check', 'close', 'back', 'up', 'dots', 'ask'].every(n => !/kw-w/.test(of(n))) && !/fill="currentColor"[^>]*class="kw-w"|class="kw-w"[^>]*fill="currentColor"/.test(H));
  check('5d. a place can strengthen or mute the tint with --kwi-wash; the cream menu buttons use a stronger one', /\.kw-w \{ fill-opacity: var\(--kwi-wash, 0\.5\); \}/.test(read('css/main.css')) && /#settlement-view \.kwv-rb-i \{ --kwi-wash: 0\.72; \}/.test(read('css/home-scene.css')));
}

console.log('6. The wider pass: screens and controls');
{
  const NEW = ['crate', 'crown', 'lock', 'unlock', 'leaf', 'leaffall', 'horn', 'village', 'mountain', 'clock', 'gift', 'water', 'sound', 'mute', 'target', 'dice', 'snow', 'burst', 'globe', 'flask',
    'chain', 'fog', 'cloud', 'sun', 'bug', 'trash', 'gem', 'bulb', 'pause', 'play', 'calendar', 'rod', 'star-o', 'palette', 'ruin', 'menu', 'save', 'refresh', 'bed', 'cart', 'ban', 'chest', 'picture',
    'wind', 'plus', 'minus', 'clipboard', 'town', 'moon0', 'moon1', 'moon2', 'moon3', 'moon4', 'moon5', 'moon6', 'moon7', 'crest'];
  check('6a. the sprite has the icons the wider pass added, eight moons among them', symbols.length >= 160 && NEW.every(n => have.has(n)), NEW.filter(n => !have.has(n)).join(' '));
  // Every icon a script names outright: kwi('x'), KWIcon.html('x'), KWIcon.paint(ctx, 'x') and a sprite link.
  const lost = [];
  let asked = 0;
  for (const f of fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js'))) {
    const src = read('js/' + f);
    const names = [...src.matchAll(/\bkwi\('([a-z][a-z0-9-]*)'/g), ...src.matchAll(/KWIcon\.(?:html|paint)\((?:ctx, )?'([a-z][a-z0-9-]*)'/g), ...src.matchAll(/kw-i-([a-z][a-z0-9-]*)"/g)].map(m => m[1]);
    asked += names.length;
    for (const n of names) if (!have.has(n)) lost.push(f + ':' + n);
  }
  check('6b. every icon a script names outright is in the sprite', asked > 900 && lost.length === 0, lost.length ? 'missing: ' + lost.join(' ') : asked + ' uses');
  const CLEAN = ['arrival.js', 'audio.js', 'career-tree.js', 'chat-hub.js', 'dialog.js', 'famine.js', 'hud-clock.js', 'inventory.js', 'journeys.js', 'kwmap-dungeons.js', 'kwmap-iso.js', 'kwmap-nameplates.js',
    'kwmap-raid.js', 'kwmap-topdown.js', 'kwmap-travel.js', 'leaderboard.js', 'mobile-shell.js', 'resources.js', 'say.js', 'stores.js', 'village-requests.js'];
  const dirty = CLEAN.filter(f => PICTURE.test(code('js/' + f)));
  check('6c. the top bar clock, the phone bars, chat, dialogs, Stores, Rankings and the map markers hold no picture characters', dirty.length === 0, dirty.join(' '));
  const M = read('js/main.js'), B = read('js/buildings.js'), DG = read('js/dialog.js');
  check('6d. toasts and dialogs are written through rich(): escaped text, known pictures drawn', /const body = KWIcon\.rich\(message\);/.test(M) && /toast\.querySelector\('\.toast-msg'\)\.innerHTML = body;/.test(M)
    && /toast\.innerHTML = KWIcon\.rich\(msg\);/.test(B) && /const rich = t => global\.KWIcon \? global\.KWIcon\.rich\(t\) : esc\(t\);/.test(DG));
  const w = {}; w.window = w; vm.createContext(w); vm.runInContext(IJ, w);
  check('6e. kwi is the short name for html(); paint() draws nothing and says so where there is no page', w.kwi === w.KWIcon.html && w.kwi('crown') === w.KWIcon.html('crown') && w.KWIcon.paint({}, 'crown', 0, 0, 16) === false);
  check('6f. the map draws its markers from the sprite', /KWIcon\.paint\(ctx, 'crown'/.test(read('js/kwmap-topdown.js')) && /KWIcon\.paint\(ctx, 'skull'/.test(read('js/kwmap-dungeons.js')) && /KWIcon\.paint\(ctx, 'tent'/.test(read('js/kwmap-raid.js'))
    && /KWIcon\.paint\(ctx, icon, bx, by, 17\)/.test(read('js/kwmap-nameplates.js')) && !/fillText\('[^a-zA-Z0-9']/.test(read('js/kwmap-topdown.js')));
  const body = n => (H.match(new RegExp('<symbol id="kw-i-' + n + '"[^>]*>(.*?)</symbol>')) || ['', ''])[1];
  const hue = (n, c) => new RegExp('class="kw-w" fill="' + c + '"').test(body(n));
  check('6g. the new icons are tinted to match: a gold crown and sun, a green leaf, blue water and gem, a red gift, a violet flask', hue('crown', '#f0b93f') && hue('sun', '#f0b93f') && hue('leaf', '#7fbf5a')
    && hue('water', '#62a6de') && hue('gem', '#62a6de') && hue('gift', '#e2604d') && hue('flask', '#a98be0'));
  check('6h. first, second and third place are one medal in three colours', /\.kw-medal-1 \{ color: #f0b93f; \}/.test(read('css/main.css')) && /kwi\('praise', 'kw-medal-' \+ n\)/.test(read('js/leaderboard.js')));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
