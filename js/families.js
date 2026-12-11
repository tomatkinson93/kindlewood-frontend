// ══════════════════════════════════════════════════════════════════════════
//  KWFamilies — the Families screen (docs/PHASE_1_LIFE_CYCLE.md §6).
//
//    KWFamilies.open()            a large window: family lines, the people,
//                                 the town's chronicle, and those remembered
//    KWFamilies.open({ family })  straight to one line: its tree and record
//    KWFamilies.open({ tab })     straight to a tab ('people': every citizen,
//                                 with their job to change in place)
//    KWFamilies.open({ tab: 'people', filter })   and to one of its lists
//                                 ('needs': everyone who needs the player)
//    KWFamilies.locate(id)        Home opens where that citizen is
//    KWFamilies.people(opts)      the People tab (what the old roster's buttons open now)
//    KWFamilies.needsChipHtml()   the "Needs you" line by the town card on
//                                 Home: how many have no job, no home or
//                                 are unhappy. Each count opens that list.
//
//  Family lines: lines of two or more (or with a history) are cards; people
//  who are a line of one are folded into one group; lines that have ended
//  into another. A search (family or name) and a sort.
//  People: one row per citizen: star, profile, job, mood, health, Find in
//  town. A search (name, job, family), filters and a sort. "Needs you"
//  lists those with no job, no home or unhappy, and says why on each row.
//
//  Built on KWWindow (js/window.js). Data: GET /api/families,
//  /api/families/:id and /api/families/:id/chronicle ('all' = the town).
// ══════════════════════════════════════════════════════════════════════════
(function (global) {
  'use strict';
  const ico = n => (n && global.KWIcon ? global.KWIcon.html(n) : '');   // a drawn icon by name (js/icons.js)
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const townSpecies = () => { const gd = global.gameData; return (gd && (gd.species || (gd.settlement && gd.settlement.species))) || 'Mice'; };
  const STAGE = { child: ['child', 'Child'], youth: ['sprout', 'Youth'], adult: ['', 'Adult'], elder: ['owl', 'Elder'], deceased: ['candle', 'Remembered'] };
  // → [the stage's icon as HTML, its word], or null for a stage we do not know.
  const stage = k => (STAGE[k] ? [ico(STAGE[k][0]), STAGE[k][1]] : null);
  const KIND = { birth: 'child', came_of_age: 'book', partnership: 'bond', death: 'candle', inheritance: 'key', settler: 'inventory', quest: 'quests', raid: 'clan', discovery: 'spark', craft: 'anvil', town: 'home' };

  const st = { lines: null, family: null, chronicle: { all: null }, more: {}, busy: false, error: null,
    view: { q: '', sort: 'size', open: {} },             // Family lines: search, order, which groups are unfolded
    people: { q: '', sort: 'name', filter: 'all' },      // People: search, order, who is listed
    back: null };                                         // where to come back to when a profile opened from here closes

  async function get(path) {
    const res = await global.apiFetch(path);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || 'Could not load that.');
    return d;
  }
  function when(at) {
    const d = new Date(at);
    return isNaN(d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }

  // ── Pure renderers (proofs use these) ───────────────────────────────────
  function stageCounts(s) {
    const parts = [];
    if (s.adult) parts.push(`${s.adult} adult${s.adult === 1 ? '' : 's'}`);
    if (s.elder) parts.push(`${s.elder} elder${s.elder === 1 ? '' : 's'}`);
    if (s.youth) parts.push(`${s.youth} youth${s.youth === 1 ? '' : 's'}`);
    if (s.child) parts.push(`${s.child} child${s.child === 1 ? '' : 'ren'}`);
    return parts.join(' · ');
  }
  const norm = t => String(t == null ? '' : t).trim().toLowerCase();
  const face = (size, cls, species) => (global.KWVillagers && global.KWVillagers.faceHtml ? global.KWVillagers.faceHtml(species || townSpecies(), size, cls || '') : '');
  const roleName = r => { const K = global.KWCareers; const l = K && K.roleLabel ? K.roleLabel(r) : null; return l || (r ? String(r).charAt(0).toUpperCase() + String(r).slice(1) : 'Idle'); };
  const optionsHtml = (list, on) => list.map(([k, l]) => `<option value="${k}"${k === on ? ' selected' : ''}>${esc(l)}</option>`).join('');

  // ── Family lines ────────────────────────────────────────────────────────
  const LINE_SORTS = [['size', 'Largest first'], ['old', 'Oldest first'], ['name', 'Name A to Z'], ['gens', 'Most generations']];
  const FOLD_OVER = 6;   // a group longer than this starts folded
  // A line of one: a single living person, first generation, nobody
  // remembered, nothing handed down. (Every settler founds one.)
  const isSingle = f => f.living.length === 1 && (f.generations || 1) <= 1 && !f.remembered && !(f.heirlooms || []).length;
  // What is listed, in three groups. o: { q, sort }. Pure.
  function groupLines(lines, o = {}) {
    const q = norm(o.q);
    const hit = f => !q || norm(f.name).includes(q) || f.living.some(m => norm(m.name).includes(q));
    const by = {
      size: (a, b) => b.living.length - a.living.length || a.id - b.id,
      old: (a, b) => new Date(a.founded_at || 0) - new Date(b.founded_at || 0) || a.id - b.id,
      name: (a, b) => norm(a.name).localeCompare(norm(b.name)) || a.id - b.id,
      gens: (a, b) => (b.generations || 1) - (a.generations || 1) || b.living.length - a.living.length || a.id - b.id,
    };
    const all = lines || [], list = all.filter(hit);
    return {
      q, total: all.length,
      lines: list.filter(f => f.living.length && !isSingle(f)).sort(by[o.sort] || by.size),
      singles: list.filter(isSingle).sort(o.sort === 'old' ? by.old : (a, b) => norm(a.living[0].name).localeCompare(norm(b.living[0].name)) || a.id - b.id),
      ended: list.filter(f => !f.living.length).sort(by.name),
    };
  }
  function cardHtml(f) {
    return `
      <button type="button" class="kw-box kwf-card${f.living.length ? '' : ' kwf-gone'}" data-action="family" data-id="${f.id}">
        <div class="kw-box-title">The ${esc(f.name)} family</div>
        <div class="kw-list-row-sub">${f.head ? `Head: <b>${esc(f.head.name)}</b>, ${f.head.age}` : f.living.length ? 'No grown head yet' : 'The line has ended'}</div>
        <div class="kwf-stages">${f.living.length ? esc(stageCounts(f.stages)) : ''}${f.remembered ? `${f.living.length ? ' · ' : ''}${ico('candle')} ${f.remembered} remembered` : ''}</div>
        <div class="kwf-names">${f.living.slice(0, 6).map(m => `<span class="kw-chip">${(stage(m.stage) || [''])[0]} ${esc(m.name.split(' ')[0])}</span>`).join(' ')}${f.living.length > 6 ? ` <span class="kw-chip">+${f.living.length - 6}</span>` : ''}</div>
        ${f.heirlooms.length ? `<div class="kwf-heir">${ico('key')} ${f.heirlooms.map(h => esc(h.name)).join(', ')}</div>` : ''}
        ${f.generations > 1 ? `<div class="kw-list-row-sub">${f.generations} generations</div>` : ''}
      </button>`;
  }
  // Someone who is a line of one: a small button that opens their profile.
  function singleHtml(f) {
    const m = f.living[0], [icon, label] = stage(m.stage) || ['', 'Adult'];
    return `<button type="button" class="kwf-single" data-action="person" data-id="${m.id}">${face(33)}<span class="kwf-ptext">`
      + `<span class="kwf-pname">${icon ? icon + ' ' : ''}${esc(m.name)}</span>`
      + `<span class="kw-list-row-sub">${label}${m.age != null ? ', ' + m.age : ''}${m.role && m.stage !== 'child' ? ' · ' + esc(roleName(m.role)) : ''}</span></span></button>`;
  }
  // A folded group: a heading that says how many, and unfolds.
  function foldHtml(key, title, note, n, open, inner) {
    return `<section class="kwf-group"><button type="button" class="kwf-fold" data-action="fold" data-key="${key}" aria-expanded="${open}">`
      + `<span class="kwf-fold-arrow" aria-hidden="true">${open ? '▾' : '▸'}</span><span class="kwf-fold-t">${esc(title)}</span> <span class="kw-chip">${n}</span>`
      + `<span class="kwf-fold-note">${esc(note)}</span></button>${open ? inner : ''}</section>`;
  }
  // The list under the search: cards, then the two folded groups.
  // o: { q, sort, open: { singles, ended } }. Pure.
  function linesBodyHtml(lines, o = {}) {
    const g = groupLines(lines, o), open = o.open || {};
    const isOpen = (key, n) => (open[key] != null ? !!open[key] : g.q ? true : n <= FOLD_OVER);
    if (!g.lines.length && !g.singles.length && !g.ended.length) return `<div class="kw-empty">No family or name matches “${esc(o.q || '')}”.</div>`;
    const sum = [g.lines.length ? `${g.lines.length} famil${g.lines.length === 1 ? 'y' : 'ies'}` : '', g.singles.length ? `${g.singles.length} on their own` : '', g.ended.length ? `${g.ended.length} ended` : ''].filter(Boolean).join(' · ');
    return `<div class="kwf-count">${sum}</div>`
      + (g.lines.length ? `<div class="kwf-cards">${g.lines.map(cardHtml).join('')}</div>` : '')
      + (g.singles.length ? foldHtml('singles', 'On their own', 'One person each. A partner or a child starts a family.', g.singles.length, isOpen('singles', g.singles.length),
        `<div class="kwf-singles">${g.singles.map(singleHtml).join('')}</div>`) : '')
      + (g.ended.length ? foldHtml('ended', 'Lines that have ended', 'Nobody living. Their record is kept.', g.ended.length, isOpen('ended', g.ended.length),
        `<div class="kwf-cards">${g.ended.map(cardHtml).join('')}</div>`) : '');
  }
  function linesHtml(lines, o = {}) {
    if (!lines) return '<div class="kw-empty">Gathering the families…</div>';
    if (!lines.length) return '<div class="kw-empty">No families yet. They begin with the townsfolk you have.</div>';
    return `<div class="kwf-bar"><input type="search" class="kwf-q" data-kwf-q="lines" placeholder="Search a family or a name" aria-label="Search a family or a name" value="${esc(o.q || '')}" autocomplete="off">`
      + `<label class="kwf-sort">Order <select data-kwf-sort="lines">${optionsHtml(LINE_SORTS, o.sort || 'size')}</select></label></div>`
      + `<div data-kwf-list="lines">${linesBodyHtml(lines, o)}</div>`;
  }

  // ── People ──────────────────────────────────────────────────────────────
  const P_FILTERS = [['all', 'Everyone'], ['needs', 'Needs you'], ['idle', 'No job'], ['homeless', 'No home'], ['sad', 'Unhappy'], ['young', 'Children'], ['elder', 'Elders'], ['away', 'Away']];
  const P_SORTS = [['name', 'Name A to Z'], ['age', 'Oldest first'], ['job', 'Job'], ['family', 'Family'], ['sad', 'Least happy first'], ['ill', 'Least healthy first'], ['level', 'Highest level first']];
  const ageOf = c => (c.life && c.life.age != null ? c.life.age : c.age != null ? c.age : 0);
  const moodOf = c => (c.happiness_computed != null ? c.happiness_computed : c.life && c.life.happiness != null ? c.life.happiness : 70);
  const healthOf = c => (c.life && c.life.health != null ? c.life.health : 100);
  const stageOf = c => c.stage || (c.life_stage === 'child' ? 'child' : 'adult');
  const young = c => stageOf(c) === 'child' || stageOf(c) === 'youth';
  const alive = c => !!c && c.life_stage !== 'deceased' && c.stage !== 'deceased';
  // Unhappy: at or under the mark where happiness turns red everywhere.
  const SAD = 45;
  const P_IS = {
    all: () => true,
    needs: (c, away) => needsOf(c, away).length > 0,
    // No job. Not an elder: someone old with no job is at rest, not waiting on
    // the player (they are still under Elders, and can be given work).
    idle: (c, away) => !young(c) && stageOf(c) !== 'elder' && (c.role || 'idle') === 'idle' && !away(c),
    young: c => young(c),
    elder: c => stageOf(c) === 'elder',
    homeless: c => !c.house_id,
    sad: c => moodOf(c) <= SAD,
    away: (c, away) => !!away(c),
  };
  // What needs the player: the reasons, most pressing kind of fix first (a
  // job and a home are one choice each; happiness has many causes).
  // [key, the words by the count, glyph, what the row says].
  const NEEDS = [['idle', 'no job', 'sleep', 'no job'], ['homeless', 'no home', 'nohome', 'No home'], ['sad', 'unhappy', 'sad', 'Unhappy']];
  const noAway = () => null;
  // Why one citizen needs the player → reason keys, in NEEDS order. Pure.
  function needsOf(c, away = noAway) { return alive(c) ? NEEDS.map(n => n[0]).filter(k => P_IS[k](c, away)) : []; }
  // The town's count. → { total: people (someone with two reasons counts
  // once), by: { idle, homeless, sad } }. Pure.
  function needs(citizens, away = noAway) {
    const by = {}; let total = 0;
    for (const [k] of NEEDS) by[k] = 0;
    for (const c of citizens || []) { const r = needsOf(c, away); if (r.length) total++; for (const k of r) by[k]++; }
    return { total, by };
  }
  // What weighs most on someone unhappy: the largest minus among the
  // server's happiness factors → 'No housing', or '' if it gave none. Pure.
  function worstFactor(c) {
    const f = (c.happiness_factors || []).filter(x => x && Number(x.value) < 0).sort((a, b) => a.value - b.value)[0];
    return f ? String(f.label || '') : '';
  }
  // The line by the town card. Nothing when nobody needs anything. Each
  // count is a button to that list; the heading opens all of them. Pure.
  function needsChipHtml(n) {
    if (!n || !n.total) return '';
    return `<div class="kwn-chip" role="group" aria-label="Needs you">`
      + `<button type="button" class="kwn-all" data-kwn="needs" title="Everyone who needs you, in one list">${ico('alert')} Needs you <b>${n.total}</b></button>`
      + NEEDS.filter(([k]) => n.by[k]).map(([k, words, glyph]) =>
        `<button type="button" class="kwn-why" data-kwn="${k}" title="${n.by[k]} ${words}: open the list">${ico(glyph)} ${n.by[k]} ${words}</button>`).join('')
      + `</div>`;
  }
  // Who is listed, in order. o: { q, filter, sort, away(c), families: { id:
  // name }, roleLabel(role) }. Starred citizens come first, as everywhere. Pure.
  function peopleList(citizens, o = {}) {
    const q = norm(o.q), away = o.away || (() => null), fam = o.families || {}, label = o.roleLabel || (r => r || '');
    const is = P_IS[o.filter] || P_IS.all;
    const list = (citizens || []).filter(alive).filter(c => is(c, away))
      .filter(c => !q || norm(c.name).includes(q) || norm(c.role).includes(q) || norm(label(c.role)).includes(q) || norm(fam[c.family_id]).includes(q));
    const name = (a, b) => norm(a.name).localeCompare(norm(b.name)) || a.id - b.id;
    const by = {
      name,
      age: (a, b) => ageOf(b) - ageOf(a) || name(a, b),
      job: (a, b) => norm(label(a.role)).localeCompare(norm(label(b.role))) || name(a, b),
      family: (a, b) => norm(fam[a.family_id]).localeCompare(norm(fam[b.family_id])) || ageOf(b) - ageOf(a) || name(a, b),
      sad: (a, b) => moodOf(a) - moodOf(b) || name(a, b),
      ill: (a, b) => healthOf(a) - healthOf(b) || name(a, b),
      level: (a, b) => ((b.career && b.career.level) || 0) - ((a.career && a.career.level) || 0) || name(a, b),
    };
    const sort = by[o.sort] || by.name;
    // Under "Needs you" people stand by what they need first (no job, then
    // no home, then unhappy), so the same fix is done down the list.
    const first = c => NEEDS.findIndex(([k]) => P_IS[k](c, away));
    const why = o.filter === 'needs' ? (a, b) => first(a) - first(b) : () => 0;
    return list.sort((a, b) => (b.starred ? 1 : 0) - (a.starred ? 1 : 0) || why(a, b) || sort(a, b));
  }
  function peopleCounts(citizens, away = () => null) {
    const all = (citizens || []).filter(alive), out = {};
    for (const [k] of P_FILTERS) out[k] = all.filter(c => P_IS[k](c, away)).length;
    return out;
  }
  // Their job: a picker for a grown citizen at home; words for a child, a
  // youth, someone away and someone trading (their job cannot change here).
  function jobHtml(c, o = {}) {
    const away = (o.away || (() => null))(c);
    if (away) return `<span class="kwf-pjob-t">${ico(away.icon)} ${esc(away.label || 'Away')}</span>`;
    if (c.life_stage === 'child' || young(c)) { const s = stage(stageOf(c)) || stage('child'); return `<span class="kwf-pjob-t">${s[0]} ${s[1]}</span>`; }
    if (c.trade) return `<span class="kwf-pjob-t">${c.trade.on_road ? (c.trade.porter ? ico('basket') + ' Porter' : ico('paw') + ' Trading') : c.trade.shop ? ico('shop') + ' Shopkeeper' : ico('market') + ' Merchant'}</span>`;
    const opts = o.roleOptions ? o.roleOptions(c) : null;
    if (!opts) return `<span class="kwf-pjob-t">${esc((o.roleLabel || roleName)(c.role))}</span>`;
    return `<select class="kwf-role" data-kwf-role="${c.id}" aria-label="Job of ${esc(c.name)}">${opts}</select>`;
  }
  const tone = (n, good, mid) => (n > good ? 'good' : n > mid ? 'mid' : 'bad');
  function personRowHtml(c, o = {}) {
    const away = (o.away || (() => null))(c), fam = (o.families || {})[c.family_id];
    const [icon, label] = stage(stageOf(c)) || ['', 'Adult'];
    const mood = moodOf(c), health = healthOf(c);
    // Where they are right now, in words (KWCast.whereabouts); someone away says so by their job.
    const where = !away && o.where ? o.where(c) : '';
    // Why they need the player, on a line of its own so a phone shows all
    // of it: no home, and for someone unhappy what weighs on them most.
    // (No job is not said: the job picker beside it reads Idle.)
    const says = needsOf(c, o.away || noAway).filter(k => k !== 'idle').map(k => {
      const worst = k === 'sad' ? worstFactor(c) : '';
      return NEEDS.find(n => n[0] === k)[3] + (worst ? `: ${esc(worst.toLowerCase())}` : '');
    }).join(' · ');
    return `<div class="kwf-prow${away ? ' kwf-prow-away' : ''}" data-id="${c.id}">`
      + `<button type="button" class="kwf-star${c.starred ? ' is-on' : ''}" data-action="star" data-id="${c.id}" aria-pressed="${!!c.starred}" aria-label="${c.starred ? 'Take the star from' : 'Star'} ${esc(c.name)}" title="${c.starred ? 'Starred: listed first everywhere' : 'Star them: listed first everywhere'}">${ico(c.starred ? 'star' : 'star-o')}</button>`
      + `<button type="button" class="kwf-pwho" data-action="person" data-id="${c.id}" title="Open ${esc(c.name)}">${face(36, '', c.species)}<span class="kwf-ptext">`
      + `<span class="kwf-pname">${icon ? icon + ' ' : ''}${esc(c.name)}</span>`
      + `<span class="kw-list-row-sub">${label}, ${ageOf(c)}${fam ? ` · ${esc(fam)} family` : ''}</span>${where ? `<span class="kwf-pwhere">${esc(where)}</span>` : ''}${says ? `<span class="kwf-pwhy kwf-warn">${says}</span>` : ''}</span></button>`
      + `<span class="kwf-pjob">${jobHtml(c, o)}</span>`
      + `<span class="kwf-pnum kwf-n-${tone(mood, 70, 45)}" title="Happiness">${ico('happy')} ${mood}%</span>`
      + `<span class="kwf-pnum kwf-n-${tone(health, 60, 30)}" title="Health">${ico('heart')} ${health}%</span>`
      + (away ? '<span class="kwf-find"></span>' : `<button type="button" class="kw-btn quiet small kwf-find" data-action="find" data-id="${c.id}" title="Home opens where they are">${ico('pin')} Locate</button>`)
      + `</div>`;
  }
  function peopleBodyHtml(citizens, o = {}) {
    const list = peopleList(citizens, o), total = (citizens || []).filter(alive).length;
    return `<div class="kwf-count">${list.length === total ? `${total} ${total === 1 ? 'person' : 'people'}` : `${list.length} of ${total}`}</div>`
      + (list.length ? `<div class="kwf-people">${list.map(c => personRowHtml(c, o)).join('')}</div>`
        : `<div class="kw-empty">${o.q ? `Nobody matches “${esc(o.q)}”.` : o.filter === 'needs' ? 'Nobody needs you just now. Everyone has a job and a home, and nobody is unhappy.' : 'Nobody like that just now.'}</div>`);
  }
  // The chips over the list: each says how many. One with nobody in it is
  // left out, unless it is the one in use.
  function filtersHtml(citizens, o = {}) {
    const n = peopleCounts(citizens, o.away), f = o.filter || 'all';
    return P_FILTERS.filter(([k]) => k === 'all' || n[k] || k === f).map(([k, l]) =>
      `<button type="button" class="kw-chip kwf-chip${k === 'needs' ? ' kwf-chip-needs' : ''}${k === f ? ' is-on' : ''}" data-action="pfilter" data-key="${k}" aria-pressed="${k === f}">${esc(l)} <b>${n[k]}</b></button>`).join('');
  }
  // o: as peopleList, and roleOptions(c) → the job picker's <option>s.
  function peopleHtml(citizens, o = {}) {
    if (!citizens) return '<div class="kw-empty">Gathering the townsfolk…</div>';
    if (!citizens.filter(alive).length) return '<div class="kw-empty">Nobody lives here yet.</div>';
    return `<div class="kwf-bar"><input type="search" class="kwf-q" data-kwf-q="people" placeholder="Search a name, a job or a family" aria-label="Search a name, a job or a family" value="${esc(o.q || '')}" autocomplete="off">`
      + `<label class="kwf-sort">Order <select data-kwf-sort="people">${optionsHtml(P_SORTS, o.sort || 'name')}</select></label>`
      + `<button type="button" class="kw-btn quiet small" data-action="table" title="Every citizen with their stats, in a table">Stats table</button></div>`
      + `<div class="kwf-filters" role="group" aria-label="Who is listed" data-kwf-filters>${filtersHtml(citizens, o)}</div>`
      + `<div data-kwf-list="people">${peopleBodyHtml(citizens, o)}</div>`;
  }

  // The tree: one row per generation; couples side by side; the dead greyed.
  function treeHtml(data) {
    if (!data) return '<div class="kw-empty">Drawing the tree…</div>';
    const all = [...data.members, ...(data.partners || [])];
    const byGen = {};
    for (const m of all) (byGen[m.generation] = byGen[m.generation] || []).push(m);
    const gens = Object.keys(byGen).map(Number).sort((a, b) => a - b);
    const byId = new Map(all.map(m => [m.id, m]));
    const person = m => {
      const [icon, label] = stage(m.stage) || ['', ''];
      const parents = m.parent_ids.map(id => byId.get(id)).filter(Boolean).map(p => p.name.split(' ')[0]);
      // Their face from the villager sprite (js/villagers.js), smaller for a child.
      const face = global.KWVillagers && global.KWVillagers.faceHtml
        ? global.KWVillagers.faceHtml(m.species || townSpecies(), m.stage === 'child' ? 33 : 44, m.stage === 'deceased' ? 'kwf-face-gone' : '') : '';
      return `<div class="kwf-person kwf-${esc(m.stage)}${m.outsider ? ' kwf-outsider' : ''}${m.id === data.family.head_id ? ' kwf-head' : ''}${face ? ' kwf-has-face' : ''}" data-action="${m.stage === 'deceased' ? 'memorial' : 'person'}" data-id="${m.id}" role="button" tabindex="0">
        ${face}<div class="kwf-ptext">
        <div class="kwf-pname">${icon ? icon + ' ' : ''}${esc(m.name)}${m.id === data.family.head_id ? ' <span class="kw-chip good">Head</span>' : ''}</div>
        <div class="kw-list-row-sub">${m.stage === 'deceased' ? `died at ${m.age}` : `${label}, ${m.age}`}${m.outsider ? ' · married in' : ''}${parents.length ? ` · child of ${esc(parents.join(' & '))}` : ''}</div>
        </div>
      </div>`;
    };
    // Order each generation so partners sit together.
    const ordered = gen => {
      const list = byGen[gen].slice().sort((a, b) => new Date(a.born_at) - new Date(b.born_at));
      const out = [], seen = new Set();
      for (const m of list) {
        if (seen.has(m.id)) continue;
        out.push(m); seen.add(m.id);
        const p = m.partner_id && byId.get(m.partner_id);
        if (p && !seen.has(p.id) && p.generation === gen) { out.push(p); seen.add(p.id); }
      }
      return out;
    };
    return `<div class="kwf-tree">${gens.map(g => `<div class="kwf-gen"><div class="kwf-gen-label">Generation ${g}</div><div class="kwf-gen-row">${ordered(g).map(person).join('')}</div></div>`).join('')}</div>`;
  }

  function chronicleHtml(entries, moreKey) {
    if (!entries) return '<div class="kw-empty">Reading the chronicle…</div>';
    if (!entries.length) return '<div class="kw-empty">Nothing written yet. Births, comings of age, partnerships and passings will be kept here.</div>';
    return `<div class="kwf-chron">${entries.map(e => `<div class="kw-list-row"><span class="kw-list-row-icon">${ico(KIND[e.kind] || 'quests')}</span><span class="kw-list-row-main">${esc(e.text)}</span><span class="kw-list-row-sub">${when(e.at)}</span></div>`).join('')}</div>
      ${moreKey ? `<div class="kwf-more"><button type="button" class="kw-btn quiet small" data-action="more" data-key="${esc(moreKey)}">Older entries</button></div>` : ''}`;
  }

  function rememberedHtml(list) {
    if (!list.length) return '<div class="kw-empty">No one has died yet.</div>';
    return list.slice().sort((a, b) => new Date(b.died_at || 0) - new Date(a.died_at || 0)).map(c => `
      <button type="button" class="kw-list-row kwf-rem" data-action="memorial" data-id="${c.id}">
        <span class="kw-list-row-icon">${ico('candle')}</span>
        <span class="kw-list-row-main">${esc(c.name)}<div class="kw-list-row-sub">${esc(c.memorial || '')}</div></span>
        ${c.inheritance && c.inheritance.status === 'open' ? '<span class="kw-chip short">Things wait for an heir</span>' : ''}
      </button>`).join('');
  }

  // ── The window ───────────────────────────────────────────────────────────
  function remembered() {
    return (typeof citizensRemembered !== 'undefined' && Array.isArray(citizensRemembered)) ? citizensRemembered : [];
  }

  // The town's living citizens (js/citizens.js keeps them), or null before they load.
  function townsfolk() {
    return (typeof citizensData !== 'undefined' && Array.isArray(citizensData) && citizensData.length) ? citizensData : null;
  }
  // What the People list needs beside the citizens: who is away, the family
  // names, the job picker's options.
  function peopleOpts() {
    const K = global.KWCareers, families = {};
    for (const f of st.lines || []) families[f.id] = f.name;
    return Object.assign({}, st.people, {
      families,
      away: c => (typeof citizenAway === 'function' ? citizenAway(c) : null),
      where: c => { const C = global.KWCast, w = C && C.whereabouts ? C.whereabouts(c.id) : null; return w ? w.text : ''; },
      roleLabel: roleName,
      roleOptions: c => (K && K.roleOptionsHtml && K.roleOptionsHtml(c))
        || (typeof getAvailableRoles === 'function' ? getAvailableRoles().map(r => `<option value="${esc(r)}"${c.role === r ? ' selected' : ''}>${esc(roleName(r))}</option>`).join('') : null),
    });
  }

  function render(body, state, w) {
    if (st.error) { body.innerHTML = `<div class="kw-note bad">${esc(st.error)}</div>`; return; }
    if (state.familyId) {
      const fam = st.family && st.family.family && st.family.family.id === state.familyId ? st.family : null;
      const key = 'f' + state.familyId;
      body.innerHTML = `<div class="kwf-back"><button type="button" class="kw-btn quiet small" data-action="back">‹ All families</button></div>
        ${fam ? `<h3 class="kwf-h">The ${esc(fam.family.name)} family</h3>` : ''}
        <div class="kwf-split"><section><div class="kwf-sub">Family tree</div>${treeHtml(fam)}</section>
        <section><div class="kwf-sub">Their record</div>${chronicleHtml(st.chronicle[key] || null, st.more[key])}</section></div>`;
      return;
    }
    if (state.tab === 'chronicle') { body.innerHTML = chronicleHtml(st.chronicle.all, st.more.all); return; }
    if (state.tab === 'remembered') { body.innerHTML = rememberedHtml(remembered()); return; }
    if (state.tab === 'people') { body.innerHTML = peopleHtml(townsfolk(), peopleOpts()); return; }
    body.innerHTML = linesHtml(st.lines, st.view);
  }
  // Only the list under the search is drawn again while the player types, so
  // the field keeps the cursor.
  function redrawList(w) {
    if (!w.body || w.state.familyId) return;
    const tab = w.state.tab === 'people' ? 'people' : w.state.tab === 'lines' ? 'lines' : null;
    const el = tab && w.body.querySelector(`[data-kwf-list="${tab}"]`);
    if (!el) { w.refresh(); return; }
    el.innerHTML = tab === 'people' ? peopleBodyHtml(townsfolk(), peopleOpts()) : linesBodyHtml(st.lines, st.view);
    // The chips count the same people (a job given here takes one from "No job").
    const chips = tab === 'people' && w.body.querySelector('[data-kwf-filters]');
    if (chips && !chips.contains(global.document.activeElement)) chips.innerHTML = filtersHtml(townsfolk(), peopleOpts());
  }
  // Typing in a search, choosing an order, changing a job, and Enter on a
  // person in a tree. One set of listeners per window.
  function listen(w) {
    if (!w.body || w._kwfBound) return;
    w._kwfBound = true;
    w.body.addEventListener('input', e => {
      const t = e.target, which = t && t.getAttribute && t.getAttribute('data-kwf-q');
      if (!which) return;
      (which === 'people' ? st.people : st.view).q = t.value;
      redrawList(w);
    });
    w.body.addEventListener('change', e => {
      const t = e.target;
      if (!t || !t.getAttribute) return;
      const sort = t.getAttribute('data-kwf-sort'), role = t.getAttribute('data-kwf-role');
      if (sort) { (sort === 'people' ? st.people : st.view).sort = t.value; redrawList(w); }
      else if (role) changeRole(w, Number(role), t.value);
    });
    w.body.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const t = e.target;
      if (t && t.matches && t.matches('[role="button"][data-action]')) { e.preventDefault(); t.click(); }
    });
  }
  // A job chosen in the list: the same call as the profile's picker
  // (js/citizens.js updateCitizenRole says why if it is refused), then the
  // list is drawn from what the server now says.
  async function changeRole(w, id, role) {
    if (typeof updateCitizenRole !== 'function') return;
    try { await updateCitizenRole(id, role); } catch (_) { /* it has said why */ }
    if (w.isOpen() && w.state.tab === 'people') redrawList(w);
  }
  async function toggleStar(w, id) {
    const c = (townsfolk() || []).find(x => Number(x.id) === Number(id));
    if (!c || !global.KWCrew || !global.KWCrew.setStar) return;
    const p = global.KWCrew.setStar(id, !c.starred);
    redrawList(w);
    if (!(await p) && w.isOpen()) redrawList(w);   // refused: the star goes back
  }
  // Someone's profile, from a list or a tree. The profile is an older kind of
  // window that sits under this one, so this one closes for it and opens
  // again, where it was, when the profile closes.
  function openPerson(w, id) {
    if (typeof openCitizenProfile !== 'function') return;
    if (!(townsfolk() || []).some(c => Number(c.id) === Number(id))) return;
    st.back = { tab: w.state.tab, family: w.state.familyId || null };
    w.close();
    openCitizenProfile(Number(id));
  }
  if (global.document && global.document.addEventListener) global.document.addEventListener('kw:profile-close', e => {
    const b = st.back;
    st.back = null;
    if (!b || (e.detail && e.detail.movingOn)) return;
    open({ tab: b.tab, family: b.family });
  });
  // ── Needs you, on Home ──────────────────────────────────────────────────
  const awayNow = c => (typeof citizenAway === 'function' ? citizenAway(c) : null);
  const needsNow = () => needs(townsfolk() || [], awayNow);
  // The line is drawn again when the citizens change (js/citizens.js says
  // so with kw:citizens), and only if what it says has changed.
  let needsWas = null;
  function paintNeeds(force) {
    const doc = global.document;
    if (!doc || !doc.querySelectorAll) return;
    const n = needsNow(), sig = JSON.stringify(n);
    if (!force && sig === needsWas) return;
    needsWas = sig;
    const html = needsChipHtml(n);
    doc.querySelectorAll('#kwn-slot, .kwc-needs').forEach(el => { el.innerHTML = html; });
    if (global.KWPlaces && global.KWPlaces.refreshTools) global.KWPlaces.refreshTools();   // the count on the People chip
    // The People list, if it is open, shows the same people. Not while a
    // job picker in it is in use: drawing it again would shut the picker.
    const w = global.KWWindow && global.KWWindow.get ? global.KWWindow.get('families') : null;
    const at = doc.activeElement;
    if (w && w.isOpen && w.isOpen() && w.state.tab === 'people' && !(at && at.matches && at.matches('.kwf-role'))) redrawList(w);
  }
  if (global.document && global.document.addEventListener) {
    global.document.addEventListener('kw:citizens', () => paintNeeds());
    global.document.addEventListener('click', e => {
      const b = e.target && e.target.closest && e.target.closest('[data-kwn]');
      if (!b) return;
      if (global.KWWindow && global.KWWindow.isOpen('town')) global.KWWindow.close('town');
      open({ tab: 'people', filter: b.getAttribute('data-kwn') });
    });
  }

  // Home opens where one citizen is (js/villager-engine.js KWCast.find): on
  // them if they are out of doors, on the building they are in if not.
  // Someone away from town cannot be found: it says where they are.
  function locate(id) {
    const C = global.KWCast;
    if (!C || !C.find) return false;
    const r = C.find(id);
    if (!r.ok) {
      const c = (townsfolk() || []).find(x => Number(x.id) === Number(id));
      const who = c ? String(c.name).split(' ')[0] : 'They';
      if (typeof global.showToastNotification === 'function') global.showToastNotification(r.why === 'away' ? `${who} is away from town: ${r.label}` : `${who} cannot be found in town.`, 'default');
      return false;
    }
    st.back = null;
    if (typeof closeCitizenProfile === 'function') closeCitizenProfile(true);
    if (typeof closeAllCitizens === 'function') closeAllCitizens();
    if (global.KWWindow) global.KWWindow.close('families');
    if (global.KWPlaces) global.KWPlaces.go('home');
    return true;
  }

  async function loadLines(w) {
    try { st.lines = (await get('/api/families')).families; st.error = null; }
    catch (e) { st.error = e.message; }
    if (w.isOpen()) w.refresh();
  }
  async function loadChronicle(w, key, more) {
    const id = key === 'all' ? 'all' : key.slice(1);
    try {
      const d = await get(`/api/families/${id}/chronicle${more ? `?before=${more}` : ''}`);
      st.chronicle[key] = more ? (st.chronicle[key] || []).concat(d.entries) : d.entries;
      st.more[key] = d.more;
    } catch (e) { st.error = e.message; }
    if (w.isOpen()) w.refresh();
  }
  async function openFamily(w, id) {
    w.state.familyId = id;
    w.refresh();
    try { st.family = await get(`/api/families/${id}`); w.setTitle('Families', `The ${st.family.family.name} family`); }
    catch (e) { st.error = e.message; }
    if (w.isOpen()) w.refresh();
    loadChronicle(w, 'f' + id);
  }

  const TABS = [{ key: 'lines', label: 'Family lines' }, { key: 'people', label: 'People' }, { key: 'chronicle', label: 'Chronicle' }, { key: 'remembered', label: 'Remembered' }];
  function open(opts = {}) {
    if (!global.KWWindow) return null;
    const w = global.KWWindow.open({
      id: 'families', title: 'Families', icon: 'families', size: 'L', help: 'families',
      tabs: TABS,
      tab: 'lines',
      render,
      onTab(key, win) {
        win.state.familyId = null;
        win.setTitle('Families', '');
        if (key === 'chronicle' && !st.chronicle.all) loadChronicle(win, 'all');
      },
      actions: {
        family: (el, ev, win) => openFamily(win, Number(el.getAttribute('data-id'))),
        back: (el, ev, win) => { win.state.familyId = null; win.setTitle('Families', ''); win.refresh(); },
        memorial: el => { if (global.KWLife) global.KWLife.openMemorial(Number(el.getAttribute('data-id'))); },
        more: (el, ev, win) => { const k = el.getAttribute('data-key'); loadChronicle(win, k, st.more[k]); },
        person: (el, ev, win) => openPerson(win, Number(el.getAttribute('data-id'))),
        find: el => locate(Number(el.getAttribute('data-id'))),
        star: (el, ev, win) => toggleStar(win, Number(el.getAttribute('data-id'))),
        pfilter: (el, ev, win) => { st.people.filter = el.getAttribute('data-key') || 'all'; win.refresh(); },
        // A group folds and unfolds; what it was before is worked out as the list does.
        fold: (el, ev, win) => { const k = el.getAttribute('data-key'); st.view.open[k] = el.getAttribute('aria-expanded') !== 'true'; redrawList(win); const b = win.body && win.body.querySelector(`.kwf-fold[data-key="${k}"]`); if (b) b.focus(); },
        // The old table of every citizen's stats sits under this window: this one closes for it.
        table: (el, ev, win) => { if (typeof openAllCitizens !== 'function') return; win.close(); openAllCitizens(); },
      },
    });
    listen(w);
    st.error = null;
    if (opts.filter && P_IS[opts.filter]) { st.people.filter = opts.filter; st.people.q = ''; }
    if (opts.tab && TABS.some(t => t.key === opts.tab)) w.setTab(opts.tab);
    if (opts.filter && w.isOpen()) w.refresh();
    loadLines(w);
    // The people come from the citizens the page already holds; fetched if it has none yet.
    if (!townsfolk() && typeof loadCitizens === 'function') Promise.resolve(loadCitizens()).then(() => { if (w.isOpen()) w.refresh(); }).catch(() => {});
    if (w.tab === 'chronicle') loadChronicle(w, 'all');
    if (opts.family) openFamily(w, Number(opts.family));
    return w;
  }

  // The People tab, from anywhere (what used to open the old roster: the
  // Tavern's "Assign a Tavernkeep", "Choose a builder", First steps).
  const people = (opts = {}) => open({ tab: 'people', filter: 'all', ...opts });
  global.openPeople = opts => people(opts || {});
  global.KWFamilies = { open, locate, people, needsChipHtml: () => needsChipHtml(needsNow()), needsNow, paintNeeds,
    _needs: needs, _needsOf: needsOf, _needsChipHtml: needsChipHtml, _worstFactor: worstFactor, NEEDS, SAD, _linesHtml: linesHtml, _treeHtml: treeHtml, _chronicleHtml: chronicleHtml, _rememberedHtml: rememberedHtml, _stageCounts: stageCounts,
    _groupLines: groupLines, _linesBodyHtml: linesBodyHtml, _isSingle: isSingle, _peopleList: peopleList, _peopleCounts: peopleCounts, _peopleHtml: peopleHtml, _personRowHtml: personRowHtml, _jobHtml: jobHtml,
    LINE_SORTS, P_FILTERS, P_SORTS, FOLD_OVER };
})(typeof window !== 'undefined' ? window : globalThis);
