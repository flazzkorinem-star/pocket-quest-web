// 原创主角「波可 Poko」：口袋精灵机器人 — 程序化建模 + 顶点色合批 + 卡通描边 + 程序化动画
import * as THREE from '../three/three.module.js';
import { toon, basic, geo, addOutline, OUTLINE_MAT, OUTLINE_MAT_SOFT, mergeVC, vcToon } from './toon.js';
import { clamp, damp, lerp, TAU } from './utils.js';

const COL = {
  coral: '#ff8452', coralDeep: '#e5603a', cream: '#fff0d8', teal: '#2fc4b2', tealDeep: '#1b8c86',
  navy: '#16223d', led: '#86f7ff', gold: '#ffc83d', leaf: '#a8f5d2', pink: '#ff9fc4',
};

export class Hero {
  constructor(lite = false) {
    this.lite = lite;
    this.root = new THREE.Group();
    this.visual = new THREE.Group();
    this.visual.scale.setScalar(0.88);
    this.root.add(this.visual);
    this.time = 0;
    this.blinkT = 2.5; this.blink = 0; this.hurtFlash = 0;
    this.pose = { armLx: 0, armLz: -0.28, armRx: 0, armRz: 0.28, legLx: 0, legRx: 0, bodyY: 0, bodyRotX: 0, bodyRotY: 0, bodyRotZ: 0, headX: 0, headY: 0, headZ: 0, squash: 1, mouth: 0, brow: 0 };
    this.target = { ...this.pose };
    this.rollRot = 0; this.spinRot = 0;
    // 整个角色共用一个顶点色卡通材质（受击闪红只改这一份）
    this.mat = vcToon({ color: 0xffe6cc, power: 2.2, strength: 0.36 });
    this.skinMat = vcToon({ color: 0xffe6cc, power: 2.2, strength: 0.36 });
    this.skinUnlit = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.skinOutline = new THREE.MeshBasicMaterial({ color: 0x0a1c38, side: THREE.BackSide });
    this._build();
  }

  _build() {
    const coral = toon(COL.coral), coralDeep = toon(COL.coralDeep), cream = toon(COL.cream);
    const teal = toon(COL.teal), tealDeep = toon(COL.tealDeep), navy = toon(COL.navy), gold = toon(COL.gold);
    const ledMat = basic(COL.led), glowGold = basic('#ffe27a'), pinkLed = basic(COL.pink);
    const V = this.visual;

    // ---------- 身体 ----------
    const body = new THREE.Group(); V.add(body); this.body = body;
    const torso = new THREE.Mesh(geo.sphere(0.42, 20, 14), coral);
    torso.position.set(0, 0.72, 0); torso.scale.set(1.0, 1.12, 0.95); torso.castShadow = true; addOutline(torso, 1.055); body.add(torso);
    const belly = new THREE.Mesh(geo.sphere(0.3, 18, 12), cream);
    belly.position.set(0, 0.66, 0.235); belly.scale.set(0.86, 0.9, 0.45); body.add(belly);
    // 斜挎带
    const sash = new THREE.Mesh(geo.torus(0.43, 0.04, 6, 28), teal);
    sash.rotation.set(Math.PI / 2, 0.62, 0); sash.position.set(0, 0.76, 0); sash.scale.set(1, 1.04, 1); body.add(sash);
    // 万象包（腰侧挎包）
    const bag = new THREE.Mesh(geo.box(0.3, 0.24, 0.15), tealDeep); bag.position.set(0.33, 0.46, 0.2); bag.rotation.y = 0.55; bag.castShadow = true; addOutline(bag, 1.08); body.add(bag);
    const flap = new THREE.Mesh(geo.box(0.31, 0.1, 0.16), gold); flap.position.set(0.335, 0.55, 0.205); flap.rotation.y = 0.55; body.add(flap);
    const clasp = new THREE.Mesh(geo.ico(0.045, 0), ledMat); clasp.position.set(0.39, 0.53, 0.29); body.add(clasp);
    // 背部小推进器（挂风翼）
    const pack = new THREE.Mesh(geo.box(0.34, 0.3, 0.16), tealDeep); pack.position.set(0, 0.8, -0.4); pack.castShadow = true; addOutline(pack, 1.07); body.add(pack);
    const packLight = new THREE.Mesh(geo.sphere(0.05, 8, 6), glowGold); packLight.position.set(0, 0.8, -0.49); body.add(packLight);

    // ---------- 头 ----------
    const head = new THREE.Group(); head.position.set(0, 1.28, 0); V.add(head); this.head = head;
    const skull = new THREE.Mesh(geo.sphere(0.5, 22, 16), coral);
    skull.scale.set(1.08, 0.94, 0.98); skull.castShadow = true; addOutline(skull, 1.045); head.add(skull);
    const visor = new THREE.Mesh(geo.sphere(0.4, 20, 14), navy);
    visor.position.set(0, -0.03, 0.29); visor.scale.set(1.05, 0.7, 0.52); addOutline(visor, 1.03, OUTLINE_MAT_SOFT); head.add(visor);
    // 天线耳
    for (const s of [-1, 1]) {
      const ant = new THREE.Mesh(geo.cyl(0.04, 0.055, 0.28, 8), cream);
      ant.position.set(s * 0.3, 0.44, -0.02); ant.rotation.z = -s * 0.38; head.add(ant);
      const tip = new THREE.Mesh(geo.sphere(0.08, 10, 8), glowGold);
      tip.position.set(s * 0.36, 0.58, -0.02); head.add(tip);
      const cheek = new THREE.Mesh(geo.sphere(0.06, 8, 6), pinkLed);
      cheek.position.set(s * 0.27, -0.11, 0.47); cheek.scale.set(1, 0.6, 0.3); head.add(cheek);
    }
    // LED 眼睛（单独网格，用于眨眼 / 表情）
    this.eyes = [];
    for (const s of [-1, 1]) {
      const eg = new THREE.Group(); eg.position.set(s * 0.14, 0.03, 0.495);
      const e = new THREE.Mesh(geo.sphere(0.075, 10, 8), ledMat); e.scale.set(0.82, 1.3, 0.32);
      eg.add(e); eg.userData.noMerge = true; head.add(eg); this.eyes.push(eg);
    }
    // 战斗表情：斜向 LED 眉
    this.brows = new THREE.Group(); this.brows.userData.noMerge = true;
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(geo.box(0.13, 0.026, 0.02), ledMat);
      b.position.set(s * 0.14, 0.16, 0.5); b.rotation.z = -s * 0.42; this.brows.add(b);
    }
    this.brows.visible = false; head.add(this.brows);
    // LED 嘴
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.016, 5, 14, Math.PI), ledMat);
    smile.position.set(0, -0.13, 0.505); smile.rotation.z = Math.PI; smile.userData.noMerge = true; head.add(smile); this.smile = smile;
    const mouthOpen = new THREE.Mesh(new THREE.CircleGeometry(0.065, 14, Math.PI, Math.PI), ledMat);
    mouthOpen.position.set(0, -0.135, 0.51); mouthOpen.userData.noMerge = true; mouthOpen.visible = false; head.add(mouthOpen); this.mouthOpen = mouthOpen;

    // ---------- 风翼（飞行道具，挂在背包上） ----------
    const wings = new THREE.Group(); wings.position.set(0, 0.86, -0.46); wings.userData.noMerge = true;
    const wingMat = toon(COL.leaf, { emissive: '#4fe0b0', ei: 0.55 });
    this.wingL = new THREE.Group(); this.wingR = new THREE.Group();
    for (const [w, s] of [[this.wingL, -1], [this.wingR, 1]]) {
      const leaf = new THREE.Mesh(geo.sphere(1, 10, 8), wingMat); leaf.scale.set(0.34, 0.12, 0.05); leaf.position.set(s * 0.3, 0.06, 0); leaf.rotation.z = s * 0.35;
      const leaf2 = new THREE.Mesh(geo.sphere(1, 10, 8), wingMat); leaf2.scale.set(0.24, 0.09, 0.04); leaf2.position.set(s * 0.24, -0.12, 0); leaf2.rotation.z = -s * 0.2;
      w.add(leaf, leaf2); wings.add(w);
    }
    wings.visible = false; body.add(wings); this.wings = wings;

    // ---------- 手臂 ----------
    this.armL = new THREE.Group(); this.armL.position.set(-0.42, 0.95, 0);
    this.armR = new THREE.Group(); this.armR.position.set(0.42, 0.95, 0);
    for (const arm of [this.armL, this.armR]) {
      const upper = new THREE.Mesh(geo.capsule(0.095, 0.2, 8), coral); upper.position.y = -0.16; upper.castShadow = true; if (!this.lite) addOutline(upper, 1.08); arm.add(upper);
      const cuff = new THREE.Mesh(geo.torus(0.1, 0.03, 6, 14), teal); cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.3; arm.add(cuff);
      const hand = new THREE.Mesh(geo.sphere(0.14, 12, 10), cream); hand.position.y = -0.4; hand.scale.set(1, 0.92, 1.05); hand.castShadow = true; if (!this.lite) addOutline(hand, 1.07, OUTLINE_MAT_SOFT); arm.add(hand);
      arm.userData.hand = hand; arm.userData.noMerge = true;
      body.add(arm);
    }
    // 气浪手套（射击时显示）
    this.cannon = new THREE.Group();
    const gl = new THREE.Mesh(geo.sphere(0.19, 12, 10), toon('#f2f6fb')); gl.scale.set(1, 0.9, 1.2);
    const glRing = new THREE.Mesh(geo.torus(0.15, 0.04, 6, 16), toon('#5fe8ff', { emissive: '#2ad0ff', ei: 0.9 })); glRing.position.z = 0.18;
    this.cannon.add(gl, glRing); this.cannon.position.set(0, -0.42, 0.08); this.cannon.visible = false; this.cannon.userData.noMerge = true;
    this.armR.add(this.cannon);

    // ---------- 腿 ----------
    this.legL = new THREE.Group(); this.legL.position.set(-0.17, 0.38, 0);
    this.legR = new THREE.Group(); this.legR.position.set(0.17, 0.38, 0);
    for (const leg of [this.legL, this.legR]) {
      const thigh = new THREE.Mesh(geo.cyl(0.1, 0.11, 0.2, 8), coralDeep); thigh.position.y = -0.09; thigh.castShadow = true; if (!this.lite) addOutline(thigh, 1.09); leg.add(thigh);
      const boot = new THREE.Mesh(geo.sphere(0.16, 12, 10), teal); boot.position.set(0, -0.25, 0.06); boot.scale.set(1.0, 0.66, 1.38); boot.castShadow = true; if (!this.lite) addOutline(boot, 1.07); leg.add(boot);
      const sole = new THREE.Mesh(geo.box(0.22, 0.04, 0.36), tealDeep); sole.position.set(0, -0.34, 0.07); leg.add(sole);
      leg.userData.noMerge = true;
      body.add(leg);
    }

    if (this.lite) {
      // 低配：LED 眼睛与微笑并入头部批次（不再眨眼 / 换嘴型），省 3 个 draw call
      for (const e of this.eyes) e.userData.noMerge = false;
      this.smile.userData.noMerge = false;
    }
    // ---------- 合批：每个动画部件只剩 1 个卡通网格 + 1 个描边网格 ----------
    const opts = { toonMat: this.mat, unlitThreshold: 9 };
    for (const part of [body, head, this.armL, this.armR, this.legL, this.legR]) {
      const keep = [];
      // 暂时解除子部件的 noMerge，只合并当前部件自己的直接网格
      for (const ch of part.children) if (ch.userData.noMerge) keep.push(ch);
      const tmp = new THREE.Group();
      for (const ch of [...part.children]) if ((ch.isMesh || (this.lite && part === head && this.eyes.includes(ch))) && !ch.userData.noMerge) { part.remove(ch); tmp.add(ch); }
      tmp.position.set(0, 0, 0); tmp.userData.heroTmp = true;
      part.add(tmp);
      mergeVC(tmp, this.lite && part === head ? { toonMat: this.mat, unlitMat: this._liteUnlit || (this._liteUnlit = new THREE.MeshBasicMaterial({ vertexColors: true })), unlitThreshold: 9 } : opts);
      for (const m of tmp.children) m.userData.heroMerged = true;
    }
    // 小部件合批：眉毛组、气浪手套、风翼
    const unlit = new THREE.MeshBasicMaterial({ vertexColors: true });
    for (const grp of [this.brows, this.cannon]) { grp.userData.noMerge = false; mergeVC(grp, { toonMat: this.mat, unlitMat: unlit, unlitThreshold: 0.5 }); grp.userData.noMerge = true; }
    for (const w of [this.wingL, this.wingR]) mergeVC(w, { toonMat: this.mat, unlitMat: unlit, unlitThreshold: 9 });
    // 刚性蒙皮：6 个动画部件合成 SkinnedMesh（卡通 / 自发光 / 描边各 1 个 draw call，原先 10 个）
    try { this._buildSkinned([body, head, this.armL, this.armR, this.legL, this.legR]); } catch (e) { console.warn('hero skinning failed', e); }
  }

  _buildSkinned(parts) {
    this.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.root.matrixWorld).invert();
    const B = () => ({ pos: [], nor: [], col: [], si: [], sw: [] });
    const buckets = { toon: B(), unlit: B(), ol: B() };
    const v = new THREE.Vector3(), m4 = new THREE.Matrix4(), nm = new THREE.Matrix3();
    const toRemove = [];
    parts.forEach((part, bi) => {
      const tmp = part.children.find((c) => c.userData.heroTmp);
      if (!tmp) return;
      for (const m of tmp.children) {
        if (!m.isMesh) continue;
        const kind = m.userData.isOutline ? 'ol' : (m.material === this.mat ? 'toon' : 'unlit');
        const b = buckets[kind];
        const g = m.geometry; const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color;
        m4.multiplyMatrices(inv, m.matrixWorld); nm.getNormalMatrix(m4);
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i).applyMatrix4(m4); b.pos.push(v.x, v.y, v.z);
          if (N) { v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); b.nor.push(v.x, v.y, v.z); } else b.nor.push(0, 1, 0);
          if (C) b.col.push(C.getX(i), C.getY(i), C.getZ(i)); else b.col.push(1, 1, 1);
          b.si.push(bi, 0, 0, 0); b.sw.push(1, 0, 0, 0);
        }
        toRemove.push(m);
      }
    });
    if (!buckets.toon.pos.length) return;
    for (const m of toRemove) m.parent.remove(m);
    const skeleton = new THREE.Skeleton(parts);
    const mats = { toon: this.skinMat, unlit: this.skinUnlit, ol: this.skinOutline };
    this.skinned = [];
    for (const kind of ['toon', 'unlit', 'ol']) {
      const b = buckets[kind];
      if (!b.pos.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      if (kind !== 'ol') g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(b.si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(b.sw, 4));
      const sm = new THREE.SkinnedMesh(g, mats[kind]);
      sm.frustumCulled = false;
      sm.castShadow = kind === 'toon';
      if (kind === 'ol') sm.userData.isOutline = true;
      this.root.add(sm);
      sm.updateMatrixWorld(true);
      sm.bind(skeleton);
      this.skinned.push(sm);
    }
  }

  setCopter(on) { this.wings.visible = on; }

  flash(color = '#ff6b6b', amount = 0.9) {
    this.hurtFlash = 0.16;
    for (const m of [this.mat, this.skinMat]) { m.emissive.set(color); m.emissiveIntensity = amount; }
  }

  getHandWorld(out) { return this.armR.userData.hand ? this.armR.getWorldPosition(out) : out; }

  // s: { mode, speed, t, attack, vy, combat, copter, grounded }
  animate(dt, s) {
    this.time += dt;
    const T = this.target;
    T.armLx = 0; T.armLz = -0.28; T.armRx = 0; T.armRz = 0.28; T.legLx = 0; T.legRx = 0;
    T.bodyY = 0; T.bodyRotX = 0; T.bodyRotY = 0; T.bodyRotZ = 0; T.headX = 0; T.headY = 0; T.headZ = 0;
    T.squash = 1; T.mouth = 0; T.brow = 0;
    let bob = 0;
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
      case 'hurt': { T.bodyRotX = -0.45; T.armLz = -1.1; T.armRz = 1.1; T.headX = 0.25; T.squash = 0.9; break; }
      case 'dead': { T.bodyRotX = -1.35; T.armLz = -1.3; T.armRz = 1.3; T.legLx = -0.4; T.legRx = -0.4; T.squash = 0.95; break; }
      case 'shoot': {
        const pc = this._curve(s.t);
        T.armRx = -1.45; T.armRz = 0.02; T.armLx = 0.35; T.bodyRotX = 0.08 - 0.22 * pc; T.headX = -0.05;
        T.mouth = 1; T.brow = 1; T.legLx = -0.2; T.legRx = 0.25;
        break;
      }
      case 'shrink': { T.armRx = -1.55; T.armRz = 0.1; T.bodyRotY = Math.sin(s.t * Math.PI) * 0.7; T.bodyRotX = 0.05; T.headX = -0.05; T.brow = 1; T.armLx = 0.3; break; }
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
    if (!this.lite) {
      for (const e of this.eyes) e.scale.y = lerp(e.scale.y, blinkK, Math.min(1, dt * 26));
      this.brows.visible = this.pose.brow > 0.5;
      this.mouthOpen.visible = this.pose.mouth > 0.5;
      this.smile.visible = !this.mouthOpen.visible;
    } else { this.brows.visible = false; this.mouthOpen.visible = false; }

    const P = this.pose;
    for (const k in P) P[k] = damp(P[k], T[k], k === 'mouth' || k === 'brow' ? 30 : 22, dt);
    this.rollRot = directRoll !== null ? directRoll : damp(this.rollRot, 0, 18, dt);

    this.armL.rotation.x = P.armLx; this.armL.rotation.z = P.armLz;
    this.armR.rotation.x = P.armRx; this.armR.rotation.z = P.armRz;
    this.legL.rotation.x = P.legLx; this.legR.rotation.x = P.legRx;
    this.head.rotation.x = P.headX; this.head.rotation.y = P.headY; this.head.rotation.z = P.headZ;
    this.visual.rotation.x = P.bodyRotX + this.rollRot;
    this.visual.rotation.y = P.bodyRotY;
    this.visual.rotation.z = P.bodyRotZ;
    this.visual.position.y = P.bodyY + bob;
    const sq = P.squash, sxz = 0.88 / Math.sqrt(sq);
    this.visual.scale.set(sxz, 0.88 * sq, sxz);

    // 风翼
    this.wings.visible = !!s.copter;
    if (s.copter) {
      const flap = s.mode === 'hover' || s.mode === 'air' ? Math.sin(this.time * 26) * 0.55 : Math.sin(this.time * 4) * 0.15;
      this.wingL.rotation.y = 0.35 + flap; this.wingR.rotation.y = -0.35 - flap;
    }

    if (this.hurtFlash > 0) {
      this.hurtFlash -= dt;
      if (this.hurtFlash <= 0) for (const m of [this.mat, this.skinMat]) { m.emissive.setRGB(0, 0, 0); m.emissiveIntensity = 1; }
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
      case 'jab1': T.armRx = -1.62 * pc; T.armRz = 0.08; T.armLx = 0.45 * pc; T.armLz = -0.35; T.bodyRotY = -0.38 + 0.8 * pc; T.bodyRotX = 0.14; T.legLx = 0.35; T.legRx = -0.4 * pc; break;
      case 'jab2': T.armLx = -1.62 * pc; T.armLz = -0.08; T.armRx = 0.45 * pc; T.armRz = 0.35; T.bodyRotY = 0.38 - 0.8 * pc; T.bodyRotX = 0.14; T.legRx = 0.35; T.legLx = -0.4 * pc; break;
      case 'kick3': T.legRx = -1.35 * pc; T.legLx = 0.25; T.armLz = -1.25; T.armRz = 1.25; T.bodyRotX = 0.06; T.bodyY = 0.06 * pc; break;
      case 'upper':
        if (s.t < 0.22) { T.bodyY = -0.12; T.squash = 0.84; T.armRx = 0.5; T.armLx = 0.5; }
        else { const q = clamp((s.t - 0.22) / 0.4, 0, 1); T.armRx = -2.75 * q; T.armLx = 0.4; T.armRz = 0.15; T.bodyRotX = -0.22 * q; T.bodyY = 0.18 * q; T.legLx = -0.4; T.legRx = 0.3; }
        break;
      case 'air1': T.armRx = -1.55 * pc; T.armLx = 0.5 * pc; T.bodyRotX = -0.25; T.legLx = -0.5; T.legRx = 0.35; T.bodyRotY = 0.35 * pc; break;
      case 'air2': T.armLx = -1.55 * pc; T.armRx = 0.5 * pc; T.bodyRotX = -0.2; T.legRx = -0.45; T.legLx = 0.3; T.bodyRotY = -0.35 * pc; break;
      case 'air3': T.armRx = -2.7 * pc; T.armLx = -2.7 * pc; T.armRz = 0.15; T.armLz = -0.15; T.bodyRotX = 0.45 * pc; T.legLx = -0.3; T.legRx = -0.3; break;
      case 'slam':
        if (s.t < 0.3) { T.armRx = -2.7; T.armLx = -2.7; T.bodyRotX = -0.2; T.legLx = -0.5; T.legRx = -0.5; T.bodyY = 0.1; }
        else { const q = clamp((s.t - 0.3) / 0.3, 0, 1); T.armRx = lerp(-2.7, 0.7, q); T.armLx = lerp(-2.7, 0.7, q); T.bodyRotX = 0.55 * q; T.legLx = 0.2; T.legRx = 0.2; T.bodyY = -0.15 * q; T.squash = 1 - 0.14 * q; }
        break;
      case 'dashPunch': T.armRx = -1.65; T.armRz = 0.05; T.armLx = 0.7; T.bodyRotX = 0.4; T.bodyRotY = -0.25; T.legLx = -0.7; T.legRx = 0.6; T.bodyY = 0.04; break;
      default: break;
    }
  }
}
