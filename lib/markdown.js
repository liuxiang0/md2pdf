'use strict';
/**
 * Markdown → HTML（含 LaTeX 公式预渲染、图片路径解析）
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { fileURLToPath, pathToFileURL } = require('url');
const MarkdownIt = require('markdown-it');
const katex = require('katex');

const MD_EXT = /\.(md|markdown|mdown)$/i;

/**
 * 计算 LaTeX 公式（$...$、$$...$$、\(...\)、\[...\]），替换为占位符，
 * 避免被 markdown 解析破坏（markdown 会吃掉反斜杠、把 * 当强调等）。
 */
function extractMath(md, warnings = []) {
  const store = [];
  let textFallback = 0;
  // 占位符使用随机 nonce，避免用户文档里字面写出的 @@MATH0@@ / @@CODE0@@
  // 与内部占位符冲突（会误替换内容，甚至令 restoreMath 取到 undefined 而崩溃）。
  let nonce;
  do { nonce = crypto.randomBytes(8).toString('hex'); } while (md.includes('@@MD2PDF' + nonce));
  const prefix = '@@MD2PDF' + nonce;
  const codeRe = new RegExp(prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 'C(\\d+)@@', 'g');
  const put = (html) => `${prefix}M${store.push(html) - 1}@@`;

  // 0) 先保护代码块与行内代码：其中的 $ \( \[ 等不应被当作公式
  const codes = [];
  md = md.replace(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`{2}[\s\S]*?`{2}|`[^`\n]+`)/g,
    (m) => `${prefix}C${codes.push(m) - 1}@@`);

  // 1) 空行标记：$\\[7em]$ 或 $\\[7 em]$（LaTeX 的 \\[7em]，原意为“留出若干空行”）
  md = md.replace(/\$[ \t]*\\{1,2}\[[ \t]*([\d.]+)[ \t]*(em|pt|mm|cm)[ \t]*\][ \t]*\$/g,
    (m, n, unit) => put(`@@BLANK:${n}${unit}@@`));

  // 2)~5) 四种公式分隔符：先尝试「纯文本公式」回退，否则走 KaTeX
  const mathHtml = (tex, display) => {
    const safe = safeTextMath(tex);
    if (safe) { textFallback += 1; return put(safe.html); }
    return put(display ? '@@DISPLAY:' + renderKatex(tex, true) : inlineMath(tex));
  };

  // 2) LaTeX 标准行间公式 \[ ... \]
  md = md.replace(/\\\[([\s\S]+?)\\\]/g, (m, tex) => mathHtml(tex.trim(), true));

  // 3) LaTeX 标准行内公式 \( ... \)
  md = md.replace(/\\\(([\s\S]+?)\\\)/g, (m, tex) => mathHtml(tex.trim(), false));

  // 4) 行间公式 $$...$$
  md = md.replace(/\$\$([\s\S]+?)\$\$/g, (m, tex) => mathHtml(tex.trim(), true));

  // 5) 行内公式 $...$（不跨行、不匹配 $$，允许 \$ 转义）
  md = md.replace(/(^|[^\\$])\$(?!\$)([^\n$]+?)\$(?!\$)/g,
    (m, lead, tex) => lead + mathHtml(tex.trim(), false));

  // 独占一行的公式/留白占位符：前后补空行，保证渲染为独立段落（否则单换行
  // 模式下会与相邻文本挤在同一段，行间公式/留白高度就不精确了）
  const standaloneRe = new RegExp('^[ \\t]*(' + prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 'M\\d+@@)[ \\t]*$', 'gm');
  md = md.replace(standaloneRe, '\n\n$1\n\n');

  // 还原代码块/行内代码，交回 markdown-it 正常解析
  md = md.replace(codeRe, (m, i) => codes[Number(i)]);

  if (textFallback) {
    warnings.push(`公式中含带圈数字等 KaTeX 无字形度量的字符 ${textFallback} 处`
      + '（如 \\boxed{①②③}），已自动改为 HTML 文本/文本框渲染；'
      + '如需保留 KaTeX 排版，请把这些字符移到公式之外。');
  }

  return { md, store, prefix };
}

// 带圈数字 / 带圈字母 / 带圈序号：KaTeX 字体里没有这些字形，渲染时会警告
// “No character metrics for '①' …”，且按宽度 0 计算（\boxed 的边框会窄到文字溢出）。
const TEXT_GLYPH = /[\u2460-\u24FF\u2776-\u2793\u3251-\u32BF]/;

/**
 * 纯文本公式回退：公式整体只是 \boxed{①②③} / \text{①} / ①② 这类
 * 「KaTeX 无字形的文本」时，改用普通 HTML 渲染（\boxed → 带边框的 .ans-box），
 * 避免警告与盒子宽度塌缩。返回 null 表示走正常 KaTeX。
 */
function safeTextMath(tex) {
  const boxed = /^\s*\\boxed\{([^{}]*)\}\s*$/.exec(tex);
  if (boxed && TEXT_GLYPH.test(boxed[1])) {
    return { html: `<span class="ans-box">${escapeHtml(boxed[1])}</span>` };
  }
  const text = /^\s*\\text\{([^{}]*)\}\s*$/.exec(tex);
  if (text && TEXT_GLYPH.test(text[1])) {
    return { html: escapeHtml(text[1]) };
  }
  if (TEXT_GLYPH.test(tex) && /^[\s\u2460-\u24FF\u2776-\u2793\u3251-\u32BF]*$/.test(tex)) {
    return { html: escapeHtml(tex.trim()) };
  }
  return null;
}

function renderKatex(tex, displayMode) {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
      output: 'html',
      // \dfrac / \tfrac 保持原样：前者在行内也是 display 样式大分式，不要降级成 \frac
      macros: { '\\tfrac': '\\frac' },
    });
  } catch (e) {
    const esc = escapeHtml(tex);
    return `<code class="math-error" title="${escapeHtml(e.message)}">${esc}</code>`;
  }
}

/**
 * 行内公式（$...$、\(...\)）渲染。含分式时额外包一层 .math-lift：
 * print.css 会把整段公式微抬，使分数线对齐中文字面的视觉中线；\dfrac 在行内
 * 保持 display 大分式，分子/分母上下对称，不抬升就会明显偏低。
 */
const FRAC_RE = /\\(?:d|t|c)?frac\b/;
function inlineMath(tex) {
  const html = renderKatex(tex, false);
  return FRAC_RE.test(tex) ? `<span class="math-lift">${html}</span>` : html;
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function restoreMath(html, store, prefix) {
  const blankDiv = (val) => `<div class="blank" style="height:${val.slice(8, -2)}"></div>`;
  const displayDiv = (val) => `<div class="math-display">${val.slice(10)}</div>`;
  const esc = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 独占一段的公式：先去掉 markdown 生成的 <p> 包裹，留白高度才精确、行间公式才是块级
  html = html.replace(new RegExp(`<p>\\s*${esc}M(\\d+)@@\\s*<\\/p>`, 'g'), (m, i) => {
    const val = store[Number(i)];
    if (typeof val !== 'string') return m;
    if (val.startsWith('@@BLANK:')) return blankDiv(val);
    if (val.startsWith('@@DISPLAY:')) return displayDiv(val);
    return m;
  });
  return html.replace(new RegExp(`${esc}M(\\d+)@@`, 'g'), (m, i) => {
    const val = store[Number(i)];
    if (typeof val !== 'string') return m;
    if (val.startsWith('@@BLANK:')) return blankDiv(val);
    // 行间公式出现在段中/标题里时退回内联 KaTeX（块级 div 放进标题或 <p> 里不合法）
    if (val.startsWith('@@DISPLAY:')) return val.slice(10);
    return val;
  });
}

function decodeHtmlEntities(s) {
  return String(s)
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function isInsideDir(baseDir, target) {
  const rel = path.relative(baseDir, target);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
}

/**
 * 把图片路径改写成绝对 file:// URL。
 * 安全默认：只允许 md 所在目录（含子目录、symlink 解析后）内的本地图片，
 * 并阻止远程图片被 Chromium 自动抓取（避免 SSRF/外泄/无超时等待）。
 * 可信文档可用 allowOutsideImages / allowRemote 显式放开。
 */
function resolveImages(html, baseDir, opts = {}) {
  const missing = [];
  const outside = [];
  const remote = [];
  const unsupported = [];
  const allowOutside = opts.allowOutsideImages === true;
  const allowRemote = opts.allowRemote === true;
  let realBase;
  try { realBase = fs.realpathSync(baseDir); } catch (_) { realBase = path.resolve(baseDir); }

  html = html.replace(/<img\b([^>]*?)\bsrc=(?:"([^"]*)"|'([^']*)'|([^\s>]+))([^>]*)>/gi, (m, pre, dq, sq, uq, post) => {
    const raw = String(dq !== undefined ? dq : (sq !== undefined ? sq : uq)).trim();
    const blockedImg = (cls, reasonList) => {
      reasonList.push(raw.length > 120 ? raw.slice(0, 117) + '...' : raw);
      return `<img${pre}${post} class="${cls}" data-blocked-src="${escapeHtml(raw)}">`;
    };
    if (/^data:/i.test(raw)) {
      if (/^data:image\/(?:png|jpe?g|gif|webp);/i.test(raw)) return m;
      return blockedImg('blocked-image', unsupported);
    }
    if (/^https?:/i.test(raw) || raw.startsWith('//')) {
      if (allowRemote) return m;
      return blockedImg('blocked-image', remote);
    }
    let file;
    try {
      if (/^file:/i.test(raw)) {
        file = fileURLToPath(raw);
      } else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
        return blockedImg('blocked-image', unsupported);
      } else {
        let decoded = decodeHtmlEntities(raw);
        try { decoded = decodeURI(decoded); } catch (_) { /* ignore */ }
        file = path.resolve(baseDir, decoded);
      }
    } catch (_) {
      return blockedImg('blocked-image', unsupported);
    }
    let real;
    try {
      real = fs.realpathSync(file);
      if (!fs.statSync(real).isFile()) throw new Error('not a file');
    } catch (_) {
      missing.push(raw);
      return `<img${pre}src="${escapeHtml(raw)}"${post} class="missing-image">`;
    }
    if (!allowOutside && !isInsideDir(realBase, real)) {
      return blockedImg('blocked-image', outside);
    }
    return `<img${pre}src="${escapeHtml(pathToFileURL(real).href)}"${post}>`;
  });
  return { html, missing, outside, remote, unsupported };
}

/** markdown-it 块级规则：独占一行的 [[pagebreak]] / <!-- pagebreak --> 强制分页 */
function pagebreakRule(state, startLine, endLine, silent) {
  if (state.sCount[startLine] - state.blkIndent >= 4) return false;
  const pos = state.bMarks[startLine] + state.tShift[startLine];
  const max = state.eMarks[startLine];
  const line = state.src.slice(pos, max).trim();
  if (!/^(?:\[\[pagebreak\]\]|<!--\s*pagebreak\s*-->)$/i.test(line)) return false;
  if (silent) return true;
  const token = state.push('md2pdf_pagebreak', '', 0);
  token.map = [startLine, startLine + 1];
  state.line = startLine + 1;
  return true;
}

/** markdown-it 行内规则：任意位置的 <br>/<br/> 生成换行（含 html 关闭时） */
function brRule(state, silent) {
  if (state.src.charCodeAt(state.pos) !== 0x3C) return false;
  const m = /^<br\s*\/?>/i.exec(state.src.slice(state.pos));
  if (!m) return false;
  if (!silent) {
    const token = state.push('hardbreak', 'br', 0);
    token.markup = m[0];
  }
  state.pos += m[0].length;
  return true;
}
/**
 * 把 ```mermaid 代码块转成 <pre class="mermaid">，交给页面里的 mermaid.run()
 * 渲染成 SVG 流程图（见 lib/template.js 的引导脚本与 lib/index.js 的等待逻辑）。
 * 渲染成功前节点里保留原始代码；浏览器端渲染失败时就是这段可读文本，而不是空白。
 */
function mermaidFence(tokens, idx, options, env, self, fallback) {
  const token = tokens[idx];
  const lang = String(token.info || '').trim().split(/\s+/)[0].toLowerCase();
  if (lang !== 'mermaid') return fallback(tokens, idx, options, env, self);
  env.mermaidCount = (env.mermaidCount || 0) + 1;
  return `<pre class="mermaid">${escapeHtml(token.content.trim())}</pre>\n`;
}

/** 支持在 markdown 中用 [[pagebreak]] 或 <!-- pagebreak --> 强制分页 */
function pageBreaks(html) {
  return html
    .replace(/<p>\s*\[\[pagebreak\]\]\s*<\/p>/gi, '<div class="page-break"></div>')
    .replace(/<!--\s*pagebreak\s*-->/gi, '<div class="page-break"></div>');
}

/**
 * @param {string} markdown 原始 markdown 文本
 * @param {string} baseDir  图片等相对资源的基准目录
 * @param {object} opts
 * @returns {{html: string, warnings: string[], mermaid: number}}
 */
function renderMarkdown(markdown, baseDir, opts = {}) {
  const warnings = [];
  const { md, store, prefix } = extractMath(markdown, warnings);
  const mdit = new MarkdownIt({
    // 安全：默认不透传原始 HTML（防止不可信 markdown 注入 <script>/<img onerror> 等，
    // 配合 file:// 页面可读取本地文件）。仅当显式传入 allowHtml:true
    // （CLI --allow-html / 插件参数 allow_html）时才允许，且只应用于可信文档。
    html: opts.allowHtml === true,
    linkify: true,
    typographer: false,
    // 单换行 → <br>（选择题选项、多行答案常见写法）；行尾双空格/反斜杠
    // 在 CommonMark 里也本来就是硬换行。需要关闭时传 softBreaks:false。
    breaks: opts.softBreaks !== false,
  });
  // 表格、删除线等 GFM 特性
  mdit.enable(['table', 'strikethrough']);

  // 安全分页/换行：不依赖原始 HTML 透传，默认 html:false 下也生效；
  // 代码块/行内代码里的标记不被解析（由 markdown-it 规则顺序保证）。
  mdit.block.ruler.before('fence', 'md2pdf_pagebreak', pagebreakRule);
  mdit.inline.ruler.before('html_inline', 'md2pdf_br', brRule);
  mdit.renderer.rules.md2pdf_pagebreak = () => '<div class="page-break"></div>\n';

  // mermaid 流程图：包成 <pre class="mermaid">，由页面里的脚本渲染
  const baseFence = mdit.renderer.rules.fence;
  const fallback = baseFence
    || ((tokens, idx, o, e, self) => self.renderToken(tokens, idx, o));
  mdit.renderer.rules.fence = (tokens, idx, o, env, self) =>
    mermaidFence(tokens, idx, o, env, self, fallback);

  const env = {};
  let html = mdit.render(md, env);
  html = restoreMath(html, store, prefix);
  html = pageBreaks(html);

  const resolved = resolveImages(html, baseDir, opts);
  html = resolved.html;
  if (resolved.missing.length) {
    warnings.push(`缺失图片 ${resolved.missing.length} 张：${resolved.missing.join(', ')}`);
  }
  if (resolved.outside.length) {
    warnings.push(`图片路径越界（已阻止）${resolved.outside.length} 张：${resolved.outside.join(', ')}`);
  }
  if (resolved.remote.length) {
    warnings.push(`远程图片已阻止（默认不加载网络资源）${resolved.remote.length} 张：${resolved.remote.join(', ')}`);
  }
  if (resolved.unsupported.length) {
    warnings.push(`不支持的图片地址已阻止 ${resolved.unsupported.length} 张：${resolved.unsupported.join(', ')}`);
  }
  return { html, warnings, mermaid: env.mermaidCount || 0 };
}

module.exports = { renderMarkdown, renderKatex, escapeHtml, MD_EXT };
