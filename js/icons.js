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
    return !!(d && NAME.test(name || '') && d.getElementById('kw-i-' + name));
  }

  // Picture characters that still arrive as text, and the icon each becomes.
  // Longer entries first, so a pair is matched before its parts.
  const PICTURES = [
    ['🏠❓', 'nohome'],
    ['❤', 'heart'], ['💗', 'heart'], ['💕', 'bond'], ['😊', 'happy'], ['😄', 'glad'], ['🙂', 'calm'], ['😌', 'calm'],
    ['😕', 'unsure'], ['😒', 'unsure'], ['☹', 'sad'], ['😟', 'sad'], ['😢', 'tear'], ['😨', 'shaken'], ['😴', 'sleep'], ['💤', 'sleep'],
    ['🎵', 'music'], ['♪', 'music'], ['⭐', 'star'], ['✨', 'spark'], ['🎉', 'cheer'], ['👏', 'praise'], ['👋', 'wave'],
    ['💬', 'chat'], ['🗣', 'chat'], ['🏮', 'lantern'], ['🕯', 'candle'], ['🛡', 'clan'], ['🎒', 'inventory'], ['🔨', 'hammer'],
    ['🌧', 'rain'], ['🌦', 'rain'], ['🌩', 'storm'], ['🥣', 'meal'], ['🍲', 'meal'], ['🏠', 'home'], ['❓', 'ask'],
    ['🐟', 'fish'], ['🎣', 'fish'], ['🌰', 'acorn'], ['🌾', 'food'], ['🪓', 'axe'], ['🍄', 'mushroom'], ['🌱', 'sprout'],
    ['📖', 'book'], ['🪵', 'timber'], ['📜', 'quests'], ['📍', 'pin'],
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

  global.KWIcon = { html, rich, has, nameOf, PICTURES };
})(typeof window !== 'undefined' ? window : globalThis);
