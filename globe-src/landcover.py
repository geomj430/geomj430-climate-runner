#!/usr/bin/env python3
"""landcover.png: 위성 사진(NASA Blue Marble)으로 땅의 실제 식생 색을 만들어요.

숲은 초록, 초원은 연두·누런색, 사막은 모래색, 빙하는 흰색처럼 실제 모습을 따라요.
만화 느낌이 나도록 색을 조금 밝고 선명하게 한 뒤 24가지 색으로 줄여요.
원본: three.js 저장소 examples/textures/planets/earth_day_4096.jpg (NASA Blue Marble 여름 영상, 공공 저작물)
사용법: python3 landcover.py <earth_day_4096.jpg 경로>
"""
import os, sys
import numpy as np
from PIL import Image, ImageEnhance
from scipy import ndimage
HERE = os.path.dirname(os.path.abspath(__file__))
W, H = 1440, 720
def main(src):
    img = Image.open(src).convert('RGB').resize((W, H), Image.BOX)
    raw = np.asarray(img).copy()
    # 만화풍: 어두운 숲도 밝은 초록으로 보이도록 밝기를 끌어올리고 채도를 높여요
    hsv = np.asarray(img.convert('HSV')).astype(np.float32) / 255.0
    hsv[..., 1] = np.clip(hsv[..., 1] * 1.25 + 0.05, 0, 1)
    hsv[..., 2] = np.clip(0.42 + 0.62 * np.power(hsv[..., 2], 0.8), 0, 1)
    a = np.asarray(Image.fromarray((hsv * 255).astype(np.uint8), 'HSV').convert('RGB'))
    world = np.array(Image.open(os.path.join(HERE, 'world.png')).convert('RGB'))
    land = world[..., 1] > 0
    # 바다 칸은 가장 가까운 땅 색으로 채워 해안선에 바다색이 번지지 않게 해요
    # 섬처럼 위성 사진에서 바다로 보이는 땅 칸도 가까운 큰 땅의 색을 써요
    bluish = (raw[..., 2].astype(int) > raw[..., 1].astype(int) + 8) & (raw[..., 2].astype(int) > raw[..., 0].astype(int) + 20)
    good = land & ~bluish
    _, (iy, ix) = ndimage.distance_transform_edt(~good, return_indices=True)
    a = a[iy, ix]
    # 색 수를 줄여 면이 또렷한 로우 폴리 느낌을 내요(팔레트는 땅 색으로만 만들어요)
    pal = Image.fromarray(a[land].reshape(1, -1, 3), 'RGB').quantize(colors=24, method=Image.MEDIANCUT, dither=Image.NONE)
    q = Image.fromarray(a, 'RGB').quantize(palette=pal, dither=Image.NONE)
    q.save(os.path.join(HERE, 'landcover.png'), optimize=True)
    print('landcover.png', os.path.getsize(os.path.join(HERE, 'landcover.png')) // 1024, 'KB')
if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'earth_day_4096.jpg')
