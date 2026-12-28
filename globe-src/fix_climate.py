#!/usr/bin/env python3
"""원본 쾨펜 지도가 실제 관측과 어긋나는 곳을 바로잡는 스크립트. 여러 번 실행해도 결과는 같아요.

1. 인도 중북부·멕시코 서부: 지중해성(Cs) → 온대 겨울 건조(Cw)
   원본은 여름 반년과 겨울 반년의 '가장 마른 달'만 견줘서, 우기 직전인 4월이 가장 마른 곳이 '여름 건조'로 잘못 걸려요.
   반년 동안 내린 비의 양을 견줘 여름비가 겨울비의 2배를 넘는 칸만 바꿔요(Csa→Cwa, Csb→Cwb, Csc→Cwc).
2. 러시아 북극해 연안: 냉대(D) → 툰드라(ET)
   가장 따뜻한 달이 10℃가 안 되는 칸을 바꿔요(틱시 관측소 8.6℃).
3. 강릉 쪽 동해안: 냉대 습윤(Dfb) → 온난 습윤(Cfa)
   동쪽이 바로 바다인 칸만 바꾸고 산지는 그대로 둬요(강릉 관측소 1월 1.0℃).
4. 베이징 둘레: 스텝(BS) → 냉대 겨울 건조(Dwa)
   스텝과의 경계에 있는 곳이라 관측으로는 어느 쪽도 될 수 있어요. 수업에 맞춰 냉대 겨울 건조로 정했어요.
5. 서울: 냉대 겨울 건조(Dwa) → 온대 겨울 건조(Cwa)
   원본 칸이 동경 127°에서 갈려 서울 동쪽 절반만 냉대였어요. 서울 전체를 온대로 맞춰요(서울 관측소 1월 -1.9℃).

자료: NASA POWER 2001~2020년 월평균 강수량(rain.py)과 기온. 필요한 패키지는 rain.py 와 같아요.
"""
import json, os
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates
import rain

HERE = os.path.dirname(os.path.abspath(__file__))
T2M = rain.BASE + 'merra2/temporal/power_merra2_climatology_temporal_utc.zarr/T2M'

def temperature():
    """0.5° 격자(북→남, 서→동)의 월평균 기온(℃)"""
    t = rain.read(T2M, (361, 576), (30, 30))
    t = np.concatenate([t, t[:, :, :1]], 2)
    yy, xx = np.meshgrid(np.arange(360) + 0.5, (np.arange(720) + 0.5) * 0.5 / 0.625, indexing='ij')
    return np.stack([map_coordinates(m, [yy, xx], order=1, mode='nearest') for m in t])[:, ::-1]

def main(p=None, t=None):
    """p, t: 0.5° 격자의 월 강수량(mm)·월평균 기온(℃) [12, 360, 720]. 없으면 내려받아요."""
    if p is None: p = rain.monthly()
    if t is None: t = temperature()
    meta = json.load(open(os.path.join(HERE, 'meta.json')))
    no = {c: i + 1 for i, c in enumerate(meta['classes'])}
    path = os.path.join(HERE, 'world.png')
    w = np.array(Image.open(path).convert('RGB'))
    k0 = w[..., 1].copy()                       # 바꾸기 전 기후
    fine = lambda a: a.repeat(2, 0).repeat(2, 1)   # 0.5° → 0.25°
    country = lambda *n: np.isin(w[..., 2], [meta['countries'].index(c) + 1 for c in n])
    group = lambda *g: np.isin(k0, [v for c, v in no.items() if c.startswith(g)])
    lat = (90 - (np.arange(720) + 0.5) / 4)[:, None]
    lon = ((np.arange(1440) + 0.5) / 4 - 180)[None]
    def put(name, where, code):
        w[..., 1][where] = no[code]
        print(f'{name} → {code}: {where.sum()}칸(0.25°)')

    summer = p[3:9].sum(0)                      # 4~9월(두 나라 모두 북반구)
    wet_summer = fine(summer > (p.sum(0) - summer) * 2)
    for s in 'abc':
        put('인도·멕시코 Cs' + s, country('India', 'Mexico') & wet_summer & (k0 == no['Cs' + s]), 'Cw' + s)
    put('러시아 북극해 연안', country('Russia') & (lat > 66) & group('D') & fine(t.max(0) < 10), 'ET')
    sea_east = np.roll(k0, -1, 1) == 0
    put('강릉 쪽 동해안', country('South Korea') & group('Df') & sea_east, 'Cfa')
    beijing = (lat > 39.5) & (lat < 41) & (lon > 115) & (lon < 117.5)
    put('베이징 둘레', beijing & group('BS', 'Cw'), 'Dwa')
    seoul = (lat > 37.25) & (lat < 37.75) & (lon > 126.75) & (lon < 127.25)
    put('서울', seoul & group('Dw'), 'Cwa')
    Image.fromarray(w, 'RGB').save(path, optimize=True)

if __name__ == '__main__':
    main()
