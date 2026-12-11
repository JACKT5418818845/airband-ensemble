// ============================================================================
// 音频引擎 —— 按"歌曲声部"合成 + 一条轻声引导旋律（仅大屏）
// ----------------------------------------------------------------------------
// 音色总表 TIMBRES：每个 key 有 name/motif/color + role（本职）。
//   motif 是纯文字的视觉母题（不再用 Emoji 占位）；前端视觉一律走 assets.js。
//   role 决定该声部奏什么：melody 旋律 / groove 节奏 / bass 根音 / harmony 和弦垫。
// 每首歌在 song.js 里声明自己用哪些声部（instruments 数组）。
// 引导旋律：只有大屏播放（guide: true），用干净钢琴轻声循环，让整个房间
//   一听就知道是哪首歌、并把所有人的节拍锚在同一根时间轴上。
// 手机（guide: false）只发自己乐器的声音，不播引导、不播别人；大家开外放合奏。
// ============================================================================

import { getSong } from './song.js';

// 所有歌曲可能用到的"音色"（timbre）总表。每首歌在 song.js 里声明自己用哪些
// （instruments 数组），顺序即选择界面/自动分配的顺序。
export const TIMBRES = {
  // 《小苹果》：电子舞曲配器
  lead:    { name: '主旋律', motif: '声波轨道', color: '#ffd166', role: 'melody' },
  beat:    { name: '电子鼓', motif: '下落打击块', color: '#f472b6', role: 'groove' },
  bass:    { name: '贝斯',   motif: '琴弦震动线', color: '#60a5fa', role: 'bass' },
  pad:     { name: '铺底',   motif: '声波轨道', color: '#34d399', role: 'harmony' },
  // 《在你的身边》：原声/流行配器
  piano:   { name: '钢琴',   motif: '琴弦震动线', color: '#8ab4f8', role: 'melody' },
  strings: { name: '弦乐',   motif: '琴弦震动线', color: '#c3a6ff', role: 'harmony' },
  guitar:  { name: '吉他',   motif: '琴弦震动线', color: '#fbbf24', role: 'harmony' },
  drums:   { name: '鼓',     motif: '下落打击块', color: '#f472b6', role: 'groove' },
  // 《青花瓷》：中国风配器
  pipa:    { name: '琵琶',   motif: '琴弦震动线', color: '#ff8f5a', role: 'melody' },
  erhu:    { name: '二胡',   motif: '琴弦震动线', color: '#ffc46b', role: 'melody' },
  guzheng: { name: '古筝',   motif: '飘落竹叶', color: '#7ee8c0', role: 'harmony' },
  flute:   { name: '笛子',   motif: '流云',       color: '#9fe8ff', role: 'melody' },
};

export class AudioEngine {
  // opts.guide: true 表示这台设备要循环播放"引导旋律"（大屏）；手机传 false。
  constructor(clock, opts = {}) {
    this.clock = clock;   // 提供 songStart / songTimeSec 等
    this.guide = !!opts.guide;
    this.ctx = null;
    this.started = false;

    // 时间轴锚点：audio0(audioCtx 时间) <-> song0(歌曲秒数)
    this.audio0 = 0;
    this.song0 = 0;

    this.buses = {};       // 每乐器一条总线
    this.guideGain = null; // 引导旋律总线（仅 guide 模式）
    this.reverb = null;
    this.noiseBuf = null;
    this.master = null;

    // 当前歌曲 + 引导旋律调度游标
    this.song = getSong('xiaopingguo');
    this.flat = this.song.flattenHook();
    this.guideLoop = 0;
    this.guideIdx = 0;
    this._timer = null;
  }

  // -------------------------------------------------------------------------
  // 初始化（必须在用户手势后调用）
  // -------------------------------------------------------------------------
  async init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC({ latencyHint: 'interactive' });

    // 主总线 -> 压缩器 -> 输出
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.95;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.28;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);

    // 混响（给旋律/铺底送一点空间感）
    this.reverb = this.ctx.createConvolver();
    this.reverb.buffer = this._impulse(2.2, 2.6);
    const revGain = this.ctx.createGain();
    revGain.gain.value = 0.35;
    this.reverb.connect(revGain);
    revGain.connect(this.master);

    // 引导旋律总线（只有大屏建立）
    if (this.guide) {
      this.guideGain = this.ctx.createGain();
      this.guideGain.gain.value = 0.5;
      this.guideGain.connect(this.master);
    }

    // 每件乐器的玩家总线
    for (const key of Object.keys(TIMBRES)) {
      const g = this.ctx.createGain();
      g.gain.value = 1;
      g.connect(this.master);
      this.buses[key] = g;
    }

    this.noiseBuf = this._noiseBuffer();
    this._anchor();
  }

  async ensureStarted() {
    if (!this.ctx) await this.init();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    if (!this.started) {
      this.started = true;
      // 只有引导模式才需要后台调度循环（手机只在按键时发声）
      if (this.guide) {
        this._resetGuide();
        this._timer = setInterval(() => this._tick(), 25);
      }
    }
  }

  // 曲终重开：重新锚定 + 重置引导游标，重新启动调度循环
  restart() {
    if (!this.ctx) return;
    this._anchor();
    if (this.guide) {
      this._resetGuide();
      if (!this._timer) this._timer = setInterval(() => this._tick(), 25);
    }
  }

  // 切换歌曲：换数据 + 重新锚定 + 重置引导
  setSong(id) {
    this.song = getSong(id);
    this.flat = this.song.flattenHook();
    this._anchor();
    if (this.guide) {
      this._resetGuide();
      if (!this._timer) this._timer = setInterval(() => this._tick(), 25);
    }
  }

  // 重新锚定（时钟校正后调用）
  _anchor() {
    if (!this.ctx) return;
    this.audio0 = this.ctx.currentTime;
    this.song0 = this.clock.songTimeSec();
  }

  // 歌曲秒数 <-> audioCtx 时间
  _songToAudio(sec) { return this.audio0 + (sec - this.song0); }
  _beatToSec(beat) { return beat * (60 / this.song.bpm); }
  _beatToAudio(beat) { return this._songToAudio(this._beatToSec(beat)); }
  _freq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  // 引导旋律：把游标定位到"当前这一遍循环"，避免晚加入一次性补发海量音符
  _resetGuide() {
    const beat = this.clock.songBeat();
    const loop = Math.floor(beat / this.song.totalBeats());
    const inLoop = beat - loop * this.song.totalBeats();
    let idx = this.flat.findIndex((n) => n.beat >= inLoop - 0.05);
    if (idx < 0) { idx = 0; this.guideLoop = loop + 1; }
    else this.guideLoop = loop;
    this.guideIdx = idx;
  }

  // 主调度循环（每 25ms 调度未来 ~0.5s 的引导音符）
  _tick() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const lookahead = 0.5;
    const loopBeats = this.song.totalBeats();

    // 兜底：游标落后太多（暂停/时钟跳变）直接跳到当前，避免海量过期音符
    const curLoop = Math.floor(this.clock.songBeat() / loopBeats);
    if (this.guideLoop < curLoop - 1) {
      this.guideLoop = curLoop;
      this.guideIdx = 0;
    }

    while (this.guideIdx < this.flat.length) {
      const n = this.flat[this.guideIdx];
      const beat = this.guideLoop * loopBeats + n.beat;
      const when = this._beatToAudio(beat);
      if (when > now + lookahead) break;
      this._playGuideNote(n, when);
      this.guideIdx++;
    }
    if (this.guideIdx >= this.flat.length) {
      // 歌曲结束：不再循环（restart() 会重新调度）
      this.guideIdx = this.flat.length;
      if (this._timer) { clearInterval(this._timer); this._timer = null; }
    }
  }

  _playGuideNote(n, when) {
    const midi = this.song.rootMidi + n.rel;
    const dur = Math.max(n.dur, 0.25) * this._beatToSec(1);
    // 引导 = 干净的软钢琴（一听就是小苹果）
    this._piano(when, this._freq(midi), dur, this.guideGain, 0.5);
  }

  // -------------------------------------------------------------------------
  // 玩家触发
  // -------------------------------------------------------------------------

  // 一整颗星 = 一小段乐句：按声部"本职"奏一整段（而不是只一个音）。
  //   star = { beat: 锚点拍, notes: [{ rel, dur, beat }] }（beat 已是全局绝对拍）
  //   role 决定奏什么（旋律/鼓律动/根音/和弦音），音色由 timbre key 决定。
  playPhrase(instrument, star, durSec) {
    if (!this.ctx) return;
    const bus = this.buses[instrument] || this.buses.lead;
    const now = this.ctx.currentTime;
    const role = (TIMBRES[instrument] && TIMBRES[instrument].role) || 'melody';
    const song = this.song;
    if (role === 'melody') {
      // 主旋律/钢琴：奏这段里的每个旋律音（对齐各自拍点）
      for (const n of star.notes) {
        const when = Math.max(this._beatToAudio(n.beat), now + 0.01);
        const d = Math.max(n.dur * this._beatToSec(1), 0.24); // 短促分明，不糊在一起
        const vel = 0.86 + Math.random() * 0.14;              // 轻微力度起伏，避免机械感
        this._melody(when, this._freq(song.rootMidi + n.rel), d, bus, vel, instrument);
      }
    } else if (role === 'groove') {
      // 鼓/打击：奏 2 拍内的完整鼓律动（8 分位置：底鼓/踩镲/拍手/踩镲）
      for (let k = 0; k < 4; k++) {
        const b = star.beat + k * 0.5;
        const when = Math.max(this._beatToAudio(b), now + 0.01);
        this._groove(when, 0.05, bus, 1, b, instrument);
      }
    } else if (role === 'bass') {
      const when = Math.max(this._beatToAudio(star.beat), now + 0.01);
      const c = song.chordAtBeat(star.beat);
      this._bass(when, this._freq(song.rootMidi + c.root), durSec, bus, 1);
    } else {
      // 和声垫（铺底/弦乐/吉他）：奏当前和弦的全部和弦音
      const when = Math.max(this._beatToAudio(star.beat), now + 0.01);
      const c = song.chordAtBeat(star.beat);
      const freqs = song.chordTones(c, -1).map((m) => this._freq(m));
      this._harmony(when, freqs, durSec, bus, 0.55, instrument);
    }
  }

  // 旋律声部音色：piano=钢琴，pipa=琵琶，erhu=二胡，lead=电子拨弦
  _melody(when, freq, dur, dest, vol, key) {
    if (key === 'piano') this._piano(when, freq, dur, dest, vol);
    else if (key === 'pipa') this._pipa(when, freq, dur, dest, vol);
    else if (key === 'erhu') this._erhu(when, freq, dur, dest, vol);
    else if (key === 'flute') this._flute(when, freq, dur, dest, vol);
    else this._lead(when, freq, dur, dest, vol);
  }
  // 节奏声部音色：统一走 _beat 的鼓件分工（beat=电子鼓 / drums=鼓）
  _groove(when, dur, dest, vol, beat, key) {
    this._beat(when, dur, dest, vol, beat);
  }
  // 和声声部音色：strings=弦乐，guitar=吉他，guzheng=古筝，pad=合成垫
  _harmony(when, freqs, dur, dest, vol, key) {
    if (key === 'strings') this._strings(when, freqs, dur, dest, vol);
    else if (key === 'guitar') this._guitar(when, freqs, dur, dest, vol);
    else if (key === 'guzheng') this._guzheng(when, freqs, dur, dest, vol);
    else this._pad(when, freqs, dur, dest, vol);
  }

  // -------------------------------------------------------------------------
  // 音色原语
  // -------------------------------------------------------------------------

  // 主旋律：干净明亮的"拨弦/八音盒"音色（三角波基音 + 八度/十二度泛音，
  //   快速起音、指数衰减——音符分明，一听就是旋律，不糊不炸）
  _lead(when, freq, dur, dest, vol) {
    const t = Math.max(dur, 0.3) + 0.08;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 5200; lp.Q.value = 0.5; // 柔和圆润，去掉刺耳高泛音
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, when + t);

    const parts = [
      { type: 'triangle', mult: 1, gain: 0.60 },
      { type: 'sine',     mult: 2, gain: 0.22 },
      { type: 'sine',     mult: 3, gain: 0.08 },
    ];
    for (const p of parts) {
      const osc = this.ctx.createOscillator();
      osc.type = p.type;
      osc.frequency.value = freq * p.mult;
      const og = this.ctx.createGain(); og.gain.value = p.gain;
      osc.connect(og); og.connect(lp);
      osc.start(when); osc.stop(when + t + 0.05);
    }
    lp.connect(g); g.connect(dest);
    const rg = this.ctx.createGain(); rg.gain.value = 0.14;
    g.connect(rg); rg.connect(this.reverb);
  }

  // 电子鼓：按"小节内 8 分位置"选择鼓件，模拟真实鼓组的强拍/反拍分工
  //   0,2,4,6（整拍）→ 底鼓；2、6 再加拍手（第 2/4 拍反拍）；
  //   1,3,7 → 闭镲；5 → 开镲（反拍变化）
  _beat(when, dur, dest, vol, beat) {
    const inBar = ((beat % 4) + 4) % 4;
    const e = Math.floor(inBar * 2) % 8; // 0..7
    switch (e) {
      case 0: this._kick(when, vol, dest); break;
      case 2: this._kick(when, vol, dest); this._clap(when, vol, dest); break;
      case 4: this._kick(when, vol, dest); break;
      case 6: this._kick(when, vol, dest); this._clap(when, vol, dest); break;
      case 5: this._hat(when, vol, dest, true); break;
      default: this._hat(when, vol, dest, false); break;
    }
  }

  // 底鼓：正弦下坠 160→45Hz + 起音咔哒（鼓槌敲击感）
  _kick(when, vol, dest) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, when);
    osc.frequency.exponentialRampToValueAtTime(45, when + 0.12);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * 1.15, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.3);
    osc.connect(g); g.connect(dest);
    osc.start(when); osc.stop(when + 0.32);

    if (this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 1600;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.5, when);
      ng.gain.exponentialRampToValueAtTime(0.001, when + 0.02);
      src.connect(hp); hp.connect(ng); ng.connect(dest);
      src.start(when); src.stop(when + 0.03);
    }
  }

  // 军鼓：鼓皮音（三角波下坠）+ 噪声带
  _snare(when, vol, dest) {
    const body = this.ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(220, when);
    body.frequency.exponentialRampToValueAtTime(160, when + 0.1);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(vol * 0.5, when);
    bg.gain.exponentialRampToValueAtTime(0.001, when + 0.14);
    body.connect(bg); bg.connect(dest);
    body.start(when); body.stop(when + 0.16);

    if (this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.8;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.9, when);
      ng.gain.exponentialRampToValueAtTime(0.001, when + 0.18);
      src.connect(bp); bp.connect(ng); ng.connect(dest);
      src.start(when); src.stop(when + 0.2);
    }
  }

  // 拍手：3 次短噪声爆点（间隔 8ms），带通 1600，模拟"啪啪啪"层次
  _clap(when, vol, dest) {
    if (!this.noiseBuf) return;
    for (let i = 0; i < 3; i++) {
      const t = when + i * 0.008;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 1.5;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(vol * (i === 2 ? 0.9 : 0.55), t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      src.connect(bp); bp.connect(ng); ng.connect(dest);
      src.start(t); src.stop(t + 0.07);
    }
  }

  // 踩镲：短噪声高通（闭镲 50ms / 开镲 350ms）
  _hat(when, vol, dest, open = false) {
    if (!this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 7500;
    const ng = this.ctx.createGain();
    const dur = open ? 0.35 : 0.05;
    ng.gain.setValueAtTime(vol * 0.5, when);
    ng.gain.exponentialRampToValueAtTime(0.001, when + dur);
    src.connect(hp); hp.connect(ng); ng.connect(dest);
    src.start(when); src.stop(when + dur + 0.01);
  }

  // 嗵鼓：正弦下坠（中等音高，用于加花）
  _tom(when, vol, dest, base = 180) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, when);
    osc.frequency.exponentialRampToValueAtTime(base * 0.7, when + 0.15);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * 0.9, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.3);
    osc.connect(g); g.connect(dest);
    osc.start(when); osc.stop(when + 0.32);
  }

  // 贝斯：低八度正弦（干净低频）+ 三角波（一点泛音），走和弦根音
  _bass(when, freq, dur, dest, vol) {
    const t = Math.max(dur, 0.4) + 0.12;
    const f = freq / 2; // 低一个八度
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 0.8;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.006);
    g.gain.setValueAtTime(vol * 0.85, when + Math.max(t - 0.14, 0.05));
    g.gain.linearRampToValueAtTime(0, when + t);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine'; sub.frequency.value = f;
    const tri = this.ctx.createOscillator();
    tri.type = 'triangle'; tri.frequency.value = f;
    const triG = this.ctx.createGain(); triG.gain.value = 0.4;
    sub.connect(lp); tri.connect(triG); triG.connect(lp);
    lp.connect(g); g.connect(dest);
    sub.start(when); sub.stop(when + t + 0.05);
    tri.start(when); tri.stop(when + t + 0.05);
  }

  // 铺底：和弦长音垫（柔和三角波 + 正弦，无失谐，慢起音、长延音）
  _pad(when, freqs, dur, dest, vol) {
    const t = Math.max(dur, 1.2) + 0.5;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1200; lp.Q.value = 0.5;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.25); // 慢起音
    g.gain.setValueAtTime(vol, when + Math.max(t - 0.6, 0.3));
    g.gain.linearRampToValueAtTime(0, when + t);

    for (const f of freqs) {
      const tri = this.ctx.createOscillator();
      tri.type = 'triangle'; tri.frequency.value = f;
      const triG = this.ctx.createGain(); triG.gain.value = 0.28;
      const sin = this.ctx.createOscillator();
      sin.type = 'sine'; sin.frequency.value = f;
      const sinG = this.ctx.createGain(); sinG.gain.value = 0.28;
      tri.connect(triG); triG.connect(lp);
      sin.connect(sinG); sinG.connect(lp);
      tri.start(when); tri.stop(when + t + 0.05);
      sin.start(when); sin.stop(when + t + 0.05);
    }
    lp.connect(g); g.connect(dest);
    const rg = this.ctx.createGain(); rg.gain.value = 0.35;
    g.connect(rg); rg.connect(this.reverb);
  }

  // 弦乐：柔和持续的弦乐垫（锯齿 + 三角，轻微失谐，慢起音长延音，低通柔和）
  _strings(when, freqs, dur, dest, vol) {
    const t = Math.max(dur, 1.4) + 0.6;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2200; lp.Q.value = 0.4;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.35); // 弦乐慢起音
    g.gain.setValueAtTime(vol * 0.9, when + Math.max(t - 0.8, 0.5));
    g.gain.linearRampToValueAtTime(0, when + t);

    for (const f of freqs) {
      for (const det of [-7, 5]) {
        const saw = this.ctx.createOscillator();
        saw.type = 'sawtooth'; saw.frequency.value = f; saw.detune.value = det;
        const sg = this.ctx.createGain(); sg.gain.value = 0.14;
        saw.connect(sg); sg.connect(lp);
        saw.start(when); saw.stop(when + t + 0.05);
      }
      const tri = this.ctx.createOscillator();
      tri.type = 'triangle'; tri.frequency.value = f;
      const tg = this.ctx.createGain(); tg.gain.value = 0.24;
      tri.connect(tg); tg.connect(lp);
      tri.start(when); tri.stop(when + t + 0.05);
    }
    lp.connect(g); g.connect(dest);
    const rg = this.ctx.createGain(); rg.gain.value = 0.4;
    g.connect(rg); rg.connect(this.reverb);
  }

  // 吉他：扫弦感（短促的和弦音，快速起音、中等衰减，带一点混响）
  _guitar(when, freqs, dur, dest, vol) {
    const t = Math.max(dur, 0.9) + 0.15;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 3200; lp.Q.value = 0.6;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.01); // 拨弦感：快起音
    g.gain.exponentialRampToValueAtTime(0.001, when + t);

    for (const f of freqs) {
      const tri = this.ctx.createOscillator();
      tri.type = 'triangle'; tri.frequency.value = f;
      const tg = this.ctx.createGain(); tg.gain.value = 0.3;
      tri.connect(tg); tg.connect(lp);
      tri.start(when); tri.stop(when + t + 0.05);
    }
    lp.connect(g); g.connect(dest);
    const rg = this.ctx.createGain(); rg.gain.value = 0.18;
    g.connect(rg); rg.connect(this.reverb);
  }

  // 钢琴（引导旋律用）：三角波 + 高八度正弦泛音，快速起音、指数衰减
  _piano(when, freq, dur, dest, vol) {
    const t = Math.max(dur, 0.4);
    const oscs = [
      { type: 'triangle', detune: 0, gain: 0.6, mult: 1 },
      { type: 'triangle', detune: 6, gain: 0.32, mult: 1 },
      { type: 'sine', detune: 0, gain: 0.28, mult: 2 },
    ];
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, when + t);
    g.connect(dest);
    for (const o of oscs) {
      const osc = this.ctx.createOscillator();
      osc.type = o.type;
      osc.frequency.value = freq * o.mult;
      osc.detune.value = o.detune;
      const og = this.ctx.createGain();
      og.gain.value = o.gain;
      osc.connect(og); og.connect(g);
      osc.start(when); osc.stop(when + t + 0.05);
    }
  }

  // 琵琶：明亮木质拨弦（快速起音 + bandpass 共鸣 + 快速衰减）
  _pipa(when, freq, dur, dest, vol) {
    const t = Math.max(dur, 0.3) + 0.08;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = Math.min(freq * 2.6, 3000); bp.Q.value = 1.1;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 6800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, when + t);
    const parts = [
      { type: 'triangle', mult: 1, gain: 0.52 },
      { type: 'sine',     mult: 2, gain: 0.30 },
      { type: 'sine',     mult: 3, gain: 0.14 },
    ];
    for (const p of parts) {
      const osc = this.ctx.createOscillator();
      osc.type = p.type; osc.frequency.value = freq * p.mult;
      const og = this.ctx.createGain(); og.gain.value = p.gain;
      osc.connect(og); og.connect(bp);
      osc.start(when); osc.stop(when + t + 0.05);
    }
    bp.connect(lp); lp.connect(g); g.connect(dest);
    const rg = this.ctx.createGain(); rg.gain.value = 0.12;
    g.connect(rg); rg.connect(this.reverb);
  }

  // 二胡：如泣如诉的弓弦（锯齿+正弦，揉弦 vibrato，慢起音）
  _erhu(when, freq, dur, dest, vol) {
    const t = Math.max(dur, 0.6) + 0.25;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.7;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.06);
    g.gain.setValueAtTime(vol * 0.85, when + Math.max(t - 0.25, 0.1));
    g.gain.linearRampToValueAtTime(0.001, when + t);
    const vib = this.ctx.createOscillator();
    vib.type = 'sine'; vib.frequency.value = 5.2;
    const vg = this.ctx.createGain(); vg.gain.value = freq * 0.012;
    vib.connect(vg);
    const parts = [
      { type: 'sawtooth', mult: 1, gain: 0.30 },
      { type: 'sine',     mult: 1, gain: 0.35 },
      { type: 'sine',     mult: 2, gain: 0.18 },
    ];
    for (const p of parts) {
      const osc = this.ctx.createOscillator();
      osc.type = p.type; osc.frequency.value = freq * p.mult;
      vg.connect(osc.frequency);
      const og = this.ctx.createGain(); og.gain.value = p.gain;
      osc.connect(og); og.connect(lp);
      osc.start(when); osc.stop(when + t + 0.1);
    }
    vib.start(when); vib.stop(when + t + 0.1);
    lp.connect(g); g.connect(dest);
    const rg = this.ctx.createGain(); rg.gain.value = 0.28;
    g.connect(rg); rg.connect(this.reverb);
  }

  // 古筝：拨弦后长共鸣（五声音阶感），三角波 + 八度/十二度泛音，中等衰减
  _guzheng(when, freqs, dur, dest, vol) {
    const t = Math.max(dur, 1.2) + 0.3;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 4200; lp.Q.value = 0.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, when + t);
    for (const f of freqs) {
      for (const p of [
        { type: 'triangle', mult: 1, gain: 0.34 },
        { type: 'sine', mult: 2, gain: 0.16 },
        { type: 'sine', mult: 3, gain: 0.07 },
      ]) {
        const osc = this.ctx.createOscillator();
        osc.type = p.type; osc.frequency.value = f * p.mult;
        const og = this.ctx.createGain(); og.gain.value = p.gain;
        osc.connect(og); og.connect(lp);
        osc.start(when); osc.stop(when + t + 0.05);
      }
    }
    lp.connect(g); g.connect(dest);
    const rg = this.ctx.createGain(); rg.gain.value = 0.3;
    g.connect(rg); rg.connect(this.reverb);
  }

  // 笛：清亮空灵的吹管音色（正弦为主 + 三角波泛音 + 轻微气声/揉弦）
  _flute(when, freq, dur, dest, vol) {
    const t = Math.max(dur, 0.4) + 0.15;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 4600; lp.Q.value = 0.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.03);
    g.gain.setValueAtTime(vol * 0.9, when + Math.max(t * 0.7, 0.1));
    g.gain.linearRampToValueAtTime(0.001, when + t);
    const vib = this.ctx.createOscillator();
    vib.type = 'sine'; vib.frequency.value = 5.5;
    const vg = this.ctx.createGain(); vg.gain.value = freq * 0.006;
    vib.connect(vg);
    for (const p of [
      { type: 'sine',     mult: 1, gain: 0.52 },
      { type: 'triangle', mult: 1, gain: 0.18 },
      { type: 'sine',     mult: 2, gain: 0.10 },
    ]) {
      const osc = this.ctx.createOscillator();
      osc.type = p.type; osc.frequency.value = freq * p.mult;
      vg.connect(osc.frequency);
      const og = this.ctx.createGain(); og.gain.value = p.gain;
      osc.connect(og); og.connect(lp);
      osc.start(when); osc.stop(when + t + 0.1);
    }
    vib.start(when); vib.stop(when + t + 0.1);
    lp.connect(g); g.connect(dest);
    const rg = this.ctx.createGain(); rg.gain.value = 0.22;
    g.connect(rg); rg.connect(this.reverb);
  }

  // -------------------------------------------------------------------------
  // 工具：白噪声缓冲 / 混响脉冲
  // -------------------------------------------------------------------------
  _noiseBuffer() {
    const len = Math.floor(this.ctx.sampleRate * 1.2);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  _impulse(duration, decay) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * duration);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  }
}
