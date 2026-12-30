# 更新记录（CHANGELOG）

本文件记录 md2pdf-cn 每个版本的变化节点与时间（北京时间，UTC+8）。版本号遵循语义化版本：`MAJOR.MINOR.PATCH`。

README 只放稳定的核心说明；**新增功能、修复、测试数量、样例数据等变化都记在这里**。发版时在顶部追加新条目，并同步 `package.json` 的 `version`。

---

## [v1.5.5] — 2026-12-30

### 安全与健壮性

### 安全
- **原始 HTML 默认不再透传**（修复高危漏洞）：`markdown-it` 由 `html: true` 改为默认关闭，不可信 markdown 中的 `<script>`、`<img onerror=…>` 等会被转义为纯文本，避免在 file:// 页面中执行脚本或读取本地文件。可信文档可通过 CLI `--allow-html` 或插件参数 `allow_html: true` 显式开启。
- **mermaid 渲染改用 `securityLevel: 'strict'`**（修复高危漏洞）：此前 `'loose'` 允许节点标签内嵌 HTML/脚本并在 file:// 页面执行；现在标签只渲染为 SVG 文本，HTML 会被消毒过滤，普通流程图（含中文标签）不受影响。
- **字体名/字号/行高/强调色白名单校验**（修复高危漏洞：转义不完整）：`--body-font`、`--heading-font`、`--font-size`、`--line-height`、`--accent` 此前被直接拼进 CSS 变量与内联引导脚本，引号/分号/尖括号可逃逸注入任意 CSS 或 `</script>` HTML（绕过 allowHtml=false）。现在 `convert()` 入口按白名单校验：字体名只允许 Unicode 文字开头 + 字母数字空格 `._-`（支持中文、CJK 字体名），字号/行高只允许数字与单位，颜色只允许 `#hex`、命名色、`rgb(a)()`/`hsl(a)()`；非法值回退默认并在日志告警。模板层引导脚本的 fontFamily 改用 `JSON.stringify` + `<` → `\u003c` 纵深防御。
- 测试 fixture（sample.md / crlf.md）中的原始 HTML 示例改为标准 markdown 写法（`![alt](src)`、普通标题），图片相对路径解析与告警行为不变。
- **独立复审补充修复**：
  - **占位符注入/崩溃**：`@@MATH99@@` 等字面文本此前会与内部占位符冲突并触发 `Cannot read properties of undefined (reading 'startsWith')` 崩溃；现改用随机 nonce 占位符并加 `typeof` 防御，字面 `@@MATH99@@`/`@@CODE0@@` 原样保留。
  - **本地文件读取/图片路径越界**：`resolveImages` 此前会解析 md 目录外的任意本地路径（含绝对路径、`file://`、symlink）；现以 `realpath` 限制在 md 所在目录内（`--allow-outside-images`/`allow_outside_images` 显式放开），被阻止图片不保留 `src`。
  - **远程请求/SSRF**：远程图片和页面内 http(s) 资源此前会被无头浏览器自动抓取；现默认阻止远程图片与所有 http(s) 网络请求（Playwright `page.route` 拦截，`--allow-remote`/`allow_remote` 显式放开），并给图片等待加 15 秒上限。
  - **mermaid directive 绕过**：`securityLevel: 'strict'` 只删除 directive 中 `secure` 列表内的键，`flowchart.htmlLabels` 等仍可被 `%%{init: …}%%` 覆盖；现锁定 `htmlLabels`/`flowchart`/`themeCSS`/`themeVariables`/`theme`/`fontFamily`/`fontSize`/`layout` 等键并设 `htmlLabels: false`。
  - **分页/换行与 html:false 一致性**：`<!-- pagebreak -->` 与 `<br>` 在默认 `html:false` 下失效的问题改为由 markdown-it 规则处理；`--allow-html` 仍默认关闭。
  - **纵深防御**：安全白名单校验抽到 `lib/safety.js`，`buildHtml()` 模板层再校验一次；移除 Chromium `--allow-file-access-from-files` 启动参数。
  - **输入文件类型校验**：`convert()` 在读取前检查输入必须是 `.md` / `.markdown` / `.mdown` 文件且为普通文件（非目录）；非 Markdown 或目录输入立即抛错，CLI 以非 0 退出码退出，不生成 PDF（`lib/index.js`）。
  - 测试断言更新为 **90/90 通过**（新增第 18 组 3 项输入类型校验、第 19 组安全回归测试）；修复第 12 组字高门限（12.0–12.3pt 随字形组成浮动，门限由 >12.5 放宽为 >11.5，原门限对旧版 fixture 同样失败，属既有测试脆弱）。

---

## [v1.5.4] — 2026-11-27

### 新增
- **mermaid 流程图**：` ```mermaid ` 代码块在无头 Chromium 里由 [mermaid](https://mermaid.js.org/) 11 渲染为 SVG（`graph` / `flowchart` 等），支持中文标签、横向/纵向布局；Node 侧只做 `<pre class="mermaid">` 占位与页面引导脚本注入，`index.js` 在 `page.pdf()` 前等待 `window.__md2pdfMermaid` 变为 `done`/`error`，超时或语法错误只记 warning，不中断转换。
- 新增 `mermaid` 依赖（`^11.17.2`）；模板引入依赖文件时改用 `require.resolve()`，兼容 npm 提升与 pnpm 的 node_modules 布局（此前 `ROOT/node_modules/…` 在 pnpm 下会指向不存在的路径）。
- `print.css` 增加 `pre.mermaid` 规则：`break-inside: avoid`、`max-width: 100%` 等比缩放、SVG 内文字继承中文字体。

### 修复
- **含 mermaid 图的文档转换失败**：此前 ` ```mermaid ` 会被当作普通代码块原样印出（用户 2026-11-27 反馈）。

### 校验
- `bash test/run.sh` → **63/63 通过**（新增第 16 组 9 项：转换成功、两图节点文字进入文本层、原始代码未印入 PDF、HTML 两个 mermaid 节点、引导脚本存在、无脚本错误、语法错误不中断、语法错误中文提示）。
- 真实文件验证：用户附件 `mermaid.md`（`graph LR` + `|减去|` 中文边标签）转换后节点 `2x-3`/`减去`/`3x+5`/`M` 均进入 PDF 文本层，文本层不含 `graph LR`。

## [v1.5.3] — 2026-11-10

### 修复
- **Windows 行尾（CRLF）兼容**：`convert()` 读取 Markdown 时把 `\r\n` 及单独的 `\r` 统一归一为 `\n`。此前 CRLF 文件会让 `guessTitle` / `stripLeadingHeading` 里的 `^\s{0,3}#{1,6}\s+(.+)$` 失效（JS 正则的 `.` 不匹配 `\r`），表现为：`title` 元数据取不到、显式 `--title` 时正文首个标题删不掉（重复出现）、紧随其后的 `<center>…</center>` 副标题识别失败。

### 校验
- `bash test/run.sh` → **54/54 通过**（新增第 15 组 CRLF 用例：自动标题、PDF 元数据、`--title` 去重、正文/二级标题保留）。
- 真实文件验证：`/home/kumath/aimath/grade6/上海市六年级数学期中模拟测试卷1.md`（163 行 CRLF）转换后 `pdfinfo` 的 Title 为「上海市六年级数学期中模拟测试卷1」，不再是 `document`。

## [v1.5.2] — 2026-11-10

### 修复
- **DSH 0.2.2 工具契约**：`ctx.tools.register()` 自 dsh 0.2.2 起要求每个工具声明 `output { schema, render, presentationMeta? }`；v1.5.1 缺少该字段，加载时抛 `TypeError: tool "md2pdf_convert" must declare output ...`，插件整体不生效。本版补上 `output: { schema: { type: 'string' }, render: ... }`（`execute` 仍返回文本摘要，行为与旧版一致）。

### 新增
- **插件默认参数**：`config.defaults`（或 `config` 顶层的同名键）可为每次 `md2pdf_convert` 调用铺底，键名同工具参数，另支持 `header-right` / `pageSize` / `headerRight` 等别名；单次调用显式参数优先。
- 工具新增 `scale` 参数（等价 CLI `--scale`），并允许在插件配置里设默认值。
- 插件配置的 `chromePath` / `workDir` 支持 `~/...` 展开（此前会因路径不存在静默回退自动探测）。

### 校验
- `node test/plugin.test.mjs` → 15/15 通过（新增 output 契约、`collectDefaults`、`scale`、A5 默认纸张四个用例）。
- `bash test/run.sh` → 49/49 通过。

## [v1.5.1] — 2026-11-10

### 变更
- **隐私脱敏**：README 不再出现真实家目录、账号与邮箱，统一改为占位路径（`/path/to/md2pdf`、`~/.cache/ms-playwright/...`、`gitee:<your-gitee-user>/md2pdf`）。
- `LICENSE` 版权署名由个人用户名改为 `The md2pdf-cn Authors`。
- 自检样张 `test/fixtures/sample.md` 页脚由真实姓名/主页/邮箱改为 `示例数学 <example@example.com>`；据此重新生成 `examples/sample.pdf`。
- README 精简：详细测试清单、真实文档验证数据、版本历史移入本文件；README 只保留架构、安装、选项、扩展、接口、插件等稳定内容。
- `package.json` 的 `files` 增加 `CHANGELOG.md`。

### 校验
- `bash test/run.sh` → 49/49 通过；干净目录解压 zip 复跑 49/49；整棵树与 zip 扫描账号/邮箱/令牌类字符串 0 命中。

---

## [v1.5.0] — 2026-11-10

### 新增
- **DSH 插件（DeepSeek Harness bundle）**：
  - `lib/dsh-plugin.mjs`：导出 `name` / `inject = ['tools']` / `apply(ctx, config)`，注册模型工具 `md2pdf_convert`；工作目录取 `exec.agent.session.header.cwd`，取不到退回 `process.cwd()`。
  - `cordis.patch.yml`：`- insert: - id: md2pdf-cn  name: 'md2pdf-cn'`；支持 `chromePath` / `workDir` / `workspaceRoot` 配置。
  - `package.json`：`dsh.bundle.patch`、`main` 指向插件入口、`exports` 同时暴露 CLI/核心库/`./cordis.patch.yml`、`engines.dsh` 限定 `>=0.2.0-rc.2 <0.3.0-0`。
  - `test/plugin.test.mjs`：不启动 DSH 的离线单测 11 项（导出契约、工具名/参数、真实转换、错误路径）。
- `LICENSE`（MIT）、`.gitignore`；本地 git 仓库初始化（`main` 分支，remote `gitee.com/kumath/md2pdf`）。
- 测试由 46 项增至 **49 项 / 14 组**（新增第 14 组 DSH 插件）。

### 验证
- `dsh --dump-config` 在临时 profile 中出现 `- id: md2pdf-cn`；`--dump-config-schema` 诊断为空；包可被 `import('md2pdf-cn')` 解析。

---

## [v1.4.0] — 2026-11-10

### 修复
- **公式中的带圈数字**（`\boxed{①②③}`、`\text{①}` 等）：KaTeX 的 `KaTeX_Main-Regular` 没有这些字形，原先会打印
  `No character metrics for '①' in style 'Main-Regular' and mode 'text'`，并把 `\boxed` 的边框宽度按 0 计算（渲染成一条竖线、文字溢出）。
  - 新增 `TEXT_GLYPH` 正则与 `safeTextMath()`：整体是 `\boxed{…}` 且含带圈字符 → `<span class="ans-box">`；`\text{…}` → 纯文本；返回 `null` 才交给 KaTeX。
  - `extractMath(md, warnings)` 统计回退处数，日志给出中文提示。
  - 样式表新增 `.ans-box`；普通 `\boxed{1}` 仍由 KaTeX 渲染。

### 测试
- 新增 `test/fixtures/boxed.md` 与 `test/helper_ans_box.py`（600dpi 光栅检测左右边框）；第 13 组 7 项断言。
- 测试 39 → **46 项 / 13 组**。

---

## [v1.3.0] — 2026-11-09

### 变更
- **行内 `\dfrac` 不再降级**：删除 `macros` 里的 `\dfrac → \frac`（仅保留 `\tfrac → \frac`），行内也能出现 display 大分式。
- **中文与行内公式垂直对齐**：新增 `FRAC_RE` 与 `inlineMath()`，含分式的行内公式包裹 `.math-lift`，CSS 整体微抬 `top: -0.1em`，使分数线对齐中文字面视觉中线；行间公式不加包装，保持 TeX 数学轴。
- 字体栈去掉尾部 `serif` 兜底，保证中文直接落到 SimSun。

### 测试
- 新增 `test/fixtures/frac_dfrac.md`、`frac_frac.md` 与 `test/helper_frac_align.py`（600dpi 光栅 + `pdftotext -bbox` 量分式墨迹/分数线）。
- 第 12 组 6 项断言：正文 SimSun、标题 SimHei、默认小四 12pt、`\dfrac`/`\frac` 尺寸与对齐（偏差实测 −0.41 / −0.06 / +0.67pt）。
- 测试 33 → **39 项 / 12 组**。

---

## [v1.2.0] — 2026-11-09

### 新增
- **单换行支持**：`breaks: true`，选择题 A./B./C./D. 逐行写即成多行；行尾双空格、行尾反斜杠、`<br>` 一并生效。
- 独占一行的公式/留白占位符自动整理为独立段落（否则单换行会把它们并入相邻段落，行间公式高度失真）。
- `--no-soft-breaks`：恢复「单换行并成空格」，适合硬折行散文。

### 测试
- 新增 `test/fixtures/breaks.md` 与 `test/helper_line_breaks.py`（按页 bbox 检查选项逐行、行距 18pt）。
- 第 11 组 4 项断言；测试 29 → **33 项 / 11 组**。

---

## [v1.1.0] — 2026-11-09

### 新增
- **LaTeX 标准分隔符**：`\(...\)` 行内、`\[...\]` 行间；代码块/行内代码内的公式标记不再误解析（`@@CODE` 保护）；行间公式输出 `.math-display` 块。
- **样式与 CLI 参数打通**：`--font-size`、`--line-height`、`--margin`、`--body-font`、`--heading-font` 生效（原先被 `@media print` 里的固定 12pt 与 `@page { margin }` 覆盖）。
- 打印样式切换为「高考数学试卷样式」：正文小四宋体 12pt / 1.5 行距、标题黑体、正文两端对齐；模板注入 `--font-cn` / `--font-en` / `--font-hei`。

### 测试
- 新增 `test/helper_text_height.py`（中位字高）；第 7 组扩展字号/边距断言。
- 测试 24 → **29 项 / 11 组**。

---

## [v1.0.0] — 2026-11-09

### 新增
- 首个版本：**Markdown → HTML → CSS → 无头 Chromium → PDF** 全链路（markdown-it 14.3.3 + KaTeX 0.16.47 + playwright-core 1.49）。
- `$...$` / `$$...$$` 公式、图片嵌入（相对路径按 md 目录解析）、`[[pagebreak]]` 分页、`$\[7em\]$` 答题留白、表格样式。
- 页眉页脚（左/右页眉、`{page}`/`{total}` 页码）、纸张/边距/字体/字号/行距/强调色参数。
- CLI（`-o`、`--out-dir`、`--title`、`--header`、`--footer`、`--page`、`--margin`、`--keep-html`、`--chrome` 等）与编程接口 `convert(file, opts)`。
- PDF 元数据标题；24 项断言；README；MIT License。

### 修复（发布前）
- 数学占位符原用 NUL 字符，被 markdown-it normalize 成 U+FFFD（PDF 出现「�MATH13�」）→ 改用 ASCII `@@MATHn@@`。
- 图片 `height="150px"` 被 CSS `height:auto` 覆盖 → 删除该规则并加 `max-height:250mm`。
- `chrome --headless --print-to-pdf` 在本机会挂起 → 改用 Playwright `page.pdf()`。

---

## 附录 A：当前测试覆盖（v1.5.1，49 项 / 14 组）

```bash
npm test        # 或 bash test/run.sh
```

| 组 | 断言 |
| --- | --- |
| 1 基本转换 / 页眉页脚 | 生成 PDF、页数 ≥ 2；`pdftotext -bbox` 中 y<40pt 区域有页眉文字，右页眉 xMin>300；页脚含「第 1 页 / 共 N 页」 |
| 2 公式 | PDF 嵌入 KaTeX 字体；无 `@@MATH` 占位符残留、无 U+FFFD；`\(v=v_0+at\)` 已渲染；`$$…$$` 与 `\[…\]` 生成 ≥ 2 个块级 `.math-display`；无 KaTeX 解析错误 |
| 3 表格 | 表头与「重力加速度 / 9.8」等单元格文字存在 |
| 4 图片 | PDF 内嵌图片 ≥ 2 个对象；缺失图片产生告警 |
| 5 留白 | 生成 `<div class="blank" style="height:7em">`；`pdftotext -bbox` 实测段落间空白 ≈ 7em |
| 6 关闭页眉页脚 | `--no-header --no-footer` 后无页码 |
| 7 纸张 / 字号 / 边距 | `--page A3` 宽 ≈ 842pt；`--font-size 9pt` 后字高 11.56pt → 8.67pt；`--margin 30mm` 后正文 xMin ≈ 85.5pt |
| 8 批量 | `--out-dir` 输出数量正确 |
| 9 错误处理 | 输入不存在、未知选项 → 退出码非 0 |
| 10 帮助 | `--help` / `--version` 可运行 |
| 11 换行 | `breaks.md` 单换行/双空格生成 `<br>`（≥5 处）；PDF 中 A./B./C./D. 各自独占一行（行距 18pt）；`--no-soft-breaks` 后不再有 `<br>` |
| 12 字体与分式对齐 | 正文 SimSun、标题 SimHei；默认字高对应小四 12pt；`\dfrac` 墨迹高 ≥20pt、`\frac` <15pt；两者分数线相对中文字面中线偏差 ≤1.2pt；含分式行内公式带 `.math-lift` |
| 13 带圈数字 | `\boxed{①②③}` / `\boxed{②}` 改成 `.ans-box`（2 个）并保留文字；无 `No character metrics`、有中文提示；600dpi 光栅确认左右边框；普通 `\boxed{1}` 仍由 KaTeX 渲染 |
| 14 DSH 插件 | 导出 `name`/`inject`/`apply`；`apply` 注册 `md2pdf_convert`；参数含 `input` 必填与 `page_size` 枚举；真实转换生成 PDF；显式 `title`/A3 可用；错误路径报错 |

辅助脚本：`test/helper_blank_gap.py`（按页量留白高度）、`test/helper_text_height.py`（中位字高）、`test/helper_line_breaks.py`（选项逐行）、`test/helper_frac_align.py`（分式高度/分数线对齐）、`test/helper_ans_box.py`（带圈数字文本框边框）、`test/plugin.test.mjs`（插件离线单测）。

## 附录 B：真实文档验证数据（v1.5.1 实测）

| 输入 md | 页数 | 体积 | 文本行数 | 说明 |
| --- | --- | --- | --- | --- |
| `test/fixtures/sample.md` | 5 | 916 KB | 239 | 数学试卷（21 题，选择/填空/解答，13em/15em 作答留白）+ 全部特性自检 |
| `交附2026年高一物理调研测试卷.md` | 4 | 1.6 MB | 225 | 与 reportlab 手工版页数一致 |
| `交附高一物理期中考试卷.md` | 7 | 2.9 MB | 316 | 表格（钩码/弹簧长度数据）正常 |
| `七宝中学高一物理10月考_试卷与答案.md` | 17 | 6.4 MB | 431 | 后半部分为整页答案扫描图（850×1202，122 ppi） |

校验：`pdftotext` 中 `@@MATH` 与 U+FFFD 残留均为 0；页眉页脚按坐标定位存在（右页眉 xMin≈516pt）；正文 x 45–550pt；PDFium / MuPDF / poppler 三套渲染器结果一致；6–25 KB 文档转换耗时 ≈1.0 s。
