# 空气乐队 · Air Band

> 扫码进房，十秒钟一起奏完一首歌。

**线上作品**：<https://airband-ensemble-web.app.workbuddy.host/?sharecode=FJYKJG3WMH&shareId=9ef1af63d812466e82ae0ce755eb2c81>

空气乐队是一个**多人实时合奏**的网页小作品。几个人各自用手机打开同一个房间链接，选同一首歌、各挑一件乐器，然后跟着屏幕上收拢的光圈（或下落的鼓点、绷紧的琴弦、飘落的竹叶）在正确的拍子上轻点——声音会**自动量化对齐**到拍点，于是哪怕五音不全，几个人也能一起把《小苹果》完整奏完。

---

## 一、仓库结构

```
airband-ensemble/
├── README.md                  # 本文件：项目介绍 + 如何部署
├── .github/workflows/pages.yml # 推送 main 自动把 src/ 发布到 GitHub Pages
├── src/                       # 全部源码（必须）
│   ├── index.html             # 唯一页面：选歌 / 选乐器 / 演奏 / 曲终 四个视图
│   ├── css/phone.css          # 设计系统与全部样式（宣纸暖白 × 墨色 × 朱砂）
│   ├── js/
│   │   ├── app.js             # 主流程：页面流转 + Canvas 舞台渲染 + 命中判定
│   │   ├── audio.js           # Web Audio 合成引擎（12 种音色，无音频素材）
│   │   ├── song.js            # 曲库：和弦进行 / 旋律 / 段落（数据驱动）
│   │   ├── clock.js           # 共享时间轴时钟（多端拍点对齐）
│   │   ├── net.js             # 网络层：SSE 后端 + 无后端本地演示双模
│   │   └── assets.js          # 设计令牌 / 乐器线稿 SVG / 视觉语言映射
│   ├── images/                # 印章、头像组、歌曲封面、乐器插画（透明 PNG）
│   └── README.md              # 实现说明（架构、算法、协议、参数）
└── product/                   # 产品文档（必须）
    ├── README.md              # PRD 文档
    ├── 用户流程图.md / .png    # 用户流程图（mermaid 源文件 + 图片）
    └── 原型图-UI图/            # 线上真实截图（选歌 / 选乐器 / 演奏 / 曲终）
```

---

## 二、如何部署

### 结论先说

**这是一个纯静态站点**（原生 HTML + CSS + ES Module，零构建、零依赖、无打包步骤），把 `src/` 目录整个丢到任意静态托管上就能跑。

> ⚠️ 必须用 **http(s) 访问**，不能双击 `index.html` 用 `file://` 打开——ES Module 和 Web Audio 在 `file://` 下会被浏览器安全策略拦截。

### 方式 A：GitHub Pages（仓库里已备好自动部署）

本仓库自带 `.github/workflows/pages.yml`，推上 `main` 就会把 `src/` 发布到 Pages，不需要手动改目录。

1. 新建**公开**仓库，把本仓库内容推上去：

   ```bash
   git init
   git add .
   git commit -m "feat: 空气乐队 · 多人合奏"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/airband-ensemble.git
   git push -u origin main
   ```

2. 仓库 **Settings → Pages → Source** 选择 **`GitHub Actions`**（只需设置一次）。
3. 等 `Deploy to GitHub Pages` 这个 Action 跑完（约 40 秒），访问 `https://<你的用户名>.github.io/airband-ensemble/`。

> 为什么用 Action 而不是「Deploy from a branch」：GitHub Pages 的分支部署只支持 `/`（根）和 `/docs` 两个目录，而本项目的源码按规范集中在 `src/`。用 `actions/upload-pages-artifact` 把 `src/` 作为发布目录上传，既满足目录规范，又能正常上线。
>
> 如果不想用 Pages，仓库公开本身就已经满足「公开仓库」的要求，线上作品地址可以直接用你现有的托管链接。

### 方式 B：Vercel / Netlify（拖拽即部署，最快）

- **Netlify**：把 `src/` 文件夹直接拖进 <https://app.netlify.com/drop>，几秒出链接。
- **Vercel**：网页端导入仓库后把 **Root Directory** 设为 `src`，Framework 选 `Other`，Build Command 留空，Output Directory 留空；或本地执行 `vercel --prod`。

### 方式 C：本地预览（验证/录屏）

```bash
# 任选其一，都是在 src/ 目录里起一个静态服务器
cd src
python -m http.server 8080        # Python 3
# 或
npx serve .                       # Node.js
```

然后浏览器打开 <http://localhost:8080/>。用手机连同一个 Wi-Fi 访问 `http://<电脑局域网 IP>:8080/` 即可真机体验。

### 关于「多人在线」

页面启动时会探测同目录下的 `api/state`：

- **有后端**：走真实 SSE 长连接，多设备跨网络进同一个房间（本仓库不含该 Node 服务，见 `src/README.md`「后端接口约定」）。
- **没有后端**（如上面三种纯静态部署）：**自动降级为本地演示模式**，用 `BroadcastChannel` + `localStorage` 在**同一浏览器的多个标签页**之间同步席位与命中。
  所以静态部署后，验收/演示方式是：**开 2~3 个标签页**（或一屏一手机模拟器），各自选不同乐器，就能看到「亮着的席位」「本场乐手」「同步反馈流」实时变化。

### 演示快捷入口

支持直接跳到演奏页，适合录屏与大屏演示：

```
https://<你的域名>/?auto=lead&song=0      # 直接以「主旋律」进入第 1 首（小苹果）
https://<你的域名>/?auto=beat             # 电子鼓
https://<你的域名>/?auto=pipa&song=2      # 琵琶 + 青花瓷
```

乐器 key：`lead` `beat` `bass` `pad` `piano` `guitar` `strings` `drums` `pipa` `erhu` `guzheng` `flute`；歌曲 index：`0` 小苹果、`1` 在你的身边、`2` 青花瓷。

---

## 三、它是什么（一分钟版）

| | |
|---|---|
| **玩法** | 进房 → 选歌 → 挑乐器 → 跟光圈/鼓点/琴弦/竹叶在拍上轻点 → 曲终 → 再奏一次 |
| **音准问题怎么解决** | 用户只需「在拍上」，音高由曲库决定：你点的这一拍该是哪个音，就响哪个音 |
| **多端怎么对齐** | 服务器下发同一个 `songStart`，各端先做一次时钟偏移校正，之后按共享时钟算 `songBeat()` |
| **为什么不用音频文件** | 全部用 Web Audio 实时合成（12 种音色），每个音色配一套专属视觉语言，仓库里没有一个 mp3 |
| **一句话技术栈** | 原生 ES Module + Canvas 2D + Web Audio API，零构建、零依赖、纯静态 |

---

## 四、交付自查清单

- [x] 根目录 `README.md` 写明**如何部署**（三种方式 + 已备好的 Pages 工作流）
- [x] `src/` 内为可运行源码，附 `README.md` 写明**实现说明**
- [x] `product/README.md` 为 **PRD 文档**
- [x] `product/` 含**用户流程图**（`用户流程图.png`，源文件 `用户流程图.md`）
- [x] `product/原型图-UI图/` 含四个界面的**真实截图**
- [x] 线上可访问：<https://airband-ensemble-web.app.workbuddy.host/?sharecode=FJYKJG3WMH&shareId=9ef1af63d812466e82ae0ce755eb2c81>
- [ ] 推到 GitHub 并把仓库设为 **Public**（交付前最后一步，见下）

## 五、推到 GitHub 的三条命令

本地已经初始化好 `main` 分支并完成首次提交，只差一个远程地址：

```bash
# 1. 在 GitHub 新建一个 Public 仓库（不要勾选 README / .gitignore / License）
# 2. 在 airband-ensemble 目录里替换成你的仓库地址
git remote add origin https://github.com/<你的用户名>/airband-ensemble.git

# 3. 推送
git push -u origin main
```

推送成功后：`Settings → Pages → Source` 选 **GitHub Actions**，几十秒后 `https://<你的用户名>.github.io/airband-ensemble/` 就是可访问的线上版。若不需要 Pages，仓库公开即可，线上作品地址用现有的托管链接。

---

## 六、两个小提醒

1. **版权**：三首曲子均为 Web Audio 自合成编曲（不使用原录音），保留旋律与和弦进行用于课程/黑客松内部演示与学习，不用于商业分发。
2. **素材**：`src/images/` 中的印章、头像组、歌曲封面、乐器插画均由设计稿导出为透明 PNG，可随主题换色（乐器 HUD 用同族线稿 SVG，见 `src/js/assets.js`）。
