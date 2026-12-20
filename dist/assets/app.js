/* 胡语录 · 小星系里的交互：行星面板、搜索、复制。
   没有主题切换，没有滚动动画。 */
(function () {
  'use strict';

  var body = document.body;
  var prefix = body.getAttribute('data-prefix') || '';

  /* ------------------------------ 滚动锁 ------------------------------ */

  var locks = { panel: false, search: false };

  function syncScrollLock() {
    body.classList.toggle('no-scroll', locks.panel || locks.search);
  }

  /* ------------------------------ 行星面板 ------------------------------ */

  var panel = document.querySelector('[data-panel]');
  var panelBackdrop = document.querySelector('[data-panel-backdrop]');
  var panelClose = document.querySelector('[data-panel-close]');
  var panelScroll = document.querySelector('[data-panel-scroll]');
  var panelOpenKind = null;
  var lastPlanetTrigger = null;

  if (panel) {
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    if (!panel.hasAttribute('tabindex')) panel.setAttribute('tabindex', '-1');

    var planetButtons = Array.prototype.slice.call(document.querySelectorAll('[data-planet-open]'));
    var planetViews = Array.prototype.slice.call(panel.querySelectorAll('[data-panel-view]'));

    var syncPlanetButtons = function (kind) {
      planetButtons.forEach(function (btn) {
        var active = Boolean(kind) && btn.getAttribute('data-planet-open') === kind;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-expanded', active ? 'true' : 'false');
      });
    };

    var emitPlanet = function (kind) {
      try {
        window.dispatchEvent(new CustomEvent('hu-planet', { detail: { kind: kind || null } }));
      } catch (e) { /* ignore */ }
    };

    var openPanel = function (kind, trigger) {
      if (!kind) return;
      var targetView = null;
      planetViews.forEach(function (view) {
        var show = view.getAttribute('data-panel-view') === kind;
        view.hidden = !show;
        if (show) targetView = view;
      });
      if (!targetView) return;

      panelOpenKind = kind;
      if (trigger && panelOpenKind !== trigger.getAttribute('data-planet-open')) trigger = null;
      if (trigger && !body.classList.contains('panel-open')) lastPlanetTrigger = trigger;
      panel.setAttribute('data-panel-kind', kind);
      panel.setAttribute('aria-hidden', 'false');
      body.classList.add('panel-open');
      locks.panel = true;
      syncScrollLock();
      syncPlanetButtons(kind);
      emitPlanet(kind);
      if (panelScroll) panelScroll.scrollTop = 0;
      if (panelClose) {
        window.requestAnimationFrame(function () { panelClose.focus({ preventScroll: true }); });
      }
    };

    var closePanel = function (restoreFocus) {
      if (!panelOpenKind) return;
      panelOpenKind = null;
      panel.setAttribute('aria-hidden', 'true');
      body.classList.remove('panel-open');
      locks.panel = false;
      syncScrollLock();
      syncPlanetButtons(null);
      emitPlanet(null);
      if (restoreFocus !== false) {
        var back = lastPlanetTrigger;
        lastPlanetTrigger = null;
        if (back && typeof back.focus === 'function' && document.contains(back)) {
          back.focus({ preventScroll: true });
        }
      }
    };

    document.addEventListener('click', function (event) {
      var target = event.target && event.target.closest ? event.target.closest('[data-planet-open]') : null;
      if (!target) return;
      openPanel(target.getAttribute('data-planet-open'), target);
    });

    if (panelClose) panelClose.addEventListener('click', function () { closePanel(true); });
    if (panelBackdrop) panelBackdrop.addEventListener('click', function () { closePanel(true); });

    panel.addEventListener('keydown', function (event) {
      if (event.key !== 'Tab') return;
      var focusables = Array.prototype.slice.call(panel.querySelectorAll('a[href], button:not([disabled]), audio[controls], video[controls], iframe, [tabindex="0"]'));
      focusables = focusables.filter(function (el) { return el.offsetParent !== null; });
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' || !panelOpenKind) return;
      var searchOverlay = document.querySelector('[data-search]');
      if (searchOverlay && !searchOverlay.hidden) return;
      event.preventDefault();
      closePanel(true);
    });
  }

  /* ------------------------------ 复制 ------------------------------ */

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) {
      return false;
    }
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function flashLabel(btn, label, ms) {
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.textContent = label;
    window.clearTimeout(btn._labelTimer);
    btn._labelTimer = window.setTimeout(function () { btn.textContent = btn.dataset.label; }, ms || 1600);
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-copy]'), function (btn) {
    btn.addEventListener('click', function () {
      var block = btn.closest('.code-block');
      var code = block ? block.querySelector('pre code') : null;
      if (!code) return;
      copyText(code.innerText.replace(/\n$/, '')).then(function (ok) {
        flashLabel(btn, ok ? '已复制' : '复制失败', 1600);
      });
    });
  });

  var shareBtn = document.querySelector('[data-copy-link]');
  if (shareBtn) {
    shareBtn.addEventListener('click', function () {
      copyText(window.location.href.split('#')[0]).then(function (ok) {
        flashLabel(shareBtn, ok ? '链接已复制' : '复制失败，请手动复制', 2000);
      });
    });
  }

  /* ------------------------------ 搜索（只搜文章） ------------------------------ */

  var overlay = document.querySelector('[data-search]');
  if (overlay) initSearch(overlay);

  function initSearch(overlayEl) {
    var input = overlayEl.querySelector('[data-search-input]');
    var resultsEl = overlayEl.querySelector('[data-search-results]');
    var closeBtn = overlayEl.querySelector('[data-search-close]');
    var openers = Array.prototype.slice.call(document.querySelectorAll('[data-search-open]'));
    var index = null;
    var loading = null;
    var lastFocus = null;
    var results = [];
    var activeIndex = -1;

    function escapeHtml(str) {
      return String(str == null ? '' : str).replace(/[&<>"']/g, function (ch) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
      });
    }

    function escapeRegExp(str) {
      return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function highlight(text, tokens) {
      var safe = escapeHtml(text);
      if (!tokens.length) return safe;
      var pattern = tokens.slice().sort(function (a, b) { return b.length - a.length; }).map(escapeRegExp).join('|');
      if (!pattern) return safe;
      try {
        return safe.replace(new RegExp('(' + pattern + ')', 'gi'), '<mark>$1</mark>');
      } catch (e) {
        return safe;
      }
    }

    function loadIndex() {
      if (index) return Promise.resolve(index);
      if (!loading) {
        loading = new Promise(function (resolve) {
          var script = document.createElement('script');
          script.src = prefix + 'search-index.js';
          script.async = true;
          script.onload = function () {
            index = Array.isArray(window.__SEARCH_INDEX__) ? window.__SEARCH_INDEX__ : [];
            resolve(index);
          };
          script.onerror = function () { loading = null; resolve([]); };
          document.head.appendChild(script);
        });
      }
      return loading;
    }

    function snippetFor(doc, tokens) {
      var excerpt = doc.excerpt || '';
      var lowerExcerpt = excerpt.toLowerCase();
      if (tokens.some(function (t) { return lowerExcerpt.indexOf(t) !== -1; }) || !doc.content) return excerpt;
      var lower = doc.content.toLowerCase();
      for (var k = 0; k < tokens.length; k++) {
        var at = lower.indexOf(tokens[k]);
        if (at !== -1) {
          var start = Math.max(0, at - 26);
          return (start > 0 ? '…' : '') + doc.content.slice(start, at + 70) + '…';
        }
      }
      return excerpt;
    }

    function search(raw) {
      var q = raw.trim().toLowerCase();
      if (!q || !index) return [];
      var tokens = q.split(/\s+/).filter(Boolean);
      var out = [];
      index.forEach(function (doc) {
        var title = String(doc.title || '').toLowerCase();
        var tags = (doc.tags || []).join(' ').toLowerCase();
        var excerpt = String(doc.excerpt || '').toLowerCase();
        var content = String(doc.content || '').toLowerCase();
        var all = tokens.every(function (t) {
          return title.indexOf(t) !== -1 || tags.indexOf(t) !== -1 || excerpt.indexOf(t) !== -1 || content.indexOf(t) !== -1;
        });
        if (!all) return;
        var score = 0;
        tokens.forEach(function (t) {
          if (title.indexOf(t) !== -1) score += 10;
          if (tags.indexOf(t) !== -1) score += 5;
          if (excerpt.indexOf(t) !== -1) score += 3;
          if (content.indexOf(t) !== -1) score += 1;
        });
        out.push({ doc: doc, score: score });
      });
      out.sort(function (a, b) { return b.score - a.score || String(b.doc.date || '').localeCompare(String(a.doc.date || '')); });
      return out.slice(0, 12).map(function (item) { return item.doc; });
    }

    function setActive(next) {
      if (!results.length) return;
      activeIndex = ((next % results.length) + results.length) % results.length;
      var nodes = resultsEl.querySelectorAll('.search-result');
      Array.prototype.forEach.call(nodes, function (node, idx) {
        var active = idx === activeIndex;
        node.classList.toggle('is-active', active);
        if (active && node.scrollIntoView) node.scrollIntoView({ block: 'nearest' });
      });
    }

    function render(raw) {
      var q = raw.trim();
      if (!index) {
        resultsEl.innerHTML = '<div class="search-empty">正在准备搜索…</div>';
        return;
      }
      if (!index.length) {
        results = [];
        activeIndex = -1;
        resultsEl.innerHTML = '<div class="search-empty">还没有文章。等以后写了，就能在这里搜到。</div>';
        return;
      }
      if (!q) {
        results = [];
        activeIndex = -1;
        resultsEl.innerHTML = '<div class="search-empty">输入关键词，搜文章标题、标签或正文。</div>';
        return;
      }
      var tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
      results = search(q);
      activeIndex = results.length ? 0 : -1;
      if (!results.length) {
        resultsEl.innerHTML = '<div class="search-empty">没找到和「' + escapeHtml(q) + '」有关的文章。</div>';
        return;
      }
      var html = '<div class="search-group-title">找到 ' + results.length + ' 篇</div>';
      results.forEach(function (doc, i) {
        html += '<a class="search-result' + (i === 0 ? ' is-active' : '') + '" href="' + escapeHtml(prefix + doc.url) + '" data-search-result="' + i + '">'
          + '<span class="search-result-title">' + highlight(doc.title, tokens) + '</span>'
          + '<span class="search-result-meta"><span>' + escapeHtml(doc.date || '') + '</span>'
          + (doc.tags || []).map(function (t) { return '<span># ' + escapeHtml(t) + '</span>'; }).join('')
          + '</span><span class="search-result-excerpt">' + highlight(snippetFor(doc, tokens), tokens) + '</span></a>';
      });
      resultsEl.innerHTML = html;
    }

    function openSearch() {
      lastFocus = document.activeElement;
      overlayEl.hidden = false;
      locks.search = true;
      syncScrollLock();
      input.value = '';
      window.requestAnimationFrame(function () { input.focus(); });
      if (index) render('');
      else {
        resultsEl.innerHTML = '<div class="search-empty">正在准备搜索…</div>';
        loadIndex().then(function () { if (!overlayEl.hidden) render(input.value); });
      }
    }

    function closeSearch() {
      if (overlayEl.hidden) return;
      overlayEl.hidden = true;
      locks.search = false;
      syncScrollLock();
      if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    }

    openers.forEach(function (btn) { btn.addEventListener('click', openSearch); });
    if (closeBtn) closeBtn.addEventListener('click', closeSearch);
    overlayEl.addEventListener('mousedown', function (event) { if (event.target === overlayEl) closeSearch(); });
    input.addEventListener('input', function () { if (index) render(input.value); });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (results.length) setActive(activeIndex + 1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (results.length) setActive(activeIndex - 1);
      } else if (event.key === 'Enter' && results.length && results[activeIndex]) {
        event.preventDefault();
        window.location.href = prefix + results[activeIndex].url;
      }
    });
    resultsEl.addEventListener('mousemove', function (event) {
      var target = event.target && event.target.closest ? event.target.closest('.search-result') : null;
      if (!target) return;
      var i = Number(target.getAttribute('data-search-result'));
      if (Number.isInteger(i) && i >= 0 && i !== activeIndex) setActive(i);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !overlayEl.hidden) { closeSearch(); return; }
      var target = event.target;
      var typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      var isSlash = event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey;
      var isChord = (event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 'k';
      if (isSlash || isChord) {
        event.preventDefault();
        if (overlayEl.hidden) openSearch(); else input.focus();
      }
    });
    overlayEl.addEventListener('keydown', function (event) {
      if (event.key !== 'Tab') return;
      var focusables = Array.prototype.slice.call(overlayEl.querySelectorAll('a[href], button:not([disabled]), input:not([disabled])'));
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
  }

  /* ------------------------------ 星系 / 简约博客 ------------------------------ */

  var docEl = document.documentElement;
  var viewButtons = Array.prototype.slice.call(document.querySelectorAll('[data-view-toggle]'));
  var skipLink = document.querySelector('.skip-link');
  var galaxyLoading = false;

  function isSimpleView() {
    return docEl.classList.contains('view-simple');
  }

  function syncViewUi() {
    var simple = isSimpleView();
    viewButtons.forEach(function (btn) {
      btn.setAttribute('title', simple ? '进入 3D 星系首页' : '切换到简约博客');
      btn.setAttribute('aria-label', simple ? '进入星系，切换到 3D 星系首页' : '离开星系，切换到简约博客');
    });
    if (skipLink) skipLink.setAttribute('href', simple ? '#simple-main' : '#main');
    docEl.dataset.view = simple ? 'simple' : 'cosmos';
  }

  /* 简约版不加载 Three.js；只有真正进入星系时才按需拉取星系模块。 */
  function startGalaxy() {
    if (galaxyLoading) return;
    if (!document.getElementById('cosmos-canvas')) return;
    galaxyLoading = true;
    var url = new URL(prefix + 'assets/galaxy.js', window.location.href).href;
    import(url).catch(function (error) {
      galaxyLoading = false;
      docEl.classList.add('cosmos-fallback-on');
      docEl.classList.remove('is-ready');
      if (window.console && console.error) console.error('胡语录：小星系加载失败，已换成静态星空。', error);
    });
  }

  function setView(simple, persist) {
    if (simple === isSimpleView()) return;
    if (simple && panelOpenKind && typeof closePanel === 'function') closePanel(false);
    Array.prototype.forEach.call(document.querySelectorAll('.cosmos-main audio, .cosmos-main video'), function (media) {
      try { media.pause(); } catch (e) { /* ignore */ }
    });
    docEl.classList.toggle('view-simple', simple);
    if (persist !== false) {
      try { localStorage.setItem('huyulu-view', simple ? 'simple' : 'cosmos'); } catch (e) { /* file:// 或隐私模式 */ }
    }
    syncViewUi();
    try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
    if (!simple) startGalaxy();
  }

  viewButtons.forEach(function (btn) {
    btn.addEventListener('click', function () { setView(!isSimpleView()); });
  });
  syncViewUi();
  if (!isSimpleView()) startGalaxy();

  document.documentElement.dataset.appReady = '1';
})();
