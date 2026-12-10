// ══════════════════════════════════════════════════════════════════════════
//  CITIZEN PICKER — tappable citizen list over a native <select>
//
//  The tavern quest modals (solo + party assembly) keep their <select>s as
//  the source of truth — accept, odds and duplicate-locking code read and
//  write them — and KWPicker draws the clan-quest style list on top:
//  citizens sorted by the skill that matters, their success odds, busy ones
//  greyed out with the reason, the chosen one highlighted. A tap sets the
//  select's value and fires its change event, then every picker in the
//  modal refreshes (another slot may have locked or freed a citizen).
//
//  Options carry: value = citizen id, data-name, data-skill, data-busy="1"
//  + data-busy-label for busy citizens. A disabled, not-busy option means
//  "picked for another role".
//
//  KWPicker.enhance(select, { skillLabel, base, show })  base = quest base
//  success (0–1) for per-citizen odds, or null to show the skill value
//  instead (party roles — the odds depend on the whole party); show = rows
//  before "Show all".
// ══════════════════════════════════════════════════════════════════════════

(function (global) {
  'use strict';

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const odds = (base, skill) => Math.min(95, Math.round((base + ((Number(skill) || 1) - 1) * 0.04) * 100));
  const oddsColor = p => (p >= 80 ? '#7fd08a' : p >= 60 ? '#C0DD97' : p >= 40 ? '#f4c95d' : '#f0a488');

  function enhance(sel, opts) {
    if (!sel) return;
    sel._kwp = { skillLabel: '', base: 0.5, show: 5, expanded: false, ...(opts || {}) };
    sel.classList.add('kwp-hidden');
    let host = sel.nextElementSibling;
    if (!host || !host.classList.contains('kwp')) {
      host = document.createElement('div');
      host.className = 'kwp';
      sel.insertAdjacentElement('afterend', host);
      host.addEventListener('click', e => {
        const more = e.target.closest('[data-kwp-more]');
        if (more) { sel._kwp.expanded = true; render(sel); return; }
        const b = e.target.closest('[data-kwp-id]');
        if (!b || b.disabled) return;
        sel.value = sel.value === b.dataset.kwpId ? '' : b.dataset.kwpId;   // tap again to clear
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        refreshAll(sel.closest('.pa-slots, #party-assembly-inner') || document);
      });
    }
    render(sel);
  }

  function render(sel) {
    const host = sel.nextElementSibling;
    if (!host || !sel._kwp) return;
    const o = sel._kwp;
    const items = Array.from(sel.options).filter(op => op.value).map(op => {
      const busy = op.dataset.busy === '1';
      return {
        id: op.value, name: op.dataset.name || op.textContent, skill: Number(op.dataset.skill) || 0,
        chosen: op.selected, busy, taken: op.disabled && !busy,
        why: busy ? (op.dataset.busyLabel || 'Busy') : op.disabled ? 'Picked for another role' : '',
      };
    });
    if (!items.length) { host.innerHTML = '<div class="kwp-empty">No grown citizens to send.</div>'; return; }
    // Free citizens first (by skill — the options are already sorted), then
    // the unavailable ones; the chosen one always shows.
    // Among the free, those the player has starred come first (KWCrew.starred, below); the rest keep their order.
    const starred = id => global.KWCrew && global.KWCrew.isStarred(id);
    const free = items.filter(x => !x.busy && !x.taken).sort((a, b) => (starred(b.id) ? 1 : 0) - (starred(a.id) ? 1 : 0)), off = items.filter(x => x.busy || x.taken);
    let list = free.concat(off);
    const hidden = o.expanded ? 0 : Math.max(0, list.length - o.show);
    if (hidden) {
      const top = list.slice(0, o.show);
      const chosen = list.find(x => x.chosen);
      if (chosen && !top.includes(chosen)) top[top.length - 1] = chosen;
      list = top;
    }
    host.innerHTML = `<ul class="kwp-list">${list.map(x => {
      const p = odds(o.base, x.skill);
      return `<li><button type="button" class="kwp-btn${x.chosen ? ' on' : ''}" data-kwp-id="${esc(x.id)}"${(x.busy || x.taken) && !x.chosen ? ' disabled' : ''}>
        <span class="kwp-check">${x.chosen ? kwi('check') : ''}</span>
        <span class="kwp-name">${starred(x.id) ? '<span class="kwp-star" title="Starred">' + kwi('star') + '</span> ' : ''}${esc(x.name)}</span>
        <span class="kwp-meta">${x.why ? esc(x.why) : `${esc(o.skillLabel)} ${x.skill}`}</span>
        ${x.why ? '' : o.base == null
          ? `<span class="kwp-skill" title="${esc(o.skillLabel)} skill">${x.skill}</span>`
          : `<span class="kwp-odds" style="color:${oddsColor(p)}">${p}%</span>`}
      </button></li>`;
    }).join('')}</ul>${hidden ? `<button type="button" class="kwp-more" data-kwp-more>Show all ${items.length} citizens</button>` : ''}`;
  }

  function refreshAll(root) {
    (root || document).querySelectorAll('select.kwp-hidden').forEach(s => render(s));
  }

  global.KWPicker = { enhance, refresh: refreshAll };

  // ════════════════════════════════════════════════════════════════════
  //  KWCrew — choosing several citizens for a party (a dungeon's, so far).
  //
  //  A list of the town's free adults with, above it: a box to search by
  //  name, a row of classes to show only one (or only the fighters), and a
  //  choice of order (by level, or by name). Each citizen has a gold star
  //  to press: starred citizens always come first, everywhere citizens are
  //  picked, and the star is kept by the server (POST /api/citizens/:id/star).
  //
  //    KWCrew.mount(el, { people, who, max, view, onChange(who) })
  //      people: [{ id, name, role, career: { level }, starred }]
  //      who:    the ids chosen so far (kept by the caller)
  //      view:   { q, cls, sort } kept by the caller between redraws
  //    KWCrew.html(people, who, view, max)   the same as a string
  //    KWCrew.shown(people, who, view)       who is listed, in order
  //    KWCrew.isStarred(id)                  for other pickers
  // ════════════════════════════════════════════════════════════════════
  const FIGHTERS = ['soldier', 'archer', 'wizard', 'hearthkeeper'];
  const town = () => { try { return (typeof citizensData !== 'undefined' && Array.isArray(citizensData)) ? citizensData : []; } catch (e) { return []; } };
  const isStarred = id => { const c = town().find(x => String(x.id) === String(id)); return !!(c && c.starred); };
  const classDef = k => { try { const d = global.KWCareers && global.KWCareers.defs && global.KWCareers.defs(); return (d && d.classes && d.classes[k]) || null; } catch (e) { return null; } };
  // (Until the careers' own definitions are loaded, the four fighting classes are named here.)
  const PLAIN = { soldier: ['Guard', '🛡️'], archer: ['Archer', '🏹'], wizard: ['Wizard', '🔮'], hearthkeeper: ['Hearthkeeper', '🔥'] };
  const classLabel = k => { const d = classDef(k); return d ? d.label : PLAIN[k] ? PLAIN[k][0] : (!k || k === 'idle') ? 'No trade' : k[0].toUpperCase() + k.slice(1); };
  const classIcon = k => { const d = classDef(k); return d && d.icon ? d.icon : PLAIN[k] ? PLAIN[k][1] : (!k || k === 'idle') ? '·' : '•'; };
  const levelOf = p => Math.max(1, Number((p.career && p.career.level) || p.level || 1) || 1);
  const roleOf = p => (p.role && p.role !== 'idle' ? p.role : 'idle');
  // Who is listed, and in what order: those already chosen, then the starred, then the rest by level or by name.
  function shown(people, who, view) {
    const v = view || {}, q = String(v.q || '').trim().toLowerCase(), chosen = new Set((who || []).map(String));
    const match = p => (!q || String(p.name || '').toLowerCase().includes(q))
      && (!v.cls || (v.cls === 'fighters' ? FIGHTERS.includes(roleOf(p)) : roleOf(p) === v.cls));
    const by = v.sort === 'name' ? (a, b) => String(a.name).localeCompare(String(b.name)) : (a, b) => levelOf(b) - levelOf(a) || String(a.name).localeCompare(String(b.name));
    const list = (people || []).filter(p => chosen.has(String(p.id)) || match(p));
    const rank = p => (chosen.has(String(p.id)) ? 0 : p.starred ? 1 : 2);
    return list.slice().sort((a, b) => rank(a) - rank(b) || by(a, b));
  }
  function listHtml(people, who, view, max) {
    const chosen = (who || []).map(String), full = chosen.length >= max, list = shown(people, who, view);
    if (!(people || []).length) return '<p class="kwcrew-empty">No adult is free to go.</p>';
    if (!list.length) return '<p class="kwcrew-empty">Nobody free matches that.</p>';
    return list.map(p => {
      const on = chosen.includes(String(p.id)), r = roleOf(p);
      return `<div class="kwcrew-row${on ? ' is-on' : ''}${p.starred ? ' is-starred' : ''}">`
        + `<button type="button" class="kwcrew-pick" data-crew-id="${esc(p.id)}" aria-pressed="${on}"${!on && full ? ' disabled' : ''}>`
        + `<span class="kwcrew-check" aria-hidden="true">${on ? kwi('check') : ''}</span><b class="kwcrew-name">${esc(p.name)}</b>`
        + `<span class="kwcrew-class">${esc(classIcon(r))} ${esc(classLabel(r))}</span><span class="kwcrew-level" title="Level in their trade">Lv ${levelOf(p)}</span></button>`
        + `<button type="button" class="kwcrew-star" data-crew-star="${esc(p.id)}" aria-pressed="${!!p.starred}" aria-label="${p.starred ? 'Take the star from' : 'Star'} ${esc(p.name)}" title="${p.starred ? 'Starred: always listed first' : 'Star them: always listed first'}">${p.starred ? kwi('star') : kwi('star-o')}</button>`
        + `</div>`;
    }).join('');
  }
  function html(people, who, view, max) {
    const v = view || {}, all = people || [];
    const counts = {}; all.forEach(p => { const r = roleOf(p); counts[r] = (counts[r] || 0) + 1; });
    const fighters = all.filter(p => FIGHTERS.includes(roleOf(p))).length;
    const classes = Object.keys(counts).sort((a, b) => (FIGHTERS.includes(b) ? 1 : 0) - (FIGHTERS.includes(a) ? 1 : 0) || counts[b] - counts[a] || classLabel(a).localeCompare(classLabel(b)));
    const chip = (key, label, n) => `<button type="button" class="kwcrew-chip${(v.cls || '') === key ? ' is-on' : ''}" data-crew-cls="${esc(key)}" aria-pressed="${(v.cls || '') === key}">${label} <i>${n}</i></button>`;
    return `<div class="kwcrew">`
      + `<div class="kwcrew-tools"><label class="kwcrew-search"><span aria-hidden="true">${kwi('inspect')}</span><input type="search" data-crew-q placeholder="Search by name" aria-label="Search citizens by name" value="${esc(v.q || '')}" autocomplete="off"></label>`
      + `<div class="kwcrew-sort" role="group" aria-label="Order"><span>Order</span>`
      + `<button type="button" class="kwcrew-chip${v.sort === 'name' ? '' : ' is-on'}" data-crew-sort="level" aria-pressed="${v.sort !== 'name'}">Level</button>`
      + `<button type="button" class="kwcrew-chip${v.sort === 'name' ? ' is-on' : ''}" data-crew-sort="name" aria-pressed="${v.sort === 'name'}">Name</button></div></div>`
      + `<div class="kwcrew-classes" role="group" aria-label="Show only one class">`
      + chip('', 'Everyone', all.length) + (fighters ? chip('fighters', kwi('battles') + ' Fighters', fighters) : '')
      + classes.map(k => chip(k, `${esc(classIcon(k))} ${esc(classLabel(k))}`, counts[k])).join('')
      + `</div>`
      + `<div class="kwcrew-list" data-crew-list>${listHtml(all, who, v, max)}</div>`
      + `<p class="kwcrew-note">${kwi('star')} Starred citizens are always listed first, here and wherever citizens are picked.</p>`
      + `</div>`;
  }
  async function setStar(id, on) {
    const c = town().find(x => String(x.id) === String(id));
    if (c) c.starred = on;
    try {
      const res = await global.apiFetch(`/api/citizens/${encodeURIComponent(id)}/star`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on }) });
      if (!res.ok) throw new Error('refused');
    } catch (e) { if (c) c.starred = !on; return false; }
    return true;
  }
  // Put the picker in `el`. It keeps to itself what it can (the search, the class shown, the order: in `view`,
  // which the caller holds) and tells the caller only when who is chosen changes.
  function mount(el, o) {
    if (!el) return;
    const opts = o || {}, view = opts.view || (opts.view = {}), max = opts.max || 4;
    const people = () => (typeof opts.people === 'function' ? opts.people() : opts.people) || [];
    const who = () => (opts.who || []);
    el.innerHTML = html(people(), who(), view, max);
    const list = () => el.querySelector('[data-crew-list]');
    const relist = () => { const l = list(); if (l) l.innerHTML = listHtml(people(), who(), view, max); };
    if (el._kwcrew) { el._kwcrew.opts = opts; return; }      // already wired: only the contents were redrawn
    el._kwcrew = { opts };
    const cur = () => el._kwcrew.opts, curView = () => cur().view || (cur().view = {});
    el.addEventListener('input', ev => {
      if (!ev.target.matches('[data-crew-q]')) return;
      curView().q = ev.target.value;
      const l = el.querySelector('[data-crew-list]'), ps = (typeof cur().people === 'function' ? cur().people() : cur().people) || [];
      if (l) l.innerHTML = listHtml(ps, cur().who || [], curView(), cur().max || 4);
    });
    el.addEventListener('click', async ev => {
      const c = cur(), v = curView(), ps = () => (typeof c.people === 'function' ? c.people() : c.people) || [];
      const redraw = () => { const q = el.querySelector('[data-crew-q]'), had = q && doc.activeElement === q; el.innerHTML = html(ps(), c.who || [], v, c.max || 4); if (had) { const n = el.querySelector('[data-crew-q]'); if (n) { n.focus(); try { n.setSelectionRange(n.value.length, n.value.length); } catch (e) { /* not text */ } } } };
      let t = ev.target.closest('[data-crew-star]');
      if (t) { const id = t.getAttribute('data-crew-star'), on = t.getAttribute('aria-pressed') !== 'true'; const p = ps().find(x => String(x.id) === String(id)); if (p) p.starred = on; redraw(); const ok = await setStar(id, on); if (!ok) { if (p) p.starred = !on; redraw(); } return; }
      t = ev.target.closest('[data-crew-cls]');
      if (t) { v.cls = t.getAttribute('data-crew-cls') || ''; return redraw(); }
      t = ev.target.closest('[data-crew-sort]');
      if (t) { v.sort = t.getAttribute('data-crew-sort'); return redraw(); }
      t = ev.target.closest('[data-crew-id]');
      if (t && !t.disabled) {
        const id = Number(t.getAttribute('data-crew-id')), list2 = (c.who || (c.who = [])), at = list2.indexOf(id);
        if (at >= 0) list2.splice(at, 1); else if (list2.length < (c.max || 4)) list2.push(id);
        redraw();
        if (typeof c.onChange === 'function') c.onChange(list2.slice());
      }
    });
  }
  const doc = global.document;
  global.KWCrew = { mount, html, listHtml, shown, isStarred, setStar, FIGHTERS, _levelOf: levelOf, _classLabel: classLabel };
})(typeof window !== 'undefined' ? window : globalThis);
