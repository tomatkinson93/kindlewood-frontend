// ── Citizens system ──

let citizensData = [];
// The dead (memorials and inheritances, js/life.js). Kept out of
// citizensData so no list or picker offers them as if alive.
let citizensRemembered = [];

// Life stage from the server (lib/life.js): child 0–6, youth 7–11, adult,
// elder 60+. Adults get no tag. short: for list rows.
function _stageTag(c, short) {
  const st = c && c.stage;
  const label = { child: 'Child', youth: 'Youth', elder: 'Elder' }[st];
  if (!label) return '';
  return ` · <span class="cp-stage cp-stage-${st}" title="${st === 'youth' ? 'Learning a trade; grown up at 12' : st === 'elder' ? 'Still working, at part strength' : 'Grows into a youth at 7'}">${short ? label.toLowerCase() : label}</span>`;
}
let selectedCitizenId = null;

// The drawn icon for each job (names from js/icons.js).
const ROLE_ICONS = {
  farmer: 'food', woodcutter: 'axe', fisher: 'rod', miner: 'pick',
  crafter: 'hammer', scout: 'map', soldier: 'battles', idle: 'sleep',
  tavernkeep: 'tankard', merchant: 'market', shopkeeper: 'shop',
  forager: 'mushroom', archer: 'bow', porter: 'inventory', wizard: 'orb', hearthkeeper: 'fire',
};
const TRAIT_ICONS = {
  strong:'strong', quick:'energy', hardy:'clan', genius:'quill', charming:'spark',
  frail:'scar', clumsy:'swirl', slow_learner:'snail', night_worker:'moon',
  greedy:'wealth', loyal:'heart', wanderer:'map', brave:'sword', shaken:'shaken', shield:'clan',
};
const TRAIT_LABELS = {
  strong:'Strong', quick:'Quick', hardy:'Hardy', genius:'Genius', charming:'Charming',
  frail:'Frail', clumsy:'Clumsy', slow_learner:'Slow Learner', night_worker:'Night Worker',
  greedy:'Greedy', loyal:'Loyal', wanderer:'Wanderer', brave:'Brave', shaken:'Shaken', shield:"Town's Shield",
};
// What each trait does, from the server (GET /api/citizens/meta/traits:
// citizens.js VISIBLE_TRAITS and EARNED_TRAITS, each with `desc` and `does`).
// Loaded once; until then a chip shows the name alone.
let TRAIT_DEFS = null, _traitDefsLoading = null;
function loadTraitDefs() {
  if (TRAIT_DEFS) return Promise.resolve(true);
  if (!_traitDefsLoading) _traitDefsLoading = apiFetch('/api/citizens/meta/traits').then(r => (r.ok ? r.json() : null)).then(d => {
    if (!d || !Array.isArray(d.visible)) { _traitDefsLoading = null; return false; }
    TRAIT_DEFS = {};
    for (const t of d.visible) TRAIT_DEFS[t.id] = t;
    return true;
  }).catch(() => { _traitDefsLoading = null; return false; });
  return _traitDefsLoading;
}
const _cpEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
// A drawn icon by name, from the sprite (js/icons.js).
function _cpIco(name) { return window.KWIcon ? KWIcon.html(name) : ''; }
// One trait: its name, what it is, and what it does. All of it is on the
// chip (a phone has no hover); pointing at it says the same in one line.
// `defs`: id → { label, desc, does: [..] }. Pure.
function traitChipHtml(t, defs = TRAIT_DEFS) {
  const d = (defs && defs[t]) || null, does = (d && d.does) || [];
  const name = (d && d.label) || TRAIT_LABELS[t] || t;
  const tip = d ? [d.desc].concat(does).filter(Boolean).join(' · ') : '';
  return `<div class="cp-trait cp-trait-full" data-trait="${_cpEsc(t)}" tabindex="0"${tip ? ` title="${_cpEsc(tip)}"` : ''}>
          <span class="cp-trait-icon">${_cpIco(TRAIT_ICONS[t] || 'spark')}</span>
          <div>
            <div class="cp-trait-name">${_cpEsc(name)}</div>${d && d.desc ? `
            <div class="cp-trait-desc">${_cpEsc(d.desc)}</div>` : ''}${does.length ? `
            <ul class="cp-trait-does">${does.map(x => `<li class="${/^[-−]/.test(x) || /worse|slower|poorer|more accidents|eats/i.test(x) ? 'cp-does-bad' : 'cp-does-good'}">${_cpEsc(x)}</li>`).join('')}</ul>` : ''}
          </div>
        </div>`;
}
// The definitions arrived after the profile was drawn: draw its chips again.
function refreshTraitChips(id) {
  const grid = document.querySelector('#cp-tab-traits .cp-traits-grid');
  const c = citizensData.find(x => Number(x.id) === Number(id));
  if (grid && c && (c.visible_traits || []).length && grid.querySelector('[data-trait]')) grid.innerHTML = c.visible_traits.map(t => traitChipHtml(t)).join('');
}
// What they are doing right now: a picture and a few words
// (js/villager-engine.js KWCast.activity), on a line of its own under the
// header, with Locate beside it.
function cpNowInner(c) {
  const a = window.KWCast && KWCast.activity ? KWCast.activity(c.id) : null;
  if (!a || !a.text) return '';
  // And what their day holds next (the day plan, KWCast.next).
  let n = null;
  try { n = window.KWCast && KWCast.next ? KWCast.next(c.id) : null; } catch (_) { n = null; }
  const then = n && n.text && n.text !== a.text ? `<span class="cp-now-next">Then: ${_cpEsc(n.text)}${n.in ? ', ' + _cpEsc(n.in) : ''}</span>` : '';
  return `${_cpIco(a.icon || 'dots')}<span class="cp-now-txt"><span class="cp-now-lbl">Right now</span>${_cpEsc(a.text)}${then}</span>`;
}
function cpNowHtml(c) {
  if (c.life_stage === 'deceased') return '';
  const inner = cpNowInner(c);
  if (!inner) return '';
  const locate = window.KWFamilies && KWFamilies.locate && !citizenAway(c)
    ? `<button type="button" class="cp-locate" onclick="KWFamilies.locate(${Number(c.id)})" title="Home opens where they are">${_cpIco('pin')} Locate</button>` : '';
  return `<div class="cp-now" data-cp-now="${Number(c.id)}"><span class="cp-now-what" aria-live="polite">${inner}</span>${locate}</div>`;
}
// The line keeps up while the profile is open (a chat ends, they go indoors).
let _cpNowTimer = null;
function cpNowWatch() {
  if (_cpNowTimer) clearInterval(_cpNowTimer);
  _cpNowTimer = setInterval(() => {
    const el = document.querySelector('#citizen-profile-modal.open .cp-now-what');
    if (!el) { clearInterval(_cpNowTimer); _cpNowTimer = null; return; }
    const c = citizensData.find(x => Number(x.id) === Number(el.parentNode.getAttribute('data-cp-now')));
    const inner = c ? cpNowInner(c) : '';
    if (inner && inner !== el.innerHTML) el.innerHTML = inner;
  }, 1500);
}
// A profile tab's face: the picture over the word, and a small pulsing mark
// when something waits there (`fresh`: what, for the tooltip). Pure.
function cpTabLabel(icon, label, fresh) {
  return `<span class="cp-tab-i" aria-hidden="true">${_cpIco(icon)}</span><span class="cp-tab-l">${label}</span>`
    + (fresh ? `<span class="cp-tab-new" role="img" aria-label="New: ${_cpEsc(fresh)}" title="${_cpEsc(fresh)}"></span>` : '');
}
const STAT_LABELS = {
  strength:'Strength', agility:'Agility', endurance:'Endurance',
  intelligence:'Intelligence', charisma:'Charisma',
};
const SKILL_LABELS = {
  farming:'Farming', woodcutting:'Woodcutting', fishing:'Fishing',
  mining:'Mining', crafting:'Crafting', scouting:'Scouting', combat:'Combat',
};

function getAvailableRoles() {
  const base = ['farmer','woodcutter','fisher','miner','crafter','scout','soldier','idle'];
  const hasTavern = gameData?.buildings?.some(b => b.type === 'tavern' && (b.currentLevel > 0 || b.level > 0));
  if (hasTavern) base.push('tavernkeep');
  return base;
}
const VALID_ROLES = ['farmer','woodcutter','fisher','miner','crafter','scout','soldier','idle','tavernkeep'];

// ── Species icon helper (shared with housing) ──
function _citizenSpeciesIcon(size) {
  const species = (gameData?.species || 'Mice').toLowerCase();
  return `<img src="/assets/images/species/${species}.png" alt="${species}" class="citizen-species-icon" style="width:${size}px;height:${size}px" onerror="this.style.display='none'">`;
}
function _genderIcon(gender) {
  return gender === 'female'
    ? '<span class="citizen-gender-icon female" title="Female">♀</span>'
    : '<span class="citizen-gender-icon male" title="Male">♂</span>';
}

// ── Load & render ──────────────────────────────

async function loadCitizens() {
  try {
    const res = await apiFetch('/api/citizens');
    if (!res.ok) return;
    const data = await res.json();
    const all = data.citizens || [];
    citizensData = all.filter(c => c.life_stage !== 'deceased');
    citizensRemembered = all.filter(c => c.life_stage === 'deceased');
    renderCitizensList();
  } catch(e) { console.error(e); }
}

// ── Right panel citizens state ────────────────
let cpanelFilter_val  = 'all';
let cpanelSearch_val  = '';
let cpanelSort_val    = 'name';
let cpanelSortDir_val = 'asc';
let cpanelView_val    = 'full'; // 'full' | 'compact'

function cpanelFilter(val, btn) {
  cpanelFilter_val = val;
  document.querySelectorAll('.cpanel-chip').forEach(c => c.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderCitizensList();
}
function cpanelSearch(val) {
  cpanelSearch_val = val;
  renderCitizensList();
}
function cpanelSort(val) {
  cpanelSort_val = val;
  renderCitizensList();
}
function cpanelToggleSortDir() {
  cpanelSortDir_val = cpanelSortDir_val === 'asc' ? 'desc' : 'asc';
  const btn = document.getElementById('cpanel-sort-dir');
  if (btn) btn.textContent = cpanelSortDir_val === 'asc' ? '↑' : '↓';
  renderCitizensList();
}
function cpanelSetView(val, btn) {
  cpanelView_val = val;
  document.querySelectorAll('.cpanel-view-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderCitizensList();
}

function renderCitizensList() {
  // The citizens changed (a load, a new job): Home's "Needs you" line and
  // the People list count them again (js/families.js).
  try { document.dispatchEvent(new CustomEvent('kw:citizens')); } catch (_) { /* old browser */ }
  const panel = document.getElementById('citizens-list');
  if (!panel) return;
  if (!citizensData.length) {
    panel.innerHTML = '<div class="citizens-empty">No citizens yet.</div>';
    return;
  }

  if (cpanelFilter_val === 'remembered') { panel.innerHTML = _rememberedHtml(); return; }

  // Apply filters
  let list = [...citizensData];
  if (cpanelSearch_val) {
    const s = cpanelSearch_val.toLowerCase();
    list = list.filter(c => c.name.toLowerCase().includes(s));
  }
  switch (cpanelFilter_val) {
    case 'adult':     list = list.filter(c => c.life_stage !== 'child'); break;
    case 'child':     list = list.filter(c => c.life_stage === 'child'); break;
    case 'unhoused':  list = list.filter(c => !c.house_id); break;
    case 'partnered': list = list.filter(c => !!c.partner_id); break;
    case 'single':    list = list.filter(c => !c.partner_id && c.life_stage !== 'child'); break;
  }

  // Sort
  list.sort((a, b) => {
    let av, bv;
    if      (cpanelSort_val === 'name')       { av = a.name; bv = b.name; }
    else if (cpanelSort_val === 'age')         { av = a.life?.age??0; bv = b.life?.age??0; }
    else if (cpanelSort_val === 'role')        { av = a.role||''; bv = b.role||''; }
    else if (cpanelSort_val === 'happiness')   { av = a.happiness_computed??a.life?.happiness??0; bv = b.happiness_computed??b.life?.happiness??0; }
    else if (cpanelSort_val === 'health')      { av = a.life?.health??0; bv = b.life?.health??0; }
    else if (cpanelSort_val === 'generation')  { av = a.generation??0; bv = b.generation??0; }
    else { av = 0; bv = 0; }
    if (av < bv) return cpanelSortDir_val === 'asc' ? -1 : 1;
    if (av > bv) return cpanelSortDir_val === 'asc' ? 1 : -1;
    return 0;
  });

  // Update count
  const countEl = document.getElementById('citizens-count');
  if (countEl) countEl.textContent = list.length + ' / ' + citizensData.length;

  const species = (gameData?.species || 'Mice').toLowerCase();
  const compact = cpanelView_val === 'compact';

  panel.innerHTML = list.map(c => {
    const isScouting = !!c.expedition;
    const isChild    = c.life_stage === 'child';
    const health     = c.life?.health ?? 100;
    const energy     = c.life?.energy ?? 80;
    const happiness  = c.happiness_computed ?? c.life?.happiness ?? 70;
    const healthColor   = health > 60 ? '#7ecf6e' : health > 30 ? '#e8c76a' : '#e87a6a';
    const energyColor   = energy > 60 ? '#80c8e0' : energy > 30 ? '#e8c76a' : '#e87a6a';
    const happyColor    = happiness > 70 ? '#8ecf7e' : happiness > 45 ? '#e8c76a' : '#e07a6a';
    const genderSym  = c.gender === 'female' ? '♀' : '♂';
    const genderColor = c.gender === 'female' ? '#e090c0' : '#70a8e0';
    const isOnQuest  = !!c.active_quest;
    const isOnDiplo  = !!(window._diploEnvoyIds && window._diploEnvoyIds.has(c.id));
    const isTrading  = !!(c.trade && c.trade.on_road);
    const atOutpost  = !!c.outpost;
    const roleIcon   = kwi(isOnQuest ? 'battles' : isOnDiplo ? 'letter' : isScouting ? 'map' : isTrading ? 'paw' : atOutpost ? 'spade' : (isChild ? 'child' : (ROLE_ICONS[c.role] || 'sleep')));
    const roleLabel  = isOnQuest ? 'On Quest' : isOnDiplo ? 'Diplomat' : isScouting ? 'Scouting' : isTrading ? 'Trading' : atOutpost ? 'At ' + c.outpost.name : (isChild ? 'Child' : (window.KWCareers ? KWCareers.roleLabel(c.role) : (c.role.charAt(0).toUpperCase() + c.role.slice(1))))
      + (!isChild && window.KWCareers ? ' ' + KWCareers.listBadge(c) : '');
    const houseIcon  = c.house_id ? kwi('home') : '<span style="opacity:.35">' + kwi('walk') + '</span>';
    const partnerIcon = c.partner_id ? ' <span style="font-size:9px;color:#e090a0">' + kwi('bond') + '</span>' : '';
    // Famine ladder badge — hunger_state comes from the server
    // (routes/citizens.js); fall back to raw hunger thresholds if absent.
    const _hv = c.life?.hunger ?? 0;
    const hungerState = c.hunger_state || (_hv >= 90 ? 'starving' : _hv >= 70 ? 'hungry' : 'fed');
    const hungerBadge = hungerState === 'starving'
      ? ' <span class="crf-hunger-badge crf-starving" title="Starving — health draining">' + kwi('meal') + '</span>'
      : hungerState === 'hungry'
      ? ' <span class="crf-hunger-badge" title="Hungry">' + kwi('meal') + '</span>'
      : '';

    const away = citizenAway(c);
    const isAway = !!away;
    const awayLabel = away ? away.label : '';

    if (compact) {
      if (isAway) {
        return '<div class="crf-compact crf-away" id="citizen-row-' + c.id + '" onclick="openCitizenProfile(' + c.id + ')">'
          + '<span class="crf-compact-gender" style="color:' + genderColor + ';opacity:.5">' + genderSym + '</span>'
          + '<span class="crf-compact-name crf-away-name">' + c.name + '</span>'
          + '<span class="crf-away-badge">' + awayLabel + '</span>'
          + '</div>';
      }
      // Compact row — single line, minimal bars
      return '<div class="crf-compact" id="citizen-row-' + c.id + '" onclick="openCitizenProfile(' + c.id + ')">'
        + '<span class="crf-compact-gender" style="color:' + genderColor + '">' + genderSym + '</span>'
        + '<span class="crf-compact-name">' + c.name + partnerIcon + hungerBadge + '</span>'
        + '<span class="crf-compact-role">' + roleIcon + '</span>'
        + '<div class="crf-compact-bars">'
        + '<div class="crf-mini-bar" style="width:' + health + '%;background:' + healthColor + '" title="Health ' + health + '%"></div>'
        + '<div class="crf-mini-bar" style="width:' + happiness + '%;background:' + happyColor + '" title="Happy ' + happiness + '%"></div>'
        + '</div>'
        + '<span class="crf-compact-house">' + houseIcon + '</span>'
        + '</div>';
    }

    // Full view — with glassy overlay for away citizens
    const fullBase = '<div class="citizen-row-full' + (isAway ? ' crf-full-away' : '') + '" id="citizen-row-' + c.id + '" onclick="openCitizenProfile(' + c.id + ')">'
      + '<div class="crf-avatar">'
      + '<img src="/assets/images/species/' + species + '.png" class="crf-species-icon" alt="' + species + '" onerror="this.remove()">'
      + '<span class="crf-gender" style="color:' + genderColor + '">' + genderSym + '</span>'
      + '</div>'
      + '<div class="crf-info">'
      + '<div class="crf-name">' + c.name + partnerIcon + hungerBadge + '</div>'
      + '<div class="crf-meta">' + roleIcon + ' ' + roleLabel + ' · ' + (c.life?.age ?? '?') + 'y' + _stageTag(c, true) + '</div>'
      + '</div>'
      + '<div class="crf-bars">'
      + '<div class="crf-bar-row" title="Health ' + health + '%">'
      + '<span class="crf-bar-label">' + kwi('heart') + '</span>'
      + '<div class="crf-bar-track"><div class="crf-bar-fill" style="width:' + health + '%;background:' + healthColor + '"></div></div>'
      + '</div>'
      + '<div class="crf-bar-row" title="Happiness ' + happiness + '%">'
      + '<span class="crf-bar-label">' + kwi('happy') + '</span>'
      + '<div class="crf-bar-track"><div class="crf-bar-fill" style="width:' + happiness + '%;background:' + happyColor + '"></div></div>'
      + '</div>'
      + '<div class="crf-bar-row" title="Energy ' + energy + '%">'
      + '<span class="crf-bar-label">' + kwi('energy') + '</span>'
      + '<div class="crf-bar-track"><div class="crf-bar-fill" style="width:' + energy + '%;background:' + energyColor + '"></div></div>'
      + '</div>'
      + '</div>'
      + '<div class="crf-housed">' + houseIcon + '</div>'
      + (isAway ? '<div class="crf-away-glass"><span class="crf-away-glass-label">' + awayLabel + '</span></div>' : '')
      + '</div>';
    return fullBase;
  }).join('');
}

// Away from the settlement (greyed placard in the lists): { icon, label } or
// null. Shopkeepers and merchants minding an order are at home, so not away.
function citizenAway(c) {
  if (!c) return null;
  if (c.dungeon) return { icon: 'skull', label: (c.dungeon.walking === 'out' ? 'Walking to ' : c.dungeon.walking === 'home' ? 'Walking home from ' : 'In ') + (c.dungeon.name || 'a dungeon') };
  if (c.active_quest) return { icon: 'battles', label: c.active_quest.clan ? 'On a clan quest' : 'On Quest' };
  if (window._diploEnvoyIds && window._diploEnvoyIds.has(c.id)) return { icon: 'letter', label: 'Diplomat' };
  if (c.expedition) return { icon: 'map', label: 'Scouting' };
  if (c.haul && c.haul.kind === 'post') return { icon: 'walk', label: 'Walking to the ' + (c.haul.outpost_name || 'outpost') };
  if (c.haul && c.haul.kind === 'return') return { icon: 'home', label: 'Walking home from the ' + (c.haul.outpost_name || 'outpost') };
  if (c.haul) return { icon: 'basket', label: (c.haul.status === 'returning' ? 'Hauling home from ' : 'Fetching from ') + (c.haul.outpost_name || 'an outpost') };
  if (c.trade && c.trade.on_road) return { icon: c.trade.porter === 'ironhaven' ? 'tower' : c.trade.porter ? 'basket' : 'paw', label: c.trade.porter === 'ironhaven' ? 'Off to Ironhaven' : c.trade.porter ? 'Porter run' : 'Trading' };
  if (c.outpost) return { icon: c.outpost.post === 'garrison' ? 'clan' : c.outpost.post === 'hauler' ? 'basket' : 'tent', label: (c.outpost.post === 'garrison' ? 'Guarding ' : c.outpost.post === 'hauler' ? 'Hauling for ' : 'At ') + 'the ' + c.outpost.name };
  return null;
}

// ── Citizen Profile Modal ─────────────────────

function openCitizenProfile(id) {
  selectedCitizenId = id;
  const c = citizensData.find(c => c.id === id);
  if (!c) return;

  const modal = document.getElementById('citizen-profile-modal');
  if (!modal) return;
  modal.classList.add('open');
  renderCitizenProfile(c);
  // Load relationships after render
  setTimeout(() => loadCitizenRelationships(id), 100);
}

// `movingOn` (true): the player pressed something in the profile that leads
// elsewhere (their home, Locate), so whatever opened the profile does
// not come back. The page is told either way (js/families.js listens).
function closeCitizenProfile(movingOn) {
  const modal = document.getElementById('citizen-profile-modal');
  const was = !!modal && modal.classList.contains('open');
  if (modal) modal.classList.remove('open');
  const id = selectedCitizenId;
  selectedCitizenId = null;
  if (was && typeof CustomEvent === 'function') document.dispatchEvent(new CustomEvent('kw:profile-close', { detail: { id, movingOn: movingOn === true } }));
}


// ── Breeding status panel ─────────────────────
function renderFamilyStatus(bs) {
  if (!bs) return '';
  const ready    = bs.sameHouse && bs.happyOk && bs.chance > 0;
  const statusColor = ready ? '#8ecf7e' : '#e8a06a';
  const statusIcon  = _cpIco(ready ? 'child' : 'hourglass');
  const statusLabel = ready ? 'Can have children' : 'Not ready';

  const blockerHtml = bs.blockers.length
    ? bs.blockers.map(b => `<div class="bs-blocker">${_cpIco('warn')} ${b}</div>`).join('')
    : '';

  const chanceBar = ready
    ? `<div class="bs-chance-row">
        <span class="bs-chance-label">Chance per hour</span>
        <div class="bs-chance-track"><div class="bs-chance-fill" style="width:${Math.min(100, bs.chance * (100/35))}%"></div></div>
        <span class="bs-chance-val">${bs.chance}%</span>
       </div>
       ${bs.seasonBonus > 0 ? '<div class="bs-season-bonus">' + _cpIco('flower') + ' Spring bonus active (+' + bs.seasonBonus + '%)</div>' : ''}
       ${bs.seasonBonus < 0 ? '<div class="bs-season-bonus neg">Winter penalty (' + bs.seasonBonus + '%)</div>' : ''}`
    : '';

  return `
    <div class="cp-section-label" style="margin-bottom:8px">${_cpIco('child')} Family</div>
    <div class="bs-panel">
      <div class="bs-status-row">
        <span class="bs-status-icon">${statusIcon}</span>
        <span class="bs-status-label" style="color:${statusColor}">${statusLabel}</span>
        <span class="bs-partner-name">with ${bs.partnerName}</span>
      </div>
      ${blockerHtml}
      ${chanceBar}
    </div>`;
}

function renderChildStatus(c) {
  const age = c.life?.age ?? 0;
  const yearsLeft = Math.max(0, 16 - age);
  const pct = Math.min(100, (age / 16) * 100);
  return `
    <div class="cp-section-label" style="margin-bottom:8px">${_cpIco('sprout')} Growing Up</div>
    <div class="bs-panel">
      <div class="bs-chance-row">
        <span class="bs-chance-label">Age ${age} — adult in ${yearsLeft} year${yearsLeft !== 1 ? 's' : ''}</span>
        <div class="bs-chance-track"><div class="bs-chance-fill" style="width:${pct}%;background:#c8a060"></div></div>
        <span class="bs-chance-val">${age}/16</span>
      </div>
    </div>`;
}


// Helper: child skill bars (blurred placeholder) — avoids nested template literals
function _childSkillBarsHtml() {
  const CHILD_SKILL_WIDTHS = [45, 70, 30, 55, 65, 40, 50];
  return Object.keys(SKILL_LABELS).map((k, i) => {
    const w = CHILD_SKILL_WIDTHS[i % 7];
    return '<div class="cp-stat-row">'
      + '<span class="cp-stat-label">' + SKILL_LABELS[k] + '</span>'
      + '<div class="cp-stat-track"><div class="cp-stat-fill skill" style="width:' + w + '%;background:#5090b0"></div></div>'
      + '<span class="cp-stat-val">' + (w / 10 | 0) + '</span>'
      + '</div>';
  }).join('');
}


function _childStatsHtml(statBarBlurred) {
  return '<div class="cp-two-col">'
    + '<div class="cp-col">'
    + '<div class="cp-section-label">Potential</div>'
    + Object.keys(STAT_LABELS).map((k, i) => statBarBlurred(k, i)).join('')
    + '</div>'
    + '<div class="cp-col cp-child-skills-col">'
    + '<div class="cp-section-label">Skills</div>'
    + '<div class="cp-child-skills-veil">'
    + '<div class="cp-child-skills-blur">' + _childSkillBarsHtml() + '</div>'
    + '<div class="cp-child-skills-overlay">'
    + '<div class="cp-child-skills-icon">' + _cpIco('sprout') + '</div>'
    + '<div class="cp-child-skills-text">Still finding their path…</div>'
    + '<div class="cp-child-skills-sub">Skills reveal at adulthood</div>'
    + '</div></div></div></div>';
}

function _adultStatsHtml(c, statBar, skillBar) {
  return '<div class="cp-two-col">'
    + '<div class="cp-col">'
    + '<div class="cp-section-label">Core Stats</div>'
    + Object.entries(c.stats || {}).map(([k, v]) => statBar(k, v)).join('')
    + '</div>'
    + '<div class="cp-col">'
    + '<div class="cp-section-label">Skills</div>'
    // Effective skill (careers: perks and gear) with the bonus shown.
    + Object.entries(c.skills || {}).map(([k, v]) => skillBar(k, v, c.effective_skills ? c.effective_skills[k] : null)).join('')
    + '</div></div>';
}

function renderCitizenProfile(c) {
  const body = document.getElementById('citizen-profile-body');
  if (!body) return;

  const species = (gameData?.species || 'Mice').toLowerCase();
  const genderSym = c.gender === 'female' ? '♀' : '♂';
  const genderColor = c.gender === 'female' ? '#e090c0' : '#70a8e0';
  const isScouting = !!c.expedition;

  // The facts under the header, one to a line: partner, parents, home.
  const facts = [];
  if (c.partner_id) {
    const partner = citizensData.find(p => p.id === c.partner_id);
    facts.push(`<div class="cp-fact cp-fact-partner">${_cpIco('bond')}<span>${partner ? `Partnered with <strong>${_cpEsc(partner.name)}</strong>` : 'Has a partner'}</span></div>`);
  }
  const parentIds = c.parent_ids || [];
  if (parentIds.length >= 2) {
    const pa = citizensData.find(p => p.id === parentIds[0]);
    const pb = citizensData.find(p => p.id === parentIds[1]);
    if (pa || pb) facts.push(`<div class="cp-fact">${_cpIco('families')}<span>Born to ${[pa?.name, pb?.name].filter(Boolean).map(_cpEsc).join(' and ')}</span></div>`);
  }
  // Their home, by its name in the Neighbourhood (js/neighbourhood.js); the
  // button walks there and opens the house.
  const hoods = (window.KWHood && KWHood.data) ? KWHood.data.neighbourhoods : [];
  if (c.house_id) {
    let house = null;
    for (const n of hoods) house = house || n.houses.find(h => h.id === c.house_id);
    const hn = _cpEsc(String(house?.display || 'a home in the Neighbourhood'));
    facts.push(`<div class="cp-fact">${_cpIco('home')}<span>Lives in <button type="button" class="cp-link" onclick="closeCitizenProfile(true); KWHood.open({ house: ${Number(c.house_id)} })">${hn}</button></span></div>`);
  } else {
    facts.push(`<div class="cp-fact cp-fact-warn">${_cpIco('nohome')}<span>No bed. <button type="button" class="cp-link" onclick="closeCitizenProfile(true); KWHood.open()">Find them a home</button></span></div>`);
  }
  const factsHtml = facts.length ? `<div class="cp-facts">${facts.join('')}</div>` : '';

  // Traits
  const visibleTraits = (c.visible_traits || []);
  const traitsHtml = visibleTraits.length
    ? visibleTraits.map(t => traitChipHtml(t)).join('')
    : '<div class="cp-no-traits">No notable traits yet.</div>';
  if (visibleTraits.length && !TRAIT_DEFS) loadTraitDefs().then(ok => { if (ok) refreshTraitChips(c.id); });

  // Blurred stat bar for children — hardcoded keys since server returns {} for children
  const CHILD_STAT_WIDTHS = [55, 40, 65, 35, 50]; // fixed widths so they don't flicker on re-render
  const STAT_KEYS = Object.keys(STAT_LABELS);
  const statBarBlurred = (k, i) => `
    <div class="cp-stat-row cp-stat-row--blurred">
      <span class="cp-stat-label">${STAT_LABELS[k] || k}</span>
      <div class="cp-stat-track"><div class="cp-stat-fill" style="width:${CHILD_STAT_WIDTHS[i%5]}%;filter:blur(3px);opacity:0.35"></div></div>
      <span class="cp-stat-val" style="filter:blur(4px);user-select:none">?</span>
    </div>`;

  // Stats bars
  const statBar = (k, v, max=20) => `
    <div class="cp-stat-row">
      <span class="cp-stat-label">${STAT_LABELS[k] || k}</span>
      <div class="cp-stat-track"><div class="cp-stat-fill" style="width:${(v/max)*100}%"></div></div>
      <span class="cp-stat-val">${v}</span>
    </div>`;

  // Skill bars — colour intensity by value
  const skillBar = (k, v, eff) => {
    const pct = (Math.min(10, v) / 10) * 100;
    const color = v >= 8 ? '#e8c76a' : v >= 5 ? '#7ecf9e' : '#5090b0';
    const bonus = eff != null && eff !== v ? eff - v : 0;
    return `
      <div class="cp-stat-row">
        <span class="cp-stat-label">${SKILL_LABELS[k] || k}</span>
        <div class="cp-stat-track"><div class="cp-stat-fill skill" style="width:${pct}%;background:${color}"></div></div>
        <span class="cp-stat-val">${v}${bonus ? `<span class="cr-skill-bonus ${bonus > 0 ? 'up' : 'down'}" title="Perks and gear">${bonus > 0 ? '+' : ''}${bonus}</span>` : ''}</span>
      </div>`;
  };

  // Role selector
  const roleOptions = (window.KWCareers && KWCareers.roleOptionsHtml(c)) || getAvailableRoles().map(r =>
    `<option value="${r}" ${c.role===r?'selected':''}>${r.charAt(0).toUpperCase()+r.slice(1)}</option>`
  ).join('');

  const health = c.life?.health ?? 100;
  const happiness = c.life?.happiness ?? 70;
  const healthColor = health > 60 ? '#7ecf6e' : health > 30 ? '#e8c76a' : '#e87a6a';

  body.innerHTML = `
    <div class="cp-header">
      <div class="cp-avatar-wrap">
        <img src="/assets/images/species/${species}.png" class="cp-species-icon" alt="${species}" onerror="this.style.display='none'">
        <span class="cp-gender-badge" style="color:${genderColor}">${genderSym}</span>
      </div>
      <div class="cp-header-info">
        <div class="cp-name">${_cpEsc(c.name)}</div>
        <div class="cp-meta">Gen ${c.generation} · Age ${c.life?.age ?? '?'} · ${c.gender.charAt(0).toUpperCase()+c.gender.slice(1)}${_stageTag(c)}</div>
        ${c.life_stage !== 'child' && window.KWCareers ? KWCareers.badgeHtml(c) : ''}
      </div>
    </div>
    <div class="cp-about">
      ${factsHtml}
      ${cpNowHtml(c)}
    </div>

    <div class="cp-condition-row">
      <div class="cp-cond-pill" style="--col:${healthColor}">
        <span>${_cpIco('heart')}</span><span>${health}%</span><span class="cp-cond-lbl">Health</span>
      </div>
      <div class="cp-cond-pill cp-cond-pill--hoverable" id="cp-happiness-pill" style="--col:#a0c8e0;cursor:help">
        <span>${_cpIco('happy')}</span><span>${c.happiness_computed ?? happiness}%</span><span class="cp-cond-lbl">Happy ▾</span>
      </div>
      <div class="cp-cond-pill" style="--col:#c8a060">
        <span>${_cpIco('meal')}</span><span>${c.life?.hunger??'?'}%</span><span class="cp-cond-lbl">Hunger</span>
      </div>
      <div class="cp-cond-pill" style="--col:#80c0a0">
        <span>${_cpIco('energy')}</span><span>${c.life?.energy??'?'}%</span><span class="cp-cond-lbl">Energy</span>
      </div>
    </div>

    <div class="cp-role-section">
      <div class="cp-section-label">Role</div>
      ${c.stage === 'youth' ? _apprenticeHtml(c) : c.life_stage === 'child' ? `
        <div class="cp-child-labour-note">
          <span class="cp-child-labour-icon">${_cpIco('child')}</span>
          <span>Child labour is frowned upon in <strong>${gameData?.settlement?.name || 'your settlement'}</strong>. Let them play for now.</span>
        </div>
      ` : isScouting ? `
        <div class="cp-scouting-note">${_cpIco('map')} On expedition, back in <strong>${formatDuration(Math.max(0, Math.ceil((new Date(c.expedition.completes_at) - Date.now()) / 1000)))}</strong></div>
      ` : c.outpost ? `
        <div class="cp-scouting-note">${_cpIco('tent')} Working at the ${c.outpost.name} (${c.outpost.q}·${c.outpost.r}). Bring them home from the outpost's tile on the map.</div>
      ` : c.trade ? `
        <div class="cp-scouting-note">${c.trade.on_road
          ? `${c.trade.porter === 'ironhaven' ? _cpIco('tower') + ' Carrying goods to Ironhaven' : c.trade.porter ? _cpIco('basket') + ' Collecting goods for you' : _cpIco('paw') + ' On a trade run'}, ${c.trade.status === 'returning' ? 'back home' : 'arrives'} in <strong>${formatDuration(Math.max(0, Math.ceil((new Date(c.trade.completes_at) - Date.now()) / 1000)))}</strong>`
          : c.trade.shop ? `${_cpIco('shop')} Minding the ${({ smithy: 'Smithy', jeweller: 'Jeweller', fishing_post: 'Fishing Post' })[c.trade.shop] || 'shop'}.`
          : _cpIco('market') + ' Working as a merchant at the Market.'}
          <button class="cp-market-btn" onclick="if(typeof openMarket==='function'){openMarket({tab:'${c.trade.shop ? 'shops' : 'caravans'}'})}">Open Market</button></div>
      ` : `
        <select class="cp-role-select" onchange="updateCitizenRoleFromProfile(${c.id}, this.value)">
          ${roleOptions}
        </select>
      `}
    </div>

    <div class="cp-tabs">
      <button class="cp-tab active" onclick="cpSwitchTab(this,'cp-tab-overview')">${cpTabLabel('stats', 'Stats')}</button>
      <button class="cp-tab" data-cp="career" onclick="cpSwitchTab(this,'cp-tab-career'); KWCareers.renderTab(${c.id})">${cpTabLabel('book', 'Career', c.career && c.career.fork_ready ? 'A path to choose' : c.career && c.career.points_free ? `${c.career.points_free} perk point${c.career.points_free === 1 ? '' : 's'} to spend` : '')}</button>
      ${window.KWAbilities ? KWAbilities.tabHtml(c) : ''}
      <button class="cp-tab" onclick="cpSwitchTab(this,'cp-tab-traits')">${cpTabLabel('spark', 'Traits')}</button>
      <button class="cp-tab" onclick="cpSwitchTab(this,'cp-tab-rels')">${cpTabLabel('heart', 'Relationships')}</button>
      <button class="cp-tab" onclick="cpSwitchTab(this,'cp-tab-family'); loadFamilyTree(${c.id})">${cpTabLabel('tree', 'Family')}</button>
      <button class="cp-tab" onclick="cpSwitchTab(this,'cp-tab-scars'); loadCitizenScars(${c.id})">${cpTabLabel('scar', 'Scars')}</button>
    </div>

    <div class="cp-tab-panel" id="cp-tab-overview">
      ${c.breeding_status ? renderFamilyStatus(c.breeding_status) : ''}
      ${c.life_stage === 'child' ? renderChildStatus(c) : ''}
      ${_heirloomsHtml(c)}
      ${c.stage === 'elder' ? '<div class="cp-elder-note">' + _cpIco('owl') + ' An elder: still works, at 60% of their strength, and cheers the household. More easily hurt on the road.</div>' : ''}
      ${c.life_stage === 'child' && c.family_hint ? `<div class="cr-hint">${c.family_hint.icon} ${c.family_hint.text}</div>` : ''}
      ${c.life_stage === 'child' ? _childStatsHtml(statBarBlurred) : _adultStatsHtml(c, statBar, skillBar)}
    </div>

    <div class="cp-tab-panel" id="cp-tab-career" style="display:none">
      <div id="cp-career-content"><div class="cp-rel-loading">Reading their record…</div></div>
    </div>

    ${window.KWAbilities ? KWAbilities.panelHtml(c) : ''}

    <div class="cp-tab-panel" id="cp-tab-traits" style="display:none">
      <div class="cp-section-label">Known Traits</div>
      <div class="cp-traits-grid">${traitsHtml || '<div class="cp-no-traits">No notable traits yet.</div>'}</div>
      ${window.KWCareers && KWCareers.defs() ? KWCareers.traitsHtml(c) : `<div class="cp-section-label" style="margin-top:14px">Hidden Traits</div>
      <div class="cp-hidden-note">Some traits only reveal themselves through lived experience…</div>`}
    </div>

    <div class="cp-tab-panel" id="cp-tab-rels" style="display:none">
      ${window.KWSocial ? KWSocial.profileHtml(c) : ''}
      <div id="cp-rel-list" class="cp-rel-list-full"><div class="cp-rel-loading">Loading…</div></div>
    </div>

    <div class="cp-tab-panel" id="cp-tab-family" style="display:none">
      <div id="cp-family-tree"><div class="cp-rel-loading">Loading family tree…</div></div>
    </div>

    <div class="cp-tab-panel" id="cp-tab-scars" style="display:none">
      <div id="cp-scars-content"><div class="cp-rel-loading">Looking back…</div></div>
    </div>
  `;
  cpNowWatch();

  // Build happiness tooltip content and wire hover events
  const _happPill = body.querySelector('#cp-happiness-pill');
  if (_happPill) {
    const _hFactors = c.happiness_factors || [];
    const _hComputed = c.happiness_computed ?? happiness;
    const _base = 70;
    const _rows = (_hFactors || []).map(f => {
      const sign = f.value >= 0 ? '+' : '';
      const cls  = f.value >= 0 ? 'pos' : 'neg';
      return '<div class="cp-hb-row">'
        + '<span class="cp-hb-icon">' + f.icon + '</span>'
        + '<span class="cp-hb-label">' + f.label + '</span>'
        + '<span class="cp-hb-val ' + cls + '">' + sign + f.value + '</span>'
        + '</div>';
    }).join('');
    const _tipHtml =
      '<div class="cp-hb-row cp-hb-base">'
      + '<span class="cp-hb-icon">' + _cpIco('market') + '</span>'
      + '<span class="cp-hb-label">Base happiness</span>'
      + '<span class="cp-hb-val">' + _base + '</span>'
      + '</div>'
      + _rows
      + '<div class="cp-hb-divider"></div>'
      + '<div class="cp-hb-row cp-hb-total">'
      + '<span class="cp-hb-icon">' + _cpIco('happy') + '</span>'
      + '<span class="cp-hb-label">Total</span>'
      + '<span class="cp-hb-val">' + _hComputed + '</span>'
      + '</div>';

    // Use a single shared fixed tooltip so it never affects layout
    let _sharedTip = document.getElementById('happiness-tooltip-global');
    if (!_sharedTip) {
      _sharedTip = document.createElement('div');
      _sharedTip.id = 'happiness-tooltip-global';
      _sharedTip.className = 'cp-happiness-tooltip-fixed';
      document.body.appendChild(_sharedTip);
    }
    _sharedTip.innerHTML = _tipHtml;

    _happPill.addEventListener('mouseenter', (e) => {
      const r = _happPill.getBoundingClientRect();
      _sharedTip.style.display = 'block';
      // Position above the pill, centred
      _sharedTip.style.left = Math.round(r.left + r.width/2 - _sharedTip.offsetWidth/2) + 'px';
      _sharedTip.style.top  = Math.round(r.top - _sharedTip.offsetHeight - 10) + 'px';
    });
    _happPill.addEventListener('mouseleave', () => {
      _sharedTip.style.display = 'none';
    });
  }
}


// happiness tooltip now rendered inline via hover CSS

// ── Family Tree loader ─────────────────────────
async function loadFamilyTree(citizenId) {
  const container = document.getElementById('cp-family-tree');
  if (!container) return;
  try {
    const res = await apiFetch(`/api/citizens/${citizenId}/family`);
    if (!res.ok) { container.innerHTML = '<div class="cp-no-traits">Could not load family tree.</div>'; return; }
    const data = await res.json();
    container.innerHTML = renderFamilyTree(data);
  } catch(e) {
    container.innerHTML = '<div class="cp-no-traits">Error loading family tree.</div>';
  }
}

// Loads a citizen's permanent events (Scars & Memories) plus their current
// active conditions. The two are rendered in distinct visual sections —
// memories are immutable history; conditions are the "currently afflicting"
// view with healing timers.
async function loadCitizenScars(citizenId) {
  const container = document.getElementById('cp-scars-content');
  if (!container) return;
  try {
    const res = await apiFetch('/api/combat/citizen/' + citizenId + '/events');
    if (!res.ok) {
      container.innerHTML = '<div class="cp-no-traits">Could not load citizen history.</div>';
      return;
    }
    const data = await res.json();
    container.innerHTML = renderCitizenScars(data);
  } catch(e) {
    container.innerHTML = '<div class="cp-no-traits">Error loading citizen history.</div>';
  }
}

function renderCitizenScars(data) {
  const events = data.events || [];
  const conditions = data.conditions || [];

  if (!events.length && !conditions.length) {
    return '<div class="cp-no-traits">This citizen has no scars or notable memories yet. May it stay that way.</div>';
  }

  // ── Active conditions (top — these are the "right now" effects) ───────
  let condHtml = '';
  if (conditions.length) {
    condHtml += '<div class="cp-section-label">Currently Afflicted</div>';
    condHtml += '<div class="cp-scars-conds">';
    condHtml += conditions.map(c => {
      const mods = c.stat_modifiers || {};
      const modText = Object.entries(mods)
        .map(([k, v]) => (v > 0 ? '+' : '') + v + ' ' + k)
        .join(', ');
      const heals = c.expires_at
        ? 'Heals in ' + _formatHealTime(c.expires_at)
        : 'Permanent';
      const icon = _severityIcon(c.severity);
      return `<div class="cp-scar-cond cp-sev-${c.severity}">
        <div class="cp-scar-cond-icon">${icon}</div>
        <div class="cp-scar-cond-text">
          <div class="cp-scar-cond-title">${_titleCase(c.severity)} to the ${c.body_part}</div>
          <div class="cp-scar-cond-meta">${modText ? modText + ' · ' : ''}${heals}</div>
        </div>
      </div>`;
    }).join('');
    condHtml += '</div>';
  }

  // ── Permanent history (below) ─────────────────────────────────────────
  let histHtml = '';
  if (events.length) {
    histHtml += '<div class="cp-section-label" style="margin-top:16px">Scars & Memories</div>';
    histHtml += '<div class="cp-scars-history">';
    histHtml += events.map(e => {
      const icon = _severityIcon(e.severity);
      const when = new Date(e.occurred_at).toLocaleDateString();
      return `<div class="cp-scar-event cp-sev-${e.severity}">
        <span class="cp-scar-event-icon">${icon}</span>
        <span class="cp-scar-event-text">${e.narrative}</span>
        <span class="cp-scar-event-when">${when}</span>
      </div>`;
    }).join('');
    histHtml += '</div>';
  }

  return condHtml + histHtml;
}

function _severityIcon(severity) {
  switch (severity) {
    case 'scratch':   return _cpIco('scar');
    case 'wound':     return _cpIco('scar');
    case 'scar':      return _cpIco('sword');
    case 'crippling': return _cpIco('warn');
    case 'fatal':     return _cpIco('candle');
    default:          return '·';
  }
}

function _titleCase(s) {
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function _formatHealTime(expiresAtIso) {
  const ms = new Date(expiresAtIso).getTime() - Date.now();
  if (ms <= 0) return 'soon';
  const hours = Math.floor(ms / 3600000);
  if (hours < 24) return hours + 'h';
  const days = Math.floor(hours / 24);
  return days + 'd';
}


function renderFamilyTree(data) {
  const hasFamily = data.partner || data.parents?.length || data.siblings?.length ||
                    data.children?.length || data.grandchildren?.length || data.grandparents?.length;
  if (!hasFamily) return '<div class="cp-no-traits">No known family yet — as relationships form and children are born, the family tree will grow here.</div>';

  // Build a hierarchical SVG tree
  // Rows: grandparents → parents+partner → SUBJECT → children → grandchildren
  const rows = [];

  // Row 0: grandparents
  if (data.grandparents?.length) rows.push({ label: null, nodes: data.grandparents, type: 'gp' });
  // Row 1: parents (+ siblings share this row)
  const parentsRow = [...(data.parents || [])];
  if (parentsRow.length) rows.push({ label: null, nodes: parentsRow, type: 'parent' });
  // Row 2: subject (centre) + partner
  const subjectRow = [data.subject];
  if (data.partner) subjectRow.push(data.partner);
  rows.push({ label: null, nodes: subjectRow, type: 'subject' });
  // Row 3: children
  if (data.children?.length) rows.push({ label: null, nodes: data.children, type: 'child' });
  // Row 4: grandchildren
  if (data.grandchildren?.length) rows.push({ label: null, nodes: data.grandchildren, type: 'gc' });

  // Render as HTML rows with connecting lines via CSS
  const nodeCard = (c, type) => {
    if (!c) return '';
    const isSubject = type === 'subject' && c.id === data.subject?.id;
    const icon = c.gender === 'female' ? '♀' : '♂';
    const iconColor = c.gender === 'female' ? '#e090c0' : '#70a8e0';
    const badge = c.life_stage === 'child' ? '<span class="ft-child-badge">' + _cpIco('child') + '</span>' : '';
    const gen = c.generation ? `<span class="ft-gen">Gen ${c.generation}</span>` : '';
    return `<div class="ft-card${isSubject ? ' ft-card--subject' : ''}" onclick="openCitizenProfile(${c.id})" title="${c.name}">
      <span class="ft-card-gender" style="color:${iconColor}">${icon}</span>
      <span class="ft-card-name">${c.name}</span>
      ${gen}${badge}
    </div>`;
  };

  const rowHtml = rows.map((row, ri) => {
    const cards = row.nodes.map(c => nodeCard(c, row.type)).join('');
    const connector = ri > 0 ? '<div class="ft-connector-row"><div class="ft-connector-line"></div></div>' : '';
    return `${connector}<div class="ft-row ft-row--${row.type}">${cards}</div>`;
  }).join('');

  // Siblings section below if any
  const siblingsHtml = data.siblings?.length
    ? `<div class="ft-siblings-section">
        <div class="ft-siblings-label">${_cpIco('people')} Siblings (${data.siblings.length})</div>
        <div class="ft-siblings-row">${data.siblings.map(c => nodeCard(c, 'sibling')).join('')}</div>
      </div>`
    : '';

  return `<div class="ft-hierarchy">${rowHtml}</div>${siblingsHtml}`;
}

// ── Role update (from profile modal) ──────────

function cpSwitchTab(btn, panelId) {
  // Deactivate all tabs/panels within the modal
  const modal = document.getElementById('citizen-profile-body');
  modal?.querySelectorAll('.cp-tab').forEach(t => t.classList.remove('active'));
  modal?.querySelectorAll('.cp-tab-panel').forEach(p => p.style.display = 'none');
  btn.classList.add('active');
  const panel = document.getElementById(panelId);
  if (panel) panel.style.display = '';
}

// ── Apprenticeship (youths 7–11, docs/PHASE_1_LIFE_CYCLE.md §4.2) ──────────
// The trade a youth learns (chosen, or a parent's by default), who teaches
// them, and how fast they learn. At 12 they come of age in that trade.
function _apprenticeHtml(c) {
  const a = c.apprentice || {};
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const defs = window.KWCareers && KWCareers.defs && KWCareers.defs();
  const classes = defs ? Object.values(defs.classes).filter(k => k.assignable && (!KWCareers.featureOn || KWCareers.featureOn(k) || k.key === a.class_key)) : [];
  const label = k => (window.KWCareers ? `${KWCareers.roleIcon(k)} ${KWCareers.roleLabel(k)}` : k);
  const tradeOpts = (a.class_key ? '' : '<option value="" selected disabled>Choose a trade…</option>')
    + classes.map(k => `<option value="${esc(k.key)}"${k.key === a.class_key ? ' selected' : ''}>${esc(k.label)}</option>`).join('');
  // Possible mentors: living adults working that trade.
  const mentors = (typeof citizensData !== 'undefined' ? citizensData : [])
    .filter(m => m.role === a.class_key && (m.stage === 'adult' || m.stage === 'elder'));
  const mentorOpts = `<option value="">${mentors.length ? 'The best free teacher' : 'Nobody works this trade yet'}</option>`
    + mentors.map(m => `<option value="${m.id}"${m.id === a.mentor_id && a.chosen ? ' selected' : ''}>${esc(m.name)}${m.class_levels && m.class_levels[a.class_key] ? ' · Lv ' + m.class_levels[a.class_key] : ''}</option>`).join('');
  const source = !a.class_key ? 'No trade yet: neither parent works one.'
    : a.chosen ? 'Chosen by you.' : "Following a parent's trade (you can change it).";
  const teacher = a.mentor_name ? `Taught by <strong>${esc(a.mentor_name)}</strong>: learning at the full rate.`
    : a.class_key ? 'No mentor free: learning at half the rate. Another adult in this trade could teach them.' : '';
  return `<div class="cp-apprentice">
      <div class="cp-apprentice-head">${_cpIco('book')} Apprentice${a.class_key ? ` ${esc(label(a.class_key))} · Lv ${a.level || 1}` : ''}</div>
      ${a.class_key ? `<div class="kw-bar"><span style="width:${Math.max(0, Math.min(100, a.pct || 0))}%"></span></div>` : ''}
      <div class="cp-apprentice-note">${source} ${teacher} They help a little with the work (a quarter of an adult's output) and take up the trade for good at 12.</div>
      ${a.hint ? `<div class="cr-hint">${_cpIco('inspect')} ${esc(a.hint)}</div>` : ''}
      <label class="cp-apprentice-field">Trade
        <select class="cp-role-select" onchange="setApprenticeship(${c.id}, this.value, null)" aria-label="Trade to learn">${tradeOpts}</select></label>
      ${a.class_key ? `<label class="cp-apprentice-field">Mentor
        <select class="cp-role-select" onchange="setApprenticeship(${c.id}, '${esc(a.class_key)}', this.value)" aria-label="Mentor"${mentors.length ? '' : ' disabled'}>${mentorOpts}</select></label>` : ''}
    </div>`;
}

// Those who have died, newest first, each opening their memorial.
function _rememberedHtml() {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  if (!citizensRemembered.length) return '<div class="citizens-empty">No one has died yet.</div>';
  const rows = [...citizensRemembered].sort((a, b) => new Date(b.died_at || 0) - new Date(a.died_at || 0)).map(c => {
    const open = c.inheritance && c.inheritance.status === 'open';
    return `<button type="button" class="kwl-row" onclick="KWLife.openMemorial(${c.id})">
      <span class="kwl-row-name">${_cpIco('candle')} ${esc(c.name)}</span>
      <span class="kwl-row-sub">${c.age != null ? 'aged ' + c.age : ''}${open ? ' · <b>their things wait for an heir</b>' : ''}</span></button>`;
  }).join('');
  return `<div class="kwl-list">${rows}</div>`;
}

// Heirlooms a living citizen carries (profile).
function _heirloomsHtml(c) {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  if (!c.heirlooms || !c.heirlooms.length) return '';
  return `<div class="cp-heirlooms">${_cpIco('key')} ${c.heirlooms.map(h => `<span title="Handed down ${h.generations} time${h.generations === 1 ? '' : 's'}, from ${esc(h.from)}">${esc(h.name)}${h.bonus ? ` <b>+${h.bonus}%</b>` : ''}</span>`).join(', ')}</div>`;
}

async function setApprenticeship(id, classKey, mentorId) {
  try {
    const res = await apiFetch(`/api/citizens/${id}/apprentice`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ class: classKey, mentor_id: mentorId || null }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { if (typeof showBuildToast === 'function') showBuildToast(d.error || 'Could not set the apprenticeship.', 'error'); return; }
    const c = citizensData.find(x => x.id === id);
    if (c) c.apprentice = Object.assign({}, c.apprentice, d.apprentice);
    if (d.note && typeof showBuildToast === 'function') showBuildToast(d.note, 'info');
    if (typeof loadCitizens === 'function') await loadCitizens();
    const fresh = citizensData.find(x => x.id === id);
    if (fresh) renderCitizenProfile(fresh);
  } catch (e) {
    if (typeof showBuildToast === 'function') showBuildToast('Could not set the apprenticeship.', 'error');
  }
}

async function updateCitizenRoleFromProfile(id, role) {
  await updateCitizenRole(id, role);
  // Re-render the modal with updated data
  const c = citizensData.find(c => c.id === id);
  if (c) renderCitizenProfile(c);
}

async function updateCitizenRole(id, role) {
  const c = citizensData.find(c => c.id === id);
  if (c) c.role = role;

  const row = document.getElementById(`citizen-row-${id}`);
  if (row) {
    row.classList.add('role-changed');
    setTimeout(() => row.classList.remove('role-changed'), 600);
  }

  if (typeof pageTurnAudio !== 'undefined') {
    pageTurnAudio.currentTime = 0;
    pageTurnAudio.play().catch(()=>{});
  }

  renderCitizensList();

  try {
    const res = await apiFetch(`/api/citizens/${id}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    });
    if (!res.ok) {
      // Refused (needs a building, away…): say why and show the real role.
      const d = await res.json().catch(() => ({}));
      if (typeof showBuildToast === 'function') showBuildToast(d.error || 'Could not change job.', 'error');
    }
    // Reload either way: careers settle on a job change (levels, titles).
    await loadCitizens();
    if (typeof refreshResources === 'function') await refreshResources();
  } catch(e) { console.error(e); }
}

// ── Tab switching ──

function showCitizensPanel() {
  if (window.KWOutposts) KWOutposts.hide();
  if (window.KWJourneys && KWJourneys.hideView) KWJourneys.hideView();
  document.getElementById('panel-map-view').style.display = 'none';
  document.getElementById('panel-citizens-view').style.display = 'flex';
  loadCitizens();
}

function showMapPanel() {
  if (window.KWOutposts) KWOutposts.hide();
  if (window.KWJourneys && KWJourneys.hideView) KWJourneys.hideView();
  document.getElementById('panel-citizens-view').style.display = 'none';
  document.getElementById('panel-map-view').style.display = 'flex';
}

// ── View All Citizens modal ──

function openAllCitizens() {
  const modal = document.getElementById('all-citizens-modal');
  modal.classList.add('open');
  renderAllCitizens('name', 'asc', '');
}

function closeAllCitizens() {
  document.getElementById('all-citizens-modal').classList.remove('open');
}

let allCitizensSortKey = 'name';
let allCitizensSortDir = 'asc';
let allCitizensFilter  = '';
let allCitizensGroupFilter = 'all';  // all | adult | child | housed | unhoused | partnered | single
let allCitizensRoleFilter  = '';     // '' = any role

function acSetGroupFilter(val, btn) {
  allCitizensGroupFilter = val;
  // Update chip active states within same group
  if (btn) {
    const group = btn.dataset.filterGroup;
    document.querySelectorAll('.ac-chip[data-filter-group="' + group + '"]')
      .forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
  }
  renderAllCitizens();
}

function acSetRoleFilter(val) {
  allCitizensRoleFilter = val;
  renderAllCitizens();
}

function _populateAcRoleFilter() {
  const sel = document.getElementById('ac-role-filter');
  if (!sel) return;
  const roles = [...new Set((citizensData||[]).map(c => c.role).filter(Boolean))].sort();
  sel.innerHTML = '<option value="">All roles</option>' +
    roles.map(r => '<option value="' + r + '"' + (allCitizensRoleFilter === r ? ' selected' : '') + '>' +
      r + '</option>').join('');
}

function renderAllCitizens(sortKey, sortDir, filter) {
  allCitizensSortKey = sortKey || allCitizensSortKey;
  allCitizensSortDir = sortDir || allCitizensSortDir;
  allCitizensFilter  = filter !== undefined ? filter : allCitizensFilter;

  _populateAcRoleFilter();

  let list = [...citizensData];

  // Text search
  if (allCitizensFilter) {
    const f = allCitizensFilter.toLowerCase();
    list = list.filter(c => c.name.toLowerCase().includes(f) || c.role?.toLowerCase().includes(f));
  }

  // Group filter
  switch (allCitizensGroupFilter) {
    case 'adult':     list = list.filter(c => c.life_stage !== 'child'); break;
    case 'child':     list = list.filter(c => c.life_stage === 'child'); break;
    case 'housed':    list = list.filter(c => !!c.house_id); break;
    case 'unhoused':  list = list.filter(c => !c.house_id); break;
    case 'partnered': list = list.filter(c => !!c.partner_id); break;
    case 'single':    list = list.filter(c => !c.partner_id && c.life_stage !== 'child'); break;
  }

  // Role filter
  if (allCitizensRoleFilter) {
    list = list.filter(c => c.role === allCitizensRoleFilter);
  }

  // Sort
  list.sort((a, b) => {
    let av, bv;
    if      (allCitizensSortKey === 'name')       { av = a.name; bv = b.name; }
    else if (allCitizensSortKey === 'age')         { av = a.life?.age??0; bv = b.life?.age??0; }
    else if (allCitizensSortKey === 'generation')  { av = a.generation??0; bv = b.generation??0; }
    else if (allCitizensSortKey === 'role')        { av = a.role||''; bv = b.role||''; }
    else if (allCitizensSortKey === 'level')       { av = a.career?.level??0; bv = b.career?.level??0; }
    else if (allCitizensSortKey === 'health')      { av = a.life?.health??0; bv = b.life?.health??0; }
    else if (allCitizensSortKey === 'happiness')   { av = a.happiness_computed??a.life?.happiness??0; bv = b.happiness_computed??b.life?.happiness??0; }
    else if (STAT_LABELS[allCitizensSortKey])      { av = a.stats?.[allCitizensSortKey]??0; bv = b.stats?.[allCitizensSortKey]??0; }
    else if (SKILL_LABELS[allCitizensSortKey])     { av = a.skills?.[allCitizensSortKey]??0; bv = b.skills?.[allCitizensSortKey]??0; }
    else { av = 0; bv = 0; }
    if (av < bv) return allCitizensSortDir === 'asc' ? -1 : 1;
    if (av > bv) return allCitizensSortDir === 'asc' ? 1 : -1;
    return 0;
  });

  const tbody = document.getElementById('all-citizens-tbody');
  if (!tbody) return;

  // Update count
  const countEl = document.getElementById('ac-count');
  if (countEl) countEl.textContent = list.length + ' of ' + citizensData.length;

  const isChild = c => c.life_stage === 'child';

  tbody.innerHTML = list.map(c => {
    const traits = (c.visible_traits||[]).map(t => '<span title="' + (TRAIT_LABELS[t]||t) + '">' + _cpIco(TRAIT_ICONS[t]||'spark') + '</span>').join('');
    const health = c.life?.health??100;
    const hc = health>60?'#4CAF50':health>30?'#FF9800':'#F44336';
    const happiness = c.happiness_computed ?? c.life?.happiness ?? 70;
    const happy_c = happiness>70?'#8ecf7e':happiness>45?'#e8c76a':'#e07a6a';
    const houseIcon = c.house_id ? kwi('home') : '<span style="opacity:.35">—</span>';
    const partnerName = c.partner_id
      ? (citizensData.find(p => p.id === c.partner_id)?.name?.split(' ')[0] || kwi('bond'))
      : '<span style="opacity:.3">—</span>';

    // Role cell — no dropdown for children or citizens on quests
    const away = citizenAway(c);   // (before the role cell, which reads it)
    const roleCell = isChild(c)
      ? '<td class="ac-role-child">' + kwi('child') + ' Child</td>'
      : away
        ? '<td class="ac-role-child ac-role-away">' + away.label + '</td>'
      : c.trade
        ? '<td class="ac-role-child">' + (c.trade.on_road ? (c.trade.porter ? kwi('basket') + ' Porter' : kwi('paw') + ' Trading') : c.trade.shop ? kwi('shop') + ' Shopkeeper' : kwi('market') + ' Merchant') + '</td>'
        : '<td><select class="ac-role-select" onchange="updateCitizenRole(' + c.id + ', this.value)" onclick="event.stopPropagation()">' +
          ((window.KWCareers && KWCareers.roleOptionsHtml(c)) || getAvailableRoles().map(r => '<option value="' + r + '"' + (c.role===r?' selected':'') + '>' + r + '</option>').join('')) +
          '</select></td>';

    return '<tr class="ac-row' + (isChild(c) ? ' ac-row--child' : '') + (away ? ' ac-row--away' : '') + '" id="ac-row-' + c.id + '"' + (away ? ' title="' + away.label.replace(/"/g, '') + ' — not in the settlement"' : '') + ' onclick="openCitizenProfile(' + c.id + ')" style="cursor:pointer">'
      + '<td class="ac-name">' + c.name + (isChild(c) ? ' <span class="ac-child-tag">child</span>' : '') + '</td>'
      + '<td class="ac-meta">' + (c.gender==='female'?'♀':'♂') + ' · ' + (c.life?.age??'?') + 'y' + _stageTag(c, true) + '</td>'
      + '<td class="ac-meta">Gen ' + (c.generation??1) + '</td>'
      + roleCell
      + '<td class="ac-stat" title="' + (c.career ? c.career.title : '') + '">' + (c.career ? c.career.level + (c.career.fork_ready || c.career.points_free ? ' <span class="cr-tab-dot"></span>' : '') : '<span style="opacity:.3">—</span>') + '</td>'
      + '<td class="ac-stat" style="color:' + happy_c + '">' + happiness + '%</td>'
      + '<td class="ac-stat" style="color:' + hc + '">' + health + '%</td>'
      + '<td class="ac-stat">' + (c.stats?.strength??'<span style="opacity:.3">—</span>') + '</td>'
      + '<td class="ac-stat">' + (c.stats?.agility??'<span style="opacity:.3">—</span>') + '</td>'
      + '<td class="ac-stat">' + (c.stats?.endurance??'<span style="opacity:.3">—</span>') + '</td>'
      + '<td class="ac-stat">' + (c.stats?.intelligence??'<span style="opacity:.3">—</span>') + '</td>'
      + '<td class="ac-stat">' + (c.stats?.charisma??'<span style="opacity:.3">—</span>') + '</td>'
      + '<td class="ac-meta">' + houseIcon + '</td>'
      + '<td class="ac-meta" style="font-size:10px">' + partnerName + '</td>'
      + '<td class="ac-traits">' + traits + '</td>'
      + '</tr>';
  }).join('');

  // Update sort button states
  document.querySelectorAll('.ac-sort-btn').forEach(btn => {
    btn.classList.remove('active-asc','active-desc');
    if (btn.dataset.sort === allCitizensSortKey)
      btn.classList.add(allCitizensSortDir === 'asc' ? 'active-asc' : 'active-desc');
  });
}

function acSort(key) {
  if (allCitizensSortKey === key) {
    allCitizensSortDir = allCitizensSortDir === 'asc' ? 'desc' : 'asc';
  } else {
    allCitizensSortKey = key;
    allCitizensSortDir = key === 'name' || key === 'role' ? 'asc' : 'desc';
  }
  renderAllCitizens();
}

function rerenderAcRow(id) {
  if (typeof refreshResources === 'function') {
    setTimeout(() => refreshResources(), 200);
  }
}

// Close modals on Escape
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeAllCitizens();
    closeCitizenProfile();
  }
});

function sortCitizensByHappiness() {
  // Sort citizensData by happiness descending and re-render
  if (!citizensData) return;
  citizensData.sort((a, b) => (b.life?.happiness ?? 70) - (a.life?.happiness ?? 70));
  renderCitizensPanel();
}
