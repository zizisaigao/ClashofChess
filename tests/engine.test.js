const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');
const P = require('../src/pieces.js');
function board(specs, turn = 'blue') {
  const s = E.createGame(turn);
  s.pieces = specs.map(([type, side, x, y, hp, guard], i) => ({ id: i + 1, type, side, x, y, hp: hp ?? E.UNITS[type].hp, guard: guard ?? false }));
  s.nextId = s.pieces.length + 1; s.repetitions = { [E.positionKey(s)]: 1 }; return s;
}
const activate = (s, id, path = [], skill = false, finish = { kind: 'stop' }) => E.apply(s, { kind: 'activate', id, path, skill, finish });
const attack = (x, y) => ({ kind: 'attack', x, y });
const pass = s => E.apply(s, { kind: 'pass' });

test('empty board, either first player, shared ten-point bases', () => {
  const s = E.createGame('red'); assert.equal(s.turn, 'red'); assert.equal(s.pieces.length, 0); assert.deepEqual(s.bases, { blue: 10, red: 10 });
  assert.throws(() => E.createGame('other'));
});
test('unlimited supply permits repeated same type and more than ten units', () => {
  let s = E.createGame();
  for (let x = 0; x < 10; x++) { s = E.apply(s, { kind: 'deploy', type: 'mage', x }); s = pass(s); }
  s = activate(s, 1, [{ x: 0, y: 1 }]); s = pass(s);
  s = E.apply(s, { kind: 'deploy', type: 'mage', x: 0 });
  assert.equal(s.pieces.filter(p => p.type === 'mage').length, 11);
  assert.equal(s.turn, 'red'); assert.equal(s.pieces.at(-1).hp, 2);
});
test('deploy consumes the entire turn and enforces the home row', () => {
  const s = E.createGame();
  assert.throws(() => E.apply(s, { kind: 'deploy', type: 'knight', x: 0, y: 1 }));
  const next = E.apply(s, { kind: 'deploy', type: 'knight', x: 0 });
  assert.throws(() => activate(next, 1)); assert.equal(next.pieces[0].y, 0);
  const red = E.apply(next, { kind: 'deploy', type: 'shield', x: 0 }); assert.equal(red.pieces[1].y, 9);
});
test('occupied spawn, unknown units and invalid columns are rejected without mutation', () => {
  const s = board([['shield', 'blue', 0, 0]]), copy = JSON.stringify(s);
  for (const action of [{ kind: 'deploy', type: 'mage', x: 0 }, { kind: 'deploy', type: 'toString', x: 1 }, { kind: 'deploy', type: 'mage', x: 10 }]) assert.throws(() => E.apply(s, action));
  assert.equal(JSON.stringify(s), copy);
});
test('movement is orthogonal, bounded, and cannot pass either side', () => {
  const s = board([['knight', 'blue', 0, 0], ['soldier', 'blue', 1, 0], ['mage', 'red', 0, 1]]);
  for (const path of [[{ x: 1, y: 1 }], [{ x: -1, y: 0 }], [{ x: 1, y: 0 }], [{ x: 0, y: 1 }], [{ x: 2, y: 0 }]]) assert.throws(() => E.prepare(s, 1, path));
  assert.equal(E.moves(E.prepare(s, 1)).length, 0);
});
test('reachable highlights use the actual shortest unblocked route, not Manhattan distance', () => {
  const s = board([['knight', 'blue', 0, 0], ['shield', 'blue', 1, 0]]);
  const route = E.moves(E.prepare(s, 1)).find(p => p.x === 2 && p.y === 0);
  assert.equal(route.path.length, 4); assert.equal(E.prepare(s, 1, route.path).remaining, 0);
  s.pieces[0].type = 'soldier'; s.pieces[0].hp = 2;
  assert.equal(E.moves(E.prepare(s, 1)).some(p => p.x === 2 && p.y === 0), false);
});
test('remaining movement points determine damage; no retaliation and inputs stay immutable', () => {
  const s = board([['knight', 'blue', 0, 0], ['archer', 'red', 4, 0]]), copy = JSON.stringify(s);
  const next = activate(s, 1, [{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }], false, attack(4, 0));
  assert.equal(next.pieces[1].hp, 1); assert.equal(next.pieces[0].hp, 3); assert.equal(next.turn, 'red'); assert.equal(JSON.stringify(s), copy);
});
test('zero points cannot attack, and cannot be rescued by soldier skill bonus', () => {
  const s = board([['soldier', 'blue', 0, 0], ['knight', 'red', 4, 0]]);
  const path = [{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }];
  assert.throws(() => activate(s, 1, path, true, attack(4, 0)));
  assert.equal(E.targets(E.prepare(s, 1, path)).length, 0);
});
test('ranged attacks require a straight line, clear intervening cells and an enemy', () => {
  const s = board([['archer', 'blue', 0, 0], ['shield', 'blue', 1, 0], ['mage', 'red', 2, 0], ['mage', 'red', 1, 1], ['soldier', 'red', 0, 3]]);
  const ready = E.prepare(s, 1);
  assert.equal(E.attackInfo(ready, 2, 0), null); assert.equal(E.attackInfo(ready, 1, 1), null); assert.equal(E.attackInfo(ready, 1, 0), null);
  assert.equal(E.attackInfo(ready, 0, 3).raw, 2); assert.equal(E.attackInfo(ready, 0, 2), null);
});
test('skill previews do not mutate state or repeatedly charge health', () => {
  const s = board([['soldier', 'blue', 0, 0], ['knight', 'red', 4, 0]]);
  for (let i = 0; i < 5; i++) assert.equal(E.prepare(s, 1, [], true).piece.hp, 1);
  assert.equal(s.pieces[0].hp, 2);
  const next = activate(s, 1, [{ x: 1, y: 0 }, { x: 2, y: 0 }], true, attack(4, 0));
  assert.equal(next.pieces.length, 1); assert.equal(next.pieces[0].hp, 1);
});
test('one-health pieces cannot cast any skill', () => {
  for (const type of Object.keys(E.UNITS)) assert.throws(() => E.prepare(board([[type, 'blue', 0, 0, 1]]), 1, [], true));
});
test('knight dash travels six squares but cannot attack or siege', () => {
  const s = board([['knight', 'blue', 0, 3], ['mage', 'red', 1, 9]]);
  const path = Array.from({ length: 6 }, (_, i) => ({ x: 0, y: i + 4 }));
  const ready = E.prepare(s, 1, path, true); assert.equal(ready.remaining, 0); assert.equal(E.canSiege(ready), false);
  assert.throws(() => activate(s, 1, path, true, { kind: 'siege' }));
  assert.equal(E.targets(E.prepare(s, 1, [], true)).length, 0);
  const next = activate(s, 1, path, true); assert.equal(next.pieces[0].y, 9); assert.equal(next.pieces[0].hp, 2); assert.equal(next.bases.red, 10);
});
test('archer ordinary range three and skill range five', () => {
  const s = board([['archer', 'blue', 0, 0], ['mage', 'red', 5, 0]]);
  assert.equal(E.attackInfo(E.prepare(s, 1), 5, 0), null);
  assert.equal(E.attackInfo(E.prepare(s, 1, [], true), 5, 0).raw, 2);
  const next = activate(s, 1, [], true, attack(5, 0)); assert.equal(next.pieces.length, 1); assert.equal(next.pieces[0].hp, 1);
});
test('mage cross blast damages only enemies for one, not diagonals or the base', () => {
  const s = board([['mage', 'blue', 3, 7], ['soldier', 'red', 3, 9], ['knight', 'red', 2, 9], ['soldier', 'blue', 4, 9], ['mage', 'red', 2, 8]]);
  const next = activate(s, 1, [], true, attack(3, 9));
  assert.equal(next.pieces.find(p => p.id === 2).hp, 1); assert.equal(next.pieces.find(p => p.id === 3).hp, 2);
  assert.equal(next.pieces.find(p => p.id === 4).hp, 2); assert.equal(next.pieces.find(p => p.id === 5).hp, 2); assert.equal(next.bases.red, 10);
});
test('mage can target an empty cell, but not a friendly center or blocked center', () => {
  const s = board([['mage', 'blue', 0, 0], ['soldier', 'red', 1, 1]]);
  assert.equal(E.attackInfo(E.prepare(s, 1, [], true), 1, 0).victims.length, 1);
  s.pieces.push({ id: 3, type: 'shield', side: 'blue', x: 1, y: 0, hp: 4, guard: false });
  assert.equal(E.attackInfo(E.prepare(s, 1, [], true), 1, 0), null); assert.equal(E.attackInfo(E.prepare(s, 1, [], true), 2, 0), null);
});
test('wall costs a life, stops attacks, protects through enemy turn and expires at own turn', () => {
  let s = board([['shield', 'blue', 1, 0], ['soldier', 'blue', 2, 0], ['archer', 'red', 2, 3]]);
  assert.throws(() => activate(s, 1, [], true, attack(2, 3)));
  s = activate(s, 1, [], true); assert.equal(s.pieces[0].hp, 3); assert.equal(s.pieces[0].guard, true);
  assert.equal(E.attackInfo(E.prepare(s, 3), 2, 0).total, 0);
  s = activate(s, 3, [], false, attack(2, 0)); assert.equal(s.pieces[1].hp, 2); assert.equal(s.pieces[0].guard, false);
});
test('walls do not stack; zero-damage blasts do not remove units', () => {
  const s = board([['mage', 'blue', 2, 3], ['shield', 'red', 1, 1, 2, true], ['shield', 'red', 3, 1, 2, true], ['soldier', 'red', 2, 1, 1]]);
  const info = E.attackInfo(E.prepare(s, 1, [], true), 2, 1);
  assert.equal(info.victims.find(v => v.id === 4).blocked, 2); assert.equal(info.total, 0);
  const next = activate(s, 1, [], true, attack(2, 1)); assert.equal(next.pieces.length, 4);
});
test('siege requires the enemy row and ordinary mode, spends attack, then removes attacker', () => {
  const s = board([['knight', 'blue', 4, 7]]);
  assert.equal(E.canSiege(E.prepare(s, 1)), false);
  const next = activate(s, 1, [{ x: 4, y: 8 }, { x: 4, y: 9 }], false, { kind: 'siege' });
  assert.equal(next.bases.red, 8); assert.equal(next.pieces.length, 0); assert.equal(next.turn, 'red');
  const skillState = board([['soldier', 'blue', 0, 9]]); assert.throws(() => activate(skillState, 1, [], true, { kind: 'siege' }));
});
test('arriving with zero points does not damage base, and attack versus siege are exclusive', () => {
  const s = board([['archer', 'blue', 0, 7]]), path = [{ x: 0, y: 8 }, { x: 0, y: 9 }];
  assert.throws(() => activate(s, 1, path, false, { kind: 'siege' }));
  const next = activate(s, 1, path); assert.equal(next.bases.red, 10); assert.equal(next.pieces[0].y, 9);
});
test('red siege uses blue bottom edge and victory prevents further actions', () => {
  const s = board([['knight', 'red', 0, 0]], 'red'); s.bases.blue = 3;
  const next = activate(s, 1, [], false, { kind: 'siege' }); assert.equal(next.bases.blue, 0); assert.equal(next.outcome.winner, 'red'); assert.throws(() => pass(next));
  assert.deepEqual(E.validateState(next), next);
});
test('third repetition is a draw and identifiers do not change position identity', () => {
  let s = E.createGame(); for (let i = 0; i < 4; i++) s = pass(s);
  assert.equal(s.outcome.reason, 'repetition');
  const a = board([['mage', 'blue', 0, 0]]), b = structuredClone(a); b.pieces[0].id = 99; b.nextId = 100;
  assert.equal(E.positionKey(a), E.positionKey(b));
});
test('save/load round trip preserves state, active wall and whose turn', () => {
  const s = activate(board([['shield', 'blue', 0, 0]]), 1, [], true);
  assert.deepEqual(E.validateState(JSON.parse(JSON.stringify(s))), s);
});
test('save validation rejects overlap, impossible health, types, guards, versions and game over', () => {
  const valid = board([['mage', 'blue', 0, 0], ['soldier', 'red', 1, 0]]);
  const mutations = [s => s.pieces[1].x = 0, s => s.pieces[0].hp = 99, s => s.pieces[0].type = '__proto__', s => s.pieces[0].guard = true, s => s.version = 99, s => s.bases.red = 0, s => s.pieces[0].id = 2];
  for (const mutate of mutations) { const s = structuredClone(valid); mutate(s); assert.throws(() => E.validateState(s)); }
});
test('piece SVGs expose exactly one fillable region per maximum health, no decorative circles', () => {
  for (const [type, u] of Object.entries(E.UNITS)) {
    assert.equal(P.ART[type].cuts.length, u.hp);
    const svg = P.svg(type, u.hp - 1, 'red');
    assert.equal((svg.match(/<rect /g) || []).length, u.hp); assert.equal((svg.match(/fill="#171b19"/g) || []).length, 1);
    assert.equal(svg.includes('<circle'), false); assert.ok(svg.includes('#ba5145'));
  }
});
