"""检查 .ans-box（\\boxed{带圈数字} 的 HTML 文本框回退）是否真的画出了边框。

用法：helper_ans_box.py <pdf> [页码]
做法：pdftotext -bbox 找到含带圈数字的词，600dpi 光栅后在词的上下带内
找「竖直暗列」（高度 > 半行高），要求文字左右各有一条，且距离 < 12pt。
输出 JSON：[{text, left, right}]，无边框时为空；退出码不作为判据。
"""
import json
import re
import subprocess
import sys
import tempfile
import os

from PIL import Image

CIRCLED = re.compile(r'[\u2460-\u24FF\u2776-\u2793]')


def words(pdf, page):
    xml = subprocess.run(['pdftotext', '-bbox', '-f', str(page), '-l', str(page), pdf, '-'],
                         capture_output=True, text=True).stdout
    out = []
    for m in re.finditer(
            r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>',
            xml):
        out.append((float(m.group(1)), float(m.group(2)),
                    float(m.group(3)), float(m.group(4)), m.group(5)))
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    pdf = args[0]
    page = int(args[1]) if len(args) > 1 else 1
    ws = [w for w in words(pdf, page) if CIRCLED.search(w[4])]
    if not ws:
        print('[]')
        return
    dpi = 600
    scale = dpi / 72.0
    tmp = tempfile.mkdtemp(prefix='ansbox_')
    subprocess.run(['pdftoppm', '-r', str(dpi), '-png', '-f', str(page), '-l', str(page),
                    pdf, os.path.join(tmp, 'p')], capture_output=True)
    png = [f for f in sorted(os.listdir(tmp)) if f.endswith('.png')]
    im = Image.open(os.path.join(tmp, png[0])).convert('L')
    px = im.load()
    res = []
    for (x0, y0, x1, y1, txt) in ws:
        Y0, Y1 = int(y0 * scale), int(y1 * scale) + 1
        h = Y1 - Y0
        lo = max(0, int((x0 - 14) * scale))
        hi = min(im.width, int((x1 + 14) * scale))
        tall = []
        for x in range(lo, hi):
            n = sum(1 for y in range(Y0, Y1) if px[x, y] < 120)
            if n > 0.45 * h:
                tall.append(x / scale)
        left = [x for x in tall if x < x0]
        right = [x for x in tall if x > x1]
        res.append({'text': txt,
                    'left': round(max(left), 1) if left else None,
                    'right': round(min(right), 1) if right else None})
    if '--check' in sys.argv[1:]:
        boxed = [r for r in res if r['left'] is not None and r['right'] is not None]
        print('带框 %d / 共 %d' % (len(boxed), len(res)))
        sys.exit(0 if len(boxed) >= 2 else 1)
    print(json.dumps(res, ensure_ascii=False))


if __name__ == '__main__':
    main()
