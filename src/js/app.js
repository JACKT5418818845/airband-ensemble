// ============================================================================
// 空气乐队 · 手机端  ——  选歌 → 选乐器（看房间席位）→ 沉浸演奏
// ----------------------------------------------------------------------------
// 保留原项目的音频引擎 / 共享时钟 / 星星乐句算法 / 合奏协议；
// 重做的是「视觉与交互」：
//   · 深蓝星空 + 霓虹发光  →  深墨绿声场 + 同心声波轨道 + 宣纸暖白核心
//   · 全屏随机点星星        →  下半屏大热区，收拢光圈落到中心即可点（防误触）
//   · 和弦干巴巴一个字母    →  呼吸和弦卡 + 四拍指示 + 全曲进度
//   · 别人的命中只是涟漪    →  带名字/乐器色的同步反馈流（网络同步可视化）
//   · 命中只有一圈光        →  朱砂波纹 + 粒子爆发 + 热区物理按压
// ============================================================================

import { AudioEngine } from './audio.js';
import { SONG_LIST, getSong } from './song.js';
import { Clock } from './clock.js';
import { Network } from './net.js';
import { songArt, instrumentOf, visualOf, PALETTE, rgba, nameFor } from './assets.js';

const TAU = Math.PI * 2;
const $ = (id) => document.getElementById(id);

const clock = new Clock();
const net = new Network();
net.room = roomFromUrl();
net.clientId = myClientId();
const audio = new AudioEngine(clock, { guide: false }); // 手机只发自己的乐器

// ---------------- DOM ----------------
const songView = $('song-view'), pickView = $('pick-view'), gameView = $('game-view');
const songList = $('song-list'), instList = $('instrument-list');
const canvas = $('sky'), ctx = canvas.getContext('2d');
const playZone = $('play-zone');
const songRoom = $('song-room'), songOnline = $('song-online'), songStripCount = $('song-strip-count');
const songBack = $('song-back'), pickBack = $('pick-back'), pickRoom = $('pick-room');
const nowSongArt = $('now-song-art'), nowSongName = $('now-song-name'), nowSongMeta = $('now-song-meta');
const seatCount = $('seat-count'), seatNote = $('seat-note');
const joinBtn = $('join-btn'), switchBtn = $('switch-btn'), pickCancel = $('pick-cancel');
const hudInstrument = $('hud-instrument'), hudGlyph = $('hud-glyph'), hudInstName = $('hud-inst-name');
const hudSong = $('hud-song'), hudSection = $('hud-section'), hudDots = $('hud-dots'), hudPlayers = $('hud-players');
const chordCard = $('chord-card'), chordEl = $('chord-indicator'), beatRow = $('beat-row');
const progressFill = $('progress-fill'), syncFeed = $('sync-feed');
const playTitle = $('play-title'), playSub = $('play-sub'), toastEl = $('toast');
const cueGlyph = $('cue-glyph'), cueInst = $('cue-inst'), cueLine = $('cue-line'), cueKind = $('cue-kind');
const endView = $('end-view'), endSub = $('end-sub'), btnAgain = $('btn-again'), btnExit = $('btn-exit');

// ---------------- 乐句参数（单位：拍） ----------------
const EMERGE_LEAD = 0.8;   // 光圈提前多少拍开始"长出来"
const PREVIEW_LEAD = 1.2;  // 更早出现的收拢环，提前提示这一拍
const HIT_LATE = 1.5;      // 超过目标拍多久算错过
const HIT_EARLY = 0.9;     // 拍前多久开始允许命中（容错窗口）
const HIT_AFTER = 1.0;     // 拍后多久仍算命中
const STAR_GAP = 2;        // 两颗星最小间隔（拍）

let currentSongId = 'xiaopingguo';
let userPickedSong = false;   // 用户已主动选歌后，启动/轮询的 roster 不再回退本地选择
let song = getSong(currentSongId);
let flat = [], STARS = [], N = 0, LOOP_BEATS = 0, beatSec = 0.48, STAR_POS = [];
loadSong(currentSongId);

let myInstrument = null;
let myColor = PALETTE.vermilion;
let myVisual = visualOf(null);      // 当前乐器的专属视觉语言
let players = [];
let ended = false;
let activeStar = null;
let ripples = [], bursts = [], particles = [];
let stringVibe = 0;                 // 弹拨命中后琴弦的余振（0~1）
let hitFlash = 0;                   // 命中瞬间核心闪光的强度（0~1）
let cursor = 0;
let W = 0, H = 0, DPR = 1;
let HIT = { x: 0, y: 0, r: 60 };
// 中部引导区：和弦卡下方 → 热区上沿之间的空白，专门放乐器专属节奏引导
let GUIDE = { cx: 0, top: 0, bottom: 0, h: 0, lineY: 0, span: 0 };
let selectedKey = null, switching = false;
let lastBeatMark = -1;
let loopRunning = false;             // 渲染循环只启动一次，且不受音频初始化影响
const stageDots = initStageDots();
const leaves = initLeaves();        // 气韵类：常驻飘落的竹叶
const clouds = initClouds();        // 气韵类：缓慢横移的流云

// ---------------- 工具 ----------------
function myClientId() {
  const KEY = 'airband.client';
  let id = localStorage.getItem(KEY);
  if (!id) { id = 'p' + Math.random().toString(36).slice(2, 10); localStorage.setItem(KEY, id); }
  return id;
}
function roomFromUrl() {
  const p = new URLSearchParams(location.search);
  return (p.get('room') || 'main').trim() || 'main';
}
function hash(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function easeOut(p) { return p * (2 - p); }
function makePositions(n) {
  const arr = [];
  for (let i = 0; i < n; i++) arr.push({ x: 0.14 + hash(i * 2) * 0.72, y: 0.24 + hash(i * 2 + 1) * 0.52 });
  return arr;
}
function initStageDots() {
  const arr = [];
  for (let i = 0; i < 70; i++) arr.push({ x: hash(i * 3 + 1), y: hash(i * 3 + 2), r: 0.5 + hash(i * 3 + 3) * 0.9 });
  return arr;
}
// 竹叶 / 流云：确定性生成，随歌曲时间轴循环，不用随机闪烁
function initLeaves() {
  const arr = [];
  for (let i = 0; i < 24; i++) arr.push({
    x: 0.08 + hash(i * 7 + 1) * 0.84,
    phase: hash(i * 7 + 2),
    speed: 0.10 + hash(i * 7 + 3) * 0.16,
    sway: 12 + hash(i * 7 + 4) * 22,
    size: 5.5 + hash(i * 7 + 5) * 4,
    tilt: (hash(i * 7 + 6) - 0.5) * 1.5,
  });
  return arr;
}
function initClouds() {
  const arr = [];
  for (let i = 0; i < 6; i++) arr.push({
    y: 0.10 + i * 0.13, phase: hash(i * 5 + 1), speed: 0.02 + hash(i * 5 + 2) * 0.025,
    w: 0.5 + hash(i * 5 + 3) * 0.36, amp: 7 + hash(i * 5 + 4) * 8,
  });
  return arr;
}
function buildStars(notes) {
  const stars = [];
  let cur = null;
  for (const n of notes) {
    if (!cur || n.beat - cur.beat >= STAR_GAP) { cur = { beat: n.beat, notes: [n] }; stars.push(cur); }
    else cur.notes.push(n);
  }
  return stars;
}
function loadSong(id) {
  song = getSong(id);
  clock.setBpm(song.bpm);
  flat = song.flattenHook();
  STARS = buildStars(flat);
  N = STARS.length;
  LOOP_BEATS = song.totalBeats();
  beatSec = 60 / song.bpm;
  STAR_POS = makePositions(N);
}
function absBeat(k) { return Math.floor(k / N) * LOOP_BEATS + STARS[k % N].beat; }
function advanceCursor(nowBeat) { while (absBeat(cursor) + HIT_LATE < nowBeat) cursor++; }
function initCursor(nowBeat) { const b = Math.max(0, nowBeat); cursor = Math.floor(b / LOOP_BEATS) * N; advanceCursor(b); }

function playerName(clientId) {
  const p = players.find((x) => x.clientId === clientId);
  return p && p.name ? p.name : nameFor(clientId);
}

// ---------------- 大厅渲染（无 Emoji、有房间感） ----------------
function renderSongs() {
  songList.innerHTML = '';
  for (const s of SONG_LIST) {
    const a = songArt(s.id);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'song-card' + (s.id === currentSongId ? ' current' : '');
    card.innerHTML = `
      <span class="song-art"><img src="${a.art}" alt=""></span>
      <span class="song-body">
        <span class="song-tag">${a.tag}</span>
        <span class="song-name">${a.name}</span>
        <span class="song-sub">${a.subtitle} · ${a.desc}</span>
        <span class="song-meta">${a.meta}</span>
      </span>
      <span class="song-arrow">→</span>`;
    card.addEventListener('click', () => pickSong(s.id));
    songList.appendChild(card);
  }
}

function renderInstruments() {
  instList.innerHTML = '';
  for (const key of song.instruments) {
    const a = instrumentOf(key);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'inst-card' + (a.img ? ' has-img' : '') + (key === selectedKey ? ' selected' : '');
    card.dataset.key = key;
    card.style.setProperty('--c', a.color);
    const pic = a.img ? `<img src="${a.img}" alt="">` : `<span class="inst-glyph">${a.svg}</span>`;
    card.innerHTML = `
      <span class="inst-pic">${pic}</span>
      <span class="inst-name">${a.name}</span>
      <span class="inst-role">${a.role}</span>
      <span class="inst-state">空位</span>
      <span class="check"></span>`;
    card.addEventListener('click', () => selectInstrument(key));
    instList.appendChild(card);
  }
  updateSeats();
}

function updateSeats() {
  let taken = 0;
  for (const el of instList.children) {
    const key = el.dataset.key;
    const holder = players.find((p) => p.instrument === key && p.clientId !== net.clientId);
    const st = el.querySelector('.inst-state');
    el.classList.toggle('taken', !!holder);
    if (holder) { st.textContent = `${playerName(holder.clientId)} 已占用`; taken++; }
    else st.textContent = '空位';
  }
  seatCount.textContent = `${taken} / ${song.instruments.length} 席`;
}

function selectInstrument(key) {
  selectedKey = key;
  for (const el of instList.children) el.classList.toggle('selected', el.dataset.key === key);
  joinBtn.disabled = false;
  switchBtn.disabled = false;
  const a = instrumentOf(key);
  seatNote.textContent = `已选「${a.name}」 · ${a.role}`;
}

function updateHud() {
  const n = players.length;
  hudPlayers.textContent = `${n} 位乐手`;
  songOnline.textContent = `${n} 位就位`;
  songStripCount.textContent = n ? `${n} 位乐手已在房间` : '还没有人进房';
  hudDots.innerHTML = '';
  for (let i = 0; i < 5; i++) {
    const d = document.createElement('i');
    if (i < n) d.className = 'on';
    hudDots.appendChild(d);
  }
}

function applyHudInstrument() {
  const a = instrumentOf(myInstrument);
  hudGlyph.innerHTML = a.svg;
  hudInstName.textContent = a.name;
  hudInstrument.style.setProperty('--c', a.color);
  applyVisual();
}

// 切换乐器时，整套演奏视觉语言跟着换：引导层、粒子形态、热区文案、专属提示条
function applyVisual() {
  myVisual = visualOf(myInstrument);
  const a = instrumentOf(myInstrument);
  gameView.dataset.visual = myVisual.type;
  playZone.dataset.visual = myVisual.type;
  cueGlyph.innerHTML = a.svg;
  cueGlyph.style.color = a.color;
  cueInst.textContent = a.name;
  cueLine.textContent = myVisual.cue;
  cueKind.textContent = myVisual.label;
  playTitle.textContent = myVisual.zoneTitle;
  playSub.textContent = myVisual.zoneSub;
  stringVibe = 0;
}

function applyNowSong(id) {
  const a = songArt(id);
  nowSongArt.src = a.art;
  nowSongName.textContent = a.name;
  nowSongMeta.textContent = a.meta;
}

// ---------------- 页面流转 ----------------
function pickSong(id) {
  loadSong(id);
  currentSongId = id;
  userPickedSong = true;
  applyNowSong(id);
  hudSong.textContent = song.name;
  pickRoom.textContent = net.room;
  selectedKey = null;
  joinBtn.disabled = true;
  switchBtn.disabled = true;
  seatNote.textContent = '亮着的席位已经有人，空位随时可以加入';
  renderInstruments();
  songView.classList.add('hidden');
  pickView.classList.remove('hidden');
  net.setSong(id); // 全屋同步切歌（静态演示下走本地广播）
}

function showSongPick() {
  songView.classList.remove('hidden');
  pickView.classList.add('hidden');
  renderSongs();
}

function showPick(isSwitching) {
  switching = isSwitching;
  songBack.classList.toggle('hidden', isSwitching);
  pickBack.classList.toggle('hidden', !isSwitching);
  joinBtn.classList.toggle('hidden', isSwitching);
  switchBtn.classList.toggle('hidden', !isSwitching);
  pickCancel.classList.toggle('hidden', !isSwitching);
  if (isSwitching) {
    selectedKey = myInstrument;
    joinBtn.disabled = true;
    switchBtn.disabled = false;
    renderInstruments();
  }
  pickView.classList.remove('hidden');
}
function hidePick() { pickView.classList.add('hidden'); }

async function startGame(key) {
  if (!key || myInstrument) return;
  myInstrument = key;
  myColor = instrumentOf(key).color;
  applyHudInstrument();
  hidePick();
  gameView.classList.remove('hidden');
  resize();

  // 渲染循环必须先跑起来，绝不能等音频初始化：
  // 浏览器音频策略 / 无后端时 audio.ensureStarted() 可能挂起，
  // 若把 rAF 放在 await 之后，画面会永远停在第一帧（只剩静态底色）。
  initCursor(clock.songBeat());
  ended = false;
  lastBeatMark = -1;
  activeStar = null;
  updateHud();
  updateSeats();
  draw(performance.now(), clock.songBeat());   // 首帧直绘
  if (!loopRunning) { loopRunning = true; requestAnimationFrame(loop); }

  audio.setSong(song.id);
  try { await audio.init(); } catch (_) { /* 音频不可用时视觉照常 */ }

  try {
    const data = await net.join({ room: roomFromUrl(), name: '', client: myClientId(), instrument: key });
    clock.sync(data.serverTime, data.songStart);
    net.connect({ hello: onHello, state: onState, note: onNote, restart: onRestart, song: onSong });
    players = data.players || [];
  } catch (err) {
    // 无后端 / 网络异常：降级为本地单机演示，视觉与节奏照常
    clock.sync(Date.now(), Date.now());
    try { net.connect({ hello: onHello, state: onState, note: onNote, restart: onRestart, song: onSong }); } catch (_) {}
    showToast('已切到本地演示，演奏照常可用');
  }

  try { audio._anchor(); await audio.ensureStarted(); } catch (_) { /* 忽略 */ }
  initCursor(clock.songBeat());
  updateHud();
  updateSeats();
}

async function switchInstrument(key) {
  if (key === myInstrument) { hidePick(); return; }
  const old = myInstrument;
  myInstrument = key;
  myColor = instrumentOf(key).color;
  applyHudInstrument();
  hidePick();
  try {
    await net.setInstrument(key);
    showToast(`已切换为 ${instrumentOf(key).name}`);
  } catch (e) {
    myInstrument = old;
    myColor = instrumentOf(old).color;
    applyHudInstrument();
    showToast('切换失败，已保留原乐器');
  }
}

function applySong(id, data) {
  loadSong(id);
  currentSongId = id;
  applyNowSong(id);
  hudSong.textContent = song.name;
  endSub.textContent = `大家一起合奏完了一整首《${song.name}》`;
  audio.setSong(id);
  if (data && data.songStart != null) clock.sync(data.serverTime || Date.now(), data.songStart);
  audio.restart();
  ended = false;
  endView.classList.add('hidden');
  initCursor(0);
  activeStar = null;
  renderInstruments();
  updateHud();
}

function onHello(data) {
  if (data.songStart != null) clock.sync(data.serverTime || Date.now(), data.songStart);
  audio._anchor();
  if (data.players) { players = data.players; updateHud(); updateSeats(); }
  if (data.song && data.song !== currentSongId && !userPickedSong) {
    loadSong(data.song);
    currentSongId = data.song;
    applyNowSong(data.song);
    hudSong.textContent = song.name;
    audio.setSong(data.song);
    renderInstruments();
  }
}
function onState(data) {
  if (data.players) { players = data.players; updateHud(); updateSeats(); }
}
function onNote(data) {
  if (data.clientId === net.clientId) return; // 自己的音符本地已播
  const holder = players.find((x) => x.clientId === data.clientId);
  const c = data.color || (holder ? instrumentOf(holder.instrument).color : PALETTE.vermilionLight);
  const a = hash(Math.abs(data.beat || 0) * 7.3) * TAU;
  ripples.push({ a, d: 0.4 + hash(Math.abs(data.beat || 0) * 3.1) * 0.7, color: c, name: playerName(data.clientId), born: performance.now() });
  addFeed(playerName(data.clientId), c, data.instrument);
}
function addFeed(name, color, key) {
  const line = document.createElement('div');
  line.className = 'feed-line';
  const a = instrumentOf(key);
  line.innerHTML = `<span class="feed-dot" style="background:${color}"></span><span>${name} · ${a.name}</span><span class="feed-tag">刚刚奏了一个音</span>`;
  syncFeed.prepend(line);
  while (syncFeed.children.length > 3) syncFeed.lastElementChild.remove();
  setTimeout(() => line.remove(), 3000);
}
function onRestart(data) {
  if (data && data.songStart != null) clock.sync(data.serverTime || Date.now(), data.songStart);
  audio.restart();
  ended = false;
  endView.classList.add('hidden');
  initCursor(0);
  activeStar = null;
}
function onSong(data) { applySong(data.song, data); }

function replay() { net.restart(); }
function exitToMenu() {
  ended = false;
  userPickedSong = false;   // 回到大厅后重新允许跟随房间曲目
  endView.classList.add('hidden');
  net.leave();
  myInstrument = null;
  activeStar = null;
  selectedKey = null;
  gameView.classList.add('hidden');
  showSongPick();
}

// ---------------- 主循环 ----------------
function loop(t) {
  requestAnimationFrame(loop);
  if (gameView.classList.contains('hidden') || W === 0) return;
  if (stringVibe > 0.001) stringVibe *= 0.94; else stringVibe = 0;
  if (hitFlash > 0.001) hitFlash *= 0.88; else hitFlash = 0;
  const nowBeat = clock.songBeat();
  if (!ended && clock.synced && nowBeat >= LOOP_BEATS) { ended = true; endView.classList.remove('hidden'); }
  if (!ended) {
    activeStar = computeStar(nowBeat);
    updateChord(nowBeat);
    updateBeat(nowBeat);
    updateProgress(nowBeat);
    playZone.classList.toggle('ready', !!activeStar && activeStar.grow > 0.6);
  }
  draw(t, nowBeat);
}

function computeStar(nowBeat) {
  advanceCursor(nowBeat);
  if (cursor >= N) return null;
  const b = absBeat(cursor);
  const i = cursor % N;
  const st = STARS[i];
  const lead = nowBeat - b;
  const PREVIEW_START = EMERGE_LEAD + PREVIEW_LEAD;
  if (lead < -PREVIEW_START) return null;
  return {
    absBeat: b, idx: i, notes: st.notes,
    midi: song.rootMidi + st.notes[0].rel,
    lead,
    ringK: easeOut(Math.min((lead + PREVIEW_START) / PREVIEW_START, 1)),
    grow: easeOut(Math.min((lead + EMERGE_LEAD) / EMERGE_LEAD, 1)),
  };
}

function updateChord(nowBeat) {
  chordEl.textContent = song.chordAtBeat(nowBeat).name;
  hudSection.textContent = song.sectionAtBeat(nowBeat);
  const b = Math.floor(nowBeat);
  if (b !== lastBeatMark) {
    lastBeatMark = b;
    chordCard.classList.remove('beat');
    void chordCard.offsetWidth;
    chordCard.classList.add('beat');
  }
}
function updateBeat(nowBeat) {
  const b = Math.floor(nowBeat) % 4;
  for (let i = 0; i < beatRow.children.length; i++) beatRow.children[i].classList.toggle('on', i === b);
}
function updateProgress(nowBeat) {
  progressFill.style.width = (Math.min(1, Math.max(0, nowBeat / LOOP_BEATS)) * 100).toFixed(1) + '%';
}

// ---------------- 舞台渲染 ----------------
function draw(t, nowBeat) {
  ctx.clearRect(0, 0, W, H);
  drawStage();
  drawInstrumentGuide(t, nowBeat);   // 四类乐器专属引导层，填掉中间空旷区
  drawMelodyWindow(nowBeat);
  if (activeStar) drawBeatRing(activeStar);
  drawCore(nowBeat);
  drawBursts(t);
  drawParticles(t);
  drawRipples(t);
}

function drawStage() {
  const g = ctx.createRadialGradient(HIT.x, HIT.y, 0, HIT.x, HIT.y, Math.max(W, H) * 0.85);
  g.addColorStop(0, '#2B332B');
  g.addColorStop(0.55, '#222823');
  g.addColorStop(1, '#171C18');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // 静态纸纹点（不是闪烁的星空）
  ctx.fillStyle = 'rgba(244,240,230,0.045)';
  for (const p of stageDots) { ctx.beginPath(); ctx.arc(p.x * W, p.y * H, p.r, 0, TAU); ctx.fill(); }

  // 声波类才铺完整同心轨道；其他乐器让位给自己的引导结构
  const wave = myVisual.type === 'wave';
  const rings = wave ? 4 : 2;
  for (let k = 1; k <= rings; k++) {
    ctx.beginPath();
    ctx.arc(HIT.x, HIT.y, HIT.r * (1 + k * 0.62), 0, TAU);
    ctx.strokeStyle = wave
      ? (k % 2 ? 'rgba(244,240,230,0.055)' : 'rgba(62,92,75,0.20)')
      : 'rgba(244,240,230,0.035)';
    ctx.lineWidth = k === 1 ? 1.2 : 1;
    ctx.stroke();
  }
  // 四拍刻度
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 2;
    const r1 = HIT.r * 2.92, r2 = HIT.r * 3.10;
    ctx.beginPath();
    ctx.moveTo(HIT.x + Math.cos(a) * r1, HIT.y + Math.sin(a) * r1);
    ctx.lineTo(HIT.x + Math.cos(a) * r2, HIT.y + Math.sin(a) * r2);
    ctx.strokeStyle = 'rgba(244,240,230,0.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

// ---------------------------------------------------------------------------
// 乐器专属引导层
//   percussion  鼓 / 电子鼓 → 下落打击块 + 判定线 + 命中地面震动波纹
//   pluck       贝斯 / 琵琶 / 吉他 / 钢琴 → 琴弦驻波 + 沿弦滑过的和弦光波
//   air         古筝 / 笛子 → 飘落竹叶 + 流云，命中时叶片散开
//   wave        主旋律 / 铺底 → 同心声波轨道 + 呼吸弧
// 全部随共享时钟走，不使用随机闪烁，也不是霓虹发光。
// ---------------------------------------------------------------------------
function drawInstrumentGuide(t, nowBeat) {
  switch (myVisual.type) {
    case 'percussion': drawPercussionGuide(nowBeat); break;
    case 'pluck':      drawPluckGuide(t, nowBeat); break;
    case 'air':        drawAirGuide(t, nowBeat); break;
    default:           drawWaveGuide(t, nowBeat); break;
  }
}

// 打击：中部 4 条垂直轨道 + 常驻节拍预告线 + 底部判定线，方块随乐句落到线上
function drawPercussionGuide(nowBeat) {
  const cx = GUIDE.cx, lineY = GUIDE.lineY, topY = GUIDE.top, span = GUIDE.span;
  const bh = Math.max(15, GUIDE.h * 0.11);

  // 1) 常驻节拍预告：未来 4 拍从引导区顶部匀速压到判定线（不依赖 activeStar）
  const nextBeat = Math.ceil(nowBeat - 1e-6);
  for (let k = 0; k < 4; k++) {
    const d = (nextBeat + k) - nowBeat;             // 还剩几拍
    const near = 1 - d / 4;                        // 越接近判定线越亮
    const y = topY + (lineY - topY) * near;
    ctx.beginPath();
    ctx.moveTo(cx - span * (0.12 + near * 0.38), y);
    ctx.lineTo(cx + span * (0.12 + near * 0.38), y);
    ctx.strokeStyle = k === 0
      ? rgba(PALETTE.vermilionLight, 0.32 + near * 0.48)
      : rgba(PALETTE.paper, 0.12 + near * 0.22);
    ctx.lineWidth = k === 0 ? 2.2 : 1.2; ctx.stroke();
  }

  // 2) 4 条垂直轨道（鼓机通道网格）
  for (let i = 0; i < 4; i++) {
    const x = cx - span / 2 + (i / 3) * span;
    ctx.beginPath(); ctx.moveTo(x, topY); ctx.lineTo(x, lineY);
    ctx.strokeStyle = 'rgba(244,240,230,0.17)'; ctx.lineWidth = 1.2; ctx.stroke();
  }

  // 3) 判定线 + 落点带（物理压感，不发光）
  const beatPhase = (nowBeat % 1 + 1) % 1;
  const jitter = Math.sin(beatPhase * TAU) * 1.4;
  ctx.fillStyle = rgba(PALETTE.vermilion, 0.10);
  ctx.fillRect(cx - span / 2, lineY - 5, span, 10);
  ctx.beginPath();
  ctx.moveTo(cx - span / 2, lineY + jitter);
  ctx.lineTo(cx + span / 2, lineY + jitter);
  ctx.strokeStyle = rgba(PALETTE.vermilion, 0.88); ctx.lineWidth = 2.4; ctx.stroke();
  ctx.strokeStyle = 'rgba(244,240,230,0.45)'; ctx.lineWidth = 1.2;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + s * span / 2, lineY - 8); ctx.lineTo(cx + s * span / 2, lineY + 8); ctx.stroke();
  }

  // 4) 下落打击块
  if (activeStar) {
    const s = activeStar;
    const p = Math.min(1, Math.max(0, (s.lead + 2) / 2));   // -2 拍 → 0 拍
    const y = topY + (lineY - topY) * easeOut(p);
    const bw = Math.min(span * 0.42, 128);
    const alpha = 0.62 + 0.38 * p;
    ctx.save();
    ctx.translate(cx, y);
    ctx.fillStyle = rgba(PALETTE.vermilion, 0.30 + 0.35 * p);
    ctx.strokeStyle = rgba(PALETTE.vermilionLight, alpha);
    ctx.lineWidth = 2.2;
    roundRect(-bw / 2, -bh / 2, bw, bh, 5);
    ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-bw / 2 + 6, 0); ctx.lineTo(bw / 2 - 6, 0);
    ctx.strokeStyle = rgba(PALETTE.gold, alpha); ctx.lineWidth = 1.4; ctx.stroke();
    ctx.restore();
  }
  // 5) 命中后的地面震动波纹
  for (const b of bursts) {
    const e = (performance.now() - b.born) / 620;
    if (e >= 1 || e < 0) continue;
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      ctx.ellipse(cx, lineY, span * (0.18 + e * 0.5 + k * 0.1), 6 + e * 14, 0, 0, TAU);
      ctx.strokeStyle = rgba(b.color, (1 - e) * (0.78 - k * 0.2));
      ctx.lineWidth = 3 * (1 - e) + 0.5; ctx.stroke();
    }
  }
}

// 弹拨：屏幕中部一排琴弦，命中后整片弦做衰减驻波；一道和弦光波沿弦滑过
function drawPluckGuide(t, nowBeat) {
  const cx = GUIDE.cx, span = GUIDE.span, topY = GUIDE.top, h = GUIDE.h;
  const x0 = cx - span / 2;
  const COLS = 6;
  const gap = h / (COLS + 0.4);
  const baseY = topY + gap * 0.7;
  const segs = 26;

  for (let row = 0; row < COLS; row++) {
    const y = baseY + row * gap;
    ctx.beginPath();
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const env = Math.sin(u * Math.PI);                       // 两端固定
      const vib = Math.sin(u * Math.PI * 3 + t / 90 + row) * stringVibe * 11;
      const px = x0 + u * span, py = y + env * vib;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    const hot = 0.36 + stringVibe * 0.5;
    ctx.strokeStyle = rgba(PALETTE.vermilionLight, hot * (1 - row * 0.05));
    ctx.lineWidth = 1.5 + stringVibe * 1.8; ctx.stroke();
    // 弦枕
    ctx.fillStyle = 'rgba(244,240,230,0.46)';
    ctx.fillRect(x0 - 4, y - 2, 4, 4); ctx.fillRect(x0 + span, y - 2, 4, 4);
  }
  // 和弦光波：随 4 拍循环，从最上弦滑到最下弦
  const cyc = ((nowBeat / 4) % 1 + 1) % 1;
  const gy = baseY + cyc * (COLS - 1) * gap;
  const gx = x0 + ((nowBeat * 0.5) % 1) * span;
  const g = ctx.createLinearGradient(gx - 44, 0, gx + 44, 0);
  g.addColorStop(0, rgba(PALETTE.gold, 0));
  g.addColorStop(0.5, rgba(PALETTE.gold, 0.48));
  g.addColorStop(1, rgba(PALETTE.gold, 0));
  ctx.fillStyle = g; ctx.fillRect(gx - 44, topY, 88, h);
  ctx.beginPath(); ctx.arc(gx, gy, 4.6, 0, TAU);
  ctx.fillStyle = rgba(PALETTE.vermilionLight, 0.95); ctx.fill();
  // 常驻音点：每条弦上按拍依次亮起，让静止画面也有律动
  const beatPhase = (nowBeat % 1 + 1) % 1;
  const lane = Math.floor(nowBeat) % COLS;
  for (let row = 0; row < COLS; row++) {
    const active = row === lane;
    const a = active ? 0.55 + 0.45 * (1 - beatPhase) : 0.24;
    ctx.beginPath();
    ctx.arc(x0 + span * (0.5 + 0.32 * Math.sin(nowBeat * 0.7 + row)), baseY + row * gap,
      active ? 3.8 : 2.2, 0, TAU);
    ctx.fillStyle = active ? rgba(PALETTE.gold, a) : rgba(PALETTE.paper, a);
    ctx.fill();
  }
  // 命中余振时，中部叠一层沿弦扩散的光波
  if (stringVibe > 0.02) {
    ctx.beginPath();
    ctx.arc(cx, baseY + gap * 2.5, span * (0.12 + (1 - stringVibe) * 0.4), 0, TAU);
    ctx.strokeStyle = rgba(myColor, stringVibe * 0.68); ctx.lineWidth = 2.2; ctx.stroke();
  }
}

// 气韵：竹叶从上飘落、流云缓慢横移；命中时叶片被吹散
function drawAirGuide(t, nowBeat) {
  const topY = GUIDE.top, h = GUIDE.h, cx = GUIDE.cx;
  // 流云：几条柔和的横向曲线，在中部引导区缓慢移动
  for (const c of clouds) {
    const px = ((c.phase + t / 1000 * c.speed) % 1.2 - 0.1) * W;
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const u = i / 20;
      const x = px + (u - 0.5) * c.w * W;
      const y = topY + c.y * h + Math.sin(u * Math.PI * 2 + c.phase * 6) * c.amp * 0.5;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(108,146,120,0.46)'; ctx.lineWidth = 9; ctx.stroke();
    ctx.strokeStyle = 'rgba(244,240,230,0.18)'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  // 竹叶：在中部引导区循环飘落，横向轻摆
  const travel = (t / 1000);
  for (const lf of leaves) {
    const p = (lf.phase + travel * lf.speed) % 1;
    const y = topY - 12 + p * (h + 24);
    const x = lf.x * W + Math.sin(travel * 0.8 + lf.phase * 9) * lf.sway;
    const a = Math.sin(p * Math.PI) * 0.95;
    if (a <= 0.01) continue;
    drawLeaf(x, y, lf.size + 3, lf.tilt + Math.sin(travel + lf.phase * 5) * 0.4,
      rgba('#82A88E', a), rgba(PALETTE.vermilionLight, a * 0.82));
  }
  // 引导区底部一条"落点线"，竹叶落到此处即拍点；随拍呼吸的落点晕
  const beatPhase = (nowBeat % 1 + 1) % 1;
  ctx.beginPath();
  ctx.moveTo(cx - GUIDE.span * 0.30, GUIDE.lineY);
  ctx.lineTo(cx + GUIDE.span * 0.30, GUIDE.lineY);
  ctx.strokeStyle = rgba(PALETTE.vermilion, 0.55 + 0.35 * (1 - beatPhase));
  ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, GUIDE.lineY, GUIDE.span * (0.10 + beatPhase * 0.16), 5 + beatPhase * 7, 0, 0, TAU);
  ctx.strokeStyle = rgba(PALETTE.gold, (1 - beatPhase) * 0.42); ctx.lineWidth = 1.6; ctx.stroke();
  // 命中瞬间：从热区核心向外散开的叶片
  for (const b of bursts) {
    const e = (performance.now() - b.born) / 620;
    if (e >= 1 || e < 0) continue;
    for (let k = 0; k < 7; k++) {
      const ang = hash(k * 3 + 1) * TAU;
      const d = HIT.r * (0.4 + e * 2.4);
      drawLeaf(HIT.x + Math.cos(ang) * d, HIT.y + Math.sin(ang) * d, 8, ang + e * 2,
        rgba(b.color, (1 - e) * 0.85), rgba(PALETTE.gold, (1 - e) * 0.55));
    }
  }
}

// 声波：中部一组横向声波纹，随拍从中心向两侧扩散，像一条可视的旋律带
function drawWaveGuide(t, nowBeat) {
  const cx = GUIDE.cx, span = GUIDE.span, topY = GUIDE.top, h = GUIDE.h;
  const midY = topY + h * 0.5;
  const phase = (nowBeat % 1 + 1) % 1;
  // 5 条旋律轨，波形随歌曲拍点起伏
  for (let row = 0; row < 5; row++) {
    const y = topY + h * (0.12 + row * 0.19);
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      const x = cx - span / 2 + u * span;
      const env = Math.sin(u * Math.PI);
      const wave = Math.sin(u * Math.PI * 6 - nowBeat * TAU * 0.5 + row * 0.7) * env * (5 + row);
      if (i === 0) ctx.moveTo(x, y + wave); else ctx.lineTo(x, y + wave);
    }
    ctx.strokeStyle = rgba(row === 2 ? PALETTE.vermilionLight : PALETTE.paper,
      row === 2 ? 0.48 : 0.24);
    ctx.lineWidth = row === 2 ? 2 : 1.4; ctx.stroke();
  }
  // 常驻拍点沿中央旋律带滑动，让静止画面也有推进感
  const gx = cx - span / 2 + (((nowBeat / 4) % 1 + 1) % 1) * span;
  ctx.beginPath(); ctx.arc(gx, midY, 4.8, 0, TAU);
  ctx.fillStyle = rgba(PALETTE.gold, 0.92); ctx.fill();
  // 随拍从中心扩出的两道弧，预告这一拍
  for (let k = 0; k < 2; k++) {
    const p = (phase + k * 0.5) % 1;
    const r = span * (0.12 + p * 0.42);
    ctx.beginPath();
    ctx.ellipse(cx, midY, r, r * 0.62, 0, -Math.PI, 0);
    ctx.strokeStyle = rgba(PALETTE.vermilionLight, (1 - p) * 0.55);
    ctx.lineWidth = 2; ctx.stroke();
  }
}

// 竹叶矢量：两笔弧线夹一片叶，末端带一点朱砂
function drawLeaf(x, y, size, rot, fill, vein) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(-size, 0);
  ctx.quadraticCurveTo(0, -size * 0.62, size, 0);
  ctx.quadraticCurveTo(0, size * 0.62, -size, 0);
  ctx.fillStyle = fill; ctx.fill();
  ctx.beginPath(); ctx.moveTo(-size * 0.8, 0); ctx.lineTo(size * 0.8, 0);
  ctx.strokeStyle = vein; ctx.lineWidth = 0.8; ctx.stroke();
  ctx.restore();
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 旋律窗口：热区上方一条弧线，预告接下来的音（最近的变亮变朱砂）
function drawMelodyWindow(nowBeat) {
  if (!flat.length) return;
  const inLoop = ((nowBeat % LOOP_BEATS) + LOOP_BEATS) % LOOP_BEATS;
  const WINDOW = 14;
  let start = flat.findIndex((n) => n.beat >= inLoop);
  if (start < 0) start = 0;
  const cy = HIT.y - HIT.r * 3.55;
  const span = Math.min(W * 0.74, 300);
  for (let k = 0; k < WINDOW; k++) {
    const n = flat[(start + k) % flat.length];
    let d = n.beat - inLoop;
    if (d < 0) d += LOOP_BEATS;
    const x = HIT.x - span / 2 + (k / (WINDOW - 1)) * span;
    const y = cy - Math.sin((k / (WINDOW - 1)) * Math.PI) * 10;
    let r = 2.1, a = 0.16;
    if (d < 2) { const kk = 1 - d / 2; r = 2.1 + 3.6 * kk; a = 0.16 + 0.72 * kk; }
    ctx.globalAlpha = a;
    ctx.fillStyle = d < 1 ? PALETTE.vermilionLight : '#F4F0E6';
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawBeatRing(s) {
  const R = HIT.r, cx = HIT.x, cy = HIT.y;
  if (s.grow < 1) {
    const ringR = R * (2.55 - 1.55 * s.ringK);
    ctx.beginPath(); ctx.arc(cx, cy, ringR, 0, TAU);
    ctx.strokeStyle = rgba(PALETTE.vermilion, 0.18 + 0.62 * s.ringK);
    ctx.lineWidth = 2 + 2.6 * (1 - s.ringK);
    ctx.stroke();
  }
  const rr = R * (0.16 + 0.30 * Math.max(s.grow, 0));
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, rr * 3.2);
  glow.addColorStop(0, rgba(PALETTE.vermilionLight, 0.55 * s.grow));
  glow.addColorStop(1, rgba(PALETTE.vermilion, 0));
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, rr * 3.2, 0, TAU); ctx.fill();

  if (s.lead > -0.12 && s.lead < 0.35) {
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.02, 0, TAU);
    ctx.strokeStyle = rgba(PALETTE.vermilionLight, 0.85);
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawCore(nowBeat) {
  const phase = (nowBeat % 1 + 1) % 1;
  const pulse = 1 + 0.10 * Math.pow(1 - phase, 2) + hitFlash * 0.42;
  const R = HIT.r * 0.42 * pulse;
  // 命中时一层暖白晕（物理闪光，不是霓虹辉光）
  if (hitFlash > 0.01) {
    const g = ctx.createRadialGradient(HIT.x, HIT.y, 0, HIT.x, HIT.y, R * 4.2);
    g.addColorStop(0, rgba(PALETTE.paperLight, 0.55 * hitFlash));
    g.addColorStop(1, rgba(PALETTE.paperLight, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(HIT.x, HIT.y, R * 4.2, 0, TAU); ctx.fill();
  }
  ctx.beginPath(); ctx.arc(HIT.x, HIT.y, R * 2.2, 0, TAU);
  ctx.fillStyle = rgba(PALETTE.vermilion, 0.10 + hitFlash * 0.18); ctx.fill();
  ctx.beginPath(); ctx.arc(HIT.x, HIT.y, R, 0, TAU);
  ctx.fillStyle = '#F4F0E6'; ctx.fill();
  ctx.beginPath(); ctx.arc(HIT.x, HIT.y, R * 0.42, 0, TAU);
  ctx.fillStyle = PALETTE.vermilion; ctx.fill();
  ctx.beginPath(); ctx.arc(HIT.x, HIT.y, R * 1.5, 0, TAU);
  ctx.strokeStyle = 'rgba(244,240,230,0.28)'; ctx.lineWidth = 1; ctx.stroke();
}

function drawBursts(t) {
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i], e = (t - b.born) / 620;
    if (e >= 1) { bursts.splice(i, 1); continue; }
    ctx.globalAlpha = (1 - e) * 0.9;
    ctx.beginPath(); ctx.arc(HIT.x, HIT.y, HIT.r * (0.5 + e * 2.4), 0, TAU);
    ctx.strokeStyle = b.color; ctx.lineWidth = 4 * (1 - e) + 0.6; ctx.stroke();
    const g = ctx.createRadialGradient(HIT.x, HIT.y, 0, HIT.x, HIT.y, HIT.r * 1.1);
    g.addColorStop(0, rgba(b.color, 0.55 * (1 - e)));
    g.addColorStop(1, rgba(b.color, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(HIT.x, HIT.y, HIT.r * 1.1, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawParticles(t) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i], e = (t - p.born) / 720;
    if (e >= 1) { particles.splice(i, 1); continue; }
    const x = HIT.x + Math.cos(p.a) * p.speed * HIT.r * e * 1.5;
    const y = HIT.y + Math.sin(p.a) * p.speed * HIT.r * e * 1.5 + HIT.r * 0.5 * e * e;
    const sz = Math.max(0.4, p.r * (1 - e * 0.5));
    ctx.globalAlpha = (1 - e) * 0.9;
    if (p.shape === 'leaf') {
      drawLeaf(x, y, sz * 1.8, p.a + e * 3, p.color, rgba(PALETTE.gold, 0.5));
    } else if (p.shape === 'shard') {
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.a + e * 4);
      ctx.fillStyle = p.color; ctx.fillRect(-sz, -sz * 0.55, sz * 2, sz * 1.1);
      ctx.restore();
    } else if (p.shape === 'spark') {
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.a);
      ctx.strokeStyle = p.color; ctx.lineWidth = Math.max(0.8, sz * 0.7);
      ctx.beginPath(); ctx.moveTo(-sz * 2.4, 0); ctx.lineTo(sz * 2.4, 0); ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(x, y, sz, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

function drawRipples(t) {
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i], e = (t - r.born) / 760;
    if (e >= 1) { ripples.splice(i, 1); continue; }
    const x = HIT.x + Math.cos(r.a) * HIT.r * (1.1 + r.d * 1.2);
    const y = HIT.y + Math.sin(r.a) * HIT.r * (1.1 + r.d * 1.2);
    const rr = HIT.r * (0.12 + 0.42 * easeOut(e));
    ctx.globalAlpha = (1 - e) * 0.85;
    ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU);
    ctx.strokeStyle = r.color; ctx.lineWidth = 2.4 * (1 - e) + 0.5; ctx.stroke();
    if (r.name) {
      ctx.globalAlpha = (1 - e) * 0.82;
      ctx.fillStyle = '#F4F0E6';
      ctx.font = '10px -apple-system, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(r.name, x, y - rr - 7);
    }
    ctx.globalAlpha = 1;
  }
}

// ---------------- 命中（唯一入口：下半屏大热区） ----------------
function hitStar(s) {
  cursor++;
  const now = performance.now();
  bursts.push({ color: myColor, born: now });
  // 命中形态随声部变化：打击=碎块，弹拨=拨弦火花，气韵=竹叶，声波=圆点
  const shape = myVisual.particle;
  const count = shape === 'leaf' ? 13 : 18;
  for (let i = 0; i < count; i++) {
    particles.push({
      a: Math.random() * TAU,
      speed: 0.7 + Math.random() * 1.5,
      r: 1.5 + Math.random() * 2.6,
      color: i % 3 === 0 ? PALETTE.gold : myColor,
      shape,
      born: now,
    });
  }
  hitFlash = 1;                              // 核心闪光，与声音同一帧
  if (myVisual.type === 'pluck') stringVibe = 1;   // 拨弦余振
  playZone.classList.remove('hit');
  void playZone.offsetWidth;
  playZone.classList.add('hit');

  const off = s.absBeat - s.notes[0].beat;
  const last = s.notes[s.notes.length - 1];
  const durSec = Math.max(0.9, ((last.beat + last.dur) - s.notes[0].beat) * beatSec);
  audio.playPhrase(myInstrument, {
    beat: s.absBeat,
    notes: s.notes.map((n) => ({ rel: n.rel, dur: n.dur, beat: n.beat + off })),
  }, durSec);
  net.sendNote({ instrument: myInstrument, midi: s.midi, durSec, beat: s.absBeat, color: myColor });
}

function tryHit() {
  const s = activeStar;
  if (!s || ended) return false;
  if (s.lead < -HIT_EARLY || s.lead > HIT_AFTER) return false;
  hitStar(s);
  return true;
}

let zoneTimer = null;
function showZoneHint(text) {
  playTitle.textContent = text;
  clearTimeout(zoneTimer);
  // 恢复成当前乐器的专属引导，不能串回别的乐器文案
  zoneTimer = setTimeout(() => { playTitle.textContent = myVisual.zoneTitle; }, 1200);
}

playZone.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (ended || !myInstrument) return;
  if (!tryHit()) showZoneHint(activeStar ? '再等一下，光圈还没落到中心' : '下一拍正在过来');
});

// ---------------- 尺寸 / 提示 / 对表 / 轮询 ----------------
function measureHit() {
  const r = playZone.getBoundingClientRect();
  if (!r.width || !r.height) {
    HIT = { x: W / 2, y: H * 0.72, r: Math.min(W, H) * 0.09 };
    GUIDE = { cx: W / 2, top: H * 0.26, bottom: H * 0.60, h: H * 0.34, lineY: H * 0.60, span: Math.min(W * 0.8, 330) };
    return;
  }
  HIT.x = r.left + r.width / 2;
  HIT.y = r.top + r.height * 0.44;   // 略偏上，给底部文案留空间
  HIT.r = Math.min(r.width, r.height) * 0.20;

  // 引导区从「进度条下方」铺到「热区上沿」，判定线贴着热区顶边：
  // 上方预告、下方命中，纵向形成一条节奏动线，把原来空旷的中部填满。
  const zoneTop = r.top;
  const top = Math.max(H * 0.245, zoneTop - Math.min(H * 0.40, 300));
  const bottom = zoneTop - 14;
  GUIDE.cx = W / 2;
  GUIDE.top = top;
  GUIDE.bottom = Math.max(top + 90, bottom);
  GUIDE.h = GUIDE.bottom - GUIDE.top;
  GUIDE.lineY = GUIDE.bottom;
  GUIDE.span = Math.min(W * 0.82, 340);
}
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = canvas.clientWidth;
  H = canvas.clientHeight;
  canvas.width = W * DPR;
  canvas.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  measureHit();
}
window.addEventListener('resize', resize);

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 3000);
}

// 周期性对表，消除长时间运行后的时钟漂移
setInterval(async () => {
  try {
    const d = await net.sync();
    if (d && d.ok) { clock.sync(d.serverTime, d.songStart); audio._anchor(); }
  } catch (_) { /* 忽略 */ }
}, 30000);

// 大厅轮询：选歌 / 选乐器页也能看到其他乐手的席位与曲目
setInterval(async () => {
  if (document.hidden) return;
  try {
    const r = await net.roster();
    if (r && r.players) { players = r.players; updateHud(); updateSeats(); }
    if (r && r.song && r.song !== currentSongId && !myInstrument && !userPickedSong) {
      loadSong(r.song);
      currentSongId = r.song;
      applyNowSong(r.song);
      renderSongs();
      renderInstruments();
    }
  } catch (_) { /* 忽略 */ }
}, 2600);

// ---------------- 事件绑定 ----------------
hudInstrument.addEventListener('click', () => { if (!ended) showPick(true); });
songBack.addEventListener('click', showSongPick);
pickBack.addEventListener('click', hidePick);
pickCancel.addEventListener('click', hidePick);
joinBtn.addEventListener('click', () => {
  if (!selectedKey) { showToast('先挑一件乐器'); return; }
  startGame(selectedKey);
});
switchBtn.addEventListener('click', () => {
  if (!selectedKey) { showToast('先挑一件乐器'); return; }
  switchInstrument(selectedKey);
});
btnAgain.addEventListener('click', replay);
btnExit.addEventListener('click', exitToMenu);

// ---------------- 启动 ----------------
songRoom.textContent = net.room;
pickRoom.textContent = net.room;
hudSong.textContent = song.name;
applyNowSong(currentSongId);
renderSongs();
joinBtn.disabled = true;
switchBtn.disabled = true;

(async () => {
  await net.init();
  try {
    const r = await net.roster();
    if (r && r.players) { players = r.players; updateHud(); }
    if (r && r.song && r.song !== currentSongId && !userPickedSong) {
      loadSong(r.song);
      currentSongId = r.song;
      applyNowSong(r.song);
      hudSong.textContent = song.name;
      renderSongs();
    }
  } catch (_) { /* 忽略 */ }
})();

// 路演快捷入口：?auto=<乐器key>&song=<0|1|2> 直接进入演奏页（也可用于大屏演示）
(function autoStart() {
  const q = new URLSearchParams(location.search);
  const key = q.get('auto');
  if (!key) return;
  const idx = Math.max(0, Math.min(2, parseInt(q.get('song') || '0', 10) || 0));
  const wait = (fn, cb, n) => {
    n = n || 0;
    let v = null; try { v = fn(); } catch (_) {}
    if (v) { cb(v); return; }
    if (n < 140) setTimeout(() => wait(fn, cb, n + 1), 60);
  };
  wait(() => document.querySelectorAll('#song-list .song-card').length >= 3, () => {
    document.querySelectorAll('#song-list .song-card')[idx].click();
    wait(() => document.querySelector('#pick-view:not(.hidden) #instrument-list .inst-card'), () => {
      const c = document.querySelector('#instrument-list .inst-card[data-key="' + key + '"]')
             || document.querySelector('#instrument-list .inst-card');
      c.click();
      wait(() => document.querySelector('#join-btn:not([disabled])'), () => {
        document.getElementById('join-btn').click();
      });
    });
  });
})();
