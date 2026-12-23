const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { runAudit, isForbidden, isApprovedAsset } = require('../scripts/audit-public');

test('public release audit has no violations', () => {
  assert.deepEqual(runAudit(), []);
});

test('only the three approved AI-generated mentor portraits are allowed', () => {
  const read = name => require('node:fs').readFileSync(require('node:path').join(__dirname, '../public/assets', name));
  const jiwon = read('mentor-kim-jiwon.jpg');
  const ext = '.jpg'; // 금지된 파일 이름이 이 파일의 검사에 걸리지 않게 나눠 씁니다.
  assert.equal(isApprovedAsset('mentor-kim-jiwon.jpg', jiwon), true);
  assert.equal(isApprovedAsset('mentor-lee-sua.jpg', jiwon), false, '이름이 같아도 내용이 다르면 막습니다');
  assert.equal(isApprovedAsset(`mentor-new-person${ext}`, jiwon), false);
  assert.equal(isForbidden('assets/mentor-kim-jiwon.jpg'), false);
  for (const name of ['mentor-new-person', 'pacer1', 'runner'].map(stem => stem + ext)) assert.equal(isForbidden(name), true, name);
});

test('every mentor card is labelled as fictional', () => {
  const root = require('node:path').join(__dirname, '../public');
  const read = file => require('node:fs').readFileSync(require('node:path').join(root, file), 'utf8');
  assert.match(read('index.html'), /class="mentor-note"[^]*?가상 인물[^]*?AI로 만든 이미지[^]*?예약은 접수되지 않/);
  assert.match(read('js/features/mentor.js'), /가상 인물, AI 생성 이미지/);
});

test('offline demo serves the page, assets and complete API journey', async t => {
  const env = process.env;
  const localFetch = global.fetch;
  t.after(() => { process.env = env; });
  process.env = { DEMO_MODE: 'true', FACTCHAT_API_KEY: 'synthetic-test-key' };
  t.mock.method(require('dotenv'), 'config', () => ({ parsed: {} }));
  const outbound = t.mock.method(global, 'fetch', () => {
    throw new Error('Unexpected outbound request');
  });
  const app = require('../backend/server');
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    assert.equal(outbound.mock.callCount(), 0);
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  async function request(route, status = 200, body) {
    const url = new URL(route, origin);
    assert.equal(url.origin, origin);
    const options = { redirect: 'error' };
    if (body !== undefined) {
      options.method = 'POST';
      options.headers = { 'Content-Type': 'application/json' };
      options.body = typeof body === 'string' ? body : JSON.stringify(body);
    }
    const response = await localFetch(url, options);
    assert.ok([].concat(status).includes(response.status), `${route}: HTTP ${response.status}`);
    return response;
  }

  const html = await (await request('/')).text();
  assert.ok(!html.includes('Social Science Meets AI'));
  const scripts = [];
  for (const [tag, name] of html.matchAll(/<(script|link|img)\b[^>]*>/gi)) {
    const attrs = {};
    for (const [, key, double, single, bare] of tag.matchAll(/\s(src|href|rel)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
      attrs[key.toLowerCase()] = double ?? single ?? bare;
    }
    const type = name.toLowerCase();
    if (type === 'link' && !/\bstylesheet\b/i.test(attrs.rel)) continue;
    const ref = type === 'link' ? attrs.href : attrs.src;
    if (ref === undefined) continue;
    const url = new URL(ref, origin);
    if (url.origin !== origin) continue;
    if (type === 'script') scripts.push(url.pathname);
    await (await request(url)).arrayBuffer();
  }
  // 3.0은 ES 모듈 하나(main.js)로 진입하고, 정적 import를 따라 모든 모듈이 서빙되는지 확인합니다.
  assert.deepEqual(scripts, ['/js/main.js']);
  assert.match(html, /<script type="module" src="js\/main\.js">/);
  const seen = new Set();
  const queue = ['/js/main.js'];
  while (queue.length) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    seen.add(path);
    const res = await request(path);
    assert.match(res.headers.get('content-type') || '', /javascript/, path);
    const source = await res.text();
    for (const [, spec] of source.matchAll(/\bfrom\s+['"](\.\.?\/[^'"]+)['"]/g)) {
      queue.push(new URL(spec, origin + path).pathname);
    }
  }
  for (const name of ['main', 'state', 'ui/dom', 'lib/api', 'lib/format', 'lib/store', 'lib/growth', 'lib/plan',
    'features/analysis', 'features/intake', 'features/summary', 'features/result', 'features/chat', 'features/mentor', 'features/landing']) {
    assert.ok(seen.has(`/js/${name}.js`), `${name}.js not reachable from main.js`);
  }
  await request('/.env', [403, 404]);
  const health = await (await request('/api/health')).json();
  assert.equal(health.ok, true);
  assert.equal(health.demoMode, true);

  async function analyze(stage, userText) {
    const response = await request('/api/analysis', 200, { stage, userText });
    return JSON.parse((await response.json()).text)[stage];
  }
  const input = '[학년] 3학년\n[전공] 전산학\n[희망 직무] 백엔드 개발';
  const summary = await analyze('summary', input);
  assert.equal(summary.job, '백엔드 개발');
  const report = await analyze('report', `${input}\n[정리된 기록] ${JSON.stringify(summary)}`);
  assert.match(report.analysis, /전산학/);
  const chat = await request('/api/chat', 200, {
    summary: { ...summary, ...report }, history: [], persona: 'senior', userText: '다음에는 무엇을 할까?',
    growthLog: [{ kind: 'task', title: '예약 모듈 제작', date: '2026-01-10' }]
  });
  const reply = await chat.json();
  assert.match(reply.text, /같이 보자/);
  assert.match(reply.text, /예약 모듈 제작.*완료/);
  await request('/api/unknown', 404);
  await request('/api/chat', 400, '{');
});
