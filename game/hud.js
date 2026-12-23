// HUD / 小地图 / 大地图 / 道具卡 / 伤害数字 / 触屏按钮 / 菜单
import * as THREE from '../three/three.module.js';
import { heightAt, colorAt, slopeAt, regionAt } from './terrain.js';
import { REGIONS, GADGETS, WAYPOINTS, STYLE_RANKS, QUALITY, PLAYER } from './config.js';
import { clamp, formatTime, TAU } from './utils.js';

const $ = (s) => document.querySelector(s);
const _v = new THREE.Vector3();

// 只在值变化时写 DOM，避免每次刷新都触发样式重算
const _domCache = new WeakMap();
function setText(el, v) { v = String(v); const c = _domCache.get(el) || {}; if (c.t !== v) { el.textContent = v; c.t = v; _domCache.set(el, c); } }
function setStyle(el, prop, v) { const c = _domCache.get(el) || {}; const k = 's:' + prop; if (c[k] !== v) { el.style[prop] = v; c[k] = v; _domCache.set(el, c); } }
function setClass(el, cls, on) { const c = _domCache.get(el) || {}; const k = 'c:' + cls; if (c[k] !== on) { el.classList.toggle(cls, on); c[k] = on; _domCache.set(el, c); } }

export class HUD {
  constructor(cb) {
    this.cb = cb || {};
    this.el = {
      start: $('#start-screen'), startBtn: $('#start-button'), startLoading: $('#start-loading'), startQ: $('#start-q-opts'),
      hpBar: $('#hp-bar'), hpText: $('#hp-text'), enBar: $('#energy-bar'), enText: $('#energy-text'),
      questCount: $('#quest-count'), questText: $('#quest-text'),
      fps: $('#fps'), qualityLabel: $('#quality-label'), resLabel: $('#res-label'), regionName: $('#region-name'),
      minimap: $('#minimap'), bigMap: $('#big-map'),
      styleBox: $('#style-box'), styleRank: $('#style-rank'), styleLabel: $('#style-label'), styleFill: $('#style-fill'), combo: $('#combo'),
      prompt: $('#prompt'), promptText: $('#prompt-text'), dialogue: $('#dialogue'), dialogueText: $('#dialogue-text'),
      toast: $('#toast'), bossBar: $('#boss-bar'), bossFill: $('#boss-fill'), bossPhase: $('#boss-phase'),
      numbers: $('#numbers'), dodgeFlash: $('#dodge-flash'), speedlines: $('#speedlines'), clickHint: $('#click-hint'),
      itemCard: $('#item-card'), cardIcon: $('#card-icon'), cardName: $('#card-name'), cardEn: $('#card-en'), cardDesc: $('#card-desc'), cardTip: $('#card-tip'), cardCount: $('#card-count'),
      mapOverlay: $('#map-overlay'), mapClose: $('#map-close'), wpList: $('#wp-list'),
      pause: $('#pause'), resumeBtn: $('#resume-btn'), resetBtn: $('#reset-btn'), qOpts: $('#q-opts'), sens: $('#sens-range'), vol: $('#vol-range'), musicToggle: $('#music-toggle'),
      death: $('#death-screen'), respawnBtn: $('#respawn-btn'),
      ending: $('#ending'), endingStats: $('#ending-stats'), endingContinue: $('#ending-continue'),
      joyBase: $('#joy-base'), joyKnob: $('#joy-knob'), mobileBtns: $('#mobile-btns'), interactBtn: $('.mbtn.interact'),
      skills: { shoot: $('#sk-shoot'), shrink: $('#sk-shrink'), slow: $('#sk-slow'), stealth: $('#sk-stealth'), heal: $('#sk-heal') },
    };
    this.miniCtx = this.el.minimap.getContext('2d');
    this.bigCtx = this.el.bigMap.getContext('2d');
    this.toastT = 0; this.cardT = 0; this.dialogueT = 0; this.stylePopT = 0; this._lastRank = -1;
    this.dmgPool = [];
    for (let i = 0; i < 26; i++) {
      const d = document.createElement('div'); d.className = 'dmg'; d.style.display = 'none'; this.el.numbers.appendChild(d);
      this.dmgPool.push({ el: d, life: 0, max: 1, x: 0, y: 0, z: 0 });
    }
    this.mapReady = false;
    this.revealed = false;
    this.dmgActive = 0;
    this.lite = false;
    this._bind();
  }

  _bind() {
    this.el.startBtn.addEventListener('click', () => { if (this.cb.onStart) this.cb.onStart(); });
    this.el.resumeBtn.addEventListener('click', () => { if (this.cb.onResume) this.cb.onResume(); });
    this.el.resetBtn.addEventListener('click', () => { if (this.cb.onReset) this.cb.onReset(); });
    this.el.mapClose.addEventListener('click', () => { if (this.cb.onMapClose) this.cb.onMapClose(); });
    this.el.mapOverlay.addEventListener('click', (e) => { if (e.target === this.el.mapOverlay && this.cb.onMapClose) this.cb.onMapClose(); });
    this.el.respawnBtn.addEventListener('click', () => { if (this.cb.onRespawn) this.cb.onRespawn(); });
    this.el.endingContinue.addEventListener('click', () => { this.el.ending.classList.remove('show'); if (this.cb.onEndingContinue) this.cb.onEndingContinue(); });
    this.el.itemCard.addEventListener('click', () => { this.cardT = 0; this.el.itemCard.classList.remove('show'); });
    const bm = document.querySelector('#btn-map'), bp = document.querySelector('#btn-pause');
    if (bm) bm.addEventListener('click', () => { if (this.cb.onMapOpen) this.cb.onMapOpen(); });
    if (bp) bp.addEventListener('click', () => { if (this.cb.onPause) this.cb.onPause(); });
    this.el.sens.addEventListener('input', () => { if (this.cb.onSetting) this.cb.onSetting('sens', parseFloat(this.el.sens.value)); });
    this.el.vol.addEventListener('input', () => { if (this.cb.onSetting) this.cb.onSetting('vol', parseFloat(this.el.vol.value)); });
    this.el.musicToggle.addEventListener('click', () => {
      const on = !this.el.musicToggle.classList.contains('on');
      this.el.musicToggle.classList.toggle('on', on); this.el.musicToggle.textContent = on ? '开启' : '关闭';
      if (this.cb.onSetting) this.cb.onSetting('music', on);
    });
  }

  // 画质按钮（开始界面 + 暂停界面）
  setupQualityButtons(current, onPick) {
    const make = (container) => {
      container.innerHTML = '';
      for (const key of ['low', 'medium', 'high', 'ultra']) {
        const b = document.createElement('button'); b.className = 'q-btn' + (key === current ? ' on' : ''); b.textContent = QUALITY[key].label; b.dataset.q = key;
        b.addEventListener('click', () => {
          container.querySelectorAll('.q-btn').forEach((x) => x.classList.toggle('on', x.dataset.q === key));
          this.el.qOpts.querySelectorAll('.q-btn').forEach((x) => x.classList.toggle('on', x.dataset.q === key));
          this.el.startQ.querySelectorAll('.q-btn').forEach((x) => x.classList.toggle('on', x.dataset.q === key));
          onPick(key);
        });
        container.appendChild(b);
      }
    };
    make(this.el.startQ); make(this.el.qOpts);
  }
  setQualityLabel(key) {
    this.el.qualityLabel.textContent = QUALITY[key].label;
    this.el.qOpts.querySelectorAll('.q-btn').forEach((x) => x.classList.toggle('on', x.dataset.q === key));
    this.el.startQ.querySelectorAll('.q-btn').forEach((x) => x.classList.toggle('on', x.dataset.q === key));
  }

  // 触屏
  bindTouch(input) {
    input.onJoyMove = (dx, dy, active, x, y) => {
      const b = this.el.joyBase;
      if (active) { b.classList.add('show'); b.style.left = (x - 60) + 'px'; b.style.top = (y - 60) + 'px'; this.el.joyKnob.style.transform = `translate(${dx * 36}px, ${dy * 36}px)`; }
      else { b.classList.remove('show'); this.el.joyKnob.style.transform = 'translate(0,0)'; }
    };
    const btns = this.el.mobileBtns.querySelectorAll('.mbtn');
    btns.forEach((b) => {
      const act = b.dataset.act;
      const down = (e) => { e.preventDefault(); b.classList.add('down'); input.virtualPress(act); };
      const up = (e) => { e.preventDefault(); b.classList.remove('down'); input.virtualRelease(act); };
      b.addEventListener('pointerdown', down);
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
    });
  }
  setInteractBtn(show) { if (this.el.interactBtn) setClass(this.el.interactBtn, 'show', !!show); }

  setLoading(text) { this.el.startLoading.textContent = text; }
  enableStart(label) { this.el.startBtn.disabled = false; this.el.startBtn.textContent = label || '开始冒险'; }
  hideStart() { this.el.start.classList.add('hide'); }
  showStart() { this.el.start.classList.remove('hide'); }
  hideClickHint() { this.el.clickHint.classList.remove('show'); }
  showClickHint() { this.el.clickHint.classList.add('show'); }

  toast(msg, warn = false, dur = 2.6) {
    this.el.toast.textContent = msg;
    this.el.toast.classList.toggle('warn', warn);
    this.el.toast.classList.add('show');
    this.toastT = dur;
  }
  dialogue(text, dur = 4.5) {
    this.el.dialogueText.textContent = text;
    this.el.dialogue.classList.add('show');
    this.dialogueT = dur;
  }
  setPrompt(text) {
    if (text) { setText(this.el.promptText, text); setClass(this.el.prompt, 'show', true); }
    else setClass(this.el.prompt, 'show', false);
    this.setInteractBtn(!!text);
  }

  showItemCard(def, count, total) {
    this.el.cardIcon.innerHTML = `<use href="#ic-${def.icon}"/>`;
    this.el.cardName.textContent = def.name;
    this.el.cardEn.textContent = def.en;
    this.el.cardDesc.textContent = def.desc;
    this.el.cardTip.textContent = def.tip ? 'TIP · ' + def.tip : '';
    this.el.cardCount.textContent = `收集进度 ${count} / ${total}`;
    this.el.itemCard.classList.add('show');
    this.cardT = 4.6;
  }

  spawnNumber(text, x, y, z, color, big = false, heal = false) {
    // 低配模式：只显示重击 / 大数字，避免高频 DOM 更新
    if (this.lite && !big && !heal) return;
    let d = null;
    for (const p of this.dmgPool) if (p.life <= 0) { d = p; break; }
    if (!d) { let oldest = this.dmgPool[0]; for (const p of this.dmgPool) if (p.life < oldest.life) oldest = p; d = oldest; }
    if (d.text !== text) { d.el.textContent = text; d.text = text; }
    const cls = 'dmg' + (big ? ' big' : '') + (heal ? ' heal' : '');
    if (d.cls !== cls) { d.el.className = cls; d.cls = cls; }
    if (color && !big) d.el.style.color = color;
    d.x = x + (Math.random() - 0.5) * 0.5; d.y = y; d.z = z;
    d.life = d.max = 0.8;
    if (!d.shown) { d.el.style.display = 'block'; d.shown = true; }
    this.dmgActive = Math.max(1, this.dmgActive);
  }

  updateNumbers(dt, camera) {
    if (this.dmgActive <= 0) return;
    this._numAcc = (this._numAcc || 0) + dt;
    if (this.lite && this._numAcc < 1 / 30) return; // 低配：数字以 30Hz 刷新
    const step = this._numAcc; this._numAcc = 0;
    const w = window.innerWidth, h = window.innerHeight;
    let alive = 0;
    for (const d of this.dmgPool) {
      if (d.life <= 0) continue;
      d.life -= step;
      if (d.life <= 0) { d.el.style.display = 'none'; d.shown = false; continue; }
      alive++;
      const k = d.life / d.max;
      _v.set(d.x, d.y + (1 - k) * 1.1, d.z).project(camera);
      if (_v.z > 1) { d.el.style.opacity = '0'; continue; }
      const sx = (_v.x * 0.5 + 0.5) * w, sy = (-_v.y * 0.5 + 0.5) * h;
      d.el.style.opacity = Math.min(1, k * 2.2).toFixed(2);
      d.el.style.transform = `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0) translate(-50%,-50%) scale(${(0.7 + (1 - k) * 0.5).toFixed(2)})`;
    }
    this.dmgActive = alive;
  }

  flashDodge() {
    this.el.dodgeFlash.style.opacity = '1';
    setTimeout(() => { this.el.dodgeFlash.style.opacity = '0'; }, 160);
  }
  setSpeedlines(on) { if (this.lite) return; setStyle(this.el.speedlines, 'opacity', on ? '0.9' : '0'); }

  update(dt, s) {
    // 计时器
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) this.el.toast.classList.remove('show'); }
    if (this.cardT > 0) { this.cardT -= dt; if (this.cardT <= 0) this.el.itemCard.classList.remove('show'); }
    if (this.dialogueT > 0) { this.dialogueT -= dt; if (this.dialogueT <= 0) this.el.dialogue.classList.remove('show'); }
    const p = s.player;
    if (!p) return;
    // 生命/能量
    const hpK = clamp(p.hp / p.maxHp, 0, 1);
    setStyle(this.el.hpBar, 'width', (hpK * 100).toFixed(1) + '%');
    setText(this.el.hpText, `${Math.max(0, Math.ceil(p.hp))} / ${p.maxHp}`);
    setStyle(this.el.enBar, 'width', (clamp(p.energy / p.maxEnergy, 0, 1) * 100).toFixed(0) + '%');
    setText(this.el.enText, Math.round(p.energy));
    // 风格
    const st = p.style;
    const rank = STYLE_RANKS[st.rank] || STYLE_RANKS[0];
    if (this._lastRank !== st.rank) {
      this._lastRank = st.rank;
      this.el.styleRank.textContent = rank.rank; this.el.styleLabel.textContent = rank.label;
      this.el.styleRank.style.color = rank.color; this.el.styleLabel.style.color = rank.color;
      this.el.styleRank.classList.add('pop'); this.stylePopT = 0.22;
    }
    if (this.stylePopT > 0) { this.stylePopT -= dt; if (this.stylePopT <= 0) this.el.styleRank.classList.remove('pop'); }
    const showStyle = st.score > 30 || p.combo > 1;
    setClass(this.el.styleBox, 'show', showStyle);
    const nextMin = STYLE_RANKS[Math.min(STYLE_RANKS.length - 1, st.rank + 1)].min;
    const prevMin = rank.min;
    setStyle(this.el.styleFill, 'width', (clamp((st.score - prevMin) / Math.max(1, nextMin - prevMin), 0, 1) * 100).toFixed(0) + '%');
    setClass(this.el.combo, 'show', p.combo > 1);
    if (p.combo > 1 && this._comboShown !== p.combo) { this._comboShown = p.combo; this.el.combo.innerHTML = `${p.combo} <small>COMBO</small>`; }
    // 技能栏
    const u = p.unlocked;
    const sk = [
      ['shoot', 'gust', p.cd.shoot, 0.75, p.energy >= 15],
      ['shrink', 'prism', p.cd.shrink, 12, true],
      ['slow', 'hourglass', p.cd.slow, 18, true],
      ['stealth', 'cloak', p.cd.stealth, 16, true],
      ['heal', 'puff', 0, 1, p.snacks > 0],
    ];
    for (const [key, item, cd, cdMax, ready] of sk) {
      const el = this.el.skills[key];
      const unlocked = !!u[item];
      setClass(el, 'locked', !unlocked);
      setClass(el, 'ready', unlocked && cd <= 0 && ready);
      const cdEl = el.querySelector('.cd'), cdt = el.querySelector('.cdt');
      if (cd > 0) { setStyle(cdEl, 'height', (clamp(cd / cdMax, 0, 1) * 100).toFixed(0) + '%'); setText(cdt, Math.ceil(cd)); }
      else { setStyle(cdEl, 'height', '0%'); setText(cdt, key === 'heal' && unlocked ? p.snacks : ''); }
    }
    // 性能
    setText(this.el.fps, Math.round(s.fps || 60));
    setText(this.el.resLabel, (s.resScale || 1).toFixed(2) + 'x');
    // 区域
    if (s.region) setText(this.el.regionName, s.region.name);
    // Boss 血条
    const boss = s.boss;
    setClass(this.el.bossBar, 'show', !!boss);
    if (boss) { setStyle(this.el.bossFill, 'width', (clamp(boss.hp / boss.maxHp, 0, 1) * 100).toFixed(1) + '%'); setText(this.el.bossPhase, '阶段 ' + (boss.phase || 1)); }
  }

  // ---------- 地图 ----------
  buildMapTexture() {
    const S = 256;
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    const d = img.data;
    const col = new THREE.Color();
    const hs = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) hs[y * S + x] = heightAt((x / S - 0.5) * 1600, (y / S - 0.5) * 1600);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const h = hs[i];
      const wx = (x / S - 0.5) * 1600, wz = (y / S - 0.5) * 1600;
      if (h < 0.2) { col.set('#2d86c9').lerp(new THREE.Color('#69c8e8'), clamp((0.2 - h) / 5, 0, 1) * 0.3); }
      else {
        const hx = hs[y * S + Math.min(S - 1, x + 1)] - h, hy = hs[Math.min(S - 1, y + 1) * S + x] - h;
        const shade = clamp(1 + (hx + hy) * 0.16, 0.72, 1.25);
        colorAt(wx, wz, h, clamp(Math.hypot(hx, hy) * 0.08, 0, 1.2), col);
        col.multiplyScalar(shade);
      }
      d[i * 4] = Math.min(255, Math.pow(clamp(col.r, 0, 1), 1 / 2.2) * 255);
      d[i * 4 + 1] = Math.min(255, Math.pow(clamp(col.g, 0, 1), 1 / 2.2) * 255);
      d[i * 4 + 2] = Math.min(255, Math.pow(clamp(col.b, 0, 1), 1 / 2.2) * 255);
      d[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    this.mapTex = c;
    this.mapReady = true;
  }

  _drawMarker(ctx, x, y, type, r = 1, alpha = 1) {
    ctx.save(); ctx.globalAlpha = alpha;
    if (type === 'gadget') {
      ctx.fillStyle = '#ffd84d'; ctx.strokeStyle = '#5a3a00'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(x, y - 6 * r); ctx.lineTo(x + 6 * r, y); ctx.lineTo(x, y + 6 * r); ctx.lineTo(x - 6 * r, y); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (type === 'gadgetDone') {
      ctx.fillStyle = 'rgba(160,200,230,.8)'; ctx.beginPath(); ctx.arc(x, y, 3.6 * r, 0, TAU); ctx.fill();
    } else if (type === 'waypoint') {
      ctx.strokeStyle = '#4ff0d8'; ctx.lineWidth = 2.6 * r; ctx.beginPath(); ctx.arc(x, y, 4.6 * r, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(x, y, 1.8 * r, 0, TAU); ctx.fill();
    } else if (type === 'waypointOff') {
      ctx.strokeStyle = 'rgba(79,240,216,.5)'; ctx.lineWidth = 1.6 * r; ctx.beginPath(); ctx.arc(x, y, 4.6 * r, 0, TAU); ctx.stroke();
    } else if (type === 'enemy') {
      ctx.fillStyle = '#ff4d6b'; ctx.beginPath(); ctx.arc(x, y, 3.4 * r, 0, TAU); ctx.fill();
    } else if (type === 'boss') {
      ctx.fillStyle = '#ff2a6a'; ctx.beginPath(); ctx.arc(x, y, 6 * r, 0, TAU); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    } else if (type === 'portal') {
      ctx.fillStyle = '#b48cff'; ctx.beginPath(); ctx.arc(x, y, 5 * r, 0, TAU); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4; ctx.stroke();
    } else if (type === 'player') {
      ctx.translate(x, y); ctx.rotate(r);
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#0b4a8a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6.5, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6.5, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  drawMinimap(player, gadgets, enemies, waypoints, collected) {
    if (!this.mapReady) return;
    const ctx = this.miniCtx, W = 240, H = 240, R = 120;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.arc(R, R, R, 0, TAU); ctx.clip();
    ctx.fillStyle = '#0b2545'; ctx.fillRect(0, 0, W, H);
    const scale = 240 / 560; // 视野半径 280m
    const px = player.pos.x, pz = player.pos.z;
    // 地图贴图：世界 1600 → 200px；屏幕 px = (wx+800)/1600*200
    const texScale = 256 / 1600;
    ctx.save();
    ctx.translate(R, R); ctx.scale(scale / texScale, scale / texScale); ctx.translate(-(px + 800) * texScale, -(pz + 800) * texScale);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.mapTex, 0, 0);
    ctx.restore();
    // 标记
    const toMini = (wx, wz) => [R + (wx - px) * scale, R + (wz - pz) * scale];
    for (const wp of waypoints) {
      const [x, y] = toMini(wp.x, wp.z);
      if (x > -10 && x < W + 10 && y > -10 && y < H + 10) this._drawMarker(ctx, x, y, wp.active ? 'waypoint' : 'waypointOff', 0.9);
    }
    for (const g of gadgets) {
      const [x, y] = toMini(g.x, g.z);
      if (x < -10 || x > W + 10 || y < -10 || y > H + 10) continue;
      if (g.collected) { if (this.revealed) this._drawMarker(ctx, x, y, 'gadgetDone', 0.8, 0.7); continue; }
      const d = Math.hypot(g.x - px, g.z - pz);
      if (this.revealed || d < 150) this._drawMarker(ctx, x, y, 'gadget', 0.95, d < 150 ? 1 : 0.85);
    }
    for (const e of enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.pos.x - px, e.pos.z - pz);
      if (d > 90) continue;
      const [x, y] = toMini(e.pos.x, e.pos.z);
      this._drawMarker(ctx, x, y, e.isBoss ? 'boss' : 'enemy', e.isBoss ? 1.1 : 0.9);
    }
    // 终点门
    { const [x, y] = toMini(0, -34); if (x > 0 && x < W && y > 0 && y < H) this._drawMarker(ctx, x, y, 'portal', 0.9); }
    // 玩家
    this._drawMarker(ctx, R, R, 'player', Math.PI - player.yaw, 1);
    ctx.restore();
    // 外圈
    ctx.strokeStyle = 'rgba(150,224,255,.55)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(R, R, R - 2, 0, TAU); ctx.stroke();
  }

  drawBigMap(player, gadgets, enemies, waypoints) {
    if (!this.mapReady) return;
    const ctx = this.bigCtx, W = 900, H = 720;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0b2545'; ctx.fillRect(0, 0, W, H);
    // 世界 [-800,800] 映射到 720x720 居中
    const S = 720, ox = (W - S) / 2, oy = 0;
    const toMap = (wx, wz) => [ox + (wx + 800) / 1600 * S, oy + (wz + 800) / 1600 * S];
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.mapTex, ox, oy, S, S);
    // 区域名
    ctx.font = 'bold 17px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center';
    for (const r of REGIONS) {
      const [x, y] = toMap(r.x, r.z);
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(2,10,24,.75)'; ctx.strokeText(r.name, x, y);
      ctx.fillStyle = '#fff'; ctx.fillText(r.name, x, y);
    }
    // 星门
    for (const wp of waypoints) { const [x, y] = toMap(wp.x, wp.z); this._drawMarker(ctx, x, y, wp.active ? 'waypoint' : 'waypointOff', 1.5); }
    // 道具
    for (const g of gadgets) {
      if (g.collected) { this._drawMarker(ctx, toMap(g.x, g.z)[0], toMap(g.x, g.z)[1], 'gadgetDone', 1.3, 0.8); continue; }
      if (!this.revealed) continue;
      const [x, y] = toMap(g.x, g.z); this._drawMarker(ctx, x, y, 'gadget', 1.4);
    }
    // 敌人
    for (const e of enemies) { if (e.dead) continue; const [x, y] = toMap(e.pos.x, e.pos.z); this._drawMarker(ctx, x, y, e.isBoss ? 'boss' : 'enemy', 1.1, 0.85); }
    // 玩家
    const [px, py] = toMap(player.pos.x, player.pos.z);
    this._drawMarker(ctx, px, py, 'player', Math.PI - player.yaw, 1.4);
    // 图例
    ctx.font = '12px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.fillText('◆ 发明（需回声海螺显示）  ◎ 星门  ● 敌人  ▲ 波可', ox + 12, S - 26);
  }

  openMap() { this.el.mapOverlay.classList.add('show'); }
  closeMap() { this.el.mapOverlay.classList.remove('show'); }
  mapOpen() { return this.el.mapOverlay.classList.contains('show'); }
  setWaypointButtons(waypoints, canTeleport, onTeleport) {
    this.el.wpList.innerHTML = '';
    waypoints.forEach((wp, i) => {
      const b = document.createElement('button'); b.className = 'wp-btn' + (wp.active ? ' on' : '');
      b.innerHTML = `<span>${wp.active ? '✦ ' : '○ '}${wp.name}</span><small>${wp.active ? (canTeleport ? '点击传送' : '已激活 · 需获得星门钥匙') : '靠近星门激活'}</small>`;
      b.disabled = !(wp.active && canTeleport);
      b.addEventListener('click', () => onTeleport(i));
      this.el.wpList.appendChild(b);
    });
  }

  openPause() { this.el.pause.classList.add('show'); }
  closePause() { this.el.pause.classList.remove('show'); }
  pauseOpen() { return this.el.pause.classList.contains('show'); }

  showDeath() { this.el.death.classList.add('show'); }
  hideDeath() { this.el.death.classList.remove('show'); }

  showEnding(stats) {
    const items = [
      ['用时', formatTime(stats.time)], ['最高风格', stats.maxRank], ['最高连击', stats.maxCombo],
      ['击败敌人', stats.kills], ['命中次数', stats.hits], ['完美闪避', stats.perfectDodges],
    ];
    this.el.endingStats.innerHTML = items.map(([k, v]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`).join('');
    this.el.ending.classList.add('show');
  }

  setSettings(s) {
    this.el.sens.value = s.sens; this.el.vol.value = s.vol;
    this.el.musicToggle.classList.toggle('on', s.music !== false);
    this.el.musicToggle.textContent = s.music !== false ? '开启' : '关闭';
  }
}
