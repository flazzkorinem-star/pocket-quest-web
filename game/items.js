// 万象包发明：基座、旋转 3D 图标、光柱与拾取逻辑
import * as THREE from '../three/three.module.js';
import { toon, basic, geo, addOutline, mergeVC, vcToon, freezeStatic } from './toon.js';

const ICON_MAT = vcToon({ color: 0xfff2c0, power: 2.0, strength: 0.45 });
const ICON_UNLIT = new THREE.MeshBasicMaterial({ vertexColors: true });
import { heightAt } from './terrain.js';
import { GADGETS } from './config.js';
import { TAU, clamp, damp } from './utils.js';

function buildIcon(id) {
  const g = new THREE.Group();
  const add = (mesh, x = 0, y = 0, z = 0) => { mesh.position.set(x, y, z); g.add(mesh); return mesh; };
  switch (id) {
    case 'glider': { // 风翼背包：小背包 + 两片叶形翼
      add(new THREE.Mesh(geo.box(0.36, 0.42, 0.2), toon('#1b8c86')), 0, 0, 0);
      add(new THREE.Mesh(geo.sphere(0.06, 8, 6), toon('#ffe27a', { emissive: '#ffc83d', ei: 0.8 })), 0, 0.05, 0.11);
      for (const s2 of [-1, 1]) {
        const w = add(new THREE.Mesh(geo.sphere(1, 10, 8), toon('#a8f5d2', { emissive: '#4fe0b0', ei: 0.55 })), s2 * 0.42, 0.12, -0.05);
        w.scale.set(0.42, 0.14, 0.05); w.rotation.z = s2 * 0.35;
      }
      break;
    }
    case 'warpkey': { // 星门钥匙：环形钥匙头 + 齿
      const ring = add(new THREE.Mesh(geo.torus(0.24, 0.07, 8, 18), toon('#2fc4b2', { emissive: '#108a80', ei: 0.4 })), 0, 0.28, 0);
      add(new THREE.Mesh(geo.ico(0.1, 0), toon('#ffe27a', { emissive: '#ffc83d', ei: 0.9 })), 0, 0.28, 0);
      add(new THREE.Mesh(geo.box(0.08, 0.62, 0.08), toon('#ffc83d')), 0, -0.18, 0);
      add(new THREE.Mesh(geo.box(0.2, 0.07, 0.08), toon('#ffc83d')), 0.1, -0.36, 0);
      add(new THREE.Mesh(geo.box(0.14, 0.07, 0.08), toon('#ffc83d')), 0.07, -0.24, 0);
      break;
    }
    case 'puff': { // 蜜糖云朵糕：三团云朵 + 蜂蜜顶
      for (const [x, y, r] of [[-0.18, -0.02, 0.24], [0.18, -0.02, 0.24], [0, 0.12, 0.28]]) add(new THREE.Mesh(geo.sphere(r, 12, 10), toon('#fff3e0')), x, y, 0);
      add(new THREE.Mesh(geo.sphere(0.16, 10, 8), toon('#ffb84d', { emissive: '#ff9a1f', ei: 0.4 })), 0, 0.34, 0.05).scale.set(1, 0.45, 1);
      break;
    }
    case 'gust': { // 气浪手套：圆手套 + 发光环
      add(new THREE.Mesh(geo.sphere(0.3, 12, 10), toon('#f2f6fb')), 0, 0, 0).scale.set(1, 0.9, 1.15);
      const r = add(new THREE.Mesh(geo.torus(0.24, 0.06, 8, 18), toon('#5fe8ff', { emissive: '#2ad0ff', ei: 1.0 })), 0, 0, 0.3);
      add(new THREE.Mesh(geo.cyl(0.18, 0.2, 0.2, 12), toon('#ff8452')), 0, 0, -0.3).rotation.x = Math.PI / 2;
      break;
    }
    case 'prism': { // 缩缩棱镜：发光八面体 + 环
      add(new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), toon('#bff4ff', { emissive: '#5fe8ff', ei: 0.9 })), 0, 0, 0).scale.set(0.8, 1.2, 0.8);
      add(new THREE.Mesh(geo.torus(0.42, 0.03, 6, 20), toon('#ff9fc4', { emissive: '#ff4da6', ei: 0.6 })), 0, 0, 0).rotation.x = Math.PI / 2;
      break;
    }
    case 'cloak': { // 雾影斗篷：兜帽锥 + 下摆
      add(new THREE.Mesh(geo.cone(0.46, 0.8, 10), toon('#6b5bd6')), 0, 0, 0);
      add(new THREE.Mesh(geo.sphere(0.2, 10, 8), toon('#2a2350')), 0, 0.12, 0.16).scale.set(1, 1, 0.5);
      add(new THREE.Mesh(geo.ico(0.06, 0), toon('#b48cff', { emissive: '#8f6bff', ei: 1.0 })), 0, -0.1, 0.36);
      break;
    }
    case 'berry': { // 智慧莓：紫色浆果 + 叶子
      for (const [x, y, z] of [[0, 0, 0], [-0.2, -0.12, 0.05], [0.2, -0.12, 0.05]]) add(new THREE.Mesh(geo.sphere(0.2, 12, 10), toon('#8f5bff', { emissive: '#5a2ad0', ei: 0.4 })), x, y, z);
      const leaf = add(new THREE.Mesh(geo.sphere(1, 8, 6), toon('#5cc466')), 0.05, 0.24, 0); leaf.scale.set(0.2, 0.05, 0.1); leaf.rotation.z = 0.4;
      break;
    }
    case 'hourglass': { // 慢时沙漏：双锥 + 框架
      add(new THREE.Mesh(geo.cone(0.26, 0.36, 12), toon('#bff4ff', { emissive: '#5fe8ff', ei: 0.6 })), 0, 0.2, 0).rotation.x = Math.PI;
      add(new THREE.Mesh(geo.cone(0.26, 0.36, 12), toon('#ffd84d', { emissive: '#ffb300', ei: 0.7 })), 0, -0.2, 0);
      for (const y of [0.42, -0.42]) add(new THREE.Mesh(geo.cyl(0.34, 0.34, 0.07, 14), toon('#b48cff', { emissive: '#7b4dff', ei: 0.6 })), 0, y, 0);
      for (const a of [0, 2.1, 4.2]) add(new THREE.Mesh(geo.cyl(0.03, 0.03, 0.84, 6), toon('#8a6a4a')), Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3);
      break;
    }
    case 'shell': { // 回声海螺：螺旋锥
      add(new THREE.Mesh(geo.cone(0.3, 0.7, 12), toon('#ffd0e0')), 0, 0, 0).rotation.z = -1.2;
      add(new THREE.Mesh(geo.torus(0.22, 0.07, 8, 16), toon('#ff9fc4')), -0.22, -0.08, 0).rotation.y = Math.PI / 2;
      add(new THREE.Mesh(geo.sphere(0.12, 8, 6), toon('#fff4ec')), -0.3, -0.08, 0);
      break;
    }
    case 'compass': { // 寻宝罗盘：圆盘 + 指针
      add(new THREE.Mesh(geo.cyl(0.4, 0.4, 0.1, 20), toon('#ffc83d')), 0, 0, 0).rotation.x = Math.PI / 2;
      add(new THREE.Mesh(geo.cyl(0.32, 0.32, 0.11, 20), toon('#fff4e0')), 0, 0, 0.01).rotation.x = Math.PI / 2;
      add(new THREE.Mesh(geo.cone(0.07, 0.5, 4), toon('#ff5f73', { emissive: '#ff2a4a', ei: 0.6 })), 0, 0.08, 0.08);
      break;
    }
    case 'board': { // 疾风滑板
      add(new THREE.Mesh(geo.box(0.9, 0.07, 0.3), toon('#2fc4b2')), 0, 0, 0);
      add(new THREE.Mesh(geo.box(0.6, 0.075, 0.12), toon('#ffe27a', { emissive: '#ffc83d', ei: 0.5 })), 0, 0.01, 0);
      for (const x of [-0.3, 0.3]) for (const z of [-0.12, 0.12]) add(new THREE.Mesh(geo.sphere(0.06, 8, 6), toon('#2a2350')), x, -0.07, z);
      break;
    }
    case 'feather': { // 凤尾羽
      const f = add(new THREE.Mesh(geo.sphere(1, 12, 8), toon('#ff8452', { emissive: '#ff5a1f', ei: 0.6 })), 0, 0.05, 0); f.scale.set(0.16, 0.48, 0.05); f.rotation.z = 0.3;
      const f2 = add(new THREE.Mesh(geo.sphere(1, 10, 8), toon('#ffe27a', { emissive: '#ffc83d', ei: 0.8 })), 0.04, 0.12, 0.02); f2.scale.set(0.08, 0.3, 0.04); f2.rotation.z = 0.3;
      add(new THREE.Mesh(geo.cyl(0.02, 0.02, 0.4, 5), toon('#c98a4a')), -0.08, -0.36, 0).rotation.z = 0.3;
      break;
    }
    default: add(new THREE.Mesh(geo.ico(0.4, 1), toon('#ffd84d')), 0, 0, 0);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  mergeVC(g, { toonMat: ICON_MAT, unlitMat: ICON_UNLIT, unlitThreshold: 1.1 });
  return g;
}

const beamMat = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  uniforms: { uColor: { value: new THREE.Color('#ffe08a') }, uTime: { value: 0 }, uActive: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    varying vec2 vUv; uniform vec3 uColor; uniform float uTime, uActive;
    void main(){
      float fade = pow(1.0 - vUv.y, 1.6);
      float pulse = 0.75 + 0.25 * sin(uTime * 3.0 + vUv.y * 10.0);
      float edge = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
      float a = fade * pulse * edge * 0.5 * uActive;
      gl_FragColor = vec4(uColor * 1.6, a);
    }`,
});

export class Gadgets {
  constructor(scene, world, fx, audio) {
    this.scene = scene; this.world = world; this.fx = fx; this.audio = audio;
    this.items = [];
    this.group = new THREE.Group(); this.group.matrixAutoUpdate = false; scene.add(this.group);
    for (const def of GADGETS) {
      const y = heightAt(def.x, def.z);
      const g = new THREE.Group(); g.position.set(def.x, y, def.z);
      // 基座
      const base = new THREE.Mesh(geo.cyl(1.15, 1.35, 0.36, 18), toon('#8e97a8')); base.position.y = 0.18; base.castShadow = true; base.receiveShadow = true;
      const top = new THREE.Mesh(geo.cyl(0.92, 1.05, 0.14, 18), toon('#d7dce6')); top.position.y = 0.43;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.04, 32), basic('#ffe08a', { transparent: true, opacity: 0.9, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.52;
      const baseGrp = new THREE.Group(); baseGrp.add(base, top, ring); g.add(baseGrp); mergeVC(baseGrp, { toonMat: ICON_MAT }); baseGrp.matrixAutoUpdate = false; baseGrp.updateMatrix();
      // 光柱
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.0, 18, 16, 1, true), beamMat());
      beam.position.y = 9; g.add(beam);
      // 图标
      const icon = buildIcon(def.id);
      icon.position.y = 2.25; g.add(icon);
      // 光环
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.035, 6, 32), basic('#ffe08a', { transparent: true, opacity: 0.7 }));
      halo.rotation.x = Math.PI / 2; halo.position.y = 2.25; g.add(halo);
      this.group.add(g);
      icon.userData.dynamic = true; halo.userData.dynamic = true; ring.userData.dynamic = true;
      freezeStatic(g);
      this.world.exclude(def.x, def.z, 5);
      this.world.addCircle(def.x, def.z, 1.5);
      this.items.push({ def, x: def.x, z: def.z, y, group: g, baseGrp, icon, halo, ring, beam, collected: false, t: Math.random() * 6, locked: false, lockRing: null });
    }
  }

  nearest(px, pz, maxDist = 3.2) {
    let best = null, bestD = maxDist;
    for (const it of this.items) {
      if (it.collected) continue;
      const d = Math.hypot(it.x - px, it.z - pz);
      if (d < bestD) { bestD = d; best = it; }
    }
    return best;
  }

  collect(it, player) {
    if (it.collected) return false;
    it.collected = true;
    it.group.visible = false;
    this.fx.burst(it.x, it.y + 2.2, it.z, { count: 40, colors: ['#ffe08a', '#ffffff', '#ffd84d', '#9fe8ff'], speed: 10, up: 0.6, size: 0.5, life: 0.9 });
    this.fx.ring(it.x, it.y + 0.4, it.z, { r0: 0.6, r1: 8, color: '#ffe08a', life: 0.7 });
    this.fx.ring(it.x, it.y + 2.2, it.z, { r0: 0.3, r1: 4, color: '#ffffff', life: 0.5 });
    this.audio.sfx('pickup');
    return true;
  }

  update(dt, time, bossDefeated, px = 0, pz = 0) {
    if (this.beamRange === undefined) this.beamRange = 900;
    for (const it of this.items) {
      if (it.collected) continue;
      it.t += dt;
      const nearD = Math.hypot(it.x - px, it.z - pz);
      it.baseGrp.visible = nearD < 150; it.icon.visible = nearD < 120; it.halo.visible = nearD < 80; it.ring.visible = nearD < 80;
      // 光柱只在雾外（远处）提供方向指引，近处由图标承担；最多同时显示若干根
      it.beam.visible = nearD < this.beamRange;
      it.icon.rotation.y = it.t * 1.4;
      it.icon.position.y = 2.25 + Math.sin(it.t * 2.2) * 0.16;
      it.halo.rotation.z = it.t * 0.8;
      it.halo.scale.setScalar(1 + Math.sin(it.t * 3) * 0.06);
      it.ring.material.opacity = 0.65 + Math.sin(it.t * 3) * 0.25;
      it.beam.material.uniforms.uTime.value = it.t;
      if (it.def.boss) {
        const locked = !bossDefeated;
        if (locked && !it.lockRing) {
          it.lockRing = new THREE.Mesh(new THREE.SphereGeometry(1.9, 18, 12), basic('#ff5fa8', { transparent: true, opacity: 0.22, additive: true }));
          it.lockRing.position.y = 2.1; it.group.add(it.lockRing);
          it.lockRing.matrixAutoUpdate = false; it.lockRing.updateMatrix(); it.lockRing.updateMatrixWorld(true);
        }
        if (it.lockRing) it.lockRing.visible = locked;
        it.locked = locked;
        it.beam.material.uniforms.uActive.value = locked ? 0.25 : 1;
        it.beam.material.uniforms.uColor.value.set(locked ? '#ff5fa8' : '#ffe08a');
      }
    }
  }
}
