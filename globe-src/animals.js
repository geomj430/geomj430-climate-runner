// 지구본 동물: 기후대·대륙마다 그곳에 사는 동물이 캐릭터 둘레에 몇 마리씩 나타나 돌아다녀요.
// game.js 가 createAnimals(도우미 묶음)로 만들고, 매 프레임 update(dt) 를 불러요.
// 모형은 앞이 +z, 위가 +y 예요(캐릭터와 같음). 크기 단위는 게임 단위(캐릭터 키 약 1.3).
'use strict';
function createAnimals(D) {
  const { THREE, R, LOW, colored, merge, T, scene } = D;
  // 동물은 매끈하게: 공은 더 잘게 나누고 원기둥·원뿔은 옆면을 더 많이 나눠, 부드러운 음영(smooth)으로 그려요
  const SM = LOW ? 10 : 14;
  // 각 부품이 어떤 모양인지 적어 두어, 아래 skin() 이 부품들을 하나의 매끈한 살갗으로 이어 붙일 수 있게 해요
  const tag = (g, prim) => { g.userData.prim = prim; return g; };
  const G = { ...D.G, ball: (r, d = 1) => tag(D.G.ball(r, Math.max(d, LOW ? 1 : 2)), { t: 'e', r }), cyl: (rt, rb, h, n = 8) => tag(D.G.cyl(rt, rb, h, Math.max(n, SM)), { t: 'c', rt, rb, h }), cone: (r, h, n = 8) => tag(D.G.cone(r, h, Math.max(n, SM)), { t: 'k' }) };
  const V3 = THREE.Vector3;
  const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: false, roughness: 0.8, metalness: 0 });
  const EYE = '#1d1b22', WHITE = '#ffffff', PINK = '#f4a3a8', NOSE = '#2a2226';

  // ------------------------------------------------------------ 모형 도우미
  // 부품을 한 덩어리 메시로 합쳐 그리기 횟수를 줄여요
  function kit() {
    const ps = [];
    const k = {
      paint: false,   // true 인 동안 붙이는 부품은 모양은 바꾸지 않고 살갗에 무늬(색)만 칠해요(기린·재규어 점 등)
      a(geo, col, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0) {
        const prim = geo.userData.prim;
        const m = new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(sx, sy, sz));
        geo.applyMatrix4(m); geo.computeBoundingBox();
        ps.push({ geo, col, prim, m, inv: prim ? m.clone().invert() : null, s: [sx, sy, sz], paint: k.paint });
        return k;
      },
      // 둥근 덩어리를 타원체로 늘려 붙여요
      e(col, x, y, z, rx, ry, rz, tilt = 0, d = 1) { return k.a(G.ball(1, d), col, x, y, z, rx, ry, rz, 0, tilt); },
      n: () => ps.length,
      mesh() { const m = new THREE.Mesh(skin(ps), MAT); m.castShadow = !LOW; m.receiveShadow = true; return m; }
    };
    return k;
  }

  // ------------------------------------------------------------ 매끈한 살갗
  // 몸통·다리·목 같은 둥근 부품들을 거리장(SDF)으로 부드럽게 녹여 붙인 뒤, 그 겉면을 격자로 떠서(surface nets)
  // 이음새와 주름 없이 하나로 이어진 살갗을 만들어요. 눈·코·뿔·발굽처럼 작거나 뾰족한 부품은 그대로 붙여 또렷하게 둬요.
  const RAWC = new Set([EYE, NOSE].map((c) => c.toLowerCase()));   // 눈·코는 늘 또렷하게(흰색 눈 반짝이·분홍 볼처럼 작은 것도 따로)
  const sdCone = (x, y, z, h, r1, r2) => {   // y 축 원뿔대(아래 반지름 r1, 위 r2, 높이 2h)
    const qx = Math.hypot(x, z), qy = y;
    const cax = qx - Math.min(qx, qy < 0 ? r1 : r2), cay = Math.abs(qy) - h;
    const k2x = r2 - r1, k2y = 2 * h, t = Math.min(1, Math.max(0, ((r2 - qx) * k2x + (h - qy) * k2y) / (k2x * k2x + k2y * k2y)));
    const cbx = qx - r2 + k2x * t, cby = qy - h + k2y * t;
    const sg = cbx < 0 && cay < 0 ? -1 : 1;
    return sg * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby));
  };
  // 꼭짓점을 같이 쓰는(인덱스) 한 덩어리로 합쳐 메모리를 아껴요
  function mergeIdx(parts) {
    let nv = 0, ni = 0;
    for (const p of parts) { nv += p.attributes.position.count; ni += p.index ? p.index.count : p.attributes.position.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), ix = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let o = 0, oi = 0;
    for (const p of parts) {
      const n = p.attributes.position.count;
      pos.set(p.attributes.position.array, o * 3); nor.set(p.attributes.normal.array, o * 3); col.set(p.attributes.color.array, o * 3);
      if (p.index) { const a = p.index.array; for (let i = 0; i < a.length; i++) ix[oi++] = a[i] + o; } else for (let i = 0; i < n; i++) ix[oi++] = i + o;
      o += n;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(ix, 1)); g.computeBoundingSphere();
    return g;
  }
  function skin(ps) {
    const raw = [], shp = [], pnt = [];
    let mn = new V3(Infinity, Infinity, Infinity), mx = new V3(-Infinity, -Infinity, -Infinity);
    for (const p of ps) if (p.prim && p.prim.t !== 'k' && !RAWC.has(String(p.col).toLowerCase())) { if (!p.paint) { mn.min(p.geo.boundingBox.min); mx.max(p.geo.boundingBox.max); } } 
    const size = Math.max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z);
    let cell = size > 0 && isFinite(size) ? size / (LOW ? 22 : 30) : 0;
    // 가는 줄무늬를 칠해야 하면 그만큼 격자를 촘촘하게(너무 촘촘해지지는 않게)
    for (const p of ps) if (cell && p.paint && p.prim && p.prim.t === 'c') cell = Math.max(Math.min(cell, p.prim.h / 2 * Math.min(...p.s.map(Math.abs)) / 1.3), size / (LOW ? 34 : 48));
    for (const p of ps) {
      const pr = p.prim, ok = cell && pr && pr.t !== 'k' && !RAWC.has(String(p.col).toLowerCase());
      let rmin = 0;
      if (ok) {
        const sm = Math.min(...p.s.map(Math.abs));
        rmin = pr.t === 'e' ? pr.r * sm : pr.t === 'c' ? Math.max(pr.rt, pr.rb, 1e-6) * sm * (Math.min(pr.rt, pr.rb) > 0 ? 1 : 0.6) : pr.rmax * sm;
      }
      // 무늬: 굵직한 점은 살갗 꼭짓점에 칠하고, 줄무늬처럼 가는 무늬는 또렷하도록 얇은 조각을 그대로 덧붙여요
      if (ok && p.paint) { const sm = Math.min(...p.s.map(Math.abs)); rmin = pr.t === 'c' ? Math.min(pr.h / 2, Math.max(pr.rt, pr.rb)) * sm : rmin; if (rmin < cell * 0.9) { raw.push(colored(p.geo, p.col)); continue; } }
      if (!ok || rmin < cell * 1.3 || ((String(p.col).toLowerCase() === WHITE || String(p.col).toLowerCase() === PINK) && rmin < size * 0.06)) { raw.push(colored(p.geo, p.col)); continue; }
      p.c3 = new THREE.Color(p.col); p.sm = Math.min(...p.s.map(Math.abs));
      (p.paint ? pnt : shp).push(p);
    }
    if (!shp.length) return mergeIdx(raw);
    const kb = cell * 1.6;   // 부품끼리 녹아 붙는 폭
    const q = new V3();
    const dist = (p, x, y, z) => {
      const bb = p.geo.boundingBox, pad = kb * 2;
      if (x < bb.min.x - pad || x > bb.max.x + pad || y < bb.min.y - pad || y > bb.max.y + pad || z < bb.min.z - pad || z > bb.max.z + pad) return 1e3;
      q.set(x, y, z).applyMatrix4(p.inv);
      const pr = p.prim;
      if (pr.t === 'e') {   // 타원체(회전한 틀 안에서 반지름 r*s)
        const ax = pr.r * p.s[0], ay = pr.r * p.s[1], az = pr.r * p.s[2], X = q.x * p.s[0], Y = q.y * p.s[1], Z = q.z * p.s[2];
        const k0 = Math.hypot(X / ax, Y / ay, Z / az), k1 = Math.hypot(X / (ax * ax), Y / (ay * ay), Z / (az * az));
        return k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -Math.min(ax, ay, az);
      }
      if (pr.t === 'c') return sdCone(q.x, q.y, q.z, pr.h / 2, pr.rb, pr.rt) * p.sm;
      let best = 1e3; const P = pr.pts;   // 관: 굵기가 변하는 마디들
      for (let i = 0; i + 1 < P.length; i++) {
        const a = P[i], b = P[i + 1], bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], L2 = bx * bx + by * by + bz * bz || 1e-9;
        const t = Math.min(1, Math.max(0, ((q.x - a[0]) * bx + (q.y - a[1]) * by + (q.z - a[2]) * bz) / L2));
        const d = Math.hypot(q.x - a[0] - bx * t, q.y - a[1] - by * t, q.z - a[2] - bz * t) - (a[3] + (b[3] - a[3]) * t);
        if (d < best) best = d;
      }
      return best * p.sm;
    };
    const field = (x, y, z) => {
      let d = 1e3;
      for (const p of shp) { const e = dist(p, x, y, z); if (e < 1e3) { const h = Math.max(kb - Math.abs(d - e), 0) / kb; d = Math.min(d, e) - h * h * kb * 0.25; } }
      return d;
    };
    // 격자 위 거리값
    const o = mn.clone().addScalar(-kb * 1.5), nx = Math.ceil((mx.x - mn.x + kb * 3) / cell) + 1, ny = Math.ceil((mx.y - mn.y + kb * 3) / cell) + 1, nz = Math.ceil((mx.z - mn.z + kb * 3) / cell) + 1;
    const F = new Float32Array(nx * ny * nz), id = (i, j, l) => i + nx * (j + ny * l);
    for (let l = 0; l < nz; l++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[id(i, j, l)] = field(o.x + i * cell, o.y + j * cell, o.z + l * cell);
    // 칸마다 겉면이 지나가면 꼭짓점 하나(지나가는 모서리 점들의 평균)
    const VI = new Int32Array(nx * ny * nz).fill(-1), vp = [];
    const E = [[0, 0, 0, 1, 0, 0], [0, 1, 0, 1, 1, 0], [0, 0, 1, 1, 0, 1], [0, 1, 1, 1, 1, 1], [0, 0, 0, 0, 1, 0], [1, 0, 0, 1, 1, 0], [0, 0, 1, 0, 1, 1], [1, 0, 1, 1, 1, 1], [0, 0, 0, 0, 0, 1], [1, 0, 0, 1, 0, 1], [0, 1, 0, 0, 1, 1], [1, 1, 0, 1, 1, 1]];
    for (let l = 0; l < nz - 1; l++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (const e of E) {
        const a = F[id(i + e[0], j + e[1], l + e[2])], b = F[id(i + e[3], j + e[4], l + e[5])];
        if ((a < 0) !== (b < 0)) { const t = a / (a - b); sx += e[0] + (e[3] - e[0]) * t; sy += e[1] + (e[4] - e[1]) * t; sz += e[2] + (e[5] - e[2]) * t; n++; }
      }
      if (n) { VI[id(i, j, l)] = vp.length / 3; vp.push(o.x + (i + sx / n) * cell, o.y + (j + sy / n) * cell, o.z + (l + sz / n) * cell); }
    }
    // 꼭짓점을 겉면(거리 0)으로 한 번 더 당기고, 기울기로 매끈한 법선을 구해요
    const nv = vp.length / 3, nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), e2 = cell * 0.5;
    const grad = (x, y, z, out) => { out.set(field(x + e2, y, z) - field(x - e2, y, z), field(x, y + e2, z) - field(x, y - e2, z), field(x, y, z + e2) - field(x, y, z - e2)).normalize(); return out; };
    const gv = new V3(), tmp = new THREE.Color();
    for (let v = 0; v < nv; v++) {
      let x = vp[v * 3], y = vp[v * 3 + 1], z = vp[v * 3 + 2];
      for (let it = 0; it < 2; it++) { const f = field(x, y, z); grad(x, y, z, gv); x -= gv.x * f; y -= gv.y * f; z -= gv.z * f; }
      vp[v * 3] = x; vp[v * 3 + 1] = y; vp[v * 3 + 2] = z;
      grad(x, y, z, gv); nor[v * 3] = gv.x; nor[v * 3 + 1] = gv.y; nor[v * 3 + 2] = gv.z;
      // 색: 가장 가까운 부품의 색을 주로, 맞닿은 곳은 살짝 섞어 경계를 부드럽게
      let wr = 0, wg = 0, wb = 0, ws = 0, dm = 1e3; const ds = shp.map((p) => { const d = dist(p, x, y, z); if (d < dm) dm = d; return d; });
      shp.forEach((p, i) => { const w = Math.exp(-(ds[i] - dm) / (cell * 0.35)); wr += p.c3.r * w; wg += p.c3.g * w; wb += p.c3.b * w; ws += w; });
      tmp.setRGB(wr / ws, wg / ws, wb / ws);
      for (const p of pnt) { const d = dist(p, x, y, z); if (d < cell * 0.6) tmp.lerp(p.c3, Math.min(1, (cell * 0.6 - d) / (cell * 0.5))); }
      col[v * 3] = tmp.r; col[v * 3 + 1] = tmp.g; col[v * 3 + 2] = tmp.b;
    }
    // 부호가 바뀌는 격자 모서리마다 둘러싼 네 칸의 꼭짓점으로 사각형(삼각형 2개)
    const idx = [];
    const quad = (a, b, c, d2, flip) => { if (a < 0 || b < 0 || c < 0 || d2 < 0) return; if (flip) idx.push(a, c, b, a, d2, c); else idx.push(a, b, c, a, c, d2); };
    for (let l = 1; l < nz - 1; l++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const f0 = F[id(i, j, l)] < 0;
      if (i < nx - 1 && f0 !== (F[id(i + 1, j, l)] < 0)) quad(VI[id(i, j - 1, l - 1)], VI[id(i, j, l - 1)], VI[id(i, j, l)], VI[id(i, j - 1, l)], f0);
      if (j < ny - 1 && f0 !== (F[id(i, j + 1, l)] < 0)) quad(VI[id(i - 1, j, l - 1)], VI[id(i - 1, j, l)], VI[id(i, j, l)], VI[id(i, j, l - 1)], f0);
      if (l < nz - 1 && f0 !== (F[id(i, j, l + 1)] < 0)) quad(VI[id(i - 1, j - 1, l)], VI[id(i, j - 1, l)], VI[id(i, j, l)], VI[id(i - 1, j, l)], f0);
    }
    // 삼각형 앞면이 늘 바깥(법선 쪽)을 보도록 감는 방향을 맞춰요
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ux = vp[b] - vp[a], uy = vp[b + 1] - vp[a + 1], uz = vp[b + 2] - vp[a + 2], wx = vp[c] - vp[a], wy = vp[c + 1] - vp[a + 1], wz = vp[c + 2] - vp[a + 2];
      const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;
      if (fx * (nor[a] + nor[b] + nor[c]) + fy * (nor[a + 1] + nor[b + 1] + nor[c + 1]) + fz * (nor[a + 2] + nor[b + 2] + nor[c + 2]) < 0) { const k2 = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = k2; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vp), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    raw.push(g);
    return mergeIdx(raw);
  }
  // 이름 붙은 관절: 다리·목·꼬리처럼 움직이는 부분
  function joint(parent, name, x, y, z, fill) {
    const g = new THREE.Group(); g.name = name; g.position.set(x, y, z);
    if (fill) { const k = kit(); fill(k, g); if (k.n()) g.add(k.mesh()); }
    parent.add(g); return g;
  }
  let rootKit = null;   // 지금 만드는 몸통 살갗(엉덩이·어깨 살도 여기에 녹여 붙여요)
  function root(fill) {
    const g = new THREE.Group(), b = new THREE.Group(); b.name = 'body'; g.add(b);
    const k = kit(), prev = rootKit; rootKit = k; fill(k, b); rootKit = prev; if (k.n()) b.add(k.mesh());
    return g;
  }
  // 길을 따라 굵기가 바뀌는 하나로 이어진 관(꼬리처럼 마디 없이 매끈하게). pts: 길 위의 점, rad(u): 0~1 위치의 반지름
  function fluff(pts, rad, seg = 14, side = 7) {
    side = Math.max(side, SM); seg = Math.max(seg, LOW ? 14 : 20);
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p)));
    const g = new THREE.TubeGeometry(curve, seg, 1, side, false), P = g.attributes.position, c = new V3(), v = new V3();
    for (let i = 0; i <= seg; i++) {
      curve.getPointAt(i / seg, c); const r = rad(i / seg);
      for (let j = 0; j <= side; j++) { const n = i * (side + 1) + j; v.fromBufferAttribute(P, n).sub(c).multiplyScalar(r).add(c); P.setXYZ(n, v.x, v.y, v.z); }
    }
    const sp = []; for (let i = 0; i <= 24; i++) { curve.getPointAt(i / 24, c); sp.push([c.x, c.y, c.z, rad(i / 24)]); }
    g.computeVertexNormals(); return tag(g, { t: 't', pts: sp, rmax: Math.max(...sp.map((p) => p[3])) });
  }
  // [[u, 반지름], ...] 점들 사이를 부드럽게 이어 fluff 의 굵기 함수로 써요
  const lerpProf = (ks) => (u) => {
    for (let i = 1; i < ks.length; i++) if (u <= ks[i][0]) { const [u0, r0] = ks[i - 1], [u1, r1] = ks[i], t = (u - u0) / (u1 - u0 || 1), e = t * t * (3 - 2 * t); return r0 + (r1 - r0) * e; }
    return ks[ks.length - 1][1];
  };
  // 반짝이는 눈(검은 눈동자 + 흰 빛 점): 귀여움의 핵심
  function eyes(k, x, y, z, r, col = EYE) {
    for (const s of [-1, 1]) {
      k.a(G.ball(r, 1), col, s * x, y, z);
      k.a(G.ball(r * 0.4, 0), WHITE, s * (x + r * 0.25), y + r * 0.42, z + r * 0.62);
    }
  }
  const blush = (k, x, y, z, r) => { for (const s of [-1, 1]) k.e(PINK, s * x, y, z, r * 0.5, r * 0.32, r * 0.3); };
  // 다리 하나: 엉덩이(관절)에서 땅까지. 위는 굵고 아래로 갈수록 가늘어지는 허벅지·정강이로 이어지고,
  // 윗부분은 관절 위 몸 속까지 올라가 다리를 흔들어도 이음새가 벌어지지 않아요
  function leg(b, name, x, y, z, r, col, hoof, foot, tc = col) {
    return joint(b, name, x, y, z, (k) => {
      const top = r * 1.8, kn = y * 0.45, tw = r > 0.07 ? 1.3 : 1.6;   // 원래 굵은 다리(코끼리·곰·야크)는 덜 굵혀요
      // 허벅지(몸에서 자라나듯 굵게)에서 정강이까지 마디 없이 하나로 이어진 다리
      const u1 = (top + kn) / (top + y);
      k.a(fluff([[0, top, 0], [0, (top - kn) / 2, 0], [0, -kn, 0], [0, -kn - (y - kn) / 2, 0], [0, -y + r * 0.3, 0]], lerpProf([[0, r * tw], [u1 * 0.5, r * tw * 0.9], [u1, r * 1.0], [1, r * 0.84]]), 10, 8), tc === col ? col : tc);
      if (tc !== col) k.a(G.cyl(r * 1.0, r * 0.84, y - kn, 7), col, 0, -kn - (y - kn) / 2, 0);   // 허벅지와 다른 색 정강이
      if (hoof) k.a(G.cyl(r * 0.9, r * 1.02, Math.min(0.08, y * 0.12), 6), hoof, 0, -y + Math.min(0.04, y * 0.06), 0);
      if (foot) foot(k, y);
    });
  }
  // 네 다리 + 엉덩이·어깨 살(움직이지 않는 몸 쪽 볼록한 부분). 다리 뿌리를 몸 아래쪽에 덮어 매끈하게 이어요
  function legs4(b, xf, zf, xb, zb, y, r, col, hoof, foot, tc) {
    const c = tc || col, own = !rootKit, hk = rootKit || kit(), tw = r > 0.07 ? 1.3 : 1.6;
    for (const [x, z] of [[xf, zf], [-xf, zf], [xb, zb], [-xb, zb]]) hk.e(c, x * 0.92, y + r * 1.6, z, r * tw * 0.95, r * 1.5, r * tw * 1.2);   // 몸에 녹아 붙는 작은 엉덩이·어깨 살
    if (own) b.add(hk.mesh());
    leg(b, 'lFL', xf, y, zf, r, col, hoof, foot, tc); leg(b, 'lFR', -xf, y, zf, r, col, hoof, foot, tc);
    leg(b, 'lBL', xb, y, zb, r, col, hoof, foot, tc); leg(b, 'lBR', -xb, y, zb, r, col, hoof, foot, tc);
  }
  // 타원체 겉면에 무늬 점(기린·재규어·꽃사슴)을 흩뿌려요. 늘 같은 자리에 찍히도록 씨앗을 써요
  function spots(k, col, cx, cy, cz, rx, ry, rz, n, size, seed, minY = -0.2) {
    let s = seed;
    const rr = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296; };
    const pm = k.paint; k.paint = true;   // 점은 살갗에 칠하는 무늬
    for (let i = 0; i < n; i++) {
      const u = minY + rr() * (1 - minY), t = rr() * Math.PI * 2, q = Math.sqrt(1 - u * u);
      k.e(col, cx + q * Math.cos(t) * rx * 0.96, cy + u * ry * 0.96, cz + q * Math.sin(t) * rz * 0.96, size, size * 0.9, size, 0, 0);
    }
    k.paint = pm;
  }
  const tail = (b, x, y, z, len, r, col, tip, tilt = 0.5) => joint(b, 'tail', x, y, z, (k) => {
    k.a(G.cyl(r * 0.6, r, len, 5), col, 0, -Math.cos(tilt) * len / 2, -Math.sin(tilt) * len / 2, 1, 1, 1, 0, tilt);
    if (tip) k.e(tip, 0, -Math.cos(tilt) * len, -Math.sin(tilt) * len, r * 2, r * 2.6, r * 2);
  });

  // ------------------------------------------------------------ 동물 모형
  const B = {};
  // 기린: 아주 긴 목과 다리, 갈색 그물 무늬, 머리 위 뿔(오시콘)
  B.giraffe = () => root((k, b) => {
    const Y = '#f2c35b', S = '#a65f28', C = '#fbe3a6';
    k.e(Y, 0, 0.98, 0, 0.27, 0.25, 0.43);
    spots(k, S, 0, 0.98, 0, 0.27, 0.25, 0.43, 16, 0.075, 7, -0.1);
    k.e(C, 0, 0.85, 0.02, 0.2, 0.12, 0.33);
    legs4(b, 0.13, 0.25, 0.13, -0.27, 0.88, 0.068, Y, '#5a3a22', (kk, y) => kk.e(S, 0, -y * 0.5, 0.035, 0.035, 0.04, 0.02));
    joint(b, 'neck', 0, 1.07, 0.3, (n) => {
      n.e(Y, 0, 0, 0, 0.13, 0.13, 0.13);   // 목 뿌리
      const L = 0.85, a = 0.33;
      n.a(G.cyl(0.065, 0.11, L, 7), Y, 0, Math.cos(a) * L / 2, Math.sin(a) * L / 2, 1, 1, 1, 0, a);
      for (let i = 0; i < 5; i++) { const t = 0.15 + i * 0.17; n.e(S, (i % 2 ? 1 : -1) * 0.06, Math.cos(a) * L * t, Math.sin(a) * L * t + 0.06, 0.045, 0.05, 0.03); }
      n.a(G.box(0.035, L * 0.9, 0.05), S, 0, Math.cos(a) * L / 2 + 0.02, Math.sin(a) * L / 2 - 0.08, 1, 1, 1, 0, a);
      n.e(Y, 0, 0.86, 0.34, 0.12, 0.12, 0.17);
      n.e(C, 0, 0.82, 0.49, 0.085, 0.08, 0.1);
      n.a(G.ball(0.014, 0), NOSE, 0.035, 0.85, 0.58).a(G.ball(0.014, 0), NOSE, -0.035, 0.85, 0.58);
      for (const s of [-1, 1]) {
        n.a(G.cyl(0.018, 0.022, 0.13, 5), Y, s * 0.045, 1.02, 0.3).e(S, s * 0.045, 1.09, 0.3, 0.032, 0.032, 0.032);
        n.a(G.cone(0.04, 0.12, 5), Y, s * 0.12, 0.93, 0.27, 1, 1, 0.5, 0, 0, -s * 1.3);
      }
      eyes(n, 0.095, 0.9, 0.4, 0.03);
      blush(n, 0.09, 0.84, 0.44, 0.06);
    });
    tail(b, 0, 1.02, -0.42, 0.45, 0.02, Y, '#4a2f1c', 0.25);
  });
  // 얼룩말: 통통한 흰 몸에 검은 줄무늬, 짧게 선 갈기
  B.zebra = () => root((k, b) => {
    const W = '#f7f6f2', K = '#26262c';
    k.a(G.cyl(0.21, 0.21, 0.5, 10), W, 0, 0.64, 0, 1, 1, 1, 0, Math.PI / 2).e(W, 0, 0.64, 0.25, 0.21, 0.21, 0.16).e(W, 0, 0.64, -0.25, 0.21, 0.21, 0.17);
    k.paint = true;   // 줄무늬는 살갗에 칠하는 무늬
    for (const z of [-0.22, -0.12, -0.02, 0.08, 0.18]) k.a(G.cyl(0.214, 0.214, 0.045, 10), K, 0, 0.64, z, 1, 1, 1, 0, Math.PI / 2);
    k.paint = false;
    legs4(b, 0.11, 0.22, 0.11, -0.22, 0.56, 0.05, W, K, (kk, y) => { kk.paint = true; kk.a(G.cyl(0.056, 0.056, 0.035, 6), K, 0, -y * 0.45, 0); kk.a(G.cyl(0.053, 0.053, 0.035, 6), K, 0, -y * 0.7, 0); kk.paint = false; });
    joint(b, 'neck', 0, 0.74, 0.32, (n) => {
      n.e(W, 0, 0, 0, 0.14, 0.14, 0.14);   // 목 뿌리
      const L = 0.36, a = 0.55;
      n.a(G.cyl(0.085, 0.13, L, 8), W, 0, Math.cos(a) * L / 2, Math.sin(a) * L / 2, 1, 1, 1, 0, a);
      n.paint = true; for (const t of [0.3, 0.6]) n.a(G.cyl(0.14 - t * 0.05, 0.14 - t * 0.05, 0.035, 8), K, 0, Math.cos(a) * L * t, Math.sin(a) * L * t, 1, 1, 1, 0, a);
      n.paint = false;
      n.a(G.box(0.045, L * 1.1, 0.1), K, 0, Math.cos(a) * L / 2 + 0.07, Math.sin(a) * L / 2 - 0.06, 1, 1, 1, 0, a);
      n.e(W, 0, 0.36, 0.24, 0.1, 0.1, 0.13);
      n.e(W, 0, 0.3, 0.36, 0.075, 0.075, 0.1);
      n.e(K, 0, 0.27, 0.45, 0.065, 0.06, 0.05);
      for (const s of [-1, 1]) n.a(G.cone(0.035, 0.12, 5), W, s * 0.06, 0.47, 0.18, 1, 1, 0.6, 0, 0, -s * 0.35);
      n.paint = true; n.a(G.cyl(0.101, 0.101, 0.03, 8), K, 0, 0.36, 0.3, 1, 1, 1, 0, 0.3); n.paint = false;
      eyes(n, 0.08, 0.39, 0.3, 0.026);
    });
    tail(b, 0, 0.7, -0.38, 0.32, 0.018, W, K, 0.35);
  });
  // 코끼리: 커다란 귀와 긴 코(마디마다 굽어요), 하얀 상아
  B.elephant = (v) => root((k, b) => {
    const C = v === 'asia' ? '#a7a2a2' : '#a3a9b3', D2 = '#8c929c';
    k.e(C, 0, 0.78, -0.02, 0.43, 0.4, 0.52);
    legs4(b, 0.22, 0.26, 0.22, -0.28, 0.55, 0.12, C, null, (kk, y) => { for (const dx of [-0.05, 0.05]) kk.e('#f1ece2', dx, -y + 0.03, 0.1, 0.035, 0.03, 0.025); });
    joint(b, 'neck', 0, 0.95, 0.42, (n, ng) => {
      n.e(C, 0, 0, 0.12, 0.3, 0.29, 0.27);
      const er = v === 'asia' ? 0.18 : 0.28;   // 아프리카코끼리 귀가 훨씬 커요
      for (const s of [-1, 1]) {
        n.e(C, s * 0.29, -0.04, 0.02, 0.045, er, er * 0.85, 0, 1);
        n.paint = true; n.e('#e6aeaa', s * 0.32, -0.04, 0.03, 0.03, er * 0.72, er * 0.58, 0, 1); n.paint = false;   // 귀 안쪽 분홍(살갗에 칠해요)
        n.a(G.cone(0.03, 0.2, 5), '#f6f1e6', s * 0.11, -0.16, 0.34, 1, 1, 1, 0, 1.9);
      }
      eyes(n, 0.17, 0.08, 0.3, 0.035);
      blush(n, 0.19, 0.0, 0.29, 0.07);
      const t1 = joint(ng, 'trunk1', 0, -0.06, 0.34, (t) => t.a(G.cyl(0.075, 0.095, 0.22, 7), C, 0, -0.1, 0));
      const t2 = joint(t1, 'trunk2', 0, -0.2, 0, (t) => { t.a(G.cyl(0.058, 0.075, 0.2, 7), C, 0, -0.1, 0); t.a(G.cyl(0.077, 0.077, 0.02, 7), D2, 0, -0.04, 0); });
      joint(t2, 'trunk3', 0, -0.19, 0, (t) => { t.a(G.cyl(0.048, 0.058, 0.13, 7), C, 0, -0.065, 0).e(D2, 0, -0.135, 0, 0.05, 0.02, 0.05); });
    });
    tail(b, 0, 0.92, -0.5, 0.32, 0.02, C, '#4a4a52', 0.2);
  });
  // 낙타: 혹 하나(단봉낙타, 아라비아·북아프리카) 또는 둘(쌍봉낙타, 중앙아시아·몽골), 긴 속눈썹
  B.camel = (v) => root((k, b) => {
    const C = v === 2 ? '#b58650' : '#d8ad6b', H = v === 2 ? '#9a6d3c' : '#cfa05e';
    k.e(C, 0, 0.84, 0, 0.25, 0.22, 0.42);
    if (v === 2) { k.e(H, 0, 1.06, 0.15, 0.15, 0.17, 0.15); k.e(H, 0, 1.06, -0.17, 0.15, 0.17, 0.15); k.e(H, 0, 0.76, 0.08, 0.26, 0.12, 0.3); }
    else k.e(H, 0, 1.08, -0.02, 0.17, 0.2, 0.22);
    legs4(b, 0.12, 0.25, 0.12, -0.26, 0.76, 0.062, C, '#7d5a35', (kk, y) => kk.e(C, 0, -y * 0.52, 0.01, 0.06, 0.06, 0.06));
    joint(b, 'neck', 0, 0.9, 0.33, (n) => {
      n.e(C, 0, 0, 0, 0.11, 0.11, 0.11);   // 목 뿌리
      n.a(G.cyl(0.07, 0.1, 0.38, 7), C, 0, 0.05, 0.17, 1, 1, 1, 0, 1.25);
      n.a(G.cyl(0.065, 0.075, 0.3, 7), C, 0, 0.2, 0.36, 1, 1, 1, 0, 0.12);
      if (v === 2) n.e(H, 0, 0.1, 0.22, 0.08, 0.12, 0.14);
      n.e(C, 0, 0.37, 0.42, 0.1, 0.1, 0.17);
      n.e('#e8c897', 0, 0.33, 0.56, 0.07, 0.065, 0.07);
      n.a(G.box(0.05, 0.01, 0.01), NOSE, 0, 0.3, 0.62);
      for (const s of [-1, 1]) {
        n.e(C, s * 0.09, 0.45, 0.36, 0.025, 0.04, 0.02);
        for (let i = 0; i < 3; i++) n.a(G.box(0.006, 0.03, 0.006), NOSE, s * (0.108 + i * 0.005), 0.435, 0.45 + i * 0.012, 1, 1, 1, 0, -0.6);
      }
      eyes(n, 0.08, 0.41, 0.45, 0.027);
    });
    tail(b, 0, 0.89, -0.4, 0.3, 0.02, C, '#7d5a35', 0.2);
  });
  // 사막여우: 몸보다 큰 귀, 큰 눈, 끝이 까만 복슬 꼬리
  B.fennec = () => root((k, b) => {
    const C = '#f1d3a0', Cr = '#fff4e0';
    k.e(C, 0, 0.2, 0, 0.09, 0.085, 0.15).e(Cr, 0, 0.17, 0.03, 0.07, 0.06, 0.11);
    legs4(b, 0.05, 0.08, 0.05, -0.08, 0.15, 0.022, C, null, (kk, y) => kk.e(Cr, 0, -y + 0.01, 0.01, 0.026, 0.015, 0.03));
    joint(b, 'neck', 0, 0.25, 0.12, (n) => {
      n.e(C, 0, 0.06, 0.04, 0.1, 0.09, 0.09).e(Cr, 0, 0.03, 0.08, 0.075, 0.06, 0.06);
      n.a(G.cone(0.04, 0.09, 6), Cr, 0, 0.03, 0.15, 1, 1, 1, 0, Math.PI / 2).e(NOSE, 0, 0.035, 0.195, 0.018, 0.015, 0.015);
      for (const s of [-1, 1]) {
        n.a(G.cone(0.06, 0.24, 5), C, s * 0.065, 0.2, 0.0, 1, 1, 0.45, 0, 0, -s * 0.38);
        n.a(G.cone(0.04, 0.18, 5), PINK, s * 0.06, 0.19, 0.016, 1, 1, 0.3, 0, 0, -s * 0.38);
      }
      eyes(n, 0.05, 0.08, 0.1, 0.024);
      blush(n, 0.06, 0.03, 0.09, 0.04);
    });
    joint(b, 'tail', 0, 0.22, -0.14, (t) => { t.e(C, 0, -0.02, -0.1, 0.05, 0.05, 0.12, -0.5); t.e(NOSE, 0, -0.07, -0.2, 0.04, 0.04, 0.045, -0.5); });
  });
  // 재규어: 낮고 긴 몸에 검은 꽃무늬(로제트), 긴 꼬리
  B.jaguar = () => root((k, b) => {
    const C = '#e9a64a', Cr = '#fbe7c6', K = '#3a2a22';
    k.e(C, 0, 0.4, 0, 0.16, 0.15, 0.34).e(Cr, 0, 0.34, 0.02, 0.12, 0.09, 0.26);
    spots(k, K, 0, 0.4, 0, 0.16, 0.15, 0.34, 18, 0.032, 23, -0.05);
    legs4(b, 0.09, 0.22, 0.09, -0.22, 0.34, 0.045, C, null, (kk, y) => { kk.e(C, 0, -y + 0.02, 0.02, 0.05, 0.03, 0.06); kk.e(K, 0, -y * 0.5, 0.04, 0.015, 0.015, 0.012); });
    joint(b, 'neck', 0, 0.47, 0.3, (n) => {
      n.e(C, 0, 0.03, 0.06, 0.14, 0.125, 0.13).e(Cr, 0, -0.01, 0.16, 0.08, 0.06, 0.06);
      n.e(PINK, 0, 0.02, 0.21, 0.022, 0.016, 0.015);
      for (const s of [-1, 1]) { n.e(C, s * 0.09, 0.14, 0.02, 0.045, 0.045, 0.025); n.e(K, s * 0.09, 0.15, 0.0, 0.03, 0.03, 0.01); }
      spots(n, K, 0, 0.03, 0.06, 0.14, 0.125, 0.13, 6, 0.018, 5, 0.3);
      eyes(n, 0.065, 0.07, 0.16, 0.026, '#3b3416');
      blush(n, 0.08, 0.0, 0.14, 0.04);
    });
    joint(b, 'tail', 0, 0.45, -0.32, (t) => { t.a(G.cyl(0.022, 0.03, 0.45, 5), C, 0, -0.12, -0.2, 1, 1, 1, 0, 1.0); t.e(K, 0, -0.24, -0.38, 0.03, 0.03, 0.04); t.a(G.cyl(0.024, 0.024, 0.03, 5), K, 0, -0.1, -0.16, 1, 1, 1, 0, 1.0); });
  });
  // 큰부리새: 까만 몸, 하얀 목, 몸만큼 큰 주황 부리
  B.toucan = () => root((k, b) => {
    const K = '#1f2026', O = '#ff9a1f';
    k.e(K, 0, 0.3, 0, 0.11, 0.14, 0.11, -0.25).e('#fff6d6', 0, 0.34, 0.07, 0.07, 0.08, 0.05);
    k.e('#e23b3b', 0, 0.19, 0.05, 0.05, 0.03, 0.04);
    k.a(G.box(0.1, 0.02, 0.18), K, 0, 0.2, -0.15, 1, 1, 1, 0, -0.6);
    k.e(K, 0, 0.45, 0.03, 0.09, 0.09, 0.09);
    k.a(G.cone(0.065, 0.28, 6), O, 0, 0.44, 0.24, 1, 0.9, 1, 0, Math.PI / 2 + 0.25).e('#ffd23f', 0, 0.47, 0.17, 0.05, 0.025, 0.08).e(K, 0, 0.405, 0.37, 0.022, 0.02, 0.03);
    for (const s of [-1, 1]) k.e('#6ad1e3', s * 0.065, 0.47, 0.06, 0.02, 0.035, 0.035);
    eyes(k, 0.08, 0.47, 0.06, 0.02);
    for (const s of [-1, 1]) joint(b, s < 0 ? 'wingR' : 'wingL', s * 0.1, 0.34, 0, (w) => w.e(K, s * 0.01, -0.05, -0.02, 0.025, 0.1, 0.1, -0.2));
    for (const s of [-1, 1]) leg(b, s < 0 ? 'lBR' : 'lBL', s * 0.045, 0.18, 0, 0.012, '#6c88b0', null, (kk, y) => kk.a(G.box(0.03, 0.01, 0.06), '#6c88b0', 0, -y + 0.005, 0.02));
  });
  // 까치(한국): 검은 머리·등·가슴, 흰 배와 어깨 무늬, 푸른빛 도는 날개, 몸보다 긴 꼬리. 깡충깡충 뛰어다녀요
  B.magpie = () => root((k, b) => {
    const Y = -0.03, K = '#1c1d24', W = '#f7f7f3', Bl = '#2c5683', Tl = '#24626b';
    // 몸·가슴·목·머리를 마디 없이 하나로 이어진 매끈한 몸통으로(꼬리 쪽과 부리 쪽 끝은 오므려 닫아요)
    k.a(fluff([[0, 0.215 + Y, -0.13], [0, 0.205 + Y, -0.06], [0, 0.215 + Y, 0.02], [0, 0.255 + Y, 0.075], [0, 0.31 + Y, 0.1], [0, 0.335 + Y, 0.14], [0, 0.33 + Y, 0.17]],
      lerpProf([[0, 0.025], [0.1, 0.065], [0.35, 0.085], [0.55, 0.06], [0.72, 0.066], [0.86, 0.06], [1, 0.012]]), 20, 9), K);
    k.e(W, 0, 0.18 + Y, -0.035, 0.09, 0.06, 0.1, 0.1);   // 흰 배·옆구리
    k.a(G.cone(0.021, 0.07, 6), K, 0, 0.325 + Y, 0.2, 1, 1, 1, 0, Math.PI / 2 + 0.12);   // 부리
    for (const sx of [-1, 1]) k.e('#d9dae2', sx * 0.042, 0.342 + Y, 0.15, 0.01, 0.019, 0.019);   // 검은 얼굴에서 눈이 보이도록 눈 둘레를 밝게
    eyes(k, 0.046, 0.343 + Y, 0.153, 0.0145);
    blush(k, 0.052, 0.313 + Y, 0.145, 0.024);
    // 날개: 몸 옆에 납작하게 접힌 푸른 날개, 위쪽 가장자리를 따라 길쭉한 흰 어깨 깃
    for (const s of [-1, 1]) joint(b, s < 0 ? 'wingR' : 'wingL', s * 0.072, 0.235 + Y, 0.03, (w) => {
      w.a(fluff([[0, 0.01, 0.03], [0, 0, -0.04], [0, -0.012, -0.12], [0, -0.02, -0.19]], lerpProf([[0, 0.02], [0.2, 0.04], [0.6, 0.032], [1, 0.004]]), 12, 7), Bl, s * 0.008, 0, 0, 0.42, 1, 1);
      w.a(fluff([[0, 0.032, 0.03], [0, 0.026, -0.03], [0, 0.018, -0.09]], lerpProf([[0, 0.006], [0.25, 0.017], [0.7, 0.013], [1, 0.003]]), 8, 6), W, s * 0.014, 0, 0, 0.6, 1, 1);
    });
    // 꼬리: 몸보다 긴 납작한 꼬리, 끝으로 갈수록 살짝 넓어졌다가 둥글게 모여요(청록 광택)
    joint(b, 'tail', 0, 0.215 + Y, -0.11, (t) => t.a(fluff([[0, 0, 0.02], [0, 0.02, -0.1], [0, 0.05, -0.22], [0, 0.08, -0.33]],
      lerpProf([[0, 0.022], [0.15, 0.026], [0.75, 0.042], [0.92, 0.03], [1, 0.004]]), 14, 7), Tl, 0, 0, 0, 1, 0.32, 1));
    for (const s of [-1, 1]) leg(b, s < 0 ? 'lBR' : 'lBL', s * 0.035, 0.105, 0.01, 0.013, K, null, (kk, y) => kk.a(G.box(0.03, 0.008, 0.05), K, 0, -y + 0.004, 0.015));
  });
  // 붉은다람쥐(유럽): 적갈색 털, 크림색 배, 귀 끝의 털 뭉치, 몸만 한 복슬 꼬리를 등 위로 말아 올려요
  B.squirrel = () => root((k, b) => {
    const C = '#c65a26', D2 = '#a8461a', Cr = '#f6e4c8';
    k.e(C, 0, 0.13, 0, 0.065, 0.075, 0.095, 0.55).e(Cr, 0, 0.13, 0.04, 0.045, 0.06, 0.05, 0.55);
    for (const s of [-1, 1]) k.e(C, s * 0.045, 0.085, -0.03, 0.035, 0.045, 0.055);   // 뒷다리 허벅지
    joint(b, 'neck', 0, 0.2, 0.06, (n) => {
      n.e(C, 0, 0.03, 0.02, 0.06, 0.058, 0.06).e(Cr, 0, 0.005, 0.06, 0.035, 0.03, 0.03).e(PINK, 0, 0.02, 0.08, 0.012, 0.01, 0.008);
      for (const s of [-1, 1]) {
        const a = -s * 0.25, d = 0.03;   // 귀 끝 털 뭉치: 귀 끝을 감싸며 위로 이어져 솟아요(귀와 같은 축)
        n.a(G.cone(0.02, 0.065, 6), C, s * 0.035, 0.09, 0.0, 1, 1, 0.6, 0, 0, a);
        n.a(G.cone(0.0115, 0.06, 6), D2, s * 0.035 - Math.sin(a) * d, 0.09 + Math.cos(a) * d, 0.0, 1, 1, 0.6, 0, 0, a);
      }
      eyes(n, 0.035, 0.04, 0.05, 0.015);
      blush(n, 0.04, 0.01, 0.05, 0.02);
    });
    for (const s of [-1, 1]) joint(b, s < 0 ? 'wingR' : 'wingL', s * 0.03, 0.15, 0.07, (w) => w.e(C, 0, -0.035, 0.02, 0.014, 0.035, 0.016, 0.4));
    // 꼬리: 마디 없이 하나로 이어진 굵은 털 관. 엉덩이에서 뒤로 뻗었다가 등 위로 솟아 끝이 앞으로 살짝 말려요
    joint(b, 'tail', 0, 0.08, -0.07, (t) => t.a(fluff([[0, 0, 0.01], [0, 0.02, -0.06], [0, 0.08, -0.115], [0, 0.16, -0.12], [0, 0.225, -0.085], [0, 0.255, -0.03], [0, 0.245, 0.01]],
      (u) => (0.024 + 0.046 * Math.sin(Math.min(1, u * 1.7) * Math.PI / 2)) * Math.pow(Math.cos(Math.max(0, u - 0.72) / 0.28 * Math.PI / 2), 0.55), 18), C));   // 끝은 둥글게 오므려 닫아요
    for (const s of [-1, 1]) leg(b, s < 0 ? 'lBR' : 'lBL', s * 0.045, 0.06, -0.01, 0.014, C, null, (kk, y) => kk.e(C, 0, -y + 0.01, 0.025, 0.018, 0.01, 0.04));
  });
  // 오랑우탄: 주황빛 긴 털, 아주 긴 팔(앞다리로 짚고 걸어요), 넓적한 얼굴
  B.orangutan = () => root((k, b) => {
    const C = '#c8622a', D2 = '#a84f20', F = '#e7b48a';
    k.e(C, 0, 0.48, 0, 0.2, 0.23, 0.18, 0.45).e(D2, 0, 0.42, 0.08, 0.13, 0.14, 0.1, 0.45);
    for (let i = 0; i < 6; i++) k.a(G.cone(0.05, 0.14, 4), C, (i % 3 - 1) * 0.1, 0.34, (i < 3 ? 0.05 : -0.08), 1, 1, 1, 0, Math.PI);
    joint(b, 'neck', 0, 0.62, 0.17, (n) => {
      n.e(C, 0, 0.06, 0.04, 0.13, 0.13, 0.12);
      n.e(F, 0, 0.04, 0.13, 0.11, 0.1, 0.04);
      n.e(F, 0, -0.01, 0.16, 0.06, 0.04, 0.04);
      n.a(G.box(0.04, 0.008, 0.01), NOSE, 0, -0.02, 0.2).a(G.ball(0.01, 0), NOSE, 0.015, 0.02, 0.18).a(G.ball(0.01, 0), NOSE, -0.015, 0.02, 0.18);
      eyes(n, 0.042, 0.075, 0.155, 0.022);
      blush(n, 0.07, 0.02, 0.15, 0.035);
    });
    for (const s of [-1, 1]) leg(b, s < 0 ? 'lFR' : 'lFL', s * 0.2, 0.58, 0.12, 0.045, C, null, (kk, y) => { for (let i = 0; i < 3; i++) kk.a(G.cone(0.035, 0.1, 4), C, s * 0.035, -0.12 - i * 0.13, -0.02, 1, 1, 1, 0, 0, s * 2.6); kk.e(F, 0, -y + 0.02, 0.02, 0.045, 0.03, 0.05); });
    for (const s of [-1, 1]) leg(b, s < 0 ? 'lBR' : 'lBL', s * 0.1, 0.3, -0.1, 0.05, C, null, (kk, y) => kk.e(F, 0, -y + 0.02, 0.03, 0.045, 0.025, 0.06));
  });
  // 사슴: 'red'(유럽 붉은사슴·북아메리카, 가지뿔) 'sika'(꽃사슴, 흰 점) / 고라니: 뿔 없이 송곳니가 삐죽, 동그란 큰 귀
  B.deer = (v) => root((k, b) => {
    const wd = v === 'water';
    const C = wd ? '#c8a774' : v === 'sika' ? '#b06b36' : '#a86a3a', Cr = '#f4eadb';
    k.e(C, 0, 0.54, 0, 0.16, 0.16, 0.29).e(Cr, 0, 0.48, -0.02, 0.11, 0.08, 0.2).e(Cr, 0, 0.56, -0.27, 0.07, 0.08, 0.05);
    if (v === 'sika') spots(k, Cr, 0, 0.54, 0, 0.16, 0.16, 0.29, 14, 0.022, 41, 0.35);
    legs4(b, 0.08, 0.19, 0.08, -0.19, 0.46, 0.044, C, '#3b2a20');
    joint(b, 'neck', 0, 0.62, 0.24, (n) => {
      n.e(C, 0, 0, 0, 0.1, 0.1, 0.1);   // 목 뿌리
      n.a(G.cyl(0.055, 0.085, 0.3, 7), C, 0, 0.13, 0.06, 1, 1, 1, 0, 0.42);
      n.e(C, 0, 0.29, 0.14, 0.085, 0.085, 0.1);
      n.e(C, 0, 0.26, 0.25, 0.055, 0.055, 0.07);
      n.e(NOSE, 0, 0.27, 0.31, 0.025, 0.02, 0.016);
      const er = wd ? 0.065 : 0.05;
      for (const s of [-1, 1]) {
        n.e(C, s * 0.09, 0.36, 0.1, 0.03, er, er * 0.8, 0, 0); n.e(PINK, s * 0.096, 0.36, 0.11, 0.01, er * 0.7, er * 0.55);
        if (wd) n.a(G.cone(0.01, 0.06, 4), WHITE, s * 0.025, 0.2, 0.28, 1, 1, 1, 0, Math.PI);   // 고라니 송곳니
        else {
          const ax = s * 0.04;
          n.a(G.cyl(0.012, 0.016, 0.22, 5), '#c9a57a', ax + s * 0.03, 0.46, 0.08, 1, 1, 1, 0, -0.2, -s * 0.35);
          n.a(G.cyl(0.01, 0.012, 0.1, 5), '#c9a57a', ax + s * 0.04, 0.47, 0.15, 1, 1, 1, 0, 0.7, -s * 0.2);
          n.a(G.cyl(0.009, 0.011, 0.1, 5), '#c9a57a', ax + s * 0.1, 0.56, 0.05, 1, 1, 1, 0, 0.3, -s * 0.8);
          n.a(G.cyl(0.008, 0.01, 0.08, 5), '#c9a57a', ax + s * 0.07, 0.6, 0.02, 1, 1, 1, 0, -0.4, -s * 0.1);
        }
      }
      eyes(n, 0.065, 0.32, 0.19, 0.024);
      blush(n, 0.06, 0.26, 0.21, 0.035);
    });
    joint(b, 'tail', 0, 0.6, -0.28, (t) => t.e(wd ? C : Cr, 0, 0.0, -0.03, 0.035, 0.05, 0.03, 0.3));
  });
  // 이베리코 돼지(스페인·포르투갈 지중해성 기후의 참나무 숲 '데에사'): 검회색 몸, 가늘고 긴 다리와 검은 발굽, 긴 주둥이, 앞으로 처진 귀
  B.pig = () => root((k, b) => {
    const C = '#4b444c', D2 = '#353036', Sn = '#7a676d', Hf = '#161315';
    k.e(C, 0, 0.32, -0.01, 0.15, 0.14, 0.26, 0.04).e(D2, 0, 0.42, -0.03, 0.06, 0.05, 0.2, 0.04);   // 몸통과 등줄기 털
    legs4(b, 0.075, 0.15, 0.075, -0.17, 0.25, 0.036, C, Hf);
    joint(b, 'neck', 0, 0.37, 0.2, (n) => {
      n.e(C, 0, -0.01, -0.02, 0.12, 0.12, 0.11);   // 목 뿌리(몸과 이어지게)
      n.e(C, 0, 0.02, 0.08, 0.105, 0.1, 0.11);
      n.a(G.cyl(0.05, 0.068, 0.14, 12), C, 0, -0.005, 0.2, 1, 1, 1, 0, Math.PI / 2 + 0.12);   // 긴 주둥이
      n.a(G.cyl(0.052, 0.052, 0.016, 12), Sn, 0, -0.016, 0.273, 1, 1, 1, 0, Math.PI / 2 + 0.12);   // 코끝 납작한 원판
      for (const s of [-1, 1]) {
        n.e(D2, s * 0.018, -0.018, 0.282, 0.008, 0.012, 0.005);   // 콧구멍
        n.e(C, s * 0.068, 0.105, 0.07, 0.042, 0.012, 0.062, 0.55);   // 앞으로 처진 귀
        n.e('#d8d0d4', s * 0.052, 0.035, 0.16, 0.007, 0.024, 0.024);   // 검은 얼굴에서 눈이 보이도록 밝은 둘레
      }
      eyes(n, 0.056, 0.036, 0.165, 0.018);
      blush(n, 0.072, -0.005, 0.148, 0.026);
    });
    joint(b, 'tail', 0, 0.39, -0.26, (t) => t.a(fluff([[0, 0, 0.02], [0, 0.0, -0.04], [0.02, 0.04, -0.06], [0.03, 0.06, -0.025], [0.01, 0.045, -0.01]], lerpProf([[0, 0.012], [0.8, 0.009], [1, 0.002]]), 14, 8), C));   // 돌돌 말린 꼬리
  });
  // 염소(서아시아·북아프리카 지중해 연안): 크림색 털, 뒤로 휘어진 뿔, 턱수염, 옆으로 뻗은 귀, 위로 선 짧은 꼬리
  B.goat = () => root((k, b) => {
    const C = '#efe5d3', Br = '#b8875a', Hn = '#8f8274', Hf = '#3b3029';
    k.e(C, 0, 0.42, -0.01, 0.13, 0.13, 0.22, 0.03);
    legs4(b, 0.068, 0.14, 0.068, -0.15, 0.34, 0.03, C, Hf);
    joint(b, 'neck', 0, 0.48, 0.17, (n) => {
      n.e(C, 0, 0, 0, 0.085, 0.09, 0.085);   // 목 뿌리
      n.a(G.cyl(0.05, 0.07, 0.2, 12), C, 0, 0.09, 0.04, 1, 1, 1, 0, 0.45);
      n.e(C, 0, 0.2, 0.1, 0.07, 0.07, 0.085, 0.35);
      n.e(C, 0, 0.165, 0.18, 0.045, 0.045, 0.055, 0.5);   // 주둥이
      n.e(Br, 0, 0.17, 0.225, 0.02, 0.016, 0.01);   // 코
      n.a(fluff([[0, 0.12, 0.15], [0, 0.07, 0.15], [0, 0.03, 0.14]], lerpProf([[0, 0.022], [0.5, 0.016], [1, 0.002]]), 10, 8), '#cdb894');   // 턱수염
      for (const s of [-1, 1]) {
        n.a(fluff([[s * 0.03, 0.24, 0.1], [s * 0.04, 0.3, 0.07], [s * 0.05, 0.33, 0.01], [s * 0.06, 0.32, -0.04]], lerpProf([[0, 0.018], [1, 0.004]]), 12, 8), Hn);   // 뒤로 휘는 뿔
        n.e(C, s * 0.085, 0.22, 0.07, 0.05, 0.014, 0.024, 0, 0); n.e(PINK, s * 0.09, 0.218, 0.074, 0.034, 0.006, 0.014);   // 옆으로 뻗은 귀
      }
      eyes(n, 0.05, 0.225, 0.15, 0.019);
      blush(n, 0.05, 0.18, 0.17, 0.026);
    });
    joint(b, 'tail', 0, 0.5, -0.21, (t) => t.e(C, 0, 0.03, -0.01, 0.022, 0.045, 0.02, -0.5));
  });
  // 황새: 흰 몸에 까만 날개 끝, 긴 다리. 'E' 동아시아 황새(검은 부리), 'W' 유럽 홍부리황새(빨간 부리)
  B.stork = (v) => root((k, b) => {
    const W = '#fbfbf7', K = '#25262b', Lg = '#e0453a', Bk = v === 'E' ? '#2a2a30' : '#e5533c';
    k.e(W, 0, 0.66, 0, 0.12, 0.11, 0.21, 0.15).e(K, 0, 0.66, -0.1, 0.13, 0.08, 0.16, 0.2).a(G.box(0.18, 0.03, 0.16), K, 0, 0.64, -0.25, 1, 1, 1, 0, 0.35);
    for (const s of [-1, 1]) leg(b, s < 0 ? 'lBR' : 'lBL', s * 0.04, 0.58, 0, 0.012, Lg, null, (kk, y) => kk.a(G.box(0.05, 0.008, 0.07), Lg, 0, -y + 0.004, 0.02));
    joint(b, 'neck', 0, 0.72, 0.15, (n) => {
      n.a(G.cyl(0.03, 0.045, 0.26, 6), W, 0, 0.12, 0.03, 1, 1, 1, 0, 0.25);
      n.e(W, 0, 0.27, 0.07, 0.055, 0.055, 0.065);
      n.a(G.cone(0.022, 0.24, 5), Bk, 0, 0.25, 0.23, 1, 1, 1, 0, Math.PI / 2 + 0.25);
      if (v === 'E') for (const s of [-1, 1]) n.e('#e05a4a', s * 0.04, 0.285, 0.1, 0.012, 0.02, 0.02);
      eyes(n, 0.045, 0.29, 0.1, 0.014);
    });
  });
  // 순록: 크고 가지 많은 뿔, 하얀 목털 / 무스(말코손바닥사슴): 손바닥처럼 넓은 뿔, 큰 코, 턱 밑 군살
  B.reindeer = () => root((k, b) => {
    const C = '#8b7a68', Cr = '#efe8dc', A = '#d1b48a';
    k.e(C, 0, 0.6, 0, 0.19, 0.19, 0.32).e(Cr, 0, 0.56, -0.3, 0.08, 0.08, 0.05);
    legs4(b, 0.09, 0.21, 0.09, -0.21, 0.5, 0.052, '#6e604f', '#2f2a26', null, C);
    joint(b, 'neck', 0, 0.68, 0.26, (n) => {
      n.e(C, 0, 0, 0, 0.12, 0.12, 0.12);   // 목 뿌리
      n.a(G.cyl(0.07, 0.11, 0.3, 7), C, 0, 0.12, 0.07, 1, 1, 1, 0, 0.5);
      n.e(Cr, 0, 0.02, 0.12, 0.1, 0.12, 0.08);
      n.e(C, 0, 0.27, 0.16, 0.09, 0.09, 0.11).e(Cr, 0, 0.24, 0.28, 0.06, 0.055, 0.07).e(NOSE, 0, 0.25, 0.34, 0.025, 0.02, 0.015);
      for (const s of [-1, 1]) {
        n.e(C, s * 0.09, 0.34, 0.1, 0.025, 0.045, 0.035);
        const seg = [[0.05, 0.38, 0.1, 0.2, -0.3, -0.5], [0.11, 0.52, 0.05, 0.2, -0.6, -0.4], [0.14, 0.65, 0.07, 0.14, 0.4, -0.2], [0.17, 0.6, -0.04, 0.12, -1.1, -0.5], [0.07, 0.46, 0.2, 0.12, 1.1, 0.2], [0.1, 0.72, 0.13, 0.1, 0.6, 0.3]];
        for (const [x, y, z, l, rx, rz] of seg) n.a(G.cyl(0.011, 0.015, l, 5), A, s * x, y, z, 1, 1, 1, 0, rx, s * rz);
      }
      eyes(n, 0.075, 0.31, 0.21, 0.025);
      blush(n, 0.07, 0.25, 0.23, 0.035);
    });
    tail(b, 0, 0.64, -0.31, 0.08, 0.025, Cr, null, 0.6);
  });
  B.moose = () => root((k, b) => {
    const C = '#4f3a2a', Lg = '#9c938a', A = '#c9ad85';
    k.e(C, 0, 0.84, 0, 0.21, 0.23, 0.38).e(C, 0, 0.98, 0.17, 0.18, 0.15, 0.18);
    legs4(b, 0.1, 0.25, 0.1, -0.25, 0.76, 0.058, Lg, '#3a332d', null, C);
    joint(b, 'neck', 0, 0.92, 0.33, (n) => {
      n.e(C, 0, 0, 0, 0.13, 0.13, 0.13);   // 목 뿌리
      n.a(G.cyl(0.09, 0.12, 0.25, 7), C, 0, 0.02, 0.1, 1, 1, 1, 0, 1.0);
      n.e(C, 0, 0.05, 0.25, 0.1, 0.1, 0.13).e('#6a4e38', 0, -0.0, 0.42, 0.085, 0.09, 0.11).e(NOSE, 0, 0.0, 0.52, 0.04, 0.03, 0.02);
      n.e(C, 0, -0.12, 0.24, 0.03, 0.08, 0.03);
      for (const s of [-1, 1]) {
        n.e(C, s * 0.1, 0.12, 0.18, 0.025, 0.05, 0.03);
        n.e(A, s * 0.26, 0.23, 0.17, 0.17, 0.025, 0.11, 0, 0);
        for (let i = 0; i < 4; i++) n.a(G.cone(0.02, 0.09, 4), A, s * (0.18 + i * 0.07), 0.27, 0.27 - i * 0.03, 1, 1, 1, 0, 0, -s * 0.3);
        n.a(G.cyl(0.02, 0.025, 0.12, 5), A, s * 0.1, 0.19, 0.17, 1, 1, 1, 0, 0, -s * 1.2);
      }
      eyes(n, 0.085, 0.1, 0.32, 0.026);
      blush(n, 0.085, 0.02, 0.35, 0.04);
    });
    tail(b, 0, 0.86, -0.37, 0.07, 0.025, C, null, 0.6);
  });
  // 곰: 'brown' 불곰(어깨 혹), 'polar' 북극곰(크림색, 작은 귀)
  B.bear = (v) => root((k, b) => {
    const P = v === 'polar', C = P ? '#f4f0e4' : '#7c4f2d', M = P ? '#e9e1cc' : '#c49a6c';
    k.e(C, 0, 0.55, -0.02, 0.27, 0.26, 0.4);
    if (!P) k.e(C, 0, 0.7, 0.18, 0.2, 0.16, 0.16);
    legs4(b, 0.15, 0.22, 0.15, -0.25, 0.4, 0.085, C, null, (kk, y) => kk.e(C, 0, -y + 0.03, 0.03, 0.095, 0.045, 0.11));
    joint(b, 'neck', 0, P ? 0.62 : 0.66, 0.34, (n) => {
      if (P) n.a(G.cyl(0.13, 0.17, 0.2, 7), C, 0, 0.0, 0.06, 1, 1, 1, 0, 1.2);
      const z0 = P ? 0.18 : 0.08;
      n.e(C, 0, 0.02, z0, 0.17, 0.16, 0.16).e(M, 0, -0.03, z0 + 0.13, 0.08, 0.07, 0.08).e(NOSE, 0, -0.0, z0 + 0.21, 0.035, 0.025, 0.02);
      const er = P ? 0.035 : 0.055;
      for (const s of [-1, 1]) { n.e(C, s * 0.11, 0.14, z0 - 0.03, er, er, er * 0.6); n.e(P ? '#d9cfbf' : '#5b3920', s * 0.11, 0.14, z0 - 0.01, er * 0.6, er * 0.6, er * 0.3); }
      eyes(n, 0.07, 0.06, z0 + 0.11, 0.023);
      blush(n, 0.1, -0.01, z0 + 0.1, 0.045);
    });
    tail(b, 0, 0.6, -0.42, 0.05, 0.04, C, null, 1.0);
  });
  // 펭귄: 'emp' 황제펭귄(귀 쪽 노란 무늬), 'chick' 회색 솜털 새끼
  B.penguin = (v) => root((k, b) => {
    const ch = v === 'chick';
    const K = ch ? '#8e959c' : '#24262e', W = ch ? '#c9ced3' : '#fbfbf8';
    k.e(K, 0, 0.3, 0, 0.16, 0.26, 0.15).e(W, 0, 0.27, 0.05, 0.13, 0.21, 0.12);
    if (!ch) k.e('#fff1c2', 0, 0.42, 0.1, 0.1, 0.07, 0.07);
    joint(b, 'neck', 0, 0.5, 0.0, (n) => {
      n.e(ch ? '#2a2c33' : K, 0, 0.07, 0.0, 0.11, 0.1, 0.1);
      if (ch) n.e(WHITE, 0, 0.06, 0.06, 0.08, 0.06, 0.05);
      else for (const s of [-1, 1]) n.e('#ffc533', s * 0.085, 0.03, 0.0, 0.025, 0.05, 0.03);
      n.a(G.cone(0.025, 0.11, 5), ch ? '#3a3a40' : K, 0, 0.05, 0.13, 1, 1, 1, 0, Math.PI / 2 + 0.2);
      if (!ch) n.e('#ff9d3b', 0, 0.04, 0.13, 0.02, 0.012, 0.035);
      eyes(n, 0.05, 0.09, 0.08, 0.02);
      blush(n, 0.06, 0.05, 0.08, 0.035);
    });
    for (const s of [-1, 1]) joint(b, s < 0 ? 'wingR' : 'wingL', s * 0.15, 0.38, 0, (w) => w.e(K, s * 0.01, -0.1, 0, 0.025, 0.13, 0.06));
    for (const s of [-1, 1]) joint(b, s < 0 ? 'lBR' : 'lBL', s * 0.06, 0.05, 0.03, (f) => f.e(ch ? '#55585e' : '#f0902f', 0, -0.03, 0.03, 0.045, 0.02, 0.06));
  });
  // 바다표범: 통통한 회색 몸, 앞지느러미, 수염
  B.seal = () => root((k, b) => {
    const C = '#8d9aa6', Lt = '#c6d0d8', S = '#6c7884';
    k.e(C, 0, 0.17, 0, 0.19, 0.16, 0.42).e(Lt, 0, 0.12, 0.05, 0.14, 0.1, 0.3);
    spots(k, S, 0, 0.17, 0, 0.19, 0.16, 0.42, 10, 0.02, 77, 0.3);
    k.a(G.cone(0.08, 0.15, 4), C, 0.05, 0.1, -0.47, 1, 1, 0.3, 0.3, -Math.PI / 2).a(G.cone(0.08, 0.15, 4), C, -0.05, 0.1, -0.47, 1, 1, 0.3, -0.3, -Math.PI / 2);
    joint(b, 'neck', 0, 0.24, 0.3, (n) => {
      n.e(C, 0, 0.06, 0.08, 0.14, 0.13, 0.14).e(Lt, 0, 0.03, 0.18, 0.07, 0.055, 0.06).e(NOSE, 0, 0.06, 0.235, 0.025, 0.018, 0.012);
      for (const s of [-1, 1]) for (let i = 0; i < 2; i++) n.a(G.box(0.12, 0.005, 0.005), '#eef2f5', s * 0.08, 0.025 + i * 0.02, 0.2, 1, 1, 1, s * 0.3, 0, s * (i ? 0.15 : -0.1));
      eyes(n, 0.065, 0.1, 0.17, 0.032);
      blush(n, 0.085, 0.04, 0.17, 0.04);
    });
    for (const s of [-1, 1]) joint(b, s < 0 ? 'wingR' : 'wingL', s * 0.15, 0.1, 0.15, (w) => w.e(C, s * 0.04, -0.06, 0.02, 0.07, 0.025, 0.05, 0, 0));
  });
  // 라마(흰색, 바나나처럼 긴 귀) / 알파카('alpaca': 갈색, 복슬복슬, 머리 위 털뭉치)
  B.llama = (v) => root((k, b) => {
    const al = v === 'alpaca', C = al ? '#b8875b' : '#f3ead8', Cd = al ? '#a27448' : '#e6dac2';
    k.a(G.ball(1, al ? 2 : 1), C, 0, 0.66, 0, 0.23, 0.22, 0.33);
    if (al) for (let i = 0; i < 8; i++) k.e(Cd, Math.cos(i) * 0.18, 0.68 + Math.sin(i * 2.3) * 0.1, Math.sin(i) * 0.25, 0.08, 0.08, 0.08);
    legs4(b, 0.1, 0.2, 0.1, -0.2, 0.54, 0.058, C, '#4a3a30', (kk, y) => kk.e(Cd, 0, -y * 0.3, 0, 0.055, 0.1, 0.055));
    joint(b, 'neck', 0, 0.76, 0.25, (n) => {
      n.e(C, 0, 0, 0, 0.1, 0.1, 0.1);   // 목 뿌리
      const L = al ? 0.34 : 0.45;
      n.a(G.cyl(0.07, 0.09, L, 7), C, 0, L / 2, 0.03, 1, 1, 1, 0, 0.08);
      n.e(C, 0, L + 0.05, 0.08, 0.1, 0.1, 0.12).e(Cd, 0, L + 0.03, 0.18, 0.065, 0.06, 0.07).e(NOSE, 0, L + 0.03, 0.24, 0.02, 0.015, 0.01);
      if (al) n.e(Cd, 0, L + 0.15, 0.06, 0.1, 0.08, 0.1, 0, 2);
      for (const s of [-1, 1]) n.a(G.cone(0.03, al ? 0.1 : 0.18, 5), C, s * 0.06, L + (al ? 0.17 : 0.21), 0.04, 1, 1, 0.6, 0, -0.15, -s * 0.18);
      eyes(n, 0.07, L + 0.09, 0.14, 0.026);
      blush(n, 0.07, L + 0.03, 0.16, 0.04);
    });
    tail(b, 0, 0.74, -0.33, 0.1, 0.04, C, null, 1.2);
  });
  // 야크: 땅까지 늘어진 검은 털 치마, 위로 휜 흰 뿔, 어깨 혹
  B.yak = () => root((k, b) => {
    const C = '#3b302b', Cd = '#2c2420', Wh = '#eee6d8';
    k.e(C, 0, 0.62, 0, 0.27, 0.25, 0.4).e(C, 0, 0.8, 0.15, 0.2, 0.15, 0.18);
    k.a(G.cyl(0.27, 0.33, 0.25, 9), Cd, 0, 0.42, 0, 1, 1, 1.45);
    legs4(b, 0.13, 0.22, 0.13, -0.22, 0.45, 0.06, C, '#1f1a18');
    joint(b, 'neck', 0, 0.68, 0.38, (n) => {
      n.e(C, 0, -0.02, 0.08, 0.15, 0.15, 0.15).e(Wh, 0, -0.04, 0.2, 0.08, 0.07, 0.06).e(NOSE, 0, -0.04, 0.26, 0.03, 0.02, 0.012);
      n.a(G.cone(0.13, 0.2, 7), Cd, 0, -0.17, 0.04, 1, 1, 1, 0, Math.PI);
      n.e(Cd, 0, 0.12, 0.05, 0.12, 0.06, 0.1);
      for (const s of [-1, 1]) {
        n.a(G.cone(0.03, 0.16, 5), Wh, s * 0.17, 0.11, 0.05, 1, 1, 1, 0, -0.2, -s * 1.0);
        n.a(G.cone(0.02, 0.1, 5), Wh, s * 0.24, 0.2, 0.04, 1, 1, 1, 0, -0.3, -s * 0.15);
        n.e(C, s * 0.15, 0.03, 0.0, 0.05, 0.025, 0.035);
      }
      eyes(n, 0.085, 0.04, 0.16, 0.025);
      blush(n, 0.09, -0.02, 0.17, 0.04);
    });
    tail(b, 0, 0.66, -0.39, 0.3, 0.035, Cd, Cd, 0.35);
  });
  // 캥거루: 큰 뒷다리와 굵은 꼬리로 껑충, 주머니 속 아기(조이)
  B.kangaroo = (v) => root((k, b) => {
    const C = '#c08a5c', Cr = '#efd9bd';
    k.e(C, 0, 0.58, -0.02, 0.15, 0.24, 0.15, 0.45).e(Cr, 0, 0.52, 0.07, 0.1, 0.17, 0.08, 0.45);
    if (v !== 'joey') { k.e(Cr, 0, 0.44, 0.14, 0.08, 0.05, 0.05); k.e(C, 0, 0.5, 0.17, 0.04, 0.04, 0.04); k.a(G.cone(0.012, 0.05, 4), C, 0.02, 0.55, 0.16).a(G.cone(0.012, 0.05, 4), C, -0.02, 0.55, 0.16); k.a(G.ball(0.008, 0), EYE, 0.018, 0.51, 0.2).a(G.ball(0.008, 0), EYE, -0.018, 0.51, 0.2); }
    joint(b, 'neck', 0, 0.78, 0.14, (n) => {
      n.e(C, 0, 0.06, 0.03, 0.085, 0.085, 0.09).e(Cr, 0, 0.03, 0.12, 0.05, 0.045, 0.06).e(NOSE, 0, 0.04, 0.17, 0.02, 0.015, 0.012);
      for (const s of [-1, 1]) { n.a(G.cone(0.035, 0.15, 5), C, s * 0.045, 0.19, -0.0, 1, 1, 0.5, 0, -0.15, -s * 0.15); n.a(G.cone(0.022, 0.11, 5), PINK, s * 0.045, 0.18, 0.008, 1, 1, 0.3, 0, -0.15, -s * 0.15); }
      eyes(n, 0.05, 0.09, 0.08, 0.02);
      blush(n, 0.05, 0.04, 0.09, 0.03);
    });
    for (const s of [-1, 1]) joint(b, s < 0 ? 'wingR' : 'wingL', s * 0.09, 0.66, 0.12, (w) => w.a(G.cyl(0.018, 0.022, 0.14, 5), C, 0, -0.06, 0.03, 1, 1, 1, 0, -0.5));
    for (const s of [-1, 1]) joint(b, s < 0 ? 'lBR' : 'lBL', s * 0.1, 0.38, -0.02, (l) => { l.e(C, 0, -0.08, 0.02, 0.07, 0.13, 0.09, 0.3); l.a(G.box(0.05, 0.04, 0.22), C, 0, -0.36, 0.06); l.a(G.cyl(0.03, 0.035, 0.2, 5), C, 0, -0.24, -0.02, 1, 1, 1, 0, -0.3); });
    joint(b, 'tail', 0, 0.42, -0.12, (t) => t.a(G.cone(0.06, 0.6, 6), C, 0, -0.24, -0.25, 1, 1, 1, 0, -2.3));
  });
  // 코알라: 유칼립투스 줄기를 끌어안고 앉아 있어요. 큰 복슬 귀와 까만 코
  B.koala = () => root((k, b) => {
    const C = '#a3a8ad', Cr = '#eef0f1', Tr = '#b8ab98', Lf = '#7fb39a';
    k.a(G.cyl(0.07, 0.09, 1.6, 7), Tr, 0, 0.8, -0.1).e(Lf, 0, 1.62, -0.1, 0.32, 0.18, 0.3).e(Lf, 0.18, 1.5, 0.05, 0.2, 0.12, 0.18).e('#6aa58c', -0.17, 1.52, -0.18, 0.2, 0.12, 0.18);
    k.e(C, 0, 0.55, 0.0, 0.13, 0.17, 0.12).e(Cr, 0, 0.5, 0.08, 0.08, 0.11, 0.05);
    for (const s of [-1, 1]) { k.a(G.cyl(0.035, 0.035, 0.18, 5), C, s * 0.08, 0.64, -0.04, 1, 1, 1, 0, 1.3, -s * 0.4); k.e(C, s * 0.08, 0.4, -0.01, 0.05, 0.07, 0.05, 0.6); }
    joint(b, 'neck', 0, 0.72, 0.02, (n) => {
      n.e(C, 0, 0.06, 0.04, 0.13, 0.11, 0.11);
      for (const s of [-1, 1]) { n.e(C, s * 0.13, 0.13, 0.0, 0.07, 0.07, 0.035); n.e(Cr, s * 0.135, 0.13, 0.02, 0.05, 0.05, 0.02); }
      n.e(NOSE, 0, 0.04, 0.15, 0.035, 0.045, 0.03);
      eyes(n, 0.06, 0.09, 0.12, 0.018);
      blush(n, 0.08, 0.03, 0.12, 0.035);
    });
  });
  // 고래: 바다 위로 떠올라 물을 뿜고, 꼬리를 들며 잠수해요
  B.whale = () => root((k, b) => {
    const C = '#4f6f92', Bl = '#dfe9f2';
    k.e(C, 0, 0, 0, 0.85, 0.65, 2.0).e(Bl, 0, -0.2, 0.35, 0.65, 0.42, 1.55);
    for (let i = -2; i <= 2; i++) k.a(G.box(0.03, 0.02, 1.0), '#b8c9d8', i * 0.13, -0.58, 0.6);
    k.a(G.cone(0.12, 0.35, 4), C, 0, 0.62, -0.7, 1, 1, 1, 0, -0.5);
    for (const s of [-1, 1]) k.e(C, s * 0.85, -0.25, 0.6, 0.45, 0.06, 0.2, 0, 0);
    eyes(k, 0.7, 0.05, 1.05, 0.08);
    blush(k, 0.72, -0.1, 1.15, 0.16);
    joint(b, 'tail', 0, 0.0, -1.8, (t) => { t.a(G.cyl(0.16, 0.38, 0.9, 7), C, 0, 0, -0.35, 1, 1, 1, 0, Math.PI / 2); for (const s of [-1, 1]) t.e(C, s * 0.42, 0, -0.85, 0.48, 0.07, 0.22, 0, 0); });
  });

  // ------------------------------------------------------------ 종류별 성질
  // gait: walk(네 발) hop(깡충) waddle(뒤뚱) flop(배로 밀기) sit(제자리)
  const SP = {
    giraffe: { ko: '기린', gait: 'walk', spd: 1.1, step: 2.2, amp: 0.35, herd: [2, 3], flee: 4.5, graze: 0.25, sc: 1.0 },
    zebra: { ko: '얼룩말', gait: 'walk', spd: 1.3, step: 4.0, amp: 0.45, herd: [3, 4], flee: 4, graze: 1.1, sc: 1.0 },
    elephant: { ko: '코끼리', gait: 'walk', spd: 0.9, step: 3.0, amp: 0.3, herd: [2, 3], flee: 3.2, graze: 0.25, sc: 1.05 },
    camel: { ko: '낙타', gait: 'walk', spd: 1.0, step: 2.6, amp: 0.35, herd: [2, 3], flee: 3.5, graze: 0.8, sc: 1.0 },
    fennec: { ko: '사막여우', gait: 'walk', spd: 1.8, step: 12, amp: 0.6, herd: [1, 2], flee: 4.5, graze: 0.5, sc: 1.25 },
    jaguar: { ko: '재규어', gait: 'walk', spd: 1.1, step: 5.0, amp: 0.45, herd: [1, 1], flee: 4, graze: 0.2, sc: 1.1 },
    toucan: { ko: '큰부리새', gait: 'hop', spd: 1.0, step: 9, amp: 0.3, hop: 0.12, herd: [1, 2], flee: 3.5, graze: 0.3, sc: 1.4 },
    orangutan: { ko: '오랑우탄', gait: 'walk', spd: 0.7, step: 4.5, amp: 0.5, herd: [1, 2], flee: 3.5, graze: 0.3, sc: 1.15 },
    pig: { ko: '이베리코 돼지', gait: 'walk', spd: 1.2, step: 5.6, amp: 0.4, herd: [2, 4], flee: 4.5, graze: 1.3, sc: 1.0 },
    goat: { ko: '염소', gait: 'walk', spd: 1.3, step: 5.4, amp: 0.4, herd: [2, 4], flee: 4.5, graze: 1.2, sc: 1.0 },
    deer: { ko: '사슴', gait: 'walk', spd: 1.4, step: 5.0, amp: 0.45, herd: [2, 3], flee: 5, graze: 1.0, sc: 1.0 },
    squirrel: { ko: '다람쥐', gait: 'hop', spd: 1.4, step: 9, amp: 0.4, hop: 0.1, herd: [1, 2], flee: 4, graze: 0.4, sc: 1.6 },
    magpie: { ko: '까치', gait: 'hop', spd: 1.1, step: 10, amp: 0.3, hop: 0.09, herd: [1, 3], flee: 3.5, graze: 0.5, sc: 1.5 },
    stork: { ko: '황새', gait: 'walk', spd: 0.7, step: 6.0, amp: 0.45, herd: [1, 2], flee: 4, graze: 1.0, sc: 1.0 },
    reindeer: { ko: '순록', gait: 'walk', spd: 1.3, step: 4.4, amp: 0.45, herd: [3, 4], flee: 4.5, graze: 1.1, sc: 1.0 },
    moose: { ko: '무스', gait: 'walk', spd: 1.0, step: 3.0, amp: 0.38, herd: [1, 1], flee: 4, graze: 0.9, sc: 1.0 },
    bear: { ko: '불곰', gait: 'walk', spd: 0.9, step: 5.0, amp: 0.45, herd: [1, 1], flee: 4, graze: 0.5, sc: 1.0 },
    polar: { ko: '북극곰', gait: 'walk', spd: 0.9, step: 5.0, amp: 0.45, herd: [1, 2], flee: 4, graze: 0.5, sc: 1.05, model: 'bear', v: 'polar' },
    penguin: { ko: '펭귄', gait: 'waddle', spd: 0.5, step: 13, amp: 0.4, herd: [3, 5], flee: 3, graze: 0.3, sc: 1.4, kid: 'chick' },
    seal: { ko: '바다표범', gait: 'flop', spd: 0.5, step: 7, amp: 0.3, herd: [1, 2], flee: 3, graze: -0.3, sc: 1.1 },
    llama: { ko: '라마', gait: 'walk', spd: 1.1, step: 4.4, amp: 0.4, herd: [2, 3], flee: 4, graze: 1.0, sc: 1.0 },
    yak: { ko: '야크', gait: 'walk', spd: 0.8, step: 4.0, amp: 0.35, herd: [2, 3], flee: 3.5, graze: 0.8, sc: 1.05 },
    kangaroo: { ko: '캥거루', gait: 'hop', spd: 1.6, step: 5.5, amp: 0.6, hop: 0.28, herd: [2, 3], flee: 5, graze: 0.7, sc: 1.1, kid: 'joey' },
    koala: { ko: '코알라', gait: 'sit', spd: 0, step: 0, amp: 0, herd: [1, 1], flee: 0, graze: 0.15, sc: 1.0 },
    whale: { ko: '고래', gait: 'swim', spd: 1.0, step: 0, amp: 0, herd: [1, 1], flee: 0, graze: 0, sc: 1.0 }
  };
  const BIG = 1.25;   // 캐릭터 곁에서 잘 보이도록 실제 비율보다 조금 크게(귀엽게) 그려요
  const tmpl = {};
  // 살갗 만들기는 시간이 조금 걸려서, 게임을 시작하기 전(시작 화면)부터 한 종씩 틈틈이 미리 만들어 둬요
  // (처음 나타날 때 화면이 잠깐 멈추지 않게)
  const WARM = Object.keys(SP).map((k) => [k]).concat([['deer', 'red'], ['deer', 'water'], ['deer', 'sika'], ['elephant', 'asia'], ['camel', 1], ['camel', 2], ['llama', 'alpaca'], ['stork', 'E'], ['stork', 'W'], ['penguin', 'emp'], ['penguin', 'chick'], ['kangaroo', 'joey'], ['bear', 'brown']]);
  const warm = () => { const w = WARM.shift(); if (!w) return; try { model(w[0], w[1]); } catch (e) { /* 없는 변형은 건너뜀 */ } (window.requestIdleCallback || setTimeout)(() => setTimeout(warm, 120)); };
  setTimeout(warm, 300);
  function model(key, v) {
    const s = SP[key], id = (s.model || key) + '|' + (v ?? s.v ?? '');
    if (!tmpl[id]) tmpl[id] = B[s.model || key](v ?? s.v);
    return tmpl[id].clone();
  }

  // ------------------------------------------------------------ 어디에 어떤 동물이 사나
  // 기후(14가지)와 대륙으로 정해요. [종류, 모양 변형]
  function habitat(lat, lon, code, cont, country, coast) {
    const am = cont === 'namerica' || cont === 'samerica', korea = country === 'South Korea' || country === 'North Korea';
    const pol = coast ? [['seal']] : [];
    switch (code) {
      case 'Af': case 'Am':
        if (am) return [['toucan'], ['jaguar']];
        if (cont === 'asia') return lon > 95 && lon < 119.5 && lat > -6 && lat < 7.5 ? [['orangutan'], ['orangutan'], ['elephant', 'asia']] : [['elephant', 'asia']];
        if (cont === 'africa') return [['elephant']];
        return [];
      case 'Aw':
        if (cont === 'africa') return [['giraffe'], ['zebra'], ['elephant']];
        if (am) return [['toucan'], ['jaguar']];
        if (cont === 'asia') return [['elephant', 'asia']];
        if (cont === 'oceania' && country === 'Australia') return [['kangaroo']];
        return [];
      case 'BW': case 'BS':
        if (cont === 'africa') return lat > 8 ? [['camel', 1], ['fennec']] : [['giraffe'], ['zebra']];
        if (cont === 'asia') return lon < 62 ? [['camel', 1]] : [['camel', 2]];
        if (cont === 'oceania') return country === 'Australia' ? [['kangaroo']] : [];
        if (cont === 'samerica') return [['llama']];
        if (cont === 'namerica') return [['deer', 'red']];
        if (cont === 'europe') return [['squirrel']];
        return [];
      case 'Cs': case 'Cfb': case 'Cfa': case 'Cw':
        if (cont === 'asia') {
          if (country === 'Japan') return [['deer', 'sika'], ['stork', 'E']];
          if (korea) return [['deer', 'water'], ['magpie']];   // 한국은 고라니·까치
          if (lon > 100 && lat > 20) return [['deer', 'water'], ['stork', 'E']];
          if (lon > 68) return [['elephant', 'asia']];
          if (code === 'Cs') return [['goat'], ['deer', 'red']];   // 서아시아 지중해성 기후: 염소
          return [['deer', 'red'], ['stork', 'W']];
        }
        if (cont === 'europe') return code === 'Cs' ? [['pig'], ['deer', 'red'], ['squirrel']] : [['deer', 'red'], ['squirrel']];   // 유럽은 붉은사슴·붉은다람쥐, 지중해성 기후엔 이베리코 돼지도
        if (cont === 'namerica') return [['deer', 'red']];
        if (cont === 'samerica') return lat > -30 ? [['toucan']] : [['llama']];
        if (cont === 'africa') return code === 'Cs' && lat > 0 ? [['goat']] : [['zebra'], ['stork', 'W']];   // 북아프리카 지중해 연안은 염소, 남아프리카 케이프는 얼룩말·황새(겨울을 나러 와요)
        if (country === 'Australia') return lon > 140 && code !== 'Cs' ? [['kangaroo'], ['koala']] : [['kangaroo']];
        return [];
      case 'Dw': case 'Df':
        if (korea) return [['deer', 'water'], ['magpie']];   // 한반도: 고라니·까치
        if (cont === 'asia' && lat < 44 && lon > 115) return [['deer', 'water'], ['stork', 'E']];   // 중국 동북부: 고라니·황새
        if (cont === 'namerica') return lat > 55 ? [['moose'], ['bear', 'brown'], ['reindeer']] : [['moose'], ['bear', 'brown']];
        return lat > 58 ? [['reindeer'], ['moose'], ['bear', 'brown']] : [['moose'], ['bear', 'brown'], ['deer', 'red']];
      case 'ET':
        if (lat < 0) return [['penguin', 'emp'], ...pol];
        return lat > 62 && coast ? [['reindeer'], ['polar'], ...pol] : [['reindeer']];
      case 'EF':
        if (lat < 0) return [['penguin', 'emp'], ...pol];
        return [['polar'], ...pol];
      case 'H':
        if (cont === 'samerica') return [['llama'], ['llama', 'alpaca']];
        if (cont === 'asia') return [['yak']];
        return [];
    }
    return [];
  }

  // ------------------------------------------------------------ 무리 만들기·움직이기
  const MAX = LOW ? 5 : 6;            // 한 번에 땅 위에 있는 동물 수(휴대폰은 더 적게)
  const NEAR = 9, FAR = 15, GONE = 24, GONE_MAX = 45; // 나타나는 거리, 사라지는 거리(게임 단위, 1° ≈ 3.5)
  const herds = [], all = [];
  const east = new V3(), north = new V3(), tv = new V3(), tv2 = new V3(), tv3 = new V3();
  let spawnT = 0.5, whale = null, whaleT = 6;
  function basis(d) { east.set(0, 1, 0).cross(d); if (east.lengthSq() < 1e-8) east.set(1, 0, 0); east.normalize(); north.crossVectors(d, east); }
  // d 에서 동쪽 ex, 북쪽 nz 단위만큼 떨어진 곳
  function offset(d, ex, nz, out) { basis(d); return out.copy(d).addScaledVector(east, ex / R).addScaledVector(north, nz / R).normalize(); }
  const dLat = (v) => Math.asin(Math.max(-1, Math.min(1, v.y))) / (Math.PI / 180), dLon = (v) => Math.atan2(v.x, v.z) / (Math.PI / 180);
  const rnd = Math.random, rIn = (a, b) => a + rnd() * (b - a);

  // 화면(카메라 시야)에 보이는 자리인지: 생기고 없어지는 건 보이지 않는 곳에서만 해요
  const frus = new THREE.Frustum(), fm = new THREE.Matrix4(), sph = new THREE.Sphere(new V3(), 2.2);
  let camRef = null;
  function seen(d) {
    if (!camRef) return false;
    sph.center.copy(d).multiplyScalar(R + Math.max(0, D.groundH(dLat(d), dLon(d))) + 0.8);
    return frus.intersectsSphere(sph) && sph.center.distanceTo(camRef.position) < 60;
  }
  function bind(g) {
    const j = {}; g.traverse((o) => { if (o.name) j[o.name] = o; }); return j;
  }
  const a0s = (key, scale) => SP[key].sc * scale * (key === 'whale' ? 1 : BIG);
  function addAnimal(h, key, v, pos, scale) {
    const s = SP[key], g = model(key, v);
    const fw = tv3.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5); fw.addScaledVector(pos, -pos.dot(fw));
    if (fw.lengthSq() < 1e-6) basis(pos), fw.copy(east);
    const a = { g, sp: s, key, pos: pos.clone(), fw: fw.clone().normalize(), v: 0, ph: rnd() * 6, amp: 0, j: bind(g), s: s.sc * scale * (key === 'whale' ? 1 : BIG), pop: 1, dying: 0, seed: rnd() * 10, off: [rIn(-1.2, 1.2), rIn(-1.2, 1.2)], gz: rnd() * 6, h };
    g.scale.setScalar(a0s(key, scale));
    orient(a, 0);
    scene.add(g); all.push(a); h.members.push(a);
    return a;
  }
  function trySpawn(ctx) {
    const land = all.filter((a) => a.key !== 'whale').length;
    if (land >= MAX || herds.length >= 3) return;
    const P = ctx.P; let F = new V3().copy(ctx.camF).addScaledVector(P, -P.dot(ctx.camF));
    if (F.lengthSq() < 1e-6) { basis(P); F.copy(north); } F.normalize();
    const Rt = new V3().crossVectors(F, P);
    for (let tries = 0; tries < 8; tries++) {
      // 화면에 보이지 않는 곳(옆·뒤·언덕 너머)에서 생겨나 걸어 들어와요. 갑자기 눈앞에 쑥 나타나지 않게
      const ang = (rnd() < 0.5 ? -1 : 1) * rIn(0.65, 1.9), dist = rIn(NEAR, FAR);   // 시야 바로 바깥(옆 앞쪽)
      const d = new V3().copy(P).addScaledVector(F, Math.cos(ang) * dist / R).addScaledVector(Rt, Math.sin(ang) * dist / R).normalize();
      if (!D.landOK(d)) continue;
      if (herds.some((h) => h.c.distanceTo(d) * R < 6)) continue;
      if (seen(d)) continue;
      const lat = dLat(d), lon = dLon(d), info = D.place(lat, lon);
      const opts = habitat(lat, lon, info.code, info.cont, info.country, D.nearSea(lat, lon));
      if (!opts.length) continue;
      const [key, v] = opts[Math.floor(rnd() * opts.length)], s = SP[key];
      const n = Math.min(MAX - land, s.herd[0] + Math.floor(rnd() * (s.herd[1] - s.herd[0] + 1)));
      if (n <= 0) return;
      const h = { key, c: d.clone(), tgt: d.clone(), t: rIn(2, 5), flee: 0, members: [] };
      for (let i = 0; i < n; i++) {
        const p = i ? offset(d, rIn(-1.6, 1.6), rIn(-1.6, 1.6), new V3()) : d.clone();
        if (i && (!D.landOK(p) || seen(p))) continue;
        // 무리에는 가끔 새끼가 섞여 있어요(펭귄은 회색 솜털 새끼, 캥거루는 주머니가 빈 어른 + 작은 새끼)
        const kid = i > 0 && s.herd[1] > 1 && rnd() < 0.35;
        const vv = kid && s.kid ? s.kid : v;
        addAnimal(h, key, vv, p, kid ? (key === 'penguin' ? 0.62 : 0.6) : rIn(0.92, 1.08));
      }
      if (h.members.length) {
        herds.push(h);
        // 처음엔 캐릭터 쪽으로 몇 걸음 걸어와서 자연스럽게 화면에 들어와요
        const gp = tv3.copy(P).addScaledVector(F, rIn(2, 6) / R).normalize();   // 캐릭터 앞쪽을 향해
        tv.copy(gp).sub(d); tv.addScaledVector(d, -d.dot(tv));
        if (tv.lengthSq() > 1e-12) { const tg = tv2.copy(d).addScaledVector(tv.normalize(), rIn(4.5, 7) / R).normalize(); if (D.landOK(tg)) { h.tgt.copy(tg); h.t = rIn(7, 11); } }
      }
      return;
    }
  }
  function remove(a) {
    scene.remove(a.g);
    all.splice(all.indexOf(a), 1);
    const h = a.h; h.members.splice(h.members.indexOf(a), 1);
    if (!h.members.length && herds.includes(h)) herds.splice(herds.indexOf(h), 1);
  }
  function clear() { while (all.length) remove(all[0]); whale = null; }

  // 구 위에서 앞쪽으로 dist 만큼 이동(캐릭터와 같은 방식)
  function advance(a, dist) {
    const t = dist / R, c = Math.cos(t), s = Math.sin(t);
    tv.copy(a.pos).multiplyScalar(c).addScaledVector(a.fw, s);
    a.fw.multiplyScalar(c).addScaledVector(a.pos, -s);
    a.pos.copy(tv).normalize();
    a.fw.addScaledVector(a.pos, -a.pos.dot(a.fw)).normalize();
  }
  function orient(a, lift) {
    const h = D.groundH(dLat(a.pos), dLon(a.pos));
    a.g.position.copy(a.pos).multiplyScalar(R + h + lift);
    tv.crossVectors(a.pos, a.fw);
    a.g.quaternion.setFromRotationMatrix(M4.makeBasis(tv, a.pos, a.fw));
  }
  const M4 = new THREE.Matrix4();
  const lerp = (x, y, k) => x + (y - x) * k;

  function updateHerd(h, dt, ctx) {
    h.c.set(0, 0, 0); for (const a of h.members) h.c.add(a.pos); h.c.normalize();
    // 캐릭터가 다가오면 반대쪽으로 살짝 달아나요
    let near = null;
    for (const a of h.members) if (a.sp.flee && a.g.position.distanceTo(ctx.ply) < a.sp.flee * (a.s > 0.8 ? 1 : 0.8)) near = a;
    if (near) {
      tv.copy(h.c).sub(ctx.P); tv.addScaledVector(h.c, -h.c.dot(tv));
      if (tv.lengthSq() < 1e-12) { basis(h.c); tv.copy(east); }
      tv.normalize();
      const tg = tv2.copy(h.c).addScaledVector(tv, 6 / R).normalize();
      if (D.landOK(tg)) { h.tgt.copy(tg); h.flee = 2.2; h.t = rIn(3, 6); }
    }
    h.flee = Math.max(0, h.flee - dt);
    h.t -= dt;
    if (h.t <= 0) {
      h.t = rIn(4, 9);
      if (rnd() < 0.4) h.tgt.copy(h.c);       // 한동안 제자리에서 풀 뜯기
      else {
        const ang = rnd() * Math.PI * 2, dd = rIn(1.5, 4);
        basis(h.c); const tg = tv2.copy(h.c).addScaledVector(east, Math.cos(ang) * dd / R).addScaledVector(north, Math.sin(ang) * dd / R).normalize();
        if (D.landOK(tg)) h.tgt.copy(tg);
      }
    }
  }
  function updateAnimal(a, dt, tick, ctx) {
    const s = a.sp, j = a.j, h = a.h;
    // 나타날 때는 톡 튀어나오듯 커지고, 사라질 때는 작아져요
    a.g.scale.setScalar(a.s);
    let want = 0;
    if (s.spd > 0) {
      const goal = offset(h.tgt, a.off[0], a.off[1], tv2);
      const to = tv3.copy(goal).sub(a.pos); to.addScaledVector(a.pos, -a.pos.dot(to));
      const dist = goal.distanceTo(a.pos) * R;
      if (dist > 0.35) {
        to.normalize();
        const ang = Math.atan2(tv.crossVectors(a.fw, to).dot(a.pos), Math.max(-1, Math.min(1, a.fw.dot(to))));
        const rate = (h.flee ? 3.5 : 1.8) * dt;
        a.fw.applyAxisAngle(a.pos, Math.max(-rate, Math.min(rate, ang)));
        want = (h.flee ? s.spd * 2.3 : s.spd) * Math.min(1, dist / 1.2) * (Math.abs(ang) > 1.2 ? 0.35 : 1);
      }
      // 바다·호수·랜드마크 마당 앞에서는 멈춰요
      if (want > 0) { tv.copy(a.pos).addScaledVector(a.fw, 0.7 / R).normalize(); if (!D.landOK(tv)) { want = 0; h.tgt.copy(h.c); } }
    }
    a.v = lerp(a.v, want, Math.min(1, dt * 3));
    if (a.v > 0.01) advance(a, a.v * dt);
    const vv = a.wip ? s.spd : a.v;   // wip: 시험용 제자리 걷기
    const moving = vv > 0.08;
    a.ph += dt * (s.gait === 'hop' ? (moving ? s.step * 0.9 : 0) : vv * s.step);
    a.amp = lerp(a.amp, moving ? s.amp * Math.min(1, vv / s.spd + 0.3) : 0, Math.min(1, dt * 5));
    const b = j.body, sn = Math.sin(a.ph), am = a.amp;
    let lift = 0;
    // 다리 움직임
    if (s.gait === 'walk') {
      if (j.lFL) { j.lFL.rotation.x = sn * am; j.lBR.rotation.x = sn * am; j.lFR.rotation.x = -sn * am; j.lBL.rotation.x = -sn * am; }
      else if (j.lBL) { j.lBL.rotation.x = sn * am; j.lBR.rotation.x = -sn * am; }
      b.position.y = Math.abs(Math.cos(a.ph)) * 0.025 * (am / (s.amp || 1));
    } else if (s.gait === 'hop') {
      const up = moving ? Math.max(0, Math.sin(a.ph)) : 0;
      lift = up * s.hop * Math.min(1, a.v / s.spd + 0.2);
      if (j.lBL) { const r = moving ? -Math.cos(a.ph) * am : 0; j.lBL.rotation.x = r; j.lBR.rotation.x = r; }
      if (j.tail) j.tail.rotation.x = moving ? -Math.cos(a.ph) * 0.25 : 0;
      b.rotation.x = moving ? 0.15 : 0;
    } else if (s.gait === 'waddle') {
      b.rotation.z = sn * 0.16 * (am / s.amp || 0) + Math.sin(tick * 1.3 + a.seed) * 0.03;
      if (j.lBL) { j.lBL.rotation.x = sn * am; j.lBR.rotation.x = -sn * am; }
      if (j.wingL) { const f = 0.25 + Math.abs(sn) * 0.3 * (am / s.amp || 0); j.wingL.rotation.z = f; j.wingR.rotation.z = -f; }
    } else if (s.gait === 'flop') {
      b.rotation.x = sn * 0.1 * (am / s.amp || 0); b.position.y = Math.max(0, sn) * 0.04 * (am / s.amp || 0);
      if (j.wingL) { j.wingL.rotation.x = sn * 0.6 * (am / s.amp || 0); j.wingR.rotation.x = sn * 0.6 * (am / s.amp || 0); }
    } else if (s.gait === 'sit') {
      b.position.y = Math.sin(tick * 1.6 + a.seed) * 0.006;
    }
    // 서 있을 땐 고개 숙여 풀 뜯기·두리번거리기
    if (j.neck) {
      a.gz += dt;
      const still = !moving && !h.flee;
      const graze = still && Math.sin(a.gz * 0.7 + a.seed) > -0.1 ? s.graze : 0;
      j.neck.rotation.x = lerp(j.neck.rotation.x, graze + (still ? Math.sin(tick * 2.3 + a.seed) * 0.04 : 0), Math.min(1, dt * 2.5));
      j.neck.rotation.y = lerp(j.neck.rotation.y, still && !graze ? Math.sin(a.gz * 0.5 + a.seed) * 0.5 : 0, Math.min(1, dt * 2));
    }
    if (j.tail && s.gait !== 'hop') j.tail.rotation.z = Math.sin(tick * (s.gait === 'walk' ? 3 : 2) + a.seed) * 0.3;
    if (j.trunk1) { const w = Math.sin(tick * 1.1 + a.seed); j.trunk1.rotation.x = -0.1 + w * 0.12; j.trunk2.rotation.x = -0.15 + w * 0.2; j.trunk3.rotation.x = -0.3 + Math.sin(tick * 1.7 + a.seed) * 0.35; }
    if ((a.key === 'toucan' || a.key === 'magpie') && j.wingL) { const f = Math.max(0, Math.sin(tick * 0.8 + a.seed) - 0.85) * 8; const fl = Math.sin(tick * 22) * f * 0.6; j.wingL.rotation.z = fl; j.wingR.rotation.z = -fl; }
    orient(a, lift);
  }

  // 고래: 배를 타고 있을 때 가끔 근처에서 떠올라 물을 뿜어요
  const spoutMat = new THREE.MeshStandardMaterial({ color: '#f4fbff', emissive: '#dff2ff', emissiveIntensity: 0.45, transparent: true, opacity: 0.85, roughness: 0.6, flatShading: true, depthWrite: false });
  const spout = new THREE.Group();
  for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(G.ball(0.16 + (i % 3) * 0.05, 0), spoutMat); spout.add(m); }
  function trySpawnWhale(ctx) {
    const P = ctx.P; let F = new V3().copy(ctx.camF).addScaledVector(P, -P.dot(ctx.camF)); if (F.lengthSq() < 1e-6) return; F.normalize();
    const Rt = new V3().crossVectors(F, P);
    for (let tries = 0; tries < 5; tries++) {
      const ang = rIn(-0.8, 0.8), dist = rIn(8, 13);
      const d = new V3().copy(P).addScaledVector(F, Math.cos(ang) * dist / R).addScaledVector(Rt, Math.sin(ang) * dist / R).normalize();
      if (!D.seaOK(d)) continue;
      const h = { key: 'whale', c: d.clone(), tgt: d.clone(), t: 99, flee: 0, members: [] };
      herds.push(h);
      whale = addAnimal(h, 'whale', null, d, rIn(0.9, 1.15));
      whale.pop = 1; whale.life = 0; whale.g.add(spout);
      // 캐릭터 앞을 가로지르듯 옆으로 헤엄쳐요
      whale.fw.copy(Rt).multiplyScalar(rnd() < 0.5 ? 1 : -1).addScaledVector(d, -d.dot(Rt)).normalize();
      return true;
    }
    return false;
  }
  function updateWhale(a, dt, tick) {
    a.life += dt;
    const L = a.life, j = a.j;
    if (L > 9) { remove(a); whale = null; return; }
    advance(a, dt * (L < 6 ? 0.9 : 1.6));
    // 0~1.6초 떠오르기, 1.6~4초 물 뿜기, 4초부터 등을 둥글게 말며 잠수(꼬리를 높이 들어요)
    let y = -2.4, pitch = 0, tailR = Math.sin(tick * 1.6) * 0.15;
    if (L < 1.6) { const k = L / 1.6; y = -2.4 + 2.35 * (1 - Math.pow(1 - k, 2)); pitch = -0.12 * (1 - k); }
    else if (L < 4.2) { y = -0.05 + Math.sin(tick * 1.4) * 0.05; }
    else { const k = Math.min(1, (L - 4.2) / 3.2); y = -0.05 - 3.4 * k * k; pitch = 0.55 * Math.sin(Math.min(1, k * 1.3) * Math.PI * 0.5); tailR = -1.1 * Math.sin(Math.min(1, k * 1.5) * Math.PI * 0.85); }
    j.body.position.y = y; j.body.rotation.x = pitch; if (j.tail) j.tail.rotation.x = tailR;
    // 물 뿜기: 머리 위로 물기둥이 솟았다가 퍼지며 사라져요
    const sp = L > 1.6 && L < 4.2 ? (L - 1.6) / 2.6 : -1;
    spout.visible = sp >= 0;
    if (sp >= 0) {
      spout.position.set(0, y + 0.55, 0.75);
      spoutMat.opacity = 0.9 * (1 - Math.max(0, sp - 0.55) / 0.45);
      spout.children.forEach((m, i) => {
        const ph = (sp * 2.2 + i / 9) % 1, ang = i * 2.4, rr = ph * (0.25 + (i % 3) * 0.1);
        m.position.set(Math.cos(ang) * rr, ph * 2.2 * (1 - ph * 0.35), Math.sin(ang) * rr);
        m.scale.setScalar(0.6 + ph * 1.2);
      });
    }
    orient(a, 0);
    a.g.position.copy(a.pos).multiplyScalar(R);   // 고래는 바다 높이(0) 기준
    a.g.scale.setScalar(a.s);
  }

  return {
    SP, habitat,
    get list() { return all; },
    clear,
    // 시험·스크린샷용: 정한 자리에 한 마리 세우기(freeze 면 돌아다니지 않아요)
    freeze: false,
    probe(d) { const lat = dLat(d), lon = dLon(d), info = D.place(lat, lon), coast = D.nearSea(lat, lon); return { land: D.landOK(d), ...info, coast, opts: habitat(lat, lon, info.code, info.cont, info.country, coast) }; },
    spawn(key, v, d, yawVec) { const h = { key, c: d.clone(), tgt: d.clone(), t: 1e9, flee: 0, members: [] }; herds.push(h); const a = addAnimal(h, key, v, d, 1); a.off = [0, 0]; if (yawVec) a.fw.copy(yawVec).addScaledVector(d, -d.dot(yawVec)).normalize(); a.pop = 1; return a; },
    // ctx: { P(캐릭터 방향), ply(캐릭터 위치), camF, hidden, boat }
    update(dt, tick, ctx) {
      if (ctx.hidden) { for (const a of all) a.g.visible = false; if (ctx.clear) clear(); return; }
      for (const a of all) a.g.visible = true;
      // 멀어진 동물은 작아지며 사라지고, 모자라면 새로 나타나요
      camRef = ctx.cam || null;
      if (camRef) frus.setFromProjectionMatrix(fm.multiplyMatrices(camRef.projectionMatrix, camRef.matrixWorldInverse));
      // 멀어진 동물은 화면에서 안 보일 때 조용히 없애요(너무 멀면 그냥 없애요)
      for (const a of all.slice()) if (a.key !== 'whale') { const dd = a.g.position.distanceTo(ctx.ply); if (dd > GONE_MAX || (dd > GONE && !seen(a.pos))) remove(a); }
      spawnT -= this.freeze ? 0 : dt;
      if (spawnT <= 0) { spawnT = 0.8; if (!ctx.boat) trySpawn(ctx); }
      if (ctx.boat && !whale) { whaleT -= dt; if (whaleT <= 0) whaleT = trySpawnWhale(ctx) ? rIn(12, 22) : 2; }
      if (!this.freeze) for (const h of herds.slice()) if (h.key !== 'whale') updateHerd(h, dt, ctx);
      for (const a of all.slice()) { if (a.key === 'whale') updateWhale(a, dt, tick); else updateAnimal(a, dt, tick, ctx); }
    }
  };
}
