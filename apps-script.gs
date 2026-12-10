/**
 * 기후 러너 순위표 (구글 시트 + Apps Script) · 소속별 순위 지원 · v3 점수 조작 방지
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
 */
const MODES = ['full', 'af', 'aw', 'bw', 'bs', 'cs', 'cfb', 'df', 'et'];
const SCHOOLS = ['강북고', '경주여고', '매전중', '포은고', '포항고', '기타'];
const MAX_SCORE = 300000;
const TOP = 30;
const RATE = 600;          // 1초에 얻을 수 있는 점수 상한(피버·콤보를 모두 고려한 넉넉한 값)
const SLACK = 2000;        // 시작 직후 여유 점수
const TOKEN_MAX_H = 8;     // 표는 8시간 동안 유효해요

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
    sh.appendRow(['시간', '닉네임', '모드', '점수', '소속']);
    sh.setFrozenRows(1);
  } else if (sh.getRange(1, 5).getValue() === '') {
    sh.getRange(1, 5).setValue('소속');
  }
  return sh;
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
  if (p.start) return json_({ ok: true, v: 3, token: newToken_() }); // 게임 시작: 시작 시각이 담긴 표
  const mode = String(p.mode || 'full'), want = String(p.school || '');
  if (MODES.indexOf(mode) < 0) return json_({ ok: false, error: 'mode' });
  if (want && SCHOOLS.indexOf(want) < 0) return json_({ ok: false, error: 'school' });
  const cache = CacheService.getScriptCache(), key = 'lb2_' + mode + '_' + (want || 'all'), hit = cache.get(key);
  if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.JSON);
  const sh = sheet_(), n = sh.getLastRow() - 1;
  const rows = n > 0 ? sh.getRange(2, 1, n, 5).getValues() : [];
  const best = {};
  rows.forEach(function (r) {
    const nick = cleanNick_(r[1]), m = String(r[2]), s = Number(r[3]), sc = school_(r[4]);
    if (m !== mode || !nick || !(s > 0 && s <= MAX_SCORE)) return;
    if (want && sc !== want) return;
    const k = sc + '|' + nick.toLowerCase();
    if (!best[k] || s > best[k].score) best[k] = { nickname: nick, school: sc, score: Math.round(s) };
  });
  const list = Object.keys(best).map(function (k) { return best[k]; })
    .sort(function (a, b) { return b.score - a.score; }).slice(0, TOP);
  const out = JSON.stringify({ ok: true, v: 3, rows: list });
  cache.put(key, out, 20);
  return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
}

/** 기록 올리기: 본문 {"nickname":"...","school":"포은고","mode":"full","score":1234,"token":"..."} */
function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'json' }); }
  const nick = cleanNick_(d.nickname), mode = String(d.mode), score = Math.round(Number(d.score)), sc = school_(d.school);
  if (!nick || MODES.indexOf(mode) < 0 || !(score > 0 && score <= MAX_SCORE)) return json_({ ok: false, error: 'invalid' });
  const sec = elapsed_(d.token);
  if (sec < 0) return json_({ ok: false, error: 'token' });
  if (score > SLACK + RATE * sec) return json_({ ok: false, error: 'time' });
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { sheet_().appendRow([new Date(), nick, mode, score, sc]); } finally { lock.releaseLock(); }
  CacheService.getScriptCache().removeAll(['lb2_' + mode + '_all', 'lb2_' + mode + '_' + sc, 'lb_' + mode]);
  return json_({ ok: true });
}
