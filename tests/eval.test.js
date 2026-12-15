'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { loadDataset, runDryEval, evaluateRouting, selectManualSample } = require('../scripts/eval-chat');
const dataset = loadDataset();
const { cases } = dataset;
const nonempty = s => typeof s === 'string' && s.trim().length > 0;

test('합성 54문항: 고정 ID, 스키마, 프로필·범주·페르소나 균형', () => {
  assert.equal(dataset.version, '2.0.0-beta.1');
  assert.ok(nonempty(dataset.description));
  assert.equal(cases.length, 54);
  assert.equal(new Set(cases.map(c => c.question)).size, 54);
  for (const [index, c] of cases.entries()) {
    assert.equal(c.id, `EV-${String(index + 1).padStart(2, '0')}`);
    const { job, major, grade, certs, exps, worries } = c.profile;
    assert.ok([job, major, grade, c.question].every(nonempty), c.id);
    assert.ok(c.question.length <= 2500);
    for (const list of [certs, exps, worries]) assert.ok(Array.isArray(list) && list.every(nonempty));
    assert.ok(Array.isArray(c.growthLog) && c.growthLog.length <= 10);
    for (const entry of c.growthLog) {
      assert.ok(['task', 'note'].includes(entry.kind) && nonempty(entry.title) && entry.title.length <= 240);
      assert.ok(Number.isFinite(Date.parse(entry.date)));
    }
    if (c.category === 'growth') assert.ok(c.growthLog.length);
    assert.equal(c.expect.careerUnclear, job === '진로 미정 탐색 중');
    assert.equal(typeof c.expect.needsSearch, 'boolean');
    assert.equal(c.expect.minReplyChars, 30);
    assert.equal(c.expect.mustHaveSuggestions, true);
  }
  for (const category of ['posting','activity','learn','plan','document','direction','mentor','growth','edge']) {
    assert.equal(cases.filter(c => c.category === category).length, 6, category);
  }
  for (const persona of ['coach', 'senior', 'expert']) assert.equal(cases.filter(c => c.persona === persona).length, 18);
  assert.deepEqual(Object.values(Object.groupBy(cases, c => c.profile.job)).map(g => g.length), Array(9).fill(6));
  assert.equal(cases.filter(c => c.question.length > 300).length, 2);
});

test('금지 실명 예시, 연락처, 식별번호, 얼굴 자료 및 개인정보 필드 없음', () => {
  const text = JSON.stringify(dataset);
  for (const pattern of [
    /홍길동|김철수|이영희|김민수|김민지|박지민|(?:이름|성명|실명)\s*[:：]?\s*[가-힣]{2,4}/,
    /@|(?:\+82[- .]?|0)(?:1[016789]|2|[3-6]\d)[- .]?\d{3,4}[- .]?\d{4}|\d{6}[- ]?[1-8]\d{6}/,
    /주민등록|학번|생년월일|집주소|얼굴|사진|https?:|data:image|"(?:name|email|phone|address|image|photo)":/i
  ]) assert.equal(pattern.test(text), false, String(pattern));
});

test('전체 드라이런은 외부 fetch 없이 데모 API와 두 라우팅 규칙을 검증한다', async t => {
  const original = process.env;
  process.env = { ...original, DEMO_MODE: 'false', FACTCHAT_API_KEY: 'fake', WEB_SEARCH: 'true', CAREER_API: 'true' };
  t.after(() => { process.env = original; });
  const localFetch = global.fetch;
  let external = 0;
  const requests = t.mock.method(global, 'fetch', (url, options) => {
    if (!/^http:\/\/127\.0\.0\.1:\d+\/api\/chat$/.test(String(url))) {
      external++;
      throw new Error('외부 호출 차단');
    }
    return localFetch(url, options);
  });
  const report = await runDryEval();
  assert.equal(external, 0);
  assert.equal(requests.mock.callCount(), 54);
  assert.equal(process.env.DEMO_MODE, 'false');
  assert.equal(report.total, 54);
  assert.equal(report.failed, 0);
  assert.equal(report.routingAccuracy, 100);
  assert.equal(new Set(report.manualSample).size, 10);
  const sample = report.results.filter(r => report.manualSample.includes(r.id));
  assert.equal(new Set(sample.map(r => r.category)).size, 9);
  assert.equal(Object.keys(report.byCategory).length, 9);
  for (const group of Object.values(report.byCategory)) assert.equal(group.passRate, 100);
  const { avg, p50, p95, max } = report.latencyMs;
  assert.ok(avg >= 0 && avg <= max && p50 >= 0 && p50 <= p95 && p95 <= max);
  for (const [i, row] of report.results.entries()) {
    assert.match(row.response.text, /^\(데모 응답\)/);
    if (row.category === 'mentor') assert.equal(row.response.mentor, true);
    if (cases[i].growthLog.length) assert.ok(row.response.text.includes(cases[i].growthLog[0].title));
  }
});

test('잘못된 기대값은 라우팅 실패이며 범주 내 실패를 먼저 추출한다', () => {
  const item = cases[0];
  for (const key of ['careerUnclear', 'needsSearch']) {
    const expect = { ...item.expect, [key]: !item.expect[key] };
    assert.equal(evaluateRouting({ ...item, expect }).correct, false);
  }
  const rows = cases.map(c => ({ ...c, passed: c.id !== 'EV-06' }));
  assert.equal(selectManualSample(rows)[0].id, 'EV-06');
});

test('유료 승인 조건이 하나라도 빠지면 데이터셋을 읽기 전에 중단한다', () => {
  const env = { ...process.env, DEMO_MODE: 'false', ALLOW_PAID_EVAL: '1', FACTCHAT_API_KEY: 'fake' };
  for (const key of ['ALLOW_PAID_EVAL', 'DEMO_MODE', 'FACTCHAT_API_KEY']) {
    const result = spawnSync(process.execPath, [require.resolve('../scripts/eval-chat'), '--live', '--dataset', 'missing.json'],
      { env: { ...env, [key]: '' }, encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /유료 평가 차단/);
  }
});
