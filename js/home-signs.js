// ══════════════════════════════════════════════════════════════════════════
//  home-signs.js — who is inside, on the sign (docs/HOME_SCENE.md build
//  step 41). `KWSigns`.
//
//  A building's name plate says how many are there now: a small figure and
//  a number, or a sleeper's mark when all of them are asleep. With the
//  pointer on the building (or the keyboard's focus) it names them.
//  The villager engine calls `sync` every couple of seconds with the doors
//  of the scene showing and its own "who is here" (the list behind Who's
//  here in a building's menu, so the two always agree).
// ══════════════════════════════════════════════════════════════════════════
(function (global) {
  'use strict';

  const SIGNS = { NAMES: 3, EVERY_MS: 2000 };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const first = n => String(n || 'Villager').trim().split(/\s+/)[0] || 'Villager';

  // What a sign says. list: [{ id, name, why }], those to name first at the
  // front. home: the building is a home (or the way to the homes).
  // → null when nobody is there, else { n, asleep, icon, short, long }. Pure.
  function words(list, max = SIGNS.NAMES, home = false) {
    const n = (list || []).length;
    if (!n) return null;
    const asleep = list.every(p => p.why === 'asleep');
    const names = list.slice(0, max).map(p => first(p.name)), rest = n - names.length;
    const joined = rest > 0 ? names.join(', ') + ' and ' + rest + ' more'
      : names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
    return { n, asleep, icon: asleep ? 'sleep' : 'people', short: String(n), long: (asleep ? 'Asleep: ' : home ? 'At home: ' : 'Here: ') + joined };
  }
  // What goes on the plate, and what tells one state of it from another.
  function html(w) {
    const I = global.KWIcon;
    return (I ? I.html(w.icon, 'kwh-in-ico') : '') + `<span class="kwh-in-n">${esc(w.short)}</span><span class="kwh-in-who">${esc(w.long)}</span>`;
  }
  const sigOf = w => (w ? w.icon + '|' + w.long : '');
  const isHome = key => /^house-/.test(String(key)) || key === 'neighbourhood';

  // doors: [{ key, btn }]; hereAt(key) → [{ id, name, why }]. Writes only
  // what has changed. A plate drawn again (the scene was re-rendered) has
  // lost its line and gets it back.
  function sync(doors, hereAt) {
    const doc = global.document;
    if (!doc) return 0;
    let wrote = 0;
    for (const d of doors || []) {
      const plate = d && d.btn && d.btn.querySelector ? d.btn.querySelector('.kwh-plate') : null;
      if (!plate) continue;
      let list = [];
      try { list = hereAt(d.key) || []; } catch (_) { list = []; }
      const w = words(list, SIGNS.NAMES, isHome(d.key)), sig = sigOf(w);
      let el = plate.querySelector('.kwh-plate-in');
      if (!w) { if (el) { el.remove(); wrote++; } continue; }
      if (el && el.getAttribute('data-sig') === sig) continue;
      if (!el) { el = doc.createElement('span'); el.className = 'kwh-plate-in'; plate.appendChild(el); }
      el.setAttribute('data-sig', sig);
      el.classList.toggle('kwh-in-asleep', w.asleep);
      el.innerHTML = html(w);
      wrote++;
    }
    return wrote;
  }

  global.KWSigns = { SIGNS, words, sync, isHome, _html: html, _sig: sigOf, _first: first };
})(typeof window !== 'undefined' ? window : globalThis);
