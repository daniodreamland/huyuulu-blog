'use strict';

/* ==========================================================================
   胡语录 · 编辑台前端
   原生 JS，无依赖。所有内容通过 /api/* 读写，改动自动重建 dist/。
   ========================================================================== */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const clone = (value) => JSON.parse(JSON.stringify(value));

const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.svg']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.m4v', '.ogv']);
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

let state = null;
let build = { ok: true, message: '', stats: null };
const ui = {
  tab: 'posts',
  post: null,
  postDirty: false,
  settings: null,
  settingsDirty: false,
  about: null,
  aboutDirty: false,
  busyCount: 0,
  busyLabel: '',
  saving: false,
};

const collectionTimers = {};
const collectionSaving = {};
const collectionAgain = {};
const pendingKinds = new Set();

/* ---------------------------------- 小工具 ---------------------------------- */

function toast(message, kind = 'ok') {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.className = `toast show${kind === 'error' ? ' error' : kind === 'warn' ? ' warn' : ''}`;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    el.className = 'toast';
  }, kind === 'error' ? 4200 : 2600);
}

function todayStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function randomSlug(len = 4) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function titleFromFile(name) {
  return String(name)
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitAlbumName(name) {
  const base = String(name)
    .replace(/\.[^.]+$/, '')
    .replace(/_+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = base.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) return { artist: parts[0], title: parts.slice(1).join(' - ') };
  return { artist: '', title: base };
}

function extOf(name) {
  const m = /(\.[^.]+)$/.exec(String(name || ''));
  return m ? m[1].toLowerCase() : '';
}

function parseTagsClient(value) {
  const seen = new Set();
  const out = [];
  for (const raw of String(value || '').split(/[,，、]/)) {
    const tag = raw.replace(/\s+/g, ' ').trim();
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
  }
  return out;
}

async function api(path, options = {}) {
  const init = { method: options.method || 'GET', headers: {} };
  if (options.body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  const res = await fetch(path, init);
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* 空响应 */
  }
  if (!res.ok) {
    const err = new Error(data.error || `请求失败（${res.status}）`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

async function mdPreview(text) {
  const data = await api('/api/preview', { method: 'POST', body: { text } });
  return data.html || '';
}

async function withBusy(label, fn) {
  ui.busyCount += 1;
  ui.busyLabel = label;
  renderStatus();
  try {
    return await fn();
  } finally {
    ui.busyCount = Math.max(0, ui.busyCount - 1);
    if (ui.busyCount === 0) ui.busyLabel = '';
    renderStatus();
  }
}

function showFormError(id, message) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
}

function clearFormError(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = '';
  el.hidden = true;
}

/* ---------------------------------- 侧栏 / 状态 ---------------------------------- */

function applyState(snapshot) {
  state = snapshot;
  build = snapshot.build || build;
  updateOpenSite();
  updateNavCounts();
}

async function reloadState() {
  const snapshot = await api('/api/state');
  applyState(snapshot);
  return snapshot;
}

function updateOpenSite() {
  const link = $('#open-site');
  if (!link) return;
  if (state && state.previewUrl) {
    link.href = state.previewUrl;
    link.classList.remove('disabled');
    link.removeAttribute('aria-disabled');
  } else {
    link.removeAttribute('href');
    link.classList.add('disabled');
    link.setAttribute('aria-disabled', 'true');
  }
}

function updateNav() {
  $$('.nav-item').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === ui.tab));
}

function updateNavCounts() {
  if (!state) return;
  const counts = {
    posts: state.posts.length,
    photos: state.photos.length,
    albums: state.albums.length,
    media: state.media.length,
  };
  $$('[data-count]').forEach((el) => {
    const n = counts[el.dataset.count];
    el.textContent = n ? String(n) : '';
  });
}

function bannerHtml() {
  if (!build) return '';
  if (build.ok === false) {
    return `<div class="banner banner-error" role="alert">
      <strong>网站这次没有生成成功</strong>
      <pre>${esc(build.message || '未知错误')}</pre>
      <span>内容已经存下来了；把上面的问题改好再保存一次。dist 里现在还是上一次的版本。</span>
    </div>`;
  }
  const warnings = (build.stats && build.stats.warnings) || [];
  if (warnings.length) {
    return `<div class="banner banner-warn">
      <strong>生成好了，不过有几处小提示</strong>
      <ul>${warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
    </div>`;
  }
  return '';
}

function renderBanner() {
  const slot = $('#banner-slot');
  if (slot) slot.innerHTML = bannerHtml();
}

function setBuild(next) {
  if (!next) return;
  build = next;
  if (state) state.build = next;
  renderBanner();
  renderStatus();
}

function renderStatus() {
  const dot = $('#status-dot');
  const text = $('#status-text');
  if (!dot || !text) return;
  dot.className = 'status-dot';
  if (ui.busyCount > 0) {
    dot.classList.add('busy');
    text.textContent = ui.busyLabel || '正在处理…';
    return;
  }
  if (ui.saving) {
    dot.classList.add('busy');
    text.textContent = '正在保存…';
    return;
  }
  if (pendingKinds.size > 0) {
    dot.classList.add('busy');
    text.textContent = '正在自动保存…';
    return;
  }
  if (build && build.ok === false) {
    dot.classList.add('err');
    text.textContent = '生成遇到问题，看正文上方的提示';
    return;
  }
  if (ui.tab === 'posts' && ui.post && ui.postDirty) {
    dot.classList.add('warn');
    text.textContent = '有修改还没保存';
    return;
  }
  if (ui.tab === 'settings' && ui.settingsDirty) {
    dot.classList.add('warn');
    text.textContent = '有修改还没保存';
    return;
  }
  if (ui.tab === 'about' && ui.aboutDirty) {
    dot.classList.add('warn');
    text.textContent = '有修改还没保存';
    return;
  }
  dot.classList.add('ok');
  text.textContent = '内容已是最新';
}

/* ---------------------------------- 主渲染 ---------------------------------- */

function renderMain() {
  if (!state) return;
  if (ui.tab === 'posts') {
    if (ui.post) renderPostEditor();
    else renderPostsList();
  } else if (ui.tab === 'photos') {
    renderPhotos();
  } else if (ui.tab === 'albums') {
    renderAlbums();
  } else if (ui.tab === 'media') {
    renderMedia();
  } else if (ui.tab === 'settings') {
    renderSettings();
  } else if (ui.tab === 'about') {
    renderAbout();
  }
  updateNav();
  updateNavCounts();
  renderStatus();
}

function canLeave() {
  if (ui.tab === 'posts' && ui.post && ui.postDirty) return confirm('这篇文章还没保存，确定离开吗？');
  if (ui.tab === 'settings' && ui.settingsDirty) return confirm('站点文案还没保存，确定离开吗？');
  if (ui.tab === 'about' && ui.aboutDirty) return confirm('关于页还没保存，确定离开吗？');
  return true;
}

function switchTab(tab) {
  if (tab === ui.tab) {
    if (tab === 'posts' && ui.post) {
      if (ui.postDirty && !confirm('这篇文章还没保存，确定回到文章列表吗？')) return;
      ui.post = null;
      ui.postDirty = false;
      renderMain();
      $('#main').scrollTop = 0;
    }
    return;
  }
  if (!canLeave()) return;
  if (ui.tab === 'posts') {
    ui.post = null;
    ui.postDirty = false;
  }
  ui.tab = tab;
  if (tab === 'settings') {
    ui.settings = clone(state.config || {});
    ui.settingsDirty = false;
  }
  if (tab === 'about') {
    ui.about = { ...state.about };
    ui.aboutDirty = false;
  }
  updateNav();
  renderMain();
  $('#main').scrollTop = 0;
}

/* ---------------------------------- 文件选择与上传 ---------------------------------- */

function pickFiles(accept, multiple = true) {
  return new Promise((resolve) => {
    const input = $('#file-picker');
    input.value = '';
    input.accept = accept || '';
    input.multiple = multiple;
    const onChange = () => {
      input.removeEventListener('change', onChange);
      resolve([...input.files]);
    };
    input.addEventListener('change', onChange);
    input.click();
  });
}

async function uploadFile(dir, file, overwrite = false) {
  const query = `dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(file.name)}${overwrite ? '&overwrite=1' : ''}`;
  const res = await fetch(`/api/upload?${query}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* ignore */
  }
  if (res.status === 409 && data.exists) {
    const ok = confirm(`已经有叫「${data.name}」的文件了，要替换它吗？`);
    if (!ok) {
      const err = new Error('cancelled');
      err.cancelled = true;
      throw err;
    }
    return uploadFile(dir, file, true);
  }
  if (!res.ok) throw new Error(data.error || `上传失败（${res.status}）`);
  return data;
}

/* ---------------------------------- 图片选择弹层 ---------------------------------- */

function openImagePicker({ title = '选一张图片', onPick } = {}) {
  const root = $('#modal-root');
  if (!root) return;
  root.hidden = false;

  const close = () => {
    root.hidden = true;
    root.innerHTML = '';
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);

  const draw = () => {
    const images = state.images || [];
    root.innerHTML = `
      <div class="modal-backdrop" data-close></div>
      <div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="modal-head">
          <h3>${esc(title)}</h3>
          <button class="icon-btn" type="button" data-close>关闭</button>
        </div>
        <div class="modal-tools">
          <button class="btn btn-small" type="button" id="modal-upload">上传新图片</button>
          <span class="modal-hint">图片会存进 content/images/，文章封面和正文都用它。</span>
        </div>
        ${
          images.length
            ? `<div class="modal-grid">${images
                .map(
                  (name) =>
                    `<button class="modal-img" type="button" data-pick="${esc(name)}"><img src="/images/${encodeURIComponent(name)}" alt="" loading="lazy"><span>${esc(name)}</span></button>`
                )
                .join('')}</div>`
            : `<div class="modal-empty">content/images/ 里还没有图片。点「上传新图片」选一张吧。</div>`
        }
      </div>`;

    $$('[data-close]', root).forEach((el) => el.addEventListener('click', close));

    const uploadBtn = $('#modal-upload', root);
    uploadBtn.addEventListener('click', async () => {
      const files = await pickFiles('image/*', false);
      if (!files.length) return;
      try {
        const res = await withBusy('正在上传图片…', () => uploadFile('images', files[0]));
        if (!res) return;
        state.images = [...new Set([...(state.images || []), res.name])].sort();
        setBuild(res.build);
        draw();
        toast('图片传好了');
      } catch (err) {
        if (!err.cancelled) toast(err.message, 'error');
      }
    });

    $$('[data-pick]', root).forEach((el) => {
      el.addEventListener('click', () => {
        const name = el.dataset.pick;
        close();
        if (onPick) onPick(name);
      });
    });
  };

  draw();
}

/* ---------------------------------- 文章列表 ---------------------------------- */

function renderPostsList() {
  const posts = state.posts || [];
  $('#main-inner').innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">文章</h1>
        <p class="page-sub">写下的字放在这里。存好之后，首页、文章页和 RSS 都会跟着更新。</p>
      </div>
      <button class="btn btn-primary" type="button" id="new-post">写一篇</button>
    </div>
    <div id="banner-slot"></div>
    ${
      posts.length
        ? `<ul class="post-list">${posts
            .map(
              (p) => `
          <li class="post-row" data-file="${esc(p.file)}">
            <button class="post-open" type="button" data-open="${esc(p.file)}">
              <span class="post-date">${p.date ? esc(p.date.replace(/-/g, '.')) : '未填日期'}</span>
              <span class="post-main">
                <span class="post-title">${esc(p.title || '（无标题）')}${p.draft ? '<em class="badge-draft">草稿</em>' : ''}${
                p.broken ? '<em class="badge-warn">格式有点问题</em>' : ''
              }</span>
                ${p.excerpt ? `<span class="post-excerpt">${esc(p.excerpt)}</span>` : ''}
                ${p.tags.length ? `<span class="post-tags">${p.tags.map((t) => `<i>${esc(t)}</i>`).join('')}</span>` : ''}
              </span>
              <span class="post-arrow">→</span>
            </button>
            <button class="icon-btn danger" type="button" data-del="${esc(p.file)}">删除</button>
          </li>`
            )
            .join('')}</ul>`
        : `<div class="empty">
            <p class="empty-title">还没有文章。</p>
            <p>点右上角「写一篇」，写点今天发生的事就行；不知道写什么，也可以把想法发给我，我帮你整理成一篇。</p>
          </div>`
    }
    <p class="foot-hint">文件都在 <code>content/posts/</code> 里，一篇文章一个 <code>.md</code> 文件。草稿不会出现在网站上。</p>`;

  const newBtn = $('#new-post');
  if (newBtn) newBtn.addEventListener('click', startNewPost);

  $$('#main-inner [data-open]').forEach((el) => {
    el.addEventListener('click', () => openPost(el.dataset.open));
  });

  $$('#main-inner [data-del]').forEach((el) => {
    el.addEventListener('click', async (e) => {
      e.stopPropagation();
      const file = el.dataset.del;
      const post = state.posts.find((p) => p.file === file);
      if (!post) return;
      const ok = confirm(`删除《${post.title || file}》？\n\n文件会从 content/posts/ 里删掉，不能恢复。`);
      if (!ok) return;
      try {
        await withBusy('正在删除…', async () => {
          const res = await api(`/api/posts?file=${encodeURIComponent(file)}`, { method: 'DELETE' });
          setBuild(res.build);
          await reloadState();
          renderMain();
        });
        toast('已删除');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });

  renderBanner();
}

function startNewPost() {
  if (!canLeave()) return;
  const date = todayStr();
  ui.tab = 'posts';
  ui.post = {
    originalFile: '',
    file: `${date}-${randomSlug()}`,
    title: '',
    date,
    tags: [],
    excerpt: '',
    cover: '',
    coverAlt: '',
    draft: false,
    body: '',
    slugField: '',
    isNew: true,
  };
  ui.postDirty = false;
  postPreviewCache = { text: null, html: '' };
  updateNav();
  renderMain();
  $('#main').scrollTop = 0;
  setTimeout(() => {
    const input = $('#post-title');
    if (input) input.focus();
  }, 30);
}

function openPost(file) {
  if (ui.tab === 'posts' && ui.post && ui.postDirty && !confirm('这篇文章还没保存，确定丢下它吗？')) return;
  const post = state.posts.find((p) => p.file === file);
  if (!post) return;
  ui.tab = 'posts';
  ui.post = {
    originalFile: post.file,
    file: post.file.replace(/\.md$/i, ''),
    title: post.title,
    date: post.date || todayStr(),
    tags: [...post.tags],
    excerpt: post.excerpt,
    cover: post.cover || '',
    coverAlt: post.coverAlt || '',
    draft: post.draft,
    body: post.body,
    slugField: post.slugField || '',
    isNew: false,
  };
  ui.postDirty = false;
  postPreviewCache = { text: null, html: '' };
  updateNav();
  renderPostEditor();
  $('#main').scrollTop = 0;
}

/* ---------------------------------- 文章编辑 ---------------------------------- */

let postPreviewCache = { text: null, html: '' };
let postPreviewTimer = null;

function currentPostPreviewHtml() {
  return ui.post && postPreviewCache.text === ui.post.body ? postPreviewCache.html : '';
}

function renderPostPreview(html) {
  const p = ui.post;
  const box = $('#post-preview');
  if (!p || !box) return;
  const metaBits = [];
  if (p.date) metaBits.push(p.date.replace(/-/g, '.'));
  if (p.draft) metaBits.push('草稿');
  if (p.tags && p.tags.length) metaBits.push(p.tags.join(' / '));
  box.innerHTML = `<article class="pv-article">
    <h1 class="pv-title">${esc(p.title || '（还没写标题）')}</h1>
    <div class="pv-meta">${esc(metaBits.join(' · '))}</div>
    ${p.cover ? `<img class="pv-cover" src="${esc(p.cover)}" alt="">` : ''}
    <div class="pv-body">${html || '<p class="pv-placeholder">正文还是空的。</p>'}</div>
  </article>`;
}

function schedulePostPreview(delay = 260) {
  clearTimeout(postPreviewTimer);
  postPreviewTimer = setTimeout(async () => {
    const p = ui.post;
    if (!p) return;
    const text = p.body;
    if (postPreviewCache.text === text) {
      renderPostPreview(postPreviewCache.html);
      return;
    }
    try {
      const html = await mdPreview(text);
      postPreviewCache = { text, html };
      if (ui.post && ui.post.body === text) renderPostPreview(html);
    } catch {
      /* 预览失败不打扰 */
    }
  }, delay);
}

function markPostDirty(dirty = true) {
  ui.postDirty = dirty;
  const el = $('#post-dirty');
  if (el) {
    el.textContent = dirty ? '有修改，还没保存' : ui.post && ui.post.isNew ? '新文章' : '已保存';
    el.classList.toggle('dirty', dirty);
  }
  renderStatus();
}

function coverThumbHtml(cover) {
  if (!cover) return '<span>还没有封面</span>';
  return `<img src="${esc(cover)}" alt="">`;
}

function renderPostEditor() {
  const p = ui.post;
  if (!p) return;
  const slug = p.slugField || p.file;
  const previewHref =
    state.previewUrl && !p.isNew && !p.draft && SLUG_RE.test(slug) ? `${state.previewUrl}posts/${encodeURIComponent(slug)}.html` : '';

  $('#main-inner').innerHTML = `
    <div class="editor-head">
      <button class="btn btn-back" type="button" id="back-posts">← 全部文章</button>
      <div class="editor-actions">
        <span class="dirty-mark ${ui.postDirty ? 'dirty' : ''}" id="post-dirty">${
    ui.postDirty ? '有修改，还没保存' : p.isNew ? '新文章' : '已保存'
  }</span>
        ${previewHref ? `<a class="btn btn-quiet" href="${esc(previewHref)}" target="_blank" rel="noopener">查看页面 ↗</a>` : ''}
        <button class="btn btn-primary" type="button" id="save-post">保存</button>
      </div>
    </div>
    <div id="banner-slot"></div>
    <div class="form-error" id="post-error" hidden></div>
    <div class="post-editor">
      <div class="post-editor-form">
        <input class="title-input" id="post-title" type="text" placeholder="标题" value="${esc(p.title)}" autocomplete="off">
        <div class="meta-grid">
          <label class="field"><span>日期</span><input id="post-date" type="date" value="${esc(p.date)}"></label>
          <label class="field"><span>标签 <i>用逗号隔开</i></span><input id="post-tags" type="text" placeholder="日常，随手写" value="${esc(
            p.tags.join('，')
          )}"></label>
          <label class="field"><span>链接文件名 <i>小写英文、数字、连字符</i></span><input id="post-file" type="text" value="${esc(
            p.file
          )}" spellcheck="false" autocomplete="off"></label>
        </div>
        <label class="field"><span>摘要 <i>显示在列表里；不写就自动取正文第一段</i></span><textarea id="post-excerpt" rows="2" placeholder="一两句话，说说这篇写了什么">${esc(
          p.excerpt
        )}</textarea></label>
        <div class="cover-row">
          <div class="cover-thumb" id="cover-thumb">${coverThumbHtml(p.cover)}</div>
          <div class="cover-info">
            <span class="field-label">封面图 <i>可以不选</i></span>
            <div class="cover-btns">
              <button class="btn btn-small" type="button" id="pick-cover">${p.cover ? '换一张' : '选一张封面'}</button>
              ${p.cover ? '<button class="btn btn-small btn-quiet" type="button" id="clear-cover">不用封面</button>' : ''}
            </div>
            ${
              p.cover
                ? `<label class="field"><span>图片说明 <i>给看不到图的人</i></span><input id="post-cover-alt" type="text" placeholder="封面图说点什么" value="${esc(
                    p.coverAlt
                  )}"></label>`
                : ''
            }
          </div>
        </div>
        <label class="check-row"><input type="checkbox" id="post-draft" ${p.draft ? 'checked' : ''}><span>先存成草稿 <i>草稿不会出现在网站上</i></span></label>
        <div class="body-head">
          <span class="field-label">正文</span>
          <div class="md-tools">
            <button type="button" data-md="h2">小标题</button>
            <button type="button" data-md="bold">粗体</button>
            <button type="button" data-md="quote">引用</button>
            <button type="button" data-md="list">列表</button>
            <button type="button" data-md="link">链接</button>
            <button type="button" data-md="image">图片</button>
          </div>
        </div>
        <textarea class="body-input" id="post-body" spellcheck="false" placeholder="正文从这里开始……">${esc(p.body)}</textarea>
      </div>
      <aside class="post-editor-preview">
        <div class="preview-label">预览 <i>保存后才会出现在网站上</i></div>
        <div class="preview-paper" id="post-preview"></div>
      </aside>
    </div>`;

  $('#back-posts').addEventListener('click', () => {
    if (ui.postDirty && !confirm('这篇还没保存，确定丢下它吗？')) return;
    ui.post = null;
    ui.postDirty = false;
    renderMain();
    $('#main').scrollTop = 0;
  });

  $('#save-post').addEventListener('click', savePost);

  const titleInput = $('#post-title');
  titleInput.addEventListener('input', () => {
    p.title = titleInput.value;
    markPostDirty(true);
    clearFormError('post-error');
    renderPostPreview(currentPostPreviewHtml());
  });

  const dateInput = $('#post-date');
  dateInput.addEventListener('input', () => {
    p.date = dateInput.value;
    markPostDirty(true);
    clearFormError('post-error');
    renderPostPreview(currentPostPreviewHtml());
  });

  const tagsInput = $('#post-tags');
  tagsInput.addEventListener('input', () => {
    p.tags = parseTagsClient(tagsInput.value);
    markPostDirty(true);
    renderPostPreview(currentPostPreviewHtml());
  });

  const fileInput = $('#post-file');
  fileInput.addEventListener('input', () => {
    p.file = fileInput.value;
    markPostDirty(true);
    clearFormError('post-error');
  });

  const excerptInput = $('#post-excerpt');
  excerptInput.addEventListener('input', () => {
    p.excerpt = excerptInput.value;
    markPostDirty(true);
  });

  const bodyInput = $('#post-body');
  bodyInput.addEventListener('input', () => {
    p.body = bodyInput.value;
    markPostDirty(true);
    clearFormError('post-error');
    schedulePostPreview();
  });

  const draftInput = $('#post-draft');
  draftInput.addEventListener('change', () => {
    p.draft = draftInput.checked;
    markPostDirty(true);
    clearFormError('post-error');
    renderPostPreview(currentPostPreviewHtml());
  });

  const coverAltInput = $('#post-cover-alt');
  if (coverAltInput) {
    coverAltInput.addEventListener('input', () => {
      p.coverAlt = coverAltInput.value;
      markPostDirty(true);
    });
  }

  $('#pick-cover').addEventListener('click', () => {
    openImagePicker({
      title: '选一张封面图',
      onPick: (name) => {
        p.cover = `/images/${name}`;
        markPostDirty(true);
        renderPostEditor();
      },
    });
  });

  const clearCover = $('#clear-cover');
  if (clearCover) {
    clearCover.addEventListener('click', () => {
      p.cover = '';
      p.coverAlt = '';
      markPostDirty(true);
      renderPostEditor();
    });
  }

  $$('#main-inner .md-tools button').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyMdTool(btn.dataset.md, bodyInput, (nextValue, selStart, selEnd) => {
        bodyInput.value = nextValue;
        bodyInput.focus();
        bodyInput.setSelectionRange(selStart, selEnd);
        p.body = nextValue;
        markPostDirty(true);
        clearFormError('post-error');
        schedulePostPreview();
      });
    });
  });

  renderPostPreview(currentPostPreviewHtml());
  schedulePostPreview(0);
  renderBanner();
}

function applyMdTool(kind, textarea, commit) {
  const value = textarea.value;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selected = value.slice(start, end);

  if (kind === 'image') {
    const savedStart = start;
    const savedEnd = end;
    openImagePicker({
      title: '插入一张图片',
      onPick: (name) => {
        const alt = titleFromFile(name);
        const snippet = `![${alt}](/images/${name})`;
        const cur = textarea.value;
        const next = cur.slice(0, savedStart) + snippet + cur.slice(savedEnd);
        const pos = savedStart + snippet.length;
        commit(next, pos, pos);
      },
    });
    return;
  }

  if (kind === 'h2' || kind === 'quote' || kind === 'list') {
    const prefix = kind === 'h2' ? '## ' : kind === 'quote' ? '> ' : '- ';
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    let lineEnd = value.indexOf('\n', end);
    if (lineEnd === -1) lineEnd = value.length;
    let block = value.slice(lineStart, lineEnd);
    if (!block.trim()) block = kind === 'h2' ? '小标题' : kind === 'quote' ? '引用' : '列表项';
    const nextBlock = block
      .split('\n')
      .map((line) => prefix + line)
      .join('\n');
    const next = value.slice(0, lineStart) + nextBlock + value.slice(lineEnd);
    const caret = lineStart + nextBlock.length;
    commit(next, caret, caret);
    return;
  }

  let before = '';
  let after = '';
  let placeholder = '';
  if (kind === 'bold') {
    before = '**';
    after = '**';
    placeholder = '加粗的文字';
  } else if (kind === 'link') {
    before = '[';
    after = '](https://)';
    placeholder = '链接文字';
  }
  const text = selected || placeholder;
  const inserted = before + text + after;
  const next = value.slice(0, start) + inserted + value.slice(end);
  const selStart = start + before.length;
  const selEnd = selStart + text.length;
  commit(next, selStart, selEnd);
}

async function savePost() {
  const p = ui.post;
  if (!p || ui.saving) return;
  clearFormError('post-error');
  const file = String(p.file || '')
    .trim()
    .toLowerCase()
    .replace(/\.md$/i, '');
  if (!String(p.title || '').trim()) return showFormError('post-error', '给文章写个标题吧。');
  if (!p.date) return showFormError('post-error', '还没选日期。');
  if (!SLUG_RE.test(file)) {
    return showFormError('post-error', '「链接文件名」只能用小写英文字母、数字和连字符，比如 2026-12-24-note。');
  }
  if (!p.draft && !String(p.body || '').trim()) {
    return showFormError('post-error', '正文还是空的。想先存着，就勾上「先存成草稿」。');
  }

  ui.saving = true;
  renderStatus();
  try {
    const res = await api('/api/posts', {
      method: 'POST',
      body: {
        originalFile: p.originalFile || '',
        file,
        title: p.title,
        date: p.date,
        tags: p.tags,
        excerpt: p.excerpt,
        cover: p.cover || '',
        coverAlt: p.coverAlt || '',
        draft: p.draft,
        body: p.body,
        slugField: p.slugField || '',
      },
    });
    await reloadState();
    const saved = state.posts.find((x) => x.file === res.file);
    if (saved) {
      ui.post = {
        originalFile: saved.file,
        file: saved.file.replace(/\.md$/i, ''),
        title: saved.title,
        date: saved.date || p.date,
        tags: [...saved.tags],
        excerpt: saved.excerpt,
        cover: saved.cover || '',
        coverAlt: saved.coverAlt || '',
        draft: saved.draft,
        body: saved.body,
        slugField: saved.slugField || '',
        isNew: false,
      };
    } else {
      ui.post = { ...p, originalFile: res.file, file, slug: file, isNew: false };
    }
    ui.postDirty = false;
    setBuild(res.build);
    ui.saving = false;
    if (ui.tab === 'posts' && ui.post) renderPostEditor();
    toast(res.build.ok ? '保存好了' : '保存好了，但网站生成有提示，看上方说明', res.build.ok ? 'ok' : 'warn');
  } catch (err) {
    showFormError('post-error', err.message);
  } finally {
    ui.saving = false;
    renderStatus();
  }
}

/* ---------------------------------- 合集：自动保存 ---------------------------------- */

function collectionPayload(kind) {
  if (kind === 'photos') {
    return state.photos.map((it) => ({ file: it.file, caption: it.caption || '', date: it.date || '' }));
  }
  if (kind === 'albums') {
    return state.albums.map((it) => ({
      cover: it.cover,
      title: it.title || '',
      artist: it.artist || '',
      date: it.date || '',
      note: it.note || '',
      link: it.link || '',
    }));
  }
  return state.media
    .filter((it) => !mediaProblem(it))
    .map((it) => ({
      type: it.type,
      src: it.src,
      title: it.title || '',
      note: it.note || '',
      cover: it.cover || '',
      poster: it.poster || '',
      date: it.date || '',
    }));
}

function mediaProblem(it) {
  const src = String(it.src || '').trim();
  if (!src) return '还没填地址。';
  const isUrl = /^https?:\/\//i.test(src) || /^\/\//.test(src);
  if (it.type === 'embed') return /^https?:\/\//i.test(src) ? '' : '嵌入播放器需要一个 http:// 或 https:// 开头的完整网址。';
  if (isUrl) return '';
  const name = src.replace(/\\/g, '/').split('/').pop();
  if ((state.mediaFiles || []).includes(name)) return '';
  return '找不到这个本地文件，重新上传一个，或者填写完整的网络地址。';
}

function queueCollectionSave(kind) {
  pendingKinds.add(kind);
  renderStatus();
  clearTimeout(collectionTimers[kind]);
  collectionTimers[kind] = setTimeout(() => {
    collectionTimers[kind] = null;
    flushCollection(kind);
  }, 800);
}

async function flushCollection(kind) {
  if (collectionTimers[kind]) {
    clearTimeout(collectionTimers[kind]);
    collectionTimers[kind] = null;
  }
  if (collectionSaving[kind]) {
    collectionAgain[kind] = true;
    return;
  }
  collectionSaving[kind] = true;
  try {
    const res = await api(`/api/${kind}`, { method: 'PUT', body: { items: collectionPayload(kind) } });
    setBuild(res.build);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    collectionSaving[kind] = false;
    if (collectionAgain[kind]) {
      collectionAgain[kind] = false;
      queueCollectionSave(kind);
    } else {
      pendingKinds.delete(kind);
      renderStatus();
    }
  }
}

async function moveCollectionItem(kind, index, delta) {
  const list = state[kind];
  const target = index + delta;
  if (!list || target < 0 || target >= list.length) return;
  [list[index], list[target]] = [list[target], list[index]];
  renderCollection(kind);
  await flushCollection(kind);
}

async function deleteCollectionItem(kind, index) {
  const list = state[kind];
  const item = list && list[index];
  if (!item) return;
  const remote =
    kind === 'photos' ? Boolean(item.remote) : kind === 'albums' ? Boolean(item.remote) : /^https?:|^\/\//i.test(item.src);
  const label =
    kind === 'photos'
      ? item.caption || item.file
      : kind === 'albums'
        ? item.title || item.artist || item.cover
        : item.title || item.src;
  const message = remote
    ? `移除「${label}」？\n\n它只是一个网络地址，不会删掉本地的任何文件。`
    : `删除「${label}」？\n\n文件会从 content/${kind}/ 里删掉，不能恢复。`;
  if (!confirm(message)) return;

  const itemName =
    kind === 'photos' ? item.file : kind === 'albums' ? item.cover : remote ? '' : String(item.src || '').split('/').pop();

  try {
    await withBusy('正在删除…', async () => {
      if (!remote && itemName) {
        const res = await api(`/api/file?dir=${kind}&name=${encodeURIComponent(itemName)}`, { method: 'DELETE' });
        setBuild(res.build);
      }
      const idx = state[kind].indexOf(item);
      if (idx !== -1) state[kind].splice(idx, 1);
      if (kind === 'media' && !remote) {
        state.mediaFiles = (state.mediaFiles || []).filter((n) => n !== itemName);
      }
      if (ui.tab === kind) renderCollection(kind);
      await flushCollection(kind);
      updateNavCounts();
    });
    toast('已删除');
  } catch (err) {
    toast(err.message, 'error');
    try {
      await reloadState();
      if (ui.tab === kind) renderCollection(kind);
    } catch {
      /* ignore */
    }
  }
}

const THUMB_SOURCE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);

function thumbNameFor(name) {
  return String(name).replace(/\.[^.]+$/, '') + '.webp';
}

/* 浏览器里把照片压成宽 640 的 WebP 缩略图；失败就返回 null，页面上自动退回原图 */
function makePhotoThumb(file) {
  return new Promise((resolve) => {
    if (!THUMB_SOURCE_EXTS.has(extOf(file.name))) return resolve(null);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const w0 = img.naturalWidth || img.width;
        const h0 = img.naturalHeight || img.height;
        if (!w0 || !h0) {
          URL.revokeObjectURL(url);
          return resolve(null);
        }
        const scale = Math.min(1, 640 / w0);
        const w = Math.max(1, Math.round(w0 * scale));
        const h = Math.max(1, Math.round(h0 * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);
        const done = (blob) => {
          URL.revokeObjectURL(url);
          resolve(blob && blob.size > 0 ? blob : null);
        };
        if (canvas.toBlob) canvas.toBlob(done, 'image/webp', 0.72);
        else done(null);
      } catch {
        URL.revokeObjectURL(url);
        resolve(null);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

async function uploadPhotoThumb(name, file) {
  try {
    const blob = await makePhotoThumb(file);
    if (!blob) return;
    const thumb = new File([blob], thumbNameFor(name), { type: 'image/webp' });
    await uploadFile('thumbs', thumb, true);
  } catch {
    /* 缩略图失败不影响原图上传 */
  }
}

async function addFiles(kind, accept) {
  let files = [];
  try {
    files = await pickFiles(accept, true);
  } catch {
    return;
  }
  if (!files.length) return;

  let added = 0;
  await withBusy(`正在放入 ${files.length} 个文件…`, async () => {
    for (const file of files) {
      let up;
      try {
        up = await uploadFile(kind, file);
      } catch (err) {
        if (!err.cancelled) toast(`${file.name}：${err.message}`, 'error');
        continue;
      }
      if (!up) continue;
      const name = up.name;
      setBuild(up.build);

      if (kind === 'photos') {
        await uploadPhotoThumb(name, file);
        if (!state.photos.some((it) => !it.remote && it.file === name)) {
          state.photos.push({ file: name, remote: false, caption: titleFromFile(name), date: '' });
          added += 1;
        }
      } else if (kind === 'albums') {
        if (!state.albums.some((it) => !it.remote && it.cover === name)) {
          const derived = splitAlbumName(name);
          state.albums.push({ cover: name, remote: false, title: derived.title, artist: derived.artist, date: '', note: '', link: '' });
          added += 1;
        }
      } else if (kind === 'media') {
        const src = `/media/${name}`;
        state.mediaFiles = [...new Set([...(state.mediaFiles || []), name])];
        if (!state.media.some((it) => it.src === src)) {
          const type = VIDEO_EXTS.has(extOf(name)) ? 'video' : 'audio';
          state.media.push({ type, src, title: titleFromFile(name), note: '', cover: '', poster: '', date: '' });
          added += 1;
        }
      }
    }
    if (added > 0) {
      await flushCollection(kind);
      if (ui.tab === kind) renderCollection(kind);
      updateNavCounts();
    }
  });

  if (added > 0) toast(`放进去了 ${added} 个`);
}

function renderCollection(kind) {
  if (ui.tab !== kind) return;
  if (kind === 'photos') renderPhotos();
  else if (kind === 'albums') renderAlbums();
  else if (kind === 'media') renderMedia();
  renderBanner();
}

/* ---------------------------------- 照片 ---------------------------------- */

function renderPhotos() {
  const items = state.photos || [];
  $('#main-inner').innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">照片</h1>
        <p class="page-sub">拍下来的东西放在这里。图片存在 <code>content/photos/</code>，上下箭头可以调顺序。</p>
      </div>
      <button class="btn btn-primary" type="button" id="add-photos">添加照片</button>
    </div>
    <div id="banner-slot"></div>
    ${
      items.length
        ? `<div class="photo-grid">${items
            .map((it, i) => {
              const src = it.remote ? it.file : `/photos/${encodeURIComponent(it.file)}`;
              return `
          <figure class="photo-card" data-i="${i}">
            <div class="photo-frame"><img src="${esc(src)}" alt="" loading="lazy"></div>
            <div class="item-fields">
              <input class="item-caption" data-field="caption" type="text" placeholder="说明文字" value="${esc(it.caption || '')}">
              <div class="item-foot">
                <input class="item-date" data-field="date" type="date" value="${esc(it.date || '')}">
                <div class="item-actions">
                  <button class="icon-btn" type="button" data-move="-1" ${i === 0 ? 'disabled' : ''} title="往前挪">↑</button>
                  <button class="icon-btn" type="button" data-move="1" ${i === items.length - 1 ? 'disabled' : ''} title="往后挪">↓</button>
                  <button class="icon-btn danger" type="button" data-del title="删除这张照片">删除</button>
                </div>
              </div>
            </div>
          </figure>`;
            })
            .join('')}</div>`
        : `<div class="empty">
            <p class="empty-title">还没有照片。</p>
            <p>点右上角「添加照片」，从电脑里挑几张就行；文件名会自动变成说明，之后可以改。</p>
          </div>`
    }
    <p class="foot-hint">改动会自动保存并重新生成网站。支持 jpg、png、webp、gif、avif、svg。</p>`;

  $('#add-photos').addEventListener('click', () => addFiles('photos', 'image/*'));

  $$('#main-inner .photo-card').forEach((card) => {
    const i = Number(card.dataset.i);
    const item = state.photos[i];
    if (!item) return;
    const caption = card.querySelector('[data-field="caption"]');
    const date = card.querySelector('[data-field="date"]');
    caption.addEventListener('input', () => {
      item.caption = caption.value;
      queueCollectionSave('photos');
    });
    date.addEventListener('change', () => {
      item.date = date.value;
      queueCollectionSave('photos');
    });
    card.querySelectorAll('[data-move]').forEach((btn) => {
      btn.addEventListener('click', () => moveCollectionItem('photos', i, Number(btn.dataset.move)));
    });
    card.querySelector('[data-del]').addEventListener('click', () => deleteCollectionItem('photos', i));
  });

  renderBanner();
}

/* ---------------------------------- 专辑 ---------------------------------- */

function renderAlbums() {
  const items = state.albums || [];
  $('#main-inner').innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">专辑</h1>
        <p class="page-sub">封面存在 <code>content/albums/</code>。文件名写成「歌手 - 专辑名.jpg」，会自动拆开填好。</p>
      </div>
      <button class="btn btn-primary" type="button" id="add-albums">添加专辑封面</button>
    </div>
    <div id="banner-slot"></div>
    ${
      items.length
        ? `<div class="album-grid">${items
            .map((it, i) => {
              const src = it.remote ? it.cover : `/albums/${encodeURIComponent(it.cover)}`;
              return `
          <figure class="album-card" data-i="${i}">
            <div class="album-cover"><img src="${esc(src)}" alt="" loading="lazy"></div>
            <div class="item-fields">
              <input data-field="title" type="text" placeholder="专辑名" value="${esc(it.title || '')}">
              <input data-field="artist" type="text" placeholder="歌手" value="${esc(it.artist || '')}">
              <div class="two-col">
                <input data-field="date" type="date" value="${esc(it.date || '')}">
                <input data-field="note" type="text" placeholder="备注" value="${esc(it.note || '')}">
              </div>
              <input data-field="link" type="url" placeholder="链接（可不填）" value="${esc(it.link || '')}">
              <div class="item-actions end">
                <button class="icon-btn" type="button" data-move="-1" ${i === 0 ? 'disabled' : ''} title="往前挪">↑</button>
                <button class="icon-btn" type="button" data-move="1" ${i === items.length - 1 ? 'disabled' : ''} title="往后挪">↓</button>
                <button class="icon-btn danger" type="button" data-del title="删除这张封面">删除</button>
              </div>
            </div>
          </figure>`;
            })
            .join('')}</div>`
        : `<div class="empty">
            <p class="empty-title">还没有专辑封面。</p>
            <p>点右上角「添加专辑封面」，把最近在听的唱片封面丢进来。文件名带「歌手 - 专辑名」的话，标题会自动填好。</p>
          </div>`
    }
    <p class="foot-hint">改动会自动保存并重新生成网站。备注和链接都可以留空。</p>`;

  $('#add-albums').addEventListener('click', () => addFiles('albums', 'image/*'));

  $$('#main-inner .album-card').forEach((card) => {
    const i = Number(card.dataset.i);
    const item = state.albums[i];
    if (!item) return;
    card.querySelectorAll('[data-field]').forEach((input) => {
      const field = input.dataset.field;
      const eventName = input.type === 'date' ? 'change' : 'input';
      input.addEventListener(eventName, () => {
        item[field] = input.value;
        queueCollectionSave('albums');
      });
    });
    card.querySelectorAll('[data-move]').forEach((btn) => {
      btn.addEventListener('click', () => moveCollectionItem('albums', i, Number(btn.dataset.move)));
    });
    card.querySelector('[data-del]').addEventListener('click', () => deleteCollectionItem('albums', i));
  });

  renderBanner();
}

/* ---------------------------------- 声音 ---------------------------------- */

function mediaSrcForAttr(src) {
  if (/^https?:\/\//i.test(src) || /^\/\//.test(src) || src.startsWith('/')) return src;
  return `/media/${encodeURIComponent(src.replace(/\\/g, '/').split('/').pop())}`;
}

function mediaStageHtml(it) {
  const problem = mediaProblem(it);
  if (problem) {
    return `<div class="media-empty">${esc(it.type === 'embed' ? '填好嵌入地址后，这里会显示说明。' : '填好地址后，这里可以试听 / 试看。')}</div>`;
  }
  const src = String(it.src).trim();
  if (it.type === 'embed') {
    return `<div class="media-embed"><span>嵌入播放器 / 直播</span><code>${esc(src)}</code></div>`;
  }
  const attr = mediaSrcForAttr(src);
  if (it.type === 'video') {
    return `<video controls preload="metadata" src="${esc(attr)}"${it.poster ? ` poster="${esc(it.poster)}"` : ''}></video>`;
  }
  return `<div class="media-audio">${it.cover ? `<img class="media-cover" src="${esc(it.cover)}" alt="">` : ''}<audio controls preload="metadata" src="${esc(attr)}"></audio></div>`;
}

function renderMedia() {
  const items = state.media || [];
  $('#main-inner').innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">声音</h1>
        <p class="page-sub">放的歌、录的视频，或者一个直播 / 播客播放器。文件在 <code>content/media/</code>，大文件建议直接用网络地址。</p>
      </div>
      <div class="cover-btns">
        <button class="btn" type="button" id="add-embed">添加网络链接</button>
        <button class="btn btn-primary" type="button" id="add-media">上传声音 / 视频</button>
      </div>
    </div>
    <div id="banner-slot"></div>
    ${
      items.length
        ? `<div class="media-list">${items
            .map((it, i) => {
              const problem = mediaProblem(it);
              const onlyCover = it.type === 'audio';
              return `
          <div class="media-card" data-i="${i}">
            <div class="media-stage">${mediaStageHtml(it)}</div>
            <div class="media-fields">
              <div class="media-row">
                <select data-field="type" aria-label="类型">
                  <option value="audio" ${it.type === 'audio' ? 'selected' : ''}>声音</option>
                  <option value="video" ${it.type === 'video' ? 'selected' : ''}>视频</option>
                  <option value="embed" ${it.type === 'embed' ? 'selected' : ''}>嵌入 / 直播</option>
                </select>
                <input data-field="title" type="text" placeholder="标题" value="${esc(it.title || '')}">
              </div>
              <label class="field"><span>地址 <i>网络地址（https://…）或上传后的本地文件</i></span>
                <input data-field="src" type="text" placeholder="https://… 或 /media/xxx.mp3" value="${esc(it.src || '')}" spellcheck="false"></label>
              <div class="media-row">
                <input data-field="date" type="date" value="${esc(it.date || '')}">
                <input data-field="note" type="text" placeholder="说明（可不填）" value="${esc(it.note || '')}">
              </div>
              ${
                onlyCover
                  ? `<input data-field="cover" type="text" placeholder="封面图地址（可不填，例如 /images/xxx.jpg）" value="${esc(it.cover || '')}">`
                  : it.type === 'video'
                    ? `<input data-field="poster" type="text" placeholder="视频封面地址（可不填，例如 /images/xxx.jpg）" value="${esc(it.poster || '')}">`
                    : ''
              }
              <div class="item-hint" ${problem ? '' : 'hidden'}>${esc(problem)}</div>
              <div class="item-actions end">
                <button class="icon-btn" type="button" data-move="-1" ${i === 0 ? 'disabled' : ''} title="往前挪">↑</button>
                <button class="icon-btn" type="button" data-move="1" ${i === items.length - 1 ? 'disabled' : ''} title="往后挪">↓</button>
                <button class="icon-btn danger" type="button" data-del title="删除这一项">删除</button>
              </div>
            </div>
          </div>`;
            })
            .join('')}</div>`
        : `<div class="empty">
            <p class="empty-title">还没有声音。</p>
            <p>点「上传声音 / 视频」放一首歌或一段视频；也可以点「添加网络链接」，填入直播或播客播放器的嵌入地址。</p>
          </div>`
    }
    <p class="foot-hint">改动会自动保存并重新生成网站。mp3、m4a、wav、flac、mp4、webm 等常见格式都行。</p>`;

  $('#add-media').addEventListener('click', () => addFiles('media', 'audio/*,video/*'));
  $('#add-embed').addEventListener('click', () => {
    state.media.push({ type: 'embed', src: '', title: '', note: '', cover: '', poster: '', date: '' });
    renderMedia();
    const cards = $$('#main-inner .media-card');
    const last = cards[cards.length - 1];
    if (last) {
      const srcInput = last.querySelector('[data-field="src"]');
      if (srcInput) {
        srcInput.scrollIntoView({ block: 'center' });
        srcInput.focus();
      }
    }
  });

  $$('#main-inner .media-card').forEach((card) => {
    const i = Number(card.dataset.i);
    const item = state.media[i];
    if (!item) return;

    const typeSelect = card.querySelector('[data-field="type"]');
    typeSelect.addEventListener('change', () => {
      item.type = typeSelect.value;
      queueCollectionSave('media');
      renderMedia();
    });

    const srcInput = card.querySelector('[data-field="src"]');
    srcInput.addEventListener('input', () => {
      item.src = srcInput.value;
      updateMediaHints();
      queueCollectionSave('media');
    });
    srcInput.addEventListener('change', () => {
      item.src = srcInput.value;
      if (ui.tab === 'media') renderMedia();
    });

    card.querySelectorAll('[data-field]').forEach((input) => {
      const field = input.dataset.field;
      if (field === 'type' || field === 'src') return;
      const eventName = input.type === 'date' ? 'change' : 'input';
      input.addEventListener(eventName, () => {
        item[field] = input.value;
        queueCollectionSave('media');
      });
    });

    card.querySelectorAll('[data-move]').forEach((btn) => {
      btn.addEventListener('click', () => moveCollectionItem('media', i, Number(btn.dataset.move)));
    });
    card.querySelector('[data-del]').addEventListener('click', () => deleteCollectionItem('media', i));
  });

  renderBanner();
}

function updateMediaHints() {
  $$('#main-inner .media-card').forEach((card) => {
    const i = Number(card.dataset.i);
    const item = state.media[i];
    const hint = card.querySelector('.item-hint');
    if (!item || !hint) return;
    const problem = mediaProblem(item);
    hint.textContent = problem;
    hint.hidden = !problem;
  });
}

/* ---------------------------------- 站点文案 ---------------------------------- */

function markSettingsDirty(dirty = true) {
  ui.settingsDirty = dirty;
  const el = $('#settings-dirty');
  if (el) {
    el.textContent = dirty ? '有修改，还没保存' : '已保存';
    el.classList.toggle('dirty', dirty);
  }
  renderStatus();
}

function renderSettings() {
  if (!ui.settings) ui.settings = clone(state.config || {});
  const c = ui.settings;

  if (state.configError) {
    $('#main-inner').innerHTML = `
      <div class="editor-head">
        <div><h1 class="page-title">站点文案</h1><p class="page-sub">名字、开场白和自我介绍，都写在 site.config.json 里。</p></div>
      </div>
      <div id="banner-slot"></div>
      <div class="banner banner-error"><strong>site.config.json 现在读不出来</strong><pre>${esc(state.configError)}</pre><span>可以先手动打开 site.config.json 修好格式，再回来这里编辑。</span></div>`;
    renderBanner();
    return;
  }

  $('#main-inner').innerHTML = `
    <div class="editor-head">
      <div>
        <h1 class="page-title">站点文案</h1>
        <p class="page-sub">名字、开场白和自我介绍。改完保存，星系版和简约版都会跟着变。</p>
      </div>
      <div class="editor-actions">
        <span class="dirty-mark ${ui.settingsDirty ? 'dirty' : ''}" id="settings-dirty">${ui.settingsDirty ? '有修改，还没保存' : '已保存'}</span>
        <button class="btn btn-primary" type="button" id="save-settings">保存</button>
      </div>
    </div>
    <div id="banner-slot"></div>
    <div class="form-error" id="settings-error" hidden></div>
    <div class="settings-form">
      <label class="field"><span>站点名称</span><input data-key="title" type="text" value="${esc(c.title ?? '')}" placeholder="胡语录"></label>
      <label class="field"><span>副标题 <i>显示在站名下面那一行</i></span><input data-key="subtitle" type="text" value="${esc(c.subtitle ?? '')}"></label>
      <label class="field"><span>星系首页开场白</span><textarea data-key="intro" rows="2">${esc(c.intro ?? '')}</textarea></label>
      <label class="field"><span>简约版开场白 <i>「离开星系」后纸面上的那句</i></span><textarea data-key="simpleIntro" rows="2">${esc(
        c.simpleIntro ?? ''
      )}</textarea></label>
      <label class="field"><span>简约版右栏自述 <i>「这里是谁」里的那段话</i></span><textarea data-key="simpleNote" rows="3">${esc(
        c.simpleNote ?? ''
      )}</textarea></label>
      <label class="field"><span>搜索描述 <i>给搜索引擎看的一两句话</i></span><textarea data-key="description" rows="2">${esc(
        c.description ?? ''
      )}</textarea></label>
      <div class="form-grid two">
        <label class="field"><span>署名</span><input data-key="author" type="text" value="${esc(c.author ?? '')}"></label>
        <label class="field"><span>页脚小字</span><input data-key="footerNote" type="text" value="${esc(c.footerNote ?? '')}"></label>
      </div>
      <div class="form-grid two">
        <label class="field"><span>起始年份</span><input data-key="since" type="number" value="${esc(c.since ?? '')}"></label>
        <label class="field"><span>本地预览端口 <i>一般不用改</i></span><input data-key="port" type="number" value="${esc(
          c.port ?? ''
        )}"></label>
      </div>
      <label class="field"><span>网站地址 <i>本地保持默认即可；用 GitHub 部署时会自动替换成真实网址</i></span><input data-key="siteUrl" type="url" value="${esc(
        c.siteUrl ?? ''
      )}"></label>
    </div>
    <p class="foot-hint">保存后会写回 <code>site.config.json</code> 并重新生成网站。</p>`;

  $('#save-settings').addEventListener('click', saveSettings);

  $$('#main-inner .settings-form [data-key]').forEach((input) => {
    input.addEventListener('input', () => {
      ui.settings[input.dataset.key] = input.value;
      markSettingsDirty(true);
      clearFormError('settings-error');
    });
  });

  renderBanner();
}

async function saveSettings() {
  const c = ui.settings;
  if (!c || ui.saving) return;
  clearFormError('settings-error');
  if (!String(c.title || '').trim()) return showFormError('settings-error', '站点名称不能空着。');
  const siteUrl = String(c.siteUrl || '').trim();
  if (siteUrl && !/^https?:\/\//i.test(siteUrl)) {
    return showFormError('settings-error', '网站地址要以 http:// 或 https:// 开头。');
  }
  const since = Number(c.since);
  if (!Number.isInteger(since) || since < 1900 || since > 3000) {
    return showFormError('settings-error', '起始年份写四位数字的年份，比如 2026。');
  }
  const port = Number(c.port);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    return showFormError('settings-error', '本地预览端口要写 1024 到 65535 之间的整数。');
  }

  ui.saving = true;
  renderStatus();
  try {
    const res = await api('/api/config', {
      method: 'PUT',
      body: { config: { ...c, title: String(c.title).trim(), siteUrl, since, port } },
    });
    ui.settingsDirty = false;
    await reloadState();
    setBuild(res.build);
    if (ui.tab === 'settings') {
      ui.settings = clone(state.config || res.config || {});
      renderMain();
    }
    toast(res.build.ok ? '文案保存好了' : '保存好了，但网站生成有提示，看上方说明', res.build.ok ? 'ok' : 'warn');
  } catch (err) {
    showFormError('settings-error', err.message);
  } finally {
    ui.saving = false;
    renderStatus();
  }
}

/* ---------------------------------- 关于页 ---------------------------------- */

let aboutPreviewCache = { text: null, html: '' };
let aboutPreviewTimer = null;

function markAboutDirty(dirty = true) {
  ui.aboutDirty = dirty;
  const el = $('#about-dirty');
  if (el) {
    el.textContent = dirty ? '有修改，还没保存' : '已保存';
    el.classList.toggle('dirty', dirty);
  }
  renderStatus();
}

function currentAboutPreviewHtml() {
  return ui.about && aboutPreviewCache.text === ui.about.body ? aboutPreviewCache.html : '';
}

function renderAboutPreview(html) {
  const a = ui.about;
  const box = $('#about-preview');
  if (!a || !box) return;
  box.innerHTML = `<article class="pv-article">
    <h1 class="pv-title">${esc(a.title || '关于')}</h1>
    ${a.description ? `<div class="pv-meta">${esc(a.description)}</div>` : ''}
    <div class="pv-body">${html || '<p class="pv-placeholder">这一页还是空的。</p>'}</div>
  </article>`;
}

function scheduleAboutPreview(delay = 260) {
  clearTimeout(aboutPreviewTimer);
  aboutPreviewTimer = setTimeout(async () => {
    const a = ui.about;
    if (!a) return;
    const text = a.body;
    if (aboutPreviewCache.text === text) {
      renderAboutPreview(aboutPreviewCache.html);
      return;
    }
    try {
      const html = await mdPreview(text);
      aboutPreviewCache = { text, html };
      if (ui.about && ui.about.body === text) renderAboutPreview(html);
    } catch {
      /* ignore */
    }
  }, delay);
}

function renderAbout() {
  if (!ui.about) ui.about = { ...state.about };
  const a = ui.about;

  $('#main-inner').innerHTML = `
    <div class="editor-head">
      <div>
        <h1 class="page-title">关于页</h1>
        <p class="page-sub">网站上「关于」那一页。写点自己是谁、这里在放些什么。</p>
      </div>
      <div class="editor-actions">
        <span class="dirty-mark ${ui.aboutDirty ? 'dirty' : ''}" id="about-dirty">${ui.aboutDirty ? '有修改，还没保存' : '已保存'}</span>
        <button class="btn btn-primary" type="button" id="save-about">保存</button>
      </div>
    </div>
    <div id="banner-slot"></div>
    <div class="form-error" id="about-error" hidden></div>
    <div class="about-editor">
      <div class="about-form">
        <label class="field"><span>页面标题</span><input id="about-title" type="text" value="${esc(a.title || '关于')}" placeholder="关于"></label>
        <label class="field"><span>标题下的小字 <i>可不填</i></span><input id="about-desc" type="text" value="${esc(
          a.description || ''
        )}"></label>
        <div class="body-head">
          <span class="field-label">正文</span>
          <div class="md-tools">
            <button type="button" data-md="h2">小标题</button>
            <button type="button" data-md="bold">粗体</button>
            <button type="button" data-md="quote">引用</button>
            <button type="button" data-md="list">列表</button>
            <button type="button" data-md="link">链接</button>
            <button type="button" data-md="image">图片</button>
          </div>
        </div>
        <textarea class="body-input" id="about-body" spellcheck="false" placeholder="写点什么……">${esc(a.body || '')}</textarea>
      </div>
      <aside class="post-editor-preview">
        <div class="preview-label">预览 <i>保存后才会出现在网站上</i></div>
        <div class="preview-paper" id="about-preview"></div>
      </aside>
    </div>`;

  $('#save-about').addEventListener('click', saveAbout);

  const titleInput = $('#about-title');
  titleInput.addEventListener('input', () => {
    a.title = titleInput.value;
    markAboutDirty(true);
    renderAboutPreview(currentAboutPreviewHtml());
  });
  const descInput = $('#about-desc');
  descInput.addEventListener('input', () => {
    a.description = descInput.value;
    markAboutDirty(true);
    renderAboutPreview(currentAboutPreviewHtml());
  });
  const bodyInput = $('#about-body');
  bodyInput.addEventListener('input', () => {
    a.body = bodyInput.value;
    markAboutDirty(true);
    clearFormError('about-error');
    scheduleAboutPreview();
  });

  $$('#main-inner .md-tools button').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyMdTool(btn.dataset.md, bodyInput, (nextValue, selStart, selEnd) => {
        bodyInput.value = nextValue;
        bodyInput.focus();
        bodyInput.setSelectionRange(selStart, selEnd);
        a.body = nextValue;
        markAboutDirty(true);
        clearFormError('about-error');
        scheduleAboutPreview();
      });
    });
  });

  renderAboutPreview(currentAboutPreviewHtml());
  scheduleAboutPreview(0);
  renderBanner();
}

async function saveAbout() {
  const a = ui.about;
  if (!a || ui.saving) return;
  clearFormError('about-error');
  ui.saving = true;
  renderStatus();
  try {
    const res = await api('/api/about', {
      method: 'PUT',
      body: { title: a.title || '关于', description: a.description || '', body: a.body || '' },
    });
    ui.aboutDirty = false;
    await reloadState();
    setBuild(res.build);
    if (ui.tab === 'about') {
      ui.about = { ...state.about };
      renderMain();
    }
    toast(res.build.ok ? '关于页保存好了' : '保存好了，但网站生成有提示，看上方说明', res.build.ok ? 'ok' : 'warn');
  } catch (err) {
    showFormError('about-error', err.message);
  } finally {
    ui.saving = false;
    renderStatus();
  }
}

/* ---------------------------------- 启动 ---------------------------------- */

function bindGlobal() {
  $$('.nav-item').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

  const rebuildBtn = $('#rebuild-btn');
  rebuildBtn.addEventListener('click', async () => {
    if (ui.busyCount > 0) return;
    await withBusy('正在重新生成…', async () => {
      try {
        const res = await api('/api/rebuild', { method: 'POST' });
        setBuild(res.build);
        toast(res.build.ok ? '网站已经重新生成' : '生成遇到问题，看正文上方提示', res.build.ok ? 'ok' : 'warn');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (ui.tab === 'posts' && ui.post) savePost();
      else if (ui.tab === 'settings') saveSettings();
      else if (ui.tab === 'about') saveAbout();
    }
  });

  window.addEventListener('beforeunload', (e) => {
    const dirtyForm =
      (ui.tab === 'posts' && ui.post && ui.postDirty) ||
      (ui.tab === 'settings' && ui.settingsDirty) ||
      (ui.tab === 'about' && ui.aboutDirty);
    const pendingAuto = pendingKinds.size > 0;
    if (dirtyForm || pendingAuto) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  window.addEventListener('pagehide', () => {
    if (pendingKinds.size > 0) {
      for (const kind of Array.from(pendingKinds)) {
        try {
          fetch(`/api/${kind}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: collectionPayload(kind) }),
            keepalive: true,
          });
        } catch {
          /* ignore */
        }
      }
    }
  });
}

async function boot() {
  bindGlobal();
  try {
    const snapshot = await api('/api/state');
    applyState(snapshot);
    renderMain();
  } catch (err) {
    $('#main-inner').innerHTML = `<div class="empty">
      <p class="empty-title">没能连上编辑台</p>
      <p>${esc(err.message)}</p>
    </div>`;
    const dot = $('#status-dot');
    const text = $('#status-text');
    if (dot) dot.className = 'status-dot err';
    if (text) text.textContent = '连接失败，请重新打开编辑台';
  }
}

boot();
