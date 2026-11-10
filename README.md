# md2pdf-cn

**Markdown → HTML → CSS → 无头 Chromium → PDF** 的中文文档排版工具，专为试卷、讲义、作业解答一类「中文 + 公式 + 图片 + 表格 + 答题留白」的文档设计。

整条链路完全由本机完成，不联网、不依赖 LaTeX / pandoc / wkhtmltopdf：

```
 input.md
    │  ① lib/markdown.js  markdown-it 解析
    │     · $...$ / \(...\) 行内公式，$$...$$ / \[...\] 行间公式
    │       → KaTeX 服务端预渲染（输出 HTML + 内嵌字体）
    │     · 图片相对路径改写为 file:// 绝对 URL
    │     · 单换行 / 行尾双空格 / <br> 均渲染为换行（选择题选项逐行写）
    │     · <img height>、[[pagebreak]]、$\[7em\]$ 留白 等扩展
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
<<<<<<< HEAD
=======
| 数学公式 | `$...$`、`\(...\)`、`$$...$$`、`\[...\]` 四种 LaTeX 分隔符，KaTeX 服务端（Node 内）预渲染，不依赖浏览器 JS、不需要 LaTeX，公式字体随 PDF 嵌入 |
>>>>>>> 0b17c2458bbbf2a109ec02d587cb827deb34fc37
| 图片 | 支持 `<img src="img/1.png" height="150px">`，相对路径按 md 所在目录解析；整页扫描图自动缩放，单图不超过一页 |
| 答题留白 | `$\[7em\]$`（LaTeX 换行留白写法）→ 精确 7em 空白的 CSS 块，可任意写 `\[12em\]` |
| 换行控制 | 单换行、行尾双空格、行尾反斜杠、`<br>` 都渲染为换行（选择题 A./B./C./D. 逐行写即可）；`--no-soft-breaks` 可恢复「单换行并成空格」 |
| 强分页 | `[[pagebreak]]` 或 `<!-- pagebreak -->` |
| 页眉页脚 | 左/右页眉、页码「第 x 页 / 共 y 页」，支持 `{page}`/`{total}` 占位符，可整体关闭 |
| 参数化排版 | 纸张、四边边距、正文字体、标题字体、字号、行距、强调色、缩放 |
| 批量 | 一次传多个 md，`--out-dir` 统一输出 |
| 可编程 | `require('md2pdf-cn').convert(file, opts)`，返回页数与告警 |
<<<<<<< HEAD
| 数学排版 | 支持 `$…$`、`\(…\)`（行内）与 `$$…$$`、`\[…\]`（行间）四种分隔符，KaTeX 在 Node 内服务端预渲染（不依赖浏览器 JS、不需要 LaTeX，公式字体随 PDF 嵌入）；行内 `\dfrac` 保持 display 大分式（不降级为 `\frac`）；含分式的行内公式整体微抬 0.1em，使分数线对齐**中文字面视觉中线**；行间公式保持 TeX 数学轴对齐 |
| 带圈数字容错 | 公式里的 `\boxed{①②③}`、`\text{①}` 等 KaTeX 没有字形的字符，自动改用 HTML 文本框（`.ans-box`）渲染，不再打印 `No character metrics` 警告、盒子也不会塌成一条竖线 |
| 可自检 | `npm test` 覆盖公式、单换行、图片、留白几何、页眉页脚坐标、字号/边距参数、字体与分式对齐、DSH 插件等（当前断言数与明细见 [CHANGELOG.md](CHANGELOG.md)） |
=======
| 数学排版 | KaTeX 服务端预渲染 `$…$` / `$$…$$` / `\(…\)` / `\[…\]`；行内 `\dfrac` 保持 display 大分式（不降级为 `\frac`）；含分式的行内公式整体微抬 0.1em，使分数线对齐**中文字面视觉中线**；行间公式保持 TeX 数学轴对齐 |
| 带圈数字容错 | 公式里的 `\boxed{①②③}`、`\text{①}` 等 KaTeX 没有字形的字符，自动改用 HTML 文本框（`.ans-box`）渲染，不再打印 `No character metrics` 警告、盒子也不会塌成一条竖线 |
| 可自检 | `npm test` 共 49 项断言（公式分隔符、单换行/选项逐行、图片、留白几何、页眉页脚坐标、字号/边距参数生效等） |
>>>>>>> 0b17c2458bbbf2a109ec02d587cb827deb34fc37

## 环境要求

- **Node.js ≥ 18**（实测 Node 24.22.2）
- 一个 Chromium / Chrome 可执行文件（Playwright 缓存目录里的即可）
- 系统装有中文字体（宋体 SimSun / 黑体 SimHei；缺失时按 CSS 回退到系统 serif/sans）

### 安装依赖

```bash
cd md2pdf
npm install --no-audit --no-fund
```

<<<<<<< HEAD
若 npm 因只读目录报 `npm error rofs ... ~/.npm/_logs`，把缓存/日志指到工作目录：
=======
若 npm 因只读目录报 `npm error rofs ... /home/<user>/.npm/_logs`，把缓存/日志指到工作目录：
>>>>>>> 0b17c2458bbbf2a109ec02d587cb827deb34fc37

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

## 快速开始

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

## 命令行选项

```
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
    --work-dir <dir>     中间文件目录（默认 md2pdf/.cache）
-q, --quiet              静默
    --debug              打印调试信息
-h, --help / -v, --version
```

## Markdown 扩展

```markdown
# 一级标题

行内公式两种写法等价：$v = v_0 + at$ 或 \(v = v_0 + at\)。

行间公式两种写法等价：

$$\Delta x = v_0 t + \frac{1}{2}at^2$$

\[ \int_0^1 x^2\,\mathrm{d}x = \frac{1}{3} \]

选择题选项逐行写即可（单换行 = 换行）：

A. 选项甲
B. 选项乙
C. 选项丙
D. 选项丁

行尾两个空格（或反斜杠）也是硬换行；也可以直接写 `<br>`。

公式里若只有带圈数字（KaTeX 字体没有这些字形），程序会自动改用 HTML 文本框：

```markdown
**答案：** $\boxed{①②③}$    →  <span class="ans-box">①②③</span>
```

行内 `\dfrac` 不会被改成 `\frac`（保持大分式），并且含分式的行内公式会整体微抬，
使分数线对齐同一行中文字面的视觉中线：

```markdown
则 $\dfrac{x}{2}+y$ 与中文同排，分数线居中。
```

$\[7em\]$            <!-- 7em 高空白（原 LaTeX 的 \[7em]，用于答题留白） -->

<img src="img/1.png" alt="" height="150px">   <!-- 保留 height 属性 -->

[[pagebreak]]        <!-- 强制分页 -->

| 项目 | 数值 |
| --- | --- |
| g | 9.8 m/s² |
```

- 公式由 KaTeX 在 Node 侧渲染为 HTML，PDF 中为矢量字形，字体（KaTeX_Main 等）随 PDF 嵌入，无需阅读器联网。
- **四种分隔符**：`$...$` 与 `\(...\)` 为行内；`$$...$$` 与 `\[...\]` 为行间（独占一段时输出块级居中 `.math-display`，出现在标题/列表里时退化为行内，不会破坏 HTML 结构）。代码块与行内代码里的 `$`、`\(`、`\[` 不会被误当公式。
- 图片路径按 **md 文件所在目录** 解析；找不到的图片会写入告警并渲染成红色虚线框占位。
- 图片规则为 `max-width:100%; max-height:250mm`，超大整页扫描图会被缩进一页内，`height="…px"` 这类显式尺寸保持不变。

## 排版定制

- 当前 `assets/print.css` 为「高考数学试卷样式」：正文小四 12pt、1.5 倍行距、两端对齐，英文优先 Times New Roman、中文宋体，标题黑体（h1 20pt、h2 16pt 深蓝、h3 14pt）。
- 可覆盖的 CSS 变量：`--body-size`、`--line-height`、`--accent`，以及字体栈 `--font-cn`（正文中文，由 `--body-font` 注入）、`--font-en`（英文，默认 Times New Roman）、`--font-hei`（标题，由 `--heading-font` 注入）。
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

<<<<<<< HEAD
> 说明：本文档与代码仓库只使用占位路径与示例值，不包含任何密钥、令牌、密码、账号或个人联系方式。

=======
>>>>>>> 0b17c2458bbbf2a109ec02d587cb827deb34fc37
方式 A：本地路径（开发调试）

```bash
# dsh plugin 内部转发给 pnpm；本机没有 pnpm 时先装一个：
#   npm i -g pnpm        或        corepack enable pnpm

<<<<<<< HEAD
dsh plugin --profile web add /path/to/md2pdf
=======
dsh plugin --profile web add /home/kumath/aiphys/g10phys/md2pdf
>>>>>>> 0b17c2458bbbf2a109ec02d587cb827deb34fc37
```

再把包名登记到该 profile `package.json` 的 bundle 列表：

```json
{
  "dsh": { "profile": { "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "md2pdf-cn"] } },
<<<<<<< HEAD
  "dependencies": { "md2pdf-cn": "file:/path/to/md2pdf" }
=======
  "dependencies": { "md2pdf-cn": "file:/home/kumath/aiphys/g10phys/md2pdf" }
>>>>>>> 0b17c2458bbbf2a109ec02d587cb827deb34fc37
}
```

方式 B：从 npm / git 安装（发布后）

```bash
dsh plugin --profile web add md2pdf-cn
<<<<<<< HEAD
# 或 dsh plugin --profile web add gitee:<your-gitee-user>/md2pdf   # pnpm 支持 git 依赖
=======
# 或 dsh plugin --profile web add gitee:kumath/md2pdf   # pnpm 支持 git 依赖
>>>>>>> 0b17c2458bbbf2a109ec02d587cb827deb34fc37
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
- `body_font` / `heading_font` / `font_size` / `line_height` / `accent`、`keep_html`、`soft_breaks`、`chrome`

返回文本：PDF 路径、页数、耗时、告警（缺失图片、工作目录外路径等）。

### 插件配置

profile 自己的 patch 层可以给这一行加配置（`cordis.patch.yml` 中已注释说明）：

```yaml
- id: md2pdf-cn
  name: md2pdf-cn
  config:
<<<<<<< HEAD
    chromePath: ~/.cache/ms-playwright/chromium-XXXX/chrome-linux64/chrome
=======
    chromePath: /home/kumath/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome
>>>>>>> 0b17c2458bbbf2a109ec02d587cb827deb34fc37
    workDir: /tmp/md2pdf-host
```

| 键 | 说明 |
| --- | --- |
| `chromePath` | Chromium/Chrome 可执行文件；省略则自动探测（playwright 缓存 → 系统 Chrome） |
| `workDir` | 中间 HTML 的临时目录，默认 `<系统临时目录>/md2pdf-host` |
| `workspaceRoot` | 覆盖会话工作目录（一般不需要） |

前提：DSH 宿主进程能启动 headless Chromium。`playwright-core` 已是本包 dependencies；Chromium 本体可用 `npx playwright install chromium` 或系统 Chrome（`chromePath`）。

### 为什么能做、边界在哪

- 插件本质上就是「npm 包 + `dsh.bundle.patch` + `cordis.patch.yml` 插入行 + 导出 `name` / `inject` / `apply` 的 ESM 入口」；DSH 宿主本身就是 Node 进程，`ctx.tools.register()` 挂上即可。
- 转换逻辑（markdown-it、KaTeX、Playwright）全部跑在宿主进程里，不经过浏览器沙箱；工具只负责把「会话工作目录 + 参数」翻译成 `convert()` 的选项。
- 想改工具名 / 增加批量转换 / 加 `/md2pdf` 斜杠命令，都只需在 `apply()` 里再 `ctx.tools.register()` 一个工具，或在 patch 行里换 `name`。

## 测试

```bash
npm test        # 或 bash test/run.sh
```

<<<<<<< HEAD
断言按功能分组：基本转换/页眉页脚、公式、表格、图片、留白几何、参数生效（纸张/字号/边距）、批量与错误处理、单换行、字体与分式对齐、带圈数字、DSH 插件。全部通过才算通过。

**各版本的断言数量与分组明细见 [CHANGELOG.md](CHANGELOG.md)**（当前版本见文首版本号）。

## 示例产物

`examples/` 下是 4 份真实文档的转换结果（含公式、表格、答题留白、整页扫描图）：

- `sample.pdf` —— 自检样张（`test/fixtures/sample.md`）
- `交附2026年高一物理调研测试卷.pdf`
- `交附高一物理期中考试卷.pdf`
- `七宝中学高一物理10月考.pdf`

各文档的页数、体积与校验数据见 [CHANGELOG.md](CHANGELOG.md) 附录 B（随版本更新）。
=======
**49 项断言，覆盖 14 组，全部通过**：

| 组 | 断言 |
| --- | --- |
| 1 基本转换 / 页眉页脚 | 生成 PDF、页数 ≥ 2；`pdftotext -bbox` 中 y<40pt 区域有页眉文字，右页眉 xMin>300；页脚含「第 1 页 / 共 N 页」 |
| 2 公式 | PDF 嵌入 KaTeX 字体；无 `@@MATH` 占位符残留、无 U+FFFD；`\(v=v_0+at\)` 已渲染（无原文残留）；`$$…$$` 与 `\[…\]` 生成 ≥ 2 个块级 `.math-display`；无 KaTeX 解析错误 |
| 3 表格 | 表头与「重力加速度 / 9.8」等单元格文字存在 |
| 4 图片 | PDF 内嵌图片 ≥ 2 个对象；缺失图片产生告警 |
| 5 留白 | 生成 `<div class="blank" style="height:7em">`；`pdftotext -bbox` 实测段落间空白 ≈ 7em（12pt 下约 76–84pt） |
| 6 关闭页眉页脚 | `--no-header --no-footer` 后无页码 |
| 7 纸张 / 字号 / 边距 | `--page A3` 宽度 ≈ 842pt；`--font-size 9pt` 后字高由 11.56pt 降到 8.67pt；`--margin 30mm` 后正文 xMin≈85.5pt |
| 8 批量 | `--out-dir` 输出数量正确 |
| 9 错误处理 | 输入不存在、未知选项 → 退出码非 0 |
| 10 帮助 | `--help` / `--version` 可运行 |
| 11 换行 | `breaks.md` 单换行/双空格生成 `<br>`（≥5 处）；PDF 中 A./B./C./D. 各自独占一行（y 递增、行距 18pt）；`--no-soft-breaks` 后选项间不再有 `<br>`；真实样张 sample.md 含 7 处单换行 |
| 12 字体与分式对齐 | 正文中文为 SimSun（宋体）、标题为 SimHei（黑体）；默认字高对应小四 12pt；`\dfrac` 行内分式墨迹高度 ≥20pt（大分式）、`\frac` <15pt（小分式）；两者分数线相对中文字面中线的偏差均 ≤1.2pt；含分式的行内公式带 `.math-lift` 包装 |
| 13 带圈数字 | `\boxed{①②③}` / `\boxed{②}` 改成 `.ans-box`（2 个）并保留文字；日志中无 `No character metrics`、有中文提示；600dpi 光栅确认左右边框已画出（helper_ans_box.py）；普通 `\boxed{1}` 仍由 KaTeX 渲染 |
| 14 DSH 插件 | 插件入口导出 `name`/`inject`/`apply`；`apply` 注册 `md2pdf_convert`；工具参数含 `input` 必填与 `page_size` 枚举；真实转换 `sample.md` 生成 PDF（页数 ≥1）；显式 `title`/`--no-header`/A3 可用；输入不存在、缺 `input`、非法 `page_size` 均报错 |

辅助脚本：`test/helper_blank_gap.py` 用 `pdftotext -bbox` 按页解析坐标，量出两个段落标记之间的真实留白高度（注意必须用测试生成的 `$OUT/sample.pdf`，无标题变体可能把整段留白挤到页边界）；`test/helper_text_height.py` 统计中位字高，验证 `--font-size` 真正生效；`test/helper_line_breaks.py` 检查 PDF 里 A./B./C./D. 是否逐行排列；`test/helper_frac_align.py` 用 600dpi 光栅 + `pdftotext -bbox` 量出分式墨迹高度、分数线位置与同排中文字面视觉中线的偏差（`--check=big|small` 直接判定）。`test/helper_ans_box.py` 找到 PDF 中含带圈数字的词，在 600dpi 光栅里检测左右竖直边框，确认 `.ans-box` 真的框住了文字（`--check` 直接判定）。

## 真实文档验证

用本工具把三份真实试卷和一份自检样张（含公式、表格、答题留白、1200px 整页扫描图）转成 PDF：

| 输入 md | 页数 | 体积 | 文本行数 | 说明 |
| --- | --- | --- | --- | --- |
| test/fixtures/sample.md | 5 | 916 KB | 239 | 数学试卷（21 题，选择/填空/解答，13em/15em 作答留白）+ 全部特性自检 |
| 交附2026年高一物理调研测试卷.md | 4 | 1.6 MB | 225 | 与 reportlab 手工版页数一致 |
| 交附高一物理期中考试卷.md | 7 | 2.9 MB | 316 | 表格（钩码/弹簧长度数据）正常 |
| 七宝中学高一物理10月考_试卷与答案.md | 17 | 6.4 MB | 431 | 后半部分为整页答案扫描图（850×1202，122 ppi） |

校验方式与结果：

- `pdftotext` 中 `@@MATH` 与 U+FFFD 残留均为 **0**；
- 页眉 / 页脚按坐标定位（y<40pt / y>790pt）均存在，右页眉 xMin≈516pt；
- 72 dpi 光栅化统计墨迹位置：正文 x 范围 45–550pt（A4 + 16mm 边距），页眉页脚落在上下页边距区；
- 渲染交叉验证：PDFium（pypdfium2）、MuPDF（mutool / PyMuPDF）、poppler 三套渲染器结果一致（图片、渐变、bbox 正确）；
- 转换耗时：6–25 KB 文档 ≈ 1.0 s（含启动 Chromium）。
>>>>>>> 0b17c2458bbbf2a109ec02d587cb827deb34fc37

## 已知限制与 FAQ

- **单换行默认开启**：`breaks: true` 让每个换行都成为 `<br>`，适合试卷/选项逐行排版；若某份散文是硬折行（每行不是语义换行），会多出换行，用 `--no-soft-breaks` 关闭。独占一行的公式/留白占位符会被自动整理成独立段落，不受影响。
- **CLI 参数被样式表覆盖**：若在 `assets/print.css` 的 `@media print` 里写死 `body { font-size: 12pt }` 或 `@page { margin: … }`，`--font-size`、`--line-height`、`--margin` 会失效（v1.1.0 已把这两处改为 `var(--body-size)` / 交给 `page.pdf()`，并新增断言守护）。
- **poppler 渲染旧产物丢图**：早期版本生成的 PDF 曾被 poppler 24.02 的 `pdftoppm` 跳过图片对象（`pdfimages -list` 显示对象存在，但渲染为白），PDFium/MuPDF 正常；用当前版本重新生成后 poppler 渲染完全正常。若手头有旧 PDF，重新转换即可（`mutool clean old.pdf` 也能修复该结构问题）。
- **中文文本抽取**：Chromium 输出的是 Type3/CID 字形，`pdftotext` 抽取中文混排页眉时可能逐字拆行，且 Type3 字体的 bbox 高度不可靠；故测试用 `-bbox` 按坐标/中位字高断言，而不是按行匹配。阅读与打印不受影响。
- **字体**：默认 `SimSun` / `SimHei`，Linux 上若没有这两族字体，请用 `--body-font` / `--heading-font` 指定已装字体（如 `Noto Serif CJK SC`），或用 `fc-list :lang=zh` 查看。
- **不要用 `chrome --headless --print-to-pdf`**：本机该 CLI 会挂起，这也是本工具选择 Playwright `page.pdf()` 的原因（实测 300ms–1s）。
- **首标题去重**：显式传 `--title` 时，md 里与标题重复的首个一级标题会被自动删除；紧随其后的 `<center>…</center>` 会自动变成副标题。

## 目录结构

```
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
<<<<<<< HEAD
│   ├── run.sh             测试主脚本（各版本断言数见 CHANGELOG）
=======
│   ├── run.sh             49 项测试
>>>>>>> 0b17c2458bbbf2a109ec02d587cb827deb34fc37
│   ├── helper_blank_gap.py 留白几何测量
│   ├── helper_text_height.py 字高测量
│   ├── helper_line_breaks.py 选项逐行检查
│   ├── plugin.test.mjs    DSH 插件入口离线单测
│   ├── helper_frac_align.py 分式高度/分数线对齐测量
│   ├── helper_ans_box.py  带圈数字文本框边框检测
│   └── fixtures/          sample.md、breaks.md、frac_dfrac.md、frac_frac.md、boxed.md、pic.png
├── examples/              真实文档转换结果（4 个 PDF）
<<<<<<< HEAD
├── CHANGELOG.md           更新记录（版本节点、时间、变化）
└── package.json
```

## 版本历史

更新内容按时间记录在 **[CHANGELOG.md](CHANGELOG.md)**；本 README 只描述当前稳定行为。
=======
└── package.json
```

## 变更记录

- **v1.5.0**：新增 **DSH 插件**支持 —— `lib/dsh-plugin.mjs` 导出 `name`/`inject`/`apply`，注册模型工具 `md2pdf_convert`；`cordis.patch.yml` + `package.json` 的 `dsh.bundle.patch` 使其可作为 profile bundle 安装；`engines.dsh` 限定兼容版本；新增离线单测 `test/plugin.test.mjs`，测试 46 → 49 项（第 14 组）。
- **v1.4.0**：公式里的带圈数字（`\boxed{①②③}`、`\text{①}`）改用 HTML 文本框 `.ans-box` 渲染 —— KaTeX 字体没有这些字形，原先会打印 `No character metrics for '①' in style 'Main-Regular' and mode 'text'` 并把 `\boxed` 的边框宽度按 0 计算（实际渲染成一条竖线、文字溢出）；现在自动回退并在日志给出中文提示，普通 `\boxed{1}` 不受影响；测试 39 → 46 项（新增第 13 组、`boxed.md`、`helper_ans_box.py`）。
- **v1.3.0**：正文默认小四号宋体（12pt SimSun）+ 标题黑体经 `pdffonts` 断言守护；行内 `\dfrac` 保持 display 大分式（去掉 `\dfrac→\frac` 宏），含分式的行内公式加 `.math-lift` 包装整体微抬 0.1em，使分数线对齐中文字面视觉中线（`\dfrac` 偏差 ≈0.1pt、`\frac` ≈0.7pt）；英文/中文字体栈去掉多余 `serif` 兜底；测试 33 → 39 项（新增字体与分式对齐组、`helper_frac_align.py` 与两个分式 fixture）。
- **v1.2.0**：支持单换行（`breaks: true`），选择题选项逐行写即成多行；行尾双空格、行尾反斜杠、`<br>` 一并生效；独占一行的公式/留白占位符自动转为独立段落；新增 `--no-soft-breaks`；测试 29 → 33 项（新增换行组与 `helper_line_breaks.py`）。
- **v1.1.0**：新增 LaTeX 标准分隔符 `\(...\)`（行内）与 `\[...\]`（行间）；代码块/行内代码内的公式标记不再误解析；样式表与 CLI 参数打通（`--font-size/--line-height/--margin/--body-font/--heading-font` 生效，默认 12pt / 1.5 行距）；测试 24 → 29 项。
- **v1.0.0**：首个版本，md → HTML → 无头 Chromium PDF，24 项测试。
>>>>>>> 0b17c2458bbbf2a109ec02d587cb827deb34fc37

## License

MIT
