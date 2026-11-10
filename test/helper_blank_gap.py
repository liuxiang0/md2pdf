import re
import subprocess
import sys


def pages_of(pdf):
    xml = subprocess.run(['pdftotext', '-bbox', pdf, '-'],
                         capture_output=True, text=True).stdout
    pages = []
    for pm in re.finditer(r'<page[^>]*>(.*?)</page>', xml, re.S):
        words = []
        for m in re.finditer(
                r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>',
                pm.group(1)):
            words.append((float(m.group(2)), float(m.group(4)), m.group(5)))
        pages.append(words)
    return pages


def main():
    pdf, before, after = sys.argv[1], sys.argv[2], sys.argv[3]
    for words in pages_of(pdf):
        idx_before = None
        for i, (_, _, t) in enumerate(words):
            if before in t and idx_before is None:
                idx_before = i
                continue
            if after in t and idx_before is not None:
                y_before = max(w[1] for w in words[:i])
                print(round(words[i][0] - y_before, 1))
                return
    print(-1)


if __name__ == '__main__':
    main()
