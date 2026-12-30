'use strict';
/**
 * 安全校验：字体名/字号/行高/强调色来自 CLI、插件参数或直接调用 convert()/buildHtml()
 * 的选项，会被拼进 CSS 变量与内联脚本。统一白名单校验，防止引号、分号、尖括号等字符
 * 逃逸注入任意 CSS/JS。
 */
const SAFE_FONT_RE = /^[\p{L}][\p{L}\p{N} ._-]*$/u;
const SAFE_SIZE_RE = /^\d+(?:\.\d+)?(?:pt|px|em|rem|%|cm|in|mm)?$/;
const SAFE_NUM_RE = /^\d+(?:\.\d+)?$/;
const SAFE_COLOR_RE = /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})|[\p{L}]+|(?:rgb|rgba|hsl|hsla)\(\s*[\d\s.,%]+\s*\))$/iu;

/** 校验单个字符串选项：合法则采用，非法则回退默认值并返回告警 */
function pickSafe(value, fallback, re, label) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return { value: fallback, warn: '' };
  }
  const v = String(value).trim();
  if (re.test(v)) return { value: v, warn: '' };
  return { value: fallback, warn: `${label} “${v}” 含非法字符，已回退为默认值 ${fallback}` };
}

module.exports = { SAFE_FONT_RE, SAFE_SIZE_RE, SAFE_NUM_RE, SAFE_COLOR_RE, pickSafe };
