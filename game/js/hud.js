'use strict';
/* EMBERLINE COMMAND — HUD: top bar, left command panel (objectives, unit
   card, battle log), right intel panel (turn order, Emberline, morale,
   campaign), bottom ability bar. Registers clickable buttons into G.buttons. */

const Hud = (() => {
  const L = LAYOUT;
  const INK = '#f5e3c8';
  const DIM = '#c8a87e';
  const GOLD = '#ffd166';
  const PANEL = 'rgba(30,16,9,0.94)';
  const EDGE = 'rgba(255,170,90,0.45)';

  function panel(ctx, x, y, w, h) {
    ctx.fillStyle = PANEL;
    Render.rr(ctx, x, y, w, h, 9); ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  function heading(ctx, text, x, y, color) {
    ctx.fillStyle = color || GOLD;
    ctx.font = 'bold 14px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(text, x, y);
    ctx.strokeStyle = 'rgba(255,170,90,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 6);
    ctx.lineTo(x + ctx.measureText(text).width + 14, y + 6);
    ctx.stroke();
  }

  function bar(ctx, x, y, w, h, frac, color, label) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    Render.rr(ctx, x, y, w, h, 4); ctx.fill();
    ctx.fillStyle = color;
    if (frac > 0.01) { Render.rr(ctx, x, y, Math.max(6, w * Math.min(1, frac)), h, 4); ctx.fill(); }
    ctx.strokeStyle = 'rgba(255,220,180,0.35)';
    ctx.lineWidth = 1;
    Render.rr(ctx, x, y, w, h, 4); ctx.stroke();
    if (label) {
      ctx.font = 'bold 11px Verdana, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(20,10,4,0.85)';
      ctx.lineWidth = 3;
      ctx.strokeText(label, x + w / 2, y + h - 3);
      ctx.fillStyle = '#fff';
      ctx.fillText(label, x + w / 2, y + h - 3);
    }
  }

  function portrait(ctx, u, cx, cy, r) {
    const cls = CLASSES[u.cls];
    const player = u.side === 'player';
    ctx.fillStyle = player ? cls.dark : '#2c1e1e';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = player ? GOLD : '#ff5a3c';
    ctx.lineWidth = 2.2; ctx.stroke();
    ctx.fillStyle = player ? cls.color : '#c8a08a';
    ctx.font = `${Math.round(r * 1.15)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText(cls.icon, cx, cy + r * 0.42);
    if (!u.alive) {
      ctx.strokeStyle = 'rgba(255,60,40,0.9)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.7, cy - r * 0.7);
      ctx.lineTo(cx + r * 0.7, cy + r * 0.7);
      ctx.moveTo(cx + r * 0.7, cy - r * 0.7);
      ctx.lineTo(cx - r * 0.7, cy + r * 0.7);
      ctx.stroke();
    }
  }

  function drawTopBar(ctx, G) {
    panel(ctx, 4, 4, VIEW.W - 8, L.topH - 6);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ff8a4a';
    ctx.font = 'bold 25px Georgia, serif';
    ctx.fillText('♨ EMBERLINE', 16, 30);
    const titleW = ctx.measureText('♨ EMBERLINE').width;
    ctx.fillStyle = INK;
    ctx.font = 'bold 25px Georgia, serif';
    ctx.fillText('COMMAND', 16 + titleW + 10, 30);
    ctx.fillStyle = DIM;
    ctx.font = '12px Verdana, sans-serif';
    ctx.fillText('6 classes · 8 battles · 12 abilities · morale / flanking / height', 16, 48);

    const map = G.grid.mapDef;
    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    ctx.font = 'bold 20px Georgia, serif';
    ctx.fillText(map.name, 640, 28);
    ctx.fillStyle = DIM;
    ctx.font = '12px Verdana, sans-serif';
    ctx.fillText(map.sub, 640, 47);

    /* round + emberline counter */
    ctx.textAlign = 'right';
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 21px Georgia, serif';
    ctx.fillText('ROUND ' + G.round, 1008, 30);
    ctx.fillStyle = DIM;
    ctx.font = '12px Verdana, sans-serif';
    const safe = Math.max(0, G.grid.w - G.emberCol);
    ctx.fillText(safe + ' columns of safe ground left', 1008, 48);

    const turnsToBurn = G.round < map.emberFrom ? map.emberFrom - G.round : 0;
    ctx.fillStyle = 'rgba(70,20,6,0.95)';
    Render.rr(ctx, 1026, 9, 240, 42, 8); ctx.fill();
    ctx.strokeStyle = '#ff8a4a'; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb37e';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.fillText(turnsToBurn > 0
      ? `♨ EMBERLINE IN ${turnsToBurn} ROUND${turnsToBurn > 1 ? 'S' : ''}`
      : '♨ EMBERLINE ADVANCES', 1146, 28);
    ctx.fillStyle = '#ffd9b0';
    ctx.font = '11px Verdana, sans-serif';
    ctx.fillText('fire wall at column ' + G.emberCol + ' · 7 dmg if caught', 1146, 44);
  }

  function drawLeftPanel(ctx, G) {
    panel(ctx, 4, L.topH + 2, L.leftW - 8, L.bottomY - L.topH - 6);
    const x = 16;
    let y = L.topH + 28;
    heading(ctx, 'OBJECTIVE', x, y); y += 22;
    ctx.fillStyle = INK;
    ctx.font = '13.5px Verdana, sans-serif';
    const foesLeft = livingUnits(G.units, 'enemy').length;
    const heroesLeft = livingUnits(G.units, 'player').length;
    ctx.fillText((foesLeft === 0 ? '☑' : '☐') + ' Rout the Ashen Host', x, y); y += 19;
    ctx.fillStyle = DIM;
    ctx.fillText(`   enemies standing: ${foesLeft}`, x, y); y += 19;
    ctx.fillText(`   heroes standing: ${heroesLeft} of 6`, x, y); y += 19;
    ctx.fillText('☐ Keep everyone alive', x, y); y += 19;
    ctx.fillText('☐ Win before round 8', x, y); y += 26;

    /* selected / active unit card */
    const u = G.selected || G.activeUnit;
    heading(ctx, u && u.side === 'enemy' ? 'ENEMY INTEL' : 'UNIT CARD', x, y); y += 14;
    if (u) {
      const cls = CLASSES[u.cls];
      portrait(ctx, u, x + 30, y + 34, 27);
      ctx.textAlign = 'left';
      ctx.fillStyle = INK;
      ctx.font = 'bold 17px Georgia, serif';
      ctx.fillText(u.name, x + 66, y + 26);
      ctx.fillStyle = u.side === 'player' ? GOLD : '#ff8a6b';
      ctx.font = 'bold 12.5px Verdana, sans-serif';
      ctx.fillText((u.side === 'player' ? cls.name : u.title) + ' · Lv ' + u.level, x + 66, y + 44);
      ctx.fillStyle = DIM;
      ctx.font = '11.5px Verdana, sans-serif';
      ctx.fillText(cls.desc.split('.')[0] + '.', x + 66, y + 60);
      y += 76;
      bar(ctx, x, y, 200, 15, u.hp / u.maxHp, u.hp / u.maxHp > 0.35 ? '#7dd956' : '#ff5a3c',
        `HP ${Math.max(0, u.hp)} / ${u.maxHp}`);
      y += 26;
      const [rMin, rMax] = cls.range;
      const stats = [
        ['ATK', u.atk], ['DEF', effectiveDef(G, u)], ['MOVE', u.movePts],
        ['RANGE', rMin === rMax ? rMin : rMin + '-' + rMax], ['SPD', u.speed],
        ['KILLS', u.kills],
      ];
      stats.forEach(([label, val], i) => {
        const sx = x + (i % 3) * 68;
        const sy = y + Math.floor(i / 3) * 34;
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        Render.rr(ctx, sx, sy, 62, 30, 6); ctx.fill();
        ctx.strokeStyle = 'rgba(255,200,140,0.3)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = DIM;
        ctx.font = 'bold 9.5px Verdana, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, sx + 31, sy + 12);
        ctx.fillStyle = INK;
        ctx.font = 'bold 15px Georgia, serif';
        ctx.fillText(val + '', sx + 31, sy + 27);
      });
      y += 76;
      const tile = tileAt(G.grid, u.x, u.y);
      ctx.textAlign = 'left';
      ctx.fillStyle = DIM;
      ctx.font = '12px Verdana, sans-serif';
      if (tile) {
        const ter = TERRAIN[tile.terrain];
        ctx.fillText(`Standing on ${ter.name}` +
          (ter.def ? ` (def ${ter.def > 0 ? '+' : ''}${ter.def})` : '') +
          (ter.height ? ' ▲ high ground' : ''), x, y);
        y += 17;
      }
      const status = [];
      if (u.burning > 0) status.push('♨ burning');
      if (u.rooted > 0) status.push('⊕ rooted');
      if (u.shielded > 0) status.push('⛨ guarding');
      if (u.taunting > 0) status.push('♟ taunting');
      if (u.smoked > 0) status.push('☁ hidden');
      if (status.length) {
        ctx.fillStyle = '#ffb37e';
        ctx.fillText(status.join(' · '), x, y);
        y += 17;
      }
    } else {
      ctx.fillStyle = DIM;
      ctx.font = '13px Verdana, sans-serif';
      ctx.fillText('Click a hero to inspect.', x, y + 18);
      y += 44;
    }
    y += 8;
    heading(ctx, 'BATTLE LOG', x, y); y += 20;
    ctx.font = '11px Verdana, sans-serif';
    ctx.textAlign = 'left';
    const lines = G.log.slice(-9);
    for (const line of lines) {
      ctx.fillStyle = line.color || DIM;
      let text = line.text;
      while (ctx.measureText(text).width > 202 && text.length > 4) text = text.slice(0, -2);
      if (text !== line.text) text = text.trim() + '…';
      ctx.fillText(text, x, y);
      y += 16;
    }
  }

  function drawRightPanel(ctx, G) {
    panel(ctx, L.rightX + 4, L.topH + 2, VIEW.W - L.rightX - 8, L.bottomY - L.topH - 6);
    const x = L.rightX + 16;
    let y = L.topH + 28;
    heading(ctx, 'TURN ORDER', x, y); y += 16;
    /* upcoming activations, active first */
    const queue = G.turnQueue.slice(G.turnIndex, G.turnIndex + 8);
    queue.forEach((u, i) => {
      const ry = y + i * 34;
      if (i === 0) {
        ctx.fillStyle = 'rgba(255,180,90,0.18)';
        Render.rr(ctx, x - 6, ry - 2, 212, 32, 7); ctx.fill();
        ctx.strokeStyle = GOLD; ctx.lineWidth = 1.6; ctx.stroke();
      }
      portrait(ctx, u, x + 15, ry + 14, 13);
      ctx.textAlign = 'left';
      ctx.fillStyle = u.alive ? INK : '#7a6a58';
      ctx.font = (i === 0 ? 'bold ' : '') + '13.5px Verdana, sans-serif';
      ctx.fillText(u.name, x + 38, ry + 12);
      ctx.fillStyle = u.side === 'player' ? GOLD : '#ff8a6b';
      ctx.font = '11px Verdana, sans-serif';
      ctx.fillText((u.side === 'player' ? CLASSES[u.cls].name : u.title) +
        ' · SPD ' + u.speed, x + 38, ry + 26);
      /* mini hp */
      bar(ctx, x + 150, ry + 7, 52, 9, Math.max(0, u.hp) / u.maxHp,
        u.hp / u.maxHp > 0.35 ? '#7dd956' : '#ff5a3c');
    });
    y += Math.max(1, queue.length) * 34 + 16;

    heading(ctx, 'MORALE', x, y); y += 12;
    ctx.fillStyle = DIM;
    ctx.font = '11.5px Verdana, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Ember Knights', x, y + 10);
    bar(ctx, x + 96, y, 104, 13, G.morale / 100, '#ffb347', G.morale + '');
    y += 20;
    ctx.textAlign = 'left';
    ctx.fillStyle = DIM;
    ctx.font = '11.5px Verdana, sans-serif';
    ctx.fillText('Ashen Host', x, y + 10);
    bar(ctx, x + 96, y, 104, 13, G.enemyMorale / 100, '#ff5a3c', G.enemyMorale + '');
    y += 24;
    ctx.textAlign = 'left';
    ctx.fillStyle = DIM;
    ctx.font = '11px Verdana, sans-serif';
    ctx.fillText('75+ morale: +15% atk, +15% crit', x, y); y += 15;
    ctx.fillText('25- morale: -15% atk. Kills swing it.', x, y); y += 24;

    heading(ctx, 'CAMPAIGN — 8 BATTLES', x, y); y += 14;
    for (let i = 0; i < 8; i++) {
      const px = x + (i % 4) * 52;
      const py = y + Math.floor(i / 4) * 40;
      const done = i < G.battleIndex;
      const now = i === G.battleIndex;
      ctx.fillStyle = now ? 'rgba(255,180,90,0.3)' : 'rgba(0,0,0,0.4)';
      Render.rr(ctx, px, py, 46, 34, 7); ctx.fill();
      ctx.strokeStyle = now ? GOLD : 'rgba(255,200,140,0.35)';
      ctx.lineWidth = now ? 2.2 : 1.2; ctx.stroke();
      ctx.fillStyle = done ? '#7dd956' : now ? GOLD : DIM;
      ctx.font = 'bold 16px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(done ? '✓' : (i + 1) + '', px + 23, py + 23);
    }
    y += 88;
    ctx.textAlign = 'left';
    ctx.fillStyle = DIM;
    ctx.font = '11.5px Verdana, sans-serif';
    ctx.fillText('Score ' + G.score + ' · Renown ' + G.renown, x, y); y += 17;
    ctx.fillText('Flank +50% · Height +25%', x, y);
  }

  function drawBottomBar(ctx, G) {
    panel(ctx, 4, L.bottomY + 2, VIEW.W - 8, VIEW.H - L.bottomY - 6);
    G.buttons = [];
    const u = G.activeUnit;
    const playerTurn = G.phase === 'battle' && u && u.side === 'player' && !G.animating;
    ctx.textAlign = 'left';
    if (u && G.phase === 'battle') {
      portrait(ctx, u, 40, L.bottomY + 34, 22);
      ctx.textAlign = 'left';
      ctx.fillStyle = INK;
      ctx.font = 'bold 16px Georgia, serif';
      ctx.fillText(u.name, 72, L.bottomY + 28);
      ctx.fillStyle = u.side === 'player' ? GOLD : '#ff8a6b';
      ctx.font = '12px Verdana, sans-serif';
      ctx.fillText(u.side === 'player'
        ? (G.mode === 'move' ? 'choose a blue tile to move — or attack' :
           G.mode === 'attack' ? 'choose a red target' :
           G.mode === 'ability' ? 'choose a gold target' : 'your move, commander')
        : 'enemy is acting…', 72, L.bottomY + 47);
    } else {
      ctx.fillStyle = INK;
      ctx.font = 'bold 16px Georgia, serif';
      ctx.fillText(G.phase === 'deploy' ? 'DEPLOYMENT' : 'EMBERLINE COMMAND', 18, L.bottomY + 34);
    }

    /* action buttons */
    const defs = [];
    if (G.phase === 'deploy') {
      defs.push({ id: 'begin', label: '⚔ BEGIN BATTLE', sub: 'Enter', enabled: true, wide: 190 });
      defs.push({ id: 'autoDeploy', label: '⟳ Shuffle Formation', sub: 'R', enabled: true, wide: 200 });
    } else if (u && u.side === 'player') {
      const [abA, abB] = CLASS_ABILITIES[u.cls];
      defs.push({ id: 'attack', label: '⚔ Attack', sub: 'A · range ' + CLASSES[u.cls].range.join('-'),
                  enabled: playerTurn && !u.acted, active: G.mode === 'attack', wide: 150 });
      for (const [i, abId] of [abA, abB].entries()) {
        const ab = ABILITIES[abId];
        const cd = u.cooldowns[abId];
        defs.push({
          id: 'ability:' + abId,
          label: ab.icon + ' ' + ab.name,
          sub: (i + 1) + ' · ' + (cd > 0 ? 'cooldown ' + cd : ab.desc.split('.')[0]),
          enabled: playerTurn && !u.acted && cd <= 0,
          active: G.mode === 'ability' && G.pendingAbility === abId,
          wide: 224,
        });
      }
      defs.push({ id: 'wait', label: '⏳ Wait', sub: 'Space · end activation',
                  enabled: playerTurn, wide: 150 });
    }
    let bx = 300;
    for (const d of defs) {
      const by = L.bottomY + 10;
      const bh = 48;
      ctx.fillStyle = d.active ? 'rgba(255,180,90,0.42)' : d.enabled ? 'rgba(90,48,20,0.95)' : 'rgba(40,28,20,0.8)';
      Render.rr(ctx, bx, by, d.wide, bh, 9); ctx.fill();
      ctx.strokeStyle = d.active ? GOLD : d.enabled ? EDGE : 'rgba(160,130,100,0.3)';
      ctx.lineWidth = d.active ? 2.6 : 1.6; ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = d.enabled ? INK : '#8a7a66';
      ctx.font = 'bold 16.5px Georgia, serif';
      ctx.fillText(d.label, bx + d.wide / 2, by + 22);
      ctx.fillStyle = d.enabled ? DIM : '#6e6050';
      ctx.font = '11px Verdana, sans-serif';
      let sub = d.sub;
      while (ctx.measureText(sub).width > d.wide - 16 && sub.length > 4) sub = sub.slice(0, -2);
      if (sub !== d.sub) sub = sub.trim() + '…';
      ctx.fillText(sub, bx + d.wide / 2, by + 39);
      if (d.enabled) G.buttons.push({ id: d.id, x: bx, y: by, w: d.wide, h: bh });
      bx += d.wide + 12;
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = DIM;
    ctx.font = '11.5px Verdana, sans-serif';
    ctx.fillText('A attack · 1/2 abilities', VIEW.W - 16, L.bottomY + 26);
    ctx.fillText('Space wait · M mute', VIEW.W - 16, L.bottomY + 44);
  }

  function draw(ctx, G) {
    drawTopBar(ctx, G);
    drawLeftPanel(ctx, G);
    drawRightPanel(ctx, G);
    drawBottomBar(ctx, G);
  }

  return { draw, panel, heading, bar, portrait, INK, DIM, GOLD };
})();
