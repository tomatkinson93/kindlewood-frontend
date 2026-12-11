// ══════════════════════════════════════════════════════════════════════════
//  KWMoments — moments on the main screen (docs/PHASE_2_MOMENTS.md §2.4).
//
//  A small stack of cards (soonest to expire first); each opens in the
//  dialogue box (KWSay) with its options and hints; the outcome shows for a
//  few seconds and the card folds away. Live: 'moment' adds a card,
//  'moment_resolved' removes it with a toast (a default taken while you
//  watched, or your answer on another device). What a moment changed shows at
//  once: the top bar is read again and the difference floats up from it.
//  The bell's list shows them on top (js/events.js), the away report says
//  how many wait. Server: /api/moments.
// ══════════════════════════════════════════════════════════════════════════
(function (global) {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MAX_CARDS = 4;
  const st = { list: [], loaded: false, timer: null, answering: null, openId: null };

  // What changed in the stores between two readings, ignoring the trickle of
  // production in between (anything under 2). Pure.
  function storeChanges(before, after) {
    const out = {};
    for (const k of Object.keys(after || {})) {
      const d = Math.round((Number(after[k]) || 0) - (Number((before || {})[k]) || 0));
      if (Math.abs(d) >= 2) out[k] = d;
    }
    return out;
  }
  // After a moment is settled: the citizens, the outposts and the top bar are
  // read again (the top bar otherwise waits for its five-minute sync), and
  // what the moment gave or took floats up from it.
  async function showEffects() {
    const stores = () => { try { return typeof tickResources !== 'undefined' && tickResources ? { ...tickResources } : null; } catch (_) { return null; } };   // eslint-disable-line no-undef
    const before = stores();
    if (typeof global.loadCitizens === 'function') global.loadCitizens().catch(() => {});
    if (global.KWOutposts && global.KWOutposts.refreshModal) { try { global.KWOutposts.refreshModal(); } catch (_) {} }
    if (typeof global.refreshResources !== 'function') return;
    try { await global.refreshResources(); } catch (_) { return; }
    const after = stores();
    if (!before || !after || typeof global._spawnFloater !== 'function') return;
    for (const [k, d] of Object.entries(storeChanges(before, after))) { try { global._spawnFloater(k, d); } catch (_) {} }
  }

  function left(at) {
    const ms = new Date(at) - Date.now();
    if (!(ms > 0)) return 'deciding now';
    const h = ms / 3600000;
    return h >= 1 ? `${Math.round(h)} h left` : `${Math.max(1, Math.round(ms / 60000))} min left`;
  }

  // ── Pure renderers (proofs) ───────────────────────────────────────────────
  function stackHtml(list) {
    if (!list.length) return '';
    return `<div class="kwm-stack" role="region" aria-label="Things to decide">${list.slice(0, MAX_CARDS).map(m => `
      <button type="button" class="kwm-card" data-kwm="${m.id}" title="${esc(m.title)}">
        <span class="kwm-icon" aria-hidden="true">${KWIcon.rich(m.icon)}</span>
        <span class="kwm-body"><span class="kwm-title">${esc(m.title)}</span><span class="kwm-left">${esc(left(m.expires_at))}</span></span>
      </button>`).join('')}${list.length > MAX_CARDS ? `<div class="kwm-more">+${list.length - MAX_CARDS} more</div>` : ''}</div>`;
  }
  // For the top of the bell's list.
  function bellHtml(list) {
    if (!list.length) return '';
    return `<div class="kwm-bell"><div class="kwm-bell-h">${kwi('bell')} Waiting for you</div>${list.map(m => `
      <button type="button" class="kwm-bell-row" data-kwm="${m.id}"><span aria-hidden="true">${KWIcon.rich(m.icon)}</span> ${esc(m.title)} <span class="kwm-left">${esc(left(m.expires_at))}</span></button>`).join('')}</div>`;
  }
  function sayOptions(m) {
    const dflt = (m.options || []).find(o => o.key === m.fallback);
    return {
      icon: m.icon, speaker: m.speaker || 'Your town', title: m.title, text: m.text,
      // An option marked `scene` is taken by doing it in the Home scene (js/scene-events.js), not here.
      options: (m.options || []).filter(o => !o.scene), fallback: m.fallback,
      note: [(m.options || []).some(o => o.scene) && global.KWSceneEvents ? global.KWSceneEvents.hint(m) : '', dflt ? `If you don't decide (${left(m.expires_at)}): ${dflt.label.toLowerCase()}.` : ''].filter(Boolean).join(' '),
    };
  }

  // ── Data and the stack ────────────────────────────────────────────────────
  function mount() {
    const doc = global.document;
    let el = doc.getElementById('kw-moments');
    if (!el) { el = doc.createElement('div'); el.id = 'kw-moments'; doc.body.appendChild(el); }
    return el;
  }
  function render() {
    if (!global.document || !global.document.body) return;
    mount().innerHTML = stackHtml(st.list);
    const bell = global.document.getElementById('kwm-bell-slot');
    if (bell) bell.innerHTML = bellHtml(st.list);
    if (global.KWNews) global.KWNews.refresh();   // the bell's count and its window
  }
  async function load() {
    if (typeof global.apiFetch !== 'function') return;
    try {
      const res = await global.apiFetch('/api/moments');
      if (!res.ok) return;
      const d = await res.json();
      st.list = d.moments || [];
      st.loaded = true;
      render();
    } catch (_) { /* offline */ }
  }

  // Sends an answer (from the dialogue, or from the Home scene: js/scene-events.js).
  // → { outcome } or { error }.
  async function answer(id, key) {
    const m = st.list.find(x => x.id === Number(id));
    if (!m) return { error: 'That has already been settled.' };
    st.answering = m.id;   // our own answer comes back as a live event too: no toast for it
    setTimeout(() => { if (st.answering === m.id) st.answering = null; }, 15000);
    const res = await global.apiFetch(`/api/moments/${m.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ choice: key }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 404) { st.list = st.list.filter(x => x.id !== m.id); render(); }
      return { error: d.error || 'That could not be done.' };
    }
    st.list = st.list.filter(x => x.id !== m.id);
    render();
    // What it changed shows at once: citizens, the outpost, the stores.
    showEffects();
    try { global.dispatchEvent(new global.CustomEvent('kw:moment-answered', { detail: { moment: m, choice: d.choice || key, outcome: d.outcome } })); } catch (_) { /* old browser */ }
    return { outcome: d.outcome };
  }
  async function open(id) {
    const m = st.list.find(x => x.id === Number(id));
    if (!m || !global.KWSay) return;
    st.openId = m.id;
    await global.KWSay.ask(Object.assign(sayOptions(m), { choose: key => answer(m.id, key) }));
  }

  function onEvent(ev) {
    if (!ev) return;
    if (ev.type === 'moment' && ev.moment) {
      if (!st.list.some(x => x.id === ev.moment.id)) st.list.push(ev.moment);
      st.list.sort((a, b) => new Date(a.expires_at) - new Date(b.expires_at));
      render();
    } else if (ev.type === 'moment_resolved') {
      // A default was taken while you watched (auto; older servers sent only
      // these), or you answered it on another device.
      const mine = st.answering === ev.id;
      const had = st.list.some(x => x.id === ev.id);
      st.list = st.list.filter(x => x.id !== ev.id);
      render();
      if (mine || !had) return;
      if (st.openId === ev.id && global.KWSay && global.KWSay.isOpen && global.KWSay.isOpen()) global.KWSay.close();   // its dialogue was up here
      if (typeof global.showToastNotification === 'function') global.showToastNotification(`🔔 ${ev.auto === false ? 'Answered on another device' : 'Decided for you'}: ${ev.outcome || ''}`, 'default');
      showEffects();
    }
  }

  // Pressing a card opens it. Listened for from the first moment the page is up, not from start(): someone who
  // signs in without a reload (a new player, a test account) never reached start(), and their cards did nothing.
  if (global.document && global.document.addEventListener) global.document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-kwm]');
    if (b) { e.preventDefault(); open(b.getAttribute('data-kwm')); }
  });
  function start() {
    if (st.timer) return;
    load();
    // The "time left" on each card, and a safety re-load now and then.
    st.timer = setInterval(() => { render(); }, 60000);
    setInterval(load, 10 * 60000);
  }
  function openFirst() { if (st.list[0]) open(st.list[0].id); else load().then(() => { if (st.list[0]) open(st.list[0].id); }); }

  if (global.document && typeof global.kwWhenReady === 'function') global.kwWhenReady(() => { const tok = global.localStorage && global.localStorage.getItem('kw_token'); if (tok) { st.token = tok; start(); } });
  // Signed in after the page loaded: Home opening is the first sign of it.
  // Someone else signed in on the same page: their cards, not the last player's.
  if (global.addEventListener) global.addEventListener('kw:home', e => {
    const tok = e.detail && e.detail.open && global.localStorage ? global.localStorage.getItem('kw_token') : null;
    if (!tok) return;
    if (!st.timer) start(); else if (st.token !== tok) load();
    st.token = tok;
  });

  global.KWMoments = { load, open, answer, openFirst, onEvent, start, list: () => st.list.slice(), _stackHtml: stackHtml, _bellHtml: bellHtml, _sayOptions: sayOptions, _storeChanges: storeChanges };
})(typeof window !== 'undefined' ? window : globalThis);
