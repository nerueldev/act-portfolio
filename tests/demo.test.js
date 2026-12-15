const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');

// Set blank values before loading the server so dotenv cannot supply real keys.
Object.assign(process.env, {
  DEMO_MODE: 'true',
  WEB_SEARCH: 'true',
  CAREER_API: 'true',
  FACTCHAT_API_KEY: '',
  ONTONG_CAREER_API_KEY: '',
  CAREERNET_API_KEY: '',
  NCS_LEARNING_API_KEY: '',
  HRDKOREA_NCS_API_KEY: ''
});

const localFetch = global.fetch;
let server;
let base;
let backendFetch;

test.before(async () => {
  backendFetch = test.mock.method(global, 'fetch', () => {
    throw new Error('Demo mode attempted an outbound fetch');
  });
  const app = require('../backend/server');
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});

test.afterEach(() => {
  assert.equal(backendFetch.mock.callCount(), 0, 'Demo mode must not call fetch');
});

test.after(async () => {
  test.mock.restoreAll();
  if (server?.listening) {
    await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
});

function post(route, body) {
  return localFetch(`${base}/api/${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'error'
  });
}

for (const stage of ['summary', 'report']) {
  test(`demo analysis returns the ${stage} as JSON inside text`, async () => {
    const response = await post('analysis', { stage, userText: '마케팅 기획 직무를 준비하는 경영학과 학생입니다.' });
    assert.equal(response.status, 200);
    const { text } = await response.json();
    assert.equal(typeof text, 'string');
    const result = JSON.parse(text)[stage];
    assert.ok(result && typeof result === 'object' && !Array.isArray(result), `Expected a ${stage} object`);
    assert.ok(Object.keys(result).length > 0, `Expected a nonempty ${stage}`);
  });
}

const chat = { userText: '지금 지원할 수 있는 마케팅 인턴을 찾아줘', summary: { job: '마케팅 기획' }, history: [] };

test('demo chat returns a reply with suggestions, sources and mentor status', async () => {
  const response = await post('chat', chat);
  assert.equal(response.status, 200);
  const { text, suggestions, sources, mentor } = await response.json();
  assert.equal(typeof text, 'string');
  assert.ok(text.trim());
  assert.ok(Array.isArray(suggestions));
  assert.ok(suggestions.every(s => typeof s === 'string' && s.trim()));
  assert.ok(Array.isArray(sources));
  assert.equal(typeof mentor, 'boolean');
});

test('demo chat rejects malformed history before returning a demo reply', async () => {
  const response = await post('chat', { ...chat, history: [{ role: 'user', text: 42 }] });
  assert.equal(response.status, 400);
});
