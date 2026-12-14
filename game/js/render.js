'use strict';
/* EMBERLINE COMMAND — battlefield rendering: zoomed grid, detailed terrain,
   the Emberline fire wall, large class sprites, highlights, particles,
   damage floaters, projectiles and centre callouts. */

const Render = (() => {
  const L = LAYOUT;

  function tilePx(G, tx, ty) {
    return {
      x: L.gridX + (tx - G.cam.x) * L.cell,
      y: L.gridY + (ty - G.cam.y) * L.cell,
    };
  }
  function unitPx(G, u) {
    const p = tilePx(G, u.px, u.py);
    return { x: p.x + L.cell / 2, y: p.y + L.cell / 2 };
  }

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawBackdrop(ctx, G, t, staticOnly) {
    const pal = G.grid.mapDef.palette;
    const grad = ctx.createLinearGradient(0, 0, 0, VIEW.H);
    grad.addColorStop(0, pal.sky);
    grad.addColorStop(0.55, '#180c07');
    grad.addColorStop(1, '#0d0605');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW.W, VIEW.H);
    /* distant burning ridge silhouette behind the grid */
    ctx.save();
    ctx.beginPath();
    ctx.rect(L.gridX, L.gridY, L.gridW, L.gridH);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,90,40,0.10)';
    ctx.beginPath();
    ctx.moveTo(L.gridX, L.gridY + 90);
    for (let i = 0; i <= 12; i++) {
      const x = L.gridX + (L.gridW / 12) * i;
      const y = L.gridY + 46 + Math.sin(i * 1.7 + 2) * 26 + (i % 3) * 9;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(L.gridX + L.gridW, L.gridY);
    ctx.lineTo(L.gridX, L.gridY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    if (staticOnly) return;
    drawEmberDrift(ctx, t);
  }

  function drawEmberDrift(ctx, t) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(L.gridX, L.gridY, L.gridW, L.gridH);
    ctx.clip();
    /* drifting embers */
    for (let i = 0; i < 46; i++) {
      const ex = L.gridX + ((i * 173 + t * (14 + (i % 5) * 6)) % L.gridW);
      const ey = L.gridY + L.gridH - ((i * 97 + t * (22 + (i % 7) * 5)) % L.gridH);
      const a = 0.25 + 0.55 * Math.abs(Math.sin(t * 2 + i));
      ctx.fillStyle = `rgba(255,${140 + (i % 4) * 24},60,${a})`;
      ctx.beginPath();
      ctx.arc(ex, ey, 1.4 + (i % 3) * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawTree(ctx, cx, cy, s, dark) {
    ctx.fillStyle = '#2c1c10';
    ctx.fillRect(cx - 2 * s, cy - 4 * s, 4 * s, 8 * s);
    for (let i = 0; i < 3; i++) {
      const w = (15 - i * 3.4) * s;
      const y = cy - 4 * s - i * 9 * s;
      ctx.fillStyle = i % 2 ? dark : '#22351a';
      ctx.beginPath();
      ctx.moveTo(cx - w, y);
      ctx.lineTo(cx, y - 13 * s);
      ctx.lineTo(cx + w, y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,140,60,0.5)';
    ctx.beginPath();
    ctx.arc(cx + 5 * s, cy - 16 * s, 1.8 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawTile(ctx, G, tile, t) {
    const pal = G.grid.mapDef.palette;
    const p = tilePx(G, tile.x, tile.y);
    const c = L.cell;
    if (p.x + c < L.gridX || p.y + c < L.gridY || p.x > L.gridX + L.gridW || p.y > L.gridY + L.gridH) return;
    const checker = (tile.x + tile.y) % 2 === 0;
    let base = checker ? pal.plain : pal.plain2;
    if (tile.terrain === 'forest') base = pal.forest;
    if (tile.terrain === 'hill') base = pal.hill;
    if (tile.terrain === 'marsh') base = pal.marsh;
    if (tile.terrain === 'ruins') base = pal.ruins;
    if (tile.terrain === 'rock') base = pal.rock;
    ctx.fillStyle = base;
    ctx.fillRect(p.x, p.y, c, c);
    /* worn texture speckles, stable per tile */
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    const d1 = tile.decor, d2 = tile.decor2;
    ctx.fillRect(p.x + 6 + d1 * 44, p.y + 8 + d2 * 40, 7, 3);
    ctx.fillRect(p.x + 10 + d2 * 40, p.y + 14 + d1 * 38, 5, 3);
    ctx.fillStyle = 'rgba(255,220,170,0.07)';
    ctx.fillRect(p.x + 8 + d2 * 42, p.y + 6 + d1 * 44, 6, 2);

    const cx = p.x + c / 2, cy = p.y + c / 2;
    if (tile.terrain === 'forest') {
      drawTree(ctx, cx - 14, cy + 16, 1.05, '#1c2c14');
      drawTree(ctx, cx + 13, cy + 18, 0.9, '#24381a');
      drawTree(ctx, cx + 1, cy + 8, 0.75, '#1c2c14');
    } else if (tile.terrain === 'hill') {
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(cx - 18 + i * 5, cy + 12 - i * 11);
        ctx.lineTo(cx, cy - 2 - i * 11);
        ctx.lineTo(cx + 18 - i * 5, cy + 12 - i * 11);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,230,180,0.85)';
      ctx.font = 'bold 15px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('▲', cx, p.y + 17);
    } else if (tile.terrain === 'marsh') {
      ctx.fillStyle = 'rgba(70,160,170,0.4)';
      ctx.beginPath();
      ctx.ellipse(cx - 8, cy + 6, 17, 8, 0.2, 0, Math.PI * 2);
      ctx.ellipse(cx + 12, cy - 8, 13, 6, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(190,240,230,0.5)';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        const rx = cx - 16 + i * 14 + d1 * 5;
        ctx.beginPath();
        ctx.moveTo(rx, cy + 16);
        ctx.quadraticCurveTo(rx + 3, cy + 2, rx + 6, cy - 6 - d2 * 6);
        ctx.stroke();
      }
    } else if (tile.terrain === 'ruins') {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(p.x + 8, p.y + c - 14, c - 16, 6);
      for (const [ox, hh] of [[14, 30], [30, 20], [46, 26]]) {
        ctx.fillStyle = '#8d8272';
        ctx.fillRect(p.x + ox, p.y + c - 12 - hh, 9, hh);
        ctx.fillStyle = '#a89a84';
        ctx.fillRect(p.x + ox - 2, p.y + c - 14 - hh, 13, 5);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(p.x + ox + 5, p.y + c - 12 - hh, 4, hh);
      }
    } else if (tile.terrain === 'rock') {
      ctx.fillStyle = '#241f1d';
      ctx.beginPath();
      ctx.moveTo(cx - 24, cy + 22);
      ctx.lineTo(cx - 12, cy - 18);
      ctx.lineTo(cx + 2, cy - 26);
      ctx.lineTo(cx + 20, cy - 6);
      ctx.lineTo(cx + 24, cy + 22);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#3d3532';
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy - 18);
      ctx.lineTo(cx + 2, cy - 26);
      ctx.lineTo(cx + 8, cy + 22);
      ctx.lineTo(cx - 6, cy + 22);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,110,50,0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 2, cy - 20);
      ctx.lineTo(cx + 3, cy - 4);
      ctx.lineTo(cx - 1, cy + 12);
      ctx.stroke();
    }
    /* pyro ember wall tile */
    if (tile.emberWall > 0) drawFlames(ctx, p.x, p.y, c, t, tile.decor * 9, 0.75);
    /* grid line */
    ctx.strokeStyle = 'rgba(0,0,0,0.38)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(p.x + 0.7, p.y + 0.7, c - 1.4, c - 1.4);
    ctx.strokeStyle = 'rgba(255,225,190,0.06)';
    ctx.strokeRect(p.x + 2.2, p.y + 2.2, c - 4.4, c - 4.4);
  }

  function drawFlames(ctx, x, y, c, t, seed, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const baseY = y + c;
    for (let i = 0; i < 5; i++) {
      const fx = x + 6 + i * (c - 12) / 4;
      const fh = c * (0.55 + 0.4 * Math.abs(Math.sin(t * 6 + seed + i * 1.7)));
      const sway = Math.sin(t * 5 + seed + i * 2.3) * 5;
      const grad = ctx.createLinearGradient(0, baseY, 0, baseY - fh);
      grad.addColorStop(0, 'rgba(255,70,20,0.95)');
      grad.addColorStop(0.55, 'rgba(255,140,30,0.9)');
      grad.addColorStop(1, 'rgba(255,220,90,0.15)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(fx - 9, baseY);
      ctx.quadraticCurveTo(fx - 7, baseY - fh * 0.6, fx + sway, baseY - fh);
      ctx.quadraticCurveTo(fx + 7, baseY - fh * 0.6, fx + 9, baseY);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawEmberline(ctx, G, t) {
    const c = L.cell;
    /* burned columns: charred ground + full flame wall */
    for (let x = 0; x < G.emberCol; x++) {
      for (let y = 0; y < G.grid.h; y++) {
        const p = tilePx(G, x, y);
        if (p.x + c < L.gridX || p.x > L.gridX + L.gridW) continue;
        ctx.fillStyle = 'rgba(24,10,6,0.88)';
        ctx.fillRect(p.x, p.y, c, c);
        drawFlames(ctx, p.x, p.y, c, t, x * 3 + y * 1.3, x === G.emberCol - 1 ? 1 : 0.55);
      }
    }
    /* the advancing front: bright wall edge + glow into the safe side */
    if (G.emberCol > 0) {
      const fx = L.gridX + (G.emberCol - G.cam.x) * c;
      if (fx > L.gridX - 60 && fx < L.gridX + L.gridW + 60) {
        const glow = ctx.createLinearGradient(fx - 10, 0, fx + 90, 0);
        glow.addColorStop(0, 'rgba(255,100,30,0.4)');
        glow.addColorStop(1, 'rgba(255,100,30,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(fx - 10, L.gridY, 100, L.gridH);
        ctx.fillStyle = 'rgba(255,190,80,0.9)';
        ctx.fillRect(fx - 2, L.gridY, 4, L.gridH);
      }
    }
    /* next column to burn: pulsing warning */
    if (G.emberCol < G.grid.w && G.phase === 'battle') {
      const pulse = 0.16 + 0.14 * Math.sin(t * 5);
      for (let y = 0; y < G.grid.h; y++) {
        const p = tilePx(G, G.emberCol, y);
        if (p.x + c < L.gridX || p.x > L.gridX + L.gridW) continue;
        ctx.fillStyle = `rgba(255,80,30,${pulse})`;
        ctx.fillRect(p.x, p.y, c, c);
      }
      const p = tilePx(G, G.emberCol, 0);
      if (p.x > L.gridX - c && p.x < L.gridX + L.gridW) {
        ctx.save();
        ctx.translate(p.x + c / 2, L.gridY + 16);
        ctx.fillStyle = 'rgba(60,14,4,0.92)';
        rr(ctx, -52, -13, 104, 26, 7); ctx.fill();
        ctx.strokeStyle = '#ff8a4a'; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.fillStyle = '#ffd9b0';
        ctx.font = 'bold 13px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText('♨ BURNS NEXT', 0, 5);
        ctx.restore();
      }
    }
  }

  function drawHighlights(ctx, G, t) {
    const c = L.cell;
    const hl = G.highlights;
    if (!hl) return;
    const paint = (tiles, fill, stroke) => {
      for (const tile of tiles) {
        const p = tilePx(G, tile.x, tile.y);
        ctx.fillStyle = fill;
        ctx.fillRect(p.x + 2, p.y + 2, c - 4, c - 4);
        if (stroke) {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 2;
          ctx.strokeRect(p.x + 2.5, p.y + 2.5, c - 5, c - 5);
        }
      }
    };
    if (hl.move) paint(hl.move, 'rgba(90,200,255,0.30)', 'rgba(140,225,255,0.75)');
    if (hl.attack) paint(hl.attack, 'rgba(255,70,50,0.26)', 'rgba(255,120,90,0.85)');
    if (hl.ability) paint(hl.ability, 'rgba(255,190,60,0.36)', 'rgba(255,215,110,0.95)');
    if (hl.deploy) paint(hl.deploy, 'rgba(120,255,170,0.28)', 'rgba(150,255,195,0.8)');
    /* path preview dots */
    if (hl.path && hl.path.length > 1) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (const step of hl.path.slice(1)) {
        const p = tilePx(G, step.x, step.y);
        ctx.beginPath();
        ctx.arc(p.x + c / 2, p.y + c / 2, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    /* hover tile */
    if (G.hover && G.phase === 'battle') {
      const p = tilePx(G, G.hover.x, G.hover.y);
      ctx.strokeStyle = `rgba(255,240,200,${0.65 + 0.3 * Math.sin(t * 6)})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(p.x + 2, p.y + 2, c - 4, c - 4);
    }
  }

  /* ---- unit sprites: big, class-readable figures ~1.35 cells tall ---- */
  function drawUnit(ctx, G, u, t) {
    const c = L.cell;
    const centre = unitPx(G, u);
    const bob = Math.sin(t * 2.6 + u.bobSeed) * 2;
    let lx = 0, ly = 0;
    if (u.lunge > 0) {
      const k = Math.sin((0.32 - u.lunge) / 0.32 * Math.PI) * 16;
      lx = u.lungeDir.x * k; ly = u.lungeDir.y * k * 0.6;
    }
    const x = centre.x + lx;
    const groundY = centre.y + c * 0.42;
    const y = groundY + bob + ly;
    const player = u.side === 'player';
    const cls = CLASSES[u.cls];
    const main = player ? cls.color : '#4a3a3a';
    const dark = player ? cls.dark : '#241a1a';
    const trim = player ? '#ffd166' : '#ff5a3c';
    const dim = u.acted && G.phase === 'battle' && G.activeUnit !== u;

    ctx.save();
    if (dim) ctx.globalAlpha = 0.62;

    /* base ring */
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(centre.x, groundY + 4, 24, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = player ? 'rgba(255,209,102,0.95)' : 'rgba(255,90,60,0.95)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(centre.x, groundY + 4, 24, 8, 0, 0, Math.PI * 2);
    ctx.stroke();

    /* active unit marker */
    if (G.activeUnit === u && G.phase === 'battle') {
      const pulse = 1 + Math.sin(t * 6) * 0.08;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(centre.x, groundY + 4, 29 * pulse, 10 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      const ay = y - 104 + Math.sin(t * 6) * 4;
      ctx.beginPath();
      ctx.moveTo(x - 9, ay);
      ctx.lineTo(x + 9, ay);
      ctx.lineTo(x, ay + 13);
      ctx.closePath();
      ctx.fill();
    }

    const f = u.facing;
    /* cloak / body */
    const bodyGrad = ctx.createLinearGradient(x, y - 78, x, y);
    bodyGrad.addColorStop(0, main);
    bodyGrad.addColorStop(1, dark);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(x - 17, y);
    ctx.quadraticCurveTo(x - 19, y - 44, x - 11, y - 62);
    ctx.lineTo(x + 11, y - 62);
    ctx.quadraticCurveTo(x + 19, y - 44, x + 17, y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    /* chest trim + belt */
    ctx.fillStyle = trim;
    ctx.fillRect(x - 11, y - 58, 22, 5);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(x - 14, y - 26, 28, 6);
    ctx.fillStyle = trim;
    ctx.fillRect(x - 4, y - 26, 8, 6);

    /* head: hood or helm by class */
    const hy = y - 72;
    ctx.fillStyle = player ? '#f2c49b' : '#9a8a7a';
    ctx.beginPath();
    ctx.arc(x, hy, 11, 0, Math.PI * 2);
    ctx.fill();
    if (u.cls === 'warden' || u.cls === 'blade') {
      /* steel helm with crest */
      ctx.fillStyle = player ? '#c9d4e0' : '#3c3436';
      ctx.beginPath();
      ctx.arc(x, hy - 2, 12.5, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(x - 12.5, hy - 4, 25, 5);
      ctx.fillStyle = trim;
      ctx.beginPath();
      ctx.moveTo(x - 3, hy - 14);
      ctx.quadraticCurveTo(x + 10 * f, hy - 24, x + 16 * f, hy - 12);
      ctx.quadraticCurveTo(x + 6 * f, hy - 13, x + 3, hy - 12);
      ctx.closePath();
      ctx.fill();
    } else {
      /* hood */
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(x - 13, hy + 8);
      ctx.quadraticCurveTo(x - 14, hy - 16, x, hy - 17);
      ctx.quadraticCurveTo(x + 14, hy - 16, x + 13, hy + 8);
      ctx.quadraticCurveTo(x + 6, hy + 2, x, hy + 3);
      ctx.quadraticCurveTo(x - 6, hy + 2, x - 13, hy + 8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = trim;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, hy - 1, 10.5, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
    }
    /* eyes */
    ctx.fillStyle = player ? '#241408' : '#ff3b2f';
    ctx.beginPath();
    ctx.arc(x - 4 + f * 2, hy + 1, player ? 1.7 : 2.1, 0, Math.PI * 2);
    ctx.arc(x + 4 + f * 2, hy + 1, player ? 1.7 : 2.1, 0, Math.PI * 2);
    ctx.fill();

    /* class weapon, drawn big on the facing side */
    ctx.save();
    ctx.translate(x + 15 * f, y - 44);
    ctx.scale(f, 1);
    ctx.lineCap = 'round';
    if (u.cls === 'blade') {
      ctx.strokeStyle = '#e8eef4'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(20, -30); ctx.stroke();
      ctx.strokeStyle = trim; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-6, 2); ctx.lineTo(7, 9); ctx.stroke();
    } else if (u.cls === 'lancer') {
      ctx.strokeStyle = '#8a5a30'; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.moveTo(-8, 22); ctx.lineTo(16, -42); ctx.stroke();
      ctx.fillStyle = '#e8eef4';
      ctx.beginPath();
      ctx.moveTo(16, -54); ctx.lineTo(21, -38); ctx.lineTo(11, -38);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = trim;
      ctx.beginPath();
      ctx.moveTo(14, -40); ctx.lineTo(30, -32); ctx.lineTo(15, -28);
      ctx.closePath(); ctx.fill();
    } else if (u.cls === 'archer') {
      ctx.strokeStyle = '#7a4a22'; ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(6, -8, 24, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.6;
      const bx = 6 + Math.cos(Math.PI * 0.42) * 24;
      ctx.beginPath();
      ctx.moveTo(bx, -8 - Math.sin(Math.PI * 0.42) * 24);
      ctx.lineTo(bx - 7, -8);
      ctx.lineTo(bx, -8 + Math.sin(Math.PI * 0.42) * 24);
      ctx.stroke();
      ctx.strokeStyle = '#d8c9a8'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(bx - 7, -8); ctx.lineTo(bx + 16, -8); ctx.stroke();
    } else if (u.cls === 'pyro') {
      ctx.strokeStyle = '#5a3a20'; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.moveTo(0, 24); ctx.lineTo(6, -34); ctx.stroke();
      const fl = 1 + Math.sin(t * 9 + u.bobSeed) * 0.18;
      const fg = ctx.createRadialGradient(7, -42, 2, 7, -42, 15 * fl);
      fg.addColorStop(0, 'rgba(255,240,180,1)');
      fg.addColorStop(0.45, 'rgba(255,150,50,0.95)');
      fg.addColorStop(1, 'rgba(255,70,20,0)');
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.arc(7, -42, 15 * fl, 0, Math.PI * 2); ctx.fill();
    } else if (u.cls === 'warden') {
      /* tower shield on the facing side */
      ctx.fillStyle = player ? '#b8c4d4' : '#453a3c';
      rr(ctx, -4, -34, 26, 52, 7); ctx.fill();
      ctx.strokeStyle = trim; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = trim;
      ctx.beginPath();
      ctx.moveTo(9, -26); ctx.lineTo(16, -8); ctx.lineTo(9, 10); ctx.lineTo(2, -8);
      ctx.closePath(); ctx.fill();
    } else if (u.cls === 'scout') {
      ctx.strokeStyle = '#e8eef4'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(17, -16); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-2, 12); ctx.lineTo(13, 2); ctx.stroke();
      ctx.fillStyle = trim;
      ctx.beginPath(); ctx.arc(-4, 8, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    /* hit flash */
    if (u.flash > 0) {
      ctx.globalAlpha = Math.min(0.75, u.flash * 2);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(x, y - 42, 21, 44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = dim ? 0.62 : 1;
    }

    /* HP bar + class badge above the head */
    const bw = 46;
    const bx = x - bw / 2, by = y - 100;
    ctx.fillStyle = 'rgba(10,6,4,0.82)';
    rr(ctx, bx - 2, by - 2, bw + 4, 11, 4); ctx.fill();
    const frac = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = frac > 0.5 ? '#7dd956' : frac > 0.25 ? '#ffb347' : '#ff5a3c';
    if (frac > 0) { rr(ctx, bx, by, bw * frac, 7, 3); ctx.fill(); }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(u.hp + '', x, by + 7);
    /* class icon badge */
    ctx.fillStyle = player ? '#2a1a08' : '#2a0d08';
    ctx.beginPath(); ctx.arc(bx - 9, by + 3, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = trim; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = trim;
    ctx.font = '13px Georgia, serif';
    ctx.fillText(cls.icon, bx - 9, by + 8);
    /* status pips */
    const pips = [];
    if (u.burning > 0) pips.push(['♨', '#ff8a4a']);
    if (u.rooted > 0) pips.push(['⊕', '#a8e063']);
    if (u.shielded > 0) pips.push(['⛨', '#e8dcc0']);
    if (u.taunting > 0) pips.push(['♟', '#ffd166']);
    if (u.smoked > 0) pips.push(['☁', '#d98cff']);
    pips.forEach(([glyph, col], i) => {
      ctx.fillStyle = 'rgba(10,6,4,0.85)';
      ctx.beginPath(); ctx.arc(bx + bw + 9 + i * 17, by + 3, 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = '11px Georgia, serif';
      ctx.fillText(glyph, bx + bw + 9 + i * 17, by + 7);
    });

    ctx.restore();
  }

  function drawParticles(ctx, G) {
    for (const p of G.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawProjectiles(ctx, G) {
    for (const pr of G.projectiles) {
      const k = pr.t / pr.dur;
      const x = pr.x0 + (pr.x1 - pr.x0) * k;
      const y = pr.y0 + (pr.y1 - pr.y0) * k - Math.sin(k * Math.PI) * pr.arc;
      if (pr.kind === 'arrow') {
        const ang = Math.atan2(pr.y1 - pr.y0 - Math.cos(k * Math.PI) * pr.arc * 2, pr.x1 - pr.x0);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        ctx.strokeStyle = '#e8d9b0'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(11, 0); ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(16, 0); ctx.lineTo(8, -4); ctx.lineTo(8, 4);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      } else {
        const fg = ctx.createRadialGradient(x, y, 2, x, y, 17);
        fg.addColorStop(0, 'rgba(255,244,190,1)');
        fg.addColorStop(0.5, 'rgba(255,140,40,0.95)');
        fg.addColorStop(1, 'rgba(255,60,20,0)');
        ctx.fillStyle = fg;
        ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  function drawFloaters(ctx, G) {
    ctx.textAlign = 'center';
    for (const f of G.floaters) {
      const a = Math.max(0, Math.min(1, f.life / 0.5));
      ctx.globalAlpha = a;
      ctx.font = `bold ${f.size}px Georgia, serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(20,8,4,0.9)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawCallout(ctx, G) {
    const co = G.callout;
    if (!co) return;
    const age = co.maxT - co.t;
    const inK = Math.min(1, age / 0.16);
    const outK = Math.min(1, co.t / 0.3);
    const scale = 0.8 + 0.2 * inK;
    ctx.save();
    ctx.globalAlpha = Math.min(inK, outK);
    ctx.translate(VIEW.W / 2, 150);
    ctx.scale(scale, scale);
    ctx.font = 'bold 54px Georgia, serif';
    const w = Math.max(340, ctx.measureText(co.text).width + 90);
    ctx.fillStyle = 'rgba(24,10,5,0.88)';
    rr(ctx, -w / 2, -46, w, 92, 14); ctx.fill();
    ctx.strokeStyle = co.color; ctx.lineWidth = 3; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = co.color;
    ctx.fillText(co.text, 0, 8);
    if (co.sub) {
      ctx.font = 'italic 19px Georgia, serif';
      ctx.fillStyle = '#f5e3c8';
      ctx.fillText(co.sub, 0, 36);
    }
    ctx.restore();
  }

  /* Static terrain layer cached offscreen: backdrop + tiles + charred
     columns. Rebuilt only when battle, fire line, camera or ember walls
     change — keeps the frame cheap on software rendering too. */
  let staticCache = { key: '', canvas: null };
  function drawStaticLayer(ctx, G, t) {
    let wallSig = '';
    for (let y = 0; y < G.grid.h; y++) {
      for (let x = 0; x < G.grid.w; x++) {
        if (G.grid.tiles[y][x].emberWall > 0) wallSig += x + ':' + y + ';';
      }
    }
    const key = [G.battleIndex, G.emberCol, G.cam.x.toFixed(2), G.cam.y.toFixed(2), wallSig].join('|');
    if (staticCache.key !== key) {
      if (!staticCache.canvas) {
        staticCache.canvas = document.createElement('canvas');
        staticCache.canvas.width = VIEW.W;
        staticCache.canvas.height = VIEW.H;
      }
      const c = staticCache.canvas.getContext('2d');
      c.clearRect(0, 0, VIEW.W, VIEW.H);
      drawBackdrop(c, G, t, true);
      c.save();
      c.beginPath();
      c.rect(L.gridX, L.gridY, L.gridW, L.gridH);
      c.clip();
      for (let y = 0; y < G.grid.h; y++) {
        for (let x = 0; x < G.grid.w; x++) drawTile(c, G, G.grid.tiles[y][x], t);
      }
      /* charred columns under the flame wall */
      for (let x = 0; x < G.emberCol; x++) {
        for (let y = 0; y < G.grid.h; y++) {
          const p = tilePx(G, x, y);
          c.fillStyle = 'rgba(24,10,6,0.88)';
          c.fillRect(p.x, p.y, L.cell, L.cell);
        }
      }
      c.restore();
      staticCache.key = key;
    }
    ctx.drawImage(staticCache.canvas, 0, 0);
    drawEmberDrift(ctx, t);
  }

  function drawBattlefield(ctx, G, t) {
    drawStaticLayer(ctx, G, t);
    ctx.save();
    ctx.beginPath();
    ctx.rect(L.gridX, L.gridY, L.gridW, L.gridH);
    ctx.clip();
    drawEmberline(ctx, G, t);
    drawHighlights(ctx, G, t);
    /* units sorted by row so lower units overlap upper ones */
    const sorted = livingUnits(G.units).slice().sort((a, b) => a.py - b.py);
    for (const u of sorted) drawUnit(ctx, G, u, t);
    drawProjectiles(ctx, G);
    drawParticles(ctx, G);
    drawFloaters(ctx, G);
    /* vignette */
    const vg = ctx.createRadialGradient(
      L.gridX + L.gridW / 2, L.gridY + L.gridH / 2, L.gridH * 0.42,
      L.gridX + L.gridW / 2, L.gridY + L.gridH / 2, L.gridH * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(10,4,2,0.42)');
    ctx.fillStyle = vg;
    ctx.fillRect(L.gridX, L.gridY, L.gridW, L.gridH);
    ctx.restore();
    /* grid frame */
    ctx.strokeStyle = 'rgba(255,180,100,0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(L.gridX + 1, L.gridY + 1, L.gridW - 2, L.gridH - 2);
  }

  return { tilePx, unitPx, rr, drawBattlefield, drawCallout, drawUnit, drawFlames };
})();
