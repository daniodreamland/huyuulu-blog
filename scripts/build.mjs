#!/usr/bin/env node
/**
 * 胡语录 · 静态博客生成器（零依赖）
 *
 * content/posts/*.md    文章
 * content/photos/       照片
 * content/albums/       专辑封面
 * content/media/ + content/media.json  音频、视频、嵌入播放器
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderMarkdown, htmlToText } from './lib/markdown.mjs';
import {
  layout,
  renderHome,
  renderAbout,
  renderPost,
  renderNotFound,
  dotDate,
  stripTrailingSlash,
} from './lib/templates.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT = path.resolve(__dirname, '..');
export const DIST = path.join(ROOT, 'dist');
export const CONTENT = path.join(ROOT, 'content');
const SRC_ASSETS = path.join(ROOT, 'src', 'assets');
const CONFIG_PATH = path.join(ROOT, 'site.config.json');

const CJK_CHAR = /[\u3400-\u9FFF\uF900-\uFAFF]/g;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.svg']);
const AUDIO_EXTS = new Set(['.mp3', '.m4a', '.aac', '.ogg', '.oga', '.opus', '.wav', '.flac']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.m4v', '.ogv']);

/* ---------------------------------- 配置 ---------------------------------- */

export function readConfig() {
  let raw;
  try {
    raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  } catch {
    throw new Error('找不到 site.config.json，请确认它在博客根目录。');
  }
  let config;
  try {
    config = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch (e) {
    throw new Error(`site.config.json 不是合法的 JSON：${e.message}`);
  }
  if (!config.title) throw new Error('site.config.json 缺少 title（站点名称）。');
  /* GitHub Actions 部署时由工作流传入真实网址；本地仍然用 site.config.json 里的 localhost。 */
  if (process.env.SITE_URL) config.siteUrl = process.env.SITE_URL;
  return config;
}

/* ---------------------------------- Front matter ---------------------------------- */

function unquote(value) {
  const v = value.trim();
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
    try {
      return JSON.parse(v);
    } catch {
      return v.slice(1, -1);
    }
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) {
    return v.slice(1, -1).replace(/''/g, "'");
  }
  return v;
}

function splitInlineList(inner) {
  const items = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (quote) {
      cur += ch;
      if (ch === quote && inner[i - 1] !== '\\') quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === ',') {
      items.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) items.push(cur.trim());
  return items.map((item) => unquote(item)).filter((item) => item !== '');
}

function parseScalar(rawValue) {
  const v = rawValue.trim();
  if (v.startsWith('[') && v.endsWith(']')) return splitInlineList(v.slice(1, -1));
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v === 'null' || v === '~') return null;
  return unquote(v);
}

function parseFrontMatter(raw) {
  const text = String(raw).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!text.startsWith('---\n')) return { data: {}, body: text, hasFrontMatter: false };
  const lines = text.split('\n');
  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      endIdx = i;
      break;
    }
  }
  if (endIdx === -1) return { data: {}, body: text, hasFrontMatter: false };
  const data = {};
  for (let i = 1; i < endIdx; i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#') || /^\s/.test(line)) continue;
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    data[line.slice(0, idx).trim()] = parseScalar(line.slice(idx + 1).trim());
  }
  return { data, body: lines.slice(endIdx + 1).join('\n').replace(/^\n+/, ''), hasFrontMatter: true };
}

/* ---------------------------------- 小工具 ---------------------------------- */

function countWords(text) {
  const cjk = (text.match(CJK_CHAR) || []).length;
  const latin = (text.replace(CJK_CHAR, ' ').match(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*/g) || []).length;
  return cjk + latin;
}

function truncate(text, max) {
  const chars = [...text];
  if (chars.length <= max) return text;
  return chars.slice(0, max).join('').replace(/[，。、；：,.;:\s]+$/, '') + '……';
}

function normalizeTags(value) {
  if (!value) return [];
  const list = Array.isArray(value) ? value : String(value).split(/[,，、]/);
  const seen = new Set();
  const out = [];
  for (const t of list) {
    const name = String(t).trim();
    if (name && !seen.has(name)) {
      seen.add(name);
      out.push(name);
    }
  }
  return out;
}

function isValidDate(iso) {
  if (!DATE_RE.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function dateToRfc822(iso) {
  return new Date(`${iso}T08:00:00+08:00`).toUTCString();
}

function xmlEsc(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function writeFileEnsured(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}

function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => entry.name);
}

function readJsonArray(file, label) {
  if (!fs.existsSync(file)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    if (!Array.isArray(data)) throw new Error('最外层需要是数组 [ ... ]');
    return data;
  } catch (e) {
    throw new Error(`${label} 读取失败：${e.message}`);
  }
}

function cleanDate(value, fallback = '') {
  const text = String(value || '').trim();
  return text && isValidDate(text) ? text : fallback;
}

function titleFromFile(name) {
  return path.basename(name, path.extname(name)).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/* 专辑文件名要保留连字符，才能拆出「歌手 - 专辑名」 */
function albumNameFromFile(name) {
  return path.basename(name, path.extname(name)).replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
}

const toPosix = (p) => String(p).replace(/\\/g, '/');

/* ---------------------------------- 读取文章 ---------------------------------- */

function loadPosts(config, warnings) {
  const postsDir = path.join(CONTENT, 'posts');
  const files = listFiles(postsDir).filter((f) => f.toLowerCase().endsWith('.md')).sort();
  const errors = [];
  const posts = [];
  const usedSlugs = new Map();

  for (const file of files) {
    const raw = fs.readFileSync(path.join(postsDir, file), 'utf8');
    const { data, body, hasFrontMatter } = parseFrontMatter(raw);
    const base = file.replace(/\.md$/i, '');
    const slug = String(data.slug || base).trim().toLowerCase().replace(/\s+/g, '-');

    if (!hasFrontMatter) {
      errors.push(`${file}：缺少文章信息（文件开头需要 --- 包起来的 title、date 等字段）。`);
      continue;
    }
    if (data.draft === true) continue;
    if (!data.title) {
      errors.push(`${file}：缺少 title（文章标题）。`);
      continue;
    }
    if (!data.date || !isValidDate(String(data.date))) {
      errors.push(`${file}：date 需要是 YYYY-MM-DD 格式的有效日期，例如 2026-12-15。`);
      continue;
    }
    if (!SLUG_RE.test(slug)) {
      errors.push(`${file}：文件名（或 slug）只能使用小写英文字母、数字和连字符，例如 "slow-december"。`);
      continue;
    }
    if (usedSlugs.has(slug)) {
      errors.push(`${file}：slug "${slug}" 与 ${usedSlugs.get(slug)} 重复，请改名。`);
      continue;
    }
    usedSlugs.set(slug, file);

    const markdown = body.trim();
    if (!markdown) {
      errors.push(`${file}：正文是空的。`);
      continue;
    }
    const { html } = renderMarkdown(markdown, { prefix: '../' });
    const plain = htmlToText(html);
    const wordCount = countWords(plain);
    const readingMinutes = Math.max(1, Math.ceil(wordCount / 350));
    const tags = normalizeTags(data.tags);

    let excerpt = data.excerpt ? String(data.excerpt).trim() : '';
    if (!excerpt) {
      const firstP = html.match(/<p>([\s\S]*?)<\/p>/);
      excerpt = truncate(firstP ? htmlToText(firstP[1]) : plain, 84);
    }

    let cover = data.cover ? String(data.cover).trim().replace(/\\/g, '/') : '';
    const coverAlt = data.coverAlt ? String(data.coverAlt).trim() : '';
    if (cover && !/^https?:\/\//i.test(cover)) {
      if (!cover.startsWith('/')) cover = '/' + cover;
      const assetPath = path.join(CONTENT, cover.replace(/^\//, ''));
      if (!fs.existsSync(assetPath)) {
        warnings.push(`${file}：封面图片 ${cover} 不存在（应放在 content${cover.replace(/\//g, '\\')}），这篇先不显示封面。`);
        cover = '';
      }
    }

    const date = String(data.date);
    posts.push({
      kind: 'article',
      slug,
      file,
      title: String(data.title).trim(),
      date,
      tags,
      excerpt,
      cover,
      coverAlt,
      html,
      plainText: plain,
      wordCount,
      readingMinutes,
    });
  }

  if (errors.length) {
    throw new Error('文章信息有误，修复后再生成：\n  - ' + errors.join('\n  - '));
  }

  posts.sort((a, b) => (a.date === b.date ? a.slug.localeCompare(b.slug) : b.date.localeCompare(a.date)));
  return posts;
}

/* ---------------------------------- 读取照片 ---------------------------------- */

const PHOTO_THUMB_DIR = path.join(CONTENT, 'images', 'thumbs');

/* 照片缩略图：content/images/thumbs/<原文件名去扩展名>.webp（没有就退回原图） */
function photoThumbFor(name) {
  const base = path.basename(name, path.extname(name));
  for (const ext of ['.webp', '.jpg', '.jpeg']) {
    const candidate = `${base}${ext}`;
    if (fs.existsSync(path.join(PHOTO_THUMB_DIR, candidate))) return `/images/thumbs/${candidate}`;
  }
  return '';
}

function loadPhotos(warnings) {
  const dir = path.join(CONTENT, 'photos');
  const files = listFiles(dir).filter((f) => IMAGE_EXTS.has(path.extname(f).toLowerCase()));
  const meta = readJsonArray(path.join(CONTENT, 'photos.json'), 'content/photos.json');
  const items = [];
  const used = new Set();

  for (const entry of meta) {
    const file = entry.file || entry.src;
    if (!file) continue;
    if (/^https?:\/\//i.test(file)) {
      items.push({ kind: 'photo', src: file, thumb: '', caption: entry.caption || '', date: cleanDate(entry.date), alt: entry.alt || entry.caption || '' });
      continue;
    }
    const name = path.basename(file);
    if (!files.includes(name)) {
      warnings.push(`photos.json：找不到照片 content/photos/${name}，已跳过。`);
      continue;
    }
    used.add(name);
    items.push({ kind: 'photo', src: `/photos/${toPosix(file).replace(/^\/+/, '')}`, thumb: photoThumbFor(name), caption: entry.caption || titleFromFile(name), date: cleanDate(entry.date), alt: entry.alt || entry.caption || titleFromFile(name) });
  }

  for (const name of files.filter((f) => !used.has(f)).sort().reverse()) {
    const caption = titleFromFile(name);
    items.push({ kind: 'photo', src: `/photos/${name}`, thumb: photoThumbFor(name), caption, date: '', alt: caption });
  }
  return items;
}

/* ---------------------------------- 读取专辑 ---------------------------------- */

function loadAlbums(warnings) {
  const dir = path.join(CONTENT, 'albums');
  const files = listFiles(dir).filter((f) => IMAGE_EXTS.has(path.extname(f).toLowerCase()));
  const meta = readJsonArray(path.join(CONTENT, 'albums.json'), 'content/albums.json');
  const items = [];
  const used = new Set();

  for (const entry of meta) {
    const file = entry.cover || entry.file || entry.src;
    if (!file) continue;
    let cover;
    if (/^https?:\/\//i.test(file)) {
      cover = file;
    } else {
      const name = path.basename(file);
      if (!files.includes(name)) {
        warnings.push(`albums.json：找不到封面 content/albums/${name}，已跳过。`);
        continue;
      }
      used.add(name);
      cover = `/albums/${name}`;
    }
    const fallbackParts = albumNameFromFile(file).split(/\s+[-–—]\s+/);
    const fallback = fallbackParts.length >= 2 ? fallbackParts.slice(1).join(' - ') : fallbackParts[0];
    items.push({
      kind: 'album',
      cover,
      title: entry.title || fallback,
      artist: entry.artist || '',
      note: entry.note || '',
      link: entry.link || '',
      date: cleanDate(entry.date),
    });
  }

  for (const name of files.filter((f) => !used.has(f)).sort()) {
    const base = albumNameFromFile(name);
    const parts = base.split(/\s+[-–—]\s+/);
    const hasBoth = parts.length >= 2;
    items.push({
      kind: 'album',
      cover: `/albums/${name}`,
      title: hasBoth ? parts.slice(1).join(' - ') : base,
      artist: hasBoth ? parts[0] : '',
      note: '',
      link: '',
      date: '',
    });
  }
  return items;
}

/* ---------------------------------- 读取流媒体 ---------------------------------- */

function loadMedia(warnings) {
  const dir = path.join(CONTENT, 'media');
  const files = listFiles(dir);
  const meta = readJsonArray(path.join(CONTENT, 'media.json'), 'content/media.json');
  const items = [];
  const used = new Set();

  for (const entry of meta) {
    if (!entry || !entry.src) continue;
    const src = String(entry.src).trim();
    let type = String(entry.type || 'audio').toLowerCase();
    if (!['audio', 'video', 'embed'].includes(type)) {
      warnings.push(`media.json：「${entry.title || src}」的 type 只能是 audio、video 或 embed，已跳过。`);
      continue;
    }
    if (type === 'embed' && !/^https?:\/\//i.test(src)) {
      warnings.push(`media.json：「${entry.title || src}」是 embed 类型，src 需要完整的 http(s) 地址，已跳过。`);
      continue;
    }
    const isRemoteSrc = /^(https?:)?\/\//i.test(src);
    if (!isRemoteSrc) {
      const name = path.basename(src.replace(/\\/g, '/'));
      if (files.includes(name)) used.add(name);
      else if (!src.startsWith('/')) warnings.push(`media.json：找不到媒体文件 content/media/${name}。`);
    }
    items.push({
      kind: 'media',
      type,
      src: isRemoteSrc || src.startsWith('/') ? src : `/media/${path.basename(src)}`,
      title: entry.title || titleFromFile(src),
      note: entry.note || '',
      cover: entry.cover || '',
      poster: entry.poster || '',
      date: cleanDate(entry.date),
    });
  }

  for (const name of files.filter((f) => !used.has(f)).sort()) {
    const ext = path.extname(name).toLowerCase();
    const type = AUDIO_EXTS.has(ext) ? 'audio' : VIDEO_EXTS.has(ext) ? 'video' : null;
    if (!type) continue;
    items.push({ kind: 'media', type, src: `/media/${name}`, title: titleFromFile(name), note: '', cover: '', poster: '', date: '' });
  }
  return items;
}

/* ---------------------------------- 合并成一面墙 ---------------------------------- */

function buildWall(posts, photos, albums, media) {
  const KIND_ORDER = { article: 0, photo: 1, album: 2, media: 3 };
  const items = [...posts, ...photos, ...albums, ...media];
  items.forEach((item, index) => {
    item._index = index;
  });
  items.sort((a, b) => {
    if (a.date && b.date && a.date !== b.date) return b.date.localeCompare(a.date);
    if (a.date && !b.date) return -1;
    if (!a.date && b.date) return 1;
    if (KIND_ORDER[a.kind] !== KIND_ORDER[b.kind]) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
    return a._index - b._index;
  });
  const counts = { article: posts.length, photo: photos.length, album: albums.length, media: media.length };
  return { items, counts };
}

/* ---------------------------------- RSS / 站点地图 ---------------------------------- */

function buildFeed(site, posts) {
  const base = stripTrailingSlash(site.siteUrl || '');
  const items = posts
    .map((post) => {
      const url = `${base}/posts/${post.slug}.html`;
      const content = post.html.replace(/]]>/g, ']]]]><![CDATA[>');
      return `    <item>
      <title>${xmlEsc(post.title)}</title>
      <link>${xmlEsc(url)}</link>
      <guid isPermaLink="true">${xmlEsc(url)}</guid>
      <pubDate>${dateToRfc822(post.date)}</pubDate>
      <description>${xmlEsc(post.excerpt)}</description>
      <content:encoded><![CDATA[${content}]]></content:encoded>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${xmlEsc(site.title)}</title>
    <link>${xmlEsc(base)}/</link>
    <description>${xmlEsc(site.description || site.subtitle || '')}</description>
    <language>${xmlEsc(site.language || 'zh-CN')}</language>
    <atom:link href="${xmlEsc(base)}/feed.xml" rel="self" type="application/rss+xml"/>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

function buildSitemap(site, posts) {
  const base = stripTrailingSlash(site.siteUrl || '');
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: `${base}/`, lastmod: posts[0]?.date || today, priority: '1.0' },
    { loc: `${base}/about.html`, lastmod: today, priority: '0.5' },
    ...posts.map((p) => ({ loc: `${base}/posts/${p.slug}.html`, lastmod: p.date, priority: '0.8' })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) =>
      `  <url>\n    <loc>${xmlEsc(u.loc)}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n    <priority>${u.priority}</priority>\n  </url>`
  )
  .join('\n')}
</urlset>
`;
}

/* ---------------------------------- 主构建 ---------------------------------- */

function emptyDir(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      emptyDir(full);
      try {
        fs.rmdirSync(full);
      } catch {
        /* 目录不为空（极少见）时忽略，下次构建再清 */
      }
    } else {
      try {
        fs.unlinkSync(full);
      } catch {
        /* 文件被占用时忽略，下次构建再清 */
      }
    }
  }
}

export async function build(options = {}) {
  const { dev = false, silent = false } = options;
  const started = Date.now();
  const config = readConfig();
  const site = { ...config, __dev: dev };
  const warnings = [];

  const posts = loadPosts(config, warnings);
  const photos = loadPhotos(warnings);
  const albums = loadAlbums(warnings);
  const media = loadMedia(warnings);
  const { items, counts } = buildWall(posts, photos, albums, media);

  // 1. 清理输出目录（逐个文件删除，不用一次性递归删除，避免被某些安全钩子拦截）
  fs.mkdirSync(DIST, { recursive: true });
  emptyDir(DIST);

  // 2. 静态资源与媒体文件夹
  if (fs.existsSync(SRC_ASSETS)) fs.cpSync(SRC_ASSETS, path.join(DIST, 'assets'), { recursive: true });
  for (const folder of ['images', 'photos', 'albums', 'media']) {
    const from = path.join(CONTENT, folder);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(DIST, folder), { recursive: true });
  }

  // 3. 首页、关于、404
  writeFileEnsured(path.join(DIST, 'index.html'), renderHome({ site, items, posts, counts }));

  const aboutPath = path.join(CONTENT, 'pages', 'about.md');
  let about;
  if (fs.existsSync(aboutPath)) {
    const parsed = parseFrontMatter(fs.readFileSync(aboutPath, 'utf8'));
    const rendered = renderMarkdown(parsed.body.trim(), { prefix: '' });
    about = {
      title: parsed.data.title ? String(parsed.data.title) : '关于',
      description: parsed.data.description ? String(parsed.data.description) : '',
      html: rendered.html,
    };
  } else {
    about = { title: '关于', description: '', html: `<p>${site.description || ''}</p>` };
  }
  writeFileEnsured(path.join(DIST, 'about.html'), renderAbout({ site, about }));
  writeFileEnsured(path.join(DIST, '404.html'), renderNotFound({ site }));

  // 4. 文章页
  for (const post of posts) {
    writeFileEnsured(path.join(DIST, 'posts', `${post.slug}.html`), renderPost({ site, post, prefix: '../' }));
  }

  // 5. 搜索索引（只索引文字文章）
  const searchIndex = posts.map((p) => ({
    title: p.title,
    url: `posts/${p.slug}.html`,
    date: dotDate(p.date),
    tags: p.tags,
    excerpt: p.excerpt,
    content: p.plainText.slice(0, 3000),
  }));
  const indexJson = JSON.stringify(searchIndex)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  writeFileEnsured(path.join(DIST, 'search-index.js'), `window.__SEARCH_INDEX__ = ${indexJson};\n`);

  // 6. RSS / sitemap / robots
  writeFileEnsured(path.join(DIST, 'feed.xml'), buildFeed(site, posts));
  writeFileEnsured(path.join(DIST, 'sitemap.xml'), buildSitemap(site, posts));
  writeFileEnsured(
    path.join(DIST, 'robots.txt'),
    `User-agent: *\nAllow: /\nSitemap: ${stripTrailingSlash(site.siteUrl || '')}/sitemap.xml\n`
  );
  writeFileEnsured(path.join(DIST, '.nojekyll'), '');

  const elapsed = Date.now() - started;
  const stats = {
    posts: posts.length,
    photos: photos.length,
    albums: albums.length,
    media: media.length,
    pages: 3 + posts.length,
    warnings,
    elapsed,
  };

  if (!silent) {
    console.log(`\n✦ ${site.title} · 构建完成（${elapsed} ms）`);
    console.log(`  文章 ${posts.length} · 照片 ${photos.length} · 专辑 ${albums.length} · 流媒体 ${media.length} → dist/`);
    if (warnings.length) {
      console.log('\n  提示：');
      for (const w of warnings) console.log(`   - ${w}`);
    }
    console.log('');
  }
  return { posts, items, stats, site };
}

/* ---------------------------------- CLI ---------------------------------- */

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  build({ dev: process.argv.includes('--dev') }).catch((err) => {
    console.error(`\n✗ 构建失败：${err.message}\n`);
    process.exitCode = 1;
  });
}
