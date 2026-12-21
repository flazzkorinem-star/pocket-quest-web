import * as THREE from 'three';

window.__pocketQuestErrors = [];
window.addEventListener('error', (event) => window.__pocketQuestErrors.push(event.message || String(event.error || event)));
window.addEventListener('unhandledrejection', (event) => window.__pocketQuestErrors.push(String(event.reason || event)));
window.__pocketQuestDebug = { status: () => ({ boot: 'starting', errors: window.__pocketQuestErrors.slice() }) };

const canvas = document.querySelector('#scene');
const minimap = document.querySelector('#minimap');
const miniCtx = minimap.getContext('2d');
const startScreen = document.querySelector('#start-screen');
const complete = document.querySelector('#complete');
const toast = document.querySelector('#toast');
const interact = document.querySelector('#interact');
const missionText = document.querySelector('#mission-text');
const gadgetText = document.querySelector('#gadget-text');
const gadgetBar = document.querySelector('#gadget-bar');
const energyText = document.querySelector('#energy-text');
const energyBar = document.querySelector('#energy-bar');
const fpsLabel = document.querySelector('#fps');
const qualityLabel = document.querySelector('#quality');
const targetCard = document.querySelector('#target-card');
const targetName = document.querySelector('#target-name');
const targetMeta = document.querySelector('#target-meta');

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, smoothing, dt) => lerp(a, b, 1 - Math.exp(-smoothing * dt));
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#071a30');
scene.fog = new THREE.Fog('#071a30', 35, 145);
const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, .1, 220);
camera.position.set(10, 8, 12);

const ambient = new THREE.HemisphereLight('#b8eaff', '#09233b', 1.8);
scene.add(ambient);
const keyLight = new THREE.DirectionalLight('#e8fbff', 2.5);
keyLight.position.set(-20, 32, 10);
scene.add(keyLight);
const fillLight = new THREE.PointLight('#4cc8ff', 35, 42, 2);
fillLight.position.set(0, 7, 0);
scene.add(fillLight);

const world = new THREE.Group();
scene.add(world);
const deco = new THREE.Group();
world.add(deco);

const materials = {
  ground: new THREE.MeshStandardMaterial({ color: '#123552', roughness: .88, metalness: .08 }),
  groundTop: new THREE.MeshStandardMaterial({ color: '#1f5c70', roughness: .86, metalness: .02 }),
  island: new THREE.MeshStandardMaterial({ color: '#193e57', roughness: .9 }),
  islandTop: new THREE.MeshStandardMaterial({ color: '#2a7d86', roughness: .84 }),
  cyan: new THREE.MeshStandardMaterial({ color: '#40c9ef', emissive: '#0e4f77', emissiveIntensity: .7, metalness: .32, roughness: .34 }),
  blue: new THREE.MeshStandardMaterial({ color: '#1d7fb1', emissive: '#062e4c', emissiveIntensity: .4, metalness: .28, roughness: .38 }),
  dark: new THREE.MeshStandardMaterial({ color: '#091a2d', roughness: .5, metalness: .38 }),
  red: new THREE.MeshStandardMaterial({ color: '#f05a65', emissive: '#7d1f2e', emissiveIntensity: .72, roughness: .35 }),
  yellow: new THREE.MeshStandardMaterial({ color: '#ffdb73', emissive: '#ac6b1a', emissiveIntensity: .8, roughness: .28 }),
  purple: new THREE.MeshStandardMaterial({ color: '#8a68ff', emissive: '#4220ad', emissiveIntensity: 1.25, roughness: .35 }),
  tree: new THREE.MeshStandardMaterial({ color: '#2bc490', emissive: '#063f45', emissiveIntensity: .3, roughness: .9 }),
  treeDark: new THREE.MeshStandardMaterial({ color: '#144c62', roughness: .9 }),
};

function mat(color, emissive = color, intensity = 0.2, roughness = .55) {
  return new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: intensity, roughness, metalness: .12 });
}
function mesh(geometry, material, position, parent = deco) {
  const m = new THREE.Mesh(geometry, material);
  if (position) m.position.set(position.x || 0, position.y || 0, position.z || 0);
  parent.add(m);
  return m;
}

// A broad, low-poly island keeps the prototype readable without expensive terrain shaders.
mesh(new THREE.CylinderGeometry(68, 75, 1.3, 48), materials.ground, { y: -0.9 });
mesh(new THREE.CylinderGeometry(61, 63, .25, 48), materials.groundTop, { y: -.18 });
const grid = new THREE.GridHelper(120, 30, '#25607a', '#123d56');
grid.position.y = -.02;
grid.material.transparent = true;
grid.material.opacity = .22;
deco.add(grid);
// A sparse star field adds depth without a heavy skybox or texture download.
const starPositions = [];
for (let i = 0; i < 180; i++) {
  const angle = Math.random() * Math.PI * 2;
  const radius = 58 + Math.random() * 70;
  starPositions.push(Math.cos(angle) * radius, 18 + Math.random() * 42, Math.sin(angle) * radius);
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#a9eaff', size: .12, transparent: true, opacity: .68, sizeAttenuation: true }));
deco.add(stars);

const islandPositions = [
  [-32, 1.5, -25, 12], [-18, .6, 34, 15], [20, 1.2, -33, 14], [35, .8, 22, 13],
  [-43, .9, 8, 10], [43, 1.1, -10, 9], [5, .6, 42, 11], [-4, .7, -42, 10]
];
for (const [x, y, z, r] of islandPositions) {
  const g = new THREE.Group();
  g.position.set(x, y - .7, z);
  g.rotation.y = Math.random() * Math.PI;
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.08, 2.4, 9), materials.island));
  const top = new THREE.Mesh(new THREE.CylinderGeometry(r * .88, r * .9, .28, 9), materials.islandTop);
  top.position.y = 1.25;
  g.add(top);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r * .78, .06, 6, 18), materials.cyan);
  rim.rotation.x = Math.PI / 2; rim.position.y = 1.4; g.add(rim);
  world.add(g);
}

function addTree(x, z, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.22 * scale, .32 * scale, 2.2 * scale, 6), materials.treeDark);
  trunk.position.y = 1.1 * scale;
  g.add(trunk);
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4 * scale, 1), materials.tree);
  crown.position.y = 2.6 * scale;
  g.add(crown);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(1.05 * scale, .025, 6, 24), materials.cyan);
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 2.5 * scale;
  g.add(halo);
  deco.add(g);
}
for (const [x, z, s] of [[-40,-34,1.2],[-34,-30,.8],[-28,-27,.95],[-25,27,1.1],[-13,31,.8],[14,35,1.25],[25,31,.75],[32,29,1.1],[36,-29,1.1],[30,-34,.8],[-44,17,.85],[43,12,.9],[45,-16,.75],[-49,-6,.8],[14,-44,.9]]) addTree(x, z, s);

// Central folded gate: the quest anchor and visual landmark.
const gate = new THREE.Group();
gate.position.set(0, 0, 0);
const gateRing = new THREE.Mesh(new THREE.TorusGeometry(4.4, .32, 10, 40), materials.cyan);
gateRing.rotation.x = Math.PI / 2;
gateRing.position.y = 4.4;
gate.add(gateRing);
const gateRing2 = new THREE.Mesh(new THREE.TorusGeometry(3.3, .12, 8, 32), materials.yellow);
gateRing2.rotation.x = Math.PI / 2;
gateRing2.position.y = 4.4;
gate.add(gateRing2);
const gatePillarMat = mat('#183e5e', '#0f5f7c', .45, .4);
for (const x of [-4.15, 4.15]) {
  const pillar = new THREE.Mesh(new THREE.BoxGeometry(.7, 7, .7), gatePillarMat);
  pillar.position.set(x, 3.1, 0);
  gate.add(pillar);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(.55, 10, 8), materials.red);
  cap.position.set(x, 6.7, 0);
  gate.add(cap);
}
const gateCore = new THREE.Mesh(new THREE.SphereGeometry(2.1, 18, 12), materials.purple);
gateCore.position.y = 4.4;
gateCore.scale.set(1, .22, 1);
gate.add(gateCore);
world.add(gate);

// Original mechanical companion: blue alloy body, red scarf energy loop, yellow bell.
const player = new THREE.Group();
player.position.set(0, .55, 12);
world.add(player);
const playerBody = new THREE.Mesh(new THREE.SphereGeometry(1.18, 14, 10), materials.cyan);
playerBody.scale.set(1, 1.08, .9);
playerBody.position.y = 1.25;
player.add(playerBody);
const belly = new THREE.Mesh(new THREE.SphereGeometry(.74, 12, 8), mat('#d9f8ff', '#7ccce8', .18, .28));
belly.scale.set(1, .82, .23);
belly.position.set(0, 1.17, .98);
player.add(belly);
const head = new THREE.Mesh(new THREE.SphereGeometry(1.42, 16, 12), materials.blue);
head.position.y = 2.45;
player.add(head);
const eyeMat = mat('#f4fbff', '#8edcff', .15, .25);
for (const x of [-.48, .48]) {
  const eye = new THREE.Mesh(new THREE.SphereGeometry(.34, 10, 8), eyeMat);
  eye.scale.z = .38; eye.position.set(x, 2.62, 1.28); player.add(eye);
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(.12, 8, 6), materials.dark);
  pupil.position.set(x, 2.62, 1.56); player.add(pupil);
}
const nose = new THREE.Mesh(new THREE.SphereGeometry(.12, 8, 6), materials.red);
nose.position.set(0, 2.28, 1.52); player.add(nose);
const scarf = new THREE.Mesh(new THREE.TorusGeometry(1.18, .13, 8, 22), materials.red);
scarf.rotation.x = Math.PI / 2; scarf.position.y = 1.76; player.add(scarf);
const bell = new THREE.Mesh(new THREE.SphereGeometry(.22, 10, 8), materials.yellow);
bell.position.set(0, 1.63, 1.36); player.add(bell);
const pocket = new THREE.Mesh(new THREE.TorusGeometry(.45, .12, 8, 20, Math.PI), mat('#b9f0ff', '#2d9cc9', .28, .32));
pocket.rotation.z = Math.PI; pocket.position.set(0, 1.2, 1.2); player.add(pocket);
const earMat = materials.cyan;
for (const x of [-.88, .88]) {
  const ear = new THREE.Mesh(new THREE.SphereGeometry(.45, 10, 8), earMat);
  ear.scale.set(.72, 1.28, .52); ear.position.set(x, 3.25, 0); player.add(ear);
}
for (const x of [-.55, .55]) {
  const foot = new THREE.Mesh(new THREE.SphereGeometry(.38, 10, 8), materials.blue);
  foot.scale.set(1.05, .58, 1.2); foot.position.set(x, .32, .45); player.add(foot);
}
const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.3, 24), new THREE.MeshBasicMaterial({ color: '#020914', transparent: true, opacity: .42 }));
shadow.rotation.x = -Math.PI / 2; shadow.position.y = .02; player.add(shadow);

const artifactData = [
  ['缩小灯', '小灯的比例有点不讲理。', '#ffcf66', [-20, 0, -25]],
  ['任意门钥匙', '通往下一片浮岛的门缝。', '#ff7d91', [28, 0, -29]],
  ['竹蜻蜓芯片', '旋转时会发出轻微风声。', '#63e5ff', [38, 0, 17]],
  ['时光沙漏', '沙粒正在向上流动。', '#b18aff', [17, 0, 28]],
  ['云朵罐', '装着一小块可携带的天气。', '#d9fbff', [-19, 0, 34]],
  ['磁吸手套', '靠近金属就会发热。', '#ff9870', [-38, 0, 17]],
  ['音符胶囊', '摇一摇，岛屿会回应。', '#8effac', [-39, 0, -15]],
  ['透明披风', '只在月光下显示轮廓。', '#8bc9ff', [-17, 0, -39]],
  ['重力贴纸', '贴在石头上，石头会飘起来。', '#ffe787', [8, 0, -44]],
  ['梦境放大器', '最后一件藏在中央门旁。', '#ff9be7', [7, 0, 8]],
];
const artifacts = [];
const artifactGroup = new THREE.Group();
world.add(artifactGroup);
function createArtifact(data, index) {
  const [name, note, color, [x, y, z]] = data;
  const g = new THREE.Group();
  g.position.set(x, 1.3 + y, z);
  g.userData = { index, name, note, baseY: g.position.y, collected: false, phase: index * .7 };
  const glow = new THREE.Mesh(new THREE.SphereGeometry(.9, 10, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .12 }));
  g.add(glow);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(.47, 1), mat(color, color, .76, .26));
  g.add(core);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.7, .035, 6, 20), mat(color, color, .8, .35));
  ring.rotation.x = Math.PI / 2; g.add(ring);
  const ray = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, 1.8, 5), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .34 }));
  g.add(ray);
  artifactGroup.add(g);
  artifacts.push(g);
}
artifactData.forEach(createArtifact);

const enemies = [];
const enemyGroup = new THREE.Group();
world.add(enemyGroup);
const enemySpawns = [[-12,-11],[17,-14],[30,6],[-30,5],[25,20],[-25,13]];
for (let i = 0; i < enemySpawns.length; i++) {
  const e = new THREE.Group();
  e.position.set(enemySpawns[i][0], 1.1, enemySpawns[i][1]);
  e.userData = { home: e.position.clone(), phase: i * 1.31, hp: 2, hit: 0, alive: true };
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(.75, 1), mat('#211d4a', '#6c39d2', 1.1, .38));
  e.add(orb);
  const core = new THREE.Mesh(new THREE.SphereGeometry(.23, 8, 6), materials.red);
  e.add(core);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.92, .04, 5, 16), materials.purple);
  ring.rotation.x = Math.PI / 2; e.add(ring);
  enemyGroup.add(e); enemies.push(e);
}

const keys = new Set();
const joystickInput = new THREE.Vector2();
let joystickPointer = null;
let running = false;
let last = performance.now();
let elapsed = 0;
let collected = 0;
let energy = 100;
let combo = 0;
let comboTimer = 0;
let attackCooldown = 0;
let dashCooldown = 0;
let nearArtifact = null;
let toastTimer = 0;
let fpsSmoother = 60;
let frames = 0;
let fpsTime = 0;
let qualityMode = 'HIGH';
const cameraTarget = new THREE.Vector3(0, 1.6, 10);
const cameraLook = new THREE.Vector3(0, 1.6, 10);
const cameraOffset = new THREE.Vector3(0, 7.8, 15.8);
let cameraYaw = 0;
let cameraPitch = 0;
let cameraPointer = null;
let jumpVelocity = 0;
let grounded = true;

function showToast(text, duration = 2.4) {
  toast.textContent = text;
  toast.classList.add('show');
  toastTimer = duration;
}
function updateHud() {
  gadgetText.textContent = `${collected} / 10`;
  gadgetBar.style.width = `${collected * 10}%`;
  energyText.textContent = `${Math.round(energy)} / 100`;
  energyBar.style.width = `${clamp(energy, 0, 100)}%`;
  if (nearArtifact && !nearArtifact.userData.collected) {
    targetName.textContent = nearArtifact.userData.name;
    targetMeta.textContent = `道具 · 距离 ${dist2(player.position, nearArtifact.position).toFixed(1)}m`;
  } else {
    targetName.textContent = collected >= 10 ? '折叠门' : '扫描中…';
    targetMeta.textContent = collected >= 10 ? '主目标 · 返回中央' : '探索区域 · 未锁定';
  }
  if (collected >= 10) {
    missionText.textContent = '折叠门已激活，返回中央区域';
    document.querySelector('#quest-copy').textContent = '所有异想道具都在百宝袋里。走回中央折叠门，完成本次探索。';
  }
}
function collectArtifact(a) {
  if (!a || a.userData.collected) return;
  a.userData.collected = true;
  collected++;
  a.visible = false;
  energy = clamp(energy + 8, 0, 100);
  showToast(`已收集「${artifactData[a.userData.index][0]}」 · ${artifactData[a.userData.index][1]}`);
  updateHud();
  if (collected === 10) showToast('百宝袋已装满！回到中央折叠门。', 3.2);
}
function collectNear() {
  if (nearArtifact && dist2(player.position, nearArtifact.position) < 3.4) collectArtifact(nearArtifact);
  else showToast('还没有进入道具的同步范围', 1.1);
}
function jump() {
  if (!running || !grounded) return;
  grounded = false;
  jumpVelocity = 8.2;
  playerBody.material.emissiveIntensity = 1.15;
}

function dash() {
  if (!running || dashCooldown > 0 || energy < 12) return;
  const move = getMoveVector();
  if (move.lengthSq() < .02) move.set(0, 0, -1).applyAxisAngle(new THREE.Vector3(0,1,0), player.rotation.y);
  player.position.addScaledVector(move, 5.5);
  player.position.x = clamp(player.position.x, -57, 57); player.position.z = clamp(player.position.z, -57, 57);
  energy -= 12; dashCooldown = .65;
  player.scale.set(1.35, .78, 1.35);
  showToast('冲刺推进 · 能量 -12', 1.1);
  updateHud();
}
function attack() {
  if (!running || attackCooldown > 0) return;
  attackCooldown = .30;
  combo = comboTimer > 0 ? (combo % 3) + 1 : 1;
  comboTimer = 1.05;
  const facing = new THREE.Vector3(Math.sin(player.rotation.y), 0, Math.cos(player.rotation.y));
  const slash = new THREE.Mesh(new THREE.TorusGeometry(1.5 + combo * .22, .065, 8, 24, Math.PI * .78), new THREE.MeshBasicMaterial({ color: combo === 3 ? '#fff1a6' : '#ffd978', transparent: true, opacity: .95 }));
  slash.position.copy(player.position); slash.position.y += 1.45; slash.rotation.x = Math.PI / 2; slash.rotation.z = player.rotation.y - Math.PI * .38; world.add(slash);
  const start = performance.now();
  slash.userData.animate = (now) => { const t = clamp((now - start) / 220, 0, 1); slash.scale.setScalar(.52 + t * 1.9); slash.material.opacity = .95 * (1 - t); return t >= 1; };
  player.rotation.y += (combo % 2 ? .22 : -.22);
  for (const e of enemies) {
    if (!e.userData.alive) continue;
    const toEnemy = new THREE.Vector3().subVectors(e.position, player.position); const d = toEnemy.length();
    const inFront = d < 4.8 && facing.dot(toEnemy.normalize()) > -.35;
    if (inFront) {
      e.userData.hp -= combo === 3 ? 2 : 1;
      e.userData.hit = .22;
      e.position.add(facing.clone().multiplyScalar(combo === 3 ? 1.7 : 1.0));
      if (e.userData.hp <= 0) { e.userData.alive = false; e.visible = false; energy = clamp(energy + 14, 0, 100); showToast('虚空噪点已清除 · 能量 +14', 1.5); }
      else showToast(`连击 ${combo} · 命中`, .8);
    }
  }
  updateHud();
}
function getMoveVector() {
  const v = new THREE.Vector3();
  if (keys.has('KeyW') || keys.has('ArrowUp')) v.z -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) v.z += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) v.x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) v.x += 1;
  if (v.lengthSq() < .01 && joystickInput.lengthSq() > .01) { v.x = joystickInput.x; v.z = joystickInput.y; }
  if (v.lengthSq() > 0) v.normalize();
  return v;
}
function movePlayer(dt) {
  const move = getMoveVector();
  const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 12 : 6.5;
  if (move.lengthSq() > 0) {
    player.position.addScaledVector(move, speed * dt);
    player.rotation.y = damp(player.rotation.y, Math.atan2(move.x, move.z), 12, dt);
    playerBody.rotation.z = Math.sin(elapsed * 15) * .035;
  }
  jumpVelocity -= 21 * dt;
  player.position.y += jumpVelocity * dt;
  if (player.position.y <= .55) { player.position.y = .55; jumpVelocity = 0; grounded = true; playerBody.material.emissiveIntensity = .7; }
  else grounded = false;
  player.position.x = clamp(player.position.x, -57, 57);
  player.position.z = clamp(player.position.z, -57, 57);
  player.scale.x = damp(player.scale.x, 1, 10, dt); player.scale.y = damp(player.scale.y, 1, 10, dt); player.scale.z = damp(player.scale.z, 1, 10, dt);
  energy = clamp(energy + dt * 5, 0, 100);
}
function updateArtifacts(dt) {
  nearArtifact = null; let nearD = Infinity;
  for (const a of artifacts) {
    if (a.userData.collected) continue;
    a.rotation.y += dt * 1.25;
    a.position.y = a.userData.baseY + Math.sin(elapsed * 2.4 + a.userData.phase) * .2;
    a.children[2].rotation.z += dt * 1.8;
    const d = dist2(player.position, a.position);
    if (d < nearD) { nearD = d; nearArtifact = a; }
  }
  if (nearArtifact && nearD < 3.4) {
    interact.textContent = `靠近「${artifactData[nearArtifact.userData.index][0]}」 · 按 E 收集`;
    interact.classList.add('show');
  } else interact.classList.remove('show');
  updateHud();
}
function updateEnemies(dt) {
  for (const e of enemies) {
    if (!e.userData.alive) continue;
    e.userData.phase += dt;
    e.position.y = 1.05 + Math.sin(elapsed * 2 + e.userData.phase) * .25;
    e.rotation.y += dt * 1.2;
    const toPlayer = new THREE.Vector3().subVectors(player.position, e.position);
    const d = toPlayer.length();
    if (d < 10 && d > 2.2) e.position.addScaledVector(toPlayer.normalize(), dt * .7);
    if (d < 2.1 && Math.random() < dt * .7) { energy = clamp(energy - 5, 0, 100); showToast('受到虚空噪点干扰 · 能量 -5', .9); updateHud(); }
    if (e.userData.hit > 0) { e.userData.hit -= dt; e.children[0].material.emissiveIntensity = 2; } else e.children[0].material.emissiveIntensity = 1.1;
  }
}
function updateGate(dt) {
  gateRing.rotation.z += dt * .25;
  gateRing2.rotation.z -= dt * .42;
  gateCore.rotation.y += dt * .3;
  gateCore.scale.x = 1 + Math.sin(elapsed * 2) * .08;
  stars.rotation.y += dt * .004;
  if (collected >= 10 && dist2(player.position, gate.position) < 6 && !complete.classList.contains('show')) {
    complete.classList.add('show'); running = false; showToast('探索完成');
  }
}
function updateCamera(dt) {
  cameraOffset.set(0, 7.8 + cameraPitch * 3.2, 15.8).applyAxisAngle(new THREE.Vector3(0,1,0), player.rotation.y + cameraYaw);
  cameraTarget.copy(player.position).add(cameraOffset);
  camera.position.x = damp(camera.position.x, cameraTarget.x, 5.2, dt);
  camera.position.y = damp(camera.position.y, cameraTarget.y, 5.2, dt);
  camera.position.z = damp(camera.position.z, cameraTarget.z, 5.2, dt);
  cameraLook.copy(player.position); cameraLook.y += 1.45 + cameraPitch * 1.3;
  camera.lookAt(cameraLook);
}
function drawMinimap() {
  const w = minimap.width, h = minimap.height;
  miniCtx.clearRect(0, 0, w, h);
  miniCtx.fillStyle = '#081c2c'; miniCtx.fillRect(0,0,w,h);
  miniCtx.strokeStyle = 'rgba(106,216,255,.2)'; miniCtx.lineWidth = 2;
  for (let i=32;i<w;i+=48) { miniCtx.beginPath(); miniCtx.moveTo(i,0); miniCtx.lineTo(i,h); miniCtx.stroke(); miniCtx.beginPath(); miniCtx.moveTo(0,i); miniCtx.lineTo(w,i); miniCtx.stroke(); }
  const map = (x,z) => [w/2 + x * 1.7, h/2 + z * 1.7];
  miniCtx.fillStyle = 'rgba(41,116,130,.7)';
  for (const [x, y, z, r] of islandPositions) { const [mx,mz] = map(x,z); miniCtx.beginPath(); miniCtx.arc(mx,mz,Math.min(r*1.2,20),0,Math.PI*2); miniCtx.fill(); }
  miniCtx.fillStyle = '#ffd978'; const [gx,gz] = map(0,0); miniCtx.beginPath(); miniCtx.arc(gx,gz,6,0,Math.PI*2); miniCtx.fill();
  for (const a of artifacts) if (!a.userData.collected) { const [ax,az] = map(a.position.x,a.position.z); miniCtx.fillStyle = '#63e5ff'; miniCtx.fillRect(ax-3,az-3,6,6); }
  const [px,pz] = map(player.position.x,player.position.z); miniCtx.fillStyle = '#ff6f83'; miniCtx.beginPath(); miniCtx.arc(px,pz,7,0,Math.PI*2); miniCtx.fill();
}
function animateEffects(now) {
  for (const child of [...world.children]) {
    if (child.userData?.animate && child.userData.animate(now)) world.remove(child);
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, .05); last = now;
  if (running) {
    elapsed += dt; movePlayer(dt); updateArtifacts(dt); updateEnemies(dt); updateGate(dt); updateCamera(dt); animateEffects(now); drawMinimap();
    attackCooldown = Math.max(0, attackCooldown - dt); dashCooldown = Math.max(0, dashCooldown - dt); comboTimer = Math.max(0, comboTimer - dt);
    if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) toast.classList.remove('show'); }
  }
  renderer.render(scene, camera);
  frames++; fpsTime += dt;
  if (fpsTime > .5) { const current = frames / fpsTime; fpsSmoother = lerp(fpsSmoother, current, .35); fpsLabel.textContent = `${Math.round(fpsSmoother)} FPS`; fpsLabel.style.color = fpsSmoother < 48 ? '#ffb36b' : '#7effb2'; if (fpsSmoother < 45 && qualityMode === 'HIGH') { qualityMode = 'ECO'; renderer.setPixelRatio(1); qualityLabel.textContent = qualityMode; showToast('已切换 ECO 画质以保持流畅', 2.2); } frames = 0; fpsTime = 0; }
}

function startGame() {
  startScreen.style.display = 'none'; running = true; last = performance.now(); showToast('收集 10 件异想道具，开始探索。', 2.6); updateHud(); drawMinimap();
}
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
  const key = String(e.key || '').toLowerCase();
  if (e.code === 'KeyE' || key === 'e') collectNear();
  if (e.code === 'KeyJ' || e.code === 'KeyK' || key === 'j' || key === 'k') attack();
  if (e.code === 'Space' || key === ' ') { e.preventDefault(); jump(); }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || key === 'shift') dash();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
document.querySelector('#start-button').addEventListener('click', startGame);
document.querySelector('#continue-button').addEventListener('click', () => { complete.classList.remove('show'); running = true; last = performance.now(); showToast('自由探索模式 · 继续收集岛屿回响', 2.2); });
for (const button of document.querySelectorAll('.touch-btn')) button.addEventListener('pointerdown', () => {
  if (button.dataset.action === 'attack') attack();
  else if (button.dataset.action === 'dash') dash();
  else if (button.dataset.action === 'collect') collectNear();
});
const joystick = document.querySelector('#joystick');
const joystickKnob = document.querySelector('#joystick-knob');
function resetJoystick() { joystickPointer = null; joystickInput.set(0, 0); joystickKnob.style.transform = 'translate(0px, 0px)'; }
function updateJoystick(event) {
  const rect = joystick.getBoundingClientRect();
  const dx = event.clientX - (rect.left + rect.width / 2);
  const dy = event.clientY - (rect.top + rect.height / 2);
  const max = rect.width * .32;
  const length = Math.hypot(dx, dy) || 1;
  const scale = Math.min(1, max / length);
  const x = dx * scale, y = dy * scale;
  joystickInput.set(x / max, y / max);
  joystickKnob.style.transform = `translate(${x}px, ${y}px)`;
}
joystick.addEventListener('pointerdown', (event) => { joystickPointer = event.pointerId; joystick.setPointerCapture(event.pointerId); updateJoystick(event); });
joystick.addEventListener('pointermove', (event) => { if (event.pointerId === joystickPointer) updateJoystick(event); });
joystick.addEventListener('pointerup', (event) => { if (event.pointerId === joystickPointer) resetJoystick(); });
joystick.addEventListener('pointercancel', resetJoystick);
canvas.addEventListener('pointerdown', (event) => { if (!running || event.pointerType === 'mouse' && event.button !== 0) return; cameraPointer = { id: event.pointerId, x: event.clientX, y: event.clientY }; canvas.setPointerCapture(event.pointerId); });
canvas.addEventListener('pointermove', (event) => { if (!cameraPointer || event.pointerId !== cameraPointer.id) return; const dx = event.clientX - cameraPointer.x; const dy = event.clientY - cameraPointer.y; cameraPointer.x = event.clientX; cameraPointer.y = event.clientY; cameraYaw = clamp(cameraYaw - dx * .006, -1.3, 1.3); cameraPitch = clamp(cameraPitch + dy * .004, -.7, .8); });
canvas.addEventListener('pointerup', (event) => { if (cameraPointer?.id === event.pointerId) cameraPointer = null; });
canvas.addEventListener('pointercancel', () => { cameraPointer = null; });
window.addEventListener('resize', () => { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight, false); });

// Exposed read-only status makes browser smoke tests deterministic without altering gameplay rules.
window.__pocketQuestDebug = {
  status: () => ({ running, collected, energy: Math.round(energy), artifacts: artifacts.filter(a => !a.userData.collected).length, enemiesAlive: enemies.filter(e => e.userData.alive).length, near: nearArtifact ? nearArtifact.userData.name : null, quality: qualityMode, grounded, renderer: renderer.info.render.calls, errors: window.__pocketQuestErrors.slice() }),
  collectAll: () => { artifacts.forEach(collectArtifact); updateHud(); },
  collectNear: () => { collectNear(); updateHud(); },
  moveTo: (x, z) => { player.position.x = clamp(Number(x) || 0, -57, 57); player.position.z = clamp(Number(z) || 0, -57, 57); },
  start: startGame,
  jump,
  attack,
};
updateHud();
requestAnimationFrame(frame);
