'use strict';
// The life cycle in the client (docs/PHASE_1_LIFE_CYCLE.md §6). Step 2:
// ages and stages from the server, the settlement panel's counts and beds.
//   node verify/life_proofs.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
// Dev Tools' markup lives in kindlewood-server since Phase 4 step 5 (served to
// admins only, GET /api/dev-tools): reading the page includes it when the server
// repo is beside this one; without it, checks about Dev Tools are skipped (verify/_devmarkup.js).
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8') + (f === 'index.html' ? '\n' + require('./_devmarkup').devMarkup() : '');
let pass = 0, fail = 0;
const check = require('./_devmarkup').devAware((name, ok, extra) => { console.log((ok ? '  ✔ ' : '  ✘ ') + name + (extra ? ' — ' + extra : '')); ok ? pass++ : fail++; });
const ICONS = read('js/icons.js');   // the drawn icons, for the sandboxes below
const C = read('js/citizens.js'), M = read('js/main.js'), G = read('js/game.js');

console.log('1. Stage tags (js/citizens.js)');
{
  const src = /\/\/ Life stage from the server[\s\S]*?\nfunction _stageTag[\s\S]*?\n\}/.exec(C);
  check('1a. _stageTag exists', !!src);
  const w = {}; vm.createContext(w); vm.runInContext(src ? src[0] : '', w);
  const t = c => w._stageTag(c), s = c => w._stageTag(c, true);
  check('1b. youths, elders and children get a tag; adults none', /Youth</.test(t({ stage: 'youth' })) && /Elder</.test(t({ stage: 'elder' })) && /Child</.test(t({ stage: 'child' })) && t({ stage: 'adult' }) === '');
  check('1c. the short form for list rows is lower case', />youth</.test(s({ stage: 'youth' })));
  check('1d. the profile, the citizen list and the All Citizens table show it', (C.match(/_stageTag\(c/g) || []).length >= 3);
  check('1e. ages come from the server (life.age is the computed age; no client-side age maths)', /c\.life\?\.age/.test(C) && !/born_at\)\s*\/\s*\(?\s*28/.test(C));
}

console.log('2. The settlement panel (js/main.js)');
{
  check('2a. counts use the server\'s stage', /const stageOf\s+= c => c\.stage \|\|/.test(M));
  check('2b. the dead are left out', /const living\s+= citizens\.filter\(c => stageOf\(c\) !== 'deceased'\)/.test(M));
  check('2c. Children, Youths, Adults and Elders', /sett-stat-key">Children</.test(M) && /sett-stat-key">Youths</.test(M) && /sett-stat-key">Adults</.test(M) && /sett-stat-key">Elders</.test(M));
  check('2d. "Beds living/beds" from the settlement', /🛏 Beds <b>' \+ living\.length \+ '\/' \+ beds/.test(M) && /gameData\.settlement\.beds/.test(M));
  check('2e. the 5-minute sync keeps population and beds fresh', /gameData\.settlement\.beds = data\.settlement\.beds/.test(G));
}

console.log('3. Apprenticeship and elders (step 3)');
{
  const src = /\/\/ ── Apprenticeship \(youths[\s\S]*?\nfunction _apprenticeHtml[\s\S]*?\n\}\n/.exec(C);
  check('3a. _apprenticeHtml exists', !!src);
  const w = {
    KWCareers: { defs: () => ({ classes: { miner: { key: 'miner', label: 'Miner', icon: '⛏', assignable: true }, farmer: { key: 'farmer', label: 'Farmer', icon: '🌾', assignable: true }, merchant: { key: 'merchant', label: 'Merchant', icon: '⚖', assignable: false } } }),
      roleIcon: () => '⛏', roleLabel: () => 'Miner' },
    citizensData: [{ id: 2, name: 'Moss <b>', role: 'miner', stage: 'adult', class_levels: { miner: 6 } }, { id: 3, name: 'Old Fern', role: 'miner', stage: 'elder' }, { id: 4, name: 'Kid', role: 'miner', stage: 'youth' }],
  };
  w.window = w; vm.createContext(w);
  vm.runInContext(src ? 'const _cpIco = n => "[" + n + "]";\n' + src[0] + '\nthis._apprenticeHtml = _apprenticeHtml;' : '', w);
  const h = w._apprenticeHtml({ id: 9, apprentice: { class_key: 'miner', chosen: false, mentor_id: 2, mentor_name: 'Moss <b>', rate: 1, level: 2, pct: 40, hint: 'Seems restless at the miner\'s work.' } });
  check('3b. shows the trade, level and progress', /Apprentice ⛏ Miner · Lv 2/.test(h) && /kw-bar"><span style="width:40%/.test(h));
  check('3c. says it follows a parent\'s trade, and who teaches them (escaped)', /Following a parent's trade/.test(h) && /Taught by <strong>Moss &lt;b&gt;<\/strong>/.test(h));
  check('3d. a trade picker with assignable trades only; the mentor picker lists adults and elders of that trade', /value="miner" selected/.test(h) && /value="farmer"/.test(h) && !/value="merchant"/.test(h)
    && /<option value="2">Moss &lt;b&gt; · Lv 6/.test(h) && /<option value="3">Old Fern/.test(h) && !/<option value="4">/.test(h));
  check('3e. the hint shows', /\[inspect\] Seems restless/.test(h));
  check('3f. both pickers post to the apprentice route', /setApprenticeship\(9, this\.value, null\)/.test(h) && /\/api\/citizens\/\$\{id\}\/apprentice/.test(C));
  const none = w._apprenticeHtml({ id: 9, apprentice: { class_key: null, rate: 0 } });
  check('3g. no trade yet: asks for one, no mentor picker', /Choose a trade…/.test(none) && !/aria-label="Mentor"/.test(none));
  const half = w._apprenticeHtml({ id: 9, apprentice: { class_key: 'miner', chosen: true, mentor_id: null, rate: 0.5 } });
  check('3h. without a mentor it says they learn at half the rate', /learning at half the rate/.test(half) && /Chosen by you/.test(half));
  check('3i. youths see it in place of the child-labour note; elders get a note', /c\.stage === 'youth' \? _apprenticeHtml\(c\)/.test(C) && /cp-elder-note">' \+ _cpIco\('owl'\) \+ ' An elder/.test(C));
}

console.log('4. Memorials and inheritances (step 4)');
{
  const L = read('js/life.js'), E = read('js/events.js'), H = read('index.html');
  const w = { console }; w.window = w; vm.createContext(w); vm.runInContext(ICONS, w);
  vm.runInContext(L, w);
  const open = w.KWLife._bodyHtml({ id: 1, name: 'Hazel <Ashby>', memorial: 'Hazel <Ashby> passed away peacefully at 78. They were head of the Ashby family.',
    inheritance: { status: 'open', heir_id: 3, default_heir_id: 3, settle_at: new Date(Date.now() + 5 * 3600e3).toISOString(), trade: 'miner', xp: 4000,
      items: ["Hazel's Iron Pick"], candidates: [{ id: 3, name: 'Rowan', relation: 'child', adult: true }, { id: 4, name: 'Tobias', relation: 'partner', adult: true }, { id: 5, name: 'Pip', relation: 'family', adult: false }] } });
  check('4a. the memorial line, escaped', /kwl-memorial">Hazel &lt;Ashby&gt; passed away peacefully at 78/.test(open));
  check('4b. the heirlooms are listed with what they do', /Hazel&#39;s Iron Pick/.test(open) && /\+5%, more with each generation/.test(open));
  check('4c. an heir picker: the default chosen, relations named, children marked', /<option value="3" selected>Rowan \(their child\)/.test(open) && /<option value="4">Tobias \(their partner\)/.test(open) && /Pip \(family, a child\)/.test(open));
  check('4d. "Pass them on now", and what happens if you do nothing (never punish being away)', /data-action="pass">Pass them on now/.test(open) && /If you do nothing, Rowan inherits in about 5 hours/.test(open));
  check('4e. the knowledge rule is explained when there is XP in a trade', /also learns a quarter of what they knew/.test(open));
  const done = w.KWLife._bodyHtml({ id: 1, name: 'Hazel', memorial: 'm', inheritance: { status: 'settled', heir_name: 'Rowan', items: [] } });
  check('4f. once settled it says who took them up', /Rowan took up their things/.test(done) && !/data-kwl="heir"/.test(done));
  check('4g. it is a KWWindow (size S) posting to the heir route', /KWWindow\.open\(\{/.test(L) && /size: 'S'/.test(L) && /\/api\/citizens\/\$\{id\}\/heir/.test(L));
  check('4h. memorial events open their notice', /type === 'memorial'/.test(E) && /KWLife\.onEvent\(memorial\)/.test(E) && /\/js\/life\.js\?v=/.test(H));
  check('4i. the dead are kept out of citizensData (no picker offers them)', /citizensData = all\.filter\(c => c\.life_stage !== 'deceased'\)/.test(C) && /citizensRemembered = all\.filter\(c => c\.life_stage === 'deceased'\)/.test(C));
  check('4j. a Remembered filter lists them, each opening the memorial', /cpanelFilter\('remembered',this\)" aria-label="Remembered"/.test(H) && /KWLife\.openMemorial\(\$\{c\.id\}\)/.test(C) && /their things wait for an heir/.test(C));
  check('4k. the profile shows heirlooms and their bonus', /function _heirloomsHtml/.test(C) && /\$\{_heirloomsHtml\(c\)\}/.test(C));
}

console.log('5. The Families screen (step 6)');
{
  const F = read('js/families.js'), A = read('js/away-report.js'), HL = read('js/help.js'), H = read('index.html');
  const w = { console }; w.window = w; vm.createContext(w); vm.runInContext(ICONS, w);
  vm.runInContext(F, w);
  const K = w.KWFamilies;
  const lines = K._linesHtml([
    { id: 7, name: 'Ash<by>', head: { id: 2, name: 'Tobias', age: 74 }, living: [{ id: 2, name: 'Tobias Ashby', stage: 'elder' }, { id: 3, name: 'Wren Ashby', stage: 'youth' }],
      stages: { adult: 0, elder: 1, youth: 1, child: 0 }, remembered: 2, generations: 3, heirlooms: [{ name: "Hazel's Iron Pick" }] },
    { id: 8, name: 'Bramble', head: null, living: [], stages: {}, remembered: 1, generations: 1, heirlooms: [] } ]);
  check('5a. a card per family: name (escaped), head, stages, remembered, heirlooms, generations', /The Ash&lt;by&gt; family/.test(lines) && /Head: <b>Tobias<\/b>, 74/.test(lines)
    && /1 elder · 1 youth/.test(lines) && /<svg class="kwi kwi-candle"[^>]*><use href="#kw-i-candle"><\/use><\/svg> 2 remembered/.test(lines) && /Hazel&#39;s Iron Pick/.test(lines) && /3 generations/.test(lines));
  check('5b. a line that has ended says so and is greyed', /kwf-gone/.test(lines) && /The line has ended/.test(lines));
  check('5c. cards open the family (data-action, no inline onclick)', /data-action="family" data-id="7"/.test(lines) && !/onclick=/.test(F));
  const tree = K._treeHtml({ family: { id: 7, name: 'Ashby', head_id: 2 }, partners: [{ id: 9, name: 'Moss Fern', stage: 'adult', age: 40, generation: 2, parent_ids: [], partner_id: 3, outsider: true, born_at: '2026-01-01' }],
    members: [{ id: 1, name: 'Hazel Ashby', stage: 'deceased', age: 76, generation: 1, parent_ids: [], partner_id: 2, born_at: '2025-01-01' },
              { id: 2, name: 'Tobias Ashby', stage: 'elder', age: 74, generation: 1, parent_ids: [], partner_id: 1, born_at: '2025-01-02' },
              { id: 3, name: 'Rowan Ashby', stage: 'adult', age: 40, generation: 2, parent_ids: [1, 2], partner_id: 9, born_at: '2025-06-01' }] });
  check('5d. the tree: a row per generation; partners side by side; the head marked', /Generation 1/.test(tree) && /Generation 2/.test(tree)
    && tree.indexOf('Hazel Ashby') < tree.indexOf('Tobias Ashby') && /Tobias Ashby <span class="kw-chip good">Head/.test(tree));
  check('5e. the dead are greyed and open their memorial; married-in partners shown', /kwf-deceased"? data-action="memorial" data-id="1"|kwf-deceased" data-action="memorial" data-id="1"/.test(tree) && /died at 76/.test(tree) && /married in/.test(tree));
  check('5f. parents named on each child', /child of Hazel &amp; Tobias/.test(tree));
  const ch = K._chronicleHtml([{ id: 5, kind: 'birth', text: 'Wren <was> born.', at: '2026-11-13T10:00:00Z' }], 4);
  check('5g. the chronicle: an icon per kind, escaped text, "Older entries" when there are more', /kwi-child/.test(ch) && !/🍼/.test(ch) && /Wren &lt;was&gt; born\./.test(ch) && /data-action="more"/.test(ch));
  check('5h. empty states say what will be kept', /Births, comings of age, partnerships and passings will be kept here/.test(K._chronicleHtml([], null)) && /No families yet/.test(K._linesHtml([])));
  check('5i. a large KWWindow with four tabs and a help topic', /size: 'L'/.test(F) && /key: 'lines'/.test(F) && /key: 'people'/.test(F) && /key: 'chronicle'/.test(F) && /key: 'remembered'/.test(F) && /help: 'families'/.test(F) && /id: 'families'/.test(HL));
  check('5j. it reads the families API', /\/api\/families'/.test(F) && /\/api\/families\/\$\{id\}`/.test(F) && /\/chronicle/.test(F));
  check('5k. opened from the citizens panel; the script is on the page', /onclick="KWFamilies\.open\(\)" aria-label="Families"/.test(H) && /\/js\/families\.js\?v=/.test(H));
  check('5l. the away report has a Families tab and summary line', /\['families', '👪', 'Families'\]/.test(A) && /line\('families', '👪', 'Families'/.test(A) && /families: \[\]/.test(A));
}

console.log('6. Dev Tools → Life (step 7)');
{
  const LA = read('js/life-admin.js'), H = read('index.html');
  const w = { console }; w.window = w; vm.createContext(w); vm.runInContext(ICONS, w);
  vm.runInContext(LA, w);
  const D = w.KWLifeDev;
  const st = D._statusHtml({ beds: { beds: 20, living: 18, free: 2 }, stages: { child: 3, youth: 2, adult: 11, elder: 2 }, working: 11, year_hours: 28,
    settler: { at: new Date(Date.now() + 50 * 3600e3).toISOString(), reason: 'the weekly settler' }, inheritances: [{ name: 'Hazel <A>', heir: 'Rowan', settle_at: new Date(Date.now() + 5 * 3600e3).toISOString() }],
    oldest: [{ id: 1, name: 'Old Fern', age: 74, chance: 0.18 }],
    couples: [{ a: { id: 2, name: 'Ada', age: 30 }, b: { id: 3, name: 'Bo', age: 31 }, children: 1, fertile: false, blockers: ['Their last child is still very young'] },
              { a: { id: 4, name: 'Cy', age: 20 }, b: { id: 5, name: 'Di', age: 21 }, children: 0, fertile: true, blockers: [] }] });
  check('6a. status: beds, stages, working adults, the next settler and why', /18\/20 \(2 free\)/.test(st) && /3 children · 2 youths · 11 adults · 2 elders/.test(st) && /in 2 days — the weekly settler/.test(st));
  check('6b. open inheritances (escaped) and the oldest with their odds', /Hazel &lt;A&gt; → Rowan/.test(st) && /Old Fern 74 · 18%/.test(st));
  check('6c. couples: who can have a child and what blocks the rest', /can have a child/.test(st) && /Their last child is still very young/.test(st));
  const ac = D._actionsHtml([{ id: 9, name: 'Wren', age: 9, stage: 'youth' }]);
  check('6d. actions: age the town, set a stage, a death of old age, a settler, settle inheritances', ['data-kwld="age"', 'data-kwld="stage"', 'data-kwld="death"', 'data-kwld="settler"', 'data-kwld="settle"'].every(x => ac.includes(x))
    && /<option value="9">Wren \(9, youth\)/.test(ac) && /value="elder"/.test(ac));
  const nu = D._numbersHtml([{ key: 'ADULT_FROM', label: 'Grown up at', desc: 'Age…', group: 'Ages', default: 12, min: 6, max: 25, step: 1, value: 10, changed: true }]);
  check('6e. the numbers: grouped, with bounds, the default, "changed", Save and Reset', /kwld-gname">Ages/.test(nu) && /min="6" max="25"/.test(nu) && /Default 12; 6–25/.test(nu) && /kwld-changed/.test(nu) && /data-kwld-save="ADULT_FROM"/.test(nu) && /data-kwld="reset"/.test(nu));
  check('6f. a Life tab in Dev Tools; the script is on the page; one click listener, no inline handlers inside', /cheatSwitchTab\('ct-life',this\);KWLifeDev\.open\(\)/.test(H) && /id="ct-life-body"/.test(H) && /\/js\/life-admin\.js\?v=/.test(read('js/dev-tools.js')) && /addEventListener\('click', onClick\)/.test(LA) && !/onclick=/.test(LA));
  check('6g. it talks to /api/life/admin', /'\/api\/life\/admin' \+ path/.test(LA) && ['/status', '/numbers', '/age', '/stage', '/death', '/settler', '/inheritances/settle', '/numbers/reset'].every(x => LA.includes(`'${x}'`)));
}

console.log('7. Families: lines of one folded away, a search and an order; the People tab (2026-12-07)');
{
  const F = read('js/families.js'), C = read('js/citizens.js'), CSS = read('css/window.css'), HL = read('js/help.js');
  const w = { console }; w.window = w; vm.createContext(w); vm.runInContext(ICONS, w);
  vm.runInContext(F, w);
  const K = w.KWFamilies;
  const m = (id, name, o = {}) => Object.assign({ id, name, stage: 'adult', age: 30, role: 'farmer' }, o);
  const fam = (id, name, living, o = {}) => Object.assign({ id, name, living, head: living[0] ? { id: living[0].id, name: living[0].name, age: living[0].age } : null, stages: { adult: living.length }, remembered: 0, generations: 1, heirlooms: [], founded_at: `2026-01-${String(id).padStart(2, '0')}` }, o);
  const lines = [
    fam(1, 'Ashby', [m(1, 'Tobias Ashby'), m(2, 'Wren Ashby')], { generations: 2 }),
    fam(2, 'Bramble', [m(3, 'Hazel Bramble'), m(4, 'Rowan Bramble'), m(5, 'Moss Bramble')]),
    fam(3, 'Cole', [m(6, 'Pip Cole', { age: 22, role: 'miner' })]),
    fam(4, 'Dunmore', [m(7, 'Ada Dunmore')], { remembered: 1 }),                  // one living, but a history: still a card
    fam(5, 'Elm', [m(8, 'Old Elm')], { heirlooms: [{ name: 'A pick' }] }),       // one living with an heirloom: a card
    fam(6, 'Fern', []),                                                          // ended
    ...Array.from({ length: 8 }, (_, i) => fam(10 + i, 'Solo' + i, [m(20 + i, `Solo${i} Lone`)])),
  ];
  const g = K._groupLines(lines, {});
  check('7a. a line of one (first generation, nobody remembered, nothing handed down) is not a card; one with a history is', g.singles.length === 9 && g.lines.map(f => f.id).join() === '2,1,4,5' && g.ended.map(f => f.id).join() === '6'
    && K._isSingle(lines[2]) && !K._isSingle(lines[3]) && !K._isSingle(lines[4]) && !K._isSingle(lines[0]));
  check('7b. the order: largest first (default), oldest first, by name, most generations', K._groupLines(lines, { sort: 'old' }).lines.map(f => f.id).join() === '1,2,4,5'
    && K._groupLines(lines, { sort: 'name' }).lines.map(f => f.name).join() === 'Ashby,Bramble,Dunmore,Elm' && K._groupLines(lines, { sort: 'gens' }).lines[0].id === 1 && K.LINE_SORTS.length === 4);
  check('7c. the search finds a family by its name or by anyone living in it, in every group', K._groupLines(lines, { q: 'bram' }).lines.map(f => f.id).join() === '2' && K._groupLines(lines, { q: ' WREN ' }).lines.map(f => f.id).join() === '1'
    && K._groupLines(lines, { q: 'pip' }).singles.map(f => f.id).join() === '3' && K._groupLines(lines, { q: 'fern' }).ended.length === 1);
  const html = K._linesHtml(lines, {});
  check('7d. above the list: a search and an order; a line saying how many of each', /data-kwf-q="lines"/.test(html) && /data-kwf-sort="lines"/.test(html) && /4 families · 9 on their own · 1 ended/.test(html));
  check('7e. more than six on their own: the group starts folded, with its count; a short group starts open', /data-key="singles" aria-expanded="false"/.test(html) && /On their own<\/span> <span class="kw-chip">9</.test(html) && !/kwf-single"/.test(html)
    && /data-key="ended" aria-expanded="true"/.test(html) && /The line has ended/.test(html) && K.FOLD_OVER === 6);
  const open = K._linesBodyHtml(lines, { open: { singles: true } });
  check('7f. unfolded: each is a small button that opens that person (name, stage, age, job), not a family card', (open.match(/class="kwf-single"/g) || []).length === 9 && /data-action="person" data-id="6"/.test(open) && /Pip Cole/.test(open) && /Adult, 22 · Miner/.test(open));
  check('7g. a search unfolds the groups it finds people in; the player\'s own choice wins', /class="kwf-single"/.test(K._linesBodyHtml(lines, { q: 'solo3' })) && !/class="kwf-single"/.test(K._linesBodyHtml(lines, { q: 'solo3', open: { singles: false } })));
  check('7h. nothing found: it says so', /No family or name matches “zzz”/.test(K._linesBodyHtml(lines, { q: 'zzz' })));
  check('7i. only the list is drawn again while typing (the field keeps the cursor); the fold is remembered', /data-kwf-list="lines"/.test(html) && /el\.innerHTML = tab === 'people' \? peopleBodyHtml\(townsfolk\(\), peopleOpts\(\)\) : linesBodyHtml\(st\.lines, st\.view\)/.test(F)
    && /addEventListener\('input'/.test(F) && /st\.view\.open\[k\] = el\.getAttribute\('aria-expanded'\) !== 'true'/.test(F));
  const tree = K._treeHtml({ family: { id: 7, name: 'Ashby', head_id: 2 }, partners: [], members: [
    { id: 1, name: 'Hazel Ashby', stage: 'deceased', age: 76, generation: 1, parent_ids: [], partner_id: 2, born_at: '2025-01-01' },
    { id: 2, name: 'Tobias Ashby', stage: 'elder', age: 74, generation: 1, parent_ids: [], partner_id: 1, born_at: '2025-01-02' }] });
  check('7j. the tree: a living person opens their profile (the dead still open their memorial); Enter and Space work on them', /data-action="person" data-id="2" role="button" tabindex="0"/.test(tree) && /data-action="memorial" data-id="1" role="button"/.test(tree)
    && /t\.matches\('\[role="button"\]\[data-action\]'\)\) \{ e\.preventDefault\(\); t\.click\(\); \}/.test(F));

  // People
  const P = [
    { id: 1, name: 'Wren Ashby', stage: 'adult', life_stage: 'adult', role: 'farmer', family_id: 1, house_id: 3, life: { age: 30, health: 90 }, happiness_computed: 80, career: { level: 4 } },
    { id: 2, name: 'Alder Cole', stage: 'adult', life_stage: 'adult', role: 'idle', family_id: 3, house_id: null, life: { age: 22, health: 25 }, happiness_computed: 40, career: { level: 1 } },
    { id: 3, name: 'Pip Ashby', stage: 'child', life_stage: 'child', role: 'idle', family_id: 1, house_id: 3, life: { age: 5, health: 100 }, happiness_computed: 95 },
    { id: 4, name: 'Old Elm', stage: 'elder', life_stage: 'adult', role: 'idle', family_id: 5, house_id: 4, life: { age: 68, health: 60 }, happiness_computed: 60, starred: true },
    { id: 5, name: 'Moss <b>Bramble', stage: 'adult', life_stage: 'adult', role: 'miner', family_id: 2, house_id: 4, life: { age: 41, health: 70 }, happiness_computed: 70, quest: true },
    { id: 6, name: 'Gone Fern', stage: 'deceased', life_stage: 'deceased', role: 'idle', family_id: 6 },
  ];
  const o = x => Object.assign({ families: { 1: 'Ashby', 2: 'Bramble', 3: 'Cole', 5: 'Elm' }, away: c => (c.quest ? { icon: 'battles', label: 'On Quest' } : null), roleLabel: r => r.charAt(0).toUpperCase() + r.slice(1),
    roleOptions: c => `<option value="${c.role}" selected>${c.role}</option><option value="idle">idle</option>` }, x);
  const ids = x => K._peopleList(P, o(x)).map(c => c.id).join();
  check('7k. the People list: the living only, starred first, then by name', ids({}) === '4,2,5,3,1');
  check('7l. orders: oldest, job, family, least happy, least healthy, highest level (the starred still first)', ids({ sort: 'age' }) === '4,5,1,2,3' && ids({ sort: 'sad' }) === '4,2,5,1,3' && ids({ sort: 'ill' }) === '4,2,5,1,3'
    && ids({ sort: 'level' }) === '4,1,2,5,3' && ids({ sort: 'family' }) === '4,1,3,5,2' && ids({ sort: 'job' }) === '4,1,2,3,5' && K.P_SORTS.length === 7);
  check('7m. the search reads the name, the job and the family', ids({ q: 'wren' }) === '1' && ids({ q: 'MINER' }) === '5' && ids({ q: 'ashby' }) === '3,1' && ids({ q: 'zzz' }) === '');
  check('7n. who is listed: no job (grown, not yet old, at home, idle), children, elders, no home, away', ids({ filter: 'idle' }) === '2' && ids({ filter: 'young' }) === '3' && ids({ filter: 'elder' }) === '4' && ids({ filter: 'homeless' }) === '2' && ids({ filter: 'away' }) === '5');
  const n = K._peopleCounts(P, o({}).away);
  check('7o. each choice shows how many; one with nobody in it is left out', n.all === 5 && n.idle === 1 && n.young === 1 && n.elder === 1 && n.homeless === 1 && n.away === 1
    && !/data-key="away"/.test(K._peopleHtml(P.filter(c => !c.quest), o({}))) && /data-key="away"[^>]*>Away <b>1<\/b>/.test(K._peopleHtml(P, o({}))));
  const ph = K._peopleHtml(P, o({}));
  check('7p. a row: a star, the person (their profile), their job, mood, health, Locate', /data-action="star" data-id="1" aria-pressed="false"/.test(ph) && /data-action="star" data-id="4" aria-pressed="true"/.test(ph) && /data-action="person" data-id="1"/.test(ph)
    && /Adult, 30 · Ashby family/.test(ph) && /title="Happiness"><svg class="kwi kwi-happy"[^>]*><use href="#kw-i-happy"><\/use><\/svg> 80%/.test(ph) && /title="Health"><svg class="kwi kwi-heart"[^>]*><use href="#kw-i-heart"><\/use><\/svg> 90%/.test(ph) && /data-action="find" data-id="1"/.test(ph));
  check('7q. a grown citizen at home has the job picker in the row; a child and someone away have words instead (and nobody away has Find)', /<select class="kwf-role" data-kwf-role="1"/.test(ph) && /<select class="kwf-role" data-kwf-role="4"/.test(ph)
    && !/data-kwf-role="3"/.test(ph) && /<svg class="kwi kwi-child"[^>]*><use href="#kw-i-child"><\/use><\/svg> Child/.test(ph) && !/data-kwf-role="5"/.test(ph) && /<svg class="kwi kwi-battles"[^>]*><use href="#kw-i-battles"><\/use><\/svg> On Quest/.test(ph) && !/data-action="find" data-id="5"/.test(ph));
  check('7r. names are escaped; someone with no home is marked; low health and mood are coloured', /Moss &lt;b&gt;Bramble/.test(ph) && !/Moss <b>Bramble/.test(ph) && /No home/.test(K._personRowHtml(P[1], o({}))) && /kwf-n-bad" title="Health"><svg class="kwi kwi-heart"[^>]*><use href="#kw-i-heart"><\/use><\/svg> 25%/.test(ph) && /kwf-n-bad" title="Happiness"><svg class="kwi kwi-happy"[^>]*><use href="#kw-i-happy"><\/use><\/svg> 40%/.test(ph));
  check('7s. the count: everyone, or "n of all" when fewer are listed', /5 people/.test(ph) && /1 of 5/.test(K._peopleHtml(P, o({ filter: 'idle' }))) && /Nobody matches “zzz”/.test(K._peopleHtml(P, o({ q: 'zzz' }))));
  check('7t. a job chosen in a row is the profile\'s own call; a star is the picker\'s own', /await updateCitizenRole\(id, role\)/.test(F) && /global\.KWCrew\.setStar\(id, !c\.starred\)/.test(F) && /else if \(role\) changeRole\(w, Number\(role\), t\.value\)/.test(F));
  check('7u. a profile opened from here closes this window and brings it back, where it was, when the profile closes', /st\.back = \{ tab: w\.state\.tab, family: w\.state\.familyId \|\| null \};\s+w\.close\(\);\s+openCitizenProfile\(Number\(id\)\);/.test(F)
    && /addEventListener\('kw:profile-close'/.test(F) && /if \(!b \|\| \(e\.detail && e\.detail\.movingOn\)\) return;\s+open\(\{ tab: b\.tab, family: b\.family \}\);/.test(F));
  check('7v. the profile says when it closes, and whether the player moved on (to their home, to the scene)', /new CustomEvent\('kw:profile-close', \{ detail: \{ id, movingOn: movingOn === true \} \}\)/.test(C) && (C.match(/closeCitizenProfile\(true\); KWHood\.open/g) || []).length === 2);
  check('7w. KWFamilies.open({ tab }) goes straight to a tab; the old stats table is one press away', /if \(opts\.tab && TABS\.some\(t => t\.key === opts\.tab\)\) w\.setTab\(opts\.tab\)/.test(F) && /data-action="table"/.test(ph) && /win\.close\(\); openAllCitizens\(\)/.test(F));
  check('7x. no inline handlers; phones stack the row; Help tells of the People tab', !/onclick=/.test(F) && /grid-template-areas: "star who who find" "job job mood health"/.test(CSS) && /Its <b>People<\/b> tab lists every citizen/.test(HL));
}

// ── 8. Needs you: who has no job, no home or is unhappy (2026-12-08) ──────
{
  console.log('\n8. Needs you');
  const F = read('js/families.js'), CX = read('js/context.js'), PL = read('js/places.js'), CCSS = read('css/context.css'), HL = read('js/help.js');
  const w = { console }; w.window = w; vm.createContext(w); vm.runInContext(ICONS, w);
  vm.runInContext(F, w);
  const K = w.KWFamilies;
  const c = (id, x) => Object.assign({ id, name: 'N' + id, stage: 'adult', life_stage: 'adult', role: 'farmer', house_id: 1, happiness_computed: 80, life: { age: 30, health: 90 } }, x);
  const T = [
    c(1, {}),                                                                             // fine
    c(2, { role: 'idle' }),                                                               // no job
    c(3, { house_id: null }),                                                             // no home
    c(4, { happiness_computed: 45, happiness_factors: [{ label: 'Winter blues', value: -5 }, { label: 'No housing', value: -15 }, { label: 'Has a partner', value: 8 }] }),   // unhappy
    c(5, { role: 'idle', house_id: null, happiness_computed: 30 }),                       // all three
    c(6, { stage: 'child', life_stage: 'child', role: 'idle' }),                          // a child: no job is not a need
    c(7, { stage: 'elder', role: 'idle' }),                                               // an elder with no job is at rest
    c(8, { role: 'idle', quest: true }),                                                  // away: busy
    c(9, { stage: 'deceased', life_stage: 'deceased', role: 'idle', house_id: null }),    // the dead need nothing
    c(10, { happiness_computed: 46 }),                                                    // just above the mark
  ];
  const away = x => (x.quest ? { label: 'On Quest' } : null);
  const of = id => K._needsOf(T.find(x => x.id === id), away).join();
  check('8a. the reasons: no job, no home, unhappy, in that order', K.NEEDS.map(n => n[0]).join() === 'idle,homeless,sad' && of(2) === 'idle' && of(3) === 'homeless' && of(4) === 'sad' && of(5) === 'idle,homeless,sad' && of(1) === '');
  check('8b. no job: grown and at home (an elder with no job is at rest and does not count; nor a child, someone away or the dead)', of(7) === '' && of(6) === '' && of(8) === '' && of(9) === '');
  check('8c. unhappy: at or under 45, where happiness turns red everywhere', K.SAD === 45 && of(4) === 'sad' && of(10) === '' && /happiness > 70 \? '#8ecf7e' : happiness > 45 \?/.test(C));
  const n = K._needs(T, away);
  check('8d. the count: each person once, however many reasons; and how many of each', n.total === 4 && n.by.idle === 2 && n.by.homeless === 2 && n.by.sad === 2 && K._needs([], away).total === 0 && K._needs(null).total === 0);
  const chip = K._needsChipHtml(n);
  check('8e. the line on Home: "Needs you 4" opens them all; each count opens its own list', /data-kwn="needs"[^>]*>.*Needs you <b>4<\/b>/.test(chip) && /data-kwn="idle"[^>]*>.*2 no job/.test(chip) && /data-kwn="homeless"[^>]*>.*2 no home/.test(chip) && /data-kwn="sad"[^>]*>.*2 unhappy/.test(chip)
    && (chip.match(/<button type="button"/g) || []).length === 4 && !/onclick=/.test(chip));
  check('8f. nobody in need: no line at all; a reason with nobody is left out', K._needsChipHtml(K._needs([T[0]], away)) === '' && K._needsChipHtml(null) === '' && !/data-kwn="sad"/.test(K._needsChipHtml(K._needs([T[1], T[2]], away))));
  const o = x => Object.assign({ away, roleLabel: r => r, roleOptions: x2 => `<option value="${x2.role}" selected>${x2.role}</option>` }, x);
  const ids = x => K._peopleList(T, o(x)).map(p => p.id).join();
  check('8g. the People list has the same people under "Needs you", and a list of the unhappy', ids({ filter: 'needs' }).split(',').length === 4 && ids({ filter: 'sad' }) === '4,5' && K.P_FILTERS[1][0] === 'needs' && K.P_FILTERS[1][1] === 'Needs you' && K.P_FILTERS.some(f => f[0] === 'sad' && f[1] === 'Unhappy'));
  check('8h. under "Needs you" they stand by what they need first (no job, no home, unhappy), then in the chosen order', ids({ filter: 'needs' }) === '2,5,3,4' && ids({ filter: 'needs', sort: 'sad' }) === '5,2,3,4');
  const pc = K._peopleCounts(T, away), ph = K._peopleHtml(T, o({ filter: 'needs' }));
  check('8i. its chip counts the same as the line on Home', pc.needs === n.total && pc.sad === n.by.sad && pc.idle === n.by.idle && pc.homeless === n.by.homeless && /kwf-chip-needs is-on" data-action="pfilter" data-key="needs" aria-pressed="true">Needs you <b>4<\/b>/.test(ph) && /4 of 9/.test(ph));
  const row = id => K._personRowHtml(T.find(x => x.id === id), o({ filter: 'needs' }));
  check('8j. a row says why on a line of its own: no home; unhappy and what weighs most (the largest minus the server gave)', /class="kwf-pwhy kwf-warn">No home<\/span>/.test(row(3)) && /class="kwf-pwhy kwf-warn">Unhappy: no housing<\/span>/.test(row(4)) && K._worstFactor(T[3]) === 'No housing' && K._worstFactor(T[0]) === ''
    && /class="kwf-pwhy kwf-warn">No home · Unhappy<\/span>/.test(row(5)));
  check('8k. no job is not said twice (the picker beside it reads so), and someone fine has no such line', !/kwf-pwhy/.test(row(2)) && /<select class="kwf-role" data-kwf-role="2"/.test(row(2)) && !/kwf-pwhy/.test(row(1)));
  check('8l. nobody in need: the list says so', /Nobody needs you just now/.test(K._peopleHtml([T[0]], o({ filter: 'needs' }))) && /data-key="needs"[^>]*>Needs you <b>0<\/b>/.test(K._peopleHtml([T[0]], o({ filter: 'needs' }))) && !/data-key="needs"/.test(K._peopleHtml([T[0]], o({}))));
  check('8m. KWFamilies.open({ tab, filter }) goes straight to a list, with the search cleared', /if \(opts\.filter && P_IS\[opts\.filter\]\) \{ st\.people\.filter = opts\.filter; st\.people\.q = ''; \}/.test(F) && /open\(\{ tab: 'people', filter: b\.getAttribute\('data-kwn'\) \}\)/.test(F));
  check('8n. the line sits by the town card on Home, and in the phone\'s Town window', /<div id="kwn-slot" class="kwc-fs-chip">\$\{global\.KWFamilies && global\.KWFamilies\.needsChipHtml \? global\.KWFamilies\.needsChipHtml\(\) : ''\}<\/div>/.test(CX)
    && /<div class="kwc-needs">/.test(CX) && /#kwn-slot:empty, \.kwc-needs:empty \{ display: none; \}/.test(CCSS));
  check('8o. it follows the citizens: js/citizens.js says when they change (a load, a new job), and the line is drawn again only if it says something new', /function renderCitizensList\(\) \{[\s\S]{0,260}document\.dispatchEvent\(new CustomEvent\('kw:citizens'\)\)/.test(C)
    && /addEventListener\('kw:citizens', \(\) => paintNeeds\(\)\)/.test(F) && /if \(!force && sig === needsWas\) return;/.test(F));
  check('8p. the People list open at the time counts again too, but not while a job picker in it is in use', /!\(at && at\.matches && at\.matches\('\.kwf-role'\)\)\) redrawList\(w\)/.test(F) && /chips\.innerHTML = filtersHtml\(townsfolk\(\), peopleOpts\(\)\)/.test(F));
  const chipHtml = PL.match(/const on = !!\(t\.on && t\.on\(\)\), n = t\.count \? Number\(t\.count\(\)\) \|\| 0 : 0;/);
  check('8q. on a phone the People chip carries the count and opens on that list', !!chipHtml && /count: \(\) => \(isPhone\(\) && global\.KWFamilies\.needsNow \? global\.KWFamilies\.needsNow\(\)\.total : 0\)/.test(PL) && /class="kwp-tool-n"/.test(PL)
    && /global\.KWFamilies\.open\(n \? \{ tab: 'people', filter: 'needs' \} : \{ tab: 'people' \}\)/.test(PL));
  check('8r. it asks the server nothing new, and Help tells of it', !/apiFetch|fetch\(/.test(F.slice(F.indexOf('// ── Needs you, on Home'), F.indexOf('// Home opens on one citizen'))) && /<b>Needs you<\/b>/.test(HL));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
