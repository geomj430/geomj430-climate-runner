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
    const ex = await page.evaluate(() => ({ world: !!window.World, rpg: !!window.RPG, ge: !!window.GE, s: JSON.parse(localStorage.getItem('world-explorer-v1') || '{}'), old: localStorage.getItem('globe-explorer-v1') }));
    ok(ex.world && ex.rpg && ex.ge, 'World API·RPG·GE 준비됨');
    ok(!!(ex.s.cards && ex.s.cards.Cfa && ex.s.lms && ex.s.lms.tajmahal), '지구본 탐험대 기록(카드 Cfa, 타지마할) 읽어 옴');
    ok(ex.s.rpg && ex.s.rpg.v === 2, `RPG 기록 칸 만들어짐 (v${ex.s.rpg && ex.s.rpg.v})`);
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
