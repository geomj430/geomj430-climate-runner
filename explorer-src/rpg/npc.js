// ---------------------------------------------------------------- WORLD EXPLORER: NPC 모형 · 머리 위 표시(! ?) · 가까이 가면 대화(F)
// 모형은 THREE 기본 도형으로 만든 작은 사람이에요(옷·피부·모자 색은 quests-data.js의 look).
// 아래 가운데 [행동 버튼]: 가까운 사람이 있으면 💬 대화, 입지 고르기 단계면 📍 여기로 정하기. 키보드 F(첫째)·G(둘째)로도 눌러요.
const RPGNpc = window.RPGNpc = (() => {
  const $ = (s) => document.querySelector(s);
  const W = () => RPG.world;
  const TALK_R = 1.6;    // 이만큼(화면 단위, 약 50km) 가까우면 말을 걸 수 있어요
  const SHOW_R = 70;     // 이 안쪽에 있으면 이름표와 표시를 보여 줘요
  const npcs = [];       // { n, g, body, tag, mark, d }
  let near = null, act = null;

  // ---------------------------------------------------------------- 모형
  function figure(n) {
    const T = W().THREE, toon = W().toon, g = new T.Group(), body = new T.Group(); g.add(body);
    const L = n.look || {}, cloth = L.cloth || '#4a7bd0', skin = L.skin || '#c99a73', dark = '#3b3330';
    const P = (geo, c, x, y, z, r) => { const m = new T.Mesh(geo, toon(c)); m.position.set(x, y, z); if (r) m.rotation.set(r[0], r[1], r[2]); m.castShadow = true; body.add(m); return m; };
    P(new T.CylinderGeometry(0.07, 0.08, 0.5, 6), dark, -0.11, 0.25, 0);     // 다리
    P(new T.CylinderGeometry(0.07, 0.08, 0.5, 6), dark, 0.11, 0.25, 0);
    P(new T.CylinderGeometry(0.2, 0.27, 0.62, 8), cloth, 0, 0.78, 0);       // 몸통(옷)
    const armL = P(new T.CylinderGeometry(0.055, 0.06, 0.5, 6), cloth, -0.3, 0.8, 0, [0, 0, 0.18]);
    const armR = P(new T.CylinderGeometry(0.055, 0.06, 0.5, 6), cloth, 0.3, 0.8, 0, [0, 0, -0.18]);
    P(new T.IcosahedronGeometry(0.2, 1), skin, 0, 1.3, 0);                  // 머리
    P(new T.IcosahedronGeometry(0.03, 0), '#222', -0.07, 1.33, 0.18); P(new T.IcosahedronGeometry(0.03, 0), '#222', 0.07, 1.33, 0.18);   // 눈(앞이 +z)
    const hc = L.hatColor || cloth;
    if (L.hat === 'turban') { P(new T.CylinderGeometry(0.21, 0.22, 0.2, 10), hc, 0, 1.44, 0); P(new T.CylinderGeometry(0.17, 0.2, 0.18, 8), hc, 0, 1.2, 0.03); }
    else if (L.hat === 'cap') { P(new T.SphereGeometry(0.21, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), hc, 0, 1.36, 0); P(new T.BoxGeometry(0.26, 0.03, 0.16), hc, 0, 1.37, 0.22); }
    else if (L.hat === 'helmet') { P(new T.SphereGeometry(0.23, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), hc, 0, 1.35, 0); P(new T.CylinderGeometry(0.29, 0.29, 0.03, 12), hc, 0, 1.36, 0); }
    else if (L.hat === 'conical') P(new T.ConeGeometry(0.36, 0.2, 12), hc, 0, 1.52, 0);
    else if (L.hat === 'beanie') { P(new T.SphereGeometry(0.215, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), hc, 0, 1.36, 0); P(new T.IcosahedronGeometry(0.06, 0), '#fff', 0, 1.6, 0); }
    else if (L.hat === 'hood') P(new T.SphereGeometry(0.235, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), hc, 0, 1.31, -0.02, [-0.25, 0, 0]);
    else P(new T.SphereGeometry(0.21, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.4), '#2b211c', 0, 1.33, -0.01);   // 머리카락
    body.scale.setScalar(1.4);
    return { g, body, armL, armR };
  }
  // 머리 위 표시: ! 새 퀘스트 · ? 지금 할 일 · 말풍선 그냥 이야기
  const markTex = {};
  function markMat(kind) {
    if (markTex[kind]) return markTex[kind];
    const T = W().THREE, cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
    const col = { '!': '#f2b31b', '?': '#3b8fe0', '…': '#9a8f80' }[kind];
    g.fillStyle = 'rgba(91,70,54,.25)'; g.beginPath(); g.arc(64, 70, 50, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff8e7'; g.strokeStyle = col; g.lineWidth = 9; g.beginPath(); g.arc(64, 62, 48, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = col; g.font = '80px Jua, "Gowun Dodum", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(kind, 64, 68);
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace;
    return (markTex[kind] = new T.SpriteMaterial({ map: t, depthWrite: false, fog: false, transparent: true }));
  }
  // 바다 칸(또는 나라 경계 밖)에 걸리면 가까운 땅으로 조금 옮겨요(0.25° 격자에서 해안 마을이 물로 칠해진 경우)
  function landFix(n) {
    const ok = (la, lo) => !W().isWater(la, lo) && !!W().countryAt(la, lo);
    if (ok(n.lat, n.lon)) return;
    const k = Math.cos(n.lat * W().DEG);
    for (let r = 0.05; r <= 0.6; r += 0.05) for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, la = n.lat + Math.sin(a) * r, lo = n.lon + (Math.cos(a) * r) / k;
      if (ok(la, lo)) { n.lat = +la.toFixed(3); n.lon = +lo.toFixed(3); return; }
    }
  }
  function build() {
    if (npcs.length) return;
    for (const n of RPG_NPCS) {
      landFix(n);
      const f = figure(n);
      W().placeOnGlobe(f.g, n.lat, n.lon, 0, 0);
      W().scene.add(f.g);
      const tag = W().makeTag(`${n.name} · ${n.role}`, '#fff3e0', '#7a4a1c'); tag.position.y = 2.7; tag.scale.multiplyScalar(0.8); f.g.add(tag);
      const T = W().THREE, mark = new T.Sprite(markMat('!')); mark.layers.set(1); mark.renderOrder = 6; mark.visible = false; mark.position.y = 3.6; f.g.add(mark);
      npcs.push({ n, ...f, tag, mark, kind: null, ph: Math.random() * 6, d: 1e9 });
    }
  }

  // ---------------------------------------------------------------- 매 프레임: 표시·바라보기·가까운 사람
  const tmp = () => new (W().THREE.Vector3)();
  let v0 = null, t = 0;
  GE.on('tick', (dt) => {
    if (!W() || !npcs.length) return;
    v0 = v0 || tmp(); t += dt;
    const pp = W().player.position, gv = W().globeView();
    let best = null;
    for (const o of npcs) {
      o.d = o.g.position.distanceTo(pp);
      const show = !gv && o.d < SHOW_R;
      o.g.visible = !gv && o.d < SHOW_R * 1.6;
      o.tag.visible = show && o.d < 30;
      const kind = RPGChar.char ? RPGQuest.marker(o.n.id) : null;
      if (kind !== o.kind) { o.kind = kind; if (kind) o.mark.material = markMat(kind); }
      o.mark.visible = show && !!kind;
      if (o.mark.visible) { o.mark.position.y = 3.6 + Math.sin(t * 2 + o.ph) * 0.2; o.mark.scale.setScalar(1.1 + Math.min(1, o.d / 50) * 2.4); }
      if (o.d < 12) {
        // 가까이 오면 탐험가 쪽으로 돌아서 손을 흔들어요
        v0.copy(pp); o.g.worldToLocal(v0);
        const want = Math.atan2(v0.x, v0.z); let dy = want - o.body.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        o.body.rotation.y += dy * Math.min(1, dt * 4);
        o.armR.rotation.z = o.d < TALK_R ? -2.4 + Math.sin(t * 6) * 0.35 : -0.18;
      } else o.armR.rotation.z = -0.18;
      if (o.d < TALK_R && (!best || o.d < best.d)) best = o;
    }
    near = !gv && !W().flight() && W().mode() !== 'boat' ? best : null;
    updateAct();
  });

  // ---------------------------------------------------------------- 행동 버튼(첫째 F, 둘째 G)
  function mountAct() {
    if (act) return;
    const css = document.createElement('style');
    css.textContent = `#qAct{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(max(12px,env(safe-area-inset-bottom)) + 80px);display:flex;gap:8px;z-index:4}
#qAct .btn{font:18px var(--display);padding:8px 18px;animation:pop .3s ease-out;box-shadow:0 6px 18px rgba(0,0,0,.2);white-space:nowrap}
#qAct kbd{font:12px var(--body);color:#5b4636;background:#fff;border:1px solid var(--line);border-radius:5px;padding:0 5px;margin-left:6px;vertical-align:2px}
@media (max-width:640px){#qAct{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 150px);flex-direction:column}#qAct .btn{font-size:16px}}`;
    document.head.appendChild(css);
    act = document.createElement('div'); act.id = 'qAct'; act.hidden = true;
    $('#hud').appendChild(act);
    act.onclick = (e) => { const b = e.target.closest('button'); if (b) doAct(+b.dataset.i); };
  }
  const KEYS = ['F', 'G'];
  let actKey = '';
  function current() {
    const out = [];
    if (!RPGChar.char || W().paused() || W().uiBusy()) return out;
    if (near) out.push({ k: 'talk:' + near.n.id, label: `💬 ${W().esc(near.n.name)}와(과) 대화`, fn: () => RPGTalk.open(near.n) });
    const sh = RPGQuest.siteHere();
    if (sh && !W().flight() && W().mode() !== 'boat') out.push({ k: 'site:' + sh.q.id, label: `📍 ${W().esc(sh.step.name)} 자리를 여기로 정하기`, fn: () => RPGQuest.chooseSite() });
    return out;
  }
  function updateAct() {
    if (!act) return;
    const list = $('#hud').hidden ? [] : current(), k = list.map((a) => a.k).join('|');
    if (k === actKey) return;
    actKey = k; act.hidden = !list.length;
    act.innerHTML = list.map((a, i) => `<button class="btn ${i ? '' : 'primary'}" data-i="${i}">${a.label}<kbd>${KEYS[i]}</kbd></button>`).join('');
  }
  function doAct(i = 0) {
    const a = current()[i]; if (!a) return false;
    a.fn(); actKey = '#'; updateAct();
    return true;
  }
  addEventListener('keydown', (e) => {
    if (!W() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const i = e.code === 'KeyF' ? 0 : e.code === 'KeyG' ? 1 : -1; if (i < 0) return;
    if (W().uiBusy() || $('#hud').hidden) return;
    if (doAct(i)) e.preventDefault();
  });

  RPG.on('ready', () => { build(); mountAct(); });
  return { list: npcs, get near() { return near ? near.n : null; }, doAct };
})();
