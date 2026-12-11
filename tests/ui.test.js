/* Runs the real UI event handlers against a tiny in-memory DOM. No browser,
 * rendering, network, or third-party package is involved in these tests. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const E = require('../src/engine.js');
const root = path.resolve(__dirname, '..');
function mount(initial, blockedStorage = false) {
  const ids = new Map(), listeners = {}, memory = new Map();
  const document = { activeElement: null, getElementById: id => ids.get(id), addEventListener: (name, fn) => listeners[name] = fn };
  class Element {
    constructor(tag) { this.tagName = tag; this.children = []; this.attributes = {}; this.dataset = {}; this.style = {}; this.events = {}; this.hidden = false; this.disabled = false; this.className = ''; this.textContent = ''; this._html = ''; this.value = ''; this.open = false; this.parent = null;
      this.classList = { add: (...xs) => { this.className = [...new Set([...this.className.split(' ').filter(Boolean), ...xs])].join(' '); }, remove: x => { this.className = this.className.split(' ').filter(y => y !== x).join(' '); }, contains: x => this.className.split(' ').includes(x) };
    }
    set innerHTML(value) { this._html = value; this.children = []; }
    get innerHTML() { return this._html; }
    setAttribute(k, v) { this.attributes[k] = v; }
    addEventListener(k, fn) { this.events[k] = fn; }
    append(...children) { for (const c of children) { if (c.tagName === 'fragment') this.append(...c.children); else { this.children.push(c); c.parent = this; } } }
    replaceChildren(...children) { this.children = []; this.append(...children); }
    contains(c) { return c === this || this.children.some(n => n.contains && n.contains(c)); }
    matches(selector) { if (selector.startsWith('.')) return this.classList.contains(selector.slice(1)); const match = selector.match(/^\[data-cell="([\d,]+)"\]$/); return !!match && this.dataset.cell === match[1]; }
    querySelectorAll(selector) { const all = []; for (const child of this.children) { if (child.matches && child.matches(selector)) all.push(child); if (child.querySelectorAll) all.push(...child.querySelectorAll(selector)); } return all; }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    focus() { document.activeElement = this; }
    click() { if (!this.disabled) return this.fire('click'); }
    fire(name, extra = {}) { return this.events[name]?.({ target: this, preventDefault() {}, ...extra }); }
    showModal() { this.open = true; }
    close() { this.open = false; }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); }
  }
  document.createElement = tag => new Element(tag);
  document.createDocumentFragment = () => new Element('fragment');
  document.createTextNode = text => ({ textContent: text });
  document.body = new Element('body');
  for (const match of fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/\bid="([^"]+)"/g)) ids.set(match[1], new Element('element'));
  ids.get('first-player').value = 'blue';
  if (initial) memory.set('clashofchess-local-v1', JSON.stringify({ game: initial, settings: { handoff: false, autoflip: false } }));
  const sandbox = { document, console, Blob, setTimeout: () => 1, clearTimeout() {}, confirm: () => true, URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} }, localStorage: {
    getItem: key => { if (blockedStorage) throw Error('blocked'); return memory.get(key) || null; },
    setItem: (key, value) => { if (blockedStorage) throw Error('blocked'); memory.set(key, value); }
  } };
  sandbox.window = sandbox; vm.createContext(sandbox);
  for (const filename of ['engine.js', 'pieces.js', 'app.js']) vm.runInContext(fs.readFileSync(path.join(root, 'src', filename), 'utf8'), sandbox, { filename });
  const get = id => ids.get(id);
  return { get, document, cell: (x, y) => get('board').querySelector(`[data-cell="${x},${y}"]`), supply: type => get('supply-list').children.find(b => b.attributes['aria-label'].startsWith(`部署${E.UNITS[type].name}，`)), saved: () => JSON.parse(memory.get('clashofchess-local-v1')).game };
}
function fixture(pieces, turn = 'blue') {
  const s = E.createGame(turn);
  s.pieces = pieces.map(([type, side, x, y], i) => ({ id: i + 1, type, side, x, y, hp: E.UNITS[type].hp, guard: false }));
  s.nextId = pieces.length + 1; s.repetitions = { [E.positionKey(s)]: 1 }; return s;
}
test('UI boots, renders 100 cells and five unlimited supplies', () => {
  const h = mount(); assert.equal(h.get('board').children.length, 100); assert.equal(h.get('supply-list').children.length, 5); assert.equal(h.saved().turn, 'blue');
});
test('UI deployment uses one allowance and only end-turn opens handoff', () => {
  const h = mount(); h.supply('knight').click(); h.cell(0, 0).click();
  assert.equal(h.saved().pieces.length, 1); assert.equal(h.saved().turn, 'blue');
  assert.equal(h.get('handoff').hidden, true); assert.equal(h.supply('mage').disabled, true);
  assert.ok(h.get('turn-progress').textContent.includes('1/1'));
  h.cell(0, 0).click(); assert.equal(h.get('active-controls').hidden, true);
  assert.ok(h.get('piece-details').innerHTML.includes('新兵'));
  h.get('pass').click(); assert.equal(h.saved().turn, 'red'); assert.equal(h.get('handoff').hidden, false);
  h.cell(1, 9).click(); assert.equal(h.saved().pieces.length, 1);
  h.get('ready').click(); h.supply('mage').click(); h.cell(1, 9).click();
  assert.equal(h.saved().pieces.length, 2); assert.equal(h.saved().turn, 'red');
  assert.equal(h.get('handoff').hidden, true);
  h.get('undo').click(); assert.equal(h.saved().pieces.length, 1); assert.equal(h.supply('mage').disabled, false);
  h.get('undo').click(); assert.equal(h.saved().turn, 'blue'); assert.equal(h.supply('mage').disabled, true);
  assert.equal(h.get('handoff').hidden, true);
});
test('UI movement and skill previews are cancellable and only confirmed actions persist', () => {
  const h = mount(fixture([['knight', 'blue', 0, 0]]));
  h.cell(0, 0).click(); h.get('skill').click(); h.cell(0, 5).click();
  assert.equal(h.saved().pieces[0].y, 0); assert.equal(h.saved().pieces[0].hp, 2);
  assert.ok(h.get('piece-details').innerHTML.includes('剩余1血'));
  h.get('cancel').click(); assert.equal(h.saved().pieces[0].hp, 2);
  h.cell(0, 0).click(); h.get('skill').click(); h.cell(0, 5).click(); h.get('finish').click();
  assert.equal(h.saved().pieces[0].y, 5); assert.equal(h.saved().pieces[0].hp, 1); assert.equal(h.saved().turn, 'blue');
  h.get('undo').click(); assert.equal(h.saved().pieces[0].y, 0); assert.equal(h.saved().pieces[0].hp, 2);
});
test('UI archer shows range three or five and highlights only targets within that range', () => {
  for (const gap of [3, 4, 5, 6]) {
    const h = mount(fixture([['archer', 'blue', 0, 0], ['mage', 'red', 0, gap]]));
    h.cell(0, 0).click();
    assert.ok(h.get('piece-details').innerHTML.includes('<b>3</b>射程'));
    assert.equal(h.cell(0, gap).classList.contains('targetable'), gap <= 3);
    h.get('skill').click();
    assert.ok(h.get('piece-details').innerHTML.includes('<b>5</b>射程'));
    assert.equal(h.cell(0, gap).classList.contains('targetable'), gap <= 5);
    if (gap <= 5) {
      h.cell(0, gap).fire('mouseenter');
      assert.ok(h.get('hover-preview').textContent.includes('共 3 伤害'));
    }
  }
});
test('UI clicking enemy target commits damage and removes a defeated piece', () => {
  const h = mount(fixture([['archer', 'blue', 0, 0], ['mage', 'red', 0, 3]]));
  h.cell(0, 0).click(); assert.equal(h.cell(0, 3).classList.contains('targetable'), true); h.cell(0, 3).click();
  assert.equal(h.saved().pieces.length, 1); assert.equal(h.saved().turn, 'blue');
});
test('UI mage can select an empty blast center through explicit attack mode', () => {
  const h = mount(fixture([['mage', 'blue', 0, 0], ['soldier', 'red', 1, 1]]));
  h.cell(0, 0).click(); h.get('skill').click(); h.get('attack-mode').click(); h.cell(1, 0).click();
  assert.equal(h.saved().pieces[0].hp, 1); assert.equal(h.saved().pieces[1].hp, 1); assert.equal(h.saved().turn, 'blue');
});
test('UI siege reports victory and undo restores the previous playable state', () => {
  const s = fixture([['knight', 'blue', 0, 9]]); s.bases.red = 2;
  const h = mount(s); h.cell(0, 9).click(); assert.equal(h.get('siege').disabled, false); h.get('siege').click();
  assert.equal(h.saved().outcome.winner, 'blue'); assert.equal(h.get('result').hidden, false); assert.equal(h.supply('mage').disabled, true);
  h.get('undo').click(); assert.equal(h.saved().outcome, null); assert.equal(h.saved().bases.red, 2);
});
test('UI flipping changes display orientation only and storage failure does not stop play', () => {
  const h = mount(); const before = JSON.stringify(h.saved()); h.get('flip').click(); assert.equal(h.get('board').children[0].dataset.cell, '9,0'); assert.equal(JSON.stringify(h.saved()), before);
  const blocked = mount(undefined, true); blocked.supply('mage').click(); blocked.cell(0, 0).click(); blocked.get('pass').click(); assert.ok(blocked.get('turn-label').textContent.includes('红方')); assert.ok(blocked.get('save-status').textContent.includes('导出存档'));
});
test('UI valid import replaces the board and invalid import leaves it intact', async () => {
  const h = mount(), imported = fixture([['soldier', 'red', 5, 7]], 'red');
  const upload = async data => { const text = JSON.stringify(data); const input = h.get('import-file'); input.files = [{ size: Buffer.byteLength(text), text: async () => text }]; await input.fire('change'); };
  await upload({ application: 'ClashofChess', version: 1, game: imported }); assert.equal(h.saved().pieces[0].x, 5); assert.equal(h.saved().turn, 'red');
  await upload({ application: 'ClashofChess', version: 1, game: { ...imported, pieces: [{ ...imported.pieces[0], hp: 100 }] } }); assert.equal(h.saved().pieces[0].hp, 2);
});
test('portable build has no external resources, network calls, or stale scripts', () => {
  const html = fs.readFileSync(path.join(root, 'dist', 'ClashofChess.html'), 'utf8');
  assert.ok(html.includes("connect-src 'none'"));
  assert.equal(/<script[^>]+src=|<link[^>]+rel="stylesheet"|(?:src|href)="https?:/i.test(html), false);
  assert.equal(/\b(fetch|WebSocket|XMLHttpRequest|EventSource)\s*\(/.test(html), false);
  for (const file of ['engine.js', 'pieces.js', 'app.js']) assert.ok(html.includes(fs.readFileSync(path.join(root, 'src', file), 'utf8')));
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]; assert.equal(scripts.length, 3);
  for (const [, source] of scripts) new vm.Script(source);
});

test('UI activates multiple old units, marks spent units, and prevents a second activation', () => {
  const h = mount(fixture([['soldier', 'blue', 0, 0], ['knight', 'blue', 2, 0]]));
  h.supply('mage').click(); h.cell(4, 0).click();
  h.cell(0, 0).click(); h.cell(0, 1).click(); h.get('finish').click();
  assert.equal(h.saved().turn, 'blue');
  assert.equal(h.cell(0, 1).classList.contains('unit-spent'), true);
  assert.ok(h.cell(0, 1).attributes['aria-label'].includes('已动'));
  h.cell(0, 1).click(); assert.equal(h.get('active-controls').hidden, true);
  h.cell(2, 0).click(); assert.equal(h.get('active-controls').hidden, false);
  h.cell(2, 2).click(); h.get('finish').click();
  assert.deepEqual(h.saved().turnState.actedIds, [1, 2]);
  assert.ok(h.get('turn-progress').textContent.includes('还有 0 枚'));
  h.get('undo').click();
  assert.deepEqual(h.saved().turnState.actedIds, [1]);
  assert.equal(h.cell(2, 0).classList.contains('unit-ready'), true);
  assert.equal(h.supply('mage').disabled, true);
});
test('UI fresh own turn unlocks old and previous new units with independent full AP', () => {
  const h = mount(fixture([['soldier', 'blue', 0, 0], ['knight', 'blue', 2, 0]]));
  h.cell(0, 0).click(); h.cell(0, 1).click(); h.get('finish').click();
  h.supply('mage').click(); h.cell(4, 0).click();
  h.get('pass').click(); h.get('pass').click();
  assert.equal(h.saved().turn, 'blue');
  assert.equal(h.supply('mage').disabled, false);
  for (const [x, y] of [[0, 1], [2, 0], [4, 0]]) {
    assert.equal(h.cell(x, y).classList.contains('unit-ready'), true);
    h.cell(x, y).click(); assert.equal(h.get('active-controls').hidden, false);
  }
  assert.ok(h.get('turn-progress').textContent.includes('还有 3 枚'));
});
test('UI reload preserves partial-turn permissions and does not replenish used allowances', () => {
  const h = mount(fixture([['soldier', 'blue', 0, 0], ['knight', 'blue', 2, 0]]));
  h.cell(0, 0).click(); h.get('finish').click();
  h.supply('mage').click(); h.cell(4, 0).click();
  const restored = mount(h.saved());
  assert.equal(restored.supply('mage').disabled, true);
  restored.cell(0, 0).click(); assert.equal(restored.get('active-controls').hidden, true);
  restored.cell(4, 0).click(); assert.equal(restored.get('active-controls').hidden, true);
  restored.cell(2, 0).click(); assert.equal(restored.get('active-controls').hidden, false);
  assert.equal(restored.get('handoff').hidden, true);
});
test('UI autoflip waits until end-turn and undo restores the previous orientation', () => {
  const h = mount();
  h.get('autoflip-option').checked = true; h.get('autoflip-option').fire('change');
  h.supply('knight').click(); h.cell(0, 0).click();
  assert.equal(h.get('board').children[0].dataset.cell, '0,9');
  h.get('pass').click(); assert.equal(h.get('board').children[0].dataset.cell, '9,0');
  h.get('undo').click(); assert.equal(h.get('board').children[0].dataset.cell, '0,9');
  assert.equal(h.saved().turn, 'blue'); assert.equal(h.supply('mage').disabled, true);
});
