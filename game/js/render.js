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
    for (let i = 0; i < 64; i++) {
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

  /* Small in-world dressing for otherwise-empty plain tiles: crates,
     barrels, torches, banners, stones, tufts. Corner-anchored and muted
     so units and highlights stay the readable layer. Decorative only. */
  function drawPlainProp(ctx, tile, p, c, pal) {
    const h = (tile.x * 31 + tile.y * 17 + tile.x * tile.y * 7) % 20;
    if (h >= 12) return;               /* ~40% of plain tiles stay bare */
    const kind = h % 6;
    const left = tile.decor > 0.5;
    const bx = left ? p.x + 13 : p.x + c - 13;   /* prop centre x */
    const by = p.y + c - 7;                      /* prop ground y */
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath(); ctx.ellipse(bx, by, 11, 3.5, 0, 0, Math.PI * 2); ctx.fill();
    if (kind === 0) {                  /* crate */
      ctx.fillStyle = '#7a5527'; ctx.fillRect(bx - 9, by - 17, 18, 17);
      ctx.fillStyle = '#8f6530'; ctx.fillRect(bx - 9, by - 17, 18, 5);
      ctx.strokeStyle = 'rgba(40,22,8,0.8)'; ctx.lineWidth = 1.8;
      ctx.strokeRect(bx - 9, by - 17, 18, 17);
      ctx.beginPath();
      ctx.moveTo(bx - 9, by - 17); ctx.lineTo(bx + 9, by);
      ctx.moveTo(bx + 9, by - 17); ctx.lineTo(bx - 9, by);
      ctx.stroke();
    } else if (kind === 1) {           /* barrel */
      ctx.fillStyle = '#6e4a24';
      ctx.beginPath(); ctx.ellipse(bx, by - 9, 8.5, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#86602f';
      ctx.beginPath(); ctx.ellipse(bx, by - 18, 7.5, 3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(30,18,8,0.85)'; ctx.lineWidth = 2;
      for (const oy of [-14, -6]) {
        ctx.beginPath(); ctx.moveTo(bx - 8.5, by + oy); ctx.lineTo(bx + 8.5, by + oy); ctx.stroke();
      }
    } else if (kind === 2) {           /* torch */
      ctx.strokeStyle = '#4a3018'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by - 22); ctx.stroke();
      const fg = ctx.createRadialGradient(bx, by - 27, 1, bx, by - 27, 11);
      fg.addColorStop(0, 'rgba(255,240,180,0.95)');
      fg.addColorStop(0.5, 'rgba(255,150,50,0.85)');
      fg.addColorStop(1, 'rgba(255,80,25,0)');
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.arc(bx, by - 27, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe9b0';
      ctx.beginPath();
      ctx.moveTo(bx - 3.4, by - 22);
      ctx.quadraticCurveTo(bx - 3, by - 30, bx + 1, by - 35);
      ctx.quadraticCurveTo(bx + 4, by - 29, bx + 3.4, by - 22);
      ctx.closePath(); ctx.fill();
    } else if (kind === 3) {           /* war banner */
      ctx.strokeStyle = '#3d2812'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by - 34); ctx.stroke();
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.moveTo(bx, by - 34);
      ctx.lineTo(bx + (left ? 15 : -15), by - 29);
      ctx.lineTo(bx, by - 21);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.arc(bx + (left ? 5 : -5), by - 28, 2.6, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 4) {           /* stones */
      ctx.fillStyle = '#5c534c';
      for (const [ox, oy, r] of [[-6, -4, 6], [4, -3, 7.5], [-1, -9, 5]]) {
        ctx.beginPath(); ctx.ellipse(bx + ox, by + oy, r, r * 0.72, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,230,190,0.35)';
      ctx.beginPath(); ctx.ellipse(bx + 2, by - 8, 4, 2.2, -0.4, 0, Math.PI * 2); ctx.fill();
    } else {                           /* ember tuft / dry grass */
      ctx.strokeStyle = 'rgba(216,170,90,0.75)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(bx + i * 3, by);
        ctx.quadraticCurveTo(bx + i * 4, by - 8, bx + i * 6, by - 13 - Math.abs(2 - Math.abs(i)) * 2);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,150,60,0.9)';
      ctx.beginPath(); ctx.arc(bx + 5, by - 3, 1.8, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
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
    /* soft top-light so flat ground reads with depth at thumbnail size */
    const tl = ctx.createLinearGradient(0, p.y, 0, p.y + c);
    tl.addColorStop(0, 'rgba(255,226,180,0.10)');
    tl.addColorStop(1, 'rgba(0,0,0,0.14)');
    ctx.fillStyle = tl;
    ctx.fillRect(p.x, p.y, c, c);
    if (tile.terrain === 'plain') drawPlainProp(ctx, tile, p, c, pal);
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
    /* class-colour sash: heroes bright, Ashen Host muted under the dark cloak
       so class still reads while side stays unmistakable */
    ctx.save();
    ctx.globalAlpha = player ? 0.5 : 0.62;
    ctx.strokeStyle = cls.color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x - 10, y - 55);
    ctx.lineTo(x + 11, y - 30);
    ctx.stroke();
    ctx.restore();
    /* chest emblem */
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.moveTo(x, y - 52); ctx.lineTo(x + 5, y - 45);
    ctx.lineTo(x, y - 38); ctx.lineTo(x - 5, y - 45);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.arc(x, y - 45, 2.1, 0, Math.PI * 2); ctx.fill();
    /* shoulder pads */
    for (const sd of [-1, 1]) {
      ctx.fillStyle = player ? '#c9d4e0' : '#453a3c';
      ctx.beginPath();
      ctx.ellipse(x + sd * 14, y - 57, 8.5, 6.5, sd * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = trim; ctx.lineWidth = 1.8; ctx.stroke();
    }
    /* cloak hem trim */
    ctx.strokeStyle = trim; ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(x - 16, y - 3);
    ctx.quadraticCurveTo(x, y + 2, x + 16, y - 3);
    ctx.stroke();

    /* head: distinct headgear + face per class. Heroes warm skin, gold
       trim; Ashen Host grey skin, charcoal gear, glowing red eyes. */
    const hy = y - 72;
    const steel = player ? '#c9d4e0' : '#453a3c';
    const gear = player ? cls.dark : '#2b2126';
    ctx.fillStyle = player ? '#f2c49b' : '#9a8a7a';
    ctx.beginPath();
    ctx.arc(x, hy, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.6; ctx.stroke();
    if (u.cls === 'blade') {
      /* steel helm, nasal guard, big plume */
      ctx.fillStyle = steel;
      ctx.beginPath(); ctx.arc(x, hy - 2, 12.5, Math.PI, 0); ctx.fill();
      ctx.fillRect(x - 12.5, hy - 4, 25, 5);
      ctx.fillRect(x - 2, hy - 3, 4, 11);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(x, hy - 2, 12.5, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = trim;
      ctx.beginPath();
      ctx.moveTo(x - 4, hy - 13);
      ctx.quadraticCurveTo(x + 8 * f, hy - 27, x + 19 * f, hy - 14);
      ctx.quadraticCurveTo(x + 8 * f, hy - 15, x + 4, hy - 12);
      ctx.closePath(); ctx.fill();
    } else if (u.cls === 'warden') {
      /* great helm with horns and a T-slit — face fully armoured */
      ctx.strokeStyle = player ? '#e8dcc0' : '#6e3a30'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
      for (const sd of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x + sd * 10, hy - 10);
        ctx.quadraticCurveTo(x + sd * 20, hy - 16, x + sd * 19, hy - 25);
        ctx.stroke();
      }
      ctx.fillStyle = steel;
      rr(ctx, x - 11.5, hy - 15, 23, 27, 6); ctx.fill();
      ctx.strokeStyle = trim; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(x - 11.5, hy - 15, 23, 5);
      ctx.fillStyle = '#17100c';
      ctx.fillRect(x - 8, hy - 4, 16, 4.5);
      ctx.fillRect(x - 2, hy - 4, 4, 13);
    } else if (u.cls === 'lancer') {
      /* kettle helm with wide brim + tall feather */
      ctx.fillStyle = gear;
      ctx.beginPath(); ctx.arc(x, hy - 3, 11.5, Math.PI, 0); ctx.fill();
      ctx.fillStyle = steel;
      ctx.beginPath(); ctx.ellipse(x, hy - 3, 15.5, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = trim; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = trim;
      ctx.beginPath();
      ctx.moveTo(x + 6 * f, hy - 13);
      ctx.quadraticCurveTo(x + 17 * f, hy - 26, x + 20 * f, hy - 30);
      ctx.quadraticCurveTo(x + 12 * f, hy - 22, x + 10 * f, hy - 12);
      ctx.closePath(); ctx.fill();
    } else if (u.cls === 'pyro') {
      /* pointed fire-caller hat with bent tip and flame band */
      ctx.fillStyle = gear;
      ctx.beginPath();
      ctx.moveTo(x - 12, hy - 4);
      ctx.quadraticCurveTo(x - 6, hy - 24, x + 7 * f, hy - 31);
      ctx.quadraticCurveTo(x + 13 * f, hy - 33, x + 15 * f, hy - 28);
      ctx.quadraticCurveTo(x + 7, hy - 22, x + 12, hy - 4);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = trim;
      ctx.fillRect(x - 12.5, hy - 8, 25, 5);
      ctx.beginPath(); ctx.arc(x + 15 * f, hy - 28, 3.4, 0, Math.PI * 2); ctx.fill();
    } else {
      /* hood (archer / scout); archer gets a feather, scout a face mask */
      ctx.fillStyle = gear;
      ctx.beginPath();
      ctx.moveTo(x - 13.5, hy + 9);
      ctx.quadraticCurveTo(x - 15, hy - 16, x, hy - 17.5);
      ctx.quadraticCurveTo(x + 15, hy - 16, x + 13.5, hy + 9);
      ctx.quadraticCurveTo(x + 6, hy + 2, x, hy + 3);
      ctx.quadraticCurveTo(x - 6, hy + 2, x - 13.5, hy + 9);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = trim; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(x, hy - 1, 10.8, Math.PI * 1.02, Math.PI * 1.98); ctx.stroke();
      if (u.cls === 'archer') {
        ctx.fillStyle = trim;
        ctx.beginPath();
        ctx.moveTo(x + 8 * f, hy - 13);
        ctx.quadraticCurveTo(x + 19 * f, hy - 22, x + 21 * f, hy - 27);
        ctx.quadraticCurveTo(x + 13 * f, hy - 19, x + 11 * f, hy - 11);
        ctx.closePath(); ctx.fill();
      }
    }
    /* face */
    if (u.cls === 'warden') {
      ctx.fillStyle = player ? '#ffe9b0' : '#ff3b2f';
      ctx.beginPath();
      ctx.arc(x - 4.5 + f * 2, hy - 1.8, 1.9, 0, Math.PI * 2);
      ctx.arc(x + 4.5 + f * 2, hy - 1.8, 1.9, 0, Math.PI * 2);
      ctx.fill();
    } else {
      if (!player) {
        ctx.fillStyle = 'rgba(255,59,47,0.35)';
        ctx.beginPath();
        ctx.arc(x - 4 + f * 2, hy + 1, 4, 0, Math.PI * 2);
        ctx.arc(x + 4 + f * 2, hy + 1, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = player ? '#241408' : '#ff3b2f';
      ctx.beginPath();
      ctx.arc(x - 4 + f * 2, hy + 1, player ? 2 : 2.3, 0, Math.PI * 2);
      ctx.arc(x + 4 + f * 2, hy + 1, player ? 2 : 2.3, 0, Math.PI * 2);
      ctx.fill();
      /* determined brows */
      ctx.strokeStyle = player ? 'rgba(60,32,12,0.85)' : 'rgba(20,10,10,0.9)';
      ctx.lineWidth = 1.7; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - 6.5 + f * 2, hy - 3.4); ctx.lineTo(x - 1.8 + f * 2, hy - 2.2);
      ctx.moveTo(x + 6.5 + f * 2, hy - 3.4); ctx.lineTo(x + 1.8 + f * 2, hy - 2.2);
      ctx.stroke();
      if (u.cls === 'scout') {
        /* mask over nose and mouth */
        ctx.fillStyle = gear;
        ctx.beginPath();
        ctx.moveTo(x - 9, hy + 3.5);
        ctx.quadraticCurveTo(x, hy + 6, x + 9, hy + 3.5);
        ctx.quadraticCurveTo(x + 7, hy + 12, x, hy + 12.5);
        ctx.quadraticCurveTo(x - 7, hy + 12, x - 9, hy + 3.5);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = trim; ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x - 9, hy + 3.5);
        ctx.quadraticCurveTo(x, hy + 6, x + 9, hy + 3.5);
        ctx.stroke();
      } else {
        if (player) {
          ctx.fillStyle = 'rgba(255,140,110,0.4)';
          ctx.beginPath();
          ctx.arc(x - 7, hy + 5, 2.6, 0, Math.PI * 2);
          ctx.arc(x + 7, hy + 5, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = player ? 'rgba(90,45,20,0.9)' : 'rgba(30,16,16,0.9)';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(x - 2.6 + f * 2, hy + 6.5);
        ctx.lineTo(x + 2.6 + f * 2, hy + 6.5);
        ctx.stroke();
      }
    }

    /* off-hand shield (blade round, lancer kite) on the far side */
    if (u.cls === 'blade' || u.cls === 'lancer') {
      const sx = x - 17 * f, sy = y - 40;
      ctx.fillStyle = player ? '#aebdd0' : '#3c3034';
      ctx.strokeStyle = trim; ctx.lineWidth = 2.4;
      ctx.beginPath();
      if (u.cls === 'blade') {
        ctx.arc(sx, sy, 12, 0, Math.PI * 2);
      } else {
        ctx.moveTo(sx - 9, sy - 14); ctx.lineTo(sx + 9, sy - 14);
        ctx.lineTo(sx + 9, sy + 4); ctx.lineTo(sx, sy + 17);
        ctx.lineTo(sx - 9, sy + 4); ctx.closePath();
      }
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = trim;
      ctx.beginPath(); ctx.arc(sx, sy - 1, 3.6, 0, Math.PI * 2); ctx.fill();
    }

    /* class weapon, drawn big on the facing side */
    ctx.save();
    ctx.translate(x + 15 * f, y - 44);
    ctx.scale(f, 1);
    ctx.lineCap = 'round';
    if (u.cls === 'blade') {
      ctx.strokeStyle = '#eef4fa'; ctx.lineWidth = 6.5;
      ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(23, -34); ctx.stroke();
      ctx.strokeStyle = 'rgba(120,150,180,0.8)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(2, 3); ctx.lineTo(22, -31); ctx.stroke();
      ctx.fillStyle = '#eef4fa';
      ctx.beginPath();
      ctx.moveTo(23, -41); ctx.lineTo(27, -31); ctx.lineTo(19, -30);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = trim; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.moveTo(-7, 1); ctx.lineTo(8, 10); ctx.stroke();
      ctx.fillStyle = trim;
      ctx.beginPath(); ctx.arc(-3, 9, 3.4, 0, Math.PI * 2); ctx.fill();
    } else if (u.cls === 'lancer') {
      ctx.strokeStyle = '#8a5a30'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(-9, 24); ctx.lineTo(17, -44); ctx.stroke();
      ctx.fillStyle = '#eef4fa';
      ctx.beginPath();
      ctx.moveTo(17, -58); ctx.lineTo(23, -40); ctx.lineTo(11, -40);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = trim;
      ctx.beginPath();
      ctx.moveTo(15, -42); ctx.lineTo(34, -33); ctx.lineTo(16, -27);
      ctx.closePath(); ctx.fill();
    } else if (u.cls === 'archer') {
      ctx.strokeStyle = '#7a4a22'; ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(6, -8, 28, -Math.PI * 0.44, Math.PI * 0.44);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.6;
      const bx = 6 + Math.cos(Math.PI * 0.44) * 28;
      ctx.beginPath();
      ctx.moveTo(bx, -8 - Math.sin(Math.PI * 0.44) * 28);
      ctx.lineTo(bx - 8, -8);
      ctx.lineTo(bx, -8 + Math.sin(Math.PI * 0.44) * 28);
      ctx.stroke();
      ctx.strokeStyle = '#d8c9a8'; ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(bx - 8, -8); ctx.lineTo(bx + 19, -8); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(bx + 25, -8); ctx.lineTo(bx + 17, -12); ctx.lineTo(bx + 17, -4);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = trim;
      ctx.beginPath();
      ctx.moveTo(bx - 8, -8); ctx.lineTo(bx - 14, -13); ctx.lineTo(bx - 12, -8);
      ctx.lineTo(bx - 14, -3); ctx.closePath(); ctx.fill();
    } else if (u.cls === 'pyro') {
      ctx.strokeStyle = '#5a3a20'; ctx.lineWidth = 5.5;
      ctx.beginPath(); ctx.moveTo(0, 26); ctx.lineTo(6, -36); ctx.stroke();
      ctx.fillStyle = trim;
      ctx.beginPath(); ctx.arc(6, -35, 4, 0, Math.PI * 2); ctx.fill();
      const fl = 1 + Math.sin(t * 9 + u.bobSeed) * 0.18;
      const fg = ctx.createRadialGradient(7, -45, 2, 7, -45, 18 * fl);
      fg.addColorStop(0, 'rgba(255,240,180,1)');
      fg.addColorStop(0.45, 'rgba(255,150,50,0.95)');
      fg.addColorStop(1, 'rgba(255,70,20,0)');
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.arc(7, -45, 18 * fl, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff3c8';
      ctx.beginPath(); ctx.arc(7, -45, 6.5 * fl, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,190,90,0.95)';
      for (const [ox, oy] of [[-9, -56], [16, -58], [20, -38]]) {
        ctx.beginPath(); ctx.arc(ox, oy + Math.sin(t * 7 + ox) * 2, 2.2, 0, Math.PI * 2); ctx.fill();
      }
    } else if (u.cls === 'warden') {
      /* tower shield on the facing side */
      ctx.fillStyle = player ? '#b8c4d4' : '#453a3c';
      rr(ctx, -6, -37, 30, 57, 8); ctx.fill();
      ctx.strokeStyle = trim; ctx.lineWidth = 3.4; ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(9, -35); ctx.lineTo(9, 18); ctx.stroke();
      ctx.fillStyle = trim;
      ctx.beginPath();
      ctx.moveTo(9, -28); ctx.lineTo(17, -8); ctx.lineTo(9, 12); ctx.lineTo(1, -8);
      ctx.closePath(); ctx.fill();
      for (const [ox, oy] of [[-1, -31], [19, -31], [-1, 14], [19, 14]]) {
        ctx.beginPath(); ctx.arc(ox, oy, 2.2, 0, Math.PI * 2); ctx.fill();
      }
    } else if (u.cls === 'scout') {
      ctx.strokeStyle = '#eef4fa'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(0, 5); ctx.lineTo(21, -19); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-3, 14); ctx.lineTo(16, 1); ctx.stroke();
      ctx.fillStyle = '#eef4fa';
      ctx.beginPath();
      ctx.moveTo(25, -24); ctx.lineTo(24, -15); ctx.lineTo(17, -16);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = trim; ctx.lineWidth = 3.6;
      ctx.beginPath(); ctx.moveTo(-5, 1); ctx.lineTo(4, 9); ctx.stroke();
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
