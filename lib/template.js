'use strict';
/**
 * HTML 文档骨架：注入打印 CSS、KaTeX CSS、字体与尺寸变量
 */
const path = require('path');
const { pathToFileURL } = require('url');
const { escapeHtml } = require('./markdown');

const ROOT = path.resolve(__dirname, '..');

function fileUrl(p) {
  return pathToFileURL(path.resolve(p)).href;
}

/**
 * @param {{content:string, title?:string, subtitle?:string, opts:object, metaTitle?:string}} p
 */
function buildHtml({ content, title, subtitle, opts, metaTitle }) {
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

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${escapeHtml(metaTitle || title || 'document')}</title>
<link rel="stylesheet" href="${fileUrl(path.join(ROOT, 'node_modules/katex/dist/katex.min.css'))}">
<link rel="stylesheet" href="${fileUrl(path.join(ROOT, 'assets/print.css'))}">
<style>${vars}</style>
</head>
<body>
<main class="doc">
${head}
${content}
</main>
</body>
</html>`;
}

module.exports = { buildHtml, fileUrl, ROOT };
