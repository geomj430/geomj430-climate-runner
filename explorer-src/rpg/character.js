// ---------------------------------------------------------------- WORLD EXPLORER: 캐릭터 · 경험치 · 레벨 · 능력치 · 칭호 · 업적
// 기록: RPG.data.char = { name, job, level, xp(이번 레벨에서 모은 것), totalXp, stats, free(남은 능력치 점수), title, titles, achievements }
const RPGChar = window.RPGChar = (() => {
  const JOB = Object.fromEntries(RPG_JOBS.map((j) => [j.id, j]));
  const KO_TO_EN = {};
  for (const [en, ko] of Object.entries(COUNTRY_KO)) if (!KO_TO_EN[ko]) KO_TO_EN[ko] = en;
  const W = () => RPG.world, D = () => RPG.data, C = () => (RPG.data ? RPG.data.char : null);

  const job = () => (C() ? JOB[C().job] : null);
  const stat = (id) => (C() ? C().stats[id] || 0 : 0);

  // ---------------------------------------------------------------- 만들기
  function create(name, jobId) {
    const j = JOB[jobId]; if (!j) throw new Error('직업이 없어요: ' + jobId);
    const d = D();
    d.char = { name: String(name || '').trim().slice(0, 12) || '탐험가', job: j.id, level: 1, xp: 0, totalXp: 0, stats: { ...j.base }, free: 0,
      title: RPG_DEFAULT_TITLE, titles: [RPG_DEFAULT_TITLE], achievements: {}, created: RPG.today() };
    RPG.persist();
    RPG.emit('created', d.char);
    // 캐릭터를 만들기 전에 다닌 곳(지구본 탐험대 기록 포함)도 경험치로 쳐 줘요
    const L = d.log, back = Object.keys(L.countries).length * RPG_XP.country + Object.keys(L.climates).length * RPG_XP.climate
      + Object.keys(L.geos).length * RPG_XP.geo + Object.keys(L.oceans).length * RPG_XP.ocean + L.cards * RPG_XP.card + L.landmarks * RPG_XP.landmark;
    if (back > 0) gain(back, '지금까지의 탐험 기록', { quiet: true });
    checkAchievements();
    RPG.emit('change');
  }

  // ---------------------------------------------------------------- 경험치와 레벨
  // kind: 직업 특수 능력(xp)과 관찰 보너스가 붙는 발견 종류
  function award(kind, why) {
    if (!C()) return 0;
    let n = RPG_XP[kind] || 0;
    const j = job();
    if (j && j.perk.kind === 'xp' && j.perk.on === kind) n *= j.perk.mul;
    n *= 1 + 0.02 * stat('eye');
    return gain(Math.round(n), why);
  }
  function gain(n, why, opt = {}) {
    const c = C(); if (!c || !(n > 0)) return 0;
    c.xp += n; c.totalXp += n;
    let ups = 0;
    while (c.level < RPG_MAX_LEVEL && c.xp >= rpgXpNeed(c.level)) { c.xp -= rpgXpNeed(c.level); c.level++; ups++; levelUp(c); }
    if (c.level >= RPG_MAX_LEVEL) c.xp = Math.min(c.xp, rpgXpNeed(c.level));
    RPG.persist();
    RPG.emit('xp', { n, why, quiet: !!opt.quiet });
    if (ups) { checkAchievements(); RPG.emit('level', { level: c.level, ups }); }
    RPG.emit('change');
    return n;
  }
  // 레벨이 오르면: 직업의 주 능력치 +1, 자유롭게 줄 점수 +1, 레벨 보상 아이템
  function levelUp(c) {
    const j = JOB[c.job];
    c.stats[j.grow] = (c.stats[j.grow] || 0) + 1;
    c.free += 1;
    for (const id of RPG_LEVEL_ITEMS[c.level] || []) RPG.emit('reward', { id, why: `레벨 ${c.level} 보상` });
  }
  function spend(statId) {
    const c = C(); if (!c || c.free <= 0 || !RPG_STATS.some((s) => s.id === statId)) return false;
    c.stats[statId] = (c.stats[statId] || 0) + 1; c.free--; RPG.persist(); RPG.emit('change'); return true;
  }

  // ---------------------------------------------------------------- 업적과 칭호
  function summary() {
    const d = D(), L = d.log, c = C();
    const conts = Object.keys(L.continents);
    return { countries: Object.keys(L.countries).length, climates: Object.keys(L.climates).length, geos: Object.keys(L.geos).length,
      oceans: Object.keys(L.oceans).length, cards: L.cards, landmarks: L.landmarks, airports: Object.keys(L.airports).length,
      continents: conts.length, continents6: conts.filter((k) => k !== 'antarctica').length, level: c ? c.level : 0,
      equator: !!L.marks.equator, polar: !!(L.marks.arcticN || L.marks.arcticS),
      quests: Object.values(d.quest.list).filter((q) => q.s === 'done').length, met: Object.keys(d.quest.met).length,
      ...(() => { const x = window.RPGCodex ? RPGCodex.summary() : { total: 0, cats: 0, curated: false }; return { codex: x.total, codexCats: x.cats, codexAll: x.curated }; })() };
  }
  function checkAchievements() {
    const c = C(); if (!c) return;
    const s = summary();
    for (const a of RPG_ACHIEVEMENTS) {
      if (c.achievements[a.id] || !a.test(s)) continue;
      c.achievements[a.id] = RPG.today();
      if (a.title && !c.titles.includes(a.title)) c.titles.push(a.title);
      RPG.persist();
      RPG.emit('achieve', a);
      if (a.xp) gain(a.xp, `업적: ${a.name}`, { quiet: true });
    }
  }
  function setTitle(t) { const c = C(); if (c && c.titles.includes(t)) { c.title = t; RPG.persist(); RPG.emit('change'); } }

  // ---------------------------------------------------------------- 탐험 소식 → 경험치
  RPG.on('first', (e) => {
    if (e.kind === 'country') {
      // 대륙도 기록해요(나라 이름으로, 러시아·튀르키예 등은 경도로 나눠요)
      const p = W().pos(), cont = continentOf(KO_TO_EN[e.value], p.lat, p.lon);
      if (cont && !D().log.continents[cont]) { D().log.continents[cont] = RPG.today(); RPG.persist(); }
    }
    award(e.kind, e.value);
    checkAchievements();
  });
  GE.on('card', (e) => { award('card', `기후 카드 ${e.id}`); const it = RPG_CARD_ITEMS[e.id]; if (it && C()) RPG.emit('reward', { id: it, why: `기후 카드 ${e.id}` }); checkAchievements(); });
  GE.on('landmark', () => { award('landmark', '랜드마크 발견'); checkAchievements(); });
  GE.on('land', (e) => {
    const d = D(); if (!d || d.log.airports[e.ap.id]) return;
    d.log.airports[e.ap.id] = RPG.today(); RPG.persist();
    award('airport', e.ap.name); checkAchievements();
  });
  // 위도선 건너기: 적도·회귀선·극권은 지구와 태양의 관계를 보여 주는 선이에요
  let lastLat = null;
  GE.on('here', (h) => {
    const d = D(); if (!d || W().flight()) { lastLat = null; return; }
    const lat = h.lat, M = d.log.marks;
    if (lastLat != null && Math.abs(lat - lastLat) < 3) {
      const crossed = (line) => (lastLat - line) * (lat - line) < 0;
      const mark = (key, kind, why) => { if (!M[key]) { M[key] = RPG.today(); RPG.persist(); award(kind, why); RPG.emit('mark', { key, why }); checkAchievements(); } };
      if (crossed(0)) mark('equator', 'equator', '적도를 건넜어요');
      if (crossed(23.44)) mark('tropicN', 'tropic', '북회귀선을 건넜어요');
      if (crossed(-23.44)) mark('tropicS', 'tropic', '남회귀선을 건넜어요');
      if (crossed(66.56)) mark('arcticN', 'polar', '북극권에 들어섰어요');
      if (crossed(-66.56)) mark('arcticS', 'polar', '남극권에 들어섰어요');
    }
    lastLat = lat;
  });

  // ---------------------------------------------------------------- 직업 특수 능력: 이동 속도
  GE.mod('speed', (mode) => {
    const j = job(); if (!j) return 1;
    if (j.perk.kind === 'speed' && mode === 'walk') return j.perk.mul;
    if (j.perk.kind === 'boatSpeed' && mode === 'boat') return j.perk.mul;
    return 1;
  });

  return { JOB, job, stat, create, award, gain, spend, summary, checkAchievements, setTitle, get char() { return C(); } };
})();
