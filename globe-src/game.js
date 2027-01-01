'use strict';
(async function () {
const $ = (s) => document.querySelector(s);
const loadMsg = (t) => { const el = $('#loadMsg'); if (el) el.textContent = t; };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

// ---------------------------------------------------------------- 기본 설정
const R = 200;               // 지구 반지름(게임 단위). 캐릭터 키는 약 1.3단위
const EX = 5.5;              // 고도 과장: 실제보다 약 20배 (고산은 더 과장)
const KM = 6371 / R;         // 1단위 = 약 32 km
const ORB_MIN = R * 1.4, ORB_MAX = R * 5.2;   // 지구본 보기 카메라 거리
const DEG = Math.PI / 180;
const IS_TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const LOW = IS_TOUCH || Math.min(innerWidth, innerHeight) < 600;
if (IS_TOUCH) document.body.classList.add('touch');

// ---------------------------------------------------------------- 저장
const SAVE_KEY = 'globe-explorer-v1';
const blankSave = () => ({ visited: {}, stars: {}, stamps: {}, mission: 0, pos: null, sound: true, cards: {}, lms: {}, fx: null, fxManual: false, outfit: 'school' });
let save = blankSave();
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (s && typeof s === 'object') save = Object.assign(blankSave(), s); } catch (e) {}
let saveTimer = 0;
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }

// ---------------------------------------------------------------- 세계 데이터 해독
// world.png: R = 고도, G = 쾨펜 기후 번호(0 = 바다), B = 나라 번호
const WW = 1440, WH = 720;
const ELEV = new Uint8Array(WW * WH), KC = new Uint8Array(WW * WH), CT = new Uint8Array(WW * WH);
await new Promise((res, rej) => {
  const img = new Image();
  img.onload = () => {
    const cv = document.createElement('canvas'); cv.width = WW; cv.height = WH;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, WW, WH).data;
    for (let i = 0, j = 0; i < WW * WH; i++, j += 4) { ELEV[i] = d[j]; KC[i] = d[j + 1]; CT[i] = d[j + 2]; }
    res();
  };
  img.onerror = rej;
  img.src = WORLD_PNG;
});
// landcover.png: 위성 사진(여름)에서 뽑은 실제 식생 색
const LC = new Uint8Array(WW * WH * 3);
await new Promise((res, rej) => {
  const img = new Image();
  img.onload = () => {
    const cv = document.createElement('canvas'); cv.width = WW; cv.height = WH;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, WW, WH).data;
    for (let i = 0; i < WW * WH; i++) { LC[i * 3] = d[i * 4]; LC[i * 3 + 1] = d[i * 4 + 1]; LC[i * 3 + 2] = d[i * 4 + 2]; }
    res();
  };
  img.onerror = rej;
  img.src = LANDCOVER_PNG;
});
// hawaii.png: 하와이 제도만 촘촘하게(약 1.4km) 담은 실제 고도(R)·연 강수량(G)·땅 비율(B)
// 다른 지역의 로우 폴리 느낌과 어울리게, 게임에서는 두 칸씩 묶어 큼직한 면(약 2.8km)으로 그려요
const HW = { n: 418, m: 278, lat1: 22.3, lon0: -160.32, dlat: 0.0125, dlon: 0.01335, px: null };
await new Promise((res, rej) => {
  const img = new Image();
  img.onload = () => {
    const cv = document.createElement('canvas'); cv.width = HW.n; cv.height = HW.m;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0); HW.px = g.getImageData(0, 0, HW.n, HW.m).data;
    HW.lat1 -= HW.dlat / 2; HW.lon0 += HW.dlon / 2; HW.n /= 2; HW.m /= 2; HW.dlat *= 2; HW.dlon *= 2; res();
  };
  img.onerror = rej;
  img.src = HAWAII_PNG;
});
// wetdry.png: 0.5° 칸마다 우기인 달(NASA 2001~2020년 월평균 강수량, rain.py). 비트 0 = 1월 ~ 비트 11 = 12월, 1이면 우기
const RW = 720, RH = 360, WETM = new Uint16Array(RW * RH);
await new Promise((res, rej) => {
  const img = new Image();
  img.onload = () => {
    const cv = document.createElement('canvas'); cv.width = RW; cv.height = RH;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, RW, RH).data;
    for (let i = 0; i < RW * RH; i++) WETM[i] = d[i * 4] | (d[i * 4 + 1] << 8);
    res();
  };
  img.onerror = rej;
  img.src = WETDRY_PNG;
});
const lcColor = (ci) => [LC[ci * 3], LC[ci * 3 + 1], LC[ci * 3 + 2]];
// 초록빛이 강할수록 식물이 많은 곳이에요(나무 밀도에 써요)
const greenness = (ci) => { const r = LC[ci * 3], g = LC[ci * 3 + 1], b = LC[ci * 3 + 2]; return (g - Math.max(r, b)) / 255; };
const CLASSES = WORLD_META.classes, COUNTRIES = WORLD_META.countries;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapX = (x) => { x %= WW; return x < 0 ? x + WW : x; };
const clampY = (y) => (y < 0 ? 0 : y >= WH ? WH - 1 : y);
function cell(lat, lon) { return clampY(Math.floor((90 - lat) * 4)) * WW + wrapX(Math.floor((lon + 180) * 4)); }
// 바이리니어: 육지 비율과 고도
function sampleLE(lat, lon, out) {
  const fy = (90 - lat) * 4 - 0.5, fx = (lon + 180) * 4 - 0.5;
  const y0 = Math.floor(fy), x0 = Math.floor(fx), ty = fy - y0, tx = fx - x0;
  const ya = clampY(y0) * WW, yb = clampY(y0 + 1) * WW, xa = wrapX(x0), xb = wrapX(x0 + 1);
  const i1 = ya + xa, i2 = ya + xb, i3 = yb + xa, i4 = yb + xb;
  const w1 = (1 - tx) * (1 - ty), w2 = tx * (1 - ty), w3 = (1 - tx) * ty, w4 = tx * ty;
  out.land = (KC[i1] ? w1 : 0) + (KC[i2] ? w2 : 0) + (KC[i3] ? w3 : 0) + (KC[i4] ? w4 : 0);
  out.elev = ELEV[i1] * w1 + ELEV[i2] * w2 + ELEV[i3] * w3 + ELEV[i4] * w4;
  out.blur = EBLUR[i1] * w1 + EBLUR[i2] * w2 + EBLUR[i3] * w3 + EBLUR[i4] * w4;
  return out;
}
const _s = { land: 0, elev: 0, blur: 0 };
// 둘레 약 1°의 평균 고도: 고산·고원 지대를 찾고 기복(봉우리와 골짜기의 차)을 키우는 데 써요
const EBLUR = new Float32Array(WW * WH);
(function () {
  const tmp = new Float32Array(WW * WH), rad = 4, n = 2 * rad + 1;
  for (let y = 0; y < WH; y++) {
    let acc = 0; const row = y * WW;
    for (let x = -rad; x <= rad; x++) acc += ELEV[row + wrapX(x)];
    for (let x = 0; x < WW; x++) { tmp[row + x] = acc / n; acc += ELEV[row + wrapX(x + rad + 1)] - ELEV[row + wrapX(x - rad)]; }
  }
  for (let x = 0; x < WW; x++) {
    let acc = 0;
    for (let y = -rad; y <= rad; y++) acc += tmp[clampY(y) * WW + x];
    for (let y = 0; y < WH; y++) { EBLUR[y * WW + x] = acc / n; acc += tmp[clampY(y + rad + 1) * WW + x] - tmp[clampY(y - rad) * WW + x]; }
  }
})();
const HIGH_T = 80 / 248;   // 해발 약 2,000m
function terrainBase(lat, lon) {
  sampleLE(lat, lon, _s);
  const s = smooth(0.3, 0.7, _s.land);
  const e = _s.elev / 248, eb = _s.blur / 248;
  let landH = 0.16 + EX * Math.pow(e, 0.95);
  // 해발 약 2,000m 이상의 고산·고원은 더 높이 솟고, 봉우리와 골짜기의 차이도 더 크게 보여요
  const w = smooth(HIGH_T - 0.05, HIGH_T + 0.05, Math.max(e, eb));
  if (w > 0) landH = Math.max(0.16, landH + w * (EX * 0.45 * Math.max(0, e - HIGH_T) + EX * 1.0 * (e - eb)));
  return -0.8 + (landH + 0.8) * s;
}
// 제주도: 지형 칸(0.25°)과 지형 면(1/3°)으로는 바다에서 바로 솟은 뾰족한 산처럼 보여서, 동서로 긴 섬(해안 평지 → 완만한 순상 화산 비탈 →
// 한라산 정상과 백록담)과 오름·성산 일출봉·산방산을 촘촘한 면으로 따로 그려요. 크기·기울기는 islands.py의 제주도와 맞춰요(실제보다 크게 과장)
const JEJU = { lat: 33.37, lon: 126.55, rlat: 0.4, rlon: 0.74, rot: 14 };
const JU = R * DEG, JK = Math.cos(JEJU.lat * DEG);
const JA = JEJU.rlon * JK * JU, JB = JEJU.rlat * JU, JCO = Math.cos(JEJU.rot * DEG), JSI = Math.sin(JEJU.rot * DEG);
// 섬 가운데 기준 로컬 좌표(단위): x = 동쪽, z = 북쪽
const jLocal = (lat, lon) => [(lon - JEJU.lon) * JK * JU, (lat - JEJU.lat) * JU];
const jLatLon = (x, z) => [JEJU.lat + z / JU, JEJU.lon + x / (JK * JU)];
const jEll = (x, z) => { const u = (x * JCO + z * JSI) / JA, v = (-x * JSI + z * JCO) / JB; return Math.sqrt(u * u + v * v); };
const J_TOP = [-0.12, -0.08];   // 한라산 정상(섬 가운데에서 조금 남서쪽)
// 정상에서 θ 방향으로 해안까지 거리: 기울어진 타원에 들쭉날쭉한 해안선을 더해요
function jCoast(th) {
  const dx = Math.cos(th), dz = Math.sin(th), [sx, sz] = J_TOP;
  const u0 = (sx * JCO + sz * JSI) / JA, v0 = (-sx * JSI + sz * JCO) / JB, du = (dx * JCO + dz * JSI) / JA, dv = (-dx * JSI + dz * JCO) / JB;
  const a = du * du + dv * dv, b = u0 * du + v0 * dv, c = u0 * u0 + v0 * v0 - 1;
  const r = (-b + Math.sqrt(b * b - a * c)) / a;
  return r * (1 + 0.04 * Math.sin(3 * th + 0.6) + 0.028 * Math.sin(5 * th + 2.2) + 0.014 * Math.sin(11 * th + 1));
}
// 오름(작은 화산체): x, z, 반지름, 높이. 동쪽에 특히 많아요
const J_OREUM = [[0.95, 0.42, 0.2, 0.16], [1.3, 0.12, 0.17, 0.14], [1.5, 0.6, 0.16, 0.12], [0.62, 0.72, 0.16, 0.12], [-1.0, 0.22, 0.18, 0.14], [-1.55, -0.05, 0.16, 0.12], [0.55, -0.58, 0.16, 0.12], [-0.45, 0.78, 0.15, 0.11], [1.05, -0.3, 0.15, 0.12]];
const J_SANBANG = [-1.3, -0.98];   // 산방산(남서쪽 바닷가 종 모양 바위산)
const jSs = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const jBump = (x, z, cx, cz, rad, H) => { const d = Math.hypot(x - cx, z - cz); return d >= rad ? 0 : H * (Math.cos((d / rad) * Math.PI) + 1) / 2; };
const jCrater = (x, z, h, cx, cz, rc, depth) => { const d = Math.hypot(x - cx, z - cz); if (d >= rc) return h; const f = Math.pow(d / rc, 2.5); return h - depth * (1 - f); };
// 로컬 좌표의 땅 높이(해안 밖은 바다 밑으로 떨어지는 절벽)
const J_CR = 0.23;   // 백록담 반지름
function jejuLocalH(x, z) {
  const sx = x - J_TOP[0], sz = z - J_TOP[1], s = Math.hypot(sx, sz);
  if (s < J_CR) {
    // 백록담: 분화구 테두리 높이에서 움푹 꺼진 그릇 모양
    const ux = s > 1e-6 ? sx / s : 1, uz = s > 1e-6 ? sz / s : 0, rim = jejuLocalH(J_TOP[0] + ux * J_CR * 1.001, J_TOP[1] + uz * J_CR * 1.001);
    return rim - 0.24 * (1 - Math.pow(s / J_CR, 2.5));
  }
  const t = s / jCoast(Math.atan2(sz, sx));
  if (t > 1.08) return -9;
  const tt = Math.min(t, 1);
  let h = 0.1 + 0.09 * jSs(1, 0.8, tt);                      // 바닷가 낮은 평지
  h += 1.45 * Math.pow(1 - tt, 1.55);                         // 완만한 순상 화산 비탈
  h += 1.7 * Math.pow(Math.max(0, 1 - s / 0.8), 1.5);         // 정상부(조금 가팔라요)
  h += jBump(x, z, J_TOP[0] - 0.24, J_TOP[1] - 0.03, 0.17, 0.14); // 서쪽 분화구 벽이 조금 더 높아요(가장 높은 곳)
  for (const [ox, oz, r, H] of J_OREUM) { h += jBump(x, z, ox, oz, r, H); h = jCrater(x, z, h, ox, oz, r * 0.33, H * 0.3); }
  h += jBump(x, z, J_SANBANG[0], J_SANBANG[1], 0.28, 0.4);
  if (t > 1) h = h + (-0.9 - h) * ((t - 1) / 0.08);
  return h;
}
// 성산 일출봉: 동쪽 끝 바닷가에 반쯤 바다로 나가 솟은 왕관 모양 분화구(응회구). 섬 면과 따로 그려요
const J_SEONG = (() => { const th = Math.atan2(0.64 - J_TOP[1], 2.1 - J_TOP[0]), r = jCoast(th) * 1.0; return [J_TOP[0] + Math.cos(th) * r, J_TOP[1] + Math.sin(th) * r]; })();
const J_SEONG_R = 0.4;
function seongH(x, z) {
  const d = Math.hypot(x - J_SEONG[0], z - J_SEONG[1]), q = d / J_SEONG_R;
  if (q >= 1) return -9;
  if (q > 0.55) return -0.9 + 1.42 * Math.pow((1 - q) / 0.45, 0.7);   // 바깥 가파른 벽
  if (q > 0.38) return 0.52 - 0.05 * ((0.55 - q) / 0.17);             // 분화구 테두리(조금 울퉁불퉁)
  return 0.2 + 0.27 * Math.pow(q / 0.38, 2);                          // 풀이 덮인 넓은 분화구 바닥
}
const jejuNear = (lat, lon) => Math.abs(lat - JEJU.lat) < 0.75 && Math.abs(lon - JEJU.lon) < 1.1;
function jejuH(lat, lon) { if (!jejuNear(lat, lon)) return -9; const [x, z] = jLocal(lat, lon); return Math.max(jejuLocalH(x, z), seongH(x, z)); }
// 지형 면(1/3°)에서는 제주도 자리를 바다 밑으로 낮추고, 섬은 촘촘한 면으로 따로 그려요
const jejuZone = (lat, lon) => jejuNear(lat, lon) && jEll(...jLocal(lat, lon)) < 1.4;
// 하와이 제도: 지형 칸으로는 섬이 몇 칸뿐이라 뭉개져서, 실제 고도 자료(hawaii.png)로 섬마다 모양·산·골짜기를 촘촘히 그려요.
// 섬 사이 간격까지 그대로 HW_S배 키워서(가운데 HW_C) 게임에서 잘 보이게 해요
const HW_S = 1.7, HW_C = [20.75, -157];   // 카우아이섬이 북회귀선을 넘지 않는 크기·자리예요
const HW_BOX = [17.45, 23.42, -162.7, -153.15];                       // 게임 좌표 범위: 남·북 위도, 서·동 경도
const hwMove = (lat, lon) => [HW_C[0] + (lat - HW_C[0]) * HW_S, HW_C[1] + (lon - HW_C[1]) * HW_S];   // 실제 좌표 → 게임 좌표
const hwReal = (lat, lon) => [HW_C[0] + (lat - HW_C[0]) / HW_S, HW_C[1] + (lon - HW_C[1]) / HW_S];
const hwRow = (la) => (HW.lat1 - la) / HW.dlat, hwCol = (lo) => (lo - HW.lon0) / HW.dlon;
const hwNear = (lat, lon) => lat > HW_BOX[0] && lat < HW_BOX[1] && lon > HW_BOX[2] && lon < HW_BOX[3];
const HW_KM = HW.dlat * 111.2;
const hwDist = (i, j, la, lo) => Math.hypot(i - hwRow(la), j - hwCol(lo)) * HW_KM;   // 격자점에서 실제 좌표까지 거리(km)
const HW_M = new Float32Array(HW.n * HW.m), HW_R = new Float32Array(HW.n * HW.m), HW_F = new Float32Array(HW.n * HW.m), HW_H = new Float32Array(HW.n * HW.m);
// 실제 분화구: 위도, 경도, 게임에서 보이게 키운 반지름(km), 깊이(단위)
const HW_CRATERS = [[19.406, -155.283, 5.2, 0.17], [19.475, -155.597, 4.4, 0.16], [20.713, -156.225, 5.6, 0.2]];
(function () {
  const { n, m, px } = HW, n0 = HW.n * 2;
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) {
    let sum = 0, top = 0, wet = 0, land = 0, c = 0;
    for (const o of [0, 1, n0, n0 + 1]) { const q = (i * 2 * n0 + j * 2 + o) * 4; land += px[q + 2] / 1020; if (!px[q + 2]) continue; sum += px[q]; wet += px[q + 1]; top = Math.max(top, px[q]); c++; }
    const k = i * n + j; HW_F[k] = land; if (c) { HW_M[k] = (sum / c + top) * 8.5; HW_R[k] = 200 * Math.pow(50, wet / c / 255); }
  }
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) {
    const k = i * n + j, f = HW_F[k];
    let h = -0.8 + 0.8 * smooth(0, 0.5, f);                                  // 바다 밑 → 해안선(땅 비율 0.5)
    if (f > 0.5) {
      h = 0.15 * smooth(0.5, 0.75, f) + 2.65 * Math.pow(HW_M[k] / 4205, 0.88) * smooth(0.5, 0.95, f);
      for (const [la, lo, r, dep] of HW_CRATERS) { const d = hwDist(i, j, la, lo) / r; if (d < 1.5) h += dep * (d < 1 ? 0.35 - 1.35 * (1 - smooth(0.6, 1, d)) : 0.35 * (1 - smooth(1, 1.5, d))); }
      { const d = hwDist(i, j, 19.8207, -155.4681) / 5; if (d < 1) h += 0.22 * (1 - d); }   // 마우나케아 정상: 가장 높은 봉우리
      h = Math.max(h, 0.15 * smooth(0.5, 0.75, f));
    }
    HW_H[k] = h;
  }
})();
// 그려진 면(칸마다 삼각형 두 개)과 똑같은 높이
function hawaiiH(lat, lon) {
  if (!hwNear(lat, lon)) return -9;
  const [la, lo] = hwReal(lat, lon), y = hwRow(la), x = hwCol(lo), i = Math.floor(y), j = Math.floor(x);
  if (i < 0 || j < 0 || i >= HW.m - 1 || j >= HW.n - 1) return -9;
  const v = y - i, u = x - j, k = i * HW.n + j, a = HW_H[k], b = HW_H[k + 1], c = HW_H[k + HW.n], d = HW_H[k + HW.n + 1];
  const h = u + v <= 1 ? a + u * (b - a) + v * (c - a) : d + (1 - u) * (c - d) + (1 - v) * (b - d);
  return h > -0.79 ? h : -9;
}
const hwIdx = (lat, lon) => { const [la, lo] = hwReal(lat, lon); return clamp(Math.round(hwRow(la)), 0, HW.m - 1) * HW.n + clamp(Math.round(hwCol(lo)), 0, HW.n - 1); };
// 기후: 해발 2,000m 이상 고산, 약 700m 이상은 서늘한 온대, 그 아래는 비의 양으로 열대 우림·사바나·스텝을 나눠요
const hwKoppen = (k) => (HW_R[k] < 500 ? 'BSh' : HW_M[k] >= 700 ? 'Cfb' : HW_R[k] >= 1900 ? 'Af' : 'As');
// 기후·고도·나라 칸(미니맵·동물·위치 창이 써요)도 같은 자료로 다시 칠해요
(function () {
  const us = WORLD_META.countries.indexOf('United States of America') + 1;
  for (let y = Math.floor((90 - HW_BOX[1]) * 4); y <= (90 - HW_BOX[0]) * 4; y++) for (let x = Math.floor((180 + HW_BOX[2]) * 4); x <= (180 + HW_BOX[3]) * 4; x++) {
    const ci = y * WW + x, cnt = {}; let el = 0, n = 0;
    for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) {
      const k = hwIdx(90 - (y + (a + 0.5) / 8) / 4, (x + (b + 0.5) / 8) / 4 - 180); if (HW_F[k] < 0.5) continue;
      const c = hwKoppen(k); cnt[c] = (cnt[c] || 0) + 1; el += HW_M[k]; n++;
    }
    KC[ci] = ELEV[ci] = CT[ci] = 0;
    LC[ci * 3] = 239; LC[ci * 3 + 1] = 225; LC[ci * 3 + 2] = 176;   // 섬 둘레 얕은 바다 밑 모래
    if (n) { KC[ci] = CLASSES.indexOf(Object.keys(cnt).sort((p, q) => cnt[q] - cnt[p])[0]) + 1; ELEV[ci] = Math.round(el / n / 25); CT[ci] = us; }
  }
  // 우기·건기 자료(0.5°)는 실제 좌표라서, 키운 섬 자리에 맞는 값을 가져와요
  const w0 = WETM.slice(), rc = (la, lo) => Math.floor((90 - la) * 2) * RW + Math.floor((lo + 180) * 2);
  for (let la = HW_BOX[0]; la < HW_BOX[1]; la += 0.25) for (let lo = HW_BOX[2]; lo < HW_BOX[3]; lo += 0.25) WETM[rc(la, lo)] = w0[rc(...hwReal((90 - (Math.floor((90 - la) * 2) + 0.5) / 2), (Math.floor((lo + 180) * 2) + 0.5) / 2 - 180))];
  // 화산·봉우리도 키운 섬에 맞춰 옮겨요
  for (const q of [...GEO_VOLCANOES, ...GEO_PEAKS]) if (q.lat > 18.8 && q.lat < 22.4 && q.lon > -160.4 && q.lon < -154.7) { [q.lat, q.lon] = hwMove(q.lat, q.lon); q.hw = 1; }
})();
function hwPlaceAt(lat, lon) {
  if (!hwNear(lat, lon)) return '';
  const [la, lo] = hwReal(lat, lon), i = hwRow(la), j = hwCol(lo), q = HAWAII_PLACES.find((p) => hwDist(i, j, p[1], p[2]) < p[3]);
  return q ? q[0] : '';
}
// 깃발이 있는 최고봉은 둘레보다 뾰족하게 조금 더 솟게 해서 높은 산임을 알아보기 쉽게 해요
const PEAK_BUMPS = GEO_PEAKS.map((pk) => {
  let best = -1e9, bl = pk.lat, bo = pk.lon;
  const k = Math.max(0.2, Math.cos(pk.lat * DEG));
  for (let dy = -0.4; dy <= 0.4001; dy += 0.05) for (let dx = -0.4; dx <= 0.4001; dx += 0.05) {
    const h = terrainBase(pk.lat + dy, pk.lon + dx / k);
    if (h > best) { best = h; bl = pk.lat + dy; bo = pk.lon + dx / k; }
  }
  // 한라산·마우나케아산은 섬 모형이, 백두산·후지산은 화산 모형이 정상까지 직접 그려요
  return { lat: bl, lon: bo, k: Math.cos(bl * DEG), amp: pk.hw || pk.cone || jejuNear(pk.lat, pk.lon) ? 0 : 1.4 + (pk.h / 8849) * 1.2, sig: 0.42 };
});
// 지형 점 간격보다 작은 섬(바레인): 해상도와 상관없이 보이도록 둥근 섬을 따로 그리고, 땅 높이에도 더해요
const SMALL_ISLES = [
  { name: '바레인', lat: 26.03, lon: 50.55, rlat: 0.3, rlon: 0.17, h: 0.32 },
  { name: '몰타', lat: 35.92, lon: 14.4, rlat: 0.2, rlon: 0.32, h: 0.4, c: ['#c9c08a', '#e6d29a'] },
  { name: '싱가포르', lat: 1.33, lon: 103.82, rlat: 0.15, rlon: 0.26, h: 0.3, c: ['#6fb05a', '#e6d29a'] }
];
function isleH(lat, lon) {
  let best = -9;
  for (const q of SMALL_ISLES) {
    const a = (lat - q.lat) / q.rlat, b = (lon - q.lon) / q.rlon, d = a * a + b * b;
    if (d < 1.3) best = Math.max(best, q.h * Math.pow(Math.max(0, 1 - d), 0.45) - 0.12 * Math.max(0, d - 0.9) * 4);
  }
  return best;
}
// 랜드마크 마당: 모형 둘레 땅이 마당 높이(top)보다 높으면 깎아 평평하게 해요(바깥 가장자리는 부드럽게 이어요).
// ri·ro는 도(°) 단위 반지름, c는 경도 배율(cos 위도). 랜드마크를 세울 때 채우고, 그 뒤 지형 면을 다시 맞춰요
const LM_PADS = [];
let padTop = 0;
function lmPadW(lat, lon) {
  let w = 0;
  for (const p of LM_PADS) {
    const dy = lat - p.lat; if (dy > p.ro || dy < -p.ro) continue;
    let dx = lon - p.lon; if (dx > 180) dx -= 360; else if (dx < -180) dx += 360;
    dx *= p.c; if (dx > p.ro || dx < -p.ro) continue;
    const d = Math.sqrt(dx * dx + dy * dy); if (d >= p.ro) continue;
    const t = d <= p.ri ? 1 : 1 - smooth(p.ri, p.ro, d);
    if (t > w) { w = t; padTop = p.top; }
  }
  return w;
}
function terrainCoarse(lat, lon) {
  if (hwNear(lat, lon)) return -0.8;   // 하와이는 섬 모형을 따로 그려요
  let h = Math.max(jejuZone(lat, lon) ? -0.65 : terrainBase(lat, lon), isleH(lat, lon));
  for (const b of PEAK_BUMPS) {
    const dy = lat - b.lat; if (dy > 1.3 || dy < -1.3) continue;
    let dx = lon - b.lon; if (dx > 180) dx -= 360; else if (dx < -180) dx += 360;
    dx *= b.k; if (dx > 1.3 || dx < -1.3) continue;
    const q = (dx * dx + dy * dy) / (b.sig * b.sig);
    if (q < 9) h += b.amp * Math.exp(-q);
  }
  if (LM_PADS.length) { const w = lmPadW(lat, lon); if (w > 0 && h > padTop) h -= (h - padTop) * w; }
  return h;
}
// ---- 화산 모형의 높이: 활화산(용암이 흐르는 원뿔), 백두산(칼데라와 천지), 후지산(성층 화산). 물줄기를 그린 뒤 CONES에 채워요
// 로컬 좌표(단위): x = 동쪽, z = 북쪽, th = 동쪽에서 북쪽으로 잰 각. t = 0(분화구 테두리) ~ 1(산기슭)
const CONES = [];
const angD = (a, b) => { let d = a - b; d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2; return d; };
const slopeProf = (t, k) => (Math.exp(-k * t) - Math.exp(-k)) / (1 - Math.exp(-k));   // 위는 가파르고 아래로 갈수록 완만한 화산 비탈
const LAVA_LAKE = 0.62;   // 용암 호수 반지름(분화구 테두리의 비율)
// 용암 줄기의 가운데 각도와 반폭(단위). 셰이더(VOLC_GLSL)의 lavaMid·lavaWid와 같은 식이에요
const lavaMid = (f, t) => f[0] + 0.3 * Math.sin(t * 5 + f[2]) * t + 0.13 * Math.sin(t * 13 + f[2] * 2.3) * t;
const lavaWid = (f, t) => f[3] * (0.75 + 0.75 * t) * Math.sqrt(clamp((f[1] - t) / 0.1, 0, 1));
function coneRim(c, th) { return c.rT * (1 + c.wob * (Math.sin(2 * th + c.seed) + 0.6 * Math.sin(5 * th + c.seed * 2))); }
function coneLocalH(c, x, z) {
  const r = Math.hypot(x, z), th = Math.atan2(z, x), rim = coneRim(c, th);
  let top = c.top;
  for (const [a, w, h] of c.peaks) { const d = angD(th, a) / w; top += h * Math.exp(-d * d); }        // 둘레 봉우리(+)와 파인 곳(-)
  if (r <= rim) {
    const f = r / rim;
    return f <= c.lake ? c.floor : c.floor + (top - c.floor) * Math.pow((f - c.lake) / (1 - c.lake), c.wall);   // 분화구 벽과 평평한 바닥(호수)
  }
  const t = (r - rim) / (c.rB - rim); if (t > 1) return -9;
  let h = c.foot + (c.top - c.foot) * slopeProf(t, c.k) + (top - c.top) * Math.exp(-Math.pow(t / c.pk, 2));
  h -= c.gully * Math.abs(Math.sin(c.nG * 0.5 * th + c.seed + Math.sin(t * 5 + c.seed) * 0.25)) * smooth(0, 0.25, t) * (1 - 0.6 * t);   // 빗물이 판 골짜기
  for (const f of c.flows) { const d = (angD(th, lavaMid(f, t)) * r) / 0.17; if (t < f[1]) h -= 0.05 * Math.exp(-d * d); }        // 용암이 흐르는 얕은 고랑
  return h;
}
const coneLocal = (c, lat, lon) => { let dx = lon - c.lon; if (dx > 180) dx -= 360; else if (dx < -180) dx += 360; return [dx * c.ck * JU, (lat - c.lat) * JU]; };
function coneH(lat, lon) {
  let best = -9;
  for (const c of CONES) {
    if (Math.abs(lat - c.lat) * JU > c.rB) continue;
    const [x, z] = coneLocal(c, lat, lon); if (x > c.rB || x < -c.rB) continue;
    best = Math.max(best, coneLocalH(c, x, z));
  }
  return best;
}
// 바다 칸에 솟은 화산(크라카타우 등) 위에서는 가장 가까운 땅 칸의 기후·나라를 써요
function landCell(lat, lon) {
  const ci = cell(lat, lon); if (KC[ci] || coneH(lat, lon) < 0) return ci;
  for (let r = 0.25; r <= 1.5; r += 0.25) for (let k = 0; k < 16; k++) { const a = (k / 8) * Math.PI, q = cell(lat + Math.sin(a) * r, lon + (Math.cos(a) * r) / Math.max(0.2, Math.cos(lat * DEG))); if (KC[q]) return q; }
  return ci;
}
// 화산의 맨바위 비탈인지(나무를 심거나 동물이 다니지 않는 곳)
const coneBare = (lat, lon) => CONES.some((c) => { if (Math.abs(lat - c.lat) * JU > c.rB) return false; const [x, z] = coneLocal(c, lat, lon); return Math.hypot(x, z) < c.rT + (c.rB - c.rT) * c.bare; });
const terrainH = (lat, lon) => Math.max(terrainCoarse(lat, lon), jejuH(lat, lon), hawaiiH(lat, lon), coneH(lat, lon));
const elevMeters = (lat, lon) => { if (hwNear(lat, lon)) { const k = hwIdx(lat, lon); return HW_F[k] < 0.5 ? 0 : HW_M[k]; } sampleLE(lat, lon, _s); return _s.land < 0.5 ? 0 : Math.max(0, _s.elev * 25); };
const dirLat = (v) => Math.asin(clamp(v.y, -1, 1)) / DEG;
const dirLon = (v) => Math.atan2(v.x, v.z) / DEG;
function llDir(lat, lon, out) {
  const la = lat * DEG, lo = lon * DEG, c = Math.cos(la);
  return out.set(c * Math.sin(lo), Math.sin(la), c * Math.cos(lo));
}
const hDir = (v) => terrainH(dirLat(v), dirLon(v));

// 값 노이즈
function hash(x, y) { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), tx = x - xi, ty = y - yi;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
}
let rngSeed = 12345;
const rnd = () => { rngSeed = (Math.imul(rngSeed, 1664525) + 1013904223) | 0; return (rngSeed >>> 0) / 4294967296; };

const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
// 쾨펜 31가지 → 학교에서 배우는 14가지 기후 (해발 약 2,000m 이상은 고산 기후)
const HIGH_E = Math.round(HIGHLAND_M / 25);
const KLIM = CLASSES.map((c) => KOPPEN_TO_CLIMATE[c]);
const CRGB = Object.fromEntries(CLIMATES.map((c) => [c.id, hex(c.color)]));
function climateOfCell(ci, lat) {
  const k = KC[ci]; if (!k) return '';
  const id = KLIM[k - 1];
  return id !== 'EF' && Math.abs(lat) < 60 && ELEV[ci] >= HIGH_E ? 'H' : id;
}
// 하와이는 바람받이·바람그늘의 기후가 몇 km 사이에 달라져서 촘촘한 자료로 정해요
const hwClimate = (lat, lon) => { const k = hwIdx(lat, lon); return HW_F[k] < 0.5 ? '' : HW_M[k] >= HIGHLAND_M ? 'H' : KOPPEN_TO_CLIMATE[hwKoppen(k)]; };
const climateAt = (lat, lon) => (hwNear(lat, lon) && hwClimate(lat, lon)) || climateOfCell(cell(lat, lon), lat);
// 나무 없는 바위섬 (독도: 동도·서도). 게임 속 독도 위치(islands.py)와 맞춰요
const ROCKY_ISLES = [{ lat: 37.24, lon: 131.87, r: 0.12 }];   // 독도(실제 위치). 땅 칸 없이 작은 바위섬 모형만 놓아요
const isRockyIsle = (lat, lon) => ROCKY_ISLES.some((q) => Math.abs(lat - q.lat) < q.r && Math.abs(lon - q.lon) < q.r);
// 나무를 심지 않는 곳: 제주도(게임 속 제주도 범위, islands.py와 맞춰요), 하와이(섬 크기에 맞는 작은 나무를 따로 심어요)
const NO_TREE = [{ lat: 33.37, lon: 126.55, rlat: 0.55, rlon: 0.95 }, { lat: 20.44, lon: -157.93, rlat: 3, rlon: 4.8 }];
const noTreeZone = (lat, lon) => NO_TREE.some((q) => Math.abs(lat - q.lat) < q.rlat && Math.abs(lon - q.lon) < q.rlon);
// 좁은 해협: 데이터 칸(약 28km)보다 훨씬 좁아서 실제 물길을 따라 물줄기를 따로 그려요. 폭은 보이도록 조금 넓혔어요
const STRAITS = [
  { name: '보스포루스 해협', w: 0.1, pts: [[40.93, 28.99], [40.99, 29.0], [41.03, 29.01], [41.07, 29.04], [41.1, 29.06], [41.15, 29.08], [41.2, 29.12], [41.26, 29.14], [41.33, 29.16]] },
  { name: '조호르 해협', w: 0.09, pts: [[1.27, 103.52], [1.36, 103.62], [1.43, 103.7], [1.47, 103.8], [1.46, 103.9], [1.42, 104.0], [1.39, 104.08]] },
  { name: '다르다넬스 해협', w: 0.12, pts: [[39.93, 26.08], [40.02, 26.2], [40.1, 26.3], [40.15, 26.4], [40.2, 26.45], [40.3, 26.55], [40.4, 26.66], [40.45, 26.75], [40.5, 26.9], [40.56, 27.06]] }
];
function straitAt(lat, lon, extra = 0) {
  const k = Math.cos(lat * DEG);
  for (const st of STRAITS) {
    for (let i = 0; i < st.pts.length - 1; i++) {
      const [ay, ax] = st.pts[i], [by, bx] = st.pts[i + 1];
      const px = lon * k, qx = ax * k, rx = bx * k, dx = rx - qx, dy = by - ay;
      const t = clamp(((px - qx) * dx + (lat - ay) * dy) / (dx * dx + dy * dy), 0, 1);
      if (Math.hypot(px - (qx + t * dx), lat - (ay + t * dy)) <= st.w / 2 + extra) return st;
    }
  }
  return null;
}
const kname = (id) => (CLIMATE[id] ? CLIMATE[id].ko : id);
// 예전 기록(쾨펜 31가지 도장)을 새 14가지로 옮겨요
for (const key of Object.keys(save.stamps)) {
  if (!CLIMATE[key]) { const nk = KOPPEN_TO_CLIMATE[key]; if (nk && !save.stamps[nk]) save.stamps[nk] = save.stamps[key]; delete save.stamps[key]; }
}

// ---------------------------------------------------------------- 지명
function oceanName(lat, lon) {
  const inB = (a, b, c, d) => lat >= a && lat <= b && lon >= c && lon <= d;
  const st = straitAt(lat, lon); if (st) return st.name;
  if (lat > 66) return '북극해';
  if (lat < -60) return '남극해';
  if (inB(30, 46, -6, 36.5)) return '지중해';
  if (inB(40.3, 41.05, 26.9, 29.95)) return '마르마라해';
  if (inB(40.5, 47.5, 27, 42)) return '흑해';
  if (inB(36, 47.5, 46, 55.5)) return '카스피해';
  if (inB(53, 66, 9, 31)) return '발트해';
  if (inB(51, 61.5, -4, 9)) return '북해';
  if (inB(33.5, 52, 127.5, 142.5)) return '동해';
  if (inB(33, 41.5, 117, 127)) return '황해';
  if (inB(24, 33, 119, 131)) return '동중국해';
  if (inB(-1, 24, 99, 121)) return '남중국해';
  if (inB(51, 64.5, -96, -76)) return '허드슨만';
  if (inB(18, 31, -98, -80.5)) return '멕시코만';
  if (inB(9, 22, -88, -60)) return '카리브해';
  if (inB(12, 30, 32, 43.6)) return '홍해';
  if (inB(23.5, 30.5, 47.5, 57)) return '페르시아만';
  if (inB(5, 23, 80, 95)) return '벵골만';
  if (inB(5, 25, 55, 75)) return '아라비아해';
  if (lat < 0) {
    if (lon >= 20 && lon < 147) return '인도양';
    if (lon >= -68 && lon < 20) return '대서양';
    return '태평양';
  }
  const th = lat < 9 ? -78 : lat < 18 ? -84 : lat < 30 ? -98 : -80;
  if (lon > th && lon < 30) return '대서양';
  if (lon >= 30 && lon < 100 && lat < 30) return '인도양';
  return '태평양';
}
const countryKo = (i) => (i ? COUNTRY_KO[COUNTRIES[i - 1]] || COUNTRIES[i - 1] : '');

// ---------------------------------------------------------------- 계절
// 지구 자전축이 23.5° 기울어 공전하므로 달마다 태양이 머리 위에 오는 위도(태양 적위)가 남북으로 옮겨 가요.
// 그래서 북반구와 남반구는 계절이 반대이고, 극지방에는 백야·극야가 생기고, 계절풍(몬순) 지역은 우기·건기가 나뉘어요.
// SEA.m: 0 = 1월 1일 ~ 12 = 12월 31일 (소수까지, 부드럽게 바뀌어요)
const SEA = { m: new Date().getMonth() + Math.min(0.95, (new Date().getDate() - 0.5) / 31), target: null, play: false };
const TAU = Math.PI * 2;
// 기후(쾨펜 31가지)마다: 가장 추운 달·가장 더운 달 평균 기온(대략), 건기에 풀이 마르는 정도, 낙엽수 비율
const SEA_K = {
  Af: [25, 27, 0, 0], Am: [24, 28, 0.35, 0], Aw: [22, 29, 0.85, 0], As: [22, 28, 0.75, 0],
  BWh: [14, 34, 0, 0], BWk: [-1, 26, 0, 0], BSh: [18, 31, 0.6, 0], BSk: [-2, 23, 0.3, 0],
  Csa: [9, 26, 0.75, 0.1], Csb: [8, 19, 0.55, 0.1], Csc: [2, 12, 0.3, 0],
  Cwa: [8, 27, 0.45, 0.45], Cwb: [10, 20, 0.5, 0.3], Cwc: [2, 12, 0.3, 0.1],
  Cfa: [4, 26, 0, 0.6], Cfb: [3, 17, 0, 0.45], Cfc: [-1, 11, 0, 0.1],
  ET: [-22, 5, 0, 0], EF: [-35, -8, 0, 0]
};
for (const a of 'swf') {
  const dry = a === 'w' ? 0.25 : a === 's' ? 0.35 : 0;
  SEA_K['D' + a + 'a'] = [-6, 24, dry, 0.6]; SEA_K['D' + a + 'b'] = [-12, 18, dry, 0.5];
  SEA_K['D' + a + 'c'] = [-22, 14, dry, 0.2]; SEA_K['D' + a + 'd'] = [-38, 12, dry, 0.25];
}
// 칸마다 계절 자료: R = 눈 덮임 문턱, G = 건기에 풀이 마르는 정도, A = 낙엽수
const SEA_DATA = new Uint8Array(WW * WH * 4);
for (let y = 0; y < WH; y++) {
  const lat = 90 - (y + 0.5) / 4, al = Math.abs(lat);
  for (let x = 0; x < WW; x++) {
    const ci = y * WW + x, k = KC[ci], o = ci * 4;
    if (!k) { SEA_DATA[o] = 255; continue; }
    const s = SEA_K[CLASSES[k - 1]] || [10, 20, 0, 0];
    // 찬 사막·스텝은 넓게 퍼져 있어 위도에 따라 겨울 추위가 많이 달라요(몽골·카자흐스탄은 춥고 에스파냐는 덜 추워요)
    const mid = (s[0] + s[1]) / 2 - (CLASSES[k - 1][2] === 'k' && CLASSES[k - 1][0] === 'B' ? (al - 40) * 0.8 : 0), amp = Math.max(1, (s[1] - s[0]) / 2), e = ELEV[ci] / 248;
    // 추운 달 기온이 -1℃보다 낮은 달은 눈이 쌓여요. 높은 산은 겨울에 눈이 더 내려와요
    let thr = (mid + 1) / amp + (vnoise(x * 0.18, y * 0.18) - 0.5) * 0.3 - smooth(0.4, 0.7, e) * 0.6 * smooth(15, 35, al);
    if (CLASSES[k - 1] === 'EF') thr = -1;
    SEA_DATA[o] = clamp(Math.round(((thr + 1) / 2.5) * 255), 0, 255);
    SEA_DATA[o + 1] = s[2] * 255; SEA_DATA[o + 3] = lat < 0 ? 0 : s[3] * 255; // 남반구 숲은 대부분 늘푸른 나무(유칼립투스 등)
  }
}
const seaTex = new THREE.DataTexture(SEA_DATA, WW, WH, THREE.RGBAFormat);
seaTex.magFilter = seaTex.minFilter = THREE.LinearFilter; seaTex.generateMipmaps = false; seaTex.needsUpdate = true;
// 지금 얼마나 건기인지(0 = 우기, 1 = 건기): 달마다의 우기·건기를 달 한가운데끼리 부드럽게 이어요
const rainCell = (lat, lon) => clamp(Math.floor((90 - lat) * 2), 0, RH - 1) * RW + ((Math.floor((lon + 180) * 2) % RW) + RW) % RW;
const isWet = (lat, lon, mi) => !!((WETM[rainCell(lat, lon)] >> mi) & 1);
function dryAt(bits, m) {
  const x = (m + 11.5) % 12, i = Math.floor(x), t = x - i;
  return 1 - ((bits >> i) & 1) * (1 - t) - ((bits >> ((i + 1) % 12)) & 1) * t;
}
const DRY_DATA = new Uint8Array(RW * RH * 4);
const dryTex = new THREE.DataTexture(DRY_DATA, RW, RH, THREE.RGBAFormat);
dryTex.magFilter = dryTex.minFilter = THREE.LinearFilter; dryTex.generateMipmaps = false;
let dryKey = -1;
function updateDryTex(m) {
  const k = Math.round(m * 16); if (k === dryKey) return;
  dryKey = k;
  for (let i = 0; i < RW * RH; i++) DRY_DATA[i * 4] = dryAt(WETM[i], k / 16) * 255;
  dryTex.needsUpdate = true;
}
updateDryTex(SEA.m);
const seaU = { tSea: { value: seaTex }, tDry: { value: dryTex }, uMon: { value: SEA.m }, uDec: { value: 0 } };
// 태양 적위(°): 6월 하순 +23.4(북회귀선), 12월 하순 -23.4(남회귀선), 3·9월 0(적도)
const declOf = (m) => -23.44 * Math.cos((TAU * (m * 30.44 + 10)) / 365);
// 반구별 '겨울 한가운데'로부터의 가까움(1 = 한겨울, -1 = 한여름)
const coldPhase = (lat, m) => Math.cos((TAU * (m - 0.5 - (lat < 0 ? 6 : 0))) / 12);
function seaAt(lat, lon, m = SEA.m) {
  const o = cell(lat, lon) * 4, hs = lat < 0 ? 6 : 0;
  const thr = (SEA_DATA[o] / 255) * 2.5 - 1, c = coldPhase(lat, m);
  const dm = ((m - 9.7 - hs + 18) % 12) - 6;
  return {
    snow: smooth(thr - 0.05, thr + 0.45, c),
    aut: (SEA_DATA[o + 3] / 255) * Math.exp((-dm * dm) / 0.8),
    decid: SEA_DATA[o + 3] / 255
  };
}
// 낮 길이(시간)와 한낮 해 높이(°)
function sunInfo(lat, m = SEA.m) {
  const d = declOf(m), x = -Math.tan(lat * DEG) * Math.tan(d * DEG);
  const day = x <= -1 ? 24 : x >= 1 ? 0 : (2 * Math.acos(x)) / DEG / 15;
  return { decl: d, day, noon: 90 - Math.abs(lat - d) };
}
// 계절에 따라 늘었다 줄었다 하는 바다 얼음(해빙). 북극해는 3월에 가장 넓고 9월에 가장 좁아요(남극해는 반대)
function seaIceEdge(lat, lon, m = SEA.m) {
  if (lat >= 0) {
    let e = 71.5 + 8.5 * Math.cos((TAU * (m - 8.5)) / 12);
    if (lon > -30 && lon < 60) e += 7 * smooth(-30, -15, lon) * (1 - smooth(40, 60, lon)); // 따뜻한 북대서양 해류: 노르웨이 앞바다는 잘 안 얼어요
    if (lon > 135 && lon < 165) e -= 9 * smooth(135, 142, lon) * (1 - smooth(155, 165, lon)); // 오호츠크해·베링해는 겨울에 남쪽까지 얼어요
    return e;
  }
  return -65.5 + 5.5 * Math.cos((TAU * (m - 8.7)) / 12);
}
const seaIceNow = (lat, lon) => { const n = (vnoise((lon + 180) * 0.12, lat * 0.25) - 0.5) * 4; return lat >= 0 ? lat > seaIceEdge(lat, lon) + n : lat < seaIceEdge(lat, lon) - n; };
// 셰이더에서 쓰는 같은 계산(GLSL). p = 위·경도(°)
const SEA_GLSL = `
uniform sampler2D tSea; uniform sampler2D tDry; uniform float uMon; uniform float uDec;
float seaHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float seaNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(seaHash(i), seaHash(i + vec2(1., 0.)), f.x), mix(seaHash(i + vec2(0., 1.)), seaHash(i + vec2(1., 1.)), f.x), f.y); }
// x = 눈, y = 건기(마른 풀), z = 단풍, w = 잎 진 겨울
vec4 seaState(vec2 p){
  vec4 sd = texture2D(tSea, vec2(p.y / 360. + .5, .5 - p.x / 180.));
  float hs = p.x < 0. ? 6. : 0.;
  float c = cos(6.2831853 * (uMon - .5 - hs) / 12.);
  float thr = sd.r * 2.5 - 1.;
  float snow = smoothstep(thr - .05, thr + .45, c);
  float dry = sd.g * texture2D(tDry, vec2(p.y / 360. + .5, .5 - p.x / 180.)).r;
  float dm = mod(uMon - 9.7 - hs + 18., 12.) - 6.;
  float aut = sd.a * exp(-dm * dm / .8);
  float bare = sd.a * smoothstep(.2, .75, c);
  return vec4(snow, dry, aut, bare);
}
// 우기(건기가 있는 기후의 비 오는 계절)에는 들판이 푸르러져요
float seaWet(vec2 p){
  vec2 uv = vec2(p.y / 360. + .5, .5 - p.x / 180.);
  return texture2D(tSea, uv).g * (1. - texture2D(tDry, uv).r);
}`;
// ---------------------------------------------------------------- 땅·바다의 잔무늬
// 붓으로 톡톡 찍은 듯한 무늬 한 장(R 풀, G 모래 물결, B 얼룩, A 물비늘)을 땅과 바다가 함께 써요. 이어 붙여도 경계가 없어요
const detailTex = (() => {
  const S = 256, out = new Uint8Array(S * S * 4); let sd = 99;
  const rn = () => ((sd = (sd * 16807) % 2147483647) - 1) / 2147483646;
  const layer = (ch, bg, draw) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d', { willReadFrequently: true });
    g.fillStyle = bg; g.fillRect(0, 0, S, S); draw(g);
    const d = g.getImageData(0, 0, S, S).data; for (let i = 0; i < S * S; i++) out[i * 4 + ch] = d[i * 4];
  };
  const wrap = (x, y, r, f) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (x + ox > -r && x + ox < S + r && y + oy > -r && y + oy < S + r) f(x + ox, y + oy); };
  const gray = (v, a) => `rgba(${v},${v},${v},${a})`;
  layer(0, '#808080', (g) => { g.lineCap = 'round'; for (let i = 0; i < 620; i++) { const x = rn() * S, y = rn() * S, a = rn() * 6.28, l = 5 + rn() * 8, c = (rn() - 0.5) * 7; g.strokeStyle = gray(rn() < 0.55 ? 215 : 45, 0.5); g.lineWidth = 2 + rn() * 2.4;
    wrap(x, y, 20, (u, v) => { g.beginPath(); g.moveTo(u, v); g.quadraticCurveTo(u + Math.cos(a) * l / 2 - Math.sin(a) * c, v + Math.sin(a) * l / 2 + Math.cos(a) * c, u + Math.cos(a) * l, v + Math.sin(a) * l); g.stroke(); }); } });
  layer(1, '#808080', (g) => { const im = g.getImageData(0, 0, S, S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = 6.2832 / S, w = Math.sin(y * k * 7 + 1.5 * Math.sin(x * k * 2) + 0.9 * Math.sin(x * k * 3 + y * k * 2)); im.data[(y * S + x) * 4] = 128 + w * 80; } g.putImageData(im, 0, 0); });
  layer(2, '#808080', (g) => { for (let i = 0; i < 90; i++) { const x = rn() * S, y = rn() * S, r = 14 + rn() * 34, v = rn() < 0.5 ? 235 : 20; wrap(x, y, r, (u, w) => { const q = g.createRadialGradient(u, w, 0, u, w, r); q.addColorStop(0, gray(v, 0.45)); q.addColorStop(1, gray(v, 0)); g.fillStyle = q; g.fillRect(u - r, w - r, r * 2, r * 2); }); } });
  layer(3, '#000000', (g) => { g.lineCap = 'round'; for (let i = 0; i < 26; i++) { const x = rn() * S, y = rn() * S, l = 10 + rn() * 20; g.strokeStyle = gray(255, 0.5 + rn() * 0.5); g.lineWidth = 2 + rn() * 1.6; wrap(x, y, 50, (u, v) => { g.beginPath(); g.moveTo(u, v); g.quadraticCurveTo(u + l / 2, v - 4, u + l, v); g.stroke(); }); } });
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
})();
const detU = { tDet: { value: detailTex } };
const DET_GLSL = `
uniform sampler2D tDet; varying vec3 vWp;
// 지구 표면 어디서나 늘어지지 않게 세 방향에서 비춰 섞어요
vec4 detail(vec3 p, float s){ vec3 w = pow(abs(normalize(p)), vec3(6.)); w /= w.x + w.y + w.z; p *= s;
  return texture2D(tDet, p.zy) * w.x + texture2D(tDet, p.xz) * w.y + texture2D(tDet, p.xy) * w.z; }
float waveH(vec3 p, float t){ return (sin(p.x * .9 + t * 1.3) * .5 + sin(p.z * 1.1 - t * 1.1) * .5 + sin(p.y * 1.3 + t * .8) * .4) * .07; }`;
const waterU = { value: 0 };
// 둥근 땅 너머라 보이지 않는 조각은 그리지 않아요. 카메라 높이에서 지평선까지의 거리 + 지평선 너머로 솟은 산이 보이는 거리
const horizonOf = (r) => Math.sqrt(Math.max(0, r * r - R * R)) + Math.sqrt(2 * R * 12);
const inHorizon = (b, hor) => !b || camera.position.distanceTo(b.center) - b.radius < hor;
const tiles = [];
// 지구 한 덩어리를 15° 조각으로 나눠요. 꼭짓점은 함께 쓰고 그릴 삼각형 목록만 나눠서 이음매가 없어요
function addTiles(geo, nLon, nLat, mat) {
  const src = geo.index.array, NX = 24, NY = 12, sx = nLon / NX, sy = nLat / NY, pos = geo.attributes.position;
  for (let ty = 0; ty < NY; ty++) for (let tx = 0; tx < NX; tx++) {
    const j0 = Math.round(ty * sy), j1 = Math.round((ty + 1) * sy), i0 = Math.round(tx * sx), i1 = Math.round((tx + 1) * sx), w = (i1 - i0) * 6, idx = new Uint32Array(w * (j1 - j0));
    for (let j = j0; j < j1; j++) idx.set(src.subarray((j * nLon + i0) * 6, (j * nLon + i1) * 6), (j - j0) * w);
    const g = new THREE.BufferGeometry(); for (const a in geo.attributes) g.setAttribute(a, geo.attributes[a]);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const c = new THREE.Vector3().fromBufferAttribute(pos, Math.round((j0 + j1) / 2) * (nLon + 1) + Math.round((i0 + i1) / 2)), v = new THREE.Vector3(); let r2 = 0;
    for (let j = j0; j <= j1; j += Math.max(1, (j1 - j0) >> 3)) for (let i = i0; i <= i1; i += Math.max(1, (i1 - i0) >> 3)) r2 = Math.max(r2, v.fromBufferAttribute(pos, j * (nLon + 1) + i).distanceToSquared(c));
    g.boundingSphere = new THREE.Sphere(c, Math.sqrt(r2) + 3);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m); tiles.push(m);
  }
}
// ---------------------------------------------------------------- 렌더러
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LOW, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, LOW ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight, false);
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(new THREE.Color('#d6e6ef'), 45, 160);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, R * 30);
camera.layers.enable(1);
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
});

// 로우 폴리 재질: 면마다 평평하게 칠해져 각진 디오라마 느낌이 나요
const matCache = {};
function toon(color) {
  if (!matCache[color]) matCache[color] = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.92, metalness: 0 });
  return matCache[color];
}

const amb = new THREE.AmbientLight(0xffffff, 0.35);
const hemi = new THREE.HemisphereLight(0xdcefff, 0xb3a184, 1.3);
const sun = new THREE.DirectionalLight(0xfff2de, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
{ const sc = sun.shadow.camera; sc.left = -18; sc.right = 18; sc.top = 18; sc.bottom = -18; sc.near = 1; sc.far = 160; }
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
scene.add(amb, hemi, sun, sun.target);

// ---------------------------------------------------------------- 텍스처 만들기
await nextFrame();
loadMsg('쾨펜 기후 색을 칠하고 있어요');
// 캔버스 글씨는 한 번 그리면 글꼴이 나중에 와도 바뀌지 않아요. 파일에 든 주아(한글·라틴)를 먼저 다 읽고 나서 그려요
try { await Promise.race([document.fonts.load('40px Jua', '가A'), new Promise((r) => setTimeout(r, 8000))]); } catch (e) {}

const TW = 2048, TH = 1024;
const SAND = hex('#efe1b0'), SEABED = hex('#2f74b8'), ROCK = hex('#8e9fb4'), SNOW = [250, 252, 255];
function makeLandCanvas() {
  const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
  const g = cv.getContext('2d');
  const im = g.createImageData(TW, TH), d = im.data;
  for (let y = 0; y < TH; y++) {
    const lat = 90 - ((y + 0.5) / TH) * 180;
    const dy = (90 - lat) * 4;
    for (let x = 0; x < TW; x++) {
      const lon = -180 + ((x + 0.5) / TW) * 360;
      const dx = (lon + 180) * 4;
      const ci = clampY(Math.floor(dy)) * WW + wrapX(Math.floor(dx));
      let r, gg, b;
      const k0 = KC[ci];
      if (!k0) { const s = smooth(0.2, 0.55, COAST[ci]); r = SEABED[0] + (SAND[0] - SEABED[0]) * s; gg = SEABED[1] + (SAND[1] - SEABED[1]) * s; b = SEABED[2] + (SAND[2] - SEABED[2]) * s; }
      else {
        const jx = (vnoise(dx * 0.35, dy * 0.35) - 0.5) * 2.4 + (vnoise(dx * 1.3 + 50, dy * 1.3) - 0.5) * 0.9;
        const jy = (vnoise(dx * 0.35 + 91, dy * 0.35 + 17) - 0.5) * 2.4 + (vnoise(dx * 1.3, dy * 1.3 + 77) - 0.5) * 0.9;
        const cj = clampY(Math.floor(dy + jy)) * WW + wrapX(Math.floor(dx + jx));
        const code = climateOfCell(KC[cj] ? cj : ci, lat);
        // 땅 색: 기후가 아니라 위성 사진에서 본 실제 식생 색을 써요
        const c = isRockyIsle(lat, lon) ? hex(vnoise(dx * 2, dy * 2) > 0.5 ? '#8b8d94' : '#9c9ea5') : lcColor(KC[cj] ? cj : ci); r = c[0]; gg = c[1]; b = c[2];
        const e = ELEV[ci] / 248;
        if (code !== 'EF') {
          const rm = smooth(0.45, 0.75, e) * 0.35;
          r += (ROCK[0] - r) * rm; gg += (ROCK[1] - gg) * rm; b += (ROCK[2] - b) * rm;
          const sm = smooth(0.74, 0.84, e + (vnoise(dx * 0.8, dy * 0.8) - 0.5) * 0.08);
          r += (SNOW[0] - r) * sm; gg += (SNOW[1] - gg) * sm; b += (SNOW[2] - b) * sm;
        }
        const br = 0.96 + 0.08 * vnoise(dx * 0.9 + 300, dy * 0.9);
        r *= br; gg *= br; b *= br;
        // 국경선
        const c0 = CT[ci];
        // 둘레 네 방향을 보고 나라가 바뀌면 진한 선을 그어요(약 2픽셀 굵기)
        if (c0) {
          const o = 0.6, yA = clampY(Math.floor(dy)) * WW, xA = wrapX(Math.floor(dx));
          const n1 = CT[yA + wrapX(Math.floor(dx + o))], n2 = CT[yA + wrapX(Math.floor(dx - o))];
          const n3 = CT[clampY(Math.floor(dy + o)) * WW + xA], n4 = CT[clampY(Math.floor(dy - o)) * WW + xA];
          if ((n1 && n1 !== c0) || (n2 && n2 !== c0) || (n3 && n3 !== c0) || (n4 && n4 !== c0)) { r = r * 0.45 + 70 * 0.55; gg = gg * 0.45 + 52 * 0.55; b = b * 0.45 + 64 * 0.55; }
        }
      }
      const o = (y * TW + x) * 4;
      d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  return cv;
}
// 해안 근접도
const COAST = new Float32Array(WW * WH);
(function () {
  const tmp = new Float32Array(WW * WH), rad = 6;
  for (let i = 0; i < WW * WH; i++) COAST[i] = KC[i] ? 1 : 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < WH; y++) {
      let acc = 0; const row = y * WW;
      for (let x = -rad; x <= rad; x++) acc += COAST[row + wrapX(x)];
      for (let x = 0; x < WW; x++) { tmp[row + x] = acc / (2 * rad + 1); acc += COAST[row + wrapX(x + rad + 1)] - COAST[row + wrapX(x - rad)]; }
    }
    for (let x = 0; x < WW; x++) {
      let acc = 0;
      for (let y = -rad; y <= rad; y++) acc += tmp[clampY(y) * WW + x];
      for (let y = 0; y < WH; y++) { COAST[y * WW + x] = acc / (2 * rad + 1); acc += tmp[clampY(y + rad + 1) * WW + x] - tmp[clampY(y - rad) * WW + x]; }
    }
  }
})();
const isSeaIce = (lat, lon) => {
  const n = vnoise((lon + 180) * 0.12, lat * 0.12) * 5;
  return lat > 77 + n - 2 || lat < -66.5 - n + 1.5;
};
function makeOceanCanvas() {
  const W2 = 2048, H2 = 1024;
  const cv = document.createElement('canvas'); cv.width = W2; cv.height = H2;
  const g = cv.getContext('2d');
  const im = g.createImageData(W2, H2), d = im.data;
  const deep = hex('#3a8bd6'), mid = hex('#55ade6'), shal = hex('#8edbf0'), ice = hex('#eef7fb');
  for (let y = 0; y < H2; y++) {
    const lat = 90 - ((y + 0.5) / H2) * 180;
    const fy = (90 - lat) * 4 - 0.5, y0 = Math.floor(fy), ty = fy - y0;
    for (let x = 0; x < W2; x++) {
      const lon = -180 + ((x + 0.5) / W2) * 360;
      const fx = (lon + 180) * 4 - 0.5, x0 = Math.floor(fx), tx = fx - x0;
      const a = COAST[clampY(y0) * WW + wrapX(x0)], b = COAST[clampY(y0) * WW + wrapX(x0 + 1)];
      const c = COAST[clampY(y0 + 1) * WW + wrapX(x0)], e = COAST[clampY(y0 + 1) * WW + wrapX(x0 + 1)];
      const s = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + e * tx) * ty;
      const m1 = smooth(0.0, 0.18, s), m2 = smooth(0.2, 0.55, s);
      let r = deep[0] + (mid[0] - deep[0]) * m1, gg = deep[1] + (mid[1] - deep[1]) * m1, bb = deep[2] + (mid[2] - deep[2]) * m1;
      r += (shal[0] - r) * m2; gg += (shal[1] - gg) * m2; bb += (shal[2] - bb) * m2;
      const nz = 0.96 + 0.08 * vnoise(x * 0.05, y * 0.05);
      r *= nz; gg *= nz; bb *= nz;
      if (isSeaIce(lat, lon)) { const f = 0.9 + 0.1 * vnoise(x * 0.2, y * 0.2); r = ice[0] * f; gg = ice[1] * f; bb = ice[2] * f; }
      const o = (y * W2 + x) * 4;
      d[o] = r; d[o + 1] = gg; d[o + 2] = bb; d[o + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  // 물결 무늬
  g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 2.2; g.lineCap = 'round';
  rngSeed = 777;
  for (let n = 0; n < 0; n++) {
    const x = rnd() * W2, y = H2 * 0.12 + rnd() * H2 * 0.74;
    const lat = 90 - (y / H2) * 180, lon = -180 + (x / W2) * 360;
    if (COAST[cell(lat, lon)] > 0.02 || isSeaIce(lat, lon)) continue;
    const sx = 1 / Math.max(0.25, Math.cos(lat * DEG));
    g.save(); g.translate(x, y); g.scale(sx, 1);
    g.beginPath(); g.moveTo(-7, 0); g.quadraticCurveTo(-3.5, -4, 0, 0); g.quadraticCurveTo(3.5, 4, 7, 0); g.stroke();
    g.restore();
  }
  // 바다 이름
  const labels = [['태평양', 5, -150, 46], ['태평양', -25, -125, 40], ['대서양', 25, -45, 40], ['대서양', -22, -18, 36], ['인도양', -22, 78, 40], ['북극해', 80, 0, 30], ['남극해', -62, 100, 30], ['태평양', 30, 160, 34]];
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [t, la, lo, size] of labels) {
    const x = ((lo + 180) / 360) * W2, y = ((90 - la) / 180) * H2;
    g.save(); g.translate(x, y); g.scale(1 / Math.max(0.3, Math.cos(la * DEG)), 1);
    g.font = `${size}px Jua, "Gowun Dodum", sans-serif`;
    g.fillStyle = 'rgba(255,255,255,.55)'; g.fillText(t, 0, 0); g.restore();
  }
  return cv;
}
const LAT_LINES = [[0, '#ff6b6b', '적도 0°'], [23.44, '#ffa94d', '북회귀선 23.5°N'], [-23.44, '#ffa94d', '남회귀선 23.5°S'], [66.56, '#74c0fc', '북극권 66.5°N'], [-66.56, '#74c0fc', '남극권 66.5°S']];
function drawLatLines(cv, withText) {
  const g = cv.getContext('2d'), W2 = cv.width, H2 = cv.height;
  for (const [la, col, name] of LAT_LINES) {
    const y = ((90 - la) / 180) * H2;
    g.save(); g.setLineDash([16, 12]); g.lineWidth = 3; g.strokeStyle = col; g.globalAlpha = 0.85;
    g.beginPath(); g.moveTo(0, y); g.lineTo(W2, y); g.stroke(); g.restore();
    if (withText) {
      g.save(); g.font = '15px Jua, "Gowun Dodum", sans-serif'; g.fillStyle = col; g.textAlign = 'center';
      const sx = 1 / Math.max(0.3, Math.cos(la * DEG));
      for (let lo = -165; lo < 180; lo += 45) {
        const x = ((lo + 180) / 360) * W2;
        g.save(); g.translate(x, y - 8); g.scale(sx, 1); g.fillText(name, 0, 0); g.restore();
      }
      g.restore();
    }
  }
}
await nextFrame();
const landCv = makeLandCanvas();
drawLatLines(landCv, false);
await nextFrame();
loadMsg('바다와 해빙을 그리고 있어요');
const oceanCv = makeOceanCanvas();
drawLatLines(oceanCv, true);
function canvasTex(cv) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.wrapS = THREE.RepeatWrapping; return t;
}

// ---------------------------------------------------------------- 지구 메시
await nextFrame();
loadMsg('산과 고원을 쌓고 있어요');
function buildSphere(nLon, nLat, hFn, rough) {
  const nv = (nLon + 1) * (nLat + 1);
  const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  let k = 0, u = 0;
  for (let j = 0; j <= nLat; j++) {
    const lat = 90 - (j / nLat) * 180, la = lat * DEG, cl = Math.cos(la), sl = Math.sin(la);
    for (let i = 0; i <= nLon; i++) {
      const lon = -180 + (i / nLon) * 360, lo = lon * DEG;
      let h = hFn(lat, lon);
      // 땅에는 살짝 울퉁불퉁한 각을 더해 로우 폴리 느낌을 내요
      if (rough && h > 0.12 && j > 0 && j < nLat) h += (hash(i % nLon, j) - 0.5) * 0.16 * Math.min(1, h / 0.5 + 0.4);
      const r = R + h;
      pos[k++] = r * cl * Math.sin(lo); pos[k++] = r * sl; pos[k++] = r * cl * Math.cos(lo);
      uv[u++] = i / nLon; uv[u++] = 1 - j / nLat;
    }
  }
  const idx = new Uint32Array(nLon * nLat * 6); let q = 0;
  for (let j = 0; j < nLat; j++) for (let i = 0; i < nLon; i++) {
    const a = j * (nLon + 1) + i, b = a + nLon + 1;
    idx[q++] = a; idx[q++] = b; idx[q++] = a + 1; idx[q++] = b; idx[q++] = b + 1; idx[q++] = a + 1;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  return geo;
}
const TER_NLON = LOW ? 760 : 1080, TER_NLAT = LOW ? 380 : 540;
const terrainGeo = buildSphere(TER_NLON, TER_NLAT, terrainCoarse, true);
// 화면에 그려진 지형 면의 실제 높이(꼭짓점 사이를 삼각형으로 이은 값). 깃발처럼 땅에 딱 붙여야 하는 물건에 써요
function meshVertH(i, j) {
  const lat = 90 - (j / TER_NLAT) * 180, lon = -180 + (i / TER_NLON) * 360;
  let h = terrainCoarse(lat, lon);
  if (h > 0.12 && j > 0 && j < TER_NLAT) h += (hash(i % TER_NLON, j) - 0.5) * 0.16 * Math.min(1, h / 0.5 + 0.4) * (LM_PADS.length ? 1 - lmPadW(lat, lon) : 1);
  return h;
}
function meshH(lat, lon) {
  const fj = ((90 - lat) / 180) * TER_NLAT, fi = ((lon + 180) / 360) * TER_NLON;
  const j = Math.min(TER_NLAT - 1, Math.floor(fj)), i = Math.floor(fi), v = fj - j, u = fi - i;
  const ha = meshVertH(i, j), ha1 = meshVertH(i + 1, j), hb = meshVertH(i, j + 1), hb1 = meshVertH(i + 1, j + 1);
  const m = u + v <= 1 ? ha + u * (ha1 - ha) + v * (hb - ha) : hb1 + (1 - u) * (hb - hb1) + (1 - v) * (ha1 - hb1);
  return Math.max(m, isleH(lat, lon), jejuH(lat, lon), hawaiiH(lat, lon), coneH(lat, lon));
}
// ---------------------------------------------------------------- 대륙별 주요 하천 (Natural Earth)
// 1° 칸마다 물길 조각을 모아 두면 가까운 강을 빨리 찾을 수 있어요
const RIVER_BUCKET = new Map();
RIVERS.forEach((rv, ri) => {
  for (const ln of rv.l) for (let i = 0; i < ln.length - 1; i++) {
    const [ay, ax] = ln[i], [by, bx] = ln[i + 1];
    for (let y = Math.floor(Math.min(ay, by)); y <= Math.floor(Math.max(ay, by)); y++)
      for (let x = Math.floor(Math.min(ax, bx)); x <= Math.floor(Math.max(ax, bx)); x++) {
        const k = y * 1000 + x; if (!RIVER_BUCKET.has(k)) RIVER_BUCKET.set(k, []); RIVER_BUCKET.get(k).push([ri, ay, ax, by, bx]);
      }
  }
});
function riverNear(lat, lon, maxD) {
  const k = Math.cos(lat * DEG); let best = null, bd = maxD;
  for (let y = Math.floor(lat - maxD); y <= Math.floor(lat + maxD); y++) for (let x = Math.floor(lon - maxD / k); x <= Math.floor(lon + maxD / k); x++) {
    const list = RIVER_BUCKET.get(y * 1000 + x); if (!list) continue;
    for (const [ri, ay, ax, by, bx] of list) {
      const px = lon * k, qx = ax * k, rx = bx * k, dx = rx - qx, dy = by - ay, L = dx * dx + dy * dy;
      const t = L > 0 ? clamp(((px - qx) * dx + (lat - ay) * dy) / L, 0, 1) : 0;
      const d = Math.hypot(px - (qx + t * dx), lat - (ay + t * dy));
      if (d < bd) { bd = d; best = RIVERS[ri]; }
    }
  }
  return best;
}
// 물줄기: 강을 따라 그려진 땅 면 위에 얇은 물 띠를 깔아요(바다·호수 위는 건너뛰어요)
(function () {
  const pos = [];
  const d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), side = new THREE.Vector3(), v = new THREE.Vector3();
  const edge = (lat, lon, s, w, out) => { llDir(lat, lon, d); out.copy(d).addScaledVector(side, s * w * DEG).normalize(); const la = dirLat(out), lo = dirLon(out); return out.multiplyScalar(R + meshH(la, lo) + 0.05); };
  for (const rv of RIVERS) {
    const w = rv.r === 1 ? 0.055 : 0.038;   // 반폭(°): 보이도록 실제보다 넓게
    for (const ln of rv.l) {
      const pts = [];
      for (let i = 0; i < ln.length - 1; i++) {
        const [ay, ax] = ln[i], [by, bx] = ln[i + 1], n = Math.max(1, Math.ceil(Math.hypot(by - ay, (bx - ax) * Math.cos(ay * DEG)) / 0.04));
        for (let j = 0; j < n; j++) pts.push([ay + ((by - ay) * j) / n, ax + ((bx - ax) * j) / n]);
      }
      pts.push(ln[ln.length - 1]);
      let prev = null;
      for (let i = 0; i < pts.length; i++) {
        const [la, lo] = pts[i];
        if (meshH(la, lo) < 0.03) { prev = null; continue; }
        llDir(...pts[Math.max(0, i - 1)], a); llDir(...pts[Math.min(pts.length - 1, i + 1)], b); llDir(la, lo, d);
        side.crossVectors(d, b.sub(a)); if (side.lengthSq() < 1e-14) continue; side.normalize();
        const L = edge(la, lo, -1, w, new THREE.Vector3()), Rr = edge(la, lo, 1, w, new THREE.Vector3());
        if (prev) for (const p of [prev[0], L, prev[1], prev[1], L, Rr]) pos.push(p.x, p.y, p.z);
        prev = [L, Rr];
      }
    }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: '#4ea3e4', roughness: 0.35, metalness: 0.05, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; scene.add(m);
})();
const terrain = new THREE.Mesh(terrainGeo, new THREE.MeshStandardMaterial({ map: canvasTex(landCv), roughness: 0.95, metalness: 0 }));
addTiles(terrainGeo, TER_NLON, TER_NLAT, terrain.material);
// 계절에 따라 땅 색이 바뀌어요: 겨울 눈, 건기의 마른 풀, 가을 단풍, 잎 진 겨울 숲
terrain.material.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, seaU, detU, { uTime: waterU });
  sh.vertexShader = 'varying vec3 vWp; varying float vUp;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position; vUp = dot(normalize(objectNormal), normalize(position));');
  sh.fragmentShader = SEA_GLSL + '\n' + 'uniform float uTime; varying float vUp;' + DET_GLSL + '\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec2 ll = vec2(vMapUv.y * 180. - 90., vMapUv.x * 360. - 180.);
    vec4 st = seaState(ll);
    vec3 col = diffuseColor.rgb;
    float lum = dot(col, vec3(.2126, .7152, .0722));
    float veg = smoothstep(-.01, .04, col.g - max(col.r, col.b) * .92);          // 풀·숲이 있는 곳
    float keep = (col.r > col.g * 1.05 && lum < .06) ? 1. : 0.;                    // 국경선은 그대로 보여요
    float al = abs(ll.x);
    keep = max(keep, step(abs(al - 66.56), .32) + step(abs(al - 23.44), .32) + step(al, .32)); // 회귀선·극권·적도 점선도 그대로
    keep = min(keep, 1.);
    col = mix(col, vec3(.13, .30, .05) * (.8 + .6 * lum), seaWet(ll) * .45 * (1. - st.x)); // 우기: 푸른 들판
    col = mix(col, vec3(.56, .42, .19) * (.85 + .3 * lum), st.y * veg * .75);      // 건기: 누렇게 마른 풀
    col = mix(col, vec3(.62, .22, .035), st.z * veg * .7);                         // 가을 단풍
    col = mix(col, vec3(.30, .24, .13), st.w * veg * .45 * (1. - st.x));           // 잎 진 겨울 숲
    float sn = st.x * (.82 + .18 * seaNoise(ll * 3.));
    col = mix(col, vec3(.88, .92, .97), smoothstep(.15, .6, sn) * .95);            // 눈
      float h = length(vWp) - 200., snowK = smoothstep(.15, .6, sn) * .95;
      if (col.b > col.g * .95 && col.b > col.r * 1.6 && snowK < .1) col = mix(col, vec3(.21, .30, .07), smoothstep(.04, .14, h));   // 바다 색이 번진 해안 언덕은 풀빛으로
      vec4 d1 = detail(vWp, .22), d2 = detail(vWp, .047);
      float hot = smoothstep(.0, .25, col.r - col.b) * (1. - veg) * (1. - snowK);       // 모래·마른 땅
      col *= 1. + (d1.r - .5) * .75 * veg * (1. - snowK) + (d1.g - .5) * .18 * hot * smoothstep(.28, .42, lum) + (d2.b - .5) * .34 * (1. - snowK * .8);
      // 가파른 비탈은 흙과 바위 층이 드러나요. 바탕색을 섞어 그 지역의 땅 빛깔은 남겨요
      float cliff = smoothstep(.86, .62, vUp + (d1.b - .5) * .12) * (1. - snowK * .6);
      float band = smoothstep(-.7, .7, sin(h * 9. + d2.b * 12. + d1.b * 3.));
      col = mix(col, mix(vec3(.36, .235, .135), vec3(.45, .31, .19), band) * (.55 + .9 * smoothstep(.0, .45, lum)) + col * .25, cliff * .7);
      // 물가: 젖은 모래와 하얀 물거품
      float wl = waveH(vWp, uTime), e = h - wl, slope = length(vec2(dFdx(h), dFdy(h))) / max(1e-5, length(fwidth(vWp)) * .8);
      col = mix(col, vec3(.72, .56, .33), (1. - smoothstep(.05, .17, h + (d1.b - .5) * .08)) * (1. - snowK) * .7);
      col = mix(col, vec3(.93, .98, 1.), (1. - smoothstep(.09, .15, abs(e - .02 + (d1.b - .5) * .05) / max(slope, .06))) * smoothstep(.02, .1, slope));
    diffuseColor.rgb = mix(col, diffuseColor.rgb, keep);
  }`);
};
// 따로 만든 섬·화산 면도 둘레 땅처럼 매끈하게: 같은 자리에 모인 삼각형들의 방향을 평균 내요
function smoothNormals(geo) {
  const p = geo.attributes.position, sum = new Map(), keys = [], n = new Float32Array(p.count * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) keys.push(`${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`);
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c);
    for (let k = i; k < i + 3; k++) { const s = sum.get(keys[k]); if (s) s.add(b); else sum.set(keys[k], b.clone()); }
  }
  for (let i = 0; i < p.count; i++) a.copy(sum.get(keys[i])).normalize().toArray(n, i * 3);
  geo.setAttribute('normal', new THREE.BufferAttribute(n, 3)); return geo;
}
// ---------------------------------------------------------------- 화산 모형
// 산비탈·분화구를 하나의 면으로 그리고, 용암은 그 면 위에 셰이더로 칠해서 비탈과 고랑을 따라 흐르게 해요(띠를 덧붙이면 떠 보여요)
const lavaU = { uLt: { value: 0 } };
const VOLC_GLSL = `
uniform float uLt;
float vNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1., 0.), vec2(127.1, 311.7)), dot(i + vec2(0., 1.), vec2(127.1, 311.7)), dot(i + vec2(1., 1.), vec2(127.1, 311.7)))) * 43758.5453);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
// 온도 0~1 → 검붉은색 · 주황 · 노랑
vec3 lavaHot(float h){ return mix(mix(vec3(.30, .012, .0), vec3(1., .13, .008), smoothstep(.0, .5, h)), vec3(1., .55, .09), smoothstep(.5, 1., h)); }
// s: 흐름 방향 거리, q: 가운데 0 ~ 가장자리 1, cool: 0(분화구) ~ 1(끝). 식은 껍질 조각이 떠서 함께 흘러내려요
vec3 lavaFlow(float s, float q, float cool){
  float slow = s * 5. - uLt * .42 * (1. - .35 * q * q);
  float n = vNoise(vec2(q * 2.2 + 7., slow)) * .62 + vNoise(vec2(q * 5. + 3., slow * 2.3)) * .38;
  float crust = smoothstep(.5, .72, n + cool * .3 + q * q * .24 - .1);
  float heat = 1. - cool * .55 - q * q * .5 + (n - .5) * .5;
  return mix(lavaHot(heat), vec3(.085, .012, .006), crust * .85);
}
// 분화구 안 용암 호수: 검은 껍질이 갈라진 틈으로 붉은 용암이 비쳐요
vec3 lavaLake(vec2 p){
  vec2 w = p + .25 * vec2(vNoise(p * 1.4 + uLt * .07), vNoise(p * 1.4 + 9. - uLt * .06));
  float c = abs(vNoise(w * 1.7) - .5) * 2.; c = min(c, abs(vNoise(w * 2.3 + 20.) - .5) * 2.2);
  return mix(lavaHot(.95 - c * 1.2), vec3(.16, .02, .008), smoothstep(.1, .5, c) * .75);
}`;
// 산비탈 면: 산기슭은 둘레 땅 그림을 그대로 이어 칠하고, 위로 갈수록 화산 바위, 눈, 용암을 덧칠해요
function coneMat(c) {
  const mat = new THREE.MeshStandardMaterial({ map: terrain.material.map, roughness: 0.95, metalness: 0 });
  c.u = { uFl: { value: [0, 1, 2].map((i) => new THREE.Vector4(...(c.flows[i] || [0, -1, 0, 0]))) }, uRk1: { value: new THREE.Color(c.rock[0]) }, uRk2: { value: new THREE.Color(c.rock[1]) }, uFt: { value: new THREE.Vector2(...c.green) },
    uSn: { value: -1 }, uIce: { value: 0 }, uKind: { value: { lava: 0, fuji: 1, baekdu: 2 }[c.kind] }, uLk: { value: c.lake } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, seaU, lavaU, c.u);
    sh.vertexShader = 'attribute vec4 aV; varying vec4 vV; varying vec3 vLc;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vV = aV; vLc = vec3(aV.xy, length(position) - 200.);');
    sh.fragmentShader = SEA_GLSL + VOLC_GLSL + `
varying vec4 vV; varying vec3 vLc; uniform vec4 uFl[3]; uniform vec3 uRk1; uniform vec3 uRk2; uniform vec2 uFt; uniform float uSn; uniform float uIce; uniform float uKind; uniform float uLk;
vec3 lavaE = vec3(0.); float lakeK = 0.;
float angDiff(float a, float b){ float d = a - b; return d - floor(d / 6.2831853 + .5) * 6.2831853; }
` + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec2 p = vV.xy; float t = vV.z, f = vV.w, r = length(p), th = atan(p.y, p.x);   // t: 테두리 0 ~ 기슭 1, f: 분화구 안 0 ~ 테두리 1
    vec2 ll = vec2(vMapUv.y * 180. - 90., vMapUv.x * 360. - 180.);
    vec4 st = seaState(ll);
    float n = vNoise(p * 2.3 + 11.), n2 = vNoise(p * 6. + 5.);
    // 산기슭: 둘레 땅과 같은 색(계절도 함께)
    vec3 land = diffuseColor.rgb;
    land = mix(land, vec3(.13, .30, .05) * (.8 + .6 * dot(land, vec3(.2126, .7152, .0722))), seaWet(ll) * .45 * (1. - st.x));
    vec3 rock = mix(uRk1, uRk2, clamp(t * 1.3 + (n - .5) * .7, 0., 1.)) * (.82 + .36 * n2);
    vec3 col = mix(rock, land, smoothstep(uFt.x, uFt.y, t + (n - .5) * .28));
    vec3 e1 = dFdx(vLc), e2 = dFdy(vLc); float up = abs(normalize(cross(e1, e2)).z);
    if (uKind > 1.5) col = mix(col, uRk1 * .62, (1. - smoothstep(.42, .7, up)) * step(t, .2) * .8);   // 천지를 둘러싼 바위 벼랑
    // 눈: 겨울 들판의 눈과, 철마다 오르내리는 산꼭대기 눈(골짜기를 따라 톱니처럼 내려와요)
    vec3 snow = vec3(.88, .92, .97);
    col = mix(col, snow, smoothstep(.15, .6, st.x) * .95 * (uKind < .5 ? smoothstep(.45, .8, t) : uKind > 1.5 ? max(smoothstep(.1, .3, t), smoothstep(.46, .62, up)) : 1.));
    float edge = uSn + (vNoise(vec2(th * 5.5 + 40., t * 1.5)) - .5) * .3 * smoothstep(0., .25, uSn) + (n2 - .5) * .05;
    float sk = 1. - smoothstep(edge - .012, edge + .012, t);
    if (uKind > 1.5) sk *= smoothstep(.46, .62, up);
    col = mix(col, snow, sk);
    // 용암
    if (uKind < .5) {
      col = mix(col, vec3(.028, .024, .024), (1. - smoothstep(uLk, 1.06, f)) * .7);
      if (f < 1. ) {
        float lk = 1. - smoothstep(uLk - .01, uLk + .03, f);
        lavaE = lavaLake(p * 7.) * lk; col *= 1. - lk;
      }
      for (int i = 0; i < 3; i++) {
        vec4 F = uFl[i]; if (F.y < 0.) continue;
        float mid = F.x + .3 * sin(t * 5. + F.z) * t + .13 * sin(t * 13. + F.z * 2.3) * t;
        float d = abs(angDiff(th, mid)) * r + (vNoise(vec2(t * 16., F.z * 3. + sign(angDiff(th, mid)) * 4.)) - .5) * .05;
        float w = F.w * (.75 + .75 * t) * (.75 + .5 * vNoise(vec2(t * 7. + F.z, 2.))) * sqrt(clamp((F.y - t) / .1, 0., 1.));
        float w2 = F.w * (.75 + .75 * t) * 1.75 * sqrt(clamp((F.y + .09 - t) / .1, 0., 1.));   // 둘레에 굳은 검은 용암
        float inC = step(f, 1.) * step(uLk, f);   // 분화구 테두리의 파인 곳을 넘쳐 나와요
        if (f < uLk) continue;
        float m2 = 1. - smoothstep(w2 * .8, w2 + .012, d), m = 1. - smoothstep(w - .02, w + .004, d);
        col = mix(col, vec3(.022, .018, .019) * (.7 + .8 * n2), m2 * (1. - inC));
        col += vec3(.5, .06, .0) * exp(-max(0., d - w) * 14.) * (1. - t / F.y) * .22 * step(t, F.y);
        vec3 lv = lavaFlow((r - inC * .0) + F.z * 3., clamp(d / max(w, .01), 0., 1.), t / F.y);
        lavaE = mix(lavaE, lv, m); col *= 1. - m;
      }
    }
    // 천지: 짙푸른 칼데라호. 겨울에는 얼어붙어요
    if (uKind > 1.5 && f < uLk + .02) {
      float dp = f / uLk; vec3 wt = mix(vec3(.012, .085, .27), vec3(.05, .26, .46), smoothstep(.45, 1., dp + (n - .5) * .2));
      col = mix(wt, vec3(.70, .82, .90) * (.93 + .1 * n), uIce * (.86 + .14 * step(.5, n2))); lakeK = 1. - uIce;
    }
    diffuseColor.rgb = col;
  }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .28, lakeK);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += lavaE;');
  };
  return mat;
}
// 땅 면에 얹는 용암(하와이): aQ = (흐름 거리, 가로 -1~1, 0) 또는 (x, z, 1 = 용암 호수)
const lavaFlatMat = new THREE.MeshStandardMaterial({ color: '#000000', roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
lavaFlatMat.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, lavaU);
  sh.vertexShader = 'attribute vec3 aQ; varying vec3 vQ;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vQ = aQ;');
  sh.fragmentShader = VOLC_GLSL + '\nvarying vec3 vQ;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (vQ.z > .5) totalEmissiveRadiance += lavaLake(vQ.xy * 12.);
  else { float q = abs(vQ.y) + (vNoise(vec2(vQ.x * 9., sign(vQ.y) * 3.)) - .5) * .3; if (q > .95) discard; diffuseColor.rgb = vec3(.03, .026, .026); totalEmissiveRadiance += lavaFlow(vQ.x, min(1., q / .6), min(1., vQ.x * .2)) * (1. - smoothstep(.52, .62, q)); }`);
};
function addCone(c) {
  c.ck = Math.cos(c.lat * DEG); c.wob ??= 0.05; c.peaks ??= []; c.flows ??= []; c.pk ??= 0.2; c.wall ??= 0.8;
  const NR = LOW ? 20 : 26, NC = 8, NS = LOW ? 56 : 80, v = new THREE.Vector3(), rows = [];
  for (let k = 0; k <= NC + NR; k++) {
    const row = [];
    for (let i = 0; i < NS; i++) {
      const th = (i / NS) * Math.PI * 2, rim = coneRim(c, th);
      // 분화구 안: 바닥(호수) 둘레와 테두리에 딱 맞는 고리, 바깥: 위쪽을 촘촘하게
      const f = k <= NC ? (k < 3 ? (k / 3) * c.lake : c.lake + ((k - 3) / (NC - 3)) * (1 - c.lake)) : 1, t = k <= NC ? 0 : Math.pow((k - NC) / NR, 1.25) * 0.999;
      const r = k <= NC ? rim * f * 0.9999 : rim + (c.rB - rim) * t, x = Math.cos(th) * r, z = Math.sin(th) * r, h = coneLocalH(c, x, z), la = c.lat + z / JU, lo = c.lon + x / (c.ck * JU);
      // 산기슭이 바다 칸에 걸치면 산 쪽 가까운 땅의 색을 가져와요
      let q = 1; const land = () => { sampleLE(c.lat + (z * q) / JU, c.lon + (x * q) / (c.ck * JU), _s); return _s.land > 0.9; }; while (q > 0.1 && !land()) q -= 0.06; if (q <= 0.1) q = 1;
      llDir(la, lo, v).multiplyScalar(R + h); row.push([v.x, v.y, v.z, x, z, t, f, (c.lon + (x * q) / (c.ck * JU) + 180) / 360, (c.lat + (z * q) / JU + 90) / 180]);
    }
    rows.push(row);
  }
  const pos = [], av = [], uv = [], push = (...qs) => { for (const q of qs) { pos.push(q[0], q[1], q[2]); av.push(q[3], q[4], q[5], q[6]); uv.push(q[7], q[8]); } };
  for (let k = 0; k < rows.length - 1; k++) for (let i = 0; i < NS; i++) {
    const i2 = (i + 1) % NS, a = rows[k][i], b = rows[k][i2], d = rows[k + 1][i], e = rows[k + 1][i2];
    if (k) push(a, d, b, b, d, e); else push(a, d, e);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aV', new THREE.Float32BufferAttribute(av, 4)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); smoothNormals(geo);
  const m = new THREE.Mesh(geo, coneMat(c)); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  CONES.push(c);
}
// 활화산
for (const v of GEO_VOLCANOES) {
  if (v.hw) continue;   // 하와이의 순상 화산은 섬 모형이 그려요
  const rT = 0.42, rB = 2.25, ck = Math.cos(v.lat * DEG), hc = meshH(v.lat, v.lon); let hmin = hc;
  // 둘레 땅에서 가장 낮은 곳에 기슭을 묻고, 가운데 땅보다 충분히 높게 솟게 해요
  for (const rr of [0.7, 1.4, 2.2]) for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; hmin = Math.min(hmin, meshH(v.lat + (Math.sin(a) * rr) / JU, v.lon + (Math.cos(a) * rr) / (JU * ck))); }
  const foot = Math.max(-0.8, hmin - 0.15), top = foot + Math.max(2.4, hc - foot + 1.6), seed = hash(v.lat * 10, v.lon * 10) * 6.28;
  // 용암 줄기: [처음 각도, 길이(t), 굽이 모양, 반폭]
  const flows = [[0, 0.86], [2.2, 0.56], [4.1, 0.72]].map(([a, L], k) => [seed + a + (hash(v.lat * 10, k) - 0.5) * 0.8, L + (hash(k, v.lon * 10) - 0.5) * 0.12, seed + k * 2.1, 0.105 - 0.015 * k]);
  // 푸른 나라의 화산은 기슭까지 풀이 덮이고, 건조하거나 추운 곳은 바위가 드러나요
  const lush = /^[AC]|^D/.test(climateAt(v.lat, v.lon) || 'C');
  v.top = top;
  addCone({ kind: 'lava', lat: v.lat, lon: v.lon, rT, rB, top, foot, floor: top - 0.24, lake: LAVA_LAKE, k: 0.9, seed, wob: 0.05, gully: 0.1, nG: 11, flows, pk: 0.1, bare: 0.8,
    peaks: flows.map((f) => [f[0], 0.24, -0.2]), rock: ['#5a453e', '#7d6a5c'], green: lush ? [0.5, 0.85] : [0.75, 1.0] });
}
// 후지산: 좌우가 고른 원뿔 모양의 성층 화산. 정상 분화구, 여름엔 붉은 갈색 비탈, 가을부터 초여름까지 눈 덮인 꼭대기
// 높이는 실제 순서(후지산 3,776m > 백두산 2,744m > 한라산 1,950m)를 지켜요
addCone({ kind: 'fuji', lat: 35.361, lon: 138.727, rT: 0.3, rB: 2.55, top: 3.35, foot: -0.15, floor: 3.13, lake: 0.45, k: 1.0, seed: 1.3, wob: 0.03, gully: 0.05, nG: 17, bare: 0.52,
  peaks: [[-2.4, 0.5, 0.07]], rock: ['#6b4438', '#7d5a48'], green: [0.42, 0.56] });
// 백두산: 넓고 완만한 기슭 위에 높은 봉우리들이 천지(칼데라호)를 둘러싸고, 북쪽 달문으로 물이 빠져나가요. 가장 높은 장군봉은 남동쪽
addCone({ kind: 'baekdu', lat: 41.993, lon: 128.078, rT: 0.92, rB: 3.7, top: 2.55, foot: 0.7, floor: 2.18, lake: 0.72, k: 1.7, seed: 0.7, wob: 0.035, gully: 0.09, nG: 13, pk: 0.13, wall: 0.7, bare: 0.5,
  peaks: [[-0.75, 0.2, 0.38], [-0.15, 0.15, 0.2], [0.45, 0.17, 0.27], [1.05, 0.15, 0.22], [1.57, 0.14, -0.3], [2.15, 0.17, 0.26], [2.75, 0.14, 0.17], [3.35, 0.18, 0.28], [4.0, 0.16, 0.2], [4.65, 0.16, 0.25]],
  rock: ['#b5aea3', '#948a79'], green: [0.26, 0.46] });
// 달마다(1월~12월 가운데) 눈이 내려오는 아래쪽 경계(t)와 천지의 얼음
const SNOW_T = { fuji: [0.36, 0.4, 0.42, 0.36, 0.24, 0.08, -0.2, -0.2, -0.1, 0.08, 0.2, 0.3], baekdu: [0.55, 0.55, 0.5, 0.38, 0.2, 0.0, -0.2, -0.2, -0.05, 0.16, 0.38, 0.5] };
const LAKE_ICE = [1, 1, 1, 1, 0.6, 0, 0, 0, 0, 0, 0.35, 1];
const byMonth = (a) => { const m = (SEA.m + 11.5) % 12, i = Math.floor(m), f = m - i; return a[i] * (1 - f) + a[(i + 1) % 12] * f; };
const snowCones = CONES.filter((c) => SNOW_T[c.kind]);
function updateCones(t) {
  lavaU.uLt.value = t % 3600;
  for (const c of snowCones) { c.u.uSn.value = byMonth(SNOW_T[c.kind]); c.u.uIce.value = byMonth(LAKE_ICE); }
}
// 물: 반투명한 각진 물결이 천천히 출렁여요
// 작은 섬 모형: 같은 높이 함수로 촘촘한 원판을 만들어 그려요(모래빛 사막 섬)
for (const q of SMALL_ISLES) {
  const NR = 10, NS = 28, pos = [], col = [], c1 = new THREE.Color(q.c ? q.c[0] : '#e6c992'), c2 = new THREE.Color(q.c ? q.c[1] : '#d9b57a'), v = new THREE.Vector3();
  const pt = (rr, an) => { const la = q.lat + Math.sin(an) * rr * q.rlat * 1.12, lo = q.lon + Math.cos(an) * rr * q.rlon * 1.12; llDir(la, lo, v); return v.clone().multiplyScalar(R + isleH(la, lo)); };
  for (let i = 0; i < NR; i++) for (let k = 0; k < NS; k++) {
    const r0 = i / NR, r1 = (i + 1) / NR, a0 = (k / NS) * Math.PI * 2, a1 = ((k + 1) / NS) * Math.PI * 2;
    const A = pt(r0, a0), B = pt(r1, a0), C = pt(r1, a1), D = pt(r0, a1), cc = i < NR - 2 ? c1 : c2;
    for (const p of (i === 0 ? [A, B, C] : [A, B, C, A, C, D])) { pos.push(p.x, p.y, p.z); col.push(cc.r, cc.g, cc.b); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); smoothNormals(geo);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide })); m.receiveShadow = true; scene.add(m);
}
// 제주도 모형: 한라산 정상을 가운데 둔 고리 모양 면(정상 근처는 촘촘하게)으로 섬 전체를 그려요
(function () {
  const NR = 30, NS = 132, v = new THREE.Vector3();
  const W = (x, z, h) => { const [la, lo] = jLatLon(x, z); llDir(la, lo, v); return v.clone().multiplyScalar(R + h); };
  const C = (h) => new THREE.Color(h);
  const FIELD = [C('#a9c867'), C('#a2c461'), C('#b0cb6b'), C('#9bbf5c'), C('#a6c665'), C('#9fc15f'), C('#acc968')], CANOLA = C('#dccc5c');  // 밭(노란 유채밭 조금)
  const MEADOW = [C('#9cc463'), C('#a5c96a')], FOREST = [C('#5d9a47'), C('#66a14c'), C('#57933f')], ALPINE = [C('#a7a65e'), C('#b3ad68')];
  const ROCK = C('#857565'), ROCK2 = C('#6f645a'), BASALT = C('#3f3c3a'), BASALT2 = C('#4c4845'), SAND = C('#f1e6c6'), OREUM = [C('#b2cf6e'), C('#a8c866')], TUFF = C('#a88e68');
  const BEACH = [[0.95, 1.14], [-0.55, -1.15], [-1.65, 0.62]];   // 함덕·중문·협재 쪽 흰 모래 해변(방향만 비슷하게)
  const onBeach = (x, z) => BEACH.some(([bx, bz]) => Math.hypot(x - bx, z - bz) < 0.32);
  const rows = [];
  for (let k = 0; k <= NR; k++) {
    const t = Math.pow(k / NR, 1.35), row = [];
    for (let i = 0; i < NS; i++) {
      const th = (i / NS) * Math.PI * 2, rc = jCoast(th), x = J_TOP[0] + Math.cos(th) * rc * t, z = J_TOP[1] + Math.sin(th) * rc * t, h = jejuLocalH(x, z);
      row.push({ x, z, h, t, p: W(x, z, h) });
    }
    rows.push(row);
  }
  const pos = [], col = [], na = new THREE.Vector3(), nb = new THREE.Vector3(), cen = new THREE.Vector3();
  const faceCol = (x, z, h, t, ny) => {
    const ds = Math.hypot(x - J_TOP[0], z - J_TOP[1]);
    if (ds < J_CR + 0.09) return ds < J_CR * 0.7 ? ALPINE[0] : (ny < 0.8 ? ROCK2 : ROCK);   // 백록담 둘레 바위 벽
    if (ds < 0.45) return ALPINE[hash(Math.round(x * 12), Math.round(z * 12)) < 0.5 ? 0 : 1];   // 정상 둘레: 구상나무·조릿대가 덮인 누런 초원
    if (Math.hypot(x - J_SANBANG[0], z - J_SANBANG[1]) < 0.24) return ny < 0.78 ? ROCK2 : ROCK;
    if (t > 0.93) return onBeach(x, z) ? SAND : (hash(Math.round(x * 9), Math.round(z * 9)) < 0.5 ? BASALT : BASALT2);   // 검은 현무암 바닷가
    for (const [ox, oz, r] of J_OREUM) if (Math.hypot(x - ox, z - oz) < r * 0.95) return OREUM[(hash(Math.round(ox * 10), Math.round(oz * 10)) * 2) | 0];
    const n = hash(Math.floor(x * 5.5 + 50), Math.floor(z * 5.5 + 50));
    if (h > 0.8) return FOREST[(n * 3) | 0];                     // 숲
    if (h > 0.4) return MEADOW[n < 0.5 ? 0 : 1];                  // 중산간 목장
    return n < 0.07 ? CANOLA : FIELD[(n * FIELD.length) | 0];     // 해안 평지 밭
  };
  // 색은 네모 칸(삼각형 두 개)마다 하나씩 칠해서 경계가 톱니처럼 들쭉날쭉하지 않게 해요
  const quadCol = (qs) => {
    const [A, B, Cc] = [qs[0], qs[1], qs[qs.length - 1]];
    na.subVectors(B.p, A.p); nb.subVectors(Cc.p, A.p); na.cross(nb).normalize();
    cen.set(0, 0, 0); for (const q of qs) cen.add(q.p); cen.normalize();
    const m = (f) => qs.reduce((acc, q) => acc + q[f], 0) / qs.length;
    return faceCol(m('x'), m('z'), m('h'), m('t'), Math.abs(na.dot(cen)));
  };
  const push = (c, ...qs) => { for (const q of qs) { pos.push(q.p.x, q.p.y, q.p.z); col.push(c.r, c.g, c.b); } };
  for (let k = 0; k < NR; k++) for (let i = 0; i < NS; i++) {
    const i2 = (i + 1) % NS, a = rows[k][i], b = rows[k][i2], c = rows[k + 1][i], d = rows[k + 1][i2];
    if (k === 0) push(quadCol([a, c, d]), a, c, d); else { const cc = quadCol([a, c, d, b]); push(cc, a, c, b, b, c, d); }
  }
  // 해안 절벽: 바닷물 아래까지 내려가는 검은 현무암(해변은 모래 비탈)
  for (let i = 0; i < NS; i++) {
    const i2 = (i + 1) % NS, a = rows[NR][i], b = rows[NR][i2];
    const out = (q) => { const x = J_TOP[0] + (q.x - J_TOP[0]) * 1.07, z = J_TOP[1] + (q.z - J_TOP[1]) * 1.07; return { x, z, h: -0.9, t: 1.07, p: W(x, z, -0.9) }; };
    const a2 = out(a), b2 = out(b), c = onBeach((a.x + b.x) / 2, (a.z + b.z) / 2) ? SAND : (i % 3 ? BASALT : BASALT2);
    for (const q of [a, a2, b, b, a2, b2]) { pos.push(q.p.x, q.p.y, q.p.z); col.push(c.r, c.g, c.b); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); smoothNormals(geo);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide }));
  m.castShadow = true; m.receiveShadow = true; scene.add(m);
  // 성산 일출봉 모형(테두리는 왕관처럼 들쭉날쭉)
  {
    const SN = 36, SR = 16, sp = [], sc = [], ring = [];
    for (let k = 0; k <= SR; k++) { const q = (k / SR) * 0.999, row = []; for (let i = 0; i < SN; i++) { const a = (i / SN) * Math.PI * 2, x = J_SEONG[0] + Math.cos(a) * q * J_SEONG_R, z = J_SEONG[1] + Math.sin(a) * q * J_SEONG_R; let h = seongH(x, z); if (q > 0.4 && q < 0.6) h += (hash(i, 7) - 0.5) * 0.1; row.push({ x, z, h, q, p: W(x, z, h) }); } ring.push(row); }
    for (let k = 0; k < SR; k++) for (let i = 0; i < SN; i++) {
      const i2 = (i + 1) % SN, a = ring[k][i], b = ring[k][i2], c = ring[k + 1][i], d = ring[k + 1][i2], qm = (a.q + c.q) / 2;
      const cc = qm < 0.38 ? OREUM[(i + k) % 2] : qm < 0.56 ? (i % 2 ? ROCK : TUFF) : (i % 3 ? TUFF : ROCK2);
      for (const v2 of (k === 0 ? [a, c, d] : [a, c, b, b, c, d])) { sp.push(v2.p.x, v2.p.y, v2.p.z); sc.push(cc.r, cc.g, cc.b); }
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3)); sg.computeVertexNormals();
    const sm = new THREE.Mesh(sg, m.material); sm.castShadow = true; sm.receiveShadow = true; scene.add(sm);
  }
  // 섬을 둘러싼 흰 파도 거품
  const fp = [];
  for (let i = 0; i < NS; i++) {
    const th0 = (i / NS) * Math.PI * 2, th1 = ((i + 1) / NS) * Math.PI * 2, r0 = jCoast(th0), r1 = jCoast(th1);
    const P = (th, r, f) => W(J_TOP[0] + Math.cos(th) * r * f, J_TOP[1] + Math.sin(th) * r * f, 0.06);
    const A = P(th0, r0, 1.06), B = P(th1, r1, 1.06), Cc = P(th0, r0, 1.13), D = P(th1, r1, 1.13);
    for (const q of [A, Cc, B, B, Cc, D]) fp.push(q.x, q.y, q.z);
  }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.computeVertexNormals();
  scene.add(new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color: '#f4fbff', transparent: true, opacity: 0.55, roughness: 0.6, depthWrite: false, side: THREE.DoubleSide })));
  // 백록담 물(분화구 바닥에 고인 작은 호수)
  const lake = [], lh = jejuLocalH(J_TOP[0], J_TOP[1]) + 0.025, L = 16, lr = 0.1, c0 = W(J_TOP[0], J_TOP[1], lh);
  for (let i = 0; i < L; i++) {
    const a0 = (i / L) * Math.PI * 2, a1 = ((i + 1) / L) * Math.PI * 2;
    const A = W(J_TOP[0] + Math.cos(a0) * lr, J_TOP[1] + Math.sin(a0) * lr, lh), B = W(J_TOP[0] + Math.cos(a1) * lr, J_TOP[1] + Math.sin(a1) * lr, lh);
    lake.push(c0.x, c0.y, c0.z, A.x, A.y, A.z, B.x, B.y, B.z);
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lake, 3)); lg.computeVertexNormals();
  scene.add(new THREE.Mesh(lg, new THREE.MeshStandardMaterial({ color: '#5f9aa0', roughness: 0.3, flatShading: true, side: THREE.DoubleSide })));
})();
// 하와이 제도 모형: 실제 고도 격자를 그대로 면으로 만들고, 강수량·고도·비탈로 색을 칠해요
// (동북쪽 바람받이는 짙은 숲, 남서쪽 바람그늘은 누런 풀밭, 젊은 화산은 검은 용암 들판)
const hwPoint = (i, j, h, out = new THREE.Vector3()) => { llDir(...hwMove(HW.lat1 - i * HW.dlat, HW.lon0 + j * HW.dlon), out); return out.multiplyScalar(R + h); };
// 용암이 흘러 굳은 검은 길: [반폭(km), [위도, 경도]…]
const HW_LAVA = [[3.6, [19.47, -155.6], [19.25, -155.68], [18.95, -155.69]], [3.2, [19.47, -155.6], [19.6, -155.4], [19.66, -155.24]], [3.6, [19.4, -155.28], [19.33, -155.2], [19.31, -155.07]]];
function hwLava(i, j) {
  for (const [w, ...p] of HW_LAVA) for (let q = 0; q < p.length - 1; q++) {
    const ay = hwRow(p[q][0]), ax = hwCol(p[q][1]), dy = hwRow(p[q + 1][0]) - ay, dx = hwCol(p[q + 1][1]) - ax, t = clamp(((i - ay) * dy + (j - ax) * dx) / (dx * dx + dy * dy), 0, 1);
    if (Math.hypot(i - ay - t * dy, j - ax - t * dx) * HW_KM < w) return true;
  }
  return false;
}
let hwSnow = null;
(function () {
  const { n, m } = HW, C = (...a) => a.map((h) => new THREE.Color(h));
  const RAIN = C('#37853f', '#328040'), GREEN = C('#6fab4c', '#74b04f'), DRY = C('#cdb56a', '#d0b96e'), LAVA = C('#45413f', '#403c3a'), CINDER = C('#7f5d4c', '#7a594a'), SAND = C('#f0e4bf');
  const big = (i, j) => i > hwRow(20.35) && j > hwCol(-156.12);                 // 하와이섬(가장 젊은 섬)
  // 색은 여섯 가지만: 검은 용암, 갈색 화산 꼭대기, 모래 해변, 비의 양에 따라 짙은 숲·풀밭·마른 풀
  const colorAt = (i, j, k) => {
    const mm = HW_M[k], r = HW_R[k], nz = hash(i * 3 + 1, j * 5 + 2), pick = (a) => a[(nz * a.length) | 0];
    if (hwDist(i, j, 19.406, -155.283) < 5 || hwLava(i, j)) return pick(LAVA);
    if (mm > 2500) return pick(big(i, j) && i > hwRow(19.65) ? LAVA : CINDER);
    if (HW_F[k] < 0.9) return pick(big(i, j) ? LAVA : SAND);
    return pick(r < 750 ? DRY : r < 1900 ? GREEN : RAIN);
  };
  const pos = [], col = [], sp = [], V = [];
  const at = (i, j) => (V[i * n + j] ||= hwPoint(i, j, HW_H[i * n + j]));
  for (let i = 0; i < m - 1; i++) for (let j = 0; j < n - 1; j++) {
    const k = i * n + j;
    if (Math.max(HW_F[k], HW_F[k + 1], HW_F[k + n], HW_F[k + n + 1]) < 0.03) continue;
    const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j), d = at(i + 1, j + 1);
    const cc = colorAt(i, j, k);
    for (const q of [a, c, b, b, c, d]) { pos.push(q.x, q.y, q.z); col.push(cc.r, cc.g, cc.b); }
    if (hwDist(i, j, 19.8207, -155.4681) < 8) for (const q of [a, c, b, b, c, d]) { const l = q.length(); sp.push(q.x * (1 + 0.012 / l), q.y * (1 + 0.012 / l), q.z * (1 + 0.012 / l)); }
  }
  const mk = (p, mat) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return new THREE.Mesh(smoothNormals(g), mat); };
  const land = mk(pos, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 }));
  land.geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); land.castShadow = true; land.receiveShadow = true; scene.add(land);
  // 마우나케아(흰 산) 정상의 눈: 겨울(12~2월)에만 쌓여요
  hwSnow = mk(sp, new THREE.MeshStandardMaterial({ color: '#f5f9fd', roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  hwSnow.receiveShadow = true; scene.add(hwSnow);
  // 섬을 둘러싼 흰 파도 거품: 땅 비율을 번지게 한 값이 일정한 띠(등치선 사이)만 잘라 그려요
  let F = HW_F;
  for (let pass = 0; pass < 1; pass++) { const G2 = new Float32Array(n * m); for (let i = 1; i < m - 1; i++) for (let j = 1; j < n - 1; j++) { let s = 0; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) s += F[(i + y) * n + j + x]; G2[i * n + j] = s / 9; } F = G2; }
  const fp = [], clip = (poly, lv, sg) => {
    const o = [];
    poly.forEach((a, q) => { const b = poly[(q + 1) % poly.length], da = (a[2] - lv) * sg, db = (b[2] - lv) * sg; if (da >= 0) o.push(a); if (da * db < 0) { const t = da / (da - db); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, lv]); } });
    return o;
  };
  for (let i = 0; i < m - 1; i++) for (let j = 0; j < n - 1; j++) {
    const v = (y, x) => [y, x, F[y * n + x]], a = v(i, j), b = v(i, j + 1), c = v(i + 1, j), d = v(i + 1, j + 1);
    for (const tri of [[a, c, b], [b, c, d]]) {
      const lo = Math.min(tri[0][2], tri[1][2], tri[2][2]), hi = Math.max(tri[0][2], tri[1][2], tri[2][2]); if (hi < 0.14 || lo > 0.36) continue;
      const p = clip(clip(tri, 0.14, 1), 0.36, -1);
      for (let q = 1; q < p.length - 1; q++) for (const w of [p[0], p[q], p[q + 1]]) { const t = hwPoint(w[0], w[1], 0.07); fp.push(t.x, t.y, t.z); }
    }
  }
  const foam = mk(fp, new THREE.MeshStandardMaterial({ color: '#f4fbff', transparent: true, opacity: 0.5, roughness: 0.6, depthWrite: false, side: THREE.DoubleSide }));
  scene.add(foam);
})();
// 섬 크기에 맞춘 작은 나무: 바람받이는 우림, 바닷가는 야자수, 바람그늘은 듬성듬성
function hawaiiTrees() {
  const out = [], { n, m } = HW;
  for (let i = 1; i < m - 1; i++) for (let j = 1; j < n - 1; j++) {
    const k = i * n + j; if (HW_F[k] < 0.8 || HW_M[k] > 2300) continue;
    if (hwDist(i, j, 19.406, -155.283) < 7 || hwLava(i, j)) continue;
    const r = HW_R[k], z = hash(i * 7 + 3, j * 11 + 5), coast = HW_F[k] < 0.995, z2 = hash(i + 900, j + 77);
    const dens = coast ? 0.16 : r > 1900 ? 0.42 : r > 750 ? 0.08 : 0.04;
    if (z > dens) continue;
    const type = coast ? 'palm' : r > 750 ? 'rain' : 'acacia';
    out.push([type, ...hwMove(HW.lat1 - (i + z2 * 0.8 - 0.4) * HW.dlat, HW.lon0 + (j + z / dens * 0.8 - 0.4) * HW.dlon), 0.17 + z2 * 0.07]);
  }
  return out;
}
// 그려진 땅 면의 높이(-1~1)를 담은 그림. 바다가 물가까지의 깊이를 알 수 있어요
const shoreU = { tShore: { value: null } };
function makeShoreTex() {
  const W = TER_NLON, H = TER_NLAT + 1, d = new Uint8Array(W * H), pa = terrainGeo.attributes.position;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = (H - 1 - j) * (W + 1) + i; d[j * W + i] = clamp((Math.hypot(pa.getX(k), pa.getY(k), pa.getZ(k)) - R) * 0.5 + 0.5, 0, 1) * 255; }
  const t = new THREE.DataTexture(d, W, H, THREE.RedFormat); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; shoreU.tShore.value = t;
}
const waterMat = new THREE.MeshStandardMaterial({ map: canvasTex(oceanCv), roughness: 0.4, metalness: 0.05, transparent: true, opacity: 0.86 });
waterMat.onBeforeCompile = (sh) => {
  sh.uniforms.uTime = waterU; Object.assign(sh.uniforms, seaU, detU, shoreU);
  // 계절에 따라 넓어졌다 좁아지는 바다 얼음(seaIceEdge와 같은 계산)
  sh.fragmentShader = SEA_GLSL + '\n' + 'uniform float uTime; uniform sampler2D tShore;' + DET_GLSL + '\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  {
    float dep = -(texture2D(tShore, vMapUv + vec2(${(0.5 / TER_NLON).toFixed(7)}, ${(0.5 / (TER_NLAT + 1)).toFixed(7)})).r * 2. - 1.);   // 바닥까지의 깊이
    vec4 a = detail(vWp + vec3(uTime * .05), .11), b = detail(vWp - vec3(uTime * .035, 0., uTime * .05), .075), c = detail(vWp + vec3(uTime * .02), .02);
    float near = 1. - smoothstep(.1, .55, dep);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.27, .74, .78), near * .55);
    diffuseColor.rgb *= 1. + (c.b - .5) * .22;
    float ring = smoothstep(.72, .95, sin(dep * 26. + uTime * 1.1 + a.b * 5.)) * near * smoothstep(.0, .06, dep);   // 물가로 밀려오는 잔물결
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, .98, 1.), max(ring * .55, smoothstep(.35, .8, a.a * .7 + b.a * .7) * .32));
  }
  {
    float la = vMapUv.y * 180. - 90., lo = vMapUv.x * 360. - 180.;
    float n = (seaNoise(vec2((lo + 180.) * .12, la * .25)) - .5) * 4.;
    float ice;
    if (la >= 0.) {
      float e = 71.5 + 8.5 * cos(6.2831853 * (uMon - 8.5) / 12.);
      e += 7. * smoothstep(-30., -15., lo) * (1. - smoothstep(40., 60., lo));
      e -= 9. * smoothstep(135., 142., lo) * (1. - smoothstep(155., 165., lo));
      ice = smoothstep(e + n - .3, e + n + .3, la);
    } else {
      float e = -65.5 + 5.5 * cos(6.2831853 * (uMon - 8.7) / 12.);
      ice = smoothstep(-e + n - .3, -e + n + .3, -la);
    }
    float f = .9 + .1 * seaNoise(vec2(lo, la) * 4.);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .93, .96) * f, ice);
    diffuseColor.a = mix(diffuseColor.a, 1., ice * .8);
  }`);
  sh.vertexShader = 'uniform float uTime; varying vec3 vWp;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    vWp = position;
    float wv = sin(position.x * 0.9 + uTime * 1.3) * 0.5 + sin(position.z * 1.1 - uTime * 1.1) * 0.5 + sin(position.y * 1.3 + uTime * 0.8) * 0.4;
    transformed += normalize(position) * wv * 0.07;`);
};
const water = new THREE.Mesh(buildSphere(540, 270, () => 0), waterMat);
addTiles(water.geometry, 540, 270, waterMat);
// 해협 물줄기: 물길을 따라 땅 위에 얇은 물 띠를 깔아요
(function () {
  const mat = new THREE.MeshStandardMaterial({ color: '#4c9fe2', flatShading: true, roughness: 0.35, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), side = new THREE.Vector3();
  for (const st of STRAITS) {
    const pts = [];
    for (let i = 0; i < st.pts.length - 1; i++) {
      const [ay, ax] = st.pts[i], [by, bx] = st.pts[i + 1], n = Math.max(2, Math.ceil(Math.hypot(by - ay, bx - ax) / 0.01));
      for (let j = 0; j < n; j++) pts.push([ay + ((by - ay) * j) / n, ax + ((bx - ax) * j) / n]);
    }
    pts.push(st.pts[st.pts.length - 1]);
    const pos = [];
    for (let i = 0; i < pts.length; i++) {
      llDir(pts[i][0], pts[i][1], d);
      llDir(...pts[Math.max(0, i - 1)], a); llDir(...pts[Math.min(pts.length - 1, i + 1)], b);
      side.crossVectors(d, b.sub(a)).normalize();
      for (const s of [-1, 1]) {
        const v = d.clone().addScaledVector(side, (s * st.w * DEG) / 2).normalize();
        pos.push(v.multiplyScalar(R + Math.max(0, hDir(v)) + 0.12));
      }
    }
    const arr = new Float32Array((pts.length - 1) * 6 * 3); let o = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pos[i * 2], p1 = pos[i * 2 + 1], p2 = pos[i * 2 + 2], p3 = pos[i * 2 + 3];
      for (const p of [p0, p2, p1, p1, p2, p3]) { arr[o++] = p.x; arr[o++] = p.y; arr[o++] = p.z; }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(arr, 3)); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.material.side = THREE.DoubleSide; scene.add(m);
  }
})();
// 지구 둘레의 옅은 하늘빛
const atmo = new THREE.Mesh(new THREE.SphereGeometry(R * 1.12, 96, 48), new THREE.ShaderMaterial({
  vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'varying vec3 vN; varying vec3 vV; void main(){ float f = abs(dot(vN, vV)); float a = pow(f, 2.5); gl_FragColor = vec4(0.94, 0.98, 1.0, a * 0.75); }',
  side: THREE.BackSide, transparent: true, depthWrite: false, fog: false
}));
scene.add(atmo);
// 지구본 보기의 낮과 밤: 햇빛을 받지 못하는 쪽을 어둡게 덮고, 태양이 머리 위에 오는 위도(태양 적위)에 노란 선을 그어요
const nightU = { uSun: { value: new THREE.Vector3(1, 0, 0) }, uDec: seaU.uDec };
const nightMesh = new THREE.Mesh(new THREE.SphereGeometry(R + 2, 128, 64), new THREE.ShaderMaterial({
  uniforms: nightU,
  vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform vec3 uSun; uniform float uDec; varying vec3 vP;
    void main(){
      vec3 n = normalize(vP); float d = dot(n, uSun);
      float night = 1. - smoothstep(-.06, .05, d);
      float lat = asin(clamp(n.y, -1., 1.)) * 57.29578;
      float line = (1. - smoothstep(.25, .6, abs(lat - uDec))) * smoothstep(-.1, .1, d);
      vec3 col = mix(vec3(.005, .012, .06), vec3(1., .84, .25), line);
      gl_FragColor = vec4(col, max(night * .72, line * .9));
    }`,
  transparent: true, depthWrite: false, depthTest: false, fog: false,
  // 화면의 투명도(알파)는 그대로 두고 색만 어둡게 해요(알파가 줄면 뒤 배경 하늘빛이 비쳐 회색으로 보여요)
  blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor
}));
nightMesh.renderOrder = 2; nightMesh.visible = false;
scene.add(nightMesh);

// ---------------------------------------------------------------- 지오메트리 도우미
function colored(geo, color) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  const n = geo.attributes.position.count, c = new Float32Array(n * 3), col = new THREE.Color(color);
  for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  return geo;
}
function merge(parts) {
  let n = 0; for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const p of parts) {
    pos.set(p.attributes.position.array, o); nor.set(p.attributes.normal.array, o); col.set(p.attributes.color.array, o);
    o += p.attributes.position.count * 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}
const T = (geo, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0) => {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  geo.applyMatrix4(m); return geo;
};
const G = {
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  cyl: (rt, rb, h, s = 8) => new THREE.CylinderGeometry(rt, rb, h, s),
  cone: (r, h, s = 8) => new THREE.ConeGeometry(r, h, s),
  ball: (r, d = 1) => new THREE.IcosahedronGeometry(r, d),
  sph: (r, w = 14, h = 10, ts = 0, tl = Math.PI) => new THREE.SphereGeometry(r, w, h, 0, Math.PI * 2, ts, tl),
  dode: (r) => new THREE.DodecahedronGeometry(r, 0),
  tor: (r, t) => new THREE.TorusGeometry(r, t, 6, 16)
};

// ---------------------------------------------------------------- 식생
// 해안 도시 랜드마크가 바다 칸에 걸리면 가장 가까운 땅(그려진 땅 높이가 충분한 곳)으로 옮겨요
for (const lm of HUMAN_LANDMARKS) {
  if (lm.island || lm.water || lm.quay || (KC[cell(lm.lat, lm.lon)] && meshH(lm.lat, lm.lon) > 0.15)) continue;
  search: for (let rr = 0.05; rr <= 0.8; rr += 0.05) for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2, la = lm.lat + Math.sin(a) * rr, lo = lm.lon + (Math.cos(a) * rr) / Math.cos(lm.lat * DEG);
    if (KC[cell(la, lo)] && meshH(la, lo) > 0.15) { lm.lat = la; lm.lon = lo; break search; }
  }
}
// 인문 랜드마크 둘레에는 나무·사구를 두지 않아요
const lmNear = (lat, lon) => HUMAN_LANDMARKS.some((l) => { const r = l.rr || 0.4; return Math.abs(lat - l.lat) < r && Math.abs(lon - l.lon) * Math.cos(lat * DEG) < r; })
  || AIRPORTS.some((a) => Math.abs(lat - a.lat) < 0.95 && Math.abs(lon - a.lon) * Math.cos(lat * DEG) < 0.95); // 공항 둘레(둔덕 포함)도 비워요
const guideNear = (lat, lon) => Math.hypot(lat - GUIDE_NPC.lat, (lon - GUIDE_NPC.lon) * Math.cos(lat * DEG)) < 0.62;
const TRUNK = '#7a5a3c';
const treeU = { uCam: { value: new THREE.Vector3(0, 0, 1e4) }, uPly: { value: new THREE.Vector3(0, 0, 1e4) }, uNear: { value: 0 } };
// 활엽수·꽃나무·침엽수는 trees.js가 만들어요(가까이용·멀리용·꽃 핀 모양). 나머지 작은 식생은 여기서 만들어요
const TREES = createTrees({ THREE, LOW, smooth, hash });
const TREE_TYPES = (() => {
  // 둥근 잎 덩어리: 위는 밝고 아래는 어둡게 칠하고, 법선을 나무 전체 모양에 맞춰 폭신하게 보여요
  const crown = (balls, c, hi, lo) => {
    const g = merge(balls.map(([x, y, z, r, sy = 0.9]) => colored(T(G.ball(r, 1), x, y, z, 1, sy, 1), hi)));
    return shade(g, c, hi, lo, 0.45);
  };
  const shade = (g, c, hi, lo, k) => {
    const p = g.attributes.position, n = g.attributes.normal, col = g.attributes.color, A = new THREE.Color(lo), B = new THREE.Color(hi), v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Color();
    g.computeBoundingBox(); const y0 = g.boundingBox.min.y, y1 = g.boundingBox.max.y;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(n, i); w.fromBufferAttribute(p, i).sub(c).normalize(); v.lerp(w, k).normalize(); n.setXYZ(i, v.x, v.y, v.z);
      q.copy(A).lerp(B, smooth(0.05, 0.85, (p.getY(i) - y0) / (y1 - y0))); col.setXYZ(i, q.r, q.g, q.b);
    }
    return g;
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  return {
    rock: merge([colored(T(G.dode(0.22), 0, 0.1, 0, 1, 0.8, 1), '#dedcd6'), colored(T(G.dode(0.13), 0.22, 0.06, 0.08, 1, 0.8, 1), '#c4c1ba')]),
    ice: merge([colored(T(G.cone(0.13, 1.1, 5), 0, 0.55), '#a8e6f0'), colored(T(G.cone(0.1, 0.75, 5), 0.16, 0.37, 0.05), '#c9f1f7'), colored(T(G.cone(0.08, 0.55, 5), -0.13, 0.27, -0.06), '#8fd9e8')]),
    palm: merge([colored(T(G.cyl(0.045, 0.075, 0.95, 7), 0, 0.46, 0, 1, 1, 1, 0, 0, 0.12), '#b08a58'), ...Array.from({ length: 7 }, (_, i) => { const a = i * 0.898, c = Math.cos(a), z = Math.sin(a); return shade(colored(T(T(G.ball(0.3, 1), 0.27, 0, 0, 1, 0.16, 0.36, 0, 0, -0.32), -0.06, 0.95, 0, 1, 1, 1, -a), '#6cc868'), V(c * 0.2, 0.6, z * 0.2), '#74cd6d', '#3f9c4e', 0.4); }), colored(T(G.ball(0.07, 1), -0.02, 0.88, 0.05), TRUNK)]),
    shrub: crown([[0, 0.09, 0, 0.17, 0.75], [0.16, 0.07, 0.05, 0.12, 0.75], [-0.13, 0.06, 0.06, 0.1, 0.75]], V(0, 0, 0), '#bdc47c', '#8f9950'),
    cactus: merge([colored(T(G.cyl(0.09, 0.1, 0.6, 10), 0, 0.3), '#5aa851'), colored(T(G.ball(0.09, 1), 0, 0.6), '#68b55c'), colored(T(G.cyl(0.05, 0.05, 0.2, 8), 0.17, 0.46), '#5aa851'), colored(T(G.ball(0.05, 1), 0.17, 0.56), '#68b55c'), colored(T(G.ball(0.05, 1), 0.17, 0.36), '#5aa851'), colored(T(G.cyl(0.045, 0.045, 0.12, 8), 0.1, 0.36, 0, 1, 1, 1, 0, 0, Math.PI / 2), '#5aa851')]),
    tundra: merge([crown([[0, 0.04, 0, 0.17, 0.42], [-0.17, 0.03, 0.07, 0.11, 0.45]], V(0, -0.1, 0), '#a9b58f', '#808f66'), colored(T(G.dode(0.1), 0.2, 0.05, 0), '#c9c7c0')])
  };
})();
const VEG = {
  Af: [['rain', 1.0], ['palm', 0.25]], Am: [['rain', 0.75], ['palm', 0.3]], Aw: [['acacia', 0.32], ['rain', 0.06], ['palm', 0.04]], As: [['acacia', 0.28]],
  BWh: [['rock', 0.05], ['shrub', 0.02], ['cactus', 0.03]], BWk: [['rock', 0.06], ['shrub', 0.03]], BSh: [['acacia', 0.1], ['shrub', 0.12]], BSk: [['shrub', 0.16], ['rock', 0.03]],
  Csa: [['olive', 0.38], ['conifer', 0.04]], Csb: [['olive', 0.3], ['conifer', 0.1]], Csc: [['conifer', 0.3]],
  Cwa: [['decid', 0.45], ['rain', 0.08]], Cwb: [['decid', 0.35], ['conifer', 0.1]], Cwc: [['conifer', 0.3]],
  Cfa: [['decid', 0.55], ['conifer', 0.1]], Cfb: [['decid', 0.45], ['conifer', 0.18]], Cfc: [['conifer', 0.35]],
  ET: [['tundra', 0.18], ['rock', 0.05], ['snowcon', 0.02]], EF: [['ice', 0.025]]
};
// 나무 면마다 계절 표시: 1 = 낙엽수 잎(단풍·잎 짐), 2 = 건기에 마르는 잎(사바나·관목·올리브), 3 = 늘푸른 잎·바위(눈만 쌓여요), 0 = 줄기
{
  const KIND = { shrub: 2, palm: 3, tundra: 3, rock: 3, cactus: 0, ice: 0 };
  const tr = new THREE.Color(TRUNK);
  for (const [name, geo] of Object.entries(TREE_TYPES)) {
    const c = geo.attributes.color, n = c.count, a = new Float32Array(n);
    for (let i = 0; i < n; i++) a[i] = Math.abs(c.getX(i) - tr.r) + Math.abs(c.getY(i) - tr.g) + Math.abs(c.getZ(i) - tr.b) < 0.02 ? 0 : KIND[name] || 0;
    geo.setAttribute('aSea', new THREE.BufferAttribute(a, 1));
    geo.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); // 오므라들지 않는 모형이라 쓰지 않아요
    TREES[name] = { near: geo, far: geo };
  }
}
// ---- 봄꽃: 온대 기후에서 계절 이름이 '봄'인 달(북반구 3~5월, 남반구 9~11월)에만 넓은잎나무·올리브 자리에 꽃이 피어요
// 꽃 나무 모양 = 원래 나무 + 다섯 장 꽃잎(aSea 4). 꽃이 피면 잎 덩어리도 꽃 색으로 물들고, 봄이 아닐 때 꽃잎은 잎 속으로 오므라들어요
// 지역마다 봄에 꽃 피는 대표 나무: c 꽃 색, w 비율, mix 꽃이 잎을 덮는 정도, at 한창때(봄이 시작된 뒤 몇 달째, 없으면 위도로 정함), t 나무 모양(없으면 cherry), z 꽃송이 크기
const BLOOMS = {
  easia: [{ c: '#ffc4d6', w: 5, mix: 0.9 }, { c: '#fff1f1', w: 3, mix: 0.8, t: 'oak', z: 1.7 }, { c: '#f28fb5', w: 2, mix: 0.85 }],   // 벚나무, 목련·배나무, 복사나무
  sasia: [{ c: '#e887c4', w: 6, mix: 0.8, at: 0.9 }, { c: '#ff4d4a', w: 3, mix: 0.45, t: 'wide', z: 1.3, at: 0.9 }],                    // 카츠나르(자주꽃나무), 팔라시(붉은 꽃. 주황으로 칠하면 가을 단풍처럼 보여요)
  europe: [{ c: '#fff6f0', w: 6, mix: 0.88 }, { c: '#ffd3de', w: 4, mix: 0.88, t: 'oak' }],                                   // 산사나무·벚나무, 사과나무
  namerica: [{ c: '#e58cc0', w: 4, mix: 0.85 }, { c: '#fff4ee', w: 4, mix: 0.85, t: 'wide', z: 1.5 }, { c: '#ffcbd9', w: 2, mix: 0.88 }], // 박태기나무류(레드버드), 꽃산딸나무, 벚나무
  med: [{ c: '#f6efc9', w: 6, mix: 0.25, at: 1.9 }, { c: '#e689bb', w: 4, mix: 0.85, at: 1.1 }],                     // 올리브(늦봄의 작은 크림색 꽃), 유다박태기나무
  aus: [{ c: '#ffd23c', w: 8, mix: 0.6, t: 'oak', z: 0.8, at: 1.0 }, { c: '#fff0d8', w: 2, mix: 0.4, t: 'tall', at: 1.8 }],                       // 황금아카시아(와틀), 유칼립투스
  nz: [{ c: '#ffcf3a', w: 7, mix: 0.65, t: 'oak', at: 1.1 }, { c: '#fffaf0', w: 3, mix: 0.6, at: 1.8 }],                       // 코와이, 흰 꽃 나무
  samerica: [{ c: '#a98be8', w: 6, mix: 0.85, t: 'wide', at: 1.8 }, { c: '#ffd447', w: 2, mix: 0.8, at: 0.8 }, { c: '#ee8fc0', w: 2, mix: 0.8, at: 0.8 }], // 자카란다, 노랑·분홍 이페
  chile: [{ c: '#ffcf4a', w: 7, mix: 0.6, at: 1.0 }, { c: '#fff4dc', w: 3, mix: 0.4, at: 1.8 }],                     // 에스피노(아카시아), 흰 꽃 나무
  safrica: [{ c: '#a98be8', w: 6, mix: 0.85, t: 'wide', at: 1.8 }, { c: '#f3a6c6', w: 4, mix: 0.6, at: 1.5 }]                   // 자카란다(남아메리카에서 들여옴), 케이프밤나무
};
function bloomZone(lat, lon, id) {
  if (lat < 0) return lon < -30 ? (id === 'Cs' || lon < -71 ? 'chile' : 'samerica') : lon < 60 ? 'safrica' : lon < 160 ? 'aus' : 'nz';
  if (lon < -30) return id === 'Cs' && lat < 42 ? 'med' : 'namerica';
  if (id === 'Cs') return 'med';
  return lon < 60 ? 'europe' : lon < 92 ? 'sasia' : 'easia';
}
// 나무 하나의 봄꽃: 온대가 아니거나 '봄'이 없는 곳(열대의 우기·건기, 늘 봄)이면 null. from~to = 봄이 시작된 뒤 몇 달째에 피어 있는지(0~3)
function bloomOf(lat, lon, type) {
  if (type !== 'decid' && type !== 'olive') return null;
  const id = climateAt(lat, lon); if (id[0] !== 'C' || !fourSeasons(lat, id)) return null;
  const h = (k) => hash(lat * 1e3 + k * 17.3, lon * 1e3 - k * 9.1);
  if (h(1) > 0.88) return null;                                        // 꽃이 눈에 띄지 않는 나무도 섞여 있어요
  const list = BLOOMS[bloomZone(lat, lon, id)]; let pick = h(2) * list.reduce((a, b) => a + b.w, 0), sp = list[0];
  for (const b of list) if ((pick -= b.w) <= 0) { sp = b; break; }
  // 꽃 소식은 따뜻한 저위도에서 고위도로 올라가요. 나무마다 피는 때가 조금씩 달라 봄 석 달 내내 어딘가엔 꽃이 있어요
  const front = sp.at ?? 0.7 + 1.4 * smooth(22, 56, Math.abs(lat));
  const mid = h(3) < 0.35 ? 0.3 + 2.4 * h(4) : clamp(front + (h(4) - 0.5) * 1.4, 0.3, 2.7);
  return { t: sp.t || 'cherry', z: sp.z || 1, c: new THREE.Color(sp.c), mix: sp.mix, from: Math.max(0, mid - 0.9), to: Math.min(3, mid + 0.9) };
}
for (const a of 'swf') for (const b of 'abcd') VEG['D' + a + b] = b === 'a' || b === 'b' ? [['decid', 0.22], ['conifer', 0.5]] : [['conifer', 0.4], ['snowcon', 0.35]];
// 심을 자리의 넓은잎나무·바늘잎나무를 그 기후와 지역에 어울리는 나무로 정해요. 나무 자리마다 늘 같은 나무예요
function speciesOf(type, lat, lon, code, bl) {
  const h = hash(lat * 1e3 + 5.7, lon * 1e3 - 3.1), asia = lon > 92 && lat > 20;
  if (type === 'decid') {
    if (bl) return bl.t;
    if (code[0] === 'D') return h < 0.45 ? 'birch' : h < 0.8 ? 'oak' : 'tall';            // 냉대 혼합림: 자작나무·참나무·사시나무
    if (h < 0.1 && lat > 20) return 'willow';
    return h < 0.5 ? 'oak' : h < 0.78 ? 'wide' : 'tall';
  }
  if (type === 'conifer') {
    if (code[0] === 'D') return asia && lat < 46 && h < 0.45 ? 'pine' : 'spruce';        // 한국·중국 동북부 혼합림엔 소나무도 많아요
    return /^Cf[bc]/.test(code) && lat > 42 ? 'spruce' : 'pine';                          // 따뜻한 온대와 지중해 둘레는 소나무
  }
  if (type === 'snowcon') return 'fir';                                                   // 겨울 눈은 계절에 맞춰 쌓여요
  if (type === 'acacia' && lon > -18 && lon < 52 && lat < 16 && lat > -26 && h < 0.07) return 'baobab';
  return type;
}
const NEAR_R = LOW ? 11 : 14, nearTrees = [];
function addTrees() {
  const N = LOW ? 130000 : 260000;
  const lists = {};
  const v = new THREE.Vector3(); rngSeed = 4242;
  for (let n = 0; n < N; n++) {
    const u = rnd() * 2 - 1, t = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    v.set(s * Math.cos(t), u, s * Math.sin(t));
    const lat = dirLat(v), lon = dirLon(v);
    const ci = cell(lat, lon), k = KC[ci];
    if (!k || lmNear(lat, lon) || isRockyIsle(lat, lon) || noTreeZone(lat, lon) || straitAt(lat, lon, 0.06) || riverNear(lat, lon, 0.07)) continue;
    const code = CLASSES[k - 1], spec = VEG[code]; if (!spec || !spec.length) continue;
    const e = ELEV[ci] / 248; if (e > 0.78 && code !== 'EF') continue;
    let tot = 0; for (const sp of spec) tot += sp[1];
    // 위성 사진에서 초록빛이 강한 곳일수록 나무가 많아요
    const gr = greenness(ci), vegMul = code === 'EF' ? 1 : 0.12 + 1.1 * smooth(-0.12, 0.12, gr);
    const dens = Math.min(1, tot * vegMul) * (code === 'EF' ? 1 : 1 - smooth(0.5, 0.78, e));
    if (rnd() > dens) continue;
    sampleLE(lat, lon, _s); if (_s.land < 0.9) continue;
    let pick = rnd() * tot, type = spec[0][0];
    for (const sp of spec) { if ((pick -= sp[1]) <= 0) { type = sp[0]; break; } }
    if (type === 'cactus' && lon > -30) type = 'rock';
    if (code === 'ET' && type === 'snowcon') { rnd(); rnd(); continue; } // 툰드라에는 나무가 자라지 못해요(난수 순서는 그대로 두어 다른 곳의 나무 자리는 바뀌지 않아요)
    if (coneBare(lat, lon)) { rnd(); rnd(); continue; } // 화산의 맨바위 비탈에는 나무가 없어요
    if (guideNear(lat, lon)) { rnd(); rnd(); continue; } // 안내 NPC가 가려지지 않게 둘레를 비워요(난수 순서는 그대로 두어 다른 나무 자리는 바뀌지 않아요)
    // 12° 조각으로 나누면 화면 밖이나 지평선 너머의 나무를 통째로 건너뛸 수 있어요
    const chunk = Math.floor((lat + 90) / 12) * 100 + Math.floor((lon + 180) / 12);
    const bl = bloomOf(lat, lon, type);
    (lists[speciesOf(type, lat, lon, code, bl) + '|' + chunk + (bl ? '|봄꽃' : '')] ||= []).push([v.x, v.y, v.z, rnd(), 0.75 + rnd() * 0.6, bl]);
  }
  for (const [type, lat, lon, s] of hawaiiTrees()) { llDir(lat, lon, v); (lists[type + '|hw'] ||= []).push([v.x, v.y, v.z, hash(lat * 1e4, lon * 1e4), s]); }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), sc = new THREE.Vector3();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  // 모양: 가까이용·멀리용 가운데 하나만 보이기, 겨울에 잎 떨구기, 꽃 피우기. 그림자도 같은 모양이 되도록 함께 써요
  const SHAPE_HEAD = `uniform vec3 uCam; uniform vec3 uPly; uniform float uNear; attribute float aSea; attribute vec3 aC;
    #ifdef BLOOM
    attribute vec4 aBl; attribute vec3 aBlT;
    #endif
    ` + SEA_GLSL + '\n';
  const SHAPE = `#include <begin_vertex>
      vec3 org = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, od = normalize(org);
      float kind = floor(aSea + .5), tree = seaHash(floor(org.xz * 40.) + floor(org.y * 40.));
      vec4 st = kind > .5 ? seaState(vec2(asin(clamp(od.y, -1., 1.)) * 57.29578, atan(od.x, od.z) * 57.29578)) : vec4(0.);
      float bl = 0.;
      #ifdef BLOOM
        // 봄꽃: t = 이곳의 봄이 시작된 뒤 몇 달째인지. 눈이 쌓여 있으면 피지 않아요
        float t = mod(uMon - (od.y < 0. ? 8. : 2.), 12.);
        bl = smoothstep(aBlT.x, aBlT.x + .25, t) * (1. - smoothstep(aBlT.y - .25, aBlT.y, t)) * (1. - smoothstep(.15, .6, st.x));
        if (kind == 4.) transformed = mix(aC, aC + (transformed - aC) * (.35 + .65 * aBlT.z), bl);
      #else
        if (kind == 4.) transformed = aC;
      #endif
      // 낙엽수는 겨울에 잎이 지고 가지만 남아요. 나무마다 지는 때가 조금 달라요
      float fall = smoothstep(.12 + tree * .16, .2 + tree * .16, st.w) * (1. - bl);
      if (kind == 1.) transformed = mix(transformed, aC, fall);
      else if (kind == 6.) transformed = mix(aC, transformed, fall);
      #if defined(ALWAYS)
      #elif defined(NEAR)
      if (distance(org, uPly) >= uNear) transformed = vec3(0.);
      #else
      if (distance(org, uPly) < uNear) transformed = vec3(0.);
      #endif`;
  const depthPatch = (sh) => { Object.assign(sh.uniforms, treeU, seaU); sh.vertexShader = SHAPE_HEAD + sh.vertexShader.replace('#include <begin_vertex>', SHAPE); };
  const patch = (sh) => {
    Object.assign(sh.uniforms, treeU, seaU);
    sh.vertexShader = 'varying float vHide; varying vec4 vSea; varying vec2 vTree; varying vec4 vBl;\n' + SHAPE_HEAD + sh.vertexShader.replace('#include <begin_vertex>', SHAPE + `
      // 카메라와 캐릭터 사이를 가리는 나무는 잠깐 숨겨요
      vec3 sg = uPly - uCam; float tt = clamp(dot(org - uCam, sg) / max(dot(sg, sg), 1e-4), 0.0, 1.0);
      float dd = length(org - (uCam + sg * tt));
      vHide = ((tt > 0.02 && tt < 0.97 && dd < 1.4) || length(org - uCam) < 1.6) ? 1.0 : 0.0;
      // 색: 눈·단풍·잎 짐·마름. vTree = 나무마다 다른 값, 잎의 명암(줄기는 -1)
      vSea = vec4(0.); vBl = vec4(0.); vTree = vec2(tree, kind > .5 && kind < 4.5 ? (aSea - kind) / .8 + .5 : -1.);
      if (kind > .5) {
        float up = dot(normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal), od);
        vSea.x = st.x * smoothstep(.3, .8, up) * .9;
        if (kind == 1.) { vSea.z = smoothstep(0., .25, st.z) * .95; vSea.w = smoothstep(.05, .22, st.w) * .85 * (1. - st.x * .5); }
        else if (kind == 2.) vSea.y = st.y * .9;
        #ifdef BLOOM
          if (kind < 3.5) vBl = vec4(aBl.rgb, aBl.a * bl);
          else if (kind == 4.) vBl = vec4(mix(vec3(1., .62, .12), mix(aBl.rgb, vec3(1.), .25), step(.5, color.b)) * color.r, 1.);
        #endif
      }`);
    sh.fragmentShader = 'varying float vHide; varying vec4 vSea; varying vec2 vTree; varying vec4 vBl;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n  if (vHide > 0.5) discard;').replace('#include <color_fragment>', `#include <color_fragment>
      float tone = vTree.y < -.01 ? 1. : .5 + .62 * vTree.y;   // 잎 색이 바뀌어도 덩어리의 밝고 어두운 모양은 남아요
      if (vTree.y > -.01) diffuseColor.rgb *= mix(vec3(.86, .93, .95), vec3(1.14, 1.05, .9), vTree.x);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .40, .17) * tone, vSea.y);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.80, .13, .03), vec3(.95, .47, .05), vTree.x) * tone, vSea.z);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.36, .22, .10) * tone, vSea.w * (1. - vSea.z));
      diffuseColor.rgb = mix(diffuseColor.rgb, vBl.a > .99 ? vBl.rgb : vBl.rgb * mix(vec3(.62, .5, .62), vec3(1.06), clamp(vTree.y, 0., 1.)), vBl.a);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.90, .94, .98), vSea.x);`);
  };
  const mats = {};
  const matOf = (near, flower) => mats[near + '|' + flower] ||= (() => {
    const defines = { ...(near && { NEAR: 1 }), ...(flower && { BLOOM: 1 }) };
    const m = mat.clone(); m.defines = { ...m.defines, ...defines }; m.onBeforeCompile = patch;
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); dm.defines = { ...defines }; dm.onBeforeCompile = depthPatch;
    return { m, dm };
  })();
  const share = (src) => { const g = new THREE.BufferGeometry(); for (const a in src.attributes) g.setAttribute(a, src.attributes[a]); g.boundingSphere = src.boundingSphere; return g; };
  const mesh = (geo, near, flower, n) => {
    const mt = matOf(near, flower), im = new THREE.InstancedMesh(geo, mt.m, n);
    im.customDepthMaterial = mt.dm; im.castShadow = !LOW; im.receiveShadow = true; scene.add(im); return im;
  };
  const near = {};
  for (const key in lists) {
    const L = lists[key], [type, , flower] = key.split('|'), set = flower ? TREES[type].bloom : TREES[type], dual = set.near !== set.far;
    let geo = set.far; const col = flower && new Float32Array(L.length * 4), tm = flower && new Float32Array(L.length * 3);
    if (flower) {   // 모양은 함께 쓰고, 꽃 색·피는 때·꽃송이 크기만 나무마다 달라요
      geo = share(geo); L.forEach(([, , , , , b], i) => { col.set([b.c.r, b.c.g, b.c.b, b.mix], i * 4); tm.set([b.from, b.to, b.z], i * 3); });
      geo.setAttribute('aBl', new THREE.InstancedBufferAttribute(col, 4)); geo.setAttribute('aBlT', new THREE.InstancedBufferAttribute(tm, 3));
    }
    const im = mesh(geo, false, !!flower, L.length);
    L.forEach((it, i) => {
      d.set(it[0], it[1], it[2]);
      const h = meshH(dirLat(d), dirLon(d));   // 화면에 그려진 땅 면 높이에 맞춰 심어요(떠 보이지 않게)
      q.setFromUnitVectors(up, d); q2.setFromAxisAngle(up, it[3] * Math.PI * 2); q.multiply(q2);
      const st = dual ? (hash(it[3] * 977, i) - 0.5) * 0.22 : 0, s = it[4] * 1.25;   // 키와 너비도 나무마다 조금씩 달라요
      sc.set(s * (1 - st * 0.6), s * (1 + st), s * (1 - st * 0.6));
      m.compose(d.clone().multiplyScalar(R + h - 0.04), q, sc);
      im.setMatrixAt(i, m);
    });
    im.computeBoundingSphere(); treeMeshes.push(im);
    if (!dual) { im.material = (mats.one ||= (() => { const m = mat.clone(); m.defines = { ...m.defines, ALWAYS: 1 }; m.onBeforeCompile = patch; return m; })()); im.customDepthMaterial = undefined; continue; }
    (near[type + '|' + (flower || '')] ||= { set, flower: !!flower, src: [] }).src.push({ im, col, tm });
  }
  // 캐릭터 둘레의 나무만 자세한 모형으로 그려요
  const CAP = LOW ? 200 : 420;
  for (const k in near) {
    const N = near[k], geo = share(N.set.near);
    if (N.flower) { geo.setAttribute('aBl', N.bl = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4)); geo.setAttribute('aBlT', N.bt = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3)); N.bl.setUsage(THREE.DynamicDrawUsage); N.bt.setUsage(THREE.DynamicDrawUsage); }
    N.im = mesh(geo, true, N.flower, CAP); N.im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); N.im.frustumCulled = false; N.im.count = 0; N.im.visible = false; N.cap = CAP; nearTrees.push(N);
  }
}
// 캐릭터가 조금 움직일 때마다 둘레의 나무를 다시 골라 담아요
const nearAt = new THREE.Vector3(1e6, 0, 0);
function updateNearTrees(on) {
  treeU.uNear.value = on ? NEAR_R : 0;
  for (const N of nearTrees) N.im.visible = on && N.im.count > 0;
  const c = treeU.uPly.value; if (!on || nearAt.distanceToSquared(c) < 2.25) return;
  nearAt.copy(c); const r = NEAR_R + 1.6;
  for (const N of nearTrees) {
    let n = 0; const out = N.im.instanceMatrix.array;
    for (const { im, col, tm } of N.src) {
      const b = im.boundingSphere; if (b.center.distanceTo(c) > b.radius + r) continue;
      const a = im.instanceMatrix.array;
      for (let i = 0, o = 0; i < im.count && n < N.cap; i++, o += 16) {
        const x = a[o + 12] - c.x, y = a[o + 13] - c.y, z = a[o + 14] - c.z; if (x * x + y * y + z * z > r * r) continue;
        for (let k = 0; k < 16; k++) out[n * 16 + k] = a[o + k];
        if (col) { for (let k = 0; k < 4; k++) N.bl.array[n * 4 + k] = col[i * 4 + k]; for (let k = 0; k < 3; k++) N.bt.array[n * 3 + k] = tm[i * 3 + k]; }
        n++;
      }
    }
    N.im.count = n; N.im.visible = n > 0; N.im.instanceMatrix.needsUpdate = true; if (N.bl) N.bl.needsUpdate = N.bt.needsUpdate = true;
  }
}
const treeMeshes = [];
addTrees();

// 구름: 열대 수렴대와 중위도에 많고 사막 위에는 적어요
let cloudMat;
const clouds = new THREE.Group(); scene.add(clouds);
(function () {
  const puff = (r, x, y, z) => colored(T(G.sph(r, 12, 8), x, y, z, 1, 0.78, 1), '#ffffff');
  const geo = merge([puff(1.15, 0, 0, 0), puff(0.9, 1.15, -0.15, 0.15), puff(0.85, -1.1, -0.2, -0.1), puff(0.7, 0.35, 0.5, -0.35), puff(0.6, -0.5, 0.35, 0.4)]);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, emissive: '#dcf0ff', emissiveIntensity: 0.72, fog: false });
  cloudMat = mat;
  // 카메라와 캐릭터 사이를 가리는 구름은 반투명하게 해요(구름 크기에 맞춰 부드럽게)
  mat.transparent = true;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, treeU);
    sh.vertexShader = 'uniform vec3 uCam; uniform vec3 uPly; varying float vFade;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 org = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      float rad = 2.6 * length(instanceMatrix[0].xyz);
      vec3 sg = uPly - uCam; float tt = clamp(dot(org - uCam, sg) / max(dot(sg, sg), 1e-4), 0.0, 1.0);
      float dd = min(length(org - (uCam + sg * tt)), length(org - uCam));
      vFade = mix(0.22, 1.0, smoothstep(rad * 0.7, rad * 1.3, dd));`);
    sh.fragmentShader = 'varying float vFade;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.a *= vFade;');
  };
  const v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0); rngSeed = 31337;
  let placed = 0;
  const list = [];
  for (let n = 0; n < 5000 && placed < (LOW ? 240 : 380); n++) {
    const u = rnd() * 2 - 1, t = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    v.set(s * Math.cos(t), u, s * Math.sin(t));
    const lat = dirLat(v), lon = dirLon(v), k = KC[cell(lat, lon)];
    const code = k ? CLASSES[k - 1] : '';
    let p = 0.12 + 0.55 * Math.exp(-((lat - 5) * (lat - 5)) / 120) + 0.35 * Math.exp(-((Math.abs(lat) - 55) ** 2) / 150);
    if (code[0] === 'B') p *= 0.12;
    if (Math.abs(lat) > 30 && Math.abs(lat) < 35 && !k) p *= 0.5;
    if (rnd() > p) continue;
    list.push([v.clone(), 0.8 + rnd() * 1.1, rnd()]);
    placed++;
  }
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  list.forEach(([d, s, r], i) => {
    q.setFromUnitVectors(up, d); q2.setFromAxisAngle(up, r * 6.28); q.multiply(q2);
    m.compose(d.clone().multiplyScalar(R + 9 + r * 2.5), q, new THREE.Vector3(s * 1.3, s * 0.9, s));
    im.setMatrixAt(i, m);
  });
  im.computeBoundingSphere();
  im.castShadow = !LOW;
  clouds.add(im);
})();

// ---------------------------------------------------------------- 메시 도우미
function part(group, geo, color, x = 0, y = 0, z = 0, opt = {}) {
  const mesh = new THREE.Mesh(geo, toon(color));
  mesh.position.set(x, y, z);
  if (opt.r) mesh.rotation.set(opt.r[0], opt.r[1], opt.r[2]);
  if (opt.s) mesh.scale.set(opt.s[0], opt.s[1], opt.s[2]);
  mesh.castShadow = true; mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------- 캐릭터 (블렌더로 만든 교복 학생: globe-src/character/)
// 밝은 갈색 단발에 머리 위 작은 새싹, 남색 블레이저와 빨간 리본, 체크 주름치마, 니삭스와 로퍼, 갈색 백팩.
// 모델은 build.py 가 STUDENT_GLB(glTF, base64)로 넣어 줘요. 걷기·뛰기 동작은 아래 관절 값(legL·kneeL·armL…)을
// 지금처럼 코드로 정하고, 매 프레임 syncRig()가 그 값대로 모델의 뼈를 돌려요.
const player = new THREE.Group(); scene.add(player);
const body = new THREE.Group(); player.add(body);
const J = () => new THREE.Object3D();
const legL = J(), legR = J(), kneeL = J(), kneeR = J(), shoeL = J(), shoeR = J(),
  armL = J(), armR = J(), elbowL = J(), elbowR = J(), handL = J(), handR = J(), head = J(), hairBack = J(), sprout = J();
// [관절, 블렌더 뼈 이름, 세기]: 관절은 몸 기준 축으로 돌리고, 뒷머리는 머리 전체를 감싼 한 덩어리라 조금만 흔들어요
const RIG = [[legL, 'thigh.L'], [legR, 'thigh.R'], [kneeL, 'shin.L'], [kneeR, 'shin.R'], [shoeL, 'foot.L'], [shoeR, 'foot.R'],
  [armL, 'upper_arm.L'], [armR, 'upper_arm.R'], [elbowL, 'forearm.L'], [elbowR, 'forearm.R'], [handL, 'hand.L'], [handR, 'hand.R'],
  [head, 'head'], [hairBack, 'hair', 0.45], [sprout, 'sprout']];
const rig = [];
function bindRig(root) {
  // 뼈의 처음 자세를 기억해 두고, 관절 회전(몸 기준 축)을 뼈의 부모 축으로 바꿔 끼워요: 뼈 = 부모⁻¹·회전·부모·처음 자세
  root.updateMatrixWorld(true);
  const rootInv = root.getWorldQuaternion(new THREE.Quaternion()).invert(), key = (n) => n.replace(/[^A-Za-z0-9_]/g, '');
  const bones = {}; root.traverse((o) => { if (o.isBone) bones[key(o.name)] = o; });
  for (const [j, name, gain = 1] of RIG) {
    const b = bones[key(name)]; if (!b) continue;
    const w = b.parent.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootInv);
    rig.push({ j, b, gain, q0: b.quaternion.clone(), w, wi: w.clone().invert() });
  }
}
const rigQ = new THREE.Quaternion(), rigE = new THREE.Euler();
function syncRig() {
  for (const r of rig) {
    const e = r.j.rotation; rigE.set(e.x * r.gain, e.y * r.gain, e.z * r.gain);
    r.b.quaternion.copy(r.wi).multiply(rigQ.setFromEuler(rigE)).multiply(r.w).multiply(r.q0);
  }
}
{
  const bin = Uint8Array.from(atob(STUDENT_GLB), (c) => c.charCodeAt(0));
  new GLTFLoader().parse(bin.buffer, '', (g) => {
    const m = g.scene;
    m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
    body.add(m); bindRig(m); syncRig(); heroReady(m);
  }, (e) => console.error('캐릭터 모델을 읽지 못했어요', e));
}
// ---------------------------------------------------------------- 옷 갈아입기 (랜드마크 세트 보상: content.js LM_SETS·OUTFITS)
// 학생 모델의 재질은 블렌더에서 교복 색 이름(#2e3c64 등)으로 지어져 있어요. 옷을 바꾸면 그 재질의 색과 치마 무늬를 바꾸고,
// 모자 같은 장식은 모델 좌표(발바닥 y=0, 앞이 +z, 머리 가운데 y≈1.07)로 만들어 처음 자세 기준으로 뼈에 붙여요.
const MAT_ROLE = { jacket: '#2e3c64', jacketD: '#1f2a49', lapel: '#3a4a78', shirt: '#f6f5f0', ribbon: '#cc2f3f', ribbonD: '#a8212f', gold: '#d9ad4b', sock: '#262d48', shoe: '#6b3d22', shoeD: '#55301a', bag: '#5e3e2a', bagL: '#74513a', bagD: '#4a2f1f' };
const heroMats = {}, heroBones = {}, heroRest = {};
let heroRoot = null, plaidSrc = null, plaidMat = null, accNow = [];
const plaidCache = {};
function heroReady(root) {
  heroRoot = root; root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  root.traverse((o) => {
    if (o.isBone) { const k = o.name.replace(/[^A-Za-z0-9_]/g, ''); heroBones[k] = o; heroRest[k] = inv.clone().multiply(o.matrixWorld).invert(); }
    if (o.isMesh) for (const m of [].concat(o.material)) {
      if (m.name === 'PLAID') { plaidMat = m; plaidSrc = m.map; } else if (/^#/.test(m.name)) heroMats[m.name] = m;
      if (!m.userData.c0) m.userData.c0 = m.color.clone();
    }
  });
  wearOutfit(outfitUnlocked(save.outfit) ? save.outfit : 'school', true);
}
// 치마 체크무늬: 원래 남색 체크(밝기 31~161)를 밝기에 따라 [어두운 바탕 → 바탕 → 줄] 색으로 바꿔 그려요
function plaidTex(cols) {
  const key = cols.join(); if (plaidCache[key]) return plaidCache[key];
  const img = plaidSrc.image, w = img.width, h = img.height, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); g.drawImage(img, 0, 0); const id = g.getImageData(0, 0, w, h), d = id.data;
  const [a, b, c] = cols.map(hex);
  for (let i = 0; i < d.length; i += 4) {
    const t = clamp((0.3 * d[i] + 0.55 * d[i + 1] + 0.15 * d[i + 2] - 31) / 130, 0, 1);
    const [p, q, u] = t < 0.19 ? [a, b, t / 0.19] : [b, c, (t - 0.19) / 0.81];
    for (let k = 0; k < 3; k++) d[i + k] = p[k] + (q[k] - p[k]) * u;
  }
  g.putImageData(id, 0, 0);
  const tx = new THREE.CanvasTexture(cv);
  for (const k of ['wrapS', 'wrapT', 'flipY', 'colorSpace', 'magFilter', 'minFilter', 'anisotropy']) tx[k] = plaidSrc[k];
  tx.repeat.copy(plaidSrc.repeat); tx.offset.copy(plaidSrc.offset);
  return (plaidCache[key] = tx);
}
// 모델 좌표의 장식을 뼈에 붙여요(뼈가 움직이면 함께 움직여요)
function attachAcc(bone, obj) {
  const b = heroBones[bone]; if (!b) return;
  obj.updateMatrix(); obj.matrix.premultiply(heroRest[bone]); obj.matrix.decompose(obj.position, obj.quaternion, obj.scale);
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  b.add(obj); accNow.push(obj);
}
const accMat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, metalness: 0, side: THREE.DoubleSide, ...o });
const am = (geo, c, x = 0, y = 0, z = 0, r, s, mo) => { const m = new THREE.Mesh(geo, accMat(c, mo)); m.position.set(x, y, z); if (r) m.rotation.set(...r); if (s) m.scale.set(...s); return m; };
const HEAD_Y = 1.07;
// 모자들은 머리 가운데(0, 1.07, 0)를 기준으로 짜요. 머리카락이 위로 약 0.33, 옆으로 약 0.3까지 부풀어 있어요
const OUTFIT_ACC = {
  desertHat() { // 챙 넓은 흰 사막 모자 + 뒤로 늘어진 목 가리개
    const g = new THREE.Group();
    g.add(am(new THREE.SphereGeometry(0.3, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), '#f6efe0', 0, 0.12, 0, null, [1.05, 0.85, 1.08]));
    g.add(am(new THREE.CylinderGeometry(0.31, 0.31, 0.05, 28, 1, true), '#c99a5a', 0, 0.14, 0, null, [1.05, 1, 1.08]));
    g.add(am(new THREE.CylinderGeometry(0.52, 0.55, 0.018, 32), '#f6efe0', 0, 0.12, 0.02));
    const flap = am(new THREE.CylinderGeometry(0.33, 0.37, 0.24, 20, 1, true, Math.PI * 0.62, Math.PI * 0.76), '#f6efe0', 0, -0.01, -0.02);
    g.add(flap);
    g.position.y = HEAD_Y + 0.06; g.rotation.x = -0.08; attachAcc('head', g); return true;
  },
  strawHat() { // 밀짚모자(빨간 띠, 꽃 한 송이)
    const g = new THREE.Group(), straw = '#e9c873';
    g.add(am(new THREE.CylinderGeometry(0.25, 0.3, 0.2, 24), straw, 0, 0.2, 0));
    g.add(am(new THREE.CylinderGeometry(0.305, 0.305, 0.06, 24, 1, true), '#d8343f', 0, 0.13, 0));
    g.add(am(new THREE.CylinderGeometry(0.5, 0.52, 0.02, 32), straw, 0, 0.1, 0));
    g.add(am(new THREE.TorusGeometry(0.51, 0.012, 6, 40), '#d4ae55', 0, 0.1, 0, [Math.PI / 2, 0, 0]));
    const fl = new THREE.Group(); fl.position.set(0.24, 0.16, 0.14); fl.rotation.set(0, 0.6, 0);
    for (let k = 0; k < 5; k++) fl.add(am(new THREE.SphereGeometry(0.045, 10, 6), '#ff5f86', Math.cos(k * 1.257) * 0.045, Math.sin(k * 1.257) * 0.045, 0, null, [1, 1, 0.45]));
    fl.add(am(new THREE.SphereGeometry(0.025, 8, 6), '#ffd24a', 0, 0, 0.02));
    g.add(fl);
    g.position.y = HEAD_Y + 0.1; g.rotation.x = -0.1; attachAcc('head', g); return true;
  },
  beanie() { // 방울 털모자
    const g = new THREE.Group();
    g.add(am(new THREE.SphereGeometry(0.315, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), '#2f6fb5', 0, 0.08, 0, null, [1.03, 1.0, 1.06]));
    g.add(am(new THREE.TorusGeometry(0.315, 0.05, 10, 32), '#f4f4f0', 0, 0.08, 0, [Math.PI / 2, 0, 0], [1.03, 1.06, 1]));
    g.add(am(new THREE.IcosahedronGeometry(0.09, 1), '#f4f4f0', 0, 0.4, 0));
    for (let k = -2; k <= 2; k++) g.add(am(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6), '#24579a', Math.sin(k * 0.3) * 0.3, 0.2, Math.cos(k * 0.3) * 0.3, [-0.55 * Math.cos(k * 0.3), 0, 0.55 * Math.sin(k * 0.3)]));
    g.position.y = HEAD_Y + 0.1; g.rotation.x = -0.12; attachAcc('head', g); return true;
  },
  scarf() { // 줄무늬 목도리
    const g = new THREE.Group();
    g.add(am(new THREE.TorusGeometry(0.15, 0.05, 10, 28), '#e9edf5', 0, 0, 0, [Math.PI / 2, 0, 0], [1.1, 1, 1]));
    g.add(am(new THREE.TorusGeometry(0.15, 0.052, 10, 14, Math.PI * 0.5), '#d8343f', 0, 0, 0, [Math.PI / 2, 0, Math.PI * 0.25], [1.1, 1, 1]));
    const tail = am(new THREE.BoxGeometry(0.075, 0.2, 0.03), '#e9edf5', 0.08, -0.11, 0.17, [0.2, 0, 0.12]);
    tail.add(am(new THREE.BoxGeometry(0.077, 0.04, 0.032), '#d8343f', 0, -0.06, 0));
    g.add(tail);
    g.position.y = 0.775; attachAcc('spine', g); return true; // 턱이 y≈0.79라 목도리는 어깨 위에 둘러요
  },
  pithHelmet() { // 탐험모(둥근 헬멧 + 챙 + 띠)
    const g = new THREE.Group(), kh = '#d8c99d';
    g.add(am(new THREE.SphereGeometry(0.32, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), kh, 0, 0.1, 0, null, [1.02, 1.0, 1.1]));
    g.add(am(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 28, 1, true), '#7a5a35', 0, 0.13, 0, null, [1.02, 1, 1.1]));
    g.add(am(new THREE.CylinderGeometry(0.43, 0.45, 0.02, 32), kh, 0, 0.1, 0, [0.0, 0, 0], [1, 1, 1.12]));
    g.add(am(new THREE.SphereGeometry(0.03, 8, 6), '#7a5a35', 0, 0.42, 0));
    g.position.y = HEAD_Y + 0.08; g.rotation.x = -0.1; attachAcc('head', g); return true;
  },
  magnifier() { // 오른손에 든 돋보기
    const g = new THREE.Group();
    g.add(am(new THREE.CylinderGeometry(0.014, 0.016, 0.13, 8), '#6b4a2a', 0, 0, 0));
    const lens = new THREE.Group(); lens.position.set(0, 0.12, 0);
    lens.add(am(new THREE.TorusGeometry(0.055, 0.012, 8, 20), '#d9ad4b'));
    lens.add(am(new THREE.CircleGeometry(0.055, 20), '#bfe3f5', 0, 0, 0, null, null, { transparent: true, opacity: 0.55, roughness: 0.1 }));
    g.add(lens);
    g.position.set(-0.212, 0.42, 0.04); g.rotation.set(0.5, 0, 0); attachAcc('handR', g); return false;
  },
  cape() { // 등 뒤 모자이크 망토(어깨에서 무릎 위까지, 가방을 덮어요)
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128; const c2 = cv.getContext('2d');
    const pal = ['#2a4fa8', '#3c7dd9', '#e4b94a', '#c8424a', '#2f9e8f', '#7a4fb0', '#f0d27a', '#1f3577'];
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    c2.fillStyle = '#e4b94a'; c2.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 8) { c2.fillStyle = pal[Math.floor(rnd() * pal.length)]; c2.fillRect(x + 1, y + 1, 6, 6); }
    c2.fillStyle = '#e4b94a'; c2.fillRect(0, 120, 128, 8);
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.magFilter = THREE.NearestFilter; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(1.4, 0.8);
    const g = new THREE.Group();
    const geo = new THREE.CylinderGeometry(0.27, 0.37, 0.5, 28, 4, true, Math.PI * 0.5, Math.PI);
    { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i); p.setZ(i, z * (1.05 + (0.26 - y) * 0.25)); } geo.computeVertexNormals(); }
    const cape = new THREE.Mesh(geo, accMat('#ffffff', { map: tx })); cape.position.set(0, 0.6, -0.06); g.add(cape);
    g.add(am(new THREE.TorusGeometry(0.115, 0.022, 8, 24), '#e4b94a', 0, 0.85, -0.01, [Math.PI / 2 - 0.15, 0, 0], [1.2, 1, 1]));
    g.add(am(new THREE.SphereGeometry(0.028, 10, 8), '#c8424a', 0.11, 0.84, 0.08));
    g.add(am(new THREE.SphereGeometry(0.028, 10, 8), '#c8424a', -0.11, 0.84, 0.08));
    attachAcc('spine', g); return false;
  },
  crown() { // 작은 금관
    const g = new THREE.Group(), gold = '#e7c55a';
    g.add(am(new THREE.CylinderGeometry(0.15, 0.14, 0.07, 24, 1, true), gold, 0, 0, 0, null, null, { metalness: 0.4, roughness: 0.35 }));
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      g.add(am(new THREE.ConeGeometry(0.03, 0.09, 4), gold, Math.sin(a) * 0.145, 0.07, Math.cos(a) * 0.145, null, null, { metalness: 0.4, roughness: 0.35 }));
      g.add(am(new THREE.SphereGeometry(0.018, 8, 6), k % 2 ? '#d8343f' : '#2f8fd9', Math.sin(a) * 0.152, 0.0, Math.cos(a) * 0.152));
    }
    g.position.set(0, HEAD_Y + 0.3, -0.02); g.rotation.x = -0.15; attachAcc('head', g); return true;
  },
  sailorHat() { // 흰 선원 모자(남색 띠)
    const g = new THREE.Group();
    g.add(am(new THREE.CylinderGeometry(0.29, 0.31, 0.13, 26), '#ffffff', 0, 0.06, 0));
    g.add(am(new THREE.CylinderGeometry(0.315, 0.315, 0.05, 26, 1, true), '#24407a', 0, 0.02, 0));
    g.add(am(new THREE.TorusGeometry(0.31, 0.035, 8, 30), '#ffffff', 0, 0.13, 0, [Math.PI / 2, 0, 0]));
    g.add(am(new THREE.CircleGeometry(0.29, 26), '#ffffff', 0, 0.125, 0, [-Math.PI / 2, 0, 0]));
    g.position.y = HEAD_Y + 0.2; g.rotation.set(-0.1, 0, 0.12); attachAcc('head', g); return true;
  },
  beret() { // 빨간 베레모(옆으로 살짝 기울여요)
    const g = new THREE.Group();
    g.add(am(new THREE.SphereGeometry(0.33, 24, 12), '#c0392b', 0, 0, 0, null, [1.0, 0.32, 1.0]));
    g.add(am(new THREE.CylinderGeometry(0.012, 0.012, 0.05, 6), '#8f2a20', 0, 0.11, 0));
    g.position.y = HEAD_Y + 0.27; g.rotation.set(-0.12, 0, 0.22); attachAcc('head', g); return true;
  }
};
// 받침에 따라 조사를 골라요(으로/로는 ㄹ 받침도 '로')
const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1) - 0xac00; const j = c >= 0 && c < 11172 ? c % 28 : 0; return j && !(a === '으로' && j === 8) ? a : b; };
const setCount = (st) => st.lms.filter((l) => save.lms[l]).length;
const outfitUnlocked = (id) => id === 'school' || LM_SETS.some((s) => s.outfit === id && s.lms.every((l) => save.lms[l]));
function wearOutfit(id, quiet) {
  const o = OUTFITS.find((x) => x.id === id) || OUTFITS[0];
  save.outfit = o.id; if (!quiet) persist();
  if (!heroRoot) return o;
  const cols = {}; for (const [role, c] of Object.entries(o.colors)) cols[MAT_ROLE[role]] = c;
  for (const [name, m] of Object.entries(heroMats)) { if (cols[name]) m.color.set(cols[name]); else m.color.copy(m.userData.c0); }
  if (plaidMat && plaidSrc) { plaidMat.map = o.plaid ? plaidTex(o.plaid) : plaidSrc; plaidMat.needsUpdate = true; }
  for (const a of accNow) a.removeFromParent(); accNow = [];
  let hat = false; for (const k of o.acc || []) hat = OUTFIT_ACC[k]() || hat;
  if (heroBones.sprout) heroBones.sprout.scale.setScalar(hat ? 0.001 : 1); // 모자를 쓰면 머리 위 새싹은 숨겨요
  return o;
}
// 배: 뾰족한 뱃머리와 둥근 선체의 작은 돛단배(빨간 아랫배·흰 뱃전·나무 갑판·삼각 돛·깃발·구명 튜브)
const boat = new THREE.Group(); boat.visible = false; player.add(boat);
{
  const side2 = (color) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  const addMesh = (tris, color) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, side2(color)); m.castShadow = true; m.receiveShadow = true; boat.add(m); return m;
  };
  // 선체 단면: [z(앞이 +), 반폭, 뱃전 높이, 용골 깊이] — 고물(뒤)은 평평한 판, 이물(앞)은 한 점으로 모여 위로 솟아요
  const ST = [[-0.92, 0.4, 0.34, -0.06], [-0.6, 0.5, 0.32, -0.15], [-0.15, 0.54, 0.31, -0.19], [0.3, 0.5, 0.33, -0.18], [0.68, 0.36, 0.39, -0.13], [0.95, 0.17, 0.46, -0.05], [1.14, 0, 0.55, 0.1]];
  const KX = [1, 0.97, 0.78, 0.42, 0], KY = [0, 0.34, 0.72, 0.94, 1]; // 뱃전 → 용골 단면(둥근 배 바닥)
  const DECK = 0.15, TH = 0.05;
  const ring = ST.map(([z, w, top, keel]) => {
    const o = []; for (let k = 0; k < KX.length; k++) o.push([w * KX[k], top + (keel - top) * KY[k], z]);
    const iw = Math.max(0, w - TH);
    return { o, i0: [iw, top, z], i1: [iw * 0.96, DECK, z], z, w };
  });
  const mx = (p, s) => [p[0] * s, p[1], p[2]];
  const quad = (arr, a, b, c, d) => arr.push(...a, ...b, ...c, ...a, ...c, ...d);
  const red = [], white = [], wood = [], deck = [];
  for (let n = 0; n < ring.length - 1; n++) {
    const A = ring[n], B = ring[n + 1];
    for (const s of [1, -1]) {
      for (let k = 0; k < KX.length - 1; k++) quad(k === 0 ? white : red, mx(A.o[k], s), mx(B.o[k], s), mx(B.o[k + 1], s), mx(A.o[k + 1], s));
      quad(wood, mx(A.o[0], s), mx(B.o[0], s), mx(B.i0, s), mx(A.i0, s));   // 뱃전 윗면
      quad(white, mx(A.i0, s), mx(B.i0, s), mx(B.i1, s), mx(A.i1, s));      // 안쪽 벽
    }
    quad(deck, mx(A.i1, 1), mx(B.i1, 1), mx(B.i1, -1), mx(A.i1, -1));       // 갑판
  }
  // 위 띠(k=0)는 흰색, 그 아래는 빨간색으로 칠해요
  // 고물 판(평평한 뒷면): U자 모양 다각형을 삼각형으로 나눠요
  {
    const R0 = ring[0], pts = [mx(R0.i1, -1), mx(R0.i0, -1)];
    for (let k = 0; k < KX.length; k++) pts.push(mx(R0.o[k], -1));
    for (let k = KX.length - 2; k >= 0; k--) pts.push(mx(R0.o[k], 1));
    pts.push(mx(R0.i0, 1), mx(R0.i1, 1));
    const v2 = pts.map((p) => new THREE.Vector2(p[0], p[1]));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v2, [])) wood.push(...pts[a], ...pts[b], ...pts[c]);
  }
  addMesh(red, '#d6503e'); addMesh(white, '#fbf3e4'); addMesh(wood, '#9c5b34'); addMesh(deck, '#d9a66b');
  // 갑판 널빤지 줄눈
  for (const x of [-0.24, 0, 0.24]) part(boat, G.box(0.012, 0.004, 1.55), '#b98552', x, DECK + 0.003, 0.02);
  // 이물 끝의 둥근 손잡이와 고물의 작은 키(방향타)
  part(boat, G.ball(0.045, 0), '#9c5b34', 0, 0.57, 1.14);
  part(boat, G.box(0.04, 0.34, 0.16), '#9c5b34', 0, 0.02, -0.99);
  part(boat, G.box(0.03, 0.03, 0.32), '#6b4f3a', 0, 0.38, -0.84, { r: [-0.35, 0, 0] });
  // 돛대(캐릭터 바로 뒤), 붐, 삼각 돛, 꼭대기 깃발
  // 돛과 붐은 바람을 받아 한쪽으로 비스듬히 펼쳐져 있어, 뒤에서 봐도 돛 면이 보여요
  const MZ = -0.42, MH = 2.15, rig = new THREE.Group(); rig.position.z = MZ; rig.rotation.y = 0.8; boat.add(rig);
  part(boat, G.cyl(0.035, 0.045, MH - DECK, 6), '#7a5a3c', 0, (MH + DECK) / 2, MZ);
  part(rig, G.cyl(0.03, 0.03, 0.72, 6), '#7a5a3c', 0, 0.72, -0.36, { r: [Math.PI / 2, 0, 0] });
  {
    // 바람을 받아 살짝 부푼 삼각 돛(가운데 줄이 옆으로 볼록)
    const H0 = 0.76, H1 = MH - 0.08, L = 0.68, rows = 4, t = [];
    const P = (u, v) => { const y = H0 + (H1 - H0) * v, z = -0.04 - L * u * (1 - v); return [0.12 * Math.sin(Math.PI * u) * (1 - v) * 1.0, y, z]; };
    for (let r = 0; r < rows; r++) {
      const v0 = r / rows, v1 = (r + 1) / rows, n0 = rows - r, n1 = rows - r - 1;
      for (let c = 0; c < n0; c++) {
        const a = P(c / n0, v0), b = P((c + 1) / n0, v0), d = n1 > 0 ? P(Math.min(c, n1) / Math.max(n1, 1), v1) : P(0, 1);
        t.push(...a, ...b, ...d);
        if (c < n1) { const e = P((c + 1) / n1, v1); t.push(...b, ...e, ...d); }
      }
    }
    rig.add(addMesh(t, '#fffaf0'));
    // 돛의 색 띠
    const s = []; for (let c = 0; c < 4; c++) { const a = P(c / 4, 0.0), b = P((c + 1) / 4, 0.0), a2 = P(c / 4, 0.12 * 1), b2 = P((c + 1) / 4, 0.12); s.push(...[a[0] + 0.004, a[1], a[2]], ...[b[0] + 0.004, b[1], b[2]], ...[b2[0] + 0.004, b2[1], b2[2]], ...[a[0] + 0.004, a[1], a[2]], ...[b2[0] + 0.004, b2[1], b2[2]], ...[a2[0] + 0.004, a2[1], a2[2]]); }
    rig.add(addMesh(s, '#ee6c92'));
  }
  part(boat, T(new THREE.ConeGeometry(0.11, 0.34, 3), 0, -0.17, 0, 0.15, 1, 1, 0, 0, 0), '#f7dc5c', 0, MH + 0.02, MZ - 0.02, { r: [Math.PI / 2, 0, 0] });
  // 뱃전에 건 구명 튜브(양옆)
  for (const s of [1, -1]) {
    const ringG = new THREE.Group(); ringG.position.set(0.545 * s, 0.2, -0.45); ringG.rotation.set(0, Math.PI / 2, 0.12 * s);
    const tor = new THREE.TorusGeometry(0.11, 0.035, 6, 12);
    const tm = new THREE.Mesh(tor, toon('#fbf3e4')); ringG.add(tm);
    for (let k = 0; k < 4; k++) { const seg = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.037, 6, 3, Math.PI / 6), toon('#e04848')); seg.rotation.z = k * Math.PI / 2 - Math.PI / 12; ringG.add(seg); }
    boat.add(ringG);
  }
}
// 비행기: 둥근 동체의 만화풍 여객기(흰 몸통·파란 꼬리날개·뒤로 젖힌 날개·엔진 두 개·바퀴). 앞이 +z, 바퀴 바닥이 y = 0
function makeJet() {
  const g = new THREE.Group(), BODY = '#fbf7ee', WING = '#dfe5ec', TAIL = '#3485c1', ACC = '#f7dc5c', DARK = '#2f3b4c', WIN = '#5b8fc0';
  const L = 3.1, CY = 0.52;
  // 동체: 꼬리는 가늘게 위로, 기수는 둥글게
  const prof = [[0.02, 0], [0.12, 0.08], [0.22, 0.35], [0.31, 0.75], [0.36, 1.2], [0.37, 2.3], [0.35, 2.62], [0.3, 2.84], [0.22, 2.98], [0.11, 3.07], [0.001, 3.1]];
  const fus = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 16); fus.rotateX(Math.PI / 2); fus.translate(0, 0, -L / 2);
  { const p = fus.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i); if (z < -0.6) p.setY(i, p.getY(i) + Math.pow((-0.6 - z) / 0.95, 2) * 0.2); } fus.computeVertexNormals(); } // 꼬리 쪽이 살짝 들려요
  part(g, fus, BODY, 0, CY, 0);
  // 배 아래 회색 띠와 옆 창문 줄, 조종석 창
  part(g, G.box(0.42, 0.06, 1.7), '#cfd6de', 0, CY - 0.33, 0.1);
  for (const s of [1, -1]) {
    for (let k = 0; k < 9; k++) part(g, G.box(0.02, 0.07, 0.08), WIN, s * 0.36, CY + 0.1, -0.85 + k * 0.22, { r: [0, 0, 0] });
    part(g, G.box(0.05, 0.05, 1.9), TAIL, s * 0.355, CY - 0.06, 0.05); // 몸통 옆 파란 줄
    part(g, G.box(0.12, 0.08, 0.14), DARK, s * 0.17, CY + 0.17, 1.33, { r: [0.5, s * 0.5, 0] });
  }
  // 주날개: 뒤로 젖힌 사다리꼴 판(오른쪽을 만들고 왼쪽은 거울로 뒤집어요) + 위로 꺾인 날개 끝(노란색)
  const flat = (pts, depth) => { const sh = new THREE.Shape(); sh.moveTo(...pts[0]); for (const q of pts.slice(1)) sh.lineTo(...q); sh.closePath(); return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false }); };
  const wingG = flat([[0, 0.48], [1.5, -0.22], [1.5, -0.5], [0, -0.45]], 0.06); wingG.rotateX(Math.PI / 2); // 모양의 y가 앞뒤(+z)가 돼요
  const tipG = flat([[0.18, 0], [0.3, 0], [0.12, 0.34], [0, 0.34]], 0.03); tipG.rotateY(-Math.PI / 2);
  for (const s of [1, -1]) {
    part(g, wingG, WING, 0, CY - 0.1, 0.05, { r: [0, 0, s * 0.08], s: [s, 1, 1] });
    part(g, tipG, ACC, 1.47 * s, CY - 0.1 + 0.12, -0.45 + 0.05, { s: [s, 1, 1] });
    // 엔진(날개 아래)과 앞의 흡입구
    part(g, G.cyl(0.15, 0.12, 0.55, 12), '#c9d0d8', 0.62 * s, CY - 0.33, 0.45, { r: [Math.PI / 2, 0, 0] });
    part(g, G.cyl(0.11, 0.11, 0.02, 12), DARK, 0.62 * s, CY - 0.33, 0.73, { r: [Math.PI / 2, 0, 0] });
    part(g, G.box(0.04, 0.14, 0.3), WING, 0.62 * s, CY - 0.2, 0.4);
  }
  // 꼬리날개: 세로(파란색, 노란 동그라미)와 가로 수평꼬리
  const finG = flat([[0, 0], [0.62, 0], [0.05, 0.85], [-0.22, 0.85]], 0.05); finG.rotateY(-Math.PI / 2); finG.translate(0.025, 0, 0);
  part(g, finG, TAIL, 0, CY + 0.22, -1.5);
  for (const s of [1, -1]) part(g, G.cyl(0.12, 0.12, 0.01, 12), ACC, s * 0.03, CY + 0.66, -1.5, { r: [0, 0, Math.PI / 2] });
  const stabG = flat([[0, 0.25], [0.62, -0.08], [0.62, -0.24], [0, -0.17]], 0.04); stabG.rotateX(Math.PI / 2);
  for (const s of [1, -1]) part(g, stabG, TAIL, 0, CY + 0.2, -1.28, { s: [s, 1, 1] });
  // 바퀴(앞 하나, 뒤 둘)
  for (const [x, z] of [[0, 1.0], [0.28, -0.05], [-0.28, -0.05]]) { part(g, G.cyl(0.02, 0.02, 0.22, 5), '#9aa3ad', x, 0.2, z); part(g, G.cyl(0.08, 0.08, 0.07, 10), DARK, x, 0.08, z, { r: [0, 0, Math.PI / 2] }); }
  return g;
}
const jet = makeJet(); jet.visible = false; player.add(jet);

// 장식 애니메이션
const anims = [];
const UP = new THREE.Vector3(0, 1, 0);
function placeOnGlobe(obj, lat, lon, lift = 0, yaw = 0) {
  const d = llDir(lat, lon, new THREE.Vector3());
  const h = Math.max(0, hDir(d));
  obj.position.copy(d).multiplyScalar(R + h + lift);
  obj.quaternion.setFromUnitVectors(UP, d).multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw));
  return d;
}
// 독도: 바다에서 솟은 작은 바위섬 두 개(서도가 조금 더 높아요)와 둘레의 작은 바위. 울릉도보다 훨씬 작게 그려요
for (const q of ROCKY_ISLES) {
  const g = new THREE.Group();
  part(g, G.cone(0.34, 1.0, 6), '#868890', -0.3, 0.4, 0.05); part(g, G.dode(0.16), '#9c9ea5', -0.42, 0.05, 0.25);
  part(g, G.cone(0.28, 0.75, 6), '#7f8188', 0.32, 0.27, -0.08); part(g, G.dode(0.12), '#8b8d94', 0.5, 0.04, 0.18);
  for (const [x, z, r] of [[0.02, 0.4, 0.07], [-0.7, -0.2, 0.08], [0.75, -0.35, 0.06]]) part(g, G.dode(r), '#9c9ea5', x, 0.02, z);
  placeOnGlobe(g, q.lat, q.lon, -0.05, 0.4); scene.add(g);
}
// ---------------------------------------------------------------- 세계 주요 지형: 이름, 활화산, 최고봉 깃발, 사막 지형물
const tmpVg = new THREE.Vector3();
function geoDist(lat, lon, la, lo) { const k = Math.cos(lat * DEG); return Math.hypot(lat - la, (lon - lo) * k); }
function inLine(lat, lon, line, w) {
  const k = Math.cos(lat * DEG);
  for (let i = 0; i < line.length - 1; i++) {
    const [ay, ax] = line[i], [by, bx] = line[i + 1];
    const px = lon * k, qx = ax * k, rx = bx * k, dx = rx - qx, dy = by - ay;
    const t = clamp(((px - qx) * dx + (lat - ay) * dy) / (dx * dx + dy * dy), 0, 1);
    if (Math.hypot(px - (qx + t * dx), lat - (ay + t * dy)) <= w) return true;
  }
  return false;
}
function inPoly(lat, lon, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i], [yj, xj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const inGeo = (lat, lon, g) => (g.line ? inLine(lat, lon, g.line, g.w) : g.poly ? inPoly(lat, lon, g.poly) : Math.hypot((lat - g.ell[0]) / g.ell[2], (lon - g.ell[1]) / g.ell[3]) <= 1);
const lakeAt = (lat, lon) => GEO_LAKES.find((g) => inGeo(lat, lon, g));
// 지금 있는 곳의 지형 이름 (가까운 화산·최고봉 → 호수 → 사막 → 산맥 → 고원)
function geoNameAt(lat, lon) {
  for (const l of HUMAN_LANDMARKS) if (save.lms[l.id] && geoDist(lat, lon, l.lat, l.lon) < 0.35) return { icon: l.id, text: l.name }; // 발견한 랜드마크만 이름을 보여 줘요
  const hp = hwPlaceAt(lat, lon); if (hp) return hp;
  for (const v of GEO_VOLCANOES) if (geoDist(lat, lon, v.lat, v.lon) < 0.45) return `🌋 ${v.name}(활화산)`;
  for (const p of GEO_PEAKS) if (geoDist(lat, lon, p.lat, p.lon) < 0.45) return `🚩 ${p.name} ${p.h.toLocaleString('ko-KR')}m(${p.of})`;
  const lk = lakeAt(lat, lon); if (lk) return `💧 ${lk.name}`;
  const rv = riverNear(lat, lon, 0.12); if (rv) return `🏞️ ${rv.n}`;
  const ds = GEO_DESERTS.find((g) => inGeo(lat, lon, g)); if (ds) return `🏜️ ${ds.name}`;
  const rg = GEO_RANGES.find((g) => inGeo(lat, lon, g)); if (rg) return `⛰️ ${rg.name}`;
  const pl = GEO_PLATEAUS.find((g) => inGeo(lat, lon, g)); if (pl) return `🗻 ${pl.name}`;
  return '';
}
// 이름표
// 랜드마크 아이콘(LM_ICONS)을 그린 캔버스: 'h' 층은 뚫어서 배경이 비쳐 보여요
function lmIconCanvas(id, px, color) {
  const cv = document.createElement('canvas'); cv.width = cv.height = px; const g = cv.getContext('2d');
  g.scale(px / 24, px / 24);
  for (const [m, d] of LM_ICONS[id] || []) { g.globalCompositeOperation = m === 'h' ? 'destination-out' : 'source-over'; g.fillStyle = color; g.fill(new Path2D(d)); }
  return cv;
}
const lmIconURLs = {};
const lmIconHTML = (id, cls = 'lmi') => LM_ICONS[id] ? `<img class="${cls}" alt="" src="${lmIconURLs[id] || (lmIconURLs[id] = lmIconCanvas(id, 96, '#2f4f7a').toDataURL())}">` : '';
function makeTag(text, bg = '#fff8e7', ink = '#5b4636', icon) {
  const cv = document.createElement('canvas'); const g = cv.getContext('2d');
  const font = '40px Jua, "Gowun Dodum", sans-serif', iw = icon ? 50 : 0;
  g.font = font; const w = Math.ceil(g.measureText(text).width) + 44 + iw; cv.width = w; cv.height = 76;
  g.font = font; g.fillStyle = bg; g.strokeStyle = ink; g.lineWidth = 4;
  g.beginPath(); g.roundRect(3, 4, w - 6, 66, 30); g.fill(); g.stroke();
  if (icon) g.drawImage(lmIconCanvas(icon, 46, ink), 18, 15);
  g.fillStyle = ink; g.textBaseline = 'middle'; g.fillText(text, 22 + iw, 39);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false })); sp.scale.set((w / 76) * 0.9, 0.9, 1); sp.renderOrder = 5; sp.layers.set(1); // 이름표는 화면 효과(흐림 등)를 받지 않게 따로 그려요
  return sp;
}
// 화산 연기: 부드러운 연기 뭉치가 피어올라 번지고 옅어지며 바람에 흘러가요. 모든 화산이 같은 재질(뭉치 번호마다 하나)을 나눠 써요
const SMOKE_N = 9;
const smokeMats = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
  for (let i = 0; i < 26; i++) {
    const a = hash(i, 3) * 6.28, d = Math.sqrt(hash(i, 5)) * 30, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = 16 + hash(i, 8) * 16, k = Math.round(232 - (y - 34) * 0.95);
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${k},${k - 3},${k - 7},.5)`); gr.addColorStop(1, `rgba(${k},${k - 3},${k - 7},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace;
  return Array.from({ length: SMOKE_N }, (_, i) => new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, rotation: i * 2.4 }));
})();
const smokes = [];
function addSmoke(g, y, size, wind = 0.6) {
  const ps = smokeMats.map((m) => { const s = new THREE.Sprite(m); g.add(s); return s; });
  smokes.push({ g, y, size, wx: Math.cos(wind), wz: Math.sin(wind), ps });
}
anims.push((t) => {
  updateCones(t);
  const f = (i) => (t * 0.07 + i / SMOKE_N) % 1;
  smokeMats.forEach((m, i) => { const q = f(i); m.opacity = 0.8 * smooth(0, 0.12, q) * (1 - smooth(0.4, 1, q)); m.rotation = i * 2.4 + q * 0.7; });
  for (const s of smokes) {
    if (!globeView && s.g.position.distanceToSquared(player.position) > 160 * 160) continue;   // 안개 너머 먼 화산은 쉬어요
    s.ps.forEach((p, i) => { const q = f(i), w = q * q * 1.5 + Math.sin(i * 2.7 + q * 3) * 0.16 * q; p.position.set(s.wx * w * s.size, s.y + q * 3 * s.size, s.wz * w * s.size); p.scale.setScalar((0.5 + q * 1.9) * s.size); });
  }
});
const geoTags = [];
for (const v of GEO_VOLCANOES) {
  if (v.hw) continue;
  const g = new THREE.Group(), d = llDir(v.lat, v.lon, new THREE.Vector3());
  g.position.copy(d).multiplyScalar(R + v.top); g.quaternion.setFromUnitVectors(UP, d); scene.add(g);
  addSmoke(g, -0.1, 1, hash(v.lat, v.lon) * 6.28);
  const tag = makeTag(`🌋 ${v.name}`, '#ffe6d6', '#8a3a1c'); tag.position.y = 3.4; g.add(tag); geoTags.push(tag);
}
// 하와이: 킬라우에아 칼데라의 용암 호수와 바다로 흘러드는 용암, 이름표
(function () {
  const U = (la, lo) => { const [a, b] = hwMove(la, lo), d = llDir(a, b, new THREE.Vector3()); return { d, h: meshH(a, b) }; };
  const stand = (la, lo, dy = 0) => { const { d, h } = U(la, lo), g = new THREE.Group(); g.position.copy(d).multiplyScalar(R + h + dy); g.quaternion.setFromUnitVectors(UP, d); scene.add(g); return g; };
  const label = (la, lo, text, y = 1.5, bg, ink) => { const g = stand(la, lo), t = makeTag(text, bg, ink); t.position.y = y; t.scale.multiplyScalar(0.8); g.add(t); geoTags.push(t); return g; };
  const lake = stand(19.406, -155.283, 0.02); { const pg = new THREE.CircleGeometry(0.2, 24); pg.rotateX(-Math.PI / 2); pg.translate(0, 0.02, 0); const pp = pg.attributes.position, aq = []; for (let i = 0; i < pp.count; i++) aq.push(pp.getX(i), pp.getZ(i), 1); pg.setAttribute('aQ', new THREE.Float32BufferAttribute(aq, 3)); lake.add(new THREE.Mesh(pg, lavaFlatMat)); }
  addSmoke(lake, 0.1, 0.42, Math.PI * 1.15);   // 연기는 무역풍을 따라 남서쪽으로
  // 땅 면에 붙여 흐르는 용암 줄기(칼데라 남동쪽 비탈 → 바다)
  const aQ = [], line = [[19.385, -155.262], [19.36, -155.225], [19.345, -155.18], [19.325, -155.13], [19.30, -155.10], [19.285, -155.075]], pos = [], P3 = [];
  for (let i = 0; i < line.length - 1; i++) for (let q = 0; q < 14; q++) { const f = q / 14, s = Math.sin((i + f) * 4) * 0.006; P3.push([line[i][0] + (line[i + 1][0] - line[i][0]) * f + s, line[i][1] + (line[i + 1][1] - line[i][1]) * f + s]); }
  const edge = (p, q, s) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, at = (w) => U(p[0] - ((q[1] - p[1]) / L) * w, p[1] + ((q[0] - p[0]) / L) * w), { d, h } = at(0.014 * s); return d.multiplyScalar(R + Math.max(0.02, h, at(0.007 * s).h, at(0).h - 0.01) + 0.05); };
  for (let i = 0; i < P3.length - 2; i++) { const a = edge(P3[i], P3[i + 1], 1), b = edge(P3[i], P3[i + 1], -1), c = edge(P3[i + 1], P3[i + 2], 1), d = edge(P3[i + 1], P3[i + 2], -1); for (const v of [a, b, c, c, b, d]) pos.push(v.x, v.y, v.z); const s0 = i * 0.05, s1 = s0 + 0.05; aQ.push(s0, 1, 0, s0, -1, 0, s1, 1, 0, s1, 1, 0, s0, -1, 0, s1, -1, 0); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lg.setAttribute('aQ', new THREE.Float32BufferAttribute(aQ, 3)); lg.computeVertexNormals();
  scene.add(new THREE.Mesh(lg, lavaFlatMat));
  anims.push(() => { hwSnow.visible = SEA.m >= 11 || SEA.m < 3; });
  label(19.406, -155.283, '킬라우에아 화산', 1.7, '#ffe6d6', '#8a3a1c'); label(19.475, -155.608, '마우나로아산 4,169m', 1.1, '#ffe6d6', '#8a3a1c');
})();
// 최고봉: 정상(둘레에서 가장 높은 곳)에 깃발을 꽂아요
const flagMat = new THREE.MeshStandardMaterial({ color: '#e63946', side: THREE.DoubleSide, roughness: 0.8, flatShading: true });
for (const pk of GEO_PEAKS) {
  let best = -1e9, bl = pk.lat, bo = pk.lon;
  const k = Math.max(0.2, Math.cos(pk.lat * DEG));
  for (let dy = -0.4; dy <= 0.4001; dy += 0.05) for (let dx = -0.4; dx <= 0.4001; dx += 0.05) {
    const la = pk.lat + dy, lo = pk.lon + dx / k, h = meshH(la, lo);
    if (h > best) { best = h; bl = la; bo = lo; }
  }
  const g = new THREE.Group();
  part(g, G.cyl(0.035, 0.04, 1.7, 6), '#e9e4da', 0, 0.85, 0);
  for (const [x, z, r] of [[0.15, 0.1, 0.18], [-0.14, 0.05, 0.15], [0, -0.15, 0.14]]) part(g, G.dode(r), '#9a9ca4', x, 0.08, z);
  const fg = new THREE.PlaneGeometry(0.85, 0.52, 8, 1); fg.translate(0.425, 0, 0);
  const flag = new THREE.Mesh(fg, flagMat); flag.position.set(0.03, 1.42, 0); flag.castShadow = true; g.add(flag);
  const base = fg.attributes.position.array.slice();
  anims.push((t) => { const p = fg.attributes.position; for (let i = 0; i < p.count; i++) { const x = base[i * 3]; p.setZ(i, Math.sin(x * 7 - t * 7 + pk.lon) * 0.09 * x); } p.needsUpdate = true; });
  g.scale.setScalar(pk.hw || pk.cone === 'baekdu' ? 0.6 : pk.cone || jejuNear(pk.lat, pk.lon) ? 0.8 : 1.25);   // 한라산은 섬이 작아서, 백두산·후지산은 산 모양이 잘 보이게 깃발도 작게
  // 그려진 산꼭대기 면에 딱 붙여 세워요(조금 파묻어 떠 보이지 않게)
  const fd = llDir(bl, bo, new THREE.Vector3());
  g.position.copy(fd).multiplyScalar(R + best - 0.12); g.quaternion.setFromUnitVectors(UP, fd); scene.add(g);
  const tag = makeTag(`🚩 ${pk.name} ${pk.h.toLocaleString('ko-KR')}m`); tag.position.y = 2.7; g.add(tag); geoTags.push(tag);
}
// 사막 지형물: 바람이 만든 모래 언덕(사구)과, 모래바람에 아래쪽이 깎인 버섯바위
(function () {
  // 바르한: 바람이 불어오는 쪽(-x)은 완만하고, 반대쪽은 가파른 미끄럼면이 있는 초승달 모양 사구. 양 끝 뿔이 바람 방향(+x)으로 뻗어요
  // 매끄러운 바르한: 촘촘한 격자에 부드러운 높이 곡선을 주고, 면을 매끈하게 칠해요
  const dune = (c1, c2) => {
    const n = 44, geo = new THREE.PlaneGeometry(3, 3, n, n); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position, col = new Float32Array(p.count * 3), ca = new THREE.Color(c1), cb = new THREE.Color(c2), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const dOut = Math.hypot(x / 1.2, z / 1.25), dIn = Math.hypot((x - 0.55) / 0.95, z / 0.95);
      const body = Math.min(1 - dOut, (dIn - 1) * 1.6);
      // 가장자리에서 땅속으로 부드럽게 이어져 테두리가 들쭉날쭉하지 않아요
      const y = (0.56 * smooth(-0.12, 0.42, body) - 0.08 - (body < -0.12 ? (-body - 0.12) * 1.6 : 0)) * (1 - Math.max(0, x) * 0.25);
      p.setY(i, y);
      c.copy(cb).lerp(ca, smooth(0.0, 0.38, y));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.deleteAttribute('uv');
    geo.computeVertexNormals();
    return geo;
  };
  const DUNE = { sand: dune('#f3d698', '#e7c17c'), red: dune('#e6a868', '#d48f52') };
  const ROCK = merge([colored(T(G.cyl(0.11, 0.2, 0.6, 6), 0, 0.3, 0), '#b07246'), colored(T(G.dode(0.5), 0, 0.72, 0, 1.15, 0.5, 1.0), '#c98b5a')]);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
  const duneMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), sc = new THREE.Vector3();
  rngSeed = 2024;
  for (const ds of GEO_DESERTS) {
    let la0 = 90, la1 = -90, lo0 = 180, lo1 = -180;
    for (const [la, lo] of ds.poly) { la0 = Math.min(la0, la); la1 = Math.max(la1, la); lo0 = Math.min(lo0, lo); lo1 = Math.max(lo1, lo); }
    const area = (la1 - la0) * (lo1 - lo0) * Math.cos(((la0 + la1) / 2) * DEG);
    const wind = rnd() * Math.PI;
    for (const [kind, geo, n] of [['dune', ds.red ? DUNE.red : DUNE.sand, ds.sand ? Math.max(1, Math.round(area * 0.014 * ds.sand)) : 0], ['rock', ROCK, ds.rock ? Math.max(2, Math.round(area * 0.03 * ds.rock)) : 0]]) {
      if (n < 1) continue;
      const mats = [];
      for (let tries = 0; tries < n * 6 && mats.length < n; tries++) {
        const la = la0 + rnd() * (la1 - la0), lo = lo0 + rnd() * (lo1 - lo0);
        if (!inPoly(la, lo, ds.poly)) continue;
        const ci = cell(la, lo); if (!KC[ci] || ELEV[ci] > 120 || lmNear(la, lo)) continue;
        llDir(la, lo, d); const h = meshH(la, lo); if (h < 0.1) continue;
        q.setFromUnitVectors(up, d); q2.setFromAxisAngle(up, kind === 'dune' ? wind + (rnd() - 0.5) * 0.5 : rnd() * 6.28); q.multiply(q2);
        const s = kind === 'dune' ? 0.7 + rnd() * 0.5 : 0.9 + rnd() * 0.6;
        sc.set(s, kind === 'dune' ? s * (0.7 + rnd() * 0.6) : s, s);
        mats.push(m4.compose(d.clone().multiplyScalar(R + h - 0.06), q, sc).clone());
        if (kind === 'dune') (window.__dunes ||= []).push([la, lo]);
      }
      if (!mats.length) continue;
      const im = new THREE.InstancedMesh(geo, kind === 'dune' ? duneMat : mat, mats.length);
      mats.forEach((m, i) => im.setMatrixAt(i, m));
      im.computeBoundingSphere(); im.receiveShadow = true; im.castShadow = kind === 'rock' && !LOW;
      scene.add(im); treeMeshes.push(im);
    }
  }
})();

// ---------------------------------------------------------------- 대륙별 인문 랜드마크 모형
const LMB = (() => {
  const P = (g, geo, c, x = 0, y = 0, z = 0, o = {}) => part(g, geo, c, x, y, z, o);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (a, b, h, s = 10) => new THREE.CylinderGeometry(a, b, h, s);
  const cone = (r, h, s = 8) => new THREE.ConeGeometry(r, h, s), sph = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
  const dome = (r, s = 16) => new THREE.SphereGeometry(r, s, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const roof4 = (g, w, d, h, c, y) => P(g, T(cone(0.71, 1, 4), 0, 0, 0, w, h, d, Math.PI / 4), c, 0, y + h / 2, 0);
  const W = '#f6f3ea', GOLD = '#d9b13b';
  // 두 점 사이를 잇는 원기둥(팔·다리 관절용)
  const seg = (g, mat, a, b, r0, r1 = r0, sides = 8) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A); const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, d.length(), sides), typeof mat === 'string' ? toon(mat) : mat); m.position.copy(A).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); m.castShadow = true; g.add(m); return m; };
  const ball = (g, mat, p, r) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), typeof mat === 'string' ? toon(mat) : mat); m.position.set(...p); m.castShadow = true; g.add(m); return m; };
  // 둥근 줄무늬 무늬를 입힌 재질(성 바실리 대성당 돔 등)
  const stripeMat = (c1, c2, n, twist) => { const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128; const c = cv.getContext('2d'); c.fillStyle = c1; c.fillRect(0, 0, 128, 128); c.fillStyle = c2; for (let i = 0; i < n; i++) { c.beginPath(); const x0 = (i / n) * 128; c.moveTo(x0, 0); c.lineTo(x0 + 128 / n / 2, 0); c.lineTo(x0 + 128 / n / 2 + twist, 128); c.lineTo(x0 + twist, 128); c.fill(); c.beginPath(); c.moveTo(x0 - 128, 0); c.lineTo(x0 - 128 + 128 / n / 2, 0); c.lineTo(x0 - 128 + 128 / n / 2 + twist, 128); c.lineTo(x0 - 128 + twist, 128); c.fill(); } const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 }); };
  const PM = (g, geo, mat, x = 0, y = 0, z = 0, o = {}) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (o.r) m.rotation.set(o.r[0], o.r[1], o.r[2]); if (o.s) m.scale.set(o.s[0], o.s[1], o.s[2]); m.castShadow = true; g.add(m); return m; };
  // 계단식으로 쌓인 피라미드
  const stepPyr = (g, x, z, base, h, col, colD, n, capCol) => { for (let i = 0; i < n; i++) { const w = base * (1 - i / n), w2 = base * (1 - (i + 1) / n); P(g, cyl(w2 * 0.7071, w * 0.7071, h / n, 4), i % 2 ? col : colD, x, (i + 0.5) * h / n, z, { r: [0, Math.PI / 4, 0] }); } if (capCol) { const k = Math.floor(n * 0.78); for (let i = k; i < n; i++) { const w = base * (1 - i / n), w2 = base * (1 - (i + 1) / n); P(g, cyl(w2 * 0.7071 + 0.004, w * 0.7071 + 0.004, h / n, 4), capCol, x, (i + 0.5) * h / n, z, { r: [0, Math.PI / 4, 0] }); } } };
  // 양파 모양 돔: 아래가 불룩하고 위가 뾰족해요
  const onion = (r, h, segs = 14) => { const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; const rr = r * (t < 0.45 ? 0.82 + 0.18 * Math.sin((t / 0.45) * Math.PI / 2) * 1.1 : Math.cos(((t - 0.45) / 0.55) * Math.PI / 2) * 1.0); pts.push(new THREE.Vector2(Math.max(0.001, rr), t * h)); } return new THREE.LatheGeometry(pts, segs); };
  // 휘어진 조개껍데기(돛) 모양 면: 앞(+z)으로 기울어지며 뾰족해져요
  const shell = (Wd, Hh, Ld) => { const n = 10, pos = [], idx = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const sx = i / n * 2 - 1, t = j / n; pos.push(sx * Wd * Math.pow(1 - t, 0.85), Hh * Math.sin(t * Math.PI / 2), Ld * t * t - 0.25 * Wd * (1 - sx * sx) * Math.sin(Math.PI * t) * 0.6); } for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a2 = j * (n + 1) + i, b2 = a2 + n + 1; idx.push(a2, b2, a2 + 1, b2, b2 + 1, a2 + 1); } const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.setIndex(idx); gg.computeVertexNormals(); return gg; };
  const P2 = (g, geo, c, x, y, z, o) => { const m = P(g, geo, c, x, y, z, o); m.material = m.material.clone(); m.material.side = THREE.DoubleSide; m.material.emissive = new THREE.Color('#ffffff'); m.material.emissiveIntensity = 0.35; m.material.flatShading = false; return m; };
  return {
    gyeongbok(g) {
      // 근정전: 넓은 돌 기단(월대)과 붉은 난간·앞 계단, 붉은 기둥과 창살문, 초록 단청, 현판,
      // 처마 쪽은 완만하고 위로 갈수록 가팔라지는 진회색 기와 팔작지붕, 흰 용마루·내림마루, 살짝만 들린 추녀
      const RED = '#a8382e', DOOR = '#5f7d63', LAT = '#c9b894', TEAL = '#3e8f86', ROOFC = '#4b4e53', ROOFD = '#3c3f44', RIDGE = '#ece8df', STONE = '#d8c7a2', STONED = '#c7b58e';
      // 기단
      P(g, box(3.4, 0.42, 2.9), STONE, 0, 0.21, 0);
      for (let y = 0.07; y < 0.42; y += 0.09) P(g, box(3.42, 0.012, 2.92), STONED, 0, y, 0);
      const rail = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), a2 = -Math.atan2(z1 - z0, x1 - x0); P(g, box(L, 0.025, 0.03), RED, (x0 + x1) / 2, 0.58, (z0 + z1) / 2, { r: [0, a2, 0] }); P(g, box(L, 0.015, 0.02), RED, (x0 + x1) / 2, 0.5, (z0 + z1) / 2, { r: [0, a2, 0] }); const n = Math.round(L / 0.22); for (let i = 0; i <= n; i++) P(g, box(0.03, 0.17, 0.03), RED, x0 + (x1 - x0) * i / n, 0.5, z0 + (z1 - z0) * i / n); };
      const ex = 1.66, ez = 1.41;
      rail(-ex, -ez, ex, -ez); rail(-ex, -ez, -ex, ez); rail(ex, -ez, ex, ez); rail(-ex, ez, -0.48, ez); rail(0.48, ez, ex, ez);
      for (let i = 0; i < 6; i++) P(g, box(0.86, 0.07, 0.13), i % 2 ? STONE : STONED, 0, 0.035 + i * 0.07, 1.96 - i * 0.11);
      for (const sx of [-1, 1]) { P(g, box(0.08, 0.42, 0.7), STONED, sx * 0.47, 0.21, 1.72); P(g, box(0.03, 0.03, 0.78), RED, sx * 0.47, 0.52, 1.72, { r: [0.5, 0, 0] }); }
      // 지붕: 처마는 완만하고 위가 가파른 오목 곡면 + 추녀 끝이 살짝 들려요. 기와 골은 줄무늬 색으로
      const roof = (W, D, H, yb, lift) => {
        const n = 56, geo = new THREE.PlaneGeometry(2 * W, 2 * D, n, n); geo.rotateX(-Math.PI / 2);
        const pp = geo.attributes.position, col = new Float32Array(pp.count * 3), ca = new THREE.Color(ROOFC), cb = new THREE.Color(ROOFD), cw = new THREE.Color('#5a5d63');
        for (let i = 0; i < pp.count; i++) {
          const x = pp.getX(i), z = pp.getZ(i), dx = Math.max(0, W - Math.abs(x)), dz = Math.max(0, D - Math.abs(z)), d = Math.min(dx, dz), t = Math.min(1, d / D);
          const corner = Math.pow((Math.abs(x) / W) * (Math.abs(z) / D), 6), edge = Math.pow(1 - t, 5);
          pp.setY(i, H * Math.pow(t, 1.55) + lift * corner + lift * 0.18 * edge * (Math.pow(Math.abs(x) / W, 8) + Math.pow(Math.abs(z) / D, 8)));
          const front = dz <= dx, k = front ? x : z, stripe = Math.floor((k + 10) / 0.085) % 2;
          const c = t < 0.04 ? cw : stripe ? ca : cb; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.deleteAttribute('uv'); geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide })); m.position.y = yb; m.castShadow = true; g.add(m);
        const hy = (x, z) => { const d = Math.max(0, Math.min(W - Math.abs(x), D - Math.abs(z))), t = d / D; return yb + H * Math.pow(t, 1.55) + lift * Math.pow((Math.abs(x) / W) * (Math.abs(z) / D), 6); };
        // 용마루(흰색)와 양 끝의 작은 박공(팔작지붕)
        const rl = W - D;
        P(g, box(2 * rl + 0.12, 0.09, 0.1), RIDGE, 0, yb + H + 0.03, 0);
        for (const sx of [-1, 1]) { P(g, box(0.12, 0.13, 0.12), RIDGE, sx * (rl + 0.05), yb + H + 0.07, 0); P(g, T(new THREE.CylinderGeometry(0.01, D * 0.42, H * 0.55, 3), 0, 0, 0, 1, 1, 1, Math.PI / 2, 0, 0).rotateZ(0), '#d8cfc0', sx * (rl - 0.02), yb + H * 0.8, 0, { s: [0.12, 1, 1] }); }
        // 내림마루(추녀마루): 흰 줄이 곡면을 따라 귀퉁이로 내려가요
        for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          const pts = []; for (let i = 0; i <= 12; i++) { const u = i / 12, x = sx * (rl + (W - rl) * u * 0.995), z = sz * D * u * 0.995; pts.push(new THREE.Vector3(x, hy(x, z) + 0.035, z)); }
          P(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.03, 5), RIDGE);
          for (let k2 = 0; k2 < 3; k2++) { const v = pts[8 + k2]; P(g, box(0.035, 0.06, 0.035), '#8a8d93', v.x, v.y + 0.05, v.z); }
        }
      };
      // 아래층
      const y0 = 0.42, h1 = 0.62, w1 = 1.1, d1 = 0.78;
      const cols = [-1.1, -0.66, -0.22, 0.22, 0.66, 1.1];
      for (const x of cols) for (const z of [-d1, d1]) P(g, cyl(0.045, 0.05, h1, 8), RED, x, y0 + h1 / 2, z);
      for (const z of [-0.39, 0, 0.39]) for (const x of [-w1, w1]) P(g, cyl(0.045, 0.05, h1, 8), RED, x, y0 + h1 / 2, z);
      for (let i = 0; i < 5; i++) { const xc = (cols[i] + cols[i + 1]) / 2, open = i === 2;
        for (const z of [-d1, d1]) { if (open && z > 0) { P(g, box(0.36, 0.5, 0.02), '#efe6d2', xc, y0 + 0.27, z - 0.05); continue; }
          P(g, box(0.4, 0.5, 0.03), RED, xc, y0 + 0.27, z); for (const dx of [-0.1, 0.1]) { P(g, box(0.17, 0.44, 0.035), DOOR, xc + dx, y0 + 0.27, z); P(g, box(0.13, 0.32, 0.04), LAT, xc + dx, y0 + 0.31, z); } } }
      for (const sx of [-1, 1]) for (const z of [-0.2, 0.2, -0.58, 0.58]) { P(g, box(0.03, 0.5, 0.32), RED, sx * w1, y0 + 0.27, z); P(g, box(0.035, 0.32, 0.26), LAT, sx * w1, y0 + 0.31, z); }
      P(g, box(2 * w1 + 0.14, 0.09, 2 * d1 + 0.14), TEAL, 0, y0 + h1 - 0.04, 0);
      for (let i = 0; i < 16; i++) for (const z of [-d1 - 0.08, d1 + 0.08]) P(g, box(0.05, 0.06, 0.05), '#2f6e58', -1.12 + i * 0.15, y0 + h1 + 0.03, z);
      P(g, box(0.34, 0.1, 0.02), '#1f1f22', 0, y0 + h1 - 0.12, d1 + 0.04); P(g, box(0.24, 0.03, 0.025), '#d9b13b', 0, y0 + h1 - 0.12, d1 + 0.045);
      roof(1.62, 1.22, 0.36, y0 + h1 + 0.02, 0.08);
      // 위층
      const y1 = y0 + h1 + 0.3, h2 = 0.36, w2 = 0.78, d2 = 0.48;
      for (const x of [-0.78, -0.39, 0, 0.39, 0.78]) for (const z of [-d2, d2]) P(g, cyl(0.035, 0.04, h2, 8), RED, x, y1 + h2 / 2, z);
      P(g, box(2 * w2, h2 * 0.8, 2 * d2), RED, 0, y1 + h2 * 0.42, 0);
      for (let i = 0; i < 8; i++) for (const z of [-d2 - 0.005, d2 + 0.005]) P(g, box(0.15, 0.16, 0.02), LAT, -0.68 + i * 0.195, y1 + 0.18, z);
      P(g, box(2 * w2 + 0.12, 0.08, 2 * d2 + 0.12), TEAL, 0, y1 + h2 - 0.02, 0);
      P(g, box(0.42, 0.14, 0.02), '#1f1f22', 0, y1 + h2 - 0.04, d2 + 0.08); P(g, box(0.3, 0.04, 0.025), '#d9b13b', 0, y1 + h2 - 0.04, d2 + 0.085);
      roof(1.22, 0.86, 0.48, y1 + h2 + 0.02, 0.065);
    },
    forbidden(g) {
      // 자금성 태화전: 흰 대리석 3단 기단, 붉은 벽과 기둥, 노란 유리기와의 겹처마 우진각지붕(사방이 경사), 붉은 궁궐 담과 오문
      const RED = '#b8302a', YEL = '#e6b83a', YELD = '#c99a26', MAR = '#f1eee6', TEAL = '#2f7f86';
      const hip = (W, D, H, yb, lift) => {
        const n = 44, geo = new THREE.PlaneGeometry(2 * W, 2 * D, n, n); geo.rotateX(-Math.PI / 2);
        const pp = geo.attributes.position, col = new Float32Array(pp.count * 3), ca = new THREE.Color(YEL), cb = new THREE.Color(YELD);
        for (let i = 0; i < pp.count; i++) {
          const x = pp.getX(i), z = pp.getZ(i), dx = Math.max(0, W - Math.abs(x)), dz = Math.max(0, D - Math.abs(z)), t = Math.min(1, Math.min(dx, dz) / D);
          pp.setY(i, H * Math.pow(t, 1.3) + lift * Math.pow((Math.abs(x) / W) * (Math.abs(z) / D), 5));
          const c2 = Math.floor(((dz <= dx ? x : z) + 10) / 0.09) % 2 ? ca : cb; col[i * 3] = c2.r; col[i * 3 + 1] = c2.g; col[i * 3 + 2] = c2.b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.deleteAttribute('uv'); geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide })); m.position.y = yb; m.castShadow = true; g.add(m);
        if (W > D) { P(g, box(2 * (W - D) + 0.1, 0.08, 0.08), YELD, 0, yb + H + 0.03, 0); for (const sx of [-1, 1]) P(g, box(0.08, 0.16, 0.12), YELD, sx * (W - D + 0.05), yb + H + 0.1, 0); }
      };
      // 궁궐 담과 오문(앞문)
      for (const [x, z, w, d] of [[-1.85, 0, 0.12, 3.6], [1.85, 0, 0.12, 3.6], [0, -1.8, 3.8, 0.12]]) { P(g, box(w, 0.4, d), RED, x, 0.2, z); P(g, box(w + 0.06, 0.05, d + 0.06), YEL, x, 0.42, z); }
      for (const sx of [-1, 1]) { P(g, box(1.2, 0.4, 0.12), RED, sx * 1.25, 0.2, 1.8); P(g, box(1.26, 0.05, 0.18), YEL, sx * 1.25, 0.42, 1.8); }
      P(g, box(1.3, 0.5, 0.4), RED, 0, 0.25, 1.85); for (const x of [-0.35, 0, 0.35]) P(g, box(0.18, 0.3, 0.42), '#3a2420', x, 0.15, 1.85);
      P(g, box(1.1, 0.25, 0.32), RED, 0, 0.62, 1.85); hip(0.7, 0.26, 0.22, 0.75, 0.05);
      // 3단 흰 기단과 가운데 계단
      [[2.3, 1.7, 0], [2.05, 1.45, 0.14], [1.8, 1.2, 0.28]].forEach(([w, d, y]) => { P(g, box(w, 0.14, d), MAR, 0, y + 0.07, -0.25); for (let x = -w / 2; x <= w / 2 + 0.01; x += 0.16) for (const z of [-d / 2, d / 2]) P(g, box(0.03, 0.07, 0.03), MAR, x, y + 0.17, -0.25 + z); });
      for (let i = 0; i < 6; i++) P(g, box(0.5, 0.07, 0.12), i % 2 ? MAR : '#e2ded4', 0, 0.035 + i * 0.07, 0.68 - i * 0.08);
      // 태화전
      const y0 = 0.42, h = 0.5, W = 0.78, D = 0.4;
      P(g, box(2 * W, h, 2 * D), RED, 0, y0 + h / 2, -0.25);
      for (let i = 0; i <= 8; i++) P(g, cyl(0.035, 0.035, h, 8), '#9c241f', -W + i * (2 * W / 8), y0 + h / 2, -0.25 + D + 0.02);
      for (let i = 0; i < 8; i++) P(g, box(0.14, 0.3, 0.02), '#d99a4a', -W + 0.1 + i * (2 * W / 8), y0 + 0.2, -0.25 + D + 0.025);
      P(g, box(2 * W + 0.12, 0.07, 2 * D + 0.12), TEAL, 0, y0 + h - 0.02, -0.25);
      const gr = new THREE.Group(); gr.position.z = -0.25; g.add(gr);
      const gg = g; g = gr; hip(1.05, 0.62, 0.18, y0 + h + 0.02, 0.1); P(g, box(1.5, 0.14, 0.75), RED, 0, y0 + h + 0.25, 0); P(g, box(1.56, 0.05, 0.81), TEAL, 0, y0 + h + 0.31, 0); hip(0.95, 0.5, 0.42, y0 + h + 0.33, 0.1); g = gg;
      P(g, box(0.24, 0.12, 0.02), '#1f2a5a', 0, y0 + h + 0.25, -0.25 + 0.39); P(g, box(0.16, 0.06, 0.025), '#d9b13b', 0, y0 + h + 0.25, -0.25 + 0.395);
    },
    leshan(g) {
      // 러산 대불: 강이 만나는 붉은 사암 절벽을 깎아 만든 앉은 부처. 무릎 위에 손을 얹고 강을 내려다봐요
      const ROCK = '#a8644a', ROCKD = '#8f5238', BUD = '#b87a5a', BUDL = '#c88f6c';
      P(g, box(3.0, 3.2, 1.2), ROCK, 0, 1.6, -0.9); P(g, box(3.4, 0.5, 1.6), '#5f8f4f', 0, 3.4, -0.8);
      for (const sx of [-1, 1]) P(g, box(0.5, 3.0, 1.4), ROCKD, sx * 1.15, 1.5, -0.05);
      P(g, box(2.0, 0.15, 1.6), '#7a8a96', 0, 0.06, 0.6);
      for (let i = 0; i < 10; i++) { const y = 0.2 + i * 0.3, x = 1.2 + (i % 2 ? -0.1 : 0); P(g, box(0.18, 0.08, 0.2), '#c9b8a0', x, y, 0.2); }
      P(g, box(1.5, 1.05, 0.65), BUD, 0, 0.55, -0.15);
      for (const sx of [-1, 1]) { P(g, box(0.62, 0.42, 0.9), BUDL, sx * 0.36, 0.95, 0.15); P(g, box(0.3, 0.25, 0.32), BUD, sx * 0.32, 0.25, 0.45); P(g, box(0.22, 0.12, 0.3), BUDL, sx * 0.36, 1.2, 0.42); }
      P(g, box(1.0, 1.1, 0.55), BUD, 0, 1.7, -0.3); for (const sx of [-1, 1]) P(g, box(0.25, 0.95, 0.3), BUDL, sx * 0.62, 1.55, -0.12, { r: [0.25, 0, sx * 0.08] });
      P(g, sph(0.34, 14, 10), BUDL, 0, 2.62, -0.28, { s: [0.95, 1.12, 0.9] }); P(g, box(0.3, 0.14, 0.28), BUDL, 0, 2.2, -0.28);
      for (const sx of [-1, 1]) { P(g, box(0.08, 0.42, 0.12), BUD, sx * 0.34, 2.48, -0.27); P(g, sph(0.05, 6, 4), BUD, sx * 0.34, 2.27, -0.25); P(g, box(0.12, 0.03, 0.02), '#4a2e20', sx * 0.13, 2.68, 0.015); }
      P(g, box(0.07, 0.14, 0.06), BUD, 0, 2.56, 0.03); P(g, box(0.16, 0.03, 0.02), '#7a3a2a', 0, 2.42, 0.01);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) P(g, sph(0.065, 6, 4), '#5a3a2e', -0.22 + i * 0.15, 2.95 + j * 0.045, -0.4 + j * 0.09);
      P(g, sph(0.12, 8, 6), '#5a3a2e', 0, 3.1, -0.35);
    },
    fushimi(g) {
      // 산길을 따라 늘어선 주홍 도리이 터널(센본 도리이)과, 흰 벽에 주홍 기둥인 2층 누문
      for (const side of [-0.3, 0.3]) for (let i = 0; i < 12; i++) {
        const z = -1.9 + i * 0.28, x = side + Math.sin(i * 0.4) * 0.3;
        for (const sx of [-1, 1]) P(g, cyl(0.028, 0.034, 0.55, 6), '#e2462c', x + sx * 0.12, 0.28 + i * 0.015, z);
        P(g, box(0.4, 0.04, 0.06), '#1f1f1f', x, 0.58 + i * 0.015, z, { r: [0, 0, 0] }); P(g, box(0.3, 0.03, 0.04), '#e2462c', x, 0.48 + i * 0.015, z);
      }
      const gx = 0, gz = 1.6;
      P(g, box(1.2, 0.08, 0.7), '#b9b3a6', gx, 0.04, gz);
      for (const x of [-0.45, -0.15, 0.15, 0.45]) for (const z of [-0.2, 0.2]) P(g, cyl(0.04, 0.04, 0.55, 6), '#e2462c', gx + x, 0.35, gz + z);
      for (const x of [-0.45, 0.45]) P(g, box(0.28, 0.45, 0.38), W, gx + x, 0.3, gz);
      roof4(g, 1.6, 1.0, 0.18, '#3d3a36', 0.62); P(g, box(0.9, 0.22, 0.5), '#e2462c', gx, 0.88, gz); roof4(g, 1.45, 0.9, 0.3, '#3d3a36', 0.98);
      for (const sx of [-1, 1]) P(g, cone(0.04, 0.16, 4), '#3d3a36', sx * 0.7, 1.0, gz + 0.42, { r: [0.6, 0, -sx * 0.6] });
      for (const sx of [-1, 1]) { P(g, box(0.12, 0.2, 0.16), '#cfc9bd', sx * 0.75, 0.1, gz + 0.5); P(g, box(0.1, 0.12, 0.2), '#cfc9bd', sx * 0.75, 0.26, gz + 0.5); }
      P(g, cyl(0.035, 0.04, 0.9, 6), '#e2462c', -0.38, 0.45, 2.45); P(g, cyl(0.035, 0.04, 0.9, 6), '#e2462c', 0.38, 0.45, 2.45); P(g, box(1.0, 0.07, 0.09), '#1f1f1f', 0, 0.92, 2.45); P(g, box(0.82, 0.05, 0.06), '#e2462c', 0, 0.78, 2.45);
    },
    tajmahal(g) {
      // 붉은 사암 기단 위 흰 대리석 영묘, 불룩한 양파 돔과 네 귀퉁이 작은 돔(차트리), 네 첨탑, 앞쪽의 긴 수로 정원
      P(g, box(3.4, 0.1, 3.4), '#b8664a', 0, 0.05, 0); P(g, box(2.0, 0.22, 2.0), W, 0, 0.21, 0);
      P(g, box(1.3, 0.75, 1.3), W, 0, 0.69, 0);
      for (const r of [0, 1, 2, 3]) { const a = r * Math.PI / 2; P(g, box(0.42, 0.56, 0.06), '#d9d2c2', Math.sin(a) * 0.64, 0.66, Math.cos(a) * 0.64, { r: [0, a, 0] }); P(g, cyl(0.21, 0.21, 0.06, 12, 1), '#d9d2c2', Math.sin(a) * 0.64, 0.94, Math.cos(a) * 0.64, { r: [Math.PI / 2, 0, -a] }); }
      P(g, cyl(0.36, 0.38, 0.3, 16), W, 0, 1.21, 0); P(g, onion(0.52, 0.95, 18), W, 0, 1.36, 0); P(g, cyl(0.02, 0.03, 0.28, 6), GOLD, 0, 2.42, 0); P(g, sph(0.03, 6, 4), GOLD, 0, 2.47, 0);
      for (const [x, z] of [[0.48, 0.48], [-0.48, 0.48], [0.48, -0.48], [-0.48, -0.48]]) { for (const [dx, dz] of [[0.09, 0.09], [-0.09, 0.09], [0.09, -0.09], [-0.09, -0.09]]) P(g, cyl(0.015, 0.015, 0.18, 4), W, x + dx, 1.15, z + dz); P(g, onion(0.14, 0.24, 10), W, x, 1.24, z); }
      for (const [x, z] of [[0.92, 0.92], [-0.92, 0.92], [0.92, -0.92], [-0.92, -0.92]]) { P(g, cyl(0.06, 0.08, 1.45, 8), W, x, 1.0, z); for (const y of [0.7, 1.1, 1.5]) P(g, cyl(0.095, 0.095, 0.03, 8), W, x, y, z); P(g, onion(0.08, 0.14, 8), W, x, 1.72, z); }
      P(g, box(0.22, 0.03, 1.55), '#6fb9e3', 0, 0.12, 2.25); P(g, box(3.4, 0.05, 1.7), '#7fbf5f', 0, 0.06, 2.35); for (let i = 0; i < 6; i++) for (const x of [-0.3, 0.3]) P(g, cone(0.07, 0.3, 6), '#2f6e4a', x, 0.24, 1.6 + i * 0.26);
    },
    angkor(g) {
      // 앙코르와트: 넓은 해자와 바깥 담, 서쪽 입구에서 이어지는 둑길(나가 뱀 난간), 앞의 연못 둘,
      // 세 겹으로 높아지는 회랑(지붕과 모서리 탑), 맨 위 다섯 개의 연꽃 봉오리 탑(가운데가 가장 높아요)
      const SA = '#a8967a', SB = '#b9a688', SC = '#968568', ROOF = '#7d6f5c', WATER = '#5fa8d8';
      P(g, box(4.4, 0.03, 4.0), WATER, 0, 0.015, 0); P(g, box(3.6, 0.05, 3.2), '#8fb36a', 0, 0.03, 0);
      for (const [x, z, w, d] of [[0, 1.6, 3.6, 0.08], [0, -1.6, 3.6, 0.08], [1.8, 0, 0.08, 3.2], [-1.8, 0, 0.08, 3.2]]) P(g, box(w, 0.15, d), SC, x, 0.1, z);
      P(g, box(0.9, 0.3, 0.2), SB, 0, 0.17, 1.6); for (const x of [-0.3, 0, 0.3]) P(g, cone(0.08, 0.25, 8), SB, x, 0.43, 1.6);
      P(g, box(0.25, 0.06, 1.6), SB, 0, 0.04, 2.25); for (const sx of [-1, 1]) { P(g, box(0.03, 0.05, 1.6), SC, sx * 0.13, 0.09, 2.25); P(g, box(0.05, 0.12, 0.04), SC, sx * 0.13, 0.13, 3.04); }
      P(g, box(0.25, 0.05, 0.9), SB, 0, 0.06, 1.15);
      for (const sx of [-1, 1]) P(g, box(0.5, 0.02, 0.35), WATER, sx * 0.45, 0.06, 1.15);
      const gallery = (w, d, h, y, n) => { for (const [x, z, ww, dd] of [[0, d / 2, w, 0.12], [0, -d / 2, w, 0.12], [w / 2, 0, 0.12, d], [-w / 2, 0, 0.12, d]]) { P(g, box(ww, h, dd), SB, x, y + h / 2, z); P(g, box(ww + 0.05, 0.06, dd + 0.06), ROOF, x, y + h + 0.03, z); } P(g, box(w - 0.1, h * 0.6, d - 0.1), SA, 0, y + h * 0.3, 0);
        for (let i = 0; i < n; i++) P(g, box(0.04, h * 0.55, 0.01), '#4a3e30', -w / 2 + 0.1 + i * (w - 0.2) / (n - 1), y + h * 0.4, d / 2 + 0.065); };
      gallery(2.4, 2.0, 0.24, 0.05, 15); gallery(1.75, 1.45, 0.24, 0.3, 11); gallery(1.15, 1.0, 0.3, 0.56, 7);
      for (let i = 0; i < 6; i++) P(g, box(0.22, 0.05, 0.1), SB, 0, 0.32 + i * 0.09, 0.55 + 0.45 - i * 0.07);
      const bud = (x, z, h, w, y0) => { const tiers = 7; for (let i = 0; i < tiers; i++) { const t = i / tiers, r = w * (1 - Math.pow(t, 1.4) * 0.9) * (1 + 0.15 * Math.sin(t * Math.PI)); P(g, cyl(r * 0.88, r, h / tiers, 8), i % 2 ? SB : SA, x, y0 + (i + 0.5) * h / tiers, z); P(g, cyl(r * 1.02, r * 1.02, 0.02, 8), SC, x, y0 + (i + 1) * h / tiers, z); } P(g, cone(w * 0.15, h * 0.25, 8), SB, x, y0 + h + h * 0.1, z); P(g, box(w * 1.4, h * 0.25, w * 1.4), SA, x, y0 + h * 0.12, z); };
      bud(0, 0, 1.0, 0.24, 0.86); for (const [x, z] of [[0.48, 0.42], [-0.48, 0.42], [0.48, -0.42], [-0.48, -0.42]]) bud(x, z, 0.65, 0.17, 0.86);
      for (const [x, z] of [[0.82, 0.68], [-0.82, 0.68], [0.82, -0.68], [-0.82, -0.68]]) bud(x, z, 0.35, 0.1, 0.6);
    },
    kaaba(g) {
      // 메카 마스지드 알하람: 금빛 띠를 두른 검은 카바, 흰 대리석 마타프(둘레를 도는 마당), 두 겹의 흰 아치 회랑과 여러 첨탑,
      // 뒤편의 압라즈 알바이트 시계탑(네 면 시계, 초록·금빛 초승달 첨탑)
      P(g, cyl(1.35, 1.35, 0.05, 40), '#f6f4ee', 0, 0.025, 0);
      P(g, box(0.5, 0.58, 0.42), '#151517', 0, 0.34, 0); P(g, box(0.52, 0.06, 0.44), '#c9a43a', 0, 0.48, 0); for (let i = 0; i < 6; i++) P(g, box(0.06, 0.03, 0.001), '#e0c060', -0.2 + i * 0.08, 0.48, 0.221);
      P(g, box(0.1, 0.16, 0.01), '#c9a43a', 0.12, 0.25, 0.215); P(g, cyl(0.25, 0.25, 0.1, 20, 1, true, -0.8, 1.6), '#efece4', 0.42, 0.08, 0.0);
      const arc = (r, h, n, y0) => { for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; P(g, box(0.06, h, 0.1), W, Math.cos(a) * r, y0 + h / 2, Math.sin(a) * r, { r: [0, -a, 0] }); } P(g, new THREE.CylinderGeometry(r + 0.04, r + 0.04, 0.07, 40, 1, true), '#e8e2d4', 0, y0 + h + 0.03, 0); P(g, new THREE.CylinderGeometry(r - 0.02, r - 0.02, h * 0.5, 40, 1, true), '#d9d2c4', 0, y0 + h * 0.25, 0); };
      arc(1.4, 0.24, 48, 0); arc(1.4, 0.2, 48, 0.3); arc(1.75, 0.26, 56, 0); arc(1.75, 0.22, 56, 0.33);
      for (let k = 0; k < 7; k++) { const a = -0.6 + k * 0.4 + Math.PI; const x = Math.cos(a) * 2.0, z = Math.sin(a) * 2.0; P(g, cyl(0.06, 0.08, 1.7, 8), W, x, 0.85, z); for (const y of [0.8, 1.3]) P(g, cyl(0.1, 0.1, 0.04, 8), W, x, y, z); P(g, cone(0.07, 0.25, 8), '#c9a43a', x, 1.82, z); }
      // 시계탑
      const tz = -2.6;
      P(g, box(2.6, 0.7, 0.9), '#d9cbb0', 0, 0.35, tz); for (const sx of [-1, 1]) { P(g, box(0.5, 1.4, 0.5), '#d0c2a6', sx * 0.85, 0.7, tz); P(g, box(0.45, 0.25, 0.45), '#c9bb9f', sx * 0.85, 1.52, tz); }
      P(g, box(0.62, 2.3, 0.62), '#ddd0b6', 0, 1.15, tz); P(g, box(0.7, 0.62, 0.7), '#d9cbb0', 0, 2.6, tz);
      for (const r of [0, 1, 2, 3]) { const a = r * Math.PI / 2; P(g, cyl(0.25, 0.25, 0.02, 24), '#f7f7f2', Math.sin(a) * 0.36, 2.6, tz + Math.cos(a) * 0.36, { r: [Math.PI / 2, 0, -a] }); P(g, new THREE.TorusGeometry(0.25, 0.02, 6, 24), '#c9a43a', Math.sin(a) * 0.365, 2.6, tz + Math.cos(a) * 0.365, { r: [0, a, 0] }); P(g, box(0.02, 0.16, 0.01), '#1a1a1a', Math.sin(a) * 0.375, 2.65, tz + Math.cos(a) * 0.375, { r: [0, a, 0] }); }
      P(g, box(0.5, 0.25, 0.5), '#2f8f5b', 0, 3.03, tz); P(g, cyl(0.12, 0.22, 0.4, 8), '#d9b13b', 0, 3.35, tz); P(g, cyl(0.04, 0.08, 0.5, 8), '#d9b13b', 0, 3.8, tz); P(g, new THREE.TorusGeometry(0.08, 0.02, 6, 16, Math.PI * 1.4), '#d9b13b', 0, 4.12, tz, { r: [0, 0, Math.PI * 0.8] });
    },
    burj(g) {
      // Y자 평면: 가운데 육각 심지에 세 날개가 붙고, 날개가 나선처럼 층마다 하나씩 물러나며 가늘어져요
      const cs = ['#aebfce', '#c4d1dc'];
      P(g, box(1.6, 0.12, 1.6), '#d9d4c8', 0, 0.06, 0);
      P(g, cyl(0.2, 0.26, 4.8, 6), cs[1], 0, 2.5, 0);
      for (let k = 0; k < 3; k++) {
        const a = k * 2.094, ca = Math.cos(a), sa = Math.sin(a);
        for (let lv = 0; lv < 7; lv++) {
          const top = 0.75 + lv * 0.6 + k * 0.2, L = 0.62 - lv * 0.08; if (L <= 0.08) break;
          P(g, box(L, 0.6, 0.22 - lv * 0.015), cs[lv % 2], ca * (0.18 + L / 2), top - 0.3, sa * (0.18 + L / 2), { r: [0, -a, 0] });
        }
      }
      P(g, cyl(0.1, 0.17, 0.7, 6), cs[0], 0, 5.25, 0); P(g, cyl(0.015, 0.09, 1.4, 6), '#dfe6ec', 0, 6.3, 0);
    },
    mbs(g) {
      // 마리나 베이 샌즈: 세 동의 호텔(각 동은 곧은 다리와 휘어 기대는 다리 두 개가 위에서 만나요), 세 동을 잇고 한쪽으로 길게
      // 튀어나온 배 모양 스카이파크(나무와 수영장), 아래 쇼핑몰, 물가 오른쪽 끝의 연꽃 모양 아트사이언스 박물관.
      // 바닥은 바다를 메워 만든 땅: 돌 둑으로 두른 매립지 앞쪽이 둥글게 파여 마리나 베이(진짜 바다 물)가 들어오고,
      // 물가에는 밝은 산책로, 뒤쪽에는 잔디 공원(가든스 바이 더 베이)이 있어요
      const T1 = '#c9d2d9', T2 = '#b4bfc8', WIN = '#7d93a6', RQ = 2.3;
      const quayR = (th, inset) => { const c = Math.abs(th) < 0.78 ? Math.pow(Math.cos(th / 0.78 * Math.PI / 2), 2) : 0; return RQ - 1.35 * c - inset; };
      const quayShape = (inset) => { const sh = new THREE.Shape(); for (let i = 0; i < 96; i++) { const th = -Math.PI + (i / 96) * Math.PI * 2, rq = quayR(th, inset), x = Math.sin(th) * rq, z = Math.cos(th) * rq; i ? sh.lineTo(x, -z) : sh.moveTo(x, -z); } return sh; };
      const slab = (sh, y0, h, col) => P(g, new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 4 }).rotateX(-Math.PI / 2), col, 0, y0, 0);
      slab(quayShape(0), -0.9, 0.97, '#b7b0a2'); // 돌 둑(물 아래까지 내려가요)
      slab(quayShape(0.07), 0.07, 0.03, '#e4ddcc'); // 물가 산책로 바닥
      const lawn = new THREE.Shape(); { const a0 = Math.acos(-0.95 / 2.05); lawn.moveTo(Math.sin(a0) * 2.05, 0.95); for (let i = 0; i <= 24; i++) { const th = a0 + (i / 24) * (Math.PI * 2 - 2 * a0); lawn.lineTo(Math.sin(th) * 2.05, -Math.cos(th) * 2.05); } }
      slab(lawn, 0.08, 0.03, '#8fbf6a');
      for (const [x, z, s] of [[-1.35, -1.35, 1], [-0.75, -1.7, 0.8], [0.1, -1.85, 1.1], [0.85, -1.65, 0.85], [1.45, -1.25, 1], [-1.75, -0.6, 0.8], [1.8, -0.55, 0.8]]) { P(g, cyl(0.025, 0.035, 0.2 * s, 5), '#7a5a3c', x, 0.1 + 0.1 * s, z); P(g, G.ball(0.14 * s, 0), '#5f9e4a', x, 0.1 + 0.26 * s, z); }
      for (let i = 0; i < 9; i++) { const th = -0.95 + i * 0.2375; if (Math.abs(th) < 0.2) continue; const rq = quayR(th, 0.16); P(g, cyl(0.012, 0.012, 0.22, 4), '#6f7780', Math.sin(th) * rq, 0.21, Math.cos(th) * rq); P(g, G.ball(0.03, 0), '#fff3c4', Math.sin(th) * rq, 0.33, Math.cos(th) * rq); } // 물가 가로등
      const zt = -0.55;
      P(g, box(2.8, 0.25, 1.0), '#cfd6dc', 0, 0.13, 0); for (let i = 0; i < 12; i++) P(g, box(0.18, 0.12, 0.01), '#8fb4cf', -1.3 + i * 0.235, 0.14, 0.505);
      for (const x of [-0.85, 0, 0.85]) {
        P(g, box(0.2, 1.95, 0.42), T1, x - 0.11, 0.98, zt); for (let r = 0; r < 14; r++) P(g, box(0.2, 0.012, 0.425), WIN, x - 0.11, 0.2 + r * 0.13, zt);
        const lean = []; for (let i = 0; i <= 10; i++) { const u = i / 10; lean.push([x + 0.06 + 0.22 * Math.pow(1 - u, 1.8), u * 1.95]); }
        for (let i = 0; i < 10; i++) { const [x0, y0] = lean[i], [x1, y1] = lean[i + 1]; P(g, box(0.2, Math.hypot(x1 - x0, y1 - y0) + 0.01, 0.42), T2, (x0 + x1) / 2, (y0 + y1) / 2, zt, { r: [0, 0, -Math.atan2(x1 - x0, y1 - y0)] }); }
      }
      const sp = new THREE.Shape(); sp.moveTo(-1.35, -0.2); sp.lineTo(1.25, -0.2); sp.quadraticCurveTo(1.85, -0.12, 1.95, 0); sp.quadraticCurveTo(1.85, 0.12, 1.25, 0.2); sp.lineTo(-1.35, 0.2); sp.quadraticCurveTo(-1.45, 0, -1.35, -0.2);
      P(g, new THREE.ExtrudeGeometry(sp, { depth: 0.1, bevelEnabled: false }).rotateX(-Math.PI / 2), W, 0, 1.98, zt);
      P(g, box(1.2, 0.015, 0.12), '#4fb3e0', 0.7, 2.085, zt + 0.06); for (let i = 0; i < 9; i++) P(g, G.ball(0.05, 0), '#5f9e4a', -1.1 + i * 0.22, 2.12, zt - 0.08);
      // 아트사이언스 박물관(연꽃): 물가 오른쪽 끝
      const lx = 1.4, lz = 1.35; P(g, cyl(0.15, 0.2, 0.25, 10), '#e9ecef', lx, 0.2, lz); for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; P(g, cone(0.12, 0.6, 6), '#f4f6f8', lx + Math.cos(a) * 0.2, 0.49, lz + Math.sin(a) * 0.2, { r: [Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7] }); }
      // 머라이언: 사자 머리에 물고기 몸, 물가 왼쪽 끝에서 마리나 베이 쪽으로 물을 뿜어요
      const ml = new THREE.Group(); ml.position.set(-1.4, 0.08, 1.45); ml.rotation.y = 1.05; g.add(ml);
      const MW = '#f1efe8';
      P(ml, cyl(0.32, 0.36, 0.22, 12), '#c9c2b4', 0, 0.11, 0);
      const tail = []; for (let i = 0; i <= 10; i++) { const u = i / 10; tail.push(new THREE.Vector3(Math.sin(u * 2.6) * 0.18 - 0.05, 0.25 + u * 0.55, -Math.cos(u * 2.6) * 0.12 + 0.05)); }
      P(ml, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tail), 16, 0.11, 8), MW);
      for (let i = 0; i < 6; i++) P(ml, sph(0.05, 6, 4), '#e3e0d6', -0.02 + Math.sin(i) * 0.08, 0.3 + i * 0.08, 0.1, { s: [1, 0.5, 0.6] });
      P(ml, cone(0.16, 0.28, 3), MW, -0.12, 0.93, -0.12, { r: [0.4, 0, 0.6] });
      P(ml, sph(0.18, 12, 10), MW, 0.0, 0.85, 0.12);
      for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2; P(ml, sph(0.06, 6, 4), '#e8e4d8', Math.cos(a) * 0.17, 0.85 + Math.sin(a) * 0.17, 0.05); }
      P(ml, box(0.14, 0.09, 0.14), MW, 0, 0.8, 0.27); for (const sx of [-1, 1]) P(ml, sph(0.025, 6, 4), '#2b2b2b', sx * 0.07, 0.9, 0.27);
      const jet = []; for (let i = 0; i <= 10; i++) { const u = i / 10; jet.push(new THREE.Vector3(0, 0.79 + u * 0.12 - u * u * 0.75, 0.33 + u * 0.85)); }
      const jm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(jet), 14, 0.035, 6), new THREE.MeshStandardMaterial({ color: '#bfe6ff', transparent: true, opacity: 0.8, emissive: '#bfe6ff', emissiveIntensity: 0.3 })); ml.add(jm);
    },
    hagiasophia(g) {
      // 아야 소피아: 분홍·주황빛 벽, 창 40개가 둘린 납빛 중앙 돔(꼭대기 초승달 장식), 동서 양쪽 큰 반돔과 그 옆 작은 반돔들,
      // 남북 면의 커다란 아치 벽(팀파눔)과 창 격자, 그 양옆 육중한 버팀벽 탑, 돔 네 귀퉁이의 작은 탑,
      // 서쪽 현관(나르텍스), 동쪽 둥근 앱스, 네 모서리의 연필처럼 뾰족한 미너렛(남동쪽 하나는 붉은 벽돌),
      // 남동쪽 마당의 돔 지붕 무덤(튀르베)과 남서쪽 앞마당의 세정 샘(샤드르반)
      const C = '#e0a07a', CD = '#c98463', CL = '#f1dcc4', LEAD = '#8e949d', LEADL = '#a3a8b0', WIN = '#4a3a33', ST = '#ece5d6';
      const HP = Math.PI / 2;
      const archGeo = (w) => new THREE.CylinderGeometry(w / 2, w / 2, 0.02, 10, 1, false, HP, Math.PI).rotateX(HP);
      // 아치 창: 네모 아래에 반원 머리
      const win = (x, y, z, ry, w = 0.07, h = 0.1, col = WIN) => { P(g, box(w, h, 0.02), col, x, y, z, { r: [0, ry, 0] }); P(g, archGeo(w), col, x, y + h / 2, z, { r: [0, ry, 0] }); };
      // 바깥(각도 psi, x→z 방향)을 향한 4분의 1 구(반돔)와 그 밑의 반원통 벽
      const semi = (r, x, y, z, psi, sy = 0.62, col = LEAD) => P(g, new THREE.SphereGeometry(r, 16, 6, HP - psi, Math.PI, 0, HP), col, x, y, z, { s: [1, sy, 1] });
      const apse = (r, h, x, y, z, psi, col = C) => P(g, new THREE.CylinderGeometry(r, r, h, 14, 1, false, -psi, Math.PI), col, x, y + h / 2, z);
      // 바닥 돌마당
      P(g, cyl(1.78, 1.78, 0.04, 28), '#d9cfbd', 0, 0.02, 0);
      // 아래층 몸체(측랑과 2층 회랑): 창 두 줄, 위 돌림띠, 얕은 납 지붕
      P(g, box(2.0, 0.62, 1.9), C, 0, 0.35, 0); P(g, box(2.04, 0.04, 1.94), CL, 0, 0.66, 0); P(g, box(1.96, 0.03, 1.86), LEAD, 0, 0.69, 0);
      P(g, box(2.03, 0.03, 1.93), CL, 0, 0.4, 0);
      for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const x = -0.84 + i * 0.21; if (Math.abs(x) > 0.36 && Math.abs(x) < 0.56) continue; win(x, 0.2, s * 0.955, 0); win(x, 0.5, s * 0.955, 0, 0.06, 0.08); }
      // 서쪽 현관(나르텍스 두 겹): 납 지붕, 서쪽 면 창과 가운데 큰 문
      P(g, box(0.34, 0.52, 1.9), C, -1.17, 0.3, 0); P(g, box(0.38, 0.04, 1.94), LEAD, -1.17, 0.58, 0);
      P(g, box(0.22, 0.34, 1.7), CD, -1.45, 0.21, 0); P(g, box(0.26, 0.04, 1.74), LEAD, -1.45, 0.4, 0, { r: [0.0, 0, 0.25] });
      for (let i = 0; i < 7; i++) { const z = -0.72 + i * 0.24; if (i !== 3) win(-1.565, 0.16, z, HP, 0.07, 0.1); win(-1.345, 0.46, z, HP, 0.06, 0.07); }
      win(-1.565, 0.18, 0, HP, 0.13, 0.16, '#5a3b2a');
      // 동쪽 둥근 앱스(작은 반돔)
      apse(0.3, 0.62, 1.0, 0.04, 0, 0); semi(0.3, 1.0, 0.66, 0, 0, 0.7); for (const a of [-0.8, 0, 0.8]) win(1.0 + Math.cos(a) * 0.305, 0.4, Math.sin(a) * 0.305, HP - a, 0.06, 0.12);
      // 동서 큰 반돔과 그 양옆 작은 반돔(엑세드라)
      for (const s of [-1, 1]) {
        const psi = s > 0 ? 0 : Math.PI, x0 = s * 0.46;
        apse(0.56, 0.3, x0, 0.69, 0, psi); P(g, new THREE.CylinderGeometry(0.575, 0.575, 0.03, 14, 1, false, -psi, Math.PI), CL, x0, 1.0, 0);
        for (let k = 0; k < 5; k++) { const a = -1.1 + k * 0.55, ang = psi + a; win(x0 + Math.cos(ang) * 0.565, 0.82, Math.sin(ang) * 0.565, HP - ang, 0.05, 0.09); }
        semi(0.56, x0, 1.0, 0, psi, 0.62);
        for (const t of [-1, 1]) { const ang = psi + t * 0.85 * s, ex = x0 + s * 0.42, ez = t * 0.4; apse(0.2, 0.2, ex, 0.69, ez, ang); semi(0.2, ex, 0.89, ez, ang, 0.75); win(ex + Math.cos(ang) * 0.205, 0.78, ez + Math.sin(ang) * 0.205, HP - ang, 0.045, 0.06); }
      }
      // 남북 큰 아치 벽(팀파눔): 창 격자와 아치 테두리
      for (const s of [-1, 1]) {
        const z = s * 0.52;
        P(g, box(0.96, 0.08, 0.08), C, 0, 0.73, z); P(g, new THREE.CylinderGeometry(0.48, 0.48, 0.08, 20, 1, false, HP, Math.PI).rotateX(HP), C, 0, 0.77, z);
        P(g, new THREE.TorusGeometry(0.49, 0.025, 4, 20, Math.PI), CL, 0, 0.77, z);
        for (let i = 0; i < 7; i++) win(-0.33 + i * 0.11, 0.8, z + s * 0.045, 0, 0.06, 0.08);
        for (let i = 0; i < 5; i++) win(-0.22 + i * 0.11, 0.97, z + s * 0.045, 0, 0.06, 0.07);
        for (let i = 0; i < 3; i++) win(-0.11 + i * 0.11, 1.1, z + s * 0.045, 0, 0.05, 0.05);
        // 양옆 버팀벽 탑: 아래로 비스듬히 내려오는 받침과 피라미드형 납 지붕
        for (const t of [-1, 1]) {
          const bx = t * 0.6, bz = s * 0.72;
          P(g, box(0.26, 1.06, 0.5), CD, bx, 0.55, bz); P(g, box(0.3, 0.04, 0.54), CL, bx, 1.08, bz);
          P(g, cone(0.2, 0.11, 4), LEAD, bx, 1.155, bz, { r: [0, Math.PI / 4, 0], s: [0.75, 1, 1.3] });
          P(g, box(0.22, 0.62, 0.2), CD, bx, 0.31, bz + s * 0.32); P(g, box(0.25, 0.03, 0.23), CL, bx, 0.635, bz + s * 0.32); P(g, box(0.2, 0.3, 0.14), CD, bx, 0.15, bz + s * 0.47);
          for (const y of [0.35, 0.75]) win(bx, y, bz + s * 0.255, 0, 0.05, 0.08);
        }
      }
      // 돔 네 귀퉁이 작은 탑
      for (const [x, z] of [[0.46, 0.46], [-0.46, 0.46], [0.46, -0.46], [-0.46, -0.46]]) { P(g, box(0.17, 0.3, 0.17), C, x, 1.1, z); P(g, cone(0.14, 0.14, 4), LEAD, x, 1.32, z, { r: [0, Math.PI / 4, 0] }); }
      // 중앙 돔: 창 40개와 그 사이 작은 버팀벽이 둘린 낮은 띠, 납빛 돔, 꼭대기 금빛 초승달 장식(알렘)
      const DY = 1.18, DR = 0.58;
      P(g, cyl(DR, DR + 0.02, 0.16, 40), C, 0, DY, 0); P(g, cyl(DR + 0.03, DR + 0.03, 0.025, 40), CL, 0, DY + 0.08, 0);
      for (let k = 0; k < 40; k++) { const a = k / 40 * Math.PI * 2; P(g, box(0.045, 0.09, 0.02), WIN, Math.cos(a) * (DR + 0.008), DY - 0.005, Math.sin(a) * (DR + 0.008), { r: [0, HP - a, 0] }); const b = a + Math.PI / 40; P(g, box(0.035, 0.15, 0.07), CD, Math.cos(b) * (DR + 0.02), DY - 0.01, Math.sin(b) * (DR + 0.02), { r: [0, HP - b, 0] }); }
      P(g, dome(DR + 0.01, 40), LEAD, 0, DY + 0.08, 0, { s: [1, 0.48, 1] });
      for (let k = 0; k < 20; k++) { const a = k / 20 * Math.PI * 2; P(g, new THREE.TorusGeometry(DR + 0.012, 0.007, 3, 12, HP * 0.92), LEADL, 0, DY + 0.08, 0, { r: [0, a, 0], s: [1, 0.48, 1] }); }
      const top = DY + 0.08 + (DR + 0.01) * 0.48;
      P(g, cyl(0.012, 0.02, 0.12, 6), GOLD, 0, top + 0.05, 0); P(g, sph(0.03, 8, 6), GOLD, 0, top + 0.1, 0);
      P(g, new THREE.TorusGeometry(0.045, 0.012, 4, 10, Math.PI * 1.3), GOLD, 0, top + 0.18, 0, { r: [0, 0, -Math.PI * 0.15 + HP] });
      // 미너렛: 네모 받침, 가는 몸통, 발코니(셰레페), 납빛 연필 지붕, 금빛 끝장식
      const minaret = (x, z, col, rr, h, balc) => {
        P(g, box(rr * 3.2, 0.32, rr * 3.2), col, x, 0.16, z); P(g, cyl(rr * 1.3, rr * 1.6, 0.12, 12), col, x, 0.38, z);
        P(g, cyl(rr, rr * 1.15, h - 0.44, 12), col, x, 0.44 + (h - 0.44) / 2, z);
        for (const by of balc) { P(g, cone(rr * 1.9, 0.1, 12), col, x, by - 0.05, z, { r: [Math.PI, 0, 0] }); P(g, cyl(rr * 1.9, rr * 1.9, 0.03, 12), CL, x, by, z); P(g, cyl(rr * 1.85, rr * 1.85, 0.06, 12, 1, true), CL, x, by + 0.045, z); }
        P(g, cyl(rr * 1.15, rr * 1.15, 0.03, 12), CL, x, h, z); P(g, cone(rr * 1.15, rr * 6.5, 12), LEAD, x, h + rr * 3.25 + 0.015, z);
        P(g, cyl(0.007, 0.007, 0.1, 4), GOLD, x, h + rr * 6.5 + 0.06, z); P(g, sph(0.018, 6, 5), GOLD, x, h + rr * 6.5 + 0.06, z);
      };
      minaret(-1.3, 1.18, ST, 0.065, 2.05, [1.35, 1.78]);
      minaret(-1.3, -1.18, ST, 0.065, 2.05, [1.35, 1.78]);
      minaret(1.24, -1.12, ST, 0.05, 1.9, [1.6]);
      minaret(1.24, 1.12, '#b35b3f', 0.07, 1.6, [1.3]);
      // 남동쪽 무덤(튀르베): 팔각 몸체와 납 돔
      for (const [x, z, r] of [[0.92, 1.3, 0.16], [0.5, 1.45, 0.13]]) { P(g, cyl(r, r, 0.3, 8), ST, x, 0.19, z); P(g, cyl(r + 0.02, r + 0.02, 0.03, 8), CL, x, 0.35, z); P(g, dome(r * 0.9, 12), LEAD, x, 0.36, z); for (let k = 0; k < 4; k++) { const a = k * HP + Math.PI / 8; win(x + Math.cos(a) * (r * 0.93), 0.17, z + Math.sin(a) * (r * 0.93), HP - a, 0.05, 0.08); } }
      // 남서쪽 앞마당 세정 샘(샤드르반): 팔각 정자와 넓게 내민 지붕
      const fx = -0.72, fz = 1.38;
      P(g, cyl(0.12, 0.13, 0.12, 8), CL, fx, 0.1, fz); for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; P(g, cyl(0.012, 0.012, 0.2, 5), ST, fx + Math.cos(a) * 0.2, 0.14, fz + Math.sin(a) * 0.2); }
      P(g, cone(0.3, 0.12, 8), LEAD, fx, 0.3, fz); P(g, dome(0.08, 10), LEAD, fx, 0.33, fz); P(g, cyl(0.006, 0.006, 0.08, 4), GOLD, fx, 0.44, fz);
    },
    eiffel(g) {
      // 아래는 네 다리가 안쪽으로 휘어 올라가 2층 전망대에서 만나고, 위는 가늘게 좁아지는 철탑이에요
      const c = '#7a5c43', c2 = '#8a6a4f', H1 = 1.25;
      const legR = (y) => 0.2 + 0.6 * Math.pow(1 - y / H1, 1.7);
      for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const pts = []; for (let i = 0; i <= 12; i++) { const y = (i / 12) * H1, r = legR(y); pts.push(new THREE.Vector3(sx * r, y, sz * r)); }
        P(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.075, 4), c);
        const pts2 = pts.map((v) => new THREE.Vector3(v.x - sx * 0.09, v.y, v.z - sz * 0.09));
        P(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts2), 16, 0.035, 4), c2);
      }
      // 다리 사이의 아치
      for (let r = 0; r < 4; r++) P(g, new THREE.TorusGeometry(0.4, 0.035, 5, 16, Math.PI), c, Math.sin(r * Math.PI / 2) * 0.62, 0.02, Math.cos(r * Math.PI / 2) * 0.62, { r: [0, r * Math.PI / 2, 0], s: [1, 0.85, 1] });
      // 1층·2층 전망대
      const y1 = 0.48, r1 = legR(y1);
      P(g, box(r1 * 2 + 0.2, 0.09, r1 * 2 + 0.2), c, 0, y1, 0); P(g, box(r1 * 2 + 0.24, 0.04, r1 * 2 + 0.24), c2, 0, y1 + 0.07, 0);
      P(g, box(0.56, 0.07, 0.56), c, 0, H1, 0); P(g, box(0.6, 0.03, 0.6), c2, 0, H1 + 0.06, 0);
      // 위쪽 탑: 오목하게 좁아지는 사각기둥
      const prof = []; for (let i = 0; i <= 10; i++) { const t = i / 10; prof.push(new THREE.Vector2(0.03 + 0.2 * Math.pow(1 - t, 1.8), H1 + t * 1.75)); }
      P(g, new THREE.LatheGeometry(prof, 4).rotateY(Math.PI / 4), c);
      P(g, box(0.13, 0.12, 0.13), c2, 0, H1 + 1.78, 0); P(g, cyl(0.015, 0.02, 0.45, 5), c, 0, H1 + 2.05, 0);
    },
    bigben(g) {
      // 빅벤(엘리자베스 타워)과 국회 의사당: 고딕 세로 장식의 금빛 사암 탑, 금빛 테두리의 네 면 시계, 종루 아치,
      // 금빛 첨탑을 두른 뾰족한 지붕, 첨탑이 촘촘한 긴 의사당과 반대쪽 끝 빅토리아 타워, 앞의 템스강과 초록 다리
      const ST = '#d4bd86', STD = '#bfa56c', ROOF = '#4a5560', GOLDL = '#e0bf5a';
      P(g, box(5.0, 0.02, 0.9), '#5f8fb8', 0.8, 0.01, 0.9);
      // 탑
      const tx = -0.9, tw = 0.36;
      P(g, box(tw, 2.0, tw), ST, tx, 1.0, 0); for (const r of [0, 1, 2, 3]) { const a = r * Math.PI / 2; for (const o of [-0.1, 0, 0.1]) P(g, box(0.025, 1.8, 0.02), STD, tx + Math.sin(a) * (tw / 2 + 0.005) + Math.cos(a) * o, 0.95, Math.cos(a) * (tw / 2 + 0.005) - Math.sin(a) * o, { r: [0, a, 0] }); for (let y = 0.3; y < 1.9; y += 0.3) P(g, box(0.07, 0.12, 0.01), '#6a5a44', tx + Math.sin(a) * (tw / 2 + 0.008) + Math.cos(a) * 0.05, y, Math.cos(a) * (tw / 2 + 0.008) - Math.sin(a) * 0.05, { r: [0, a, 0] }); }
      P(g, box(tw + 0.08, 0.48, tw + 0.08), ST, tx, 2.24, 0);
      for (const r of [0, 1, 2, 3]) { const a = r * Math.PI / 2, ox = Math.sin(a) * (tw / 2 + 0.045), oz = Math.cos(a) * (tw / 2 + 0.045); P(g, box(0.36, 0.36, 0.01), GOLDL, tx + ox, 2.24, oz, { r: [0, a, 0] }); P(g, cyl(0.15, 0.15, 0.015, 24), '#f7f5ee', tx + ox * 1.02, 2.24, oz * 1.02, { r: [Math.PI / 2, 0, -a] }); P(g, box(0.012, 0.11, 0.004), '#1a1a1a', tx + ox * 1.05, 2.27, oz * 1.05, { r: [0, a, 0] }); P(g, box(0.08, 0.012, 0.004), '#1a1a1a', tx + ox * 1.05 + Math.cos(a) * 0.03, 2.24, oz * 1.05 - Math.sin(a) * 0.03, { r: [0, a, 0] }); }
      P(g, box(tw + 0.04, 0.3, tw + 0.04), ST, tx, 2.63, 0); for (const r of [0, 1, 2, 3]) { const a = r * Math.PI / 2; for (const o of [-0.1, 0, 0.1]) P(g, box(0.06, 0.2, 0.01), '#5a4a38', tx + Math.sin(a) * (tw / 2 + 0.03) + Math.cos(a) * o, 2.63, Math.cos(a) * (tw / 2 + 0.03) - Math.sin(a) * o, { r: [0, a, 0] }); }
      P(g, cone(0.27, 0.75, 4), ROOF, tx, 3.15, 0, { r: [0, Math.PI / 4, 0] }); for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) P(g, cone(0.03, 0.3, 6), GOLDL, tx + sx * 0.2, 2.93, sz * 0.2);
      P(g, cyl(0.012, 0.02, 0.35, 6), GOLDL, tx, 3.65, 0); P(g, cone(0.02, 0.1, 6), GOLDL, tx, 3.87, 0);
      // 의사당
      P(g, box(3.2, 0.55, 0.6), ST, 0.95, 0.28, 0); P(g, T(new THREE.CylinderGeometry(0.3, 0.3, 3.2, 3), 0, 0, 0, 1, 1, 1, 0, 0, Math.PI / 2), ROOF, 0.95, 0.62, 0, { s: [1, 0.5, 1] });
      for (let i = 0; i < 22; i++) { const x = -0.6 + i * 0.148; P(g, box(0.03, 0.62, 0.03), STD, x, 0.31, 0.31); P(g, cone(0.025, 0.14, 4), STD, x, 0.69, 0.31); if (i % 2) P(g, box(0.07, 0.3, 0.01), '#6a5a44', x + 0.074, 0.3, 0.305); }
      P(g, box(0.3, 0.75, 0.3), ST, 1.35, 0.38, -0.05); P(g, cone(0.04, 0.5, 8), ROOF, 1.35, 1.0, -0.05);
      P(g, box(0.62, 1.7, 0.62), ST, 2.6, 0.85, 0); for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { P(g, box(0.1, 1.95, 0.1), STD, 2.6 + sx * 0.31, 0.98, sz * 0.31); P(g, cone(0.06, 0.2, 6), GOLDL, 2.6 + sx * 0.31, 2.05, sz * 0.31); }
      P(g, box(0.62, 0.15, 0.62), STD, 2.6, 1.77, 0); P(g, cyl(0.008, 0.008, 0.4, 4), '#888', 2.6, 2.05, 0); P(g, box(0.15, 0.08, 0.005), '#c8102e', 2.68, 2.18, 0);
      // 웨스트민스터 다리
      P(g, box(0.4, 0.08, 1.0), '#4a8a6a', -1.55, 0.18, 0.95); for (const z of [0.6, 0.95, 1.3]) P(g, cyl(0.12, 0.12, 0.38, 10, 1, false, 0, Math.PI), '#d4c8a8', -1.55, 0.04, z, { r: [0, 0, Math.PI / 2] });
    },
    colosseum(g) {
      // 콜로세움: 타원형 외벽 4층(아래 3층은 아치 80개가 줄지은 회랑, 맨 위는 작은 창이 난 벽), 층마다 돌림띠,
      // 한쪽은 바깥 벽이 무너져 안쪽 벽과 관중석이 드러나요. 가운데 모래 경기장과 지하 통로(히포게움)
      const C = '#d2b98e', CD = '#bfa47a', CL = '#e0cba2', DARK = '#6a5440';
      const RX = 1.5, RZ = 1.18, n = 44, lv = 0.3;
      P(g, cyl(1.0, 1.0, 0.03, 40), '#cdb991', 0, 0.015, 0, { s: [RX + 0.4, 1, RZ + 0.4] });
      // 안쪽 관중석(계단식 타원)
      const prof = []; for (let i = 0; i <= 6; i++) { prof.push(new THREE.Vector2(0.45 + i * 0.09, 0.02 + i * 0.13)); prof.push(new THREE.Vector2(0.45 + (i + 1) * 0.09, 0.02 + i * 0.13)); }
      P(g, new THREE.LatheGeometry(prof, 40), CD, 0, 0, 0, { s: [RX, 1, RZ] });
      P(g, cyl(0.45, 0.45, 0.02, 32), '#e2cfa0', 0, 0.03, 0, { s: [RX, 1, RZ] });
      for (let i = -2; i <= 2; i++) P(g, box(0.02, 0.05, 0.6), DARK, i * 0.13, 0.04, 0); P(g, box(1.1, 0.05, 0.02), DARK, 0, 0.04, 0);
      const ruined = (a) => { const d = ((a - 4.3) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2); return d < 1.5; };
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, x = Math.cos(a) * RX, z = Math.sin(a) * RZ, seg = Math.hypot(RX * Math.sin(a), RZ * Math.cos(a)) * (Math.PI * 2 / n) * 1.02, ang = Math.atan2(RZ * Math.cos(a), -RX * Math.sin(a));
        const levels = ruined(a) ? 2 : 4, nx = Math.cos(a) * 0.012 / RX * RX, nz = Math.sin(a) * 0.012;
        for (let L = 0; L < levels; L++) { const y = L * lv; P(g, box(seg, lv, 0.12), L % 2 ? C : CL, x, y + lv / 2, z, { r: [0, -ang, 0] });
          if (L < 3) { P(g, box(seg * 0.5, lv * 0.55, 0.13), DARK, x + nx * 5, y + lv * 0.35, z + nz * 5, { r: [0, -ang, 0] }); P(g, cyl(seg * 0.25, seg * 0.25, 0.13, 10, 1, false, -Math.PI / 2, Math.PI), DARK, x + nx * 5, y + lv * 0.62, z + nz * 5, { r: [Math.PI / 2, -ang, 0], s: [1, 1, 1] }); }
          else if (k % 2) P(g, box(seg * 0.25, lv * 0.25, 0.13), DARK, x + nx * 5, y + lv * 0.55, z + nz * 5, { r: [0, -ang, 0] });
          P(g, box(seg, 0.03, 0.15), CD, x, y + lv, z, { r: [0, -ang, 0] }); }
        if (ruined(a)) { const ri = 0.83; P(g, box(seg * ri, lv * 3, 0.1), C, x * ri, lv * 1.5, z * ri, { r: [0, -ang, 0] }); P(g, box(seg * ri * 0.45, lv * 0.5, 0.11), DARK, x * ri, lv * 2.4, z * ri, { r: [0, -ang, 0] }); }
      }
    },
    parthenon(g) {
      // 아크로폴리스: 깎아지른 바위 언덕 위 파르테논(3단 기단, 앞뒤 8개·옆 기둥 줄, 세모 박공, 무너져 비어 있는 지붕),
      // 서쪽 입구 프로필라이아, 소녀상 기둥(카리아티드)이 있는 에레크테이온
      const M = '#efe8d8', MD = '#ddd3bd', ROCK = '#b8a98c';
      P(g, cyl(1.7, 2.1, 0.65, 10), ROCK, 0, 0.32, 0, { s: [1.25, 1, 0.85] }); P(g, cyl(1.72, 1.72, 0.04, 10), '#cfc4ab', 0, 0.66, 0, { s: [1.25, 1, 0.85] });
      for (const [x, z] of [[1.6, 0.6], [-1.8, -0.3], [0.5, -1.4], [-0.9, 1.35]]) P(g, G.dode(0.35), '#a89a7e', x, 0.25, z);
      const y0 = 0.68, Wd = 1.5, Dd = 0.72;
      for (let i = 0; i < 3; i++) P(g, box(Wd + 0.2 - i * 0.06, 0.05, Dd + 0.2 - i * 0.06), MD, 0, y0 + 0.025 + i * 0.05, 0);
      const ys = y0 + 0.15, ch = 0.5;
      for (let i = 0; i < 8; i++) for (const z of [-Dd / 2, Dd / 2]) P(g, cyl(0.04, 0.047, ch, 10), M, -Wd / 2 + i * Wd / 7, ys + ch / 2, z);
      for (let i = 1; i < 6; i++) for (const x of [-Wd / 2, Wd / 2]) P(g, cyl(0.04, 0.047, ch, 10), M, x, ys + ch / 2, -Dd / 2 + i * Dd / 6);
      for (const z of [-Dd / 2, Dd / 2]) { P(g, box(Wd + 0.1, 0.06, 0.1), MD, 0, ys + ch + 0.03, z); for (let i = 0; i < 16; i++) P(g, box(0.03, 0.05, 0.005), '#bfb49c', -Wd / 2 + 0.05 + i * Wd / 15.5, ys + ch + 0.09, z + Math.sign(z) * 0.05); P(g, box(Wd + 0.12, 0.05, 0.11), MD, 0, ys + ch + 0.115, z); }
      for (const x of [-Wd / 2, Wd / 2]) { P(g, box(0.1, 0.17, Dd + 0.1), MD, x, ys + ch + 0.085, 0); P(g, T(new THREE.CylinderGeometry(0.01, 0.48, 0.18, 3), 0, 0, 0, 1, 1, 1, Math.PI / 2, 0, Math.PI / 2), M, x, ys + ch + 0.22, 0, { s: [1, 0.12, 1] }); }
      P(g, box(Wd - 0.2, 0.3, 0.3), '#d9cfb8', 0, ys + 0.15, 0);
      for (let i = 0; i < 6; i++) P(g, box(0.18, 0.08, 0.16), '#cfc4ab', -0.9 + i * 0.35 + Math.sin(i) * 0.1, 0.72, 0.7 + Math.cos(i * 2) * 0.1);
      // 프로필라이아
      const px = -1.6; P(g, box(0.55, 0.08, 0.75), MD, px, 0.7, 0); for (let i = 0; i < 6; i++) P(g, cyl(0.03, 0.035, 0.38, 8), M, px + 0.25, 0.92, -0.3 + i * 0.12); P(g, box(0.12, 0.06, 0.78), MD, px + 0.25, 1.13, 0); for (const sz of [-1, 1]) P(g, box(0.4, 0.4, 0.18), M, px - 0.08, 0.9, sz * 0.38);
      // 에레크테이온과 카리아티드
      const ex = 0.75, ez = -0.75; P(g, box(0.55, 0.35, 0.3), M, ex, 0.85, ez); P(g, box(0.25, 0.04, 0.18), MD, ex - 0.15, 0.93, ez - 0.22);
      for (let i = 0; i < 4; i++) { P(g, cyl(0.018, 0.022, 0.18, 6), M, ex - 0.25 + i * 0.065, 0.81, ez - 0.27); P(g, sph(0.02, 6, 4), M, ex - 0.25 + i * 0.065, 0.92, ez - 0.27); }
    },
    brandenburg(g) {
      // 브란덴부르크 문: 사암 기단 위 세로 홈이 난 도리스식 기둥이 앞뒤 6개씩(통로 다섯), 기둥 사이 칸막이 벽,
      // 트리글리프 띠의 엔타블러처, 계단처럼 물러나는 다락층, 꼭대기 청동 콰드리가(네 말이 끄는 전차와 빅토리아 여신), 양옆 작은 초소
      const S = '#dccba3', SD = '#c7b48a', BR = '#4f8a6e';
      P(g, box(4.0, 0.03, 2.0), '#bdb8ae', 0, 0.015, 0);
      P(g, box(2.3, 0.1, 0.75), SD, 0, 0.08, 0);
      const xs = [-1.05, -0.63, -0.21, 0.21, 0.63, 1.05];
      for (const x of xs) for (const z of [-0.28, 0.28]) { P(g, cyl(0.06, 0.068, 0.92, 12), S, x, 0.59, z); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; P(g, box(0.008, 0.9, 0.008), SD, x + Math.cos(a) * 0.066, 0.59, z + Math.sin(a) * 0.066); } P(g, box(0.15, 0.03, 0.15), SD, x, 1.06, z); }
      for (const x of xs) P(g, box(0.1, 0.86, 0.5), S, x, 0.56, 0);
      P(g, box(2.34, 0.1, 0.78), S, 0, 1.12, 0); P(g, box(2.36, 0.12, 0.8), SD, 0, 1.23, 0);
      for (let i = 0; i < 24; i++) for (const z of [-0.401, 0.401]) P(g, box(0.035, 0.1, 0.004), '#a99670', -1.12 + i * 0.097, 1.23, z);
      P(g, box(2.4, 0.04, 0.84), S, 0, 1.31, 0);
      P(g, box(1.6, 0.18, 0.7), S, 0, 1.42, 0); P(g, box(1.0, 0.1, 0.6), SD, 0, 1.56, 0); for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) P(g, box(0.12, 0.05, 0.7), SD, sx * (0.86 - i * 0.07), 1.35 + i * 0.05, 0);
      // 콰드리가
      const q = new THREE.Group(); q.position.set(0, 1.61, 0); g.add(q);
      for (let i = 0; i < 4; i++) { const x = -0.21 + i * 0.14; P(q, box(0.06, 0.08, 0.2), BR, x, 0.12, 0.08); for (const z of [0.0, 0.16]) P(q, box(0.02, 0.09, 0.02), BR, x, 0.04, z); P(q, box(0.04, 0.09, 0.05), BR, x, 0.2, 0.2, { r: [-0.5, 0, 0] }); P(q, box(0.04, 0.04, 0.08), BR, x, 0.25, 0.25); }
      P(q, box(0.26, 0.1, 0.1), BR, 0, 0.08, -0.08); P(q, cyl(0.04, 0.05, 0.22, 8), BR, 0, 0.24, -0.08); P(q, sph(0.035, 6, 4), BR, 0, 0.38, -0.08);
      for (const sx of [-1, 1]) P(q, box(0.12, 0.02, 0.05), BR, sx * 0.08, 0.32, -0.12, { r: [0.4, 0, sx * 0.3] });
      P(q, cyl(0.008, 0.008, 0.36, 4), BR, 0.06, 0.42, -0.05); P(q, new THREE.TorusGeometry(0.04, 0.008, 4, 10), BR, 0.06, 0.6, -0.05, { r: [Math.PI / 2, 0, 0] }); P(q, box(0.06, 0.01, 0.01), BR, 0.06, 0.66, -0.05); P(q, box(0.01, 0.06, 0.01), BR, 0.06, 0.66, -0.05);
      // 양옆 초소(작은 신전)
      for (const sx of [-1, 1]) { const x = sx * 1.6; P(g, box(0.55, 0.45, 0.5), S, x, 0.27, 0); for (const zz of [0.28]) for (const ox of [-0.18, -0.06, 0.06, 0.18]) P(g, cyl(0.025, 0.028, 0.4, 8), S, x + ox, 0.25, zz); P(g, box(0.6, 0.06, 0.62), SD, x, 0.53, 0.03); P(g, T(new THREE.CylinderGeometry(0.01, 0.32, 0.14, 3), 0, 0, 0, 1, 1, 1, Math.PI / 2, 0, 0), S, x, 0.62, 0.03, { s: [1, 1, 0.9] }); }
    },
    sagrada(g) {
      // 사그라다 파밀리아: 앞(탄생의 파사드)과 뒤(수난의 파사드)에 각 네 개의 종탑(위로 갈수록 가늘어지는 포물선 탑, 나선 창,
      // 꼭대기의 알록달록한 모자이크 장식), 가운데 가장 높은 예수 탑(빛나는 십자가), 성모 마리아 탑의 별, 네 복음서 탑, 본당의 첨탑 장식
      const S = '#c9b48a', SD = '#b39d72', SL = '#dccaa2';
      P(g, box(1.7, 0.75, 1.3), S, 0, 0.38, 0); P(g, box(1.2, 0.4, 0.9), SL, 0, 0.95, 0); for (let i = 0; i < 9; i++) for (const sz of [-1, 1]) P(g, cone(0.04, 0.22, 6), SD, -0.8 + i * 0.2, 0.86, sz * 0.66);
      for (let i = 0; i < 5; i++) P(g, cyl(0.03, 0.03, 0.6, 6), SD, -0.6 + i * 0.3, 0.3, 0.66);
      const tower = (x, z, h, r, top) => { const prof = []; for (let i = 0; i <= 12; i++) { const t = i / 12; prof.push(new THREE.Vector2(r * Math.sqrt(1 - t * 0.92) * (1 + 0.05 * Math.sin(t * 30)), t * h)); } P(g, new THREE.LatheGeometry(prof, 12), S, x, 0.7, z);
        for (let k = 0; k < 10; k++) { const t = k / 10, rr = r * Math.sqrt(1 - t * 0.92); P(g, new THREE.TorusGeometry(rr + 0.005, 0.008, 4, 12), SD, x, 0.75 + t * h, z, { r: [Math.PI / 2, 0, 0] }); for (let j = 0; j < 3; j++) { const a = j * 2.1 + k * 0.6; P(g, box(0.02, 0.04, 0.01), '#5a4a38', x + Math.cos(a) * rr, 0.78 + t * h, z + Math.sin(a) * rr, { r: [0, -a + Math.PI / 2, 0] }); } }
        if (top) { P(g, cyl(0.02, 0.035, 0.12, 6), '#e6a23c', x, 0.76 + h, z); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; P(g, sph(0.025, 6, 4), ['#d64545', '#ffcf5a', '#7cc35a', '#3b82c4', '#ffffff', '#e57fa0'][k], x + Math.cos(a) * 0.035, 0.86 + h, z + Math.sin(a) * 0.035); } P(g, box(0.012, 0.08, 0.012), '#ffffff', x, 0.96 + h, z); P(g, box(0.06, 0.012, 0.012), '#ffffff', x, 0.97 + h, z); } };
      for (const sz of [1, -1]) { tower(-0.42, sz * 0.62, 1.55, 0.13, true); tower(-0.15, sz * 0.62, 1.75, 0.14, true); tower(0.15, sz * 0.62, 1.75, 0.14, true); tower(0.42, sz * 0.62, 1.55, 0.13, true); }
      for (const [x, z] of [[0.35, 0.3], [-0.35, 0.3], [0.35, -0.3], [-0.35, -0.3]]) tower(x, z, 1.7, 0.12, false);
      tower(0.62, 0, 1.75, 0.15, false); P(g, sph(0.07, 8, 6), '#bfe3ff', 0.62, 2.55, 0); for (let k = 0; k < 6; k++) P(g, cone(0.025, 0.12, 4), '#dff1ff', 0.62 + Math.cos(k) * 0.08, 2.55 + Math.sin(k) * 0.08, 0, { r: [0, 0, k - Math.PI / 2] });
      tower(0, 0, 2.5, 0.22, false); P(g, box(0.05, 0.4, 0.05), '#ffffff', 0, 3.45, 0); P(g, box(0.3, 0.05, 0.05), '#ffffff', 0, 3.5, 0); P(g, box(0.05, 0.05, 0.3), '#ffffff', 0, 3.5, 0);
      P(g, box(1.8, 0.03, 1.8), '#bdb8ae', 0, 0.015, 0);
    },
    kremlin(g) {
      // 붉은 광장: 성 바실리 대성당(가운데 높은 천막 지붕 탑과 금빛 작은 돔, 둘레 여덟 예배당의 줄무늬·소용돌이 양파 돔,
      // 붉은 벽돌에 흰 장식, 흰 돌 기단), 시계와 붉은 별의 스파스카야 탑, 제비꼬리 모양 톱니 크렘린 성벽, 레닌 묘
      const BR = '#a8432f', BRD = '#8f3524', WH = '#efe9dc', CB = '#9a9a96';
      P(g, box(3.8, 0.03, 3.2), CB, 0, 0.015, 0);
      const sb = new THREE.Group(); sb.position.set(-0.3, 0, 0.6); g.add(sb);
      P(sb, box(1.3, 0.22, 1.3), WH, 0, 0.11, 0); P(sb, box(1.1, 0.3, 1.1), BR, 0, 0.37, 0);
      for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; P(sb, box(0.18, 0.18, 0.01), WH, Math.cos(a) * 0.56, 0.38, Math.sin(a) * 0.56, { r: [0, -a + Math.PI / 2, 0] }); }
      P(sb, cyl(0.17, 0.2, 0.45, 8), BR, 0, 0.75, 0); for (let i = 0; i < 3; i++) P(sb, cyl(0.19 - i * 0.02, 0.19 - i * 0.02, 0.04, 8), WH, 0, 0.6 + i * 0.12, 0);
      P(sb, cone(0.17, 0.75, 8), '#c4623a', 0, 1.35, 0); for (let i = 0; i < 6; i++) P(sb, cyl(0.17 * (1 - i / 6) + 0.01, 0.17 * (1 - i / 6) + 0.01, 0.015, 8), WH, 0, 1.0 + i * 0.12, 0);
      PM(sb, onion(0.07, 0.15, 10), new THREE.MeshStandardMaterial({ color: '#e0b440', metalness: 0.4, roughness: 0.4 }), 0, 1.72, 0);
      const domes = [['#2f8f5b', '#ffcf5a', 6, 30], ['#d64545', '#ffffff', 8, 40], ['#2f6fd0', '#ffffff', 6, 0], ['#e9a23b', '#2f8f5b', 8, 30], ['#2f8f8f', '#ffcf5a', 5, 50], ['#c84b9e', '#ffcf5a', 6, 20], ['#7cc35a', '#d64545', 7, 35], ['#d9b13b', '#2f6fd0', 6, 25]];
      domes.forEach(([c1, c2, n, tw], k) => { const a = k / 8 * Math.PI * 2, big = k % 2 === 0, r = big ? 0.42 : 0.38, x = Math.cos(a) * r, z = Math.sin(a) * r, h = big ? 0.5 : 0.36, dr = big ? 0.13 : 0.1;
        P(sb, cyl(dr * 0.75, dr * 0.85, h, 8), BR, x, 0.52 + h / 2, z); P(sb, cyl(dr * 0.85, dr * 0.85, 0.03, 8), WH, x, 0.52 + h - 0.03, z);
        PM(sb, onion(dr, dr * 2.2, 14), stripeMat(c1, c2, n, tw), x, 0.52 + h, z); P(sb, cyl(0.006, 0.006, 0.12, 4), GOLD, x, 0.52 + h + dr * 2.2 + 0.04, z); });
      P(sb, box(0.18, 0.4, 0.18), BR, 0.75, 0.2, 0.45); P(sb, cone(0.13, 0.35, 8), '#2f6e4a', 0.75, 0.58, 0.45);
      // 스파스카야 탑과 성벽
      const tx = 1.25, tz = -0.9;
      P(g, box(0.36, 0.95, 0.36), BR, tx, 0.48, tz); P(g, box(0.3, 0.3, 0.3), BRD, tx, 1.1, tz); for (let r = 0; r < 4; r++) { const a = r * Math.PI / 2; P(g, cyl(0.09, 0.09, 0.012, 14), WH, tx + Math.sin(a) * 0.155, 1.08, tz + Math.cos(a) * 0.155, { r: [Math.PI / 2, 0, -a] }); P(g, new THREE.TorusGeometry(0.09, 0.012, 4, 14), GOLD, tx + Math.sin(a) * 0.157, 1.08, tz + Math.cos(a) * 0.157, { r: [0, a, 0] }); }
      P(g, box(0.24, 0.2, 0.24), WH, tx, 1.35, tz); P(g, cone(0.15, 0.55, 8), '#2f6e4a', tx, 1.72, tz);
      const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.03 : 0.075; i ? star.lineTo(Math.cos(a) * r, Math.sin(a) * r) : star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      const st = P(g, new THREE.ExtrudeGeometry(star, { depth: 0.02, bevelEnabled: false }), '#e0302a', tx, 2.07, tz); st.material = st.material.clone(); st.material.emissive = new THREE.Color('#c01818'); st.material.emissiveIntensity = 0.5;
      for (const [x0, z0, x1, z1] of [[-1.8, -0.9, tx - 0.18, -0.9], [tx + 0.18, -0.9, 1.8, -0.9]]) { const L = x1 - x0; P(g, box(L, 0.35, 0.14), BR, (x0 + x1) / 2, 0.18, z0); for (let i = 0; i < Math.floor(L / 0.12); i++) { const x = x0 + 0.06 + i * 0.12; P(g, box(0.07, 0.08, 0.14), BR, x, 0.39, z0); P(g, box(0.025, 0.04, 0.14), CB, x, 0.43, z0); } }
      P(g, box(0.5, 0.12, 0.3), '#5a2a22', 0.3, 0.06, -0.6); P(g, box(0.36, 0.1, 0.22), '#4a2018', 0.3, 0.17, -0.6); P(g, box(0.22, 0.08, 0.14), '#3a1812', 0.3, 0.26, -0.6);
    },
    itchan(g) {
      // 히바 이찬칼라: 진흙 벽돌의 두꺼운 성벽(위로 갈수록 좁아지고 톱니 모양), 미완성으로 남은 굵고 짧은 칼타 미노르 첨탑
      // (청록·흰 체크무늬와 글씨 띠의 타일), 높고 가느다란 이슬람 호자 첨탑, 둥근 두 탑 꼭대기에 청록 지그재그 타일 돔을 얹은 성문,
      // 파란 타일 틀의 아치 정문(피시타크)을 가진 무함마드 아민 칸 마드라사, 흙빛 작은 돔 집들
      const MUD = '#d9b98c', MUDD = '#c7a274', BRK = '#d6b27a', TQ = '#2aa3b8', DB = '#2c4f9e';
      const tex = (draw, rep) => { const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const c = cv.getContext('2d'); draw(c); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(rep || 1, 1); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }); };
      const checker = (a, b, n) => tex((c) => { c.fillStyle = a; c.fillRect(0, 0, 128, 64); c.fillStyle = b; const w = 128 / n; for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) c.fillRect(i * w, j * 16, w, 16); }, 6);
      const zig = tex((c) => { c.fillStyle = '#f4f4ef'; c.fillRect(0, 0, 128, 64); c.strokeStyle = '#1f7f99'; c.lineWidth = 6; for (let r = 0; r < 4; r++) { c.beginPath(); for (let i = 0; i <= 8; i++) c.lineTo(i * 16, r * 16 + (i % 2 ? 4 : 12)); c.stroke(); } }, 3);
      const callig = tex((c) => { c.fillStyle = DB; c.fillRect(0, 0, 128, 64); c.fillStyle = '#ffffff'; c.fillRect(0, 4, 128, 4); c.fillRect(0, 56, 128, 4); for (let i = 0; i < 24; i++) { c.fillRect(i * 5.3 + 1, 18 + (i % 3) * 4, 2, 28 - (i % 3) * 8); c.fillRect(i * 5.3, 38, 5, 2); } }, 5);
      const plain = (col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.55 });
      // 바닥(포석 광장)
      P(g, box(4.4, 0.03, 3.6), '#e6dccb', 0, 0.015, 0);
      // 칼타 미노르: 굵게 위로 좁아지는 미완성 첨탑
      const kx = -0.35, kz = -0.35, KH = 1.9, R0 = 0.5, R1 = 0.36;
      const bands = [[0.12, plain('#2e8fa8')], [0.16, checker('#2a8fb0', '#cfe6ea', 12)], [0.04, plain('#1d5f8a')], [0.16, checker('#3fb0b8', '#d6e8ea', 12)], [0.04, plain('#c89a5a')], [0.16, checker('#2a7fb5', '#d6e8ea', 12)], [0.04, plain('#1d5f8a')], [0.1, plain('#2aa3b8')], [0.07, callig], [0.11, plain('#2797b4')]];
      let y = 0.02; const tot = bands.reduce((a, b) => a + b[0], 0);
      for (const [f, m] of bands) { const h = KH * f / tot, r0 = R0 - (R0 - R1) * (y / KH), r1 = R0 - (R0 - R1) * ((y + h) / KH); PM(g, new THREE.CylinderGeometry(r1, r0, h, 28), m, kx, y + h / 2, kz); y += h; }
      P(g, cyl(R1 + 0.01, R1 + 0.01, 0.03, 28), '#e9f3f2', kx, y, kz); P(g, cyl(R1 - 0.03, R1 - 0.03, 0.02, 28), '#1d5f8a', kx, y + 0.02, kz);
      // 이슬람 호자 첨탑(뒤쪽, 가늘고 높음)
      const ix = 1.2, iz = -1.3; for (let i = 0; i < 9; i++) { const h = 0.3, r0 = 0.2 - i * 0.012, r1 = 0.2 - (i + 1) * 0.012; PM(g, new THREE.CylinderGeometry(r1, r0, h, 16), i % 2 ? plain(BRK) : checker('#2a8fb0', '#f2f2ea', 8), ix, 0.15 + i * h, iz); }
      P(g, cyl(0.14, 0.11, 0.18, 12), BRK, ix, 2.85, iz); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; P(g, box(0.04, 0.1, 0.01), '#4a3a28', ix + Math.cos(a) * 0.14, 2.86, iz + Math.sin(a) * 0.14, { r: [0, -a + Math.PI / 2, 0] }); }
      P(g, sph(0.12, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), TQ, ix, 2.94, iz); P(g, cyl(0.008, 0.008, 0.12, 4), GOLD, ix, 3.1, iz);
      // 성벽(앞쪽 오른편): 아래가 두껍고 위로 좁아지는 흙벽 + 톱니
      const wall = (x0, x1, z, h) => { const L = x1 - x0; const sh = new THREE.Shape(); sh.moveTo(-0.22, 0); sh.lineTo(0.22, 0); sh.lineTo(0.07, h); sh.lineTo(-0.07, h); sh.lineTo(-0.22, 0); P(g, new THREE.ExtrudeGeometry(sh, { depth: L, bevelEnabled: false }).rotateY(Math.PI / 2), MUD, x0, 0, z); for (let i = 0; i < Math.floor(L / 0.11); i++) P(g, box(0.06, 0.07, 0.14), MUDD, x0 + 0.06 + i * 0.11, h + 0.035, z); };
      wall(-0.1, 1.55, 0.45, 0.75);
      // 성문(두 원통 탑 + 청록 지그재그 타일 돔 + 아치 문)
      const gx = 1.95, gz = 0.6;
      for (const sx of [-1, 1]) { const x = gx + sx * 0.32; P(g, cyl(0.17, 0.2, 1.0, 16), BRK, x, 0.5, gz); for (let k = 0; k < 4; k++) P(g, cyl(0.2 - k * 0.007, 0.2 - k * 0.007, 0.02, 16), MUDD, x, 0.25 + k * 0.2, gz);
        P(g, cyl(0.19, 0.17, 0.15, 16), BRK, x, 1.08, gz); for (let k = 0; k < 5; k++) { const a = Math.PI / 2 + (k - 2) * 0.5; P(g, box(0.05, 0.1, 0.01), '#4a3a28', x + Math.cos(a) * 0.19, 1.08, gz + Math.sin(a) * 0.19, { r: [0, -a + Math.PI / 2, 0] }); }
        PM(g, new THREE.CylinderGeometry(0.17, 0.17, 0.26, 16), zig, x, 1.29, gz); P(g, sph(0.17, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), TQ, x, 1.42, gz, { s: [1, 1.25, 1] }); }
      P(g, box(0.5, 1.0, 0.36), BRK, gx, 0.5, gz - 0.02); P(g, box(0.56, 0.07, 0.38), MUDD, gx, 1.03, gz - 0.02);
      const arch = (w, h) => { const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(-w / 2, h * 0.62); sh.quadraticCurveTo(-w / 2, h * 0.9, 0, h); sh.quadraticCurveTo(w / 2, h * 0.9, w / 2, h * 0.62); sh.lineTo(w / 2, 0); sh.lineTo(-w / 2, 0); return new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: false }); };
      P(g, arch(0.26, 0.6), '#5a3e26', gx, 0.0, gz + 0.16);
      // 마드라사(왼쪽 뒤): 2층 아치 회랑 벽 + 파란 타일 틀의 높은 정문 + 모서리 작은 첨탑
      const mx = -1.45, mz = -0.9;
      P(g, box(1.5, 0.75, 0.9), BRK, mx, 0.38, mz); for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) P(g, arch(0.14, 0.26), i % 2 ? '#3a5a8a' : '#e8e0cc', mx - 0.63 + i * 0.25, 0.08 + r * 0.34, mz + 0.45);
      for (const sx of [-1, 1]) { const x = mx + sx * 0.78; P(g, cyl(0.07, 0.09, 0.95, 10), BRK, x, 0.48, mz + 0.45); PM(g, new THREE.CylinderGeometry(0.075, 0.075, 0.14, 10), checker('#2a8fb0', '#f2f2ea', 6), x, 0.9, mz + 0.45); P(g, sph(0.075, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), TQ, x, 0.97, mz + 0.45, { s: [1, 1.3, 1] }); }
      const px = mx + 1.05; P(g, box(0.6, 1.15, 0.3), BRK, px, 0.58, mz + 0.35); P(g, box(0.5, 1.0, 0.02), DB, px, 0.55, mz + 0.51); P(g, box(0.42, 0.06, 0.02), '#f2f2ea', px, 0.98, mz + 0.525); P(g, arch(0.3, 0.72), '#1d2f55', px, 0.06, mz + 0.52); P(g, arch(0.22, 0.6), '#3a2a1a', px, 0.06, mz + 0.535);
      P(g, sph(0.3, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), MUD, mx - 0.3, 0.75, mz - 0.1);
      // 흙빛 작은 돔 집과 기와 없는 평지붕 집들
      P(g, box(0.7, 0.35, 0.45), BRK, 0.75, 0.18, 1.05); for (const x of [0.58, 0.92]) P(g, sph(0.15, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), MUD, x, 0.35, 1.05);
      P(g, box(1.3, 0.45, 0.55), BRK, -1.2, 0.23, 1.0); for (let i = 0; i < 6; i++) P(g, box(0.07, 0.09, 0.07), MUDD, -1.78 + i * 0.23, 0.5, 1.27); for (let i = 0; i < 3; i++) P(g, box(0.14, 0.17, 0.01), '#7a5232', -1.55 + i * 0.35, 0.22, 1.28);
      for (let i = 0; i < 4; i++) P(g, box(0.18, 0.13, 0.01), ['#c8453a', '#e6c06a', '#b8342e', '#efe0b0'][i], -1.6 + i * 0.22, 0.08, 1.4);
    },
    potala(g) {
      // 포탈라궁: 라싸의 붉은 언덕(마르포리) 위에 아래가 넓고 위로 좁아지는 흰 벽의 백궁이 층층이 들어서고,
      // 가운데 가장 높은 곳에 진홍색 홍궁(꼭대기에 짙은 갈색 띠), 그 위 금빛 지붕들, 언덕을 지그재그로 오르는 흰 계단, 앞의 연못과 나무
      const winTex = (bg, n, m) => { const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128; const c = cv.getContext('2d'); c.fillStyle = bg; c.fillRect(0, 0, 128, 128); for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5) * 128 / n, y = (j + 0.5) * 128 / m, w = 128 / n * 0.42, h = 128 / m * 0.5; c.fillStyle = '#1c1612'; c.beginPath(); c.moveTo(x - w * 0.75, y + h / 2); c.lineTo(x + w * 0.75, y + h / 2); c.lineTo(x + w / 2, y - h / 2); c.lineTo(x - w / 2, y - h / 2); c.fill(); c.fillStyle = '#5a3a24'; c.fillRect(x - w * 0.55, y - h / 2 - 3, w * 1.1, 3); } const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }); };
      const WH = '#f3efe6', RED = '#9c2f2a', PEN = '#5a2e22', GOLDR = '#e0b03c';
      // 경사진 벽(위로 좁아짐) 블록: 창문 무늬 옆면 + 평평한 지붕
      const block = (x, y, z, w, h, d, mat, top) => { const geo = new THREE.BoxGeometry(w, h, d); const pos = geo.attributes.position; for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0) { pos.setX(i, pos.getX(i) * 0.93); pos.setZ(i, pos.getZ(i) * 0.9); } geo.computeVertexNormals(); PM(g, geo, mat, x, y + h / 2, z); P(g, box(w * 0.95, 0.03, d * 0.92), top || '#e8e2d2', x, y + h + 0.015, z); P(g, box(w * 0.94, 0.04, 0.01), PEN, x, y + h - 0.03, z + d * 0.45 + 0.005); };
      // 연못과 둔치
      P(g, box(4.8, 0.06, 1.0), '#5c8fb0', 0, 0.03, 1.8); P(g, box(4.6, 0.04, 0.12), '#cfc8b8', 0, 0.02, 1.27);
      for (let i = 0; i < 9; i++) { const x = -2.0 + i * 0.5; P(g, cyl(0.02, 0.03, 0.18, 5), '#6b4a2e', x, 0.09, 1.1); P(g, G.ball(0.15, 0), i % 3 === 1 ? '#d6a83a' : '#6f9a4a', x, 0.3, 1.1); }
      // 마르포리 언덕
      P(g, cyl(1.5, 2.3, 0.8, 9), '#8f7a62', 0, 0.4, -0.45, { s: [1.2, 1, 0.7] }); P(g, cyl(1.25, 1.5, 0.08, 9), '#7f8a55', 0, 0.8, -0.45, { s: [1.2, 1, 0.7] });
      for (const [x, z] of [[-1.7, 0.3], [-1.1, 0.55], [1.5, 0.35], [0.9, 0.6], [-0.4, 0.75]]) P(g, G.dode(0.32), '#7d9a52', x, 0.25, z, { s: [1, 0.6, 1] });
      // 아래쪽 흰 담과 지그재그 계단
      const wM = winTex(WH, 10, 3);
      block(0, 0.02, 0.95, 3.6, 0.28, 0.12, wM); for (const sx of [-1, 1]) block(sx * 1.85, 0.02, 0.6, 0.35, 0.4, 0.4, winTex(WH, 3, 3));
      const stair = (x0, y0, z0, x1, y1, z1) => { const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, hz = Math.hypot(dx, dz); const sg = new THREE.Group(); sg.position.set((x0 + x1) / 2, (y0 + y1) / 2 + 0.03, (z0 + z1) / 2); sg.rotation.y = Math.atan2(dx, dz); g.add(sg); P(sg, box(0.1, 0.05, Math.hypot(hz, dy)), WH, 0, 0, 0, { r: [-Math.atan2(dy, hz), 0, 0] }); };
      stair(-1.75, 0.3, 0.85, -0.7, 0.55, 0.62); stair(-0.7, 0.55, 0.62, -1.55, 0.75, 0.45); stair(1.75, 0.3, 0.85, 0.7, 0.55, 0.62); stair(0.7, 0.55, 0.62, 1.55, 0.75, 0.45);
      const n0 = g.children.length;
      // 백궁(동·서 양쪽으로 층층이)
      const bM = winTex(WH, 8, 4), bM2 = winTex(WH, 6, 3);
      block(-1.15, 0.9, -0.1, 1.0, 0.55, 0.7, bM); block(1.15, 0.9, -0.1, 1.0, 0.55, 0.7, bM);
      block(-1.0, 1.45, -0.2, 0.75, 0.38, 0.55, bM2); block(1.05, 1.45, -0.2, 0.8, 0.45, 0.55, bM2);
      block(-0.45, 1.0, -0.3, 0.6, 0.7, 0.8, bM); block(0.5, 1.0, -0.3, 0.6, 0.7, 0.8, bM);
      block(1.5, 1.9, -0.3, 0.4, 0.3, 0.4, bM2); block(-1.4, 1.83, -0.3, 0.35, 0.25, 0.4, bM2);
      // 홍궁(가운데, 가장 높음)
      const rM = winTex(RED, 7, 5);
      block(0, 1.6, -0.45, 1.05, 0.85, 0.8, rM, '#e8e2d2');
      P(g, box(1.0, 0.14, 0.78), PEN, 0, 2.38, -0.45); P(g, box(1.02, 0.03, 0.8), WH, 0, 2.46, -0.45);
      for (const sx of [-1, 1]) block(sx * 0.62, 1.6, -0.4, 0.22, 0.75, 0.7, winTex(WH, 2, 5));
      for (let i = 0; i < 5; i++) P(g, cyl(0.025, 0.025, 0.08, 6), GOLDR, -0.4 + i * 0.2, 2.52, -0.06);
      // 금빛 지붕(중국식 처마의 작은 전각)
      const goldRoof = (x, z, w) => { P(g, box(w * 0.8, 0.1, w * 0.8), RED, x, 2.52, z); P(g, cone(w * 0.75, w * 0.4, 4), GOLDR, x, 2.57 + w * 0.2, z, { r: [0, Math.PI / 4, 0] }); P(g, cyl(0.02, 0.04, 0.12, 6), GOLDR, x, 2.63 + w * 0.4, z); };
      goldRoof(-0.25, -0.6, 0.32); goldRoof(0.2, -0.55, 0.3); goldRoof(0.35, -0.25, 0.22); goldRoof(-0.38, -0.25, 0.2);
      for (const sx of [-1, 1]) P(g, cyl(0.03, 0.05, 0.16, 8), GOLDR, sx * 0.5, 2.56, -0.08);
      for (let i = n0; i < g.children.length; i++) { const c = g.children[i]; c.position.y -= 0.42; c.position.x *= 1.05; c.scale.x *= 1.05; }
    },
    chinggis(g) {
      // 칭기스칸 기마상(천진볼독): 초원 언덕 위 2층 원형의 흰 기념관(기둥과 아치 창, 정면 현관), 노란 길,
      // 그 위에 스테인리스강으로 번쩍이는 말과 칭기스칸(금빛 채찍을 쥐고 고향인 동쪽을 바라봄)
      const ST = new THREE.MeshStandardMaterial({ color: '#e4e8ec', metalness: 0.25, roughness: 0.3, emissive: '#5a6066', emissiveIntensity: 0.35 }), STD = new THREE.MeshStandardMaterial({ color: '#b9c0c7', metalness: 0.25, roughness: 0.4, emissive: '#3a4046', emissiveIntensity: 0.3 });
      const GLD = new THREE.MeshStandardMaterial({ color: '#e0b13c', metalness: 0.5, roughness: 0.3, emissive: '#7a5a10', emissiveIntensity: 0.3 });
      const MB = '#f1ece0', MBD = '#ddd5c2';
      P(g, cyl(1.6, 2.6, 0.35, 16), '#7fae4a', 0, 0.17, 0); P(g, box(0.28, 0.02, 1.4), '#e3c36a', 0, 0.2, 1.75, { r: [0.22, 0, 0] });
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + 0.3; P(g, cone(0.06, 0.22, 6), '#3f7f4a', Math.cos(a) * 1.75, 0.45, Math.sin(a) * 1.75); }
      const y1 = 0.35; P(g, cyl(1.15, 1.18, 0.05, 40), MBD, 0, y1 + 0.025, 0); P(g, cyl(1.08, 1.08, 0.5, 40), MB, 0, y1 + 0.3, 0);
      for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; P(g, cyl(0.03, 0.035, 0.5, 8), '#f7f3ea', Math.cos(a) * 1.11, y1 + 0.3, Math.sin(a) * 1.11);
        const b = a + Math.PI / 28, x = Math.cos(b) * 1.085, z = Math.sin(b) * 1.085; P(g, box(0.12, 0.2, 0.01), '#7fa4b8', x, y1 + 0.27, z, { r: [0, -b + Math.PI / 2, 0] }); P(g, cyl(0.06, 0.06, 0.012, 10, 1, false, 0, Math.PI), '#7fa4b8', x, y1 + 0.37, z, { r: [Math.PI / 2, 0, -b + Math.PI / 2] }); }
      P(g, cyl(1.18, 1.14, 0.08, 40), MBD, 0, y1 + 0.59, 0);
      P(g, cyl(0.88, 0.9, 0.3, 40), MB, 0, y1 + 0.78, 0); for (let k = 0; k < 20; k++) { const a = k / 20 * Math.PI * 2; P(g, box(0.1, 0.07, 0.01), '#9fb0b8', Math.cos(a) * 0.9, y1 + 0.8, Math.sin(a) * 0.9, { r: [0, -a + Math.PI / 2, 0] }); }
      P(g, cyl(0.95, 0.9, 0.06, 40), MBD, 0, y1 + 0.96, 0);
      P(g, box(0.42, 0.06, 0.3), MBD, 0, y1 + 0.58, 1.2); for (const sx of [-1, 1]) for (const dz of [0, 0.22]) P(g, cyl(0.025, 0.025, 0.5, 8), '#f7f3ea', sx * 0.17, y1 + 0.3, 1.1 + dz); P(g, box(0.2, 0.3, 0.01), '#4a3a2e', 0, y1 + 0.2, 1.1);
      P(g, box(0.42, 0.03, 0.04), '#c9c2b0', 0, y1 + 0.1, 1.32);
      // ── 말: 몸통(가슴·배·엉덩이), 관절로 이어진 네 다리, 앞으로 숙인 목과 머리, 갈기, 꼬리, 안장
      const sg = new THREE.Group(); sg.position.set(0, y1 + 0.99, 0); sg.scale.setScalar(1.7); g.add(sg);
      ball(sg, ST, [0, 0.62, 0.02], 0.19).scale.set(0.9, 0.95, 1.75);
      ball(sg, ST, [0, 0.66, 0.26], 0.165).scale.set(0.95, 1.05, 1); ball(sg, ST, [0, 0.66, -0.24], 0.17).scale.set(1.0, 1.0, 1);
      for (const [x, z, hind] of [[0.085, 0.27, 0], [-0.085, 0.27, 0], [0.09, -0.26, 1], [-0.09, -0.26, 1]]) {
        const top = [x, 0.6, z], knee = [x, 0.3, z + (hind ? -0.03 : 0.01)], ank = [x, 0.07, z + (hind ? -0.01 : 0)];
        seg(sg, ST, top, knee, hind ? 0.065 : 0.055, 0.035); ball(sg, ST, knee, 0.036); seg(sg, ST, knee, ank, 0.025, 0.022); ball(sg, STD, ank, 0.028); seg(sg, STD, ank, [x, 0, ank[2] + 0.015], 0.034, 0.04);
      }
      const nb = [0, 0.72, 0.33], nt = [0, 0.98, 0.47];
      seg(sg, ST, nb, nt, 0.1, 0.065); ball(sg, ST, nt, 0.068);
      const head = new THREE.Group(); head.position.set(0, 0.98, 0.5); head.rotation.x = 1.05; sg.add(head);
      PM(head, new THREE.BoxGeometry(0.1, 0.1, 0.26), ST, 0, 0, 0.1); PM(head, new THREE.BoxGeometry(0.085, 0.085, 0.08), ST, 0, -0.005, 0.24);
      for (const sx of [-1, 1]) { PM(head, new THREE.ConeGeometry(0.022, 0.08, 5), ST, sx * 0.035, 0.07, -0.01, { r: [-0.4, 0, sx * 0.15] }); PM(head, new THREE.BoxGeometry(0.01, 0.02, 0.02), STD, sx * 0.05, 0.02, 0.05); }
      PM(head, new THREE.TorusGeometry(0.06, 0.008, 4, 12), STD, 0, 0, 0.17, { s: [1, 1.1, 1] }); seg(sg, STD, [0.05, 0.86, 0.6], [0.12, 0.8, 0.12], 0.006);
      seg(sg, STD, [-0.05, 0.86, 0.6], [-0.12, 0.8, 0.12], 0.006);
      for (let i = 0; i < 7; i++) { const t = i / 6; PM(sg, new THREE.BoxGeometry(0.035, 0.07, 0.06), STD, 0, 0.77 + t * 0.26 + 0.06, 0.33 + t * 0.16, { r: [0.5, 0, 0] }); }
      seg(sg, ST, [0, 0.72, -0.38], [0, 0.6, -0.46], 0.045, 0.05); seg(sg, ST, [0, 0.6, -0.46], [0, 0.2, -0.5], 0.05, 0.03);
      PM(sg, new THREE.BoxGeometry(0.4, 0.03, 0.36), STD, 0, 0.79, 0.0); for (const sx of [-1, 1]) { PM(sg, new THREE.BoxGeometry(0.01, 0.16, 0.3), STD, sx * 0.17, 0.7, 0.0); seg(sg, STD, [sx * 0.15, 0.6, 0.02], [sx * 0.17, 0.45, 0.06], 0.004); PM(sg, new THREE.BoxGeometry(0.05, 0.015, 0.05), STD, sx * 0.17, 0.44, 0.07); }
      PM(sg, new THREE.BoxGeometry(0.16, 0.06, 0.07), STD, 0, 0.83, 0.13); PM(sg, new THREE.BoxGeometry(0.16, 0.08, 0.07), STD, 0, 0.84, -0.12);
      // ── 칭기스칸: 안장에 앉아 다리를 양옆으로 내리고, 오른손에 금빛 채찍, 왼손에 고삐, 털 테두리 모자와 수염
      PM(sg, new THREE.CylinderGeometry(0.17, 0.2, 0.12, 12), STD, 0, 0.87, -0.02);
      for (const sx of [-1, 1]) { const hip = [sx * 0.09, 0.86, -0.01], kn = [sx * 0.175, 0.72, 0.12], ft = [sx * 0.18, 0.48, 0.08]; seg(sg, ST, hip, kn, 0.055, 0.045); ball(sg, ST, kn, 0.046); seg(sg, ST, kn, ft, 0.042, 0.04); PM(sg, new THREE.BoxGeometry(0.06, 0.05, 0.12), STD, ft[0], ft[1] - 0.01, ft[2] + 0.03); }
      seg(sg, ST, [0, 0.88, -0.02], [0, 1.17, 0.0], 0.13, 0.11, 10); PM(sg, new THREE.BoxGeometry(0.24, 0.03, 0.2), STD, 0, 0.92, -0.01); PM(sg, new THREE.CylinderGeometry(0.115, 0.13, 0.03, 10), STD, 0, 0.99, -0.01);
      for (const sx of [-1, 1]) ball(sg, ST, [sx * 0.13, 1.14, 0.0], 0.05);
      const rs = [0.13, 1.14, 0.0], re = [0.16, 1.0, 0.12], rh = [0.06, 1.05, 0.22]; seg(sg, ST, rs, re, 0.042, 0.036); ball(sg, ST, re, 0.036); seg(sg, ST, re, rh, 0.034, 0.03); ball(sg, STD, rh, 0.035);
      seg(sg, GLD, [0.06, 1.12, 0.21], [0.08, 0.75, 0.3], 0.011, 0.007, 6);
      const ls = [-0.13, 1.14, 0.0], le = [-0.17, 1.0, 0.1], lh = [-0.08, 0.98, 0.22]; seg(sg, ST, ls, le, 0.042, 0.036); ball(sg, ST, le, 0.036); seg(sg, ST, le, lh, 0.034, 0.03); ball(sg, STD, lh, 0.032);
      seg(sg, ST, [0, 1.17, 0], [0, 1.22, 0.01], 0.05, 0.045); ball(sg, ST, [0, 1.29, 0.01], 0.07).scale.set(0.95, 1.08, 1);
      PM(sg, new THREE.ConeGeometry(0.06, 0.09, 8), STD, 0, 1.22, 0.07, { r: [-0.25, 0, Math.PI] }); for (const sx of [-1, 1]) PM(sg, new THREE.BoxGeometry(0.05, 0.012, 0.012), STD, sx * 0.025, 1.27, 0.075, { r: [0, 0, sx * 0.35] });
      PM(sg, new THREE.CylinderGeometry(0.09, 0.095, 0.045, 12), STD, 0, 1.35, 0.01); PM(sg, new THREE.CylinderGeometry(0.035, 0.08, 0.09, 10), ST, 0, 1.41, 0.01); ball(sg, STD, [0, 1.47, 0.01], 0.016);
    },
    giza(g) {
      // 기자: 쿠푸(가장 큼)·카프레(꼭대기에 매끈한 흰 마감돌이 남음)·멘카우레 세 피라미드가 대각선으로 늘어서고,
      // 돌을 층층이 쌓은 결, 왕비의 작은 피라미드들, 귀족 무덤(마스타바), 둑길, 그리고 동쪽을 바라보는 스핑크스
      const S1 = '#dcbf86', S2 = '#cfb177', SL = '#eadcbc';
      P(g, cyl(3.6, 3.6, 0.03, 32), '#e6cf9c', 0.8, 0.015, -0.6, { s: [1.2, 1, 1] });
      stepPyr(g, 0, 0, 2.2, 1.45, S1, S2, 18);
      stepPyr(g, 1.75, -1.6, 2.0, 1.38, S1, S2, 17, SL);
      stepPyr(g, 3.0, -2.75, 0.95, 0.62, S1, S2, 9);
      for (const x of [3.6, 3.95, 4.3]) stepPyr(g, x, -2.0, 0.32, 0.22, S2, S1, 4);
      for (const x of [-1.25, -0.95, -0.65]) stepPyr(g, x, -0.3 + (x + 1.25) * 0.2, 0.38, 0.26, S2, S1, 4);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) P(g, box(0.18, 0.07, 0.28), S2, 0.5 + i * 0.26, 0.035, -0.75 - j * 0.36);
      P(g, box(0.12, 0.03, 2.0), S2, 1.15, 0.015, 0.0, { r: [0, -0.5, 0] });
      // 스핑크스
      const sp = new THREE.Group(); sp.position.set(-1.2, 0, 1.6); g.add(sp); const C = '#cba86a', CD = '#b8945a';
      P(sp, box(0.24, 0.17, 0.75), C, 0, 0.09, -0.05); P(sp, cyl(0.12, 0.12, 0.75, 10), C, 0, 0.16, -0.05, { r: [Math.PI / 2, 0, 0], s: [1, 1, 0.75] });
      for (const sx of [-1, 1]) { P(sp, box(0.08, 0.06, 0.34), C, sx * 0.08, 0.03, 0.42); P(sp, box(0.09, 0.14, 0.14), C, sx * 0.1, 0.08, -0.32); }
      P(sp, box(0.16, 0.2, 0.15), C, 0, 0.3, 0.27); P(sp, box(0.12, 0.14, 0.05), CD, 0, 0.3, 0.355);
      P(sp, T(new THREE.CylinderGeometry(0.06, 0.13, 0.22, 4), 0, 0, 0, 1, 1, 0.7, Math.PI / 4), CD, 0, 0.32, 0.25); for (const sx of [-1, 1]) P(sp, box(0.04, 0.16, 0.06), CD, sx * 0.1, 0.2, 0.3);
      P(sp, box(0.05, 0.04, 0.02), '#8a6a3a', 0, 0.28, 0.385);
      P(g, box(0.6, 0.3, 0.4), S2, -0.65, 0.15, 1.65);
    },
    djenne(g) {
      // 젠네 대모스크: 햇볕에 말린 진흙 벽, 앞면의 큰 탑 세 개(위가 좁아지는 사각 탑, 꼭대기 원뿔 첨탑과 타조알),
      // 벽 위로 촘촘히 솟은 기둥 첨탑, 벽에 박힌 나무 막대(토론), 앞마당 담과 철문, 넓은 흙 광장
      const MUD = '#c99c6c', MUDD = '#b5885a', MUDL = '#d8ad7e', WOOD = '#6b4f3a';
      P(g, box(3.6, 0.03, 2.8), '#d9b07a', 0, 0.015, 0.2);
      // 앞마당 담과 철문
      P(g, box(3.3, 0.3, 0.12), MUDL, 0, 0.15, 1.15); P(g, box(0.38, 0.4, 0.14), MUD, -0.28, 0.2, 1.15); P(g, box(0.38, 0.4, 0.14), MUD, 0.28, 0.2, 1.15);
      P(g, box(0.34, 0.24, 0.02), '#5a3a2a', 0, 0.14, 1.22); for (let x = -0.15; x <= 0.151; x += 0.05) P(g, box(0.01, 0.24, 0.025), '#3a2418', x, 0.14, 1.225);
      P(g, box(0.4, 0.04, 0.12), MUDL, 0, 0.02, 1.3);
      // 본 건물 몸체
      const fw = 3.0, fh = 0.75, fz = 0.25;
      P(g, box(fw, fh, 1.1), MUD, 0, fh / 2, -0.3);
      // 벽 위 기둥 첨탑과 기둥 띠
      for (let i = 0; i <= 18; i++) { const x = -fw / 2 + i * fw / 18; P(g, box(0.07, fh + 0.08, 0.08), MUDD, x, (fh + 0.08) / 2, fz); P(g, cone(0.045, 0.16, 4), MUDD, x, fh + 0.16, fz, { r: [0, Math.PI / 4, 0] }); }
      // 큰 탑 세 개(가운데가 가장 높아요)
      const tower = (x, w, h) => {
        P(g, cyl(w * 0.42, w * 0.6, h, 4), MUD, x, h / 2, fz + 0.08, { r: [0, Math.PI / 4, 0] });
        for (let k = 0; k < 3; k++) P(g, box(0.06, h * 0.85, 0.06), MUDL, x - w * 0.25 + k * w * 0.25, h * 0.43, fz + 0.08 + w * 0.36);
        for (let r = 0; r < Math.floor(h / 0.17); r++) for (let k = 0; k < 4; k++) P(g, box(0.012, 0.012, 0.1), WOOD, x - w * 0.27 + k * w * 0.18, 0.15 + r * 0.17, fz + 0.08 + w * 0.42);
        P(g, cone(w * 0.24, w * 0.6, 4), MUD, x, h + w * 0.3, fz + 0.08, { r: [0, Math.PI / 4, 0] }); P(g, sph(0.03, 8, 6), '#f4efe6', x, h + w * 0.62, fz + 0.08);
        for (const sx of [-1, 1]) P(g, cone(0.05, 0.22, 4), MUD, x + sx * w * 0.33, h + 0.1, fz + 0.08, { r: [0, Math.PI / 4, 0] });
      };
      tower(0, 0.5, 1.35); tower(-1.0, 0.44, 1.2); tower(1.0, 0.44, 1.2);
      for (const sx of [-1, 1]) { P(g, cyl(0.1, 0.14, 0.95, 4), MUD, sx * 1.48, 0.48, fz + 0.05, { r: [0, Math.PI / 4, 0] }); P(g, cone(0.07, 0.25, 4), MUD, sx * 1.48, 1.07, fz + 0.05, { r: [0, Math.PI / 4, 0] }); }
      // 벽에 박힌 나무 막대
      for (let r = 0; r < 4; r++) for (let i = 0; i < 30; i++) { const x = -1.42 + i * 0.098; if (Math.abs(x) < 0.3 || Math.abs(Math.abs(x) - 1) < 0.25) continue; P(g, box(0.01, 0.01, 0.08), WOOD, x, 0.2 + r * 0.16, fz + 0.06); }
    },
    lalibela(g) {
      // 붉은 응회암 바위를 아래로 파 내려가 만든 십자가 모양 교회: 지붕이 땅과 같은 높이이고 사방이 깊은 구덩이예요
      const rock = '#b07a5a', ch = '#c4825e', top = 0.9;
      for (const [x, z, w, d] of [[0, 1.05, 2.6, 0.5], [0, -1.05, 2.6, 0.5], [1.05, 0, 0.5, 1.6], [-1.05, 0, 0.5, 1.6]]) P(g, box(w, top, d), rock, x, top / 2, z);
      P(g, box(1.6, 0.04, 1.6), '#6a4532', 0, 0.02, 0);
      P(g, box(1.2, top, 0.42), ch, 0, top / 2, 0); P(g, box(0.42, top, 1.2), ch, 0, top / 2, 0);
      for (const [w, d] of [[1.0, 0.24], [0.24, 1.0]]) P(g, box(w, 0.04, d), '#d89a73', 0, top + 0.02, 0);
      for (const [w, d] of [[0.62, 0.1], [0.1, 0.62]]) P(g, box(w, 0.05, d), '#b06a48', 0, top + 0.05, 0);
      for (const [x, z] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) for (const y of [0.3, 0.62]) P(g, box(0.06, 0.13, 0.02), '#4a2e20', x * (z ? 1 : 1.02), y, z * 1.02 + (x ? 0.21 * 0 : 0));
      P(g, box(0.18, 0.08, 0.5), '#a06a4a', 0, top - 0.1, -1.45);
    },
    zimbabwe(g) {
      // 그레이트 짐바브웨(대 울타리): 회색 화강암 돌을 회반죽 없이 쌓은 높고 둥근 타원형 바깥 벽, 안쪽의 굽은 벽과 작은 원형 울타리,
      // 원뿔 모양 돌탑, 좁은 통로와 입구, 안팎의 나무
      const ST = '#aaa59b', STD = '#958f84', STL = '#bfbab0';
      P(g, cyl(1.9, 1.9, 0.03, 32), '#9fae5f', 0, 0.015, 0, { s: [1, 1, 0.78] });
      const wall = (cx, cz, rx, rz, h, th, a0, a1, n) => { for (let k = 0; k < n; k++) { const a = a0 + (k + 0.5) * (a1 - a0) / n, x = cx + Math.cos(a) * rx, z = cz + Math.sin(a) * rz, seg = Math.hypot(rx * Math.sin(a), rz * Math.cos(a)) * (a1 - a0) / n * 1.05, ang = Math.atan2(rz * Math.cos(a), -rx * Math.sin(a));
        P(g, box(seg, h, th), k % 3 ? ST : STD, x, h / 2, z, { r: [0, -ang, 0] }); P(g, box(seg, 0.04, th * 0.9), STL, x, h + 0.01, z, { r: [0, -ang, 0] });
        for (const yy of [h * 0.3, h * 0.6]) P(g, box(seg * 1.01, 0.012, th * 1.02), STD, x, yy, z, { r: [0, -ang, 0] }); } };
      // 바깥 타원 벽(입구 두 곳만 열려 있어요)
      wall(0, 0, 1.6, 1.15, 0.48, 0.14, 0.15, 2.75, 22); wall(0, 0, 1.6, 1.15, 0.48, 0.14, 2.95, 5.75, 24); wall(0, 0, 1.6, 1.15, 0.48, 0.14, 5.95, 6.28 + 0.1, 3);
      // 안쪽 굽은 벽과 통로
      wall(0.15, -0.05, 1.3, 0.9, 0.3, 0.1, 3.4, 5.6, 14);
      wall(-0.45, 0.05, 0.42, 0.3, 0.26, 0.1, 0, Math.PI * 1.75, 12);
      wall(0.55, 0.45, 0.32, 0.22, 0.22, 0.09, 0.6, Math.PI * 1.9, 10);
      wall(0.85, -0.45, 0.28, 0.2, 0.22, 0.09, 0, Math.PI * 1.8, 10);
      for (const [x, z, a, l] of [[-0.05, 0.35, 0.5, 0.5], [0.15, -0.55, -0.3, 0.6], [-0.9, -0.35, 1.2, 0.4]]) P(g, box(l, 0.22, 0.09), ST, x, 0.11, z, { r: [0, a, 0] });
      // 원뿔 돌탑
      P(g, cyl(0.1, 0.2, 0.62, 12), STD, 1.1, 0.31, -0.05); P(g, cyl(0.08, 0.1, 0.06, 12), STL, 1.1, 0.64, -0.05); P(g, cyl(0.06, 0.12, 0.3, 10), ST, 0.85, 0.15, 0.1);
      // 나무
      for (const [x, z, s] of [[0.4, -0.75, 1.1], [0.9, 0.85, 0.9], [-1.1, 0.55, 0.8], [0.65, -0.25, 0.7], [-0.2, -0.75, 0.6]]) { P(g, cyl(0.03, 0.04, 0.3 * s, 6), '#6b4f3a', x, 0.15 * s, z); P(g, G.ball(0.25 * s, 1), '#4f7f3a', x, 0.38 * s, z, { s: [1.1, 0.85, 1.1] }); }
    },
    hassan2(g) {
      // 카사블랑카 하산 2세 모스크: 대서양 바닷가에 선 크림색 예배당(말굽 아치가 줄지은 벽, 초록 기와의 피라미드 지붕)과
      // 초록·청록 젤리주 타일로 덮인 아주 높은 사각 미너렛(꼭대기 등탑과 돔, 금빛 장식), 앞쪽 아치 회랑 방파벽
      const CR = '#efe4cc', CRD = '#ddcfb2', GT = '#3f8f6f', GTD = '#2f7458', ZL = '#4fa89a', GOLD = '#d9b13b';
      // 바닷가 방파벽과 아치 회랑
      P(g, box(3.4, 0.22, 0.3), CRD, 0, 0.11, 1.25); for (let i = 0; i < 17; i++) { P(g, box(0.12, 0.14, 0.02), '#7a6a58', -1.6 + i * 0.2, 0.09, 1.405); P(g, cyl(0.06, 0.06, 0.02, 10, 1), '#7a6a58', -1.6 + i * 0.2, 0.16, 1.405, { r: [Math.PI / 2, 0, 0] }); }
      P(g, box(3.2, 0.06, 2.4), '#e6dcc4', 0, 0.03, 0.1);
      // 예배당
      const hw = 1.1, hd = 0.75, hh = 0.66, x0 = 0.45;
      P(g, box(2 * hw, hh, 2 * hd), CR, x0, hh / 2 + 0.06, 0);
      for (const [sz, n] of [[1, 9], [-1, 9]]) for (let i = 0; i < n; i++) { const x = x0 - hw + (i + 0.5) * 2 * hw / n; P(g, box(0.14, 0.22, 0.02), '#8a7a62', x, 0.19, sz * (hd + 0.005)); P(g, cyl(0.07, 0.07, 0.02, 12, 1), '#8a7a62', x, 0.3, sz * (hd + 0.005), { r: [Math.PI / 2, 0, 0] }); P(g, box(0.08, 0.06, 0.02), '#5f9a82', x, 0.44, sz * (hd + 0.006)); }
      for (let i = 0; i < 6; i++) { const z = -hd + (i + 0.5) * 2 * hd / 6; P(g, box(0.02, 0.22, 0.13), '#8a7a62', x0 + hw + 0.005, 0.19, z); P(g, cyl(0.065, 0.065, 0.02, 12, 1), '#8a7a62', x0 + hw + 0.005, 0.3, z, { r: [0, 0, Math.PI / 2] }); }
      P(g, box(2 * hw + 0.08, 0.05, 2 * hd + 0.08), CRD, x0, hh + 0.08, 0);
      P(g, T(new THREE.CylinderGeometry(0.42, 0.7071, 1, 4, 1), 0, 0, 0, 1, 1, 1, Math.PI / 4), GT, x0, hh + 0.2, 0, { s: [2 * hw * 0.92, 0.24, 2 * hd * 0.92] });
      P(g, box(2 * hw * 0.58, 0.04, 2 * hd * 0.58), GTD, x0, hh + 0.33, 0);
      // 앞쪽 낮은 부속 건물(초록 지붕 띠)
      P(g, box(1.0, 0.3, 0.5), CR, x0 - 0.2, 0.21, 1.0); P(g, T(new THREE.CylinderGeometry(0.2, 0.7071, 1, 4, 1), 0, 0, 0, 1, 1, 1, Math.PI / 4), GT, x0 - 0.2, 0.44, 1.0, { s: [1.0, 0.16, 0.5] });
      for (let i = 0; i < 5; i++) { P(g, box(0.1, 0.16, 0.02), '#8a7a62', x0 - 0.6 + i * 0.2, 0.15, 1.255); P(g, cyl(0.05, 0.05, 0.02, 10, 1), '#8a7a62', x0 - 0.6 + i * 0.2, 0.23, 1.255, { r: [Math.PI / 2, 0, 0] }); }
      // 미너렛
      const mx = -1.05, mz = -0.35, mw = 0.32, mh = 2.9;
      P(g, box(mw, mh, mw), CR, mx, mh / 2, mz);
      for (const r of [0, 1, 2, 3]) { const a = r * Math.PI / 2, ox = Math.sin(a) * (mw / 2 + 0.005), oz = Math.cos(a) * (mw / 2 + 0.005);
        P(g, box(mw * 0.72, mh * 0.62, 0.01), ZL, mx + ox, mh * 0.55, mz + oz, { r: [0, a, 0] });
        for (let k = 0; k < 7; k++) P(g, box(mw * 0.55, 0.03, 0.012), '#2f7a6e', mx + ox * 1.01, 0.75 + k * 0.25, mz + oz * 1.01, { r: [0, a, 0] });
        P(g, box(0.1, 0.22, 0.015), '#5a4a3a', mx + ox * 1.02, mh - 0.35, mz + oz * 1.02, { r: [0, a, 0] }); P(g, cyl(0.05, 0.05, 0.015, 10, 1), '#5a4a3a', mx + ox * 1.02, mh - 0.24, mz + oz * 1.02, { r: [Math.PI / 2, 0, -a] });
        P(g, box(0.06, 0.1, 0.015), GOLD, mx + ox * 1.02, mh - 0.6, mz + oz * 1.02, { r: [0, a, 0] }); }
      P(g, box(mw + 0.06, 0.06, mw + 0.06), CRD, mx, mh + 0.03, mz); for (let i = 0; i < 4; i++) for (const r of [0, 1, 2, 3]) { const a = r * Math.PI / 2; P(g, box(0.05, 0.06, 0.03), CRD, mx + Math.sin(a) * 0.17 + Math.cos(a) * (-0.12 + i * 0.08), mh + 0.09, mz + Math.cos(a) * 0.17 - Math.sin(a) * (-0.12 + i * 0.08)); }
      P(g, box(0.16, 0.34, 0.16), CR, mx, mh + 0.23, mz); for (const r of [0, 1, 2, 3]) { const a = r * Math.PI / 2; P(g, box(0.06, 0.14, 0.012), '#5a4a3a', mx + Math.sin(a) * 0.085, mh + 0.25, mz + Math.cos(a) * 0.085, { r: [0, a, 0] }); }
      P(g, dome(0.09, 12), GT, mx, mh + 0.4, mz); for (let k = 0; k < 3; k++) P(g, sph(0.025 - k * 0.004, 8, 6), GOLD, mx, mh + 0.52 + k * 0.05, mz); P(g, cyl(0.006, 0.006, 0.08, 4), GOLD, mx, mh + 0.66, mz);
    },
    robben(g) {
      for (const [x, z] of [[-0.4, 0], [0.3, 0.2], [0, -0.45]]) { P(g, box(0.7, 0.28, 0.3), '#a9aab0', x, 0.14, z); P(g, box(0.74, 0.04, 0.34), '#7d8086', x, 0.3, z); }
      P(g, cyl(0.1, 0.13, 0.9, 10), W, 0.9, 0.45, -0.5); P(g, cyl(0.12, 0.12, 0.15, 10), '#d64545', 0.9, 0.97, -0.5); P(g, cone(0.12, 0.15, 10), '#3c3f4a', 0.9, 1.12, -0.5);
    },
    liberty(g) {
      // 자유의 여신상: 별 모양 요새 터 위 화강암 받침(기둥·발코니), 주름진 긴 옷을 어깨에 비스듬히 두른 청록 구리 여신,
      // 오른팔을 높이 들어 금빛 불꽃의 횃불을 쥐고, 왼팔에는 독립 선언서 판을 안았어요. 머리에는 일곱 빛살 왕관
      const CU = '#7fc0a8', CUD = '#63a58c', CUL = '#93cdb6', GRN = '#c9bba0', GRND = '#b3a58a';
      const star = new THREE.Shape(); for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2, r = i % 2 ? 0.75 : 1.05; i ? star.lineTo(Math.cos(a) * r, Math.sin(a) * r) : star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      P(g, new THREE.ExtrudeGeometry(star, { depth: 0.2, bevelEnabled: false }).rotateX(-Math.PI / 2), '#b9b09c', 0, 0, 0);
      P(g, box(0.62, 0.18, 0.62), GRND, 0, 0.29, 0); P(g, box(0.5, 0.62, 0.5), GRN, 0, 0.69, 0);
      for (const r of [0, 1, 2, 3]) { const a = r * Math.PI / 2; for (const off of [-0.12, 0, 0.12]) P(g, box(0.05, 0.3, 0.02), GRND, Math.sin(a) * 0.26 + Math.cos(a) * off, 0.66, Math.cos(a) * 0.26 - Math.sin(a) * off, { r: [0, a, 0] }); P(g, box(0.22, 0.04, 0.05), GRND, Math.sin(a) * 0.27, 0.86, Math.cos(a) * 0.27, { r: [0, a, 0] }); }
      P(g, box(0.56, 0.06, 0.56), GRND, 0, 1.02, 0); P(g, box(0.44, 0.1, 0.44), GRN, 0, 1.1, 0); P(g, box(0.34, 0.06, 0.34), CUD, 0, 1.18, 0);
      const y0 = 1.21;
      // 긴 옷: 아래가 약간 넓고 어깨로 좁아지는 몸 + 세로 주름 + 어깨에서 비스듬히 내려오는 겉옷
      const prof = [[0.135, 0], [0.13, 0.15], [0.115, 0.45], [0.1, 0.65], [0.095, 0.75], [0.085, 0.8], [0.04, 0.84], [0.001, 0.845]].map(([r, y]) => new THREE.Vector2(r, y));
      P(g, new THREE.LatheGeometry(prof, 18), CU, 0, y0, 0);
      for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; seg(g, CUD, [Math.cos(a) * 0.132, y0 + 0.01, Math.sin(a) * 0.132], [Math.cos(a) * 0.1, y0 + 0.6, Math.sin(a) * 0.1], 0.012, 0.007, 5); }
      for (let i = 0; i < 5; i++) seg(g, CUL, [-0.07 + i * 0.01, y0 + 0.78 - i * 0.012, 0.065], [0.085 - i * 0.004, y0 + 0.38 + i * 0.04, 0.085], 0.03 - i * 0.003, 0.026 - i * 0.003, 6);
      ball(g, CU, [0.06, y0 + 0.02, 0.12], 0.035);
      // 목·머리·왕관
      seg(g, CU, [0, y0 + 0.82, 0], [0, y0 + 0.9, 0.005], 0.032, 0.028);
      ball(g, CU, [0, y0 + 0.95, 0.01], 0.055).scale.set(0.92, 1.12, 1); P(g, box(0.05, 0.04, 0.05), CUD, 0, y0 + 0.9, 0.03);
      P(g, cyl(0.06, 0.06, 0.025, 12), CUD, 0, y0 + 1.0, 0.005);
      for (let k = 0; k < 7; k++) { const a = -1.15 + k * (2.3 / 6), dx = Math.sin(a), dz = Math.cos(a); seg(g, CUL, [dx * 0.055, y0 + 1.0, dz * 0.055 + 0.005], [dx * 0.15, y0 + 1.07, dz * 0.15], 0.012, 0.001, 4); }
      // 오른팔(어깨→팔꿈치→손) + 늘어진 소매 + 횃불
      const sh = [0.085, y0 + 0.79, 0], el = [0.15, y0 + 1.04, -0.01], ha = [0.165, y0 + 1.3, -0.02];
      ball(g, CU, sh, 0.035); seg(g, CU, sh, el, 0.03, 0.026); ball(g, CU, el, 0.026); seg(g, CU, el, ha, 0.026, 0.022); ball(g, CU, ha, 0.03);
      seg(g, CUD, [0.1, y0 + 0.86, 0.02], [0.13, y0 + 0.98, 0.03], 0.045, 0.03, 6);
      seg(g, CUD, [ha[0], ha[1] - 0.03, ha[2]], [ha[0] + 0.005, ha[1] + 0.12, ha[2]], 0.02, 0.026);
      P(g, cyl(0.05, 0.035, 0.035, 12), GOLD, ha[0] + 0.005, ha[1] + 0.14, ha[2]); P(g, new THREE.TorusGeometry(0.05, 0.008, 4, 14), CUD, ha[0] + 0.005, ha[1] + 0.155, ha[2], { r: [Math.PI / 2, 0, 0] });
      const flame = P(g, cone(0.04, 0.11, 8), '#f2c14e', ha[0] + 0.005, ha[1] + 0.21, ha[2]); flame.material = flame.material.clone(); flame.material.emissive = new THREE.Color('#e6a21a'); flame.material.emissiveIntensity = 0.9;
      // 왼팔과 선언서 판(옆구리에 비스듬히 안음)
      const lsh = [-0.085, y0 + 0.78, 0], lel = [-0.13, y0 + 0.6, 0.03], lha = [-0.1, y0 + 0.66, 0.1];
      ball(g, CU, lsh, 0.033); seg(g, CU, lsh, lel, 0.028, 0.025); ball(g, CU, lel, 0.025); seg(g, CU, lel, lha, 0.024, 0.02); ball(g, CU, lha, 0.024);
      P(g, box(0.035, 0.24, 0.13), CUL, -0.14, y0 + 0.62, 0.06, { r: [0.12, 0, 0.12] }); P(g, box(0.001, 0.03, 0.08), CUD, -0.123, y0 + 0.66, 0.07, { r: [0.12, 0, 0.12] });
    },
    goldengate(g) {
      const red = '#c0362c';
      P(g, box(0.32, 0.08, 4.8), red, 0, 0.65, 0);
      for (const z of [-1.3, 1.3]) { for (const x of [-0.13, 0.13]) P(g, box(0.09, 1.7, 0.1), red, x, 0.85, z); for (const y of [1.0, 1.35, 1.65]) P(g, box(0.3, 0.06, 0.08), red, 0, y, z); }
      for (const x of [-0.13, 0.13]) {
        const pts = []; for (let i = 0; i <= 24; i++) { const z = -2.4 + i * 0.2, t = Math.abs(z) <= 1.3 ? 1.68 - 0.95 * (1 - (z / 1.3) ** 2) : 1.68 - (Math.abs(z) - 1.3) * 0.85; pts.push(new THREE.Vector3(x, Math.max(0.68, t), z)); }
        P(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.018, 4), red);
      }
    },
    rushmore(g) {
      // 러시모어산 국립 기념물: 블랙힐스 화강암 산의 남동쪽 절벽에 새긴 대통령 4명의 얼굴(왼쪽부터 워싱턴·제퍼슨·T. 루스벨트·링컨, 얼굴 높이 약 18m).
      // 얼굴은 절벽 앞뒤 깊이를 촘촘한 격자로 깎아 새겼어요: 눈썹뼈, 움푹한 눈과 빛을 받는 눈동자 돌기, 콧대와 콧방울, 입술, 턱.
      // 워싱턴은 가장 앞으로 나와 옷깃까지, 제퍼슨은 고개를 들고 물결 머리, 루스벨트는 안쪽 깊이 안경과 콧수염, 링컨은 턱수염과 홀쭉한 볼.
      // 얼굴 아래엔 깎아 낸 돌 부스러기(테일러스) 비탈, 뒤로는 뾰족한 화강암 봉우리와 폰데로사 소나무 숲, 앞엔 전망대와 깃발의 길
      const ga = (dx, dy, sx, sy) => Math.exp(-(dx * dx) / (sx * sx) - (dy * dy) / (sy * sy));
      const smax = (a, b, k) => (a + b + Math.sqrt((a - b) * (a - b) + k * k)) / 2;
      const ZC = 0.55; // 절벽 면(배경 바위)의 앞뒤 위치
      const SIDE = (x) => -0.9 * Math.max(0, Math.abs(x) - 1.15) ** 1.3; // 절벽 양옆은 산덩이 쪽으로 둥글게 물러나요
      // 얼굴: cx·cy 가운데, s 크기(얼굴 반폭), zo 절벽에서 나온 정도, yaw 고개 돌림, tilt 고개 듦
      const HEADS = [
        { k: 'W', cx: -0.98, cy: 1.27, s: 0.36, zo: 0.12, yaw: 0.10, tilt: 0.0 },
        { k: 'J', cx: -0.36, cy: 1.43, s: 0.32, zo: 0.03, yaw: -0.16, tilt: 0.16 },
        { k: 'R', cx: 0.17, cy: 1.36, s: 0.29, zo: -0.05, yaw: 0.10, tilt: 0.0 },
        { k: 'L', cx: 0.84, cy: 1.26, s: 0.36, zo: 0.06, yaw: -0.14, tilt: 0.0 }
      ];
      const head = (X, Y, h) => {
        const K = h.k, n = -h.yaw * 0.35; // 고개를 돌린 쪽으로 코가 조금 옮겨 가요
        const jaw = Y < -0.15 ? Math.min(1, (-0.15 - Y) / 0.95) : 0;
        const wx = (K === 'L' ? 0.8 : 0.84) - (K === 'L' ? 0.12 : 0.3) * jaw; // 링컨은 턱수염 때문에 턱이 덜 좁아져요
        const E = (X / wx) ** 2 + ((Y - 0.06) / (K === 'L' ? 1.3 : 1.2)) ** 2;
        let d = E < 1 ? 0.6 * Math.pow(1 - E, 0.42) : -(E - 1) * 0.45; // 가장자리는 둘레 바위로 이어져요
        const m = Math.max(0, Math.min(1, (1 - E) * 3.5)); // 얼굴 안쪽에서만 이목구비를 새겨요
        let f = 0;
        f += (K === 'L' ? 0.13 : 0.1) * ga(X - n, Y - 0.34, 0.56, 0.075); // 눈썹뼈
        for (const e of [-1, 1]) {
          const ex = n + e * 0.3;
          f -= 0.17 * ga(X - ex, Y - 0.17, 0.16, 0.1); // 눈구멍
          f += 0.07 * ga(X - ex, Y - 0.16, 0.085, 0.06) + 0.045 * ga(X - ex, Y - 0.165, 0.026, 0.026); // 눈알과 눈동자 돌기
          f += (K === 'L' ? -0.05 : 0.06) * ga(X - n - e * 0.46, Y + 0.12, 0.2, 0.26); // 광대(링컨은 홀쭉)
          f += 0.05 * ga(X - n - e * 0.14, Y + 0.36, 0.07, 0.055); // 콧방울
          f += 0.03 * ga(X - n - e * 0.7, Y - 0.05, 0.08, 0.22); // 귀 앞 턱관절
        }
        if (Y < 0.34 && Y > -0.42) { const t = (0.34 - Y) / 0.76; f += (0.06 + 0.2 * t) * Math.exp(-((X - n) ** 2) / (0.075 + 0.045 * t) ** 2); } // 콧대
        f += 0.11 * ga(X - n, Y + 0.34, 0.11, 0.075); // 코끝
        f -= 0.05 * ga(X - n, Y + 0.45, 0.22, 0.035); // 코 밑
        if (K === 'R') {
          f += 0.1 * ga(X - n, Y + 0.53, 0.3, 0.07) + 0.05 * ga(Math.abs(X - n) - 0.26, Y + 0.6, 0.08, 0.06); // 콧수염(양끝이 처져요)
          for (const e of [-1, 1]) { const r = Math.hypot(X - n - e * 0.3, (Y - 0.17) * 1.15); f += 0.06 * Math.exp(-((r - 0.18) ** 2) / 0.022 ** 2); } // 안경테
          f += 0.05 * ga(X - n, Y - 0.2, 0.08, 0.022); // 안경 다리(코 위)
          f -= 0.05 * ga(X - n, Y + 0.66, 0.16, 0.025);
        } else {
          f += 0.045 * ga(X - n, Y + 0.55, 0.23, 0.05) - 0.07 * ga(X - n, Y + 0.63, 0.27, 0.022) + 0.05 * ga(X - n, Y + 0.71, 0.2, 0.05); // 윗입술·입·아랫입술
          f -= 0.03 * ga(Math.abs(X - n) - 0.27, Y + 0.63, 0.05, 0.05); // 입꼬리
        }
        if (K !== 'L') f += 0.1 * ga(X - n, Y + 0.95, 0.27, 0.14); // 턱
        if (K === 'L') {
          // 턱수염: 콧수염 없이 턱선을 따라 덮고, 세로 결이 있어요
          const bd = Math.max(0, Math.min(1, (-0.5 - Y) * 3)) * Math.exp(-((X - n) ** 2) / 0.55 ** 2);
          f += bd * (0.14 + 0.018 * Math.sin(X * 55 + Y * 8) + 0.01 * Math.sin(X * 23 - Y * 30));
          f += 0.06 * ga(X - n, Y + 0.68, 0.17, 0.045); // 아랫입술
          f += 0.025 * ga(X - n - 0.62, Y + 0.25, 0.06, 0.06); // 사마귀
        }
        // 머리카락: 이마 위·옆 결
        const hairBand = Math.max(0, Math.min(1, (Y - 0.55) * 4));
        if (K === 'W') { for (const e of [-1, 1]) f += 0.1 * ga(X - e * 0.72, Y - 0.25, 0.13, 0.28) * (1 + 0.25 * Math.sin(Y * 40)); f += hairBand * 0.03 * Math.sin(X * 18); }
        if (K === 'J') { f += 0.11 * ga(X + 0.7, Y - 0.2, 0.16, 0.35) * (1 + 0.3 * Math.sin(Y * 32 + X * 6)); f += hairBand * 0.035 * Math.sin(X * 14 + Y * 9); }
        if (K === 'R') f += hairBand * 0.03 * Math.sin(X * 22 + 1);
        if (K === 'L') { f += hairBand * 0.045 * Math.sin(X * 16 + Y * 12 + 0.5); for (const e of [-1, 1]) f += 0.07 * ga(X - e * 0.72, Y - 0.45, 0.12, 0.25); }
        d += f * m + (h.yaw * X + h.tilt * Y) * 0.25 * m;
        // 목과 어깨(옷깃)
        // 목과 어깨(옷깃): 멀어질수록 깊이 들어가는 둥근 덩어리라 둘레 절벽에 턱을 만들지 않아요
        d = smax(d, 0.16 - 0.16 * ((X - n * 0.5) / 0.5) ** 2 - 3 * Math.max(0, Y + 0.8) ** 2, 0.06);
        if (K === 'W') d = smax(d, 0.16 - 0.16 * ((X + 0.08) / 0.62) ** 2 - 0.5 * ((Y + 1.6) / 0.45) ** 2 + 0.03 * ga(X + 0.45, Y + 1.5, 0.05, 0.3) + 0.03 * ga(X - 0.35, Y + 1.5, 0.05, 0.3), 0.06); // 워싱턴 옷깃과 깃 선
        if (K === 'J') d = smax(d, 0.12 - 0.12 * ((X + 0.3) / 0.45) ** 2 - 0.5 * ((Y + 1.45) / 0.4) ** 2, 0.05);
        return ZC + h.zo + d * h.s;
      };
      const rn = (x, y) => Math.sin(x * 7.3 + y * 2.1) * 0.5 + Math.sin(x * 13.7 - y * 9.1) * 0.3 + Math.sin(x * 4.3 - y * 6.7 + 1) * 0.2;
      // ── 얼굴을 새긴 절벽(앞뒤 깊이 격자)
      const X0 = -1.75, X1 = 1.75, Y0 = 0.0, Y1 = 2.05, NX = 240, NY = 150;
      const pos = [], col = [], idx = [], kind = new Float32Array((NX + 1) * (NY + 1)), zz = new Float32Array((NX + 1) * (NY + 1));
      for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
        const x = X0 + (X1 - X0) * i / NX, y = Y0 + (Y1 - Y0) * j / NY;
        // 배경 바위: 들쭉날쭉한 결, 가장자리는 뒤로 물러나 산덩이 속으로 들어가요
        const yt = 1.97 + 0.06 * Math.sin(x * 2.3 + 1) + 0.03 * Math.sin(x * 6.1), ex = Math.max(0, (Math.abs(x) - 1.15 + 0.05 * Math.sin(y * 5)) / 0.6), ey = Math.max(0, (y - yt) / 0.12), edge = Math.max(0, (Math.abs(x) - 1.55) / 0.2);
        let z = ZC + 0.045 * rn(x * 0.9, y * 0.8) + 0.02 * rn(x * 2.7, y * 2.3) + 0.012 * Math.sin(x * 9 + Math.sin(y * 7) * 2) + SIDE(x) - 0.4 * edge * edge - 0.35 * Math.min(1, ey);
        z -= 0.035 * Math.max(0, Math.sin(y * 11 + Math.sin(x * 3) * 1.5)) ** 6; // 가로로 갈라진 바위 결
        z -= 0.12 * ga(x + 0.66, y - 1.4, 0.12, 0.55); // 워싱턴과 제퍼슨 사이 틈
        z -= 0.1 * ga(x - 0.5, y - 1.3, 0.1, 0.6); // 루스벨트와 링컨 사이 틈
        let kk = 0, best = z;
        for (const h of HEADS) { const v = head((x - h.cx) / h.s, (y - h.cy) / h.s, h); if (v > best - 0.05) { const nb = smax(best, v, 0.035); if (v > best) kk = 1; best = nb; } }
        z = best;
        // 얼굴 아래 돌 부스러기 비탈(테일러스): 아래로 갈수록 앞으로 쌓여요
        const tal = (0.75 + 0.08 * Math.sin(x * 3.1)) * Math.max(0.15, 1 - ex * 0.8);
        if (y < tal) { const tz = ZC + SIDE(x) - 0.4 * edge * edge + (tal - y) * 1.05 + 0.05 * rn(x * 2.2, y * 2.6); if (tz > z) { z = tz; kk = 2; } }
        pos.push(x, y - 0.55 * Math.max(0, (Math.abs(x) - 0.95) / 0.8) ** 2 * Math.max(0, (y - 1.4) / 0.65) ** 1.5, z); // 위쪽 두 모서리는 둥글게 깎아요 zz[j * (NX + 1) + i] = z; kind[j * (NX + 1) + i] = kk;
      }
      // 오목한 곳(주변보다 들어간 곳)은 어둡게, 튀어나온 곳은 밝게 칠해 새긴 모양이 잘 보이게 해요
      const cA = new THREE.Color('#a89f96'), cF = new THREE.Color('#dad2c7'), cT = new THREE.Color('#d9d5ce'), cS = new THREE.Color('#7f776f'), c = new THREE.Color();
      const W1 = NX + 1, at = (i, j) => zz[Math.max(0, Math.min(NY, j)) * W1 + Math.max(0, Math.min(NX, i))];
      for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
        let avg = 0, cnt = 0; for (let dj = -4; dj <= 4; dj += 2) for (let di = -4; di <= 4; di += 2) { avg += at(i + di, j + dj); cnt++; }
        const cav = Math.max(-1, Math.min(1, (avg / cnt - at(i, j)) * 14)), kk = kind[j * W1 + i], x = X0 + (X1 - X0) * i / NX, y = Y0 + (Y1 - Y0) * j / NY;
        c.copy(kk === 2 ? cT : kk === 1 ? cF : cA);
        if (kk !== 2) c.lerp(cS, 0.12 * Math.max(0, Math.sin(x * 17 + Math.sin(x * 5) * 3 + Math.sin(y * 3) * 2)) ** 3 * (kk ? 0.3 : 1)); // 세로 얼룩
        const cw = kk === 2 ? 0.25 : 0.7; if (cav > 0) c.lerp(cS, cav * cw); else c.lerp(cF, -cav * 0.3);
        col.push(c.r, c.g, c.b);
      }
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * W1 + i, b = a + 1, d = a + W1, e = d + 1; idx.push(a, b, d, b, e, d); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      const face = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, side: THREE.DoubleSide })); face.castShadow = true; g.add(face); // 매끈한 면이라 자기 그림자 줄무늬가 생기지 않게 그림자는 받지 않아요
      const fr = (v) => { const q = Math.sin(v) * 43758.5453; return q - Math.floor(q); };
      for (let k = 0; k < 60; k++) { const x = -1.6 + fr(k * 12.99) * 3.2, y = 0.03 + fr(k * 78.23) * 0.6, z = ZC + (0.75 - y) * 1.05 - 0.01, r = 0.02 + fr(k * 4.1) * 0.035; P(g, G.dode(r), k % 3 ? '#cfcac2' : '#b9b2a9', x, y, z, { r: [k, k * 2, 0] }); } // 테일러스 바윗덩이
      // ── 뒤쪽 화강암 산덩이(각진 바위 면)와 뾰족 봉우리
      { const NA = 60, NR = 14, A = 2.4, B = 1.45, H = 2.75, oz = -0.45, p2 = [], c2 = [], i2 = [], g1 = new THREE.Color('#9d948b'), g2 = new THREE.Color('#bdb3a8'), g3 = new THREE.Color('#7d7a62');
        for (let i = 0; i <= NR; i++) { const t = i / NR; for (let j = 0; j < NA; j++) { const th = j / NA * Math.PI * 2;
          const rad = t * (1 + 0.08 * Math.sin(th * 5 + 1) + 0.05 * Math.sin(th * 11));
          const x = Math.cos(th) * rad * A, z = oz + Math.sin(th) * rad * B;
          let h = H * Math.pow(Math.max(0, 1 - Math.pow(t, 2.4)), 0.7) * (1 + 0.1 * Math.sin(x * 2.3) + 0.06 * Math.sin(x * 5.1 + z * 3));
          if (i === NR) h = 0; p2.push(x, Math.max(0, h), Math.min(z, ZC - 0.25 + SIDE(x) - 0.7 * Math.max(0, h - 1.75))); // 앞쪽은 얼굴 절벽 뒤로 물려요
          const cc = g1.clone().lerp(g2, 0.5 + 0.5 * Math.sin(x * 4 + z * 3)); if (t > 0.7) cc.lerp(g3, (t - 0.7) * 2); c2.push(cc.r, cc.g, cc.b); } }
        for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * NA + j, b = i * NA + (j + 1) % NA; i2.push(a, b, a + NA, b, b + NA, a + NA); }
        const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(c2, 3)); gg.setIndex(i2); gg.computeVertexNormals();
        const mm = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 })); mm.castShadow = mm.receiveShadow = true; g.add(mm); }
      [[-1.55, -0.3, 0.75, 0.22], [-1.2, -1.0, 0.95, 0.26], [-0.6, -1.35, 0.7, 0.2], [0.3, -1.4, 0.85, 0.24], [1.0, -1.1, 1.0, 0.25], [1.55, -0.45, 0.7, 0.2], [0.0, -0.75, 0.6, 0.3], [-0.7, -0.4, 0.5, 0.3], [0.75, -0.35, 0.55, 0.28]].forEach(([x, z, hh, r], k) => {
        const by = 2.75 * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.hypot(x / 2.4, (z + 0.45) / 1.45)), 2.4)), 0.7);
        P(g, T(new THREE.IcosahedronGeometry(1, 0), 0, 0, 0, r, hh, r * 0.8, k), k % 2 ? '#aaa197' : '#958c83', x, by + hh * 0.35, z);
      });
      // ── 소나무 숲(폰데로사 소나무): 산 둘레와 비탈, 얼굴 앞은 비워요
      const pine = (x, z, s) => { const y = 0; P(g, cyl(0.02 * s, 0.03 * s, 0.25 * s, 5), '#5a3f2c', x, y + 0.12 * s, z); for (let k = 0; k < 3; k++) P(g, cone((0.16 - k * 0.04) * s, (0.28 - k * 0.04) * s, 7), k % 2 ? '#2f5a35' : '#264d2e', x, y + (0.3 + k * 0.15) * s, z); };
      for (let k = 0; k < 64; k++) { const a = k * 2.399 + 0.3, r = 1.0 + (k % 5) * 0.06; const x = Math.cos(a) * r * 2.55, z = -0.45 + Math.sin(a) * r * 1.75; if (z > 0.5 && Math.abs(x) < 1.7) continue; pine(x, z, 0.85 + (k % 4) * 0.12); }
      for (const [x, z] of [[-1.95, 0.9], [-2.2, 0.4], [1.95, 0.95], [2.25, 0.35], [-1.7, 1.4], [1.75, 1.45]]) pine(x, z, 1.05);
      // ── 바닥(숲 흙), 전망대 테라스와 깃발의 길(주와 영토 깃발이 늘어선 화강암 기둥 길)
      P(g, cyl(1, 1, 0.04, 40), '#6f7d4a', 0, 0.02, 0.1, { s: [2.85, 1, 2.35] });
      P(g, box(1.9, 0.08, 0.5), '#cfc6b8', 0, 0.06, 2.05); P(g, box(1.9, 0.12, 0.04), '#b9b0a2', 0, 0.12, 1.82); // 전망대 테라스와 난간
      P(g, box(0.36, 0.05, 0.75), '#d7cfc2', 0, 0.045, 2.65); // 깃발의 길
      for (let k = 0; k < 6; k++) for (const sx of [-1, 1]) {
        const x = sx * 0.24, z = 2.38 + k * 0.11; P(g, box(0.05, 0.08, 0.05), '#c2b8aa', x, 0.08, z);
        P(g, cyl(0.004, 0.004, 0.34, 4), '#dddddd', x, 0.29, z);
        P(g, box(0.005, 0.045, 0.07), ['#c0392b', '#2e5aa8', '#f1c40f', '#27ae60', '#ecf0f1', '#8e44ad'][(k * 2 + (sx > 0)) % 6], x, 0.42, z + 0.035);
      }
      // 미국 국기(전망대 앞)
      P(g, cyl(0.008, 0.008, 0.6, 4), '#cccccc', 0.8, 0.38, 2.1);
      const cv = document.createElement('canvas'); cv.width = 76; cv.height = 40; const cx2 = cv.getContext('2d');
      for (let i = 0; i < 13; i++) { cx2.fillStyle = i % 2 ? '#ffffff' : '#b22234'; cx2.fillRect(0, i * 40 / 13, 76, 40 / 13 + 0.5); } cx2.fillStyle = '#3c3b6e'; cx2.fillRect(0, 0, 30, 21.5);
      const ft = new THREE.CanvasTexture(cv); ft.colorSpace = THREE.SRGBColorSpace;
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.12), new THREE.MeshStandardMaterial({ map: ft, side: THREE.DoubleSide })); flag.position.set(0.91, 0.62, 2.1); g.add(flag); anims.push((t) => { flag.rotation.y = Math.sin(t * 2.5) * 0.2; });
    },
    frontenac(g) {
      // 샤토 프롱트낙: 세인트로렌스강 위 절벽의 성 같은 호텔. 붉은 벽돌 몸체, 가운데 높은 사각 탑과 가파른 짙은 지붕,
      // 초록 구리 지붕을 인 여러 날개와 원뿔 지붕의 둥근 탑, 지붕창(도머), 앞쪽 뒤프랭 테라스 돌벽
      const BR = '#c96f4e', BRD = '#b05e40', CU = '#5f9a82', CUD = '#4c8270', DARK = '#5a3a32', WIN = '#e8e2d2', STN = '#a9a39a';
      P(g, box(3.2, 0.5, 2.2), '#8f8a82', 0, 0.25, -0.1); P(g, box(3.3, 0.22, 0.25), STN, 0, 0.11, 1.05); P(g, box(3.3, 0.05, 0.25), '#c9c3b8', 0, 0.24, 1.05);
      const win = (x, y, z, n, dx, w = 0.05, h = 0.07) => { for (let i = 0; i < n; i++) P(g, box(w, h, 0.01), WIN, x + i * dx, y, z); };
      const steep = (x, z, w, d, h, y, col) => P(g, T(new THREE.CylinderGeometry(0.12, 0.7071, 1, 4, 1), 0, 0, 0, w, h, d, Math.PI / 4), col, x, y + h / 2, z);
      const dormers = (x0, z, w, y, n) => { for (let i = 0; i < n; i++) { const x = x0 - w / 2 + (i + 0.5) * w / n; P(g, box(0.07, 0.08, 0.06), BRD, x, y, z); P(g, T(new THREE.ConeGeometry(0.06, 0.08, 4), 0, 0, 0, 1, 1, 1, Math.PI / 4), CUD, x, y + 0.08, z); P(g, box(0.035, 0.05, 0.01), WIN, x, y, z + 0.031); } };
      const turret = (x, z, r, h, y0) => { P(g, cyl(r, r, h, 12), BR, x, y0 + h / 2, z); for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) { const a2 = Math.PI / 2 + (j - 1.5) * 0.45; P(g, box(0.035, 0.06, 0.01), WIN, x + Math.cos(a2) * r, y0 + 0.12 + k * 0.17, z + Math.sin(a2) * r, { r: [0, -a2 + Math.PI / 2, 0] }); } P(g, cone(r * 1.15, r * 3.2, 12), CU, x, y0 + h + r * 1.6, z); P(g, cyl(0.006, 0.006, 0.12, 4), '#333', x, y0 + h + r * 3.2 + 0.06, z); };
      const y0 = 0.5;
      // 양옆 날개
      for (const [x, z, w, d, h] of [[-1.05, 0.25, 0.9, 0.55, 0.55], [1.05, 0.3, 0.85, 0.5, 0.5], [-0.35, 0.55, 0.6, 0.4, 0.45], [0.45, 0.6, 0.55, 0.38, 0.42]]) {
        P(g, box(w, h, d), BR, x, y0 + h / 2, z); P(g, box(w + 0.02, 0.03, d + 0.02), '#d9c4a8', x, y0 + 0.08, z);
        for (let r2 = 0; r2 < Math.floor(h / 0.12); r2++) win(x - w / 2 + 0.08, y0 + 0.14 + r2 * 0.12, z + d / 2 + 0.005, Math.floor((w - 0.1) / 0.1), 0.1);
        steep(x, z, w * 1.02, d * 1.02, 0.34, y0 + h, CU); dormers(x, z + d / 2 - 0.02, w * 0.85, y0 + h + 0.06, Math.floor(w / 0.16));
      }
      // 왼쪽 큰 박공 지붕 블록
      P(g, box(0.45, 0.75, 0.45), BR, -1.25, y0 + 0.38, -0.2); steep(-1.25, -0.2, 0.47, 0.47, 0.5, y0 + 0.75, CU); P(g, box(0.05, 0.25, 0.05), BRD, -1.15, y0 + 1.3, -0.25);
      // 가운데 높은 탑
      const tw = 0.6, th = 1.75;
      P(g, box(tw, th, tw), BR, 0, y0 + th / 2, -0.15);
      for (let r2 = 0; r2 < 13; r2++) win(-tw / 2 + 0.08, y0 + 0.15 + r2 * 0.12, -0.15 + tw / 2 + 0.005, 5, 0.11, 0.045, 0.065);
      for (const sx of [-1, 1]) P(g, box(0.05, th, 0.05), BRD, sx * tw / 2, y0 + th / 2, -0.15 + tw / 2);
      steep(0, -0.15, tw * 1.05, tw * 1.05, 0.6, y0 + th, DARK); dormers(0, -0.15 + tw / 2 - 0.03, tw * 0.8, y0 + th + 0.08, 4);
      for (const sx of [-1, 1]) { P(g, cone(0.06, 0.3, 8), DARK, sx * 0.27, y0 + th + 0.18, -0.15 + 0.27); P(g, cyl(0.005, 0.005, 0.15, 4), '#333', sx * 0.04, y0 + th + 0.68, -0.15); }
      P(g, box(0.25, 0.3, 0.25), BR, 0.3, y0 + th - 0.1, -0.5); steep(0.3, -0.5, 0.26, 0.26, 0.25, y0 + th + 0.05, CU);
      // 둥근 탑(원뿔 지붕)
      turret(-0.62, 0.78, 0.13, 0.55, y0); turret(0.9, 0.78, 0.14, 0.6, y0); turret(1.45, 0.45, 0.12, 0.5, y0); turret(-1.5, 0.45, 0.11, 0.5, y0);
      // 지붕 위 작은 첨탑과 굴뚝
      for (const [x, z] of [[-0.8, 0.25], [0.7, 0.3], [1.3, 0.2]]) P(g, cone(0.035, 0.3, 6), CUD, x, y0 + 0.95, z);
    },
    totem(g) {
      // 밴쿠버 스탠리 공원 브록턴 포인트의 토템폴: 태평양 북서 해안 원주민(퍼스트 네이션)이 붉은삼나무를 깎아 세운 기둥.
      // 가문·씨족의 이야기를 동물 문장(천둥새·독수리·까마귀·곰·범고래·개구리·비버)으로 쌓아 새기고 검정·빨강·청록·흰색으로 칠했어요.
      // 자갈 마당에 높이가 다른 기둥 여러 개가 반원으로 서 있고, 가운데에 날개를 편 천둥새 기둥, 뒤로는 붉은삼나무·더글러스전나무 숲
      const WOOD = '#a06c44', WOODD = '#7d5234', BLK = '#1f1d1b', RED = '#b5302a', TEAL = '#2b8c86', WHT = '#efe9dc', YEL = '#e2ad38', GRN = '#4e8a4a';
      // 얼굴 부품: 검은 테를 두른 타원 눈(흰 바탕·검은 눈동자)과 눈썹, 모두 기둥 앞면(+z)에 붙어요
      const eyes = (pg, y, r, sp = 0.055, big = 1) => { for (const e of [-1, 1]) { const x = e * sp;
        P(pg, sph(1, 12, 8), BLK, x, y, r * 0.9, { s: [0.05 * big, 0.034 * big, 0.022] }); P(pg, sph(1, 12, 8), WHT, x, y, r * 0.9 + 0.008, { s: [0.04 * big, 0.026 * big, 0.02] });
        P(pg, sph(1, 10, 6), BLK, x, y, r * 0.9 + 0.02, { s: [0.022 * big, 0.02 * big, 0.012] });
        P(pg, box(0.08 * big, 0.014, 0.02), BLK, x, y + 0.045 * big, r * 0.94, { r: [0, 0, -e * 0.08] }); } };
      // 기둥 한 토막(동물 한 마리): kind 에 따라 부리·주둥이·귀·날개·팔을 붙여요
      const fig = (pg, kind, y, h, r) => {
        const body = kind === 'whale' ? BLK : kind === 'frog' ? GRN : WOOD;
        P(pg, cyl(r * 0.96, r, h, 14), body, 0, y + h / 2, 0);
        P(pg, cyl(r * 1.01, r * 1.01, 0.025, 14), BLK, 0, y + 0.012, 0); // 토막 사이 검은 홈
        const ey = y + h * 0.66, fz = r * 0.95;
        if (kind === 'eagle' || kind === 'raven') {
          eyes(pg, ey, r);
          if (kind === 'eagle') { P(pg, cone(0.05, 0.16, 8), YEL, 0, ey - 0.06, fz + 0.07, { r: [Math.PI / 2, 0, 0] }); P(pg, cone(0.03, 0.09, 6), YEL, 0, ey - 0.12, fz + 0.13, { r: [Math.PI, 0, 0] }); }
          else P(pg, cone(0.045, 0.32, 8), BLK, 0, ey - 0.05, fz + 0.15, { r: [Math.PI / 2, 0, 0] });
          // 접은 날개: 옆구리에 깃털 줄무늬
          for (const e of [-1, 1]) { P(pg, box(0.05, h * 0.75, r * 1.3), kind === 'raven' ? BLK : TEAL, e * r * 0.98, y + h * 0.45, 0.02, { r: [0, 0, e * 0.08] });
            for (let k = 0; k < 4; k++) P(pg, box(0.055, 0.03, r * 0.9), k % 2 ? RED : BLK, e * r * 1.0, y + 0.08 + k * h * 0.17, 0.05); }
          P(pg, box(r * 1.1, 0.04, 0.03), RED, 0, y + h * 0.22, fz + 0.01); // 가슴 띠
        } else if (kind === 'bear') {
          eyes(pg, ey, r, 0.06);
          for (const e of [-1, 1]) P(pg, sph(0.045, 8, 6), WOOD, e * r * 0.62, y + h + 0.01, 0.02, { s: [1, 0.8, 0.6] }); // 귀
          P(pg, box(0.13, 0.08, 0.1), WOOD, 0, ey - 0.08, fz + 0.04); P(pg, box(0.07, 0.035, 0.02), BLK, 0, ey - 0.06, fz + 0.1); // 주둥이와 코
          P(pg, box(0.15, 0.05, 0.04), RED, 0, ey - 0.16, fz + 0.03); for (let k = 0; k < 4; k++) P(pg, box(0.02, 0.022, 0.02), WHT, -0.045 + k * 0.03, ey - 0.15, fz + 0.055); // 혀와 이빨
          for (const e of [-1, 1]) { P(pg, cyl(0.03, 0.03, 0.2, 6), WOOD, e * 0.09, y + h * 0.25, fz + 0.01, { r: [0, 0, e * 1.2] }); P(pg, box(0.05, 0.03, 0.03), BLK, e * 0.02, y + h * 0.2, fz + 0.03); } // 배 앞에 모은 앞발
        } else if (kind === 'whale') {
          // 범고래: 검은 몸에 흰 눈 무늬, 이빨 가득한 입, 앞으로 솟은 등지느러미
          for (const e of [-1, 1]) P(pg, sph(1, 10, 6), WHT, e * 0.07, ey + 0.02, fz, { s: [0.05, 0.03, 0.02] });
          eyes(pg, ey - 0.03, r, 0.06, 0.8);
          P(pg, box(0.2, 0.045, 0.03), RED, 0, ey - 0.13, fz + 0.01); for (let k = 0; k < 6; k++) P(pg, box(0.018, 0.022, 0.02), WHT, -0.075 + k * 0.03, ey - 0.12, fz + 0.03);
          const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(0.2, 0); fin.quadraticCurveTo(0.1, 0.16, 0.26, 0.36); fin.quadraticCurveTo(0.02, 0.3, 0, 0);
          P(pg, new THREE.ExtrudeGeometry(fin, { depth: 0.035, bevelEnabled: false }), BLK, 0.0175, y + h * 0.12, fz - 0.05, { r: [0, -Math.PI / 2, 0] });
          P(pg, box(0.04, 0.03, 0.18), WHT, 0, y + h * 0.3, fz + 0.12, { r: [-0.6, 0, 0] });
        } else if (kind === 'frog') {
          eyes(pg, ey + 0.02, r, 0.065, 1.15);
          P(pg, box(0.22, 0.04, 0.03), RED, 0, ey - 0.09, fz + 0.01); // 넓은 입
          for (const e of [-1, 1]) { P(pg, cyl(0.028, 0.028, 0.18, 6), GRN, e * 0.11, y + h * 0.2, fz, { r: [0, 0, e * 0.9] }); for (let k = 0; k < 3; k++) P(pg, box(0.015, 0.04, 0.02), BLK, e * (0.16 + k * 0.022), y + h * 0.1, fz - 0.01); }
        } else if (kind === 'beaver') {
          eyes(pg, ey, r, 0.055);
          P(pg, box(0.09, 0.06, 0.06), WOOD, 0, ey - 0.08, fz + 0.03); P(pg, box(0.05, 0.06, 0.02), WHT, 0, ey - 0.14, fz + 0.04); P(pg, box(0.004, 0.06, 0.021), BLK, 0, ey - 0.14, fz + 0.045); // 큰 앞니 두 개
          const tl = P(pg, box(0.14, 0.2, 0.025), WOODD, 0, y + h * 0.18, fz + 0.02); for (let k = 0; k < 3; k++) P(pg, box(0.145, 0.008, 0.028), BLK, 0, y + h * 0.1 + k * 0.05, fz + 0.022); // 앞에 세운 비늘 꼬리
        } else { // human: 사람 얼굴과 무릎 위 손
          eyes(pg, ey, r, 0.045, 0.85);
          P(pg, box(0.03, 0.07, 0.035), WOOD, 0, ey - 0.05, fz + 0.02); P(pg, box(0.07, 0.022, 0.02), RED, 0, ey - 0.11, fz + 0.01);
          for (const e of [-1, 1]) { P(pg, box(0.035, 0.03, 0.12), TEAL, e * 0.07, y + h * 0.3, fz + 0.01); P(pg, box(0.05, 0.035, 0.03), WOOD, e * 0.05, y + h * 0.3, fz + 0.07); }
        }
      };
      // 기둥 꼭대기 장식
      const top = (pg, kind, y, r) => {
        if (kind === 'watchman') { // 고깔 모자(포틀래치 고리 모자)를 쓴 망보는 사람
          P(pg, cyl(r * 0.85, r * 0.95, 0.22, 12), WOOD, 0, y + 0.11, 0); eyes(pg, y + 0.12, r * 0.9, 0.04, 0.7);
          for (let k = 0; k < 4; k++) P(pg, cyl(r * (0.75 - k * 0.12), r * (0.8 - k * 0.12), 0.06, 12), k % 2 ? RED : BLK, 0, y + 0.25 + k * 0.06, 0);
        } else if (kind === 'thunder') { // 천둥새: 넓게 편 날개, 갈고리 부리, 머리 위 말린 깃
          P(pg, cyl(r * 0.9, r, 0.3, 14), TEAL, 0, y + 0.15, 0); eyes(pg, y + 0.18, r, 0.06, 1.1);
          P(pg, cone(0.06, 0.2, 8), YEL, 0, y + 0.12, r + 0.09, { r: [Math.PI / 2, 0, 0] }); P(pg, cone(0.035, 0.12, 6), YEL, 0, y + 0.04, r + 0.17, { r: [Math.PI, 0, 0] });
          P(pg, new THREE.TorusGeometry(0.07, 0.02, 6, 12, Math.PI * 1.5), RED, 0, y + 0.38, -0.02, { r: [0, Math.PI / 2, 0] });
          const wing = new THREE.Shape(); wing.moveTo(0, 0.1); wing.bezierCurveTo(0.2, 0.32, 0.5, 0.34, 0.72, 0.3); wing.lineTo(0.66, 0.16);
          for (let k = 0; k < 5; k++) { const x = 0.62 - k * 0.12; wing.lineTo(x, -0.08 - (4 - k) * 0.015); wing.lineTo(x - 0.06, 0.02); }
          wing.lineTo(0, -0.05); wing.closePath();
          const wg = new THREE.ExtrudeGeometry(wing, { depth: 0.04, bevelEnabled: false });
          for (const e of [-1, 1]) { const w = new THREE.Group(); w.position.set(e * r * 0.8, y + 0.1, -0.02); w.scale.set(e, 1, 1); w.rotation.y = e * 0.18; pg.add(w);
            P(w, wg, WOOD, 0, 0, 0); P(w, box(0.66, 0.03, 0.01), BLK, 0.36, 0.25, 0.045, { r: [0, 0, 0.05] }); P(w, box(0.5, 0.06, 0.01), RED, 0.3, 0.15, 0.045);
            for (let k = 0; k < 5; k++) { const x = 0.59 - k * 0.12; P(w, box(0.05, 0.12, 0.01), k % 2 ? BLK : TEAL, x, -0.01, 0.045); P(w, sph(0.018, 6, 4), WHT, x, 0.05, 0.05); } }
        } else if (kind === 'eagle') { P(pg, cyl(r * 0.9, r, 0.22, 14), WOOD, 0, y + 0.11, 0); eyes(pg, y + 0.13, r, 0.05); P(pg, cone(0.045, 0.15, 8), YEL, 0, y + 0.08, r + 0.07, { r: [Math.PI / 2, 0, 0] }); P(pg, cone(0.03, 0.08, 6), YEL, 0, y + 0.02, r + 0.13, { r: [Math.PI, 0, 0] });
          for (const e of [-1, 1]) P(pg, box(0.24, 0.13, 0.035), TEAL, e * (r + 0.1), y + 0.14, 0, { r: [0, 0, e * 0.45] }); }
      };
      // 기둥 하나: 아래에서 위로 동물을 쌓아요. 앞면이 마당 앞쪽(관람객 쪽)을 바라봐요
      const pole = (x, z, r, stack, topKind) => {
        const pg = new THREE.Group(); pg.position.set(x, 0, z); pg.rotation.y = Math.atan2(-x, 3.2 - z); g.add(pg);
        P(pg, cyl(r * 1.15, r * 1.25, 0.08, 12), '#8d877c', 0, 0.04, 0); // 밑동 돌 받침
        let y = 0.06; for (const [kind, h] of stack) { fig(pg, kind, y, h, r); y += h; }
        top(pg, topKind, y, r); return pg;
      };
      // 자갈 마당과 돌 테두리, 마당 앞 낮은 울타리와 안내판
      P(g, cyl(1.9, 1.95, 0.04, 28), '#c9bea6', 0, 0.02, 0.15, { s: [1, 1, 0.72] });
      P(g, new THREE.TorusGeometry(1.92, 0.035, 4, 36), '#8d877c', 0, 0.04, 0.15, { r: [Math.PI / 2, 0, 0], s: [1, 0.72, 1] });
      for (let k = 0; k < 9; k++) { const a = Math.PI * (0.18 + k * 0.08), px = Math.cos(a) * 1.75, pz = 0.15 + Math.sin(a) * 1.75 * 0.72;
        P(g, cyl(0.02, 0.02, 0.16, 5), WOODD, px, 0.1, pz); if (k < 8) { const a2 = a + Math.PI * 0.08; P(g, box(Math.hypot(Math.cos(a2) * 1.75 - px, 0.15 + Math.sin(a2) * 1.26 - pz), 0.012, 0.012), '#55504b', (px + Math.cos(a2) * 1.75) / 2, 0.14, (pz + 0.15 + Math.sin(a2) * 1.26) / 2, { r: [0, -Math.atan2(0.15 + Math.sin(a2) * 1.26 - pz, Math.cos(a2) * 1.75 - px), 0] }); } }
      P(g, box(0.36, 0.22, 0.03), '#5a3d2a', 1.25, 0.28, 1.2, { r: [-0.35, -0.4, 0] }); P(g, box(0.3, 0.16, 0.01), '#e8dfc8', 1.255, 0.285, 1.218, { r: [-0.35, -0.4, 0] });
      for (const e of [-1, 1]) P(g, cyl(0.015, 0.015, 0.2, 4), '#5a3d2a', 1.25 + e * 0.15 * Math.cos(0.4), 0.1, 1.17 + e * 0.15 * Math.sin(0.4));
      P(g, box(0.5, 0.02, 0.9), '#b8ac92', 0, 0.02, 1.75); // 마당으로 들어오는 길
      // 토템폴들: 가운데 천둥새 기둥이 가장 높고, 양옆으로 높이가 다른 기둥이 반원으로 서요
      pole(0, -0.55, 0.15, [['bear', 0.55], ['human', 0.45], ['whale', 0.55], ['eagle', 0.5]], 'thunder');
      pole(-0.82, -0.35, 0.13, [['beaver', 0.5], ['frog', 0.42], ['raven', 0.55]], 'watchman');
      pole(0.82, -0.35, 0.13, [['whale', 0.5], ['bear', 0.5], ['human', 0.4]], 'eagle');
      pole(-1.45, 0.15, 0.12, [['frog', 0.4], ['human', 0.4], ['bear', 0.45]], 'eagle');
      pole(1.45, 0.15, 0.12, [['bear', 0.42], ['raven', 0.5]], 'watchman');
      pole(-0.42, 0.15, 0.1, [['human', 0.38], ['eagle', 0.4]], 'watchman');
      pole(0.45, 0.2, 0.1, [['frog', 0.35], ['beaver', 0.4]], 'eagle');
      // 뒤를 두른 침엽수림: 붉은삼나무(늘어진 가지)와 더글러스전나무, 앞쪽엔 고사리 덤불
      const conifer = (x, z, h, c1, c2) => { P(g, cyl(0.05, 0.08, h * 0.35, 6), '#6b4630', x, h * 0.17, z);
        for (let k = 0; k < 4; k++) { const t = k / 4, rr = (0.42 - t * 0.28) * (h / 2.4), ch = h * 0.3; P(g, cone(rr, ch, 7), k % 2 ? c1 : c2, x, h * (0.3 + t * 0.55) + ch / 2, z, { r: [0, k * 0.6, 0] }); } };
      let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let k = 0; k < 17; k++) { const a = Math.PI * (1.0 + k / 16), rad = 2.05 + rnd() * 0.35;
        conifer(Math.cos(a) * rad, 0.15 + Math.sin(a) * rad * 0.8, 1.9 + rnd() * 1.3, k % 3 ? '#2f5d3a' : '#3a6b3f', k % 2 ? '#24502f' : '#2c5a35'); }
      for (const [x, z, h] of [[-2.25, 0.85, 1.8], [2.3, 0.8, 2.0], [-2.0, 1.45, 1.4], [2.05, 1.5, 1.5]]) conifer(x, z, h, '#2f5d3a', '#24502f');
      for (let k = 0; k < 12; k++) { const a = Math.PI * (1.05 + k / 12.5), rad = 1.88 + rnd() * 0.12; P(g, sph(0.12, 7, 5), k % 2 ? '#5e9a48' : '#4f8a3e', Math.cos(a) * rad, 0.06, 0.15 + Math.sin(a) * rad * 0.74, { s: [1.3, 0.6, 1] }); }
    },
    chichen(g) {
      // 치첸이트사 엘카스티요: 9단 계단식 피라미드(단마다 경사진 벽과 오목한 띠), 네 면의 가파른 계단과 난간, 꼭대기 신전, 계단 밑의 뱀 머리
      const C = '#d8ccae', CD = '#b9ac8f', CL = '#e6dcc2';
      const N = 9, B = 2.1, T0 = 0.66, H = 1.5, sh = H / N;
      for (let i = 0; i < N; i++) { const w = B - (B - T0) * (i / N), w2 = B - (B - T0) * ((i + 0.85) / N); P(g, cyl(w2 * 0.7071, w * 0.7071, sh * 0.8, 4), i % 2 ? C : CD, 0, i * sh + sh * 0.4, 0, { r: [0, Math.PI / 4, 0] }); P(g, box(w2 + 0.01, sh * 0.2, w2 + 0.01), CL, 0, i * sh + sh * 0.9, 0);
        for (const r of [0, 1, 2, 3]) { const a = r * Math.PI / 2; for (const off of [-0.32, 0.32]) P(g, box(w2 * 0.18, sh * 0.32, 0.01), '#a99c80', Math.sin(a) * (w2 / 2 + 0.06) + Math.cos(a) * off * w2, i * sh + sh * 0.42, Math.cos(a) * (w2 / 2 + 0.06) - Math.sin(a) * off * w2, { r: [0, a, 0] }); } }
      const run = (B - T0) / 2, L = Math.hypot(run + 0.08, H), ang = Math.atan2(H, run + 0.08);
      for (const r of [0, 1, 2, 3]) { const a = r * Math.PI / 2, stair = new THREE.Group(); stair.rotation.y = a; g.add(stair);
        const zc = T0 / 2 + run / 2 + 0.04;
        P(stair, box(0.42, 0.06, L), CL, 0, H / 2, zc, { r: [ang, 0, 0] });
        for (let k = 0; k < 18; k++) { const u = (k + 0.5) / 18; P(stair, box(0.4, 0.012, 0.01), '#a99c80', 0, H * (1 - u) + 0.02, T0 / 2 + 0.04 + (run + 0.08) * u, { r: [0, 0, 0] }); }
        for (const sx of [-1, 1]) P(stair, box(0.07, 0.09, L), C, sx * 0.24, H / 2 + 0.02, zc, { r: [ang, 0, 0] });
        if (r === 0) for (const sx of [-1, 1]) { P(stair, box(0.13, 0.12, 0.2), '#cfc3a6', sx * 0.24, 0.06, B / 2 + 0.12); P(stair, box(0.07, 0.04, 0.04), '#7a6a50', sx * 0.24, 0.07, B / 2 + 0.23); } }
      // 꼭대기 신전
      P(g, box(0.58, 0.32, 0.52), C, 0, H + 0.16, 0); P(g, box(0.64, 0.06, 0.58), CL, 0, H + 0.35, 0); P(g, box(0.6, 0.06, 0.54), C, 0, H + 0.41, 0);
      for (const r of [0, 1, 2, 3]) { const a = r * Math.PI / 2; P(g, box(0.22, 0.2, 0.02), '#3a332a', Math.sin(a) * 0.29, H + 0.12, Math.cos(a) * 0.29, { r: [0, a, 0] }); if (r === 0) for (const x of [-0.05, 0.05]) P(g, cyl(0.02, 0.02, 0.2, 6), C, x, H + 0.12, 0.29); }
    },
    panama(g) {
      P(g, box(1.0, 0.5, 4.4), '#7aa860', 1.2, 0.0, 0); P(g, box(1.0, 0.5, 4.4), '#7aa860', -1.2, 0.0, 0);
      [[-1.6, 0.12], [-0.5, 0.32], [0.6, 0.52], [1.7, 0.32]].forEach(([z, y]) => P(g, box(1.4, 0.05, 1.05), '#4ea3e4', 0, y, z));
      for (const z of [-1.05, 0.05, 1.15]) P(g, box(1.4, 0.55, 0.06), '#5a5f68', 0, 0.3, z);
      P(g, box(0.35, 0.18, 0.8), '#2f4f7a', 0, 0.62, 0.6); ['#d64545', '#ffcf5a', '#3b82c4', '#7cc35a'].forEach((c, i) => P(g, box(0.28, 0.12, 0.15), c, 0, 0.77, 0.3 + i * 0.17));
      P(g, box(0.25, 0.25, 0.2), W, 0, 0.83, 0.92);
    },
    machupicchu(g) {
      // 마추픽추: 뒤로 뾰족하게 솟은 와이나픽추 봉우리, 산비탈을 따라 층층이 내려가는 초록 계단식 밭과 돌 축대,
      // 지붕 없이 박공 벽만 남은 회색 돌집 유적, 가운데 잔디 광장과 돌계단
      const ST = '#9a9184', STD = '#7d756a', GR = '#78b252', GRD = '#5f9a44';
      const peak = new THREE.ConeGeometry(0.85, 2.9, 7, 4); const pp = peak.attributes.position; for (let i = 0; i < pp.count; i++) { const y = pp.getY(i); pp.setX(i, pp.getX(i) * (1 + 0.12 * Math.sin(y * 4 + i))); pp.setZ(i, pp.getZ(i) * (1 + 0.1 * Math.cos(y * 3 + i))); } peak.computeVertexNormals();
      P(g, peak, '#4f8a42', 0.35, 1.45, -1.75); P(g, cone(0.25, 0.5, 6), '#7d756a', 0.35, 2.75, -1.75);
      P(g, cone(0.9, 1.0, 6), '#5f9a4c', -1.3, 0.5, -1.6); P(g, cone(0.7, 0.8, 6), '#6aa656', 1.6, 0.4, -1.3);
      P(g, box(3.2, 0.5, 2.0), STD, 0, 0.25, -0.2); P(g, box(3.1, 0.05, 1.9), GR, 0, 0.52, -0.2);
      // 계단식 밭: 앞쪽 비탈로 층층이
      for (let i = 0; i < 6; i++) { const z = 0.85 + i * 0.22, y = 0.45 - i * 0.075, w = 2.6 - i * 0.15; P(g, box(w, 0.075, 0.22), STD, -0.25 + i * 0.05, y - 0.04, z); P(g, box(w, 0.02, 0.2), i % 2 ? GR : GRD, -0.25 + i * 0.05, y, z); }
      // 돌계단
      for (let i = 0; i < 6; i++) P(g, box(0.18, 0.04, 0.2), '#b3aa9c', 1.05, 0.48 - i * 0.075, 0.85 + i * 0.22);
      // 지붕 없는 돌집: 네 벽과 양 끝 박공 벽
      const hut = (x, z, ry, s = 1) => { const h = new THREE.Group(); h.position.set(x, 0.53, z); h.rotation.y = ry; h.scale.setScalar(s); g.add(h);
        P(h, box(0.42, 0.22, 0.04), ST, 0, 0.11, 0.14); P(h, box(0.42, 0.22, 0.04), ST, 0, 0.11, -0.14);
        for (const sx of [-1, 1]) { P(h, box(0.04, 0.22, 0.32), ST, sx * 0.19, 0.11, 0); P(h, T(new THREE.CylinderGeometry(0.01, 0.17, 0.16, 3), 0, 0, 0, 1, 1, 1, Math.PI / 2, 0, 0), STD, sx * 0.19, 0.28, 0, { s: [0.25, 1, 1], r: [0, Math.PI / 2, 0] }); }
        P(h, box(0.08, 0.12, 0.05), '#3e3a35', 0, 0.06, 0.15); };
      [[-1.0, -0.6, 0.1], [-0.5, -0.65, 0.05], [0.0, -0.7, -0.05], [0.55, -0.6, 0.1], [1.05, -0.55, 0], [-0.8, -0.05, 1.57], [0.95, 0.05, 1.5], [1.25, -0.2, 0.3]].forEach(([x, z, r]) => hut(x, z, r, 1));
      P(g, box(1.0, 0.02, 0.5), '#8cc260', 0.05, 0.53, 0.15);
      for (const [x, z, w, d] of [[-1.35, 0.3, 0.05, 0.6], [1.45, 0.25, 0.05, 0.6], [0, 0.6, 2.4, 0.05]]) P(g, box(w, 0.14, d), ST, x, 0.6, z);
    },
    cristo(g) {
      P(g, cone(1.1, 2.0, 7), '#6b8f5a', 0, 1.0, 0); P(g, box(0.25, 0.25, 0.25), '#cfc9bd', 0, 2.05, 0);
      P(g, box(0.16, 0.6, 0.12), '#f2f0ea', 0, 2.47, 0); P(g, cone(0.15, 0.4, 8), '#f2f0ea', 0, 2.3, 0); P(g, box(0.85, 0.08, 0.08), '#f2f0ea', 0, 2.66, 0); P(g, sph(0.07, 8, 6), '#f2f0ea', 0, 2.84, 0);
    },
    brasilia(g) {
      // 브라질리아 대성당: 부메랑 모양 콘크리트 기둥 16개가 아래는 넓게, 허리는 좁게, 꼭대기는 꽃잎처럼 벌어지는 쌍곡면,
      // 기둥 사이는 파랑·초록·흰 물결 스테인드글라스, 꼭대기 둥근 지붕과 빛살 십자가, 둘레의 반사 연못과 줄무늬 광장
      const CON = '#e8ebee', H = 2.4, Y0 = 0.06, R0 = 1.55, RW = 0.3, YW = 0.68;
      const rAt = (u) => (u < YW ? RW + (R0 - RW) * Math.pow(1 - u / YW, 2.2) : RW + 0.6 * Math.pow((u - YW) / (1 - YW), 1.3));
      P(g, cyl(2.0, 2.0, 0.03, 36), '#ece2c8', 0, 0.015, 0); for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; P(g, box(0.02, 0.005, 0.6), '#9fc07a', Math.cos(a) * 1.7, 0.034, Math.sin(a) * 1.7, { r: [0, -a + Math.PI / 2, 0] }); }
      P(g, new THREE.RingGeometry(R0 + 0.05, R0 + 0.3, 40).rotateX(-Math.PI / 2), '#6fb6dc', 0, 0.04, 0);
      // 스테인드글라스 면
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const c = cv.getContext('2d');
      c.fillStyle = '#4c7fb8'; c.fillRect(0, 0, 256, 128);
      for (let i = 0; i < 16; i++) { c.fillStyle = ['#2f9b86', '#9cc8e8', '#e9eef2', '#2f5f9a', '#5aa8d8'][i % 5]; c.beginPath(); c.ellipse(Math.random() * 256, Math.random() * 128, 20 + Math.random() * 40, 6 + Math.random() * 12, Math.random() * 0.6 - 0.3, 0, 7); c.fill(); }
      c.strokeStyle = 'rgba(30,40,60,.35)'; c.lineWidth = 1; for (let x = 0; x < 256; x += 8) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 128); c.stroke(); } for (let y = 0; y < 128; y += 8) { c.beginPath(); c.moveTo(0, y); c.lineTo(256, y); c.stroke(); }
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(3, 1);
      const prof = []; for (let i = 0; i <= 14; i++) { const u = (i / 14) * 0.7; prof.push(new THREE.Vector2(rAt(u) - 0.025, Y0 + u * H)); }
      const glass = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.25, metalness: 0.2, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })); g.add(glass);
      P(g, cyl(rAt(0.7) - 0.02, rAt(0.7) - 0.02, 0.05, 32), '#cfd4d9', 0, Y0 + 0.7 * H, 0); P(g, cyl(rAt(0.7) - 0.06, rAt(0.7) - 0.06, 0.06, 32), '#7aa6c8', 0, Y0 + 0.7 * H + 0.02, 0);
      // 부메랑 기둥: 위로 갈수록 가늘어지는 납작한 띠
      for (let k = 0; k < 16; k++) {
        const a0 = (k / 16) * Math.PI * 2, n = 24, pos = [], idx = [];
        for (let i = 0; i <= n; i++) {
          const u = i / n, r = rAt(u), y = Y0 + u * H, w = 0.24 * (1 - u) + 0.04 * u, th = 0.08 * (1 - u * 0.6);
          const cx = Math.cos(a0), cz = Math.sin(a0), tx = -cz, tz = cx;
          for (const [s1, s2] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { const rr = r + s2 * th; pos.push(cx * rr + tx * s1 * w / 2, y, cz * rr + tz * s1 * w / 2); }
        }
        for (let i = 0; i < n; i++) for (let f = 0; f < 4; f++) { const a2 = i * 4 + f, b2 = i * 4 + (f + 1) % 4; idx.push(a2, a2 + 4, b2, b2, a2 + 4, b2 + 4); }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
        const m = P(g, geo, CON); m.material = m.material.clone(); m.material.side = THREE.DoubleSide;
      }
      // 빛살 십자가
      const cy = Y0 + 0.7 * H;
      P(g, cyl(0.012, 0.012, 1.1, 5), '#7f8f9a', 0, cy + 0.55, 0); P(g, box(0.5, 0.02, 0.02), '#7f8f9a', 0, cy + 0.88, 0);
      for (let k = 0; k < 8; k++) P(g, box(0.16, 0.012, 0.012), '#7f8f9a', 0, cy + 0.88, 0, { r: [0, Math.PI / 2, k * Math.PI / 8] });
    },
    obelisco(g) {
      P(g, box(4.4, 0.03, 0.9), '#6e7076', 0, 0.02, 0); P(g, box(0.9, 0.031, 3.4), '#6e7076', 0, 0.02, 0);
      P(g, box(0.4, 0.12, 0.4), W, 0, 0.08, 0); P(g, T(cyl(0.11, 0.17, 2.3, 4), 0, 0, 0, 1, 1, 1, Math.PI / 4), W, 0, 1.28, 0); P(g, cone(0.12, 0.25, 4), W, 0, 2.55, 0, { r: [0, Math.PI / 4, 0] });
      for (const [x, z] of [[-1.5, -1.0], [1.5, -1.0], [-1.5, 1.0], [1.5, 1.0]]) P(g, box(0.7, 0.6, 0.6), '#d9cbb0', x, 0.3, z);
    },
    moai(g) {
      // 라파누이(이스터섬): 세 화산(북서 테레바카·동쪽 포이케·남서 라노 카우)이 모서리를 이루는 삼각형 섬.
      // 검은 현무암 절벽 위로 풀이 덮인 낮은 언덕이 이어지고, 라노 카우에는 갈대가 자라는 분화구 호수가 있어요.
      // 남동쪽 바닷가 아후 통가리키에는 모아이 15개가 바다를 등지고 섬 안쪽을 보며 서 있고(앞마당엔 굴러떨어진 푸카오),
      // 바로 뒤 채석장 라노 라라쿠 비탈에는 몸이 묻힌 머리들, 북쪽 아나케나 흰 모래 해변에는 푸카오(붉은 돌 모자)를 쓴
      // 아후 나우나우의 모아이 7개와 야자나무가 있어요. 로컬 x=동, z=남
      const vcMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 });
      const VC = (geo) => { const m = new THREE.Mesh(geo, vcMat); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
      // ---- 섬 윤곽: 세 모서리(화산)와 변의 중간점을 지나는 닫힌 곡선
      const CORNER = { poike: [3.1, -0.15], kau: [-1.85, 1.95], tere: [-1.3, -1.95] };
      const ctrl = [CORNER.poike, [0.75, 1.12], CORNER.kau, [-1.82, 0.0], CORNER.tere, [0.95, -1.28]].map(([x, z]) => new THREE.Vector3(x, 0, z));
      const NS = 84, outline = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal').getSpacedPoints(NS).slice(0, NS);
      const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
      const bump = (x, z, cx, cz, rad, H) => { const d = Math.hypot(x - cx, z - cz); return d >= rad ? 0 : H * (Math.cos(d / rad * Math.PI) + 1) / 2; };
      // 평평하게 다진 아후 자리(가운데·방향·반길이·반폭·높이)
      const SOUTH = new THREE.Vector2(4.95, -2.1).normalize(), NORTH_IN = new THREE.Vector2(-0.285, 0.958).normalize();
      const MS = 1.8; // 석상·아후 크기 배율(섬에 비해 눈에 띄게 크게)
      const TONG = { c: [1.36, 0.28], u: [-SOUTH.x, -SOUTH.y], L: 1.55, W: 0.46, h: 0.17 };
      const NAU = { c: [-0.2, -1.23], u: [NORTH_IN.y, -NORTH_IN.x], L: 0.75, W: 0.38, h: 0.15 };
      const padMask = (x, z, p) => { const dx = x - p.c[0], dz = z - p.c[1], a = Math.abs(dx * p.u[0] + dz * p.u[1]), b = Math.abs(-dx * p.u[1] + dz * p.u[0]); return (1 - sstep(p.L, p.L + 0.3, a)) * (1 - sstep(p.W, p.W + 0.25, b)); };
      const BEACH = [-0.08, -1.64];
      const KAU = [-1.35, 1.42], RARAKU = [0.6, -0.55];
      const crater = (x, z, h, c, rc, floor) => { const d = Math.hypot(x - c[0], z - c[1]); if (d >= rc) return h; const f = Math.pow(d / rc, 3); return floor + (h - floor) * f; };
      // t: 섬 가운데(0)에서 해안(1)까지
      const hAt = (x, z, t) => {
        let h = 0.13 + 0.07 * sstep(1, 0.45, t);
        h += bump(x, z, -1.15, -1.3, 1.15, 0.78) + bump(x, z, -0.3, -0.45, 0.9, 0.1); // 테레바카(가장 높은 화산)
        h += bump(x, z, 2.62, -0.28, 0.82, 0.42); // 포이케
        h += bump(x, z, KAU[0], KAU[1], 0.9, 0.46); // 라노 카우
        h += bump(x, z, RARAKU[0], RARAKU[1], 0.5, 0.26); // 라노 라라쿠
        h += bump(x, z, 0.1, 0.55, 0.45, 0.05) + bump(x, z, -0.6, 0.6, 0.35, 0.06); // 작은 언덕들
        h = crater(x, z, h, KAU, 0.4, 0.22);
        h = crater(x, z, h, RARAKU, 0.17, 0.28);
        const bd = Math.hypot(x - BEACH[0], z - BEACH[1]), bm = 1 - sstep(0.25, 0.6, bd); // 아나케나 해변은 물가까지 낮게 내려가요
        h = h * (1 - bm * sstep(0.7, 1, t)) + bm * sstep(0.7, 1, t) * 0.07;
        for (const p of [TONG, NAU]) { const m = padMask(x, z, p); h = h * (1 - m) + p.h * m; }
        return h;
      };
      // 섬 가운데에서 해안까지 비율(그 방향 윤곽점과 견줘요)
      const tOf = (x, z) => { const a = Math.atan2(z, x); let best = outline[0], bd = 9; for (const o of outline) { const d = Math.abs(Math.atan2(Math.sin(Math.atan2(o.z, o.x) - a), Math.cos(Math.atan2(o.z, o.x) - a))); if (d < bd) { bd = d; best = o; } } return Math.min(1, Math.hypot(x, z) / Math.hypot(best.x, best.z)); };
      const NR = 16, verts = [];
      for (let k = 0; k <= NR; k++) { const t = Math.pow(k / NR, 0.8), row = []; for (let i = 0; i < NS; i++) { const o = outline[i], x = o.x * t, z = o.z * t; row.push([x, hAt(x, z, t), z, t]); } verts.push(row); }
      const C = (hex) => new THREE.Color(hex);
      const GRASS = [C('#9cbf5c'), C('#a6c362'), C('#94b958'), C('#adc266')], ROCK = C('#7d6656'), SAND = C('#efe1b8'), TUFF = C('#b39c74'), CLIFF = C('#5a4b44'), CLIFF2 = C('#6c5a50');
      const faceCol = (x, y, z, t, ny) => {
        if (Math.hypot(x - BEACH[0], z - BEACH[1]) < 0.55 && t > 0.72) return SAND;
        if (Math.hypot(x - KAU[0], z - KAU[1]) < 0.47 && y > 0.32) return ROCK; // 분화구 테두리의 드러난 바위
        const rd = Math.hypot(x - RARAKU[0], z - RARAKU[1]);
        if (rd > 0.17 && rd < 0.46 && z - RARAKU[1] + (x - RARAKU[0]) * 0.3 > -0.05) return TUFF; // 채석장 비탈(누런 응회암)
        if (ny < 0.6) return ROCK;
        const n = Math.sin(x * 7.1 + z * 3.3) + Math.sin(z * 8.7 - x * 2.1);
        return GRASS[(n > 0.9 ? 3 : n > 0 ? 1 : n > -0.9 ? 0 : 2)];
      };
      const pos = [], col = [];
      const tri = (a, b, c, colr) => { pos.push(...a, ...b, ...c); for (let q = 0; q < 3; q++) col.push(colr.r, colr.g, colr.b); };
      const vA = new THREE.Vector3(), vB = new THREE.Vector3();
      const triT = (a, b, c) => {
        vA.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); vB.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); const ny = vA.cross(vB).normalize().y;
        const m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3, (a[3] + b[3] + c[3]) / 3];
        tri(a.slice(0, 3), b.slice(0, 3), c.slice(0, 3), faceCol(m[0], m[1], m[2], m[3], Math.abs(ny)));
      };
      for (let k = 0; k < NR; k++) for (let i = 0; i < NS; i++) {
        const i2 = (i + 1) % NS, a = verts[k][i], b = verts[k][i2], c = verts[k + 1][i], d = verts[k + 1][i2];
        if (k === 0) triT(a, d, c); else { triT(a, b, c); triT(b, d, c); }
      }
      // 해안 절벽: 바닷물 아래까지 내려가는 검은 현무암(해변은 모래 비탈)
      for (let i = 0; i < NS; i++) {
        const i2 = (i + 1) % NS, a = verts[NR][i], b = verts[NR][i2], s = 1.07;
        const a2 = [a[0] * s, -0.9, a[2] * s], b2 = [b[0] * s, -0.9, b[2] * s];
        const beach = Math.hypot((a[0] + b[0]) / 2 - BEACH[0], (a[2] + b[2]) / 2 - BEACH[1]) < 0.5;
        const cc = beach ? SAND : (i % 3 ? CLIFF : CLIFF2);
        tri(a.slice(0, 3), b.slice(0, 3), a2, cc); tri(b.slice(0, 3), b2, a2, cc);
      }
      const ig = new THREE.BufferGeometry(); ig.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ig.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); ig.computeVertexNormals();
      VC(ig);
      // 섬을 둘러싼 흰 파도 거품
      { const sh = new THREE.Shape(), hole = new THREE.Path(); outline.forEach((o, i) => { const x = o.x * 1.13, z = o.z * 1.13; i ? sh.lineTo(x, -z) : sh.moveTo(x, -z); }); outline.forEach((o, i) => { const x = o.x * 1.05, z = o.z * 1.05; i ? hole.lineTo(x, -z) : hole.moveTo(x, -z); }); sh.holes.push(hole);
        const fm = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshStandardMaterial({ color: '#f4fbff', transparent: true, opacity: 0.55, roughness: 0.6, depthWrite: false })); fm.rotation.x = -Math.PI / 2; fm.position.y = 0.05; g.add(fm); }
      // 분화구 호수(갈대 섬이 떠 있어요)
      P(g, cyl(0.31, 0.31, 0.02, 18), '#4f8f86', KAU[0], 0.25, KAU[1]);
      for (const [dx, dz, r] of [[0.08, -0.06, 0.07], [-0.1, 0.05, 0.06], [0.02, 0.13, 0.05], [-0.05, -0.15, 0.045], [0.16, 0.08, 0.04]]) P(g, cyl(r, r * 1.1, 0.025, 7), '#7d9a48', KAU[0] + dx, 0.265, KAU[1] + dz);
      P(g, cyl(0.12, 0.12, 0.02, 12), '#5a9a8a', RARAKU[0], 0.295, RARAKU[1]);

      // ---- 모아이 한 개(합친 지오메트리): 몸통·팔·배 위에서 만나는 손, 길쭉한 머리, 튀어나온 눈썹뼈와 그늘진 눈, 긴 코,
      // 꾹 다문 입술과 턱, 길게 늘어진 귀. 앞면이 +z, 발밑이 y=0
      const STONE = '#6e665e', STONE_D = '#4f4843', STONE_L = '#7b736a', RED = '#a24a33', RED_D = '#8a3c29';
      const fr = (wb, wt, h, d) => T(new THREE.CylinderGeometry(wt * 0.7071, wb * 0.7071, h, 4), 0, 0, 0, 1, 1, d / wb, Math.PI / 4); // 사각 뿔대(아래 폭 wb, 위 폭 wt, 깊이 d)
      const moaiGeo = (pukao) => {
        const w = 0.11, parts = [];
        const add = (geo, c, x, y, z, rx = 0, ry = 0, rz = 0) => { parts.push(colored(T(geo, x, y, z, 1, 1, 1, ry, rx, rz), c)); };
        add(fr(w * 0.94, w, 0.2, 0.072), STONE, 0, 0.1, 0); // 몸통(어깨 쪽이 살짝 넓어요)
        for (const s of [-1, 1]) {
          add(new THREE.BoxGeometry(0.014, 0.16, 0.03), STONE_L, s * (w / 2 + 0.002), 0.115, 0.006, 0, 0, s * 0.04); // 몸에 붙인 팔
          add(new THREE.BoxGeometry(0.036, 0.013, 0.008), STONE_L, s * 0.03, 0.045, 0.037, 0, 0, -s * 0.25); // 배 위에서 마주 닿는 손가락
        }
        add(new THREE.BoxGeometry(w * 0.88, 0.235, 0.082), STONE, 0, 0.312, 0.004, -0.06); // 길쭉한 머리(살짝 뒤로 젖혀요)
        add(new THREE.BoxGeometry(w * 0.92, 0.03, 0.03), STONE_L, 0, 0.37, 0.04, -0.06); // 눈썹뼈
        add(new THREE.BoxGeometry(w * 0.74, 0.026, 0.006), STONE_D, 0, 0.347, 0.044, -0.06); // 그늘진 눈두덩
        add(fr(0.04, 0.016, 0.1, 0.03), STONE_L, 0, 0.3, 0.05, -0.12); // 길고 곧은 코(콧망울이 넓어요)
        add(new THREE.BoxGeometry(w * 0.48, 0.014, 0.014), STONE_L, 0, 0.243, 0.046, -0.06); // 내민 입술
        add(new THREE.BoxGeometry(w * 0.42, 0.005, 0.004), STONE_D, 0, 0.236, 0.053, -0.06); // 꾹 다문 입
        add(new THREE.BoxGeometry(w * 0.62, 0.03, 0.026), STONE, 0, 0.212, 0.04, -0.06); // 턱
        for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.012, 0.12, 0.026), STONE_L, s * (w * 0.44 + 0.004), 0.31, -0.004, -0.06); // 길게 늘어진 귀
        if (pukao) { add(new THREE.CylinderGeometry(0.056, 0.06, 0.055, 9), RED, 0, 0.455, 0.008); add(new THREE.CylinderGeometry(0.032, 0.04, 0.016, 9), RED_D, 0, 0.49, 0.008); } // 푸카오(붉은 화산암 모자)
        return merge(parts);
      };
      const allMoai = [], M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
      const place = (geo, x, y, z, ry, s, rx = 0, rz = 0) => { const c = geo.clone(); E.set(rx, ry, rz, 'YXZ'); c.applyMatrix4(M4.compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E), new THREE.Vector3(s, s, s))); allMoai.push(c); };
      const plain = moaiGeo(false), capped = moaiGeo(true);
      // 아후(돌 기단): 바다 쪽은 다듬은 돌을 쌓은 벽, 안쪽은 비스듬히 깔린 돌마당
      const ahu = (p, n, gap, s, capIdx) => {
        gap *= MS; s *= MS;
        const ry = Math.atan2(-p.u[1], p.u[0]), len = (n * gap) / MS + 0.08, ux = p.u[0], uz = p.u[1], nx = -uz, nz = ux; // n: 석상 앞(섬 안쪽) 방향
        const A = new THREE.Group(); A.position.set(p.c[0], p.h, p.c[1]); A.rotation.y = ry; A.scale.setScalar(MS); g.add(A);
        P(A, box(len, 0.075, 0.17), '#8a8379', 0, 0.037, 0);
        for (let i = 0; i < Math.round(len / 0.07); i++) P(A, box(0.066, 0.034 + (i % 3) * 0.006, 0.005), i % 2 ? '#9a9389' : '#7c756c', -len / 2 + 0.035 + i * 0.07, 0.03, -0.087); // 바다 쪽 맞춘 돌벽
        P(A, box(len, 0.012, 0.15), '#a49b8c', 0, 0.04, 0.14, { r: [0.42, 0, 0] }); // 안쪽으로 비스듬히 내려가는 돌마당
        P(A, box(len + 0.2, 0.012, 0.32), '#b5ab98', 0, 0.006, 0.3); // 앞마당(파에파에)
        for (let i = 0; i < n; i++) {
          const lx = -((n - 1) * gap) / 2 + i * gap, ss = s * (0.92 + ((i * 7) % 5) * 0.035);
          const wx = p.c[0] + ux * lx, wz = p.c[1] + uz * lx;
          place(capIdx.includes(i) ? capped : plain, wx, p.h + 0.075 * MS, wz, ry, ss);
        }
        return { ry, nx, nz };
      };
      const tg = ahu(TONG, 15, 0.106, 0.86, [6]); // 통가리키: 15개(복원된 지금은 하나만 푸카오를 써요)
      // 앞마당에 굴러떨어진 푸카오들
      for (let [lx, d, a] of [[-0.45, 0.42, 0.4], [0.1, 0.5, -0.3], [0.55, 0.4, 1.1], [-0.05, 0.62, 0.8]]) {
        lx *= MS; d *= MS; const x = TONG.c[0] + TONG.u[0] * lx - TONG.u[1] * d, z = TONG.c[1] + TONG.u[1] * lx + TONG.u[0] * d;
        P(g, cyl(0.05 * MS, 0.054 * MS, 0.05 * MS, 9), RED, x, TONG.h + 0.048 * MS, z, { r: [Math.PI / 2, a, 0] });
      }
      ahu(NAU, 7, 0.1, 0.92, [0, 1, 3, 5]); // 아나케나 해변의 아후 나우나우: 7개 중 4개가 푸카오를 써요
      // 라노 라라쿠 채석장: 비탈에 몸이 묻힌 채 머리만 내민 석상들(제각각 기울어 있어요)
      for (let [ang, r, s, tilt] of [[0.2, 0.3, 1.35, 0.12], [0.75, 0.34, 1.5, -0.08], [1.25, 0.31, 1.3, 0.18], [1.8, 0.33, 1.45, 0.05], [2.35, 0.3, 1.25, -0.15], [-0.35, 0.33, 1.4, 0.1], [2.85, 0.36, 1.3, 0.2], [-0.9, 0.36, 1.2, -0.12]]) {
        r *= 1.2; const x = RARAKU[0] + Math.sin(ang) * r, z = RARAKU[1] + Math.cos(ang) * r;
        s *= 1.35; place(plain, x, hAt(x, z, tOf(x, z)) - 0.25 * s, z, ang, s, tilt, tilt * 0.5);
      }
      VC(merge(allMoai));
      // 아나케나의 야자나무
      for (const [x, z, lean] of [[0.3, -1.66, 0.25], [0.5, -1.5, -0.2], [-0.4, -1.76, 0.18], [0.6, -1.3, 0.1], [-0.7, -1.6, -0.15], [0.12, -1.8, 0.12]]) {
        const hh = 0.3 + ((x * 10) % 1) * 0.06, P0 = new THREE.Group(); P0.position.set(x, hAt(x, z, tOf(x, z)) - 0.01, z); P0.rotation.set(lean, x * 3, 0); g.add(P0);
        P(P0, cyl(0.014, 0.022, hh, 5), '#a9865a', 0, hh / 2, 0);
        for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; P(P0, box(0.17, 0.007, 0.045), k % 2 ? '#5cae54' : '#4c9a48', Math.cos(a) * 0.07, hh - 0.025, Math.sin(a) * 0.07, { r: [0, -a, -0.45] }); }
      }
      // 풀밭의 현무암 돌덩이와 돌담
      for (const [x, z, r] of [[-0.3, 0.9, 0.05], [0.4, -0.2, 0.04], [-1.1, 0.2, 0.06], [0.2, 1.0, 0.035], [-0.5, -0.1, 0.045], [2.0, -0.6, 0.04], [-0.9, 1.0, 0.04]]) P(g, new THREE.DodecahedronGeometry(r, 0), '#6a5d55', x, hAt(x, z, tOf(x, z)) + r * 0.4, z);
    },
    opera(g) {
      // 항구로 튀어나온 베넷롱 곶의 넓은 기단 위, 콘서트홀과 오페라 극장 두 줄의 하얀 조개 지붕이 앞(+x, 항구)으로 기울며 점점 높아지고
      // 맨 뒤 하나는 반대로 기울어요. 지붕 입구는 호박색 유리벽, 끝에 작은 식당 지붕 한 쌍
      const TILE = '#f4f1e8', RIB = '#dcd6c8', GLASS = '#9a5a2a', POD = '#c99878', PODL = '#d9ad8e';
      P(g, box(3.6, 0.22, 2.2), '#bfa087', 0, 0.11, 0); P(g, box(3.4, 0.2, 1.95), POD, 0, 0.32, 0);
      for (let y = 0.2; y < 0.42; y += 0.07) P(g, box(3.42, 0.012, 1.97), '#b48466', 0, y, 0);
      P(g, box(2.6, 0.16, 1.7), PODL, -0.15, 0.5, 0);
      for (let i = 0; i < 5; i++) P(g, box(0.12, 0.05 + i * 0.07, 1.4), PODL, -1.78 + i * 0.08, 0.05 + i * 0.035 + 0.22, 0);
      const mkShell = (Wd, Hh, Lx, dir) => {
        const n = 14, pos = [], idx = [], gl = [];
        for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
          const s2 = i / n * 2 - 1, t = j / n, b = 1 - s2 * s2;
          const bx = -0.35 * Wd * b, bz = s2 * Wd;
          const x = (1 - t) * bx + t * Lx, z = bz * Math.pow(1 - t, 0.55), y = t * Hh + 0.35 * Hh * b * Math.sin(Math.PI * t) * 0.8;
          pos.push(dir * (x - 0.6 * Wd * b * Math.sin(Math.PI * t) * 0.35), y, z);
        }
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a2 = j * (n + 1) + i, b2 = a2 + n + 1; idx.push(a2, b2, a2 + 1, b2, b2 + 1, a2 + 1); }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
        return geo;
      };
      const shellMat = new THREE.MeshStandardMaterial({ color: TILE, roughness: 0.45, side: THREE.DoubleSide, emissive: '#ffffff', emissiveIntensity: 0.22 });
      const glassMat = new THREE.MeshStandardMaterial({ color: GLASS, roughness: 0.25, metalness: 0.4, side: THREE.DoubleSide, emissive: '#5a2a10', emissiveIntensity: 0.25 });
      const shell = (x, z, Wd, Hh, Lx, dir, y0) => {
        const m = new THREE.Mesh(mkShell(Wd, Hh, Lx, dir), shellMat); m.position.set(x, y0, z); m.castShadow = true; g.add(m);
        const rib = []; for (let i = 0; i <= 10; i++) { const t = i / 10; rib.push(new THREE.Vector3(x + dir * (t * Lx - 0.6 * Wd * Math.sin(Math.PI * t) * 0.35 - 0.35 * Wd * (1 - t)), y0 + t * Hh + 0.28 * Hh * Math.sin(Math.PI * t) + 0.01, z)); }
        P(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rib), 12, 0.018, 4), RIB);
        const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute([x + dir * 0.02, y0, z - Wd * 0.85, x + dir * 0.02, y0, z + Wd * 0.85, x + dir * Lx * 0.62, y0 + Hh * 0.72, z], 3)); gg.computeVertexNormals();
        const gm = new THREE.Mesh(gg, glassMat); g.add(gm);
      };
      const y0 = 0.58;
      // 콘서트홀(바깥쪽 줄): 앞쪽 작은 지붕부터 뒤로 갈수록 높아지고, 맨 뒤는 반대로
      [[1.0, 0.36, 0.45, 0.5], [0.55, 0.42, 0.68, 0.58], [0.05, 0.46, 0.9, 0.66], [-0.45, 0.48, 1.1, 0.72]].forEach(([x, w, h, l]) => shell(x, -0.45, w, h, l, 1, y0));
      shell(-0.8, -0.45, 0.44, 0.72, 0.42, -1, y0);
      // 오페라 극장(안쪽 줄): 조금 작게
      [[0.92, 0.3, 0.38, 0.42], [0.5, 0.35, 0.56, 0.5], [0.05, 0.38, 0.74, 0.56], [-0.38, 0.4, 0.9, 0.6]].forEach(([x, w, h, l]) => shell(x, 0.45, w, h, l, 1, y0));
      shell(-0.68, 0.45, 0.36, 0.6, 0.36, -1, y0);
      // 식당(베넷롱) 작은 지붕 한 쌍
      shell(-1.38, 0.0, 0.24, 0.32, 0.3, 1, 0.42); shell(-1.52, 0.0, 0.22, 0.27, 0.25, -1, 0.42);
      // 앞 계단 쪽 기둥과 산책로 가로등
      for (let i = 0; i < 8; i++) P(g, cyl(0.012, 0.012, 0.18, 4), '#555555', 1.65, 0.5, -0.8 + i * 0.23);
    },
    uluru(g) {
      // 울루루: 평평한 붉은 사막 한가운데 홀로 솟은 거대한 사암 바위(길쭉한 둥근 덩어리). 옆면은 가파르고,
      // 빗물이 깎아 만든 세로 골짜기(주름)가 위에서 아래로 줄지어 있으며, 윗면은 완만하게 물결쳐요. 둘레를 도는 길과 사막 덤불
      const NA = 96, NR = 18, A = 2.1, B = 1.05, H = 0.95;
      const rr = (th) => { const c = Math.abs(Math.cos(th)), s2 = Math.abs(Math.sin(th)); return 1 / Math.pow(Math.pow(c, 2.6) + Math.pow(s2, 2.6), 1 / 2.6); };
      const groove = (th) => { const v = 0.5 + 0.5 * Math.sin(th * 21 + 2.2 * Math.sin(th * 3.3) + 0.8 * Math.sin(th * 7.1)); return Math.pow(v, 1.6) * (0.6 + 0.4 * Math.sin(th * 4.7 + 1)); };
      const pos = [], col = [], idx = [], cA = new THREE.Color('#c8653a'), cB = new THREE.Color('#7f3a20'), cT = new THREE.Color('#cf7448');
      for (let i = 0; i <= NR; i++) { const t = i / NR; for (let j = 0; j < NA; j++) { const th = j / NA * Math.PI * 2, gv = groove(th);
        const edge = Math.max(0, (t - 0.5) / 0.5), rad = t * rr(th) * (1 - 0.09 * gv * edge) * (1 + 0.05 * Math.sin(th * 3 + 1) + 0.03 * Math.sin(th * 7));
        const x = Math.cos(th) * rad * A, z = Math.sin(th) * rad * B * (1 + 0.15 * Math.cos(th));
        let h = H * Math.pow(Math.max(0, 1 - Math.pow(t, 5)), 0.55);
        h *= 1 + 0.12 * (x / A) + 0.06 * Math.sin(x * 2.2 + 0.5);
        h += (0.05 * Math.sin(x * 3.1 + z * 1.7) + 0.035 * Math.sin(x * 5.3 - z * 4.1) + 0.025 * Math.sin(z * 13 + x * 2.5)) * (1 - edge * 0.7);
        h -= 0.16 * gv * Math.sin(Math.min(1, edge) * Math.PI * 0.95);
        if (i === NR) h = 0; pos.push(x, Math.max(0, h), z);
        const c = cT.clone().lerp(cA, Math.min(1, t * 1.3)).lerp(cB, gv * edge * 0.85); col.push(c.r, c.g, c.b); } }
      for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * NA + j, b = i * NA + (j + 1) % NA, c = a + NA, d = b + NA; idx.push(a, b, c, b, d, c); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 })); m.castShadow = m.receiveShadow = true; m.position.y = 0.02; g.add(m);
      // 붉은 모래 바닥, 둘레 길, 사막 덤불
      P(g, cyl(1, 1, 0.03, 40), '#c26a3e', 0, 0.015, 0, { s: [3.0, 1, 1.9] });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 3, 64), toon('#d9c3a0')); ring.rotation.x = Math.PI / 2; ring.scale.set(2.65, 1.6, 1); ring.position.y = 0.035; g.add(ring);
      for (let k = 0; k < 40; k++) { const a = k * 2.399, r = 0.85 + (k % 7) * 0.05; const x = Math.cos(a) * r * 2.9, z = Math.sin(a) * r * 1.8; P(g, G.ball(0.05 + (k % 3) * 0.02, 0), k % 4 ? '#7d8a4a' : '#5f7a52', x, 0.04, z, { s: [1, 0.6, 1] }); }
    },
    marae(g) {
      // 마오리 집회장(와레누이): 붉은 단 위의 흰 집, 정면이 넓은 삼각 박공 지붕,
      // 박공 테두리(마이히)와 양 끝 날개판(라파)의 붉은 조각, 꼭대기 조각상(테코테코),
      // 가운데 붉은 기둥과 그 아래 작은 조각상, 양옆 붉은 조각 기둥(아모), 붉은 문틀·창틀
      const RED = '#c8341f', REDD = '#8f2216', WALL = '#eeebe3', ROOF = '#55504b', LACE = '#e4ddd0', SH = '#f2efe6';
      const A = Math.atan2(0.75, 0.85), ca = Math.cos(A), sa = Math.sin(A);
      // 흰 벽과 박공 벽(앞·뒤가 삼각형인 지붕 밑 부분)
      P(g, box(1.7, 0.7, 2.0), WALL, 0, 0.45, -0.2);
      const tri = new THREE.Shape(); tri.moveTo(-0.85, 0); tri.lineTo(0.85, 0); tri.lineTo(0, 0.75); tri.closePath();
      P(g, new THREE.ExtrudeGeometry(tri, { depth: 2.0, bevelEnabled: false }), WALL, 0, 0.8, -1.2);
      // 지붕: 가운데가 높고 양쪽으로 내려가는 맞배지붕, 앞으로 조금 나와 현관을 덮어요
      for (const s of [-1, 1]) P(g, box(1.33, 0.06, 2.5), ROOF, s * 0.665 * ca, 1.58 - 0.665 * sa, -0.08, { r: [0, 0, -s * A] });
      // 박공 테두리(마이히): 꼭대기에서 처마 너머까지 붉은 판, 안쪽엔 흰 레이스 무늬 띠
      for (const s of [-1, 1]) {
        const at = (d, up = 0) => [s * (d * ca + up * sa * 1), 1.64 - d * sa + up * ca];
        let [x, y] = at(0.72); P(g, box(1.44, 0.17, 0.08), RED, x, y, 1.18, { r: [0, 0, -s * A] });
        [x, y] = at(0.7, -0.15); P(g, box(1.3, 0.09, 0.03), LACE, x, y, 1.15, { r: [0, 0, -s * A] });
        for (let k = 0; k < 7; k++) { [x, y] = at(0.18 + k * 0.18, -0.15); P(g, box(0.05, 0.05, 0.035), '#b9ad98', x, y, 1.155, { r: [0, 0, Math.PI / 4] }); }
        for (let k = 0; k < 6; k++) { [x, y] = at(0.2 + k * 0.22); P(g, box(0.09, 0.03, 0.02), REDD, x, y, 1.225, { r: [0, 0, -s * A + 0.5 * s] }); }
        // 날개판(라파): 테두리 끝에서 바깥으로 펼쳐지고 손가락처럼 갈라져요
        [x, y] = at(1.44); const B = 0.35; const ex = x + s * 0.22 * Math.cos(B), ey = y - 0.22 * Math.sin(B) + 0.02;
        P(g, box(0.48, 0.15, 0.08), RED, ex, ey, 1.18, { r: [0, 0, -s * B] });
        for (let k = 0; k < 3; k++) P(g, box(0.045, 0.1, 0.07), RED, ex + s * (0.06 + k * 0.08), ey - 0.12 - k * 0.025, 1.18, { r: [0, 0, s * 0.25] });
        P(g, box(0.3, 0.025, 0.02), REDD, ex, ey, 1.225, { r: [0, 0, -s * B] });
        // 양옆 조각 기둥(아모): 맨 위에 조각 얼굴
        const ax = s * 0.95; P(g, box(0.15, 0.86, 0.1), RED, ax, 0.53, 1.12);
        for (let k = 0; k < 4; k++) P(g, box(0.11, 0.025, 0.02), REDD, ax, 0.25 + k * 0.15, 1.175);
        P(g, box(0.17, 0.14, 0.11), RED, ax, 1.0, 1.12); for (const e of [-1, 1]) P(g, box(0.035, 0.035, 0.02), SH, ax + e * 0.04, 1.02, 1.18);
      }
      // 꼭대기: 조각 얼굴판(코루루)과 그 위에 선 조각상(테코테코)
      P(g, box(0.22, 0.22, 0.11), RED, 0, 1.6, 1.2); for (const e of [-1, 1]) P(g, box(0.04, 0.04, 0.02), SH, e * 0.05, 1.63, 1.26);
      P(g, box(0.13, 0.2, 0.09), RED, 0, 1.81, 1.2); P(g, box(0.15, 0.13, 0.1), RED, 0, 1.97, 1.2);
      for (const e of [-1, 1]) { P(g, box(0.035, 0.035, 0.02), SH, e * 0.035, 1.98, 1.26); P(g, box(0.04, 0.14, 0.05), RED, e * 0.09, 1.8, 1.2, { r: [0, 0, e * 0.4] }); }
      // 가운데 붉은 기둥과 발치의 작은 조각상
      P(g, box(0.08, 1.4, 0.07), RED, 0, 0.8, 1.13);
      P(g, box(0.1, 0.16, 0.08), RED, 0, 0.18, 1.2); P(g, box(0.11, 0.09, 0.09), RED, 0, 0.31, 1.2);
      // 정면 벽: 붉은 상인방(파레), 문틀과 문, 창틀과 커튼, 벽 아래 붉은 조각 띠
      P(g, box(0.98, 0.13, 0.04), RED, 0.04, 0.7, 0.82); for (let k = 0; k < 6; k++) P(g, box(0.1, 0.03, 0.02), REDD, -0.36 + k * 0.17, 0.7, 0.845);
      P(g, box(0.36, 0.5, 0.03), RED, -0.25, 0.37, 0.81); P(g, box(0.26, 0.44, 0.03), '#3c4148', -0.25, 0.36, 0.815);
      P(g, box(0.42, 0.28, 0.03), RED, 0.32, 0.46, 0.81); for (const e of [-1, 1]) P(g, box(0.16, 0.22, 0.03), '#6a3352', 0.32 + e * 0.095, 0.46, 0.815);
      P(g, box(1.66, 0.1, 0.04), RED, 0, 0.15, 0.82); for (let k = 0; k < 10; k++) P(g, box(0.07, 0.02, 0.02), REDD, -0.72 + k * 0.16, 0.15, 0.845);
      // 집 전체를 조금 올리고 그 밑에 붉은 단과 앞 계단, 돌길을 깔아요
      for (const c of g.children) c.position.y += 0.1;
      P(g, box(2.3, 0.3, 2.7), RED, 0, 0.05, -0.1); P(g, box(2.5, 0.12, 0.34), RED, 0, 0.06, 1.39);
      P(g, box(2.3, 0.015, 0.025), SH, 0, 0.2, 1.24); P(g, box(0.55, 0.03, 0.8), '#8d8a85', 0, 0.015, 1.95);
    },
    sejongstn(g) {
      [[-0.6, 0, 0.9, 0.35], [0.4, -0.3, 0.7, 0.3], [0.5, 0.45, 0.6, 0.3]].forEach(([x, z, w, h]) => { P(g, box(w, h, 0.45), '#f0882e', x, 0.2 + h / 2, z); P(g, box(w * 0.8, 0.08, 0.02), '#2f6fd0', x, 0.25 + h / 2, z + 0.23); });
      for (const [x, z] of [[-0.9, -0.15], [-0.3, -0.15], [-0.9, 0.15], [-0.3, 0.15]]) P(g, cyl(0.03, 0.03, 0.2, 6), '#7d7a78', x, 0.1, z);
      P(g, cyl(0.02, 0.02, 1.0, 4), '#7d7a78', 0.9, 0.5, -0.5); P(g, box(0.25, 0.16, 0.01), '#ffffff', 1.03, 0.92, -0.5);
      for (let i = 0; i < 3; i++) { P(g, sph(0.08, 8, 6), '#2b2b3a', -1.0 + i * 0.2, 0.1, 0.8, { s: [1, 1.5, 1] }); P(g, sph(0.05, 8, 6), '#ffffff', -1.0 + i * 0.2, 0.1, 0.86, { s: [1, 1.5, 1] }); }
    },
    jangbogostn(g) {
      P(g, cyl(0.35, 0.35, 0.4, 6), '#f4f4f0', 0, 0.55, 0);
      for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.3; P(g, box(1.1, 0.32, 0.38), k ? '#ffb347' : '#f4f4f0', Math.cos(a) * 0.65, 0.52, Math.sin(a) * 0.65, { r: [0, -a, 0] }); P(g, box(0.9, 0.06, 0.02), '#2f6fd0', Math.cos(a) * 0.65, 0.55, Math.sin(a) * 0.65, { r: [0, -a, 0] }); for (const d of [0.3, 0.9]) P(g, cyl(0.03, 0.03, 0.36, 6), '#7d7a78', Math.cos(a) * d, 0.18, Math.sin(a) * d); }
      P(g, cyl(0.02, 0.02, 0.8, 4), '#7d7a78', 0, 1.15, 0);
    }
  };
})();
const lmGroups = [];
for (const lm of HUMAN_LANDMARKS) {
  const g = new THREE.Group(); (LMB[lm.id] || (() => {}))(g);
  const bb = new THREE.Box3().setFromObject(g), size = bb.getSize(new THREE.Vector3());
  const r = Math.max(size.x, size.z) / 2 + 0.1;
  const d = llDir(lm.lat, lm.lon, new THREE.Vector3());
  const hc = meshH(lm.lat, lm.lon);
  const east = new THREE.Vector3(0, 1, 0).cross(d); if (east.lengthSq() < 1e-6) east.set(1, 0, 0); east.normalize();
  const north = new THREE.Vector3().crossVectors(d, east);
  let base;
  const ci0 = cell(lm.lat, lm.lon), isSea = !KC[ci0] && !lm.water;
  const lc = lcColor(ci0), groundCol = '#' + new THREE.Color(lc[0] / 255, lc[1] / 255, lc[2] / 255).getHexString();
  if (lm.isle) base = 0.02; // 모형이 섬 지형(해안 절벽까지)을 직접 그려요
  else if (lm.quay) base = 0.24; // 모형이 돌 둑으로 두른 매립지 바닥을 직접 갖고 있어요(작은 섬 지형이 바닥을 뚫고 나오지 않게 조금 높여요)
  else if (isSea) {
    // 물 위: 작은 섬을 받쳐 놓아요
    base = 0.08;
    part(g, new THREE.CylinderGeometry(r * 1.05, r * 1.25, 0.8, 18), '#d9c99a', 0, -0.32, 0);
    part(g, new THREE.CylinderGeometry(r * 0.95, r * 1.05, 0.06, 18), '#8fbf6a', 0, 0.06, 0);
  } else if (lm.water) base = Math.max(0, hc);
  else if (hc < 0.12) {
    // 해안 도시: 바닷가 땅이 낮게 그려져도 주변 땅 색 받침 위에 세워요
    base = 0.12;
    part(g, new THREE.CylinderGeometry(r * 0.95, r * 1.1, 0.9, 18), groundCol, 0, -0.43, 0);
  } else {
    // 비탈이면 받침(땅)으로 밑을 메워 떠 보이지 않게 해요
    let hmin = hc;
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, q = d.clone().addScaledVector(east, Math.cos(a) * r / R).addScaledVector(north, Math.sin(a) * r / R).normalize(); hmin = Math.min(hmin, meshH(dirLat(q), dirLon(q))); }
    base = hc;
    // lift: 마당 안쪽(반지름 0.55r)에서 가장 높은 땅까지 올려 비탈이 마당을 뚫고 나오지 않게 하고, 밑은 아래로 넓어지는 둔덕으로 받쳐요
    if (lm.lift) for (let k = 0; k < 16; k++) for (const f of [0.3, 0.55]) { const a = (k / 16) * Math.PI * 2, q = d.clone().addScaledVector(east, Math.cos(a) * r * f / R).addScaledVector(north, Math.sin(a) * r * f / R).normalize(); base = Math.max(base, meshH(dirLat(q), dirLon(q)) - 0.05); }
    const fh = base - hmin + 0.25;
    if (base - hmin > 0.08) part(g, new THREE.CylinderGeometry(r * (lm.lift ? 0.75 : 0.95), r * (lm.lift ? 0.75 : 1.05) + (lm.lift ? fh * 1.6 : 0), fh, 18), groundCol, 0, -fh / 2 + 0.02, 0);
  }
  // 땅 위 랜드마크: 모형 자리(반지름 r)보다 높은 땅을 마당 높이로 깎아 모형이 땅에 파묻히지 않게 해요
  if (!lm.isle && !lm.quay && !isSea && !lm.water && !lm.nocut) {
    const ud = 1 / (R * DEG); // 1단위 = 몇 도
    LM_PADS.push({ lat: lm.lat, lon: lm.lon, c: Math.cos(lm.lat * DEG), top: base - 0.03, ri: (r + 0.6) * ud, ro: (r * 1.5 + 1.8) * ud });
  }
  g.position.copy(d).multiplyScalar(R + base);
  const m = new THREE.Matrix4().makeBasis(east, d, new THREE.Vector3().crossVectors(east, d));
  g.quaternion.setFromRotationMatrix(m).multiply(new THREE.Quaternion().setFromAxisAngle(UP, (lm.yaw || 0) * DEG));
  scene.add(g);
  const tag = makeTag(lm.name, '#eef6ff', '#2f4f7a', lm.id); tag.position.y = size.y + 0.9; g.add(tag); geoTags.push(tag);
  g.userData.lm = lm; g.userData.r = r; g.userData.h = size.y;
  lmGroups.push(g);
}
// 마당을 깎은 자리의 지형 꼭짓점 높이를 다시 맞춰요
{
  const pa = terrainGeo.attributes.position;
  for (const p of LM_PADS) {
    const j0 = Math.max(1, Math.floor(((90 - p.lat - p.ro) / 180) * TER_NLAT)), j1 = Math.min(TER_NLAT - 1, Math.ceil(((90 - p.lat + p.ro) / 180) * TER_NLAT));
    const dl = p.ro / Math.max(0.05, p.c), i0 = Math.floor(((p.lon - dl + 180) / 360) * TER_NLON), i1 = Math.ceil(((p.lon + dl + 180) / 360) * TER_NLON);
    for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) {
      const i = ((ii % TER_NLON) + TER_NLON) % TER_NLON;
      const lat = 90 - (j / TER_NLAT) * 180, lon = -180 + (i / TER_NLON) * 360, rr = R + meshVertH(i, j), la = lat * DEG, lo = lon * DEG;
      for (const iv of i === 0 ? [0, TER_NLON] : [i]) pa.setXYZ(j * (TER_NLON + 1) + iv, rr * Math.cos(la) * Math.sin(lo), rr * Math.sin(la), rr * Math.cos(la) * Math.cos(lo));
    }
  }
  pa.needsUpdate = true; terrainGeo.computeVertexNormals();
}
// ---------------------------------------------------------------- 국제공항 모형
// 활주로(흰 중앙선·끝 줄무늬), 계류장에 선 작은 비행기, 유리벽에 물결 지붕을 얹은 터미널, 관제탑, 바람자루. 앞(+z, 남쪽)이 터미널 정문이에요
// 모서리가 둥근 네모 판(가운데 z = 0.1). top: 윗면 높이, h: 두께, flare: 아래로 내려갈수록 옆으로 넓어지는 정도(비탈진 둔덕)
function apSlab(g, w, d, rad, top, h, color, flare = 0) {
  const sh = new THREE.Shape(), x0 = -w / 2, y0 = -d / 2;
  sh.moveTo(x0 + rad, y0); sh.lineTo(-x0 - rad, y0); sh.quadraticCurveTo(-x0, y0, -x0, y0 + rad); sh.lineTo(-x0, -y0 - rad); sh.quadraticCurveTo(-x0, -y0, -x0 - rad, -y0);
  sh.lineTo(x0 + rad, -y0); sh.quadraticCurveTo(x0, -y0, x0, -y0 - rad); sh.lineTo(x0, y0 + rad); sh.quadraticCurveTo(x0, y0, x0 + rad, y0);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 5 }); geo.rotateX(-Math.PI / 2); // 두께는 위(+y)로
  if (flare) { const ps = geo.attributes.position; for (let i = 0; i < ps.count; i++) { const k = (h - ps.getY(i)) * flare; ps.setX(i, ps.getX(i) * (1 + k / (w / 2))); ps.setZ(i, ps.getZ(i) * (1 + k / (d / 2))); } geo.computeVertexNormals(); }
  return part(g, geo, color, 0, top - h, 0.1);
}
function buildAirport(g) {
  const P = (geo, c, x, y, z, o) => part(g, geo, c, x, y, z, o);
  const GRASS = '#9fc77f', ASPH = '#5d6168', APRON = '#b4b8bd', LINE = '#fbf7ee', GLASS = '#8cc4e0', ROOF = '#f4f1ea', FRAME = '#e8e3d8';
  apSlab(g, 3.9, 3.1, 0.45, 0.07, 0.14, GRASS); // 잔디 바닥(모서리를 둥글게 해서 받침 밖으로 삐져나오지 않게)
  // 활주로와 표시
  P(G.box(3.5, 0.03, 0.52), ASPH, 0, 0.085, -0.8);
  for (let k = 0; k < 9; k++) P(G.box(0.18, 0.01, 0.035), LINE, -1.25 + k * 0.31, 0.105, -0.8);
  for (const sx of [-1, 1]) { for (let k = 0; k < 5; k++) P(G.box(0.16, 0.01, 0.035), LINE, sx * 1.6, 0.105, -0.98 + k * 0.09); P(G.box(0.02, 0.01, 0.46), LINE, sx * 1.42, 0.105, -0.8); }
  for (let k = 0; k < 12; k++) for (const z of [-1.07, -0.53]) P(G.box(0.03, 0.03, 0.03), '#ffd257', -1.65 + k * 0.3, 0.11, z); // 활주로 가 등
  // 유도로와 계류장
  for (const x of [-1.2, 1.0]) P(G.box(0.22, 0.025, 0.55), ASPH, x, 0.083, -0.3);
  P(G.box(3.0, 0.025, 0.9), APRON, 0, 0.083, 0.15);
  for (const x of [-0.7, 0.35]) P(G.box(0.02, 0.01, 0.6), '#f2c94c', x, 0.1, 0.18);
  // 터미널: 유리벽·흰 기둥·물결 지붕·탑승교
  P(G.box(2.1, 0.34, 0.5), GLASS, 0, 0.24, 0.85);
  for (let k = 0; k <= 10; k++) for (const z of [0.6, 1.1]) P(G.box(0.03, 0.34, 0.02), FRAME, -1.05 + k * 0.21, 0.24, z);
  P(G.box(2.14, 0.03, 0.54), FRAME, 0, 0.12, 0.85);
  { const roof = new THREE.CylinderGeometry(0.42, 0.42, 2.3, 18, 1, false, -Math.PI / 2, Math.PI); roof.rotateZ(Math.PI / 2); P(roof, ROOF, 0, 0.41, 0.85, { s: [1, 0.32, 0.85] }); }
  for (let k = 0; k < 3; k++) P(G.box(0.05, 0.02, 0.6), '#dcd6c9', -0.75 + k * 0.75, 0.53, 0.85);
  for (const x of [-0.7, 0.35]) { P(G.box(0.12, 0.12, 0.34), FRAME, x, 0.28, 0.45); P(G.box(0.03, 0.18, 0.03), '#8a8f96', x, 0.17, 0.32); }
  // 정문 앞 도로와 작은 표지
  P(G.box(2.6, 0.02, 0.22), '#7b7f86', 0, 0.08, 1.3);
  for (let k = 0; k < 6; k++) P(G.box(0.12, 0.005, 0.02), LINE, -1.0 + k * 0.4, 0.093, 1.3);
  // 계류장의 작은 비행기(기수가 터미널 쪽)
  for (const [x, sc] of [[-0.7, 0.24], [0.35, 0.24]]) { const j = makeJet(); j.scale.setScalar(sc); j.position.set(x, 0.095, -0.12); g.add(j); }
  // 관제탑
  P(G.cyl(0.07, 0.1, 1.0, 8), '#efeae0', 1.5, 0.55, 0.75);
  P(G.cyl(0.21, 0.15, 0.18, 8), '#3e6f94', 1.5, 1.12, 0.75);
  P(G.cyl(0.24, 0.24, 0.04, 8), ROOF, 1.5, 1.23, 0.75); P(G.cyl(0.015, 0.015, 0.2, 4), '#8a8f96', 1.5, 1.35, 0.75); P(G.ball(0.035, 0), '#e04848', 1.5, 1.46, 0.75);
  // 바람자루
  P(G.cyl(0.012, 0.012, 0.5, 4), '#8a8f96', -1.65, 0.32, 0.55);
  for (let k = 0; k < 3; k++) P(G.cyl(0.05 - k * 0.012, 0.062 - k * 0.012, 0.09, 8), k % 2 ? '#fbf7ee' : '#f08a3a', -1.6 + k * 0.085, 0.53, 0.55, { r: [0, 0, Math.PI / 2] });
}
const apGroups = [];
for (const ap of AIRPORTS) {
  const g = new THREE.Group(); buildAirport(g);
  const r = 2.5, d = llDir(ap.lat, ap.lon, new THREE.Vector3()), hc = meshH(ap.lat, ap.lon);
  const east = new THREE.Vector3(0, 1, 0).cross(d); if (east.lengthSq() < 1e-6) east.set(1, 0, 0); east.normalize();
  const north = new THREE.Vector3().crossVectors(d, east);
  const ci0 = cell(ap.lat, ap.lon), lc = lcColor(ci0), groundCol = '#' + new THREE.Color(lc[0] / 255, lc[1] / 255, lc[2] / 255).getHexString();
  let base;
  if (!KC[ci0] || hc < 0.05) {
    // 바다 위(인천 영종도처럼): 모래 둑을 두른 섬 위에 공항을 놓아요
    base = 0.1;
    // 잔디 바닥과 같은 둥근 네모 모양으로, 아래로 갈수록 넓어지는 모래 둑을 받쳐요
    apSlab(g, 4.3, 3.5, 0.65, 0.02, 0.35, '#e3d3a4');
    apSlab(g, 4.8, 4.0, 0.9, -0.3, 0.7, '#d4c08e');
  } else {
    // 비탈이면 받침(땅)으로 밑을 메워 떠 보이지 않게 해요
    let hmin = hc, hmax = hc;
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, q = d.clone().addScaledVector(east, Math.cos(a) * 2.1 / R).addScaledVector(north, Math.sin(a) * 2.1 / R).normalize(), h = meshH(dirLat(q), dirLon(q)); hmin = Math.min(hmin, h); hmax = Math.max(hmax, h); }
    base = Math.max(hc, hmax - 0.05);
    // 둘레 땅보다 높으면 벽처럼 서지 않게, 아래로 넓어지는 둔덕(비탈)으로 받쳐요
    apSlab(g, 4.2, 3.4, 0.6, 0.0, base - hmin + 0.3, groundCol, 1.1);
  }
  g.position.copy(d).multiplyScalar(R + base);
  const m = new THREE.Matrix4().makeBasis(east, d, new THREE.Vector3().crossVectors(east, d));
  g.quaternion.setFromRotationMatrix(m);
  scene.add(g);
  const tag = makeTag(ap.name, '#fff1e2', '#b5502a', 'airport'); tag.position.y = 2.1; g.add(tag); geoTags.push(tag);
  // 비행기를 타고 내리는 자리: 터미널 정문 앞(모형의 +z 쪽)
  g.updateMatrixWorld(true);
  const stand = g.localToWorld(new THREE.Vector3(0, 0, 1.6)).normalize();
  g.userData = { ap, r, stand, north: north.clone(), dir: d.clone(), base };
  apGroups.push(g);
}
// 아직 못 찾은 랜드마크 자리에는 물음표만 떠 있어요(모양과 이름은 도착해야 보여요)
function qMarkTex() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
  g.fillStyle = 'rgba(91,70,54,.25)'; g.beginPath(); g.arc(64, 68, 54, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff8e7'; g.strokeStyle = '#5b4636'; g.lineWidth = 7; g.beginPath(); g.arc(64, 62, 52, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#e8a33d'; g.font = '84px Jua, "Gowun Dodum", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 64, 68);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const qMarkMat = new THREE.SpriteMaterial({ depthWrite: false, fog: false, transparent: true });
for (const g of lmGroups) {
  const sp = new THREE.Sprite(qMarkMat); sp.renderOrder = 5; sp.layers.set(1); sp.visible = false;
  const up = g.position.clone().normalize();
  sp.userData = { base: g.position.clone().addScaledVector(up, Math.min(g.userData.h, 3) + 1.6), up, ph: Math.random() * 6 };
  sp.position.copy(sp.userData.base); scene.add(sp); g.userData.q = sp;
}
function updateQMarks(t) {
  if (!qMarkMat.map) { qMarkMat.map = qMarkTex(); qMarkMat.needsUpdate = true; } // 글꼴을 불러온 뒤 처음 쓸 때 그려요
  for (const g of lmGroups) {
    const q = g.userData.q, d = g.position.distanceTo(player.position);
    q.visible = !globeView && !save.lms[g.userData.lm.id] && d < 90; // 약 25° 안쪽
    if (!q.visible) continue;
    q.position.copy(q.userData.base).addScaledVector(q.userData.up, Math.sin(t * 2 + q.userData.ph) * 0.25); // 둥실둥실
    q.scale.setScalar(1.4 + Math.min(1, d / 60) * 2.2); // 멀리서도 눈에 띄게 조금 커져요
  }
}

// ---------------------------------------------------------------- 기후 카드와 발견
// 기후마다 대표 도시 한 곳에 카드가 떠 있어요. 가까이 가면 카드를 얻고 도감에 기록돼요.
function cardFace(c) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 360; const g = cv.getContext('2d');
  const col = CLIMATE[c.id].color;
  g.fillStyle = '#fff8e7'; g.beginPath(); g.roundRect(4, 4, 248, 352, 26); g.fill();
  g.lineWidth = 8; g.strokeStyle = '#5b4636'; g.stroke();
  g.fillStyle = col; g.beginPath(); g.roundRect(22, 22, 212, 230, 16); g.fill();
  g.font = '110px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(GROUP_INFO[climateGroup(c.id)].emoji, 128, 140);
  g.fillStyle = '#5b4636'; g.font = '64px Jua, "Gowun Dodum", sans-serif'; g.fillText(c.id, 128, 300);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const cardObjs = [];
for (const c of CLIMATE_CARDS) {
  const g = new THREE.Group(); placeOnGlobe(g, c.lat, c.lon, 0.05);
  const col = new THREE.Color(CLIMATE[c.id].color);
  const spin = new THREE.Group(); spin.position.y = 1.9; g.add(spin);
  const face = new THREE.MeshBasicMaterial({ map: cardFace(c), transparent: true, side: THREE.DoubleSide });
  const card = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.55), face); spin.add(card);
  // 멀리서도 보이는 빛기둥과 바닥의 빛 고리
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 14, 12, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 7; g.add(beam);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.95, 32), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; g.add(ring);
  g.userData = { c, dir: llDir(c.lat, c.lon, new THREE.Vector3()), spin };
  g.visible = !save.cards[c.id];
  scene.add(g); cardObjs.push(g);
}
// 반짝이 터짐 효과
const bursts = [];
function burst(pos, up, color) {
  const N = 70, geo = new THREE.BufferGeometry(), p = new Float32Array(N * 3), v = [];
  const side = new THREE.Vector3(1, 0, 0).cross(up); if (side.lengthSq() < 1e-4) side.set(0, 0, 1); side.normalize();
  const side2 = new THREE.Vector3().crossVectors(up, side);
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 3.5;
    v.push(side.clone().multiplyScalar(Math.cos(a) * s).addScaledVector(side2, Math.sin(a) * s).addScaledVector(up, 3 + Math.random() * 5));
    p[i * 3] = pos.x; p[i * 3 + 1] = pos.y; p[i * 3 + 2] = pos.z;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const mat = new THREE.PointsMaterial({ size: 0.55, map: wTex.dot, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.1, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
  ring.position.copy(pos); ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), up); scene.add(ring);
  bursts.push({ pts, ring, v, up: up.clone(), t: 0 });
}
function updateBursts(dt) {
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i]; b.t += dt; const k = b.t / 1.6, p = b.pts.geometry.attributes.position.array;
    for (let j = 0; j < b.v.length; j++) { b.v[j].addScaledVector(b.up, -7 * dt); p[j * 3] += b.v[j].x * dt; p[j * 3 + 1] += b.v[j].y * dt; p[j * 3 + 2] += b.v[j].z * dt; }
    b.pts.geometry.attributes.position.needsUpdate = true;
    b.pts.material.opacity = 1 - k; b.ring.scale.setScalar(1 + k * 5); b.ring.material.opacity = 0.9 * (1 - k);
    if (k >= 1) { scene.remove(b.pts, b.ring); b.pts.geometry.dispose(); b.pts.material.dispose(); b.ring.geometry.dispose(); b.ring.material.dispose(); bursts.splice(i, 1); }
  }
}
function updateCards(t) {
  for (const g of cardObjs) if (g.visible) { const d = g.position.distanceTo(player.position); g.userData.spin.visible = d < 120; g.userData.spin.rotation.y = t * 1.6; g.userData.spin.position.y = 1.9 + Math.sin(t * 2) * 0.18; }
}
const today = () => { const d = new Date(); return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`; };
// 처음 도착했을 때만 카드를 얻거나 랜드마크를 발견해요
function checkDiscover() {
  if (globeView) return;
  for (const g of cardObjs) {
    const c = g.userData.c;
    if (save.cards[c.id] || g.userData.dir.dot(P) < Math.cos(1.8 / R)) continue;
    save.cards[c.id] = today(); persist(); g.visible = false;
    burst(g.userData.spin.getWorldPosition(new THREE.Vector3()), g.userData.dir, new THREE.Color(CLIMATE[c.id].color));
    sfx.mission();
    toast(`🃏 기후 카드 발견! <b>${esc(c.id)} ${esc(kname(c.id))}</b>`, `${esc(c.city)}(${esc(c.country)}) · 도감에 기록했어요 (${Object.keys(save.cards).length}/${CLIMATE_CARDS.length})`, 'disc');
  }
  for (const g of lmGroups) {
    const lm = g.userData.lm;
    if (save.lms[lm.id] || g.position.distanceTo(player.position) > g.userData.r + 1.5) continue;
    save.lms[lm.id] = today(); persist(); g.userData.pop = 0; g.scale.setScalar(0.001);
    const up = g.position.clone().normalize();
    burst(g.position.clone().addScaledVector(up, g.userData.h * 0.6), up, new THREE.Color('#ffd257'));
    sfx.right();
    const sets = LM_SETS.filter((st) => st.lms.includes(lm.id)), setLine = sets.map((st) => `${st.emoji} ${esc(st.name)} ${setCount(st)}/${st.lms.length}`).join(' · ');
    toast(`✨ 새 랜드마크 발견! <b>${lmIconHTML(lm.id)} ${esc(lm.name)}</b>`, `${esc(lm.country)} · 도감에 기록했어요 (${Object.keys(save.lms).length}/${HUMAN_LANDMARKS.length})${setLine ? '<br>' + setLine : ''}`, 'disc');
    // 세트를 다 모으면 그 주제의 옷을 얻고 바로 갈아입어요
    for (const st of sets) if (setCount(st) === st.lms.length) setTimeout(() => {
      wearOutfit(st.outfit); confetti(); sfx.mission();
      toast(`🎉 세트 완성! ${st.emoji} <b>${esc(st.name)}</b>`, `보상으로 <b>${esc(st.oname)}</b>${josa(st.oname, '을', '를')} 얻어 바로 갈아입었어요 · 📖 도감 ‘세트·옷장’에서 다른 옷으로 바꿀 수 있어요`, 'disc');
    }, 1800);
  }
}

// 목적지 핀, 지구본 보기용 플레이어 표시
const pin = new THREE.Group(); pin.visible = false; scene.add(pin);
part(pin, G.cone(0.35, 1.0, 10), '#e63946', 0, 0.5, 0, { r: [Math.PI, 0, 0] }); part(pin, G.ball(0.42, 1), '#e63946', 0, 1.25, 0); part(pin, G.ball(0.16, 1), '#ffffff', 0, 1.25, 0.32, { outline: false });
const marker = new THREE.Group(); marker.visible = false; scene.add(marker);
{ const m = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.35, 8, 32), new THREE.MeshBasicMaterial({ color: '#ffcf5a' })); m.rotation.x = Math.PI / 2; marker.add(m);
  const c = new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.4, 12), new THREE.MeshBasicMaterial({ color: '#ff6b6b' })); c.rotation.x = Math.PI; c.position.y = 3.2; marker.add(c); }

// 지구본 보기에서 발견한 랜드마크(실루엣 핀)와 모은 기후 카드(작은 카드)를 지구 위에 보여 줘요. 못 찾은 곳은 보이지 않아요
function lmPinCanvas(id, bg = '#eef6ff', ink = '#2f4f7a') {
  const cv = document.createElement('canvas'); cv.width = 112; cv.height = 136; const g = cv.getContext('2d');
  g.fillStyle = bg; g.strokeStyle = ink; g.lineWidth = 7;
  g.beginPath(); g.arc(56, 54, 48, Math.PI * 0.68, Math.PI * 2.32); g.lineTo(56, 132); g.closePath(); g.fill(); g.stroke();
  g.drawImage(lmIconCanvas(id, 64, ink), 24, 22);
  return cv;
}
function cardPinCanvas(c) {
  const cv = document.createElement('canvas'); cv.width = 96; cv.height = 136; const g = cv.getContext('2d');
  g.fillStyle = '#5b4636'; g.beginPath(); g.moveTo(36, 110); g.lineTo(60, 110); g.lineTo(48, 134); g.closePath(); g.fill();
  g.fillStyle = '#fff8e7'; g.strokeStyle = '#5b4636'; g.lineWidth = 6; g.beginPath(); g.roundRect(5, 5, 86, 110, 14); g.fill(); g.stroke();
  g.fillStyle = CLIMATE[c.id].color; g.beginPath(); g.roundRect(14, 14, 68, 56, 8); g.fill();
  g.font = '34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(GROUP_INFO[climateGroup(c.id)].emoji, 48, 44);
  g.fillStyle = '#5b4636'; g.font = `${c.id.length > 2 ? 26 : 30}px Jua, "Gowun Dodum", sans-serif`; g.fillText(c.id, 48, 92);
  return cv;
}
const globePins = [];
function addGlobePin(kind, item, makeCanvas, h) {
  const mat = new THREE.SpriteMaterial({ depthWrite: false, depthTest: false, sizeAttenuation: false }) // 산·구름에 가리지 않게 늘 위에 그리고, 지구 뒤쪽은 아래에서 숨겨요;
  const sp = new THREE.Sprite(mat); sp.center.set(0.5, 0); sp.visible = false; sp.renderOrder = 6; sp.layers.set(1);
  const dir = llDir(item.lat, item.lon, new THREE.Vector3());
  sp.position.copy(dir).multiplyScalar(R + Math.max(0, hDir(dir)) + 0.6);
  sp.userData = { kind, item, dir, h, makeCanvas };
  scene.add(sp); globePins.push(sp);
}
for (const lm of HUMAN_LANDMARKS) addGlobePin('lm', lm, () => lmPinCanvas(lm.id), 0.064);
for (const c of CLIMATE_CARDS) addGlobePin('card', c, () => cardPinCanvas(c), 0.07);
for (const ap of AIRPORTS) addGlobePin('ap', ap, () => lmPinCanvas('airport', '#fff1e2', '#b5502a'), 0.064); // 공항은 처음부터 늘 보여요
function updateGlobePins() {
  for (const sp of globePins) {
    const u = sp.userData, got = u.kind === 'ap' ? true : u.kind === 'lm' ? save.lms[u.item.id] : save.cards[u.item.id];
    sp.visible = globeView && !!got && sp.position.dot(camera.position) > R * R * 1.02;
    if (!sp.visible) continue;
    if (!sp.material.map) { const cv = u.makeCanvas(), t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; sp.material.map = t; sp.material.needsUpdate = true; u.aspect = cv.width / cv.height; }
    sp.scale.set(u.h * u.aspect, u.h, 1);
  }
}
// 지구본 보기에서 누른 곳에 핀이 있으면 그 핀을 골라요(지구 뒤쪽 핀은 빼요)
function globePinAt(x, y) {
  const r = new THREE.Raycaster(); r.layers.enableAll();
  r.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
  const hits = r.intersectObjects(globePins.filter((s) => s.visible));
  return hits.length ? hits[0].object : null;
}

// ---------------------------------------------------------------- 날씨 입자
const WEATHER_N = LOW ? 900 : 1600;
const weather = new THREE.Group(); scene.add(weather);
const wPos = new Float32Array(WEATHER_N * 3);
for (let i = 0; i < WEATHER_N; i++) { wPos[i * 3] = (Math.random() - 0.5) * 26; wPos[i * 3 + 1] = Math.random() * 12; wPos[i * 3 + 2] = (Math.random() - 0.5) * 26; }
const wGeo = new THREE.BufferGeometry(); wGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3));
function dotTex(kind) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 32; const g = cv.getContext('2d');
  if (kind === 'rain') { g.strokeStyle = 'rgba(200,230,255,1)'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(16, 3); g.lineTo(16, 29); g.stroke(); }
  else { const gr = g.createRadialGradient(16, 16, 0, 16, 16, 15); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.6, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); }
  const t = new THREE.CanvasTexture(cv); return t;
}
const wTex = { rain: dotTex('rain'), dot: dotTex('dot') };
const wMat = new THREE.PointsMaterial({ size: 0.35, map: wTex.dot, transparent: true, depthWrite: false, opacity: 0 });
const wPts = new THREE.Points(wGeo, wMat); wPts.frustumCulled = false; weather.add(wPts);
let wKind = 'none', wAmt = 0, wTarget = 0;
// 종류별 모습: 입자 크기·색, 떨어지는 속도, 바람, 화면 색감, 안개 거리
const WX = {
  none: { size: 0.3, color: '#ffffff', fall: 2, drift: 0.5, op: 1, tint: '#ffffff', ta: 0, fog: '#d6e6ef', near: 0, far: 0 },
  rain: { size: 0.62, color: '#e2f1ff', fall: 22, drift: 1.5, op: 0.95, tint: '#4c5d72', ta: 0.2, fog: '#a3b2bf', near: 12, far: 80 },
  dust: { size: 0.5, color: '#d9b26a', fall: 0.8, drift: 11, op: 0.95, tint: '#d8a85a', ta: 0.3, fog: '#dfc28a', near: 4, far: 45 },
  blizzard: { size: 0.42, color: '#ffffff', fall: 4.5, drift: 11, op: 1, tint: '#eef4fa', ta: 0.3, fog: '#e6edf3', near: 6, far: 50 },
  fog: { size: 3.2, color: '#ffffff', fall: 0.15, drift: 0.9, op: 0.09, tint: '#eef1f3', ta: 0.08, fog: '#dde5ea', near: 30, far: 130 }, // 서안 해양성 안개: 분위기만 나도록 아주 옅게(플레이에 방해 안 되게)
  snow: { size: 0.32, color: '#ffffff', fall: 2.2, drift: 0.6, op: 0.9, tint: '#ffffff', ta: 0, fog: '#d6e6ef', near: 0, far: 0 }
};
const FOG_BASE = new THREE.Color('#d6e6ef'), FOG_W = new THREE.Color();

// ---------------------------------------------------------------- 상태
const P = new THREE.Vector3(), F = new THREE.Vector3(), tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
const START = { lat: 36.02, lon: 129.2 };
function resetPos() {
  llDir(START.lat, START.lon, P);
  F.set(0, 1, 0).addScaledVector(P, -P.y).normalize();   // 북쪽을 보고 출발해요
}
if (save.pos && Array.isArray(save.pos.p) && save.pos.p.length === 3) {
  P.fromArray(save.pos.p).normalize(); F.fromArray(save.pos.f); F.addScaledVector(P, -P.dot(F));
  if (F.lengthSq() < 1e-6) resetPos(); else F.normalize();
} else resetPos();
let alt = Math.max(0, hDir(P)), vy = 0, grounded = true;
let mode = 'walk';           // walk | boat
let globeView = false, running = false, paused = true;
let flight = null, nearAp = null, landedAp = null; // 비행 중 정보, 지금 있는 공항, 선택 창을 이미 띄운 공항
let camDist = 11, camPitch = 0.5, orbitDist = R * 2.9;
const orbitDir = new THREE.Vector3().copy(P), globeUp = new THREE.Vector3(0, 1, 0);
const camF = new THREE.Vector3().copy(F);
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camUp = new THREE.Vector3().copy(P);
let waypoint = null;          // {dir, name}
let walkPhase = 0; let holdK = 0; let hairX = 0, hairV = 0;
const keys = {};
const joy = { active: false, id: null, x: 0, y: 0, ox: 0, oy: 0 };

// ---------------------------------------------------------------- 소리
let actx = null;
function tone(freq, dur = 0.12, type = 'sine', vol = 0.12, delay = 0) {
  if (!save.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = actx.currentTime + delay, o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(actx.destination); o.start(t0); o.stop(t0 + dur + 0.05);
  } catch (e) {}
}
const sfx = {
  stamp() { tone(660, 0.12, 'triangle'); tone(990, 0.2, 'triangle', 0.12, 0.1); },
  right() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.16, 'triangle', 0.12, i * 0.08)); },
  wrong() { tone(220, 0.25, 'square', 0.06); tone(180, 0.3, 'square', 0.05, 0.12); },
  open() { tone(880, 0.08, 'sine', 0.1); tone(1320, 0.1, 'sine', 0.08, 0.06); },
  mission() { [523, 659, 784, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, 'triangle', 0.12, i * 0.1)); },
  jump() { tone(440, 0.1, 'sine', 0.06); tone(660, 0.08, 'sine', 0.05, 0.05); },
  splash() { tone(300, 0.15, 'sine', 0.05); },
  chime() { tone(784, 0.5, 'sine', 0.1); tone(622, 0.7, 'sine', 0.1, 0.38); }, // 공항 안내 방송 '딩동'
  takeoff() { for (let i = 0; i < 10; i++) tone(110 + i * 22, 0.35, 'sawtooth', 0.025, i * 0.12); }
};

// ---------------------------------------------------------------- 배경음악 (music.js: 대륙마다 다른 곡을 Web Audio로 연주)
let music = null, musicReg = null, musicCand = null, musicCandT = 0;
function musicRegionNow() {
  if (flight) return flight.to.reg || 'asia';            // 비행 중에는 도착할 대륙의 음악
  const apG = apAt(P); if (apG) return apG.userData.ap.reg || 'asia';
  if (here.onWater) return 'ocean';
  const ci = CT[cell(here.lat, here.lon)];
  return continentOf(ci ? COUNTRIES[ci - 1] : '', here.lat, here.lon);
}
// 국경이나 해안선을 오갈 때 음악이 자꾸 바뀌지 않도록 새 곳에 2초 넘게 머물러야 바꿔요.
// 바뀔 때는 앞 곡이 서서히 작아지고 새 곡이 서서히 커져요(약 4초). 비행기를 타면 바로 도착지 음악으로 넘어가요
function updateMusic(force) {
  if (!music) return;
  const r = musicRegionNow(), now = performance.now();
  if (r !== musicCand) { musicCand = r; musicCandT = now; }
  if (r !== musicReg && (force || now - musicCandT > 2000)) { musicReg = r; music.setRegion(r); }
}
function startMusic() {
  if (music || !actx) return;
  try {
    music = createMusic(actx, actx.destination);
    music.setOn(save.sound);
    updateMusic(true);
    setInterval(() => music.tick(), 250);
  } catch (e) { console.warn(e); music = null; }
}
function setSound(on) {
  save.sound = on; persist(); $('#bSound').textContent = on ? '🔊' : '🔇';
  $('#bSound').title = on ? '소리 끄기(배경음악·효과음)' : '소리 켜기(배경음악·효과음)';
  if (!actx) return;
  if (on) { actx.resume(); if (music) { music.setOn(true); music.tick(); } }
  else if (music) { music.setOn(false); setTimeout(() => { if (!save.sound) actx.suspend(); }, 700); }
}
// 다른 탭으로 가면 음악을 멈추고 돌아오면 이어서 들려줘요
document.addEventListener('visibilitychange', () => {
  if (!actx || !started) return;
  if (document.hidden) actx.suspend(); else if (save.sound) actx.resume();
});

// ---------------------------------------------------------------- UI 도우미
function toast(html, sub, cls) {
  const el = document.createElement('div'); el.className = 'toast' + (cls ? ' ' + cls : ''); el.innerHTML = html + (sub ? `<small>${sub}</small>` : '');
  const box = $('#toasts'); box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, 3400);
}
function confetti() {
  const em = ['🎉', '⭐', '🌈', '🎊', '✨'];
  for (let i = 0; i < 22; i++) {
    const s = document.createElement('span'); s.className = 'confetti'; s.textContent = em[i % em.length];
    s.style.left = Math.random() * 100 + 'vw'; s.style.animationDuration = 1.8 + Math.random() * 1.6 + 's'; s.style.animationDelay = Math.random() * 0.4 + 's';
    document.body.appendChild(s); setTimeout(() => s.remove(), 4200);
  }
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function fmtLat(lat) { return `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}`; }
function fmtLon(lon) { return `${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`; }
const kmStr = (km) => (km < 1 ? '바로 앞' : `${Math.round(km).toLocaleString('ko-KR')} km`);
const kChip = (code) => `background:${CLIMATE[code] ? CLIMATE[code].color : '#ddd'}`;

// ---------------------------------------------------------------- 위치 정보
let here = { lat: 0, lon: 0, code: '', country: '', ocean: '', elev: 0, onWater: false, terrain: '' };
function terrainLabel(lat, lon, code, m) {
  if (code === 'EF') return '빙상(두꺼운 얼음)';
  const m2 = elevMeters(lat + 0.6, lon), m3 = elevMeters(lat - 0.6, lon), m4 = elevMeters(lat, lon + 0.6 / Math.max(0.2, Math.cos(lat * DEG))), m5 = elevMeters(lat, lon - 0.6 / Math.max(0.2, Math.cos(lat * DEG)));
  const relief = Math.max(m, m2, m3, m4, m5) - Math.min(m, m2, m3, m4, m5);
  if (m < 200) return relief > 400 ? '해안·산기슭' : '낮은 평야';
  if (m < 600) return relief > 500 ? '언덕·구릉' : '평야·구릉';
  if (m < 2000) return relief > 700 ? '산지' : '고원';
  if (m < 4000) return relief > 900 ? '높은 산지' : '높은 고원';
  return relief > 900 ? '아주 높은 산(고산 지대)' : '세계의 지붕 같은 고원';
}
function updateHere() {
  const lat = dirLat(P), lon = dirLon(P), ci = landCell(lat, lon);
  const apG = flight ? null : apAt(P);
  const code = climateAt(lat, lon) || climateOfCell(ci, lat) || (apG ? apClimate(apG.userData.ap) : '');
  const onWater = !apG && (mode === 'boat' || (!!flight && hDir(P) < 0));
  here.lat = lat; here.lon = lon; here.onWater = onWater;
  here.code = onWater ? '' : code;
  here.country = onWater ? '' : apG ? apG.userData.ap.country : countryKo(CT[ci]) || (hawaiiH(lat, lon) > 0 ? '미국' : '');
  const lake = lakeAt(lat, lon);
  here.ocean = onWater ? (lake && !straitAt(lat, lon) ? lake.name.replace(/\(.*\)/, '') : oceanName(lat, lon)) : '';
  here.elev = onWater ? 0 : Math.round(elevMeters(lat, lon) / 50) * 50;
  here.terrain = onWater ? (lake ? '호수 위를 항해 중' : isSeaIce(lat, lon) || seaIceNow(lat, lon) ? '바다 얼음(해빙) 사이를 항해 중' : '바다 위를 항해 중') : terrainLabel(lat, lon, code, here.elev);
  here.geo = geoNameAt(lat, lon);
  // HUD
  $('#lPlace').textContent = onWater ? `🌊 ${here.ocean}` : `📍 ${here.country || (lat < -60 ? '남극' : '이름 없는 땅')}`;
  $('#lCoord').textContent = `${fmtLat(lat)} ${fmtLon(lon)}`;
  const chip = $('#lChip');
  if (here.code) {
    chip.textContent = here.code; chip.style.cssText = kChip(here.code);
    $('#lKname').textContent = kname(here.code);
    $('#lKdesc').textContent = (GROUP_INFO[climateGroup(here.code)].emoji + ' ') + CLIMATE[here.code].d; $('#lKdesc').title = CLIMATE[here.code].d;
  } else {
    const isLake = !!lake && !straitAt(lat, lon);
    chip.textContent = isLake ? '호수' : '바다'; chip.style.cssText = 'background:#7fd4ec';
    $('#lKname').textContent = isLake ? '호수' : '해양';
    $('#lKdesc').textContent = isLake ? '큰 호수는 물이 천천히 데워지고 식어서 호숫가의 기온 변화를 조금 부드럽게 해 줘요.' : '바다는 땅보다 천천히 데워지고 천천히 식어서 둘레 기후를 부드럽게 해 줘요.';
  }
  $('#lTerrain').innerHTML = esc(onWater ? here.terrain : `해발 약 ${here.elev.toLocaleString('ko-KR')}m · ${here.terrain}`) + (here.geo ? ` · <b class="geo">${here.geo.icon ? lmIconHTML(here.geo.icon) + ' ' + esc(here.geo.text) : esc(here.geo)}</b>` : '');
  // 날씨
  const [kind, amt] = weatherFor(here.code, lat, lon);
  if (kind !== wKind) { if (wAmt < 0.05) { wKind = kind; const p = WX[kind]; wMat.map = kind === 'rain' ? wTex.rain : wTex.dot; wMat.color.set(p.color); wMat.size = p.size; wMat.needsUpdate = true; $('#wx').style.background = p.tint; wTarget = amt; } else wTarget = 0; }
  else wTarget = amt;
  updateSeasonHud();
  updateMusic();
}
// ---------------------------------------------------------------- 계절 (빛·날씨·계절 창·학습 포인트)
const MON_SEASON = ['겨울', '겨울', '봄', '봄', '봄', '여름', '여름', '여름', '가을', '가을', '가을', '겨울'];
const monIdx = (m = SEA.m) => ((Math.floor(m) % 12) + 12) % 12;
const hemiSeason = (north, m = SEA.m) => MON_SEASON[north ? monIdx(m) : (monIdx(m) + 6) % 12];
// 아시아 계절풍 지역: 동아시아, 그리고 히말라야 남쪽의 남·동남아시아(중앙아시아 내륙은 계절풍 비가 닿지 않아요)
const ASIA_MONSOON = (lat, lon) => lat > 0 && lat < 45 && lon < 150 && (lon >= 100 || (lon > 68 && lat < 33));
// 이곳의 계절 이름: 열대 몬순·사바나와 회귀선 안쪽의 건기 있는 기후는 우기·건기(실제 월 강수량), 그 밖은 봄·여름·가을·겨울로 불러요
function localSeason(lat, lon, code) {
  if (fourSeasons(lat, code)) return hemiSeason(lat >= 0);
  if (code === 'Af') return '늘 여름';
  if (code === 'Am' || code === 'Aw' || code === 'Cw' || code === 'BS') return isWet(lat, lon, monIdx()) ? '우기' : '건기';
  return code === 'H' || code === 'Cfb' || code === 'Cs' ? '늘 봄' : '늘 여름';   // 열대의 높은 산지는 1년 내내 봄처럼 선선하고, 적도 가까이는 기온의 계절 차이가 거의 없어요
}
// 봄·여름·가을·겨울로 부르는 곳인지(계절 이름과 봄꽃이 함께 써요). 열대 기후, 회귀선 안쪽의 건기 있는 기후·고산, 적도 가까이는 아니에요
function fourSeasons(lat, code) {
  if (code === 'Af' || code === 'Am' || code === 'Aw') return false;
  const al = Math.abs(lat);
  return al >= 15 && (al >= 23.44 || (code !== 'Cw' && code !== 'BS' && code !== 'H'));
}
// 빛: 한낮 해 높이에 따라 햇빛 각도·밝기·색이 바뀌고, 극야에는 어스름한 푸른빛이 돼요
const SUN_DAY = new THREE.Color(0xfff2de), SUN_LOW = new THREE.Color(0xffcf98), SUN_NIGHT = new THREE.Color(0x9fb3ff);
const HEMI_DAY = new THREE.Color(0xdcefff), HEMI_NIGHT = new THREE.Color(0x6577b8);
const FOG_DAY = new THREE.Color('#d6e6ef'), FOG_NIGHT = new THREE.Color('#34436e');
const mixHex = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
let skyKey = -1;
function seasonLight() {
  const si = sunInfo(dirLat(P));
  const nf = globeView ? 0 : Math.max(1 - smooth(-5, 2, si.noon), si.day <= 0.05 ? 0.8 : 0);   // 극야일수록 1
  const low = globeView ? 0 : (1 - smooth(8, 40, si.noon)) * (1 - nf);
  sun.intensity = 2.4 * (1 - 0.85 * nf) * (1 - 0.25 * low);
  sun.color.copy(SUN_DAY).lerp(SUN_LOW, low).lerp(SUN_NIGHT, nf);
  hemi.intensity = 1.3 * (1 - 0.55 * nf); hemi.color.copy(HEMI_DAY).lerp(HEMI_NIGHT, nf);
  amb.intensity = 0.35 * (1 - 0.2 * nf);
  cloudMat.emissiveIntensity = 0.72 * (1 - 0.8 * nf);
  FOG_BASE.copy(FOG_DAY).lerp(FOG_NIGHT, nf);
  const k = Math.round(nf * 20);
  if (k !== skyKey) {
    skyKey = k; const t = k / 20;
    document.body.style.background = !k ? '' : `radial-gradient(ellipse 90% 22% at 55% 16%,rgba(110,255,180,${(0.32 * smooth(0.5, 1, t)).toFixed(3)}),rgba(110,255,180,0) 70%),linear-gradient(180deg,${mixHex('#86bde3', '#0e1636', t)} 0%,${mixHex('#b9d9ec', '#25346a', t)} 45%,${mixHex('#dfeaf0', '#4d5d92', t)} 100%) fixed`;
  }
  return { noon: globeView ? 52 : si.noon, nf };
}
// 계절에 맞는 날씨(비·눈·모래바람·안개)
function weatherFor(code, lat = here.lat, lon = here.lon) {
  if (!code) return ['none', 0];
  const s = seaAt(lat, lon), summer = -coldPhase(lat, SEA.m), wet = isWet(lat, lon, monIdx());
  switch (code) {
    case 'Af': return ['rain', 0.9];
    case 'Am': return wet ? ['rain', 0.8] : ['none', 0];
    case 'Aw': return wet ? ['rain', 0.6] : ['none', 0];
    case 'BW': return ['dust', 0.9];
    case 'BS': return ['dust', 0.35];
    case 'Cs': return wet ? ['rain', 0.4] : ['none', 0];
    case 'Cw': return wet ? ['rain', 0.6] : ['none', 0];
    case 'Cfa': return ASIA_MONSOON(lat, lon) && summer > 0.45 ? ['rain', 0.65] : ['none', 0];
    case 'Cfb': return ['fog', 0.85];
    case 'Df': case 'Dw': return s.snow > 0.4 ? ['blizzard', code === 'Df' ? 0.7 : 0.6] : ASIA_MONSOON(lat, lon) && summer > 0.45 ? ['rain', 0.45] : ['none', 0];
    case 'ET': return s.snow > 0.3 ? ['blizzard', 0.8] : ['none', 0];
    case 'EF': return ['blizzard', 1.0];
    case 'H': return s.snow > 0.3 ? ['snow', 0.35] : ['none', 0];
  }
  return ['none', 0];
}
// 아시아 계절풍 설명. 남·동남아시아의 여름 계절풍은 6~9월(이른 곳은 5월), 우리나라 둘레는 6~8월이에요
function monsoonNote(lat, lon, code, mi, wet) {
  const south = lat < 25, prev = isWet(lat, lon, (mi + 11) % 12), next = isWet(lat, lon, (mi + 1) % 12);
  const turn = '🍃 <b>계절풍이 바뀌는 때</b>: 여름엔 바다에서 대륙으로, 겨울엔 대륙에서 바다로 불어요.';
  if (code === 'Af' && !wet) return '';
  if (!south) {
    if (mi >= 5 && mi <= 7) return '🌧️ <b>여름 계절풍</b>: 바다에서 덥고 습한 바람이 대륙으로 불어와 비가 많이 와요.' + (mi < 7 && lon >= 105 ? ' 우리나라는 6월 하순부터 7월 하순까지 장마가 져요.' : '');
    if (mi === 11 || mi <= 1) return '🌬️ <b>겨울 계절풍</b>: 차갑고 건조한 바람이 대륙(시베리아)에서 바다 쪽으로 불어요.' + (lon >= 105 ? ' 그래서 우리나라의 겨울은 춥고 맑은 날이 많아요.' : ' 그래서 비가 적어요.');
    return turn;
  }
  if (mi >= 4 && mi <= 8) {
    if (wet) return mi === 8 ? '🌧️ <b>여름 계절풍(몬순)</b>: 여름에 시작된 덥고 습한 남서풍이 9월까지 이어져 비가 많이 와요.' : '🌧️ <b>여름 계절풍(몬순)</b>: 바다에서 덥고 습한 남서풍이 대륙으로 불어와 비가 많이 와요.';
    if (next && !prev) return '🍃 <b>계절풍이 바뀌는 때</b>: 곧 바다에서 습한 바람이 불어와 우기가 시작돼요.';
    if (prev && !next) return '🍃 <b>계절풍이 바뀌는 때</b>: 습한 여름 계절풍이 물러가면서 비가 줄어요.';
    return '⛰️ <b>여름 계절풍</b>: 바다에서 습한 바람이 불어오지만, 산지가 가로막는 곳은 여름에도 비가 적어요.';
  }
  if (mi >= 10 || mi <= 2) return wet ? '🌧️ <b>겨울 계절풍</b>: 북동쪽에서 부는 바람이 바다를 건너며 물기를 머금어, 바람을 맞는 해안에는 겨울에도 비가 와요.'
    : '🌬️ <b>겨울 계절풍</b>: 대륙에서 건조한 북동풍이 불어와 비가 적어요.' + (code[0] === 'A' ? ' 열대라서 겨울에도 더워요.' : '');
  return turn;
}
// 우기 설명: 적도 수렴대는 태양이 머리 위에 오는 곳을 한 달쯤 늦게 따라다녀요. 그 가까이면 수렴대로, 아니면 바다에서 온 습한 공기로 설명해요
function wetNote(lat) {
  const z = declOf(SEA.m - 1);
  const itcz = Math.abs(lat) < 20 && (Math.abs(lat - z) < 15 || (lat * z > 0 && Math.abs(lat) < Math.abs(z)));
  return '🌧️ <b>우기</b>: ' + (itcz ? '적도 부근의 비구름대(적도 수렴대)가 태양을 따라 남북으로 옮겨 다니는데, 지금은 이곳 가까이에 있어' : '바다에서 온 습한 공기가 비구름을 만들어') + ' 비가 많이 와요. 풀이 푸르게 자라요.';
}
function dryNote(lat, lon, code, season) {
  const high = Math.abs(lat) > 5 && season === '겨울' && !ASIA_MONSOON(lat, lon);
  return '🍂 <b>건기</b>: ' + (high ? '비구름대가 반대쪽 반구로 옮겨 가고, 맑고 건조한 아열대 고압대의 영향을 받아 비가 적어요.' : '비가 적은 때예요.') + ' 풀이 누렇게 말라요.'
    + (code === 'Aw' && lon > -20 && lon < 52 ? ' 사바나의 동물들은 물을 찾아 먼 길을 떠나요.' : '');
}
// 이곳의 계절 학습 포인트
function seasonNotes(lat, lon, code) {
  const N = [], si = sunInfo(lat), s = seaAt(lat, lon), mi = monIdx(), wet = isWet(lat, lon, mi), season = hemiSeason(lat >= 0), tropic = Math.abs(lat) < 23.44;
  if (si.day >= 23.95) N.push('☀️ <b>백야</b>: 해가 하루 종일 지지 않아요. 자전축이 기울어 여름 쪽 극지방은 지구가 한 바퀴 돌아도 계속 햇빛을 받아요.');
  else if (si.day <= 0.05) N.push('🌙 <b>극야</b>: 하루 종일 해가 뜨지 않아 어둑해요. 겨울 쪽 극지방은 지구가 돌아도 햇빛이 닿지 않아요. 밤하늘에 오로라가 보이기도 해요.');
  if (!code) {
    if (here.onWater && seaIceNow(lat, lon)) N.push('🧊 <b>바다 얼음(해빙)</b>: 겨울에 바닷물이 얼어 넓어지고 여름에 녹아 줄어들어요. 북극해는 3월에 가장 넓고 9월에 가장 좁아요.');
    else N.push('🌊 바다는 땅보다 천천히 데워지고 식어서, 바닷가는 여름과 겨울의 기온 차가 작아요.');
    return N;
  }
  if (code === 'EF') N.push('🧊 <b>빙설 기후</b>: 가장 따뜻한 달도 0℃ 아래라 1년 내내 얼음으로 덮여 있어요.');
  else if (s.snow > 0.4) N.push(code === 'ET' ? '❄️ <b>툰드라의 긴 겨울</b>: 땅이 눈과 얼음으로 덮이고, 땅속은 1년 내내 얼어 있어요(영구 동토층).' : (code === 'Df' || code === 'Dw' ? `❄️ <b>눈 덮인 ${season === '겨울' ? '겨울' : '들판'}</b>: 가장 추운 달이 -3℃보다 낮은 냉대 기후는 겨울 내내 눈이 녹지 않아요.` : '❄️ <b>눈 덮인 땅</b>: 기온이 영하로 내려가 땅에 눈이 쌓였어요.'));
  else if (code === 'ET') N.push('🌱 <b>툰드라의 짧은 여름</b>: 땅 겉부분만 살짝 녹아 이끼와 키 작은 풀이 자라요.');
  if (ASIA_MONSOON(lat, lon) && !['BW', 'BS', 'Cs'].includes(code)) { const t = monsoonNote(lat, lon, code, mi, wet); if (t) N.push(t); }
  if (code === 'Af') N.push('🌴 <b>열대 우림</b>: 1년 내내 덥고 비가 많아 계절 변화가 거의 없어요. 대신 오후에 소나기(스콜)가 자주 와요.');
  if (code === 'Am' || code === 'Aw' || code === 'Cw' || (code === 'BS' && tropic)) N.push(wet ? wetNote(lat) : dryNote(lat, lon, code, season));
  if (code === 'Cs') N.push(wet ? '🌦️ <b>지중해성 기후의 비 오는 철</b>: 겨울을 가운데 두고 온화하고 비가 내려 들판이 다시 푸르러요.' : season === '여름' ? '☀️ <b>지중해성 기후의 여름</b>: 고기압이 머물러 덥고 비가 거의 안 와요. 들판이 누렇고, 올리브·포도처럼 가뭄에 강한 나무를 길러요.' : '🌤️ <b>지중해성 기후</b>: 여름에 건조하고 겨울에 비가 와요. 지금은 비가 적은 때예요.');
  if ((code === 'Cfa' || code === 'Cfb' || code === 'Df' || code === 'Dw') && s.decid > 0.1) {
    if (s.aut > 0.3) N.push('🍁 <b>가을 단풍</b>: 낮이 짧아지고 기온이 내려가면 낙엽수의 잎이 붉고 노랗게 물들어요.');
    else if (season === '겨울' && s.snow < 0.4) N.push('🌳 <b>잎 진 겨울 숲</b>: 낙엽수는 추운 겨울을 견디려고 잎을 떨궈요.');
    else if (season === '여름') N.push('🌿 <b>여름</b>: 해가 높이 뜨고 낮이 길어 숲이 가장 푸르러요.');
  }
  if (code === 'Cfb') N.push('🌫️ <b>서안 해양성 기후</b>: 바다에서 부는 편서풍 덕분에 겨울에도 따뜻하고 여름에도 시원해요. 계절 차이가 작아요.');
  if (code === 'BW') N.push('🏜️ <b>사막</b>: 1년 내내 비가 거의 없어요. 계절 차이보다 낮과 밤의 기온 차가 더 커요.');
  if (code === 'H') N.push('🏔️ <b>고산 기후</b>: 높이 올라갈수록 기온이 낮아져, 적도 근처라도 1년 내내 봄처럼 선선하거나 꼭대기에 눈이 쌓여요.');
  return N;
}
// 해와 지구 그림: 왼쪽에서 햇빛이 오고, 자전축이 기울어진 만큼 낮(밝은 쪽)과 밤(어두운 쪽)이 나뉘어요. 빨간 선이 지금 있는 위도예요
function sunSVG(lat, decl) {
  const cx = 92, cy = 54, r = 38, a = decl * DEG, ax = [-Math.sin(a), -Math.cos(a)], pp = [Math.cos(a), -Math.sin(a)];
  const latLine = (phi, col, w, dash = '') => { const f = phi * DEG, ox = cx + ax[0] * r * Math.sin(f), oy = cy + ax[1] * r * Math.sin(f), hl = r * Math.cos(f);
    return `<line x1="${(ox - pp[0] * hl).toFixed(1)}" y1="${(oy - pp[1] * hl).toFixed(1)}" x2="${(ox + pp[0] * hl).toFixed(1)}" y2="${(oy + pp[1] * hl).toFixed(1)}" stroke="${col}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`; };
  const f = lat * DEG, nx = cx + ax[0] * r * Math.sin(f) - pp[0] * r * Math.cos(f), ny = cy + ax[1] * r * Math.sin(f) - pp[1] * r * Math.cos(f);
  let rays = ''; for (const y of [24, 40, 54, 68, 84]) rays += `<line x1="6" y1="${y}" x2="36" y2="${y}" stroke="#f2b632" stroke-width="2"/><path d="M36 ${y - 3} L41 ${y} L36 ${y + 3}" fill="#f2b632"/>`;
  return `<svg viewBox="0 0 184 108" aria-label="햇빛과 기울어진 지구">
    ${rays}<text x="8" y="105" font-size="10" fill="#b07a12">햇빛</text>
    <clipPath id="sclip"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="#7cc4e8"/>
    <rect x="${cx}" y="${cy - r}" width="${r}" height="${2 * r}" fill="#1d2b55" opacity=".72" clip-path="url(#sclip)"/>
    <g clip-path="url(#sclip)">${latLine(0, '#ff6b6b', 1.2, '3 2')}${latLine(23.44, '#ffa94d', 1, '3 2')}${latLine(-23.44, '#ffa94d', 1, '3 2')}${latLine(66.56, '#74c0fc', 1, '3 2')}${latLine(-66.56, '#74c0fc', 1, '3 2')}${latLine(lat, '#e0344a', 2.6)}</g>
    <line x1="${(cx - ax[0] * (r + 9)).toFixed(1)}" y1="${(cy - ax[1] * (r + 9)).toFixed(1)}" x2="${(cx + ax[0] * (r + 9)).toFixed(1)}" y2="${(cy + ax[1] * (r + 9)).toFixed(1)}" stroke="#5b4636" stroke-width="1.6"/>
    <text x="${(cx + ax[0] * (r + 16) - 4).toFixed(1)}" y="${(cy + ax[1] * (r + 16) + 4).toFixed(1)}" font-size="11" fill="#5b4636">N</text>
    <circle cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" r="4" fill="#e0344a" stroke="#fff" stroke-width="1.5"/>
    <text x="${cx - 26}" y="105" font-size="11" fill="#b07a12">낮</text><text x="${cx + 16}" y="105" font-size="11" fill="#1d2b55">밤</text>
  </svg>`;
}
let seaLastKey = '', seaToastT = 0, seaHemi = null, seaPolar = null;
function updateSeasonHud(force) {
  const lat = here.lat, lon = here.lon, code = here.code, mi = monIdx(), si = sunInfo(lat), ls = localSeason(lat, lon, code);
  $('#bSea').innerHTML = `🗓️<span class="lbl"> ${mi + 1}월 · ${ls}</span>`;
  $('#bSea').title = `계절 (${mi + 1}월, 이곳은 ${ls})`;
  // 반구가 바뀌거나 백야·극야 지역에 들어서면 알려 줘요
  const hemi = lat > 0.5 ? 'N' : lat < -0.5 ? 'S' : seaHemi, polar = si.day >= 23.95 ? 'day' : si.day <= 0.05 ? 'night' : '';
  const now = performance.now();
  if (seaHemi && hemi !== seaHemi && now - seaToastT > 4000 && !SEA.play) {
    seaToastT = now;
    toast(`🌏 ${hemi === 'S' ? '남반구' : '북반구'}에 들어왔어요`, `지금 ${mi + 1}월: 북반구는 ${hemiSeason(true)}, 남반구는 ${hemiSeason(false)}이에요. 두 반구는 계절이 반대예요!`);
  } else if (seaPolar !== null && polar !== seaPolar && polar && now - seaToastT > 4000 && !SEA.play) {
    seaToastT = now;
    toast(polar === 'day' ? '☀️ 백야: 해가 지지 않아요' : '🌙 극야: 해가 뜨지 않아요', polar === 'day' ? '여름 쪽 극지방은 하루 종일 낮이에요' : '겨울 쪽 극지방은 하루 종일 밤이에요. 오로라가 보일지도 몰라요');
  }
  seaHemi = hemi; seaPolar = polar;
  if ($('#seaPanel').hidden) return;
  const key = [mi, Math.round(lat * 2), Math.round(lon), code, here.onWater].join();
  if (!force && key === seaLastKey) return;
  seaLastKey = key;
  $('#sRange').value = mi + 1;
  $('#sMon').textContent = `${mi + 1}월`;
  $('#sHemi').innerHTML = `북반구 <b>${hemiSeason(true)}</b> · 남반구 <b>${hemiSeason(false)}</b>`;
  const dayTxt = si.day >= 23.95 ? '24시간(백야)' : si.day <= 0.05 ? '0시간(극야)' : `약 ${si.day.toFixed(1)}시간`;
  const subsolar = Math.abs(si.decl) < 1 ? '적도' : `${Math.abs(si.decl).toFixed(1)}°${si.decl > 0 ? 'N' : 'S'}`;
  $('#sFig').innerHTML = sunSVG(lat, si.decl);
  $('#sHere').innerHTML = `<b>이곳 ${fmtLat(lat)}</b>: ${ls}<br>낮 길이 ${dayTxt} · 한낮 해 높이 ${si.noon > 0 ? Math.round(si.noon) + '°' : '지평선 아래'}<br><small>태양이 머리 위에 오는 곳: ${subsolar}</small>${code[0] === 'A' && code !== 'Af' ? '<br><small>열대는 1년 내내 더워서 기온보다 비로 계절을 나눠요</small>' : ''}`;
  $('#sNote').innerHTML = seasonNotes(lat, lon, code).map((t) => `<p>${t}</p>`).join('');
}
function setMonth(mi, instant) { // mi: 0~11
  SEA.play = false; $('#sPlay').classList.remove('on'); $('#sPlay').textContent = '▶ 계절 흐르기';
  SEA.target = mi + 0.5; if (instant) { SEA.m = SEA.target; SEA.target = null; }
}
function updateSeason(dt) {
  if (SEA.play) SEA.m = (SEA.m + dt / 5) % 12;   // 한 달에 5초: 1분이면 1년이 지나요
  else if (SEA.target != null) {
    let d = SEA.target - SEA.m; d -= Math.round(d / 12) * 12;   // 짧은 쪽으로 돌아가요(12월 → 1월)
    const st = Math.sign(d) * Math.min(Math.abs(d), dt * 4);
    SEA.m = (SEA.m + st + 12) % 12; if (Math.abs(d) < 0.01) SEA.target = null;
  }
  seaU.uMon.value = SEA.m; seaU.uDec.value = declOf(SEA.m); updateDryTex(SEA.m);
}
function toggleSeason(open = $('#seaPanel').hidden) {
  $('#seaPanel').hidden = !open; $('#bSea').classList.toggle('on', open);
  if (open) updateSeasonHud(true);
  layoutHud();
}
$('#bSea').onclick = () => toggleSeason();
$('#sClose').onclick = () => toggleSeason(false);
$('#sRange').oninput = () => { setMonth(+$('#sRange').value - 1); updateSeasonHud(true); };
$('#sPrev').onclick = () => { setMonth((monIdx(SEA.target ?? SEA.m) + 11) % 12); updateSeasonHud(true); };
$('#sNext').onclick = () => { setMonth((monIdx(SEA.target ?? SEA.m) + 1) % 12); updateSeasonHud(true); };
$('#sNow').onclick = () => { const d = new Date(); setMonth(d.getMonth()); SEA.target = d.getMonth() + Math.min(0.95, (d.getDate() - 0.5) / 31); updateSeasonHud(true); };
$('#sPlay').onclick = () => {
  SEA.play = !SEA.play; SEA.target = null;
  $('#sPlay').classList.toggle('on', SEA.play); $('#sPlay').textContent = SEA.play ? '⏸ 멈추기' : '▶ 계절 흐르기';
};
// ---------------------------------------------------------------- 목적지 안내
function renderMission() {
  if (flight) { $('#mTitle').textContent = `✈️ ${flight.from ? flight.from.city + ' → ' : ''}${flight.to.city}`; $('#mHint').textContent = '비행 중 · 아래로 지나가는 바다와 기후를 살펴보세요'; return; }
  if (nearAp && !waypoint) { $('#mTitle').textContent = `✈️ ${nearAp.userData.ap.name}`; $('#mHint').textContent = '✈️ 비행기 타기 버튼을 누르면 다른 대륙의 공항으로 날아가요'; return; }
  if (waypoint) { $('#mTitle').textContent = `📍 ${waypoint.name}`; $('#mHint').textContent = '목적지로 가는 중 · 다른 곳을 누르면 바꾸고, 같은 곳을 다시 누르면 해제돼요'; }
  else { $('#mTitle').textContent = '🧭 자유 탐험'; $('#mHint').textContent = '미니맵이나 🌍 지구본에서 누른 곳이 목적지가 돼요'; }
}
// 목적지 해제 버튼은 목적지가 있을 때만 보여요(걷기 화면은 자유 탐험 창 안, 지구본 보기는 아래 가운데)
function renderDestUi() {
  const on = !!waypoint && !flight;
  $('#mClear').hidden = !on; $('#gDest').hidden = !on;
  if (on) $('#gDestName').textContent = waypoint.name;
}
function checkArrival() {
  if (waypoint && waypoint.dir.dot(P) > Math.cos(2.0 / R)) { toast(`📍 목적지 도착: ${esc(waypoint.name)}`); waypoint = null; pin.visible = false; renderMission(); renderDestUi(); }
}
function clearWaypoint() {
  if (!waypoint) return;
  const nm = waypoint.name;
  waypoint = null; pin.visible = false; renderMission(); renderDestUi(); tone(420, 0.08);
  toast(`목적지를 해제했어요: ${esc(nm)}`, '다시 자유롭게 탐험해요');
}
// 지금 목적지와 거의 같은 곳(화면에서 손가락 하나 거리 안)을 다시 누르면 해제해요
function isSameWaypoint(dir, rad) { return !!waypoint && waypoint.dir.dot(dir) > Math.cos(rad); }
$('#mClear').onclick = clearWaypoint;
$('#gClear').onclick = clearWaypoint;
function setWaypoint(dir, name) {
  waypoint = { dir: dir.clone().normalize(), name };
  const lat = dirLat(waypoint.dir), lon = dirLon(waypoint.dir);
  placeOnGlobe(pin, lat, lon, 0.1); pin.visible = true;
  renderMission(); renderDestUi(); tone(700, 0.08);
}
function updateArrow() {
  const tg = waypoint; const ar = $('#arrow svg');
  if (flight) { ar.style.opacity = 0.25; $('#mDist').textContent = `남은 거리 ${kmStr(flight.km * (1 - flight.f))}`; return; }
  if (!tg) { $('#mDist').textContent = ''; ar.style.opacity = 0.25; return; }
  ar.style.opacity = 1;
  const d = tmpV.copy(tg.dir).addScaledVector(P, -P.dot(tg.dir));
  const right = tmpV2.crossVectors(camF, P);
  const ang = Math.atan2(d.dot(right), d.dot(camF));
  ar.style.transform = `rotate(${ang}rad)`;
  const km = Math.acos(clamp(P.dot(tg.dir), -1, 1)) * 6371;
  $('#mDist').textContent = `목표까지 ${kmStr(km)}`;
}

// ---------------------------------------------------------------- 기후 그래프
// 교과서식 기후 그래프: 월 강수량 막대(오른쪽 축, mm) + 월평균 기온 꺾은선(왼쪽 축, ℃)
function climoSVG(cl) {
  const W = 560, H = 300, L = 46, R = 52, T = 22, B = 34, pw = W - L - R, ph = H - T - B;
  const tMin = Math.min(-10, Math.floor(Math.min(...cl.t) / 10) * 10), tMax = Math.max(30, Math.ceil(Math.max(...cl.t) / 10) * 10);
  const n = (tMax - tMin) / 10, pMax = Math.max(100, Math.ceil(Math.max(...cl.p) / 50) * 50); // 강수량 축은 50mm 간격
  const yT = (v) => T + ph * (1 - (v - tMin) / (tMax - tMin)), yP = (v) => T + ph * (1 - v / pMax);
  const bw = pw / 12, xC = (i) => L + bw * (i + 0.5);
  let g = '';
  for (let k = 0; k <= n; k++) {
    const y = T + (ph * k) / n, tv = tMax - 10 * k;
    g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="${tv === 0 ? '#b9a58c' : '#eadfca'}" stroke-width="${tv === 0 ? 1.4 : 1}"/>`;
    g += `<text x="${L - 6}" y="${y + 4}" text-anchor="end" fill="#c0392b">${tv}</text>`;
  }
  for (let pv = 0; pv <= pMax; pv += 50) { const y = yP(pv); g += `<line x1="${W - R}" x2="${W - R + 4}" y1="${y}" y2="${y}" stroke="#2f6fae"/><text x="${W - R + 7}" y="${y + 4}" fill="#2f6fae">${pv}</text>`; }
  cl.p.forEach((v, i) => { const y = yP(v); g += `<rect x="${xC(i) - bw * 0.34}" y="${y}" width="${bw * 0.68}" height="${T + ph - y}" fill="#6aa7dc" rx="2"><title>${i + 1}월 강수량 ${v.toFixed(1)}mm</title></rect>`; });
  g += `<polyline points="${cl.t.map((v, i) => `${xC(i)},${yT(v)}`).join(' ')}" fill="none" stroke="#e0483c" stroke-width="2.6" stroke-linejoin="round"/>`;
  cl.t.forEach((v, i) => { g += `<circle cx="${xC(i)}" cy="${yT(v)}" r="3.6" fill="#fff" stroke="#e0483c" stroke-width="2"><title>${i + 1}월 평균 기온 ${v.toFixed(1)}℃</title></circle>`; });
  for (let i = 0; i < 12; i++) g += `<text x="${xC(i)}" y="${T + ph + 18}" text-anchor="middle">${i + 1}</text>`;
  g += `<rect x="${L}" y="${T}" width="${pw}" height="${ph}" fill="none" stroke="#b9a58c"/>`;
  g += `<text x="${L - 6}" y="${T - 8}" text-anchor="end" fill="#c0392b">(℃)</text><text x="${W - R + 6}" y="${T - 8}" fill="#2f6fae">(mm)</text><text x="${W - R}" y="${H - 4}" text-anchor="end">(월)</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="월평균 기온과 월 강수량 기후 그래프" font-size="12.5" fill="#5b4636">${g}</svg>`;
}
function climoStats(cl) {
  const r1 = (v) => Math.round(v * 10) / 10;
  const mean = r1(cl.t.reduce((a, b) => a + b, 0) / 12), sum = Math.round(cl.p.reduce((a, b) => a + b, 0));
  const hi = Math.max(...cl.t), lo = Math.min(...cl.t), mH = cl.t.indexOf(hi) + 1, mL = cl.t.indexOf(lo) + 1;
  return { mean, sum, hi, lo, mH, mL, range: r1(hi - lo) };
}
function cardGraphHTML(c) {
  const cl = c.clim, st = climoStats(cl), clk = CLIMATE[c.id];
  const f1 = (v) => v.toFixed(1), row = (a) => a.map((v) => `<td>${f1(v)}</td>`).join('');
  return `<div class="cgraph">
    <div class="lmhead"><div class="cart" style="${kChip(c.id)}">${GROUP_INFO[climateGroup(c.id)].emoji}<b>${c.id}</b></div>
      <div><b class="gt">${esc(c.city)}의 기후 그래프</b><div class="ct">${esc(clk.ko)} · ${esc(c.country)}</div></div></div>
    <div class="facts"><span>🌡️ 연평균 ${f1(st.mean)}℃</span><span>☔ 연 강수량 ${st.sum.toLocaleString()}mm</span><span>🔺 최난월 ${st.mH}월 ${f1(st.hi)}℃</span><span>🔻 최한월 ${st.mL}월 ${f1(st.lo)}℃</span><span>↕️ 기온 연교차 ${f1(st.range)}℃</span></div>
    <div class="climo">${climoSVG(cl)}<div class="cap"><span class="lg t">━●━ 월평균 기온(왼쪽 ℃)</span> <span class="lg p">▮ 월 강수량(오른쪽 mm)</span></div></div>
    <table class="ctable"><tr><th>월</th>${[...Array(12)].map((_, i) => `<th>${i + 1}</th>`).join('')}</tr>
      <tr><th>기온(℃)</th>${row(cl.t)}</tr><tr><th>강수(mm)</th>${row(cl.p)}</tr></table>
    <p class="src">📍 관측 지점: ${esc(cl.st)} (해발 ${cl.alt.toLocaleString()}m)<br>📚 자료: ${esc(CLIM_SRC[cl.src])}<br>기간: 1991~2020년 30년 평균(평년값)</p>
    <div class="actions"><button class="btn" data-back>← 기후 카드 목록</button></div></div>`;
}

// ---------------------------------------------------------------- 도감
let bookTab = 'c', bookCard = null;
function openBook(tab) {
  if (tab) { bookTab = tab; bookCard = null; } paused = true;
  const tabs = [['c', `🃏 기후 카드 ${Object.keys(save.cards).length}/${CLIMATE_CARDS.length}`], ['l', `🏛️ 랜드마크 ${Object.keys(save.lms).length}/${HUMAN_LANDMARKS.length}`], ['s', `👗 세트·옷장 ${LM_SETS.filter((st) => setCount(st) === st.lms.length).length}/${LM_SETS.length}`], ['i', 'ℹ️ 정보']];
  let html = `<button class="btn close" data-close aria-label="닫기">✕</button><h2>📖 탐험 도감</h2>
    <div class="tabs">${tabs.map(([k, n]) => `<button class="btn ${bookTab === k ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('')}</div>`;
  const gc = bookTab === 'c' && bookCard && save.cards[bookCard] && CLIMATE_CARDS.find((c) => c.id === bookCard);
  if (gc) {
    html += cardGraphHTML(gc);
  } else if (bookTab === 'c') {
    const n = Object.keys(save.cards).length;
    html += `<p>기후마다 대표 도시 한 곳에 <b>기후 카드</b>가 떠 있어요. 빛기둥을 따라 가까이 가면 카드를 얻어요. 지금까지 <b>${n}/${CLIMATE_CARDS.length}장</b>을 모았어요.</p><div class="cards">`;
    for (const c of CLIMATE_CARDS) {
      const got = save.cards[c.id], cl = CLIMATE[c.id];
      html += got ? `<div class="ccard got"><div class="cart" style="${kChip(c.id)}">${GROUP_INFO[climateGroup(c.id)].emoji}<b>${c.id}</b></div><div class="cbody"><b>${esc(cl.ko)}</b><span class="where">📍 ${esc(c.city)} · ${esc(c.country)}</span><span>${esc(c.fact)}</span><small>${got} 발견</small><button class="btn gbtn" data-graph="${c.id}">📊 기후 그래프 보기</button></div></div>`
        : `<div class="ccard"><div class="cart">❔<b>${c.id}</b></div><div class="cbody"><b>${esc(cl.ko)}</b><span class="where">📍 ${esc(c.city)} · ${esc(c.country)}</span><span class="muted">아직 찾지 못했어요. 카드를 얻으면 기후 그래프를 볼 수 있어요.</span></div></div>`;
    }
    html += `</div>`;
  } else if (bookTab === 'l') {
    const n = Object.keys(save.lms).length;
    html += `<p>세계 곳곳의 <b>랜드마크</b>에 처음 도착하면 도감에 기록돼요. 지금까지 <b>${n}/${HUMAN_LANDMARKS.length}곳</b>을 발견했어요.</p><div class="stamps">`;
    for (const lm of HUMAN_LANDMARKS) {
      const got = save.lms[lm.id];
      html += got ? `<div class="stamp lmk got"><span class="em">${lmIconHTML(lm.id)}</span><b>${esc(lm.name)}</b><br>${esc(lm.country)}<br><small>${got} 발견</small></div>`
        : `<div class="stamp lmk"><span class="em">❔</span><b>???</b><br>${esc(lm.country)}</div>`;
    }
    html += `</div>`;
  } else if (bookTab === 's') {
    const now = OUTFITS.find((o) => o.id === save.outfit) || OUTFITS[0];
    html += `<p>주제가 같은 랜드마크를 묶은 <b>세트</b>예요. 세트의 랜드마크를 모두 발견하면 그 주제에 맞는 <b>옷</b>을 얻어 갈아입을 수 있어요. 한 랜드마크가 여러 세트에 들어 있기도 해요.</p>
      <div class="wardrobe"><span>지금 입은 옷: <b>${now.emoji} ${esc(now.name)}</b></span>${now.id !== 'school' ? '<button class="btn" data-wear="school">🎒 기본 교복으로</button>' : ''}</div><div class="sets">`;
    for (const st of LM_SETS) {
      const n = setCount(st), done = n === st.lms.length, o = OUTFITS.find((x) => x.id === st.outfit), on = save.outfit === o.id;
      const sw = [o.colors.jacket, o.plaid && o.plaid[1], o.colors.ribbon, o.colors.shoe].filter(Boolean).map((c) => `<i style="background:${c}"></i>`).join('');
      html += `<div class="lset${done ? ' done' : ''}"><div class="sh"><b>${st.emoji} ${esc(st.name)}</b><span class="cnt">${n}/${st.lms.length}</span></div>
        <div class="bar"><i style="width:${(n / st.lms.length) * 100}%"></i></div>
        <div class="lms">${st.lms.map((id) => { const lm = HUMAN_LANDMARKS.find((l) => l.id === id); return save.lms[id] ? `<span class="got">${lmIconHTML(id)} ${esc(lm.name)}</span>` : `<span>❔ ??? <small>(${esc(lm.country)})</small></span>`; }).join('')}</div>
        <p class="why">${esc(st.why)}</p>
        <div class="reward"><span class="sw">${sw}</span><div><b>${done ? '🎁' : '🔒'} 보상: ${esc(st.oname)}</b><small>${done ? esc(st.wear) : `세트의 랜드마크 ${st.lms.length}곳을 모두 발견하면 얻어요.`}</small></div>
        ${done ? (on ? '<button class="btn on" disabled>입는 중</button>' : `<button class="btn" data-wear="${o.id}">입어 보기</button>`) : ''}</div></div>`;
    }
    html += `</div>`;
  } else {
    html += `<h3>이 지구본은 무엇으로 만들었나요?</h3>
      <p>땅의 색은 NASA 위성 사진(여름)에서 본 실제 식생의 색이에요. 숲은 진한 초록, 초원은 연두·누런색, 사막은 모래색, 빙하는 흰색이에요. 나무도 초록빛이 강한 곳에 많이 자라요. 기후는 위도·경도 0.5° 간격의 쾨펜-가이거 기후 구분 자료를 학교에서 배우는 14가지 기후로 묶었고(해발 약 2,000m 이상은 고산 기후), 높낮이는 위성으로 잰 지형 고도 자료, 나라 경계는 Natural Earth 지도 자료로 그렸어요. 산의 높이는 잘 보이도록 실제보다 약 ${Math.round((EX * KM) / 8.85)}배 과장했고, 해발 약 2,000m 넘는 고산·고원은 높이와 기복을 조금 더 과장했어요. 게임 속 1걸음 거리는 실제로 약 ${Math.round(KM)}km예요.</p>
      <p>위선: <span style="color:#e05a4f">적도</span> · <span style="color:#e0902e">남·북회귀선(23.5°)</span> · <span style="color:#3b82c4">남·북극권(66.5°)</span>이 점선으로 그려져 있어요.</p>
      <h3>만든 자료</h3><p class="credits">기후 구분: 쾨펜-가이거 0.5° 격자(koppen-climate-lookup, ISC 라이선스) · 땅 색: NASA Blue Marble 위성 영상(three.js 예제 이미지) · 지형 고도: NASA 지형 영상(three-globe 예제 이미지, MIT) · 국경: Natural Earth 1:50m(world-atlas, ISC) · 하천: Natural Earth 1:50m·1:10m 하천 자료(공공 저작물) · 기후 그래프: 일본 기상청 세계 기후 자료(ClimatView)·세계기상기구(WMO)의 1991~2020 평년값(하노이는 WMO·베트남 건축과학기술원) · 3D 엔진: three.js(MIT) · 배경음악: 이 게임을 위해 만든 곡으로, 녹음 파일 없이 Web Audio로 브라우저에서 바로 연주해요(저작권 걱정 없음). 기후 설명은 학습용으로 단순화했어요.</p>
      <div class="actions"><button class="btn" data-resetall>저장 기록 지우기</button></div>`;
  }
  $('#bookSheet').innerHTML = html;
  $('#book').hidden = false;
}
$('#book').addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (e.target === $('#book') || (t && t.hasAttribute('data-close'))) { $('#book').hidden = true; paused = false; canvas.focus({ preventScroll: true }); return; }
  if (!t) return;
  if (t.dataset.tab) openBook(t.dataset.tab);
  if (t.dataset.wear && outfitUnlocked(t.dataset.wear)) { const y = $('#bookSheet').scrollTop; const o = wearOutfit(t.dataset.wear); sfx.right(); openBook(); $('#bookSheet').scrollTop = y; toast(`${o.emoji} <b>${esc(o.name)}</b>${josa(o.name, '으로', '로')} 갈아입었어요`); }
  if (t.dataset.graph) { bookCard = t.dataset.graph; openBook(); $('#bookSheet').scrollTop = 0; }
  if (t.hasAttribute('data-back')) { const id = bookCard; bookCard = null; openBook(); $(`#bookSheet [data-graph="${id}"]`)?.scrollIntoView({ block: 'center' }); }
  if (t.hasAttribute('data-resetall') && confirm('저장된 위치와 설정을 지울까요?')) { save = blankSave(); persist(); location.reload(); }
});

// ---------------------------------------------------------------- 미니맵
const mini = $('#mini'), mg = mini.getContext('2d');
const miniBase = (() => {
  const cv = document.createElement('canvas'); cv.width = 440; cv.height = 220; const g = cv.getContext('2d');
  const im = g.createImageData(440, 220), d = im.data, sea = hex('#4aa3e6'), ice = hex('#dfeef6');
  for (let y = 0; y < 220; y++) for (let x = 0; x < 440; x++) {
    const lat = 90 - ((y + 0.5) / 220) * 180, lon = -180 + ((x + 0.5) / 440) * 360, cl = climateAt(lat, lon);
    const c = cl ? lcColor(cell(lat, lon)) : isSeaIce(lat, lon) ? ice : sea, o = (y * 440 + x) * 4;
    d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
  }
  // 미니맵에도 국경선을 그어요
  for (let y = 0; y < 220; y++) for (let x = 0; x < 440; x++) {
    const lat = 90 - ((y + 0.5) / 220) * 180, lon = -180 + ((x + 0.5) / 440) * 360, c0 = CT[cell(lat, lon)];
    if (!c0) continue;
    const c1 = CT[cell(lat, lon + 360 / 440)], c2 = CT[cell(lat - 180 / 220, lon)];
    if ((c1 && c1 !== c0) || (c2 && c2 !== c0)) { const o = (y * 440 + x) * 4; d[o] = d[o] * 0.4 + 42; d[o + 1] = d[o + 1] * 0.4 + 31; d[o + 2] = d[o + 2] * 0.4 + 38; }
  }
  g.putImageData(im, 0, 0);
  g.setLineDash([4, 4]); g.lineWidth = 1;
  for (const [la, col] of LAT_LINES) { const y = ((90 - la) / 180) * 220; g.strokeStyle = col; g.beginPath(); g.moveTo(0, y); g.lineTo(440, y); g.stroke(); }
  return cv;
})();
const mxy = (lat, lon) => [((lon + 180) / 360) * 440, ((90 - lat) / 180) * 220];
function drawMini() {
  mg.drawImage(miniBase, 0, 0);
  const tg = waypoint;
  if (tg) { const [x, y] = mxy(dirLat(tg.dir), dirLon(tg.dir)); mg.strokeStyle = '#e63946'; mg.lineWidth = 3; mg.beginPath(); mg.arc(x, y, 9 + Math.sin(performance.now() / 200) * 2, 0, 7); mg.stroke(); }
  // 공항(작은 주황 점)과 비행 중이면 비행 경로(대권 항로)
  // 미니맵 그림은 화면에서 반으로 줄어 보여서 선을 굵게 그려요. 어두운 테두리 위에 지나온 길은 노란 실선, 남은 길은 흘러가는 흰 점선
  if (flight) {
    const now = performance.now(), f = flight;
    const route = (u0, u1) => {
      mg.beginPath(); let lx = null; const n = Math.max(2, Math.ceil(80 * (u1 - u0)));
      for (let i = 0; i <= n; i++) { const v = tmpV3.copy(f.A).applyAxisAngle(f.axis, f.ang * (u0 + (u1 - u0) * i / n)), [x, y] = mxy(dirLat(v), dirLon(v)); if (lx === null || Math.abs(x - lx) > 220) mg.moveTo(x, y); else mg.lineTo(x, y); lx = x; }
    };
    mg.save(); mg.lineCap = 'round'; mg.lineJoin = 'round';
    route(0, 1); mg.strokeStyle = 'rgba(16,24,48,.85)'; mg.lineWidth = 10; mg.stroke();
    if (f.f > 0.002) { route(0, f.f); mg.strokeStyle = '#ffd23f'; mg.lineWidth = 6; mg.stroke(); }
    if (f.f < 0.998) {
      route(f.f, 1); mg.strokeStyle = '#ff7a1a'; mg.lineWidth = 6; mg.stroke();
      mg.setLineDash([10, 9]); mg.lineDashOffset = -now / 40; mg.strokeStyle = '#fff'; mg.lineWidth = 4; mg.stroke(); mg.setLineDash([]);
    }
    // 도착 공항은 깜빡이는 고리로 표시해요
    const [bx, by] = mxy(f.to.lat, f.to.lon), pr = 11 + Math.sin(now / 180) * 3;
    mg.strokeStyle = 'rgba(16,24,48,.85)'; mg.lineWidth = 7; mg.beginPath(); mg.arc(bx, by, pr, 0, 7); mg.stroke();
    mg.strokeStyle = '#ffd23f'; mg.lineWidth = 4; mg.beginPath(); mg.arc(bx, by, pr, 0, 7); mg.stroke();
    mg.restore();
  }
  for (const ap of AIRPORTS) { const [x, y] = mxy(ap.lat, ap.lon); mg.fillStyle = '#fff1e2'; mg.strokeStyle = '#b5502a'; mg.lineWidth = 2; mg.beginPath(); mg.arc(x, y, 4, 0, 7); mg.fill(); mg.stroke(); }
  const [px, py] = mxy(here.lat, here.lon);
  const east = tmpV.set(Math.cos(here.lon * DEG), 0, -Math.sin(here.lon * DEG));
  const north = tmpV2.crossVectors(P, east);
  const a = Math.atan2(F.dot(east), F.dot(north));
  mg.save(); mg.translate(px, py); mg.rotate(a);
  mg.fillStyle = '#ff3b3b'; mg.strokeStyle = '#fff'; mg.lineWidth = 2.5;
  mg.beginPath(); mg.moveTo(0, -11); mg.lineTo(7, 7); mg.lineTo(0, 3); mg.lineTo(-7, 7); mg.closePath(); mg.stroke(); mg.fill(); mg.restore();
}
mini.addEventListener('pointerdown', (e) => {
  e.stopPropagation(); e.preventDefault();
  const r = mini.getBoundingClientRect(), lon = ((e.clientX - r.left) / r.width) * 360 - 180, lat = 90 - ((e.clientY - r.top) / r.height) * 180;
  const k = KC[cell(lat, lon)], dir = llDir(lat, lon, new THREE.Vector3());
  // 미니맵 빨간 고리(지금 목적지)를 다시 누르면 해제해요. 고리 반지름쯤(지도 폭의 약 3%)
  if (isSameWaypoint(dir, (12 / r.width) * 2 * Math.PI)) { clearWaypoint(); return; }
  setWaypoint(dir, k ? `${countryKo(CT[cell(lat, lon)]) || '이곳'} (${kname(climateAt(lat, lon))})` : oceanName(lat, lon));
});

// ---------------------------------------------------------------- 입력
const isTyping = () => !$('#book').hidden || !$('#start').hidden || !$('#apPanel').hidden;
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (!$('#book').hidden) { $('#book').hidden = true; paused = false; } if (!$('#apPanel').hidden) closeAirport(); return; }
  if (isTyping()) return;
  const k = e.key.toLowerCase();
  keys[e.code] = true;
  if (e.code === 'Space') { e.preventDefault(); doJump(); }
  if (k === 'm') toggleGlobe();
  if (k === 'j') openBook();
  if (k === 'k') toggleSeason();
  if (e.code === 'Backspace' || e.code === 'Delete') { e.preventDefault(); clearWaypoint(); }
  if (k === '+' || k === '=') zoom(-1);
  if (k === '-' || k === '_') zoom(1);
  if (e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function zoom(dir) { if (globeView) orbitDist = clamp(orbitDist * (dir > 0 ? 1.15 : 0.87), ORB_MIN, ORB_MAX); else camDist = clamp(camDist * (dir > 0 ? 1.2 : 0.83), 4, 60); }
canvas.addEventListener('wheel', (e) => { e.preventDefault(); const f = Math.exp(e.deltaY * 0.0012); if (globeView) orbitDist = clamp(orbitDist * f, ORB_MIN, ORB_MAX); else camDist = clamp(camDist * f, 4, 60); }, { passive: false });
const pointers = new Map(); let pinch0 = 0, dragMoved = 0;
function setJoy(x, y) {
  let jx = (x - joy.ox) / 46, jy = (y - joy.oy) / 46; const l = Math.hypot(jx, jy); if (l > 1) { jx /= l; jy /= l; }
  joy.x = jx; joy.y = jy; $('#knob').style.transform = `translate(${jx * 34}px,${jy * 34}px)`;
}
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
  dragMoved = 0;
  if (e.pointerType === 'touch' && !globeView && !joy.active && e.clientX < innerWidth * 0.45 && e.clientY > innerHeight * 0.35) {
    const jr = $('#joy').getBoundingClientRect();
    joy.active = true; joy.id = e.pointerId; joy.ox = jr.left + jr.width / 2; joy.oy = jr.top + jr.height / 2; joy.x = joy.y = 0;
    setJoy(e.clientX, e.clientY);
  }
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); }
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  dragMoved += Math.abs(dx) + Math.abs(dy);
  if (joy.active && e.pointerId === joy.id) {
    setJoy(e.clientX, e.clientY); return;
  }
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch0 > 0) { const f = pinch0 / d; if (globeView) orbitDist = clamp(orbitDist * f, ORB_MIN, ORB_MAX); else camDist = clamp(camDist * f, 4, 60); }
    pinch0 = d; return;
  }
  if (paused) return;
  if (globeView) {
    // 손가락(마우스) 아래의 땅이 손을 따라 움직이도록 지구를 돌려요
    const rpx = (R * (innerHeight / 2)) / Math.tan((camera.fov * DEG) / 2) / orbitDist;
    const right = tmpV.crossVectors(globeUp, orbitDir).normalize();
    orbitDir.applyAxisAngle(globeUp, -dx / rpx);
    const ax = -dy / rpx;
    orbitDir.applyAxisAngle(right, ax).normalize(); globeUp.applyAxisAngle(right, ax);
    globeUp.addScaledVector(orbitDir, -orbitDir.dot(globeUp)).normalize();
  } else {
    camF.applyAxisAngle(P, -dx * 0.006);
    camPitch = clamp(camPitch + dy * 0.004, 0.08, 1.35);
  }
});
function endPointer(e) {
  const p = pointers.get(e.pointerId);
  pointers.delete(e.pointerId);
  if (joy.active && e.pointerId === joy.id) { joy.active = false; joy.x = joy.y = 0; $('#knob').style.transform = ''; }
  else if (p && globeView && dragMoved < 8 && e.type === 'pointerup') globeClick(e.clientX, e.clientY);
  if (pointers.size < 2) pinch0 = 0;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
const ray = new THREE.Raycaster();
function globeClick(x, y) {
  ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
  const o = ray.ray.origin, d = ray.ray.direction, b = o.dot(d), c = o.dot(o) - R * R, disc = b * b - c;
  const gp = globePinAt(x, y);
  if (gp) {
    const it = gp.userData.item, kd = gp.userData.kind, nm = kd !== 'card' ? it.name : `${it.city} (${it.id} ${kname(it.id)})`;
    if (isSameWaypoint(gp.userData.dir, 0.002)) { clearWaypoint(); return; }
    setWaypoint(gp.userData.dir.clone(), nm);
    toast(`📍 목적지를 정했어요: ${kd === 'lm' ? lmIconHTML(it.id) + ' ' : kd === 'ap' ? lmIconHTML('airport') + ' ' : '🃏 '}${esc(nm)}`, '🌍 버튼을 눌러 다시 걸어가요');
    return;
  }
  if (disc < 0) return;
  const hit =o.clone().addScaledVector(d, -b - Math.sqrt(disc)).normalize();
  const lat = dirLat(hit), lon = dirLon(hit), k = KC[cell(lat, lon)];
  // 빨간 목적지 핀 근처(화면에서 약 18px)를 다시 누르면 해제해요
  const pxRad = 18 * Math.tan((camera.fov * DEG) / 2) * (orbitDist - R) / (innerHeight / 2) / R;
  if (isSameWaypoint(hit, Math.max(pxRad, 0.004))) { clearWaypoint(); return; }
  setWaypoint(hit, k ? `${countryKo(CT[cell(lat, lon)]) || '이곳'} (${kname(climateAt(lat, lon))})` : oceanName(lat, lon));
  toast(`📍 목적지를 정했어요: ${esc(waypoint.name)}`, '🌍 버튼을 눌러 다시 걸어가요');
}
function turn(a) {
  const left = tmpV.crossVectors(P, F);
  F.multiplyScalar(Math.cos(a)).addScaledVector(left, Math.sin(a)).normalize();
}
function doJump() { if (grounded && !flight && mode === 'walk') { vy = 5.5; grounded = false; sfx.jump(); } }
// ---------------------------------------------------------------- 비행기 여행
// 공항에 도착하면 갈 공항을 골라요. 비행기는 두 공항을 잇는 가장 짧은 길(대권 항로)을 따라 날아요
function apAt(p) { for (const g of apGroups) if (g.userData.dir.dot(p) > Math.cos((g.userData.r - 0.05) / R)) return g; return null; }
// 공항 도시의 기후(바다 칸에 걸리면 둘레 땅 칸에서 찾아요)
function apClimate(ap) {
  for (const [la0, lo0] of [ap.real, [ap.lat, ap.lon]]) for (const rr of [0, 0.3, 0.6]) for (let k = 0; k < (rr ? 8 : 1); k++) {
    const c = climateAt(la0 + Math.sin(k * Math.PI / 4) * rr, lo0 + Math.cos(k * Math.PI / 4) * rr); if (c) return c;
  }
  return '';
}
// 거리는 실제 공항 자리로 재요
function realKm(a, b) { const p1 = a.real[0] * DEG, p2 = b.real[0] * DEG, dl = (b.real[1] - a.real[1]) * DEG; return 6371 * Math.acos(clamp(Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos(dl), -1, 1)); }
const flyHours = (km) => Math.max(1, Math.round(km / 850 + 0.5)); // 여객기 순항 속도 약 시속 850km + 뜨고 내리는 시간
function openAirport(g) {
  paused = true; for (const k in keys) keys[k] = false;
  const ap = g.userData.ap;
  let html = `<button class="btn close" data-close aria-label="닫기">✕</button>
    <div class="lmhead"><span class="em">${lmIconHTML('airport', 'apic')}</span><div><h2>${esc(ap.name)}</h2><div class="ct">${esc(ap.city)} · ${esc(ap.country)} · 공항 코드 ${ap.id}</div></div></div>
    <p>어느 공항으로 날아갈까요? 비행기는 지구 위 두 곳을 잇는 가장 짧은 길(<b>대권 항로</b>)로 날아가요. 날아가는 동안 아래로 지나가는 바다와 기후를 살펴보세요.</p><div class="aplist">`;
  for (const o of apGroups) {
    if (o === g) continue;
    const b = o.userData.ap, km = realKm(ap, b);
    html += `<button class="apbtn" data-fly="${b.id}"><span class="apc">${b.id}</span><span class="apn"><b>${esc(b.name)}</b><small>${esc(b.city)} · ${esc(b.country)}</small><small class="apd">✈️ ${kmStr(km)} · 약 ${flyHours(km)}시간</small></span></button>`;
  }
  html += `</div><div class="actions"><button class="btn" data-close>다음에 탈게요</button></div>`;
  $('#apSheet').innerHTML = html; $('#apPanel').hidden = false;
}
function closeAirport() { $('#apPanel').hidden = true; paused = false; canvas.focus({ preventScroll: true }); }
$('#apPanel').addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (e.target === $('#apPanel') || (t && t.hasAttribute('data-close'))) return closeAirport();
  if (t && t.dataset.fly) startFlight(t.dataset.fly);
});
$('#bFly').onclick = () => { if (nearAp && !flight) { sfx.open(); openAirport(nearAp); } };
// 공항에 들어서면 한 번 선택 창을 띄워요(닫은 뒤에는 ✈️ 버튼으로 다시 열어요). 공항을 벗어나면 버튼이 사라져요
function checkAirport() {
  let g = null; for (const o of apGroups) if (o.position.distanceTo(player.position) < o.userData.r + 0.6) g = o;
  if (g === nearAp) return;
  nearAp = g; $('#bFly').hidden = !g; renderMission();
  if (!g) { landedAp = null; if (!$('#apPanel').hidden) closeAirport(); return; }
  if (g !== landedAp) { landedAp = g; sfx.chime(); openAirport(g); }
}
// 비행 높이: 활주로를 달리다 떠올라 높이 날고, 내려와 내려앉아요(먼 길일수록 더 높이)
const flyFrac = (u) => 0.25 * u + 0.75 * (0.5 - 0.5 * Math.cos(Math.PI * u)); // 천천히 출발해 빠르게 날다 천천히 내려요
function flyUp(f, u) { return f.H * smooth(0.04, 0.32, u) * (1 - smooth(0.7, 0.97, u)); }
function startFlight(id) {
  const to = apGroups.find((o) => o.userData.ap.id === id);
  if (!to || flight || to === nearAp) return;
  const from = nearAp;
  $('#apPanel').hidden = true; paused = false;
  if (globeView) toggleGlobe();
  const A = (from ? from.userData.stand : P).clone(), B = to.userData.stand.clone();
  const ang = Math.acos(clamp(A.dot(B), -1, 1)), axis = new THREE.Vector3().crossVectors(A, B).normalize();
  flight = { from: from && from.userData.ap, to: to.userData.ap, toG: to, A, B, ang, axis, t: 0, f: 0, hk: 0,
    dur: clamp(8 + ang * 6, 9, 24), H: 6 + ang * 5, gA: groundAt(A), gB: groundAt(B), km: from ? realKm(from.userData.ap, to.userData.ap) : ang * 6371 };
  waypoint = null; pin.visible = false; renderDestUi(); $('#bFly').hidden = true;
  jet.visible = true; body.visible = false; boat.visible = false; jet.rotation.set(0, 0, 0);
  vy = 0; curSpd = 0; grounded = true; mode = 'walk';
  renderMission(); sfx.takeoff(); updateMusic(true);
  toast(`🛫 ${esc(to.userData.ap.name)}으로 출발!`, `${kmStr(flight.km)} · 미니맵의 주황 점선이 비행 경로예요`);
}
function flyStep(dt) {
  const f = flight; f.t += dt;
  const u = Math.min(1, f.t / f.dur), u2 = Math.min(1, u + 0.01);
  f.f = flyFrac(u);
  P.copy(f.A).applyAxisAngle(f.axis, f.f * f.ang).normalize();
  F.crossVectors(f.axis, P).normalize();
  f.hk = flyUp(f, u);
  const base = f.gA + (f.gB - f.gA) * smooth(0.55, 0.97, u);
  alt = Math.max(base + f.hk, f.hk > 1 ? Math.max(0, hDir(P)) + 1.5 : 0); // 높은 산은 넘어가요
  // 오를 때는 기수를 들고 내릴 때는 숙여요. 높이 날 때는 살짝 좌우로 흔들려요
  const ds = (flyFrac(u2) - f.f) * f.ang * R, pitch = ds > 1e-4 ? Math.atan2(flyUp(f, u2) - f.hk, ds) : 0;
  jet.rotation.x = -clamp(pitch, -0.3, 0.4);
  jet.rotation.z = Math.sin(f.t * 1.4) * 0.05 * Math.min(1, f.hk / 4);
  basisX.crossVectors(P, F); mtx.makeBasis(basisX, P, F);
  player.quaternion.setFromRotationMatrix(mtx);
  player.position.copy(P).multiplyScalar(R + alt);
  if (u >= 1) landFlight();
}
function landFlight() {
  const g = flight.toG, ap = flight.to; flight = null;
  jet.visible = false; jet.rotation.set(0, 0, 0); body.visible = true;
  P.copy(g.userData.stand); F.copy(g.userData.north).addScaledVector(P, -P.dot(g.userData.north)).normalize(); // 터미널을 바라보고 내려요
  alt = groundAt(P); camAlt = alt; vy = 0; grounded = true; camF.copy(F);
  nearAp = landedAp = g; $('#bFly').hidden = false;
  save.pos = { p: P.toArray(), f: F.toArray() }; persist();
  updateHere(); renderMission(); sfx.chime();
  toast(`🛬 ${esc(ap.name)} 도착!`, `${esc(ap.city)} · ${esc(ap.country)} · 다른 공항으로 가려면 ✈️ 비행기 타기를 눌러요`);
}
function toggleGlobe() {
  globeView = !globeView; $('#bGlobe').classList.toggle('on', globeView);
  // 지구본 보기에선 걷기용 조이스틱·달리기·점프 버튼과 자유 탐험 창을 숨겨요(돌아오면 다시 보여요)
  document.body.classList.toggle('globeView', globeView);
  if (globeView) { joy.active = false; joy.id = null; joy.x = joy.y = 0; $('#knob').style.transform = ''; }
  if (globeView) { orbitDir.copy(P); globeUp.set(0, 1, 0).addScaledVector(P, -P.y); if (globeUp.lengthSq() < 1e-4) globeUp.copy(F); globeUp.normalize(); $('#hint').textContent = '끌어서 돌리기 · 누르면 그곳을 목적지로 · 🌍 버튼으로 돌아가기'; }
  else $('#hint').textContent = '';
  layoutHud();
}
$('#bGlobe').onclick = toggleGlobe;
$('#bBook').onclick = () => openBook();
// 확대·축소 버튼: 한 번 누르면 한 단계, 계속 누르고 있으면 최대·최소까지 부드럽게 이어서 움직여요
let zoomHold = 0, zoomHoldT = 0, zoomHoldLast = 0;
function zoomSmooth(dir, dt) {
  const f = Math.exp(dir * dt * 1.5);
  if (globeView) orbitDist = clamp(orbitDist * f, ORB_MIN, ORB_MAX); else camDist = clamp(camDist * f, 4, 60);
}
for (const [id, dir] of [['#zIn', -1], ['#zOut', 1]]) {
  const b = $(id);
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (er) {} zoom(dir); zoomHold = dir; zoomHoldT = 0; });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => { zoomHold = 0; });
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}
$('#bSound').onclick = () => setSound(!save.sound);
$('#bSound').textContent = save.sound ? '🔊' : '🔇';
$('#bSound').title = save.sound ? '소리 끄기(배경음악·효과음)' : '소리 켜기(배경음악·효과음)';
$('#tJump').addEventListener('pointerdown', (e) => { e.preventDefault(); doJump(); });
$('#tRun').addEventListener('pointerdown', (e) => { e.preventDefault(); running = !running; $('#tRun').classList.toggle('on', running); });
$('#locToggle').onclick = () => { const o = $('#loc').classList.toggle('open'); $('#locToggle').textContent = o ? '접기' : '설명'; };

// ---------------------------------------------------------------- 동물 (animals.js)
// 기후대·대륙에 맞는 동물이 캐릭터 둘레에만 몇 마리씩 나타나요(멀어지면 사라져 늘 적게 그려요)
const animals = createAnimals({
  THREE, R, LOW, colored, merge, T, G, scene,
  groundH: (lat, lon) => meshH(lat, lon),
  // 걸어 다닐 수 있는 땅: 바다·해협·호수·강·랜드마크 마당·공항은 빼요
  landOK(d) {
    const la = dirLat(d), lo = dirLon(d);
    return KC[cell(la, lo)] > 0 && meshH(la, lo) > 0.05 && hDir(d) > 0.02 && !straitAt(la, lo, 0.05) && !lakeAt(la, lo) && !riverNear(la, lo, 0.05) && !lmNear(la, lo) && !coneBare(la, lo) && !apAt(d);
  },
  seaOK: (d) => hDir(d) < -0.4 && !straitAt(dirLat(d), dirLon(d), 0.3) && !apAt(d),
  nearSea(lat, lon) {   // 바닷가(약 1.2° 안에 바다)인지: 바다표범·북극곰은 바닷가에만
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; if (terrainH(lat + Math.sin(a) * 1.2, lon + (Math.cos(a) * 1.2) / Math.max(0.2, Math.cos(lat * DEG))) < -0.05) return true; }
    return false;
  },
  place(lat, lon) { const c = CT[cell(lat, lon)], name = c ? COUNTRIES[c - 1] : ''; return { code: climateAt(lat, lon), cont: continentOf(name, lat, lon), country: name }; }
});

// ---------------------------------------------------------------- 안내 NPC (npc.js)
const guide = createGuide({
  THREE, colored, merge, T, G, scene, npc: GUIDE_NPC,
  place(obj, lat, lon) { const d = placeOnGlobe(obj, lat, lon); obj.position.copy(d).multiplyScalar(R + meshH(lat, lon)); return d; },
  onTalk: () => sfx.open()
});
const GUIDE_GAP = 1.1; // 주인공이 NPC를 뚫고 지나가지 않게 두는 거리
function pushFromGuide() {
  if (P.dot(guide.dir) < Math.cos(GUIDE_GAP / R)) return;
  const away = tmpV.copy(P).addScaledVector(guide.dir, -P.dot(guide.dir));
  if (away.lengthSq() < 1e-12) away.copy(F).negate();
  P.copy(guide.dir).multiplyScalar(Math.cos(GUIDE_GAP / R)).addScaledVector(away.normalize(), Math.sin(GUIDE_GAP / R)).normalize();
  F.addScaledVector(P, -P.dot(F)).normalize();
}

// ---------------------------------------------------------------- 게임 루프
const clock = new THREE.Clock();
let tick = 0, lastHud = 0;
const frameUp = new THREE.Vector3(), basisX = new THREE.Vector3(), mtx = new THREE.Matrix4();
const tmpV3 = new THREE.Vector3(), tmpV4 = new THREE.Vector3();
let camAlt = alt, curSpd = 0;
// 캐릭터는 화면에 그려진 땅 면 높이를 그대로 따라 걸어요(뜨거나 묻혀 보이지 않게)
// 면이 이어진 값이라 갑자기 튀지 않고, 오르내림은 아래 높이 따라가기와 카메라가 부드럽게 해 줘요
function groundAt(p) { const g = apAt(p), h = meshH(dirLat(p), dirLon(p)); return g ? Math.max(h, g.userData.base + 0.07) : h; } // 공항 바닥 위는 그 높이로 걸어요
function step(dt) {
  if (flight) { if (!paused) flyStep(dt); return; }
  // 화면(카메라) 기준 이동: W 앞, S 뒤(카메라 쪽), A 왼쪽, D 오른쪽. 캐릭터는 가는 방향을 바라봐요
  let ix = 0, iy = 0, cyaw = 0;
  if (!paused && !globeView) {
    if (keys.KeyW || keys.ArrowUp) iy += 1;
    if (keys.KeyS || keys.ArrowDown) iy -= 1;
    if (keys.KeyA || keys.ArrowLeft) ix -= 1;
    if (keys.KeyD || keys.ArrowRight) ix += 1;
    if (keys.KeyQ) cyaw += 1;
    if (keys.KeyE) cyaw -= 1;
    if (joy.active) { ix += joy.x; iy -= joy.y; }
  }
  if (cyaw) camF.applyAxisAngle(P, cyaw * 1.3 * dt);
  const mag = Math.min(1, Math.hypot(ix, iy));
  const run = running || keys.ShiftLeft || keys.ShiftRight;
  if (mag > 0.08) {
    const camRight = tmpV4.crossVectors(camF, P);
    const D = tmpV3.copy(camF).multiplyScalar(iy).addScaledVector(camRight, ix);
    D.addScaledVector(P, -P.dot(D));
    if (D.lengthSq() > 1e-8) {
      D.normalize();
      const ang = Math.atan2(tmpV.crossVectors(F, D).dot(P), clamp(F.dot(D), -1, 1));
      turn(clamp(ang, -9 * dt, 9 * dt));
    }
  }
  const gRaw = hDir(P), inStrait = gRaw > -0.05 && !!straitAt(dirLat(P), dirLon(P));
  const onWater = (gRaw < -0.05 || inStrait) && !apAt(P); // 공항 섬(인천) 위는 걸어 다녀요
  mode = onWater ? 'boat' : 'walk';
  let speed = mode === 'boat' ? (run ? 9 : 6) : run ? 8 : 5; // 땅 달리기 9→8(살짝 느리게), 배 11/18→6/9
  if (mag > 0.08 && mode === 'walk') {
    const ahead = tmpV.copy(P).addScaledVector(F, 0.8 / R).normalize();
    const slope = (Math.max(0, hDir(ahead)) - Math.max(0, gRaw)) / 0.8;
    speed *= clamp(1 - Math.max(0, slope) * 0.5, 0.5, 1);
  }
  curSpd += ((mag > 0.08 ? mag : 0) * speed - curSpd) * Math.min(1, dt * 6);
  if (curSpd > 0.02) {
    const a = (curSpd * dt) / R;
    const np = tmpV.copy(P).multiplyScalar(Math.cos(a)).addScaledVector(F, Math.sin(a));
    F.multiplyScalar(Math.cos(a)).addScaledVector(P, -Math.sin(a));
    P.copy(np).normalize();
    F.addScaledVector(P, -P.dot(F)).normalize();
    pushFromGuide();
  } else curSpd = 0;
  // 높이: 땅을 부드럽게 따라가요
  const surface = inStrait ? Math.max(0, gRaw) + 0.14 : onWater ? 0.06 : groundAt(P);
  if (!grounded || vy > 0) {
    vy -= 16 * dt; alt += vy * dt;
    if (alt <= surface) { if (vy < -3 && onWater) sfx.splash(); alt = surface; vy = 0; grounded = true; }
  } else {
    const diff = surface - alt;
    if (diff < -0.7) { grounded = false; vy = 0; }
    else alt += diff * Math.min(1, dt * 10);
  }
  // 걷기 동작
  const moving = Math.abs(curSpd) > 0.3 && mode === 'walk';
  walkPhase += dt * Math.abs(curSpd) * (run ? 1.7 : 2.0);
  const amp = moving && grounded ? Math.min(1, Math.abs(curSpd) / 4) * 0.65 : 0;
  const sw = Math.sin(walkPhase) * amp;
  // 교복 학생은 가만히 서 있을 때 팔을 자연스럽게 내려요(예전 캐릭터의 '손을 주머니에 넣기'는 쓰지 않아요)
  holdK = 0;
  // 다리: 엉덩이에서 앞뒤로 흔들고, 앞으로 내딛는 동안 무릎을 굽혀 발을 들었다가 디딜 때 펴요. 발끝은 차고 나갈 때 살짝 들려요
  const cph = Math.cos(walkPhase), kA = amp * 1.35;
  legL.rotation.x = sw * 0.9; legR.rotation.x = -sw * 0.9;
  kneeL.rotation.x = Math.max(0, -cph) * kA + 0.05 * amp; kneeR.rotation.x = Math.max(0, cph) * kA + 0.05 * amp;
  shoeL.rotation.x = -(legL.rotation.x + kneeL.rotation.x) * 0.8; shoeR.rotation.x = -(legR.rotation.x + kneeR.rotation.x) * 0.8;
  body.rotation.y = sw * 0.12; body.rotation.z = Math.sin(walkPhase) * amp * 0.05; head.rotation.y = -sw * 0.08;
  const fk = 1 - holdK;
  armL.rotation.set(-sw * 0.8 * fk - 0.3 * holdK, 0, 0.18 * holdK); armR.rotation.set(sw * 0.8 * fk - 0.3 * holdK, 0, -0.18 * holdK);
  elbowL.rotation.set(-0.15 * fk - 1.0 * holdK - Math.max(0, -sw) * 0.3, 0, -1.05 * holdK); elbowR.rotation.set(-0.15 * fk - 1.0 * holdK - Math.max(0, sw) * 0.3, 0, 1.05 * holdK);
  handL.visible = handR.visible = holdK < 0.7;
  // 긴 뒷머리: 속도와 점프에 따라 뒤로 날리고, 걸음마다 통통 튀며 좌우로 출렁여요(스프링으로 부드럽게)
  const hairT = Math.abs(curSpd) * 0.03 + Math.abs(Math.sin(walkPhase)) * 0.1 * amp + (grounded ? 0 : Math.max(-0.05, Math.min(0.35, -vy * 0.05 + 0.08)));
  hairV += ((hairT - hairX) * 60 - hairV * 9) * Math.min(dt, 0.05); hairX += hairV * Math.min(dt, 0.05);
  hairBack.rotation.x = Math.max(-0.08, Math.min(0.5, hairX)); hairBack.rotation.z = Math.sin(walkPhase) * 0.06 * amp;
  // 머리 위 새싹: 뒷머리와 같은 스프링으로 뒤로 젖혀지고, 걸음마다 좌우로, 서 있을 땐 살랑살랑 흔들려요
  const still = 1 - Math.min(1, amp * 2);
  sprout.rotation.set(-Math.max(-0.1, Math.min(0.6, hairX)) * 1.2 + Math.sin(tick * 1.7) * 0.06 * still, 0, Math.sin(walkPhase) * 0.16 * amp + Math.sin(tick * 1.25) * 0.08 * still);
  body.position.y = moving && grounded ? Math.abs(Math.sin(walkPhase)) * 0.03 : 0;
  body.rotation.x += ((moving && run ? 0.14 : 0) - body.rotation.x) * Math.min(1, dt * 8);
  boat.visible = mode === 'boat';
  if (mode === 'boat') {
    const bob = Math.sin(tick * 2.6) * 0.03;
    boat.position.y = bob; body.position.y = 0.06 + bob; legL.rotation.x = legR.rotation.x = 0; kneeL.rotation.x = kneeR.rotation.x = 0;
    boat.rotation.z = Math.sin(tick * 2) * 0.04;
  }
  syncRig();
  basisX.crossVectors(P, F);
  mtx.makeBasis(basisX, P, F);
  player.quaternion.setFromRotationMatrix(mtx);
  player.position.copy(P).multiplyScalar(R + alt);
}
function updateCamera(dt) {
  let tPos, tLook, tUp;
  // 카메라 높이는 캐릭터보다 더 천천히 따라가서 오르내림이 덜 흔들려요
  camAlt += (alt - camAlt) * Math.min(1, dt * 2.5);
  if (globeView) {
    tPos = tmpV.copy(orbitDir).multiplyScalar(orbitDist); tLook = tmpV2.set(0, 0, 0); tUp = globeUp;
  } else {
    // 카메라는 화면을 끌 때(또는 Q·E)만 돌아요. 이동해도 방향을 유지해요
    camF.addScaledVector(P, -P.dot(camF));
    if (camF.lengthSq() < 1e-6) camF.copy(F); camF.normalize();
    const anchor = tmpV3.copy(P).multiplyScalar(R + camAlt);
    // 비행 중에는 카메라가 비행기 뒤를 따라가고, 높이 날수록 멀리서 보여 줘요
    if (flight) camF.lerp(F, 1 - Math.exp(-dt * 2.5)).normalize();
    const d = flight ? camDist * 1.1 + flight.hk * 0.7 : camDist;
    tPos = tmpV.copy(anchor).addScaledVector(P, Math.sin(camPitch) * d + 1.0).addScaledVector(camF, -Math.cos(camPitch) * d);
    const cr = tPos.length(), cd = tmpV4.copy(tPos).divideScalar(cr), minR = R + Math.max(0, hDir(cd)) + 1.0;
    if (cr < minR) tPos.multiplyScalar(minR / cr);
    // 캐릭터와 카메라 사이를 산이 가리면 카메라를 그만큼 위로 올려요
    const eye = tmpV2.copy(anchor).addScaledVector(P, 1.0), q = new THREE.Vector3();
    for (const f of [0.25, 0.5, 0.75]) {
      q.copy(eye).lerp(tPos, f); const qr = q.length(), need = R + Math.max(0, hDir(q.divideScalar(qr))) + 0.7;
      if (qr < need) tPos.addScaledVector(P, (need - qr) / f);
    }
    tLook = tmpV2.copy(anchor).addScaledVector(P, 1.0).addScaledVector(camF, 1.5);
    tUp = P;
  }
  const k = 1 - Math.exp(-dt * (globeView ? 3.5 : flight ? 14 : 5)); // 비행기는 빨라서 카메라가 바짝 따라가요
  camPos.lerp(tPos, k); camLook.lerp(tLook, 1 - Math.exp(-dt * (globeView ? 3.5 : flight ? 20 : 8))); camUp.lerp(tUp, k).normalize();
  camera.position.copy(camPos); camera.up.copy(camUp); camera.lookAt(camLook);
  globeFrame(dt);
  treeU.uCam.value.copy(camPos);
  if (globeView) treeU.uPly.value.copy(camPos); else treeU.uPly.value.copy(player.position).addScaledVector(P, 0.7);
  // 햇빛은 화면 왼쪽 위 뒤편에서 비춰 그림자가 오른쪽 앞으로 생겨요
  camera.updateMatrixWorld();
  const camR = tmpV.setFromMatrixColumn(camera.matrixWorld, 0), camU = tmpV2.setFromMatrixColumn(camera.matrixWorld, 1), camB = tmpV4.setFromMatrixColumn(camera.matrixWorld, 2);
  const target = globeView ? camLook : player.position;
  sun.target.position.copy(target);
  // 계절: 한낮의 해 높이(위도와 태양 적위로 계산)에 맞춰 햇빛 각도·밝기를 바꿔요. 겨울엔 해가 낮아 그림자가 길어요
  const sl = seasonLight();
  const el = clamp(sl.noon, 8, 72) * DEG, hk = (69.6 * Math.cos(el)) / 43.9;
  sun.position.copy(target).addScaledVector(camU, 69.6 * Math.sin(el)).addScaledVector(camR, -32 * hk).addScaledVector(camB, 30 * hk);
  // 지구본 보기: 해는 화면 왼쪽(서쪽) 위에서 비추고, 그 반대쪽이 밤이에요
  nightMesh.visible = globeView;
  if (globeView) {
    const sd = nightU.uSun.value.copy(camPos).normalize(), ax = tmpV3.copy(camUp).addScaledVector(sd, -camUp.dot(sd)).normalize();
    sd.applyAxisAngle(ax, -70 * DEG);   // 화면 기준 왼쪽으로 70° 돌리기(오른쪽 약 1/3이 밤)
    const lon = Math.atan2(sd.x, sd.z), dc = seaU.uDec.value * DEG;
    sd.set(Math.cos(dc) * Math.sin(lon), Math.sin(dc), Math.cos(dc) * Math.cos(lon));
  }
}
// ---- 발밑의 풀·꽃·자갈: 캐릭터 둘레에만 심고, 걸어가면 앞쪽에 새로 심어요. 종류와 빛깔은 그곳의 기후·계절·땅색을 따라요
const tufts = (() => {
  const RAD = LOW ? 9 : 13, STEP = 0.17, MAX = LOW ? 500 : 1100;
  const bend = (g) => { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * 0.25, 0.95, n.getZ(i) * 0.25); return g; };
  const blades = (n, h, w, sp) => bend(merge(Array.from({ length: n }, (_, i) => { const a = i * 2.4, k = 0.75 + 0.25 * hash(i, 5);
    return colored(T(T(G.cone(w, h * k, 4), 0, (h * k) / 2, 0, 1, 1, 0.45), Math.cos(a) * sp, 0, Math.sin(a) * sp, 1, 1, 1, -a, 0, -0.35), i % 2 ? '#ffffff' : '#dcdcdc'); })));
  const petal = Array.from({ length: 5 }, (_, i) => colored(T(G.ball(0.034, 0), Math.cos(i * 1.2566) * 0.042, 0.2, Math.sin(i * 1.2566) * 0.042, 1, 0.5, 1), '#ffffff'));
  const GEO = { grass: blades(6, 0.2, 0.034, 0.045), tall: blades(7, 0.34, 0.026, 0.05),
    flower: bend(merge([...petal, colored(T(G.ball(0.026, 1), 0, 0.212, 0), '#ffd84a'), colored(T(G.cyl(0.008, 0.01, 0.2, 4), 0, 0.1, 0), '#4f8f3a')])),
    pebble: merge([colored(T(G.ball(0.07, 1), 0, 0.015, 0, 1.2, 0.6, 1), '#ffffff'), colored(T(G.ball(0.04, 1), 0.1, 0.01, 0.04, 1, 0.6, 1), '#e6e6e6')]) };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), ms = {};
  mat.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, treeU, { uTime: waterU }); sh.vertexShader = 'uniform vec3 uPly; uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    vec3 org = instanceMatrix[3].xyz;
    transformed *= 1. - smoothstep(${(RAD * 0.7).toFixed(1)}, ${RAD.toFixed(1)}, distance(org, uPly));   // 가장자리에서는 작아져서 갑자기 나타나지 않아요
    transformed.x += sin(uTime * 1.6 + org.x * 1.3 + org.z) * .12 * position.y;`); };
  for (const k in GEO) { const im = ms[k] = new THREE.InstancedMesh(GEO[k], mat, MAX); im.setColorAt(0, new THREE.Color()); im.count = 0; im.frustumCulled = false; im.receiveShadow = true; scene.add(im); }
  const SPEC = { Af: [['grass', 0.6]], Am: [['grass', 0.6]], Aw: [['tall', 0.55], ['grass', 0.1]], BS: [['tall', 0.3], ['pebble', 0.06]], BW: [['pebble', 0.09]], Cs: [['tall', 0.18], ['grass', 0.25]], ET: [['grass', 0.22], ['pebble', 0.12]], EF: [], H: [['grass', 0.25], ['pebble', 0.1]] };
  const FL = ['#ffffff', '#ffe27a', '#ffb3c7', '#c9b6f2'];
  const last = new THREE.Vector3(), d = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m = new THREE.Matrix4(), sc = new THREE.Vector3(), c = new THREE.Color(); let mon = -1;
  function plant() {
    last.copy(player.position); mon = Math.round(SEA.m * 4); const n = {}; for (const k in ms) n[k] = 0;
    const la0 = dirLat(P), lo0 = dirLon(P), rd = RAD / (R * DEG);
    for (let j = Math.ceil((la0 - rd) / STEP); j <= (la0 + rd) / STEP; j++) {
      const cl = Math.cos(j * STEP * DEG); if (cl < 0.05) continue;
      const N = Math.round(360 / (STEP / cl)), sl = 360 / N, w = rd / cl;
      for (let ii = Math.ceil((lo0 - w) / sl); ii <= (lo0 + w) / sl; ii++) {
        const i = ((ii % N) + N) % N, h1 = hash(i, j * 3 + 1), la = (j + hash(i * 3 + 1, j) - 0.5) * STEP; let lo = (i + hash(i, j * 5 + 2) - 0.5) * sl; if (lo > 180) lo -= 360;
        const dl = Math.abs(lo - lo0); if (Math.hypot(la - la0, Math.min(dl, 360 - dl) * cl) > rd) continue;
        const ci = cell(la, lo); if (!KC[ci] || ELEV[ci] > 185) continue;
        const code = climateAt(la, lo), sp = SPEC[code] || [['grass', 0.42]]; let pick = h1, type = null;
        for (const [t, w2] of sp) if ((pick -= w2) < 0) { type = t; break; }
        if (!type) continue;
        const s = seaAt(la, lo); if (s.snow > 0.35) continue;
        const patch = vnoise(la * 1.6 + 40, lo * cl * 1.6 + 80); if (type !== 'pebble' && patch < 0.36) continue;   // 풀은 무리 지어 자라요
        if (lmNear(la, lo) || riverNear(la, lo, 0.09) || straitAt(la, lo, 0.06) || coneBare(la, lo)) continue;
        if (hawaiiH(la, lo) > 0 || jejuH(la, lo) > 0) continue;   // 작게 줄인 섬 모형에서는 풀이 나무만큼 커 보여요
        const hh = meshH(la, lo); if (hh < 0.16) continue;
        const k = hash(i * 7, j * 11), lc = lcColor(ci);
        const warm = code[0] === 'C' && code !== 'Cs' ? hemiSeason(la >= 0) === '봄' && fourSeasons(la, code) : (code[0] === 'D' || code === 'ET') && s.snow < 0.05 && coldPhase(la, SEA.m) < -0.4;
        if (type === 'grass' && warm && k < 0.2) type = 'flower';
        if (n[type] >= MAX) continue;
        if (type === 'flower') c.set(FL[Math.floor(k * 20)]);
        else {
          c.setRGB(lc[0] / 255, lc[1] / 255, lc[2] / 255, THREE.SRGBColorSpace);
          if (type === 'pebble') c.lerp(q3.set(code === 'BW' ? '#c98f5c' : '#b9b7b0'), 0.75).multiplyScalar(0.85 + k * 0.3);
          else { const dry = (code === 'Aw' || code === 'BS' || code === 'Cs') ? (isWet(la, lo, monIdx()) ? 0.15 : 0.9) : s.aut * 0.6; c.lerp(q3.set('#6fae3a'), 0.55).lerp(q3.set('#d3b25e'), dry).multiplyScalar(0.95 + k * 0.35); }
        }
        llDir(la, lo, d); q.setFromUnitVectors(up, d).multiply(q2.setFromAxisAngle(up, k * 6.28)); sc.setScalar((0.75 + 0.6 * h1 / 0.6) * (code[0] === 'A' && type === 'grass' ? 1.25 : 1));
        const im = ms[type]; im.setMatrixAt(n[type], m.compose(d.multiplyScalar(R + hh - 0.02), q, sc)); im.setColorAt(n[type]++, c);
      }
    }
    for (const k in ms) { ms[k].count = n[k]; ms[k].instanceMatrix.needsUpdate = ms[k].instanceColor.needsUpdate = true; }
  }
  const q3 = new THREE.Color();
  return { update(show) { for (const k in ms) ms[k].visible = show; if (show && (last.distanceToSquared(player.position) > 2.2 || mon !== Math.round(SEA.m * 4))) plant(); } };
})();
function updateWorld(dt) {
  tufts.update(!globeView && !flight);
  tick += dt;
  waterU.value = tick;
  updateSeason(dt);
  clouds.rotation.y += dt * 0.004;
  for (const f of anims) f(tick);
  for (const g of cardObjs) g.visible = !globeView && !save.cards[g.userData.c.id]; // 지구본 보기에선 못 찾은 카드의 빛기둥을 숨겨요
  updateCards(tick); updateBursts(dt); updateGlobePins(); updateQMarks(tick);
  const camDistC = camera.position.length();
  animals.update(dt, tick, { P, ply: player.position, camF, cam: camera, boat: mode === 'boat', hidden: globeView || !!flight || camDistC > R + 45, clear: !!flight });
  const farView = globeView || camDistC > R + 45;
  guide.update(dt, tick, { ply: player.position, cam: camera, hidden: farView || !!flight, busy: paused });
  // 랜드마크는 발견한 뒤에만 보여요. 처음 발견하면 땅에서 솟아오르듯 커지며 나타나요
  for (const lg of lmGroups) {
    lg.visible = !globeView && !!save.lms[lg.userData.lm.id] && lg.position.distanceTo(player.position) < 110;
    if (lg.userData.pop != null) {
      const k = Math.min(1, (lg.userData.pop += dt) / 0.9), e = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2); // 살짝 튀어 오르는 곡선
      lg.scale.setScalar(Math.max(0.001, e));
      if (k >= 1) { lg.scale.setScalar(1); lg.userData.pop = null; }
    }
  }
  for (const g of apGroups) g.visible = !globeView && g.position.distanceTo(player.position) < 110;
  for (const tg of geoTags) { const dd = tg.parent.position.distanceTo(player.position); tg.visible = !farView && dd < 45 && dd > 5; }
  // 멀리서 볼 때는 작은 나무를 그리지 않아 가볍게 해요
  const treesOff = globeView || camDistC > R + 80, hor = horizonOf(camDistC);
  for (const t of treeMeshes) t.visible = !treesOff && inHorizon(t.boundingSphere, hor);
  updateNearTrees(!treesOff && camDistC < R + 45);
  for (const t of tiles) t.visible = inHorizon(t.geometry.boundingSphere, hor);
  // 날씨가 짙을수록 안개가 가까워지고 화면 색감이 바뀌어요
  const wp = WX[wKind] || WX.none, wa = clamp(wAmt, 0, 1) * (wp.ta > 0 ? 1 : 0) * (fx.weather && !flight ? 1 : 0); // 비행 중엔 구름 위라 날씨 안개가 없어요
  const hz = fx.haze ? 0.55 : 1, baseNear = (30 + camDist * 1.6) * hz, baseFar = (120 + camDist * 3.5) * hz;
  scene.fog.near = farView ? 1e5 : baseNear + (wp.near + camDist * 0.6 - baseNear) * wa;
  scene.fog.far = farView ? 2e5 : baseFar + (wp.far + camDist * 1.5 - baseFar) * wa;
  scene.fog.color.copy(FOG_BASE).lerp(FOG_W.set(wp.fog), wa);
  $('#wx').style.opacity = globeView || flight ? 0 : (wp.ta * wa).toFixed(3);
  marker.visible = globeView || camDistC > R + 60;
  if (marker.visible) { marker.position.copy(P).multiplyScalar(R + Math.max(0, hDir(P)) + 1); marker.quaternion.setFromUnitVectors(UP, P); marker.scale.setScalar(Math.max(0.5, camDistC / 300)); /* 멀리서도 화면에서 적당한 크기 */ }
  if (pin.visible) pin.scale.setScalar(globeView ? 2.2 : 1.6);
  // 날씨
  wAmt += (wTarget - wAmt) * Math.min(1, dt * 1.5);
  wMat.opacity = Math.min(0.9, wAmt * 1.2) * (WX[wKind] || WX.none).op * (globeView || flight || !fx.weather ? 0 : 1);
  weather.position.copy(player.position); weather.quaternion.copy(player.quaternion);
  const fall = (WX[wKind] || WX.none).fall, drift = (WX[wKind] || WX.none).drift;
  const visN = Math.floor(WEATHER_N * clamp(wAmt, 0, 1));
  wGeo.setDrawRange(0, visN);
  for (let i = 0; i < visN; i++) {
    let y = wPos[i * 3 + 1] - fall * dt * (0.7 + (i % 5) * 0.1);
    let x = wPos[i * 3] + drift * dt * (0.6 + (i % 3) * 0.2) + (wKind === 'snow' ? Math.sin(tick * 1.5 + i) * dt * 0.8 : 0);
    if (y < -1) y += 13; if (x > 13) x -= 26;
    wPos[i * 3 + 1] = y; wPos[i * 3] = x;
  }
  wGeo.attributes.position.needsUpdate = true;
}
let lastFrame = 0;
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, clock.getDelta());
  if (zoomHold) {
    // 화면이 느려도 누른 시간만큼 움직이도록 실제 시간을 써요
    const now2 = performance.now(), rdt = Math.min(0.5, (now2 - (zoomHoldLast || now2)) / 1000); zoomHoldLast = now2;
    zoomHoldT += rdt; if (zoomHoldT > 0.25) zoomSmooth(zoomHold, rdt);
  } else zoomHoldLast = 0;
  step(dt);
  updateCamera(dt);
  updateWorld(dt);
  const now = performance.now();
  if (now - lastHud > 140 && !$('#hud').hidden) {
    lastHud = now; updateHere(); if (!flight) { checkArrival(); checkDiscover(); checkAirport(); } updateArrow(); drawMini();
    saveTimer += 1;
    if (saveTimer > 20 && !flight) { saveTimer = 0; save.pos = { p: P.toArray(), f: F.toArray() }; persist(); }
  }
  else if (flight && !$('#hud').hidden) drawMini(); // 비행 중엔 경로 점선이 부드럽게 흐르도록 매 프레임 그려요
  measureFps((now - (lastFrame || now)) / 1000); lastFrame = now;
  post.render(camera.position.distanceTo(player.position), !globeView && camera.position.length() < R + 45);
}

// ---------------------------------------------------------------- 화면 효과 (아늑한 그림체)
// 효과마다 켜고 끌 수 있어요(✨ 버튼). 느린 기기에서는 무거운 효과를 기본으로 꺼 둬요.
const FX_LIST = [
  ['grade', '따뜻한 색감', '색이 조금 진하고 따뜻해지고, 화면 가장자리가 살짝 어두워져요.', 0],
  ['dof', '배경 흐림', '캐릭터 주변만 또렷하고 먼 곳은 흐려져 미니어처처럼 보여요.', 1],
  ['haze', '먼 곳 안개', '멀리 있는 땅이 뿌옇게 가라앉아 깊이감이 생겨요.', 0],
  ['weather', '날씨 (비·눈·모래바람·안개)', '지역의 기후에 맞는 날씨를 보여 줘요.', 0],
];
const fxDefault = () => ({ grade: true, dof: !LOW, haze: true, weather: true });
const FXQ = new URLSearchParams(location.hash.slice(1)).get('fx'); // 비교 사진용: #fx=none 또는 #fx=dof,grade
const fx = FXQ != null ? Object.fromEntries(FX_LIST.map(([k]) => [k, FXQ === 'all' || FXQ.split(',').includes(k)]))
  : Object.assign(fxDefault(), save.fx || {}); delete fx.ao; delete fx.bloom; delete fx.tex;

// 화면 후처리: 장면을 한 번 그린 뒤 배경 흐림·색감을 한 번에 더해요
const post = (() => {
  const gl2 = renderer.capabilities.isWebGL2;
  const type = gl2 ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const sceneRT = new THREE.WebGLRenderTarget(1, 1, { type, samples: gl2 && !LOW ? 4 : 0 });
  sceneRT.depthTexture = new THREE.DepthTexture(1, 1);
  const mk = () => new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const blurA = mk(), blurB = mk();
  // 이름표: 장면과 같은 깊이 정보를 써서 산 뒤에 있으면 가려지지만, 흐림·색감은 받지 않아요
  const tagRT = new THREE.WebGLRenderTarget(1, 1, { type }); tagRT.depthTexture = sceneRT.depthTexture;
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
  const quadScene = new THREE.Scene(); quadScene.add(quad);
  const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const sm = (fs, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  // 4칸 평균으로 줄이기
  const down = sm(`uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
    void main(){ gl_FragColor = .25 * (texture2D(t, vUv + px * vec2(-1., -1.)) + texture2D(t, vUv + px * vec2(1., -1.)) + texture2D(t, vUv + px * vec2(-1., 1.)) + texture2D(t, vUv + px * vec2(1., 1.))); }`, { t: { value: null }, px: { value: new THREE.Vector2() } });
  const blur = sm(`uniform sampler2D t; uniform vec2 dir; varying vec2 vUv;
    void main(){ vec4 c = texture2D(t, vUv) * .2270270;
      c += (texture2D(t, vUv + dir * 1.3846153) + texture2D(t, vUv - dir * 1.3846153)) * .3162162;
      c += (texture2D(t, vUv + dir * 3.2307692) + texture2D(t, vUv - dir * 3.2307692)) * .0702703;
      gl_FragColor = c; }`, { t: { value: null }, dir: { value: new THREE.Vector2() } });
  const comp = sm(`#include <packing>
    uniform sampler2D tScene, tDepth, tBlur, tTag; uniform vec2 res; uniform float cNear, cFar, focus, uDof, uGrade;
    varying vec2 vUv;
    float vz(vec2 uv){ return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, cNear, cFar); }
    void main(){
      vec4 c = texture2D(tScene, vUv);
      float z = vz(vUv), coc = 0.;
    #ifdef DOF
      coc = smoothstep(.3, 1.3, abs(z - focus) / focus) * .85 * uDof;
      c = mix(c, texture2D(tBlur, vUv), coc);
    #endif
    #ifdef GRADE
      if (c.a > .001) {
        // 장면은 1보다 밝은 값도 담아요(반짝이는 금속). S자 곡선은 1을 넘으면 음수가 되어 검푸른 점이 생기니 먼저 0~1로 잘라요
        vec3 col = clamp(c.rgb / c.a, 0., 1.); float l = dot(col, vec3(.2126, .7152, .0722));
        col = mix(vec3(l), col, 1. + .18 * uGrade) * mix(vec3(1.), vec3(1.05, 1.0, .9), uGrade);
        col = mix(col, col * col * (3. - 2. * col), .25 * uGrade);
        c.rgb = col * c.a;
      }
    #endif
      vec4 tg = texture2D(tTag, vUv); c = c * (1. - tg.a) + tg;
      gl_FragColor = c;
      #include <colorspace_fragment>
    }`, { tScene: { value: sceneRT.texture }, tDepth: { value: sceneRT.depthTexture }, tBlur: { value: blurB.texture }, tTag: { value: tagRT.texture },
    res: { value: new THREE.Vector2() }, cNear: { value: 0 }, cFar: { value: 0 }, focus: { value: 10 },
    uDof: { value: 1 }, uGrade: { value: 1 } });
  const size = new THREE.Vector2();
  function pass(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quadScene, quadCam); }
  function resize() {
    renderer.getDrawingBufferSize(size);
    const w = size.x, h = size.y, hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    if (sceneRT.width !== w || sceneRT.height !== h) { sceneRT.setSize(w, h); tagRT.setSize(w, h); }
    if (blurA.width !== hw || blurA.height !== hh) { blurA.setSize(hw, hh); blurB.setSize(hw, hh); }
    comp.uniforms.res.value.set(w, h);
  }
  const blur2 = (a, b, iters) => {
    for (let i = 0; i < iters; i++) {
      blur.uniforms.t.value = a.texture; blur.uniforms.dir.value.set((1 + i) / a.width, 0); pass(blur, b);
      blur.uniforms.t.value = b.texture; blur.uniforms.dir.value.set(0, (1 + i) / a.height); pass(blur, a);
    }
  };
  let key = '';
  function render(focusDist, dofOn) {
    const useDof = fx.dof && dofOn, useGrade = fx.grade;
    if (!useDof && !useGrade) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
    resize();
    const k = [useDof, useGrade].join();
    if (k !== key) { key = k; comp.defines = {}; if (useDof) comp.defines.DOF = 1; if (useGrade) comp.defines.GRADE = 1; comp.needsUpdate = true; }
    camera.layers.set(0); renderer.setRenderTarget(sceneRT); renderer.render(scene, camera);
    const ac = renderer.autoClear; camera.layers.set(1); renderer.autoClear = false;
    renderer.setRenderTarget(tagRT); renderer.clear(true, false, false); renderer.render(scene, camera);
    renderer.autoClear = ac; camera.layers.enable(0);
    if (useDof) {
      down.uniforms.t.value = sceneRT.texture; down.uniforms.px.value.set(0.5 / sceneRT.width, 0.5 / sceneRT.height); pass(down, blurA);
      blur2(blurA, blurB, 2); // 결과는 blurA
      comp.uniforms.tBlur.value = blurA.texture;
    }
    const u = comp.uniforms;
    u.cNear.value = camera.near; u.cFar.value = camera.far; u.focus.value = Math.max(1, focusDist);
    pass(comp, null);
  }
  return { render };
})();

// 화면 가장자리를 살짝 어둡게(따뜻한 색감에 포함)
const vig = document.createElement('div');
vig.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:1;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 55%,rgba(40,20,10,.28) 100%);transition:opacity .3s';
canvas.after(vig);

function applyFx() {
  vig.style.opacity = fx.grade ? 1 : 0;
}
applyFx();

// 화면 속도 재기: 무거운 효과를 켠 채 너무 느리면 하나씩 꺼요(직접 고른 설정은 그대로 둬요)
const fps = { n: 0, t: 0, v: 60, slow: 0 };
function measureFps(rdt) {
  fps.n++; fps.t += rdt;
  if (fps.t < 2) return;
  fps.v = fps.n / fps.t; fps.n = 0; fps.t = 0;
  if ($('#fxPanel') && !$('#fxPanel').hidden) $('#fxFps').textContent = Math.round(fps.v);
  if (FXQ != null || save.fxManual || paused || $('#hud').hidden) { fps.slow = 0; return; }
  fps.slow = fps.v < 26 ? fps.slow + 1 : 0;
  if (fps.slow >= 2) { // 2초씩 두 번 연달아 느릴 때만
    fps.slow = 0;
    const off = ['dof'].find((k) => fx[k]);
    if (off) {
      fx[off] = false; save.fx = { ...fx }; persist(); applyFx();
      toast(`화면이 느려서 <b>${FX_LIST.find((x) => x[0] === off)[1]}</b> 효과를 껐어요`, '✨ 화면 효과 버튼에서 다시 켤 수 있어요');
    }
  }
}

function openFx() {
  paused = true;
  const rows = FX_LIST.map(([k, n, d, heavy]) => `<label class="fxrow"><input type="checkbox" data-fx="${k}" ${fx[k] ? 'checked' : ''}><span><b>${n}</b>${heavy ? ' <small class="heavy">무거움</small>' : ''}<br><small>${d}</small></span></label>`).join('');
  $('#fxSheet').innerHTML = `<button class="btn close" data-close aria-label="닫기">✕</button><h2>✨ 화면 효과</h2>
    <p>효과를 켜면 더 아늑하고 입체적으로 보이지만, 기기가 느려질 수 있어요. <b>무거움</b> 표시가 있는 효과부터 꺼 보세요.</p>
    <div class="fxlist">${rows}</div>
    <div class="note">지금 화면 속도: 1초에 약 <b id="fxFps">${Math.round(fps.v)}</b>장 (30장 이상이면 부드러워요)</div>
    <div class="actions"><button class="btn" data-preset="all">모두 켜기</button><button class="btn" data-preset="light">가볍게</button><button class="btn" data-preset="none">모두 끄기</button></div>`;
  $('#fxPanel').hidden = false;
}
function setFx(next) { Object.assign(fx, next); save.fx = { ...fx }; save.fxManual = true; persist(); applyFx(); }
$('#fxPanel').addEventListener('change', (e) => { const k = e.target.dataset && e.target.dataset.fx; if (k) setFx({ [k]: e.target.checked }); });
$('#fxPanel').addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (e.target === $('#fxPanel') || (t && t.hasAttribute('data-close'))) { $('#fxPanel').hidden = true; paused = false; canvas.focus({ preventScroll: true }); return; }
  if (t && t.dataset.preset) {
    const p = t.dataset.preset, all = (v) => Object.fromEntries(FX_LIST.map(([k]) => [k, v]));
    setFx(p === 'all' ? all(true) : p === 'none' ? all(false) : { ...all(false), grade: true, haze: true, weather: true });
    openFx();
  }
});
$('#bFx').onclick = () => openFx();

// ---------------------------------------------------------------- 시작
camPos.copy(P).multiplyScalar(R + 60); camLook.copy(P).multiplyScalar(R); camUp.copy(F);
renderMission();
$('#loading').hidden = true;
$('#start').hidden = false;
const hasProgress = !!save.pos;
makeShoreTex();
if (hasProgress) { $('#bStart').textContent = '이어서 탐험하기'; $('#bReset').hidden = false; }
if (IS_TOUCH) { $('#keysDesk').hidden = true; $('#keysTouch').hidden = false; }
$('#bHow').onclick = () => { $('#how').hidden = false; $('#bHowClose').focus(); };
$('#bHowClose').onclick = () => { $('#how').hidden = true; $('#bHow').focus(); };
$('#how').onclick = (e) => { if (e.target.id === 'how') $('#how').hidden = true; };
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#how').hidden) { $('#how').hidden = true; $('#bHow').focus(); } });
$('#bReset').onclick = () => { if (confirm('처음 위치(포항)에서 다시 시작할까요?')) { save = blankSave(); persist(); location.reload(); } };
// 가로 화면: 시작하면 전체 화면으로 바꾸고 가로로 고정해요.
// 아이폰 사파리처럼 고정이 안 되는 브라우저는 세로일 때 안내를 띄우고 잠시 멈춰요.
let started = false, rotatePaused = false;
function goLandscape() {
  if (!IS_TOUCH) return;
  const lock = () => { try { const pr = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); if (pr && pr.catch) pr.catch(() => {}); } catch (e) {} };
  try {
    const el = document.documentElement, fs = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!(document.fullscreenElement || document.webkitFullscreenElement) && fs) {
      const pr = fs.call(el, { navigationUI: 'hide' });
      if (pr && pr.then) pr.then(lock, lock); else lock();
    } else lock();
  } catch (e) { lock(); }
}
function checkOrient() {
  const need = started && IS_TOUCH && matchMedia('(orientation: portrait)').matches;
  $('#rotate').hidden = !need;
  if (need && !rotatePaused) { rotatePaused = true; paused = true; for (const k in keys) keys[k] = false; joy.active = false; joy.x = joy.y = 0; $('#knob').style.transform = ''; }
  else if (!need && rotatePaused) { rotatePaused = false; if ($('#book').hidden) paused = false; }
}
addEventListener('resize', checkOrient);

// ---------------------------------------------------------------- 지구본 보기: 계절 창이 열리면 지구를 비켜 보여 주기
// 계절 창이 오른쪽을 차지하면 지구를 남는 자리(창 왼쪽, 안내창 아래) 가운데로 옮기고, 모자라면 조금 작게 보여 줘요.
// 카메라 투영 중심만 옮기는 방식이라 지구 누르기·핀 위치도 그대로 맞아요.
const gShift = { x: 0, y: 0, z: 1 };
function globeFrame(dt) {
  let tx = 0, ty = 0, tz = 1;
  const sea = $('#seaPanel');
  if (globeView && !sea.hidden && !$('#hud').hidden) {
    const W = innerWidth, H = innerHeight, sr = sea.getBoundingClientRect(), lr = $('#loc').getBoundingClientRect();
    if (sr.width > 0 && sr.left > W * 0.3) {
      const fl = 8, fr = sr.left - 8, ft = Math.min(lr.bottom + 6, H * 0.3), fb = H - 8;
      const cx = (fl + fr) / 2, cy = (ft + fb) / 2;
      // 처음 거리(R*2.9)에서 보이는 지구 반지름(빛무리 포함)이 남는 자리에 들어가도록
      const r0 = (H / 2) * Math.tan(Math.asin(R * 1.06 / (R * 2.9))) / Math.tan(camera.fov * DEG / 2);
      tz = clamp(Math.min(fr - fl, fb - ft) / 2 / r0, 0.55, 1);
      tx = W / 2 - cx; ty = H / 2 - cy;
    }
  }
  const k = 1 - Math.exp(-dt * (globeView ? 6 : 30));
  gShift.x += (tx - gShift.x) * k; gShift.y += (ty - gShift.y) * k; gShift.z += (tz - gShift.z) * k;
  const off = Math.abs(gShift.x) > 0.5 || Math.abs(gShift.y) > 0.5 || Math.abs(gShift.z - 1) > 0.002;
  if (!off) { gShift.x = gShift.y = 0; gShift.z = 1; }
  if (off) camera.setViewOffset(innerWidth, innerHeight, gShift.x, gShift.y, innerWidth, innerHeight);
  else if (camera.view && camera.view.enabled) camera.clearViewOffset();
  if (camera.zoom !== gShift.z || off) { camera.zoom = gShift.z; camera.updateProjectionMatrix(); }
}

// ---------------------------------------------------------------- 화면 배치(겹침 막기)
// 위치 안내창(왼쪽 위)과 버튼 줄(오른쪽 위)은 버튼 수·글자 길이·화면 크기에 따라 폭이 달라져요.
// 실제 크기를 재서 안내창 폭을 남는 자리만큼으로 줄이고, 그래도 좁으면 버튼을 두 줄로 접어요.
// 터치 화면의 작은 지도, 알림, 계절 창도 버튼·아래쪽 조작 버튼과 겹치지 않게 자리를 잡아요.
let hudLayoutQueued = false;
function layoutHud() {
  if (hudLayoutQueued) return;
  hudLayoutQueued = true;
  requestAnimationFrame(() => { hudLayoutQueued = false; doLayoutHud(); });
}
function doLayoutHud() {
  const hud = $('#hud'); if (hud.hidden) return;
  const loc = $('#loc'), bar = $('#topbar'), tools = $('#tools'), sea = $('#seaPanel');
  const W = innerWidth, H = innerHeight, GAP = 10;
  const rect = (el) => el.getBoundingClientRect();
  const shown = (el) => { if (!el || el.hidden) return false; const r = rect(el); return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none'; };
  loc.style.width = ''; tools.style.maxWidth = ''; bar.style.top = '';
  const stacked = matchMedia('(max-width:640px) and (orientation:portrait)').matches;
  if (stacked) {
    // 세로로 좁은 화면: 버튼 줄을 안내창 바로 아래에 놓아요
    bar.style.top = Math.round(rect(loc).bottom + 8) + 'px';
  } else {
    const L = rect(loc).left, barR = rect(bar).right;
    const minLoc = W < 700 ? 240 : W < 1000 ? 330 : 400;
    let toolsL = rect(tools).left;
    if (toolsL - GAP - L < minLoc) {
      // 안내창 자리가 너무 좁으면 버튼을 여러 줄로 접어요
      tools.style.maxWidth = Math.max(120, barR - L - GAP - minLoc) + 'px';
      toolsL = rect(tools).left;
    }
    let right = toolsL;
    // 계절 창이 열려 있으면 안내창이 그 창 밑으로 들어가지 않게 창 왼쪽까지만
    if (!sea.hidden) { const sl = rect(sea).left; if (sl - GAP - L >= minLoc) right = Math.min(right, sl); }
    loc.style.width = Math.round(Math.max(160, Math.min(860, right - GAP - L))) + 'px';
  }
  const top = Math.max(rect(loc).bottom, rect(tools).bottom);
  // 알림은 안내창·버튼 아래로
  $('#toasts').style.top = Math.round(top + 8) + 'px';
  // 터치 화면의 작은 지도는 버튼 줄 바로 아래(오른쪽 위)
  if (document.body.classList.contains('touch')) $('#miniWrap').style.top = Math.round(rect(tools).bottom + 8) + 'px';
  // 계절 창: 아래쪽 조작 버튼·자유 탐험 표시·안내 글자에 닿기 전까지만 키우고, 넘치면 창 안에서 스크롤
  document.body.classList.remove('hintUnder');
  sea.style.maxHeight = ''; sea.style.marginTop = '';
  if (!sea.hidden) {
    // 그래도 안내창과 겹치면 계절 창을 안내창 아래로 내려요
    const lr = rect(loc), sr0 = rect(sea);
    if (lr.right > sr0.left && lr.bottom + 8 > sr0.top) sea.style.marginTop = Math.ceil(lr.bottom + 8 - sr0.top) + 'px';
    const fit = () => {
      const sr = rect(sea); let lim = H - 10;
      for (const id of ['#touch', '#mission', '#zoom', '#hint']) {
        const el = $(id); if (!shown(el) || (id === '#hint' && !el.textContent)) continue;
        const r = rect(el);
        if (r.left < sr.right && r.right > sr.left && r.top > sr.top) lim = Math.min(lim, r.top - 8);
      }
      return Math.floor(lim - sr.top);
    };
    let mh = fit();
    // 안내 글자 때문에 창이 너무 작아지면 계절 창이 열린 동안만 안내 글자를 숨겨요
    if (mh < 240 && $('#hint').textContent) { document.body.classList.add('hintUnder'); mh = fit(); }
    sea.style.maxHeight = Math.max(120, mh) + 'px';
  }
}
addEventListener('resize', layoutHud);
if (window.ResizeObserver) { const ro = new ResizeObserver(doLayoutHud); for (const id of ['#loc', '#tools', '#mission', '#touch', '#hint', '#seaPanel']) ro.observe($(id)); }
addEventListener('orientationchange', () => setTimeout(checkOrient, 150));
canvas.addEventListener('pointerdown', () => { if (started && IS_TOUCH && !(document.fullscreenElement || document.webkitFullscreenElement)) goLandscape(); });
$('#bStart').onclick = () => {
  goLandscape(); started = true;
  $('#start').hidden = true; $('#hud').hidden = false; paused = false; document.body.classList.add('playing'); layoutHud();
  checkOrient();
  canvas.focus({ preventScroll: true });
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (save.sound) actx.resume(); } catch (e) {}
  updateHere(); startMusic();
  if (hasProgress) toast('다시 만나서 반가워요! 🧭', IS_TOUCH ? '왼쪽 아래를 눌러 움직여요' : 'W·A·S·D 또는 방향키로 움직여요');
  else startFromMyLocation();
};
// 접속한 곳(기기 위치)에서 출발하기. 위치는 이 브라우저 안에서만 쓰고 어디에도 보내지 않아요
function placeAt(lat, lon) {
  llDir(lat, lon, P); F.set(0, 1, 0).addScaledVector(P, -P.y); if (F.lengthSq() < 1e-6) F.set(1, 0, 0); F.normalize();
  alt = Math.max(0, hDir(P)); vy = 0; camAlt = alt; camF.copy(F);
  player.position.copy(P).multiplyScalar(R + alt);
  camPos.copy(player.position).addScaledVector(P, 5).addScaledVector(F, -8); camLook.copy(player.position); camUp.copy(P);
  save.pos = { p: P.toArray(), f: F.toArray() }; persist(); updateHere();
}
function startFromMyLocation() {
  const hint = IS_TOUCH ? '왼쪽 아래를 눌러 움직여요' : 'W·A·S·D 또는 방향키로 움직여요';
  const fallback = (why) => toast('포항에서 출발! 🧭', why || hint);
  if (!navigator.geolocation || !window.isSecureContext) return fallback();
  toast('📍 지금 있는 곳에서 출발할까요?', '브라우저가 위치 사용을 물어보면 허용해 주세요');
  navigator.geolocation.getCurrentPosition((pos) => {
    const lat = pos.coords.latitude, lon = pos.coords.longitude;
    placeAt(lat, lon);
    toast(`📍 내 위치에서 출발! ${here.onWater ? here.ocean : here.country || ''}`, hint);
  }, () => fallback('위치를 쓰지 않아 포항에서 출발해요'), { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
}
window.__game = { nearTrees: () => nearTrees.map((N) => [N.im.count, N.cap]), player, animals, guide, wear: (id) => wearOutfit(id, true), save: () => save, openBook, season: SEA, nightMesh, setMonth(mi) { setMonth(mi, true); updateSeason(0); updateSeasonHud(true); }, toggleSeason, localSeason, weatherFor, seasonNotes, isWet, music: () => music && { reg: musicReg, ...music.state() }, climateAt, fxState: () => ({ ...fx, fps: Math.round(fps.v), manual: save.fxManual }), face(la, lo) { const t = llDir(la, lo, new THREE.Vector3()); F.copy(t).addScaledVector(P, -P.dot(t)).normalize(); camF.copy(F); }, wx: () => [wKind, wAmt.toFixed(2), wTarget, $("#wx").style.opacity, scene.fog.near.toFixed(0), scene.fog.far.toFixed(0), wMat.opacity.toFixed(2)], cd: () => camDist, proj: (v) => { const p = v.clone().project(camera); return [((p.x + 1) / 2 * innerWidth).toFixed(0), ((1 - p.y) / 2 * innerHeight).toFixed(0)]; }, P, F, setPos(lat, lon, yawDeg = 0) { llDir(lat, lon, P); F.set(0, 1, 0).addScaledVector(P, -P.y).normalize(); if (F.lengthSq() < 0.5) F.set(1, 0, 0); turn(yawDeg * DEG); alt = Math.max(0, hDir(P)); camF.copy(F); player.position.copy(P).multiplyScalar(R + alt); camPos.copy(player.position).addScaledVector(P, 5).addScaledVector(F, -8); camLook.copy(player.position); camUp.copy(P); }, keys, here: () => here, toggleGlobe, fly: (id) => startFlight(id), airports: apGroups, flight: () => flight, turn, setCam(d, p) { camDist = d; camPitch = p; }, camShake: () => camera.position.clone() };
loop();
})().catch((e) => {
  console.error(e);
  const l = document.getElementById('loading');
  if (l) { l.hidden = false; l.innerHTML = '앗, 지구를 만들지 못했어요 😢<small>' + String(e && e.message || e) + '<br>최신 크롬·엣지·사파리에서 다시 열어 주세요.</small>'; }
});
