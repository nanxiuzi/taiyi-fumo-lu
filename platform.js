import { init } from './src/ohmygame/client.js';

const WX_AD_UNIT_IDS = {
  refresh: 'adunit-taiyi-refresh-placeholder',
  revive: 'adunit-taiyi-revive-placeholder',
  doubleMerit: 'adunit-taiyi-double-placeholder',
};

const AD_SLOT_META = {
  refresh: {
    title: '重摇三清法门',
    reward: '观看完秘卷后立即刷新 3 项升级法门',
  },
  revive: {
    title: '道体回春 · 满血复活',
    reward: '观看完秘卷后满血重返战阵并震退周围妖邪',
  },
  doubleMerit: {
    title: '天官赐福 · 功德翻倍',
    reward: '观看完秘卷后本局功德额外翻倍入库',
  },
};

let sdkGame = null;
let sdkError = null;
const authListeners = new Set();

function notifyAuth(player) {
  authListeners.forEach((fn) => {
    try {
      fn(player || null);
    } catch (_) {}
  });
}

const ready = (async () => {
  try {
    sdkGame = await init({ allowLocalhost: true });
    if (sdkGame.auth && typeof sdkGame.auth.onAuthChange === 'function') {
      sdkGame.auth.onAuthChange((player) => {
        notifyAuth(player);
      });
    }
    notifyAuth(sdkGame.auth?.player || null);
    return sdkGame;
  } catch (err) {
    sdkError = err;
    console.warn('[TaiyiPlatform] OhMyGame SDK init failed:', err);
    return null;
  }
})();

function showWebSimulatedAd(slot) {
  return new Promise((resolve) => {
    const meta = AD_SLOT_META[slot] || {
      title: '玄门激励秘卷',
      reward: '观看完整后领取玄门赐福',
    };
    const modal = document.getElementById('adModal');
    const titleEl = document.getElementById('adTitle');
    const descEl = document.getElementById('adDesc');
    const countEl = document.getElementById('adCountdown');
    const barEl = document.getElementById('adProgressFill');
    const claimBtn = document.getElementById('adClaimBtn');
    const cancelBtn = document.getElementById('adCancelBtn');

    if (!modal || !claimBtn || !cancelBtn) {
      resolve({ rewarded: true, channel: 'web_sim' });
      return;
    }

    titleEl.textContent = meta.title;
    descEl.textContent = meta.reward;
    claimBtn.disabled = true;
    claimBtn.textContent = '秘卷研读中...';
    barEl.style.width = '0%';
    modal.classList.remove('hide');

    const totalMs = 3000;
    const startAt = performance.now();
    let timerId = 0;
    let finished = false;

    const cleanup = () => {
      if (timerId) clearInterval(timerId);
      claimBtn.onclick = null;
      cancelBtn.onclick = null;
      modal.classList.add('hide');
    };

    timerId = setInterval(() => {
      const elapsed = performance.now() - startAt;
      const pct = Math.min(100, (elapsed / totalMs) * 100);
      const remain = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
      barEl.style.width = `${pct.toFixed(1)}%`;
      countEl.textContent = remain > 0 ? `还需观看 ${remain} 秒` : '已达成领奖条件';
      if (elapsed >= totalMs && !finished) {
        finished = true;
        clearInterval(timerId);
        claimBtn.disabled = false;
        claimBtn.textContent = '领取玄门赐福';
      }
    }, 60);

    claimBtn.onclick = () => {
      if (!finished) return;
      cleanup();
      resolve({ rewarded: true, channel: 'web_sim' });
    };

    cancelBtn.onclick = () => {
      cleanup();
      resolve({ rewarded: false, channel: 'web_sim' });
    };
  });
}

function showWxRewardedAd(slot) {
  return new Promise((resolve) => {
    try {
      const adUnitId = WX_AD_UNIT_IDS[slot] || WX_AD_UNIT_IDS.revive;
      const videoAd = window.wx.createRewardedVideoAd({ adUnitId });
      const onClose = (res) => {
        videoAd.offClose(onClose);
        const rewarded = !res || Boolean(res.isEnded);
        resolve({ rewarded, channel: 'wx' });
      };
      videoAd.onClose(onClose);
      videoAd
        .show()
        .catch(() => videoAd.load().then(() => videoAd.show()))
        .catch((err) => {
          videoAd.offClose(onClose);
          console.warn('[TaiyiPlatform] wx rewarded ad failed:', err);
          resolve({ rewarded: false, channel: 'wx', error: err });
        });
    } catch (err) {
      resolve({ rewarded: false, channel: 'wx', error: err });
    }
  });
}

const TaiyiPlatform = {
  ready,
  isWx: typeof window !== 'undefined' && typeof window.wx !== 'undefined',

  getSdkError() {
    return sdkError;
  },

  getAuthState() {
    return {
      available: Boolean(sdkGame?.auth?.available),
      player: sdkGame?.auth?.player || null,
    };
  },

  onAuthChange(cb) {
    authListeners.add(cb);
    if (sdkGame?.auth) {
      cb(sdkGame.auth.player || null);
    }
    return () => authListeners.delete(cb);
  },

  async signIn() {
    await ready;
    if (!sdkGame?.auth?.available) return null;
    await sdkGame.auth.signIn();
    return sdkGame.auth.player || null;
  },

  async signOut() {
    await ready;
    if (!sdkGame?.auth?.available) return;
    await sdkGame.auth.signOut();
  },

  async loadCloudSave(key) {
    await ready;
    if (!sdkGame?.storage) return undefined;
    try {
      return await sdkGame.storage.get(key);
    } catch (err) {
      console.warn('[TaiyiPlatform] loadCloudSave failed:', err);
      return undefined;
    }
  },

  async saveCloudSave(key, data) {
    await ready;
    if (!sdkGame?.storage) return false;
    try {
      await sdkGame.storage.set(key, data);
      return true;
    } catch (err) {
      console.warn('[TaiyiPlatform] saveCloudSave failed:', err);
      return false;
    }
  },

  isCloudStorage() {
    return Boolean(sdkGame?.storage?.cloud);
  },

  isLeaderboardAvailable() {
    return Boolean(sdkGame?.leaderboard?.available);
  },

  async submitScore(score) {
    await ready;
    if (!sdkGame?.leaderboard?.available) return null;
    try {
      return await sdkGame.leaderboard.submit('merit_best', Math.max(0, Math.floor(score)));
    } catch (err) {
      console.warn('[TaiyiPlatform] submitScore failed:', err);
      return null;
    }
  },

  async getLeaderboard(limit = 10) {
    await ready;
    if (!sdkGame?.leaderboard?.available) {
      return { available: false, top: [], me: null };
    }
    try {
      const [top, me] = await Promise.all([
        sdkGame.leaderboard.top('merit_best', { limit }),
        sdkGame.leaderboard.me('merit_best'),
      ]);
      return { available: true, top: top || [], me: me || null };
    } catch (err) {
      console.warn('[TaiyiPlatform] getLeaderboard failed:', err);
      return { available: true, top: [], me: null, error: err };
    }
  },

  async showRewardedAd(slot) {
    if (typeof window !== 'undefined' && window.wx && typeof window.wx.createRewardedVideoAd === 'function') {
      return showWxRewardedAd(slot);
    }
    return showWebSimulatedAd(slot);
  },
};

window.TaiyiPlatform = TaiyiPlatform;
window.dispatchEvent(new CustomEvent('taiyi-platform-ready', { detail: TaiyiPlatform }));
export default TaiyiPlatform;
