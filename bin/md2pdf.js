#!/usr/bin/env node
'use strict';
/**
 * md2pdf 命令行入口
 *
 * 用法： md2pdf <input.md> [options]
 */
const path = require('path');
const { convert, findChrome } = require('../lib/index');

const HELP = `md2pdf —— Markdown → HTML → CSS → headless Chromium → PDF

用法:
  md2pdf <input.md> [options]

基本选项:
  -o, --output <file>      输出 PDF 路径（默认与 md 同目录、同名 .pdf）
      --out-dir <dir>      批量输出目录（与 -o 二选一）
      --title <text>       文档标题（默认取 md 第一个一级标题）
      --subtitle <text>    标题下的副标题
      --header <text>      页眉左侧文字（默认用标题；含 {page}/{total} 会替换为页码）
      --header-right <text> 页眉右侧文字
      --footer <text>      页脚文字（默认 "第 {page} 页 / 共 {total} 页"）
      --no-header          不显示页眉
      --no-footer          不显示页脚
      --no-page-numbers    不显示页码（等价于 --footer ""）
      --no-soft-breaks     关闭「单换行即换行」，恢复 CommonMark 默认（单换行并成空格）

排版选项:
      --page <A4|A3|A5|Letter|Legal>   纸张（默认 A4）
      --margin <top right bottom left> 页边距，支持 1/2/3/4 个值（默认 "20mm 16mm 18mm 16mm"）
      --body-font <name>    正文字体（默认 SimSun，即宋体）
      --heading-font <name> 标题字体（默认 SimHei，即黑体）
      --font-size <size>    正文字号（默认 12pt，小四）
      --line-height <n>     行距倍数（默认 1.5）
      --accent <color>      强调色（默认 #12406b）
      --scale <n>           PDF 缩放（默认 1）

运行选项:
      --chrome <path>       Chromium/Chrome 可执行文件路径（也可用环境变量 MD2PDF_CHROME）
      --keep-html           保留中间生成的 HTML（同 .cache 目录）
      --allow-html          允许原始 HTML 透传（默认关闭；仅对可信文档使用）
      --allow-outside-images  允许引用 md 所在目录之外的本地图片（默认阻止）
      --allow-remote        允许加载远程图片/网络资源（默认阻止所有网络请求）
      --work-dir <dir>      中间文件目录（默认 md2pdf/.cache）
  -q, --quiet               静默
      --debug               打印调试信息
  -h, --help                显示帮助
  -v, --version             显示版本

Markdown 扩展:
  · $...$ / \\(...\\)       行内 LaTeX 公式（KaTeX 服务端预渲染）
  · $$...$$ / \\[...\\]     行间 LaTeX 公式（块级居中）
  · $\\[7em]$             生成 7em 高的空白（原 LaTeX 的 \\[7em]，用于答题留白）
  · 换行                 单换行 / 行尾双空格 / 行尾反斜杠 / <br> 均生成换行（选择题选项逐行写即可）
  · ![alt](img/x.png)       图片（相对路径按 md 所在目录解析；默认仅允许目录内本地图片）
  · <img src="img/x.png" height="150px">  原始 HTML 图片需加 --allow-html
  · [[pagebreak]] / <!-- pagebreak -->   强制分页
  · 标准 GFM 表格 / 删除线 / 自动链接
`;

function parseArgv(argv) {
  const opts = {};
  const inputs = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    switch (a) {
      case '-h': case '--help': opts.help = true; break;
      case '-v': case '--version': opts.version = true; break;
      case '-o': case '--output': opts.output = next(); break;
      case '--out-dir': opts.outDir = next(); break;
      case '--title': opts.title = next(); break;
      case '--subtitle': opts.subtitle = next(); break;
      case '--header': opts.header = next(); break;
      case '--header-right': opts.headerRight = next(); break;
      case '--footer': opts.footer = next(); break;
      case '--no-header': opts.showHeader = false; break;
      case '--no-footer': opts.showFooter = false; break;
      case '--no-page-numbers': opts.footer = ''; break;
      case '--no-soft-breaks': opts.softBreaks = false; break;
      case '--page': case '--page-size': opts.pageSize = next(); break;
      case '--margin': opts.margin = next(); break;
      case '--body-font': opts.bodyFont = next(); break;
      case '--heading-font': opts.headingFont = next(); break;
      case '--font-size': opts.fontSize = next(); break;
      case '--line-height': opts.lineHeight = next(); break;
      case '--accent': opts.accent = next(); break;
      case '--scale': opts.scale = Number(next()); break;
      case '--chrome': opts.chrome = next(); break;
      case '--keep-html': opts.keepHtml = true; break;
      case '--allow-html': opts.allowHtml = true; break;
      case '--allow-outside-images': opts.allowOutsideImages = true; break;
      case '--allow-remote': opts.allowRemote = true; break;
      case '--work-dir': opts.workDir = next(); break;
      case '-q': case '--quiet': opts.quiet = true; break;
      case '--debug': opts.debug = true; break;
      default:
        if (a.startsWith('-')) throw new Error('未知选项：' + a);
        inputs.push(a);
    }
  }
  return { opts, inputs };
}

async function main() {
  let parsed;
  try {
    parsed = parseArgv(process.argv.slice(2));
  } catch (e) {
    console.error('✖ ' + e.message + '\n\n' + HELP);
    process.exit(2);
  }
  const { opts, inputs } = parsed;

  if (opts.help) { console.log(HELP); return; }
  if (opts.version) { console.log(require('../package.json').version); return; }
  if (!inputs.length) {
    console.error(HELP);
    process.exit(2);
  }

  if (opts.debug) {
    console.log('Chromium:', findChrome(opts.chrome));
    console.log('工作目录:', opts.workDir || path.join(__dirname, '..', '.cache'));
  }

  let failed = 0;
  for (const input of inputs) {
    try {
      const out = await convert(input, opts);
      if (opts.debug) console.log(JSON.stringify(out, null, 2));
    } catch (e) {
      failed++;
      console.error(`✖ ${input}: ${e.message}`);
      if (opts.debug) console.error(e.stack);
    }
  }
  process.exit(failed ? 1 : 0);
}

main();
