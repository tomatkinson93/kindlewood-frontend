'use strict';
// Zoom and keys on Home (js/settlement-view.js; docs/HOME_SCENE.md).
//   node verify/zoom_proofs.js
//   1. The sums: the least zoom, the stops, the snap, the point that stays put, the limits.
//   2. The world: drawn at fit × zoom, scrolls up and down when zoomed in, more sky when zoomed out.
//   3. Hands: pinch, Ctrl + wheel, drag, the two buttons.
//   4. Keys: which key does what, and when they rest.
//   5. Following up and down; Help; the icons.
require('./_icons');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
const check = (name, ok, extra) => { console.log((ok ? '  ✔ ' : '  ✘ ') + name + (extra ? ' — ' + extra : '')); ok ? pass++ : fail++; };

const S = read('js/settlement-view.js'), CSS = read('css/home-scene.css'), H = read('index.html'), HJ = read('js/help.js'), MAP = read('js/kwmap-core.js'), HS = read('js/home-scene.js');
// One function's source, by name.
const grab = name => { const i = S.indexOf('function ' + name + '('); if (i < 0) return ''; let d = 0; for (let k = S.indexOf('{', i); k < S.length; k++) { if (S[k] === '{') d++; else if (S[k] === '}' && !--d) return S.slice(i, k + 1); } return ''; };
const zoomLine = (S.match(/var SV_ZOOM = \{[\s\S]*?\};/) || [''])[0];
const bx = { Math, Number, isFinite };
vm.createContext(bx);
vm.runInContext(zoomLine + '\n' + ['_svZoomMin', '_svZoomClamp', '_svZoomStep', '_svZoomSnap', '_svZoomLift', '_svPanMaxY', '_svZoomWorldAt', '_svZoomScrollFor', '_svKeyAct', '_svSeeShift', '_svClampPan'].map(grab).join('\n'), bx);
const Z = vm.runInContext('SV_ZOOM', bx);
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

console.log('1. The sums');
check('1a. the zoom goes from three quarters to twice the size, in stops of a quarter (then a half)', Z.MIN === 0.75 && Z.MAX === 2 && Z.STEPS.join() === '0.75,1,1.25,1.5,2');
check('1b. never so far out that the world is narrower than the view: a wide screen stops sooner, and a view wider than the world stays at 1×',
  bx._svZoomMin(1064, 2600, 1) === 0.75 && near(bx._svZoomMin(2300, 2600, 1), 2300 / 2600) && bx._svZoomMin(3000, 2600, 1) === 1 && near(bx._svZoomMin(1000, 2600, 0.5), 1000 / 1300) && bx._svZoomMin(390, 2600, 1) === 0.75);
check('1c. a zoom is kept inside its limits; nonsense is 1×', bx._svZoomClamp(3, 0.75, 2) === 2 && bx._svZoomClamp(0.1, 0.75, 2) === 0.75 && bx._svZoomClamp(1.3, 0.75, 2) === 1.3 && bx._svZoomClamp(NaN, 0.75, 2) === 1 && bx._svZoomClamp('x', 0.75, 2) === 1 && bx._svZoomClamp(-2, 0.75, 2) === 1);
check('1d. a key or a button goes to the next stop, from anywhere in between, and stops at the ends',
  bx._svZoomStep(1, 1, 0.75, 2) === 1.25 && bx._svZoomStep(1.25, 1, 0.75, 2) === 1.5 && bx._svZoomStep(1.5, 1, 0.75, 2) === 2 && bx._svZoomStep(2, 1, 0.75, 2) === 2
  && bx._svZoomStep(1.37, 1, 0.75, 2) === 1.5 && bx._svZoomStep(1.37, -1, 0.75, 2) === 1.25 && bx._svZoomStep(1, -1, 0.75, 2) === 0.75 && bx._svZoomStep(0.75, -1, 0.75, 2) === 0.75);
check('1e. where the least zoom is not a stop (a wide screen), it is the last stop down', bx._svZoomStep(1, -1, 0.88, 2) === 0.88 && bx._svZoomStep(0.88, 1, 0.88, 2) === 1 && bx._svZoomStep(1, -1, 1, 2) === 1);
check('1f. a pinch or the wheel that ends within 0.05 of a stop lands on it; otherwise it stays where it is', Z.SNAP === 0.05 && bx._svZoomSnap(1.04) === 1 && bx._svZoomSnap(0.96) === 1 && bx._svZoomSnap(1.52) === 1.5 && bx._svZoomSnap(1.37) === 1.37 && bx._svZoomSnap(1.97) === 2);
{
  // What is under the pointer stays under it: 1× to 2× about (600, 500) with the view at 600 along.
  const p = bx._svZoomWorldAt(600, 500, 600, 0, 1, 0);
  const to = bx._svZoomScrollFor(p.x, p.y, 600, 500, 2, 0);
  const back = bx._svZoomWorldAt(600, 500, to.left, to.top, 2, 0);
  check('1g. zoom is about a point: the place in the world under it is the same before and after', p.x === 1200 && p.y === 500 && to.left === 1800 && to.top === 500 && back.x === 1200 && back.y === 500);
  // Zoomed out the world sits lower (its foot on the scene's foot): the sum allows for it.
  const lift = bx._svZoomLift(800, 0.75), q = bx._svZoomWorldAt(300, 500, 100, 0, 0.75, lift), t2 = bx._svZoomScrollFor(q.x, q.y, 300, 500, 1.5, 0), b2 = bx._svZoomWorldAt(300, 500, t2.left, t2.top, 1.5, 0);
  check('1h. zoomed out, the world is put down by the height it has lost (so its foot stays on the scene\'s foot), and the point still holds', lift === 200 && bx._svZoomLift(800, 1) === 0 && bx._svZoomLift(800, 1.5) === 0 && near(b2.x, q.x, 1e-6) && near(b2.y, q.y, 1e-6));
}
check('1i. zoomed in, the view goes down by the height gained and no further; at 1× and below not at all', bx._svPanMaxY(800, 2) === 800 && bx._svPanMaxY(800, 1.25) === 200 && bx._svPanMaxY(800, 1) === 0 && bx._svPanMaxY(800, 0.75) === 0);
check('1j. sideways the pan keeps to the world at the drawn size (twice as far at 2×)', bx._svClampPan(9999, 1400, 2600 * 2) === 3800 && bx._svClampPan(-5, 1400, 2600 * 2) === 0 && bx._svClampPan(500, 1400, 2600 * 0.75) === 500 && bx._svClampPan(900, 1400, 2600 * 0.75) === 550);

console.log('2. The world');
check('2a. the world is drawn at the fit for the screen\'s height times the zoom; the fit itself is as before', /_svScale = _svFitScale \* _svZoom;/.test(grab('_svFit')) && /_svFitScale = _svScaleFor\(h\);/.test(grab('_svFit'))
  && /world\.style\.height = plain \? '' : Math\.round\(h \/ _svFitScale\) \+ 'px';/.test(grab('_svFit')));
check('2b. zoomed in, the track is taller than the scene and the scene scrolls up and down too (only then)', /tr\.style\.height = _svZoom > 1 \? Math\.round\(h \* _svZoom\) \+ 'px' : '';/.test(grab('_svFit')) && /sc\.classList\.toggle\('sv-zoomed', _svZoom > 1\)/.test(grab('_svFit'))
  && /\.sv-scene\.sv-zoomed \{ overflow-y: auto; overscroll-behavior: contain; \}/.test(CSS) && /\.sv-scene \{ cursor: grab; overflow-x: auto; overflow-y: hidden;/.test(CSS));
check('2c. zoomed out, the world is put down onto the scene\'s foot, and a strip of the sky\'s top colour shows above it for each time of day, under the night overlay',
  /'translate\(0px,' \+ lift \+ 'px\) '/.test(grab('_svFit')) && /sv-bd sv-bd-up/.test(S) && /\.sv-bd-up \{[^}]*bottom: 100%;[^}]*z-index: -5;[^}]*background: #8fc4f2;/.test(CSS)
  && ['dawn', 'dusk', 'night'].every(p => new RegExp('data-phase="' + p + '"\\] \\.sv-bd-up \\{ background: #[0-9a-f]{6}; \\}').test(CSS)) && /#settlement-view \.sv-night \{ top: -50%; \}/.test(CSS));
check('2d. the zoom is never past what this view allows: fitting again (a resize, the town card opening) brings it back inside', /_svZoom = _svZoomClamp\(_svZoom, _svZoomMin\(_svSeenW\(\), _svWorldW\(\), _svFitScale\), SV_ZOOM\.MAX\);/.test(grab('_svFit')));
check('2e. setting the zoom keeps the point, clamps both ways, moves the far strips and marks the buttons; the other parts of town keep their middles',
  /_svZoomScrollFor\(p\.x, p\.y, ax, ay, _svScale, _svZoomLift\(h, _svZoom\)\)/.test(grab('_svZoomSet')) && /sc\.scrollLeft = Math\.round\(_svClampPan\(to\.left, seen, _svWorldW\(\) \* _svScale\)\)/.test(grab('_svZoomSet'))
  && /sc\.scrollTop = Math\.round\(Math\.max\(0, Math\.min\(_svPanMaxY\(h, _svZoom\), to\.top\)\)\)/.test(grab('_svZoomSet')) && /_svOnScroll\(\);\s*_svZoomMark\(\);/.test(grab('_svZoomSet'))
  && /a !== _svActiveArea && _svPanX\[a\] != null/.test(grab('_svZoomSet')));
check('2f. the zoom is kept on this device, and read once when Home first fits', /KEY: 'kw_home_zoom_v1'/.test(zoomLine) && /localStorage\.setItem\(SV_ZOOM\.KEY/.test(grab('_svZoomSave')) && /localStorage\.getItem\(SV_ZOOM\.KEY\)/.test(grab('_svZoomLoad')) && /_svZoomLoad\(\);/.test(grab('_svFit')));
check('2g. a step glides for a moment; with reduced motion it is there at once', /prefers-reduced-motion: reduce/.test(grab('_svZoomGlide')) && /if \(still \|\| [^\n]*\{ _svZoomSet\(z1, ax, ay\); _svZoomSave\(\); return; \}/.test(grab('_svZoomGlide')) && Z.MS > 0 && Z.MS <= 250);
check('2h. the villager menu keeps its size on screen whatever the zoom; the page tells the styles the zoom', /\.kwv-radial \{ transform: scale\(calc\(1 \/ var\(--sv-zoom, 1\)\)\); \}/.test(CSS) && /setProperty\('--sv-zoom', String\(_svZoom\)\)/.test(grab('_svFit')));
check('2i. zoomed in, how far down the view is stays the same from one part of town to the next and on coming back to Home; the first time it is on the houses, not the sky',
  /_svPanY = Math\.max\(0, Math\.min\(1, sc\.scrollTop \/ my\)\)/.test(grab('_svOnScroll')) && /\(y == null \? SV_ZOOM\.GROUND : y\) \* _svPanMaxY/.test(grab('_svPanArea')) && Z.GROUND === 0.75
  && /y: sc \? sc\.scrollTop : 0/.test(HS) && /if \(sc && t\.y\) sc\.scrollTop = t\.y;/.test(HS));

console.log('3. Hands');
check('3a. two fingers: a pinch zooms about the point between them, and the browser is told not to scroll or zoom the page meanwhile',
  /e\.touches\.length !== 2/.test(grab('_svBindPinch')) && /if \(e\.cancelable\) e\.preventDefault\(\);/.test(grab('_svBindPinch')) && /\{ passive: false \}/.test(grab('_svBindPinch'))
  && /_svZoomSet\(pinch\.z \* m\.d \/ pinch\.d, m\.x, m\.y, pinch\.p\)/.test(grab('_svBindPinch')));
check('3b. lifting the fingers is no click, and the zoom lands on a stop if it is close to one', /_svPanned = true;/.test(grab('_svBindPinch')) && /_svZoomSettle\(true\)/.test(grab('_svBindPinch')) && /_svZoomSnap\(_svZoom\)/.test(grab('_svZoomSettle')));
check('3c. Ctrl or ⌘ with the wheel (a trackpad pinch is the same) zooms about the pointer, a little per turn, and never zooms the page',
  /if \(e\.ctrlKey \|\| e\.metaKey\) \{[\s\S]{0,200}e\.preventDefault\(\);/.test(S) && /_svZoomSet\(_svZoom \* Math\.exp\(-d \* SV_ZOOM\.WHEEL\), e\.clientX - r\.left, e\.clientY - r\.top\)/.test(S)
  && Z.WHEEL * Z.WHEEL_MAX <= 0.35 && Z.WHEEL * Z.WHEEL_MAX >= 0.15);
check('3d. Safari\'s own pinch events are answered too', /addEventListener\('gesturechange'/.test(grab('_svBindPinch')) && /g0 \* \(e\.scale \|\| 1\)/.test(grab('_svBindPinch')));
check('3e. the mouse drags the view up and down as well once zoomed in; at 1× only sideways, as before', /dy = _svZoom > 1 \? e\.clientY - press\.y : 0;/.test(S) && /if \(_svZoom > 1\) sc\.scrollTop = press\.top - dy;/.test(S) && /sc\.scrollLeft = press\.start - dx;/.test(S));
check('3f. two buttons in the corner of the view, with names and the keys in their hints; greyed at the ends; out of the way of a villager\'s menu and of a photo',
  /class="sv-zoom-btn" data-zoom="in" aria-label="Zoom in" title="Zoom in \(\+\)"/.test(grab('_svZoomHtml')) && /data-zoom="out" aria-label="Zoom out"/.test(grab('_svZoomHtml')) && /role="group" aria-label="Zoom"/.test(grab('_svZoomHtml'))
  && /\+ _svZoomHtml\(\)/.test(S) && /out\.disabled = lo;/.test(grab('_svZoomMark')) && /inn\.disabled = hi;/.test(grab('_svZoomMark'))
  && /#settlement-view:has\(\.kwv-radial\) \.sv-zoom \{ opacity: 0; pointer-events: none; \}/.test(CSS) && /body\.kw-photo #settlement-view \.sv-zoom \{ display: none; \}/.test(CSS));
check('3g. the buttons are big enough for a finger (44 px on a phone, 40 with a mouse) and show focus', /\.sv-zoom-btn \{ width: 40px; height: 40px;/.test(CSS) && /body\.kw-shell #settlement-view \.sv-zoom-btn \{ width: 44px; height: 44px; \}/.test(CSS) && /\.sv-zoom-btn:focus-visible \{ outline:/.test(CSS));

console.log('4. Keys');
const act = k => bx._svKeyAct(k);
check('4a. W A S D and the up and down arrows move the view (left and right arrows are the older handler)', act('a') === 'left' && act('D') === 'right' && act('w') === 'up' && act('ArrowUp') === 'up' && act('S') === 'down' && act('ArrowDown') === 'down'
  && act('ArrowLeft') === '' && /_svPanBy\(e\.key === 'ArrowLeft' \? -240 : 240, true\)/.test(S) && Z.PAN === 240);
check('4b. + and - zoom (= and _ too, so Shift does not matter); 0 goes back to 1×', act('+') === 'in' && act('=') === 'in' && act('-') === 'out' && act('_') === 'out' && act('0') === 'reset'
  && /act === 'reset'\) _svZoomBy\(0\)/.test(grab('_svZoomKey')) && /dir \? _svZoomStep\(_svZoom, dir, _svZoomFloor\(\), SV_ZOOM\.MAX\) : 1/.test(grab('_svZoomBy')));
check('4c. Home and End jump to the ends of the street', act('Home') === 'start' && act('End') === 'end' && /act === 'start'\) _svPanTo\(0, true\)/.test(grab('_svZoomKey')) && /act === 'end'\) _svPanTo\(_svWorldW\(\) \* _svScale, true\)/.test(grab('_svZoomKey')));
check('4d. T, O and H go to Town, the Outskirts and the homes, the way the signposts do; 1 to 5 stay the places and N stays Names', act('t') === 'town' && act('O') === 'outskirts' && act('h') === 'homes'
  && ['1', '2', '3', '4', '5', 'n', 'N'].every(k => act(k) === '') && /_svSwitchArea\('outskirts', false, 'start'\)/.test(grab('_svZoomKey')) && /KWHood\.open\(\)/.test(grab('_svZoomKey'))
  && /_svActiveArea === 'outskirts' \? 'end' : 0\.68 \* SV_WORLD_W/.test(grab('_svZoomKey')));
check('4e. the keys rest while typing, in a menu or a dialog, with a window open, with Ctrl, ⌘ or Alt held, and when Home is not showing',
  /if \(!_svOpen \|\| e\.defaultPrevented \|\| e\.ctrlKey \|\| e\.metaKey \|\| e\.altKey\) return;/.test(grab('_svZoomKey')) && /INPUT\|TEXTAREA\|SELECT/.test(grab('_svZoomKey')) && /isContentEditable/.test(grab('_svZoomKey'))
  && /\[role="menu"\], \[role="dialog"\]/.test(grab('_svZoomKey')) && /KWWindow\.isOpen\(\)/.test(grab('_svZoomKey')) && /KWDialog\.isOpen\(\)/.test(grab('_svZoomKey')) && /KWA11y\.topmost\(\)/.test(grab('_svZoomKey')));
check('4f. up and down do nothing (and are left to the page) when there is nothing above or below to see', /if \(!\(_svZoom > 1\)\) return;/.test(grab('_svZoomKey')));
check('4g. the map under Home leaves + - and 0 alone while Home shows', /Home is showing over the map: its scene zooms with these keys instead\.\s*if \(typeof window\._svIsOpen === 'function' && window\._svIsOpen\(\)\) return;\s*if \(e\.key === '\+'/.test(MAP));
check('4h. any other key is nobody\'s', ['x', 'Enter', ' ', 'Escape', 'Tab', 'q', 'e'].every(k => act(k) === ''));

console.log('5. Following up and down; Help; the icons');
check('5a. someone picked or located with room for their menu above: the view moves just enough; someone already in view is left alone', Z.SEE_TOP === 170 && Z.SEE_FOOT === 70
  && bx._svSeeShift(60, 200, 800, false) === -110 && bx._svSeeShift(300, 440, 800, false) === 0 && bx._svSeeShift(700, 840, 800, false) === 110 && bx._svSeeShift(100, 760, 800, false) === -70);
check('5b. someone followed is kept near the middle, a little below it', near(bx._svSeeShift(100, 240, 800, true), 170 - 440, 1e-6) && near(bx._svSeeShift(370, 510, 800, true), 0, 1e-6));
check('5c. it runs only while Home shows zoomed in, eases like the sideways follow, and lets go while a finger or the mouse is on the scene',
  /if \(!_svOpen \|\| !\(_svZoom > 1\)\) return;/.test(grab('_svSeeTick')) && /sc\.scrollTop \+= d \* Math\.min\(1, dt \/ 220\)/.test(grab('_svSeeTick')) && /\|\| _svSee\.hold\) return;/.test(grab('_svSeeTick'))
  && /_svSee\.hold = true/.test(grab('_svSeeBind')) && /C\.following/.test(grab('_svSeeEl')) && /C\.selected/.test(grab('_svSeeEl')) && /\.kwv-here/.test(grab('_svSeeEl')));
{
  const w = { console, document: { getElementById: () => null } };
  w.window = w; vm.createContext(w); vm.runInContext(HJ, w);
  const home = w.KWHelp.TOPICS.find(t => t.id === 'home'), text = home ? home.body.replace(/<[^>]+>/g, '') : '';
  check('5d. Help\'s Home topic says how to zoom and which keys do what, in plain words', /Pinch with two fingers/.test(text) && /Ctrl \(or ⌘\)/.test(text) && /W A S D/.test(text) && /\+ and - zoom/.test(text) && /0 goes back to the normal size/.test(text)
    && /Home and End jump/.test(text) && /T, O and H go to Town, the Outskirts and the homes/.test(text) && /N shows or hides the names/.test(text) && !/—/.test(text));
}
check('5e. the two buttons are drawn icons from the sprite, in its style', ['zoom-in', 'zoom-out'].every(n => new RegExp('<symbol id="kw-i-' + n + '" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">[^\\n]*class="kw-w"').test(H))
  && /KWIcon\.html\(n\)/.test(grab('_svZoomHtml')));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
