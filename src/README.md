# 实现说明 · 空气乐队

本目录是「空气乐队」的全部前端源码。**原生 ES Module + Canvas 2D + Web Audio API，零构建、零依赖、零打包**：没有 node_modules、没有 npm script，`index.html` 直接引用 `js/*.js`，静态托管即可运行。

页面整体是一屏 SPA，四个视图靠切换 `.hidden` 类完成：`#song-view`（选歌）→ `#pick-view`（选乐器）→ `#game-view`（沉浸演奏）→ `#end-view`（曲终）。

---

## 一、文件职责

| 文件 | 行数量级 | 职责 |
|---|---|---|
| `index.html` | ~150 行 | 四个视图的骨架 DOM，一份 `.view.paper` 容器 + 一个 `<canvas id="sky">` |
| `css/phone.css` | 441 行 | 设计令牌（`:root`）、宣纸/墨色/朱砂配色、全部组件与动画、`prefers-reduced-motion` 降级 |
| `js/app.js` | ~1118 行 | 主流程与状态机、Canvas 舞台渲染、乐句光标推进、命中判定、页面事件绑定 |
| `js/audio.js` | ~700 行 | Web Audio 合成引擎：12 种音色、鼓组、混响、引导旋律、量化播放 |
| `js/song.js` | ~490 行 | 三首歌的和弦/旋律/段落数据 + `buildSong()` 编译成运行时结构 |
| `js/clock.js` | 38 行 | 共享时间轴：`songTimeSec()` / `songBeat()`，按服务器时间校正 |
| `js/net.js` | 343 行 | 网络层：真实后端（SSE）与本地演示（BroadcastChannel）双模，接口一致 |
| `js/assets.js` | 181 行 | 设计令牌、乐器线稿 SVG、音色→视觉语言映射、乐手假名 |

依赖方向是单向的：`app.js` → {`audio.js`, `song.js`, `clock.js`, `net.js`, `assets.js`}，其中 `audio.js` 只依赖 `song.js`，`net.js` 只依赖 `assets.js`（取乐手名）。没有循环依赖。

---

## 二、核心机制

### 1. 共享时间轴：为什么五个人点下去是同一拍

`clock.js` 只有一个思想：**所有人共用同一个歌曲起点 `songStart`（服务器墙钟毫秒）**。

```js
sync(serverTime, songStart) {
  const offset = serverTime - Date.now();   // 服务器时间 - 本地时间
  this.songStart = songStart - offset;      // 换算成本地墙钟锚点
}
songTimeSec() { return (Date.now() - this.songStart) / 1000; }
songBeat()    { return this.songTimeSec() / (60 / this.bpm); }
```

- 加入房间时用 `join()` 返回的 `serverTime` / `songStart` 对表一次；
- 之后每 **30 秒**调用一次 `net.sync()` 重新对表，消除计时器漂移（`app.js:1031`）；
- `clock.synced` 为 `false` 时**禁止判定曲终**，避免"还没对表就以为演完了"。

`audio.js` 内部再维护一层 `audio0 / song0` 锚点（`_anchor()`），把「歌曲秒」映射到 `AudioContext.currentTime`，所以**视觉、判定、发声三条时间线共用同一个 `songBeat()`**。

### 2. 乐句与命中：用户只管"在拍上"

歌曲在 `song.js` 里被编译成一串**乐句（star）**：每个乐句挂在某个绝对拍上，带一组相对音符 `{ rel, dur, beat }`。

```
STARS[i] = { beat: 段内拍, absBeat: 跨段绝对拍, notes: [...], midi: 首音 }
绝对拍 = floor(k / N) * LOOP_BEATS + STARS[k % N].beat     // 乐句循环铺满全曲
```

演奏时只维护一个游标 `cursor`：

- `advanceCursor(nowBeat)`：过了 `HIT_LATE`（1.5 拍）还没点，游标前进（漏拍，不扣分、不断连击）；
- `computeStar(nowBeat)`：取当前乐句，算出提前量 `lead = nowBeat - absBeat`；
- `tryHit()`：**唯一的命中入口**，`-HIT_EARLY(-0.9) ≤ lead ≤ +HIT_AFTER(+1.0)` 才算命中，即容错窗口约 **±1 拍（125 BPM 下约 ±480 ms）**；
- 命中后 `hitStar()` 做三件事：推进游标、播放该乐句、`net.sendNote()` 广播。

**音准由曲库决定**：命中的是哪一个乐句，就播那一个乐句该有的音；用户的手指只负责"节奏"。这是"不会乐器也能合奏"的关键取舍。

### 3. 音频：一个 mp3 都没有

`audio.js` 用振荡器 + 噪声 + 滤波器 + 卷积混响现场合成 12 种音色（`TIMBRES`），按声部角色分四类工作：

| role | 声部 | 播放内容 |
|---|---|---|
| `melody` | 主旋律 / 钢琴 / 琵琶 / 二胡 / 笛子 | 乐句旋律线（正弦/三角波 + 包络 + 滑音） |
| `groove` | 电子鼓 / 鼓 | 底鼓 / 军鼓 / 拍手 / 踩镲 / 通鼓（噪声整形 + 衰减包络） |
| `bass` | 贝斯 | 和弦根音（低八度锯齿 + 低通） |
| `harmony` | 铺底 / 弦乐 / 吉他 / 古筝 | 和弦垫（多振荡器叠加 + 慢起音） |

- 手机端 `new AudioEngine(clock, { guide: false })`：只发自己的音；
- 大屏端 `guide: true`：额外循环一条轻声钢琴引导旋律，帮全场锚定节拍（本仓库为手机端页面，不含大屏）；
- 所有 `playPhrase()` 都按 `songBeat` 反算 `AudioContext` 时间点，**在拍上起音**，所以听感是齐的。

### 4. 网络层：后端在就直连，后端不在就演示

`net.js` 对外只暴露一组语义方法：`join / connect / sendNote / sync / setInstrument / setSong / restart / leave`，内部两种实现：

| 模式 | 触发条件 | 传输 |
|---|---|---|
| `live` | `GET api/state` 在 1.2s 内返回 2xx | `join` + `EventSource(api/stream)` + `POST api/event\|instrument\|song\|restart\|leave` |
| `demo` | 探测失败 / 超时 / 非 2xx | `BroadcastChannel('airband.<room>')`，兜底 `localStorage` + `storage` 事件 |

演示模式的房间状态存在 `localStorage['airband.room.<room>']`：

```js
{ songStart, songId, players: [{ clientId, name, instrument, ts }] }
```

- 每 5 秒心跳刷新 `ts`，**25 秒无心跳自动清席位**（关标签页也会退房）；
- 首个进房者会把 `songStart` 拉回起点并发 `restart`，避免一进房就"演出结束"；
- 所有接口签名与 `live` 完全一致，因此**页面代码零改动**，只是同一浏览器多标签页之间联动（静态部署的验收方式）。

后端接口约定（若要恢复真实多人）：

```
GET  api/state?room=&client=           → { players:[], song, songStart, serverTime }
GET  api/join?room=&name=&client=&instrument= → { ok, clientId, roomId, songStart, song, players }
GET  api/stream?room=&client=          → SSE: hello | state | note | restart | song
POST api/event    { type:'note'|'sync', room, clientId, instrument, midi, durSec, beat, color }
POST api/instrument|song|restart|leave { room, clientId, ... }
```

`note` 事件体：`{ clientId, instrument, midi, beat, durSec, color }`。收到别人的 `note` 会进 `#sync-feed`，用乐手名 + 乐手色 + 乐器名做成一条**同步反馈流**——这是"我们真的在同一首歌里"唯一可被看见的证据。

### 5. 视觉语言：一件乐器一套节奏引导

`assets.js` 把 12 个声部映射成 4 种视觉族（`VISUALS`），演奏页的引导层随乐器整套切换：

| 视觉族 | 声部 | 引导形态 | 命中的反馈 |
|---|---|---|---|
| `percussion` | 电子鼓 / 鼓 | 4 条垂直轨道 + 下落打击块 + 底部判定线 | 地面震动波纹 + 碎块粒子 |
| `pluck` | 贝斯 / 琵琶 / 吉他 / 钢琴 / 弦乐 / 二胡 | 一排琴弦 + 沿弦滑过的和弦光波 | 琴弦驻波衰减 + 拨弦火花 |
| `air` | 古筝 / 笛子 | 飘落竹叶 + 横向流云 | 叶片被吹散 + 竹叶粒子 |
| `wave` | 主旋律 / 铺底 | 收拢光圈 + 同心声波轨道 + 旋律窗口 | 朱砂波纹 + 圆心闪光 + 圆点粒子 |

所有粒子、竹叶、云都是**确定性生成**（`hash(i)` 伪随机），随共享时钟循环，不用 `Math.random()` 闪烁，因此同一拍位每台设备看到的位置一致。

### 6. 交互安全：只给一个大热区

整页只有一个可命中区域 `#play-zone`（下半屏，`pointerdown` 唯一入口）。命中中心 `HIT` 由 `getBoundingClientRect()` 实测（`measureHit()`），而不是写死坐标，因此横竖屏、刘海屏、大屏都准。

- 未到窗口内点击：不发声，只把标题改成「再等一下，光圈还没落到中心」，1.2s 后恢复乐器专属文案（`showZoneHint()`）；
- `pointerdown` 用 `preventDefault()` 并配 `touch-action: manipulation`，避免移动端双击缩放与 300ms 延迟；
- 已结束（`ended`）时热区直接短路。

---

## 三、数据驱动：加一首歌 = 加一个对象

`song.js` 底部 `SONGS` 里每首歌是一个声明式对象：

```js
xiaopingguo: buildSong({
  id, name, subtitle, bpm: 125, beatsPerBar: 4, rootMidi: 60,
  scale: [0,2,4,5,7,9,11],            // 统一移调到 C 大调 / A 小调记谱
  instruments: ['lead','beat','bass','pad'],
  CHORDS: XPG_CHORDS,                  // 和弦质量 + 根音
  SECTIONS: XPG_SECTIONS,              // 段落：label / startBar / bars / chords / melody
})
```

约定：

- **degree 记谱**：`1..7` = C4..B4，`8` = 高音 do(C5)，`-1..-7` = C3..B3；
- 旋律音符 `[段内拍, degree, 时值拍]`，`0.5` 八分、`1` 四分、`1.5` 附点四分、`2` 二分；
- 和弦按小节写，`F|G` 表示半小节各一个；
- `buildSong()` 负责展平段落、把 degree 换成相对半音、生成 `chordAtBeat()` / `sectionAtBeat()` / 乐句表。

三首歌的规模：

| 曲目 | BPM | 段落数 | 小节 | 时长 | 声部 |
|---|---|---|---|---|---|
| 小苹果 | 125 | 11（前奏/主歌A/B/副歌×3/间奏×2/结尾） | 84 | ≈2′41″ | 主旋律 · 电子鼓 · 贝斯 · 铺底 |
| 在你的身边 | 80 | 10 | 76 | ≈3′48″ | 钢琴 · 吉他 · 弦乐 · 鼓 · 贝斯 |
| 青花瓷 | 60 | 9 | 56 | ≈3′44″ | 琵琶 · 古筝 · 笛子 · 鼓 · 贝斯 |

---

## 四、关键参数表（调手感就调这里）

| 常量（`app.js:46`） | 值（拍） | 含义 |
|---|---|---|
| `EMERGE_LEAD` | 0.8 | 光圈/打击块提前多少拍"长出来" |
| `PREVIEW_LEAD` | 1.2 | 提前提示环的出现时间（总计 2.0 拍预告） |
| `HIT_EARLY` | 0.9 | 拍**前**多久开始允许命中 |
| `HIT_AFTER` | 1.0 | 拍**后**多久仍算命中 |
| `HIT_LATE` | 1.5 | 超过目标拍多久判为漏拍、游标前进 |
| `STAR_GAP` | 2 | 相邻乐句最小间隔（防止密到点不过来） |

调参原则：`HIT_EARLY + HIT_AFTER` 是手感松紧，`EMERGE_LEAD + PREVIEW_LEAD` 是视觉预告长度，两者要一起调，否则会出现"提示来不及"或"点早了也算命中"。

---

## 五、兼容性与性能

- **浏览器**：Chrome/Edge 90+、Safari 15+、微信内置浏览器（iOS/Android 均可）。依赖 ES Module、`BroadcastChannel`、`pointerdown`、`canvas2d`。
- **音频需用户手势解锁**：首次点击「加入合奏」时才 `ensureStarted()` 建 `AudioContext`；若被策略拦下，视觉与判定照常（`startGame()` 里 `await audio.init()` 之外先起渲染循环，就是为了不卡首帧）。
- **DPR 上限 2**：`resize()` 里 `Math.min(devicePixelRatio, 2)`，避免高分屏下 Canvas 过大掉帧；`resize` 事件实时重算，横竖屏切换无异常。
- **主循环单 rAF**：`loop()` 内 `requestAnimationFrame` 先注册再判空，视图隐藏时直接 return，不空转。
- **降级**：`prefers-reduced-motion: reduce` 时关掉呼吸/波纹等装饰动画。

---

## 六、如果要从这套代码继续做

1. **加歌**：`song.js` 里加一个 `buildSong({...})`，在 `assets.js` 的 `SONG_ART` 补封面（`song-*.png`），`SONG_LIST` 会自动多出一张卡片。
2. **加乐器**：`audio.js` 的 `TIMBRES` 加音色与 `role`，`assets.js` 的 `INSTRUMENT_ART` 加名称/角色/颜色/线稿，`VISUALS` + `VISUAL_OF` 决定它属于哪个视觉族；若要有专属插画再补一张 `inst-*.png`。
3. **恢复真后端**：按上文「后端接口约定」实现 Node + SSE 服务并同域挂在 `api/`，前端无需改动；`net.js` 的 `_detect()` 会自动走 `live`。
4. **大屏页**：`new Network({ observe: true })` + `new AudioEngine(clock, { guide: true })`，只观察不占席位，即可做"现场大屏"，需要另写一个 `screen.html`（本仓库为手机端，未包含）。
