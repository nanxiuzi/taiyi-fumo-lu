# -*- coding: utf-8 -*-
"""字体离线化：下载 Google Fonts css2 的全部分片(woff2)到 assets/fonts/，
并重写 CSS 指向本地文件。幂等：已下载且非空的分片跳过。
用法: python scripts/localize-fonts.py
"""
import os
import re
import sys
import urllib.request

OUT_DIR = os.path.join(os.path.dirname(__file__), '..', 'assets', 'fonts')
CSS2_URL = ('https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng'
            '&family=Noto+Serif+SC:wght@400;600;700;900&display=swap')
UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/125.0 Safari/537.36')  # 需要现代 UA 才返回 woff2


def fetch(url, binary=False):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = r.read()
    return data if binary else data.decode('utf-8')


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    css = fetch(CSS2_URL)
    urls = re.findall(r'url\((https://fonts\.gstatic\.com/[^)]+)\)', css)
    print('slices referenced:', len(urls))
    mapping = {}
    for i, u in enumerate(sorted(set(urls))):
        fname = 'f%03d.woff2' % i
        path = os.path.join(OUT_DIR, fname)
        if not (os.path.exists(path) and os.path.getsize(path) > 0):
            data = fetch(u, binary=True)
            with open(path, 'wb') as f:
                f.write(data)
        mapping[u] = fname
    for u, fname in mapping.items():
        css = css.replace(u, fname)
    with open(os.path.join(OUT_DIR, 'fonts.css'), 'w', encoding='utf-8') as f:
        f.write(css)
    total = sum(os.path.getsize(os.path.join(OUT_DIR, x))
                for x in os.listdir(OUT_DIR))
    print('files in assets/fonts: %d, total %.1f KB'
          % (len(os.listdir(OUT_DIR)), total / 1024))
    print('OK -> assets/fonts/fonts.css')


if __name__ == '__main__':
    sys.exit(main())
