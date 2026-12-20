/**
 * 一个零依赖的小型 Markdown 渲染器（面向中文随笔）。
 * 支持：标题、段落、粗体/斜体/删除线、行内代码、代码块、引用、有序/无序列表（可嵌套）、
 * 链接、图片、分隔线、简单表格、目录（h2/h3）与标题锚点。
 * 默认转义所有 HTML，不执行原文中的脚本，安心写生活。
 */

const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/;
const INLINE_RE =
  /`([^`]+)`|!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)|\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g;

export function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(raw) {
  const url = String(raw || '').trim();
  if (/^(javascript|vbscript|data):/i.test(url)) return '#';
  return url;
}

function headingSlug(text) {
  return (
    String(text)
      .toLowerCase()
      .replace(/<[^>]+>/g, '')
      .replace(/[`*_~[\]()]/g, '')
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'section'
  );
}

function stripMarkdown(text) {
  return String(text)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[*_~]/g, '')
    .trim();
}

function renderInline(text, ctx) {
  const tokens = [];
  let s = String(text);

  s = s.replace(INLINE_RE, (match, code, imgAlt, imgSrc, imgTitle, linkText, linkHref, linkTitle) => {
    let html;
    if (code !== undefined) {
      html = `<code>${escapeHtml(code)}</code>`;
    } else if (imgSrc !== undefined) {
      const src = safeUrl(imgSrc);
      html =
        `<img src="${escapeHtml(src)}" alt="${escapeHtml(imgAlt)}" loading="lazy" decoding="async"` +
        (imgTitle ? ` title="${escapeHtml(imgTitle)}"` : '') +
        '>';
    } else {
      const href = safeUrl(linkHref);
      const external = /^https?:\/\//i.test(href);
      html =
        `<a href="${escapeHtml(href)}"` +
        (external ? ' target="_blank" rel="noopener noreferrer"' : '') +
        (linkTitle ? ` title="${escapeHtml(linkTitle)}"` : '') +
        `>${renderInline(linkText, ctx)}</a>`;
    }
    tokens.push(html);
    return `\u0000${tokens.length - 1}\u0000`;
  });

  s = escapeHtml(s);
  s = s.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/~~([^~]+?)~~/g, '<del>$1</del>');
  s = s.replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/\n/g, '<br>');
  s = s.replace(/\u0000(\d+)\u0000/g, (m, i) => tokens[Number(i)] ?? '');
  return s;
}

function countIndent(line) {
  const m = line.match(/^[ \t]*/);
  return m ? m[0].replace(/\t/g, '    ').length : 0;
}

function matchList(line) {
  const m = line.match(/^([ \t]*)([-+*]|\d{1,9}[.)])([ \t]+)(.*)$/);
  if (!m) return null;
  return {
    indent: m[1].replace(/\t/g, '    ').length,
    marker: m[2],
    rest: m[4],
    ordered: /\d/.test(m[2]),
  };
}

function isFence(line) {
  return /^\s{0,3}(`{3,}|~{3,})/.test(line);
}

function isHeading(line) {
  return /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.test(line);
}

function isHr(line) {
  return /^\s{0,3}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/.test(line);
}

function isQuote(line) {
  return /^\s{0,3}>/.test(line);
}

function splitTableRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let k = 0; k < s.length; k++) {
    const ch = s[k];
    if (ch === '\\' && s[k + 1] === '|') {
      cur += '|';
      k++;
    } else if (ch === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function tableAligns(line) {
  if (!line || !line.includes('|')) return null;
  const cells = splitTableRow(line);
  if (!cells.length) return null;
  const aligns = cells.map((c) => {
    if (!/^:?-{3,}:?$/.test(c)) return null;
    if (c.startsWith(':') && c.endsWith(':')) return 'center';
    if (c.endsWith(':')) return 'right';
    if (c.startsWith(':')) return 'left';
    return '';
  });
  return aligns.some((a) => a === null) ? null : aligns;
}

function startsBlock(line, lines, i) {
  return (
    isFence(line) ||
    isHeading(line) ||
    isHr(line) ||
    isQuote(line) ||
    matchList(line) !== null ||
    (line.includes('|') && i + 1 < lines.length && tableAligns(lines[i + 1]) !== null)
  );
}

function renderParagraph(paraLines, ctx, opts = {}) {
  let text = '';
  let pendingBreak = false;

  for (let k = 0; k < paraLines.length; k++) {
    const raw = paraLines[k];
    const hard = /[ \t]{2,}$/.test(raw) || /\\$/.test(raw);
    let line = raw.replace(/[ \t]+$/, '');
    if (hard && line.endsWith('\\')) line = line.slice(0, -1);
    line = line.trim();
    if (k === 0) {
      text = line;
    } else if (pendingBreak) {
      text += '\n' + line;
    } else if (text && line && !CJK.test(text.slice(-1)) && !CJK.test(line[0])) {
      text += ' ' + line;
    } else {
      text += line;
    }
    pendingBreak = hard;
  }
  if (pendingBreak) text += '\n';

  const inline = renderInline(text, ctx);
  if (opts.tight) return inline;
  return `<p>${inline}</p>`;
}

function renderCodeBlock(code, lang) {
  const langLabel = lang ? escapeHtml(lang) : '代码';
  const cls = lang ? ` class="language-${escapeHtml(lang)}"` : '';
  return (
    '<div class="code-block">' +
    '<div class="code-head">' +
    `<span class="code-lang">${langLabel}</span>` +
    '<button type="button" class="copy-btn" data-copy>复制</button>' +
    '</div>' +
    `<pre><code${cls}>${escapeHtml(code)}</code></pre>` +
    '</div>'
  );
}

function parseList(lines, start, ctx) {
  const first = matchList(lines[start]);
  const baseIndent = first.indent;
  const ordered = first.ordered;
  const items = [];
  let loose = false;
  let i = start;

  while (i < lines.length) {
    const m = matchList(lines[i]);
    if (!m || m.indent !== baseIndent || m.ordered !== ordered) break;

    const itemLines = [m.rest];
    const contentIndent = baseIndent + m.marker.length + 1;
    let j = i + 1;
    let pendingBlanks = 0;

    while (j < lines.length) {
      const line = lines[j];
      if (!line.trim()) {
        pendingBlanks++;
        j++;
        continue;
      }
      const ind = countIndent(line);
      if (ind > baseIndent) {
        if (pendingBlanks > 0) {
          for (let k = 0; k < pendingBlanks; k++) itemLines.push('');
          loose = true;
          pendingBlanks = 0;
        }
        itemLines.push(line.slice(Math.min(ind, contentIndent)));
        j++;
        continue;
      }
      // Lazy continuation: plain text directly under an item stays in the item.
      if (pendingBlanks === 0 && !matchList(line) && !startsBlock(line, lines, j)) {
        itemLines.push(line.trim());
        j++;
        continue;
      }
      break;
    }

    if (pendingBlanks > 0) {
      const nextM = j < lines.length ? matchList(lines[j]) : null;
      if (nextM && nextM.indent === baseIndent && nextM.ordered === ordered) loose = true;
    }

    items.push(itemLines);
    i = j;
  }

  const tag = ordered ? 'ol' : 'ul';
  const startNum = ordered ? parseInt(first.marker, 10) : 1;
  const startAttr = ordered && startNum !== 1 ? ` start="${startNum}"` : '';
  const lis = items
    .map((itemLines) => `<li>${parseBlocks(itemLines, ctx, { tight: !loose })}</li>`)
    .join('\n');

  return { html: `<${tag}${startAttr}>\n${lis}\n</${tag}>`, next: i };
}

function parseTable(lines, start, ctx) {
  const header = splitTableRow(lines[start]);
  const aligns = tableAligns(lines[start + 1]) || [];
  const cols = header.length;

  const alignAttr = (idx) => (aligns[idx] ? ` style="text-align:${aligns[idx]}"` : '');
  const headHtml = header.map((cell, idx) => `<th${alignAttr(idx)}>${renderInline(cell, ctx)}</th>`).join('');

  let i = start + 2;
  const rows = [];
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || !line.includes('|')) break;
    const cells = splitTableRow(line);
    const tds = [];
    for (let c = 0; c < cols; c++) tds.push(`<td${alignAttr(c)}>${renderInline(cells[c] ?? '', ctx)}</td>`);
    rows.push(`<tr>${tds.join('')}</tr>`);
    i++;
  }

  const body = rows.length ? `<tbody>${rows.join('')}</tbody>` : '';
  return {
    html: `<div class="table-wrap"><table><thead><tr>${headHtml}</tr></thead>${body}</table></div>`,
    next: i,
  };
}

function parseBlocks(lines, ctx, opts = {}) {
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    if (!raw.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    const fence = raw.match(/^\s{0,3}(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/);
    if (fence) {
      const fenceChar = fence[1][0];
      const fenceLen = fence[1].length;
      const closeRe = new RegExp(`^\\s{0,3}${fenceChar === '`' ? '`' : '~'}{${fenceLen},}\\s*$`);
      const code = [];
      let j = i + 1;
      while (j < lines.length && !closeRe.test(lines[j])) {
        code.push(lines[j]);
        j++;
      }
      out.push(renderCodeBlock(code.join('\n'), fence[2] || ''));
      i = Math.min(j + 1, lines.length);
      continue;
    }

    // Heading
    const heading = raw.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].trim();
      const plain = stripMarkdown(text);
      const baseId = headingSlug(plain);
      let id = baseId;
      let n = 2;
      while (ctx.usedIds.has(id)) id = `${baseId}-${n++}`;
      ctx.usedIds.add(id);
      if (level >= 2 && level <= 3 && !opts.noToc) ctx.toc.push({ level, id, text: plain });
      out.push(
        `<h${level} id="${escapeHtml(id)}">${renderInline(text, ctx)}` +
          `<a class="heading-anchor" href="#${escapeHtml(id)}" aria-hidden="true" tabindex="-1">#</a>` +
          `</h${level}>`
      );
      i++;
      continue;
    }

    // Horizontal rule
    if (isHr(raw)) {
      out.push('<hr>');
      i++;
      continue;
    }

    // Blockquote
    if (isQuote(raw)) {
      const inner = [];
      let j = i;
      while (j < lines.length) {
        const line = lines[j];
        const m = line.match(/^\s{0,3}>\s?(.*)$/);
        if (m) {
          inner.push(m[1]);
          j++;
        } else if (!line.trim()) {
          let k = j;
          while (k < lines.length && !lines[k].trim()) k++;
          if (k < lines.length && isQuote(lines[k])) {
            inner.push('');
            j = k;
          } else break;
        } else if (inner.length && inner[inner.length - 1].trim()) {
          inner.push(line);
          j++;
        } else break;
      }
      out.push(`<blockquote>\n${parseBlocks(inner, ctx)}\n</blockquote>`);
      i = j;
      continue;
    }

    // Table
    if (raw.includes('|') && i + 1 < lines.length && tableAligns(lines[i + 1]) !== null) {
      const table = parseTable(lines, i, ctx);
      out.push(table.html);
      i = table.next;
      continue;
    }

    // List
    if (matchList(raw)) {
      const list = parseList(lines, i, ctx);
      out.push(list.html);
      i = list.next;
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) break;
      if (paraLines.length > 0 && startsBlock(line, lines, i)) break;
      paraLines.push(line);
      i++;
    }
    out.push(renderParagraph(paraLines, ctx, opts));
  }

  return out.join('\n');
}

function rewriteRootUrls(html, prefix) {
  if (!prefix) return html;
  return html.replace(/\b(href|src)="\/(?!\/)/g, `$1="${prefix}`);
}

/**
 * @param {string} source Markdown 正文
 * @param {{ prefix?: string }} options prefix: 页面到站点根目录的相对前缀（文章页为 '../'）
 * @returns {{ html: string, toc: Array<{level:number,id:string,text:string}> }}
 */
export function renderMarkdown(source, options = {}) {
  const ctx = {
    prefix: options.prefix || '',
    toc: [],
    usedIds: new Set(),
  };
  const lines = String(source).replace(/\r\n?/g, '\n').split('\n');
  const html = parseBlocks(lines, ctx).trim();
  return { html: rewriteRootUrls(html, ctx.prefix), toc: ctx.toc };
}

/** 把渲染后的 HTML 粗略转成纯文本，用于字数统计和搜索索引 */
export function htmlToText(html) {
  return String(html)
    .replace(/<div class="code-head">[\s\S]*?<\/div>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}
