// 波可：万象包奇遇 — 入口与主循环
import * as THREE from '../three/three.module.js';
import { QUALITY, REGIONS, GADGETS, WAYPOINTS, BOSS, SAVE_KEY, PLAYER, STYLE_RANKS, WORLD } from './config.js';
import { clamp, damp, lerp } from './utils.js';
import { AudioSys } from './audio.js';
import { Input } from './input.js';
import { Sky } from './sky.js';
import { Terrain, heightAt, regionAt } from './terrain.js';
import { World } from './world.js';
import { FX } from './fx.js';
import { Gadgets } from './items.js';
import { EnemyManager } from './enemies.js';
import { Player } from './player.js';
import { PostFX } from './postfx.js';
import { HUD } from './hud.js';

window.__gameErrors = [];
window.addEventListener('error', (e) => window.__gameErrors.push((e.error && e.error.stack) || e.message || String(e.error || e)));
window.addEventListener('unhandledrejection', (e) => window.__gameErrors.push(String((e.reason && e.reason.stack) || e.reason || e)));

const params = new URLSearchParams(location.search);
const canvas = document.querySelector('#scene');

function detectQuality() {
  const q = params.get('q');
  if (q && QUALITY[q]) return q;
  const ua = navigator.userAgent || '';
  const touch = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|Mobile/i.test(ua);
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  if (touch) return (cores >= 8 && mem >= 8) ? 'medium' : 'low';
  if (cores >= 8 && mem >= 8) return 'high';
  return 'medium';
}

// ---------- 存档 ----------
function loadSave() {
  try { const raw = localStorage.getItem(SAVE_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}
function writeSave(data) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
}
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } }

let save = loadSave();
let settings = Object.assign({ quality: detectQuality(), sens: 1.0, vol: 0.7, music: true }, (save && save.settings) || {});
const tuned = settings.tuned || null;
if (params.get('q') && QUALITY[params.get('q')]) settings.quality = params.get('q');
if (!QUALITY[settings.quality]) settings.quality = detectQuality();
let quality = QUALITY[settings.quality];

// ---------- 渲染器 ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !quality.post && !!quality.antialias, powerPreference: 'high-performance', alpha: false, stencil: false });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = quality.post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = !!quality.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor('#8fc8ee', 1);

const scene = new THREE.Scene();
scene.matrixAutoUpdate = false; // 场景根不再每帧强制整树重算矩阵（否则所有冻结都会被 force 覆盖）
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.15, 2200);
camera.position.set(0, 12, 22);

const audio = new AudioSys();
audio.volume = settings.vol; audio.musicOn = settings.music !== false;

const input = new Input(canvas);
input.lookSensitivity = settings.sens;

const sky = new Sky(scene, quality);
const terrain = new Terrain(scene, quality);
const world = new World(scene, quality);
const fx = new FX(scene, quality, camera);
const gadgets = new Gadgets(scene, world, fx, audio);
if (quality.liteSky) gadgets.beamRange = 420; // 低配：只显示 420m 内的光柱
if (quality.liteSky) { audio.maxVoices = 8; audio.lite = true; }
const enemies = new EnemyManager(scene, world, fx, audio, quality);
const player = new Player(scene, camera, world, enemies, fx, audio, quality, save);
const postfx = new PostFX(renderer, scene, camera, quality);
// 透明双面材质强制单通道：避免 three.js 每帧切换 side + material.needsUpdate 引起的程序重解析（低端机 CPU 大头）
scene.traverse((o) => { const m = o.material; if (m && !Array.isArray(m) && m.transparent && m.side === THREE.DoubleSide) m.forceSinglePass = true; });

let state = 'title';   // title | playing | paused | map | dead | ending
let endingSeen = !!(save && save.endingSeen);
let damageFlash = 0, slowAmt = 0, flashAmt = 0, flashCol = '#ffffff';
let time = 0, playTime = (save && save.time) || 0;
let saveTimer = 0, fpsAcc = 0, fpsFrames = 0, fpsVal = 60, fpsTimer = 0, hudTimer = 0, miniTimer = 0;
let dynRes = 1.0, dynFog = 1.0, resTimer = 0, dynStage = 0;
let perfEma = 0, perfMax = 0, lastCalls = 0, lastTris = 0, tuneTimer = 0, lowStreak = 0;
let titleT = 0;
let mapOpenedOnce = false;
let bossWasDefeated = enemies.bossDefeated;
const stats = Object.assign({ kills: 0, hits: 0, maxCombo: 0, perfectDodges: 0, maxRank: 0, maxScore: 0, time: 0 }, (save && save.stats) || {});

// ---------- 恢复存档 ----------
function applySave() {
  if (!save) return;
  const collected = save.collected || [];
  for (const it of gadgets.items) {
    if (collected.includes(it.def.id)) { it.collected = true; it.group.visible = false; player.unlock(it.def.id); }
  }
  const wps = save.waypoints || [];
  for (const wp of world.waypointObjs) if (wps.includes(wp.id)) { wp.active = true; }
  enemies.bossDefeated = !!save.bossDefeated;
  hud.revealed = !!save.revealed;
  if (save.snacks !== undefined && player.unlocked.puff) player.snacks = save.snacks;
  if (player.unlocked.feather && save.reviveCharge === false) player.reviveCharge = false;
  stats.kills = save.stats?.kills || 0; stats.hits = save.stats?.hits || 0; stats.maxCombo = save.stats?.maxCombo || 0;
  stats.perfectDodges = save.stats?.perfectDodges || 0; stats.maxRank = save.stats?.maxRank || 0; stats.maxScore = save.stats?.maxScore || 0;
  if (save.pos) { player.pos.set(save.pos.x, heightAt(save.pos.x, save.pos.z) + 0.1, save.pos.z); player._vx = 0; player._vz = 0; }
}

function buildSave() {
  return {
    collected: gadgets.items.filter((i) => i.collected).map((i) => i.def.id),
    waypoints: world.waypointObjs.filter((w) => w.active).map((w) => w.id),
    pos: { x: Math.round(player.pos.x * 10) / 10, z: Math.round(player.pos.z * 10) / 10 },
    stats: { kills: stats.kills, hits: stats.hits, maxCombo: stats.maxCombo, perfectDodges: stats.perfectDodges, maxRank: stats.maxRank, maxScore: stats.maxScore },
    time: Math.round(playTime),
    bossDefeated: enemies.bossDefeated,
    revealed: hud.revealed,
    endingSeen,
    snacks: player.snacks,
    reviveCharge: player.reviveCharge,
    settings,
  };
}
function doSave() { if (params.get('bench') === '1') return; save = buildSave(); writeSave(save); }

// ---------- HUD 回调 ----------
const hud = new HUD({
  onStart: () => startGame(),
  onResume: () => resumeGame(),
  onReset: () => { clearSave(); try { sessionStorage.removeItem('poko-auto'); } catch (e) { /* ignore */ } location.reload(); },
  onQuality: (key) => reloadWithQuality(key),
  onTeleport: (i) => teleportTo(i),
  onMapClose: () => closeMap(),
  onMapOpen: () => openMap(),
  onPause: () => openPause(),
  onRespawn: () => respawnPlayer(),
  onEndingContinue: () => { state = 'playing'; input.enabled = true; },
  onSetting: (k, v) => {
    if (k === 'sens') { settings.sens = v; input.lookSensitivity = v; }
    if (k === 'vol') { settings.vol = v; audio.setVolume(v); }
    if (k === 'music') { settings.music = v; audio.musicOn = v; }
    doSave();
  },
});
function reloadWithQuality(key) {
  if (key === settings.quality) return;
  settings.quality = key; delete settings.tuned;
  const u = new URL(location.href);
  if (params.get('bench') === '1') u.searchParams.set('q', key); // 基准模式不写存档，用 URL 携带画质，避免循环重载
  else { doSave(); u.searchParams.delete('q'); }
  try { sessionStorage.setItem('poko-auto', '1'); } catch (e) { /* ignore */ }
  location.replace(u.toString());
}
hud.setupQualityButtons(settings.quality, (key) => reloadWithQuality(key));
hud.setSettings({ sens: settings.sens, vol: settings.vol, music: settings.music });
hud.lite = !!quality.liteSky;
document.body.classList.toggle('lite', !!quality.liteSky);
hud.bindTouch(input);

// ---------- 事件接线 ----------
fx.onText = (text, x, y, z, color, big) => hud.spawnNumber(String(text), x, y, z, color, big);
enemies.shakeCb = (amt) => player.shake(amt, 0.28);
enemies.onKill = (e) => { stats.kills++; if (player.unlocked.puff && Math.random() < 0.18 && player.snacks < 3) { player.snacks++; hud.toast('锈齿鼠掉落了云朵糕！+1'); } };
enemies.onBossDefeat = () => {
  hud.toast('锈齿鼠王被击败！慢时沙漏基座已解锁', false, 4);
  player.addStyle(1200, 'boss', 1);
  flashAmt = 0.5; flashCol = '#ffffff';
  if (player.unlocked.warpkey) player.refillSnacks();
};
player.onDeath = () => { state = 'dead'; hud.showDeath(); document.exitPointerLock && document.exitPointerLock(); };
player.onRevive = () => { hud.toast('凤尾羽生效！恢复 60% 生命', false, 3); };
player.onPerfect = () => { hud.flashDodge(); hud.toast('完美闪避 · 时间减缓', false, 1.2); };
player.onHurt = () => { damageFlash = 1; };
input.onCanvasClick = () => {
  if (state === 'playing' && !input.isTouch && !input.pointerLocked) lockPointer();
  audio.unlock();
};
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && state === 'playing' && !input.isTouch && input._wasLocked) openPause();
  input._wasLocked = !!document.pointerLockElement;
});

function lockPointer() {
  if (input.isTouch) return;
  try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ }
}

// ---------- 尺寸与画质 ----------
function hideOutlines(root) {
  if (!root) return;
  root.traverse((o) => { if (o.userData && o.userData.isOutline) o.visible = false; });
}
function applyDynStage() {
  // 0 = 完整低配；1 = 去云层 / 植被半径收缩；2 = 再缩地形半径 + 关闭描边
  const s = dynStage;
  if (sky && !sky.lite) {
    if (sky.puffs) sky.puffs.visible = s < 1;
    if (sky.cloudPlanes) sky.cloudPlanes.forEach((p, i) => { p.visible = s < 1 ? (i === 0 || (quality.clouds || 12) > 8) : false; });
  }
  if (world) world.drawMul = s >= 1 ? 0.7 : 1;
  if (s >= 2) {
    const r = Math.round(quality.chunkRadius * 0.62);
    if (terrain.radius !== r) { terrain.radius = r; terrain.lastCx = 9999; }
    hideOutlines(player.hero.root);
    if (world.npc) hideOutlines(world.npc.group);
  }
}
function applySize(force) {
  const w = window.innerWidth, h = window.innerHeight;
  const eff = quality.pixelRatio * dynRes;
  let cw = Math.max(160, Math.floor(w * eff)), ch = Math.max(120, Math.floor(h * eff));
  const maxW = 2560;
  if (cw > maxW) { ch = Math.floor(ch * maxW / cw); cw = maxW; }
  if (!force && canvas.width === cw && canvas.height === ch) return;
  renderer.setSize(cw, ch, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  if (postfx) postfx.setSize(cw, ch);
  sky.setFog(quality.drawDist * 0.3 * dynFog, quality.drawDist * dynFog);
}
window.addEventListener('resize', () => applySize(true));

function applySaveAndStart() {
  applySave();
  if (tuned) {
    dynRes = Math.min(1, Math.max(0.45, tuned.res || 1));
    dynFog = Math.min(1, Math.max(0.7, tuned.fog || 1));
    dynStage = Math.min(2, Math.max(0, tuned.stage || 0));
    applyDynStage();
  } else {
    applyDynStage();
  }
  applySize(true);
  hud.setQualityLabel(settings.quality);
}

// ---------- 启动流程 ----------
let booted = false;
function boot() {
  if (booted) return;
  booted = true;
  hud.setLoading('正在生成地形与地标…');
  terrain.preload(WORLD.spawn.x, WORLD.spawn.z, 170);
  // 延迟一帧让 loading 文案显示，再构建地图贴图
  setTimeout(() => {
    hud.setLoading('正在绘制世界地图…');
    setTimeout(() => {
      hud.buildMapTexture();
      applySaveAndStart();
      hud.setLoading('');
      hud.enableStart(endingSeen ? '继续自由探索' : (save && (save.collected || []).length ? '继续冒险' : '开始冒险'));
      const auto = (() => { try { return sessionStorage.getItem('poko-auto') === '1'; } catch (e) { return false; } })();
      if (auto) { try { sessionStorage.removeItem('poko-auto'); } catch (e) { /* ignore */ } startGame(true); }
      if (params.get('bench') === '1') { startGame(true); setTimeout(() => runDeviceBench(), 600); }
    }, 30);
  }, 30);
}

// 预热：把首次战斗才会出现的材质（特效环、斩击、投射物、远处敌人）提前编译，避免战斗中卡顿
let warmed = false;
function warmupShaders() {
  if (warmed) return; warmed = true;
  try {
    const restore = [];
    const show = (o) => { if (o && !o.visible) { restore.push(o); o.visible = true; } };
    for (const r of fx.rings) show(r.mesh);
    for (const sl of fx.slashes) show(sl.mesh);
    for (const e of enemies.enemies) show(e.model);
    const temps = [];
    const addTemp = (mat) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 4, 3), mat); m.position.copy(player.pos); scene.add(m); temps.push(m); };
    addTemp(player._projMat); addTemp(enemies._projMat); addTemp(enemies._projMat2);
    renderer.compile(scene, camera);
    if (postfx.enabled) postfx.render(0, {}); else renderer.render(scene, camera);
    for (const o of restore) o.visible = false;
    for (const m of temps) { scene.remove(m); m.geometry.dispose(); }
  } catch (e) { console.warn('warmup failed', e); }
}

function startGame(auto) {
  warmupShaders();
  audio.unlock();
  hud.hideStart();
  hud.hideClickHint();
  if (!input.isTouch) setTimeout(() => hud.showClickHint(), 400), setTimeout(() => hud.hideClickHint(), 9000);
  state = 'playing';
  input.enabled = true;
  applySize(true);
  if (!auto) lockPointer();
  if (!auto) { hud.toast('先在风车广场找到「风翼背包」和「星门钥匙」吧！', false, 4); audio.sfx('unlock'); }
}

function openPause() {
  if (state !== 'playing') return;
  state = 'paused'; input.enabled = false; hud.openPause();
  if (document.pointerLockElement) document.exitPointerLock();
  doSave();
}
function resumeGame() {
  hud.closePause(); state = 'playing'; input.enabled = true; audio.unlock();
  lockPointer();
}
function openMap() {
  if (state !== 'playing') return;
  state = 'map'; input.enabled = false; hud.closePause();
  if (document.pointerLockElement) document.exitPointerLock();
  hud.setWaypointButtons(world.waypointObjs, !!player.unlocked.warpkey, (i) => teleportTo(i));
  hud.drawBigMap(player, gadgets.items, enemies.enemies, world.waypointObjs);
  hud.openMap();
  audio.sfx('click');
}
function closeMap() {
  if (state !== 'map') return;
  hud.closeMap(); state = 'playing'; input.enabled = true;
  lockPointer();
}
function teleportTo(i) {
  if (!player.unlocked.warpkey) { hud.toast('需要先获得「星门钥匙」', true); return; }
  const wp = world.waypointObjs[i];
  if (!wp || !wp.active) return;
  player.pos.set(wp.x, heightAt(wp.x, wp.z) + 0.3, wp.z); player.vy = 0; player._vx = 0; player._vz = 0;
  player.camYaw = Math.PI; player._camPos = null;
  fx.ring(wp.x, wp.y + 0.3, wp.z, { r0: 0.5, r1: 8, color: '#ff8fc7', life: 0.6 });
  fx.burst(wp.x, wp.y + 1.5, wp.z, { count: 24, colors: ['#ff8fc7', '#ffffff', '#ffd84d'], speed: 7, up: 0.5, size: 0.45, life: 0.6 });
  audio.sfx('unlock');
  player.refillSnacks();
  closeMap();
  hud.toast(`已传送到「${wp.name}」`);
  doSave();
}
function respawnPlayer() {
  hud.hideDeath();
  // 最近的已激活星门
  let best = world.waypointObjs[0], bestD = 1e9;
  for (const wp of world.waypointObjs) {
    if (!wp.active) continue;
    const d = Math.hypot(wp.x - player.pos.x, wp.z - player.pos.z);
    if (d < bestD) { bestD = d; best = wp; }
  }
  player.respawn(best.x, best.z);
  state = 'playing'; input.enabled = true;
  lockPointer();
}

// ---------- 互动 ----------
let promptTarget = null;
let npcTipIdx = 0;
const NPC_TIPS = [
  '波可，风翼背包就落在广场东边！拿到后跳起来再长按空格，就能飞起来。',
  '锈齿鼠最怕连招：先用重击把它们挑上天，再跳起来接空中连击！',
  '星门可以互相传送，靠近按 E 激活。拿到星门钥匙后按 M 打开地图就能传送。',
  '松风山的神社里藏着雾影斗篷；霓光城的慢时沙漏被锈齿鼠王守着。',
  '云上高原风很大，记得先拿到风翼背包再上去。',
  '把 12 件发明都装回万象包，广场北边的万象之门就会重新打开！',
];

function updateInteraction(dt) {
  // 提示目标
  let target = null, text = '';
  const px = player.pos.x, pz = player.pos.z;
  // 道具
  const g = gadgets.nearest(px, pz, 4.2);
  if (g) {
    target = { type: 'gadget', item: g };
    text = g.locked ? `击败锈齿鼠王后解锁「${g.def.name}」` : `收集「${g.def.name}」`;
  }
  // 星门
  if (!target) {
    for (const wp of world.waypointObjs) {
      const d = Math.hypot(wp.x - px, wp.z - pz);
      if (d < 3.6) {
        if (!wp.active) { target = { type: 'wp', wp }; text = `激活星门「${wp.name}」`; }
        else if (player.unlocked.warpkey) { target = { type: 'wpActive', wp }; text = `按 M 打开地图传送`; }
        break;
      }
    }
  }
  // 米洛爷爷
  if (!target && world.npc && Math.hypot(world.npc.x - px, world.npc.z - pz) < 3.6) { target = { type: 'npc' }; text = '和米洛爷爷交谈'; }
  // 万象之门
  if (!target && Math.hypot(0 - px, -34 - pz) < 6.5) {
    const n = collectedCount();
    target = { type: 'portal' };
    text = n >= GADGETS.length ? '启动万象之门' : `万象之门尚未充能（${n} / ${GADGETS.length}）`;
  }
  promptTarget = target;
  hud.setPrompt(target ? text : null);

  if (target && input.hit('KeyE', 'interact')) {
    if (target.type === 'gadget') {
      const it = target.item;
      if (it.locked) { hud.toast('锈齿鼠王守着这件发明，先击败它！', true); audio.sfx('click'); }
      else collectGadget(it);
    } else if (target.type === 'wp') {
      activateWaypoint(target.wp);
    } else if (target.type === 'npc') {
      hud.dialogue(NPC_TIPS[npcTipIdx++ % NPC_TIPS.length], 5); audio.sfx('click');
    } else if (target.type === 'portal') {
      if (collectedCount() >= GADGETS.length) { showEnding(); }
      else { hud.toast(`还需要找到 ${GADGETS.length - collectedCount()} 件发明`, true); audio.sfx('click'); }
    }
  }
}

function collectedCount() { let n = 0; for (const it of gadgets.items) if (it.collected) n++; return n; }

function collectGadget(it) {
  if (!gadgets.collect(it, player)) return;
  player.unlock(it.def.id);
  const n = collectedCount();
  hud.showItemCard(it.def, n, GADGETS.length);
  flashAmt = 0.35; flashCol = '#fff3c4';
  if (it.def.id === 'shell') { hud.revealed = true; hud.toast('回声海螺生效：世界地图已点亮全部标记'); }
  if (it.def.id === 'compass') hud.toast('寻宝罗盘生效：任务栏会指向最近的未收集发明');
  if (it.def.id === 'berry') hud.toast('智慧莓生效：生命上限 +30，攻击力 +15%');
  if (it.def.id === 'warpkey') { player.refillSnacks(); hud.toast('星门钥匙生效：按 M 打开地图传送'); }
  if (n >= GADGETS.length) {
    world.portal.target = 1; world.portal.open = 0.01;
    hud.toast('十二件发明全部集齐！回到风车广场的万象之门吧', false, 5);
    audio.sfx('complete');
  }
  doSave();
}

function activateWaypoint(wp) {
  wp.active = true;
  fx.ring(wp.x, wp.y + 0.4, wp.z, { r0: 0.5, r1: 7, color: '#ff8fc7', life: 0.6 });
  fx.burst(wp.x, wp.y + 1.6, wp.z, { count: 18, colors: ['#ff8fc7', '#ffffff', '#ffd84d'], speed: 6, up: 0.6, size: 0.4, life: 0.6 });
  audio.sfx('unlock');
  hud.toast(`星门「${wp.name}」已激活`);
  doSave();
}

function showEnding() {
  endingSeen = true;
  state = 'ending'; input.enabled = false;
  if (document.pointerLockElement) document.exitPointerLock();
  stats.time = playTime;
  const maxRankIdx = Math.max(Number(stats.maxRank) || 0, player.style.maxRank);
  stats.maxRank = maxRankIdx;
  const maxRank = STYLE_RANKS[maxRankIdx]?.rank || 'D';
  audio.sfx('complete');
  flashAmt = 0.6; flashCol = '#ffffff';
  fx.burst(player.pos.x, player.pos.y + 1.2, player.pos.z, { count: 60, colors: ['#ffe08a', '#ffffff', '#9fe8ff', '#ff8fc7'], speed: 12, up: 0.9, size: 0.55, life: 1.2 });
  hud.showEnding({ time: playTime, maxRank, maxCombo: stats.maxCombo, kills: stats.kills, hits: stats.hits, perfectDodges: stats.perfectDodges });
  doSave();
}

// ---------- 主循环 ----------
const clock = new THREE.Clock();
let curRegion = null, regionToastT = 0;

let lastFrameAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  // 帧率上限：90/120Hz 手机上只渲染 60 帧，避免无谓发热与耗电
  if (quality.fpsCap && now && lastFrameAt && now - lastFrameAt < 1000 / quality.fpsCap - 2.5) return;
  lastFrameAt = now || performance.now();
  const perfT0 = performance.now();
  const rawDt = Math.min(clock.getDelta(), 0.05);
  const dt = rawDt;
  time += dt;
  const reg = regionAt(player.pos.x, player.pos.z);

  // 帧率统计
  fpsAcc += dt; fpsFrames++; fpsTimer += dt;
  if (fpsTimer >= 0.5) { if (fpsFrames >= 5) fpsVal = fpsFrames / fpsAcc; fpsAcc = 0; fpsFrames = 0; fpsTimer = 0; }

  if (state === 'playing' || state === 'dead' || state === 'ending') {
    if (state === 'playing') playTime += dt;
    // 自适应画质：每 1 秒评估一次（页面不可见 / 后台节流时不调整）
    resTimer += dt;
    if (resTimer >= 1.0 && state === 'playing' && !document.hidden) {
      resTimer = 0;
      if (fpsVal < 53) {
        // 判断瓶颈：主线程每帧耗时接近帧间隔 → CPU 受限，优先缩视距 / 降档；否则 GPU 受限，优先降分辨率
        const frameMs = 1000 / Math.max(1, fpsVal);
        const cpuBound = perfEma > frameMs * 0.7;
        const resFloor = Math.max(0.5, (quality.minRatio || 0.4) / quality.pixelRatio);
        if (!cpuBound && dynRes > resFloor + 0.01) { dynRes = Math.max(resFloor, dynRes - 0.08); applySize(true); }
        else if (dynFog > 0.72) { dynFog = Math.max(0.7, dynFog - 0.1); applySize(true); }
        else if (dynStage < 2) { dynStage++; applyDynStage(); }
        else if (dynRes > resFloor + 0.01) { dynRes = Math.max(resFloor, dynRes - 0.08); applySize(true); }
        else if (settings.quality !== 'low' && fpsVal < 48) {
          // 所有手段用尽仍掉帧：自动降一档画质（误判机型时的兜底）
          lowStreak++;
          if (lowStreak >= 6) {
            const order = ['ultra', 'high', 'medium', 'low'];
            const next = order[Math.min(order.length - 1, order.indexOf(settings.quality) + 1)];
            hud.toast(`帧率不足，已自动切换到「${QUALITY[next].label}」画质`, true, 3);
            setTimeout(() => reloadWithQuality(next), 1200);
            lowStreak = -999;
          }
        }
        tuneTimer = 0;
      } else if (fpsVal >= 48) { if (lowStreak > 0) lowStreak = 0; }
      if (fpsVal > 58.5) {
        tuneTimer++;
        if (dynRes < 1) { dynRes = Math.min(1, dynRes + 0.04); applySize(true); }
        // 连续 8 秒富余：记录当前稳定档位，供下次启动直接使用
        if (tuneTimer >= 8) {
          tuneTimer = 0;
          settings.tuned = { res: Math.round(dynRes * 100) / 100, fog: Math.round(dynFog * 100) / 100, stage: dynStage };
          doSave();
        }
      }
    }

    input.beginFrame();

    // 暂停 / 地图 / 交互键
    if (state === 'playing') {
      if (input.hit('Escape')) { openPause(); input.endFrame(); renderAll(dt); return; }
      if (input.hit('KeyM')) { openMap(); input.endFrame(); renderAll(dt); return; }
    } else if (state === 'dead') {
      if (input.hit('KeyE', 'interact', 'Space')) { respawnPlayer(); }
    }

    // 主更新
    const hitstop = player.hitstop > 0 && state === 'playing';
    const pdt = hitstop ? dt * 0.05 : dt;
    const eScale = hitstop ? 0.05 : (player.slowT > 0 ? 0.3 : 1);
    if (state === 'playing' || state === 'dead') {
      player.update(pdt, input, { world, enemies, fx, audio, hud }, dt);
      enemies.update(dt, player, eScale);
      if (state === 'playing') updateInteraction(dt);
    } else if (state === 'ending') {
      player.update(pdt, input, { world, enemies, fx, audio, hud }, dt);
      player.hero.animate(dt, { mode: 'victory', speed: 0, t: 0, attack: null, vy: 0, combat: false, copter: false });
    }

    // Boss 触发
    if (state === 'playing' && !enemies.bossDefeated && !enemies.bossActive) {
      const d = Math.hypot(player.pos.x - BOSS.x, player.pos.z - BOSS.z);
      if (d < BOSS.arena + 6) {
        enemies.spawnBoss();
        hud.toast('锈齿鼠王出现了！击败它夺回慢时沙漏', true, 4);
        player.shake(0.6, 0.5);
      }
    }
    if (enemies.bossDefeated && !bossWasDefeated) { bossWasDefeated = true; doSave(); }

    // 属性统计
    stats.hits = Math.max(stats.hits, player.stats.hits);
    stats.perfectDodges = Math.max(stats.perfectDodges, player.stats.perfectDodges);
    stats.maxCombo = Math.max(stats.maxCombo, player.combo);
    stats.maxRank = Math.max(stats.maxRank, player.style.maxRank);
    stats.maxScore = Math.max(stats.maxScore, player.style.maxScore);

    // 区域提示
    if (reg && reg !== curRegion) {
      curRegion = reg;
      if (state === 'playing' && playTime > 3) hud.toast(`进入区域 · ${reg.name}`, false, 2.2);
    }

    // 自动存档
    saveTimer += dt;
    if (saveTimer > 12 && state === 'playing') { saveTimer = 0; doSave(); }

    // 屏幕效果衰减
    damageFlash = Math.max(0, damageFlash - dt * 2.2);
    flashAmt = Math.max(0, flashAmt - dt * 2.5);
    slowAmt = damp(slowAmt, player.slowT > 0 ? 1 : 0, 8, dt);
    hud.setSpeedlines(player.state === 'dodge' || (player.state === 'attack' && player.attack && player.attack.id === 'dashPunch'));

    input.endFrame();
  } else {
    // 标题 / 暂停 / 地图：不推进游戏逻辑
    if (state === 'paused' && input.hit('Escape')) resumeGame();
    if (state === 'map' && input.hit('KeyM', 'Escape')) closeMap();
    input.endFrame();
  }

  // 世界环境始终更新（标题界面也有动态背景）
  sky.update(dt, player.pos, camera);
  terrain.update(dt, player.pos.x, player.pos.z, camera.position);
  world.update(dt, player.pos.x, player.pos.z, camera);
  gadgets.update(dt, time, enemies.bossDefeated, player.pos.x, player.pos.z);
  fx.update(dt, camera);
  audio.update(dt);

  if (state === 'title') {
    titleT += dt;
    const a = titleT * 0.07 + 0.6;
    camera.position.set(Math.sin(a) * 13, 9.5 + Math.sin(titleT * 0.2) * 0.8, Math.cos(a) * 13 + 2);
    camera.lookAt(0, 6.4, -2);
    player.hero.animate(dt, { mode: 'idle', speed: 0, t: 0, attack: null, vy: 0, combat: false, copter: false });
    player.hero.root.position.copy(player.pos);
    player.hero.root.rotation.y = Math.atan2(camera.position.x - player.pos.x, camera.position.z - player.pos.z) + Math.sin(titleT * 0.4) * 0.25;
    player.shadow.position.set(player.pos.x, heightAt(player.pos.x, player.pos.z) + 0.04, player.pos.z);
  }

  // HUD
  if (state !== 'title') {
    const n = collectedCount();
    let qtext = '寻找散落在晴空岛的发明';
    if (n >= GADGETS.length) qtext = endingSeen ? '自由探索 · 晴空岛欢迎你' : '回到风车广场的万象之门';
    else if (player.unlocked.compass) {
      let best = null, bd = 1e9;
      for (const it of gadgets.items) { if (it.collected) continue; const d = Math.hypot(it.x - player.pos.x, it.z - player.pos.z); if (d < bd) { bd = d; best = it; } }
      if (best) qtext = `寻宝罗盘指向「${best.def.name}」· ${Math.round(bd)}m`;
    }
    hudTimer += dt;
    if (hudTimer > (quality.liteSky ? 0.12 : 0.08)) {
      hudTimer = 0;
      const qc = `${n} / ${GADGETS.length}`;
      if (hud.el.questCount.textContent !== qc) hud.el.questCount.textContent = qc;
      if (hud.el.questText.textContent !== qtext) hud.el.questText.textContent = qtext;
      hud.update(quality.liteSky ? 0.12 : 0.08, {
        player, camera, fps: fpsVal, resScale: quality.pixelRatio * dynRes, region: reg,
        boss: (enemies.bossActive && enemies.boss && !enemies.boss.dead && Math.hypot(enemies.boss.pos.x - player.pos.x, enemies.boss.pos.z - player.pos.z) < 95) ? enemies.boss : null,
      });
    }
    hud.updateNumbers(dt, camera);
    miniTimer += dt;
    if (miniTimer > (quality.liteSky ? 0.2 : 0.08)) { miniTimer = 0; hud.drawMinimap(player, gadgets.items, enemies.enemies, world.waypointObjs, n); }
  }

  renderAll(dt);
  const perfCost = performance.now() - perfT0;
  perfEma = perfEma * 0.92 + perfCost * 0.08;
  if (perfCost > perfMax) perfMax = perfCost;
  gameFrames++;
  if (frameHooks.length) for (const h of frameHooks) h(lastFrameAt);
}
let gameFrames = 0;
const frameHooks = [];

function renderAll(dt) {
  renderer.info.autoReset = false;
  renderer.info.reset();
  if (postfx.enabled) {
    postfx.render(dt, { damage: damageFlash, slow: slowAmt, flash: flashAmt, flashColor: flashCol });
  } else {
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }
  lastCalls = renderer.info.render.calls; lastTris = renderer.info.render.triangles;
}

// ---------- 调试 / 自动化测试接口 ----------
window.__game = {
  get state() { return state; },
  get time() { return playTime; },
  player, enemies, gadgets, world, terrain, sky, hud, input, audio, camera, renderer, scene, postfx, fx,
  stats: () => ({ collected: collectedCount(), total: GADGETS.length, fps: fpsVal, res: quality.pixelRatio * dynRes, kills: stats.kills, state, bossDefeated: enemies.bossDefeated, bossActive: enemies.bossActive, errors: window.__gameErrors.slice(), jsMs: +perfEma.toFixed(2), jsMax: +perfMax.toFixed(2), calls: lastCalls, tris: lastTris, stage: dynStage, fog: +(quality.drawDist * dynFog).toFixed(0), tuned: settings.tuned || null }),
  bench: (sec = 8) => new Promise((resolve) => {
    const t0 = performance.now(); let frames = 0; let maxDt = 0; let last = performance.now(); const samples = [];
    const tick = () => {
      const now = performance.now(); const d = now - last; last = now; frames++; if (d > maxDt) maxDt = d; samples.push(d);
      if (now - t0 < sec * 1000) requestAnimationFrame(tick);
      else {
        samples.sort((a, b) => a - b);
        const avg = (now - t0) / frames;
        resolve({
          fpsAvg: +(1000 / avg).toFixed(1), frames,
          p50: +samples[Math.floor(samples.length * 0.5)].toFixed(1),
          p95: +samples[Math.floor(samples.length * 0.95)].toFixed(1),
          maxDt: +maxDt.toFixed(1), jsMs: +perfEma.toFixed(2), jsMax: +perfMax.toFixed(2),
          res: +(quality.pixelRatio * dynRes).toFixed(2), fog: +(quality.drawDist * dynFog).toFixed(0), stage: dynStage,
          calls: lastCalls, tris: lastTris, fpsVal: +fpsVal.toFixed(1), errors: window.__gameErrors.length,
        });
      }
    };
    requestAnimationFrame(tick);
  }),
  setStage: (s) => { dynStage = Math.max(0, Math.min(2, s)); applyDynStage(); },
  get frames() { return gameFrames; },
  runDeviceBench: () => runDeviceBench(),
  frameHooks,
  start: (auto) => startGame(auto),
  teleport: (x, z) => { player.pos.set(x, heightAt(x, z) + 0.2, z); player._camPos = null; },
  collectNearest: () => { const it = gadgets.nearest(player.pos.x, player.pos.z, 6); if (it) { collectGadget(it); return true; } return false; },
  giveAll: () => { for (const it of gadgets.items) if (!it.collected) { it.collected = true; it.group.visible = false; player.unlock(it.def.id); } hud.revealed = true; world.portal.target = 1; },
  unlockAll: () => { for (const it of gadgets.items) player.unlock(it.def.id); },
  spawnBoss: () => enemies.spawnBoss(),
  damageBoss: (n) => { if (enemies.boss && !enemies.boss.dead) { enemies.boss.takeHit(n, { dir: 0, knock: 0, heavy: true }); } },
  hurt: (n) => player.takeDamage(n, null),
  openMap, closeMap, openPause, resumeGame, showEnding,
  resetDyn: () => { dynRes = 1; dynFog = 1; applySize(true); },
};


// ---------- 真机基准测试（?bench=1）：在任意手机上一键跑 5 个场景并给出 60 帧达标结论 ----------
async function runDeviceBench() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (c, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code: c, bubbles: true }));
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:99;width:min(460px,92vw);max-height:86vh;overflow:auto;padding:18px 20px;border-radius:18px;background:rgba(6,18,38,.95);border:1px solid rgba(140,214,255,.4);color:#eaf6ff;font:13px/1.6 system-ui,"Microsoft YaHei",sans-serif;';
  panel.innerHTML = '<b style="font-size:16px">真机性能测试</b><div id="bench-log" style="margin-top:8px;color:#a9c4dd">准备中…</div>';
  document.body.appendChild(panel);
  const log = panel.querySelector('#bench-log');
  const gpu = (() => { try { const g = renderer.getContext(); const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); } catch (e) { return 'unknown'; } })();
  const measure = (ms) => new Promise((res) => {
    const s = []; let last = performance.now(); const t0 = last; let done = false;
    const f = () => { if (done) return; const n = performance.now(); s.push(n - last); last = n;
      if (n - t0 >= ms) { done = true; frameHooks.splice(frameHooks.indexOf(f), 1); s.sort((a, b) => a - b);
        res({ fps: +(1000 / ((n - t0) / s.length)).toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), slow: +(s.filter((x) => x > 20).length / s.length * 100).toFixed(1) }); } };
    frameHooks.push(f);
  });
  const combo = (ms) => { let stop = false; (async () => { const seq = ['KeyJ', 'KeyJ', 'KeyJ', 'KeyK', 'ShiftLeft', 'KeyJ', 'KeyQ', 'Space', 'KeyJ']; let i = 0; while (!stop) { const c = seq[i++ % seq.length]; key(c, true); await sleep(40); key(c, false); await sleep(120); } })(); setTimeout(() => { stop = true; }, ms); };
  const scen = [
    ['出生广场待机', async () => { window.__game.teleport(0, 8); }, null],
    ['暖阳镇奔跑', async () => { window.__game.teleport(-300, 120); player.camYaw = -Math.PI / 2; key('KeyW', true); }, () => key('KeyW', false)],
    ['松风山连招战斗', async () => { window.__game.teleport(292, -200); combo(6500); }, null],
    ['霓光城 Boss 战', async () => { player.hp = player.maxHp; window.__game.teleport(-240, -222); combo(6500); }, null],
    ['云上高原悬停', async () => { player.hp = player.maxHp; window.__game.teleport(60, 440); key('Space', true); await sleep(80); key('Space', false); await sleep(120); key('Space', true); key('KeyW', true); }, () => { key('Space', false); key('KeyW', false); }],
  ];
  for (const it of gadgets.items) player.unlock(it.def.id);
  await sleep(1500);
  const rows = [];
  for (const [name, setup, teardown] of scen) {
    log.textContent = `测试中：${name}（${rows.length + 1}/${scen.length}）`;
    await setup(); await sleep(1200);
    const r = await measure(5000);
    if (teardown) teardown();
    player.invulnT = 0; if (player.isDead) respawnPlayer();
    rows.push({ name, ...r });
  }
  const minFps = Math.min(...rows.map((r) => r.fps));
  const pass = minFps >= 57;
  const info = `${navigator.userAgent}\nGPU: ${gpu}\nCPU 线程: ${navigator.hardwareConcurrency || '?'} · 内存: ${navigator.deviceMemory || '?'}GB · 画质: ${QUALITY[settings.quality].label} · 渲染倍率 ${(quality.pixelRatio * dynRes).toFixed(2)}`;
  const text = rows.map((r) => `${r.name}: ${r.fps} FPS（P95 ${r.p95}ms，>20ms 帧 ${r.slow}%）`).join('\n');
  log.innerHTML = `<div style="font-size:15px;font-weight:800;color:${pass ? '#7effb2' : '#ffd84d'}">${pass ? '✔ 稳定 60 帧' : '⚠ 未达稳定 60 帧'}（最低 ${minFps} FPS）</div>`
    + `<pre style="white-space:pre-wrap;margin:8px 0;color:#d7ecff">${text}</pre><pre style="white-space:pre-wrap;color:#8fb4d4;font-size:11px">${info}</pre>`
    + `<button id="bench-copy" style="padding:8px 14px;border-radius:10px;border:0;font-weight:800;background:#5fe0ff;color:#04162b">复制结果</button> <button id="bench-close" style="padding:8px 14px;border-radius:10px;border:1px solid #3b6a88;background:transparent;color:#eaf6ff">关闭</button>`;
  panel.querySelector('#bench-copy').onclick = () => { try { navigator.clipboard.writeText(text + '\n' + info); } catch (e) { /* ignore */ } };
  panel.querySelector('#bench-close').onclick = () => panel.remove();
  window.__benchResult = { pass, minFps, rows, gpu, ua: navigator.userAgent, quality: settings.quality };
  return window.__benchResult;
}

// ---------- 启动 ----------
boot();
frame();
