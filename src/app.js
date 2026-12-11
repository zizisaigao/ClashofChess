(function () {
  'use strict';
  const E = window.ClashEngine, P = window.ClashPieces, $ = id => document.getElementById(id);
  const STORAGE = 'clashofchess-local-v1';
  let game = E.createGame(), history = [], draft = null, deploying = null, inspected = null;
  let mode = 'move', flipped = false, handoff = false, focusCell = { x: 0, y: 0 }, toastTimer;
  let settings = { handoff: true, autoflip: false }, storageOK = true;
  function toast(message) {
    $('toast').textContent = message; $('toast').hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4000);
  }
  function resetDraft() { draft = null; deploying = null; inspected = null; mode = 'move'; }
  function save() {
    try { localStorage.setItem(STORAGE, JSON.stringify({ game, settings })); storageOK = true; }
    catch (_) { storageOK = false; }
    $('save-status').textContent = storageOK ? '已在本机自动保存 · 无网络连接' : '浏览器不允许自动保存，请使用导出存档';
  }
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE);
      if (!raw) return;
      const data = JSON.parse(raw); game = E.validateState(data.game);
      if (data.settings) settings = { handoff: data.settings.handoff !== false, autoflip: data.settings.autoflip === true };
      if (data.game.rules !== game.rules) toast('已升级至 v0.4：骑士最多 2 血，弓箭手与技能数值已调整，详情见玩法说明');
      else if (game.ply > 1 || game.pieces.length) toast('已恢复对局，包括本回合的出兵和行动记录');
    } catch (_) { toast('上次存档无法读取，已开启空棋盘；可以手动导入有效存档。'); }
  }
  function commit(action) {
    try {
      const next = E.apply(game, action);
      const changedTurn = next.turn !== game.turn;
      history.push(game); if (history.length > 100) history.shift();
      game = next; resetDraft(); handoff = changedTurn && settings.handoff && !game.outcome;
      if (settings.autoflip) flipped = game.turn === 'red';
      save(); render();
      if (handoff) $('ready').focus({ preventScroll: true });
    } catch (error) { toast(error.message); }
  }
  function complete(kind, target) {
    if (!draft || handoff) return;
    commit({ kind: 'activate', id: draft.id, path: draft.path, skill: draft.skill, finish: { kind, ...(target || {}) } });
  }
  function prepare() { return draft ? E.prepare(game, draft.id, draft.path, draft.skill) : null; }
  function selectPiece(piece) {
    deploying = null; inspected = piece.id; mode = 'move';
    draft = E.canActivate(game, piece.id) ? { id: piece.id, path: [], skill: false } : null;
    render();
  }
  function handleCell(x, y) {
    if (handoff) return;
    focusCell = { x, y };
    if (game.outcome) { const p = E.at(game, x, y); if (p) selectPiece(p); return; }
    if (deploying) {
      if (y !== E.HOME[game.turn]) return toast('新棋子只能放在己方底边的空格');
      commit({ kind: 'deploy', type: deploying, x, y }); return;
    }
    if (draft) {
      const ready = prepare(), p = E.at(ready.state, x, y), info = E.attackInfo(ready, x, y);
      if (info && (mode === 'attack' || p && p.side !== game.turn)) { complete('attack', { x, y }); return; }
      if (p && p.id === draft.id) return;
      if (p && p.side === game.turn) { selectPiece(game.pieces.find(unit => unit.id === p.id)); return; }
      if (mode === 'move') {
        const move = E.moves(ready).find(m => m.x === x && m.y === y);
        if (move) { draft.path.push(...move.path); render(); return; }
      }
      toast(mode === 'attack' ? '这里不是合法攻击目标；检查射程、遮挡和剩余行动力' : '这里不可移动；请选择绿点，或点击红框敌棋攻击'); return;
    }
    const piece = E.at(game, x, y);
    if (piece) selectPiece(piece);
    else toast('先选择一个兵种出兵，或选中一枚己方棋子');
  }
  function renderSupply() {
    $('supply-list').innerHTML = '';
    for (const [type, unit] of Object.entries(E.UNITS)) {
      const button = document.createElement('button');
      button.className = 'supply-unit' + (deploying === type ? ' selected' : '');
      button.disabled = !!game.outcome || handoff || game.turnState.deployedId !== null;
      button.setAttribute('aria-label', `部署${unit.name}，血量${unit.hp}，行动力${unit.ap}，射程${unit.range}，供应无限`);
      button.setAttribute('aria-pressed', String(deploying === type));
      button.innerHTML = `${P.svg(type, unit.hp, game.turn)}<span><strong>${unit.name}</strong><small>血 ${unit.hp} · 行动 ${unit.ap} · 射程 ${unit.range}</small></span><span class="infinity" aria-hidden="true">∞</span>`;
      button.addEventListener('click', () => { const prior = deploying; resetDraft(); deploying = prior === type ? null : type; render(); });
      $('supply-list').append(button);
    }
  }
  function baseStrip(id, side) {
    const el = $(id); el.className = `base-strip ${side}`;
    el.innerHTML = `<span class="base-name">${E.label(side)}基地 <span class="tag">第 ${E.HOME[side] + 1} 行</span></span><span class="hearts" aria-hidden="true">${Array.from({ length: 10 }, (_, i) => `<i class="heart ${i >= game.bases[side] ? 'lost' : ''}"></i>`).join('')}</span><span class="base-number">${game.bases[side]} / 10</span>`;
    el.setAttribute('aria-label', `${E.label(side)}基地，剩余${game.bases[side]}血`);
  }
  function renderBoard(ready) {
    const board = $('board'), hadFocus = board.contains(document.activeElement), state = ready ? ready.state : game;
    const moveMap = new Map((ready ? E.moves(ready) : []).map(m => [`${m.x},${m.y}`, m]));
    const targetMap = new Map((ready ? E.targets(ready) : []).map(t => [`${t.x},${t.y}`, t]));
    const route = new Map((draft ? draft.path : []).map((p, i) => [`${p.x},${p.y}`, i + 1]));
    const fragment = document.createDocumentFragment();
    for (let row = 0; row < 10; row++) for (let col = 0; col < 10; col++) {
      const x = flipped ? 9 - col : col, y = flipped ? row : 9 - row, key = `${x},${y}`;
      const piece = E.at(state, x, y), target = targetMap.get(key);
      const cell = document.createElement('button');
      cell.className = 'cell' + ((x + y) % 2 ? ' dark' : '') + (y === 0 ? ' blue-home' : y === 9 ? ' red-home' : '') + (!piece ? ' empty' : '');
      cell.dataset.x = String(x); cell.dataset.y = String(y); cell.dataset.cell = key;
      cell.tabIndex = focusCell.x === x && focusCell.y === y ? 0 : -1;
      cell.setAttribute('role', 'gridcell');
      let label = E.coord(x, y) + (piece ? `，${E.label(piece.side)}${E.UNITS[piece.type].name}，${piece.hp}血${piece.guard ? '，壁垒保护中' : ''}` : '，空格');
      let activity = '';
      if (piece && piece.side === game.turn && !game.outcome) {
        activity = piece.id === game.turnState.deployedId ? '新兵' : E.canActivate(game, piece.id) ? '可动' : '已动';
        label += `，${activity}${activity === '新兵' ? '，己方下回合可行动' : ''}`;
        cell.classList.add(activity === '可动' ? 'unit-ready' : 'unit-spent');
      }
      if (!handoff && !game.outcome) {
        if (deploying && y === E.HOME[game.turn] && !piece) { cell.classList.add('deployable'); label += '，可部署'; }
        if (ready && piece && piece.id === ready.piece.id) cell.classList.add('selected');
        if (ready && mode === 'move' && moveMap.has(key)) { cell.classList.add('moveable'); label += `，可移动${moveMap.get(key).path.length}格`; }
        if (target && (mode === 'attack' || piece)) { cell.classList.add('targetable'); label += `，可攻击，共${target.total}伤害`; }
      }
      if (route.has(key)) cell.classList.add('route');
      cell.setAttribute('aria-label', label); cell.title = label;
      cell.innerHTML = `<span class="cell-coordinate" aria-hidden="true">${E.coord(x, y)}</span>${piece ? P.svg(piece.type, piece.hp, piece.side) : ''}${route.has(key) ? `<span class="route-step" aria-hidden="true">${route.get(key)}</span>` : ''}${piece && piece.guard ? '<span class="ward-badge">护</span>' : ''}${activity ? `<span class="activity-badge" aria-hidden="true">${activity}</span>` : ''}`;
      cell.addEventListener('click', () => handleCell(x, y));
      cell.addEventListener('mouseenter', () => {
        if (handoff) return;
        if (target && (mode === 'attack' || piece)) {
          $('hover-preview').textContent = `${target.blast ? '爆炎' : '攻击'} ${E.coord(x, y)}：${target.victims.length} 个目标，共 ${target.total} 伤害${target.victims.some(v => v.blocked) ? '（已计入壁垒减伤）' : ''}`;
          if (target.blast) board.querySelectorAll('.cell').forEach(c => { if (Math.abs(Number(c.dataset.x) - x) + Math.abs(Number(c.dataset.y) - y) <= 1) c.classList.add('blast-preview'); });
        } else if (moveMap.has(key)) $('hover-preview').textContent = `移动至 ${E.coord(x, y)}，再消耗 ${moveMap.get(key).path.length} 点行动力`;
        else $('hover-preview').textContent = label;
      });
      cell.addEventListener('mouseleave', () => board.querySelectorAll('.blast-preview').forEach(c => c.classList.remove('blast-preview')));
      fragment.append(cell);
    }
    board.replaceChildren(fragment);
    board.setAttribute('aria-disabled', String(handoff));
    if (hadFocus && !handoff) board.querySelector(`[data-cell="${focusCell.x},${focusCell.y}"]`).focus({ preventScroll: true });
  }
  function renderInspector(ready) {
    const piece = ready ? ready.piece : game.pieces.find(p => p.id === inspected);
    $('active-controls').hidden = !ready || handoff || !!game.outcome;
    $('preview-badge').hidden = !ready;
    if (!piece) {
      $('piece-details').innerHTML = `<div class="empty-inspector"><div class="empty-symbol" aria-hidden="true">↗</div>${deploying ? `正在部署${E.UNITS[deploying].name}。点击${E.label(game.turn)}底边任意空格。` : '点击棋盘上的己方棋子，规划移动与攻击。也可以在出兵区选择新棋子。'}<br><br>白色隔间＝剩余血量<br>黑色隔间＝已损失血量</div>`; return;
    }
    const unit = E.UNITS[piece.type], range = ready && ready.skill && piece.type === 'archer' ? 6 : unit.range;
    $('piece-details').innerHTML = `<div class="piece-summary">${P.svg(piece.type, piece.hp, piece.side)}<div><strong>${unit.name}</strong><p>${E.label(piece.side)} · ${E.coord(piece.x, piece.y)}${piece.guard ? ' · 壁垒生效中' : ''}</p></div></div><div class="piece-stats"><span><b>${piece.hp}<small>/${unit.hp}</small></b>剩余血量</span><span><b>${ready ? ready.remaining : unit.ap}</b>${ready ? '剩余行动力' : '行动力'}</span><span><b>${range}</b>射程</span></div>${!ready ? `<p class="hint">${unit.skill}：${unit.description}</p>` : ''}`;
    if (!ready) {
      if (piece.side === game.turn && !game.outcome) $('piece-details').innerHTML += `<p class="activity-note">${piece.id === game.turnState.deployedId ? '这是本回合的新兵，己方下回合才能行动。' : '这枚棋子本回合已经行动，己方下回合恢复行动力。'}请选择其他可动棋子，或结束回合。</p>`;
      return;
    }
    const original = game.pieces.find(p => p.id === piece.id);
    $('skill').textContent = `${ready.skill ? '✓ ' : ''}${unit.skill} · 消耗 1 血`;
    $('skill').setAttribute('aria-pressed', String(ready.skill));
    $('skill').disabled = original.hp < 2 || draft.path.length > 0;
    $('skill-help').textContent = unit.description + (draft.path.length ? '（已开始移动；重走路线后可切换技能。）' : original.hp < 2 ? '（剩余 1 血，无法使用。）' : '');
    $('move-mode').setAttribute('aria-pressed', String(mode === 'move'));
    $('attack-mode').setAttribute('aria-pressed', String(mode === 'attack'));
    $('attack-mode').textContent = ready.skill && piece.type === 'mage' ? '选择爆炎中心' : '选择攻击';
    $('attack-mode').disabled = !E.targets(ready).length;
    $('siege').disabled = !E.canSiege(ready);
    $('siege').textContent = E.canSiege(ready) ? `攻城 · 对基地造成 ${ready.remaining} 伤害` : '站上敌方底边后可攻城';
    $('finish').textContent = ready.skill && piece.type === 'shield' ? '完成移动并立起壁垒' : '结束本次行动';
    $('rewind').disabled = draft.path.length === 0;
  }
  function renderLog() {
    $('log').replaceChildren();
    if (!game.log.length) { const p = document.createElement('p'); p.className = 'no-log'; p.textContent = '第一枚棋子，将从底边出发。'; $('log').append(p); }
    game.log.slice(-16).reverse().forEach(event => {
      const li = document.createElement('li'), tag = document.createElement('span'); tag.className = event.side;
      tag.textContent = `回合 ${event.ply} · ${E.label(event.side)}`; li.append(tag, document.createTextNode(event.text)); $('log').append(li);
    });
    $('piece-count').textContent = `场上 ${game.pieces.length} 枚`;
  }
  function render() {
    const ready = prepare();
    const readyCount = game.pieces.filter(p => E.canActivate(game, p.id)).length;
    const deployed = game.turnState.deployedId !== null;
    document.body.dataset.turn = game.turn;
    $('turn-banner').className = `turn-banner ${game.turn}`;
    $('turn-label').textContent = game.outcome ? '对局结束' : `${E.label(game.turn)}回合`;
    $('round-label').textContent = `第 ${Math.ceil(game.ply / 2)} 轮 · 回合 ${game.ply}`;
    $('turn-progress').textContent = game.outcome ? '对局已结束' : `本回合出兵 ${deployed ? 1 : 0}/1 · 还有 ${readyCount} 枚棋子可行动`;
    $('supply-status').textContent = deployed ? '本回合已出兵；下回合恢复名额。' : '本回合还可出兵 1 枚。也可以不出兵。';
    $('pass').textContent = '结束回合';
    $('handoff').hidden = !handoff;
    $('handoff-title').textContent = `${E.label(game.turn)}回合`;
    $('handoff-title').style.color = game.turn === 'blue' ? 'var(--blue)' : 'var(--red)';
    $('ready').textContent = `开始${E.label(game.turn)}回合`;
    $('undo').disabled = !history.length;
    $('pass').disabled = !!game.outcome || handoff;
    $('result').hidden = !game.outcome;
    if (game.outcome) $('result').textContent = game.outcome.winner ? `${E.label(game.outcome.winner)}获胜！对方基地已归零。` : '和棋 · 同一局面已出现三次。';
    baseStrip('base-top', flipped ? 'blue' : 'red'); baseStrip('base-bottom', flipped ? 'red' : 'blue');
    renderSupply(); renderBoard(ready); renderInspector(ready); renderLog();
    $('instruction').textContent = game.outcome ? '本局已结束。可以悔棋、查看棋子，或开始新对局。' : handoff ? `等待${E.label(game.turn)}开始回合。` : deploying ? `部署${E.UNITS[deploying].name}：点击${E.label(game.turn)}底边绿色边框内的空格，新兵下回合可动。` : ready ? `${ready.skill ? '技能' : '普通'}行动预演 · 已移动 ${draft.path.length} 格 · 剩余 ${ready.remaining} 行动力。${mode === 'attack' ? '点击红框目标确认攻击。' : '点绿点移动，点红框敌棋攻击，或结束本次行动。'}` : `轮到${E.label(game.turn)}：${deployed ? '已出兵' : '还可出兵 1 枚'}，${readyCount ? `还有 ${readyCount} 枚棋子可行动` : '没有尚可行动的棋子'}。操作完成后点击“结束回合”。`;
    $('hover-preview').textContent = ready ? '攻击前可以检查伤害；移动路线尚未提交。' : '白色血格保留生命，黑色血格表示受伤。';
  }
  $('ready').addEventListener('click', () => { handoff = false; render(); });
  $('flip').addEventListener('click', () => { flipped = !flipped; render(); });
  $('skill').addEventListener('click', () => { if (draft && !draft.path.length) { draft.skill = !draft.skill; mode = 'move'; render(); } });
  $('move-mode').addEventListener('click', () => { mode = 'move'; render(); });
  $('attack-mode').addEventListener('click', () => { mode = 'attack'; render(); });
  $('finish').addEventListener('click', () => complete('stop'));
  $('siege').addEventListener('click', () => complete('siege'));
  $('rewind').addEventListener('click', () => { if (draft) { draft.path = []; render(); } });
  $('cancel').addEventListener('click', () => { resetDraft(); render(); });
  $('pass').addEventListener('click', () => {
    if (handoff || game.outcome) return;
    if (draft && (draft.path.length || draft.skill) && !confirm('当前移动或技能还没有确认，结束回合会取消这次预演。确定结束？')) return;
    commit({ kind: 'endTurn' });
  });
  $('undo').addEventListener('click', () => { if (!history.length) return; game = history.pop(); resetDraft(); handoff = false; if (settings.autoflip) flipped = game.turn === 'red'; save(); render(); toast('已撤回上一步操作'); });
  $('handoff-option').addEventListener('change', event => { settings.handoff = event.target.checked; if (!settings.handoff) handoff = false; save(); render(); });
  $('autoflip-option').addEventListener('change', event => { settings.autoflip = event.target.checked; if (settings.autoflip) flipped = game.turn === 'red'; save(); render(); });
  $('rules-open').addEventListener('click', () => $('rules-dialog').showModal());
  $('new-game').addEventListener('click', () => $('new-dialog').showModal());
  $('confirm-new').addEventListener('click', () => {
    const selected = $('first-player').value, first = selected === 'random' ? Math.random() < 0.5 ? 'blue' : 'red' : selected;
    history.push(game); if (history.length > 100) history.shift(); game = E.createGame(first); resetDraft(); handoff = false;
    if (settings.autoflip) flipped = first === 'red'; $('new-dialog').close(); save(); render();
  });
  $('export-save').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ application: 'ClashofChess', version: 1, game }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = `ClashofChess-turn-${game.ply}.json`;
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); toast('已导出已确认的对局；当前预演不会写入存档');
  });
  $('import-save').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', async event => {
    const file = event.target.files[0]; if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('存档超过 2 MB，无法导入');
      const data = JSON.parse(await file.text());
      if (data.application !== 'ClashofChess' || data.version !== 1) throw new Error('这不是兼容的破阵存档');
      const imported = E.validateState(data.game);
      if ((game.ply > 1 || game.pieces.length) && !confirm('导入存档并替换当前棋盘？可以用悔棋撤回这次导入。')) return;
      history.push(game); if (history.length > 100) history.shift(); game = imported; resetDraft(); handoff = false;
      if (settings.autoflip) flipped = game.turn === 'red'; save(); render(); toast('存档已导入');
    } catch (error) { toast(`导入失败：${error.message}`); }
    finally { event.target.value = ''; }
  });
  $('board').addEventListener('keydown', event => {
    const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    if (!directions[event.key] || handoff) return;
    event.preventDefault(); const [dx, dy] = directions[event.key], factor = flipped ? -1 : 1;
    focusCell.x = Math.max(0, Math.min(9, focusCell.x + dx * factor)); focusCell.y = Math.max(0, Math.min(9, focusCell.y + dy * factor));
    $('board').querySelectorAll('.cell').forEach(c => { c.tabIndex = Number(c.dataset.x) === focusCell.x && Number(c.dataset.y) === focusCell.y ? 0 : -1; });
    $('board').querySelector(`[data-cell="${focusCell.x},${focusCell.y}"]`).focus({ preventScroll: true });
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !$('rules-dialog').open && !$('new-dialog').open) { resetDraft(); render(); } });
  $('rules-units').innerHTML = `<table><thead><tr><th>兵种</th><th>血 / 行动 / 射程</th><th>技能（−1 血）</th></tr></thead><tbody>${Object.entries(E.UNITS).map(([, u]) => `<tr><td>${u.name}</td><td>${u.hp} / ${u.ap} / ${u.range}</td><td><strong>${u.skill}</strong>：${u.description}</td></tr>`).join('')}</tbody></table>`;
  load(); $('handoff-option').checked = settings.handoff; $('autoflip-option').checked = settings.autoflip;
  if (settings.autoflip) flipped = game.turn === 'red'; render(); save();
})();
