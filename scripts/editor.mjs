#!/usr/bin/env node
/**
 * 胡语录 · 本地编辑台（零依赖）
 *
 *   node scripts/editor.mjs            启动编辑台与网站预览
 *   node scripts/editor.mjs --open     启动后弹出一个像桌面程序一样的窗口
 *   node scripts/editor.mjs --port=4400
 *
 * 编辑台只监听 127.0.0.1，所有改动直接写进 content/ 与 site.config.json，
 * 每次保存后自动运行 scripts/build.mjs 重新生成 dist/。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { build, ROOT, DIST, CONTENT, readConfig } from './build.mjs';
import { renderMarkdown } from './lib/markdown.mjs';
import { createStaticServer, listenWithFallback, openBrowser, MIME_TYPES } from './lib/http-utils.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const EDITOR_DIR = path.join(ROOT, 'editor');
const ASSETS_DIR = path.join(ROOT, 'src', 'assets');
const CONFIG_PATH = path.join(ROOT, 'site.config.json');
const ABOUT_PATH = path.join(CONTENT, 'pages', 'about.md');
const HOST = '127.0.0.1';
const MAX_JSON = 4 * 1024 * 1024;
const MAX_UPLOAD = 300 * 1024 * 1024;

const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.svg']);
const AUDIO_EXTS = new Set(['.mp3', '.m4a', '.aac', '.ogg', '.oga', '.opus', '.wav', '.flac']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.m4v', '.ogv']);
const MEDIA_EXTS = new Set([...AUDIO_EXTS, ...VIDEO_EXTS]);
const UPLOAD_RULES = {
  images: IMAGE_EXTS,
  thumbs: IMAGE_EXTS,
  photos: IMAGE_EXTS,
  albums: IMAGE_EXTS,
  media: MEDIA_EXTS,
};

function uploadDirFor(key) {
  return key === 'thumbs' ? path.join(CONTENT, 'images', 'thumbs') : path.join(CONTENT, key);
}

/* 删掉照片时，顺手删掉 content/images/thumbs/ 下对应的缩略图（存在才删） */
function removePhotoThumbs(name) {
  const base = path.basename(String(name || ''), path.extname(String(name || '')));
  for (const ext of ['.webp', '.jpg', '.jpeg']) {
    const thumb = path.join(CONTENT, 'images', 'thumbs', base + ext);
    try {
      if (fs.existsSync(thumb)) fs.unlinkSync(thumb);
    } catch {
      /* 删不掉就留着，不影响构建 */
    }
  }
}
const EXTRA_MIME = {
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.m4v': 'video/mp4',
  '.ogv': 'video/ogg',
  '.md': 'text/markdown; charset=utf-8',
};

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

let previewBase = '';
let buildState = { ok: true, message: '', stats: null, at: Date.now() };
let buildQueue = Promise.resolve();

/* ---------------------------------- 小工具 ---------------------------------- */

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function sendJson(res, status, data) {
  const body = Buffer.from(JSON.stringify(data), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readBody(req, limit = MAX_JSON) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(httpError(413, '提交的内容太大了。'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const buf = await readBody(req);
  const text = buf.toString('utf8').trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw httpError(400, '提交的数据不是合法的 JSON。');
  }
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function oneLine(value) {
  return String(value ?? '')
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isValidDate(iso) {
  if (!DATE_RE.test(String(iso || ''))) return false;
  const [y, m, d] = String(iso).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function cleanDate(value) {
  return isValidDate(value) ? String(value) : '';
}

function normalizeTags(value) {
  if (!value) return [];
  const list = Array.isArray(value) ? value : String(value).split(/[,，、]/);
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const name = oneLine(raw);
    if (name && !seen.has(name)) {
      seen.add(name);
      out.push(name);
    }
  }
  return out;
}

function titleFromFile(name) {
  return path
    .basename(String(name), path.extname(String(name)))
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeFilename(raw) {
  let name = String(raw || '').normalize('NFC').replace(/\\/g, '/');
  name = path.posix.basename(name);
  name = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/^\.+/, '').replace(/[. ]+$/g, '').trim();
  if (!name) name = 'file';
  if (name.length > 120) {
    const ext = path.extname(name);
    name = name.slice(0, Math.max(1, 120 - ext.length)) + ext;
  }
  return name;
}

function listFiles(dir, exts) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.') && (!exts || exts.has(path.extname(entry.name).toLowerCase())))
    .map((entry) => entry.name);
}

function readJsonArrayReporting(file, warnings, label) {
  if (!fs.existsSync(file)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    if (!Array.isArray(data)) throw new Error('最外层需要是数组 [ ... ]');
    return data;
  } catch (err) {
    warnings.push(`${label} 解析失败：${err.message}（已按空列表处理，保存一次就会重写）`);
    return [];
  }
}

function writeJsonFile(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

/* ---------------------------------- front matter ---------------------------------- */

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

const q = (value) => JSON.stringify(String(value ?? ''));

function serializePost(post) {
  const lines = ['---'];
  lines.push(`title: ${q(oneLine(post.title))}`);
  lines.push(`date: ${q(String(post.date || ''))}`);
  if (post.slugField) lines.push(`slug: ${q(post.slugField)}`);
  if (post.tags && post.tags.length) lines.push(`tags: [${post.tags.map((t) => q(oneLine(t))).join(', ')}]`);
  if (oneLine(post.excerpt)) lines.push(`excerpt: ${q(oneLine(post.excerpt))}`);
  if (post.cover) lines.push(`cover: ${q(String(post.cover).trim())}`);
  if (post.coverAlt) lines.push(`coverAlt: ${q(oneLine(post.coverAlt))}`);
  if (post.draft) lines.push('draft: true');
  lines.push('---', '', String(post.body || '').replace(/\r\n?/g, '\n').trim(), '');
  return lines.join('\n');
}

function serializeAbout(about) {
  const lines = ['---'];
  if (oneLine(about.title)) lines.push(`title: ${q(oneLine(about.title))}`);
  if (oneLine(about.description)) lines.push(`description: ${q(oneLine(about.description))}`);
  lines.push('---', '', String(about.body || '').replace(/\r\n?/g, '\n').trim(), '');
  return lines.join('\n');
}

/* ---------------------------------- 读取状态 ---------------------------------- */

function readConfigRaw() {
  let raw;
  try {
    raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  } catch {
    return { config: null, error: '找不到 site.config.json。' };
  }
  try {
    const config = JSON.parse(raw.replace(/^\uFEFF/, ''));
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('最外层需要是一个对象 { ... }');
    return { config, error: '' };
  } catch (err) {
    return { config: null, error: err.message };
  }
}

function readPostsSafe() {
  const dir = path.join(CONTENT, 'posts');
  const files = listFiles(dir).filter((f) => f.toLowerCase().endsWith('.md'));
  const posts = files.map((file) => {
    const raw = fs.readFileSync(path.join(dir, file), 'utf8');
    const { data, body, hasFrontMatter } = parseFrontMatter(raw);
    const base = file.replace(/\.md$/i, '');
    const slugField = data.slug ? String(data.slug) : '';
    const date = data.date && isValidDate(String(data.date)) ? String(data.date) : '';
    const title = data.title ? String(data.title) : '';
    return {
      file,
      slug: slugField || base,
      slugField,
      title,
      date,
      tags: normalizeTags(data.tags),
      excerpt: data.excerpt ? String(data.excerpt) : '',
      cover: data.cover ? String(data.cover) : '',
      coverAlt: data.coverAlt ? String(data.coverAlt) : '',
      draft: data.draft === true,
      body: body.trim(),
      broken: !hasFrontMatter || !title || !date,
    };
  });
  posts.sort((a, b) => {
    const ad = a.date || '';
    const bd = b.date || '';
    if (ad === bd) return a.file.localeCompare(b.file);
    return bd.localeCompare(ad);
  });
  return posts;
}

function readPhotosState(warnings) {
  const files = listFiles(path.join(CONTENT, 'photos'), IMAGE_EXTS);
  const meta = readJsonArrayReporting(path.join(CONTENT, 'photos.json'), warnings, 'content/photos.json');
  const items = [];
  const used = new Set();
  for (const entry of meta) {
    if (!entry) continue;
    const file = entry.file || entry.src;
    if (!file) continue;
    if (/^https?:\/\//i.test(file)) {
      items.push({ file: String(file), remote: true, caption: entry.caption ? String(entry.caption) : '', date: cleanDate(entry.date) });
      continue;
    }
    const name = path.basename(String(file));
    if (!files.includes(name) || used.has(name)) continue;
    used.add(name);
    items.push({
      file: name,
      remote: false,
      caption: entry.caption ? String(entry.caption) : titleFromFile(name),
      date: cleanDate(entry.date),
    });
  }
  for (const name of files.filter((f) => !used.has(f)).sort().reverse()) {
    items.push({ file: name, remote: false, caption: titleFromFile(name), date: '' });
  }
  return items;
}

function splitAlbumName(name) {
  const base = path
    .basename(String(name), path.extname(String(name)))
    .replace(/_+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = base.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) return { title: parts.slice(1).join(' - '), artist: parts[0] };
  return { title: base, artist: '' };
}

function readAlbumsState(warnings) {
  const files = listFiles(path.join(CONTENT, 'albums'), IMAGE_EXTS);
  const meta = readJsonArrayReporting(path.join(CONTENT, 'albums.json'), warnings, 'content/albums.json');
  const items = [];
  const used = new Set();
  for (const entry of meta) {
    if (!entry) continue;
    const cover = entry.cover || entry.file || entry.src;
    if (!cover) continue;
    if (/^https?:\/\//i.test(cover)) {
      items.push({
        cover: String(cover),
        remote: true,
        title: entry.title !== undefined ? String(entry.title) : '',
        artist: entry.artist !== undefined ? String(entry.artist) : '',
        date: cleanDate(entry.date),
        note: entry.note ? String(entry.note) : '',
        link: entry.link ? String(entry.link) : '',
      });
      continue;
    }
    const name = path.basename(String(cover));
    if (!files.includes(name) || used.has(name)) continue;
    used.add(name);
    const derived = splitAlbumName(name);
    items.push({
      cover: name,
      remote: false,
      title: entry.title !== undefined ? String(entry.title) : derived.title,
      artist: entry.artist !== undefined ? String(entry.artist) : derived.artist,
      date: cleanDate(entry.date),
      note: entry.note ? String(entry.note) : '',
      link: entry.link ? String(entry.link) : '',
    });
  }
  for (const name of files.filter((f) => !used.has(f)).sort()) {
    const derived = splitAlbumName(name);
    items.push({ cover: name, remote: false, title: derived.title, artist: derived.artist, date: '', note: '', link: '' });
  }
  return items;
}

function readMediaState(warnings) {
  const files = listFiles(path.join(CONTENT, 'media'), MEDIA_EXTS);
  const meta = readJsonArrayReporting(path.join(CONTENT, 'media.json'), warnings, 'content/media.json');
  const items = [];
  const used = new Set();
  for (const entry of meta) {
    if (!entry || !entry.src) continue;
    let type = String(entry.type || 'audio').toLowerCase();
    if (!['audio', 'video', 'embed'].includes(type)) type = 'audio';
    const rawSrc = String(entry.src).trim();
    let src = rawSrc;
    const isRemote = /^(https?:)?\/\//i.test(rawSrc);
    if (!isRemote) {
      const name = path.basename(rawSrc.replace(/\\/g, '/'));
      if (files.includes(name)) used.add(name);
      src = rawSrc.startsWith('/') ? rawSrc : `/media/${name}`;
    }
    items.push({
      type,
      src,
      title: entry.title ? String(entry.title) : titleFromFile(src),
      note: entry.note ? String(entry.note) : '',
      cover: entry.cover ? String(entry.cover) : '',
      poster: entry.poster ? String(entry.poster) : '',
      date: cleanDate(entry.date),
    });
  }
  for (const name of files.filter((f) => !used.has(f)).sort()) {
    const ext = path.extname(name).toLowerCase();
    items.push({
      type: AUDIO_EXTS.has(ext) ? 'audio' : 'video',
      src: `/media/${name}`,
      title: titleFromFile(name),
      note: '',
      cover: '',
      poster: '',
      date: '',
    });
  }
  return { items, files };
}

function readAboutState() {
  if (!fs.existsSync(ABOUT_PATH)) return { title: '关于', description: '', body: '' };
  const { data, body } = parseFrontMatter(fs.readFileSync(ABOUT_PATH, 'utf8'));
  return {
    title: data.title ? String(data.title) : '关于',
    description: data.description ? String(data.description) : '',
    body: body.trim(),
  };
}

function buildStateSnapshot() {
  const warnings = [];
  const { config, error: configError } = readConfigRaw();
  if (configError && config === null) warnings.push(`site.config.json 读取失败：${configError}`);
  const posts = readPostsSafe();
  const photos = readPhotosState(warnings);
  const albums = readAlbumsState(warnings);
  const { items: media, files: mediaFiles } = readMediaState(warnings);
  const about = readAboutState();
  const images = listFiles(path.join(CONTENT, 'images'), IMAGE_EXTS).sort();
  return {
    config,
    configError,
    posts,
    photos,
    albums,
    media,
    mediaFiles,
    images,
    about,
    warnings,
    previewUrl: previewBase ? `${previewBase}/` : '',
    build: buildState,
  };
}

/* ---------------------------------- 构建 ---------------------------------- */

async function runBuild() {
  try {
    const result = await build({ silent: true });
    buildState = { ok: true, message: '', stats: result.stats, at: Date.now() };
  } catch (err) {
    buildState = { ok: false, message: String(err.message || err), stats: null, at: Date.now() };
  }
  return buildState;
}

function queueBuild() {
  const next = buildQueue.then(runBuild, runBuild);
  buildQueue = next.catch(() => {});
  return next;
}

/* ---------------------------------- 写入处理 ---------------------------------- */

async function handleApi(req, res, url) {
  const { pathname, searchParams } = url;
  const method = req.method || 'GET';

  if (method === 'GET' && pathname === '/api/state') {
    return sendJson(res, 200, buildStateSnapshot());
  }

  if (method === 'POST' && pathname === '/api/rebuild') {
    const b = await queueBuild();
    return sendJson(res, 200, { ok: true, build: b });
  }

  if (method === 'POST' && pathname === '/api/preview') {
    const body = await readJson(req);
    const html = renderMarkdown(String(body.text || ''), { prefix: '' }).html;
    return sendJson(res, 200, { html });
  }

  /* ------------------------------ 站点文案 ------------------------------ */

  if (method === 'PUT' && pathname === '/api/config') {
    const body = await readJson(req);
    const incoming = body && body.config;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      throw httpError(400, '没有收到要保存的文案。');
    }
    const { config: current, error: configError } = readConfigRaw();
    if (!current) throw httpError(500, `site.config.json 现在读不出来（${configError}），请先把它修好。`);
    const merged = { ...current, ...incoming };
    merged.title = oneLine(merged.title);
    if (!merged.title) throw httpError(400, '站点名称不能为空。');
    for (const key of ['subtitle', 'intro', 'simpleIntro', 'simpleNote', 'description', 'author', 'footerNote', 'language', 'siteUrl']) {
      if (typeof merged[key] === 'string') merged[key] = String(merged[key]).trim();
    }
    if (merged.siteUrl && !/^https?:\/\//i.test(merged.siteUrl)) {
      throw httpError(400, '网站地址需要以 http:// 或 https:// 开头。');
    }
    const since = Number(merged.since);
    if (!Number.isFinite(since) || since < 1900 || since > 3000) throw httpError(400, '起始年份看起来不太对，写四位数字的年份就行。');
    merged.since = Math.trunc(since);
    const port = Number(merged.port);
    if (!Number.isFinite(port) || port < 1024 || port > 65535) throw httpError(400, '本地预览端口要写 1024 到 65535 之间的数字。');
    merged.port = Math.trunc(port);
    for (const key of Object.keys(incoming)) {
      if (!(key in merged) && key !== '__proto__' && key !== 'constructor') merged[key] = incoming[key];
    }
    writeJsonFile(CONFIG_PATH, merged);
    const b = await queueBuild();
    return sendJson(res, 200, { ok: true, config: merged, build: b });
  }

  /* ------------------------------ 关于页 ------------------------------ */

  if (method === 'PUT' && pathname === '/api/about') {
    const body = await readJson(req);
    const about = {
      title: oneLine(body.title) || '关于',
      description: oneLine(body.description),
      body: String(body.body || '').replace(/\r\n?/g, '\n'),
    };
    fs.mkdirSync(path.dirname(ABOUT_PATH), { recursive: true });
    fs.writeFileSync(ABOUT_PATH, serializeAbout(about), 'utf8');
    const b = await queueBuild();
    return sendJson(res, 200, { ok: true, about, build: b });
  }

  /* ------------------------------ 文章 ------------------------------ */

  if (method === 'POST' && pathname === '/api/posts') {
    const body = await readJson(req);
    const orig = String(body.originalFile || '').trim();
    if (orig && !/^[^\\/]+\.md$/i.test(orig)) throw httpError(400, '原文件名不合法。');
    let base = String(body.file || '')
      .trim()
      .toLowerCase()
      .replace(/\.md$/i, '')
      .replace(/\s+/g, '-');
    if (!base) base = orig ? orig.replace(/\.md$/i, '') : `${body.date || ''}-note`;
    if (!SLUG_RE.test(base)) {
      throw httpError(400, '「链接文件名」只能用小写英文字母、数字和连字符，比如 2026-12-24-note。');
    }
    const title = oneLine(body.title);
    if (!title) throw httpError(400, '标题还没写。');
    const date = String(body.date || '').trim();
    if (!isValidDate(date)) throw httpError(400, '日期需要是 YYYY-MM-DD 格式的有效日期，例如 2026-12-24。');
    const draft = body.draft === true;
    const text = String(body.body || '').replace(/\r\n?/g, '\n');
    if (!draft && !text.trim()) throw httpError(400, '正文还是空的。想先存着，就勾上「先存成草稿」。');
    let cover = String(body.cover || '').trim();
    if (cover && !/^https?:\/\//i.test(cover)) {
      if (!cover.startsWith('/')) cover = '/' + cover;
      const asset = path.join(CONTENT, cover.replace(/^\//, ''));
      if (!fs.existsSync(asset)) throw httpError(400, `封面图片 ${cover} 找不到，可能已经被删掉了，重新选一张吧。`);
    }
    const post = {
      title,
      date,
      slugField: String(body.slugField || '').trim(),
      tags: normalizeTags(body.tags),
      excerpt: oneLine(body.excerpt),
      cover,
      coverAlt: oneLine(body.coverAlt),
      draft,
      body: text,
    };
    const dir = path.join(CONTENT, 'posts');
    fs.mkdirSync(dir, { recursive: true });
    const targetName = `${base}.md`;
    const target = path.join(dir, targetName);
    const originalPath = orig ? path.join(dir, orig) : null;
    const renaming = Boolean(originalPath && orig.toLowerCase() !== targetName.toLowerCase());
    if (renaming && fs.existsSync(target)) {
      throw httpError(409, `已经有一篇叫 ${targetName} 的文章了，换一个「链接文件名」再保存。`);
    }
    fs.writeFileSync(target, serializePost(post), 'utf8');
    if (originalPath && orig.toLowerCase() !== targetName.toLowerCase() && fs.existsSync(originalPath)) {
      fs.unlinkSync(originalPath);
    }
    const b = await queueBuild();
    return sendJson(res, 200, { ok: true, file: targetName, build: b });
  }

  if (method === 'DELETE' && pathname === '/api/posts') {
    const raw = searchParams.get('file') || '';
    if (!/^[^\\/]+\.md$/i.test(raw) || raw.startsWith('.')) throw httpError(400, '文件名不合法。');
    const full = path.join(CONTENT, 'posts', raw);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) throw httpError(404, '这篇文章已经不在了。');
    fs.unlinkSync(full);
    const b = await queueBuild();
    return sendJson(res, 200, { ok: true, build: b });
  }

  /* ------------------------------ 照片 ------------------------------ */

  if (method === 'PUT' && pathname === '/api/photos') {
    const body = await readJson(req);
    const items = Array.isArray(body.items) ? body.items : [];
    const dir = path.join(CONTENT, 'photos');
    const files = new Set(listFiles(dir, IMAGE_EXTS));
    const out = [];
    const seen = new Set();
    for (const it of items) {
      if (!it) continue;
      const file = String(it.file || it.src || '').trim();
      if (!file) continue;
      const caption = oneLine(it.caption);
      const date = cleanDate(it.date);
      if (/^https?:\/\//i.test(file)) {
        const entry = { file };
        if (caption) entry.caption = caption;
        if (date) entry.date = date;
        out.push(entry);
        continue;
      }
      const name = path.basename(file);
      if (!files.has(name) || seen.has(name)) continue;
      seen.add(name);
      const entry = { file: name };
      if (caption) entry.caption = caption;
      if (date) entry.date = date;
      out.push(entry);
    }
    writeJsonFile(path.join(CONTENT, 'photos.json'), out);
    const b = await queueBuild();
    return sendJson(res, 200, { ok: true, build: b, items: out });
  }

  /* ------------------------------ 专辑 ------------------------------ */

  if (method === 'PUT' && pathname === '/api/albums') {
    const body = await readJson(req);
    const items = Array.isArray(body.items) ? body.items : [];
    const dir = path.join(CONTENT, 'albums');
    const files = new Set(listFiles(dir, IMAGE_EXTS));
    const out = [];
    const seen = new Set();
    for (const it of items) {
      if (!it) continue;
      const rawCover = String(it.cover || it.file || it.src || '').trim();
      if (!rawCover) continue;
      const entry = {};
      if (/^https?:\/\//i.test(rawCover)) {
        entry.cover = rawCover;
      } else {
        const name = path.basename(rawCover);
        if (!files.has(name) || seen.has(name)) continue;
        seen.add(name);
        entry.cover = name;
      }
      const title = oneLine(it.title);
      const artist = oneLine(it.artist);
      const date = cleanDate(it.date);
      const note = oneLine(it.note);
      const link = String(it.link || '').trim();
      if (title) entry.title = title;
      if (artist) entry.artist = artist;
      if (date) entry.date = date;
      if (note) entry.note = note;
      if (link) entry.link = link;
      out.push(entry);
    }
    writeJsonFile(path.join(CONTENT, 'albums.json'), out);
    const b = await queueBuild();
    return sendJson(res, 200, { ok: true, build: b, items: out });
  }

  /* ------------------------------ 流媒体 ------------------------------ */

  if (method === 'PUT' && pathname === '/api/media') {
    const body = await readJson(req);
    const items = Array.isArray(body.items) ? body.items : [];
    const dir = path.join(CONTENT, 'media');
    const files = new Set(listFiles(dir, MEDIA_EXTS));
    const out = [];
    for (const it of items) {
      if (!it) continue;
      const type = String(it.type || 'audio').toLowerCase();
      if (!['audio', 'video', 'embed'].includes(type)) throw httpError(400, '流媒体的类型只能是声音、视频或嵌入播放器。');
      let src = String(it.src || '').trim();
      if (!src) throw httpError(400, '还有一项流媒体没填地址。');
      const isRemote = /^(https?:)?\/\//i.test(src);
      if (type === 'embed') {
        if (!/^https?:\/\//i.test(src)) throw httpError(400, '嵌入播放器需要一个以 http:// 或 https:// 开头的完整网址。');
      } else if (!isRemote) {
        const name = path.basename(src.replace(/\\/g, '/'));
        if (!files.has(name)) throw httpError(400, `找不到媒体文件 content/media/${name}，请重新上传，或者填写完整的网络地址。`);
        src = `/media/${name}`;
      }
      const entry = { type, src };
      for (const key of ['title', 'note', 'cover', 'poster', 'date']) {
        const val = key === 'date' ? cleanDate(it.date) : oneLine(it[key]);
        if (val) entry[key] = val;
      }
      if (!entry.title) entry.title = titleFromFile(src);
      out.push(entry);
    }
    writeJsonFile(path.join(CONTENT, 'media.json'), out);
    const b = await queueBuild();
    return sendJson(res, 200, { ok: true, build: b, items: out });
  }

  /* ------------------------------ 上传 ------------------------------ */

  if (method === 'POST' && pathname === '/api/upload') {
    const dirKey = searchParams.get('dir') || '';
    const rule = UPLOAD_RULES[dirKey];
    if (!rule) throw httpError(400, '不知道要存到哪个文件夹。');
    const name = sanitizeFilename(searchParams.get('name') || 'file');
    const ext = path.extname(name).toLowerCase();
    if (!rule.has(ext)) throw httpError(400, `这里不能放 ${ext || '这种'} 文件。`);
    const targetDir = uploadDirFor(dirKey);
    fs.mkdirSync(targetDir, { recursive: true });
    const dest = path.join(targetDir, name);
    const overwrite = searchParams.get('overwrite') === '1';
    if (fs.existsSync(dest) && !overwrite) {
      return sendJson(res, 409, { error: '同名文件已存在', exists: true, name });
    }
    const length = Number(req.headers['content-length'] || 0);
    if (length > MAX_UPLOAD) throw httpError(413, '文件太大了（单个文件上限 300MB）。大文件建议直接用网络地址。');
    const tmp = path.join(targetDir, `.upload-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    let received = 0;
    req.on('data', (chunk) => {
      received += chunk.length;
      if (received > MAX_UPLOAD) req.destroy(httpError(413, '文件太大了（单个文件上限 300MB）。'));
    });
    try {
      await pipeline(req, fs.createWriteStream(tmp));
    } catch (err) {
      try {
        fs.unlinkSync(tmp);
      } catch {}
      throw err.status ? err : httpError(400, `上传中断了：${err.message}`);
    }
    const size = fs.statSync(tmp).size;
    if (size === 0) {
      try {
        fs.unlinkSync(tmp);
      } catch {}
      throw httpError(400, '这个文件是空的，换一个试试。');
    }
    if (fs.existsSync(dest)) fs.unlinkSync(dest);
    fs.renameSync(tmp, dest);
    const b = await queueBuild();
    return sendJson(res, 200, {
      ok: true,
      name,
      size,
      url: `${dirKey === 'thumbs' ? '/images/thumbs' : '/' + dirKey}/${encodeURIComponent(name)}`,
      build: b,
    });
  }

  if (method === 'DELETE' && pathname === '/api/file') {
    const dirKey = searchParams.get('dir') || '';
    if (!['images', 'photos', 'albums', 'media'].includes(dirKey)) throw httpError(400, '不知道要删哪个文件夹里的文件。');
    const raw = searchParams.get('name') || '';
    if (!raw || raw.includes('..') || raw.includes('/') || raw.includes('\\') || raw.startsWith('.')) {
      throw httpError(400, '文件名不合法。');
    }
    const full = path.join(CONTENT, dirKey, raw);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) throw httpError(404, '这个文件已经不在了。');
    fs.unlinkSync(full);
    if (dirKey === 'photos') removePhotoThumbs(raw);
    const b = await queueBuild();
    return sendJson(res, 200, { ok: true, build: b });
  }

  throw httpError(404, '没有这个接口。');
}

/* ---------------------------------- 静态文件 ---------------------------------- */

function serveFile(req, res, filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;
  const ext = path.extname(filePath).toLowerCase();
  const mime = EXTRA_MIME[ext] || MIME_TYPES[ext] || 'application/octet-stream';
  const headers = {
    'Content-Type': mime,
    'Cache-Control': ext === '.html' ? 'no-store' : 'no-cache',
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
  };
  const range = req.headers.range;
  if (range && /^bytes=/.test(range)) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (m && (m[1] || m[2])) {
      let start;
      let end;
      if (m[1] === '') {
        const suffix = Number(m[2]);
        start = Math.max(0, stat.size - suffix);
        end = stat.size - 1;
      } else {
        start = Number(m[1]);
        end = m[2] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1;
      }
      if (Number.isNaN(start) || start > end || start >= stat.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        res.end();
        return true;
      }
      res.writeHead(206, {
        ...headers,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Content-Length': end - start + 1,
      });
      if (req.method === 'HEAD') res.end();
      else fs.createReadStream(filePath, { start, end }).pipe(res);
      return true;
    }
  }
  res.writeHead(200, { ...headers, 'Content-Length': stat.size });
  if (req.method === 'HEAD') res.end();
  else fs.createReadStream(filePath).pipe(res);
  return true;
}

function resolveInside(baseDir, relative) {
  if (relative === null || relative === undefined) return null;
  if (relative.includes('\0') || relative.includes('..')) return null;
  const full = path.resolve(baseDir, '.' + '/' + relative.replace(/^\/+/, ''));
  if (full !== baseDir && !full.startsWith(baseDir + path.sep)) return null;
  return full;
}

async function handleStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }
  const decoded = safeDecode(url.pathname);
  if (decoded === null) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  if (decoded === '/' || decoded === '/index.html') {
    return void serveFile(req, res, path.join(EDITOR_DIR, 'index.html'));
  }
  if (decoded === '/favicon.svg') {
    return void serveFile(req, res, path.join(ASSETS_DIR, 'favicon.svg'));
  }
  if (decoded === '/fox.svg') {
    return void serveFile(req, res, path.join(ASSETS_DIR, 'fox.svg'));
  }
  if (decoded.startsWith('/editor/')) {
    const rel = decoded.slice('/editor/'.length);
    if (rel.includes('..')) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }
    const full = resolveInside(EDITOR_DIR, rel);
    if (full && serveFile(req, res, full)) return;
  }
  const m = /^\/(images|photos|albums|media)\/(.+)$/.exec(decoded);
  if (m) {
    const full = resolveInside(path.join(CONTENT, m[1]), m[2]);
    if (full && serveFile(req, res, full)) return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('404 Not Found');
}

/* ---------------------------------- 打开桌面窗口 ---------------------------------- */

function openAppWindow(url) {
  if (process.platform === 'win32') {
    const roots = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
    const candidates = [];
    for (const root of roots) {
      candidates.push(path.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
      candidates.push(path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    }
    for (const exe of candidates) {
      if (!fs.existsSync(exe)) continue;
      try {
        const child = spawn(exe, [`--app=${url}`, '--window-size=1360,880'], { detached: true, stdio: 'ignore', windowsHide: false });
        child.unref();
        return true;
      } catch {
        /* 试下一个 */
      }
    }
  }
  openBrowser(url);
  return false;
}

/* ---------------------------------- 主程序 ---------------------------------- */

function readPortArg(args) {
  const eq = args.find((a) => a.startsWith('--port='));
  if (eq) return Number(eq.split('=')[1]);
  const idx = args.indexOf('--port');
  if (idx !== -1 && args[idx + 1]) return Number(args[idx + 1]);
  return Number(process.env.EDITOR_PORT) || 4400;
}

async function main() {
  if (!fs.existsSync(path.join(EDITOR_DIR, 'index.html'))) {
    console.error('\n✗ 找不到 editor/index.html，编辑台界面文件不完整。\n');
    process.exitCode = 1;
    return;
  }

  await queueBuild();

  const server = http.createServer(async (req, res) => {
    let url;
    try {
      url = new URL(req.url || '/', 'http://127.0.0.1');
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }
    try {
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
      } else {
        await handleStatic(req, res, url);
      }
    } catch (err) {
      if (res.headersSent) {
        try {
          res.end();
        } catch {}
        return;
      }
      const status = err.status || 500;
      if (url.pathname.startsWith('/api/')) {
        sendJson(res, status, { error: err.message || '服务器出了点问题。' });
      } else {
        res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(err.message || 'Error');
      }
    }
  });

  const args = process.argv.slice(2);
  let editorPort;
  try {
    editorPort = await listenWithFallback(server, readPortArg(args), HOST, 60);
  } catch (err) {
    console.error(`\n✗ 编辑台启动失败：${err.message}\n`);
    process.exitCode = 1;
    return;
  }

  let previewServer = null;
  let previewPort = 0;
  try {
    const preview = createStaticServer({ distDir: DIST, liveReload: false, cacheControl: 'no-store' });
    previewServer = preview.server;
    previewPort = await listenWithFallback(previewServer, editorPort + 1, HOST, 60);
    previewBase = `http://${HOST}:${previewPort}`;
  } catch {
    previewBase = '';
  }

  if (previewBase) previewServer.on('error', () => {});

  const editorUrl = `http://${HOST}:${editorPort}/`;
  const config = (() => {
    try {
      return readConfig();
    } catch {
      return { title: '胡语录' };
    }
  })();

  console.log('');
  console.log(`  ${config.title || '胡语录'} · 编辑台已启动`);
  console.log(`  ➜  编辑台：  ${editorUrl}`);
  if (previewBase) console.log(`  ➜  网站预览：${previewBase}/`);
  console.log('');
  console.log('  改动会直接存进 content/ 和 site.config.json，并自动重新生成网站。');
  console.log('  按 Ctrl+C 或关闭这个窗口结束编辑。');
  console.log('');

  if (args.includes('--open') || args.includes('-o')) {
    setTimeout(() => openAppWindow(editorUrl), 200);
  }

  let closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    console.log('\n  编辑台已关闭，内容都保存好了。\n');
    try {
      if (previewServer) previewServer.close();
    } catch {}
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 400).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('SIGHUP', shutdown);
}

main().catch((err) => {
  console.error(`\n✗ 编辑台启动失败：${err.message}\n`);
  process.exitCode = 1;
});
