'use strict';
// Every page loads js/icons.js before the scripts that draw icons, so every
// sandbox a proof makes gets it too: KWIcon and its short name kwi.
// A proof asks for this once, before it builds its sandbox:
//   require('./_icons');
const fs = require('fs'), path = require('path'), vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'js', 'icons.js'), 'utf8');

function give(ctx) {
  try {
    if (!ctx || ctx.KWIcon) return ctx;
    vm.runInContext(SRC, ctx);
    // A sandbox whose window is a separate object still needs the bare names.
    const w = ctx.window;
    if (!ctx.KWIcon && w && w.KWIcon) { ctx.KWIcon = w.KWIcon; ctx.kwi = w.kwi; }
  } catch (e) { /* a sandbox that cannot run it goes without */ }
  return ctx;
}

const make = vm.createContext;
vm.createContext = function (box, ...rest) { return give(make.call(vm, box || {}, ...rest)); };
const runNew = vm.runInNewContext;
vm.runInNewContext = function (code, box, ...rest) {
  if (box && typeof box === 'object' && !vm.isContext(box)) return vm.runInContext(code, vm.createContext(box), ...rest);
  return runNew.call(vm, code, box, ...rest);
};

// A proof that lifts one function out of a file and runs it here, outside any
// sandbox, finds the same two names.
if (!global.KWIcon) vm.runInThisContext(SRC);

module.exports = { give, SRC };
