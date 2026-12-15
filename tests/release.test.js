'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { runDryEval } = require('../scripts/eval-chat');
const { publicReport } = require('../scripts/eval-snapshot');

test('공개 서버는 실시간 설정과 키가 있어도 외부 호출을 차단한다', async t => {
  const old = process.env;
  process.env = { ...old, FACTCHAT_API_KEY: 'synthetic', DEMO_MODE:'false', WEB_SEARCH:'true', CAREER_API:'true' };
  t.after(() => { process.env = old; });
  const localFetch = global.fetch;
  const outbound = t.mock.method(global, 'fetch', () => { throw Error('외부 요청'); });
  const server = require('../server').listen(0,'127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const health = await (await localFetch(base + '/api/health')).json();
  assert.equal(health.demoMode,true);
  for (const name of ['aiGateway','careerApi','webSearch','careerDataIntegrated']) assert.equal(health[name],false);
  for (const kind of ['analysis','chat']) {
    const response = await localFetch(base + '/api/' + kind, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({userText:'인턴 채용 공고를 찾아줘',summary:{job:'웹 개발자'},history:[]})
    });
    assert.equal(response.status,200);
    const data = await response.json();
    if (kind === 'chat') assert.match(data.text,/^\(데모 응답\)/);
  }
  assert.equal(outbound.mock.callCount(),0);
});

test('공개 평가 결과는 고정 문항 재실행과 일치하며 원문 응답·프로필을 포함하지 않는다', async () => {
  const report = await runDryEval();
  assert.throws(() => publicReport({...report,mode:'live'}));
  const {node, measuredAt, latencyMs, ...saved} = require('../public/evaluation.json');
  const {latencyMs: timing, ...fresh} = publicReport(report);
  assert.deepEqual(saved,fresh);
  assert.match(node,/^v22\./);
  assert.ok(Number.isFinite(Date.parse(measuredAt)));
  assert.ok(latencyMs.p50 <= latencyMs.p95 && latencyMs.p95 <= latencyMs.max);
  for (const c of saved.cases) {
    assert.deepEqual(Object.keys(c).sort(), ['careerUnclear','category','id','needsSearch','passed','question','routingCorrect']);
  }
});

test('실시간 검색이 필요한 평가에서 대체 응답과 빈 출처는 근거로 인정하지 않는다', () => {
  const { hasSearchEvidence } = require('../scripts/eval-chat');
  const sources = [{url:'https://example.invalid/notice'}];
  for (const searchStatus of ['not_requested','fallback','unverified',undefined]) {
    assert.equal(hasSearchEvidence({searchStatus,sources}),false);
  }
  assert.equal(hasSearchEvidence({searchStatus:'cited',sources:[]}),false);
  assert.equal(hasSearchEvidence({searchStatus:'cited',sources}),true);
});
