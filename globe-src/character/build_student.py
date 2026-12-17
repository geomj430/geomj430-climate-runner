# 지구본 탐험대 주인공(교복 학생) – Blender 스크립트로 만드는 캐릭터
# 실행: Blender 5.0 의 파이썬(bpy)으로  python build_student.py -- <출력 폴더>
#       (출력 폴더를 빼면 이 폴더에 student.blend, student.glb 를 만들어요. 그 뒤 globe-src/build.py 를 다시 실행해요)
# 좌표는 three.js 기준(Y 위, +Z 앞)으로 짜고, 마지막에 Blender 기준(Z 위, -Y 앞)으로 돌려요.
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)
pi, sin, cos, exp, sqrt = math.pi, math.sin, math.cos, math.exp, math.sqrt

# ------------------------------------------------------------------ 색
SKIN, BLUSH = '#f5d0b5', '#f49b8c'
HAIR, HAIRD, HAIR_HI, BAND = '#5a3928', '#452a1d', '#734c38', '#e04868'
SWEATER, SWEATER_D, RIB, STAR = '#ee6c92', '#d9436c', '#c93a61', '#f7dc5c'
PANTS, BOOTS, BOOTS_D, SOLE, STRAP = '#3485c1', '#d97536', '#c9652b', '#cfa97e', '#f3cc58'

# ------------------------------------------------------------------ 기본 도형(정점 목록, 면 목록)
def rings(rows, close=True):
    """rows: 점 목록의 목록. 길이 1인 행은 극점(꼭짓점 하나)."""
    V, F, idx = [], [], []
    for row in rows:
        idx.append(list(range(len(V), len(V) + len(row)))); V.extend(row)
    for A, B in zip(idx, idx[1:]):
        if len(A) == 1 and len(B) == 1: continue
        if len(A) == 1:
            n = len(B); F += [(A[0], B[i], B[(i + 1) % n]) for i in range(n if close else n - 1)]
        elif len(B) == 1:
            n = len(A); F += [(A[i], B[0], A[(i + 1) % n]) for i in range(n if close else n - 1)]
        else:
            n = len(A); F += [(A[i], B[i], B[(i + 1) % n], A[(i + 1) % n]) for i in range(n if close else n - 1)]
    return V, F

def lathe(prof, seg=28):
    rows = []
    for r, y in prof:
        rows.append([(0, y, 0)] if r < 1e-7 else [(sin(2 * pi * i / seg) * r, y, cos(2 * pi * i / seg) * r) for i in range(seg)])
    return rings(rows)

def SPH(r, seg=22, rr=12):
    return lathe([(r * sin(pi * k / rr), r * cos(pi * k / rr)) for k in range(rr + 1)], seg)

def CAP(r, l, seg=18, rr=6):
    p = [(r * sin(pi / 2 * k / rr), l / 2 + r * cos(pi / 2 * k / rr)) for k in range(rr + 1)]
    p += [(r * cos(pi / 2 * k / rr), -l / 2 - r * sin(pi / 2 * k / rr)) for k in range(rr + 1)]
    return lathe(p, seg)

def CYL(rt, rb, h, seg=20, bev=0.25):
    b = min(rt, rb, h / 2) * bev
    return lathe([(0, h / 2), (rt - b, h / 2), (rt - b * 0.3, h / 2 - b * 0.3), (rt, h / 2 - b),
                  (rb, -h / 2 + b), (rb - b * 0.3, -h / 2 + b * 0.3), (rb - b, -h / 2), (0, -h / 2)], seg)

def TOR(R, r, seg=32, tube=10, arc=2 * pi):
    closed = arc >= 2 * pi - 1e-6
    n = seg if closed else seg + 1
    rows = []
    for i in range(n):
        a = arc * i / seg
        rows.append([((R + r * cos(2 * pi * j / tube)) * cos(a), (R + r * cos(2 * pi * j / tube)) * sin(a), r * sin(2 * pi * j / tube)) for j in range(tube)])
    V, F = rings(rows)
    if closed:
        o = len(V) - tube; F += [(o + j, j, (j + 1) % tube, o + (j + 1) % tube) for j in range(tube)]
    else:  # 양 끝 막기
        for row, flip in ((0, False), (n - 1, True)):
            c = len(V); V.append(tuple(sum(V[row * tube + j][k] for j in range(tube)) / tube for k in range(3)))
            F += [((c, row * tube + (j + 1) % tube, row * tube + j) if not flip else (c, row * tube + j, row * tube + (j + 1) % tube)) for j in range(tube)]
    return V, F

def RBOX(w, h, d, e=0.25, seg=28, rr=16):
    """둥근 상자(초타원체). e가 작을수록 모서리가 날카로워요."""
    sp = lambda c, p: math.copysign(abs(c) ** p, c)
    rows = []
    for k in range(rr + 1):
        v = pi * k / rr
        if k in (0, rr): rows.append([(0, sp(cos(v), e) * h / 2, 0)]); continue
        rows.append([(sp(sin(v), e) * sp(sin(2 * pi * i / seg), e) * w / 2, sp(cos(v), e) * h / 2,
                      sp(sin(v), e) * sp(cos(2 * pi * i / seg), e) * d / 2) for i in range(seg)])
    return rings(rows)

def PRISM(pts2, depth):
    """XY 평면의 다각형을 +Z 쪽으로 두께를 주어 세워요."""
    n = len(pts2)
    V = [(x, y, 0) for x, y in pts2] + [(x, y, depth) for x, y in pts2]
    F = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return V, F

def catmull(P, t):
    n = len(P) - 1; k = min(n - 1, int(t * n)); u = t * n - k
    p0, p1, p2, p3 = P[max(0, k - 1)], P[k], P[k + 1], P[min(n, k + 2)]
    return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3)

def TUBE(pts, sq=1.0, N=18, M=10):
    """점마다 굵기가 다른 매끈한 튜브(양 끝 막힘). pts: (x,y,z,r)"""
    P = [Vector(p[:3]) for p in pts]
    def rad(t):
        k = t * (len(pts) - 1); k0 = min(len(pts) - 2, int(k)); u = k - k0; e = u * u * (3 - 2 * u)
        return pts[k0][3] + (pts[k0 + 1][3] - pts[k0][3]) * e
    C = [catmull(P, i / N) for i in range(N + 1)]
    T = [(C[min(N, i + 1)] - C[max(0, i - 1)]).normalized() for i in range(N + 1)]
    ref = Vector((0, 0, 1)) if abs(T[0].z) < 0.9 else Vector((1, 0, 0))
    nrm = (ref - T[0] * ref.dot(T[0])).normalized()
    rows = [[tuple(C[0])]]
    for i in range(N + 1):
        if i: nrm = (nrm - T[i] * nrm.dot(T[i])).normalized()
        bi = T[i].cross(nrm); r = rad(i / N)
        rows.append([tuple(C[i] + (nrm * cos(2 * pi * j / M) * sq + bi * sin(2 * pi * j / M)) * r) for j in range(M)])
    rows.append([tuple(C[N])])
    return rings(rows)

def GRID(rows, close_u=False):
    return rings(rows, close=close_u) if close_u else _grid_open(rows)

def _grid_open(rows):
    V, F, w = [], [], len(rows[0])
    for row in rows: V.extend(row)
    for j in range(len(rows) - 1):
        for i in range(w - 1):
            a = j * w + i; F.append((a, a + w, a + w + 1, a + 1))
    return V, F

# ================================================================== 교복 학생 캐릭터 (참고 그림 기반, 게임의 2.5등신 점토 인형 비율)
SKIN, BLUSH = '#fbdcc6', '#f6a89a'
HAIR, HAIRD, HAIR_HI = '#a46c44', '#8a5735', '#b47c52'
NAVY, NAVY_D, NAVY_L = '#2e3c64', '#1f2a49', '#3a4a78'
SHIRT, RED, RED_D, GOLD = '#f6f5f0', '#cc2f3f', '#a8212f', '#d9ad4b'
SOCK, LOAF, LOAF_D, SOLE = '#262d48', '#6b3d22', '#55301a', '#3a2417'
BAG, BAG_L, BAG_D, TAG = '#5e3e2a', '#74513a', '#4a2f1f', '#c9a571'
PLAID = 'PLAID'

def M3(pos=(0, 0, 0), rot=(0, 0, 0), scl=(1, 1, 1)):
    R = Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[2], 4, 'Z')
    return Matrix.Translation(pos) @ R @ Matrix.Diagonal((scl[0], scl[1], scl[2], 1))

class Builder:
    def __init__(self):
        self.bm = bmesh.new(); self.dl = self.bm.verts.layers.deform.verify(); self.uv = self.bm.loops.layers.uv.verify()
        self.mats, self.groups = [], []
    def add(self, geo, color, bone, M=None, parent=None, uv=None, wf=None):
        V, F = geo
        if color not in self.mats: self.mats.append(color)
        if bone not in self.groups: self.groups.append(bone)
        mi, gi = self.mats.index(color), self.groups.index(bone)
        Mx = (parent or Matrix.Identity(4)) @ (M or Matrix.Identity(4))
        bv = [self.bm.verts.new(Mx @ Vector(v)) for v in V]
        for v in bv:
            if wf:
                for bn, w in wf(v.co).items():
                    if bn not in self.groups: self.groups.append(bn)
                    if w > 1e-4: v[self.dl][self.groups.index(bn)] = w
            else: v[self.dl][gi] = 1.0
        for f in F:
            try: fc = self.bm.faces.new([bv[i] for i in f])
            except ValueError: continue
            fc.material_index = mi; fc.smooth = True
            if uv:
                for lp, i in zip(fc.loops, f): lp[self.uv].uv = uv[i]

B = Builder()
def cp(geo, color, bone, x=0, y=0, z=0, r=(0, 0, 0), s=(1, 1, 1), parent=None, uv=None, wf=None):
    B.add(geo, color, bone, M3((x, y, z), r, s), parent, uv, wf)

def split(geo, pick):
    """면마다 pick(중심점)이 돌려주는 키로 나눠요 → {키: geo}"""
    V, F = geo; out = {}
    for f in F:
        c = [sum(V[i][k] for i in f) / len(f) for k in range(3)]
        out.setdefault(pick(c), []).append(f)
    res = {}
    for k, fs in out.items():
        used = sorted({i for f in fs for i in f}); m = {o: n for n, o in enumerate(used)}
        res[k] = ([V[i] for i in used], [tuple(m[i] for i in f) for f in fs])
    return res

HIP_Y, KNEE_Y, ANK_Y = 0.42, 0.23, 0.05
def sstep(a, b, x): t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
SH = (0.19, 0.74); EL = (0.20, 0.605); WR = (0.207, 0.455)
HEAD_C = Vector((0, 1.07, 0))

# ------------------------------------------------------------------ 다리: 맨 무릎 + 남색 니삭스 + 갈색 로퍼
for s, L in ((1, 'L'), (-1, 'R')):
    x = 0.07 * s
    cp(CAP(0.052, 0.12), SKIN, f'thigh.{L}', x, HIP_Y - 0.1, 0)
    cp(SPH(0.05), SKIN, f'shin.{L}', x, KNEE_Y, 0)
    cp(CAP(0.046, 0.12), SOCK, f'shin.{L}', x, KNEE_Y - 0.1, 0)
    cp(CYL(0.051, 0.05, 0.03, 20), SOCK, f'shin.{L}', x, KNEE_Y - 0.035, 0)  # 니삭스 윗단
    fy, fz = ANK_Y, 0.02
    cp(SPH(0.05), SOCK, f'foot.{L}', x, fy + 0.005, fz - 0.015)
    # 로퍼: 하나의 발바닥 윤곽(앞은 둥글고 넓게, 뒤꿈치는 좁게)으로 밑창·굽·갑피를 모두 만들어 서로 꼭 맞아요
    ZC, HLEN, NO = fz + 0.035, 0.125, 40
    def foot_outline(grow=0.0):
        pts = []
        for i in range(NO):
            a = 2 * pi * i / NO; c = cos(a)
            hw = 0.05 + 0.007 * c + 0.004 * c * c                      # 앞쪽(볼)이 넓고 뒤꿈치가 좁아요
            zz = HLEN * (abs(c) ** 0.85 * (1 if c >= 0 else -1))      # 앞코와 뒤꿈치를 조금 뭉툭하게
            pts.append((sin(a) * hw * (1 + grow), zz * (1 + grow * 0.6)))
        return pts
    def slab(outline, y0, y1, bev=0.006):
        """윤곽(발 중심 기준)을 두께 있는 판으로: 모서리는 둥글게"""
        cz = sum(q[1] for q in outline) / len(outline)
        rows = [[(x, y0, ZC + cz)]]
        for sc_, yy in ((0.93, y0), (1.0, y0 + bev), (1.0, y1 - bev), (0.93, y1)):
            rows.append([(x + px * sc_, yy, ZC + cz + (pz - cz) * sc_) for px, pz in outline])
        rows.append([(x, y1, ZC + cz)])
        return rings(rows)
    SOL_O = foot_outline(0.05)
    SOLE_B, SOLE_T = fy - 0.043, fy - 0.025   # 굽 바닥이 땅(높이 0)에 닿아요
    cp(slab(SOL_O, SOLE_B, SOLE_T), SOLE, f'foot.{L}')                               # 밑창
    # 굽: 같은 윤곽의 뒤꿈치 부분만 잘라 밑창 아래에 붙여요
    heel = [q for q in SOL_O if q[1] <= -0.05]
    cp(slab(heel, fy - 0.05, SOLE_B + 0.003, 0.003), '#2e1c12', f'foot.{L}')
    # 갑피: 윤곽 위로 부풀어 오른 둥근 지붕. 높이는 앞코 쪽이 낮고 뒤꿈치 쪽이 높아요
    IN = foot_outline(0.0)
    def upper_h(pz): return 0.046 + 0.022 * sstep(0.1, -0.1, pz)
    def upper_pt(i, r):
        px, pz = IN[i]; h = upper_h(pz) * (1 - r ** 4) ** 0.4
        return (x + px * r, SOLE_T - 0.002 + h, ZC + pz * r)
    urows = [[upper_pt(0, 0.0)]] + [[upper_pt(i, r) for i in range(NO)] for r in (0.25, 0.45, 0.62, 0.76, 0.87, 0.94, 0.98, 1.0)]
    cp(rings(urows[::-1]), LOAF, f'foot.{L}')
    # 앞코의 U자 박음선(모카신 솔기)
    seam = [upper_pt(i, 0.62) for i in list(range(NO - 7, NO)) + list(range(0, 8))]
    cp(TUBE([(px, py + 0.0008, pz, 0.0026) for px, py, pz in seam], 1, 30, 6), LOAF_D, f'foot.{L}')
    # 발등 띠(페니 스트랩): 갑피 표면을 가로질러요
    def surf_y(xx, zz):
        best = None
        for i in range(NO):
            px, pz = IN[i]
            if abs(px) < 1e-6: continue
            for r in [k / 40 for k in range(41)]:
                q = upper_pt(i, r)
                dd = (q[0] - xx) ** 2 + (q[2] - zz) ** 2
                if best is None or dd < best[0]: best = (dd, q[1])
        return best[1]
    SZ = ZC + 0.0
    strap = [(x + u * 0.044, surf_y(x + u * 0.044, SZ) + 0.003, SZ, 0.012) for u in (-1, -0.6, -0.2, 0.2, 0.6, 1)]
    cp(TUBE(strap, 0.3, 24, 8), LOAF_D, f'foot.{L}')
    cp(RBOX(0.036, 0.008, 0.016, 0.4), '#2c1a10', f'foot.{L}', x, surf_y(x, SZ) + 0.012, SZ)

# ------------------------------------------------------------------ 팔: 남색 재킷 소매 + 흰 셔츠 소맷부리 + 소매 금단추
for s, L in ((1, 'L'), (-1, 'R')):
    sx, sy = SH[0] * s, SH[1]; ex, ey = EL[0] * s, EL[1]; wx, wy = WR[0] * s, WR[1]
    cp(SPH(0.07), NAVY, f'upper_arm.{L}', sx, sy, 0)
    cp(CAP(0.06, 0.09), NAVY, f'upper_arm.{L}', sx + 0.006 * s, sy - 0.07, 0)
    cp(SPH(0.058), NAVY, f'forearm.{L}', ex, ey, 0)
    cp(CYL(0.058, 0.064, 0.13, 22), NAVY, f'forearm.{L}', ex + 0.003 * s, ey - 0.06, 0)
    cp(CYL(0.066, 0.066, 0.018, 22), NAVY_D, f'forearm.{L}', ex + 0.004 * s, ey - 0.12, 0)  # 소매단 박음선
    cp(CYL(0.05, 0.048, 0.03, 20), SHIRT, f'forearm.{L}', ex + 0.005 * s, ey - 0.135, 0)    # 셔츠 소맷부리
    for k in range(2):
        cp(SPH(0.009, 10, 6), GOLD, f'forearm.{L}', ex + 0.005 * s + 0.05 * s, ey - 0.1 + k * 0.022, -0.035, s=(0.6, 1, 1))
    cp(SPH(0.045), SKIN, f'hand.{L}', wx, wy - 0.02, 0.005, s=(0.82, 1.12, 0.92))
    cp(CAP(0.015, 0.022, 12, 4), SKIN, f'hand.{L}', wx - 0.028 * s, wy - 0.005, 0.033, r=(0.3, 0, 0.5 * s))

# ------------------------------------------------------------------ 몸통: 남색 블레이저(앞이 V로 열려 흰 셔츠가 보이고, 깃은 진한 남색)
TP = [(0, 0.392), (0.19, 0.392), (0.2, 0.402), (0.198, 0.44), (0.186, 0.52), (0.178, 0.6), (0.174, 0.68), (0.162, 0.75), (0.13, 0.815), (0.098, 0.85), (0.088, 0.87), (0, 0.875)]
def tr(y):  # 높이 y에서 몸통 반지름
    for (r0, y0), (r1, y1) in zip(TP[1:], TP[2:]):
        if y0 <= y <= y1: return r0 + (r1 - r0) * (y - y0) / (y1 - y0)
    return 0.1
dense = [TP[0], TP[1]] + [(tr(y), y) for y in [0.402 + i * (0.87 - 0.402) / 40 for i in range(41)]] + [TP[-1]]
torso = lathe(dense, 64)
torso = ([(v[0] * 1.05, v[1], v[2] * 0.95) for v in torso[0]], torso[1])
VY0, VY1 = 0.545, 0.86
def vw(y): return 0.0 if y < VY0 else 0.5 * ((y - VY0) / (VY1 - VY0)) ** 0.8  # V 트임 반각(라디안)
cp(torso, NAVY, 'spine')
def tsurf(ph, y, off=0.0): r = tr(y); return (sin(ph) * (r * 1.05 + off), y, cos(ph) * (r * 0.95 + off))
def band(f0, f1, y0, y1, off, nu=16, nv=24):
    """몸통 표면을 따라 붙는 얇은 판: 높이마다 각도 f0(y)~f1(y) 사이"""
    rows = []
    for j in range(nv + 1):
        y = y0 + (y1 - y0) * j / nv
        rows.append([tsurf(f0(y) + (f1(y) - f0(y)) * i / nu, y, off) for i in range(nu + 1)])
    return _grid_open(rows)
cp(band(lambda y: -vw(y), lambda y: vw(y), VY0 + 0.002, 0.858, 0.004), SHIRT, 'spine')
for s in (1, -1):
    lo = (lambda y: vw(y)) if s == 1 else (lambda y: -vw(y) - 0.2)
    hi = (lambda y: vw(y) + 0.2) if s == 1 else (lambda y: -vw(y))
    cp(band(lo, hi, VY0 + 0.02, 0.84, 0.006, 8, 20), NAVY_D, 'spine')
# 라펠 가장자리 선과 깃 끝의 노치
for s in (1, -1):
    pts = [(*tsurf(s * (vw(y) + 0.2), y, 0.008), 0.006) for y in [VY0 + 0.03 + i * (0.8 - VY0) / 6 for i in range(7)]]
    cp(TUBE(pts, 1, 16, 6), NAVY_L, 'spine')
    pts = [(*tsurf(s * vw(y), y, 0.007), 0.005) for y in [VY0 + 0.005 + i * (0.84 - VY0) / 6 for i in range(7)]]
    cp(TUBE(pts, 1, 16, 6), NAVY_D, 'spine')
# 셔츠 단추, 블레이저 금단추 2개, 양옆 주머니 덮개, 왼쪽 가슴 주머니
for y in (0.62, 0.7): cp(SPH(0.008, 10, 6), '#d8d6cc', 'spine', *tsurf(0, y, 0.0), s=(1, 1, 0.5))
for y in (0.5, 0.43): cp(CYL(0.015, 0.015, 0.012, 16), GOLD, 'spine', *tsurf(0, y, 0.004), r=(pi / 2, 0, 0))
for s in (1, -1):
    ph = s * 0.62; px, py, pz = tsurf(ph, 0.47, 0.004)
    cp(RBOX(0.11, 0.03, 0.018, 0.35), NAVY_D, 'spine', px, py, pz, r=(0, ph, 0))
    cp(TUBE([(*tsurf(s * 0.33, 0.85, 0.002), 0.004), (*tsurf(s * 0.5, 0.74, 0.004), 0.004), (*tsurf(s * 0.78, 0.6, 0.004), 0.004)], 1, 12, 6), NAVY_D, 'spine')  # 앞판 다트선
ph = 0.58; px, py, pz = tsurf(ph, 0.66, 0.003)
cp(RBOX(0.07, 0.014, 0.012, 0.4), NAVY_D, 'spine', px, py, pz, r=(0, ph, 0))
# 뒤판 가운데 솔기
cp(TUBE([(*tsurf(pi, y, 0.002), 0.004) for y in (0.42, 0.55, 0.7, 0.8)], 1, 12, 6), NAVY_D, 'spine')

# 흰 셔츠 깃 + 빨간 리본
cp(CYL(0.09, 0.098, 0.05, 28), SHIRT, 'spine', 0, 0.865, 0)
for s in (1, -1):
    cp(PRISM([(0, 0), (0.07 * s, -0.01), (0.012 * s, -0.07)][::s], 0.01), SHIRT, 'spine', 0.004 * s, 0.875, 0.085, r=(-0.35, 0, 0))
cp(SPH(0.026, 14, 10), RED_D, 'spine', 0, 0.81, 0.132, s=(1.1, 1, 0.8))
for s in (1, -1):
    cp(SPH(0.054, 18, 10), RED, 'spine', 0.054 * s, 0.81, 0.122, r=(0, 0, 0.25 * s), s=(1.15, 0.7, 0.45))
    cp(TUBE([(0.008 * s, 0.8, 0.13, 0.014), (0.022 * s, 0.76, 0.135, 0.013), (0.03 * s, 0.735, 0.132, 0.011)], 0.45, 12, 8), RED, 'spine')
cp(CYL(0.055, 0.065, 0.06, 20), SKIN, 'spine', 0, 0.86, 0)  # 목

# ------------------------------------------------------------------ 남색 체크 주름치마(텍스처) – 엉덩이 뼈
NPL, NR = 26, 10
rows, uvs = [], []
for j in range(NR + 1):
    t = j / NR; y = 0.48 - 0.16 * t; rb = 0.168 + 0.05 * t ** 0.9
    row = []
    for i in range(NPL * 4 + 1):
        a = i / (NPL * 4) * 2 * pi; k = i % 4
        pl = (0, 1, 0, -1)[k] * (0.006 + 0.016 * t)          # 주름: 바깥·안쪽으로 접혀요
        r = rb + pl
        row.append((sin(a) * r * 1.04, y, cos(a) * r * 0.97)); uvs.append((i / (NPL * 4) * 6, 1 - t * 0.9))
    rows.append(row)
skirt = _grid_open(rows)
cp(skirt, PLAID, 'hips', uv=uvs)
cp(CYL(0.172, 0.172, 0.03, 40), NAVY_D, 'hips', 0, 0.475, 0)  # 허리 밴드

# ------------------------------------------------------------------ 갈색 백팩 – 몸통 뼈
BZ = -0.255
cp(RBOX(0.27, 0.31, 0.13, 0.32), BAG, 'spine', 0, 0.6, BZ, r=(0.06, 0, 0))
cp(RBOX(0.25, 0.08, 0.11, 0.4), BAG_D, 'spine', 0, 0.745, BZ + 0.012, r=(0.06, 0, 0))   # 윗덮개
cp(RBOX(0.2, 0.13, 0.05, 0.35), BAG_L, 'spine', 0, 0.53, BZ - 0.075, r=(0.06, 0, 0))     # 앞주머니
cp(CYL(0.004, 0.004, 0.17, 8), GOLD, 'spine', 0, 0.588, BZ - 0.1, r=(0.06, 0, pi / 2))   # 지퍼
cp(RBOX(0.012, 0.03, 0.008, 0.4), GOLD, 'spine', 0.07, 0.578, BZ - 0.104, r=(0.06, 0, 0))
cp(RBOX(0.06, 0.022, 0.008, 0.4), TAG, 'spine', 0.04, 0.5, BZ - 0.103, r=(0.06, 0, 0))   # 가죽 패치
cp(TOR(0.035, 0.01, 16, 6, pi), BAG_D, 'spine', 0, 0.765, BZ + 0.01, r=(0, 0, 0))       # 손잡이
for s in (1, -1):
    cp(RBOX(0.03, 0.2, 0.012, 0.4), BAG_D, 'spine', 0.1 * s, 0.59, BZ - 0.072, r=(0.06, 0, 0))  # 세로 띠
    # 어깨끈: 가방 위 → 어깨 위 → 가슴 옆 → 겨드랑이 아래로 가방 밑까지
    pts = [(0.08 * s, 0.73, -0.2, 0.017), (0.11 * s, 0.82, -0.1, 0.018), (0.12 * s, 0.86, 0.0, 0.018),
           (*tsurf(s * 0.62, 0.8, 0.012), 0.018), (*tsurf(s * 0.78, 0.66, 0.012), 0.017), (*tsurf(s * 1.05, 0.55, 0.012), 0.016),
           (*tsurf(s * 1.6, 0.48, 0.012), 0.015), (0.12 * s, 0.47, -0.19, 0.015)]
    cp(TUBE(pts, 0.4, 40, 8), BAG_D, 'spine')

# ------------------------------------------------------------------ 머리: 얼굴·파란 눈
HM = Matrix.Translation(HEAD_C)
def hp(geo, color, x=0, y=0, z=0, r=(0, 0, 0), s=(1, 1, 1), bone='head', skin=None):
    """skin=(높이, 두께비): 이목구비를 머리 곡면에 붙여요. 정점마다 바로 뒤 머리 겉면을 찾아 그 위 '높이'에 놓고,
    원래 앞뒤 두께는 '두께비'만큼 눌러 얇게 해요. 그래서 옆에서 봐도 얼굴에서 떠 보이지 않고 곡면을 따라 휘어요."""
    if skin:
        lift, k = skin; V, F = geo; Mx = M3((x, y, z), r, s); out = []
        for v in V:
            q = Mx @ Vector(v); z0 = HE[2] * sqrt(max(0.0, 1 - (q.x / HE[0]) ** 2 - (q.y / HE[1]) ** 2))
            n = Vector((q.x / HE[0] ** 2, q.y / HE[1] ** 2, z0 / HE[2] ** 2)).normalized()
            out.append(tuple(Vector((q.x, q.y, z0)) + n * (lift + k * (q.z - z))))
        geo, x, y, z, r, s = (out, F), 0, 0, 0, (0, 0, 0), (1, 1, 1)
    cp(geo, color, bone, x, y, z, r, s, parent=HM)
HE = (0.28 * 1.02, 0.28 * 0.98, 0.28 * 0.96)   # 얼굴 피부 타원체 반지름
hp(SPH(0.28, 40, 24), SKIN, s=(HE[0] / 0.28, HE[1] / 0.28, HE[2] / 0.28))
# 이목구비: 예전엔 공 모양을 얼굴 앞에 겹쳐 놓아 옆에서 보면 붕 떠 보였어요. 이제 모두 피부에 붙인 얇은 막이에요(높이는 겹치는 순서).
EK = 0.12
for s in (1, -1):
    hp(SPH(0.072), '#ffffff', 0.098 * s, -0.03, 0.236, s=(0.8, 1.05, 0.38), skin=(0.001, EK))
    hp(SPH(0.056), '#2f5d93', 0.095 * s, -0.035, 0.25, s=(0.8, 1.05, 0.36), skin=(0.004, EK))     # 짙은 파란 홍채 테
    hp(SPH(0.046), '#4f8fd0', 0.095 * s, -0.04, 0.256, s=(0.8, 1.0, 0.36), skin=(0.006, EK))      # 홍채
    hp(SPH(0.026), '#8fc3ee', 0.095 * s, -0.062, 0.264, s=(0.95, 0.6, 0.3), skin=(0.008, EK))     # 아래쪽 밝은 반사
    hp(SPH(0.022), '#1b2c45', 0.095 * s, -0.03, 0.266, s=(0.85, 1, 0.4), skin=(0.008, EK))        # 동공
    hp(SPH(0.015, 12, 8), '#ffffff', 0.08 * s, -0.004, 0.275, s=(1, 1, 0.5), skin=(0.010, EK))
    hp(SPH(0.007, 10, 6), '#ffffff', 0.11 * s, -0.058, 0.273, s=(1, 1, 0.5), skin=(0.010, EK))
    hp(TOR(0.068, 0.01, 20, 6, pi * 0.8), '#3a2418', 0.098 * s, -0.03, 0.262, r=(-0.15, 0, pi * 0.1), s=(0.85, 1.05, 1), skin=(0.006, 0.3))  # 윗눈꺼풀 선
    hp(CAP(0.005, 0.022, 8, 3), '#3a2418', 0.165 * s, 0.01, 0.222, r=(0, 0, -0.9 * s), skin=(0.004, 0.5))                                     # 눈꼬리 속눈썹
    hp(CAP(0.0045, 0.045, 8, 3), HAIRD, 0.1 * s, 0.072, 0.256, r=(0, 0, pi / 2 + 0.1 * s), skin=(0.003, 0.5))                                # 눈썹
    hp(SPH(0.04), BLUSH, 0.172 * s, -0.105, 0.208, s=(1.15, 0.5, 0.4), skin=(0.001, 0.1))
hp(TOR(0.022, 0.006, 12, 6, pi * 0.75), '#9a4b44', 0, -0.118, 0.259, r=(0.15, 0, pi * 1.125), skin=(0.003, 0.4))  # 미소
hp(SPH(0.012, 12, 8), '#f1c0a4', 0, -0.07, 0.272, s=(1, 1, 0.7), skin=(0.0, 0.6))                                  # 작은 코(살짝 도톰하게)

# ------------------------------------------------------------------ 머리카락: 한 덩어리로 이어진 단발
# 정수리에서 시작해 머리를 감싸고, 앞은 이마를 덮는 앞머리로, 옆·뒤는 어깨 위까지 내려오는 하나의 면이에요.
PART = 0.3
# 앞머리 끝: 비대칭 삼각형 끝들(왼쪽 가르마에서 오른쪽으로 쓸린 방향) + 눈 사이로 내려오는 한 가닥
TIPS = [(-0.72, 0.075, 0.16, 0.3), (-0.3, 0.095, 0.17, 0.36), (0.06, 0.12, 0.06, 0.1), (0.24, 0.085, 0.15, 0.32), (0.66, 0.065, 0.15, 0.28)]
# (중심각, 길이(×π), 끝 쪽 폭, 가르마 쪽 폭): 오른쪽으로 쓸린 굵은 다발 4개 + 눈 사이로 내려오는 가는 한 가닥
AMAX = 0.095
def fringe(ph):
    best = 0.0
    for c, amp, wl, wr in TIPS:
        d = ph - c; w = wl if d < 0 else wr; x = abs(d) / w
        if x < 1: best = max(best, amp * (1 - x) ** 1.2 * (1 + 1.2 * x))   # 뿌리 쪽은 통통하고 끝은 뾰족한 꽃잎 모양
    return best
TH_S = 0.5 * pi   # 옆·뒤는 머리 둘레(적도)에서 곧게 내려와요
def front_k(ph): return 1 - sstep(0.82, 1.02, abs(ph))
def th_end(ph):
    k = front_k(ph); return (0.365 + fringe(ph)) * pi * k + TH_S * (1 - k)
def bump(x, c, w): return max(0.0, 1 - abs(x - c) / w) ** 1.5
def hang(ph):  # 옆·뒤로 내려오는 길이(앞은 0): 얼굴 옆은 턱까지 뾰족, 끝은 몇 갈래로 살짝 들쭉날쭉
    a = abs(ph); base = sstep(0.8, 1.0, a) * (0.27 + 0.02 * sstep(1.3, 3.1, a))
    tips = 0.05 * bump(a, 0.98, 0.14) + 0.018 * max(0.0, cos(a * 8.5)) ** 6 * sstep(1.2, 1.5, a)
    return base + tips * sstep(0.8, 0.95, a)
def rad(ph, th):
    r = 0.295 + 0.018 * sin(min(1, th / 1.2) * pi * 0.9)
    r -= 0.012 * exp(-((ph - PART) / 0.08) ** 2) * max(0, 1 - th / 0.9)      # 가르마 골
    fr = front_k(ph)
    r += 0.016 * fr * sstep(0.22 * pi, 0.42 * pi, th)                        # 앞머리는 이마에서 살짝 떠요
    # 다발 사이의 골: 앞머리 끝의 오목한 곳에서 가르마 쪽으로 비스듬히 올라가요
    side = 1 if ph > PART else -1
    ph_e = ph - side * (0.4 * pi - th) * 0.55
    r -= 0.012 * fr * sstep(0.14 * pi, 0.34 * pi, th) * max(0.0, 1 - fringe(ph_e) / AMAX) ** 3
    return r
def col_pts(ph, n):
    """한 줄(정수리 → 끝)을 길이에 맞춰 n등분한 점들과 끝 처리"""
    te, L = th_end(ph), hang(ph)
    def sphere(th):
        r = rad(ph, th); return Vector((sin(th) * sin(ph) * r * 1.03, cos(th) * r * 0.98, sin(th) * cos(ph) * r * 0.97))
    e = sphere(te); d = Vector((sin(ph) * 1.03, 0, cos(ph) * 0.97)).normalized()
    arc = te * 0.3; tot = arc + L; pts = []
    for k in range(n + 1):
        sl = tot * k / n
        if sl <= arc or L < 1e-6: pts.append(sphere(min(te, sl / 0.3)))
        else:
            v = (sl - arc) / L
            # 머리 둘레에서 곧게 내려오다 아래가 살짝 부풀고, 끝은 안쪽으로 둥글게 말려요(단발)
            off = 0.018 * sin(v * pi * 0.85) - 0.03 * v ** 4
            pts.append(e + d * off - Vector((0, L * v, 0)))
    end = pts[-1]; w = sstep(0.8, 1.0, abs(ph))
    # 끝을 둥글게 말아 넣어 두께가 보여요(앞머리는 이마 쪽으로, 옆·뒤는 안쪽 위로)
    for a2, (dd, dy) in enumerate(((-0.012, -0.006), (-0.03, 0.002), (-0.045, 0.018))):
        pts.append(end + d * dd + Vector((0, dy + 0.004 * w * a2, 0)))
    return pts
NP, NS = 180, 34
cols = [col_pts(i / NP * 2 * pi - pi, NS) for i in range(NP)]
rows = [[(0, 0.292 * 0.98, 0)]] + [[tuple(cols[i][j]) for i in range(NP)] for j in range(1, NS + 4)]
HB = HM @ Matrix.Translation((0, 0.02, -0.02))
def hair_w(co):
    rel = co - HEAD_C
    w = sstep(-0.08, -0.3, rel.y) * sstep(0.0, -0.22, rel.z) * 0.85
    return {'hair': w, 'head': 1 - w}
cp(rings(rows), HAIR, 'hair', parent=HM, wf=hair_w)


# ------------------------------------------------------------------ 머리 위의 작은 새싹(지구본 탐험대다운 포인트) – sprout 뼈로 살랑살랑 흔들려요
LEAF, LEAF_D, STEM = '#7cc46a', '#5ea653', '#5c9e4f'
SP0 = Vector((0.012, 0.283, 0.03))            # 가르마 옆 정수리(머리 중심 기준)
SPT = Vector((-0.004, 0.338, 0.017))          # 줄기 끝(짧은 줄기)
cp(TUBE([(*SP0, 0.011), (0.015, 0.303, 0.029, 0.0105), (0.008, 0.322, 0.024, 0.0095), (*SPT, 0.0088)], 1, 16, 10), STEM, 'sprout', parent=HM)
def leaf(base, axis, L, W, cup=0.35, N=14, M=12):
    """끝이 뾰족하고 가운데가 살짝 오목한 두께 있는 잎"""
    axis = Vector(axis).normalized(); side = axis.cross(Vector((0, 1, 0))).normalized(); up = side.cross(axis).normalized()
    rows = [[tuple(base)]]
    for i in range(1, N):
        u = i / N
        w = W * sin(pi * u ** 0.85) ** 0.75 * (1 - 0.25 * u)
        th = 0.0055 * sin(pi * u) ** 0.5
        c = base + axis * L * u + up * (0.22 * L * sin(pi * u * 0.85) - 0.18 * L * u * u)
        rows.append([tuple(c + side * cos(2 * pi * k / M) * w + up * (cup * cos(2 * pi * k / M) ** 2 * w + sin(2 * pi * k / M) * th)) for k in range(M)])
    tip = base + axis * L + up * (0.22 * L * sin(pi * 0.85) - 0.18 * L)
    rows.append([tuple(tip)])
    return rings(rows)
cp(leaf(SPT, (1, 0.42, 0.18), 0.11, 0.045), LEAF, 'sprout', parent=HM)
cp(leaf(SPT + Vector((-0.002, 0.002, -0.002)), (-1, 0.55, -0.12), 0.09, 0.038), LEAF_D, 'sprout', parent=HM)
# ------------------------------------------------------------------ 메시 완성: three → Blender 좌표 회전
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bm = B.bm
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
TO_BL = Matrix.Rotation(pi / 2, 4, 'X')
bmesh.ops.transform(bm, matrix=TO_BL, verts=bm.verts)
me = bpy.data.meshes.new('Student'); bm.to_mesh(me); bm.free()
body = bpy.data.objects.new('Student', me); bpy.context.scene.collection.objects.link(body)
def srgb2lin(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
PL_IMG = bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'plaid.png')); PL_IMG.pack()
for hexc in B.mats:
    m = bpy.data.materials.new(hexc); m.use_nodes = True
    nt = m.node_tree; bsdf = nt.nodes['Principled BSDF']; bsdf.inputs['Roughness'].default_value = 0.62
    if hexc == PLAID:
        tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = PL_IMG
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color']); bsdf.inputs['Roughness'].default_value = 0.75
    else:
        rgb = [srgb2lin(int(hexc[i:i + 2], 16) / 255) for i in (1, 3, 5)]
        bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    m.use_backface_culling = hexc not in (HAIR, PLAID)
    me.materials.append(m)
for g in B.groups: body.vertex_groups.new(name=g)
print('verts', len(me.vertices), 'tris', sum(len(p.vertices) - 2 for p in me.polygons))

# ------------------------------------------------------------------ 뼈대
def T(x, y, z=0): return TO_BL @ Vector((x, y, z))
arm_data = bpy.data.armatures.new('Rig'); rig = bpy.data.objects.new('Rig', arm_data)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
BONES = {
    'root': (T(0, 0), T(0, 0.12), None),
    'hips': (T(0, 0.38), T(0, 0.47), 'root'),
    'spine': (T(0, 0.47), T(0, 0.88), 'hips'),
    'head': (T(0, 0.88), T(0, 1.38), 'spine'),
    'hair': (T(0, 1.3, -0.08), T(0, 0.72, -0.2), 'head'),
    'sprout': (T(0.012, 1.353, 0.03), T(-0.004, 1.43, 0.017), 'head'),
}
for s, L in ((1, 'L'), (-1, 'R')):
    BONES[f'thigh.{L}'] = (T(0.072 * s, HIP_Y), T(0.072 * s, KNEE_Y), 'hips')
    BONES[f'shin.{L}'] = (T(0.072 * s, KNEE_Y), T(0.072 * s, ANK_Y, 0.005), f'thigh.{L}')
    BONES[f'foot.{L}'] = (T(0.072 * s, ANK_Y, 0.005), T(0.072 * s, 0.02, 0.17), f'shin.{L}')
    BONES[f'upper_arm.{L}'] = (T(SH[0] * s, SH[1]), T(EL[0] * s, EL[1]), 'spine')
    BONES[f'forearm.{L}'] = (T(EL[0] * s, EL[1]), T(WR[0] * s, WR[1]), f'upper_arm.{L}')
    BONES[f'hand.{L}'] = (T(WR[0] * s, WR[1]), T(WR[0] * s, WR[1] - 0.07), f'forearm.{L}')
for n, (h, t, p) in BONES.items():
    eb = arm_data.edit_bones.new(n); eb.head, eb.tail, eb.roll = h, t, 0
    if p: eb.parent = arm_data.edit_bones[p]; eb.use_connect = False
ZAX = {n: arm_data.edit_bones[n].z_axis.copy() for n in BONES}
bpy.ops.object.mode_set(mode='OBJECT')
arm_data.bones['root'].use_deform = False
body.parent = rig; mod = body.modifiers.new('Armature', 'ARMATURE'); mod.object = rig

# ------------------------------------------------------------------ 동작: 대기·걷기·달리기·점프
# fwd(뼈, 각): 뼈 끝을 앞(-Y)으로 보내는 회전. 무릎 굽힘은 음수.
def fwd(n, a): return a * (1 if ZAX[n].y < 0 else -1)
def toe(n, a): return a * (1 if ZAX[n].z < 0 else -1)  # 발끝 내리기(+)
pb = rig.pose.bones
for p in pb: p.rotation_mode = 'XYZ'
def reset():
    for p in pb: p.rotation_euler = (0, 0, 0); p.location = (0, 0, 0)
def key(f):
    for p in pb:
        p.keyframe_insert('rotation_euler', frame=f); p.keyframe_insert('location', frame=f)
rig.animation_data_create()
def new_action(name):
    act = bpy.data.actions.new(name); act.use_fake_user = True
    rig.animation_data.action = act; reset(); return act
def rot(n, x=0.0, y=0.0, z=0.0): pb[n].rotation_euler = (x, y, z)
def lift(dz): pb['root'].location = (0, dz, 0)  # root 뼈의 로컬 Y = 위쪽

def gait(name, N, A_leg, A_knee, A_arm, A_el, bounce, lean, twist):
    new_action(name)
    for k in range(9):
        f = 1 + k * N // 8; ph = k / 8 * 2 * pi
        reset()
        sw = cos(ph)  # 1이면 왼다리 앞
        for L, sg in (('L', 1), ('R', -1)):
            leg = sw * sg
            ph_l = ph if sg == 1 else ph + pi
            knee = A_knee * max(0, sin(ph_l + pi)) + 0.12  # 다리가 뒤로 갔다 앞으로 올 때 무릎을 접어요
            rot(f'thigh.{L}', fwd(f'thigh.{L}', A_leg * leg))
            rot(f'shin.{L}', fwd(f'shin.{L}', -knee))
            rot(f'foot.{L}', toe(f'foot.{L}', 0.25 * max(0, -leg) - 0.1 * max(0, leg)))
            rot(f'upper_arm.{L}', fwd(f'upper_arm.{L}', -A_arm * leg))
            rot(f'forearm.{L}', fwd(f'forearm.{L}', A_el + 0.15 * max(0, -leg)))
        lift(bounce * abs(sin(ph)) - bounce * 0.5)
        rot('spine', fwd('spine', lean), twist * sw)
        rot('hips', 0, -twist * sw)
        rot('head', fwd('head', -lean * 0.6))
        rot('hair', fwd('hair', -0.02 - 0.04 * abs(sin(ph)) - 0.25 * lean))
        rot('sprout', fwd('sprout', -0.06 - 0.14 * abs(sin(ph)) - 1.2 * lean), 0, 0.12 * sin(ph))
        key(f)

def idle():
    new_action('Idle')
    for k, f in enumerate((1, 25, 49)):
        reset(); b = sin(k / 2 * 2 * pi + pi / 2) * 0.5 + 0.5
        rot('spine', fwd('spine', 0.02 * b)); rot('head', fwd('head', -0.03 * b), 0, 0.04 * (b - 0.5))
        for L, sg in (('L', 1), ('R', -1)):
            rot(f'upper_arm.{L}', fwd(f'upper_arm.{L}', 0.03), 0, 0)
            rot(f'forearm.{L}', fwd(f'forearm.{L}', 0.12 + 0.04 * b))
            rot(f'shin.{L}', fwd(f'shin.{L}', -0.03))
        rot('hair', fwd('hair', -0.03 * b)); lift(-0.004 * b)
        rot('sprout', fwd('sprout', 0.03 * b), 0, 0.1 * (b - 0.5))
        key(f)

def jump():
    new_action('Jump')
    for f, t in ((1, 0.0), (6, 1.0), (14, 1.0)):
        reset()
        for L, sg in (('L', 1), ('R', -1)):
            rot(f'thigh.{L}', fwd(f'thigh.{L}', (0.9 if sg == 1 else 0.2) * t))
            rot(f'shin.{L}', fwd(f'shin.{L}', -(1.3 if sg == 1 else 0.5) * t))
            rot(f'foot.{L}', toe(f'foot.{L}', 0.3 * t))
            rot(f'upper_arm.{L}', fwd(f'upper_arm.{L}', (1.4 if sg == -1 else -0.6) * t), 0, 0)
            rot(f'forearm.{L}', fwd(f'forearm.{L}', 0.5 * t))
        rot('spine', fwd('spine', 0.08 * t)); rot('hair', fwd('hair', 0.08 * t)); rot('sprout', fwd('sprout', 0.25 * t)); lift(0)
        key(f)

idle()
gait('Walk', 24, 0.45, 0.75, 0.42, 0.25, 0.022, 0.04, 0.06)
gait('Run', 16, 0.8, 1.35, 0.85, 1.1, 0.05, 0.16, 0.1)
jump()
for act in bpy.data.actions:
    for fc in getattr(act, 'fcurves', []):
        for kp in fc.keyframe_points: kp.interpolation = 'BEZIER'

bpy.context.scene.render.fps = 24
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'student.blend'))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'student.glb'), export_format='GLB', export_animations=True,
                          export_animation_mode='ACTIONS', export_yup=True, export_force_sampling=True)
print('done')
