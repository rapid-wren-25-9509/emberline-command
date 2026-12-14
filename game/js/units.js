'use strict';
/* EMBERLINE COMMAND — unit creation and per-unit state.
   A unit is a plain object; systems (combat, ai, render) read and mutate it. */

let unitSeq = 0;

function makeUnit(cls, side, x, y, name, level) {
  const base = CLASSES[cls];
  const lvl = level || 1;
  const hpBonus = (lvl - 1) * 3;
  return {
    id: ++unitSeq,
    cls, side, x, y,
    name,
    title: side === 'player' ? base.name : ENEMY_TITLES[cls],
    level: lvl,
    maxHp: base.hp + hpBonus,
    hp: base.hp + hpBonus,
    atk: base.atk + (lvl - 1),
    def: base.def,
    movePts: base.move,
    speed: base.speed,
    alive: true,
    /* per-turn state */
    acted: false,
    moved: false,
    /* status effects (turns remaining) */
    rooted: 0,      /* cannot move */
    burning: 0,     /* takes fire damage at turn start */
    shielded: 0,    /* +def, guards allies */
    taunting: 0,    /* nearby enemies must target this unit */
    smoked: 0,      /* evade bonus */
    cooldowns: { [CLASS_ABILITIES[cls][0]]: 0, [CLASS_ABILITIES[cls][1]]: 0 },
    /* render state */
    px: x, py: y,           /* pixel-space grid position for animation */
    facing: side === 'player' ? 1 : -1,
    flash: 0,               /* hit flash timer */
    lunge: 0,               /* attack lunge timer */
    lungeDir: { x: 0, y: 0 },
    bobSeed: Math.random() * 10,
    /* battle record for results screen */
    dealt: 0, taken: 0, kills: 0,
  };
}

function unitAt(units, x, y) {
  return units.find(u => u.alive && u.x === x && u.y === y) || null;
}

function livingUnits(units, side) {
  return units.filter(u => u.alive && (!side || u.side === side));
}

/* Effective defence including terrain, shield wall and guarding warden. */
function effectiveDef(G, unit) {
  let def = unit.def;
  const t = tileAt(G.grid, unit.x, unit.y);
  if (t) def += TERRAIN[t.terrain].def;
  if (unit.shielded > 0) def += 6;
  /* a shielded allied warden adjacent guards this unit */
  const guard = G.units.find(u => u.alive && u !== unit && u.side === unit.side &&
    u.cls === 'warden' && u.shielded > 0 && manhattan(u.x, u.y, unit.x, unit.y) === 1);
  if (guard) def += 4;
  return def;
}

function heightOf(G, unit) {
  const t = tileAt(G.grid, unit.x, unit.y);
  return t ? TERRAIN[t.terrain].height : 0;
}

/* Flanking: an ally of the attacker stands adjacent to the defender on a
   different side than the attacker. Returns true/false. */
function isFlanking(G, attacker, defender) {
  return G.units.some(u => u.alive && u !== attacker && u.side === attacker.side &&
    manhattan(u.x, u.y, defender.x, defender.y) === 1 &&
    !(u.x === attacker.x && u.y === attacker.y));
}

function resetTurnFlags(unit) {
  unit.acted = false;
  unit.moved = false;
}

/* Tick cooldowns/status at the start of a unit's own activation.
   Returns events (burn damage) for the caller to present. */
function tickUnitStart(G, unit) {
  const events = [];
  for (const k of Object.keys(unit.cooldowns)) {
    if (unit.cooldowns[k] > 0) unit.cooldowns[k]--;
  }
  if (unit.burning > 0) {
    unit.burning--;
    const dmg = 4;
    unit.hp -= dmg;
    unit.taken += dmg;
    events.push({ type: 'burn', unit, amount: dmg });
    if (unit.hp <= 0 && unit.alive) events.push({ type: 'death', unit, cause: 'burning' });
  }
  return events;
}

function tickUnitEnd(unit) {
  if (unit.rooted > 0) unit.rooted--;
  if (unit.shielded > 0) unit.shielded--;
  if (unit.taunting > 0) unit.taunting--;
  if (unit.smoked > 0) unit.smoked--;
}
