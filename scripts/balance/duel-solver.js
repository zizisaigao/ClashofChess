/* Exact retrograde solution of a two-piece elimination subgame on the full
 * 10x10 board. No deployment or base attacks. All legal shortest-path moves,
 * attacks, skills and passes are considered; there is no heuristic opponent.
 * Cycles from which neither side can force elimination are draws. */
'use strict';
const N = 100, TYPES = ['shield', 'soldier', 'knight', 'archer', 'mage'];
const x = p => p % 10, y = p => Math.floor(p / 10);
const distance = (a, b) => Math.abs(x(a) - x(b)) + Math.abs(y(a) - y(b));
const neighbours = Array.from({ length: N }, (_, p) => [p % 10 < 9 ? p + 1 : -1, p % 10 > 0 ? p - 1 : -1, p < 90 ? p + 10 : -1, p >= 10 ? p - 10 : -1].filter(n => n >= 0));
// For a lone blocking enemy, precompute every shortest unblocked route length.
const distances = new Uint8Array(N * N * N).fill(255);
for (let from = 0; from < N; from++) for (let block = 0; block < N; block++) {
  if (from === block) continue;
  const offset = (from * N + block) * N, queue = new Uint8Array(N);
  let head = 0, tail = 1; queue[0] = from; distances[offset + from] = 0;
  while (head < tail) {
    const at = queue[head++], d = distances[offset + at] + 1;
    for (const to of neighbours[at]) if (to !== block && distances[offset + to] === 255) { distances[offset + to] = d; queue[tail++] = to; }
  }
}
function visible(from, target, blocker, range) {
  if (from === target || x(from) !== x(target) && y(from) !== y(target) || distance(from, target) > range) return false;
  return blocker === target || !(x(from) === x(blocker) && x(from) === x(target) || y(from) === y(blocker) && y(from) === y(target)) || distance(from, blocker) + distance(blocker, target) !== distance(from, target);
}
function hits(from, enemy, range, blast) {
  if (!blast) return visible(from, enemy, enemy, range);
  return [enemy, ...neighbours[enemy]].some(center => visible(from, center, enemy, range));
}
function blastDamages(from, enemy, range, profile) {
  const values = new Set();
  for (const center of [enemy, ...neighbours[enemy]]) if (visible(from, center, enemy, range)) values.add(center === enemy ? profile.blast : profile.blastSplash ?? profile.blast);
  return [...values];
}
function solve(profile, aType, bType, { skills = true } = {}) {
  const types = [aType, bType], units = types.map(t => profile.units[t]), configs = [], ids = new Map();
  const configKey = (ha, hb, turn, guard) => (((ha * 8 + hb) * 2 + turn) * 2 + guard);
  for (let ha = 1; ha <= units[0].hp; ha++) for (let hb = 1; hb <= units[1].hp; hb++) for (let turn = 0; turn < 2; turn++) {
    for (let guard = 0; guard <= (skills && types[1 - turn] === 'shield' && (turn ? ha : hb) < units[1 - turn].hp ? 1 : 0); guard++) {
      ids.set(configKey(ha, hb, turn, guard), configs.length); configs.push({ ha, hb, turn, guard });
    }
  }
  const size = configs.length * 10000;
  const status = new Int8Array(size); // 1 = mover forces win; -1 = mover forced loss; 0 = draw/unresolved
  const degree = new Uint16Array(size), incoming = new Uint32Array(size), queue = new Uint32Array(size), depth = new Uint16Array(size);
  let tail = 0, edges = 0;
  function successors(c, pa, pb, visit) {
    const { ha, hb, turn, guard } = c, from = turn ? pb : pa, enemy = turn ? pa : pb;
    const type = types[turn], hp = turn ? hb : ha, enemyHP = turn ? ha : hb, unit = units[turn];
    const offset = (from * N + enemy) * N;
    let kill = false;
    for (let skill = 0; skill <= (skills && hp >= 2 ? 1 : 0); skill++) {
      const budget = skill && type === 'knight' ? profile.dash : unit.ap;
      const ownHP = hp - skill;
      const nextGuard = skill && type === 'shield' ? 1 : 0;
      const range = skill && type === 'archer' ? profile.snipeRange : skill && type === 'soldier' ? profile.thrustRange : unit.range;
      const nextID = (to, targetHP) => {
        const ca = turn ? targetHP : ownHP, cb = turn ? ownHP : targetHP;
        return ids.get(configKey(ca, cb, 1 - turn, nextGuard)) * 10000 + (turn ? pa * 100 + to : to * 100 + pb);
      };
      for (let to = 0; to < N; to++) {
        const steps = distances[offset + to]; if (steps > budget) continue;
        visit(nextID(to, enemyHP)); // Move/stand and stop; standing without skill is also pass.
        const remaining = budget - steps;
        if (!remaining || skill && (type === 'shield' || type === 'knight') || !hits(to, enemy, range, skill && type === 'mage')) continue;
        const values = skill && type === 'mage' ? blastDamages(to, enemy, range, profile) : [remaining + (skill && type === 'soldier' ? profile.thrust : skill && type === 'archer' ? profile.snipeBonus || 0 : 0)];
        for (const raw of values) {
          const damage = Math.max(0, raw - (guard ? profile.wall : 0));
          if (damage >= enemyHP) kill = true;
          else if (damage) visit(nextID(to, enemyHP - damage));
        }
      }
    }
    return kill;
  }
  // Duplicate transitions are counted consistently in both degree and reverse
  // adjacency. They do not change the all-successors-win criterion.
  for (let ci = 0; ci < configs.length; ci++) for (let pa = 0; pa < N; pa++) for (let pb = 0; pb < N; pb++) {
    if (pa === pb) continue;
    const id = ci * 10000 + pa * 100 + pb;
    const kill = successors(configs[ci], pa, pb, next => { degree[id]++; incoming[next]++; edges++; });
    if (kill) { status[id] = 1; depth[id] = 1; queue[tail++] = id; }
  }
  const offsets = new Uint32Array(size + 1);
  for (let id = 0; id < size; id++) offsets[id + 1] = offsets[id] + incoming[id];
  const cursor = offsets.slice(0, size), predecessors = new Uint32Array(edges);
  for (let ci = 0; ci < configs.length; ci++) for (let pa = 0; pa < N; pa++) for (let pb = 0; pb < N; pb++) {
    if (pa === pb) continue;
    const id = ci * 10000 + pa * 100 + pb;
    successors(configs[ci], pa, pb, next => { predecessors[cursor[next]++] = id; });
  }
  let head = 0;
  while (head < tail) {
    const child = queue[head++];
    for (let i = offsets[child]; i < offsets[child + 1]; i++) {
      const parent = predecessors[i]; if (status[parent]) continue;
      if (status[child] === -1) { status[parent] = 1; depth[parent] = depth[child] + 1; queue[tail++] = parent; }
      else {
        depth[parent] = Math.max(depth[parent], depth[child] + 1);
        if (--degree[parent] === 0) { status[parent] = -1; queue[tail++] = parent; }
      }
    }
  }
  function query(pa, pb, turn = 0, ha = units[0].hp, hb = units[1].hp, guard = 0) {
    if (pa === pb) throw new Error('Pieces overlap');
    const id = ids.get(configKey(ha, hb, turn, guard)) * 10000 + pa * 100 + pb;
    if (!Number.isFinite(id)) throw new Error('Invalid duel state');
    return { winner: status[id] === 0 ? null : status[id] === 1 ? turn : 1 - turn, plies: status[id] ? depth[id] : null };
  }
  function inspect(pa, pb, turn, ha, hb, guard = 0) {
    const c = configs[ids.get(configKey(ha, hb, turn, guard))], next = new Set();
    const kill = successors(c, pa, pb, id => {
      const config = configs[Math.floor(id / 10000)], cells = id % 10000;
      next.add([Math.floor(cells / 100), cells % 100, config.turn, config.ha, config.hb, config.guard].join(','));
    });
    return { kill, next: [...next].sort() };
  }
  return { query, inspect, states: configs.length * 9900, edges };
}
module.exports = { solve, TYPES, distance, hits, distances, neighbours };
