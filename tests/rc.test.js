'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

test('summary adds 입니다 only to noun-phrase strengths', () => {
  const app = readFileSync(require.resolve('../public/js/app.js'), 'utf8');
  // Exercise the renderer without starting the rest of the browser app.
  const renderer = app.match(/function renderSummary\(\)\s*\{[\s\S]*?^  \}/m);
  assert.ok(renderer, 'renderSummary implementation');
  const sumBody = {};
  const sum = { certs: [], exps: ['팀 프로젝트'], worries: [] };
  const render = runInNewContext(`(${renderer[0]})`, {
    sum, sumBody, state: { nick: '' }, document: { getElementById: () => ({}) },
    esc: String, fmtDate: () => ''
  });
  for (const [strength, expected] of [
    ['끈기가 보여요', '끈기가 보여요.'], ['협업에 능숙하다', '협업에 능숙하다.'],
    ['조율을 잘합니다.', '조율을 잘합니다.'], ['문제 해결력', '문제 해결력입니다.']
  ]) {
    sum.strengths = [strength];
    render();
    assert.ok(sumBody.innerHTML.replace(/<[^>]+>/g, '').endsWith(expected), strength);
  }
});

test('evaluation sticky header uses an opaque paper background', () => {
  const css = readFileSync(require.resolve('../public/css/evaluation.css'), 'utf8');
  const header = css.match(/\.ev-hd\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(header, /position:\s*sticky\s*(?:;|$)/);
  assert.match(header, /background:\s*var\(--paper\)\s*(?:;|$)/);
});

test('RC1 public server stays offline with live mode requested', async t => {
  const env = process.env;
  t.after(() => { process.env = env; });
  process.env = {
    DEMO_MODE: 'false', WEB_SEARCH: 'true', CAREER_API: 'true',
    FACTCHAT_API_KEY: 'synthetic', ONTONG_CAREER_API_KEY: 'synthetic',
    CAREERNET_API_KEY: 'synthetic', NCS_LEARNING_API_KEY: 'synthetic',
    HRDKOREA_NCS_API_KEY: 'synthetic'
  };
  t.mock.method(require('dotenv'), 'config', () => ({ parsed: {} }));
  const localFetch = global.fetch;
  const outbound = t.mock.method(global, 'fetch', () => { throw Error('Unexpected outbound request'); });
  const server = require('../server').listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    assert.equal(outbound.mock.callCount(), 0);
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;

  async function request(path, status = 200, body) {
    const options = { redirect: 'error' };
    if (body !== undefined) {
      options.method = 'POST';
      options.headers = { 'Content-Type': 'application/json' };
      options.body = typeof body === 'string' ? body : JSON.stringify(body);
    }
    const response = await localFetch(origin + path, options);
    assert.equal(response.status, status, `${path}: expected HTTP ${status}, got ${response.status}`);
    return response;
  }

  await t.test('both endpoints reject malformed and oversized JSON', async () => {
    for (const path of ['/api/analysis', '/api/chat']) {
      for (const [status, body] of [[400, '{'], [400, { userText: 42 }], [413, { userText: 'x'.repeat(128 * 1024) }]]) {
        const result = await (await request(path, status, body)).json();
        assert.match(result.error, /\S/);
      }
    }
    await request('/api/chat', 400, { userText: '질문', summary: {}, history: [null] });
  });

  await t.test('health, analysis and chat enforce demo mode', async () => {
    const health = await (await request('/api/health')).json();
    assert.equal(health.ok, true);
    assert.equal(health.demoMode, true);
    for (const key of ['aiGateway', 'careerApi', 'webSearch', 'careerDataIntegrated']) {
      assert.equal(health[key], false, key);
    }
    const analysis = await (await request('/api/analysis', 200, {
      stage: 'summary', userText: '[희망 직무] 웹 개발자'
    })).json();
    const { summary } = JSON.parse(analysis.text);
    assert.equal(summary.job, '웹 개발자');
    const chat = await (await request('/api/chat', 200, {
      summary, history: [], userText: '인턴 채용 공고를 찾아줘'
    })).json();
    assert.match(chat.text, /^\(데모 응답\)/);
  });

  await t.test('evaluation page, styles, script and snapshot are available', async () => {
    const html = await (await request('/evaluation.html')).text();
    for (const path of ['/css/evaluation.css', '/js/evaluation.js']) {
      assert.ok(html.includes(path), path);
      assert.match(await (await request(path)).text(), /\S/);
    }
    const snapshot = await (await request('/evaluation.json')).json();
    assert.equal(snapshot.mode, 'dry-run');
    assert.ok(snapshot.cases.length > 0);
    assert.equal(snapshot.cases.length, snapshot.total);
  });
});
