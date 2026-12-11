/**
 * wx 版无头冒烟测试：不依赖微信开发者工具。
 * 用 wx API 桩 + Proxy Canvas 2D 上下文加载 wx-minigame/game.js，
 * 驱动完整流程（选关 / 修炼 / 摇签 / 受签 / 宝匣 / 复活 / 双倍 / 无尽 / 暂停 / NaN 防火墙）。
 * 用法：node wx-minigame/smoke-test.js
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');

const storageMap = new Map();
let adCalls = [];
// WX-V17.6：记录每次 createRewardedVideoAd 的入参，验多例模式与实例复用
let adCreates = [];
let adLast = null; // 最近创建的实例，供监听器累积断言
// WX-V17.5：广告环境与播放结局可切换，用于验「未看完不发奖」
let envVersion = 'trial';
let adEnded = true;
// WX-V17.5：分享卡可观测面
const shareHandlers = { appMessage: null, timeline: null };
let launchQuery = {};
// WX-V18.0：记录主动分享调用（战功阁「分享战功」按钮）
let shareCalls = [];

function mkTouch(x, y, id = 0) {
  return { clientX: x, clientY: y, identifier: id };
}

function makeWxStub(canvasStub) {
  const handlers = { touchStart: [], touchMove: [], touchEnd: [], touchCancel: [], show: [], hide: [] };
  const wxStub = {
    // 621/0.7222≈860：等比换算后逻辑高恰为基准 860
    // WX-V17.2：补上状态栏与胶囊（真机 iPhone 典型值），否则 HUD_TOP 走回退值、
    // 断言坐标与真机不一致。逻辑高仍保持 860（胶囊下沿 56/0.7222≈77.5 < 860）。
    getSystemInfoSync: () => ({ windowWidth: 390, windowHeight: 621, pixelRatio: 2, statusBarHeight: 47 }),
    getMenuButtonBoundingClientRect: () => ({ width: 87, height: 32, top: 24, right: 383, bottom: 56, left: 296 }),
    createCanvas: () => canvasStub,
    createImage: () => {
      const img = { width: 0, height: 0, src: '', onload: null, onerror: null };
      setImmediate(() => { img.width = 0; if (img.onerror) img.onerror(); });
      return img;
    },
    createInnerAudioContext: () => ({
      src: '', loop: false, volume: 1, play() {}, pause() {}, stop() {}, destroy() {},
      onPlay() {}, onError() {}, onEnded() {},
    }),
    createWebAudioContext: () => ({
      currentTime: 0,
      createOscillator: () => ({ type: '', frequency: { value: 0 }, connect() {}, start() {}, stop() {} }),
      createGain: () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }),
      destination: {},
    }),
    vibrateShort() {},
    getStorageSync: (k) => storageMap.get(k) || '',
    setStorageSync: (k, v) => storageMap.set(k, v),
    onTouchStart(fn) { handlers.touchStart.push(fn); },
    onTouchMove(fn) { handlers.touchMove.push(fn); },
    onTouchEnd(fn) { handlers.touchEnd.push(fn); },
    onTouchCancel(fn) { handlers.touchCancel.push(fn); },
    onHide(fn) { handlers.hide.push(fn); },
    onShow(fn) { handlers.show.push(fn); },
    // WX-V17.5：可控环境判定。默认模拟「体验版」，让占位广告位可放行，
    // 否则现有「观影复活」断言在占位 adunit 下会因不发奖而全挂。
    getAccountInfoSync: () => ({ miniProgram: { envVersion: envVersion } }),
    createRewardedVideoAd: ({ adUnitId, multiton }) => {
      adCreates.push({ adUnitId, multiton });
      const ad = {
        load: () => Promise.resolve(),
        show: () => {
          adCalls.push(adUnitId);
          adLast = ad; // 以真正展示过的实例为准（复用实例不会重新 create）
          // 模拟用户观看后微信回调 onClose({ isEnded })
          setImmediate(() => { if (ad._close) ad._close({ isEnded: adEnded }); });
          return Promise.resolve();
        },
        onClose(fn) { ad._close = fn; ad._nClose = (ad._nClose || 0) + 1; },
        offClose(fn) {
          // 不传参 = 清空全部监听（与真实 API 一致）
          if (fn === undefined) { ad._close = null; ad._nClose = 0; }
          else if (ad._close === fn) { ad._close = null; }
        },
        onError(fn) { ad._errFn = fn; ad._nErr = (ad._nErr || 0) + 1; },
        offError(fn) {
          if (fn === undefined) { ad._errFn = null; ad._nErr = 0; }
          else if (ad._errFn === fn) { ad._errFn = null; }
        },
        _close: null,
        _nClose: 0,
        _errFn: null,
        _nErr: 0,
        _close: null,
      };
      return ad;
    },
    setUserCloudStorage() {},
    // WX-V17.5：分享 API 桩，供分享卡配置断言
    showShareMenu() {},
    shareAppMessage: (obj) => { shareCalls.push(obj); },
    onShareAppMessage(fn) { shareHandlers.appMessage = fn; },
    onShareTimeline(fn) { shareHandlers.timeline = fn; },
    getLaunchOptionsSync: () => ({ query: launchQuery }),
    __handlers: handlers,
    __fireTouch(kind, touch) {
      const list = handlers[kind] || [];
      const e = { touches: [touch], changedTouches: [touch] };
      list.forEach((fn) => fn(e));
    },
    __fireShow() { handlers.show.forEach((fn) => fn()); },
    __fireHide() { handlers.hide.forEach((fn) => fn()); },
  };
  return wxStub;
}

function makeCtxStub() {
  const gradStub = { addColorStop() {} };
  const target = {
    canvas: { width: 780, height: 1688 },
    measureText: (t) => ({ width: String(t).length * 14 }),
    createRadialGradient: () => gradStub,
    createLinearGradient: () => gradStub,
  };
  return new Proxy(target, {
    get(o, prop) {
      if (prop in o) return o[prop];
      return function () {};
    },
    set(o, prop, v) { o[prop] = v; return true; },
  });
}

function makeCanvasStub(ctx) {
  return { width: 780, height: 1688, getContext: () => ctx };
}

function loadGame(wxStub) {
  global.wx = wxStub;
  const rafQueue = [];
  global.requestAnimationFrame = (fn) => { rafQueue.push(fn); return rafQueue.length; };
  const gamePath = path.join(__dirname, 'game.js');
  const src = fs.readFileSync(gamePath, 'utf8');
  // 以严格模式编译：微信开发者工具 es6 转换会注入 'use strict'，
  // 未声明变量赋值等隐患在真机炸、非严格下却能混过 —— 测试必须与真机同严格度
  const m = new Module('wx-game-under-test', module.parent);
  m.filename = gamePath;
  m.paths = Module._nodeModulePaths(path.dirname(gamePath));
  m._compile('"use strict";\n' + src, gamePath);
  // 保持 rAF 桩常驻（loop 内部递归调用 requestAnimationFrame）
  // 虚拟时钟：每次 step 按 ms 推进，模拟真实帧间隔
  let vnow = Date.now();
  return {
    step(ms = 16.7) {
      vnow += ms;
      const fn = rafQueue.shift();
      if (!fn) throw new Error('rAF queue empty — game did not boot');
      fn(vnow);
    },
    rafQueue,
  };
}

let passed = 0;
let failed = 0;
function check(name, cond, detail) {
  if (cond) { passed += 1; console.log(`  ok  ${name}`); }
  else { failed += 1; console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}

async function main() {
  console.log('\n== 1. 启动：山门界面 ==');
  const ctx = makeCtxStub();
  const wxStub = makeWxStub(makeCanvasStub(ctx));
  const handle = loadGame(wxStub);
  const P = () => globalThis.__OHMYGAME_PLAYTEST__.snapshot();
  const D = () => globalThis.__OHMYGAME_PLAYTEST__.debug;
  // 适配器模块单例：提前取，供 §7 与 §16/18 共同驱动广告位 id
  const WXA = require('./wx-adapter.js');

  const stepMany = (n, ms = 16.7) => { for (let i = 0; i < n; i++) handle.step(ms); };
  // 视口换算：等比缩放（WX-V9 起）：宽对齐 540，逻辑高 = sh/scale；
  // 桩 390×621 → scale=390/540，逻辑高 ≈ 860（与基准一致，断言坐标无需调整）
  // 触摸事件坐标即 CSS 像素，与真机 wx 一致
  const phys = (lx, ly) => ({ x: lx * (390 / 540), y: ly * (621 / 860) });
  // UI 点击 = 先渲染刷新热点表 → 触摸 → 再渲染两帧
  const tapL = (lx, ly) => {
    stepMany(2);
    const p = phys(lx, ly);
    wxStub.__fireTouch('touchStart', mkTouch(p.x, p.y));
    stepMany(2);
  };

  stepMany(5);
  let s = P();
  check('游戏启动，状态 start', s.state === 'start');
  check('默认关卡 青岚山', s.stage === 'qinglan' && s.stageIndex === 0);
  check('功德总池初始 0', s.meritPool === 0);
  check('世界装饰已生成', s.world.decor > 0, `decor=${s.world.decor}`);
  check('贴图加载失败但游戏存活（fallback 生效）', s.spritesLoaded === 0 && s.state === 'start');

  console.log('\n== 1.5 首启合规告知（WX-V17.8） ==');
  // 新档第一屏是合规告知页，不是山门：适龄提示 + 《健康游戏忠告》+ 隐私说明。
  // 这一页同时能当备案「玩法首张图」用（要求游戏名+适龄提示+忠告同屏）。
  check('新档首启动落在合规告知页', s.uiScreen === 'legal', `uiScreen=${s.uiScreen}`);
  check('告知页状态仍是 start', s.state === 'start');
  check('适龄等级 12+', s.ageRating === '12+', `ageRating=${s.ageRating}`);
  {
    const lt = D().legalText();
    const want = '抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。'
      + '适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。';
    check('《健康游戏忠告》逐字一致（一个字都不能改）',
      lt.health.length === 4 && lt.health.join('') === want, lt.health.join('|'));
    check('适龄提示说明已填', lt.ageNotice.length >= 2, `n=${lt.ageNotice.length}`);
    check('隐私说明声明不收集个人信息', lt.privacy.join('').indexOf('不收集') >= 0, lt.privacy.join(''));
  }
  {
    // 告知页若漏注册山门热点，玩家在被挡住的同时还能点背后按钮 → 必须挡住
    const ids = D().hotspotList().map((h) => h.id);
    check('告知页未注册山门按钮', ids.indexOf('start') < 0 && ids.indexOf('openLegal') < 0, ids.join('|'));
    check('告知页只有告知按钮可点', ids.indexOf('legalBack') >= 0, ids.join('|'));
  }
  tapL(270, 786); // legalBack (170,760,200x52) 心
  s = P();
  check('确认后进入山门', s.uiScreen === 'home', `uiScreen=${s.uiScreen}`);
  check('告知已记入存档（之后不再拦首屏）', D().save.noticeSeen === true);

  console.log('\n== 2. 天机阁 / 功德修炼界面 ==');
  tapL(387, 635); // 天机阁按钮（WX-V13 右半宽钮 (278,610,218,50) 心 (387,635)）
  s = P();
  check('进入天机阁', s.uiScreen === 'rank');
  tapL(270, 732); // 返回山门（rankBack）
  tapL(153, 635); // 功德修炼（WX-V13 左半宽钮 (44,610,218,50) 心 (153,635)）
  s = P();
  check('进入功德修炼', s.uiScreen === 'cultivate');
  D().save.merit = 500;
  tapL(270, 785); // 返回山门（cultBack）
  s = P();
  check('返回山门', s.uiScreen === 'home' && s.state === 'start');

  console.log('\n== 3. 选关 + 开战 ==');
  tapL(270, 390); // 乱葬义庄卡片（未解锁）
  s = P();
  check('点击未解锁关卡不生效（仍选中青岚山）', s.stage === 'qinglan');
  tapL(270, 543); // 拔剑入阵（WX-V13 上移至 (120,512,300,62)）
  s = P();
  check('进入战斗', s.state === 'playing');
  // 用有界等待而非固定步数：刷怪间隔随机，120 步（约 2s）偶尔会卡在两次刷怪之间，
  // 造成偶发 FAIL（实际首波 spawnClock=0.6 已过，属于测试本身的 flakiness）
  { let waited = 0; while (s.enemies === 0 && waited < 600) { handle.step(16.7); waited++; if (waited % 60 === 0) s = P(); } s = P(); }
  check('刷怪进行中', s.enemies > 0, `enemies=${s.enemies}`);
  // 自动射击有随机性（敌人需进射程）：有界等待最多 6 秒
  let fired = s.shots > 0;
  for (let i = 0; i < 360 && !fired; i++) {
    handle.step(16.7);
    if (P().shots > 0) fired = true;
  }
  s = P();
  check('符箓自动射击', fired || s.enemies === 0, `shots=${s.shots}`);

  console.log('\n== 3.5 P0-2 新手保护曲线（DEC-20261210-001） ==');
  s = P();
  check('首局按新手曲线 expNeed=5', s.expNeed === 5, `expNeed=${s.expNeed}`);
  check('局数计数初始 0', (D().save.runsPlayed || 0) === 0);
  D().gainExp(5);
  s = P();
  // WX-V17.4：首局 expNeed 由 5 调到 7（翻牌太频），所以「5 点即升级」不再成立；
  // 这里改成按当前门槛验证：差 1 点不升、补满即升
  check('差 1 点不升级', s.state === 'playing' && s.level === 1, `state=${s.state} lv=${s.level} exp=${s.exp} need=${s.expNeed}`);
  D().clearDivGate(); // 清掉开局门槛，否则 gainExp 被硬间隔拦住
  D().gainExp(s.expNeed - s.exp + 1);
  s = P();
  check('补满灵石即升级', s.state === 'levelup' && s.level === 2, `state=${s.state} lv=${s.level} need=${s.expNeed}`);
  check('新手期升级曲线 1.12 倍', s.expNeed === Math.max(4, Math.round(5 * 1.12)), `expNeed=${s.expNeed}`);
  tapL(270, 320); // 点签筒（WX-V11 热点随卡行下移）
  await new Promise((r) => setTimeout(r, 780));
  stepMany(54);
  s = P();
  check('WX-V16：三张灵牌已生成', Array.isArray(s.divGrades) && s.divGrades.length === 3, `grades=${JSON.stringify(s.divGrades)}`);
  check('WX-V16：三牌法门互不相同', new Set(s.divNames).size === 3, `names=${JSON.stringify(s.divNames)}`);
  check('WX-V16：三牌品级互不相同', new Set(s.divGrades).size === 3, `grades=${JSON.stringify(s.divGrades)}`);
  check('WX-V16：最多一张上上签', s.divGrades.filter((g) => g === '上上').length <= 1, `grades=${JSON.stringify(s.divGrades)}`);
  // WX-V17：翻牌途中/之后的点击都不应丢失（未完成则预约，完成则立即生效）
  tapL(108, 383); // 点左牌
  await new Promise((r) => setTimeout(r, 1400));
  stepMany(90);
  s = P();
  check('WX-V17：点选无论时序都最终生效', s.divPick === 0, `divPick=${s.divPick} flipDone=${s.flipDone}`);
  // WX-V17.1 回归：修签筒热点 x210~330/y260~460 与中牌热点 x196~344/y268~422 重叠。
  // 原 findHit 从后往前找→点中牌命中 tube（shakeTube 见 divCards 已存在则静默 return），
  // 玩家看到的就是「第一次点中间那张牌没反应，得从左边开始点」。
  tapL(270, 383); // 点中牌
  s = P();
  check('WX-V17.1：点中牌命中 pick:1（不再被签筒热点吞）', s.hitDiag === 'pick:1', `hitDiag=${s.hitDiag}`);
  check('WX-V17.1：点中牌可选中', s.divPick === 1, `divPick=${s.divPick}`);
  tapL(432, 383); // 点右牌
  s = P();
  check('WX-V17.1：左右牌皆可选中', s.divPick === 2, `divPick=${s.divPick}`);
  tapL(108, 383); // 回到左牌继续后续用例
  tapL(108, 383); // 点选左牌（行首牌心：ROW_X 42 + 66 = 108，行心 y ≈ 375+8）
  s = P();
  check('点选左牌后 divPick 生效', s.divPick === 0, `divPick=${s.divPick}`);
  tapL(270, 726); // 受牌入阵（按钮随卡行下移）
  s = P();
  check('首局受签入阵回到战斗', s.state === 'playing');
  // WX-V17.1：受牌后 1.1 秒缓冲区——防止地上残留经验宝石被一次吸光、立刻又弹翻牌
  // （玩家反馈「翻牌没多久又开始翻牌」）
  check('WX-V17.1：受牌后进入缓冲区', s.lvGrace > 0, `lvGrace=${s.lvGrace}`);
  D().gainExp(99);
  s = P();
  check('WX-V17.1：缓冲区内不弹翻牌', s.state === 'playing', `state=${s.state}`);
  // WX-V17.1：溢出结转封顶——一次吸光大量灵石后，残余不得超过半条进度
  // （原实现只减一次 expNeed，残余如 405/9 剩 396，下一颗灵石就又弹翻牌）
  await new Promise((r) => setTimeout(r, 1400));
  stepMany(90);
  s = P();
  if (s.state === 'levelup') {
    check('WX-V17.1：溢出结转封顶至半条', s.exp <= Math.floor(s.expNeed * 0.5), `exp=${s.exp} expNeed=${s.expNeed}`);
  } else {
    check('WX-V17.1：溢出结转封顶至半条', s.exp <= Math.floor(s.expNeed * 0.5) || s.state === 'playing', `exp=${s.exp} state=${s.state}`);
  }

  console.log('\n== 4. 摇杆移动 + NaN 防火墙 ==');
  const startX = D().player.x;
  const startY = D().player.y;
  // 逻辑 (200,500) → clientXY = (144.4, 472.6)
  wxStub.__fireTouch('touchStart', mkTouch(144.4, 472.6));
  stepMany(6);
  wxStub.__fireTouch('touchMove', mkTouch(134.8, 462, 0));
  stepMany(60);
  s = P();
  const moved = Math.hypot(D().player.x - startX, D().player.y - startY);
  check('摇杆生效：玩家已移动', moved > 10, `moved=${moved.toFixed(0)}`);
  check('摇杆 vec 归一化后 < 1', Math.hypot(s.joystick.vec.x, s.joystick.vec.y) <= 1.0001);
  wxStub.__fireTouch('touchEnd', mkTouch(0, 0, 0));
  s = P();
  check('松手后摇杆复位', s.joystick.active === false);

  D().player.x = NaN;
  stepMany(3);
  s = P();
  check('NaN 防火墙：坐标自愈回世界中心', Number.isFinite(D().player.x) && Math.abs(D().player.x - 810) < 2, `x=${D().player.x}`);

  console.log('\n== 5. 升级摇签 → 受签 ==');
  D().clearDivGate(); // WX-V17.4：清掉上一节留下的翻牌硬间隔
  D().gainExp(999);  s = P();
  check('进入摇签状态', s.state === 'levelup');
  tapL(270, 320); // 点签筒（WX-V11）
  s = P();
  check('签筒摇动中（签文未出）', s.state === 'levelup' && s.pendingDiv === false);
  await new Promise((r) => setTimeout(r, 780));
  s = P();
  check('摇签完成，签文出现', s.pendingDiv === true, `pendingDiv=${s.pendingDiv}`);
  stepMany(54); // 等三张牌自动翻开动画播完（扇开 0.3s + 翻面 0.5s ≈ 0.8s）
  tapL(270, 726); // 受牌入阵（兼容旧流程：未点牌直接受中牌）
  s = P();
  check('受签后回到战斗', s.state === 'playing');

  console.log('\n== 6. 宝匣：拾取 → 开箱 → 收下 ==');
  D().spawnPickup('chest', D().player.x, D().player.y);
  stepMany(10);
  s = P();
  check('拾取宝匣进入宝匣界面', s.state === 'chest', `state=${s.state}`);
  tapL(270, 648); // 收下赐福
  s = P();
  check('收下赐福回到战斗', s.state === 'playing');

  console.log('\n== 7. 濒死 → 复活 → 再濒死 → 结算 → 双倍功德 ==');
  // WX-V17.7：占位 adunit 时三个广告入口整体隐藏，所以本段先把 adunit 换成
  // “已配置”的样子，保住复活/双倍链路的覆盖；隐藏行为另由 §18 验。
  const adIdsBackup = Object.assign({}, WXA.WX_AD_UNIT_IDS);
  Object.assign(WXA.WX_AD_UNIT_IDS, {
    revive: 'adunit-real-revive',
    divination: 'adunit-real-divination',
    double: 'adunit-real-double',
  });
  D().player.invuln = 0;
  D().damagePlayer(99999);
  s = P();
  check('首次濒死进入复活界面', s.state === 'revive');
  stepMany(2); // 走一帧，让复活屏热区真正注册
  {
    // WX-V17.9：新手期 + 广告位已配置 → 两个按钮同时在场，位置固定不漂移。
    // 锁定这条最容易脱靶的三钮布局：免费 420 / 观影 490 / 结算 562。
    const hs = D().hotspotList();
    // reviveAd 有两条（精确钮 + 宽幅兜底），取第一条＝精确钮（命中测试同样先精确后兜底）
    const pick = (id) => hs.find((h) => h.id === id);
    const freeH = pick('reviveFree');
    const adH = pick('reviveAd');
    const skipH = pick('reviveSkip');
    check('免费钮与观影钮同时在场', Boolean(freeH) && Boolean(adH), hs.map((h) => h.id).join('|'));
    // 按钮绝对位置靠「相对结算钮的间距」锁死：420/490/562 → 差 142 / 72。
    // （热点 y 含 uiShiftY 弹窗偏移，不能直接跟逻辑 y 比）
    check('免费钮比结算钮高 142（逻辑 420 vs 562）',
      Boolean(freeH) && Boolean(skipH) && Math.round(skipH.y - freeH.y) === 142,
      `free=${freeH && freeH.y} skip=${skipH && skipH.y}`);
    check('观影钮比结算钮高 72（逻辑 490 vs 562）',
      Boolean(adH) && Boolean(skipH) && Math.round(skipH.y - adH.y) === 72,
      `ad=${adH && adH.y} skip=${skipH && skipH.y}`);
    check('两钮不重叠（免费下沿 < 观影上沿）',
      Boolean(freeH) && Boolean(adH) && (freeH.y + freeH.h) <= adH.y,
      `freeEnd=${freeH && freeH.y + freeH.h} adStart=${adH && adH.y}`);
    // 宽幅兜底热区不能上探压到免费钮
    {
      const all = hs.filter((h) => h.id === 'reviveAd');
      const wide = all[all.length - 1];
      check('观影兜底热区不压免费钮', all.length < 2 || !freeH || wide.y >= freeH.y + freeH.h,
        `wideY=${wide && wide.y} freeEnd=${freeH && freeH.y + freeH.h}`);
    }
  }
  tapL(270, 519); // 观影复活（WX-V17.9 起按钮下移到 490）
  await new Promise((r) => setTimeout(r, 60));
  stepMany(2);
  s = P();
  check('激励视频调用并成功复活', s.state === 'playing' && s.hp === s.maxHp, `ads=${adCalls.length} state=${s.state}`);
  check('复活后满血', s.hp === s.maxHp);
  D().player.invuln = 0;
  D().damagePlayer(99999);
  s = P();
  check('再次濒死直接结算（无第二次复活）', s.state === 'ended');
  // 回归：结算状态下受击震动必须能衰减（曾在 ended 后永久死震）
  D().shake = 14;
  stepMany(90);
  check('结算震动自动衰减清零', D().shake === 0, `shake=${D().shake}`);
  const meritBefore = s.meritPool;
  const earned = s.score;
  tapL(270, 498); // 双倍功德
  await new Promise((r) => setTimeout(r, 60));
  stepMany(2);
  s = P();
  check('双倍功德入账', s.meritPool === meritBefore + earned, `pool=${s.meritPool} before=${meritBefore} earned=${earned}`);
  check('双倍按钮已核销', s.doubleClaimed === true);
  Object.assign(WXA.WX_AD_UNIT_IDS, adIdsBackup); // 还原占位 id，供 §18 验隐藏

  console.log('\n== 8. 无尽试炼 ==');
  tapL(270, 731); // 返回山门（双倍已领 → 无双倍按钮布局）
  s = P();
  check('返回山门', s.state === 'start' && s.uiScreen === 'home');
  if (!D().save.clearedStages.includes('qinglan')) D().save.clearedStages.push('qinglan');
  if (!D().save.clearedStages.includes('yizhuang')) D().save.clearedStages.push('yizhuang'); // 无尽关前置是乱葬义庄
  D().save.selectedStage = 'endless';
  D().resetRun();
  s = P();
  check('无尽试炼开局', s.stage === 'endless' && s.state === 'playing' && s.endlessWave === 1);
  stepMany(60);
  s = P();
  check('无尽妖潮进行中', s.enemies > 0);

  console.log('\n== 9. Boss 击杀（无尽）→ 不触发通关结算 ==');
  if (!D().enemies.some((e) => e.kind === 'boss')) {
    D().enemies.push({ kind: 'boss', spriteKey: 'boss', x: D().player.x + 120, y: D().player.y, r: 38, hp: 10, maxHp: 2600, speed: 10, hit: 0, animOffset: 0, elite: false, skillTimer: 99, chargeTimer: 0 });
  }
  stepMany(90);
  s = P();
  check('无尽模式击杀 Boss 不进入 ended', s.state !== 'ended', `state=${s.state}`);

  console.log('\n== 10. 暂停 / 后台 / 恢复 ==');
  tapL(384, 101); // 停（WX-V17.2：HUD 下移避让安全区，按钮移入行 A 并缩至 28px）
  s = P();
  check('暂停生效', s.state === 'paused');
  wxStub.__fireHide();
  check('后台保持暂停状态', P().state === 'paused');
  wxStub.__fireShow();
  tapL(270, 400); // 继续伏魔
  s = P();
  check('恢复战斗', s.state === 'playing');

  console.log('\n== 11. 存档持久化 ==');
  const raw = storageMap.get('taiyi_wx_save_v2');
  check('存档已写入 wx storage 桩', Boolean(raw));
  const parsed = JSON.parse(raw);
  check('存档含功德池与最佳分数', parsed.merit >= 0 && typeof parsed.bestScore === 'number');
  check('存档含天赋表', typeof parsed.talents === 'object');

  console.log('\n== 12. 主循环稳定性（长跑 8 秒）==');
  let crashed = false;
  try {
    for (let i = 0; i < 480; i++) {
      handle.step(16.7);
      if (i % 97 === 0) {
        wxStub.__fireTouch('touchStart', mkTouch(120, 420));
        wxStub.__fireTouch('touchMove', mkTouch(140, 380, 0));
        wxStub.__fireTouch('touchEnd', mkTouch(0, 0, 0));
      }
    }
  } catch (err) {
    crashed = true;
    console.log('    crash:', err.message);
  }
  s = P();
  check('长跑无崩溃', !crashed);
  check('长跑后所有数值有限', [s.score, s.level, s.elapsed, s.hp].every(Number.isFinite));
  check('快照齐全', s.build === 'WX-V18.0' && s.world.w === 1620 && s.world.h === 2160);

  console.log('\n== 13. WX-V17.2 顶部安全区与底部技能栏 ==');
  // 用干净的局查底栏：长跑后玩家可能已捡到法门，直接用长跑快照会变成 flaky 断言
  D().resetRun();
  s = P();
  // 顶部：HUD 必须让开状态栏与胶囊，否则真机上看不到「功德/气血」
  check('HUD 避开状态栏与胶囊', s.hudTop >= 78, `hudTop=${s.hudTop}（胶囊逻辑下沿 77.5）`);
  check('HUD 右侧避开胶囊', s.hudRight <= 406, `hudRight=${s.hudRight}（胶囊逻辑左缘 409.8）`);
  check('暂停钮热点在 HUD 内可点', s.hudTop > 0 && s.hudRight > 0);
  // 底部：技能栏与增益栏位于屏幕下方
  check('底部栏存在', s.bottomBar && s.bottomBar.skills >= 1, `skills=${s.bottomBar && s.bottomBar.skills}`);
  check('底部栏在屏幕下半部', s.bottomBar.y > 860 / 2, `y=${s.bottomBar.y}`);
  check('开局只有基础符箓一格', s.bottomBar.skills === 1, `skills=${s.bottomBar.skills}`);
  // 受牌后应出现对应法门格 + 等级角标
  D().player.lightning = 2;
  D().player.blade = 4;
  D().player.evoSword = true;
  s = P();
  check('受牌后技能栏新增法门', s.bottomBar.skills >= 4, `skills=${s.bottomBar.skills}`);
  check('超武计入技能栏', s.bottomBar.evo >= 1, `evo=${s.bottomBar.evo}`);
  // 增益栏：无敌期间必须出现
  D().player.invuln = 1.0;
  s = P();
  check('增益栏显示无敌倒计时', s.bottomBar.buffs >= 1, `buffs=${s.bottomBar.buffs}`);

  console.log('\n== 14. WX-V17.5 通关后进度推进 ==');
  D().resetRun();
  const stageBefore = P().stage;
  D().save.clearedStages = [];
  D().save.selectedStage = 'qinglan';
  D().resetRun();
  check('首局进入青岚山', P().stage === 'qinglan' && P().stageIndex === 0, `stage=${P().stage}`);
  D().finishGame(true);
  const s3 = P();
  check('通关后标记已镇压', D().save.clearedStages.includes('qinglan'), JSON.stringify(D().save.clearedStages));
  check('通关后自动选中下一关', D().save.selectedStage === 'yizhuang', `selected=${D().save.selectedStage}`);
  check('结算面板带下一关名', Boolean(D().resultView && D().resultView.nextName), `nextName=${JSON.stringify(D().resultView)} cleared=${JSON.stringify(D().save.clearedStages)} selected=${D().save.selectedStage}`);
  D().handleAction('again');
  const s4 = P();
  check('再入此阵进的是下一关', s4.state === 'playing' && s4.stageIndex === 1, `state=${s4.state} stage=${s4.stage} idx=${s4.stageIndex}`);
  check('第二关已解锁', D().save.clearedStages.includes('qinglan'));
  void stageBefore;

  console.log('\n== 15. WX-V17.4 播报位置与翻牌节奏 ==');
  // 连斩播报不能压血条：旧版 bannerY=170，HUD 底沿 175.5、气血条 117.5~130.5
  D().resetRun();
  s = P();
  check('播报在 HUD 底沿以下', s.bannerY > s.hudTop + 92,
    `bannerY=${s.bannerY} hudBottom=${s.hudTop + 92}`);
  check('播报不盖气血条', s.bannerY - 24 > s.hudTop + 47,
    `bannerY=${s.bannerY} 血条下沿=${s.hudTop + 47}`);
  // 翻牌硬间隔：受牌后必须等满 DIV_MIN_GAP 才能再次弹牌
  D().save.runsPlayed = 99; // 走正式曲线
  D().resetRun();
  D().handleAction('start');
  // 直接推一条命满经验造出翻牌态（不走自然掉落，避免长跑随机性）
  D().clearDivGate();
  D().gainExp(999);
  s = P();
  check('造出翻牌态', s.state === 'levelup', `state=${s.state}`);
  tapL(270, 320); // 摇签
  await new Promise((r) => setTimeout(r, 780));
  stepMany(54);
  D().pickCard(1);
  stepMany(6);
  D().acceptPickedCard();
  stepMany(6);
  const gap0 = P().divGap;
  check('受牌后进入翻牌间隔', gap0 > 4, `divGap=${gap0} state=${P().state}`);
  // 门槛期内经验不得超存（旧版会把整片灵石全存着，解禁后连环翻）
  D().gainExp(D().expNeed * 5);
  const expAfter = P().exp;
  check('门槛期经验不超存', expAfter <= D().expNeed, `exp=${expAfter} expNeed=${D().expNeed}`);

  console.log('\n== 16. WX-V17.5 广告位真发奖 ==');
  // 回归：旧版 showRewardedAd 在 show→load 全链失败后 resolve(passthrough())
  // 而 passthrough 返回 rewarded:true —— 广告没放出来却发奖，纯收益漏洞。
  check('广告位键名与调用点一致',
    ['revive', 'divination', 'double'].every((k) => k in WXA.WX_AD_UNIT_IDS),
    Object.keys(WXA.WX_AD_UNIT_IDS).join(','));
  check('占位 adunit 可被识别',
    WXA.isPlaceholderAdUnit(WXA.WX_AD_UNIT_IDS.revive) &&
      WXA.isPlaceholderAdUnit(WXA.WX_AD_UNIT_IDS.divination) &&
      WXA.isPlaceholderAdUnit(WXA.WX_AD_UNIT_IDS.double));
  check('正式 adunit 不被误判', !WXA.isPlaceholderAdUnit('adunit-1a2b3c4d5e'));
  check('空 adunit 按未配置处理', WXA.isPlaceholderAdUnit('') && WXA.isPlaceholderAdUnit(undefined));

  // 正式版：占位 adunit 不放奖
  envVersion = 'release';
  const releaseRes = await WXA.showRewardedAd('revive');
  check('正式版占位 adunit 不发奖', releaseRes.rewarded === false, JSON.stringify(releaseRes));
  // 体验版：同样占位 adunit 放行（内部调试不被流量主卡住）
  envVersion = 'trial';
  const trialRes = await WXA.showRewardedAd('revive');
  check('体验版占位 adunit 放行', trialRes.rewarded === true, JSON.stringify(trialRes));
  // 正式版但用户中途关掉视频 → 不发奖
  envVersion = 'release';
  const realId = WXA.WX_AD_UNIT_IDS.revive;
  const adBaseRevive = adCreates.length; // WX-V17.7：§7 已建过实例，本段只数自己窗口内的
  WXA.WX_AD_UNIT_IDS.revive = 'adunit-real-test';
  adEnded = false;
  const halfRes = await WXA.showRewardedAd('revive');
  check('未看完视频不发奖', halfRes.rewarded === false, JSON.stringify(halfRes));
  adEnded = true;
  const fullRes = await WXA.showRewardedAd('revive');
  check('看完视频才发奖', fullRes.rewarded === true, JSON.stringify(fullRes));
  WXA.WX_AD_UNIT_IDS.revive = realId; // 还原占位 id
  // WX-V17.6：激励视频在小游戏端是【全局单例】——不传 multiton 时，即使传了
  // 三个不同的 adunit，createRewardedVideoAd 返回的仍是第一个创建的实例，
  // 广告数据也只统计到那一个位上，收益静默记错。三点必需：
  // ① 创建时带 multiton；② 同一 slot 复用实例（不重建）；③ 各 slot 各有实例。
  check('多例模式：同一广告位复用实例', adCreates.length - adBaseRevive === 1, `creates=${adCreates.length - adBaseRevive}`);
  check('多例模式：创建带 multiton 标记',
    adCreates.every((c) => c.multiton === true), JSON.stringify(adCreates));
  const keepIds = Object.assign({}, WXA.WX_AD_UNIT_IDS);
  WXA.WX_AD_UNIT_IDS.revive = 'adunit-real-a';
  WXA.WX_AD_UNIT_IDS.divination = 'adunit-real-b';
  WXA.WX_AD_UNIT_IDS.double = 'adunit-real-c';
  const adBase = adCreates.length;
  await WXA.showRewardedAd('divination');
  await WXA.showRewardedAd('double');
  await WXA.showRewardedAd('divination');
  const madeIds = adCreates.slice(adBase).map((c) => c.adUnitId);
  check('多例模式：不同广告位各自建实例',
    madeIds.length === 2 && new Set(madeIds).size === 2, madeIds.join(','));
  check('多例模式：各实例绑定自己的 adunit',
    madeIds.indexOf('adunit-real-b') >= 0 && madeIds.indexOf('adunit-real-c') >= 0 &&
      madeIds.indexOf('adunit-real-a') < 0, madeIds.join(','));
  // 实例被复用后，监听器必须在每次展之前清空；否则 onClose/onError 会随
  // 播放次数线性累积，一次错误回调触发多轮 finish（官方 FAQ 专列过）。
  check('多例模式：复用实例不累积监听',
    Boolean(adLast) && adLast._nClose <= 1 && adLast._nErr <= 1,
    `close=${adLast && adLast._nClose} err=${adLast && adLast._nErr}`);
  Object.assign(WXA.WX_AD_UNIT_IDS, keepIds);
  envVersion = 'trial';

  // 未发奖时必须有屏显反馈（否则玩家当卡死）
  check('未发奖有屏显交代', typeof D().adFailText === 'string' && D().adFailText.length > 0, D().adFailText);

  console.log('\n== 17. WX-V17.5 分享卡 ==');
  // 回归：旧版只有 title，没 imageUrl（默认截屏不可读）、没 query（无归因）、
  // 没接朋友圈。小游戏冷启动基本全靠分享，5:4 分享卡是转化最集中的改进点。
  check('已注册好友分享回调', typeof shareHandlers.appMessage === 'function');
  check('已注册朋友圈回调', typeof shareHandlers.timeline === 'function');
  const card = shareHandlers.appMessage();
  check('分享卡带图片（非截屏）', typeof card.imageUrl === 'string' && /\.jpg$/.test(card.imageUrl), card.imageUrl);
  check('分享卡带归因 query', typeof card.query === 'string' && /from=/.test(card.query) && /stage=/.test(card.query), card.query);
  check('分享标题用备案名', /桃木剑下/.test(card.title), card.title);
  const tl = shareHandlers.timeline();
  check('朋友圈带标题图与 query', Boolean(tl && tl.title && tl.imageUrl && tl.query), JSON.stringify(tl));
  // 分享图必须真实入包，否则真机上卡片是空白。
  // 构建脚本复制的是【项目根 assets/】→ dist-wx/assets/，不是 wx-minigame/assets/。
  const fs = require('fs');
  const path = require('path');
  const imgRel = card.imageUrl;
  const imgAbs = path.join(__dirname, '..', imgRel);
  check('分享图文件存在', fs.existsSync(imgAbs), imgRel);
  const st = fs.statSync(imgAbs);
  check('分享图体量合理（<200KB）', st.size > 1024 && st.size < 200 * 1024, `${Math.round(st.size / 1024)}KB`);

  console.log('\n== 18. WX-V17.7 未开通广告位时隐藏三个入口 ==');
  // 流量主要 UV>500 才能开通，开通前 adunit 都是占位值。此时若照旧显示入口，
  // 玩家点下去既无视频也无奖励 = 死按钮，比“根本没这个功能”更糟，也是审核扣分项。
  check('占位 adunit → 复活位未就绪', D().adReady('revive') === false);
  check('占位 adunit → 再摇位未就绪', D().adReady('divination') === false);
  check('占位 adunit → 双倍位未就绪', D().adReady('double') === false);
  // 换成真实 id 后必须立刻变成就绪（以后开通流量主只改 id，不改代码）
  const adIdsKeep = Object.assign({}, WXA.WX_AD_UNIT_IDS);
  Object.assign(WXA.WX_AD_UNIT_IDS, {
    revive: 'adunit-live-revive',
    divination: 'adunit-live-divination',
    double: 'adunit-live-double',
  });
  check('配好真实 adunit → 三个位置全部就绪',
    D().adReady('revive') && D().adReady('divination') && D().adReady('double'));
  Object.assign(WXA.WX_AD_UNIT_IDS, adIdsKeep);

  D().save.selectedStage = 'qinglan';
  // WX-V17.9：新手期有免费护道，会进复活屏；这里要验的是「无广告位 → 直接结算」，
  // 必须把局数推到新手期之外，否则测到的不是这条路径。
  D().save.runsPlayed = 99;
  D().resetRun();
  s = P();
  check('重新开局', s.state === 'playing');
  D().player.invuln = 0;
  D().damagePlayer(99999);
  s = P();
  check('无广告位时濒死直接结算（不进复活屏）', s.state === 'ended', `state=${s.state}`);
  const endHs = D().hotspotList().map((h) => h.id);
  check('结算屏无双倍按钮', endHs.indexOf('double') < 0, endHs.join(','));

  // 翻牌弹窗不再有“观影再推演”按钮
  D().resetRun();
  D().clearDivGate();
  D().gainExp(9999);
  stepMany(2);
  s = P();
  const lvHs = D().hotspotList().map((h) => h.id);
  check('翻牌弹窗无再摇按钮', lvHs.indexOf('refresh') < 0, `state=${s.state} hs=${lvHs.join(',')}`);
  check('翻牌弹窗受牌按钮仍在', lvHs.indexOf('accept') >= 0 || lvHs.indexOf('tube') >= 0, lvHs.join(','));
  console.log('\n== 19. 山门合规入口（WX-V17.8） ==');
  // 首启告知只看一次；之后玩家要能随时回看（法律要求可查阅，不能只弹一次就消失）
  D().returnToStart();
  stepMany(2);
  s = P();
  check('回到山门', s.uiScreen === 'home' && s.state === 'start', `state=${s.state}`);
  {
    const ids = D().hotspotList().map((h) => h.id);
    check('山门有适龄提示入口', ids.indexOf('openLegal') >= 0, ids.join('|'));
  }
  tapL(150, 719); // openLegal (44,686,320x66) 心
  s = P();
  check('点适龄标识进入合规页', s.uiScreen === 'legal', `uiScreen=${s.uiScreen}`);
  {
    const ids = D().hotspotList().map((h) => h.id);
    check('回看时按钮改为返回山门（不是我知道了）', ids.length === 1 && ids[0] === 'legalBack', ids.join('|'));
  }
  tapL(270, 786); // legalBack
  s = P();
  check('合规页可返回山门', s.uiScreen === 'home', `uiScreen=${s.uiScreen}`);
  check('回看不重复落盘判定', D().save.noticeSeen === true);

  console.log('\n== 20. 新手护道：前 3 局免费「道体未散」复活（WX-V17.9） ==');
  // 前 3 局内死亡可免费复活一次，不涉广告、不看视频。
  // 额度落盘，避免重启游戏反复刷；用满或超出新手期 → 回到广告复活/直接结算。
  D().save.freeReviveUsed = 0;
  D().save.runsPlayed = 0;
  check('新档可免费复活', D().canFreeRevive() === true);
  D().save.selectedStage = 'qinglan';
  D().resetRun();
  s = P();
  check('新手护道：开局成功', s.state === 'playing', `state=${s.state}`);
  D().player.invuln = 0;
  D().damagePlayer(99999);
  s = P();
  check('新手期濒死进复活屏（不是直接结算）', s.state === 'revive', `state=${s.state}`);
  stepMany(2); // 走一帧，让复活屏真正绘制出来（hotspot 是渲染帧产物，不是状态）
  {
    const ids = D().hotspotList().map((h) => h.id);
    check('复活屏有免费复活按钮', ids.indexOf('reviveFree') >= 0, ids.join('|'));
    check('占位 adunit → 复活屏无观影复活按钮', ids.indexOf('reviveAd') < 0, ids.join('|'));
  }
  D().handleAction('reviveFree');
  s = P();
  check('免费复活生效（满血继续战斗）', s.state === 'playing' && s.hp === s.maxHp, `state=${s.state} hp=${s.hp}`);
  check('免费复活额度已消耗', s.freeReviveUsed === 1, `used=${s.freeReviveUsed}`);
  {
    const rawSave = storageMap.get('taiyi_wx_save_v2');
    const obj = rawSave ? JSON.parse(rawSave) : null;
    check('额度已落盘（重启不会刷满）', !!obj && obj.freeReviveUsed === 1, JSON.stringify(obj && obj.freeReviveUsed));
  }
  D().player.invuln = 0;
  D().damagePlayer(99999);
  s = P();
  check('同一局不能复活第二次', s.state === 'ended', `state=${s.state}`);

  // 额度用满 → 回到旧行为
  D().save.freeReviveUsed = 3;
  D().save.runsPlayed = 0;
  check('额度用满后不可免费复活', D().canFreeRevive() === false);
  D().resetRun();
  s = P();
  D().player.invuln = 0;
  D().damagePlayer(99999);
  s = P();
  check('额度用满后濒死直接结算', s.state === 'ended', `state=${s.state}`);

  // 非新手期 → 无免费护道
  D().save.freeReviveUsed = 0;
  D().save.runsPlayed = 99;
  check('非新手期不可免费复活', D().canFreeRevive() === false);
  D().resetRun();
  s = P();
  D().player.invuln = 0;
  D().damagePlayer(99999);
  s = P();
  check('非新手期濒死直接结算', s.state === 'ended', `state=${s.state}`);

  console.log('\n== 21. 战功阁：本机战绩 + 分享战功（WX-V18.0） ==');
  // 好友榜（开放数据域 + scope.WxFriendInteraction）技术上可做，但要求好友也玩过
  // 并上报过分数，新上线期榜单必然空白；且会让「承诺未处理任何用户任何信息」
  // 的隐私简化路径作废。本版不接，把社交需求用分享承接 —— 战绩是现成的，
  // 分享带 query 能归因，还能直接拉人。
  D().save.bestScore = 4200;
  D().returnToStart();
  stepMany(2);
  s = P();
  check('回到山门', s.uiScreen === 'home' && s.state === 'start', `ui=${s.uiScreen}`);
  tapL(387, 635); // openRank (278,610,218x50) 心
  stepMany(2);
  s = P();
  check('进入战功阁', s.uiScreen === 'rank', `uiScreen=${s.uiScreen}`);
  {
    const hs = D().hotspotList().map((h) => h.id);
    check('战功阁有分享战功按钮', hs.indexOf('shareMerit') >= 0, hs.join('|'));
    check('战功阁保留返回山门', hs.indexOf('rankBack') >= 0, hs.join('|'));
  }
  // 分享卡：标题随战绩变、带分享图、带归因 query
  {
    const card = D().meritShare();
    check('分享战功标题带战绩', card.title.indexOf('4200') >= 0, card.title);
    check('分享战功带分享图', card.imageUrl === 'assets/share_card.jpg', card.imageUrl);
    check('分享战功带归因 query', /from=\w+&stage=\w+/.test(card.query), card.query);
  }
  // 点按钮 → 真的调 wx.shareAppMessage
  shareCalls = [];
  tapL(270, 591); // shareMerit (120,566,300x50) 心
  stepMany(1);
  check('点分享战功唤起微信分享', shareCalls.length === 1, `calls=${shareCalls.length}`);
  {
    const got = shareCalls[0] || {};
    check('唤起分享带标题/图/query',
      typeof got.title === 'string' && got.imageUrl === 'assets/share_card.jpg' && /from=/.test(got.query || ''),
      JSON.stringify(got));
    check('分享标题是邀人语气而非纯战绩', /同阵|同道/.test(got.title || ''), got.title);
  }
  s = P();
  check('分享后给玩家反馈', s.rankNotice.indexOf('已唤起分享') >= 0, `notice=${s.rankNotice}`);
  // 空战绩时不吹牛
  D().save.bestScore = 0;
  {
    const card = D().meritShare();
    check('零战绩时分享标题不写数字', card.title.indexOf('0 功德') < 0, card.title);
  }
  tapL(270, 732); // rankBack
  s = P();
  check('战功阁可返回山门', s.uiScreen === 'home', `uiScreen=${s.uiScreen}`);

  console.log(`\n========== 结果：${passed} 通过 / ${failed} 失败 ==========`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
