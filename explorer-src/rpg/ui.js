// ---------------------------------------------------------------- WORLD EXPLORER: RPG 화면 (캐릭터 만들기 · 캐릭터 창 · 가방 · 경험치 알림)
// 단축키: C 캐릭터, I 가방, Esc 닫기. 휴대폰에서는 위쪽 버튼으로 열어요.
const RPGUI = window.RPGUI = (() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const W = () => RPG.world;

  // ---------------------------------------------------------------- 모양
  const css = document.createElement('style');
  css.textContent = `
#bChar{display:flex;align-items:center;gap:6px;padding:4px 12px 4px 8px}
#bChar .lv{font:15px var(--display)}
#bChar .xpb{display:block;width:64px;height:7px;border-radius:9px;background:#efe2c6;overflow:hidden}
#bChar .xpb i{display:block;height:100%;background:linear-gradient(90deg,#ffcf5a,#f0a63a);border-radius:9px;transition:width .4s}
#bChar.free{background:#ffe9a8;border-color:#e6c25a}
#xpFeed{position:absolute;right:max(12px,env(safe-area-inset-right));top:calc(max(10px,env(safe-area-inset-top)) + 52px);display:flex;flex-direction:column;align-items:flex-end;gap:4px;pointer-events:none;z-index:5}
.xpp{background:#fffdf5;border:2px solid #e6c25a;border-radius:999px;padding:2px 10px;font:14px var(--display);color:#8a5a12;animation:pop .3s ease-out;box-shadow:0 3px 8px rgba(0,0,0,.15)}
.xpp small{font:12px var(--body);color:var(--muted);margin-left:4px}
.xpp.out{opacity:0;transform:translateY(-6px);transition:.5s}
#rpgModal .sheet{width:min(720px,100%)}
.rpg-jobs{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px;margin:10px 0}
.rpg-job{border:2px solid var(--line);border-bottom-width:4px;border-radius:14px;background:#fffdf7;padding:10px;text-align:left;font:inherit;color:inherit;cursor:pointer;line-height:1.45}
.rpg-job.on{background:#ffe9a8;border-color:#e6c25a}
.rpg-job b{font:18px var(--display);font-weight:400}
.rpg-job .em{font-size:26px;float:right}
.rpg-job small{display:block;font-size:13px;color:var(--muted)}
.rpg-job .perk{display:block;margin-top:4px;font-size:13px}
.rpg-name{font:17px var(--body);padding:8px 12px;border:2px solid var(--line);border-radius:12px;width:min(260px,100%);background:#fffdf7;color:var(--ink)}
.rpg-head{display:flex;gap:12px;align-items:center;margin:8px 0}
.rpg-head .big{font-size:44px;line-height:1}
.rpg-head .nm{font:22px var(--display)}
.rpg-head .tt{display:inline-block;background:#ffe9a8;border:1px solid #e6c25a;border-radius:999px;padding:0 8px;font-size:13px;margin-left:6px;vertical-align:3px}
.rpg-xp{height:12px;border-radius:9px;background:#efe2c6;overflow:hidden;margin:4px 0}
.rpg-xp i{display:block;height:100%;background:linear-gradient(90deg,#ffcf5a,#f0a63a)}
.rpg-stats{display:grid;gap:6px;margin:8px 0}
.rpg-stat{display:grid;grid-template-columns:30px 64px 44px 1fr auto;gap:8px;align-items:center;border:2px solid var(--line);border-radius:12px;padding:6px 10px;background:#fffdf7;font-size:13.5px;line-height:1.4}
.rpg-stat .ic{font-size:20px}.rpg-stat b{font:16px var(--display);font-weight:400}.rpg-stat .v{font:20px var(--display);text-align:center}
.rpg-stat .btn{padding:2px 10px}
.rpg-chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
.rpg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px;margin:8px 0}
.rpg-card{border:2px solid var(--line);border-radius:12px;padding:8px 10px;background:#fffdf7;font-size:13.5px;line-height:1.45}
.rpg-card.no{opacity:.5;filter:grayscale(.8);border-style:dashed;background:#f4efe8}
.rpg-card .top{display:flex;gap:8px;align-items:center}
.rpg-card .em{font-size:28px;line-height:1}
.rpg-card b{font:16px var(--display);font-weight:400}
.rpg-card .n{margin-left:auto;font:15px var(--display);color:var(--muted)}
.rpg-card .env{display:inline-block;font-size:12px;background:#e8f3ff;border-radius:6px;padding:0 6px;margin:3px 0}
.rpg-card .geo{display:block;font-size:12px;color:#3c7a4a}
.rpg-card .acts{display:flex;gap:6px;margin-top:6px;flex-wrap:wrap}
.rpg-card .acts .btn{font-size:13px;padding:3px 10px}
.rpg-card.eq{border-color:#e6c25a;background:#fff6da}
.rpg-slots{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin:8px 0}
.rpg-slot{border:2px dashed var(--line);border-radius:12px;padding:6px;text-align:center;font-size:12.5px;background:#fffdf7;min-height:70px}
.rpg-slot.on{border-style:solid;border-color:#e6c25a;background:#fff6da}
.rpg-slot .em{display:block;font-size:26px}
.rpg-ach{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px}
.rpg-tbl{width:100%;border-collapse:collapse;font-size:14px;margin:6px 0}
.rpg-tbl td{border-bottom:1px dashed var(--line);padding:5px 4px}
.rpg-tbl td:last-child{text-align:right;font:16px var(--display)}
@media (max-width:640px),(max-height:520px){#bChar .xpb{width:40px}.rpg-slots{grid-template-columns:repeat(3,1fr)}.rpg-stat{grid-template-columns:26px 54px 36px 1fr auto}}
`;
  document.head.appendChild(css);
  const modal = document.createElement('div');
  modal.id = 'rpgModal'; modal.className = 'modal'; modal.hidden = true;
  modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
  modal.innerHTML = '<div class="sheet" id="rpgSheet"></div>';
  document.body.appendChild(modal);
  const feed = document.createElement('div'); feed.id = 'xpFeed'; feed.setAttribute('aria-live', 'polite');

  let view = null, tab = 'c', pickJob = null;   // view: create | char | bag
  const isOpen = () => !modal.hidden;
  GE.mod('busy', () => (isOpen() ? true : null));
  function open(v, t) {
    if (!W()) return;
    if (v !== 'create' && !RPGChar.char) v = 'create';
    view = v; if (t) tab = t;
    render(); modal.hidden = false; W().setPaused(true);
    modal.setAttribute('aria-label', v === 'bag' ? '가방' : v === 'create' ? '캐릭터 만들기' : '캐릭터');
  }
  function close() {
    if (view === 'create' && !RPGChar.char) return;   // 캐릭터를 만들어야 시작할 수 있어요
    modal.hidden = true; view = null; W().setPaused(false); W().focusGame();
  }

  // ---------------------------------------------------------------- 윗줄 버튼
  function mountHud() {
    const tools = $('#tools'); if (!tools || $('#bChar')) return;
    const bc = document.createElement('button'); bc.className = 'btn'; bc.id = 'bChar'; bc.title = '캐릭터 (C)';
    const bb = document.createElement('button'); bb.className = 'btn'; bb.id = 'bBag'; bb.title = '가방 (I)'; bb.innerHTML = '🎒<span class="lbl"> 가방</span>';
    tools.prepend(bb); tools.prepend(bc);
    bc.onclick = () => open('char', 'c'); bb.onclick = () => open('bag');
    $('#hud').appendChild(feed);
    hud();
  }
  function hud() {
    const b = $('#bChar'); if (!b) return;
    const c = RPGChar.char, j = RPGChar.job();
    if (!c) { b.innerHTML = '👤<span class="lbl"> 캐릭터</span>'; b.classList.remove('free'); return; }
    const pct = c.level >= RPG_MAX_LEVEL ? 100 : Math.min(100, (c.xp / rpgXpNeed(c.level)) * 100);
    b.innerHTML = `<span>${j.icon}</span><span class="lv">Lv.${c.level}</span><span class="xpb" aria-label="경험치 ${Math.round(pct)}%"><i style="width:${pct.toFixed(1)}%"></i></span>`;
    b.classList.toggle('free', c.free > 0);
    b.title = `${c.name} · ${j.name} · 경험치 ${c.xp}/${rpgXpNeed(c.level)}${c.free ? ` · 올릴 능력치 ${c.free}점` : ''} (C)`;
  }

  // ---------------------------------------------------------------- 그리기
  function render() {
    const sh = $('#rpgSheet');
    sh.innerHTML = view === 'create' ? createHTML() : view === 'bag' ? bagHTML() : charHTML();
    if (view === 'create') { const inp = $('#rpgName'); if (inp && !inp.value) inp.value = ''; }
  }
  const closeBtn = () => `<button class="btn close" data-close aria-label="닫기">✕</button>`;

  function createHTML() {
    const jobs = RPG_JOBS.map((j) => `<button class="rpg-job ${pickJob === j.id ? 'on' : ''}" data-job="${j.id}" aria-pressed="${pickJob === j.id}">
      <span class="em">${j.icon}</span><b>${esc(j.name)}</b><small>${esc(j.d)}</small>
      <span class="perk">✨ <b style="font-size:14px">${esc(j.perk.name)}</b> · ${esc(j.perk.d)}</span>
      <small>${RPG_STATS.map((s) => `${s.icon}${j.base[s.id]}`).join(' ')}</small></button>`).join('');
    return `<h2>🧭 국제지리탐사대에 오신 것을 환영해요</h2>
      <p>세계 곳곳에서 기후 이상, 환경 파괴, 자연재해, 자원 부족 문제가 일어나고 있어요. 신입 탐험가로서 세계를 누비며 지리 지식으로 문제를 해결해 주세요.</p>
      <h3>탐험가 이름</h3><input class="rpg-name" id="rpgName" maxlength="12" placeholder="이름(12자까지)" autocomplete="off">
      <h3>직업 고르기</h3><div class="rpg-jobs">${jobs}</div>
      <p style="font-size:13.5px;color:var(--muted)">직업마다 처음 능력치와 특수 능력이 달라요. 레벨이 오르면 직업의 주 능력치가 자라고, 남는 점수는 원하는 능력치에 줄 수 있어요.</p>
      <div class="actions" style="justify-content:center"><button class="btn primary" data-create ${pickJob ? '' : 'disabled'}>탐사 시작</button></div>`;
  }

  function charHTML() {
    const c = RPGChar.char, j = RPGChar.job(), need = rpgXpNeed(c.level), max = c.level >= RPG_MAX_LEVEL;
    const nA = Object.keys(c.achievements).length;
    const tabs = [['c', '👤 캐릭터'], ['a', `🏆 업적 ${nA}/${RPG_ACHIEVEMENTS.length}`], ['r', '🗒️ 탐험 기록'], ['s', '💾 저장']];
    let h = `${closeBtn()}<div class="rpg-head"><span class="big">${j.icon}</span><div><span class="nm">${esc(c.name)}</span><span class="tt">${esc(c.title)}</span><br>
      ${esc(j.name)} · <b>Lv.${c.level}</b> · 경험치 ${max ? '최고 레벨' : `${c.xp.toLocaleString('ko-KR')} / ${need.toLocaleString('ko-KR')}`} <small style="color:var(--muted)">(누적 ${c.totalXp.toLocaleString('ko-KR')})</small></div></div>
      <div class="rpg-xp"><i style="width:${max ? 100 : Math.min(100, (c.xp / need) * 100).toFixed(1)}%"></i></div>
      <div class="tabs">${tabs.map(([k, n]) => `<button class="btn ${tab === k ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('')}</div>`;
    if (tab === 'a') {
      h += `<p>업적을 달성하면 경험치와 <b>칭호</b>를 받아요.</p><div class="rpg-ach">` + RPG_ACHIEVEMENTS.map((a) => {
        const got = c.achievements[a.id];
        return `<div class="rpg-card ${got ? '' : 'no'}"><div class="top"><span class="em">${got ? a.icon : '🔒'}</span><b>${esc(a.name)}</b></div>${esc(a.d)}${a.title ? `<span class="geo">칭호 「${esc(a.title)}」</span>` : ''}${got ? `<small style="color:var(--muted)">${got} 달성</small>` : ''}</div>`;
      }).join('') + `</div>`;
    } else if (tab === 'r') {
      const s = RPGChar.summary(), M = RPG.data.log.marks, contNames = { asia: '아시아', europe: '유럽', africa: '아프리카', namerica: '북아메리카', samerica: '남아메리카', oceania: '오세아니아', antarctica: '남극' };
      const rows = [['🏳️ 방문한 나라', s.countries], ['🌡️ 지나간 기후', `${s.climates} / 14`], ['🌍 밟은 대륙', `${s.continents} / 7`], ['⛰️ 지나간 지형', s.geos], ['🌊 항해한 바다', s.oceans], ['✈️ 내린 공항', s.airports], ['🃏 기후 카드', `${s.cards} / ${CLIMATE_CARDS.length}`], ['🏛️ 랜드마크', `${s.landmarks} / ${HUMAN_LANDMARKS.length}`], ['📚 도감 기록(8종 합계)', s.codex]];
      const lines = [['equator', '적도'], ['tropicN', '북회귀선'], ['tropicS', '남회귀선'], ['arcticN', '북극권'], ['arcticS', '남극권']];
      h += `<table class="rpg-tbl">${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>
        <h3>건넌 위도선</h3><div class="rpg-chips">${lines.map(([k, n]) => `<span class="btn ${M[k] ? 'on' : ''}" style="cursor:default">${M[k] ? '✅' : '⬜'} ${n}</span>`).join('')}</div>
        <h3>밟은 대륙</h3><div class="rpg-chips">${Object.entries(contNames).map(([k, n]) => `<span class="btn ${RPG.data.log.continents[k] ? 'on' : ''}" style="cursor:default">${n}</span>`).join('')}</div>`;
    } else if (tab === 's') {
      h += `<p>진행 상황은 이 브라우저에 <b>자동으로 저장</b>돼요(위치는 20초마다, 경험치·아이템·업적은 바로). 다른 컴퓨터에서 이어 하려면 기록을 파일로 내보낸 뒤 그 컴퓨터에서 불러오세요.</p>
        <div class="actions"><button class="btn" data-export>📤 기록 내보내기</button><button class="btn" data-import>📥 기록 불러오기</button><input type="file" id="rpgFile" accept=".json,application/json" hidden></div>
        <p style="font-size:13px;color:var(--muted)">지구본 탐험대(globe.html)의 기록은 처음 한 번 읽어 오기만 하고 고치지 않아요.</p>`;
    } else {
      h += `<h3>✨ 특수 능력 · ${esc(j.perk.name)}</h3><p>${esc(j.perk.d)}</p>
        <h3>능력치 ${c.free ? `<span class="tt" style="font-size:14px">올릴 점수 ${c.free}점</span>` : ''}</h3><div class="rpg-stats">` +
        RPG_STATS.map((s) => `<div class="rpg-stat"><span class="ic">${s.icon}</span><b>${s.name}</b><span class="v">${c.stats[s.id] || 0}</span><span>${esc(s.d)}</span>${c.free ? `<button class="btn" data-spend="${s.id}" aria-label="${s.name} 올리기">＋</button>` : '<span></span>'}</div>`).join('') +
        `</div><h3>칭호</h3><div class="rpg-chips">${c.titles.map((t) => `<button class="btn ${t === c.title ? 'on' : ''}" data-title="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
    }
    return h;
  }

  function bagHTML() {
    const inv = RPGInv.inv;
    let h = `${closeBtn()}<h2>🎒 가방</h2><p>기후와 지형에 맞는 장비를 갖추면 험한 곳도 탐험할 수 있어요. 장비 효과는 <b>생존 시스템</b>과 함께 켜져요.</p>
      <h3>장비 칸</h3><div class="rpg-slots">` + RPG_SLOTS.map((s) => {
      const id = inv.equip[s.id], it = id && RPGInv.ITEM[id];
      return `<div class="rpg-slot ${it ? 'on' : ''}"><span class="em">${it ? it.icon : s.icon}</span><b>${s.name}</b><br>${it ? esc(it.name) : '<span style="color:var(--muted)">비어 있음</span>'}</div>`;
    }).join('') + `</div><h3>가진 것 · 모을 것</h3><div class="rpg-grid">`;
    const items = [...RPG_ITEMS].sort((a, b) => (RPGInv.has(b.id) - RPGInv.has(a.id)));
    for (const it of items) {
      const n = RPGInv.count(it.id), eq = RPGInv.isEquipped(it.id);
      if (!n && it.quest) continue;   // 퀘스트 물건은 가지고 있을 때만 보여요
      if (!n) { h += `<div class="rpg-card no"><div class="top"><span class="em">❔</span><b>${esc(it.name)}</b></div>${it.env ? `<span class="env">${esc(it.env)}</span>` : ''}<span class="geo">${howToGet(it.id)}</span></div>`; continue; }
      const acts = it.slot ? (eq ? `<button class="btn" data-unequip="${it.slot}">빼기</button>` : `<button class="btn" data-equip="${it.id}">${RPG_SLOTS.find((s) => s.id === it.slot).name} 칸에 끼우기</button>`)
        : it.use ? `<button class="btn" data-use="${it.id}" ${GE.has('rpg:use') ? '' : 'disabled title="생존 시스템과 함께 쓸 수 있어요"'}>사용</button>` : '';
      h += `<div class="rpg-card ${eq ? 'eq' : ''}"><div class="top"><span class="em">${it.icon}</span><b>${esc(it.name)}</b><span class="n">${it.stack ? '×' + n : eq ? '착용 중' : ''}</span></div>
        ${it.env ? `<span class="env">🌍 ${esc(it.env)}</span>` : ''}${it.quest ? '<span class="env" style="background:#fff0c2">📜 퀘스트 물건</span>' : ''}<div>${esc(it.d)}</div><span class="geo">📘 관련 개념: ${esc(it.geo)}</span><div class="acts">${acts}</div></div>`;
    }
    return h + `</div>`;
  }
  function howToGet(id) {
    for (const [lv, ids] of Object.entries(RPG_LEVEL_ITEMS)) if (ids.includes(id)) return `레벨 ${lv}이 되면 받아요`;
    const cards = Object.entries(RPG_CARD_ITEMS).filter(([, v]) => v === id).map(([k]) => k);
    if (cards.length) return `기후 카드 ${cards.join('·')}를 얻으면 받아요`;
    return '탐험하며 찾아보세요';
  }

  // ---------------------------------------------------------------- 누르기
  modal.addEventListener('click', (e) => {
    if (e.target === modal) return close();
    const t = e.target.closest('button'); if (!t) return;
    const d = t.dataset;
    if (t.hasAttribute('data-close')) return close();
    if (d.job) { pickJob = d.job; const nm = $('#rpgName') ? $('#rpgName').value : ''; render(); $('#rpgName').value = nm; return; }
    if (t.hasAttribute('data-create')) {
      if (!pickJob) return;
      RPGChar.create($('#rpgName').value, pickJob);
      const c = RPGChar.char, j = RPGChar.job();
      modal.hidden = true; view = null; W().setPaused(false); W().focusGame();
      W().toast(`${j.icon} ${W().esc(j.name)} <b>${W().esc(c.name)}</b>, 탐사 시작!`, '🎒 탐사대 지급품(나침반·지도·비상 식량·구급상자)을 가방에 넣었어요 · C 캐릭터 · I 가방', 'disc');
      return;
    }
    if (d.tab) { tab = d.tab; render(); return; }
    if (d.spend) { RPGChar.spend(d.spend); render(); return; }
    if (d.title) { RPGChar.setTitle(d.title); render(); return; }
    if (d.equip) { RPGInv.equip(d.equip); render(); return; }
    if (d.unequip) { RPGInv.unequip(d.unequip); render(); return; }
    if (d.use) { RPGInv.use(d.use); render(); return; }
    if (t.hasAttribute('data-export')) return exportSave();
    if (t.hasAttribute('data-import')) return $('#rpgFile').click();
  });
  modal.addEventListener('change', (e) => { if (e.target.id === 'rpgFile' && e.target.files[0]) importSave(e.target.files[0]); });
  modal.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'rpgName' && pickJob) $('#rpgSheet [data-create]').click(); });
  GE.on('escape', () => { if (isOpen()) close(); });
  addEventListener('keydown', (e) => {
    if (!W() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isOpen()) { if ((e.key === 'c' || e.key === 'C') && view === 'char') close(); else if ((e.key === 'i' || e.key === 'I') && view === 'bag') close(); return; }
    if (W().uiBusy() || $('#hud').hidden) return;
    if (e.code === 'KeyC') open('char', 'c');
    if (e.code === 'KeyI') open('bag');
  });

  // ---------------------------------------------------------------- 기록 내보내기·불러오기
  function exportSave() {
    const blob = new Blob([JSON.stringify({ game: 'WORLD EXPLORER', v: RPG.VERSION, exported: new Date().toISOString(), save: W().save() }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    const c = RPGChar.char; a.download = `world-explorer-${(c && c.name) || 'save'}-${RPG.today()}.json`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    W().toast('📤 기록을 파일로 내보냈어요', a.download);
  }
  function importSave(file) {
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const o = JSON.parse(rd.result);
        if (!o || o.game !== 'WORLD EXPLORER' || !o.save || typeof o.save !== 'object') throw new Error('WORLD EXPLORER 기록 파일이 아니에요');
        const c = o.save.rpg && o.save.rpg.char;
        if (!confirm(`이 기록을 불러올까요?${c ? `\n${c.name} · Lv.${c.level}` : ''}\n지금 이 브라우저의 기록은 덮어써져요.`)) return;
        localStorage.setItem(W().saveKey, JSON.stringify(o.save));
        location.reload();
      } catch (err) { W().toast('📥 불러오지 못했어요', W().esc(err.message || String(err))); }
    };
    rd.readAsText(file);
  }

  // ---------------------------------------------------------------- 알림
  function pill(text, sub) {
    const el = document.createElement('div'); el.className = 'xpp'; el.innerHTML = `${text}${sub ? `<small>${esc(sub)}</small>` : ''}`;
    feed.appendChild(el); while (feed.children.length > 4) feed.firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 550); }, 2600);
  }
  RPG.on('xp', (e) => pill(`+${e.n.toLocaleString('ko-KR')} XP`, e.why));
  RPG.on('level', (e) => {
    W().toast(`⭐ 레벨 ${e.level} 달성!`, '능력치가 자랐고, 올릴 점수 1점을 받았어요 · 👤 캐릭터 창(C)에서 올려요', 'disc');
    W().confetti(); W().sfx.mission();
  });
  RPG.on('achieve', (a) => { W().toast(`🏆 업적 달성! ${a.icon} <b>${esc(a.name)}</b>`, a.title ? `칭호 「${esc(a.title)}」를 얻었어요` : esc(a.d), 'disc'); });
  RPG.on('item', (e) => {
    if (e.why === '탐사대 지급품') return;
    const it = RPGInv.ITEM[e.id];
    W().toast(`🎒 ${it.icon} <b>${esc(it.name)}</b>${e.n > 1 ? ` ×${e.n}` : ''} 획득`, `${esc(e.why)}${it.env ? ` · ${esc(it.env)}에서 쓰여요` : ''}`);
  });
  RPG.on('mark', (e) => pill('🌐 ' + e.why));
  RPG.on('change', () => { hud(); if (isOpen() && view !== 'create') render(); });

  // ---------------------------------------------------------------- 시작
  RPG.on('ready', () => mountHud());
  GE.on('start', () => { mountHud(); if (!RPGChar.char) open('create'); });

  return { open, close, isOpen, render, exportSave, get view() { return view; } };
})();
