// 지구본 나무 모형. 나무마다 가까이용(near)·멀리용(far) 두 벌을 만들어요. 윤곽이 같아서 바뀌는 순간이 눈에 띄지 않아요
// 꼭짓점마다 aSea = 종류 + 명암(-0.4~0.4), aC = 잎 덩어리 가운데(잎이 지거나 꽃이 오므라들 때 모이는 점)
// 종류: 0 줄기·바위·선인장, 1 낙엽수 잎, 2 건기에 마르는 잎, 3 늘푸른 잎, 4 꽃송이, 5 가지(눈만 쌓여요), 6 잎이 지면 드러나는 잔가지
function createTrees({ THREE, LOW, smooth, hash }) {
  const C = (c) => new THREE.Color(c), BARK = '#7d5a3e';
  class Shape {
    constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.a = []; }
    v(p, n, c, s, a) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(c.r, c.g, c.b); this.s.push(s); this.a.push(a[0], a[1], a[2]); }
    done() {
      const g = new THREE.BufferGeometry(), f = (k, arr, z) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(arr), z));
      f('position', this.p, 3); f('normal', this.n, 3); f('color', this.c, 3); f('aSea', this.s, 1); f('aC', this.a, 3);
      g.computeBoundingSphere(); return g;
    }
  }
  const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // 굵기가 바뀌는 관: pts = [x, y, z, 반지름] 목록. 밑동과 가지를 모두 이걸로 만들어요
  function tube(S, pts, sides, color, kind = 0, aC) {
    const lo = C(color).multiplyScalar(0.72), hi = C(color), rings = pts.map((q, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const u = unit(cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])), w = cross(d, u);
      const col = lo.clone().lerp(hi, Math.min(1, i / Math.max(1, pts.length - 1) + 0.15));
      return Array.from({ length: sides + 1 }, (_, k) => { const t = k / sides * Math.PI * 2, n = [0, 1, 2].map((m) => u[m] * Math.cos(t) + w[m] * Math.sin(t)); return [[0, 1, 2].map((m) => q[m] + n[m] * q[3]), n, col]; });
    });
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < sides; k++) {
      const a = rings[i][k], b = rings[i][k + 1], c = rings[i + 1][k], d = rings[i + 1][k + 1];
      for (const q of pts[i + 1][3] < 0.002 ? [a, b, c] : [a, b, c, b, d, c]) S.v(q[0], q[1], q[2], kind, aC || q[0]);
    }
  }
  // 잎 덩어리들: balls = [x, y, z, 반지름, 납작한 정도]. 위는 밝게, 아래와 덩어리 사이 틈은 어둡게 칠해 몽글몽글해 보여요
  function crown(S, balls, det, kind, hi, lo, o = {}) {
    const H = C(hi), L = C(lo), Q = C(0), y0 = Math.min(...balls.map((b) => b[1] - b[3] * (b[4] ?? 0.9))), y1 = Math.max(...balls.map((b) => b[1] + b[3] * (b[4] ?? 0.9)));
    const mid = o.mid || [0, y0 + (y1 - y0) * 0.35, 0], soft = o.soft ?? 0.35;
    const depth = (p, self) => { let m = 9; balls.forEach((b, j) => { if (j !== self) m = Math.min(m, (Math.hypot(p[0] - b[0], (p[1] - b[1]) / (b[4] ?? 0.9), p[2] - b[2]) - b[3]) / b[3]); }); return m; };
    balls.forEach((b, j) => {
      const [x, y, z, r, sy = 0.9] = b, g = new THREE.IcosahedronGeometry(1, r < 0.1 ? Math.min(det, 1) : det), pa = g.attributes.position, vs = [];
      for (let i = 0; i < pa.count; i++) {
        const d = [pa.getX(i), pa.getY(i), pa.getZ(i)], az = Math.atan2(d[2], d[0]);
        // 아래 가장자리를 물결처럼 들쭉날쭉하게
        const k = 1 + 0.07 * Math.sin(az * 5 + j * 2.1) * (1 - Math.abs(d[1])) * (d[1] < 0.3 ? 1 : 0.4);
        const p = [x + d[0] * r * k, y + d[1] * r * sy * k, z + d[2] * r * k], dp = depth(p, j);
        const w = unit([p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]]), e = unit([d[0], d[1] / sy, d[2]]), n = unit([0, 1, 2].map((m) => e[m] * (1 - soft) + w[m] * soft));
        const t = Math.max(0, Math.min(1, (0.42 * smooth(0, 1, (p[1] - y0) / (y1 - y0)) + 0.58 * smooth(-0.7, 0.75, d[1])) * (0.35 + 0.65 * smooth(-0.05, 0.32, dp))));
        vs.push([p, n, t, dp]);
      }
      for (let i = 0; i < vs.length; i += 3) {
        const tri = [vs[i], vs[i + 1], vs[i + 2]]; if (tri.every((q) => q[3] < -0.06)) continue; // 다른 덩어리 속에 묻힌 면은 빼요
        for (const q of tri) S.v(q[0], q[1], Q.copy(L).lerp(H, q[2]), kind + (q[2] - 0.5) * 0.8, [x, y, z]);
      }
    });
    return { balls, depth, y0, y1, H, L, kind };
  }
  // 겉면에서 살짝 들린 잎사귀: 윤곽이 풍선처럼 매끈하지 않고 잎이 모인 것처럼 보여요
  function leaves(S, cr, per, size) {
    const Q = C(0);
    cr.balls.forEach(([x, y, z, r, sy = 0.9], j) => {
      const n = Math.round(per * (r / 0.25) ** 1.5 * Math.max(1, sy * 0.8));
      for (let i = 0; i < n; i++) {
        const h = 0.93 - 1.66 * (i + 0.5) / n, q = Math.sqrt(1 - h * h), a = i * 2.39996 + j * 1.7, d = [Math.cos(a) * q, h, Math.sin(a) * q], p = [x + d[0] * r * 0.985, y + d[1] * r * sy * 0.985, z + d[2] * r * 0.985], dp = cr.depth(p, j);
        if (dp < 0) continue;
        // 잎은 바깥 아래쪽을 향해 기와처럼 겹쳐요
        const e = unit([d[0], d[1] / sy, d[2]]), side = unit(cross(e, [0.01, 1, 0.02])), dn = unit(cross(e, side)), sg = dn[1] > 0 ? -1 : 1, s = size * (0.75 + 0.5 * hash(i + 5, j)), tw = (hash(i, j + 9) - 0.5) * 1.1;
        const ax = [0, 1, 2].map((m) => dn[m] * sg * Math.cos(tw) + side[m] * Math.sin(tw)), bx = [0, 1, 2].map((m) => side[m] * Math.cos(tw) - dn[m] * sg * Math.sin(tw)), at = (u, v, up) => [0, 1, 2].map((m) => p[m] + (ax[m] * u + bx[m] * v + e[m] * up) * s);
        const t = Math.max(0, Math.min(1, (0.42 * smooth(0, 1, (p[1] - cr.y0) / (cr.y1 - cr.y0)) + 0.58 * smooth(-0.7, 0.75, h)) * (0.35 + 0.65 * smooth(-0.05, 0.32, dp)) - 0.02 + 0.2 * hash(i, j))), A = at(-0.5, 0, 0.02), B = at(0.25, 0.52, 0.2), D = at(0.25, -0.52, 0.2), E = at(1, 0, 0.42);
        const flip = (() => { const u = B.map((v, m) => v - A[m]), w = D.map((v, m) => v - A[m]), c = cross(u, w); return c[0] * e[0] + c[1] * e[1] + c[2] * e[2] < 0; })();
        for (const v of flip ? [A, D, B, B, D, E] : [A, B, D, D, B, E]) S.v(v, unit([e[0], e[1] + 0.25, e[2]]), Q.copy(cr.L).lerp(cr.H, v === E ? t : t * 0.9), cr.kind + (t - 0.5) * 0.8, [x, y, z]);
      }
    });
  }
  // 잎 겉면에 다섯 장짜리 꽃을 흩어 놓아요
  function flowers(S, cr, per, size) {
    const W = C('#ffffff'), W2 = C('#d9d9d9'), Y = new THREE.Color(1, 1, 0);
    cr.balls.forEach(([x, y, z, r, sy = 0.9], j) => {
      const n = Math.round(per * (r / 0.25) ** 2);
      for (let i = 0; i < n; i++) {
        const h = 0.96 - 1.3 * (i + 0.5) / n, q = Math.sqrt(1 - h * h), a = i * 2.39996 + j, d = [Math.cos(a) * q, h, Math.sin(a) * q], p = [x + d[0] * r * 1.02, y + d[1] * r * sy * 1.02, z + d[2] * r * 1.02];
        if (cr.depth(p, j) < 0.02) continue;
        const u = unit(cross(d, [0.3, 0.2, 0.9])), w = cross(d, u), s = size * (0.8 + 0.4 * hash(i, j + 3)), at = (k, l, up) => [0, 1, 2].map((m) => p[m] + (u[m] * Math.cos(k) + w[m] * Math.sin(k)) * l * s + d[m] * up * s), c = [x + d[0] * r * 0.8, y + d[1] * r * sy * 0.8, z + d[2] * r * 0.8];
        for (let k = 0; k < 5; k++) {
          const t = k * 1.2566 + i, A = at(t, 0.1, 0.1), B = at(t + 0.55, 0.72, 0.28), D = at(t - 0.55, 0.72, 0.28), E = at(t, 1.05, 0.4);
          for (const [v, col] of [[A, W2], [D, W], [B, W], [B, W], [D, W], [E, W]]) S.v(v, d, col, 4, c);
        }
        for (const k of [0, 4.19, 2.09]) S.v(at(k, 0.26, 0.24), d, Y, 4, c);
      }
    });
  }
  // 가지 끝이 처진 침엽수 한 층: 가장자리가 물결 모양
  function tier(S, r, y, h, hi, lo, near, lobes, ph, x = 0) {
    const seg = near ? lobes * (LOW ? 3 : 4) : 9, H = C(hi), L = C(lo), prof = near ? [[0, 1], [0.3, 0.55], [0.66, 0.2], [1, 0]] : [[0, 1], [0.4, 0.44], [1, 0]];
    const lobe = (k) => 1 - 2 * (1 - Math.abs(Math.sin(lobes * (k % seg) / seg * Math.PI))) ** 1.5; // 둥근 잎 자락 사이가 좁게 파인 모양
    const pt = (i, k) => {
      const t = (k % seg) / seg * Math.PI * 2 + ph, [q, v] = prof[i], wave = near ? lobe(k) : 0.3, e = q * q;
      return [x + Math.cos(t) * r * q * (1 + 0.07 * wave * e), y + h * v - r * 0.075 * wave * e, Math.sin(t) * r * q * (1 + 0.07 * wave * e)];
    };
    const nor = (i, k) => { const t = (k % seg) / seg * Math.PI * 2 + ph, rim = (near ? -Math.sin(lobes * (k % seg) / seg * Math.PI * 2) : 0) * 0.35 * prof[i][0], up = [1.3, 1.05, 0.72, 0.34][near ? i : i && i + 1];   // 안쪽은 하늘을 보고(눈이 쌓여요) 자락은 옆을 봐요
       return unit([Math.cos(t) - Math.sin(t) * rim, up, Math.sin(t) + Math.cos(t) * rim]); };
    const put = (i, k) => { const wave = near ? lobe(k) * 0.5 + 0.5 : 0.7, t = prof[i][0] < 0.2 ? 0.3 : 0.35 + 0.65 * prof[i][0] * (0.55 + 0.45 * wave); S.v(pt(i, k), nor(i, k), L.clone().lerp(H, t), 3 + (t - 0.5) * 0.8, [x, y, 0]); };
    for (let k = 0; k < seg; k++) {
      for (let i = 0; i < prof.length - 1; i++) { if (i) { put(i, k); put(i, k + 1); put(i + 1, k); } put(i, k + 1); put(i + 1, k + 1); put(i + 1, k); }
      const e = prof.length - 1, D = L.clone().multiplyScalar(0.6), a = pt(e, k), b = pt(e, k + 1); // 아랫면은 그늘
      for (const q of [a, b, [x, y + h * 0.18, 0]]) S.v(q, [0, -1, 0], D, 2.6, [x, y, 0]);
    }
  }
  const DET = LOW ? 1 : 2;
  // near = 모든 덩어리·가지·잔가지, far = 큰 덩어리 몇 개와 줄기
  const leafy = ({ trunk, bark = BARK, limbs = [], twigs = false, balls, far, kind, hi, lo, opt, bloom, leaf = 0.06, leafN = 27 }) => {
    const make = (near, flower) => {
      const S = new Shape();
      tube(S, near ? trunk : trunk.filter((_, i) => i !== 1), near ? 8 : 5, bark);
      limbs.forEach((l, i) => {
        if (!near && !twigs && i > 2) return;
        tube(S, near ? l : [l[0], l[l.length - 1]], near ? 5 : 3, bark, 5);
        if (twigs) {
          const e = l[l.length - 1], m = l[l.length - 2], d = unit([e[0] - m[0], e[1] - m[1], e[2] - m[2]]), n = near ? (LOW ? 5 : 8) : 2;
          for (let k = 0; k < n; k++) {
            const a = k * 2.4 + i * 2.3, f = near ? k / n * 0.85 : 0, b = [0, 1, 2].map((q) => e[q] + (m[q] - e[q]) * f), t = unit([d[0] + Math.cos(a) * 0.75, d[1] + 0.3, d[2] + Math.sin(a) * 0.75]), q = (0.24 - f * 0.08) * (0.8 + 0.4 * hash(k, i)), mid = [b[0] + t[0] * q * 0.55, b[1] + t[1] * q * 0.5, b[2] + t[2] * q * 0.55];
            tube(S, [[...b, 0.011], [b[0] + t[0] * q, b[1] + t[1] * q + 0.02, b[2] + t[2] * q, 0]], 3, bark, 6, b);
            if (near && !LOW) tube(S, [[...mid, 0.007], [mid[0] + Math.cos(a + 2) * 0.09, mid[1] + 0.1, mid[2] + Math.sin(a + 2) * 0.09, 0]], 3, bark, 6, b);
          }
        }
      });
      const cr = crown(S, near ? balls : far || balls.slice(0, 5), near ? DET : 1, kind, hi, lo, opt);
      if (near) leaves(S, cr, LOW ? leafN * 0.45 : leafN, LOW ? leaf * 1.25 : leaf);
      if (near && flower) flowers(S, cr, LOW ? bloom[0] * 0.6 : bloom[0], bloom[1]);
      return S.done();
    };
    const out = { near: make(true), far: make(false) };
    if (bloom) out.bloom = { near: make(true, true), far: out.far };
    return out;
  };
  // 줄기 위에서 바깥으로 갈라지는 가지 n개
  const fork = (n, y, r, top, R0, ph = 0, x = 0) => Array.from({ length: n }, (_, i) => { const a = ph + i / n * 6.283, k = 0.85 + 0.3 * hash(i, n + y * 9); return [[x, y, 0, R0], [x + Math.cos(a) * r * 0.5, y + (top - y) * 0.42, Math.sin(a) * r * 0.5, R0 * 0.72], [x + Math.cos(a) * r * k, y + (top - y) * k, Math.sin(a) * r * k, R0 * 0.4]]; });
  const ring = (n, r, y, br, sy, ph = 0, dy = 0) => Array.from({ length: n }, (_, i) => { const a = ph + i / n * 6.283, j = hash(i + 1, n * 3 + y * 10); return [Math.cos(a) * r, y + (j - 0.5) * dy, Math.sin(a) * r, br * (0.88 + 0.26 * j), sy]; });
  const DEC = { kind: 1, twigs: true };
  const bole = (r, h, x = 0) => [[0, -0.06, 0, r * 1.75], [x * 0.1, 0.07, 0, r * 1.12], [x * 0.5, h * 0.55, 0, r * 0.86], [x, h, 0, r * 0.74]];
  const conifer = (tiers, hi, lo, lobes, tw = 0.065, th = 0.3) => {
    const make = (near) => {
      const S = new Shape(); tube(S, [[0, -0.06, 0, tw * 1.7], [0, 0.06, 0, tw * 1.1], [0, th, 0, tw * 0.8]], near ? 8 : 5, '#76513a');
      const A = C(lo), B = C(hi), n = tiers.length;
      tiers.forEach(([r, y, h], i) => { const t = i / (n - 1); tier(S, r, y, h, '#' + B.clone().lerp(C('#8fce86'), t * 0.32).getHexString(), '#' + A.clone().lerp(B, t * 0.3).getHexString(), near, Math.max(6, lobes - i), i * 1.1); });
      return S.done();
    };
    return { near: make(true), far: make(false) };
  };
  return {
    // 참나무·느릅나무: 둥근 잎 덩어리가 모인 넓은 갓, 굵은 밑동
    oak: leafy({ ...DEC, trunk: bole(0.085, 0.42), limbs: [[[0, 0.34, 0, 0.045], [0.02, 0.7, 0.02, 0.03], [0, 1.02, 0, 0.014]], ...fork(6, 0.36, 0.32, 0.88, 0.038)], hi: '#b4dd62', lo: '#4f8f34', bloom: [16, 0.055],
      balls: [[0, 1.0, 0, 0.3, 0.92], ...ring(5, 0.3, 0.76, 0.235, 0.9, 0.3, 0.12), ...ring(4, 0.2, 0.98, 0.2, 0.95, 0.9, 0.08)], far: [[0, 0.98, 0, 0.32], ...ring(4, 0.27, 0.77, 0.26, 0.9, 0.3, 0.08)] }),
    // 포플러·느티나무 어린 나무: 덩어리가 층층이 쌓인 키 큰 나무
    tall: leafy({ ...DEC, trunk: bole(0.06, 0.4), limbs: [[[0, 0.36, 0, 0.042], [0.01, 0.8, 0, 0.03], [0, 1.2, 0, 0.012]], ...fork(3, 0.38, 0.2, 0.72, 0.03, 0.4), ...fork(3, 0.66, 0.16, 0.98, 0.024, 1.4)], hi: '#a3d65c', lo: '#47893a', bloom: [16, 0.055],
      balls: [[0, 1.3, 0, 0.17, 1.05], [0.05, 1.07, 0.02, 0.23, 0.92], [-0.1, 1.0, -0.08, 0.2, 0.9], ...ring(4, 0.17, 0.72, 0.215, 0.92, 0.2, 0.08)], far: [[0, 1.3, 0, 0.17, 1.05], [0, 1.03, 0, 0.26, 0.92], ...ring(3, 0.13, 0.72, 0.25, 0.9)] }),
    // 층층이 옆으로 퍼진 나무: 휘어진 줄기, 드러난 가지
    wide: leafy({ ...DEC, trunk: bole(0.085, 0.5, 0.07), limbs: [[[0.05, 0.4, 0, 0.05], [-0.15, 0.56, 0.06, 0.036], [-0.38, 0.68, 0.1, 0.018]], [[0.07, 0.48, 0, 0.05], [0.24, 0.62, -0.08, 0.036], [0.42, 0.76, -0.1, 0.018]], [[0.07, 0.48, 0, 0.05], [0.04, 0.75, -0.05, 0.036], [0, 1.0, -0.05, 0.018]], [[0.07, 0.48, 0, 0.04], [0.08, 0.66, 0.2, 0.03], [0.08, 0.76, 0.36, 0.016]], [[0.07, 0.48, 0, 0.04], [-0.02, 0.64, -0.2, 0.03], [-0.06, 0.74, -0.36, 0.016]]], hi: '#bfe06a', lo: '#5c9638', opt: { mid: [0, 0.45, 0] }, bloom: [18, 0.05],
      balls: [[0.02, 1.08, -0.03, 0.29, 0.62], [-0.17, 0.98, 0.1, 0.22, 0.6], [-0.38, 0.75, 0.1, 0.24, 0.58], [0.42, 0.83, -0.1, 0.26, 0.58], [0.08, 0.8, 0.36, 0.24, 0.58], [-0.06, 0.79, -0.37, 0.24, 0.58], [0.22, 0.97, 0.12, 0.2, 0.62]], far: [[0, 1.04, 0, 0.34, 0.6], [-0.36, 0.77, 0.1, 0.26, 0.58], [0.4, 0.83, -0.1, 0.28, 0.58], [0.08, 0.8, 0.34, 0.26, 0.58], [-0.06, 0.79, -0.35, 0.26, 0.58]] }),
    // 벚나무처럼 꽃구름이 되는 나무: 작은 덩어리가 많고 우산처럼 퍼져요
    cherry: leafy({ ...DEC, bark: '#6e4a3c', trunk: bole(0.075, 0.4, 0.03), limbs: [[[0, 0.34, 0, 0.045], [0.02, 0.7, 0.02, 0.03], [0, 1.02, 0, 0.014]], ...fork(6, 0.34, 0.38, 0.84, 0.038, 0.5, 0.03)], hi: '#aedb66', lo: '#5a9a3e', opt: { mid: [0, 0.5, 0] }, bloom: [20, 0.048],
      balls: [[0, 1.05, 0, 0.25], ...ring(7, 0.41, 0.72, 0.185, 0.92, 0.1, 0.08), ...ring(5, 0.25, 0.94, 0.2, 0.92, 0.5, 0.06)], far: [[0, 1.0, 0, 0.3], ...ring(5, 0.34, 0.77, 0.25, 0.9, 0.1, 0.06)] }),
    // 자작나무: 흰 줄기
    birch: leafy({ ...DEC, bark: '#e9e4da', trunk: bole(0.05, 0.5), limbs: [[[0, 0.46, 0, 0.036], [0.01, 0.8, 0, 0.026], [0, 1.16, 0, 0.01]], ...fork(4, 0.48, 0.24, 0.9, 0.024, 0.7)], hi: '#bfe36c', lo: '#609b3c',
      balls: [[0, 1.16, 0, 0.24, 1], ...ring(4, 0.2, 0.84, 0.22, 1, 0.5, 0.12), [0.1, 1.0, 0.1, 0.2, 0.95]], far: [[0, 1.15, 0, 0.25, 1], ...ring(3, 0.17, 0.85, 0.25, 0.95, 0.5, 0.06)] }),
    // 버드나무: 늘어진 가지
    willow: leafy({ ...DEC, trunk: [[0, -0.06, 0, 0.15], [0.02, 0.07, 0, 0.095], [-0.05, 0.3, 0, 0.075], [0.03, 0.56, 0, 0.06]], leafN: 9, limbs: fork(6, 0.5, 0.34, 0.9, 0.04, 0.2, 0.02), hi: '#b9dc68', lo: '#5d9a41', opt: { soft: 0.2 },
      balls: [[0, 0.96, 0, 0.3, 0.7], ...ring(5, 0.2, 0.92, 0.2, 0.8, 0.4), ...ring(13, 0.41, 0.63, 0.082, 3.3, 0.1, 0.2), ...ring(8, 0.3, 0.6, 0.08, 3, 0.3, 0.16)], far: [[0, 0.94, 0, 0.37, 0.68], ...ring(6, 0.35, 0.66, 0.16, 1.7, 0.1, 0.1)] }),
    // 올리브: 굵고 뒤틀린 밑동, 은빛 도는 잎
    olive: leafy({ kind: 2, bark: '#86705a', trunk: [[0, -0.05, 0, 0.13], [0.03, 0.07, 0.01, 0.085], [-0.03, 0.2, 0, 0.07], [0.02, 0.3, 0, 0.055]], limbs: fork(3, 0.25, 0.2, 0.5, 0.04, 0.4), hi: '#c3cf92', lo: '#6c8450', bloom: [15, 0.035],
      balls: [[0, 0.66, 0, 0.2, 0.85], ...ring(5, 0.22, 0.5, 0.155, 0.85, 0.2, 0.08)], far: [[0, 0.64, 0, 0.21, 0.85], ...ring(3, 0.18, 0.5, 0.19, 0.82, 0.2)] }),
    // 아카시아: 여러 갈래 줄기 위에 납작한 우산
    acacia: leafy({ kind: 2, bark: '#8a6a4a', trunk: [[0, -0.06, 0, 0.09], [0, 0.06, 0, 0.055], [0.02, 0.2, 0, 0.048], [0.02, 0.3, 0, 0.044]], limbs: [...fork(4, 0.27, 0.36, 0.78, 0.034, 0.3, 0.02)], hi: '#b7cf62', lo: '#67883a', opt: { mid: [0, 0.4, 0] },
      balls: [[0, 0.87, 0, 0.32, 0.34], ...ring(5, 0.34, 0.8, 0.23, 0.36, 0.3, 0.07)], far: [[0, 0.86, 0, 0.36, 0.34], ...ring(4, 0.32, 0.8, 0.26, 0.34, 0.3, 0.05)] }),
    // 바오바브: 통처럼 굵은 줄기, 꼭대기에만 모인 가지와 잎
    baobab: leafy({ kind: 2, bark: '#a08672', trunk: [[0, -0.06, 0, 0.25], [0, 0.1, 0, 0.2], [0, 0.45, 0, 0.2], [0, 0.78, 0, 0.13]], limbs: fork(6, 0.68, 0.36, 1.02, 0.06, 0.2), hi: '#a9cb5c', lo: '#5b8438', opt: { mid: [0, 0.7, 0] },
      balls: [[0, 1.16, 0, 0.2, 0.7], ...ring(6, 0.38, 1.05, 0.17, 0.7, 0.2, 0.08)], far: [[0, 1.14, 0, 0.22, 0.7], ...ring(5, 0.36, 1.05, 0.19, 0.7, 0.2)] }),
    // 열대 우림: 곧고 높은 줄기, 판처럼 퍼진 밑동, 짙은 초록 갓
    rain: leafy({ kind: 3, bark: '#8a6b50', trunk: [[0, -0.06, 0, 0.17], [0, 0.09, 0, 0.08], [0.01, 0.4, 0, 0.06], [0, 0.68, 0, 0.052]], limbs: fork(4, 0.6, 0.3, 0.92, 0.036, 0.6), hi: '#6cc95f', lo: '#1f6e3a', opt: { mid: [0, 0.65, 0] },
      balls: [[0, 1.16, 0, 0.3, 0.75], ...ring(5, 0.32, 0.96, 0.235, 0.75, 0.2, 0.14), [0.12, 0.68, 0.12, 0.13, 0.7]], far: [[0, 1.12, 0, 0.34, 0.75], ...ring(3, 0.28, 0.96, 0.29, 0.75, 0.2, 0.08)] }),
    // 가문비나무: 끝이 처진 층 네 개
    spruce: conifer([[0.43, 0.24, 0.42], [0.35, 0.5, 0.38], [0.26, 0.75, 0.36], [0.17, 0.98, 0.36]], '#57a86c', '#1f5a40', 8),
    // 타이가의 전나무: 좁고 뾰족한 다섯 층
    fir: conifer([[0.31, 0.2, 0.36], [0.27, 0.42, 0.33], [0.22, 0.63, 0.31], [0.165, 0.83, 0.3], [0.11, 1.02, 0.32]], '#4a9670', '#1b4f42', 7, 0.05),
    // 소나무: 붉은 줄기가 휘고, 가지 끝마다 납작한 솔잎 구름
    pine: leafy({ kind: 3, bark: '#a5674a', trunk: [[0, -0.06, 0, 0.12], [0.02, 0.08, 0, 0.07], [0.1, 0.42, 0, 0.055], [0.03, 0.78, 0, 0.042], [0.06, 1.05, 0, 0.022]], limbs: [[[0.1, 0.44, 0, 0.032], [0.24, 0.5, 0.04, 0.024], [0.36, 0.58, 0.06, 0.014]], [[0.07, 0.6, 0, 0.03], [-0.12, 0.66, -0.05, 0.022], [-0.28, 0.74, -0.06, 0.013]], [[0.05, 0.7, 0, 0.026], [0.06, 0.78, 0.14, 0.018], [0.08, 0.84, 0.24, 0.012]]], hi: '#68ab58', lo: '#24603a', opt: { soft: 0.2, mid: [0, 0.4, 0] },
      balls: [[0.05, 1.13, 0, 0.25, 0.5], [0.36, 0.64, 0.06, 0.2, 0.46], [-0.28, 0.8, -0.06, 0.23, 0.46], [0.1, 0.9, 0.24, 0.2, 0.46], [0.16, 0.93, -0.16, 0.2, 0.46], [-0.1, 1.0, 0.1, 0.17, 0.5]], far: [[0.05, 1.1, 0, 0.27, 0.5], [0.36, 0.64, 0.06, 0.21, 0.46], [-0.27, 0.8, -0.06, 0.25, 0.46], [0.12, 0.9, 0.2, 0.22, 0.46], [0.16, 0.92, -0.16, 0.2, 0.46]] })
  };
}
