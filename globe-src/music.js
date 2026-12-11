// 대륙별 배경음악
// 모든 곡은 이 게임을 위해 만든 것으로, 녹음된 음원 없이 Web Audio로 브라우저 안에서 그때그때 연주해요.
// 그래서 저작권 걱정이 없고 파일 크기도 늘지 않아요. 같은 대륙에서도 선율이 조금씩 달라져요.
//
// createMusic(ac, out) → { setRegion(id, now), setOn(on), tick(), state() }
//   id: asia europe africa namerica samerica oceania antarctica ocean
//   tick()을 주기적으로(0.25초마다) 부르면 앞으로 연주할 마디를 미리 예약해요.
const MUSIC_REGIONS = {
  asia: '아시아', europe: '유럽', africa: '아프리카', namerica: '북아메리카', samerica: '남아메리카',
  oceania: '오세아니아', antarctica: '남극', ocean: '바다'
};
function createMusic(ac, out, opt = {}) {
  const rnd = opt.random || Math.random;
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const VOL = opt.volume == null ? 0.5 : opt.volume;   // 전체 음악 크기(효과음보다 작게)
  const FADE_IN = 1.4, FADE_OUT = 1.1;                  // 크로스페이드 시간 상수(초): 약 4~5초에 걸쳐 바뀌어요

  // ---------------------------------------------------- 공용 노드
  const master = ac.createGain(); master.gain.value = 0; master.connect(out);
  const tame = ac.createDynamicsCompressor();       // 갑자기 커지는 소리를 눌러 줘요
  tame.threshold.value = -24; tame.knee.value = 12; tame.ratio.value = 4; tame.attack.value = 0.01; tame.release.value = 0.4;
  tame.connect(master);
  const verb = ac.createConvolver();
  verb.buffer = (() => {
    const len = Math.floor(ac.sampleRate * 3.2), b = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / len, 2.8); }
    return b;
  })();
  verb.connect(tame);
  const noiseBuf = (() => {
    const len = ac.sampleRate * 2, b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = rnd() * 2 - 1;
    return b;
  })();

  // ---------------------------------------------------- 악기
  // 뜯는 현(가야금·하프·기타·우쿨렐레): 카플러스-스트롱 방식으로 음마다 소리 조각을 한 번 만들어 두고 다시 써요
  const ksCache = new Map();
  function ksBuf(m, bright, sustain) {
    const key = m + '|' + bright + '|' + sustain;
    let e = ksCache.get(key); if (e) return e;
    const sr = 22050, f = hz(m), N = Math.max(4, Math.round(sr / f));
    const len = Math.floor(sr * Math.min(3.2, sustain + 0.3)), b = ac.createBuffer(1, len, sr), d = b.getChannelData(0);
    const ring = new Float32Array(N); let prev = 0;
    for (let i = 0; i < N; i++) { prev += bright * ((rnd() * 2 - 1) - prev); ring[i] = prev; }
    const damp = Math.pow(0.001, 1 / (f * sustain * 1.6));
    let idx = 0;
    for (let i = 0; i < len; i++) {
      const a = ring[idx], nx = ring[(idx + 1) % N];
      d[i] = a; ring[idx] = damp * 0.5 * (a + nx); idx = (idx + 1) % N;
    }
    const fo = Math.floor(sr * 0.25); for (let i = 0; i < fo; i++) d[len - 1 - i] *= i / fo;
    let pk = 0; for (let i = 0; i < Math.min(len, 2000); i++) pk = Math.max(pk, Math.abs(d[i]));
    if (pk > 0) for (let i = 0; i < len; i++) d[i] /= pk;
    e = { b, rate: f / (sr / N) }; ksCache.set(key, e);
    return e;
  }
  function pluck(bus, t, m, v, bright = 0.6, sustain = 1.6, pan = 0) {
    const e = ksBuf(m, bright, sustain), s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = e.b; s.playbackRate.value = e.rate; g.gain.value = v;
    let o = g;
    if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); o = p; }
    s.connect(g); o.connect(bus.in); s.start(t);
  }
  function osc(type, f, t, end) { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.start(t); o.stop(end); return o; }
  function env(t, a, hold, rel, v) { const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + a + hold); g.gain.setTargetAtTime(0, t + a + hold, rel / 3); return g; }
  // 종소리(맑은 쇠붙이): 기본음과 높은 배음이 천천히 사라져요
  function bell(bus, t, m, v, dur = 3, ratio = 2.76) {
    const f = hz(m), end = t + dur + 0.2;
    for (const [r, k, dd] of [[1, 1, dur], [ratio, 0.35, dur * 0.45], [ratio * 1.9, 0.12, dur * 0.2]]) {
      const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * k, t + 0.005); g.gain.setTargetAtTime(0, t + 0.005, dd / 4);
      osc('sine', f * r, t, end).connect(g); g.connect(bus.in);
    }
  }
  // 나무 건반(마림바)·엄지 피아노(칼림바)
  function mallet(bus, t, m, v, kal = false) {
    const f = hz(m), dur = kal ? 1.1 : 0.7, end = t + dur + 0.1;
    for (const [r, k, dd] of [[1, 1, dur], [kal ? 5.4 : 3.93, kal ? 0.18 : 0.25, 0.08], [kal ? 2.0 : 9.2, kal ? 0.08 : 0.06, 0.03]]) {
      const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * k, t + 0.003); g.gain.setTargetAtTime(0, t + 0.003, dd / 4);
      osc('sine', f * r, t, end).connect(g); g.connect(bus.in);
    }
  }
  // 오르골
  function musicbox(bus, t, m, v) { bell(bus, t, m, v, 1.8, 3.0); }
  // 부드러운 깔개 화음(현악·신스 패드)
  function pad(bus, t, notes, dur, v, type = 'triangle', cut = 1100) {
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cut; lp.Q.value = 0.3;
    const a = Math.min(1.8, dur * 0.35), g = env(t, a, Math.max(0, dur - a), 1.8, v / Math.sqrt(notes.length));
    lp.connect(g); g.connect(bus.in);
    const end = t + dur + 2.2;
    for (const m of notes) for (const dt of [-5, 5]) { const o = osc(type, hz(m), t, end); o.detune.value = dt; o.connect(lp); }
  }
  // 피리(플루트 비슷한 숨소리 섞인 소리)
  function flute(bus, t, m, dur, v) {
    const end = t + dur + 0.8, g = env(t, 0.12, Math.max(0, dur - 0.12), 0.45, v);
    const o = osc('sine', hz(m), t, end), lfo = osc('sine', 5, t, end), lg = ac.createGain();
    lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(5, t + 0.5); lfo.connect(lg); lg.connect(o.detune);
    const o2 = osc('triangle', hz(m) * 2, t, end), g2 = ac.createGain(); g2.gain.value = 0.08;
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(bus.in);
  }
  // 미끄러지는 기타(하와이안 스틸 기타 느낌)
  function slide(bus, t, m0, m1, dur, v) {
    const end = t + dur + 0.8, g = env(t, 0.04, Math.max(0, dur - 0.04), 0.6, v);
    const o = osc('triangle', hz(m0), t, end); o.frequency.setValueAtTime(hz(m0), t); o.frequency.exponentialRampToValueAtTime(hz(m1), t + Math.min(0.25, dur * 0.5));
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    o.connect(lp); lp.connect(g); g.connect(bus.in);
  }
  function shaker(bus, t, v) {
    const s = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; bp.type = 'highpass'; bp.frequency.value = 6000;
    g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.003); g.gain.setTargetAtTime(0, t + 0.01, 0.025);
    s.connect(bp); bp.connect(g); g.connect(bus.in); s.start(t, rnd() * 1.5, 0.15);
  }
  function drum(bus, t, v, f0 = 110, f1 = 58) {
    const o = osc('sine', f0, t, t + 0.6), g = ac.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.12);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.005); g.gain.setTargetAtTime(0, t + 0.01, 0.12);
    o.connect(g); g.connect(bus.in);
  }
  // 계속 이어지는 소리: 파도, 바람
  function waves(bus, t, v) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
    const g = ac.createGain(); g.gain.value = v * 0.55;
    const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.11; lg.gain.value = v * 0.45;
    lfo.connect(lg); lg.connect(g.gain);
    s.connect(lp); lp.connect(g); g.connect(bus.dry);
    s.start(t); lfo.start(t);
    return [s, lfo];
  }
  function wind(bus, t, v) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 600; bp.Q.value = 2.2;
    const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.06; lg.gain.value = 320;
    lfo.connect(lg); lg.connect(bp.frequency);
    const g = ac.createGain(); g.gain.value = v;
    const lfo2 = ac.createOscillator(), lg2 = ac.createGain(); lfo2.frequency.value = 0.09; lg2.gain.value = v * 0.6;
    lfo2.connect(lg2); lg2.connect(g.gain);
    s.connect(bp); bp.connect(g); g.connect(bus.dry);
    s.start(t); lfo.start(t); lfo2.start(t);
    return [s, lfo, lfo2];
  }

  // ---------------------------------------------------- 음계 도우미
  // sc: 한 옥타브 안의 음 간격, d: 음계 몇 번째 음(음수·옥타브 넘어가도 돼요)
  const deg = (root, sc, d) => root + 12 * Math.floor(d / sc.length) + sc[((d % sc.length) + sc.length) % sc.length];
  const PENTA = [0, 2, 4, 7, 9], MAJOR = [0, 2, 4, 5, 7, 9, 11], LYD = [0, 2, 4, 6, 7, 9, 11], DOR = [0, 2, 3, 5, 7, 9, 10];
  // 선율: 이전 음에서 가까운 음으로 걸어가요
  function walk(prev, lo, hi) { let n = prev + pick([-2, -1, -1, 1, 1, 2, 0, 3, -3]); if (n < lo) n = lo + 1; if (n > hi) n = hi - 1; return n; }

  // ---------------------------------------------------- 대륙별 곡
  // 각 곡: bpm, steps(마디당 칸), beat(한 박의 칸 수), rev(울림 양), gain, cont(이어지는 소리), bar(마디 예약)
  const THEMES = {
    // 아시아: 5음 음계, 가야금처럼 뜯는 선율과 은은한 징
    asia: {
      bpm: 62, steps: 8, beat: 2, rev: 0.55, gain: 0.44,
      init(s) { s.mel = 7; },
      bar(bus, s, i, t, st) {
        const root = 62, drones = [[50, 57, 64], [47, 54, 62], [43, 50, 57], [45, 52, 59]];
        if (i % 2 === 0) pad(bus, t, drones[(i / 2) % 4], st * 16, 0.05, 'sine', 900);
        if (i % 8 === 0) bell(bus, t, 38, 0.06, 6, 2.0);
        const rest = rnd() < 0.25;
        for (let k = 0; k < 8; k++) {
          if (rest && k > 3) break;
          if (k % 2 === 1 && rnd() < 0.6) continue;
          if (rnd() < 0.18) continue;
          s.mel = walk(s.mel, 3, 13);
          const m = deg(root, PENTA, s.mel);
          pluck(bus, t + k * st, m, 0.09 + rnd() * 0.03, 0.75, 1.9, -0.2);
          if (rnd() < 0.12) pluck(bus, t + k * st + st * 0.35, deg(root, PENTA, s.mel + 1), 0.05, 0.75, 1.2, -0.2);
        }
      }
    },
    // 유럽: 3박자 왈츠, 하프 아르페지오와 오르골 선율
    europe: {
      bpm: 92, steps: 6, beat: 2, rev: 0.4, gain: 0.76,
      init(s) { s.mel = 4; },
      bar(bus, s, i, t, st) {
        const chords = [[53, 57, 60], [50, 53, 57], [46, 50, 53], [48, 52, 55], [53, 57, 60], [50, 53, 57], [48, 52, 55], [53, 57, 60]];
        const c = chords[i % 8];
        if (i % 2 === 0) pad(bus, t, c.map((m) => m + 12), st * 12, 0.035, 'sawtooth', 800);
        pluck(bus, t, c[0] - 12, 0.1, 0.5, 2.2, 0);
        const arp = [c[1], c[2], c[0] + 12, c[2], c[1]];
        for (let k = 1; k < 6; k++) pluck(bus, t + k * st, arp[k - 1], 0.055, 0.8, 1.6, 0.25);
        if (i % 4 !== 3) {
          const tones = [c[0] + 24, c[1] + 24, c[2] + 24];
          const m = s.mel = (rnd() < 0.6 ? pick(tones) : tones[0] + pick([2, 4, 5, 7]));
          musicbox(bus, t, m, 0.045);
          if (rnd() < 0.55) musicbox(bus, t + st * 4, m + pick([-1, -3, 2]), 0.03);
        }
      }
    },
    // 아프리카: 12/8 박자, 칼림바 반복 가락·마림바 베이스·가벼운 북과 셰이커
    africa: {
      bpm: 88, steps: 12, beat: 3, rev: 0.25, gain: 0.48,
      init(s) { s.riff = null; },
      bar(bus, s, i, t, st) {
        const root = 67;
        if (!s.riff || i % 8 === 0) {
          const rh = pick([[1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0], [1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0], [1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0]]);
          let d = 5; s.riff = rh.map((on) => (on ? (d = walk(d, 2, 10)) : null));
        }
        const bass = (i % 4 < 2) ? [43, 50] : [40, 47];
        for (let k = 0; k < 12; k++) {
          const tk = t + k * st;
          if (s.riff[k] != null && !(i % 8 === 7 && k > 6)) mallet(bus, tk, deg(root, PENTA, s.riff[k] + (i % 2 && k > 7 ? 1 : 0)), 0.07, true);
          if (k === 0 || k === 6) mallet(bus, tk, bass[k ? 1 : 0], 0.13, false);
          if (k === 0 || k === 7) drum(bus, tk, k === 0 ? 0.16 : 0.1);
          if (k === 9 && i % 2) drum(bus, tk, 0.07, 160, 90);
          shaker(bus, tk, k % 3 === 0 ? 0.05 : 0.025);
        }
        if (i % 4 === 0) pad(bus, t, [55, 59, 62], st * 48, 0.025, 'sine', 700);
      }
    },
    // 북아메리카: 통기타 핑거 피킹(포크·컨트리 느낌)과 휘파람 같은 선율
    namerica: {
      bpm: 76, steps: 8, beat: 2, rev: 0.3, gain: 0.73,
      init(s) { s.mel = 7; },
      bar(bus, s, i, t, st) {
        // G C Em D (기타 화음 모양)
        const C = [{ b: [43, 50], h: [55, 59, 62] }, { b: [48, 43], h: [55, 60, 64] }, { b: [40, 47], h: [55, 59, 64] }, { b: [50, 45], h: [57, 62, 66] }][i % 4];
        const pat = [C.b[0], C.h[2], C.h[0], C.h[1], C.b[1], C.h[2], C.h[0], C.h[1]];
        for (let k = 0; k < 8; k++) pluck(bus, t + k * st, pat[k], k % 4 === 0 ? 0.1 : 0.055, 0.55, 2.2, k % 4 === 0 ? -0.1 : 0.15);
        if (i % 4 === 0) pad(bus, t, [55, 59, 62], st * 32, 0.025, 'triangle', 700);
        if ((i >> 2) % 2 === 1) {
          for (const k of rnd() < 0.5 ? [0, 4] : [0, 3, 6]) {
            s.mel = walk(s.mel, 5, 12);
            flute(bus, t + k * st, deg(67, MAJOR, s.mel), st * 2.6, 0.03);
          }
        }
      }
    },
    // 남아메리카: 보사노바 기타(엇박 화음)·셰이커·피리
    samerica: {
      bpm: 72, steps: 16, beat: 4, rev: 0.3, gain: 0.72,
      init(s) { s.mel = 9; },
      bar(bus, s, i, t, st) {
        // Cmaj7 Am7 Dm7 G7
        const C = [{ r: 36, h: [52, 55, 59] }, { r: 45, h: [52, 55, 60] }, { r: 38, h: [53, 57, 60] }, { r: 43, h: [53, 59, 62] }][i % 4];
        for (const k of [0, 6, 8, 14]) pluck(bus, t + k * st, k % 8 === 0 ? C.r : C.r + 7, 0.1, 0.4, 1.4, -0.1);
        const hits = i % 2 ? [2, 5, 8, 12] : [0, 3, 6, 10, 13];
        for (const k of hits) C.h.forEach((m, j) => pluck(bus, t + k * st + j * 0.008, m, 0.045, 0.45, 0.9, 0.15));
        for (let k = 0; k < 16; k++) shaker(bus, t + k * st, k % 4 === 2 ? 0.04 : 0.018);
        if (i % 4 === 0) pad(bus, t, C.h.map((m) => m + 12), st * 64, 0.02, 'sine', 900);
        if ((i >> 2) % 2 === 1 && rnd() < 0.85) {
          for (const k of pick([[0, 6], [3, 10], [2, 8, 12]])) {
            s.mel = walk(s.mel, 7, 14);
            flute(bus, t + k * st, deg(60, MAJOR, s.mel), st * 4, 0.028);
          }
        }
      }
    },
    // 오세아니아: 우쿨렐레 스트럼·미끄러지는 기타·멀리서 들리는 파도
    oceania: {
      bpm: 80, steps: 8, beat: 2, rev: 0.3, gain: 1.6,
      cont(bus, t) { return waves(bus, t, 0.03); },
      init(s) { s.mel = 4; },
      bar(bus, s, i, t, st) {
        // A F#m D E (우쿨렐레 줄 4개 모양)
        const V = [[69, 61, 64, 69], [69, 61, 66, 69], [69, 62, 66, 69], [71, 64, 68, 71]][i % 4];
        const bassR = [45, 42, 38, 40][i % 4];
        pluck(bus, t, bassR, 0.08, 0.35, 1.6, 0);
        for (const [k, down] of [[0, 1], [2, 1], [3, 0], [5, 0], [6, 1], [7, 0]]) {
          const order = down ? [1, 2, 3, 0] : [0, 3, 2, 1];
          order.forEach((s2, j) => pluck(bus, t + k * st + j * 0.012, V[s2], (down ? 0.045 : 0.03) * (k === 0 ? 1.3 : 1), 0.85, 0.8, 0.2));
        }
        if (i % 2 === 1 && rnd() < 0.8) {
          s.mel = walk(s.mel, 2, 9);
          const m = deg(69, MAJOR, s.mel);
          slide(bus, t + st * pick([0, 1, 2]), m - pick([1, 2, 2]), m, st * 3.5, 0.03);
        }
      }
    },
    // 남극: 바람 소리 위로 얼음 같은 종소리가 드문드문
    antarctica: {
      bpm: 48, steps: 4, beat: 1, rev: 0.75, gain: 0.47,
      cont(bus, t) { return wind(bus, t, 0.035); },
      init(s) { s.mel = 7; },
      bar(bus, s, i, t, st) {
        const pads = [[52, 59, 66, 68], [54, 61, 66, 69], [49, 56, 64, 68], [50, 57, 64, 66]];
        if (i % 2 === 0) pad(bus, t, pads[(i / 2) % 4], st * 8, 0.045, 'sine', 1400);
        const n = rnd() < 0.35 ? 0 : rnd() < 0.7 ? 1 : 2;
        for (let j = 0; j < n; j++) { s.mel = walk(s.mel, 5, 16); bell(bus, t + Math.floor(rnd() * 4) * st, deg(64, LYD, s.mel), 0.04, 4.5, 3.0); }
      }
    },
    // 바다: 파도 소리와 느린 하프, 넓게 퍼지는 화음
    ocean: {
      bpm: 56, steps: 8, beat: 2, rev: 0.6, gain: 0.54,
      cont(bus, t) { return waves(bus, t, 0.075); },
      init(s) { s.mel = 4; },
      bar(bus, s, i, t, st) {
        const chords = [[50, 57, 60, 65], [43, 55, 59, 62], [46, 53, 57, 62], [45, 52, 57, 60]];
        const c = chords[i % 4];
        pad(bus, t, c.slice(1), st * 8, 0.04, 'sine', 900);
        pluck(bus, t, c[0], 0.07, 0.4, 2.6, 0);
        const ks = pick([[2, 4, 6], [1, 3, 5, 7], [2, 5]]);
        for (const k of ks) { s.mel = walk(s.mel, 5, 13); pluck(bus, t + k * st, deg(62, DOR, s.mel), 0.05, 0.7, 2.2, 0.3); }
      }
    }
  };

  // ---------------------------------------------------- 연주 관리
  const buses = {};   // 대륙마다 소리 통로 하나(크기를 올리고 내려 크로스페이드)
  let target = null, on = true;
  function makeBus(id, t) {
    const th = THEMES[id], g = ac.createGain(); g.gain.value = 0; g.connect(tame);
    const dry = ac.createGain(); dry.gain.value = th.gain; dry.connect(g);
    // 잔향으로 가는 길(sendCut)도 통로 크기와 함께 줄여서, 다른 대륙으로 넘어가면 울림까지 함께 사라져요
    const inn = ac.createGain(), send = ac.createGain(), sendCut = ac.createGain();
    send.gain.value = th.rev; sendCut.gain.value = 0;
    inn.connect(dry); inn.connect(send); send.connect(sendCut); sendCut.connect(verb);
    const b = { id, th, g, dry, in: inn, sendCut, s: {}, next: t + 0.05, i: 0, cont: null, alive: true, until: Infinity };
    th.init && th.init(b.s);
    if (th.cont) b.cont = th.cont(b, t + 0.05);
    return b;
  }
  function busLevel(b, v, t, tc) {
    b.g.gain.cancelScheduledValues(t); b.g.gain.setTargetAtTime(v, t, tc);
    b.sendCut.gain.cancelScheduledValues(t); b.sendCut.gain.setTargetAtTime(v, t, tc);
  }
  function setRegion(id, t = ac.currentTime) {
    if (!THEMES[id] || id === target) return;
    for (const k in buses) {
      const b = buses[k];
      if (k === id) continue;
      if (b.until === Infinity) { busLevel(b, 0, t, FADE_OUT); b.until = t + FADE_OUT * 6; }
    }
    let b = buses[id];
    if (!b) b = buses[id] = makeBus(id, t);
    b.until = Infinity;
    busLevel(b, 1, t, FADE_IN);
    target = id;
  }
  function dropBus(b) {
    if (b.cont) for (const n of b.cont) { try { n.stop(); } catch (e) {} }
    setTimeout(() => { try { b.g.disconnect(); b.sendCut.disconnect(); } catch (e) {} }, 4000);
    delete buses[b.id];
  }
  // tEnd까지 연주할 마디를 예약해요
  function schedule(tEnd) {
    for (const k in buses) {
      const b = buses[k];
      if (b.until !== Infinity && ac.currentTime > b.until) { dropBus(b); continue; }
      if (b.next < ac.currentTime - 0.2) b.next = ac.currentTime + 0.05;   // 멈췄다 다시 켤 때
      const st = 60 / b.th.bpm / b.th.beat;
      while (b.next < tEnd && b.next < b.until) {
        b.th.bar(b, b.s, b.i, b.next, st);
        b.i++; b.next += st * b.th.steps;
      }
    }
  }
  function setOn(v, t = ac.currentTime) {
    on = !!v;
    master.gain.cancelScheduledValues(t);
    master.gain.setTargetAtTime(on ? VOL : 0, t, on ? 0.8 : 0.15);
  }
  return {
    setRegion, setOn, schedule,
    tick() { if (on && ac.state === 'running') schedule(ac.currentTime + 1.2); },
    state: () => ({ target, on, buses: Object.fromEntries(Object.entries(buses).map(([k, b]) => [k, +b.g.gain.value.toFixed(3)])) }),
    themes: Object.keys(THEMES)
  };
}
