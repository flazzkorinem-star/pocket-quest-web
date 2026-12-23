// 后处理：HDR 场景 → 泛光 → ACES 色调映射 + 调色 + 暗角 + 受击/慢动作滤镜
import * as THREE from '../three/three.module.js';

const FS_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class PostFX {
  constructor(renderer, scene, camera, quality) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.enabled = !!quality.post;
    this.bloom = quality.bloom ?? 0.8;
    this.msaa = quality.msaa || 0;
    this.time = 0; this.damage = 0; this.slow = 0;
    this.w = 1; this.h = 1;

    this.fsScene = new THREE.Scene();
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.fsScene.add(this.quad);

    const halfOK = renderer.capabilities.isWebGL2;
    const type = halfOK ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.rtScene = new THREE.WebGLRenderTarget(4, 4, { type, samples: this.msaa, depthBuffer: true, stencilBuffer: false });
    this.rtScene.texture.minFilter = THREE.LinearFilter; this.rtScene.texture.magFilter = THREE.LinearFilter;
    this.rtA = new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false });
    this.rtB = new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false });
    for (const rt of [this.rtA, this.rtB]) { rt.texture.minFilter = THREE.LinearFilter; rt.texture.magFilter = THREE.LinearFilter; }

    this.brightMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { tScene: { value: null }, uThreshold: { value: 0.82 } },
      vertexShader: FS_VERT,
      fragmentShader: `
        varying vec2 vUv; uniform sampler2D tScene; uniform float uThreshold;
        void main(){
          vec3 c = texture2D(tScene, vUv).rgb;
          float br = max(c.r, max(c.g, c.b));
          float k = max(0.0, br - uThreshold) / max(br, 0.0001);
          gl_FragColor = vec4(c * k, 1.0);
        }`,
    });
    this.blurMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { tMap: { value: null }, uDir: { value: new THREE.Vector2(1, 0) } },
      vertexShader: FS_VERT,
      fragmentShader: `
        varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uDir;
        void main(){
          vec3 c = texture2D(tMap, vUv).rgb * 0.227;
          c += (texture2D(tMap, vUv + uDir * 1.3846).rgb + texture2D(tMap, vUv - uDir * 1.3846).rgb) * 0.316;
          c += (texture2D(tMap, vUv + uDir * 3.2308).rgb + texture2D(tMap, vUv - uDir * 3.2308).rgb) * 0.070;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.compMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        tScene: { value: null }, tBloom: { value: null },
        uBloom: { value: this.bloom }, uExposure: { value: 0.9 }, uTime: { value: 0 },
        uDamage: { value: 0 }, uSlow: { value: 0 }, uFlash: { value: 0 }, uFlashColor: { value: new THREE.Color('#ffffff') },
      },
      vertexShader: FS_VERT,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tScene, tBloom;
        uniform float uBloom, uExposure, uTime, uDamage, uSlow, uFlash;
        uniform vec3 uFlashColor;
        vec3 ACES(vec3 x){ x *= 0.62; return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
        void main(){
          vec3 c = texture2D(tScene, vUv).rgb;
          vec3 b = texture2D(tBloom, vUv).rgb;
          c += b * uBloom * 0.85;
          c *= uExposure;
          c = ACES(c);
          float l = dot(c, vec3(0.299, 0.587, 0.114));
          // 调色：暗部偏青蓝、亮部偏暖
          c = mix(c, c * vec3(0.94, 1.0, 1.08), (1.0 - smoothstep(0.0, 0.45, l)));
          c = mix(c, c * vec3(1.06, 1.01, 0.95), smoothstep(0.5, 1.0, l));
          c = mix(vec3(l), c, 1.22);
          // 暗角
          vec2 q = vUv - 0.5;
          float v = smoothstep(0.86, 0.32, length(q));
          c *= mix(0.66, 1.0, v);
          // 慢动作偏蓝
          c = mix(c, c * vec3(0.82, 0.9, 1.2) + vec3(0.0, 0.01, 0.04), uSlow);
          // 受击红晕
          c = mix(c, vec3(0.95, 0.12, 0.2), uDamage * (1.0 - v) * 0.6);
          // 闪光
          c = mix(c, uFlashColor, uFlash);
          // 线性 → sRGB
          c = pow(max(c, 0.0), vec3(1.0 / 2.2));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
  }

  setSize(w, h) {
    this.w = Math.max(2, Math.floor(w)); this.h = Math.max(2, Math.floor(h));
    this.rtScene.setSize(this.w, this.h);
    const bw = Math.max(2, Math.floor(this.w / 4)), bh = Math.max(2, Math.floor(this.h / 4));
    this.rtA.setSize(bw, bh); this.rtB.setSize(bw, bh);
  }

  setBloom(v) { this.bloom = v; }

  render(dt, fxState = {}) {
    const r = this.renderer;
    this.time += dt;
    if (!this.enabled) {
      r.setRenderTarget(null);
      r.render(this.scene, this.camera);
      return;
    }
    const u = this.compMat.uniforms;
    u.uTime.value = this.time;
    u.uDamage.value = fxState.damage || 0;
    u.uSlow.value = fxState.slow || 0;
    u.uFlash.value = fxState.flash || 0;
    if (fxState.flashColor) u.uFlashColor.value.set(fxState.flashColor);
    u.uBloom.value = this.bloom;

    // 1. 场景 → rtScene
    r.setRenderTarget(this.rtScene);
    r.clear();
    r.render(this.scene, this.camera);

    // 2. 亮部提取
    this.quad.material = this.brightMat;
    this.brightMat.uniforms.tScene.value = this.rtScene.texture;
    r.setRenderTarget(this.rtA);
    r.clear();
    r.render(this.fsScene, this.fsCam);

    // 3. 高斯模糊（两轮）
    const bw = this.rtA.width, bh = this.rtA.height;
    this.quad.material = this.blurMat;
    for (let i = 0; i < 2; i++) {
      const spread = 1 + i * 0.7;
      this.blurMat.uniforms.tMap.value = this.rtA.texture;
      this.blurMat.uniforms.uDir.value.set(spread / bw, 0);
      r.setRenderTarget(this.rtB); r.clear(); r.render(this.fsScene, this.fsCam);
      this.blurMat.uniforms.tMap.value = this.rtB.texture;
      this.blurMat.uniforms.uDir.value.set(0, spread / bh);
      r.setRenderTarget(this.rtA); r.clear(); r.render(this.fsScene, this.fsCam);
    }

    // 4. 合成 → 屏幕
    this.quad.material = this.compMat;
    u.tScene.value = this.rtScene.texture;
    u.tBloom.value = this.rtA.texture;
    r.setRenderTarget(null);
    r.clear();
    r.render(this.fsScene, this.fsCam);
  }

  dispose() {
    this.rtScene.dispose(); this.rtA.dispose(); this.rtB.dispose();
    this.brightMat.dispose(); this.blurMat.dispose(); this.compMat.dispose();
  }
}
