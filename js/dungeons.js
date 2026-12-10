// ══════════════════════════════════════════════════════════════════════════
//  KWDungeon — the path screen of a dungeon run (docs/DUNGEONS.md §3, §9.4).
//
//  A party of four walks a small branching path of rooms on each floor:
//  fights, rests, treasure, and a boss at the end. This file shows where the
//  party stands, how hurt each citizen is, what they carry, and the ways on;
//  it sends each step and draws the answer.
//
//  The server decides everything (lib/dungeons.js there): what is in a room,
//  where the party may go, what a fight gave, how the run ended. Nothing here
//  rolls, counts loot or changes health.
//
//  Every fight is a battle on the board (js/tactics.js, docs/TACTICS.md):
//  this screen steps aside for it and comes back when the battle is left.
//  The party fights with what their classes have taught them. The card
//  battles, and with them the decks, the draft at the door, honing and the
//  "Class cards" window, left the dungeons on 2026-11-23 (TACTICS.md §8).
//
//  Dungeons sit on the world map (the server's lib/dungeon_map.js): each is
//  there for three days, every town that has found it may go in once, and
//  then it is gone and another opens somewhere else. The map draws a skull on
//  the tile (js/kwmap-dungeons.js); the tile's panel shows the dungeon's card
//  and takes the party of four (tileHtml, wireTile); The Land → Dungeons
//  lists the ones this town has found (listOpen). Dev Tools → Dungeons can
//  still start a test dungeon or a generated one, and can make the map's
//  dungeons come and go (devOpen).
//
//  The tavern's board has dungeons of its own (the server's
//  lib/dungeon_quests.js): two contracts a day, The Lantern Road (a story in
//  three chapters) and a rumour of a dungeon further off. The Road → Dungeons
//  opens that board (questsOpen): a card for each, then who goes and what
//  they pack.
// ══════════════════════════════════════════════════════════════════════════
(function (global) {
  'use strict';
  const doc = global.document;
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const toast = (m, t) => { if (typeof global.showToastNotification === 'function') global.showToastNotification(m, t || 'default'); };
  const S = { on: false, run: null, last: null, road: null, busy: false, win: null, talk: null };
  // Which run the window shows: a party stopped on the road home, waiting for an answer, comes before anything else.
  const shownRun = () => (S.road && S.road.meeting ? S.road : (S.run || S.last));
  const LANES = 3;

  // ── Words (pure) ────────────────────────────────────────────────────────
  const ENDINGS = {
    cleared:   { title: '👑 Dungeon cleared', line: 'The boss is beaten. The party comes home with everything it found.' },
    left:      { title: '↩ Turned back', line: 'The party turned back and kept everything it had found.' },
    fled:      { title: '🏃 Fled', line: 'The party ran from a fight and dropped half of what it carried.' },
    defeat:    { title: '☠ Driven out', line: 'The party lost a battle. Everything found on this run is lost.' },
    timed_out: { title: '⌛ The party came home', line: 'The run was left alone too long, so the party came home with what it had found.' },
    recalled:  { title: '↩ Called back', line: 'The party was called back on the road. They never went in, so your town can still try this dungeon once they are home.' },
  };
  const pct = n => Math.round((Number(n) || 0) * 100);
  const list = a => a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  // "12 wealth · Hide ×2", or the given words when there is nothing.
  function lootLine(loot, none) {
    const parts = [];
    if (loot && loot.wealth > 0) parts.push(`${loot.wealth} wealth`);
    ((loot && loot.items) || []).forEach(i => parts.push(`${i.icon ? i.icon + ' ' : ''}${i.name} ×${i.qty}`));
    return parts.length ? parts.join(' · ') : (none || 'Nothing yet');
  }
  function subtitle(run) {
    if (!run) return '';
    const d = run.dungeon;
    if (run.status === 'travelling') return `${d.tier_name} · On the road`;
    if (run.meeting) return `${d.tier_name} · Stopped on the road home`;
    return `${d.tier_name}${d.floors > 1 ? ` · Floor ${run.floor + 1} of ${d.floors}` : ''}${d.test ? ' · Test dungeon' : ''}${questTag(d.quest)}`;
  }
  // A dungeon from the tavern's board: what it is, in a few words, and what a clear pays.
  function questTag(q) { return !q ? '' : q.kind === 'story' ? ` · ${String(q.title || '').split(':')[0]} ${q.chapter} of ${q.of}` : ' · Contract'; }
  function questLineHtml(q) {
    if (!q) return '';
    const pay = lootLine(q.reward, '');
    return `<p class="kwdg-quest-line">${kwi('quests')} <b>${esc(q.kind === 'story' ? q.title : 'A contract from the tavern')}</b>${pay ? `: a clear pays ${esc(pay)} on top of what they find.` : '.'}</p>`;
  }
  // What a room is, in words, for screen readers and the tooltip.
  function roomWords(r) {
    let s = r.label;
    if (r.enemies && r.enemies.length) s += ': ' + list(r.enemies.map(e => e.name));
    if (r.current) s += '. The party is here';
    else if (r.visited) s += '. Already passed';
    else if (r.can_enter) s += '. You can go here';
    return s + '.';
  }

  // ── Markup (pure) ───────────────────────────────────────────────────────
  // A face: the battle screen's own (css/tactics.css), filled from the villager sheet after each paint (faces, below).
  const faceHtml = big => `<span class="kwtc-hero-face kwdg-face${big ? ' is-big' : ''}" aria-hidden="true"><i>${kwi('calm')}</i><canvas width="88" height="88"></canvas></span>`;
  const first = n => String(n || '').split(' ')[0];

  // ── The omen at the door (the server's lib/dungeon_bonds.js) ─────────────
  // Three cards, face down. The party draws one: a blessing or a curse for as long as it is inside. What each holds
  // is the server's; the screen is told only after the draw, and then turns all three over (the one drawn first).
  const ORD = ['first', 'second', 'third'];
  const cardBack = '<span class="kwdg-omen-back" aria-hidden="true"><span>' + kwi('spark') + '</span></span>';
  function omenHtml(p) {
    return `<div class="kw-box kwdg-pending kwdg-omen"><div class="kw-box-title">${kwi('spark')} The omen</div><p>${esc(p.text || '')}</p>`
      + `<div class="kwdg-omen-row" role="group" aria-label="Three cards, face down">`
      + Array.from({ length: p.cards || 3 }, (_, i) => `<button type="button" class="kwdg-omen-c" data-action="choose" data-option="omen:${i}" aria-label="Draw the ${ORD[i] || 'next'} card"><span class="kwdg-omen-in">${cardBack}</span></button>`).join('')
      + `</div><p class="kw-note">Choose one. Whatever it is, the party carries it until it leaves.</p></div>`;
  }
  function omenShownHtml(omen) {
    if (!omen || !omen.cards) return '';
    const got = omen.cards[omen.picked] || {};
    return `<div class="kw-box kwdg-omen is-drawn" role="status"><div class="kw-box-title">${kwi('spark')} The omen: ${got.kind === 'curse' ? 'a curse' : 'a blessing'}</div>`
      + `<div class="kwdg-omen-row">` + omen.cards.map((c, i) => `<div class="kwdg-omen-c is-shown is-${esc(c.kind)} ${i === omen.picked ? 'is-drawn' : 'is-left'}"${i === omen.picked ? '' : ' aria-hidden="true"'}><span class="kwdg-omen-in">${cardBack}`
        + `<span class="kwdg-omen-front"><span class="kwdg-omen-ico" aria-hidden="true">${esc(c.icon)}</span><b>${esc(c.name)}</b><i>${c.kind === 'curse' ? 'Curse' : 'Blessing'}</i><small>${esc(c.says)}</small></span></span></div>`).join('') + `</div>`
      + `<p><b>${esc(got.icon || '')} ${esc(got.name || '')}.</b> ${esc(got.says || '')} The other two are what the party did not draw.</p></div>`;
  }

  // ── The talk by the fire (the server's lib/dungeon_bonds.js; the town's own Talk to…) ──
  // At a rest: rest in full, or rest a little while two of the party talk about a topic the player picks. The
  // chooser: tap two of the party (the first speaks), then a topic. What is known of what each likes is marked.
  function talkPickHtml(tk, st) {
    if (!tk) return '';
    const sel = (st && st.who) || [], topic = st && st.topic, a = tk.members.find(m => m.id === sel[0]), b = tk.members.find(m => m.id === sel[1]);
    const marks = key => [a, b].filter(Boolean).map(m => ((m.known.likes || []).includes(key) ? `<span title="${esc(first(m.name))} is known to like this">${kwi('heart')}</span>` : m.known.dull === key ? `<span title="${esc(first(m.name))} is known to find this dull">${kwi('sleep')}</span>` : '')).join('');
    return `<div class="kwdg-talk-pick"><p><b>Who talks?</b> Choose two: the first speaks.</p>`
      + `<div class="kwdg-talk-who" role="group" aria-label="Who talks">` + tk.members.map(m => { const at = sel.indexOf(m.id); return `<button type="button" class="kwdg-talker${at >= 0 ? ' is-on' : ''}" data-action="talk-who" data-id="${esc(m.id)}" aria-pressed="${at >= 0}">${faceHtml()}<span>${esc(first(m.name))}${at === 0 ? ' <i>speaks</i>' : at === 1 ? ' <i>listens</i>' : ''}</span></button>`; }).join('') + `</div>`
      + `<p><b>About what?</b> ${a && b ? 'A topic one of them likes goes better; one they find dull, worse.' : 'Choose who talks first.'}</p>`
      + `<div class="kwdg-topics" role="group" aria-label="What they talk about">` + tk.topics.map(t => `<button type="button" class="kwdg-topic${topic === t.key ? ' is-on' : ''}" data-action="talk-topic" data-topic="${esc(t.key)}" aria-pressed="${topic === t.key}">${esc(t.icon)} ${esc(t.label)} ${marks(t.key)}</button>`).join('') + `</div>`
      + `<p class="kw-note">${kwi('heart')} known to like it · ${kwi('sleep')} known to find it dull. What is not marked has not come up between them yet. If they get along their bond grows by ${tk.gain}; if not it slips by ${Math.abs(tk.loss)}.</p>`
      + `<div class="kwdg-btns"><button type="button" class="kw-btn primary" data-action="talk-go"${a && b && topic ? '' : ' disabled'}>${kwi('fire')} Let them talk</button><button type="button" class="kw-btn" data-action="talk-close">Back</button></div></div>`;
  }
  // The scene: the two of them either side of the fire, what was said, and what came of it.
  const BOND_WORDS = { strangers: 'strangers', acquaintances: 'acquaintances', friends: 'friends', close: 'close friends', bonded: 'bonded', partners: 'partners' };
  function talkedHtml(t) {
    if (!t) return '';
    const grew = t.was_state && t.bond_state && t.was_state !== t.bond_state;
    return `<div class="kw-box kwdg-talked ${t.got_along ? 'is-good' : 'is-flat'}" role="status"><div class="kw-box-title">${kwi('fire')} By the fire: ${esc(first(t.a.name))} and ${esc(first(t.b.name))} talk about ${esc(String(t.topic_label || '').toLowerCase())}</div>`
      + `<div class="kwdg-scene"><div class="kwdg-scene-who">${faceHtml(true)}<b>${esc(first(t.a.name))}</b></div>`
      + `<div class="kwdg-scene-says"><span class="kwdg-scene-topic" aria-hidden="true">${(t.icon ? esc(t.icon) : kwi('chat'))}</span>` + (t.lines || []).map((l, i) => `<p class="kwdg-say ${l.who === t.a.id ? 'is-a' : 'is-b'}" style="--kwdg-i:${i}">${esc(l.text)}</p>`).join('') + `</div>`
      + `<div class="kwdg-scene-who">${faceHtml(true)}<b>${esc(first(t.b.name))}</b></div></div>`
      + `<p class="kwdg-talk-end"><b>${t.got_along ? 'They got along.' : 'It fell flat.'}</b> Their bond ${t.delta > 0 ? 'grows by ' + t.delta : t.delta < 0 ? 'slips by ' + Math.abs(t.delta) : 'is as it was'}${grew ? `: they are ${esc(BOND_WORDS[t.bond_state] || t.bond_state)} now` : ''}. `
      + `${t.got_along ? `The two of them rested in full (${t.rested_full}%); everyone else ${t.rested}%.` : `Everyone rested a while (${t.rested}%).`}</p></div>`;
  }
  function partyHtml(party) {
    return `<div class="kwdg-party" role="list" aria-label="The party">${(party || []).map(m => {
      const w = m.max ? Math.max(0, Math.min(100, Math.round(m.hp / m.max * 100))) : 0;
      const state = m.down ? 'Down' : `${m.hp} of ${m.max} health`;
      // Who of the party they are bound to (the server's lib/dungeon_bonds.js): a little more health for it, and a tenth less from every hit when side by side.
      const bonds = m.bonds || [], bondWords = bonds.length ? `Bound to ${list(bonds.map(b => `${b.name} (${b.label})`))}: ${m.bond_health}% more health in this party, and side by side in a fight each takes a tenth less from every hit.` : '';
      return `<div class="kwdg-member${m.down ? ' is-down' : ''}" role="listitem" aria-label="${esc(m.name)}: ${esc(state)}${m.was_down && !m.down ? ', went down earlier' : ''}${bondWords ? '. ' + esc(bondWords) : ''}">`
        + faceHtml()
        + `<div class="kwdg-member-name">${esc(m.name)}${m.was_down ? ' <span class="kwdg-mark" title="Went down on this run: rolls for injury when it ends">' + kwi('plus') + '</span>' : ''}</div>`
        + `<div class="kwdg-hp" aria-hidden="true"><span style="width:${w}%"></span></div>`
        + `<div class="kwdg-member-hp">${m.down ? 'Down' : `${m.hp} / ${m.max}`}</div>`
        + (bonds.length ? `<div class="kwdg-bonds" title="${esc(bondWords)}">${bonds.map(b => `<span class="kwdg-bond is-${esc(b.kind)}">${esc(b.icon)} ${esc(b.name.split(' ')[0])}</span>`).join('')}<span class="kwdg-bond-plus">+${m.bond_health}% health</span></div>` : '')
        + `</div>`;
    }).join('')}</div>`;
  }
  // The whole floor: rooms placed by step (left to right) and lane, with the links between them.
  function mapHtml(run) {
    const rooms = run.rooms || [];
    const steps = rooms.reduce((n, r) => Math.max(n, r.step), 1);
    const x = r => (r.step - 0.5) / steps * 100, y = r => (r.lane - 0.5) / LANES * 100;
    const byId = {}; rooms.forEach(r => { byId[r.id] = r; });
    const lines = rooms.map(r => (r.next || []).map(id => {
      const t = byId[id]; if (!t) return '';
      const walked = (r.visited || r.current) && (t.visited || t.current);
      const open = r.current && t.can_enter;
      return `<line x1="${x(r).toFixed(2)}" y1="${y(r).toFixed(2)}" x2="${x(t).toFixed(2)}" y2="${y(t).toFixed(2)}" class="${walked ? 'is-walked' : open ? 'is-open' : ''}"/>`;
    }).join('')).join('');
    const live = run.status === 'active';
    // The wrap scrolls sideways on its own when a long floor is wider than the window.
    return `<div class="kwdg-map-wrap"><div class="kwdg-map" style="--kwdg-steps:${steps}" role="group" aria-label="Floor ${run.floor + 1}: the rooms, from the door on the left to the last room on the right">`
      + `<svg class="kwdg-links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">${lines}</svg>`
      + rooms.map(r => {
        const cls = ['kwdg-room', 'kwdg-' + r.type, r.current ? 'is-here' : '', r.visited && !r.current ? 'is-passed' : '', r.can_enter ? 'can-enter' : ''].filter(Boolean).join(' ');
        const can = live && r.can_enter;
        return `<button type="button" class="${cls}" style="left:${x(r).toFixed(2)}%;top:${y(r).toFixed(2)}%" data-action="enter" data-room="${esc(r.id)}"`
          + `${can ? '' : ' disabled'}${r.current ? ' aria-current="step"' : ''} aria-label="${esc(roomWords(r))}" title="${esc(roomWords(r))}">`
          + `<span class="kwdg-room-ico" aria-hidden="true">${esc(r.icon)}</span><span class="kwdg-room-lbl" aria-hidden="true">${esc(r.label)}</span></button>`;
      }).join('') + `</div></div>`;
  }
  // ── Event rooms (the server's lib/dungeon_events.js) ─────────────────────
  // An option is certain, a try (someone of the party tries it: the chance and
  // who are shown) or a gamble (plain odds). The server decides all of it; the
  // screen says what each option would bring before it is chosen, and what
  // came of it after.
  function oddsHtml(o) {
    if (o.kind === 'certain') return `<span class="kwdg-ev-says">${esc(o.text === 'nothing' ? (o.cost ? 'The party goes on its way.' : 'Nothing happens.') : cap(o.text) + '.')}</span>`;
    const who = o.who ? `<b>${esc(o.who.name)}</b> (${esc(o.who.role)}) tries` : o.kind === 'gamble' ? 'A gamble' : '';
    return `<span class="kwdg-ev-says"><span class="kwdg-ev-line"><span class="kwdg-odds${o.chance >= 70 ? ' is-good' : o.chance < 40 ? ' is-poor' : ''}" title="${o.kind === 'try' ? `Suits ${esc(o.suits || 'anyone')}. A good ${esc(o.stat || 'stat')} helps.` : 'The same odds whoever is in the party.'}">${o.chance != null ? o.chance + '%' : '–'}</span> ${who}${o.kind === 'try' && o.who && !o.who.suited && o.suits ? ` <i>(better with ${esc(o.suits)})</i>` : ''}</span>`
      + `<span class="kwdg-ev-ends"><span><b>If it comes off:</b> ${esc(o.win || 'nothing')}.</span><span><b>If not:</b> ${esc(o.lose || 'nothing')}.</span></span></span>`;
  }
  const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : '');
  function eventHtml(p) {
    return `<div class="kw-box kwdg-pending kwdg-ev"><div class="kw-box-title">${(p.icon ? KWIcon.rich(p.icon) : kwi('ask'))} ${esc(p.title)}</div><p>${esc(p.text)}</p>`
      + (p.options || []).map(o => `<div class="kwdg-option kwdg-ev-opt${o.disabled ? ' is-off' : ''}"><button type="button" class="kw-btn primary" data-action="choose" data-option="${esc(o.key)}"${o.disabled ? ' disabled' : ''}>${esc(o.label)}${o.cost ? ` <span class="kwdg-cost">${kwi('wealth')} ${o.cost}</span>` : ''}</button>`
        + (o.disabled ? `<span class="kwdg-ev-says">${esc(o.why || 'Not now.')}</span>` : oddsHtml(o)) + `</div>`).join('')
      + `<p class="kw-note">${p.rope ? 'There is a rope in the pack: the first try that misses costs nothing, and uses it up. ' : ''}Coin is paid from what the party is carrying. Nothing here can take the last of anyone's health.</p></div>`;
  }
  // What came of the event in this room: the choice, the roll if there was one, and each thing it changed.
  function happenedHtml(h) {
    if (!h) return '';
    const roll = h.kind === 'certain' ? '' : `<p class="kwdg-roll ${h.won ? 'is-won' : 'is-lost'}">${h.who ? `${esc(h.who.name)} tried it` : 'The party took the gamble'}: a ${h.chance}% chance. <b>${h.won ? 'It came off.' : 'It did not come off.'}</b></p>`;
    const lines = (h.lines || []).concat(h.after_lines || []);
    return `<div class="kw-box kwdg-happened" role="status"><div class="kw-box-title">${(h.icon ? KWIcon.rich(h.icon) : kwi('ask'))} ${esc(h.title)}: ${esc(h.label)}</div>${roll}<p>${esc(h.text)}${h.after_text ? ' ' + esc(h.after_text) : ''}</p>`
      + (lines.length ? `<ul class="kwdg-lines">${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : '') + `</div>`;
  }
  // The party's supplies (the server's lib/dungeon_supplies.js): each with how many are left and a way to use it
  // between rooms: on one citizen (a bandage, a tonic), on everyone (rations), or not from here (a torch, a rope).
  function packHtml(run) {
    const pack = run.pack || [];
    if (!pack.length) return '';
    const who = (run.party || []).map(m => `<option value="${esc(m.id)}">${esc(m.name)}${m.down ? ' (down)' : ` (${m.hp}/${m.max})`}</option>`).join('');
    return `<div class="kwdg-pack" role="group" aria-label="Supplies"><b class="kwdg-pack-t">${kwi('inventory')} Pack</b>` + pack.map(s => {
      const can = run.can_use && s.use;
      return `<div class="kwdg-supply${can ? '' : ' is-off'}" title="${esc(s.says)}"><span class="kwdg-supply-n">${esc(s.icon)} ${esc(s.name)} <i>×${s.qty}</i></span>`
        + (s.use === 'one' && can ? `<select class="kwdg-supply-who" data-supply-who="${esc(s.key)}" aria-label="Who uses the ${esc(s.name)}">${who}</select>` : '')
        + (can ? `<button type="button" class="kw-btn" data-action="use" data-item="${esc(s.key)}">Use</button>` : `<span class="kwdg-supply-why">${esc(s.use ? 'In a fight, use it from the battle.' : (s.why || ''))}</span>`) + `</div>`;
    }).join('') + `</div>`;
  }
  // What the run carries besides loot: blessings, curses and keepsakes, each a chip that says what it does.
  function carriedHtml(carried) {
    const c = carried || [];
    if (!c.length) return '';
    return `<div class="kwdg-carried" role="list" aria-label="Blessings, curses and keepsakes">` + c.map(x =>
      `<span class="kwdg-chip is-${esc(x.kind)}" role="listitem" tabindex="0" title="${esc(x.says)}" aria-label="${esc(x.kind === 'keepsake' ? 'Keepsake' : x.kind === 'curse' ? 'Curse' : 'Blessing')}: ${esc(x.name)}. ${esc(x.says)}">${esc(x.icon)} ${esc(x.name)}${x.who_name ? `: ${esc(x.who_name)}` : ''}${x.fights ? ` <i>(next fight)</i>` : ''}</span>`).join('') + `</div>`;
  }

  // The thing the room in front of the party wants: a fight, or an answer.
  function pendingHtml(run) {
    const p = run.pending;
    if (!p) return '';
    if (p.kind === 'event') return eventHtml(p);
    if (p.kind === 'omen') return omenHtml(p);
    if (p.kind === 'battle') {
      const here = (run.rooms || []).find(r => r.current) || {};
      // An event's fight is against whoever the option woke (the server names them), not the room's own list.
      const who = list((p.foes || here.enemies || []).map(e => e.name));
      return `<div class="kw-box kwdg-pending"><div class="kw-box-title">${p.room === 'boss' ? kwi('crown') + ' The boss' : p.room === 'elite' ? kwi('skull') + ' An elite fight' : kwi('battles') + ' A fight'}</div>`
        + `<p>${who ? esc(who) + ' block the way.' : 'Something blocks the way.'} The party cannot walk on until the fight is won.</p>`
        + `<div class="kwdg-btns"><button type="button" class="kw-btn primary" data-action="fight">${kwi('battles')} Fight</button>`
        + `<button type="button" class="kw-btn danger" data-action="flee">${kwi('walk')} Flee the dungeon</button></div>`
        + `<p class="kw-note">Fleeing ends the run and the party drops half of what it carries.</p></div>`;
    }
    const title = p.kind === 'landing' ? kwi('door') + ' A landing between floors' : kwi('fire') + ' A place to rest';
    // "Let two of them talk" opens the chooser in place of the options.
    if (p.talk && S.talk && S.talk.open) return `<div class="kw-box kwdg-pending"><div class="kw-box-title">${kwi('fire')} A talk by the fire</div>${talkPickHtml(p.talk, S.talk)}</div>`;
    return `<div class="kw-box kwdg-pending"><div class="kw-box-title">${title}</div>`
      + (p.options || []).map(o => `<div class="kwdg-option"><button type="button" class="kw-btn primary" ${o.key === 'talk' ? 'data-action="talk-open"' : `data-action="choose" data-option="${esc(o.key)}"`}>${esc(o.label)}</button><span>${esc(o.text)}</span></div>`).join('')
      + `</div>`;
  }
  // The ways on from where the party stands, as buttons that say what each room is (the map's rooms do the same).
  // The teaching dungeon: what the room the party stands in teaches (or, standing at a door or in a room that is done
  // with, the room ahead). Shown above everything else about the room.
  function lessonBoxHtml(run) {
    const rooms = run.rooms || [], here = rooms.find(r => r.current), ahead = rooms.find(r => r.can_enter);
    const r = (run.pending && run.pending.kind !== 'omen' && here && here.lesson) ? here : (ahead && ahead.lesson ? ahead : (here && here.lesson ? here : null));
    if (!r || !r.lesson || run.status !== 'active') return '';
    return `<div class="kw-box kwdg-lesson-box" role="note"><div class="kw-box-title">${kwi('book')} ${esc(r.lesson.title)} <span class="kwdg-hall-count">${r === ahead ? 'the next room' : 'this room'}: ${esc(r.label)}</span></div><p>${esc(r.lesson.text)}</p></div>`;
  }
  function waysHtml(run) {
    const open = (run.rooms || []).filter(r => r.can_enter);
    if (!open.length || run.pending) return '';
    return `<div class="kw-box kwdg-ways"><div class="kw-box-title">The way on</div><p class="kwdg-intro">${open.length > 1 ? `There are ${open.length} ways on. Choose one here, or on the path.` : 'One way on.'}</p>`
      + open.map(r => `<button type="button" class="kwdg-way kwdg-way-${esc(r.type)}" data-action="enter" data-room="${esc(r.id)}"><span class="kwdg-way-icon" aria-hidden="true">${esc(r.icon)}</span><span><b>${esc(r.label)}</b>${(r.enemies || []).length ? `<i>${esc(list(r.enemies.map(e => e.name)))}</i>` : ''}</span></button>`).join('')
      + `</div>`;
  }
  // The run, full screen (docs/DUNGEONS.md §21): the party down one side, the path in the middle, the room on the
  // other side, what they carry under the party. On a narrow screen the four stack in that order.
  function runHtml(run) {
    const d = run.dungeon, moves = (run.moves || []).length, atDoor = !run.room;
    const hint = run.pending ? '' : moves ? `<p class="kwdg-hint">Choose the next room${moves > 1 ? ': there are ' + moves + ' ways on' : ''}.</p>` : '';
    const opened = (run.chests || []).filter(c => c.seen);
    return `<div class="kwdg kwdg-run">`
      + `<header class="kwdg-run-head"><p class="kwdg-intro">${esc(d.intro)}${d.boss ? ` At the end: ${esc(d.boss)}.` : ''}${d.suggested_party ? ` <span class="kwdg-scale">Written for a party of ${esc(d.suggested_party)}.</span>` : ''}${d.safe ? ' <span class="kwdg-scale">' + kwi('clan') + ' A safe place: nobody who falls here is hurt.</span>' : ''}</p>`
      + questLineHtml(d.quest) + `</header>`
      + `<div class="kwdg-cols">`
      + `<section class="kwdg-col kwdg-col-party" aria-label="The party">` + partyHtml(run.party) + `</section>`
      + `<section class="kwdg-col kwdg-col-map" aria-label="The path">`
      // At the door the omen comes first, above the path: the cards to draw, or the three turned over.
      + (atDoor && run.pending && run.pending.kind === 'omen' ? pendingHtml(run) : atDoor && run.omen && run.status === 'active' ? omenShownHtml(run.omen) : '')
      + mapHtml(run)
      + hint
      + `</section>`
      + `<section class="kwdg-col kwdg-col-room" aria-label="This room">`
      + lessonBoxHtml(run)
      + (run.pending && run.pending.kind === 'event' ? '' : happenedHtml(run.happened))
      + talkedHtml(run.talked)
      + (atDoor && run.pending && run.pending.kind === 'omen' ? '' : pendingHtml(run))
      + waysHtml(run)
      + `</section>`
      + `<section class="kwdg-col kwdg-col-kit" aria-label="What they carry">`
      + carriedHtml(run.carried)
      + packHtml(run)
      + chestsHtml(opened)
      + `</section>`
      + `</div>`
      + `<div class="kwdg-foot"><div class="kwdg-loot" aria-live="polite"><b>Carried:</b> ${esc(lootLine(lootShown(run.loot, run.chests)))}</div>`
      + `<div class="kwdg-btns">`
      + (run.can_leave ? `<button type="button" class="kw-btn" data-action="leave">↩ Turn back and keep it</button>` : '')
      + `</div></div></div>`;
  }
  // ── Chests (the server's lib/dungeon_loot.js; js/chest.js opens them) ────
  const RARITY = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' };
  // What the run carries, without the pieces of chests not opened on screen yet (so the list does not give them away).
  function lootShown(loot, chests) {
    const shut = (chests || []).filter(c => !c.seen);
    if (!loot || !shut.length) return loot;
    const items = (loot.items || []).map(i => ({ ...i }));
    for (const c of shut) { const it = items.find(i => (i.item_key || i.item) === c.item && i.qty > 0); if (it) it.qty -= 1; }
    return { ...loot, items: items.filter(i => i.qty > 0) };
  }
  // The bubble over a piece of gear: what it is and does (the chest's own words for it: js/chest.js aboutLine).
  function tipHtml(c) {
    const line = global.KWChest && global.KWChest.aboutLine ? global.KWChest.aboutLine(c.about) : '', says = (c.about && c.about.says) || '';
    const own = c.named && global.KWChest && global.KWChest.namedLine ? global.KWChest.namedLine(c) : '';
    return `<span class="kwdg-tip" role="tooltip"><b>${esc(c.name)}</b><span class="kwdg-tip-from">${esc(RARITY[c.rarity] || c.rarity)} · from ${esc(((c.chest && c.chest.name) || 'a chest').toLowerCase())}</span>${own ? `<span class="kwdg-tip-own">${kwi('crest')} ${esc(own)}</span>` : ''}${line ? `<span class="kwdg-tip-line">${esc(line)}</span>` : ''}${says ? `<span class="kwdg-tip-says">${esc(says)}</span>` : ''}</span>`;
  }
  // The chests a run has found: each a chip in its piece's colour, or "still shut" for one not opened on screen yet.
  function chestsHtml(chests) {
    const list = chests || [];
    if (!list.length) return '';
    return `<div class="kw-box kwdg-chests"><div class="kw-box-title">${kwi('gift')} Chests <span class="kwdg-hall-count">${list.length}</span></div><div class="kwdg-chest-row">`
      + list.map(c => c.seen
        ? `<span class="kwdg-chest-chip kwdg-rar-${esc(c.rarity)}${c.named ? ' is-named' : ''}" tabindex="0">${c.named ? kwi('crest') + ' ' : ''}${(c.icon ? esc(c.icon) : kwi('crate'))} ${esc(c.name)} <i>${esc(RARITY[c.rarity] || c.rarity)}</i>${tipHtml(c)}</span>`
        : `<span class="kwdg-chest-chip is-shut">${((c.chest && c.chest.icon) ? esc((c.chest && c.chest.icon)) : kwi('crate'))} ${esc((c.chest && c.chest.name) || 'A chest')} <i>still shut</i></span>`).join('')
      + `</div></div>`;
  }
  // A chest the screen has not opened yet is opened now, one at a time, over the path screen (never over a battle:
  // the window is put away for those). What it holds was settled when it was found; this only shows it, then says so.
  const CH = { playing: false, shown: {} };
  async function chestCheck() {
    const run = S.run || S.last;
    if (!run || !S.win || CH.playing || !global.KWChest) return;
    const next = (run.chests || []).find(c => !c.seen && !CH.shown[run.id + ':' + c.id]);
    if (!next) return;
    CH.playing = true; CH.shown[run.id + ':' + next.id] = true;
    try {
      await global.KWChest.open(next, { where: `${run.dungeon.tier_name} · ${run.dungeon.name}` });
      const res = await global.apiFetch('/api/dungeons/run/chest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ run_id: run.id, id: next.id }) });
      const d = await res.json().catch(() => ({}));
      CH.playing = false;
      if (res.ok && d && d.ok) take(d); else chestCheck();
    } catch (e) { CH.playing = false; }
  }
  // The loot table, as the server has it: for each kind of chest, the chance of each rarity at each skull.
  const LT = { data: null, win: null };
  function lootHtml(d) {
    if (!d) return '<p class="kw-empty">Reading the table…</p>';
    if (d.error) return `<p class="kw-empty">${esc(d.error)}</p>`;
    const pctOf = x => (x <= 0 ? '<span class="kwdg-lt-none">–</span>' : `${x < 1 ? x : Math.round(x)}%`);
    return `<div class="kwdg kwdg-lt"><p class="kwdg-intro">A chest holds one piece of gear. How rare it is depends on the dungeon's skull and the kind of chest: a <b>wooden</b> one is in a treasure room now and then, every <b>elite</b> guards an iron-bound one, and every <b>boss</b> a gilded one. What a chest holds is settled when it is found, so opening it again changes nothing.${d.luck && d.luck !== 1 ? ` <b>Luck ×${esc(d.luck)}</b> is in these numbers.` : ''}</p>`
      + (d.table || []).map(t => `<div class="kw-box"><div class="kw-box-title">${esc(t.icon)} ${esc(t.name)} <span class="kwdg-hall-count">${esc(t.says || '')}</span></div>`
        + `<table class="kwdg-lt-table"><thead><tr><th scope="col">Skull</th>${(d.rarities || []).map(r => `<th scope="col" class="kwdg-rar-${esc(r)}">${esc(RARITY[r] || r)}</th>`).join('')}</tr></thead><tbody>`
        + (t.tiers || []).map(row => { const tr = (d.tiers || []).find(x => x.key === row.tier) || { skull: '', name: row.tier }; return `<tr><th scope="row">${dot(row.tier)}${esc(tr.name)}</th>${row.odds.map((x, i) => `<td class="kwdg-rar-${esc((d.rarities || [])[i])}">${pctOf(x)}</td>`).join('')}</tr>`; }).join('')
        + `</tbody></table></div>`).join('')
      + namedHtml(d.named)
      + `</div>`;
  }
  // The bosses' own named pieces (the server's lib/dungeon_loot.js NAMED): the chance by skull, and each boss's two,
  // with what each is and does and whether this town has won it.
  function namedHtml(n) {
    if (!n || !(n.bosses || []).length) return '';
    const line = p => (global.KWChest && global.KWChest.aboutLine ? global.KWChest.aboutLine(p.about) : '');
    return `<div class="kw-box kwdg-named"><div class="kw-box-title">${kwi('crest')} The bosses' own <span class="kwdg-hall-count">${esc(n.won || 0)} of ${esc(n.of || 0)} won</span></div>`
      + `<p class="kwdg-intro">Every boss has two pieces that nothing else gives and no workshop makes: something it wore, and its own weapon. Its gilded chest is asked first whether it holds one; if it does, that is the chest's piece. About ${esc(100 - (n.weapon || 30))} in a hundred of them are the worn piece and ${esc(n.weapon || 30)} the weapon, and a piece your town has never won comes before one it has. They are not for trade.</p>`
      + `<div class="kwdg-named-odds" role="list" aria-label="The chance by skull">${(n.odds || []).map(o => `<span role="listitem">${dot(o.tier)}<b>${esc(o.chance)}%</b></span>`).join('')}</div>`
      + `<div class="kwdg-named-list">` + n.bosses.map(b => `<div class="kwdg-named-boss"><div class="kwdg-named-who">${(b.icon ? esc(b.icon) : kwi('crown'))} <b>${esc(b.name)}</b>${(b.lands || []).length ? ` <i>${esc(b.lands.join(', '))}</i>` : ''}</div>`
        + b.pieces.map(p => `<div class="kwdg-named-piece kwdg-rar-${esc(p.rarity)}${p.won ? ' is-won' : ''}"><span class="kwdg-named-ico" aria-hidden="true">${(p.icon ? esc(p.icon) : kwi('crate'))}</span><span class="kwdg-named-what"><b>${esc(p.name)}</b> <i>${esc(RARITY[p.rarity] || p.rarity)}</i>`
          + `${line(p) ? `<span class="kwdg-tip-line">${esc(line(p))}</span>` : ''}${p.about && p.about.says ? `<span class="kwdg-tip-says">${esc(p.about.says)}</span>` : ''}</span><span class="kwdg-named-won">${p.won ? kwi('check') + ' won' : 'not yet'}</span></div>`).join('')
        + `</div>`).join('') + `</div></div>`;
  }
  function lootOpen() {
    if (!global.KWWindow) return null;
    LT.win = global.KWWindow.open({ id: 'dungeon-loot', title: 'What chests hold', subtitle: 'The loot table', icon: 'gift', size: 'M', render(body) { body.innerHTML = lootHtml(LT.data); }, onClose() { LT.win = null; } });
    (async () => {
      try { const res = await global.apiFetch('/api/dungeons/loot'); const d = await res.json().catch(() => ({})); LT.data = res.ok && d.ok ? d : { error: (d && d.error) || 'The table could not be read.' }; }
      catch (e) { LT.data = { error: 'Connection hiccup. Try again.' }; }
      if (LT.win) { try { LT.win.refresh(); } catch (e) { /* closed */ } }
    })();
    return LT.win;
  }

  // A quest's dungeon, at the end: what it paid (it is in what came home), or that it pays only for a clear.
  function questEndHtml(q) {
    if (!q) return '';
    const story = q.kind === 'story', head = story ? `${kwi('lantern')} ${esc(q.title)}` : kwi('quests') + ' The contract';
    if (!q.paid) return `<div class="kw-box kwdg-quest-end"><div class="kw-box-title">${head}</div><p>${story ? 'The chapter is not done. It is on the board again when the board next turns over.' : 'A contract pays only for a clear. This one is spent.'}</p></div>`;
    return `<div class="kw-box kwdg-quest-end is-paid"><div class="kw-box-title">${head}${story && q.of ? ` <span class="kwdg-hall-count">chapter ${esc(q.chapter)} of ${esc(q.of)}</span>` : ''}</div>`
      + (story && q.outro ? `<p class="kwdg-pitch">They ${esc(q.outro)}</p>` : '')
      + `<p><b>Paid:</b> ${esc(lootLine(q.paid, 'nothing'))}.</p>`
      + (q.honour ? `<p class="kwdg-honour">From this day the town's chronicle calls them <b>${esc(q.honour)}</b>.</p>` : '')
      + `</div>`;
  }
  // ── Something met on the road home (the server's lib/dungeon_road.js; docs/DUNGEONS.md §24) ──
  // The party has stopped half way home and waits to be told what to do: the meeting, its choices with their odds
  // (as an event room's), and what they are carrying. Or, where the choice was to fight, the way into the battle.
  function meetHtml(run, now) {
    const m = run.meeting || {}, fighting = m.state === 'fighting', safe = (m.options || []).find(o => o.safe);
    return `<div class="kwdg kwdg-end kwdg-meet">`
      + `<div class="kw-box kwdg-walk is-stopped"><div class="kw-box-title">${kwi('walk')} On the road home</div>${roadHtml(run, true, now, m.icon ? KWIcon.rich(m.icon) : kwi('ask'))}`
      + `<p class="kwdg-walk-line">The party has stopped. <b>They are waiting for you.</b></p></div>`
      + partyHtml(run.party)
      + `<div class="kw-box kwdg-pending kwdg-ev kwdg-meeting"><div class="kw-box-title">${(m.icon ? KWIcon.rich(m.icon) : kwi('ask'))} ${esc(m.title || 'Something on the road')}</div><p class="kwdg-pitch">${esc(m.text || '')}</p>`
      + `<p class="kwdg-meet-load"><b>They are carrying:</b> ${esc(lootLine(m.carrying, 'nothing'))}</p>`
      + (fighting
        ? `<p>It has come to a fight, and the fight is not over.</p><div class="kwdg-btns"><button type="button" class="kw-btn primary" data-action="meet-fight" data-battle="${esc(m.battle_id)}">${kwi('battles')} To the fight</button></div>`
        : (m.options || []).map(o => `<div class="kwdg-option kwdg-ev-opt${o.disabled ? ' is-off' : ''}"><button type="button" class="kw-btn primary" data-action="meet" data-option="${esc(o.key)}"${o.disabled ? ' disabled' : ''}>${esc(o.label)}</button>`
            + (o.disabled ? `<span class="kwdg-ev-says">${esc(o.why || 'Not now.')}</span>` : oddsHtml(o)) + `</div>`).join(''))
      + `<p class="kw-note">Nothing they carry reaches your stores until this is settled. A toll is taken from the wealth they carry, never more than half.${!fighting && safe ? ` Left for ${esc(m.idle_hours || 24)} hours, they will ${esc(safe.label[0].toLowerCase() + safe.label.slice(1))} and walk on.` : ''}</p></div>`
      + `<div class="kwdg-btns"><button type="button" class="kw-btn" data-action="close">Close</button></div></div>`;
  }
  // What came of a meeting, on the run's last screen: the choice, the roll if there was one, the fight if it came to one, and what changed.
  function metHtml(h, road) {
    if (!h) return '';
    const roll = h.kind === 'certain' || h.chance == null ? '' : `<p class="kwdg-roll ${h.won ? 'is-won' : 'is-lost'}">${h.who ? `${esc(h.who.name)} tried it` : 'The party took the chance'}: a ${esc(h.chance)}% chance. <b>${h.won ? 'It came off.' : 'It did not come off.'}</b></p>`;
    const fight = h.fought ? `<p class="kwdg-roll ${h.won_fight ? 'is-won' : 'is-lost'}"><b>${h.won_fight ? 'They won the fight.' : 'They lost the fight.'}</b></p>` : '';
    const inj = ((road && road.injuries) || []).map(i => `<li class="kwdg-inj kwdg-inj-${esc(i.severity || '')}">${esc(i.narrative || '')}</li>`).join('');
    return `<div class="kw-box kwdg-happened kwdg-met" role="status"><div class="kw-box-title">${kwi('walk')} On the road home: ${KWIcon.rich(h.icon || '')} ${esc(h.title)}</div>`
      + `<p><b>${esc(h.label)}.</b> ${esc(h.text || '')}${h.after_text ? ' ' + esc(h.after_text) : ''}${h.idle ? ' <i>(Nobody answered, so they took the cautious way.)</i>' : ''}</p>${roll}${fight}`
      + ((h.lines || []).length ? `<ul class="kwdg-lines">${h.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : '')
      + (inj ? `<ul class="kwdg-injs">${inj}</ul>` : '') + `</div>`;
  }
  // How a finished run ended: what came home, what was lost, who was hurt.
  function endHtml(run, now) {
    const r = run.result || {}, e = ENDINGS[run.status] || ENDINGS.left;
    const line = run.status === 'timed_out' && r.half ? 'The run was left alone in the middle of a fight, so the party came home with half of what it carried.' : e.line;
    const names = {}; (run.party || []).forEach(m => { names[m.id] = m.name; });
    const rolled = (r.rolled || []).map(x => names[x.id]).filter(Boolean);
    const inj = (r.injuries || []).map(i => `<li class="kwdg-inj kwdg-inj-${esc(i.severity || '')}">${esc(i.narrative || '')}</li>`).join('');
    const lost = r.lost && (r.lost.wealth || (r.lost.items || []).length);
    // After a dungeon on the map the party walks home: what it carries reaches the stores when it arrives.
    const walk = run.walking_home ? `<div class="kw-box kwdg-walk"><div class="kw-box-title">${kwi('walk')} Walking home</div>${roadHtml(run, true, now)}<p>Back in <b class="kwdg-clock" data-kwdg-clock="${esc(run.home_at)}">${esc(clock(run.home_at, now))}</b>.${run.status === 'recalled' ? '' : ' What they carry reaches your stores when they arrive.'}</p></div>` : '';
    const closeBtn = `<div class="kwdg-btns"><button type="button" class="kw-btn primary" data-action="close">Close</button></div>`;
    // Called back on the road: nothing was found and nobody was hurt, so there is only the walk to show.
    if (run.status === 'recalled') return `<div class="kwdg kwdg-end"><h3 class="kwdg-end-title">${KWIcon.rich(e.title)}</h3><p>${esc(line)}</p>${walk}${closeBtn}</div>`;
    return `<div class="kwdg kwdg-end">`
      + `<h3 class="kwdg-end-title">${KWIcon.rich(e.title)}</h3><p>${esc(line)}</p>`
      // The first town to clear a map dungeon takes a trophy from its boss (the server's lib/dungeon_trophies.js).
      + (r.trophy ? `<div class="kw-box kwdg-trophy"><div class="kw-box-title">${kwi('rankings')} First of any town to clear it</div><p><b>${esc(r.trophy.icon)} ${esc(r.trophy.title)}</b> now hangs in your trophy hall${r.trophy.wealth ? `, and the town is ${esc(r.trophy.wealth)} wealth richer` : ''}.</p><p class="kwdg-intro">${esc(r.trophy.words || '')}</p></div>` : '')
      + questEndHtml(r.quest)
      + metHtml(run.met, r.road)
      + chestsHtml(run.chests)
      + walk
      + `<div class="kw-box"><div class="kw-box-title">${run.walking_home ? 'Carrying home' : 'Came home'}</div><p>${esc(lootLine(lootShown(r.kept, run.chests), 'Nothing'))}</p></div>`
      + (lost ? `<div class="kw-box"><div class="kw-box-title">Lost</div><p>${esc(lootLine(r.lost))}</p></div>` : '')
      + `<div class="kw-box"><div class="kw-box-title">Injuries</div>`
      + (rolled.length
        ? `<p>${esc(list(rolled))} ${rolled.length === 1 ? 'was' : 'were'} at risk of injury.</p>${inj ? `<ul class="kwdg-injs">${inj}</ul>` : '<p>All of them got away without a wound.</p>'}`
        : '<p>Nobody went down, so nobody was hurt.</p>')
      + `</div>`
      + ((r.upgraded || []).length ? `<p class="kw-note">${esc(list(r.upgraded.map(u => u.name)))} came back a better fighter.</p>` : '')
      + `<div class="kwdg-btns"><button type="button" class="kw-btn primary" data-action="close">Close</button></div></div>`;
  }
  // ── The walk (dungeons on the map) ──────────────────────────────────────
  // "1:32" until a time the server gave; "now" once it has passed.
  function clock(until, now) {
    const left = Math.max(0, Math.ceil((new Date(until).getTime() - (now == null ? Date.now() : now)) / 1000));
    return left <= 0 ? 'now' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  }
  // "30 seconds", "2 minutes", "about 3 minutes": how long a walk is, in words.
  function walkWords(secs) {
    secs = Math.round(Number(secs) || 0);
    if (secs <= 0) return '';
    if (secs < 90) return `${secs} seconds`;
    const m = secs / 60;
    return `${Number.isInteger(m) ? '' : 'about '}${Math.round(m)} minutes`;
  }
  // How far along a walk is, in hundredths: from when it began to when it ends.
  function goPct(from, to, now) {
    const a = new Date(from).getTime(), b = new Date(to).getTime(), t = now == null ? Date.now() : now;
    return !(b > a) ? 100 : Math.max(0, Math.min(100, Math.round(100 * (t - a) / (b - a))));
  }
  // The road as a strip: home at one end, the door at the other, and the party walking between them (to the
  // door, or home again). The clock's tick moves them (tickClock).
  // `stopped`: the party stands half way, at a meeting (its icon marks the place), and the clock does not move them.
  function roadHtml(run, home, now, stopped) {
    const from = home ? run.ended_at : run.started_at, to = home ? run.home_at : run.arrives_at, n = Math.max(1, Math.min(4, (run.party || []).length));
    if (stopped) return `<div class="kwdg-roadway is-home is-stopped" style="--kwdg-go:50%" aria-hidden="true">`
      + `<span class="kwdg-road-end"><b>${kwi('home')}</b><i>Home</i></span>`
      + `<span class="kwdg-road-line"><span class="kwdg-road-done"></span><span class="kwdg-road-met">${stopped}</span><span class="kwdg-road-walker">${faceHtml().repeat(n)}</span></span>`
      + `<span class="kwdg-road-end"><b>${kwi('skull')}</b><i>The door</i></span></div>`;
    return `<div class="kwdg-roadway${home ? ' is-home' : ''}" data-kwdg-road data-from="${esc(from)}" data-to="${esc(to)}" style="--kwdg-go:${goPct(from, to, now)}%" aria-hidden="true">`
      + `<span class="kwdg-road-end"><b>${kwi('home')}</b><i>Home</i></span>`
      + `<span class="kwdg-road-line"><span class="kwdg-road-done"></span><span class="kwdg-road-walker">${faceHtml().repeat(n)}</span></span>`
      + `<span class="kwdg-road-end"><b>${kwi('skull')}</b><i>The door</i></span></div>`;
  }
  // The party is on the road to the dungeon: the road, how long, who, and a way to call them back.
  function travelHtml(run, now) {
    return `<div class="kwdg kwdg-road">`
      + `<p class="kwdg-intro">${esc(run.dungeon.intro || '')}${run.dungeon.suggested_party ? ` <span class="kwdg-scale">Written for a party of ${esc(run.dungeon.suggested_party)}.</span>` : ''}</p>`
      + questLineHtml(run.dungeon.quest)
      + `<div class="kw-box kwdg-walk"><div class="kw-box-title">${kwi('walk')} On the road</div>`
      + roadHtml(run, false, now)
      + `<p class="kwdg-walk-line">The party is walking to ${esc(run.dungeon.name)}. They reach the door in <b class="kwdg-clock" data-kwdg-clock="${esc(run.arrives_at)}">${esc(clock(run.arrives_at, now))}</b>.</p>`
      + `<p class="kwdg-intro">You can follow them on the map. Called back now, they walk home the way they came and the dungeon is not used up.</p></div>`
      + partyHtml(run.party)
      + `<div class="kwdg-btns"><button type="button" class="kw-btn" data-action="recall">↩ Call them back</button><button type="button" class="kw-btn primary" data-action="close">Close</button></div></div>`;
  }
  function bodyHtml() {
    const run = shownRun();
    if (!S.on) return '<p class="kw-empty">Dungeons are not open yet.</p>';
    if (!run) return '<p class="kw-empty">No party of yours is in a dungeon.</p>';
    if (run.meeting) return meetHtml(run);
    return run.status === 'travelling' ? travelHtml(run) : run.status === 'active' ? runHtml(run) : endHtml(run);
  }

  // ── Data ────────────────────────────────────────────────────────────────
  // Keep what the server said: `run` is the unfinished run or the one that
  // just ended; `last` (when given) is the most recent finished run.
  function take(d) {
    if (!d) return;
    if ('on' in d) S.on = !!d.on;
    if ('road' in d) S.road = d.road || null;      // a party stopped on the road home, waiting for an answer
    if ('run' in d || 'last' in d) {
      const run = d.run || null, was = S.run, wasWalking = !!(S.last && S.last.walking_home);
      if (run && (run.status === 'active' || run.status === 'travelling')) { S.run = run; S.last = null; }
      else {
        S.run = null;
        if (run) S.last = run; else if ('last' in d) S.last = d.last || null;
        // The run has just ended; or the party that was walking home is in, and the stores have what it carried.
        if (was || (wasWalking && !(S.last && S.last.walking_home))) afterEnd();
      }
    }
    paint();
  }
  // A run has ended: the town's stores, wealth and citizens have changed.
  function afterEnd() {
    try { if (typeof global.refreshResources === 'function') global.refreshResources(); } catch (e) { /* not loaded */ }
    try { if (typeof global.loadCitizens === 'function') global.loadCitizens(); } catch (e) { /* not loaded */ }
    // The dungeon's skull on the map goes faint: this town has had its go.
    MAP.in_dungeon = null;
    mapAgain();
    roads();
  }
  // Read the map again (a skull's ring or a town's busy flag has changed), and
  // if a dungeon's card is showing in the tile's panel, draw it again from the
  // new data.
  function mapAgain() {
    try {
      if (typeof global.loadWorldMap !== 'function') return;
      Promise.resolve(global.loadWorldMap()).then(() => {
        const last = global._lastSelectedTile, data = typeof worldMapData !== 'undefined' ? worldMapData : null;
        if (!last || !data || !doc.querySelector || !doc.querySelector('.op-dungeon')) return;
        const t = (data.tiles || []).find(x => x.q === last.q && x.r === last.r);
        if (t && typeof selectWorldTile === 'function') selectWorldTile(t);
      }).catch(() => { /* the map is not up */ });
    } catch (e) { /* not loaded */ }
  }
  // The party on the map's travel layer (js/travel.js): read again when it sets out, turns back or ends its run.
  function roads() { try { if (global.KWTravel && global.KWTravel.refresh) global.KWTravel.refresh(); } catch (e) { /* not loaded */ } }
  async function load() {
    if (typeof global.apiFetch !== 'function') return null;
    try {
      const res = await global.apiFetch('/api/dungeons/run');
      const d = await res.json();
      if (res.ok && d && d.ok) { S.on = !!d.on; take(d); }
    } catch (e) { /* offline or paused: keep what we have */ }
    return S.run || S.last;
  }
  async function post(path, body) {
    if (S.busy) return null;
    S.busy = true;
    try {
      const res = await global.apiFetch('/api/dungeons/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) { toast('⚠️ ' + (d.error || 'That did not work. Try again.')); await load(); return null; }
      S.on = true;
      take(d);
      return d;
    } catch (e) { toast('⚠️ Could not reach the server.'); return null; }
    finally { S.busy = false; }
  }

  // ── The window ──────────────────────────────────────────────────────────
  function paint() {
    if (!S.win) return;
    const run = shownRun();
    // The party has reached the door, or the run has ended: the window is put up again at the size that suits.
    if (S.size !== sizeFor(run)) { const w = S.win; S.win = null; try { w.close(); } catch (e) { /* gone */ } openWin(); return; }
    try { if (run) S.win.setTitle(run.dungeon.name, subtitle(run)); S.win.refresh(); } catch (e) { /* closed */ }
    chestCheck();
  }
  // The party's faces: the battle screen draws them (js/tactics.js faces), from the villager sheet of the town's folk.
  function faces(root) {
    try {
      const el = root || (doc.querySelector && doc.querySelector('.kwdg'));
      if (el && global.KWTactics && global.KWTactics.faces) global.KWTactics.faces(el, (global.gameData && (global.gameData.species || (global.gameData.settlement || {}).species)) || undefined);
    } catch (e) { /* no faces: the emoji stands in */ }
  }
  async function confirmed(o) {
    if (global.KWDialog && global.KWDialog.confirm) return global.KWDialog.confirm(o);
    return true;
  }
  const ACTIONS = {
    async enter(el) {
      const d = await post('run/move', { room: el.getAttribute('data-room') });
      if (!d) return;
      if (d.found) toast('🎁 Found: ' + lootLine(d.found, 'nothing') + (d.found.keepsake ? ` · and a keepsake: ${d.found.keepsake.icon} ${d.found.keepsake.name} (${d.found.keepsake.says})` : ''));
    },
    fight() {
      const p = S.run && S.run.pending;
      if (!p || p.kind !== 'battle') return;
      // A fight on the board (docs/TACTICS.md): the path screen steps aside and comes back when the battle is left.
      if (!global.KWTactics || !global.KWTactics.openById) return toast('⚠️ The battle screen is not loaded.');
      if (S.win) { const w = S.win; S.win = null; try { w.close(); } catch (e) { /* gone */ } }
      global.KWTactics.openById(p.battle_id).catch(e => { toast('⚠️ ' + e.message); open(); });
    },
    async choose(el) { await post('run/choose', { option: el.getAttribute('data-option') }); },
    // The answer to what the party met on the road home. A choice to fight opens the battle.
    async meet(el) {
      const d = await post('run/meet', { option: el.getAttribute('data-option') });
      if (d && d.board_battle_id) ACTIONS['meet-fight']({ getAttribute: () => String(d.board_battle_id) });
      else if (d) afterEnd();
    },
    'meet-fight'(el) {
      if (!global.KWTactics || !global.KWTactics.openById) return toast('⚠️ The battle screen is not loaded.');
      if (S.win) { const w = S.win; S.win = null; try { w.close(); } catch (e) { /* gone */ } }
      global.KWTactics.openById(Number(el.getAttribute('data-battle'))).catch(e => { toast('⚠️ ' + e.message); open(); });
    },
    // The talk by the fire: open the chooser, pick two (the first speaks) and a topic, and let them talk.
    'talk-open'() { S.talk = { open: true, who: [], topic: null }; paint(); },
    'talk-close'() { S.talk = null; paint(); },
    'talk-who'(el) {
      if (!S.talk) return;
      const id = Number(el.getAttribute('data-id')), at = S.talk.who.indexOf(id);
      if (at >= 0) S.talk.who.splice(at, 1); else { if (S.talk.who.length >= 2) S.talk.who.shift(); S.talk.who.push(id); }
      paint();
    },
    'talk-topic'(el) { if (S.talk) { S.talk.topic = el.getAttribute('data-topic'); paint(); } },
    async 'talk-go'() {
      const t = S.talk;
      if (!t || t.who.length !== 2 || !t.topic) return;
      const d = await post('run/talk', { a: t.who[0], b: t.who[1], topic: t.topic });
      if (d) { S.talk = null; paint(); }
    },
    // A supply from the pack, between rooms.
    async use(el) {
      const item = el.getAttribute('data-item'), sel = doc.querySelector(`[data-supply-who="${item}"]`);
      const d = await post('run/use', { item, citizen: sel ? Number(sel.value) : undefined });
      if (d && d.used) toast('🎒 ' + d.used.line);
    },
    async leave() {
      const run = S.run; if (!run) return;
      const ok = await confirmed({ title: 'Turn back?', message: `The party leaves ${run.dungeon.name} and keeps everything it has found: ${lootLine(run.loot, 'nothing so far')}. Your town cannot enter this dungeon again.`, ok: 'Turn back' });
      if (ok) await post('run/leave');
    },
    async flee() { await flee(); },
    async recall() {
      const run = S.run; if (!run || run.status !== 'travelling') return;
      const ok = await confirmed({ title: 'Call them back?', message: `The party turns round and walks home the way it came. They have not gone in, so your town can still try ${run.dungeon.name} once they are home.`, ok: 'Call them back' });
      if (ok && await post('run/recall')) roads();
    },
    close(el, ev, w) { if (w) w.close(); },
  };
  async function flee() {
    const run = S.run; if (!run) return false;
    const ok = await confirmed({
      title: 'Flee the dungeon?', danger: true, ok: 'Flee',
      message: `The run ends here. The party drops half of what it carries (it keeps ${pct(run.flee_keeps)}%), and anyone who went down is at risk of injury. Your town cannot enter this dungeon again.`,
    });
    if (!ok) return false;
    return !!(await post('run/flee'));
  }
  // Counts the walk down once a second while the window is open, and asks the
  // server again when the time is up (it says when the party has arrived).
  let _clock = null, _asked = 0;
  function tickClock() {
    if (!S.win) { if (_clock) { clearInterval(_clock); _clock = null; } return; }
    let due = false;
    doc.querySelectorAll('[data-kwdg-clock]').forEach(el => { const t = clock(el.getAttribute('data-kwdg-clock')); el.textContent = t; if (t === 'now') due = true; });
    doc.querySelectorAll('[data-kwdg-road]').forEach(el => { el.style.setProperty('--kwdg-go', goPct(el.getAttribute('data-from'), el.getAttribute('data-to')) + '%'); });
    if (due && Date.now() - _asked > 3000 && !S.busy) { _asked = Date.now(); load(); }
  }
  // The window's size follows where the party is: the whole screen while they are inside (docs/DUNGEONS.md §21),
  // a window while they are on the road, and when the run is over.
  const sizeFor = run => (run && run.status === 'active' ? 'full' : run && run.status === 'travelling' ? 'M' : 'L');
  async function open() {
    await load();
    if (!global.KWWindow) return null;
    return openWin();
  }
  function openWin() {
    const run = shownRun();
    S.size = sizeFor(run);
    S.win = global.KWWindow.open({
      id: 'dungeon', title: run ? run.dungeon.name : 'Dungeon', subtitle: subtitle(run), icon: 'skull', size: S.size,
      render(body) { body.innerHTML = bodyHtml(); faces(body); },      // every draw of the window fills the faces in
      actions: ACTIONS,
      onClose() { S.win = null; S.talk = null; },
    });
    if (!_clock && typeof setInterval === 'function') _clock = setInterval(tickClock, 1000);
    chestCheck();      // a chest found in the fight just left, or one not opened before the window was closed
    return S.win;
  }

  // ── On the world map ────────────────────────────────────────────────────
  // What the server's rules are (GET /api/dungeons), the list, and its window.
  const MAP = { reach: 8, party: 4, list: null, in_dungeon: null, win: null, hall: null };
  // How long a dungeon has left, in words.
  function leftWords(h) {
    h = Number(h) || 0;
    if (h >= 36) return `gone in ${Math.round(h / 24)} days`;
    if (h >= 1.5) return `gone in ${Math.round(h)} hours`;
    return h > 0 ? 'gone within the hour' : 'gone';
  }
  // The facts under a dungeon's name: floors, who lives there, who it is for, how long it stays.
  function factsLine(d) {
    return [`${d.floors} floor${d.floors === 1 ? '' : 's'}`, d.band || null, d.suggested_party ? `written for ${d.suggested_party}` : null, leftWords(d.hours_left)].filter(Boolean).join(' · ');
  }
  // What this town may do there now: { state, words }. `busy`: its party is in another dungeon.
  function standing(d, busy) {
    if (d.mine === 'travelling') return { state: 'inside', words: 'Your party is on its way there.' };
    if (d.mine === 'active') return { state: 'inside', words: 'Your party is inside.' };
    if (d.mine === 'recalled') return { state: 'wait', words: 'Your party was called back and is walking home. You can send one again when they are in.' };
    if (d.mine) return { state: 'done', words: `Your town has been here: ${String((ENDINGS[d.mine] || {}).title || d.mine).replace(/^\S+\s/, '').toLowerCase()}. Each town goes in once.` };
    if (!d.in_reach) return { state: 'far', words: `Too far to walk: ${d.distance == null ? 'your town is not on the map' : d.distance + ' tiles away'}. A party goes up to ${MAP.reach} tiles from the town.` };
    if (busy) return { state: 'busy', words: 'Your town already has a party in another dungeon.' };
    return { state: 'open', words: '' };
  }
  const clearWords = d => d.cleared_by ? `Cleared by ${d.cleared_by} town${d.cleared_by === 1 ? '' : 's'}. ${d.first_clear} was first.`
    : 'No town has cleared it yet.' + (d.prize ? ` The first wins ${d.prize.icon} ${d.prize.title} (+${d.prize.wealth} wealth).` : '');
  // The town's trophy hall: one chip for each kind it has, and how far along the full hall it is.
  function hallHtml(h) {
    if (!h) return '';
    const chips = (h.trophies || []).map(t => `<span class="kwdg-trophy-chip kwdg-skull-${esc(t.tier)}" title="${esc(t.words || '')} Won in ${esc((t.last || {}).dungeon || 'a dungeon')}.">${esc(t.icon)} ${esc(t.title)}${t.count > 1 ? ` <b>×${esc(t.count)}</b>` : ''}</span>`).join('');
    return `<div class="kw-box kwdg-hall"><div class="kw-box-title">${kwi('rankings')} Trophy hall <span class="kwdg-hall-count">${esc(h.have || 0)} of ${esc(h.kinds || 0)}</span></div>`
      + (chips ? `<div class="kwdg-trophies">${chips}</div>` : `<p class="kwdg-intro">Empty so far. Be the first town to clear a dungeon and a trophy from its boss hangs here.</p>`)
      + `</div>`;
  }

  // A skull's colour as a dot. (Not the coloured-circle emoji: an older device draws those as an empty box.)
  const dot = tier => `<span class="kwdg-dot kwdg-skull-${esc(tier)}" aria-hidden="true"></span>`;

  // On the map a dungeon's tile keeps its usual panel (the land, what it gives). The dungeon is one short entry in
  // it (js/main.js _outpostSectionHtml): its name and skull, one line on where the town stands with it, and a
  // button to the dungeon's own window (aboutOpen), where a party is dispatched. Nothing else is put in the panel.
  function tileHtml(tile) {
    const d = tile && tile.dungeon;
    if (!d) return '';
    const st = standing(d, !!d.busy);
    const line = st.words || `${d.distance != null ? `${d.distance} tile${d.distance === 1 ? '' : 's'} away · ` : ''}${leftWords(d.hours_left)}`;
    return `<div class="op-section op-dungeon kwdg-skull-${esc(d.tier)}">`
      + `<div class="op-title">${kwi('skull')} ${esc(d.name)} <span class="op-level">${dot(d.tier)}${esc(d.tier_name)}</span></div>`
      + `<div class="op-worker-hint${st.state === 'open' || st.state === 'inside' ? '' : ' op-worker-none'}">${esc(line)}</div>`
      + (st.state === 'inside'
        ? `<button type="button" class="action-btn op-worker-btn" data-dungeon-open>${kwi('skull')} Open the dungeon</button>`
        : `<button type="button" class="action-btn op-worker-btn" data-dungeon-about="${esc(d.id)}">${kwi('skull')} The dungeon</button>`)
      + `</div>`;
  }
  // The buttons of that entry.
  function wireTile(body, tile) {
    const box = body && body.querySelector('.op-dungeon');
    if (!box) return;
    const openBtn = box.querySelector('[data-dungeon-open]');
    if (openBtn) openBtn.addEventListener('click', () => open());
    const about = box.querySelector('[data-dungeon-about]');
    if (about) about.addEventListener('click', () => aboutOpen(tile.dungeon));
  }

  // ── A map dungeon's own window: what it is, then (a second step) who goes ─
  // `step`: 'look' (the dungeon, and Dispatch a party) or 'send' (the party picker and the pack).
  const AB = { d: null, win: null, step: 'look', pick: null, supplies: [], error: '', busy: false };
  function aboutHtml(d, busy) {
    const st = standing(d, !!busy);
    const fact = (k, v) => (v ? `<div class="kwdg-fact"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>` : '');
    return `<div class="kwdg kwdg-about kwdg-skull-${esc(d.tier)}">`
      + `<header class="kwdg-q-head"><span class="kwdg-q-skull">${dot(d.tier)}${esc(d.tier_name)}</span>`
      + `<span class="kwdg-q-far">${d.distance != null ? `${kwi('walk')} ${esc(d.distance)} tile${d.distance === 1 ? '' : 's'} away${d.walk_secs ? ` · ${esc(walkWords(d.walk_secs))} each way` : ''}` : ''}</span></header>`
      + (d.intro ? `<p class="kwdg-pitch">${esc(d.intro)}</p>` : '')
      + `<dl class="kwdg-facts">`
      + fact('Floors', String(d.floors)) + fact('Who lives there', d.band) + fact('Written for', d.suggested_party) + fact('At the end', d.boss) + fact('Gone', leftWords(d.hours_left).replace(/^gone ?/, '') || 'now')
      + `</dl>`
      + `<div class="kw-box kwdg-race"><div class="kw-box-title">${kwi('rankings')} The race</div><p>${esc(clearWords(d))}</p></div>`
      + (st.words ? `<p class="kwdg-entry-state">${esc(st.words)}</p>` : '')
      + `<div class="kwdg-btns">`
      + (st.state === 'open' ? `<button type="button" class="kw-btn primary" data-action="a-dispatch">${kwi('walk')} Dispatch a party</button>` : '')
      + (st.state === 'inside' ? `<button type="button" class="kw-btn primary" data-action="a-inside">Open the dungeon</button>` : '')
      + (st.state === 'busy' ? `<button type="button" class="kw-btn primary" data-action="a-inside">See where your party is</button>` : '')
      + `<button type="button" class="kwdg-link" data-action="loot">${kwi('gift')} What chests hold</button>`
      + `<button type="button" class="kw-help-q" aria-label="How dungeons work" title="How dungeons work" data-action="help">?</button>`
      + `</div>`
      + (st.state === 'open' ? `<p class="kw-note">Your town goes in once, however it ends. Up to ${MAP.party} go; they fight on the board, room by room, and bring home what they find.</p>` : '')
      + `</div>`;
  }
  function aboutBodyHtml() {
    const d = AB.d;
    if (!d) return '<p class="kw-empty">That dungeon is gone.</p>';
    if (AB.step === 'send' && AB.pick) return sendHtml({ ...d, tiles: d.distance || 0, reward: null }, AB.pick, freePeople(), AB.supplies, MAP.party, AB.error, { back: 'a-back', backLabel: '← The dungeon', send: 'a-send' });
    return aboutHtml(d, !!d.busy);
  }
  const aboutDraw = () => { if (AB.win) { try { AB.win.refresh(); } catch (e) { /* closed */ } } };
  const ABACTIONS = {
    help() { if (global.KWHelp) global.KWHelp.open('dungeons'); },
    loot() { lootOpen(); },
    'a-inside'(el, ev, w) { if (w) w.close(); open(); },
    async 'a-dispatch'() {
      AB.step = 'send'; AB.pick = { who: [], pack: {}, view: {} }; AB.error = '';
      aboutDraw();
      AB.supplies = await loadSupplies();
      try { if (typeof global.loadCitizens === 'function') await global.loadCitizens(); } catch (e) { /* as it was */ }
      aboutDraw();
    },
    'a-back'() { AB.step = 'look'; AB.pick = null; AB.error = ''; aboutDraw(); },
    async 'a-send'(el, ev, w) {
      if (!AB.pick || AB.busy || !AB.d) return;
      keepPack(AB.pick, 'dungeon-about');
      const ids = AB.pick.who.slice(), packed = Object.values(AB.pick.pack || {}).reduce((a, b) => a + b, 0);
      if (!ids.length) { AB.error = 'Choose who goes.'; return aboutDraw(); }
      // Fewer than a full party is allowed, and said once before they go.
      if (ids.length < MAP.party && AB.pick.short !== ids.length) { AB.pick.short = ids.length; AB.error = `Only ${ids.length} of ${MAP.party}: the dungeon is written for ${MAP.party}, so it will be harder. Press again to send them.`; return aboutDraw(); }
      if (packed > SUPPLY.slots * ids.length) { AB.error = `${ids.length === 1 ? 'One citizen carries' : ids.length + ' citizens carry'} ${SUPPLY.slots * ids.length} supplies at most. Pack fewer, or send more.`; return aboutDraw(); }
      AB.busy = true;
      const d = await enter(AB.d.id, ids, AB.pick.pack || {});
      AB.busy = false;
      if (d && d.error) { AB.error = d.error; return aboutDraw(); }
      if (w) { try { w.close(); } catch (e) { /* gone */ } }
    },
  };
  // Open it for a dungeon as the map or the list has it.
  function aboutOpen(d) {
    if (!global.KWWindow || !d) return null;
    AB.d = d; AB.step = 'look'; AB.pick = null; AB.error = '';
    AB.win = global.KWWindow.open({
      id: 'dungeon-about', title: d.name, subtitle: `${d.tier_name} dungeon${d.terrain ? ' · ' + d.terrain[0].toUpperCase() + d.terrain.slice(1) : ''}`, icon: 'skull', size: 'M',
      render(body) {
        body.innerHTML = aboutBodyHtml();
        mountCrew(body, AB.step === 'send' ? AB.pick : null, MAP.party, () => { AB.error = ''; if (AB.pick) AB.pick.short = null; keepPack(AB.pick, 'dungeon-about'); });
      },
      actions: ABACTIONS,
      onClose() { AB.win = null; AB.pick = null; },
    });
    return AB.win;
  }
  // The party picker (js/citizen-picker.js KWCrew) for a send view just drawn into `body`: it wires itself and
  // tells us only when who is chosen changes; then the count and the button follow.
  function mountCrew(body, pick, party, changed) {
    const m = body && body.querySelector('[data-crew-mount]');
    if (!m || !pick || !global.KWCrew) return;
    pick.view = pick.view || {};
    global.KWCrew.mount(m, { people: freePeople, who: pick.who, view: pick.view, max: party,
      onChange() {
        if (changed) changed();
        const n = body.querySelector('.kwdg-send .kwdg-hall-count'), b = body.querySelector('.kwdg-send-go');
        if (n) n.textContent = `${pick.who.length} of ${party}`;
        if (b) b.disabled = !pick.who.length;
        const e = body.querySelector('.kwdg-send-error'); if (e) e.remove();
      } });
  }
  // What is typed in the packing rows of a window, kept on the pick while the window is redrawn.
  function keepPack(pick, winId) {
    if (!pick) return;
    const out = {};
    doc.querySelectorAll(`[data-kww="${winId}"] [data-pack-item]`).forEach(i => { const n = Math.max(0, Math.floor(Number(i.value) || 0)); if (n) out[i.getAttribute('data-pack-item')] = n; });
    pick.pack = out;
  }
  // The server refused to start a run. It is said where the player cannot miss it (a toast, as well as beside the
  // button); and where the reason is that the town's party is already out, that party's dungeon is opened, since
  // the screen that was asked had not caught up with it (the owner's report, 2026-12-01: "nothing happened").
  const PARTY_OUT = /already has a party in a dungeon/i;
  function refused(msg) {
    const why = msg || 'They could not go.';
    toast('⚠️ ' + why + (PARTY_OUT.test(why) ? ' Opening it.' : ''));
    if (!PARTY_OUT.test(why)) return;
    load().then(() => { mapAgain(); if (S.run && !S.win) openWin(); if (MAP.win) listLoad(); if (QB.win && !QB.pick) questsLoad(); }).catch(() => {});
  }
  // Send a party in, then show the path screen. → the server's answer, or { error }.
  // What the town has to pack, read when a dungeon's card is shown (and again each time: the stores change).
  const SUPPLY = { slots: 2 };
  async function loadSupplies() {
    try {
      const d = await (await global.apiFetch('/api/dungeons/supplies')).json();
      if (d && d.ok) { SUPPLY.slots = d.slots_each || 2; return d.supplies || []; }
    } catch (e) { /* offline: no pack */ }
    return [];
  }
  // The packing rows: one for each supply the town has, with how many to take.
  function packingHtml(list, values) {
    const have = (list || []).filter(s => s.have > 0);
    if (!have.length) return `<div class="op-worker-hint">${kwi('inventory')} Nothing to pack. A carpenter makes bandages, rations, torches, rope and tonic at the workshop: a party may carry ${SUPPLY.slots} each.</div>`;
    return `<div class="op-worker-hint">${kwi('inventory')} <b>Pack</b> from your stores, ${SUPPLY.slots} for each of the party. What is not used comes home. <span class="kwdg-pack-count" data-pack-count></span></div>`
      + `<div class="kwdg-packing-rows">` + have.map(s => `<label class="kwdg-packing-row" title="${esc(s.says)}"><span>${esc(s.icon)} ${esc(s.name)} <i>(${s.have} in store)</i></span>`
        + `<input type="number" class="kwdg-packing-n" inputmode="numeric" min="0" max="${s.have}" value="${Math.max(0, Math.floor(Number((values || {})[s.key]) || 0))}" data-pack-item="${esc(s.key)}" aria-label="How many ${esc(s.name)} to pack"></label>`).join('') + `</div>`;
  }
  async function enter(id, ids, pack) {
    try {
      const res = await global.apiFetch('/api/dungeons/' + encodeURIComponent(id) + '/enter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ citizen_ids: ids, pack: pack || {} }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) { refused(d.error); return { error: d.error || 'They could not go.' }; }
      S.on = true; MAP.in_dungeon = Number(id);
      take(d);
      // The map's skull turns gold, and the four are busy.
      mapAgain();
      try { if (typeof global.loadCitizens === 'function') global.loadCitizens(); } catch (e) { /* not loaded */ }
      roads();
      if (MAP.win) { try { MAP.win.close(); } catch (e) { /* gone */ } }
      open();
      return d;
    } catch (e) { return { error: 'Connection hiccup. Try again.' }; }
  }

  // ── The Land → Dungeons: the ones this town has found ───────────────────
  function listHtml(list, inDungeon, hall) {
    if (!list) return '<p class="kw-empty">Looking over the land…</p>';
    if (!list.length) return '<div class="kwdg"><p class="kw-empty">Your town has found no dungeon yet.</p><p class="kwdg-intro">Dungeons open on the land around every town and stay for three days. Scout the tiles near your town to find them: a skull marks each one on the map.</p>' + hallHtml(hall) + '</div>';
    return `<div class="kwdg"><p class="kwdg-intro">Each dungeon stays for three days, and your town may go in once. A party of up to ${MAP.party} walks up to ${MAP.reach} tiles to reach one. <button type="button" class="kw-help-q" aria-label="How dungeons work" title="How dungeons work" data-action="help">?</button></p>`
      + `<div class="kwdg-list">` + list.map(d => {
        const st = standing(d, !!inDungeon && inDungeon !== d.id);
        return `<div class="kwdg-entry kwdg-skull-${esc(d.tier)}${st.state === 'done' ? ' is-done' : ''}">`
          + `<div class="kwdg-entry-head"><span class="kwdg-entry-name">${kwi('skull')} ${esc(d.name)}</span><span class="kwdg-entry-skull">${dot(d.tier)}${esc(d.tier_name)}</span></div>`
          + (d.intro ? `<p class="kwdg-intro">${esc(d.intro)}</p>` : '')
          + `<p class="kwdg-entry-facts">${esc(factsLine(d))}${d.distance != null ? ` · ${d.distance} tile${d.distance === 1 ? '' : 's'} away` : ''}</p>`
          + `<p class="kwdg-entry-facts">${esc(clearWords(d))}</p>`
          + (st.words ? `<p class="kwdg-entry-state">${esc(st.words)}</p>` : '')
          + `<div class="kwdg-btns">`
          + (st.state === 'inside' ? `<button type="button" class="kw-btn primary" data-action="inside">Open the dungeon</button>` : '')
          + (st.state === 'inside' ? '' : `<button type="button" class="kw-btn${st.state === 'open' ? ' primary' : ''}" data-action="about" data-id="${esc(d.id)}">${kwi('skull')} The dungeon</button>`)
          + `<button type="button" class="kw-btn" data-action="show" data-q="${esc(d.q)}" data-r="${esc(d.r)}">Show on the map</button>`
          + `</div></div>`;
      }).join('') + `</div>` + hallHtml(hall) + `</div>`;
  }
  async function listLoad() {
    try {
      const res = await global.apiFetch('/api/dungeons');
      const d = await res.json();
      if (res.ok && d && d.ok) { MAP.list = d.dungeons || []; MAP.in_dungeon = d.in_dungeon || null; MAP.hall = d.hall || null; if (d.rules) { MAP.reach = d.rules.reach || MAP.reach; MAP.party = d.rules.party || MAP.party; } }
      else MAP.list = MAP.list || [];
    } catch (e) { MAP.list = MAP.list || []; }
    if (MAP.win) { try { MAP.win.refresh(); } catch (e) { /* closed */ } }
    return MAP.list;
  }
  // Centre the map on a tile and open its panel. (camera, worldMapData and the
  // two functions are top-level in js/main.js: shared scope, not window.)
  function showOnMap(q, r) {
    q = Number(q); r = Number(r);
    try {
      if (typeof camera !== 'undefined') { camera.q = q; camera.r = r; }
      const data = typeof worldMapData !== 'undefined' ? worldMapData : null;
      if (data && typeof renderWorldMap === 'function') renderWorldMap(data);
      const tile = data && (data.tiles || []).find(t => t.q === q && t.r === r);
      if (!tile || typeof selectWorldTile !== 'function') return;
      if (global.KWPlaces && global.KWPlaces.current && global.KWPlaces.current() !== 'land') global.KWPlaces.go('land');
      selectWorldTile(tile);
      // The tile's panel, where the party is chosen: the sheet on a phone, the side panel on a desk.
      if (doc.body && doc.body.classList.contains('kw-shell')) { if (global.KWShell && global.KWShell.openPanel) global.KWShell.openPanel(); }
      else if (global.KWContext && global.KWContext.open) global.KWContext.open();
    } catch (e) { /* the map is not up */ }
  }
  // A live event (js/realtime.js). Word of a dungeon: say so and put its
  // skull on the map. A run ended by itself (left idle, or its dungeon went):
  // read how it ended.
  function onEvent(ev) {
    if (!ev) return;
    // A party of this town has set out: the screens that list what can be started are read again.
    if (ev.type === 'dungeon_started') {
      if (!S.busy && !S.run) load();
      mapAgain();
      if (MAP.win) listLoad();
      if (QB.win && !QB.pick) questsLoad();
      if (DEV.el && DEV.el.isConnected && DEV.el.offsetParent !== null) devOpen();
      return;
    }
    if (ev.type === 'dungeon_found') {
      if (ev.message) toast(ev.message);
      mapAgain();
      if (MAP.win) listLoad();
    } else if (ev.type === 'dungeon_ended') { if (S.run && !S.busy) load(); if (QB.win && !QB.pick) questsLoad(); }
    // The party has reached the door: the path screen takes over from the road.
    else if (ev.type === 'dungeon_arrived') { toast('💀 Your party has reached the dungeon.'); load(); mapAgain(); roads(); }
    // The party is home: the stores, the town's wealth, the citizens and the trophy hall have changed.
    // A party walking home has met something and stopped (or the meeting is settled): the window shows it.
    else if (ev.type === 'dungeon_met') { if (ev.message) toast(ev.message); if (!S.busy) load(); roads(); }
    else if (ev.type === 'dungeon_road') { if (!S.busy) load(); roads(); }
    else if (ev.type === 'dungeon_home') {
      if (ev.message) toast(ev.message);
      load(); afterEnd();
      mapAgain();
      if (MAP.win) listLoad();
      if (QB.win && !QB.pick) questsLoad();
    }
  }
  function listOpen() {
    if (!global.KWWindow) return null;
    MAP.win = global.KWWindow.open({
      id: 'dungeon-list', title: 'Dungeons', subtitle: 'Found on the land around your town', icon: 'skull', size: 'M',
      render(body) { body.innerHTML = listHtml(MAP.list, MAP.in_dungeon, MAP.hall); },
      actions: {
        show(el, ev, w) { if (w) w.close(); showOnMap(el.getAttribute('data-q'), el.getAttribute('data-r')); },
        inside(el, ev, w) { if (w) w.close(); open(); },
        about(el) { const d = (MAP.list || []).find(x => String(x.id) === el.getAttribute('data-id')); if (d) aboutOpen({ ...d, busy: !!MAP.in_dungeon && MAP.in_dungeon !== d.id }); },
        help() { if (global.KWHelp) global.KWHelp.open('dungeons'); },
      },
      onClose() { MAP.win = null; },
    });
    listLoad();
    return MAP.win;
  }

  // ── The Road → Dungeons: the tavern's board ─────────────────────────────
  // `data`: what the server's board holds. `pick`: the card a party is being chosen for ({ key, who: [ids], pack }).
  const QB = { data: null, win: null, pick: null, busy: false, supplies: [], error: '', said: '' };
  // The town's free adults, those trained to fight first.
  const fighter = p => (p.role === 'soldier' || p.role === 'archer') ? 1 : 0;
  const freePeople = () => { try { return typeof global._opFreeCitizens === 'function' ? global._opFreeCitizens().slice().sort((x, y) => fighter(y) - fighter(x)) : []; } catch (e) { return []; } };
  const roleWords = p => p.role === 'soldier' ? 'Guard' : p.role === 'archer' ? 'Archer' : '';
  // "in 5 h 12 min": until the board turns over.
  function turnWords(iso, now) {
    const mins = Math.max(0, Math.round((new Date(iso).getTime() - (now == null ? Date.now() : now)) / 60000));
    return mins <= 0 ? 'now' : mins < 60 ? `in ${mins} min` : `in ${Math.floor(mins / 60)} h${mins % 60 ? ' ' + (mins % 60) + ' min' : ''}`;
  }
  const payHtml = r => { const parts = []; if (r && r.wealth > 0) parts.push(`<span class="kwdg-pay-chip">${kwi('wealth')} ${esc(r.wealth)} wealth</span>`); ((r && r.items) || []).forEach(i => parts.push(`<span class="kwdg-pay-chip is-item">${(i.icon ? esc(i.icon) : kwi('crate'))} ${esc(i.name)}${i.qty > 1 ? ' ×' + esc(i.qty) : ''}</span>`)); return parts.join(''); };
  const farWords = c => `${c.tiles} tile${c.tiles === 1 ? '' : 's'} off${c.walk_secs ? ` · ${walkWords(c.walk_secs)} each way` : ''}`;
  // One dungeon of the board as a notice: a contract, or the story's open chapter. `busy`: the town's party is in another dungeon.
  function questCardHtml(c, busy) {
    const story = c.kind === 'story';
    const state = { underway: 'Your party is on its way there, or inside.', done: story ? '' : 'Cleared. The contract is paid.', spent: `Your town has been: ${String((ENDINGS[c.ending] || {}).title || 'it went badly').replace(/^\S+\s/, '').toLowerCase()}. ${story ? 'Maren will ask again when the board turns over.' : 'One go at each contract.'}` }[c.state] || '';
    const btn = c.state === 'underway' ? `<button type="button" class="kw-btn primary" data-action="q-inside">Open the dungeon</button>`
      : c.state === 'open' ? `<button type="button" class="kw-btn primary" data-action="q-pick" data-key="${esc(c.key)}"${busy ? ' disabled' : ''}>Choose a party</button>${busy ? '<span class="kwdg-entry-state">Your town already has a party in a dungeon.</span>' : ''}` : '';
    return `<article class="kwdg-q kwdg-skull-${esc(c.tier)} is-${esc(c.state)}${story ? ' is-story' : ''}">`
      + `<header class="kwdg-q-head"><span class="kwdg-q-skull">${dot(c.tier)}${esc(c.tier_name)}</span><span class="kwdg-q-far">${kwi('walk')} ${esc(farWords(c))}</span></header>`
      + `<h4 class="kwdg-q-name">${kwi('skull')} ${esc(c.name)}</h4>`
      + (c.who ? `<p class="kwdg-q-who">${esc(c.who)}</p>` : '')
      + (c.intro ? `<p class="kwdg-intro">${esc(c.intro)}</p>` : '')
      + `<p class="kwdg-entry-facts">${esc([`${c.floors} floor${c.floors === 1 ? '' : 's'}`, c.band, c.suggested_party ? `written for ${c.suggested_party}` : null].filter(Boolean).join(' · '))}${c.boss ? `<br>At the end: ${esc(c.boss)}.` : ''}</p>`
      + `<div class="kwdg-q-pay"><span class="kwdg-q-pay-label">A clear pays</span>${payHtml(c.reward)}<span class="kwdg-q-pay-note">on top of what they find</span></div>`
      + (state ? `<p class="kwdg-entry-state">${esc(state)}</p>` : '')
      + (btn ? `<div class="kwdg-btns">${btn}</div>` : '')
      + `</article>`;
  }
  // The Lantern Road: a lamp for each chapter (lit once it is done), and the chapter that is on the board.
  function storyHtml(st, busy) {
    if (!st) return '';
    const done = st.chapters.filter(c => c.state === 'done').length, cur = st.chapters.find(c => c.card);
    const WORDS = { done: 'Lit', open: 'On the board', underway: 'Under way', tomorrow: 'Again tomorrow', locked: 'Not yet' };
    return `<section class="kw-box kwdg-story"><div class="kw-box-title">${(st.icon ? KWIcon.rich(st.icon) : kwi('lantern'))} ${esc(st.title)} <span class="kwdg-hall-count">${done} of ${st.chapters.length}</span></div>`
      + `<p class="kwdg-story-about">${esc(st.about)} <i>${esc(st.giver)}</i></p>`
      + `<ol class="kwdg-lamps">` + st.chapters.map(c => `<li class="kwdg-lamp is-${esc(c.state)}"><span class="kwdg-lamp-glass" aria-hidden="true">${kwi('lantern')}</span><b>${esc(c.title)}</b><i>${esc(WORDS[c.state] || c.state)}</i></li>`).join('') + `</ol>`
      + (st.done ? `<p class="kwdg-honour">Every lamp on the road burns. The town's chronicle calls the party that lit the last one <b>${esc(st.honour)}</b>.</p>`
        : cur ? `<p class="kwdg-pitch">${esc(cur.pitch)}</p>` + questCardHtml(cur.card, busy) : '')
      + `</section>`;
  }
  function rumourHtml(r) {
    if (!r) return '';
    const h = r.heard;
    return `<section class="kw-box kwdg-rumour"><div class="kw-box-title">${kwi('tankard')} A rumour</div>`
      + (h ? `<p>Today's talk at the tavern: <b>${kwi('skull')} ${esc(h.name)}</b> (${esc(h.tier_name)})${h.distance != null ? `, ${esc(h.distance)} tiles off` : ''}. ${h.gone ? 'It has gone from the map since.' : 'It is on your map, and a party may walk there.'}</p>`
            + (h.gone || h.q == null ? '' : `<div class="kwdg-btns"><button type="button" class="kw-btn" data-action="q-show" data-q="${esc(h.q)}" data-r="${esc(h.r)}">Show on the map</button></div>`)
        : !r.on_map ? `<p class="kwdg-intro">Your town is not on the map yet, so there is nowhere for a rumour to point.</p>`
        : `<p class="kwdg-intro">Buy a round and listen. Somebody always knows of a dungeon further off than word usually travels: up to ${esc(r.far)} tiles, where a party normally walks ${esc(r.reach)}. One a day.</p>`
            + `<div class="kwdg-btns"><button type="button" class="kw-btn" data-action="q-rumour">${kwi('tankard')} Buy a round (${esc(r.cost)} wealth)</button></div>`)
      + `</section>`;
  }
  // Who goes and what they pack, for the card picked.
  function sendHtml(c, pick, people, supplies, party, error, o) {
    const who = pick.who || [], acts = { back: 'q-back', backLabel: '← The board', send: 'q-send', ...(o || {}) }, pay = payHtml(c.reward);
    return `<div class="kwdg kwdg-send">`
      + `<div class="kwdg-btns kwdg-send-back"><button type="button" class="kw-btn" data-action="${esc(acts.back)}">${esc(acts.backLabel)}</button></div>`
      + `<div class="kwdg-q kwdg-q-brief kwdg-skull-${esc(c.tier)}"><header class="kwdg-q-head"><span class="kwdg-q-skull">${dot(c.tier)}${esc(c.tier_name)}</span><span class="kwdg-q-far">${kwi('walk')} ${esc(farWords(c))}</span></header>`
      + `<h4 class="kwdg-q-name">${kwi('skull')} ${esc(c.name)}</h4>${pay ? `<div class="kwdg-q-pay"><span class="kwdg-q-pay-label">A clear pays</span>${pay}</div>` : ''}</div>`
      + `<div class="kw-box"><div class="kw-box-title">Who goes? <span class="kwdg-hall-count">${who.length} of ${party}</span></div>`
      // Who goes: search, one class or all, by level or name, and a gold star (js/citizen-picker.js KWCrew; mounted after the draw).
      + `<div data-crew-mount>${global.KWCrew ? global.KWCrew.html(people, who, pick.view || {}, party) : ''}</div>`
      + (people.length ? `<p class="kw-note">One to ${party} go. The dungeon is written for ${party} and does not shrink, so fewer is harder. They fight on the board, room by room.</p>` : '')
      + `</div>`
      + `<div class="kwdg-packing">${packingHtml(supplies, pick.pack)}</div>`
      + (error ? `<p class="kwdg-send-error" role="alert">${esc(error)}</p>` : '')
      + `<div class="kwdg-btns"><button type="button" class="kw-btn primary kwdg-send-go" data-action="${esc(acts.send)}"${who.length ? '' : ' disabled'}>${kwi('skull')} Send them${c.walk_secs ? `: ${esc(walkWords(c.walk_secs))} on foot` : ''}</button></div>`
      + `</div>`;
  }
  const questCards = d => d ? [...(d.contracts || []), ...((d.story && d.story.chapters) || []).map(c => c.card).filter(Boolean), ...(d.lesson && d.lesson.card ? [d.lesson.card] : [])] : [];
  // The first lesson (the server's lib/dungeon_quests.js LESSON): the teaching dungeon, on the board until it is cleared.
  // Afterwards a line says so, and the board is as it is for everyone else.
  function lessonHtml(l, busy) {
    if (!l) return '';
    if (l.done || !l.card) return l.done ? `<p class="kwdg-lesson-done">${(l.icon ? KWIcon.rich(l.icon) : kwi('book'))} ${esc(l.title)}: learned.</p>` : '';
    const c = l.card;
    const btn = c.state === 'underway' ? `<button type="button" class="kw-btn primary" data-action="q-inside">Open the dungeon</button>`
      : `<button type="button" class="kw-btn primary" data-action="q-pick" data-key="${esc(c.key)}"${busy ? ' disabled' : ''}>Choose a party</button>${busy ? '<span class="kwdg-entry-state">Your town already has a party in a dungeon.</span>' : ''}`;
    return `<section class="kw-box kwdg-lesson"><div class="kw-box-title">${(l.icon ? KWIcon.rich(l.icon) : kwi('book'))} A first lesson: ${esc(l.title)} <span class="kwdg-hall-count">${dot(c.tier)}${esc(c.tier_name)} · ${kwi('walk')} ${esc(farWords(c))}</span></div>`
      + `<p class="kwdg-story-about">${esc(l.pitch || '')} <i>${esc(l.giver || '')}</i></p>`
      + `<ol class="kwdg-teaches">${(l.teaches || []).map(t => `<li>${esc(t)}</li>`).join('')}</ol>`
      + `<p class="kwdg-lesson-safe">${kwi('clan')} <b>A safe place.</b> Nobody who falls there is hurt, the foes are feeble, and a party driven out can go straight back${l.tried ? ` (tried ${esc(l.tried)} time${l.tried === 1 ? '' : 's'} so far)` : ''}.</p>`
      + `<div class="kwdg-q-pay"><span class="kwdg-q-pay-label">A clear pays</span>${payHtml(c.reward)}<span class="kwdg-q-pay-note">on top of what they find</span></div>`
      + `<div class="kwdg-btns">${btn}</div></section>`;
  }
  function questsHtml(d, pick, people, supplies, error, said) {
    if (!d) return '<p class="kw-empty">Looking over the board…</p>';
    if (d.error) return `<p class="kw-empty">${esc(d.error)}</p>`;
    const party = (d.rules && d.rules.party) || 4;
    const card = pick ? questCards(d).find(c => c.key === pick.key) : null;
    if (card) return sendHtml(card, pick, people || [], supplies || [], party, error);
    const busy = !!d.in_dungeon;
    return `<div class="kwdg kwdg-board">`
      + `<p class="kwdg-intro">Dungeons the tavern knows of. Each is off the map: the party walks there, plays it room by room and walks home. New contracts ${esc(turnWords(d.rotates_at))}. <button type="button" class="kw-help-q" aria-label="How dungeons work" title="How dungeons work" data-action="help">?</button> <button type="button" class="kwdg-link" data-action="loot">${kwi('gift')} What chests hold</button></p>`
      + (said ? `<p class="kwdg-said" role="status">${KWIcon.rich(said)}</p>` : '')
      + lessonHtml(d.lesson, busy && !(d.lesson && d.lesson.card && d.lesson.card.state === 'underway'))
      + storyHtml(d.story, busy)
      + `<h3 class="kwdg-board-title">${kwi('quests')} Contracts</h3><div class="kwdg-contracts">${(d.contracts || []).map(c => questCardHtml(c, busy && c.state !== 'underway')).join('')}</div>`
      + rumourHtml(d.rumour)
      + `</div>`;
  }
  async function questsLoad() {
    try {
      const res = await global.apiFetch('/api/dungeons/quests');
      const d = await res.json().catch(() => ({}));
      QB.data = res.ok && d && d.ok ? d : { error: (d && d.error) || 'The board could not be read.' };
    } catch (e) { QB.data = { error: 'Connection hiccup. Try again.' }; }
    if (QB.win) { try { QB.win.refresh(); } catch (e) { /* closed */ } }
    return QB.data;
  }
  // What is typed in the packing rows, kept while the window is redrawn.
  const questsKeepPack = () => keepPack(QB.pick, 'dungeon-quests');
  const questsDraw = () => { if (QB.win) { try { QB.win.refresh(); } catch (e) { /* closed */ } } };
  const QACTIONS = {
    help() { if (global.KWHelp) global.KWHelp.open('dungeons'); },
    loot() { lootOpen(); },
    'q-inside'(el, ev, w) { if (w) w.close(); open(); },
    'q-show'(el, ev, w) { if (w) w.close(); showOnMap(el.getAttribute('data-q'), el.getAttribute('data-r')); },
    async 'q-pick'(el) {
      QB.pick = { key: el.getAttribute('data-key'), who: [], pack: {}, view: {} }; QB.error = ''; QB.said = '';
      questsDraw();
      QB.supplies = await loadSupplies();
      try { if (typeof global.loadCitizens === 'function') await global.loadCitizens(); } catch (e) { /* as it was */ }
      questsDraw();
    },
    'q-back'() { QB.pick = null; QB.error = ''; questsDraw(); },
    'q-who'(el) {
      if (!QB.pick) return;
      questsKeepPack();
      const id = Number(el.getAttribute('data-id')), at = QB.pick.who.indexOf(id);
      if (at >= 0) QB.pick.who.splice(at, 1); else QB.pick.who.push(id);
      QB.error = '';
      questsDraw();
    },
    async 'q-send'(el, ev, w) {
      if (!QB.pick || QB.busy) return;
      questsKeepPack();
      const ids = QB.pick.who.slice(), packed = Object.values(QB.pick.pack || {}).reduce((a, b) => a + b, 0);
      if (!ids.length) { QB.error = 'Choose who goes.'; return questsDraw(); }
      if (packed > SUPPLY.slots * ids.length) { QB.error = `${ids.length === 1 ? 'One citizen carries' : ids.length + ' citizens carry'} ${SUPPLY.slots * ids.length} supplies at most. Pack fewer, or send more.`; return questsDraw(); }
      QB.busy = true;
      try {
        const res = await global.apiFetch('/api/dungeons/quests/accept', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: QB.pick.key, citizen_ids: ids, pack: QB.pick.pack || {} }) });
        const d = await res.json().catch(() => ({}));
        if (!res.ok || !d.ok) { QB.error = d.error || 'They could not go.'; refused(d.error); return questsDraw(); }
        S.on = true; QB.pick = null; QB.error = '';
        take(d);
        try { if (typeof global.loadCitizens === 'function') global.loadCitizens(); } catch (e) { /* not loaded */ }
        try { if (typeof global.refreshResources === 'function') global.refreshResources(); } catch (e) { /* not loaded */ }
        if (w) w.close();
        open();
      } catch (e) { QB.error = 'Connection hiccup. Try again.'; questsDraw(); }
      finally { QB.busy = false; }
    },
    async 'q-rumour'() {
      if (QB.busy) return;
      QB.busy = true;
      try {
        const res = await global.apiFetch('/api/dungeons/quests/rumour', { method: 'POST' });
        const d = await res.json().catch(() => ({}));
        if (!res.ok || !d.ok) { QB.said = '⚠️ ' + (d.error || 'Nobody had anything to tell.'); return questsDraw(); }
        QB.data = d; QB.said = d.message || '';
        mapAgain();
        try { if (typeof global.refreshResources === 'function') global.refreshResources(); } catch (e) { /* not loaded */ }
        questsDraw();
      } catch (e) { QB.said = '⚠️ Connection hiccup. Try again.'; questsDraw(); }
      finally { QB.busy = false; }
    },
  };
  function questsOpen() {
    if (!global.KWWindow) return null;
    QB.pick = null; QB.error = ''; QB.said = '';
    QB.win = global.KWWindow.open({
      id: 'dungeon-quests', title: 'Dungeons at the tavern', subtitle: 'Contracts, The Lantern Road and a rumour', icon: 'skull', size: 'L',
      render(body) {
        body.innerHTML = questsHtml(QB.data, QB.pick, freePeople(), QB.supplies, QB.error, QB.said);
        mountCrew(body, QB.pick, ((QB.data || {}).rules || {}).party || 4, () => { QB.error = ''; questsKeepPack(); });
      },
      actions: QACTIONS,
      onClose() { QB.win = null; QB.pick = null; },
    });
    questsLoad();
    return QB.win;
  }

  // ── Dev Tools → Dungeons ─────────────────────────────────────────────
  // `pick`: the skull, land and seed last chosen, kept while the panel is redrawn.
  const DEV = { data: null, wired: false, pick: { tier: '', land: '', seed: '' } };
  function devHtml(d, pick) {
    if (!d) return '<div class="cheat-desc">Loading…</div>';
    const run = d.run, p = pick || {};
    return `<div class="cheat-section-label">Dungeons</div>`
      + `<div class="cheat-desc">Dungeons are <b>${d.on ? 'ON' : 'off'}</b> for players. While off, only admins can play a run, started from here.</div>`
      + `<button type="button" class="cheat-all-btn" data-kwdg="switch" data-on="${d.on ? 0 : 1}">${d.on ? 'Turn dungeons off for players' : 'Turn dungeons on for players'}</button>`
      // Every dungeon is fought on the board; fights with cards left the dungeons on 2026-11-23 (docs/TACTICS.md §8).
      + `<div class="cheat-desc">Every fight is on the board.</div>`
      + (run ? `<div class="cheat-desc">${kwi('warn')} <b>A party is already out</b> (in ${esc(run.dungeon.name)}${run.status === 'travelling' ? ', on the road' : ''}). A town sends one party at a time, so nothing new can start until it is back: open it, or end it under "The run" below.</div>` : '')
      + `<div class="cheat-section-label" style="margin-top:10px">Test dungeons</div>`
      + `<div class="cheat-desc">Starts with the first ${d.party} adults who are free, or as many as there are (${d.free_adults} free now). Each start is a fresh copy, so it can be played again.</div>`
      + (d.stories || []).map(s => `<button type="button" class="cheat-all-btn" data-kwdg="start" data-story="${esc(s.key)}"${run || !d.free_adults ? ' disabled' : ''}>${esc(s.skull)} Start: ${esc(s.name)} (${s.floors} floor${s.floors === 1 ? '' : 's'})</button>`).join('')
      + `<div class="cheat-section-label" style="margin-top:10px">Generated dungeons</div>`
      + `<div class="cheat-desc">Made from a seed for a skull and a land (the same three always give the same dungeon). Leave the seed empty for a new one each time.</div>`
      + `<div class="kwdg-dev-row"><label>Skull <select id="kwdg-dev-tier" class="ce-input">${(d.tiers || []).map(t => `<option value="${esc(t.key)}"${t.key === p.tier ? ' selected' : ''}>${esc(t.skull)} ${esc(t.name)}</option>`).join('')}</select></label>`
      + `<label>Land <select id="kwdg-dev-land" class="ce-input">${(d.lands || []).map(l => `<option value="${esc(l)}"${l === p.land ? ' selected' : ''}>${esc(l[0].toUpperCase() + l.slice(1))}</option>`).join('')}</select></label>`
      + `<label>Seed <input id="kwdg-dev-seed" class="ce-input" type="number" min="1" inputmode="numeric" placeholder="any" value="${esc(p.seed || '')}"></label></div>`
      + `<button type="button" class="cheat-all-btn" data-kwdg="generate"${run || !d.free_adults ? ' disabled' : ''}>Generate and start</button>`
      + `<div class="cheat-section-label" style="margin-top:10px">Dungeons on the map</div>`
      + `<div class="cheat-desc">${d.map ? `<b>${d.map.live}</b> on the map now. ` : ''}Every town is kept at two within reach, one of them easy; each stays three days. The game tops them up every half hour.</div>`
      + `<button type="button" class="cheat-all-btn" data-kwdg="map-fill">Top the map up now</button>`
      + `<button type="button" class="cheat-all-btn" data-kwdg="map-new">Clear them all and make new ones</button>`
      + `<div class="cheat-section-label" style="margin-top:10px">The tavern's board</div>`
      + `<div class="cheat-desc">Two contracts a day, The Lantern Road and a rumour (The Road → Dungeons). These put today's contracts and rumour up again, or start the story from its first chapter.</div>`
      + `<button type="button" class="cheat-all-btn" data-kwdg="quests-new">New contracts and rumour</button>`
      + `<button type="button" class="cheat-all-btn" data-kwdg="quests-story">Start The Lantern Road again</button>`
      + `<div class="cheat-section-label" style="margin-top:10px">Chests</div>`
      + `<div class="cheat-desc">See a chest opened at each rarity (a showing only: nothing is given). The odds are The Road → Dungeons → What chests hold; ${kwi('families')} Life → Dungeons has the luck number.</div>`
      + ['common', 'uncommon', 'rare', 'epic', 'legendary'].map(r => `<button type="button" class="cheat-all-btn" data-kwdg="chest-show" data-rarity="${r}">Open a ${r} chest</button>`).join('')
      + `<div class="cheat-section-label" style="margin-top:10px">The run</div>`
      + (run
        ? `<div class="cheat-desc">A party is in <b>${esc(run.dungeon.name)}</b>${run.dungeon.generated ? ` (${esc(run.dungeon.skull)} ${esc(run.dungeon.terrain || '')}, seed ${esc(run.dungeon.seed)})` : ''}${run.pending ? ' (' + esc(run.pending.kind === 'battle' ? 'a fight is open' : 'a choice is waiting') + ')' : ''}.</div>`
          + `<button type="button" class="cheat-all-btn" data-kwdg="open">Open the path screen</button>`
          + (run.status === 'travelling' ? `<button type="button" class="cheat-all-btn" data-kwdg="arrive">Finish the walk now</button>` : '')
          + `<button type="button" class="cheat-all-btn" data-kwdg="win"${run.can_flee ? '' : ' disabled'}>Win the open fight</button>`
          + `<button type="button" class="cheat-all-btn" data-kwdg="heal">Heal the party, everyone up</button>`
          + `<button type="button" class="cheat-all-btn" data-kwdg="idle">Leave it idle for a day (ends the run)</button>`
        : `<div class="cheat-desc">No party is in a dungeon.${d.last ? ' The last run: ' + esc((ENDINGS[d.last.status] || {}).title || d.last.status) + '.' : ''}</div>`
          + (d.last ? `<button type="button" class="cheat-all-btn" data-kwdg="open">See how the last run ended</button>` : '')
          + (d.last && d.last.walking_home ? `<div class="cheat-desc">The party is walking home with what it found.</div><button type="button" class="cheat-all-btn" data-kwdg="arrive">Finish the walk now</button>`
            + `<div class="kwdg-dev-row"><label>On the road <select id="kwdg-dev-meet" class="ce-input"><option value="">any meeting</option><option value="bridge_toll">Brigands at the Bridge</option><option value="lost_traveller">A Lost Traveller</option><option value="storm">A Storm Breaks</option><option value="wolves">Wolves on the Scent</option><option value="cart">An Overturned Cart</option></select></label></div>`
            + `<button type="button" class="cheat-all-btn" data-kwdg="meet">Meet something on the road now</button>` : '')
          + (d.road ? `<div class="cheat-desc">${kwi('pause')} A party has <b>stopped on the road home</b> and waits for an answer.</div><button type="button" class="cheat-all-btn" data-kwdg="open">Open it</button>` : ''))
      + `<div class="cheat-desc" style="margin-top:10px">How tough each skull's foes are (health and power), rest healing, the flee share and idle hours are under ${kwi('families')} Life → Dungeons.</div>`
      + `<div id="kwt-dev-box"></div>`
      + `<div class="cheat-rel-feedback" id="kwdg-dev-msg" role="status"></div>`;
  }
  async function devCall(method, path, body) {
    const res = await global.apiFetch('/api/dungeons/admin/' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.ok) throw new Error(d.error || 'That did not work.');
    return d;
  }
  async function devOpen() {
    const el = doc.getElementById('ct-dungeons-body');
    if (!el) return;
    if (!DEV.wired || DEV.el !== el) {
      DEV.wired = true; DEV.el = el;
      el.addEventListener('click', ev => { const t = ev.target.closest('[data-kwdg]'); if (t && !t.disabled) devAct(t); });
      // What was chosen stays chosen when the panel is redrawn.
      const keep = ev => { const k = { 'kwdg-dev-tier': 'tier', 'kwdg-dev-land': 'land', 'kwdg-dev-seed': 'seed' }[ev.target && ev.target.id]; if (k) DEV.pick[k] = ev.target.value; };
      el.addEventListener('change', keep);
      el.addEventListener('input', keep);
    }
    el.innerHTML = devHtml(DEV.data, DEV.pick);
    try { DEV.data = await devCall('GET', 'status'); take(DEV.data); } catch (e) { DEV.data = null; el.innerHTML = `<div class="cheat-desc">${kwi('warn')} ${esc(e.message)}</div>`; return; }
    el.innerHTML = devHtml(DEV.data, DEV.pick);
    // The tactics battle has its own box here (js/tactics.js).
    if (global.KWTactics && global.KWTactics.devMount) global.KWTactics.devMount(doc.getElementById('kwt-dev-box'));
  }
  async function devAct(t) {
    const a = t.getAttribute('data-kwdg');
    const say = m => { const e = doc.getElementById('kwdg-dev-msg'); if (e) e.textContent = m; };
    let made = null;
    try {
      if (a === 'open') { if (typeof global.closeCheatMenu === 'function') global.closeCheatMenu(); return void open(); }
      if (a === 'chest-show') {
        const r = t.getAttribute('data-rarity'), SHOW = { common: ['wooden', 'Iron Sword', '🗡️'], uncommon: ['wooden', 'Longbow', '🏹'], rare: ['iron', 'Plate Armour', '🛡️'], epic: ['iron', 'Mithril Blade', '⚔️'], legendary: ['gilded', 'Heart of the Mountain', '💎'] }[r];
        const reel = ['🗡️', '🛡️', '🏹', '💍', '🪓', '🔨', '🏮', '🧥', '🌙', '👑', '🪄', '⛏️', '🎣', '🧭'].map(icon => ({ icon, rarity: 'common' })).concat([{ icon: SHOW[2], rarity: r }]);
        if (typeof global.closeCheatMenu === 'function') global.closeCheatMenu();
        return void (global.KWChest && global.KWChest.open({ kind: SHOW[0], name: SHOW[1], icon: SHOW[2], rarity: r, reel }, { where: 'A showing from Dev Tools' }));
      }
      if (a === 'switch') await devCall('POST', 'switch', { on: t.getAttribute('data-on') === '1' });
      else if (a === 'start') {
        const d = await devCall('POST', 'test', { story: t.getAttribute('data-story') });
        S.on = true; take(d);
        if (typeof global.closeCheatMenu === 'function') global.closeCheatMenu();
        return void open();
      } else if (a === 'generate') {
        const val = id => { const e = doc.getElementById(id); return e ? e.value : ''; };
        const seed = parseInt(val('kwdg-dev-seed'), 10);
        const d = await devCall('POST', 'generate', { tier: val('kwdg-dev-tier'), terrain: val('kwdg-dev-land'), seed: seed > 0 ? seed : undefined });
        S.on = true; take(d);
        if (typeof global.closeCheatMenu === 'function') global.closeCheatMenu();
        return void open();
      } else if (a === 'win') take(await devCall('POST', 'win'));
      else if (a === 'heal') take(await devCall('POST', 'heal'));
      else if (a === 'idle') take(await devCall('POST', 'sweep', { idle_run: true }));
      else if (a === 'arrive') { take(await devCall('POST', 'arrive')); afterEnd(); }
      else if (a === 'meet') { const sel = doc.getElementById('kwdg-dev-meet'); take(await devCall('POST', 'meet', { key: sel ? sel.value : '' })); if (typeof global.closeCheatMenu === 'function') global.closeCheatMenu(); return void open(); }
      else if (a === 'quests-new' || a === 'quests-story') { await devCall('POST', 'quests/reset', { story: a === 'quests-story' }); if (QB.win) questsLoad(); }
      else if (a === 'map-fill' || a === 'map-new') {
        made = await devCall('POST', 'map', { expire: a === 'map-new' });
        mapAgain();
      }
      await devOpen();
      say(made ? `${made.gone ? made.gone + ' gone, ' : ''}${made.made} made; ${made.live} on the map.` : a === 'switch' ? 'Saved.' : a === 'quests-new' ? 'The board has new contracts and a rumour to sell.' : a === 'quests-story' ? 'The Lantern Road starts again.' : a === 'win' ? 'The fight is won.' : a === 'heal' ? 'The party is at full health.' : a === 'idle' ? 'The run ended by itself.' : a === 'arrive' ? 'The walk is over.' : '');
    } catch (e) {
      // Refused: say why where it will be seen, and read the panel again so it shows how things stand (a party
      // already out closes the start buttons and offers "Open the path screen").
      say('⚠️ ' + e.message);
      if (a === 'start' || a === 'generate') { refused(e.message); if (typeof global.closeCheatMenu === 'function' && PARTY_OUT.test(e.message)) global.closeCheatMenu(); else devOpen().then(() => say('⚠️ ' + e.message)).catch(() => {}); }
      else toast('⚠️ ' + e.message);
    }
  }

  global.KWDungeon = {
    open, load, flee, devOpen, listOpen, questsOpen, lootOpen, aboutOpen, tileHtml, wireTile, enter, onEvent,
    on: () => !!S.on,
    current: () => S.run,
    _lootLine: lootLine, _subtitle: subtitle, _roomWords: roomWords, _partyHtml: partyHtml, _mapHtml: mapHtml,
    _pendingHtml: pendingHtml, _eventHtml: eventHtml, _happenedHtml: happenedHtml, _carriedHtml: carriedHtml, _packHtml: packHtml, _packingHtml: packingHtml, _omenHtml: omenHtml, _omenShownHtml: omenShownHtml, _talkPickHtml: talkPickHtml, _talkedHtml: talkedHtml, _oddsHtml: oddsHtml, _runHtml: runHtml, _endHtml: endHtml, _devHtml: devHtml, _take: take, _state: S, ENDINGS,
    _leftWords: leftWords, _factsLine: factsLine, _standing: standing, _listHtml: listHtml, _hallHtml: hallHtml, _map: MAP, _clock: clock, _walkWords: walkWords, _travelHtml: travelHtml,
    _namedHtml: namedHtml, _lessonHtml: lessonHtml, _lessonBoxHtml: lessonBoxHtml, _questsHtml: questsHtml, _questCardHtml: questCardHtml, _storyHtml: storyHtml, _rumourHtml: rumourHtml, _sendHtml: sendHtml, _questEndHtml: questEndHtml, _questLineHtml: questLineHtml, _questTag: questTag, _turnWords: turnWords, _endHtml: endHtml, _runHtml: runHtml, _qb: QB, _chestsHtml: chestsHtml, _meetHtml: meetHtml, _metHtml: metHtml, _refused: refused, _devHtml: devHtml, _tipHtml: tipHtml, _roadHtml: roadHtml, _goPct: goPct, _sizeFor: sizeFor, _aboutHtml: aboutHtml, _dot: dot, _ab: AB, _waysHtml: waysHtml, _lootShown: lootShown, _lootHtml: lootHtml, _chestCheck: chestCheck,
  };
})(typeof window !== 'undefined' ? window : globalThis);
