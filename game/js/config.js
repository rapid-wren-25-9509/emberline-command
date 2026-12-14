'use strict';
/* EMBERLINE COMMAND — static game data: classes, abilities, terrain, maps, palettes.
   One job: every number and name the rest of the game reads. No logic lives here. */

const VIEW = { W: 1280, H: 720 };
/* Layout: top HUD, left command panel, right intel panel, bottom ability bar,
   zoomed grid viewport in the middle (12x9 cells of 66px = large readable units). */
const LAYOUT = {
  topH: 58,
  leftW: 236,
  rightX: 1044,
  bottomY: 650,
  gridX: 236,
  gridY: 58,
  cell: 66,
  cols: 12,
  rows: 9,
};
LAYOUT.gridW = LAYOUT.cell * LAYOUT.cols;   // 792
LAYOUT.gridH = LAYOUT.cell * LAYOUT.rows;   // 594 -> ends at 652, bottom bar overlaps 2px trim
LAYOUT.gridH = 592;

const TERRAIN = {
  plain:  { name: 'Ashfield',  move: 1, def: 0,  height: 0, glyph: '' },
  forest: { name: 'Cinderwood', move: 2, def: 2, height: 0, glyph: '♣' },
  hill:   { name: 'High Ground', move: 2, def: 1, height: 1, glyph: '▲' },
  marsh:  { name: 'Ember Marsh', move: 3, def: -1, height: 0, glyph: '≈' },
  ruins:  { name: 'Ruins',     move: 2, def: 3, height: 0, glyph: '⌂' },
  rock:   { name: 'Basalt',    move: 99, def: 0, height: 0, glyph: '◆' },
  ember:  { name: 'Emberline', move: 1, def: 0,  height: 0, glyph: '♨' },
};

/* Six classes. range: [min, max] attack distance (Manhattan). speed drives turn order. */
const CLASSES = {
  blade:  { name: 'Blade',  icon: '⚔', hp: 34, atk: 11, def: 4, move: 4, range: [1, 1], speed: 7,
            color: '#ffb347', dark: '#8a4b12', desc: 'Frontline duelist. Cleave crowds, rally the line.' },
  lancer: { name: 'Lancer', icon: '♞', hp: 30, atk: 10, def: 3, move: 5, range: [1, 2], speed: 8,
            color: '#7fd4ff', dark: '#1d5f86', desc: 'Reach weapon. Charges through the gap.' },
  archer: { name: 'Archer', icon: '➶', hp: 22, atk: 9,  def: 1, move: 4, range: [2, 4], speed: 6,
            color: '#a8e063', dark: '#3f6b1d', desc: 'Longbow. Pins runners, volleys clusters.' },
  pyro:   { name: 'Pyro',   icon: '♨', hp: 21, atk: 12, def: 1, move: 4, range: [1, 3], speed: 5,
            color: '#ff6b4a', dark: '#8c2410', desc: 'Fire caller. Splash damage, walls of flame.' },
  warden: { name: 'Warden', icon: '⛨', hp: 44, atk: 8,  def: 7, move: 3, range: [1, 1], speed: 4,
            color: '#e8dcc0', dark: '#6e5c33', desc: 'Living shield. Taunts, guards allies.' },
  scout:  { name: 'Scout',  icon: '✦', hp: 24, atk: 9,  def: 2, move: 6, range: [1, 1], speed: 10,
            color: '#d98cff', dark: '#5e2a86', desc: 'Fastest blade. Backstabs, smoke screens.' },
};
const CLASS_ORDER = ['blade', 'lancer', 'archer', 'pyro', 'warden', 'scout'];

/* Twelve abilities, two per class. kind: how targeting works.
   dmgMul multiplies attack; cd = cooldown in that unit's turns. */
const ABILITIES = {
  cleave:    { name: 'Cleave',       icon: '⚔', cls: 'blade',  kind: 'adjacentAll', cd: 3, dmgMul: 0.8,
               desc: 'Hit every adjacent enemy for 80% damage.' },
  rally:     { name: 'Rally',        icon: '⚑', cls: 'blade',  kind: 'self',        cd: 4,
               desc: '+18 morale, heal allies around you for 6.' },
  charge:    { name: 'Charge',       icon: '»', cls: 'lancer', kind: 'charge',      cd: 3, dmgMul: 1.4,
               desc: 'Dash in a line and strike for 140% damage.' },
  impale:    { name: 'Impale',       icon: '†', cls: 'lancer', kind: 'target',      cd: 3, dmgMul: 1.3,
               desc: 'Piercing strike: ignores half their defence.' },
  volley:    { name: 'Volley',       icon: '☄', cls: 'archer', kind: 'aoe',         cd: 4, dmgMul: 0.9, radius: 1,
               desc: 'Rain arrows on a 3x3 area at range 2-4.' },
  pinning:   { name: 'Pinning Shot', icon: '⊕', cls: 'archer', kind: 'target',      cd: 3, dmgMul: 0.7,
               desc: 'Damage and root the target for a turn.' },
  fireball:  { name: 'Fireball',     icon: '☀', cls: 'pyro',   kind: 'aoe',         cd: 3, dmgMul: 1.1, radius: 1,
               desc: 'Explosive 3x3 fire at range 1-3. Burns.' },
  emberwall: { name: 'Ember Wall',   icon: '▦', cls: 'pyro',   kind: 'tile',        cd: 4,
               desc: 'Raise a burning tile that hurts who stands in it.' },
  shieldwall:{ name: 'Shield Wall',  icon: '⛨', cls: 'warden', kind: 'self',        cd: 4,
               desc: '+6 defence and guard adjacent allies this round.' },
  taunt:     { name: 'Taunt',        icon: '♟', cls: 'warden', kind: 'self',        cd: 3,
               desc: 'Enemies near you must attack you next turn.' },
  backstab:  { name: 'Backstab',     icon: '✦', cls: 'scout',  kind: 'target',      cd: 3, dmgMul: 1.6,
               desc: '160% damage. Double bonus when flanking.' },
  smoke:     { name: 'Smoke Bomb',   icon: '☁', cls: 'scout',  kind: 'self',        cd: 4,
               desc: 'Vanish: +40% evade, move again after acting.' },
};
const CLASS_ABILITIES = {
  blade: ['cleave', 'rally'], lancer: ['charge', 'impale'], archer: ['volley', 'pinning'],
  pyro: ['fireball', 'emberwall'], warden: ['shieldwall', 'taunt'], scout: ['backstab', 'smoke'],
};

/* Enemy titles per class — the Ashen Host. */
const ENEMY_TITLES = {
  blade: 'Ash Reaver', lancer: 'Cinder Lancer', archer: 'Soot Archer',
  pyro: 'Flame Cultist', warden: 'Obsidian Guard', scout: 'Smoke Wraith',
};
const HERO_NAMES = {
  blade: 'Ser Kael', lancer: 'Mira Voss', archer: 'Tobin Ash', pyro: 'Sister Pyre',
  warden: 'Bram Holt', scout: 'Wren Quick',
};
const ENEMY_NAMES = ['Vex', 'Morra', 'Karg', 'Sable', 'Odo', 'Rusk', 'Hessa', 'Thane',
                     'Ivo', 'Grimm', 'Pell', 'Nyx', 'Orin', 'Vasha', 'Dain', 'Murk'];

/* Eight campaign maps. Rows are strings: . plain, f forest, h hill, m marsh,
   r ruins, # rock. Player deploys on the left columns, enemy holds the right.
   The Emberline starts off-map left and advances one column per round from
   round `emberFrom`. Palette tints terrain + sky glow per battle. */
const MAPS = [
  { name: 'Ashfield Crossing', sub: 'Battle 1 of 8 — first contact', emberFrom: 3,
    palette: { sky: '#2a1408', plain: '#6b4a2a', plain2: '#5d3f23', forest: '#3d4a22', hill: '#7d5a33',
               marsh: '#4a3a20', ruins: '#5c5148', rock: '#3a3330', accent: '#ffb347' },
    rows: [
      '....f.....f...',
      '..h....##.....',
      '....f......f..',
      '.f....mm......',
      '......mm...h..',
      '..r......f....',
      '....h....##...',
      '.f......f.....',
      '.....r.....h..',
      '...f......f...',
    ],
    enemy: ['blade', 'blade', 'archer', 'scout', 'warden'] },
  { name: 'Cinderwood Ambush', sub: 'Battle 2 of 8 — the trees remember', emberFrom: 3,
    palette: { sky: '#101a0c', plain: '#4c5527', plain2: '#414b21', forest: '#2c3d1a', hill: '#5d6136',
               marsh: '#33402a', ruins: '#55504a', rock: '#33302c', accent: '#a8e063' },
    rows: [
      '.f.f....f.f...',
      '..f..h....f...',
      'f....f..#..f..',
      '...ff....f....',
      '.h...mm...ff..',
      '....f.mm......',
      '..f.....h..f..',
      '.f..#....f....',
      '....f..r...f..',
      '.f....f....h..',
    ],
    enemy: ['scout', 'archer', 'blade', 'archer', 'scout', 'warden'] },
  { name: 'The Sunken Causeway', sub: 'Battle 3 of 8 — hold the marsh road', emberFrom: 2,
    palette: { sky: '#0c1a1c', plain: '#3f5a52', plain2: '#36504a', forest: '#2a4438', hill: '#52705f',
               marsh: '#274b4f', ruins: '#4e5a58', rock: '#2e3838', accent: '#7fd4ff' },
    rows: [
      '...mm....mm...',
      '.h..mm..h.....',
      '....mm....##..',
      '..f....mm.....',
      '......mm...f..',
      '.r....mm......',
      '....h.mm..r...',
      '..mm......mm..',
      '.f..mm..f.....',
      '....mm....h...',
    ],
    enemy: ['lancer', 'blade', 'pyro', 'archer', 'warden', 'blade'] },
  { name: 'Ruins of Vhal', sub: 'Battle 4 of 8 — old stones, new fire', emberFrom: 2,
    palette: { sky: '#1a1226', plain: '#55486b', plain2: '#4a3e5e', forest: '#36402e', hill: '#66587f',
               marsh: '#3c3550', ruins: '#6b5f7a', rock: '#3d3549', accent: '#d98cff' },
    rows: [
      '..r....r....r.',
      '....##....f...',
      '.f...r....h...',
      '...h....r.....',
      '..r..##....r..',
      '......r.......',
      '.h....r...##..',
      '...f.....r....',
      '..r...h....f..',
      '....r....r....',
    ],
    enemy: ['warden', 'pyro', 'blade', 'lancer', 'archer', 'pyro'] },
  { name: 'High Ground of Embers', sub: 'Battle 5 of 8 — take the hill or burn', emberFrom: 2,
    palette: { sky: '#26100a', plain: '#71502e', plain2: '#634628', forest: '#45502a', hill: '#8a6a3d',
               marsh: '#503d24', ruins: '#5f5348', rock: '#40362e', accent: '#ffcf6b' },
    rows: [
      '....h....h....',
      '..h.hh..h.....',
      '...hhh....f...',
      '.f..h...hh....',
      '.....hhh......',
      '..h...h...h...',
      '....hhh...f...',
      '.h..h....hh...',
      '...f..h.......',
      '....h....h..r.',
    ],
    enemy: ['archer', 'archer', 'lancer', 'blade', 'warden', 'scout', 'pyro'] },
  { name: 'The Emberline Narrows', sub: 'Battle 6 of 8 — nowhere left to run', emberFrom: 1,
    palette: { sky: '#2b0d06', plain: '#6e3d24', plain2: '#60351f', forest: '#403d20', hill: '#7f4f2c',
               marsh: '#4c2f1c', ruins: '#5a4a3e', rock: '#3c2c24', accent: '#ff8a4a' },
    rows: [
      '..##......##..',
      '....f..f......',
      '.h....##...h..',
      '...r......r...',
      '..f...mm...f..',
      '......mm......',
      '.h...r....h...',
      '....f..f..##..',
      '..##......##..',
      '.....h..h.....',
    ],
    enemy: ['blade', 'lancer', 'pyro', 'scout', 'archer', 'warden', 'blade'] },
  { name: 'Cathedral of Cinders', sub: 'Battle 7 of 8 — the cult makes its stand', emberFrom: 2,
    palette: { sky: '#140f24', plain: '#4a4266', plain2: '#403959', forest: '#2e3a34', hill: '#5c5280',
               marsh: '#38304e', ruins: '#655a85', rock: '#37304d', accent: '#b79cff' },
    rows: [
      '..r..r..r..r..',
      '....##..##....',
      '.f...r..r...f.',
      '...h......h...',
      '..r..####..r..',
      '......##......',
      '.h...r..r...h.',
      '...f......f...',
      '..r..r..r..r..',
      '....h....h....',
    ],
    enemy: ['pyro', 'pyro', 'warden', 'blade', 'archer', 'lancer', 'scout'] },
  { name: 'Heart of the Emberline', sub: 'Battle 8 of 8 — end the burning', emberFrom: 1,
    palette: { sky: '#300a04', plain: '#74381e', plain2: '#66311a', forest: '#453a1e', hill: '#8a4f28',
               marsh: '#522c18', ruins: '#5f4636', rock: '#422a20', accent: '#ff6b4a' },
    rows: [
      '.h..f....f..h.',
      '...##.hh.##...',
      '..f..hhhh..f..',
      '.r...hhhh...r.',
      '....h.##.h....',
      '....h.##.h....',
      '.r...hhhh...r.',
      '..f..hhhh..f..',
      '...##.hh.##...',
      '.h..f....f..h.',
    ],
    enemy: ['warden', 'blade', 'pyro', 'lancer', 'archer', 'scout', 'blade', 'pyro'] },
];
const TERRAIN_CHARS = { '.': 'plain', f: 'forest', h: 'hill', m: 'marsh', r: 'ruins', '#': 'rock' };

const PLAYER_SQUAD = ['blade', 'lancer', 'archer', 'pyro', 'warden', 'scout'];

const GRADE_BANDS = [
  { grade: 'S', min: 900, label: 'Legend of the Emberline' },
  { grade: 'A', min: 700, label: 'Ember Captain' },
  { grade: 'B', min: 480, label: 'Line Holder' },
  { grade: 'C', min: 0,   label: 'Ash Survivor' },
];
