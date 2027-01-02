/* ---------- 한 기후에 필요한 그림을 한꺼번에 만들기 (작업자 스레드에서 실행) ---------- */
const raw = l => ({ w: l.w, h: l.h, b: l.d.buffer });
const POOLS = { af: ['log', 'monkey', 'vine'], aw: ['mound', 'gnu', 'vulture', 'herd'], bw: ['rock', 'scorpion', 'devil'], bs: ['cairn', 'sheep', 'tumble', 'eagle'], cs: ['wall', 'pergola', 'barrel', 'gull', 'amphora'], cfb: ['hedge', 'postbox', 'goose', 'umbrella'], df: ['pinelog', 'wolf', 'bough'], et: ['mossrock', 'reindeer', 'fox', 'owl'] };
function sprite(key) { const [k, a, b, c] = key.split(':'); return k === 'k' ? kid(a, +b) : k === 'o' ? ACT[a][2](+b) : k === 'b' ? bossS(a, +b) : k === 'd' ? dancer(a, +b, +c) : k === 's' ? SHOT[a](+b) : k === 'i' ? ITEM[a](+b) : pitS(a, +b, +c); }
function build(id) {
  if (id === 'end') { const l = PARTY(); return { id, sky: raw(l), lights: l.lights, spr: {} }; }
  const q = SCENES[id], L = (w, f) => { const l = new Lay(w, LH); f(l); return l; }, near = L(SW, q.near);
  const sk = (st, hd) => { const l = skyLay(st); if (hd && q.starHd) starry(q.starHd)(l); const s = hd ? q.sunHd : q.sunB; if (s) sun(...s)(l); if (hd && q.moonHd) { sun(236, 62, 11, 0xfff6dc, 0xb0a0d0)(l); l.ell(240, 59, 9, 9, l.get(290, 59)); } if (q.clouds) for (let i = 0; i < 5; i++) cloud(l, 20 + i * 74 + hash(i, 1) * 20, 26 + hash(i, 2) * 44, 15 + hash(i, 3) * 10, hd ? q.clouds.map(c => mixc(c, st[1], .3)) : q.clouds, i); return raw(l); };
  const o = { id, far: raw(L(480, q.far)), mid: raw(L(640, q.mid)), near: raw(near), fg: raw(L(660, q.fg)), skyA: sk(q.hd, true), skyB: sk(q.sky, false), lights: near.lights, smoke: near.smoke || [], spr: {} };
  const add = k => { o.spr[k] = raw(sprite(k)); };
  for (let f = 0; f < 12; f++) add(`k:${id}:${f}`);
  for (const k of POOLS[id]) for (let f = 0; f < ACT[k][0]; f++) add(`o:${k}:${f}`);
  for (let f = 0; f < 8; f++) add(`b:${id}:${f}`);
  for (let i = 0; i < 5; i++) for (let f = 0; f < 4; f++) add(`d:${id}:${i}:${f}`);
  return o;
}
const META = Object.fromEntries(Object.entries(SCENES).map(([k, q]) => [k, Object.fromEntries(Object.entries(q).filter(([, v]) => typeof v !== 'function'))]));
return { build, sprite, raw, META, LW, LH, GY, SW, hash, wrap, dith, vnoise, mixc, Lay, FRAMES: Object.fromEntries(Object.entries(ACT).map(([k, v]) => [k, [v[0], v[1], v[3] || {}]])) };
