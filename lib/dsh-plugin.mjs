/**
 * md2pdf-cn 的 DSH（DeepSeek Harness）插件入口。
 *
 * 这是一个标准的 cordis 插件包：
 *   - `name`   插件名（与 package.json 的 name / cordis.patch.yml 的行 id 对应）
 *   - `inject` 依赖的 DSH 服务；这里只需要 tools
 *   - `apply`  注册模型可调用的工具
 *
 * 包内同时保留原有的 CLI（bin/md2pdf.js）与库接口（lib/index.js），
 * 插件只是多了一层「DSH 宿主」适配：把 convert() 暴露成模型工具。
 *
 * 注意：本包是 CommonJS（package.json 没有 "type": "module"），
 * 而 DSH 插件要求 ESM 命名导出，所以本文件用 .mjs，
 * 并通过 createRequire 加载 CJS 的 lib/index.js。
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

const require = createRequire(import.meta.url);
const { convert, parseMargin } = require('./index.js');

export const name = 'md2pdf-cn';
export const inject = ['tools'];

const PAGE_SIZES = ['A4', 'A3', 'A5', 'Letter', 'Legal'];

/** 从 exec 上下文里取会话工作目录；取不到再退回插件配置 / 进程 cwd。 */
function workspaceRoot(exec, cfg) {
  const fromSession = exec && exec.agent && exec.agent.session && exec.agent.session.header
    ? exec.agent.session.header.cwd
    : undefined;
  if (typeof fromSession === 'string' && fromSession.length > 0) return path.resolve(fromSession);
  if (typeof cfg.workspaceRoot === 'string' && cfg.workspaceRoot.length > 0) return path.resolve(cfg.workspaceRoot);
  return process.cwd();
}

function isInside(root, target) {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function readString(value, key) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new Error(`md2pdf_convert: "${key}" 必须是字符串`);
  return value;
}

function readBoolean(value, key) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'boolean') throw new Error(`md2pdf_convert: "${key}" 必须是布尔值`);
  return value;
}

/** 展开配置里的 ~ / ~/xxx（chromePath、workDir 等路径常见写法）。 */
function expandHome(value) {
  if (typeof value !== 'string' || value.length === 0) return value;
  if (value === '~') return os.homedir();
  if (value.startsWith('~/')) return path.join(os.homedir(), value.slice(2));
  return value;
}

/**
 * 插件配置里可以给工具参数设默认值的键（与工具参数同名）。
 * 另接受常见别名，如 header-right / headerRight → header_right。
 */
export const DEFAULT_OPTION_KEYS = [
  'title', 'subtitle', 'page_size', 'margin', 'header', 'header_right', 'footer',
  'no_header', 'no_footer', 'no_page_numbers', 'body_font', 'heading_font',
  'font_size', 'line_height', 'accent', 'soft_breaks', 'keep_html', 'allow_html',
  'allow_outside_images', 'allow_remote', 'chrome', 'scale',
];

export const DEFAULT_OPTION_ALIASES = {
  'page-size': 'page_size', pageSize: 'page_size',
  'header-right': 'header_right', headerRight: 'header_right',
  'body-font': 'body_font', bodyFont: 'body_font',
  'heading-font': 'heading_font', headingFont: 'heading_font',
  'font-size': 'font_size', fontSize: 'font_size',
  'line-height': 'line_height', lineHeight: 'line_height',
  'no-header': 'no_header', noHeader: 'no_header',
  'no-footer': 'no_footer', noFooter: 'no_footer',
  'no-page-numbers': 'no_page_numbers', noPageNumbers: 'no_page_numbers',
  'soft-breaks': 'soft_breaks', softBreaks: 'soft_breaks',
  'keep-html': 'keep_html', keepHtml: 'keep_html',
  'allow-html': 'allow_html', allowHtml: 'allow_html',
  'allow-outside-images': 'allow_outside_images', allowOutsideImages: 'allow_outside_images',
  'allow-remote': 'allow_remote', allowRemote: 'allow_remote',
};

/**
 * 收集插件配置里的默认参数：
 *   config.defaults: { scale: 0.8, header_right: "翔文数学" }
 * 也接受直接写在 config 顶层（键名同工具参数或别名），defaults 优先级更高。
 */
export function collectDefaults(cfg) {
  const out = {};
  const layers = [];
  if (cfg && typeof cfg.defaults === 'object' && cfg.defaults !== null && !Array.isArray(cfg.defaults)) {
    layers.push(cfg.defaults);
  }
  if (cfg && typeof cfg === 'object') layers.push(cfg);
  for (const layer of layers) {
    for (const [rawKey, value] of Object.entries(layer)) {
      if (value === undefined) continue;
      const key = DEFAULT_OPTION_ALIASES[rawKey] || rawKey;
      if (!DEFAULT_OPTION_KEYS.includes(key)) continue;
      if (Object.prototype.hasOwnProperty.call(out, key)) continue;
      out[key] = value;
    }
  }
  return out;
}

/** 把工具参数翻译成 convert() 的选项对象。 */
function toolOptsToConvertOpts(raw, cfg, absOut, workDir) {
  const opts = {
    quiet: true,
    keepHtml: false,
    output: absOut,
    workDir,
  };

  const keep = readBoolean(raw.keep_html, 'keep_html');
  if (keep !== undefined) opts.keepHtml = keep;

  // 安全：原始 HTML 透传默认关闭，仅当显式 allow_html:true 时开启（只用于可信文档）。
  const allowHtml = readBoolean(raw.allow_html, 'allow_html');
  if (allowHtml !== undefined) opts.allowHtml = allowHtml;

  // 安全：图片/网络默认受限，需显式 opt-in 才放开（与 CLI 的 --allow-* 对应）。
  const allowOutsideImages = readBoolean(raw.allow_outside_images, 'allow_outside_images');
  if (allowOutsideImages !== undefined) opts.allowOutsideImages = allowOutsideImages;

  const allowRemote = readBoolean(raw.allow_remote, 'allow_remote');
  if (allowRemote !== undefined) opts.allowRemote = allowRemote;

  const title = readString(raw.title, 'title');
  if (title !== undefined && title !== '') opts.title = title;

  const subtitle = readString(raw.subtitle, 'subtitle');
  if (subtitle !== undefined) opts.subtitle = subtitle;

  if (raw.page_size !== undefined) {
    const size = readString(raw.page_size, 'page_size');
    const normalized = PAGE_SIZES.find((s) => s.toLowerCase() === String(size).toLowerCase());
    if (!normalized) {
      throw new Error(`md2pdf_convert: "page_size" 只支持 ${PAGE_SIZES.join(' / ')}`);
    }
    opts.pageSize = normalized;
  }

  if (raw.margin !== undefined) {
    if (typeof raw.margin === 'string') {
      if (raw.margin.trim() === '') throw new Error('md2pdf_convert: "margin" 不能为空');
      opts.margin = parseMargin(raw.margin);
    } else if (raw.margin && typeof raw.margin === 'object' && !Array.isArray(raw.margin)) {
      opts.margin = raw.margin;
    } else {
      throw new Error('md2pdf_convert: "margin" 必须是字符串（如 "20mm 16mm 18mm 16mm"）或对象');
    }
  }

  const bodyFont = readString(raw.body_font, 'body_font');
  if (bodyFont) opts.bodyFont = bodyFont;
  const headingFont = readString(raw.heading_font, 'heading_font');
  if (headingFont) opts.headingFont = headingFont;
  const fontSize = readString(raw.font_size, 'font_size');
  if (fontSize) opts.fontSize = fontSize;
  const lineHeight = readString(raw.line_height, 'line_height');
  if (lineHeight) opts.lineHeight = lineHeight;
  const accent = readString(raw.accent, 'accent');
  if (accent) opts.accent = accent;

  const header = readString(raw.header, 'header');
  if (header !== undefined) opts.header = header;
  const headerRight = readString(raw.header_right, 'header_right');
  if (headerRight !== undefined) opts.headerRight = headerRight;
  const footer = readString(raw.footer, 'footer');
  if (footer !== undefined) opts.footer = footer;

  const noHeader = readBoolean(raw.no_header, 'no_header');
  if (noHeader !== undefined) opts.showHeader = !noHeader;
  const noFooter = readBoolean(raw.no_footer, 'no_footer');
  if (noFooter !== undefined) opts.showFooter = !noFooter;
  const noPageNumbers = readBoolean(raw.no_page_numbers, 'no_page_numbers');
  if (noPageNumbers) opts.footer = '';

  const softBreaks = readBoolean(raw.soft_breaks, 'soft_breaks');
  if (softBreaks !== undefined) opts.softBreaks = softBreaks;

  if (raw.scale !== undefined && raw.scale !== null) {
    const scale = typeof raw.scale === 'number'
      ? raw.scale
      : (typeof raw.scale === 'string' && raw.scale.trim() !== '' ? Number(raw.scale) : NaN);
    if (!Number.isFinite(scale) || scale <= 0) {
      throw new Error('md2pdf_convert: "scale" 必须是正数（如 0.8）');
    }
    opts.scale = scale;
  }

  const chrome = readString(raw.chrome, 'chrome') || (typeof cfg.chromePath === 'string' && cfg.chromePath ? cfg.chromePath : '');
  if (chrome) opts.chrome = expandHome(chrome);

  return opts;
}

export function apply(ctx, config = {}) {
  const cfg = config && typeof config === 'object' && !Array.isArray(config) ? config : {};
  const defaults = collectDefaults(cfg);
  const workDir = typeof cfg.workDir === 'string' && cfg.workDir.length > 0
    ? path.resolve(expandHome(cfg.workDir))
    : path.join(os.tmpdir(), 'md2pdf-host');

  const def = {
    name: 'md2pdf_convert',
    description:
      'Convert a Markdown file into a polished PDF (A4), using this machine\'s headless Chromium through Playwright — ' +
      'no LaTeX/Pandoc/network needed. Built for Chinese documents: SimSun 12pt body, SimHei headings, KaTeX math ' +
      '($...$, \\(...\\), $$...$$, \\[...\\]), images, tables, page headers/footers and page numbers. ' +
      'Use it whenever the user asks to turn a .md file (试卷/讲义/解答/报告) into PDF. ' +
      'Returns the PDF path, page count and any warnings.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['input'],
      properties: {
        input: {
          type: 'string',
          description: '要转换的 Markdown 文件路径。相对路径按当前会话工作目录解析，也可以给绝对路径。支持 .md / .markdown / .mdown。',
        },
        output: {
          type: 'string',
          description: '输出 PDF 路径。省略时与输入 md 同目录、同名 .pdf；相对路径按会话工作目录解析。',
        },
        title: {
          type: 'string',
          description: '文档标题（默认取 md 第一个一级标题）。显式给出时会去掉正文里重复的首个标题。',
        },
        subtitle: {
          type: 'string',
          description: '标题下的副标题。',
        },
        page_size: {
          type: 'string',
          enum: PAGE_SIZES,
          description: '纸张大小，默认 A4。',
        },
        margin: {
          type: 'string',
          description: '页边距，CSS 长度：1 个值四边相同、2 个值上下/左右、4 个值上右下左，如 "20mm 16mm 18mm 16mm"。默认 20mm 16mm 18mm 16mm。',
        },
        header: { type: 'string', description: '页眉左侧文字（默认用文档标题）。' },
        header_right: { type: 'string', description: '页眉右侧文字。' },
        footer: { type: 'string', description: '页脚文字，默认 "第 {page} 页 / 共 {total} 页"。' },
        no_header: { type: 'boolean', description: 'true 时不打印页眉。' },
        no_footer: { type: 'boolean', description: 'true 时不打印页脚。' },
        no_page_numbers: { type: 'boolean', description: 'true 时不打印页码（等价于清空默认页脚）。' },
        body_font: { type: 'string', description: '正文字体族名，默认 SimSun（小四号宋体 12pt）。' },
        heading_font: { type: 'string', description: '标题字体族名，默认 SimHei。' },
        font_size: { type: 'string', description: '正文字号，CSS 长度，默认 12pt（小四）。' },
        line_height: { type: 'string', description: '行距（无单位倍数），默认 1.5。' },
        accent: { type: 'string', description: '强调色（标题下划线等），默认 #12406b。' },
        keep_html: { type: 'boolean', description: 'true 时保留中间 HTML（便于调试），并在结果里返回路径。' },
        allow_html: { type: 'boolean', description: 'true 时允许原始 HTML 透传（默认 false；仅对可信文档使用，不可信 markdown 中的 <script> 等会被转义）。' },
        allow_outside_images: { type: 'boolean', description: 'true 时允许引用 md 所在目录之外的本地图片（默认 false）。' },
        allow_remote: { type: 'boolean', description: 'true 时允许加载远程图片/网络资源（默认 false，所有 http(s) 请求都会被阻止）。' },
        soft_breaks: { type: 'boolean', description: '单换行是否也生成换行（选择题选项逐行写时很有用），默认 true。' },
        scale: { type: 'number', description: '整体缩放比例（等价 CLI 的 --scale），默认 1；例如 0.8 让内容缩到 80%。' },
        chrome: { type: 'string', description: 'Chromium/Chrome 可执行文件路径；省略时自动探测（playwright 缓存 / 系统 Chrome）。' },
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(raw, exec) {
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error('md2pdf_convert: 参数必须是对象');
      }
      // 插件配置里的默认参数先铺底，单次调用显式给出的值优先。
      const merged = { ...defaults, ...raw };
      const root = workspaceRoot(exec, cfg);

      const inputRaw = readString(merged.input, 'input');
      if (!inputRaw || inputRaw.trim() === '') throw new Error('md2pdf_convert: "input" 不能为空');
      const absIn = path.resolve(root, inputRaw);
      if (!fs.existsSync(absIn)) throw new Error(`md2pdf_convert: 输入文件不存在：${absIn}`);
      if (fs.statSync(absIn).isDirectory()) throw new Error(`md2pdf_convert: "input" 是目录，请指向具体的 .md 文件：${absIn}`);

      const outputRaw = readString(merged.output, 'output');
      const absOut = outputRaw && outputRaw.trim() !== ''
        ? path.resolve(root, outputRaw)
        : absIn.replace(/\.(md|markdown|mdown)$/i, '') + '.pdf';

      const opts = toolOptsToConvertOpts(merged, cfg, absOut, workDir);

      const started = Date.now();
      let result;
      try {
        result = await convert(absIn, opts);
      } catch (error) {
        const message = error && error.message ? error.message : String(error);
        throw new Error(
          `md2pdf_convert 转换失败：${message}\n` +
          '常见原因：找不到 Chromium（可用 chrome 参数或插件配置 chromePath 指定）；markdown 引用了不存在的图片（只会告警不中断）；输出路径不可写。',
        );
      }
      const elapsed = Date.now() - started;

      const notes = [];
      const inWorkspace = isInside(root, absIn);
      const outWorkspace = isInside(root, absOut);
      if (!inWorkspace) notes.push(`输入文件在工作目录之外：${absIn}`);
      if (!outWorkspace) notes.push(`输出文件在工作目录之外：${absOut}`);
      for (const warning of result.warnings) notes.push(warning);

      const lines = [
        `已生成 PDF：${result.pdfPath}`,
        `页数：${result.pages}`,
        `耗时：${(elapsed / 1000).toFixed(2)}s`,
      ];
      if (result.htmlPath) lines.push(`中间 HTML：${result.htmlPath}`);
      if (notes.length > 0) {
        lines.push(`提示（${notes.length} 条）：`);
        for (const note of notes) lines.push(`- ${note}`);
      }
      return lines.join('\n');
    },
  };

  ctx.tools.register(def);
}
