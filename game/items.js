// 百宝袋道具：基座、旋转 3D 图标、光柱与拾取逻辑
import * as THREE from 'three';
import { toon, basic, geo, addOutline } from './toon.js';
import { heightAt } from './terrain.js';
import { GADGETS } from './config.js';
import { TAU, clamp, damp } from './utils.js';

function buildIcon(id) {
  const g = new THREE.Group();
  const add = (mesh, x = 0, y = 0, z = 0) => { mesh.position.set(x, y, z); g.add(mesh); return mesh; };
  switch (id) {
    case 'takecopter': {
      add(new THREE.Mesh(geo.cyl(0.04, 0.05, 0.5, 8), toon('#ffcf45')), 0, -0.2, 0);
      const b1 = add(new THREE.Mesh(geo.box(0.95, 0.03, 0.14), toon('#ffd84d', { emissive: '#ffb300', ei: 0.4 })), 0, 0.08, 0);
      const b2 = add(new THREE.Mesh(geo.box(0.14, 0.03, 0.95), toon('#ffd84d', { emissive: '#ffb300', ei: 0.4 })), 0, 0.08, 0);
      g.userData.spin = [b1, b2];
      break;
    }
    case 'anydoor': {
      const frame = add(new THREE.Mesh(geo.box(0.86, 1.2, 0.14), toon('#ff7fbf', { emissive: '#ff3d9a', ei: 0.35 })), 0, 0, 0);
      add(new THREE.Mesh(geo.box(0.66, 1.0, 0.16), toon('#c9f4ff', { emissive: '#5fe8ff', ei: 0.8 })), 0, 0, 0.01);
      add(new THREE.Mesh(geo.sphere(0.05, 8, 6), toon('#ffd84d')), 0.24, -0.02, 0.12);
      break;
    }
    case 'dorayaki': {
      add(new THREE.Mesh(geo.cyl(0.42, 0.42, 0.16, 20), toon('#b8743a')), 0, 0.1, 0);
      add(new THREE.Mesh(geo.cyl(0.4, 0.4, 0.07, 20), toon('#ffe9b0')), 0, 0.0, 0);
      add(new THREE.Mesh(geo.cyl(0.42, 0.42, 0.16, 20), toon('#b8743a')), 0, -0.1, 0);
      break;
    }
    case 'aircannon': {
      const body = add(new THREE.Mesh(geo.cyl(0.24, 0.16, 0.6, 14), toon('#f2f6fb')), 0, 0, 0); body.rotation.z = Math.PI / 2;
      const mouth = add(new THREE.Mesh(geo.torus(0.24, 0.06, 8, 18), toon('#5fe8ff', { emissive: '#2ad0ff', ei: 1.0 })), 0.3, 0, 0); mouth.rotation.y = Math.PI / 2;
      const grip = add(new THREE.Mesh(geo.box(0.16, 0.26, 0.16), toon('#3b4a6a')), -0.1, -0.26, 0);
      break;
    }
    case 'shrinkray': {
      const body = add(new THREE.Mesh(geo.cyl(0.14, 0.18, 0.5, 12), toon('#8fd8ff', { emissive: '#3aa8e0', ei: 0.4 })), 0, 0, 0); body.rotation.z = Math.PI / 2;
      const lens = add(new THREE.Mesh(geo.cone(0.3, 0.4, 14), toon('#bff4ff', { emissive: '#5fe8ff', ei: 1.0 })), 0.45, 0, 0); lens.rotation.z = -Math.PI / 2;
      add(new THREE.Mesh(geo.box(0.1, 0.22, 0.1), toon('#3b4a6a')), -0.12, -0.2, 0);
      break;
    }
    case 'stonehat': {
      add(new THREE.Mesh(geo.cone(0.42, 0.5, 8), toon('#a8a59c')), 0, 0.08, 0);
      const brim = add(new THREE.Mesh(geo.cyl(0.56, 0.6, 0.08, 16), toon('#8e8b83')), 0, -0.2, 0);
      break;
    }
    case 'memorybread': {
      add(new THREE.Mesh(geo.box(0.7, 0.5, 0.14), toon('#fff0c8')), 0, 0, 0);
      add(new THREE.Mesh(geo.box(0.76, 0.12, 0.18), toon('#c98a4a')), 0, 0.26, 0);
      break;
    }
    case 'timemachine': {
      const ring = add(new THREE.Mesh(geo.torus(0.48, 0.1, 10, 24), toon('#b48cff', { emissive: '#7b4dff', ei: 1.0 })), 0, 0, 0);
      add(new THREE.Mesh(geo.sphere(0.24, 14, 10), toon('#5fe8ff', { emissive: '#2ad0ff', ei: 1.2 })), 0, 0, 0);
      add(new THREE.Mesh(geo.torus(0.66, 0.04, 8, 24), toon('#ffd84d', { emissive: '#c98a12', ei: 0.6 })), 0, 0, 0);
      break;
    }
    case 'jelly': {
      const j = add(new THREE.Mesh(geo.sphere(0.38, 14, 10), toon('#7effb2', { emissive: '#2ad07a', ei: 0.7, transparent: true, opacity: 0.85 })), 0, 0, 0); j.scale.set(1, 0.85, 1);
      add(new THREE.Mesh(geo.cyl(0.3, 0.36, 0.14, 14), toon('#ffe08a')), 0, 0.3, 0);
      break;
    }
    case 'searchstick': {
      const st = add(new THREE.Mesh(geo.cyl(0.045, 0.05, 0.9, 8), toon('#ffd84d')), 0, -0.1, 0);
      add(new THREE.Mesh(geo.torus(0.22, 0.055, 8, 18), toon('#ff8fc7', { emissive: '#ff4da6', ei: 0.6 })), 0, 0.38, 0);
      break;
    }
    case 'hobbyhorse': {
      const st = add(new THREE.Mesh(geo.cyl(0.05, 0.05, 0.9, 8), toon('#c98a4a')), 0, -0.12, 0);
      add(new THREE.Mesh(geo.box(0.26, 0.26, 0.5), toon('#fff1d6')), 0, 0.38, 0.08);
      add(new THREE.Mesh(geo.cone(0.09, 0.2, 6), toon('#ff8fc7')), 0, 0.56, -0.1);
      break;
    }
    case 'revive': {
      const b = add(new THREE.Mesh(geo.cyl(0.24, 0.3, 0.6, 14), toon('#c9f4ff', { emissive: '#5fe8ff', ei: 0.5, transparent: true, opacity: 0.9 })), 0, -0.05, 0);
      add(new THREE.Mesh(geo.cyl(0.12, 0.14, 0.2, 10), toon('#ffd84d')), 0, 0.35, 0);
      add(new THREE.Mesh(geo.box(0.3, 0.1, 0.3), toon('#7effb2', { emissive: '#2ad07a', ei: 0.9 })), 0, 0.5, 0);
      add(new THREE.Mesh(geo.box(0.1, 0.3, 0.3), toon('#7effb2', { emissive: '#2ad07a', ei: 0.9 })), 0, 0.5, 0);
      break;
    }
    default: add(new THREE.Mesh(geo.ico(0.4, 1), toon('#ffd84d')), 0, 0, 0);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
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
    this.group = new THREE.Group(); scene.add(this.group);
    for (const def of GADGETS) {
      const y = heightAt(def.x, def.z);
      const g = new THREE.Group(); g.position.set(def.x, y, def.z);
      // 基座
      const base = new THREE.Mesh(geo.cyl(1.15, 1.35, 0.36, 18), toon('#8e97a8')); base.position.y = 0.18; base.castShadow = true; base.receiveShadow = true;
      const top = new THREE.Mesh(geo.cyl(0.92, 1.05, 0.14, 18), toon('#d7dce6')); top.position.y = 0.43;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.04, 32), basic('#ffe08a', { transparent: true, opacity: 0.9, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.52;
      const baseGrp = new THREE.Group(); baseGrp.add(base, top, ring); g.add(baseGrp);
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
    for (const it of this.items) {
      if (it.collected) continue;
      it.t += dt;
      const nearD = Math.hypot(it.x - px, it.z - pz);
      it.baseGrp.visible = nearD < 150; it.icon.visible = nearD < 120; it.halo.visible = nearD < 120;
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
        }
        if (it.lockRing) it.lockRing.visible = locked;
        it.locked = locked;
        it.beam.material.uniforms.uActive.value = locked ? 0.25 : 1;
        it.beam.material.uniforms.uColor.value.set(locked ? '#ff5fa8' : '#ffe08a');
      }
    }
  }
}
