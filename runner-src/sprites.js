/* ---------- 주인공: 지금 게임의 단발머리 탐험가와 기후별 옷을 픽셀로 다시 그림 ---------- */
const FITS = {
  af: { hat: 'bandana', hc: P('b03a34 e85a4c ff8a72'), top: P('c98a2c f0b84a ffdc7c'), short: 1, bot: P('5274a0 7aa0cc'), bare: 1, shoe: P('2f6a38 4f9a52'), mark: 0x5fae4e },
  aw: { hat: 'safari', hc: P('a8905a dcc890 f8ecc4'), top: P('94804a c8b070 e6d49c'), short: 1, bot: P('6e5632 9a7c4c'), bare: 1, shoe: P('4e3020 8a5a3c'), belt: 0x5a3822 },
  bw: { hat: 'wrap', hc: P('b0a68e e6dcc6 fffaf0'), top: P('b0a68e e6dcc6 fffaf0'), bot: P('b0a68e e6dcc6'), robe: 1, shoe: P('7e4c2c c9875a'), belt: 0x3f72bc },
  bs: { hat: 'cap', hc: P('9c3428 dc5c48 f88c74'), top: P('2f747c 4f9ea6 7cc8cc'), bot: P('43547e 6579aa'), shoe: P('4e3020 8a5a3c'), belt: 0xff9a3c, mark: 0xffd36b },
  cs: { hat: 'straw', hc: P('b08434 e8c060 fce498'), top: P('a8b4c8 dfe6f0 ffffff'), short: 1, bot: P('a8946c dccba6'), bare: 1, shoe: P('8a5230 c98a5a'), stripe: 0x4472c0, neck: 0xe8573a },
  cfb: { hat: 'rain', hc: P('b88408 f0bc24 ffe264'), top: P('b88408 f0bc24 ffe264'), bot: P('43547e 6579aa'), robe: 1, shoe: P('9c342c e0584c'), mark: 0x6e4a24 },
  df: { hat: 'ushanka', hc: P('5c3c26 8f6444 b88a64'), top: P('2f6492 4f8cc0 7cb4e0'), bot: P('262e3e 424e66'), shoe: P('4a3424 7e5c42'), neck: 0xe8503a, mitt: 0xe8503a },
  et: { hat: 'hood', hc: P('b44c20 f0783c ffa26a'), top: P('b44c20 f0783c ffa26a'), bot: P('262e3e 424e66'), robe: 1, shoe: P('2e3444 5a6278'), fur: 1, mitt: 0x4a8cd8 },
};
const HEAD = ['....HHHHHHH....', '..HHHllHHHHHH..', '.HHllllHHHHHHH.', '.HHlHHHHHHHHHHH', 'HHHHHHHHHHHHHHH', 'HHHHHHSHHSSHHSH', 'HHHHHSSSSSSSSSS', 'HHHHSSSEWSSSEW.', 'hHHSSSSEESSSEE.', 'hHHsSSSEESSSEE.', 'hHHsSBBSSSSSSB.', 'hhHHsSSSSmmSS..', '.hHHHsssssss...', '..hhh..........'];
const HPAL = { H: 0x7a4e30, h: 0x4e3020, l: 0xa87248, S: 0xffd4ac, s: 0xe8a47c, E: 0x2a1c1c, W: 0xffffff, B: 0xff9a90, m: 0xb4543c };
const HATS = {
  bandana: [-1, -1, ['.....1222222...', '...11222w2222..', '..1122w222222w.', '..11222222w2221', 'd111111111111111', 'dd1............', '.dd............'], 0],
  safari: [-4, -2, ['.......122222......', '.....1122222222....', '.....1122222222....', '.....bbbbbbbbbb....', '..11122222222222211', 'dd11111111111111111', '...ddddd...........'], 0],
  wrap: [-1, -1, ['.....122222....', '...1122222222..', '..11222222222b.', '.11222222bbbbb.', '.112222bbb22222', '11122bb2222222.', '1112b2222......', '1112222........', '111222.........', 'd11122.........', 'd1112..........', 'd11112.........', '.d1112222222...', '.dd111122222...', '.dd11..........', '..dd1..........', '..dd...........'], 1],
  cap: [-1, -2, ['......12........', '...11122wwww....', '..1112222wwww...', '.11122222wwwww..', '.11122222wwwww..', '.11111111111111111', '.ddd.....ddddddddd'], 0],
  straw: [-5, -3, ['.......1222222.......', '......112222222......', '......112222222......', '......bbbbbbbbb......', '.112212212212212212..', 'd1121121121121121121d', '.dddd.........ddddd..'], 0],
  rain: [-3, -2, ['......122222.......', '....1122222222.....', '...112222222222....', '...112222222222....', '..1122222222222....', '.111111111111111111', '111dddddddddddddd..', '11.................', 'd..................'], 0],
  ushanka: [-2, -3, ['.....11222222.....', '...1112222222222..', '..11122222222222..', '..ffffffffffffff..', '..fFfFfFfFfFfFfF..', '..ffffffffffffff..', '..111.............', '.1112.............', '.1112.............', '.1112.............', '.1112.............', '.d112.............', '.d111.............', '..dd..............'], 0],
  hood: [-2, -2, ['.....11222222.....', '...111222222222...', '..1112222222222f..', '.11122222gggggggf.', '.1112222gGWgggGWg.', '.111222fgGGgggGGg.', '.11122ff.......ff.', '.1112ff.........f.', '.1112f..........f.', '.1112f..........f.', 'd1112f..........f.', 'd1112ff........ff.', 'd11112ff......ff..', '.d11112fffffffff..', '.dd1111111........'], 1],
};
function kid(id, fr) { // fr 0~5 달리기, 6 뜀, 7 서 있기, 8 미끄러지기, 9~10 손 흔들기, 11 만세
  if (fr === 8) return slideKid(id);
  const o = FITS[id], L = new Lay(40, 40), ox = 12, oy = 8, run = fr < 6, ph = run ? fr / 6 * TAU : 0, skin = [0xe8a47c, 0xffd4ac], T = o.top;
  const s1 = run ? Math.round(Math.sin(ph) * 5) : fr === 6 ? 4 : 1, s2 = run ? -s1 : fr === 6 ? -4 : -1, l1 = run ? Math.max(0, Math.round(Math.cos(ph) * 3)) : fr === 6 ? 2 : 0, l2 = run ? Math.max(0, Math.round(-Math.cos(ph) * 3)) : fr === 6 ? 4 : 0, bob = run ? (Math.abs(Math.cos(ph)) > .8 ? -1 : 0) : 0, by = oy + 14 + bob, foot = oy + 29;
  const leg = (s, l, k) => { const hx = ox + 7, hy = by + 8, c = o.bare ? skin[k] : o.bot[k]; L.line(hx, hy, hx + s * .5 + 1, (hy + foot - l) / 2 + .5, o.bot[k], 3); L.line(hx + s * .5 + 1, (hy + foot - l) / 2 + 1, hx + s, foot - l - 2, c, o.bare ? 2 : 3); L.rect(hx + s - 2, foot - l - 2, 5, 2, o.shoe[k]); L.rect(hx + s - 2, foot - l - 3, 3, 1, o.shoe[k]); L.rect(hx + s - 2, foot - l, 5, 1, 0xe8dcc4); };
  const arm = (s, k) => { if (fr > 8 && (k || fr === 11)) { const x0 = ox + (k ? 11 : 3), y0 = by + 2, ex = x0 + (k ? (fr === 9 ? 9 : 7) : -7), ey = y0 - (fr === 9 ? 4 : 8); L.line(x0, y0, ex, ey, T[k], 3); L.line(Math.round((x0 + ex) / 2), Math.round((y0 + ey) / 2), ex, ey, o.short ? skin[1] : T[k], 2); L.rect(ex - 1, ey - 2, 3, 3, o.mitt ?? skin[1]); return; } const x0 = ox + 7, y0 = by + 2; L.line(x0, y0, x0 + s * .55, y0 + 3, T[k], 3); L.line(x0 + s * .55, y0 + 3, x0 + s + (k ? 1 : 0), y0 + 5 - Math.abs(s) * .25, o.short ? skin[k ? 1 : 0] : T[k], 2); const mx = Math.round(x0 + s + (k ? 1 : 0)), my = Math.round(y0 + 5 - Math.abs(s) * .25); L.rect(mx - 1, my, 3, 2, o.mitt ?? skin[k ? 1 : 0]); };
  arm(s1 * .8, 0); leg(s2, l2, 0);
  L.rect(ox - 1, by, 6, 9, 0x9a5c38); L.rect(ox - 1, by, 2, 9, 0x74422a); L.rect(ox, by, 5, 3, 0xc8845a); L.rect(ox + 1, by + 5, 3, 3, 0xb87048); L.rect(ox + 2, by + 3, 1, 2, 0xffd36b); L.rect(ox - 1, by - 2, 6, 2, 0x6a94c4); L.rect(ox - 1, by - 2, 2, 2, 0x476c98);
  leg(s1, l1, 1);
  for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) { if (j === 0 && (i < 1 || i > 7)) continue; let c = T[i < 2 || j > 7 ? 0 : i > 6 ? 2 : 1]; if (o.stripe && j % 3 === 1) c = o.stripe; if (o.belt && j === 6) c = i === 6 ? 0xffd36b : o.belt; if (o.mark && ((i === 6 && j % 3 === 1) || (i === 3 && j % 3 === 2))) c = o.mark; L.set(ox + 3 + i, by + j, c); }
  if (o.robe) for (let j = 0; j < 4; j++) { const w = 10 + (j >> 1); for (let i = 0; i < w; i++) L.set(ox + 3 - (j >> 1) + i + (j > 2 && run ? Math.sign(s1) : 0), by + 8 + j, o.fur && j === 3 ? 0xf4ead8 : T[i < 2 ? 0 : i > w - 3 ? 2 : 1]); }
  if (o.neck) { L.rect(ox + 3, by - 1, 9, 2, o.neck); L.rect(ox - 3 + (fr & 1), by, 6, 2, o.neck); L.rect(ox - 5 + (fr & 1), by + 1 - (fr & 1), 3, 2, mixc(o.neck, 0, .25)); }
  arm(s2 * .8, 1);
  const hy = oy + bob; L.map(ox, hy, HEAD, HPAL);
  const [hx2, hy2, rows, hide] = HATS[o.hat]; if (hide) { for (let y = 0; y < 14; y++) for (let x = 0; x < 15; x++) { const c = HEAD[y][x]; if (c === 'H' || c === 'h' || c === 'l') L.set(ox + x, hy + y, x < 6 && y > 5 ? o.hc[1] : 0xffd4ac); } }
  L.map(ox + hx2, hy + hy2, rows, { d: o.hc[0], 1: o.hc[1], 2: o.hc[2], b: o.hat === 'wrap' ? 0x3f72bc : o.hat === 'safari' ? 0x6e4a24 : 0x3f6cb8, w: 0xffffff, f: 0xf4ead8, F: 0xcdb898, g: 0x2e3a50, G: 0x70c8f0, W: 0xe0f8ff });
  return L.outline(0x241814);
}

function slideKid(id) { // 몸을 뒤로 눕혀 발부터 미끄러짐
  const o = FITS[id], L = new Lay(40, 40), T = o.top, skin = [0xe8a47c, 0xffd4ac];
  L.line(22, 31, 29, 34, o.bot[0], 3); L.line(29, 34, 33, 34, o.bare ? skin[0] : o.bot[0], 2); L.rect(33, 31, 2, 5, o.shoe[0]);
  L.rect(9, 32, 8, 5, 0x9a5c38); L.rect(9, 35, 8, 2, 0x74422a);
  for (let j = 0; j < 7; j++) for (let i = 0; i < 10; i++) { let c = T[j > 4 ? 0 : j < 2 ? 2 : 1]; if (o.stripe && i % 3 === 1) c = o.stripe; if (o.belt && i === 7) c = o.belt; if (o.mark && (i * 3 + j) % 7 === 0) c = o.mark; L.set(14 + i, 29 + j, c); }
  if (o.robe) for (let i = 0; i < 5; i++) L.rect(23 + i, 29 + (i >> 1), 1, 7 - (i >> 1), o.fur && i === 4 ? 0xf4ead8 : T[1]);
  L.line(23, 34, 30, 35, o.bot[1], 3); L.line(30, 35, 35, 35, o.bare ? skin[1] : o.bot[1], 2); L.rect(35, 32, 2, 5, o.shoe[1]); L.rect(37, 32, 1, 5, 0xe8dcc4);
  const hx = 3, hy = 24; L.map(hx, hy, HEAD.slice(0, 13), HPAL); const [hx2, hy2, rows, hide] = HATS[o.hat];
  if (hide) for (let y = 0; y < 13; y++) for (let x = 0; x < 15; x++) { const c = HEAD[y][x]; if (c === 'H' || c === 'h' || c === 'l') L.set(hx + x, hy + y, x < 6 && y > 5 ? o.hc[1] : 0xffd4ac); }
  const cut = Math.max(0, 1 - hx - hx2); L.map(hx + hx2 + cut, hy + hy2, rows.slice(0, 38 - hy - hy2).map(r => r.slice(cut)), { d: o.hc[0], 1: o.hc[1], 2: o.hc[2], b: o.hat === 'wrap' ? 0x3f72bc : o.hat === 'safari' ? 0x6e4a24 : 0x3f6cb8, w: 0xffffff, f: 0xf4ead8, F: 0xcdb898, g: 0x2e3a50, G: 0x70c8f0, W: 0xe0f8ff });
  L.line(16, 30, 11, 28, T[1], 2); L.rect(9, 36, 3, 1, o.mitt ?? skin[1]); if (o.neck) { L.rect(15, 29, 2, 7, o.neck); }
  for (let y = 37; y < 40; y++) for (let x = 0; x < 40; x++) L.d[y * 40 + x] = 0;
  return L.outline(0x241814);
}

/* ---------- 동물·소품 ---------- */
const OL = 0x1e1612;
const A = {
  giraffe: () => spr(26, 40, L => { const c = P('a8682c e0a04c f8cc7c'); [[5, 0], [8, 1], [15, 0], [18, 1]].forEach(([x, k]) => L.rect(x, 25, 2, 14, c[k])); L.ell(12, 22, 8, 4, c[1]); L.ell(12, 20, 7, 2, c[2]); L.line(18, 20, 21, 7, c[1], 3); L.rect(19, 4, 6, 3, c[1]); L.rect(23, 5, 2, 2, c[2]); L.set(22, 5, OL); L.rect(20, 1, 1, 3, c[0]); L.rect(22, 1, 1, 3, c[0]); for (const [x, y] of [[6, 20], [9, 22], [12, 20], [15, 22], [18, 17], [19, 13], [20, 9], [7, 24], [13, 24]]) L.rect(x, y, 2, 2, c[0]); L.line(4, 20, 2, 27, c[0]); }, OL),
  zebra: () => spr(26, 20, L => { const w = 0xf4f0e8, k = 0x2a2830; [[5, 0], [8, 1], [15, 0], [17, 1]].forEach(([x, q]) => { for (let y = 12; y < 19; y++) L.rect(x, y, 2, 1, y % 3 === 1 ? k : q ? w : 0xc8c0b4); }); L.ell(11, 10, 8, 4, w); for (let x = 4; x < 19; x += 3) L.line(x, 7, x - 1, 13, k); L.line(17, 9, 20, 4, w, 4); L.line(17, 5, 20, 8, k); L.rect(20, 3, 5, 3, w); L.rect(24, 4, 1, 2, k); L.set(22, 3, k); L.line(15, 5, 18, 1, k, 2); L.line(3, 9, 1, 14, k); }, OL),
  camel: () => spr(34, 32, L => { const c = P('8a5a30 c48a50 e8b87c'); [[7, 0], [10, 1], [20, 0], [23, 1]].forEach(([x, k]) => L.rect(x, 19, 2, 12, c[k])); L.ell(15, 17, 10, 4, c[1]); L.ell(15, 12, 5, 5, c[1]); L.ell(14, 11, 3, 3, c[2]); L.line(24, 17, 27, 13, c[1], 3); L.line(27, 13, 28, 6, c[1], 3); L.rect(27, 4, 6, 3, c[1]); L.rect(31, 5, 2, 2, c[2]); L.set(29, 4, OL); L.rect(10, 13, 10, 4, 0xc0392b); L.rect(10, 15, 10, 1, 0xffd36b); L.rect(11, 17, 2, 2, 0xffd36b); L.rect(17, 17, 2, 2, 0xffd36b); L.line(5, 16, 3, 22, c[0]); }, OL),
  horse: () => spr(30, 26, L => { const c = P('4a2c1c 7e4c2e a8704a'); [[6, 0], [9, 1], [18, 0], [21, 1]].forEach(([x, k]) => L.rect(x, 15, 2, 10, c[k])); L.ell(13, 13, 9, 4, c[1]); L.ell(13, 11, 7, 2, c[2]); L.line(20, 12, 24, 5, c[1], 4); L.rect(23, 3, 6, 3, c[1]); L.set(26, 3, OL); L.line(19, 9, 22, 2, 0x22140e, 2); L.line(4, 11, 2, 20, 0x22140e, 2); }, OL),
  sheep: () => spr(18, 14, L => { [[5, 0], [11, 0]].forEach(([x]) => L.rect(x, 9, 2, 4, 0x2e2622)); L.ball(8, 6, 6, 4, P('b8ae9c e0d8c8 ffffff')); L.rect(13, 4, 4, 4, 0x3a302a); L.set(15, 5, 0xffffff); }, OL),
  caribou: () => spr(36, 36, L => { const c = P('54402e 8a6c4e b89a78'); [[7, 0], [10, 1], [21, 0], [24, 1]].forEach(([x, k]) => L.rect(x, 24, 2, 11, c[k])); L.ell(15, 21, 10, 5, c[1]); L.ell(14, 18, 8, 2, c[2]); L.line(24, 19, 28, 14, 0xe8dcc8, 4); L.rect(27, 11, 6, 4, c[1]); L.rect(31, 13, 3, 2, c[0]); L.set(30, 12, OL); const a = 0xd8c4a0; L.line(27, 10, 22, 6, a); L.line(22, 6, 22, 2, a); L.line(22, 2, 25, 0, a); L.line(22, 4, 19, 2, a); L.line(24, 8, 20, 8, a); L.line(29, 10, 27, 5, a); L.line(27, 5, 29, 1, a); L.line(29, 1, 32, 0, a); L.line(28, 3, 31, 4, a); L.line(30, 9, 34, 7, a); L.rect(4, 18, 2, 3, 0xe8dcc8); }, OL),
  macaw: () => spr(14, 22, L => { L.ell(7, 6, 3, 4, 0xd8342c); L.ell(6, 11, 3, 5, 0xe84838); L.rect(4, 10, 3, 5, 0xffc83c); L.rect(4, 13, 3, 4, 0x2c70c8); L.rect(6, 15, 2, 6, 0xd8342c); L.rect(9, 4, 2, 3, 0xf8f0e0); L.rect(11, 5, 2, 3, 0x2a2428); L.set(8, 4, 0xffffff); }, OL),
  duck: () => spr(14, 10, L => { L.ell(6, 6, 5, 2, 0x8a6a4c); L.rect(9, 2, 3, 4, 0x2c7a54); L.rect(12, 4, 1, 1, 0xf0b030); }, OL),
};
