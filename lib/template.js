'use strict';
/**
 * HTML 文档骨架：注入打印 CSS、KaTeX CSS、字体与尺寸变量；有 mermaid 图时
 * 额外注入 mermaid 脚本与引导代码（在浏览器里把 ```mermaid 渲染成 SVG）。
 */
const path = require('path');
const { pathToFileURL } = require('url');
const { escapeHtml } = require('./markdown');

const ROOT = path.resolve(__dirname, '..');

function fileUrl(p) {
  return pathToFileURL(path.resolve(p)).href;
}

/** 用 Node 的解析规则定位依赖文件，兼容 npm 提升与 pnpm 的 node_modules 布局 */
function resolveDep(rel, fallback) {
  try {
    return require.resolve(rel);
  } catch (_) {
    return fallback;
  }
}

const KATEX_CSS = resolveDep('katex/dist/katex.min.css',
  path.join(ROOT, 'node_modules/katex/dist/katex.min.css'));
const MERMAID_JS = resolveDep('mermaid/dist/mermaid.min.js',
  path.join(ROOT, 'node_modules/mermaid/dist/mermaid.min.js'));

/**
 * mermaid 引导脚本：等 DOM 就绪后把每个 pre.mermaid 渲染成 SVG，并用
 * window.__md2pdfMermaid 暴露状态（index.js 在 page.pdf 前等待 done/error）。
 */
function mermaidBootstrap(bodyFont) {
  const font = `${bodyFont}, "Songti SC", "Noto Serif CJK SC", serif`;
  return `<script>
(function () {
  window.__md2pdfMermaid = 'pending';
  function finish(state, err) {
    window.__md2pdfMermaid = state;
    if (err) window.__md2pdfMermaidError = String((err && err.message) || err);
  }
  try {
    var nodes = Array.prototype.slice.call(document.querySelectorAll('pre.mermaid'));
    if (!nodes.length) { finish('done'); return; }
    if (!window.mermaid) { finish('error', 'mermaid 脚本未加载'); return; }
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'default',
      fontFamily: '${font.replace(/'/g, "\\'")}',
      flowchart: { htmlLabels: false, curve: 'basis' }
    });
    mermaid.run({ nodes: nodes }).then(function () { finish('done'); },
      function (e) { finish('error', e); });
  } catch (e) {
    finish('error', e);
  }
})();
</script>`;
}

/**
 * @param {{content:string, title?:string, subtitle?:string, opts:object, metaTitle?:string, mermaid?:boolean}} p
 */
function buildHtml({ content, title, subtitle, opts, metaTitle, mermaid }) {
  const bodyFont = opts.bodyFont || 'SimSun';
  const headingFont = opts.headingFont || 'SimHei';
  const fontSize = opts.fontSize || '12pt';
  const lineHeight = opts.lineHeight || '1.5';
  const accent = opts.accent || '#12406b';

  const vars = `
    :root{
      --body-font:"${bodyFont}","Songti SC","Noto Serif CJK SC",serif;
      --heading-font:"${headingFont}","PingFang SC","Noto Sans CJK SC",sans-serif;
      --font-cn:"${bodyFont}","SimSun","宋体","楷体";
      --font-en:"Times New Roman","Times";
      --font-hei:"${headingFont}","SimHei","黑体",sans-serif;
      --body-size:${fontSize};
      --line-height:${lineHeight};
      --accent:${accent};
    }`;

  const head = [
    title ? `<div class="doc-title"><h1>${escapeHtml(title)}</h1>${subtitle ? `<p class="doc-subtitle">${escapeHtml(subtitle)}</p>` : ''}</div>` : '',
  ].join('');

  const scripts = mermaid
    ? `<script src="${fileUrl(MERMAID_JS)}"></script>
${mermaidBootstrap(bodyFont)}`
    : '';

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${escapeHtml(metaTitle || title || 'document')}</title>
<link rel="stylesheet" href="${fileUrl(KATEX_CSS)}">
<link rel="stylesheet" href="${fileUrl(path.join(ROOT, 'assets/print.css'))}">
<style>${vars}</style>
</head>
<body>
<main class="doc">
${head}
${content}
</main>
${scripts}
</body>
</html>`;
}

module.exports = { buildHtml, fileUrl, ROOT, MERMAID_JS, KATEX_CSS };
