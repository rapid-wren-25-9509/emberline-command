'use strict';
/* EMBERLINE COMMAND — game state machine and turn flow.
   Phases: title -> deploy -> battle -> results -> next battle / menu.
   Owns input, camera, animation tweens, event presentation (floaters,
   particles, callouts, log), and the screenshot/playtest staging hooks. */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const L = LAYOUT;

const G = {
  phase: 'title',
  grid: null,
  units: [],
  battleIndex: 0,
  round: 1,
  emberCol: 0,
  morale: 60,
  enemyMorale: 60,
  score: 0,
  renown: 0,
  bestScore: 0,
  turnQueue: [],
  turnIndex: 0,
  activeUnit: null,
  selected: null,
  mode: null,               /* 'move' | 'attack' | 'ability' */
  pendingAbility: null,
  highlights: null,
  hover: null,
  cam: { x: 0, y: 0 },
  camTarget: { x: 0, y: 0 },
  particles: [],
  floaters: [],
  projectiles: [],
  callout: null,
  calloutQueue: [],
  log: [],
  buttons: [],
  rng: mulberry32(12345),
  animating: false,
  tweens: [],
  aiTimer: -1,
  timeScale: 1,
  frozen: false,
  results: null,
  stats: { flanks: 0, crits: 0 },
  dragUnit: null,
  endTimer: -1,
  seed: 20261214,
};

function logLine(text, color) {
  G.log.push({ text, color });
  if (G.log.length > 40) G.log.shift();
}

/* ---------- battle setup ---------- */

function deployPositions(grid, count, side) {
  const spots = [];
  const cols = side === 'player' ? [1, 2, 0] : [grid.w - 2, grid.w - 3, grid.w - 1];
  const rowsOrder = [4, 5, 3, 6, 2, 7, 1, 8, 0, 9];
  for (const x of cols) {
    for (const y of rowsOrder) {
      if (spots.length >= count) return spots;
      if (y >= grid.h) continue;
      if (TERRAIN[grid.tiles[y][x].terrain].move >= 99) continue;
      if (spots.some(s => s.x === x && s.y === y)) continue;
      spots.push({ x, y });
    }
  }
  return spots;
}

function setupBattle(index, seed) {
  const mapDef = MAPS[index];
  G.battleIndex = index;
  G.grid = buildGrid(mapDef, seed + index * 977);
  G.rng = mulberry32(seed + index * 131);
  G.units = [];
  G.round = 1;
  G.emberCol = 0;
  G.morale = 60;
  G.enemyMorale = 60;
  G.log = [];
  G.stats = { flanks: 0, crits: 0 };
  G.results = null;
  G.callout = null;
  G.calloutQueue = [];
  G.particles = [];
  G.floaters = [];
  G.projectiles = [];
  G.tweens = [];
  G.animating = false;
  G.endTimer = -1;
  G.aiTimer = -1;

  const heroSpots = deployPositions(G.grid, PLAYER_SQUAD.length, 'player');
  PLAYER_SQUAD.forEach((cls, i) => {
    const s = heroSpots[i];
    const u = makeUnit(cls, 'player', s.x, s.y, HERO_NAMES[cls], 1 + Math.floor(index / 2));
    u.maxHp += 5;
    u.hp = u.maxHp;
    u.atk += 1;
    G.units.push(u);
  });
  const foeSpots = deployPositions(G.grid, mapDef.enemy.length, 'enemy');
  mapDef.enemy.forEach((cls, i) => {
    const s = foeSpots[i];
    const u = makeUnit(cls, 'enemy', s.x, s.y, ENEMY_NAMES[(index * 3 + i) % ENEMY_NAMES.length],
      1 + Math.floor(index / 3));
    /* the Ashen Host fights on ground the fire is eating: slightly softer
       than the heroes so a good commander wins battle 1 and sweats battle 8 */
    u.atk = Math.max(5, u.atk - 1);
    u.maxHp = Math.round(u.maxHp * 0.92);
    u.hp = u.maxHp;
    G.units.push(u);
  });
  G.selected = G.units[0];
  G.activeUnit = null;
  G.mode = null;
  G.highlights = { deploy: deployTiles() };
  G.cam = { x: 0, y: 0 };
  G.camTarget = { x: 0, y: 0 };
  logLine('⚔ ' + mapDef.name + ' — deploy your line.', '#ffd166');
  logLine('♨ Emberline advances from round ' + mapDef.emberFrom + '.', '#ff8a4a');
}

function deployTiles() {
  const tiles = [];
  for (let y = 0; y < G.grid.h; y++) {
    for (let x = 0; x <= 2; x++) {
      if (TERRAIN[G.grid.tiles[y][x].terrain].move < 99) tiles.push({ x, y });
    }
  }
  return tiles;
}

function buildTurnQueue() {
  G.turnQueue = livingUnits(G.units).slice().sort((a, b) =>
    (b.speed - a.speed) || (a.side === b.side ? 0 : a.side === 'player' ? -1 : 1));
  G.turnIndex = 0;
}

function beginBattle() {
  G.phase = 'battle';
  buildTurnQueue();
  logLine('⚔ Battle joined! Rout the Ashen Host.', '#ffd166');
  queueCallout('BATTLE JOINED!', 'Rout the Ashen Host before the fire decides', '#ffd166');
  AudioSys.rally();
  startActivation();
}

/* ---------- turn flow ---------- */

function focusCameraOn(u) {
  G.camTarget.x = Math.max(0, Math.min(G.grid.w - L.cols, u.x - L.cols / 2 + 0.5));
  G.camTarget.y = Math.max(0, Math.min(G.grid.h - L.rows, u.y - L.rows / 2 + 0.5));
}

function startActivation() {
  while (G.turnIndex < G.turnQueue.length && !G.turnQueue[G.turnIndex].alive) G.turnIndex++;
  if (G.turnIndex >= G.turnQueue.length) { endRound(); return; }
  const u = G.turnQueue[G.turnIndex];
  G.activeUnit = u;
  G.selected = u;
  resetTurnFlags(u);
  focusCameraOn(u);
  const events = tickUnitStart(G, u);
  if (events.length) presentEvents(events, u);
  if (!u.alive) { /* burned to death at activation start */
    if (checkBattleEnd()) return;
    G.turnIndex++;
    startActivation();
    return;
  }
  if (u.side === 'player') {
    G.mode = 'move';
    refreshHighlights();
    AudioSys.turn();
  } else {
    G.mode = null;
    G.highlights = null;
    G.aiTimer = 0.45;
  }
}

function endActivation() {
  const u = G.activeUnit;
  if (u) tickUnitEnd(u);
  G.activeUnit = null;
  G.mode = null;
  G.pendingAbility = null;
  G.highlights = null;
  if (checkBattleEnd()) return;
  G.turnIndex++;
  startActivation();
}

function endRound() {
  const mapDef = G.grid.mapDef;
  if (G.round >= mapDef.emberFrom && G.emberCol < G.grid.w) {
    G.emberCol++;
    queueCallout('♨ EMBERLINE ADVANCES!',
      'The fire wall takes column ' + G.emberCol + ' — ' +
      Math.max(0, G.grid.w - G.emberCol) + ' columns of safe ground left', '#ff6b2a');
    logLine('♨ Emberline advances to column ' + G.emberCol + '.', '#ff8a4a');
    AudioSys.ember();
    spawnEmberBurst();
    const events = emberlineDamage(G);
    if (events.length) presentEvents(events, null);
    if (checkBattleEnd()) return;
  }
  G.round++;
  buildTurnQueue();
  logLine('— Round ' + G.round + ' —', '#c8a87e');
  startActivation();
}

function checkBattleEnd() {
  if (G.phase !== 'battle') return false;
  const foes = livingUnits(G.units, 'enemy').length;
  const heroes = livingUnits(G.units, 'player').length;
  if (foes > 0 && heroes > 0) return false;
  const victory = foes === 0;
  const score = battleScore(G, victory);
  const band = GRADE_BANDS.find(b => score >= b.min);
  const heroUnits = G.units.filter(u => u.side === 'player');
  G.results = {
    victory, score,
    grade: victory ? band.grade : 'C',
    gradeLabel: victory ? band.label : 'Ash Survivor',
    rounds: G.round,
    heroesAlive: heroes,
    kills: heroUnits.reduce((s, u) => s + u.kills, 0),
    dealt: heroUnits.reduce((s, u) => s + u.dealt, 0),
    taken: heroUnits.reduce((s, u) => s + u.taken, 0),
    flanks: G.stats.flanks,
    crits: G.stats.crits,
  };
  if (victory) {
    G.score += score;
    G.renown += 10 + G.battleIndex * 2;
    if (G.battleIndex === 7 && G.score > G.bestScore) G.bestScore = G.score;
  }
  queueCallout(victory ? 'VICTORY!' : 'DEFEAT',
    victory ? 'The Ashen Host breaks!' : 'The line has fallen…',
    victory ? '#ffd166' : '#ff5a3c');
  if (victory) AudioSys.victory(); else AudioSys.defeat();
  G.endTimer = 1.5;
  G.mode = null;
  G.highlights = null;
  return true;
}

/* ---------- highlights ---------- */

function refreshHighlights() {
  const u = G.activeUnit;
  if (!u || u.side !== 'player') { G.highlights = null; return; }
  const hl = {};
  if (G.mode === 'move' && !u.moved && u.rooted <= 0) {
    hl.move = [...movementRange(G.grid, G.units, u).values()]
      .filter(n => !(n.x === u.x && n.y === u.y));
  }
  if (G.mode === 'attack' || G.mode === 'move') {
    const [rMin, rMax] = CLASSES[u.cls].range;
    hl.attack = rangeTiles(G.grid, u.x, u.y, rMin, rMax)
      .filter(t => {
        const occ = unitAt(G.units, t.x, t.y);
        return occ && occ.side === 'enemy';
      });
    if (G.mode === 'move' && hl.attack.length === 0) hl.attack = null;
  }
  if (G.mode === 'ability' && G.pendingAbility) {
    hl.ability = abilityTargets(G, u, G.pendingAbility);
    hl.move = null;
    hl.attack = null;
  }
  G.highlights = hl;
}

/* ---------- animation helpers ---------- */

function addTween(dur, update, done) {
  G.tweens.push({ t: 0, dur, update, done });
  G.animating = true;
}

function animateMove(u, path, done) {
  if (!path || path.length < 2) { done && done(); return; }
  AudioSys.move();
  let seg = 1;
  const stepDur = 0.085;
  const from = { x: path[0].x, y: path[0].y };
  addTween(stepDur * (path.length - 1), (k) => {
    const total = k * (path.length - 1);
    seg = Math.min(path.length - 1, Math.floor(total) + 1);
    const local = total - (seg - 1);
    const a = path[seg - 1], b = path[seg];
    u.px = a.x + (b.x - a.x) * local;
    u.py = a.y + (b.y - a.y) * local;
    if (b.x !== a.x) u.facing = b.x > a.x ? 1 : -1;
    if (Math.random() < 0.5) spawnDust(u);
  }, () => {
    u.px = u.x; u.py = u.y;
    done && done();
  });
  void from;
}

function spawnDust(u) {
  const p = Render.unitPx(G, u);
  G.particles.push({
    x: p.x + (Math.random() - 0.5) * 26, y: p.y + 26,
    vx: (Math.random() - 0.5) * 24, vy: -14 - Math.random() * 18,
    life: 0.5, maxLife: 0.5, size: 3.4, color: 'rgba(210,170,120,0.8)',
  });
}

function spawnHitBurst(u, color, n) {
  const p = Render.unitPx(G, u);
  for (let i = 0; i < (n || 16); i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 40 + Math.random() * 130;
    G.particles.push({
      x: p.x, y: p.y - 26,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
      life: 0.45 + Math.random() * 0.3, maxLife: 0.7,
      size: 2.6 + Math.random() * 2.6, color,
    });
  }
}

function spawnEmberBurst() {
  for (let i = 0; i < 70; i++) {
    const tx = G.emberCol - 1 + Math.random() * 0.6;
    const ty = Math.random() * G.grid.h;
    const p = Render.tilePx(G, tx, ty);
    G.particles.push({
      x: p.x + L.cell / 2, y: p.y + L.cell,
      vx: 20 + Math.random() * 70, vy: -60 - Math.random() * 120,
      life: 0.8 + Math.random() * 0.7, maxLife: 1.4,
      size: 2.4 + Math.random() * 3, color: Math.random() < 0.5 ? '#ff8a3c' : '#ffd166',
    });
  }
}

function addFloater(u, text, color, size) {
  const p = Render.unitPx(G, u);
  G.floaters.push({
    x: p.x + (Math.random() - 0.5) * 18, y: p.y - 66,
    text, color, size: size || 25, life: 1.15,
  });
}

function queueCallout(text, sub, color) {
  G.calloutQueue.push({ text, sub, color });
}

/* Present combat events: floaters, particles, sounds, log, callouts. */
function presentEvents(events, actor) {
  for (const ev of events) {
    if (ev.type === 'dmg') {
      if (ev.flank) G.stats.flanks++;
      if (ev.crit) G.stats.crits++;
      addFloater(ev.unit, '-' + ev.amount, ev.crit ? '#ffcf4a' : ev.unit.side === 'enemy' ? '#ffe9b0' : '#ff9a7a',
        ev.crit ? 34 : 26);
      spawnHitBurst(ev.unit, ev.unit.side === 'enemy' ? '#ffd166' : '#ff8a6b', ev.crit ? 26 : 15);
      AudioSys.hurt();
      logLine(`${ev.from.name} hits ${ev.unit.name} for ${ev.amount}` +
        (ev.flank ? ' (flank!)' : '') + (ev.crit ? ' (crit!)' : '') + '.',
        ev.unit.side === 'enemy' ? '#e8d9b8' : '#ff9a7a');
    } else if (ev.type === 'miss') {
      addFloater(ev.unit, 'MISS', '#cfe8ff', 22);
      logLine(`${ev.unit.name} evades the blow!`, '#cfe8ff');
    } else if (ev.type === 'heal') {
      addFloater(ev.unit, '+' + ev.amount, '#8fe86b', 24);
      spawnHitBurst(ev.unit, '#8fe86b', 10);
      AudioSys.heal();
    } else if (ev.type === 'burn') {
      addFloater(ev.unit, '♨ -' + ev.amount, '#ff8a4a', 24);
      spawnHitBurst(ev.unit, '#ff8a3c', 18);
      logLine(`♨ ${ev.unit.name} burns for ${ev.amount}.`, '#ff8a4a');
    } else if (ev.type === 'death') {
      spawnHitBurst(ev.unit, '#ffffff', 34);
      spawnHitBurst(ev.unit, ev.unit.side === 'enemy' ? '#ffd166' : '#ff5a3c', 26);
      AudioSys.death();
      logLine(`† ${ev.unit.name} the ${ev.unit.title} has fallen` +
        (ev.by ? ` to ${ev.by.name}` : ev.cause ? ' to ' + ev.cause : '') + '.',
        ev.unit.side === 'enemy' ? '#ffd166' : '#ff5a3c');
    } else if (ev.type === 'status') {
      addFloater(ev.unit, ev.text, '#ffe9b0', 19);
    } else if (ev.type === 'callout') {
      queueCallout(ev.text, ev.sub, ev.color);
    } else if (ev.type === 'aoe') {
      for (let dy = -ev.radius; dy <= ev.radius; dy++) {
        for (let dx = -ev.radius; dx <= ev.radius; dx++) {
          const p = Render.tilePx(G, ev.x + dx, ev.y + dy);
          for (let i = 0; i < 9; i++) {
            G.particles.push({
              x: p.x + Math.random() * L.cell, y: p.y + L.cell * 0.8,
              vx: (Math.random() - 0.5) * 60, vy: -70 - Math.random() * 110,
              life: 0.6 + Math.random() * 0.5, maxLife: 1.05,
              size: 3 + Math.random() * 3.4,
              color: ev.kind === 'volley' ? '#d8e8a8' : '#ff8a3c',
            });
          }
        }
      }
      if (ev.kind === 'fireball') AudioSys.boom();
      if (ev.kind === 'volley') AudioSys.arrow();
    } else if (ev.type === 'counter') {
      logLine(`↩ ${ev.unit.name} counterattacks!`, '#c8a87e');
    }
  }
  void actor;
}

/* Attack animation wrapper: lunge / projectile, then apply events. */
function performAttack(attacker, defender, abilityId, target, done) {
  const cls = attacker.cls;
  attacker.facing = defender && defender.x >= attacker.x ? 1 : -1;
  const ranged = abilityId === 'volley' || abilityId === 'fireball' ||
    (!abilityId && CLASSES[cls].range[1] >= 3) ||
    abilityId === 'pinning';
  const apply = () => {
    let events;
    if (abilityId) events = useAbility(G, attacker, abilityId, target);
    else events = basicAttack(G, attacker, defender);
    presentEvents(events, attacker);
    /* counterattack after a basic attack or melee ability */
    if (defender && defender.alive && (!abilityId || abilityId === 'backstab' || abilityId === 'impale' || abilityId === 'charge')) {
      const counter = counterAttack(G, defender, attacker);
      if (counter.length) {
        defender.lunge = 0.32;
        defender.lungeDir = { x: Math.sign(attacker.x - defender.x), y: Math.sign(attacker.y - defender.y) };
        presentEvents(counter, defender);
      }
    }
    attacker.acted = true;
    addTween(0.42, () => {}, () => { done && done(); });
  };
  if (ranged && (defender || target)) {
    const from = Render.unitPx(G, attacker);
    const tp = defender ? Render.unitPx(G, defender)
      : (() => { const p = Render.tilePx(G, target.x, target.y); return { x: p.x + L.cell / 2, y: p.y + L.cell / 2 }; })();
    if (cls === 'archer') AudioSys.arrow(); else AudioSys.fire();
    const proj = {
      kind: cls === 'archer' ? 'arrow' : 'fire',
      x0: from.x, y0: from.y - 52, x1: tp.x, y1: tp.y - 30,
      arc: 70, t: 0, dur: 0.42,
    };
    G.projectiles.push(proj);
    addTween(0.42, (k) => { proj.t = k * proj.dur; }, () => {
      G.projectiles = G.projectiles.filter(p => p !== proj);
      apply();
    });
  } else {
    attacker.lunge = 0.32;
    if (defender) {
      attacker.lungeDir = { x: Math.sign(defender.x - attacker.x), y: Math.sign(defender.y - attacker.y) };
    }
    if (cls === 'blade' || cls === 'scout') AudioSys.sword();
    else if (cls === 'lancer') AudioSys.lance();
    else if (cls === 'pyro') AudioSys.fire();
    else AudioSys.sword();
    if (abilityId === 'rally') AudioSys.rally();
    addTween(0.3, () => {}, apply);
  }
}

/* ---------- AI execution ---------- */

function runAiActivation() {
  const u = G.activeUnit;
  if (!u || !u.alive) { endActivation(); return; }
  const plan = planAiTurn(G, u);
  const doAction = () => {
    focusCameraOn(u);
    if (!u.alive || checkBattleEnd()) { if (G.phase === 'battle' && !G.results) endActivation(); return; }
    const a = plan.action;
    if (a.type === 'attack' && a.target.alive) {
      performAttack(u, a.target, null, null, endActivation);
    } else if (a.type === 'ability') {
      const target = a.target;
      const defender = target && target.unit ? target.unit : null;
      performAttack(u, defender, a.abilityId, target, endActivation);
    } else {
      u.acted = true;
      addTween(0.25, () => {}, endActivation);
    }
  };
  if (plan.moveTo && u.rooted <= 0) {
    const path = plan.path && plan.path.length > 1 ? plan.path
      : findPath(G.grid, G.units, u, plan.moveTo.x, plan.moveTo.y, 60);
    u.x = plan.moveTo.x; u.y = plan.moveTo.y; u.moved = true;
    animateMove(u, path, doAction);
  } else {
    doAction();
  }
}

/* ---------- player actions ---------- */

function playerMoveTo(node) {
  const u = G.activeUnit;
  const path = pathTo(node);
  u.x = node.x; u.y = node.y; u.moved = true;
  G.highlights = null;
  animateMove(u, path, () => {
    focusCameraOn(u);
    G.mode = 'attack';
    refreshHighlights();
    if (!G.highlights.attack || !G.highlights.attack.length) {
      /* nothing in range: player may still use self ability or wait */
      G.mode = 'move';
      refreshHighlights();
    }
  });
}

function playerAttack(defender) {
  const u = G.activeUnit;
  G.highlights = null;
  performAttack(u, defender, null, null, endActivation);
}

function playerAbility(abilityId, target) {
  const u = G.activeUnit;
  G.highlights = null;
  const defender = target && target.unit ? target.unit : null;
  if (abilityId === 'charge' && defender) {
    /* dash to the best tile beside the target first */
    const reach = movementRange(G.grid, G.units, u);
    let bestNode = null;
    for (const node of reach.values()) {
      if (manhattan(node.x, node.y, defender.x, defender.y) === 1) {
        if (!bestNode || node.cost < bestNode.cost) bestNode = node;
      }
    }
    if (bestNode && (bestNode.x !== u.x || bestNode.y !== u.y)) {
      const path = pathTo(bestNode);
      u.x = bestNode.x; u.y = bestNode.y; u.moved = true;
      animateMove(u, path, () =>
        performAttack(u, defender, abilityId, target, endActivation));
      return;
    }
  }
  performAttack(u, defender, abilityId, target, endActivation);
}

function armAbility(abilityId) {
  const u = G.activeUnit;
  if (!u || u.acted || u.cooldowns[abilityId] > 0) { AudioSys.deny(); return; }
  const ab = ABILITIES[abilityId];
  if (ab.kind === 'self' || ab.kind === 'adjacentAll') {
    if (abilityId === 'cleave') {
      const adj = livingUnits(G.units, 'enemy')
        .filter(f => manhattan(f.x, f.y, u.x, u.y) === 1);
      if (!adj.length) { AudioSys.deny(); logLine('Cleave needs an adjacent enemy.', '#ff9a7a'); return; }
    }
    playerAbility(abilityId, { x: u.x, y: u.y, unit: u });
    return;
  }
  G.mode = 'ability';
  G.pendingAbility = abilityId;
  refreshHighlights();
  AudioSys.select();
  if (!G.highlights.ability.length) {
    logLine(ab.name + ': no valid target in range.', '#ff9a7a');
    AudioSys.deny();
  }
}

/* ---------- input ---------- */

function canvasPos(evt) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (evt.clientX - rect.left) * (VIEW.W / rect.width),
    y: (evt.clientY - rect.top) * (VIEW.H / rect.height),
  };
}

function tileFromPx(px, py) {
  if (px < L.gridX || py < L.gridY || px >= L.gridX + L.gridW || py >= L.gridY + L.gridH) return null;
  const tx = Math.floor((px - L.gridX) / L.cell + G.cam.x);
  const ty = Math.floor((py - L.gridY) / L.cell + G.cam.y);
  return inBounds(G.grid, tx, ty) ? { x: tx, y: ty } : null;
}

function handleButton(id) {
  AudioSys.unlock();
  AudioSys.ui();
  if (id === 'start') {
    G.score = 0; G.renown = 0;
    setupBattle(0, G.seed);
    G.phase = 'deploy';
  } else if (id === 'howto') {
    G.phase = 'howto';
  } else if (id === 'closeHowto') {
    G.phase = 'title';
  } else if (id === 'begin') {
    beginBattle();
  } else if (id === 'autoDeploy') {
    shuffleDeploy();
  } else if (id === 'attack') {
    if (G.activeUnit && !G.activeUnit.acted) {
      G.mode = 'attack';
      refreshHighlights();
      if (!G.highlights.attack.length) logLine('No enemy in weapon range.', '#ff9a7a');
    }
  } else if (id.startsWith('ability:')) {
    armAbility(id.slice(8));
  } else if (id === 'wait') {
    if (G.activeUnit) { G.activeUnit.acted = true; endActivation(); }
  } else if (id === 'nextBattle') {
    setupBattle(G.battleIndex + 1, G.seed);
    G.phase = 'deploy';
  } else if (id === 'retry') {
    setupBattle(G.battleIndex, G.seed + 7);
    G.phase = 'deploy';
  } else if (id === 'menu') {
    setupBattle(0, G.seed);
    G.phase = 'title';
  }
}

function shuffleDeploy() {
  const heroes = livingUnits(G.units, 'player');
  const spots = deployPositions(G.grid, heroes.length, 'player');
  const rng = mulberry32((Math.random() * 1e9) | 0);
  for (let i = spots.length - 1; i > 0; i--) {
    const j = (rng() * (i + 1)) | 0;
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  heroes.forEach((u, i) => { u.x = spots[i].x; u.y = spots[i].y; u.px = u.x; u.py = u.y; });
  AudioSys.select();
}

canvas.addEventListener('pointermove', (evt) => {
  const p = canvasPos(evt);
  G.hover = G.grid ? tileFromPx(p.x, p.y) : null;
});

canvas.addEventListener('pointerdown', (evt) => {
  AudioSys.unlock();
  const p = canvasPos(evt);
  for (const b of G.buttons) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      handleButton(b.id);
      return;
    }
  }
  if (G.animating || G.frozen) return;
  const tile = tileFromPx(p.x, p.y);
  if (!tile) return;
  const occ = unitAt(G.units, tile.x, tile.y);

  if (G.phase === 'deploy') {
    if (occ && occ.side === 'player') {
      G.dragUnit = occ;
      G.selected = occ;
      AudioSys.select();
    } else if (G.dragUnit && tile.x <= 2 &&
               TERRAIN[G.grid.tiles[tile.y][tile.x].terrain].move < 99) {
      const other = occ;
      if (other && other.side === 'player') {
        other.x = G.dragUnit.x; other.y = G.dragUnit.y; other.px = other.x; other.py = other.y;
      }
      G.dragUnit.x = tile.x; G.dragUnit.y = tile.y;
      G.dragUnit.px = tile.x; G.dragUnit.py = tile.y;
      G.selected = G.dragUnit;
      G.dragUnit = null;
      AudioSys.move();
    }
    return;
  }

  if (G.phase !== 'battle') return;
  const u = G.activeUnit;
  if (occ) G.selected = occ;
  if (!u || u.side !== 'player') return;

  if (G.mode === 'ability' && G.pendingAbility) {
    const targets = abilityTargets(G, u, G.pendingAbility);
    const hit = targets.find(t => t.x === tile.x && t.y === tile.y);
    if (hit) { playerAbility(G.pendingAbility, hit); return; }
    G.mode = 'move'; G.pendingAbility = null; refreshHighlights();
    return;
  }
  if (occ && occ.side === 'enemy' && !u.acted) {
    const [rMin, rMax] = CLASSES[u.cls].range;
    const d = manhattan(u.x, u.y, occ.x, occ.y);
    if (d >= rMin && d <= rMax) { playerAttack(occ); return; }
    logLine(occ.name + ' is out of range (' + d + ' tiles).', '#ff9a7a');
    AudioSys.deny();
    return;
  }
  if (G.mode === 'move' && !u.moved && u.rooted <= 0 && !occ) {
    const reach = movementRange(G.grid, G.units, u);
    const node = reach.get(key(tile.x, tile.y));
    if (node && !(node.x === u.x && node.y === u.y)) { playerMoveTo(node); return; }
  }
  if (occ && occ.side === 'player') AudioSys.select();
});

window.addEventListener('keydown', (evt) => {
  const k = evt.key.toLowerCase();
  if (k === 'm') { AudioSys.unlock(); AudioSys.toggleMute(); return; }
  if (G.frozen) return;
  AudioSys.unlock();
  if (G.phase === 'title') {
    if (k === 'enter' || k === ' ') handleButton('start');
    if (k === 'h') handleButton('howto');
    return;
  }
  if (G.phase === 'howto') {
    if (k === 'escape' || k === 'enter') handleButton('closeHowto');
    return;
  }
  if (G.phase === 'deploy') {
    if (k === 'enter') handleButton('begin');
    if (k === 'r') handleButton('autoDeploy');
    return;
  }
  if (G.phase === 'results') {
    if (k === 'enter') {
      if (G.results.victory && G.battleIndex < 7) handleButton('nextBattle');
      else if (G.results.victory) handleButton('menu');
      else handleButton('retry');
    }
    if (k === 'escape') handleButton('menu');
    return;
  }
  if (G.phase !== 'battle' || G.animating) return;
  const u = G.activeUnit;
  if (k === 'tab') {
    evt.preventDefault();
    const heroes = livingUnits(G.units, 'player');
    const i = heroes.indexOf(G.selected);
    G.selected = heroes[(i + 1) % heroes.length];
    focusCameraOn(G.selected);
    return;
  }
  if (!u || u.side !== 'player') return;
  if (k === 'a') handleButton('attack');
  else if (k === '1') armAbility(CLASS_ABILITIES[u.cls][0]);
  else if (k === '2') armAbility(CLASS_ABILITIES[u.cls][1]);
  else if (k === ' ' || k === 'w') { evt.preventDefault(); handleButton('wait'); }
  else if (k === 'escape') { G.mode = 'move'; G.pendingAbility = null; refreshHighlights(); }
});

/* ---------- main loop ---------- */

let lastTs = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const now = ts / 1000;
  let dt = Math.min(0.25, now - (lastTs || now));
  lastTs = now;
  if (!G.frozen) update(Math.min(2.5, dt * G.timeScale));
  draw(now);
}

function update(dt) {
  /* camera easing */
  G.cam.x += (G.camTarget.x - G.cam.x) * Math.min(1, dt * 5);
  G.cam.y += (G.camTarget.y - G.cam.y) * Math.min(1, dt * 5);
  /* tweens: spend the frame's whole time budget across the queue so a
     slow frame (or high timeScale) doesn't stall the turn flow */
  let budget = dt;
  while (G.tweens.length && budget > 0) {
    const tw = G.tweens[0];
    const step = Math.min(budget, tw.dur - tw.t);
    tw.t += step;
    budget -= step;
    tw.update(Math.min(1, tw.t / tw.dur));
    if (tw.t >= tw.dur) {
      G.tweens.shift();
      tw.done && tw.done();
    }
  }
  G.animating = G.tweens.length > 0;
  /* AI scheduling: fire as soon as the timer expires, even mid-frame-budget */
  if (G.aiTimer > 0 && !G.animating && G.phase === 'battle' && !G.results) {
    G.aiTimer -= dt;
    if (G.aiTimer <= 0) runAiActivation();
  }
  /* results delay */
  if (G.endTimer > 0) {
    G.endTimer -= dt;
    if (G.endTimer <= 0 && G.results) G.phase = 'results';
  }
  /* particles / floaters */
  for (const p of G.particles) {
    p.life -= dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy -= 26 * dt;
  }
  G.particles = G.particles.filter(p => p.life > 0);
  for (const f of G.floaters) { f.life -= dt; f.y -= 42 * dt; }
  G.floaters = G.floaters.filter(f => f.life > 0);
  /* unit timers */
  for (const u of G.units) {
    if (u.flash > 0) u.flash -= dt;
    if (u.lunge > 0) u.lunge -= dt;
  }
  /* callout queue */
  if (!G.callout && G.calloutQueue.length) {
    const c = G.calloutQueue.shift();
    G.callout = { ...c, t: 1.7, maxT: 1.7 };
  }
  if (G.callout) {
    G.callout.t -= dt;
    if (G.callout.t <= 0) G.callout = null;
  }
  /* ambient ember particles near the fire wall */
  if (G.phase === 'battle' && G.emberCol > 0 && Math.random() < 0.35) {
    const ty = Math.random() * G.grid.h;
    const p = Render.tilePx(G, G.emberCol - 0.4, ty);
    G.particles.push({
      x: p.x + L.cell / 2, y: p.y + L.cell,
      vx: 16 + Math.random() * 40, vy: -50 - Math.random() * 80,
      life: 0.9, maxLife: 0.9, size: 2.2 + Math.random() * 2.4,
      color: Math.random() < 0.5 ? '#ff8a3c' : '#ffd166',
    });
  }
}

function draw(t) {
  ctx.clearRect(0, 0, VIEW.W, VIEW.H);
  if (G.phase === 'title' || G.phase === 'howto') {
    Render.drawBattlefield(ctx, G, t);
    if (G.phase === 'title') Screens.drawTitle(ctx, G, t);
    else Screens.drawHowTo(ctx, G);
    return;
  }
  Render.drawBattlefield(ctx, G, t);
  Hud.draw(ctx, G);
  if (G.phase === 'deploy') Screens.drawDeployBanner(ctx, G);
  Render.drawCallout(ctx, G);
  if (G.phase === 'results') Screens.drawResults(ctx, G, t);
}

/* ---------- boot: a live battlefield behind the title ---------- */
setupBattle(0, G.seed);
/* stage a mid-clash tableau behind the title screen */
(function titleTableau() {
  const spots = {
    player: [[4, 4], [5, 3], [3, 6], [4, 7], [5, 5], [6, 4]],
    enemy: [[8, 4], [9, 3], [8, 6], [10, 5], [9, 7]],
  };
  let pi = 0, ei = 0;
  for (const u of G.units) {
    const s = u.side === 'player' ? spots.player[pi++] : spots.enemy[ei++];
    if (s) { u.x = s[0]; u.y = s[1]; u.px = s[0]; u.py = s[1]; }
  }
  G.emberCol = 2;
  G.round = 4;
  buildTurnQueue();
  G.activeUnit = G.turnQueue[0];
  G.selected = G.activeUnit;
})();
G.phase = 'title';
requestAnimationFrame(frame);

/* ---------- staging + playtest hooks (real game state, real renders) ---------- */

function stageBase(battleIndex, emberCol, round) {
  G.frozen = false;
  G.timeScale = 1;
  setupBattle(battleIndex, G.seed);
  G.phase = 'battle';
  G.emberCol = emberCol;
  G.round = round;
  G.morale = 68;
  G.enemyMorale = 44;
  G.score = 1240;
  G.renown = 26;
}

function place(u, x, y, hpFrac) {
  u.x = x; u.y = y; u.px = x; u.py = y;
  if (hpFrac) u.hp = Math.max(1, Math.round(u.maxHp * hpFrac));
  u.facing = u.side === 'player' ? 1 : -1;
}
function hero(cls) { return G.units.find(u => u.side === 'player' && u.cls === cls); }
function foes() { return G.units.filter(u => u.side === 'enemy'); }

function finishStage(active, calloutText, calloutSub, calloutColor) {
  buildTurnQueue();
  const idx = G.turnQueue.indexOf(active);
  if (idx > 0) {
    G.turnQueue.splice(idx, 1);
    G.turnQueue.unshift(active);
  }
  G.turnIndex = 0;
  G.activeUnit = active;
  G.selected = active;
  resetTurnFlags(active);
  G.mode = 'move';
  refreshHighlights();
  /* also show attack targets alongside movement for the cover read */
  const [rMin, rMax] = CLASSES[active.cls].range;
  const atk = rangeTiles(G.grid, active.x, active.y, rMin, rMax)
    .filter(t => { const o = unitAt(G.units, t.x, t.y); return o && o.side === 'enemy'; });
  if (atk.length) G.highlights.attack = atk;
  focusCameraOn(active);
  G.cam.x = G.camTarget.x; G.cam.y = G.camTarget.y;
  G.calloutQueue = [];
  G.callout = { text: calloutText, sub: calloutSub, color: calloutColor, t: 98, maxT: 99 };
  G.frozen = true;
}

const Staging = {
  /* Shot 1 — cover: mid-clash, fire wall left, ranges + callout */
  cover() {
    stageBase(0, 2, 4);
    place(hero('blade'), 6, 4, 0.82);
    place(hero('lancer'), 6, 6, 0.9);
    place(hero('archer'), 4, 3, 1);
    place(hero('pyro'), 4, 7, 0.76);
    place(hero('warden'), 7, 5, 0.68);
    place(hero('scout'), 7, 3, 0.88);
    const f = foes();
    place(f[0], 7, 4, 0.55);
    place(f[1], 8, 6, 0.7);
    place(f[2], 9, 3, 0.9);
    place(f[3], 8, 5, 0.62);
    place(f[4], 9, 7, 0.95);
    hero('warden').shielded = 1;
    f[0].burning = 1;
    G.log = [
      { text: '⚔ Battle joined! Rout the Ashen Host.', color: '#ffd166' },
      { text: 'Ser Kael hits Vex for 13 (flank!).', color: '#e8d9b8' },
      { text: '♨ Emberline advances to column 2.', color: '#ff8a4a' },
      { text: 'Sister Pyre hits Morra for 11.', color: '#e8d9b8' },
      { text: 'Bram Holt guards the line (+6 def).', color: '#c8a87e' },
      { text: '— Round 4 —', color: '#c8a87e' },
    ];
    finishStage(hero('blade'), 'FLANKING STRIKE!', 'Ser Kael +50% damage — Wren holds the far side', '#ffd166');
    addFloater(f[0], '-17', '#ffcf4a', 34);
    spawnHitBurst(f[0], '#ffd166', 22);
  },
  /* Shot 2 — archer ranges: blue move tiles + red attack ring + ability bar */
  range() {
    stageBase(1, 1, 3);
    place(hero('archer'), 6, 4, 1);
    place(hero('blade'), 7, 6, 0.85);
    place(hero('warden'), 7, 4, 0.92);
    place(hero('lancer'), 5, 7, 0.8);
    place(hero('pyro'), 4, 5, 0.9);
    place(hero('scout'), 8, 3, 0.74);
    const f = foes();
    place(f[0], 9, 4, 0.8);
    place(f[1], 9, 6, 0.65);
    place(f[2], 10, 3, 0.9);
    place(f[3], 8, 7, 0.7);
    place(f[4], 10, 6, 1);
    place(f[5], 11, 4, 0.85);
    f[3].rooted = 1;
    G.log = [
      { text: '⚔ Cinderwood Ambush — deploy your line.', color: '#ffd166' },
      { text: 'Tobin Ash pins Rusk — cannot move!', color: '#a8e063' },
      { text: '♨ Emberline advances to column 1.', color: '#ff8a4a' },
      { text: 'Wren Quick hits Sable for 12 (flank!).', color: '#e8d9b8' },
      { text: '— Round 3 —', color: '#c8a87e' },
    ];
    finishStage(hero('archer'), 'PINNING SHOT!', 'Tobin Ash roots the runner — range 2-4', '#a8e063');
    /* widen attack highlight to the full range ring for the read */
    G.highlights.attack = rangeTiles(G.grid, 6, 4, 2, 4);
  },
  /* Shot 3 — pyro fireball moment on the ruins map, fire close behind */
  flank() {
    stageBase(3, 3, 6);
    place(hero('pyro'), 6, 5, 0.7);
    place(hero('blade'), 7, 4, 0.6);
    place(hero('scout'), 8, 6, 0.85);
    place(hero('warden'), 7, 6, 0.55);
    place(hero('archer'), 5, 3, 0.9);
    place(hero('lancer'), 6, 7, 0.78);
    const f = foes();
    place(f[0], 8, 4, 0.5);
    place(f[1], 9, 5, 0.66);
    place(f[2], 8, 5, 0.42);
    place(f[3], 10, 4, 0.8);
    place(f[4], 9, 7, 0.9);
    place(f[5], 10, 6, 0.72);
    f[2].burning = 2;
    hero('scout').smoked = 1;
    G.morale = 81;
    G.enemyMorale = 31;
    G.log = [
      { text: 'Sister Pyre hits Karg for 14 (crit!).', color: '#e8d9b8' },
      { text: '♨ Emberline advances to column 3.', color: '#ff8a4a' },
      { text: 'Wren Quick backstabs Hessa for 19!', color: '#d98cff' },
      { text: '† Sable the Smoke Wraith has fallen.', color: '#ffd166' },
      { text: 'Morale surges — the line hits harder!', color: '#ffd166' },
      { text: '— Round 6 —', color: '#c8a87e' },
    ];
    finishStage(hero('pyro'), 'FIREBALL!', 'Sister Pyre calls the fire — 3x3 splash, burning', '#ff6b4a');
    /* gold ability tiles over the enemy cluster */
    G.highlights.ability = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) G.highlights.ability.push({ x: 8 + dx, y: 5 + dy });
    }
    G.highlights.move = null;
    addFloater(f[2], '-15', '#ffcf4a', 34);
    addFloater(f[0], '-11', '#ffe9b0', 27);
    spawnHitBurst(f[2], '#ff8a3c', 30);
    spawnHitBurst(f[0], '#ff8a3c', 20);
  },
  /* Shot 4 — victory results, grade S */
  results() {
    stageBase(0, 4, 6);
    place(hero('blade'), 8, 4, 0.72);
    place(hero('lancer'), 8, 6, 0.85);
    place(hero('archer'), 6, 3, 1);
    place(hero('pyro'), 6, 7, 0.64);
    place(hero('warden'), 9, 5, 0.58);
    place(hero('scout'), 9, 3, 0.9);
    for (const f of foes()) { f.alive = false; f.hp = 0; }
    const dealt = { blade: 64, lancer: 52, archer: 47, pyro: 71, warden: 29, scout: 58 };
    const kills = { blade: 1, lancer: 1, archer: 0, pyro: 2, warden: 0, scout: 1 };
    for (const cls of CLASS_ORDER) {
      hero(cls).dealt = dealt[cls];
      hero(cls).kills = kills[cls];
      hero(cls).taken = Math.round(dealt[cls] * 0.45);
    }
    G.morale = 84;
    G.stats = { flanks: 5, crits: 3 };
    G.score = 0;
    G.log = [
      { text: 'Ser Kael hits Vex for 17 (flank!).', color: '#e8d9b8' },
      { text: '† Vex the Ash Reaver has fallen.', color: '#ffd166' },
      { text: 'Sister Pyre hits Morra for 15 (crit!).', color: '#e8d9b8' },
      { text: '† Morra the Ash Reaver has fallen.', color: '#ffd166' },
      { text: 'Wren Quick backstabs Sable for 21!', color: '#d98cff' },
      { text: '† Sable the Smoke Wraith has fallen.', color: '#ffd166' },
      { text: '♨ Emberline advances to column 4.', color: '#ff8a4a' },
      { text: '† Thane the Obsidian Guard has fallen.', color: '#ffd166' },
    ];
    buildTurnQueue();
    G.activeUnit = hero('blade');
    G.selected = hero('blade');
    const score = battleScore(G, true);
    const band = GRADE_BANDS.find(b => score >= b.min);
    G.results = {
      victory: true, score, grade: band.grade, gradeLabel: band.label,
      rounds: 6, heroesAlive: 6, kills: 5, dealt: 321, taken: 144, flanks: 5, crits: 3,
    };
    G.score = score;
    G.phase = 'results';
    G.callout = null;
    G.frozen = true;
  },
};

/* Headless AI-vs-AI full battle: proves the loop terminates with a winner
   using the real AI + combat code (no animation). Returns a summary. */
function simulateBattle(battleIndex, seed) {
  setupBattle(battleIndex, seed);
  G.phase = 'battle';
  buildTurnQueue();
  let guard = 0;
  while (livingUnits(G.units, 'enemy').length && livingUnits(G.units, 'player').length && guard < 400) {
    guard++;
    if (G.turnIndex >= G.turnQueue.length) {
      if (G.round >= G.grid.mapDef.emberFrom && G.emberCol < G.grid.w) {
        G.emberCol++;
        emberlineDamage(G);
      }
      G.round++;
      buildTurnQueue();
      continue;
    }
    const u = G.turnQueue[G.turnIndex++];
    if (!u.alive) continue;
    resetTurnFlags(u);
    tickUnitStart(G, u);
    if (!u.alive) continue;
    const plan = planAiTurn(G, u);
    if (plan.moveTo && u.rooted <= 0) { u.x = plan.moveTo.x; u.y = plan.moveTo.y; u.px = u.x; u.py = u.y; }
    const a = plan.action;
    if (a.type === 'attack' && a.target.alive) {
      basicAttack(G, u, a.target);
      counterAttack(G, a.target, u);
    } else if (a.type === 'ability') {
      useAbility(G, u, a.abilityId, a.target);
    }
    tickUnitEnd(u);
  }
  return {
    rounds: G.round,
    heroesAlive: livingUnits(G.units, 'player').length,
    enemiesAlive: livingUnits(G.units, 'enemy').length,
    emberCol: G.emberCol,
    terminated: guard < 400,
  };
}

window.__game = {
  G, Staging, simulateBattle,
  state() {
    return {
      phase: G.phase,
      round: G.round,
      emberCol: G.emberCol,
      active: G.activeUnit ? { name: G.activeUnit.name, side: G.activeUnit.side, cls: G.activeUnit.cls, x: G.activeUnit.x, y: G.activeUnit.y } : null,
      heroesAlive: livingUnits(G.units, 'player').length,
      enemiesAlive: livingUnits(G.units, 'enemy').length,
      highlights: G.highlights ? {
        move: (G.highlights.move || []).length,
        attack: (G.highlights.attack || []).length,
        ability: (G.highlights.ability || []).length,
      } : null,
      results: G.results,
      logTail: G.log.slice(-3).map(l => l.text),
    };
  },
  setSpeed(n) { G.timeScale = n; },
  unfreeze() { G.frozen = false; },
  /* playtest helpers: pixel centre of a tile / button for real clicks */
  tileCenter(x, y) {
    const p = Render.tilePx(G, x, y);
    return { x: p.x + L.cell / 2, y: p.y + L.cell / 2 };
  },
  buttonCenter(id) {
    const b = G.buttons.find(bb => bb.id === id);
    return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null;
  },
  weakenEnemies(hp) { for (const f of foes()) if (f.alive) f.hp = Math.min(f.hp, hp); },
};
