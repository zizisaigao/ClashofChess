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
const pass = s => E.apply(s, { kind: 'endTurn' });

test('empty board, either first player, shared ten-point bases', () => {
  const s = E.createGame('red'); assert.equal(s.turn, 'red'); assert.equal(s.pieces.length, 0); assert.deepEqual(s.bases, { blue: 10, red: 10 });
  assert.throws(() => E.createGame('other'));
});
test('unlimited supply permits repeated same type and more than ten units', () => {
  let s = E.createGame();
  for (let x = 0; x < 10; x++) { s = E.apply(s, { kind: 'deploy', type: 'mage', x }); s = pass(pass(s)); }
  s = activate(s, 1, [{ x: 0, y: 1 }]);
  s = E.apply(s, { kind: 'deploy', type: 'mage', x: 0 });
  assert.equal(s.pieces.filter(p => p.type === 'mage').length, 11);
  assert.equal(s.turn, 'blue'); assert.equal(s.pieces.at(-1).hp, 2);
});
test('deploy stays in the same turn, enforces home row and gives one unit only', () => {
  const s = E.createGame();
  assert.throws(() => E.apply(s, { kind: 'deploy', type: 'knight', x: 0, y: 1 }));
  const next = E.apply(s, { kind: 'deploy', type: 'knight', x: 0 });
  assert.throws(() => activate(next, 1), /新兵/); assert.equal(next.pieces[0].y, 0); assert.equal(next.turn, 'blue');
  assert.throws(() => E.apply(next, { kind: 'deploy', type: 'mage', x: 1 }), /已经出兵/);
  const red = E.apply(pass(next), { kind: 'deploy', type: 'shield', x: 0 }); assert.equal(red.pieces[1].y, 9);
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
  assert.equal(next.pieces[1].hp, 1); assert.equal(next.pieces[0].hp, 2); assert.equal(next.turn, 'blue'); assert.equal(JSON.stringify(s), copy);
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
  const next = activate(s, 1, path, true); assert.equal(next.pieces[0].y, 9); assert.equal(next.pieces[0].hp, 1); assert.equal(next.bases.red, 10);
});
test('archer ordinary range three and skill range five with one bonus damage', () => {
  const s = board([['archer', 'blue', 0, 0], ['mage', 'red', 5, 0]]);
  assert.equal(E.attackInfo(E.prepare(s, 1), 5, 0), null);
  assert.equal(E.attackInfo(E.prepare(s, 1, [], true), 5, 0).raw, 3);
  s.pieces[1].x = 6; assert.equal(E.attackInfo(E.prepare(s, 1, [], true), 6, 0), null);
  s.pieces[1].x = 3; assert.equal(E.attackInfo(E.prepare(s, 1), 3, 0).raw, 2);
  s.pieces[1].x = 4; assert.equal(E.attackInfo(E.prepare(s, 1), 4, 0), null);
  s.pieces[1].x = 5;
  const next = activate(s, 1, [], true, attack(5, 0)); assert.equal(next.pieces.length, 1); assert.equal(next.pieces[0].hp, 1);
});
test('mage blast deals two at center and one to adjacent enemies, not diagonals or base', () => {
  const s = board([['mage', 'blue', 3, 7], ['soldier', 'red', 3, 9], ['knight', 'red', 2, 9], ['soldier', 'blue', 4, 9], ['mage', 'red', 2, 8]]);
  const next = activate(s, 1, [], true, attack(3, 9));
  assert.equal(next.pieces.some(p => p.id === 2), false); assert.equal(next.pieces.find(p => p.id === 3).hp, 1);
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
  s = pass(s);
  assert.equal(E.attackInfo(E.prepare(s, 3), 2, 0).total, 1);
  s = activate(s, 3, [], false, attack(2, 0)); assert.equal(s.pieces[1].hp, 1); assert.equal(s.pieces[0].guard, true);
  s = pass(s); assert.equal(s.pieces[0].guard, false);
});
test('walls do not stack and reduce center damage while cancelling one-point splash', () => {
  const s = board([['mage', 'blue', 2, 3], ['shield', 'red', 1, 1, 2, true], ['shield', 'red', 3, 1, 2, true], ['soldier', 'red', 2, 1, 1]]);
  const info = E.attackInfo(E.prepare(s, 1, [], true), 2, 1);
  assert.equal(info.victims.find(v => v.id === 4).blocked, 1); assert.equal(info.total, 1);
  assert.equal(info.victims.find(v => v.id === 2).damage, 0);
  const next = activate(s, 1, [], true, attack(2, 1)); assert.equal(next.pieces.length, 3);
});
test('siege requires the enemy row and ordinary mode, spends attack, then removes attacker', () => {
  const s = board([['knight', 'blue', 4, 7]]);
  assert.equal(E.canSiege(E.prepare(s, 1)), false);
  const next = activate(s, 1, [{ x: 4, y: 8 }, { x: 4, y: 9 }], false, { kind: 'siege' });
  assert.equal(next.bases.red, 8); assert.equal(next.pieces.length, 0); assert.equal(next.turn, 'blue');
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

test('deployment and every existing friendly unit can act once in the same turn', () => {
  let s = board([['soldier', 'blue', 0, 0], ['knight', 'blue', 2, 0], ['archer', 'blue', 4, 0], ['mage', 'red', 9, 9]]);
  s = activate(s, 1, [{ x: 0, y: 1 }]);
  s = E.apply(s, { kind: 'deploy', type: 'mage', x: 0 });
  s = activate(s, 2, [{ x: 2, y: 1 }, { x: 2, y: 2 }]);
  s = activate(s, 3, [{ x: 4, y: 1 }]);
  assert.equal(s.turn, 'blue'); assert.equal(s.ply, 1);
  assert.deepEqual(s.turnState.actedIds, [1, 2, 3]);
  assert.equal(s.turnState.deployedId, 5);
  assert.deepEqual(s.log.map(e => e.ply), [1, 1, 1, 1]);
  for (const id of [1, 2, 3, 4, 5]) assert.equal(E.canActivate(s, id), false);
  for (const id of [1, 2, 3]) assert.throws(() => activate(s, id), /已经行动/);
  assert.throws(() => activate(s, 5), /新兵/);
  assert.throws(() => E.apply(s, { kind: 'deploy', type: 'shield', x: 6 }), /已经出兵/);
  s = pass(s); assert.equal(s.turn, 'red'); assert.equal(s.ply, 2);
  assert.deepEqual(s.turnState, { deployedId: null, actedIds: [] });
  assert.equal(E.canActivate(s, 4), true);
  s = pass(s);
  for (const id of [1, 2, 3, 5]) assert.equal(E.canActivate(s, id), true);
  assert.equal(E.prepare(s, 2).remaining, 4);
  assert.equal(E.prepare(s, 5).remaining, 2);
});
test('deploying first still lets old pieces act and a failed action consumes no allowance', () => {
  let s = board([['soldier', 'blue', 0, 0], ['mage', 'blue', 2, 0]]);
  s = E.apply(s, { kind: 'deploy', type: 'archer', x: 4 });
  const before = JSON.stringify(s);
  assert.throws(() => activate(s, 1, [{ x: 1, y: 1 }]));
  assert.equal(JSON.stringify(s), before);
  assert.equal(E.canActivate(s, 1), true); assert.equal(E.canActivate(s, 2), true);
  s = activate(s, 1); s = activate(s, 2);
  assert.equal(s.turn, 'blue'); assert.equal(s.turnState.actedIds.length, 2);
});
test('each existing unit has independent movement and attack opportunities', () => {
  let s = board([['archer', 'blue', 0, 0], ['soldier', 'blue', 4, 0], ['mage', 'red', 0, 3], ['knight', 'red', 4, 2]]);
  s = activate(s, 1, [], false, attack(0, 3));
  assert.equal(s.turn, 'blue'); assert.equal(E.canActivate(s, 2), true);
  assert.throws(() => activate(s, 1), /已经行动/);
  s = activate(s, 2, [{ x: 4, y: 1 }], false, attack(4, 2));
  assert.equal(s.pieces.some(p => p.id === 4), false);
  assert.equal(s.pieces.some(p => p.id === 3), false);
  assert.equal(s.turn, 'blue');
});
test('wall persists across the rest of own turn and multiple enemy activations', () => {
  let s = board([['shield', 'blue', 1, 0], ['soldier', 'blue', 2, 0], ['archer', 'red', 2, 3], ['archer', 'red', 4, 0]]);
  s = activate(s, 1, [], true); s = activate(s, 2);
  assert.equal(s.pieces[0].guard, true); assert.deepEqual(E.validateState(s), s);
  s = pass(s);
  s = activate(s, 3, [], false, attack(2, 0));
  s = activate(s, 4, [], false, attack(2, 0));
  assert.equal(s.pieces.some(p => p.id === 2), false); assert.equal(s.pieces[0].guard, true);
  s = pass(s); assert.equal(s.pieces[0].guard, false);
  assert.equal(E.canActivate(s, 1), true); assert.equal(E.canActivate(s, 2), false);
});
test('siege does not consume other units actions or deployment allowance', () => {
  let s = board([['knight', 'blue', 0, 9], ['soldier', 'blue', 2, 1]]);
  s = activate(s, 1, [], false, { kind: 'siege' });
  assert.equal(s.bases.red, 6); assert.equal(s.turn, 'blue');
  assert.equal(E.canActivate(s, 2), true);
  s = E.apply(s, { kind: 'deploy', type: 'shield', x: 4 });
  s = activate(s, 2);
  assert.deepEqual(E.validateState(s), s);
});
test('repetition ignores actions within a turn and checks only refreshed turn boundaries', () => {
  let s = board([['soldier', 'blue', 0, 0]]);
  const initialCounts = structuredClone(s.repetitions);
  s = activate(s, 1); assert.equal(s.outcome, null); assert.deepEqual(s.repetitions, initialCounts);
  s = pass(pass(s)); assert.equal(s.outcome, null);
  s = activate(s, 1); assert.equal(s.outcome, null);
  s = pass(pass(s)); assert.equal(s.outcome.reason, 'repetition');
});
test('partial-turn saves preserve spent and newly deployed units after reload', () => {
  let s = board([['soldier', 'blue', 0, 0], ['knight', 'blue', 2, 0]]);
  s = activate(s, 1);
  s = E.apply(s, { kind: 'deploy', type: 'mage', x: 4 });
  const restored = E.validateState(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(restored, s);
  assert.throws(() => activate(restored, 1), /已经行动/);
  assert.throws(() => activate(restored, 3), /新兵/);
  assert.throws(() => E.apply(restored, { kind: 'deploy', type: 'mage', x: 5 }), /已经出兵/);
  assert.equal(E.canActivate(restored, 2), true);
});
test('legacy saves retain board and current player and start a fresh v0.4.1 turn', () => {
  const old = board([['shield', 'blue', 0, 0, 3, true], ['soldier', 'red', 0, 9]], 'red');
  old.version = 1; old.rules = 'v0.2'; delete old.turnState;
  const upgraded = E.validateState(old);
  assert.equal(upgraded.version, 3); assert.equal(upgraded.rules, 'v0.4.1');
  assert.deepEqual(upgraded.pieces, old.pieces); assert.equal(upgraded.turn, 'red');
  assert.equal(E.canActivate(upgraded, 2), true);
  assert.deepEqual(upgraded.repetitions, { [E.positionKey(upgraded)]: 1 });
  assert.deepEqual(E.validateState(upgraded), upgraded);
});
test('invalid turn allowances are rejected on import', () => {
  const valid = board([['soldier', 'blue', 0, 0], ['knight', 'red', 0, 9]]);
  const mutations = [
    s => delete s.turnState,
    s => s.turnState.deployedId = 99,
    s => s.turnState.deployedId = 2,
    s => s.turnState.actedIds = [1, 1],
    s => s.turnState.actedIds = [2],
    s => s.turnState.actedIds = [s.nextId],
    s => { s.turnState.deployedId = 1; s.turnState.actedIds = [1]; }
  ];
  for (const mutate of mutations) { const s = structuredClone(valid); mutate(s); assert.throws(() => E.validateState(s)); }
});
test('early end-turn may skip deployment and any units and refreshes next turn', () => {
  let s = board([['knight', 'blue', 0, 0], ['mage', 'blue', 2, 0], ['soldier', 'red', 4, 9]]);
  s = activate(s, 1, [{ x: 0, y: 1 }]);
  s = pass(s); assert.equal(s.turn, 'red'); assert.equal(E.canActivate(s, 3), true);
  s = pass(s);
  assert.equal(E.prepare(s, 1).remaining, 4); assert.equal(E.canActivate(s, 2), true);
  s = E.apply(s, { kind: 'deploy', type: 'shield', x: 0 });
  assert.equal(s.turnState.deployedId, 4);
});
