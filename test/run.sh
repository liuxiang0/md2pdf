#!/usr/bin/env bash
# md2pdf 自检脚本：覆盖公式、表格、图片、分页、页眉页脚、留白、参数与错误处理
set -uo pipefail

cd "$(dirname "$0")/.." || exit 1
APP=$(pwd)
OUT="$APP/test_out"
FIX="$APP/test/fixtures"
MD2PDF="node $APP/bin/md2pdf.js"
PASS=0; FAIL=0

ok()   { PASS=$((PASS+1)); printf '  \033[32m✔\033[0m %s\n' "$1"; }
bad()  { FAIL=$((FAIL+1)); printf '  \033[31m✘\033[0m %s\n' "$1"; }
check(){ if eval "$2"; then ok "$1"; else bad "$1  [$2]"; fi; }

rm -rf "$OUT"; mkdir -p "$OUT"

echo "== 1. 基本转换 + 页眉/页脚/页码 =="
$MD2PDF "$FIX/sample.md" --title "md2pdf 版式自检" --header "md2pdf 自检文件" -o "$OUT/sample.pdf" >"$OUT/sample.log" 2>&1
check "转换成功生成 PDF" "[ -s '$OUT/sample.pdf' ]"
check "页数 ≥ 2（含强制分页）" "[ \$(pdfinfo '$OUT/sample.pdf' | awk '/^Pages/{print \$2}') -ge 2 ]"
TXT=$(pdftotext "$OUT/sample.pdf" - 2>/dev/null)
# 页眉页脚位于页边距区域：用 bbox 坐标区分正文
pdftotext -bbox -f 1 -l 1 "$OUT/sample.pdf" - 2>/dev/null > "$OUT/page1.bbox.html"
awk -F'"' '/<word/ && $4+0 < 40 {print}' "$OUT/page1.bbox.html" > "$OUT/hdr.txt"
awk -F'"' '/<word/ && $4+0 > 790 {print}' "$OUT/page1.bbox.html" > "$OUT/ftr.txt"
check "页眉文字存在（y<40pt 区域）" "grep -q 'md2pdf' '$OUT/hdr.txt' && grep -q '自检文件' '$OUT/hdr.txt'"
check "页脚页码存在（y>790pt 区域）" "grep -qE '第|页' '$OUT/ftr.txt'"
check "正文标题存在" "grep -q 'md2pdf 版式自检' <<<\"\$TXT\""

$MD2PDF "$FIX/sample.md" -o "$OUT/hdr_right.pdf" --header "左侧页眉" --header-right "右侧页眉" --quiet >/dev/null 2>&1
pdftotext -bbox -f 1 -l 1 "$OUT/hdr_right.pdf" - 2>/dev/null > "$OUT/page1b.html"
awk -F'"' '/<word/ && $4+0 < 40 {print}' "$OUT/page1b.html" > "$OUT/hdr2.txt"
check "左页眉存在" "grep -q '左侧页眉' '$OUT/hdr2.txt'"
RIGHT_X=$(awk -F'"' '/右侧页眉/ {print $2; exit}' "$OUT/hdr2.txt")
if [ -n "$RIGHT_X" ] && awk -v x="$RIGHT_X" 'BEGIN{exit !(x+0 > 300)}'; then RR=1; else RR=0; fi
check "右页眉存在且位于右侧（xMin=${RIGHT_X:-无}）" "[ $RR -eq 1 ]"

echo "== 2. 公式（KaTeX）=="
check "嵌入 KaTeX 字体" "pdffonts '$OUT/sample.pdf' | grep -qi 'katex'"
check "无占位符残留（MATH/\uFFFD）" "! grep -q 'MATH' <<<\"\$TXT\""
check "无替换字符（\uFFFD）" "! grep -q '\xef\xbf\xbd' <<<\"\$TXT\""

# LaTeX 标准分隔符：\(...\) 行内、\[...\] 行间
$MD2PDF "$FIX/sample.md" -o "$OUT/latex.pdf" --keep-html --work-dir "$OUT/html_math" --quiet >/dev/null 2>&1
LHTML=$(ls -t "$OUT"/html_math/*.html 2>/dev/null | head -1)
check "LaTeX 行内 \\(...\\) 已渲染（无 v_0+at 原文残留）" "! grep -qF 'v_0+at' '$LHTML'"
DISP=$(grep -o 'class="math-display"' "$LHTML" 2>/dev/null | wc -l)
check "行间公式（\$\$ 与 \\[...\\]）渲染为块级 ≥ 2 个（实际 ${DISP}）" "[ $DISP -ge 2 ]"
MERR=$(grep -c 'math-error' "$LHTML" 2>/dev/null || true)
check "公式无 KaTeX 解析错误（math-error ${MERR:-0} 个）" "[ ${MERR:-0} -eq 0 ]"

echo "== 3. 表格 =="
check "表格表头存在" "grep -q '重力加速度' <<<\"\$TXT\""
check "表格数值存在" "grep -q '9.8' <<<\"\$TXT\""

echo "== 4. 图片 =="
IMG=$(pdfimages -list "$OUT/sample.pdf" | tail -n +3 | wc -l)
check "PDF 内嵌图片 ≥ 2 张（实际 ${IMG}）" "[ $IMG -ge 2 ]"
check "缺失图片有告警" "grep -q '缺失图片' '$OUT/sample.log'"

echo "== 5. 留白标记 =="
$MD2PDF "$FIX/sample.md" -o "$OUT/sample2.pdf" --keep-html --quiet >/dev/null 2>&1
HTML=$(ls -t "$APP"/.cache/*.html | head -1)
check "生成 blank 留白元素" "grep -q 'class=\"blank\"' '$HTML'"
check "留白高度 7em" "grep -q 'height:7em' '$HTML'"
GAP=$(/usr/bin/python3 "$APP/test/helper_blank_gap.py" "$OUT/sample.pdf" "高的留白" "留白之后" 2>/dev/null || echo -1)
if [ "$GAP" != "-1" ] && awk -v g="$GAP" 'BEGIN{exit !(g>40 && g<140)}'; then BG=1; else BG=0; fi
check "留白实际渲染高度 ≈ 7em（实测 ${GAP}pt，7em@12pt≈84pt）" "[ $BG -eq 1 ]"

echo "== 6. 关闭页眉页脚 =="
$MD2PDF "$FIX/sample.md" -o "$OUT/nohf.pdf" --no-header --no-footer --quiet >/dev/null 2>&1
NTXT=$(pdftotext "$OUT/nohf.pdf" - 2>/dev/null)
check "无页脚页码" "! grep -qE '共 *[0-9]+ *页' <<<\"\$NTXT\""

echo "== 7. 纸张与边距参数 =="
$MD2PDF "$FIX/sample.md" -o "$OUT/a3.pdf" --page A3 --margin 20mm 16mm --quiet >/dev/null 2>&1
W=$(pdfinfo "$OUT/a3.pdf" | awk '/Page size/{printf "%d", $3}')
check "A3 宽度 ≈ 842pt（实际 ${W}）" "[ $W -ge 830 ] && [ $W -le 860 ]"

# --font-size / --line-height 生效（默认 12pt → 9pt 后字高变小）
$MD2PDF "$FIX/sample.md" -o "$OUT/fs_default.pdf" --quiet >/dev/null 2>&1
$MD2PDF "$FIX/sample.md" -o "$OUT/fs_9.pdf" --font-size 9pt --line-height 1.2 --quiet >/dev/null 2>&1
H1=$(/usr/bin/python3 "$APP/test/helper_text_height.py" "$OUT/fs_default.pdf")
H2=$(/usr/bin/python3 "$APP/test/helper_text_height.py" "$OUT/fs_9.pdf")
if awk -v a="$H1" -v b="$H2" 'BEGIN{exit !(a>10 && b>6 && a-b>1.5)}'; then FS=1; else FS=0; fi
check "--font-size 生效（12pt=${H1}pt vs 9pt=${H2}pt）" "[ $FS -eq 1 ]"

# --margin 生效（30mm 边距时正文左边界明显右移）
$MD2PDF "$FIX/sample.md" -o "$OUT/m30.pdf" --margin "30mm 30mm 30mm 30mm" --no-header --no-footer --quiet >/dev/null 2>&1
MX=$(pdftotext -bbox -f 2 -l 2 "$OUT/m30.pdf" - 2>/dev/null | /usr/bin/python3 -c "
import sys,re
xs=[float(m.group(1)) for m in re.finditer(r'xMin=\"([\d.]+)\"', sys.stdin.read())]
print(round(min(xs),1) if xs else -1)")
if awk -v x="$MX" 'BEGIN{exit !(x>70)}'; then MG=1; else MG=0; fi
check "--margin 生效（30mm 时正文 xMin=${MX}pt）" "[ $MG -eq 1 ]"

echo "== 8. 批量转换 =="
$MD2PDF "$FIX/sample.md" "$FIX/sample.md" --out-dir "$OUT/batch" --quiet >/dev/null 2>&1
check "批量输出 1 个 PDF（同名覆盖）" "[ \$(ls '$OUT/batch'/*.pdf 2>/dev/null | wc -l) -eq 1 ]"

echo "== 9. 错误处理 =="
$MD2PDF "$OUT/不存在.md" -o "$OUT/x.pdf" >/dev/null 2>&1
check "输入不存在时退出码非 0" "[ $? -ne 0 ]"
$MD2PDF "$FIX/sample.md" --bad-option >/dev/null 2>&1
check "未知选项时退出码非 0" "[ $? -ne 0 ]"

echo "== 10. --help / --version =="
check "--help 可运行" "$MD2PDF --help | grep -q '用法'"
check "--version 可运行" "$MD2PDF --version | grep -qE '^[0-9]+\.[0-9]+\.[0-9]+'"

echo "== 11. 单换行（选择题选项 / 行尾双空格）=="
$MD2PDF "$FIX/breaks.md" -o "$OUT/breaks.pdf" --keep-html --work-dir "$OUT/html_brk" --quiet >/dev/null 2>&1
BRK_HTML="$OUT/html_brk/breaks.html"
BR=$(grep -o '<br>' "$BRK_HTML" 2>/dev/null | wc -l)
check "单换行 / 双空格生成 <br>（${BR} 处 ≥5）" "[ ${BR:-0} -ge 5 ]"
LB=$(/usr/bin/python3 "$APP/test/helper_line_breaks.py" "$OUT/breaks.pdf" 2>/dev/null || echo 0)
check "A/B/C/D 每个选项独占一行（y 递增，helper=${LB}）" "[ ${LB:-0} -eq 1 ]"

$MD2PDF "$FIX/breaks.md" -o "$OUT/breaks_nb.pdf" --keep-html --work-dir "$OUT/html_nb" --no-soft-breaks --quiet >/dev/null 2>&1
NB=$(grep -o '<br>' "$OUT/html_nb/breaks.html" 2>/dev/null | wc -l)
# 关闭后仅剩「行尾双空格」这类 CommonMark 硬换行，选项之间不应再有 <br>
if [ "${NB:-9}" -le 1 ] && ! grep -q '选项甲<br>' "$OUT/html_nb/breaks.html"; then NS=1; else NS=0; fi
check "--no-soft-breaks 关闭单换行（仅剩硬换行 ${NB} 处）" "[ $NS -eq 1 ]"

# 真实样张（含数学选择题，选项跨两行）也要有单换行
$MD2PDF "$FIX/sample.md" -o "$OUT/sample_brk.pdf" --keep-html --work-dir "$OUT/html_sbrk" --quiet >/dev/null 2>&1
SBR=$(grep -o '<br>' "$OUT/html_sbrk/sample.html" 2>/dev/null | wc -l)
check "sample.md 单换行生效（${SBR} 处 <br> ≥5）" "[ ${SBR:-0} -ge 5 ]"

echo "== 12. 正文字体（小四号宋体）与行内分式对齐 =="
# 正文中文宋体、标题黑体（pdffonts 列出嵌入字体子集）
check "正文中文使用宋体 SimSun" "pdffonts '$OUT/sample.pdf' | grep -q 'SimSun'"
check "标题使用黑体 SimHei" "pdffonts '$OUT/sample.pdf' | grep -q 'SimHei'"
# 12pt 字形的 pdftotext bbox 中位字高约 12.0–12.3（随字形组成浮动），门限留足余量
if awk -v h="$H1" 'BEGIN{exit !(h>11.5 && h<14)}'; then P12=1; else P12=0; fi
check "正文默认小四号（12pt，实测字高 ${H1}pt）" "[ $P12 -eq 1 ]"

$MD2PDF "$FIX/frac_dfrac.md" -o "$OUT/frac_dfrac.pdf" --keep-html --work-dir "$OUT/html_frac" --quiet >/dev/null 2>&1
$MD2PDF "$FIX/frac_frac.md" -o "$OUT/frac_frac.pdf" --quiet >/dev/null 2>&1
DB=$(/usr/bin/python3 "$APP/test/helper_frac_align.py" "$OUT/frac_dfrac.pdf" --check=big 2>/dev/null); DB=$?
SB=$(/usr/bin/python3 "$APP/test/helper_frac_align.py" "$OUT/frac_frac.pdf" --check=small 2>/dev/null); SB=$?
if [ "$DB" -eq 0 ]; then ok "\\dfrac 行内保持大分式且分数线对齐（$(/usr/bin/python3 "$APP/test/helper_frac_align.py" "$OUT/frac_dfrac.pdf" --check=big 2>/dev/null)）"; else bad "\\dfrac 行内保持大分式且分数线对齐"; fi
if [ "$SB" -eq 0 ]; then ok "\\frac 行内保持小分式且分数线对齐（$(/usr/bin/python3 "$APP/test/helper_frac_align.py" "$OUT/frac_frac.pdf" --check=small 2>/dev/null)）"; else bad "\\frac 行内保持小分式且分数线对齐"; fi
LIFT=$(grep -o 'class="math-lift"' "$OUT/html_frac/frac_dfrac.html" 2>/dev/null | wc -l)
check "含分式的行内公式带 .math-lift 包装（${LIFT} 处）" "[ ${LIFT:-0} -ge 1 ]"

echo "== 13. 公式里的带圈数字（\boxed{①②③}）=="
$MD2PDF "$FIX/boxed.md" -o "$OUT/boxed.pdf" --keep-html --work-dir "$OUT/html_box" >"$OUT/boxed.log" 2>&1
check "转换成功" "[ -s '$OUT/boxed.pdf' ]"
check "无 KaTeX 字形缺失警告（No character metrics）" "! grep -q 'No character metrics' '$OUT/boxed.log'"
check "CLI 给出中文提示" "grep -q '带圈数字' '$OUT/boxed.log'"
BH=$(ls -t "$OUT"/html_box/*.html 2>/dev/null | head -1)
AB=$(grep -o 'class="ans-box"' "$BH" 2>/dev/null | wc -l)
check "\\boxed{①②③} / \\boxed{②} 渲染为 .ans-box（实际 ${AB} 个）" "[ ${AB:-0} -eq 2 ]"
BT=$(pdftotext "$OUT/boxed.pdf" - 2>/dev/null)
check "PDF 文本保留 ①②③" "grep -q '①②③' <<<\"\$BT\""
FBOX=$(grep -o 'stretchy fbox' "$BH" 2>/dev/null | wc -l)
check "普通 \\boxed{1} 仍由 KaTeX 渲染（fbox ${FBOX} 个）" "[ ${FBOX:-0} -ge 1 ]"
/usr/bin/python3 "$APP/test/helper_ans_box.py" "$OUT/boxed.pdf" --check >"$OUT/boxed_geo.txt" 2>&1; BG=$?
check "文本框左右边框已画出（$(cat "$OUT/boxed_geo.txt")）" "[ $BG -eq 0 ]"

echo "== 14. DSH 插件入口（md2pdf_convert）=="
node "$APP/test/plugin.test.mjs" >"$OUT/plugin.log" 2>&1; PG=$?
check "插件契约 + 工具执行（node test/plugin.test.mjs）" "[ $PG -eq 0 ]"
check "插件测试无失败项" "grep -q '0 失败' '$OUT/plugin.log'"
check "插件导出 name/inject/apply" "grep -q 'md2pdf-cn' '$OUT/plugin.log'"

echo "== 15. Windows 行尾（CRLF）归一化 =="
$MD2PDF "$FIX/crlf.md" -o "$OUT/crlf.pdf" --no-header --no-footer >"$OUT/crlf.log" 2>&1
check "CRLF 文件转换成功" "[ -s '$OUT/crlf.pdf' ]"
CT=$(pdftotext "$OUT/crlf.pdf" - 2>/dev/null)
check "CRLF 下自动识别标题" "grep -q '行尾归一测试标题' <<<\"\$CT\""
check "PDF 元数据标题正确" "pdfinfo '$OUT/crlf.pdf' | grep -q '行尾归一测试标题'"
$MD2PDF "$FIX/crlf.md" -o "$OUT/crlf_title.pdf" --title "行尾归一测试标题" --no-header --no-footer >/dev/null 2>&1
CT2=$(pdftotext "$OUT/crlf_title.pdf" - 2>/dev/null)
CNT=$(grep -o '行尾归一测试标题' <<<"$CT2" | wc -l)
check "CRLF 下显式 --title 去重（标题出现 ${CNT:-0} 次）" "[ ${CNT:-0} -eq 1 ]"
check "CRLF 下正文与二级标题保留" "grep -q '这是正文第一段' <<<\"\$CT2\" && grep -q '小节内容' <<<\"\$CT2\""

echo "== 16. mermaid 流程图 =="
$MD2PDF "$FIX/mermaid.md" -o "$OUT/mermaid.pdf" --keep-html --work-dir "$OUT/html_mermaid" --no-header --no-footer >"$OUT/mermaid.log" 2>&1
check "mermaid 文件转换成功" "[ -s '$OUT/mermaid.pdf' ]"
MT=$(pdftotext "$OUT/mermaid.pdf" - 2>/dev/null)
check "横向流程图节点文字进入文本层" "grep -q '2x-3' <<<\"\$MT\" && grep -q '3x+5' <<<\"\$MT\" && grep -q '减去' <<<\"\$MT\""
check "纵向流程图节点文字进入文本层" "grep -q '开始' <<<\"\$MT\" && grep -q '判断' <<<\"\$MT\" && grep -q '跳过' <<<\"\$MT\""
check "原始 mermaid 代码未印进 PDF" "! grep -q 'graph LR' <<<\"\$MT\" && ! grep -q 'flowchart TD' <<<\"\$MT\""
MH=$(ls -t "$OUT"/html_mermaid/*.html 2>/dev/null | head -1)
MN=$(grep -o 'class="mermaid"' "$MH" 2>/dev/null | wc -l)
check "HTML 里两个 mermaid 节点（实际 ${MN:-0} 个）" "[ ${MN:-0} -eq 2 ]"
check "页面引入 mermaid.min.js 引导脚本" "grep -q 'mermaid.min.js' '$MH'"
check "渲染无脚本错误" "! grep -q '页面脚本错误' '$OUT/mermaid.log'"
$MD2PDF "$FIX/mermaid_bad.md" -o "$OUT/mermaid_bad.pdf" --no-header --no-footer >"$OUT/mermaid_bad.log" 2>&1
check "语法错误的 mermaid 不中断转换" "[ -s '$OUT/mermaid_bad.pdf' ]"
check "语法错误时给出中文提示" "grep -q 'mermaid 流程图渲染失败' '$OUT/mermaid_bad.log'"

echo "== 17. 字体/字号/颜色选项白名单校验（安全修复 #3）=="
$MD2PDF "$FIX/sample.md" -o "$OUT/inj_font.pdf" --keep-html --work-dir "$OUT/html_inj" --no-header --no-footer --body-font 'x";color:red}/*' >"$OUT/inj_font.log" 2>&1
check "恶意 --body-font 不中断转换" "[ -s '$OUT/inj_font.pdf' ]"
check "恶意字体值回退默认并告警" "grep -q '含非法字符，已回退为默认值 SimSun' '$OUT/inj_font.log'"
IH=$(ls -t "$OUT"/html_inj/*.html 2>/dev/null | head -1)
check "注入载荷未进入 HTML CSS" "! grep -q 'color:red' '$IH' && grep -q -- '--body-font:\"SimSun\"' '$IH'"
$MD2PDF "$FIX/sample.md" -o "$OUT/inj_size.pdf" --no-header --no-footer --font-size '12pt;}@import url(http://evil.example)' --accent 'red}body{display:none' >"$OUT/inj_size.log" 2>&1
check "恶意 --font-size/--accent 回退默认并告警" "grep -q -- '--font-size' '$OUT/inj_size.log' && grep -q -- '--accent' '$OUT/inj_size.log'"
$MD2PDF "$FIX/mermaid.md" -o "$OUT/inj_merm.pdf" --keep-html --work-dir "$OUT/html_inj2" --no-header --no-footer --body-font 'a</script><img src=x onerror=alert(1)>' >"$OUT/inj_merm.log" 2>&1
check "mermaid + 恶意字体不中断转换" "[ -s '$OUT/inj_merm.pdf' ]"
IH2=$(ls -t "$OUT"/html_inj2/*.html 2>/dev/null | head -1)
check "内联脚本无 </script> 逃逸" "! grep -q '</script><img' '$IH2'"
$MD2PDF "$FIX/sample.md" -o "$OUT/font_ok.pdf" --no-header --no-footer --body-font 'Noto Serif CJK SC' --heading-font '楷体' --accent 'rgb(18, 64, 107)' --font-size 10.5pt --line-height 1.8 >"$OUT/font_ok.log" 2>&1
check "合法自定义字体/字号/行高/颜色正常（无安全告警）" "[ -s '$OUT/font_ok.pdf' ] && ! grep -q '含非法字符' '$OUT/font_ok.log'"


echo "== 18. 输入文件类型校验 =="
echo "not markdown" > "$OUT/not_markdown.txt"
$MD2PDF "$OUT/not_markdown.txt" -o "$OUT/not_markdown.pdf" >"$OUT/not_markdown.log" 2>&1; NM=$?
check "非 Markdown 文件直接报错退出（exit=${NM}）" "[ $NM -ne 0 ] && [ ! -e '$OUT/not_markdown.pdf' ]"
check "报错信息明确提示仅支持 .md/.markdown/.mdown" "grep -q '不是 Markdown 文件' '$OUT/not_markdown.log'"
mkdir -p "$OUT/not_markdown_dir.md"
$MD2PDF "$OUT/not_markdown_dir.md" -o "$OUT/dir_input.pdf" >"$OUT/dir_input.log" 2>&1; DIR=$?
check "目录冒充 .md 路径也报错退出（exit=${DIR}）" "[ $DIR -ne 0 ] && [ ! -e '$OUT/dir_input.pdf' ]"

echo "== 19. 安全回归（占位符/分页/图片路径/网络/mermaid directive）=="
mkdir -p "$OUT/sec"
cat > "$OUT/sec/ph.md" <<'EOF'
# 占位符测试

正文 @@MATH99@@ 与 @@CODE0@@ 保留原样。

$$
\frac{1}{2}
$$
EOF
$MD2PDF "$OUT/sec/ph.md" -o "$OUT/sec/ph.pdf" --keep-html --work-dir "$OUT/sec/html_ph" --no-header --no-footer >"$OUT/sec/ph.log" 2>&1
check "字面 @@MATH99@@ / @@CODE0@@ 不崩溃" "[ -s '$OUT/sec/ph.pdf' ]"
PHT=$(pdftotext "$OUT/sec/ph.pdf" - 2>/dev/null)
check "字面占位符文本保留" "grep -q '@@MATH99@@' <<<\"\$PHT\" && grep -q '@@CODE0@@' <<<\"\$PHT\""
PHH=$(ls -t "$OUT"/sec/html_ph/*.html 2>/dev/null | head -1)
check "随机 nonce 占位符无残留" "! grep -q '@@MD2PDF' '$PHH'"

cat > "$OUT/sec/brk.md" <<'EOF'
# 分页换行

第一行<br>第二行

[[pagebreak]]

<!-- pagebreak -->

第三页内容
EOF
$MD2PDF "$OUT/sec/brk.md" -o "$OUT/sec/brk.pdf" --keep-html --work-dir "$OUT/sec/html_brk" --no-header --no-footer >"$OUT/sec/brk.log" 2>&1
check "默认 html:false 下 <br> 渲染为换行" "grep -q '第一行<br>' '$OUT/sec/html_brk/brk.html' && grep -q '第二行' '$OUT/sec/html_brk/brk.html'"
PB=$(grep -o 'class="page-break"' "$OUT/sec/html_brk/brk.html" 2>/dev/null | wc -l)
check "默认 html:false 下 [[pagebreak]] 与 <!-- pagebreak --> 均生效（${PB:-0} 处）" "[ ${PB:-0} -eq 2 ]"
BP=$(pdfinfo "$OUT/sec/brk.pdf" | awk '/^Pages:/{print $2}')
check "强制分页后页数 ≥3（实际 ${BP}）" "[ ${BP:-0} -ge 3 ]"

cat > "$OUT/sec/img.md" <<EOF
# 图片安全检查

![越界]($APP/test/fixtures/pic.png)

![远程](http://127.0.0.1:9/x.png)
EOF
$MD2PDF "$OUT/sec/img.md" -o "$OUT/sec/img.pdf" --keep-html --work-dir "$OUT/sec/html_img" --no-header --no-footer >"$OUT/sec/img.log" 2>&1
check "越界/远程图片不中断转换" "[ -s '$OUT/sec/img.pdf' ]"
check "越界图片被阻止并告警" "grep -q '图片路径越界（已阻止）' '$OUT/sec/img.log'"
check "远程图片被阻止并告警" "grep -q '远程图片已阻止' '$OUT/sec/img.log'"
check "HTML 中被阻止图片不保留 src（仅 data-blocked-src）" "grep -q 'blocked-image' '$OUT/sec/html_img/img.html' && ! grep -qE ' src=\"http://127.0.0.1:9/x.png\"' '$OUT/sec/html_img/img.html'"
$MD2PDF "$OUT/sec/img.md" -o "$OUT/sec/img_allow.pdf" --allow-outside-images --allow-remote --keep-html --work-dir "$OUT/sec/html_img2" --no-header --no-footer >"$OUT/sec/img_allow.log" 2>&1
check "显式 --allow-outside-images/--allow-remote 可放开" "[ -s '$OUT/sec/img_allow.pdf' ] && ! grep -q '图片路径越界' '$OUT/sec/img_allow.log'"

cat > "$OUT/sec/injhtml.md" <<'EOF'
# 默认不透传 HTML

<script>window.__pwn = 1</script>

<img src=x onerror="window.__pwn=2">
EOF
$MD2PDF "$OUT/sec/injhtml.md" -o "$OUT/sec/injhtml.pdf" --keep-html --work-dir "$OUT/sec/html_inj3" --no-header --no-footer >"$OUT/sec/injhtml.log" 2>&1
check "默认 html:false 转义 script/onerror" "! grep -q '<script>window.__pwn' '$OUT/sec/html_inj3/injhtml.html' && ! grep -q 'onerror=\"window.__pwn' '$OUT/sec/html_inj3/injhtml.html'"
$MD2PDF "$OUT/sec/injhtml.md" -o "$OUT/sec/injhtml.pdf" --work-dir "$OUT/sec/html_inj4" --no-header --no-footer >/dev/null 2>&1
check "含恶意 script 的文档仍能转换出不执行脚本的 PDF" "[ -s '$OUT/sec/injhtml.pdf' ]"

cat > "$OUT/sec/rawrem.md" <<'EOF'
# 路由拦截测试

<script src="http://127.0.0.1:9/x.js"></script>

<script src="file:///etc/passwd"></script>
EOF
$MD2PDF "$OUT/sec/rawrem.md" -o "$OUT/sec/rawrem.pdf" --allow-html --no-header --no-footer >"$OUT/sec/rawrem.log" 2>&1
check "page.route 默认拦截 http(s) 网络请求" "grep -q '已阻止外部网络请求' '$OUT/sec/rawrem.log'"

cat > "$OUT/sec/md_directive.md" <<'EOF'
# mermaid directive 安全

```mermaid
%%{init: {"flowchart": {"htmlLabels": true}, "themeCSS": "body{color:red}"}}%%
graph LR
A[hello] --> B[world]
```
EOF
$MD2PDF "$OUT/sec/md_directive.md" -o "$OUT/sec/md_directive.pdf" --keep-html --work-dir "$OUT/sec/html_md2" --no-header --no-footer >"$OUT/sec/md_directive.log" 2>&1
check "mermaid directive 文档可转换且无脚本错误" "[ -s '$OUT/sec/md_directive.pdf' ] && ! grep -q '页面脚本错误' '$OUT/sec/md_directive.log'"
MDT=$(pdftotext "$OUT/sec/md_directive.pdf" - 2>/dev/null)
check "mermaid 正常渲染 hello/world" "grep -q 'hello' <<<\"\$MDT\" && grep -q 'world' <<<\"\$MDT\""
check "bootstrap 锁定 htmlLabels/flowchart/themeCSS（secure 列表）" "grep -q \"'themeCSS'\" '$OUT/sec/html_md2/md_directive.html' && grep -q \"htmlLabels: false\" '$OUT/sec/html_md2/md_directive.html'"

echo
printf '结果：\033[32m%d 通过\033[0m，\033[31m%d 失败\033[0m\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
