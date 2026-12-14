'use strict';
/* EMBERLINE COMMAND — full screens: title with the burning battlefield
   behind it, how-to-play, battle intro card, and the rich results screen
   (grade medal, stat cells, damage chart, casualty log). */

const Screens = (() => {
  const { INK, DIM, GOLD } = Hud;

  function bigButton(ctx, G, id, x, y, w, h, label, sub, primary) {
    ctx.fillStyle = primary ? 'rgba(150,64,18,0.96)' : 'rgba(46,28,16,0.94)';
    Render.rr(ctx, x, y, w, h, 11); ctx.fill();
    ctx.strokeStyle = primary ? GOLD : 'rgba(255,170,90,0.55)';
    ctx.lineWidth = primary ? 2.8 : 1.8; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    ctx.font = 'bold 22px Georgia, serif';
    ctx.fillText(label, x + w / 2, y + h / 2 + (sub ? -2 : 8));
    if (sub) {
      ctx.fillStyle = DIM;
      ctx.font = '12.5px Verdana, sans-serif';
      ctx.fillText(sub, x + w / 2, y + h / 2 + 20);
    }
    G.buttons.push({ id, x, y, w, h });
  }

  function drawTitle(ctx, G, t) {
    /* dim the live battlefield behind */
    ctx.fillStyle = 'rgba(12,5,3,0.55)';
    ctx.fillRect(0, 0, VIEW.W, VIEW.H);
    const cx = VIEW.W / 2;
    ctx.textAlign = 'center';
    /* flame crest */
    const fl = 1 + Math.sin(t * 7) * 0.08;
    const fg = ctx.createRadialGradient(cx, 108, 4, cx, 108, 52 * fl);
    fg.addColorStop(0, 'rgba(255,244,190,1)');
    fg.addColorStop(0.45, 'rgba(255,140,40,0.9)');
    fg.addColorStop(1, 'rgba(255,60,20,0)');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.arc(cx, 108, 52 * fl, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3d0';
    ctx.font = '44px Georgia, serif';
    ctx.fillText('♨', cx, 124);

    ctx.font = 'bold 76px Georgia, serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(30,10,4,0.9)';
    ctx.strokeText('EMBERLINE', cx, 212);
    const grad = ctx.createLinearGradient(0, 150, 0, 220);
    grad.addColorStop(0, '#ffe9b0');
    grad.addColorStop(0.55, '#ffb347');
    grad.addColorStop(1, '#ff6b2a');
    ctx.fillStyle = grad;
    ctx.fillText('EMBERLINE', cx, 212);
    ctx.font = 'bold 40px Georgia, serif';
    ctx.fillStyle = INK;
    ctx.fillText('C O M M A N D', cx, 262);
    ctx.font = 'italic 19px Georgia, serif';
    ctx.fillStyle = '#ffd9b0';
    ctx.fillText('The battlefield burns one row closer every turn. Rout the Ashen Host before the fire takes you both.', cx, 296);

    /* breadth strip */
    const chips = ['6 CLASSES', '8 BATTLES', '12 ABILITIES', 'MORALE', 'FLANKING +50%', 'HIGH GROUND +25%'];
    ctx.font = 'bold 14px Verdana, sans-serif';
    const widths = chips.map(s => ctx.measureText(s).width + 30);
    let bx = cx - widths.reduce((a, b) => a + b, 0) / 2 - (chips.length - 1) * 6;
    chips.forEach((s, i) => {
      ctx.fillStyle = 'rgba(40,20,10,0.92)';
      Render.rr(ctx, bx, 318, widths[i], 32, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(255,170,90,0.55)'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = GOLD;
      ctx.fillText(s, bx + widths[i] / 2, 340);
      bx += widths[i] + 12;
    });

    /* class roster cards */
    const cardW = 176, gap = 14;
    let rx = cx - (cardW * 6 + gap * 5) / 2;
    for (const clsId of CLASS_ORDER) {
      const cls = CLASSES[clsId];
      ctx.fillStyle = 'rgba(28,15,9,0.94)';
      Render.rr(ctx, rx, 372, cardW, 128, 11); ctx.fill();
      ctx.strokeStyle = cls.color; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = cls.color;
      ctx.font = '34px Georgia, serif';
      ctx.fillText(cls.icon, rx + cardW / 2, 414);
      ctx.fillStyle = INK;
      ctx.font = 'bold 17px Georgia, serif';
      ctx.fillText(HERO_NAMES[clsId], rx + cardW / 2, 440);
      ctx.fillStyle = GOLD;
      ctx.font = 'bold 12px Verdana, sans-serif';
      ctx.fillText(cls.name.toUpperCase() + ' · HP ' + cls.hp + ' · ATK ' + cls.atk, rx + cardW / 2, 460);
      ctx.fillStyle = DIM;
      ctx.font = '11px Verdana, sans-serif';
      const words = cls.desc.split(' ');
      let line = '', ly = 478;
      for (const w of words) {
        if (ctx.measureText(line + w).width > cardW - 18) {
          ctx.fillText(line.trim(), rx + cardW / 2, ly); ly += 14; line = '';
        }
        line += w + ' ';
      }
      if (line.trim()) ctx.fillText(line.trim(), rx + cardW / 2, ly);
      rx += cardW + gap;
    }

    G.buttons = [];
    bigButton(ctx, G, 'start', cx - 320, 532, 300, 64, '⚔ START CAMPAIGN', 'Battle 1: Ashfield Crossing · Enter', true);
    bigButton(ctx, G, 'howto', cx + 20, 532, 300, 64, '📜 HOW TO PLAY', 'Grid, ranges, turn order, the fire', false);
    ctx.fillStyle = DIM;
    ctx.font = '13px Verdana, sans-serif';
    ctx.fillText('Keyboard + mouse · click a hero, blue tiles are movement, red tiles are attack range · M mute', cx, 640);
    if (G.bestScore > 0) {
      ctx.fillStyle = GOLD;
      ctx.fillText('Best campaign score: ' + G.bestScore, cx, 666);
    }
  }

  function drawHowTo(ctx, G) {
    ctx.fillStyle = 'rgba(10,4,2,0.82)';
    ctx.fillRect(0, 0, VIEW.W, VIEW.H);
    const x = 240, y = 70, w = 800, h = 560;
    Hud.panel(ctx, x, y, w, h);
    ctx.textAlign = 'center';
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 34px Georgia, serif';
    ctx.fillText('HOW TO COMMAND', VIEW.W / 2, y + 52);
    const rows = [
      ['♨ THE EMBERLINE', 'A wall of fire advances one column every round. The pulsing column burns next — anyone caught takes 7 damage a round. The map always ends: kill them before the fire decides.'],
      ['⚔ YOUR TURN', 'Units act in speed order (right panel). Click blue tiles to move, red targets to attack. A or the Attack button arms your weapon; 1 and 2 fire class abilities; Space waits.'],
      ['✦ FLANKING +50%', 'Attack while an ally stands beside the same enemy and you strike for half again as much. Scouts double the bonus with Backstab.'],
      ['▲ HIGH GROUND +25%', 'Hills strike downhill harder. Forest gives +2 defence, ruins +3, marsh slows everyone to a crawl.'],
      ['⚑ MORALE', 'Kills raise morale, deaths crush it. At 75+ your line hits 15% harder with +15% crit; at 25 or below it falters. Rally turns it around.'],
      ['⛨ TWELVE ABILITIES', 'Cleave, Charge, Volley, Fireball, Ember Wall, Taunt, Smoke Bomb and more — two per class, each on its own cooldown. The Ashen Host uses theirs too.'],
    ];
    let ry = y + 96;
    for (const [head, body] of rows) {
      ctx.textAlign = 'left';
      ctx.fillStyle = GOLD;
      ctx.font = 'bold 16px Georgia, serif';
      ctx.fillText(head, x + 36, ry);
      ctx.fillStyle = INK;
      ctx.font = '13.5px Verdana, sans-serif';
      const words = body.split(' ');
      let line = '', ly = ry + 20;
      for (const word of words) {
        if (ctx.measureText(line + word).width > w - 72) {
          ctx.fillText(line.trim(), x + 36, ly); ly += 18; line = '';
        }
        line += word + ' ';
      }
      if (line.trim()) ctx.fillText(line.trim(), x + 36, ly);
      ry = ly + 34;
    }
    G.buttons = [];
    bigButton(ctx, G, 'closeHowto', VIEW.W / 2 - 150, y + h - 76, 300, 56, '← BACK', 'Esc', true);
  }

  function drawDeployBanner(ctx, G) {
    const map = G.grid.mapDef;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(24,10,5,0.9)';
    Render.rr(ctx, VIEW.W / 2 - 330, 74, 660, 84, 13); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 30px Georgia, serif';
    ctx.fillText('⚔ ' + map.name.toUpperCase(), VIEW.W / 2, 110);
    ctx.fillStyle = INK;
    ctx.font = '14.5px Verdana, sans-serif';
    ctx.fillText('Drag heroes inside the green zone, then BEGIN BATTLE. The Emberline advances from round ' +
      map.emberFrom + '.', VIEW.W / 2, 136);
  }

  function drawResults(ctx, G, t) {
    ctx.fillStyle = 'rgba(12,5,3,0.84)';
    ctx.fillRect(0, 0, VIEW.W, VIEW.H);
    const R = G.results;
    const cx = VIEW.W / 2;
    ctx.textAlign = 'center';
    ctx.font = 'bold 58px Georgia, serif';
    ctx.fillStyle = R.victory ? '#ffd166' : '#ff5a3c';
    ctx.fillText(R.victory ? 'VICTORY!' : 'THE LINE HAS FALLEN', cx, 92);
    ctx.font = 'italic 18px Georgia, serif';
    ctx.fillStyle = '#ffd9b0';
    ctx.fillText(R.victory
      ? G.grid.mapDef.name + ' is ours — the Ashen Host breaks before the fire.'
      : 'The Emberline claims ' + G.grid.mapDef.name + '. The campaign ends in ash.', cx, 122);

    /* grade medal */
    const mx = 300, my = 268;
    const fl = 1 + Math.sin(t * 5) * 0.04;
    const fg = ctx.createRadialGradient(mx, my, 8, mx, my, 96 * fl);
    fg.addColorStop(0, 'rgba(255,220,140,0.95)');
    fg.addColorStop(0.6, 'rgba(255,150,50,0.55)');
    fg.addColorStop(1, 'rgba(255,80,30,0)');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.arc(mx, my, 96 * fl, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a1e08';
    ctx.beginPath(); ctx.arc(mx, my, 66, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 5; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,209,102,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(mx, my, 54, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 76px Georgia, serif';
    ctx.fillText(R.grade, mx, my + 28);
    ctx.font = 'bold 16px Georgia, serif';
    ctx.fillStyle = INK;
    ctx.fillText(R.gradeLabel, mx, my + 104);
    ctx.fillStyle = DIM;
    ctx.font = '13px Verdana, sans-serif';
    ctx.fillText('Battle score ' + R.score + ' · Campaign ' + G.score, mx, my + 128);

    /* stat cells */
    const stats = [
      ['ROUNDS', R.rounds], ['HEROES STANDING', R.heroesAlive + ' / 6'],
      ['ENEMIES SLAIN', R.kills], ['DAMAGE DEALT', R.dealt],
      ['DAMAGE TAKEN', R.taken], ['MORALE END', G.morale],
      ['FLANK STRIKES', R.flanks], ['CRITICALS', R.crits],
    ];
    stats.forEach(([label, val], i) => {
      const sx = 452 + (i % 4) * 158;
      const sy = 168 + Math.floor(i / 4) * 92;
      ctx.fillStyle = 'rgba(30,16,9,0.94)';
      Render.rr(ctx, sx, sy, 146, 80, 10); ctx.fill();
      ctx.strokeStyle = 'rgba(255,170,90,0.45)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = DIM;
      ctx.font = 'bold 11px Verdana, sans-serif';
      ctx.fillText(label, sx + 73, sy + 26);
      ctx.fillStyle = INK;
      ctx.font = 'bold 32px Georgia, serif';
      ctx.fillText(val + '', sx + 73, sy + 62);
    });

    /* damage chart per hero */
    const heroes = G.units.filter(u => u.side === 'player');
    const maxDealt = Math.max(1, ...heroes.map(u => u.dealt));
    ctx.textAlign = 'left';
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 15px Georgia, serif';
    ctx.fillText('DAMAGE BY HERO', 452, 386);
    heroes.forEach((u, i) => {
      const ry = 398 + i * 30;
      Hud.portrait(ctx, u, 470, ry + 9, 13);
      ctx.textAlign = 'left';
      ctx.fillStyle = u.alive ? INK : '#8a7a66';
      ctx.font = '13px Verdana, sans-serif';
      ctx.fillText(u.name + (u.alive ? '' : ' †'), 492, ry + 14);
      Hud.bar(ctx, 616, ry, 330, 16, u.dealt / maxDealt, CLASSES[u.cls].color,
        u.dealt + ' dmg · ' + u.kills + ' kills');
    });

    /* casualty / battle log */
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 15px Georgia, serif';
    ctx.fillText('WHAT HAPPENED', 170, 452);
    ctx.font = '12.5px Verdana, sans-serif';
    G.log.slice(-8).forEach((line, i) => {
      ctx.fillStyle = line.color || DIM;
      ctx.fillText(line.text, 170, 476 + i * 19);
    });

    G.buttons = [];
    if (R.victory && G.battleIndex < 7) {
      bigButton(ctx, G, 'nextBattle', cx - 330, 622, 310, 60,
        '⚔ NEXT BATTLE', MAPS[G.battleIndex + 1].name + ' · Enter', true);
    } else if (R.victory) {
      bigButton(ctx, G, 'menu', cx - 330, 622, 310, 60,
        '♨ CAMPAIGN COMPLETE', 'The Emberline is ended · Enter', true);
    } else {
      bigButton(ctx, G, 'retry', cx - 330, 622, 310, 60,
        '⟳ RETRY BATTLE', G.grid.mapDef.name + ' · Enter', true);
    }
    bigButton(ctx, G, 'menu', cx + 20, 622, 310, 60, '⌂ MAIN MENU', 'Esc', false);
  }

  return { drawTitle, drawHowTo, drawDeployBanner, drawResults };
})();
