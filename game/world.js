// 世界内容：植被实例化、建筑地标、星门、碰撞体
import * as THREE from '../three/three.module.js';
import { heightAt, slopeAt } from './terrain.js';
import { toon, basic, geo, addOutline, GRADIENT, mergeVC, vcToon, freezeStatic, bakeInstanced } from './toon.js';
import { makeRng, TAU, clamp, smoothstep, lerp, hash2 } from './utils.js';
import { REGIONS, WAYPOINTS, GADGETS, CAMPS, BOSS, WORLD, PALETTE } from './config.js';

const M = {
  cream: toon('#fff1d6'), cream2: toon('#ffe3c2'), white: toon('#f7fbff'),
  roofRed: toon('#e4584f'), roofBlue: toon('#3d7bd9'), roofGreen: toon('#3aa88a'), roofBrown: toon('#9a5b3d'),
  wood: toon('#a66b3f'), woodDark: toon('#6b4428'),
  concrete: toon('#c3c8cf'), concreteDark: toon('#8f97a3'), asphalt: toon('#4a4f5c'),
  red: toon('#e8433f', { emissive: '#5a0d0a', ei: 0.4 }), black: toon('#22252e'),
  windowLit: toon('#ffe89a', { emissive: '#ffcf55', ei: 0.85 }),
  windowBlue: toon('#9fe8ff', { emissive: '#4fc8ff', ei: 0.8 }),
  tech: toon('#39466b'), techDark: toon('#232c4a'), techGlow: toon('#5fe8ff', { emissive: '#2ad0ff', ei: 1.3 }),
  purpleGlow: toon('#b58cff', { emissive: '#7b4dff', ei: 1.2 }),
  pink: toon('#ff8fc7', { emissive: '#ff4da6', ei: 0.7 }),
  gold: toon('#ffcf45', { emissive: '#c98a12', ei: 0.5 }),
  cloud: toon('#f2f9ff', { emissive: '#cfe9ff', ei: 0.35 }),
  ice: toon('#bfe6ff', { emissive: '#7fc8ff', ei: 0.5 }),
  stone: toon('#b6b2a8'), stoneDark: toon('#7d7a72'),
  bark: toon('#8a5a3c'), leafA: toon('#4fbb5a'), leafB: toon('#3a9e58'), leafPine: toon('#2e8757'),
  leafCloud: toon('#cfe9ff', { emissive: '#9fd4ff', ei: 0.35 }), leafPalm: toon('#57c96b'),
  grass: toon('#69cf5e'), flowerY: toon('#ffe45c', { emissive: '#ffc400', ei: 0.4 }), flowerP: toon('#ff9ad5'),
};

function prismRoof(w, d, h, mat) {
  const g = new THREE.ConeGeometry(Math.max(w, d) * 0.74, h, 4);
  const m = new THREE.Mesh(g, mat);
  m.rotation.y = Math.PI / 4;
  m.scale.set(w / Math.max(w, d) * 1.06, 1, d / Math.max(w, d) * 1.06);
  return m;
}

export class World {
  constructor(scene, quality) {
    this.scene = scene;
    this.quality = quality;
    this.group = new THREE.Group(); this.group.matrixAutoUpdate = false;
    scene.add(this.group);
    this.colliders = [];
    this.excl = [];          // 植被排除区 {x,z,r}
    this.cells = [];         // 植被实例化单元
    this.waypointObjs = [];
    this.npc = null;
    this.portal = null;
    this.bossArena = null;
    this.drawMul = 1;
    this._mats = M;
    this._buildLandmarks();
    this._buildVegetation();
    // 合并静态建筑网格，显著减少 draw call
    // 地标按 160m 空间格做顶点色合批（每格 ≤3 个 draw call），并按距离显隐
    this.landmarkCells = [];
    try {
      const merged = mergeVC(this.group, { cellSize: 160, freeze: true, toonMat: vcToon() });
      for (const m of merged) {
        const bs = m.geometry.boundingSphere;
        this.landmarkCells.push({ mesh: m, x: bs.center.x, z: bs.center.z, r: bs.radius });
      }
      this.mergedBuckets = merged.length;
    } catch (e) { console.warn('mergeVC failed', e); }
    // 动态节点：万象之门、星门光环、米洛爷爷的头、风车叶轮、浮空石
    if (this.portal) this.portal.group.userData.dynamic = true;
    for (const wp of this.waypointObjs) wp.ring.userData.dynamic = true;
    if (this.npc) this.npc.head.userData.dynamic = true;
    if (this.windmillHub) this.windmillHub.userData.dynamic = true;
    if (this.floaters) for (const f of this.floaters) f.userData.dynamic = true;
    freezeStatic(this.group);
  }

  addCircle(x, z, r) { this.colliders.push({ t: 0, x, z, r }); }
  addBox(x, z, hx, hz) { this.colliders.push({ t: 1, x, z, hx, hz }); }
  exclude(x, z, r) { this.excl.push({ x, z, r }); }

  // 碰撞解算：把 pos(x,z) 推出障碍
  resolve(pos, radius) {
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (c.t === 0) {
        const dx = pos.x - c.x, dz = pos.z - c.z;
        const d = Math.hypot(dx, dz), min = c.r + radius;
        if (d < min && d > 0.0001) { pos.x = c.x + dx / d * min; pos.z = c.z + dz / d * min; }
      } else {
        const dx = pos.x - c.x, dz = pos.z - c.z;
        const ox = c.hx + radius - Math.abs(dx), oz = c.hz + radius - Math.abs(dz);
        if (ox > 0 && oz > 0) {
          if (ox < oz) pos.x = c.x + Math.sign(dx || 1) * (c.hx + radius);
          else pos.z = c.z + Math.sign(dz || 1) * (c.hz + radius);
        }
      }
    }
  }

  // ---------- 地标 ----------
  _buildLandmarks() {
    const G = this.group;
    // ===== 风车广场 =====
    this.exclude(0, 0, 34);
    this.exclude(0, -34, 14);
    this._windmill(-12, -6);
    // 花坛
    const bedMat = toon('#c98a5a'), flowerA = toon('#ff8fb8'), flowerB = toon('#ffe066'), bush = toon('#5cc466');
    [[8, -6], [-4, 10], [14, 10]].forEach(([x, z], i) => {
      const y = heightAt(x, z);
      const bed = new THREE.Mesh(geo.cyl(2.0, 2.2, 0.5, 14), bedMat); bed.position.set(x, y + 0.25, z); bed.castShadow = true; G.add(bed);
      const b1 = new THREE.Mesh(geo.ico(1.1, 1), bush); b1.position.set(x, y + 0.9, z); b1.scale.y = 0.7; G.add(b1);
      for (let k = 0; k < 6; k++) {
        const a = k / 6 * TAU + i;
        const f = new THREE.Mesh(geo.sphere(0.22, 8, 6), k % 2 ? flowerA : flowerB);
        f.position.set(x + Math.cos(a) * 1.4, y + 0.75, z + Math.sin(a) * 1.4); G.add(f);
      }
      this.addCircle(x, z, 2.2);
    });
    // 告示牌
    this._sign(13, 5, '风车广场', 0.5);
    // 万象之门（终点）
    this.portal = this._portal(0, -34);
    this.addCircle(0, -34, 2.2);

    // ===== 红顶小屋 =====
    this._house(-288, 92, 0.25, { w: 9.5, d: 7, h: 4.4, two: true, roof: M.roofRed, wall: M.cream, excl: 12 });
    this._yard(-288, 92, 12);

    // ===== 暖阳镇：街道 + 住宅 + 学校 + 公园 =====
    this._road(-350, 120, -112, 120, 8);
    this._road(-230, 14, -230, 226, 8);
    const houses = [
      [-330, 152, 0.05, { roof: M.roofBlue, wall: M.cream2, w: 7.5, d: 6 }],
      [-300, 152, -0.04, { roof: M.roofGreen, wall: M.cream, w: 8, d: 6 }],
      [-262, 154, 0.03, { roof: M.roofBrown, wall: M.cream2, w: 7, d: 6 }],
      [-198, 152, 0, { roof: M.roofRed, wall: M.white, w: 8, d: 6 }],
      [-160, 154, -0.03, { roof: M.roofBlue, wall: M.cream, w: 7.5, d: 6 }],
      [-130, 152, 0.04, { roof: M.roofGreen, wall: M.cream2, w: 7, d: 6 }],
      [-328, 86, Math.PI, { roof: M.roofGreen, wall: M.cream, w: 8, d: 6 }],
      [-296, 86, Math.PI, { roof: M.roofRed, wall: M.cream2, w: 7, d: 6 }],
      [-196, 88, Math.PI, { roof: M.roofBrown, wall: M.cream, w: 8, d: 6 }],
      [-160, 86, Math.PI, { roof: M.roofBlue, wall: M.white, w: 7.5, d: 6 }],
      [-128, 88, Math.PI, { roof: M.roofRed, wall: M.cream, w: 7, d: 6 }],
    ];
    for (const [x, z, ry, o] of houses) this._house(x, z, ry, o);
    // 学校
    this._school(-150, 206);
    // 公园
    this._park(-160, 54);
    // 路灯
    for (let i = 0; i < 7; i++) this._lamp(-336 + i * 36, 126.5);

    // ===== 松风山 =====
    this._torii(252, -190, Math.PI * 0.08);
    this._shrine(258, -206);
    this._bigTree(235, -156);
    this._stones(236, -172, 10);
    // 登山石阶（装饰）
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const x = lerp(175, 232, t), z = lerp(-105, -150, t);
      const y = heightAt(x, z);
      const m = new THREE.Mesh(geo.box(3.4, 0.35, 1.6), M.stone);
      m.position.set(x, y + 0.12, z); m.rotation.y = -0.78; m.rotation.x = 0.05;
      m.receiveShadow = true; G.add(m);
    }

    // ===== 霓光城 =====
    this._futureCity();

    // ===== 云上高原 =====
    this._cloudPlateau();

    // ===== 星之海岸 =====
    this._coast();

    // ===== 星门传送点 =====
    for (const wp of WAYPOINTS) this._waypoint(wp);

    // ===== 米洛爷爷 NPC =====
    this.npc = this._npc(6.5, -1.5);
    this.exclude(6.5, -1.5, 4);
  }

  _sign(x, z, text, ry) {
    const g = new THREE.Group();
    const post = new THREE.Mesh(geo.box(0.18, 2.4, 0.18), M.woodDark); post.position.y = 1.2; post.castShadow = true;
    const board = new THREE.Mesh(geo.box(2.2, 0.9, 0.14), M.wood); board.position.y = 2.2;
    g.add(post, board);
    g.position.set(x, heightAt(x, z), z); g.rotation.y = ry;
    this.group.add(g);
    this.addCircle(x, z, 0.5);
  }

  _road(x1, z1, x2, z2, width) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const segs = Math.ceil(len / 30);
    for (let i = 0; i < segs; i++) {
      const t = (i + 0.5) / segs;
      const x = lerp(x1, x2, t), z = lerp(z1, z2, t);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len / segs + 0.6, width), M.asphalt);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = -Math.atan2(z2 - z1, x2 - x1);
      m.position.set(x, heightAt(x, z) + 0.12, z);
      m.receiveShadow = true;
      this.group.add(m);
      // 中线
      if (i % 2 === 0) {
        const l = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.25), M.white);
        l.rotation.x = -Math.PI / 2; l.rotation.z = m.rotation.z;
        l.position.set(x, heightAt(x, z) + 0.16, z); this.group.add(l);
      }
    }
  }

  _house(x, z, yaw, o = {}) {
    const w = o.w || 8, d = o.d || 6, h = o.h || 3.6;
    const y = heightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z); g.rotation.y = yaw;
    const wall = new THREE.Mesh(geo.box(w, h, d), o.wall || M.cream);
    wall.position.y = h / 2; wall.castShadow = true; wall.receiveShadow = true;
    g.add(wall);
    if (o.two) {
      const w2 = new THREE.Mesh(geo.box(w * 0.86, h * 0.8, d * 0.86), o.wall || M.cream);
      w2.position.y = h + h * 0.4; w2.castShadow = true; g.add(w2);
    }
    const top = o.two ? h + h * 0.8 : h;
    const roof = prismRoof(w * 1.14, d * 1.14, 2.4, o.roof || M.roofRed);
    roof.position.y = top + 1.15; roof.castShadow = true; g.add(roof);
    // 门
    const door = new THREE.Mesh(geo.box(1.1, 2.0, 0.16), M.woodDark);
    door.position.set(-w * 0.18, 1.0, d / 2 + 0.04); g.add(door);
    // 窗
    const wm = o.lit || M.windowLit;
    for (let i = 0; i < 2; i++) {
      const win = new THREE.Mesh(geo.box(1.3, 1.2, 0.12), wm);
      win.position.set(w * 0.12 + i * 1.9, 1.9, d / 2 + 0.04); g.add(win);
    }
    if (o.two) {
      const win = new THREE.Mesh(geo.box(1.6, 1.1, 0.12), wm);
      win.position.set(-w * 0.1, h + h * 0.4, d * 0.43 + 0.04); g.add(win);
    }
    // 烟囱
    const ch = new THREE.Mesh(geo.box(0.6, 1.6, 0.6), M.concreteDark);
    ch.position.set(w * 0.28, top + 1.6, -d * 0.1); ch.castShadow = true; g.add(ch);
    this.group.add(g);
    const hx = (w / 2 + 0.35), hz = (d / 2 + 0.35);
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
    this.addBox(x, z, hx * c + hz * s, hx * s + hz * c);
    this.exclude(x, z, Math.max(w, d) * 0.8 + 3);
  }

  _yard(x, z, r) {
    // 院墙
    const y = heightAt(x, z);
    const g = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const w = i < 2 ? 14 : 0.4, d = i < 2 ? 0.4 : 11;
      const m = new THREE.Mesh(geo.box(w, 1.3, d), M.concrete);
      const ox = i < 2 ? 0 : (i === 2 ? -6.8 : 6.8);
      const oz = i < 2 ? (i === 0 ? -5.2 : 5.2) : 0;
      m.position.set(ox, 0.65, oz); m.castShadow = true; g.add(m);
    }
    g.position.set(x, y, z); g.rotation.y = 0.25; this.group.add(g);
  }

  _school(x, z) {
    const y = heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z);
    const body = new THREE.Mesh(geo.box(28, 10, 12), M.cream); body.position.y = 5; body.castShadow = true; body.receiveShadow = true; g.add(body);
    const roof = new THREE.Mesh(geo.box(29, 0.7, 13), M.roofBlue); roof.position.y = 10.3; roof.castShadow = true; g.add(roof);
    const tower = new THREE.Mesh(geo.box(4.4, 15, 4.4), M.cream2); tower.position.set(0, 7.5, 3.5); tower.castShadow = true; g.add(tower);
    const troof = prismRoof(5.2, 5.2, 2.6, M.roofRed); troof.position.set(0, 16.3, 3.5); troof.castShadow = true; g.add(troof);
    const clock = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.3, 20), M.white); clock.rotation.x = Math.PI / 2; clock.position.set(0, 12.2, 5.75); g.add(clock);
    const hand = new THREE.Mesh(geo.box(0.14, 0.9, 0.1), M.black); hand.position.set(0, 12.5, 5.95); g.add(hand);
    for (let row = 0; row < 2; row++) for (let i = 0; i < 8; i++) {
      const win = new THREE.Mesh(geo.box(2.0, 1.5, 0.14), row === 0 ? M.windowLit : M.windowBlue);
      win.position.set(-10.5 + i * 3.0, 2.8 + row * 3.4, 6.05); g.add(win);
    }
    const door = new THREE.Mesh(geo.box(2.6, 3.2, 0.2), M.woodDark); door.position.set(0, 1.6, 6.08); g.add(door);
    this.group.add(g);
    this.addBox(x, z, 14.4, 6.4);
    this.addBox(x, z + 3.5, 2.5, 2.5);
    this.exclude(x, z, 22);
  }

  _park(x, z) {
    const y = heightAt(x, z);
    // 喷泉
    const g = new THREE.Group(); g.position.set(x, y, z);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 0.9, 20), M.stone); rim.position.y = 0.45; rim.castShadow = true; g.add(rim);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 3.7, 0.2, 20), toon('#6fd9f5', { emissive: '#2aa8e0', ei: 0.7 })); water.position.y = 0.92; g.add(water);
    const mid = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 2.2, 10), M.stone); mid.position.y = 1.9; g.add(mid);
    const top = new THREE.Mesh(geo.sphere(1.0, 12, 8), toon('#9fe8ff', { emissive: '#4fc8ff', ei: 0.9 })); top.position.y = 3.2; top.scale.y = 0.8; g.add(top);
    this.group.add(g);
    this.addCircle(x, z, 4.7);
    this.exclude(x, z, 9);
    // 长椅
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + 0.5;
      const bx = x + Math.cos(a) * 7.5, bz = z + Math.sin(a) * 7.5;
      const b = new THREE.Group();
      const seat = new THREE.Mesh(geo.box(2.4, 0.16, 0.7), M.wood); seat.position.y = 0.55;
      const back = new THREE.Mesh(geo.box(2.4, 0.7, 0.14), M.wood); back.position.set(0, 0.95, -0.32);
      const l1 = new THREE.Mesh(geo.box(0.14, 0.55, 0.6), M.woodDark); l1.position.set(-1, 0.28, 0);
      const l2 = l1.clone(); l2.position.x = 1;
      b.add(seat, back, l1, l2);
      b.position.set(bx, heightAt(bx, bz), bz); b.rotation.y = -a + Math.PI / 2; b.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.group.add(b);
      this.addCircle(bx, bz, 1.2);
    }
  }

  _lamp(x, z) {
    const y = heightAt(x, z);
    const g = new THREE.Group();
    const pole = new THREE.Mesh(geo.cyl(0.1, 0.14, 4.6, 6), M.black); pole.position.y = 2.3;
    const arm = new THREE.Mesh(geo.box(1.2, 0.12, 0.12), M.black); arm.position.set(0.5, 4.55, 0);
    const bulb = new THREE.Mesh(geo.sphere(0.3, 8, 6), M.windowLit); bulb.position.set(1.05, 4.4, 0);
    g.add(pole, arm, bulb); g.position.set(x, y, z); g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.group.add(g);
    this.addCircle(x, z, 0.35);
  }

  _torii(x, z, ry) {
    const y = heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry;
    const p1 = new THREE.Mesh(geo.cyl(0.28, 0.34, 5.4, 10), M.red); p1.position.set(-2.4, 2.7, 0);
    const p2 = p1.clone(); p2.position.x = 2.4;
    const top = new THREE.Mesh(geo.box(7.4, 0.5, 0.7), M.red); top.position.y = 5.5;
    const cap = new THREE.Mesh(geo.box(8.0, 0.26, 0.9), M.black); cap.position.y = 5.86;
    const mid = new THREE.Mesh(geo.box(6.0, 0.4, 0.45), M.red); mid.position.y = 4.5;
    const plaque = new THREE.Mesh(geo.box(1.0, 1.2, 0.2), M.gold); plaque.position.set(0, 5.05, 0.4);
    g.add(p1, p2, top, cap, mid, plaque);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.group.add(g);
    this.addCircle(x - Math.cos(ry) * 2.4, z + Math.sin(ry) * 2.4, 0.6);
    this.addCircle(x + Math.cos(ry) * 2.4, z - Math.sin(ry) * 2.4, 0.6);
    this.exclude(x, z, 6);
  }

  _shrine(x, z) {
    const y = heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = Math.PI * 0.08;
    const base = new THREE.Mesh(geo.box(6, 0.8, 5), M.stone); base.position.y = 0.4; base.receiveShadow = true;
    const body = new THREE.Mesh(geo.box(4.4, 3.2, 3.6), M.wood); body.position.y = 2.4;
    const roof = prismRoof(6.0, 5.2, 2.0, M.roofRed); roof.position.y = 5.0;
    const door = new THREE.Mesh(geo.box(1.8, 2.2, 0.15), M.woodDark); door.position.set(0, 1.9, 1.85);
    const lantern1 = new THREE.Mesh(geo.box(0.5, 0.8, 0.5), M.windowLit); lantern1.position.set(-2.4, 2.4, 2.4);
    const lantern2 = lantern1.clone(); lantern2.position.x = 2.4;
    g.add(base, body, roof, door, lantern1, lantern2);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.group.add(g);
    this.addBox(x, z, 3.4, 2.9);
    this.exclude(x, z, 9);
  }

  _bigTree(x, z) {
    const y = heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.8, 13, 10), M.bark); trunk.position.y = 6.5; trunk.castShadow = true; g.add(trunk);
    const rng = makeRng(55);
    for (let i = 0; i < 7; i++) {
      const a = rng() * TAU, r = rng() * 5;
      const leaf = new THREE.Mesh(geo.ico(4.2 + rng() * 2.2, 1), i % 2 ? M.leafA : M.leafB);
      leaf.position.set(Math.cos(a) * r, 15 + rng() * 4, Math.sin(a) * r); leaf.castShadow = true;
      g.add(leaf);
    }
    this.group.add(g);
    this.addCircle(x, z, 3.0);
    this.exclude(x, z, 12);
  }

  _stones(x, z, n) {
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const px = lerp(x, 236, t) + Math.sin(i * 1.7) * 1.2;
      const pz = lerp(z, -156, t);
      const py = heightAt(px, pz);
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.8 + hash2(i, 3) * 0.8, 0.3, 1.1), M.stone);
      m.position.set(px, py + 0.12, pz); m.rotation.y = 0.5 + hash2(i, 7) * 0.6; m.receiveShadow = true;
      this.group.add(m);
    }
  }

  _futureCity() {
    const cx = -240, cz = -240;
    const y = heightAt(cx, cz);
    // 广场
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(34, 40), toon('#2e3a5c'));
    plaza.rotation.x = -Math.PI / 2; plaza.position.set(cx, y + 0.14, cz); plaza.receiveShadow = true;
    this.group.add(plaza);
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(geo.ring(9 + i * 7, 9.5 + i * 7, 48), M.techGlow);
      ring.rotation.x = -Math.PI / 2; ring.position.set(cx, y + 0.2 + i * 0.01, cz);
      ring.material = new THREE.MeshBasicMaterial({ color: i === 1 ? '#ff5fd0' : '#5fe8ff', transparent: true, opacity: 0.75, side: THREE.DoubleSide, fog: true });
      this.group.add(ring);
    }
    this.bossArena = { x: cx, z: cz, y, r: BOSS.arena };
    // 高塔
    const towers = [
      [-292, -292, 7, 46], [-188, -296, 6, 38], [-300, -196, 6, 34], [-186, -190, 7, 52],
      [-328, -246, 5.5, 30], [-156, -244, 5.5, 42], [-244, -330, 6.5, 40], [-244, -152, 6, 28],
    ];
    towers.forEach(([tx, tz, tw, th], i) => {
      const ty = heightAt(tx, tz);
      const g = new THREE.Group(); g.position.set(tx, ty, tz);
      const body = new THREE.Mesh(geo.box(tw, th, tw), i % 2 ? M.tech : M.techDark); body.position.y = th / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
      // 发光条
      for (let k = 0; k < 4; k++) {
        const strip = new THREE.Mesh(geo.box(tw * 0.55, th * 0.72, 0.2), i % 3 === 0 ? M.purpleGlow : M.techGlow);
        strip.position.set(0, th * 0.52, 0);
        strip.rotation.y = k * Math.PI / 2;
        strip.position.x = Math.sin(k * Math.PI / 2) * (tw / 2 + 0.12);
        strip.position.z = Math.cos(k * Math.PI / 2) * (tw / 2 + 0.12);
        strip.rotation.y = k * Math.PI / 2;
        g.add(strip);
      }
      const crown = new THREE.Mesh(geo.cyl(tw * 0.35, tw * 0.55, 2.2, 6), M.tech); crown.position.y = th + 1.1; g.add(crown);
      const beacon = new THREE.Mesh(geo.sphere(0.8, 10, 8), M.techGlow); beacon.position.y = th + 2.8; g.add(beacon);
      const ant = new THREE.Mesh(geo.cyl(0.12, 0.12, 5, 5), M.tech); ant.position.y = th + 5; g.add(ant);
      this.group.add(g);
      this.addBox(tx, tz, tw / 2 + 0.5, tw / 2 + 0.5);
      this.exclude(tx, tz, tw + 4);
    });
    // 空中连廊
    const bridge = new THREE.Mesh(geo.box(30, 1.4, 4), M.tech); bridge.position.set(-272, y + 22, -244); bridge.rotation.y = 0.3; bridge.castShadow = true; this.group.add(bridge);
    // 传送环门
    this.exclude(cx, cz, 30);
  }

  _cloudPlateau() {
    const cx = 80, cz = 450;
    const y = heightAt(cx, cz);
    // 云上之门
    const g = new THREE.Group(); g.position.set(cx, y, cz - 6);
    const p1 = new THREE.Mesh(geo.cyl(1.0, 1.4, 13, 10), M.cloud); p1.position.set(-4.6, 6.5, 0);
    const p2 = p1.clone(); p2.position.x = 4.6;
    const arch = new THREE.Mesh(new THREE.TorusGeometry(4.6, 1.0, 10, 24, Math.PI), M.cloud); arch.position.y = 13;
    const orb = new THREE.Mesh(geo.sphere(1.5, 14, 10), M.ice); orb.position.y = 14.5; orb.scale.y = 1.2;
    g.add(p1, p2, arch, orb); g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.group.add(g);
    this.addCircle(cx - 4.6, cz - 6, 1.6); this.addCircle(cx + 4.6, cz - 6, 1.6);
    this.exclude(cx, cz, 12);
    // 冰晶柱
    const rng = makeRng(909);
    for (let i = 0; i < 14; i++) {
      const a = rng() * TAU, r = 24 + rng() * 80;
      const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r;
      const h = 3 + rng() * 7;
      const py = heightAt(px, pz);
      const c = new THREE.Mesh(geo.cone(0.8 + rng() * 1.2, h, 6), i % 3 === 0 ? M.ice : M.cloud);
      c.position.set(px, py + h / 2 - 0.3, pz); c.rotation.z = (rng() - 0.5) * 0.25; c.castShadow = true;
      this.group.add(c);
      if (h > 5) this.addCircle(px, pz, 1.1);
    }
    // 浮空石
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU + 0.4, r = 36 + (i % 3) * 14;
      const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r;
      const s = 2.5 + (i % 4);
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), i % 2 ? M.cloud : M.stone);
      rock.position.set(px, y + 14 + (i % 3) * 7, pz); rock.scale.y = 0.7; rock.rotation.set(i, i * 2, i);
      rock.userData.float = { base: rock.position.y, phase: i * 1.3, amp: 1.2 + (i % 3) * 0.6 }; if (!this.quality.liteSky) rock.userData.noMerge = true;
      this.group.add(rock);
      if (!this.quality.liteSky) { if (!this.floaters) this.floaters = []; this.floaters.push(rock); }
    }
  }

  _coast() {
    // 灯塔
    const lx = 424, lz = 248; const ly = heightAt(lx, lz);
    const g = new THREE.Group(); g.position.set(lx, ly, lz);
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(2.2 - i * 0.3, 2.5 - i * 0.3, 3.2, 14), i % 2 ? M.white : M.red);
      seg.position.y = 1.6 + i * 3.2; seg.castShadow = true; g.add(seg);
    }
    const lamp = new THREE.Mesh(geo.sphere(1.5, 14, 10), toon('#fff3a8', { emissive: '#ffd84d', ei: 1.4 })); lamp.position.y = 14.2; g.add(lamp);
    const cap = new THREE.Mesh(geo.cone(2.0, 2.4, 12), M.red); cap.position.y = 16.4; g.add(cap);
    this.group.add(g);
    this.addCircle(lx, lz, 3.0);
    this.exclude(lx, lz, 7);
    // 栈桥（向东南伸向海面）
    const dirX = 0.7071, dirZ = 0.7071;
    for (let i = 0; i < 16; i++) {
      const d = 18 + i * 2.4;
      const px = 380 + dirX * d, pz = 290 + dirZ * d;
      const plank = new THREE.Mesh(geo.box(5.2, 0.25, 2.2), M.wood);
      plank.position.set(px, 0.9, pz); plank.rotation.y = -Math.PI / 4; plank.castShadow = true; plank.receiveShadow = true;
      this.group.add(plank);
      if (i % 3 === 0) {
        const post = new THREE.Mesh(geo.cyl(0.18, 0.2, 3.2, 6), M.woodDark);
        post.position.set(px - dirZ * 2.2, -0.4, pz + dirX * 2.2); this.group.add(post);
        const post2 = post.clone(); post2.position.set(px + dirZ * 2.2, -0.4, pz - dirX * 2.2); this.group.add(post2);
      }
    }
    // 遮阳伞
    const rng = makeRng(321);
    for (let i = 0; i < 5; i++) {
      const px = 350 + rng() * 60, pz = 262 + rng() * 60;
      const py = heightAt(px, pz);
      if (py > 3.2) continue;
      const u = new THREE.Group();
      const pole = new THREE.Mesh(geo.cyl(0.07, 0.07, 2.6, 6), M.white); pole.position.y = 1.3;
      const top = new THREE.Mesh(geo.cone(2.0, 0.9, 10), i % 2 ? M.red : M.gold); top.position.y = 2.8;
      u.add(pole, top); u.position.set(px, py, pz); this.group.add(u);
      this.addCircle(px, pz, 0.4);
    }
    // 棕榈树
    for (let i = 0; i < 8; i++) {
      const a = rng() * TAU, r = 20 + rng() * 50;
      const px = 380 + Math.cos(a) * r, pz = 290 + Math.sin(a) * r;
      const py = heightAt(px, pz);
      if (py < 1.0 || py > 4) continue;
      const t = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.36, 6.5, 7), M.bark); trunk.position.y = 3.2; trunk.rotation.z = 0.12;
      for (let k = 0; k < 5; k++) {
        const leaf = new THREE.Mesh(geo.box(3.4, 0.14, 0.8), M.leafPalm);
        leaf.position.set(Math.cos(k / 5 * TAU) * 1.5, 6.5, Math.sin(k / 5 * TAU) * 1.5);
        leaf.rotation.y = -k / 5 * TAU; leaf.rotation.z = -0.35; leaf.castShadow = true; t.add(leaf);
      }
      t.add(trunk); t.position.set(px, py, pz); this.group.add(t);
      this.addCircle(px, pz, 0.5);
    }
  }

  _windmill(x, z) {
    const y = heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = 0.5;
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.6, 10, 8), toon('#f6ead2')); tower.position.y = 5; tower.castShadow = true;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.1, 0.5, 8), toon('#2fc4b2')); band.position.y = 4;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(2.2, 2.6, 8), toon('#ff8452')); cap.position.y = 11.3; cap.castShadow = true;
    const door = new THREE.Mesh(geo.box(1.1, 1.9, 0.3), M.woodDark); door.position.set(0, 0.95, 2.35);
    const win = new THREE.Mesh(geo.box(0.8, 0.8, 0.2), M.windowLit); win.position.set(0, 7, 1.85);
    g.add(tower, band, cap, door, win);
    const hub = new THREE.Group(); hub.position.set(0, 9.4, 1.9); hub.userData.noMerge = true;
    const hubBall = new THREE.Mesh(geo.sphere(0.45, 10, 8), toon('#ffc83d'));
    hub.add(hubBall);
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group(); arm.rotation.z = i * Math.PI / 2;
      const spar = new THREE.Mesh(geo.box(0.22, 6.2, 0.16), M.woodDark); spar.position.y = 3.1;
      const sail = new THREE.Mesh(geo.box(1.4, 4.6, 0.08), toon(i % 2 ? '#fff4e0' : '#ffd6c4')); sail.position.set(0.8, 3.6, 0);
      arm.add(spar, sail); hub.add(arm);
    }
    g.add(hub);
    mergeVC(hub, { toonMat: vcToon() });
    this.group.add(g);
    this.windmillHub = hub;
    this.addCircle(x, z, 2.7);
  }

  _waypoint(wp) {
    const y = heightAt(wp.x, wp.z);
    const g = new THREE.Group(); g.position.set(wp.x, y, wp.z);
    // 星门：石质底座 + 双立柱 + 悬浮星环
    const base = new THREE.Mesh(geo.cyl(1.9, 2.2, 0.45, 12), M.stone); base.position.y = 0.22; base.receiveShadow = true;
    const pillarMat = toon('#2fc4b2', { emissive: '#108a80', ei: 0.3 });
    const postL = new THREE.Mesh(geo.cyl(0.22, 0.3, 3.4, 8), pillarMat); postL.position.set(-1.4, 1.9, 0); postL.castShadow = true;
    const postR = postL.clone(); postR.position.x = 1.4;
    const capL = new THREE.Mesh(geo.ico(0.34, 0), M.gold); capL.position.set(-1.4, 3.75, 0);
    const capR = capL.clone(); capR.position.x = 1.4;
    const arc = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.12, 6, 20, Math.PI), pillarMat); arc.position.y = 3.6;
    const portalMat = new THREE.MeshBasicMaterial({ color: '#3a4a6a', transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, fog: false });
    const portal = new THREE.Mesh(new THREE.CircleGeometry(1.15, 24), portalMat); portal.position.set(0, 2.2, 0); portal.userData.noMerge = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.08, 6, 24), basic('#ffe27a', { transparent: true, opacity: 0 })); ring.position.set(0, 2.2, 0.05); ring.userData.noMerge = true;
    g.add(base, postL, postR, capL, capR, arc, portal, ring);
    this.group.add(g);
    this.addCircle(wp.x - 1.4, wp.z, 0.45); this.addCircle(wp.x + 1.4, wp.z, 0.45);
    this.exclude(wp.x, wp.z, 5);
    this.waypointObjs.push({ id: wp.id, name: wp.name, x: wp.x, z: wp.z, y, group: g, portal, ring, portalMat, active: false, t: Math.random() * 6 });
  }

  _portal(x, z) {
    const y = heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y + 4.2, z);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.0, 0.42, 12, 48), M.purpleGlow); ring.castShadow = true;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.12, 8, 48), M.gold); ring2.rotation.z = 0.6;
    const coreMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: { value: 0 }, uOpen: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        varying vec2 vUv; uniform float uTime, uOpen;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        void main(){
          vec2 p = vUv - 0.5; float r = length(p);
          float a = atan(p.y, p.x);
          float sw = sin(a*3.0 + r*14.0 - uTime*2.0)*0.5+0.5;
          vec3 c1 = vec3(0.35,0.25,0.95), c2 = vec3(0.35,0.9,1.0), c3 = vec3(1.0,0.4,0.85);
          vec3 col = mix(c1, c2, sw);
          col = mix(col, c3, smoothstep(0.25,0.0,r)*0.6);
          float alpha = smoothstep(0.5, 0.42, r) * (0.35 + uOpen*0.6) * (0.55 + sw*0.45);
          gl_FragColor = vec4(col*(0.7+uOpen*0.8), alpha);
        }`,
    });
    const core = new THREE.Mesh(new THREE.CircleGeometry(3.9, 40), coreMat); core.position.z = 0.01;
    g.userData.noMerge = true;
    g.add(ring, ring2, core);
    this.group.add(g);
    return { group: g, ring, ring2, core, coreMat, open: 0, target: 0 };
  }

  _npc(x, z) {
    // 米洛爷爷：戴护目镜、留白胡子的发明家
    const y = heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = Math.PI * 0.9;
    const skin = toon('#f2c8a0'), coat = toon('#6b5bd6'), apron = toon('#c98a4a'), beard = toon('#f4f1ea');
    const head = new THREE.Group(); head.position.y = 1.55;
    const face = new THREE.Mesh(geo.sphere(0.34, 14, 10), skin);
    const bd = new THREE.Mesh(geo.sphere(0.3, 12, 8), beard); bd.position.set(0, -0.2, 0.12); bd.scale.set(1, 0.8, 0.8);
    const hairL = new THREE.Mesh(geo.sphere(0.16, 8, 6), beard); hairL.position.set(-0.3, 0.08, -0.05);
    const hairR = hairL.clone(); hairR.position.x = 0.3;
    const nose = new THREE.Mesh(geo.sphere(0.07, 8, 6), toon('#e8a07a')); nose.position.set(0, -0.02, 0.33);
    const goggleBand = new THREE.Mesh(geo.torus(0.33, 0.035, 6, 20), M.black); goggleBand.rotation.x = Math.PI / 2; goggleBand.position.y = 0.16;
    const gL = new THREE.Mesh(geo.cyl(0.1, 0.1, 0.08, 12), toon('#8fe8ff', { emissive: '#3ac8ff', ei: 0.5 })); gL.rotation.x = Math.PI / 2; gL.position.set(-0.12, 0.2, 0.3);
    const gR = gL.clone(); gR.position.x = 0.12;
    head.add(face, bd, hairL, hairR, nose, goggleBand, gL, gR);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 0.95, 12), coat); body.position.y = 0.82;
    const ap = new THREE.Mesh(geo.box(0.42, 0.6, 0.06), apron); ap.position.set(0, 0.78, 0.33);
    const armL = new THREE.Mesh(geo.capsule(0.08, 0.38, 6), coat); armL.position.set(-0.4, 0.9, 0); armL.rotation.z = 0.25;
    const armR = armL.clone(); armR.position.x = 0.4; armR.rotation.z = -0.25;
    const wrench = new THREE.Mesh(geo.box(0.06, 0.4, 0.06), M.concreteDark); wrench.position.set(0.5, 0.6, 0.08);
    const legL = new THREE.Mesh(geo.capsule(0.09, 0.2, 6), toon('#3b3b4f')); legL.position.set(-0.13, 0.2, 0);
    const legR = legL.clone(); legR.position.x = 0.13;
    g.add(head, body, ap, armL, armR, wrench, legL, legR);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
    for (const m of [face, body, armL, armR]) addOutline(m, 1.06);
    // NPC 合批：身体与头部各自合成 1 个卡通网格 + 描边网格
    head.userData.noMerge = true;
    const npcMat = vcToon();
    mergeVC(g, { toonMat: npcMat });
    head.userData.noMerge = false; mergeVC(head, { toonMat: npcMat }); head.userData.noMerge = true;
    for (const c of g.children) if (c !== head) { c.matrixAutoUpdate = false; c.updateMatrix(); }
    g.userData.noMerge = true;
    this.group.add(g);
    this.addCircle(x, z, 0.55);
    return { group: g, x, z, y, head };
  }

  // ---------- 植被实例化 ----------
  _buildVegetation() {
    const rng = makeRng(20261223);
    const density = this.quality.vegDensity;
    const cellSize = 1600 / 6;
    const cells = new Map();
    const regionWeight = { hill: 5.2, cloud: 1.3, coast: 1.1, town: 1.0, future: 0, lot: 0.15 };
    const inExcl = (x, z, pad = 0) => {
      for (const e of this.excl) { const dx = x - e.x, dz = z - e.z; if (dx * dx + dz * dz < (e.r + pad) * (e.r + pad)) return true; }
      return false;
    };
    const nearRoad = (x, z) => (Math.abs(z - 120) < 7 && x > -360 && x < -100) || (Math.abs(x + 230) < 7 && z > 4 && z < 236);

    // 200m 单元：树与岩石
    for (let cz = -3; cz < 3; cz++) for (let cx = -3; cx < 3; cx++) {
      const wx = cx * cellSize + cellSize / 2, wz = cz * cellSize + cellSize / 2;
      let w = 1.6;
      for (const r of REGIONS) {
        const d = Math.hypot(wx - r.x, wz - r.z);
        if (d < r.r * 1.15) w = Math.max(w, regionWeight[r.id] ?? 1.5);
      }
      let n = Math.round(w * density * 6.4 * (0.75 + rng() * 0.5));
      const cell = { cx, cz, trees: [], rocks: [] };
      for (let i = 0; i < n; i++) {
        const x = cx * cellSize + rng() * cellSize, z = cz * cellSize + rng() * cellSize;
        const h = heightAt(x, z);
        if (h < 1.1 || h > 66) continue;
        if (slopeAt(x, z) > 0.72) continue;
        if (inExcl(x, z, 2) || nearRoad(x, z)) continue;
        if (Math.hypot(x - 380, z - 290) < 26) continue;
        let type = 'broad';
        const hillD = Math.hypot(x - 235, z + 155);
        if (hillD < 190 && rng() < 0.45) type = 'pine';
        if (h > 50) type = 'cloud';
        cell.trees.push({ x, z, y: h, s: 0.75 + rng() * 0.7, type, rot: rng() * TAU, tint: rng() });
      }
      const rn = Math.round(density * 5.2);
      for (let i = 0; i < rn; i++) {
        const x = cx * cellSize + rng() * cellSize, z = cz * cellSize + rng() * cellSize;
        const h = heightAt(x, z);
        if (h > 0.8 && h < 62 && !inExcl(x, z, 3) && slopeAt(x, z) < 0.6) cell.rocks.push({ x, z, y: h, s: 0.6 + rng() * 1.5, rot: rng() * TAU });
      }
      if (cell.trees.length || cell.rocks.length) cells.set(cx + ',' + cz, cell);
    }

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const lite = !!this.quality.liteSky;
    const trunkGeo = new THREE.CylinderGeometry(0.26, 0.42, 3.4, lite ? 5 : 6, 1, lite);
    const leafGeo = new THREE.IcosahedronGeometry(1.5, lite ? 0 : 1);
    const coneGeo = new THREE.ConeGeometry(1.55, 3.6, lite ? 6 : 7, 1, lite);
    const rockGeo = new THREE.DodecahedronGeometry(0.9, 0);
    const trunkMat = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: GRADIENT });
    const leafMat = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: GRADIENT });
    const rockMat = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: GRADIENT });

    for (const cell of cells.values()) {
      const grp = new THREE.Group();
      grp.userData.cx = cell.cx * cellSize + cellSize / 2; grp.userData.cz = cell.cz * cellSize + cellSize / 2;
      const trees = cell.trees;
      if (trees.length) {
        const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
        const broad = trees.filter((t) => t.type !== 'pine');
        const pines = trees.filter((t) => t.type === 'pine');
        trees.forEach((t, ti) => {
          dummy.position.set(t.x, t.y + 1.7 * t.s, t.z); dummy.rotation.set(0, t.rot, 0); dummy.scale.setScalar(t.s); dummy.updateMatrix();
          trunks.setMatrixAt(ti, dummy.matrix);
          col.set(t.type === 'cloud' ? '#9fb6c9' : '#8a5a3c').multiplyScalar(0.85 + t.tint * 0.3);
          trunks.setColorAt(ti, col);
        });
        trunks.instanceMatrix.needsUpdate = true; if (trunks.instanceColor) trunks.instanceColor.needsUpdate = true;
        trunks.castShadow = !!this.quality.shadows; trunks.frustumCulled = false;
        grp.add(trunks);
        if (broad.length) {
          const leaves = new THREE.InstancedMesh(leafGeo, leafMat, broad.length * 2);
          let li = 0;
          for (const t of broad) {
            const base = t.type === 'cloud' ? ['#d7ecff', '#bfdcf5'] : (t.tint > 0.5 ? ['#4fbb5a', '#3fa257'] : ['#5fc866', '#48ad5c']);
            for (let b = 0; b < 2; b++) {
              const ox = Math.cos(b * 2.6 + t.rot) * 0.7 * t.s, oz = Math.sin(b * 2.6 + t.rot) * 0.7 * t.s;
              const oy = (b === 0 ? 4.3 : 3.5) * t.s;
              const sc = (b === 0 ? 1.3 : 1.0) * t.s;
              dummy.position.set(t.x + ox, t.y + oy, t.z + oz); dummy.rotation.set(0, t.rot + b, 0); dummy.scale.set(sc, sc * 0.92, sc); dummy.updateMatrix();
              leaves.setMatrixAt(li, dummy.matrix);
              col.set(base[b]).multiplyScalar(0.9 + t.tint * 0.2); leaves.setColorAt(li, col); li++;
            }
          }
          leaves.instanceMatrix.needsUpdate = true; if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
          leaves.castShadow = !!this.quality.shadows; leaves.frustumCulled = false;
          grp.add(leaves);
        }
        if (pines.length) {
          const cones = new THREE.InstancedMesh(coneGeo, leafMat, pines.length * 2);
          let ci = 0;
          for (const t of pines) {
            for (let b = 0; b < 2; b++) {
              dummy.position.set(t.x, t.y + (3.6 + b * 2.0) * t.s, t.z); dummy.rotation.set(0, t.rot, 0);
              dummy.scale.set((1 - b * 0.22) * t.s, (1 - b * 0.12) * t.s, (1 - b * 0.22) * t.s); dummy.updateMatrix();
              cones.setMatrixAt(ci, dummy.matrix);
              col.set(b === 0 ? '#2e8757' : '#3a9d63').multiplyScalar(0.85 + t.tint * 0.3); cones.setColorAt(ci, col); ci++;
            }
          }
          cones.instanceMatrix.needsUpdate = true; if (cones.instanceColor) cones.instanceColor.needsUpdate = true;
          cones.castShadow = !!this.quality.shadows; cones.frustumCulled = false;
          grp.add(cones);
        }
      }
      if (cell.rocks.length) {
        const rm = new THREE.InstancedMesh(rockGeo, rockMat, cell.rocks.length);
        cell.rocks.forEach((r, i) => {
          dummy.position.set(r.x, r.y + 0.35 * r.s, r.z); dummy.rotation.set(r.rot, r.rot * 1.3, r.rot * 0.7); dummy.scale.set(r.s, r.s * 0.75, r.s); dummy.updateMatrix();
          rm.setMatrixAt(i, dummy.matrix); col.set(i % 2 ? '#9aa1b0' : '#868d9c'); rm.setColorAt(i, col);
        });
        rm.instanceMatrix.needsUpdate = true; if (rm.instanceColor) rm.instanceColor.needsUpdate = true;
        rm.castShadow = !!this.quality.shadows; rm.frustumCulled = false;
        grp.add(rm);
      }
      if (grp.children.length && this.quality.liteSky) {
        // 低配：整格树木 + 岩石烘焙为 1 个顶点色网格（4 个 draw call → 1 个）
        if (!this._vegVC) this._vegVC = new THREE.MeshToonMaterial({ color: '#ffffff', vertexColors: true, gradientMap: GRADIENT });
        const baked = bakeInstanced(grp.children.filter((c) => c.isInstancedMesh), this._vegVC);
        for (const ch of [...grp.children]) grp.remove(ch);
        grp.add(baked);
      }
      if (grp.children.length) {
        grp.matrixAutoUpdate = false;
        for (const ch of grp.children) ch.matrixAutoUpdate = false;
        this.group.add(grp); this.cells.push(grp);
        grp.updateMatrixWorld(true); grp.matrixWorldAutoUpdate = false;
      }
    }

    // 100m 单元：草与花（仅近处显示）
    this.grassCells = [];
    if (this.quality.grass > 0) {
      const grassGeo = new THREE.ConeGeometry(0.06, 0.44, 3);
      const grassMat = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: GRADIENT });
      for (let cz = -8; cz < 8; cz++) for (let cx = -8; cx < 8; cx++) {
        const wx = cx * 100 + 50, wz = cz * 100 + 50;
        let w = 1.0;
        for (const r of REGIONS) { const d = Math.hypot(wx - r.x, wz - r.z); if (d < r.r) w = Math.max(w, regionWeight[r.id] ?? 1.0); }
        if (w <= 0.2) continue;
        const n = Math.round(130 * (this.quality.grass / 1400) * Math.min(1, w));
        if (n <= 0) continue;
        const list = [];
        for (let k = 0; k < n; k++) {
          const gx = cx * 100 + rng() * 100, gz = cz * 100 + rng() * 100;
          const gh = heightAt(gx, gz);
          if (gh < 1.0 || gh > 48) continue;
          if (inExcl(gx, gz, 0) || nearRoad(gx, gz)) continue;
          list.push({ x: gx, z: gz, y: gh, s: 0.55 + rng() * 0.8, rot: rng() * TAU, flower: rng() < 0.1 ? (rng() < 0.5 ? 0 : 1) : -1 });
        }
        if (!list.length) continue;
        const gm = new THREE.InstancedMesh(grassGeo, grassMat, list.length);
        list.forEach((g, i) => {
          const gs = g.flower >= 0 ? g.s * 0.55 : g.s;
          dummy.position.set(g.x, g.y + 0.21 * gs, g.z); dummy.rotation.set(0, g.rot, 0); dummy.scale.set(gs, gs * (0.8 + (i % 3) * 0.25), gs); dummy.updateMatrix();
          gm.setMatrixAt(i, dummy.matrix);
          if (g.flower >= 0) col.set(g.flower === 0 ? '#ffe45c' : '#ff9ad5'); else col.set(i % 3 === 0 ? '#7ad86a' : '#5cc45c');
          gm.setColorAt(i, col);
        });
        gm.instanceMatrix.needsUpdate = true; if (gm.instanceColor) gm.instanceColor.needsUpdate = true;
        gm.frustumCulled = false;
        gm.matrixAutoUpdate = false;
        const grp = new THREE.Group(); grp.userData.cx = wx; grp.userData.cz = wz; grp.add(gm); grp.matrixAutoUpdate = false;
        this.group.add(grp); this.grassCells.push(grp);
        grp.updateMatrixWorld(true); grp.matrixWorldAutoUpdate = false;
      }
    }
  }


  update(dt, px, pz, camera) {
    const drawDist = this.scene.fog.far;
    const mul = this.drawMul || 1;
    for (const c of this.cells) {
      const d = Math.hypot(c.userData.cx - px, c.userData.cz - pz);
      c.visible = d < (drawDist + 150) * mul;
    }
    if (this.landmarkCells) for (const c of this.landmarkCells) {
      c.mesh.visible = Math.hypot(c.x - px, c.z - pz) - c.r < drawDist * mul + 40;
    }
    if (this.grassCells) for (const c of this.grassCells) {
      const d = Math.hypot(c.userData.cx - px, c.userData.cz - pz);
      c.visible = d < Math.min(drawDist, 140) * mul;
    }
    if (this.floaters) for (const f of this.floaters) {
      const u = f.userData.float;
      f.position.y = u.base + Math.sin(performance.now() * 0.0006 + u.phase) * u.amp;
      f.rotation.y += dt * 0.1;
    }
    // 星门激活动画
    if (!this._wpColA) { this._wpColA = new THREE.Color('#ff9ad8'); this._wpColB = new THREE.Color('#3a4a6a'); }
    for (const wp of this.waypointObjs) {
      wp.t += dt;
      wp.portalMat.color.lerp(wp.active ? this._wpColA : this._wpColB, Math.min(1, dt * 4));
      wp.portalMat.opacity = lerp(wp.portalMat.opacity, wp.active ? 0.85 + Math.sin(wp.t * 3) * 0.1 : 0.55, Math.min(1, dt * 4));
      wp.ring.material.opacity = wp.active ? 0.7 + Math.sin(wp.t * 3) * 0.3 : 0;
      wp.ring.rotation.z += dt * 0.8;
    }
    if (this.portal) {
      this.portal.ring.rotation.z += dt * 0.5;
      this.portal.ring2.rotation.z -= dt * 0.7;
      this.portal.open = lerp(this.portal.open, this.portal.target, Math.min(1, dt * 3));
      this.portal.coreMat.uniforms.uTime.value += dt;
      this.portal.coreMat.uniforms.uOpen.value = this.portal.open;
      this.portal.group.position.y = heightAt(this.portal.group.position.x, this.portal.group.position.z) + 4.2 + Math.sin(performance.now() * 0.001) * 0.25;
      const sc = 0.85 + this.portal.open * 0.25;
      this.portal.ring.scale.setScalar(sc); this.portal.ring2.scale.setScalar(sc);
      this.portal.core.scale.setScalar(sc);
    }
    if (this.npc) this.npc.head.position.y = 1.55 + Math.sin(performance.now() * 0.002) * 0.02;
    if (this.windmillHub) this.windmillHub.rotation.z -= dt * 0.6;
  }
}
