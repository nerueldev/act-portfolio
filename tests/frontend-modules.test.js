'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { clean, isNone, parseJson, fmtChat, stripLinks, josa } = require('../public/js/lib/format.js');
const {
  createInitialState, userPayload, localAnalyze, localReport, ready, guard, pacerLabel,
  saveSession, loadSession, clearSession
} = require('../public/js/lib/store.js');

const profile = {
  ...createInitialState(), agree: true, nick: ' 러너 ', grade: '3학년',
  major: '경영학', job: '마케터', cert: '없음'
};

test('clean removes markdown markers while preserving line breaks', () => {
  assert.equal(clean('## **기록**\n- `팀 프로젝트` '), '기록\n팀 프로젝트');
});

test('isNone distinguishes explicit negatives from missing or named certificates', () => {
  for (const value of ['없음', ' 아직 없어요 ', 'X', '-']) assert.equal(isNone(value), true);
  for (const value of ['', 'TOEIC', '아직 준비 중']) assert.equal(isNone(value), false);
});

test('parseJson accepts fenced responses and requires the requested stage', () => {
  assert.deepEqual(parseJson('결과:\n```json\n{"summary":{"job":"개발자"}}\n```', 'summary'),
    { summary: { job: '개발자' } });
  assert.throws(() => parseJson('{"summary":{}}', 'report'), /응답 형식/);
  assert.throws(() => parseJson('invalid', 'summary'), SyntaxError);
});

test('fmtChat escapes text, formats bullets and omits source lines', () => {
  assert.equal(fmtChat('**<안내>**\n- A & B\n• 다음\n출처: 참고자료'),
    '<p>&lt;안내&gt;</p><ul><li>A &amp; B</li><li>다음</li></ul>');
});

test('josa follows the final consonant and falls back for non-Hangul endings', () => {
  assert.equal(josa('한국사능력검정시험', '을', '를', '까지'), '을');
  assert.equal(josa('컴퓨터', '을', '를', '까지'), '를');
  assert.equal(josa('SQLD', '을', '를', '까지'), '까지');
  assert.equal(josa('', '을', '를', '까지'), '까지');
});

test('stripLinks keeps descriptive labels and collects one reference per host', () => {
  const refs = [];
  assert.equal(stripLinks('[교육 안내](https://www.example.org/course)', refs), '교육 안내');
  assert.equal(stripLinks('https://m.example.org/news', refs), '');
  assert.deepEqual(refs, [{ title: 'example.org', url: 'https://www.example.org/course' }]);
});

test('userPayload trims fields and distinguishes missing answers from 없음', () => {
  assert.deepEqual(userPayload(profile).split('\n'), [
    '[호칭] 러너', '[학년] 3학년', '[전공] 경영학', '[희망 직무] 마케터', '[어학·자격증] 없음',
    '[잘 뛰는 구간 - 경험과 강점] 미입력', '[페이스가 흔들리는 구간 - 고민] 미입력'
  ]);
});

test('localAnalyze limits input excerpts and does not invent credentials or strengths', () => {
  const state = { ...profile, strength: '조사,기획·발표\n홍보', worry: '진로,면접,경험' };
  const { summary } = localAnalyze(state);
  assert.deepEqual(summary.certs, []);
  assert.deepEqual(summary.strengths, []);
  assert.deepEqual(summary.exps, ['조사', '기획', '발표']);
  assert.deepEqual(summary.worries, ['진로', '면접']);
  const report = localReport(state);
  assert.deepEqual(report.experience, summary.exps);
  assert.equal('job' in report, false);
});

test('ready requires consent and all required fields but allows empty optional answers', () => {
  assert.equal(ready(profile), true);
  for (const key of ['agree', 'nick', 'grade', 'major', 'job', 'cert']) {
    assert.equal(ready({ ...profile, [key]: createInitialState()[key] }), false, key);
  }
  assert.equal(ready({ ...profile, cert: '  ' }), false);
});

test('guard redirects direct navigation according to consent and profile completion', () => {
  const state = createInitialState();
  assert.equal(guard('input', state), 'consent');
  for (const view of ['strength', 'worry', 'summary', 'result', 'ai-chat', 'pacemaker']) {
    assert.equal(guard(view, state), 'start');
    assert.equal(guard(view, { ...state, agree: true }), 'input');
    assert.equal(guard(view, profile), view);
  }
});

test('pacerLabel prefers a trimmed nickname and falls back to the name', () => {
  assert.equal(pacerLabel({ nickname: ' 기획 멘토 ', name: '기획' }), '기획 멘토');
  assert.equal(pacerLabel({ nickname: ' ', name: '기획' }), '기획');
});

test('v1 session preserves chat data and tolerates malformed storage', (t) => {
  const storage = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: key => storage.get(key), setItem: (key, data) => storage.set(key, data),
    removeItem: key => storage.delete(key)
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original);
    else delete globalThis.sessionStorage;
  });
  const data = { state: profile, chatLog: [{ role: 'act', text: '답변', raw: '**답변**', sources: [] }],
    lastSuggest: ['다음 질문'], mentor: { turn: 1 }, persona: 'coach' };
  saveSession(data);
  assert.deepEqual(JSON.parse(storage.get('act-session-v1')), data);
  assert.deepEqual(loadSession(), data);
  clearSession();
  assert.equal(loadSession(), null);
  storage.set('act-session-v1', '{');
  assert.equal(loadSession(), null);
});
