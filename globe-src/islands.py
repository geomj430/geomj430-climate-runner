#!/usr/bin/env python3
"""world.png에 해상도(0.25°)보다 작아 사라진 섬(제주도·울릉도·바레인·몰타)과 바다를 보이는 크기로 그려 넣어요.

여러 번 실행해도 결과가 같아요. prepare_data.py로 world.png를 새로 만든 뒤에도 이 스크립트를 실행하세요.
섬 크기는 게임에서 보이도록 실제보다 크게(과장해서) 그려요.
"""
import json, math, os
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
# 바레인·몰타는 나라·기후 이름이 나오도록 칸만 표시하고, 모양은 게임(game.js SMALL_ISLES)에서 작은 섬으로 따로 그려요.
# 독도는 울릉도보다 훨씬 작아서 땅 칸으로 그리지 않고, 게임(game.js)에서 바다에서 솟은 작은 바위섬 모형으로만 그려요.
# 이름, 중심 위도, 경도, 남북 반지름(°), 동서 반지름(°), 가장 높은 곳(m), 쾨펜 기후, 나라 이름[, 기울기(°, 반시계)]
# 제주도는 game.js JEJU(섬 모형)와 크기·기울기를 맞춰요
ISLANDS = [
    ("제주도", 33.37, 126.55, 0.4, 0.74, 1950, "Cfa", "South Korea", 14),
    ("울릉도", 37.50, 130.875, 0.42, 0.42, 984, "Cfa", "South Korea"),
    ("바레인", 26.03, 50.55, 0.22, 0.14, 134, "BWh", "Bahrain"),
    ("몰타", 35.92, 14.42, 0.13, 0.13, 253, "Csa", "Malta"),
]
# 좁은 해협(보스포루스·다르다넬스)은 칸보다 훨씬 좁아서 여기서 파지 않고, 게임(game.js STRAITS)에서 물길을 따로 그려요.
STRAITS = []
# 좁고 긴 호수: 실제 호수의 가운데 줄기를 따라 점을 잇고 그 둘레(반폭 °)를 물로 파요.
LAKES = [
    ("바이칼호", [(51.55, 103.75), (51.75, 104.7), (51.9, 105.5), (52.3, 106.3), (52.9, 107.2), (53.4, 108.2), (54.0, 108.9), (54.6, 109.3), (55.2, 109.4), (55.72, 109.55)], 0.28),
    ("탕가니카호", [(-3.35, 29.3), (-4.5, 29.3), (-5.8, 29.5), (-7.0, 30.3), (-8.0, 30.7), (-8.7, 31.0)], 0.2),
    ("말라위호", [(-9.5, 34.0), (-10.5, 34.2), (-11.5, 34.5), (-12.5, 34.4), (-13.5, 34.7), (-14.3, 35.2)], 0.2),
    ("발하슈호", [(46.1, 74.1), (46.4, 75.5), (46.6, 77.0), (46.5, 78.0), (46.8, 79.2)], 0.15),
]
# 마르마라해: 두 해협을 잇는 바다를 온전히 바다로 둬요. (이름, 중심 위도, 경도, 남북 반지름, 동서 반지름)
SEAS = [("마르마라해", 40.72, 28.05, 0.26, 1.05), ("티티카카호", -15.85, -69.4, 0.32, 0.38)]
def seg_dist(p, a, b):
    (py, px), (ay, ax), (by, bx) = p, a, b
    k = math.cos(math.radians(py))
    px, ax, bx = px * k, ax * k, bx * k
    dx, dy = bx - ax, by - ay
    t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))
def carve(a):
    H, W = a.shape[:2]
    for name, pts, hw in STRAITS + LAKES:
        n = 0
        lats = [p[0] for p in pts]; lons = [p[1] for p in pts]
        for y in range(int((90 - max(lats) - hw) * 4) - 1, int((90 - min(lats) + hw) * 4) + 2):
            for x in range(int((min(lons) - hw + 180) * 4) - 1, int((max(lons) + hw + 180) * 4) + 2):
                cla, clo = 90 - (y + 0.5) / 4, (x + 0.5) / 4 - 180
                if min(seg_dist((cla, clo), pts[i], pts[i + 1]) for i in range(len(pts) - 1)) <= hw:
                    a[y, x] = (0, 0, 0); n += 1
        print(name, n, 'cells')
    for name, la, lo, rla, rlo in SEAS:
        n = 0
        for y in range(int((90 - la - rla) * 4) - 1, int((90 - la + rla) * 4) + 2):
            for x in range(int((lo - rlo + 180) * 4) - 1, int((lo + rlo + 180) * 4) + 2):
                cla, clo = 90 - (y + 0.5) / 4, (x + 0.5) / 4 - 180
                if math.hypot((cla - la) / rla, (clo - lo) / rlo) <= 1: a[y, x] = (0, 0, 0); n += 1
        print(name, n, 'cells')
def main():
    meta = json.load(open(os.path.join(HERE, 'meta.json'), encoding='utf-8'))
    path = os.path.join(HERE, 'world.png')
    a = np.array(Image.open(path).convert('RGB'))
    H, W = a.shape[:2]
    for name, la, lo, rla, rlo, peak, kc, cty, *rot in ISLANDS:
        rot = math.radians(rot[0]) if rot else 0.0
        ck = math.cos(math.radians(la))
        k = meta['classes'].index(kc) + 1
        c = meta['countries'].index(cty) + 1
        n = 0
        for y in range(int((90 - la - rla) * 4) - 3, int((90 - la + rla) * 4) + 4):
            for x in range(int((lo - rlo + 180) * 4) - 1, int((lo + rlo + 180) * 4) + 2):
                cla, clo = 90 - (y + 0.5) / 4, (x + 0.5) / 4 - 180
                ex, ez = (clo - lo) * ck, cla - la
                d = math.hypot((ex * math.cos(rot) + ez * math.sin(rot)) / (rlo * ck), (-ex * math.sin(rot) + ez * math.cos(rot)) / rla)
                if d > 1: continue
                e = int(round(peak * (1 - d ** 1.6) / 25)) + 1
                a[y, x] = (max(int(a[y, x, 0]), e), k, c)
                n += 1
        print(name, n, 'cells')
    carve(a)
    Image.fromarray(a, 'RGB').save(path, optimize=True)
if __name__ == '__main__':
    main()
