'use strict';
/**
 * md2pdf 核心：Markdown → HTML(+CSS) → headless Chromium(page.pdf) → PDF
 */
const fs = require('fs');
const path = require('path');
const { renderMarkdown } = require('./markdown');
const { buildHtml, ROOT } = require('./template');
const { pathToFileURL } = require('url');
const { launchBrowser, findChrome } = require('./chrome');
const { SAFE_FONT_RE, SAFE_SIZE_RE, SAFE_NUM_RE, SAFE_COLOR_RE, pickSafe } = require('./safety');

const DEFAULTS = {
  pageSize: 'A4',
  margin: { top: '20mm', right: '16mm', bottom: '18mm', left: '16mm' },
  header: undefined,        // 默认用标题
  headerRight: '',
  footer: '第 {page} 页 / 共 {total} 页',
  showHeader: true,
  showFooter: true,
  bodyFont: 'SimSun',
  headingFont: 'SimHei',
  fontSize: '12pt',
  lineHeight: '1.5',
  accent: '#12406b',
  softBreaks: true,       // 单换行也生成 <br>（选择题选项排版）
  allowHtml: false,       // 安全默认：不透传原始 HTML；可信文档可显式开启
  allowOutsideImages: false, // 安全默认：只解析 md 所在目录内的本地图片
  allowRemote: false,        // 安全默认：不加载远程资源（图片/CSS/脚本网络请求）
  printBackground: true,
  keepHtml: false,
  quiet: false,
  debug: false,
};

function parseMargin(v) {
  if (!v) return null;
  if (typeof v === 'object') return v;
  const parts = String(v).trim().split(/\s+/);
  const m = { top: parts[0], right: parts[0], bottom: parts[0], left: parts[0] };
  if (parts.length === 2) { m.top = m.bottom = parts[0]; m.left = m.right = parts[1]; }
  if (parts.length === 3) { m.top = parts[0]; m.left = m.right = parts[1]; m.bottom = parts[2]; }
  if (parts.length >= 4) { m.top = parts[0]; m.right = parts[1]; m.bottom = parts[2]; m.left = parts[3]; }
  return m;
}

/** 从 markdown 首行标题猜测文档标题 */
function guessTitle(md) {
  const m = md.match(/^\s{0,3}#{1,6}\s+(.+)$/m);
  if (!m) return 'document';
  return m[1]
    .replace(/<\/?[^>]+>/g, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripLeadingHeading(md, title) {
  const lines = md.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s{0,3}#{1,6}\s+(.+)$/);
    if (!m) continue;
    const plain = m[1].replace(/<\/?[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const t = String(title || '').replace(/\s+/g, ' ').trim();
    if (t && (plain.includes(t) || t.includes(plain))) {
      lines.splice(i, 1);
      return lines.join('\n');
    }
    return md;
  }
  return md;
}

function extractLeadingCenter(md) {
  const lines = md.split('\n');
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  if (i >= lines.length) return null;
  const m = lines[i].match(/^\s*<center>([\s\S]*?)<\/center>\s*$/i);
  if (!m) return null;
  const text = m[1].replace(/<\/?[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const rest = lines.slice(0, i).concat(lines.slice(i + 1)).join('\n');
  return { text, rest };
}

function templateText(text) {
  return String(text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\{page\}/g, '<span class="pageNumber"></span>')
    .replace(/\{total\}/g, '<span class="totalPages"></span>');
}

function headerTemplate(opts) {
  const left = opts.header === null ? '' : (opts.header !== undefined ? opts.header : opts.resolvedTitle || '');
  const right = opts.headerRight || '';
  const style = 'width:100%;font-family:SimSun,serif;font-size:8.2pt;color:#8a8a8a;';
  return `<table style="${style}"><tr>`
    + `<td style="text-align:left;padding:0 16mm 2mm 16mm">${templateText(left)}</td>`
    + `<td style="text-align:right;padding:0 16mm 2mm 16mm">${templateText(right)}</td>`
    + '</tr></table>';
}

function footerTemplate(opts) {
  const style = 'width:100%;text-align:center;font-family:SimSun,serif;font-size:8.2pt;color:#8a8a8a;';
  return `<div style="${style}">${templateText(opts.footer || '')}</div>`;
}

/** 统计 PDF 页数（解析 /Type /Page 对象，排除 /Pages） */
function countPdfPages(file) {
  try {
    const buf = fs.readFileSync(file);
    const s = buf.toString('latin1');
    const m = s.match(/\/Count\s+(\d+)/g);
    if (m) {
      const nums = m.map((x) => Number(x.replace(/\D+/g, '')));
      return Math.max(...nums);
    }
    return (s.match(/\/Type\s*\/Page[^s]/g) || []).length;
  } catch (_) { return 0; }
}

/**
 * 把 HTML 渲染成 PDF
 */
async function htmlToPdf(htmlPath, pdfPath, opts) {
  const { browser } = await launchBrowser(opts.chrome);
  try {
    const page = await browser.newPage();
    const warnings = [];
    page.on('pageerror', (e) => warnings.push('页面脚本错误：' + e.message));

    // 安全默认：只允许本地渲染所需协议；阻止 http(s) 等网络请求，避免不可信
    // markdown 触发 SSRF、远程埋点或外泄图片路径。allowRemote:true（CLI
    // --allow-remote / 插件参数 allow_remote）可显式放开 http(s)。
    const blockedUrls = [];
    let blockedCount = 0;
    const allowRemote = opts.allowRemote === true;
    await page.route('**/*', async (route) => {
      let protocol = '';
      try { protocol = new URL(route.request().url()).protocol; } catch (_) { /* ignore */ }
      const ok = protocol === 'file:' || protocol === 'data:' || protocol === 'blob:'
        || (allowRemote && (protocol === 'http:' || protocol === 'https:'));
      if (ok) { await route.continue(); return; }
      blockedCount += 1;
      if (blockedUrls.length < 5) blockedUrls.push(route.request().url());
      await route.abort();
    });

    await page.goto(pathToFileURL(path.resolve(htmlPath)).href, {
      waitUntil: 'load',
      timeout: 60000,
    });
    // 有 mermaid 图时等浏览器端渲染完成（模板脚本会置 __md2pdfMermaid = done/error）
    const hasMermaid = await page.evaluate(() => !!document.querySelector('pre.mermaid'));
    if (hasMermaid) {
      try {
        await page.waitForFunction(
          () => window.__md2pdfMermaid === 'done' || window.__md2pdfMermaid === 'error',
          { timeout: 20000 },
        );
        const state = await page.evaluate(() => ({
          state: window.__md2pdfMermaid,
          error: window.__md2pdfMermaidError || '',
        }));
        if (state.state !== 'done') {
          warnings.push('mermaid 流程图渲染失败：' + (state.error || '未知原因'));
        }
      } catch (_) {
        warnings.push('mermaid 流程图渲染超时（20 秒），可能仍显示原始代码。');
      }
    }
    // 等字体、图片、KaTeX 排版全部就绪
    await page.evaluate(async () => {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const imgs = Array.from(document.images).filter((im) => !im.complete);
      if (imgs.length) {
        // 每张图片最多等 15 秒，避免放开的远程图片/挂起连接让转换无限等待
        await Promise.all(imgs.map((im) => Promise.race([
          new Promise((res) => {
            im.addEventListener('load', res, { once: true });
            im.addEventListener('error', res, { once: true });
          }),
          new Promise((res) => setTimeout(res, 15000)),
        ])));
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });

    const margins = parseMargin(opts.margin) || DEFAULTS.margin;
    const pdfOpts = {
      path: pdfPath,
      format: opts.pageSize || DEFAULTS.pageSize,
      printBackground: opts.printBackground !== false,
      displayHeaderFooter: !!(opts.showHeader || opts.showFooter),
      headerTemplate: opts.showHeader === false ? '<div></div>' : headerTemplate(opts),
      footerTemplate: opts.showFooter === false ? '<div></div>' : footerTemplate(opts),
      margin: margins,
      preferCSSPageSize: false,
      scale: opts.scale || 1,
    };
    if (blockedCount > 0) {
      warnings.push(`已阻止外部网络请求 ${blockedCount} 个（默认不加载远程资源；需要时使用 --allow-remote / allow_remote）：${blockedUrls.join(', ')}`);
    }
    await page.pdf(pdfOpts);
    await page.close();
    return { warnings, margins };
  } finally {
    if (opts.keepBrowser !== true) await browser.close();
  }
}

/**
 * 主入口
 * @param {string} input markdown 文件路径
 * @param {object} userOpts
 * @returns {Promise<{pdfPath:string, htmlPath:string, pages:number, warnings:string[]}>}
 */
async function convert(input, userOpts = {}) {
  const opts = { ...DEFAULTS, ...userOpts };

  // 安全修复 #3：拼接进 CSS/脚本前先做白名单校验，非法值回退默认并告警
  const secWarns = [];
  let safe;
  safe = pickSafe(opts.bodyFont, DEFAULTS.bodyFont, SAFE_FONT_RE, '--body-font');
  if (safe.warn) secWarns.push(safe.warn); opts.bodyFont = safe.value;
  safe = pickSafe(opts.headingFont, DEFAULTS.headingFont, SAFE_FONT_RE, '--heading-font');
  if (safe.warn) secWarns.push(safe.warn); opts.headingFont = safe.value;
  safe = pickSafe(opts.fontSize, DEFAULTS.fontSize, SAFE_SIZE_RE, '--font-size');
  if (safe.warn) secWarns.push(safe.warn); opts.fontSize = safe.value;
  safe = pickSafe(opts.lineHeight, DEFAULTS.lineHeight, SAFE_NUM_RE, '--line-height');
  if (safe.warn) secWarns.push(safe.warn); opts.lineHeight = safe.value;
  safe = pickSafe(opts.accent, DEFAULTS.accent, SAFE_COLOR_RE, '--accent');
  if (safe.warn) secWarns.push(safe.warn); opts.accent = safe.value;

  const absIn = path.resolve(input);
  if (!fs.existsSync(absIn)) throw new Error('输入文件不存在：' + absIn);
  if (!fs.statSync(absIn).isFile()) throw new Error('输入路径不是文件：' + absIn);
  const ext = path.extname(absIn).toLowerCase();
  if (!['.md', '.markdown', '.mdown'].includes(ext)) {
    throw new Error('输入文件不是 Markdown 文件（仅支持 .md / .markdown / .mdown）：' + absIn);
  }

  // Windows 行尾（CRLF）与旧式 CR 统一为 LF：标题识别、首标题去重等按行匹配的正则
  // 用的是 `^\s{0,3}#{1,6}\s+(.+)$`，JS 的 `.` 不匹配 `\r`，CRLF 文件会匹配失败。
  const md = fs.readFileSync(absIn, 'utf8').replace(/\r\n?/g, '\n');
  const baseDir = opts.baseDir ? path.resolve(opts.baseDir) : path.dirname(absIn);
  const baseName = path.basename(absIn).replace(/\.(md|markdown|mdown)$/i, '');

  const explicitTitle = Object.prototype.hasOwnProperty.call(userOpts, 'title') && userOpts.title !== undefined && userOpts.title !== null;
  const resolvedTitle = explicitTitle ? userOpts.title : guessTitle(md);
  opts.resolvedTitle = resolvedTitle;
  // 显式给了 --title 时，若 markdown 首个标题与标题重复则去掉，避免重复出标题
  let mdBody = md;
  let autoSubtitle = '';
  if (explicitTitle) {
    mdBody = stripLeadingHeading(md, resolvedTitle);
    const extracted = extractLeadingCenter(mdBody);
    if (extracted) { autoSubtitle = extracted.text; mdBody = extracted.rest; }
  }

  const { html: bodyHtml, warnings, mermaid } = renderMarkdown(mdBody, baseDir, opts);
  warnings.unshift(...secWarns);
  const docHtml = buildHtml({
    content: bodyHtml,
    title: explicitTitle ? resolvedTitle : '',
    subtitle: opts.subtitle !== undefined ? opts.subtitle : autoSubtitle,
    metaTitle: resolvedTitle,
    mermaid: mermaid > 0,
    opts,
  });

  const workDir = opts.workDir || path.join(ROOT, '.cache');
  fs.mkdirSync(workDir, { recursive: true });
  const htmlPath = path.join(workDir, baseName + '.html');
  fs.writeFileSync(htmlPath, docHtml, 'utf8');

  let pdfPath = opts.output;
  if (!pdfPath) {
    const outDir = opts.outDir ? path.resolve(opts.outDir) : path.dirname(absIn);
    fs.mkdirSync(outDir, { recursive: true });
    pdfPath = path.join(outDir, baseName + '.pdf');
  }
  pdfPath = path.resolve(pdfPath);
  fs.mkdirSync(path.dirname(pdfPath), { recursive: true });

  const runtime = await htmlToPdf(htmlPath, pdfPath, opts);
  warnings.push(...runtime.warnings);

  if (!opts.keepHtml) {
    try { fs.unlinkSync(htmlPath); } catch (_) { /* ignore */ }
  }

  const pages = countPdfPages(pdfPath);
  if (!opts.quiet) {
    console.log(`✔ ${path.basename(absIn)} → ${pdfPath}  (${pages} 页)${warnings.length ? '  ⚠ ' + warnings.length + ' 条提示' : ''}`);
    for (const w of warnings) console.log('   ⚠ ' + w);
  }
  return { pdfPath, htmlPath: opts.keepHtml ? htmlPath : null, pages, warnings };
}

module.exports = { convert, DEFAULTS, parseMargin, guessTitle, findChrome, countPdfPages };
