# <center>md2pdf-cn 实现 md 到 pdf 的定制转换<br>（可插件可直接运行）</center>

[![Listed on dsh-plugin.org](https://dsh-plugin.org/badges/listed.svg)](https://dsh-plugin.org/plugins/your-owner/your-plugin-slug)

**Markdown → HTML → CSS → 无头 Chromium → PDF** 的中文文档排版工具（输入仅支持 `.md` / `.markdown` / `.mdown` 普通文件，其他类型直接报错退出），专为试卷、讲义、作业解答一类「中文 + 公式 + 图片 + 表格 + 答题留白」的文档设计。

整条链路完全由本机完成，不联网、不依赖 LaTeX / pandoc / wkhtmltopdf：

```text
 input.md
    │  ① lib/markdown.js  markdown-it 解析
    │     · $...$ / \(...\) 行内公式，$$...$$ / \[...\] 行间公式
    │       → KaTeX 服务端预渲染（输出 HTML + 内嵌字体）
    │     · 图片相对路径改写为 file:// 绝对 URL
    │     · 单换行 / 行尾双空格 / 行尾反斜杠均渲染为换行（选择题选项逐行写）
    │     · ![alt](src) 图片、[[pagebreak]]、$\[7em\]$ 留白 等扩展
    │     · 原始 HTML 默认转义不生效，可信文档需 --allow-html
    ▼
 文档 HTML（自包含，含 KaTeX CSS/字体与打印 CSS 变量）
    │  ② lib/template.js  注入 assets/print.css + KaTeX 样式
    ▼
 打印样式（@page A4、字体、行距、标题层级、表格、图片；
    │        页边距与纸张由 Playwright page.pdf() 控制）
    │  ③ lib/index.js     Playwright(playwright-core) 启动 headless Chromium
    ▼
 page.pdf({ format, margin, displayHeaderFooter, headerTemplate, footerTemplate })
    ▼
 output.pdf（矢量文字 + 嵌入字体 + 内嵌位图 + 页眉页脚页码）
```

## 特性

| 能力 | 说明 |
| --- | --- |
| 中文排版 | 试卷样式：正文小四（12pt）/ 1.5 倍行距、英文优先 Times New Roman、中文宋体，标题黑体（h1 20pt 居中、h2 16pt 深蓝、h3 14pt），表格与图片样式针对中文试卷调校 |
| 图片 | 标准语法 `![alt](img/1.png)`，相对路径按 md 所在目录解析；整页扫描图自动缩放，单图不超过一页。默认只允许 md 所在目录内的本地图片（`--allow-outside-images` 放开）并阻止远程图片/网络请求（`--allow-remote` 放开）。需要 `<img height>` 等原始 HTML 时加 `--allow-html`（默认关闭，防注入） |
| 答题留白 | `$\[7em\]$`（LaTeX 换行留白写法）→ 精确 7em 空白的 CSS 块，可任意写 `\[12em\]` |
| 换行控制 | 单换行、行尾双空格、行尾反斜杠、`<br>` 都渲染为换行（`<br>` 由内置行内规则处理，默认无需 `--allow-html`）；`--no-soft-breaks` 可恢复「单换行并成空格」 |
| 强分页 | `[[pagebreak]]` 或 `<!-- pagebreak -->` |
| mermaid 流程图 | ` ```mermaid ` 代码块在无头 Chromium 里由 [mermaid](https://mermaid.js.org/) 渲染成 SVG 流程图（`graph`/`flowchart` 等）；中文标签随 PDF 嵌入，语法错误不中断转换，只在日志给出提示 |
| 页眉页脚 | 左/右页眉、页码「第 x 页 / 共 y 页」，支持 `{page}`/`{total}` 占位符，可整体关闭 |
| 参数化排版 | 纸张、四边边距、正文字体、标题字体、字号、行距、强调色、缩放 |
| 批量 | 一次传多个 md，`--out-dir` 统一输出 |
| 可编程 | `require('md2pdf-cn').convert(file, opts)`，返回页数与告警 |
| 数学排版 | 支持 `$…$`、`\(…\)`（行内）与 `$$…$$`、`\[…\]`（行间）四种分隔符，KaTeX 在 Node 内服务端预渲染（不依赖浏览器 JS、不需要 LaTeX，公式字体随 PDF 嵌入）；行内 `\dfrac` 保持 display 大分式（不降级为 `\frac`）；含分式的行内公式整体微抬 0.1em，使分数线对齐**中文字面视觉中线**；行间公式保持 TeX 数学轴对齐 |
| 带圈数字容错 | 公式里的 `\boxed{①②③}`、`\text{①}` 等 KaTeX 没有字形的字符，自动改用 HTML 文本框（`.ans-box`）渲染，不再打印 `No character metrics` 警告、盒子也不会塌成一条竖线 |
| 可自检 | `npm test` 覆盖公式、单换行、图片、留白几何、页眉页脚坐标、字号/边距参数、字体与分式对齐、DSH 插件等（当前断言数与明细见 [CHANGELOG.md](CHANGELOG.md)） |

## 环境要求

- **Node.js ≥ 18**（实测 Node 24.22.2）
- 一个 Chromium / Chrome 可执行文件（Playwright 缓存目录里的即可）
- 系统装有中文字体（宋体 SimSun / 黑体 SimHei；缺失时按 CSS 回退到系统 serif/sans）

### 安装依赖

```bash
cd md2pdf
npm install --no-audit --no-fund
```

若 npm 因只读目录报 `npm error rofs ... ~/.npm/_logs`，把缓存/日志指到工作目录：

```bash
npm_config_cache=$PWD/.npmcache npm_config_logs_dir=$PWD/.npmlogs \
  npm install --no-audit --no-fund
```

依赖只有三个：`markdown-it`、`katex`、`playwright-core`（不下载浏览器，直接复用本机已装好的 Chromium）。

### Chromium 查找顺序

1. `--chrome <path>` 参数
2. 环境变量 `MD2PDF_CHROME` 或 `CHROME_PATH`
3. `~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome`（取最新修订版）
4. `/usr/bin/google-chrome*`、`/usr/bin/chromium*`、`/usr/bin/microsoft-edge*` 等
5. `playwright-core` 默认路径

启动参数已包含 `--no-sandbox --disable-dev-shm-usage --disable-gpu --font-render-hinting=none --force-color-profile=srgb --allow-file-access-from-files`（容器/无桌面环境可直接跑）。

## 快速开始(命令行方式)

```bash
# 单个文件（输出到 md 同目录同名 .pdf）
./md2pdf 论文.md

# 指定输出
./md2pdf 试卷.md -o out/试卷.pdf --title "交附高一物理期中考试卷" --subtitle "2026 学年第一学期"

# 双页眉：左上标题、右上科目，页脚默认页码
./md2pdf 讲义.md -o out/讲义.pdf --header "高一物理讲义" --header-right "第三章 相互作用"

# 批量 + 自定义纸张边距
./md2pdf a.md b.md --out-dir out/ --page A4 --margin "20mm 16mm 18mm 16mm"

# 改字号/行距（覆盖样式表默认值）
./md2pdf 试卷.md -o out/试卷.pdf --font-size 10.5pt --line-height 1.6

# 不要页眉页脚
./md2pdf 题解.md --no-header --no-footer
```

也可以 `npm run demo`（示例 md → `examples/sample.pdf`）或 `npm test`。

## 命令行选项（options）定制

```text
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

    --page <A4|A3|A5|Letter|Legal>   纸张（默认 A4）
    --margin <t r b l>   页边距，支持 1/2/3/4 个值（默认 "20mm 16mm 18mm 16mm"）
    --body-font <name>   正文字体（默认 SimSun 宋体）
    --heading-font <name> 标题字体（默认 SimHei 黑体）
    --font-size <size>   正文字号（默认 12pt，小四）
    --line-height <n>    行距倍数（默认 1.5）
    --accent <color>     强调色（默认 #12406b，用于 h2）
    --scale <n>          PDF 缩放（默认 1）

    --chrome <path>      Chromium 可执行文件路径（或 MD2PDF_CHROME）
    --keep-html          保留中间 HTML
    --allow-html          允许原始 HTML 透传（默认关闭；仅对可信文档使用）
    --allow-outside-images  允许引用 md 所在目录之外的本地图片（默认阻止）
    --allow-remote        允许加载远程图片/网络资源（默认阻止所有网络请求）
    --work-dir <dir>     中间文件目录（默认 md2pdf/.cache）
-q, --quiet              静默
    --debug              打印调试信息
-h, --help / -v, --version
```

## Markdown 扩展

- 公式由 KaTeX 在 Node 侧渲染为 HTML，PDF 中为矢量字形，字体（KaTeX_Main 等）随 PDF 嵌入，无需阅读器联网。
- **四种分隔符**：`$...$` 与 `\(...\)` 为行内；`$$...$$` 与 `\[...\]` 为行间（独占一段时输出块级居中 `.math-display`，出现在标题/列表里时退化为行内，不会破坏 HTML 结构）。代码块与行内代码里的 `$`、`\(`、`\[` 不会被误当公式。
- 图片路径按 **md 文件所在目录** 解析；找不到的图片会写入告警并渲染成红色虚线框占位。
- 图片规则为 `max-width:100%; max-height:250mm`，超大整页扫描图会被缩进一页内，`height="…px"` 这类显式尺寸保持不变。

```markdown
### 三级标题

#### LaTeX支持

行内公式两种写法等价：$v = v_0 + at$ 或 \(v = v_0 + at\)。

行间公式两种写法等价：

$$\Delta x = v_0 t + \frac{1}{2}at^2$$

\[ \int_0^1 x^2\,\mathrm{d}x = \frac{1}{3} \]

#### 换行方式多样

选择题选项逐行写即可（单换行 = 换行）：

A. 选项甲
B. 选项乙
C. 选项丙
D. 选项丁

行尾两个空格（或反斜杠`\` ）也是硬换行；也可以直接写 `<br>`（默认 html 关闭时同样生效）。

#### 其他markdown格式支持

公式里若只有带圈数字（KaTeX 字体没有这些字形），程序会自动改用 HTML 文本框, 如下：

**答案：** $\boxed{①②③}$    →  <span class="ans-box">①②③</span>
```

```markdown
行内 `\dfrac` 不会被改成 `\frac`（保持大分式），并且含分式的行内公式会整体微抬，
使分数线对齐同一行中文字面的视觉中线，如下：

则 $\dfrac{x}{2}+y$ 与中文同排，分数线居中。

留白，多个换行：

$\\[7em]$            <!-- 7em 高空白（原 LaTeX 的 \[7em]，用于答题留白） -->

支持 markdown 标准图片语法：

![示例图](img/1.png)

需要保留 `<img height>` 等原始 HTML 属性时，加 `--allow-html`（默认关闭，防止不可信文档注入脚本）：

<img src="img/1.png" alt="" height="150px">   <!-- 仅 --allow-html 时生效 -->

支持markdown简单表格：

| 项目 | 数值 |
| --- | --- |
| g | 9.8 m/s² |

支持强制分页（两种写法在默认 `--allow-html` 关闭时都生效）：

[[pagebreak]]
<!-- pagebreak -->
```

支持 mermaid 流程图（横向/纵向/中文标签均可）：

```mermaid
graph LR
    A[2x-3] -->|减去| B[3x+5]
    B --> M
```

渲染由随包安装的 `mermaid` 在无头 Chromium 中完成（SVG 矢量，不依赖联网）。图太宽时按 `max-width:100%` 等比缩放；写错语法时转换不中断，PDF 中会显示 mermaid 的错误示意图，命令行给出 `mermaid 流程图渲染失败：…` 提示。

## 排版定制

- 当前 `assets/print.css` 为「高考数学试卷样式」：正文小四 12pt、1.5 倍行距、两端对齐，英文优先 Times New Roman、中文宋体，标题黑体（h1 20pt、h2 16pt 深蓝、h3 14pt）。
- 可覆盖的 CSS 变量：`--body-size`、`--line-height`、`--accent`，以及字体栈 `--font-cn`（正文中文，由 `--body-font` 注入）、`--font-en`（英文，默认 Times New Roman）、`--font-hei`（标题，由 `--heading-font` 注入）。
- **安全**：`--body-font` / `--heading-font` / `--font-size` / `--line-height` / `--accent` 会按白名单校验（字体名只允许文字开头 + 字母数字空格 `._-`，字号/行高只允许数字与单位，颜色只允许 `#hex`、命名色、`rgb(a)()`/`hsl(a)()`），含引号/分号/尖括号等注入字符的值会回退默认值并在日志告警，防止逃逸注入任意 CSS 或脚本；`buildHtml()` 模板层也会再做一次同样校验。
- **不可信文档默认安全**：原始 HTML 不透传（`--allow-html` 开启）；本地图片限制在 md 所在目录内（`--allow-outside-images` 开启）；所有 http(s) 网络请求默认被 Playwright 路由拦截（`--allow-remote` 开启）；公式/代码占位符使用随机 nonce，文档里字面写 `@@MATH0@@` 不会误替换或崩溃；mermaid `securityLevel: 'strict'` 且 `secure` 列表锁定 `htmlLabels`/`flowchart`/`themeCSS`/`themeVariables` 等 directive 配置，节点标签只渲染为 SVG 文本。
- 页边距与纸张由 `page.pdf()` 的 `--margin` / `--page` 控制；**不要在样式表里写 `@page { margin: … }`**，否则会覆盖 CLI 参数（`@media print` 里同理）。
- 页眉页脚使用 Chromium 的 `headerTemplate` / `footerTemplate`（页面只给样式，不继承文档 CSS）。实测 Chromium 对模板里的 flex 支持不佳，因此模板改用 `<table><tr><td>` 做左右布局，页脚居中。
- 想彻底改版式：`--keep-html` 保留 HTML，改 CSS 后直接用 Playwright 重出 PDF，或改 `lib/template.js` 注入自己的样式表。

## 编程接口

```js
const { convert, DEFAULTS } = require('./lib');

const r = await convert('试卷.md', {
  output: 'out/试卷.pdf',
  title: '高一物理期中考试卷',
  subtitle: '2026 学年第一学期',
  header: '交附高一物理期中考试卷',
  headerRight: '物理',
  margin: '20mm 16mm 18mm 16mm',
  fontSize: '12pt',
  lineHeight: 1.5,
  accent: '#12406b',
  keepHtml: false,
  quiet: true,
});
console.log(r.pages, r.warnings);   // 页数、告警（如缺失图片）
```

`DEFAULTS` 中的键即为全部可传参数（见 `lib/index.js` 第 12–29 行）；`{page}`/`{total}` 也会替换为真实页码。

## 作为 DSH 插件（DeepSeek Harness）

本包同时是一个 DSH bundle：装进 profile 后，会话里的模型会多一个工具 `md2pdf_convert`，可以直接把工作区里的 md 文件转成 PDF，不必自己拼命令行。

### 改动清单（一个普通 npm 包怎样变成 DSH 插件）

| 文件 | 作用 |
| --- | --- |
| `lib/dsh-plugin.mjs` | 插件入口（ESM）：导出 `name`、`inject = ['tools']`、`apply(ctx, config)`，在 `apply` 里用 `ctx.tools.register()` 注册 `md2pdf_convert` |
| `cordis.patch.yml` | bundle 层：`- insert: - id: md2pdf-cn  name: 'md2pdf-cn'`；profile 把本包列进 `dsh.profile.bundles` 后，DSH 读取它并把这一行插入配置树 |
| `package.json` | `main` 指向 `lib/dsh-plugin.mjs`；`exports` 同时暴露 CLI / 核心库 / `./cordis.patch.yml`；`dsh.bundle.patch` 声明「我是 bundle」；`engines.dsh` 限定兼容的 DSH 版本 |
| `test/plugin.test.mjs` | 不启动 DSH 的离线单测：模拟 `ctx.tools.register`，验证契约（`name`/`inject`/`apply`）与工具执行、报错路径 |

`lib/dsh-plugin.mjs` 不重写转换逻辑，只是把 `lib/index.js` 的 `convert()` 包一层：从 `exec.agent.session.header.cwd` 取会话工作目录（取不到退回 `process.cwd()`），校验参数，`convert({ quiet: true })` 后把路径、页数、告警整理成文本返回。原有 CLI / 库接口完全不受影响。

### 安装

> 说明：本文档与代码仓库只使用占位路径与示例值，不包含任何密钥、令牌、密码、账号或个人联系方式。

方式 A：本地路径（开发调试）

```bash
# dsh plugin 内部转发给 pnpm；本机没有 pnpm 时先装一个：
#   npm i -g pnpm        或        corepack enable pnpm

dsh plugin --profile web add /path/to/md2pdf
```

再把包名登记到该 profile `package.json` 的 bundle 列表：

```json
{
  "dsh": { "profile": { "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "md2pdf-cn"] } },
  "dependencies": { "md2pdf-cn": "file:/path/to/md2pdf" }
}
```

方式 B：从 npm / git 安装（发布后）

```bash
dsh plugin --profile web add md2pdf-cn
# 或 dsh plugin --profile web add gitee:<your-gitee-user>/md2pdf   # pnpm 支持 git 依赖
```

重启 profile（web profile 开着 HMR 时会自动重载）。确认挂载：

```bash
dsh --profile web --dump-config | grep -A2 md2pdf-cn
dsh --profile web --dump-config-schema | grep -A3 md2pdf-cn
```

### 工具 `md2pdf_convert`

- `input`（必填）要转换的 md 路径（相对会话工作目录或绝对路径）
- `output` PDF 路径；省略则与 md 同目录同名
- `title` / `subtitle`、`page_size`、`margin`、`header` / `header_right` / `footer`、`no_header` / `no_footer` / `no_page_numbers`
- `body_font` / `heading_font` / `font_size` / `line_height` / `accent`、`keep_html`、`allow_html`、`soft_breaks`、`scale`、`chrome`

返回文本：PDF 路径、页数、耗时、告警（缺失图片、工作目录外路径等）。

### 插件配置

profile 自己的 patch 层可以给这一行加配置（`cordis.patch.yml` 中已注释说明）：

```yaml
- id: md2pdf-cn
  name: md2pdf-cn
  config:
    chromePath: ~/.cache/ms-playwright/chromium-XXXX/chrome-linux64/chrome
    workDir: /tmp/md2pdf-host
    # 给每次调用铺底的默认参数（键名同工具参数，或用 header-right / pageSize 等别名）
    defaults:
      scale: 0.8
      header_right: "数学"
```

| 键 | 说明 |
| --- | --- |
| `chromePath` | Chromium/Chrome 可执行文件；省略则自动探测（playwright 缓存 → 系统 Chrome）。支持 `~/...` |
| `workDir` | 中间 HTML 的临时目录，默认 `<系统临时目录>/md2pdf-host`。支持 `~/...` |
| `workspaceRoot` | 覆盖会话工作目录（一般不需要） |
| `defaults`（或直接写在 `config` 顶层的同名键） | 每次调用 `md2pdf_convert` 的默认参数：`title`、`subtitle`、`page_size`、`margin`、`header`、`header_right`、`footer`、`no_header`、`no_footer`、`no_page_numbers`、`body_font`、`heading_font`、`font_size`、`line_height`、`accent`、`keep_html`、`allow_html`、`soft_breaks`、`scale`、`chrome`。调用时显式给出的参数会覆盖这里的默认值 |

改完 **必须重启 dsh 宿主**（`systemctl --user restart dsh-web`）才会重新加载配置；`cordis.patch.yml` 是启动时读取的。

> 兼容性：dsh `0.2.2` 起要求工具声明 `output { schema, render }`。v1.5.2 已补齐该契约；旧版 v1.5.1 在 0.2.2-rc.1 上会在加载时报 `tool "md2pdf_convert" must declare output ...`，工具不会注册。

前提：DSH 宿主进程能启动 headless Chromium。`playwright-core` 已是本包 dependencies；Chromium 本体可用 `npx playwright install chromium` 或系统 Chrome（`chromePath`）。

### 为什么能做、边界在哪

- 插件本质上就是「npm 包 + `dsh.bundle.patch` + `cordis.patch.yml` 插入行 + 导出 `name` / `inject` / `apply` 的 ESM 入口」；DSH 宿主本身就是 Node 进程，`ctx.tools.register()` 挂上即可。
- 转换逻辑（markdown-it、KaTeX、Playwright）全部跑在宿主进程里，不经过浏览器沙箱；工具只负责把「会话工作目录 + 参数」翻译成 `convert()` 的选项。
- 想改工具名 / 增加批量转换 / 加 `/md2pdf` 斜杠命令，都只需在 `apply()` 里再 `ctx.tools.register()` 一个工具，或在 patch 行里换 `name`。

## 测试

```bash
npm test        # 或 bash test/run.sh
```

断言按功能分组：基本转换/页眉页脚、公式、表格、图片、留白几何、参数生效（纸张/字号/边距）、批量与错误处理、单换行、字体与分式对齐、带圈数字、DSH 插件、CRLF 归一化、mermaid 流程图。全部通过才算通过。

**各版本的断言数量与分组明细见 [CHANGELOG.md](CHANGELOG.md)**（当前版本见文首版本号）。

## 示例产物

`examples/` 下是 4 份真实文档的转换结果（含公式、表格、答题留白、整页扫描图）：

- `sample.pdf` —— 自检样张（`test/fixtures/sample.md`）
- `交附2026年高一物理调研测试卷.pdf`
- `交附高一物理期中考试卷.pdf`
- `七宝中学高一物理10月考.pdf`

各文档的页数、体积与校验数据见 [CHANGELOG.md](CHANGELOG.md) 附录 B（随版本更新）。

## 已知限制与 FAQ

- **单换行默认开启**：`breaks: true` 让每个换行都成为 `<br>`，适合试卷/选项逐行排版；若某份散文是硬折行（每行不是语义换行），会多出换行，用 `--no-soft-breaks` 关闭。独占一行的公式/留白占位符会被自动整理成独立段落，不受影响。
- **CLI 参数被样式表覆盖**：若在 `assets/print.css` 的 `@media print` 里写死 `body { font-size: 12pt }` 或 `@page { margin: … }`，`--font-size`、`--line-height`、`--margin` 会失效（v1.1.0 已把这两处改为 `var(--body-size)` / 交给 `page.pdf()`，并新增断言守护）。
- **poppler 渲染旧产物丢图**：早期版本生成的 PDF 曾被 poppler 24.02 的 `pdftoppm` 跳过图片对象（`pdfimages -list` 显示对象存在，但渲染为白），PDFium/MuPDF 正常；用当前版本重新生成后 poppler 渲染完全正常。若手头有旧 PDF，重新转换即可（`mutool clean old.pdf` 也能修复该结构问题）。
- **中文文本抽取**：Chromium 输出的是 Type3/CID 字形，`pdftotext` 抽取中文混排页眉时可能逐字拆行，且 Type3 字体的 bbox 高度不可靠；故测试用 `-bbox` 按坐标/中位字高断言，而不是按行匹配。阅读与打印不受影响。
- **字体**：默认 `SimSun` / `SimHei`，Linux 上若没有这两族字体，请用 `--body-font` / `--heading-font` 指定已装字体（如 `Noto Serif CJK SC`），或用 `fc-list :lang=zh` 查看。
- **不要用 `chrome --headless --print-to-pdf`**：本机该 CLI 会挂起，这也是本工具选择 Playwright `page.pdf()` 的原因（实测 300ms–1s）。
- **首标题去重**：显式传 `--title` 时，md 里与标题重复的首个一级标题会被自动删除；紧随其后的 `<center>…</center>` 会自动变成副标题。
- **Windows 行尾（CRLF）**：v1.5.3 起读取 Markdown 时自动把 `\r\n` / `\r` 归一为 `\n`；此前 CRLF 文件会让标题识别与首标题去重失效（标题重复出现、`<center>` 副标题丢失），无需再手动转换行尾。
- **mermaid 流程图**：v1.5.4 起 ` ```mermaid ` 代码块由浏览器端 mermaid 渲染（Node 侧只做占位与引导），因此需要随包安装的 `mermaid` 依赖与能执行 JS 的 Chromium；首次转换含 mermaid 的文档会稍慢（加载 3.5 MB 的 `mermaid.min.js`）。不支持的语法会显示错误示意图并在日志提示，不会中断转换。安全起见渲染使用 `securityLevel: 'strict'`，并在 `secure` 列表中锁定 `htmlLabels`、`flowchart`、`themeCSS`、`themeVariables`、`theme`、`fontFamily`、`fontSize`、`layout` 等 directive 可覆盖的配置（否则 `%%{init: {"flowchart": {"htmlLabels": true}}}%%` 可把标签变成 `foreignObject` HTML）；节点标签只渲染为 SVG 文本，其中的 HTML/脚本会被消毒过滤。

## 目录结构

```text
md2pdf/
├── bin/md2pdf.js          CLI 入口（手写参数解析）
├── md2pdf                 根目录快捷包装脚本（./md2pdf ...）
├── lib/
│   ├── markdown.js        md→html：公式（4 种分隔符）、图片、留白、分页
│   ├── template.js        HTML 骨架 + CSS 变量注入
│   ├── chrome.js          查找/启动 Chromium
│   └── index.js           主流程 convert() / htmlToPdf()
├── assets/print.css       打印版式（高考数学试卷样式）
├── test/
│   ├── run.sh             测试主脚本（各版本断言数见 CHANGELOG）
│   ├── helper_blank_gap.py 留白几何测量
│   ├── helper_text_height.py 字高测量
│   ├── helper_line_breaks.py 选项逐行检查
│   ├── plugin.test.mjs    DSH 插件入口离线单测
│   ├── helper_frac_align.py 分式高度/分数线对齐测量
│   ├── helper_ans_box.py  带圈数字文本框边框检测
│   └── fixtures/          sample.md、breaks.md、frac_dfrac.md、frac_frac.md、boxed.md、crlf.md、mermaid.md、pic.png
├── examples/              真实文档转换结果（4 个 PDF）
├── CHANGELOG.md           更新记录（版本节点、时间、变化）
└── package.json
```

## 版本历史

更新内容按时间记录在 **[CHANGELOG.md](CHANGELOG.md)**；本 README 只描述当前稳定行为。

## License

MIT
