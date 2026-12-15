// Phase 6 AI 품질·안정성 보강을 검증합니다.
// 출처 URL 정리, 직무 데이터 캐시, 진로 명확성·검색 판단, 프롬프트 계약을 확인합니다.
// fetch는 모두 가로채며 실제 네트워크 요청은 보내지 않습니다.
const test = require('node:test');
const assert = require('node:assert/strict');

const realFetch = global.fetch;
const realNow = Date.now;
let fetchCalls = [];
let fetchMode = 'ok';
global.fetch = async url => {
  fetchCalls.push(String(url));
  if (fetchMode === 'fail') return new Response('<html>ERROR</html>', { status: 500 });
  return new Response(JSON.stringify({ dataSearch: { content: [
    { job: '마케터', summary: '시장 조사와 홍보 전략을 맡습니다.', jobdicSeq: '123' }
  ] } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};

const app = require('../backend/server');
const { collectSources, normalizeUrl } = require('../backend/services/sources');
const career = require('../backend/services/careerDataService');
const prompts = require('../backend/config/prompt');

const CAREER_KEYS = ['ONTONG_CAREER_API_KEY', 'CAREERNET_API_KEY', 'NCS_LEARNING_API_KEY', 'HRDKOREA_NCS_API_KEY'];
let timeOffset = 0;

test.before(() => {
  // server.js가 .env를 읽었더라도 커리어넷 하나만 설정된 상태로 고정합니다.
  for (const key of CAREER_KEYS) delete process.env[key];
  delete process.env.CAREERNET_API_URL;
  process.env.CAREERNET_API_KEY = 'test-career-key';
  Date.now = () => realNow() + timeOffset;
});
test.after(() => { global.fetch = realFetch; Date.now = realNow; });
test.beforeEach(() => {
  fetchCalls = [];
  fetchMode = 'ok';
  timeOffset = 0;
  delete process.env.CAREER_CACHE_TTL_MS;
  career.clearCareerCache();
});

// ---- sources.js ----
test('normalizeUrl rejects non-http(s) and malformed URLs', () => {
  assert.equal(normalizeUrl('javascript:alert(1)'), '');
  assert.equal(normalizeUrl('JaVaScRiPt:alert(1)'), '');
  assert.equal(normalizeUrl('data:text/html;base64,PHNjcmlwdD4='), '');
  assert.equal(normalizeUrl('ftp://example.com/file'), '');
  assert.equal(normalizeUrl('file:///etc/passwd'), '');
  assert.equal(normalizeUrl('https://user:pw@example.com/'), '');
  assert.equal(normalizeUrl('not a url'), '');
  assert.equal(normalizeUrl(''), '');
  assert.equal(normalizeUrl(null), '');
  assert.equal(normalizeUrl('https://example.com/' + 'a'.repeat(3000)), '');
});

test('normalizeUrl strips tracking params, hash and trailing slash', () => {
  assert.equal(normalizeUrl('https://Example.com/path/?utm_source=x&utm_medium=y&id=3#top'), 'https://example.com/path?id=3');
  assert.equal(normalizeUrl('https://example.com/a?fbclid=abc'), 'https://example.com/a');
  assert.equal(normalizeUrl('https://example.com/a/?gclid=abc&q=1'), 'https://example.com/a?q=1');
  assert.equal(normalizeUrl('https://example.com/'), 'https://example.com');
  assert.equal(normalizeUrl('http://example.com/page.'), 'http://example.com/page');
});

test('collectSources drops unsafe links and deduplicates normalized URLs', () => {
  const { sources } = collectSources('답변 본문입니다.', {
    model: [
      { title: '링커리어 공고', url: 'https://linkareer.com/activity/1/?utm_source=ai' },
      { title: '링커리어 공고 다시', url: 'https://linkareer.com/activity/1' },
      { title: '위험한 링크', url: 'javascript:alert(1)' },
      { title: '데이터 링크', url: 'data:text/html,hi' }
    ],
    cited: [
      { title: '사람인', url: 'https://www.saramin.co.kr/job?fbclid=zz' },
      { title: '사람인 중복', url: 'https://www.saramin.co.kr/job/' }
    ]
  });
  const urls = sources.map(s => s.url);
  assert.deepEqual(urls, ['https://linkareer.com/activity/1', 'https://www.saramin.co.kr/job']);
  assert.ok(sources.every(s => /^https?:\/\//.test(s.url)));
});

test('collectSources removes tracking params from links found in reply text', () => {
  const { reply, sources } = collectSources('자세한 내용은 [고용24](https://www.work24.go.kr/?gclid=1&utm_campaign=a)에서 보세요.');
  assert.equal(reply, '자세한 내용은 고용24에서 보세요.');
  assert.deepEqual(sources, [{ title: '고용24', url: 'https://www.work24.go.kr' }]);
});

// ---- careerDataService.js cache ----
test('career cache: repeated lookup with same job hits the cache', async () => {
  const first = await career.searchCareerData({ job: '마케터', question: '마케터 자격증 알려줘' });
  const callsAfterFirst = fetchCalls.length;
  assert.ok(callsAfterFirst > 0);
  assert.equal(first.sources[0].items[0].title, '마케터');
  const second = await career.searchCareerData({ job: '  마케터 ', question: '다른 질문이에요' });
  assert.equal(fetchCalls.length, callsAfterFirst, 'cache hit must not call fetch');
  assert.deepEqual(second.sources, first.sources);
  assert.equal(second.query.question, '다른 질문이에요');
});

test('career cache: different job is a miss', async () => {
  await career.searchCareerData({ job: '마케터', question: '' });
  const n = fetchCalls.length;
  await career.searchCareerData({ job: '회계사', question: '' });
  assert.ok(fetchCalls.length > n);
});

test('career cache: question intent is part of the key when job is empty', async () => {
  await career.searchCareerData({ job: '', question: '마케터' });
  const n = fetchCalls.length;
  await career.searchCareerData({ job: '', question: '  마케터  ' });
  assert.equal(fetchCalls.length, n);
  await career.searchCareerData({ job: '', question: '간호사' });
  assert.ok(fetchCalls.length > n);
});

test('career cache: entries expire after TTL', async () => {
  process.env.CAREER_CACHE_TTL_MS = '1000';
  await career.searchCareerData({ job: '마케터' });
  const n = fetchCalls.length;
  timeOffset = 500;
  await career.searchCareerData({ job: '마케터' });
  assert.equal(fetchCalls.length, n, 'still fresh');
  timeOffset = 2000;
  await career.searchCareerData({ job: '마케터' });
  assert.ok(fetchCalls.length > n, 'expired entry refetches');
});

test('career cache: default TTL is 10 minutes', async () => {
  await career.searchCareerData({ job: '마케터' });
  const n = fetchCalls.length;
  timeOffset = 9 * 60 * 1000;
  await career.searchCareerData({ job: '마케터' });
  assert.equal(fetchCalls.length, n);
  timeOffset = 11 * 60 * 1000;
  await career.searchCareerData({ job: '마케터' });
  assert.ok(fetchCalls.length > n);
});

test('career cache: TTL 0 disables caching and failures are not cached', async () => {
  process.env.CAREER_CACHE_TTL_MS = '0';
  await career.searchCareerData({ job: '마케터' });
  const n = fetchCalls.length;
  await career.searchCareerData({ job: '마케터' });
  assert.ok(fetchCalls.length > n);

  delete process.env.CAREER_CACHE_TTL_MS;
  career.clearCareerCache();
  fetchMode = 'fail';
  const failed = await career.searchCareerData({ job: '마케터' });
  assert.equal(failed.sources.length, 0);
  assert.ok(failed.unavailable.some(u => u.includes('조회 실패')));
  fetchMode = 'ok';
  const m = fetchCalls.length;
  const ok = await career.searchCareerData({ job: '마케터' });
  assert.ok(fetchCalls.length > m, 'failure result must not be served from cache');
  assert.equal(ok.sources.length, 1);
});

test('career cache: holds at most 50 entries and evicts the oldest', async () => {
  for (let i = 0; i < 51; i++) await career.searchCareerData({ job: `직무${i}` });
  const n = fetchCalls.length;
  await career.searchCareerData({ job: '직무50' });
  assert.equal(fetchCalls.length, n, 'newest entry still cached');
  await career.searchCareerData({ job: '직무0' });
  assert.ok(fetchCalls.length > n, 'oldest entry evicted');
});

test('career cache: returned objects are copies', async () => {
  const first = await career.searchCareerData({ job: '마케터' });
  first.sources[0].items[0].title = '변조됨';
  const second = await career.searchCareerData({ job: '마케터' });
  assert.equal(second.sources[0].items[0].title, '마케터');
});

// ---- server helpers ----
test('app.helpers is attached and module export is still the express app', () => {
  assert.equal(typeof app, 'function');
  assert.equal(typeof app.listen, 'function');
  assert.equal(typeof app.helpers.isCareerUnclear, 'function');
  assert.equal(typeof app.helpers.needsSearch, 'function');
});

test('isCareerUnclear: purely undecided phrases are unclear', () => {
  const { isCareerUnclear } = app.helpers;
  for (const job of ['', '   ', null, undefined, '미입력', '없음', '진로 미정', '아직 모르겠어요', '잘 모르겠음',
    '아직 정하지 못했어요', '고민 중', '탐색 중입니다', '아무거나 괜찮아요', '상관없음', '뭘 해야 할지 막막해요',
    '뭔가 전문가가 되고 싶은데 모르겠어요', 'undecided', 'N/A', '-', '?']) {
    assert.equal(isCareerUnclear(job), true, `expected unclear: ${job}`);
  }
});

test('isCareerUnclear: phrases with concrete job words stay clear', () => {
  const { isCareerUnclear } = app.helpers;
  for (const job of ['마케팅 기획', '백엔드 개발', '아직 모르겠지만 마케팅 쪽', '개발자랑 디자이너 사이에서 고민 중',
    '데이터 분석가', '간호사', '공무원 준비 중인데 직렬은 미정', '무대 조명 감독', 'UX 디자이너', 'PM']) {
    assert.equal(isCareerUnclear(job), false, `expected clear: ${job}`);
  }
});

test('needsSearch: time-sensitive or concrete requests need search', () => {
  const { needsSearch } = app.helpers;
  for (const q of ['지금 지원할 수 있는 마케팅 인턴 찾아줘', '정보처리기사 시험 일정 알려줘', '2026년 공모전 추천해줘',
    '국비 부트 캠프 어디서 신청해?', '대외 활동 경험을 쌓고 싶어']) {
    assert.equal(needsSearch(q), true, `expected search: ${q}`);
  }
});

test('needsSearch: advice-only and empty questions skip search', () => {
  const { needsSearch } = app.helpers;
  for (const q of ['', null, '자기소개서 첫 문단을 다듬어줘', '면접에서 긴장을 줄이는 방법은?', '3개월 학습 계획을 짜주세요']) {
    assert.equal(needsSearch(q), false, `expected no search: ${q}`);
  }
});

test('needsSearch: long pasted text only checks the short request lines', () => {
  const { needsSearch } = app.helpers;
  const body = '저는 교육 봉사 동아리에서 활동했고 합격 경험이 있습니다. '.repeat(10);
  assert.equal(needsSearch(`자기소개서 피드백 부탁해\n${body}\n문장만 다듬어줘`), false);
  assert.equal(needsSearch(`${body}\n이 경험을 살릴 인턴 공고 찾아줘`), true);
});

// ---- prompt contract ----
test('prompt contract: recommendations tie to major/experience/worry', () => {
  for (const p of [prompts.reportPrompt, prompts.clearCareerPrompt, prompts.unclearCareerPrompt]) {
    assert.match(p, /전공, 경험, 고민 중 최소 하나/);
  }
});

test('prompt contract: fabricated URLs are prohibited everywhere links can appear', () => {
  for (const p of [prompts.reportPrompt, prompts.clearCareerPrompt, prompts.unclearCareerPrompt]) {
    assert.match(p, /URL을 지어내거나 추측해서 쓰지 마세요/);
  }
  assert.match(prompts.webSearchRules, /링크를 지어내거나 추측해서 쓰지 마세요/);
});

test('prompt contract: chat prompts keep JSON format and sources field', () => {
  for (const p of [prompts.clearCareerPrompt, prompts.unclearCareerPrompt]) {
    assert.match(p, /JSON only/);
    assert.match(p, /"sources"/);
  }
  assert.equal(prompts.chatPrompt, prompts.clearCareerPrompt);
});

test('no real network calls were attempted', () => {
  // 가로챈 fetch만 사용되었으므로 기록된 주소는 모두 설정된 공공 API 주소입니다.
  assert.ok(fetchCalls.every(u => u.startsWith('https://www.career.go.kr/')));
});
