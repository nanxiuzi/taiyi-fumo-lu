(() => {
  const canvas = document.querySelector('#game');
  const ctx = canvas.getContext('2d');
  const W = 540;
  const H = 860;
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
      theme: {
        bgInner: '#1d152a',
        bgOuter: '#0b0812',
        grid: 'rgba(164, 126, 204, 0.065)',
        ring: 'rgba(182, 134, 232, 0.09)',
        wisp: '#b48bf2',
      },
    },
    {
      id: 'lanruo',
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
    const legacyBest = Number(localStorage.getItem(LEGACY_KEY) || 0);
    const fallback = {
      merit: 0,
      bestScore: legacyBest,
      clearedStages: [],
      selectedStage: 'qinglan',
      talents: { attack: 0, hp: 0, speed: 0, crit: 0 },
    };
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return {
        merit: Math.max(0, Number(parsed.merit) || 0),
        bestScore: Math.max(legacyBest, Number(parsed.bestScore) || 0),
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
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
      localStorage.setItem(LEGACY_KEY, String(save.bestScore));
    } catch (_) {}
  }

  function isStageUnlocked(stageIndex) {
    if (stageIndex === 0) return true;
    return save.clearedStages.includes(STAGES[stageIndex - 1].id);
  }

  function getCurrentStage() {
    const idx = STAGES.findIndex((s) => s.id === save.selectedStage);
    if (idx >= 0 && isStageUnlocked(idx)) return STAGES[idx];
    save.selectedStage = 'qinglan';
    return STAGES[0];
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
    img.src = meta.url;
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
    bgm.volume = state === 'paused' || state === 'levelup' ? 0.16 : 0.34;
    if (bgm.paused) {
      const p = bgm.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  }

  // =========================================================
  // 5. 核心战斗状态
  // =========================================================
  let state = 'start'; // 'start' | 'playing' | 'levelup' | 'paused' | 'ended'
  let lastTime = 0;
  let elapsed = 0;
  let spawnClock = 0;
  let score = 0;
  let level = 1;
  let exp = 0;
  let expNeed = 7;
  let shake = 0;
  let bossSpawned = false;
  let hasMoved = false;
  let activeStage = getCurrentStage();

  const keys = new Set();
  const pointer = { active: false, x: W / 2, y: H / 2 };

  const player = {
    x: W / 2,
    y: H / 2 + 40,
    r: 17,
    facing: 1,
    moving: false,
    walkAnim: 0,
    speed: 215,
    damage: 22,
    interval: 0.56,
    cool: 0,
    count: 1,
    spread: 0.16,
    range: 340,
    crit: 0.08,
    blade: 0,
    lightning: 0,
    fireRain: 0,
    bagua: 0,
    paper: 0,
    hp: 100,
    maxHp: 100,
    invuln: 0,
  };

  let enemies = [];
  let shots = [];
  let enemyShots = [];
  let particles = [];
  let floatTexts = [];
  let lightningFx = [];
  let skillFx = [];
  let wisps = Array.from({ length: 20 }, () => ({
    x: rand(0, W),
    y: rand(0, H),
    r: rand(1.6, 3.6),
    vy: rand(-18, -6),
    phase: rand(0, Math.PI * 2),
  }));

  const upgrades = [
    { name: '五雷散', tag: '弹道', desc: '每次多发 2 枚雷符，伤害 +3', glyph: '雷', apply: () => { player.count += 2; player.damage += 3; } },
    { name: '剑气回环', tag: '剑修', desc: '获得 2 柄环绕飞剑自动斩妖', glyph: '剑', apply: () => { player.blade += 2; } },
    { name: '掌心雷', tag: '雷法', desc: '每 5 秒降下天雷轰击全场', glyph: '电', apply: () => { player.lightning += 1; } },
    { name: '火符雨', tag: '火法', desc: '每 4 秒召唤 6 张爆裂火符', glyph: '火', apply: () => { player.fireRain += 1; } },
    { name: '八卦阵', tag: '阵法', desc: '脚下展开八卦阵持续灼烧妖邪', glyph: '卦', apply: () => { player.bagua += 1; } },
    { name: '纸人护法', tag: '召唤', desc: '召唤纸人自动瞬袭高威胁妖邪', glyph: '纸', apply: () => { player.paper += 1; } },
    { name: '三清符', tag: '强化', desc: '符箓基础伤害 +14', glyph: '符', apply: () => { player.damage += 14; } },
    { name: '朱砂引', tag: '攻速', desc: '自动施法间隔缩短 0.12 秒', glyph: '砂', apply: () => { player.interval = Math.max(0.16, player.interval - 0.12); } },
    { name: '踏罡步', tag: '身法', desc: '移动速度 +36，游走更灵动', glyph: '步', apply: () => { player.speed += 36; } },
    { name: '暴烈诀', tag: '暴击', desc: '法术暴击率 +18%', glyph: '烈', apply: () => { player.crit = Math.min(0.85, player.crit + 0.18); } },
  ];

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  // =========================================================
  // 6. 界面渲染：关卡选择 & 功德修炼弹窗
  // =========================================================
  function renderStagePicker() {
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
      btn.className = `stage-card${st.id === activeStage.id ? ' active' : ''}${unlocked ? '' : ' locked'}`;
      btn.dataset.stageId = st.id;
      btn.innerHTML = `
        <span class="stage-card-title">${st.name}</span>
        <span class="stage-card-boss">${st.bossName}</span>
        <span class="stage-card-badge">${!unlocked ? '未解锁' : cleared ? '已镇压' : '可历练'}</span>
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
    $('#cultivateModal').classList.remove('hide');
  }

  function closeCultivate() {
    $('#cultivateModal').classList.add('hide');
    renderStagePicker();
  }

  function returnToStart() {
    state = 'start';
    $('#pauseModal').classList.add('hide');
    $('#result').classList.add('hide');
    $('#levelup').classList.add('hide');
    $('#startModal').classList.remove('hide');
    renderStagePicker();
    syncBgmState();
  }

  function updateSkillBadges() {
    const chips = ['符'];
    if (player.count > 1) chips.push('雷');
    if (player.blade > 0) chips.push('剑');
    if (player.lightning > 0) chips.push('电');
    if (player.fireRain > 0) chips.push('火');
    if (player.bagua > 0) chips.push('卦');
    if (player.paper > 0) chips.push('纸');
    $('#skillBadges').innerHTML = chips
      .slice(0, 6)
      .map((g) => `<span class="skill-chip">${g}</span>`)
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
    $('#xp').style.width = `${clamp((exp / expNeed) * 100, 0, 100)}%`;
    $('#wave').textContent = elapsed < 30 ? '第一阵' : elapsed < 60 ? '第二阵' : `终局 · ${activeStage.bossName}`;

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
    activeStage = getCurrentStage();
    $('#stageSubtitle').textContent = activeStage.subtitle;

    const bonusAtk = (save.talents.attack || 0) * 6;
    const bonusHp = (save.talents.hp || 0) * 25;
    const bonusSpd = (save.talents.speed || 0) * 16;
    const bonusCrit = (save.talents.crit || 0) * 0.04;

    Object.assign(player, {
      x: W / 2,
      y: H / 2 + 40,
      facing: 1,
      moving: false,
      walkAnim: 0,
      speed: 215 + bonusSpd,
      damage: 22 + bonusAtk,
      interval: 0.56,
      cool: 0,
      count: 1,
      spread: 0.16,
      range: 345,
      crit: 0.08 + bonusCrit,
      blade: 0,
      lightning: 0,
      fireRain: 0,
      bagua: 0,
      paper: 0,
      hp: 100 + bonusHp,
      maxHp: 100 + bonusHp,
      invuln: 0,
    });
    elapsed = 0;
    spawnClock = 0;
    score = 0;
    level = 1;
    exp = 0;
    expNeed = 7;
    shake = 0;
    bossSpawned = false;
    hasMoved = false;
    enemies = [];
    shots = [];
    enemyShots = [];
    particles = [];
    floatTexts = [];
    lightningFx = [];
    skillFx = [];
    $('#hint').classList.remove('fade-out');
    $('#startModal').classList.add('hide');
    $('#cultivateModal').classList.add('hide');
    $('#levelup').classList.add('hide');
    $('#pauseModal').classList.add('hide');
    $('#result').classList.add('hide');
    state = 'playing';
    updateHud();
    syncBgmState();
    playSfx('cast', 660, 0.1);
  }

  function spawnEnemy(kind) {
    const side = Math.floor(Math.random() * 4);
    let x = rand(24, W - 24);
    let y = rand(90, H - 40);
    if (side === 0) y = -26;
    if (side === 1) y = H + 26;
    if (side === 2) x = -26;
    if (side === 3) x = W + 26;

    if (kind === 'boss') {
      enemies.push({
        kind: 'boss',
        spriteKey: activeStage.bossSprite,
        x: W / 2,
        y: -50,
        r: 38,
        hp: activeStage.bossHp,
        maxHp: activeStage.bossHp,
        speed: activeStage.bossSpeed,
        xp: 0,
        score: activeStage.bossScore,
        hit: 0,
        animOffset: 0,
        skillTimer: 3.6,
      });
      floatTexts.push({ x: W / 2, y: 185, text: `${activeStage.bossName}现身！`, color: '#ff9b7a', life: 1.7 });
      shake = 10;
      playSfx('boss', 135, 0.38);
      return;
    }

    const scale = (1 + elapsed / 75) * activeStage.difficulty;
    const animOffset = rand(0, 6);
    if (kind === 'ghost') {
      enemies.push({ kind: 'ghost', spriteKey: 'ghost', x, y, r: 15, hp: Math.round(28 * scale), maxHp: Math.round(28 * scale), speed: 95 + activeStage.difficulty * 6, xp: 2, score: 20, hit: 0, animOffset });
    } else if (kind === 'guard') {
      enemies.push({ kind: 'guard', spriteKey: 'guard', x, y, r: 20, hp: Math.round(68 * scale), maxHp: Math.round(68 * scale), speed: 62 + activeStage.difficulty * 4, xp: 4, score: 38, hit: 0, animOffset });
    } else {
      enemies.push({ kind: 'zombie', spriteKey: 'zombie', x, y, r: 16, hp: Math.round(42 * scale), maxHp: Math.round(42 * scale), speed: 74 + activeStage.difficulty * 5, xp: 3, score: 26, hit: 0, animOffset });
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

  function showChoices() {
    state = 'levelup';
    syncBgmState();
    const pool = [...upgrades].sort(() => Math.random() - 0.5).slice(0, 3);
    const box = $('#choices');
    box.innerHTML = '';
    pool.forEach((u) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-card';
      btn.innerHTML = `
        <div class="choice-glyph">${u.glyph}</div>
        <div class="choice-body">
          <div class="choice-head">
            <span class="choice-name">${u.name}</span>
            <span class="choice-tag">${u.tag}</span>
          </div>
          <div class="choice-desc">${u.desc}</div>
        </div>
      `;
      btn.onclick = () => {
        u.apply();
        $('#levelup').classList.add('hide');
        state = 'playing';
        syncBgmState();
        updateHud();
        tone(760, 0.08, 'sine', 0.045);
      };
      box.appendChild(btn);
    });
    $('#levelup').classList.remove('hide');
    playSfx('levelup', 880, 0.16);
  }

  function finishGame(win) {
    state = 'ended';
    syncBgmState();

    const clearBonus = win ? activeStage.clearBonus : 0;
    const totalEarned = score + clearBonus;
    save.merit += totalEarned;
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
        }
      }
      playSfx('levelup', 880, 0.2);
    }
    persistSave();

    $('#resultSeal').textContent = win ? '镇' : '陨';
    $('#resultTitle').textContent = win ? '伏魔成功' : '道心受创';
    $('#resultText').textContent = win
      ? `${activeStage.winText} 通关额外赐功德 +${clearBonus}。${unlockedMsg}`
      : '妖雾漫山，暂退调息，可将功德用于永久修炼再战。';
    $('#resScore').textContent = `+${String(totalEarned).padStart(4, '0')}`;
    $('#resTime').textContent = formatTime(elapsed);
    $('#resPool').textContent = String(save.merit).padStart(4, '0');
    $('#result').classList.remove('hide');
    updateHud();
  }

  function handleKill(e) {
    score += e.score;
    burst(e.x, e.y, e.kind === 'boss' ? '#ffe092' : activeStage.theme.wisp, e.kind === 'boss' ? 30 : 10);
    if (e.kind === 'boss') {
      shake = 12;
      finishGame(true);
      return;
    }
    exp += e.xp;
    if (exp >= expNeed && state === 'playing') {
      exp -= expNeed;
      expNeed = Math.ceil(expNeed * 1.32);
      level += 1;
      showChoices();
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
    player.invuln = 0.45;
    shake = 6;
    burst(player.x, player.y, '#d95a44', 8);
    tone(180, 0.1, 'sawtooth', 0.045);
    if (player.hp <= 0) {
      player.hp = 0;
      finishGame(false);
    }
  }

  function update(dt) {
    if (state !== 'playing') return;

    const prevTime = elapsed;
    elapsed += dt;
    if (shake > 0) shake = Math.max(0, shake - 28 * dt);
    if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);

    // 移动控制与朝向/步态动画
    let mx = 0;
    let my = 0;
    if (keys.has('w') || keys.has('arrowup')) my -= 1;
    if (keys.has('s') || keys.has('arrowdown')) my += 1;
    if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
    if (keys.has('d') || keys.has('arrowright')) mx += 1;

    player.moving = false;
    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my);
      const dx = (mx / len) * player.speed * dt;
      const dy = (my / len) * player.speed * dt;
      player.x += dx;
      player.y += dy;
      if (Math.abs(mx) > 0.05) player.facing = mx > 0 ? 1 : -1;
      player.moving = true;
      hasMoved = true;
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

    if (player.moving) {
      player.walkAnim += dt * 8.5;
    }

    if (hasMoved && elapsed > 3) {
      $('#hint').classList.add('fade-out');
    }

    player.x = clamp(player.x, 26, W - 26);
    player.y = clamp(player.y, 95, H - 30);

    // 刷怪逻辑（按关卡难度与波次权重）
    spawnClock -= dt;
    if (spawnClock <= 0) {
      const baseRate = Math.max(0.28, (1.05 - elapsed * 0.008) / Math.sqrt(activeStage.difficulty));
      spawnClock = baseRate;
      const r = Math.random();
      if (elapsed > 20 && r < activeStage.spawnWeights.guard) spawnEnemy('guard');
      else if (elapsed > 8 && r < activeStage.spawnWeights.ghost) spawnEnemy('ghost');
      else spawnEnemy('zombie');
    }

    if (!bossSpawned && elapsed >= 60) {
      bossSpawned = true;
      spawnEnemy('boss');
    }

    // 自动发射朱砂符
    player.cool -= dt;
    if (player.cool <= 0) {
      player.cool = player.interval;
      shoot();
    }

    // 掌心雷（每 5 秒）
    if (player.lightning > 0 && Math.floor(elapsed / 5) !== Math.floor(prevTime / 5)) {
      const dmg = 110 + (player.lightning - 1) * 45;
      enemies.forEach((e) => {
        e.hp -= dmg;
        e.hit = 0.16;
        burst(e.x, e.y, '#ffe89c', 10);
        lightningFx.push({ x: e.x, y: e.y, life: 0.42 });
      });
      if (enemies.length > 0) {
        shake = 7;
        playSfx('thunder', 160, 0.22);
      }
    }

    // 火符雨（每 4 秒）
    if (player.fireRain > 0 && Math.floor(elapsed / 4) !== Math.floor(prevTime / 4)) {
      const count = 5 + player.fireRain;
      const dmg = 80 + (player.fireRain - 1) * 28;
      for (let i = 0; i < count; i++) {
        const fx = rand(45, W - 45);
        const fy = rand(110, H - 60);
        skillFx.push({ type: 'fire', x: fx, y: fy, life: 0.65 });
        enemies.forEach((e) => {
          if (Math.hypot(e.x - fx, e.y - fy) < 76) {
            e.hp -= dmg;
            e.hit = 0.14;
          }
        });
      }
      playSfx('fire', 240, 0.16);
    }

    // 八卦阵（持续灼烧）
    if (player.bagua > 0) {
      const dps = 22 + (player.bagua - 1) * 14;
      enemies.forEach((e) => {
        if (Math.hypot(e.x - player.x, e.y - player.y) < 96) {
          e.hp -= dps * dt;
        }
      });
    }

    // 纸人护法（每 3.5 秒）
    if (player.paper > 0 && Math.floor(elapsed / 3.5) !== Math.floor(prevTime / 3.5)) {
      const target = enemies[0];
      if (target) {
        target.hp -= 125 + (player.paper - 1) * 45;
        target.hit = 0.18;
        skillFx.push({ type: 'paper', x: target.x, y: target.y, life: 0.5 });
        burst(target.x, target.y, '#f5d79e', 12);
        tone(440, 0.09, 'sine', 0.04);
      }
    }

    // 环绕飞剑
    if (player.blade > 0) {
      for (let i = 0; i < player.blade; i++) {
        const ang = elapsed * 3.6 + (i * Math.PI * 2) / player.blade;
        const bx = player.x + Math.cos(ang) * 66;
        const by = player.y + Math.sin(ang) * 66;
        enemies.forEach((e) => {
          if (Math.hypot(e.x - bx, e.y - by) < e.r + 14) {
            e.hp -= 75 * dt;
          }
        });
      }
    }

    // 子弹更新与命中
    for (const s of shots) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      for (const e of enemies) {
        if (e.hp > 0 && Math.hypot(s.x - e.x, s.y - e.y) < e.r + s.r) {
          e.hp -= s.damage;
          e.hit = 0.12;
          s.life = 0;
          burst(s.x, s.y, s.crit ? '#fff0a8' : '#e89d6b', s.crit ? 8 : 3);
          if (s.crit) {
            floatTexts.push({ x: e.x, y: e.y - 18, text: `暴击 ${s.damage}`, color: '#ffe594', life: 0.6 });
          }
          break;
        }
      }
    }
    shots = shots.filter((s) => s.life > 0);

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

      // 第二、三关 Boss 周期性发射妖术弹幕
      if (e.kind === 'boss' && activeStage.id !== 'qinglan') {
        e.skillTimer -= dt;
        if (e.skillTimer <= 0) {
          e.skillTimer = activeStage.id === 'lanruo' ? 3.2 : 4.0;
          const count = activeStage.id === 'lanruo' ? 7 : 5;
          const color = activeStage.id === 'lanruo' ? '#7ef5c6' : '#c78cff';
          for (let i = 0; i < count; i++) {
            const a = ang + ((i - (count - 1) / 2) * 0.34);
            enemyShots.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(a) * 185,
              vy: Math.sin(a) * 185,
              r: 8,
              damage: 12,
              color,
              life: 2.8,
            });
          }
          burst(e.x, e.y, color, 12);
        }
      }

      if (Math.hypot(e.x - player.x, e.y - player.y) < e.r + player.r - 2) {
        damagePlayer(e.kind === 'boss' ? 18 : 10);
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

    // 粒子与特效更新
    particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; });
    particles = particles.filter((p) => p.life > 0);

    lightningFx.forEach((f) => { f.life -= dt; });
    lightningFx = lightningFx.filter((f) => f.life > 0);

    skillFx.forEach((f) => { f.life -= dt; });
    skillFx = skillFx.filter((f) => f.life > 0);

    floatTexts.forEach((t) => { t.y -= 28 * dt; t.life -= dt; });
    floatTexts = floatTexts.filter((t) => t.life > 0);

    wisps.forEach((w) => {
      w.y += w.vy * dt;
      w.x += Math.sin(elapsed * 1.4 + w.phase) * 10 * dt;
      if (w.y < -10) {
        w.y = H + 10;
        w.x = rand(0, W);
      }
    });

    updateHud();
  }

  // =========================================================
  // 7. 渲染管线（三关卡主题氛围 + 序列帧精灵）
  // =========================================================
  function drawBackground() {
    const theme = activeStage.theme;
    const grad = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, 540);
    grad.addColorStop(0, theme.bgInner);
    grad.addColorStop(1, theme.bgOuter);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 古石板菱形暗纹
    ctx.strokeStyle = theme.grid;
    ctx.lineWidth = 1;
    for (let i = -H; i < W + H; i += 72) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + H, H);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(i, H);
      ctx.lineTo(i + H, 0);
      ctx.stroke();
    }

    // 场地中央阵纹
    ctx.save();
    ctx.translate(W / 2, H / 2 + 20);
    ctx.strokeStyle = theme.ring;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 165, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 130, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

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

  function drawPlayer() {
    // 八卦阵持续光环
    if (player.bagua > 0) {
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(elapsed * 0.9);
      ctx.strokeStyle = 'rgba(235, 200, 120, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(235, 200, 120, 0.08)';
      ctx.fill();
      ctx.font = '32px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(245, 220, 155, 0.55)';
      ctx.fillText('☯', 0, 2);
      ctx.restore();
    }

    // 环绕飞剑
    if (player.blade > 0) {
      for (let i = 0; i < player.blade; i++) {
        const ang = elapsed * 3.6 + (i * Math.PI * 2) / player.blade;
        const bx = player.x + Math.cos(ang) * 66;
        const by = player.y + Math.sin(ang) * 66;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(ang + Math.PI / 2);
        ctx.shadowColor = '#9ef0d2';
        ctx.shadowBlur = 12;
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
    }
    ctx.restore();
  }

  function drawEnemies() {
    enemies.forEach((e) => {
      ctx.save();
      const wobble = Math.sin(elapsed * 6 + e.animOffset) * (e.kind === 'ghost' ? 3.5 : 1.4);
      ctx.translate(e.x, e.y + wobble);
      if (e.x > player.x) ctx.scale(-1, 1);

      const size = e.kind === 'boss' ? 112 : e.kind === 'guard' ? 60 : 54;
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
      }
      ctx.restore();
    });
  }

  function render() {
    ctx.save();
    if (shake > 0) {
      ctx.translate(rand(-shake, shake), rand(-shake, shake));
    }

    drawBackground();

    // 掌心雷特效
    lightningFx.forEach((f) => {
      const a = f.life / 0.42;
      ctx.save();
      ctx.globalAlpha = Math.min(1, a * 1.6);
      ctx.shadowColor = '#fff1a6';
      ctx.shadowBlur = 24;
      ctx.strokeStyle = '#ffe59a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(f.x - 20, f.y - 220);
      ctx.lineTo(f.x + 10, f.y - 140);
      ctx.lineTo(f.x - 8, f.y - 70);
      ctx.lineTo(f.x, f.y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 242, 162, 0.55)';
      ctx.beginPath();
      ctx.arc(f.x, f.y, 44 * (1 - a) + 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // 火符雨 & 纸人特效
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

    // 飘字
    floatTexts.forEach((t) => {
      ctx.save();
      ctx.globalAlpha = clamp(t.life * 1.8, 0, 1);
      ctx.font = 'bold 16px "Noto Serif SC", serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    });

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
    pointer.x = ((clientX - rect.left) / rect.width) * W;
    pointer.y = ((clientY - rect.top) / rect.height) * H;
  }

  canvas.addEventListener('pointerdown', (e) => {
    pointer.active = true;
    setPointerFromEvent(e);
  });
  window.addEventListener('pointermove', (e) => {
    if (pointer.active) setPointerFromEvent(e);
  });
  window.addEventListener('pointerup', () => {
    pointer.active = false;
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
      hp: Math.ceil(player.hp),
      maxHp: Math.ceil(player.maxHp),
      meritPool: save.merit,
      talents: { ...save.talents },
      clearedStages: [...save.clearedStages],
      enemyCount: enemies.length,
      bossActive: enemies.some((e) => e.kind === 'boss'),
      spritesLoaded: Object.values(sprites).every((s) => s.img.complete && s.img.naturalWidth > 0),
    }),
  };

  renderStagePicker();
  updateHud();
  requestAnimationFrame(loop);
})();
