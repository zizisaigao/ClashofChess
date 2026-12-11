# v0.4.1 平衡实验

日期：2026-12-11。交互报告：[balance.html](balance.html)。

## 范围与方法

双棋子击杀子游戏：完整 10×10 棋盘，无基地、无增援、无其他棋子；两枚棋子可正交移动、攻击、停留、施放技能。胜利条件仅为击杀对手。循环避战视为和局。

每对兵种枚举 100×99 个不同格位置，并交换先行方，共 19,800 个满血起始状态。五种兵的十组异种组合共 198,000 个起始状态。没有随机对手，也没有限制搜索深度。

`duel-solver.js` 对完整状态图做反向胜负传播。状态包含双方位置、血量、行动方、壁垒。为每个落点保留最短移动路线：多走格不增加攻击伤害，行动后也不保留剩余行动力，故同落点绕路被最短路支配。直接击杀的状态首先判胜；存在对方必败后继则判胜；全部后继对对方必胜则判败；其余是和局。每个攻击后接回合结束，与单枚棋子的行动规则一致。

胜负百分比是均匀起始状态的覆盖比例，不是实战胜率。远处位置、斜向位置与边角都在模型内，报告可按距离和是否同一直线查看。

## 文件

- `scripts/balance/profiles.js`：旧版与六套候选参数；`focusedBlast` 保留为历史 v0.4，`shortBow` 为当前 v0.4.1（弓箭手射程 3、狙击射程 5）。
- `scripts/balance/fixtures/engine-v0.3.cjs`：冻结的旧版引擎，只供比较与复现，不参与游戏运行。
- `docs/balance-*.json`：每组胜负和局数量、距离分层、直线子集、先手统计与直线样例。`seconds` 是运行耗时，不参与结论。
- `scripts/balance/verify.js`：固定种子 20261211，旧、新版各 320 个状态，对比求解器与实际引擎的完整合法后继集合。包含技能、残血与壁垒到期。
- `scripts/balance/scenarios.js`：调用实际引擎，计算单步致命距离、双弓集火壁垒、爆炎三目标、空路最早攻城。

## 复现

只需 Node.js 20+，无第三方依赖。运行时间依机器不同；没有外部网络调用。

```sh
node scripts/balance/audit.js baseline
node scripts/balance/audit.js candidate
node scripts/balance/audit.js slowInfantry
node scripts/balance/audit.js spearInfantry
node scripts/balance/audit.js fastInfantry
node scripts/balance/audit.js lightCavalry
node scripts/balance/audit.js focusedBlast
node scripts/balance/audit.js baseline --no-skills
node scripts/balance/audit.js focusedBlast --no-skills
node scripts/balance/audit.js shortBow
node scripts/balance/audit.js shortBow --no-skills
node scripts/balance/verify.js baseline
node scripts/balance/verify.js shortBow
node scripts/balance/scenarios.js
node scripts/balance/report.js
node scripts/build-docs.js
node scripts/build.js
node --test tests/*.test.js
```

## 结论与仍需验证的部分

旧骑士的 3 血让弓箭手与法师无法一次击杀它；在双棋子模型里它可从所有满血起始状态强制击杀弓箭手、法师与盾牌。旧士兵的射程 2、突刺 +2 能在直线相隔 4 格处击杀旧骑士，不能只根据血量和行动力判断它严格更弱。

直接给士兵加到 3 血、保持行动 3，会让它对多个对手形成近乎全面的优势。因此 v0.4 保留士兵数值，骑士降到 2 血但保留速度；弓箭手射程 4、狙击射程 6 且伤害 +1；盾牌减伤 1；爆炎中心 2、相邻 1。它是一版有模型依据的试玩修订，不是平衡性证明。

v0.4.1 按本轮设定，将弓箭手普通射程从 4 改为 3、狙击射程从 6 改为 5；狙击伤害 +1、技能消耗 1 血，以及其他兵种数值不变。当前配置重新生成完整对决数据与技能禁用对照；历史 v0.4 数据保留，便于比较。

仍需真人验证：混编、连续出兵、基地防守、行动顺序、视线遮挡、先手优势、纯兵种刷兵策略和长局僵持。法师的多目标收益与骑士的攻城速度不能由单挑比例代表。不要把和局率高误读为完整游戏中一定僵持，也不要把更接近 50% 当作唯一优化目标。
