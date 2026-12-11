const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine');
const previous = require('../scripts/balance/fixtures/engine-v0.3.cjs');
const profiles = require('../scripts/balance/profiles');
const S = require('../scripts/balance/scenarios');
test('v0.4 range update preserves the board and used turn allowances', () => {
  let old = S.board(E, [['archer', 'blue', 0, 0], ['mage', 'blue', 2, 0]]);
  old = E.apply(old, { kind: 'activate', id: 1 });
  old = E.apply(old, { kind: 'deploy', type: 'archer', x: 4 });
  old.rules = 'v0.4';
  const next = E.validateState(old);
  assert.equal(next.rules, 'v0.4.1'); assert.deepEqual(next.pieces, old.pieces);
  assert.deepEqual(next.turnState, old.turnState); assert.deepEqual(next.repetitions, {});
  assert.equal(E.canActivate(next, 1), false); assert.equal(E.canActivate(next, 2), true); assert.equal(E.canActivate(next, 3), false);
  assert.deepEqual(E.validateState(next), next);
});
test('selected numerical profile agrees with every live unit and skill', () => {
  const p = profiles.shortBow;
  for (const [type, u] of Object.entries(E.UNITS)) assert.deepEqual({ hp: u.hp, ap: u.ap, range: u.range }, p.units[type]);
  assert.equal(p.id, E.createGame().rules);
  const s = S.board(E, [['archer', 'blue', 0, 0], ['shield', 'red', 0, 5]]);
  assert.equal(E.attackInfo(E.prepare(s, 1, [], true), 0, 5).raw, E.UNITS.archer.ap + p.snipeBonus);
});
test('soldier already threatens the old knight at four squares and keeps that role', () => {
  assert.equal(S.oneShot(previous, 'soldier', 'knight', true), 4);
  assert.equal(S.oneShot(E, 'soldier', 'knight', true), 4);
  assert.equal(S.oneShot(E, 'knight', 'soldier', false), 3);
});
test('archer can now stop an exposed knight with an ordinary shot at three squares', () => {
  assert.equal(S.oneShot(previous, 'archer', 'knight', false), 0);
  assert.equal(S.oneShot(E, 'archer', 'knight', false), 3);
  assert.equal(S.oneShot(E, 'archer', 'knight', true), 6);
});
test('wall still saves damage but no longer grants immunity to two archer volleys', () => {
  assert.deepEqual(S.wallVolley(previous), { hits: [0, 0], soldierHP: 2, shieldHP: 3 });
  assert.deepEqual(S.wallVolley(E), { hits: [1, 1], soldierHP: 0, shieldHP: 3 });
});
test('focused blast kills the center and wounds the flanks instead of wiping the formation', () => {
  assert.deepEqual(S.blastFormation(E), { hits: [2, 1, 1], hpAfter: [0, 1, 1], kills: 1, casterHP: 1 });
  assert.equal(S.blastFormation(previous).kills, 0);
});
test('knight retains the earliest unopposed siege despite reduced health', () => {
  assert.deepEqual(S.siegeTempo(E, 'knight'), { activations: 2, damage: 1 });
  assert.deepEqual(S.siegeTempo(E, 'soldier'), { activations: 4, damage: 3 });
  for (const type of ['shield', 'archer', 'mage']) assert.deepEqual(S.siegeTempo(E, type), { activations: 5, damage: 1 });
});
test('v0.3 save migration caps knight HP and preserves partial-turn allowances', () => {
  let old = S.board(previous, [['knight', 'blue', 0, 0], ['knight', 'blue', 2, 0], ['knight', 'blue', 4, 0]]);
  old.pieces[1].hp = 2; old.pieces[2].hp = 1;
  old = previous.apply(old, { kind: 'activate', id: 1 });
  old = previous.apply(old, { kind: 'deploy', type: 'knight', x: 6 });
  const next = E.validateState(old);
  assert.deepEqual(next.pieces.map(p => p.hp), [2, 2, 1, 2]);
  assert.deepEqual(next.turnState, old.turnState); assert.equal(next.rules, 'v0.4.1');
  assert.equal(E.canActivate(next, 1), false); assert.equal(E.canActivate(next, 2), true); assert.equal(E.canActivate(next, 4), false);
  assert.deepEqual(E.validateState(next), next);
});
