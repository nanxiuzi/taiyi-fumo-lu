/**
 * 《太乙伏魔录 · 青岚守夜》微信小游戏纯 Canvas 入口
 * 复用根目录 assets/ 下的全部透明 PNG 序列帧与国风音画资源，支持：
 * - 单指拖动走位、自动索敌施法、灵珠磁吸掉落
 * - 阵亡激励视频复活 & 结算激励视频双倍功德
 * - 微信本地存储 + 好友榜分数上报
 */
const wxAdapter = require('./wx-adapter');

const W = 540;
const H = 860;
const SAVE_KEY = 'taiyi_wx_save_v1';

const vp = wxAdapter.createViewport(W, H);
const { ctx } = vp;

const sprites = {
  taoist: { rec: wxAdapter.loadImage('assets/taoist.png'), frames: 4 },
  zombie: { rec: wxAdapter.loadImage('assets/zombie.png'), frames: 2 },
  ghost: { rec: wxAdapter.loadImage('assets/ghost.png'), frames: 2 },
  guard: { rec: wxAdapter.loadImage('assets/guard.png'), frames: 2 },
  boss: { rec: wxAdapter.loadImage('assets/boss.png'), frames: 2 },
  talisman: { rec: wxAdapter.loadImage('assets/talisman.png'), frames: 1 },
  sword: { rec: wxAdapter.loadImage('assets/sword.png'), frames: 1 },
};

const bgm = wxAdapter.createAudio('assets/audio/bgm_night.mp3', true, 0.32);
const sfxCast = wxAdapter.createAudio('assets/audio/sfx_cast.wav', false, 0.25);
const sfxLevelup = wxAdapter.createAudio('assets/audio/sfx_levelup.wav', false, 0.35);

const save = wxAdapter.loadStorage(SAVE_KEY, { merit: 0, bestScore: 0 });

let state = 'start'; // 'start' | 'playing' | 'revive' | 'ended'
let elapsed = 0;
let spawnClock = 0;
let score = 0;
let level = 1;
let exp = 0;
let expNeed = 7;
let hasRevived = false;
let doubleClaimed = false;
let lastTime = Date.now();

const pointer = { active: false, x: W / 2, y: H / 2 };
const player = { x: W / 2, y: H / 2 + 40, r: 17, hp: 100, maxHp: 100, invuln: 0, cool: 0, facing: 1, walkAnim: 0, moving: false };
let enemies = [];
let shots = [];
let gems = [];

function drawSprite(key, frame, x, y, w, h) {
  const s = sprites[key];
  if (!s || !s.rec.ready) return false;
  const fw = s.rec.img.width / s.frames;
  ctx.drawImage(s.rec.img, (frame % s.frames) * fw, 0, fw, s.rec.img.height, x, y, w, h);
  return true;
}

function resetRun() {
  state = 'playing';
  elapsed = 0;
  spawnClock = 0;
  score = 0;
  level = 1;
  exp = 0;
  expNeed = 7;
  hasRevived = false;
  doubleClaimed = false;
  Object.assign(player, { x: W / 2, y: H / 2 + 40, hp: 100, maxHp: 100, invuln: 0, cool: 0 });
  enemies = [];
  shots = [];
  gems = [];
  bgm.play();
}

function finishRun() {
  state = 'ended';
  bgm.pause();
  save.merit += score;
  if (score > save.bestScore) save.bestScore = score;
  wxAdapter.saveStorage(SAVE_KEY, save);
  wxAdapter.submitWxFriendScore(save.bestScore);
}

function update(dt) {
  if (state !== 'playing') return;
  elapsed += dt;
  if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);

  if (pointer.active) {
    const dx = pointer.x - player.x;
    const dy = pointer.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d > 8) {
      player.x = Math.max(24, Math.min(W - 24, player.x + (dx / d) * 220 * dt));
      player.y = Math.max(88, Math.min(H - 36, player.y + (dy / d) * 220 * dt));
      player.facing = dx >= 0 ? 1 : -1;
      player.moving = true;
      player.walkAnim += dt * 9;
    } else {
      player.moving = false;
    }
  } else {
    player.moving = false;
  }

  spawnClock -= dt;
  if (spawnClock <= 0) {
    spawnClock = Math.max(0.4, 1.05 - elapsed * 0.008);
    const kind = Math.random() < 0.45 ? 'ghost' : 'zombie';
    const side = Math.floor(Math.random() * 4);
    const x = side === 2 ? -24 : side === 3 ? W + 24 : 30 + Math.random() * (W - 60);
    const y = side === 0 ? -24 : side === 1 ? H + 24 : 90 + Math.random() * (H - 130);
    enemies.push({ kind, x, y, r: 16, hp: Math.round((kind === 'ghost' ? 28 : 42) * (1 + elapsed / 75)), speed: kind === 'ghost' ? 92 : 74, xp: 3, score: 25 });
  }

  player.cool -= dt;
  if (player.cool <= 0 && enemies.length > 0) {
    player.cool = Math.max(0.22, 0.54 - (level - 1) * 0.03);
    let target = enemies[0];
    let bestD = Infinity;
    enemies.forEach((e) => {
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < bestD) { bestD = d; target = e; }
    });
    if (bestD < 360) {
      const ang = Math.atan2(target.y - player.y, target.x - player.x);
      shots.push({ x: player.x, y: player.y, vx: Math.cos(ang) * 460, vy: Math.sin(ang) * 460, dmg: 24 + (level - 1) * 6, life: 1.0 });
      sfxCast.stop();
      sfxCast.play();
    }
  }

  shots.forEach((s) => {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.life -= dt;
    enemies.forEach((e) => {
      if (s.life > 0 && e.hp > 0 && Math.hypot(s.x - e.x, s.y - e.y) < e.r + 8) {
        e.hp -= s.dmg;
        s.life = 0;
      }
    });
  });
  shots = shots.filter((s) => s.life > 0);

  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e.hp <= 0) {
      score += e.score;
      gems.push({ x: e.x, y: e.y, xp: e.xp });
      enemies.splice(i, 1);
      continue;
    }
    const ang = Math.atan2(player.y - e.y, player.x - e.x);
    e.x += Math.cos(ang) * e.speed * dt;
    e.y += Math.sin(ang) * e.speed * dt;
    if (Math.hypot(e.x - player.x, e.y - player.y) < e.r + player.r && player.invuln <= 0) {
      player.hp -= 12;
      player.invuln = 0.45;
      if (player.hp <= 0) {
        player.hp = 0;
        if (!hasRevived) {
          state = 'revive';
        } else {
          finishRun();
        }
        return;
      }
    }
  }

  for (let i = gems.length - 1; i >= 0; i--) {
    const g = gems[i];
    const dx = player.x - g.x;
    const dy = player.y - g.y;
    const d = Math.hypot(dx, dy);
    if (d < 120 && d > 1) {
      g.x += (dx / d) * 380 * dt;
      g.y += (dy / d) * 380 * dt;
    }
    if (d < player.r + 12) {
      gems.splice(i, 1);
      exp += g.xp;
      if (exp >= expNeed) {
        exp -= expNeed;
        expNeed = Math.ceil(expNeed * 1.32);
        level += 1;
        sfxLevelup.stop();
        sfxLevelup.play();
      }
    }
  }
}

function drawButton(x, y, w, h, label, bg, fg) {
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#ebc878';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = fg;
  ctx.font = 'bold 22px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2);
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#060e12';
  ctx.fillRect(0, 0, vp.canvas.width, vp.canvas.height);

  ctx.setTransform(vp.scale, 0, 0, vp.scale, vp.offsetX, vp.offsetY);
  ctx.fillStyle = '#12262b';
  ctx.fillRect(0, 0, W, H);

  // 灵珠
  gems.forEach((g) => {
    ctx.fillStyle = '#6bc0a0';
    ctx.beginPath();
    ctx.arc(g.x, g.y, 5, 0, Math.PI * 2);
    ctx.fill();
  });

  // 敌人
  enemies.forEach((e) => {
    const frame = Math.floor(elapsed * 4) % 2;
    if (!drawSprite(e.kind, frame, e.x - 27, e.y - 27, 54, 54)) {
      ctx.fillStyle = '#628075';
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // 符箓弹道
  shots.forEach((s) => {
    if (!drawSprite('talisman', 0, s.x - 10, s.y - 16, 20, 32)) {
      ctx.fillStyle = '#ebc878';
      ctx.fillRect(s.x - 5, s.y - 9, 10, 18);
    }
  });

  // 玩家
  ctx.save();
  ctx.translate(player.x, player.y);
  if (player.facing < 0) ctx.scale(-1, 1);
  const frame = player.moving ? Math.floor(player.walkAnim) % 4 : 0;
  drawSprite('taoist', frame, -32, -34, 64, 64);
  ctx.restore();

  // 顶部 HUD
  ctx.fillStyle = 'rgba(6, 14, 18, 0.72)';
  ctx.fillRect(0, 0, W, 68);
  ctx.fillStyle = '#ebc878';
  ctx.font = 'bold 20px serif';
  ctx.textAlign = 'left';
  ctx.fillText(`功德 ${score}  炼气 ${level} 重`, 20, 40);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8ef5b5';
  ctx.fillText(`气血 ${Math.ceil(player.hp)}/${player.maxHp}`, W - 20, 40);

  if (state === 'start') {
    ctx.fillStyle = 'rgba(6, 14, 18, 0.78)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#f3ead6';
    ctx.font = 'bold 44px serif';
    ctx.textAlign = 'center';
    ctx.fillText('太乙伏魔录', W / 2, 310);
    ctx.font = '20px serif';
    ctx.fillStyle = '#ebc878';
    ctx.fillText(`功德总池：${save.merit}   最高功德：${save.bestScore}`, W / 2, 365);
    drawButton(130, 430, 280, 62, '拔剑入阵', '#c94a34', '#fff7e2');
  } else if (state === 'revive') {
    ctx.fillStyle = 'rgba(6, 14, 18, 0.8)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#f3ead6';
    ctx.font = 'bold 34px serif';
    ctx.textAlign = 'center';
    ctx.fillText('道体垂危 · 是否续命？', W / 2, 330);
    drawButton(110, 390, 320, 60, '观影复活 · 满血再战', '#c94a34', '#fff7e2');
    drawButton(150, 475, 240, 52, '直接结算', '#1b2e34', '#ebc878');
  } else if (state === 'ended') {
    ctx.fillStyle = 'rgba(6, 14, 18, 0.82)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#f3ead6';
    ctx.font = 'bold 38px serif';
    ctx.textAlign = 'center';
    ctx.fillText('本局结算', W / 2, 300);
    ctx.font = '24px serif';
    ctx.fillStyle = '#ebc878';
    ctx.fillText(`获得功德 +${score}`, W / 2, 355);
    if (!doubleClaimed && score > 0) {
      drawButton(110, 405, 320, 58, '观影领取双倍功德', '#c98f32', '#1c1206');
    }
    drawButton(130, 485, 280, 58, '再入此阵', '#c94a34', '#fff7e2');
  }
}

wx.onTouchStart((e) => {
  const t = e.touches && e.touches[0];
  if (!t) return;
  const p = vp.toLogical(t.clientX, t.clientY);
  pointer.active = true;
  pointer.x = p.x;
  pointer.y = p.y;

  if (state === 'start' && p.x >= 130 && p.x <= 410 && p.y >= 430 && p.y <= 492) {
    resetRun();
  } else if (state === 'revive') {
    if (p.x >= 110 && p.x <= 430 && p.y >= 390 && p.y <= 450) {
      wxAdapter.showRewardedAd('revive').then((res) => {
        if (res.rewarded) {
          hasRevived = true;
          player.hp = player.maxHp;
          player.invuln = 2.6;
          state = 'playing';
        }
      });
    } else if (p.x >= 150 && p.x <= 390 && p.y >= 475 && p.y <= 527) {
      finishRun();
    }
  } else if (state === 'ended') {
    if (!doubleClaimed && score > 0 && p.x >= 110 && p.x <= 430 && p.y >= 405 && p.y <= 463) {
      wxAdapter.showRewardedAd('doubleMerit').then((res) => {
        if (res.rewarded) {
          doubleClaimed = true;
          save.merit += score;
          score *= 2;
          if (score > save.bestScore) save.bestScore = score;
          wxAdapter.saveStorage(SAVE_KEY, save);
          wxAdapter.submitWxFriendScore(save.bestScore);
        }
      });
    } else if (p.x >= 130 && p.x <= 410 && p.y >= 485 && p.y <= 543) {
      resetRun();
    }
  }
});

wx.onTouchMove((e) => {
  const t = e.touches && e.touches[0];
  if (!t) return;
  const p = vp.toLogical(t.clientX, t.clientY);
  pointer.x = p.x;
  pointer.y = p.y;
});

wx.onTouchEnd(() => {
  pointer.active = false;
});

function loop() {
  const now = Date.now();
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
