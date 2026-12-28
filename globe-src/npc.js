// 지구본 안내 NPC: 검은 갓에 파란 두루마기를 입고 두루마리를 든 안내원이에요(자리와 대사는 content.js 의 GUIDE_NPC).
// 평소에는 제자리에서 손을 흔들며 점프하고 머리 위에 느낌표가 떠 있어요. 다가가면 느낌표 대신 말풍선으로 게임을 안내해요.
// game.js 가 createGuide(도우미 묶음)로 만들고, 매 프레임 update(dt, …) 를 불러요.
// 모형은 주인공과 같은 좌표예요: 발바닥 y=0, 앞이 +z, 머리 가운데 y=1.07.
'use strict';
function createGuide(D) {
  const { THREE, colored, merge, T, G, scene, npc } = D;
  const V3 = THREE.Vector3, { sin, cos, sqrt, PI } = Math;
  const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide });
  const SKIN = '#fbdcc6', BLUSH = '#f6a89a', HAIR = '#2b211e', HAT = '#2a282e', HAT_IN = '#5a4a40', INK = '#2b2523';
  const ROBE = '#5b84b8', ROBE_D = '#47699a', COLLAR = '#fbfaf5', PANTS = '#8b6b52', SHOE = '#5f3d29', PAPER = '#f3ead2', ROLL = '#a77c4f', LINE = '#26242a';

  // ------------------------------------------------------------ 모형 도우미
  const lathe = (prof, seg = 40) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  // 점마다 굵기를 줄 수 있는 매끈한 튜브: [x, y, z, 굵기]
  function tube(pts, sq = 1, N = 20, M = 12) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new V3(p[0], p[1], p[2])));
    const geo = new THREE.TubeGeometry(curve, N, 1, M, false), pos = geo.attributes.position, c = new V3(), v = new V3();
    for (let i = 0; i <= N; i++) {
      curve.getPointAt(i / N, c);
      const k = curve.getUtoTmapping(i / N) * (pts.length - 1), a = Math.min(pts.length - 2, Math.floor(k)), u = k - a, r = pts[a][3] + (pts[a + 1][3] - pts[a][3]) * u;
      for (let j = 0; j <= M; j++) { const n = i * (M + 1) + j; v.fromBufferAttribute(pos, n).sub(c).multiplyScalar(r); pos.setXYZ(n, c.x + v.x, c.y + v.y, c.z + v.z * sq); }
    }
    geo.computeVertexNormals(); return geo;
  }
  function kit() {
    const ps = [];
    const k = {
      a(geo, col, ...t) { ps.push(colored(T(geo, ...t), col)); return k; },
      e: (col, x, y, z, rx, ry, rz, tilt = 0) => k.a(G.sph(1, 24, 16), col, x, y, z, rx, ry, rz, 0, 0, tilt),
      mesh() { const m = new THREE.Mesh(merge(ps), MAT); m.castShadow = true; m.receiveShadow = true; return m; }
    };
    return k;
  }
  const joint = (parent, x, y, z, k) => { const g = new THREE.Group(); g.position.set(x, y, z); if (k) g.add(k.mesh()); parent.add(g); return g; };

  // ------------------------------------------------------------ 몸: 바지와 신발, 두루마기, 동정, 허리띠, 두루마리
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const b = kit();
  for (const s of [-1, 1]) {
    b.a(G.cyl(0.06, 0.052, 0.2, 20), PANTS, 0.085 * s, 0.17, 0);
    b.a(G.cyl(0.056, 0.056, 0.025, 20), SHOE, 0.085 * s, 0.082, 0);
    b.e(SHOE, 0.087 * s, 0.045, 0.035, 0.062, 0.045, 0.108);
  }
  // 두루마기: 아래로 갈수록 넓게 퍼지고 허리띠 자리에서 살짝 들어가요
  const PROF = [[0, 0.2], [0.232, 0.2], [0.245, 0.208], [0.243, 0.23], [0.226, 0.34], [0.206, 0.46], [0.19, 0.56], [0.187, 0.585], [0.19, 0.62], [0.187, 0.7], [0.168, 0.765], [0.132, 0.82], [0.095, 0.855], [0, 0.87]];
  b.a(lathe(PROF), ROBE, 0, 0, 0, 1.05, 1, 0.95);
  const robeR = (y) => { for (let i = 2; i < PROF.length; i++) if (y <= PROF[i][1]) { const [r0, y0] = PROF[i - 1], [r1, y1] = PROF[i]; return r0 + (r1 - r0) * (y - y0) / (y1 - y0); } return 0.09; };
  const surf = (ph, y, off, r) => { const q = robeR(y); return [sin(ph) * (q * 1.05 + off), y, cos(ph) * (q * 0.95 + off), r]; };
  const strip = (pts, col, sq) => b.a(tube(pts.map(([ph, y, r]) => surf(ph, y, 0.002, r)), sq), col);
  // 앞섶: 오른쪽 겨드랑이 쪽으로 여며지는 깃과 흰 동정, 아래로 내려오는 옷자락 선
  strip([[-0.55, 0.845, 0.022], [-0.3, 0.79, 0.024], [0.1, 0.72, 0.024], [0.62, 0.63, 0.02]], ROBE_D);
  strip([[0.55, 0.845, 0.022], [0.3, 0.79, 0.024], [0.02, 0.735, 0.022]], ROBE_D);
  strip([[-0.42, 0.862, 0.013], [-0.2, 0.812, 0.014], [0.03, 0.77, 0.011]], COLLAR);
  strip([[0.42, 0.862, 0.013], [0.2, 0.812, 0.014], [0.01, 0.765, 0.011]], COLLAR);
  strip([[0.5, 0.56, 0.006], [0.46, 0.4, 0.006], [0.42, 0.215, 0.006]], ROBE_D);
  b.a(G.cyl(0.075, 0.085, 0.08, 24), COLLAR, 0, 0.855, 0);
  b.a(G.cyl(0.06, 0.065, 0.1, 24), SKIN, 0, 0.87, 0);
  // 검은 허리띠와 매듭, 두 갈래로 늘어진 끈
  b.a(new THREE.TorusGeometry(0.19, 0.016, 10, 44), LINE, 0, 0.578, 0, 1.05, 0.95, 1.5, 0, PI / 2);
  for (const s of [-1, 1]) {
    b.a(tube([surf(0.12, 0.578, 0.014, 0.012), surf(0.12 + 0.18 * s, 0.603, 0.026, 0.022), surf(0.12 + 0.36 * s, 0.582, 0.016, 0.012)], 0.7), LINE);
    b.a(tube([surf(0.12, 0.575, 0.016, 0.012), surf(0.12 + 0.07 * s, 0.48, 0.014, 0.014), surf(0.12 + 0.1 * s, 0.36 + 0.03 * s, 0.012, 0.016)], 0.5), LINE);
  }
  b.e(LINE, ...surf(0.12, 0.58, 0.02).slice(0, 3), 0.02, 0.019, 0.015);
  // 오른팔: 가슴 앞으로 굽혀 두루마리를 들어요
  b.e(ROBE, -0.185, 0.735, 0, 0.075, 0.075, 0.075);
  b.a(tube([[-0.19, 0.73, 0, 0.07], [-0.27, 0.62, 0.05, 0.078], [-0.245, 0.55, 0.16, 0.086], [-0.185, 0.565, 0.232, 0.08]], 1, 24, 16), ROBE);
  b.e(ROBE_D, -0.182, 0.566, 0.234, 0.066, 0.07, 0.022);
  b.e(SKIN, -0.15, 0.575, 0.262, 0.046, 0.044, 0.042);
  {
    const x = -0.155, y = 0.65, z = 0.3, tz = 0.42, dx = -sin(tz), dy = cos(tz);
    b.a(G.cyl(0.044, 0.044, 0.34, 24), PAPER, x, y, z, 1, 1, 1, 0, 0, tz);
    for (const s of [-1, 1]) {
      b.a(G.cyl(0.0475, 0.0475, 0.022, 24), ROLL, x + dx * 0.165 * s, y + dy * 0.165 * s, z, 1, 1, 1, 0, 0, tz);
      b.a(G.cyl(0.018, 0.018, 0.03, 16), SHOE, x + dx * 0.178 * s, y + dy * 0.178 * s, z, 1, 1, 1, 0, 0, tz);
    }
    b.a(tube([[x + 0.047, y + 0.022, z - 0.005, 0.005], [x + 0.03, y + 0.016, z + 0.036, 0.005], [x - 0.012, y, z + 0.046, 0.005], [x - 0.046, y - 0.016, z + 0.01, 0.005]]), ROLL); // 가장자리 종이 결
    for (let i = 0; i < 4; i++) b.e(SKIN, x + 0.04 - i * 0.007, y - 0.09 + i * 0.021, z + 0.036, 0.024, 0.0125, 0.017, 0.4); // 감싸 쥔 손가락
  }
  body.add(b.mesh());

  // 왼팔: 어깨와 팔꿈치에서 움직여 손을 흔들어요(팔은 아래로 내린 자세로 만들어요)
  const arm = joint(body, 0.175, 0.745, 0, kit().e(ROBE, 0, 0, 0, 0.075, 0.075, 0.075).a(tube([[0, 0.01, 0, 0.068], [0, -0.08, 0, 0.07], [0, -0.17, 0, 0.072]], 1, 12, 18), ROBE).e(ROBE, 0, -0.17, 0, 0.072, 0.072, 0.072));
  const hand = kit().a(tube([[0, 0.01, 0, 0.068], [0, -0.07, 0, 0.08], [0, -0.14, 0, 0.09]], 1, 12, 18), ROBE)
    .a(G.cyl(0.088, 0.088, 0.012, 24), ROBE_D, 0, -0.143, 0).a(G.cyl(0.036, 0.034, 0.07, 18), SKIN, 0, -0.165, 0)
    .e(SKIN, 0, -0.222, 0, 0.05, 0.05, 0.03).e(SKIN, -0.052, -0.215, 0.004, 0.014, 0.03, 0.015, -0.7);
  for (let i = 0; i < 4; i++) hand.e(SKIN, -0.033 + i * 0.022, -0.268 - (i === 1 || i === 2 ? 0.01 : 0), 0, 0.0125, 0.032, 0.015, (i - 1.5) * 0.12);
  const fore = joint(arm, 0, -0.17, 0, hand);

  // ------------------------------------------------------------ 머리: 이목구비는 얼굴 곡면에 얇게 붙여 옆에서 봐도 떠 보이지 않아요
  const h = kit(), HE = [0.286, 0.274, 0.269];
  h.e(SKIN, 0, 0, 0, ...HE);
  function face(geo, col, lift, flat, x, y, sx = 1, sy = 1, rz = 0) {
    T(geo, x, y, 0, sx, sy, 1, 0, 0, rz); const p = geo.attributes.position, n = new V3();
    for (let i = 0; i < p.count; i++) {
      const X = p.getX(i), Y = p.getY(i), Z = HE[2] * sqrt(Math.max(0, 1 - (X / HE[0]) ** 2 - (Y / HE[1]) ** 2));
      n.set(X / HE[0] ** 2, Y / HE[1] ** 2, Z / HE[2] ** 2).normalize(); const o = lift + flat * p.getZ(i);
      p.setXYZ(i, X + n.x * o, Y + n.y * o, Z + n.z * o);
    }
    geo.computeVertexNormals(); h.a(geo, col);
  }
  for (const s of [-1, 1]) {
    h.e(SKIN, 0.283 * s, -0.03, -0.01, 0.034, 0.055, 0.042); h.e(BLUSH, 0.3 * s, -0.032, 0.012, 0.014, 0.03, 0.022);   // 귀
    face(G.sph(0.031, 20, 14), INK, 0.002, 0.12, 0.098 * s, -0.035, 0.9, 1.15);                                          // 까만 눈
    face(G.sph(0.0095, 12, 8), '#ffffff', 0.006, 0.12, 0.098 * s + 0.01, -0.022);
    face(new THREE.CapsuleGeometry(0.0085, 0.055, 4, 10), HAIR, 0.003, 0.4, 0.1 * s, 0.035, 1, 1, PI / 2 - 0.16 * s);     // 눈썹
    face(G.sph(0.043, 20, 12), BLUSH, 0.001, 0.05, 0.172 * s, -0.098, 1.1, 0.75);                                        // 발그레한 볼
    h.a(tube([[0.262 * s, 0.13, 0.055, 0.022], [0.279 * s, 0.05, 0.05, 0.02], [0.276 * s, -0.015, 0.052, 0.006]], 1, 12, 10), HAIR); // 구레나룻
  }
  face(new THREE.TorusGeometry(0.045, 0.0075, 8, 22, PI * 0.8), '#a2463c', 0.002, 0.5, 0, -0.088, 1, 0.9, PI * 1.1);      // 웃는 입
  h.e('#f3c1a6', 0, -0.06, 0.268, 0.014, 0.011, 0.01);
  h.a(G.sph(1, 32, 14, 0, PI * 0.5), HAIR, 0, 0.055, -0.014, 0.291, 0.24, 0.279);                                          // 갓 아래로 보이는 머리
  h.a(G.sph(1, 28, 16), HAIR, 0, 0, -0.045, 0.281, 0.255, 0.25);
  const head = joint(body, 0, 1.07, 0, h);

  // 갓: 넓은 양태(챙)와 위가 좁은 대우(모자 몸통), 턱 끈과 리본. 위에서 내려다봐도 얼굴이 보이게 살짝 뒤로 젖혔어요
  const g = kit(), BR = 0.43;
  g.a(lathe([[0.2, 0.012], [0.3, 0.008], [BR - 0.01, -0.014], [BR, -0.02], [BR - 0.008, -0.03], [0.3, -0.012], [0.2, -0.008]], 56), HAT);
  g.a(lathe([[0.247, 0], [0.24, 0.06], [0.212, 0.235], [0.2, 0.258], [0.185, 0.266], [0, 0.27]], 44), HAT);
  g.a(G.cyl(0.2465, 0.252, 0.034, 44), HAT_IN, 0, 0.022, 0);
  const hat = joint(head, 0, 0.155, -0.015, g); hat.rotation.x = -0.13;
  const s2 = kit();
  for (const s of [-1, 1]) s2.a(tube([[0.27 * s, 0.13, 0.07, 0.007], [0.292 * s, 0.02, 0.085, 0.007], [0.262 * s, -0.12, 0.09, 0.007], [0.15 * s, -0.243, 0.1, 0.007], [0, -0.283, 0.11, 0.007]], 1, 26, 8), LINE);
  s2.e(LINE, 0, -0.285, 0.13, 0.019, 0.017, 0.016);
  for (const s of [-1, 1]) {
    s2.e(LINE, 0.038 * s, -0.28, 0.135, 0.036, 0.017, 0.012, 0.3 * s);
    s2.a(tube([[0.004 * s, -0.29, 0.14, 0.009], [0.018 * s, -0.33, 0.172, 0.011], [0.03 * s, -0.375 - 0.01 * s, 0.19, 0.012]], 0.5, 12, 8), LINE);
  }
  head.add(s2.mesh());

  // ------------------------------------------------------------ 자리 잡기
  const base = D.place(root, npc.lat, npc.lon);
  scene.add(root);

  // 느낌표: 이름표처럼 화면 효과를 받지 않게 따로 그려요
  const cv = document.createElement('canvas'); cv.width = 96; cv.height = 160;
  {
    const c = cv.getContext('2d'); c.lineJoin = 'round';
    const p = new Path2D(); p.moveTo(30, 20); p.quadraticCurveTo(48, 10, 66, 20); p.lineTo(58, 96); p.quadraticCurveTo(48, 104, 38, 96); p.closePath();
    const d = new Path2D(); d.arc(48, 130, 14, 0, PI * 2);
    for (const [w, col] of [[26, '#5b4636'], [14, '#fff8e7']]) { c.lineWidth = w; c.strokeStyle = col; c.stroke(p); c.stroke(d); }
    c.fillStyle = '#ef5b3c'; c.fill(p); c.fill(d);
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, fog: false, transparent: true }));
  mark.center.set(0.5, 0); mark.renderOrder = 5; mark.layers.set(1); scene.add(mark);

  // 말풍선(화면 요소): 머리 위에 띄우고, 위쪽 자리가 모자라면(휴대폰) 옆에 띄워요
  const el = document.querySelector('#npcTalk');
  el.querySelector('.txt').innerHTML = npc.say.map((x) => `<span>${x}</span>`).join(' ');
  const v = new V3(), q = new THREE.Quaternion();
  let near = false, hop = 0, yaw = 0, calm = 0;
  const px = (y, cam) => { v.copy(root.position).addScaledVector(base, y).project(cam); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
  const rects = (ids) => ids.map((id) => document.querySelector(id).getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
  function placeBubble(cam, ply) {
    const W = innerWidth, H = innerHeight, M = 10, w = el.offsetWidth, hh = el.offsetHeight;
    const [hx, hy] = px(1.62, cam), fy = px(1.05, cam)[1], side = (fy - hy) * 0.95 + 16;
    const top = Math.max(...rects(['#loc', '#tools']).map((r) => r.bottom)) + 8, blocks = rects(['#miniWrap', '#seaPanel', '#joy', '#touch', '#zoom', '#mission']);
    // 가로 자리 x에 놓을 때 쓸 수 있는 세로 범위: 작은 지도·조이스틱·버튼과 겹치지 않게 해요
    const spot = (dir, x0) => {
      const x = Math.max(M, Math.min(W - M - w, x0)); let lo = top, hi = H - M;
      for (const r of blocks) if (r.left < x + w && r.right > x) { if ((r.top + r.bottom) / 2 < H / 2) lo = Math.max(lo, r.bottom + 8); else hi = Math.min(hi, r.top - 8); }
      const want = dir === 'up' ? hy - 16 - hh : fy - hh / 2, y = Math.max(lo, Math.min(hi - hh, want));
      return { dir, x, y, bad: Math.abs(x - x0) + Math.max(0, hh - (hi - lo)) + (dir === 'up' ? Math.abs(y - want) : 0) };   // 0 = 가리는 것 없이 딱 맞아요
    };
    v.copy(ply).project(cam);
    const L = spot('left', hx - side - w), Rr = spot('right', hx + side), order = [spot('up', hx - w / 2), ...(hx <= (v.x + 1) / 2 * W ? [L, Rr] : [Rr, L])];
    const { dir, x, y } = order.find((o) => o.bad < 1) || order.reduce((p, o) => (o.bad < p.bad ? o : p));
    el.dataset.dir = dir; el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    el.style.setProperty('--tail', (dir === 'up' ? Math.max(28, Math.min(w - 28, hx - x)) : Math.max(24, Math.min(hh - 24, fy - y))).toFixed(1) + 'px');
  }
  function update(dt, t, { ply, cam, hidden, busy }) {
    const d = root.position.distanceTo(ply);
    root.visible = !hidden && d < 110; mark.visible = root.visible && !near && d < 90;
    const was = near; near = !hidden && d < (near ? 4.6 : 3.4);
    if (near && !was) D.onTalk();
    const show = near && !busy; if (el.hidden === show) el.hidden = !show;
    if (!root.visible) return;
    // 주인공 쪽을 바라봐요
    v.copy(ply).sub(root.position).applyQuaternion(q.copy(root.quaternion).invert());
    let dy = Math.atan2(v.x, v.z) - yaw; dy -= Math.round(dy / (2 * PI)) * 2 * PI; yaw += dy * Math.min(1, dt * 6);
    // 제자리 점프: 살짝 웅크렸다 뛰어올라요. 이야기할 때는 점프를 멈추고 가볍게 손만 흔들어요
    calm += ((near ? 1 : 0) - calm) * Math.min(1, dt * 5);
    hop = (hop + dt / 0.95) % 1;
    const up = hop < 0.6 ? sin((hop / 0.6) * PI) : 0, sq = hop >= 0.6 ? sin(((hop - 0.6) / 0.4) * PI) : 0, k = 1 - calm;
    body.position.y = up * 0.42 * k; body.rotation.y = yaw;
    const sy = 1 + (up * 0.04 - sq * 0.09) * k + sin(t * 2.4) * 0.008; body.scale.set(2 - sy, sy, 2 - sy);
    arm.rotation.set(-0.15, 0, 1.95 + up * 0.25 * k);
    fore.rotation.set(-0.1, 0, 0.75 + sin(t * (7.5 - calm * 2.5)) * 0.42);
    head.rotation.set(-0.1, 0, sin(t * 3.2) * 0.05);
    mark.position.copy(root.position).addScaledVector(base, 1.75 + body.position.y + Math.abs(sin(t * 3)) * 0.1);
    const s = 0.95 + Math.min(1, d / 60) * 2.4; mark.scale.set(s * 0.6, s, 1); // 멀리서도 눈에 띄게 조금 커져요
    if (show) placeBubble(cam, ply);
  }
  return { update, root, dir: base, isNear: () => near };
}
