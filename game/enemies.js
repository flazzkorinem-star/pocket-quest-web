// 敌人：锈齿鼠军团（兵/飞行/重甲/鼠王 Boss）与营地管理
import * as THREE from '../three/three.module.js';
import { toon, geo, addOutline, basic, mergeVC, vcToon } from './toon.js';
import { heightAt } from './terrain.js';
import { clamp, damp, dampAngle, wrapAngle, lerp, TAU, makeRng } from './utils.js';
import { ENEMY_TYPES, CAMPS, BOSS } from './config.js';

const EM = {
  body: () => toon('#3b3358', { unique: true, rim: '#b48cff', rimStrength: 0.28 }),
  body2: toon('#2b2545'),
  metal: toon('#5c6482'),
  eye: toon('#ff3b6b', { emissive: '#ff2050', ei: 1.8 }),
  glow: toon('#ff4d9d', { emissive: '#ff2a8a', ei: 1.2 }),
  teeth: toon('#fff6e0'),
  gold: toon('#ffcf45', { emissive: '#c98a12', ei: 0.45 }),
  wing: toon('#7079a0', { emissive: '#3a4a8a', ei: 0.35 }),
  dark: toon('#1d1930'),
};

const SHARED_UNLIT = new THREE.MeshBasicMaterial({ vertexColors: true });
let SHARED_VC = null, SHARED_FLASH = null;
function sharedMats() {
  if (!SHARED_VC) {
    SHARED_VC = vcToon({ color: 0xb48cff, power: 2.2, strength: 0.28 });
    SHARED_FLASH = vcToon({ color: 0xffffff, power: 1.5, strength: 0.9 });
    SHARED_FLASH.emissive.set('#ffffff'); SHARED_FLASH.emissiveIntensity = 0.75;
  }
  return [SHARED_VC, SHARED_FLASH];
}
// 模板缓存：每种敌人只建模 / 合批一次，之后 clone（共享几何与材质），刷怪不再卡顿
const TEMPLATES = new Map();
function getRat(type, scale, lite) {
  const key = type + '|' + scale + '|' + (lite ? 1 : 0);
  if (!TEMPLATES.has(key)) TEMPLATES.set(key, buildRat(type, scale, lite));
  const tpl = TEMPLATES.get(key);
  const g = tpl.group.clone(true);
  const inner = g.children[0];
  // 重新映射动画部件引用
  const map = new Map();
  const a = []; tpl.group.traverse((o) => a.push(o));
  const b = []; g.traverse((o) => b.push(o));
  for (let i = 0; i < a.length; i++) map.set(a[i], b[i]);
  const ud = tpl.inner.userData;
  inner.userData = {
    inner,
    head: ud.head ? map.get(ud.head) : undefined,
    blade: ud.blade ? map.get(ud.blade) : undefined,
    arms: ud.arms ? ud.arms.map((x) => map.get(x)) : undefined,
    legs: ud.legs ? ud.legs.map((x) => map.get(x)) : undefined,
  };
  g.userData.inner = inner;
  const toonMeshes = []; g.traverse((o) => { if (o.isMesh && o.material === SHARED_VC) toonMeshes.push(o); });
  return { group: g, inner, toonMeshes };
}

function buildRat(type, scale, lite = false) {
  const g = new THREE.Group();
  const inner = new THREE.Group(); g.add(inner);
  const bodyMat = EM.body();
  const mats = [bodyMat];
  const boss = type === 'boss';
  const brute = type === 'brute';
  const flyer = type === 'flyer';

  if (flyer) {
    const body = new THREE.Mesh(geo.sphere(0.42, 14, 10), bodyMat); body.scale.set(1.1, 0.85, 1.15);
    const head = new THREE.Mesh(geo.sphere(0.3, 12, 9), bodyMat); head.position.set(0, 0.08, 0.38);
    const eye = new THREE.Mesh(geo.sphere(0.11, 10, 8), EM.eye); eye.position.set(0, 0.12, 0.63); eye.scale.z = 0.5;
    const rotor = new THREE.Mesh(geo.cyl(0.05, 0.05, 0.22, 6), EM.metal); rotor.position.y = 0.42;
    const blade = new THREE.Mesh(geo.box(1.5, 0.03, 0.14), EM.wing); blade.position.y = 0.55;
    const earL = new THREE.Mesh(geo.cone(0.14, 0.3, 6), EM.metal); earL.position.set(-0.22, 0.28, 0.2); earL.rotation.z = 0.4;
    const earR = earL.clone(); earR.position.x = 0.22; earR.rotation.z = -0.4;
    const tail = new THREE.Mesh(geo.cyl(0.04, 0.02, 0.6, 5), EM.metal); tail.position.set(0, -0.05, -0.62); tail.rotation.x = 1.2;
    inner.add(body, head, eye, rotor, blade, earL, earR, tail);
    inner.userData.blade = blade;
  } else {
    const bs = brute ? 1.25 : 1.0;
    const body = new THREE.Mesh(geo.sphere(0.62 * bs, 16, 12), bodyMat);
    body.position.y = 0.82 * bs; body.scale.set(1.05, 0.95, 1.12); body.castShadow = true;
    inner.add(body);
    // 头
    const head = new THREE.Group(); head.position.set(0, 1.18 * bs, 0.34 * bs); inner.add(head);
    const skull = new THREE.Mesh(geo.sphere(0.4 * bs, 14, 10), bodyMat); skull.scale.set(1.05, 0.92, 1.15); head.add(skull);
    const snout = new THREE.Mesh(geo.sphere(0.2 * bs, 10, 8), EM.metal); snout.position.set(0, -0.1 * bs, 0.42 * bs); snout.scale.set(1, 0.75, 1.1); head.add(snout);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(geo.cone(0.2 * bs, 0.42 * bs, 7), EM.metal);
      ear.position.set(s * 0.3 * bs, 0.4 * bs, -0.02); ear.rotation.z = -s * 0.35; head.add(ear);
      const earIn = new THREE.Mesh(geo.cone(0.12 * bs, 0.26 * bs, 6), EM.glow);
      earIn.position.set(s * 0.3 * bs, 0.42 * bs, 0.03); earIn.rotation.z = -s * 0.35; head.add(earIn);
      const eye = new THREE.Mesh(geo.sphere(0.085 * bs, 10, 8), EM.eye);
      eye.position.set(s * 0.16 * bs, 0.08 * bs, 0.42 * bs); eye.scale.z = 0.55; head.add(eye);
    }
    // 牙
    const toothL = new THREE.Mesh(geo.box(0.07 * bs, 0.12 * bs, 0.05), EM.teeth); toothL.position.set(-0.07 * bs, -0.24 * bs, 0.48 * bs); head.add(toothL);
    const toothR = toothL.clone(); toothR.position.x = 0.07 * bs; head.add(toothR);
    // 尾巴
    const tail1 = new THREE.Mesh(geo.cyl(0.07 * bs, 0.05 * bs, 0.8 * bs, 6), EM.metal);
    tail1.position.set(0, 0.62 * bs, -0.82 * bs); tail1.rotation.x = 1.0; inner.add(tail1);
    const tail2 = new THREE.Mesh(geo.cyl(0.05 * bs, 0.02 * bs, 0.7 * bs, 6), EM.glow);
    tail2.position.set(0, 0.5 * bs, -1.35 * bs); tail2.rotation.x = 1.35; inner.add(tail2);
    // 手臂
    const arms = [];
    for (const s of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(s * 0.62 * bs, 0.9 * bs, 0.1);
      const upper = new THREE.Mesh(geo.capsule(0.13 * bs, 0.32 * bs, 7), bodyMat); upper.position.y = -0.24 * bs;
      const fist = new THREE.Mesh(geo.sphere(0.2 * bs, 10, 8), brute ? EM.metal : bodyMat); fist.position.y = -0.54 * bs; fist.scale.set(1.1, 0.9, 1.1);
      arm.add(upper, fist); inner.add(arm); arms.push(arm);
    }
    // 腿
    const legs = [];
    for (const s of [-1, 1]) {
      const leg = new THREE.Group(); leg.position.set(s * 0.28 * bs, 0.32 * bs, 0);
      const foot = new THREE.Mesh(geo.sphere(0.2 * bs, 10, 8), EM.dark); foot.position.set(0, -0.2 * bs, 0.06); foot.scale.set(0.9, 0.55, 1.3);
      leg.add(foot); inner.add(leg); legs.push(leg);
    }
    inner.userData.arms = arms; inner.userData.legs = legs; inner.userData.head = head;
    if (brute) {
      for (const s of [-1, 1]) {
        const pad = new THREE.Mesh(geo.sphere(0.36, 10, 8), EM.metal); pad.position.set(s * 0.62, 1.24, 0); pad.scale.set(1, 0.8, 1.1); inner.add(pad);
        const vent = new THREE.Mesh(geo.box(0.1, 0.4, 0.5), EM.glow); vent.position.set(s * 0.86, 1.05, 0); inner.add(vent);
      }
      const plate = new THREE.Mesh(geo.box(0.9, 0.5, 0.25), EM.metal); plate.position.set(0, 0.95, 0.62); inner.add(plate);
    }
    if (boss) {
      // 王冠
      const crown = new THREE.Group(); crown.position.set(0, 0.5, 0.05);
      for (let i = 0; i < 5; i++) {
        const spike = new THREE.Mesh(geo.cone(0.11, 0.36, 5), EM.gold);
        const a = (i - 2) * 0.55; spike.position.set(Math.sin(a) * 0.34, 0.05, Math.cos(a) * 0.1); spike.rotation.z = -Math.sin(a) * 0.5;
        crown.add(spike);
      }
      const band = new THREE.Mesh(geo.torus(0.34, 0.06, 6, 16), EM.gold); band.rotation.x = Math.PI / 2; crown.add(band);
      inner.userData.head.add(crown);
      // 胸口核心
      const core = new THREE.Mesh(geo.sphere(0.24, 12, 10), EM.glow); core.position.set(0, 0.95, 0.68); inner.add(core);
      // 肩炮
      for (const s of [-1, 1]) {
        const cannon = new THREE.Mesh(geo.cyl(0.16, 0.2, 0.8, 8), EM.metal); cannon.rotation.x = Math.PI / 2; cannon.position.set(s * 0.78, 1.35, 0.25); inner.add(cannon);
        const tip = new THREE.Mesh(geo.torus(0.17, 0.05, 6, 12), EM.glow); tip.position.set(s * 0.78, 1.35, 0.68); inner.add(tip);
      }
    }
  }
  // 顶点色合批：每个动画部件合成 1 个卡通网格 + 1 个自发光网格（眼睛/发光件）
  const [vcMat] = sharedMats();
  // 低配：头/四肢直接并入身体（只保留整体前倾、弹跳与缩放预警），每只敌人 ≤2 个 draw call
  const animParts = lite ? [inner.userData.blade].filter(Boolean) : [inner.userData.head, inner.userData.blade, ...(inner.userData.arms || []), ...(inner.userData.legs || [])].filter(Boolean);
  for (const a of animParts) a.userData.noMerge = true;
  const mopts = { toonMat: vcMat, unlitMat: SHARED_UNLIT };
  mergeVC(inner, mopts);
  for (const a of animParts) { if (a.isMesh) continue; a.userData.noMerge = false; mergeVC(a, mopts); a.userData.noMerge = true; }
  g.scale.setScalar(scale);
  g.userData.inner = inner;
  // 静止部件不再每帧重组矩阵（只保留 inner / 头 / 手臂 / 腿 / 旋翼）
  const anim = new Set([inner, inner.userData.head, inner.userData.blade].filter(Boolean));
  if (inner.userData.arms) for (const a of inner.userData.arms) anim.add(a);
  if (inner.userData.legs) for (const l of inner.userData.legs) anim.add(l);
  inner.traverse((o) => {
    if (o === inner || anim.has(o)) return;
    if (anim.has(o.parent)) { o.matrixAutoUpdate = false; o.updateMatrix(); return; }
    o.matrixAutoUpdate = false; o.updateMatrix();
  });
  return { group: g, inner, bodyMat: vcMat, mats: [vcMat] };
}

export class Enemy {
  constructor(type, x, z, manager, opts = {}) {
    this.type = type; this.cfg = ENEMY_TYPES[type]; this.manager = manager;
    this.maxHp = opts.hp || this.cfg.hp; this.hp = this.maxHp;
    this.radius = this.cfg.radius;
    this.scale = this.cfg.scale;
    this.pos = new THREE.Vector3(x, heightAt(x, z), z);
    this.home = { x, z };
    this.yaw = Math.random() * TAU;
    this.state = 'idle'; this.timer = 0;
    this.kvel = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.dead = false; this.removed = false;
    this.shrinkT = 0; this.staggerResist = type === 'boss' ? 0.35 : type === 'brute' ? 0.6 : 0;
    this.flash = 0; this.attackCd = 0.6 + Math.random() * 1.2;
    this.isBoss = type === 'boss'; this.fly = this.cfg.fly || 0;
    this.grounded = true; this.attackKind = null; this.spin = 0; this.hitPlayerOnce = false;
    this.poise = 0; this.summoned = false; this.phase = 1;
    const built = getRat(type, this.scale, !!(manager.quality && manager.quality.liteSky));
    this.model = built.group; this.inner = built.inner; this.toonMeshes = built.toonMeshes; this._flashOn = false;
    this.model.position.copy(this.pos); this.model.rotation.y = this.yaw;
    manager.scene.add(this.model);
    this.bob = Math.random() * 6;
    this.homeY = this.pos.y;
  }

  get centerY() { return this.pos.y + (this.fly ? this.fly + 0.2 : 1.0 * this.scale); }

  update(dt, player, timeScale, world) {
    if (this.dead) { this._updateDead(dt); return; }
    const cfg = this.cfg;
    const tdt = dt * timeScale;
    this.attackCd -= tdt;
    this.flash = Math.max(0, this.flash - dt * 6);
    const fl = this.flash > 0.35;
    if (fl !== this._flashOn) { this._flashOn = fl; const [n, f] = sharedMats(); for (const m of this.toonMeshes) m.material = fl ? f : n; }
    if (this.shrinkT > 0) { this.shrinkT -= tdt; if (this.shrinkT <= 0) this.model.scale.setScalar(this.scale); }

    const px = player.pos.x, pz = player.pos.z;
    const dx = px - this.pos.x, dz = pz - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const toYaw = Math.atan2(dx, dz);
    const playerStealth = player.stealthT > 0 || player.isDead;
    const aggroRange = this.isBoss ? 60 : 24;

    if (this.fly) {
      const gy = heightAt(this.pos.x, this.pos.z);
      this.pos.y = lerp(this.pos.y, gy, Math.min(1, dt * 4));
      this.grounded = false;
    }

    switch (this.state) {
      case 'idle': {
        if (this.isBoss) break;
        if (dist < aggroRange && !playerStealth) this.state = 'chase';
        else if (dist > 30 && Math.hypot(this.pos.x - this.home.x, this.pos.z - this.home.z) > 3) {
          // 回家
          const hx = this.home.x - this.pos.x, hz = this.home.z - this.pos.z;
          const hd = Math.hypot(hx, hz);
          if (hd > 0.5) { this.pos.x += hx / hd * cfg.speed * 0.5 * tdt; this.pos.z += hz / hd * cfg.speed * 0.5 * tdt; this.yaw = dampAngle(this.yaw, Math.atan2(hx, hz), 6, dt); }
        }
        break;
      }
      case 'chase': {
        if (playerStealth && !this.isBoss) { this.state = 'idle'; break; }
        if (dist > 46 && !this.isBoss) { this.state = 'idle'; break; }
        this.yaw = dampAngle(this.yaw, toYaw, 7, dt);
        if (this.fly) {
          // 保持中距离
          const want = 11;
          const dir = dist > want + 1.5 ? 1 : dist < want - 1.5 ? -1 : 0;
          this.pos.x += (dx / (dist || 1)) * cfg.speed * dir * tdt;
          this.pos.z += (dz / (dist || 1)) * cfg.speed * dir * tdt;
          const orbit = 0.5;
          this.pos.x += (-dz / (dist || 1)) * cfg.speed * orbit * Math.sin(this.bob + performance.now() * 0.0005) * tdt;
          this.pos.z += (dx / (dist || 1)) * cfg.speed * orbit * Math.sin(this.bob + performance.now() * 0.0005) * tdt;
          if (this.attackCd <= 0 && dist < 22) this._startAttack('shoot');
        } else {
          if (dist > cfg.range * 0.72) {
            const sp = cfg.speed * (this.isBoss && this.phase === 3 ? 1.3 : 1);
            this.pos.x += (dx / (dist || 1)) * sp * tdt;
            this.pos.z += (dz / (dist || 1)) * sp * tdt;
          }
          if (dist < cfg.range + 0.6 && this.attackCd <= 0) {
            if (this.isBoss) this._bossChoose(dist);
            else if (this.type === 'brute') this._startAttack('slam');
            else this._startAttack('claw');
          }
        }
        break;
      }
      case 'windup': {
        this.timer -= tdt;
        this.yaw = dampAngle(this.yaw, toYaw, 5, dt);
        if (this.timer <= 0) {
          if (this.attackKind === 'shoot') {
            this._shoot(player); this.attackCd = 1.8 + Math.random() * 0.8; this.state = 'recover'; this.timer = 0.5;
          } else if (this.attackKind === 'slam' || this.attackKind === 'bossSlam') {
            const rad = this.isBoss ? 5.6 : 3.9;
            this.manager.fx.ring(this.pos.x, this.pos.y + 0.25, this.pos.z, { r0: 0.6, r1: rad, color: '#ff5fa8', life: 0.45 });
            this.manager.fx.burst(this.pos.x, this.pos.y + 0.3, this.pos.z, { count: 18, colors: ['#ff6bb5', '#ffd0ea'], speed: 9, up: 0.5, size: 0.5, life: 0.6 });
            if (Math.hypot(player.pos.x - this.pos.x, player.pos.z - this.pos.z) < rad && Math.abs(player.pos.y - this.pos.y) < 3.5) {
              player.takeDamage(this.cfg.damage, this);
            }
            this.manager.audio.sfx('explode'); this.manager.shake(this.isBoss ? 0.8 : 0.35, this.pos);
            this.state = 'recover'; this.timer = this.isBoss ? 0.9 : 0.8;
          } else if (this.attackKind === 'claw') {
            if (dist < cfg.range + 1.2 && Math.abs(wrapAngle(toYaw - this.yaw)) < 1.1) player.takeDamage(cfg.damage, this);
            this.kvel.set(Math.sin(this.yaw) * 6, 0, Math.cos(this.yaw) * 6);
            this.attackCd = cfg.recover + 0.5;
            this.state = 'recover'; this.timer = cfg.recover;
          } else if (this.attackKind === 'bossCharge') {
            this.state = 'charge'; this.timer = 0.65; this.hitPlayerOnce = false;
          } else if (this.attackKind === 'bossSpin') {
            this.state = 'spin'; this.timer = 1.1; this.hitPlayerOnce = false;
          }
        }
        break;
      }
      case 'charge': {
        this.timer -= tdt;
        const sp = 22;
        this.pos.x += Math.sin(this.yaw) * sp * tdt; this.pos.z += Math.cos(this.yaw) * sp * tdt;
        if (!this.hitPlayerOnce && dist < 3.2) { player.takeDamage(cfg.damage + 4, this); this.hitPlayerOnce = true; }
        this.manager.fx.burst(this.pos.x, this.pos.y + 0.5, this.pos.z, { count: 2, colors: ['#ff6bb5', '#ffffff'], speed: 2, up: 0.2, size: 0.45, life: 0.35 });
        if (this.timer <= 0) { this.state = 'recover'; this.timer = 1.0; this.attackCd = 1.0; }
        break;
      }
      case 'spin': {
        this.timer -= tdt; this.spin += tdt * 14;
        if (!this.hitPlayerOnce && dist < 5.0) { player.takeDamage(cfg.damage - 3, this); this.hitPlayerOnce = true; }
        if (this.timer <= 0) { this.state = 'recover'; this.timer = 0.9; this.attackCd = 1.1; }
        break;
      }
      case 'recover': {
        this.timer -= tdt;
        if (this.timer <= 0) this.state = 'chase';
        break;
      }
      case 'stagger': {
        this.timer -= tdt;
        if (this.timer <= 0) this.state = 'chase';
        break;
      }
      case 'launched': {
        // 浮空受击
        this.vel.y += -26 * dt;
        this.pos.x += this.kvel.x * dt; this.pos.z += this.kvel.z * dt;
        this.kvel.multiplyScalar(Math.max(0, 1 - 1.2 * dt));
        this.airY = (this.airY ?? (this.pos.y - heightAt(this.pos.x, this.pos.z))) + this.vel.y * dt;
        this.pos.y = heightAt(this.pos.x, this.pos.z) + Math.max(0, this.airY);
        this.spin += dt * 8;
        if (this.airY <= 0.05 && this.vel.y < 0) {
          this.airY = 0; this.vel.y = 0; this.spin = 0;
          this.state = 'stagger'; this.timer = 0.75;
          this.manager.fx.ring(this.pos.x, this.pos.y + 0.15, this.pos.z, { r0: 0.3, r1: 2.2, color: '#c9b8ff', life: 0.35 });
          this.manager.fx.burst(this.pos.x, this.pos.y + 0.2, this.pos.z, { count: 8, colors: ['#d8ccff', '#8f7bff'], speed: 4, up: 0.6, size: 0.4, life: 0.45 });
        }
        break;
      }
      default: break;
    }

    // 击退速度
    this.pos.x += this.kvel.x * tdt; this.pos.z += this.kvel.z * tdt;
    this.kvel.multiplyScalar(Math.max(0, 1 - 5 * tdt));

    // 世界碰撞与边界
    if (!this.fly) {
      world.resolve(this.pos, this.radius * 0.8);
      const gy = heightAt(this.pos.x, this.pos.z);
      this.pos.y = damp(this.pos.y, gy, 18, dt);
    }
    if (this.isBoss) {
      const bx = this.pos.x - BOSS.x, bz = this.pos.z - BOSS.z;
      const bd = Math.hypot(bx, bz);
      if (bd > BOSS.arena) { this.pos.x = BOSS.x + bx / bd * BOSS.arena; this.pos.z = BOSS.z + bz / bd * BOSS.arena; }
      const hpK = this.hp / this.maxHp;
      this.phase = hpK < 0.34 ? 3 : hpK < 0.67 ? 2 : 1;
      if (this.phase >= 2 && !this.summoned) {
        this.summoned = true;
        this.manager.spawnBossMinions(this);
      }
    }

    // 动画
    this._animate(dt, dist);
  }

  _bossChoose(dist) {
    const r = Math.random();
    if (this.phase === 1) {
      if (dist < 7) this._startAttack(r < 0.5 ? 'bossSlam' : 'bossSpin');
      else this._startAttack(r < 0.45 ? 'bossCharge' : r < 0.75 ? 'bossSlam' : 'shoot');
    } else if (this.phase === 2) {
      if (dist < 7) this._startAttack(r < 0.4 ? 'bossSlam' : r < 0.75 ? 'bossSpin' : 'bossCharge');
      else this._startAttack(r < 0.5 ? 'bossCharge' : r < 0.8 ? 'shoot' : 'bossSlam');
    } else {
      if (dist < 7) this._startAttack(r < 0.5 ? 'bossSpin' : 'bossSlam');
      else this._startAttack(r < 0.55 ? 'bossCharge' : 'shoot');
    }
  }

  _startAttack(kind) {
    this.attackKind = kind;
    this.state = 'windup';
    const w = this.cfg.windup;
    this.timer = kind === 'bossCharge' ? w * 0.85 : kind === 'bossSpin' ? w * 0.7 : kind === 'bossSlam' ? w * 1.15 : kind === 'shoot' ? (this.isBoss ? 0.5 : 0.75) : kind === 'slam' ? w : w;
    this.manager.audio.sfx(kind === 'shoot' ? 'click' : 'punch', { pitch: this.isBoss ? 0.5 : 1.4 });
  }

  _shoot(player) {
    const n = this.isBoss ? (this.phase === 3 ? 5 : 3) : 1;
    const oy = this.centerY + (this.fly ? 0 : 0.2);
    for (let i = 0; i < n; i++) {
      const tx = player.pos.x, tz = player.pos.z, ty = player.pos.y + 0.9;
      const dx = tx - this.pos.x, dy = ty - oy, dz = tz - this.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      const sp = 16;
      const spread = (i - (n - 1) / 2) * 0.16;
      const ang = Math.atan2(dx, dz) + spread;
      this.manager.spawnProjectile(
        this.pos.x + Math.sin(this.yaw) * 0.5, oy, this.pos.z + Math.cos(this.yaw) * 0.5,
        Math.sin(ang) * sp, dy / d * sp * 0.5, Math.cos(ang) * sp,
        this.isBoss ? 12 : this.cfg.damage, this
      );
    }
    this.manager.audio.sfx('shoot', { pitch: 1.4 });
  }

  takeHit(dmg, o) {
    if (this.dead) return 0;
    const d = dmg * (this.shrinkT > 0 ? 1.5 : 1) * this.manager.dmgMul;
    this.hp -= d;
    this.flash = 1;
    this.manager.onHit(this, d, o);
    if (this.hp <= 0) { this.die(o); return d; }
    // 反应
    const kb = o.knock || 0;
    const kx = Math.sin(o.dir ?? 0) * kb, kz = Math.cos(o.dir ?? 0) * kb;
    if (this.isBoss) {
      this.poise += (o.heavy ? 1 : 0.35);
      if (this.poise > 4) { this.poise = 0; this.state = 'stagger'; this.timer = 0.9; }
      return d;
    }
    if (this.type === 'brute' && Math.random() < this.staggerResist && !o.heavy) { this.kvel.x += kx * 0.3; this.kvel.z += kz * 0.3; return d; }
    if (o.launch) {
      this.state = 'launched'; this.timer = 0; this.airY = this.pos.y - heightAt(this.pos.x, this.pos.z);
      this.vel.y = o.launch; this.kvel.set(kx, 0, kz); this.attackKind = null;
    } else if (o.heavy || o.stagger > 0.5) {
      this.state = 'stagger'; this.timer = o.stagger ?? 0.5; this.kvel.x += kx; this.kvel.z += kz; this.attackKind = null;
    } else {
      this.kvel.x += kx; this.kvel.z += kz;
      if (this.state === 'windup' && o.interrupt) { this.state = 'stagger'; this.timer = 0.35; }
      else if (this.state !== 'launched' && this.state !== 'charge' && this.state !== 'spin') { this.state = 'stagger'; this.timer = Math.max(this.timer, 0.28); }
    }
    return d;
  }

  applyShrink(t) {
    this.shrinkT = t;
    this.model.scale.setScalar(this.scale * 0.5);
    this.radius = this.cfg.radius * 0.6;
  }

  die(o = {}) {
    if (this.dead) return;
    this.dead = true; this.timer = 0; this.deathT = 0;
    const kx = Math.sin(o.dir ?? this.yaw) * (o.knock || 4), kz = Math.cos(o.dir ?? this.yaw) * (o.knock || 4);
    this.kvel.set(kx, 0, kz);
    this.manager.onDeath(this, o);
  }

  _updateDead(dt) {
    this.deathT += dt;
    this.pos.x += this.kvel.x * dt; this.pos.z += this.kvel.z * dt; this.kvel.multiplyScalar(Math.max(0, 1 - 4 * dt));
    const k = clamp(this.deathT / 0.5, 0, 1);
    this.model.position.set(this.pos.x, this.pos.y + 0.2 + k * 0.6, this.pos.z);
    this.model.rotation.x = k * 1.4;
    this.model.scale.setScalar(this.scale * (1 - k * 0.7));
    if (this.deathT > 0.5) { this.removed = true; this.manager.scene.remove(this.model); }
  }

  _animate(dt, dist) {
    this.bob += dt * 6;
    const inner = this.inner;
    const t = this.bob;
    let yOff = 0, lean = 0, armX = 0, armX2 = 0, legX = 0;
    if (this.fly) {
      yOff = this.fly + Math.sin(t * 0.9) * 0.35;
      if (inner.userData.blade) inner.userData.blade.rotation.y += dt * 30;
    } else if (this.state === 'chase') {
      yOff = Math.abs(Math.sin(t * 2.4)) * 0.1;
      legX = Math.sin(t * 2.4) * 0.6;
      lean = 0.16;
      armX = -Math.sin(t * 2.4) * 0.5;
    } else if (this.state === 'windup') {
      const k = 1 - clamp(this.timer / 0.5, 0, 1);
      lean = -0.35 * k; yOff = Math.sin(k * Math.PI) * 0.15;
      armX = 2.4 * k; armX2 = 2.4 * k;
    } else if (this.state === 'recover' || this.state === 'stagger') {
      lean = 0.3; yOff = -0.06;
    } else if (this.state === 'launched') {
      inner.rotation.x = this.spin;
    } else {
      yOff = Math.sin(t * 0.6) * 0.04;
    }
    if (this.state !== 'launched') inner.rotation.x = damp(inner.rotation.x, lean, 10, dt);
    inner.position.y = damp(inner.position.y, yOff, 12, dt);
    const arms = inner.userData.arms;
    if (arms) { arms[0].rotation.x = damp(arms[0].rotation.x, armX, 14, dt); arms[1].rotation.x = damp(arms[1].rotation.x, armX2 || armX, 14, dt); }
    const legs = inner.userData.legs;
    if (legs) { legs[0].rotation.x = legX; legs[1].rotation.x = -legX; }
    if (this.isBoss && this.state === 'spin') inner.rotation.y = this.spin;
    else inner.rotation.y = damp(inner.rotation.y, 0, 10, dt);

    this.model.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.model.rotation.y = this.yaw;
    if (this.state === 'windup' && this.timer < 0.2) {
      // 攻击预警闪烁
      this.model.scale.setScalar(this.scale * (1 + Math.sin(performance.now() * 0.03) * 0.04));
    } else if (this.shrinkT > 0) this.model.scale.setScalar(this.scale * 0.5);
    else this.model.scale.setScalar(this.scale);
  }
}

export class EnemyManager {
  constructor(scene, world, fx, audio, quality) {
    this.scene = scene; this.world = world; this.fx = fx; this.audio = audio; this.quality = quality;
    this.enemies = [];
    this.projectiles = [];
    this.camps = [];
    this.boss = null; this.bossActive = false; this.bossDefeated = false;
    this.dmgMul = 1;
    this.shakeCb = null;
    this.onPlayerDamage = null;
    this.onKill = null;
    this.onBossDefeat = null;
    this.spawnCamps();
    this._projGeo = geo.sphere(0.26, 10, 8);
    this._projMat = toon('#ff5fb0', { emissive: '#ff2a8a', ei: 2.0 });
    this._projMat2 = toon('#ffd84d', { emissive: '#ffb300', ei: 1.6 });
  }

  shake(amount, pos) { if (this.shakeCb) this.shakeCb(amount, pos); }

  spawnCamps() {
    for (const c of CAMPS) {
      const camp = { x: c.x, z: c.z, type: c.type, count: c.count, alive: 0, respawn: 0, enemies: [] };
      this.camps.push(camp);
      this._fillCamp(camp);
    }
  }

  _fillCamp(camp) {
    const types = camp.type === 'mix' ? ['grunt', 'grunt', 'flyer', 'brute'] : camp.type === 'brute' ? ['brute', 'grunt'] : camp.type === 'flyer' ? ['flyer', 'flyer', 'flyer'] : ['grunt', 'grunt', 'grunt'];
    const n = Math.min(camp.count, types.length, this.quality && this.quality.liteSky ? 3 : 99);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + Math.random();
      const r = 2 + Math.random() * 4;
      const e = new Enemy(types[i], camp.x + Math.cos(a) * r, camp.z + Math.sin(a) * r, this);
      e.camp = camp; camp.enemies.push(e); this.enemies.push(e);
    }
    camp.alive = camp.enemies.length;
    camp.respawn = 0;
  }

  spawnBoss() {
    if (this.boss && !this.boss.dead) return;
    this.boss = new Enemy('boss', BOSS.x, BOSS.z - 6, this, { hp: BOSS.hp });
    this.boss.arena = true;
    this.boss.state = 'chase';
    this.bossActive = true;
    this.enemies.push(this.boss);
    this.audio.sfx('roar');
  }

  spawnBossMinions(boss) {
    for (let i = 0; i < 2; i++) {
      const a = i * Math.PI + 0.5;
      const e = new Enemy('grunt', BOSS.x + Math.cos(a) * 12, BOSS.z + Math.sin(a) * 12, this);
      e.camp = null; this.enemies.push(e);
    }
    this.fx.ring(BOSS.x, boss.pos.y + 1, BOSS.z, { r0: 1, r1: 16, color: '#ff5fa8', life: 0.6 });
    this.audio.sfx('roar');
  }

  spawnProjectile(x, y, z, vx, vy, vz, dmg, owner) {
    const m = new THREE.Mesh(this._projGeo, owner.isBoss ? this._projMat2 : this._projMat);
    m.position.set(x, y, z); this.scene.add(m);
    this.projectiles.push({ mesh: m, x, y, z, vx, vy, vz, dmg, life: 4, owner });
  }

  hitEnemies(origin, yaw, def, dmg, player) {
    const hits = [];
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.pos.x - origin.x, dz = e.pos.z - origin.z;
      const d = Math.hypot(dx, dz);
      if (d > def.range + e.radius) continue;
      const cy = e.centerY + (e.state === 'launched' ? (e.airY || 0) : 0);
      const oy = origin.y + 0.8;
      if (def.vertical !== undefined) { if (Math.abs(cy - oy) > def.vertical) continue; }
      else if (Math.abs(cy - oy) > 2.6 + e.scale) continue;
      if (def.arc < TAU - 0.01 && d > 0.9) {
        const ang = Math.acos(clamp((dx * fx + dz * fz) / d, -1, 1));
        if (ang > def.arc / 2) continue;
      }
      hits.push({ e, d, dir: Math.atan2(dx, dz) });
    }
    hits.sort((a, b) => a.d - b.d);
    if (!def.aoe && hits.length > (def.maxTargets || 3)) hits.length = def.maxTargets || 3;
    let total = 0;
    for (const h of hits) {
      const e = h.e;
      const dealt = e.takeHit(dmg * (def.mul || 1), {
        dir: h.dir, knock: def.knock || 0, launch: def.launch || 0, heavy: !!def.heavy,
        stagger: def.stagger, interrupt: def.interrupt, moveId: def.moveId, style: def.style, player,
      });
      total += dealt;
      const hy = e.centerY + (e.state === 'launched' ? (e.airY || 0) : 0);
      this.fx.burst(e.pos.x + (h.d ? 0 : 0), hy, e.pos.z, {
        count: def.heavy ? 14 : 8, colors: ['#ffffff', '#9fe8ff', '#ffe08a'], speed: def.heavy ? 8 : 5, up: 0.5, size: 0.34, life: 0.35, radial: 1,
      });
      this.fx.slash(origin.x + fx * (h.d * 0.5), origin.y + 0.95, origin.z + fz * (h.d * 0.5), { color: def.heavy ? '#ffe08a' : '#9fe8ff', yaw, scale: def.heavy ? 1.5 : 1.0, tilt: -0.25 });
      if (this.fx.onText) this.fx.onText(Math.round(dealt), e.pos.x, hy + 0.9, e.pos.z, def.heavy ? '#ffd84d' : '#ffffff', def.heavy);
    }
    return total;
  }

  onHit(e, dmg, o) {
    this.audio.sfx(o.heavy ? 'hitHeavy' : 'hit', { pitch: 0.9 + Math.random() * 0.3 });
  }

  onDeath(e, o) {
    this.audio.sfx(e.isBoss ? 'explode' : 'enemyDie');
    this.fx.burst(e.pos.x, e.centerY, e.pos.z, { count: e.isBoss ? 60 : 22, colors: ['#ff6bb5', '#b48cff', '#ffffff', '#5fe8ff'], speed: e.isBoss ? 16 : 8, up: 0.7, size: e.isBoss ? 0.8 : 0.5, life: 0.8 });
    if (e.isBoss) {
      this.fx.ring(e.pos.x, e.pos.y + 0.3, e.pos.z, { r0: 1, r1: 18, color: '#ffd84d', life: 0.9 });
      this.fx.ring(e.pos.x, e.pos.y + 0.3, e.pos.z, { r0: 0.5, r1: 12, color: '#ff5fa8', life: 0.7 });
      this.bossActive = false; this.bossDefeated = true;
      if (this.onBossDefeat) this.onBossDefeat();
    }
    if (e.camp) { e.camp.alive--; if (e.camp.alive <= 0) e.camp.respawn = 45; }
    if (this.onKill) this.onKill(e);
  }

  update(dt, player, timeScale) {
    const px = player.pos.x, pz = player.pos.z;
    // 营地刷新
    for (const camp of this.camps) {
      if (camp.alive <= 0 && camp.respawn > 0) {
        camp.respawn -= dt;
        if (camp.respawn <= 0) {
          const d = Math.hypot(camp.x - px, camp.z - pz);
          if (d > 70) {
            for (const e of camp.enemies) { this.scene.remove(e.model); }
            camp.enemies.length = 0;
            this.enemies = this.enemies.filter((e) => e.camp !== camp);
            this._fillCamp(camp);
          } else camp.respawn = 5;
        }
      }
    }
    // 敌人更新（远处休眠）
    for (const e of this.enemies) {
      if (e.removed) continue;
      const d = Math.hypot(e.pos.x - px, e.pos.z - pz);
      if (!e.isBoss && d > 95 && e.state === 'idle') {
        if (e.model.visible) { e.model.visible = false; e.model.matrixWorldAutoUpdate = false; }
        continue;
      }
      const show = e.isBoss || e.dead || d < 85;
      e.model.visible = show;
      if (show && e.model.matrixWorldAutoUpdate === false) { e.model.matrixWorldAutoUpdate = true; e.model.matrixWorldNeedsUpdate = true; }
      if (!show) e.model.matrixWorldAutoUpdate = false;
      e.update(dt, player, timeScale, this.world);
    }
    // 清理
    if (this.enemies.some((e) => e.removed)) this.enemies = this.enemies.filter((e) => !e.removed);

    // 投射物
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt * timeScale;
      p.x += p.vx * dt * timeScale; p.y += p.vy * dt * timeScale; p.z += p.vz * dt * timeScale;
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.scale.setScalar(1 + Math.sin(performance.now() * 0.02) * 0.15);
      const dx = p.x - player.pos.x, dy = p.y - (player.pos.y + 0.85), dz = p.z - player.pos.z;
      let hit = false;
      if (dx * dx + dz * dz < 1.1 * 1.1 && Math.abs(dy) < 1.3) {
        if (!player.invulnerable()) { player.takeDamage(p.dmg, p.owner); hit = true; }
        else { player.onDodgeProjectile && player.onDodgeProjectile(); hit = true; }
      }
      if (p.y < heightAt(p.x, p.z) + 0.15) { hit = true; this.fx.burst(p.x, p.y, p.z, { count: 8, colors: ['#ff6bb5', '#ffffff'], speed: 4, up: 0.4, size: 0.35, life: 0.35 }); }
      if (hit || p.life <= 0) {
        this.scene.remove(p.mesh); this.projectiles.splice(i, 1);
      }
    }
  }

  clearAll() {
    for (const e of this.enemies) this.scene.remove(e.model);
    this.enemies.length = 0;
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles.length = 0;
  }
}
