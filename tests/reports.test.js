const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const E = require('../src/engine'), P = require('../src/pieces');
const docs = path.join(__dirname, '../docs');
test('every recorded duel sweep is complete with internally consistent position counts', () => {
  const files = fs.readdirSync(docs).filter(f => /^balance-/.test(f) && f.endsWith('.json') && f !== 'balance-scenarios.json');
  assert.equal(files.length, 9);
  for (const file of files) {
    const data = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8')); assert.equal(data.pairs.length, 10);
    for (const pair of data.pairs) {
      const total = o => Object.values(o).reduce((a, b) => a + b, 0);
      assert.equal(total(pair.all), 19800); assert.equal(total(pair.aligned), 3600); assert.equal(total(pair.first), 19800);
      for (const key of ['a', 'b', 'draw']) assert.equal(Object.values(pair.byDistance).reduce((sum, c) => sum + c[key], 0), pair.all[key]);
      assert.equal(pair.samples.length, 9);
    }
  }
});
test('offline balance report executes and profile/distance controls update all ten comparisons', () => {
  const html = fs.readFileSync(path.join(docs, 'balance.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1], elements = new Map();
  for (const id of ['profile', 'scope', 'selected-title', 'matchups', 'scope-note', 'params']) elements.set(id, { value: '', innerHTML: '', textContent: '', handlers: {}, addEventListener(name, fn) { this.handlers[name] = fn; } });
  elements.get('profile').value = 'focusedBlast'; elements.get('scope').value = 'all';
  vm.runInNewContext(script, { document: { getElementById: id => elements.get(id) } });
  assert.equal((elements.get('matchups').innerHTML.match(/<tr>/g) || []).length, 10);
  assert.ok(elements.get('scope-note').textContent.includes('19,800'));
  elements.get('scope').value = 'aligned'; elements.get('scope').handlers.change();
  assert.ok(elements.get('scope-note').textContent.includes('3,600'));
  elements.get('profile').value = 'baseline-plain'; elements.get('profile').handlers.change();
  assert.ok(elements.get('params').innerHTML.includes('禁用全部技能'));
  assert.ok(html.includes("connect-src 'none'"));
});
test('illustrated rulebook uses the same health compartments and stats as the live game', () => {
  const html = fs.readFileSync(path.join(docs, 'rules.html'), 'utf8');
  const units = JSON.parse(html.match(/^const UNITS=(.*);$/m)[1]), art = JSON.parse(html.match(/^const ART=(.*);$/m)[1]);
  for (const u of units) { assert.equal(u.hp, E.UNITS[u.id].hp); assert.equal(u.range, E.UNITS[u.id].range); assert.equal(art[u.id].cuts.length, u.hp); assert.equal(art[u.id].lines, P.ART[u.id].lines); }
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]; for (const [, source] of scripts) new vm.Script(source);
});
