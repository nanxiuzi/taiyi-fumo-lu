/**
 * 微信小游戏运行时适配层（零第三方依赖）
 * 提供：Canvas 视口映射、触摸输入、本地存储、音频池、
 * WebAudio 提示音、震动反馈、激励视频广告与微信好友榜分数上报。
 */

// WX-V17.5：广告位键名必须与调用方 `showRewardedAd(slot)` 完全一致。
// 旧版叫 refresh / doubleMerit，而调用点传的是 'divination' / 'double'，
// 查不到就落到 `|| revive` —— 上线后「再摇灵签」和「双倍功德」都会去
// 请求复活位的 adunit，收益记错位置，也不合广告位使用规范。
const WX_AD_UNIT_IDS = {
  revive: 'adunit-taiyi-revive-placeholder',
  divination: 'adunit-taiyi-divination-placeholder',
  double: 'adunit-taiyi-double-placeholder',
};

// 占位 adunit 统一后缀：只要还带着 placeholder 就说明流量主还没开，
// 这种包绝不能放奖（见 showRewardedAd 尾注）。
const ADUNIT_PLACEHOLDER_MARK = '-placeholder';

function isPlaceholderAdUnit(id) {
  return !id || String(id).indexOf(ADUNIT_PLACEHOLDER_MARK) >= 0;
}

// 开发环境判定：仅开发者工具 / 体验版允许「广告放不出来也放行」，
// 保证内部调试不被流量主卡住；正式版一律按真实播放结果结算。
function isDevEnv() {
  try {
    if (typeof wx.getAccountInfoSync !== 'function') return false;
    const info = wx.getAccountInfoSync();
    const v = info && info.miniProgram && info.miniProgram.envVersion;
    return v === 'develop' || v === 'trial';
  } catch (_) {
    return false;
  }
}

function createViewport(logicalW, logicalH) {
  // 画布尺寸 = 屏幕 CSS 像素 × dpr；但触摸坐标映射全部使用【屏幕 CSS 像素坐标系】。
  // 等比缩放：宽度对齐逻辑宽，逻辑视口高度按屏幕宽高比动态伸缩 —— 画面铺满全屏、
  // 无黑边也不变形（圆形阵法/精灵不再被拉成椭圆）。
  // 部分真机上 windowWidth×pixelRatio ≠ 实际物理像素（系统缩放/异形屏），
  // 映射不乘 dpr，与 dpr 彻底解耦。
  let sys;
  try {
    sys = wx.getSystemInfoSync();
  } catch (_) {
    sys = { windowWidth: 390, windowHeight: 844, pixelRatio: 2 };
  }
  const dpr = Math.min(sys.pixelRatio || 2, 3);
  const sw = sys.windowWidth || 390;
  const sh = sys.windowHeight || 844;
  // WX-V17.2 安全区：状态栏高度与右上角微信胶囊按钮（均需按 scale 折算为逻辑坐标）。
  // 真机上 HUD 若从 y=0 起画，会正好被状态栏（时间/电量）和胶囊（···/⊗）盖住。
  let statusBar = 20;
  try {
    statusBar = Number(sys.statusBarHeight) || 20;
  } catch (_) {
    statusBar = 20;
  }
  let menu = null;
  try {
    if (typeof wx.getMenuButtonBoundingClientRect === 'function') {
      const m = wx.getMenuButtonBoundingClientRect();
      if (m && m.bottom > 0) menu = m;
    }
  } catch (_) {
    menu = null;
  }
  const canvas = wx.createCanvas();
  canvas.width = Math.round(sw * dpr);
  canvas.height = Math.round(sh * dpr);

  // CSS 像素下的等比因子：宽度对齐，高度随屏幕比例伸缩
  // （iPhone 390×844 → 逻辑 540×1169；iPad 820×1180 → 逻辑 540×777）
  const scale = sw / logicalW;
  const effH = Math.round(sh / scale);
  const scaleX = scale;
  const scaleY = scale;

  // 安全区阈值（逻辑坐标）
  const safeTop = statusBar / scale;
  const capsule = menu
    ? { left: menu.left / scale, right: menu.right / scale, top: menu.top / scale, bottom: menu.bottom / scale }
    : null;

  return {
    canvas,
    ctx: canvas.getContext('2d'),
    dpr,
    // 状态栏下沿（逻辑）：HUD 顶栏从这里开始
    safeTop,
    // 右上角胶囊矩形（逻辑）：顶栏右侧内容必须让开；null 表示取不到
    capsule,
    // 胶囊下沿（逻辑）：开局按钮等不应进入的高度线
    capsuleBottom: capsule ? capsule.bottom : safeTop + 44,
    // 设备像素下的适配因子（画布变换用；render() 引用 vp.scaleX/scaleY/offsetX/offsetY）
    scaleX: scaleX * dpr,
    scaleY: scaleY * dpr,
    offsetX: 0,
    offsetY: 0,
    logicalW,
    logicalH: effH,
    // 触摸（wx 触摸事件坐标 = 屏幕 CSS 像素）→ 逻辑坐标
    // 逻辑视口实际高度（game.js 每帧读取，UI 按此高度锚定底部元素）
    effH,
    toLogical(clientX, clientY) {
      return { x: clientX / scaleX, y: clientY / scaleY };
    },
    // 屏幕 CSS 像素坐标 → 逻辑坐标
    fromScreen(sx, sy) {
      return { x: sx / scaleX, y: sy / scaleY };
    },
    // 逻辑坐标 → 屏幕 CSS 像素坐标
    toScreen(lx, ly) {
      return { x: lx * scaleX, y: ly * scaleY };
    },
    // 复位到「逻辑坐标层」变换（设备像素画布上乘回 dpr）：之后可直接用逻辑坐标画 HUD 与文字
    resetTransform(ctx2d) {
      ctx2d.setTransform(scaleX * dpr, 0, 0, scaleY * dpr, 0, 0);
    },
  };
}

function loadImage(src) {
  const img = wx.createImage();
  const record = { img, ready: false };
  img.onload = () => {
    record.ready = true;
  };
  img.onerror = () => {
    record.ready = false;
  };
  img.src = src;
  return record;
}

function createAudio(src, loop = false, volume = 0.4) {
  const audio = wx.createInnerAudioContext();
  audio.src = src;
  audio.loop = loop;
  audio.volume = volume;
  return audio;
}

function loadStorage(key, fallback) {
  try {
    const raw = wx.getStorageSync(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function saveStorage(key, value) {
  try {
    wx.setStorageSync(key, JSON.stringify(value));
  } catch (_) {}
}

// 轻量提示音：优先 WebAudioContext（基础库 2.19+），不可用时静默降级
let toneCtx = null;
function tone(freq = 500, dur = 0.06, type = 'triangle', vol = 0.04) {
  try {
    if (typeof wx.createWebAudioContext !== 'function') return;
    const ac = toneCtx || (toneCtx = wx.createWebAudioContext());
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    gain.gain.connect(ac.destination);
    osc.connect(gain);
    osc.start();
    osc.stop(ac.currentTime + dur);
  } catch (_) {}
}

function vibrate() {
  try {
    if (typeof wx.vibrateShort === 'function') wx.vibrateShort({ type: 'light' });
  } catch (_) {}
}

function showRewardedAd(slot) {
  return new Promise((resolve) => {
    // WX-V17.5：修复「广告没看却拿到奖励」纯收益漏洞。
    // 旧版 show→load 全链失败后 resolve(passthrough())，而 passthrough 返回
    // rewarded:true —— 带着占位 adunit 提审时广告永远放不出来，玩家却照样
    // 拿到复活/双倍/再摇。激励视频「必须真实播放」也是审核重点项。
    // 现规则：
    //   1) 占位 adunit（流量主未开）→ 只在开发/体验版放行，正式版一律不发奖；
    //   2) 广告组件不存在或 show/load 失败 → 只有开发版放行，正式版不发奖；
    //   3) 正常播放 → 以 videoAd.onClose 的 isEnded 为准（看到底才发奖）。
    const devBypass = () => ({ rewarded: true, channel: 'wx', bypass: 'dev' });
    const fail = (reason) => (isDevEnv()
      ? Object.assign(devBypass(), { bypassReason: reason })
      : { rewarded: false, channel: 'wx', bypassReason: reason });

    const adUnitId = WX_AD_UNIT_IDS[slot];
    if (isPlaceholderAdUnit(adUnitId)) {
      // 换正式 adunit 后会走到下面真实流程
      resolve(fail(`placeholder-adunit:${slot}`));
      return;
    }
    if (typeof wx.createRewardedVideoAd !== 'function') {
      resolve(fail('no-ad-component'));
      return;
    }

    let videoAd;
    try {
      videoAd = wx.createRewardedVideoAd({ adUnitId });
    } catch (err) {
      resolve(fail('create-failed'));
      return;
    }
    // 防止 onClose 与 catch 双重 resolve 造成奖励发两次
    let settled = false;
    const finish = (payload) => {
      if (settled) return;
      settled = true;
      try { videoAd.offClose(onClose); } catch (_) {}
      resolve(payload);
    };
    const onClose = (res) => {
      const watched = !res || Boolean(res.isEnded);
      finish({ rewarded: watched, channel: 'wx', incomplete: !watched });
    };
    videoAd.onClose(onClose);
    const onError = (err) => finish(fail(`show-failed:${(err && err.errMsg) || 'unknown'}`));
    try { videoAd.onError(onError); } catch (_) {}
    videoAd
      .show()
      .catch(() => videoAd.load().then(() => videoAd.show()))
      .catch(onError);
  });
}

function submitWxFriendScore(score) {
  if (typeof wx.setUserCloudStorage !== 'function') return;
  try {
    wx.setUserCloudStorage({
      KVDataList: [{ key: 'merit_best', value: String(Math.floor(score)) }],
    });
  } catch (_) {}
}

module.exports = {
  WX_AD_UNIT_IDS,
  isPlaceholderAdUnit,
  isDevEnv,
  createViewport,
  loadImage,
  createAudio,
  loadStorage,
  saveStorage,
  tone,
  vibrate,
  showRewardedAd,
  submitWxFriendScore,
};
