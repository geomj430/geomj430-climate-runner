#!/usr/bin/env python3
"""여름에 비가 몰리는데 지중해성 기후(Cs)로 잘못 나뉜 칸을 온대 겨울 건조 기후(Cw)로 바로잡는 스크립트.

원본 쾨펜 지도는 여름 반년(북반구 4~9월)과 겨울 반년의 '가장 마른 달'만 견줘요. 그래서 우기 직전인 4월이
가장 마른 인도 중북부와 멕시코 서부 산지가 '여름 건조'로 잘못 걸려요. 여기서는 반년 동안 내린 비의 양을 견줘서,
두 나라에서 여름비가 겨울비의 2배를 넘는 Cs 칸만 Cw 로 바꿔요(Csa→Cwa, Csb→Cwb, Csc→Cwc).
여러 번 실행해도 결과는 같아요. 강수 자료와 필요한 패키지는 rain.py 와 같아요.
"""
import json, os
import numpy as np
from PIL import Image
import rain

HERE = os.path.dirname(os.path.abspath(__file__))
RATIO = 2
COUNTRIES = ('India', 'Mexico')

def main(p=None):
    """p: 0.5° 격자의 월 강수량(mm) [12, 360, 720]. 없으면 rain.py 로 받아요."""
    if p is None: p = rain.monthly()
    meta = json.load(open(os.path.join(HERE, 'meta.json')))
    no = {c: i + 1 for i, c in enumerate(meta['classes'])}
    path = os.path.join(HERE, 'world.png')
    w = np.array(Image.open(path).convert('RGB'))
    north = p[3:9].sum(0)                       # 4~9월
    south = p.sum(0) - north                    # 10~3월
    is_n = (np.arange(360) < 180)[:, None]
    summer, winter = np.where(is_n, north, south), np.where(is_n, south, north)
    wet_summer = (summer > winter * RATIO).repeat(2, 0).repeat(2, 1)
    here = wet_summer & np.isin(w[..., 2], [meta['countries'].index(c) + 1 for c in COUNTRIES])
    k, total = w[..., 1].copy(), {}
    for s in 'abc':
        hit = here & (k == no['Cs' + s])
        w[..., 1][hit] = no['Cw' + s]
        for c in w[..., 2][hit]:
            name = meta['countries'][c - 1]
            total[name] = total.get(name, 0) + 1
    print('Cs → Cw 로 바꾼 칸(0.25°):', total)
    Image.fromarray(w, 'RGB').save(path, optimize=True)

if __name__ == '__main__':
    main()
