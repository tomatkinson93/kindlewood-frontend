'use strict';
// The living Home scene (docs/HOME_SCENE.md §5). Step 2, the style test:
// the sprite packer (scripts/pack_sprites.js) and the villager helpers
// (js/villagers.js). Step 3, buildings are the buttons (js/home-scene.js).
// Step 4, Build mode (js/settlement-view.js). Step 5, the villager engine
// (js/villager-engine.js). Step 6, behaviour (the same file).
// Later steps add the cast, errands, chat and selection.
//   node verify/scene_proofs.js
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
const check = (name, ok, extra) => { console.log((ok ? '  ✔ ' : '  ✘ ') + name + (extra ? ' — ' + extra : '')); ok ? pass++ : fail++; };

const P = require(path.join(ROOT, 'scripts', 'pack_sprites.js'));
const w = { console, document: { addEventListener() {}, hidden: false }, addEventListener() {}, location: { search: '' },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, Math };
w.window = w; vm.createContext(w);
vm.runInContext(read('js/villagers.js'), w);
const V = w.KWVillagers;

// A tiny GIF writer for fixtures: 256-colour table, each pixel its own LZW
// code, a clear code every 250 so the code size stays at 9 bits.
function gif(width, height, frames, { delay = 20, trans = 0 } = {}) {   // trans: null for none
  const pal = Buffer.alloc(768);
  for (let i = 0; i < 256; i++) { pal[i * 3] = i; pal[i * 3 + 1] = (i * 3) & 255; pal[i * 3 + 2] = 255 - i; }
  const parts = [Buffer.from('GIF89a'), Buffer.from([width & 255, width >> 8, height & 255, height >> 8, 0xF7, 0, 0]), pal];
  for (const idx of frames) {
    parts.push(Buffer.from([0x21, 0xF9, 4, (2 << 2) | (trans == null ? 0 : 1), delay & 255, delay >> 8, trans || 0, 0]));
    parts.push(Buffer.from([0x2C, 0, 0, 0, 0, width & 255, width >> 8, height & 255, height >> 8, 0]));
    const codes = [256];
    idx.forEach((c, i) => { if (i && i % 250 === 0) codes.push(256); codes.push(c); });
    codes.push(257);
    const bytes = []; let acc = 0, bits = 0;
    for (const c of codes) { acc |= c << bits; bits += 9; while (bits >= 8) { bytes.push(acc & 255); acc >>>= 8; bits -= 8; } }
    if (bits) bytes.push(acc & 255);
    parts.push(Buffer.from([8]));
    for (let i = 0; i < bytes.length; i += 255) { const b = bytes.slice(i, i + 255); parts.push(Buffer.from([b.length]), Buffer.from(b)); }
    parts.push(Buffer.from([0]));
  }
  parts.push(Buffer.from([0x3B]));
  return Buffer.concat(parts);
}
// Reads back our own PNGs (filter 0 rows only, which is all we write).
function readPng(buf) {
  const sig = buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  let p = 8, width = 0, height = 0; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); }
    if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) raw.copy(rgba, y * width * 4, y * (width * 4 + 1) + 1, (y + 1) * (width * 4 + 1));
  return { sig, width, height, at: (x, y) => [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)] };
}

console.log('1. Directions');
{
  const cases = [[1, 0, 'e'], [1, 1, 'se'], [0, 1, 's'], [-1, 1, 'sw'], [-1, 0, 'w'], [-1, -1, 'nw'], [0, -1, 'n'], [1, -1, 'ne']];
  check('1a. a movement picks its row, for all 8 (screen y grows downward)', cases.every(([dx, dy, d]) => V._dirFromVector(dx, dy) === d),
    cases.map(([dx, dy]) => V._dirFromVector(dx, dy)).join(' '));
  check('1b. nearly east is still east; standing still faces the camera', V._dirFromVector(10, 3) === 'e' && V._dirFromVector(0, 0) === 's');
  check('1c. rows in the order S, SW, W, NW, N, NE, E, SE (packer and runtime agree)', V.DIRS.join() === 's,sw,w,nw,n,ne,e,se' && P.DIRS.join() === V.DIRS.join());
}

console.log('2. Choosing a sheet');
{
  const meta = { order: V.DIRS, species: {
    mouse: { frame: { w: 96, h: 96 }, foot: { x: 48, y: 90 }, anims: { walk: { file: 'mouse_walk.png', frames: 6, ms: 200 }, idle: { file: 'mouse_idle.png', frames: 6, ms: 200 } } },
    fox: { frame: { w: 96, h: 96 }, foot: { x: 48, y: 92 }, anims: { walk: { file: 'fox_walk.png', frames: 6, ms: 180, dirs: ['s', 'se', 'e', 'ne', 'n'] } } } } };
  const s = V._spriteFor(meta, 'Mice', 'walk', 'nw');
  check('2a. the account species name finds its sheet (Mice → mouse)', s.species === 'mouse' && s.url === '/assets/sprites/villagers/mouse_walk.png' && s.row === 3 && !s.flip);
  check('2b. a species with no sheet yet uses the mouse', V._spriteFor(meta, 'Badgers', 'walk', 'e').species === 'mouse');
  const fw = V._spriteFor(meta, 'Foxes', 'walk', 'w'), fsw = V._spriteFor(meta, 'Foxes', 'walk', 'sw');
  check('2c. a direction the sheet lacks is its opposite, mirrored (W from E, SW from SE)', fw.row === 6 && fw.flip && fsw.row === 7 && fsw.flip);
  check('2d. a missing animation falls back to one that exists', V._spriteFor(meta, 'Foxes', 'idle', 's').anim === 'walk' && V._spriteFor(meta, 'Mice', 'dance', 's').anim === 'idle');
  check('2e. the foot point comes with it', s.foot.y === 90 && fw.foot.y === 92);
  check('2f. no sheets at all: nothing to draw, no crash', V._spriteFor({ species: {} }, 'Mice', 'walk', 's') === null);
}

console.log('3. The style test loop');
{
  for (const [W, Hh, label] of [[1512, 880, 'desktop'], [421, 760, 'phone'], [920, 420, 'landscape phone']]) {
    const path = V._loopPath(W * 0.5, Hh * 0.87, W, Hh);
    const end = V._along(path, path.reduce((a, l) => a + l.len, 0) - 0.001);
    const closes = Math.abs(end.x - path[0].x) < 0.1 && Math.abs(end.y - path[0].y) < 0.1;
    let inside = true;
    for (let d = 0; d < path.reduce((a, l) => a + l.len, 0); d += 5) {
      const p = V._along(path, d);
      if (p.x < 0 || p.x > W || p.y < Hh * 0.66 || p.y > Hh * 0.94) inside = false;
    }
    check(`3a. ${label}: eight legs, one per direction, and the loop closes`, path.length === 8 && new Set(path.map(l => l.dir)).size === 8 && closes);
    check(`3b. ${label}: it stays on the ground (y 66–94 %) and on screen`, inside);
  }
  const path = V._loopPath(700, 700, 1400);
  check('3c. each leg walks the way its sprite faces', path.every(l => V._dirFromVector(l.ux, l.uy) === l.dir));
}

console.log('4. Turning it on');
{
  check('4a. ?villagers=test turns it on, ?villagers=off off; otherwise the device remembers',
    V._flagFrom('?villagers=test', null) === 'test' && V._flagFrom('?a=1&villagers=off', 'test') === null
    && V._flagFrom('', 'test') === 'test' && V._flagFrom('', null) === null);
  const J = read('js/villagers.js'), S = read('js/settlement-view.js'), H = read('index.html');
  check('4b. off by default: nothing shows for players who have not asked', /T\.on = readFlag\(\)/.test(J) && !/T = \{ on: true/.test(J));
  check('4c. the scene tells it when it shows, hides and enters Build mode',
    /KWVillagers\.sceneShown\(/.test(S) && /KWVillagers\.sceneHidden\(\)/.test(S) && /KWVillagers\.setPaused\(_svBuildMode\)/.test(S));
  check('4d. loaded by index.html after the scene', H.indexOf('/js/villagers.js?v=') > H.indexOf('/js/settlement-view.js?v='));
  check('4e. moves with transform only, pixelated, whole-number scale', /translate3d/.test(J) && /image-rendering: pixelated/.test(J) && /T\.scale = Number\(k\)/.test(J) && !/scale\s*=\s*0\.\d/.test(J));
  check('4f. stops when the tab is hidden; respects reduced motion', /visibilitychange/.test(J) && /prefers-reduced-motion/.test(J) && /document\.hidden/.test(J));
}

console.log('5. The packer');
{
  const W = 8, Hh = 8;
  // A figure: a 3×5 block of colour 9 on the left half, feet at row 6; 0 is transparent.
  const frame = (shift, col) => { const a = new Array(W * Hh).fill(0); for (let y = 2; y < 7; y++) for (let x = 1; x < 4; x++) a[y * W + x + shift] = col; return a; };
  const walkE = gif(W, Hh, [frame(0, 9), frame(1, 10), frame(0, 11)], { delay: 15 });
  const walkN = gif(W, Hh, [frame(2, 20), frame(2, 21)]);
  const idleS = gif(W, Hh, [frame(2, 30)]);
  const g = P.decodeGif(walkE);
  check('5a. the GIF reader: size, frames and frame time', g.width === 8 && g.height === 8 && g.frames.length === 3 && g.frames[0].delay === 150);
  check('5b. transparent pixels stay clear; drawn ones take their colour', g.frames[0].rgba[3] === 0 && g.frames[0].rgba[(2 * W + 1) * 4 + 3] === 255 && g.frames[0].rgba[(2 * W + 1) * 4] === 9);
  check('5c. disposal "restore to background" clears the last frame before the next', g.frames[1].rgba[(2 * W + 1) * 4 + 3] === 0);
  const big = new Array(40 * 40).fill(0).map((_, i) => (i * 7) % 256);
  const gb = P.decodeGif(gif(40, 40, [big], { trans: null }));
  check('5d. long images (many clear codes) decode exactly', gb.frames[0].rgba.every((v, i) => i % 4 !== 0 || v === big[i / 4]));

  const { sheets, meta } = P.packSpecies({ walk_e: walkE, walk_n: walkN, idle_s: idleS, notes: Buffer.from('x') });
  const png = readPng(sheets.walk);
  check('5e. one sheet per animation: frames across, 8 directions down', png.sig && png.width === 3 * W && png.height === 8 * Hh && Object.keys(sheets).sort().join() === 'idle,walk');
  const rowE = 6, rowW = 2, rowS = 0, lift = v => Math.round(v * P.LIFT);   // drawn pixels come out lifted (14n)
  const emptyOrOutline = px => px[3] === 0 || px.slice(0, 3).join() === P.OUTLINE.join();
  check('5f. the E row holds the E frames, in order', png.at(1, rowE * Hh + 3)[0] === lift(9) && png.at(W + 2, rowE * Hh + 3)[0] === lift(10));
  check('5g. W is E mirrored', png.at(W - 1 - 1, rowW * Hh + 3)[0] === lift(9) && emptyOrOutline([...png.at(1, rowW * Hh + 3)]) && meta.anims.walk.mirrored.includes('w'));
  check('5h. a direction with no mirror (S) borrows the nearest that exists, and says so', meta.anims.walk.borrowed.includes('s') && png.at(0, rowS * Hh)[3] >= 0);
  check('5i. a shorter animation repeats to fill the row (N has 2 frames of 3)', png.at(2 * W + 3, 4 * Hh + 3)[0] === lift(20));
  check('5j. villagers.json facts: frame size, frames, time, foot point from idle S',
    meta.frame.w === 8 && meta.anims.walk.frames === 3 && meta.anims.walk.ms === 150 && meta.anims.idle.frames === 1
    && Math.abs(meta.foot.x - 4.5) <= 0.5 && meta.foot.y === 7);
  let threw = '';
  try { P.packSpecies({ walk_e: walkE, walk_w: gif(10, 10, [new Array(100).fill(0)]) }); } catch (e) { threw = e.message; }
  check('5k. frames of different sizes are refused with a clear message', /differ in size/.test(threw), threw);
  check('5l. no dependencies: only Node built-ins', !/require\('(?!fs|path|zlib|crypto)/.test(read('scripts/pack_sprites.js')));
}

// ── Step 3: buildings are the buttons (js/home-scene.js) ─────────────────
const calls = [];
const rec = name => (...a) => { calls.push([name, ...a]); };
const store3 = {};
const h = { console, Math, Date, JSON, Promise, setTimeout, clearTimeout,
  document: { getElementById: () => null, querySelectorAll: () => [] },
  localStorage: { getItem: k => (k in store3 ? store3[k] : null), setItem: (k, v) => { store3[k] = String(v); }, removeItem: k => { delete store3[k]; } } };
for (const f of ['openInventoryModal', 'visitTavern', 'openMarket', 'openLibrary', 'openCrafting', 'openTierUpgradeModal', '_openHousingModal',
  'visitFishingPost', 'closeSettlementView', '_svSwitchArea', 'openCraftingAny', 'closeProfileMenu']) h[f] = rec(f);
h.KWTown = { open: rec('KWTown.open') };
h.KWHood = { open: rec('KWHood.open') };
h.window = h; vm.createContext(h);
vm.runInContext(read('js/home-scene.js'), h);
const KH = h.KWHome;
const SVJ = read('js/settlement-view.js');
const visualKeys = [...SVJ.slice(SVJ.indexOf('const SV_VISUALS = {'), SVJ.indexOf('};', SVJ.indexOf('const SV_VISUALS = {'))).matchAll(/^\s{2}([a-z_]+):/gm)].map(m => m[1]);

console.log('6. What a building opens (§2.2)');
{
  const expect = { granary: 'openInventoryModal', tavern: 'visitTavern', market: 'openMarket', library: 'openLibrary', workshop: 'openCrafting',
    smithy: 'openCrafting', jeweller: 'openCrafting', guild_hall: 'openTierUpgradeModal', neighbourhood: 'KWHood.open', fishing_post: 'visitFishingPost' };
  const wrong = Object.entries(expect).filter(([k, fnName]) => { calls.length = 0; KH.open(k, () => calls.push(['panel'])); return !calls.some(c => c[0] === fnName); });
  check('6a. each building in the table opens its screen', !wrong.length, wrong.map(w => w[0]).join(' '));
  calls.length = 0; KH.open('smithy');
  check('6b. a crafting building opens Crafting on that station', calls.some(c => c[0] === 'openCrafting' && c[1] === 'smithy'));
  const leavers = Object.keys(KH.ROUTES).filter(k => KH.ROUTES[k].leave).sort().join();
  calls.length = 0; KH.open('tavern');
  check('6c. the tavern, market and fishing post open over the map: the scene closes first', leavers === 'fishing_post,market,tavern'
    && calls[0][0] === 'closeSettlementView' && calls[1][0] === 'visitTavern');
  let panelled = 0; calls.length = 0;
  KH.open('farm', () => panelled++); KH.open('mine', () => panelled++); KH.open('watchtower', () => panelled++);
  check('6d. every other building opens its own panel (workers, output, upgrade)', panelled === 3 && !calls.length);
  const dead = visualKeys.filter(k => k !== 'starter_house' && !(KH.route(k).panel || typeof KH.route(k).run === 'function'));
  check('6e. every key in SV_VISUALS opens something', visualKeys.length >= 18 && !dead.length, `${visualKeys.length} keys`);
  check('6f. every route says what it opens, for the nameplate and the label', visualKeys.every(k => KH.route(k).opens && KH.route(k).opens.length < 30));
  check('6g. the label reads as a sentence: "Granary, open the Stores"', KH.label('Granary', KH.route('granary').opens) === 'Granary, open the Stores');
}

console.log('7. Props: the green, the wonder site, the signposts');
{
  const ids = st => KH.props(st).map(p => p.id).sort().join();
  check('7a. a Camp: both signposts and the village green', ids({ tier: 'camp', festivals: true }) === 'green,signpost-hood,signpost-out,signpost-town');
  check('7b. the wonder site from City tier', ids({ tier: 'city', festivals: true }).includes('wonder-site') && !ids({ tier: 'town', festivals: true }).includes('wonder-site'));
  calls.length = 0; KH.openProp('signpost-out'); KH.openProp('signpost-town'); KH.openProp('green'); KH.openProp('wonder-site');
  check('7c. signposts switch area (to the near end); the green opens Festivals; the site opens Wonders',
    JSON.stringify(calls) === JSON.stringify([['_svSwitchArea', 'outskirts', false, 'start'], ['_svSwitchArea', 'town', false, 'end'], ['KWTown.open', 'festival'], ['KWTown.open', 'wonders']]));
  check('7d. the signposts stand at the two ends of the walk: Town\'s right end, the Outskirts\' left end (and land you at the matching end)',
    KH.PROPS.find(p => p.id === 'signpost-out').x >= 95 && KH.PROPS.find(p => p.id === 'signpost-town').x <= 5);
  check('7e. the header\'s Town / Outskirts tabs are gone (the signposts replace them)', !/sv-area-tab/.test(SVJ.slice(SVJ.indexOf('root.innerHTML ='), SVJ.indexOf("+ '<div class=\"sv-build-panel\""))));
}

console.log('8. Art: the manifest and the placeholder (§2.6)');
{
  const m = { tavern: { file: 'tavern.png', w: 300, h: 240, door: [140, 230] }, mill: { file: 'mill.png', w: 200, h: 160, native: true } };
  const t = KH.art('tavern', m), mill = KH.art('mill', m);
  check('8a. an entry gives the image (from scene_v2), its size and its door; native and smooth unless it says not', t.url === '/assets/images/scene_v2/buildings/tavern.png' && t.door.x === 140 && t.door.y === 230 && t.native && t.smooth);
  check('8b. no door given: the bottom centre', mill.door.x === 100 && mill.door.y === 160);
  check('8c. no entry: no image (the placeholder) and no door', KH.art('smithy', m) === null && KH.door('smithy', m) === null);
  const ph = KH.artHtml('smithy', { emoji: '⚒️', bodyColor: '#5a4a40', roofColor: '#3a2c24' }, 72, m);
  check('8d. the placeholder is a hut in the building\'s colours with its glyph on a hanging sign', /<svg class="kwh-hut"/.test(ph.html) && /#5a4a40/.test(ph.html) && /#3a2c24/.test(ph.html) && /class="kwh-sign"[^>]*>⚒️</.test(ph.html));
  check('8e. art is drawn at the manifest\'s size, the lit image on top (shown in the evening and at night)',
    /class="kwh-art" style="width:200px;height:160px"/.test(KH.artHtml('mill', {}, 72, m).html) && !/kwh-lit/.test(KH.artHtml('mill', {}, 72, m).html)
    && /kwh-day[\s\S]*kwh-lit/.test(KH.artHtml('tavern', {}, 72, { tavern: { file: 't.webp', lit: 't_lit.webp', w: 331, h: 320 } }).html));
  // WebP sizes without a library: VP8X, VP8L (lossless) or VP8 (lossy).
  const webpSize = buf => {
    const t = buf.toString('ascii', 12, 16);
    if (t === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
    if (t === 'VP8L') { const b = buf.readUInt32LE(21); return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) }; }
    if (t === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    return null;
  };
  const dir2 = 'assets/images/scene_v2/buildings';
  const man = JSON.parse(read(dir2 + '/manifest.v2.json'));
  const bad = Object.entries(man).filter(([, e]) => [e.file, e.lit].filter(Boolean).some(f => {
    const fp = path.join(ROOT, dir2, f);
    if (!fs.existsSync(fp)) return true;
    const z = webpSize(fs.readFileSync(fp)), sc = e.scale || 1;
    return !z || Math.abs(z.w - e.w * sc) > 2 || Math.abs(z.h - e.h * sc) > 2 || !Array.isArray(e.door) || e.door[0] > e.w || e.door[1] > e.h;
  }));
  check('8f. scene_v2/buildings/manifest.v2.json: every file (and lit file) exists at scale × its size; doors inside', Object.keys(man).length >= 11 && !bad.length, bad.map(b => b[0]).join(' '));
  check('8g. SV_VISUALS no longer names images (one source: the manifest)', !/image:'\/assets\/images\/buildings/.test(SVJ));
}

console.log('9. Bubbles (§2.4)');
{
  const none = () => false;
  check('9a. nothing waiting: no bubble', KH.bubble('library', {}, none) === null && KH.bubble('granary', { famine: { state: 'ok' } }, none) === null);
  KH.note('research_done', {});
  check('9b. research done: a bubble on the Library', KH.bubble('library', {}, none).text === 'Research done');
  KH.note('craft_done', { station: 'smithy', item: { name: 'Iron Sickle' } });
  KH.note('craft_done', { station: 'jeweller', ruined: true, item: { name: 'Ring' } });
  check('9c. a craft finished: "<item> ready" on its station (a ruined one says nothing)', KH.bubble('smithy', {}, none).text === 'Iron Sickle ready' && KH.bubble('jeweller', {}, none) === null);
  KH.note('craft_done', { resource: 'bronze', qty: 2 });
  check('9d. smelting finished: on the Smelter', KH.bubble('smelter', {}, none).text === 'Smelting ready');
  calls.length = 0; KH.open('library');
  check('9e. opening the building clears its bubble', KH.bubble('library', {}, none) === null);
  check('9f. the granary warns of famine (urgent) and of food running low', KH.bubble('granary', { famine: { state: 'famine' } }, none).text === 'Famine!'
    && KH.bubble('granary', { famine: { state: 'low' } }, none).text === 'Food running low');
  check('9g. the Neighbourhood counts who has no bed', KH.bubble('neighbourhood', { beds: 4, living: 10 }, none).text === 'No bed for 6' && KH.bubble('neighbourhood', { beds: 12, living: 10 }, none) === null);
  check('9h. the market carries the place bar\'s market dot', KH.bubble('market', {}, id => id === 'nav-market').text === 'Market news');
  check('9i. the green: a festival on, or ready to hold', KH.bubble('green', { town: { festival: { active: true } } }, none).text === 'Festival on!'
    && KH.bubble('green', { town: { festival: { can_start: true } } }, none).text === 'Festival ready');
  KH.note('quest_resolved', {});
  check('9j. a quest back: on the tavern', KH.bubble('tavern', {}, none).text === 'Back from a quest');
  KH.note('craft_done', { station: 'smithy', item: { name: 'A Very Long Name For A Blade' } });
  check('9k. bubble text stays short', KH.bubble('smithy', {}, none).text.length <= 24);
  check('9l. one bubble per building: the most urgent wins', KH.bubble('granary', { famine: { state: 'famine' } }, none).rank === 0);
  const RT = read('js/realtime.js');
  check('9m. realtime passes research_done, craft_done and quest_resolved on', /KWHome\.note\('research_done'/.test(RT) && /KWHome\.note\('craft_done'/.test(RT) && /KWHome\.note\('quest_resolved'/.test(RT));
}

console.log('10. Names, buttons and the profile menu (§2.4, §2.5)');
{
  const DAY = 86400000, now = Date.now();
  const get = o => k => (k in o ? o[k] : null);
  check('10a. Show names is on for the first 3 days, then off', KH.namesOn(now, get({})) && KH.namesOn(now, get({ kw_home_first_seen: String(now - 2 * DAY) }))
    && !KH.namesOn(now, get({ kw_home_first_seen: String(now - 4 * DAY) })));
  check('10b. the player\'s own choice wins', !KH.namesOn(now, get({ kw_show_names: 'off' })) && KH.namesOn(now, get({ kw_show_names: 'on', kw_home_first_seen: '1' })));
  h._hasBuilding = t => t === 'library';
  const list = KH.townList().map(t => t.key).join();
  check('10c. the profile menu lists the same screens; locked ones are absent', list === 'stores,upgrade,tavern,fishing,research,festival');
  const C = read('css/home-scene.css'), H = read('index.html');
  check('10d. nameplates show on hover, focus, Show names and the 4-second peek; hidden otherwise',
    /\.kwh-plate \{[^}]*opacity: 0/.test(C) && /:hover \.kwh-plate/.test(C) && /:focus-visible \.kwh-plate/.test(C) && /kwh-names \.kwh-plate/.test(C) && /kwh-peek \.kwh-plate/.test(C) && /4000/.test(read('js/home-scene.js')));
  check('10e. buildings, props and empty plots are real buttons with labels', /createElement\('button'\)/.test(SVJ) && /setAttribute\('aria-label', H \? H\.label\(/.test(SVJ) && /div\.setAttribute\('aria-label'/.test(SVJ));
  check('10f. Tab goes left to right; the hidden area is inert', /function _svTabOrder/.test(SVJ) && /l\.inert = a !== area;/.test(SVJ));
  check('10g. a building click goes through KWHome.open', /_svOpenBuilding\(o\.id/.test(SVJ) && /KWHome\.open\(id, panel\)/.test(SVJ));
  check('10h. loaded: home-scene.js, its stylesheet, and the menu\'s #pm-town', /\/js\/home-scene\.js\?v=/.test(H) && /\/css\/home-scene\.css\?v=/.test(H) && /id="pm-town"/.test(H) && /KWHome\.fillProfile\(\)/.test(read('js/main.js')));
}

console.log('11. Build mode (§2.3)');
{
  const S = read('js/settlement-view.js'), PL = read('js/places.js');
  const grab = name => { const i = S.indexOf('function ' + name + '('); let d = 0, j = S.indexOf('{', i); for (let k = j; k < S.length; k++) { if (S[k] === '{') d++; else if (S[k] === '}' && !--d) return S.slice(i, k + 1); } return ''; };
  const b = { Math, Object }; vm.createContext(b);
  vm.runInContext(grab('_svDropTarget') + '\n' + grab('_svMoveAssignment'), b);
  const plots = { a: { x: 20, y: 70, area: 'town' }, b: { x: 40, y: 72, area: 'town' }, c: { x: 44, y: 74, area: 'town' }, n: { x: 60, y: 72, area: 'town', fixed: true },
    o: { x: 41, y: 72, area: 'outskirts' } };
  check('11a. a dragged building lands on the nearest plot in its area', b._svDropTarget('a', 41, 72, plots) === 'b' && b._svDropTarget('a', 44, 75, plots) === 'c');
  check('11b. not on itself, the Neighbourhood, the other area, or open ground', b._svDropTarget('a', 21, 70, plots) === null && b._svDropTarget('a', 60, 72, plots) === null
    && b._svDropTarget('a', 80, 40, plots) === null && b._svDropTarget('o', 40, 72, plots) === null);
  const occ = m => id => m[id] || null;
  const moved = b._svMoveAssignment({ a: 'farm' }, 'a', 'b', occ({ a: 'farm' }));
  check('11c. onto an empty plot the building moves', moved.b === 'farm' && !('a' in moved));
  const swapped = b._svMoveAssignment({ a: 'farm' }, 'a', 'b', occ({ a: 'farm', b: 'mine' }));
  check('11d. onto a building, the two swap (a building shown by default is pinned where it goes)', swapped.a === 'mine' && swapped.b === 'farm');
  check('11e. the map passed in is left alone', JSON.stringify(b._svMoveAssignment({ a: 'x' }, 'a', 'a', occ({ a: 'x' }))) === '{"a":"x"}');
  check('11f. empty plots show only in Build mode', /el\.hidden = !_svBuildMode;/.test(S) && /\.sv-slot\[hidden\] \{ display: none; \}/.test(read('css/home-scene.css')));
  check('11g. in Build mode a building opens its panel for moving it; otherwise its radial menu, whose Enter opens its screen', /if \(_svBuildMode\) return _openBuildPanel\(s, o\);/.test(S) && /var enter = function\(\) \{[\s\S]{0,420}_svOpenBuilding\(o\.id/.test(S) && /KWBuildingMenu\.click\(this, \{ key: o\.id/.test(S));
  check('11h. a drag that just ended does not also click', /if \(_svJustDragged\) return;/.test(S) && /_SV_DRAG_PX = 6/.test(S));
  check('11i. Esc closes an open panel first, then leaves Build mode; windows keep their own Escape',
    /function _svBuildKey/.test(S) && /KWWindow\.isOpen\(\)\)\) return;/.test(grab('_svBuildKey')) && /_closeBuildPanel\(\); return;/.test(grab('_svBuildKey')) && /_svToggleBuildMode\(false\)/.test(grab('_svBuildKey')));
  check('11j. a town with nothing built opens in Build mode', /if \(!_svBuildMode && _svNothingBuilt\(\)\) _svToggleBuildMode\(true\)/.test(S));
  check('11k. one Build button: the Edit button and resize handles are gone', !/sv-edit-btn/.test(S) && !/sv-slot-resize/.test(S) && !/_svBeginResize/.test(S));
  check('11l. the Build chip turns it on and reads "Done" while on', /onLabel: 'Done'/.test(PL) && /_svToggleBuildMode/.test(PL) && /aria-pressed/.test(PL) && /KWPlaces\.refreshTools\(\)/.test(S));
  check('11m. villagers hide and props (but the signposts) step aside while building', /KWVillagers\.setPaused\(_svBuildMode\)/.test(S) && /_svBuildMode && p\.kind !== 'signpost'/.test(S));
  check('11n. leaving Home leaves Build mode', /function closeSettlementView\(\) \{\s*if \(_svBuildMode\) _svToggleBuildMode\(false\);/.test(S));
}

console.log('12. The cast and walking (§3.2–3.4)');
{
  const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e.window = e; vm.createContext(e);
  vm.runInContext(read('js/villager-engine.js'), e);
  const C = e.KWCast;
  const mk = (id, o = {}) => Object.assign({ id, name: 'C' + id, life_stage: 'adult', stage: 'adult', role: 'forager', family_id: id, parent_ids: [] }, o);
  const town = [mk(1, { family_id: 10 }), mk(2, { family_id: 10 }), mk(3, { family_id: 11 }), mk(4, { family_id: 12 }), mk(5, { family_id: 12, stage: 'elder' }),
    mk(6, { family_id: 10, stage: 'child', life_stage: 'child', parent_ids: [1, 2] }), mk(7, { family_id: 13, stage: 'child', life_stage: 'child', parent_ids: [99] }),
    mk(8, { life_stage: 'deceased', stage: 'deceased' }), mk(9, { family_id: 14, active_quest: {} }), mk(10, { family_id: 15, role: 'farmer' }),
    mk(11, { family_id: 16 }), mk(12, { family_id: 17 }), mk(13, { family_id: 18 })];
  const away = c => (c.active_quest ? { label: 'On Quest' } : null);
  const builtArea = b => ({ farm: 'outskirts', tavern: 'town' }[b] || null);
  const areaOf = c => C._areaOf(c, builtArea);
  const pick = (o = {}) => C._pickCast(town, Object.assign({ cap: 14, area: 'town', areaOf, away, momentIds: [], rand: C._seeded(7) }, o));
  const all = pick();
  check('12a. never anyone dead or away', !all.includes(8) && !all.includes(9));
  check('12b. the area decides: a farmer works out in the Outskirts; children and elders are in town', !all.includes(10) && pick({ area: 'outskirts' }).join() === '10' && all.includes(5));
  check('12c. never a child without a parent (a child whose parent is not here stays indoors)', all.includes(6) && !all.includes(7)
    && all.every(id => { const c = town.find(x => x.id === id); return !(c.stage === 'child') || c.parent_ids.some(p => all.includes(p)); }));
  let capOk = true, kidOk = true;
  for (let seed = 1; seed < 60; seed++) for (const cap of [1, 2, 3, 5, 8]) {
    const r = pick({ cap, rand: C._seeded(seed) });
    if (r.length > cap) capOk = false;
    if (r.some(id => { const c = town.find(x => x.id === id); return c.stage === 'child' && !c.parent_ids.some(p => r.includes(p)); })) kidOk = false;
  }
  check('12d. never more than the cap, whatever the seed (60 seeds × 5 caps)', capOk);
  check('12e. and never a lone child at any cap', kidOk);
  const m = pick({ cap: 2, momentIds: [12, 6] });
  check('12f. anyone with an open moment is always in (a child comes with a parent)', m.includes(12) || (m.includes(6) && (m.includes(1) || m.includes(2))));
  check('12g. a moment subject first even when the cast is small', pick({ cap: 1, momentIds: [13] }).join() === '13');
  const small = pick({ cap: 4, rand: C._seeded(3) });
  check('12h. an elder if the town has one, even at a small cap', small.includes(5));
  const fams = new Set(small.map(id => town.find(x => x.id === id).family_id));
  check('12i. spread across families (4 people, 4 families)', fams.size === 4);
  check('12j. the same seed picks the same cast (tests can replay a scene)', pick({ rand: C._seeded(5) }).join() === pick({ rand: C._seeded(5) }).join());
  check('12k. caps: 14 on desktop, 8 on a phone', C.CAP.desktop === 14 && C.CAP.phone === 8);

  const rnd = C._seeded(11);
  let inside = true;
  for (const area of ['town', 'outskirts']) for (let i = 0; i < 300; i++) { const p = C._groundPoint(area, rnd); if (!C._inPolygon(p.x, p.y, C.GROUND[area])) inside = false; }
  check('12l. every place on open ground they walk to lies on the ground (600 samples)', inside);
  check('12m. every named spot lies on the ground', ['town', 'outskirts'].every(a => C.SPOTS[a].every(s => C._inPolygon(s.x, s.y, C.GROUND[a]))));
  check('12n. the ground is the whole meadow below the horizon (25 %), less a margin', ['town', 'outskirts'].every(a => C.GROUND[a].every(([x, y]) => x >= 0 && x <= 100 && y >= 30 && y <= 97)) || ['town', 'outskirts'].every(a => C.GROUND[a].every(([x, y]) => x >= 0 && x <= 100 && y >= 66 && y <= 94)));
  const g = C._onGround('town', 60, 40);
  check('12o. a door up in the sky is brought down to the ground', C._inPolygon(g.x, g.y, C.GROUND.town) && C._onGround('town', 30, 85).y === 85);
  const art = { w: 300, h: 240, door: { x: 150, y: 230 } };
  const d1 = C._doorPoint({ left: 100, top: 200, width: 150, height: 120 }, art), d2 = C._doorPoint({ left: 400, top: 210, width: 150, height: 120 }, art);
  check('12p. a door comes from the manifest, scaled to the drawn size', d1.x === 175 && d1.y === 315);
  check('12q. a door follows a moved building', d2.x - d1.x === 300 && d2.y - d1.y === 10);
  check('12r. the placeholder hut\'s door; else the bottom centre', C._doorPoint({ left: 0, top: 0, width: 120, height: 105 }, { hut: true }).x === 55 && C._doorPoint({ left: 0, top: 0, width: 80, height: 60 }, null).y === 60);
  check('12s. speeds: adults 40, elders 30, children 55 px a second', C.SPEED.adult === 40 && C.SPEED.elder === 30 && C.SPEED.child === 55);

  const E = read('js/villager-engine.js'), VJ = read('js/villagers.js'), H = read('index.html');
  check('12t. depth from the foot: villagers and buildings share one z-index scale', /const z = v\.selected \? 1005 : depth\(v\.y\);/.test(E) && /v\.el\.style\.zIndex = String\(z\)/.test(E) && /slot\.style\.zIndex = String\(depth\(flat \? rect\.top \+ 2 : foot\)\)/.test(E));
  check('12u. one loop, transform only; it stops off Home, with the tab hidden, in Build mode, and stands still under reduced motion',
    /const running = \(\) => S\.shown && !S\.paused && S\.layer && !doc\.hidden && !\(V\(\) && V\(\)\.reducedMotion\(\)\)/.test(E) && /visibilitychange/.test(E)
    && /draw\(v, true\)/.test(E) && /translate3d/.test(VJ) && !/v\.el\.style\.(left|top) =/.test(E));
  check('12v. children are drawn at 0.75×; each family has its own gentle look', /v\.child \? 0\.75 : 1/.test(E) && /TINTS\[Math\.abs\(Number\(c\.family_id\)/.test(E));
  check('12w. leaving town: walk to the nearest door and fade; arriving: out of a door; nobody pops up except when Home opens',
    /function leave\(v, why = 'town', to = null\)/.test(E) && /nearestDoor\(v\.x, v\.y\)/.test(E) && /make\(c, at, !first\)/.test(E) && /make\(cur, \{ x: at\.x, y: at\.y \}, true\)/.test(E));
  check('12x. a picture only: the engine never calls the server', !/apiFetch|fetch\(/.test(E));
  check('12y. loaded after js/villagers.js; the scene\'s hooks reach it', H.indexOf('/js/villager-engine.js?v=') > H.indexOf('/js/villagers.js?v=') && /cast\(\)\.sceneShown\(T\.layer\)/.test(VJ) && /cast\(\)\.setPaused\(T\.paused\)/.test(VJ));
  check('12z. the loop measures its own cost per frame (the phone pass targets under 2 ms)', /S\.ms = S\.ms \* 0\.95/.test(E) && /get frameMs\(\)/.test(E));
}

console.log('13. Behaviour (§3.5)');
{
  const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e.window = e; vm.createContext(e);
  vm.runInContext(read('js/villager-engine.js'), e);
  const C = e.KWCast;
  const work = { key: 'farm', x: 100, y: 500 }, tavern = { key: 'tavern', x: 300, y: 520 }, home = { key: 'neighbourhood', x: 600, y: 510 };
  const ctx = (phase, o = {}) => Object.assign({ phase, work, tavern, home, doors: [work, tavern, home], spots: [{ x: 50, y: 600 }], ground: () => ({ x: 400, y: 600 }), owl: false }, o);
  const tally = (c, n = 2000, seed = 3) => { const r = C._seeded(seed), t = {}; for (let i = 0; i < n; i++) { const g = C._chooseErrand(c, r); const k = g.kind === 'door' ? g.key : g.kind; t[k] = (t[k] || 0) + 1; } return t; };
  const day = tally(ctx('day')), dawn = tally(ctx('dawn')), dusk = tally(ctx('dusk')), night = tally(ctx('night')), owl = tally(ctx('night', { owl: true }));
  const share = (t, k) => (t[k] || 0) / 2000;
  check('13a. morning sends workers to their buildings; by day now and then', share(dawn, 'farm') > 0.35 && share(day, 'farm') > 0.08 && share(day, 'farm') < share(dawn, 'farm'));
  check('13b. by day most errands are outdoors (doors are sparing: indoors lasts 20–60 s)', (share(day, 'spot') + share(day, 'ground')) > 0.75);
  check('13c. in the evening the tavern and home', share(dusk, 'tavern') > 0.25 && share(dusk, 'neighbourhood') > 0.1 && !dusk.farm);
  check('13d. at night everyone goes home …', share(night, 'neighbourhood') === 1);
  check('13e. … except the two or three still out, who stay out', !owl.neighbourhood && !owl.farm && !owl.tavern);
  check('13f. no home door: any door, then open ground', C._chooseErrand(ctx('night', { home: null }), C._seeded(1)).kind === 'door' && C._chooseErrand(ctx('night', { home: null, doors: [] }), C._seeded(1)).kind !== 'door');
  const owls = C._nightOwls([12, 4, 9, 30, 7]);
  check('13g. night owls: three at most, always the same ones (never flickers)', owls.size === 3 && [...owls].join() === '4,7,9' && [...C._nightOwls([9, 7, 4, 12, 30])].join() === '4,7,9' && C.NIGHT_OUT === 3);
  const vs = [{ id: 1, x: 0, y: 0, free: true }, { id: 2, x: 150, y: 0, free: true }, { id: 3, x: 900, y: 0, free: true }, { id: 4, x: 20, y: 10, free: true, selected: true },
    { id: 5, x: 30, y: 0, free: true, child: true }, { id: 6, x: 10, y: 5, free: false }];
  const pairs = C._chatPairs(vs, 1e6, {});
  check('13h. chat: two free grown-ups within about 200 px pair up', pairs.length === 1 && pairs[0].join() === '1,2');
  check('13i. a selected villager, a child or a busy one never starts a chat; far apart, no chat', !pairs.flat().some(id => [3, 4, 5, 6].includes(id)));
  check('13j. a pair does not chat again for 2 minutes', C._chatPairs(vs, 1e6, { '1_2': 1e6 - 60000 }).length === 0 && C._chatPairs(vs, 1e6, { '1_2': 1e6 - 121000 }).length === 1 && C.CHAT_COOLDOWN === 120000);
  const f = C._followPoint({ x: 500, y: 500, tx: 700, ty: 500 });
  check('13k. a child walks a little behind a parent (just beyond the 30 px everyone keeps)', f.x < 500 && Math.abs(f.x - 500) >= 30 && Math.abs(f.x - 500) <= 40 && C._followPoint({ x: 500, y: 500, tx: 500, ty: 500 }).x < 500);
  const E = read('js/villager-engine.js'), CSS = read('css/home-scene.css');
  check('13l. indoors: fade at the door, stay 20–60 s (night: till morning), the building bounces', C.INDOORS_MS[0] === 20000 && C.INDOORS_MS[1] === 60000 && /kwh-bounce/.test(E) && /@keyframes kwh-bounce/.test(CSS) && /S\.phase === 'night' && !S\.owls\.has\(v\.id\)/.test(E));
  check('13m. a chat lasts 4–7 s with a bubble passed back and forth (dots or a tiny picture)', /CHAT_MS = \[4000, 7000\]/.test(E) && /SAY = \['…'/.test(E) && /\.kwv-say \{/.test(CSS));
  check('13n. children go indoors with their parent and come out after', /k\.child && k\.state !== 'indoors' && live\(k\) && parentsOf\(k\.c\)\.includes\(v\.id\)/.test(E) && /parentOf\(v\)\.state === 'indoors'/.test(E));
  check('13o. evening and night: buildings with a lit image glow; no chats at night; the cast stops changing at night',
    /setAttribute\('data-phase', S\.phase\)/.test(E) && /\[data-phase="night"\] \.kwh-lit \{ opacity: 1; \}|\[data-phase="night"\] \.kwh-lit/.test(CSS) && /\(S\.phase !== 'night'\)/.test(E) && /if \(S\.phase !== 'night' && S\.event !== 'raid'\) rotate\(\)/.test(E));
  check('13p. the time of day is the game clock (Dev Tools time included)', /global\.KWClock \? global\.KWClock\.phase\(\)\.phase/.test(E));
  check('13q. a chat gives up if the two never meet', /a\.until = now \+ 8000/.test(E) && /now >= v\.until\) endChat\(v, now\)/.test(E));
}

console.log('14. The new look (docs/ART_GUIDE.md)');
{
  const S2 = read('js/settlement-view.js'), CSS = read('css/home-scene.css'), HJ = read('js/home-scene.js'), E = read('js/villager-engine.js'), MAP = read('js/kwmap-core.js'), VJ = read('js/villagers.js');
  const grab = (src, name) => { const i = src.indexOf('function ' + name + '('); let d = 0; for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && !--d) return src.slice(i, k + 1); } return ''; };
  const bx = { Math }; vm.createContext(bx); vm.runInContext(grab(S2, '_svClampPan'), bx);
  check('14a. the backdrop: a sky by code, mountains and trees that tile sideways, a meadow that tiles both ways', /backdrop\/mountains\.webp/.test(S2) && /backdrop\/trees\.webp/.test(S2) && /backdrop\/ground\.webp/.test(S2)
    && /\.sv-bd-ground \{[^}]*background-repeat: repeat;/.test(CSS) && /\.sv-bd-trees \{[^}]*repeat-x/.test(CSS) && /data-phase="night"\] \.sv-bd-sky \{ background: linear-gradient/.test(CSS)
    && ['mountains', 'trees', 'ground'].every(k => fs.existsSync(path.join(ROOT, 'assets/images/scene_v2/backdrop', k + '.webp'))));
  check('14b. the horizon at a quarter of the height; the tree line overlaps the meadow by 12 px; haze on the far strips (18 %, 25 %)',
    /SV_HORIZON = 0\.25/.test(S2) && /\.sv-bd-ground \{[^}]*top: 25%/.test(CSS) && /top: calc\(25% \+ 12px - var\(--bd-h\)\)/.test(CSS) && /\.sv-bd-trees::after \{ opacity: 0\.18; \}/.test(CSS) && /\.sv-bd-mountains::after \{ opacity: 0\.25; \}/.test(CSS));
  check('14c. no drift: nothing in the scene follows the mouse', !/_onParallaxMove|_tickParallax|_bindParallax/.test(S2) && !/SV_LAYER_DEFS/.test(S2));
  check('14d. Town and the Outskirts pan: drag, sideways wheel, arrow keys, the edge of the screen', /SV_WORLD_W = 2600/.test(S2) && /addEventListener\('pointerdown'/.test(S2) && /addEventListener\('wheel'/.test(S2)
    && /'ArrowLeft'/.test(S2) && /function _svEdgeWatch/.test(S2));
  check('14e. a pan stays inside the world', bx._svClampPan(-50, 1400, 2600) === 0 && bx._svClampPan(5000, 1400, 2600) === 1200 && bx._svClampPan(300, 1400, 2600) === 300 && bx._svClampPan(300, 3000, 2600) === 0);
  check('14f. a drag that pans never clicks the building it started on; in Build mode a building drag moves it instead', /if \(_svPanned\) \{ e\.stopPropagation\(\); e\.preventDefault\(\); \}/.test(S2) && /_svBuildMode && slot && slot\.dataset\.slot && _svDraggable/.test(S2));
  check('14g. the map leaves the arrow keys alone while Home shows', /window\._svIsOpen\(\)\) return;/.test(MAP));
  check('14h2. the scene pans as a native horizontal scroller: momentum from the browser, vertical swipes left to the page, no overscroll "back", the track sized to the pan limit',
    /\.sv-scene \{ cursor: grab; overflow-x: auto; overflow-y: hidden; touch-action: pan-x pan-y; overscroll-behavior-x: contain;/.test(CSS) && /class="sv-track" id="sv-track"/.test(S2)
    && /tr\.style\.width = Math\.round\(_svWorldW\(\) \* _svScale \+ _svRightInset\(\)\)/.test(S2) && /sc\.addEventListener\('scroll', _svOnScroll, \{ passive: true \}\)/.test(S2));
  check('14h3. the mouse drags from anywhere (a building or a villager too): 1:1, pointer captured; under 8 px a click, over it a pan that opens nothing; touch is left to the browser; keys and the edge still pan',
    /var _SV_PAN_PX = 8;/.test(S2) && /if \(e\.pointerType !== 'mouse' \|\| e\.button !== 0\) return;/.test(S2) && /sc\.setPointerCapture\(e\.pointerId\)/.test(S2)
    && /sc\.scrollLeft = press\.start - dx;/.test(S2) && /if \(_svPanned\) \{ e\.stopPropagation\(\); e\.preventDefault\(\); \}/.test(S2) && /_svPanBy\(e\.key === 'ArrowLeft' \? -240 : 240, true\)/.test(S2) && /function _svEdgeTick/.test(S2)
    && /\.sv-build-mode \.sv-slot \{ touch-action: none; \}/.test(CSS));
  check('14h. the far strips pan a little slower (the only depth), and only with the pan', /pan: 0\.45/.test(S2) && /pan: 0\.75/.test(S2) && /el\.dataset\.pan/.test(S2));
  const slots = [...S2.matchAll(/\{ id:'([a-z-]+)',\s+area:'(town|outskirts)',\s+x:([\d.]+),\s+y:([\d.]+)/g)].map(m => ({ id: m[1], area: m[2], x: +m[3], y: +m[4] }));
  check('14i. slots for a flat field: two rows, feet in the meadow (back row under the tree line)', slots.length === 20 && slots.every(q => q.y >= 50 && q.y <= 95 && q.x > 2 && q.x < 98)
    && new Set(slots.map(q => q.y)).size === 2 && /\.sv-world \.sv-slot \{ transform: translate\(-50%, -100%\); \}/.test(CSS));
  check('14j. the old hand-made layout is not carried over (new keys)', /'sv_slot_positions_v2'/.test(S2) && /'sv_slot_sizes_v2'/.test(S2));
  check('14k. smooth art: buildings are never pixelated; only villagers are', !/kwh-native \{ image-rendering: pixelated/.test(CSS) && /image-rendering: pixelated/.test(VJ));
  check('14l. shadows by code under buildings (92 % wide) and villagers', /\.kwh-art::before \{[^}]*left: 4%; right: 4%/.test(CSS) && /\.kwv-shadow \{/.test(CSS) && /kwv-shadow/.test(VJ));
  const T = vm.runInContext('KWHome.NIGHT_TINTS', h);
  const gp = vm.runInContext('KWHome._glowPixels', h);
  const gout = gp([250, 220, 120, 255, 200, 190, 170, 255, 90, 60, 40, 0], [60, 40, 30, 255, 190, 180, 160, 255, 10, 10, 10, 0], new Array(12).fill(9));
  check('14m. night is one multiply overlay over the world (×0.72, ×0.80, ×1.00; evening ×0.92, ×0.80, ×0.86), not a filter on each thing; the lit image fades in over 3 s',
    T.night.join() === '0.72,0.8,1' && T.dusk.join() === '0.92,0.8,0.86'
    && /\.sv-night \{[^}]*z-index: 1050;[^}]*mix-blend-mode: multiply;/.test(CSS) && /data-phase="night"\] \.sv-night \{ display: block; background: rgb\(184, 204, 255\); \}/.test(CSS)
    && /class="sv-night"/.test(S2) && !/url\(#kwn-night\)/.test(CSS) && !/kwv-villager \{ filter/.test(CSS)
    && /\.kwh-lit \{ opacity: 0; transition: opacity 3s ease; \}/.test(CSS));
  check('14m2. lit windows glow above the overlay: the lit image minus the day image, in screen mode; unchanged pixels and empty ones add nothing',
    gout.slice(0, 4).join() === '190,180,90,255' && gout.slice(4, 8).join() === '0,0,0,0' && gout.slice(8).join() === '0,0,0,0'
    && /\.sv-glow \{[^}]*z-index: 1060;[^}]*mix-blend-mode: screen;/.test(CSS) && /H\.syncGlow\(\)/.test(E));
  check('14m3. the sky is in the world, under the overlay; strips sit below the slots; labels undo the tint',
    /sv-bd-sky/.test(S2) && /\.sv-bd-sky \{[^}]*z-index: -5;/.test(CSS) && /\.sv-bd-ground \{[^}]*z-index: -3;/.test(CSS)
    && /\.sv-world > \.sv-layer \{[^}]*z-index: auto; will-change: auto;/.test(CSS) && !/z-index:70/.test(S2)
    && /data-phase="night"\] :is\(\.kwh-plate[^)]*\) \{ filter: url\(#kwn-undo-night\); \}/.test(CSS));
  // 3×3 frame, one drawn pixel in the middle: its four neighbours get the outline, the corners stay empty.
  const of = new Uint8Array(36); of.set([100, 200, 250, 255], 16);
  const oo = P.outlineFrame(of, 3, 3);
  check('14n. villagers stand out: a 1 px dark outline and a ×1.07 lift baked into the sheets; no filter of their own but the family look',
    [4, 12, 20, 28].every(i => [...oo.slice(i, i + 4)].join() === '42,24,12,255') && [0, 8, 24, 32].every(i => oo[i + 3] === 0)
    && [...oo.slice(16, 20)].join() === '107,214,255,255' && of[16] === 100
    && /f = outlineFrame\(f, fw, fh\)/.test(read('scripts/pack_sprites.js'))
    && /\.kwv-sprite \{ filter: var\(--kwv-tint, none\); \}/.test(CSS) && !/drop-shadow\(1px 0 0 #2a180c\)/.test(CSS) && /--kwv-tint/.test(E));
  // paint() writes only what changed, and moves by transform alone.
  const pw = []; const pst = new Proxy({}, { set(o, k, v) { pw.push(k); o[k] = v; return true; } });
  const pel = { style: pst, firstChild: { style: pst, classList: { toggle() {} } }, querySelector: () => null };
  const ps = { url: 'a.png', w: 96, h: 96, frames: 4, row: 2, flip: false, foot: { x: 49, y: 77 } };
  V.paint(pel, ps, 0, 1, 100, 100); const first = pw.length; pw.length = 0;
  V.paint(pel, ps, 0, 1, 100.2, 100.3); const same = pw.length;
  V.paint(pel, ps, 1, 1, 104, 100); const moved = pw.slice();
  check('14n2. painting a villager each frame writes only what changed: nothing when still, the frame and the transform when moving (no left/top, width or height)',
    first >= 5 && same === 0 && moved.join() === 'backgroundPosition,transform' && !/\.style\.(left|top) =/.test(VJ.slice(VJ.indexOf('function paint('), VJ.indexOf('// ── The style test'))));
  const cm = { house_timber: { file: 'a.webp', lit: 'a_lit.webp', w: 219, h: 209, door: [92, 205] }, house_stone: { file: 'b.webp', w: 216, h: 208, door: [89, 204] }, house_thatch: { file: 'c.webp', lit: 'c_lit.webp', w: 212, h: 196, door: [89, 192] } };
  const cl = KH.art('neighbourhood', cm);
  check('14o. the Neighbourhood\'s door is a cluster of the house drawings until its own art exists; its door is the front house\'s',
    cl && cl.cluster.length === 3 && Math.abs(cl.door.x - (62 + 89 * 0.62)) < 0.01 && /kwh-cluster/.test(KH.artHtml('neighbourhood', {}, 72, cm).html) && KH.art('neighbourhood', {}) === null);
  check('14p. an empty Neighbourhood stays dark at night', /if \(!houseCount\) btn\.classList\.add\('kwh-dark'\)/.test(S2) && /\.kwh-dark \.kwh-lit \{ opacity: 0 !important; \}/.test(CSS));
  check('14q. keys with no new art keep the placeholder (the painted scene\'s images are not mixed in)', /manifest\.v2\.json/.test(HJ) && !/'\/assets\/images\/buildings\/manifest\.json'/.test(HJ) && KH.PH_SIZE >= 150);
  check('14r. KWCast.preview(phase) shows another time of day until cleared', /preview: p => \{ S\.hold = p \|\| null;/.test(E) && /S\.hold \|\| clockPhase\(\)/.test(E));
  check('14s. villagers walk the whole meadow; their spots lie in the gaps between buildings', C2ok());
  function C2ok() { const e2 = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} }; e2.window = e2; vm.createContext(e2); vm.runInContext(E, e2);
    const G = e2.KWCast.GROUND.town; return G.every(([, y]) => y >= 30) && e2.KWCast.SPOTS.town.every(q => e2.KWCast._inPolygon(q.x, q.y, G)); }
}

console.log('15. Selecting a villager: the radial menu (§3.6)');
{
  const e3 = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e3.window = e3; vm.createContext(e3); vm.runInContext(read('js/villager-engine.js'), e3);
  const C3 = e3.KWCast, E = read('js/villager-engine.js'), CSS = read('css/home-scene.css'), S3 = read('js/settlement-view.js');
  const label = k => ({ farmer: 'Farmer', smith: 'Blacksmith' }[k] || null);
  check('15a. the line under them: "Poppy Brightburrow · farmer, 20"', C3._nameLine({ name: 'Poppy Brightburrow', role: 'farmer', stage: 'adult', age: 20.7 }, label) === 'Poppy Brightburrow · farmer, 20');
  check('15b. children say child; youths their apprenticeship', C3._nameLine({ name: 'Kit', stage: 'child', age: 4 }, label) === 'Kit · child, 4'
    && C3._nameLine({ name: 'Bean', stage: 'youth', age: 9, apprentice: { class_key: 'farmer' } }, label) === 'Bean · apprentice farmer, 9' && C3._nameLine({ name: 'Ash', stage: 'youth', age: 8 }, label) === 'Ash · youth, 8');
  const keys = c => C3._menuItems(c).map(i => i.key).join();
  check('15c. four buttons: Inspect, Family, Change work, House', keys({ stage: 'adult' }) === 'inspect,family,work,house' && keys({ stage: 'elder' }) === 'inspect,family,work,house');
  check('15d. children have no Change work; youths have Apprenticeship in its place', keys({ stage: 'child' }) === 'inspect,family,house' && keys({ stage: 'youth' }) === 'inspect,family,apprentice,house');
  const mid = C3._arc(4, { sx: 500, viewW: 1000 }), left = C3._arc(4, { sx: 40, viewW: 1000 }), right = C3._arc(4, { sx: 960, viewW: 1000 });
  const avgX = p => p.reduce((a, q) => a + q.x, 0) / p.length;
  check('15e. the arc is above the head, centred', mid.every(q => q.y < 0) && Math.abs(avgX(mid)) < 1);
  check('15f. near an edge the arc turns to stay on screen', avgX(left) > 20 && avgX(right) < -20 && left.every(q => q.y < 10) && right.every(q => q.y < 10));
  check('15g. buttons (and their labels, up to about 76 px) do not overlap', [mid, left, right].every(p => p.every((q, i) => i === 0 || Math.hypot(q.x - p[i - 1].x, q.y - p[i - 1].y) >= 60))
    // labels are about 17 px tall, 6 px a letter plus padding, centred under each button: no two may overlap
    && [mid, left, right].every(p => { const lw = ['Inspect', 'Family', 'Change work', 'House'].map(t => t.length * 6 + 12);
      return p.every((q, i) => p.every((o, j) => j <= i || Math.abs(q.x - o.x) >= (lw[i] + lw[j]) / 2 || Math.abs(q.y - o.y) >= 20)); }));
  check('15h. each villager is a real button with a label; a small hit box takes clicks', /makeFigure\(true\)/.test(E) && /setAttribute\('aria-label', nameLine\(c\)/.test(E) && /\.kwv-cit \.kwv-hit \{ position: absolute; pointer-events: auto/.test(CSS) && /\.kwv-cit \{[^}]*pointer-events: none/.test(CSS));
  check('15i. selected: stands facing the camera, bright outline, a ring and their name; nobody chats with them', /if \(v\.selected \|\| v\.pressed\) return;/.test(E) && /\.kwv-selected \.kwv-sprite/.test(CSS) && /\.kwv-ring \{/.test(CSS) && /\.kwv-name \{/.test(CSS) && /selected: !!v\.selected \|\| !!v\.held/.test(E));
  check('15j. click elsewhere, Esc, or a button deselects; a window from the menu holds them until it closes', /addEventListener\('pointerdown'[\s\S]{0,400}if \(M\.v && v !== M\.v\) deselect\(true\)/.test(E) && /e\.key !== 'Escape' \|\| !M\.v/.test(E) && /v\.held = true;[\s\S]{0,200}deselect\(true\)/.test(E) && /const gone = v\.heldBy \? !stillOpen\(v\.heldBy\) : now - v\.heldFrom > 3000;/.test(E));
  check('15k. the buttons: profile, family line, the job picker (or trade) in the profile, their home', /call\('openCitizenProfile', id\)/.test(E) && /KWFamilies\.open\(c\.family_id \? \{ family: c\.family_id \}/.test(E) && /focusInProfile\('\.cp-role-section \.cp-role-select'\)/.test(E) && /KWHood\.open\(c\.house_id != null \? \{ house: c\.house_id \} : \{\}\)/.test(E) && /if \(target && !opts\.quiet\) openHouse\(target\.id\);/.test(read('js/neighbourhood.js')));
  check('15l. keyboard: Enter opens it with the first button focused; arrows move between buttons; Tab reaches villagers after the buildings',
    /if \(e\.detail !== 0\) return; if \(v\.selected\) deselect\(true\); else select\(v, true\)/.test(E) && /'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'/.test(E) && /:scope > \.kwv-villager, :scope > \.kwv-radial/.test(S3));
  check('15q. a press-and-release selects, even if they walk a little meanwhile (they stop while pressed); more than 10 px is a pan',
    /v\.pressed = true/.test(E) && /> 10 \|\| performanceNow\(\) - P\.t > 1000\) return;/.test(E) && /sv-panning'\)\) return;/.test(E) && /P\.swallow = true/.test(E));
  check('15r. a villager just behind a building\'s transparent edge is still the one picked', /function villagerAt\(x, y\)/.test(E) && /doc\.elementsFromPoint\(x, y\)/.test(E));
  check('15t. a press on a window, panel or card over the scene never picks a villager underneath', /if \(!all\.length \|\| !all\[0\]\.closest \|\| !all\[0\]\.closest\('#sv-scene'\)\) return null;/.test(E));
  check('15s. the hit box covers the whole figure (48 × 70), roomier on touch (58 × 82)', /const w = touch \? 58 : 48, h = touch \? 82 : 70;/.test(E));
  check('15p. the menu\'s buttons take clicks (the layers they sit in do not)', /\.kwv-rb \{\s*pointer-events: auto;/.test(CSS));
  check('15m. it fans out in 150 ms; not under reduced motion; 48 px on touch', /transition: transform 150ms/.test(CSS) && /prefers-reduced-motion: reduce\) \{\s*#settlement-view \.kwv-rb \{ transition: none; \}/.test(CSS) && /pointer: coarse\) \{\s*#settlement-view \.kwv-rb \{ width: 48px; height: 48px/.test(CSS));
  check('15n. a pop as the menu opens, another as it closes (the effects volume applies)', C3.SOUND.on === 'ui/pop_on.mp3' && C3.SOUND.off === 'ui/pop_off.mp3' && /global\.playSfx\(SOUND\[k\]\)/.test(E)
    && ['pop_on.mp3', 'pop_off.mp3'].every(f => fs.existsSync(path.join(ROOT, 'assets/audio/ui', f)) && fs.statSync(path.join(ROOT, 'assets/audio/ui', f)).size < 40000));
  check('15o. leaving town, Build mode or leaving Home closes the menu quietly', /if \(v\.selected\) deselect\(true\);/.test(E) && /if \(S\.paused\) \{ deselect\(true\);/.test(E) && /function clear\(\) \{[^}]*closeMenu\(\);/.test(E));
}

console.log('15z. Where buildings stand is kept on the server');
{
  const S3 = read('js/settlement-view.js'), RT = read('js/realtime.js');
  const grab = name => { const m = S3.match(new RegExp('function ' + name + '\\(([^)]*)\\) \\{[\\s\\S]*?\\n\\}')); return m && m[0]; };
  const fns = new Function(grab('_svLayoutText') + '\n' + grab('_svLayoutDecide') + '\nreturn { text: _svLayoutText, decide: _svLayoutDecide };')();
  check('15z1. the server has a map: this device takes it (unless it is the same, whatever the key order)',
    fns.decide({ a: 'tavern', b: 'farm' }, { a: 'tavern' }) === 'take' && fns.decide({ a: 'tavern', b: 'farm' }, { b: 'farm', a: 'tavern' }) === 'same' && fns.decide({}, { a: 'tavern' }) === 'take');
  check('15z2. the server has none: the first device sends its own, if it has one', fns.decide(null, { a: 'tavern' }) === 'send' && fns.decide(null, {}) === 'same' && fns.decide(undefined, { a: 'x' }) === 'send');
  check('15z3. every change goes through one place and is sent a moment later, never before the first load',
    /function _svSaveAssignments\(a\) \{[\s\S]{0,160}_svLayoutChanged\(\);/.test(S3) && !/localStorage\.setItem\(_SV_ASSIGN_KEY, JSON\.stringify\(next\)\)/.test(S3)
    && /if \(!_svLayout\.ready\) return;/.test(S3) && /setTimeout\(_svLayoutPush, 700\)/.test(S3) && /method: 'PUT'/.test(S3));
  check('15z4. read when Home opens, and when another device moves something', /_svOpen = true;[\s\S]{0,220}_svLayoutLoad\(\);/.test(S3) && /layout\(\) \{ if \(typeof global\._svLayoutLoad === 'function'\) global\._svLayoutLoad\(\); \}/.test(RT));
  check('15z5. a working copy left on this browser by another town is not sent as this town\'s', /if \(sid && owner && owner !== sid\) localStorage\.removeItem\(_SV_ASSIGN_KEY\);/.test(S3));
}

console.log('16. Phones and comfort (step 8), names, faces');
{
  const S4 = read('js/settlement-view.js'), PL = read('js/places.js'), HJ = read('js/home-scene.js'), CSS = read('css/home-scene.css'), FJ = read('js/families.js');
  const grab = (src, name) => { const i = src.indexOf('function ' + name + '('); let d = 0; for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && !--d) return src.slice(i, k + 1); } return ''; };
  const bx = {}; vm.createContext(bx); vm.runInContext(grab(S4, '_svScaleFor'), bx);
  check('16a. short screens draw the town smaller in whole steps: 1× from 600 px tall, ¾ from 420, else ½', bx._svScaleFor(810) === 1 && bx._svScaleFor(690) === 1 && bx._svScaleFor(500) === 0.75 && bx._svScaleFor(287) === 0.5);
  check('16b. the scaled world still pans to its edges and keeps the far strips in step', /_svWorldW\(\) \* _svScale - _svSeenW\(\)/.test(S4) && /scale\(' \+ _svScale \+ '\)/.test(S4) && /px \/ _svScale \* k/.test(S4) && /transform-origin: 0 0/.test(CSS));
  check('16c. Build mode: "Move to…" buttons move a building without dragging (keyboard, switch, fiddly touch); focus follows it',
    /function _svMoveHtml\(slot\)/.test(S4) && /_svMoveHtml\(slot\)/.test(S4.slice(S4.indexOf('function _openBuildPanel'))) && /b\.focus\(/.test(grab(S4, '_svMoveTo')) && /min-height: 44px/.test(CSS));
  check('16d. on touch, the build panel\'s buttons are at least 44 px; reduced motion switches the lit windows instead of fading', /pointer: coarse\) \{\s*#settlement-view \.sv-bp-build-btn/.test(CSS) && /prefers-reduced-motion: reduce\) \{\s*#settlement-view \.kwh-lit, #settlement-view \.sv-glow \{ transition: none; \}/.test(CSS));
  check('16e. a Names chip on Home toggles every nameplate (pressed while on); N does too; the profile menu\'s Show names is the same setting',
    /key: 'names'[\s\S]{0,200}on: \(\) => !!\(global\.KWHome && global\.KWHome\.namesOn\(\)\)/.test(PL) && /KWPlaces\.refreshTools\(\)/.test(grab(HJ, 'setNames')) && /e\.key !== 'n' && e\.key !== 'N'/.test(HJ));
  const fv = { console, document: { addEventListener() {}, hidden: false }, addEventListener() {}, location: { search: '' }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, Math, setTimeout() {} };
  fv.window = fv; vm.createContext(fv); vm.runInContext(read('js/villagers.js'), fv);
  check('16f. a face is a square round the head, from the foot point (the mouse: 44 px at 26, 14)', JSON.stringify(fv.KWVillagers._faceBox({ foot: { x: 49, y: 77 } })) === '{"x":26,"y":14,"w":44}');
  check('16g. no sheet data yet: no face (and no error)', fv.KWVillagers.faceHtml('Mice') === '');
  check('16h. the family tree shows each villager\'s face (smaller for a child, grey for the dead), facing the camera from their idle sheet',
    /KWVillagers\.faceHtml\(m\.species \|\| townSpecies\(\), m\.stage === 'child' \? 33 : 44/.test(FJ) && /kwf-face-gone/.test(FJ) && /\.kwf-face-gone \{ filter: grayscale\(1\)/.test(CSS) && /\.kwv-face \{[^}]*image-rendering: pixelated/.test(CSS));
}

console.log('17. Villagers\' name plates; nobody unclickable');
{
  const E = read('js/villager-engine.js'), CSS = read('css/home-scene.css');
  check('17a. each villager has a name plate (their first name) under their feet', /tag\.className = 'kwv-tag'/.test(E) && /split\(' '\)\[0\]/.test(E) && /tag\.style\.top = Math\.round\(\(sp\.foot\.y \+ 5\) \* k\)/.test(E));
  check('17b. shown with Names on (the chip, N), during the touch peek, or on hover and focus; hidden while selected',
    /#settlement-view\.kwh-names \.kwv-tag, #settlement-view\.kwh-peek \.kwv-tag/.test(CSS) && /\.kwv-cit:hover \.kwv-tag/.test(CSS) && /\.kwv-selected \.kwv-tag \{ display: none !important; \}/.test(CSS));
  check('17c. someone walking into a building (the cast changing) can still be picked: they stop and stay', /v && v\.state !== 'gone' && v\.state !== 'indoors'\) return v;/.test(E)
    && /if \(v\.state === 'leave'\) v\.state = 'idle';/.test(E) && /stepOff\(out\[Math\.floor\(S\.rand\(\) \* out\.length\)\]\)/.test(E) && /walkTo\(v, \{ x: d\.x, y: d\.y \}, d\.key\);\s*v\.stepOff = true;/.test(E));
  check('17d. someone leaving town (a quest, a death) who is picked on the way goes on after the menu closes', /if \(v\.leaveWhy === 'town' && !v\.held\) leave\(v, 'town', v\.leaveTo \|\| null\)/.test(E));
}

console.log('18. Moment markers (§3.7)');
{
  const e4 = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e4.window = e4; vm.createContext(e4); vm.runInContext(read('js/villager-engine.js'), e4);
  const C4 = e4.KWCast, E = read('js/villager-engine.js'), CSS = read('css/home-scene.css');
  const cast = [{ id: 1, out: true, age: 30 }, { id: 2, out: true, age: 64, elder: true }, { id: 3, out: true, age: 40 }, { id: 4, out: true, child: true, age: 5 }];
  const asg = ms => [...C4._assignMoments(ms, cast).entries()].map(([id, m]) => id + ':' + m.id).join(',');
  check('18a. a moment is carried by its first citizen who is out', asg([{ id: 10, subject: { citizen_ids: [9, 3, 1] } }]) === '3:10');
  check('18b. one marker per moment, one moment per villager', asg([{ id: 10, subject: { citizen_ids: [3, 1] } }, { id: 11, subject: { citizen_ids: [3] } }]) === '3:10'
    && asg([{ id: 10, subject: { citizen_ids: [3] } }, { id: 11, subject: { citizen_ids: [3, 1] } }]) === '3:10,1:11');
  check('18c. a town-wide question (the season\'s) goes to a messenger: an elder first, else the oldest grown-up', asg([{ id: 12, source: 'year', subject: { citizen_ids: [] } }]) === '2:12'
    && [...C4._assignMoments([{ id: 12, source: 'year', subject: { citizen_ids: [] } }], cast.filter(c => !c.elder)).keys()].join() === '3');
  check('18d. an outpost\'s, a village envoy\'s or a settler\'s moment has nobody in town: no marker', asg([{ id: 13, source: 'outpost', subject: { outpost_id: 5 } }, { id: 14, source: 'village', subject: { citizen_ids: [], npc_id: 2 } }]) === '');
  check('18e. moment subjects are always in the cast (pickCast puts them first)', /for \(const id of opts\.momentIds \|\| \[\]\)/.test(E) && /momentIds: momentIds\(\)/.test(E));
  check('18f. they come outdoors and stand at a clear spot near the middle of the view, facing the camera, with a bobbing "!"',
    /if \(v\.state === 'indoors'\) comeOut\(v, now\);/.test(E) && /function momentSpot\(v\)/.test(E) && /v\.state = 'waiting'; v\.dir = 's';/.test(E)
    && /\.kwv-mark \{/.test(CSS) && /@keyframes kwv-mark-bob/.test(CSS) && /prefers-reduced-motion: reduce\) \{ #settlement-view \.kwv-mark \{ animation: none; \}/.test(CSS));
  const blocks = [{ l: 900, r: 1300, t: 300, b: 750 }, { l: 1400, r: 1800, t: 300, b: 750 }];   // two front-row buildings, feet at 750
  const sp1 = C4._clearSpot(1100, { w: 2600, h: 800, blocks }), sp2 = C4._clearSpot(1100, { w: 2600, h: 800, blocks, taken: [sp1] });
  check('18j. the spot is clear: never behind a building that stands in front, near the middle of the view', sp1.y === 0.74 * 800 && !(sp1.x + 24 > 900 && sp1.x - 24 < 1300) && Math.abs(sp1.x - 1100) < 300);
  check('18k. a second one waiting stands apart from the first', Math.abs(sp2.x - sp1.x) >= 60);
  check('18l. with the lane blocked all along, the open meadow at the front', C4._clearSpot(1300, { w: 2600, h: 800, blocks: [{ l: 0, r: 2600, t: 300, b: 750 }] }).y === 0.965 * 800);
  check('18g. clicking them opens the moment in the dialogue box instead of the radial menu', /if \(v\.moment && global\.KWMoments && global\.KWMoments\.open\) \{[\s\S]{0,120}global\.KWMoments\.open\(v\.moment\.id\);\s*return;/.test(E));
  check('18h. the marker follows the moment: answered, it goes and they walk on; checked every second', /S\.markT = 0; markMoments\(\);/.test(E) && /if \(el\) el\.remove\(\);/.test(E));
  check('18i. their label says so, for screen readers', /' has something to ask: '/.test(E));
}

console.log('19. Villagers never stack (seeded)');
{
  const e5 = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e5.window = e5; vm.createContext(e5); vm.runInContext(read('js/villager-engine.js'), e5);
  const C5 = e5.KWCast, E = read('js/villager-engine.js');
  const minD = (p, pts) => Math.min(...pts.map(o => Math.hypot(o.x - p.x, o.y - p.y)));
  // (a) Stopping points: many villagers choosing spots near the same place, one after another.
  let okA = true;
  for (let seed = 1; seed <= 40; seed++) {
    const rnd = C5._seeded(seed), taken = [];
    for (let i = 0; i < 12; i++) {
      const want = { x: 500 + (rnd() - 0.5) * 60, y: 400 + (rnd() - 0.5) * 40 };   // all aiming at one small patch
      const p = C5._spreadPoint(want, taken);
      if (taken.length && minD(p, taken) < 30) okA = false;
      taken.push(p);
    }
  }
  check('19a. a villager never chooses a stopping point within 30 px of another\'s position or target (40 seeds × 12 villagers on one patch)', okA && C5.APART === 30);
  const near = C5._spreadPoint({ x: 500, y: 400 }, [{ x: 505, y: 400 }]);
  check('19a2. the free point is nearby, not across the town', Math.hypot(near.x - 500, near.y - 400) <= 60);
  check('19a3. only allowed ground is chosen', C5._spreadPoint({ x: 0, y: 0 }, [{ x: 0, y: 0 }], { ok: q => q.y >= 0 }).y >= 0);
  // (b) Chatting: side by side 40 px apart, one line, facing; clear of others; a third never joins.
  const [pa, pb] = C5._chatSpots({ x: 300, y: 500 }, { x: 420, y: 520 }, [{ x: 360, y: 510 }]);
  check('19b. two chatting stand side by side about 40 px apart on one line, not overlapping', Math.abs(Math.hypot(pa.x - pb.x, pa.y - pb.y) - 40) < 0.01 && pa.y === pb.y && pa.x < pb.x && C5.CHAT_GAP === 40);
  check('19b2. their meeting point keeps clear of anyone else there', minD(pa, [{ x: 360, y: 510 }]) >= 30 && minD(pb, [{ x: 360, y: 510 }]) >= 30);
  const pairs = C5._chatPairs([{ id: 1, x: 0, y: 0, free: false }, { id: 2, x: 30, y: 0, free: false }, { id: 3, x: 15, y: 10, free: true }], 1e6, {});
  check('19b3. a third never joins a pair (those chatting are not free)', pairs.length === 0);
  // (c) Doors: those waiting fan out.
  let okC = true;
  for (let seed = 1; seed <= 20; seed++) {
    const rnd = C5._seeded(seed), door = { x: 800 + rnd() * 100, y: 450 }, waiting = [];
    for (let i = 0; i < 8; i++) { const p = C5._doorSpot(door, waiting); if (waiting.length && minD(p, waiting) < 30) okC = false; waiting.push(p); }
  }
  check('19c. around a door, waiting villagers fan out instead of queueing on one pixel (20 seeds × 8 at one door)', okC);
  check('19c2. the first one stands on the doorstep', JSON.stringify(C5._doorSpot({ x: 100, y: 100 }, [])) === '{"x":100,"y":106}');
  check('19d. the engine uses them: errands spread or fan out; chats use the side-by-side spots; a child follows beyond 30 px',
    /doorSpot\(g, others\) : spreadPoint\(g, others, \{ ok: onMeadow \}\)/.test(E) && /chatSpots\(a, b, othersOf\(a, b\)\)/.test(E) && /function followPoint\(parent, behind = 34\)/.test(E));
}

// ── 20. The ground: paths and props (js/home-ground.js; polish pass item 4) ──
console.log('20. The ground: paths between the doors, and props');
{
  const g = { console, Math, document: null }; g.window = g; vm.createContext(g);
  vm.runInContext(read('js/home-ground.js'), g);
  const G = g.KWGround, GJ = read('js/home-ground.js'), E = read('js/villager-engine.js'), CSS = read('css/home-scene.css');
  const H = 800, doors = [{ x: 300, y: 450 }, { x: 760, y: 452 }, { x: 1240, y: 448 }, { x: 520, y: 740 }, { x: 1000, y: 742 }], exits = [{ x: 2520, y: 744 }];
  const segs = G.planPaths({ doors, exits, h: H });
  const lanes = segs.filter(q => q.kind === 'lane'), joins = segs.filter(q => q.kind === 'join');
  const laneAt = y => lanes.find(l => Math.abs(l.y1 - y) < 1);
  check('20a. every door has a path down to its row\'s lane, just below it',
    doors.every(d => segs.some(q => q.kind === 'door' && q.x1 === d.x && q.y1 === d.y && laneAt(q.y2) && q.y2 - d.y <= G.LANE_DROP + 4)) && lanes.length === 2);
  check('20b. each lane runs from its first door to its last; the lanes are joined; the signpost is on the nearest lane',
    lanes[0].x1 <= 300 && lanes[0].x2 >= 1240 && joins.length === 1 && joins[0].y1 === lanes[0].y1 && joins[0].y2 === lanes[1].y1
    && segs.some(q => q.kind === 'exit' && q.x1 === 2520 && q.y2 === 744) && lanes[1].x2 >= 2520);
  check('20c. no doors, no paths; a band about 28 px wide with a soft edge, under everything (z -1), redrawn when the doors move',
    G.planPaths({ doors: [], exits, h: H }).length === 0 && G.PATH_W === 28 && /\.kwg-paths \{[^}]*z-index: -1;/.test(CSS) && /kwg-edge/.test(CSS)
    && /G\.sync\(\{ layer: S\.layer/.test(E) && /if \(was && was\.key === key/.test(GJ) && /KWCast\.resurvey\(\)/.test(read('js/settlement-view.js')));
  const B = 'x.webp', man = { props: {
    tree: { kind: 'tree', file: B, w: 70, h: 80, foot: [35, 78] }, bush: { kind: 'bush', file: B, w: 40, h: 30 }, flower: { kind: 'flower', file: B, w: 16, h: 14 },
    tuft: { kind: 'tuft', file: B, w: 14, h: 10 }, rock: { kind: 'rock', file: B, w: 24, h: 18 }, well: { kind: 'well', file: B, w: 60, h: 60 },
    bench: { kind: 'bench', file: B, w: 46, h: 30 }, pond: { kind: 'pond', file: B, w: 120, h: 50 }, lantern: { kind: 'lantern', file: B, lit: 'l.webp', w: 24, h: 60 },
    fence: { kind: 'fence', file: B, w: 50, h: 24 }, junk: { kind: 'spaceship', file: B, w: 9, h: 9 } } };
  const plots = [300, 760, 1240, 1700, 2150].map(x => ({ x, y: 448 })).concat([520, 1000, 1480, 1960].map(x => ({ x, y: 740 })));
  const blocks = [{ l: 200, r: 400, t: 260, b: 450 }];
  const run = seed => G.scatter({ manifest: man, seed, w: 2600, h: H, area: 'town', segs, plots, blocks });
  let clean = true, n = 0, kinds = {};
  for (let seed = 1; seed <= 12; seed++) run(seed).forEach(p => {
    n++; kinds[p.kind] = (kinds[p.kind] || 0) + 1;
    const b = G.base(p);
    const bad = [[b.l, b.b], [b.r, b.b], [p.x, b.b]].some(([x, y]) => G.onPath(segs, x, y))
      || plots.some(q => { const o = G.plotBox(q); return b.l < o.r && b.r > o.l && b.t < o.b && b.b > o.t; })
      || blocks.some(o => b.l < o.r && b.r > o.l && b.t < o.b && b.b > o.t) || b.t < H * 0.25;
    if (bad) clean = false;
  });
  check('20d. props are never on a path, a plot or a building, and never in the sky (12 seeds)', clean && n > 300);
  check('20e. every kind gets placed; an unknown kind is ignored', ['tree', 'bush', 'flower', 'tuft', 'rock', 'well', 'bench', 'pond', 'lantern', 'fence'].every(k => kinds[k] > 0) && !kinds.spaceship);
  const a1 = JSON.stringify(run(7)), a2 = JSON.stringify(run(7)), a3 = JSON.stringify(run(8));
  check('20f. the scatter comes from a seed fixed per town: the same town looks the same every visit, another town differs',
    a1 === a2 && a1 !== a3 && /function townSeed\(area\)/.test(GJ) && G.hash('a|town') !== G.hash('b|town'));
  const r7 = run(7);
  const trees = r7.filter(p => p.kind === 'tree'), meadow = r7.filter(p => p.kind === 'flower' || p.kind === 'tuft');
  check('20g. trees keep to the tree line and the edges; flowers and tufts spread thinly across the meadow',
    trees.every(p => (p.y >= H * 0.25 && p.y <= H * 0.32) || p.x < 2600 * 0.04 || p.x > 2600 * 0.96)
    && meadow.length > 20 && meadow.length < 70 && Math.max(...meadow.map(p => p.x)) - Math.min(...meadow.map(p => p.x)) > 1500);
  const sp = G.spotsOf(r7), bl = G.blocksOf(r7);
  check('20h. the well, benches and pond become named spots; trees, the well and the pond are places villagers don\'t stop',
    sp.some(q => q.id === 'well') && sp.some(q => q.id === 'pond') && sp.some(q => /^bench/.test(q.id)) && bl.length === r7.filter(p => ['tree', 'well', 'pond'].includes(p.kind)).length
    && /\.concat\(S\.propSpots \|\| \[\]\)/.test(E) && /const offLimits = q => \(S\.propBlocks/.test(E) && /S\.blocks\.push\(\.\.\.S\.propBlocks\)/.test(E));
  check('20i. no well outside the town', !G.scatter({ manifest: man, seed: 7, w: 2600, h: H, area: 'outskirts', segs, plots, blocks }).some(p => p.kind === 'well'));
  check('20j. lantern posts have a lit image that follows the evening and night like the buildings\' (and glows)',
    r7.filter(p => p.kind === 'lantern').every(p => p.lit === 'l.webp') && /class="kwh-img kwh-lit"/.test(GJ) && /kwg-prop/.test(GJ));
  check('20k. depth-sorted with buildings and villagers (z from the foot), and never clickable',
    /z-index:\$\{depth\(p\.y, h\)\}/.test(GJ) && /\.kwg-prop \{[^}]*pointer-events: none;/.test(CSS));
  const pm = JSON.parse(read('assets/images/scene_v2/props/manifest.json'));
  check('20l. the layer ships empty: no props, no placeholders, until the art arrives',
    pm.scale === 2 && Object.keys(pm.props).length === 0 && G.scatter({ manifest: pm, seed: 1, segs, plots }).length === 0 && G.scatter({ manifest: null }).length === 0
    && /home-ground\.js\?v=/.test(read('index.html')));
}

// ── 21. Music: the loading screen and Home (js/music.js) ──
console.log('21. Music: the loading screen and Home');
{
  const g = { console, Math, setTimeout() { return 1; }, setInterval() { return 1; }, navigator: {} }; g.window = g; vm.createContext(g);
  vm.runInContext(read('js/music.js'), g);
  const MU = g.KWMusic, MJ = read('js/music.js'), MN = read('js/main.js'), AU = read('js/audio.js'), IX = read('index.html');
  check('21a. the files: loading.mp3, home_day.mp3 and home_night.mp3 in assets/audio/music/',
    MU.FILES.loading === '/assets/audio/music/loading.mp3' && MU.FILES.day === '/assets/audio/music/home_day.mp3' && MU.FILES.night === '/assets/audio/music/home_night.mp3');
  const tg = o => JSON.stringify(MU.targets(o));
  check('21b. loading music on the loading screen; Home\'s day or night track on Home; nothing of ours while other music plays or elsewhere',
    tg({ scene: 'loading', homeTrack: 'day' }) === '{"loading":1,"day":0,"night":0}' && tg({ scene: 'home', homeTrack: 'night' }) === '{"loading":0,"day":0,"night":1}'
    && tg({ scene: 'home', homeTrack: 'day', others: true }) === '{"loading":0,"day":0,"night":0}' && tg({ scene: null, homeTrack: 'day' }) === '{"loading":0,"day":0,"night":0}');
  check('21c. Start playing fades the loading music out over 1.5 s while Home\'s fades in over 2 s; day and night cross-fade',
    MU.FADE.out === 1500 && MU.FADE.in === 2000 && MU.FADE.xfade > 0 && /KWMusic\.startPlaying\(\)/.test(MN) && /KWMusic\.loading\(\)/.test(MN) && /KWMusic\.loadingDone\(\)/.test(MN)
    && /attributeFilter: \['data-phase'\]/.test(MJ));
  check('21d. a missing night track falls back to the day one; a missing file stays quiet',
    /return night && !\(T\.night && T\.night\.dead\) \? 'night' : 'day';/.test(MJ) && /a\.addEventListener\('error', \(\) => \{\s*t\.dead = true;/.test(MJ));
  check('21e. blocked until a press: silent, no error, and the first press or key starts it; paused while the tab is hidden; follows the music volume',
    /if \(t\.blocked && !S\.gestured\) \{ t\.gain = 0; continue; \}/.test(MJ) && /doc\.addEventListener\('pointerdown', gesture, true\)/.test(MJ)
    && /const audible = t\.gain > 0 && !hidden\(\);/.test(MJ) && /a\.volume = Math\.max\(0, Math\.min\(1, vol \* t\.gain\)\)/.test(MJ) && /'kw-music-volume', kick/.test(MJ));
  check('21f. Home\'s music fades out when Home closes or other music plays; the ambient beds sit low under it; never on top of welcome.mp3',
    /addEventListener\('kw:home', e => \{ if \(e\.detail && e\.detail\.open\) scene\('home'\); else if \(S\.scene === 'home'\) scene\(null\); \}\)/.test(MJ)
    && /global\.KWMusic && global\.KWMusic\.playing\(\)\) \? AMB_DUCK : 1/.test(AU) && /otherMusic: _otherMusicPlaying/.test(AU)
    && /if \(S\.scene === 'loading'\) pauseWelcome\(\);/.test(MJ) && /bg && !bg\.paused/.test(MJ) && /\/js\/music\.js\?v=/.test(IX));
}

// ── 22. A building's radial menu (js/building-menu.js) ──
console.log('22. A building\'s radial menu');
{
  const g = { console, Math, Date, setTimeout, document: null }; g.window = g; vm.createContext(g);
  vm.runInContext(read('js/building-menu.js'), g);
  const BM = g.KWBuildingMenu, BJ = read('js/building-menu.js'), CSS = read('css/home-scene.css'), E = read('js/villager-engine.js'), PL = read('js/places.js'), S = read('js/settlement-view.js');
  const keys = o => BM.items(o).map(i => i.key).join();
  check('22a. Enter first (and largest), then Minimise, Upgrade, Demolish and Who\'s here; what doesn\'t apply is left out',
    keys({ enter: 1, upgrade: 1, demolish: 1 }) === 'enter,min,upgrade,demolish,who' && keys({ enter: 1, demolish: 1 }) === 'enter,min,demolish,who'
    && keys({ enter: 1 }) === 'enter,min,who' && BM.items({ enter: 1 })[0].big === true && /\.kwv-rb\.kwb-enter \{ width: 62px; height: 62px;/.test(CSS));
  check('22b. at the top level no Upgrade; the Neighbourhood has neither Upgrade nor Demolish; Build mode keeps placing and moving',
    /upgrade: o\.currentLevel < o\.maxLevel && !o\.site \? function/.test(S) && /KWBuildingMenu\.click\(this, \{ key: 'neighbourhood', label: 'Neighbourhood', enter: function\(\) \{ _svOpenBuilding\('neighbourhood'\); \} \}, ev\)/.test(S)
    && /_svBuildMode \|\| occupant\.site \? ''   \/\/ Build mode places and moves/.test(S) && !/sv-bp-demolish-btn" onclick/.test(S));
  const r = BM.ring(4, 100);
  check('22c. the others sit evenly round Enter, the first straight above', r.length === 4 && r[0].x === 0 && r[0].y === -100 && r[2].y === 100);
  check('22d. a double click, or Enter twice, goes straight in; a keyboard opening focuses Enter',
    BM.DOUBLE_MS >= 300 && BM.DOUBLE_MS <= 600 && /if \(now - M\.at < DOUBLE_MS\) \{ go\('enter'\); return; \}/.test(BJ) && /open\(slot, o, !!\(e && e\.detail === 0\)\)/.test(BJ) && /querySelector\('\.kwb-enter'\); if \(first\) first\.focus\(\)/.test(BJ));
  check('22e. Minimise: see-through (30 %) and click-through, the nameplate stays and restores it; the sound both ways; until the player leaves Home',
    /\.sv-slot\.kwb-min, #settlement-view \.sv-slot\.kwb-min \.kwh-btn \{ pointer-events: none; \}/.test(CSS) && /\.kwb-min \.kwh-art, #settlement-view \.sv-slot\.kwb-min \.kwh-bubble-host \{ opacity: 0\.3;/.test(CSS)
    && /\.kwb-min \.kwh-plate \{ opacity: 1; pointer-events: auto;/.test(CSS) && /if \(minimised\.has\(o\.key\)\) \{ restore\(o\.key\); return; \}/.test(BJ)
    && BM.SOUND.min === 'ui/minimize.wav' && /minimised\.clear\(\)/.test(BJ) && /lit\.closest\('\.kwb-min'\)/.test(read('js/home-scene.js')));
  check('22f. Who\'s here lists the villagers the scene has inside (and, since step 29, the rest of the shift); a name calls them to the door with their menu (since step 32 they go back in after)',
    /const inn = \[\.\.\.S\.vs\.values\(\)\]\.filter\(v => v\.state === 'indoors' && v\.inside === key\)/.test(E) && /inside: key => hereAt\(key\)/.test(E) && /callOut: id => \{ const v = S\.vs\.get\(Number\(id\)\); return callToDoor\(id, v && v\.inside, false\); \}/.test(E)
    && /C\.callOut\(id\)/.test(BJ) && /Nobody here right now\./.test(BJ));
  const wp = BM._whoPlace;
  check('22f2. a long Who\'s here list never runs off the scene: below the ring if it fits, else the side with more room, capped to that room and scrolling inside',
    JSON.stringify(wp({ cy: 400, off: 142, top: 60, bottom: 800, want: 200 })) === '{"top":542,"max":258}'
    && JSON.stringify(wp({ cy: 600, off: 142, top: 60, bottom: 800, want: 200 })) === '{"top":258,"max":398}'
    && (() => { const r = wp({ cy: 380, off: 142, top: 60, bottom: 800, want: 520 }); return r.top === 522 && r.max === 278; })()
    && (() => { const r = wp({ cy: 620, off: 142, top: 60, bottom: 800, want: 520 }); return r.top === 60 && r.max === 418 && r.top + r.max <= 620 - 142; })()
    && /\.kwb-who \{ overflow-y: auto;/.test(CSS) && /box\.style\.maxHeight = place\.max \+ 'px';/.test(BJ));
  check('22g. one menu at a time; a See through toggle beside Names does every building; a signpost keeps its single click',
    /global\.KWBuildingMenu\.close\(false, true\);   \/\/ one menu at a time/.test(E) && /C\.deselect\(\)/.test(BJ) && /key: 'seethrough'/.test(PL)
    && /if \(p\.kind === 'signpost' \|\| !window\.KWBuildingMenu\) return KWHome\.openProp\(p\.id\);/.test(S) && /\/js\/building-menu\.js\?v=/.test(read('index.html')));
}

// ── 23. Villagers keep a working day (seeded; js/villager-engine.js) ──
console.log('23. Villagers keep a working day (seeded)');
{
  const e6 = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e6.window = e6; vm.createContext(e6); vm.runInContext(read('js/villager-engine.js'), e6);
  const C6 = e6.KWCast, E = read('js/villager-engine.js');
  // (a) Inside for most of the working day; breaks of about a quarter, two or three, apart.
  let okA = true, shares = [];
  for (let id = 1; id <= 60; id++) for (let day = 20400; day < 20403; day++) {
    const rt = C6._routine(id, day);
    let on = 0, n = 0;
    for (let h = rt.start; h < rt.end; h += 0.05) { n++; if (C6._atWork(rt, h)) on++; }
    shares.push(on / n);
    const br = rt.breaks;
    if (br.length < 2 || br.length > 3 || rt.start < 10 || rt.start > 11 || rt.end < 22.4 || rt.end > 23) okA = false;
    for (let i = 0; i < br.length; i++) { if (br[i][0] < rt.start || br[i][1] > rt.end || br[i][1] <= br[i][0]) okA = false; if (i && br[i][0] < br[i - 1][1]) okA = false; }
  }
  check('23a. a worker is inside for most of the working day: breaks take about a quarter (60 villagers × 3 days)',
    okA && Math.min(...shares) >= 0.65 && Math.max(...shares) <= 0.82 && JSON.stringify(C6._routine(7, 20400)) === JSON.stringify(C6._routine(7, 20400)) && JSON.stringify(C6._routine(7, 20400)) !== JSON.stringify(C6._routine(7, 20401)));
  // (b) Staggered: at no hour of the working day are most workers on a break at once.
  let worst = 0;
  for (let h = 11.5; h < 22.3; h += 0.25) {
    let off = 0;
    for (let id = 1; id <= 40; id++) { const rt = C6._routine(id, 20400); if (h >= rt.start && h < rt.end && !C6._atWork(rt, h)) off++; }
    worst = Math.max(worst, off / 40);
  }
  const firsts = Array.from({ length: 40 }, (_, i) => C6._routine(i + 1, 20400).breaks[0][0]);
  check('23b. breaks are staggered: never more than half of 40 workers on a break at once; their first breaks spread over more than two hours',
    worst <= 0.5 && Math.max(...firsts) - Math.min(...firsts) > 2);
  // (c) The minimum outside.
  const vs = (inside, workers) => Array.from({ length: 6 }, (_, i) => ({ id: i + 1, inside: i < inside, worker: i < workers, since: 10 - i }));
  check('23c. by day at least 4 out on desktop and 3 on a phone whenever that many are present: visitors (children, elders, the idle) come out first, then the worker inside longest',
    C6.MIN_OUT.desktop === 4 && C6.MIN_OUT.phone === 3
    && C6._callOut(vs(6, 6), 4).length === 4 && C6._callOut(vs(6, 3), 4).slice(0, 3).join() === '6,5,4' && C6._callOut(vs(2, 2), 4).length === 0
    && C6._callOut(vs(4, 4), 3).length === 1 && C6._callOut(vs(3, 3).slice(0, 3), 4).length === 0
    && /if \(workKey\(v\) && v\.inside === workKey\(v\)\) v\.breakUntil = now \+ 240000/.test(E) && /outsideCount\(\) <= minOut\(\)/.test(E));
  // (d) The tavern in the evening against midday: a small seeded simulation of 8 villagers for two hours.
  const doors = ['tavern', 'smithy', 'market', 'library', 'granary'].map((k, i) => ({ key: k, x: i * 100, y: 0 }));
  const occupancy = phase => {
    const rand = C6._seeded(phase === 'dusk' ? 11 : 12); let total = 0, samples = 0;
    const vsim = Array.from({ length: 8 }, () => ({ until: 0, inside: null }));
    for (let t = 0; t < 7200000; t += 5000) {
      for (const v of vsim) if (t >= v.until) {
        if (v.inside) { v.inside = null; v.until = t + 15000; continue; }   // out, a walk and a pause
        const g = C6._chooseErrand({ phase, work: null, tavern: doors[0], home: { key: 'neighbourhood', x: 0, y: 0 }, doors, spots: [], ground: () => ({ x: 0, y: 0 }), owl: false }, rand);
        if (g.kind === 'door') { v.inside = g.key; v.until = t + 15000 + C6._stayMs(g.key, phase, rand); } else v.until = t + 15000 + 6500;
      }
      total += vsim.filter(v => v.inside === 'tavern').length; samples++;
    }
    return total / samples;
  };
  const eve = occupancy('dusk'), mid = occupancy('day');
  check('23d. the tavern holds more villagers in the evening than at midday (and an evening there is a long one)', eve > mid * 3 && eve > 1.5 && C6._stayMs('tavern', 'dusk', () => 0) >= 90000);
  const owls = C6._nightOwls([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  let home = 0;
  for (let id = 1; id <= 10; id++) { const g = C6._chooseErrand({ phase: 'night', work: null, tavern: doors[0], home: { key: 'neighbourhood', x: 0, y: 0 }, doors, spots: [], ground: () => ({ x: 0, y: 0 }), owl: owls.has(id) }, C6._seeded(id)); if (g.kind === 'door' && g.key === 'neighbourhood') home++; }
  check('23e. night sends most home; a few stay out', home === 7 && owls.size === 3);
  check('23f. Who\'s here is the engine\'s own list of who is inside; workers on shift start inside on opening; nobody appears or vanishes in the open; outskirts workers keep their day there',
    /inside: key => hereAt\(key\)/.test(E) && /if \(first && wd && working\(v, now\)\) \{ v\.x = wd\.x; v\.y = wd\.y; goIndoors\(v, now, wk\); \}/.test(E)
    && /if \(working\(v, now\)\) \{\s+const d = doorOf\(workKey\(v\)\);[\s\S]{0,260}walkTo\(v, doorSpot\(d, othersOf\(v\)\), d\.key\);\s+return;\s+\}/.test(E) && /const b = ROLE_BUILDING\[c\.role\];\s*return \(b && builtArea\(b\)\) \|\| 'town';/.test(E));
  check('23g. it stays cosmetic: the engine sends nothing to the server', !/apiFetch|fetch\(/.test(E));
}

// ── 24. The Neighbourhood scene (js/neighbourhood.js; HOME_SCENE.md Part C, step 11) ──
console.log('24. The Neighbourhood scene');
{
  const g = { console, Math, Date, Map, Set, Promise, setTimeout, document: null }; g.window = g; vm.createContext(g);
  vm.runInContext(read('js/neighbourhood.js'), g);
  const KD = g.KWHood, NJ = read('js/neighbourhood.js'), E = read('js/villager-engine.js'), S = read('js/settlement-view.js'), CSS = read('css/home-scene.css'), IX = read('index.html'), PL = read('js/places.js');
  const camp = [7, 8, 9, 10, 25, 26], city = Array.from({ length: 36 }, (_, i) => i);
  const lc = KD.layout(camp), lz = KD.layout(city);
  check('24a. two rows: the back row, and the front row half a plot along; feet at 58 % and 92 % of the height',
    lc.at(8).y === 58 && lc.at(26).y === 92 && Math.abs((lc.at(26).x - lc.at(8).x) - KD.PITCH / 2) < 0.01 && Math.abs((lc.at(9).x - lc.at(8).x) - KD.PITCH) < 0.01);
  check('24b. the world is only as wide as the plots in use: a camp is a short street (never narrower than the view), a city the whole length',
    lc.w === KD.MIN_W && lz.w > 4500 && lz.w < 5200 && lc.at(7).x > KD.MARGIN && lc.at(10).x < lc.w - KD.MARGIN && lz.at(0).x >= KD.MARGIN && lz.at(35).x <= lz.w - KD.MARGIN / 2);
  const xs = city.map(p => lz.at(p)), apart = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) * 7);   // 1 % of 700 px
  let close = Infinity; for (let i = 0; i < 36; i++) for (let j = i + 1; j < 36; j++) close = Math.min(close, apart(xs[i], xs[j]));
  check('24c. no two plots stand closer than a house is wide, so no house covers another', close >= 215 && KD.PITCH >= 225);
  check('24d. the plots drawn are the tier\'s open ones and every house\'s (a town over its number keeps its homes)',
    KD.plotsInUse({ open: [8, 9], houses: [{ plot: 9 }, { plot: 30 }] }).sort((a, b) => a - b).join() === '8,9,30');
  check('24e. a house is an ordinary scene button: the engine reads its door from its style\'s art, paths and the night glow follow',
    /data-kwh="house-\$\{h\.id\}" data-kwh-art="house_\$\{esc\(h\.style\)\}"/.test(NJ) && /KWHome\.art\(btn\.getAttribute\('data-kwh-art'\) \|\| key\)/.test(E) && /KWCast\.resurvey\(\)/.test(NJ)
    && /id="sv-layer-fg-neighbourhood"/.test(S) && /\/js\/neighbourhood\.js\?v=/.test(IX));
  check('24f. an empty house is dark at night; free plots show only in Build mode, as staked ground',
    /\$\{empty \? ' kwh-dark' : ''\}/.test(NJ) && /if \(!h && \(!bm \|\| !n\.open\.includes\(plot\)\)\) continue;/.test(NJ) && /\.kwn-stake \{/.test(CSS));
  check('24g. a house has the building menu: Enter opens its window, Demolish pulls that house down (asking first); no Upgrade',
    /KWBuildingMenu\.click\(slot, \{ key: 'house-' \+ h\.id, label: h\.display, enter: \(\) => openHouse\(h\.id\), demolish: \(\) => demolish\(h\.id\) \}, e\)/.test(NJ)
    && /KWDialog\.confirm\(\{ title: `Pull down \$\{h\.display\}\?`, danger: true/.test(NJ) && /post\(`\/houses\/\$\{id\}\/demolish`\)/.test(NJ));
  check('24h. the house\'s window: who lives there (each one opens their profile), move in and out, rename, change its look (looks only)',
    /id: 'house', icon: 'home', size: 'S'/.test(NJ) && /who\(el\) \{ call\('openCitizenProfile'/.test(NJ) && /housing\('\/unassign'/.test(NJ) && /housing\('\/assign'/.test(NJ)
    && /'\/api\/housing\/' \+ houseId \+ '\/name'/.test(NJ) && /post\(`\/houses\/\$\{w\.state\.id\}\/style`/.test(NJ) && /Looks only: every home holds four\./.test(NJ));
  check('24i. Build mode: a free plot builds a home in a chosen style; a house is picked up and put on a plot or swapped with another, or pulled down',
    /post\(`\/\$\{n\.id\}\/houses`, \{ plot, style: S\.style \|\| 'thatch' \}\)/.test(NJ) && /if \(S\.picked && \(!h \|\| h\.id !== S\.picked\)\) return void moveTo\(plot\);/.test(NJ)
    && /post\(`\/houses\/\$\{id\}\/move`, \{ plot, neighbourhood_id: S\.hoodId \}\)/.test(NJ) && /KWHood\.buildModeChanged\(\)/.test(S) && /\.kwn-picked \.kwh-art/.test(CSS));
  check('24j. the cast is who is at home there (their house in the quarter on screen, and anyone with no bed); those at work or out in Town are away, leaving and coming home by the signpost; home is their own door',
    /const areaFor = c => \{ const a = placeOf\(c\); return a === HOOD && inHood\(\) && !livesHere\(c\) \? null : a; \};/.test(E)
    && /if \(inHood\(\)\) return v\.c\.house_id != null \? doorOf\('house-' \+ v\.c\.house_id\) : null;/.test(E) && /\(inHood\(\) && \(\(why === 'rotate' && homeDoor\(v\)\) \|\| S\.exits\[0\]\)\)/.test(E)
    && /return c\.house_id == null \? true : n\.houses\.some\(h => h\.id === Number\(c\.house_id\)\);/.test(NJ) && /\(outAtWork\(c\) \? 'w' : ''\)/.test(E));
  check('24k. Who\'s here in a house: at home, or visiting',
    /if \(key\.indexOf\('house-'\) === 0\) return key === 'house-' \+ v\.c\.house_id \? 'at home' : 'visiting';/.test(E));
  check('24l. ways in and out: the Neighbourhood\'s door in Town (in Build mode, straight to building homes), a signpost and a "To town" chip back; the old housing windows are gone',
    /neighbourhood: \{ opens: 'Walk to the homes',\s+run: \(\) => \(global\.KWHood \? global\.KWHood\.open\(\) : null\) \}/.test(read('js/home-scene.js')) && /KWHood\.open\(\{ build: true \}\)/.test(S)
    && /id: 'signpost-hood', kind: 'signpost', area: 'neighbourhood'/.test(read('js/home-scene.js')) && /key: 'totown'/.test(PL)
    && !fs.existsSync(path.join(ROOT, 'js/housing.js')) && !/housing-modal/.test(IX) && !/sv-housing-modal/.test(S) && /global\.openHousingModal = \(\) => open\(\);/.test(NJ));
  check('24m. each area has its own width; the pan, the track and the far strips follow the area showing',
    /var SV_AREA_W = \{ town: SV_WORLD_W, outskirts: SV_WORLD_W, neighbourhood: SV_WORLD_W \};/.test(S) && /world\.style\.width = _svWorldW\(\) \+ 'px';/.test(S) && /typeof where === 'number'/.test(S));
  check('24n. on phones the moment cards step aside in Build mode (they covered the build panel and took its taps)',
    /classList\.toggle\('sv-build-on', _svBuildMode\)/.test(S) && !/body\.classList\.toggle\('sv-building'/.test(S) && /body\.kw-shell\.sv-build-on #kw-moments \{ display: none; \}/.test(read('css/mobile-shell.css'))
    && /body\.kw-shell #settlement-view \.sv-build-panel \{ position: fixed; \}/.test(read('css/mobile-shell.css')));
}

// ── 25. Art added 2026-11-17: night images, the Jeweller, the Neighbourhood's door, the village green ──
console.log('25. More building art');
{
  const man = JSON.parse(read('assets/images/scene_v2/buildings/manifest.v2.json'));
  check('25a. every town building with windows has a night image now, bar the Workshop; the burrow has its own daytime drawing',
    ['tavern', 'library', 'market', 'smithy', 'guild_hall', 'jeweller', 'neighbourhood', 'house_thatch', 'house_timber', 'house_stone', 'house_burrow'].every(k => man[k] && man[k].lit === k + '_lit.webp')
    && man.house_burrow.file === 'house_burrow.webp' && !man.workshop.lit);
  check('25b. the Neighbourhood\'s door in Town is its own drawing (the cluster of house drawings was a stand-in), with its arch as the door',
    KH.art('neighbourhood', man) && !KH.art('neighbourhood', man).cluster && man.neighbourhood.door[0] > 150 && man.neighbourhood.door[0] < 260);
  const hp = KH.propArt('green', 170, false, man), sv = KH.propArt('green', 170, false, {});
  check('25c. a prop with a drawing uses it (the village green: flat, no shadow); one without keeps its placeholder',
    /village_green\.webp/.test(hp) && /class="kwh-art kwh-flat kwh-prop-img/.test(hp) && /<svg class="kwh-prop-art"/.test(sv) && /\.kwh-art\.kwh-flat::before \{ display: none; \}/.test(read('css/home-scene.css'))
    && /KWHome\.propArt\(p\.kind, size, p\.flip\)/.test(read('js/settlement-view.js')));
  check('25d. the conversion is a script: scripts/pack_buildings.py (four kinds of background, night sized to day)',
    fs.existsSync(path.join(ROOT, 'scripts/pack_buildings.py')) && /checkerboard/.test(read('scripts/pack_buildings.py')) && /def match_holes/.test(read('scripts/pack_buildings.py')));
}

console.log('26z. The scene can read the town');
{
  const M = read('js/main.js');
  // A top-level `let` is not on window; modules that read window.gameData got undefined.
  const w2 = {}; w2.window = w2; vm.createContext(w2);
  vm.runInContext("let gameData = null;\n" + M.match(/try \{ Object\.defineProperty\(window, 'gameData'[^\n]*/)[0] + "\nfunction load(v) { gameData = v; }", w2);
  vm.runInContext("load({ settlement: { tier: 'city' } })", w2);
  check('26z1. window.gameData is the town the game loaded (the scene\'s tier, famine and festival come from it)', w2.gameData && w2.gameData.settlement.tier === 'city');
  vm.runInContext("window.gameData = { settlement: { tier: 'town' } }", w2);
  check('26z2. and setting it there changes the same value', vm.runInContext('gameData.settlement.tier', w2) === 'town');
}

console.log('27. Mood (§3.8)');
{
  const E = read('js/villager-engine.js'), CSS = read('css/home-scene.css');
  const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e.window = e; vm.createContext(e); vm.runInContext(E, e);
  const C = e.KWCast;
  const cits = [{ id: 1, life: { happiness: 80 }, house_id: 3 }, { id: 2, life: { happiness: 30 }, house_id: 3 }, { id: 3, life: { happiness: 90 }, house_id: null },
    { id: 4, stage: 'child', life: { happiness: 10 }, house_id: null }, { id: 5, house_id: 3 }, { id: 6, life_stage: 'deceased', life: { happiness: 0 }, house_id: 3 }];
  const town = C._townMood(cits, { famine: { state: 'ok' } });
  check('27a. the town\'s happiness is its living grown-ups\' average', town.happy === 67 && town.hungry === 'ok' && town.festival === false);
  check('27b. happy at 70 and up, low under 40, plain between; a villager\'s own happiness where they have it, the town\'s otherwise',
    C._moodOf(cits[0], town) === 'happy' && C._moodOf(cits[1], town) === 'low' && C._moodOf(cits[4], town) === 'plain' && C._moodOf(cits[4], { ...town, happy: 75 }) === 'happy' && C.MOOD.HIGH === 70 && C.MOOD.LOW === 40);
  check('27c. no bed comes first, on that villager only (a child is with a parent)', C._moodOf(cits[2], town) === 'homeless' && C._moodOf(cits[3], town) === 'low' && C._moodOf(cits[0], town) !== 'homeless');
  check('27d. then short food, then a festival', C._moodOf(cits[0], C._townMood(cits, { famine: { state: 'low' } })) === 'hungry' && C._moodOf(cits[0], C._townMood(cits, { famine: { state: 'famine' }, town: { festival: { active: true } } })) === 'hungry'
    && C._moodOf(cits[1], C._townMood(cits, { town: { festival: { active: true } } })) === 'festival' && C._townMood(cits, { town: { festival: { active: false, can_start: true } } }).festival === false);
  const L = [{ id: 1, free: true }, { id: 2, free: true, showing: true }, { id: 3, free: true, showing: true }];
  check('27e. at most two villagers show an emote at a time', C._emoteTurn(L, 0) === null && C._emoteTurn(L.slice(0, 2), 0, () => 0) === 1 && C.MOOD.AT_ONCE === 2);
  check('27f. each villager at most once a minute; only someone free (not chatting, picked, or with a moment)',
    C._emoteTurn([{ id: 1, free: true, last: 0 }], 59000) === null && C._emoteTurn([{ id: 1, free: true, last: 0 }], 60000, () => 0) === 1 && C._emoteTurn([{ id: 1, free: false }], 0) === null);
  check('27g. the emotes differ in shape, not only colour; each shows for 2 to 3 seconds', C.EMOTES.happy.length === 3 && C.EMOTES.low.length === 2 && C.EMOTES.hungry[0] === '🥣' && C.EMOTES.homeless[0] === '🏠❓'
    && new Set([].concat(...Object.values(C.EMOTES))).size >= 9 && C.MOOD.SHOW_MS[0] === 2000 && C.MOOD.SHOW_MS[1] === 3000);
  check('27h. middling mood: mostly nothing', /if \(kind === 'plain' && S\.rand\(\) < 0\.75\) return;/.test(E));
  check('27i. happy: now and then a little hop (still under reduced motion)', /if \(\(kind === 'happy' \|\| kind === 'festival'\) && S\.rand\(\) < 0\.4\) hop\(v\);/.test(E) && /@keyframes kwv-hop/.test(CSS) && /prefers-reduced-motion: reduce\) \{ #settlement-view \.kwv-hop \.kwv-sprite \{ animation: none; \} \}/.test(CSS));
  check('27j. unhappy: walks slower, stands about longer, and an unhappy town chats less', C.MOOD.LOW_SPEED < 1 && C.MOOD.LOW_IDLE > 1 && C.MOOD.LOW_CHAT < 1 && /lowMood\(v\) \? MOOD\.LOW_SPEED : 1/.test(E) && /\(lowMood\(v\) \? MOOD\.LOW_IDLE : 1\)/.test(E) && /\(glum \? MOOD\.LOW_CHAT : 1\)/.test(E));
  check('27k. with food short some stand by the granary; someone with no bed stands near the Neighbourhood', /town\.hungry !== 'ok' && S\.rand\(\) < 0\.3 \? doorOf\('granary'\)/.test(E) && /v\.c\.house_id == null && !v\.child && S\.rand\(\) < 0\.5 \? doorOf\('neighbourhood'\)/.test(E));
  check('27l. an emote never talks over a chat, and clears itself', /!v\.say && v\.partner == null && !v\.talk && !v\.moment/.test(E) && /if \(v\.emote && \(now >= v\.emoteUntil \|\| v\.say !== v\.emote\)\)/.test(E));
}

console.log('28. Life events seen happening (§3.9)');
{
  const E = read('js/villager-engine.js');
  const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, Date, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e.window = e; vm.createContext(e); vm.runInContext(E, e);
  const C = e.KWCast;
  const at = { home: id => ({ x: 100 + id, y: 100 }), work: id => (id === 9 ? null : { x: 300, y: 120 }), edge: { x: 0, y: 200 }, centre: { x: 200, y: 200 }, across: { x: 400, y: 200 } };
  const who = { family: () => [5, 6, 7, 8, 9], neighbour: () => 4 };
  const sc = k => C._lifeScene({ kind: k, citizen_ids: [1, 2, 3] }, at, who);
  const says = a => a.steps.map(s => s.say).filter(Boolean);
  check('28a. the six kinds of chronicle line that play', C.LIFE.KINDS.join() === 'birth,came_of_age,partnership,death,settler,inheritance' && C._lifeScene({ kind: 'town', citizen_ids: [1] }, at, who) === null && C._lifeScene({ kind: 'birth', citizen_ids: [] }, at, who) === null);
  const birth = sc('birth');
  check('28b. a birth: the parents stand outside their home with a heart; a neighbour walks over', birth.actors.map(a => a.id).join() === '1,2,4' && says(birth.actors[0])[0] === '❤️' && Math.abs(birth.actors[0].steps[0].to.x - 101) < 20 && birth.actors[2].steps.some(s => s.to));
  const age = sc('came_of_age');
  check('28c. a coming of age: from home to their workplace with a star; the first villager they pass gives a hop', age.actors.length === 1 && age.actors[0].greet === true && says(age.actors[0]).every(x => x === '⭐') && age.actors[0].steps[2].to.x === 300
    && C._lifeScene({ kind: 'came_of_age', citizen_ids: [9] }, at, who).actors[0].steps[2].to.x === 200 && /if \(a\.greet\) for \(const o of S\.vs\.values\(\)\)[\s\S]{0,160}hop\(o\); a\.greet = false;/.test(E));
  const pair = sc('partnership');
  check('28d. a partnership: the two walk side by side across the town with hearts (both, or not at all)', pair.need === 2 && pair.actors.length === 2 && pair.actors[1].steps[2].to.x === pair.actors[0].steps[2].to.x - 24 && says(pair.actors[0])[0] === '❤️'
    && C._lifeScene({ kind: 'partnership', citizen_ids: [1] }, at, who) === null);
  const death = sc('death');
  check('28e. a death: up to four, family first, gather by the home with a candle, stand a while and leave slowly', death.actors.length === 4 && death.actors.map(a => a.id).join() === '5,6,7,8' && death.actors.every(a => says(a)[0] === '🕯️' && a.steps[1].wait >= 10000 && a.steps[3].speed < 1));
  check('28f. and no happy emotes in town for those minutes', death.hush === C.LIFE.HUSH_MS && C.LIFE.HUSH_MS >= 180000 && /if \(scene\.hush\) S\.hush = now \+ scene\.hush;/.test(E) && /if \(S\.hush && now < S\.hush\) return;/.test(E));
  const set = sc('settler');
  check('28g. a settler walks in from the edge of the scene with a bundle and goes to their new home; someone meets them on the way', set.actors[0].from === at.edge && says(set.actors[0])[0] === '🎒' && set.actors[1].id === 4 && says(set.actors[1])[0] === '👋');
  const inh = sc('inheritance');
  check('28h. an inheritance: the heir goes into the home and comes out with a sparkle', inh.actors.length === 1 && inh.actors[0].steps.some(s => s.inside > 0) && says(inh.actors[0])[0] === '✨');
  const total = a => a.steps.reduce((t, s) => t + (s.wait || s.inside || 0), 0);
  check('28i. each scene is under a minute', [birth, age, pair, death, set, inh].every(x => x.actors.every(a => total(a) < 30000)) && /now \+ Math\.min\(58000, longest \+ 3000\)/.test(E));
  const now = 1e12, M = 60000;
  const L = [{ id: 9, kind: 'birth', at: new Date(now - M) }, { id: 8, kind: 'town', at: new Date(now - 1000) }, { id: 7, kind: 'death', at: new Date(now - 11 * M) }, { id: 6, kind: 'settler', at: new Date(now - 5000) }];
  const first = C._lifeNews(L, null, now);
  check('28j. when Home opens: lines under ten minutes old play, oldest first; older ones do not', first.play.map(x => x.id).join() === '6,9' && first.seen === 9 && C.LIFE.FRESH_MS === 10 * M);
  check('28k. after that only new lines play, each once', C._lifeNews(L, 9, now).play.length === 0 && C._lifeNews(L.concat([{ id: 12, kind: 'partnership', at: new Date(now) }]), 9, now).play.map(x => x.id).join() === '12');
  const many = [5, 4, 3, 2, 1].map(i => ({ id: 20 + i, kind: 'birth', at: new Date(now - i * 1000) }));
  check('28l. more than three waiting: the newest are dropped first', C._lifeNews(many, 9, now).play.map(x => x.id).join() === '21,22,23' && C.LIFE.WAITING === 3);
  check('28m. one scene at a time; people in it join the cast for its length and are not recast away', /if \(S\.lifePlaying\) \{/.test(E) && /v = make\(byId\.get\(a\.id\), \{ x: d\.x, y: d\.y \}, true\); v\.guest = true;/.test(E) && /live\(v\) && !\(v\.act && !first\)/.test(E) && /if \(v\.guest\) \{ v\.guest = false; leave\(v, 'rotate'\); \}/.test(E));
  check('28n. nobody busy with the player is pulled into a scene; picking an actor takes them out of it', /return !v \|\| !\(v\.selected \|\| v\.held \|\| v\.moment \|\| v\.talk\);/.test(E) && /if \(v\.act\) \{ if \(v\.act\.was\) v\.el\.setAttribute\('aria-label', v\.act\.was\); v\.act = null; v\.guest = false;/.test(E));
  const LS = read('js/life-scenes.js');
  check('28o. the chronicle is the event; a small reader hands its lines to the engine (which still never calls the server), and nothing is written; skipped under reduced motion (the loop does not run)',
    /apiFetch\('\/api\/families\/all\/chronicle'\)/.test(LS) && /KWCast\.offerLife\(d\.entries \|\| \[\]\)/.test(LS) && !/method:/.test(LS) && !/apiFetch|fetch\(/.test(E) && /global\.addEventListener\('kw:home'/.test(LS)
    && read('index.html').indexOf('/js/life-scenes.js?v=') > read('index.html').indexOf('/js/villager-engine.js?v=') && /const running = \(\) => S\.shown && !S\.paused && S\.layer && !doc\.hidden && !\(V\(\) && V\(\)\.reducedMotion\(\)\);/.test(E));
}

console.log('29. Town-wide events (§3.10)');
{
  const E = read('js/villager-engine.js'), HS = read('js/home-scene.js');
  const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, Date, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e.window = e; vm.createContext(e); vm.runInContext(E, e);
  const C = e.KWCast, now = 1e12, M = 60000;
  const fest = { town: { festival: { active: true } } };
  check('29a. a festival running is the town\'s event', C._townEvent(fest, now) === 'festival' && C._townEvent({ town: { festival: { active: false, can_start: true } } }, now) === null && C._townEvent({}, now) === null);
  check('29b. a raid in its last ten minutes (or under way) comes before everything', C._townEvent({ ...fest, raid: { arrives_at: new Date(now + 9 * M) } }, now) === 'raid' && C._townEvent({ raid: { arrives_at: new Date(now - M) } }, now) === 'raid' && C.TOWN.RAID_NEAR_MS === 10 * M);
  check('29c. a raid still hours off changes nothing (a town empty for a whole warning would be bleak)', C._townEvent({ raid: { arrives_at: new Date(now + 3 * 60 * M) } }, now) === null && C._townEvent({ ...fest, raid: { arrives_at: new Date(now + 60 * M) } }, now) === 'festival');
  check('29d. once resolved it is over', C._townEvent({ raid: { arrives_at: new Date(now - M), resolved_at: new Date(now) } }, now) === null);
  check('29e. priority: raid, then a death, then a festival', C._townEvent(fest, now, true) === null && C._townEvent({ ...fest, raid: { arrives_at: new Date(now) } }, now, true) === 'raid');
  const ring = Array.from({ length: 8 }, (_, i) => C._ringSpot({ x: 500, y: 400 }, i, 8));
  check('29f. the festival ring: places round the green, flattened as seen from in front, no two the same', new Set(ring.map(q => q.x + ',' + q.y)).size === 8 && ring.every(q => Math.abs(q.x - 500) <= C.TOWN.RING_R && Math.abs(q.y - 400) <= C.TOWN.RING_R * 0.5)
    && Math.max(...ring.map(q => q.x)) - Math.min(...ring.map(q => q.x)) > 2 * (Math.max(...ring.map(q => q.y)) - Math.min(...ring.map(q => q.y))));
  check('29g. most of the cast gathers there and dances (turning, notes and lanterns, a hop); a few still wander', C.TOWN.RING === 0.8 && /S\.event === 'festival' && !isBuilder\(v\.c\) && S\.rand\(\) < TOWN\.RING/.test(E) && /v\.dir = \['s', 'e', 'n', 'w'\]\[Math\.floor\(t \/ 380\) % 4\];/.test(E) && /v\.danceSay = S\.rand\(\) < 0\.5 \? '🎵' : '🏮'/.test(E));
  check('29h. a raid: everyone runs for the nearest door and stays in; guards stand by the way out', C.TOWN.RUN > 1.3 && /v\.run = true; walkTo\(v, \{ x: d\.x, y: d\.y \}, d\.key \|\| null\)/.test(E) && /if \(v\.state === 'indoors' && S\.event === 'raid'\) \{ if \(isGuard\(v\.c\)\) comeOut\(v, now\); return; \}/.test(E)
    && /setSay\(v, '🛡️'\)/.test(E) && /if \(S\.event === 'raid'\) return;   \/\/ nobody is called out while raiders are near/.test(E));
  check('29i. when it ends people come out, relieved or sad by how it went', /const bad = S\.raidLast && \(S\.raidLast\.outcome === 'lost' \|\| S\.raidLast\.outcome === 'partial'\);/.test(E) && /v\.emote = bad \? '😢' : '😌'/.test(E));
  check('29j. the town grows a tier: everyone out cheers once', /order\.indexOf\(tier\) > order\.indexOf\(S\.tierSeen\)/.test(E) && /setSay\(v, '⭐'\); hop\(v\);/.test(E));
  check('29k. no life scenes, emotes or chats while raiders are near', /townTick\(now\); if \(S\.event !== 'raid'\) lifeTick\(now\);/.test(E) && /if \(S\.event === 'raid'\) return;       \/\/ nobody stops to feel things/.test(E));
  check('29l. the scene knows of the raid (the town\'s data, readable at last)', /raid: \(s && s\.raid\) \|\| null/.test(HS));
}

console.log('30. The village green, and coming back from a full screen');
{
  const E = read('js/villager-engine.js'), S = read('js/settlement-view.js'), HS = read('js/home-scene.js'), BM = read('js/building-menu.js'), CSS = read('css/home-scene.css'), PL = read('js/places.js');
  check('30a. the green is ground: its depth is its far edge, so anyone standing or dancing on it is in front of it', /const flat = btn && btn\.classList\.contains\('kwh-prop-green'\);/.test(E) && /depth\(flat \? rect\.top \+ 2 : foot\)/.test(E));
  check('30b. and it does not rise over them when the pointer is on it', /\.sv-slot:not\(\.sv-has-site\):not\(\.kwn-building\):not\(#sv-prop-green\):hover/.test(CSS));
  check('30c. the green and the Wonder site open a menu like any building (Enter in the middle); with no inside, no "Who\'s here"',
    /KWBuildingMenu\.click\(this, \{ key: p\.id, label: p\.label, open: true, enter: function\(\) \{ KWHome\.openProp\(p\.id\); \} \}, ev\);/.test(S) && /if \(!o\.open\) out\.push\(\{ key: 'who'/.test(BM));
  const w = { console, Date, setInterval() { return 1; }, clearInterval() {}, setTimeout() {}, document: { getElementById: () => null, addEventListener() {}, querySelector: () => null }, getComputedStyle: () => ({ display: 'none' }), addEventListener() {} };
  w.window = w; vm.createContext(w); vm.runInContext(HS, w);
  const K = w.KWHome, t0 = 1e6;
  check('30d. the Tavern, the Market and Fishing are the full screens Home closes for', K.SCREENS.join() === 'tavern,fishing,market' && K.ROUTES.tavern.leave === 'tavern' && K.ROUTES.market.leave === 'market' && K.ROUTES.fishing_post.leave === 'fishing');
  check('30e. a return ticket waits while its screen is open, and brings the player back when it has been open and is closed',
    K._ticketStep({ seen: false, at: t0 }, true, t0 + 100) === 'wait' && K._ticketStep({ seen: true, at: t0 }, true, t0 + 9e5) === 'wait' && K._ticketStep({ seen: true, at: t0 }, false, t0 + 9e5) === 'back');
  check('30f. a screen that never opened brings nobody back', K._ticketStep({ seen: false, at: t0 }, false, t0 + 1000) === 'wait' && K._ticketStep({ seen: false, at: t0 }, false, t0 + 6000) === 'drop');
  check('30g. the ticket remembers the part of town and how far along, and Home opens again right there (at once: no bars)', /ticket = \{ screen, area: call\('_svActiveAreaName'\) \|\| 'town', x: sc \? sc\.scrollLeft : 0/.test(HS) && /call\('_svSwitchArea', t\.area, true, undefined, \{ instant: true \}\);[^\n]*sc\.scrollLeft = t\.x;/.test(HS));
  check('30h. going somewhere else with the place bar tears it up (the player chose)', /global\.KWHome\.forgetReturn\(\);/.test(PL) && /const forgetReturn = \(\) => \{ ticket = null; \};/.test(HS));
  check('30i. every way from Home to those screens takes a ticket (a building, its panel\'s buttons, the profile menu)', !/closeSettlementView\(\);openMarket/.test(S) && (S.match(/_svLeaveFor\(\\'market\\'\)/g) || []).length === 2
    && /leaveFor\('tavern'\); call\('visitTavern'\)/.test(HS) && /leaveFor\('fishing'\); call\('visitFishingPost'\)/.test(HS) && /if \(r\.leave\) leaveFor\(r\.leave\);/.test(HS));
}

console.log('31. Who is in which part of town (§3.3, changed 2026-11-17)');
{
  const E = read('js/villager-engine.js');
  const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, Date, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e.window = e; vm.createContext(e); vm.runInContext(E, e);
  const C = e.KWCast, L = Array.from({ length: 10 }, (_, i) => ({ id: 100 + i }));
  check('31a. someone whose job is in the Outskirts is there for their working day, breaks included (step 32), unless on an errand to Town',
    /if \(atJob\(c\)\) return areaOf\(c, builtArea\);/.test(E) && /return b !== 'town' && b !== HOOD && S\.visitors && S\.visitors\.has\(Number\(c\.id\)\) && !\(isBuilder\(c\) && siteArea\(\)\) \? 'town' : b;/.test(E));
  let total = 0; for (let slot = 0; slot < 300; slot++) total += C._townVisitors(L, slot, 9, 0).length;
  check('31b. and now and then on an errand to town: about one worker in four, for twenty minutes at a time', Math.abs(total / 3000 - 0.25) < 0.04 && C.VISIT.MS === 20 * 60000 && C.VISIT.SHARE === 0.25, (total / 3000).toFixed(3));
  check('31c. by day Town is never left without its minimum of grown-ups: more are sent until it has them', C._townVisitors(L, 5, 0, 4).length >= 4 && C._townVisitors(L, 5, 3, 4).length >= 1 && C._townVisitors(L.slice(0, 2), 5, 0, 4).length === 2);
  check('31d. the same stretch of the day shows the same people (a reload does not reshuffle); the next stretch shows others',
    C._townVisitors(L, 5, 0, 4).join() === C._townVisitors(L, 5, 0, 4).join() && C._townVisitors(L, 5, 0, 4).join() !== C._townVisitors(L, 6, 0, 4).join());
  check('31e. nobody is sent at night (the minimum is a daytime rule), and nobody is invented', C._townVisitors([], 5, 0, 4).length === 0 && /day \? minOut\(\) : 0/.test(E));
  check('31f. the cast is looked at again when someone starts or stops work, goes somewhere else, or the errands change', /\(outAtWork\(c\) \? 'w' : ''\) \+ \(atJob\(c\) \? 'j' : ''\) \+ \(c\.starred \? '\*' : ''\) \+ String\(placeOf\(c\) \|\| '-'\)\[0\] \+ \(inHood\(\) \? ':' \+ \(c\.house_id \|\| ''\) : ''\)/.test(E) && /\[\.\.\.S\.visitors\]\.sort\(/.test(E));
  check('31g. they come and go by the signpost, not out of thin air or a stranger\'s door', /const to = there \? whereNow\(c\) : null;\s*leave\(v, there && to === S\.area \? 'rotate' : 'town', to\);/.test(E) && /const gate = way === 'exit' \? S\.exits\[0\] : way === 'hood' \? doorOf\('neighbourhood'\) : null;/.test(E) && /fromAfar \? S\.exits\[0\]/.test(E));
  check('31h. Home\'s first cast is made again once its buildings are drawn (workplaces were not known before)', /performanceNow\(\) - S\.openedAt < 6000 && cits\(\)\.length && signature\(cits\(\)\) !== S\.sig\) recast\(true\);/.test(E));
}

console.log('32. What is on their mind, and Follow (Part F.3, F.4)');
{
  const E = read('js/villager-engine.js'), CSS = read('css/home-scene.css');
  const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, Date, document: { addEventListener() {}, querySelector: () => null, getElementById: () => null }, addEventListener() {} };
  e.window = e; vm.createContext(e); vm.runInContext(E, e);
  const C = e.KWCast, now = 1e12, ago = h => new Date(now - h * 3600e3);
  const c = { id: 7, house_id: 2, family_id: 3, life: { happiness: 55 } };
  const T = (x, ctx) => C._thoughtOf(x, Object.assign({ now, hungry: 'ok' }, ctx));
  check('32a. the most pressing first: no bed, then short food, then a moment waiting', T({ ...c, house_id: null }, { hungry: 'famine', moment: true }) === 'Has no bed of their own.' && T(c, { hungry: 'low', moment: true }) === 'Worried that food is running low.'
    && T(c, { hungry: 'famine' }) === 'Hungry. The stores are empty.' && T(c, { moment: true }) === 'Has something to ask you.');
  check('32b. then grief for a death in their family (not their own line, not another family\'s)', T(c, { recent: [{ kind: 'death', citizen_ids: [99], family_id: 3, at: ago(2) }] }) === 'Grieving a death in the family.'
    && T(c, { recent: [{ kind: 'death', citizen_ids: [99], family_id: 8, at: ago(2) }] }) !== 'Grieving a death in the family.');
  check('32c. a new partner, a new child (the parents, not the baby), a coming of age, something they built', T(c, { recent: [{ kind: 'partnership', citizen_ids: [7, 9], at: ago(1) }] }) === 'Newly partnered, and it shows.'
    && T(c, { recent: [{ kind: 'birth', citizen_ids: [5, 7, 40], at: ago(1) }] }) === 'A new parent: tired and happy.' && T({ ...c, id: 40 }, { recent: [{ kind: 'birth', citizen_ids: [5, 7, 40], at: ago(1) }] }) !== 'A new parent: tired and happy.'
    && T(c, { recent: [{ kind: 'town', text: 'The Library is finished, built by Ada.', citizen_ids: [7], at: ago(3) }] }) === 'Proud of what they have just built.');
  check('32d. only what happened in the last day counts', T(c, { recent: [{ kind: 'partnership', citizen_ids: [7, 9], at: ago(30) }] }) !== 'Newly partnered, and it shows.');
  check('32e. taking to their work or not, from a trait the player has already seen', T(c, { work: 'likes' }) === 'Loves the work.' && T(c, { work: 'dislikes' }) === 'Does not take to this work.' && /const seen = c\.revealed_hidden_traits \|\| \[\];/.test(E));
  check('32f. something they like to talk about, once a chat has taught it (the same one all day)', /^Thinking about (fishing|music)\.$/.test(T(c, { likes: ['Fishing', 'Music'] })) && T(c, { likes: ['Fishing', 'Music'] }) === T(c, { likes: ['Fishing', 'Music'], now: now + 3600e3 }));
  check('32g. else how the day feels: content, low, or the time of day; a child wants to play', T({ ...c, life: { happiness: 85 } }, {}) === 'Content with how things are.' && T({ ...c, life: { happiness: 20 } }, {}) === 'Feeling low.'
    && T(c, { phase: 'night' }) === 'Ready for bed.' && T({ ...c, stage: 'child', house_id: null }, {}) === 'Wants to play.');
  check('32h. one line, under their name', /th\.className = 'kwv-thought';\s*th\.textContent = thoughtFor\(v\);\s*tag\.appendChild\(th\);/.test(E) && /\.kwv-thought \{ display: block;/.test(CSS));
  const rt = { start: 10.25, end: 22.5, breaks: [[12, 13], [17, 18.5]] };
  const log = C._dayLog(rt, 17.5, 'Smithy');
  check('32i. the card: their day so far from their routine', log.join('|') === '10:15  Went to work at the Smithy|12:00  Took a break|13:00  Back to work|17:00  On a break' && C._dayLog(rt, 9, 'Smithy').length === 0 && C._dayLog(rt, 15, null).length === 0
    && C._dayLog(rt, 23, 'Smithy').pop() === '22:30  Finished work for the day');
  check('32j. and what they do while watched, in words', C._seenLine('indoors', {}, { inside: 'the Tavern' }) === 'Went into the Tavern' && C._seenLine('chat', {}, { partner: 'Fenn' }) === 'Stopped to chat with Fenn' && C._seenLine('out', {}, { inside: 'the Tavern' }) === 'Came out of the Tavern' && C._seenLine('build', {}) === 'Hammering at the site');
  check('32k. chats the player set up today are on the card', /A chat with \$\{[^}]+\} about \$\{global\.KWSocial\.topic\(ch\.topic\)\.label\.toLowerCase\(\)\}/.test(E));
  check('32l. Follow is on the menu; the view keeps them centred and goes with them to another part of town (home too)', /key: 'follow', icon: 'follow', label: 'Follow'/.test(E) && /sc\.scrollLeft \+= d \* Math\.min\(1, dt \/ 220\);/.test(E) && /F\.movedAt = now;[\s\S]{0,200}goTo\(t, c\);/.test(E));
  check('32m. the one being followed stays in the cast', /concat\(crew, F\.id != null \? \[F\.id\] : \[\], S\.find && !first \? \[S\.find\.id\] : \[\], inHand, coming\.map\(t => t\.id\)\)/.test(E) && /live\(v\) && !v\.off && v\.id !== F\.id && !v\.selected/.test(E));
  check('32n. any pan by the player, Esc or the card\'s close button ends it; so does leaving Home', /addEventListener\('wheel'/.test(E) && /Math\.abs\(e\.clientX - downX\) > 12/.test(E) && /addEventListener\('touchmove'/.test(E) && /e\.key !== 'Escape' \|\| F\.id == null/.test(E)
    && /data-kwv-unfollow/.test(E) && /if \(!\(e\.detail && e\.detail\.open\)\) stopFollow\(true\);/.test(E));
  check('32o. the card is a live region with a close button a thumb can hit', /aria-live="polite"/.test(E) && /\.kwv-follow-x \{ width: 32px; height: 32px;/.test(CSS));
}

console.log('33. The build panel on a new town');
{
  check('33a. a list longer than the screen scrolls inside the panel, and the heading with its close button stays put', /\.sv-build-panel \{[^}]*max-height: min\(calc\(100% - 12px\), 84vh\); overflow-y: auto; overscroll-behavior: contain;/.test(SVJ) && /\.sv-bp-header \{[^}]*position: sticky; top: 0;/.test(SVJ));
  check('33b. the heading never sits on the first line of text: no negative top margin on a sticky box, and a panel opens at its top', /\.sv-bp-header \{[^}]*margin: 0 -20px 8px; padding: 20px 20px 8px;/.test(SVJ) && /\.sv-build-panel \{[^}]*padding: 0 20px 32px;/.test(SVJ) && /panel\.scrollTop = 0;/.test(SVJ));
}

console.log('34. A building pulled down with people inside');
{
  const E = read('js/villager-engine.js');
  check('34a. whoever was inside comes out where it stood, at once (at night they were kept "in" until morning, inside nothing)', /if \(v\.inside && !doorOf\(v\.inside\) && !S\.exits\.some\(e => e\.key === v\.inside\)\) \{ const at = \{ x: v\.x, y: v\.y \}; comeOut\(v, now\); v\.x = at\.x; v\.y = at\.y; return; \}/.test(E));
}

console.log('35. A steady cast, and walking after someone to another part of town (2026-12-07)');
{
  const E = read('js/villager-engine.js');
  const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, Date, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e.window = e; vm.createContext(e); vm.runInContext(E, e);
  const C = e.KWCast;
  const mk = (id, o = {}) => Object.assign({ id, name: 'V' + id, role: 'idle', stage: 'adult', family_id: id, parent_ids: [] }, o);
  const town = Array.from({ length: 40 }, (_, i) => mk(i + 1)).concat([mk(50, { stage: 'child', family_id: 3, parent_ids: [3] })]);
  const opts = o => Object.assign({ cap: 14, area: 'town', areaOf: () => 'town', momentIds: [], rand: C._seeded(11) }, o);
  const a = C._pickCast(town, opts());
  let overlap = 0, steady = true;
  for (let seed = 1; seed <= 40; seed++) {
    overlap += C._pickCast(town, opts({ rand: C._seeded(seed) })).filter(id => a.includes(id)).length;
    if (C._pickCast(town, opts({ keep: a, rand: C._seeded(seed) })).join() !== a.join()) steady = false;
  }
  check('35a. the fault this mends: chosen afresh, a cast of 14 from 41 keeps only about a third of its people', overlap / 40 < 7, (overlap / 40).toFixed(1) + ' of 14 kept');
  check('35b. whoever is out stays out: with the same town, the cast does not change, whatever the dice (40 seeds)', steady);
  const gone = a[4], b = C._pickCast(town, opts({ keep: a, away: c => (c.id === gone ? { label: 'On Quest' } : null), rand: C._seeded(5) }));
  check('35c. a change in the town replaces only the one it concerns: the other 13 stay, and one newcomer fills the place', !b.includes(gone) && a.filter(id => id !== gone).every(id => b.includes(id)) && b.length === 14);
  const small = C._pickCast(town, opts({ cap: 3, keep: a, momentIds: [40] }));
  check('35d. the rules still come first: a moment\'s subject before anyone kept, and never more than the cap', small[0] === 40 && small.length === 3);
  const withKid = C._pickCast(town, opts({ keep: [50, 1, 2], away: c => (c.id === 3 ? { label: 'On Quest' } : null) }));
  check('35e. a kept child whose parent has left does not stay out alone', !withKid.includes(50) && withKid.includes(1) && withKid.includes(2));
  const seen = town.slice(0, 20).map(c => c.id), c1 = C._pickCast(town, opts({ last: seen }));
  check('35f. nobody is in two places: people seen a moment ago in another part of town are not chosen while anyone else is left (their children neither)', c1.length === 14 && !c1.some(id => seen.includes(id) || id === 50));
  const few = town.slice(0, 6), c2 = C._pickCast(few, opts({ last: few.map(c => c.id) }));
  check('35g. …but a small town is never left empty for it', c2.length === 6);
  check('35h. how someone goes: to another part of town by the signpost, home from Town by the Neighbourhood\'s door, otherwise into a building',
    C._wayOut('town', 'outskirts') === 'exit' && C._wayOut('outskirts', 'town') === 'exit' && C._wayOut('neighbourhood', 'town') === 'exit' && C._wayOut('town', 'neighbourhood') === 'hood'
    && C._wayOut('town', 'town') === 'door' && C._wayOut('town', null) === 'door');
  const L = [{ id: 1, from: 'town', to: 'outskirts', at: 1000, eta: 1500 }, { id: 2, from: 'town', to: 'outskirts', at: 2000, eta: 30000 }, { id: 3, from: 'outskirts', to: 'town', at: 2000, eta: 2500 },
    { id: 4, from: 'town', to: 'outskirts', at: -200000, eta: -190000 }, { id: 5, from: 'town', to: 'outskirts', at: 2500, eta: 2600, home: true }];
  const arr = C._arrivals(L, 'outskirts', 3000);
  check('35i. who is on the way here: only those bound for this part of town, seen within two minutes, the first to leave first',
    arr.map(t => t.id).join() === '1,5,2' && C.TRANSIT.MS === 120000 && C._arrivals(L, 'town', 3000).map(t => t.id).join() === '3' && C._arrivals([], 'town', 0).length === 0);
  check('35j. they walk in one after another, not as a crowd, and nobody keeps the player waiting more than six seconds',
    arr[0].wait === 0 && arr[1].wait === C.TRANSIT.GAP && arr[2].wait === C.TRANSIT.WAIT && arr[1].home === true && arr[0].home === false);
  check('35k. in the scene: the cast is chosen again around whoever is out, and never sends away someone under the player\'s hand',
    /const keep = \[\.\.\.S\.vs\.values\(\)\]\.filter\(v => live\(v\) && !v\.off\)\.map\(v => v\.id\)/.test(E) && /const inHand = \[\.\.\.S\.vs\.values\(\)\]\.filter\(v => v\.selected \|\| v\.held \|\| v\.pressed\)/.test(E));
  check('35l. someone off to another part of town is noted as on the way; from indoors they are seen coming out first',
    /if \(gate\) S\.transit\.set\(v\.id, \{ id: v\.id, from: S\.area, to, at: now, eta:/.test(E) && /if \(v\.state === 'indoors'\) \{ if \(!gate\) \{ drop\(v\); return; \} comeOut\(v, now\); \}/.test(E));
  check('35m. and whoever walks after them finds them arriving by the same way (someone who went home walks on to their own door)',
    /const coming = first \? arrivals\(\[\.\.\.S\.transit\.values\(\)\], S\.area, now\) : \[\];/.test(E) && /arriveLater\(c, gate, t\.wait, t\.home \? v => \{ const d = homeDoor\(v\);/.test(E)
    && /S\.transit\.set\(v\.id, \{ id: v\.id, from: 'town', to: HOOD, at: now, eta: now, home: true \}\);\s+S\.seen\.set\(v\.id, \{ area: HOOD, until: now \+ PLACE\.HOME_MS \}\);/.test(E));
  check('35n. newcomers to a scene already open arrive one after another', /if \(!first && door\) \{ arriveLater\(c, door, sought \? 0 : late\); if \(!sought\) late \+= 1200 \+ S\.rand\(\) \* 1800; continue; \}/.test(E));
  check('35o. a part of town is remembered when the player leaves it: the same people for ten minutes, where they stood for two',
    C.MEMO.KEEP_MS === 600000 && C.MEMO.SPOT_MS === 120000 && /remember\(\); clear\(\); S\.layer = layer;/.test(E) && /function sceneHidden\(\) \{ S\.shown = false; stop\(\); remember\(\); clear\(\); \}/.test(E));
  check('35q. someone who fades out at a door and comes straight back (or arrives next door) is a new figure: the old one\'s leaving never takes the new one with it',
    /setTimeout\(\(\) => \{ v\.el\.remove\(\); if \(S\.vs\.get\(v\.id\) === v\) S\.vs\.delete\(v\.id\); \}, 320\);/.test(E) && /const present = id => \{ const v = S\.vs\.get\(Number\(id\)\); return !!v && v\.state !== 'gone'; \};/.test(E));
  check('35p. the one who walks indoors as the cast changes is still in there: Who\'s here lists them and they can be called out, for a quarter of an hour',
    /v\.stepOff = false; v\.off = true; v\.offAt = now;/.test(E) && /if \(v\.off\) \{ if \(v\.state !== 'indoors'\) v\.off = false; else \{ if \(now - v\.offAt > OFF\.MS\) drop\(v\); return; \} \}/.test(E)
    && C.OFF.MS === 900000 && /v\.inside = null; v\.off = false;/.test(E));
}

console.log('36. Locate (was Find in town): Home opens where one citizen is (2026-12-07; 2026-12-08)');
{
  const E = read('js/villager-engine.js'), FJ = read('js/families.js'), CJ = read('js/citizens.js'), PL = read('js/places.js');
  const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, Date, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e.window = e; vm.createContext(e); vm.runInContext(E, e);
  const C = e.KWCast, next = C._findNext;
  check('36a. Home still opening: wait', next({ shown: false, present: true }) === 'wait');
  check('36b. in the scene and outdoors: their menu opens; indoors: a name tag on their building (nobody is fetched)', next({ shown: true, present: true, indoors: false }) === 'select' && next({ shown: true, present: true, indoors: true }) === 'tag');
  check('36c. in another part of town: the view goes there', next({ shown: true, present: false, area: 'town', at: 'outskirts' }) === 'travel' && next({ shown: true, present: false, area: 'outskirts', at: 'town' }) === 'travel');
  check('36d. in this part of town but not in the cast: a tag on the building they are in; with no building to show, they join the cast (once: someone already on the way in is waited for)', next({ shown: true, present: false, area: 'town', at: 'town', door: true }) === 'tag'
    && next({ shown: true, present: false, area: 'town', at: 'town' }) === 'cast' && next({ shown: true, present: false, area: 'town', at: 'town', pending: true }) === 'wait' && next({ shown: true, present: false, area: 'town', at: 'outskirts', door: true }) === 'travel');
  check('36e. it gives up after twelve seconds, looking four times a second', C.FIND.MS === 12000 && C.FIND.EVERY === 250 && /now - f\.at > FIND\.MS \|\| !c \|\| !living\(c\) \|\| awayOf\(c\)\) \{ S\.find = null; return; \}/.test(E));
  const find = E.slice(E.indexOf('  function find(id, opts = {}) {'), E.indexOf('  function findStep() {')), step = E.slice(E.indexOf('  function findStep() {'), E.indexOf('// ── Town-wide events'));
  check('36f. someone dead or away from town is not looked for: it says which (and where they are)', /if \(!c \|\| !living\(c\)\) return \{ ok: false, why: 'gone' \}/.test(find) && /if \(away\) return \{ ok: false, why: 'away', label: String\(away\.label \|\| 'Away'\) \}/.test(find));
  check('36g. Follow ends and any open menu closes when a search begins', /stopFollow\(true\);/.test(find) && /if \(M\.v\) deselect\(true, true\);/.test(find));
  check('36h. the one being looked for joins the cast only when there is no building to show them in (never on opening a part of town)', /S\.find && !first \? \[S\.find\.id\] : \[\]/.test(E) && /if \(next === 'cast'\) \{ if \(now - f\.cast > FIND\.AGAIN\) \{ f\.cast = now; recast\(false\); \}/.test(step));
  check('36i. another part of town: the view goes there (the Neighbourhood by its own way in: their quarter, the view on their house, its window shut)', /if \(next === 'travel'\) \{ if \(now - f\.moved > FIND\.AGAIN\) \{ f\.moved = now; goTo\(w\.area, c\); \} return again\(\); \}/.test(step)
    && /global\._svSwitchArea\(area, false, area === 'outskirts' \? 'start' : 'end'\)/.test(E) && /global\.KWHood\.open\(c && c\.house_id != null \? \{ house: c\.house_id, quiet: true \} : \{\}\); return; \}/.test(E));
  check('36j. found out of doors: the view on them, their menu open; in a building: the view on its door and a tag there', /lookAt\(v\.x, f\.centre\);/.test(step) && /select\(v, false\)/.test(step) && /lookAt\(door\.x, f\.centre\);/.test(step) && /showTag\(c, door, w\)/.test(step)
    && /sc\.scrollLeft = Math\.max\(0, x \* k - sc\.clientWidth \/ 2\)/.test(E));
  check('36k. someone playing the town crier is picked out of the part (it is them the player asked for)', /if \(v\.act && v\.act\.onClick\) v\.act\.onClick = null; select\(v, false\)/.test(step));
  check('36l. nothing here asks the server', !/apiFetch|fetch\(/.test(find + step));
  const fit = FJ.slice(FJ.indexOf('  function locate(id) {'), FJ.indexOf('  async function loadLines('));
  check('36m. KWFamilies.locate: asks the scene, then closes the profile, the old roster and the Families window and goes Home', /const r = C\.find\(id\);/.test(fit) && /closeCitizenProfile\(true\)/.test(fit) && /closeAllCitizens\(\)/.test(fit) && /KWWindow\.close\('families'\)/.test(fit) && /KWPlaces\.go\('home'\)/.test(fit)
    && fit.indexOf('C.find(id)') < fit.indexOf("KWPlaces.go('home')"));
  check('36n. someone away: a line saying where they are, and nothing closes', /is away from town: \$\{r\.label\}/.test(fit) && fit.indexOf('return false;') < fit.indexOf("KWWindow.close('families')"));
  check('36o. the profile has Locate (not for the dead or the away); nothing says Find in town any more', /onclick="KWFamilies\.locate\(\$\{Number\(c\.id\)\}\)" title="Home opens where they are">\$\{_cpIco\('pin'\)\} Locate<\/button>/.test(CJ) && !/Find in town|findInTown/.test(CJ + FJ + PL + read('js/help.js')) && /if \(c\.life_stage === 'deceased'\) return '';/.test(CJ) && /KWFamilies\.locate && !citizenAway\(c\)/.test(CJ));
  check('36p. Home has a People button that opens the Families window on its People tab', /key: 'people',\s+label: 'People',\s+glyph: 'people'/.test(PL) && /KWFamilies\.open\(n \? \{ tab: 'people', filter: 'needs' \} : \{ tab: 'people' \}\)/.test(PL));
}

console.log('37. Work done outdoors, and a Who\'s here that lists the whole staff (2026-12-08)');
{
  const E = read('js/villager-engine.js'), BJ = read('js/building-menu.js'), CSS = read('css/home-scene.css');
  const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, Date, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e.window = e; vm.createContext(e); vm.runInContext(E, e);
  const C = e.KWCast, O = C.OUTDOOR, W = C.WORK;
  check('37a. the trades worked outdoors: the farmer (a field), the woodcutter (the pile), the fisher (the water), the forager (the meadow), the watch (their post); nobody else', Object.keys(O).sort().join() === 'archer,farmer,fisher,forager,soldier,woodcutter'
    && O.farmer.where === 'patch' && O.woodcutter.where === 'pile' && O.fisher.where === 'water' && O.forager.where === 'roam' && O.soldier.where === 'post' && O.archer.where === 'post');
  check('37b. each has its own bubble (the watch has none and faces out) and its own line for Follow', O.farmer.say === '🌾' && O.woodcutter.say === '🪓' && O.fisher.say === '🎣' && O.forager.say === '🍄' && O.soldier.say === null && O.soldier.face === 's'
    && C._seenLine('work', {}, { work: O.fisher.line }) === 'Fishing' && C._seenLine('work', {}, {}) === 'Working outside');
  const door = { x: 500, y: 400, half: 100 };
  const patch = Array.from({ length: 6 }, (_, i) => C._workPlace('patch', door, i, 1));
  const apart = pts => pts.every((a, i) => pts.every((b, j) => i === j || Math.hypot(a.x - b.x, a.y - b.y) >= 30));
  check('37c. a field: six places in two rows beside the building (beyond its wall), in front of it, at least 30 px apart, and nobody straight behind another', patch.every(q => q.x >= door.x + door.half + 30 && q.y > door.y) && new Set(patch.map(q => q.y)).size === 2 && apart(patch) && new Set(patch.map(q => q.x)).size === 6);
  check('37d. the field can lie on either side', C._workPlace('patch', door, 0, -1).x === door.x - 130 && C._workPlace('patch', door, 0, 1).x === door.x + 130);
  const pile = Array.from({ length: 6 }, (_, i) => C._workPlace('pile', door, i)), post = Array.from({ length: 4 }, (_, i) => C._workPlace('post', door, i)), bank = Array.from({ length: 4 }, (_, i) => C._workPlace('bank', { x: 900, y: 300 }, i));
  check('37e. the pile and the post: either side of the door in turn, in front of it, facing it; the bank: along the water\'s near edge', pile[0].x < door.x && pile[1].x > door.x && pile.every(q => q.y > door.y && q.fx === door.x) && apart(pile)
    && post[0].x < door.x && post[1].x > door.x && post.every(q => q.y === door.y + 20) && apart(post) && bank.every(q => q.y === 302) && apart(bank));
  const far = C._roamPoint({ x: 0, y: 0 }, [{ x: 20, y: 0 }, { x: 900, y: 0 }, { x: 150, y: 0 }, { x: 240, y: 0 }]);
  check('37f. a forager\'s next place: the nearest of a few that is a fair step away, never across the whole meadow when something nearer will do', far.x === 150 && C._roamPoint({ x: 0, y: 0 }, [{ x: 20, y: 0 }, { x: 900, y: 0 }]).x === 900 && C._roamPoint({ x: 0, y: 0 }, [{ x: 20, y: 0 }]).x === 20 && W.ROAM[0] === 70 && W.ROAM[1] === 260);
  check('37g. a spell lasts 12–26 s (a forager\'s stop 5–9 s, a watch 20–40 s), then a rest of 1.5–4 s; about one spell in seven is spent indoors', W.MS[0] === 12000 && W.MS[1] === 26000 && O.forager.ms[1] === 9000 && O.soldier.ms[0] === 20000 && W.REST[0] === 1500 && W.REST[1] === 4000 && W.IN === 0.15);
  check('37h. only by day and in the dry: at night and in the rain they work indoors as before', /const worksOutside = v => !!OUTDOOR\[v\.c\.role\] && !!workKey\(v\) && S\.phase !== 'night' && !inTheWet\(\);/.test(E));
  check('37i. at work, an outdoor trade goes to a place of its own (or, now and then, indoors)', /if \(worksOutside\(v\) && S\.rand\(\) >= WORK\.IN\) \{ const p = workSpot\(v, d\); walkTo\(v, p, null\); v\.state = 'towork'; v\.workX = p\.fx; return; \}/.test(E) && /if \(v\.state === 'towork'\) \{ startWork\(v, now\); return; \}/.test(E));
  const ws = E.slice(E.indexOf('  function workStep(v, now) {'), E.indexOf('  // ── Villagers ──'));
  check('37j. the spell ends when its time is up, a break begins, or night or rain comes; the bubble goes up in a beat; chips fly from the woodcutter', /if \(!job \|\| now >= v\.until \|\| !working\(v, now\) \|\| !worksOutside\(v\)\) \{ setSay\(v, null\);/.test(ws) && /setSay\(v, beat < WORK\.ON \? job\.say : null\)/.test(ws) && /if \(job\.dust && now >= v\.puffAt\)/.test(ws) && O.woodcutter.dust === true);
  check('37k. indoors with what they gathered, they come out again when their time is up (others stay in while working)', /if \(working\(v, now\) && !\(worksOutside\(v\) && now >= v\.until\)\) return;/.test(E));
  check('37l. on opening a part of town, outdoor workers are already at their places', /else if \(first && wd && working\(v, now\) && worksOutside\(v\) && S\.rand\(\) >= WORK\.IN\) \{ const q = workSpot\(v, wd\); v\.x = v\.tx = q\.x; v\.y = v\.ty = q\.y; v\.workX = q\.fx; startWork\(v, now, 3000 \+ S\.rand\(\) \* WORK\.MS\[1\]\); \}/.test(E));
  check('37m. anything that takes them from their work takes the bubble too; a press stops them, and they go back when let go', /if \(v\.wsay && v\.state !== 'work'\) \{ if \(v\.say === v\.wsay\) setSay\(v, null\); v\.wsay = null; \}/.test(E) && /if \(v\.state === 'work' \|\| v\.state === 'towork'\) v\.state = 'idle';/.test(E));
  check('37n. someone at work outdoors is not the one sent indoors when the cast changes; they walk (not slide) to their place', /&& !buildSpot\(v\) && v\.state !== 'work' && v\.state !== 'towork' &&/.test(E) && /'tosite', 'towork', 'totend'/.test(E));
  check('37o. the field lies on the side of the building with more open ground; the fisher uses the pond when there is one', /S\.patch\[d\.key\] = room\(1\) >= room\(-1\) \? 1 : -1;/.test(E) && /const pond = job\.where === 'water' \? \(S\.propSpots \|\| \[\]\)\.find\(q => String\(q\.id \|\| ''\)\.indexOf\('pond'\) === 0\) : null;/.test(E));

  // The cast favours those who can be seen at work.
  const mk = (id, o = {}) => Object.assign({ id, name: 'V' + id, role: 'idle', stage: 'adult', family_id: id, parent_ids: [] }, o);
  const town = Array.from({ length: 40 }, (_, i) => mk(i + 1));
  const opts = o => Object.assign({ cap: 14, area: 'town', areaOf: () => 'town', momentIds: [], rand: C._seeded(5) }, o);
  const front = [31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 30, 29];
  const picked = C._pickCast(town, opts({ front, spare: 4 }));
  check('37p. the cast: those working where they can be seen come first, in the order given, leaving four places for whoever else is about', picked.length === 14 && front.slice(0, 10).every(id => picked.includes(id)) && !picked.includes(30) && !picked.includes(29) && picked.slice(0, 10).join() === front.slice(0, 10).join());
  check('37q. whoever is already out still stays (the cast changes slowly); moments come before all', C._pickCast(town, opts({ keep: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14], front, spare: 4 })).slice().sort((a, b) => a - b).join() === '1,2,3,4,5,6,7,8,9,10,11,12,13,14'
    && C._pickCast(town, opts({ momentIds: [20], front, spare: 4 }))[0] === 20);
  const turns = C._byTurns([{ id: 1, at: 'farm' }, { id: 2, at: 'farm' }, { id: 3, at: 'farm' }, { id: 4, at: 'farm' }, { id: 5, at: 'farm', on: true }, { id: 6, at: 'lumber_camp' }, { id: 7, at: 'fishing_post' }], 3, C._seeded(3));
  check('37r. one from each workplace in turn, at most three from any one, someone already in the scene before the rest of their crew', turns.length === 5 && new Set(turns.slice(0, 3).map(id => (id <= 5 ? 'farm' : id))).size === 3 && turns.filter(id => id <= 5).length === 3 && turns.filter(id => id <= 5)[0] === 5 && W.CREW === 3 && W.FRONT === 4);
  check('37s. wired: the cast is told who is at work outdoors here; none at night, in the rain or in the Neighbourhood; the newcomer of a change is more often one of them', /front: outsideNow\(all\), spare: WORK\.FRONT,/.test(E) && /if \(inHood\(\) \|\| S\.phase === 'night' \|\| inTheWet\(\)\) return \[\];/.test(E) && /const from = vis\.length && S\.rand\(\) < 0\.7 \? vis : pool;/.test(E));

  // Who's here: the whole staff.
  const st = C._staffNow([
    { id: 1, name: 'Ada', cast: 'in', atWork: true },
    { id: 2, name: 'Bo', cast: 'field', atWork: true, outdoor: true },
    { id: 3, name: 'Cy', cast: null, atWork: true },
    { id: 4, name: 'Di', cast: null, atWork: true, outdoor: true },
    { id: 5, name: 'Ed', cast: null, atWork: false, onBreak: true },
    { id: 6, name: 'Flo', cast: null, atWork: false },
    { id: 7, name: 'Gus', cast: null, atWork: true, errand: true },
    { id: 8, name: 'Hal', cast: 'out', atWork: true },
    { id: 9, name: 'Ivy', cast: null, atWork: true, away: '⚔️ On Quest' },
    { id: 10, name: 'Jo', cast: null, free: true, atWork: true },
    { id: 11, name: 'Kit', cast: 'coming', atWork: true },
  ]);
  const by = Object.fromEntries(st.map(p => [p.name, p]));
  check('37t. here: inside, in the field, on the way in, and anyone on shift whom the scene is not showing', ['Ada', 'Bo', 'Cy', 'Di', 'Kit'].every(n => by[n].here) && ['Ed', 'Flo', 'Gus', 'Hal', 'Ivy', 'Jo'].every(n => !by[n].here)
    && by.Ada.why === 'working' && by.Bo.why === 'working outside' && by.Cy.why === 'working' && by.Di.why === 'working outside' && by.Kit.why === 'on the way in');
  check('37u. the rest say where they are: on a break (by the clock, or out on an extra one), off work, on an errand in town, about town (an elder), or away (and where)', by.Ed.why === 'on a break' && by.Hal.why === 'on a break' && by.Flo.why === 'off work' && by.Gus.why === 'on an errand in town'
    && by.Jo.why === 'about town' && by.Ivy.why === '⚔️ On Quest' && by.Ivy.away === true);
  check('37v. those here first, the away last, by name within', st.map(p => p.name).join() === 'Ada,Bo,Cy,Di,Kit,Ed,Flo,Gus,Hal,Jo,Ivy');
  check('37w. on a break: inside the working day between two spells (pure)', C._onBreak({ start: 10, end: 22, breaks: [[12, 13]] }, 12.5) && !C._onBreak({ start: 10, end: 22, breaks: [[12, 13]] }, 11) && !C._onBreak({ start: 10, end: 22, breaks: [[12, 13]] }, 23));
  const so = E.slice(E.indexOf('  function staffOf(key) {'), E.indexOf('  function comeOut(v, now) {'));
  check('37x. the staff are the living grown citizens whose job is at this building; an elder has no working day; the list adds the shift to whoever the scene has inside, nobody twice', /if \(!living\(c\) \|\| isChild\(c\) \|\| ROLE_BUILDING\[c\.role\] !== key\) continue;/.test(so) && /free = isElder\(c\)/.test(so)
    && /return inn\.concat\(staffOf\(key\)\.filter\(p => p\.here && !seen\.has\(p\.id\)\)/.test(so) && /staff: key => staffOf\(key\)\.filter\(p => !p\.here\)/.test(E));
  const g = { console, document: null }; g.window = g; vm.createContext(g); vm.runInContext(BJ, g);
  const html = g.KWBuildingMenu._whoHtml('Farm <1>', [{ id: 1, name: 'Ada <b>', why: 'working outside' }], [{ id: 5, name: 'Ed Cole', why: 'on a break' }, { id: 9, name: 'Ivy', why: '⚔️ On Quest', away: true }]);
  check('37y. the list: "At the …", those here, then "Also work here" with where each is; the away dimmed; names escaped', /At the Farm &lt;1&gt;/.test(html) && /data-kwb-cid="1"[^>]*>Ada &lt;b&gt;<span>working outside/.test(html) && html.indexOf('Also work here') > html.indexOf('data-kwb-cid="1"')
    && html.indexOf('data-kwb-cid="5"') > html.indexOf('Also work here') && /kwb-who-away" data-kwb-cid="9"/.test(html) && !/Also work here/.test(g.KWBuildingMenu._whoHtml('Farm', [], [])) && /Nobody here right now/.test(g.KWBuildingMenu._whoHtml('Farm', [], [])));
  check('37z. a name finds them wherever they are (the view stays put if they are in it); someone away gets a line saying where, and the list stays', /const r = C\.find\(id, \{ centre: false \}\);/.test(BJ) && /is away from town: \$\{r\.label\}/.test(BJ)
    && /if \(always \|\| at < 90 \|\| at > sc\.clientWidth - 90\) sc\.scrollLeft = Math\.max\(0, x \* k - sc\.clientWidth \/ 2\);/.test(E) && /centre: opts\.centre !== false/.test(E));
  check('37za. someone looked for who has to join the cast comes out of a building (their workplace in their working day, else any but the way home), never in by the signpost',
    /const sought = S\.find && S\.find\.id === id \? \(atJob\(c\) && doorOf\(ROLE_BUILDING\[c\.role\]\)\) \|\| \(inHood\(\) && own\) \|\| S\.doors\.filter\(q => q\.key !== 'neighbourhood'\)/.test(E)
    && /if \(!first && door\) \{ arriveLater\(c, door, sought \? 0 : late\);/.test(E));
  check('37zb. still cosmetic: nothing here asks the server; the second heading is styled', !/apiFetch|fetch\(/.test(E) && /\.kwb-who-h2 \{/.test(CSS) && /\.kwb-who-away \{ opacity: 0\.6; \}/.test(CSS));
}

// ── 38. A calmer street: strolls, longer stops, the nearest spots (2026-12-08) ──
console.log('\n38. A calmer street');
{
  const E = read('js/villager-engine.js');
  const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e.window = e; vm.createContext(e); vm.runInContext(E, e);
  const C = e.KWCast, T = C.STROLL, from = { x: 1000, y: 500 };
  const never = () => 0.99, always = () => 0;
  const pts = [{ x: 1900, y: 500 }, { x: 1010, y: 505 }, { x: 1200, y: 520 }, { x: 1100, y: 500 }];
  check('38a. a stroll goes to the first place that is a fair step away and not far: 60 to 280 px', T.NEAR === 60 && T.FAR === 280 && C._strollPoint(from, pts, never).x === 1200);
  check('38b. only about one stroll in eight is right across town', T.LONG === 0.12 && C._strollPoint(from, pts, always).x === 1900);
  check('38c. nothing in reach: the nearest that is a fair step away, never a shuffle on the spot when there is anywhere else', C._strollPoint(from, [{ x: 1900, y: 500 }, { x: 1010, y: 505 }, { x: 1500, y: 500 }], never).x === 1500
    && C._strollPoint(from, [{ x: 1010, y: 505 }], never).x === 1010 && C._strollPoint(from, [], never).x === 1000);
  const r = C._seeded(11); let sum = 0, far = 0; const N = 4000, W = 2400;
  for (let i = 0; i < N; i++) { const q = C._strollPoint(from, Array.from({ length: T.TRY }, () => ({ x: r() * W, y: 440 + r() * 160 })), r); const d = Math.hypot(q.x - from.x, q.y - from.y); sum += d; if (d > T.FAR) far++; }
  check('38d. over many strolls in a town 2,400 px wide: about 250 px on average (a random place was about 620), under a quarter of them beyond 280 px', sum / N > 150 && sum / N < 320 && far / N < 0.25);
  const ctx = o => Object.assign({ phase: 'day', work: null, tavern: null, home: null, doors: [], spots: [], ground: () => ({ x: 1, y: 1 }), owl: false }, o), rr0 = C._seeded(9);
  const spots = [{ x: 1005, y: 500, id: 'here' }, { x: 1100, y: 500, id: 'a' }, { x: 1300, y: 500, id: 'b' }, { x: 700, y: 500, id: 'c' }, { x: 2200, y: 500, id: 'd' }, { x: 100, y: 500, id: 'e' }];
  check('38e. a spot is one of the three nearest within 420 px, never the one they are standing at; none in reach, none', C._nearSpots(from, spots).map(q => q.id).join() === 'a,b,c' && T.SPOTS === 3 && T.REACH === 420 && C._nearSpots(null, spots).length === 6
    && C._nearSpots(from, [spots[0]]).length === 0 && C._nearSpots(from, [spots[4], spots[5]]).length === 0);
  check('38ea. with no spot in reach an outdoor errand is a stroll (it was a walk to a spot anywhere in town)', Array.from({ length: 200 }, () => C._chooseErrand(ctx({ from, spots: [spots[4], spots[5]] }), rr0).kind).every(k => k === 'ground'));
  const rr = C._seeded(5), seen = {}; let nSpot = 0;
  for (let i = 0; i < 2000; i++) { const g = C._chooseErrand(ctx({ from, spots }), rr); if (g.kind === 'spot') { nSpot++; seen[g.x] = 1; } }
  check('38f. half of outdoor errands go to a named spot (it was four in ten), and from where they stand only to the near ones', T.SPOT === 0.5 && nSpot / 2000 > 0.44 && nSpot / 2000 < 0.56 && Object.keys(seen).sort().join() === '1100,1300,700');
  check('38g. they stand longer: 6 to 18 s on open ground (it was 3 to 10), longer by 1.6 at a spot, 14 to 28 s on a bench (it was 9 to 18)', C.IDLE_MS.join() === '6000,18000' && C.SIT_MS.join() === '14000,28000' && T.STAY === 1.6
    && /const stay = v\.linger && v\.state === 'walk' \? STROLL\.STAY : 1;/.test(E) && /if \(stay !== 1\) v\.until = now \+ \(v\.until - now\) \* stay;/.test(E));
  check('38h. the engine strolls: an errand on open ground starts from where they stand; a spot marks them to linger; setting off anywhere clears it', /ground: \(\) => strollPoint\(v, Array\.from\(\{ length: STROLL\.TRY \}, \(\) => px\(groundPoint\(S\.area, S\.rand\)\)\), S\.rand\)/.test(E)
    && /from: \{ x: v\.x, y: v\.y \}/.test(E) && /v\.linger = g\.kind === 'spot' && !g\.rest;/.test(E) && /v\.stepOff = false; v\.linger = false; \}/.test(E));
  check('38ia. the Market at midday draws those within 800 px, not the far end of town', T.DRAW === 800 && /hr >= 12\.5 && hr < 15 && Math\.abs\(mk\.x - v\.x\) <= STROLL\.DRAW && S\.rand\(\) < 0\.28/.test(E));
  check('38i. work, doors, the evening and the night are as they were: only errands with nowhere to be are calmer', /if \(ctx\.work && r < \(ctx\.phase === 'dawn' \? 0\.4 : 0\.1\)\) return door\(ctx\.work\);/.test(E) && /if \(ctx\.tavern && r < 0\.5\) return door\(ctx\.tavern\);/.test(E) && C.SPEED.adult === 40);
}

console.log('39. Locate shows where they are; nobody is fetched (HOME_SCENE.md build step 32, 2026-12-08)');
{
  const E = read('js/villager-engine.js'), FJ = read('js/families.js'), CJ = read('js/citizens.js'), BJ = read('js/building-menu.js'), SV = read('js/settlement-view.js'), CSS = read('css/home-scene.css'), MC = read('css/main.css');
  const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, Date, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e.window = e; vm.createContext(e); vm.runInContext(E, e);
  const C = e.KWCast, wh = C._whereabouts, txt = C._whereText;
  const job = { key: 'farm', area: 'outskirts' }, name = k => ({ farm: 'Farm', tavern: 'Tavern' }[k]);
  // Where someone is: one answer for the words and for the view.
  check('39a. away from town: it says so', wh({ away: 'On an expedition' }).how === 'away' && txt(wh({ away: 'On an expedition' })) === 'Away: On an expedition');
  check('39b. in the scene: where the scene has them (in a building, at home, at their work outdoors, out of doors)', wh({ cast: 'in', inside: 'tavern', here: 'town' }).key === 'tavern' && wh({ cast: 'in', inside: 'tavern', here: 'town' }).how === 'in'
    && wh({ cast: 'in', inside: 'neighbourhood', atHome: true, here: 'town' }).how === 'home' && wh({ cast: 'field', here: 'outskirts', job }).key === 'farm' && wh({ cast: 'out', here: 'town', job, inDay: true }).how === 'out');
  check('39c. not in the scene, in their working day: at their workplace, in the part of town it stands in', wh({ here: 'town', job, inDay: true, house: 4 }).how === 'in' && wh({ here: 'town', job, inDay: true, house: 4 }).area === 'outskirts' && wh({ here: 'town', job, inDay: true }).key === 'farm');
  check('39d. not in the scene, the rest of the time (off work, no job, a child, an elder): at home in the Neighbourhood, at their own house, or out in Town; whichever part is showing', wh({ here: 'town', job, inDay: false, house: 4, place: 'neighbourhood' }).key === 'house-4'
    && wh({ here: 'outskirts', house: 4, place: 'neighbourhood' }).area === 'neighbourhood' && wh({ here: 'town', house: 4, place: 'neighbourhood' }).how === 'home' && wh({ here: 'neighbourhood', house: 4, place: 'town' }).area === 'town' && wh({ here: 'neighbourhood', house: 4, place: 'town' }).how === 'about');
  check('39e. no door to show (no bed; out in Town; on an errand to Town; with the builders): about, or at the site', wh({ here: 'town', house: null, place: 'neighbourhood' }).how === 'about' && wh({ here: 'town', house: null, place: 'neighbourhood' }).area === 'neighbourhood' && wh({ here: 'outskirts', job, inDay: true, errand: true, house: 2 }).area === 'town'
    && wh({ here: 'outskirts', job, inDay: true, errand: true }).how === 'about' && wh({ here: 'town', site: 'neighbourhood', job: null }).how === 'site');
  check('39ea. seen a little while ago in the part of town they are in: where they were then (out of doors, or in that building), before any guess', wh({ here: 'outskirts', place: 'town', house: 4, memo: { inside: null, area: 'town' } }).how === 'out'
    && wh({ here: 'outskirts', place: 'town', job: { key: 'smithy', area: 'town' }, inDay: true, memo: { inside: 'tavern', area: 'town' } }).key === 'tavern' && wh({ here: 'town', place: 'neighbourhood', house: 4, memo: { inside: 'house-4', area: 'neighbourhood' } }).how === 'home'
    && /if \(!m \|\| performanceNow\(\) - m\.at > MEMO\.KEEP_MS\) return null;/.test(E));
  check('39f. the same in words', txt(wh({ here: 'town', job, inDay: true }), { work: 'farm', name }) === 'At the Farm' && txt(wh({ cast: 'in', inside: 'tavern', here: 'town' }), { work: 'farm', name }) === 'In the Tavern'
    && txt(wh({ here: 'town', house: 1, place: 'neighbourhood' })) === 'At home' && txt(wh({ cast: 'field', here: 'outskirts', job }), { work: 'farm', name, line: 'Working in the field' }) === 'Working in the field at the Farm'
    && txt(wh({ cast: 'out', here: 'town' })) === 'Out in Town' && txt(wh({ cast: 'out', here: 'outskirts' })) === 'In the Outskirts' && txt(wh({ here: 'town', house: null, place: 'town' })) === 'Out in Town' && txt(wh({ here: 'town', house: null, place: 'neighbourhood' })) === 'About the Neighbourhood'
    && txt(wh({ here: 'town', job, inDay: true, errand: true })) === 'On an errand in Town' && txt(wh({ here: 'town', site: 'town' })) === 'Building in Town');
  check('39g. KWCast.whereabouts(id) gives both; the People list and the profile say it', /whereabouts: id => \{/.test(E) && /return \{ \.\.\.w, text: whereLine\(c\) \};/.test(E) && /where: c => \{ const C = global\.KWCast, w = C && C\.whereabouts \? C\.whereabouts\(c\.id\) : null; return w \? w\.text : ''; \}/.test(FJ)
    && /<span class="kwf-pwhere">\$\{esc\(where\)\}<\/span>/.test(FJ) && /function cpNowHtml\(c\)/.test(CJ) && /KWCast\.activity \? KWCast\.activity\(c\.id\) : null/.test(CJ));
  const row = e2 => e2;
  void row;
  // The working day.
  const rt = C._routine(7, 3);
  check('39h. the working day is from its start to its end, breaks included', C._inWorkDay(rt, rt.breaks[0][0] + 0.01) && !C._atWork(rt, rt.breaks[0][0] + 0.01) && C._inWorkDay(rt, rt.start) && !C._inWorkDay(rt, rt.end) && !C._inWorkDay(rt, rt.start - 0.01));
  check('39i. which part of town someone is in goes by the working day, not the spell of work: a break no longer sends an Outskirts worker to Town', /function atJob\(c\) \{/.test(E) && /return inWorkDay\(routine\(Number\(c\.id\), k\.day\), k\.hour\);/.test(E)
    && /if \(atJob\(c\)\) return areaOf\(c, builtArea\);/.test(E) && /if \(b !== 'town' && b !== HOOD\) working\.push\(\{ id: c\.id \}\); else if \(b === 'town'\) inTown\+\+;/.test(E));
  check('39j. a break out of town is spent beside the workplace: within 150 px of the door, or at a bench within 300 px (about a third of the time)', C.BREAK.R === 150 && C.BREAK.D === 60 && C.BREAK.SPOT === 0.35 && C.BREAK.REACH === 300
    && /if \(workKey\(v\) && S\.area !== 'town' && !inHood\(\) && S\.event !== 'festival' && S\.phase !== 'night' && inWorkDay\(routine\(v\.id, gameClock\(\)\.day\), gameClock\(\)\.hour\)\) \{/.test(E)
    && /nearSpots\(d, \(SPOTS\[S\.area\] \|\| \[\]\)\.map\(px\)\.concat\(S\.propSpots \|\| \[\]\), 2, BREAK\.REACH\)/.test(E));
  // The tag, the call to the door, and back in.
  const tagFn = E.slice(E.indexOf('  function showTag(c, door, w) {'), E.indexOf('  function clearTag() {')), call = E.slice(E.indexOf('  function callToDoor(id, key, centre) {'), E.indexOf('  // ── Town-wide events'));
  check('39k. the tag: a button over the door with their first name and why they are there; the building glows', /el\.className = 'kwv-here';/.test(tagFn) && /el\.style\.top = Math\.round\(door\.y - FIND\.TAG_UP\) \+ 'px';/.test(tagFn)
    && /w\.how === 'home' \? 'is at home' : w\.key && w\.key === ROLE_BUILDING\[c\.role\] \? 'is at work here' : 'is in here'/.test(tagFn) && /door\.btn\.classList\.add\('kwh-located'\)/.test(tagFn) && /\.kwh-btn\.kwh-located \{ filter: drop-shadow/.test(CSS) && /#settlement-view \.kwv-here \{/.test(CSS));
  check('39l. the tag goes when pressed, after 20 s, when they come out by themselves, on the next search, and with the scene', C.FIND.TAG_MS === 20000 && /el\.addEventListener\('click', e => \{ e\.stopPropagation\(\); clearTag\(\); callToDoor\(id, key, false\); \}\);/.test(tagFn)
    && /if \(now >= t\.until \|\| \(v && v\.state !== 'gone' && v\.state !== 'indoors'\)\) clearTag\(\);/.test(E) && /S\.ready = false;\s+clearTag\(\);/.test(E) && /if \(M\.v\) deselect\(true, true\);\s+clearTag\(\);/.test(E));
  check('39m. called to the door: someone the scene has indoors comes out; someone it does not have joins it there; both are marked to go back', /v = make\(c, \{ x: d\.x, y: d\.y \}, true\);\s+v\.back = \{ key: d\.key, until: now \+ BACK\.STAY, off: true \};/.test(call)
    && /v\.back = \{ key: v\.inside, until: v\.until, off: !!v\.off, offAt: v\.offAt \};\s+comeOut\(v, now\);/.test(call) && /select\(v, false\)/.test(call) && /const q = doorSpot\(d, othersOf\(v\)\);/.test(call));
  check('39n. let go, they go back in: the first thing they do next is walk back through that door', /if \(v\.back && S\.event !== 'raid'\) \{\s+const d = doorOf\(v\.back\.key\) \|\| S\.exits\.find\(e => e\.key === v\.back\.key\);\s+if \(d\) \{ walkTo\(v, \{ x: d\.x, y: d\.y \}, d\.key\); return; \}/.test(E)
    && E.indexOf('if (v.back && S.event !== \'raid\')') < E.indexOf('const owls = S.owls.size'));
  check('39o. back in: the rest of the stay they had (never under 8 s), and off stage again if that is where they were', C.BACK.MIN === 8000 && C.BACK.STAY === 60000
    && /if \(v\.back\.key === key\) \{ v\.until = Math\.max\(now \+ BACK\.MIN, v\.back\.until \|\| 0\); if \(v\.back\.off\) \{ v\.off = true; v\.offAt = v\.back\.offAt \|\| now; \} \}\s+v\.back = null;/.test(E));
  check('39p. Who\'s here: a name shows the name tag over the door, as Locate does; the player calls them from it (step 35)', /showTag\(c, door, w\);   \/\/ \(the same from a building's Who's here/.test(E) && !/opts\.call/.test(E) && /C\.find\(id, \{ centre: false \}\)/.test(BJ));
  check('39q. Locate waits for the cast of the part of town it has gone to', /S\.ready = true;/.test(E) && /shown: !!\(S\.shown && S\.ready && S\.layer && !S\.paused && V\(\) && V\(\)\.meta\)/.test(E));
  // Starred citizens.
  const P = C._pickCast, mk = (id, o) => Object.assign({ id, stage: 'adult', family_id: id }, o || {});
  const all = Array.from({ length: 30 }, (_, i) => mk(i + 1, { starred: i === 27 || i === 28 }));
  const base = { cap: 14, area: 'town', areaOf: () => 'town', rand: C._seeded(3), keep: Array.from({ length: 14 }, (_, i) => i + 1) };
  const got = P(all, Object.assign({ stars: 10 }, base));
  check('39r. starred citizens in this part of town are always in the cast, before whoever is out already (two of those step off for them)', got.includes(28) && got.includes(29) && got.length === 14 && got.filter(id => id <= 14).length === 12);
  check('39s. at most `stars` of them (10 on a desktop, 4 on a phone: the cap less four), lowest ids first; none without it', P(all.map(c => Object.assign({}, c, { starred: true })), Object.assign({ stars: 10 }, base, { keep: [] })).slice(0, 10).join() === '1,2,3,4,5,6,7,8,9,10'
    && !P(all, base).includes(28) && /stars: cap - WORK\.FRONT,/.test(E) && C.WORK.FRONT === 4);
  check('39t. a starred citizen in another part of town is not brought across; rotation never steps one off; starring looks at the cast again', !P(all, Object.assign({ stars: 10 }, base, { areaOf: c => (c.id === 28 ? 'outskirts' : 'town') })).includes(28)
    && /!v\.child && !moments\.includes\(v\.id\) && !v\.c\.starred/.test(E) && /\(c\.starred \? '\*' : ''\)/.test(E));
  check('39ta. a starred citizen who found no room when the cast was chosen is tried again at the next look (every 5 s)', /if \(signature\(cits\(\)\) !== S\.sig \|\| starMissing\(\)\) recast\(false\);/.test(E)
    && /\(S\.want \|\| \[\]\)\.some\(id => st\.has\(id\) && !present\(id\) && !S\.pending\.has\(id\)\)/.test(E));
  // The quick fade between parts of town.
  check('39u. another part of town: nine dark bars cross the scene out of step, cover it, and go on off the other side, in under two seconds; the scene changes while it is covered', (() => {
    const W = { BARS: 9, IN: 340, OUT: 340, STAGGER: 220, HOLD: 80, WAIT: 450 };
    return /var SV_WIPE = \{ BARS: 9, IN: 340, OUT: 340, STAGGER: 220, HOLD: 80, WAIT: 450, ORDER: \[0, 5, 2, 7, 3, 8, 1, 6, 4\],/.test(SV) && W.IN + W.STAGGER + W.WAIT + W.OUT + W.STAGGER + 50 < 2000
      && /w\.phase = 'out';\s+var at = Date\.now\(\);\s+if \(w\.before\) \{[^\n]*\}\s+_svDoSwitch\(w\.area, w\.where\);/.test(SV) && /\}, SV_WIPE\.IN \+ SV_WIPE\.STAGGER \+ 20\);/.test(SV) && /#settlement-view \.sv-wipe i \{ position: absolute; left: -1%; width: 102%; color: #120b06; background: currentColor;/.test(CSS) && !/sv-area-fade/.test(SV + CSS);
  })());
  check('39ua. the bars come from the side the player is going towards (the Outskirts are to the right, the Neighbourhood to the left) and leave by the other', /var SV_AREA_AT = \{ neighbourhood: -1, town: 0, outskirts: 1 \};/.test(SV) && /var rtl = \(SV_AREA_AT\[area\] \|\| 0\) > \(SV_AREA_AT\[_svActiveArea\] \|\| 0\);/.test(SV)
    && /var from = 'translateX\(' \+ \(rtl \? 102 : -102\) \+ '%\)', to = 'translateX\(' \+ \(rtl \? -102 : 102\) \+ '%\)';/.test(SV));
  check('39ub. no bars under reduced motion, with Home shut, for a redraw of the same part, or when a panel must open at once; asked again while covering, it opens on the newest place', /!changed \|\| !_svOpen \|\| !root \|\| still \|\| document\.hidden \|\| window\._svNoWipe \|\| \(opts && opts\.instant\) \|\| !root\.animate/.test(SV)
    && /if \(_svWipe && _svWipe\.phase === 'in'\) \{ _svWipe\.area = area; _svWipe\.where = where;/.test(SV) && /_svSwitchArea\(slot\.area, false, undefined, \{ instant: true \}\);/.test(SV));
  // The profile.
  const cv = { console, Math, JSON, Number, String, Array, Object, Promise, document: { addEventListener() {}, querySelector: () => null, getElementById: () => null }, window: {}, localStorage: { getItem: () => null, setItem() {} } };
  const cut = (from, to) => CJ.slice(CJ.indexOf(from), CJ.indexOf(to));
  vm.createContext(cv); vm.runInContext('const TRAIT_ICONS = { strong: "strong" }, TRAIT_LABELS = { strong: "Strong" }; let TRAIT_DEFS = null;' + cut('const _cpEsc =', '// The definitions arrived after') + cut('function cpTabLabel(', 'const STAT_LABELS = {') + '; this.chip = traitChipHtml; this.tab = cpTabLabel;', cv);
  const chip = cv.chip('strong', { strong: { label: 'Strong', desc: 'Built like an oak.', does: ['+3 Strength', '-2 Agility'] } });
  check('39v. a trait says what it is and what it does, on the chip (a phone has no hover) and on hover', /<div class="cp-trait-desc">Built like an oak\.<\/div>/.test(chip) && /<li class="cp-does-good">\+3 Strength<\/li><li class="cp-does-bad">-2 Agility<\/li>/.test(chip)
    && /title="Built like an oak\. · \+3 Strength · -2 Agility"/.test(chip) && /tabindex="0"/.test(chip));
  check('39w. before the definitions arrive a chip is the name alone, and they are fetched once', /<div class="cp-trait-name">Strong<\/div>/.test(cv.chip('strong', null)) && !/cp-trait-does/.test(cv.chip('strong', null)) && /apiFetch\('\/api\/citizens\/meta\/traits'\)/.test(CJ)
    && /if \(visibleTraits\.length && !TRAIT_DEFS\) loadTraitDefs\(\)\.then\(ok => \{ if \(ok\) refreshTraitChips\(c\.id\); \}\);/.test(CJ));
  const t0 = cv.tab('book', 'Career'), t1 = cv.tab('book', 'Career', '1 perk point to spend');
  check('39x. every profile tab is its picture over its word; something waiting there is a small pulsing mark that takes no room', /^<span class="cp-tab-i" aria-hidden="true"><\/span><span class="cp-tab-l">Career<\/span>$/.test(t0) && /cpTabLabel\('book', 'Career'/.test(CJ) && /<span class="cp-tab-i" aria-hidden="true">\$\{_cpIco\(icon\)\}<\/span>/.test(CJ) && /<span class="cp-tab-new" role="img" aria-label="New: 1 perk point to spend"/.test(t1)
    && /\.cp-tab \{ position: relative; display: inline-flex; flex-direction: column; align-items: center;/.test(MC) && /\.cp-tab-new \{\s+position: absolute;/.test(MC) && /animation: cpTabNew 1\.6s ease-out infinite;/.test(MC) && !/cr-tab-dot"><\/span>'\s*:\s*''\}<\/button>/.test(CJ.slice(CJ.indexOf('cp-tabs'), CJ.indexOf('cp-tab-overview">'))));
  check('39y. the Career tab says what is waiting: a path to choose, or perk points to spend', /c\.career && c\.career\.fork_ready \? 'A path to choose' : c\.career && c\.career\.points_free \? `\$\{c\.career\.points_free\} perk point/.test(CJ));
  check('39z. the Locate button on a profile has its own colour (it inherited none and came out dark); the dim lines on Traits and Scars are readable', /\.cp-locate \{\s+flex: none;\s+display: inline-flex; align-items: center; gap: 5px;\s+color: #e6c878;/.test(MC) && /\.cp-no-traits \{\s+font-size: 0\.78rem;\s+color: rgba\(214,190,130,0\.72\);/.test(MC) && /\.cp-hidden-note \{\s+font-size: 0\.78rem;\s+color: rgba\(214,190,130,0\.72\);/.test(MC));
  check('39za. the old roster\'s buttons open the People tab (Assign a Tavernkeep, Choose a builder, First steps, Manage Citizens)', /global\.openPeople = opts => people\(opts \|\| \{\}\);/.test(FJ) && /const people = \(opts = \{\}\) => open\(\{ tab: 'people', filter: 'all', \.\.\.opts \}\);/.test(FJ)
    && /\(window\.openPeople \|\| openAllCitizens\)\(\)/.test(read('js/tavern.js')) && /global\.openPeople\(\)/.test(read('js/construction.js')) && /global\.openPeople \? global\.openPeople\(\)/.test(read('js/first-steps.js')) && /\(window\.openPeople \|\| openAllCitizens\)\(\)/.test(read('js/main.js')));
}

console.log('40. One place at a time (HOME_SCENE.md build step 33, 2026-12-09)');
{
  const E = read('js/villager-engine.js'), NJ = read('js/neighbourhood.js');
  const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, Date, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e.window = e; vm.createContext(e); vm.runInContext(E, e);
  const C = e.KWCast, fp = C._freePlace, P = C.PLACE, MIN = 60000;
  const share = ph => { let n = 0; for (let id = 1; id <= 400; id++) for (let k = 0; k < 10; k++) if (fp(id, k * P.MS, ph) === 'town') n++; return n / 4000; };
  check('40a. the rest of the time (off work, no job, children, elders) is spent out in Town or at home: about 6 in 10 out by day, 7 in the evening, 5 at dawn, 1 in 25 at night', P.OUT.day === 0.6 && P.OUT.dusk === 0.7 && P.OUT.dawn === 0.5 && P.OUT.night === 0.04
    && Math.abs(share('day') - 0.6) < 0.04 && Math.abs(share('dusk') - 0.7) < 0.04 && Math.abs(share('night') - 0.04) < 0.02, [share('day'), share('dusk'), share('night')].map(x => x.toFixed(2)).join(' '));
  check('40b. for twenty minutes at a time, the same on a reload', P.MS === 20 * MIN && fp(7, 5 * MIN, 'day') === fp(7, 5 * MIN, 'day') && Array.from({ length: 40 }, (_, i) => fp(3, i * MIN / 2, 'day')).filter((x, i, a) => i && x !== a[i - 1]).length <= 1);
  const flips = id => { for (let m = 0; m < 60; m++) if (fp(id, m * MIN, 'day') !== fp(id, (m + 1) * MIN, 'day')) return m; return -1; };
  check('40c. each person\'s twenty minutes start at their own minute, so people come and go one at a time, not all together', new Set(Array.from({ length: 60 }, (_, i) => Math.floor((Math.imul(i + 1, 2654435761) >>> 0) % P.MS / MIN))).size >= 15 && new Set([1, 2, 3, 4, 5, 6, 7, 8].map(flips)).size >= 5 && /\(Math\.imul\(n, 2654435761\) >>> 0\) % PLACE\.MS/.test(E));
  check('40d. whoever is out in Town at night was out in the evening too (nobody comes out at nightfall)', Array.from({ length: 300 }, (_, i) => i + 1).every(id => fp(id, 0, 'night') !== 'town' || fp(id, 0, 'dusk') === 'town'));
  check('40e. one answer for everyone, whichever part is showing: with the builders; as last seen (that holds even in the working day); in the working day at the workplace; else by the stretch', /function basePlace\(c\) \{\s+if \(isBuilder\(c\) && siteArea\(\)\) return siteArea\(\);/.test(E) && /if \(atJob\(c\)\) return areaOf\(c, builtArea\);/.test(E)
    && /return freePlace\(id, clockMs\(\), S\.phase\);/.test(E) && /if \(seen\) \{[^\n]+\}\n    if \(atJob\(c\)\) return areaOf\(c, builtArea\);/.test(E) && !/if \(inHood\(\)\) return out;/.test(E) && /const whereIs = c => placeOf\(c\), whereNow = c => placeOf\(c\);/.test(E));
  check('40f. a child is where a parent with time for them is', /if \(isChild\(c\)\) \{ const p = parentsOf\(c\)\.map\(pid => cits\(\)\.find\(x => Number\(x\.id\) === pid\)\)\.find\(x => x && living\(x\) && !awayOf\(x\) && !isChild\(x\) && !atJob\(x\)\); if \(p\) return basePlace\(p\); \}/.test(E));
  check('40g. the Neighbourhood\'s door in Town is the way home, not a room: whoever walks in is in the Neighbourhood for six minutes at least, and gone from Town', P.HOME_MS === 6 * MIN
    && /S\.seen\.set\(v\.id, \{ area: HOOD, until: now \+ PLACE\.HOME_MS \}\);[\s\S]{0,700}drop\(v\);\s+return;/.test(E) && /if \(seen\) \{ if \(performanceNow\(\) < seen\.until\) return seen\.area; S\.seen\.delete\(id\); \}/.test(E));
  check('40h. nobody starts a visit to Town inside that door; someone new to Town who was at home comes out of it; else someone at work there comes out of their workplace', /const rooms = S\.area === 'town' \? S\.doors\.filter\(q => q\.key !== 'neighbourhood'\) : S\.doors;/.test(E)
    && /const fromHome = S\.area === 'town' && before\.get\(id\) === HOOD \? doorOf\('neighbourhood'\) : null;/.test(E) && /fromHome \|\| \(atJob\(c\) && doorOf\(ROLE_BUILDING\[c\.role\]\)\) \|\| \(rooms\.length/.test(E));
  check('40i. someone with a moment open comes to Town and waits there, so they are met in one place (step 35: always Town)', /function pinMoments\(\) \{/.test(E) && /if \(c && living\(c\) && !awayOf\(c\)\) S\.pin\.set\(id, 'town'\);/.test(E) && /for \(const id of \[\.\.\.S\.pin\.keys\(\)\]\) if \(!ids\.has\(id\)\) S\.pin\.delete\(id\);/.test(E)
    && /const pin = S\.pin && S\.pin\.get\(id\);\s+if \(pin\) return pin;/.test(E) && (E.match(/pinMoments\(\);/g) || []).length === 2);
  check('40j. Who\'s here at the Neighbourhood\'s door in Town lists everyone who is at home', /if \(key === 'neighbourhood' && S\.area === 'town'\) return cits\(\)\.filter\(c => living\(c\) && !awayOf\(c\) && placeOf\(c\) === HOOD\)/.test(E));
  check('40k. Locate on someone at home goes into the Neighbourhood, to the quarter their house is in, with the view on the house and its window shut; a house in another quarter than the one on screen is elsewhere too',
    /const at = w\.area === HOOD && inHood\(\) && !here && !livesHere\(c\) \? 'another quarter' : w\.area;/.test(E) && /if \(target && !opts\.quiet\) openHouse\(target\.id\);/.test(NJ) && /call\('_svSwitchArea', AREA, true, focus \? lay\.at\(focus\.plot\)\.x : lay\.w \/ 2, \{ then: \(\) => \{/.test(NJ));
  {
    const wh = C._whereabouts, job = { key: 'workshop', area: 'town' };
    check('40la. the words follow the place: seen going home on a break is at home, not at work; held in the Outskirts by a moment after work is in the Outskirts', wh({ here: 'town', job, inDay: true, house: 3, place: 'neighbourhood' }).how === 'home'
      && wh({ here: 'town', job, inDay: true, house: 3, place: 'town' }).key === 'workshop' && wh({ here: 'town', job: { key: 'farm', area: 'outskirts' }, inDay: false, house: 3, place: 'outskirts' }).area === 'outskirts'
      && wh({ here: 'town', job: { key: 'farm', area: 'outskirts' }, inDay: true, house: 3, place: 'town' }).how === 'about');
  }
  check('40lb. someone still on the way in (walking home from the signpost) is waited for: no name tag on a house they have not reached', C._findNext({ shown: true, present: false, area: 'neighbourhood', at: 'neighbourhood', door: true, pending: true }) === 'wait'
    && C._findNext({ shown: true, present: false, area: 'neighbourhood', at: 'neighbourhood', door: true }) === 'tag' && C._findNext({ shown: true, present: false, area: 'town', at: 'neighbourhood', door: false, pending: true }) === 'travel');
  check('40lc. someone called to the door and let go walks straight back in: nobody stops them for a chat', /\(v\.state === 'idle' \|\| v\.state === 'walk'\) && !v\.goal && !v\.back && v\.partner == null/.test(E));
  check('40l. Follow goes home with them by the same way', /followNote\(t === 'outskirts' \? 'Walked out to the Outskirts' : t === 'town' \? 'Walked back to town' : 'Went home'\);\s+goTo\(t, c\);/.test(E));
}

console.log('41. A smoother change of scene, and asleep at home (HOME_SCENE.md build step 34, 2026-12-09)');
{
  const E = read('js/villager-engine.js'), SV = read('js/settlement-view.js'), CSS = read('css/home-scene.css');
  check('41a. the bars leave only once the new part is drawn: its pictures in view decoded, then two frames; never sooner than HOLD, never later than WAIT', /function _svWhenDrawn\(root, cb\) \{/.test(SV)
    && /return im\.decode\(\)\.catch\(/.test(SV) && /var frames = function\(\) \{ raf\(function\(\) \{ raf\(function\(\) \{ cb\(\); \}\); \}\); \};/.test(SV)
    && /w\.cap = setTimeout\(leave, SV_WIPE\.WAIT\);/.test(SV) && /w\.t = setTimeout\(leave, Math\.max\(0, SV_WIPE\.HOLD - \(Date\.now\(\) - at\)\)\);/.test(SV) && !/requestIdleCallback/.test(SV.slice(SV.indexOf('function _svWhenDrawn'), SV.indexOf('function _svWipeEnd'))));
  check('41b. they leave once, and a wipe cut short clears both its timers', /if \(left \|\| _svWipe !== w\) return;\s+left = true;/.test(SV) && /_svWipe = null;\s+clearTimeout\(w\.t\); clearTimeout\(w\.cap\);/.test(SV));
  check('41c. a bar answers the press at once and lands softly, then gathers speed as it leaves; each end has a soft lip', /EASE_IN: 'cubic-bezier\(\.25,\.6,\.3,1\)', EASE_OUT: 'cubic-bezier\(\.6,0,\.75,\.45\)'/.test(SV) && /easing: SV_WIPE\.EASE_IN, fill: 'both'/.test(SV) && /easing: SV_WIPE\.EASE_OUT, fill: 'both'/.test(SV)
    && /#settlement-view \.sv-wipe i::before \{ right: 100%; background: linear-gradient\(to left, currentColor, transparent\); \}/.test(CSS) && /#settlement-view \.sv-wipe \{[^}]*contain: strict;/.test(CSS));
  const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, Date, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e.window = e; vm.createContext(e); vm.runInContext(E, e);
  const sl = e.KWCast._sleepersBy, P = (house, place, out) => ({ house, place, out: !!out });
  const town = [P(1, 'neighbourhood'), P(1, 'neighbourhood'), P(2, 'neighbourhood', true), P(3, 'town'), P(null, 'neighbourhood'), P(4, 'outskirts')];
  check('41d. at night, in the Neighbourhood, each house with someone in bed has its count: not someone out of doors, out in Town, at work, or with no bed', sl(town, 'night', 'neighbourhood').get('house-1') === 2 && sl(town, 'night', 'neighbourhood').size === 1);
  check('41e. in Town the Neighbourhood\'s door answers for everyone asleep at home; the Outskirts have none', sl(town, 'night', 'town').get('neighbourhood') === 2 && sl(town, 'night', 'town').size === 1 && sl(town, 'night', 'outskirts').size === 0);
  check('41f. only at night', ['dawn', 'day', 'dusk'].every(ph => sl(town, ph, 'neighbourhood').size === 0));
  check('41g. the Zzz is kept in step: when the cast is made, every five seconds, when the time of day turns; it goes with the scene', /S\.ready = true;[^\n]*\n    syncSleep\(\);/.test(E) && /recast\(false\);\n      syncSleep\(\);/.test(E) && /syncGlow\(\);\n    syncSleep\(\);/.test(E) && /clearTag\(\);\n    clearSleep\(\);/.test(E)
    && /if \(!want\.has\(key\) \|\| !doorOf\(key\) \|\| el\.parentNode !== S\.layer\) \{ el\.remove\(\); S\.zzz\.delete\(key\); \}/.test(E));
  const hu = e.KWCast._housesUp;
  check('41i. at night a house is dark unless one of the household is still up and about outside it; by day and at dusk the windows follow the time of day', hu(town, 'night').has('house-2') && hu(town, 'night').size === 1 && hu(town, 'dusk') === null && hu(town, 'day') === null
    && /const dark = !!up && !up\.has\(d\.key\);/.test(E) && /const up = on && inHood\(\) \? housesUp\(people, S\.phase\) : null;/.test(E) && /if \(turned\) syncGlow\(\);/.test(E)
    && /#settlement-view \.kwh-asleep \.kwh-lit \{ opacity: 0; \}/.test(CSS) && /lit\.closest\('\.kwh-asleep'\)/.test(read('js/home-scene.js')));
  check('41j. someone with a moment open is not kept waiting for room in the cast, and is tried again if they were missed (step 35)', /const asked = new Set\(momentIds\(\)\.map\(Number\)\);/.test(E) && /\(onStage\(\) >= cap && !asked\.has\(id\)\)\) continue;/.test(E)
    && /const st = new Set\(cits\(\)\.filter\(c => c\.starred\)\.map\(c => Number\(c\.id\)\)\.concat\(momentIds\(\)\.map\(Number\)\)\);/.test(E));
  check('41h. it sits over the roof, never takes a click, each house in its own time, and is still under reduced motion', /el\.style\.top = Math\.round\(top \+ \(d\.y - top\) \* 0\.22\) \+ 'px';/.test(E) && /el\.style\.setProperty\('--kwv-zzz-d', -h \+ 'ms'\);/.test(E) && /el\.setAttribute\('aria-hidden', 'true'\);/.test(E)
    && /#settlement-view \.kwv-zzz \{ position: absolute; width: 0; height: 0; z-index: 1050; pointer-events: none; \}/.test(CSS) && /#settlement-view \.kwv-zzz i \{ position: static; animation: none; opacity: 0\.9; \}/.test(CSS));
}

// ── 42. Step 37: the tag takes its press, one rule for who is at home, pages, night talk, quarters, a home's name, the Right now line ──
console.log('42. Step 37');
{
  const E = read('js/villager-engine.js'), SV = read('js/settlement-view.js'), CSS = read('css/home-scene.css'), NJ = read('js/neighbourhood.js'), BJ = read('js/building-menu.js'), CJ = read('js/citizens.js'), MC = read('css/main.css'), WJ = read('js/window.js'), WC = read('css/window.css');
  const e = { console, Math, Map, Set, JSON, Number, String, Array, Object, Infinity, setTimeout, Date, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {} };
  e.window = e; vm.createContext(e); vm.runInContext(E, e);
  const C = e.KWCast;
  check('42a. the name tag over a door takes its own press (the Neighbourhood\'s layer passes presses through)', /#settlement-view \.kwv-here \{[^}]*pointer-events: auto;/.test(CSS));
  const ppl = [{ id: 1, name: 'Ada', house: 3, place: 'neighbourhood', out: false }, { id: 2, name: 'Bo', house: 3, place: 'neighbourhood', out: true }, { id: 3, name: 'Cy', house: 3, place: 'town', out: false },
    { id: 4, name: 'Di', house: 4, place: 'neighbourhood', out: false }, { id: 5, name: 'Ed', house: null, place: 'neighbourhood', out: false }];
  check('42b. who is in at home: lives there, is in the Neighbourhood and is not out of doors (pure)', C._inAtHome(ppl, 3).map(p => p.id).join() === '1' && C._inAtHome(ppl, '4').map(p => p.id).join() === '4' && C._inAtHome(ppl, 9).length === 0);
  check('42c. Zzz and Who\'s here count the same people: both read peopleNow(); a house\'s list adds everyone in at home', /function peopleNow\(\) \{/.test(E) && /const people = on \? peopleNow\(\) : \[\];/.test(E)
    && /for \(const p of inAtHome\(peopleNow\(\), key\.slice\(6\)\)\) if \(!seen\.has\(p\.id\)\) inn\.push\(\{ id: p\.id, name: p\.name, why: abed \? 'asleep' : 'at home' \}\);/.test(E));
  const g = { console, document: null }; g.window = g; vm.createContext(g); vm.runInContext(BJ, g);
  const many = Array.from({ length: 19 }, (_, i) => ({ id: i + 1, name: 'P' + String(i + 1).padStart(2, '0'), why: 'at home' }));
  const p0 = g.KWBuildingMenu._whoHtml('Neighbourhood', many, [], 0), p2 = g.KWBuildingMenu._whoHtml('Neighbourhood', many, [], 2), p9 = g.KWBuildingMenu._whoHtml('Neighbourhood', many, [], 9);
  const rows = h => (h.match(/data-kwb-cid=/g) || []).length;
  check('42d. a long Who\'s here list comes in pages of eight, with the page and the count between two arrows; a short one has no pager', rows(p0) === 8 && rows(p2) === 3 && rows(p9) === 3 && /1 of 3 · 19 people/.test(p0) && /3 of 3 · 19 people/.test(p2)
    && /data-kwb-pg="-1"[^>]*disabled/.test(p0) && /data-kwb-pg="1"[^>]*disabled/.test(p2) && !/kwb-who-pg/.test(g.KWBuildingMenu._whoHtml('Farm', many.slice(0, 8), [])) && /\.kwb-who-pg/.test(CSS));
  // Night: owls seek company now and then, and a chat can start, far less often than by day.
  const N = C.NIGHT, seq = xs => { let i = 0; return () => xs[i++ % xs.length]; };
  const owl = { owl: true, phase: 'night', company: [{ x: 300, y: 200 }], doors: [], exits: [], area: 'town' };
  let seek = null, alone = null;
  try { seek = C._chooseErrand(Object.assign({}, owl), seq([0.1, 0, 0.9])); alone = C._chooseErrand(Object.assign({}, owl, { company: [] }), seq([0.1, 0.5, 0.5])); } catch (err) { seek = null; }
  check('42e. at night someone still out walks over to another now and then (NIGHT.SEEK), stopping a step to one side', N && N.SEEK > 0 && N.SEEK < 1 && N.CHAT > 0 && N.CHAT < 0.5
    && /if \(mates\.length && r < NIGHT\.SEEK\)/.test(E) && /x: m\.x \+ \(rand\(\) < 0\.5 \? -NIGHT\.NEAR : NIGHT\.NEAR\), y: m\.y/.test(E) && (!seek || (seek.kind === 'ground' && Math.abs(seek.x - 300) === N.NEAR && seek.y === 200)));
  check('42f. a chat can start at night, at a fraction of the day\'s chance (NIGHT.CHAT); nothing bars it outright any more', /\(S\.phase === 'night' \? NIGHT\.CHAT : 1\)/.test(E) && !/S\.phase !== 'night' && !v\.child && live\(v\)/.test(E));
  // Another quarter.
  check('42g. another quarter changes as a part of town does: the bars cover, the street is drawn under them, and the people on it are cast again', /function goQuarter\(id\) \{/.test(NJ)
    && /call\('_svSwitchArea', AREA, true, 'start', \{ wipe: true, before: swap, then: recast \}\);/.test(NJ) && /var changed = area !== _svActiveArea \|\| !!\(opts && opts\.wipe\);/.test(SV) && /if \(w\.before\) \{ try \{ w\.before\(\); \}/.test(SV)
    && /quarterChanged: \(\) => \{ if \(!S\.shown \|\| !S\.layer \|\| !inHood\(\)\) return; remember\(\); clear\(\); S\.openedAt = performanceNow\(\); start\(\); \}/.test(E));
  // A home's own name.
  const h = { console, Math, Date, Map, Set, Promise, setTimeout, document: null }; h.window = h; vm.createContext(h); vm.runInContext(NJ, h);
  const KD = h.KWHood, np = KD.nameProblem;
  KD._state.data = { neighbourhoods: [{ id: 1, houses: [{ id: 1, name: 'Willow Hut #1', display: 'The Oakpaw home' }, { id: 2, name: 'Rose Cottage', display: 'Rose Cottage', custom_name: true }] }] };
  check('42h. a home\'s name is checked before it is sent: 2 to 30 letters, numbers, spaces, apostrophes, hyphens or full stops, with a letter in it (pure)', np('Rose Arbour', 1) === null && np('No. 4', 1) === null && np("Éclair’s Rest", 1) === null
    && /at least 2/.test(np('a', 1)) && /30 characters at most/.test(np('x'.repeat(31), 1)) && /letters, numbers/.test(np('<b>hi</b>', 1)) && /letters, numbers/.test(np('Home & Hearth', 1)) && /needs a letter/.test(np('1234', 1)) && KD.NAME.MAX === 30);
  check('42i. no two homes share a name, whatever the capitals (its own name is fine); an empty name is allowed: it gives the family\'s name back', /already has that name/.test(np('rose cottage', 1)) && /already has that name/.test(np('The Oakpaw Home', 2)) && np('Rose Cottage', 2) === null && np('', 1) === null && np('   ', 1) === null);
  check('42j. the pencil beside the home\'s name opens the box; the old "Its name" section is gone; the server\'s answer is shown when it refuses', /editTitle: \{\s+label: 'Rename this home', maxlength: NAME\.MAX,/.test(NJ) && /check: \(text, w\) => nameProblem\(text, w\.state\.id\),/.test(NJ) && /save: \(text, w\) => rename\(w\.state\.id, text\),/.test(NJ)
    && !/Its name/.test(NJ) && !/id="kwn-name"/.test(NJ) && /if \(!r\.ok\) \{ const j = await r\.json\(\)\.catch\(\(\) => \(\{\}\)\); return j\.error \|\| 'That name did not work\.'; \}/.test(NJ));
  check('42k. any window may have a title the player can change: a pencil, a box in its place, Enter saves, Escape puts the title back, nothing kept until check() and save() pass', /data-kww-act="edit-title"/.test(WJ) && /function editTitle\(w\) \{/.test(WJ)
    && /let problem = typeof E\.check === 'function' \? E\.check\(text, w\) : null;\s+if \(problem\) \{ say\(problem, true\); inp\.focus\(\); return; \}/.test(WJ) && /problem = typeof E\.save === 'function' \? await E\.save\(text, w\) : null;/.test(WJ)
    && /if \(w\.editing\) \{ e\.preventDefault\(\); e\.stopImmediatePropagation\(\); if \(!w\.saving\) endEdit\(w, true\); return; \}/.test(WJ) && /\.kww-titles\.is-editing \.kww-title-row, \.kww-titles\.is-editing \.kww-sub \{ display: none; \}/.test(WC) && /<symbol id="kw-i-pencil"/.test(read('index.html')));
  // The Right now line.
  const act = C._activityOf, nm = k => ({ tavern: 'Tavern', market: 'Market', farm: 'Farm', smithy: 'Smithy' }[k] || null), tx = (p) => act(p, nm).text;
  check('42l. what someone is doing, in words: talking with a name, working, asleep at home at night, in the Tavern, at a shop, visiting (pure)', tx({ state: 'chat', with: 'Hazel' }) === 'Talking with Hazel' && tx({ state: 'idle' }) === 'Thinking'
    && tx({ state: 'indoors', key: 'house-3', own: 'house-3', night: true }) === 'Asleep at home' && tx({ state: 'indoors', key: 'house-3', own: 'house-3' }) === 'At home' && tx({ state: 'indoors', key: 'tavern' }) === 'Drinking in the Tavern'
    && tx({ state: 'indoors', key: 'tavern', child: true }) === 'In the Tavern' && tx({ state: 'indoors', key: 'market' }) === 'Visiting the Market' && tx({ state: 'indoors', key: 'house-9', own: 'house-3' }) === 'Visiting a friend'
    && tx({ state: 'indoors', key: 'house-9', own: 'house-3', kin: true }) === 'Visiting family' && tx({ state: 'indoors', key: 'smithy', work: 'smithy', inDay: true }) === 'Working at the Smithy' && tx({ state: 'work', line: 'Working in the field', work: 'farm' }) === 'Working in the field at the Farm');
  check('42m. walking says where to; someone not in the scene is read from their day; someone away says so', tx({ state: 'walk', key: 'tavern' }) === 'Walking to the Tavern' && tx({ state: 'walk', key: 'house-3', own: 'house-3' }) === 'Walking home' && tx({ state: 'walk', night: true }) === 'Out for a night walk'
    && tx({ state: 'leave', to: 'outskirts' }) === 'Walking to the Outskirts' && tx({ state: null, own: 'house-3', night: true, w: { how: 'home' } }) === 'Asleep at home' && tx({ state: null, work: 'farm', inDay: true, w: { how: 'in', key: 'farm' } }) === 'Working at the Farm'
    && tx({ state: null, w: { how: 'about', area: 'town', errand: true } }) === 'On an errand in Town' && tx({ state: null, w: { how: 'about', area: 'town' } }) === 'Out in Town' && act({ away: { icon: 'map', label: 'On expedition' } }, nm).text === 'Away: On expedition'
    && act({ state: 'chat', with: 'Hazel' }, nm).icon === 'chat' && act({ state: 'indoors', key: 'house-3', own: 'house-3', night: true }, nm).icon === 'sleep');
  check('42n. the profile: the facts one to a line (partner, parents, home), then Right now on a line of its own with Locate; the line keeps up while the profile is open', /<div class="cp-about">\s+\$\{factsHtml\}\s+\$\{cpNowHtml\(c\)\}\s+<\/div>/.test(CJ)
    && /<span class="cp-now-lbl">Right now<\/span>/.test(CJ) && /function cpNowWatch\(\) \{/.test(CJ) && /if \(inner && inner !== el\.innerHTML\) el\.innerHTML = inner;/.test(CJ) && /\.cp-fact \{\s+display: grid; grid-template-columns: 22px 1fr;/.test(MC) && /\.cp-now \{\s+display: flex; align-items: center; gap: 12px;/.test(MC)
    && !/cp-housing|cp-partner|cp-parents|cp-where/.test(CJ + MC));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
