#!/usr/bin/env python3
"""hawaii.png: 하와이 제도의 실제 섬 모양·고도와 강수량을 게임용 작은 격자로 만들어요.

world.png(0.25°)로는 섬이 몇 칸밖에 안 되어 뭉개지므로, 하와이만 약 1.4km 격자로 따로 그려요(game.js "하와이 제도" 블록).
R = 고도(17m 단위), G = 연 강수량(로그: 200~10,000mm), B = 땅 비율(128이 해안선)
고도 원본: AWS Terrain Tiles(terrarium, 확대 단계 9, USGS 3DEP·NOAA 등 공공 자료)
  https://s3.amazonaws.com/elevation-tiles-prod/terrarium/9/{x}/{y}.png  (x 27~36, y 223~228)
강수량: 무역풍(동북동풍)이 산을 타고 오르는 정도로 어림한 뒤, 주요 지점의 대략적인 연 강수량에 맞춰 보정한 값이에요(학습용 근삿값).
사용법: python3 hawaii.py <9_x_y.png 타일이 있는 폴더>
"""
import math, os, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
Z, X0, X1, Y0, Y1 = 9, 27, 36, 223, 228
# 격자: game.js HW와 맞춰요
LAT1, LON0, DLAT, DLON, NY, NX = 22.3, -160.32, 0.0125, 0.01335, 278, 418
KM = DLAT * 111.2
# 대략적인 연 강수량(mm): 위도, 경도, 값
STN = [(19.72, -155.08, 3200), (19.43, -155.24, 2600), (20.04, -155.82, 250), (19.80, -156.02, 350), (19.64, -155.99, 650), (19.58, -155.91, 1500),
       (20.02, -155.66, 1000), (20.10, -155.72, 3000), (19.82, -155.47, 300), (19.47, -155.60, 400), (19.30, -155.42, 700), (18.93, -155.68, 450), (19.35, -155.80, 1300), (19.22, -155.83, 1100), (19.12, -155.66, 1100), (19.20, -155.55, 1500), (20.25, -155.86, 900), (19.85, -155.13, 4000),
       (20.75, -155.99, 2100), (20.81, -156.13, 8000), (20.71, -156.25, 1000), (20.89, -156.47, 450), (20.76, -156.45, 280), (20.87, -156.67, 370), (20.89, -156.59, 9000), (20.65, -156.40, 450),
       (20.83, -156.92, 850), (20.80, -156.98, 350), (20.55, -156.60, 400), (21.15, -157.22, 400), (21.12, -156.85, 3500), (21.09, -157.02, 400), (21.17, -156.98, 1000),
       (21.31, -157.86, 450), (21.27, -157.81, 550), (21.34, -157.80, 4000), (21.41, -157.80, 1400), (21.44, -158.18, 500), (21.31, -158.07, 450), (21.50, -158.03, 1100), (21.54, -157.93, 5000),
       (22.07, -159.50, 9800), (21.98, -159.36, 1100), (22.21, -159.48, 2000), (21.97, -159.72, 480), (21.89, -159.45, 900), (22.13, -159.66, 1700), (21.90, -160.15, 450)]
def main(src):
    n = 2 ** Z
    big = np.zeros(((Y1 - Y0 + 1) * 256, (X1 - X0 + 1) * 256), np.float32)
    for x in range(X0, X1 + 1):
        for y in range(Y0, Y1 + 1):
            t = np.asarray(Image.open(os.path.join(src, f'{Z}_{x}_{y}.png')).convert('RGB')).astype(np.float32)
            big[(y - Y0) * 256:(y - Y0 + 1) * 256, (x - X0) * 256:(x - X0 + 1) * 256] = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
    q = np.pad(big, 1, mode='edge')                          # 자료에 섞인 한 점짜리 튀는 값은 둘레 중앙값으로 바꿔요
    med = np.median(np.stack([q[a:a + big.shape[0], b:b + big.shape[1]] for a in range(3) for b in range(3)]), 0)
    big = np.where(np.abs(big - med) > 220, med, big)
    S = 6                                                    # 칸마다 6×6 점을 재요
    lat = LAT1 - (np.arange(NY * S) / S - 0.5 + 0.5 / S) * DLAT
    lon = LON0 + (np.arange(NX * S) / S - 0.5 + 0.5 / S) * DLON
    py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n - Y0
    px = (lon + 180) / 360 * n - X0
    fine = big[np.clip((py * 256).astype(int), 0, big.shape[0] - 1)][:, np.clip((px * 256).astype(int), 0, big.shape[1] - 1)]
    b = fine.reshape(NY, S, NX, S).transpose(0, 2, 1, 3).reshape(NY, NX, S * S)
    land = (b > 0.5).mean(2)
    pos = np.maximum(b, 0)
    e = 0.5 * pos.sum(2) / np.maximum(1, (b > 0.5).sum(2)) + 0.5 * pos.max(2)   # 봉우리가 뭉개지지 않게 평균과 최댓값을 섞어요
    p = np.pad(land, 1, mode='edge')
    land = 0.5 * land + 0.125 * (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:])   # 해안선을 조금 매끈하게
    near = np.zeros_like(land); q = np.pad(land, 3)
    for dy in range(7):
        for dx in range(7): near = np.maximum(near, q[dy:dy + NY, dx:dx + NX])
    land[near < 0.6] = 0                                     # 자료 잡음으로 생긴 점 같은 섬은 지워요
    # 무역풍: 동북동(방위 65°)에서 불어와요. 바람 위쪽의 높은 산은 비를 막고, 오르막은 비를 늘려요
    wx, wy = math.sin(math.radians(65)), math.cos(math.radians(65))
    yy, xx = np.mgrid[0:NY, 0:NX].astype(np.float32)
    def up(d): return e[np.clip(np.rint(yy - wy * d / KM), 0, NY - 1).astype(int), np.clip(np.rint(xx + wx * d / KM), 0, NX - 1).astype(int)]
    barrier = np.zeros_like(e)
    for d in np.arange(2, 60, 1.4): barrier = np.maximum(barrier, up(d) - 14 * d)
    shelter = np.clip((barrier - e * 0.8) / 700, 0, 1)
    lift = np.clip((e - up(9)) / 500, 0, 1.6) + np.clip(e / 900, 0, 1) * 0.6
    rain = (900 + 2300 * lift) * (1 - 0.8 * shelter)
    dry = np.clip((e - 1900) / 900, 0, 1)                    # 역전층(약 2,000m) 위는 구름이 닿지 않아 건조해요
    rain = rain * (1 - dry) + 380 * dry
    lr = np.log(np.maximum(rain, 200))
    num = np.zeros_like(e); den = np.full_like(e, 1 / 25.0 ** 2)
    for la, lo, mm in STN:
        i, j = (LAT1 - la) / DLAT, (lo - LON0) / DLON
        res = math.log(mm) - lr[int(round(i)), int(round(j))]
        w = np.exp(-(((yy - i) ** 2 + (xx - j) ** 2) * KM ** 2) / (2 * 9.0 ** 2)) / ((((yy - i) ** 2 + (xx - j) ** 2) * KM ** 2) + 4)
        num += w * res; den += w
    rain = np.clip(np.exp(lr + num / den), 200, 10000)
    for la, lo, mm in STN: print(la, lo, mm, int(rain[int(round((LAT1 - la) / DLAT)), int(round((lo - LON0) / DLON))]))
    out = np.zeros((NY, NX, 3), np.uint8)
    on = land > 0.02
    out[..., 0] = np.where(on, np.clip(np.rint(e / 17), 0, 255), 0)
    out[..., 1] = np.where(on, np.rint(np.log(rain / 200) / math.log(50) * 255), 0)
    out[..., 2] = np.where(on, np.rint(land * 255), 0)
    f = os.path.join(HERE, 'hawaii.png'); Image.fromarray(out, 'RGB').save(f, optimize=True)
    print('hawaii.png', os.path.getsize(f) // 1024, 'KB', '최고', int(e.max()), 'm')
if __name__ == '__main__':
    main(sys.argv[1])
