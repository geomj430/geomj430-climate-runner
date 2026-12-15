// ---------------------------------------------------------------- WORLD EXPLORER: RPG 공용 바탕 (explorer.html에만 들어가요)
// 엔진(game.js)과는 window.GE(소식·조절)와 World(공개 API)로만 이어져요.
// RPG 기록은 World.save().rpg 에 두고, 고친 뒤 RPG.persist()를 부르면 이 페이지의 저장 칸(world-explorer-v1)에 함께 저장돼요.
// RPG 안의 소식은 GE에 'rpg:' 이름으로 흘려요: rpg:ready · rpg:xp · rpg:level · rpg:item · rpg:achieve · rpg:change · rpg:quest · rpg:talk · rpg:codex
const RPG = window.RPG = (() => {
  const VERSION = 4;
  const blankLog = () => ({ cards: 0, landmarks: 0, countries: {}, climates: {}, geos: {}, oceans: {}, airports: {}, continents: {}, marks: {} });
  const blankInv = () => ({ items: {}, equip: {}, got: {} });
  const blankQ = () => ({ list: {}, tracked: null, met: {}, heard: {} });   // 3단계: 퀘스트 진행·추적 중인 퀘스트·만난 사람·들은 이야기
  const blank = () => ({ v: VERSION, created: Date.now(), log: blankLog(), char: null, inv: blankInv(), quest: blankQ(), codex: {} });   // 4단계: codex = {도감 항목 id: 날짜}
  // 예전 형식의 기록을 지금 형식으로 옮겨요(형식이 바뀔 때마다 한 단계씩 더해요). 모르는 값은 지우지 않아요
  function migrate(r) {
    if (!r || typeof r !== 'object') return blank();
    r.log = Object.assign(blankLog(), r.log || {});
    if (!(r.v >= 2)) { r.char = r.char || null; }        // v1 → v2: 캐릭터·인벤토리 칸이 생겼어요
    r.inv = Object.assign(blankInv(), r.inv || {});
    r.quest = Object.assign(blankQ(), r.quest || {});   // v2 → v3: 퀘스트 칸이 생겼어요
    r.codex = r.codex && typeof r.codex === 'object' ? r.codex : {};   // v3 → v4: 도감 칸이 생겼어요
    if (r.char) r.char = Object.assign({ level: 1, xp: 0, totalXp: 0, free: 0, stats: {}, titles: [], achievements: {} }, r.char);
    r.v = VERSION;
    return r;
  }
  let W = null;
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const api = {
    VERSION, migrate, today,
    get world() { return W; },
    get data() { return W ? W.save().rpg : null; },
    persist() { if (W) W.persist(); },
    on(t, f) { GE.on('rpg:' + t, f); },
    emit(t, d) { GE.emit('rpg:' + t, d); },
  };
  const recount = () => { const d = api.data; if (!d) return; const s = W.save(); d.log.cards = Object.keys(s.cards || {}).length; d.log.landmarks = Object.keys(s.lms || {}).length; };
  GE.on('ready', (world) => {
    W = world;
    const s = W.save();
    s.rpg = migrate(s.rpg);
    // 지구본 탐험대에서 이미 모은 카드·랜드마크는 처음부터 기록에 들어가 있어요(importKey에서 읽어 온 것)
    recount();
    W.persist();
    api.emit('ready', s.rpg);
  });
  GE.on('card', () => { recount(); api.persist(); });
  GE.on('landmark', () => { recount(); api.persist(); });
  GE.on('enter', (e) => {
    const d = api.data; if (!d) return;
    const bag = { country: d.log.countries, climate: d.log.climates, geo: d.log.geos, ocean: d.log.oceans }[e.kind];
    if (bag && !bag[e.value]) { bag[e.value] = today(); api.persist(); api.emit('first', { kind: e.kind, value: e.value }); }
  });
  return api;
})();
