// 开放世界地形：解析高度场 + 分块流式加载 + 卡通配色 + 海面
import * as THREE from '../three/three.module.js';
import { fbm, clamp, lerp, smoothstep, hash2 } from './utils.js';
import { WORLD, REGIONS, QUALITY } from './config.js';
import { GRADIENT } from './toon.js';

const C = (hex) => new THREE.Color(hex);
const COL = {
  grassA: C('#6ecb5e'), grassB: C('#4fae58'), grassC: C('#9ee36c'), grassDark: C('#3f9e4f'),
  forest: C('#3d9b55'), forestDark: C('#2c7a4c'),
  rock: C('#8e95a6'), rockDark: C('#636b7e'),
  sand: C('#f2e0ae'), sandWet: C('#d8c48e'),
  sea: C('#1d6f9e'),
  townGrass: C('#7fd96a'), lot: C('#9fa7b3'), lotDark: C('#868f9c'),
  tech: C('#4b5a80'), techDark: C('#3a4668'), techGlow: C('#63e6ff'),
  cloud: C('#eef7ff'), cloudBlue: C('#c9e6ff'),
  snow: C('#f6fbff'),
};

export function heightAt(x, z) {
  let h = 2.2 + (fbm(x * 0.006 + 11, z * 0.006 + 5, 4) - 0.5) * 11 + (fbm(x * 0.021, z * 0.021, 3) - 0.5) * 2.2;
  // 松风山
  const hx = x - 235, hz = z + 155;
  h += Math.exp(-(hx * hx + hz * hz) / 22500) * 44 + Math.exp(-(hx * hx + hz * hz) / 4900) * 10;
  // 云上高原
  const cx = x - 80, cz = z - 460;
  h += Math.exp(-(cx * cx + cz * cz) / 14400) * 64 + Math.exp(-(cx * cx + cz * cz) / 3025) * 16;
  // 霓光城平台
  const fd = Math.hypot(x + 240, z + 240);
  h = lerp(h, 10.5 + (fbm(x * 0.04, z * 0.04, 2) - 0.5) * 1.2, smoothstep(180, 122, fd));
  // 暖阳镇
  const td = Math.hypot(x + 230, z - 120);
  h = lerp(h, 4.0 + (fbm(x * 0.03 + 3, z * 0.03, 2) - 0.5) * 0.6, smoothstep(208, 138, td));
  // 风车广场
  const ld = Math.hypot(x, z);
  h = lerp(h, 4.6, smoothstep(68, 38, ld));
  // 星之海岸
  const bd = Math.hypot(x - 380, z - 290);
  h = lerp(h, 1.7 + fbm(x * 0.02, z * 0.02, 2) * 0.9, smoothstep(160, 70, bd) * 0.9);
  // 海洋（东南方向）
  const seaT = (x + z) * 0.70710678;
  const edge = 520 + (fbm(x * 0.008 + 9, z * 0.008 + 2, 3) - 0.5) * 70;
  const s = smoothstep(edge, edge + 130, seaT);
  h = lerp(h, -7 + (fbm(x * 0.02, z * 0.02, 2) - 0.5) * 2, s);
  return h;
}

export function normalAt(x, z, out = new THREE.Vector3()) {
  const e = 1.2;
  const hL = heightAt(x - e, z), hR = heightAt(x + e, z), hD = heightAt(x, z - e), hU = heightAt(x, z + e);
  out.set(hL - hR, 2 * e, hD - hU).normalize();
  return out;
}

export function slopeAt(x, z) {
  const e = 1.5;
  return Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
}

export function regionAt(x, z) {
  let best = null, bestScore = 1e9;
  for (const r of REGIONS) {
    const d = Math.hypot(x - r.x, z - r.z) / r.r;
    if (d < 1.25 && d < bestScore) { bestScore = d; best = r; }
  }
  return best;
}

const tmpColor = new THREE.Color();
export function colorAt(x, z, h, slope, out = tmpColor) {
  const n = fbm(x * 0.03 + 7, z * 0.03 + 1, 3);
  const n2 = hash2(Math.floor(x * 0.7), Math.floor(z * 0.7));
  const fd = Math.hypot(x + 240, z + 240);
  const td = Math.hypot(x + 230, z - 120);
  const ld = Math.hypot(x, z);
  const bd = Math.hypot(x - 380, z - 290);

  if (h < -0.2) { out.copy(COL.sea).lerp(COL.sandWet, clamp(1 + h * 0.25, 0, 1) * 0.5); return out; }
  if (h < 0.95) { out.copy(COL.sand).lerp(COL.sandWet, clamp((0.95 - h) * 1.2, 0, 1) * 0.5); return out; }

  // 霓光城
  if (fd < 175) {
    const k = smoothstep(175, 130, fd);
    out.copy(COL.grassA).lerp(COL.tech, k);
    out.lerp(COL.techDark, k * (n > 0.52 ? 0.5 : 0.15));
    if (k > 0.7 && n2 > 0.92) out.lerp(COL.techGlow, 0.5);
    return out;
  }
  // 云上高原
  if (h > 52) {
    const k = smoothstep(52, 62, h);
    out.copy(COL.grassC).lerp(COL.cloud, k);
    out.lerp(COL.cloudBlue, k * n * 0.5);
    if (slope > 0.7) out.lerp(COL.rock, 0.6);
    return out;
  }
  // 海岸
  if (bd < 165 && h < 4.5) {
    const k = smoothstep(165, 80, bd) * smoothstep(4.5, 1.4, h);
    out.copy(COL.grassA).lerp(COL.sand, k * 0.9);
    return out;
  }
  // 风车广场
  if (ld < 30) {
    out.copy(COL.lot).lerp(COL.lotDark, n * 0.5 + (n2 > 0.9 ? 0.3 : 0));
    return out;
  }
  if (ld < 72) {
    const k = smoothstep(72, 30, ld);
    out.copy(COL.townGrass).lerp(COL.lot, k);
    return out;
  }
  // 暖阳镇
  if (td < 205) {
    const k = smoothstep(205, 150, td);
    out.copy(COL.grassB).lerp(COL.townGrass, k * 0.75 + n * 0.2);
    if (slope > 0.55) out.lerp(COL.rock, 0.5);
    return out;
  }
  // 后山与野外
  const hk = smoothstep(12, 34, h);
  const patch = fbm(x * 0.012 + 3, z * 0.012 + 9, 3);
  out.copy(COL.grassA).lerp(COL.grassB, n * 0.85);
  out.lerp(COL.grassC, clamp((patch - 0.46) * 2.2, 0, 1) * 0.6);
  out.lerp(COL.grassDark, clamp((0.5 - patch) * 2.2, 0, 1) * 0.32);
  out.lerp(COL.grassC, clamp((n2 - 0.55) * 1.5, 0, 1) * 0.25);
  out.lerp(COL.forest, hk * 0.55);
  out.lerp(COL.forestDark, hk * n * 0.5);
  if (h > 40) out.lerp(COL.snow, smoothstep(40, 56, h) * 0.75);
  if (slope > 0.62) out.lerp(COL.rock, clamp((slope - 0.62) * 2.2, 0, 0.85));
  if (slope > 1.0) out.lerp(COL.rockDark, 0.5);
  return out;
}

export class Terrain {
  constructor(scene, quality) {
    this.scene = scene;
    this.quality = quality;
    this.size = WORLD.chunk;
    this.group = new THREE.Group(); this.group.matrixAutoUpdate = false;
    scene.add(this.group);
    this.material = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT });
    this.material.polygonOffset = true; this.material.polygonOffsetFactor = 0.6; this.material.polygonOffsetUnits = 1;
    this.chunks = new Map();
    this.queue = [];
    this.radius = quality.chunkRadius;
    this.buildBudget = (quality.chunkRadius > 300) ? 2 : 1;
    this.lastCx = 9999; this.lastCz = 9999;
    this.seg = quality.seg || 14;
    this._water();
  }

  _water() {
    const geo = new THREE.PlaneGeometry(3600, 3600, 1, 1);
    const mat = new THREE.ShaderMaterial({
      fog: false, transparent: false, depthWrite: true,
      uniforms: {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color('#1460a8') },
        uShallow: { value: new THREE.Color('#4fd0f0') },
        uSky: { value: new THREE.Color('#bfe8ff') },
        uSunDir: { value: new THREE.Vector3(-0.42, 0.62, 0.66).normalize() },
        uCam: { value: new THREE.Vector3() },
        uFogColor: { value: new THREE.Color('#cfe6ff') },
        uFogNear: { value: 120 }, uFogFar: { value: 480 },
      },
      vertexShader: `
        varying vec3 vWorld;
        void main(){
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        varying vec3 vWorld;
        uniform float uTime, uFogNear, uFogFar;
        uniform vec3 uDeep, uShallow, uSky, uSunDir, uCam, uFogColor;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5453); }
        float noise(vec2 p){
          vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
        }
        void main(){
          vec3 V = normalize(uCam - vWorld);
          vec2 p = vWorld.xz;
          float w1 = sin(p.x*0.35 + uTime*1.1) * 0.5 + sin(p.y*0.42 - uTime*0.8) * 0.5;
          float w2 = noise(p*0.25 + vec2(uTime*0.15, uTime*0.1));
          float w3 = noise(p*0.9 - vec2(uTime*0.3, -uTime*0.22));
          vec3 N = normalize(vec3(w1*0.12 + (w2-0.5)*0.2, 1.0, w1*0.1 + (w3-0.5)*0.2));
          float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
          vec3 col = mix(uDeep, uShallow, 0.35 + w2*0.35);
          col = mix(col, uSky, fres*0.72);
          vec3 R = reflect(-normalize(uSunDir), N);
          float spec = pow(max(dot(R, V), 0.0), 90.0);
          col += vec3(1.0, 0.95, 0.82) * spec * 1.6;
          float glint = smoothstep(0.82, 0.95, w3) * smoothstep(0.6, 0.9, w2);
          col += vec3(0.85, 0.97, 1.0) * glint * 0.28;
          // 波峰白沫
          col += vec3(1.0) * smoothstep(0.86, 1.0, w1*0.5+0.5) * 0.06;
          float dist = length(uCam - vWorld);
          col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, dist));
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    // 低配水体：去掉噪声采样，仅保留双正弦法线 + 菲涅尔 + 高光，降低低端 GPU 片元开销
    if (this.quality.waterDetail === 0) {
      mat.fragmentShader = `
        varying vec3 vWorld;
        uniform float uTime, uFogNear, uFogFar;
        uniform vec3 uDeep, uShallow, uSky, uSunDir, uCam, uFogColor;
        void main(){
          vec3 V = normalize(uCam - vWorld);
          vec2 p = vWorld.xz;
          float w1 = sin(p.x*0.35 + uTime*1.1) * 0.5 + sin(p.y*0.42 - uTime*0.8) * 0.5;
          vec3 N = normalize(vec3(w1*0.12, 1.0, w1*0.1));
          float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
          vec3 col = mix(uDeep, uShallow, 0.4 + w1*0.12);
          col = mix(col, uSky, fres*0.7);
          vec3 R = reflect(-normalize(uSunDir), N);
          col += vec3(1.0, 0.95, 0.82) * pow(max(dot(R, V), 0.0), 90.0) * 1.4;
          float dist = length(uCam - vWorld);
          col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, dist));
          gl_FragColor = vec4(col, 1.0);
        }`;
    }
    this.waterMat = mat;
    this.water = new THREE.Mesh(geo, mat);
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.y = WORLD.seaLevel;
    this.water.renderOrder = 1;
    this.water.frustumCulled = false;
    this.scene.add(this.water);
  }

  _buildChunk(cx, cz) {
    const seg = this.seg, size = this.size;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const ox = cx * size, oz = cz * size;
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + ox, z = pos.getZ(i) + oz;
      const h = heightAt(x, z);
      pos.setY(i, h);
      const slope = slopeAt(x, z);
      colorAt(x, z, h, slope, c);
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.position.set(ox, 0, oz);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.group.add(mesh);
    mesh.updateMatrixWorld(true); mesh.matrixWorldAutoUpdate = false;
    return mesh;
  }

  update(dt, px, pz, camPos) {
    // 水面动画
    this.waterMat.uniforms.uTime.value += dt;
    this.waterMat.uniforms.uCam.value.copy(camPos);
    this.waterMat.uniforms.uFogFar.value = this.scene.fog.far;
    this.waterMat.uniforms.uFogNear.value = this.scene.fog.near;
    this.waterMat.uniforms.uFogColor.value.copy(this.scene.fog.color);
    this.water.position.x = Math.round(px / 200) * 200;
    this.water.position.z = Math.round(pz / 200) * 200;

    const cx = Math.floor(px / this.size), cz = Math.floor(pz / this.size);
    if (cx !== this.lastCx || cz !== this.lastCz) {
      this.lastCx = cx; this.lastCz = cz;
      this._refresh(cx, cz);
    }
    // 逐步构建
    let budget = this.buildBudget;
    while (budget > 0 && this.queue.length) {
      const item = this.queue.shift();
      if (this.chunks.has(item.key)) continue;
      if (Math.abs(item.cx - cx) > this.radius / this.size + 2 || Math.abs(item.cz - cz) > this.radius / this.size + 2) continue;
      const mesh = this._buildChunk(item.cx, item.cz);
      this.chunks.set(item.key, mesh);
      budget--;
    }
  }

  _refresh(cx, cz) {
    const R = Math.ceil(this.radius / this.size);
    const want = new Set();
    const list = [];
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.hypot(dx, dz) * this.size;
      if (d > this.radius + this.size * 0.7) continue;
      const x = cx + dx, z = cz + dz;
      const key = x + ',' + z;
      want.add(key);
      if (!this.chunks.has(key)) list.push({ cx: x, cz: z, key, d });
    }
    list.sort((a, b) => a.d - b.d);
    // 保留队列中仍需要的
    const qKeys = new Set(this.queue.map((q) => q.key));
    for (const item of list) if (!qKeys.has(item.key)) this.queue.push(item);
    this.queue = this.queue.filter((q) => want.has(q.key));
    // 卸载远处
    for (const [key, mesh] of this.chunks) {
      if (!want.has(key)) {
        this.group.remove(mesh);
        mesh.geometry.dispose();
        this.chunks.delete(key);
      }
    }
  }

  // 预加载出生点周围
  preload(px, pz, radius = 180) {
    const cx = Math.floor(px / this.size), cz = Math.floor(pz / this.size);
    const R = Math.ceil(radius / this.size);
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      if (Math.hypot(dx, dz) * this.size > radius + 50) continue;
      const key = (cx + dx) + ',' + (cz + dz);
      if (!this.chunks.has(key)) this.chunks.set(key, this._buildChunk(cx + dx, cz + dz));
    }
    this.lastCx = cx; this.lastCz = cz;
  }

  dispose() {
    for (const [, mesh] of this.chunks) { this.group.remove(mesh); mesh.geometry.dispose(); }
    this.chunks.clear();
  }
}
