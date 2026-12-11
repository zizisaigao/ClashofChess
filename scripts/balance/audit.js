'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { solve, TYPES, distance } = require('./duel-solver');
const profiles = require('./profiles');
const key = process.argv[2] || 'baseline';
if (!profiles[key]) throw new Error('Unknown profile');
const skills = process.argv[3] !== '--no-skills';
const profile = profiles[key], output = { profile, skills, method: 'Exact retrograde elimination subgame, full 10x10 board, no deployment/base attacks', pairs: [] };
const target = path.join(__dirname, '../../docs/balance-' + key + (skills ? '' : '-plain') + '.json');
for (let a = 0; a < TYPES.length; a++) for (let b = a + 1; b < TYPES.length; b++) {
  const begin = Date.now(), solution = solve(profile, TYPES[a], TYPES[b], { skills });
  const all = { a: 0, b: 0, draw: 0 }, byDistance = {}, aligned = { a: 0, b: 0, draw: 0 }, first = { win: 0, loss: 0, draw: 0 };
  for (let pa = 0; pa < 100; pa++) for (let pb = 0; pb < 100; pb++) {
    if (pa === pb) continue;
    const d = distance(pa, pb), line = pa % 10 === pb % 10 || Math.floor(pa / 10) === Math.floor(pb / 10);
    byDistance[d] ||= { a: 0, b: 0, draw: 0 };
    for (let turn = 0; turn < 2; turn++) {
      const result = solution.query(pa, pb, turn), outcome = result.winner === null ? 'draw' : result.winner ? 'b' : 'a';
      all[outcome]++; byDistance[d][outcome]++; if (line) aligned[outcome]++;
      first[result.winner === null ? 'draw' : result.winner === turn ? 'win' : 'loss']++;
    }
  }
  const samples = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => ({ distance: d, aFirst: solution.query(0, d, 0), bFirst: solution.query(0, d, 1) }));
  const record = { a: TYPES[a], b: TYPES[b], states: solution.states, edges: solution.edges, seconds: (Date.now() - begin) / 1000, all, aligned, first, byDistance, samples };
  output.pairs.push(record); fs.writeFileSync(target, JSON.stringify(output, null, 2) + '\n');
  console.log(key, record.a, record.b, JSON.stringify({ all, aligned, seconds: record.seconds }));
}
console.log('Saved', target);
