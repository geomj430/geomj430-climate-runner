#!/usr/bin/env python3
"""달마다 우기인지 건기인지 담은 wetdry.png(0.5° 격자)를 만드는 스크립트 (한 번만 실행하면 돼요).

자료: NASA POWER 의 2001~2020년 월평균 강수량(공개 자료, 로그인 없이 받아져요). 두 가지를 반씩 평균해요.
  IMERG            0.1°        위성 강수. 산지·해안이 자세해요
  MERRA-2 보정강수  0.5°x0.625°  지상 관측으로 보정한 값. 겨울 북동 계절풍 비(베트남 중부 해안 등)를 더 잘 잡아요
필요한 파이썬 패키지: numpy, pillow, scipy, numcodecs

우기인 달: 월 강수량이 (1년 평균 월 강수량의 70%, 100mm) 가운데 작은 쪽 이상이고, 적어도 20mm 는 되는 달
wetdry.png: R = 1~8월(1월이 가장 낮은 비트), G = 9~12월. 비트가 1이면 우기, 0이면 건기
"""
import os, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numcodecs, numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = 'https://nasa-power.s3.amazonaws.com/'
IMERG = BASE + 'imerg/temporal/power_imerg_climatology_temporal_utc.zarr/IMERG_PRECTOT'
MERRA = BASE + 'merra2/temporal/power_merra2_climatology_temporal_utc.zarr/PRECTOTCORR'
DAYS = np.array([31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], 'f4')[:, None, None]

def read(url, shape, chunk):
    """zarr 배열 [13(1~12월, 연평균), 위도(남→북), 경도(서→동)] 를 읽어 mm/일 로 돌려줘요."""
    ny, nx = -(-shape[0] // chunk[0]), -(-shape[1] // chunk[1])
    out = np.empty((13, ny * chunk[0], nx * chunk[1]), 'f4')
    dec = numcodecs.Blosc()
    def one(k):
        i, j = divmod(k, nx)
        raw = dec.decode(urllib.request.urlopen(f'{url}/0.{i}.{j}', timeout=90).read())
        out[:, i * chunk[0]:(i + 1) * chunk[0], j * chunk[1]:(j + 1) * chunk[1]] = \
            (np.frombuffer(raw, '<f4') / 100 + 1000).reshape(13, *chunk)
    with ThreadPoolExecutor(16) as ex: list(ex.map(one, range(ny * nx)))
    return out[:12, :shape[0], :shape[1]]

def monthly():
    """0.5° 격자(북→남, 서→동)의 월 강수량(mm)"""
    a = read(IMERG, (1800, 3600), (50, 100)).reshape(12, 360, 5, 720, 5).mean((2, 4))
    b = read(MERRA, (361, 576), (30, 30))
    b = np.concatenate([b, b[:, :, :1]], 2)
    yy, xx = np.meshgrid(np.arange(360) + 0.5, (np.arange(720) + 0.5) * 0.5 / 0.625, indexing='ij')
    b = np.stack([map_coordinates(m, [yy, xx], order=1, mode='nearest') for m in b])
    return ((a + b) / 2 * DAYS)[:, ::-1]

def wet_months(p):
    wet = p >= np.maximum(20, np.minimum(100, p.mean(0) * 0.7))
    # 앞뒤 달과 달리 한 달만 튀는 곳은 앞뒤에 맞춰요(가장 비가 많은 달·적은 달은 그대로)
    alone = wet & ~np.roll(wet, 1, 0) & ~np.roll(wet, -1, 0) & (p < p.max(0))
    wet = wet & ~alone
    gap = ~wet & np.roll(wet, 1, 0) & np.roll(wet, -1, 0) & (p > p.min(0))
    return wet | gap

if __name__ == '__main__':
    p = monthly(); wet = wet_months(p)
    bits = sum(wet[m].astype(np.uint16) << m for m in range(12))
    rgb = np.dstack([bits & 255, bits >> 8, np.zeros_like(bits)]).astype(np.uint8)
    Image.fromarray(rgb, 'RGB').save(os.path.join(HERE, 'wetdry.png'), optimize=True)
    if os.environ.get('RAIN_NPY'): np.save(os.environ['RAIN_NPY'], p)
    # 확인: 관측소 월 강수량(일본 기상청 1991~2020 평년값)으로 정한 우기와 같은지 견줘요
    ST = {
        '양곤': (16.87, 96.17, [2.1, 0.5, 6.7, 10.9, 296, 578.8, 645.5, 566.6, 369.5, 228.4, 72.5, 7.6]),
        '다낭': (16.0, 108.0, [99.8, 16.5, 34.4, 55, 53.3, 55.2, 99.8, 143.1, 410.4, 692.5, 471.2, 210.2]),
        '하노이': (21.03, 105.85, [19.8, 20.2, 35.8, 103.7, 165.3, 264.4, 253.9, 273.7, 228.3, 155.1, 60.7, 19.5]),
        '방콕': (13.73, 100.56, [24.2, 19.4, 53.6, 92.7, 215.4, 209.9, 182.9, 212, 343.6, 304, 46.5, 13.5]),
        '첸나이': (13.0, 80.18, [19.7, 5.4, 3.6, 22.4, 49.7, 75.7, 104.3, 141.5, 142.5, 291.5, 381.1, 189.8]),
        '마닐라': (14.58, 120.98, [16.5, 31, 25.1, 16.1, 122.5, 275.9, 377.7, 555.9, 412.2, 230.8, 146.2, 116.3]),
        '다윈': (-12.42, 130.89, [468, 412.1, 317.9, 106.4, 21.5, 0.4, 0, 0.7, 14.3, 70.4, 145.1, 270.4]),
        '케언스': (-16.87, 145.75, [393.6, 496.4, 372.4, 178.9, 74.6, 41.2, 35.3, 26.9, 30.5, 66.2, 90.3, 195.4]),
        '다카르': (14.73, -17.3, [0, 0.7, 0.1, 0, 0.3, 8.7, 55.3, 166.9, 140.4, 27.1, 0.8, 1]),
        '니아메': (13.48, 2.17, [0, 0, 0.5, 11.6, 24.9, 81.2, 141.7, 192.3, 85.8, 18.2, 0, 0]),
        '아비장': (5.25, -3.93, [28.8, 36.8, 82.6, 159.4, 266, 411.5, 159.9, 45, 73.6, 216.6, 188.7, 81.2]),
        '나이로비': (-1.3, 36.75, [91.4, 49.2, 88.6, 122.6, 96.8, 28.8, 21.7, 16.6, 18.3, 51.2, 126.8, 100.6]),
        '다르에스살람': (-6.87, 39.2, [53.4, 66, 167.6, 259.5, 162.8, 22, 16.5, 15.3, 21.8, 79, 121.7, 135.2]),
        '안타나나리보': (-18.8, 47.48, [379.4, 286.3, 227.5, 43.9, 11.6, 3.8, 5.9, 4.9, 9.8, 44.7, 143.4, 283.2]),
        '마이애미': (25.8, -80.3, [46.6, 54.5, 63.1, 84.9, 157, 266.9, 188, 241.8, 259.3, 192.6, 89.9, 62]),
        '아카풀코': (16.83, -99.93, [7.8, 5.5, 2.8, 0.1, 42.5, 233, 223.3, 274, 321.6, 169.7, 32.1, 4.9]),
        '포르탈레자': (-3.77, -38.6, [183.5, 188.5, 338.5, 373.2, 204.4, 126.7, 63, 19.6, 13.9, 9.3, 12.1, 30.5]),
        '브라질리아': (-15.79, -47.93, [206.8, 181.1, 223.4, 142.8, 31, 3.7, 1.6, 15.6, 38.1, 151.5, 239.8, 243.7]),
        '퍼스': (-31.93, 115.98, [15.2, 16.6, 17.6, 30, 79.8, 124.7, 137.1, 120.6, 77.7, 33.3, 28.9, 9.3]),
        '라파스': (-16.51, -68.2, [124.9, 119.6, 82, 30.3, 14, 9.9, 7.5, 11, 29.6, 48.2, 44.5, 108.3]),
    }
    ok = 0
    for n, (la, lo, st) in ST.items():
        g = wet[:, int((90 - la) * 2), int((lo + 180) * 2)]; s = wet_months(np.array(st)); ok += int((g == s).sum())
        print(''.join('우' if v else '건' for v in g), '관측소', ''.join('우' if v else '건' for v in s), n, '' if (g == s).all() else '다른 달: %s' % [int(m) + 1 for m in np.where(g != s)[0]])
    print(f'관측소 {len(ST)}곳 {len(ST) * 12}달 중 {ok}달 일치')
