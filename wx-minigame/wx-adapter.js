/**
 * 微信小游戏运行时适配层（零第三方依赖）
 * 提供：Canvas 视口映射、触摸输入、本地存储、音频池、激励视频广告与微信云存档桥接。
 */

const WX_AD_UNIT_IDS = {
  refresh: 'adunit-taiyi-refresh-placeholder',
  revive: 'adunit-taiyi-revive-placeholder',
  doubleMerit: 'adunit-taiyi-double-placeholder',
};

function createViewport(logicalW, logicalH) {
  const sys = wx.getSystemInfoSync();
  const dpr = Math.min(sys.pixelRatio || 2, 3);
  const canvas = wx.createCanvas();
  canvas.width = Math.round(sys.windowWidth * dpr);
  canvas.height = Math.round(sys.windowHeight * dpr);

  const scale = Math.min(canvas.width / logicalW, canvas.height / logicalH);
  const offsetX = (canvas.width - logicalW * scale) / 2;
  const offsetY = (canvas.height - logicalH * scale) / 2;

  return {
    canvas,
    ctx: canvas.getContext('2d'),
    dpr,
    scale,
    offsetX,
    offsetY,
    logicalW,
    logicalH,
    toLogical(clientX, clientY) {
      const px = clientX * dpr;
      const py = clientY * dpr;
      return {
        x: (px - offsetX) / scale,
        y: (py - offsetY) / scale,
      };
    },
  };
}

function loadImage(src) {
  const img = wx.createImage();
  const record = { img, ready: false };
  img.onload = () => {
    record.ready = true;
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
  showRewardedAd,
  submitWxFriendScore,
};
