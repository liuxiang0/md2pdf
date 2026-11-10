"""测量行内分式：高度、分数线位置与同排中文字面视觉中线的偏差（单位 pt）。

用法：helper_frac_align.py <pdf> [页码(默认1)]
输出：一行 JSON 列表；每项 {h, bar, cjk_center, delta}
  h          = 分母墨迹底 - 分子墨迹顶（分式总墨迹高度）
  bar        = 分数线估计高度 = (分子盒底 + 分母盒顶)/2
  cjk_center = 同排中文字墨迹视觉中线
  delta      = bar - cjk_center（越接近 0 越对齐）
无法识别时输出 -1。
"""
import json
import re
import subprocess
import sys
import tempfile
import os

from PIL import Image


def words_of(pdf, page_no):
    xml = subprocess.run(['pdftotext', '-bbox', '-f', str(page_no), '-l', str(page_no), pdf, '-'],
                         capture_output=True, text=True).stdout
    words = []
    for m in re.finditer(
            r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>',
            xml):
        words.append((float(m.group(1)), float(m.group(2)), float(m.group(3)),
                      float(m.group(4)), m.group(5)))
    return words


def raster(pdf, page_no, dpi=600):
    tmp = tempfile.mkdtemp(prefix='fracalign_')
    subprocess.run(['pdftoppm', '-r', str(dpi), '-png', '-f', str(page_no), '-l', str(page_no),
                    pdf, os.path.join(tmp, 'p')], capture_output=True)
    png = [os.path.join(tmp, f) for f in sorted(os.listdir(tmp)) if f.endswith('.png')]
    if not png:
        return None, None, tmp
    im = Image.open(png[0]).convert('L')
    return im, dpi / 72.0, tmp


def ink(im, scale, box):
    x0, y0, x1, y1 = box
    X0, X1 = int(x0 * scale), int(x1 * scale) + 1
    Y0, Y1 = int(y0 * scale), int(y1 * scale) + 1
    px = im.load()
    xs, ys = [], []
    for y in range(max(0, Y0), min(im.height, Y1)):
        for x in range(max(0, X0), min(im.width, X1)):
            if px[x, y] < 140:
                xs.append(x)
                ys.append(y)
    if not xs:
        return None
    return (min(xs) / scale, min(ys) / scale, max(xs) / scale, max(ys) / scale)


CJK = re.compile(r'[\u3400-\u9fff\uf900-\ufaff]')


def main():
    pdf = sys.argv[1]
    page_no = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    words = words_of(pdf, page_no)
    im, scale, tmp = raster(pdf, page_no)
    if im is None:
        print(-1)
        return
    uniq = measure(words, im, scale)
    print(json.dumps(uniq) if uniq else -1)


def measure(words, im, scale):
    # 找「分子 / 分母」对：横向重叠、上下分离、垂直间隙小
    pairs = []
    for a in words:
        for b in words:
            if a is b:
                continue
            ov = min(a[2], b[2]) - max(a[0], b[0])
            if ov < 0.6 * min(a[2] - a[0], b[2] - b[0]):
                continue
            if not (a[3] <= b[1] + 2.5 and -2.5 <= b[1] - a[3] < 6):
                continue
            if (a[2] - a[0]) > 20 or (b[2] - b[0]) > 20:
                continue
            if CJK.search(a[4]) or CJK.search(b[4]):
                continue
            pairs.append((a, b))
    out = []
    for a, b in pairs:
        ia, ib = ink(im, scale, a[:4]), ink(im, scale, b[:4])
        if not ia or not ib:
            continue
        h = ib[3] - ia[1]
        bar = (a[3] + b[1]) / 2.0
        # 同排中文字：墨迹中心与分数线相差 < 8pt
        centers = []
        for w in words:
            if not CJK.search(w[4]):
                continue
            iw = ink(im, scale, w[:4])
            if not iw:
                continue
            c = (iw[1] + iw[3]) / 2.0
            if abs(c - bar) < 8:
                centers.append(c)
        if not centers:
            continue
        cjk_center = sum(centers) / len(centers)
        out.append({'h': round(h, 2), 'bar': round(bar, 2),
                    'cjk_center': round(cjk_center, 2),
                    'delta': round(bar - cjk_center, 2)})
    # 去掉重复配对（同一分式被多次记录）
    uniq = []
    for o in out:
        if not any(abs(o['bar'] - p['bar']) < 0.3 and abs(o['h'] - p['h']) < 1 for p in uniq):
            uniq.append(o)
    return uniq


def check_mode(pdf, page_no, kind):
    """--check big|small：返回 0 表示达标，并打印 "h=.. delta=.." """
    words = words_of(pdf, page_no)
    im, scale, _tmp = raster(pdf, page_no)
    if im is None:
        return 1, 'no raster'
    res = measure(words, im, scale)
    if not res:
        return 1, '未识别到分式'
    o = res[0]
    if kind == 'big':
        good = o['h'] >= 20
    else:
        good = o['h'] < 15
    good = good and abs(o['delta']) <= 1.2
    return (0 if good else 1), 'h=%.2f delta=%.2f' % (o['h'], o['delta'])


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    mode = None
    for a in sys.argv[1:]:
        if a.startswith('--check='):
            mode = a.split('=', 1)[1]
    if mode:
        code, msg = check_mode(args[0], int(args[1]) if len(args) > 1 else 1, mode)
        print(msg)
        sys.exit(code)
    main()
