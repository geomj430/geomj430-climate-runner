/**
 * 기후 러너 순위표 (구글 시트 + Apps Script) · 소속별 순위 지원 · v5 점수 조작 방지
 *
 * 처음 쓰는 법
 * 1. 새 구글 시트를 만들고, 메뉴 [확장 프로그램 → Apps Script]를 열어요.
 * 2. 원래 있던 코드를 모두 지우고 이 파일 내용을 전부 붙여 넣은 뒤 저장(💾)해요.
 * 3. [배포 → 새 배포 → 유형: 웹 앱]을 고르고
 *    - 다음 사용자로 실행: 나
 *    - 액세스 권한이 있는 사용자: 모든 사용자
 *    로 정한 뒤 [배포]를 눌러요. (처음에는 권한 승인 창이 떠요)
 * 4. 나온 "웹 앱 URL"(https://script.google.com/macros/s/.../exec)을 index.html의 SHEET_URL에 넣어요.
 *
 * 코드를 고친 뒤에는 [배포 → 배포 관리 → 수정(연필) → 버전: 새 버전 → 배포]를 눌러야 반영돼요. 주소는 그대로예요.
 *
 * 기록은 이 시트의 "scores" 탭에 한 줄씩 쌓여요. 이상한 기록은 그 줄을 지우면 순위표에서 사라져요.
 * 소속 칸이 비어 있는 예전 기록은 "기타"로 보여요.
 *
 * v3 점수 조작 방지: 게임을 시작할 때 서버가 시작 시각이 담긴 표(token)를 주고,
 * 기록을 올릴 때 그 표를 함께 받아요. 실제로 흐른 시간에 비해 점수가 너무 높으면 받지 않아요.
 * 표의 서명 열쇠는 처음 쓸 때 [프로젝트 설정 → 스크립트 속성]에 RUN_SECRET으로 저절로 만들어져요. 지우지 마세요.
 *
 * v4 플레이 요약 검사: 이동 거리(m)도 함께 받아서
 *   - 흐른 시간에 비해 너무 멀리 갔거나(1초에 80m 초과)
 *   - 이동 거리에 비해 점수가 너무 높으면(1m당 15점 + 여유 5,000점 초과) 받지 않아요.
 *   - 시작 표 하나로는 기록을 5번까지만 올릴 수 있어요(회차마다 따로 올리기 때문).
 * scores 탭에는 플레이(분), 초당 점수, 이동 거리(m)가 함께 남아요. 초당 점수가 유난히 높은 기록을 살펴보세요.
 * 받지 않은 기록은 "rejected" 탭에 이유와 함께 남아요(최대 2,000줄).
 * v5 점수 다시 계산하기 (게임도 v5 이상이어야 해요. 예전 게임이 올린 기록은 "old"로 받지 않아요)
 *   - 게임이 플레이 요약(퀴즈 정답·보스·밟기·보석·카드 수, 달린 거리, 피버, 이어하기로 깎인 점수, 지난 기후 수)을 함께 보내요.
 *   - 서버가 요약으로 점수를 다시 계산해 보낸 점수와 다르거나, 횟수가 플레이 시간·지난 기후 수로 불가능하면 받지 않아요("sum").
 *   - 기후 하나를 지나는 데 최소 ZONE_MIN_S초가 걸려요. 지난 기후 수에 비해 너무 빨리 끝난 기록은 받지 않아요("lap").
 *   - 전체 일주 2회차부터는 회차마다 새 시작 표를 받아서, 시간·거리 검사를 그 회차만으로 해요.
 *   - scores 탭에 회차, 회차 거리(m), 지난 기후 수, 요약이 함께 남고, 순위표에는 회차 거리가 보여요.
 * OPEN_AT(2026-12-18 0시) 전에는 포항고 기록을 받지 않아요(다른 학교는 받음). 날짜를 바꾸려면 OPEN_AT 줄을 고친 뒤 새 버전으로 배포하세요.
 */
const MODES = ['full', 'af', 'aw', 'bw', 'bs', 'cs', 'cfb', 'df', 'et'];
const SCHOOLS = ['강북고', '경주여고', '매전중', '포은고', '포항고', '기타'];
const MAX_SCORE = 300000;
const TOP = 50;
const RATE = 600;          // 1초에 얻을 수 있는 점수 상한(피버·콤보를 모두 고려한 넉넉한 값)
const SLACK = 2000;        // 시작 직후 여유 점수
const TOKEN_MAX_H = 6;     // 표는 6시간 동안 유효해요
const SPEED_M = 80;        // 1초에 갈 수 있는 최대 거리(m)
const PER_M = 15;          // 이동 거리 1m당 얻을 수 있는 점수 상한(콤보 ×5·피버 ×2가 계속돼도 넘기 어려운 값)
const DIST_SLACK = 5000;   // 거리 검사 여유 점수
const OPEN_AT = new Date('2026-12-18T00:00:00+09:00').getTime(); // 이 시각 전에는 포항고 기록을 받지 않아요(축제 이벤트 오픈). 다른 학교는 언제든 받아요.
const MAX_USES = 5;        // 시작 표 하나로 올릴 수 있는 횟수
const ZONE_MIN_S = 28;     // 기후 하나를 지나는 최소 시간(초). 게임에서는 아무리 빨라도 33초쯤 걸려요
const ZONE_SLACK_S = 30;   // 시작 표를 늦게 받았을 때를 위한 여유(초)
const ZONES_FULL = 8;      // 전체 일주 한 바퀴의 기후 수
// 회차 칸은 사람이 읽는 번호(1회차=1)예요. 순위표로 보낼 때 lap은 0부터 세요.
const HEAD = ['시간', '닉네임', '모드', '점수', '소속', '플레이(분)', '초당 점수', '이동 거리(m)', '회차', '회차 거리(m)', '지난 기후', '요약'];

function secret_() {
  const props = PropertiesService.getScriptProperties();
  let k = props.getProperty('RUN_SECRET');
  if (!k) { k = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('RUN_SECRET', k); }
  return k;
}
function sign_(v) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(v, secret_())).replace(/=+$/, '');
}
function newToken_() {
  const v = Date.now() + '.' + Utilities.getUuid().slice(0, 8);
  return v + '.' + sign_(v);
}
/** 표가 진짜면 게임 시작 뒤 흐른 초를, 아니면 -1을 돌려줘요. */
function elapsed_(token) {
  const p = String(token || '').split('.');
  if (p.length !== 3) return -1;
  const v = p[0] + '.' + p[1];
  if (sign_(v) !== p[2]) return -1;
  const sec = (Date.now() - Number(p[0])) / 1000;
  if (!(sec >= 0) || sec > TOKEN_MAX_H * 3600) return -1;
  return sec;
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName('scores');
  if (!sh) {
    sh = ss.insertSheet('scores');
    sh.appendRow(HEAD);
    sh.setFrozenRows(1);
  } else if (sh.getRange(1, 12).getValue() === '') {
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]);
  }
  return sh;
}

/** 받지 않은 기록을 "rejected" 탭에 남겨요. */
function reject_(why, nick, mode, score, sc, sec, m) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName('rejected');
    if (!sh) { sh = ss.insertSheet('rejected'); sh.appendRow(['시간', '이유', '닉네임', '모드', '점수', '소속', '플레이(분)', '이동 거리(m)']); sh.setFrozenRows(1); }
    if (sh.getLastRow() > 2000) return;
    const label = { closed: '오픈 전 기록', token: '시작 표 없음/위조', time: '시간에 비해 점수 과다', dist: '거리에 비해 점수·거리 과다', used: '같은 표로 너무 많이 올림', old: '예전 게임(요약 없음)', sum: '요약과 점수 불일치/불가능한 횟수', lap: '기후를 너무 빨리 지남' }[why] || why;
    sh.appendRow([new Date(), label, nick, mode, score, sc, sec >= 0 ? Math.round(sec / 6) / 10 : '', isFinite(m) ? m : '']);
  } catch (err) {}
}

/** 플레이 요약을 검사해요. 문제가 있으면 'sum' 또는 'lap', 괜찮으면 ''를 돌려줘요. */
function checkSummary_(s, score, sec, mode) {
  if (!s || typeof s !== 'object') return 'old';
  const keys = ['lap', 'z', 'k', 'lm', 'dp', 'fv', 'ev', 'base', 'q', 'bs', 'bo', 'bk', 'st', 'hd', 'gm', 'cd', 'pass', 'hf', 'cut'], n = {};
  for (let i = 0; i < keys.length; i++) { const v = Number(s[keys[i]]); if (!(v >= 0) || v !== Math.floor(v) || v > 1e7) return 'sum'; n[keys[i]] = v; }
  // 1. 점수 다시 계산: 달린 거리 점수 + 피버 거리 점수 + 행동 점수 + 장애물 통과(10) + 하트 가득(50) - 이어하기로 깎인 점수
  if (Math.abs(n.dp + n.fv + n.ev + 10 * n.pass + 50 * n.hf - n.cut - score) > 3) return 'sum';
  // 행동 점수의 기본값 합(콤보 ×1~5, 피버 ×2라서 실제 점수는 기본값의 1~10배)
  if (n.base !== 150 * n.q + 200 * n.bs + 150 * n.bo + 500 * n.bk + 50 * n.st + 150 * n.hd + 20 * n.gm + 100 * n.cd) return 'sum';
  if (n.ev < n.base || n.ev > 10 * n.base) return 'sum';
  // 2. 횟수가 가능한지: Z = 지금까지 들어간 기후 수(지난 기후 + 지금 기후 + 이어하기로 다시 들어간 수)
  const Z = n.z + 1 + n.k;
  if (mode === 'full' && n.z > ZONES_FULL) return 'sum';
  if (n.q > 2 * Z || n.bk > Z || n.cd > Z || n.bs + n.bo > 7 * Z || n.hd > 9 * Z) return 'sum';
  if (n.st > 5 + 3 * sec || n.gm > 10 + 10 * sec || n.pass > 5 + 4 * sec || n.hf > 5 + sec || n.k > 1 + sec / 15) return 'sum';
  if (n.dp > n.lm + 1 || n.dp > 5000 * Z || n.fv > n.dp + 1) return 'sum';
  // 3. 기후 하나에 최소 ZONE_MIN_S초
  if (sec < ZONE_MIN_S * n.z + 10 * n.k - ZONE_SLACK_S) return 'lap';
  return '';
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function cleanNick_(v) {
  return String(v || '').replace(/[\u0000-\u001f\u007f<>=+@]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12);
}

function school_(v) {
  const s = String(v || '').trim();
  return SCHOOLS.indexOf(s) >= 0 ? s : '기타';
}

/** 순위표 읽기: ?mode=full&school=포은고 (school을 빼면 전체 순위) */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.start) return json_({ ok: true, v: 5, token: newToken_() }); // 게임 시작(전체 일주는 회차마다): 시작 시각이 담긴 표
  const mode = String(p.mode || 'full'), want = String(p.school || '');
  if (MODES.indexOf(mode) < 0) return json_({ ok: false, error: 'mode' });
  if (want && SCHOOLS.indexOf(want) < 0) return json_({ ok: false, error: 'school' });
  const cache = CacheService.getScriptCache(), key = 'lb2_' + mode + '_' + (want || 'all'), hit = cache.get(key);
  if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.JSON);
  const sh = sheet_(), n = sh.getLastRow() - 1;
  const rows = n > 0 ? sh.getRange(2, 1, n, 10).getValues() : [];
  const best = {};
  rows.forEach(function (r) {
    const nick = cleanNick_(r[1]), m = String(r[2]), s = Number(r[3]), sc = school_(r[4]);
    if (m !== mode || !nick || !(s > 0 && s <= MAX_SCORE)) return;
    if (want && sc !== want) return;
    const k = sc + '|' + nick.toLowerCase();
    if (!best[k] || s > best[k].score) best[k] = { nickname: nick, school: sc, score: Math.round(s), m: Math.round(Number(r[7]) || 0), lap: Math.max(0, Math.round(Number(r[8]) || 0) - 1), lm: Math.round(Number(r[9]) || 0) };
  });
  const list = Object.keys(best).map(function (k) { return best[k]; })
    .sort(function (a, b) { return b.score - a.score; }).slice(0, TOP);
  const out = JSON.stringify({ ok: true, v: 5, rows: list });
  cache.put(key, out, 20);
  return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
}

/** 기록 올리기: 본문 {"nickname":"...","school":"포은고","mode":"full","score":1234,"m":5678,"lm":5678,"s":{플레이 요약},"token":"..."}
 *  m은 처음부터 달린 거리, lm은 이번 회차(한 기후 모드는 이번 판)에 달린 거리예요. */
function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'json' }); }
  const nick = cleanNick_(d.nickname), mode = String(d.mode), score = Math.round(Number(d.score)), sc = school_(d.school);
  if (!nick || MODES.indexOf(mode) < 0 || !(score > 0 && score <= MAX_SCORE)) return json_({ ok: false, error: 'invalid' });
  const sec = elapsed_(d.token), m = Math.round(Number(d.m)), lm = Math.round(Number(d.lm)), sum = d.s, lap = sum && Number(sum.lap) || 0;
  const why = Date.now() < OPEN_AT && sc === '포항고' ? 'closed'
    : !sum || !(lm >= 0) ? 'old'
    : sec < 0 ? 'token'
    : score > SLACK + RATE * sec ? 'time'
    : !(m >= lm) || lm > 300 + SPEED_M * sec || lm !== Number(sum.lm) ? 'dist'
    : score > DIST_SLACK + PER_M * lm ? 'dist'
    : checkSummary_(sum, score, sec, mode);
  if (why) { reject_(why, nick, mode, score, sc, sec, lm >= 0 ? lm : m); return json_({ ok: false, error: why }); }
  const cache = CacheService.getScriptCache(), useKey = 'tk_' + String(d.token).split('.')[1], uses = Number(cache.get(useKey) || 0);
  if (uses >= MAX_USES) { reject_('used', nick, mode, score, sc, sec, m); return json_({ ok: false, error: 'used' }); }
  cache.put(useKey, String(uses + 1), 21600);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { sheet_().appendRow([new Date(), nick, mode, score, sc, Math.round(sec / 6) / 10, Math.round(score / Math.max(1, sec)), m, lap + 1, lm, Number(sum.z) || 0, JSON.stringify(sum).slice(0, 500)]); } finally { lock.releaseLock(); }
  CacheService.getScriptCache().removeAll(['lb2_' + mode + '_all', 'lb2_' + mode + '_' + sc, 'lb_' + mode]);
  return json_({ ok: true });
}
