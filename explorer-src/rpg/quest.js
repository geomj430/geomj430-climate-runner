// ---------------------------------------------------------------- WORLD EXPLORER: 퀘스트 엔진 · 입지 고르기 · 퀘스트 기록 창(L)
// 기록: RPG.data.quest = { list: {퀘스트 id: {s:'active'|'done', step, flags, xp, t0, done, site}}, tracked, met: {NPC id: 날짜}, heard: {NPC id: [들은 이야기 번호]} }
// 단계(step) 종류: talk(대화) · goto(그곳에 가기) · site(입지 고르기). 내용은 quests-data.js에 있어요.
const RPGQuest = window.RPGQuest = (() => {
  const QUEST = Object.fromEntries(RPG_QUESTS.map((q) => [q.id, q]));
  const NPC = Object.fromEntries(RPG_NPCS.map((n) => [n.id, n]));
  const W = () => RPG.world, Q = () => (RPG.data ? RPG.data.quest : null);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = (s) => document.querySelector(s);

  const st = (id) => (Q() && Q().list[id]) || null;
  const status = (id) => { const s = st(id); return s ? s.s : 'avail'; };   // avail(받을 수 있음) · active(진행 중) · done(완료)
  const stepOf = (id) => { const s = st(id); return s && s.s === 'active' ? QUEST[id].steps[s.step] : null; };
  const itemName = (id) => { const it = RPGInv.ITEM[id]; return it ? `${it.icon} ${it.name}` : id; };
  // 지식(mind) 능력치만큼 퀘스트 경험치를 더 받아요(1점마다 +2%)
  const xp = (n, why, opt) => RPGChar.gain(Math.round(n * (1 + 0.02 * RPGChar.stat('mind'))), why, opt);

  // ---------------------------------------------------------------- 진행
  // 이 NPC와 나눌 수 있는 퀘스트 이야기: 새로 받을 퀘스트(start) 또는 지금 단계가 이 NPC와의 대화(talk)
  function talksFor(npcId) {
    const out = [];
    if (!Q() || !RPGChar.char) return out;
    for (const q of RPG_QUESTS) {
      const s = st(q.id);
      if (!s) { if (q.steps[0].type === 'talk' && q.steps[0].npc === npcId) out.push({ q, step: q.steps[0], kind: 'start' }); continue; }
      if (s.s !== 'active') continue;
      const stp = q.steps[s.step];
      if (stp.type === 'talk' && stp.npc === npcId) out.push({ q, step: stp, kind: 'talk' });
    }
    return out;
  }
  // 머리 위 표시: ? 지금 할 일이 이 사람에게 있어요 · ! 새 퀘스트를 줄 수 있어요
  function marker(npcId) { const t = talksFor(npcId); return t.some((x) => x.kind === 'talk') ? '?' : t.length ? '!' : null; }

  function accept(id) {
    const q = QUEST[id]; if (!q || st(id)) return;
    Q().list[id] = { s: 'active', step: 0, flags: {}, xp: {}, t0: RPG.today() };
    Q().tracked = id;
    RPG.persist(); RPG.emit('quest', { id, kind: 'accept' });
    W().toast(`📜 새 퀘스트 · <b>${esc(q.title)}</b>`, `${esc(q.regionName)} · ${esc(q.summary)} · L 퀘스트 기록`, 'disc');
  }
  function advance(id) {
    const q = QUEST[id], s = st(id); if (!s || s.s !== 'active') return;
    s.step++; s.stayT = 0;
    if (s.step >= q.steps.length) return complete(id);
    RPG.persist(); RPG.emit('quest', { id, kind: 'step', step: s.step });
    W().sfx.stamp();
    const nx = q.steps[s.step];
    let tip = '';
    if (nx.recommend) { const miss = nx.recommend.filter((i) => !RPGInv.isEquipped(i)); if (miss.length) tip = ` · 추천 장비: ${miss.map(itemName).join(', ')}`; }
    W().toast(`📜 ${esc(q.title)} · ${s.step + 1}/${q.steps.length}단계`, esc(nx.hint + tip));
    if (!Q().tracked || Q().tracked === id) track(id); else refresh();
  }
  function complete(id) {
    const q = QUEST[id], s = st(id);
    s.s = 'done'; s.done = RPG.today(); delete s.stayT;
    if (Q().tracked === id) Q().tracked = null;
    RPG.persist();
    const got = xp(q.reward.xp, `퀘스트 완료: ${q.title}`);
    for (const it of q.reward.items || []) RPGInv.add(it, 1, `퀘스트 보상: ${q.title}`);
    RPGChar.checkAchievements();
    RPG.emit('quest', { id, kind: 'done' });
    W().toast(`🏅 퀘스트 완료! <b>${esc(q.title)}</b>`, `+${got} XP${(q.reward.items || []).length ? ' · ' + q.reward.items.map(itemName).join(', ') : ''} · 배운 개념: ${esc(q.concepts.join(', '))}`, 'disc');
    W().confetti(); W().sfx.mission();
    const next = RPG_QUESTS.find((x) => status(x.id) === 'active');
    track(next ? next.id : null);
  }
  // 대화에서 고른 선택지의 효과(표시·아이템·경험치)를 기록해요. 경험치는 같은 선택지에서 한 번만 받아요
  function flag(id, f) { const s = st(id); if (s) { s.flags[f] = true; RPG.persist(); } }
  const hasFlag = (id, f) => !!(st(id) && st(id).flags[f]);
  function choiceXp(id, key, n, why) {
    const s = st(id); if (!s || s.xp[key]) return 0;
    s.xp[key] = true; RPG.persist(); return xp(n, why);
  }

  // ---------------------------------------------------------------- 길 안내(목적지 핀과 아래 안내 패널)
  function target(id) {
    const stp = id && stepOf(id); if (!stp) return null;
    if (stp.type === 'talk') { const n = NPC[stp.npc]; return { lat: n.lat, lon: n.lon, name: `${n.name} · ${n.place}` }; }
    if (stp.type === 'goto' && !stp.hidden) return { lat: stp.lat, lon: stp.lon, name: stp.name };
    return null;   // 숨은 장소와 입지 고르기는 핀 없이 설명만 보여 줘요
  }
  const ourName = (name) => RPG_NPCS.some((n) => name === `${n.name} · ${n.place}`) || RPG_QUESTS.some((q) => q.steps.some((s) => s.name === name));
  function track(id) {
    if (!Q()) return;
    Q().tracked = id && status(id) === 'active' ? id : null; RPG.persist();
    const t = target(Q().tracked);
    if (t) W().setWaypoint(t.lat, t.lon, t.name);
    else { const wp = W().waypoint(); if (wp && ourName(wp.name)) W().clearWaypoint(); }
    refresh();
  }
  // 의뢰인에게 길 안내(아직 받지 않은 퀘스트)
  function guideTo(npcId) { const n = NPC[npcId]; if (n) W().setWaypoint(n.lat, n.lon, `${n.name} · ${n.place}`); }
  let blocked = '';
  GE.mod('mission', (wpName) => {
    const id = Q() && Q().tracked, stp = id && stepOf(id); if (!stp) return null;
    const t = target(id);
    if (wpName && (!t || wpName !== t.name)) return null;   // 직접 고른 목적지가 있으면 그것을 보여 줘요
    const q = QUEST[id], s = st(id);
    let hint = stp.hint;
    if (stp.type === 'talk' && stp.need && !RPGInv.has(stp.need)) hint = `${itemName(stp.need)}이(가) 필요해요 · ${hint}`;
    if (stp.type === 'goto' && s.stayT > 0) hint = `⏳ ${stp.stayText || '머무는 중'} ${Math.min(stp.stay, Math.floor(s.stayT))}/${stp.stay}초 · 이곳을 떠나지 마세요`;
    else if (stp.type === 'goto' && blocked) hint = blocked;
    return { title: `📜 ${q.title} (${s.step + 1}/${q.steps.length})`, hint };
  });
  function refresh() { if (W()) W().renderMission(); RPG.emit('change'); if (isOpen()) render(); }

  // ---------------------------------------------------------------- 장소 도착(goto): 실제 시간으로 머문 시간을 재요
  let lastT = 0, warnT = 0;
  GE.on('tick', () => {
    const now = performance.now(), real = lastT ? Math.min(0.5, (now - lastT) / 1000) : 0; lastT = now;
    if (!Q() || !RPGChar.char || W().paused() || W().flight() || W().globeView()) return;
    const p = W().pos();
    let blk = '';
    for (const q of RPG_QUESTS) {
      const s = st(q.id); if (!s || s.s !== 'active') continue;
      const stp = q.steps[s.step]; if (stp.type !== 'goto') continue;
      if (W().distKm(p.lat, p.lon, stp.lat, stp.lon) > stp.km) { if (s.stayT) { s.stayT = 0; refresh(); } continue; }
      const miss = (stp.needEquip || []).filter((i) => !RPGInv.isEquipped(i));
      if (miss.length) {
        blk = `${miss.map(itemName).join(', ')}을(를) 착용해야 더 오를 수 있어요 · 가방(I)에서 끼워요`;
        if (now - warnT > 8000) { warnT = now; W().toast(`⛔ ${esc(stp.name)}`, esc(blk)); W().sfx.wrong(); }
        continue;
      }
      if (stp.stay) {
        const before = Math.floor(s.stayT || 0); s.stayT = (s.stayT || 0) + real;
        if (Math.floor(s.stayT) !== before) W().renderMission();
        if (s.stayT < stp.stay) continue;
      }
      reached(q, stp);
    }
    if (blk !== blocked) { blocked = blk; W().renderMission(); }
  });
  function reached(q, stp) {
    if (stp.hidden) { W().toast(`🏝️ 숨은 장소 발견! <b>${esc(stp.name)}</b>`, '지리 단서를 따라 찾아냈어요', 'disc'); xp(50, `숨은 장소: ${stp.name}`); }
    else W().toast(`📍 ${esc(stp.name)} 도착`, esc(q.title));
    advance(q.id);
  }

  // ---------------------------------------------------------------- 입지 고르기(site): 서 있는 곳의 지리 조건을 재요
  const FACTOR = {
    volcanoFar: { icon: '🌋', name: '활화산에서 떨어진 거리', unit: 'km',
      ok: '분화 때 화산재·화산탄·화쇄류가 닿기 어려워요', no: (f) => `활화산 ${f.km}km 안쪽은 분화하면 화산재와 화쇄류 피해를 입기 쉬워요` },
    coastFar: { icon: '🌊', name: '바다에서 떨어진 거리', unit: 'km',
      ok: '지진 해일(쓰나미)과 폭풍 해일이 닿기 어려워요', no: (f) => `바다에서 ${f.km}km 안쪽의 낮은 땅은 지진 해일·폭풍 해일에 잠기기 쉬워요` },
    riverFar: { icon: '🏞️', name: '큰 강에서 떨어진 거리', unit: 'km',
      ok: '우기에 강물이 넘쳐도 물이 덜 닿아요', no: (f) => `큰 강에서 ${f.km}km 안쪽은 강물이 넘칠 때 가장 먼저 잠겨요` },
    elev: { icon: '⛰️', name: '땅 높이(해발)', unit: 'm',
      ok: '물에 잠길 걱정이 적고, 너무 험하지 않아 짓고 오가기 좋아요', no: (f, v) => (v < f.min ? `해발 ${f.min}m보다 낮은 땅은 물이 고이고 잠기기 쉬워요` : `해발 ${f.max}m보다 높은 곳은 너무 험해 짓고 오가기 어려워요`) },
  };
  const ringPts = (lat, lon, km, n = 24) => { const deg = km / 111.2, k = Math.max(0.05, Math.cos(lat * World.DEG)), out = []; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; out.push([lat + Math.sin(a) * deg, lon + (Math.cos(a) * deg) / k]); } return out; };
  function coastKm(lat, lon, max = 150) {
    if (W().isWater(lat, lon)) return 0;
    for (let km = 5; km <= max; km += 5) if (ringPts(lat, lon, km).some(([a, b]) => W().isWater(a, b))) return km;
    return Infinity;
  }
  function riverKm(lat, lon, maxKm = 100) {
    let hi = maxKm / 111.2; if (!W().riverNear(lat, lon, hi)) return Infinity;
    let lo = 0; for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; if (W().riverNear(lat, lon, m)) hi = m; else lo = m; }
    const rv = W().riverNear(lat, lon, hi); return { km: hi * 111.2, name: rv ? rv.n : '' };
  }
  function measure(f, lat, lon) {
    if (f.kind === 'volcanoFar') { let best = Infinity, nm = ''; for (const v of W().volcanoes) { const d = W().distKm(lat, lon, v.lat, v.lon); if (d < best) { best = d; nm = v.name; } } return { v: best, note: nm ? `가장 가까운 활화산: ${nm}` : '' }; }
    if (f.kind === 'coastFar') return { v: coastKm(lat, lon) };
    if (f.kind === 'riverFar') { const r = riverKm(lat, lon); return r === Infinity ? { v: Infinity } : { v: r.km, note: r.name ? `가장 가까운 강: ${r.name}` : '' }; }
    if (f.kind === 'elev') return { v: W().elevMeters(lat, lon) };
    return { v: NaN };
  }
  function evaluate(stp, lat, lon) {
    const country = W().countryAt(lat, lon);
    const rows = stp.factors.map((f) => {
      const m = measure(f, lat, lon), def = FACTOR[f.kind];
      const ok = f.kind === 'elev' ? m.v >= f.min && m.v <= f.max : m.v >= f.km;
      const val = m.v === Infinity ? `${f.kind === 'coastFar' ? 150 : 100}km 넘게` : f.kind === 'elev' && m.v > 0 && m.v <= 25 ? '25m 이하' : `${Math.round(m.v).toLocaleString('ko-KR')}${def.unit}`;
      const want = f.kind === 'elev' ? `${f.min}~${f.max.toLocaleString('ko-KR')}m` : `${f.km}km 이상`;
      return { kind: f.kind, icon: def.icon, name: def.name, ok, val, want, note: m.note || '', why: ok ? def.ok : def.no(f, m.v) };
    });
    const n = rows.filter((r) => r.ok).length;
    return { country, inCountry: country === stp.country, rows, n, pass: country === stp.country && n >= (stp.pass || rows.length), need: stp.pass || rows.length };
  }
  // 지금 할 일이 입지 고르기인 퀘스트(서 있는 나라와 같을 때)
  function siteHere() {
    if (!Q() || !RPGChar.char) return null;
    const country = W().here().country;
    for (const q of RPG_QUESTS) { const stp = stepOf(q.id); if (stp && stp.type === 'site' && country === stp.country) return { q, step: stp }; }
    return null;
  }
  let report = null;
  function chooseSite() {
    const sh = siteHere(); if (!sh) return null;
    const p = W().pos(), r = evaluate(sh.step, p.lat, p.lon), s = st(sh.q.id);
    s.tries = (s.tries || 0) + 1;
    report = { q: sh.q, step: sh.step, r, lat: p.lat, lon: p.lon };
    if (r.pass) {
      s.site = { lat: +p.lat.toFixed(3), lon: +p.lon.toFixed(3), ok: r.n, tries: s.tries };
      xp(40 * r.n, `입지 고르기: ${sh.step.name}`);
      RPG.persist();
    } else RPG.persist();
    open('report');
    if (r.pass) W().sfx.right(); else W().sfx.wrong();
    return r;
  }

  // ---------------------------------------------------------------- 창: 퀘스트 기록 · 입지 보고서
  const css = document.createElement('style');
  css.textContent = `
#qModal .sheet{width:min(760px,100%)}
.q-card{border:2px solid var(--line);border-radius:14px;padding:10px 12px;background:#fffdf7;margin:8px 0;line-height:1.5;font-size:14px}
.q-card.active{border-color:#e6c25a;background:#fff6da}
.q-card.done{opacity:.8;background:#f2f7ee;border-color:#b9d6a8}
.q-card .hd{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
.q-card .hd b{font:18px var(--display);font-weight:400}
.q-card .rg{font-size:12.5px;color:var(--muted)}
.q-card .chip{font-size:12px;border-radius:999px;padding:0 8px;background:#e8f3ff;border:1px solid #b8d4f0}
.q-card .chip.c{background:#eef7e6;border-color:#c3dfb0}
.q-card .chip.on{background:#ffe9a8;border-color:#e6c25a}
.q-card ol{margin:6px 0 4px;padding-left:22px}
.q-card li{margin:2px 0}
.q-card li.d{color:var(--muted);text-decoration:line-through}
.q-card li.n{font-weight:700}
.q-card .acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.q-card .acts .btn{font-size:13px;padding:3px 10px}
.q-rep{width:100%;border-collapse:collapse;margin:8px 0;font-size:14px}
.q-rep td{border-bottom:1px dashed var(--line);padding:6px 4px;vertical-align:top}
.q-rep td.v{font:16px var(--display);white-space:nowrap;text-align:right}
.q-rep small{display:block;color:var(--muted)}
.q-res{font:20px var(--display);text-align:center;margin:8px 0}
.q-npcs{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:6px}
`;
  document.head.appendChild(css);
  const modal = document.createElement('div');
  modal.id = 'qModal'; modal.className = 'modal'; modal.hidden = true;
  modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
  modal.innerHTML = '<div class="sheet" id="qSheet"></div>';
  document.body.appendChild(modal);
  let view = 'log';
  const isOpen = () => !modal.hidden;
  GE.mod('busy', () => (isOpen() ? true : null));
  function open(v = 'log') {
    if (!W() || !RPGChar.char) return;
    view = v; render(); modal.hidden = false; W().setPaused(true);
    modal.setAttribute('aria-label', v === 'report' ? '입지 보고서' : '퀘스트 기록');
  }
  function close() { if (!isOpen()) return; modal.hidden = true; W().setPaused(false); W().focusGame(); if (view === 'report' && report && report.r.pass) { const q = report.q; report = null; advance(q.id); } }
  function render() { $('#qSheet').innerHTML = view === 'report' ? reportHTML() : logHTML(); }
  const closeBtn = () => `<button class="btn close" data-close aria-label="닫기">✕</button>`;
  function stepLine(q, stp, i, cur, done) {
    if (done || i < cur) return `<li class="d">${esc(stp.hint)}</li>`;
    if (i === cur) return `<li class="n">▶ ${esc(stp.hint)}${stp.need && !RPGInv.has(stp.need) && stp.type === 'talk' ? ` <span class="chip">${esc(itemName(stp.need))} 필요</span>` : ''}${stp.recommend ? ` <span class="chip">추천 장비: ${esc(stp.recommend.map(itemName).join(', '))}</span>` : ''}${stp.needEquip ? ` <span class="chip on">필수 장비: ${esc(stp.needEquip.map(itemName).join(', '))}</span>` : ''}</li>`;
    return `<li style="color:var(--muted)">…</li>`;
  }
  function questCard(q) {
    const s = st(q.id), stt = status(q.id), giver = NPC[q.giver], lv = RPGChar.char.level;
    const tr = Q().tracked === q.id;
    let h = `<div class="q-card ${stt}" data-q="${q.id}"><div class="hd"><b>${stt === 'done' ? '🏅' : '📜'} ${esc(q.title)}</b><span class="rg">${esc(q.regionName)} · 권장 Lv.${q.level}${stt === 'avail' && lv < q.level ? ' (조금 어려울 수 있어요)' : ''}</span>
      ${stt === 'active' ? `<span class="chip on">${tr ? '📍 추적 중' : '진행 중'} ${s.step + 1}/${q.steps.length}</span>` : stt === 'done' ? `<span class="chip c">${s.done} 완료</span>` : '<span class="chip">받을 수 있어요</span>'}</div>
      <div>${esc(q.summary)}</div><div class="rpg-chips" style="margin:4px 0">${q.concepts.map((c) => `<span class="chip c">📘 ${esc(c)}</span>`).join(' ')}</div>`;
    if (stt === 'avail') h += `<div>🧭 의뢰인: <b>${esc(giver.name)}</b>(${esc(giver.role)}) · ${esc(giver.place)}, ${esc(W().countryAt(giver.lat, giver.lon) || q.regionName)}</div>`;
    else h += `<ol>${q.steps.map((stp, i) => stepLine(q, stp, i, s.step, stt === 'done')).join('')}</ol>`;
    if (stt === 'done' && s.site) h += `<div>📍 고른 곳: 위도 ${s.site.lat}°, 경도 ${s.site.lon}° · 조건 ${s.site.ok}개 충족</div>`;
    h += `<div>🎁 보상: ⭐ ${q.reward.xp} XP${(q.reward.items || []).length ? ' · ' + esc(q.reward.items.map(itemName).join(', ')) : ''}</div><div class="acts">`;
    if (stt === 'avail') h += `<button class="btn" data-guide="${giver.id}">📍 의뢰인에게 길 안내</button>`;
    if (stt === 'active') h += tr ? `<button class="btn" data-untrack>추적 그만하기</button>` : `<button class="btn primary" data-track="${q.id}">📍 이 퀘스트 추적</button>`;
    return h + `</div></div>`;
  }
  function logHTML() {
    const order = { active: 0, avail: 1, done: 2 };
    const list = [...RPG_QUESTS].sort((a, b) => order[status(a.id)] - order[status(b.id)]);
    const nd = list.filter((q) => status(q.id) === 'done').length, met = Q().met, heard = Q().heard;
    return `${closeBtn()}<h2>📜 퀘스트 기록 <small style="font:15px var(--body);color:var(--muted)">완료 ${nd}/${RPG_QUESTS.length}</small></h2>
      <p>세계 곳곳의 사람들이 지리 지식이 필요한 문제를 안고 있어요. 머리 위에 <b style="color:#d99a00">!</b>가 뜬 사람에게 다가가 <b>F</b>(💬 대화)로 이야기를 나눠요. <b style="color:#2f7fd0">?</b>는 지금 할 일이 그 사람에게 있다는 뜻이에요.</p>
      ${list.map(questCard).join('')}
      <h3>🤝 만난 사람 ${Object.keys(met).length}/${RPG_NPCS.length}</h3><div class="q-npcs">${RPG_NPCS.map((n) => met[n.id]
        ? `<div class="rpg-card"><b>${esc(n.name)}</b> <small style="color:var(--muted)">${esc(n.role)}</small><br>📍 ${esc(n.place)} · 💡 이야기 ${(heard[n.id] || []).length}/${n.info.length}</div>`
        : `<div class="rpg-card no"><b>???</b><br>📍 ${esc(n.place)}</div>`).join('')}</div>`;
  }
  function reportHTML() {
    const { q, step, r } = report;
    const rows = r.rows.map((x) => `<tr><td>${x.ok ? '✅' : '❌'} ${x.icon} <b>${esc(x.name)}</b><small>${esc(x.why)}${x.note ? ` · ${esc(x.note)}` : ''}</small></td><td class="v">${esc(x.val)}<small>기준 ${esc(x.want)}</small></td></tr>`).join('');
    const res = !r.inCountry ? `🚫 ${esc(step.country)} 땅에서 골라야 해요`
      : r.pass ? `🎉 좋은 자리예요! 조건 ${r.n}/${r.rows.length}개 충족`
      : `🤔 조건이 ${r.n}/${r.rows.length}개만 맞아요 · ${r.need}개 이상 맞는 곳을 찾아봐요`;
    return `${closeBtn()}<h2>📍 ${esc(step.name)} 입지 보고서</h2><p>${esc(q.title)} · 지금 선 곳: ${esc(r.country || '바다')} (위도 ${report.lat.toFixed(2)}°, 경도 ${report.lon.toFixed(2)}°)</p>
      <table class="q-rep">${rows}</table><div class="q-res">${res}</div>
      ${r.pass ? '<p>안전한 입지는 한 가지 조건만이 아니라 화산·바다·강·땅 높이를 함께 따져서 골라요.</p>' : '<p>미니맵과 지도(M)로 지형과 강·바다의 위치를 살펴보고, 다른 곳으로 옮겨서 다시 [여기로 정하기]를 눌러 보세요.</p>'}
      <div class="actions" style="justify-content:center"><button class="btn primary" data-close>${r.pass ? '확정하고 보고하러 가기' : '다른 곳 찾아보기'}</button></div>`;
  }
  modal.addEventListener('click', (e) => {
    if (e.target === modal) return close();
    const t = e.target.closest('button'); if (!t) return;
    const d = t.dataset;
    if (t.hasAttribute('data-close')) return close();
    if (d.track) { track(d.track); return; }
    if (t.hasAttribute('data-untrack')) { track(null); return; }
    if (d.guide) { guideTo(d.guide); close(); W().toast('📍 의뢰인에게 길 안내를 시작해요', '화면 아래 화살표를 따라가요'); }
  });
  GE.on('escape', () => { if (isOpen()) close(); });
  addEventListener('keydown', (e) => {
    if (!W() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isOpen()) { if (e.code === 'KeyL' && view === 'log') close(); return; }
    if (W().uiBusy() || $('#hud').hidden) return;
    if (e.code === 'KeyL') open('log');
  });
  function mountHud() {
    const tools = $('#tools'); if (!tools || $('#bQuest')) return;
    const b = document.createElement('button'); b.className = 'btn'; b.id = 'bQuest'; b.title = '퀘스트 기록 (L)'; b.innerHTML = '📜<span class="lbl"> 퀘스트</span>';
    const bag = $('#bBag'); if (bag) bag.after(b); else tools.prepend(b);
    b.onclick = () => open('log');
  }
  RPG.on('ready', () => { setTimeout(mountHud, 0); });
  GE.on('start', () => { mountHud(); const id = Q() && Q().tracked; if (id) track(id); else W().renderMission(); });
  RPG.on('created', () => setTimeout(() => W().toast('📜 퀘스트를 받아 보세요', 'L 퀘스트 기록에서 의뢰인에게 길 안내를 받을 수 있어요'), 3600));

  return { QUEST, NPC, status, stepOf, talksFor, marker, accept, advance, flag, hasFlag, choiceXp, track, guideTo, target, evaluate, siteHere, chooseSite,
    open, close, isOpen, get state() { return Q(); }, get report() { return report; } };
})();
