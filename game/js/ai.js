'use strict';
/* EMBERLINE COMMAND — enemy AI. For one unit activation it plans:
   { moveTo:{x,y}|null, path:[...], action:{type, abilityId, target} }.
   It pathfinds with terrain costs, scores every reachable firing position
   (expected damage, kill bonus, flanking, height, target value), uses its
   class abilities when they pay off, respects taunts, and flees the Emberline. */

function expectedDamage(G, attacker, defender, dmgMul, fromX, fromY) {
  const flank = G.units.some(u => u.alive && u !== attacker && u.side === attacker.side &&
    manhattan(u.x, u.y, defender.x, defender.y) === 1);
  const atkH = TERRAIN[G.grid.tiles[fromY][fromX].terrain].height;
  const defH = heightOf(G, defender);
  let mul = (dmgMul || 1) * moraleAtkMul(G, attacker.side);
  if (flank) mul *= 1.5;
  if (atkH > defH) mul *= 1.25;
  if (atkH < defH) mul *= 0.85;
  const def = effectiveDef(G, defender);
  return Math.max(1, attacker.atk * mul - def * 0.55);
}

function targetValue(defender) {
  /* squishy damage dealers are worth more; nearly-dead units are finishes */
  let v = { pyro: 26, archer: 24, scout: 20, blade: 18, lancer: 18, warden: 10 }[defender.cls];
  v += (1 - defender.hp / defender.maxHp) * 30;
  return v;
}

function tileSafety(G, unit, x, y) {
  let s = 0;
  const t = G.grid.tiles[y][x];
  s += TERRAIN[t.terrain].def * 2.2;                 /* cover */
  s += TERRAIN[t.terrain].height * 4;                /* high ground */
  if (x < G.emberCol + 1) s -= 60;                   /* fire is coming */
  if (t.emberWall > 0) s -= 25;
  /* exposure: count foes who could reach this tile next turn */
  const foes = livingUnits(G.units, unit.side === 'player' ? 'enemy' : 'player');
  for (const f of foes) {
    const reach = f.movePts + CLASSES[f.cls].range[1];
    if (manhattan(f.x, f.y, x, y) <= reach) s -= 4;
  }
  return s;
}

function planAiTurn(G, unit) {
  const foes = livingUnits(G.units, unit.side === 'player' ? 'enemy' : 'player');
  const allies = livingUnits(G.units, unit.side);
  if (!foes.length) return { moveTo: null, path: null, action: { type: 'wait' } };

  /* taunt: a taunting foe in reach must be attacked if at all possible */
  const taunter = foes.find(f => f.taunting > 0 &&
    manhattan(unit.x, unit.y, f.x, f.y) <= unit.movePts + CLASSES[unit.cls].range[1]);

  const reach = unit.rooted > 0
    ? new Map([[key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, prev: null }]])
    : movementRange(G.grid, G.units, unit);
  const [rMin, rMax] = CLASSES[unit.cls].range;
  const [abA, abB] = CLASS_ABILITIES[unit.cls];
  const cdReady = id => unit.cooldowns[id] <= 0;

  let best = null;
  const consider = (score, node, action) => {
    if (!best || score > best.score) best = { score, node, action };
  };

  for (const node of reach.values()) {
    const safety = tileSafety(G, unit, node.x, node.y);
    /* basic attacks from this tile */
    for (const foe of foes) {
      if (taunter && foe !== taunter) continue;
      const d = manhattan(node.x, node.y, foe.x, foe.y);
      if (d < rMin || d > rMax) continue;
      const dmg = expectedDamage(G, unit, foe, 1, node.x, node.y);
      let score = dmg * 2 + targetValue(foe) + safety;
      if (dmg >= foe.hp) score += 90;               /* secure the kill */
      if (node.x === unit.x && node.y === unit.y) score += 2;
      consider(score, node, { type: 'attack', target: foe });
    }
    /* AoE abilities from this tile: best cluster centre in range */
    for (const abId of [abA, abB]) {
      if (!cdReady(abId)) continue;
      const ab = ABILITIES[abId];
      if (ab.kind === 'aoe') {
        const lo = abId === 'volley' ? 2 : 1, hi = abId === 'volley' ? 4 : 3;
        for (const foe of foes) {
          const d = manhattan(node.x, node.y, foe.x, foe.y);
          if (d < lo || d > hi) continue;
          const hits = foes.filter(f => Math.abs(f.x - foe.x) <= 1 && Math.abs(f.y - foe.y) <= 1);
          const friendly = allies.filter(a => a !== unit &&
            Math.abs(a.x - foe.x) <= 1 && Math.abs(a.y - foe.y) <= 1).length;
          let score = hits.reduce((s, f) => s + expectedDamage(G, unit, f, ab.dmgMul, node.x, node.y) * 2 + targetValue(f) * 0.5, 0);
          score += safety - friendly * 18 + (hits.length >= 2 ? 26 : 0);
          consider(score, node, { type: 'ability', abilityId: abId, target: { x: foe.x, y: foe.y } });
        }
      }
      if (ab.kind === 'target' && abId !== 'pinning') {
        const lo = abId === 'impale' ? 1 : rMin, hi = abId === 'impale' ? 2 : rMax;
        for (const foe of foes) {
          if (taunter && foe !== taunter) continue;
          const d = manhattan(node.x, node.y, foe.x, foe.y);
          if (d < lo || d > hi) continue;
          const dmg = expectedDamage(G, unit, foe, ab.dmgMul, node.x, node.y);
          let score = dmg * 2 + targetValue(foe) + safety + 8;
          if (dmg >= foe.hp) score += 90;
          consider(score, node, { type: 'ability', abilityId: abId, target: { unit: foe } });
        }
      }
      if (abId === 'pinning') {
        for (const foe of foes) {
          const d = manhattan(node.x, node.y, foe.x, foe.y);
          if (d < 2 || d > 4) continue;
          const dmg = expectedDamage(G, unit, foe, ab.dmgMul, node.x, node.y);
          consider(dmg * 2 + targetValue(foe) + safety + (foe.cls === 'scout' || foe.cls === 'lancer' ? 16 : 4),
            node, { type: 'ability', abilityId: abId, target: { unit: foe } });
        }
      }
      if (abId === 'cleave') {
        const adj = foes.filter(f => manhattan(node.x, node.y, f.x, f.y) === 1);
        if (adj.length >= 2) {
          const score = adj.reduce((s, f) => s + expectedDamage(G, unit, f, ab.dmgMul, node.x, node.y) * 2, 0) + safety + 14;
          consider(score, node, { type: 'ability', abilityId: abId, target: { x: node.x, y: node.y } });
        }
      }
      if (abId === 'charge') {
        for (const foe of foes) {
          if (taunter && foe !== taunter) continue;
          if (manhattan(node.x, node.y, foe.x, foe.y) !== 1) continue;
          const dmg = expectedDamage(G, unit, foe, ab.dmgMul, node.x, node.y);
          let score = dmg * 2 + targetValue(foe) + safety + 6;
          if (dmg >= foe.hp) score += 90;
          consider(score, node, { type: 'ability', abilityId: abId, target: { unit: foe } });
        }
      }
    }
  }

  /* self abilities when they clearly pay off */
  const morale = unit.side === 'player' ? G.morale : G.enemyMorale;
  const hurtAllies = allies.filter(a => manhattan(a.x, a.y, unit.x, unit.y) <= 2 && a.hp < a.maxHp - 4).length;
  if (cdReady('rally') && unit.cls === 'blade' && (morale < 45 || hurtAllies >= 2)) {
    consider(70, { x: unit.x, y: unit.y, prev: null }, { type: 'ability', abilityId: 'rally', target: { x: unit.x, y: unit.y } });
  }
  if (unit.cls === 'warden') {
    const adjFoes = foes.filter(f => manhattan(f.x, f.y, unit.x, unit.y) <= 3).length;
    if (cdReady('taunt') && adjFoes >= 2) {
      consider(66, { x: unit.x, y: unit.y, prev: null }, { type: 'ability', abilityId: 'taunt', target: { x: unit.x, y: unit.y } });
    } else if (cdReady('shieldwall') && adjFoes >= 1 && (!best || best.score < 55)) {
      consider(58, { x: unit.x, y: unit.y, prev: null }, { type: 'ability', abilityId: 'shieldwall', target: { x: unit.x, y: unit.y } });
    }
  }
  if (unit.cls === 'scout' && cdReady('smoke') && unit.hp < unit.maxHp * 0.35 && (!best || best.score < 60)) {
    consider(62, { x: unit.x, y: unit.y, prev: null }, { type: 'ability', abilityId: 'smoke', target: { x: unit.x, y: unit.y } });
  }
  if (unit.cls === 'pyro' && cdReady('emberwall') && (!best || best.score < 45)) {
    /* drop fire on the tile a foe is most likely to cross: nearest foe's tile */
    const near = foes.slice().sort((a, b) => manhattan(unit.x, unit.y, a.x, a.y) - manhattan(unit.x, unit.y, b.x, b.y))[0];
    if (near && manhattan(unit.x, unit.y, near.x, near.y) <= 3) {
      consider(52, { x: unit.x, y: unit.y, prev: null },
        { type: 'ability', abilityId: 'emberwall', target: { x: near.x, y: near.y } });
    }
  }

  if (best && best.score > 12) {
    const node = best.node;
    return {
      moveTo: (node.x === unit.x && node.y === unit.y) ? null : { x: node.x, y: node.y },
      path: node.prev !== undefined ? pathTo(node) : null,
      action: best.action,
    };
  }

  /* no attack available: advance toward the nearest foe (or flee the fire),
     ending on the safest reachable tile that closes distance. */
  const focus = taunter || foes.slice().sort((a, b) =>
    (manhattan(unit.x, unit.y, a.x, a.y) - targetValue(a) * 0.05) -
    (manhattan(unit.x, unit.y, b.x, b.y) - targetValue(b) * 0.05))[0];
  let bestNode = null, bestScore = -Infinity;
  for (const node of reach.values()) {
    const d = manhattan(node.x, node.y, focus.x, focus.y);
    /* ranged units keep their distance band */
    let distScore;
    if (rMin >= 2) distScore = -Math.abs(d - 3) * 6;
    else distScore = -d * 6;
    const score = distScore + tileSafety(G, unit, node.x, node.y);
    if (score > bestScore) { bestScore = score; bestNode = node; }
  }
  if (bestNode && (bestNode.x !== unit.x || bestNode.y !== unit.y)) {
    return { moveTo: { x: bestNode.x, y: bestNode.y }, path: pathTo(bestNode), action: { type: 'wait' } };
  }
  return { moveTo: null, path: null, action: { type: 'wait' } };
}
