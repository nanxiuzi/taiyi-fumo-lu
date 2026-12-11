/**
 * 《桃木剑下》（备案名）· 太乙伏魔录 · 青岚守夜 微信小游戏完整版入口（纯 Canvas · 无 DOM）
 * 与 web 版 game.js 玩法同步：
 * - 1620×2160 大世界 + 镜头平滑跟随 + 右上雷达小地图
 * - 悬浮摇杆（按下即生 · 死区 · 限幅）
 * - 四关解锁（青岚山 / 乱葬义庄 / 无尽试炼 / 兰若寺）+ Boss 妖术 + 无尽妖潮
 * - 八卦灵签（摇签仪式 · 上上签双倍 · 超武觉醒）+ 精英玄门宝匣
 * - 功德修炼四系永久天赋 + 三大激励视频位（再摇一签 / 满血复活 / 双倍功德）
 *   广告位未配置真实 adunit 时三个入口整体隐藏（adReady），开通流量主后自动出现
 * - 水墨随机地形 · 连斩播报 · 地面预警阵 · NaN 防火墙
 * - 合规三件套（WX-V17.8）：首启告知页 / 山门适龄提示入口（AGE_RATING 与后台一致）
 *   《健康游戏忠告》全文 + 隐私说明（不收集任何个人信息，仅本机缓存存档）
 * - 新手护道（WX-V17.9）：前 3 局内死亡可免费「道体未散」复活一次，不涉广告
 */
const wxAdapter = require('./wx-adapter');

const W = 540;
const H = 860; // 基准逻辑高；真机实际逻辑高按屏幕比例动态伸缩，渲染层一律用 vpH()
function vpH() { return vh0; }
const WORLD_W = 1620;
const WORLD_H = 2160;
const SAVE_KEY = 'taiyi_wx_save_v2';

// ------- 合规文案（WX-V17.8）-------
// 适龄等级必须与「MP 后台 → 设置 → 基础设置 → 基本信息 → 适龄提示」所选等级
// 一字不差：平台审核通过后由微信在启动页《健康游戏忠告》右侧统一展示官方标识，
// 游戏内这份是内容一致的文字版；两处不一致会被判「适龄提示信息不一致」。
// 改等级只改这一处（smoke 有断言守着，后台清单见设计文档决策 33）。
const AGE_RATING = '12+';
// 《健康游戏忠告》官方全文（平台运营规范 3.2.6），一个字都不能改
const HEALTH_ADVICE = [
  '抵制不良游戏，拒绝盗版游戏。',
  '注意自我保护，谨防受骗上当。',
  '适度游戏益脑，沉迷游戏伤身。',
  '合理安排时间，享受健康生活。',
];
const AGE_NOTICE = [
  '本游戏为水墨风格的单人闯关休闲游戏，玩法为走位躲避与',
  '自动施法，画面为手绘水墨风格，不含写实血腥画面。',
  '未成年人请在家长监护下游玩；游戏内无任何付费项目。',
];
// 自查结论：全游戏只调用 wx.setUserCloudStorage，它不在「微信朋友关系」隐私
// 接口清单（getFriendCloudStorage / getUserCloudStorageKeys 等）内，
// 且不读取昵称头像位置 → MP 后台可勾「承诺未处理用户任何信息」，
// 不需要 wx.requirePrivacyAuthorize，也不需要隐私授权弹窗。
const PRIVACY_NOTICE = [
  '本游戏不收集你的任何个人信息，不读取昵称、头像、',
  '位置、通讯录或相册。游戏进度仅保存在本机微信缓存，',
  '清除缓存或卸载即会丢失。当前版本不开放好友排行榜。',
];

// ------- 新手护道：免费「道体未散」复活（WX-V17.9）-------
// 前 3 局（isNewbieRun）内死亡可免费复活一次，不涉广告、不用看视频。
// 用掉的次数落盘（freeReviveUsed），避免重启游戏又刷满；上限 3 次。
// 用满或超出新手期后，回落到广告复活（无广告位则直接结算）。
const FREE_REVIVE_MAX = 3;

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const rand = (a, b) => a + Math.random() * (b - a);
const pad4 = (n) => String(Math.max(0, Math.floor(n))).padStart(4, '0');

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const vp = wxAdapter.createViewport(W, H);
// 等比视口实际逻辑高（等比缩放：宽对齐 540，高度随屏幕比例伸缩）
const vh0 = Math.round((vp.logicalH || H) * 1000) / 1000;
const ctx = vp.ctx;

// 代码版本角标：真机上一眼确认运行代码版本（wx 端独立计数）
const BUILD_TAG = 'WX-V8';

// WX-V17.2 顶部安全区：
// 根因：HUD 原本从 y=0 起画，真机顶部状态栏（时间/电量）与右上角微信胶囊（···/⊗）
// 直接盖住「功德」与气血条，玩家看不到最上面一行。
// 现把整个顶栏下移到 max(状态栏下沿 + 6, 胶囊下沿 + 6)，高度自适应。
// （定义必须早于任何使用处：drawRadar 在 drawHud 之前调用）
const HUD_TOP = Math.max(vp.safeTop + 6, (vp.capsule ? vp.capsule.bottom : 0) + 6);
// 胶囊左缘：顶栏右侧内容（音效/暂停）必须收在这个 x 以内，否则被胶囊压住
const HUD_RIGHT = vp.capsule ? Math.min(W - 18, vp.capsule.left - 8) : W - 18;

// =========================================================
// 1. 存档与局外功德成长（微信本地存储，结构与 web 版一致便于日后互通）
// =========================================================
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
// 2. 四大历练关卡（青岚山 · 乱葬义庄 · 无尽试炼 · 兰若寺）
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
    spawnWeights: { guard: 0.3, ghost: 0.55 },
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
    spawnWeights: { guard: 0.3, ghost: 0.7 },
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
  const fallback = {
    merit: 0,
    bestScore: 0,
    clearedStages: [],
    selectedStage: 'qinglan',
    talents: { attack: 0, hp: 0, speed: 0, crit: 0 },
    endlessBest: 0,
    runsPlayed: 0,
    noticeSeen: false,
    freeReviveUsed: 0,
  };
  const parsed = wxAdapter.loadStorage(SAVE_KEY, null);
  if (!parsed || typeof parsed !== 'object') return fallback;
  const t = parsed.talents && typeof parsed.talents === 'object' ? parsed.talents : {};
  return {
    endlessBest: Math.max(0, Number(parsed.endlessBest) || 0),
    merit: Math.max(0, Number(parsed.merit) || 0),
    bestScore: Math.max(0, Number(parsed.bestScore) || 0),
    runsPlayed: Math.max(0, Math.floor(Number(parsed.runsPlayed) || 0)),
    noticeSeen: Boolean(parsed.noticeSeen),
    freeReviveUsed: clamp(Number(parsed.freeReviveUsed) || 0, 0, FREE_REVIVE_MAX),
    clearedStages: Array.isArray(parsed.clearedStages) ? parsed.clearedStages : [],
    selectedStage: STAGES.some((s) => s.id === parsed.selectedStage) ? parsed.selectedStage : 'qinglan',
    talents: {
      attack: clamp(Number(t.attack) || 0, 0, 5),
      hp: clamp(Number(t.hp) || 0, 0, 5),
      speed: clamp(Number(t.speed) || 0, 0, 5),
      crit: clamp(Number(t.crit) || 0, 0, 5),
    },
  };
}

let save = loadSave();

function persistSave() {
  // runsPlayed 只用于新手期判定，不落盘（老档兼容）
  const persist = Object.assign({}, save);
  delete persist.runsPlayed;
  wxAdapter.saveStorage(SAVE_KEY, persist);
  wxAdapter.submitWxFriendScore(save.bestScore);
}

function isStageUnlocked(stageIndex) {
  const st = STAGES[stageIndex];
  if (!st.requires) return true;
  return save.clearedStages.includes(st.requires);
}

// P0-2 新手保护（DEC-20261210-001 accepted）：前 3 局放宽 expNeed 曲线并调缓首波妖潮，
// 保证首局至少完成一次「摇签→受签入阵」，避免核心卖点在首局缺席
function isNewbieRun() {
  return (save.runsPlayed || 0) < 3;
}

// 新手护道（WX-V17.9）：前 3 局内死亡可免费复活一次。
// 额度落盘，重启不会刷满；用满后回落到广告复活或直接结算。
function canFreeRevive() {
  return isNewbieRun() && (save.freeReviveUsed || 0) < FREE_REVIVE_MAX;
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
// 3. 国风 PNG 序列帧精灵（wx.createImage）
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
  sprites[key] = { rec: wxAdapter.loadImage(meta.url), frames: meta.frames };
});

function spriteReady(key) {
  const entry = sprites[key];
  return Boolean(entry && entry.rec.ready && entry.rec.img.width > 0);
}

function drawSpriteFrame(key, frameIndex, dx, dy, dw, dh) {
  const entry = sprites[key];
  if (!spriteReady(key)) return false;
  const img = entry.rec.img;
  const fw = img.width / entry.frames;
  const fi = ((frameIndex % entry.frames) + entry.frames) % entry.frames;
  ctx.drawImage(img, fi * fw, 0, fw, img.height, dx, dy, dw, dh);
  return true;
}

// =========================================================
// 4. 真实音频管线（BGM 循环 + WAV 音效池 + WebAudio 提示音兜底）
// =========================================================
let muted = false;

const bgm = wxAdapter.createAudio('assets/audio/bgm_night.mp3', true, 0.32);

const SFX_PATHS = {
  cast: 'assets/audio/sfx_cast.wav',
  thunder: 'assets/audio/sfx_thunder.wav',
  fire: 'assets/audio/sfx_fire.wav',
  levelup: 'assets/audio/sfx_levelup.wav',
  boss: 'assets/audio/sfx_boss.wav',
};
const sfxPools = {};
Object.entries(SFX_PATHS).forEach(([name, src]) => {
  const size = name === 'cast' ? 3 : 2;
  sfxPools[name] = {
    idx: 0,
    nodes: Array.from({ length: size }, () => {
      const a = wxAdapter.createAudio(src, false, name === 'cast' ? 0.26 : 0.46);
      return a;
    }),
  };
});

function playSfx(name, fallbackFreq = 520, fallbackDur = 0.07) {
  if (muted) return;
  const pool = sfxPools[name];
  if (pool) {
    const node = pool.nodes[pool.idx];
    pool.idx = (pool.idx + 1) % pool.nodes.length;
    try {
      node.stop();
      node.play();
      return;
    } catch (_) {}
  }
  wxAdapter.tone(fallbackFreq, fallbackDur);
}

function tone(freq = 500, dur = 0.06, type = 'triangle', vol = 0.04) {
  if (muted) return;
  wxAdapter.tone(freq, dur, type, vol);
}

function syncBgmState() {
  if (muted || state === 'start' || state === 'ended') {
    try { bgm.pause(); } catch (_) {}
    return;
  }
  try {
    bgm.volume = state === 'paused' || state === 'levelup' || state === 'chest' || state === 'revive' ? 0.16 : 0.32;
  } catch (_) {}
  try { bgm.play(); } catch (_) {}
}

// =========================================================
// 5. 核心战斗状态
// =========================================================
let state = 'start'; // 'start' | 'playing' | 'levelup' | 'chest' | 'revive' | 'paused' | 'ended'
// 首启先进合规告知页（适龄提示 + 健康游戏忠告 + 隐私说明），确认后进山门。
// 这一页同时是备案「玩法首张图」的天然素材：游戏名 + 适龄标识 + 忠告全文同屏。
let uiScreen = save.noticeSeen ? 'home' : 'legal'; // 'home' | 'cultivate' | 'rank' | 'legal'
let lastTime = Date.now();
let uiClock = 0; // UI 动画时钟（弹窗态也会推进；elapsed 在弹窗态冻结，不能用于翻牌动画）
let elapsed = 0;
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
let endlessBossClock = 30;
let spawnAccel = 1;
let warnings = [];
let warnPeak = 0;
let sceneryFx = [];

let hasRevived = false;
let levelupRefreshed = false;
let lastRunEarned = 0;
let doubleClaimed = false;

let combo = 0;
let comboTimer = 0;
let lastComboMilestone = 0;
let comboBannerTimer = 0;
let comboBannerText = '';
// 战功阁分享反馈（WX-V18.0）：山门页不画连斩播报（drawHintAndBanner 只在开局后绘制），
// 所以战功阁自己的「已唤起分享」提示要单独存一份，不能借 comboBanner。
let rankNoticeText = '';
let rankNoticeAt = 0;   // 写入时刻（uiClock 秒）
const RANK_NOTICE_DUR = 2.6;
function rankNoticeLive() {
  return rankNoticeText && uiClock - rankNoticeAt < RANK_NOTICE_DUR;
}
let comboBannerY = HUD_TOP + 92 + 56; // WX-V17.5：播报实际绘制 y，供快照/像素探针校对
let hintTimer = 7;
let tubeShakeT = 0;
let pendingDivAt = 0; // 翻牌动画起点（uiClock 秒）
let lvGraceUntil = 0; // WX-V17.1：受牌后至此前不弹下一次翻牌
// WX-V17.5：翻牌硬间隔。
// 根因：lvGraceUntil 只拦弹窗不拦入账，缓冲期内经验全部存着，解禁瞬间直接溢出，
// 表现为刚受牌又翻。实测（.tmp-divsim.js）间隔为 12.4 → 1.9 → 12.6 → 2.0 的冷热交替，
// 最短 1.3s；而把缓冲从 1.1s 加到 2.0s 反而更差（中位 7.9s → 4.9s）。
// 现改为：门槛期内经验「最多填满一条」不外溢，且两次翻牌至少隔 DIV_MIN_GAP 秒。
let lastDivAcceptAt = 0;
const DIV_MIN_GAP = 8;
let nanFixes = 0;
const BUILD_LABEL = 'WX-V18.0';

// 结果页数据（canvas 结算界面用）
let resultView = null;
// 宝匣奖励（canvas 渲染用）
let chestRewards = [];

// 悬浮摇杆：触摸屏浮动摇杆状态（屏幕逻辑坐标）
const joystick = {
  touchId: null,
  originX: 0,
  originY: 0,
  knobX: 0,
  knobY: 0,
  vec: { x: 0, y: 0 },
};
const JOY_R = 62;
const JOY_DEAD = 7;
const JOY_MAX = 52;
const camX = { v: 0 };
const camY = { v: 0 };
const camDir = { x: 0, y: -1 };
let worldDecor = [];
let decorSeedTick = 0;

const player = {
  x: WORLD_W / 2,
  y: WORLD_H / 2 + 60,
  r: 17,
  facing: 1,
  moving: false,
  walkAnim: 0,
  speed: 215,
  damage: 26, // WX-V17：单发伤害 22→26（每发更有分量）
  interval: 0.62, // WX-V17：攻速微降（1.79→1.61 发/秒，弹幕更清爽）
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
  evoThunder: false,
  evoSword: false,
  evoFire: false,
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
// 攻击特效命中火花（十字星，速消；life 是剩余，max 是初始）
let hitFx = [];
let homeEntered = false; // 首页入场动画计时（WX-V15）
let homeEnterT = 0;
let inkFx = []; // 墨点飞溅粒子（WX-V15）
let wisps = Array.from({ length: 46 }, () => ({
  x: rand(0, WORLD_W),
  y: rand(0, WORLD_H),
  r: rand(1.6, 3.6),
  vy: rand(-18, -6),
  phase: rand(0, Math.PI * 2),
}));

// WX-V17：符箓数上限（防止后期满屏）。超出上限的部分转化为伤害成长。
const COUNT_CAP = 12;
function grantCount(n) {
  const room = Math.max(0, COUNT_CAP - player.count);
  const add = Math.min(n, room);
  player.count += add;
  const overflow = n - add;
  if (overflow > 0) player.damage += overflow * 3; // 溢出：每多 1 符筙 +3 伤害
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
  addItems(14, (x, y) => ({
    kind: 'tree',
    x,
    y,
    s: rand(0.82, 1.28),
    sway: rand(0.6, 1.5),
    swayDir: rand(0, Math.PI * 2),
  }));
  addItems(5, (x, y) => ({ kind: 'pagoda', x, y, s: rand(0.8, 1.15) }));
  addItems(7, (x, y) => ({ kind: 'tomb', x, y, s: rand(0.75, 1.15), tilt: rand(-0.09, 0.09) }));
  addItems(10, (x, y) => ({ kind: 'rock', x, y, s: rand(0.6, 1.3), rot: rand(0, Math.PI * 2) }));
  addItems(26, (x, y) => ({ kind: 'grass', x, y, s: rand(0.55, 1.1), lean: rand(-0.5, 0.5) }));
}

function resetCamera() {
  camX.v = clamp(player.x - W / 2, 0, WORLD_W - W);
  camY.v = clamp(player.y - vpH() / 2, 0, WORLD_H - vpH());
}

function resetCameraToCenter() {
  camX.v = (WORLD_W - W) / 2;
  camY.v = (WORLD_H - vpH()) / 2;
}
resetCameraToCenter();
generateDecor(); // 开局先生成一次地形，山门背景与首局共用

// =========================================================
// 5.5 灵签 / 宝匣 / 战斗辅助（与 web 版同逻辑）
// =========================================================
const GRADE_DEFS = {
  中平: { note: '此签平平，安顿心神再战' },
  中吉: { note: '吉星微照，稳中求进' },
  上吉: { note: '吉星高照，法门大进' },
  上上: { note: '天赐良机，此签法门效果翻倍' },
};

let pendingDivination = null; // 当前待受签的签文（= 已选中的那张牌）
let divCards = []; // 三张独立灵牌（WX-V16：三牌各自不同法门/品级）
let divPickIndex = -1; // 三张牌中点选的牌（-1 未选）
let divPickT = -9; // 点选特效起点（uiClock 秒）
let divQueuedPick = -1; // WX-V17：翻牌未完成时预约的点选，翻完自动生效
let acceptQueued = false; // WX-V17：翻牌未完成时预约的「受牌入阵」

function resetDivinationUI() {
  pendingDivination = null;
  divCards = [];
  pendingDivAt = 0;
  tubeShakeT = 0;
  divPickIndex = -1;
  divPickT = -9;
  divQueuedPick = -1;
  acceptQueued = false;
}

// WX-V16：品位抽取（权重下调高品级：上上仅 6%，三牌同时最多一张）
const GRADE_POOL = ['上吉', '中吉', '中平'];
function rollGrade(allowTop) {
  if (allowTop && Math.random() < 0.06) return '上上';
  return GRADE_POOL[Math.floor(Math.random() * GRADE_POOL.length)];
}

// WX-V16：一次摇出三张【互不相同】的灵牌
// 规则：法门不重复、品位互不相同、最多一张「上上」、上上优先给超武觉醒
function rollDivinationCards() {
  const evoPool = EVO_UPGRADES.filter((u) => u.canUnlock());
  const pool = upgrades.filter((u) => !u.evo && (!u.canUnlock || u.canUnlock()));
  const cards = [];
  const rest = pool.slice();
  for (let i = 0; i < 3; i++) {
    if (!rest.length) break;
    const idx = Math.floor(Math.random() * rest.length);
    const u = rest.splice(idx, 1)[0];
    // 品位：上上最多一次，其余三档互不相同
    const used = cards.map((c) => c.grade);
    let grade = rollGrade(!used.includes('上上'));
    let guard = 0;
    while (used.includes(grade) && guard++ < 10) {
      grade = rollGrade(!used.includes('上上'));
    }
    if (used.includes(grade)) {
      const fallback = ['中吉', '上吉', '中平'].find((g) => !used.includes(g));
      grade = fallback || '中吉';
    }
    // 上上签配超武觉醒（若无超武可解锁则仍为普通法门的双倍效果）
    if (grade === '上上' && evoPool.length) {
      const ei = Math.floor(Math.random() * evoPool.length);
      cards.push({ u: evoPool[ei], grade });
    } else {
      cards.push({ u, grade });
    }
  }
  return cards;
}

function shakeTube() {
  if (tubeShakeT > 0 || divCards.length || state !== 'levelup') return;
  tubeShakeT = 0.68;
  tone(300, 0.06, 'sine', 0.04);
  setTimeout(() => {
    divCards = rollDivinationCards(); // WX-V16：三张独立灵牌
    pendingDivination = null; // 尚未选牌
    pendingDivAt = uiClock;
    tubeShakeT = 0;
    const top = divCards.find((c) => c.grade === '上上');
    if (top) {
      tone(920, 0.14, 'sine', 0.05);
      showComboBanner('上上灵签 · 天赐良机！');
    }
  }, 680);
}

function divineHintText() {
  if (divPickIndex >= 0 && pendingDivination) return '已选定法门 · 点下方「受牌入阵」继续';
  if (divCards.length) {
    const flipsDone = clamp((uiClock - pendingDivAt - 0.3) / 0.5, 0, 1);
    return flipsDone >= 1 ? '三张灵牌已翻开 · 任点一张选中' : '灵牌翻开中……';
  }
  if (tubeShakeT > 0) return '灵牌推演……';
  return '灵牌推演中……';
}

// 点选第 idx 张牌（0/1/2）：锁定该牌签文（WX-V16：每张牌内容不同）
function pickCard(idx) {
  if (!divCards.length || state !== 'levelup') return;
  if (idx < 0 || idx > 2) return;
  const flipsDone = clamp((uiClock - pendingDivAt - 0.3) / 0.5, 0, 1);
  if (flipsDone < 1) {
    // WX-V17：翻牌动画未完成时的点击不再丢弃，先“预约”下来，翻完自动生效
    divQueuedPick = idx;
    tone(220, 0.05, 'sine', 0.02);
    return;
  }
  divQueuedPick = -1;
  if (idx === divPickIndex) return;
  divPickIndex = idx;
  pendingDivination = divCards[idx];
  divPickT = uiClock; // 点选特效起点：金环冲+四芒星闪+呼吸金光
  tone(560 + idx * 80, 0.08, 'sine', 0.045);
  tone(1120 + idx * 80, 0.14, 'triangle', 0.02);
}

function acceptPickedCard() {
  if (!divCards.length || state !== 'levelup') return;
  const flipsDone = clamp((uiClock - pendingDivAt - 0.3) / 0.5, 0, 1);
  if (flipsDone < 1) {
    // WX-V17：翻牌未完成时不静默丢弃，记下意图，翻完自动受牌
    acceptQueued = true;
    tone(300, 0.05, 'sine', 0.02);
    return;
  }
  acceptQueued = false;
  if (divPickIndex < 0) {
    // 兼容冒烟测试旧流程：未点牌时默认受中牌
    divPickIndex = 1;
    pendingDivination = divCards[1];
  }
  const d = pendingDivination || divCards[divPickIndex];
  // 摇签补签宽限：点击/渲染竞态或弹窗态被重置（pendingDivAt 回 0）时，
  // 若距弹窗进入不足 2 秒则把动画起点补回到安全值，避免 flipsDone 恒为 1 导致空引用崩溃
  if (uiClock - pendingDivAt < 0.9) pendingDivAt = Math.max(0, uiClock - 0.9);
  showComboBanner(`已受${divPickIndex === 0 ? '左' : divPickIndex === 2 ? '右' : '中'}牌 · ${d.grade}签`);
  pendingDivination = null;
  if (d.u) {
    recordUpgrade(d.u);
    if (d.grade === '上上' && !d.u.evo) {
      d.u.apply();
      d.u.apply();
      showComboBanner('上上灵签 · 法门双倍加持！');
    } else {
      d.u.apply();
      if (d.u.evo) showComboBanner(`${d.u.name} · 超武觉醒！`);
    }
  } else {
    score += d.merit;
    showComboBanner(`功德 +${d.merit}`);
  }
  state = 'playing';
  // WX-V17.1：受牌后缓冲区。
  // 根因：受牌瞬间地上残留的经验宝石被一次吸光，叠满 expNeed 立刻又开一次翻牌，
  // 玩家看到的就是「翻牌没多久又开始翻牌」，完全来不及反应。
  lvGraceUntil = uiClock + 1.1;
  lastDivAcceptAt = uiClock;
  syncBgmState();
  playSfx('cast', 660, 0.1);
}

function openChestModal() {
  const evoPool = EVO_UPGRADES.filter((u) => u.canUnlock());
  const rewards = [];
  if (evoPool.length > 0) {
    const u = evoPool[Math.floor(Math.random() * evoPool.length)];
    rewards.push({ u, grade: '上上' });
  } else {
    const grades = ['上吉', '上吉'];
    for (let i = 0; i < 2; i++) {
      const pool = upgrades.filter((u) => !u.evo);
      const u = pool[Math.floor(Math.random() * pool.length)];
      rewards.push({ u, grade: grades[i] });
    }
  }
  score += 100;
  chestRewards = rewards;
  state = 'chest';
  syncBgmState();
  playSfx('levelup', 560, 0.12);
}

function closeChest() {
  if (state !== 'chest') return;
  chestRewards.forEach((r) => {
    if (!r.u.evo) recordUpgrade(r.u);
    r.u.apply();
  });
  chestRewards = [];
  state = 'playing';
  syncBgmState();
  playSfx('cast', 660, 0.08);
}

function gainExp(n) {
  exp += n;
  // WX-V17.5：下次翻牌的门槛 = max(受牌缓冲结束, 距上次受牌 DIV_MIN_GAP 秒)。
  // 门槛期内经验不丢，但最多填满下一条——绝不超存。
  // 关键：先前的 `if (uiClock < lvGraceUntil) return;` 只是不弹窗，经验却全部存着，
  // 解禁那一刻 exp 远超 expNeed，只减一次就翻，剩下抵消半条 → 连续两三次翻牌。
  const gate = Math.max(lvGraceUntil, lastDivAcceptAt + DIV_MIN_GAP);
  if (uiClock < gate) {
    if (exp > expNeed) exp = expNeed;
    return;
  }
  if (exp >= expNeed) {
    exp -= expNeed;
    level += 1;
    // 新手期放缓曲线（1.12 vs 1.32）：前 3 局升级频率提升约 40%
    if (isNewbieRun()) expNeed = Math.max(4, Math.round(expNeed * 1.12));
    else expNeed = Math.round(expNeed * 1.42);
    // WX-V17.1：溢出结转封顶。
    // 根因：受牌后灵石被一次吸光时 exp 可能远超 expNeed（如 405/9），
    // 只减一次后还剩 396，下一颗灵石就又弹翻牌，表现为「翻牌没多久又开始翻牌」。
    // 现只结转半条进度，保证至少再攒半条才翻下一张。
    exp = Math.min(Math.max(0, exp), Math.floor(expNeed * 0.5));
    spawnAccel += 0.04;
    state = 'levelup';
    levelupRefreshed = false;
    resetDivinationUI();
    shakeTube();
    syncBgmState();
    playSfx('levelup', 620, 0.1);
  }
}

function spawnGem(x, y, value, gold = false) {
  if (gems.length >= 90) return;
  gems.push({ x, y, xp: value, gold, magnetized: false, speed: 120, phase: Math.random() * Math.PI * 2 });
}

function spawnPickup(kind, x, y) {
  pickups.push({ kind, x, y, phase: Math.random() * Math.PI * 2 });
}

function applyPickup(p) {
  if (p.kind === 'heal') {
    const before = player.hp;
    player.hp = Math.min(player.maxHp, player.hp + player.maxHp * 0.3);
    addFloatText(player.x, player.y - 34, `回春 +${Math.round(player.hp - before)}`, '#8ef5b5', 17, 0.9);
    showComboBanner('九转还丹 · 气血回春');
    playSfx('cast', 620, 0.09);
  } else if (p.kind === 'magnet') {
    gems.forEach((g) => { g.magnetized = true; });
    showComboBanner('摄灵诀 · 灵珠尽收');
    playSfx('cast', 520, 0.09);
  } else if (p.kind === 'nuke') {
    enemies.slice().forEach((e) => {
      e.hp -= e.kind === 'boss' ? 180 : 9999;
      e.hit = 0.2;
      addFloatText(e.x, e.y - 14, e.kind === 'boss' ? '180' : '9999', '#ffd479', 16, 0.6);
    });
    shake = 12;
    showComboBanner('天罡敕令 · 群邪辟易');
    playSfx('boss', 180, 0.2);
  } else if (p.kind === 'chest') {
    openChestModal();
  }
}

function finishGame(win) {
  const runScore = score;
  const stageBonus = win ? 300 : 0;
  const totalEarned = runScore + stageBonus;
  save.merit += totalEarned;
  save.bestScore = Math.max(save.bestScore || 0, runScore);
  if (isEndlessRun()) {
    save.endlessBest = Math.max(save.endlessBest || 0, endlessWave + 1);
  }
  save.runsPlayed = (save.runsPlayed || 0) + 1;
  let unlockMsg = '';
  let unlockedNext = null;
  if (win && !isEndlessRun()) {
    if (!save.clearedStages.includes(activeStage.id)) save.clearedStages.push(activeStage.id);
    const idx = STAGES.findIndex((s) => s.id === activeStage.id);
    const next = STAGES[idx + 1];
    if (next && isStageUnlocked(idx + 1)) {
      unlockMsg = `已解锁新关卡：${next.name}`;
      unlockedNext = next;
      // WX-V17.3：通关后自动选中下一关。
      // 旧版从不改 selectedStage，玩家打完第一阵点「再入此阵」或回山门再拔剑，
      // 进的还是青岚山 → 体验上就是「通关了却从第一阵重开」。
      save.selectedStage = next.id;
    }
  }
  persistSave();
  lastRunEarned = totalEarned;
  doubleClaimed = false;
  const seal = win ? '镇' : '陨';
  const title = win
    ? (isEndlessRun() ? '无尽凯旋' : '妖王授首')
    : (isEndlessRun() ? '无尽陨落' : '道体垂危');
  const baseText = win
    ? (isEndlessRun()
      ? `道长在无尽试炼中坚守 ${endlessWave + 1} 波妖潮，玄门威名远播！`
      : `${activeStage.bossName} 已被镇压，青岚山间妖气为之一清。`)
    : (isEndlessRun()
      ? `道长在无尽试炼中坚守至第 ${endlessWave + 1} 波，功行圆满亦可再来。`
      : `虽败于${activeStage.bossName}之手，然道心不灭，来日再战。`);
  resultView = { win, seal, title, text: unlockMsg ? `${baseText}\n${unlockMsg}` : baseText, totalEarned, timeText: formatTime(elapsed), nextName: unlockedNext ? unlockedNext.name : '' };
  lastRunUpgrades = newUpgradeNames();
  releaseJoystick();
  state = 'ended';
  syncBgmState();
  tone(win ? 880 : 240, 0.2, win ? 'sine' : 'sawtooth', 0.05);
}

function handleKill(e) {
  combo += 1;
  comboTimer = 2.6;
  comboPeak = Math.max(comboPeak, combo);
  const isBoss = e.kind === 'boss';
  const milestone = combo >= 100 ? 100 : combo >= 50 ? 50 : combo >= 25 ? 25 : combo >= 10 ? 10 : 0;
  if (milestone > lastComboMilestone) {
    lastComboMilestone = milestone;
    showComboBanner(`${milestone} 连斩 · 妖邪辟易！`);
    wxAdapter.vibrate();
  }
  score += isBoss ? (isEndlessRun() ? 200 : 150) : e.elite ? 40 : 6;
  burst(e.x, e.y, isBoss ? '#ff9b7a' : e.elite ? '#ffd479' : '#e89d6b', isBoss ? 26 : 12);
  if (isBoss) {
    shake = 14;
    playSfx('boss', 150, 0.2);
    showComboBanner(`${activeStage.bossName} 已伏诛！`);
    if (isEndlessRun()) {
      endlessBossClock = 30;
      spawnGem(e.x, e.y, 6, true);
      spawnGem(e.x + 18, e.y + 6, 6, true);
      spawnPickup('chest', e.x - 22, e.y);
    } else {
      finishGame(true);
    }
    return;
  }
  const goldChance = e.elite ? 0.5 : 0.16;
  if (Math.random() < goldChance) spawnGem(e.x + rand(-14, 14), e.y + rand(-10, 14), 3, true);
  spawnGem(e.x + rand(-8, 8), e.y + rand(-6, 10), 1);
  if (e.elite) {
    spawnGem(e.x, e.y, 5, true);
    spawnGem(e.x + 12, e.y, 5, true);
    spawnPickup('chest', e.x, e.y);
    showComboBanner('精英妖将授首 · 天降宝匣');
  }
  const drop = Math.random();
  if (drop < 0.022) spawnPickup('heal', e.x, e.y);
  else if (drop < 0.038) spawnPickup('magnet', e.x, e.y);
  else if (drop < 0.048) spawnPickup('nuke', e.x, e.y);
}

function shoot() {
  const targets = enemies
    .filter((e) => Math.hypot(e.x - player.x, e.y - player.y) < 470)
    .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y));
  if (targets.length === 0) return;
  for (let i = 0; i < player.count; i++) {
    const target = targets[i % targets.length];
    const ang = Math.atan2(target.y - player.y, target.x - player.x) + rand(-0.05, 0.05);
    addShot(ang);
  }
  playSfx('cast', 660, 0.05);
}

function damagePlayer(amt) {
  if (player.invuln > 0 || state !== 'playing') return;
  player.hp -= amt;
  player.invuln = 0.55; // WX-V17：受击无敌 0.45→0.55（被围时多撑一会）
  shake = 6;
  burst(player.x, player.y, '#ff8a72', 12);
  if (player.hp <= 0) {
    player.hp = 0;
    // 免费复活优先于广告：新手期不逼玩家看视频换一条命
    if (!hasRevived && (canFreeRevive() || adReady('revive'))) {
      state = 'revive';
      syncBgmState();
      tone(240, 0.25, 'sawtooth', 0.05);
    } else {
      finishGame(false);
    }
  } else {
    tone(180, 0.08, 'sawtooth', 0.05);
  }
}

function addFloatText(x, y, text, color = '#f3ebd8', size = 14, life = 0.7) {
  if (floatTexts.length >= 42) return;
  floatTexts.push({ x, y, text, color, size, life, max: life });
}

function showComboBanner(text) {
  comboBannerText = text;
  comboBannerTimer = 1.9;
}

// —— 基础技能升级（抽签/宝匣所得）：多发 / 暴击 / 攻速等基础属性进化 ——
let pendingUpgradeStack = []; // 本局已获基础法门（抽签/宝匣），结算时转为 lastRunUpgrades
let lastRunUpgrades = []; // 上一局基础法门（主页八卦炉显示）

function recordUpgrade(u) {
  const st = pendingUpgradeStack.find((s) => s.u === u);
  if (st) st.n += 1;
  else pendingUpgradeStack.push({ u, n: 1 });
}

function newUpgradeNames() {
  const seen = new Set();
  for (const f of lastRunUpgrades) seen.add(f);
  const names = [];
  for (const st of pendingUpgradeStack) {
    const label = st.n > 1 ? `${st.u.name}×${st.n}` : st.u.name;
    if (!seen.has(label)) {
      seen.add(label);
      names.push(label);
    }
  }
  return names;
}

function basePart() {
  const b = [];
  if (player.count > 1) b.push(`雷符×${player.count}`);
  if (player.crit > 0.09) b.push(`暴击 ${Math.round(player.crit * 100)}%`);
  if (player.interval < 0.42) b.push(`施法 ${player.interval.toFixed(2)}s`);
  if (player.damage > 20) b.push(`符伤 ${player.damage}`);
  return b.length ? b.join(' · ') : '基础法门';
}

function addShot(ang) {
  const isCrit = Math.random() < player.crit;
  shots.push({
    x: player.x + Math.cos(ang) * 18,
    y: player.y + Math.sin(ang) * 18,
    vx: Math.cos(ang) * 475,
    vy: Math.sin(ang) * 475,
    r: 8,
    life: 1.6,
    damage: isCrit ? Math.round(player.damage * 1.85) : player.damage,
    crit: isCrit,
  });
}

function knockbackEnemy(e, fromX, fromY, force) {
  if (e.kind === 'boss') return;
  const scale = e.elite ? 0.32 : 1;
  const dx = e.x - fromX;
  const dy = e.y - fromY;
  const len = Math.hypot(dx, dy) || 1;
  e.x += (dx / len) * force * scale;
  e.y += (dy / len) * force * scale;
  e.x = clamp(e.x, 20, WORLD_W - 20);
  e.y = clamp(e.y, 110, WORLD_H - 26);
}

function spawnEnemy(kind, elite = false) {
  if (kind !== 'boss' && enemies.length >= 70) return;
  const side = Math.floor(Math.random() * 4);
  let ex = 0;
  let ey = 0;
  if (side === 0) { ex = camX.v + rand(-60, W + 60); ey = camY.v - rand(40, 140); }
  else if (side === 1) { ex = camX.v + W + rand(40, 140); ey = camY.v + rand(-60, vpH() + 60); }
  else if (side === 2) { ex = camX.v + rand(-60, W + 60); ey = camY.v + vpH() + rand(40, 140); }
  else { ex = camX.v - rand(40, 140); ey = camY.v + rand(-60, vpH() + 60); }
  ex = clamp(ex, 20, WORLD_W - 20);
  ey = clamp(ey, 110, WORLD_H - 26);

  if (kind === 'boss') {
    const ang = Math.atan2(player.y - ey, player.x - ex);
    const bx = clamp(player.x - Math.cos(ang) * 340, 60, WORLD_W - 60);
    const by = clamp(player.y - Math.sin(ang) * 340, 130, WORLD_H - 40);
    enemies.push({
      kind: 'boss',
      spriteKey: activeStage.bossSprite,
      x: bx,
      y: by,
      r: 38,
      hp: 2600 * activeStage.difficulty,
      maxHp: 2600 * activeStage.difficulty,
      speed: 52,
      hit: 0,
      animOffset: rand(0, 2),
      elite: false,
      skillTimer: 2.2,
      chargeTimer: 0,
    });
    shake = 12;
    playSfx('boss', 150, 0.25);
    showComboBanner(`${activeStage.bossName} 现身！`);
    return;
  }

  const scale = (1 + elapsed / 75) * activeStage.difficulty;
  const defs = {
    zombie: { hp: 42, speed: 62, r: 15, spriteKey: 'zombie' },
    ghost: { hp: 28, speed: 95, r: 13, spriteKey: 'ghost' },
    guard: { hp: 68, speed: 55, r: 18, spriteKey: 'guard' },
  };
  const def = defs[kind] || defs.zombie;
  const hp = Math.round(def.hp * scale * (elite ? 5.2 : 1));
  enemies.push({
    kind,
    spriteKey: def.spriteKey,
    x: ex,
    y: ey,
    r: elite ? def.r * 1.35 : def.r,
    hp,
    maxHp: hp,
    speed: def.speed * (elite ? 0.85 : rand(0.92, 1.12)),
    hit: 0,
    animOffset: rand(0, 2),
    elite,
  });
}

function burst(x, y, color = '#e89d6b', n = 10) {
  for (let i = 0; i < n; i++) {
    if (particles.length >= 150) return;
    const a = Math.random() * Math.PI * 2;
    const spd = rand(40, 190);
    particles.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, life: rand(0.25, 0.6), color, size: rand(1.6, 3.6) });
  }
}

function buyTalent(id) {
  const def = TALENT_DEFS.find((t) => t.id === id);
  if (!def) return;
  const lv = save.talents[id] || 0;
  if (lv >= def.maxLv) return;
  const cost = def.costs[lv];
  if (save.merit < cost) {
    tone(220, 0.08, 'sawtooth', 0.03);
    return;
  }
  save.merit -= cost;
  save.talents[id] = lv + 1;
  persistSave();
  tone(760, 0.08, 'sine', 0.045);
}

// 攻击特效：弹道施法粒子（尾焰，暴击金色，短命衰减）
function shotTrailBurst(x, y, crit) {
  if (particles.length >= 140) return;
  const a = Math.random() * Math.PI * 2;
  const spd = rand(8, 34);
  particles.push({
    x: x + rand(-2, 2),
    y: y + rand(-2, 2),
    vx: Math.cos(a) * spd,
    vy: Math.sin(a) * spd - 12,
    life: rand(0.14, 0.26),
    color: crit ? '#ffe48f' : rand(0, 1) < 0.6 ? '#ff9d5c' : '#ffd27a',
    size: rand(1.4, 2.8),
  });
}

// 攻击特效：命中火花（十字星，暴击更大更金）
function hitSpark(x, y, crit) {
  if (hitFx.length >= 46) return;
  hitFx.push({ x, y, life: crit ? 0.24 : 0.16, max: crit ? 0.24 : 0.16, crit: Boolean(crit) });
  // 墨点飞溅：命中处迸出墨珠，带重力与拖尾（WX-V15 水墨手感）
  if (inkFx.length < 40) {
    const n = crit ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (crit ? 120 : 80) * (0.5 + Math.random());
      inkFx.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        r: (crit ? 3.4 : 2.4) * (0.6 + Math.random() * 0.8),
        life: 0.34 + Math.random() * 0.16,
        max: 0.5,
      });
    }
  }
}

let comboPeak = 0;



// =========================================================
// 6. 主更新（与 web 版 update 逻辑一致：大世界 + 技能 + Boss 妖术）
// =========================================================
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
  }

  // 悬浮摇杆移动（模拟量 <= 1，轻推减速）
  let mx = 0;
  let my = 0;
  if (joystick.touchId !== null) {
    mx += joystick.vec.x;
    my += joystick.vec.y;
  }

  player.moving = false;
  if (mx !== 0 || my !== 0) {
    const len = Math.hypot(mx, my);
    if (len > 0.0001) {
      const mag = Math.min(len, 1);
      const dx = (mx / len) * mag * player.speed * dt;
      const dy = (my / len) * mag * player.speed * dt;
      player.x += dx;
      player.y += dy;
      if (Math.abs(mx) > 0.05) player.facing = mx > 0 ? 1 : -1;
      player.moving = true;
      hasMoved = true;
    }
  }

  // NaN 防火墙：坐标被污染时自愈复位并计数
  if (!Number.isFinite(player.x)) { player.x = WORLD_W / 2; nanFixes += 1; }
  if (!Number.isFinite(player.y)) { player.y = WORLD_H / 2; nanFixes += 1; }
  if (!Number.isFinite(camX.v)) { camX.v = clamp(player.x - W / 2, 0, WORLD_W - W); nanFixes += 1; }
  if (!Number.isFinite(camY.v)) { camY.v = clamp(player.y - vpH() / 2, 0, WORLD_H - vpH()); nanFixes += 1; }
  if (!Number.isFinite(joystick.vec.x)) { joystick.vec = { x: 0, y: 0 }; nanFixes += 1; }
  if (!Number.isFinite(joystick.vec.y)) { joystick.vec = { x: 0, y: 0 }; nanFixes += 1; }

  if (player.moving) {
    player.walkAnim += dt * 8.5;
    camDir.x = player.x - camX.v - W / 2;
    camDir.y = player.y - camY.v - vpH() / 2;
    const camLen = Math.hypot(camDir.x, camDir.y) || 1;
    camDir.x /= camLen;
    camDir.y /= camLen;
  }

  if (hasMoved && elapsed > 3) {
    hintTimer = Math.min(hintTimer, 1.4);
  }
  if (hintTimer > 0) hintTimer = Math.max(0, hintTimer - dt);

  player.x = clamp(player.x, 30, WORLD_W - 30);
  player.y = clamp(player.y, 120, WORLD_H - 36);

  // 镜头平滑跟随玩家
  camX.v += clamp(player.x - W / 2 - camX.v, -340 * dt, 340 * dt);
  camY.v += clamp(player.y - vpH() / 2 - camY.v, -340 * dt, 340 * dt);
  camX.v = clamp(camX.v, 0, WORLD_W - W);
  camY.v = clamp(camY.v, 0, WORLD_H - vpH());

  // 刷怪逻辑（按关卡难度与波次权重）
  spawnClock -= dt;
  if (spawnClock <= 0) {
    const baseRate = Math.max(0.28, (1.05 - elapsed * 0.008) / Math.sqrt(activeStage.difficulty));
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

  // 环绕飞剑 / 超武·太乙诛仙剑阵（双环金剑）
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

  // 子弹更新与命中（分层伤害飘字 + 轻微击退）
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
        burst(s.x, s.y, s.crit ? '#fff0a8' : '#e89d6b', s.crit ? 8 : 3);
        knockbackEnemy(e, s.x - s.vx * 0.05, s.y - s.vy * 0.05, s.crit ? 14 : 7);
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

  // Boss 弹幕更新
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
            const a = ang + (i - 2) * 0.34;
            enemyShots.push({ x: e.x, y: e.y, vx: Math.cos(a) * 185, vy: Math.sin(a) * 185, r: 8, damage: 12, color: '#c78cff', life: 2.8 });
          }
          warnings.push({ x: player.x, y: player.y, r: 74, timer: 1.0, max: 1.0, damage: 16, color: '#b06bff', kind: 'curse' });
        } else {
          for (let i = 0; i < 7; i++) {
            const a = ang + (i - 3) * 0.34;
            enemyShots.push({ x: e.x, y: e.y, vx: Math.cos(a) * 185, vy: Math.sin(a) * 185, r: 8, damage: 12, color: '#7ef5c6', life: 2.8 });
          }
          for (let i = 0; i < 3; i++) {
            warnings.push({ x: clamp(player.x + rand(-120, 120), 60, WORLD_W - 60), y: clamp(player.y + rand(-110, 110), 110, WORLD_H - 60), r: 58, timer: 1.05, max: 1.05, damage: 14, color: '#ff7d4d', kind: 'lantern' });
          }
        }
      }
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

  // 特殊玄门灵物拾取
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
  // 墨点飞溅：重力下落 + 阻尼
  inkFx.forEach((p) => {
    p.life -= dt;
    p.vy += 460 * dt;
    p.vx *= 0.94;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  });
  inkFx = inkFx.filter((p) => p.life > 0);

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
}

// 微信版 HUD 为每帧立即绘制，此占位保持与 web 版调用点一致
function updateHudTick() {}


// =========================================================
// 7. 世界层渲染（镜头坐标系；真机降级：无 ctx.filter，阴影可关）
// =========================================================
// 低端机自适应：平均帧耗时偏高时关闭 shadowBlur（微信 2d canvas 上最贵的状态切换）
let USE_SHADOW = true;
let perfAcc = 0;
let perfN = 0;
let perfClock = 0;
function setShadow(color, blur) {
  if (!USE_SHADOW) return;
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
}

function drawScenery(p) {
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.kind === 'mountain') {
    ctx.globalAlpha = clamp(p.life / 6, 0, 0.3);
    ctx.fillStyle = '#9fd8c0';
    ctx.beginPath();
    ctx.ellipse(0, 0, 26, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.kind === 'graveyard') {
    ctx.globalAlpha = clamp(p.life / 6, 0, 0.6);
    ctx.rotate(elapsed * 2.2 + p.phase);
    ctx.fillStyle = '#e8e2d4';
    ctx.fillRect(-p.r * 0.7, -p.r * 0.5, p.r * 1.4, p.r);
  } else {
    ctx.globalAlpha = clamp(p.life / 5, 0, 0.75);
    setShadow('#ff8a5c', 8);
    ctx.fillStyle = '#ffb27a';
    ctx.beginPath();
    ctx.arc(0, 0, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWarnings() {
  warnings.forEach((w) => {
    const urgency = 1 - w.timer / w.max;
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.globalAlpha = 0.4 + urgency * 0.5;
    ctx.strokeStyle = w.color;
    ctx.lineWidth = 2.4;
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([9, 7]);
      ctx.lineDashOffset = -elapsed * 26;
    }
    ctx.beginPath();
    ctx.arc(0, 0, w.r, 0, Math.PI * 2);
    ctx.stroke();
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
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

// 背景渐变按关卡缓存（避免每帧 createRadialGradient 分配）
let bgGradCache = { id: '', grad: null };
function getBgGrad(theme) {
  if (bgGradCache.id !== activeStage.id || !bgGradCache.grad) {
    const grad = ctx.createRadialGradient(WORLD_W / 2, WORLD_H / 2, 40, WORLD_W / 2, WORLD_H / 2, 1250);
    grad.addColorStop(0, theme.bgInner);
    grad.addColorStop(1, theme.bgOuter);
    bgGradCache = { id: activeStage.id, grad };
  }
  return bgGradCache.grad;
}

function drawBackground() {
  const theme = activeStage.theme;
  ctx.fillStyle = getBgGrad(theme);
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  // 古石板菱形暗纹（按镜头可见范围裁剪）
  ctx.strokeStyle = theme.grid;
  ctx.lineWidth = 1;
  const iMin = Math.floor((camX.v - WORLD_H) / 72) * 72;
  const iMax = camX.v + W + WORLD_H;
  for (let i = iMin; i < iMax; i += 72) {
    if (i + WORLD_H < camX.v - 40 || i > camX.v + W + 40) continue;
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + WORLD_H, WORLD_H);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, WORLD_H);
    ctx.lineTo(i + WORLD_H, 0);
    ctx.stroke();
  }

  drawWorldCenterLandmark();

  // 每局随机地形（视口裁剪）
  const vx0 = camX.v - 170;
  const vx1 = camX.v + W + 170;
  const vy0 = camY.v - 170;
  const vy1 = camY.v + vpH() + 170;
  worldDecor.forEach((d) => {
    if (d.x < vx0 || d.x > vx1 || d.y < vy0 || d.y > vy1) return;
    if (d.kind === 'tree') drawTree(d);
    else if (d.kind === 'pagoda') drawPagoda(d);
    else if (d.kind === 'tomb') drawTomb(d);
    else if (d.kind === 'rock') drawRock(d);
    else if (d.kind === 'grass') drawGrass(d);
  });

  // 关卡专属水墨场景元素
  sceneryFx.forEach(drawScenery);

  // 关卡专属氛围鬼火/灵气粒子（视口裁剪）
  wisps.forEach((w) => {
    if (w.x < vx0 || w.x > vx1 || w.y < vy0 || w.y > vy1) return;
    ctx.save();
    ctx.globalAlpha = 0.28 + Math.sin(elapsed * 2 + w.phase) * 0.14;
    ctx.fillStyle = theme.wisp;
    ctx.beginPath();
    ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // 地面体积雾（WX-V15）：三层横向雾带，随时间缓慢漂移，制造纵深
  ctx.save();
  for (let b = 0; b < 3; b++) {
    const fy = camY.v + vpH() * (0.62 + b * 0.13) + Math.sin(elapsed * 0.35 + b) * 14;
    if (fy < vy0 || fy > vy1) continue;
    const drift = (elapsed * (11 + b * 7)) % 320;
    ctx.globalAlpha = 0.045 + b * 0.012;
    ctx.fillStyle = b === 2 ? '#9fc6b4' : '#cfe6d8';
    for (let i = -2; i < 5; i++) {
      const fx = camX.v - 160 + i * 320 - drift + (b % 2 ? 160 : 0);
      ctx.beginPath();
      ctx.ellipse(fx, fy, 170, 26 + b * 9, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// 右上角雷达小地图：地形/妖邪/宝物/玩家
function drawRadar() {
  const RW = 124;
  const RH = 166;
  const RX = W - RW - 14;
  // WX-V17.2：雷达下移到 HUD 下方（避开安全区/胶囊与加高后的顶栏）
  const RY = HUD_TOP + 100;
  const sx = RW / WORLD_W;
  const sy = RH / WORLD_H;
  ctx.save();
  vp.resetTransform(ctx);
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = 'rgba(10, 20, 24, 0.72)';
  ctx.strokeStyle = 'rgba(235, 200, 120, 0.5)';
  ctx.lineWidth = 1.5;
  rr(RX, RY, RW, RH, 10);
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
    const onScreen = e.x > camX.v - 60 && e.x < camX.v + W + 60 && e.y > camY.v - 60 && e.y < camY.v + vpH() + 60;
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
    ctx.font = player.evoFire ? '34px serif' : '30px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = player.evoFire ? 'rgba(255, 198, 122, 0.7)' : 'rgba(245, 220, 155, 0.55)';
    ctx.fillText(player.evoFire ? '焚' : '☯', 0, 2);
    ctx.restore();
  }

  // 环绕飞剑 / 超武·太乙诛仙剑阵（内外双环；wx 无 ctx.filter，外环用金描边区分）
  if (player.blade > 0) {
    const spinSpd = player.evoSword ? 5.2 : 3.6;
    for (let i = 0; i < player.blade; i++) {
      const ang = elapsed * spinSpd + (i * Math.PI * 2) / player.blade;
      const bx = player.x + Math.cos(ang) * 66;
      const by = player.y + Math.sin(ang) * 66;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(ang + Math.PI / 2);
      setShadow(player.evoSword ? '#ffe48f' : '#9ef0d2', player.evoSword ? 16 : 12);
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
        setShadow('#ffb85c', 14);
        if (drawSpriteFrame('sword', 0, -14, -28, 28, 56)) {
          ctx.strokeStyle = 'rgba(255, 184, 92, 0.55)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 26, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  // 落地光：脚下椭圆暗影 + 暖青光环（增强体积感）
  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 26, 22, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.32;
  ctx.strokeStyle = 'rgba(126, 224, 190, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(0, 26, 26, 10, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 0.16 + 0.05 * Math.sin(elapsed * 3);
  ctx.fillStyle = '#6ee0c0';
  ctx.beginPath();
  ctx.ellipse(0, 26, 20, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 青岚道长本体（4 帧行走序列帧）
  ctx.save();
  const bob = player.moving ? 0 : Math.sin(elapsed * 5) * 1.8;
  ctx.translate(player.x, player.y + bob);
  if (player.invuln > 0) {
    // 无敌期间呼吸式半透明（原隐/现硬闪被误认为渲染抖动）
    const breath = 0.55 + 0.35 * (0.5 + 0.5 * Math.sin(elapsed * 9));
    ctx.globalAlpha = player.invuln > 1 ? 1 : breath;
  }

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
  gems.forEach((g) => {
    const pulse = 1 + Math.sin(elapsed * 7 + g.phase) * 0.16;
    ctx.save();
    ctx.translate(g.x, g.y);
    setShadow(g.gold ? '#ffe48f' : '#6ef2cc', g.gold ? 12 : 9);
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
    setShadow(st.ring, 14);
    ctx.fillStyle = st.bg;
    ctx.strokeStyle = st.ring;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, p.kind === 'chest' ? 16 : 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff9e6';
    ctx.font = 'bold 13px serif';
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

    if (e.elite) {
      ctx.save();
      ctx.strokeStyle = 'rgba(235, 86, 62, 0.85)';
      ctx.lineWidth = 2.5;
      setShadow('#ff5a3c', 12);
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

    if (!drawSpriteFrame(e.spriteKey || e.kind, frame, -size / 2, -size / 2, size, size)) {
      ctx.fillStyle = e.kind === 'boss' ? '#4a1b1b' : '#4a645a';
      ctx.beginPath();
      ctx.arc(0, 0, e.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = e.kind === 'boss' ? '#c94a34' : '#8fb8a8';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // 受击白闪（wx 无 ctx.filter 的替代方案）
    if (e.hit > 0) {
      ctx.globalAlpha = Math.min(0.5, e.hit * 2.4);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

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

// 悬浮摇杆：屏幕空间绘制
function drawJoystick() {
  if (joystick.touchId === null) return;
  ctx.save();
  const push = Math.hypot(joystick.vec.x, joystick.vec.y);
  const baseAlpha = 0.55 - push * 0.35;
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
  ctx.strokeStyle = 'rgba(243, 234, 214, 0.5)';
  ctx.lineWidth = 2;
  [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(([ax, ay]) => {
    ctx.beginPath();
    ctx.moveTo(joystick.originX + ax * (JOY_R - 12), joystick.originY + ay * (JOY_R - 12));
    ctx.lineTo(joystick.originX + ax * (JOY_R - 5), joystick.originY + ay * (JOY_R - 5));
    ctx.stroke();
  });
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


// =========================================================
// 7.4 底部技能栏 / 增益栏（WX-V17.2）
// 布局：屏幕底部一条窄栏（不遮顶部），上层为增益（带倒计时环），下层为已修法门。
// 宽度不够时横向压缩间距而不缩小字号，保证真机（540 逻辑宽）可读。
// =========================================================
const SKILL_SLOT = 40; // 单个法门格边长
const SKILL_GAP = 6;

function drawBottomBars() {
  const vH = vpH();
  const skills = skillBarData();
  const buffs = buffBarData();
  if (!skills.length && !buffs.length) return;

  const baseY = vH - 8;
  ctx.save();
  // 底部底板：不透明深色圆角面板，保证文字/图标在亮场景（雪地/火场）上也可读。
  // 原先只用渐层，真机高亮场景下技能字会发锤。
  const panelH = (skills.length ? SKILL_SLOT + 24 : 0) + (buffs.length ? 38 : 0) + 8;
  const panelY = baseY - panelH;
  ctx.fillStyle = 'rgba(8, 17, 21, 0.9)';
  ctx.beginPath();
  const pr = 16;
  ctx.moveTo(0, baseY);
  ctx.lineTo(0, panelY + pr);
  ctx.arcTo(0, panelY, pr, panelY, pr);
  ctx.lineTo(W - pr, panelY);
  ctx.arcTo(W, panelY, W, panelY + pr, pr);
  ctx.lineTo(W, baseY);
  ctx.closePath();
  ctx.fill();
  // 顶部细金线，与顶栏形成「上下收边」的整体感
  ctx.strokeStyle = 'rgba(235, 200, 120, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, panelY + 0.5);
  ctx.lineTo(W, panelY + 0.5);
  ctx.stroke();

  // ---- 法门行（最底一行为主）----
  if (skills.length) {
    const shown = skills.slice(0, 9);
    const total = shown.length * SKILL_SLOT + (shown.length - 1) * SKILL_GAP;
    let sx = (W - total) / 2;
    const rowY = baseY - SKILL_SLOT - 12;
    shown.forEach((c) => {
      ctx.fillStyle = c.evo ? 'rgba(201, 74, 52, 0.9)' : 'rgba(13, 26, 32, 0.92)';
      rr(sx, rowY, SKILL_SLOT, SKILL_SLOT, 9);
      ctx.fill();
      ctx.strokeStyle = c.evo ? '#ffd479' : 'rgba(235, 200, 120, 0.5)';
      ctx.lineWidth = c.evo ? 2 : 1.2;
      ctx.stroke();
      if (c.evo) {
        // 超武：外发光 + 金色角标
        setShadow('rgba(255, 201, 84, 0.85)', 8);
        rr(sx, rowY, SKILL_SLOT, SKILL_SLOT, 9);
        ctx.stroke();
        setShadow('rgba(0,0,0,0)', 0);
      }
      ctx.fillStyle = c.evo ? '#fff2cf' : '#f3ead6';
      ctx.font = 'bold 19px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.g, sx + SKILL_SLOT / 2, rowY + SKILL_SLOT / 2 + 1);
      // 等级角标（右下）；超武不标等级
      if (!c.evo && c.lv > 1) {
        ctx.fillStyle = 'rgba(6, 14, 18, 0.92)';
        rr(sx + SKILL_SLOT - 15, rowY + SKILL_SLOT - 15, 15, 15, 4);
        ctx.fill();
        ctx.fillStyle = '#ffd479';
        ctx.font = 'bold 11px serif';
        ctx.fillText(`${c.lv}`, sx + SKILL_SLOT - 7.5, rowY + SKILL_SLOT - 7);
      }
      sx += SKILL_SLOT + SKILL_GAP;
    });
  }

  // ---- 增益行（法门行上方）----
  if (buffs.length) {
    const bSize = 26;
    const bGap = 8;
    const total = buffs.length * bSize + (buffs.length - 1) * bGap;
    let bx = (W - total) / 2;
    const by = baseY - SKILL_SLOT - 12 - bSize - 10;
    buffs.forEach((b) => {
      const cx = bx + bSize / 2;
      const cy = by + bSize / 2;
      ctx.fillStyle = 'rgba(8, 18, 22, 0.92)';
      ctx.beginPath();
      ctx.arc(cx, cy, bSize / 2, 0, Math.PI * 2);
      ctx.fill();
      // 倒计时环
      if (b.t > 0 && b.max > 0) {
        const pct = clamp(b.t / b.max, 0, 1);
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, bSize / 2 - 1.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
        ctx.stroke();
      } else {
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, bSize / 2 - 1.2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = b.color;
      ctx.font = 'bold 13px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.g, cx, cy + 1);
      bx += bSize + bGap;
    });
  }
  ctx.restore();
}

// =========================================================
// 7.5 主渲染管线 + 结界红边 + 激励视频包装
// =========================================================
function drawEdgeBorder() {
  const vpHv = vpH();
  const edgeL = -camX.v;
  const edgeT = -camY.v;
  const edgeR = WORLD_W - camX.v;
  const edgeB = WORLD_H - camY.v;
  ctx.save();
  ctx.fillStyle = 'rgba(150, 40, 28, 0.22)';
  if (edgeL > 0) ctx.fillRect(0, 0, edgeL, vpHv);
  if (edgeT > 0) ctx.fillRect(0, 0, W, edgeT);
  if (edgeR < W) ctx.fillRect(edgeR, 0, W - edgeR, vpHv);
  if (edgeB < vpHv) ctx.fillRect(0, edgeB, W, vpHv - edgeB);
  ctx.strokeStyle = 'rgba(201, 74, 52, 0.6)';
  ctx.lineWidth = 3;
  if (edgeL > 0) { ctx.beginPath(); ctx.moveTo(edgeL, 0); ctx.lineTo(edgeL, vpHv); ctx.stroke(); }
  if (edgeT > 0) { ctx.beginPath(); ctx.moveTo(0, edgeT); ctx.lineTo(W, edgeT); ctx.stroke(); }
  if (edgeR < W) { ctx.beginPath(); ctx.moveTo(edgeR, 0); ctx.lineTo(edgeR, vpHv); ctx.stroke(); }
  if (edgeB < vpHv) { ctx.beginPath(); ctx.moveTo(0, edgeB); ctx.lineTo(W, edgeB); ctx.stroke(); }
  ctx.restore();
}

function render() {
  hotspots = [];
  const vpHv = vpH();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#05090d';
  ctx.fillRect(0, 0, vp.canvas.width, vp.canvas.height);
  ctx.setTransform(vp.scaleX, 0, 0, vp.scaleY, vp.offsetX, vp.offsetY);
  ctx.save();

  // 世界层（镜头裁剪；受击震动只作用于战场，不牵连 HUD/弹窗）
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, vpHv);
  ctx.clip();
  ctx.translate(-camX.v, -camY.v);
  if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
  drawBackground();
  if (state !== 'start') {
    drawWarnings();
    drawDrops();
    lightningFx.forEach((f) => {
      ctx.save();
      ctx.globalAlpha = clamp(f.life / 0.42, 0, 1);
      ctx.strokeStyle = f.evo ? 'rgba(198, 166, 255, 0.9)' : 'rgba(255, 232, 156, 0.9)';
      ctx.lineWidth = f.evo ? 4 : 3;
      let fx = f.x;
      let fy = f.y - 420;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      const segs = 5;
      for (let i = 0; i < segs; i++) {
        fx = f.x + rand(-16, 16) * (1 - i / segs);
        fy = f.y - 420 + (420 * (i + 1)) / segs;
        ctx.lineTo(fx, fy);
      }
      ctx.stroke();
      ctx.restore();
    });
    skillFx.forEach((f) => {
      ctx.save();
      ctx.globalAlpha = clamp(f.life / 0.65, 0, 1);
      if (f.type === 'fire') {
        const t = 1 - f.life / 0.65;
        setShadow('#ff8a5c', 14);
        ctx.fillStyle = '#ff9d5c';
        ctx.beginPath();
        ctx.arc(f.x, f.y - t * 30, 12 * (1 - t) + 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (f.type === 'fireWave') {
        const t = 1 - f.life / 0.55;
        ctx.strokeStyle = `rgba(255, 138, 72, ${(0.75 * (1 - t)).toFixed(3)})`;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(f.x, f.y, 24 + t * 148, 0, Math.PI * 2);
        ctx.stroke();
      } else if (f.type === 'paper') {
        ctx.fillStyle = '#f5d79e';
        ctx.font = 'bold 20px serif';
        ctx.textAlign = 'center';
        ctx.fillText('敕', f.x, f.y - (1 - f.life / 0.5) * 22);
      }
      ctx.restore();
    });
    shots.forEach((s) => {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(Math.atan2(s.vy, s.vx));
      setShadow(s.crit ? '#ffe48f' : '#ff9d5c', 8);
      if (!drawSpriteFrame('talisman', 0, -7, -10, 14, 20)) {
        ctx.fillStyle = s.crit ? '#ffe48f' : '#ffd27a';
        ctx.fillRect(-6, -8, 12, 16);
        ctx.fillStyle = '#c94a34';
        ctx.fillRect(-2, -5, 4, 10);
      }
      ctx.restore();
    });
    enemyShots.forEach((s) => {
      ctx.save();
      setShadow(s.color, 8);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
    // 墨点飞溅：水墨珠点
    inkFx.forEach((p) => {
      const a = clamp(p.life / p.max, 0, 1);
      ctx.save();
      ctx.globalAlpha = a * 0.85;
      ctx.fillStyle = 'rgba(16, 22, 26, 0.95)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = a * 0.22;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
    // 命中火花：十字星，暴击更大更金
    hitFx.forEach((f) => {
      const t = 1 - f.life / f.max;
      const a = 1 - t;
      const r = (f.crit ? 15 : 9) * (0.5 + t * 0.5);
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.globalAlpha = a;
      if (f.crit) setShadow('#ffe48f', 10);
      ctx.strokeStyle = f.crit ? '#ffe9b0' : '#ffd9a0';
      ctx.lineWidth = f.crit ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(r, 0);
      ctx.moveTo(0, -r);
      ctx.lineTo(0, r);
      ctx.stroke();
      ctx.rotate(Math.PI / 4);
      ctx.globalAlpha = a * 0.5;
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, 0);
      ctx.lineTo(r * 0.55, 0);
      ctx.moveTo(0, -r * 0.55);
      ctx.lineTo(0, r * 0.55);
      ctx.stroke();
      ctx.restore();
    });
    drawEnemies();
    drawPlayer();
    particles.forEach((p) => {
      ctx.save();
      ctx.globalAlpha = clamp(p.life / 0.6, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
    floatTexts.forEach((t) => {
      ctx.save();
      ctx.globalAlpha = clamp(t.life / t.max, 0, 1);
      ctx.fillStyle = t.color;
      ctx.font = `bold ${t.size}px serif`;
      ctx.textAlign = 'center';
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    });
  }
  ctx.restore();

  if (state !== 'start') {
    drawEdgeBorder();
    drawRadar();
    drawHud();
    drawHintAndBanner();
    // WX-V17.2：摇杆在底部栏之前画（摇杆是上半屏的悬浮控件，
    // 但若摇杆位于底部会被栏遮住 → 改为栏先画、摇杆后画，摇杆始终在最上层）
    drawBottomBars();
    drawJoystick();
  }

  if (state === 'start') {
    // 主菜单/子页：面板本体照旧绘制，底部代码角标与锚底热区用 vpH； cultivating 面板遮罩要盖全屏
    if (uiScreen === 'home') drawStartHome();
    else {
      homeEntered = false; // 离开首页 → 下次回首页重播入场动画
      if (uiScreen === 'cultivate') drawModalShifted(drawCultivate);
      else if (uiScreen === 'rank') drawModalShifted(drawRank);
      else drawModalShifted(drawLegal);
    }
  } else if (state === 'levelup') drawModalShifted(drawLevelupModal);
  else if (state === 'chest') drawModalShifted(drawChestModal);
  else if (state === 'revive') drawModalShifted(drawReviveModal);
  else if (state === 'paused') drawModalShifted(drawPauseModal);
  else if (state === 'ended') drawModalShifted(drawResultModal);

  drawBuildDiag();
  ctx.restore();
}

function showRewardedAd(slot) {
  return wxAdapter.showRewardedAd(slot).then((res) => Boolean(res && res.rewarded));
}

// WX-V17.7：广告位就绪判定 —— 占位 adunit（或空值）视为未开通。
// 流量主要 UV>500 才能开通，开通前三个广告位都是占位值：此时若照旧显示入口，
// 玩家点下去既没视频也没奖励，是个死按钮（比没这个功能更糟，也是审核扣分项）。
// 换真实 adunit 的那一刻三个入口自动出现，不需要再改代码。
function adReady(slot) {
  const ids = (wxAdapter && wxAdapter.WX_AD_UNIT_IDS) || {};
  return !wxAdapter.isPlaceholderAdUnit(ids[slot]);
}

// =========================================================
// 8. 立即模式 UI 框架（热点注册 + 国风控件）
// =========================================================
// =========================================================
// 8. 立即模式 UI 框架（热点注册 + 国风控件）
// =========================================================
let hotspots = [];

// 等比视口弹窗层：短屏不变，长屏整体垂直居中（绘制与热点同步平移 MODAL_DY）
const MODAL_DY = (vpH() - H) / 2;
let uiShiftY = 0; // 当前弹窗绘制中的垂直偏移（热点注册时同步加到 y）
function drawModalShifted(fn) {
  ctx.save();
  ctx.translate(0, MODAL_DY);
  uiShiftY = MODAL_DY;
  fn();
  uiShiftY = 0;
  ctx.restore();
}

function rr(x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapLines(text, maxW, font) {
  ctx.font = font;
  const lines = [];
  let line = '';
  for (const ch of String(text)) {
    const t = line + ch;
    if (ctx.measureText(t).width > maxW && line) {
      lines.push(line);
      line = ch;
    } else {
      line = t;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function uiBtn(id, x, y, w, h, label, style) {
  const st = Object.assign({ bg: '#1b2e34', fg: '#ebc878', border: '#ebc878', size: 21, radius: 12, disabled: false, lw: 2, alpha: 1 }, style || {});
  ctx.save();
  // 入场淡入要靠调用方传 alpha：这里原来硬写 1，把父级 globalAlpha 覆盖掉了，
  // 结果首页「按钮依次浮现」只有位移没有淡入（WX-V17.8 修）
  ctx.globalAlpha = (st.disabled ? 0.45 : 1) * (Number.isFinite(st.alpha) ? st.alpha : 1);
  ctx.fillStyle = st.bg;
  rr(x, y, w, h, st.radius);
  ctx.fill();
  ctx.strokeStyle = st.border;
  ctx.lineWidth = st.lw;
  ctx.stroke();
  ctx.fillStyle = st.fg;
  ctx.font = `bold ${st.size}px serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.restore();
  hotspots.push({ id, x, y: y + uiShiftY, w, h, disabled: Boolean(st.disabled) });
}

function iconBtn(id, x, y, s, label, active, hitDy) {
  // hitDy：调用方在 ctx.translate 内绘制时，把平移量补进热点坐标（WebX 真机点不准的常见坑）
  const hy = y + (Number(hitDy) || 0);
  ctx.save();
  ctx.fillStyle = active ? 'rgba(27, 46, 52, 0.85)' : 'rgba(13, 26, 32, 0.6)';
  rr(x, y, s, s, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(235, 200, 120, 0.75)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#ebc878';
  ctx.font = 'bold 18px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + s / 2, y + s / 2 + 1);
  ctx.restore();
  hotspots.push({ id, x, y: hy + uiShiftY, w: s, h: s, disabled: false });
}

function drawOverlay(alpha) {
  ctx.save();
  ctx.fillStyle = `rgba(4, 9, 12, ${alpha})`;
  // 弹窗层在 MODAL_DY 平移内绘制：矩形上扩 uiShiftY 使遮罩覆盖全屏（含刘海/底部）
  ctx.fillRect(0, -uiShiftY, W, vpH());
  ctx.restore();
}

// 八卦纹样（弹窗底纹装饰）
function drawBaguaGlyph(cx, cy, r, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#ebc878';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.87, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.87, cy + Math.sin(a) * r * 0.87);
    ctx.lineTo(cx + Math.cos(a) * r * 0.99, cy + Math.sin(a) * r * 0.99);
    ctx.stroke();
  }
  const r0 = r * 0.42;
  // 左半暗 / 右半亮（上下各半的 S 形错觉）
  ctx.fillStyle = 'rgba(8,16,20,0.9)';
  ctx.beginPath();
  ctx.arc(cx, cy, r0, Math.PI / 2, Math.PI * 1.5);
  ctx.fill();
  ctx.fillStyle = 'rgba(235,200,120,0.30)';
  ctx.beginPath();
  ctx.arc(cx, cy, r0, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  // 亮半中的暗点（在上）/ 暗半中的亮点（在下）
  ctx.fillStyle = 'rgba(8,16,20,0.95)';
  ctx.beginPath();
  ctx.arc(cx, cy - r0 * 0.5, r0 * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(235,200,120,0.6)';
  ctx.beginPath();
  ctx.arc(cx, cy + r0 * 0.5, r0 * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// 弹窗统一外观：水墨卷轴（所有弹窗共用 drawPanel，保证视觉一致）
function drawPanel(x, y, w, h) {
  ctx.save();
  // 宣纸底：中心微亮、边缘沉暗
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, 'rgba(18, 34, 39, 0.96)');
  g.addColorStop(0.45, 'rgba(11, 22, 27, 0.95)');
  g.addColorStop(1, 'rgba(7, 14, 18, 0.97)');
  ctx.fillStyle = g;
  rr(x, y, w, h, 14);
  ctx.fill();

  // 内层细金线
  ctx.strokeStyle = 'rgba(235, 200, 120, 0.22)';
  ctx.lineWidth = 1;
  rr(x + 7, y + 7, w - 14, h - 14, 10);
  ctx.stroke();

  // 外层金边
  ctx.strokeStyle = 'rgba(235, 200, 120, 0.55)';
  ctx.lineWidth = 1.5;
  rr(x, y, w, h, 14);
  ctx.stroke();

  // 顶部木梁
  const beamH = 16;
  ctx.fillStyle = 'rgba(58, 31, 26, 0.95)';
  rr(x + 14, y - beamH / 2, w - 28, beamH, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(235, 200, 120, 0.42)';
  ctx.lineWidth = 1;
  rr(x + 14, y - beamH / 2, w - 28, beamH, 5);
  ctx.stroke();

  // 四角朱砂小印
  ctx.fillStyle = 'rgba(160, 52, 40, 0.55)';
  const seal = 7;
  [[x + 18, y + 18], [x + w - 18 - seal, y + 18], [x + 18, y + h - 18 - seal], [x + w - 18 - seal, y + h - 18 - seal]]
    .forEach((p) => ctx.fillRect(p[0], p[1], seal, seal));

  // 底部渐隐，压住弹窗下缘
  const fade = ctx.createLinearGradient(0, y + h - 70, 0, y + h);
  fade.addColorStop(0, 'rgba(5, 11, 15, 0)');
  fade.addColorStop(1, 'rgba(4, 8, 11, 0.75)');
  ctx.fillStyle = fade;
  rr(x, y + h - 70, w, 70, 14);
  ctx.fill();
  ctx.restore();
}

function drawModalHeader(kicker, title, titleY) {
  ctx.fillStyle = 'rgba(235, 200, 120, 0.75)';
  ctx.font = '13px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(kicker, W / 2, titleY - 40);
  ctx.fillStyle = '#f3ead6';
  ctx.font = 'bold 32px serif';
  ctx.fillText(title, W / 2, titleY);
}

function skillChipsData() {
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
  return chips.slice(0, 6);
}

function waveText() {
  if (isEndlessRun()) return `无尽 · 第 ${endlessWave + 1} 波`;
  return elapsed < 30 ? '第一阵' : elapsed < 60 ? '第二阵' : `终局 · ${activeStage.bossName}`;
}

// =========================================================
// 8.6 底部技能栏 / 增益栏（WX-V17.2）
// 需求：技能与增益放在屏幕下方，才能看清当前状态。
// 上方 HUD 已有气血/灵石/时间，顶部空间又受状态栏与胶囊挤压；
// 放底部后：拇指区不遮排、开拓后法门一眼可见、增益剩余时间可倒计。
// =========================================================
function skillBarData() {
  // 每项：{ g 字，name 名，lv 等级，evo 是否进化}
  // 基础符箓恒存在（受牌等级 1 就有），先占首位，否则开局技能栏是空的
  const list = [{ g: '符', name: '符箓', lv: 1, evo: false }];
  if (player.count > 1) {
    list.push({ g: '雷', name: '五雷散', lv: Math.max(1, Math.round((player.count - 1) / 2)), evo: false });
  }
  if (player.sanqing > 0) list.push({ g: '砂', name: '三清符', lv: player.sanqing, evo: false });
  if (player.blade > 0) list.push({ g: '剑', name: '剑气回环', lv: Math.ceil(player.blade / 2), evo: false });
  if (player.lightning > 0) list.push({ g: '电', name: '掌心雷', lv: player.lightning, evo: false });
  if (player.fireRain > 0) list.push({ g: '火', name: '火符雨', lv: player.fireRain, evo: false });
  if (player.bagua > 0) list.push({ g: '卦', name: '八卦阵', lv: player.bagua, evo: false });
  if (player.paper > 0) list.push({ g: '纸', name: '纸人护法', lv: player.paper, evo: false });
  // 进化超武置顶高亮（玩家最想确认的就是「我的超武出来了没」）
  if (player.evoThunder) list.unshift({ g: '霄', name: '五雷正法', lv: 1, evo: true });
  if (player.evoSword) list.unshift({ g: '诛', name: '诛仙剑阵', lv: 1, evo: true });
  if (player.evoFire) list.unshift({ g: '焚', name: '焚天业火', lv: 1, evo: true });
  return list;
}

function buffBarData() {
  // 只列「真实存在且有剩余时间」的增益，避免堆一排静态图标
  const out = [];
  if (player.invuln > 0) out.push({ g: '护', name: '无敌', t: player.invuln, max: 1.4, color: '#8ef5b5' });
  if (lvGraceUntil > uiClock) {
    out.push({ g: '灵', name: '灵石缓冲', t: lvGraceUntil - uiClock, max: 1.1, color: '#ffd479' });
  }
  if (tubeShakeT > 0) out.push({ g: '签', name: '摇签中', t: tubeShakeT, max: 0.68, color: '#ffe48f' });
  if (spawnAccel > 1.02) out.push({ g: '凶', name: '妖潮加剧', t: 0, max: 1, color: '#ff6b52' });
  return out;
}

// =========================================================
// 9. 顶部 HUD（立即模式绘制 + 暂停/音效热点）
// =========================================================
let hpDisplay = 1;
let lastHpFrameT = 0;

function drawHud() {
  ctx.save();
  // 顶栏底色：从屏幕顶部至顶栏底部整块遮住（含状态栏区域，避免亮场景下白字看不清）
  const barH = 92;
  ctx.fillStyle = 'rgba(6, 14, 18, 0.72)';
  ctx.fillRect(0, 0, W, HUD_TOP + barH);

  // 所有 HUD 内容整体下移 HUD_TOP
  ctx.translate(0, HUD_TOP);

  // ---- 行 A（y 3~31）：功德 / 计时 / 音效·暂停 ----
  // 按钮放第一行且缩到 28px；若与气血条同行（旧布局 y8~42 vs 26~39）二者水平区间
  // 会在 252~402 重叠，真机上血条被按钮打断成几段。
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ebc878';
  ctx.font = 'bold 19px serif';
  ctx.textAlign = 'left';
  ctx.fillText(`功德 ${pad4(score)}`, 18, 22);

  ctx.fillStyle = '#b8c4c0';
  ctx.font = '13px serif';
  ctx.textAlign = 'center';
  ctx.fillText(formatTime(elapsed), 200, 22);

  iconBtn('sound', HUD_RIGHT - 64, 3, 28, muted ? '静' : '音', muted, HUD_TOP);
  iconBtn('pause', HUD_RIGHT - 32, 3, 28, '停', false, HUD_TOP);

  // ---- 行 B（y 34~47）：气血条（按钮行下方，水平区间不再冲突）----
  const hpPct = clamp(player.hp / player.maxHp, 0, 1);
  const hpDt = Math.min(0.05, Math.max(0, (Date.now() - lastHpFrameT) / 1000));
  lastHpFrameT = Date.now();
  if (hpPct > hpDisplay) hpDisplay = hpPct;
  else hpDisplay += (hpPct - hpDisplay) * Math.min(1, hpDt * 8);
  // 左缘留出「炼气 N 重」（x 18~110），血条从 168 起，宽度随之变大
  const hpX = 168;
  const hpW = HUD_RIGHT - hpX;
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(8, 16, 20, 0.92)';
  rr(hpX, 34, hpW, 13, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(235, 200, 120, 0.4)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = hpDisplay > 0.6 ? '#8ef5b5' : hpDisplay > 0.3 ? '#ffd479' : '#ff6b52';
  rr(hpX + 1.5, 35.5, Math.max(0, (hpW - 3) * hpDisplay), 10, 4.5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(4, 9, 12, 0.55)';
  for (const tq of [0.25, 0.5, 0.75]) {
    const tx = hpX + hpW * tq;
    ctx.beginPath();
    ctx.moveTo(tx, 35);
    ctx.lineTo(tx, 46);
    ctx.stroke();
  }

  // 炼气等级（左侧，与血条同行）
  ctx.fillStyle = '#f3ead6';
  ctx.font = '14px serif';
  ctx.textAlign = 'left';
  ctx.fillText(`炼气 ${level} 重`, 18, 45);

  // ---- 行 C（y 60）：气血数值 ----
  ctx.fillStyle = '#e6f2e9';
  ctx.font = '12px serif';
  ctx.fillText(`气血 ${Math.max(0, Math.ceil(player.hp))}/${Math.ceil(player.maxHp)}${player.crit > 0.09 ? ` · 暴击 ${Math.round(player.crit * 100)}%` : ''}`, hpX, 60);

  // ---- 行 D（y 64~71）：灵石条 + 计数（翻牌条件常驼可见）----
  const expPct = clamp(exp / expNeed, 0, 1);
  const expTxtW = 152;
  const expBarW = Math.max(56, hpW - expTxtW);
  ctx.fillStyle = 'rgba(10, 20, 24, 0.9)';
  rr(hpX, 64, expBarW, 7, 3.5);
  ctx.fill();
  ctx.fillStyle = expPct >= 0.85 ? '#ffe48f' : '#6bc0a0';
  if (expPct > 0.01) {
    rr(hpX + 1, 65, Math.max(2, (expBarW - 2) * expPct), 5, 2.5);
    ctx.fill();
  }
  ctx.fillStyle = expPct >= 0.85 ? '#ffe48f' : 'rgba(159, 216, 192, 0.92)';
  ctx.font = '11px serif';
  ctx.textAlign = 'right';
  const needLeft = Math.max(0, expNeed - exp);
  ctx.fillText(needLeft <= 0 ? '灵石已满 · 可翻牌' : `灵石 ${exp}/${expNeed}`, HUD_RIGHT, 71);
  // ---- 行 E（y 84）：波次 ----
  ctx.fillStyle = '#b8c4c0';
  ctx.font = '12px serif';
  ctx.textAlign = 'left';
  ctx.fillText(waveText(), hpX, 84);

  // Boss 血条（顶栏正下方通栏，左侧名字右侧百分比）
  const boss = enemies.find((e) => e.kind === 'boss');
  if (boss) {
    const pct = clamp(Math.ceil((boss.hp / boss.maxHp) * 100), 0, 100);
    ctx.fillStyle = 'rgba(10, 8, 8, 0.8)';
    ctx.fillRect(18, 92, W - 36, 15);
    ctx.fillStyle = '#c94a34';
    ctx.fillRect(18, 92, (W - 36) * (pct / 100), 15);
    ctx.strokeStyle = 'rgba(235, 200, 120, 0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(18, 92, W - 36, 15);
    ctx.fillStyle = '#ffd8a8';
    ctx.font = 'bold 12px serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${activeStage.bossName} ${pct}%`, 26, 100);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
}

function drawHintAndBanner() {
  if (comboBannerTimer > 0 && comboBannerText) {
    ctx.save();
    ctx.globalAlpha = clamp(comboBannerTimer / 0.5, 0, 1);
    ctx.font = 'bold 24px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    // WX-V17.5：连斩/受牌等播报下移到战斗区中上部。
    // 原 y=170 而 HUD 底沿在 175.5（HUD_TOP 83.5 + barH 92），文字直接压在
    // 气血条（abs 117.5~130.5）与灵石条上——玩家根本读不到血。
    // 现在取 HUD 底沿再下 56px，既离开顶栏，又仍在战况可视区。
    const bannerY = HUD_TOP + 92 + 56;
  comboBannerY = bannerY;
    ctx.strokeStyle = 'rgba(8, 12, 14, 0.8)';
    ctx.lineWidth = 4;
    ctx.strokeText(comboBannerText, W / 2, bannerY);
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(comboBannerText, W / 2, bannerY);
    ctx.restore();
  }
  if (hintTimer > 0 && state === 'playing') {
    ctx.save();
    ctx.globalAlpha = clamp(hintTimer, 0, 1) * 0.8;
    ctx.font = '14px serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cfe6d8';
    // WX-V17.2：底部新增技能/增益栏，提示行上移避开（原 vpH()-96 会与增益行重叠）
    ctx.fillText('拖动摇杆走位 · 符箓自动索敌', W / 2, vpH() - 152);
    ctx.restore();
  }
}

// =========================================================
// 10. 状态界面（山门 / 修炼 / 战绩 / 弹窗 / 结算）
// =========================================================
function stageCard(st, idx, x, y, w, h) {
  const unlocked = isStageUnlocked(idx);
  const cleared = save.clearedStages.includes(st.id);
  const active = st.id === activeStage.id;
  ctx.save();
  ctx.globalAlpha = unlocked ? 1 : 0.55;
  // 选中关卡：金色呼吸辉光
  if (active) {
    const pulse = 0.35 + 0.25 * Math.sin(uiClock * 2.2);
    ctx.shadowColor = `rgba(235,200,120,${pulse.toFixed(3)})`;
    ctx.shadowBlur = 16;
  }
  ctx.fillStyle = active ? 'rgba(27, 52, 58, 0.95)' : 'rgba(13, 26, 32, 0.88)';
  rr(x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = active ? '#ebc878' : 'rgba(235, 200, 120, 0.35)';
  ctx.lineWidth = active ? 2 : 1.2;
  ctx.stroke();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f3ead6';
  ctx.font = 'bold 20px serif';
  ctx.textAlign = 'left';
  ctx.fillText(st.name, x + 18, y + 27);
  ctx.fillStyle = '#b8c4c0';
  ctx.font = '12px serif';
  ctx.fillText(st.endless ? '妖潮无尽' : `守关 · ${st.bossName}`, x + 18, y + 50);

  const badge = st.endless ? `最佳 ${save.endlessBest || 0} 波` : !unlocked ? '未解锁' : cleared ? '已镇压' : '可历练';
  ctx.textAlign = 'right';
  ctx.fillStyle = !unlocked ? '#7a8a86' : cleared ? '#8ef5b5' : '#ebc878';
  ctx.font = 'bold 13px serif';
  ctx.fillText(badge, x + w - 16, y + 27);
  // 未解锁时把解锁条件写在卡上：旧版只写「未解锁」，玩家不知道该干什么
  if (!unlocked && st.requires) {
    const req = STAGES.find((s) => s.id === st.requires);
    if (req) {
      ctx.fillStyle = '#7a8a86';
      ctx.font = '11px serif';
      ctx.fillText(`需先镇压${req.name}`, x + w - 16, y + 44);
    }
  }
  ctx.restore();
  hotspots.push({ id: `stage:${st.id}`, x, y, w, h, disabled: !unlocked });
}

// 山门夜景背景（纯程序绘制，不占用额外包体）
const HOME_FIRES = [
  [86, 210, 0.0, 2.4], [148, 640, 1.7, 1.8], [212, 420, 3.1, 2.0],
  [318, 760, 0.9, 2.2], [372, 300, 2.4, 1.6], [432, 690, 4.0, 2.3],
  [486, 480, 5.2, 1.9], [64, 830, 2.8, 2.1], [268, 150, 4.6, 1.7],
  [498, 860, 1.3, 2.0],
];
const HOME_TALISMAN = [
  [120, 120, 0.0], [300, 420, 1.9], [452, 240, 3.4], [200, 700, 4.8], [520, 560, 2.6],
];

function drawHomeBackdrop() {
  const H = vpH();
  // 夜空渐变
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0e2029');
  sky.addColorStop(0.5, '#081319');
  sky.addColorStop(1, '#04090d');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // 玄月与月晕（晕圈呼吸）
  const mx = W * 0.86;
  const my = H * 0.11;
  const breathe = 1 + Math.sin(uiClock * 0.9) * 0.07;
  const haloR = 200 * breathe;
  const halo = ctx.createRadialGradient(mx, my, 6, mx, my, haloR);
  halo.addColorStop(0, `rgba(240,222,180,${(0.30 + 0.06 * Math.sin(uiClock * 0.9)).toFixed(3)})`);
  halo.addColorStop(0.35, 'rgba(220,190,140,0.10)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(mx, my, haloR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(238,225,196,0.92)';
  ctx.beginPath();
  ctx.arc(mx, my, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(198,182,150,0.30)';
  ctx.beginPath();
  ctx.arc(mx + 11, my - 9, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(mx - 13, my + 13, 5.5, 0, Math.PI * 2);
  ctx.fill();

  // 三层远山剪影（由远及近）
  const layers = [
    { base: H * 0.46, amp: 42, freq: 0.9, color: '#0f2430' },
    { base: H * 0.58, amp: 56, freq: 0.62, color: '#0a1a23' },
    { base: H * 0.70, amp: 70, freq: 0.45, color: '#050e14' },
  ];
  layers.forEach((L, li) => {
    ctx.fillStyle = L.color;
    ctx.beginPath();
    ctx.moveTo(-40, H);
    for (let x = -40; x <= W + 40; x += 18) {
      const n = Math.sin(x * 0.017 * L.freq + li * 2.1) * 0.6 + Math.sin(x * 0.041 * L.freq + li) * 0.4;
      ctx.lineTo(x, L.base - n * L.amp);
    }
    ctx.lineTo(W + 40, H);
    ctx.closePath();
    ctx.fill();
  });

  // 山腰流雾（缓慢横向漂移）
  ctx.save();
  for (let b = 0; b < 3; b++) {
    const fy = H * (0.46 + b * 0.09);
    const off = (uiClock * (7 + b * 4)) % 240;
    ctx.globalAlpha = 0.07 - b * 0.012;
    ctx.fillStyle = '#cfe6d8';
    for (let i = -2; i < 5; i++) {
      const fx = i * 240 - off + (b % 2 ? 120 : 0);
      ctx.beginPath();
      ctx.ellipse(fx, fy, 120, 13 + b * 3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // 山门牌坊剪影（底部中央）+ 两侧小塔
  ctx.fillStyle = '#03080b';
  const gateBase = H * 0.80;
  const gw = 104;
  ctx.fillRect(W / 2 - gw, gateBase, gw * 2, 7); // 顶部横枋
  ctx.fillRect(W / 2 - gw + 10, gateBase + 7, gw * 2 - 20, 5); // 第二横枋
  ctx.fillRect(W / 2 - gw + 18, gateBase + 12, 12, H - gateBase); // 左立柱
  ctx.fillRect(W / 2 + gw - 30, gateBase + 12, 12, H - gateBase); // 右立柱
  ctx.fillRect(W / 2 - 26, gateBase + 12, 52, 8); // 门楣
  // 灯笼：悬在横枋下，随风摇摆
  [-1, 1].forEach((sgn) => {
    const anchorX = W / 2 + sgn * (gw - 14);
    const swing = Math.sin(uiClock * 1.1 + (sgn > 0 ? 1.4 : 0)) * 0.13;
    const lx = anchorX + swing * 26;
    const ly = gateBase + 34;
    ctx.strokeStyle = 'rgba(120, 90, 60, 0.9)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(anchorX, gateBase + 4);
    ctx.lineTo(lx, ly - 13);
    ctx.stroke();
    // 暖光晕
    const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, 46);
    lg.addColorStop(0, 'rgba(255, 186, 96, 0.30)');
    lg.addColorStop(1, 'rgba(255, 186, 96, 0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(lx, ly, 46, 0, Math.PI * 2);
    ctx.fill();
    // 灯笼体
    ctx.fillStyle = 'rgba(196, 62, 44, 0.92)';
    ctx.beginPath();
    ctx.ellipse(lx, ly, 11, 13, swing, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(235, 200, 120, 0.85)';
    ctx.fillRect(lx - 5, ly - 15, 10, 3);
    ctx.fillRect(lx - 5, ly + 12, 10, 3);
    // 流苏
    ctx.strokeStyle = 'rgba(235, 200, 120, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(lx, ly + 15);
    ctx.lineTo(lx + swing * 6, ly + 24);
    ctx.stroke();
  });
  ctx.fillStyle = '#020608';
  [64, W - 64].forEach((px) => {
    ctx.beginPath();
    ctx.moveTo(px - 26, H);
    ctx.lineTo(px - 16, H * 0.80);
    ctx.lineTo(px, H * 0.76);
    ctx.lineTo(px + 16, H * 0.80);
    ctx.lineTo(px + 26, H);
    ctx.closePath();
    ctx.fill();
  });

  // 萤火
  HOME_FIRES.forEach((f) => {
    const x = f[0] + Math.sin(uiClock * 0.8 + f[2]) * 12;
    const y = ((f[1] - uiClock * 11) % (H + 60) + H + 60) % (H + 60) - 30;
    const a = 0.25 + 0.5 * Math.abs(Math.sin(uiClock * 1.6 + f[2]));
    ctx.globalAlpha = a * 0.8;
    ctx.fillStyle = '#a8e6c0';
    ctx.beginPath();
    ctx.arc(x, y, f[3], 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = a * 0.22;
    ctx.beginPath();
    ctx.arc(x, y, f[3] * 3.2, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  // 飘落符纸
  HOME_TALISMAN.forEach((t) => {
    const y = ((t[1] + uiClock * 17) % (H + 80)) - 40;
    const x = t[0] + Math.sin(uiClock * 0.6 + t[2]) * 26;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(uiClock * 0.9 + t[2]) * 0.5);
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = '#f0e2bd';
    ctx.fillRect(-6, -14, 12, 28);
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = '#8a2f22';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(0, 8);
    ctx.stroke();
    ctx.restore();
  });

  // 底部渐隐，与下方内容衔接
  const fade = ctx.createLinearGradient(0, H - 110, 0, H);
  fade.addColorStop(0, 'rgba(4,9,13,0)');
  fade.addColorStop(1, 'rgba(3,6,9,0.72)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, H - 110, W, 110);
}

function drawStartHome() {
  drawOverlay(0.66);
  drawHomeBackdrop();
  // 入场动画：标题 → 副题 → 关卡卡 → 按钮依次浮现（WX-V15）
  if (!homeEntered) {
    homeEntered = true;
    homeEnterT = uiClock;
  }
  const eAge = uiClock - homeEnterT;
  const titleP = clamp(eAge / 0.5, 0, 1);
  const subP = clamp((eAge - 0.18) / 0.5, 0, 1);
  const cardP = clamp((eAge - 0.32) / 0.6, 0, 1);
  const btnP = clamp((eAge - 0.5) / 0.55, 0, 1);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  // 主标题：暗影 + 金边描边（入场淡入上移）
  ctx.save();
  ctx.globalAlpha = easeOut(titleP);
  ctx.translate(0, (1 - easeOut(titleP)) * 14);
  ctx.font = 'bold 46px serif';
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#f7efdc';
  ctx.fillText('桃木剑下', W / 2, 158); // 备案名，与微信主体名称一致
  ctx.shadowColor = 'rgba(235,200,120,0.85)';
  ctx.shadowBlur = 6;
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(235,200,120,0.55)';
  ctx.strokeText('桃木剑下', W / 2, 158);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.restore();

  // 副题（错峰浮现）
  ctx.save();
  ctx.globalAlpha = easeOut(subP);
  ctx.translate(0, (1 - easeOut(subP)) * 10);
  ctx.fillStyle = '#ebc878';
  ctx.font = '16px serif';
  ctx.textAlign = 'center';
  ctx.fillText('太乙伏魔录 · 青岚守夜', W / 2, 194);
  ctx.strokeStyle = 'rgba(235,200,120,0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 150, 189);
  ctx.lineTo(W / 2 - 116, 189);
  ctx.moveTo(W / 2 + 116, 189);
  ctx.lineTo(W / 2 + 150, 189);
  ctx.stroke();
  ctx.restore();

  activeStage = getCurrentStage();
  ctx.save();
  ctx.globalAlpha = easeOut(subP);
  ctx.fillStyle = '#b8c4c0';
  ctx.font = '13px serif';
  ctx.textAlign = 'center';
  ctx.fillText(`功德 ${pad4(save.merit)} · 最高 ${pad4(save.bestScore)}`, W / 2, 226);
  ctx.restore();

  // 关卡卡（错峰浮现）
  ctx.save();
  ctx.globalAlpha = easeOut(cardP);
  ctx.translate(0, (1 - easeOut(cardP)) * 16);
  STAGES.forEach((st, idx) => {
    stageCard(st, idx, 44, 252 + idx * 66, W - 88, 58);
  });
  ctx.restore();

  // 按钮（最后浮现）
  ctx.save();
  // 淡入交给每个按钮的 alpha 传入（父级再设一次会平方，淡入拖到 2 倍时长）
  ctx.translate(0, (1 - easeOut(btnP)) * 14);
  const btnA = easeOut(btnP);
  uiBtn('start', 120, 512, 300, 62, '拔剑入阵', { bg: '#c94a34', fg: '#fff7e2', border: '#ff9b7a', size: 24, radius: 14, alpha: btnA });
  uiBtn('openCultivate', 44, 610, 218, 50, '功德修炼', { size: 16, alpha: btnA });
  uiBtn('openRank', 278, 610, 218, 50, '战功阁', { size: 16, alpha: btnA });
  ctx.restore();

  // 适龄提示入口（WX-V17.8）：官方标识由微信在启动页展示，这里是游戏内
  // 内容一致的文字版；点进去可回看忠告与隐私说明（决策 33）
  // 不参与入场淡入：合规标识必须任意时刻都可见（审核截图/录屏随时可能截到）
  ctx.save();
  const ageBox = 54; // 最小边 ≥ 屏幕最小边 540 的 1/10（T/CADPA 1—2021 5.4-7）
  ctx.fillStyle = 'rgba(235, 200, 120, 0.12)';
  rr(44, 692, ageBox, ageBox, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(235, 200, 120, 0.55)';
  ctx.lineWidth = 1.4;
  rr(44, 692, ageBox, ageBox, 10);
  ctx.stroke();
  ctx.fillStyle = '#ebc878';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(AGE_RATING, 44 + ageBox / 2, 692 + ageBox / 2 + 1);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#b8c4c0';
  ctx.font = '13px serif';
  ctx.fillText('适龄提示', 112, 716);
  ctx.fillStyle = 'rgba(235, 200, 120, 0.55)';
  ctx.font = '11px serif';
  ctx.fillText('健康忠告 · 隐私说明', 112, 736);
  ctx.restore();
  hotspots.push({ id: 'openLegal', x: 44, y: 686, w: 320, h: 66, disabled: false });

  ctx.fillStyle = 'rgba(235, 200, 120, 0.5)';
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`代码 ${BUILD_LABEL}`, 14, vpH() - 30);
}

function drawCultivate() {
  drawOverlay(0.86);
  drawPanel(30, 96, W - 60, 640);
  ctx.fillStyle = 'rgba(235, 200, 120, 0.75)';
  ctx.font = '13px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('玄门藏经 · 永固道基', W / 2, 152);
  ctx.fillStyle = '#f3ead6';
  ctx.font = 'bold 30px serif';
  ctx.fillText('功德修炼', W / 2, 190);
  ctx.fillStyle = '#ebc878';
  ctx.font = '15px serif';
  ctx.fillText(`功德总池 ${pad4(save.merit)}`, W / 2, 224);

  TALENT_DEFS.forEach((t, i) => {
    const lv = save.talents[t.id] || 0;
    const isMax = lv >= t.maxLv;
    const cost = isMax ? 0 : t.costs[lv];
    const canBuy = !isMax && save.merit >= cost;
    const y = 220 + i * 110;
    ctx.save();
    ctx.fillStyle = 'rgba(20, 36, 40, 0.9)';
    rr(52, y, W - 104, 92, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(235, 200, 120, 0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f3ead6';
    ctx.font = 'bold 18px serif';
    ctx.fillText(t.name, 72, y + 30);
    ctx.fillStyle = '#8ef5b5';
    ctx.font = '12px serif';
    ctx.fillText(`Lv.${lv}/${t.maxLv}`, 72 + 110, y + 30);
    ctx.fillStyle = '#b8c4c0';
    ctx.font = '12px serif';
    ctx.fillText(isMax ? t.maxDesc(lv) : t.desc(lv), 72, y + 56);

    uiBtn(`talent:${t.id}`, 396, y + 22, 122, 44, isMax ? '已圆满' : `${cost} 功德`, {
      bg: isMax ? '#15282e' : '#c94a34',
      fg: isMax ? '#9aa8a2' : '#fff7e2',
      border: isMax ? '#4a5a56' : '#ebc878',
      size: 15,
      disabled: isMax || save.merit < cost,
    });
    ctx.restore();
  });

  uiBtn('cultBack', 170, 760, 200, 50, '返回山门', { size: 19 });
}

function drawRank() {
  drawOverlay(0.86);
  drawPanel(40, 130, W - 80, 560);
  ctx.fillStyle = 'rgba(235, 200, 120, 0.75)';
  ctx.font = '13px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('玄门封神 · 本机战绩', W / 2, 180);
  ctx.fillStyle = '#f3ead6';
  ctx.font = 'bold 30px serif';
  ctx.fillText('战功阁', W / 2, 220);

  const rows = [
    ['单局最高功德', pad4(save.bestScore)],
    ['功德总池', pad4(save.merit)],
    ['无尽最佳', `${save.endlessBest || 0} 波`],
    ['已镇压关卡', `${save.clearedStages.length} / ${STAGES.length}`],
  ];
  rows.forEach((row, i) => {
    const y = 280 + i * 64;
    ctx.fillStyle = 'rgba(235, 200, 120, 0.06)';
    rr(70, y, W - 140, 52, 10);
    ctx.fill();
    ctx.fillStyle = '#b8c4c0';
    ctx.font = '15px serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(row[0], 92, y + 26);
    ctx.fillStyle = '#ebc878';
    ctx.font = 'bold 17px serif';
    ctx.textAlign = 'right';
    ctx.fillText(row[1], W - 92, y + 26);
  });
  // WX-V18.0：这里原来是「微信好友榜将在后续版本随开放数据域开放」——一个说明
  // 未来的死文案，玩家点进来只看得到自己的数字，等于空壳。
  // 好友榜确认可做（开放数据域 + scope.WxFriendInteraction），但要求好友也玩过
  // 并上报过分数，新上线期榜单必然空白；且会把「承诺未处理任何用户任何信息」
  // 的隐私简化路径整个作废。故本版不接，把社交需求先用分享承接：
  // 战绩是现成的，分享带 query 能归因，还能直接拉人。
  // rows 循环最后把 textAlign 留成了 'right'，这行居中文字若不重置会整体偏左
  // （旧版就带这个 bug：文字右端顶在 W/2、左边空出一大截，像素扫描才看出来）
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#7a8a86';
  ctx.font = '12px serif';
  ctx.fillText('好友榜需好友同玩后开放 · 先把战功分享出去', W / 2, 546, W - 160);
  uiBtn('shareMerit', 120, 566, 300, 50, '分享战功 · 邀好友同阵', { size: 17, bg: '#2f6b57', fg: '#fff7e2', border: '#7fd3ab', radius: 12 });
  // 分享反馈：山门页不画连斩播报，这里自绘一行
  if (rankNoticeLive()) {
    ctx.save();
    // 末 0.6 秒淡出
    ctx.globalAlpha = clamp((RANK_NOTICE_DUR - (uiClock - rankNoticeAt)) / 0.6, 0, 1);
    ctx.fillStyle = '#ebc878';
    ctx.font = '13px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(rankNoticeText, W / 2, 648, W - 120);
    ctx.restore();
  }
  uiBtn('rankBack', 170, 706, 200, 52, '返回山门', { size: 19 });
}

// =========================================================
// 10.5 合规页：适龄提示 + 健康游戏忠告 + 隐私说明（WX-V17.8）
// 依据：微信《适龄提示设置指引》Q1/Q2、平台运营规范 3.2.6、
// 《未成年人网络游戏适龄提示》T/CADPA 1—2021 5.3(3)/5.4(6)(7)/6.2(3)。
// 官方 CADPA 标识从官方渠道获取、由微信在启动页展示，游戏内**不复制图标**，
// 只做与后台等级一字不差的文字提示，避免「适龄提示信息不一致」被驳回。
// =========================================================
function drawLegal() {
  drawOverlay(0.88);
  drawPanel(30, 96, W - 60, 640);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(235, 200, 120, 0.75)';
  ctx.font = '13px serif';
  ctx.fillText('合规信息 · 适龄提示与健康忠告', W / 2, 132);

  // 游戏名：备案「玩法首张图」要求游戏名与提审名一致，这里直接同屏
  ctx.fillStyle = '#f3ead6';
  ctx.font = 'bold 30px serif';
  ctx.fillText('桃木剑下', W / 2, 174);
  ctx.fillStyle = '#ebc878';
  ctx.font = '14px serif';
  ctx.fillText('太乙伏魔录 · 青岚守夜', W / 2, 198);

  // 适龄标识（文字版）
  const bw = 64;
  const bh = 54; // 最小边 ≥ 54（屏幕最小边 540 的 1/10）
  const bx = 76;
  const by = 214;
  ctx.save();
  ctx.fillStyle = 'rgba(235, 200, 120, 0.14)';
  rr(bx, by, bw, bh, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(235, 200, 120, 0.8)';
  ctx.lineWidth = 2;
  rr(bx, by, bw, bh, 10);
  ctx.stroke();
  ctx.fillStyle = '#ebc878';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(AGE_RATING, bx + bw / 2, by + bh / 2 + 1);
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f3ead6';
  ctx.font = 'bold 16px serif';
  ctx.fillText('适龄提示', bx + bw + 16, by + 22);
  ctx.fillStyle = '#b8c4c0';
  ctx.font = '12px serif';
  ctx.fillText(`适合 ${AGE_RATING.replace('+', '')} 周岁及以上用户`, bx + bw + 16, by + 44);

  ctx.fillStyle = '#9fb0aa';
  ctx.font = '12px serif';
  AGE_NOTICE.forEach((line, i) => {
    ctx.fillText(line, 60, 300 + i * 20);
  });

  ctx.fillStyle = '#ebc878';
  ctx.font = 'bold 15px serif';
  ctx.fillText('《健康游戏忠告》', 60, 388);
  ctx.fillStyle = '#c8d2cc';
  ctx.font = '14px serif';
  HEALTH_ADVICE.forEach((line, i) => {
    ctx.fillText(line, 60, 414 + i * 22);
  });

  ctx.fillStyle = '#ebc878';
  ctx.font = 'bold 15px serif';
  ctx.fillText('隐私说明', 60, 530);
  ctx.fillStyle = '#9fb0aa';
  ctx.font = '12px serif';
  PRIVACY_NOTICE.forEach((line, i) => {
    ctx.fillText(line, 60, 554 + i * 20);
  });

  ctx.fillStyle = '#6f807b';
  ctx.font = '11px serif';
  ctx.textAlign = 'center';
  ctx.fillText('客服与反馈：小游戏内点击右上角「…」→ 反馈与投诉', W / 2, 654);

  // 按钮几何固定、只换文案：布局不随入口（首启告知 / 山门回看）变化（决策 32）
  uiBtn('legalBack', 170, 760, 200, 52, save.noticeSeen ? '返回山门' : '我知道了', { size: 19 });
}

// 八卦罗盘：纯几何爻条（乾兑离震巽坎艮坤，实爻=阳，断爻=阴），规避真机缺字形
function drawBaguaDial(cx, cy, r, glow) {
  ctx.save();
  if (glow) setShadow('#ebc878', 16);
  ctx.strokeStyle = '#2f4a44';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(111, 156, 138, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(235, 200, 120, 0.28)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
    ctx.lineTo(cx + Math.cos(a) * (r - 1), cy + Math.sin(a) * (r - 1));
    ctx.stroke();
  }
  const TRIGRAM_BITS = [7, 6, 5, 4, 3, 2, 1, 0]; // 乾111 兑110 离101 震100 巽011 坎010 艮001 坤000
  for (let k = 0; k < 8; k++) {
    const bits = TRIGRAM_BITS[k];
    const ang = (k * Math.PI) / 4 - Math.PI / 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    for (let b = 0; b < 3; b++) {
      const rad = 91 + (b - 1) * 9;
      ctx.save();
      ctx.translate(cx + cosA * rad, cy + sinA * rad);
      ctx.rotate(ang + Math.PI / 2);
      ctx.fillStyle = (bits >> b) & 1 ? 'rgba(143, 216, 180, 0.9)' : 'rgba(88, 122, 110, 0.75)';
      if ((bits >> b) & 1) {
        ctx.fillRect(-8, -2.5, 16, 5);
      } else {
        ctx.fillRect(-8, -2.5, 6, 5);
        ctx.fillRect(2, -2.5, 6, 5);
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

// 灵签翻牌：牌背绘制（墨玉底 + 太极双鱼 + 四角卦位爻条）
function drawCardBack(cx, cy, w, h) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#12312d';
  rr(-w / 2, -h / 2, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = '#ebc878';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(235, 200, 120, 0.35)';
  ctx.lineWidth = 1;
  rr(-w / 2 + 7, -h / 2 + 7, w - 14, h - 14, 9);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(235, 200, 120, 0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(143, 216, 180, 0.75)';
  ctx.beginPath();
  ctx.arc(0, -17, 17, -Math.PI / 2, Math.PI / 2, true);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -17, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = '#0d2a26';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 17, 17, Math.PI / 2, -Math.PI / 2, true);
  ctx.fillStyle = 'rgba(201, 74, 52, 0.65)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 17, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = '#f3ead6';
  ctx.fill();
  ctx.strokeStyle = 'rgba(235, 200, 120, 0.5)';
  ctx.lineWidth = 1.5;
  for (const sy of [-1, 1]) {
    for (let b = 0; b < 3; b++) {
      const yy = sy * (h / 2 - 30 + b * 8);
      ctx.beginPath();
      ctx.moveTo(-12, yy);
      ctx.lineTo(12, yy);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// 阶位主色（d 允许为 null：摇签进行中占位用）
function topColOf(d) {
  return d && d.grade === '上上' ? '#ffd479' : d && d.grade === '上吉' ? '#8ef5b5' : d && d.grade === '中吉' ? '#cfe6d8' : '#9fb3ab';
}

// 牌面（翻转后）：居中版式：阶名 → 敕印 → 法门名 → 描述
// WX-V17：选中确认面板——改为「签条」样式，与小牌（方牌）明确区分，避免牌中套牌
function drawCardFace(d, revealP) {
  if (!d) return; // 防未选牌时读空
  const topCol = topColOf(d);
  const isBest = d.grade === '上上' && d.u && !d.u.evo;
  const bx = 72;
  const bw = W - 144; // 396
  const by = 490;
  const bh = 172;
  const cx = W / 2;
  ctx.save();
  // 弹性展开：从中线纵向撑开
  const sq = Math.max(0.04, revealP);
  ctx.translate(cx, by + bh / 2);
  ctx.scale(sq, 1);
  ctx.translate(-cx, -(by + bh / 2));

  // 签条底：顶部微亮的纸色，比弹窗卷轴明显浅一阶
  const g = ctx.createLinearGradient(0, by, 0, by + bh);
  g.addColorStop(0, 'rgba(38, 62, 62, 0.97)');
  g.addColorStop(1, 'rgba(22, 42, 44, 0.97)');
  ctx.fillStyle = g;
  rr(bx, by, bw, bh, 10);
  ctx.fill();
  // 外框：品级色 + 上上额外金光
  if (isBest) setShadow('#ffb04a', 16);
  ctx.strokeStyle = topCol;
  ctx.lineWidth = isBest ? 2.2 : 1.6;
  rr(bx, by, bw, bh, 10);
  ctx.stroke();
  setShadow('rgba(0,0,0,0)', 0); // 清阴影，避免后续文字被晕开

  // 左侧竖栏：品级（朱砂底白字）
  const tagW = 46;
  ctx.fillStyle = 'rgba(160, 52, 40, 0.85)';
  rr(bx + 8, by + 10, tagW, bh - 20, 6);
  ctx.fill();
  ctx.fillStyle = '#fff4e0';
  ctx.font = 'bold 18px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const gradeChars = d.grade.split('');
  gradeChars.forEach((ch, i) => {
    ctx.fillText(ch, bx + 8 + tagW / 2, by + bh / 2 - (gradeChars.length - 1) * 12 + i * 24);
  });

  // 右侧内容区
  const tx = bx + tagW + 24;
  ctx.textAlign = 'left';
  // 法门名（超长自动缩字号）
  ctx.fillStyle = '#f6ecd8';
  const rawName = d.u ? (d.u.evo ? `${d.u.name}·超武觉醒` : d.u.name) : '功德赐福';
  let nameSize = 22;
  ctx.font = `bold ${nameSize}px serif`;
  while (ctx.measureText(rawName).width > bw - tagW - 36 && nameSize > 14) {
    nameSize -= 1;
    ctx.font = `bold ${nameSize}px serif`;
  }
  ctx.fillText(rawName, tx, by + 34);

  // 标签
  ctx.fillStyle = '#ebc878';
  ctx.font = '12px serif';
  ctx.fillText(d.u ? `【${d.u.tag}】` : '【机缘】', tx, by + 54);

  // 描述（最多两行，底部留白绝不越界）
  ctx.fillStyle = '#cfe0d8';
  ctx.font = '13px serif';
  const descText = d.u
    ? d.grade === '上上' && !d.u.evo
      ? `${d.u.desc}（上上签 · 效果双倍）`
      : d.u.desc
    : `未感应法门，获得功德 +${d.merit} 安抚道心`;
  const descLines = wrapLines(descText, bw - tagW - 30, '13px serif');
  descLines.slice(0, 2).forEach((ln, li) => ctx.fillText(ln, tx, by + 82 + li * 20));

  // 底部：确认提示
  ctx.fillStyle = isBest ? '#ffcf7a' : 'rgba(159, 216, 192, 0.9)';
  ctx.font = '12px serif';
  ctx.fillText(isBest ? '上上灵签 · 受之双倍加持' : '受之可入阵 · 亦可改选他牌', tx, by + bh - 16);
  ctx.restore();
}

// 摇签翻牌：三张牌自动依次翻开 → 点选一张 → 受牌入阵
function drawLevelupModal() {
  drawOverlay(0.82);
  drawPanel(40, 110, W - 80, 700);
  ctx.fillStyle = 'rgba(235, 200, 120, 0.75)';
  ctx.font = '13px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('灵力攀升 · 八卦灵签', W / 2, 146);
  ctx.fillStyle = '#f3ead6';
  ctx.font = 'bold 30px serif';
  ctx.fillText('翻牌问道', W / 2, 184);
  // WX-V17.1：说清楚“为什么弹窗”，消除“怎么又翻了”的困惑
  ctx.fillStyle = 'rgba(235, 200, 120, 0.62)';
  ctx.font = '12px serif';
  ctx.fillText(`第 ${level} 层 · 集满 ${expNeed} 枚灵石可翻一次`, W / 2, 202);
  ctx.fillStyle = '#9fd8c0';
  ctx.font = '15px serif';
  ctx.fillText(divineHintText(), W / 2, 224);

  // 牌行下方：太极仪盘底纹 + 分隔细线（WX-V15 弹窗视觉统一）
  // WX-V17：选牌后该区域让给大牌面详情，仅未选时画仪盘
  if (divPickIndex < 0) drawBaguaGlyph(W / 2, 560, 96, 0.26);
  ctx.strokeStyle = 'rgba(235,200,120,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 130, 476);
  ctx.lineTo(W / 2 + 130, 476);
  ctx.stroke();

  if (tubeShakeT <= 0 && !divCards.length) shakeTube();
  const CARD_W = 132;
  const CARD_H = 190;
  const ROW_Y = 280; // WX-V11：下移避开标题区
  const CARD_GAP = 16;
  const ROW_X = (W - CARD_W * 3 - CARD_GAP * 2) / 2; // 三牌整行居中（原公式右牌溢出屏幕被裁）
  const CX = W / 2;
  const haveDiv = divCards.length === 3;
  // 摇签进行中（签文未出）时牌堆保持合拢背面；flip 动画一律以签文生成为起点，
  // 真机崩溃根因：pendingDivination 为 null 时 flipBase 仍被算成 1 → 读 .grade 抛错
  const fanP = haveDiv ? clamp((uiClock - pendingDivAt) / 0.3, 0, 1) : 0;
  const easeF = 1 - Math.pow(1 - fanP, 3);
  const flipBase = haveDiv ? clamp((uiClock - pendingDivAt - 0.3) / 0.5, 0, 1) : 0;
  const squeeze = Math.abs(Math.cos(Math.PI * flipBase));
  const spread = 38 + 58 * easeF;
  // WX-V17：翻牌动画刚完成时，兑现用户提前点下的“预约选牌”
  if (haveDiv && divQueuedPick >= 0 && flipBase >= 1) {
    const q = divQueuedPick;
    divQueuedPick = -1;
    if (q !== divPickIndex) {
      divPickIndex = q;
      pendingDivination = divCards[q];
      divPickT = uiClock;
      tone(560 + q * 80, 0.08, 'sine', 0.045);
      tone(1120 + q * 80, 0.14, 'triangle', 0.02);
    }
    // 若用户提前点了受牌入阵，选牌落实后立即兑现
    if (acceptQueued) {
      acceptQueued = false;
      acceptPickedCard();
    }
  }
  for (let i = 0; i < 3; i++) {
    const cxI = ROW_X + i * (CARD_W + CARD_GAP);
    const off = (i === 1 ? -10 : 8) * easeF; // 中牌微拱（原 ±30 竖向错落导致三牌文字行互相穿插）
    const yI = ROW_Y + off;
    const flipI = clamp(flipBase * 3 - i * 0.55, 0, 1);
    const sqI = flipI <= 0 ? 1 : Math.abs(Math.cos(Math.PI * flipI));
    const faceI = flipI > 0.5;
    ctx.save();
    // 选中态：呼吸金光 + pop 弹跳 + 金环冲 + 四芒星闪（WX-V11 点选特效）
    if (haveDiv && divPickIndex === i && flipBase >= 1) {
      const pickAge = uiClock - divPickT;
      const pop = 1 + 0.05 * Math.exp(-pickAge * 3);
      ctx.translate(cxI + CARD_W / 2, yI + CARD_H / 2 - 8);
      ctx.scale(1.05 * pop, 1.05 * pop);
      ctx.translate(-(cxI + CARD_W / 2), -(yI + CARD_H / 2 - 8));
      setShadow('#ffe48f', 16 + 6 * Math.sin(uiClock * 4));
      for (let ri = 0; ri < 3; ri++) {
        const rp = (pickAge * 1.6 - ri * 0.18) / 0.55;
        if (rp > 0 && rp < 1) {
          ctx.save();
          ctx.globalAlpha = (1 - rp) * 0.85;
          ctx.strokeStyle = '#ffe48f';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(cxI + CARD_W / 2, yI + CARD_H / 2, 58 + rp * 56, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
      if (pickAge < 0.28) {
        const sp = pickAge / 0.28;
        ctx.save();
        ctx.globalAlpha = 1 - sp;
        ctx.strokeStyle = '#fff3cf';
        ctx.lineWidth = 2;
        const fx = cxI + CARD_W / 2;
        const fy = yI + CARD_H / 2;
        const L0 = 34 + sp * 60;
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
          ctx.beginPath();
          ctx.moveTo(fx + dx * 22, fy + dy * 22);
          ctx.lineTo(fx + dx * L0, fy + dy * L0);
          ctx.stroke();
        });
        ctx.restore();
      }
    } else if (haveDiv && flipBase >= 1 && divPickIndex >= 0 && divPickIndex !== i) {
      ctx.globalAlpha = 0.45;
    }
    ctx.translate(cxI + CARD_W / 2, yI + CARD_H / 2);
    ctx.scale(Math.max(0.04, sqI), 1);
    ctx.translate(-(cxI + CARD_W / 2), -(yI + CARD_H / 2));
    if (!faceI) {
      drawCardBack(cxI + CARD_W / 2, yI + CARD_H / 2, CARD_W, CARD_H);
    } else {
      // 牌面：纸底 + 阶名 + 敕印 + 法门名（WX-V16：每张牌用自己的签文）
      const dc = divCards[i] || pendingDivination;
      ctx.fillStyle = 'rgba(243, 234, 214, 0.12)';
      rr(cxI, yI, CARD_W, CARD_H, 14);
      ctx.fill();
      ctx.strokeStyle = topColOf(dc);
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = topColOf(dc);
      ctx.font = 'bold 17px serif';
      ctx.fillText(`${dc.grade}签`, cxI + CARD_W / 2, yI + 32);
      ctx.save();
      ctx.translate(cxI + CARD_W / 2, yI + 78);
      if (dc.grade === '上上') setShadow('#ff9b4a', 12);
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(201, 74, 52, 0.22)';
      ctx.fill();
      ctx.strokeStyle = '#e05a3c';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#ffdca8';
      ctx.font = 'bold 22px serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('敕', 0, 1);
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#f3ead6';
      ctx.font = 'bold 18px serif';
      ctx.fillText(dc.u ? dc.u.name : '功德赐福', cxI + CARD_W / 2, yI + 134);
      ctx.fillStyle = '#ebc878';
      ctx.font = '12px serif';
      ctx.fillText(dc.u ? `【${dc.u.tag}】` : '【机缘】', cxI + CARD_W / 2, yI + 156);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#8fb8a8';
      ctx.font = '12px serif';
      // WX-V17.1：三牌都明确写出“点我”，消除“只能从左边点”的误解
      const picked = divPickIndex === i && flipBase >= 1;
      ctx.fillStyle = picked ? '#ffe48f' : '#8fb8a8';
      ctx.fillText(picked ? '✓ 已选' : '点选受此牌', cxI + CARD_W / 2, yI + 178);
    }
    ctx.restore();
    // 手牌热点
    hotspots.push({
      id: `pick:${i}`,
      x: cxI - 8,
      y: yI - 12 + uiShiftY, // 跟随拱形偏移，不再固定行顶
      w: CARD_W + 16,
      h: CARD_H + 24,
      disabled: false, // 翻牌中点击也给反馈（pickCard 内提示），不做硬屏蔽
    });
  }
  // 大牌面展示（点选后展开确认详情）
  // WX-V17：展开动画以“点选时刻 divPickT”为起点（原用 pendingDivAt+1.1，选牌后还要等 1.1 秒
  // 且 sq 最小 0.04 → 用户只看到一条 16px 细缝，误以为弹窗坏了）
  if (haveDiv && divPickIndex >= 0) {
    drawCardFace(pendingDivination, clamp((uiClock - divPickT) / 0.32, 0, 1));
  }
  // 签筒热点：仅在“尚未出签”时才热。
  // WX-V17.1 修复：该热点 x 210~330 / y 260~460 与中牌热点 x 196~344 / y 268~422 几乎完全重叠，
  // 且登记在手牌热点之后（findHit 从后往前找）→ 点中牌会命中 tube，
  // shakeTube() 见 divCards 已存在则静默 return，表现为“点中间那张牌没反应、只能从左边点”。
  if (!divCards.length) {
    hotspots.push({ id: 'tube', x: W / 2 - 60, y: 260 + uiShiftY, w: 120, h: 200, disabled: tubeShakeT > 0 });
  }

  if (haveDiv && flipBase >= 1) {
    // 受牌钮位置固定，不随广告位开关浮动：位置一变，硬编码点击坐标就会脱靶
    // （屏幕底部空出的 54px 是面板内边，观感上可接受）
    uiBtn('accept', 150, 704, 240, 52, '受牌入阵', { bg: '#c94a34', fg: '#fff7e2', border: '#ff9b7a', size: 21, radius: 14 });
  }
  // WX-V17：翻牌完成后兑现“预约受牌”（用户提前点了受牌，但没选牌则默认中牌）
  if (haveDiv && acceptQueued && flipBase >= 1) {
    acceptQueued = false;
    acceptPickedCard();
    return;
  }
  // WX-V17.7：广告入口未就绪时不画“再摇”按钮（否则是死按钮）
  if (adReady('divination')) {
    uiBtn('refresh', 150, 764, 240, 44, levelupRefreshed ? '本次进阶已再推演灵牌' : '观影再推演一次（秘卷）', {
      size: 15,
      disabled: levelupRefreshed || tubeShakeT > 0,
      bg: '#233036',
    });
  }
}

function drawChestModal() {
  drawOverlay(0.8);
  drawPanel(40, 120, W - 80, 620);
  ctx.fillStyle = 'rgba(235, 200, 120, 0.75)';
  ctx.font = '13px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('斩杀精英 · 天降玄赐', W / 2, 164);
  ctx.fillStyle = '#f3ead6';
  ctx.font = 'bold 30px serif';
  ctx.fillText('玄门宝匣', W / 2, 204);
  drawBaguaGlyph(W / 2, 640, 72, 0.2);

  const list = chestRewards.map((item) => ({ u: item.u, grade: item.grade }));
  list.push({ u: null, grade: '中吉' });
  list.forEach((item, i) => {
    const y = 240 + i * 118;
    const g = GRADE_DEFS[item.grade] || GRADE_DEFS['中吉'];
    ctx.save();
    ctx.fillStyle = 'rgba(235, 200, 120, 0.06)';
    rr(64, y, W - 128, 104, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(235, 200, 120, 0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(110, y + 52, 28, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(201, 74, 52, 0.3)';
    ctx.fill();
    ctx.strokeStyle = '#ebc878';
    ctx.stroke();
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 24px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.u ? item.u.glyph : '德', 110, y + 54);

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = item.grade === '上上' ? '#ffd479' : '#8ef5b5';
    ctx.font = 'bold 13px serif';
    ctx.fillText(`${item.grade}签`, 154, y + 36);
    ctx.fillStyle = '#f3ead6';
    ctx.font = 'bold 18px serif';
    ctx.fillText(item.u ? item.u.name + (item.u.evo ? '（超武觉醒）' : '') : '玄门功德赐福', 214, y + 36);
    ctx.fillStyle = '#b8c4c0';
    ctx.font = '12px serif';
    const dsc = item.u
      ? item.grade === '上上' && !item.u.evo
        ? `${item.u.desc}（上上签 · 效果双倍）`
        : item.u.desc
      : '本局功德 +100，灵气充盈';
    wrapLines(dsc, 330, '12px serif').slice(0, 2).forEach((ln, li) => {
      ctx.fillText(ln, 214, y + 62 + li * 18);
    });
    ctx.restore();
  });

  uiBtn('chestClose', 140, 620, 260, 56, '收下赐福', { bg: '#c94a34', fg: '#fff7e2', border: '#ff9b7a', size: 21 });
}

function drawReviveModal() {
  drawOverlay(0.84);
  drawPanel(50, 240, W - 100, 400);
  const free = canFreeRevive();
  const ad = adReady('revive');
  ctx.fillStyle = 'rgba(235, 200, 120, 0.75)';
  ctx.font = '13px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('道体垂危 · 一线生机', W / 2, 320);
  ctx.fillStyle = '#f3ead6';
  ctx.font = 'bold 30px serif';
  ctx.fillText(free ? '新手护道 · 可再战一次' : '是否逆天续命？', W / 2, 350);
  drawBaguaGlyph(W / 2, 560, 54, 0.18);
  ctx.fillStyle = '#b8c4c0';
  ctx.font = '14px serif';
  ctx.fillText(
    free ? '前 3 局新手护道：免观影复活一次，满血再战' : '每局可借玄门秘卷满血复生一次，并震退周围妖邪',
    W / 2, 388, 440);
  // 三个槽位位置恒定，不随可用性漂移（点击坐标不能脱靶）
  if (free) {
    uiBtn('reviveFree', 100, 420, 340, 58, '道体未散 · 满血再战', { bg: '#2f6b57', fg: '#fff7e2', border: '#7fd3ab', size: 21, radius: 14 });
  }
  if (ad) {
    uiBtn('reviveAd', 100, 490, 340, 58, '观影复活 · 满血再战', { bg: '#c94a34', fg: '#fff7e2', border: '#ff9b7a', size: 21, radius: 14 });
    // 宽幅兜底热区（先注册，精确按钮优先）——真机观影复活细按误差容错
    hotspots.push({ id: 'reviveAd', x: 80, y: 485 + uiShiftY, w: W - 160, h: 68 });
  }
  uiBtn('reviveSkip', 150, 562, 240, 48, '直接结算', { size: 18 });
}

function drawPauseModal() {
  drawOverlay(0.72);
  drawPanel(70, 250, W - 140, 400);
  ctx.fillStyle = 'rgba(235, 200, 120, 0.75)';
  ctx.font = '13px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('调息凝神 · 再战妖邪', W / 2, 306);
  ctx.fillStyle = '#f3ead6';
  ctx.font = 'bold 30px serif';
  ctx.fillText('暂歇片刻', W / 2, 338);
  // 宽幅兜底热区（先注册：findHit 倒序命中，后注册的精确按钮优先）——真机细按误差容错
  hotspots.push({ id: 'resume', x: W / 2 - 110, y: 330 + uiShiftY, w: 220, h: 100 });
  uiBtn('resume', 140, 372, 240, 56, '继续伏魔', { bg: '#c94a34', fg: '#fff7e2', border: '#ff9b7a', radius: 14 });
  uiBtn('sound', 140, 424, 240, 46, muted ? '音效 · 已静' : '音效 · 开', { size: 17 });
  uiBtn('pauseRestart', 140, 512, 240, 50, '重入此阵', { size: 19 });
  uiBtn('pauseHome', 140, 572, 240, 50, '返回山门', { size: 18 });
}

function drawResultModal() {
  const rv = resultView || { title: '本局结算', seal: '镇', text: '', totalEarned: score, timeText: formatTime(elapsed) };
  drawOverlay(0.85);
  drawPanel(36, 110, W - 72, 640);

  ctx.save();
  ctx.beginPath();
  ctx.arc(W / 2, 208, 46, 0, Math.PI * 2);
  ctx.fillStyle = rv.win ? 'rgba(107, 192, 160, 0.2)' : 'rgba(201, 74, 52, 0.25)';
  ctx.fill();
  ctx.strokeStyle = rv.win ? '#8ef5b5' : '#c94a34';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = rv.win ? '#ffe9b0' : '#ff9b7a';
  ctx.font = 'bold 40px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(rv.seal, W / 2, 208);
  ctx.restore();

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f3ead6';
  ctx.font = 'bold 32px serif';
  ctx.textAlign = 'center';
  ctx.fillText(rv.title, W / 2, 286);

  ctx.fillStyle = '#b8c4c0';
  ctx.font = '14px serif';
  wrapLines(rv.text, 400, '14px serif').slice(0, 4).forEach((ln, i) => {
    ctx.fillText(ln, W / 2, 320 + i * 22);
  });

  ctx.fillStyle = '#ebc878';
  ctx.font = 'bold 22px serif';
  ctx.fillText(`本局功德 +${rv.totalEarned}`, W / 2, 404);
  ctx.fillStyle = '#8aa8a0';
  ctx.font = '14px serif';
  ctx.fillText(`时长 ${rv.timeText} · 功德总池 ${pad4(save.merit)}`, W / 2, 436);

  if (!doubleClaimed && lastRunEarned > 0 && adReady('double')) {
    uiBtn('double', 85, 470, 370, 56, `观影领取双倍功德 (+${lastRunEarned})`, {
      bg: '#c98f32',
      fg: '#1c1206',
      border: '#ffd479',
      size: 19,
    });
    uiBtn('again', 150, 546, 240, 56, againLabel(rv), { bg: '#c94a34', fg: '#fff7e2', border: '#ff9b7a' });
    uiBtn('resultCultivate', 150, 612, 240, 48, '功德修炼', { size: 18 });
    uiBtn('home', 150, 670, 240, 46, '返回山门', { size: 17 });
  } else {
    uiBtn('again', 150, 490, 240, 56, againLabel(rv), { bg: '#c94a34', fg: '#fff7e2', border: '#ff9b7a' });
    uiBtn('resultCultivate', 150, 556, 240, 50, '功德修炼', { size: 19 });
    uiBtn('home', 150, 708, 240, 46, '返回山门', { size: 17 });
  }
}

// WX-V17.3：通关解锁后按钮文案要换 —— 否则「再入此阵」会让玩家以为要重打刚打完的关
function againLabel(rv) {
  if (rv && rv.nextName) return `前往${rv.nextName}`;
  return '再入此阵';
}

function drawBuildDiag() {
  ctx.save();
  vp.resetTransform(ctx);
  ctx.globalAlpha = state === 'playing' ? 0.4 : 0.78;
  ctx.fillStyle = '#ebc878';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`代码 ${BUILD_LABEL} 触${lastTouchDiag} 命${lastHitDiag}`, 10, vpH() - 12);
  ctx.restore();

  const keys = Object.keys(sprites);
  const ready = keys.filter((k) => spriteReady(k)).length;
  if (ready < keys.length) {
    ctx.save();
    ctx.fillStyle = 'rgba(6, 14, 18, 0.82)';
    ctx.fillRect(W - 172, 8, 164, 26);
    ctx.strokeStyle = '#c94a34';
    ctx.lineWidth = 1;
    ctx.strokeRect(W - 172, 8, 164, 26);
    ctx.fillStyle = '#ebc878';
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`贴图加载中 ${ready}/${keys.length}`, W - 162, 21);
    ctx.restore();
  }
}


// =========================================================
// 11. 触摸输入：UI 热点点击 + 悬浮摇杆
// =========================================================
function findHit(x, y) {
  for (let i = hotspots.length - 1; i >= 0; i--) {
    const h = hotspots[i];
    if (h.disabled) continue;
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
  }
  return null;
}

function releaseJoystick() {
  joystick.touchId = null;
  joystick.vec = { x: 0, y: 0 };
}

function handleAction(id) {
  if (id === 'sound') {
    muted = !muted;
    syncBgmState();
    if (!muted) tone(680, 0.08, 'sine', 0.04);
    return;
  }

  if (state === 'start') {
    if (uiScreen === 'home') {
      if (id.indexOf('stage:') === 0) {
        const sid = id.slice(6);
        const idx = STAGES.findIndex((s) => s.id === sid);
        if (idx >= 0 && isStageUnlocked(idx)) {
          save.selectedStage = sid;
          persistSave();
          activeStage = getCurrentStage();
          bgGradCache = { id: '', grad: null };
          tone(640, 0.06, 'sine', 0.035);
        } else {
          tone(220, 0.08, 'sawtooth', 0.03);
        }
      } else if (id === 'start') {
        resetRun();
      } else if (id === 'openCultivate') {
        uiScreen = 'cultivate';
        tone(520, 0.05, 'sine', 0.03);
      } else if (id === 'openRank') {
        uiScreen = 'rank';
        rankNoticeText = '';
        tone(520, 0.05, 'sine', 0.03);
      } else if (id === 'openLegal') {
        uiScreen = 'legal';
        tone(520, 0.05, 'sine', 0.03);
      }
    } else if (uiScreen === 'cultivate') {
      if (id.indexOf('talent:') === 0) buyTalent(id.slice(7));
      else if (id === 'cultBack') uiScreen = 'home';
    } else if (uiScreen === 'rank') {
      if (id === 'rankBack') uiScreen = 'home';
      else if (id === 'shareMerit') shareMeritCard();
    } else if (uiScreen === 'legal') {
      // 首启告知与山门回看共用同一颗按钮：点一下即记入存档，之后不再拦首屏
      if (id === 'legalBack') {
        save.noticeSeen = true;
        persistSave();
        uiScreen = 'home';
        tone(560, 0.05, 'sine', 0.03);
      }
    }
    return;
  }

  switch (state) {
    case 'playing':
      if (id === 'pause') togglePause();
      break;
    case 'levelup':
      if (id === 'tube') shakeTube();
      else if (id === 'accept') acceptPickedCard();
      else if (id.indexOf('pick:') === 0) pickCard(Number(id.slice(5)));
      else if (id === 'refresh') requestDivinationReroll();
      break;
    case 'chest':
      if (id === 'chestClose') closeChest();
      break;
    case 'revive':
      if (id === 'reviveFree') useFreeRevive();
      else if (id === 'reviveAd') requestRevive();
      else if (id === 'reviveSkip') finishGame(false);
      break;
    case 'paused':
      if (id === 'pause' || id === 'resume') togglePause();
      else if (id === 'pauseRestart') resetRun();
      else if (id === 'pauseHome') returnToStart();
      break;
    case 'ended':
      if (id === 'double') requestDoubleMerit();
      else if (id === 'again') resetRun();
      else if (id === 'resultCultivate') {
        state = 'start';
        uiScreen = 'cultivate';
        syncBgmState();
      } else if (id === 'home') {
        state = 'start';
        uiScreen = 'home';
        syncBgmState();
      }
      break;
  }
}

function applyRevive(banner) {
  hasRevived = true;
  player.hp = player.maxHp;
  player.invuln = 1.4;
  enemies.forEach((e) => {
    if (e.kind !== 'boss') {
      knockbackEnemy(e, player.x, player.y, 52);
      e.hp -= 150;
      e.hit = 0.18;
    }
  });
  enemies = enemies.filter((e) => e.hp > 0);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    particles.push({ x: player.x, y: player.y, vx: Math.cos(a) * 240, vy: Math.sin(a) * 240, life: 0.7, color: '#ffe9b0', size: 3.4 });
  }
  shake = 9;
  comboBannerText = banner || '玄门秘卷 · 道体重生！';
  comboBannerTimer = 1.9;
  state = 'playing';
  syncBgmState();
  playSfx('levelup', 520, 0.14);
}

// WX-V17.5：广告未真实看完时必须给玩家一个明确交代，
// 旧版只管 if (ok)，失败时按钮点下去毫无反应，玩家会当成卡死。
const AD_FAIL_TEXT = '未完整观看，奖励未发放';
function noticeAdNotRewarded() {
  showComboBanner(AD_FAIL_TEXT);
  tone(220, 0.12, 'sine', 0.03);
}

function requestRevive() {
  showRewardedAd('revive').then((ok) => {
    if (ok) applyRevive();
    else noticeAdNotRewarded();
  });
}

// 新手护道：消耗一次免费复活额度并满血复生（不涉广告、不看视频）
function useFreeRevive() {
  if (!canFreeRevive()) { finishGame(false); return; }
  save.freeReviveUsed = (save.freeReviveUsed || 0) + 1;
  persistSave();
  applyRevive('道体未散 · 新手护道');
}

function requestDivinationReroll() {
  if (levelupRefreshed || tubeShakeT > 0 || state !== 'levelup') return;
  showRewardedAd('divination').then((ok) => {
    if (!ok) {
      if (state === 'levelup') noticeAdNotRewarded();
      return;
    }
    if (state !== 'levelup') return;
    levelupRefreshed = true;
    resetDivinationUI();
    shakeTube();
    tone(760, 0.08, 'sine', 0.04);
  });
}

function requestDoubleMerit() {
  if (doubleClaimed || lastRunEarned <= 0 || state !== 'ended') return;
  const amount = lastRunEarned;
  showRewardedAd('double').then((ok) => {
    if (!ok) {
      if (state === 'ended') noticeAdNotRewarded();
      return;
    }
    if (state !== 'ended') return;
    doubleClaimed = true;
    save.merit += amount;
    persistSave();
    lastRunEarned = 0;
    if (resultView) {
      resultView.text = `${resultView.text}\n已领取双倍功德 +${amount}`;
    }
    tone(880, 0.12, 'sine', 0.05);
  });
}

// —— 屏显触摸诊断：真机无法看控制台，把最近一次触摸画在屏上 ——
let lastTouchDiag = '无';
let lastHitDiag = '无';

function onTouchStart(e) {
  try {
    const touches = (e && e.touches) || [];
    if (touches.length === 0) {
      lastTouchDiag = '空touches';
      return;
    }
    const t = touches[0];
    lastTouchDiag = `${Math.round(t.clientX)},${Math.round(t.clientY)}`;
    const p = vp.toLogical(t.clientX, t.clientY);
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      lastTouchDiag += ' 非有限值';
      return;
    }

    const hit = findHit(p.x, p.y);
    lastHitDiag = hit ? hit.id : `(${Math.round(p.x)},${Math.round(p.y)})`;
    if (hit) {
      handleAction(hit.id);
      return;
    }

  if (state === 'playing' && joystick.touchId === null) {
    joystick.touchId = t.identifier !== undefined ? t.identifier : 0;
    // 悬浮摇杆：全屏任意位置按下即生成（屏幕上下安全区除外）
    joystick.originX = clamp(p.x, 60, W - 60);
    joystick.originY = clamp(p.y, 120, vpH() - 70);
    joystick.knobX = joystick.originX;
    joystick.knobY = joystick.originY;
    joystick.vec = { x: 0, y: 0 };
    tone(360, 0.03, 'sine', 0.02);
  }
  } catch (err) {
    lastTouchDiag = `ERR ${(err && err.message) || err}`;
  }
}

function updateJoystickVec(px, py) {
  const dx = px - joystick.originX;
  const dy = py - joystick.originY;
  const len = Math.hypot(dx, dy);
  if (len < JOY_DEAD) {
    joystick.vec = { x: 0, y: 0 };
    return;
  }
  const mag = Math.min(len, JOY_MAX);
  const nx = dx / len;
  const ny = dy / len;
  joystick.knobX = joystick.originX + nx * mag;
  joystick.knobY = joystick.originY + ny * mag;
  const amp = mag / JOY_MAX;
  joystick.vec = { x: nx * amp, y: ny * amp };
}

function onTouchMove(e) {
  if (joystick.touchId === null) return;
  const touches = (e && e.touches) || [];
  for (let i = 0; i < touches.length; i++) {
    const t = touches[i];
    const tid = t.identifier !== undefined ? t.identifier : 0;
    if (tid !== joystick.touchId) continue;
    const p = vp.toLogical(t.clientX, t.clientY);
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    updateJoystickVec(p.x, p.y);
    return;
  }
}

function onTouchEnd(e) {
  if (joystick.touchId === null) return;
  const changed = (e && (e.changedTouches || e.touches)) || [];
  if (changed.length === 0) {
    releaseJoystick();
    return;
  }
  for (let i = 0; i < changed.length; i++) {
    const t = changed[i];
    const tid = t.identifier !== undefined ? t.identifier : 0;
    if (tid === joystick.touchId) {
      releaseJoystick();
      return;
    }
  }
}

if (typeof wx.onError === 'function') {
  wx.onError((msg) => {
    fatalErr = String(msg);
    try {
      drawFatal(fatalErr);
    } catch (_) {}
  });
}

if (typeof wx.onTouchStart === 'function') wx.onTouchStart(onTouchStart);
if (typeof wx.onTouchMove === 'function') wx.onTouchMove(onTouchMove);
if (typeof wx.onTouchEnd === 'function') wx.onTouchEnd(onTouchEnd);
if (typeof wx.onTouchCancel === 'function') wx.onTouchCancel(onTouchEnd);

// =========================================================
// 12. 流程控制 / 主循环 / 生命周期
// =========================================================
function resetRun() {
  decorSeedTick += 1;
  activeStage = getCurrentStage();
  bgGradCache = { id: '', grad: null };

  const bonusAtk = (save.talents.attack || 0) * 6;
  const bonusHp = (save.talents.hp || 0) * 14;
  const bonusSpd = (save.talents.speed || 0) * 7;

  Object.assign(player, {
    x: WORLD_W / 2,
    y: WORLD_H / 2,
    r: 15,
    hp: 100 + bonusHp,
    maxHp: 100 + bonusHp,
    speed: 172 + bonusSpd,
    damage: 20 + bonusAtk,
    crit: 0.06 + (save.talents.crit || 0) * 0.02,
    interval: 0.42,
    cool: 0,
    count: 1,
    // WX-V17.3：三清符计数也必须在开局清零，否则上一局攒的会漏进下一局
    // （它只是记录层数用于技能栏与超武解锁判定，漏过来会让新局一开始就带三清符）
    sanqing: 0,
    lightning: 0,
    fireRain: 0,
    bagua: 0,
    paper: 0,
    blade: 0,
    invuln: 1,
    facing: 1,
    walkAnim: 0,
    moving: false,
    magnetRange: 95,
    evoThunder: false,
    evoSword: false,
    evoFire: false,
  });

  pendingUpgradeStack = [];
  lastRunUpgrades = [];
  score = 0;
  level = 1;
  exp = 0;
  expNeed = isNewbieRun() ? 5 : 7;
  lvGraceUntil = 0; // WX-V17.1：新局清除受牌缓冲区
  lastDivAcceptAt = 0; // WX-V17.5：新局清除翻牌间隔起点
  combo = 0;
  comboTimer = 0;
  lastComboMilestone = 0;
  elapsed = 0;
  spawnClock = 0.6;
  bossSpawned = false;
  endlessWave = 0;
  endlessBossClock = 8;
  endlessWaveClock = 0;
  spawnAccel = isNewbieRun() ? 0.7 : 1;
  enemies = [];
  shots = [];
  enemyShots = [];
  gems = [];
  pickups = [];
  particles = [];
  floatTexts = [];
  lightningFx = [];
  skillFx = [];
  warnings = [];
  wisps.length = 0;
  hitFx.length = 0;
  sceneryFx.length = 0;
  worldDecor.length = 0;
  comboBannerText = '';
  comboBannerTimer = 0;
  hasRevived = false;
  doubleClaimed = false;
  lastRunEarned = 0;
  resultView = null;
  chestRewards = [];
  hintTimer = 7;
  shake = 0;
  nanFixes = 0;
  warnPeak = 0;

  resetDivinationUI();
  generateDecor();
  resetCameraToCenter();
  camX.v = clamp(player.x - W / 2, 0, WORLD_W - W);
  camY.v = clamp(player.y - vpH() / 2, 0, WORLD_H - vpH());
  releaseJoystick();
  state = 'playing';
  uiScreen = 'home';
  syncBgmState();
  playSfx('cast', 660, 0.12);
}

function togglePause() {
  if (state === 'playing') {
    state = 'paused';
    releaseJoystick();
  } else if (state === 'paused') {
    state = 'playing';
  }
  syncBgmState();
  tone(420, 0.05, 'sine', 0.03);
}

function returnToStart() {
  state = 'start';
  uiScreen = 'home';
  releaseJoystick();
  resultView = null;
  chestRewards = [];
  resetDivinationUI();
  syncBgmState();
}

// —— 屏显错误诊断（真机无 DevTools 时可见）——
let fatalErr = '';
function drawFatal(errText) {
  vp.resetTransform(ctx);
  ctx.fillStyle = '#060e12';
  ctx.fillRect(0, 0, W, vpH());
  ctx.fillStyle = '#c94a34';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`运行出错 ${BUILD_LABEL}`, 20, 30);
  ctx.font = '12px monospace';
  ctx.fillStyle = '#ebc878';
  const lines = String(errText || '').split('\n');
  let y = 70;
  for (let i = 0; i < lines.length && y < vpH() - 20; i++) {
    ctx.fillText(lines[i].slice(0, 46), 20, y);
    y += 16;
  }
}

function loop(now) {
  // 主循环保护：update/render 抛错时屏显诊断，停帧后自动重试
  try {
    const t = Number.isFinite(now) ? now : Date.now();
    let dt = (t - lastTime) / 1000;
    lastTime = t;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05;

    uiClock += dt; // UI 时钟：弹窗态也推进（elapsed 在弹窗态冻结）
    update(dt);
    render();

    perfClock += dt;
    perfAcc += dt;
    perfN += 1;
    if (perfClock >= 3 && perfN > 0) {
      USE_SHADOW = perfAcc / perfN < 0.03;
      perfClock = 0;
      perfAcc = 0;
      perfN = 0;
    }
  } catch (err) {
    lastTime = Date.now();
    fatalErr = `${err && err.message ? err.message : String(err)}\n${err && err.stack ? err.stack : ''}`;
    try {
      drawFatal(fatalErr);
    } catch (_) {}
  }

  requestAnimationFrame(loop);
}

if (typeof wx.onHide === 'function') {
  wx.onHide(() => {
    try {
      bgm.pause();
    } catch (_) {}
    if (state === 'playing') {
      state = 'paused';
      releaseJoystick();
    }
  });
}
if (typeof wx.onShow === 'function') {
  wx.onShow(() => {
    lastTime = Date.now();
    syncBgmState();
  });
}
// =========================================================
// 分享卡片（WX-V17.5）
// 旧版只有一个标题：默认截屏做卡（竖屏割草游戏截屏几乎不可读）、没有 query
// （无法做邀请归因）、也没接朋友圈。小游戏冷启动基本全靠分享裂变，
// 5:4 分享卡是转化率最集中的改进点。
// =========================================================
const SHARE_IMAGE = 'assets/share_card.jpg';
const SHARE_TITLE_BASE = '桃木剑下 · 太乙伏魔录青岚守夜';

// 启动参数归因（WX-V17.5）：从分享卡进来时读 query，
// 供 shareQuery 往下传，也便于后续接「好友同阵」。
let shareEntry = { from: '', stage: '' };
function readLaunchQuery() {
  try {
    if (typeof wx.getLaunchOptionsSync !== 'function') return;
    const opt = wx.getLaunchOptionsSync();
    const q = (opt && opt.query) || {};
    shareEntry = { from: q.from || '', stage: q.stage || '' };
  } catch (_) {
    shareEntry = { from: '', stage: '' };
  }
}
readLaunchQuery();

// 分享卡文案跟随进度变：已在打第二关的人，卡片就不该还像新游戏。
function shareTitle() {
  const cleared = (save.clearedStages || []).length;
  const best = Math.max(save.bestScore || 0, 0);
  if (best >= 3000) return `${SHARE_TITLE_BASE} · 单局 ${best} 功德`;
  if (cleared >= 2) return `${SHARE_TITLE_BASE} · 已镇压 ${cleared} 阵`;
  if (cleared >= 1) return `${SHARE_TITLE_BASE} · 已破青岚山`;
  return SHARE_TITLE_BASE;
}

// 邀请归因：带上来源与关卡，后续接「好友同阵」时可直接读。
function shareQuery() {
  const stage = (activeStage && activeStage.id) || save.selectedStage || 'qinglan';
  const from = shareEntry.from ? 'share' : 'menu';
  return `from=${from}&stage=${stage}`;
}

function shareCard() {
  return { title: shareTitle(), imageUrl: SHARE_IMAGE, query: shareQuery() };
}

// 战功阁「分享战功」（WX-V18.0）：与右上角「···」走同一张卡，标题换成邀人语气。
// 小游戏冷启动几乎全靠分享，一个明显的按钮比让玩家自己找「···」转化率高得多。
function meritShareTitle() {
  const best = Math.max(save.bestScore || 0, 0);
  if (best > 0) return `${SHARE_TITLE_BASE} · 我单局 ${best} 功德，来同阵`;
  return `${SHARE_TITLE_BASE} · 组个同道一起伏魔`;
}

function shareMeritCard() {
  let ok = false;
  try {
    if (typeof wx.shareAppMessage === 'function') {
      wx.shareAppMessage({ title: meritShareTitle(), imageUrl: SHARE_IMAGE, query: shareQuery() });
      ok = true;
    }
  } catch (_) {
    ok = false;
  }
  rankNoticeText = ok ? '已唤起分享 · 好友点开即入同阵' : '当前环境不支持分享，请用右上角「···」';
  rankNoticeAt = uiClock;
  if (ok) tone(660, 0.07, 'sine', 0.04);
}

if (typeof wx.showShareMenu === 'function') {
  try { wx.showShareMenu({ withShareTicket: false, menus: ['shareAppMessage', 'shareTimeline'] }); } catch (_) {}
}
if (typeof wx.onShareAppMessage === 'function') {
  wx.onShareAppMessage(() => shareCard());
}
if (typeof wx.onShareTimeline === 'function') {
  // 朋友圈单页模式：只能用 title + query + imageUrl，不能带 path
  wx.onShareTimeline(() => ({ title: shareTitle(), query: shareQuery(), imageUrl: SHARE_IMAGE }));
}

// =========================================================
// 13. Playtest 快照（与 web 版同形，供自动化验收）
// =========================================================
globalThis.__OHMYGAME_PLAYTEST__ = {
  snapshot: () => ({
    build: BUILD_LABEL,
    state,
    uiScreen,
    stage: activeStage.id,
    stageIndex: STAGES.findIndex((s) => s.id === activeStage.id),
    elapsed: Math.round(elapsed * 10) / 10,
    score,
    level,
    exp,
    expNeed,
    combo,
    comboMax: comboPeak,
    hp: Math.ceil(player.hp),
    maxHp: player.maxHp,
    meritPool: save.merit,
    bestScore: save.bestScore,
    talents: Object.assign({}, save.talents),
    clearedStages: save.clearedStages.slice(),
    endlessBest: save.endlessBest || 0,
    endlessWave: isEndlessRun() ? endlessWave + 1 : null,
    bossActive: enemies.some((e) => e.kind === 'boss'),
    enemies: enemies.length,
    elites: enemies.filter((e) => e.elite).length,
    gems: gems.length,
    pickups: pickups.map((p) => p.kind),
    shots: shots.length,
    warnings: warnings.length,
    hasRevived,
    doubleClaimed,
    freeReviveUsed: save.freeReviveUsed || 0,
    canFreeRevive: canFreeRevive(),
    rankNotice: rankNoticeLive() ? rankNoticeText : '',
    evos: { thunder: player.evoThunder, sword: player.evoSword, fire: player.evoFire },
    upgrades: { count: player.count, lightning: player.lightning, fireRain: player.fireRain, bagua: player.bagua, paper: player.paper, blade: player.blade },
    camera: { x: Math.round(camX.v), y: Math.round(camY.v) },
    playerPos: { x: player.x, y: player.y },
    world: { w: WORLD_W, h: WORLD_H, decor: worldDecor.length },
    spritesLoaded: Object.keys(sprites).filter((k) => spriteReady(k)).length,
    spritesTotal: Object.keys(sprites).length,
    nanFixes,
    joystick: { active: joystick.touchId !== null, vec: { x: joystick.vec.x, y: joystick.vec.y } },
    pendingDiv: divCards.length > 0,
    divPick: divPickIndex,
    uiClock: Math.round(uiClock * 100) / 100, // 调试：UI 时钟
    pendingDivAt: Math.round(pendingDivAt * 100) / 100, // 调试：摇签动画起点
    flipDone: Math.round(clamp((uiClock - pendingDivAt - 0.3) / 0.5, 0, 1) * 100) / 100, // 调试：翻牌完成度
    lvGrace: Math.max(0, Math.round((lvGraceUntil - uiClock) * 100) / 100), // 调试：受牌缓冲区剩余秒数
    divGap: Math.max(0, Math.round((lastDivAcceptAt + DIV_MIN_GAP - uiClock) * 100) / 100), // 调试：翻牌硬间隔剩余秒数
    divGrades: divCards.map((c) => c.grade),
    divNames: divCards.map((c) => (c.u ? c.u.name : '功德赐福')),
    // WX-V17.8：合规——适龄等级（必须与 MP 后台所选等级一致）
    ageRating: AGE_RATING,
    noticeSeen: Boolean(save.noticeSeen),
    hitDiag: lastHitDiag, // 调试：最近一次命中的热点 id（或落点坐标）
    touchDiag: lastTouchDiag,
    shake: Math.round(shake * 10) / 10,
    // WX-V17.2：顶部安全区与底部技能栏（真机适配回归点）
    hudTop: Math.round(HUD_TOP * 10) / 10,
    bannerY: Math.round(comboBannerY * 10) / 10, // WX-V17.5：连斩播报位置
    hudRight: Math.round(HUD_RIGHT * 10) / 10,
    safeTop: Math.round(vp.safeTop * 10) / 10,
    capsuleBottom: vp.capsule ? Math.round(vp.capsule.bottom * 10) / 10 : null,
    bottomBar: (() => {
      const sk = skillBarData();
      const bf = buffBarData();
      return {
        skills: sk.length,
        evo: sk.filter((c) => c.evo).length,
        buffs: bf.length,
        y: Math.round(vpH() - 8 - SKILL_SLOT - 12),
      };
    })(),
  }),
  debug: {
    finishGame,
    get expNeed() { return expNeed; },
    get pendingDiv() { return divCards.length > 0; },
    hotspotList: () => hotspots.map((h) => ({ id: h.id, x: h.x, y: h.y, w: h.w, h: h.h })),
    get activeStage() { return activeStage; },
    get resultView() { return resultView; }, // WX-V17.3：供测试校对结算文案
    resetRun,
    gainExp,
    pickCard,
    acceptPickedCard,
    showBanner: showComboBanner,
    // WX-V17.5：未发奖提示文案，供测试校对
    get adFailText() { return AD_FAIL_TEXT; },
    // WX-V17.7：广告位是否已配置真实 adunit（占位值时三个入口全部隐藏）
    adReady,
    // WX-V17.9：新手护道免费复活额度与可用性
    get freeReviveUsed() { return save.freeReviveUsed || 0; },
    canFreeRevive: () => canFreeRevive(),
    // WX-V18.0：战功阁分享（smoke 校对标题与提示，不真发）
    meritShare: () => ({ title: meritShareTitle(), imageUrl: SHARE_IMAGE, query: shareQuery() }),
    shareMeritCard,
    // WX-V17.8：合规文案，供 smoke 逐字校对（忠告一个字都不能改）
    get ageRating() { return AGE_RATING; },
    legalText: () => ({
      age: AGE_RATING,
      health: HEALTH_ADVICE.slice(),
      ageNotice: AGE_NOTICE.slice(),
      privacy: PRIVACY_NOTICE.slice(),
    }),
    // WX-V17.5：测试专用——清除翻牌门槛，否则受牌后的 DIV_MIN_GAP 会把后续 gainExp 全拦下
    clearDivGate: () => { lastDivAcceptAt = -999; lvGraceUntil = 0; },
    damagePlayer,
    spawnPickup,
    applyRevive,
    handleAction,
    returnToStart,
    togglePause,
    player,
    enemies,
    save,
    get shake() { return shake; },
    set shake(v) { shake = v; },
  },
};

requestAnimationFrame(loop);
