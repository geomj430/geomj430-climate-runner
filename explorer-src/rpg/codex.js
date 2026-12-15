// ---------------------------------------------------------------- WORLD EXPLORER: 세계지리 도감 8종 (J 도감 창에 탭으로 붙어요)
// 기후(기후 카드)·랜드마크: 지구본 탐험대 때부터 있던 탭 그대로
// 지형·국가: RPG 탐험 기록(RPG.data.log.geos·countries)으로 채워요 → 이미 다닌 곳은 처음부터 기록돼 있어요
// 문화·자원·생태·도시: RPG_CODEX 항목. 조건이 맞으면 RPG.data.codex[id] = 날짜 로 기록하고 경험치를 줘요
const RPGCodex = window.RPGCodex = (() => {
  const W = () => RPG.world, D = () => RPG.data;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const CAT = Object.fromEntries(RPG_CODEX_CATS.map((c) => [c.id, c]));
  const ITEM = Object.fromEntries(RPG_CODEX.map((e) => [e.id, e]));
  const KO_TO_EN = {}; for (const [en, ko] of Object.entries(COUNTRY_KO)) if (!KO_TO_EN[ko]) KO_TO_EN[ko] = en;
  const CONT = { asia: '아시아', europe: '유럽', africa: '아프리카', namerica: '북아메리카', samerica: '남아메리카', oceania: '오세아니아', antarctica: '남극' };

  // ---------------------------------------------------------------- 지형 목록: 위치 정보 띠에 나오는 이름(기록의 열쇠)과 같게 만들어요
  const GEO = [];
  const addGeo = (kind, name, key, extra) => GEO.push({ id: 'g' + GEO.length, kind, name, key, ...extra });
  for (const g of GEO_RANGES) addGeo('range', g.name, `⛰️ ${g.name}`);
  for (const g of GEO_PLATEAUS) addGeo('plateau', g.name, `🗻 ${g.name}`);
  for (const g of GEO_DESERTS) addGeo('desert', g.name, `🏜️ ${g.name}`);
  for (const g of GEO_LAKES) addGeo('lake', g.name, `💧 ${g.name}`);
  for (const g of GEO_VOLCANOES) addGeo('volcano', g.name, `🌋 ${g.name}(활화산)`, { lat: g.lat, lon: g.lon });
  for (const p of GEO_PEAKS) addGeo('peak', p.name, `🚩 ${p.name} ${p.h.toLocaleString('ko-KR')}m(${p.of})`, { h: p.h, of: p.of, lat: p.lat, lon: p.lon });
  for (const rv of (typeof RIVERS !== 'undefined' ? RIVERS : [])) addGeo('river', rv.n, `🏞️ ${rv.n}`, { big: rv.r === 1 });
  const GEO_BY = Object.fromEntries(GEO.map((g) => [g.id, g]));
  const geoGot = (g) => (D() ? D().log.geos[g.key] : null);

  // ---------------------------------------------------------------- 세기
  const got = (id) => (D() && D().codex ? D().codex[id] : null);
  function counts() {
    const d = D(); if (!d) return null;
    const s = W().save(), out = {
      climate: [Object.keys(s.cards || {}).length, CLIMATE_CARDS.length],
      landmark: [Object.keys(s.lms || {}).length, HUMAN_LANDMARKS.length],
      geo: [GEO.filter(geoGot).length, GEO.length],
      nat: [Object.keys(d.log.countries).length, Object.keys(W().countryStats()).length],
    };
    for (const c of RPG_CODEX_CATS) if (c.id !== 'geo' && c.id !== 'nat') out[c.id] = [RPG_CODEX.filter((e) => e.cat === c.id && got(e.id)).length, RPG_CODEX.filter((e) => e.cat === c.id).length];
    return out;
  }
  // 업적용: 모든 도감에 모은 항목 수, 하나라도 모은 도감 수, 문화·자원·생태·도시를 다 모았는지
  function summary() {
    const c = counts(); if (!c) return { total: 0, cats: 0, curated: false };
    const v = Object.values(c);
    return { total: v.reduce((a, [n]) => a + n, 0), cats: v.filter(([n]) => n > 0).length, curated: RPG_CODEX.every((e) => got(e.id)) };
  }

  // ---------------------------------------------------------------- 발견 조건
  function met(e) {
    const d = D(), p = W().pos(), fl = W().flight();
    return e.unlock.some((u) => {
      if (u.near) return !fl && W().distKm(p.lat, p.lon, u.near[0], u.near[1]) <= u.near[2];
      if (u.climate) return !!d.log.climates[u.climate];
      if (u.quest) return typeof RPGQuest !== 'undefined' && RPGQuest.status(u.quest) === 'done';
      if (u.heard) return !!(d.quest && (d.quest.heard[u.heard] || []).length);
      return false;
    });
  }
  function unlock(e, quiet) {
    const d = D(); if (!d || got(e.id)) return false;
    d.codex[e.id] = RPG.today(); RPG.persist();
    const cat = CAT[e.cat];
    const n = RPGChar.char ? RPGChar.gain(Math.round(RPG_XP.codex * (1 + 0.02 * RPGChar.stat('mind'))), `도감: ${e.name}`) : 0;
    if (!quiet) { W().toast(`📗 도감 기록 · ${cat.icon} ${cat.name} <b>${e.icon} ${esc(e.name)}</b>`, `${esc(e.concept)}${n ? ` · +${n} XP` : ''} · J 도감에서 읽어 봐요`, 'disc'); W().sfx.stamp(); }
    RPG.emit('codex', { id: e.id, cat: e.cat });
    RPGChar.checkAchievements();
    return true;
  }
  function check() {
    const d = D(); if (!d || !RPGChar.char) return 0;
    let n = 0; for (const e of RPG_CODEX) if (!got(e.id) && met(e)) { unlock(e); n++; }
    return n;
  }
  let lastT = 0;
  GE.on('tick', () => { const t = performance.now(); if (t - lastT < 1000) return; lastT = t; if (!W().paused()) check(); });
  RPG.on('quest', () => check());
  RPG.on('first', () => check());

  // ---------------------------------------------------------------- 도감 탭(J 창)
  let detail = null;
  GE.mod('bookTabs', () => {
    if (!D()) return null;
    const c = counts();
    return RPG_CODEX_CATS.map((x) => ({ k: 'x' + x.id, name: `${x.icon} ${x.name} ${c[x.id][0]}/${c[x.id][1]}` }));
  });
  GE.mod('bookTab', (k) => {
    if (!D() || k[0] !== 'x') return null;
    const cat = CAT[k.slice(1)]; if (!cat) return null;
    if (detail && detail.cat === cat.id) return detailHTML(detail);
    detail = null;
    return cat.id === 'geo' ? geoHTML() : cat.id === 'nat' ? natHTML() : curatedHTML(cat);
  });
  GE.on('bookClick', (ds) => {
    const [cmd, cat, id] = String(ds.cx).split(':');
    if (cmd === 'open') detail = { cat, id };
    else if (cmd === 'back') detail = null;
  });
  const card = (cx, gotIt, top, body) => `<button class="rpg-card ${gotIt ? '' : 'no'}" ${gotIt ? `data-cx="${cx}"` : 'disabled'} style="text-align:left;font:inherit;color:inherit;cursor:${gotIt ? 'pointer' : 'default'}">${top}${body}</button>`;
  const head = (cat, n, t) => `<p>${esc(cat.d)} 지금까지 <b>${n}/${t}</b>개를 기록했어요.</p>`;
  const cardTop = (icon, name, right) => `<div class="top"><span class="em">${icon}</span><b>${esc(name)}</b>${right ? `<span class="n">${right}</span>` : ''}</div>`;

  function curatedHTML(cat) {
    const list = RPG_CODEX.filter((e) => e.cat === cat.id), n = list.filter((e) => got(e.id)).length;
    return head(cat, n, list.length) + `<div class="rpg-grid">` + list.map((e) => got(e.id)
      ? card(`open:${cat.id}:${e.id}`, true, cardTop(e.icon, e.name), `<span class="env">📍 ${esc(e.where)}</span><span class="geo">📘 ${esc(e.concept)}</span>`)
      : card('', false, cardTop('❔', '???'), `<span class="geo">🔎 단서: ${esc(e.hint)}</span>`)).join('') + `</div>`;
  }
  function geoHTML() {
    const cat = CAT.geo, n = GEO.filter(geoGot).length;
    let h = head(cat, n, GEO.length);
    for (const [kind, K] of Object.entries(RPG_GEO_KINDS)) {
      const list = GEO.filter((g) => g.kind === kind), m = list.filter(geoGot).length;
      h += `<h3>${K.icon} ${K.name} ${m}/${list.length}</h3><div class="rpg-grid">` + list.map((g) => geoGot(g)
        ? card(`open:geo:${g.id}`, true, cardTop(K.icon, g.name, g.h ? `${g.h.toLocaleString('ko-KR')}m` : ''), RPG_GEO_NOTES[g.name] ? `<span class="geo">${esc(RPG_GEO_NOTES[g.name].length > 46 ? RPG_GEO_NOTES[g.name].slice(0, 45) + '…' : RPG_GEO_NOTES[g.name])}</span>` : '')
        : card('', false, cardTop('❔', g.name), `<span class="geo">아직 지나가지 않았어요</span>`)).join('') + `</div>`;
    }
    return h;
  }
  function natInfo(name) {
    const st = W().countryStats()[name]; if (!st) return null;
    const cont = st ? continentOf(KO_TO_EN[name], st.lat, st.lon) : '';
    const cl = Object.entries(st.climates).sort((a, b) => b[1] - a[1]).map(([k, a]) => [k, a / st.area]).filter(([, r]) => r >= 0.03);
    return { st, cont, cl };
  }
  function natHTML() {
    const cat = CAT.nat, L = D().log.countries, names = Object.keys(L), all = Object.keys(W().countryStats()).length;
    let h = head(cat, names.length, all);
    const by = {};
    for (const nm of names) { const i = natInfo(nm); const c = (i && i.cont) || 'etc'; (by[c] = by[c] || []).push([nm, i]); }
    for (const [ck, cn] of [...Object.entries(CONT), ['etc', '그 밖']]) {
      const list = by[ck]; if (!list) continue;
      h += `<h3>${esc(cn)} ${list.length}</h3><div class="rpg-grid">` + list.sort((a, b) => a[0].localeCompare(b[0], 'ko')).map(([nm, i]) =>
        card(`open:nat:${nm}`, true, cardTop('🏳️', nm), i ? `<span class="geo">🌡️ ${i.cl.slice(0, 3).map(([k]) => k).join(' · ')} · ⛰️ 최고 약 ${Math.round(i.st.maxElev).toLocaleString('ko-KR')}m</span>` : '')).join('') + `</div>`;
    }
    if (names.length < all) h += `<p style="color:var(--muted)">아직 들어가 보지 않은 나라가 ${all - names.length}곳 있어요. 국경을 넘으면 기록돼요.</p>`;
    return h;
  }
  const back = (cat) => `<button class="btn" data-cx="back:${cat}">← ${esc(CAT[cat].name)} 도감으로</button>`;
  function detailHTML({ cat, id }) {
    if (cat === 'geo') {
      const g = GEO_BY[id], K = RPG_GEO_KINDS[g.kind]; if (!g || !geoGot(g)) { detail = null; return geoHTML(); }
      return `${back('geo')}<h2>${K.icon} ${esc(g.name)}</h2>${g.h ? `<p><b>높이 ${g.h.toLocaleString('ko-KR')}m</b> · ${esc(g.of)}</p>` : ''}
        ${RPG_GEO_NOTES[g.name] ? `<p>${esc(RPG_GEO_NOTES[g.name])}</p>` : g.kind === 'volcano' ? '<p>판이 다른 판 밑으로 섭입하는 경계에 생긴 화산이에요.</p>' : ''}
        <h3>📘 ${esc(K.name)}${(K.name.charCodeAt(K.name.length - 1) - 0xac00) % 28 ? '이란' : '란'}?</h3><p>${esc(K.concept)}</p><p style="color:var(--muted)">${geoGot(g)} 처음 지나감</p>`;
    }
    if (cat === 'nat') {
      const i = natInfo(id); if (!i || !D().log.countries[id]) { detail = null; return natHTML(); }
      const area = Math.round(i.st.area / 1000) * 1000;
      const bars = i.cl.map(([k, r]) => `<div style="display:flex;gap:8px;align-items:center;margin:3px 0"><span style="width:190px">${esc(k)} ${esc(W().climateName(k))}</span><span style="flex:1;height:12px;background:#efe2c6;border-radius:9px;overflow:hidden"><i style="display:block;height:100%;width:${(r * 100).toFixed(1)}%;background:${W().climateInfo(k) ? W().climateInfo(k).color : '#9a8'}"></i></span><b style="width:44px;text-align:right">${Math.round(r * 100)}%</b></div>`).join('');
      return `${back('nat')}<h2>🏳️ ${esc(id)}</h2><p>${esc(CONT[i.cont] || '')} · 넓이 약 ${area.toLocaleString('ko-KR')}km² · 가장 높은 칸 약 ${Math.round(i.st.maxElev).toLocaleString('ko-KR')}m (위도 ${i.st.maxAt[0].toFixed(1)}°, 경도 ${i.st.maxAt[1].toFixed(1)}°)</p>
        <h3>🌡️ 기후 구성(땅 넓이 비율)</h3>${bars}
        <p style="font-size:13px;color:var(--muted)">게임 지도(0.25° 격자, 칸 하나 약 28km)에서 센 값이라 실제 통계와 조금 다를 수 있어요. 3% 미만인 기후는 뺐어요. ${D().log.countries[id]} 처음 방문</p>`;
    }
    const e = ITEM[id]; if (!e || !got(e.id)) { detail = null; return curatedHTML(CAT[cat]); }
    return `${back(cat)}<h2>${e.icon} ${esc(e.name)}</h2><p><b>📍 ${esc(e.where)}</b></p><p style="font-size:16px;line-height:1.7">${esc(e.d)}</p>
      <h3>📘 지리 개념</h3><p>${esc(e.concept)}</p><p style="color:var(--muted)">${got(e.id)} 기록</p>`;
  }

  return { GEO, counts, summary, met, unlock, check, get detail() { return detail; } };
})();
