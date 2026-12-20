# 胡语录 · 狐与鹿·胡语录

一面自己的小星系：太阳是「胡语录」，四颗行星分别装着文字、照片、专辑封面和声音。
如果哪天想安静地看字，点一下页头的「离开星系」，会切到一版天蓝底色、米色纸面的老派个人博客。
两版共用同一个像素小狐狸图标和同一批内容；星系是深色的宇宙，简约版是一张能慢慢读的纸。
零依赖、纯静态，不需要安装任何包；3D 用的 Three.js 已经放在项目里，离线也能转。
每次打开页面（包括刷新和从别的页面点回来），会先全屏闪两秒「不要恐慌」：黑底红字、红底黑字交替，然后露出页面本身。
这个开场只用 CSS 实现，不拦点击，也不依赖网络。系统开启了“减少动态效果”时，会安静地显示一下再淡出。

想放到网上，跟着 [DEPLOY.md](DEPLOY.md) 一步步点 GitHub 就行。

## 先跑起来

双击 `start.cmd`，会打开本地预览并监听文件变化。默认地址：

**http://127.0.0.1:4321/**

命令行也可以：

```bash
node scripts/dev.mjs --open     # 本地预览，保存后自动刷新
node scripts/build.mjs          # 生成静态网站到 dist/
node scripts/serve.mjs          # 预览 dist/ 里的最终结果
```

需要 Node.js 18 或更新版本。`start.cmd` 会先找系统里的 Node，找不到再用 DSH 自带的 Node。

整个 `shiguang-blog` 文件夹可以直接打包拷到另一台电脑，不需要修改路径。另一台电脑没装 Node.js 时，可以只把文件传到 GitHub，让 GitHub Actions 帮你构建；想在新电脑上本地预览，先安装 Node.js 22 LTS 再双击 `start.cmd`。

## 往星系里放东西

现在星系里还没有内容，四颗行星都是空的。以后每放进去一条内容，对应行星周围就会多出一颗小卫星，点行星（或左下角目录）就能打开它的板块。空着的行星会告诉你「还没有」。

### 1. 文章（文字）

把 Markdown 文件放进 `content/posts/`，文件名用小写英文、数字和连字符，比如 `2026-12-20-first-note.md`：

```md
---
title: 标题
date: 2026-12-20
tags: [日常, 随便写写]
excerpt: 显示在墙上的摘要（不写就自动取正文第一段）
cover: /images/cover.jpg
coverAlt: 封面图说明
---

正文从这里开始，支持标题、列表、引用、链接、图片、代码块、表格。
```

- `date` 必须是 `YYYY-MM-DD`，文章按日期从新到旧排。
- `draft: true` 可以先存草稿，不会发布。
- 文章封面和正文里引用的图片放进 `content/images/`，用 `/images/xxx.jpg` 引用。封面可以不写。
- 文章页面会自动生成在 `dist/posts/<文件名>.html`。
- 标题可以写任何语言；只有**文件名**要用英文、数字和连字符。

### 2. 照片

把图片直接丢进 `content/photos/`（支持 jpg、jpeg、png、webp、gif、avif、svg）。
不写说明时，文件名就是照片说明。想自己写说明、日期或调整顺序，新建 `content/photos.json`：

```json
[
  { "file": "2026-12-20-sunset.jpg", "caption": "下班路上", "date": "2026-12-20" },
  { "file": "2026-12-18-window.jpg", "caption": "窗台", "date": "2026-12-18" }
]
```

没有列进 json 的图片会按文件名自动补在后面。

### 3. 专辑封面

把方形封面图片丢进 `content/albums/`（支持 jpg、jpeg、png、webp、gif、avif、svg）。
不写说明时，文件名用 `歌手 - 专辑名.jpg` 的格式会自动拆出歌手和专辑名；也可以新建 `content/albums.json`：

```json
[
  { "cover": "album-cover.jpg", "title": "专辑名", "artist": "歌手", "date": "2026-12-20", "note": "最近在循环", "link": "https://example.com/album" }
]
```

`cover` 也可以直接写网络图片地址（http/https）。`link` 可选，点击封面会打开它。

### 4. 流媒体（声音、视频、直播）

把音频/视频文件放进 `content/media/`，或直接使用网络地址。要显示标题、说明或嵌入直播/播放器，新建 `content/media.json`：

```json
[
  { "type": "audio", "src": "/media/song.mp3", "title": "正在听的歌", "note": "随便写点", "cover": "/albums/album-cover.jpg" },
  { "type": "video", "src": "/media/clip.mp4", "title": "一段视频", "poster": "/photos/poster.jpg" },
  { "type": "embed", "src": "https://player.example.com/embed/123", "title": "直播或播客播放器" }
]
```

- `type` 可以是 `audio`、`video`、`embed`。
- `src` 可以是 `/media/xxx.mp3` 这样的本地路径，也可以是以 `http://` 或 `https://` 开头的流地址。
- `embed` 用于第三方播放器的 iframe 嵌入地址。
- 直接把 mp3、mp4 等文件丢进 `content/media/` 也会自动出现，标题就是文件名。

## 两种视图：星系 / 简约博客

默认打开是上面的小星系。页头有一个「离开星系」按钮：

- **星系视图（默认）**：深色的 3D 太阳系，四颗行星是四个板块，可以拖动、缩放、点行星看内容。
- **简约视图**：点一下「离开星系」进入。天蓝色桌面中间摊着一张米色纸，抬头是站名和一句开场白，下面是一行栏目索引。纸面分两栏：左栏依次是「文字 / 照片 / 专辑 / 声音」，右栏是搜索框、简短自述、当月日历和按月归档。参考气质是 [kawabangga.com](https://www.kawabangga.com/) 那种不用卡片、不靠阴影的朴素博客。页头的图标是手绘像素小狐狸（`src/assets/fox.svg`），不再是绿色印章。

两种视图看到的是同一批内容。切到简约视图后，再看关于页、文章页、搜索，也都会是同一套浅色样式。
选择记在浏览器的 `localStorage`（键名 `huyulu-view`）里，下次打开会保持上次的视图。想直接重置，清除这个站点的浏览器数据，或者点回「进入星系」。
简约视图不会加载 Three.js；只有回到星系时才会去取 3D 库。

想调简约视图的配色，看 `src/assets/styles.css` 末尾 `简约版 2.0` 那一段开头的 `html.view-simple { ... }` 变量；想改版式，搜索同文件里的 `简约版 2.0`。简约视图的 HTML 在 `scripts/lib/templates.mjs` 的 `renderSimpleHome()`，日历和归档在 `renderSimpleCalendar()` / `renderSimpleArchive()`；切换逻辑在 `src/assets/app.js` 的 `setView()`。

## 改站名、开场白和外观

编辑根目录的 `site.config.json`：

- `title`：站点名称，现在是「胡语录」
- `subtitle`：名称下面那行小字，现在是「狐与鹿·胡语录」
- `intro`：首页大标题下面那句话
- `simpleIntro`：离开星系后，纸面抬头下面的开场白（不写就沿用 `intro`）
- `simpleNote`：简约版右栏「这里是谁」里的那段话
- `description`：给搜索引擎看的站点描述
- `siteUrl`：以后上线时改成真实网址（现在是 `http://localhost:4321`），用于 RSS 和站点地图

关于页在 `content/pages/about.md`。

想换掉整个星系的样子，改 `src/assets/galaxy.js` 顶部的 `PLANET_DEFS`（颜色、大小、轨道半径、速度、初始角度）和 `SUN_RADIUS`；配色在 `src/assets/styles.css` 开头的变量里。改完如果预览没变，重启一下 `start.cmd`。

## 目录

```
content/
  posts/     文章（Markdown）
  pages/     关于页
  images/    文章封面与正文图片
  photos/    照片
  albums/    专辑封面
  media/     音频、视频文件
  photos.json、albums.json、media.json（可选）
scripts/     生成器与本地预览
.github/     GitHub Pages 自动部署规则（上传到 GitHub 后自动生效）
src/assets/  样式、脚本、图标
  galaxy.js    小星系本体（Three.js 场景、行星贴图、标签、点击）
  vendor/      Three.js r160 与 OrbitControls（本地库文件）
dist/        生成结果，用来部署
site.config.json
start.cmd    双击打开本地预览
DEPLOY.md    部署到 GitHub Pages 的详细图文步骤
```

## 上线

运行 `node scripts/build.mjs`，把 **dist/** 整个文件夹上传到任意静态托管即可（GitHub Pages、Cloudflare Pages、Vercel、Netlify、自己的服务器都行）。图片和音视频文件都在 `content/` 对应的文件夹里，构建时会一起复制进 `dist/`。小提示：`content/media/` 里的音视频会成为公开可访问的静态文件，不适合放很大的文件；大文件建议用外部链接。

## 想大改外观

整站没有框架、没有依赖，改起来不会被工具链绑住：

- `src/assets/styles.css`：全部颜色、字体、字号、间距、面板和移动端布局都在这里。文件开头 `:root` 的变量可以一键换掉整站气质。
- `src/assets/galaxy.js`：整个可拖动的小星系——太阳、行星贴图、卫星、星空和标签定位。贴图都是运行时用 Canvas 画的，不依赖图片素材。
- `scripts/lib/templates.mjs`：页面骨架和文案。首屏文案、行星标签、左下角目录、板块面板、文章页都在这个文件里。
- `src/assets/app.js`：行星面板的打开/关闭、星系 / 简约视图切换、搜索和复制。
- `site.config.json` 和 `content/pages/about.md`：站名、开场白和个人介绍。

`content/` 里的东西可以放心改，随时能重新生成；`scripts/lib/templates.mjs` 和 `src/assets/` 是外观与交互，想大改可以直接在这上面动，也可以让我重做。
