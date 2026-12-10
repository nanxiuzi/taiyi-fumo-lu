// 导错目录守卫：微信小游戏没有 DOM，本文件是【网页版】入口。
// 若在微信开发者工具里直接导入了仓库根目录，会在这里给出明确指引而不是 document 报错。
if (typeof document === 'undefined' || typeof document.querySelector !== 'function') {
  throw new Error(
    '微信小游戏请勿导入仓库根目录！\n' +
    '正确做法：先在项目根执行 npm run build:wx，\n' +
    '然后在微信开发者工具【导入项目】中选择 dist-wx/ 目录。\n' +
    '（根目录是网页版入口，wx-minigame/ 是小程序源码，dist-wx/ 是可直接导入的构建产物）'
  );
}

// 启动诊断：任何未捕获错误都直接画到画布/页面上，便于真机与受限环境排查
window.__taiyiBoot = { ok: false, errs: [] };
window.__taiyiShowError = function (msg) {
  try {
    const cv = document.querySelector('#game');
    if (cv && cv.getContext) {
      const c2 = cv.getContext('2d');
      if (c2) {
        c2.setTransform(1, 0, 0, 1, 0, 0);
        c2.fillStyle = '#060e12';
        c2.fillRect(0, 0, cv.width, cv.height);
        c2.fillStyle = '#c94a34';
        c2.font = 'bold 26px sans-serif';
        c2.textAlign = 'left';
        const lines = String(msg).split('\n').slice(0, 8);
        lines.forEach((ln, i) => c2.fillText(ln.slice(0, 46), 16, 60 + i * 34));
        c2.fillStyle = '#ebc878';
        c2.font = '20px sans-serif';
        c2.fillText('请将此画面截图发给开发者', 16, cv.height - 30);
      }
    }
  } catch (_) {}
  try {
    let pre = document.querySelector('#bootError');
    if (!pre) {
      pre = document.createElement('pre');
      pre.id = 'bootError';
      pre.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;background:#060e12;color:#ff6b4a;font:12px monospace;padding:8px;white-space:pre-wrap;margin:0';
      (document.body || document.documentElement).appendChild(pre);
    }
    pre.textContent = '启动错误: ' + msg;
    document.title = '启动错误 - 太乙伏魔录';
  } catch (_) {}
};
window.addEventListener('error', (e) => {
  const msg = (e && e.error && e.error.stack) || (e && e.message) || String(e);
  window.__taiyiBoot.errs.push(msg);
  window.__taiyiShowError(msg);
});
window.addEventListener('unhandledrejection', (e) => {
  const msg = 'Promise: ' + ((e && e.reason && (e.reason.stack || e.reason.message)) || String(e && e.reason));
  window.__taiyiBoot.errs.push(msg);
  window.__taiyiShowError(msg);
});

(() => {
  const canvas = document.querySelector('#game');
  const ctx = canvas.getContext('2d');
  // 老旧 WebView 无 roundRect 时退化为普通矩形
  if (typeof ctx.roundRect !== 'function') {
    ctx.roundRect = function (x, y, w, h) {
      this.rect(x, y, w, h);
    };
  }
  const W = 540;
  const H = 860;
  // 大世界：本局战场尺寸（远大于视口），镜头跟随玩家卷动
  const WORLD_W = 1620;
  const WORLD_H = 2160;
  const $ = (sel) => document.querySelector(sel);
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const rand = (a, b) => a + Math.random() * (b - a);

  // =========================================================
  // 1. 存档与局外功德成长系统（localStorage 持久化）
  // =========================================================
  const LEGACY_KEY = 'taiyi_best_merit_v1';
  const SAVE_KEY = 'taiyi_save_v2';

  const TALENT_DEFS = [
    {
      id: 'attack',
      name: '三清炼气',
      desc: (lv) => `基础符箓伤害 +${lv * 6}（下级 +6）`,
      maxDesc: (lv) => `基础符箓伤害 +${lv * 6}（已圆满）`,
      maxLv: 5,
      costs: [120, 220, 360, 540, 780],
    },
    {
      id: 'hp',
      name: '玄门筑基',
      desc: (lv) => `道体气血上限 +${lv * 25}（下级 +25）`,
      maxDesc: (lv) => `道体气血上限 +${lv * 25}（已圆满）`,
      maxLv: 5,
      costs: [100, 190, 310, 470, 680],
    },
    {
      id: 'speed',
      name: '缩地成寸',
      desc: (lv) => `基础移动速度 +${lv * 16}（下级 +16）`,
      maxDesc: (lv) => `基础移动速度 +${lv * 16}（已圆满）`,
      maxLv: 5,
      costs: [100, 180, 290, 440, 640],
    },
    {
      id: 'crit',
      name: '雷火引灵',
      desc: (lv) => `初始法术暴击 +${lv * 4}%（下级 +4%）`,
      maxDesc: (lv) => `初始法术暴击 +${lv * 4}%（已圆满）`,
      maxLv: 5,
      costs: [140, 250, 400, 600, 850],
    },
  ];

  // =========================================================
  // 2. 三大历练关卡配置（青岚山 · 义庄 · 兰若寺）
  // =========================================================
  const STAGES = [
    {
      id: 'qinglan',
      name: '青岚山',
      subtitle: '青岚山 · 守夜试炼',
      desc: '青岚夜雾起，百鬼叩山门。御符引雷，守得天明。',
      bossName: '山魈妖王',
      bossSprite: 'boss',
      bossHp: 1100,
      bossSpeed: 58,
      bossScore: 600,
      clearBonus: 200,
      difficulty: 1.0,
      spawnWeights: { guard: 0.22, ghost: 0.54 },
      winText: '青灯未灭，山魈伏诛，青岚山门已安。',
      bossPattern: 'shockwave',
      scenery: 'mountain',
      theme: {
        bgInner: '#13282e',
        bgOuter: '#091519',
        grid: 'rgba(122, 174, 156, 0.06)',
        ring: 'rgba(235, 200, 120, 0.075)',
        wisp: '#7ad4b4',
      },
    },
    {
      id: 'yizhuang',
      requires: 'qinglan',
      name: '乱葬义庄',
      subtitle: '乱葬义庄 · 镇尸夜巡',
      desc: '阴风吹古棺，千年尸王破封而出，须以雷火镇煞。',
      bossName: '千年尸王',
      bossSprite: 'boss_corpse',
      bossHp: 1650,
      bossSpeed: 64,
      bossScore: 850,
      clearBonus: 350,
      difficulty: 1.35,
      spawnWeights: { guard: 0.34, ghost: 0.52 },
      winText: '紫煞散尽，尸王归尘，义庄重归宁静。',
      bossPattern: 'curse',
      scenery: 'graveyard',
      theme: {
        bgInner: '#1d152a',
        bgOuter: '#0b0812',
        grid: 'rgba(164, 126, 204, 0.065)',
        ring: 'rgba(182, 134, 232, 0.09)',
        wisp: '#b48bf2',
      },
    },
    {
      id: 'endless',
      requires: 'yizhuang',
      name: '无尽试炼',
      subtitle: '无尽试炼 · 百鬼夜行',
      desc: '妖潮无穷无尽，愈战愈凶。能守多久，便守多久。',
      bossName: '镇守妖神',
      bossSprite: 'boss',
      bossHp: 1900,
      bossSpeed: 64,
      bossScore: 700,
      clearBonus: 0,
      difficulty: 1.5,
      spawnWeights: { guard: 0.30, ghost: 0.55 },
      endless: true,
      bossPattern: 'shockwave',
      scenery: 'mountain',
      theme: {
        bgInner: '#101f26',
        bgOuter: '#05090d',
        grid: 'rgba(122, 174, 156, 0.06)',
        ring: 'rgba(235, 200, 120, 0.08)',
        wisp: '#8adcc0',
      },
    },
    {
      id: 'lanruo',
      requires: 'yizhuang',
      name: '兰若寺',
      subtitle: '兰若寺 · 斩妖除魔',
      desc: '古刹红灯摇，古槐妖姥统御幽魂，唯太乙剑气可破。',
      bossName: '古槐妖姥',
      bossSprite: 'boss_tree',
      bossHp: 2300,
      bossSpeed: 68,
      bossScore: 1200,
      clearBonus: 500,
      difficulty: 1.75,
      spawnWeights: { guard: 0.30, ghost: 0.70 },
      winText: '古槐化灰，兰若重明，人间再无鬼灯迷途。',
      bossPattern: 'lantern',
      scenery: 'temple',
      theme: {
        bgInner: '#24131a',
        bgOuter: '#0c070a',
        grid: 'rgba(218, 118, 102, 0.065)',
        ring: 'rgba(242, 168, 116, 0.09)',
        wisp: '#f09470',
      },
    },
  ];

  function loadSave() {
    let legacyBest = 0;
    try {
      legacyBest = Number(localStorage.getItem(LEGACY_KEY) || 0);
    } catch (_) {
      // 受限环境（如无 allow-same-origin 的 iframe）：localStorage 访问直接抛错，降级为纯内存存档
    }
    const fallback = {
      merit: 0,
      bestScore: legacyBest,
      clearedStages: [],
      selectedStage: 'qinglan',
      talents: { attack: 0, hp: 0, speed: 0, crit: 0 },
      endlessBest: 0,
      runsPlayed: 0,
    };
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return {
        endlessBest: Math.max(0, Number(parsed.endlessBest) || 0),
        merit: Math.max(0, Number(parsed.merit) || 0),
        bestScore: Math.max(legacyBest, Number(parsed.bestScore) || 0),
        runsPlayed: Math.max(0, Math.floor(Number(parsed.runsPlayed) || 0)),
        clearedStages: Array.isArray(parsed.clearedStages) ? parsed.clearedStages : [],
        selectedStage: STAGES.some((s) => s.id === parsed.selectedStage) ? parsed.selectedStage : 'qinglan',
        talents: {
          attack: clamp(Number(parsed.talents?.attack) || 0, 0, 5),
          hp: clamp(Number(parsed.talents?.hp) || 0, 0, 5),
          speed: clamp(Number(parsed.talents?.speed) || 0, 0, 5),
          crit: clamp(Number(parsed.talents?.crit) || 0, 0, 5),
        },
      };
    } catch (_) {
      return fallback;
    }
  }

  let save = loadSave();

  function persistSave() {
    // runsPlayed 只用于新手期判定，不落盘（老档兼容）
    const persistData = Object.assign({}, save);
    delete persistData.runsPlayed;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(persistData));
      localStorage.setItem(LEGACY_KEY, String(save.bestScore));
    } catch (_) {}
    if (window.TaiyiPlatform && typeof window.TaiyiPlatform.saveCloudSave === 'function') {
      window.TaiyiPlatform.saveCloudSave(SAVE_KEY, save);
    }
  }

  function mergeCloudSave(cloud) {
    if (!cloud || typeof cloud !== 'object') return false;
    const mergedStages = Array.from(
      new Set([
        ...(Array.isArray(save.clearedStages) ? save.clearedStages : []),
        ...(Array.isArray(cloud.clearedStages) ? cloud.clearedStages : []),
      ])
    );
    const endlessBest = Math.max(save.endlessBest || 0, Math.max(0, Number(cloud.endlessBest) || 0));
    const next = {
      merit: Math.max(save.merit, Math.max(0, Number(cloud.merit) || 0)),
      bestScore: Math.max(save.bestScore, Math.max(0, Number(cloud.bestScore) || 0)),
      clearedStages: mergedStages,
      selectedStage: STAGES.some((s) => s.id === save.selectedStage) ? save.selectedStage : 'qinglan',
      talents: {
        attack: Math.max(save.talents.attack, clamp(Number(cloud.talents?.attack) || 0, 0, 5)),
        hp: Math.max(save.talents.hp, clamp(Number(cloud.talents?.hp) || 0, 0, 5)),
        speed: Math.max(save.talents.speed, clamp(Number(cloud.talents?.speed) || 0, 0, 5)),
        crit: Math.max(save.talents.crit, clamp(Number(cloud.talents?.crit) || 0, 0, 5)),
      },
      endlessBest,
    };
    const changed = JSON.stringify(next) !== JSON.stringify(save);
    save = next;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
      localStorage.setItem(LEGACY_KEY, String(save.bestScore));
    } catch (_) {}
    if (changed) {
      renderStagePicker();
      updateHud();
    }
    return changed;
  }

  function isStageUnlocked(stageIndex) {
    const st = STAGES[stageIndex];
    if (!st.requires) return true;
    return save.clearedStages.includes(st.requires);
  }

  function getCurrentStage() {
    const idx = STAGES.findIndex((s) => s.id === save.selectedStage);
    if (idx >= 0 && isStageUnlocked(idx)) return STAGES[idx];
    save.selectedStage = 'qinglan';
    return STAGES[0];
  }

  function isEndlessRun() {
    return Boolean(activeStage && activeStage.endless);
  }

  // =========================================================
  // 3. 高精国风 PNG 序列帧素材加载
  // =========================================================
  const SPRITE_META = {
    taoist: { url: 'assets/taoist.png', frames: 4 },
    zombie: { url: 'assets/zombie.png', frames: 2 },
    ghost: { url: 'assets/ghost.png', frames: 2 },
    guard: { url: 'assets/guard.png', frames: 2 },
    boss: { url: 'assets/boss.png', frames: 2 },
    boss_corpse: { url: 'assets/boss_corpse.png', frames: 2 },
    boss_tree: { url: 'assets/boss_tree.png', frames: 2 },
    talisman: { url: 'assets/talisman.png', frames: 1 },
    sword: { url: 'assets/sword.png', frames: 1 },
  };
  const sprites = {};
  Object.entries(SPRITE_META).forEach(([key, meta]) => {
    const img = new Image();
    // 单文件版：内嵌 base64 data URI 优先，彻底规避贴图请求失败（真机/受限 webview）
    img.src = (window.__TAIYI_SPRITE_DATA__ && window.__TAIYI_SPRITE_DATA__[key]) || meta.url;
    sprites[key] = { img, frames: meta.frames };
  });

  function drawSpriteFrame(key, frameIndex, dx, dy, dw, dh) {
    const entry = sprites[key];
    if (!entry || !entry.img.complete || entry.img.naturalWidth <= 0) return false;
    const fw = entry.img.naturalWidth / entry.frames;
    const fh = entry.img.naturalHeight;
    const fi = ((frameIndex % entry.frames) + entry.frames) % entry.frames;
    ctx.drawImage(entry.img, fi * fw, 0, fw, fh, dx, dy, dw, dh);
    return true;
  }

  // 精灵贴图加载诊断：贴图未全部就绪时在右上角给出可见计数（真机/受限环境排查用）
  let nanFixes = 0;
  // 代码版本角标：用户一眼确认运行的是新代码（对抗陈旧缓存的终极诊断；升版时同步改此处与 index.html 的 ?v=）
  const BUILD_TAG = 'V5';
  function drawSpriteDiag() {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = state === 'playing' ? 'rgba(235, 200, 120, 0.4)' : 'rgba(235, 200, 120, 0.78)';
    ctx.font = (state === 'playing' ? 10 : 13) + 'px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('代码 ' + BUILD_TAG, 10, H - 12);
    ctx.restore();
    if (nanFixes > 0) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = 'rgba(6, 14, 18, 0.85)';
      ctx.fillRect(W - 232, 40, 224, 26);
      ctx.strokeStyle = '#ebc878';
      ctx.lineWidth = 1;
      ctx.strokeRect(W - 232, 40, 224, 26);
      ctx.fillStyle = '#ebc878';
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('坐标异常已自愈 ' + nanFixes + ' 次（曾致世界层隐身）', W - 222, 58);
      ctx.restore();
    }
    const keys = Object.keys(sprites);
    let ready = 0;
    for (const key of keys) {
      const s = sprites[key];
      if (s.img.complete && s.img.naturalWidth > 0) ready += 1;
    }
    if (ready === keys.length) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = 'rgba(6, 14, 18, 0.82)';
    ctx.fillRect(W - 172, 8, 164, 26);
    ctx.strokeStyle = '#c94a34';
    ctx.lineWidth = 1;
    ctx.strokeRect(W - 172, 8, 164, 26);
    ctx.fillStyle = '#ebc878';
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('贴图加载中 ' + ready + '/' + keys.length, W - 162, 26);
    ctx.restore();
  }

  // =========================================================
  // 4. 真实国风音频管线（循环 BGM + WAV 音效池 + Web Audio 兜底）
  // =========================================================
  let muted = false;
  let audioCtx = null;

  const bgm = new Audio('assets/audio/bgm_night.mp3');
  bgm.loop = true;
  bgm.volume = 0.34;
  bgm.preload = 'auto';

  const SFX_PATHS = {
    cast: 'assets/audio/sfx_cast.wav',
    thunder: 'assets/audio/sfx_thunder.wav',
    fire: 'assets/audio/sfx_fire.wav',
    levelup: 'assets/audio/sfx_levelup.wav',
    boss: 'assets/audio/sfx_boss.wav',
  };
  const sfxPools = {};
  Object.entries(SFX_PATHS).forEach(([name, src]) => {
    const size = name === 'cast' ? 4 : 2;
    sfxPools[name] = {
      idx: 0,
      nodes: Array.from({ length: size }, () => {
        const a = new Audio(src);
        a.preload = 'auto';
        a.volume = name === 'cast' ? 0.28 : 0.48;
        return a;
      }),
    };
  });

  function tone(freq = 500, dur = 0.06, type = 'triangle', vol = 0.04) {
    if (muted) return;
    try {
      audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(vol, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + dur);
    } catch (_) {}
  }

  function playSfx(name, fallbackFreq = 520, fallbackDur = 0.07) {
    if (muted) return;
    const pool = sfxPools[name];
    if (pool) {
      const node = pool.nodes[pool.idx];
      pool.idx = (pool.idx + 1) % pool.nodes.length;
      try {
        node.currentTime = 0;
        const p = node.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => tone(fallbackFreq, fallbackDur));
        }
        return;
      } catch (_) {}
    }
    tone(fallbackFreq, fallbackDur);
  }

  function syncBgmState() {
    if (muted || state === 'start' || state === 'ended') {
      bgm.pause();
      return;
    }
    bgm.volume = state === 'paused' || state === 'levelup' || state === 'chest' || state === 'revive' ? 0.16 : 0.34;
    if (bgm.paused) {
      const p = bgm.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  }

  // =========================================================
  // 5. 核心战斗状态
  // =========================================================
  let state = 'start'; // 'start' | 'playing' | 'levelup' | 'chest' | 'revive' | 'paused' | 'ended'
  let lastTime = 0;
  let elapsed = 0;
let lvGraceUntil = 0; // WX-V17.1：受签后至此（秒）不弹下一次选牌
// WX-V17.4：翻牌硬间隔（与 wx 端常量保持一致）
let lastDivAcceptAt = 0;
const DIV_MIN_GAP = 8;
  let spawnClock = 0;
  let nextEliteTime = 25;
  let score = 0;
  let level = 1;
  let exp = 0;
  let expNeed = 7;
  let shake = 0;
  let bossSpawned = false;
  let hasMoved = false;
  let activeStage = getCurrentStage();
  let endlessWave = 0;
  let endlessWaveClock = 0;
  let endlessBossClock = 0;
  let endlessBestScore = 0;
  let spawnAccel = 1;
  let warnings = [];
  let warnPeak = 0;
  let sceneryFx = [];

  let hasRevived = false;
  let levelupRefreshed = false;
  let lastRunEarned = 0;
  let doubleClaimed = false;
  let platformReady = false;

  let combo = 0;
  let comboTimer = 0;
  let lastComboMilestone = 0;
  let comboBannerTimer = 0;

  const keys = new Set();
  const pointer = { active: false, x: WORLD_W / 2, y: WORLD_H / 2 };
  // 悬浮摇杆：触摸屏浮动摇杆状态（屏幕逻辑坐标）
  const joystick = {
    touchId: null,
    originX: 0,
    originY: 0,
    knobX: 0,
    knobY: 0,
    vec: { x: 0, y: 0 }, // 归一化模拟量（长度 <= 1）
  };
  const JOY_R = 62;   // 摇杆底座半径
  const JOY_DEAD = 7; // 死区半径
  const JOY_MAX = 52; // 摇杆头最大偏移
  const camX = { v: 0 };
  const camY = { v: 0 };
  const camDir = { x: 0, y: -1 };
  let worldDecor = [];
  let decorSeedTick = 0;

  const player = {
    x: WORLD_W / 2,
    y: WORLD_H / 2 + 40,
    r: 17,
    facing: 1,
    moving: false,
    walkAnim: 0,
    speed: 215,
    damage: 26, // WX-V17
    interval: 0.62, // WX-V17
    cool: 0,
    count: 1,
    spread: 0.16,
    range: 340,
    crit: 0.08,
    magnetRange: 118,
    blade: 0,
    lightning: 0,
    fireRain: 0,
    bagua: 0,
    paper: 0,
    sanqing: 0,
    evoThunder: false, // 九霄神雷（五雷散 + 掌心雷）
    evoSword: false,   // 太乙诛仙剑阵（剑气回环 + 三清符）
    evoFire: false,    // 离火焚天阵（火符雨 + 八卦阵）
    hp: 100,
    maxHp: 100,
    invuln: 0,
  };

  let enemies = [];
  let shots = [];
  let enemyShots = [];
  let gems = [];
  let pickups = [];
  let particles = [];
  let floatTexts = [];
  let lightningFx = [];
  let skillFx = [];
let hitFx = []; // 攻击特效命中火花（十字星）
  let wisps = Array.from({ length: 46 }, () => ({
    x: rand(0, WORLD_W),
    y: rand(0, WORLD_H),
    r: rand(1.6, 3.6),
    vy: rand(-18, -6),
    phase: rand(0, Math.PI * 2),
  }));

  // WX-V17：符箓数上限（超出部分转化为伤害）
const COUNT_CAP = 12;
function grantCount(n) {
  const room = Math.max(0, COUNT_CAP - player.count);
  const add = Math.min(n, room);
  player.count += add;
  const overflow = n - add;
  if (overflow > 0) player.damage += overflow * 3;
  return add;
}

const upgrades = [
    { id: 'wulei', name: '五雷散', tag: '弹道', desc: '每次多发 2 枚雷符，伤害 +3', glyph: '雷', apply: () => { grantCount(2); player.damage += 3; } },
    { id: 'blade', name: '剑气回环', tag: '剑修', desc: '获得 2 柄环绕飞剑自动斩妖', glyph: '剑', apply: () => { player.blade += 2; } },
    { id: 'lightning', name: '掌心雷', tag: '雷法', desc: '每 5 秒降下天雷轰击全场', glyph: '电', apply: () => { player.lightning += 1; } },
    { id: 'fireRain', name: '火符雨', tag: '火法', desc: '每 4 秒召唤爆裂火符轰炸', glyph: '火', apply: () => { player.fireRain += 1; } },
    { id: 'bagua', name: '八卦阵', tag: '阵法', desc: '脚下展开八卦阵持续灼烧妖邪', glyph: '卦', apply: () => { player.bagua += 1; } },
    { id: 'paper', name: '纸人护法', tag: '召唤', desc: '召唤纸人自动瞬袭高威胁妖邪', glyph: '纸', apply: () => { player.paper += 1; } },
    { id: 'sanqing', name: '三清符', tag: '强化', desc: '符箓基础伤害 +14，吸附范围 +18', glyph: '符', apply: () => { player.damage += 14; player.sanqing += 1; player.magnetRange += 18; } },
    { id: 'zhusha', name: '朱砂引', tag: '攻速', desc: '自动施法间隔缩短 0.12 秒', glyph: '砂', apply: () => { player.interval = Math.max(0.16, player.interval - 0.12); } },
    { id: 'tagang', name: '踏罡步', tag: '身法', desc: '移动速度 +36，游走更灵动', glyph: '步', apply: () => { player.speed += 36; } },
    { id: 'baolie', name: '暴烈诀', tag: '暴击', desc: '法术暴击率 +18%', glyph: '烈', apply: () => { player.crit = Math.min(0.85, player.crit + 0.18); } },
  ];

  // 三大法门超武进化
  const EVO_UPGRADES = [
    {
      id: 'evoThunder',
      name: '九霄神雷',
      tag: '超武进化',
      glyph: '霄',
      evo: true,
      desc: '【五雷散+掌心雷】每 3.2 秒引动连锁天雷轰击并弹射全场妖邪',
      canUnlock: () => !player.evoThunder && player.count >= 3 && player.lightning >= 1,
      apply: () => { player.evoThunder = true; player.damage += 10; },
    },
    {
      id: 'evoSword',
      name: '太乙诛仙剑阵',
      tag: '超武进化',
      glyph: '诛',
      evo: true,
      desc: '【剑气回环+三清符】展开内外双环金剑高速斩杀，并周期释放剑气波',
      canUnlock: () => !player.evoSword && player.blade >= 2 && player.sanqing >= 1,
      apply: () => { player.evoSword = true; player.blade = Math.max(player.blade + 2, 4); },
    },
    {
      id: 'evoFire',
      name: '离火焚天阵',
      tag: '超武进化',
      glyph: '焚',
      evo: true,
      desc: '【火符雨+八卦阵】八卦阵蜕变为赤金火海，灼烧翻倍并周期爆发环形火浪',
      canUnlock: () => !player.evoFire && player.fireRain >= 1 && player.bagua >= 1,
      apply: () => { player.evoFire = true; player.bagua += 1; },
    },
  ];

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  // =========================================================
  // 4.5 大世界：每局随机生成水墨地形 + 镜头跟随
  // =========================================================
  function generateDecor() {
    worldDecor = [];
    const cx = WORLD_W / 2;
    const cy = WORLD_H / 2;
    const minDist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const addItems = (count, maker) => {
      for (let i = 0; i < count; i++) {
        let it = null;
        for (let t = 0; t < 9; t++) {
          const cand = maker(rand(60, WORLD_W - 60), rand(120, WORLD_H - 70));
          if (minDist(cand, { x: cx, y: cy }) > 170 && worldDecor.every((d) => minDist(d, cand) > cand.s + 34)) {
            it = cand;
            break;
          }
        }
        if (it) worldDecor.push(it);
      }
    };
    // 古松怪柏（大科四周环绕）
    addItems(14, (x, y) => ({
      kind: 'tree',
      x,
      y,
      s: rand(0.82, 1.28),
      sway: rand(0.6, 1.5),
      swayDir: rand(0, Math.PI * 2),
    }));
    // 玲珑石塔
    addItems(5, (x, y) => ({ kind: 'pagoda', x, y, s: rand(0.8, 1.15) }));
    // 咒碑（坟莹场景才出）
    addItems(7, (x, y) => ({ kind: 'tomb', x, y, s: rand(0.75, 1.15), tilt: rand(-0.09, 0.09) }));
    // 怪石
    addItems(10, (x, y) => ({ kind: 'rock', x, y, s: rand(0.6, 1.3), rot: rand(0, Math.PI * 2) }));
    // 灵草簇
    addItems(26, (x, y) => ({ kind: 'grass', x, y, s: rand(0.55, 1.1), lean: rand(-0.5, 0.5) }));
  }

  function resetCamera() {
    camX.v = clamp(player.x - W / 2, 0, WORLD_W - W);
    camY.v = clamp(player.y - H / 2, 0, WORLD_H - H);
  }

  // =========================================================
  // 6. 界面渲染：关卡选择 & 功德修炼弹窗
  // =========================================================
  function renderStagePicker() {
    const uNames = lastRunUpgrades.length
      ? `八卦炉 · ${lastRunUpgrades.join('／')}`
      : '八卦炉 · 本局基础法门尚未精进';
    const furnace = $('#furnaceLine');
    if (furnace) furnace.textContent = uNames;
    activeStage = getCurrentStage();
    $('#stageSubtitle').textContent = activeStage.subtitle;
    $('#stageDesc').textContent = activeStage.desc;
    $('#meritPoolStart').textContent = String(save.merit).padStart(4, '0');
    $('#bestScoreStart').textContent = String(save.bestScore).padStart(4, '0');

    const box = $('#stageList');
    box.innerHTML = '';
    STAGES.forEach((st, idx) => {
      const unlocked = isStageUnlocked(idx);
      const cleared = save.clearedStages.includes(st.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `stage-card${st.id === activeStage.id ? ' active' : ''}${unlocked ? '' : ' locked'}${st.endless ? ' endless' : ''}`;
      btn.dataset.stageId = st.id;
      const badgeText = st.endless
        ? `最佳 ${save.endlessBest || 0} 波`
        : !unlocked ? '未解锁' : cleared ? '已镇压' : '可历练';
      btn.innerHTML = `
        <span class="stage-card-title">${st.name}</span>
        <span class="stage-card-boss">${st.endless ? '妖潮无尽' : st.bossName}</span>
        <span class="stage-card-badge">${badgeText}</span>
      `;
      btn.onclick = () => {
        if (!unlocked) {
          tone(220, 0.08, 'sawtooth', 0.03);
          return;
        }
        save.selectedStage = st.id;
        persistSave();
        renderStagePicker();
        tone(640, 0.06, 'sine', 0.035);
      };
      box.appendChild(btn);
    });
  }

  function renderCultivateModal() {
    $('#cultivateMerit').textContent = String(save.merit).padStart(4, '0');
    const list = $('#talentList');
    list.innerHTML = '';
    TALENT_DEFS.forEach((t) => {
      const lv = save.talents[t.id] || 0;
      const isMax = lv >= t.maxLv;
      const cost = isMax ? 0 : t.costs[lv];
      const canBuy = !isMax && save.merit >= cost;

      const row = document.createElement('div');
      row.className = 'talent-row';
      row.innerHTML = `
        <div class="talent-info">
          <div class="talent-head">
            <span class="talent-name">${t.name}</span>
            <span class="talent-lv">Lv.${lv}/${t.maxLv}</span>
          </div>
          <div class="talent-desc">${isMax ? t.maxDesc(lv) : t.desc(lv)}</div>
        </div>
        <button class="talent-buy-btn" type="button" ${canBuy ? '' : 'disabled'}>
          ${isMax ? '已圆满' : `${cost} 功德`}
        </button>
      `;
      const btn = row.querySelector('.talent-buy-btn');
      btn.onclick = () => {
        if (!canBuy) return;
        save.merit -= cost;
        save.talents[t.id] = lv + 1;
        persistSave();
        playSfx('levelup', 820, 0.12);
        renderCultivateModal();
        renderStagePicker();
      };
      list.appendChild(row);
    });
  }

  function openCultivate() {
    renderCultivateModal();
    $('#startModal').classList.add('hide');
    $('#cultivateModal').classList.remove('hide');
  }

  function closeCultivate() {
    $('#cultivateModal').classList.add('hide');
    if (state === 'start') {
      $('#startModal').classList.remove('hide');
    }
    renderStagePicker();
  }

  function returnToStart() {
    state = 'start';
    $('#pauseModal').classList.add('hide');
    $('#result').classList.add('hide');
    $('#levelup').classList.add('hide');
    $('#chestModal').classList.add('hide');
    $('#reviveModal').classList.add('hide');
    $('#rankModal').classList.add('hide');
    $('#comboBanner').classList.add('hide');
    $('#startModal').classList.remove('hide');
    renderStagePicker();
    syncBgmState();
  }

  function updateSkillBadges() {
    const chips = [{ g: '符', evo: false }];
    if (player.evoThunder) chips.push({ g: '霄', evo: true });
    else {
      if (player.count > 1) chips.push({ g: '雷', evo: false });
      if (player.lightning > 0) chips.push({ g: '电', evo: false });
    }
    if (player.evoSword) chips.push({ g: '诛', evo: true });
    else if (player.blade > 0) chips.push({ g: '剑', evo: false });
    if (player.evoFire) chips.push({ g: '焚', evo: true });
    else {
      if (player.fireRain > 0) chips.push({ g: '火', evo: false });
      if (player.bagua > 0) chips.push({ g: '卦', evo: false });
    }
    if (player.paper > 0) chips.push({ g: '纸', evo: false });
    $('#skillBadges').innerHTML = chips
      .slice(0, 6)
      .map((c) => `<span class="skill-chip${c.evo ? ' evo' : ''}">${c.g}</span>`)
      .join('');
  }

  function updateHud() {
    $('#score').textContent = String(score).padStart(4, '0');
    $('#level').textContent = level;
    $('#timer').textContent = formatTime(elapsed);
    const curHp = Math.max(0, Math.ceil(player.hp));
    const maxHp = Math.max(1, Math.ceil(player.maxHp));
    const hpPct = clamp((player.hp / player.maxHp) * 100, 0, 100);
    $('#hp').textContent = curHp;
    $('#maxHp').textContent = maxHp;
    $('#hpFill').style.width = `${hpPct}%`;
    const hpFillEl = $('#hpFill');
    if (hpFillEl) {
      hpFillEl.classList.toggle('hp-low', hpPct <= 30);
      hpFillEl.classList.toggle('hp-mid', hpPct > 30 && hpPct <= 60);
    }
    const critTag = $('#critTag');
    if (critTag) {
      if (player.crit > 0.09) {
        critTag.textContent = `暴击 ${Math.round(player.crit * 100)}%`;
        critTag.classList.remove('hide');
      } else {
        critTag.classList.add('hide');
      }
    }
    $('#xp').style.width = `${clamp((exp / expNeed) * 100, 0, 100)}%`;
    // WX-V17.1：在 HUD 上直接写出翻牌条件，避免玩家不知道灵石攒满会翻牌
    const expHintEl = $('#expHint');
    if (expHintEl) {
      const needLeft = Math.max(0, expNeed - exp);
      expHintEl.textContent = needLeft <= 0 ? '· 可翻牌' : `· 灵石 ${exp}/${expNeed}`;
      expHintEl.classList.toggle('exp-full', needLeft <= 0);
    }
    $('#wave').textContent = isEndlessRun()
      ? `无尽 · 第 ${endlessWave + 1} 波`
      : elapsed < 30 ? '第一阵' : elapsed < 60 ? '第二阵' : `终局 · ${activeStage.bossName}`;

    const boss = enemies.find((e) => e.kind === 'boss');
    if (boss) {
      const pct = clamp(Math.ceil((boss.hp / boss.maxHp) * 100), 0, 100);
      $('#bossBar').classList.remove('hide');
      $('#bossName').textContent = activeStage.bossName;
      $('#bossHpText').textContent = `${pct}%`;
      $('#bossHpFill').style.width = `${pct}%`;
    } else {
      $('#bossBar').classList.add('hide');
    }
    updateSkillBadges();
  }

  function resetGame() {
    decorSeedTick += 1;
    activeStage = getCurrentStage();
    $('#stageSubtitle').textContent = activeStage.subtitle;
    pendingUpgradeStack = [];
    lastRunUpgrades = [];

    const bonusAtk = (save.talents.attack || 0) * 6;
    const bonusHp = (save.talents.hp || 0) * 25;
    const bonusSpd = (save.talents.speed || 0) * 16;
    const bonusCrit = (save.talents.crit || 0) * 0.04;

    Object.assign(player, {
      x: WORLD_W / 2,
      y: WORLD_H / 2 + 60,
      facing: 1,
      moving: false,
      walkAnim: 0,
      speed: 215 + bonusSpd,
      damage: 26 + bonusAtk, // WX-V17：单发伤害 22→26
      interval: 0.62, // WX-V17：攻速微降
      cool: 0,
      count: 1,
      spread: 0.16,
      range: 345,
      crit: 0.08 + bonusCrit,
      magnetRange: 118,
      blade: 0,
      lightning: 0,
      fireRain: 0,
      bagua: 0,
      paper: 0,
      sanqing: 0,
      evoThunder: false,
      evoSword: false,
      evoFire: false,
      hp: 100 + bonusHp,
      maxHp: 100 + bonusHp,
      invuln: 0,
    });
    elapsed = 0;
    lvGraceUntil = 0; // WX-V17.1：新局清除受签缓冲区
    lastDivAcceptAt = 0; // WX-V17.4：新局清除翻牌间隔起点
    spawnClock = 0;
    nextEliteTime = 25;
    score = 0;
    level = 1;
    exp = 0;
    expNeed = isNewbieRun() ? 5 : 7;
    shake = 0;
    bossSpawned = false;
    hasMoved = false;
    endlessWave = 0;
    endlessWaveClock = 0;
    endlessBossClock = 30;
    endlessBestScore = 0;
    spawnAccel = isNewbieRun() ? 0.7 : 1;
    warnings = [];
    warnPeak = 0;
    sceneryFx = [];
    hasRevived = false;
    levelupRefreshed = false;
    lastRunEarned = 0;
    doubleClaimed = false;
    combo = 0;
    comboTimer = 0;
    lastComboMilestone = 0;
    comboBannerTimer = 0;
    enemies = [];
    shots = [];
    enemyShots = [];
    gems = [];
    pickups = [];
    particles = [];
    floatTexts = [];
    lightningFx = [];
    skillFx = [];
    resetDivinationUI();
    generateDecor();
    resetCamera();
    $('#hint').classList.remove('fade-out');
    $('#startModal').classList.add('hide');
    $('#cultivateModal').classList.add('hide');
    $('#rankModal').classList.add('hide');
    $('#levelup').classList.add('hide');
    $('#chestModal').classList.add('hide');
    $('#reviveModal').classList.add('hide');
    $('#pauseModal').classList.add('hide');
    $('#result').classList.add('hide');
    $('#comboBanner').classList.add('hide');
    state = 'playing';
    updateHud();
    syncBgmState();
    playSfx('cast', 660, 0.1);
  }

  function addFloatText(x, y, text, color, size = 15, life = 0.65) {
    if (floatTexts.length > 42) floatTexts.shift();
    floatTexts.push({ x, y, text, color, size, life, maxLife: life });
  }

  // —— 基础法门（抽签/宝匣所得）：结算后主页八卦炉展示 ——
  let pendingUpgradeStack = [];
  let lastRunUpgrades = [];

  function recordUpgrade(u) {
    const st = pendingUpgradeStack.find((s) => s.u === u);
    if (st) st.n += 1;
    else pendingUpgradeStack.push({ u, n: 1 });
  }

  function newUpgradeNames() {
    const names = [];
    const seen = new Set();
    for (const st of pendingUpgradeStack) {
      const label = st.n > 1 ? `${st.u.name}×${st.n}` : st.u.name;
      if (!seen.has(label)) {
        seen.add(label);
        names.push(label);
      }
    }
    return names;
  }

  function showComboBanner(text) {
    const el = $('#comboBanner');
    el.textContent = text;
    el.classList.remove('hide');
    comboBannerTimer = 1.9;
  }

  function knockbackEnemy(e, fromX, fromY, force) {
    if (e.kind === 'boss') return;
    const resist = e.elite ? 0.32 : 1;
    const ang = Math.atan2(e.y - fromY, e.x - fromX);
    e.x = clamp(e.x + Math.cos(ang) * force * resist, 16, WORLD_W - 16);
    e.y = clamp(e.y + Math.sin(ang) * force * resist, 84, WORLD_H - 20);
  }

  function spawnEnemy(kind, isElite = false) {
    // 大世界出生：视口边缘外一圈（保证屏幕外且不至太远），随机四则
    const halfW = W / 2 + 40 + rand(0, 60);
    const halfH = H / 2 + 40 + rand(0, 60);
    let sx;
    let sy;
    if (Math.random() < 0.5) {
      sx = player.x + (Math.random() < 0.5 ? -1 : 1) * halfW;
      sy = player.y + rand(-H / 2, H / 2);
    } else {
      sx = player.x + rand(-W / 2, W / 2);
      sy = player.y + (Math.random() < 0.5 ? -1 : 1) * halfH;
    }
    const x = clamp(sx, 24, WORLD_W - 24);
    const y = clamp(sy, 90, WORLD_H - 40);

    if (kind === 'boss') {
      // Boss 自玩家前进方向侧翼登场
      const bx = clamp(player.x + camDir.x * 340 + rand(-140, 140), 80, WORLD_W - 80);
      const by = clamp(player.y + camDir.y * 340 + rand(-140, 140), 130, WORLD_H - 80);
      enemies.push({
        kind: 'boss',
        elite: false,
        spriteKey: activeStage.bossSprite,
        x: bx,
        y: by,
        r: 38,
        hp: activeStage.bossHp,
        maxHp: activeStage.bossHp,
        speed: activeStage.bossSpeed,
        xp: 0,
        score: activeStage.bossScore,
        hit: 0,
        animOffset: 0,
        skillTimer: 3.2,
      chargeTimer: 0,
      });
      addFloatText(player.x, player.y - 120, `${activeStage.bossName}现身！`, '#ff9b7a', 20, 1.7);
      shake = 10;
      playSfx('boss', 135, 0.38);
      return;
    }

    const scale = (1 + elapsed / 75) * activeStage.difficulty;
    const animOffset = rand(0, 6);
    const hpMult = isElite ? 5.2 : 1;
    const spdMult = isElite ? 0.92 : 1;
    const scoreMult = isElite ? 5 : 1;

    let baseHp = 42;
    let baseSpd = 74 + activeStage.difficulty * 5;
    let baseR = 16;
    let baseXp = 3;
    let baseScore = 26;
    let spriteKey = 'zombie';

    if (kind === 'ghost') {
      baseHp = 28;
      baseSpd = 95 + activeStage.difficulty * 6;
      baseR = 15;
      baseXp = 2;
      baseScore = 20;
      spriteKey = 'ghost';
    } else if (kind === 'guard') {
      baseHp = 68;
      baseSpd = 62 + activeStage.difficulty * 4;
      baseR = 20;
      baseXp = 4;
      baseScore = 38;
      spriteKey = 'guard';
    }

    const finalHp = Math.round(baseHp * scale * hpMult);
    enemies.push({
      kind,
      elite: isElite,
      spriteKey,
      x,
      y,
      r: isElite ? baseR + 9 : baseR,
      hp: finalHp,
      maxHp: finalHp,
      speed: baseSpd * spdMult,
      xp: baseXp,
      score: baseScore * scoreMult,
      hit: 0,
      animOffset,
    });

    if (isElite) {
      showComboBanner('精英妖将现身 · 斩获宝匣');
      playSfx('boss', 180, 0.24);
    }
  }

  function burst(x, y, color, count = 8) {
    for (let i = 0; i < count; i++) {
      const ang = rand(0, Math.PI * 2);
      const spd = rand(45, 165);
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: rand(2, 4.5),
        color,
        life: rand(0.22, 0.48),
      });
    }
  }

  // 攻击特效：弹道施法粒子（尾焰，暴击金色，短命衰减）
  function shotTrailBurst(x, y, crit) {
    if (particles.length >= 140) return;
    const ang = rand(0, Math.PI * 2);
    const spd = rand(8, 34);
    particles.push({
      x: x + rand(-2, 2),
      y: y + rand(-2, 2),
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 12,
      r: rand(1.4, 2.8),
      color: crit ? '#ffe48f' : rand(0, 1) < 0.6 ? '#ff9d5c' : '#ffd27a',
      life: rand(0.14, 0.26),
    });
  }

  // 攻击特效：命中火花（十字星，暴击更大更金）
  function hitSpark(x, y, crit) {
    if (hitFx.length >= 46) return;
    hitFx.push({ x, y, life: crit ? 0.24 : 0.16, max: crit ? 0.24 : 0.16, crit: Boolean(crit) });
  }

  // =========================================================
  // 八卦灵签：升级改为摇签仪式（签文决定新获得的技能/buff）
  // =========================================================
  const GRADE_DEFS = {
    上上: { mult: 2, cls: 'grade-best', note: '解曰：大吉大利，法力倍增' },
    上吉: { mult: 1, cls: 'grade-good', note: '解曰：吉人天相，仙缘已至' },
    中吉: { mult: 1, cls: 'grade-mid', note: '解曰：平稳安泰，道心自持' },
    中平: { mult: 0, cls: 'grade-flat', note: '解曰：时运平平，且受功德' },
  };
  let pendingDivination = null;

  function drawDivination() {
    const readyEvo = EVO_UPGRADES.find((e) => e.canUnlock());
    if (readyEvo && Math.random() < 0.06) {
      return { u: readyEvo, grade: '上上' };
    }
    const pool = [...upgrades].sort(() => Math.random() - 0.5);
    if (!pool.length) return { merit: 45, grade: '中平' };
    const u = pool[0];
    // WX-V16 同步：下调高品级概率（上上 6% / 上吉 22% / 中吉 30% / 中平 42%）
    const r = Math.random();
    const grade = r < 0.06 ? '上上' : r < 0.28 ? '上吉' : r < 0.58 ? '中吉' : '中平';
    return { u, grade, merit: grade === '中平' ? 45 : 0 };
  }

  function renderDivinationSlip(d) {
    const g = GRADE_DEFS[d.grade] || GRADE_DEFS['中吉'];
    const slip = $('#divineSlip');
    $('#slipGrade').textContent = `${d.grade}签`;
    $('#slipGrade').className = `slip-grade ${g.cls}`;
    if (d.u) {
      $('#slipGlyph').textContent = d.u.glyph;
      $('#slipName').textContent = d.u.evo ? `${d.u.name} · 超武觉醒` : d.u.name;
      $('#slipTag').textContent = d.u.tag;
      $('#slipDesc').textContent = d.grade === '上上' && !d.u.evo ? `${d.u.desc}（上上签 · 效果双倍）` : d.u.desc;
    } else {
      $('#slipGlyph').textContent = '德';
      $('#slipName').textContent = '功德赐福';
      $('#slipTag').textContent = '机缘';
      $('#slipDesc').textContent = `此签未能感应法门，获得功德 +${d.merit} 安抚道心`;
    }
    $('#slipNote').textContent = g.note;
    slip.classList.remove('hide');
    slip.classList.remove('reveal');
    requestAnimationFrame(() => requestAnimationFrame(() => slip.classList.add('reveal')));
  }

  function resetDivinationUI() {
    pendingDivination = null;
    const slip = $('#divineSlip');
    slip.classList.add('hide');
    slip.classList.remove('reveal');
    $('#acceptDivineBtn').classList.add('hide');
  }

  function shakeTube() {
    if (state !== 'levelup' || pendingDivination) return;
    const tube = $('#divineTube');
    tube.classList.add('shaking');
    tone(300, 0.07, 'square', 0.035);
    setTimeout(() => tone(340, 0.07, 'square', 0.035), 210);
    setTimeout(() => tone(280, 0.08, 'square', 0.04), 430);
    setTimeout(() => {
      tube.classList.remove('shaking');
      pendingDivination = drawDivination();
      renderDivinationSlip(pendingDivination);
      $('#divineHint').textContent = pendingDivination.grade === '上上'
        ? '上上大吉！受签可得双倍加持'
        : '一签既出，可受签入阵';
      $('#acceptDivineBtn').classList.remove('hide');
      tone(880, 0.12, 'sine', 0.05);
    }, 680);
  }

  function acceptDivination() {
    if (!pendingDivination) return;
    const d = pendingDivination;
    pendingDivination = null;
    if (d.u) {
      recordUpgrade(d.u);
      d.u.apply();
      if (d.grade === '上上' && !d.u.evo) d.u.apply(); // 上上签：效果双倍
    }
    if (d.merit) {
      score += d.merit;
      addFloatText(player.x, player.y - 34, `功德 +${d.merit}`, '#ffe9b0', 17, 0.9);
    }
    $('#levelup').classList.add('hide');
    state = 'playing';
    lvGraceUntil = elapsed + 1.1; // WX-V17.1：受签缓冲区，防止残留灵珠立即再触发选牌
    lastDivAcceptAt = elapsed; // WX-V17.4：翻牌硬间隔起点
    syncBgmState();
    updateHud();
    if (d.u && d.u.evo) {
      showComboBanner(`超武觉醒 · ${d.u.name}`);
      shake = 8;
      playSfx('thunder', 220, 0.2);
    } else if (d.grade === '上上') {
      showComboBanner(`上上签 · ${d.u ? `${d.u.name}双倍加持` : '功德赐福'}`);
      playSfx('levelup', 920, 0.2);
    } else {
      tone(760, 0.08, 'sine', 0.045);
    }
  }

  function showChoices() {
    state = 'levelup';
    levelupRefreshed = false;
    syncBgmState();
    resetDivinationUI();
    $('#divineHint').textContent = '点击签筒 · 摇出本命灵签';
    const refreshBtn = $('#refreshChoicesBtn');
    if (refreshBtn) {
      refreshBtn.disabled = false;
      refreshBtn.innerHTML = '<span class="ad-badge">秘卷</span><span>观影再摇一签</span>';
    }
    $('#levelup').classList.remove('hide');
    playSfx('levelup', 880, 0.16);
  }

  function openChestModal() {
    state = 'chest';
    syncBgmState();
    const granted = [];
    const readyEvo = EVO_UPGRADES.find((e) => e.canUnlock());
    if (readyEvo) {
      readyEvo.apply();
      granted.push({ u: readyEvo, grade: '上上' });
    }
    const normals = [...upgrades].sort(() => Math.random() - 0.5);
    while (granted.length < 2 && normals.length > 0) {
      const pick = normals.shift();
      const r = Math.random();
      const grade = r < 0.1 ? '上上' : r < 0.35 ? '上吉' : '中吉';
      pick.apply();
      recordUpgrade(pick);
      if (grade === '上上' && !pick.evo) pick.apply(); // 上上签：效果双倍
      granted.push({ u: pick, grade });
    }
    score += 100;

    const list = $('#chestRewards');
    list.innerHTML = '';
    granted.forEach((item) => {
      const u = item.u;
      const g = GRADE_DEFS[item.grade] || GRADE_DEFS['中吉'];
      const el = document.createElement('div');
      el.className = `chest-reward-item slip-line${u.evo ? ' evo' : ''}`;
      el.innerHTML = `
        <div class="chest-reward-glyph">${u.glyph}</div>
        <div>
          <div class="chest-reward-name"><span class="slip-grade ${g.cls}">${item.grade}签</span>${u.name}${u.evo ? '（超武觉醒）' : ''}</div>
          <div class="chest-reward-desc">${item.grade === '上上' && !u.evo ? `${u.desc}（上上签 · 效果双倍）` : u.desc}</div>
        </div>
      `;
      list.appendChild(el);
    });
    const bonusItem = document.createElement('div');
    bonusItem.className = 'chest-reward-item';
    bonusItem.innerHTML = `
      <div class="chest-reward-glyph">德</div>
      <div>
        <div class="chest-reward-name">玄门功德赐福</div>
        <div class="chest-reward-desc">本局功德 +100，灵气充盈</div>
      </div>
    `;
    list.appendChild(bonusItem);

    $('#chestModal').classList.remove('hide');
    updateHud();
    playSfx('levelup', 920, 0.22);
  }

  // P0-2 新手保护（DEC-20261210-001 accepted）：前 3 局放宽 expNeed 曲线并调缓首波妖潮
  function isNewbieRun() {
    return (save.runsPlayed || 0) < 3;
  }

  function gainExp(amount) {
    exp += amount;
    // WX-V17.4：下次翻牌门槛 = max(受牌缓冲结束, 距上次受牌 DIV_MIN_GAP 秒)。
    // 门槛期内经验不丢，但最多填满下一条——绝不超存，否则解禁瞬间直接溢出，
    // 表现为「刚受牌又翻」（wx 端同样修正，实测最短间隔从 1.3s 升到 8s+）。
    const gate = Math.max(lvGraceUntil, lastDivAcceptAt + DIV_MIN_GAP);
    if (elapsed < gate) {
      if (exp > expNeed) exp = expNeed;
      return;
    }
    if (exp >= expNeed && state === 'playing') {
      exp -= expNeed;
      if (isNewbieRun()) expNeed = Math.max(4, Math.ceil(expNeed * 1.12));
      else expNeed = Math.ceil(expNeed * 1.42);
      // WX-V17.1：溢出结转封顶（同 wx 端），避免一次吸光后连续选牌
      exp = Math.min(Math.max(0, exp), Math.floor(expNeed * 0.5));
      level += 1;
      showChoices();
    }
  }

  function spawnGem(x, y, xpVal, gold = false) {
    if (gems.length > 90) {
      // 防止同屏灵珠过多，自动并入第一颗
      gems[0].xp += xpVal;
      gems[0].gold = true;
      return;
    }
    gems.push({
      x: clamp(x + rand(-12, 12), 18, WORLD_W - 18),
      y: clamp(y + rand(-12, 12), 86, WORLD_H - 22),
      xp: xpVal,
      gold,
      magnetized: false,
      speed: 0,
      phase: rand(0, Math.PI * 2),
    });
  }

  function spawnPickup(x, y, kind) {
    pickups.push({
      x: clamp(x, 26, WORLD_W - 26),
      y: clamp(y, 95, WORLD_H - 30),
      kind, // 'heal' | 'magnet' | 'nuke' | 'chest'
      phase: rand(0, Math.PI * 2),
    });
  }

  function applyPickup(p) {
    if (p.kind === 'heal') {
      const healAmt = Math.round(player.maxHp * 0.3);
      player.hp = Math.min(player.maxHp, player.hp + healAmt);
      addFloatText(player.x, player.y - 26, `金丹回春 +${healAmt}`, '#8ef5b5', 16, 1.0);
      burst(player.x, player.y, '#8ef5b5', 14);
      playSfx('levelup', 740, 0.12);
    } else if (p.kind === 'magnet') {
      gems.forEach((g) => {
        g.magnetized = true;
        g.speed = Math.max(g.speed, 380);
      });
      addFloatText(player.x, player.y - 26, '聚灵吸珠！', '#8ee6ff', 17, 1.0);
      burst(player.x, player.y, '#8ee6ff', 16);
      playSfx('cast', 880, 0.12);
    } else if (p.kind === 'nuke') {
      enemyShots = [];
      enemies.forEach((e) => {
        const dmg = e.kind === 'boss' ? 180 : 9999;
        e.hp -= dmg;
        e.hit = 0.25;
        lightningFx.push({ x: e.x, y: e.y, life: 0.48 });
      });
      shake = 12;
      showComboBanner('太乙敕令 · 万邪退散');
      playSfx('thunder', 150, 0.3);
    } else if (p.kind === 'chest') {
      openChestModal();
    }
  }

  function finishGame(win) {
    state = 'ended';
    syncBgmState();

    const clearBonus = win && !isEndlessRun() ? activeStage.clearBonus : 0;
    const totalEarned = score + clearBonus;
    lastRunEarned = totalEarned;
    doubleClaimed = false;
    save.merit += totalEarned;
    const isEndless = isEndlessRun();
    if (isEndless && endlessWave + 1 > (save.endlessBest || 0)) {
      save.endlessBest = endlessWave + 1;
    }
    if (score > save.bestScore) {
      save.bestScore = score;
    }

    let unlockedMsg = '';
    if (win) {
      if (!save.clearedStages.includes(activeStage.id)) {
        save.clearedStages.push(activeStage.id);
        const curIdx = STAGES.findIndex((s) => s.id === activeStage.id);
        if (curIdx >= 0 && curIdx + 1 < STAGES.length) {
          unlockedMsg = ` 已解锁新关卡「${STAGES[curIdx + 1].name}」！`;
          // WX-V17.3：与 wx 端一致——通关后自动选中下一关，否则玩家再开还是同一关
          save.selectedStage = STAGES[curIdx + 1].id;
        }
      }
      playSfx('levelup', 880, 0.2);
    }
    save.runsPlayed = (save.runsPlayed || 0) + 1;
    persistSave();
    lastRunUpgrades = newUpgradeNames();

    $('#resultSeal').textContent = win ? '镇' : '陨';
    $('#resultTitle').textContent = win ? '伏魔成功' : isEndless ? '无尽败退' : '道心受创';
    $('#resultText').textContent = isEndless
      ? `坚守 ${endlessWave + 1} 波妖潮，斩获 ${score} 功德。历史最佳 ${save.endlessBest || 0} 波。`
      : win
      ? `${activeStage.winText} 通关额外赐功德 +${clearBonus}。${unlockedMsg}`
      : '妖雾漫山，暂退调息，可将功德用于永久修炼再战。';
    $('#resScore').textContent = `+${String(totalEarned).padStart(4, '0')}`;
    $('#resTime').textContent = formatTime(elapsed);
    $('#resPool').textContent = String(save.merit).padStart(4, '0');

    const doubleBtn = $('#doubleMeritBtn');
    if (doubleBtn) {
      if (totalEarned > 0) {
        doubleBtn.classList.remove('hide');
        doubleBtn.disabled = false;
        doubleBtn.innerHTML = `<span class="ad-badge">秘卷</span><span>观影领取双倍功德 (+${totalEarned})</span>`;
      } else {
        doubleBtn.classList.add('hide');
      }
    }

    const rankHint = $('#rankResultHint');
    if (rankHint) rankHint.classList.add('hide');
    if (window.TaiyiPlatform && window.TaiyiPlatform.isLeaderboardAvailable() && totalEarned > 0) {
      window.TaiyiPlatform.submitScore(totalEarned).then((res) => {
        if (!res || !rankHint) return;
        rankHint.textContent = res.public
          ? `天榜战绩：第 ${res.rank} 名（历史最佳 ${res.score} 功德）`
          : `访客战绩：约第 ${res.rank} 名 · 登录账号即可登上公开天榜`;
        rankHint.classList.remove('hide');
      });
    }

    $('#result').classList.remove('hide');
    updateHud();
  }

  function handleKill(e) {
    score += e.score;
    burst(e.x, e.y, e.kind === 'boss' ? '#ffe092' : e.elite ? '#ff8b70' : activeStage.theme.wisp, e.kind === 'boss' ? 30 : e.elite ? 22 : 10);
    if (e.kind === 'boss') {
      shake = 12;
      if (!isEndlessRun()) {
        finishGame(true);
        return;
      }
      // 无尽模式：斩落镇守妖神，奖励功德与一圏金珠，继续守阵
      showComboBanner('镇守妖神已斩 · 功德 +200');
      score += 200;
      for (let i = 0; i < 12; i++) {
        spawnGem(e.x + rand(-46, 46), e.y + rand(-46, 46), 8, true);
      }
      return;
    }

    // 连杀计数与国风里程碑播报
    combo += 1;
    comboTimer = 4.5;

    const milestones = [
      { n: 100, label: '百鬼辟易 · 百连斩！' },
      { n: 50, label: '半百伏魔 · 五十连斩！' },
      { n: 25, label: '势如破竹 · 廿五连斩！' },
      { n: 10, label: '剑意初成 · 十连斩！' },
    ];
    for (const m of milestones) {
      if (combo >= m.n && lastComboMilestone < m.n) {
        lastComboMilestone = m.n;
        showComboBanner(m.label);
        score += m.n;
        tone(820, 0.12, 'triangle', 0.05);
        break;
      }
    }

    // 精英怪掉落：多颗金灵珠 + 玄门宝匣
    if (e.elite) {
      for (let i = 0; i < 5; i++) {
        spawnGem(e.x, e.y, e.xp, true);
      }
      spawnPickup(e.x, e.y, 'chest');
      return;
    }

    // 普通怪掉落灵珠，并有小概率掉落特殊玄门灵物
    spawnGem(e.x, e.y, e.xp, e.kind === 'guard');
    const dropRoll = Math.random();
    if (dropRoll < 0.022) {
      spawnPickup(e.x, e.y, 'heal');
    } else if (dropRoll < 0.038) {
      spawnPickup(e.x, e.y, 'magnet');
    } else if (dropRoll < 0.048) {
      spawnPickup(e.x, e.y, 'nuke');
    }
  }

  function shoot() {
    let target = null;
    let bestDist = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < bestDist && d < player.range) {
        bestDist = d;
        target = e;
      }
    }
    if (!target) return;
    const baseAngle = Math.atan2(target.y - player.y, target.x - player.x);
    const total = player.count;
    for (let i = 0; i < total; i++) {
      const offset = (i - (total - 1) / 2) * player.spread;
      const ang = baseAngle + offset;
      const isCrit = Math.random() < player.crit;
      shots.push({
        x: player.x,
        y: player.y,
        vx: Math.cos(ang) * 475,
        vy: Math.sin(ang) * 475,
        r: isCrit ? 8 : 6,
        damage: Math.round(player.damage * (isCrit ? 1.85 : 1)),
        crit: isCrit,
        life: 1.0,
      });
    }
    playSfx('cast', 520 + Math.random() * 80, 0.045);
  }

  function damagePlayer(amount) {
    if (player.invuln > 0) return;
    player.hp -= amount;
    player.invuln = 0.55; // WX-V17：受击无敌延长
    shake = 6;
    burst(player.x, player.y, '#d95a44', 8);
    tone(180, 0.1, 'sawtooth', 0.045);
    if (player.hp <= 0) {
      player.hp = 0;
      updateHud();
      if (!hasRevived) {
        state = 'revive';
        syncBgmState();
        $('#reviveModal').classList.remove('hide');
      } else {
        finishGame(false);
      }
    }
  }

  function update(dt) {
    // 受击震动全状态衰减：Boss 镇压瞬间 state 已切 ended，若只在 playing 衰减会永久死震
    if (shake > 0) shake = Math.max(0, shake - 28 * dt);
    if (state !== 'playing') return;

    const prevTime = elapsed;
    elapsed += dt;
    if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);

    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) {
        combo = 0;
        lastComboMilestone = 0;
      }
    }
    if (comboBannerTimer > 0) {
      comboBannerTimer -= dt;
      if (comboBannerTimer <= 0) {
        $('#comboBanner').classList.add('hide');
      }
    }

    // 移动控制与朝向/步态动画
    let mx = 0;
    let my = 0;
    if (keys.has('w') || keys.has('arrowup')) my -= 1;
    if (keys.has('s') || keys.has('arrowdown')) my += 1;
    if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
    if (keys.has('d') || keys.has('arrowright')) mx += 1;
    // 摇杆模拟量叠加（长度 <= 1，与键盘同权）
    if (joystick.touchId !== null) {
      mx += joystick.vec.x;
      my += joystick.vec.y;
    }

    player.moving = false;
    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my);
      if (len > 0.0001) {
        // 键盘输入长度 = 1；含摇杆模拟量时长度 <= 1，轻推减速
        const mag = Math.min(len, 1);
        const dx = (mx / len) * mag * player.speed * dt;
        const dy = (my / len) * mag * player.speed * dt;
        player.x += dx;
        player.y += dy;
        if (Math.abs(mx) > 0.05) player.facing = mx > 0 ? 1 : -1;
        player.moving = true;
        hasMoved = true;
      }
    } else if (pointer.active) {
      const dx = pointer.x - player.x;
      const dy = pointer.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 6) {
        const step = Math.min(dist, player.speed * dt);
        player.x += (dx / dist) * step;
        player.y += (dy / dist) * step;
        if (Math.abs(dx) > 4) player.facing = dx > 0 ? 1 : -1;
        player.moving = true;
        hasMoved = true;
      }
    }

    // NaN 防火墙第二道：一旦坐标被污染（理论已不可能），自愈复位并计数上报
    if (!Number.isFinite(player.x)) { player.x = WORLD_W / 2; nanFixes += 1; }
    if (!Number.isFinite(player.y)) { player.y = WORLD_H / 2; nanFixes += 1; }
    if (!Number.isFinite(camX.v)) { camX.v = clamp(player.x - W / 2, 0, WORLD_W - W); nanFixes += 1; }
    if (!Number.isFinite(camY.v)) { camY.v = clamp(player.y - H / 2, 0, WORLD_H - H); nanFixes += 1; }
    if (!Number.isFinite(pointer.x)) { pointer.x = player.x; nanFixes += 1; }
    if (!Number.isFinite(pointer.y)) { pointer.y = player.y; nanFixes += 1; }

    if (player.moving) {
      player.walkAnim += dt * 8.5;
      camDir.x = player.x - camX.v - W / 2;
      camDir.y = player.y - camY.v - H / 2;
      const camLen = Math.hypot(camDir.x, camDir.y) || 1;
      camDir.x /= camLen;
      camDir.y /= camLen;
    }

    if (hasMoved && elapsed > 3) {
      $('#hint').classList.add('fade-out');
    }

    player.x = clamp(player.x, 30, WORLD_W - 30);
    player.y = clamp(player.y, 120, WORLD_H - 36);

    // 镜头平滑跟随玩家
    camX.v += clamp(player.x - W / 2 - camX.v, -340 * dt, 340 * dt);
    camY.v += clamp(player.y - H / 2 - camY.v, -340 * dt, 340 * dt);
    camX.v = clamp(camX.v, 0, WORLD_W - W);
    camY.v = clamp(camY.v, 0, WORLD_H - H);

    // 刷怪逻辑（按关卡难度与波次权重）
    spawnClock -= dt;
    if (spawnClock <= 0) {
      let baseRate = Math.max(0.28, (1.05 - elapsed * 0.008) / Math.sqrt(activeStage.difficulty));
      if (isNewbieRun()) baseRate *= 1.4; // 新手期妖潮密度下调 30%
      spawnClock = Math.max(0.16, baseRate / spawnAccel);
      const r = Math.random();
      if (elapsed > 20 && r < activeStage.spawnWeights.guard) spawnEnemy('guard');
      else if (elapsed > 8 && r < activeStage.spawnWeights.ghost) spawnEnemy('ghost');
      else spawnEnemy('zombie');
    }

    if (!bossSpawned && !isEndlessRun() && elapsed >= 60) {
      bossSpawned = true;
      spawnEnemy('boss');
    }

    // 每 25 秒刷出精英妖将（25s / 50s）
    if (elapsed >= nextEliteTime && !bossSpawned) {
      nextEliteTime += 25;
      const eliteKind = elapsed >= 45 ? 'guard' : 'zombie';
      spawnEnemy(eliteKind, true);
    }

    // 无尽试炼：每 16 秒一波妖潮 + 每 30 秒镇守妖神轮替
    if (isEndlessRun()) {
      const prevWave = Math.floor(elapsed / 16);
      if (prevWave !== endlessWave) {
        endlessWave = prevWave;
        endlessWaveClock = 1.2;
        showComboBanner(`无尽妖潮 · 第 ${endlessWave + 1} 波来袭！`);
        tone(310, 0.14, 'sawtooth', 0.05);
      }
      spawnAccel = 1 + endlessWave * 0.085;
      endlessBossClock -= dt;
      if (endlessBossClock <= 0) {
        endlessBossClock = 30;
        endlessWaveClock = 0;
        spawnEnemy('boss');
      }
      if (endlessWaveClock > 0) {
        endlessWaveClock -= dt;
        const rush = Math.ceil(3 + endlessWave * 0.7);
        for (let i = 0; i < rush; i++) {
          spawnEnemy(Math.random() < 0.5 ? 'ghost' : 'zombie');
        }
      }
    }

    // 自动发射朱砂符
    player.cool -= dt;
    if (player.cool <= 0) {
      player.cool = player.interval;
      shoot();
    }

    // 掌心雷 / 超武·九霄神雷
    const thunderCd = player.evoThunder ? 3.2 : 5;
    if ((player.lightning > 0 || player.evoThunder) && Math.floor(elapsed / thunderCd) !== Math.floor(prevTime / thunderCd)) {
      const dmg = player.evoThunder
        ? 185 + player.lightning * 55
        : 110 + (player.lightning - 1) * 45;
      enemies.forEach((e) => {
        e.hp -= dmg;
        e.hit = 0.18;
        knockbackEnemy(e, player.x, player.y, 12);
        burst(e.x, e.y, player.evoThunder ? '#c5a6ff' : '#ffe89c', player.evoThunder ? 12 : 8);
        lightningFx.push({ x: e.x, y: e.y, life: 0.42, evo: player.evoThunder });
        addFloatText(e.x, e.y - 16, `${dmg}`, player.evoThunder ? '#d6b8ff' : '#ffe89c', 15, 0.55);
      });
      if (enemies.length > 0) {
        shake = player.evoThunder ? 10 : 7;
        playSfx('thunder', 160, 0.22);
      }
    }

    // 火符雨（每 4 秒）
    if (player.fireRain > 0 && Math.floor(elapsed / 4) !== Math.floor(prevTime / 4)) {
      const count = 5 + player.fireRain + (player.evoFire ? 3 : 0);
      const dmg = 80 + (player.fireRain - 1) * 28 + (player.evoFire ? 40 : 0);
      for (let i = 0; i < count; i++) {
        const fx = rand(player.x - 200, player.x + 200);
        const fy = rand(player.y - 160, player.y + 160);
        skillFx.push({ type: 'fire', x: fx, y: fy, life: 0.65 });
        enemies.forEach((e) => {
          if (Math.hypot(e.x - fx, e.y - fy) < 78) {
            e.hp -= dmg;
            e.hit = 0.14;
            knockbackEnemy(e, fx, fy, 10);
            addFloatText(e.x, e.y - 14, `${dmg}`, '#ff9f68', 14, 0.5);
          }
        });
      }
      playSfx('fire', 240, 0.16);
    }

    // 八卦阵 / 超武·离火焚天阵（持续灼烧 + 周期火浪）
    if (player.bagua > 0 || player.evoFire) {
      const auraR = player.evoFire ? 124 : 96;
      const dps = player.evoFire ? 56 + player.bagua * 24 : 22 + (player.bagua - 1) * 14;
      enemies.forEach((e) => {
        if (Math.hypot(e.x - player.x, e.y - player.y) < auraR) {
          e.hp -= dps * dt;
        }
      });
      if (player.evoFire && Math.floor(elapsed / 3.4) !== Math.floor(prevTime / 3.4)) {
        skillFx.push({ type: 'fireWave', x: player.x, y: player.y, life: 0.55 });
        enemies.forEach((e) => {
          if (Math.hypot(e.x - player.x, e.y - player.y) < 168) {
            const waveDmg = 95 + player.bagua * 20;
            e.hp -= waveDmg;
            e.hit = 0.18;
            knockbackEnemy(e, player.x, player.y, 26);
            addFloatText(e.x, e.y - 16, `${waveDmg}`, '#ffb067', 16, 0.55);
          }
        });
        playSfx('fire', 210, 0.18);
      }
    }

    // 纸人护法（每 3.5 秒）
    if (player.paper > 0 && Math.floor(elapsed / 3.5) !== Math.floor(prevTime / 3.5)) {
      const target = enemies.find((e) => e.elite || e.kind === 'boss') || enemies[0];
      if (target) {
        const dmg = 125 + (player.paper - 1) * 45;
        target.hp -= dmg;
        target.hit = 0.18;
        knockbackEnemy(target, player.x, player.y, 16);
        skillFx.push({ type: 'paper', x: target.x, y: target.y, life: 0.5 });
        addFloatText(target.x, target.y - 18, `${dmg}`, '#f5d79e', 16, 0.6);
        burst(target.x, target.y, '#f5d79e', 12);
        tone(440, 0.09, 'sine', 0.04);
      }
    }

    // 环绕飞剑 / 超武·太乙诛仙剑阵（双环金剑 + 周期剑气波）
    if (player.blade > 0) {
      const spinSpd = player.evoSword ? 5.2 : 3.6;
      const bladeDps = player.evoSword ? 135 : 75;
      for (let i = 0; i < player.blade; i++) {
        const ang = elapsed * spinSpd + (i * Math.PI * 2) / player.blade;
        const bx = player.x + Math.cos(ang) * 66;
        const by = player.y + Math.sin(ang) * 66;
        enemies.forEach((e) => {
          if (Math.hypot(e.x - bx, e.y - by) < e.r + 16) {
            e.hp -= bladeDps * dt;
            e.hit = 0.08;
          }
        });
      }
      if (player.evoSword) {
        const outerCount = Math.max(4, player.blade);
        for (let i = 0; i < outerCount; i++) {
          const ang = -elapsed * 3.8 + (i * Math.PI * 2) / outerCount;
          const bx = player.x + Math.cos(ang) * 112;
          const by = player.y + Math.sin(ang) * 112;
          enemies.forEach((e) => {
            if (Math.hypot(e.x - bx, e.y - by) < e.r + 18) {
              e.hp -= 120 * dt;
              e.hit = 0.08;
            }
          });
        }
      }
    }

    // 子弹更新与命中（带分层伤害飘字与轻微击退）
    for (const s of shots) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      shotTrailBurst(s.x, s.y, s.crit);
      for (const e of enemies) {
        if (e.hp > 0 && Math.hypot(s.x - e.x, s.y - e.y) < e.r + s.r) {
          e.hp -= s.damage;
          e.hit = 0.12;
          s.life = 0;
          hitSpark(s.x, s.y, s.crit);
          knockbackEnemy(e, s.x - s.vx * 0.05, s.y - s.vy * 0.05, s.crit ? 14 : 7);
          burst(s.x, s.y, s.crit ? '#fff0a8' : '#e89d6b', s.crit ? 8 : 3);
          if (s.crit) {
            addFloatText(e.x, e.y - 18, `暴击 ${s.damage}`, '#ffe594', 17, 0.62);
          } else {
            addFloatText(e.x + rand(-8, 8), e.y - 12, `${s.damage}`, '#f3ebd8', 13, 0.42);
          }
          break;
        }
      }
    }
    shots = shots.filter((s) => s.life > 0);

    // 地面预警阵更新与引爆
    for (const w of warnings) {
      w.timer -= dt;
      if (w.timer <= 0) {
        w.done = true;
        if (Math.hypot(w.x - player.x, w.y - player.y) < w.r + player.r - 4) {
          damagePlayer(w.damage);
          if (state !== 'playing') return;
        }
        burst(w.x, w.y, w.color, 16);
      }
    }
    warnings = warnings.filter((w) => !w.done);
    if (warnings.length > warnPeak) warnPeak = warnings.length;

    // Boss 弹幕更新（义庄尸王紫煞弹 / 兰若寺妖姥鬼火弹）
    for (const es of enemyShots) {
      es.x += es.vx * dt;
      es.y += es.vy * dt;
      es.life -= dt;
      if (Math.hypot(es.x - player.x, es.y - player.y) < es.r + player.r - 3) {
        es.life = 0;
        damagePlayer(es.damage);
        if (state !== 'playing') return;
      }
    }
    enemyShots = enemyShots.filter((s) => s.life > 0);

    // 敌人追踪、Boss 技能与碰撞
    for (const e of enemies) {
      if (e.hit > 0) e.hit = Math.max(0, e.hit - dt);
      const ang = Math.atan2(player.y - e.y, player.x - e.x);
      e.x += Math.cos(ang) * e.speed * dt;
      e.y += Math.sin(ang) * e.speed * dt;

      // 三关 Boss 专属妖术 + 无尽镇守妖神妖术
      if (e.kind === 'boss') {
        e.skillTimer -= dt;
        const pattern = activeStage.bossPattern || 'shockwave';
        if (e.skillTimer <= 0) {
          e.skillTimer = pattern === 'shockwave' ? 4.6 : pattern === 'curse' ? 4.2 : 3.2;
          const shotColor = pattern === 'curse' ? '#c78cff' : pattern === 'lantern' ? '#7ef5c6' : '#ffd27a';
          burst(e.x, e.y, shotColor, 14);
          playSfx('boss', 150, 0.2);
          if (pattern === 'shockwave') {
            e.chargeTimer = 0.75;
          } else if (pattern === 'curse') {
            for (let i = 0; i < 5; i++) {
              const a = ang + ((i - 2) * 0.34);
              enemyShots.push({ x: e.x, y: e.y, vx: Math.cos(a) * 185, vy: Math.sin(a) * 185, r: 8, damage: 12, color: '#c78cff', life: 2.8 });
            }
            warnings.push({ x: player.x, y: player.y, r: 74, timer: 1.0, max: 1.0, damage: 16, color: '#b06bff', kind: 'curse' });
          } else {
            for (let i = 0; i < 7; i++) {
              const a = ang + ((i - 3) * 0.34);
              enemyShots.push({ x: e.x, y: e.y, vx: Math.cos(a) * 185, vy: Math.sin(a) * 185, r: 8, damage: 12, color: '#7ef5c6', life: 2.8 });
            }
            for (let i = 0; i < 3; i++) {
              warnings.push({ x: clamp(player.x + rand(-120, 120), 60, WORLD_W - 60), y: clamp(player.y + rand(-110, 110), 110, WORLD_H - 60), r: 58, timer: 1.05, max: 1.05, damage: 14, color: '#ff7d4d', kind: 'lantern' });
            }
          }
        }
        // 山魈妖王：蓄力猛冲 + 随机崩地预警
        if (pattern === 'shockwave') {
          if (e.chargeTimer > 0) {
            e.chargeTimer -= dt;
            e.x += Math.cos(ang) * 168 * dt;
            e.y += Math.sin(ang) * 168 * dt;
          } else if (Math.random() < 2.4 * dt) {
            warnings.push({ x: clamp(player.x + rand(-70, 70), 60, WORLD_W - 60), y: clamp(player.y + rand(-70, 70), 110, WORLD_H - 60), r: 62, timer: 0.9, max: 0.9, damage: 15, color: '#ffb14d', kind: 'quake' });
          }
        }
      }

      if (Math.hypot(e.x - player.x, e.y - player.y) < e.r + player.r - 2) {
        damagePlayer(e.kind === 'boss' ? 15 : 8); // WX-V17：接触伤害下调
        if (state !== 'playing') return;
      }
    }

    // 统一清理死亡敌人
    for (let i = enemies.length - 1; i >= 0; i--) {
      if (enemies[i].hp <= 0) {
        const defeated = enemies[i];
        enemies.splice(i, 1);
        if (state === 'playing') {
          handleKill(defeated);
        }
      }
    }

    // 灵珠磁吸与拾取
    for (let i = gems.length - 1; i >= 0; i--) {
      const g = gems[i];
      const dx = player.x - g.x;
      const dy = player.y - g.y;
      const dist = Math.hypot(dx, dy);
      if (dist < player.magnetRange) {
        g.magnetized = true;
      }
      if (g.magnetized) {
        g.speed = Math.min(620, g.speed + 980 * dt + 140);
        if (dist > 1) {
          g.x += (dx / dist) * g.speed * dt;
          g.y += (dy / dist) * g.speed * dt;
        }
      }
      if (dist < player.r + 12) {
        gems.splice(i, 1);
        tone(g.gold ? 920 : 760, 0.04, 'sine', 0.03);
        gainExp(g.xp);
        if (state !== 'playing') return;
      }
    }

    // 特殊玄门灵物（回血金丹 / 吸珠符 / 清屏敕令 / 玄门宝匣）拾取
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      const dist = Math.hypot(player.x - p.x, player.y - p.y);
      if (dist < player.r + 22) {
        pickups.splice(i, 1);
        applyPickup(p);
        if (state !== 'playing') return;
      }
    }

    // 粒子与特效更新
    particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; });
    particles = particles.filter((p) => p.life > 0);

    lightningFx.forEach((f) => { f.life -= dt; });
    lightningFx = lightningFx.filter((f) => f.life > 0);

    skillFx.forEach((f) => { f.life -= dt; });
    skillFx = skillFx.filter((f) => f.life > 0);

    hitFx.forEach((f) => { f.life -= dt; });
    hitFx = hitFx.filter((f) => f.life > 0);

    floatTexts.forEach((t) => { t.y -= 28 * dt; t.life -= dt; });
    floatTexts = floatTexts.filter((t) => t.life > 0);

    // 关卡场景水墨元素动画
    sceneryFx.forEach((p) => { p.y += p.vy * dt; p.x += Math.sin(elapsed * 1.2 + p.phase) * 12 * dt; p.life -= dt; });
    sceneryFx = sceneryFx.filter((p) => p.life > 0);
    const sceneryRate = activeStage.scenery === 'graveyard' ? 0.55 : activeStage.scenery === 'temple' ? 0.34 : 0.7;
    if (Math.floor(elapsed / sceneryRate) !== Math.floor((elapsed - dt) / sceneryRate)) {
      const kind = activeStage.scenery;
      sceneryFx.push({
        kind,
        x: rand(camX.v + 10, camX.v + W - 10),
        y: camY.v - 12,
        vy: kind === 'graveyard' ? rand(18, 34) : kind === 'temple' ? rand(26, 46) : rand(10, 22),
        life: rand(4.5, 7.5),
        phase: rand(0, Math.PI * 2),
        r: kind === 'graveyard' ? rand(4.5, 8.5) : rand(2.5, 5.5),
      });
    }

    wisps.forEach((w) => {
      w.y += w.vy * dt;
      w.x += Math.sin(elapsed * 1.4 + w.phase) * 10 * dt;
      if (w.y < -10) {
        w.y = WORLD_H + 10;
        w.x = rand(0, WORLD_W);
      }
    });

    updateHud();
  }

  // =========================================================
  // 7. 渲染管线（四关卡主题氛围 + 序列帧精灵）
  // =========================================================
  function drawScenery(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.kind === 'mountain') {
      // 山岚雾带：青色横雾
      ctx.globalAlpha = clamp(p.life / 6, 0, 0.3);
      ctx.fillStyle = '#9fd8c0';
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'graveyard') {
      // 纸钱：白纸片旋转下落
      ctx.globalAlpha = clamp(p.life / 6, 0, 0.6);
      ctx.rotate(elapsed * 2.2 + p.phase);
      ctx.fillStyle = '#e8e2d4';
      ctx.fillRect(-p.r * 0.7, -p.r * 0.5, p.r * 1.4, p.r);
    } else {
      // 兰若寺：绛红鬼灯火屑
      ctx.globalAlpha = clamp(p.life / 5, 0, 0.75);
      ctx.shadowColor = '#ff8a5c';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#ffb27a';
      ctx.beginPath();
      ctx.arc(0, 0, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawWarnings() {
    // 地面预警阵：虚线红线圈 + 收束光圈 + 符文
    warnings.forEach((w) => {
      const urgency = 1 - w.timer / w.max;
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.globalAlpha = 0.4 + urgency * 0.5;
      ctx.strokeStyle = w.color;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([9, 7]);
      ctx.lineDashOffset = -elapsed * 26;
      ctx.beginPath();
      ctx.arc(0, 0, w.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.12 + urgency * 0.3;
      ctx.fillStyle = w.color;
      ctx.beginPath();
      ctx.arc(0, 0, w.r * urgency, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.55 + urgency * 0.4;
      ctx.font = 'bold 17px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffe2b8';
      const rune = w.kind === 'curse' ? '咒' : w.kind === 'quake' ? '崩' : '焚';
      ctx.fillText(rune, 0, 1);
      ctx.restore();
    });
  }

  function drawTree(p) {
    const sway = Math.sin(elapsed * p.sway + p.swayDir) * 3.4;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.s, p.s);
    ctx.strokeStyle = 'rgba(30, 40, 36, 0.85)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(sway * 0.4, -30, sway, -58);
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const ly = -46 - i * 22;
      const lr = 34 - i * 8;
      ctx.fillStyle = ['#253d33', '#2c4638', '#355443'][i];
      ctx.beginPath();
      ctx.ellipse(sway * (0.5 + i * 0.3), ly, lr, 13, sway * 0.01, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawPagoda(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.s, p.s);
    for (let i = 0; i < 3; i++) {
      const ly = -i * 24;
      const lw = 26 - i * 7;
      ctx.fillStyle = 'rgba(60, 52, 44, 0.78)';
      ctx.fillRect(-lw / 2, ly - 16, lw, 16);
      ctx.beginPath();
      ctx.moveTo(-lw - 8, ly - 16);
      ctx.lineTo(0, ly - 30);
      ctx.lineTo(lw + 8, ly - 16);
      ctx.closePath();
      ctx.fillStyle = 'rgba(34, 46, 42, 0.9)';
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(235, 200, 120, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -78);
    ctx.lineTo(0, -94);
    ctx.stroke();
    ctx.fillStyle = 'rgba(235, 200, 120, 0.55)';
    ctx.beginPath();
    ctx.arc(0, -96, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawTomb(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.tilt);
    ctx.scale(p.s, p.s);
    ctx.fillStyle = 'rgba(64, 66, 62, 0.82)';
    ctx.beginPath();
    ctx.moveTo(-13, 0);
    ctx.lineTo(-11, -30);
    ctx.lineTo(11, -30);
    ctx.lineTo(13, 0);
    ctx.closePath();
    ctx.fill();
    ctx.font = 'bold 15px serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(232, 226, 212, 0.6)';
    ctx.fillText('咒', 0, -12);
    ctx.restore();
  }

  function drawRock(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.scale(p.s, p.s);
    ctx.fillStyle = 'rgba(56, 62, 60, 0.85)';
    ctx.beginPath();
    ctx.moveTo(-20, 6);
    ctx.lineTo(-10, -16);
    ctx.lineTo(8, -20);
    ctx.lineTo(21, -2);
    ctx.lineTo(14, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(24, 30, 28, 0.7)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function drawGrass(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.s, p.s);
    ctx.strokeStyle = 'rgba(74, 96, 78, 0.55)';
    ctx.lineWidth = 2.2;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 6, 2);
      ctx.quadraticCurveTo(i * 8 + p.lean * 6, -8, i * 10 + p.lean * 12, -17);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 山门牌坊 + 八卦聚灵法阵（世界中心地标，出生地）
  function drawWorldCenterLandmark() {
    const cx = WORLD_W / 2;
    const cy = WORLD_H / 2;
    ctx.save();
    ctx.translate(cx, cy - 240);
    ctx.strokeStyle = 'rgba(42, 36, 30, 0.95)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-70, 0);
    ctx.lineTo(-70, -84);
    ctx.moveTo(70, 0);
    ctx.lineTo(70, -84);
    ctx.stroke();
    ctx.fillStyle = 'rgba(34, 44, 40, 0.92)';
    ctx.beginPath();
    ctx.moveTo(-96, -84);
    ctx.lineTo(0, -122);
    ctx.lineTo(96, -84);
    ctx.closePath();
    ctx.fill();
    ctx.font = 'bold 22px serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(235, 200, 120, 0.8)';
    ctx.fillText('伏魔', 0, -98);
    ctx.restore();

    const pulse = Math.sin(elapsed * 1.6) * 0.12 + 0.88;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = 'rgba(235, 200, 120, 0.7)';
    ctx.lineWidth = 2;
    [152, 116].forEach((r) => {
      ctx.beginPath();
      ctx.arc(0, 0, r * pulse, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.save();
    ctx.rotate(elapsed * 0.35);
    ctx.font = '30px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(235, 200, 120, 0.6)';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.fillText('☰☱☲☳☴☵☶☷'[i], Math.cos(a) * 134 * pulse, Math.sin(a) * 134 * pulse);
    }
    ctx.restore();
    ctx.restore();
  }

  function drawBackground() {
    const theme = activeStage.theme;
    // 大世界背景（render 中已按镜头平移）
    const grad = ctx.createRadialGradient(WORLD_W / 2, WORLD_H / 2, 40, WORLD_W / 2, WORLD_H / 2, 1250);
    grad.addColorStop(0, theme.bgInner);
    grad.addColorStop(1, theme.bgOuter);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // 古石板菱形暗纹
    ctx.strokeStyle = theme.grid;
    ctx.lineWidth = 1;
    for (let i = -WORLD_H; i < WORLD_W + WORLD_H; i += 72) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + WORLD_H, WORLD_H);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(i, WORLD_H);
      ctx.lineTo(i + WORLD_H, 0);
      ctx.stroke();
    }

    // 山门牌坊 + 聚灵法阵地标
    drawWorldCenterLandmark();

    // 每局随机生成的地形（松柏/石塔/坟莹/怪石/灵草）
    worldDecor.forEach((d) => {
      if (d.kind === 'tree') drawTree(d);
      else if (d.kind === 'pagoda') drawPagoda(d);
      else if (d.kind === 'tomb') drawTomb(d);
      else if (d.kind === 'rock') drawRock(d);
      else if (d.kind === 'grass') drawGrass(d);
    });

    // 关卡专属水墨场景元素
    sceneryFx.forEach(drawScenery);

    // 关卡专属氛围鬼火/灵气粒子
    wisps.forEach((w) => {
      ctx.save();
      ctx.globalAlpha = 0.28 + Math.sin(elapsed * 2 + w.phase) * 0.14;
      ctx.fillStyle = theme.wisp;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  // 右上角雷达小地图：地形/妖邪/宝物/玩家
  function drawRadar() {
    const RW = 124;
    const RH = 166;
    const RX = W - RW - 14;
    const RY = 106;
    const sx = RW / WORLD_W;
    const sy = RH / WORLD_H;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = 'rgba(10, 20, 24, 0.72)';
    ctx.strokeStyle = 'rgba(235, 200, 120, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(RX, RY, RW, RH, 10);
    ctx.fill();
    ctx.stroke();
    ctx.globalAlpha = 0.5;
    worldDecor.forEach((d) => {
      let color = null;
      let size = 2;
      if (d.kind === 'tree') color = 'rgba(107, 192, 160, 0.75)';
      else if (d.kind === 'pagoda') {
        color = 'rgba(235, 200, 120, 0.8)';
        size = 2.6;
      } else return;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(RX + d.x * sx, RY + d.y * sy, size, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 0.95;
    enemies.forEach((e) => {
      const onScreen = e.x > camX.v - 60 && e.x < camX.v + W + 60 && e.y > camY.v - 60 && e.y < camY.v + H + 60;
      if (onScreen) return;
      ctx.fillStyle = e.kind === 'boss' ? '#ff5a3d' : 'rgba(232, 106, 92, 0.9)';
      ctx.beginPath();
      ctx.arc(RX + e.x * sx, RY + e.y * sy, e.kind === 'boss' ? 4 : 2, 0, Math.PI * 2);
      ctx.fill();
    });
    gems.forEach((g) => {
      if (!g.gold) return;
      ctx.fillStyle = '#ffd479';
      ctx.beginPath();
      ctx.arc(RX + g.x * sx, RY + g.y * sy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    });
    pickups.forEach((p) => {
      ctx.fillStyle = '#8ee6ff';
      ctx.beginPath();
      ctx.arc(RX + p.x * sx, RY + p.y * sy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    });
    const px = RX + player.x * sx;
    const py = RY + player.y * sy;
    ctx.fillStyle = '#ffe9b0';
    ctx.beginPath();
    ctx.arc(px, py, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 233, 176, 0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(px, py, 6.5 + Math.sin(elapsed * 3.4) * 1.6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawPlayer() {
    // 八卦阵 / 超武·离火焚天阵光环
    if (player.bagua > 0 || player.evoFire) {
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(elapsed * (player.evoFire ? 1.35 : 0.9));
      const r = player.evoFire ? 120 : 92;
      ctx.strokeStyle = player.evoFire ? 'rgba(255, 138, 72, 0.78)' : 'rgba(235, 200, 120, 0.55)';
      ctx.lineWidth = player.evoFire ? 3.5 : 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = player.evoFire ? 'rgba(235, 92, 46, 0.14)' : 'rgba(235, 200, 120, 0.08)';
      ctx.fill();
      ctx.font = player.evoFire ? '38px serif' : '32px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = player.evoFire ? 'rgba(255, 198, 122, 0.7)' : 'rgba(245, 220, 155, 0.55)';
      ctx.fillText(player.evoFire ? '🔥' : '☯', 0, 2);
      ctx.restore();
    }

    // 环绕飞剑 / 超武·太乙诛仙剑阵（内外双环）
    if (player.blade > 0) {
      const spinSpd = player.evoSword ? 5.2 : 3.6;
      for (let i = 0; i < player.blade; i++) {
        const ang = elapsed * spinSpd + (i * Math.PI * 2) / player.blade;
        const bx = player.x + Math.cos(ang) * 66;
        const by = player.y + Math.sin(ang) * 66;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(ang + Math.PI / 2);
        ctx.shadowColor = player.evoSword ? '#ffe48f' : '#9ef0d2';
        ctx.shadowBlur = player.evoSword ? 16 : 12;
        if (!drawSpriteFrame('sword', 0, -12, -24, 24, 48)) {
          ctx.fillStyle = '#dff8ef';
          ctx.beginPath();
          ctx.moveTo(0, -14);
          ctx.lineTo(4, 8);
          ctx.lineTo(0, 13);
          ctx.lineTo(-4, 8);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      if (player.evoSword) {
        const outerCount = Math.max(4, player.blade);
        for (let i = 0; i < outerCount; i++) {
          const ang = -elapsed * 3.8 + (i * Math.PI * 2) / outerCount;
          const bx = player.x + Math.cos(ang) * 112;
          const by = player.y + Math.sin(ang) * 112;
          ctx.save();
          ctx.translate(bx, by);
          ctx.rotate(ang - Math.PI / 2);
          ctx.shadowColor = '#ffb85c';
          ctx.shadowBlur = 18;
          ctx.filter = 'sepia(0.8) saturate(2.5) brightness(1.15)';
          drawSpriteFrame('sword', 0, -14, -28, 28, 56);
          ctx.restore();
        }
      }
    }

    // 青岚道长本体（4 帧行走序列帧）
    ctx.save();
    const bob = player.moving ? 0 : Math.sin(elapsed * 5) * 1.8;
    ctx.translate(player.x, player.y + bob);
    if (player.invuln > 0 && Math.floor(elapsed * 18) % 2 === 0) {
      ctx.globalAlpha = 0.5;
    }

    // 脚下灵气圈
    ctx.strokeStyle = 'rgba(107, 192, 160, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 18, 19, 0, Math.PI * 2);
    ctx.stroke();

    if (player.facing < 0) ctx.scale(-1, 1);
    const frame = player.moving ? Math.floor(player.walkAnim) % 4 : 0;
    if (!drawSpriteFrame('taoist', frame, -32, -34, 64, 64)) {
      ctx.fillStyle = '#2d6c63';
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6bc0a0';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawDrops() {
    // 灵珠
    gems.forEach((g) => {
      const pulse = 1 + Math.sin(elapsed * 7 + g.phase) * 0.16;
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.shadowColor = g.gold ? '#ffe48f' : '#6ef2cc';
      ctx.shadowBlur = g.gold ? 12 : 9;
      ctx.fillStyle = g.gold ? '#f6c85e' : '#58d9b2';
      ctx.beginPath();
      ctx.arc(0, 0, (g.gold ? 6.2 : 4.6) * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-1.5, -1.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // 特殊玄门灵物（金丹 / 吸珠符 / 清屏敕令 / 玄门宝匣）
    const pickupStyle = {
      heal: { bg: '#2f8a5b', ring: '#98f5be', label: '丹' },
      magnet: { bg: '#276d8e', ring: '#9ceeff', label: '吸' },
      nuke: { bg: '#b83724', ring: '#ffe294', label: '敕' },
      chest: { bg: '#9e5c1b', ring: '#ffdf88', label: '匣' },
    };
    pickups.forEach((p) => {
      const st = pickupStyle[p.kind] || pickupStyle.heal;
      const bob = Math.sin(elapsed * 5 + p.phase) * 3.5;
      ctx.save();
      ctx.translate(p.x, p.y + bob);
      ctx.shadowColor = st.ring;
      ctx.shadowBlur = 16;
      ctx.fillStyle = st.bg;
      ctx.strokeStyle = st.ring;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, p.kind === 'chest' ? 16 : 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff9e6';
      ctx.font = 'bold 13px "Noto Serif SC", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.label, 0, 1);
      ctx.restore();
    });
  }

  function drawEnemies() {
    enemies.forEach((e) => {
      ctx.save();
      const wobble = Math.sin(elapsed * 6 + e.animOffset) * (e.kind === 'ghost' ? 3.5 : 1.4);
      ctx.translate(e.x, e.y + wobble);

      // 精英妖将朱砂红光环
      if (e.elite) {
        ctx.save();
        ctx.strokeStyle = 'rgba(235, 86, 62, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.shadowColor = '#ff5a3c';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(0, 10, e.r + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (Math.abs(e.x - player.x) > 4) {
        if (e.x > player.x) ctx.scale(-1, 1);
      } else {
        ctx.scale(player.facing, 1);
      }

      const baseSize = e.kind === 'boss' ? 112 : e.kind === 'guard' ? 60 : 54;
      const size = e.elite ? Math.round(baseSize * 1.38) : baseSize;
      const fps = e.kind === 'boss' ? 2.6 : e.kind === 'zombie' ? 4.2 : 3.4;
      const frame = Math.floor((elapsed + e.animOffset) * fps) % 2;

      if (e.hit > 0) {
        ctx.filter = 'brightness(2.2)';
      }

      if (!drawSpriteFrame(e.spriteKey || e.kind, frame, -size / 2, -size / 2, size, size)) {
        ctx.fillStyle = e.kind === 'boss' ? '#4a1b1b' : '#4a645a';
        ctx.beginPath();
        ctx.arc(0, 0, e.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = e.kind === 'boss' ? '#c94a34' : '#8fb8a8';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();

      // 精英妖将独立头顶血条
      if (e.elite) {
        const bw = 46;
        const bh = 5;
        const bx = e.x - bw / 2;
        const by = e.y - e.r - 18;
        ctx.save();
        ctx.fillStyle = 'rgba(10, 8, 8, 0.78)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = '#ef5b42';
        ctx.fillRect(bx, by, bw * clamp(e.hp / e.maxHp, 0, 1), bh);
        ctx.restore();
      }
    });
  }

  function render() {
    ctx.save();

    // 大世界镜头：按镜头平移绘制战场（背景/地形/飘字全在同一世界坐标系）
    // 受击震动只作用于战场层，不牵连 HUD/弹窗
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
    ctx.translate(-camX.v, -camY.v);
    if (shake > 0) {
      ctx.translate(rand(-shake, shake), rand(-shake, shake));
    }
    drawBackground();
    drawWarnings();
    drawDrops();

    // 掌心雷 / 九霄神雷特效
    lightningFx.forEach((f) => {
      const a = f.life / 0.42;
      ctx.save();
      ctx.globalAlpha = Math.min(1, a * 1.6);
      ctx.shadowColor = f.evo ? '#c69bff' : '#fff1a6';
      ctx.shadowBlur = f.evo ? 28 : 24;
      ctx.strokeStyle = f.evo ? '#e2c7ff' : '#ffe59a';
      ctx.lineWidth = f.evo ? 6.5 : 5;
      ctx.beginPath();
      ctx.moveTo(f.x - 20, f.y - 220);
      ctx.lineTo(f.x + 10, f.y - 140);
      ctx.lineTo(f.x - 8, f.y - 70);
      ctx.lineTo(f.x, f.y);
      ctx.stroke();
      ctx.fillStyle = f.evo ? 'rgba(202, 152, 255, 0.55)' : 'rgba(255, 242, 162, 0.55)';
      ctx.beginPath();
      ctx.arc(f.x, f.y, 44 * (1 - a) + 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // 火符雨、离火火浪 & 纸人特效
    skillFx.forEach((f) => {
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life * 2);
      if (f.type === 'fire') {
        ctx.fillStyle = 'rgba(235, 108, 66, 0.85)';
        ctx.shadowColor = '#ffb14d';
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.arc(f.x, f.y, 42 * (1 - f.life) + 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff0b8';
        ctx.font = 'bold 22px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('火', f.x, f.y);
      } else if (f.type === 'fireWave') {
        const progress = 1 - f.life / 0.55;
        ctx.strokeStyle = '#ff984f';
        ctx.lineWidth = 7 * (1 - progress) + 2;
        ctx.shadowColor = '#ff6a2b';
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.arc(f.x, f.y, 50 + progress * 125, 0, Math.PI * 2);
        ctx.stroke();
      } else if (f.type === 'paper') {
        ctx.fillStyle = '#f3e5c1';
        ctx.strokeStyle = '#c94a34';
        ctx.lineWidth = 2.5;
        ctx.fillRect(f.x - 10, f.y - 18, 20, 34);
        ctx.strokeRect(f.x - 10, f.y - 18, 20, 34);
        ctx.fillStyle = '#263d39';
        ctx.beginPath();
        ctx.arc(f.x, f.y - 6, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });

    // 朱砂符子弹
    shots.forEach((s) => {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(Math.atan2(s.vy, s.vx));
      ctx.shadowColor = s.crit ? '#ffe694' : '#e87854';
      ctx.shadowBlur = s.crit ? 14 : 8;
      const w = s.crit ? 30 : 24;
      const h = s.crit ? 15 : 12;
      if (!drawSpriteFrame('talisman', 0, -w / 2, -h / 2, w, h)) {
        ctx.fillStyle = s.crit ? '#ffe89c' : '#f3d999';
        ctx.fillRect(-8, -4, 16, 8);
      }
      ctx.restore();
    });

    // Boss 妖术弹幕
    enemyShots.forEach((es) => {
      ctx.save();
      ctx.shadowColor = es.color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = es.color;
      ctx.beginPath();
      ctx.arc(es.x, es.y, es.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(es.x, es.y, es.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    drawEnemies();
    drawPlayer();

    // 粒子
    particles.forEach((p) => {
      ctx.save();
      ctx.globalAlpha = clamp(p.life * 2.2, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // 分层伤害飘字
    floatTexts.forEach((t) => {
      ctx.save();
      ctx.globalAlpha = clamp(t.life / (t.maxLife || 0.6) * 1.4, 0, 1);
      ctx.font = `bold ${t.size || 15}px "Noto Serif SC", serif`;
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(8, 12, 14, 0.75)';
      ctx.lineWidth = 3;
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    });

    ctx.restore();

    // 结界红边（视口坐标）：仅当世界边缘真正落入视野时描绘。
    // 大世界下镜头已被 clamp 在世界范围内，世界外虚空永远不会进入视野，
    // 故不再画“结界外暗幕”——旧版单屏时代的暗幕逻辑在大地图下会把全屏盖黑。
    const edgeL = -camX.v;
    const edgeT = -camY.v;
    const edgeR = WORLD_W - camX.v;
    const edgeB = WORLD_H - camY.v;
    ctx.save();
    ctx.strokeStyle = 'rgba(201, 74, 52, 0.6)';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    ctx.lineDashOffset = -elapsed * 34;
    if (edgeL >= 0 && edgeL <= W) {
      ctx.beginPath();
      ctx.moveTo(edgeL, Math.max(0, edgeT));
      ctx.lineTo(edgeL, Math.min(H, edgeB));
      ctx.stroke();
    }
    if (edgeR >= 0 && edgeR <= W) {
      ctx.beginPath();
      ctx.moveTo(edgeR, Math.max(0, edgeT));
      ctx.lineTo(edgeR, Math.min(H, edgeB));
      ctx.stroke();
    }
    if (edgeT >= 0 && edgeT <= H) {
      ctx.beginPath();
      ctx.moveTo(Math.max(0, edgeL), edgeT);
      ctx.lineTo(Math.min(W, edgeR), edgeT);
      ctx.stroke();
    }
    if (edgeB >= 0 && edgeB <= H) {
      ctx.beginPath();
      ctx.moveTo(Math.max(0, edgeL), edgeB);
      ctx.lineTo(Math.min(W, edgeR), edgeB);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
    drawRadar();
    drawJoystick();
    drawSpriteDiag();

    ctx.restore();
  }

  // 悬浮摇杆：屏幕空间绘制（触摸时显示，轻推渐隐底座）
  function drawJoystick() {
    if (joystick.touchId === null) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const push = Math.hypot(joystick.vec.x, joystick.vec.y);
    const baseAlpha = 0.55 - push * 0.35;
    // 外圈底座
    ctx.globalAlpha = baseAlpha;
    ctx.strokeStyle = '#f3ead6';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(joystick.originX, joystick.originY, JOY_R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(13, 26, 32, 0.28)';
    ctx.beginPath();
    ctx.arc(joystick.originX, joystick.originY, JOY_R, 0, Math.PI * 2);
    ctx.fill();
    // 方位刻度：四向短线
    ctx.strokeStyle = 'rgba(243, 234, 214, 0.5)';
    ctx.lineWidth = 2;
    [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(([ax, ay]) => {
      ctx.beginPath();
      ctx.moveTo(joystick.originX + ax * (JOY_R - 12), joystick.originY + ay * (JOY_R - 12));
      ctx.lineTo(joystick.originX + ax * (JOY_R - 5), joystick.originY + ay * (JOY_R - 5));
      ctx.stroke();
    });
    // 摇杆头（朱砂色实心圆 + 描边）
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#c94a34';
    ctx.beginPath();
    ctx.arc(joystick.knobX, joystick.knobY, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ebc878';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000 || 0);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // 指针与键盘事件
  function setPointerFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    // 屏幕坐标 → 逻辑屏幕坐标；鼠标点击跟随再用镜头偏移转世界坐标
    const sx = ((clientX - rect.left) / rect.width) * W;
    const sy = ((clientY - rect.top) / rect.height) * H;
    // NaN 防火墙第一道：合成/异常事件可能缺 clientX/Y，非有限坐标直接丢弃，绝不允许污染世界层
    if (!Number.isFinite(sx) || !Number.isFinite(sy)) return;
    // 触摸按下：在按点处召唤悬浮摇杆（游戏进行中才接管）
    if (e.pointerType === 'touch' && joystick.touchId === null && state === 'playing') {
      joystick.touchId = e.pointerId;
      joystick.originX = sx;
      joystick.originY = sy;
      joystick.knobX = sx;
      joystick.knobY = sy;
      joystick.vec = { x: 0, y: 0 };
      return;
    }
    // 该触点的移动：更新摇杆头与模拟量（死区内归零）
    if (joystick.touchId !== null && e.pointerId === joystick.touchId) {
      let ox = sx - joystick.originX;
      let oy = sy - joystick.originY;
      const od = Math.hypot(ox, oy);
      if (od > JOY_MAX) {
        ox = (ox / od) * JOY_MAX;
        oy = (oy / od) * JOY_MAX;
      }
      joystick.knobX = joystick.originX + ox;
      joystick.knobY = joystick.originY + oy;
      if (od < JOY_DEAD) {
        joystick.vec = { x: 0, y: 0 };
      } else {
        const m = Math.min(1, (od - JOY_DEAD) / (JOY_MAX - JOY_DEAD));
        joystick.vec = { x: (ox / od) * m, y: (oy / od) * m };
      }
      return;
    }
    pointer.x = clamp(sx + camX.v, 0, WORLD_W);
    pointer.y = clamp(sy + camY.v, 0, WORLD_H);
  }

  function releaseJoystick(e) {
    if (joystick.touchId === null) return;
    if (!e || e.pointerId === joystick.touchId) {
      joystick.touchId = null;
      joystick.vec = { x: 0, y: 0 };
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    pointer.active = e.pointerType !== 'touch';
    setPointerFromEvent(e);
  });
  window.addEventListener('pointermove', (e) => {
    const engaged = e.pointerType === 'touch' ? joystick.touchId !== null : pointer.active;
    if (engaged) setPointerFromEvent(e);
  });
  window.addEventListener('pointerup', (e) => {
    releaseJoystick(e);
    if (e.pointerType !== 'touch') pointer.active = false;
  });
  window.addEventListener('pointercancel', (e) => {
    releaseJoystick(e);
    if (e.pointerType !== 'touch') pointer.active = false;
  });

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);
    if (k === 'escape' && (state === 'playing' || state === 'paused')) {
      togglePause();
    }
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.key.toLowerCase());
  });

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      $('#pauseModal').classList.remove('hide');
      syncBgmState();
    } else if (state === 'paused') {
      state = 'playing';
      $('#pauseModal').classList.add('hide');
      syncBgmState();
    }
  }

  // 按钮绑定
  $('#startBtn').onclick = resetGame;
  $('#restart').onclick = resetGame;
  $('#pauseRestartBtn').onclick = resetGame;
  $('#resumeBtn').onclick = togglePause;
  $('#pauseBtn').onclick = togglePause;
  $('#pauseHomeBtn').onclick = returnToStart;
  $('#resultHomeBtn').onclick = returnToStart;
  $('#openCultivateBtn').onclick = openCultivate;
  $('#resultCultivateBtn').onclick = () => {
    $('#result').classList.add('hide');
    $('#startModal').classList.remove('hide');
    openCultivate();
  };
  $('#closeCultivateBtn').onclick = closeCultivate;
  $('#closeChestBtn').onclick = () => {
    $('#chestModal').classList.add('hide');
    state = 'playing';
    syncBgmState();
    updateHud();
    tone(780, 0.08, 'sine', 0.045);
  };

  // 八卦灵签：摇签筒 / 受签
  $('#divineTube').onclick = () => shakeTube();
  $('#acceptDivineBtn').onclick = () => acceptDivination();

  // 激励视频广告位 1：升级后秘卷再摇一签
  $('#refreshChoicesBtn').onclick = async () => {
    if (levelupRefreshed || state !== 'levelup') return;
    const btn = $('#refreshChoicesBtn');
    btn.disabled = true;
    const res = window.TaiyiPlatform
      ? await window.TaiyiPlatform.showRewardedAd('refresh')
      : { rewarded: true };
    if (res && res.rewarded) {
      levelupRefreshed = true;
      resetDivinationUI();
      $('#divineHint').textContent = '秘卷灵力 · 天机再显';
      btn.innerHTML = '<span class="ad-badge">已用</span><span>本次进阶已再摇灵签</span>';
      tone(860, 0.09, 'sine', 0.05);
      setTimeout(() => shakeTube(), 260);
    } else {
      btn.disabled = false;
    }
  };

  // 激励视频广告位 2：阵亡满血复活
  $('#reviveAdBtn').onclick = async () => {
    if (state !== 'revive') return;
    const btn = $('#reviveAdBtn');
    btn.disabled = true;
    const res = window.TaiyiPlatform
      ? await window.TaiyiPlatform.showRewardedAd('revive')
      : { rewarded: true };
    btn.disabled = false;
    if (res && res.rewarded) {
      hasRevived = true;
      player.hp = player.maxHp;
      player.invuln = 2.6;
      enemyShots = [];
      enemies.forEach((e) => {
        if (Math.hypot(e.x - player.x, e.y - player.y) < 190) {
          knockbackEnemy(e, player.x, player.y, 95);
        }
      });
      $('#reviveModal').classList.add('hide');
      state = 'playing';
      syncBgmState();
      updateHud();
      showComboBanner('道体回春 · 满血再战！');
      burst(player.x, player.y, '#8ef5b5', 22);
      playSfx('levelup', 880, 0.2);
    }
  };

  $('#skipReviveBtn').onclick = () => {
    if (state !== 'revive') return;
    $('#reviveModal').classList.add('hide');
    finishGame(false);
  };

  // 激励视频广告位 3：结算双倍功德
  $('#doubleMeritBtn').onclick = async () => {
    if (doubleClaimed || lastRunEarned <= 0) return;
    const btn = $('#doubleMeritBtn');
    btn.disabled = true;
    const res = window.TaiyiPlatform
      ? await window.TaiyiPlatform.showRewardedAd('doubleMerit')
      : { rewarded: true };
    if (res && res.rewarded) {
      doubleClaimed = true;
      save.merit += lastRunEarned;
      const doubled = lastRunEarned * 2;
      if (doubled > save.bestScore) save.bestScore = doubled;
      persistSave();
      $('#resScore').textContent = `+${String(doubled).padStart(4, '0')}`;
      $('#resPool').textContent = String(save.merit).padStart(4, '0');
      btn.innerHTML = '<span class="ad-badge">已领</span><span>双倍功德已入库！</span>';
      updateHud();
      playSfx('levelup', 940, 0.2);
      if (window.TaiyiPlatform && window.TaiyiPlatform.isLeaderboardAvailable()) {
        window.TaiyiPlatform.submitScore(doubled);
      }
    } else {
      btn.disabled = false;
    }
  };

  // 天榜功德排行榜
  async function openRankModal() {
    $('#startModal').classList.add('hide');
    $('#rankModal').classList.remove('hide');
    const list = $('#rankList');
    const meText = $('#rankMeText');
    list.innerHTML = '<div class="rank-empty">正在卜算天榜名次...</div>';
    meText.textContent = '查询中...';

    if (!window.TaiyiPlatform) {
      list.innerHTML = '<div class="rank-empty">天榜暂未开启</div>';
      meText.textContent = '未连接';
      return;
    }
    const data = await window.TaiyiPlatform.getLeaderboard(10);
    if (!data.available) {
      list.innerHTML = '<div class="rank-empty">天榜服务未配置</div>';
      meText.textContent = '暂不可用';
      return;
    }
    if (data.me) {
      meText.textContent = `第 ${data.me.rank} 名 · ${data.me.score} 功德${data.me.public ? '' : '（访客）'}`;
    } else {
      meText.textContent = '尚未留下战绩';
    }
    if (!data.top || data.top.length === 0) {
      list.innerHTML = '<div class="rank-empty">天榜虚位以待，登录账号并完成一局即可留名！</div>';
      return;
    }
    list.innerHTML = data.top
      .map(
        (row) => `
          <div class="rank-row${row.rank <= 3 ? ' top3' : ''}">
            <div class="rank-left">
              <span class="rank-num">${row.rank}</span>
              <span>${row.name || '无名道友'}</span>
            </div>
            <span class="rank-score">${row.score} 功德</span>
          </div>
        `
      )
      .join('');
  }

  $('#openRankBtn').onclick = openRankModal;
  $('#closeRankBtn').onclick = () => {
    $('#rankModal').classList.add('hide');
    if (state === 'start') $('#startModal').classList.remove('hide');
  };

  // 账号与云存档初始化（兼容 ES Module 延迟加载顺序）
  let platformBridgeBound = false;
  function initPlatformBridge() {
    if (platformBridgeBound) return;
    const plat = window.TaiyiPlatform;
    if (!plat) return;
    platformBridgeBound = true;
    plat.ready.then(async () => {
      platformReady = true;
      if (plat.isLeaderboardAvailable()) {
        $('#openRankBtn').classList.remove('hide');
      }

      const renderAuth = (playerInfo) => {
        const authState = plat.getAuthState();
        const bar = $('#authBar');
        const nameEl = $('#authName');
        const btn = $('#authActionBtn');
        if (!authState.available) {
          bar.classList.add('hide');
          return;
        }
        bar.classList.remove('hide');
        if (playerInfo) {
          nameEl.textContent = `道友 ${playerInfo.name} · 云存档已开启`;
          btn.textContent = '退出';
          btn.onclick = () => plat.signOut();
          plat.loadCloudSave(SAVE_KEY).then((cloud) => mergeCloudSave(cloud));
        } else {
          nameEl.textContent = '访客道友 · 本地存档';
          btn.textContent = '登录云存档';
          btn.onclick = () => plat.signIn();
        }
      };

      plat.onAuthChange(renderAuth);
      const cloud = await plat.loadCloudSave(SAVE_KEY);
      mergeCloudSave(cloud);
    });
  }
  window.addEventListener('taiyi-platform-ready', initPlatformBridge);

  $('#soundBtn').onclick = () => {
    muted = !muted;
    $('#soundBtn').classList.toggle('muted', muted);
    syncBgmState();
    if (!muted) tone(680, 0.08, 'sine', 0.04);
  };

  // 提供轻量调试快照接口供自动化试玩验收
  window.__OHMYGAME_PLAYTEST__ = {
    snapshot: () => ({
      state,
      stage: activeStage.id,
      elapsed: Number(elapsed.toFixed(2)),
      score,
      level,
      exp,
      expNeed,
      combo,
      joystick: {
        active: joystick.touchId !== null,
        vec: { ...joystick.vec },
      },
      hp: Math.ceil(player.hp),
      maxHp: Math.ceil(player.maxHp),
      meritPool: save.merit,
      talents: { ...save.talents },
      clearedStages: [...save.clearedStages],
      endless: {
        enabled: isEndlessRun(),
        wave: endlessWave,
        waveBanner: endlessWaveClock > 0,
        bossActive: enemies.some((e) => e.kind === 'boss'),
      },
      warnings: warnings.length,
      warnPeak,
      bossSkill: Math.round((enemies.find((e) => e.kind === 'boss')?.skillTimer ?? 0) * 100) / 100,
      world: {
        w: WORLD_W,
        h: WORLD_H,
        camX: Math.round(camX.v),
        camY: Math.round(camY.v),
        decor: worldDecor.length,
      },
      enemyCount: enemies.length,
      eliteCount: enemies.filter((e) => e.elite).length,
      gemCount: gems.length,
      pickupCount: pickups.length,
      hasRevived,
      doubleClaimed,
      platformReady,
      leaderboardAvailable: Boolean(window.TaiyiPlatform && window.TaiyiPlatform.isLeaderboardAvailable()),
      evos: {
        thunder: player.evoThunder,
        sword: player.evoSword,
        fire: player.evoFire,
      },
      bossActive: enemies.some((e) => e.kind === 'boss'),
      spritesLoaded: Object.values(sprites).every((s) => s.img.complete && s.img.naturalWidth > 0),
    }),
  };

  renderStagePicker();
  updateHud();
  initPlatformBridge();
  requestAnimationFrame(loop);
  // 初始化全部完成：标记启动成功（诊断面板不会出现）
  if (window.__taiyiBoot) window.__taiyiBoot.ok = true;
  if (window.__taiyiMainLoaded !== undefined) window.__taiyiMainLoaded = true;
})();
