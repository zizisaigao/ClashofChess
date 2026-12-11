'use strict';
const fs = require('node:fs'), path = require('node:path');
const E = require('../src/engine'), P = require('../src/pieces');
const root = path.resolve(__dirname, '..');
const roles = { shield: '守线 · 掩护', soldier: '长枪 · 破盾', knight: '转线 · 突破', archer: '远射 · 牵制', mage: '群伤 · 反扎堆' };
const units = Object.entries(E.UNITS).map(([id, u]) => ({ id, name: u.name, hp: u.hp, ap: u.ap, range: u.range, role: roles[id] }));
const text = (x, y, value, size = 18, anchor = 'start') => `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" fill="#20332e">${value}</text>`;
let svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="900" viewBox="0 0 1400 900" role="img" aria-label="v0.4.1 棋子血格：盾牌4格，其余各2格" style="font-family:Microsoft YaHei,system-ui,sans-serif"><rect width="1400" height="900" fill="#f7f5ef"/>';
svg += text(44, 55, '破阵 · 棋子与血格 / v0.4.1', 30) + text(44, 92, '每个封闭隔间代表 1 血。掉 1 血，涂黑 1 间；全部涂黑即阵亡。', 19);
units.forEach((u, i) => {
  const cx = 145 + i * 275;
  svg += text(cx, 153, u.name, 25, 'middle') + text(cx, 186, `${u.hp} 血 · 行动 ${u.ap} · 射程 ${u.range}`, 17, 'middle');
  for (let lost = 0; lost <= u.hp; lost++) {
    const top = 218 + lost * 122;
    const token = P.svg(u.id, u.hp - lost, 'blue').replace('<svg ', `<svg x="${cx - 73}" y="${top}" width="86" height="100" `);
    svg += token + text(cx + 20, top + 58, lost === u.hp ? '阵亡' : `余 ${u.hp - lost} 血`, 18);
  }
});
svg += text(44, 864, '图案与对战程序共用同一份数据；骑士已由 3 格调整为 2 格。', 18) + '</svg>';
fs.writeFileSync(path.join(root, 'docs/pieces.svg'), svg + '\n');
const rulesPath = path.join(root, 'docs/rules.html');
let rules = fs.readFileSync(rulesPath, 'utf8');
rules = rules.replace(/<figure style="margin:24px 0" aria-label="五种棋子图案和连续扣血示例">[\s\S]*?<\/figure>/, `<figure style="margin:24px 0" aria-label="五种棋子图案和连续扣血示例">${svg.replace('width="1400" height="900"', 'style="display:block;width:100%;height:auto;font-family:Microsoft YaHei,system-ui,sans-serif"').replace(' style="font-family:Microsoft YaHei,system-ui,sans-serif"', '')}<figcaption>白格表示剩余血量，黑格表示已掉血；封闭隔间数与血量一致。</figcaption></figure>`);
rules = rules.replace(/^const UNITS=.*;$/m, 'const UNITS=' + JSON.stringify(units) + ';');
rules = rules.replace(/^const ART=.*;$/m, 'const ART=' + JSON.stringify(Object.fromEntries(Object.entries(P.ART).map(([id, a]) => [id, { ...a, decor: '' }]))) + ';');
fs.writeFileSync(rulesPath, rules);
console.log('Rebuilt rulebook art and interactive unit data from the live engine.');
