/* Pure game rules. Shared by the offline browser UI and Node's built-in tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClashEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SIZE = 10;
  const HOME = Object.freeze({ blue: 0, red: 9 });
  const UNITS = Object.freeze({
    shield: Object.freeze({ name: '盾牌', hp: 4, ap: 2, range: 1, skill: '壁垒', description: '可移动，不攻击；保护自己和相邻友军，减伤 1，持续到己方下回合开始。' }),
    soldier: Object.freeze({ name: '士兵', hp: 2, ap: 3, range: 2, skill: '突刺', description: '射程 2，本次攻击伤害等于剩余行动力 +2。' }),
    knight: Object.freeze({ name: '骑士', hp: 2, ap: 4, range: 1, skill: '疾驰', description: '本次最多移动 6 格，不能攻击棋子或基地。' }),
    archer: Object.freeze({ name: '弓箭手', hp: 2, ap: 2, range: 3, skill: '狙击', description: '本次射程提高到 5，伤害为剩余行动力 +1。' }),
    mage: Object.freeze({ name: '法师', hp: 2, ap: 2, range: 2, skill: '爆炎', description: '中心敌棋受 2 伤害，上下左右相邻敌棋各受 1 伤害，不误伤友军。' })
  });
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const other = side => side === 'blue' ? 'red' : 'blue';
  const label = side => side === 'blue' ? '蓝方' : '红方';
  const clone = value => JSON.parse(JSON.stringify(value));
  const inside = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < SIZE && y >= 0 && y < SIZE;
  const coord = (x, y) => `${String.fromCharCode(65 + x)}${y + 1}`;
  const at = (state, x, y) => state.pieces.find(p => p.x === x && p.y === y);
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const freshTurn = () => ({ deployedId: null, actedIds: [] });
  function canActivate(state, id) {
    const piece = state.pieces.find(p => p.id === id);
    return !state.outcome && !!piece && piece.side === state.turn &&
      id !== state.turnState.deployedId && !state.turnState.actedIds.includes(id);
  }
  function positionKey(state) {
    const pieces = state.pieces.map(p => [p.side, p.type, p.x, p.y, p.hp, !!p.guard]);
    pieces.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    return JSON.stringify([state.turn, state.bases.blue, state.bases.red, pieces]);
  }
  function createGame(first = 'blue') {
    assert(first === 'blue' || first === 'red', '先手必须是红方或蓝方');
    const state = { version: 3, rules: 'v0.4.1', turn: first, ply: 1, nextId: 1, turnState: freshTurn(), bases: { blue: 10, red: 10 }, pieces: [], outcome: null, log: [], repetitions: {} };
    state.repetitions[positionKey(state)] = 1;
    return state;
  }
  function prepare(state, id, path = [], skill = false) {
    assert(!state.outcome, '对局已经结束');
    const before = state.pieces.find(p => p.id === id);
    assert(before && before.side === state.turn, '请选择当前行动方的棋子');
    assert(id !== state.turnState.deployedId, '新兵本回合不能行动，请等到己方下回合');
    assert(!state.turnState.actedIds.includes(id), '这枚棋子本回合已经行动过');
    assert(Array.isArray(path), '移动路线无效');
    assert(typeof skill === 'boolean', '技能模式无效');
    assert(!skill || before.hp >= 2, '至少有 2 血才能使用技能');
    const unit = UNITS[before.type];
    const budget = skill && before.type === 'knight' ? 6 : unit.ap;
    assert(path.length <= budget, '移动超出行动力');
    let { x, y } = before;
    for (const step of path) {
      assert(step && inside(step.x, step.y), '移动越出棋盘');
      assert(Math.abs(step.x - x) + Math.abs(step.y - y) === 1, '每一步只能上下左右移动一格');
      assert(!state.pieces.some(p => p.id !== id && p.x === step.x && p.y === step.y), '不能穿过或停在其他棋子上');
      x = step.x; y = step.y;
    }
    const preview = clone(state);
    const piece = preview.pieces.find(p => p.id === id);
    piece.x = x; piece.y = y;
    if (skill) piece.hp -= 1;
    return { state: preview, piece, remaining: budget - path.length, budget, skill, path: clone(path), origin: { x: before.x, y: before.y } };
  }
  function moves(prepared) {
    const { state, piece, remaining } = prepared;
    const queue = [{ x: piece.x, y: piece.y, path: [] }];
    const seen = new Set([`${piece.x},${piece.y}`]);
    const result = [];
    for (let index = 0; index < queue.length; index++) {
      const current = queue[index];
      if (current.path.length >= remaining) continue;
      for (const [dx, dy] of DIRS) {
        const x = current.x + dx, y = current.y + dy, key = `${x},${y}`;
        if (!inside(x, y) || seen.has(key) || state.pieces.some(p => p.id !== piece.id && p.x === x && p.y === y)) continue;
        seen.add(key);
        const next = { x, y, path: [...current.path, { x, y }] };
        result.push(next); queue.push(next);
      }
    }
    return result;
  }
  function visible(state, piece, x, y, range) {
    if (!inside(x, y) || (piece.x !== x && piece.y !== y)) return false;
    const distance = Math.abs(x - piece.x) + Math.abs(y - piece.y);
    if (!distance || distance > range) return false;
    const dx = Math.sign(x - piece.x), dy = Math.sign(y - piece.y);
    for (let n = 1; n < distance; n++) if (at(state, piece.x + n * dx, piece.y + n * dy)) return false;
    return true;
  }
  function protectedByShield(state, victim) {
    return state.pieces.some(p => p.side === victim.side && p.type === 'shield' && p.guard && Math.abs(p.x - victim.x) + Math.abs(p.y - victim.y) <= 1);
  }
  function attackInfo(prepared, x, y) {
    const { state, piece, remaining, skill } = prepared;
    if (remaining < 1 || (skill && ['shield', 'knight'].includes(piece.type))) return null;
    const range = skill && piece.type === 'archer' ? 5 : UNITS[piece.type].range;
    if (!visible(state, piece, x, y, range)) return null;
    const target = at(state, x, y);
    const blast = skill && piece.type === 'mage';
    if (blast ? target && target.side === piece.side : !target || target.side === piece.side) return null;
    const raw = blast ? 2 : remaining + (skill && piece.type === 'soldier' ? 2 : skill && piece.type === 'archer' ? 1 : 0);
    const victims = state.pieces.filter(p => p.side !== piece.side && (blast ? Math.abs(p.x - x) + Math.abs(p.y - y) <= 1 : p.x === x && p.y === y)).map(p => {
      const blocked = protectedByShield(state, p) ? 1 : 0;
      const hit = blast && (p.x !== x || p.y !== y) ? 1 : raw;
      const damage = Math.max(0, hit - blocked);
      return { id: p.id, x: p.x, y: p.y, raw: hit, damage, hpAfter: Math.max(0, p.hp - damage), blocked };
    });
    return { x, y, raw, blast, victims, total: victims.reduce((sum, v) => sum + v.damage, 0) };
  }
  function targets(prepared) {
    const result = [];
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const info = attackInfo(prepared, x, y);
      if (info) result.push(info);
    }
    return result;
  }
  const canSiege = prepared => !prepared.skill && prepared.remaining > 0 && prepared.piece.y === HOME[other(prepared.piece.side)];
  function recordAction(state, description) {
    state.log.push({ ply: state.ply, side: state.turn, text: description });
    state.log = state.log.slice(-120);
    return state;
  }
  function finishTurn(state) {
    recordAction(state, '结束回合');
    state.turn = other(state.turn); state.ply += 1;
    state.turnState = freshTurn();
    for (const p of state.pieces) if (p.side === state.turn) p.guard = false;
    // Repetition is counted only at turn boundaries, when all allowances reset.
    const key = positionKey(state);
    state.repetitions[key] = (state.repetitions[key] || 0) + 1;
    if (state.repetitions[key] >= 3) state.outcome = { winner: null, reason: 'repetition' };
    return state;
  }
  function apply(state, action) {
    assert(!state.outcome, '对局已经结束');
    assert(action && typeof action.kind === 'string', '操作无效');
    if (action.kind === 'deploy') {
      assert(state.turnState.deployedId === null, '本回合已经出兵，最多只能出兵一枚');
      assert(Object.hasOwn(UNITS, action.type), '没有这个兵种');
      const y = HOME[state.turn], x = action.x;
      assert(inside(x, y), '只能部署在己方底边');
      assert(action.y === undefined || action.y === y, '只能部署在己方底边');
      assert(!at(state, x, y), '部署格已被占用');
      const next = clone(state);
      next.turnState.deployedId = next.nextId;
      next.pieces.push({ id: next.nextId++, side: state.turn, type: action.type, x, y, hp: UNITS[action.type].hp, guard: false });
      return recordAction(next, `部署${UNITS[action.type].name}至 ${coord(x, y)}，新兵下回合可行动`);
    }
    if (action.kind === 'endTurn' || action.kind === 'pass') return finishTurn(clone(state));
    assert(action.kind === 'activate', '未知操作');
    const prepared = prepare(state, action.id, action.path || [], action.skill || false);
    const next = prepared.state, p = prepared.piece, finish = action.finish || { kind: 'stop' };
    let description = `${UNITS[p.type].name} ${coord(prepared.origin.x, prepared.origin.y)} → ${coord(p.x, p.y)}`;
    if (prepared.skill) description += `，${UNITS[p.type].skill}（−1 血）`;
    if (finish.kind === 'attack') {
      const info = attackInfo(prepared, finish.x, finish.y);
      assert(info, '目标不在合法射程内，或行动力不足');
      // All victims use the same pre-hit protection snapshot, including when a guard dies.
      for (const victim of info.victims) next.pieces.find(unit => unit.id === victim.id).hp = victim.hpAfter;
      const killed = info.victims.filter(v => v.hpAfter === 0).length;
      next.pieces = next.pieces.filter(unit => unit.hp > 0);
      description += `，${info.blast ? '爆炎中心' : '攻击'} ${coord(finish.x, finish.y)}，共造成 ${info.total} 伤害${killed ? `，击败 ${killed} 枚` : ''}`;
    } else if (finish.kind === 'siege') {
      assert(canSiege(prepared), '攻城必须处于普通模式、站上敌方底边且至少剩 1 行动力');
      const enemy = other(p.side), damage = prepared.remaining;
      next.bases[enemy] = Math.max(0, next.bases[enemy] - damage);
      next.pieces = next.pieces.filter(unit => unit.id !== p.id);
      next.repetitions = {};
      description += `，攻城 ${damage} 伤害，棋子离场`;
      if (next.bases[enemy] === 0) next.outcome = { winner: p.side, reason: 'base' };
    } else {
      assert(finish.kind === 'stop', '未知的行动结算');
      if (prepared.skill && p.type === 'shield') { p.guard = true; description += '，壁垒生效'; }
      else description += '，结束行动';
    }
    next.turnState.actedIds.push(p.id);
    return recordAction(next, description);
  }
  function validateState(input) {
    const legacy = input && input.version === 1 && input.rules === 'v0.2';
    const previous = legacy || input && input.version === 2 && input.rules === 'v0.3';
    const rangeUpdate = input && input.version === 3 && input.rules === 'v0.4';
    assert(input && (previous || rangeUpdate || input.version === 3 && input.rules === 'v0.4.1'), '存档版本不匹配');
    assert(input.turn === 'blue' || input.turn === 'red', '存档行动方无效');
    assert(Number.isSafeInteger(input.ply) && input.ply > 0, '存档回合无效');
    assert(Number.isSafeInteger(input.nextId) && input.nextId > 0, '存档棋子编号无效');
    assert(input.bases && ['blue', 'red'].every(s => Number.isInteger(input.bases[s]) && input.bases[s] >= 0 && input.bases[s] <= 10), '存档基地血量无效');
    assert(Array.isArray(input.pieces) && input.pieces.length <= 100, '存档棋子数量无效');
    const ids = new Set(), cells = new Set();
    const pieces = input.pieces.map(p => {
      assert(p && Object.hasOwn(UNITS, p.type) && ['blue', 'red'].includes(p.side), '存档兵种或阵营无效');
      assert(inside(p.x, p.y), '存档棋子越界');
      assert(Number.isInteger(p.hp) && p.hp > 0 && p.hp <= (previous && p.type === 'knight' ? 3 : UNITS[p.type].hp), '存档棋子血量无效');
      assert(Number.isSafeInteger(p.id) && p.id > 0 && p.id < input.nextId && !ids.has(p.id), '存档棋子编号重复或越界');
      assert(!cells.has(`${p.x},${p.y}`), '存档棋子位置重叠');
      assert(typeof p.guard === 'boolean' && (!p.guard || p.type === 'shield'), '存档壁垒状态无效');
      ids.add(p.id); cells.add(`${p.x},${p.y}`);
      return { id: p.id, side: p.side, type: p.type, x: p.x, y: p.y, hp: Math.min(p.hp, UNITS[p.type].hp), guard: p.guard };
    });
    const turnState = legacy ? freshTurn() : input.turnState;
    assert(turnState && typeof turnState === 'object' && !Array.isArray(turnState), '存档回合行动记录无效');
    assert(turnState.deployedId === null || Number.isSafeInteger(turnState.deployedId) && pieces.some(p => p.id === turnState.deployedId && p.side === input.turn && p.y === HOME[input.turn] && p.hp === UNITS[p.type].hp && !p.guard), '存档出兵记录无效');
    assert(Array.isArray(turnState.actedIds) && turnState.actedIds.length <= 100 && new Set(turnState.actedIds).size === turnState.actedIds.length && turnState.actedIds.every(id => Number.isSafeInteger(id) && id > 0 && id < input.nextId && id !== turnState.deployedId && !pieces.some(p => p.id === id && p.side !== input.turn)), '存档已行动记录无效');
    assert(pieces.every(p => !p.guard || p.side !== input.turn || turnState.actedIds.includes(p.id)), '存档壁垒与行动记录不一致');
    let outcome = null;
    if (input.outcome) {
      const o = input.outcome;
      assert(o && (o.reason === 'base' && ['blue', 'red'].includes(o.winner) && input.bases[other(o.winner)] === 0 || o.reason === 'repetition' && o.winner === null), '存档胜负状态无效');
      outcome = { winner: o.winner, reason: o.reason };
    }
    assert(outcome || input.bases.blue > 0 && input.bases.red > 0, '基地归零的存档缺少胜负结果');
    assert(input.repetitions && typeof input.repetitions === 'object' && !Array.isArray(input.repetitions), '存档重复局面记录无效');
    const entries = Object.entries(input.repetitions);
    assert(entries.length <= 20000 && entries.every(([k, v]) => k.length <= 8000 && k.startsWith('[') && Number.isInteger(v) && v >= 1 && v <= 3), '存档重复局面记录无效');
    const log = (Array.isArray(input.log) ? input.log : []).slice(-120).map(e => {
      assert(e && Number.isSafeInteger(e.ply) && ['blue', 'red'].includes(e.side) && typeof e.text === 'string' && e.text.length <= 500, '存档日志无效');
      return { ply: e.ply, side: e.side, text: e.text };
    });
    const state = { version: 3, rules: 'v0.4.1', turn: input.turn, ply: input.ply, nextId: input.nextId, turnState: { deployedId: turnState.deployedId, actedIds: [...turnState.actedIds] }, bases: { blue: input.bases.blue, red: input.bases.red }, pieces, outcome, log, repetitions: Object.fromEntries(entries) };
    if (previous || rangeUpdate) {
      const midTurn = state.turnState.deployedId !== null || state.turnState.actedIds.length > 0;
      state.repetitions = midTurn ? {} : { [positionKey(state)]: 1 };
      recordAction(state, rangeUpdate ? '存档升级至 v0.4.1：弓箭手射程 3、狙击射程 5，保留本回合出兵与行动记录' : legacy ? '旧存档升级至 v0.4.1：骑士血量上限 2；开始新规则回合，旧棋各可行动一次' : '存档升级至 v0.4.1：骑士血量上限 2，保留本回合出兵与行动记录');
    }
    return state;
  }
  return Object.freeze({ SIZE, HOME, UNITS, other, label, coord, inside, at, createGame, canActivate, prepare, moves, visible, targets, attackInfo, protectedByShield, canSiege, apply, positionKey, validateState });
});
