#!/usr/bin/env python3
"""world.png에 해상도(0.25°)보다 작아 사라진 섬을 보이는 크기로 그려 넣어요.

여러 번 실행해도 결과가 같아요. prepare_data.py로 world.png를 새로 만든 뒤에도 이 스크립트를 실행하세요.
섬 크기는 게임에서 보이도록 실제보다 크게(과장해서) 그려요.
"""
import json, math, os
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
# 울릉도와 독도는 한 덩어리로 보이지 않도록 사이에 바다 칸을 2칸(약 0.5°) 이상 남겨요. 독도는 그래서 중심을 동쪽으로 조금 옮겼어요.
# 이름, 중심 위도, 경도, 남북 반지름(°), 동서 반지름(°), 가장 높은 곳(m), 쾨펜 기후, 나라 이름
ISLANDS = [
    ("제주도", 33.37, 126.55, 0.34, 0.62, 1950, "Cfa", "South Korea"),
    ("울릉도", 37.50, 130.875, 0.42, 0.42, 984, "Cfa", "South Korea"),
    ("독도", 37.25, 132.125, 0.30, 0.30, 169, "Cfa", "South Korea"),
]
def main():
    meta = json.load(open(os.path.join(HERE, 'meta.json'), encoding='utf-8'))
    path = os.path.join(HERE, 'world.png')
    a = np.array(Image.open(path).convert('RGB'))
    H, W = a.shape[:2]
    for name, la, lo, rla, rlo, peak, kc, cty in ISLANDS:
        k = meta['classes'].index(kc) + 1
        c = meta['countries'].index(cty) + 1
        n = 0
        for y in range(int((90 - la - rla) * 4) - 1, int((90 - la + rla) * 4) + 2):
            for x in range(int((lo - rlo + 180) * 4) - 1, int((lo + rlo + 180) * 4) + 2):
                cla, clo = 90 - (y + 0.5) / 4, (x + 0.5) / 4 - 180
                d = math.hypot((cla - la) / rla, (clo - lo) / rlo)
                if d > 1: continue
                e = int(round(peak * (1 - d ** 1.6) / 25)) + 1
                a[y, x] = (max(int(a[y, x, 0]), e), k, c)
                n += 1
        print(name, n, 'cells')
    Image.fromarray(a, 'RGB').save(path, optimize=True)
if __name__ == '__main__':
    main()
