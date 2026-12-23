// 天空、太阳、云层与主光源
import * as THREE from '../three/three.module.js';
import { fbm, makeRng, TAU } from './utils.js';
import { toon, geo } from './toon.js';

export const SUN_DIR = new THREE.Vector3(-0.42, 0.62, 0.66).normalize();

function makeCloudTexture(size = 512) {
  const c = document.createElement('canvas'); c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      // 边缘淡出，避免贴图边界
      const ex = Math.min(u, 1 - u) * 2, ey = Math.min(v, 1 - v) * 2;
      const edge = Math.min(1, ex * 4) * Math.min(1, ey * 4);
      const n = fbm(u * 5.5 + 3.1, v * 5.5 + 7.7, 5) * 0.72 + fbm(u * 13 + 1.3, v * 13 + 4.2, 3) * 0.28;
      const a = Math.max(0, Math.min(1, (n - 0.46) * 3.6)) * edge;
      const i = (y * size + x) * 4;
      d[i] = 255; d[i + 1] = 252; d[i + 2] = 248; d[i + 3] = Math.floor(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Sky {
  constructor(scene, quality) {
    this.scene = scene;
    this.group = new THREE.Group(); this.group.matrixAutoUpdate = false;
    scene.add(this.group);

    // 天空穹顶
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uSunDir: { value: SUN_DIR.clone() },
        uZenith: { value: new THREE.Color('#1f6fe0') },
        uMid: { value: new THREE.Color('#6fb8f5') },
        uHorizon: { value: new THREE.Color('#ffe8c4') },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vDir;
        void main(){
          vDir = normalize(position);
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * p;
          gl_Position.z = gl_Position.w; // 永远在最远
        }`,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 uSunDir, uZenith, uMid, uHorizon;
        uniform float uTime;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -0.2, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
          col = mix(col, uZenith, smoothstep(0.22, 0.85, h));
          // 太阳光晕
          float sd = max(dot(d, normalize(uSunDir)), 0.0);
          col += vec3(1.0, 0.78, 0.45) * pow(sd, 8.0) * 0.35;
          col += vec3(1.0, 0.9, 0.7) * pow(sd, 64.0) * 0.5;
          col += vec3(1.0, 0.97, 0.88) * smoothstep(0.9992, 0.9997, sd) * 1.4;
          // 高空薄云丝
          float band = sin(d.x * 9.0 + uTime * 0.02) * sin(d.z * 7.0 - uTime * 0.015);
          col += vec3(1.0) * smoothstep(0.25, 0.9, band) * smoothstep(0.05, 0.4, h) * 0.06;
          // 地平线雾带
          col = mix(col, vec3(0.93, 0.95, 1.0), smoothstep(0.12, -0.05, h) * 0.55);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 18), skyMat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.group.add(this.dome);
    this.skyMat = skyMat;

    // 高空云层平面
    this.cloudTex = makeCloudTexture(512);
    this.cloudPlanes = [];
    const planeGeo = new THREE.PlaneGeometry(3400, 3400);
    for (let i = 0; i < 2; i++) {
      const m = new THREE.MeshBasicMaterial({ map: this.cloudTex, transparent: true, opacity: i === 0 ? 0.82 : 0.5, depthWrite: false, fog: false, side: THREE.DoubleSide, color: i === 0 ? '#ffffff' : '#ffeedd' });
      const p = new THREE.Mesh(planeGeo, m);
      p.rotation.x = Math.PI / 2; p.position.y = 260 + i * 90; p.renderOrder = -8 + i;
      p.frustumCulled = false; p.visible = i === 0 || (quality.clouds || 12) > 8;
      this.group.add(p); this.cloudPlanes.push(p);
    }

    // 漂浮云团（低模，单次 InstancedMesh 绘制）
    const puffMat = toon('#ffffff', { emissive: '#cfe6ff', ei: 0.35, soft: true });
    const rng = makeRng(777);
    const count = quality.clouds || 12;
    const puffMats = [];
    const dummy = new THREE.Object3D();
    const addPuff = (cx, cy, cz, n, spread) => {
      for (let j = 0; j < n; j++) {
        const s = 8 + rng() * 14;
        dummy.position.set(cx + (j - n / 2) * spread + rng() * 5, cy + rng() * 3, cz + rng() * 6);
        dummy.scale.set(s * 1.5, s * 0.62, s * 1.1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
        puffMats.push(dummy.matrix.clone());
      }
    };
    for (let i = 0; i < count; i++) {
      const ang = rng() * TAU, rad = 240 + rng() * 520;
      addPuff(Math.cos(ang) * rad, 105 + rng() * 85, Math.sin(ang) * rad, 4 + Math.floor(rng() * 3), 11);
    }
    // 云上高原周围的云海
    for (let i = 0; i < 14; i++) {
      const a = rng() * TAU, rad = 150 + rng() * 130;
      addPuff(80 + Math.cos(a) * rad, 46 + rng() * 16, 450 + Math.sin(a) * rad, 3 + Math.floor(rng() * 3), 13);
    }
    this.puffs = new THREE.InstancedMesh(geo.sphere(1, 10, 7), puffMat, puffMats.length);
    for (let i = 0; i < puffMats.length; i++) this.puffs.setMatrixAt(i, puffMats[i]);
    this.puffs.instanceMatrix.needsUpdate = true;
    this.puffs.frustumCulled = false;
    this.group.add(this.puffs);
    this.puffs.updateMatrixWorld(true); this.puffs.matrixWorldAutoUpdate = false;
    this._puffData = [];

    // 光源
    this.hemi = new THREE.HemisphereLight('#cfe8ff', '#7c8f66', 1.25);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff0d2', 3.1);
    this.sun.position.copy(SUN_DIR).multiplyScalar(90);
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.fill = new THREE.DirectionalLight('#8fc8ff', 0.55);
    this.fill.position.set(0.5, 0.3, -0.8).multiplyScalar(50);
    scene.add(this.fill);

    this.sun.shadow.mapSize.set(quality.shadowSize || 1024, quality.shadowSize || 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -48; sc.right = 48; sc.top = 48; sc.bottom = -48; sc.near = 1; sc.far = 220;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.06;
    this.sun.castShadow = !!quality.shadows;
    this.setShadows(!!quality.shadows, quality.shadowSize || 1024);

    scene.fog = new THREE.Fog('#cfe6ff', 120, quality.drawDist || 400);
    scene.background = new THREE.Color('#8fc8ee');
    this.lite = !!quality.liteSky;
    if (this.lite) {
      // 低配：天空改为屏幕空间渐变背景，省掉穹顶 / 云层 / 云团 4 个 draw call 与大面积片元
      const c = document.createElement('canvas'); c.width = 4; c.height = 256;
      const ctx = c.getContext('2d');
      const grd = ctx.createLinearGradient(0, 0, 0, 256);
      grd.addColorStop(0, '#2f7fe6'); grd.addColorStop(0.42, '#7ab9f2'); grd.addColorStop(0.62, '#ffe6c2'); grd.addColorStop(0.7, '#e9f1fb'); grd.addColorStop(1, '#dfeaf6');
      ctx.fillStyle = grd; ctx.fillRect(0, 0, 4, 256);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      scene.background = tex;
      this.dome.visible = false;
      for (const p of this.cloudPlanes) p.visible = false;
      this.puffs.visible = false;
    }
    this.time = 0;
  }

  setShadows(on, size = 1024) {
    this.sun.castShadow = on;
    if (on && this.sun.shadow.mapSize.x !== size) this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.needsUpdate = true;
  }

  setFog(near, far) { this.scene.fog.near = near; this.scene.fog.far = far; }

  update(dt, focus, camera) {
    this.time += dt;
    this.dome.position.copy(camera.position);
    this.skyMat.uniforms.uTime.value = this.time;
    this.cloudPlanes[0].position.x = camera.position.x; this.cloudPlanes[0].position.z = camera.position.z;
    this.cloudPlanes[1].position.x = camera.position.x; this.cloudPlanes[1].position.z = camera.position.z;
    this.cloudPlanes[0].rotation.z = this.time * 0.004;
    this.cloudPlanes[1].rotation.z = -this.time * 0.003;
    // 阴影相机跟随焦点
    this.sun.position.set(focus.x + SUN_DIR.x * 90, focus.y + SUN_DIR.y * 90, focus.z + SUN_DIR.z * 90);
    this.sun.target.position.set(focus.x, focus.y, focus.z);
    this.sun.target.updateMatrixWorld();
  }
}
