// ---------------------------------------------------------------- WORLD EXPLORER: 대화 창
// 처음 화면: 인사 → [퀘스트 이야기] · [지역 이야기(자연환경·산업·문화·경제)] · [작별].
// 퀘스트 대화에서 고른 선택지의 효과(표시·아이템·경험치)는 그 단계를 끝내는 선택지(done)를 고를 때 한꺼번에 기록돼요.
// 그래서 중간에 대화를 닫으면 아무것도 바뀌지 않고, 같은 정답을 여러 번 골라 경험치를 모을 수도 없어요.
// 단축키: 숫자 1~9 선택, Esc 닫기
const RPGTalk = window.RPGTalk = (() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const W = () => RPG.world;
  const css = document.createElement('style');
  css.textContent = `
#talkBox{position:fixed;left:50%;bottom:max(14px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(760px,calc(100vw - 20px));max-height:min(78vh,640px);overflow:auto;z-index:30;
  background:#fffdf5;border:3px solid #e6c25a;border-bottom-width:6px;border-radius:20px;padding:14px 16px;box-shadow:0 10px 30px rgba(0,0,0,.28);animation:pop .25s ease-out}
#talkBox .who{display:flex;gap:10px;align-items:center;margin-bottom:6px}
#talkBox .face{width:50px;height:50px;border-radius:50%;display:grid;place-items:center;font:24px var(--display);color:#fff;border:3px solid #fff;box-shadow:0 0 0 2px #e6c25a;flex:none}
#talkBox .nm{font:20px var(--display)}
#talkBox .rl{font-size:13px;color:var(--muted)}
#talkBox .say{font-size:16.5px;line-height:1.6;background:#fff;border:2px solid var(--line);border-radius:14px;padding:10px 12px;margin:4px 0 10px}
#talkBox .why{display:block;font-size:13.5px;color:#3c7a4a;margin-top:6px}
#talkBox .chs{display:grid;gap:6px}
#talkBox .ch{text-align:left;font:15px var(--body);line-height:1.45;padding:7px 12px;border-radius:12px;display:flex;gap:8px;align-items:baseline}
#talkBox .ch .k{font:13px var(--display);color:var(--muted);min-width:14px}
#talkBox .ch[disabled]{opacity:.55;cursor:not-allowed}
#talkBox .ch .req{margin-left:auto;font-size:12px;background:#f1e9da;border-radius:999px;padding:0 8px;white-space:nowrap}
#talkBox .ch .req.ok{background:#e4f3dc;color:#2f6b3a}
#talkBox .ch.q{border-color:#e6c25a;background:#fff6da}
#talkBox .ch.heard{color:var(--muted)}
#talkShade{position:fixed;inset:0;background:rgba(40,30,20,.18);z-index:29}
`;
  document.head.appendChild(css);
  const shade = document.createElement('div'); shade.id = 'talkShade'; shade.hidden = true;
  const box = document.createElement('div'); box.id = 'talkBox'; box.hidden = true;
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
  document.body.append(shade, box);

  let npc = null, mode = 'root', cur = null, dlg = null, node = null, say = '', why = '', pend = null, choices = [];
  const isOpen = () => !box.hidden;
  GE.mod('busy', () => (isOpen() ? true : null));

  function open(n) {
    if (!W() || !RPGChar.char || isOpen()) return;
    npc = n; mode = 'root'; say = n.greet; why = '';
    const Q = RPG.data.quest;
    if (!Q.met[n.id]) { Q.met[n.id] = RPG.today(); RPG.persist(); RPGChar.checkAchievements(); }
    RPG.emit('talk', { id: n.id });
    box.setAttribute('aria-label', `${n.name}와(과) 대화`);
    render(); box.hidden = false; shade.hidden = false; W().setPaused(true); W().sfx.open();
  }
  function close() {
    if (!isOpen()) return;
    box.hidden = true; shade.hidden = true; npc = null; cur = null; pend = null; W().setPaused(false); W().focusGame();
  }

  // ---------------------------------------------------------------- 선택지 조건
  function reqOf(c) {
    const n = c.need; if (!n) return null;
    if (n.stat) { const s = RPG_STATS.find((x) => x.id === n.stat); return { ok: RPGChar.stat(n.stat) >= n.min, label: `${s.icon} ${s.name} ${n.min} 필요` }; }
    if (n.job) { const j = RPGChar.JOB[n.job]; return { ok: RPGChar.char.job === n.job, label: `${j.icon} ${j.name}만` }; }
    if (n.flag) return { ok: !!(pend && pend.flags[n.flag]) || RPGQuest.hasFlag(cur.q.id, n.flag), hide: true };
    if (n.item) { const it = RPGInv.ITEM[n.item]; return { ok: RPGInv.has(n.item), label: `${it.icon} ${it.name} 필요` }; }
    return null;
  }

  // ---------------------------------------------------------------- 그리기
  function render() {
    const look = npc.look || {};
    choices = [];
    if (mode === 'root') {
      for (const tq of RPGQuest.talksFor(npc.id)) {
        const label = tq.kind === 'start' ? `📜 [새 퀘스트] ${tq.q.title}` : `📜 [${tq.q.title}] 이야기하기`;
        choices.push({ t: label, cls: 'q', fn: () => startQuestTalk(tq) });
      }
      const heard = RPG.data.quest.heard[npc.id] || [];
      npc.info.forEach((inf, i) => choices.push({ t: `💡 ${inf.tag} · ${inf.q}`, cls: heard.includes(i) ? 'heard' : '', fn: () => info(i) }));
      choices.push({ t: '👋 다음에 또 만나요', fn: close });
    } else if (mode === 'info') {
      choices.push({ t: '다른 이야기도 들려주세요', fn: () => { mode = 'root'; say = '또 무엇이 궁금한가요?'; why = ''; render(); } });
      choices.push({ t: '👋 고마워요, 다음에 또 만나요', fn: close });
    } else if (mode === 'need') {
      choices.push({ t: '알겠어요, 가져올게요', fn: close });
    } else if (mode === 'dlg') {
      node.c.forEach((c, i) => {
        const r = reqOf(c);
        if (r && r.hide && !r.ok) return;
        choices.push({ t: c.t, req: r && !r.hide ? r : null, disabled: !!(r && !r.ok), fn: () => pick(c, i) });
      });
    }
    box.innerHTML = `<div class="who"><span class="face" style="background:${esc(look.cloth || '#8a6')}">${esc(npc.name[0])}</span><div><div class="nm">${esc(npc.name)}</div><div class="rl">${esc(npc.role)} · ${esc(npc.place)}</div></div>
      <button class="btn close" data-close aria-label="대화 닫기" style="margin-left:auto">✕</button></div>
      ${cur && mode !== 'root' ? `<div class="rl" style="margin-bottom:4px">📜 ${esc(cur.q.title)} · ${esc(cur.q.regionName)}</div>` : ''}
      <div class="say">${esc(say)}${why ? `<span class="why">📘 ${esc(why)}</span>` : ''}</div>
      <div class="chs">${choices.map((c, i) => `<button class="btn ch ${c.cls || ''}" data-i="${i}" ${c.disabled ? 'disabled' : ''}><span class="k">${i + 1}</span><span>${esc(c.t)}</span>${c.req ? `<span class="req ${c.req.ok ? 'ok' : ''}">${esc(c.req.label)}</span>` : ''}</button>`).join('')}</div>`;
  }
  function info(i) {
    const inf = npc.info[i], Q = RPG.data.quest, heard = (Q.heard[npc.id] = Q.heard[npc.id] || []);
    mode = 'info'; say = inf.a; why = '';
    if (!heard.includes(i)) {
      heard.push(i); RPG.persist();
      RPGChar.gain(Math.round(RPG_XP.info * (1 + 0.02 * RPGChar.stat('mind'))), `${npc.name}의 이야기 · ${inf.tag}`);
    }
    render();
  }
  function startQuestTalk(tq) {
    cur = tq; why = '';
    if (tq.kind === 'talk' && tq.step.need && !RPGInv.has(tq.step.need)) {
      const it = RPGInv.ITEM[tq.step.need];
      mode = 'need'; say = `${it.icon} ${it.name}을(를) 가져와 주세요. 그게 있어야 이야기를 이어 갈 수 있어요.`; render(); return;
    }
    dlg = RPG_DIALOGS[tq.step.dialog]; pend = { flags: {}, xp: [], give: [], take: [] };
    go(dlg.start);
  }
  function go(k) { node = dlg.nodes[k]; mode = 'dlg'; say = node.t; render(); }
  function pick(c, i) {
    if (c.set) pend.flags[c.set] = true;
    if (c.xp) pend.xp.push({ key: `${cur.step.dialog}.${Object.keys(dlg.nodes).find((k) => dlg.nodes[k] === node)}.${i}`, n: c.xp });
    if (c.give) pend.give.push(c.give);
    if (c.take) pend.take.push(c.take);
    why = c.why || '';
    if (c.retry) { W().toast('💭 다른 방법을 생각해 봐요', '다시 말을 걸면 처음부터 이야기할 수 있어요'); return close(); }
    if (c.done) return finish();
    if (c.go) { const w = why; go(c.go); why = w; if (w) render(); return; }
    if (c.end) { mode = 'root'; cur = null; say = '또 무엇이 궁금한가요?'; render(); }
  }
  // 단계를 끝내요: 퀘스트 받기 → 표시·아이템·경험치 기록 → 다음 단계
  function finish() {
    const { q } = cur, p = pend;
    if (cur.kind === 'start') RPGQuest.accept(q.id);
    for (const f of Object.keys(p.flags)) RPGQuest.flag(q.id, f);
    for (const x of p.xp) RPGQuest.choiceXp(q.id, x.key, x.n, `${q.title} · 지리 지식`);
    for (const id of p.take) RPGInv.remove(id, 1);
    for (const id of p.give) RPGInv.add(id, 1, `퀘스트: ${q.title}`);
    close();
    RPGQuest.advance(q.id);
  }

  // ---------------------------------------------------------------- 누르기
  box.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.hasAttribute('data-close')) return close();
    const c = choices[+t.dataset.i]; if (c && !c.disabled) c.fn();
  });
  shade.addEventListener('click', () => close());
  GE.on('escape', () => { if (isOpen()) close(); });
  addEventListener('keydown', (e) => {
    if (!isOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= choices.length) { e.preventDefault(); const c = choices[n - 1]; if (!c.disabled) c.fn(); }
  });

  return { open, close, isOpen, get npc() { return npc; }, get mode() { return mode; }, get choices() { return choices.map((c) => ({ t: c.t, disabled: !!c.disabled })); }, choose: (i) => { const c = choices[i]; if (c && !c.disabled) c.fn(); } };
})();
