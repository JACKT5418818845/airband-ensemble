// ============================================================================
// 共享时间轴时钟
// ----------------------------------------------------------------------------
// 所有设备从服务器拿到同一个"歌曲起点"(songStart，服务器墙钟毫秒)，
// 用一次"服务器时间 - 本地时间"的偏移校正到本地，从而：
//   songTimeSec() = 歌曲已经播放的秒数（所有设备一致，误差≈网络抖动）
//   songBeat()    = 歌曲已经播放的拍数
// 底床调度与按键量化都基于它，因此各设备的合奏是"对齐"的。
// ============================================================================

export class Clock {
  constructor() {
    // 本地校正后的歌曲起点（本地墙钟毫秒）
    this.songStart = Date.now();
    // 当前歌曲 bpm（由各端 loadSong 时调用 setBpm 设置，不同歌 bpm 不同）
    this.bpm = 120;
    // 是否已用服务器时间对过表（对表前 songBeat() 不可信，不能用于判断"曲终"）
    this.synced = false;
  }

  setBpm(bpm) { this.bpm = bpm; }

  // 用服务器返回的 (serverTime, songStart) 校正本地锚点
  // serverTime = 服务器此刻的 Date.now()；songStart = 服务器端歌曲起点
  sync(serverTime, songStart) {
    const offset = serverTime - Date.now(); // 服务器时钟比本地快多少
    this.songStart = songStart - offset;
    this.synced = true;
  }

  songTimeSec() {
    return (Date.now() - this.songStart) / 1000;
  }

  songBeat() {
    return this.songTimeSec() / (60 / this.bpm);
  }
}
