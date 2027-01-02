/* ---------- 픽셀 도구: 모든 그림은 320x180 작은 화면에 점으로 찍고 3배로 키운다 ---------- */
const LW = 320, LH = 180, GY = 151, BACK = 137; // GY: 발이 닿는 줄, BACK: 길 뒤쪽 가장자리
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const P = s => s.split(' ').map(h => parseInt(h, 16)); // 색 띠: 어두운 색 → 밝은 색
const mixc = (a, b, k) => { const f = s => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * k); return f(16) << 16 | f(8) << 8 | f(0); };
const hash = (x, y = 0, s = 0) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const wrap = (x, w) => ((x % w) + w) % w;
function vnoise(x, y, s, per, seed = 0) { // per: 가로로 이어 붙는 주기(격자 칸 수)
  const gx = x / s, gy = y / s, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const H = (i, j) => hash(wrap(i, per), j, seed);
  return (H(x0, y0) * (1 - sx) + H(x0 + 1, y0) * sx) * (1 - sy) + (H(x0, y0 + 1) * (1 - sx) + H(x0 + 1, y0 + 1) * sx) * sy;
}
const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const dith = (x, y) => (BAY[(y & 3) * 4 + (x & 3)] + .5) / 16 - .5;
class Lay {
  constructor(w, h) { this.w = w; this.h = h; this.img = new ImageData(w, h); this.d = new Uint32Array(this.img.data.buffer); this.lights = []; }
  set(x, y, c) { x = Math.round(x); y = Math.round(y); if (y < 0 || y >= this.h) return; this.d[y * this.w + wrap(x, this.w)] = 0xff000000 | (c & 255) << 16 | (c & 0xff00) | c >> 16; }
  has(x, y) { return y >= 0 && y < this.h && x >= 0 && x < this.w && this.d[y * this.w + x] !== 0; }
  get(x, y) { const v = this.d[y * this.w + wrap(x, this.w)]; return (v & 255) << 16 | (v & 0xff00) | (v >> 16) & 255; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); }
  line(x0, y0, x1, y1, c, t = 1) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let i = 0; i <= n; i++) { const x = Math.round(x0 + (x1 - x0) * i / n), y = Math.round(y0 + (y1 - y0) * i / n); this.rect(x - (t >> 1), y - (t >> 1), t, t, c); } }
  ell(cx, cy, rx, ry, c) { for (let y = Math.floor(-ry); y <= ry; y++) for (let x = Math.floor(-rx); x <= rx; x++) if ((x / (rx + .3)) ** 2 + (y / (ry + .3)) ** 2 <= 1) this.set(cx + x, cy + y, c); }
  ball(cx, cy, rx, ry, r) { for (let y = Math.floor(-ry); y <= ry; y++) for (let x = Math.floor(-rx); x <= rx; x++) { const nx = x / (rx + .3), ny = y / (ry + .3); if (nx * nx + ny * ny <= 1) this.set(cx + x, cy + y, r[clamp(Math.round((.55 - nx * .25 - ny * .5) * (r.length - 1) + dith(cx + x, cy + y) * .5), 0, r.length - 1)]); } }
  map(x, y, rows, pal) { rows.forEach((s, j) => { for (let i = 0; i < s.length; i++) { const c = pal[s[i]]; if (c !== undefined) this.set(x + i, y + j, c); } }); }
  outline(c) { const o = this.d.slice(), w = this.w, h = this.h, v = 0xff000000 | (c & 255) << 16 | (c & 0xff00) | c >> 16;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (o[y * w + x]) continue; if ((x && o[y * w + x - 1]) || (x < w - 1 && o[y * w + x + 1]) || (y && o[(y - 1) * w + x]) || (y < h - 1 && o[(y + 1) * w + x])) this.d[y * w + x] = v; } return this; }
  put(s, x, y, flip) { for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) if (s.d[j * s.w + i]) this.set(x + (flip ? s.w - 1 - i : i), y + j, s.get(i, j)); }
  light(x, y, r, c = '255,176,84', a = 1) { this.lights.push({ x, y, r, c, a }); }
  cv() { const c = document.createElement('canvas'); c.width = this.w; c.height = this.h; c.getContext('2d').putImageData(this.img, 0, 0); return c; }
}
const spr = (w, h, fn, ol) => { const l = new Lay(w, h); fn(l); return ol === undefined ? l : l.outline(ol); };

/* 잎 덩어리: 둥근 덩어리마다 왼쪽 위가 밝고 오른쪽 아래가 어둡게, 2~3점짜리 잎 무늬를 섞는다 */
function clump(L, cx, cy, rx, ry, r, seed = 1) {
  const n = r.length - 1;
  for (let y = -ry - 1; y <= ry + 1; y++) for (let x = -rx - 1; x <= rx + 1; x++) {
    const nx = x / rx, ny = y / ry, d = nx * nx + ny * ny, e = hash(Math.floor((x + 99) / 2), Math.floor((y + 99) / 2), seed);
    if (d > .72 + e * .42) continue;
    const leaf = hash(Math.floor((x + (y >> 1) + 99) / 2), y + 99, seed + 7);
    L.set(cx + x, cy + y, r[clamp(Math.round((.56 - nx * .22 - ny * .46 + (leaf - .5) * .5) * n), 0, n)]);
  }
}
function foliage(L, cx, cy, rx, ry, r, seed = 1, size = rx < 11 ? .62 : 1) {
  const k = Math.max(5, Math.round(rx * ry / 26 / size)), a = [];
  for (let i = 0; i < k; i++) { const t = hash(i, 1, seed) * TAU, q = Math.sqrt(hash(i, 2, seed)) * .78; a.push([cx + Math.cos(t) * q * rx, cy + Math.sin(t) * q * ry, 4 * size + hash(i, 3, seed) * 4 * size]); }
  a.sort((p, q) => q[1] - p[1]); const dark = [r[0], r[0], r[1], r[1], r[2] ?? r[1]];
  a.forEach(([x, y, s], i) => clump(L, Math.round(x + 1), Math.round(y + 2), Math.round(s + 1), Math.round(s * .85), dark, seed + i));
  a.forEach(([x, y, s], i) => clump(L, Math.round(x), Math.round(y), Math.round(s), Math.round(s * .72), r, seed + i * 3));
}
function trunk(L, x0, y0, x1, y1, w0, w1, r, seed = 1) { // (x0,y0) 밑동 → (x1,y1) 위
  const n = Math.abs(y1 - y0);
  for (let i = 0; i <= n; i++) { const k = i / n, w = w0 + (w1 - w0) * k, cx = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k;
    for (let j = 0; j < w; j++) { const u = j / Math.max(1, w - 1), b = hash(Math.floor(j + cx * .3), Math.floor(y / 3), seed); L.set(Math.round(cx - w / 2 + j), y, r[clamp(Math.round((.85 - u * .8 + (b - .5) * .45) * (r.length - 1)), 0, r.length - 1)]); } }
}
function tuft(L, x, y, h, r, seed = 1, n = 5) { for (let i = 0; i < n; i++) { const q = hash(i, 4, seed + x), dx = (i - (n - 1) / 2), hh = h * (.55 + q * .5); L.line(x + dx, y, x + dx * 1.7, y - hh, r[Math.min(r.length - 1, 1 + Math.floor(q * (r.length - 1)))]); } }
function fern(L, x, y, s, r, seed = 1) { for (let i = 0; i < 7; i++) { const a = -Math.PI * (.08 + .84 * i / 6), len = s * (.75 + hash(i, 1, seed) * .4); for (let k = 0; k < len; k++) { const q = k / len, px = x + Math.cos(a) * k, py = y + Math.sin(a) * k * .9 + q * q * s * .45; L.set(px, py, r[2]); if (k > 1) { L.set(px, py - 1, r[r.length - 1]); L.set(px, py + 1, r[1]); if (k % 2) { L.set(px, py - 2, r[3] ?? r[2]); L.set(px, py + 2, r[0]); } } } } }
function palm(L, x, y, h, lean, tr, lf, seed = 1) {
  for (let i = 0; i < h; i++) { const k = i / h, cx = x + lean * k * k, w = 4 - k * 1.5; for (let j = 0; j < w; j++) L.set(cx - w / 2 + j, y - i, tr[clamp((i % 4 === 0 ? 0 : 2) + (j < 1 ? 1 : j > w - 2 ? -1 : 0), 0, tr.length - 1)]); }
  const tx = x + lean, ty = y - h;
  for (let i = 0; i < 11; i++) { const a = -Math.PI * (-.12 + 1.24 * i / 10), len = 17 + hash(i, 1, seed) * 7; for (let k = 0; k < len; k++) { const q = k / len, px = tx + Math.cos(a) * k, py = ty + Math.sin(a) * k * .75 + q * q * 13, w = Math.sin(Math.min(1, q * 1.15 + .12) * Math.PI) * 3.4; L.set(px, py, lf[3]); for (let j = 1; j < w; j++) { L.set(px, py - j * .6, lf[clamp(3 + (k & 1), 0, lf.length - 1)]); if ((k + j) % 3) L.set(px, py + j, lf[clamp(2 - j + (k & 1), 0, 4)]); } } }
}
function spruce(L, x, y, h, w, r, snow, seed = 1) {
  L.rect(x - 1, y - 6, 3, 7, 0x3a281f);
  for (let j = 0; j < h; j++) { const t = j / h, tier = (j % 7) / 7, hw = Math.max(0, (w / 2) * t * (.62 + tier * .5)); const yy = y - 4 - h + j;
    for (let i = -Math.round(hw); i <= hw; i++) { const u = i / (hw + .01), e = hash(x + i, Math.floor(yy / 2), seed); if (Math.abs(u) > .8 && e < .4) continue;
      let c = r[clamp(Math.round((.62 - u * .32 - tier * .42 + (e - .5) * .5) * (r.length - 1)), 0, r.length - 1)];
      if (snow && tier < .48 - Math.abs(u) * .05 + (e - .5) * .25 && u < .72) c = snow[clamp(Math.round((.8 - u * .5 - tier * .8) * (snow.length - 1)), 0, snow.length - 1)];
      L.set(x + i, yy, c); } }
}
function cypress(L, x, y, h, w, r, seed = 1) { L.rect(x - 1, y - 4, 2, 5, 0x4b3322); for (let j = 0; j < h; j++) { const t = j / h, hw = w / 2 * Math.sin(Math.PI * Math.min(1, .08 + t * .86)) ** .7; for (let i = -Math.round(hw); i <= hw; i++) { const e = hash(x + i, (y - h + j) >> 1, seed); if (Math.abs(i) > hw - 1 && e < .4) continue; L.set(x + i, y - 3 - h + j, r[clamp(Math.round((.55 - i / (hw + 1) * .4 + (e - .5) * .6) * (r.length - 1)), 0, r.length - 1)]); } } }

/* 돌 무늬(보로노이): 길바닥 자갈, 로마 포석, 갈라진 땅, 구조토에 함께 쓴다 */
function stones(L, y0, y1, sw, sh, r, mort, seed = 1, gap = 1.1, f) {
  const nx = Math.round(L.w / sw), cw = L.w / nx;
  for (let y = y0; y < y1; y++) for (let x = 0; x < L.w; x++) {
    const gx = Math.floor(x / cw), gy = Math.floor(y / sh); let a = 1e9, b = 1e9, id = 0, ax = 0, ay = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = gx + i, Y = gy + j, w = wrap(X, nx), px = (X + .5 + (hash(w, Y, seed) - .5) * .62 + (Y & 1 ? .25 : -.25)) * cw, py = (Y + .5 + (hash(w, Y, seed + 1) - .5) * .5) * sh, d = Math.hypot(x - px, (y - py) * cw / sh); if (d < a) { b = a; a = d; id = hash(w, Y, seed + 2); ax = x - px; ay = y - py; } else if (d < b) b = d; }
    if (f && !f(x, y)) continue;
    if (b - a < gap) { L.set(x, y, mort); continue; }
    const lit = .5 + (id - .5) * .5 - ay / sh * .7 - ax / cw * .25 + (hash(x, y, seed) - .5) * .22; L.set(x, y, r[clamp(Math.round(lit * (r.length - 1)), 0, r.length - 1)]);
  }
}
function soil(L, y0, y1, r, seed = 1, s = 9, amp = .9, f) { for (let y = y0; y < y1; y++) for (let x = 0; x < L.w; x++) { if (f && !f(x, y)) continue; const v = vnoise(x, y * 2.2, s, Math.round(L.w / s), seed) * .6 + vnoise(x, y * 1.6, s / 2.5, Math.round(L.w / (s / 2.5)), seed + 3) * .4; L.set(x, y, r[clamp(Math.round((.5 + (v - .5) * amp * 1.6 + dith(x, y) * .22) * (r.length - 1)), 0, r.length - 1)]); } }
function grassEdge(L, y, h, r, seed = 1, dens = 1) { for (let x = 0; x < L.w; x++) { const q = hash(x, y, seed); if (q > dens) continue; const hh = h * (.35 + vnoise(x, 0, 8, Math.round(L.w / 8), seed) * .9) * (.6 + hash(x, 9, seed) * .6); for (let j = 0; j < hh; j++) L.set(x + (j > hh * .6 ? (q < .5 ? -1 : 1) : 0), y - j, r[clamp(Math.round(j / hh * (r.length - 1) + (q - .5)), 0, r.length - 1)]); } }
function bricks(L, x, y, w, h, bw, bh, r, mort, seed = 1) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const row = Math.floor(j / bh), off = row & 1 ? bw >> 1 : 0, col = Math.floor((i + off) / bw), fx = (i + off) % bw, fy = j % bh; if (fy === bh - 1 || fx === bw - 1) { L.set(x + i, y + j, mort); continue; } const q = hash(col, row, seed); L.set(x + i, y + j, r[clamp(Math.round((.5 + (q - .5) * .8 + (fy === 0 ? .22 : 0) - (fx === bw - 2 ? .15 : 0) + (hash(x + i, y + j, seed) - .5) * .25) * (r.length - 1)), 0, r.length - 1)]); } }
/* 지붕: 처마로 갈수록 넓어지는 기와 */
function roof(L, x, y, wTop, wBot, h, r, seed = 1, snow) { for (let j = 0; j < h; j++) { const w = wTop + (wBot - wTop) * j / h, x0 = Math.round(x - w / 2), row = Math.floor(j / 4), fy = j % 4; for (let i = 0; i < w; i++) { const off = row & 1 ? 3 : 0, col = Math.floor((x0 + i + off + 600) / 6), fx = (x0 + i + off + 600) % 6, q = hash(col, row, seed); let v = .45 + (q - .5) * .6 - fy * .13 + (fx === 0 ? -.35 : 0) + (i < 2 ? .25 : 0); if (fy === 3) v -= .25; let c = r[clamp(Math.round(v * (r.length - 1)), 0, r.length - 1)]; if (snow && (j < h * .68 + Math.sin((x0 + i) * .35) * 3 + q * 3)) c = snow[clamp(Math.round((.9 - j / h * .55 + dith(x0 + i, j) * .5) * (snow.length - 1)), 0, snow.length - 1)]; L.set(x0 + i, y + j, c); } } L.rect(Math.round(x - wBot / 2), y + h, Math.round(wBot), 1, r[0]); }
function win(L, x, y, w, h, fr, lit = true) { L.rect(x - 1, y - 1, w + 2, h + 2, fr[0]); L.rect(x - 1, y - 1, w + 2, 1, fr[1]); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = 1 - Math.hypot(i - w / 2, j - h / 2) / (w * .9); L.set(x + i, y + j, lit ? (k > .55 ? 0xffe9a0 : k > .3 ? 0xffc860 : 0xe8933a) : (i + j) % 5 < 2 ? 0x8fb7c8 : 0x5b8298); } for (let j = 0; j < h; j++) L.set(x + (w >> 1), y + j, fr[0]); for (let i = 0; i < w; i++) L.set(x + i, y + (h >> 1), fr[0]); if (lit) L.light(x + w / 2, y + h / 2, 26, '255,170,70', .8); }
function door(L, x, y, w, h, r, arch = true) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { if (arch && j < w / 2 && Math.hypot(i - (w - 1) / 2, j - w / 2) > w / 2) continue; L.set(x + i, y + j, i === 0 || i === w - 1 ? r[0] : i % 3 === 0 ? r[1] : r[2 + (hash(i, j >> 2) > .6 ? 1 : 0)]); } L.set(x + w - 3, y + (h >> 1) + 1, 0xffd070); }
function lamp(L, x, y, h = 42) { const k = P('15161c 2a2d38 4a5062 7d879c'); L.rect(x - 2, y - 4, 5, 4, k[1]); L.rect(x - 3, y - 1, 7, 1, k[0]); L.rect(x - 2, y - 4, 1, 3, k[2]); for (let i = 0; i < h; i++) { L.set(x, y - 4 - i, k[i % 9 === 0 ? 3 : 2]); L.set(x + 1, y - 4 - i, k[0]); } const ty = y - h - 4; L.rect(x - 2, ty - 7, 6, 7, 0xffd070); L.rect(x - 1, ty - 6, 4, 5, 0xfff3c0); L.rect(x - 3, ty - 8, 8, 1, k[1]); L.rect(x - 2, ty - 9, 6, 1, k[2]); L.rect(x, ty - 11, 2, 2, k[1]); L.rect(x - 2, ty, 6, 1, k[1]); L.set(x - 2, ty - 4, k[0]); L.set(x + 3, ty - 4, k[0]); L.light(x + 1, ty - 4, 50, '255,178,80', 1); }
function lantern(L, x, y) { L.rect(x, y - 2, 1, 2, 0x2a2420); L.rect(x - 1, y, 4, 5, 0xffd070); L.rect(x, y + 1, 2, 3, 0xfff3c0); L.rect(x - 1, y, 4, 1, 0x2a2420); L.rect(x - 1, y + 5, 4, 1, 0x2a2420); L.light(x + 1, y + 3, 34, '255,170,70', .9); }
function rock(L, cx, cy, rx, ry, r, seed = 1) { for (let y = -ry; y <= ry * .55; y++) for (let x = -rx; x <= rx; x++) { const nx = x / rx, ny = y / ry, e = vnoise(x + 50, y + 50, 5, 999, seed); if (nx * nx + ny * ny > .78 + e * .35) continue; const f = Math.floor((nx * 1.3 + e * 1.2 + 3) * 1.6) % 2 ? .16 : -.05; L.set(cx + x, cy + y, r[clamp(Math.round((.5 - ny * .5 - nx * .22 + f + (hash(cx + x, cy + y, seed) - .5) * .15) * (r.length - 1)), 0, r.length - 1)]); } }
function ridge(L, base, amp, s, r, seed = 1, o = {}) { const per = Math.round(L.w / s); for (let x = 0; x < L.w; x++) { const top = Math.round(base - amp * (vnoise(x, 0, s, per, seed) * .7 + vnoise(x, 0, s / 3, per * 3, seed + 1) * .22 + vnoise(x, 0, s / 8, per * 8, seed + 2) * (o.rough ?? .08))); for (let y = top; y < L.h; y++) { const d = y - top, sl = vnoise(x + d * .7, y, 11, Math.round(L.w / 11), seed + 5); let c = r[clamp(Math.round((.75 - d / (amp * 1.3) + (sl - .5) * .7 + dith(x, y) * .3) * (r.length - 1)), 0, r.length - 1)]; if (o.snow && d < o.cap * (.3 + sl)) c = o.snow[sl > .52 ? 0 : 1]; L.set(x, y, c); } } }
