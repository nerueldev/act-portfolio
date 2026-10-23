// AI 상담 요청이 FactChat과 공공 API에 무엇을 보내는지 검증합니다.
// 실제 키 없이 돌 수 있도록 fetch를 가로채 요청을 기록하고 고정 응답을 돌려줍니다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

process.env.FACTCHAT_API_KEY = 'test-key';
process.env.DEMO_MODE = 'false';
process.env.WEB_SEARCH = 'true';
process.env.CAREERNET_API_KEY = 'test-career-key';
delete process.env.CAREER_API;

const realFetch = global.fetch;
let calls = [];
// 검색 응답 본문과 인용을 테스트마다 바꿀 수 있게 둡니다.
const DEFAULT_SEARCH = { text: '링커리어에서 마케팅 서포터즈 모집 공고를 확인할 수 있어요.\n추천질문: 지원서는 어떻게 쓰나요? | 마감은 언제인가요?\n멘토추천: 아니오', citations: [] };
let searchReply = DEFAULT_SEARCH;
global.fetch = async (url, init = {}) => {
  const href = String(url);
  if (href.startsWith('http://127.0.0.1')) return realFetch(url, init);
  const body = init.body ? JSON.parse(init.body) : null;
  calls.push({ url: href, body });
  const json = data => new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
  if (href.includes('/responses/')) {
    return json({ output_text: searchReply.text, output: [{ type: 'message', content: [{ type: 'output_text', text: searchReply.text,
      annotations: searchReply.citations.map(c => ({ type: 'url_citation', ...c })) }] }] });
  }
  if (href.includes('/chat/completions')) {
    return json({ choices: [{ message: { content: JSON.stringify({ reply: '첫 문장은 결론부터 쓰세요.', suggestions: [], mentor: false, sources: [] }) } }] });
  }
  // 공공 API는 키 만료 상황을 흉내 냅니다.
  return new Response('<html>SERVICE KEY IS NOT REGISTERED</html>', { status: 401 });
};

const app = require('../backend/server');
let server, base;

test.before(async () => {
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); global.fetch = realFetch; });
test.beforeEach(() => { calls = []; searchReply = DEFAULT_SEARCH; delete process.env.CAREER_API; });

const summary = { job: '마케팅 기획', grade: '3학년', major: '경영학', certs: [], exps: [], worries: [], strengths: [] };
async function chat(question, job = summary.job) {
  const res = await realFetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userText: question, summary: { ...summary, job }, history: [], persona: 'coach' })
  });
  return { status: res.status, data: await res.json() };
}
const aiCall = () => calls.find(c => c.url.includes('factchat'));
const careerCalls = () => calls.filter(c => !c.url.includes('factchat'));
const promptOf = call => call.body.instructions || call.body.messages[0].content;

test('활동·자격증·인턴 질문은 웹 검색으로 보내고 직무 사이트를 우선하도록 지시한다', async () => {
  for (const q of ['마케팅 대외활동 추천해줘', '지금 지원할 수 있는 인턴 찾아줘', '따면 좋은 자격 알려줘', '서포터즈 같은 거 뭐가 있어?', '방학 동안 경험 쌓을 곳 있을까?']) {
    calls = [];
    const { status, data } = await chat(q);
    assert.equal(status, 200, q);
    const call = aiCall();
    assert.ok(call.url.endsWith('/responses/'), `${q} → 웹 검색이어야 함`);
    const prompt = promptOf(call);
    for (const site of ['링커리어', '사람인', '잡코리아', 'Q-Net']) assert.ok(prompt.includes(site), `${site} 누락`);
    assert.ok(prompt.includes('답변을 피하지 마세요'));
    assert.equal(call.body.tools[0].search_context_size, 'medium');
    assert.ok(data.text.includes('링커리어'));
  }
});

test('조언 질문은 검색 없이 일반 응답으로 처리한다', async () => {
  const { status } = await chat('자기소개서 첫 문장 어떻게 써?');
  assert.equal(status, 200);
  assert.ok(aiCall().url.endsWith('/chat/completions'));
});

test('회피를 유도하던 금지 문구가 상담 프롬프트에 남아 있지 않다', async () => {
  await chat('마케팅 대외활동 추천해줘');
  const prompt = promptOf(aiCall());
  assert.ok(!prompt.includes('확실하지 않으면 추천하지 마세요'));
  assert.ok(!prompt.includes('답할 수 없는 최신 정보'));
  assert.ok(!prompt.includes('직무 데이터 참고자료 규칙'));
});

test('CAREER_API 기본값(끔)에서는 공공 API를 호출하지 않는다', async () => {
  await chat('마케팅 대외활동 추천해줘');
  assert.equal(careerCalls().length, 0);
  const health = await (await realFetch(`${base}/api/health`)).json();
  assert.equal(health.careerApi, false);
  assert.equal(health.webSearch, true);
});

test('CAREER_API=true면 공공 API를 조회하고, 실패해도 상담은 이어진다', async () => {
  process.env.CAREER_API = 'true';
  const { status } = await chat('마케팅 대외활동 추천해줘');
  assert.equal(status, 200);
  assert.ok(careerCalls().length > 0);
  const call = aiCall();
  assert.ok(promptOf(call).includes('참고자료가 비어 있다는 이유로 답변을 피하지 마세요'));
  assert.ok(call.body.input.includes('[직무 데이터 참고자료]'));
});

test('페이스메이커 활동 권유(opt-in)가 화면에서 제거되고 멘토 카드는 남아 있다', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const html = read('public/index.html'), js = read('public/js/app.js'), css = read('public/css/style.css');
  for (const [name, text] of [['index.html', html], ['app.js', js], ['style.css', css]]) {
    assert.ok(!/optin/i.test(text), `${name}에 optin이 남아 있음`);
  }
  assert.ok(!html.includes('페이스메이커로 활동'));
  assert.ok(!js.includes('isPacemakerEligible'));
  assert.ok(js.includes('var PACERS'), '멘토 카드 데이터는 유지');
  assert.ok(html.includes('id="prow"'), '멘토 카드 영역은 유지');
});

test('프롬프트에 한국 기준 오늘 날짜를 넣고, 마감이 지난 항목과 그 출처를 응답에서 뺀다', async () => {
  const { todayKst } = require('../backend/services/deadlines');
  searchReply = {
    text: [
      '지금 지원할 수 있는 활동이에요.',
      '■ 지난 서포터즈 | A사 | 모집기간 2020-05-01 ~ 2020-06-10 | 대학생 | 콘텐츠 기획',
      '■ 다음 해 서포터즈 | B사 | 모집기간 2099-01-01 ~ 2099-02-01 | 대학생 | 브랜드 기획',
      '추천질문: 지원서는 어떻게 쓰나요? | 면접은 어떤가요?',
      '멘토추천: 아니오'
    ].join('\n'),
    citations: [
      { title: '지난 서포터즈 모집', url: 'https://linkareer.com/activity/1' },
      { title: '다음 해 서포터즈 모집', url: 'https://linkareer.com/activity/2' }
    ]
  };
  const { status, data } = await chat('마케팅 대외활동 추천해줘');
  assert.equal(status, 200);
  assert.ok(promptOf(aiCall()).includes(`[오늘 날짜] ${todayKst()}`));
  assert.ok(promptOf(aiCall()).includes('■ 유형 | 이름 | 주최·시행기관 | 모집기간'));
  assert.ok(!data.text.includes('지난 서포터즈'));
  assert.ok(data.text.includes('- 다음 해 서포터즈 (B사) · 모집기간 2099-01-01 ~ 2099-02-01'));
  assert.deepEqual(data.sources.map(s => s.url), ['https://linkareer.com/activity/2']);
  assert.equal(data.suggestions.length, 2);
});
