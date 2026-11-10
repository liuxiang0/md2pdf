import re
import subprocess
import sys


def main():
    """检查 PDF 第一页里 A./B./C./D. 四个选项是否各自独占一行（y 递增且间距约一行）。"""
    pdf = sys.argv[1]
    xml = subprocess.run(['pdftotext', '-bbox', pdf, '-'],
                         capture_output=True, text=True).stdout
    page1 = xml.split('<page', 2)[1] if '<page' in xml else xml
    pos = {}
    for m in re.finditer(
            r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="[\d.]+" yMax="[\d.]+">([^<]*)</word>',
            page1):
        text = m.group(3)
        if text in ('A.', 'B.', 'C.', 'D.'):
            pos.setdefault(text, (float(m.group(2)), float(m.group(1))))
    if not all(k in pos for k in ('A.', 'B.', 'C.', 'D.')):
        print(0)
        return
    ys = [pos[k][0] for k in ('A.', 'B.', 'C.', 'D.')]
    ordered = all(ys[i] < ys[i + 1] for i in range(3))
    spaced = all(8 < ys[i + 1] - ys[i] < 40 for i in range(3))
    print(1 if ordered and spaced else 0)


if __name__ == '__main__':
    main()
