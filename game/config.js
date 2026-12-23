// 波可：万象包奇遇 — 全局配置
export const WORLD = {
  half: 800,          // 世界半径（米）
  chunk: 100,         // 地形分块边长
  seaLevel: 0.2,      // 水面高度
  spawn: { x: 0, z: 8 },
};

export const PALETTE = {
  blue: '#2b8ce8', blueDark: '#1763b3', blueLight: '#63b8ff',
  white: '#f7fbff', cream: '#fff4dc', red: '#ff4d5a', nose: '#ff3b4a',
  yellow: '#ffd23e', gold: '#ffc02e', navy: '#0b2545',
  grass: '#67c95a', grassDark: '#3f9e4f', grassLight: '#a4e46b',
  sand: '#f0dfae', rock: '#8a8f9c', rockDark: '#5d6373',
  snow: '#f2f8ff', tech: '#3c4a6e', techGlow: '#5ce8ff',
  purple: '#7b4dff', shadow: '#1b1430',
};

// 画质档位：低端安卓默认 low；桌面默认 high
export const QUALITY = {
  low: {
    label: '流畅', pixelRatio: 0.6, maxRatio: 0.75, minRatio: 0.38, fpsCap: 60,
    post: false, bloom: 0, shadows: false, shadowSize: 512,
    drawDist: 160, chunkRadius: 190, grass: 0, particles: 120, clouds: 0,
    msaa: 0, vegDensity: 0.42, outline: true, waterDetail: 0, seg: 8, antialias: false, liteSky: true,
  },
  medium: {
    label: '均衡', pixelRatio: 0.85, maxRatio: 1.0, minRatio: 0.55, fpsCap: 60,
    post: true, bloom: 0.55, shadows: true, shadowSize: 1024,
    drawDist: 330, chunkRadius: 370, grass: 500, particles: 320, clouds: 12,
    msaa: 0, vegDensity: 0.78, outline: true, waterDetail: 1, seg: 12,
  },
  high: {
    label: '高画质', pixelRatio: 1.0, maxRatio: 1.5, minRatio: 0.7,
    post: true, bloom: 1.0, shadows: true, shadowSize: 2048,
    drawDist: 480, chunkRadius: 520, grass: 1400, particles: 460, clouds: 18,
    msaa: 4, vegDensity: 1.0, outline: true, waterDetail: 1, seg: 14,
  },
  ultra: {
    label: '极致', pixelRatio: 1.25, maxRatio: 2.0, minRatio: 0.8,
    post: true, bloom: 1.25, shadows: true, shadowSize: 2048,
    drawDist: 560, chunkRadius: 600, grass: 2400, particles: 600, clouds: 24,
    msaa: 4, vegDensity: 1.0, outline: true, waterDetail: 1, seg: 14,
  },
};

export const REGIONS = [
  { id: 'lot', name: '风车广场', en: 'WINDMILL PLAZA', x: 0, z: 0, r: 78, color: '#7ee0ff', desc: '冒险开始的地方，大风车日夜转个不停。' },
  { id: 'town', name: '暖阳镇', en: 'SUNNY TOWN', x: -230, z: 120, r: 200, color: '#ffd36b', desc: '住宅、学校与公园，宁静的小镇。' },
  { id: 'hill', name: '松风山', en: 'PINEWIND PEAK', x: 230, z: -150, r: 200, color: '#7be08f', desc: '森林与山顶神社，能望见整座岛。' },
  { id: 'future', name: '霓光城', en: 'NEON CITY', x: -240, z: -240, r: 165, color: '#b48bff', desc: '霓虹与高塔，锈齿鼠军团的老巢。' },
  { id: 'cloud', name: '云上高原', en: 'CLOUD PLATEAU', x: 80, z: 450, r: 170, color: '#ffffff', desc: '穿过云层的高原，风里都是自由。' },
  { id: 'coast', name: '星之海岸', en: 'STAR COAST', x: 380, z: 290, r: 170, color: '#5fe1d0', desc: '浪花与灯塔，晴空岛的东南尽头。' },
];

// 12 件万象包发明（收集目标）
export const GADGETS = [
  {
    id: 'glider', name: '风翼背包', en: 'WIND WINGS', icon: 'glider', x: 24, z: 16, region: 'lot',
    desc: '空格二段跳，空中长按空格展开风翼悬停飞行。解锁空中连击。',
    tip: '长按空格悬停，能量耗尽前可以一直飞。',
  },
  {
    id: 'warpkey', name: '星门钥匙', en: 'STAR KEY', icon: 'warpkey', x: -16, z: -24, region: 'lot',
    desc: '按 M 打开世界地图，在已激活的星门之间传送。',
    tip: '靠近星门按 E 即可激活。',
  },
  {
    id: 'puff', name: '蜜糖云朵糕', en: 'HONEY PUFF', icon: 'puff', x: -268, z: 132, region: 'town',
    desc: '按 G 吃一块回复生命，共 3 块，每次星门传送时补满。',
    tip: '米洛爷爷的拿手点心。',
  },
  {
    id: 'gust', name: '气浪手套', en: 'GUST GLOVE', icon: 'gust', x: -160, z: 68, region: 'town',
    desc: '按 Q 打出气浪弹，击退并击飞敌人。',
    tip: '消耗 15 点能量，可以对空。',
  },
  {
    id: 'prism', name: '缩缩棱镜', en: 'MINI PRISM', icon: 'prism', x: 152, z: -62, region: 'hill',
    desc: '按 C 缩小前方扇形范围内的敌人 8 秒，缩小的敌人受到的伤害更高。',
    tip: '冷却 12 秒。',
  },
  {
    id: 'cloak', name: '雾影斗篷', en: 'MIST CLOAK', icon: 'cloak', x: 250, z: -178, region: 'hill',
    desc: '按 V 隐身 6 秒，敌人会丢失目标。',
    tip: '冷却 16 秒。',
  },
  {
    id: 'berry', name: '智慧莓', en: 'SAGE BERRY', icon: 'berry', x: -150, z: 190, region: 'town',
    desc: '永久提升生命上限 +30 与攻击力 +15%。',
    tip: '酸酸甜甜，越吃越聪明。',
  },
  {
    id: 'hourglass', name: '慢时沙漏', en: 'SLOWSAND GLASS', icon: 'hourglass', x: -240, z: -240, region: 'future',
    desc: '按 R 让时间变慢 4 秒，敌人动作迟缓，只有你保持全速。',
    tip: '锈齿鼠王守着它，先击败鼠王。',
    boss: true,
  },
  {
    id: 'shell', name: '回声海螺', en: 'ECHO SHELL', icon: 'shell', x: -305, z: -305, region: 'future',
    desc: '点亮世界地图上的全部发明与星门标记。',
    tip: '贴在耳边，能听见整座岛的声音。',
  },
  {
    id: 'compass', name: '寻宝罗盘', en: 'SEEKER COMPASS', icon: 'compass', x: 392, z: 286, region: 'coast',
    desc: '任务栏会实时指向最近的未收集发明。',
    tip: '指针永远指向你想找的东西。',
  },
  {
    id: 'board', name: '疾风滑板', en: 'GALE BOARD', icon: 'board', x: 78, z: 448, region: 'cloud',
    desc: '移动速度永久提升 25%，闪避距离更远。',
    tip: '踩上去就停不下来。',
  },
  {
    id: 'feather', name: '凤尾羽', en: 'PHOENIX PLUME', icon: 'feather', x: 36, z: 500, region: 'cloud',
    desc: '倒下时自动复活一次并恢复 60% 生命，重新出发后再次充能。',
    tip: '关键时刻能救命。',
  },
];

// 星门传送点
export const WAYPOINTS = [
  { id: 'lot', name: '风车广场', x: 4, z: 16 },
  { id: 'town', name: '暖阳镇', x: -224, z: 142 },
  { id: 'hill', name: '松风山', x: 206, z: -112 },
  { id: 'future', name: '霓光城', x: -226, z: -206 },
  { id: 'cloud', name: '云上高原', x: 74, z: 428 },
  { id: 'coast', name: '星之海岸', x: 372, z: 268 },
];

// 敌人营地
export const CAMPS = [
  { x: 172, z: -74, type: 'grunt', count: 3, region: 'hill' },
  { x: 292, z: -206, type: 'mix', count: 4, region: 'hill' },
  { x: 118, z: -168, type: 'brute', count: 2, region: 'hill' },
  { x: -186, z: -286, type: 'grunt', count: 3, region: 'future' },
  { x: -304, z: -196, type: 'flyer', count: 3, region: 'future' },
  { x: -262, z: -168, type: 'brute', count: 2, region: 'future' },
  { x: 40, z: 418, type: 'grunt', count: 3, region: 'cloud' },
  { x: 128, z: 486, type: 'mix', count: 4, region: 'cloud' },
  { x: 332, z: 232, type: 'grunt', count: 3, region: 'coast' },
  { x: 428, z: 338, type: 'mix', count: 3, region: 'coast' },
];

export const BOSS = { x: -240, z: -240, arena: 34, hp: 900, name: '锈齿鼠王', en: 'RUSTFANG KING' };

export const ENEMY_TYPES = {
  grunt: { name: '锈齿鼠兵', hp: 70, speed: 4.6, damage: 8, range: 2.3, windup: 0.45, recover: 0.9, scale: 0.86, style: 100, radius: 0.62 },
  flyer: { name: '飞齿无人机', hp: 48, speed: 5.2, damage: 7, range: 15, windup: 0.8, recover: 1.4, scale: 0.85, style: 120, radius: 0.6, fly: 3.6 },
  brute: { name: '重甲锈鼠', hp: 210, speed: 2.9, damage: 16, range: 3.2, windup: 0.75, recover: 1.3, scale: 1.75, style: 180, radius: 1.1 },
  boss: { name: '锈齿鼠王', hp: 900, speed: 3.6, damage: 18, range: 4.4, windup: 0.7, recover: 1.1, scale: 3.0, style: 400, radius: 1.9 },
};

export const PLAYER = {
  maxHp: 100, maxEnergy: 100, speed: 8.2, sprint: 1.0, jumpV: 11.2, gravity: -30,
  airControl: 0.72, radius: 0.5, height: 1.55, hoverRise: 2.2, hoverDrain: 11,
  energyRegen: 14, dodgeSpeed: 17, dodgeTime: 0.34, dodgeIFrame: [0.04, 0.26],
};

// 风格评级阈值（鬼泣式）
export const STYLE_RANKS = [
  { min: 0, rank: 'D', label: '无聊', color: '#9fb3c8' },
  { min: 350, rank: 'C', label: '还行', color: '#7fe0a8' },
  { min: 800, rank: 'B', label: '不错', color: '#6fd6ff' },
  { min: 1500, rank: 'A', label: '漂亮', color: '#ffd84d' },
  { min: 2500, rank: 'S', label: '帅气', color: '#ffa63d' },
  { min: 4000, rank: 'SS', label: '华丽', color: '#ff6b6b' },
  { min: 6000, rank: 'SSS', label: '天下无双', color: '#ff4dd2' },
];

export const SAVE_KEY = 'poko-wonders-save-v1';
