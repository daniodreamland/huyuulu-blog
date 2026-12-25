/* 胡语录 · 访问量
 *
 * 用「不蒜子」（busuanzi.ibruce.info）的公开计数接口，记录并显示：
 *   - 站点总访问量 site_pv
 *   - 访客数（按浏览器粗略去重）site_uv
 *   - 当前页面阅读数 page_pv
 *
 * 只做匿名汇总，不设 Cookie、不做个人识别；每次命中一个 [data-visit-box]
 * 显示的页面，浏览器会向不蒜子发一次 JSONP 请求。
 * 本地预览（localhost / 127.0.0.1 / file://）不请求也不计数。
 * 接口超时或失败时，所有计数位置保持隐藏，不影响页面。
 */
(function () {
  'use strict';

  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;

  var host = location.hostname;
  if (
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    /\.local$/i.test(host)
  ) {
    return;
  }

  /* 尊重浏览器的“请勿追踪” */
  if (navigator.doNotTrack === '1' || window.doNotTrack === '1') return;

  var boxes = Array.prototype.slice.call(document.querySelectorAll('[data-visit-box]'));
  var fields = Array.prototype.slice.call(document.querySelectorAll('[data-visit]'));
  if (!boxes.length && !fields.length) return;

  var callbackName =
    '__huyuluVisit_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e8).toString(36);
  var jsonp = null;
  var timer = window.setTimeout(fail, 15000);

  function cleanup() {
    window.clearTimeout(timer);
    if (jsonp && jsonp.parentNode) jsonp.parentNode.removeChild(jsonp);
    jsonp = null;
    try {
      delete window[callbackName];
    } catch (err) {
      window[callbackName] = undefined;
    }
  }

  function fail() {
    cleanup();
  }

  function fill(data) {
    if (!data || typeof data !== 'object') return fail();
    var map = {
      site_pv: data.site_pv,
      site_uv: data.site_uv,
      page_pv: data.page_pv,
    };

    fields.forEach(function (el) {
      var key = el.getAttribute('data-visit');
      var value = map[key];
      if (value === undefined || value === null || value === '') return;
      el.textContent = String(value);
    });

    boxes.forEach(function (box) {
      var children = box.querySelectorAll('[data-visit]');
      if (children.length) {
        var ready = Array.prototype.some.call(children, function (el) {
          var value = map[el.getAttribute('data-visit')];
          return value !== undefined && value !== null && value !== '';
        });
        if (!ready) return;
      }
      box.hidden = false;
    });

    document.documentElement.setAttribute('data-visits-ready', '1');
  }

  window[callbackName] = function (data) {
    cleanup();
    fill(data);
  };

  jsonp = document.createElement('script');
  jsonp.src = 'https://busuanzi.ibruce.info/busuanzi?jsonpCallback=' + encodeURIComponent(callbackName);
  jsonp.async = true;
  jsonp.referrerPolicy = 'no-referrer-when-downgrade';
  jsonp.onerror = fail;
  document.head.appendChild(jsonp);
})();
