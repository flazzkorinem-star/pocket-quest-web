// 玩家：哆啦B梦控制器、镜头、鬼泣式连招 / 闪避 / 技能 / 风格评价
import * as THREE from 'three';
import { Dora } from './dora.js';
import { heightAt } from './terrain.js';
import { clamp, damp, dampAngle, wrapAngle, lerp, TAU } from './utils.js';
import { PLAYER, STYLE_RANKS, BOSS } from './config.js';
import { basic } from './toon.js';

export const ATTACKS = {
  jab1: { id: 'jab1', dur: 0.30, hitAt: 0.09, range: 2.5, arc: 1.5, damage: 12, knock: 4, style: 100, hitstop: 0.045, energy: 3, cancel: 0.5, chain: 'jab2', lunge: 3.4, sfx: 'punch', vertical: 2.2 },
  jab2: { id: 'jab2', dur: 0.32, hitAt: 0.10, range: 2.6, arc: 1.6, damage: 14, knock: 5, style: 115, hitstop: 0.05, energy: 3, cancel: 0.5, chain: 'kick3', lunge: 3.8, sfx: 'punch', vertical: 2.2 },
  kick3: { id: 'kick3', dur: 0.42, hitAt: 0.13, range: 3.0, arc: TAU, damage: 19, knock: 8, style: 145, hitstop: 0.06, energy: 4, cancel: 0.6, chain: 'upper', lunge: 2.0, heavy: true, sfx: 'punchHeavy', vertical: 2.4 },
  upper: { id: 'upper', dur: 0.50, hitAt: 0.15, range: 2.9, arc: 1.8, damage: 23, knock: 2.5, launch: 12.5, style: 190, hitstop: 0.085, energy: 5, cancel: 0.6, chain: null, lunge: 1.2, heavy: true, sfx: 'punchHeavy', vertical: 2.8, heavyLaunch: true },
  air1: { id: 'air1', dur: 0.28, hitAt: 0.07, range: 2.6, arc: 1.9, damage: 12, knock: 1.2, launch: 2.2, style: 115, hitstop: 0.04, air: true, chain: 'air2', lunge: 1.4, sfx: 'punch', vertical: 3.2 },
  air2: { id: 'air2', dur: 0.28, hitAt: 0.07, range: 2.6, arc: 1.9, damage: 14, knock: 1.2, launch: 2.2, style: 125, hitstop: 0.04, air: true, chain: 'air3', lunge: 1.4, sfx: 'punch', vertical: 3.2 },
  air3: { id: 'air3', dur: 0.38, hitAt: 0.11, range: 3.0, arc: TAU, damage: 21, knock: 2, launch: 5, style: 180, hitstop: 0.07, air: true, chain: null, lunge: 0.8, heavy: true, sfx: 'punchHeavy', vertical: 3.6 },
  slam: { id: 'slam', dur: 0.6, hitAt: 0.34, range: 4.0, arc: TAU, damage: 29, knock: 6, style: 210, hitstop: 0.095, air: true, heavy: true, aoe: true, lunge: 0, sfx: 'punchHeavy', vertical: 4.5 },
  dashPunch: { id: 'dashPunch', dur: 0.34, hitAt: 0.08, range: 3.2, arc: 1.3, damage: 21, knock: 10, style: 175, hitstop: 0.075, heavy: true, lunge: 10, sfx: 'punchHeavy', vertical: 2.4 },
};

export class Player {
  constructor(scene, camera, world, enemies, fx, audio, quality, save) {
    this.scene = scene; this.camera = camera; this.world = world; this.enemies = enemies; this.fx = fx; this.audio = audio;
    this.dora = new Dora();
    scene.add(this.dora.root);
    this.pos = new THREE.Vector3(0, 0, 0);
    this.yaw = 0;
    this.vy = 0; this.grounded = true; this.airJumps = 1; this.airTime = 0;
    this.state = 'idle'; this.stateT = 0;
    this.attack = null; this.attackId = null; this.attackT = 0; this.hitDone = false; this.lastAttackId = null; this.lastAttackEnd = -99;
    this.buffer = null; this.bufferT = 0;
    this.dodgeVel = new THREE.Vector3(); this.dodgeCd = 0;
    this.hitstop = 0; this.invulnT = 0; this.hurtT = 0; this.combatT = 0;
    this.slowT = 0; this.stealthT = 0; this.shakeAmt = 0; this.shakeT = 0;
    this.maxHp = PLAYER.maxHp; this.hp = this.maxHp; this.energy = PLAYER.maxEnergy; this.maxEnergy = PLAYER.maxEnergy;
    this.dorayaki = 0; this.reviveCharge = true;
    this.dmgMul = 1; this.hasHobby = false;
    this.unlocked = {};
    this.cd = { shoot: 0, shrink: 0, slow: 0, stealth: 0 };
    this.style = { score: 0, rank: 0, timer: 0, lastMove: null, same: 0, maxRank: 0, maxScore: 0, rankFlash: 0 };
    this.combo = 0; this.comboT = 0;
    this.camYaw = 0; this.camPitch = 0.2; this.camDist = 6.8; this.camDistTarget = 6.8;
    this.lookIdle = 0; this.camFov = 55;
    this.isDead = false; this.deadT = 0;
    this.projectiles = [];
    this.onDeath = null; this.onRespawn = null; this.onRevive = null; this.onPerfect = null;
    this.stats = { hits: 0, kills: 0, perfectDodges: 0, damageTaken: 0 };
    this.save = save || {};
    this._tmp = new THREE.Vector3(); this._hand = new THREE.Vector3();

    // 脚下阴影
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.62, 20), new THREE.MeshBasicMaterial({ color: '#06182e', transparent: true, opacity: 0.36, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    scene.add(this.shadow);

    // 玩家投射物
    this._projGeo = new THREE.SphereGeometry(0.32, 12, 9);
    this._projMat = new THREE.MeshBasicMaterial({ color: '#8ff0ff' });

    if (save && save.pos) { this.pos.set(save.pos.x, heightAt(save.pos.x, save.pos.z), save.pos.z); }
    else this.pos.set(0, heightAt(0, 8), 8);
    this.yaw = 0;
    this.camYaw = Math.PI; // 相机在玩家 -z 侧，看向 +z
    this._applyUnlocked();
    this.dora.root.position.copy(this.pos);
  }

  _applyUnlocked() {
    const u = this.unlocked;
    this.dora.setCopter(!!u.takecopter);
    this.maxHp = PLAYER.maxHp + (u.memorybread ? 30 : 0);
    this.dmgMul = u.memorybread ? 1.15 : 1;
    this.hasHobby = !!u.hobbyhorse;
    this.dorayaki = u.dorayaki ? 3 : 0;
    if (this.hp > this.maxHp) this.hp = this.maxHp;
  }

  unlock(id) {
    this.unlocked[id] = true;
    this._applyUnlocked();
    if (id === 'dorayaki') this.dorayaki = 3;
    if (id === 'memorybread') { this.hp = this.maxHp; }
    if (id === 'revive') this.reviveCharge = true;
  }

  refillDorayaki() { if (this.unlocked.dorayaki) this.dorayaki = 3; }

  invulnerable() {
    if (this.invulnT > 0) return true;
    if (this.state === 'dodge' && this.stateT >= PLAYER.dodgeIFrame[0] && this.stateT <= PLAYER.dodgeIFrame[1]) return true;
    return false;
  }

  addStyle(base, moveId, hits = 1) {
    const st = this.style;
    let mul = 1;
    if (st.lastMove === moveId) { st.same++; mul = Math.max(0.25, 1 - st.same * 0.24); }
    else { st.same = 0; st.lastMove = moveId; }
    const gain = base * mul * hits * (1 + Math.min(0.6, st.score / 10000));
    st.score = Math.min(99999, st.score + gain);
    st.timer = 2.8;
    st.maxScore = Math.max(st.maxScore, st.score);
    this._updateRank();
  }

  _updateRank() {
    const st = this.style;
    let idx = 0;
    for (let i = 0; i < STYLE_RANKS.length; i++) if (st.score >= STYLE_RANKS[i].min) idx = i;
    if (idx > st.rank) { st.rankFlash = 1.4; this.audio.sfx('rank', { pitch: 0.8 + idx * 0.12 }); }
    st.rank = idx;
    st.maxRank = Math.max(st.maxRank, idx);
  }

  shake(a, t = 0.25) { this.shakeAmt = Math.max(this.shakeAmt, a); this.shakeT = Math.max(this.shakeT, t); }

  takeDamage(dmg, src) {
    if (this.isDead) return false;
    if (this.invulnerable()) {
      if (this.state === 'dodge') this.perfectDodge();
      return false;
    }
    dmg = Math.round(dmg);
    this.hp -= dmg; this.stats.damageTaken += dmg;
    this.invulnT = 0.75; this.hurtT = 0.28;
    this.combo = 0; this.style.score *= 0.6; this._updateRank();
    this.dora.flash('#ff5a6b', 1.2);
    this.audio.sfx('hurt');
    this.shake(0.35, 0.25);
    this.fx.burst(this.pos.x, this.pos.y + 1.0, this.pos.z, { count: 10, colors: ['#ff6b7a', '#ffd0d6', '#ffffff'], speed: 5, up: 0.6, size: 0.4, life: 0.4 });
    if (this.onHurt) this.onHurt(dmg);
    if (this.hp <= 0) {
      if (this.unlocked.revive && this.reviveCharge) {
        this.reviveCharge = false; this.hp = Math.round(this.maxHp * 0.6); this.invulnT = 2.2;
        this.audio.sfx('unlock'); this.fx.ring(this.pos.x, this.pos.y + 0.3, this.pos.z, { r0: 0.5, r1: 10, color: '#7effb2', life: 0.7 });
        if (this.onRevive) this.onRevive();
        return true;
      }
      this.hp = 0; this.die(); return true;
    }
    if (this.state !== 'dodge') { this.state = 'hurt'; this.stateT = 0; }
    return true;
  }

  perfectDodge() {
    if (this.invulnT > 0.5) return; // 防重复
    this.slowT = Math.max(this.slowT, 1.3);
    this.energy = Math.min(this.maxEnergy, this.energy + 25);
    this.addStyle(500, 'perfect', 1);
    this.invulnT = 0.45;
    this.fx.ring(this.pos.x, this.pos.y + 0.3, this.pos.z, { r0: 0.4, r1: 6, color: '#9fe8ff', life: 0.5 });
    this.fx.burst(this.pos.x, this.pos.y + 1, this.pos.z, { count: 14, colors: ['#ffffff', '#9fe8ff'], speed: 6, up: 0.3, size: 0.4, life: 0.5 });
    this.audio.sfx('perfect');
    this.stats.perfectDodges++;
    if (this.onPerfect) this.onPerfect();
  }
  onDodgeProjectile() { this.perfectDodge(); }

  die() {
    this.isDead = true; this.state = 'dead'; this.stateT = 0; this.deadT = 0;
    this.audio.sfx('hurt');
    if (this.onDeath) this.onDeath();
  }

  respawn(x, z) {
    this.isDead = false; this.hp = Math.round(this.maxHp * 0.6); this.energy = this.maxEnergy;
    this.pos.set(x, heightAt(x, z) + 0.5, z); this.vy = 0; this.state = 'idle'; this.stateT = 0;
    this.invulnT = 2.0; this.slowT = 0; this.stealthT = 0; this.style.score = 0; this.style.rank = 0; this.combo = 0;
    if (this.unlocked.revive) this.reviveCharge = true;
    if (this.onRespawn) this.onRespawn();
  }

  _startAttack(id) {
    const a = ATTACKS[id];
    if (!a) return;
    this.state = 'attack'; this.stateT = 0; this.attack = a; this.attackId = id; this.attackT = 0; this.hitDone = false;
    this.buffer = null;
    this.combatT = 3;
    // 软锁定：朝最近敌人
    let best = null, bestD = 9;
    for (const e of this.enemies.enemies) {
      if (e.dead) continue;
      const dx = e.pos.x - this.pos.x, dz = e.pos.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < bestD) {
        const ang = Math.abs(wrapAngle(Math.atan2(dx, dz) - this.yaw));
        if (ang < 1.5) { bestD = d; best = e; }
      }
    }
    if (best) this.yaw = Math.atan2(best.pos.x - this.pos.x, best.pos.z - this.pos.z);
    this.audio.sfx(a.sfx || 'punch', { pitch: 0.95 + Math.random() * 0.1 });
    this.fx.slash(this.pos.x + Math.sin(this.yaw) * 1.2, this.pos.y + 0.95, this.pos.z + Math.cos(this.yaw) * 1.2, { color: a.heavy ? '#ffe08a' : '#bff0ff', yaw: this.yaw, scale: a.heavy ? 1.45 : 1.0, tilt: a.id === 'slam' ? -0.9 : -0.3, life: 0.22 });
  }

  _doHit() {
    const a = this.attack;
    if (!a) return;
    if (a.id === 'slam') {
      // 落地砸击在着地时触发
      this.vy = -24;
      return;
    }
    const total = this.enemies.hitEnemies(this.pos, this.yaw, a, a.damage, this);
    if (total > 0) {
      this.hitstop = Math.max(this.hitstop, a.hitstop);
      this.combo++; this.comboT = 3.2; this.stats.hits++;
      this.addStyle(a.style, a.id, 1);
      this.energy = Math.min(this.maxEnergy, this.energy + (a.energy || 2));
      this.shake(a.heavy ? 0.3 : 0.14, 0.18);
    }
  }

  _slamLand() {
    const a = ATTACKS.slam;
    const total = this.enemies.hitEnemies(this.pos, this.yaw, a, a.damage, this);
    this.fx.ring(this.pos.x, this.pos.y + 0.2, this.pos.z, { r0: 0.5, r1: 4.2, color: '#ffe08a', life: 0.4 });
    this.fx.burst(this.pos.x, this.pos.y + 0.3, this.pos.z, { count: 16, colors: ['#ffe08a', '#ffffff', '#c9b8ff'], speed: 8, up: 0.5, size: 0.45, life: 0.5 });
    this.shake(0.55, 0.3); this.audio.sfx('explode');
    if (total > 0) {
      this.hitstop = Math.max(this.hitstop, a.hitstop); this.combo++; this.comboT = 3.2; this.stats.hits++;
      this.addStyle(a.style, 'slam', 1);
    }
    this.vy = 0;
  }

  _shoot() {
    if (!this.unlocked.aircannon || this.cd.shoot > 0 || this.energy < 15) { if (this.energy < 15 && this.unlocked.aircannon) this.audio.sfx('click'); return false; }
    this.energy -= 15; this.cd.shoot = 0.75;
    this.state = 'shoot'; this.stateT = 0; this.combatT = 3;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const m = new THREE.Mesh(this._projGeo, this._projMat);
    const x = this.pos.x + fx * 1.1, y = this.pos.y + 0.95, z = this.pos.z + fz * 1.1;
    m.position.set(x, y, z); this.scene.add(m);
    this.projectiles.push({ mesh: m, x, y, z, vx: fx * 46, vy: 0, vz: fz * 46, life: 1.6, dir: this.yaw });
    this.fx.ring(x, y, z, { r0: 0.2, r1: 1.5, color: '#8ff0ff', life: 0.25, vertical: true, yaw: this.yaw });
    this.fx.burst(x, y, z, { count: 8, colors: ['#8ff0ff', '#ffffff'], speed: 6, up: 0.2, size: 0.35, life: 0.3 });
    this.audio.sfx('shoot'); this.shake(0.12, 0.12);
    return true;
  }

  _shrink() {
    if (!this.unlocked.shrinkray || this.cd.shrink > 0) return false;
    this.cd.shrink = 12; this.state = 'shrink'; this.stateT = 0; this.combatT = 3; this.shrinkDone = false;
    this.audio.sfx('shrink');
    return true;
  }

  _slow() {
    if (!this.unlocked.timemachine || this.cd.slow > 0) return false;
    this.cd.slow = 18; this.slowT = 4.2; this.state = 'skill'; this.stateT = 0;
    this.audio.sfx('slow');
    this.fx.ring(this.pos.x, this.pos.y + 0.3, this.pos.z, { r0: 1, r1: 14, color: '#b48cff', life: 0.7 });
    this.fx.burst(this.pos.x, this.pos.y + 1, this.pos.z, { count: 18, colors: ['#b48cff', '#5fe8ff'], speed: 7, up: 0.4, size: 0.45, life: 0.7 });
    return true;
  }

  _stealth() {
    if (!this.unlocked.stonehat || this.cd.stealth > 0) return false;
    this.cd.stealth = 16; this.stealthT = 6; this.state = 'skill'; this.stateT = 0;
    this.audio.sfx('click');
    this.fx.burst(this.pos.x, this.pos.y + 1, this.pos.z, { count: 14, colors: ['#d8d2c4', '#9aa1b0'], speed: 4, up: 0.5, size: 0.45, life: 0.6 });
    return true;
  }

  _heal() {
    if (!this.unlocked.dorayaki || this.dorayaki <= 0 || this.hp >= this.maxHp) return false;
    this.dorayaki--; this.hp = Math.min(this.maxHp, this.hp + 45);
    this.audio.sfx('heal');
    this.fx.burst(this.pos.x, this.pos.y + 1, this.pos.z, { count: 16, colors: ['#7effb2', '#ffe08a', '#ffffff'], speed: 4, up: 1.0, size: 0.45, life: 0.7 });
    this.fx.ring(this.pos.x, this.pos.y + 0.2, this.pos.z, { r0: 0.4, r1: 3, color: '#7effb2', life: 0.5 });
    return true;
  }

  _startDodge(mx, mz) {
    if (this.dodgeCd > 0) return;
    this.state = 'dodge'; this.stateT = 0; this.dodgeCd = 0.48;
    this.combatT = 2;
    let dx = mx, dz = mz;
    if (Math.hypot(dx, dz) < 0.2) { dx = -Math.sin(this.yaw); dz = -Math.cos(this.yaw); }
    const len = Math.hypot(dx, dz) || 1;
    const sp = PLAYER.dodgeSpeed * (this.hasHobby ? 1.2 : 1);
    this.dodgeVel.set(dx / len * sp, 0, dz / len * sp);
    this.audio.sfx('dodge');
    this.fx.burst(this.pos.x, this.pos.y + 0.3, this.pos.z, { count: 8, colors: ['#bfe8ff', '#ffffff'], speed: 3, up: 0.3, size: 0.35, life: 0.35 });
  }

  update(dt, input, ctx, realDt = dt) {
    // 冷却
    this.cd.shoot = Math.max(0, this.cd.shoot - realDt);
    this.cd.shrink = Math.max(0, this.cd.shrink - realDt);
    this.cd.slow = Math.max(0, this.cd.slow - realDt);
    this.cd.stealth = Math.max(0, this.cd.stealth - realDt);
    this.dodgeCd = Math.max(0, this.dodgeCd - realDt);
    this.invulnT = Math.max(0, this.invulnT - realDt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.combatT = Math.max(0, this.combatT - dt);
    this.slowT = Math.max(0, this.slowT - realDt);
    this.stealthT = Math.max(0, this.stealthT - realDt);
    this.hitstop = Math.max(0, this.hitstop - realDt);
    this.style.rankFlash = Math.max(0, this.style.rankFlash - dt);
    this.comboT -= dt; if (this.comboT <= 0) this.combo = 0;
    this.stateT += dt;
    if (this.bufferT > 0) { this.bufferT -= dt; if (this.bufferT <= 0) this.buffer = null; }
    // 风格衰减
    const st = this.style;
    if (st.timer > 0) st.timer -= dt;
    else if (st.score > 0) { st.score = Math.max(0, st.score - 240 * dt); if (st.rank > 0) { let idx = 0; for (let i = 0; i < STYLE_RANKS.length; i++) if (st.score >= STYLE_RANKS[i].min) idx = i; st.rank = idx; } }

    // 镜头
    const look = input.lookDelta();
    const sens = input.lookSensitivity * (input.isTouch ? 0.0042 : 0.0024);
    if (look.x || look.y) {
      this.camYaw -= look.x * sens; this.camPitch += look.y * sens * 0.85;
      this.camPitch = clamp(this.camPitch, -0.25, 1.05);
      this.lookIdle = 0;
    } else this.lookIdle += dt;

    // 输入
    const mv = input.moveAxis();
    const fwdX = -Math.sin(this.camYaw), fwdZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw), rightZ = -Math.sin(this.camYaw);
    let mx = rightX * mv.x + fwdX * mv.y, mz = rightZ * mv.x + fwdZ * mv.y;
    const mLen = Math.hypot(mx, mz);

    const pressedAttack = input.hit('KeyJ', 'Mouse0', 'attack') || input.gamepadAction() === 'attack';
    const pressedHeavy = input.hit('KeyK', 'Mouse2', 'heavy') || input.gamepadAction() === 'heavy';
    const pressedJump = input.hit('Space', 'jump') || input.gamepadAction() === 'jump';
    const heldJump = input.down('Space', 'jump');
    const pressedDodge = input.hit('ShiftLeft', 'ShiftRight', 'dodge') || input.gamepadAction() === 'dodge';
    const pressedShoot = input.hit('KeyQ', 'shoot') || input.gamepadAction() === 'shoot';
    const pressedShrink = input.hit('KeyC', 'shrink') || input.gamepadAction() === 'shrink';
    const pressedSlow = input.hit('KeyR', 'slow') || input.gamepadAction() === 'slow';
    const pressedStealth = input.hit('KeyV', 'stealth') || input.gamepadAction() === 'stealth';
    const pressedHeal = input.hit('KeyG', 'heal') || input.gamepadAction() === 'heal';

    if (pressedAttack) { this.buffer = 'attack'; this.bufferT = 0.28; }
    if (pressedHeavy) { this.buffer = 'heavy'; this.bufferT = 0.28; }

    if (this.isDead) {
      this.deadT += dt;
      this.vy += PLAYER.gravity * dt; this.pos.y = Math.max(heightAt(this.pos.x, this.pos.z), this.pos.y + this.vy * dt);
      this.dora.animate(dt, { mode: 'dead', speed: 0, t: 0, attack: null, vy: 0, combat: false, copter: false });
      this.dora.root.position.copy(this.pos); this.dora.root.rotation.y = this.yaw;
      this._updateCamera(realDt);
      return;
    }

    if (!this.unlocked.aircannon && pressedShoot) this.audio.sfx('click');
    if (pressedShoot) { if (this.state !== 'attack' && this.state !== 'dodge') this._shoot(); }
    if (pressedShrink && this.state !== 'dodge') this._shrink();
    if (pressedSlow && this.state !== 'dodge') this._slow();
    if (pressedStealth && this.state !== 'dodge') this._stealth();
    if (pressedHeal) this._heal();

    const speedBase = PLAYER.speed * (this.hasHobby ? 1.25 : 1);
    let desiredVX = 0, desiredVZ = 0;
    let animMode = 'idle', animSpeed = 0;

    // ===== 状态机 =====
    switch (this.state) {
      case 'idle': case 'run': case 'air': case 'hover': {
        // 移动
        desiredVX = mx * speedBase; desiredVZ = mz * speedBase;
        if (mLen > 0.05) this.yaw = dampAngle(this.yaw, Math.atan2(mx, mz), this.grounded ? 14 : 9, dt);
        // 跳跃
        if (pressedJump && this.grounded) {
          this.vy = PLAYER.jumpV; this.grounded = false; this.airJumps = this.unlocked.takecopter ? 1 : 0;
          this.audio.sfx('jump'); this.fx.burst(this.pos.x, this.pos.y + 0.1, this.pos.z, { count: 6, colors: ['#ffffff', '#cfe8ff'], speed: 2.5, up: 0.4, size: 0.3, life: 0.3 });
          this.state = 'air'; this.stateT = 0;
        } else if (pressedJump && !this.grounded && this.airJumps > 0) {
          this.airJumps--; this.vy = PLAYER.jumpV * 0.9; this.audio.sfx('jump', { pitch: 1.25 });
          this.fx.ring(this.pos.x, this.pos.y + 0.4, this.pos.z, { r0: 0.2, r1: 1.8, color: '#9fe8ff', life: 0.3 });
        }
        // 攻击
        if (this.buffer === 'attack') {
          if (!this.grounded) this._startAttack('air1');
          else {
            const chain = (this.lastAttackId && (performance.now() / 1000 - this.lastAttackEnd < 0.9)) ? ATTACKS[this.lastAttackId]?.chain : null;
            this._startAttack(chain || 'jab1');
          }
        } else if (this.buffer === 'heavy') {
          if (!this.grounded) this._startAttack('slam'); else this._startAttack('upper');
        }
        // 闪避
        if (pressedDodge) this._startDodge(mx, mz);
        break;
      }
      case 'attack': {
        const a = this.attack;
        this.attackT += dt;
        // 突进
        if (this.attackT < a.hitAt + 0.06 && a.lunge) {
          const lv = a.lunge * (this.grounded ? 1 : 0.5);
          this.pos.x += Math.sin(this.yaw) * lv * dt; this.pos.z += Math.cos(this.yaw) * lv * dt;
        }
        if (a.id === 'slam' && this.attackT >= a.hitAt) {
          this.vy = -24; this.grounded = false;
          if (this.pos.y <= heightAt(this.pos.x, this.pos.z) + 0.05) { this._slamLand(); this.state = 'idle'; this.stateT = 0; this.lastAttackId = 'slam'; this.lastAttackEnd = performance.now() / 1000; this.attack = null; }
          else { /* 下落中 */ }
        } else if (!this.hitDone && this.attackT >= a.hitAt) {
          this.hitDone = true; this._doHit();
        }
        // 取消 / 连段
        const canCancel = this.attackT >= a.dur * a.cancel || this.hitDone;
        if (this.buffer && canCancel && a.id !== 'slam') {
          if (this.buffer === 'attack') {
            if (!this.grounded && !a.air) this._startAttack('air1');
            else if (this.grounded && a.air) this._startAttack('jab1');
            else if (a.chain) this._startAttack(a.chain);
            else if (!this.grounded) this._startAttack('air1');
          } else if (this.buffer === 'heavy') {
            if (!this.grounded) this._startAttack('slam'); else this._startAttack('upper');
          }
        }
        if (pressedDodge && canCancel) { this._startDodge(mx, mz); this.attack = null; break; }
        if (pressedJump && canCancel && this.grounded && a.id !== 'slam') {
          this.vy = PLAYER.jumpV; this.grounded = false; this.airJumps = this.unlocked.takecopter ? 1 : 0; this.state = 'air'; this.attack = null; this.audio.sfx('jump'); break;
        }
        if (this.attackT >= a.dur && this.state === 'attack') {
          this.lastAttackId = a.id; this.lastAttackEnd = performance.now() / 1000;
          this.attack = null; this.state = this.grounded ? 'idle' : 'air'; this.stateT = 0;
        }
        break;
      }
      case 'dodge': {
        this.dodgeVel.multiplyScalar(Math.max(0, 1 - 2.2 * dt));
        this.pos.x += this.dodgeVel.x * dt; this.pos.z += this.dodgeVel.z * dt;
        if (this.buffer === 'attack' && this.stateT > 0.16) {
          this._startAttack('dashPunch');
          this.dodgeVel.multiplyScalar(0.3);
          this.buffer = null;
          break;
        }
        if (this.stateT >= PLAYER.dodgeTime) { this.state = this.grounded ? 'idle' : 'air'; this.stateT = 0; }
        break;
      }
      case 'shoot': {
        if (this.stateT >= 0.26) { this.state = this.grounded ? 'idle' : 'air'; this.stateT = 0; }
        if (pressedDodge && this.stateT > 0.1) this._startDodge(mx, mz);
        break;
      }
      case 'shrink': {
        if (!this.shrinkDone && this.stateT > 0.14) {
          this.shrinkDone = true;
          const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
          const cone = { range: 15, arc: 1.35, vertical: 5, aoe: true };
          const hits = this.enemies.hitEnemies(this.pos, this.yaw, cone, 0, this);
          let n = 0;
          for (const e of this.enemies.enemies) {
            if (e.dead) continue;
            const dx = e.pos.x - this.pos.x, dz = e.pos.z - this.pos.z; const d = Math.hypot(dx, dz);
            if (d > 15 + e.radius) continue;
            if (d > 1 && Math.acos(clamp((dx * fx + dz * fz) / d, -1, 1)) > 0.7) continue;
            if (Math.abs(e.centerY - (this.pos.y + 0.8)) > 6) continue;
            e.applyShrink(8); e.state = 'stagger'; e.timer = 1.3; n++;
            this.fx.burst(e.pos.x, e.centerY, e.pos.z, { count: 10, colors: ['#9fe8ff', '#ffffff'], speed: 4, up: 0.5, size: 0.4, life: 0.5 });
          }
          this.fx.ring(this.pos.x + fx * 2, this.pos.y + 1, this.pos.z + fz * 2, { r0: 0.4, r1: 8, color: '#9fe8ff', life: 0.45, vertical: true, yaw: this.yaw });
          if (n > 0) { this.addStyle(180, 'shrink', n); this.shake(0.25, 0.2); this.audio.sfx('hit'); }
        }
        if (this.stateT >= 0.5) { this.state = this.grounded ? 'idle' : 'air'; this.stateT = 0; }
        if (pressedDodge && this.stateT > 0.12) this._startDodge(mx, mz);
        break;
      }
      case 'skill': {
        if (this.stateT >= 0.45) { this.state = this.grounded ? 'idle' : 'air'; this.stateT = 0; }
        if (pressedDodge) this._startDodge(mx, mz);
        break;
      }
      case 'hurt': {
        this.vy += PLAYER.gravity * dt;
        if (this.stateT >= 0.3) { this.state = this.grounded ? 'idle' : 'air'; this.stateT = 0; }
        break;
      }
      default: break;
    }

    // ===== 物理 =====
    const grounded = this.state === 'idle' || this.state === 'run';
    if (grounded) {
      // 地面移动（带加速度）
      const accel = 60;
      this._vx = damp(this._vx || 0, desiredVX, 14, dt); this._vz = damp(this._vz || 0, desiredVZ, 14, dt);
      this.pos.x += this._vx * dt; this.pos.z += this._vz * dt;
    } else if (this.state === 'air' || this.state === 'hover') {
      this._vx = damp(this._vx || 0, desiredVX * PLAYER.airControl + this._vx * (1 - PLAYER.airControl), 4, dt);
      this._vz = damp(this._vz || 0, desiredVZ * PLAYER.airControl + this._vz * (1 - PLAYER.airControl), 4, dt);
      this.pos.x += this._vx * dt; this.pos.z += this._vz * dt;
    }

    // 重力 / 悬停
    const groundY = heightAt(this.pos.x, this.pos.z);
    if (!grounded) {
      if (this.state === 'dodge') {
        this.vy += PLAYER.gravity * dt * 0.4;
      } else if (this.state === 'air' && this.unlocked.takecopter && heldJump && this.vy < 3 && this.energy > 0.5 && this.attack == null) {
        this.state = 'hover';
        this.vy = damp(this.vy, PLAYER.hoverRise, 7, dt);
        this.energy = Math.max(0, this.energy - PLAYER.hoverDrain * dt);
        if (Math.random() < dt * 20) this.fx.burst(this.pos.x, this.pos.y + 0.3, this.pos.z, { count: 1, colors: ['#bff0ff', '#ffffff'], speed: 1.5, up: -0.4, size: 0.3, life: 0.35, gravity: 1 });
      } else if (this.state === 'hover') {
        if (!heldJump || this.energy <= 0.5) { this.state = 'air'; }
        else { this.vy = damp(this.vy, PLAYER.hoverRise, 7, dt); this.energy = Math.max(0, this.energy - PLAYER.hoverDrain * dt); }
      } else if (this.state === 'attack' && this.attack && this.attack.id === 'slam') {
        // 砸地：保持高速下落
      } else {
        this.vy += PLAYER.gravity * dt;
      }
      if (this.state !== 'hover' && this.state !== 'attack' && this.state !== 'shoot' && this.state !== 'shrink' && this.state !== 'skill' && this.state !== 'dodge' && this.state !== 'hurt') {
        if (this.vy < 0 && this.airTime > 0.1) this.state = 'air';
      }
      this.pos.y += this.vy * dt;
      this.airTime += dt;
    }

    // 落地检测
    const gy2 = heightAt(this.pos.x, this.pos.z);
    if (this.pos.y <= gy2) {
      this.pos.y = gy2;
      if (!this.grounded && this.vy < -4) {
        this.audio.sfx('land'); this.fx.burst(this.pos.x, gy2 + 0.1, this.pos.z, { count: 7, colors: ['#ffffff', '#dfe8f0'], speed: 3, up: 0.3, size: 0.35, life: 0.35 });
        if (this.vy < -12) this.shake(0.2, 0.15);
      }
      this.vy = 0; this.airTime = 0; this.airJumps = this.unlocked.takecopter ? 1 : 0;
      if (!this.grounded) {
        if (this.state === 'attack' && this.attack && this.attack.id === 'slam') { this._slamLand(); this.lastAttackId = 'slam'; this.lastAttackEnd = performance.now() / 1000; this.attack = null; this.state = 'idle'; this.stateT = 0; }
        else if (this.state === 'air' || this.state === 'hover') { this.state = 'idle'; this.stateT = 0; }
        this.grounded = true;
      }
    } else {
      if (this.grounded) { this.grounded = false; if (this.state === 'idle' || this.state === 'run') this.state = 'air'; }
    }

    // 世界碰撞
    this.world.resolve(this.pos, PLAYER.radius);
    // 不能走进深水
    const wh = heightAt(this.pos.x, this.pos.z);
    if (wh < -0.8) { /* 允许浅滩，深海挡住 */ }

    // 边界
    const R = 760;
    const pr = Math.hypot(this.pos.x, this.pos.z);
    if (pr > R) { this.pos.x *= R / pr; this.pos.z *= R / pr; }

    // 能量恢复
    if (this.state !== 'hover') this.energy = Math.min(this.maxEnergy, this.energy + PLAYER.energyRegen * dt);

    // 投射物更新
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.scale.setScalar(1 + Math.sin(performance.now() * 0.03) * 0.12);
      let hit = false;
      for (const e of this.enemies.enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.pos.x - p.x, e.pos.z - p.z);
        const ey = e.centerY + (e.state === 'launched' ? (e.airY || 0) : 0);
        if (d < 1.0 + e.radius && Math.abs(ey - p.y) < 1.8 + e.scale) {
          const def = { range: 3.6, arc: TAU, damage: 26, knock: 11, launch: 6.5, style: 160, hitstop: 0.07, heavy: true, aoe: true, moveId: 'aircannon', vertical: 4.5 };
          const total = this.enemies.hitEnemies(p, p.dir, def, 26, this);
          this.fx.ring(p.x, p.y, p.z, { r0: 0.4, r1: 4.4, color: '#8ff0ff', life: 0.4 });
          this.fx.burst(p.x, p.y, p.z, { count: 16, colors: ['#8ff0ff', '#ffffff', '#ffe08a'], speed: 9, up: 0.5, size: 0.45, life: 0.45 });
          if (total > 0) { this.hitstop = Math.max(this.hitstop, 0.07); this.combo++; this.comboT = 3.2; this.addStyle(160, 'aircannon', 1); }
          this.shake(0.35, 0.2); this.audio.sfx('hitHeavy');
          hit = true; break;
        }
      }
      if (!hit && p.y < heightAt(p.x, p.z) + 0.2) {
        this.fx.ring(p.x, heightAt(p.x, p.z) + 0.25, p.z, { r0: 0.3, r1: 3.2, color: '#8ff0ff', life: 0.35 });
        this.fx.burst(p.x, p.y, p.z, { count: 10, colors: ['#8ff0ff', '#ffffff'], speed: 6, up: 0.5, size: 0.4, life: 0.4 });
        hit = true;
      }
      if (hit || p.life <= 0) { this.scene.remove(p.mesh); this.projectiles.splice(i, 1); }
    }

    // 镜头自动跟随
    if (this.lookIdle > 1.6 && mLen > 0.1 && !this.enemies.bossActive) {
      const want = Math.atan2(mx, mz) + Math.PI;
      this.camYaw = dampAngle(this.camYaw, want, 1.6, dt);
    }

    // 战斗镜头微调：攻击时稍微拉近
    this.camDistTarget = this.state === 'attack' ? 6.0 : this.state === 'dodge' ? 7.4 : 6.8;
    this.camDist = damp(this.camDist, this.camDistTarget, 5, dt);

    // 动画状态
    const spd = Math.hypot(this._vx || 0, this._vz || 0);
    if (this.state === 'attack') { animMode = 'attack'; }
    else if (this.state === 'dodge') { animMode = 'dodge'; }
    else if (this.state === 'shoot') { animMode = 'shoot'; }
    else if (this.state === 'shrink') { animMode = 'shrink'; }
    else if (this.state === 'skill') { animMode = 'skill'; }
    else if (this.state === 'hurt') { animMode = 'hurt'; }
    else if (this.state === 'hover') { animMode = 'hover'; }
    else if (!this.grounded) { animMode = 'air'; }
    else if (spd > 0.8) { animMode = 'run'; }
    else animMode = 'idle';
    this.dora.animate(dt, {
      mode: animMode, speed: spd, t: this.state === 'attack' ? clamp(this.attackT / (this.attack ? this.attack.dur : 1), 0, 1) : clamp(this.stateT / 0.4, 0, 1),
      attack: this.attackId, vy: this.vy, combat: this.combatT > 0,
      copter: !!this.unlocked.takecopter && !this.grounded, grounded: this.grounded,
    });
    this.dora.root.position.copy(this.pos);
    this.dora.root.rotation.y = this.yaw;
    // 隐身半透明
    this.dora.visual.visible = !(this.stealthT > 0 && Math.floor(this.stealthT * 12) % 2 === 0 && false);
    this.dora.root.visible = this.stealthT > 0 ? (Math.floor(performance.now() / 90) % 2 === 0) : true;

    // 阴影
    const sh = clamp(1 - (this.pos.y - gy2) / 8, 0.25, 1);
    this.shadow.position.set(this.pos.x, gy2 + 0.04, this.pos.z);
    this.shadow.scale.setScalar(sh); this.shadow.material.opacity = 0.36 * sh;

    this._updateCamera(realDt);
  }

  _updateCamera(dt) {
    const cam = this.camera;
    const tx = this.pos.x, ty = this.pos.y + 1.35, tz = this.pos.z;
    const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
    let dist = this.camDist;
    // 地形遮挡：抬高相机
    let cx = tx + Math.sin(this.camYaw) * cp * dist;
    let cz = tz + Math.cos(this.camYaw) * cp * dist;
    let cy = ty + sp * dist + 0.35;
    const minY = heightAt(cx, cz) + 0.7;
    if (cy < minY) cy = minY;
    // 平滑
    this._camPos = this._camPos || new THREE.Vector3(cx, cy, cz);
    this._camPos.x = damp(this._camPos.x, cx, 14, dt);
    this._camPos.y = damp(this._camPos.y, cy, 10, dt);
    this._camPos.z = damp(this._camPos.z, cz, 14, dt);
    cam.position.copy(this._camPos);
    // 震动
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const s = this.shakeAmt * (this.shakeT > 0 ? 1 : 0);
      cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; cam.position.z += (Math.random() - 0.5) * s;
      if (this.shakeT <= 0) this.shakeAmt = 0;
    }
    this._look = this._look || new THREE.Vector3();
    this._look.set(tx, ty + 0.1, tz);
    cam.lookAt(this._look);
    // FOV
    const wantFov = 55 + (this.state === 'dodge' ? 6 : 0) + clamp(Math.hypot(this._vx || 0, this._vz || 0) - 6, 0, 3) * 0.6;
    this.camFov = damp(this.camFov, wantFov, 6, dt);
    if (Math.abs(cam.fov - this.camFov) > 0.05) { cam.fov = this.camFov; cam.updateProjectionMatrix(); }
  }
}
