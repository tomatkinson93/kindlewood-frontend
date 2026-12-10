'use strict';
// The Home scene's villagers are several files, loaded on the page in this
// order (index.html). The proofs read them as one text and run them as one
// script, so a rule may move between the files without a proof changing.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const PARTS = ['js/villager-rules.js', 'js/villager-plan.js', 'js/villager-path.js', 'js/villager-engine.js'];
const source = () => PARTS.map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
module.exports = { PARTS, source };
