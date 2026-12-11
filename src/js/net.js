// ============================================================================
// 网络层 —— 真实后端 SSE  +  无后端「本地演示」自动降级
// ----------------------------------------------------------------------------
// 线上（部署回原 Node 服务）：
//   GET  api/join           加入房间
//   GET  api/stream         SSE: hello / state / note / restart / song
//   POST api/event|instrument|song|restart|leave
//
// 静态演示（黑客松路演 / 在线预览链接，没有 api/* 后端）：
//   自动探测 api/state，不可用则切到 BroadcastChannel + localStorage，
//   让「手机页」与「大屏页」在同一浏览器的不同标签页共享同一条歌曲时间轴，
//   互相看到席位状态与命中事件。类接口与线上完全一致，页面代码零改动。
//
//   note 事件体: { clientId, instrument, midi, beat, durSec, color }
// ============================================================================

import { nameFor } from './assets.js';

const LS_ROOM = 'airband.room.';
const LS_EVENT = 'airband.event';

export class Network {
  constructor(opts = {}) {
    this.room = 'main';
    this.clientId = null;
    this.es = null;
    this.observe = !!opts.observe;   // 大屏：只观察，不占乐器席位
    this.mode = 'live';              // 'live' | 'demo'
    this._detected = false;
    this._bc = null;
    this._handlers = {};
    this._heartbeat = null;
    this._onStorage = null;
  }

  // -------------------------------------------------------------------------
  // 后端探测：一次性，失败即降级
  // -------------------------------------------------------------------------
  async _detect() {
    if (this._detected) return this.mode;
    this._detected = true;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1200);
      const res = await fetch('api/state?room=' + encodeURIComponent(this.room), { signal: ctrl.signal });
      clearTimeout(timer);
      this.mode = res.ok ? 'live' : 'demo';
    } catch (_) {
      this.mode = 'demo';
    }
    if (this.mode === 'demo') this._initDemoBus();
    return this.mode;
  }

  // -------------------------------------------------------------------------
  // 本地演示总线
  // -------------------------------------------------------------------------
  _key() { return LS_ROOM + this.room; }

  _read() {
    try {
      const raw = localStorage.getItem(this._key());
      if (raw) return JSON.parse(raw);
    } catch (_) { /* 忽略 */ }
    return null;
  }

  _write(s) {
    try { localStorage.setItem(this._key(), JSON.stringify(s)); } catch (_) { /* 忽略 */ }
  }

  _ensureRoom() {
    let s = this._read();
    const now = Date.now();
    if (!s) {
      s = { songStart: now, songId: 'xiaopingguo', players: [] };
      this._write(s);
    }
    // 25 秒无心跳的乐手视为离场（关掉标签页也能自动清席位）
    const before = (s.players || []).length;
    s.players = (s.players || []).filter((p) => now - (p.ts || 0) < 25000);
    if (s.players.length !== before) this._write(s);
    return s;
  }

  _initDemoBus() {
    if (this._bc) return;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this._bc = new BroadcastChannel('airband.' + this.room);
        this._bc.onmessage = (e) => this._dispatch(e.data || {});
      } catch (_) { this._bc = null; }
    }
    // 老浏览器 / BroadcastChannel 不可用：用 storage 事件兜底
    if (!this._bc && !this._onStorage) {
      this._onStorage = (e) => {
        if (e.key !== LS_EVENT || !e.newValue) return;
        try { this._dispatch(JSON.parse(e.newValue)); } catch (_) { /* 忽略 */ }
      };
      window.addEventListener('storage', this._onStorage);
    }
  }

  _emit(type, payload = {}) {
    const s = this._ensureRoom();
    const msg = {
      type,
      room: this.room,
      clientId: this.clientId,
      serverTime: Date.now(),
      songStart: s.songStart,
      song: s.songId,
      players: (s.players || []).slice(),
      ...payload,
    };
    if (this._bc) {
      try { this._bc.postMessage(msg); } catch (_) { /* 忽略 */ }
    } else {
      try { localStorage.setItem(LS_EVENT, JSON.stringify(msg)); } catch (_) { /* 忽略 */ }
    }
    // BroadcastChannel / storage 都不回送自己，这里补一次本地派发
    this._dispatch(msg);
  }

  _dispatch(d) {
    if (!d || !d.type) return;
    const fn = this._handlers[d.type];
    if (typeof fn === 'function') fn(d);
  }

  _startHeartbeat() {
    if (this._heartbeat) return;
    this._heartbeat = setInterval(() => {
      const s = this._ensureRoom();
      const me = (s.players || []).find((p) => p.clientId === this.clientId);
      if (me) { me.ts = Date.now(); this._write(s); }
    }, 5000);
  }

  // 页面启动时可主动探测一次（选歌 / 选乐器页也要显示房间状态）
  async init() { return this._detect(); }

  // 拉取房间花名册（不建立长连接，供大厅页面轮询）
  async roster() {
    if (this.mode === 'live') {
      try {
        const res = await fetch('api/state?room=' + encodeURIComponent(this.room));
        if (!res.ok) throw new Error('state unavailable');
        const d = await res.json();
        return { players: d.players || [], song: d.song || 'xiaopingguo' };
      } catch (_) { return { players: [], song: 'xiaopingguo' }; }
    }
    const s = this._ensureRoom();
    return { players: (s.players || []).slice(), song: s.songId };
  }

  // -------------------------------------------------------------------------
  // 加入房间
  // -------------------------------------------------------------------------
  async join({ room = 'main', name = '', client = '', instrument = '' } = {}) {
    this.room = room;
    this.clientId = client;
    const mode = await this._detect();

    if (mode === 'live') {
      const q = new URLSearchParams({ room, name, client, instrument });
      const res = await fetch(`api/join?${q.toString()}`);
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || '加入房间失败');
      this.room = data.roomId || room;
      this.clientId = data.clientId;
      return data;
    }

    // ---- 本地演示 ----
    this._initDemoBus();
    const s = this._ensureRoom();
    const freshStart = s.players.length === 0;   // 新一场：把时间轴拉回起点
    const displayName = name || nameFor(client);
    const existing = s.players.find((p) => p.clientId === client);
    if (existing) {
      existing.name = displayName;
      existing.instrument = instrument || existing.instrument;
      existing.ts = Date.now();
    } else {
      s.players.push({ clientId: client, name: displayName, instrument, ts: Date.now() });
    }
    if (freshStart) s.songStart = Date.now();
    this._write(s);
    this._startHeartbeat();
    if (freshStart) this._emit('restart');       // 大屏跟着重启，避免一开就「演出结束」
    this._emit('state');
    return {
      ok: true, clientId: client, roomId: room,
      players: s.players.slice(), serverTime: Date.now(),
      songStart: s.songStart, song: s.songId,
    };
  }

  // -------------------------------------------------------------------------
  // 事件流（手机 join 之后 / 大屏直接 observe）
  // -------------------------------------------------------------------------
  connect(handlers = {}) {
    this._handlers = handlers;
    if (this.es) { this.es.close(); this.es = null; }

    if (this.mode === 'live') {
      const q = new URLSearchParams({ room: this.room, client: this.clientId || '' });
      this.es = new EventSource(`api/stream?${q.toString()}`);
      const bind = (t) => this.es.addEventListener(t, (e) => {
        try { this._dispatch({ type: t, ...JSON.parse(e.data) }); } catch (_) { /* 忽略 */ }
      });
      ['hello', 'state', 'note', 'restart', 'song'].forEach(bind);
      this.es.onerror = () => { /* EventSource 自动重连 */ };
      return;
    }

    // ---- 本地演示 ----
    this._initDemoBus();
    const s = this._ensureRoom();
    if (handlers.hello) {
      handlers.hello({
        type: 'hello', room: this.room, clientId: this.clientId,
        serverTime: Date.now(), songStart: s.songStart,
        song: s.songId, players: (s.players || []).slice(),
      });
    }
  }

  // -------------------------------------------------------------------------
  // 上报 / 控制
  // -------------------------------------------------------------------------
  async sendNote({ instrument, midi, durSec, beat, color }) {
    if (this.mode === 'live') {
      try {
        await fetch('api/event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'note', room: this.room, client: this.clientId, instrument, midi, durSec, beat, color }),
        });
      } catch (_) { /* 网络抖动：忽略，本地已发声 */ }
      return;
    }
    this._emit('note', { instrument, midi, durSec, beat, color });
  }

  async sync() {
    if (this.mode === 'live') {
      const res = await fetch('api/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'sync', room: this.room, client: this.clientId }),
      });
      return res.json();
    }
    const s = this._ensureRoom();
    return { ok: true, serverTime: Date.now(), songStart: s.songStart };
  }

  async setInstrument(instrument) {
    if (this.mode === 'live') {
      const res = await fetch('api/instrument', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ room: this.room, client: this.clientId, instrument }),
      });
      return res.json();
    }
    const s = this._ensureRoom();
    const me = (s.players || []).find((p) => p.clientId === this.clientId);
    if (me) { me.instrument = instrument; me.ts = Date.now(); this._write(s); }
    this._emit('state');
    return { ok: true };
  }

  async setSong(song) {
    if (this.mode === 'live') {
      let ok = false;
      try {
        const res = await fetch('api/song', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ room: this.room, client: this.clientId, song }),
        });
        ok = !!res.ok;
      } catch (_) { /* 落到本地演示 */ }
      if (ok) return;
      // 后端不可用（或尚未探测完成）：降级为本地演示，仍要持久化曲目，
      // 否则随后 connect 的 hello 会用旧状态把用户刚选的歌回退掉。
      this.mode = 'demo';
      this._detected = true;
      this._initDemoBus();
    }
    const s = this._ensureRoom();
    s.songId = song;
    s.songStart = Date.now();
    this._write(s);
    this._emit('song');
  }

  async restart() {
    if (this.mode === 'live') {
      try {
        await fetch('api/restart', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ room: this.room, client: this.clientId }),
        });
      } catch (_) { /* 忽略 */ }
      return;
    }
    const s = this._ensureRoom();
    s.songStart = Date.now();
    this._write(s);
    this._emit('restart');
  }

  async leave() {
    if (this.mode === 'live') {
      try {
        await fetch('api/leave', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ room: this.room, client: this.clientId }),
        });
      } catch (_) { /* 忽略 */ }
      this.close();
      return;
    }
    const s = this._ensureRoom();
    s.players = (s.players || []).filter((p) => p.clientId !== this.clientId);
    this._write(s);
    this._emit('state');
    this.close();
  }

  close() {
    if (this.es) { this.es.close(); this.es = null; }
    if (this._bc) { try { this._bc.close(); } catch (_) { /* 忽略 */ } this._bc = null; }
    if (this._onStorage) { window.removeEventListener('storage', this._onStorage); this._onStorage = null; }
    if (this._heartbeat) { clearInterval(this._heartbeat); this._heartbeat = null; }
  }
}
