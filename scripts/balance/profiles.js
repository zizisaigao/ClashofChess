'use strict';
const baseline = {
  id: 'v0.3', wall: 2, blast: 1, thrust: 2, thrustRange: 2, snipeRange: 5, dash: 6,
  units: { shield: { hp: 4, ap: 2, range: 1 }, soldier: { hp: 2, ap: 3, range: 2 }, knight: { hp: 3, ap: 4, range: 1 }, archer: { hp: 2, ap: 2, range: 3 }, mage: { hp: 2, ap: 2, range: 2 } }
};
const candidate = {
  id: 'candidate-A', wall: 1, blast: 2, thrust: 1, thrustRange: 2, snipeRange: 6, dash: 6,
  units: { shield: { hp: 4, ap: 2, range: 1 }, soldier: { hp: 3, ap: 3, range: 1 }, knight: { hp: 2, ap: 4, range: 1 }, archer: { hp: 2, ap: 2, range: 4 }, mage: { hp: 2, ap: 2, range: 2 } }
};
const slowInfantry = structuredClone(candidate);
slowInfantry.id = 'candidate-B'; slowInfantry.units.soldier.ap = 2;
slowInfantry.snipeBonus = 1;
const spearInfantry = structuredClone(slowInfantry);
spearInfantry.id = 'candidate-C'; spearInfantry.units.soldier.range = 2;
const fastInfantry = structuredClone(candidate);
fastInfantry.id = 'candidate-D'; fastInfantry.snipeBonus = 1;
const lightCavalry = structuredClone(fastInfantry);
lightCavalry.id = 'candidate-E'; lightCavalry.units.soldier = { hp: 2, ap: 3, range: 2 }; lightCavalry.thrust = 2;
const focusedBlast = structuredClone(lightCavalry);
focusedBlast.id = 'v0.4'; focusedBlast.blastSplash = 1;
const shortBow = structuredClone(focusedBlast);
shortBow.id = 'v0.4.1'; shortBow.units.archer.range = 3; shortBow.snipeRange = 5;
module.exports = { baseline, candidate, slowInfantry, spearInfantry, fastInfantry, lightCavalry, focusedBlast, shortBow };
