/* Ballz Bounce — Mindless Stress-Relief 100-Ball Neon Ricochet Brick Breaker */
(() => {
  'use strict';

  const KEY_BEST_CLASSIC = 'ballz_bounce_best_v1';
  const KEY_DESTROYED_ZEN = 'ballz_bounce_zen_broken_v1';

  // Logical Playfield (matches 0.68 aspect stage)
  const W = 420;
  const H = 618;
  const COLS = 7;
  const MARGIN = 10;
  const GAP = 6;
  const CELL = (W - MARGIN * 2 - GAP * (COLS - 1)) / COLS; // ~52px
  const TOP_Y = 26;
  const DANGER_ROW = 8; // Row index 8 hits danger line
  const LAUNCH_Y = H - 36;
  const BALL_R = 6.2;
  const BALL_SPEED = 740;

  // DOM
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const modeSwitch = document.getElementById('modeSwitch');
  const roundVal = document.getElementById('roundVal');
  const ballVal = document.getElementById('ballVal');
  const bestLbl = document.getElementById('bestLbl');
  const bestVal = document.getElementById('bestVal');
  const btnMusic = document.getElementById('btnMusic');
  const btnSfx = document.getElementById('btnSfx');
  const btnReset = document.getElementById('btnReset');
  const flightBar = document.getElementById('flightBar');
  const btnFast = document.getElementById('btnFast');
  const btnRecall = document.getElementById('btnRecall');
  const overOverlay = document.getElementById('overOverlay');
  const overRound = document.getElementById('overRound');
  const overBest = document.getElementById('overBest');
  const btnPlayAgain = document.getElementById('btnPlayAgain');

  // State
  let mode = 'zen'; // 'zen' (50-ball stress relief) | 'classic'
  let phase = 'aim'; // 'aim' | 'firing' | 'dropping' | 'over'
  let round = 1;
  let ballCount = 50;
  let bonusBalls = 0;
  let launchX = W * 0.5;
  let nextLaunchX = null;

  let bestClassic = Math.max(0, Number(localStorage.getItem(KEY_BEST_CLASSIC) || 0));
  let zenBroken = Math.max(0, Number(localStorage.getItem(KEY_DESTROYED_ZEN) || 0));

  let blocks = [];   // { col, row, yOff, hp, maxHp, kind: 'normal'|'bomb', flash, pop }
  let pickups = [];  // { col, row, yOff, kind: 'ball'|'laser', used, pulse }
  let balls = [];    // { x, y, vx, vy, active, recalled, hue }
  let particles = [];
  let beams = [];    // { y, life, maxLife }
  let rings = [];    // { x, y, r, maxR, col, life, maxLife }
  let floats = [];   // { x, y, txt, col, life }

  let toFire = 0;
  let fireTimer = 0;
  let fireAngle = -Math.PI * 0.5;
  let flightElapsed = 0;
  let speedMult = 1;
  let hitCombo = 0;
  let shakeTime = 0;
  let dropAnim = 0;

  // Aim pointer state
  let aiming = false;
  let aimAngle = -Math.PI * 0.5;

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function colToX(col) { return MARGIN + col * (CELL + GAP); }
  function rowToY(row) { return TOP_Y + row * (CELL + GAP); }

  function hpColor(hp) {
    const ratio = clamp(hp / Math.max(12, ballCount * 1.6), 0, 1);
    // Mint (165) -> Cyan (195) -> Violet (275) -> Coral/Gold (350)
    const hue = (175 + ratio * 185) % 360;
    return `hsl(${hue.toFixed(0)}, 88%, 58%)`;
  }

  function syncHud() {
    roundVal.textContent = String(round);
    ballVal.textContent = String(ballCount);
    if (mode === 'zen') {
      bestLbl.textContent = '破壞數';
      bestVal.textContent = zenBroken.toLocaleString();
    } else {
      bestLbl.textContent = '最高回';
      bestVal.textContent = String(Math.max(bestClassic, round));
    }
  }

  function spawnRow(targetRow) {
    // Pick 1 guaranteed +1 ball orb column (unless zen ballCount already huge >= 160)
    const cols = [0, 1, 2, 3, 4, 5, 6];
    for (let i = cols.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cols[i], cols[j]] = [cols[j], cols[i]];
    }

    let cursor = 0;
    if (mode === 'classic' || ballCount < 160) {
      pickups.push({ col: cols[cursor++], row: targetRow, yOff: 0, kind: 'ball', used: false, pulse: 0 });
    }
    // 32% chance for a horizontal laser orb
    if (Math.random() < 0.34 && cursor < COLS - 2) {
      pickups.push({ col: cols[cursor++], row: targetRow, yOff: 0, kind: 'laser', used: false, pulse: 0 });
    }

    // Fill 3..5 remaining columns with neon blocks
    const blockNum = Math.min(COLS - cursor, mode === 'zen' ? (4 + Math.floor(Math.random() * 2)) : (2 + Math.floor(Math.random() * 4)));
    for (let k = 0; k < blockNum; k++) {
      const c = cols[cursor++];
      let hp;
      if (mode === 'zen') {
        const base = Math.max(24, Math.round(ballCount * (0.55 + Math.random() * 0.85)));
        hp = base;
      } else {
        hp = Math.random() < 0.25 ? round * 2 : round;
      }
      const isBomb = Math.random() < 0.14;
      blocks.push({
        col: c,
        row: targetRow,
        yOff: 0,
        hp: isBomb ? Math.max(1, Math.round(hp * 0.65)) : hp,
        maxHp: hp,
        kind: isBomb ? 'bomb' : 'normal',
        flash: 0,
        pop: 0
      });
    }
  }

  function startNewGame() {
    round = 1;
    ballCount = mode === 'zen' ? 50 : 1;
    bonusBalls = 0;
    launchX = W * 0.5;
    nextLaunchX = null;
    blocks = [];
    pickups = [];
    balls = [];
    particles = [];
    beams = [];
    rings = [];
    floats = [];
    phase = 'aim';
    aiming = false;
    speedMult = 1;
    hitCombo = 0;
    flightBar.classList.add('hidden');
    overOverlay.classList.add('hidden');

    if (mode === 'zen') {
      // Populate 3 juicy rows right away so turn 1 is instantly gratifying!
      spawnRow(0);
      spawnRow(1);
      spawnRow(2);
    } else {
      spawnRow(0);
    }
    syncHud();
  }

  function burstParticles(x, y, col, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 220;
      particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        col,
        sz: 2.5 + Math.random() * 3.5,
        life: 0.32 + Math.random() * 0.28,
        maxLife: 0.6
      });
    }
  }

  function destroyBlock(blk, chainDepth = 0) {
    const idx = blocks.indexOf(blk);
    if (idx === -1) return;
    blocks.splice(idx, 1);

    const cx = colToX(blk.col) + CELL * 0.5;
    const cy = rowToY(blk.row) + CELL * 0.5;
    const col = blk.kind === 'bomb' ? '#fb923c' : hpColor(blk.maxHp);
    burstParticles(cx, cy, col, blk.kind === 'bomb' ? 24 : 12);
    rings.push({ x: cx, y: cy, r: 8, maxR: blk.kind === 'bomb' ? 92 : 42, col, life: 0.34, maxLife: 0.34 });

    if (mode === 'zen') {
      zenBroken++;
      try { localStorage.setItem(KEY_DESTROYED_ZEN, String(zenBroken)); } catch (_) {}
      bestVal.textContent = zenBroken.toLocaleString();
    }

    if (blk.kind === 'bomb' && chainDepth < 3) {
      shakeTime = 0.2;
      floats.push({ x: cx, y: cy, txt: 'BOOM!', col: '#fde047', life: 0.75 });
      if (window.BallzAudio) window.BallzAudio.playBomb();
      const neighbors = blocks.filter((o) => Math.abs(o.col - blk.col) <= 1 && Math.abs(o.row - blk.row) <= 1);
      const dmg = Math.max(8, Math.round(ballCount * 0.65));
      for (const n of neighbors) {
        n.hp -= dmg;
        n.flash = 1;
        n.pop = 1;
        if (n.hp <= 0) destroyBlock(n, chainDepth + 1);
      }
    } else {
      if (window.BallzAudio) window.BallzAudio.playBreak();
    }
  }

  function triggerLaserRow(row) {
    const cy = rowToY(row) + CELL * 0.5;
    beams.push({ y: cy, life: 0.16, maxLife: 0.16 });
    if (window.BallzAudio) window.BallzAudio.playLaser();
    const targets = blocks.filter((b) => b.row === row);
    for (const b of targets) {
      b.hp -= 1;
      b.flash = 1;
      if (b.hp <= 0) destroyBlock(b);
    }
  }

  function beginNextRound() {
    ballCount += bonusBalls;
    bonusBalls = 0;
    if (nextLaunchX !== null) {
      launchX = clamp(nextLaunchX, BALL_R + 18, W - BALL_R - 18);
      nextLaunchX = null;
    }
    round++;
    if (mode === 'classic' && round > bestClassic) {
      bestClassic = round;
      try { localStorage.setItem(KEY_BEST_CLASSIC, String(bestClassic)); } catch (_) {}
    }

    // Remove used lasers
    pickups = pickups.filter((p) => !p.used);

    // Advance rows down by 1
    for (const b of blocks) { b.row += 1; b.yOff = -(CELL + GAP); }
    for (const p of pickups) { p.row += 1; p.yOff = -(CELL + GAP); }
    spawnRow(0);
    for (const b of blocks) { if (b.row === 0) b.yOff = -(CELL + GAP); }
    for (const p of pickups) { if (p.row === 0) p.yOff = -(CELL + GAP); }

    // Drop off any pickups that passed danger row
    pickups = pickups.filter((p) => p.row < DANGER_ROW);

    dropAnim = 1.0;
    phase = 'dropping';
    speedMult = 1;
    btnFast.classList.remove('active');
    btnFast.textContent = '⏩ 加速 2×';
    flightBar.classList.add('hidden');
    syncHud();
  }

  function finishDrop() {
    for (const b of blocks) b.yOff = 0;
    for (const p of pickups) p.yOff = 0;

    const reachedBottom = blocks.filter((b) => b.row >= DANGER_ROW);
    if (reachedBottom.length > 0) {
      if (mode === 'zen') {
        // Stress-relief auto-clear shockwave! Never Game Over in Zen mode!
        shakeTime = 0.22;
        beams.push({ y: rowToY(DANGER_ROW) + CELL * 0.5, life: 0.35, maxLife: 0.35 });
        for (const b of reachedBottom) destroyBlock(b);
        floats.push({ x: W * 0.5, y: rowToY(DANGER_ROW), txt: '✨ 舒壓清排！', col: '#67e8f9', life: 1.0 });
        phase = 'aim';
      } else {
        phase = 'over';
        overRound.textContent = String(round);
        overBest.textContent = String(Math.max(bestClassic, round));
        overOverlay.classList.remove('hidden');
      }
    } else {
      phase = 'aim';
    }
  }

  function launchSwarm(angle) {
    if (phase !== 'aim') return;
    if (window.BallzAudio) window.BallzAudio.unlock();
    phase = 'firing';
    fireAngle = angle;
    toFire = ballCount;
    fireTimer = 0;
    flightElapsed = 0;
    hitCombo = 0;
    speedMult = 1;
    nextLaunchX = null;
    balls = [];
    flightBar.classList.remove('hidden');
    btnFast.classList.remove('active');
    btnFast.textContent = '⏩ 加速 2×';
  }

  function recallAllBalls() {
    if (phase !== 'firing') return;
    toFire = 0;
    if (nextLaunchX === null) nextLaunchX = launchX;
    for (const b of balls) {
      b.recalled = true;
    }
  }

  // ---- Physics Update ----
  function stepBall(b, dt) {
    if (b.recalled) {
      const dx = nextLaunchX - b.x;
      const dy = LAUNCH_Y - b.y;
      const d = Math.hypot(dx, dy);
      const pull = 1600 * dt;
      if (d <= pull + 6) {
        b.active = false;
      } else {
        b.x += (dx / d) * pull;
        b.y += (dy / d) * pull;
      }
      return;
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;

    // Outer walls
    if (b.x - BALL_R < 4) { b.x = 4 + BALL_R; b.vx = Math.abs(b.vx); }
    else if (b.x + BALL_R > W - 4) { b.x = W - 4 - BALL_R; b.vx = -Math.abs(b.vx); }
    if (b.y - BALL_R < 4) { b.y = 4 + BALL_R; b.vy = Math.abs(b.vy); }

    // Floor return
    if (b.y >= LAUNCH_Y && b.vy > 0) {
      b.y = LAUNCH_Y;
      b.active = false;
      if (nextLaunchX === null) nextLaunchX = b.x;
      return;
    }

    // Pickups (+1 ball & laser)
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      const px = colToX(p.col) + CELL * 0.5;
      const py = rowToY(p.row) + CELL * 0.5;
      if (Math.hypot(b.x - px, b.y - py) < BALL_R + 14) {
        if (p.kind === 'ball' && !p.used) {
          p.used = true;
          bonusBalls++;
          floats.push({ x: px, y: py, txt: '+1', col: '#4ade80', life: 0.7 });
          rings.push({ x: px, y: py, r: 6, maxR: 34, col: '#4ade80', life: 0.3, maxLife: 0.3 });
          if (window.BallzAudio) window.BallzAudio.playPickup();
          pickups.splice(i, 1);
        } else if (p.kind === 'laser') {
          p.used = true;
          p.pulse = 1;
          triggerLaserRow(p.row);
        }
      }
    }

    // Block AABB collisions
    for (let i = blocks.length - 1; i >= 0; i--) {
      const blk = blocks[i];
      const bx = colToX(blk.col);
      const by = rowToY(blk.row);
      const cx = clamp(b.x, bx, bx + CELL);
      const cy = clamp(b.y, by, by + CELL);
      const dx = b.x - cx;
      const dy = b.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < BALL_R * BALL_R) {
        const d = Math.sqrt(d2);
        if (d > 0.001) {
          const push = BALL_R - d;
          b.x += (dx / d) * push;
          b.y += (dy / d) * push;
          if (Math.abs(dx) > Math.abs(dy)) b.vx = dx > 0 ? Math.abs(b.vx) : -Math.abs(b.vx);
          else b.vy = dy > 0 ? Math.abs(b.vy) : -Math.abs(b.vy);
        } else {
          b.vy = -b.vy;
        }

        // Anti-horizontal-loop guard
        if (Math.abs(b.vy) < 88) {
          b.vy = (b.vy >= 0 ? 1 : -1) * 95;
          const spd = Math.hypot(b.vx, b.vy) || 1;
          b.vx = (b.vx / spd) * BALL_SPEED;
          b.vy = (b.vy / spd) * BALL_SPEED;
        }

        blk.hp -= 1;
        blk.flash = 1;
        blk.pop = 1;
        hitCombo++;
        if (blk.hp <= 0) destroyBlock(blk);
        else if (window.BallzAudio) window.BallzAudio.playHit(hitCombo);
        break;
      }
    }
  }

  function update(dt) {
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);

    for (const blk of blocks) {
      if (blk.flash > 0) blk.flash = Math.max(0, blk.flash - dt * 7);
      if (blk.pop > 0) blk.pop = Math.max(0, blk.pop - dt * 9);
    }
    for (const p of pickups) {
      if (p.pulse > 0) p.pulse = Math.max(0, p.pulse - dt * 5);
    }

    if (phase === 'dropping') {
      dropAnim = Math.max(0, dropAnim - dt * 5.2);
      const ease = dropAnim * dropAnim;
      for (const b of blocks) b.yOff = -(CELL + GAP) * ease;
      for (const p of pickups) p.yOff = -(CELL + GAP) * ease;
      if (dropAnim <= 0) finishDrop();
    } else if (phase === 'firing') {
      flightElapsed += dt;
      // Gentle auto-acceleration if a crazy bounce lasts > 7s
      const autoBoost = flightElapsed > 7 ? Math.min(2.5, 1 + (flightElapsed - 7) * 0.25) : 1;
      const effMult = Math.max(speedMult, autoBoost);
      const simDt = dt * effMult;

      // Stream out balls rapidly
      if (toFire > 0) {
        fireTimer -= simDt;
        const interval = ballCount > 80 ? 0.028 : 0.038;
        while (toFire > 0 && fireTimer <= 0) {
          fireTimer += interval;
          toFire--;
          const hue = (190 + (ballCount - toFire) * 5) % 360;
          balls.push({
            x: launchX,
            y: LAUNCH_Y,
            vx: Math.cos(fireAngle) * BALL_SPEED,
            vy: Math.sin(fireAngle) * BALL_SPEED,
            active: true,
            recalled: false,
            hue
          });
        }
      }

      // Sub-step physics so fast balls never tunnel through blocks
      const subSteps = Math.max(2, Math.ceil(effMult * 2));
      const subDt = simDt / subSteps;
      for (let s = 0; s < subSteps; s++) {
        for (let i = 0; i < balls.length; i++) {
          if (balls[i].active) stepBall(balls[i], subDt);
        }
      }
      balls = balls.filter((b) => b.active);

      if (toFire === 0 && balls.length === 0) {
        beginNextRound();
      }
    }

    // FX updates
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { particles.splice(i, 1); continue; }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 260 * dt;
      pt.vx *= 0.96;
    }
    for (let i = beams.length - 1; i >= 0; i--) {
      beams[i].life -= dt;
      if (beams[i].life <= 0) beams.splice(i, 1);
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life -= dt;
      if (r.life <= 0) { rings.splice(i, 1); continue; }
      r.r = 8 + (r.maxR - 8) * (1 - r.life / r.maxLife);
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life -= dt;
      f.y -= 36 * dt;
      if (f.life <= 0) floats.splice(i, 1);
    }
  }

  // ---- Aim Preview Raycast (1 wall/block bounce!) ----
  function computeAimLine(ang) {
    let x = launchX, y = LAUNCH_Y;
    let dx = Math.cos(ang), dy = Math.sin(ang);
    const pts = [{ x, y }];
    let rem = 480;

    for (let b = 0; b < 2 && rem > 0; b++) {
      let bestT = rem;
      let hitWall = false;
      let nx = 0, ny = 0;

      if (dx < -1e-4) { const t = (4 + BALL_R - x) / dx; if (t > 1 && t < bestT) { bestT = t; hitWall = true; nx = 1; ny = 0; } }
      if (dx >  1e-4) { const t = (W - 4 - BALL_R - x) / dx; if (t > 1 && t < bestT) { bestT = t; hitWall = true; nx = -1; ny = 0; } }
      if (dy < -1e-4) { const t = (4 + BALL_R - y) / dy; if (t > 1 && t < bestT) { bestT = t; hitWall = true; nx = 0; ny = 1; } }

      for (const blk of blocks) {
        const rx0 = colToX(blk.col) - BALL_R, rx1 = rx0 + CELL + BALL_R * 2;
        const ry0 = rowToY(blk.row) - BALL_R, ry1 = ry0 + CELL + BALL_R * 2;
        const ix = Math.abs(dx) > 1e-4 ? 1 / dx : 1e12;
        const iy = Math.abs(dy) > 1e-4 ? 1 / dy : 1e12;
        const t1 = (rx0 - x) * ix, t2 = (rx1 - x) * ix;
        const t3 = (ry0 - y) * iy, t4 = (ry1 - y) * iy;
        const tminX = Math.min(t1, t2), tmaxX = Math.max(t1, t2);
        const tminY = Math.min(t3, t4), tmaxY = Math.max(t3, t4);
        const tEnter = Math.max(tminX, tminY);
        const tExit = Math.min(tmaxX, tmaxY);
        if (tExit >= Math.max(1, tEnter) && tEnter > 1 && tEnter < bestT) {
          bestT = tEnter;
          hitWall = true;
          if (tminX > tminY) { nx = dx > 0 ? -1 : 1; ny = 0; }
          else { nx = 0; ny = dy > 0 ? -1 : 1; }
        }
      }

      x += dx * bestT;
      y += dy * bestT;
      pts.push({ x, y });
      rem -= bestT;
      if (hitWall && b === 0) {
        if (nx !== 0) dx = -dx;
        if (ny !== 0) dy = -dy;
        rem = Math.min(rem, 150);
      } else break;
    }
    return pts;
  }

  // ---- Rendering ----
  function drawRoundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function render() {
    ctx.save();
    if (shakeTime > 0) {
      const m = (shakeTime / 0.22) * 5;
      ctx.translate((Math.random() - 0.5) * m * 2, (Math.random() - 0.5) * m * 2);
    }

    // Background & subtle grid
    ctx.fillStyle = '#0a0f22';
    ctx.fillRect(0, 0, W, H);

    // Subtle danger horizon line
    const dangerY = rowToY(DANGER_ROW) - 3;
    ctx.strokeStyle = mode === 'zen' ? 'rgba(56, 189, 248, 0.22)' : 'rgba(244, 63, 94, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(MARGIN, dangerY);
    ctx.lineTo(W - MARGIN, dangerY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Laser beams
    for (const bm of beams) {
      const a = bm.life / bm.maxLife;
      ctx.save();
      ctx.globalAlpha = a * 0.85;
      ctx.fillStyle = '#38bdf8';
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 18;
      ctx.fillRect(0, bm.y - 6 * a, W, 12 * a);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, bm.y - 2 * a, W, 4 * a);
      ctx.restore();
    }

    // Blocks
    for (const blk of blocks) {
      const shrink = blk.pop * 3.5;
      const x = colToX(blk.col) + shrink * 0.5;
      const y = rowToY(blk.row) + blk.yOff + shrink * 0.5;
      const sz = CELL - shrink;
      const col = blk.kind === 'bomb' ? '#fb923c' : hpColor(blk.hp);

      ctx.save();
      ctx.shadowColor = col;
      ctx.shadowBlur = blk.flash > 0 ? 18 : 8;
      drawRoundRect(x, y, sz, sz, 10);
      ctx.fillStyle = blk.flash > 0.4 ? '#ffffff' : 'rgba(15, 23, 42, 0.88)';
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = col;
      ctx.stroke();

      // Inner neon fill glow
      drawRoundRect(x + 3, y + 3, sz - 6, sz - 6, 7);
      ctx.fillStyle = col;
      ctx.globalAlpha = blk.flash > 0 ? 0.45 : 0.22;
      ctx.fill();
      ctx.restore();

      // HP number / bomb icon
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${blk.hp >= 100 ? 15 : 17}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(blk.kind === 'bomb' ? `💥${blk.hp}` : String(blk.hp), x + sz * 0.5, y + sz * 0.5 + 1);
    }

    // Pickups (+1 emerald ball & lightning laser orb)
    const t = performance.now() * 0.005;
    for (const p of pickups) {
      const cx = colToX(p.col) + CELL * 0.5;
      const cy = rowToY(p.row) + p.yOff + CELL * 0.5;
      const isBall = p.kind === 'ball';
      const col = isBall ? '#4ade80' : '#38bdf8';
      const r = 12 + Math.sin(t) * 1.8 + p.pulse * 5;

      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.shadowColor = col;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 12px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isBall ? '+1' : '⚡', cx, cy + 0.5);
      ctx.restore();
    }

    // Aim dotted preview
    if (phase === 'aim' && aiming) {
      const pts = computeAimLine(aimAngle);
      ctx.save();
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 7]);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
      ctx.restore();
    }

    // Launch anchor ball & count badge
    const anchorX = nextLaunchX !== null ? nextLaunchX : launchX;
    ctx.save();
    ctx.shadowColor = '#67e8f9';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(anchorX, LAUNCH_Y, BALL_R + 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const remLabel = phase === 'firing' ? toFire : ballCount;
    if (remLabel > 0) {
      ctx.fillStyle = '#67e8f9';
      ctx.font = '900 13px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`×${remLabel}`, anchorX, LAUNCH_Y + 21);
    }

    // Flying neon balls
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      ctx.fillStyle = `hsl(${b.hue}, 95%, 72%)`;
      ctx.beginPath();
      ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x - 1.5, b.y - 1.5, BALL_R * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shockwave rings
    for (const r of rings) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, r.life / r.maxLife) * 0.7;
      ctx.strokeStyle = r.col;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const pt of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.col;
      ctx.fillRect(pt.x - pt.sz * 0.5, pt.y - pt.sz * 0.5, pt.sz, pt.sz);
      ctx.restore();
    }

    // Floating labels
    for (const f of floats) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle = f.col;
      ctx.font = '900 14px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.txt, f.x, f.y);
      ctx.restore();
    }

    ctx.restore();
  }

  // ---- Input Handling (Direct Point OR Pull-Back Slingshot — both work!) ----
  function getPos(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H
    };
  }

  function updateAimFromPos(p) {
    let dx = p.x - launchX;
    let dy = p.y - LAUNCH_Y;
    // If pulling downward below launch line, invert like a slingshot!
    if (dy > 14) { dx = -dx; dy = -dy; }
    if (Math.hypot(dx, dy) < 12) return;
    let ang = Math.atan2(dy, dx);
    if (ang > 0) ang = dx >= 0 ? -0.16 : -Math.PI + 0.16;
    aimAngle = clamp(ang, -Math.PI + 0.16, -0.16);
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (phase !== 'aim') return;
    if (window.BallzAudio) window.BallzAudio.unlock();
    canvas.setPointerCapture(e.pointerId);
    aiming = true;
    updateAimFromPos(getPos(e.clientX, e.clientY));
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!aiming || phase !== 'aim') return;
    updateAimFromPos(getPos(e.clientX, e.clientY));
  });

  function finishAim() {
    if (!aiming) return;
    aiming = false;
    if (phase === 'aim') launchSwarm(aimAngle);
  }

  canvas.addEventListener('pointerup', finishAim);
  canvas.addEventListener('pointercancel', () => { aiming = false; });

  // ---- UI Controls ----
  modeSwitch.querySelectorAll('.mode-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      mode = btn.dataset.mode;
      modeSwitch.querySelectorAll('.mode-pill').forEach((x) => x.classList.toggle('active', x === btn));
      startNewGame();
    });
  });

  btnFast.addEventListener('click', () => {
    speedMult = speedMult === 1 ? 2 : speedMult === 2 ? 3 : 1;
    btnFast.classList.toggle('active', speedMult > 1);
    btnFast.textContent = speedMult === 1 ? '⏩ 加速 2×' : `⏩ ${speedMult}× 加速中`;
  });

  btnRecall.addEventListener('click', recallAllBalls);
  btnReset.addEventListener('click', startNewGame);
  btnPlayAgain.addEventListener('click', startNewGame);

  function syncAudioUi() {
    if (!window.BallzAudio) return;
    btnMusic.classList.toggle('muted', !window.BallzAudio.isMusicOn());
    btnSfx.classList.toggle('muted', !window.BallzAudio.isSfxOn());
  }
  btnMusic.addEventListener('click', () => {
    if (!window.BallzAudio) return;
    window.BallzAudio.toggleMusic();
    syncAudioUi();
  });
  btnSfx.addEventListener('click', () => {
    if (!window.BallzAudio) return;
    window.BallzAudio.toggleSfx();
    syncAudioUi();
  });

  // HiDPI setup
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();

  // Safe frame-1 dt loop
  let lastTime = null;
  function loop(now) {
    requestAnimationFrame(loop);
    if (lastTime === null) { lastTime = now; return; }
    const dt = Math.max(0, Math.min(0.033, (now - lastTime) / 1000));
    lastTime = now;
    update(dt);
    render();
  }

  syncAudioUi();
  startNewGame();
  requestAnimationFrame(loop);
})();
