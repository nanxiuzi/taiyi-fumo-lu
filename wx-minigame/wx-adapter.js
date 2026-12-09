/**
 * 微信小游戏运行时适配层（零第三方依赖）
 * 提供：Canvas 视口映射、触摸输入、本地存储、音频池、
 * WebAudio 提示音、震动反馈、激励视频广告与微信好友榜分数上报。
 */

const WX_AD_UNIT_IDS = {
  refresh: 'adunit-taiyi-refresh-placeholder',
  revive: 'adunit-taiyi-revive-placeholder',
  doubleMerit: 'adunit-taiyi-double-placeholder',
};

function createViewport(logicalW, logicalH) {
  // 画布尺寸 = 屏幕 CSS 像素 × dpr；但触摸坐标映射全部使用【屏幕 CSS 像素坐标系】。
  // 部分真机上 windowWidth×pixelRatio ≠ 实际物理像素（系统缩放/异形屏），
  // 若映射乘 dpr 会导致触点整体偏移、按钮点不中 —— 与 dpr 彻底解耦。
  let sys;
  try {
    sys = wx.getSystemInfoSync();
  } catch (_) {
    sys = { windowWidth: 390, windowHeight: 844, pixelRatio: 2 };
  }
  const dpr = Math.min(sys.pixelRatio || 2, 3);
  const sw = sys.windowWidth || 390;
  const sh = sys.windowHeight || 844;
  const canvas = wx.createCanvas();
  canvas.width = Math.round(sw * dpr);
  canvas.height = Math.round(sh * dpr);

  // CSS 像素下的适配因子
  const cssScale = Math.min(sw / logicalW, sh / logicalH);
  const cssOffX = (sw - logicalW * cssScale) / 2;
  const cssOffY = (sh - logicalH * cssScale) / 2;
  // 设备像素下的适配因子（画布变换用；render() 直接引用 vp.scale/offsetX/offsetY）
  const scale = cssScale * dpr;
  const offsetX = cssOffX * dpr;
  const offsetY = cssOffY * dpr;

  return {
    canvas,
    ctx: canvas.getContext('2d'),
    dpr,
    scale,
    offsetX,
    offsetY,
    logicalW,
    logicalH,
    // 触摸（wx 触摸事件坐标 = 屏幕 CSS 像素）→ 逻辑坐标
    toLogical(clientX, clientY) {
      return {
        x: (clientX - cssOffX) / cssScale,
        y: (clientY - cssOffY) / cssScale,
      };
    },
    // 屏幕 CSS 像素坐标 → 逻辑坐标
    fromScreen(sx, sy) {
      return { x: (sx - cssOffX) / cssScale, y: (sy - cssOffY) / cssScale };
    },
    // 逻辑坐标 → 屏幕 CSS 像素坐标
    toScreen(lx, ly) {
      return { x: lx * cssScale + cssOffX, y: ly * cssScale + cssOffY };
    },
    // 复位到「逻辑坐标层」变换（设备像素画布上乘回 dpr）：之后可直接用逻辑坐标画 HUD 与文字
    resetTransform(ctx2d) {
      ctx2d.setTransform(scale, 0, 0, scale, offsetX, offsetY);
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
    osc.connect(gain);
    gain.connect(ac.destination);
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
    if (typeof wx.createRewardedVideoAd !== 'function') {
      resolve({ rewarded: false, reason: 'unsupported' });
      return;
    }
    const adUnitId = WX_AD_UNIT_IDS[slot] || WX_AD_UNIT_IDS.revive;
    const videoAd = wx.createRewardedVideoAd({ adUnitId });
    const onClose = (res) => {
      videoAd.offClose(onClose);
      resolve({ rewarded: !res || Boolean(res.isEnded), channel: 'wx' });
    };
    videoAd.onClose(onClose);
    videoAd
      .show()
      .catch(() => videoAd.load().then(() => videoAd.show()))
      .catch((err) => {
        videoAd.offClose(onClose);
        resolve({ rewarded: false, channel: 'wx', error: err });
      });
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
