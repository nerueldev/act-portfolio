'use strict';
// 3.0에서 server.js·aiService.js에서 분리한 모듈의 단위 계약을 고정합니다. 외부 호출은 없습니다.
const test = require('node:test');
const assert = require('node:assert/strict');
const { isCareerUnclear, needsSearch, intentPart } = require('../backend/services/intent');
const { LIMITS, validateRequest } = require('../backend/http/validate');
const { extractText, extractResponses, looseParse, finish } = require('../backend/services/responseParser');
const { buildChatPrompt, clearCareerPrompt, unclearCareerPrompt, webSearchRules, searchFormat, careerDataRules } = require('../backend/config/prompt');
const { modeOf, health } = require('../backend/config/runtime');
const { searchNotice } = require('../backend/services/tutor');

test('intent: 직무어가 있으면 명확, 미정 표현만 있으면 불명확', () => {
  assert.equal(isCareerUnclear('아직 모르겠지만 마케팅 쪽'), false);
  assert.equal(isCareerUnclear('뭔가 전문가가 되고 싶은데 모르겠어요'), true);
  assert.equal(isCareerUnclear(''), true);
  assert.equal(isCareerUnclear('백엔드 개발'), false);
});

test('intent: 최신 정보가 필요한 질문만 검색하고, 긴 붙여넣기는 첫·끝 줄만 본다', () => {
  assert.equal(needsSearch('마케팅 대외활동 추천해줘'), true);
  assert.equal(needsSearch('자기소개서 첫 문장을 다듬어 주세요'), false);
  const pasted = ['자기소개서를 봐주세요', '저는 교육 봉사와 합격 경험이 있습니다. '.repeat(20), '문장만 다듬어 주세요'].join('\n');
  assert.equal(intentPart(pasted), '자기소개서를 봐주세요 문장만 다듬어 주세요');
  assert.equal(needsSearch(pasted), false);
});

test('validate: 분석·상담 본문 한도와 형식을 검사한다', () => {
  assert.match(validateRequest('analysis', { userText: ' ' }), /1~12000자/);
  assert.equal(validateRequest('analysis', { userText: 'x'.repeat(LIMITS.userText) }), null);
  assert.match(validateRequest('analysis', { userText: 'x'.repeat(LIMITS.userText + 1) }), /1~12000자/);
  const ok = { userText: '질문', summary: {}, history: [{ role: 'user', text: 'a' }] };
  assert.equal(validateRequest('chat', ok), null);
  assert.ok(validateRequest('chat', { ...ok, userText: 'x'.repeat(LIMITS.question + 1) }));
  assert.ok(validateRequest('chat', { ...ok, history: Array(LIMITS.historyItems + 1).fill({ role: 'user', text: 'a' }) }));
  assert.ok(validateRequest('chat', { ...ok, history: [{ role: 'system', text: 'a' }] }));
  assert.ok(validateRequest('chat', { ...ok, summary: [] }));
  assert.ok(validateRequest('chat', { ...ok, growthLog: [{ kind: 'task', title: 't', extra: 1 }] }));
  assert.ok(validateRequest('chat', { ...ok, growthLog: [{ kind: 'note', title: 't', date: 'not-a-date' }] }));
  assert.equal(validateRequest('chat', { ...ok, growthLog: [{ kind: 'note', title: 't', date: '2026-12-16' }] }), null);
});

test('buildChatPrompt: 진로 명확도·검색·말투·날짜·공공데이터 순서로 조립한다', () => {
  const base = { persona: 'coach', today: '2026-12-16' };
  const plain = buildChatPrompt({ ...base, unclear: false, search: false });
  assert.ok(plain.startsWith(clearCareerPrompt));
  assert.ok(!plain.includes(webSearchRules));
  assert.ok(plain.includes('[오늘 날짜] 2026-12-16'));
  const full = buildChatPrompt({ ...base, unclear: true, search: true, withCareerData: true });
  assert.ok(full.startsWith(unclearCareerPrompt));
  const order = [webSearchRules, searchFormat, '[오늘 날짜] 2026-12-16', careerDataRules].map(part => full.indexOf(part));
  assert.ok(order.every((index, i) => index > -1 && (i === 0 || index > order[i - 1])), order.join(','));
});

test('responseParser: 본문 추출, 인용 출처만 채택, 느슨한 형식 복구', () => {
  assert.equal(extractText({ choices: [{ message: { content: ' 답 ' } }] }), '답');
  assert.equal(extractText({ choices: [{ message: { content: [{ text: 'a' }, { text: 'b' }] } }] }), 'ab');
  const res = extractResponses({ output: [{ type: 'message', content: [{ type: 'output_text', text: '본문',
    annotations: [{ type: 'url_citation', url: 'https://a.example/x', title: 'A' }, { type: 'file_citation', url: 'https://b.example' }] }] }] });
  assert.deepEqual(res, { text: '본문', sources: [{ title: 'A', url: 'https://a.example/x' }] });
  const loose = looseParse('지금 할 일을 정리했어요.\n추천질문: 면접은요? | 자소서는요?\n멘토추천: 예');
  assert.equal(loose.reply, '지금 할 일을 정리했어요.');
  assert.deepEqual(loose.suggestions, ['면접은요?', '자소서는요?']);
  assert.equal(loose.mentor, true);
  assert.throws(() => finish('', false), e => e.code === 'EMPTY');
  assert.throws(() => finish('형식 아님', true, { validate: o => 'summary' in o }), e => e.code === 'FORMAT');
  assert.deepEqual(finish('```json\n{"summary":{}}\n```', true).parsed, { summary: {} });
});

test('runtime: demoOnly 진입점과 키 누락은 항상 demo, 상태 응답에 mode를 싣는다', t => {
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  Object.assign(process.env, { DEMO_MODE: 'false', FACTCHAT_API_KEY: 'synthetic' });
  assert.equal(modeOf({ locals: { demoOnly: true } }), 'demo');
  assert.equal(modeOf({ locals: {} }), 'live');
  assert.equal(health({ locals: {} }).mode, 'live');
  delete process.env.FACTCHAT_API_KEY;
  const h = health({ locals: {} });
  assert.equal(h.mode, 'demo');
  assert.equal(h.demoMode, true);
  assert.equal(h.aiGateway, false);
});

test('searchNotice: 검색 실패와 출처 미확인을 구분하고 공식 공고 확인을 안내한다', () => {
  const fallback = searchNotice('fallback');
  assert.match(fallback.text, /웹 검색에 실패/);
  assert.match(searchNotice('unverified', true).text, /마감된 항목을 제외/);
  for (const notice of [fallback, searchNotice('unverified')]) {
    assert.match(notice.text, /공식 공고/);
    assert.deepEqual([notice.sources, notice.suggestions, notice.mentor], [[], [], false]);
  }
});
