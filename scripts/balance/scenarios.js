'use strict';
const current = require('../../src/engine');
const previous = require('./fixtures/engine-v0.3.cjs');
function board(E, specs, turn = 'blue') {
  const s = E.createGame(turn);
  s.pieces = specs.map(([type, side, x, y], i) => ({ id: i + 1, type, side, x, y, hp: E.UNITS[type].hp, guard: false }));
  s.nextId = specs.length + 1; s.repetitions = { [E.positionKey(s)]: 1 }; return s;
}
function oneShot(E, attacker, defender, skill) {
  let furthest = 0;
  for (let gap = 1; gap <= 9; gap++) {
    const s = board(E, [[attacker, 'blue', 0, 0], [defender, 'red', 0, gap]]), start = E.prepare(s, 1, [], skill);
    const paths = [[], ...E.moves(start).map(p => p.path)];
    if (paths.some(path => E.targets(E.prepare(s, 1, path, skill)).some(t => t.victims.some(v => v.id === 2 && v.hpAfter === 0)))) furthest = gap;
  }
  return furthest;
}
function wallVolley(E) {
  let s = board(E, [['shield', 'blue', 1, 0], ['soldier', 'blue', 2, 0], ['archer', 'red', 2, 3], ['archer', 'red', 5, 0]]);
  s = E.apply(s, { kind: 'activate', id: 1, skill: true }); s = E.apply(s, { kind: 'endTurn' });
  const hits = [];
  for (const id of [3, 4]) {
    const info = E.attackInfo(E.prepare(s, id), 2, 0); hits.push(info.victims[0].damage);
    s = E.apply(s, { kind: 'activate', id, finish: { kind: 'attack', x: 2, y: 0 } });
  }
  return { hits, soldierHP: s.pieces.find(p => p.id === 2)?.hp || 0, shieldHP: s.pieces[0].hp };
}
function blastFormation(E) {
  const s = board(E, [['mage', 'blue', 2, 0], ['knight', 'red', 2, 2], ['archer', 'red', 1, 2], ['soldier', 'red', 3, 2]]);
  const info = E.attackInfo(E.prepare(s, 1, [], true), 2, 2);
  return { hits: info.victims.map(v => v.damage), hpAfter: info.victims.map(v => v.hpAfter), kills: info.victims.filter(v => !v.hpAfter).length, casterHP: E.prepare(s, 1, [], true).piece.hp };
}
function siegeTempo(E, type) {
  const start = board(E, [[type, 'blue', 0, 0]]), queue = [{ state: start, turns: 0 }], seen = new Set(['0,' + E.UNITS[type].hp]);
  let best = Infinity, damage = 0;
  while (queue.length) {
    const { state, turns } = queue.shift(); if (turns >= best) continue;
    for (const skill of type === 'knight' && state.pieces[0].hp >= 2 ? [false, true] : [false]) {
      const budget = skill ? 6 : E.UNITS[type].ap;
      for (let steps = 0; steps <= Math.min(budget, 9 - state.pieces[0].y); steps++) {
        const path = Array.from({ length: steps }, (_, i) => ({ x: 0, y: state.pieces[0].y + i + 1 }));
        const p = E.prepare(state, 1, path, skill);
        if (E.canSiege(p)) { best = turns + 1; damage = Math.max(damage, p.remaining); continue; }
        let next = E.apply(state, { kind: 'activate', id: 1, path, skill });
        next = E.apply(E.apply(next, { kind: 'endTurn' }), { kind: 'endTurn' });
        const key = next.pieces[0].y + ',' + next.pieces[0].hp;
        if (!seen.has(key)) { seen.add(key); queue.push({ state: next, turns: turns + 1 }); }
      }
    }
  }
  return { activations: best, damage };
}
function collect() {
  return {
    oneShot: [['soldier', 'knight'], ['knight', 'soldier'], ['archer', 'knight'], ['mage', 'knight']].map(([a, b]) => ({ a, b, old: [oneShot(previous, a, b, false), oneShot(previous, a, b, true)], current: [oneShot(current, a, b, false), oneShot(current, a, b, true)] })),
    wall: { old: wallVolley(previous), current: wallVolley(current) },
    blast: { old: blastFormation(previous), current: blastFormation(current) },
    siege: Object.fromEntries(Object.keys(current.UNITS).map(type => [type, siegeTempo(current, type)]))
  };
}
module.exports = { board, oneShot, wallVolley, blastFormation, siegeTempo, collect };
if (require.main === module) { const data = collect(); require('node:fs').writeFileSync(require('node:path').join(__dirname, '../../docs/balance-scenarios.json'), JSON.stringify(data, null, 2) + '\n'); console.log(JSON.stringify(data, null, 2)); }
