/* ---------- 그림 저장소: 작업자 스레드가 만든 그림을 받아 캔버스로 바꿔 둔다 ---------- */
const { LW, LH, GY, SW, hash, wrap, dith, vnoise, mixc, Lay, META, FRAMES } = A, S = 3, ALL = ['af', 'aw', 'bw', 'bs', 'cs', 'cfb', 'df', 'et', 'end'];
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const toCv = r => { const c = mk(r.w, r.h); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.b), r.w, r.h), 0, 0); return c; };
const soft = (src, k) => { const a = mk(src.width / k, src.height / k); a.getContext('2d').drawImage(src, 0, 0, a.width, a.height); return a; };
const SC = {}, RAW = {}, SPR = {}; let worker = null, asked = false;
function take(o) { Object.assign(RAW, o.spr); if (SC[o.id]) return; const s = { q: META[o.id], lights: o.lights, smoke: o.smoke || [] }; for (const k of ['sky', 'skyA', 'skyB', 'far', 'mid', 'near', 'fg']) if (o[k]) s[k] = toCv(o[k]); if (s.far) { s.farS = soft(s.far, 1.6); s.fgS = soft(s.fg, 2); } SC[o.id] = s; }
function prepare(first) { // 먼저 쓸 기후부터 차례로 만들기
  if (asked) return; asked = true; const order = [first, ...ALL.filter(x => x !== first)], slow = () => { const id = order.find(x => !SC[x]); if (!id) return; take(A.build(id)); setTimeout(slow, 120); };
  try { const url = URL.createObjectURL(new Blob(['const A=(' + ART + ')();onmessage=e=>{for(const id of e.data){const o=A.build(id),t=[];for(const k in o)if(o[k]&&o[k].b)t.push(o[k].b);for(const k in o.spr)t.push(o.spr[k].b);postMessage(o,t)}}'], { type: 'text/javascript' }));
    worker = new Worker(url); worker.onmessage = e => take(e.data); worker.onerror = () => { if (worker) { worker = null; slow(); } }; worker.postMessage(order); } catch (e) { slow(); }
}
const need = id => { if (!SC[id]) { if (!asked) prepare(id); return null; } return SC[id]; };
const sp = key => SPR[key] || (SPR[key] = toCv(RAW[key] || A.raw(A.sprite(key))));

/* ---------- 화면: 320x180 점을 3배로 키운 960x540 ---------- */
const view = mk(W, H), hi = view.getContext('2d'), low = mk(LW, LH), lo = low.getContext('2d'), lm = mk(LW, LH), lg = lm.getContext('2d'), bl = mk(120, 68), bg = bl.getContext('2d');
let g = hi; // 빛을 줄인 단계에서는 장면을 320x180에 바로 그린 뒤 한 번에 키워서 훨씬 가볍다
const begin = () => { if (level > 1) { g = lo; g.setTransform(1 / S, 0, 0, 1 / S, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; } };
const flush = () => { if (g === lo) { g = hi; g.imageSmoothingEnabled = false; g.drawImage(low, 0, 0, W, H); } };
const gyOf = y => Math.round((y - GROUND) / S) + GY; // 게임 높이를 점 좌표로
let off = 0; const wx = x => Math.round((x + scroll) / S) - off; // 땅과 함께 움직이는 것
const rgba = (c, a) => `rgba(${c >> 16},${(c >> 8) & 255},${c & 255},${a})`;
const px = (x, y, c, w = 1, h = w) => { g.fillStyle = c; g.fillRect(Math.round(x) * S, Math.round(y) * S, Math.round(w) * S, Math.round(h) * S); };
const put = (key, x, y, o = {}) => { const c = sp(key), w = c.width * S, h = c.height * S; x = Math.round(x) * S; y = Math.round(y) * S; if (!o.fx && !o.fy) { g.drawImage(c, x, y, w, h); return; } g.save(); g.translate(x + (o.fx ? w : 0), y + (o.fy ? h : 0)); g.scale(o.fx ? -1 : 1, o.fy ? -1 : 1); g.drawImage(c, 0, 0, w, h); g.restore(); };
const loop = (im, o, w, x0, x1, smooth, y = 0) => { g.imageSmoothingEnabled = smooth; o = ((o % w) + w) % w; for (let x = -o; x < x1; x += w) if (x + w > x0) g.drawImage(im, x, y, w, H); };
const rad = (c, x, y, r, col, a) => { const k = c.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, `rgba(${col},${a})`); k.addColorStop(.4, `rgba(${col},${a * .42})`); k.addColorStop(1, `rgba(${col},0)`); c.fillStyle = k; c.fillRect(x - r, y - r, r * 2, r * 2); };
const ring = (cx, cy, r, c, a = 1) => { g.fillStyle = c; g.globalAlpha *= a; const n = Math.max(10, Math.round(r * 5)); let lx, ly; for (let i = 0; i < n; i++) { const x = Math.round(cx + Math.cos(i / n * TAU) * r), y = Math.round(cy + Math.sin(i / n * TAU) * r); if (x === lx && y === ly) continue; lx = x; ly = y; g.fillRect(x * S, y * S, S, S); } g.globalAlpha /= a || 1; };
const DAP = toCv((() => { const l = new Lay(240, 60); for (let y = 0; y < 60; y++) for (let x = 0; x < 240; x++) if (vnoise(x, y * 2.4, 14, 17, 5) * .6 + vnoise(x, y * 2.4, 6, 40, 6) * .4 > .54) l.set(x, y, 0xffffff); return A.raw(l); })());
/* 그림 단계: 0 빛 전부, 2 등불과 그늘만(작은 화면), 3 빛 없이 밝은 색 */
let level = 0;
const nightOf = (id, p) => id === 'bw' ? clamp((p - .47) / .08, 0, 1) : 1; // 사막은 낮에서 밤으로 (기온이 5°C로 바뀌는 때와 같이)

function fxLoop(kind, hd) {
  const N = { rain: 90, rain0: 46, snow: 90, flake: 40, dust: 26, sand: 46, grass: 20, pollen: 30 }[kind] || 0, n = level > 2 ? N >> 1 : N;
  for (let i = 0; i < n; i++) {
    const a = hash(i, 1, 8), b = hash(i, 2, 8), z = .5 + hash(i, 3, 8);
    if (kind[0] === 'r') { const y = (b * 200 + t * 240 * z) % 200 - 10, x = wrap(a * 340 - t * 60 * z - off * .3, 340) - 10; px(x, y, `rgba(200,224,240,${hd ? .4 : .55})`, 1, 4); px(x - 1, y + 4, `rgba(200,224,240,${hd ? .25 : .4})`, 1, 3); if (i % 5 === 0) px(a * LW, 142 + b * 22, 'rgba(220,236,244,.5)', 2, 1); }
    else if (kind === 'snow' || kind === 'flake') { const x = wrap(a * 340 - t * 26 * z - off * .5 + Math.sin(t * 1.4 + i) * 5, 340) - 10, y = (b * 190 + t * 24 * z) % 190 - 6; px(x, y, `rgba(255,255,255,${.5 + z * .3})`, z > 1.2 ? 2 : 1); }
    else if (kind === 'sand' || kind === 'dust') { const x = wrap(a * 340 - t * 90 * z - off * .6, 340) - 10, y = 70 + b * 96 + Math.sin(t * 2 + i) * 3; px(x, y, `rgba(252,220,160,${.25 + .3 * a})`, kind === 'sand' ? 3 : 1, 1); }
    else { const x = wrap(a * 340 - t * 7 * z - off * .6, 340) - 10, y = 30 + b * 120 + Math.sin(t * .9 + i * 2) * 7; px(x, y, `rgba(255,246,180,${(.35 + .45 * Math.sin(t * 2 + i * 3) ** 2) * (hd ? 1 : .6)})`); }
  }
}
function aurora() { g.save(); g.globalCompositeOperation = 'screen'; for (let b = 0; b < 2; b++) for (let x = 0; x < LW; x += 4) { const y = 34 + b * 15 + Math.sin(x * .021 + t * .25 + b * 2) * 13 + Math.sin(x * .05 - t * .17) * 5, a = .1 + .16 * (Math.sin(x * .09 + t * .7 + b * 3) * .5 + .5), h = 30 + 10 * Math.sin(x * .13 + t); for (let k = 0; k < 5; k++) { g.fillStyle = b ? `rgba(150,110,230,${a * (1 - k / 5)})` : `rgba(80,240,170,${a * 1.5 * (1 - k / 5)})`; g.fillRect(x * S, (Math.round(y) - k * Math.round(h / 5)) * S, 4 * S, Math.round(h / 5) * S); } } g.restore(); }

/* 배경 한 겹씩. x0~x1만 그려서 기후가 바뀔 때 두 풍경이 경계선을 사이에 두고 이어진다 */
function backdrop(id, p, x0, x1) {
  const s = need(id); g.save(); g.beginPath(); g.rect(x0, 0, x1 - x0, H); g.clip(); g.imageSmoothingEnabled = false;
  if (!s) { const k = g.createLinearGradient(0, 0, 0, GROUND); k.addColorStop(0, '#2c4a68'); k.addColorStop(1, '#e0b890'); g.fillStyle = k; g.fillRect(x0, 0, x1 - x0, H); g.fillStyle = '#5a4434'; g.fillRect(x0, GY * S - 24, x1 - x0, H); g.restore(); return; }
  const q = s.q, hd = level < 3, n = nightOf(id, p), hz = (a, b, y0, y1) => { const k = g.createLinearGradient(0, y0, 0, y1); k.addColorStop(0, a); k.addColorStop(1, b); g.fillStyle = k; g.fillRect(x0, y0, x1 - x0, y1 - y0); };
  if (id === 'bw') { g.drawImage(s.skyB, 0, 0, W, H); if (n > 0) { g.globalAlpha = n; g.drawImage(s.skyA, 0, 0, W, H); g.globalAlpha = 1; } } else g.drawImage(hd ? s.skyA : s.skyB, 0, 0, W, H);
  if (hd && q.aurora) aurora();
  loop(level < 2 ? s.farS : s.far, Math.round(off * .12) * S, 480 * S, x0, x1, level < 2);
  const hc = hd && n > .5 ? q.hd[q.hd.length - 1] : q.sky[2]; hz(rgba(hc, 0), rgba(hc, hd ? .5 : .32), 180, 420);
  loop(s.mid, Math.round(off * .38) * S, 640 * S, x0, x1, level < 2); hz(rgba(hc, hd ? 0 : .2), rgba(hc, hd ? .26 : .2), hd ? 240 : 0, 411);
  loop(s.near, off * S, SW * S, x0, x1, false);
  for (const [x, y] of s.smoke) { const X = wrap(x - off + 60, SW) - 60; if (X > LW + 20) continue; for (let k = 0; k < 6; k++) { const u = (t * .28 + k / 6) % 1, r = 2 + u * 5; px(X - r / 2 + u * 12 + Math.sin(k + t) * 2, y - u * 30, `rgba(${hd ? '190,196,210' : '240,240,244'},${(1 - u) * .42})`, r); } }
  g.restore();
}
const lampsOf = s => s.lights.map((l, i) => [wrap(l.x - off + 80, SW) - 80, l, i]).filter(([x]) => x < LW + 80);
const flick = i => .9 + .1 * Math.sin(t * 7 + i * 5) * Math.sin(t * 3.1 + i);
/* 빛 지도: 장면을 어둡게 누르고 등불·햇빛·주인공 둘레만 밝힌다 */
function lightMap(parts, spots) {
  lg.globalCompositeOperation = 'source-over'; lg.globalAlpha = 1;
  for (const [id, p, x0, x1] of parts) { const s = SC[id], n = nightOf(id, p), [gc, ga] = s ? s.q.grade : [0xffffff, 0], c = id === 'bw' ? mixc(mixc(0xffffff, 0xf0b070, .3), mixc(0xffffff, gc, ga), n) : mixc(0xffffff, gc, ga); lg.fillStyle = rgba(c, 1); lg.fillRect(x0 / S, 0, (x1 - x0) / S, LH); }
  const dk = lg.createLinearGradient(0, 138, 0, LH); dk.addColorStop(0, 'rgba(10,10,30,0)'); dk.addColorStop(1, 'rgba(10,10,30,.5)'); lg.fillStyle = dk; lg.fillRect(0, 138, LW, 42);
  lg.globalCompositeOperation = 'lighter';
  for (const [id, p, x0, x1] of parts) { const s = SC[id]; if (!s) continue; lg.save(); lg.beginPath(); lg.rect(x0 / S, 0, (x1 - x0) / S, LH); lg.clip(); const n = nightOf(id, p);
    if (s.q.rays) { lg.globalAlpha = .34 * Math.min(1, s.q.rays + .2); for (let x = -(off % 240); x < LW; x += 240) lg.drawImage(DAP, x, 126); lg.globalAlpha = 1; }
    if (n > 0) for (const [x, l, i] of lampsOf(s)) rad(lg, x, l.y, l.r * 1.35, l.c, l.a * 1.05 * flick(i) * n); lg.restore(); }
  for (const [x, y, r, c, a] of spots) rad(lg, x, y, r, c, a);
  g.globalCompositeOperation = 'multiply'; g.imageSmoothingEnabled = true; g.drawImage(lm, 0, 0, W, H);
  g.globalCompositeOperation = 'screen';
  for (const [id, p, x0, x1] of parts) { const s = SC[id], n = nightOf(id, p); if (!s) continue; g.save(); g.beginPath(); g.rect(x0, 0, x1 - x0, H); g.clip();
    if (n > 0) for (const [x, l, i] of lampsOf(s)) rad(g, x * S, l.y * S, l.r * S * .55, l.c, l.a * .42 * flick(i) * n);
    if (s.q.rays && level < 1) for (let i = 0; i < 7; i++) { const x = wrap(i * 170 - off * .5 * S + Math.sin(t * .3 + i) * 14, 1290) - 120, w = 26 + hash(i, 5) * 62, k = g.createLinearGradient(0, 0, 0, 430), a = s.q.rays * (.16 + .1 * Math.sin(t * .6 + i * 2)); k.addColorStop(0, `rgba(${s.q.sun},${a})`); k.addColorStop(1, `rgba(${s.q.sun},0)`); g.fillStyle = k; g.beginPath(); g.moveTo(x + 150, 0); g.lineTo(x + 150 + w, 0); g.lineTo(x + w * 1.5 - 40, 430); g.lineTo(x - 40, 430); g.fill(); }
    g.restore(); }
  if (level < 1) { bg.globalCompositeOperation = 'source-over'; bg.imageSmoothingEnabled = true; bg.drawImage(view, 0, 0, 120, 68); bg.globalCompositeOperation = 'multiply'; bg.drawImage(bl, 0, 0); g.globalAlpha = .38; g.drawImage(bl, 0, 0, W, H); g.globalAlpha = 1; }
  g.globalCompositeOperation = 'source-over'; g.imageSmoothingEnabled = false;
}
let vig = null;
function vignette() { if (!vig) { vig = mk(240, 135); const c = vig.getContext('2d'), v = c.createRadialGradient(120, 67, 62, 120, 72, 155); v.addColorStop(0, 'rgba(8,8,20,0)'); v.addColorStop(1, 'rgba(8,8,20,.6)'); c.fillStyle = v; c.fillRect(0, 0, 240, 135); } g.imageSmoothingEnabled = true; g.drawImage(vig, 0, 0, W, H); g.imageSmoothingEnabled = false; }

/* ---------- 움직이는 것들 ---------- */
const shadow = (x, w, a) => { w = Math.max(4, Math.round(w)); const X = Math.round(x - w / 2); px(X, GY + 1, `rgba(20,14,24,${a})`, w, 1); px(X + 2, GY + 2, `rgba(20,14,24,${a})`, w - 4, 1); px(X + 2, GY, `rgba(20,14,24,${a})`, w - 4, 1); };
/* 장애물 테두리: 밝은 선 바깥에 어두운 선을 한 겹 더 둘러 어떤 배경에서도 떨어져 보이게 한다 */
const OUT = {};
function outlined(key) {
  if (OUT[key]) return OUT[key]; const c = sp(key), w = c.width + 8, h = c.height + 8, m = mk(w, h), q = m.getContext('2d', { willReadFrequently: true }); q.drawImage(c, 4, 4);
  const im = q.getImageData(0, 0, w, h), d = im.data, on = new Uint8Array(w * h), far = new Uint8Array(w * h), out = new Uint8Array(w * h), near = (M, i, R) => { const X = i % w, Y = i / w | 0; for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const a = X + x, b = Y + y; if (Math.abs(x) + Math.abs(y) < R + 2 && a >= 0 && b >= 0 && a < w && b < h && M[b * w + a]) return true; } return false; };
  for (let i = 0; i < w * h; i++) on[i] = d[i * 4 + 3] > 60; for (let i = 0; i < w * h; i++) far[i] = !near(on, i, 2);
  const st = [0]; while (st.length) { const i = st.pop(); if (out[i] || !far[i]) continue; out[i] = 1; const X = i % w; if (X) st.push(i - 1); if (X < w - 1) st.push(i + 1); if (i >= w) st.push(i - w); if (i < w * (h - 1)) st.push(i + w); } // 바깥쪽만 두르고 뿔·꼬리 사이 좁은 틈은 그대로 둔다
  for (let i = 0; i < w * h; i++) { if (on[i] || !near(out, i, 2)) continue; const X = i % w, l = (X && on[i - 1]) || on[i + 1] || on[i - w] || on[i + w]; if (!l && !near(on, i, 1) && out[i]) continue; d.set(l ? [255, 246, 208, 255] : [26, 16, 24, 255], i * 4); }
  q.putImageData(im, 0, 0); return OUT[key] = m;
}
function drawOb(o) {
  const [n, fps, op] = FRAMES[o.key] || FRAMES.rock, key = `o:${FRAMES[o.key] ? o.key : 'rock'}:${n > 1 ? Math.floor(t * fps + (o.ph || 0)) % n : 0}`, c = sp(key), cx = wx(o.x + o.w / 2), bot = gyOf(o.y + o.h);
  if (o.dead) { g.globalAlpha = clamp(1.3 - o.deadT / .9, 0, 1); put(key, cx - c.width / 2, bot - c.height + 2, { fy: 1 }); g.globalAlpha = 1; for (let k = 0; k < 5; k++) { const a = k * 1.26 + o.deadT * 4, r = 6 + o.deadT * 20; star(cx + Math.cos(a) * r, bot - c.height / 2 + Math.sin(a) * r * .6, '#ffe070', o.deadT < .5 ? 2 : 1); } return; }
  if (!op.hang) { const air = GY - bot; shadow(cx, c.width * .72 - air * .2, air > 4 ? .24 : .4); } else shadow(cx, c.width * .7, .2);
  g.drawImage(outlined(key), Math.round(cx - c.width / 2 - 4) * S, (op.hang ? bot - c.height - 4 : bot - c.height - 2) * S, (c.width + 8) * S, (c.height + 8) * S);
}
/* 길 높이의 배경을 살짝 흐리게 눌러 장애물이 앞으로 나와 보이게 한다 */
function veil(parts) { for (const [id, , x0, x1] of parts) { const s = SC[id]; if (!s) continue; const c = mixc(s.q.sky[2], s.q.sky[1], .5), k = g.createLinearGradient(0, 150, 0, GY * S); k.addColorStop(0, rgba(c, 0)); k.addColorStop(.55, rgba(c, .3)); k.addColorStop(1, rgba(c, .34)); g.fillStyle = k; g.fillRect(x0, 150, x1 - x0, 139 * S - 150); } }
const star = (x, y, c, r = 1) => { px(x, y, c, 1); if (r > 1) { px(x - 1, y, c, 3, 1); px(x, y - 1, c, 1, 3); } if (r > 2) { px(x - 2, y, c, 5, 1); px(x, y - 2, c, 1, 5); } };
function drawIt(it) {
  const f = Math.floor(t * 6 + it.ph), x = wx(it.x), y = gyOf(it.y + Math.sin(t * 4 + it.ph) * 4), c = sp(`i:${it.type}:${f & 3}`), glow = { water: '120,200,255', warm: '255,150,90', heart: '255,120,150', gem: '255,214,90', card: '190,150,255', orb: '255,230,255' }[it.type];
  if (level < 3) { g.globalCompositeOperation = 'screen'; rad(g, x * S, y * S, it.type === 'gem' ? 34 : 62, glow, .55); g.globalCompositeOperation = 'source-over'; } else { g.globalAlpha = .35; px(x - 9, y - 9, `rgb(${glow})`, 18); g.globalAlpha = 1; }
  put(`i:${it.type}:${f & 3}`, x - c.width / 2, y - c.height / 2); if (it.type !== 'gem') for (let k = 0; k < 3; k++) { const a = t * 2 + k * 2.1; star(x + Math.cos(a) * 11, y + Math.sin(a) * 8, '#fff6c8', (f + k) % 3 ? 1 : 2); }
}
function drawSh(s) {
  const x = Math.round(s.x / S), y = gyOf(s.y);
  if (s.kind === 'wave') { g.globalAlpha = clamp(s.vx > 0 ? (660 - s.x) / 140 : (s.x - 28) / 120, 0, 1); const d = Math.sign(s.vx); for (let k = 0; k < 4; k++) { const h = 9 - k * 2; px(x - d * k * 3, GY - h, k ? 'rgba(230,200,150,.8)' : '#fff8e0', 2, h + 1); } for (let k = 0; k < 5; k++) px(x - 5 + k * 2 + hash(k, t * 12 | 0) * 2, GY - 4 - hash(k, t * 12 | 0, 2) * 6, '#e8c890', 2); g.globalAlpha = 1; return; }
  const c = sp(`s:${s.type}:${Math.floor(s.spin / 1.6) & 3}`), q = Math.floor(s.spin / (TAU / 4)) & 3; if (s.kind === 'high') shadow(x, 8, .25);
  g.save(); g.translate(x * S, y * S); g.rotate(-q * Math.PI / 2); g.drawImage(c, -c.width * S / 2, -c.height * S / 2, c.width * S, c.height * S); g.restore(); ring(x, y, s.r / S + 3, '#ff5a3c', .55 + .35 * Math.sin(t * 18));
}
function drawB(B, X, base, happy) {
  const run = bossRunning(B), walk = B.st === 'adv' && B.plan[0] && B.plan[0].t === 'move', tel = bossTel(B), f = happy ? 7 : run ? Math.floor(t * 16) % 6 : walk ? Math.floor(t * 8) % 6 : 6, key = `b:${B.id}:${f}`, c = sp(key);
  let x = X - (B.face === 1 ? 38 : 34) + (tel ? Math.round(Math.sin(t * 70)) : 0) - (B.st === 'throw' && B.cool > .35 ? 1 : 0), y = base - c.height + 2 + (B.st === 'idle' && Math.sin(t * 5) > .4 ? -1 : 0);
  if (!happy) shadow(X, Math.max(14, B.w / S * (1 + B.yo / 300)), .42);
  if (B.st === 'enter') { const q = clamp(B.t / .5, 0, 1), h = Math.max(1, Math.round(c.height * q)); g.drawImage(c, 0, 0, c.width, h, x * S, (base + 2 - h) * S, c.width * S, h * S); }
  else { if (B.st === 'dead') g.globalAlpha = Math.max(0, 1 - B.t / 1.4); else if (B.inv > 0 && Math.floor(B.inv * 14) % 2) g.globalAlpha = .4; if (happy) put(key, x, y); else { const m = outlined(key); g.save(); g.translate((x - 4) * S, (y - 4) * S); if (B.face === 1) { g.translate(m.width * S, 0); g.scale(-1, 1); } if (B.st === 'dead') { g.translate(0, m.height * S); g.scale(1, -1); } g.drawImage(m, 0, 0, m.width * S, m.height * S); g.restore(); } g.globalAlpha = 1; }
  if (happy) return;
  if (run) for (let k = 0; k < 6; k++) { const p = (t * 3 + k / 6) % 1; px(B.face === 1 ? X - 22 - p * 20 : X + 20 + p * 20, GY - 2 - p * 7 - (k & 1) * 2, `rgba(236,206,156,${.7 * (1 - p)})`, 2 + p * 4); }
  if (B.st === 'enter' && B.t < .9) for (let k = 0; k < 10; k++) { const a = k * TAU / 10, r = 10 + B.t * 30; px(X + Math.cos(a) * r - 3, base - 15 + Math.sin(a) * r * .6 - 3, `rgba(255,250,236,${.9 * (1 - B.t / .9)})`, 7); }
}
const kidX = () => Math.round((player.x + 18) / S);
function drawKidPx(id) {
  const p = player, x = kidX(), y = gyOf(p.y); let f = 7, bob = 0;
  if (p.inv > 0 && state === 'play' && Math.floor(p.inv * 12) % 2) return;
  if (G.fest) { f = Math.floor(t * 4) & 1 ? 11 : 9; bob = Math.round(Math.abs(Math.sin(t * 6)) * 3); } else if (p.slide) f = 8; else if (!p.onGround) f = 6; else f = Math.floor(t * 14) % 6;
  put(`k:${id}:${f}`, x - 20, y - 37 - bob);
  if (p.slide) for (let k = 0; k < 4; k++) px(x + 17 + k * 3, GY - 1 - ((t * 30 + k) % 3), 'rgba(255,255,255,.8)', k > 1 ? 1 : 2);
  else if (p.onGround && !G.fest && G.speed > 0) for (let k = 0; k < 3; k++) { const q = (t * 3 + k / 3) % 1; px(x - 7 - q * 16, GY - q * 5 - k, `rgba(250,240,220,${.45 * (1 - q)})`, 2); }
}
function drawFx() { // 반짝이·물방울·색종이
  for (const p of PART) { const a = Math.max(0, 1 - p.life / p.max), s = p.s * (1 + p.grow * p.life) / S, x = p.x / S, y = gyOf(p.y); g.globalAlpha = a;
    if (p.shape === 'ring') { ring(x, y, s + p.life * 46, p.c); g.globalAlpha = 1; continue; }
    if (p.shape === 'star') star(x, y, p.c, s > 1.3 && a > .4 ? 2 : 1); else if (p.shape === 'confetti') px(x, y, p.c, Math.sin(p.r * 2) > 0 ? 2 : 1, 1 + (Math.sin(p.r) > 0 ? 1 : 0)); else if (p.shape === 'heart') { px(x - 2, y - 1, p.c, 2, 2); px(x + 1, y - 1, p.c, 2, 2); px(x - 1, y, p.c, 3, 2); px(x, y + 2, p.c); } else if (p.shape === 'drop') px(x, y, p.c, 1, 2); else px(x - s / 2, y - s / 2, p.c, clamp(Math.round(s * 1.4), 1, 6)); }
  g.globalAlpha = 1;
}
function windLines() { if (RM || state !== 'play' || G.speed < 470 || G.fest) return; const k = clamp((G.speed - 470) / 170, 0, 1); for (let i = 0; i < 12; i++) { const y = 26 + hash(i, 3) * 116, len = 12 + hash(i, 4) * 26, x = LW - ((t * (300 + hash(i, 5) * 200) + hash(i, 6) * LW) % (LW + len)); px(x, y, `rgba(255,255,255,${.3 * k})`, len, 1); } }

/* ---------- 날씨 ---------- */
const mist = (rgb, a) => { const x = player.x + 18, y = player.y - 30, k = g.createRadialGradient(x, y, 50, x, y, 430); k.addColorStop(0, `rgba(${rgb},${a * .12})`); k.addColorStop(1, `rgba(${rgb},${a})`); g.fillStyle = k; g.fillRect(0, 0, W, H); };
function blow(n, vx, vy, c, w, h) { for (let i = 0; i < n; i++) { const k = .75 + hash(i, 1) * .5, x = wrap(hash(i, 2) * 400 + vx * k * t, 400) - 40, y = wrap(hash(i, 3) * LH + vy * k * t, LH); px(x, y, c, w, h); } }
function weatherPx(id) {
  const e = G.event; if (!e) return; const k = Math.max(0, Math.min(1, e.t / 1.2, (e.dur - e.t) / 1.2));
  if (id === 'af') { g.fillStyle = `rgba(40,64,96,${.3 * k})`; g.fillRect(0, 0, W, H); blow(200 * k | 0, -40, 366, 'rgba(210,232,248,.6)', 1, 6); for (let i = 0; i < 26 * k; i++) px(hash(i, t * 10 | 0) * LW, GY - 3 + hash(i, t * 10 | 0, 2) * 20, 'rgba(230,244,255,.7)', 3, 1); }
  else if (id === 'aw') { for (let i = 0; i < 60 * k; i++) { const q = (t * .5 + hash(i, 1)) % 1; px(wrap(hash(i, 2) * 380 - t * 60, 380) - 30, GY - q * 42, `rgba(228,184,120,${.5 * (1 - q)})`, 4 + q * 8); } }
  else if (id === 'bw') { mist('224,158,92', .76 * k); blow(140 * k | 0, -300, 20, 'rgba(255,226,170,.75)', 7, 1); }
  else if (id === 'bs') { mist('208,172,104', .7 * k); blow(110 * k | 0, -166, 10, 'rgba(244,212,150,.85)', 2, 1); }
  else if (id === 'cs') { const q = g.createLinearGradient(0, 0, 0, GROUND); q.addColorStop(0, `rgba(120,84,80,${.66 * k})`); q.addColorStop(1, `rgba(255,136,64,${.34 * k})`); g.fillStyle = q; g.fillRect(0, 0, W, GROUND); blow(70 * k | 0, -66, -40, 'rgba(255,176,80,.95)', 1, 1); blow(26 * k | 0, -50, -60, 'rgba(255,90,40,.9)', 2, 2); }
  else if (id === 'cfb') mist('206,214,220', .78 * k);
  else if (id === 'df') { blow(240 * k | 0, -54, 54, 'rgba(255,255,255,.95)', 2, 2); mist('214,226,242', .6 * k); }
  else if (id === 'et') { blow(300 * k | 0, -300, 40, 'rgba(255,255,255,.9)', 5, 1); mist('214,228,242', .76 * k); }
}

/* ---------- 글자와 상자: 갈무리11 12픽셀을 480x270 점에 맞춰 찍는다 ---------- */
const TX = new Map(), tc = mk(480, 60), tg = tc.getContext('2d', { willReadFrequently: true }); 
try { document.fonts.load('12px Galmuri11', '기후 러너').then(f => { if (f.length) TX.clear(); }); } catch (e) {}
const textW = (s, k = 1) => { tg.font = `${12 * k}px Galmuri11`; return tg.measureText(s).width; };
function glyphs(s, c, k, ol) { // 글자를 한 번 찍어 두고 다시 쓴다
  const key = `${s}|${c}|${k}|${ol || ''}`; let e = TX.get(key); if (e) { TX.delete(key); TX.set(key, e); return e; }
  const w = Math.ceil(textW(s, k)) + 4 * k + 2, h = 16 * k + 2; if (tc.width < w || tc.height < h) { tc.width = Math.max(tc.width, w); tc.height = Math.max(tc.height, h); } tg.clearRect(0, 0, w, h); tg.font = `${12 * k}px Galmuri11`; tg.textBaseline = 'alphabetic'; tg.fillStyle = '#000'; tg.fillText(s, 2 * k, 12 * k);
  const im = tg.getImageData(0, 0, w, h), d = im.data, on = new Uint8Array(w * h), col = parseInt(c.slice(1), 16), oc = ol ? parseInt(ol.slice(1), 16) : 0, set = (i, q) => { d[i * 4] = q >> 16; d[i * 4 + 1] = (q >> 8) & 255; d[i * 4 + 2] = q & 255; d[i * 4 + 3] = 255; };
  for (let i = 0; i < on.length; i++) { on[i] = d[i * 4 + 3] > 110 ? 1 : 0; d[i * 4 + 3] = 0; }
  if (ol) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on[y * w + x]) for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) { const X = x + i, Y = y + j; if (X >= 0 && X < w && Y >= 0 && Y < h && (Math.abs(i) + Math.abs(j) < 2 * k || k === 1)) set(Y * w + X, oc); }
  for (let i = 0; i < on.length; i++) if (on[i]) set(i, col);
  e = mk(w, h); e.getContext('2d').putImageData(im, 0, 0); TX.set(key, e); if (TX.size > 260) TX.delete(TX.keys().next().value); return e;
}
const tx = (s, x, y, c = '#fff2d8', k = 1, al = 'left', ol) => { s = String(s); const e = glyphs(s, c, k, ol), w = e.width - 4 * k - 2; if (al === 'center') x -= w / 2; else if (al === 'right') x -= w; g.imageSmoothingEnabled = false; g.drawImage(e, Math.round(x - 2 * k) * 2, Math.round(y - 12 * k) * 2, e.width * 2, e.height * 2); };
const ur = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x * 2, y * 2, w * 2, h * 2); };
const box = (x, y, w, h, c = '#2a2233', e = '#8a6a44') => { ur(x + 2, y, w - 4, h, '#15111c'); ur(x, y + 2, w, h - 4, '#15111c'); ur(x + 1, y + 1, w - 2, h - 2, '#15111c'); ur(x + 2, y + 1, w - 4, h - 2, e); ur(x + 1, y + 2, w - 2, h - 4, e); ur(x + 2, y + 2, w - 4, h - 4, c); ur(x + 2, y + h - 4, w - 4, 2, 'rgba(0,0,0,.22)'); ur(x + 2, y + 2, w - 4, 1, 'rgba(255,255,255,.1)'); };
const wrapTx = (s, w) => { const out = []; let ln = ''; for (const wd of s.split(' ')) { if (ln && textW(ln + ' ' + wd) > w) { out.push(ln); ln = wd; } else ln = ln ? ln + ' ' + wd : wd; } if (ln) out.push(ln); return out; };
const HEART = ['.11.11.', '1221111', '1211111', '1111111', '.11111.', '..111..', '...1...'];
const heart = (x, y, on, c = '#f0485c') => HEART.forEach((r, j) => { for (let i = 0; i < 7; i++) if (r[i] !== '.') ur(x + i, y + j, 1, 1, on ? (r[i] === '2' ? '#ffc8d0' : c) : '#54485e'); });
const GOOD = '#a8e088', HOT = '#ff8c6c', COLD = '#84ccf8', SUB = '#cdb894';
function hudPx() {
  const z = ZONES[G.zi], zp = G.zoneDist / ZONE_LEN, ev = !!G.event;
  box(6, 6, 106, 34); for (let k = 0; k < Math.max(3, G.hearts); k++) heart(13 + k * 9, 12, k < G.hearts, k > 2 ? '#ff6ca0' : undefined); tx(`${Math.floor(G.dist / 10).toLocaleString()} m`, 106, 20, SUB, 1, 'right'); tx(`점수 ${score().toLocaleString()}`, 13, 34);
  box(116, 6, 218, 34); ZONES.forEach((zz, n) => { const x = 121 + n * 26; ur(x, 11, 25, 7, '#0e0a14'); g.globalAlpha = n === G.zi ? 1 : .45; ur(x + 1, 12, 23, 5, zz.kc); g.globalAlpha = 1; if (n === G.zi) ur(x + 1, 12, 23, 1, '#ffffff'); }); { const x = Math.round(121 + (G.zi + clamp(zp, 0, 1)) * 26); ur(x - 2, 8, 5, 2, '#fff'); ur(x - 1, 10, 3, 1, '#fff'); ur(x, 11, 1, 1, '#fff'); }
  tx(`${z.code} ${z.name} · 바깥 ${z.amb(zp, ev)}°C`, 225, 34, '#fff2d8', 1, 'center');
  const hot = G.temp > 38.5, cold = G.temp < 36, c = hot ? HOT : cold ? COLD : '#fff2d8'; box(338, 6, 136, 34); tx(`체온 ${G.temp.toFixed(1)}°C`, 345, 20, c); tx(hot ? '더워요!' : cold ? '추워요!' : '좋아요', 467, 20, hot || cold ? c : GOOD, 1, 'right');
  const bx = 345, bw = 122, at = v => Math.round(clamp((v - 35) / 4.5, 0, 1) * bw); ur(bx - 1, 26, bw + 2, 8, '#0e0a14'); ur(bx, 27, at(36), 6, '#5cb4ec'); ur(bx + at(36), 27, at(38.5) - at(36), 6, '#78c45c'); ur(bx + at(38.5), 27, bw - at(38.5), 6, '#f0684c'); ur(bx, 27, bw, 1, 'rgba(255,255,255,.35)'); { const x = bx + clamp(at(G.temp), 2, bw - 2); ur(x - 3, 24, 6, 12, '#15111c'); ur(x - 2, 25, 4, 10, '#ffffff'); }
  /* 콤보와 무지개 구슬 */
  let x = 6; if (G.combo > 0) { const m = mult(), left = (G.nextFever || FEVER_AT) - G.combo, near = !(G.fever > 0) && left > 0 && left <= 10; box(6, 44, 88, near ? 34 : 20); ur(10, 48, 20, 12, ['#6a5c70', '#4c8a48', '#c08414', '#d8642c', '#d03c2c'][m - 1]); tx(`×${m}`, 20, 58, '#ffffff', 1, 'center'); tx(`콤보 ${G.combo}`, 35, 58); if (near) tx(`피버까지 ${left}`, 12, 73, '#d0b0ff'); x = 98; }
  box(x, 44, 78, 20); for (let k = 0; k < 2; k++) { if (k < G.orbs) g.drawImage(sp(`i:orb:${Math.floor(t * 5) % 4}`), (x + 5 + k * 15) * 2, 47.5 * 2, 26, 26); else { ur(x + 8 + k * 15, 50, 8, 8, '#54485e'); ur(x + 9 + k * 15, 51, 6, 6, '#3a3046'); } } tx('Space', x + 36, 58, SUB);
}
function bossPx() { const B = G.boss; if (!B) return; const w = Math.round(textW(B.s.name)) + 22 + B.maxHp * 11, x = 240 - w / 2; box(x, 44, w, 20, '#3a1c28', '#c0584c'); tx(B.s.name, x + 8, 58, '#ffe0d0'); for (let k = 0; k < B.maxHp; k++) heart(x + w - 14 - (B.maxHp - 1 - k) * 11, 50, k < B.hp); }
function feverPx() { if (!(G.fever > 0)) return; const k = clamp(G.fever / FEVER_T, 0, 1), c = ['#ff8fb4', '#ffd75a', '#9fe8a0', '#7cc8f8', '#c0a0f8'], o = Math.floor(t * (RM ? 2 : 10)); g.globalAlpha = .75; for (let i = 0; i < 60; i++) { ur(i * 8, 0, 8, 3, c[(i + o) % 5]); ur(i * 8, 267, 8, 3, c[(i + 60 - o % 5) % 5]); } for (let i = 0; i < 34; i++) { ur(0, i * 8, 3, 8, c[(i + 60 - o % 5) % 5]); ur(477, i * 8, 3, 8, c[(i + o) % 5]); } g.globalAlpha = 1; box(180, 244, 120, 20); for (let i = 0; i < 5; i++) ur(185 + i * 22, 248, clamp(Math.round(110 * k) - i * 22, 0, 22), 11, c[i]); tx(`피버 ×2 · ${Math.ceil(G.fever)}초`, 240, 258, '#ffffff', 1, 'center', '#241830'); }
function cardPx() {
  const b = G.banner; if (b.t > CARD_T) return; const a = clamp(Math.min(b.t / .4, (CARD_T - b.t) / .6), 0, 1), z = ZONES[G.zi], w = 320, x = 92, ls = wrapTx(z.fact, w - 26), h = 76 + ls.length * 16, y = 46 + Math.round((1 - a) * 6);
  g.globalAlpha = a; box(x, y, w, h); ur(x + 10, y + 10, 46, 46, '#15111c'); ur(x + 12, y + 12, 42, 42, z.kc); ur(x + 12, y + 12, 42, 2, 'rgba(255,255,255,.35)'); tx(z.code, x + 33, y + 12 + (z.code.length > 2 ? 27 : 31), z.kt, z.code.length > 2 ? 1 : 2, 'center');
  tx(`${z.name} 기후`, x + 66, y + 30, '#ffe9b0', 2); tx(z.place, x + 66, y + 46, SUB); tx(z.stats, x + 66, y + 61, GOOD); ls.forEach((l, i) => tx(l, x + 13, y + 80 + i * 16)); g.globalAlpha = 1;
}
function toastPx() { const q = G.toast; if (!q || q.t > 2.6) return; g.globalAlpha = clamp(Math.min(q.t / .15, (2.6 - q.t) / .5), 0, 1); const k = textW(q.text, 2) > 440 ? 1 : 2, y = 140 - Math.round(Math.max(0, .18 - q.t) * 60), ls = wrapTx(q.sub || '', 440); tx(q.text, 240, y, '#ffd75a', k, 'center', '#2a1a20'); ls.forEach((l, i) => tx(l, 240, y + 19 + i * 15, '#ffffff', 1, 'center', '#2a1a20')); g.globalAlpha = 1; }
const bubble = (s, x, y, c = '#d83c2c') => { const w = textW(s) + 14; x = Math.round(x); y = Math.round(y); ur(x - w / 2 - 1, y - 15, w + 2, 20, '#15111c'); ur(x - w / 2, y - 14, w, 18, '#fff8e4'); ur(x - 3, y + 4, 7, 2, '#15111c'); ur(x - 2, y + 3, 5, 2, '#fff8e4'); ur(x - 1, y + 6, 3, 2, '#15111c'); tx(s, x, y, c, 1, 'center'); };
function bunting(y0, sag, n) { const c = ['#f0607c', '#ffd34a', '#58b4ec', '#7cc860', '#b48cf0']; for (let x = 0; x < LW; x++) px(x, y0 + Math.sin(x / LW * Math.PI) * sag, '#5a3c28'); for (let k = 0; k < n; k++) { const x = Math.round((k + .5) / n * LW), y = Math.round(y0 + Math.sin(x / LW * Math.PI) * sag) + 1, o = Math.sin(t * 4 + k) > 0 ? 1 : 0; for (let j = 0; j < 5; j++) px(x - 3 + (j >> 1) + (j > 2 ? o : 0), y + j, c[k % 5], 7 - (j >> 1) * 2 - (j & 1), 1); } }
function festPx(id) {
  const o = id === 'df' ? Math.round(Math.sin(t * 1.2) * 8) : 0;
  for (let i = 0; i < 5; i++) { const x = 116 + i * 27 + o, j = id === 'aw' ? Math.abs(Math.sin(t * 4.5 + i * 1.1)) * 10 : Math.abs(Math.sin(t * 6 + i * 1.3)) * (id === 'cfb' ? 4 : 2); shadow(x, 14 - j * .4, .4); put(`d:${id}:${i}:${Math.floor(t * 5 + i) & 3}`, x - 19, GY - 44 - j); }
}
function festCard(id) { const a = Math.min(1, G.fest.t / .5); for (const p of G.fest.petals) px(p.x / S, p.y / S, p.c, Math.sin(p.r) > 0 ? 2 : 1, Math.cos(p.r) > 0 ? 2 : 1); bunting(30, 9, 22); g.globalAlpha = a; const w = Math.max(200, textW(FEST[id]) + 28); box(240 - w / 2, 76, w, 54, '#3a2438', '#e0a040'); tx('보스 퇴치!!', 240, 105, '#ffd34a', 2, 'center'); tx(FEST[id], 240, 121, '#fff2d8', 1, 'center'); g.globalAlpha = 1; }

/* ---------- 한 장면 ---------- */
function world(id, p, actors) {
  const fade = actors && G.fade < 1 && G.prevZi >= 0, bx = fade ? Math.round((1 - G.fade) * 340) * S : 0, parts = fade ? [[ZONES[G.prevZi].id, 1, 0, Math.min(W, bx)], [id, p, Math.min(W, bx), W]] : [[id, p, 0, W]];
  for (const q of parts) if (q[3] > q[2]) backdrop(...q);
  if (fade) for (let y = 0; y < LH; y += 2) { const e = hash(y, 3) * 6; px(bx / S - 2 - e, y, 'rgba(255,246,220,.5)', 2 + e, 2); px(bx / S + e, y + 1, 'rgba(255,246,220,.35)', 2, 1); }
  return parts.filter(q => q[3] > q[2]);
}
function finish(id, p, parts, spots) {
  const hd = level < 3, s = SC[id]; if (hd) lightMap(parts, spots); else if (id === 'bw' && nightOf(id, p) > 0) { g.globalCompositeOperation = 'multiply'; g.fillStyle = rgba(mixc(0xffffff, 0x7c84c0, .7 * nightOf(id, p)), 1); g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; }
  if (s) { fxLoop(hd ? s.q.fx : s.q.fxB, hd); if (hd && parts.length === 1) loop(level ? s.fg : s.fgS, Math.round(off * 1.35) * S, 660 * S, 0, W, level < 1, 15); } g.imageSmoothingEnabled = false; if (hd) vignette();
}
function playScene() {
  const id = ZONES[G.zi].id, p = G.zoneDist / ZONE_LEN, pits = G.obs.filter(o => o.pit); off = Math.floor(scroll / S); const parts = world(id, p, true); veil(parts);
  for (const o of pits) { const w = Math.round(o.w / S), key = `p:${o.key}:${w}:${Math.floor(t * 3) % 3}`; put(key, wx(o.x) - 8, GY - 12); }
  for (const f of G.puffs || []) { const a = 1 - f.t / .45; for (let k = 0; k < 6; k++) { const q = k * TAU / 6; px(f.x / S + Math.cos(q) * (2 + f.t * 17) - 1, gyOf(f.y) + Math.sin(q) * (1 + f.t * 10) - 1, `rgba(240,222,190,${.85 * a})`, 1 + a * 4); } }
  const B = G.boss;
  const over = pits.some(o => player.x + 18 > o.x && player.x + 18 < o.x + o.w), ky = gyOf(player.y); if (!over) shadow(kidX(), Math.max(8, 18 - (GY - ky) / 6), .42);
  if (G.fest) festPx(id);
  const spots = [[kidX(), ky - 20, 48, '255,240,220', .38]]; if (B) spots.push([Math.round((B.x + B.w / 2) / S), GY - 20, 56, '255,214,190', .34]); if (G.fest) spots.push([170, GY - 24, 110, '255,214,150', .5]); for (const o of G.obs) if (!o.pit && !o.dead) spots.push([wx(o.x + o.w / 2), gyOf(o.y + o.h / 2), 30, '255,232,210', .2]);
  finish(id, p, parts, spots); for (const o of G.obs) { if (!o.pit) drawOb(o); else { const x = wx(o.x), w = Math.round(o.w / S); for (const X of [x - 3, x + w]) { px(X - 1, GY - 1, '#1a1018', 5, 7); px(X, GY, '#fff6d0', 3, 5); } } } if (B) drawB(B, Math.round((B.x + B.w / 2) / S), gyOf(GROUND + B.yo)); drawKidPx(id);
  for (const it of G.items) drawIt(it); for (const s of G.shots) drawSh(s); for (const o of G.orbsOut || []) drawIt({ type: 'orb', x: o.x, y: o.y, ph: 0 });
  drawFx(); windLines(); weatherPx(id);
  if (state === 'title') { flush(); return; }
  if (!G.fest && (G.temp > 38.6 || G.temp < 35.9)) { const k = G.temp > 38.6 ? (G.temp - 38.6) / .9 : (35.9 - G.temp) / .9, c = G.temp > 38.6 ? '255,90,60' : '110,184,250', q = g.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, H * .95); q.addColorStop(0, `rgba(${c},0)`); q.addColorStop(1, `rgba(${c},${Math.min(.6, .2 + k * .45) * (RM ? 1 : .65 + .35 * Math.sin(t * 8))})`); g.fillStyle = q; g.fillRect(0, 0, W, H); }
  flush();
  if (B && bossTel(B) && Math.sin(t * 20) > -.5) bubble('!', (B.x + B.w * (B.face === 1 ? .8 : .2)) / 2, (GROUND + B.yo - B.h - 46) / 2);
  if (G.obs.some(o => o.key === 'herd' && o.x > W - 40) || (G.nextObj && G.nextObj.key === 'herd' && G.since > G.gap - G.speed * 1.3)) { if (Math.sin(t * 14) > -.4) bubble('누 떼!', 440, 168); }
  for (const pp of G.pops) { g.globalAlpha = Math.min(1, 2 - pp.t * 2); tx(pp.text, pp.x / 2, pp.y / 2 + 4, /^#[0-9a-f]{6}$/i.test(pp.c) ? BRIGHT[pp.c] || pp.c : '#ffffff', pp.big ? 2 : 1, 'center', '#1c1420'); } g.globalAlpha = 1;
  if (G.fest) festCard(id); hudPx(); feverPx(); bossPx(); cardPx(); toastPx();
}
const BRIGHT = { '#8a7563': '#f0dcc0', '#a08c78': '#f0e0cc', '#e8573a': '#ff9a70', '#4f9150': '#a8f090', '#9a7ed0': '#d8b8ff', '#3f9be0': '#90d8ff', '#ef7a45': '#ffb080', '#ff6f8f': '#ff98b4', '#f0a91a': '#ffdc60' };
function introScene() {
  const z = ZONES[introZ], id = z.id; off = Math.floor(scroll / S); const parts = world(id, .25, false), pop = clamp((4.2 - introNext) / .3, 0, 1), f = Math.floor(t * 5) & 1 ? 9 : 10, c = sp(`k:${id}:${f}`), x = 136, k = Math.max(1, Math.round(pop * 2 * 3) / 3) * S * 1, hop = Math.round(Math.abs(Math.sin(t * 3)) * 2) * 2; off = Math.floor(scroll / S);
  shadow(x, 34, .45); g.imageSmoothingEnabled = false; g.drawImage(c, Math.round(x * S - c.width * k / 2), Math.round((GY + 2) * S - 37 * k - hop * S / 2), c.width * k, c.height * k);
  finish(id, .25, parts, [[x, GY - 40, 90, '255,240,214', .5]]); drawFx(); flush();
  const q = clamp(introT / .6, 0, 1), y = 78 - Math.round((1 - easeBack(q)) * 70); tx('기후 러너', 240, y, '#ffcf5a', 4, 'center', '#2a1a20'); ZONES.forEach((zz, i) => { ur(160 + i * 20, y + 10, 19, 7, '#1c1420'); ur(161 + i * 20, y + 11, 17, 5, zz.kc); ur(161 + i * 20, y + 11, 17, 1, 'rgba(255,255,255,.4)'); });
  if (pop >= 1) { const s = '안녕! 같이 달려 볼래?', w = textW(s) + 22, bx = 242, by = 128; box(bx, by, w, 24, '#fff8e4', '#dcc497'); ur(bx - 4, by + 11, 6, 4, '#15111c'); ur(bx - 2, by + 12, 6, 2, '#fff8e4'); tx(s, bx + 11, by + 16, '#3c2a1e'); tx(`${z.code} ${z.name} 기후`, bx + 4, by + 40, '#ffffff', 1, 'left', '#1c1420'); }
  if (introT > .8) { box(160, 236, 160, 24); if (Math.sin(t * 4) > -.6) tx('화면을 누르면 시작해요', 240, 252, '#ffe9b0', 1, 'center'); }
}
function endScene() {
  const T = G.endT || 0, s = need('end'); off = 0; g.imageSmoothingEnabled = false; if (s) g.drawImage(s.sky, 0, 0, W, H); else { g.fillStyle = '#7c4c90'; g.fillRect(0, 0, W, H); } bunting(12, 12, 24); bunting(4, 7, 20);
  (G.endBosses || []).forEach((B, i) => { B.face = -1; drawB(B, 30 + i * 37, 112 - Math.round(Math.abs(Math.sin(t * 5 + i * .8)) * 5), true); });
  END_ROW.forEach((id, k) => { const x = 24 + k * 34; if (id) { shadow(x, 14, .4); put(`d:${id}:${k % 5}:${Math.floor(t * 5 + k) & 3}`, x - 19, GY - 44 - Math.round(Math.abs(Math.sin(t * 6 + k * 1.3)) * 3)); return; } const oi = Math.floor(T / 1.2) % ZONES.length, j = Math.round(Math.abs(Math.sin(t * 5)) * 8); if (oi !== endOutfit) { endOutfit = oi; emit(10, { x: x * S, y: GROUND - 50, shape: 'star', c: ['#ffd75a', '#ffffff', '#ff8fb1'], g: 0, sp: 120, max: .5, s: 3.5 }); } shadow(x, 18 - j * .5, .4); put(`k:${ZONES[oi].id}:${j > 4 ? 11 : 9}`, x - 20, GY - 37 - j); });
  if (level < 3) { g.globalCompositeOperation = 'screen'; if (s) for (const l of s.lights) rad(g, l.x * S, l.y * S, 56, l.c, .6 * flick(l.x)); g.globalCompositeOperation = 'source-over'; vignette(); } drawFx(); flush();
  const y = 34 + Math.round((1 - easeBack(clamp(T / .6, 0, 1))) * -60), line = `점수 ${score().toLocaleString()} · 퀴즈 정답 ${G.quizRight}/${G.quizTotal} · 보스 퇴치 ${G.bossKills} · 도감 ${CARDSTATE.size}/${ZONES.length * 5}장`, w = Math.max(310, textW(line) + 26); box(240 - w / 2, y, w, 52, '#3a2438', '#e0a040'); tx('모든 기후를 횡단했어요!', 240, y + 28, '#ffd34a', 2, 'center'); tx(line, 240, y + 44, '#fff2d8', 1, 'center');
  if (T > 2.5) for (const b of END_BTNS) { box(b.x / 2, b.y / 2, b.w / 2, b.h / 2, b.id === 'go' ? '#3c7c3c' : '#5a4a3c', b.id === 'go' ? '#8cd070' : '#c8a878'); tx(b.label, (b.x + b.w / 2) / 2, (b.y + b.h / 2) / 2 + 5, '#ffffff', 1, 'center'); }
}
function frame() {
  level = rsStep === 1 ? 0 : rsStep; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  begin(); if (state === 'ending') endScene(); else if (state === 'intro') introScene(); else playScene();
  let dx = 0, dy = 0; if (state !== 'ending' && state !== 'intro') { if (G.shake > 0) { dx = (Math.random() - .5) * 12 * G.shake / .3; dy = (Math.random() - .5) * 8 * G.shake / .3; } else if (!RM && state === 'play' && G.obs.some(o => o.key === 'herd' && !o.dead)) { dx = Math.sin(t * 53) * .8; dy = Math.sin(t * 41) * 1.6; } if (G.flash > 0) { g.fillStyle = `rgba(${G.flashC},${G.flash * (RM ? .5 : 1.2)})`; g.fillRect(0, 0, W, H); } }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(view, Math.round(dx) * K, Math.round(dy) * K, cv.width, cv.height);
}
/* 도감 그림: 원래 그림을 작게 그려 점으로 바꾼다 */
function pixelate(c, w, h, draw) { const a = mk(w, h), q = a.getContext('2d', { willReadFrequently: true }); draw(q, w, h); const im = q.getImageData(0, 0, w, h), d = im.data; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const e = dith(x, y) * 9; for (let k = 0; k < 3; k++) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; d[i + k] = Math.round(clamp(l + (d[i + k] - l) * 1.12 + e, 0, 255) / 17) * 17; } d[i + 3] = 255; } q.putImageData(im, 0, 0); c.width = w; c.height = h; c.getContext('2d').drawImage(a, 0, 0); }
const kidTo = (c, id) => { const a = sp(`k:${id}:9`); c.width = a.width; c.height = a.height; c.getContext('2d').drawImage(a, 0, 0); };
return { frame, prepare, pixelate, kidTo, ready: id => !!SC[id] };
