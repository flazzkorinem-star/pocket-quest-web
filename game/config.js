// 哆啦B梦：百宝袋奇遇 — 全局配置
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
    label: '流畅', pixelRatio: 0.62, maxRatio: 0.75, minRatio: 0.45,
    post: false, bloom: 0, shadows: false, shadowSize: 512,
    drawDist: 200, chunkRadius: 230, grass: 0, particles: 200, clouds: 6,
    msaa: 0, vegDensity: 0.55, outline: true, waterDetail: 0, seg: 10,
  },
  medium: {
    label: '均衡', pixelRatio: 0.85, maxRatio: 1.0, minRatio: 0.55,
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
  { id: 'lot', name: '空地', en: 'VACANT LOT', x: 0, z: 0, r: 78, color: '#7ee0ff', desc: '一切开始的地方，水泥管与夕阳。' },
  { id: 'town', name: '野比町', en: 'NOBI TOWN', x: -230, z: 120, r: 200, color: '#ffd36b', desc: '住宅、学校与公园，宁静的小镇。' },
  { id: 'hill', name: '后山', en: 'BACK HILLS', x: 230, z: -150, r: 200, color: '#7be08f', desc: '森林与神社，山顶能望见整片大地。' },
  { id: 'future', name: '未来都市', en: '22ND CENTURY', x: -240, z: -240, r: 165, color: '#b48bff', desc: '霓虹与高塔，机械鼠军团盘踞于此。' },
  { id: 'cloud', name: '云上高原', en: 'CLOUD PLATEAU', x: 80, z: 450, r: 170, color: '#ffffff', desc: '穿过云层的高原，风里都是自由。' },
  { id: 'coast', name: '星之海岸', en: 'STAR COAST', x: 380, z: 290, r: 170, color: '#5fe1d0', desc: '浪花与灯塔，世界的东南尽头。' },
];

// 12 件百宝袋道具（收集目标）
export const GADGETS = [
  {
    id: 'takecopter', name: '竹蜻蜓', en: 'TAKECOPTER', icon: 'takecopter', x: 24, z: 16, region: 'lot',
    desc: '按空格二段跳，空中长按空格可悬停飞行。解锁空中连击。',
    tip: '长按空格悬停，体力耗尽前可以一直飞。',
  },
  {
    id: 'anydoor', name: '任意门', en: 'ANYWHERE DOOR', icon: 'anydoor', x: -16, z: -24, region: 'lot',
    desc: '按 M 打开世界地图，传送到已激活的任意门。',
    tip: '靠近任意门即可激活它。',
  },
  {
    id: 'dorayaki', name: '铜锣烧', en: 'DORAYAKI', icon: 'dorayaki', x: -268, z: 132, region: 'town',
    desc: '按 G 吃一个回复生命，共有 3 份，可在任意门补充。',
    tip: '最爱的点心，永远能治愈伤痛。',
  },
  {
    id: 'aircannon', name: '空气炮', en: 'AIR CANNON', icon: 'aircannon', x: -160, z: 68, region: 'town',
    desc: '按 Q 发射冲击波，击退并击飞敌人。',
    tip: '消耗 15 点能量，可以对空。',
  },
  {
    id: 'shrinkray', name: '缩小灯', en: 'SHRINK RAY', icon: 'shrinkray', x: 152, z: -62, region: 'hill',
    desc: '按 C 缩小前方扇形范围内的敌人 8 秒，缩小的敌人受到的伤害更高。',
    tip: '冷却 12 秒。',
  },
  {
    id: 'stonehat', name: '石头帽', en: 'STONE HAT', icon: 'stonehat', x: 250, z: -178, region: 'hill',
    desc: '按 V 隐身 6 秒，敌人会失去目标。',
    tip: '冷却 16 秒。',
  },
  {
    id: 'memorybread', name: '记忆面包', en: 'MEMORY BREAD', icon: 'memorybread', x: -150, z: 190, region: 'town',
    desc: '永久提升生命上限 +30 与攻击力 +15%。',
    tip: '吃掉书本？不，吃掉知识。',
  },
  {
    id: 'timemachine', name: '时光机', en: 'TIME MACHINE', icon: 'timemachine', x: -240, z: -240, region: 'future',
    desc: '按 R 减缓时间 4 秒，敌人动作变慢，只有你还保持全速。',
    tip: '击败盘踞在广场的机械鼠王才能取得。',
    boss: true,
  },
  {
    id: 'translationjelly', name: '翻译魔芋', en: 'TRANSLATION JELLY', icon: 'jelly', x: -305, z: -305, region: 'future',
    desc: '点亮世界地图上所有道具与任意门标记。',
    tip: '吃了它，什么语言都能听懂。',
  },
  {
    id: 'searchstick', name: '寻人手杖', en: 'SEARCH STICK', icon: 'searchstick', x: 392, z: 286, region: 'coast',
    desc: '屏幕边缘的箭头会指向最近的未收集道具。',
    tip: '找东西的必备神器。',
  },
  {
    id: 'hobbyhorse', name: '竹马', en: 'HOBBY HORSE', icon: 'hobbyhorse', x: 78, z: 448, region: 'cloud',
    desc: '移动速度永久提升 25%，冲刺距离更远。',
    tip: '虽然是玩具，但真的很快。',
  },
  {
    id: 'revive', name: '复活液', en: 'REVIVE POTION', icon: 'revive', x: 36, z: 500, region: 'cloud',
    desc: '倒下时自动复活一次并恢复 60% 生命，休息后再次充能。',
    tip: '关键时刻能救命。',
  },
];

// 任意门传送点
export const WAYPOINTS = [
  { id: 'lot', name: '空地', x: 4, z: 16 },
  { id: 'town', name: '野比町', x: -224, z: 142 },
  { id: 'hill', name: '后山', x: 206, z: -112 },
  { id: 'future', name: '未来都市', x: -226, z: -206 },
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

export const BOSS = { x: -240, z: -240, arena: 34, hp: 900, name: '机械鼠王', en: 'MECHA RAT KING' };

export const ENEMY_TYPES = {
  grunt: { name: '机械鼠兵', hp: 70, speed: 4.6, damage: 8, range: 2.3, windup: 0.45, recover: 0.9, scale: 0.86, style: 100, radius: 0.62 },
  flyer: { name: '飞鼠无人机', hp: 48, speed: 5.2, damage: 7, range: 15, windup: 0.8, recover: 1.4, scale: 0.85, style: 120, radius: 0.6, fly: 3.6 },
  brute: { name: '重甲鼠', hp: 210, speed: 2.9, damage: 16, range: 3.2, windup: 0.75, recover: 1.3, scale: 1.75, style: 180, radius: 1.1 },
  boss: { name: '机械鼠王', hp: 900, speed: 3.6, damage: 18, range: 4.4, windup: 0.7, recover: 1.1, scale: 3.0, style: 400, radius: 1.9 },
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

export const SAVE_KEY = 'dorab-pocket-save-v1';
