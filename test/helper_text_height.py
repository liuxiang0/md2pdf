import re
import statistics
import subprocess
import sys


def main():
    pdf = sys.argv[1]
    lo = float(sys.argv[2]) if len(sys.argv) > 2 else 4.0
    hi = float(sys.argv[3]) if len(sys.argv) > 3 else 20.0
    xml = subprocess.run(['pdftotext', '-bbox', pdf, '-'],
                         capture_output=True, text=True).stdout
    hs = []
    for m in re.finditer(
            r'yMin="([\d.]+)" xMax="[\d.]+" yMax="([\d.]+)"', xml):
        h = float(m.group(2)) - float(m.group(1))
        if lo < h < hi:
            hs.append(h)
    print(round(statistics.median(hs), 2) if hs else -1)


if __name__ == '__main__':
    main()
