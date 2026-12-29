/* ==========================================================================
   霓虹蛇域 · Neon Serpent Arena
   A self-contained Canvas 2D snake battle game. No libraries, no network calls.
   ========================================================================== */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const normAngle = (a) => { a %= TAU; return a < 0 ? a + TAU : a; };
  function angleDiff(from, to) { return normAngle(to - from + Math.PI) - Math.PI; }
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rgbCache = new Map();
  function rgb(hex) {
    let c = rgbCache.get(hex);
    if (c) return c;
    const n = parseInt(hex.slice(1), 16);
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(hex, c);
    return c;
  }
  function rgba(hex, a) { const c = rgb(hex); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }
  const fmt = (n) => Math.round(n).toLocaleString('zh-CN');
  function formatTime(sec) {
    if (sec < 60) return `${sec.toFixed(1)}s`;
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, String(v)); } catch (_) { /* private mode etc. */ } }
  };
  function roundedRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  /* ------------------------------------------------------------------------ */
  /* Palette + config                                                         */
  /* ------------------------------------------------------------------------ */
  const SNAKE_PALETTES = [
    { id: 'mint',  label: '薄荷星辉', base: '#1fdfa5', light: '#c8fff2', dark: '#08655a', accent: '#ffe27a', glow: '#3dffd0' },
    { id: 'peach', label: '蜜桃汽水', base: '#ff72ae', light: '#ffe0eb', dark: '#8a2a58', accent: '#ffe8a3', glow: '#ff8ed1' },
    { id: 'blue',  label: '蓝莓电光', base: '#638dff', light: '#d4e1ff', dark: '#293d9e', accent: '#7ffff0', glow: '#7ba2ff' },
    { id: 'amber', label: '落日金橙', base: '#ffad42', light: '#ffe9bd', dark: '#994d19', accent: '#fff09a', glow: '#ffbd55' },
    { id: 'grape', label: '葡萄苏打', base: '#a47cff', light: '#e4d3ff', dark: '#5432a8', accent: '#ff9ce2', glow: '#b992ff' },
    { id: 'lime',  label: '青柠闪电', base: '#a9e84d', light: '#efffbf', dark: '#52841d', accent: '#78f5ff', glow: '#c6ff63' },
    { id: 'cyan',  label: '星河青蓝', base: '#34c9ee', light: '#c8f6ff', dark: '#0f6485', accent: '#ffe488', glow: '#5ee4ff' },
    { id: 'rose',  label: '草莓玫瑰', base: '#ff5e7a', light: '#ffccd6', dark: '#962d45', accent: '#ffe68d', glow: '#ff8199' }
  ];
  const SKIN_CHOICES = ['mint', 'peach', 'blue', 'amber', 'grape', 'lime', 'cyan', 'rose'];
  const ORB_COLORS = ['#5fffe1', '#69b8ff', '#ff8fd8', '#ffe37b', '#b38cff', '#95ff8e', '#ff9f73'];
  const BOT_NAMES = [
    '小番茄', '银河汽水', '芋泥波波', '闪电布丁', '奶盖星球', '焦糖栗子', '薄荷气泡', '夜光草莓',
    '柚子星冰', '跳跳糖', '蜂蜜月亮', '可可云朵', '柠檬汽水', '海盐苏打', '芝士星星', '香草流星',
    '橘子软糖', '麻辣汤圆', '抹茶星球', '蓝莓闪电', '奶油团子', '星尘果冻', '西瓜啵啵', '紫薯星球'
  ];

  const WORLD_RADIUS = 1900;
  const BASE_SPEED = 190;
  const BOOST_SPEED = 322;
  const MIN_BOOST_SCORE = 24;
  const BOOST_DRAIN = 26;
  const START_SCORE = 36;
  const BOT_COUNT = 8;
  const INITIAL_FOOD = 520;
  const MAX_FOOD = 950;
  const MAX_PARTICLES = 900;
  const FONT_CANVAS = '"Microsoft YaHei UI", "PingFang SC", "Noto Sans SC", "Heiti SC", sans-serif';

  /* ------------------------------------------------------------------------ */
  /* Sound — tiny procedural WebAudio effects, no asset files                 */
  /* ------------------------------------------------------------------------ */
  class SoundEngine {
    constructor() {
      this.enabled = store.get('neon-serpent-sound', 'on') !== 'off';
      this.ctx = null;
      this.master = null;
    }
    ensure() {
      try {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          this.ctx = new AC();
          this.master = this.ctx.createGain();
          this.master.gain.value = this.enabled ? 0.5 : 0;
          this.master.connect(this.ctx.destination);
        }
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      } catch (_) { /* sound is optional */ }
    }
    setEnabled(v) {
      this.enabled = !!v;
      store.set('neon-serpent-sound', this.enabled ? 'on' : 'off');
      if (this.master && this.ctx) {
        try { this.master.gain.setTargetAtTime(this.enabled ? 0.5 : 0.0001, this.ctx.currentTime, 0.02); } catch (_) {}
      }
    }
    tone(freq, duration, { type = 'sine', volume = 0.04, slideTo = null, delay = 0 } = {}) {
      if (!this.enabled) return;
      this.ensure();
      if (!this.ctx || !this.master) return;
      try {
        const t = this.ctx.currentTime + delay;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(20, freq), t);
        if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + duration);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
        osc.connect(gain); gain.connect(this.master);
        osc.start(t); osc.stop(t + duration + 0.03);
      } catch (_) {}
    }
    ui() { this.tone(560, 0.07, { type: 'triangle', volume: 0.03, slideTo: 780 }); }
    eat(combo = 1) {
      const f = 540 + Math.min(combo, 12) * 36;
      this.tone(f, 0.085, { type: 'triangle', volume: 0.045, slideTo: f * 1.42 });
      this.tone(f * 2, 0.05, { type: 'sine', volume: 0.014, slideTo: f * 2.3 });
    }
    boostStart() { this.tone(190, 0.2, { type: 'sawtooth', volume: 0.014, slideTo: 350 }); }
    kill() {
      this.tone(660, 0.12, { type: 'triangle', volume: 0.045 });
      this.tone(880, 0.18, { type: 'triangle', volume: 0.03, delay: 0.08 });
    }
    hurt() {
      this.tone(280, 0.55, { type: 'sawtooth', volume: 0.045, slideTo: 65 });
      this.tone(520, 0.26, { type: 'triangle', volume: 0.035, slideTo: 120, delay: 0.045 });
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Snake                                                                    */
  /* ------------------------------------------------------------------------ */
  class Snake {
    constructor(opts) {
      this.id = opts.id;
      this.name = opts.name || '小星蛇';
      this.isPlayer = !!opts.isPlayer;
      this.palette = opts.palette;
      this.score = opts.score;
      this.x = opts.x; this.y = opts.y;
      this.angle = normAngle(opts.angle || 0);
      this.targetAngle = this.angle;
      this.turnRate = opts.turnRate || 4.85;
      this.alive = true;
      this.invuln = opts.invuln || 0;
      this.radius = this.targetRadius();
      this.length = this.targetLength();
      this.trail = [];
      this.samples = [];
      this.sampleSpacing = 8;
      this.boosting = false;
      this.boostDrain = BOOST_DRAIN;
      this.aiBoost = 0;
      this.aiBoostCooldown = 0;
      this.thinkTimer = 0;
      this.aiDesired = this.angle;
      this.wanderAngle = this.angle;
      this.dropTimer = 0;
      this.boostTime = 0;
      this.dashOffset = 0;
      this.eatPulse = 0;
      this.eaten = 0;
      this.deathInfo = null;
      const cos = Math.cos(this.angle), sin = Math.sin(this.angle);
      for (let d = 0; d <= this.length; d += 2.8) this.trail.push({ x: this.x - cos * d, y: this.y - sin * d });
      this.updateSamples();
    }
    targetRadius() { return 11 + Math.min(17, Math.sqrt(Math.max(0, this.score)) * 0.56); }
    targetLength() { return 170 + this.score * 1.18; }
    update(dt) {
      this.invuln = Math.max(0, this.invuln - dt);
      this.eatPulse = Math.max(0, this.eatPulse - dt * 4.2);
      const targetR = this.targetRadius();
      this.radius += (targetR - this.radius) * (1 - Math.exp(-dt * 3.6));
      const targetL = this.targetLength();
      this.length += (targetL - this.length) * (1 - Math.exp(-dt * 6.0));
      const da = angleDiff(this.angle, this.targetAngle);
      const maxTurn = this.turnRate * dt * (this.boosting ? 0.86 : 1);
      this.angle = normAngle(this.angle + clamp(da, -maxTurn, maxTurn));

      if (this.boosting) {
        if (this.score <= MIN_BOOST_SCORE) {
          this.boosting = false;
        } else {
          this.score = Math.max(MIN_BOOST_SCORE, this.score - this.boostDrain * dt);
          this.boostTime += dt;
          if (this.score <= MIN_BOOST_SCORE) this.boosting = false;
        }
      }

      const speed = this.boosting ? BOOST_SPEED : BASE_SPEED;
      this.x += Math.cos(this.angle) * speed * dt;
      this.y += Math.sin(this.angle) * speed * dt;
      this.dashOffset = (this.dashOffset + speed * dt * 0.58) % Math.max(1, this.radius * 2.2);
      this.trail.unshift({ x: this.x, y: this.y });
      this.trimTrail();
      this.updateSamples();
    }
    trimTrail() {
      const pts = this.trail, limit = this.length;
      let acc = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (acc + d >= limit) {
          const t = (limit - acc) / d;
          pts[i] = { x: a.x + dx * t, y: a.y + dy * t };
          pts.length = i + 1;
          return;
        }
        acc += d;
      }
    }
    updateSamples() {
      const pts = this.trail;
      const sp = this.sampleSpacing = Math.max(5.2, this.radius * 0.82);
      const arr = [];
      let acc = 0, next = sp * 0.72;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1e-6;
        while (next <= acc + d) {
          const t = (next - acc) / d;
          arr.push({ x: a.x + dx * t, y: a.y + dy * t });
          next += sp;
        }
        acc += d;
      }
      this.pathLen = acc;
      this.samples = arr;
    }
    tailPoint() { return this.trail.length ? this.trail[this.trail.length - 1] : this; }
  }

  /* ------------------------------------------------------------------------ */
  /* Game                                                                     */
  /* ------------------------------------------------------------------------ */
  class Game {
    constructor() {
      const $ = (id) => document.getElementById(id);
      this.canvas = $('gameCanvas');
      this.ctx = this.canvas.getContext('2d', { alpha: false });
      this.minimap = $('minimap');
      this.mctx = this.minimap.getContext('2d');
      this.mmSize = 280;
      this.minimap.width = this.mmSize;
      this.minimap.height = this.mmSize;

      this.dom = {
        menu: $('menuScreen'), hud: $('hud'), pause: $('pauseScreen'), gameover: $('gameoverScreen'),
        scoreValue: $('scoreValue'), rankValue: $('rankValue'), orbValue: $('orbValue'),
        leaderboardRows: $('leaderboardRows'), boostBtn: $('boostBtn'), toast: $('toast'),
        joystick: $('joystick'), joystickKnob: document.querySelector('#joystick .joystick-knob'),
        menuBest: $('menuBest'), finalScore: $('finalScore'), finalRank: $('finalRank'),
        finalTime: $('finalTime'), finalKills: $('finalKills'), finalBest: $('finalBest'),
        resultReason: $('resultReason'), resultTitle: $('resultTitle'), newBestBadge: $('newBestBadge'),
        skinList: $('skinList'), skinName: $('skinName'), soundBtn: $('soundBtn')
      };

      this.state = 'menu';
      this.time = 0;
      this.elapsed = 0;
      this.lastTime = 0;
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = 1;
      this.runCount = 0;
      this.best = parseInt(store.get('neon-serpent-best', '0'), 10) || 0;
      this.selectedSkin = store.get('neon-serpent-skin', 'mint');
      if (!SKIN_CHOICES.includes(this.selectedSkin)) this.selectedSkin = 'mint';
      try {
        const query = new URLSearchParams(location.search);
        const s = query.get('seed');
        this.fixedSeed = s && /^[0-9]+$/.test(s) ? Number(s) >>> 0 : null;
      } catch (_) { this.fixedSeed = null; }

      this.sound = new SoundEngine();
      this.cam = { x: 0, y: 0, zoom: 0.95, shake: 0, shakeX: 0, shakeY: 0 };
      this.input = { keys: new Set(), boostKey: false, boostMouse: false, boostTouch: false, mouseX: 0, mouseY: 0, hasMouse: false, boostPointerId: null };
      this.joystick = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0, mag: 0 };

      this.food = [];
      this.snakes = [];
      this.player = null;
      this.particles = [];
      this.floaters = [];
      this.rings = [];
      this.respawnTimers = [];
      this.playerKills = 0;
      this.combo = 0;
      this.comboTimer = 0;
      this.hudTimer = 0;
      this.orbSprites = new Map();
      this.skinTextures = new Map();
      this.loadSkinTextures();
      this.deathPos = { x: 0, y: 0 };
      this.finalScore = 0;
      this.finalRank = 1;
      this.deathTimer = 0;
      this._lbSig = '';
      this._hudScore = -1;
      this._hudRank = -1;
      this._hudOrbs = -1;
      this._toastTimer = null;
      this.skinButtons = [];
      this.rng = mulberry32(1234567);

      this.buildBackdrop();
      this.buildSkinButtons();
      this.updateSoundUi();
      this.updateMenuBest();
      this.bindUi();
      this.bindInput();
      this.resize();
      window.addEventListener('resize', () => this.resize());
      document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'playing') this.pause(); });
      window.addEventListener('blur', () => { if (this.state === 'playing') this.pause(); });
      this.lastTime = performance.now();
      requestAnimationFrame((ts) => this.frame(ts));
    }

    /* ------------------------------ UI helpers ------------------------------ */
    buildSkinButtons() {
      this.dom.skinList.replaceChildren();
      this.skinButtons = SKIN_CHOICES.map((id) => {
        const p = SNAKE_PALETTES.find((x) => x.id === id);
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'skin-swatch'; b.dataset.skin = id;
        b.title = p.label; b.setAttribute('aria-label', `蛇灵皮肤：${p.label}`);
        b.setAttribute('role', 'radio');
        b.style.setProperty('--light', p.light); b.style.setProperty('--base', p.base);
        b.style.setProperty('--dark', p.dark); b.style.setProperty('--glow', p.glow);
        // Live jewel-scale thumbnails from the same SDXL skin tiles now used on the snakes.
        b.style.backgroundImage = `url("assets/skins/skin-${id}-tile.webp")`;
        b.style.backgroundSize = '430% 430%';
        b.style.backgroundPosition = '50% 44%';
        this.dom.skinList.appendChild(b);
        return b;
      });
      this.applySkinUi();
    }
    applySkinUi() {
      const p = SNAKE_PALETTES.find((x) => x.id === this.selectedSkin) || SNAKE_PALETTES[0];
      this.dom.skinName.textContent = p.label;
      for (const b of this.skinButtons) {
        const on = b.dataset.skin === this.selectedSkin;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
      }
    }
    paletteById(id) { return SNAKE_PALETTES.find((p) => p.id === id) || SNAKE_PALETTES[0]; }
    updateMenuBest() { this.dom.menuBest.textContent = fmt(this.best || 0); }
    getShareUrl() {
      const loc = window.location;
      const local = !loc.hostname || loc.hostname === 'localhost' || loc.hostname === '127.0.0.1';
      if ((loc.protocol === 'http:' || loc.protocol === 'https:') && !local) return loc.origin + loc.pathname;
      return 'https://git-chn2007.github.io/neon-serpent/';
    }
    async shareGame(btn) {
      const url = this.getShareUrl();
      const title = '霓虹蛇域 · Neon Serpent Arena';
      const text = '来星域一决高下！一款打开就能玩的贪吃蛇大作战风格免费小游戏。';
      // Phones get the native share sheet (WeChat, friends, etc.); desktops copy the link for pasting anywhere.
      const prefersNativeShare = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      if (prefersNativeShare && navigator.share) {
        try { await navigator.share({ title, text, url }); return; } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      let copied = false;
      try {
        if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(url); copied = true; }
      } catch (_) {}
      if (!copied) {
        try {
          const ta = document.createElement('textarea');
          ta.value = url; ta.setAttribute('readonly', '');
          ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
          document.body.appendChild(ta); ta.select();
          copied = document.execCommand('copy'); ta.remove();
        } catch (_) {}
      }
      const label = btn.querySelector('.share-text');
      const glyph = btn.querySelector('.share-glyph');
      if (label) { label.textContent = copied ? '已复制' : '复制链接'; btn.title = copied ? '链接已复制，发给好友吧！' : '复制游戏链接'; }
      if (glyph) glyph.textContent = copied ? '✓' : '↗';
      if (copied) this.sound.ui();
      clearTimeout(this._shareTimer);
      this._shareTimer = setTimeout(() => {
        if (label) { label.textContent = '分享'; btn.title = '把游戏分享给好友'; }
        if (glyph) glyph.textContent = '↗';
      }, 2300);
    }
    updateSoundUi() {
      this.dom.soundBtn.textContent = this.sound.enabled ? '🔊' : '🔇';
      this.dom.soundBtn.title = this.sound.enabled ? '音效：开' : '音效：关';
      this.dom.soundBtn.setAttribute('aria-label', this.sound.enabled ? '关闭音效' : '开启音效');
      this.dom.soundBtn.setAttribute('aria-pressed', this.sound.enabled ? 'true' : 'false');
    }
    toast(text, color = '#8effdf', life = 2.0) {
      const el = this.dom.toast;
      clearTimeout(this._toastTimer);
      el.textContent = text;
      el.style.setProperty('--toast-color', color);
      el.classList.remove('show');
      void el.offsetWidth;
      el.classList.add('show');
      this._toastTimer = setTimeout(() => el.classList.remove('show'), Math.max(900, life * 1000));
    }
    setScreen(name) {
      this.dom.menu.classList.toggle('hidden', name !== 'menu');
      this.dom.hud.classList.toggle('hidden', name === 'menu');
      this.dom.pause.classList.toggle('hidden', name !== 'paused');
      this.dom.gameover.classList.toggle('hidden', name !== 'gameover');
      document.body.classList.toggle('is-playing', name === 'playing');
    }

    /* ------------------------------ Input binding --------------------------- */
    bindUi() {
      const click = (el, fn) => el.addEventListener('click', (e) => { this.sound.ensure(); fn(e); });
      click(this.dom.skinList, (e) => {
        const b = e.target.closest('.skin-swatch');
        if (!b) return;
        this.selectedSkin = b.dataset.skin;
        store.set('neon-serpent-skin', this.selectedSkin);
        this.applySkinUi(); this.sound.ui();
      });
      click(document.getElementById('playBtn'), () => { this.sound.ui(); this.startRun(); });
      click(document.getElementById('shareBtn'), (e) => { this.shareGame(e.currentTarget); });
      click(document.getElementById('pauseBtn'), () => this.pause());
      click(this.dom.soundBtn, () => { this.sound.setEnabled(!this.sound.enabled); this.updateSoundUi(); if (this.sound.enabled) this.sound.ui(); });
      click(document.getElementById('resumeBtn'), () => this.resume());
      click(document.getElementById('restartFromPauseBtn'), () => this.startRun());
      click(document.getElementById('quitFromPauseBtn'), () => this.returnToMenu());
      click(document.getElementById('retryBtn'), () => { this.sound.ui(); this.startRun(); });
      click(document.getElementById('homeBtn'), () => { this.sound.ui(); this.returnToMenu(); });

      // Dedicated boost button (mouse / touch). It holds independently of steering touch.
      const downBoost = (e) => {
        if (this.state !== 'playing') return;
        e.preventDefault(); e.stopPropagation();
        this.sound.ensure();
        this.input.boostTouch = true;
        this.input.boostPointerId = e.pointerId;
        this.dom.boostBtn.classList.add('is-boosting');
        try { this.dom.boostBtn.setPointerCapture(e.pointerId); } catch (_) {}
      };
      const upBoost = (e) => {
        if (this.input.boostPointerId === e.pointerId || e.pointerId === undefined) {
          this.input.boostTouch = false; this.input.boostPointerId = null;
          this.dom.boostBtn.classList.remove('is-boosting');
        }
      };
      this.dom.boostBtn.addEventListener('pointerdown', downBoost);
      this.dom.boostBtn.addEventListener('pointerup', upBoost);
      this.dom.boostBtn.addEventListener('pointercancel', upBoost);
      this.dom.boostBtn.addEventListener('lostpointercapture', upBoost);
      this.dom.boostBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    bindInput() {
      this.canvas.addEventListener('pointerdown', (e) => {
        if (this.state !== 'playing') return;
        if (e.pointerType === 'touch' || e.pointerType === 'pen') {
          if (this.joystick.active) return;
          this.joystick.active = true;
          this.joystick.id = e.pointerId;
          this.joystick.ox = e.clientX; this.joystick.oy = e.clientY;
          this.joystick.dx = 0; this.joystick.dy = 0; this.joystick.mag = 0;
          this.showJoystick(e.clientX, e.clientY);
          try { this.canvas.setPointerCapture(e.pointerId); } catch (_) {}
          e.preventDefault();
        } else if (e.button === 0) {
          this.input.boostMouse = true;
          e.preventDefault();
        }
      });
      window.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'mouse' && this.state === 'playing') {
          this.input.mouseX = e.clientX; this.input.mouseY = e.clientY; this.input.hasMouse = true;
        }
        if (this.joystick.active && e.pointerId === this.joystick.id) {
          let dx = e.clientX - this.joystick.ox, dy = e.clientY - this.joystick.oy;
          this.joystick.dx = dx; this.joystick.dy = dy; this.joystick.mag = Math.hypot(dx, dy);
          const max = 38, len = Math.hypot(dx, dy);
          const k = len > max ? max / len : 1;
          this.dom.joystickKnob.style.transform = `translate3d(${(dx * k).toFixed(1)}px, ${(dy * k).toFixed(1)}px, 0)`;
        }
      }, { passive: true });
      const endPointer = (e) => {
        if (this.joystick.active && e.pointerId === this.joystick.id) this.endJoystick();
        if (e.pointerType === 'mouse' || e.pointerId === undefined) this.input.boostMouse = false;
      };
      window.addEventListener('pointerup', endPointer);
      window.addEventListener('pointercancel', endPointer);
      window.addEventListener('keydown', (e) => {
        if (e.code === 'KeyP' || e.code === 'Escape') {
          if (this.state === 'playing') { e.preventDefault(); this.pause(); return; }
          if (this.state === 'paused') { e.preventDefault(); this.resume(); return; }
        }
        if (this.state !== 'playing') return;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
        this.input.keys.add(e.code);
        if (e.code === 'Space') this.input.boostKey = true;
      });
      window.addEventListener('keyup', (e) => {
        this.input.keys.delete(e.code);
        if (e.code === 'Space') this.input.boostKey = false;
      });
      window.addEventListener('contextmenu', (e) => { if (e.target === this.canvas || this.dom.boostBtn.contains(e.target)) e.preventDefault(); });
    }

    showJoystick(x, y) {
      const el = this.dom.joystick;
      el.style.left = `${x}px`; el.style.top = `${y}px`;
      this.dom.joystickKnob.style.transform = 'translate3d(0,0,0)';
      el.classList.remove('hidden');
    }
    endJoystick() {
      this.joystick.active = false; this.joystick.id = null;
      this.joystick.dx = 0; this.joystick.dy = 0; this.joystick.mag = 0;
      this.dom.joystick.classList.add('hidden');
      this.dom.joystickKnob.style.transform = 'translate3d(0,0,0)';
    }
    resetInputState() {
      this.input.keys.clear();
      this.input.boostKey = false; this.input.boostMouse = false; this.input.boostTouch = false;
      this.input.hasMouse = false; this.input.boostPointerId = null;
      this.dom.boostBtn.classList.remove('is-boosting');
      this.endJoystick();
    }
    resize() {
      this.width = window.innerWidth; this.height = window.innerHeight;
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(this.width * this.dpr));
      const h = Math.max(1, Math.round(this.height * this.dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
      this.canvas.style.width = `${this.width}px`; this.canvas.style.height = `${this.height}px`;
    }

    /* ------------------------------ Lifecycle ------------------------------- */
    updatePlayerAim() {
      const p = this.player, k = this.input.keys;
      let dx = 0, dy = 0;
      if (k.has('KeyA') || k.has('ArrowLeft')) dx -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) dx += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) dy -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) dy += 1;
      if (dx !== 0 || dy !== 0) { p.targetAngle = Math.atan2(dy, dx); return; }
      const j = this.joystick;
      if (j.active && j.mag > 6) { p.targetAngle = Math.atan2(j.dy, j.dx); return; }
      if (this.input.hasMouse) {
        const zoom = this.cam.zoom;
        const sx = this.width / 2 + (p.x - this.cam.x) * zoom + this.cam.shakeX;
        const sy = this.height / 2 + (p.y - this.cam.y) * zoom + this.cam.shakeY;
        const mx = this.input.mouseX - sx, my = this.input.mouseY - sy;
        if (mx * mx + my * my > 36) p.targetAngle = Math.atan2(my, mx);
      }
    }

    targetZoom() {
      const base = this.width < 760
        ? (this.width < 420 ? 0.78 : 0.84)
        : clamp(Math.min(this.width / 1400, this.height / 860), 0.80, 1.05);
      const r = this.player ? this.player.radius : 14.5;
      return base * clamp(Math.pow(15 / r, 0.32), 0.66, 1.04);
    }

    startRun() {
      this.sound.ensure();
      this.resetInputState();
      clearTimeout(this._toastTimer);
      this.dom.toast.classList.remove('show');
      this.runCount++;
      const rawSeed = this.fixedSeed !== null ? this.fixedSeed + (this.runCount - 1) * 7919 : (Date.now() & 0x7fffffff) + this.runCount * 104729;
      this.rng = mulberry32(rawSeed >>> 0);
      this.food = []; this.snakes = []; this.particles = []; this.floaters = []; this.rings = []; this.respawnTimers = [];
      this.playerKills = 0; this.combo = 0; this.comboTimer = 0;
      this.elapsed = 0; this.deathTimer = 0; this.finalScore = 0; this.finalRank = 1;
      this._lbSig = ''; this._hudScore = -1; this._hudRank = -1; this._hudOrbs = -1; this._hudScorePulse = 0;
      this.usedBotNames = new Set();

      const palette = this.paletteById(this.selectedSkin);
      const player = new Snake({ id: 'player', name: '小星蛇', isPlayer: true, palette, x: 0, y: 0, angle: -Math.PI / 2, score: START_SCORE, turnRate: 4.9, invuln: 1.8 });
      this.player = player;
      this.snakes.push(player);
      for (let i = 0; i < BOT_COUNT; i++) this.spawnBot(true);

      let created = 0, attempts = 0;
      while (created < INITIAL_FOOD && attempts < INITIAL_FOOD * 8) {
        attempts++;
        const rr = Math.sqrt(this.rng()) * (WORLD_RADIUS - 150);
        const aa = this.rng() * TAU;
        const x = Math.cos(aa) * rr, y = Math.sin(aa) * rr;
        if (Math.hypot(x, y) < 170) continue;
        this.food.push(this.makeOrb(x, y));
        created++;
      }

      this.cam.x = player.x; this.cam.y = player.y; this.cam.zoom = this.targetZoom();
      this.cam.shake = 0; this.cam.shakeX = 0; this.cam.shakeY = 0;
      this.state = 'playing';
      this.setScreen('playing');
      this.hudTimer = 0;
      this.updateHud(true);
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      this.toast('星域开启 ✦ 吃光球长大，按住左键 / 空格冲刺', '#9dffea', 2.4);
    }

    pause() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      this.resetInputState();
      this.setScreen('paused');
      this.sound.ui();
    }
    resume() {
      if (this.state !== 'paused') return;
      this.state = 'playing';
      this.resetInputState();
      this.setScreen('playing');
      this.lastTime = performance.now();
      this.sound.ensure();
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    }
    returnToMenu() {
      clearTimeout(this._toastTimer);
      this.dom.toast.classList.remove('show');
      this.state = 'menu';
      this.resetInputState();
      this.setScreen('menu');
      this.updateMenuBest();
      this.player = null; this.snakes = []; this.food = []; this.particles = []; this.rings = []; this.floaters = [];
    }
    finishRun() {
      if (this.state !== 'dying') return;
      this.state = 'gameover';
      this.setScreen('gameover');
      document.body.classList.remove('is-playing');
      const newBest = this.finalScore > this.best;
      if (newBest) { this.best = this.finalScore; store.set('neon-serpent-best', this.best); }
      this.dom.finalScore.textContent = fmt(this.finalScore);
      this.dom.finalBest.textContent = fmt(this.best);
      this.dom.finalRank.textContent = `#${this.finalRank}`;
      this.dom.finalTime.textContent = formatTime(this.elapsed);
      this.dom.finalKills.textContent = String(this.playerKills);
      this.dom.newBestBadge.classList.toggle('hidden', !newBest);
      const info = this.player.deathInfo || {};
      let title = '星域陨落', reason = '这条星域暂时不属于你——再来一局吧！';
      if (info.cause === 'boundary') {
        title = '撞上星域边界';
        reason = '哎哟，游得太靠边啦！下次提前转回星域中央，稳稳吃掉眼前的光球。';
      } else if (info.cause === 'duel') {
        title = '正面相撞！';
        reason = `你和「${info.other ? info.other.name : '对手'}」头对头撞在一起，真是棋逢对手。`;
      } else if (info.killer) {
        title = '哎呀，撞上啦';
        reason = `你撞上了「${info.killer.name}」的身体。记住：绕着对手的头走，让它来撞你的尾巴！`;
      }
      this.dom.resultTitle.textContent = title;
      this.dom.resultReason.textContent = reason;
      this.updateMenuBest();
    }

    /* ------------------------------ World creation -------------------------- */
    pickBotName() {
      const active = new Set(this.snakes.filter((s) => s.alive && !s.isPlayer).map((s) => s.name));
      const pool = BOT_NAMES.filter((n) => !active.has(n) && !this.usedBotNames.has(n));
      let name;
      if (pool.length) name = pool[Math.floor(this.rng() * pool.length)];
      else {
        const fallback = BOT_NAMES.filter((n) => !active.has(n));
        name = fallback.length ? fallback[Math.floor(this.rng() * fallback.length)] : `星灵 ${Math.floor(this.rng() * 90 + 10)}`;
      }
      this.usedBotNames.add(name);
      return name;
    }

    findBotSpawn() {
      for (let attempt = 0; attempt < 40; attempt++) {
        const rr = 520 + this.rng() * (WORLD_RADIUS - 920);
        const aa = this.rng() * TAU;
        const x = Math.cos(aa) * rr, y = Math.sin(aa) * rr;
        let ok = true;
        for (const s of this.snakes) {
          if (!s.alive) continue;
          if (Math.hypot(s.x - x, s.y - y) < 260 + s.radius) { ok = false; break; }
        }
        if (ok) return { x, y };
      }
      const aa = this.rng() * TAU;
      return { x: Math.cos(aa) * 900, y: Math.sin(aa) * 900 };
    }

    spawnBot(initial = false) {
      const pos = this.findBotSpawn();
      const playerPalette = this.selectedSkin;
      let palette = SNAKE_PALETTES[Math.floor(this.rng() * SNAKE_PALETTES.length)];
      for (let tries = 1; tries < 8 && palette.id === playerPalette; tries++) {
        palette = SNAKE_PALETTES[Math.floor(this.rng() * SNAKE_PALETTES.length)];
      }
      const score = initial ? 52 + Math.pow(this.rng(), 1.45) * 195 : 38 + this.rng() * 74;
      const towardCenter = Math.atan2(-pos.y, -pos.x) + (this.rng() - 0.5) * 1.15;
      const bot = new Snake({
        id: `bot-${this.runCount}-${this.snakes.length}-${Math.floor(this.rng() * 1e6)}`,
        name: this.pickBotName(), palette, x: pos.x, y: pos.y,
        angle: towardCenter, score, turnRate: 3.75 + this.rng() * 0.82, invuln: 1.6
      });
      bot.isPlayer = false;
      bot.thinkTimer = this.rng() * 0.2;
      bot.wanderAngle = bot.angle + (this.rng() - 0.5) * 1.4;
      bot.aiDesired = bot.angle;
      this.snakes.push(bot);
      return bot;
    }

    makeOrb(x, y, kindOverride = null) {
      const roll = this.rng();
      let kind = kindOverride, r, value, color;
      if (kind === 'star') {
        r = 10 + this.rng() * 3; value = 58 + Math.floor(this.rng() * 22); color = '#ffe27a';
      } else if (kind === 'big') {
        r = 6.8 + this.rng() * 2.6; value = 22 + Math.floor(this.rng() * 16);
        color = ['#ff8fd8', '#ffd36e', '#b38cff', '#74eaff'][Math.floor(this.rng() * 4)];
      } else {
        if (roll < 0.034 && !kind) { kind = 'star'; r = 10 + this.rng() * 3; value = 58 + Math.floor(this.rng() * 22); color = '#ffe27a'; }
        else if (roll < 0.19 && !kind) { kind = 'big'; r = 6.8 + this.rng() * 2.6; value = 22 + Math.floor(this.rng() * 16); color = ['#ff8fd8', '#ffd36e', '#b38cff', '#74eaff'][Math.floor(this.rng() * 4)]; }
        else { kind = kind || 'small'; r = 3.5 + this.rng() * 2.3; value = Math.max(6, Math.round(r * 1.9 + 3)); color = ORB_COLORS[Math.floor(this.rng() * ORB_COLORS.length)]; }
      }
      return { x, y, r, value, color, kind, phase: this.rng() * TAU, vx: 0, vy: 0 };
    }

    addParticle(p) {
      this.particles.push(p);
      if (this.particles.length > MAX_PARTICLES) this.particles.splice(0, this.particles.length - MAX_PARTICLES);
    }
    burst(x, y, color, count = 8, power = 1) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * TAU, sp = (26 + Math.random() * 125) * power;
        const life = 0.28 + Math.random() * 0.5;
        this.addParticle({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 10, life, maxLife: life, size: 1.3 + Math.random() * 2.6, color: i % 4 === 0 ? '#ffffff' : color, drag: 3.2 });
      }
    }
    addFloater(x, y, text, color, size = 15, life = 0.95) {
      this.floaters.push({ x, y, text, color, size, life, maxLife: life });
      if (this.floaters.length > 60) this.floaters.shift();
    }
    emitBoost(s, dt) {
      s.boostTick = (s.boostTick || 0) - dt;
      if (s.boostTick > 0) return;
      s.boostTick = s.isPlayer ? 0.028 : 0.055;
      const tail = s.tailPoint();
      const life = 0.3 + Math.random() * 0.26;
      this.addParticle({
        x: tail.x + (Math.random() - 0.5) * s.radius, y: tail.y + (Math.random() - 0.5) * s.radius,
        vx: (Math.random() - 0.5) * 46 - Math.cos(s.angle) * 40, vy: (Math.random() - 0.5) * 46 - Math.sin(s.angle) * 40,
        life, maxLife: life, size: s.radius * (0.22 + Math.random() * 0.28),
        color: Math.random() < 0.5 ? s.palette.glow : s.palette.accent, drag: 2.4
      });
    }
    spawnBoostOrb(s) {
      const tail = s.tailPoint();
      const a = Math.random() * TAU;
      this.food.push({
        x: tail.x + (Math.random() - 0.5) * s.radius, y: tail.y + (Math.random() - 0.5) * s.radius,
        r: Math.max(2.8, s.radius * 0.25), value: 1, color: s.palette.glow, kind: 'boost',
        phase: Math.random() * TAU, vx: Math.cos(a) * 25, vy: Math.sin(a) * 25
      });
      if (this.food.length > MAX_FOOD) this.food.splice(0, this.food.length - MAX_FOOD);
    }
    dropCorpse(s) {
      const total = Math.round(Math.max(12, s.score * 0.72));
      const count = Math.min(46, Math.max(8, Math.floor(s.samples.length * 0.62)));
      if (!s.samples.length) return;
      const per = Math.max(2, Math.floor(total / count));
      let remainder = total - per * count;
      const step = Math.max(1, Math.floor(s.samples.length / count));
      const colors = [s.palette.accent, s.palette.base, s.palette.glow];
      let idx = 0;
      for (let i = 0; i < s.samples.length && idx < count; i += step, idx++) {
        const p = s.samples[i], a = Math.random() * TAU, speed = 18 + Math.random() * 70;
        this.food.push({
          x: p.x + (Math.random() - 0.5) * s.radius * 0.7, y: p.y + (Math.random() - 0.5) * s.radius * 0.7,
          r: clamp(s.radius * 0.29 + Math.random() * 1.6, 3.2, 7.2), value: per + (idx === 0 ? remainder : 0),
          color: colors[idx % 3], kind: 'drop', phase: Math.random() * TAU,
          vx: Math.cos(a) * speed, vy: Math.sin(a) * speed
        });
      }
      if (this.food.length > MAX_FOOD + 100) this.food.splice(0, this.food.length - (MAX_FOOD + 100));
    }

    /* ------------------------------ Bot brain ------------------------------- */
    planBot(bot) {
      let bestOrb = null, bestScore = -Infinity, bestDist = 0;
      for (const orb of this.food) {
        const dx = orb.x - bot.x, dy = orb.y - bot.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > 540 * 540) continue;
        const d = Math.sqrt(d2) || 1;
        const diff = Math.abs(angleDiff(bot.angle, Math.atan2(dy, dx)));
        if (diff > 1.42 && d > 75) continue;
        const score = orb.value / (d + 48) - diff * 0.006 + (orb.kind === 'star' ? 0.055 : 0) + (orb.kind === 'drop' ? 0.02 : 0);
        if (score > bestScore) { bestScore = score; bestOrb = orb; bestDist = d; }
      }
      let desired = bestOrb ? Math.atan2(bestOrb.y - bot.y, bestOrb.x - bot.x) : bot.wanderAngle;
      if (!bestOrb) { bot.wanderAngle += (this.rng() - 0.5) * 0.42; desired = bot.wanderAngle; }

      const dc = Math.hypot(bot.x, bot.y);
      if (dc > WORLD_RADIUS - 360) {
        const inward = Math.atan2(-bot.y, -bot.x);
        desired = inward + Math.sin(this.time * 0.22 + bot.x * 0.011) * 0.23;
      }

      // Look a little ahead and bend away from other snakes' bodies and heads.
      let rx = 0, ry = 0, threat = 0;
      const ahead = bot.radius * 2 + 42;
      const px = bot.x + Math.cos(bot.angle) * ahead, py = bot.y + Math.sin(bot.angle) * ahead;
      for (const other of this.snakes) {
        if (other === bot || !other.alive) continue;
        const hd = Math.hypot(other.x - bot.x, other.y - bot.y);
        if (hd > 1100) continue;
        // repulsion from a rival head so they don't blindly duel in a straight line
        const hlimit = (bot.radius + other.radius) * 3.4 + 25;
        if (hd < hlimit) {
          const w = (hlimit - hd) / hlimit;
          rx += (bot.x - other.x) / (hd + 1) * w * 1.25;
          ry += (bot.y - other.y) / (hd + 1) * w * 1.25;
          threat += w * 0.7;
        }
        if (hd > 900) continue;
        const samples = other.samples;
        for (let i = 1; i < samples.length; i += 2) {
          const p = samples[i];
          const dx = px - p.x, dy = py - p.y;
          if (Math.abs(dx) > 350 || Math.abs(dy) > 350) continue;
          const safe = other.radius + bot.radius + 20;
          const pd = Math.hypot(dx, dy);
          if (pd < safe + 28) {
            const w = (safe + 28 - pd) / (safe + 28);
            const bx = bot.x - p.x, by = bot.y - p.y;
            const bd = Math.hypot(bx, by) + 1;
            rx += bx / bd * w * 2.4; ry += by / bd * w * 2.4; threat += w * 1.6;
          }
        }
      }
      if (threat > 0.001) {
        desired = Math.atan2(Math.sin(desired) + ry * 2.8, Math.cos(desired) + rx * 2.8);
      }
      bot.aiDesired = desired;
      bot.aiBoostCooldown = Math.max(0, (bot.aiBoostCooldown || 0) - 0.2);
      if (bot.aiBoost <= 0 && bestOrb && bestDist < 285 && bot.score > 58 && bot.aiBoostCooldown <= 0 && this.rng() < 0.035) {
        bot.aiBoost = 0.58; bot.aiBoostCooldown = 2.2;
      }
    }
    updateBot(bot, dt) {
      bot.aiBoost = Math.max(0, bot.aiBoost - dt);
      if (bot.aiBoostCooldown > 0) bot.aiBoostCooldown = Math.max(0, bot.aiBoostCooldown - dt);
      bot.boosting = bot.aiBoost > 0 && bot.score > MIN_BOOST_SCORE + 4;
      bot.thinkTimer -= dt;
      if (bot.thinkTimer <= 0) {
        bot.thinkTimer = 0.115 + this.rng() * 0.09;
        this.planBot(bot);
      }
      bot.targetAngle = bot.aiDesired;
      const dc = Math.hypot(bot.x, bot.y);
      if (dc > WORLD_RADIUS - 240) {
        const inward = Math.atan2(-bot.y, -bot.x);
        bot.aiDesired = inward; bot.targetAngle = inward; bot.aiBoost = 0; bot.boosting = false;
      }
    }

    /* ------------------------------ Eating + death -------------------------- */
    onEat(s, orb) {
      s.score += orb.value;
      s.eaten++;
      s.eatPulse = 1;
      if (s.isPlayer) {
        this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
        this.comboTimer = 1.65;
        this.sound.eat(this.combo);
        this.addFloater(orb.x + 31, orb.y - 19, `+${orb.value}`, orb.value >= 50 ? '#ffe27a' : orb.color, orb.value >= 50 ? 21 : 15);
        if (this.combo >= 2) this.addFloater(orb.x + 21, orb.y - 53, `连食 ×${Math.min(this.combo, 9)}`, '#ffb0e6', 12, 0.8);
        if (orb.kind === 'star') { this.toast('✦ 星曜果！大补能量', '#ffe58a', 1.3); this.sound.kill(); }
        this.burst(orb.x, orb.y, orb.color, orb.value >= 50 ? 12 : 6, orb.value >= 50 ? 1.25 : 1);
        if (orb.value >= 50) this.rings.push({ x: orb.x, y: orb.y, r: orb.r * 1.5, to: orb.r * 8, life: 0.42, maxLife: 0.42, color: orb.color });
      } else if (orb.value >= 50) {
        this.burst(orb.x, orb.y, orb.color, 4, 0.8);
      }
    }
    handleEating() {
      for (const s of this.snakes) {
        if (!s.alive) continue;
        for (let i = this.food.length - 1; i >= 0; i--) {
          const orb = this.food[i];
          const dx = orb.x - s.x, dy = orb.y - s.y;
          const reach = s.radius + orb.r * 0.64;
          if (dx * dx + dy * dy < reach * reach) {
            this.food[i] = this.food[this.food.length - 1]; this.food.pop();
            this.onEat(s, orb);
          }
        }
      }
    }
    handleCollisions() {
      const list = this.snakes.filter((s) => s.alive);
      const deaths = new Map();
      for (const s of list) {
        if (Math.hypot(s.x, s.y) + s.radius * 0.92 > WORLD_RADIUS) deaths.set(s, { cause: 'boundary' });
      }
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i], b = list[j];
          const dx = a.x - b.x, dy = a.y - b.y;
          const rr = (a.radius + b.radius) * 0.82;
          if (dx * dx + dy * dy < rr * rr) {
            if (!deaths.has(a)) deaths.set(a, { cause: 'duel', other: b });
            if (!deaths.has(b)) deaths.set(b, { cause: 'duel', other: a });
          }
        }
      }
      for (const a of list) {
        if (deaths.has(a) || a.invuln > 0) continue;
        let hit = null;
        for (const b of list) {
          if (b === a || !b.alive) continue;
          const reach = a.radius * 0.62 + b.radius * 0.9;
          const reach2 = reach * reach;
          for (let k = 0; k < b.samples.length; k++) {
            const p = b.samples[k];
            if (Math.abs(p.x - a.x) > reach || Math.abs(p.y - a.y) > reach) continue;
            const dx = p.x - a.x, dy = p.y - a.y;
            if (dx * dx + dy * dy < reach2) { hit = b; break; }
          }
          if (hit) break;
        }
        if (hit) deaths.set(a, { cause: 'body', killer: hit });
      }
      for (const [s, info] of deaths) this.killSnake(s, info);
    }
    killSnake(s, info) {
      if (!s.alive) return;
      s.alive = false; s.boosting = false; s.deathInfo = info;
      const impact = s.radius * this.cam.zoom;
      this.rings.push({ x: s.x, y: s.y, r: s.radius * 1.35, to: s.radius * 7.4, life: 0.6, maxLife: 0.6, color: s.palette.glow });
      this.burst(s.x, s.y, s.palette.glow, Math.min(46, 20 + Math.floor(s.score * 0.05)), 1.35);
      this.burst(s.x, s.y, s.palette.accent, 10, 0.95);
      this.dropCorpse(s);
      if (s.isPlayer) {
        this.deathPos.x = s.x; this.deathPos.y = s.y;
        this.state = 'dying'; this.deathTimer = 0.92;
        this.cam.shake = Math.max(this.cam.shake, 16);
        this.finalScore = Math.floor(s.score);
        this.finalRank = 1 + this.snakes.filter((o) => o !== s && o.alive && o.score > s.score).length;
        this.player.boosting = false;
        this.sound.hurt();
      } else {
        if (info.killer === this.player) {
          this.playerKills++;
          this.toast(`⚔ 你淘汰了「${s.name}」！`, s.palette.light, 2.0);
          this.sound.kill();
          this.burst(s.x, s.y, s.palette.accent, 16, 1.3);
        }
        this.respawnTimers.push(1.35 + this.rng() * 1.05);
        if (this.player && this.player.alive) {
          const dist = Math.hypot(s.x - this.player.x, s.y - this.player.y);
          if (dist < 620) this.cam.shake = Math.max(this.cam.shake, 3 + (1 - dist / 620) * (3 + impact * 0.02));
        }
      }
    }

    /* ------------------------------ Simulation ------------------------------ */
    updateEffects(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) { this.particles[i] = this.particles[this.particles.length - 1]; this.particles.pop(); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        const damp = Math.exp(-p.drag * dt);
        p.vx *= damp; p.vy *= damp;
      }
      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i];
        r.life -= dt;
        if (r.life <= 0) { this.rings.splice(i, 1); continue; }
        r.r += (r.to - r.r) * Math.min(1, dt * 9);
      }
      for (let i = this.floaters.length - 1; i >= 0; i--) {
        const f = this.floaters[i];
        f.life -= dt; f.y -= 34 * dt;
        if (f.life <= 0) this.floaters.splice(i, 1);
      }
    }
    updateFood(dt) {
      for (const o of this.food) {
        if (!o.vx && !o.vy) continue;
        o.x += o.vx * dt; o.y += o.vy * dt;
        const damp = Math.exp(-2.6 * dt);
        o.vx *= damp; o.vy *= damp;
        if (Math.abs(o.vx) < 0.5) o.vx = 0;
        if (Math.abs(o.vy) < 0.5) o.vy = 0;
        const dc = Math.hypot(o.x, o.y);
        if (dc > WORLD_RADIUS - 30) {
          const k = (WORLD_RADIUS - 30) / dc;
          o.x *= k; o.y *= k; o.vx *= -0.25; o.vy *= -0.25;
        }
      }
    }
    update(dt) {
      if (this.state === 'playing') {
        this.elapsed += dt;
        if (this.comboTimer > 0) { this.comboTimer -= dt; if (this.comboTimer <= 0) this.combo = 0; }
      }
      const p = this.player;
      if (p && p.alive && this.state === 'playing') {
        this.updatePlayerAim();
        const was = p.boosting;
        const want = this.input.boostMouse || this.input.boostKey || this.input.boostTouch;
        p.boosting = want && p.score > MIN_BOOST_SCORE;
        if (p.boosting && !was) this.sound.boostStart();
      } else if (p) {
        p.boosting = false;
      }
      for (const s of this.snakes) {
        if (!s.alive) continue;
        if (!s.isPlayer) this.updateBot(s, dt);
        s.update(dt);
        if (s.alive && s.boosting) {
          this.emitBoost(s, dt);
          s.dropTimer -= dt;
          if (s.dropTimer <= 0) { s.dropTimer = 0.085; this.spawnBoostOrb(s); }
        }
      }
      this.updateFood(dt);
      this.handleEating();
      this.handleCollisions();
      this.updateEffects(dt);
      for (let i = this.respawnTimers.length - 1; i >= 0; i--) {
        this.respawnTimers[i] -= dt;
        if (this.respawnTimers[i] <= 0) {
          this.respawnTimers.splice(i, 1);
          const aliveBots = this.snakes.filter((s) => s.alive && !s.isPlayer).length;
          if (aliveBots < BOT_COUNT) this.spawnBot(false);
        }
      }

      const cam = this.cam;
      if (p) {
        const tx = p.alive ? p.x : this.deathPos.x, ty = p.alive ? p.y : this.deathPos.y;
        const k = 1 - Math.exp(-dt * 7.0);
        cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
        cam.zoom += (this.targetZoom() - cam.zoom) * (1 - Math.exp(-dt * 2.6));
      }
      if (cam.shake > 0.08) {
        cam.shake *= Math.exp(-dt * 7.2);
        cam.shakeX = Math.sin(this.time * 211) * cam.shake;
        cam.shakeY = Math.cos(this.time * 307) * cam.shake;
      } else { cam.shake = 0; cam.shakeX = 0; cam.shakeY = 0; }

      if (p && p.alive) {
        this.dom.boostBtn.classList.toggle('is-empty', p.score <= MIN_BOOST_SCORE + 0.5);
        this.dom.boostBtn.classList.toggle('is-boosting', p.boosting);
      } else if (p) {
        this.dom.boostBtn.classList.remove('is-boosting');
      }
      this.hudTimer -= dt;
      if (this.hudTimer <= 0) { this.hudTimer = 0.12; this.updateHud(); }

      if (this.state === 'dying') {
        this.deathTimer -= dt;
        if (this.deathTimer <= 0) this.finishRun();
      }
    }

    updateHud(force = false) {
      const p = this.player;
      if (!p) return;
      const sorted = this.snakes.filter((s) => s.alive).sort((a, b) => b.score - a.score);
      const idx = sorted.indexOf(p);
      const rank = idx >= 0 ? idx + 1 : this.finalRank || 1;
      const sc = Math.floor(p.score), eaten = Math.floor(p.eaten);
      if (force || sc !== this._hudScore) { this._hudScore = sc; this.dom.scoreValue.textContent = fmt(sc); }
      if (force || rank !== this._hudRank) { this._hudRank = rank; this.dom.rankValue.textContent = `#${rank}`; }
      if (force || eaten !== this._hudOrbs) { this._hudOrbs = eaten; this.dom.orbValue.textContent = String(eaten); }

      const top = sorted.slice(0, 5);
      let rows = top.map((s, i) => ({ s, rank: i + 1, me: s === p }));
      if (idx >= 5) {
        rows = top.slice(0, 4).map((s, i) => ({ s, rank: i + 1, me: false }));
        rows.push({ sep: true });
        rows.push({ s: p, rank: idx + 1, me: true });
      }
      if (!sorted.length) rows = [{ s: p, rank: 1, me: true }];
      const sig = rows.map((r) => r.sep ? '---' : `${r.rank}|${r.s.name}|${Math.floor(r.s.score)}`).join(' § ');
      if (force || sig !== this._lbSig) {
        this._lbSig = sig;
        const wrap = this.dom.leaderboardRows;
        wrap.replaceChildren();
        for (const r of rows) {
          if (r.sep) {
            const sep = document.createElement('div');
            sep.className = 'lb-row lb-sep'; sep.setAttribute('aria-hidden', 'true');
            wrap.appendChild(sep);
            continue;
          }
          const row = document.createElement('div');
          row.className = 'lb-row' + (r.me ? ' me' : '') + (r.rank === 1 ? ' lb-first' : '');
          const rank = document.createElement('span'); rank.className = 'lb-rank'; rank.textContent = String(r.rank);
          const dot = document.createElement('span'); dot.className = 'lb-dot'; dot.style.background = r.s.palette.base; dot.style.color = r.s.palette.glow;
          const name = document.createElement('span'); name.className = 'lb-name'; name.textContent = r.me ? `${r.s.name}（你）` : r.s.name;
          const score = document.createElement('span'); score.className = 'lb-score'; score.textContent = fmt(Math.floor(r.s.score));
          row.append(rank, dot, name, score);
          wrap.appendChild(row);
        }
      }
    }

    /* ------------------------------ Rendering setup ------------------------- */
    buildBackdrop() {
      const S = 2048;
      const c = document.createElement('canvas'); c.width = S; c.height = S;
      const x = c.getContext('2d');
      const k = S / (WORLD_RADIUS * 2);
      x.save(); x.translate(S / 2, S / 2); x.scale(k, k);
      x.beginPath(); x.arc(0, 0, WORLD_RADIUS, 0, TAU); x.clip();
      let g = x.createRadialGradient(0, 0, 40, 0, 0, WORLD_RADIUS);
      g.addColorStop(0, '#161644'); g.addColorStop(0.36, '#0d1238'); g.addColorStop(0.72, '#0b0c2c'); g.addColorStop(1, '#160d3c');
      x.fillStyle = g; x.fillRect(-WORLD_RADIUS, -WORLD_RADIUS, WORLD_RADIUS * 2, WORLD_RADIUS * 2);

      const rng = mulberry32(42424242);
      const clouds = [['#5b4bff', 0.15], ['#1da3ff', 0.09], ['#ff4fb0', 0.075], ['#2be3bc', 0.07], ['#6e42ff', 0.10]];
      for (let i = 0; i < 15; i++) {
        const a = rng() * TAU, rr = Math.sqrt(rng()) * WORLD_RADIUS * 0.80;
        const cx = Math.cos(a) * rr, cy = Math.sin(a) * rr;
        const rad = 260 + rng() * 560;
        const cc = clouds[Math.floor(rng() * clouds.length)];
        const gg = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
        gg.addColorStop(0, rgba(cc[0], cc[1])); gg.addColorStop(0.5, rgba(cc[0], cc[1] * 0.46)); gg.addColorStop(1, rgba(cc[0], 0));
        x.fillStyle = gg; x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      }

      const ringAlpha = [0.06, 0.05, 0.10];
      for (let rr = 160; rr < WORLD_RADIUS; rr += 160) {
        x.beginPath(); x.arc(0, 0, rr, 0, TAU);
        x.strokeStyle = `rgba(135,165,255,${ringAlpha[Math.floor(rr / 160) % 3]})`;
        x.lineWidth = rr % 480 === 0 ? 2.2 : 1.1; x.stroke();
      }
      x.save(); x.lineWidth = 1.5; x.strokeStyle = 'rgba(111,150,255,0.045)';
      for (let i = 0; i < 24; i++) {
        const a = i / 24 * TAU;
        x.beginPath(); x.moveTo(Math.cos(a) * 220, Math.sin(a) * 220); x.lineTo(Math.cos(a) * (WORLD_RADIUS - 14), Math.sin(a) * (WORLD_RADIUS - 14)); x.stroke();
      }
      x.restore();
      x.save(); x.setLineDash([9, 26]); x.lineWidth = 2.2; x.strokeStyle = 'rgba(126,244,255,0.15)';
      x.beginPath(); x.arc(0, 0, WORLD_RADIUS - 140, 0, TAU); x.stroke(); x.restore();

      const starColors = ['#ffffff', '#a6f7ff', '#ffb8ef', '#ffe4a3', '#b3c8ff'];
      for (let i = 0; i < 620; i++) {
        const a = rng() * TAU, rr = Math.sqrt(rng()) * (WORLD_RADIUS - 24);
        const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
        const rad = 0.8 + rng() * 2.3;
        x.globalAlpha = 0.2 + rng() * 0.62;
        x.fillStyle = starColors[Math.floor(rng() * starColors.length)];
        x.beginPath(); x.arc(px, py, rad, 0, TAU); x.fill();
        if (rng() < 0.09) {
          x.globalAlpha *= 0.8;
          x.fillRect(px - rad * 3.4, py - 0.45, rad * 6.8, 0.9);
          x.fillRect(px - 0.45, py - rad * 3.4, 0.9, rad * 6.8);
        }
      }
      x.globalAlpha = 1;
      x.restore();
      this.backdrop = c;
    }
    getOrbSprite(color) {
      let s = this.orbSprites.get(color);
      if (s) return s;
      const S = 128;
      const c = document.createElement('canvas'); c.width = S; c.height = S;
      const x = c.getContext('2d');
      const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.075, 'rgba(255,255,255,0.98)');
      g.addColorStop(0.16, 'rgba(255,255,255,0.79)');
      g.addColorStop(0.235, rgba(color, 0.99));
      g.addColorStop(0.34, rgba(color, 0.92));
      g.addColorStop(0.49, rgba(color, 0.38));
      g.addColorStop(0.72, rgba(color, 0.10));
      g.addColorStop(1, rgba(color, 0));
      x.fillStyle = g; x.fillRect(0, 0, S, S);
      s = { canvas: c };
      this.orbSprites.set(color, s);
      return s;
    }
    drawSparkle(ctx, x, y, r, rot, color, alpha) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      ctx.globalAlpha = alpha; ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, rad = i % 2 === 0 ? r : r * 0.27;
        const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill(); ctx.restore();
    }

    drawArena(ctx) {
      const R = WORLD_RADIUS;
      ctx.drawImage(this.backdrop, -R, -R, R * 2, R * 2);
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.05);
      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, R - 6, 0, TAU);
      ctx.lineWidth = 5; ctx.strokeStyle = rgba('#61ddff', 0.80); ctx.shadowColor = '#5de3ff'; ctx.shadowBlur = 24; ctx.stroke(); ctx.shadowBlur = 0;
      ctx.lineWidth = 1.4; ctx.strokeStyle = rgba('#ffa5e7', 0.6); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, R - 68, 0, TAU);
      ctx.lineWidth = 78; ctx.strokeStyle = rgba('#ff5b95', 0.028 + pulse * 0.038); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, R - 132, 0, TAU);
      ctx.lineWidth = 2.2; ctx.strokeStyle = rgba('#ff8cba', 0.12 + pulse * 0.07); ctx.stroke();
      ctx.restore();
    }

    drawOrbs(ctx, time) {
      const z = this.cam.zoom;
      const halfW = this.width / (2 * z) + 95, halfH = this.height / (2 * z) + 95;
      const left = this.cam.x - halfW, right = this.cam.x + halfW, top = this.cam.y - halfH, bottom = this.cam.y + halfH;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const orb of this.food) {
        if (orb.x < left || orb.x > right || orb.y < top || orb.y > bottom) continue;
        const pulse = 1 + Math.sin(time * 2.7 + orb.phase) * 0.075;
        const size = orb.r * 6.5 * pulse;
        ctx.drawImage(this.getOrbSprite(orb.color).canvas, orb.x - size / 2, orb.y - size / 2, size, size);
      }
      ctx.restore();
      for (const orb of this.food) {
        if (orb.kind !== 'star' && orb.r < 7.2) continue;
        if (orb.x < left || orb.x > right || orb.y < top || orb.y > bottom) continue;
        if (orb.kind === 'star') {
          this.drawSparkle(ctx, orb.x, orb.y, orb.r * (1.9 + Math.sin(time * 3 + orb.phase) * 0.2), orb.phase + time * 0.33, '#fff7c6', 0.9);
          this.drawSparkle(ctx, orb.x + Math.cos(orb.phase + time * 0.4) * orb.r * 2.1, orb.y + Math.sin(orb.phase + time * 0.4) * orb.r * 2.1, orb.r * 0.6, -time * 0.7, '#ffffff', 0.8);
        } else {
          const angle = orb.phase + time * 0.25;
          this.drawSparkle(ctx, orb.x + Math.cos(angle) * orb.r * 1.25, orb.y + Math.sin(angle) * orb.r * 1.25, orb.r * 0.7, angle, '#ffffff', 0.65);
        }
      }
    }

    /* ---------------------------------------------------------------------- */
    /* 琉璃宝玉蛇 · in-game snake art refresh                                  */
    /* Local SDXL jewel-scale texture, palette-matched seamless tiles,        */
    /* glazed rim lighting, tapered tail and a more expressive face.            */
    /* ---------------------------------------------------------------------- */
    loadSkinTextures() {
      for (const p of SNAKE_PALETTES) {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => this.skinTextures.set(p.id, img);
        img.onerror = () => {};
        img.src = `assets/skins/skin-${p.id}-tile.webp`;
      }
    }
    skinPatternFor(ctx, s) {
      const img = this.skinTextures.get(s.palette.id);
      if (!img || !img.complete || !img.naturalWidth || typeof DOMMatrix === 'undefined') return null;
      if (!s._skinPattern || s._skinPatternSrc !== img) {
        s._skinPattern = ctx.createPattern(img, 'repeat');
        s._skinPatternSrc = img;
      }
      if (!s._skinPattern) return null;
      // Anchor the mirror-seamless gem tile to the head and let it turn with the snake.
      const m = new DOMMatrix();
      m.translateSelf(s.x, s.y);
      m.rotateSelf(s.angle * 180 / Math.PI);
      m.scaleSelf(0.78, 0.78);
      m.translateSelf(-192, -192);
      try { s._skinPattern.setTransform(m); } catch (_) { return null; }
      return s._skinPattern;
    }
    drawJewelSnake(ctx, s, time) {
      if (!s.alive) return;
      const pts = s.trail;
      if (!pts || pts.length < 2) return;
      const r = s.radius, pal = s.palette;
      let alpha = 1;
      if (s.invuln > 0) alpha = 0.62 + 0.38 * Math.sin(time * 17 + s.x * 0.011);
      ctx.save();
      ctx.globalAlpha = alpha;

      // Uniformly sample the centerline, then vary the local radius: a full
      // glossy tube from the neck to the taper point, and an elegant pointed
      // tail from there. Union-of-disks silhouettes avoid round-cap seams.
      const total = Math.min(s.pathLen || s.length, s.length);
      const taperLen = Math.min(total * 0.42, r * 7.7);
      const bodyLimit = Math.max(r * 1.2, total - taperLen);
      const radiusAt = (p) => r * (0.095 + 0.905 * Math.pow(1 - Math.min(1, p), 0.86));
      const step = Math.max(2.05, r * 0.155);
      const stamps = [{ x: pts[0].x, y: pts[0].y, rr: r }];
      let dist = 0, next = step;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d < 1e-5) continue;
        while (next <= dist + d + 1e-4) {
          const t = (next - dist) / d;
          const prog = next <= bodyLimit ? 0 : clamp((next - bodyLimit) / Math.max(1, taperLen), 0, 1);
          stamps.push({ x: a.x + dx * t, y: a.y + dy * t, rr: next <= bodyLimit ? r : radiusAt(prog) });
          next += step;
        }
        dist += d;
      }
      const last = pts[pts.length - 1];
      if (Math.hypot(last.x - stamps[stamps.length - 1].x, last.y - stamps[stamps.length - 1].y) > step * 0.22) {
        stamps.push({ x: last.x, y: last.y, rr: radiusAt(1) });
      }

      const disk = (path, x, y, rr) => { path.moveTo(x + rr, y); path.arc(x, y, rr, 0, TAU); };
      const haloPath = new Path2D(), darkPath = new Path2D(), rimPath = new Path2D(), accentPath = new Path2D(), innerPath = new Path2D();
      const haloExtra = s.boosting ? 11.5 : 8.0;
      for (const st of stamps) {
        const rr = st.rr;
        disk(haloPath, st.x, st.y, rr + haloExtra);
        disk(darkPath, st.x, st.y, rr + 3.6);
        disk(rimPath, st.x, st.y, rr + 1.25);
        disk(accentPath, st.x, st.y, rr + 0.2);
        disk(innerPath, st.x, st.y, rr - 0.65);
      }
      // aura, ink outline, saturated rim, warm hairline rim, SDXL jewel scales inside
      ctx.fillStyle = rgba(pal.glow, s.boosting ? 0.25 : 0.12); ctx.fill(haloPath);
      ctx.fillStyle = 'rgba(2,4,20,0.88)'; ctx.fill(darkPath);
      ctx.fillStyle = pal.dark; ctx.fill(rimPath);
      ctx.fillStyle = rgba(pal.accent, 0.62); ctx.fill(accentPath);
      const pattern = this.skinPatternFor(ctx, s);
      ctx.fillStyle = pattern || pal.base;
      ctx.fill(innerPath);

      // Glazed dorsal highlight only over the full-width part of the body.
      const ridgeLimit = Math.max(r * 1.1, bodyLimit - r * 0.75);
      const ridge = new Path2D();
      ridge.moveTo(pts[0].x, pts[0].y);
      let racc = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (racc + d >= ridgeLimit) {
          const t = (ridgeLimit - racc) / Math.max(1e-6, d);
          ridge.lineTo(a.x + dx * t, a.y + dy * t); break;
        }
        ridge.lineTo(b.x, b.y); racc += d;
      }
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.strokeStyle = rgba(pal.light, 0.21); ctx.lineWidth = r * 0.56; ctx.stroke(ridge);
      ctx.strokeStyle = 'rgba(255,255,255,0.105)'; ctx.lineWidth = r * 0.2; ctx.stroke(ridge);

      // Drifting pearl glints along the back.
      for (let i = 4; i < s.samples.length; i += 5) {
        const q = s.samples[i];
        const tw = Math.pow(0.5 + 0.5 * Math.sin(time * 2.3 + i * 0.9 + s.x * 0.01), 3);
        if (tw < 0.22) continue;
        this.drawSparkle(ctx, q.x - r * 0.22, q.y - r * 0.28, r * (0.14 + 0.11 * tw), time * 0.25 + i, '#ffffff', 0.5 * tw);
      }
      for (let i = 6; i < stamps.length; i += 7) {
        const st = stamps[i];
        if (st.rr < r * 0.36) continue;
        ctx.beginPath(); ctx.ellipse(st.x - st.rr * 0.2, st.y - st.rr * 0.28, st.rr * 0.26, st.rr * 0.115, -0.55, 0, TAU);
        ctx.fillStyle = rgba(pal.light, 0.15); ctx.fill();
      }

      // ---------------------------- expressive head ----------------------------
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      const halo = ctx.createRadialGradient(0, 0, r * 0.55, 0, 0, r * 2.8);
      halo.addColorStop(0, rgba(pal.glow, s.boosting ? 0.42 : 0.26));
      halo.addColorStop(0.55, rgba(pal.glow, 0.10));
      halo.addColorStop(1, rgba(pal.glow, 0));
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(0, 0, r * 2.8, 0, TAU); ctx.fill();

      const bump = Math.min(0.065, s.eatPulse * 0.06);
      const hw = r * (1.25 + bump), hh = r * (1.07 + bump);
      const hg = ctx.createRadialGradient(-r * 0.28, -r * 0.5, r * 0.07, 0, 0, r * 1.58);
      hg.addColorStop(0, pal.light); hg.addColorStop(0.24, pal.base);
      hg.addColorStop(0.61, pal.dark); hg.addColorStop(1, '#03101d');
      ctx.beginPath(); ctx.ellipse(0, 0, hw, hh, 0, 0, TAU);
      ctx.fillStyle = hg; ctx.fill();
      ctx.lineWidth = Math.max(2.3, r * 0.15); ctx.strokeStyle = 'rgba(2,6,22,0.95)'; ctx.stroke();

      ctx.save();
      ctx.beginPath(); ctx.ellipse(0, 0, hw, hh, 0, 0, TAU); ctx.clip();
      const sheen = ctx.createLinearGradient(0, -hh, 0, hh);
      sheen.addColorStop(0, 'rgba(255,255,255,0.34)');
      sheen.addColorStop(0.28, 'rgba(255,255,255,0.07)');
      sheen.addColorStop(0.64, 'rgba(0,0,0,0)');
      sheen.addColorStop(1, 'rgba(0,0,0,0.23)');
      ctx.fillStyle = sheen; ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
      for (let i = 0; i < 5; i++) {
        const px = -r * 0.82 + i * r * 0.16, py = -r * (0.46 - i * 0.035);
        ctx.beginPath(); ctx.arc(px, py, r * 0.032, 0, TAU);
        ctx.fillStyle = rgba(pal.light, 0.52 - i * 0.055); ctx.fill();
      }
      ctx.restore();
      ctx.beginPath(); ctx.ellipse(-r * 0.18, -r * 0.56, r * 0.45, r * 0.17, -0.14, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fill();

      // golden jewel crest, echoing the crowned mascot icon
      const gx = -r * 0.38, gs = r * 0.27;
      ctx.save();
      ctx.shadowColor = pal.accent; ctx.shadowBlur = r * 1.05;
      const gg = ctx.createLinearGradient(gx - gs, -gs, gx + gs, gs);
      gg.addColorStop(0, '#fffbe0'); gg.addColorStop(0.45, pal.accent); gg.addColorStop(1, pal.light);
      ctx.beginPath(); ctx.moveTo(gx + gs, 0); ctx.lineTo(gx, gs * 0.72); ctx.lineTo(gx - gs, 0); ctx.lineTo(gx, -gs * 0.72); ctx.closePath();
      ctx.fillStyle = gg; ctx.fill();
      ctx.shadowBlur = 0; ctx.lineWidth = Math.max(1.2, r * 0.06); ctx.strokeStyle = rgba(pal.dark, 0.8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(gx + gs * 0.34, -gs * 0.05); ctx.lineTo(gx - gs * 0.08, gs * 0.28); ctx.lineTo(gx - gs * 0.1, -gs * 0.08); ctx.lineTo(gx + gs * 0.05, -gs * 0.3); ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.58)'; ctx.fill();
      ctx.restore();
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.arc(gx - r * 0.30, side * r * 0.075, r * 0.046, 0, TAU);
        ctx.fillStyle = rgba(pal.accent, 0.82); ctx.fill();
      }
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.ellipse(r * 0.26, side * r * 0.83, r * 0.23, r * 0.12, 0, 0, TAU);
        ctx.fillStyle = rgba(pal.accent, 0.24); ctx.fill();
      }

      // luminous violet jewel eyes with a slit pupil and double catchlights
      for (const side of [-1, 1]) {
        const ex = r * 0.37, ey = side * r * 0.47;
        ctx.beginPath(); ctx.ellipse(ex, ey, r * 0.38, r * 0.485, 0, 0, TAU);
        ctx.fillStyle = '#f8fffc'; ctx.fill();
        ctx.lineWidth = Math.max(1.6, r * 0.085); ctx.strokeStyle = rgba(pal.dark, 0.94); ctx.stroke();
        const ix = ex + r * 0.10, iy = ey + side * r * 0.012;
        const ig = ctx.createRadialGradient(ix - r * 0.07, iy - r * 0.09, r * 0.02, ix, iy, r * 0.27);
        ig.addColorStop(0, '#f8f2ff'); ig.addColorStop(0.25, '#c6b0ff');
        ig.addColorStop(0.54, '#7958ff'); ig.addColorStop(0.84, '#3b269d'); ig.addColorStop(1, '#130b38');
        ctx.beginPath(); ctx.arc(ix, iy, r * 0.265, 0, TAU); ctx.fillStyle = ig; ctx.fill();
        ctx.lineWidth = Math.max(1, r * 0.04); ctx.strokeStyle = 'rgba(10,9,40,0.6)'; ctx.stroke();
        ctx.beginPath(); ctx.ellipse(ix + r * 0.052, iy, r * 0.092, r * 0.178, 0, 0, TAU);
        ctx.fillStyle = '#0d0828'; ctx.fill();
        ctx.beginPath(); ctx.arc(ix - r * 0.065, iy - r * 0.095, r * 0.076, 0, TAU);
        ctx.fillStyle = 'rgba(255,255,255,0.98)'; ctx.fill();
        ctx.beginPath(); ctx.arc(ix + r * 0.10, iy + r * 0.098, r * 0.035, 0, TAU);
        ctx.fillStyle = 'rgba(255,255,255,0.82)'; ctx.fill();
        ctx.beginPath(); ctx.ellipse(ex, ey, r * 0.37, r * 0.475, 0, Math.PI * 1.12, Math.PI * 1.9);
        ctx.strokeStyle = rgba(pal.light, 0.4); ctx.lineWidth = Math.max(1, r * 0.035); ctx.stroke();
      }
      for (const side of [-1, 1]) {
        ctx.save(); ctx.translate(r * 0.99, side * r * 0.22); ctx.rotate(side * 0.38);
        ctx.beginPath(); ctx.ellipse(0, 0, r * 0.06, r * 0.032, 0, 0, TAU);
        ctx.fillStyle = rgba(pal.dark, 0.78); ctx.fill(); ctx.restore();
      }
      ctx.beginPath(); ctx.moveTo(r * 0.82, -r * 0.21); ctx.quadraticCurveTo(r * 1.035, -r * 0.02, r * 0.82, r * 0.21);
      ctx.strokeStyle = rgba(pal.dark, 0.83); ctx.lineWidth = Math.max(1.6, r * 0.094); ctx.lineCap = 'round'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(r * 0.88, -r * 0.085); ctx.quadraticCurveTo(r * 0.945, -r * 0.022, r * 0.88, r * 0.065);
      ctx.strokeStyle = rgba(pal.light, 0.45); ctx.lineWidth = Math.max(1, r * 0.04); ctx.stroke();
      ctx.restore();

      const topY = s.y - r * 1.13;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (s.isPlayer) {
        ctx.font = `800 13px ${FONT_CANVAS}`;
        const w = Math.max(30, ctx.measureText(s.name).width + 20), h = 23;
        roundedRectPath(ctx, s.x - w / 2, topY - 38, w, h, 11.5);
        ctx.fillStyle = 'rgba(5, 11, 34, 0.76)'; ctx.fill();
        ctx.lineWidth = 1.4; ctx.strokeStyle = rgba(pal.glow, 0.62); ctx.stroke();
        ctx.fillStyle = pal.light; ctx.fillText(s.name, s.x, topY - 26);
      } else {
        ctx.font = `600 12px ${FONT_CANVAS}`;
        ctx.fillStyle = rgba(pal.light, 0.83);
        ctx.fillText(s.name, s.x, topY - 18);
      }
      ctx.restore();
    }

    drawParticles(ctx) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const p of this.particles) {
        const a = clamp(p.life / p.maxLife, 0, 1);
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.48 + a * 0.52), 0, TAU); ctx.fill();
      }
      ctx.restore();
      for (const r of this.rings) {
        const a = clamp(r.life / r.maxLife, 0, 1);
        ctx.save(); ctx.globalAlpha = a;
        ctx.strokeStyle = r.color; ctx.lineWidth = 2.0 + 3.2 * a;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, TAU); ctx.stroke(); ctx.restore();
      }
    }
    drawFloaters(ctx) {
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const f of this.floaters) {
        const a = clamp(f.life / f.maxLife, 0, 1);
        ctx.globalAlpha = Math.min(1, a * 1.7);
        ctx.font = `800 ${f.size}px ${FONT_CANVAS}`;
        ctx.lineJoin = 'round'; ctx.lineWidth = 4.5; ctx.strokeStyle = 'rgba(3,5,20,0.80)';
        ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
      }
      ctx.restore();
    }
    drawCursor(ctx) {
      if (this.state !== 'playing' || !this.input.hasMouse) return;
      const x = this.input.mouseX, y = this.input.mouseY;
      ctx.save(); ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.strokeStyle = 'rgba(194,255,240,0.72)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(x, y, 10.5, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(129,255,224,0.95)';
      ctx.beginPath(); ctx.arc(x, y, 2.1, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(194,255,240,0.6)';
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + Math.PI / 4;
        ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 13, y + Math.sin(a) * 13); ctx.lineTo(x + Math.cos(a) * 17, y + Math.sin(a) * 17); ctx.stroke();
      }
      ctx.restore();
    }
    drawMinimap() {
      const c = this.mctx, W = this.mmSize, cx = W / 2, cy = W / 2, R = 123;
      c.clearRect(0, 0, W, W);
      c.save();
      c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.clip();
      let g = c.createRadialGradient(cx, cy - 24, 8, cx, cy, R);
      g.addColorStop(0, 'rgba(63, 70, 164, 0.56)'); g.addColorStop(0.6, 'rgba(24, 31, 86, 0.93)'); g.addColorStop(1, 'rgba(9, 12, 44, 0.96)');
      c.fillStyle = g; c.fillRect(0, 0, W, W);
      for (let rr = R / 3; rr < R; rr += R / 3) {
        c.beginPath(); c.arc(cx, cy, rr, 0, TAU); c.strokeStyle = 'rgba(143,177,255,0.16)'; c.lineWidth = 1.5; c.stroke();
      }
      c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy - R); c.lineTo(cx, cy + R);
      c.strokeStyle = 'rgba(143,177,255,0.09)'; c.lineWidth = 1.2; c.stroke();
      // a few visible orbs make the radar feel alive
      c.fillStyle = 'rgba(153,238,255,0.34)';
      for (let i = 0; i < this.food.length; i += 13) {
        const o = this.food[i];
        const px = cx + o.x / WORLD_RADIUS * R, py = cy + o.y / WORLD_RADIUS * R;
        c.beginPath(); c.arc(px, py, 1.15, 0, TAU); c.fill();
      }
      for (const s of this.snakes) {
        if (!s.alive || s.isPlayer) continue;
        const px = cx + s.x / WORLD_RADIUS * R, py = cy + s.y / WORLD_RADIUS * R;
        c.beginPath(); c.arc(px, py, s.radius > 24 ? 4.4 : 3.4, 0, TAU);
        c.globalAlpha = 0.9; c.fillStyle = s.palette.base; c.fill(); c.globalAlpha = 1;
      }
      const p = this.player;
      if (p) {
        const px = cx + p.x / WORLD_RADIUS * R, py = cy + p.y / WORLD_RADIUS * R;
        c.beginPath(); c.arc(px, py, 12, 0, TAU); c.fillStyle = 'rgba(92,247,207,0.19)'; c.fill();
        c.beginPath(); c.arc(px, py, 5.2, 0, TAU); c.fillStyle = p.alive ? '#c4fff4' : '#ff8fa8'; c.fill();
        c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,0.95)'; c.stroke();
        if (p.alive) {
          c.beginPath(); c.moveTo(px + Math.cos(p.angle) * 11, py + Math.sin(p.angle) * 11);
          c.lineTo(px + Math.cos(p.angle) * 20, py + Math.sin(p.angle) * 20);
          c.strokeStyle = '#8bffe5'; c.lineWidth = 2.6; c.lineCap = 'round'; c.stroke();
        }
      }
      c.restore();
      c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.strokeStyle = 'rgba(125,225,255,0.45)'; c.lineWidth = 2.2; c.stroke();
    }

    render(dt) {
      const ctx = this.ctx, w = this.width, h = this.height, dpr = this.dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      if (this.state === 'menu') {
        ctx.fillStyle = '#050617'; ctx.fillRect(0, 0, w, h); return;
      }
      if (!this.player) return;
      // deep-space canvas behind the round arena
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#04061a'); bg.addColorStop(0.55, '#090b25'); bg.addColorStop(1, '#030414');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

      const cam = this.cam, z = cam.zoom;
      ctx.save();
      ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (w / 2 - cam.x * z + cam.shakeX), dpr * (h / 2 - cam.y * z + cam.shakeY));
      this.drawArena(ctx);
      this.drawOrbs(ctx, this.time);
      // draw small / behind snakes first, then the player on top
      const others = this.snakes.filter((s) => s.alive && !s.isPlayer).sort((a, b) => a.score - b.score);
      for (const s of others) this.drawJewelSnake(ctx, s, this.time);
      if (this.player.alive) this.drawJewelSnake(ctx, this.player, this.time);
      this.drawParticles(ctx);
      this.drawFloaters(ctx);
      ctx.restore();

      this.drawCursor(ctx);
      this.drawMinimap();
    }

    frame(ts) {
      if (!this.lastTime) this.lastTime = ts;
      let dt = (ts - this.lastTime) / 1000;
      this.lastTime = ts;
      if (!isFinite(dt) || dt <= 0) dt = 1 / 60;
      dt = Math.min(dt, 0.034);
      this.time += dt;
      if (this.state === 'playing' || this.state === 'dying') this.update(dt);
      this.render(dt);
      requestAnimationFrame((t) => this.frame(t));
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Boot                                                                     */
  /* ------------------------------------------------------------------------ */
  window.addEventListener('DOMContentLoaded', () => {
    try {
      window.__neonGame = new Game();
    } catch (error) {
      const box = document.getElementById('fatalError');
      if (box) { box.textContent = `游戏启动失败：${error && error.message ? error.message : error}。请刷新页面重试。`; box.classList.remove('hidden'); }
      throw error;
    }
  });
})();
