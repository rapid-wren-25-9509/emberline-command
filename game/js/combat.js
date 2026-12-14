'use strict';
/* EMBERLINE COMMAND — combat resolution: damage maths with flanking, height,
   morale and terrain; the twelve abilities; Emberline fire damage.
   Every function returns an events array the caller animates and logs.
   Event: {type:'dmg'|'miss'|'heal'|'death'|'status'|'callout', unit, amount, ...} */

function moraleAtkMul(G, side) {
  const m = side === 'player' ? G.morale : G.enemyMorale;
  if (m >= 75) return 1.15;
  if (m <= 25) return 0.85;
  return 1;
}
function moraleCritBonus(G, side) {
  const m = side === 'player' ? G.morale : G.enemyMorale;
  return m >= 75 ? 0.15 : 0;
}

function shiftMorale(G, side, delta) {
  if (side === 'player') G.morale = Math.max(0, Math.min(100, G.morale + delta));
  else G.enemyMorale = Math.max(0, Math.min(100, G.enemyMorale + delta));
}

/* Core damage roll. opts: {dmgMul, pierce (0..1 fraction of def ignored),
   flankMul extra, forceCrit, label}. Mutates hp/records, returns events. */
function dealDamage(G, attacker, defender, opts) {
  opts = opts || {};
  const events = [];
  if (!defender.alive) return events;
  /* evade: smoke + forest cover */
  let evade = 0;
  if (defender.smoked > 0) evade += 0.4;
  const dt = tileAt(G.grid, defender.x, defender.y);
  if (dt && dt.terrain === 'forest') evade += 0.1;
  if (G.rng() < evade) {
    events.push({ type: 'miss', unit: defender, from: attacker });
    return events;
  }
  const flank = isFlanking(G, attacker, defender);
  const heightDiff = heightOf(G, attacker) - heightOf(G, defender);
  let mul = (opts.dmgMul || 1) * moraleAtkMul(G, attacker.side);
  if (flank) mul *= 1.5 * (opts.flankMul || 1);
  if (heightDiff > 0) mul *= 1.25;
  if (heightDiff < 0) mul *= 0.85;
  const crit = opts.forceCrit || G.rng() < 0.1 + moraleCritBonus(G, attacker.side);
  if (crit) mul *= 1.6;
  const def = effectiveDef(G, defender) * (1 - (opts.pierce || 0));
  const variance = 0.9 + G.rng() * 0.2;
  let dmg = Math.max(1, Math.round((attacker.atk * mul - def * 0.55) * variance));
  defender.hp -= dmg;
  defender.flash = 0.35;
  defender.taken += dmg;
  attacker.dealt += dmg;
  events.push({
    type: 'dmg', unit: defender, from: attacker, amount: dmg,
    crit, flank, height: heightDiff > 0, label: opts.label || null,
  });
  if (flank) events.push({ type: 'callout', text: 'FLANKING STRIKE!', sub: attacker.name + ' +50% damage', color: '#ffd166' });
  else if (crit) events.push({ type: 'callout', text: 'CRITICAL!', sub: attacker.name + ' finds the gap', color: '#ff6b4a' });
  else if (heightDiff > 0) events.push({ type: 'callout', text: 'HIGH GROUND!', sub: attacker.name + ' strikes downhill +25%', color: '#a8e063' });
  if (opts.burn && defender.hp > 0) {
    defender.burning = Math.max(defender.burning, 2);
    events.push({ type: 'status', unit: defender, text: 'BURNING' });
  }
  if (defender.hp <= 0 && defender.alive) {
    defender.alive = false;
    attacker.kills++;
    shiftMorale(G, attacker.side, 8);
    shiftMorale(G, defender.side, -12);
    events.push({ type: 'death', unit: defender, by: attacker });
    events.push({
      type: 'callout',
      text: defender.side === 'enemy' ? 'ENEMY DOWN!' : 'HERO FALLEN!',
      sub: defender.name + ' the ' + defender.title + ' has fallen',
      color: defender.side === 'enemy' ? '#ffd166' : '#ff5a5a',
    });
  }
  return events;
}

function healUnit(G, healer, target, amount) {
  if (!target.alive) return [];
  const real = Math.min(amount, target.maxHp - target.hp);
  target.hp += real;
  return real > 0 ? [{ type: 'heal', unit: target, from: healer, amount: real }] : [];
}

/* Basic weapon attack. */
function basicAttack(G, attacker, defender) {
  return dealDamage(G, attacker, defender, {});
}

/* Counterattack: defender strikes back at 60% if attacker is in its range
   and it survived. Melee/reach only — archers and pyros don't counter. */
function counterAttack(G, defender, attacker) {
  if (!defender.alive || !attacker.alive) return [];
  const [rMin, rMax] = CLASSES[defender.cls].range;
  const d = manhattan(defender.x, defender.y, attacker.x, attacker.y);
  if (d < rMin || d > rMax || rMax > 2) return [];
  const events = dealDamage(G, defender, attacker, { dmgMul: 0.5, label: 'COUNTER' });
  events.unshift({ type: 'counter', unit: defender });
  return events;
}

/* ---- the twelve abilities. Each returns events; caller sets cooldown. ---- */
function useAbility(G, unit, abilityId, target) {
  const ab = ABILITIES[abilityId];
  const events = [];
  const foes = livingUnits(G.units, unit.side === 'player' ? 'enemy' : 'player');
  const allies = livingUnits(G.units, unit.side);
  switch (abilityId) {
    case 'cleave': {
      const adj = foes.filter(f => manhattan(f.x, f.y, unit.x, unit.y) === 1);
      events.push({ type: 'callout', text: 'CLEAVE!', sub: unit.name + ' sweeps the line', color: '#ffb347' });
      for (const f of adj) events.push(...dealDamage(G, unit, f, { dmgMul: ab.dmgMul }));
      break;
    }
    case 'rally': {
      shiftMorale(G, unit.side, 18);
      events.push({ type: 'callout', text: 'RALLY!', sub: unit.name + ' raises the banner — morale +18', color: '#ffd166' });
      for (const a of allies) {
        if (manhattan(a.x, a.y, unit.x, unit.y) <= 2) events.push(...healUnit(G, unit, a, 6));
      }
      break;
    }
    case 'charge': {
      /* target = {x,y} destination tile adjacent-ish to a foe, or the foe itself */
      const foe = target.unit;
      events.push({ type: 'callout', text: 'CHARGE!', sub: unit.name + ' crashes through', color: '#7fd4ff' });
      events.push(...dealDamage(G, unit, foe, { dmgMul: ab.dmgMul }));
      break;
    }
    case 'impale': {
      events.push({ type: 'callout', text: 'IMPALE!', sub: unit.name + ' pierces armour', color: '#7fd4ff' });
      events.push(...dealDamage(G, unit, target.unit, { dmgMul: ab.dmgMul, pierce: 0.5 }));
      break;
    }
    case 'volley': case 'fireball': {
      const cx = target.x, cy = target.y;
      events.push({
        type: 'callout',
        text: abilityId === 'volley' ? 'VOLLEY!' : 'FIREBALL!',
        sub: unit.name + (abilityId === 'volley' ? ' rains arrows' : ' calls the fire'),
        color: abilityId === 'volley' ? '#a8e063' : '#ff6b4a',
      });
      events.push({ type: 'aoe', x: cx, y: cy, radius: ab.radius, kind: abilityId });
      for (const f of foes) {
        if (Math.abs(f.x - cx) <= ab.radius && Math.abs(f.y - cy) <= ab.radius) {
          events.push(...dealDamage(G, unit, f, { dmgMul: ab.dmgMul, burn: abilityId === 'fireball' }));
        }
      }
      break;
    }
    case 'pinning': {
      events.push(...dealDamage(G, unit, target.unit, { dmgMul: ab.dmgMul }));
      if (target.unit.alive) {
        target.unit.rooted = Math.max(target.unit.rooted, 1);
        events.push({ type: 'status', unit: target.unit, text: 'ROOTED' });
        events.push({ type: 'callout', text: 'PINNED!', sub: target.unit.name + ' cannot move next turn', color: '#a8e063' });
      }
      break;
    }
    case 'emberwall': {
      const t = tileAt(G.grid, target.x, target.y);
      if (t) t.emberWall = 3;
      events.push({ type: 'callout', text: 'EMBER WALL!', sub: unit.name + ' raises burning ground', color: '#ff6b4a' });
      events.push({ type: 'aoe', x: target.x, y: target.y, radius: 0, kind: 'emberwall' });
      const occ = unitAt(G.units, target.x, target.y);
      if (occ && occ.side !== unit.side) events.push(...dealDamage(G, unit, occ, { dmgMul: 0.7, burn: true }));
      break;
    }
    case 'shieldwall': {
      unit.shielded = 2;
      events.push({ type: 'callout', text: 'SHIELD WALL!', sub: unit.name + ' guards the line (+6 def)', color: '#e8dcc0' });
      events.push({ type: 'status', unit, text: 'GUARDING' });
      break;
    }
    case 'taunt': {
      unit.taunting = 2;
      unit.shielded = Math.max(unit.shielded, 1);
      events.push({ type: 'callout', text: 'TAUNT!', sub: 'Enemies must face ' + unit.name, color: '#e8dcc0' });
      events.push({ type: 'status', unit, text: 'TAUNTING' });
      break;
    }
    case 'backstab': {
      events.push({ type: 'callout', text: 'BACKSTAB!', sub: unit.name + ' strikes from shadow', color: '#d98cff' });
      events.push(...dealDamage(G, unit, target.unit, { dmgMul: ab.dmgMul, flankMul: 1.34 }));
      break;
    }
    case 'smoke': {
      unit.smoked = 2;
      events.push({ type: 'callout', text: 'SMOKE BOMB!', sub: unit.name + ' vanishes (+40% evade)', color: '#d98cff' });
      events.push({ type: 'status', unit, text: 'HIDDEN' });
      break;
    }
  }
  unit.cooldowns[abilityId] = ab.cd;
  return events;
}

/* Which tiles can this ability target right now? Returns list of {x,y,unit?}.
   Used for highlight rendering and AI. */
function abilityTargets(G, unit, abilityId) {
  const ab = ABILITIES[abilityId];
  const foes = livingUnits(G.units, unit.side === 'player' ? 'enemy' : 'player');
  const [rMin, rMax] = CLASSES[unit.cls].range;
  switch (ab.kind) {
    case 'self': case 'adjacentAll':
      return [{ x: unit.x, y: unit.y, unit }];
    case 'target': {
      const lo = abilityId === 'impale' ? 1 : rMin;
      const hi = abilityId === 'impale' ? 2 : rMax;
      return foes.filter(f => {
        const d = manhattan(unit.x, unit.y, f.x, f.y);
        return d >= lo && d <= hi;
      }).map(f => ({ x: f.x, y: f.y, unit: f }));
    }
    case 'charge': {
      /* foes reachable: a stoppable tile next to them within move+2 */
      const reach = movementRange(G.grid, G.units, unit);
      return foes.filter(f => {
        for (const node of reach.values()) {
          if (manhattan(node.x, node.y, f.x, f.y) === 1) return true;
        }
        return manhattan(unit.x, unit.y, f.x, f.y) <= unit.movePts + 2;
      }).map(f => ({ x: f.x, y: f.y, unit: f }));
    }
    case 'aoe': {
      const lo = abilityId === 'volley' ? 2 : 1;
      const hi = abilityId === 'volley' ? 4 : 3;
      return rangeTiles(G.grid, unit.x, unit.y, lo, hi);
    }
    case 'tile':
      return rangeTiles(G.grid, unit.x, unit.y, 1, 3)
        .filter(t => TERRAIN[G.grid.tiles[t.y][t.x].terrain].move < 99);
    default:
      return [];
  }
}

/* Emberline: every living unit standing in a burned column (x < emberCol)
   or on a pyro ember-wall tile takes fire damage at round end. */
function emberlineDamage(G) {
  const events = [];
  for (const u of livingUnits(G.units)) {
    const t = tileAt(G.grid, u.x, u.y);
    const inFire = u.x < G.emberCol || (t && t.emberWall > 0);
    if (!inFire) continue;
    const dmg = u.x < G.emberCol ? 7 : 5;
    u.hp -= dmg;
    u.taken += dmg;
    u.flash = 0.35;
    events.push({ type: 'burn', unit: u, amount: dmg, emberline: u.x < G.emberCol });
    if (u.hp <= 0 && u.alive) {
      u.alive = false;
      shiftMorale(G, u.side, -12);
      events.push({ type: 'death', unit: u, cause: 'the Emberline' });
      events.push({
        type: 'callout',
        text: 'CONSUMED BY FIRE!',
        sub: u.name + ' the ' + u.title + ' is taken by the Emberline',
        color: '#ff6b4a',
      });
    }
  }
  for (let y = 0; y < G.grid.h; y++) {
    for (let x = 0; x < G.grid.w; x++) {
      const t = G.grid.tiles[y][x];
      if (t.emberWall > 0) t.emberWall--;
    }
  }
  return events;
}

/* Battle score for the results grade. */
function battleScore(G, victory) {
  const heroes = G.units.filter(u => u.side === 'player');
  const alive = heroes.filter(u => u.alive).length;
  const hpFrac = heroes.reduce((s, u) => s + Math.max(0, u.hp), 0) /
                 heroes.reduce((s, u) => s + u.maxHp, 0);
  let score = 0;
  if (victory) score += 500;
  score += alive * 60;
  score += Math.round(hpFrac * 200);
  score += Math.max(0, 160 - G.round * 12);
  score += heroes.reduce((s, u) => s + u.kills, 0) * 25;
  score += Math.round(G.morale * 0.8);
  return score;
}
