/* Cross-check the solver's complete successor set against the real engine.
 * These cases include damaged units, wall expiration, skills, empty blast
 * centers, moves around the enemy and board edges. */
'use strict';
const assert = require('node:assert/strict');
const E = require(process.argv[2] === 'baseline' ? './fixtures/engine-v0.3.cjs' : '../../src/engine');
const profiles = require('./profiles');
const { solve, TYPES } = require('./duel-solver');
const profile = profiles[process.argv[2] || 'baseline'];
let seed = 20261211, checked = 0;
const random = n => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed % n; };
function actual(a, b, pa, pb, turn, ha, hb, guard) {
  const side = turn ? 'red' : 'blue', state = E.createGame(side);
  state.pieces = [a, b].map((type, i) => ({ id: i + 1, type, side: i ? 'red' : 'blue', x: (i ? pb : pa) % 10, y: Math.floor((i ? pb : pa) / 10), hp: i ? hb : ha, guard: i !== turn && !!guard }));
  state.nextId = 3;
  const next = new Set(); let kill = false;
  for (const skill of [false, true]) {
    if (skill && (turn ? hb : ha) < 2) continue;
    const origin = E.prepare(state, turn + 1, [], skill);
    for (const path of [[], ...E.moves(origin).map(m => m.path)]) {
      const ready = E.prepare(state, turn + 1, path, skill);
      for (const finish of [{ kind: 'stop' }, ...E.targets(ready).map(t => ({ kind: 'attack', x: t.x, y: t.y }))]) {
        let end = E.apply(state, { kind: 'activate', id: turn + 1, path, skill, finish });
        if (end.pieces.length < 2) { kill = true; continue; }
        end = E.apply(end, { kind: 'endTurn' });
        const [p, q] = end.pieces;
        next.add([p.y * 10 + p.x, q.y * 10 + q.x, 1 - turn, p.hp, q.hp, Number(end.pieces[turn].guard)].join(','));
      }
    }
  }
  return { kill, next: [...next].sort() };
}
for (let a = 0; a < TYPES.length; a++) for (let b = a + 1; b < TYPES.length; b++) {
  const solution = solve(profile, TYPES[a], TYPES[b]);
  for (let n = 0; n < 32; n++) {
    const pa = random(100); let pb = random(99); if (pb >= pa) pb++;
    const turn = random(2), ha = 1 + random(profile.units[TYPES[a]].hp), hb = 1 + random(profile.units[TYPES[b]].hp);
    const guard = TYPES[turn ? a : b] === 'shield' && (turn ? ha : hb) < 4 ? random(2) : 0;
    assert.deepEqual(solution.inspect(pa, pb, turn, ha, hb, guard), actual(TYPES[a], TYPES[b], pa, pb, turn, ha, hb, guard), JSON.stringify({ a: TYPES[a], b: TYPES[b], pa, pb, turn, ha, hb, guard }));
    checked++;
  }
}
console.log('Verified complete legal successor sets against live engine:', checked, 'states, profile', profile.id);
