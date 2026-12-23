// 卡通渲染材质与描边工具
import * as THREE from 'three';

// 4 阶明暗渐变贴图
function makeGradient(steps = [90, 150, 215, 255]) {
  const data = new Uint8Array(steps.length * 4);
  for (let i = 0; i < steps.length; i++) {
    data[i * 4] = steps[i]; data[i * 4 + 1] = steps[i]; data[i * 4 + 2] = steps[i]; data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter; tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false; tex.needsUpdate = true;
  return tex;
}
export const GRADIENT = makeGradient();
export const GRADIENT_SOFT = makeGradient([120, 170, 215, 245]);

const matCache = new Map();
export function toon(color, opts = {}) {
  const key = `${color}|${opts.emissive || ''}|${opts.ei || ''}|${opts.vertexColors ? 1 : 0}|${opts.transparent ? opts.opacity : ''}|${opts.rim || ''}|${opts.flat ? 1 : 0}|${opts.side || ''}|${opts.solid ? 1 : 0}`;
  if (!opts.unique && matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshToonMaterial({
    color, gradientMap: opts.soft ? GRADIENT_SOFT : GRADIENT,
    vertexColors: !!opts.vertexColors,
    transparent: !!opts.transparent, opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
  });
  if (opts.emissive) { m.emissive = new THREE.Color(opts.emissive); m.emissiveIntensity = opts.ei ?? 0.6; }
  if (opts.map) m.map = opts.map;
  if (opts.rim) addRim(m, opts.rim, opts.rimPower ?? 2.4, opts.rimStrength ?? 0.55);
  if (opts.depthWrite === false) m.depthWrite = false;
  if (opts.solid) m.polygonOffset = true, m.polygonOffsetFactor = 1, m.polygonOffsetUnits = 1;
  if (!opts.unique) matCache.set(key, m);
  return m;
}

export function addRim(mat, color = 0x9fe0ff, power = 2.4, strength = 0.55) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: new THREE.Color(color) };
    shader.uniforms.uRimPower = { value: power };
    shader.uniforms.uRimStrength = { value: strength };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRimColor;\nuniform float uRimPower;\nuniform float uRimStrength;')
      .replace('#include <opaque_fragment>', `
        {
          vec3 vN = normalize(normal);
          vec3 vV = normalize(vViewPosition);
          float rimF = pow(1.0 - clamp(dot(vN, vV), 0.0, 1.0), uRimPower);
          outgoingLight += uRimColor * rimF * uRimStrength;
        }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'rim' + color + power + strength;
  return mat;
}

export function basic(color, opts = {}) {
  return new THREE.MeshBasicMaterial({
    color, transparent: !!opts.transparent, opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide, depthWrite: opts.depthWrite ?? true,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    fog: opts.fog ?? true, toneMapped: opts.toneMapped ?? true,
  });
}

// 反向壳描边
export const OUTLINE_MAT = new THREE.MeshBasicMaterial({ color: 0x0a1c38, side: THREE.BackSide, fog: true });
export const OUTLINE_MAT_SOFT = new THREE.MeshBasicMaterial({ color: 0x17335c, side: THREE.BackSide, fog: true });
export function addOutline(mesh, k = 1.05, mat = OUTLINE_MAT) {
  if (mesh.userData.isOutline) return null;
  const o = new THREE.Mesh(mesh.geometry, mat);
  o.scale.setScalar(k);
  o.castShadow = false; o.receiveShadow = false;
  o.userData.isOutline = true;
  mesh.add(o);
  return o;
}

// 几何体缓存
const geoCache = new Map();
export const geo = {
  sphere(r = 1, w = 18, h = 12) {
    const k = `s${r}_${w}_${h}`;
    if (!geoCache.has(k)) geoCache.set(k, new THREE.SphereGeometry(r, w, h));
    return geoCache.get(k);
  },
  box(w, h, d) {
    const k = `b${w}_${h}_${d}`;
    if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
    return geoCache.get(k);
  },
  cyl(rt, rb, h, seg = 12, open = false) {
    const k = `c${rt}_${rb}_${h}_${seg}_${open}`;
    if (!geoCache.has(k)) geoCache.set(k, new THREE.CylinderGeometry(rt, rb, h, seg, 1, open));
    return geoCache.get(k);
  },
  cone(r, h, seg = 10) {
    const k = `k${r}_${h}_${seg}`;
    if (!geoCache.has(k)) geoCache.set(k, new THREE.ConeGeometry(r, h, seg));
    return geoCache.get(k);
  },
  torus(r, t, rs = 8, ts = 20, arc = Math.PI * 2) {
    const k = `t${r}_${t}_${rs}_${ts}_${arc}`;
    if (!geoCache.has(k)) geoCache.set(k, new THREE.TorusGeometry(r, t, rs, ts, arc));
    return geoCache.get(k);
  },
  plane(w, h) {
    const k = `p${w}_${h}`;
    if (!geoCache.has(k)) geoCache.set(k, new THREE.PlaneGeometry(w, h));
    return geoCache.get(k);
  },
  circle(r, seg = 20) {
    const k = `ci${r}_${seg}`;
    if (!geoCache.has(k)) geoCache.set(k, new THREE.CircleGeometry(r, seg));
    return geoCache.get(k);
  },
  ring(ri, ro, seg = 32) {
    const k = `ri${ri}_${ro}_${seg}`;
    if (!geoCache.has(k)) geoCache.set(k, new THREE.RingGeometry(ri, ro, seg));
    return geoCache.get(k);
  },
  capsule(r, len, seg = 8) {
    const k = `cp${r}_${len}_${seg}`;
    if (!geoCache.has(k)) geoCache.set(k, new THREE.CapsuleGeometry(r, len, 4, seg));
    return geoCache.get(k);
  },
  ico(r, d = 1) {
    const k = `i${r}_${d}`;
    if (!geoCache.has(k)) geoCache.set(k, new THREE.IcosahedronGeometry(r, d));
    return geoCache.get(k);
  },
  dodeca(r) {
    const k = `d${r}`;
    if (!geoCache.has(k)) geoCache.set(k, new THREE.DodecahedronGeometry(r, 0));
    return geoCache.get(k);
  },
};


// 静态几何合并：把大量同材质小网格合并成少量 draw call（跳过 InstancedMesh 与 noMerge 子树）
export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const toRemove = [];
  const m4 = new THREE.Matrix4();
  const nm = new THREE.Matrix3();
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    if (o.userData.noMerge) return;
    let p = o.parent, skip = false;
    while (p && p !== root) { if (p.userData.noMerge) { skip = true; break; } p = p.parent; }
    if (skip) return;
    const g = o.geometry;
    if (!g || !g.attributes || !g.attributes.position || Array.isArray(o.material)) return;
    const key = o.material.uuid;
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, pos: [], nor: [], uv: [], cast: false, recv: false });
    const b = buckets.get(key);
    const src = g.index ? g.toNonIndexed() : g;
    const pos = src.attributes.position, nor = src.attributes.normal, uv = src.attributes.uv;
    m4.multiplyMatrices(inv, o.matrixWorld);
    nm.getNormalMatrix(m4);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m4); b.pos.push(v.x, v.y, v.z);
      if (nor) { v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); b.nor.push(v.x, v.y, v.z); } else b.nor.push(0, 1, 0);
      if (uv) b.uv.push(uv.getX(i), uv.getY(i)); else b.uv.push(0, 0);
    }
    b.cast = b.cast || o.castShadow; b.recv = b.recv || o.receiveShadow;
    toRemove.push(o);
  });
  for (const o of toRemove) if (o.parent) o.parent.remove(o);
  let count = 0;
  for (const b of buckets.values()) {
    if (!b.pos.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, b.mat);
    m.castShadow = b.cast; m.receiveShadow = b.recv; m.matrixAutoUpdate = false;
    root.add(m); count++;
  }
  return count;
}
