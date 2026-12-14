'use strict';
/* EMBERLINE COMMAND — battlefield construction and grid maths:
   terrain grids from map definitions, Dijkstra movement ranges with terrain
   costs, BFS paths for animation and AI, line/range helpers. */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const key = (x, y) => x + ',' + y;
const inBounds = (g, x, y) => x >= 0 && y >= 0 && x < g.w && y < g.h;
const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

/* Build a terrain grid from a MAPS entry. Decor seeds are per-tile so the
   renderer can draw stable trees/rocks/cracks without storing sprites. */
function buildGrid(mapDef, seed) {
  const rng = mulberry32(seed);
  const h = mapDef.rows.length;
  const w = mapDef.rows[0].length;
  const tiles = [];
  for (let y = 0; y < h; y++) {
    const row = [];
    for (let x = 0; x < w; x++) {
      const ch = mapDef.rows[y][x] || '.';
      row.push({
        x, y,
        terrain: TERRAIN_CHARS[ch] || 'plain',
        decor: rng(),
        decor2: rng(),
        emberWall: 0, /* turns of pyro ember wall remaining */
      });
    }
    tiles.push(row);
  }
  return { w, h, tiles, mapDef };
}

function tileAt(g, x, y) { return inBounds(g, x, y) ? g.tiles[y][x] : null; }

/* A tile is passable if terrain allows and no living unit stands there
   (the moving unit itself may pass through allies but not stop on anyone). */
function passableFor(g, units, x, y, mover, forStop) {
  const t = tileAt(g, x, y);
  if (!t) return false;
  if (TERRAIN[t.terrain].move >= 99) return false;
  const occ = units.find(u => u.alive && u.x === x && u.y === y && u !== mover);
  if (!occ) return true;
  if (forStop) return false;
  return occ.side === mover.side; /* pass through allies, never through enemies */
}

/* Dijkstra over terrain costs. Returns Map key -> {x,y,cost,prev} for every
   tile the unit can stop on within its movement points. */
function movementRange(g, units, unit) {
  const start = { x: unit.x, y: unit.y, cost: 0, prev: null };
  const best = new Map([[key(unit.x, unit.y), start]]);
  const frontier = [start];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    if (cur.cost > unit.movePts) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(g, nx, ny)) continue;
      if (!passableFor(g, units, nx, ny, unit, false)) continue;
      const step = TERRAIN[g.tiles[ny][nx].terrain].move;
      const cost = cur.cost + step;
      if (cost > unit.movePts) continue;
      const k = key(nx, ny);
      if (!best.has(k) || best.get(k).cost > cost) {
        const node = { x: nx, y: ny, cost, prev: cur };
        best.set(k, node);
        frontier.push(node);
      }
    }
  }
  /* only stoppable tiles count as destinations */
  const out = new Map();
  for (const [k, node] of best) {
    if (passableFor(g, units, node.x, node.y, unit, true)) out.set(k, node);
  }
  return out;
}

/* Reconstruct the tile path from a movementRange node back to the unit. */
function pathTo(node) {
  const path = [];
  let cur = node;
  while (cur) { path.unshift({ x: cur.x, y: cur.y }); cur = cur.prev; }
  return path;
}

/* BFS shortest path (terrain-cost aware via Dijkstra) from a unit toward a
   target tile, ignoring the movement cap — used by AI to plan approaches.
   Returns array of {x,y} including start, or null. */
function findPath(g, units, unit, tx, ty, maxCost) {
  const start = { x: unit.x, y: unit.y, cost: 0, prev: null };
  const best = new Map([[key(unit.x, unit.y), start]]);
  const frontier = [start];
  let goal = null;
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    if (cur.x === tx && cur.y === ty) { goal = cur; break; }
    if (cur.cost > (maxCost || 60)) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(g, nx, ny)) continue;
      const isGoal = nx === tx && ny === ty;
      if (!isGoal && !passableFor(g, units, nx, ny, unit, false)) continue;
      if (isGoal && TERRAIN[g.tiles[ny][nx].terrain].move >= 99) continue;
      const cost = cur.cost + TERRAIN[g.tiles[ny][nx].terrain].move;
      const k = key(nx, ny);
      if (!best.has(k) || best.get(k).cost > cost) {
        const node = { x: nx, y: ny, cost, prev: cur };
        best.set(k, node);
        frontier.push(node);
      }
    }
  }
  return goal ? pathTo(goal) : null;
}

/* All tiles within [min,max] Manhattan range of a point (attack ranges). */
function rangeTiles(g, cx, cy, min, max) {
  const out = [];
  for (let y = cy - max; y <= cy + max; y++) {
    for (let x = cx - max; x <= cx + max; x++) {
      if (!inBounds(g, x, y)) continue;
      const d = manhattan(cx, cy, x, y);
      if (d >= min && d <= max) out.push({ x, y });
    }
  }
  return out;
}

/* Tiles from which `unit` could attack `target` after moving: any stoppable
   tile in its movement range whose distance to target is in weapon range. */
function attackPositions(g, units, unit, target) {
  const [rMin, rMax] = CLASSES[unit.cls].range;
  const reach = movementRange(g, units, unit);
  const spots = [];
  for (const node of reach.values()) {
    const d = manhattan(node.x, node.y, target.x, target.y);
    if (d >= rMin && d <= rMax) spots.push(node);
  }
  return spots;
}
