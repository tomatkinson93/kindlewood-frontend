// Drawn interface icons (docs/HOME_SCENE.md, build step 36).
//
// The icons live in one sprite in index.html: <symbol id="kw-i-NAME">, drawn
// on a 32 by 32 grid with a 2 px round stroke in the text colour.
//
//   KWIcon.html('pin')            an <svg> that shows the icon, sized by the font
//   KWIcon.html('pin', 'big')     the same with an extra class
//   KWIcon.rich('❤️ +2')          a string made safe for HTML, with any known
//                                 picture character swapped for its drawn icon
//   KWIcon.has('pin')             true when the sprite on this page has it
//   kwi('pin')                    short for KWIcon.html('pin')
//   KWIcon.paint(ctx, 'pin', x, y, 18)   the icon on a canvas, centred on x, y
//
// rich() is for text that still arrives with picture characters in it: the
// villagers' speech bubbles and the chat topics the server sends. New code
// should name an icon and call html().
(function (global) {
  'use strict';

  const NAME = /^[a-z][a-z0-9-]*$/;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function html(name, cls) {
    if (!NAME.test(name || '')) return '';
    return `<svg class="kwi kwi-${name}${cls ? ' ' + cls : ''}" aria-hidden="true" focusable="false"><use href="#kw-i-${name}"></use></svg>`;
  }

  function has(name) {
    const d = global.document;
    return !!(d && typeof d.getElementById === 'function' && NAME.test(name || '') && d.getElementById('kw-i-' + name));
  }

  // Picture characters that still arrive as text, and the icon each becomes.
  // Longer entries first, so a pair is matched before its parts.
  const PICTURES = [
    ['🏠❓', 'nohome'],
    ['⚠', 'warn'], ['✕', 'close'], ['✗', 'close'], ['✖', 'close'], ['❌', 'close'], ['✓', 'check'], ['✔', 'check'], ['✅', 'check'], ['☑', 'check'],
    ['★', 'star'], ['⭐', 'star'], ['🌟', 'star'], ['☆', 'star-o'], ['🛡', 'clan'], ['⚔', 'battles'], ['📜', 'quests'], ['📰', 'quests'],
    ['🧾', 'quests'], ['📒', 'quests'], ['📦', 'crate'], ['✦', 'spark'], ['✧', 'spark'], ['✨', 'spark'], ['💫', 'spark'], ['✳', 'spark'],
    ['✸', 'spark'], ['🪙', 'wealth'], ['💰', 'wealth'], ['💀', 'skull'], ['☠', 'skull'], ['🌿', 'leaf'], ['🍃', 'leaf'], ['🔥', 'fire'],
    ['🌾', 'food'], ['🍎', 'food'], ['🪵', 'timber'], ['🎣', 'rod'], ['🪝', 'rod'], ['🏡', 'home'], ['🏠', 'home'], ['👑', 'crown'], ['⛺', 'tent'],
    ['🏕', 'tent'], ['🔒', 'lock'], ['🔓', 'unlock'], ['⏳', 'hourglass'], ['⌛', 'hourglass'], ['🎉', 'cheer'], ['🎊', 'cheer'], ['🤝', 'bond'],
    ['💕', 'bond'], ['💍', 'bond'], ['🧺', 'basket'], ['🍂', 'leaffall'], ['🍁', 'leaffall'], ['🥀', 'leaffall'], ['🚶', 'walk'], ['🏃', 'walk'],
    ['🏛', 'wonder'], ['🏮', 'lantern'], ['📯', 'horn'], ['📣', 'horn'], ['📢', 'horn'], ['🔨', 'hammer'], ['⚒', 'hammer'], ['🛠', 'hammer'],
    ['🏗', 'hammer'], ['🧰', 'hammer'], ['⚖', 'market'], ['🪨', 'stone'], ['🧱', 'stone'], ['🗺', 'map'], ['🏘', 'village'], ['⛏', 'pick'],
    ['🏆', 'rankings'], ['📖', 'book'], ['📚', 'book'], ['🎓', 'book'], ['🌲', 'land'], ['🌳', 'land'], ['👥', 'people'], ['🐾', 'paw'],
    ['🎒', 'inventory'], ['🌰', 'acorn'], ['💬', 'chat'], ['🗣', 'chat'], ['🏰', 'tower'], ['🏯', 'tower'], ['🗼', 'tower'], ['🧭', 'events'],
    ['⛰', 'mountain'], ['🏔', 'mountain'], ['🗻', 'mountain'], ['🍺', 'tankard'], ['🍻', 'tankard'], ['🏪', 'shop'], ['🔔', 'bell'], ['🌙', 'moon'],
    ['🌑', 'moon0'], ['🌒', 'moon1'], ['🌓', 'moon2'], ['🌔', 'moon3'], ['🌕', 'moon4'], ['🌖', 'moon5'], ['🌗', 'moon6'], ['🌘', 'moon7'],
    ['🗡', 'sword'], ['⚡', 'energy'], ['❓', 'ask'], ['❔', 'ask'], ['💤', 'sleep'], ['😴', 'sleep'], ['🌱', 'sprout'], ['✉', 'letter'],
    ['📨', 'letter'], ['📮', 'letter'], ['📩', 'letter'], ['📬', 'letter'], ['⏱', 'clock'], ['🕰', 'clock'], ['⏰', 'clock'], ['🎁', 'gift'],
    ['🌊', 'water'], ['💧', 'water'], ['🔇', 'mute'], ['🔕', 'mute'], ['🔊', 'sound'], ['👪', 'families'], ['🐟', 'fish'], ['🏷', 'tag'],
    ['🛒', 'cart'], ['🛍', 'cart'], ['🏚', 'ruin'], ['⚙', 'gear'], ['⚑', 'flag'], ['🏳', 'flag'], ['🚩', 'flag'], ['🕊', 'flag'], ['🎯', 'target'],
    ['👤', 'person'], ['🧑', 'person'], ['🧍', 'person'], ['🎲', 'dice'], ['🕯', 'candle'], ['❄', 'snow'], ['❅', 'snow'], ['❆', 'snow'],
    ['🌨', 'snow'], ['🪶', 'quill'], ['✎', 'quill'], ['🍼', 'child'], ['👶', 'child'], ['🧒', 'child'], ['🏹', 'bow'], ['🔍', 'inspect'],
    ['🔎', 'inspect'], ['👷', 'spade'], ['💥', 'burst'], ['🌍', 'globe'], ['🌎', 'globe'], ['🌏', 'globe'], ['📌', 'pin'], ['📍', 'pin'],
    ['⚗', 'flask'], ['🧪', 'flask'], ['⛓', 'chain'], ['🍖', 'meal'], ['🍽', 'meal'], ['🥣', 'meal'], ['🍲', 'meal'], ['🌫', 'fog'], ['🐞', 'bug'],
    ['☀', 'sun'], ['🌤', 'sun'], ['❤', 'heart'], ['💗', 'heart'], ['💛', 'heart'], ['💙', 'heart'], ['♥', 'heart'], ['🗑', 'trash'], ['💎', 'gem'],
    ['🏅', 'praise'], ['🎖', 'praise'], ['🥇', 'praise'], ['🥈', 'praise'], ['🥉', 'praise'], ['👏', 'praise'], ['🔮', 'orb'], ['💡', 'bulb'],
    ['⏸', 'pause'], ['🌸', 'flower'], ['🌷', 'flower'], ['🌻', 'flower'], ['🛣', 'road'], ['🛤', 'road'], ['📅', 'calendar'], ['📆', 'calendar'],
    ['🩹', 'scar'], ['😊', 'happy'], ['😄', 'glad'], ['🙂', 'calm'], ['😌', 'calm'], ['😕', 'unsure'], ['😒', 'unsure'], ['☹', 'sad'], ['😟', 'sad'],
    ['😔', 'sad'], ['😢', 'tear'], ['😨', 'shaken'], ['🎵', 'music'], ['♪', 'music'], ['🎶', 'music'], ['👋', 'wave'], ['✋', 'wave'],
    ['🎨', 'palette'], ['🖌', 'palette'], ['📈', 'stats'], ['📉', 'stats'], ['📊', 'stats'], ['☰', 'menu'], ['💾', 'save'], ['♻', 'refresh'],
    ['🛏', 'bed'], ['🚫', 'ban'], ['⛔', 'ban'], ['🖼', 'picture'], ['💨', 'wind'], ['✚', 'plus'], ['📋', 'clipboard'], ['🚪', 'door'], ['👁', 'eye'],
    ['🔭', 'spyglass'], ['👣', 'follow'], ['✏', 'pencil'], ['🌧', 'rain'], ['🌦', 'rain'], ['🌩', 'storm'], ['⛈', 'storm'], ['☁', 'cloud'],
    ['🪓', 'axe'], ['🍄', 'mushroom'], ['🗝', 'key'], ['🔑', 'key'], ['❗', 'alert'], ['🏙', 'town'], ['⚜', 'crest'],
  ];
  const FIND = new RegExp(PICTURES.map(p => p[0]).join('|'), 'g');
  const TO = new Map(PICTURES);

  // Text to HTML: escaped, with every known picture character drawn.
  function rich(text, cls) {
    if (text == null || text === '') return '';
    const plain = String(text).replace(/️/g, '');
    let out = '', at = 0, m;
    FIND.lastIndex = 0;
    while ((m = FIND.exec(plain))) {
      out += esc(plain.slice(at, m.index)) + html(TO.get(m[0]), cls);
      at = m.index + m[0].length;
    }
    return out + esc(plain.slice(at));
  }

  // The name behind one picture character (or null): for callers that keep
  // the character as data and draw it themselves.
  function nameOf(ch) { return TO.get(String(ch || '').replace(/️/g, '')) || null; }

  // Canvas: draw an icon centred on a point, in one ink colour. The picture is
  // made from the sprite the first time a name is asked for, so that one frame
  // draws nothing and returns false. The map redraws every frame, so it shows
  // on the next.
  const PAINTED = new Map();
  function paint(ctx, name, cx, cy, size, colour) {
    if (!ctx || !has(name) || typeof global.Image !== 'function') return false;
    const ink = colour || '#f1e2bd';
    const key = name + '|' + ink;
    let im = PAINTED.get(key);
    if (!im) {
      const sym = global.document.getElementById('kw-i-' + name);
      const src = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="96" height="96" fill="none" stroke="' + esc(ink) +
        '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:' + esc(ink) + '">' + sym.innerHTML + '</svg>';
      im = new global.Image();
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
      PAINTED.set(key, im);
    }
    if (!im.complete || !im.naturalWidth) return false;
    ctx.drawImage(im, cx - size / 2, cy - size / 2, size, size);
    return true;
  }

  global.KWIcon = { html, rich, has, nameOf, paint, PICTURES };
  // Short name for the many places that draw one icon inside a line of HTML.
  global.kwi = html;
})(typeof window !== 'undefined' ? window : globalThis);
