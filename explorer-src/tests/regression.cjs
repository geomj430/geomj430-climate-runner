#!/usr/bin/env node
// 회귀 테스트: WORLD EXPLORER(explorer.html)에서 지구본 탐험대 때부터 있던 기능이 그대로 동작하는지 확인해요.
// globe.html도 함께 넣으면 같은 항목으로 기준선을 확인해요(지구본 탐험대는 고치지 않아요).
//
// 준비(한 번만): 아무 폴더에서 `npm i playwright-core` 를 하고, 크롬(또는 크로미움)을 설치해 둬요.
// 실행: NODE_PATH=<playwright-core를 설치한 폴더>/node_modules node explorer-src/tests/regression.cjs [explorer.html globe.html ...]
//       크롬 위치가 다르면 CHROME=/path/to/chrome 을 붙여요. 화면 캡처는 SHOTS=폴더 를 붙이면 그 폴더에 남아요.
// 페이지마다 아래를 확인하고, 하나라도 틀리면 종료 코드 1로 끝나요.
//   콘솔 오류 없음 · 시작 화면 → 탐험 시작 · 위치 판정(나라·기후·고도) · 걷기와 배 전환 · 기후 카드와 랜드마크 발견
//   · 비행기 여행 · 저장 뒤 새로 고침 · 도감 열기 · 프레임 속도
//   WORLD EXPLORER는 여기에 더해 2단계(캐릭터·가방·저장)와 3단계(NPC·대화·퀘스트 다섯 개를 처음부터 끝까지), 4단계(도감 8종)를 확인해요
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..', '..');
const pages = process.argv.slice(2).length ? process.argv.slice(2) : ['explorer.html'];
const CHROME = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const SHOTS = process.env.SHOTS || '';
// GitHub Pages처럼 http로 열어요(file:// 은 크롬에서 저장 칸이 새로 고침 사이에 불안정해요)
const PORT = 8000 + Math.floor(Math.random() * 1000);

// [이름, 위도, 경도, 기대 나라(한국어), 기대 기후(14가지 코드)]
const PLACES = [
  ['마나우스', -3.12, -60.02, '브라질', 'Af'],
  ['리야드', 24.71, 46.68, '사우디아라비아', 'BW'],
  ['도쿄', 35.68, 139.69, '일본', 'Cfa'],
  ['라파스', -16.5, -68.15, '볼리비아', 'H'],
  ['하얼빈', 45.75, 126.65, '중국', 'Dw'],
];

async function runPage(browser, file, base) {
  const fails = [], notes = [];
  const ok = (cond, msg) => { (cond ? notes : fails).push((cond ? '✓ ' : '✗ ') + msg); };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, permissions: [] });
  const isExplorer = /explorer/.test(file);
  // WORLD EXPLORER는 지구본 탐험대 기록을 처음 한 번 읽어 와요: 미리 기록을 넣어 두고 확인해요(고치지 않아야 해요)
  const SEED = JSON.stringify({ pos: null, sound: false, cards: { Cfa: '2026.1.1' }, lms: { tajmahal: '2026.1.1' } });
  if (isExplorer) await ctx.addInitScript((seed) => { if (!localStorage.getItem('globe-explorer-v1')) localStorage.setItem('globe-explorer-v1', seed); }, SEED);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  // 글꼴(인터넷)과 favicon.ico 를 못 받은 것은 게임 오류가 아니라서 빼요
  page.on('console', (m) => { const u = (m.location() && m.location().url) || ''; if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|favicon\.ico|ERR_|net::/.test(m.text() + ' ' + u)) errors.push('console: ' + m.text() + (u ? ' @ ' + u : '')); });
  page.on('dialog', (d) => d.accept());
  const url = `${base}/${file}`;
  const shot = async (name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${path.basename(file, '.html')}-${name}.png`) }); } };

  await page.goto(url);
  await page.waitForSelector('#start:not([hidden])', { timeout: 180000 });
  ok(true, '로딩 끝, 시작 화면 표시');
  await shot('0-start');
  await page.click('#bStart');
  await page.waitForSelector('#hud:not([hidden])');
  ok(true, '탐험 시작 → HUD 표시');
  await page.waitForTimeout(1500);
  if (isExplorer) {
    // 2단계: 처음 시작하면 캐릭터 만들기 창이 떠요(게임은 잠시 멈춰요)
    const cm = await page.evaluate(() => ({ open: !document.querySelector('#rpgModal').hidden, view: RPGUI.view, paused: World.paused() }));
    ok(cm.open && cm.view === 'create' && cm.paused, '처음 시작 → 캐릭터 만들기 창, 게임 멈춤');
    await shot('0b-create');
    await page.click('[data-job="explorer"]');
    await page.fill('#rpgName', '테스트');
    await page.click('[data-create]');
    await page.waitForTimeout(500);
    const ch = await page.evaluate(() => ({ c: RPGChar.char, open: !document.querySelector('#rpgModal').hidden, paused: World.paused(), compass: RPGInv.count('compass'), ration: RPGInv.count('ration'), speed: GE.mul('speed', 'walk'), boat: GE.mul('speed', 'boat') }));
    ok(ch.c && ch.c.name === '테스트' && ch.c.job === 'explorer' && ch.c.level >= 1, `캐릭터 만들기: ${ch.c && ch.c.name} · ${ch.c && ch.c.job} · Lv.${ch.c && ch.c.level}`);
    ok(!ch.open && !ch.paused, '만들기 창 닫힘, 게임 다시 움직임');
    ok(ch.compass === 1 && ch.ration === 3, `탐사대 지급품: 나침반 ${ch.compass}, 비상 식량 ${ch.ration}`);
    ok(Math.abs(ch.speed - 1.1) < 1e-9 && ch.boat === 1, `탐험가 특수 능력: 걷기 속도 ×${ch.speed}, 배 ×${ch.boat}`);
  }

  // 위치 판정
  for (const [name, lat, lon, country, code] of PLACES) {
    const h = await page.evaluate(([la, lo]) => { const g = window.__game; g.setPos(la, lo); return g.here(); }, [lat, lon]);
    await page.waitForTimeout(400);
    const h2 = await page.evaluate(() => window.__game.here());
    ok(h2.country === country, `${name}: 나라 ${h2.country} (기대 ${country})`);
    ok(h2.code === code, `${name}: 기후 ${h2.code} (기대 ${code})`);
  }
  const lp = await page.evaluate(() => window.__game.here());
  ok(lp.elev < 1000, `하얼빈 해발 ${Math.round(lp.elev)}m (1,000m 미만)`);
  await page.evaluate(() => window.__game.setPos(-16.5, -68.15));
  await page.waitForTimeout(300);
  const lpz2 = await page.evaluate(() => window.__game.here());
  ok(lpz2.elev > 3000, `라파스 해발 ${Math.round(lpz2.elev)}m (3,000m 초과)`);
  await shot('1-lapaz');

  // 걷기: 앞으로 2초 → 위치가 바뀌어야 해요
  const before = await page.evaluate(() => { window.__game.setPos(36.02, 129.2, 0); return window.__game.P.toArray(); });
  await page.waitForTimeout(300);
  await page.keyboard.down('KeyW'); await page.waitForTimeout(2000); await page.keyboard.up('KeyW');
  const after = await page.evaluate(() => window.__game.P.toArray());
  const moved = Math.hypot(after[0] - before[0], after[1] - before[1], after[2] - before[2]);
  ok(moved > 1e-3, `W 키로 걷기: 이동 ${moved.toExponential(2)}`);

  // 바다 → 배
  await page.evaluate(() => window.__game.setPos(36.0, 131.0));
  await page.waitForTimeout(600);
  const sea = await page.evaluate(() => window.__game.here());
  ok(sea.onWater === true, `동해 위: 물 위 판정 ${sea.onWater} (${sea.ocean || ''})`);
  await shot('2-boat');

  // 기후 카드 발견(마나우스 Af)과 랜드마크 발견(경복궁)
  const key = isExplorer ? 'world-explorer-v1' : 'globe-explorer-v1';
  await page.evaluate(() => window.__game.setPos(-3.12, -60.02));
  await page.waitForTimeout(1500);
  let sv = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), key);
  ok(!!(sv.cards && sv.cards.Af), '마나우스에서 기후 카드 Af 획득');
  await page.evaluate(() => window.__game.setPos(37.5796, 126.977));
  await page.waitForTimeout(1500);
  sv = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), key);
  ok(!!(sv.lms && sv.lms.gyeongbok), '경복궁 랜드마크 발견');
  await shot('3-gyeongbok');

  // 비행기: 인천 → 런던
  const flew = await page.evaluate(() => { const g = window.__game; const ap = g.airports[0].userData.ap; g.setPos(ap.lat, ap.lon); g.fly('LHR'); return !!g.flight(); });
  ok(flew, '인천 → 런던 비행 시작');
  await page.waitForTimeout(2000);
  await shot('4-flight');
  // 소프트웨어 렌더링은 아주 느려서(약 2fps) 비행 시간을 끝 무렵으로 건너뛰어요
  await page.evaluate(() => { const f = window.__game.flight(); if (f) f.t = f.dur - 0.05; });
  await page.waitForFunction(() => !window.__game.flight(), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(500);
  const land = await page.evaluate(() => ({ f: !!window.__game.flight(), h: window.__game.here() }));
  ok(!land.f && land.h.country === '영국', `비행 끝, 도착 나라 ${land.h.country}`);

  // 도감 열기·닫기
  await page.keyboard.press('KeyJ');
  await page.waitForTimeout(300);
  const bookOpen = await page.evaluate(() => !document.querySelector('#book').hidden && document.querySelectorAll('#bookSheet .ccard').length);
  ok(bookOpen === 14, `도감: 기후 카드 칸 ${bookOpen}개(14)`);
  await shot('5-book');
  await page.click('#book [data-close]');

  // 프레임 속도(소프트웨어 렌더링이라 참고용)
  const fps = await page.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); }));
  notes.push(`· 프레임 속도(참고) ${fps.toFixed(1)} fps`);

  // 저장 뒤 새로 고침: 위치(비행기 착륙 때 저장돼요)·발견 기록이 남아야 해요
  await page.reload();
  await page.waitForSelector('#start:not([hidden])', { timeout: 180000 });
  const btn = await page.textContent('#bStart');
  sv = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), key);
  ok(/이어서/.test(btn), `새로 고침 뒤 시작 버튼: "${btn}"`);
  if (isExplorer) {
    await page.click('#bStart'); await page.waitForTimeout(800);
    const again = await page.evaluate(() => ({ open: !document.querySelector('#rpgModal').hidden, c: RPGChar.char }));
    ok(!again.open && again.c && again.c.name === '테스트', '새로 고침 뒤 캐릭터 그대로, 만들기 창 안 뜸');
  }
  ok(!!(sv.cards && sv.cards.Af && sv.lms && sv.lms.gyeongbok), '새로 고침 뒤 카드·랜드마크 기록 유지');

  if (isExplorer) {
    // 2단계: 경험치·레벨·아이템·업적이 쌓였는지
    const st = await page.evaluate(() => ({ c: RPGChar.char, s: RPGChar.summary(), inv: RPGInv.inv }));
    ok(st.c.totalXp > 0 && st.c.level >= 2, `경험치 ${st.c.totalXp}, 레벨 ${st.c.level}`);
    ok(st.c.level >= 2 ? st.c.stats.body >= 4 : true, `레벨이 오르면 주 능력치(체력)가 자라요: ${st.c.stats.body}`);
    ok(st.inv.items.sunhat === 1 && st.inv.items.raincoat === 1, '기후 카드 보상 장비(BW 모자, Af 우비)');
    ok(!!st.c.achievements.border5 && st.c.titles.includes('국경 너머'), `업적 '국경을 넘다'와 칭호 (나라 ${st.s.countries}곳)`);
    ok(st.s.airports >= 1 && st.s.continents >= 3, `공항 ${st.s.airports}곳, 대륙 ${st.s.continents}곳 기록`);
    // 창 열고 닫기: C 캐릭터, I 가방, Esc (런던 공항에 서 있어 공항 창이 떠 있으면 먼저 닫아요)
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    await page.keyboard.press('KeyC'); await page.waitForTimeout(300);
    const oc = await page.evaluate(() => ({ v: RPGUI.view, p: World.paused() }));
    await shot('6-char');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    await page.keyboard.press('KeyI'); await page.waitForTimeout(300);
    const ob = await page.evaluate(() => ({ v: RPGUI.view, slots: document.querySelectorAll('.rpg-slot').length }));
    await shot('7-bag');
    await page.click('[data-unequip="tool"]'); await page.waitForTimeout(100);
    const un = await page.evaluate(() => RPGInv.equipped('tool'));
    await page.click('[data-equip="compass"]'); await page.waitForTimeout(100);
    const re = await page.evaluate(() => RPGInv.equipped('tool'));
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    const cl = await page.evaluate(() => ({ open: !document.querySelector('#rpgModal').hidden, p: World.paused() }));
    ok(oc.v === 'char' && oc.p && ob.v === 'bag' && ob.slots === 5, `C로 캐릭터 창, I로 가방(장비 칸 5개): ${JSON.stringify([oc, ob])}`);
    ok(un === null && re === 'compass', '장비 빼기·끼우기');
    ok(!cl.open && !cl.p, 'Esc로 닫으면 게임 다시 움직임');
    // 기록 내보내기 → 파일
    await page.keyboard.press('KeyC'); await page.click('[data-tab="s"]');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-export]')]);
    const fp = path.join(require('os').tmpdir(), 'we-export.json'); await dl.saveAs(fp);
    const exp = JSON.parse(fs.readFileSync(fp, 'utf8'));
    ok(exp.game === 'WORLD EXPLORER' && exp.save.rpg.char.name === '테스트', `기록 내보내기: ${dl.suggestedFilename()}`);
    await page.keyboard.press('Escape');
    // 기록 불러오기: 기록을 지운 뒤 내보낸 파일로 되살려요
    await page.evaluate(() => { localStorage.removeItem('world-explorer-v1'); });
    await page.evaluate(() => RPGUI.open('char', 's'));   // 단축키는 위에서 확인했어요
    await page.setInputFiles('#rpgFile', fp);
    await page.waitForEvent('load', { timeout: 60000 }).catch(() => {});
    await page.waitForSelector('#start:not([hidden])', { timeout: 180000 });
    const imp = await page.evaluate(() => JSON.parse(localStorage.getItem('world-explorer-v1') || '{}'));
    ok(!!(imp.rpg && imp.rpg.char && imp.rpg.char.name === '테스트' && imp.rpg.char.level === exp.save.rpg.char.level), `기록 불러오기: ${imp.rpg && imp.rpg.char && imp.rpg.char.name} Lv.${imp.rpg && imp.rpg.char && imp.rpg.char.level}`);
  }

  if (isExplorer) {
    // 3단계: NPC · 대화 · 퀘스트. 순간 이동(setPos)으로 다니며 다섯 퀘스트를 처음부터 끝까지 해 봐요
    await page.click('#bStart'); await page.waitForTimeout(800);
    const tp = async (la, lo, ms = 900) => { await page.evaluate(([a, b]) => window.__game.setPos(a, b), [la, lo]); await page.waitForTimeout(ms); };
    const qs = (id) => page.evaluate((i) => RPG.data.quest.list[i] || null, id);
    const tc = () => page.evaluate(() => ({ open: RPGTalk.isOpen(), mode: RPGTalk.mode, npc: RPGTalk.npc && RPGTalk.npc.id, ch: RPGTalk.choices, p: World.paused() }));
    const xpNow = () => page.evaluate(() => RPGChar.char.totalXp);
    const talk = async (id, snap) => {
      const [a, b] = await page.evaluate((i) => [RPGQuest.NPC[i].lat, RPGQuest.NPC[i].lon], id);
      await tp(a, b, 300);
      await page.waitForFunction((i) => RPGNpc.near && RPGNpc.near.id === i && !document.querySelector('#qAct').hidden, id, { timeout: 20000 }).catch(() => {});
      if (snap) await shot(snap);
      await page.keyboard.press('KeyF'); await page.waitForTimeout(250);
      return tc();
    };
    const say = async (...ks) => { for (const k of ks) { await page.keyboard.press(String(k)); await page.waitForTimeout(150); } return tc(); };
    const stepIs = (id, n, timeout = 20000) => page.waitForFunction(([i, s]) => { const q = RPG.data.quest.list[i]; return q && (s === 'done' ? q.s === 'done' : q.step === s); }, [id, n], { timeout }).then(() => true).catch(() => false);

    const npcChk = await page.evaluate(() => RPGNpc.list.map((o) => [o.n.id, World.countryAt(o.n.lat, o.n.lon), World.isWater(o.n.lat, o.n.lon)]));
    const wantC = { amadou: '니제르', fatima: '니제르', rafaela: '브라질', joao: '브라질', kaua: '브라질', tanaka: '일본', yuki: '일본', rahima: '방글라데시', karim: '방글라데시', pemba: '네팔', dawa: '네팔' };
    ok(npcChk.length === 11 && npcChk.every(([i, c, w]) => c === wantC[i] && !w), `NPC ${npcChk.length}명 모두 땅 위, 알맞은 나라: ${npcChk.filter(([i, c, w]) => c !== wantC[i] || w).map((x) => x.join('/')).join(', ') || '이상 없음'}`);
    ok(await page.evaluate(() => !!document.querySelector('#bQuest') && RPGQuest.marker('amadou') === '!' && RPGQuest.marker('fatima') === null), '퀘스트 버튼, 의뢰인 머리 위 ! 표시');

    // ---- 사하라: 대화로 퀘스트 받기 → 숨은 오아시스 찾기 → 물 받기 → 전하기
    let t = await talk('amadou', '8-npc');
    ok(t.open && t.npc === 'amadou' && t.p && /새 퀘스트/.test(t.ch[0].t), `F로 아마두와 대화 시작(게임 멈춤), 첫 선택지 "${t.ch[0] && t.ch[0].t}"`);
    await shot('9-talk');
    const x0 = await xpNow();
    t = await say(1, 1);   // 퀘스트 이야기 → 틀린 답(사구)
    ok(t.mode === 'dlg' && /다시 생각/.test(t.ch[0].t), '틀린 답을 고르면 이유를 듣고 다시 생각해요');
    t = await say(1, 2, 1);   // 다시 → 정답(오아시스) → 떠날게요
    let q = await qs('sahara_oasis');
    ok(!t.open && q && q.s === 'active' && q.step === 1 && (await xpNow()) - x0 >= 30, `퀘스트 받음(1→2단계), 정답 경험치 +${(await xpNow()) - x0}`);
    const mt = await page.textContent('#mTitle');
    ok(/사막 마을의 물/.test(mt), `아래 안내 패널: "${mt}"`);
    await tp(18.69, 12.92, 300);
    ok(await stepIs('sahara_oasis', 2), '숨은 오아시스(빌마) 찾음 → 3단계');
    t = await talk('fatima'); t = await say(1, 2, 1);   // 낙타 카라반으로 옮기기
    q = await qs('sahara_oasis');
    ok(q.step === 3 && q.flags.caravan && (await page.evaluate(() => RPGInv.has('q_water'))), '파티마: 카라반 선택, 물 항아리 받음');
    await page.keyboard.press('KeyI'); await page.waitForTimeout(300);
    const qItems = await page.evaluate(() => [...document.querySelectorAll('#rpgSheet .rpg-card')].filter((e) => /퀘스트 물건/.test(e.textContent)).length);
    const hidden = await page.evaluate(() => ![...document.querySelectorAll('#rpgSheet .rpg-card')].some((e) => /마을 숲 지도|의약품 꾸러미/.test(e.textContent)));
    ok(qItems === 1 && hidden, `가방: 가진 퀘스트 물건만 보여요(${qItems}개)`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    const x1 = await xpNow();
    t = await talk('amadou'); t = await say(1, 1);
    q = await qs('sahara_oasis');
    const s1 = await page.evaluate(() => ({ water: RPGInv.count('q_water'), canteen: RPGInv.count('canteen'), a: RPGChar.char.achievements.quest1, tr: RPG.data.quest.tracked }));
    ok(q.s === 'done' && s1.water === 0 && s1.canteen >= 1 && (await xpNow()) - x1 >= 300 && s1.a, `사하라 퀘스트 완료: 보상 +${(await xpNow()) - x1} XP, 물 항아리 건넴, 업적 '첫 임무 완수'`);

    // ---- 아마존: 능력치가 모자라면 고를 수 없는 선택지, 말다툼은 다시 하기, 고른 길(표시)에 따라 달라지는 마무리
    t = await talk('rafaela'); t = await say(1, 1, 1);
    await tp(-9.6, -63.1, 300);
    ok(await stepIs('amazon_forest', 2), '아마존: 벌목 현장 도착 → 3단계');
    t = await talk('joao'); t = await say(1);
    ok(t.ch[0].disabled && /교섭 3/.test(t.ch[0].t + JSON.stringify(t.ch)) || t.ch[0].disabled, `교섭 3이 안 되면 설득 선택지 잠김: ${JSON.stringify(t.ch.map((c) => c.disabled))}`);
    t = await say(3, 1);   // 소리치기 → 물러난다(다시)
    ok(!t.open && (await qs('amazon_forest')).step === 2, '소리치면 단계가 넘어가지 않아요(다시 하기)');
    t = await talk('joao'); t = await say(1, 2, 1);   // 사진 기록
    t = await talk('kaua'); t = await say(1, 1, 1);
    ok((await qs('amazon_forest')).step === 4 && (await page.evaluate(() => RPGInv.has('q_map'))), '원주민 마을: 숲 지도 받음');
    t = await talk('rafaela'); t = await say(1);
    ok(t.ch.length === 1 && /사진/.test(t.ch[0].t), `마무리 선택지는 고른 길(사진 기록)만 보여요: ${t.ch.map((c) => c.t).join(' / ')}`);
    t = await say(1, 1);
    ok((await qs('amazon_forest')).s === 'done', '아마존 퀘스트 완료');

    // ---- 일본: 머무르기(실제 시간), 입지 고르기(실패 → 성공)
    t = await talk('tanaka'); t = await say(1, 1, 1);
    await tp(31.585, 130.66, 1500);
    const stay = await page.evaluate(() => ({ s: RPG.data.quest.list.japan_volcano.stayT || 0, h: document.querySelector('#mHint').textContent }));
    ok(stay.s > 0 && /⏳/.test(stay.h), `사쿠라지마에서 머무는 중: "${stay.h}"`);
    await shot('10-stay');
    ok(await stepIs('japan_volcano', 2), '관측 장비 설치(4초 머묾) → 3단계');
    t = await talk('yuki'); t = await say(1, 2, 1, 1, 1);   // 틀린 답(화구 쪽) → 다시 → 정답 → 찾아볼게요
    ok((await qs('japan_volcano')).step === 3, '유키에게 대피 안내 → 입지 고르기 단계');
    await tp(33.0, 131.0, 300);
    await page.waitForFunction(() => !document.querySelector('#qAct').hidden && /정하기/.test(document.querySelector('#qAct').textContent), null, { timeout: 20000 }).catch(() => {});
    await page.keyboard.press('KeyF'); await page.waitForTimeout(300);
    let rep = await page.evaluate(() => ({ open: !document.querySelector('#qModal').hidden, r: RPGQuest.report && RPGQuest.report.r }));
    ok(rep.open && rep.r && !rep.r.pass && rep.r.rows.length === 3, `아소산 가까이(33.0, 131.0): 입지 보고서 · 조건 ${rep.r && rep.r.n}/3 → 다시 찾기`);
    await shot('11-site-fail');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    ok((await qs('japan_volcano')).step === 3, '실패하면 단계 그대로');
    await tp(33.5, 130.5, 300);
    await page.waitForFunction(() => !document.querySelector('#qAct').hidden, null, { timeout: 20000 }).catch(() => {});
    await page.keyboard.press('KeyF'); await page.waitForTimeout(300);
    rep = await page.evaluate(() => RPGQuest.report && RPGQuest.report.r);
    ok(rep && rep.pass, `후쿠오카 남쪽 안쪽 땅(33.5, 130.5): ${rep && rep.rows.map((r) => `${r.name} ${r.val}${r.ok ? '✓' : '✗'}`).join(', ')}`);
    await shot('12-site-ok');
    await page.click('#qSheet .actions [data-close]'); await page.waitForTimeout(200);
    t = await talk('tanaka'); t = await say(1, 1);
    q = await qs('japan_volcano');
    ok(q.s === 'done' && q.site && q.site.ok === 3, `일본 퀘스트 완료, 고른 곳 기록 ${JSON.stringify(q.site)}`);

    // ---- 히말라야: 지역 이야기 경험치(한 번만), 필수 장비가 없으면 못 올라가요
    t = await talk('pemba');
    const x2 = await xpNow(); t = await say(2); const x3 = await xpNow(); t = await say(1, 2); const x4 = await xpNow();
    ok(t.mode === 'info' && x3 > x2 && x4 === x3, `지역 이야기: 처음 +${x3 - x2} XP, 두 번째는 0`);
    t = await say(1, 1, 1, 1);   // 다른 이야기 → 퀘스트 → 정답 → 의약품 받기
    ok((await qs('himalaya_village')).step === 1 && (await page.evaluate(() => RPGInv.has('q_medicine'))), '히말라야 퀘스트 받음, 의약품 받음');
    await page.evaluate(() => { RPGInv.add('boots', 1, '테스트'); RPGInv.unequip('feet'); });
    await tp(27.805, 86.714, 2500);
    const blk = await page.evaluate(() => ({ step: RPG.data.quest.list.himalaya_village.step, h: document.querySelector('#mHint').textContent }));
    ok(blk.step === 1 && /등반화/.test(blk.h), `등반화 없이 남체 도착: 막힘 "${blk.h}"`);
    await page.evaluate(() => RPGInv.equip('boots'));
    ok(await stepIs('himalaya_village', 2, 30000), '등반화를 신고 6초 쉬기 → 다음 단계');
    t = await talk('dawa'); t = await say(1, 1);
    ok((await qs('himalaya_village')).s === 'done', '히말라야 퀘스트 완료');

    // ---- 방글라데시
    t = await talk('rahima'); t = await say(1, 2, 1, 1, 1);
    await tp(23.8, 89.75, 300);
    ok(await stepIs('bangladesh_flood', 2), '두 큰 강 합류 지점 도착 → 입지 고르기');
    const dh = await page.evaluate(() => RPGQuest.evaluate(RPGQuest.QUEST.bangladesh_flood.steps[2], 23.78, 90.4));
    ok(!dh.pass, `다카(강 가까운 낮은 땅)는 대피소 자리로 탈락: ${dh.rows.map((r) => `${r.val}${r.ok ? '✓' : '✗'}`).join(', ')}`);
    await tp(22.25, 92.25, 300);
    await page.waitForFunction(() => !document.querySelector('#qAct').hidden, null, { timeout: 20000 }).catch(() => {});
    await page.keyboard.press('KeyF'); await page.waitForTimeout(300);
    rep = await page.evaluate(() => RPGQuest.report && RPGQuest.report.r);
    ok(rep && rep.pass, `언덕 땅(22.25, 92.25) 통과: ${rep && rep.rows.map((r) => `${r.val}${r.ok ? '✓' : '✗'}`).join(', ')}`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    t = await talk('karim'); t = await say(1, 1);
    const fin = await page.evaluate(() => ({ s: RPGChar.summary(), a: RPGChar.char.achievements, tr: RPG.data.quest.tracked }));
    ok(fin.s.quests === 5 && fin.a.quest5 && fin.a.npcAll && fin.s.met === 11, `퀘스트 5/5 완료, 만난 사람 ${fin.s.met}명, 업적 '세계를 돕는 손'·'세계의 친구'`);

    // ---- 퀘스트 기록 창
    await page.keyboard.press('KeyL'); await page.waitForTimeout(300);
    const lg = await page.evaluate(() => ({ open: !document.querySelector('#qModal').hidden, n: document.querySelectorAll('#qSheet .q-card').length, d: document.querySelectorAll('#qSheet .q-card.done').length, p: World.paused() }));
    ok(lg.open && lg.n === 5 && lg.d === 5 && lg.p, `L로 퀘스트 기록 창: 퀘스트 ${lg.n}개, 완료 ${lg.d}개`);
    await shot('13-questlog');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    ok(await page.evaluate(() => document.querySelector('#qModal').hidden && !World.paused()), 'Esc로 닫으면 게임 다시 움직임');

    // ---- 4단계: 세계지리 도감 8종
    await page.keyboard.press('KeyJ'); await page.waitForTimeout(400);
    const tabs = await page.evaluate(() => [...document.querySelectorAll('#bookSheet .tabs button')].map((b) => b.dataset.tab));
    ok(tabs.join(',') === 'c,l,xgeo,xnat,xcul,xres,xeco,xcity,i', `J 도감 탭 9개(기후 카드·랜드마크 + 지형·국가·문화·자원·생태·도시 + 정보): ${tabs.join(',')}`);
    const qc = await page.evaluate(() => ['c_tuareg', 'c_oasis', 'c_terrace', 'r_rice', 'e_rain', 'e_alpine', 'u_dhaka'].filter((id) => !RPG.data.codex[id]));
    ok(qc.length === 0, `퀘스트·대화·방문으로 채워진 도감 항목(투아레그·오아시스·계단식 논·쌀·열대 우림·고산 식생·다카)${qc.length ? ' 빠짐: ' + qc.join(',') : ''}`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    const cx0 = await xpNow();
    await tp(25.32, 83.0, 300);
    const hindu = await page.waitForFunction(() => !!RPG.data.codex.c_hindu, null, { timeout: 20000 }).then(() => true).catch(() => false);
    ok(hindu && (await xpNow()) > cx0, `바라나시에 가면 문화 도감 '힌두교와 갠지스강' 기록, +${(await xpNow()) - cx0} XP`);
    await page.keyboard.press('KeyJ'); await page.waitForTimeout(300);
    await page.click('[data-tab="xcul"]'); await page.waitForTimeout(300);
    const cul = await page.evaluate(() => ({ got: document.querySelectorAll('#bookSheet [data-cx^="open:cul:"]').length, locked: document.querySelectorAll('#bookSheet .rpg-card.no').length }));
    await shot('14-codex-culture');
    await page.click('[data-cx="open:cul:c_hindu"]'); await page.waitForTimeout(300);
    const det = await page.evaluate(() => ({ h: document.querySelector('#bookSheet h2:not(:first-of-type)') ? '' : '', t: [...document.querySelectorAll('#bookSheet h2')].map((e) => e.textContent).join('|'), c: /지리 개념/.test(document.querySelector('#bookSheet').textContent) }));
    ok(cul.got >= 5 && cul.locked >= 1 && /힌두교/.test(det.t) && det.c, `문화 도감: 기록 ${cul.got}개·잠김 ${cul.locked}개, 항목을 누르면 설명과 지리 개념: ${det.t}`);
    await page.click('[data-cx="back:cul"]'); await page.waitForTimeout(200);
    await page.click('[data-tab="xnat"]'); await page.waitForTimeout(300);
    await page.click('[data-cx="open:nat:브라질"]'); await page.waitForTimeout(300);
    const nat = await page.evaluate(() => ({ t: document.querySelector('#bookSheet').textContent, st: World.countryStats()['브라질'] }));
    ok(/브라질/.test(nat.t) && /Aw/.test(nat.t) && nat.st.area > 8.0e6 && nat.st.area < 9.0e6, `국가 도감 브라질: 넓이 약 ${Math.round(nat.st.area / 1e4) / 100}백만 km²(실제 약 851만), 기후 구성 표시`);
    await shot('15-codex-nation');
    await page.click('[data-tab="xgeo"]'); await page.waitForTimeout(300);
    const geo = await page.evaluate(() => ({ n: document.querySelectorAll('#bookSheet [data-cx^="open:geo:"]').length, c: RPGCodex.counts().geo, logged: Object.keys(RPG.data.log.geos).length }));
    ok(geo.n === geo.c[0] && geo.n >= 1 && geo.c[1] === 199, `지형 도감: 지나간 지형 ${geo.n}/${geo.c[1]} (탐험 기록 ${geo.logged}개에서)`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    const ach4 = await page.evaluate(() => ({ s: RPGChar.summary(), a: RPGChar.char.achievements }));
    ok(ach4.s.codexCats === 8 && ach4.a.codex8, `도감 8가지 모두 기록 → 업적 '여덟 갈래 지식' (합계 ${ach4.s.codex}개)`);

    // ---- 새로 고침 뒤 퀘스트 기록 유지, v2 기록 옮기기(migrate)
    await page.reload(); await page.waitForSelector('#start:not([hidden])', { timeout: 180000 });
    const kept = await page.evaluate(() => { const r = JSON.parse(localStorage.getItem('world-explorer-v1')).rpg; return { v: r.v, done: Object.values(r.quest.list).filter((q) => q.s === 'done').length, met: Object.keys(r.quest.met).length, codex: Object.keys(r.codex).length }; });
    ok(kept.v === 4 && kept.done === 5 && kept.met === 11 && kept.codex >= 8, `새로 고침 뒤 퀘스트·도감 기록 유지: ${JSON.stringify(kept)}`);
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('world-explorer-v1')); s.rpg.v = 2; delete s.rpg.quest; delete s.rpg.codex; localStorage.setItem('world-explorer-v1', JSON.stringify(s)); });
    await page.reload(); await page.waitForSelector('#start:not([hidden])', { timeout: 180000 });
    const mig = await page.evaluate(() => ({ v: RPG.data.v, q: RPG.data.quest, cx: RPG.data.codex && typeof RPG.data.codex === 'object', c: RPG.data.char && RPG.data.char.name }));
    ok(mig.v === 4 && mig.q && typeof mig.q.list === 'object' && mig.cx && mig.c === '테스트', `v2 기록 → v4로 옮김(캐릭터 그대로, 퀘스트·도감 칸 새로 만듦)`);
  }

  if (isExplorer) {
    const ex = await page.evaluate(() => ({ world: !!window.World, rpg: !!window.RPG, ge: !!window.GE, s: JSON.parse(localStorage.getItem('world-explorer-v1') || '{}'), old: localStorage.getItem('globe-explorer-v1') }));
    ok(ex.world && ex.rpg && ex.ge, 'World API·RPG·GE 준비됨');
    ok(!!(ex.s.cards && ex.s.cards.Cfa && ex.s.lms && ex.s.lms.tajmahal), '지구본 탐험대 기록(카드 Cfa, 타지마할) 읽어 옴');
    ok(ex.s.rpg && ex.s.rpg.v === 4, `RPG 기록 칸 만들어짐 (v${ex.s.rpg && ex.s.rpg.v})`);
    const nc = Object.keys(ex.s.cards || {}).length, nl = Object.keys(ex.s.lms || {}).length;
    ok(ex.s.rpg && ex.s.rpg.log.cards === nc && ex.s.rpg.log.landmarks === nl, `RPG 발견 기록: 카드 ${ex.s.rpg && ex.s.rpg.log.cards}/${nc}, 랜드마크 ${ex.s.rpg && ex.s.rpg.log.landmarks}/${nl}`);
    ok(ex.s.rpg && ex.s.rpg.log.countries['브라질'] && ex.s.rpg.log.climates.Af, '나라·기후 첫 방문 기록(브라질, Af)');
    ok(ex.old === SEED, '지구본 탐험대 저장 칸은 그대로');
  } else {
    const g = await page.evaluate(() => ({ rpg: !!window.RPG, ge: !!window.GE, world: !!window.World }));
    ok(!g.rpg && !g.ge && !g.world, '지구본 탐험대는 바뀌지 않음(RPG·연결 지점 없음)');
  }

  ok(errors.length === 0, `콘솔 오류 ${errors.length}개${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`);
  await ctx.close();
  return { file, fails, notes };
}

(async () => {
  if (!CHROME) { console.error('크롬을 찾지 못했어요. CHROME=/path/to/chrome 을 붙여 주세요.'); process.exit(2); }
  const { spawn } = require('child_process');
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 1000));
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let bad = 0;
  for (const f of pages) {
    const r = await runPage(browser, f, `http://127.0.0.1:${PORT}`);
    console.log(`\n=== ${r.file} ===`);
    for (const n of r.notes) console.log(n);
    for (const n of r.fails) console.log(n);
    console.log(r.fails.length ? `실패 ${r.fails.length}개` : '모두 통과');
    bad += r.fails.length;
  }
  await browser.close();
  server.kill();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
