import { escapeHtml as esc } from './markdown.mjs';

/* 胡语录 · 页面模板
   首页是一整个可以用鼠标转动的小星系：太阳是胡语录，四颗行星是四个板块。
   每颗行星的卫星数量 = 这个板块里实际有多少条内容，点击行星或左下角目录打开内容。
   文章页、关于页、404 和搜索共用同一套深空底色。 */

export function dateParts(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function longDate(iso) {
  const { year, month, day } = dateParts(iso);
  return `${year} 年 ${month} 月 ${day} 日`;
}

export function dotDate(iso) {
  const { year, month, day } = dateParts(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${year}.${pad(month)}.${pad(day)}`;
}

export function stripTrailingSlash(url) {
  return String(url || '').replace(/\/+$/, '');
}

function rootPath(p) {
  return String(p || '').replace(/^\//, '');
}

function assetUrl(src, prefix = '') {
  if (!src) return '';
  if (/^(https?:)?\/\//i.test(src) || /^data:image\//i.test(src)) return src;
  return (prefix || '') + rootPath(src);
}

function safeLink(url) {
  const value = String(url || '').trim();
  return /^(https?:\/\/|mailto:)/i.test(value) ? value : '';
}

/* ------------------------------- 图标与常量 ------------------------------- */

const icons = {
  search:
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>',
  close:
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};

const NAV_ITEMS = [
  { key: 'home', label: '星系', href: 'index.html' },
  { key: 'about', label: '关于', href: 'about.html' },
];

const PLANETS = [
  {
    kind: 'article',
    num: '01',
    name: '文字',
    en: 'PROSE',
    tagline: '写下来的东西',
    unit: '篇',
    glyph: '文',
    empty: '还没有文章。等想写了，再把它放到这颗行星上。',
  },
  {
    kind: 'photo',
    num: '02',
    name: '照片',
    en: 'PHOTO',
    tagline: '看见的光',
    unit: '张',
    glyph: '照',
    empty: '还没有照片。以后拍的，会一张张贴在这里。',
  },
  {
    kind: 'album',
    num: '03',
    name: '专辑',
    en: 'ALBUM',
    tagline: '反复听的封面',
    unit: '张',
    glyph: '辑',
    empty: '还没有专辑封面。以后会把这一格排满。',
  },
  {
    kind: 'media',
    num: '04',
    name: '声音',
    en: 'SIGNAL',
    tagline: '在播放的流媒体',
    unit: '条',
    glyph: '声',
    empty: '还没有声音。以后想放的音乐、视频、直播，会在这里响起来。',
  },
];

const PLANET_MAP = Object.fromEntries(PLANETS.map((p) => [p.kind, p]));

/* ------------------------------- 头部 / 底部 / 搜索 ------------------------------- */

function header(site, prefix, active) {
  const nav = NAV_ITEMS.map(
    (item) =>
      `<a class="nav-link${active === item.key ? ' is-active' : ''}" data-nav="${item.key}" href="${prefix}${item.href}"${
        active === item.key ? ' aria-current="page"' : ''
      }>${item.key === 'home' ? '<span class="only-cosmos">星系</span><span class="only-simple">文章</span>' : item.label}</a>`
  ).join('');

  return `
<header class="site-header">
  <div class="wrap-wide header-inner">
    <a class="brand" href="${prefix}index.html" aria-label="${esc(site.title)} · 首页">
      <span class="brand-mark" aria-hidden="true"><span class="bm-a">^·.·^&amp;</span><span class="bm-b">Y-.-Y</span></span>
      <span class="brand-text">
        <span class="brand-name">${esc(site.title)}</span>
        <span class="brand-sub">${esc(site.subtitle || '')}</span>
      </span>
    </a>
    <div class="header-right">
      <nav class="site-nav" aria-label="主导航">${nav}</nav>
      <button class="view-switch" type="button" data-view-toggle aria-label="切换到简约博客">
        <span class="view-label-cosmos">离开星系</span><span class="view-label-simple">进入星系</span>
      </button>
      <button class="nav-icon-btn" type="button" data-search-open aria-label="搜索文章" title="搜索文章（按 / 键）">${icons.search}</button>
    </div>
  </div>
</header>`;
}

function footer(site, prefix) {
  return `
<footer class="site-footer">
  <div class="wrap-wide footer-inner">
    <p class="footer-copy">© ${new Date().getFullYear()} ${esc(site.title)} · ${esc(site.subtitle || '')}</p>
    <p class="footer-visits" data-visit-box hidden>本站访问 <span data-visit="site_pv">—</span> 次 · 访客 <span data-visit="site_uv">—</span> 人</p>
    <p class="footer-links"><a href="${prefix}index.html">首页</a><a href="${prefix}about.html">关于</a><a href="${prefix}feed.xml">RSS</a></p>
  </div>
</footer>`;
}

function searchModal() {
  return `
<div class="search-overlay" data-search hidden>
  <div class="search-dialog" role="dialog" aria-modal="true" aria-label="搜索文章">
    <div class="search-bar">
      <span class="search-bar-icon">${icons.search}</span>
      <input class="search-input" type="search" placeholder="搜标题、标签或正文…" aria-label="搜索文章关键词" autocomplete="off" spellcheck="false" data-search-input>
      <button class="search-close" type="button" data-search-close aria-label="关闭搜索"><kbd>Esc</kbd></button>
    </div>
    <div class="search-results" data-search-results></div>
    <div class="search-foot">
      <span>只有文章会被搜到</span>
      <span><kbd>↑</kbd><kbd>↓</kbd> 选择　<kbd>Enter</kbd> 打开　<kbd>Esc</kbd> 关闭</span>
    </div>
  </div>
</div>`;
}

/* ------------------------------- 布局骨架 ------------------------------- */

export function layout({
  site,
  title = '',
  documentTitle = '',
  description = '',
  bodyClass = '',
  depth = 0,
  active = '',
  content = '',
  canonicalPath,
  type = 'website',
  published = '',
  cover = '',
  dev = false,
  noindex = false,
  cosmos = false,
}) {
  const prefix = '../'.repeat(depth || 0);
  const base = stripTrailingSlash(site.siteUrl || '');
  const fullTitle = documentTitle || (title ? `${title} · ${site.title}` : `${site.title}${site.subtitle ? ' · ' + site.subtitle : ''}`);
  const desc = description || site.description || '';
  let canonical = '';
  if (canonicalPath !== null && canonicalPath !== undefined && base) {
    canonical = canonicalPath ? `${base}/${rootPath(canonicalPath)}` : `${base}/`;
  }
  let ogImage = '';
  if (cover && base) {
    ogImage = /^https?:\/\//i.test(cover) ? cover : `${base}/${rootPath(cover)}`;
  }

  return `<!DOCTYPE html>
<html lang="${esc(site.language || 'zh-CN')}" data-page="${esc(active || (bodyClass.includes('post') ? 'post' : 'page'))}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="color-scheme" content="dark">
  <meta name="theme-color" content="#05070f">
  <title>${esc(fullTitle)}</title>
  <meta name="description" content="${esc(desc)}">
  <meta name="author" content="${esc(site.author || site.title)}">
  <meta property="og:type" content="${esc(type)}">
  <meta property="og:title" content="${esc(fullTitle)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:site_name" content="${esc(site.title)}">
  ${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ''}
  ${ogImage ? `<meta property="og:image" content="${esc(ogImage)}">` : ''}
  ${published ? `<meta property="article:published_time" content="${esc(published)}">` : ''}
  <meta name="twitter:card" content="summary_large_image">
  ${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
  ${noindex ? '<meta name="robots" content="noindex">' : ''}
  <script>try{if(localStorage.getItem('huyulu-view')==='simple')document.documentElement.classList.add('view-simple');}catch(e){}</script>
  <link rel="icon" type="image/svg+xml" href="${prefix}assets/favicon.svg">
  <link rel="alternate" type="application/rss+xml" title="${esc(site.title)} · RSS" href="${prefix}feed.xml">
  <link rel="stylesheet" href="${prefix}assets/styles.css">
  ${
    site.baiduTongjiId
      ? `<script>
/* 百度统计：只在正式网址上加载，本地预览（localhost / 127.0.0.1）不发送统计 */
(function () {
  var h = location.hostname;
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  if (!h || h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]' || /\\.local$/i.test(h)) return;
  window._hmt = window._hmt || [];
  var hm = document.createElement('script');
  hm.src = 'https://hm.baidu.com/hm.js?${esc(site.baiduTongjiId)}';
  hm.async = true;
  var first = document.getElementsByTagName('script')[0];
  if (first && first.parentNode) first.parentNode.insertBefore(hm, first);
  else document.head.appendChild(hm);
})();
</script>`
      : ''
  }
  ${cosmos ? `<script type="importmap">{"imports":{"three":"./${prefix}assets/vendor/three.module.min.js"}}</script>` : ''}
</head>
<body class="${esc(bodyClass)}" data-prefix="${prefix}">
  <div class="entrance-flash" aria-hidden="true"><span>不要恐慌</span></div>
  <a class="skip-link" href="#main">跳到正文</a>
  ${header(site, prefix, active)}
  ${content}
  ${cosmos ? '' : footer(site, prefix)}
  ${searchModal()}
  <script defer src="${prefix}assets/app.js"></script>
  <script defer src="${prefix}assets/visits.js"></script>
  ${
    dev
      ? `<script>(function(){try{var es=new EventSource('/__dev/events');es.addEventListener('reload',function(){location.reload()});es.addEventListener('build-error',function(e){console.error('实时预览构建失败',e.data||e)})}catch(e){}})();</script>`
      : ''
  }
</body>
</html>`;
}

/* ------------------------------- 板块面板内容 ------------------------------- */

function panelArticle(item) {
  const tags = (item.tags || []).map((tag) => `<span class="tile-tag">#${esc(tag)}</span>`).join('');
  return `
<li class="panel-post">
  <p class="panel-post-meta"><time datetime="${esc(item.date || '')}">${dotDate(item.date)}</time><span aria-hidden="true">/</span><span>约 ${esc(String(item.readingMinutes || 1))} 分钟</span></p>
  <h3 class="panel-post-title"><a href="posts/${esc(item.slug)}.html">${esc(item.title)}</a></h3>
  ${item.excerpt ? `<p class="panel-post-excerpt">${esc(item.excerpt)}</p>` : ''}
  ${tags ? `<div class="panel-post-tags">${tags}</div>` : ''}
</li>`;
}

function panelPhoto(item) {
  const src = assetUrl(item.src || '', '');
  if (!src) return '';
  const thumb = item.thumb ? assetUrl(item.thumb, '') : '';
  return `
<figure class="panel-photo">
  <a class="photo-link" href="${esc(src)}" target="_blank" rel="noopener" title="查看原图">
    <img src="${esc(thumb || src)}" alt="${esc(item.caption || '胡语录的照片')}" loading="lazy" decoding="async">
  </a>
  ${item.caption || item.date ? `<figcaption>${esc(item.caption || '')}${item.caption && item.date ? ' · ' : ''}${item.date ? `<time datetime="${esc(item.date)}">${dotDate(item.date)}</time>` : ''}</figcaption>` : ''}
</figure>`;
}

function panelAlbum(item) {
  const cover = assetUrl(item.cover || '', '');
  if (!cover) return '';
  const link = safeLink(item.link);
  const inner = `<img src="${esc(cover)}" alt="${esc([item.artist, item.title].filter(Boolean).join(' - ') || '专辑封面')}" loading="lazy" decoding="async">
    <div class="album-copy">
      ${item.title ? `<p class="album-title">${esc(item.title)}</p>` : ''}
      ${item.artist ? `<p class="album-artist">${esc(item.artist)}</p>` : ''}
    </div>`;
  return `
<li class="panel-album">
  ${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${inner}</a>` : inner}
</li>`;
}

function panelMedia(item) {
  const kind = item.type === 'video' ? 'video' : item.type === 'embed' ? 'embed' : 'audio';
  const title = item.title || (kind === 'audio' ? '未命名音频' : kind === 'video' ? '未命名视频' : '未命名播放器');
  const src = kind === 'embed' ? safeLink(item.src) : assetUrl(item.src, '');
  if (!src) return '';
  let player = '';
  if (kind === 'video') {
    const poster = item.poster ? ` poster="${esc(assetUrl(item.poster, ''))}"` : '';
    player = `<div class="media-frame"><video controls preload="metadata" playsinline${poster} src="${esc(src)}"></video></div>`;
  } else if (kind === 'embed') {
    player = `<div class="media-frame"><iframe src="${esc(src)}" title="${esc(title)}" loading="lazy" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="no-referrer"></iframe></div>`;
  } else {
    const cover = item.cover
      ? `<img class="media-cover" src="${esc(assetUrl(item.cover, ''))}" alt="" loading="lazy" decoding="async">`
      : '';
    player = `<div class="panel-audio">${cover}<audio controls preload="metadata" src="${esc(src)}"></audio></div>`;
  }
  const kindLabel = kind === 'video' ? '视频' : kind === 'embed' ? '播放' : '声音';
  return `
<li class="panel-media-item">
  <p class="panel-media-kicker"><span>${kindLabel}</span>${item.date ? `<time datetime="${esc(item.date)}">${dotDate(item.date)}</time>` : ''}</p>
  <h3 class="panel-media-title">${esc(title)}</h3>
  ${item.note ? `<p class="panel-media-note">${esc(item.note)}</p>` : ''}
  ${player}
</li>`;
}

function renderPanelView(planet, items = []) {
  const list = items.filter((item) => item.kind === planet.kind);
  const count = list.length;
  let body = '';
  if (!count) {
    body = `
<div class="panel-empty">
  <span class="panel-empty-glyph" aria-hidden="true">${planet.glyph}</span>
  <p class="panel-empty-line">${planet.empty}</p>
  <p class="panel-empty-small">这一格先空着。${planet.kind === 'article' ? '想写的时候，再打开它。' : '以后慢慢补。'}</p>
</div>`;
  } else if (planet.kind === 'article') {
    body = `<ul class="panel-posts">${list.map(panelArticle).join('')}</ul>`;
  } else if (planet.kind === 'photo') {
    body = `<div class="panel-photos">${list.map(panelPhoto).join('')}</div>`;
  } else if (planet.kind === 'album') {
    body = `<ul class="panel-albums">${list.map(panelAlbum).join('')}</ul>`;
  } else {
    body = `<ul class="panel-media">${list.map(panelMedia).join('')}</ul>`;
  }

  return `
<section class="panel-view" data-panel-view="${planet.kind}" aria-labelledby="panel-title-${planet.kind}" hidden>
  <header class="panel-head">
    <p class="panel-kicker">PLANET ${planet.num} <span aria-hidden="true">/</span> ${planet.en}</p>
    <h2 class="panel-title" id="panel-title-${planet.kind}">${planet.name}<span class="panel-title-count">${count ? `${count} ${planet.unit}` : '空着'}</span></h2>
    <p class="panel-sub">${planet.tagline}</p>
  </header>
  <div class="panel-body">
    ${body}
  </div>
</section>`;
}

/* ------------------------------- 简约博客视图 ------------------------------- */

const SIMPLE_ANCHORS = { article: 'words', photo: 'photos', album: 'albums', media: 'sound' };
const SIMPLE_EMPTY = {
  article: '还没有文章。写好的字会放在这里。',
  photo: '还没有照片。以后拍的会放在这里。',
  album: '还没有专辑。以后反复听的封面会排在这里。',
  media: '还没有声音。以后想放的歌和影像会在这里播放。',
};

function simpleArticle(item) {
  const tags = (item.tags || []).map((tag) => `<span class="simple-tag">#${esc(tag)}</span>`).join('');
  return `
<li class="simple-post">
  <article>
    <h3 class="simple-post-title"><a href="posts/${esc(item.slug)}.html">${esc(item.title)}</a></h3>
    <p class="simple-post-meta"><time datetime="${esc(item.date || '')}">${longDate(item.date)}</time><span aria-hidden="true">·</span><span>约 ${esc(String(item.readingMinutes || 1))} 分钟</span>${tags ? `<span class="simple-post-tags">${tags}</span>` : ''}</p>
    ${item.excerpt ? `<p class="simple-post-excerpt">${esc(item.excerpt)}</p>` : ''}
  </article>
</li>`;
}

function simplePhoto(item) {
  const src = assetUrl(item.src || '', '');
  if (!src) return '';
  const thumb = item.thumb ? assetUrl(item.thumb, '') : '';
  const caption = [item.caption, item.date ? dotDate(item.date) : ''].filter(Boolean).join(' · ');
  return `
<figure class="simple-photo">
  <a class="photo-link" href="${esc(src)}" target="_blank" rel="noopener" title="查看原图">
    <img src="${esc(thumb || src)}" alt="${esc(item.caption || item.alt || '胡语录的照片')}" loading="lazy" decoding="async">
  </a>
  ${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}
</figure>`;
}

function simpleAlbum(item) {
  const cover = assetUrl(item.cover || '', '');
  if (!cover) return '';
  const link = safeLink(item.link);
  const inner = `<img src="${esc(cover)}" alt="${esc([item.artist, item.title].filter(Boolean).join(' - ') || '专辑封面')}" loading="lazy" decoding="async">
    <div class="simple-album-copy">
      ${item.title ? `<p class="simple-album-title">${esc(item.title)}</p>` : ''}
      ${item.artist ? `<p class="simple-album-artist">${esc(item.artist)}</p>` : ''}
    </div>`;
  return `
<li class="simple-album">
  ${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${inner}</a>` : inner}
</li>`;
}

function simpleMedia(item) {
  const kind = item.type === 'video' ? 'video' : item.type === 'embed' ? 'embed' : 'audio';
  const title = item.title || (kind === 'audio' ? '未命名音频' : kind === 'video' ? '未命名视频' : '未命名播放器');
  const src = kind === 'embed' ? safeLink(item.src) : assetUrl(item.src, '');
  if (!src) return '';
  let player = '';
  if (kind === 'video') {
    const poster = item.poster ? ` poster="${esc(assetUrl(item.poster, ''))}"` : '';
    player = `<div class="simple-media-frame"><video controls preload="metadata" playsinline${poster} src="${esc(src)}"></video></div>`;
  } else if (kind === 'embed') {
    player = `<div class="simple-media-frame"><iframe src="${esc(src)}" title="${esc(title)}" loading="lazy" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="no-referrer"></iframe></div>`;
  } else {
    const cover = item.cover
      ? `<img class="simple-media-cover" src="${esc(assetUrl(item.cover, ''))}" alt="" loading="lazy" decoding="async">`
      : '';
    player = `<div class="simple-audio">${cover}<audio controls preload="metadata" src="${esc(src)}"></audio></div>`;
  }
  const kindLabel = kind === 'video' ? '视频' : kind === 'embed' ? '播放' : '声音';
  return `
<li class="simple-media-item">
  <p class="simple-media-kicker">${kindLabel}${item.date ? `<span aria-hidden="true">·</span><time datetime="${esc(item.date)}">${dotDate(item.date)}</time>` : ''}</p>
  <h3 class="simple-media-title">${esc(title)}</h3>
  ${item.note ? `<p class="simple-media-note">${esc(item.note)}</p>` : ''}
  ${player}
</li>`;
}

/* 当前月份的纸面日历：有文章的日期会变成可点的入口。 */
function renderSimpleCalendar(posts = []) {
  const pad = (n) => String(n).padStart(2, '0');
  let year;
  let month;
  let today;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date()).split('-').map(Number);
    [year, month, today] = parts;
  } catch (e) {
    const now = new Date();
    year = now.getFullYear();
    month = now.getMonth() + 1;
    today = now.getDate();
  }
  const monthPrefix = `${year}-${pad(month)}`;
  const todayIso = `${monthPrefix}-${pad(today)}`;
  const postDates = new Set(posts.map((post) => post.date).filter(Boolean));
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const leading = (firstDow + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = [];
  for (let i = 0; i < leading; i += 1) cells.push('<td class="is-blank" aria-hidden="true"></td>');
  for (let day = 1; day <= daysInMonth; day += 1) {
    const iso = `${monthPrefix}-${pad(day)}`;
    const classes = [iso === todayIso ? 'is-today' : '', postDates.has(iso) ? 'has-post' : ''].filter(Boolean).join(' ');
    const attr = classes ? ` class="${classes}"` : '';
    cells.push(postDates.has(iso) ? `<td${attr}><a href="#words" title="${iso} 有文章">${day}</a></td>` : `<td${attr}>${day}</td>`);
  }
  while (cells.length % 7 !== 0) cells.push('<td class="is-blank" aria-hidden="true"></td>');
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(`<tr>${cells.slice(i, i + 7).join('')}</tr>`);
  return `
<table class="simple-calendar">
  <caption>${year} 年 ${month} 月</caption>
  <thead><tr><th scope="col">一</th><th scope="col">二</th><th scope="col">三</th><th scope="col">四</th><th scope="col">五</th><th scope="col">六</th><th scope="col">日</th></tr></thead>
  <tbody>${rows.join('')}</tbody>
</table>`;
}

/* 侧栏归档：只有写过的月份才出现，不另做空页面。 */
function renderSimpleArchive(posts = []) {
  const months = new Map();
  for (const post of posts) {
    const key = String(post.date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(key)) continue;
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(post);
  }
  if (!months.size) {
    return '<p class="side-text side-text-quiet">还没有文章。写了第一篇，这里会自动按月排出来。</p>';
  }
  const rows = Array.from(months.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, list]) => {
      const [year, monthNumber] = key.split('-');
      return `<li><a href="#words">${year} 年 ${Number(monthNumber)} 月<span>${list.length} 篇</span></a></li>`;
    }).join('');
  return `<ul class="side-archive">${rows}</ul>`;
}

function renderSimpleHome({ site, items = [], posts = [] }) {
  const groups = Object.fromEntries(PLANETS.map((p) => [p.kind, []]));
  for (const item of items) {
    if (groups[item.kind]) groups[item.kind].push(item);
  }

  const indexLinks = PLANETS.map((p) => {
    const count = groups[p.kind].length;
    return `<a href="#${SIMPLE_ANCHORS[p.kind]}">${p.name}${count ? `<span>${count}</span>` : ''}</a>`;
  }).join('');
  const sections = PLANETS.map((p) => {
    const list = groups[p.kind];
    let body = '';
    if (!list.length) body = `<p class="simple-empty">${SIMPLE_EMPTY[p.kind]}</p>`;
    else if (p.kind === 'article') body = `<ul class="simple-posts">${list.map(simpleArticle).join('')}</ul>`;
    else if (p.kind === 'photo') body = `<div class="simple-photos">${list.map(simplePhoto).join('')}</div>`;
    else if (p.kind === 'album') body = `<ul class="simple-albums">${list.map(simpleAlbum).join('')}</ul>`;
    else body = `<ul class="simple-media">${list.map(simpleMedia).join('')}</ul>`;
    return `
<section class="simple-section" id="${SIMPLE_ANCHORS[p.kind]}" aria-labelledby="simple-title-${p.kind}">
  <header class="simple-section-head">
    <h2 id="simple-title-${p.kind}">${p.name}</h2>
    <span class="simple-count">${list.length ? `${list.length} ${p.unit}` : '还没有'}</span>
  </header>
  ${body}
</section>`;
  }).join('\n');

  const plainIntro = site.simpleIntro || site.intro || site.description || '';
  const sideNote = site.simpleNote || site.description || plainIntro;

  return `
<main id="simple-main" class="simple-main">
  <div class="simple-wrap">
    <header class="simple-intro">
      <h1 class="simple-title">${esc(site.title)}</h1>
      <p class="simple-overline">${esc(site.subtitle || '')}</p>
      <p class="simple-desc">${esc(plainIntro)}</p>
    </header>
    <nav class="simple-index" aria-label="首页分区">${indexLinks}</nav>
    <div class="blog-layout">
      <div class="blog-main">
        ${sections}
      </div>
      <aside class="blog-side" aria-label="侧栏">
        <section class="side-block">
          <h2 class="side-title">搜索</h2>
          <button class="side-search-btn" type="button" data-search-open aria-label="搜索文章">
            <span>搜文章…</span>${icons.search}
          </button>
        </section>
        <section class="side-block">
          <h2 class="side-title">这里是谁</h2>
          <p class="side-text">${esc(sideNote)}</p>
        </section>
        <section class="side-block">
          <h2 class="side-title">日子</h2>
          ${renderSimpleCalendar(posts)}
        </section>
        <section class="side-block">
          <h2 class="side-title">翻翻旧文章</h2>
          ${renderSimpleArchive(posts)}
        </section>
      </aside>
    </div>
  </div>
  ${footer(site, '')}
</main>`;
}

/* ------------------------------- 首页：小星系 ------------------------------- */

export function renderHome({ site, items = [], posts = [], counts = {} }) {
  const groups = Object.fromEntries(PLANETS.map((p) => [p.kind, []]));
  for (const item of items) {
    if (groups[item.kind]) groups[item.kind].push(item);
  }
  const realCounts = Object.fromEntries(PLANETS.map((p) => [p.kind, groups[p.kind].length]));

  const labels = PLANETS.map((p) => {
    const count = realCounts[p.kind];
    return `<button class="planet-label" type="button" data-planet-open="${p.kind}" data-planet-label="${p.kind}" aria-controls="orbit-panel" aria-expanded="false" aria-label="${p.name}，${count ? `${count} ${p.unit}` : '还空着'}，打开板块">
      <span class="planet-label-dot" aria-hidden="true"></span>
      <span class="planet-label-num">${p.num}</span>
      <span class="planet-label-name">${p.name}</span>
      <span class="planet-label-count">${count ? `${count} ${p.unit}` : '空着'}</span>
    </button>`;
  }).join('\n      ');

  const indexButtons = PLANETS.map((p) => {
    const count = realCounts[p.kind];
    return `<button class="orbit-btn" type="button" data-planet-open="${p.kind}" aria-controls="orbit-panel" aria-expanded="false">
        <span class="orbit-btn-num" aria-hidden="true">${p.num}</span>
        <span class="orbit-btn-name">${p.name}</span>
        <span class="orbit-btn-count">${count ? `${count} ${p.unit}` : '空着'}</span>
      </button>`;
  }).join('\n      ');

  const views = PLANETS.map((p) => renderPanelView(p, items)).join('\n');
  const total = items.length;
  const year = new Date().getFullYear();

  const content = `
<main id="main" class="cosmos-main">
  <section class="cosmos" aria-label="${esc(site.title)} 的小星系">
    <div class="cosmos-sky" aria-hidden="true"></div>
    <canvas id="cosmos-canvas" aria-hidden="true"></canvas>
    <div class="cosmos-fallback" aria-hidden="true">
      <span class="fallback-orbit fallback-orbit-1"></span>
      <span class="fallback-orbit fallback-orbit-2"></span>
      <span class="fallback-orbit fallback-orbit-3"></span>
      <span class="fallback-orbit fallback-orbit-4"></span>
      <span class="fallback-sun"></span>
      <span class="fallback-planet fallback-planet-1"></span>
      <span class="fallback-planet fallback-planet-2"></span>
      <span class="fallback-planet fallback-planet-3"></span>
      <span class="fallback-planet fallback-planet-4"></span>
    </div>
    <div class="orbit-labels">
      ${labels}
    </div>
    <p class="cosmos-loading" data-cosmos-loading>正在点亮星系…</p>
  </section>

  <div class="cosmos-ui">
    <div class="wrap-wide cosmos-ui-inner">
      <div class="hero-copy">
        <p class="hero-kicker"><span class="kicker-dot" aria-hidden="true"></span><span>Don't Panic</span><span class="kicker-slash" aria-hidden="true">/</span><span>42</span></p>
        <h1 class="hero-title">${esc(site.title)}</h1>
        <p class="hero-sub">${esc(site.subtitle || '')}</p>
        <p class="hero-desc">${esc(site.intro || site.description || '')}</p>
        <p class="hero-tip">别慌，随便点一颗行星。</p>
      </div>
      <div class="cosmos-bottom">
        <nav class="orbit-index" aria-label="星系板块">
      ${indexButtons}
        </nav>
        <div class="cosmos-hint">
          <span class="hint-desktop">拖动旋转 · 滚轮缩放 · 点击行星</span>
          <span class="hint-touch">单指旋转 · 双指缩放 · 点按行星</span>
          <span class="cosmos-copy">© ${year} ${esc(site.title)} <span aria-hidden="true">·</span> ${esc(site.subtitle || '')}<span class="cosmos-views" data-visit-box hidden> <span aria-hidden="true">·</span> 访问 <span data-visit="site_pv">—</span> 次 · 访客 <span data-visit="site_uv">—</span> 人</span></span>
        </div>
      </div>
    </div>
  </div>

  <div class="panel-backdrop" data-panel-backdrop></div>
  <aside class="orbit-panel" id="orbit-panel" data-panel aria-label="星系板块" aria-hidden="true">
    <button class="panel-close" type="button" data-panel-close aria-label="关闭板块面板">${icons.close}</button>
    <div class="panel-scroll" data-panel-scroll>
      ${views}
    </div>
    <div class="panel-foot" aria-hidden="true"><span>GUIDE TO THE GALAXY</span><span>${total ? `${total} 条内容` : "DON'T PANIC"}</span></div>
  </aside>
</main>`;

  return layout({
    site,
    documentTitle: `${site.title} · ${site.subtitle || ''}`,
    description: site.description,
    content: `${content}\n${renderSimpleHome({ site, items, posts })}`,
    bodyClass: 'cosmos-home',
    active: 'home',
    canonicalPath: '',
    cosmos: true,
  });
}

/* ------------------------------- 关于页 ------------------------------- */

export function renderAbout({ site, about }) {
  const content = `
<main id="main" class="plain-page">
  <article class="wrap-narrow plain-article">
    <header class="plain-head">
      <p class="plain-kicker">ABOUT <span aria-hidden="true">/</span> 关于</p>
      <h1 class="plain-title">${esc(about.title || '关于')}</h1>
      ${about.description ? `<p class="plain-desc">${esc(about.description)}</p>` : ''}
    </header>
    <div class="prose">${about.html}</div>
    <p class="back-line"><a class="text-link" href="index.html"><span class="only-cosmos">← 回星系</span><span class="only-simple">← 回首页</span></a></p>
  </article>
</main>`;

  return layout({
    site,
    title: about.title || '关于',
    description: about.description || site.description,
    content,
    active: 'about',
    canonicalPath: 'about.html',
  });
}

/* ------------------------------- 文章页 ------------------------------- */

export function renderPost({ site, post, prefix = '../' }) {
  const tags = (post.tags || []).map((tag) => `<span class="tile-tag">#${esc(tag)}</span>`).join('');
  const cover = post.cover
    ? `<figure class="post-cover"><img src="${esc(assetUrl(post.cover, prefix))}" alt="${esc(post.coverAlt || post.title)}" decoding="async"></figure>`
    : '';

  const content = `
<main id="main" class="post-page">
  <article class="wrap-narrow post">
    <p class="post-back"><a class="back-link" href="${prefix}index.html"><span class="only-cosmos">← 回星系</span><span class="only-simple">← 回首页</span></a></p>
    <header class="post-head">
      <p class="post-kicker">胡语录 <span aria-hidden="true">/</span> 文字行星</p>
      <h1 class="post-title">${esc(post.title)}</h1>
      <p class="post-meta"><time datetime="${esc(post.date)}">${longDate(post.date)}</time><span aria-hidden="true">/</span><span>约 ${esc(String(post.readingMinutes || 1))} 分钟</span><span class="post-views" data-visit-box hidden><span aria-hidden="true">/</span><span>阅读 <span data-visit="page_pv">—</span> 次</span></span>${tags ? `<span class="post-tags">${tags}</span>` : ''}</p>
    </header>
    ${cover}
    <div class="prose">
${post.html}
    </div>
    <footer class="post-foot">
      <p class="post-end" aria-hidden="true">· 完 ·</p>
      <div class="post-actions">
        <a class="text-link" href="${prefix}index.html"><span class="only-cosmos">← 回星系</span><span class="only-simple">← 回首页</span></a>
        <button class="text-btn" type="button" data-copy-link>复制文章链接</button>
      </div>
    </footer>
  </article>
</main>`;

  return layout({
    site,
    title: post.title,
    description: post.excerpt,
    content,
    active: '',
    depth: 1,
    canonicalPath: `posts/${post.slug}.html`,
    type: 'article',
    published: post.date,
    cover: post.cover || '',
  });
}

/* ------------------------------- 404 ------------------------------- */

export function renderNotFound({ site }) {
  const content = `
<main id="main" class="plain-page not-found">
  <div class="wrap-narrow">
    <p class="nf-code" aria-hidden="true">404</p>
    <h1 class="nf-title">这里没有东西</h1>
    <p class="plain-desc">地址可能写错了，或者这一格还没贴上来。</p>
    <p class="back-line"><a class="text-link" href="index.html"><span class="only-cosmos">← 回星系</span><span class="only-simple">← 回首页</span></a></p>
  </div>
</main>`;

  return layout({
    site,
    title: '页面没找到',
    description: '404 · 页面未找到',
    content,
    active: '',
    canonicalPath: null,
    noindex: true,
  });
}
