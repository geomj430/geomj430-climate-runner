// ---------------------------------------------------------------- WORLD EXPLORER: RPG 공용 바탕 (explorer.html에만 들어가요)
// 엔진(game.js)과는 window.GE(소식·조절)와 World(공개 API)로만 이어져요.
// RPG 기록은 World.save().rpg 에 두고, 고친 뒤 RPG.persist()를 부르면 이 페이지의 저장 칸에 함께 저장돼요.
// 1단계: 저장 칸 준비와 시작 화면 표시만 해요. 캐릭터·인벤토리·퀘스트는 다음 단계에서 이 위에 붙여요.
const RPG = window.RPG = (() => {
  const VERSION = 1;
  const blank = () => ({ v: VERSION, created: Date.now(), log: { cards: 0, landmarks: 0, countries: {}, climates: {} } });
  // 예전 형식의 기록을 지금 형식으로 옮겨요(형식이 바뀔 때마다 여기에 한 단계씩 더해요)
  const migrate = (r) => { if (!r || typeof r !== 'object') return blank(); const b = blank(); r.log = Object.assign(b.log, r.log || {}); r.v = VERSION; return r; };
  let W = null;
  const api = {
    get world() { return W; },
    get data() { return W ? W.save().rpg : null; },
    persist() { if (W) W.persist(); },
  };
  const recount = () => { const d = api.data; if (!d) return; const s = W.save(); d.log.cards = Object.keys(s.cards || {}).length; d.log.landmarks = Object.keys(s.lms || {}).length; api.persist(); };
  GE.on('ready', (world) => {
    W = world;
    const s = W.save();
    s.rpg = migrate(s.rpg);
    // 지구본 탐험대에서 이미 모은 카드·랜드마크는 처음부터 기록에 들어가 있어요(importKey에서 읽어 온 것)
    recount();
  });
  GE.on('card', recount);
  GE.on('landmark', recount);
  GE.on('enter', (e) => {
    const d = api.data; if (!d) return;
    const bag = e.kind === 'country' ? d.log.countries : e.kind === 'climate' ? d.log.climates : null;
    if (bag && !bag[e.value]) { bag[e.value] = new Date().toISOString().slice(0, 10); api.persist(); }
  });
  return api;
})();
