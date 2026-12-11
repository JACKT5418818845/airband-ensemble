// ============================================================================
// 空气乐队 · 设计系统与矢量资产映射
// ----------------------------------------------------------------------------
// 一次定义，全站复用。目标：
//   1) 彻底移除 Emoji —— 歌曲用「唱片 / 声波 / 磁带」，乐器用统一线稿插画；
//   2) 统一视觉语言 —— 宣纸暖白 / 墨色 / 朱砂 / 深墨绿，物理阴影，去霓虹；
//   3) 每个声部都有「角色定位」，让选乐器像在挑乐队席位，而不是挑图标。
// 所有 SVG 使用 currentColor + 统一 2.2 描边，可随主题着色，不会串风格。
// ============================================================================

// ---------------- 设计令牌（与 css/*.css 的 :root 保持一致） ----------------
export const PALETTE = {
  paper: '#F4F0E6',        // 宣纸暖白
  paperDeep: '#EAE3D3',    // 宣纸暗部
  paperLight: '#FBF8F0',   // 卡片提亮
  ink: '#1D211E',          // 墨色
  inkSoft: '#4A5148',      // 淡墨
  inkFaint: '#8A8C80',     // 更淡的墨
  stage: '#222823',        // 深墨绿（演奏 / 大屏舞台）
  stageDeep: '#191E1A',
  vermilion: '#B64B36',    // 朱砂
  vermilionLight: '#C77A5C',
  jade: '#3E5C4B',         // 墨绿
  gold: '#B08A4F',         // 赭金
  slate: '#4A6470',        // 黛青
  clay: '#7A6A55',         // 赭石
};

// 席位主色：低饱和矿物色，不用荧光色
export const SEAT_COLORS = ['#B64B36', '#B08A4F', '#3E5C4B', '#4A6470', '#7A6A55'];

// ---------------- 图片资产（由 Ardot 设计稿导出的透明矢量位图） ----------------
export const IMG = {
  brand: 'images/brand.png',      // 朱砂印章 + 声波
  avatars: 'images/avatars.png',  // 乐手头像组
  qr: 'images/qr.png',            // 装饰二维码
  drum: 'images/inst-drum.png',
  pipa: 'images/inst-pipa.png',
  zither: 'images/inst-gu.png',
  bass: 'images/inst-bass.png',
  songApple: 'images/song-apple.png',
  songWave: 'images/song-blue.png',
  songTape: 'images/song-tape.png',
};

// ---------------- 歌曲：不用实物图，用唱片 / 声波 / 磁带 ----------------
export const SONG_ART = {
  xiaopingguo: {
    art: IMG.songApple, name: '小苹果', subtitle: '筷子兄弟',
    tag: '黑胶唱片', meta: '125 BPM · C 大调', tone: 'vermilion',
    desc: '轻快跳跃，一响起来全场都想跟着打拍子',
  },
  zaishenbian: {
    art: IMG.songWave, name: '在你的身边', subtitle: '盛哲',
    tag: '声波纹理', meta: '80 BPM · C 大调', tone: 'slate',
    desc: '安静绵长，适合把声音慢慢叠在一起',
  },
  qinghuaci: {
    art: IMG.songTape, name: '青花瓷', subtitle: '周杰伦',
    tag: '磁带', meta: '60 BPM · C 宫', tone: 'jade',
    desc: '留白与水墨，民族乐器最出彩的一首',
  },
};

export function songArt(id) { return SONG_ART[id] || SONG_ART.xiaopingguo; }

// ---------------- 统一线稿乐器 SVG ----------------
// 规则：viewBox 0 0 64 64 / fill none / stroke currentColor / 圆头圆角
const svg = (body) => `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const GLYPH = {
  // 主旋律 / 领奏：一条清晰的声波 + 落点
  lead: svg('<path d="M6 34 C13 34 13 18 20 18 S27 46 34 46 S41 22 48 22 S55 34 58 34"/><circle cx="32" cy="32" r="3.4" fill="currentColor" stroke="none"/>'),
  // 鼓：鼓身 + 交叉鼓槌
  drum: svg('<path d="M14 28 H50 L47 48 H17 Z"/><ellipse cx="32" cy="28" rx="18" ry="5"/><path d="M18 18 L34 30 M46 16 L30 30"/><circle cx="17" cy="17" r="2.4" fill="currentColor" stroke="none"/><circle cx="47" cy="15" r="2.4" fill="currentColor" stroke="none"/>'),
  // 贝斯：琴身 + 长颈 + 弦
  bass: svg('<path d="M20 46 C12 42 12 30 20 27 C25 25 28 28 30 30 L44 14 L50 20 L34 36 C36 40 34 45 30 47 C27 49 23 48 20 46 Z"/><circle cx="24" cy="36" r="2" fill="currentColor" stroke="none"/><path d="M44 14 L50 20"/>'),
  // 铺底：三层叠波（和弦垫）
  pad: svg('<path d="M8 24 C16 16 22 32 30 24 S44 16 56 24"/><path d="M8 34 C16 26 22 42 30 34 S44 26 56 34" opacity=".72"/><path d="M8 44 C16 36 22 52 30 44 S44 36 56 44" opacity=".45"/>'),
  // 钢琴：键盘
  piano: svg('<rect x="7" y="20" width="50" height="26" rx="3"/><path d="M17 20 V46 M27 20 V46 M37 20 V46 M47 20 V46"/><path d="M14 20 V32 H19 V20 M24 20 V32 H29 V20 M34 20 V32 H39 V20 M44 20 V32 H49 V20" fill="currentColor" stroke="none" opacity=".85"/>'),
  // 吉他：8 字琴身 + 音孔 + 琴颈
  guitar: svg('<path d="M32 22 C22 18 18 26 20 34 C21 41 16 45 16 50 C16 56 24 58 32 54 C40 58 48 56 48 50 C48 45 43 41 44 34 C46 26 42 18 32 22 Z"/><circle cx="32" cy="36" r="5"/><path d="M32 22 L32 8 M28 8 H36"/>'),
  // 弦乐：小提琴 + 琴弓
  strings: svg('<path d="M32 10 C24 10 24 18 27 22 C22 25 20 31 20 37 C20 47 26 54 32 54 C38 54 44 47 44 37 C44 31 42 25 37 22 C40 18 40 10 32 10 Z"/><path d="M28 22 H36 M28 44 H36"/><path d="M9 14 L54 50" opacity=".7"/>'),
  // 琵琶：梨形 + 弦 + 琴轴
  pipa: svg('<path d="M32 12 C22 12 18 22 18 34 C18 46 24 54 32 54 C40 54 46 46 46 34 C46 22 42 12 32 12 Z"/><path d="M26 14 V50 M32 12 V52 M38 14 V50" opacity=".65"/><path d="M28 12 L26 6 M36 12 L38 6"/><circle cx="32" cy="36" r="3" fill="currentColor" stroke="none"/>'),
  // 二胡：琴杆 + 琴筒 + 弓
  erhu: svg('<path d="M26 8 V46 M38 8 V46"/><path d="M20 46 H44 L42 56 H22 Z"/><path d="M26 16 H38"/><path d="M10 22 C22 30 42 34 56 28" opacity=".7"/>'),
  // 古筝：长梯形 + 弦 + 雁柱
  zither: svg('<path d="M6 24 L56 18 L58 44 L8 50 Z"/><path d="M9 30 L56 24 M10 36 L57 30 M11 42 L58 36" opacity=".7"/><path d="M24 27 L24 46 M40 24 L40 43" opacity=".55"/>'),
  // 笛子：横管 + 指孔 + 吹孔
  flute: svg('<rect x="6" y="27" width="52" height="10" rx="5"/><circle cx="16" cy="32" r="2.2" fill="currentColor" stroke="none"/><circle cx="30" cy="32" r="1.8"/><circle cx="38" cy="32" r="1.8"/><circle cx="46" cy="32" r="1.8"/><path d="M52 27 V37"/>'),
};

export function glyph(family) { return GLYPH[family] || GLYPH.lead; }

// ---------------- 音色 → 视觉资产 / 角色定位 ----------------
// img 存在时用设计稿导出的插画（选乐器卡片主视觉）；
// svg 用于 HUD、席位、大屏等小尺寸场景，保证 13 个声部全部有形可依。
export const INSTRUMENT_ART = {
  lead:    { name: '主旋律', role: '领奏 · 抓住耳朵的那一句', color: PALETTE.vermilion, family: 'lead',    img: null,          svg: GLYPH.lead },
  beat:    { name: '电子鼓', role: '节奏心脏 · 稳住全场的拍子', color: PALETTE.gold,      family: 'drum',    img: IMG.drum,      svg: GLYPH.drum },
  bass:    { name: '贝斯',   role: '低音基石 · 托住整首歌',     color: PALETTE.jade,      family: 'bass',    img: IMG.bass,      svg: GLYPH.bass },
  pad:     { name: '铺底',   role: '和声底色 · 让声音有温度',     color: PALETTE.slate,     family: 'pad',     img: null,          svg: GLYPH.pad },
  piano:   { name: '钢琴',   role: '领奏 · 一粒粒清晰的音',       color: PALETTE.slate,     family: 'piano',   img: null,          svg: GLYPH.piano },
  guitar:  { name: '吉他',   role: '和声织体 · 轻轻扫过',         color: PALETTE.gold,      family: 'guitar',  img: null,          svg: GLYPH.guitar },
  strings: { name: '弦乐',   role: '和声铺陈 · 把情绪拉长',       color: PALETTE.jade,      family: 'strings', img: null,          svg: GLYPH.strings },
  drums:   { name: '鼓',     role: '节奏心脏 · 稳住全场的拍子',   color: PALETTE.gold,      family: 'drum',    img: IMG.drum,      svg: GLYPH.drum },
  pipa:    { name: '琵琶',   role: '珠落玉盘 · 主旋律',           color: PALETTE.vermilion, family: 'pipa',    img: IMG.pipa,      svg: GLYPH.pipa },
  erhu:    { name: '二胡',   role: '如泣如诉 · 拉住旋律',         color: PALETTE.clay,      family: 'erhu',    img: null,          svg: GLYPH.erhu },
  guzheng: { name: '古筝',   role: '行云流水 · 和声与留白',       color: PALETTE.jade,      family: 'zither',  img: IMG.zither,    svg: GLYPH.zither },
  flute:   { name: '笛子',   role: '清亮悠远 · 主旋律',           color: PALETTE.slate,     family: 'flute',   img: null,          svg: GLYPH.flute },
};

const FALLBACK = { name: '乐手', role: '一起把这首演奏完', color: PALETTE.vermilionLight, family: 'lead', img: null, svg: GLYPH.lead };

export function instrumentOf(key) { return INSTRUMENT_ART[key] || FALLBACK; }

// ---------------- 乐器专属视觉语言 ----------------
// 演奏页不再是"一套通用光圈"：不同声部看到不同的节奏引导与命中形态。
//   percussion  打击 → 下落打击块 + 判定线 + 地面震动波纹
//   pluck       弹拨 → 琴弦驻波 + 沿弦滑过的和弦光波
//   air         气韵 → 飘落竹叶 + 流云（古筝 / 笛子）
//   wave        声波 → 收拢光圈 + 同心声波轨道（主旋律 / 铺底）
// 粒子也随声部换形：碎块 / 拨弦火花 / 竹叶 / 圆点。
export const VISUALS = {
  percussion: {
    label: '打击', particle: 'shard',
    cue: '鼓点落到底线，就是这一拍',
    zoneTitle: '跟着下落的鼓点，砸在拍上',
    zoneSub: '方块压到底线时轻点，鼓声会稳住全场',
  },
  pluck: {
    label: '弹拨', particle: 'spark',
    cue: '琴弦绷紧的那一瞬，拨下去',
    zoneTitle: '拨动琴弦，让光波沿着弦走',
    zoneSub: '光点滑到弦中央时轻点',
  },
  air: {
    label: '气韵', particle: 'leaf',
    cue: '竹叶落进中心，就是这一拍',
    zoneTitle: '让音符像竹叶一样落进拍里',
    zoneSub: '叶片飘到中心时轻点，留白也是节奏',
  },
  wave: {
    label: '声波', particle: 'dot',
    cue: '光圈收拢到中心，就是这一拍',
    zoneTitle: '跟着收拢的光圈，轻点这里',
    zoneSub: '光圈落到中心，就是这一拍',
  },
};

const VISUAL_OF = {
  beat: 'percussion', drums: 'percussion',
  bass: 'pluck', pipa: 'pluck', guitar: 'pluck', piano: 'pluck', strings: 'pluck', erhu: 'pluck',
  guzheng: 'air', flute: 'air',
  lead: 'wave', pad: 'wave',
};

export function visualOf(key) {
  const type = VISUAL_OF[key] || 'wave';
  return { type, ...VISUALS[type] };
}

// ---------------- 演示用的乐手名（无 Emoji、无技术噪音） ----------------
const NAMES = ['阿澈', '小满', '阿岭', 'Nina', '老周', '一一', '阿柚', '北辰', '青禾', '阿岚'];
export function nameFor(clientId) {
  let h = 0;
  const s = String(clientId || 'guest');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return NAMES[h % NAMES.length];
}

// ---------------- 小工具 ----------------
export function rgba(hex, a) {
  const h = String(hex || '#000000').replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6);
  const n = parseInt(v, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
