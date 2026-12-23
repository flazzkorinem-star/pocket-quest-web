// 特效：GPU 粒子池、冲击波环、斩击弧光、伤害数字回调
import * as THREE from '../three/three.module.js';
import { clamp, lerp, TAU } from './utils.js';

export class FX {
  constructor(scene, quality, camera) {
    this.scene = scene;
    this.camera = camera;
    this.onText = null;
    const max = quality.particles || 300;
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.baseSize = new Float32Array(max);
    this.cursor = 0;
    this.alive = 0;

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 1 } },
      vertexShader: `
        attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
        varying vec3 vColor; varying float vAlpha; uniform float uScale;
        void main(){
          vColor = aColor; vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale * (260.0 / max(0.1, -mv.z));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.12, d) * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vColor * (1.0 + vAlpha * 0.6), a);
        }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);

    // 冲击波环
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.78, 1.0, 44);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      m.visible = false; m.renderOrder = 4;
      scene.add(m);
      this.rings.push({ mesh: m, t: 0, life: 0, r0: 1, r1: 4, active: false, vertical: false });
    }
    // 斩击弧光
    this.slashes = [];
    const slashGeo = new THREE.TorusGeometry(1, 0.075, 5, 22, Math.PI * 1.15);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(slashGeo, new THREE.MeshBasicMaterial({ color: '#9fe8ff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide }));
      m.visible = false; m.renderOrder = 6;
      scene.add(m);
      this.slashes.push({ mesh: m, t: 0, life: 0.22, active: false, scale: 1 });
    }
  }

  burst(x, y, z, o = {}) {
    const n = Math.min(o.count || 12, this.max);
    const colors = o.colors || [o.color || '#ffffff'];
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const idx = this.cursor; this.cursor = (this.cursor + 1) % this.max;
      const a = Math.random() * TAU;
      const up = o.up ?? 0.6;
      const sp = (o.speed ?? 5) * (0.35 + Math.random() * 0.9);
      const rad = o.radial ?? 1;
      this.pos[idx * 3] = x + (Math.random() - 0.5) * (o.spread ?? 0.3);
      this.pos[idx * 3 + 1] = y + (Math.random() - 0.5) * (o.spread ?? 0.3);
      this.pos[idx * 3 + 2] = z + (Math.random() - 0.5) * (o.spread ?? 0.3);
      this.vel[idx * 3] = Math.cos(a) * sp * rad;
      this.vel[idx * 3 + 1] = sp * up * (0.4 + Math.random() * 0.9);
      this.vel[idx * 3 + 2] = Math.sin(a) * sp * rad;
      c.set(colors[Math.floor(Math.random() * colors.length)]);
      this.col[idx * 3] = c.r; this.col[idx * 3 + 1] = c.g; this.col[idx * 3 + 2] = c.b;
      const s = (o.size ?? 0.35) * (0.6 + Math.random() * 0.8);
      this.baseSize[idx] = s; this.size[idx] = s;
      this.life[idx] = this.maxLife[idx] = (o.life ?? 0.6) * (0.6 + Math.random() * 0.6);
      this.alpha[idx] = 1;
      this.grav[idx] = o.gravity ?? -6;
      this.drag[idx] = o.drag ?? 1.6;
    }
  }

  ring(x, y, z, o = {}) {
    const r = this.rings.find((q) => !q.active) || this.rings[0];
    r.active = true; r.t = 0; r.life = o.life ?? 0.45; r.r0 = o.r0 ?? 0.5; r.r1 = o.r1 ?? 4;
    r.mesh.visible = true;
    r.mesh.position.set(x, y, z);
    r.mesh.material.color.set(o.color || '#9fe8ff');
    r.mesh.material.opacity = o.opacity ?? 0.9;
    r.vertical = !!o.vertical;
    if (r.vertical) { r.mesh.rotation.set(0, o.yaw || 0, 0); r.mesh.scale.set(0.01, 1, 0.01); }
    else { r.mesh.rotation.set(-Math.PI / 2, 0, 0); r.mesh.scale.setScalar(r.r0); }
  }

  slash(x, y, z, o = {}) {
    const s = this.slashes.find((q) => !q.active) || this.slashes[0];
    s.active = true; s.t = 0; s.life = o.life ?? 0.2;
    s.mesh.visible = true;
    s.mesh.position.set(x, y, z);
    s.mesh.material.color.set(o.color || '#9fe8ff');
    s.mesh.material.opacity = 0.95;
    s.mesh.rotation.set(o.tilt ?? -0.35, o.yaw ?? 0, o.roll ?? 0, 'YXZ');
    s.scale = o.scale ?? 1;
    s.mesh.scale.setScalar(s.scale * 0.7);
  }

  update(dt, camera) {
    // 粒子
    const pos = this.pos, vel = this.vel, life = this.life, maxLife = this.maxLife, size = this.size, alpha = this.alpha, grav = this.grav, drag = this.drag, baseSize = this.baseSize;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) { if (alpha[i] !== 0) { alpha[i] = 0; size[i] = 0; } continue; }
      life[i] -= dt;
      if (life[i] <= 0) { alpha[i] = 0; size[i] = 0; continue; }
      const k = life[i] / maxLife[i];
      const i3 = i * 3;
      const d = Math.max(0, 1 - drag[i] * dt);
      vel[i3] *= d; vel[i3 + 1] = vel[i3 + 1] * d + grav[i] * dt; vel[i3 + 2] *= d;
      pos[i3] += vel[i3] * dt; pos[i3 + 1] += vel[i3 + 1] * dt; pos[i3 + 2] += vel[i3 + 2] * dt;
      alpha[i] = Math.min(1, k * 1.6);
      size[i] = baseSize[i] * (0.4 + k * 0.8);
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.aSize.needsUpdate = true; g.attributes.aAlpha.needsUpdate = true; g.attributes.aColor.needsUpdate = true;

    // 环
    for (const r of this.rings) {
      if (!r.active) continue;
      r.t += dt;
      const k = clamp(r.t / r.life, 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      const sc = lerp(r.r0, r.r1, e);
      if (r.vertical) r.mesh.scale.set(sc, sc, 1);
      else r.mesh.scale.setScalar(sc);
      r.mesh.material.opacity = (1 - k) * 0.9;
      if (k >= 1) { r.active = false; r.mesh.visible = false; }
    }
    // 斩击
    for (const s of this.slashes) {
      if (!s.active) continue;
      s.t += dt;
      const k = clamp(s.t / s.life, 0, 1);
      s.mesh.scale.setScalar(s.scale * (0.75 + k * 0.55));
      s.mesh.material.opacity = (1 - k) * 0.9;
      if (k >= 1) { s.active = false; s.mesh.visible = false; }
    }
  }
}
