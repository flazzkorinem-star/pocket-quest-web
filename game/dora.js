// 哆啦B梦角色：程序化建模 + 卡通渲染描边 + 程序化动画
import * as THREE from 'three';
import { toon, geo, addOutline, OUTLINE_MAT, OUTLINE_MAT_SOFT } from './toon.js';
import { clamp, damp, lerp, TAU } from './utils.js';

const COL = {
  blue: '#2e93ec', blueDeep: '#1b6cc4', white: '#f8fbff', red: '#ff3f4d',
  gold: '#ffc62e', black: '#161b28', pink: '#ff9ecb', mouth: '#7a1a24',
};

export class Dora {
  constructor() {
    this.root = new THREE.Group();
    this.visual = new THREE.Group();
    this.visual.scale.setScalar(0.88);
    this.root.add(this.visual);
    this.time = 0;
    this.blinkT = 2.5;
    this.blink = 0;
    this.hurtFlash = 0;
    this.pose = { armLx: 0, armLz: -0.28, armRx: 0, armRz: 0.28, legLx: 0, legRx: 0, bodyY: 0, bodyRotX: 0, bodyRotY: 0, bodyRotZ: 0, headX: 0, headY: 0, headZ: 0, squash: 1, mouth: 0, brow: 0 };
    this.target = { ...this.pose };
    this.rollRot = 0; this.spinRot = 0;
    this._build();
  }

  _build() {
    const mk = (color, extra = {}) => toon(color, { unique: true, rim: extra.rim || '#a9dcff', rimStrength: extra.rimStrength ?? 0.42, rimPower: 2.2 });
    const blue = mk(COL.blue);
    const blueDeep = mk(COL.blueDeep, { rimStrength: 0.2 });
    const white = mk(COL.white, { rim: '#dff2ff', rimStrength: 0.3 });
    const red = mk(COL.red, { rim: '#ffc0c4', rimStrength: 0.4 });
    const gold = mk(COL.gold, { rim: '#fff2c0', rimStrength: 0.5 });
    const black = toon(COL.black, { unique: true });
    const mouthDark = toon(COL.mouth, { unique: true });
    const pinkMat = toon(COL.pink, { unique: true });
    this.mats = [blue, blueDeep, white, red, gold];
    this._baseEmissive = this.mats.map((m) => m.emissive.clone());
    this._baseEi = this.mats.map((m) => m.emissiveIntensity);

    const V = this.visual;
    const body = new THREE.Group(); V.add(body); this.body = body;

    // 身体
    const torso = new THREE.Mesh(geo.sphere(0.44, 24, 18), blue);
    torso.position.set(0, 0.72, 0); torso.scale.set(1.0, 1.1, 0.94); torso.castShadow = true;
    addOutline(torso, 1.055); body.add(torso);
    // 白肚皮
    const belly = new THREE.Mesh(geo.sphere(0.38, 22, 16), white);
    belly.position.set(0, 0.70, 0.20); belly.scale.set(0.88, 0.96, 0.55);
    addOutline(belly, 1.04, OUTLINE_MAT_SOFT); body.add(belly);
    // 百宝袋（半圆口袋）
    const pocketBorder = new THREE.Mesh(new THREE.CircleGeometry(0.225, 24, Math.PI, Math.PI), blueDeep);
    pocketBorder.position.set(0, 0.645, 0.428);
    const pocket = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24, Math.PI, Math.PI), white);
    pocket.position.set(0, 0.645, 0.434);
    const pocketLine = new THREE.Mesh(new THREE.RingGeometry(0.195, 0.22, 24, 1, Math.PI, Math.PI), blueDeep);
    pocketLine.position.set(0, 0.645, 0.44);
    body.add(pocketBorder, pocket, pocketLine);
    // 尾巴
    const tail = new THREE.Mesh(geo.sphere(0.09, 12, 9), red); tail.position.set(0, 0.52, -0.43); addOutline(tail, 1.1); body.add(tail);

    // 项圈与铃铛
    const collar = new THREE.Mesh(geo.torus(0.375, 0.062, 10, 28), red);
    collar.rotation.x = Math.PI / 2; collar.position.set(0, 1.0, 0.0); collar.castShadow = true; body.add(collar);
    const bell = new THREE.Mesh(geo.sphere(0.118, 16, 12), gold); bell.position.set(0, 0.895, 0.405); bell.castShadow = true; addOutline(bell, 1.08); body.add(bell);
    const bellSlit = new THREE.Mesh(geo.box(0.14, 0.02, 0.03), black); bellSlit.position.set(0, 0.875, 0.51); body.add(bellSlit);
    const bellDot = new THREE.Mesh(geo.sphere(0.022, 8, 6), black); bellDot.position.set(0, 0.845, 0.505); body.add(bellDot);
    const bellHi = new THREE.Mesh(geo.sphere(0.03, 8, 6), toon('#fff7d0')); bellHi.position.set(-0.04, 0.93, 0.49); body.add(bellHi);

    // 头
    const head = new THREE.Group(); head.position.set(0, 1.3, 0); V.add(head); this.head = head;
    const skull = new THREE.Mesh(geo.sphere(0.56, 28, 20), blue);
    skull.scale.set(1.05, 0.98, 0.96); skull.castShadow = true; addOutline(skull, 1.045); head.add(skull);
    const face = new THREE.Mesh(geo.sphere(0.5, 24, 18), white);
    face.position.set(0, -0.03, 0.3); face.scale.set(0.94, 0.9, 0.55); addOutline(face, 1.03, OUTLINE_MAT_SOFT); head.add(face);

    // 眼睛
    this.eyes = [];
    for (const side of [-1, 1]) {
      const eg = new THREE.Group(); eg.position.set(side * 0.118, 0.145, 0.515);
      const whiteEye = new THREE.Mesh(geo.sphere(0.112, 16, 12), white);
      whiteEye.scale.set(0.95, 1.34, 0.52);
      const pupil = new THREE.Mesh(geo.sphere(0.052, 12, 10), black);
      pupil.position.set(-side * 0.012, -0.005, 0.052); pupil.scale.set(1, 1.3, 0.55);
      const hi = new THREE.Mesh(geo.sphere(0.02, 8, 6), toon('#ffffff'));
      hi.position.set(-side * 0.012 - 0.018, 0.035, 0.072);
      eg.add(whiteEye, pupil, hi);
      // 眼睛描边
      const ring = new THREE.Mesh(geo.torus(0.112, 0.016, 6, 20), black);
      ring.position.z = 0.0; ring.scale.set(1.0, 1.36, 1.0);
      eg.add(ring);
      head.add(eg); this.eyes.push(eg);
    }
    // 眉毛（战斗时显示）
    this.brows = new THREE.Group();
    for (const side of [-1, 1]) {
      const b = new THREE.Mesh(geo.box(0.16, 0.035, 0.03), black);
      b.position.set(side * 0.125, 0.30, 0.50); b.rotation.z = -side * 0.45; b.rotation.y = -side * 0.25;
      this.brows.add(b);
    }
    this.brows.visible = false; head.add(this.brows);

    // 鼻子
    const nose = new THREE.Mesh(geo.sphere(0.092, 16, 12), red);
    nose.position.set(0, 0.02, 0.60); nose.scale.set(1, 0.95, 0.82); nose.castShadow = true; addOutline(nose, 1.1); head.add(nose);
    const noseHi = new THREE.Mesh(geo.sphere(0.026, 8, 6), toon('#fff0f0')); noseHi.position.set(-0.028, 0.055, 0.665); head.add(noseHi);

    // 胡须
    const whiskerMat = black;
    for (const side of [-1, 1]) for (let i = -1; i <= 1; i++) {
      const w = new THREE.Mesh(geo.box(0.36, 0.024, 0.024), whiskerMat);
      w.position.set(side * 0.47, -0.03 + i * 0.115, 0.455);
      w.rotation.z = side * i * 0.24;
      w.rotation.y = -side * 0.42;
      head.add(w);
    }
    // 嘴：微笑 / 张嘴
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.017, 6, 18, Math.PI), black);
    smile.position.set(0, -0.13, 0.565); smile.rotation.z = Math.PI; head.add(smile); this.smile = smile;
    const mouthOpen = new THREE.Group();
    const mo = new THREE.Mesh(new THREE.CircleGeometry(0.115, 18, Math.PI, Math.PI), mouthDark); mo.position.set(0, -0.145, 0.57);
    const tongue = new THREE.Mesh(new THREE.CircleGeometry(0.06, 12, Math.PI, Math.PI), pinkMat); tongue.position.set(0, -0.225, 0.575);
    mouthOpen.add(mo, tongue); mouthOpen.visible = false; head.add(mouthOpen); this.mouthOpen = mouthOpen;

    // 竹蜻蜓
    const copter = new THREE.Group(); copter.position.set(0, 0.545, 0);
    const stick = new THREE.Mesh(geo.cyl(0.028, 0.034, 0.24, 8), gold); stick.position.y = 0.12;
    const hub = new THREE.Mesh(geo.sphere(0.06, 10, 8), gold); hub.position.y = 0.25;
    this.blades = new THREE.Group(); this.blades.position.y = 0.27;
    for (const a of [0, Math.PI / 2]) {
      const blade = new THREE.Mesh(geo.box(0.66, 0.022, 0.1), toon('#ffd84d', { emissive: '#ffb300', ei: 0.25 }));
      blade.rotation.y = a; blade.castShadow = true; this.blades.add(blade);
    }
    copter.add(stick, hub, this.blades);
    copter.visible = false; head.add(copter); this.copter = copter;

    // 手臂
    this.armL = new THREE.Group(); this.armL.position.set(-0.43, 0.96, 0);
    this.armR = new THREE.Group(); this.armR.position.set(0.43, 0.96, 0);
    for (const [arm, side] of [[this.armL, -1], [this.armR, 1]]) {
      const upper = new THREE.Mesh(geo.capsule(0.105, 0.2, 10), blue); upper.position.y = -0.16; upper.castShadow = true; addOutline(upper, 1.07); arm.add(upper);
      const hand = new THREE.Mesh(geo.sphere(0.15, 16, 12), white); hand.position.y = -0.4; hand.castShadow = true; addOutline(hand, 1.06, OUTLINE_MAT_SOFT); arm.add(hand);
      arm.userData.hand = hand;
      body.add(arm);
    }
    // 空气炮（射击时显示）
    this.cannon = new THREE.Group();
    const cbody = new THREE.Mesh(geo.cyl(0.15, 0.11, 0.34, 12), toon('#f2f6fb')); cbody.rotation.x = Math.PI / 2;
    const cmouth = new THREE.Mesh(geo.torus(0.15, 0.035, 8, 18), toon('#5fe8ff', { emissive: '#2ad0ff', ei: 0.9 })); cmouth.position.z = 0.17;
    const cgrip = new THREE.Mesh(geo.box(0.09, 0.16, 0.1), toon('#3b4a6a')); cgrip.position.set(0, -0.14, -0.05);
    this.cannon.add(cbody, cmouth, cgrip);
    this.cannon.position.set(0, -0.42, 0.16); this.cannon.visible = false;
    this.armR.add(this.cannon);

    // 腿
    this.legL = new THREE.Group(); this.legL.position.set(-0.175, 0.38, 0);
    this.legR = new THREE.Group(); this.legR.position.set(0.175, 0.38, 0);
    for (const [leg, side] of [[this.legL, -1], [this.legR, 1]]) {
      const thigh = new THREE.Mesh(geo.cyl(0.105, 0.115, 0.22, 10), blue); thigh.position.y = -0.1; thigh.castShadow = true; addOutline(thigh, 1.08); leg.add(thigh);
      const foot = new THREE.Mesh(geo.sphere(0.165, 16, 12), white); foot.position.set(0, -0.265, 0.07); foot.scale.set(1.0, 0.62, 1.36); foot.castShadow = true; addOutline(foot, 1.06, OUTLINE_MAT_SOFT); leg.add(foot);
      body.add(leg);
    }
  }

  setCopter(on) { this.copter.visible = on; }

  flash(color = '#ff6b6b', amount = 0.9) {
    this.hurtFlash = 0.16;
    for (let i = 0; i < this.mats.length; i++) {
      this.mats[i].emissive.set(color); this.mats[i].emissiveIntensity = amount;
    }
  }

  getHandWorld(out) {
    return this.armR.userData.hand.getWorldPosition(out);
  }

  // s: { mode, speed, t, attack, vy, combat, copter, grounded }
  animate(dt, s) {
    this.time += dt;
    const T = this.target;
    T.armLx = 0; T.armLz = -0.28; T.armRx = 0; T.armRz = 0.28; T.legLx = 0; T.legRx = 0;
    T.bodyY = 0; T.bodyRotX = 0; T.bodyRotY = 0; T.bodyRotZ = 0; T.headX = 0; T.headY = 0; T.headZ = 0;
    T.squash = 1; T.mouth = 0; T.brow = 0;
    let bob = 0;
    let rollTarget = 0, spinTarget = 0;
    let directRoll = null;

    switch (s.mode) {
      case 'idle': {
        bob = Math.sin(this.time * 2.2) * 0.022;
        T.armLz = -0.34 + Math.sin(this.time * 2.2) * 0.04; T.armRz = 0.34 - Math.sin(this.time * 2.2) * 0.04;
        T.headZ = Math.sin(this.time * 1.1) * 0.05; T.headX = Math.sin(this.time * 1.7) * 0.02;
        break;
      }
      case 'run': {
        const k = clamp(s.speed / 8.2, 0, 1.2);
        const ph = this.time * 13.5;
        T.legLx = Math.sin(ph) * 0.95 * k; T.legRx = -Math.sin(ph) * 0.95 * k;
        T.armLx = -Math.sin(ph) * 0.95 * k; T.armRx = Math.sin(ph) * 0.95 * k;
        T.armLz = -0.18; T.armRz = 0.18;
        T.bodyRotX = 0.18 * k; T.bodyRotZ = Math.sin(ph) * 0.05 * k;
        bob = Math.abs(Math.sin(ph)) * 0.075 * k;
        T.headX = -0.1; T.headZ = -Math.sin(ph) * 0.04;
        T.squash = 1 + Math.sin(ph * 2) * 0.02;
        break;
      }
      case 'air': {
        T.legLx = -0.55; T.legRx = 0.3; T.armLz = -1.05; T.armRz = 1.05; T.armLx = -0.3; T.armRx = -0.3;
        T.bodyRotX = clamp(-s.vy * 0.022, -0.3, 0.3); T.headX = -0.12;
        if (s.copter) { T.armLz = -0.5; T.armRz = 0.5; T.legLx = -0.15; T.legRx = 0.15; T.bodyRotX = 0.15; }
        break;
      }
      case 'hover': {
        T.bodyRotX = 0.32; T.armLz = -1.2; T.armRz = 1.2; T.armLx = -0.2; T.armRx = -0.2;
        T.legLx = -0.25 + Math.sin(this.time * 6) * 0.08; T.legRx = 0.25 - Math.sin(this.time * 6) * 0.08;
        T.headX = -0.22; bob = Math.sin(this.time * 5) * 0.05;
        break;
      }
      case 'dodge': {
        T.legLx = -1.2; T.legRx = -1.2; T.armLx = -0.9; T.armRx = -0.9; T.armLz = -0.5; T.armRz = 0.5;
        T.headX = 0.35; T.squash = 0.92;
        directRoll = -s.t * TAU * 1.08;
        break;
      }
      case 'attack': this._attack(s, T); break;
      case 'hurt': {
        T.bodyRotX = -0.45; T.armLz = -1.1; T.armRz = 1.1; T.headX = 0.25; T.squash = 0.9;
        break;
      }
      case 'dead': {
        T.bodyRotX = -1.35; T.armLz = -1.3; T.armRz = 1.3; T.legLx = -0.4; T.legRx = -0.4; T.squash = 0.95;
        break;
      }
      case 'shoot': {
        const pc = this._curve(s.t);
        T.armRx = -1.45; T.armRz = 0.02; T.armLx = 0.35; T.bodyRotX = 0.08 - 0.22 * pc; T.headX = -0.05;
        T.mouth = 1; T.brow = 1; T.legLx = -0.2; T.legRx = 0.25;
        break;
      }
      case 'shrink': {
        T.armRx = -1.55; T.armRz = 0.1; T.bodyRotY = Math.sin(s.t * Math.PI) * 0.7; T.bodyRotX = 0.05;
        T.headX = -0.05; T.brow = 1; T.armLx = 0.3;
        break;
      }
      case 'skill': {
        const pc = this._curve(s.t);
        T.armLz = -1.5; T.armRz = 1.5; T.armLx = -0.4; T.armRx = -0.4; T.bodyRotX = -0.15; T.headX = -0.25; T.squash = 1 + 0.06 * pc;
        break;
      }
      case 'victory': {
        bob = Math.abs(Math.sin(this.time * 6)) * 0.12;
        T.armLz = -2.5; T.armRz = 2.5; T.armLx = -0.4; T.armRx = -0.4; T.headX = -0.15; T.mouth = 1;
        break;
      }
      default: break;
    }

    // 表情
    if (s.combat && s.mode !== 'shoot') T.brow = 1;
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blink = 0.13; this.blinkT = 2.2 + Math.random() * 3.2; }
    if (this.blink > 0) this.blink -= dt;
    const blinkK = this.blink > 0 ? 0.12 : 1;
    for (const e of this.eyes) e.scale.y = lerp(e.scale.y, blinkK, Math.min(1, dt * 26));
    this.brows.visible = this.pose.brow > 0.5;
    this.mouthOpen.visible = this.pose.mouth > 0.5;
    this.smile.visible = !this.mouthOpen.visible;

    // 阻尼过渡
    const lam = 22;
    const P = this.pose;
    for (const k in P) P[k] = damp(P[k], T[k], k === 'mouth' || k === 'brow' ? 30 : lam, dt);
    if (directRoll !== null) { this.rollRot = directRoll; }
    else this.rollRot = damp(this.rollRot, 0, 18, dt);
    this.spinRot = damp(this.spinRot, spinTarget, 22, dt);

    // 应用到骨架
    this.armL.rotation.x = P.armLx; this.armL.rotation.z = P.armLz;
    this.armR.rotation.x = P.armRx; this.armR.rotation.z = P.armRz;
    this.legL.rotation.x = P.legLx; this.legR.rotation.x = P.legRx;
    this.head.rotation.x = P.headX; this.head.rotation.y = P.headY; this.head.rotation.z = P.headZ;
    this.visual.rotation.x = P.bodyRotX + this.rollRot;
    this.visual.rotation.y = P.bodyRotY + this.spinRot;
    this.visual.rotation.z = P.bodyRotZ;
    this.visual.position.y = P.bodyY + bob;
    const sq = P.squash;
    const sxz = 0.88 / Math.sqrt(sq);
    this.visual.scale.set(sxz, 0.88 * sq, sxz);

    // 竹蜻蜓
    this.copter.visible = !!s.copter;
    if (s.copter) this.blades.rotation.y += dt * (s.mode === 'hover' || s.mode === 'air' ? 42 : 6);

    // 受击闪红恢复
    if (this.hurtFlash > 0) {
      this.hurtFlash -= dt;
      if (this.hurtFlash <= 0) for (let i = 0; i < this.mats.length; i++) { this.mats[i].emissive.copy(this._baseEmissive[i]); this.mats[i].emissiveIntensity = this._baseEi[i]; }
    }
    this.cannon.visible = s.mode === 'shoot' && s.t < 0.75;
  }

  _curve(t) {
    if (t < 0.28) return t / 0.28;
    if (t < 0.55) return 1;
    return Math.max(0, 1 - (t - 0.55) / 0.45);
  }

  _attack(s, T) {
    const pc = this._curve(s.t);
    T.mouth = 1; T.brow = 1;
    switch (s.attack) {
      case 'jab1':
        T.armRx = -1.62 * pc; T.armRz = 0.08; T.armLx = 0.45 * pc; T.armLz = -0.35;
        T.bodyRotY = -0.38 + 0.8 * pc; T.bodyRotX = 0.14; T.legLx = 0.35; T.legRx = -0.4 * pc;
        break;
      case 'jab2':
        T.armLx = -1.62 * pc; T.armLz = -0.08; T.armRx = 0.45 * pc; T.armRz = 0.35;
        T.bodyRotY = 0.38 - 0.8 * pc; T.bodyRotX = 0.14; T.legRx = 0.35; T.legLx = -0.4 * pc;
        break;
      case 'kick3':
        T.legRx = -1.35 * pc; T.legLx = 0.25; T.armLz = -1.25; T.armRz = 1.25; T.bodyRotX = 0.06;
        T.spin = 1; T.bodyY = 0.06 * pc;
        break;
      case 'upper':
        if (s.t < 0.22) { T.bodyY = -0.12; T.squash = 0.84; T.armRx = 0.5; T.armLx = 0.5; }
        else { const q = clamp((s.t - 0.22) / 0.4, 0, 1); T.armRx = -2.75 * q; T.armLx = 0.4; T.armRz = 0.15; T.bodyRotX = -0.22 * q; T.bodyY = 0.18 * q; T.legLx = -0.4; T.legRx = 0.3; }
        break;
      case 'air1':
        T.armRx = -1.55 * pc; T.armLx = 0.5 * pc; T.bodyRotX = -0.25; T.legLx = -0.5; T.legRx = 0.35; T.bodyRotY = 0.35 * pc;
        break;
      case 'air2':
        T.armLx = -1.55 * pc; T.armRx = 0.5 * pc; T.bodyRotX = -0.2; T.legRx = -0.45; T.legLx = 0.3; T.bodyRotY = -0.35 * pc;
        break;
      case 'air3':
        T.armRx = -2.7 * pc; T.armLx = -2.7 * pc; T.armRz = 0.15; T.armLz = -0.15; T.bodyRotX = 0.45 * pc; T.legLx = -0.3; T.legRx = -0.3;
        break;
      case 'slam':
        if (s.t < 0.3) { T.armRx = -2.7; T.armLx = -2.7; T.bodyRotX = -0.2; T.legLx = -0.5; T.legRx = -0.5; T.bodyY = 0.1; }
        else { const q = clamp((s.t - 0.3) / 0.3, 0, 1); T.armRx = lerp(-2.7, 0.7, q); T.armLx = lerp(-2.7, 0.7, q); T.bodyRotX = 0.55 * q; T.legLx = 0.2; T.legRx = 0.2; T.bodyY = -0.15 * q; T.squash = 1 - 0.14 * q; }
        break;
      case 'dashPunch':
        T.armRx = -1.65; T.armRz = 0.05; T.armLx = 0.7; T.bodyRotX = 0.4; T.bodyRotY = -0.25; T.legLx = -0.7; T.legRx = 0.6; T.bodyY = 0.04;
        break;
      default: break;
    }
  }
}
