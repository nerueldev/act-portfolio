const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');

const originalEnv = process.env;
const localFetch = global.fetch;
let server;
let base;
let backendFetch;

test.beforeEach(async t => {
  // Swap the reference without enumerating inherited keys or reading .env.
  process.env = { DEMO_MODE: 'true', WEB_SEARCH: 'true', CAREER_API: 'true' };
  t.mock.method(require('dotenv'), 'config', () => ({ parsed: {} }));
  backendFetch = t.mock.method(global, 'fetch', () => {
    throw new Error('Demo mode attempted an outbound fetch');
  });
  const app = require('../backend/server');
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});

test.afterEach(async t => {
  try {
    if (server?.listening) {
      await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
    }
    assert.equal(backendFetch.mock.callCount(), 0, 'Demo mode must not call fetch');
  } finally {
    process.env = originalEnv;
    t.mock.restoreAll();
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

const profiles = [
  { job: '백엔드 개발', grade: '3학년', major: '전산학', certs: ['SQLD', '정보처리기사'],
    exp: '도서 예약 모듈 제작', worry: '동시성 처리', topic: /코드|프로젝트|스택/ },
  { job: '브랜드 마케팅', grade: '4학년', major: '경영학', certs: ['검색광고마케터'],
    exp: '축제 홍보 채널 운영', worry: '전환율 측정', topic: /캠페인|지표/ },
  { job: '진로 미정', grade: '1학년', major: '자유전공', certs: [],
    exp: '독서 모임 진행', worry: '적성 파악', topic: /후보|체험|탐색/ },
  { job: '무대 조명 감독', grade: '2학년', major: '공연예술학', certs: ['조명기능사'],
    exp: '연극 조명 설계', worry: '리허설 시간 배분', topic: /무대 조명 감독/ }
];

function userPayload(p) {
  return [
    '[호칭] 미입력', `[학년] ${p.grade}`, `[전공] ${p.major}`, `[희망 직무] ${p.job}`,
    `[어학·자격증] ${p.certs.join(', ') || '없음'}`,
    `[잘 뛰는 구간 - 경험과 강점] ${p.exp}`,
    `[페이스가 흔들리는 구간 - 고민] ${p.worry}`
  ].join('\n');
}

async function analysis(stage, userText) {
  const response = await post('analysis', { stage, userText });
  assert.equal(response.status, 200);
  const { text } = await response.json();
  assert.equal(typeof text, 'string');
  const result = JSON.parse(text)[stage];
  assert.ok(result && typeof result === 'object' && !Array.isArray(result), `Expected a ${stage} object`);
  assert.ok(Object.keys(result).length > 0, `Expected a nonempty ${stage}`);
  return result;
}

function reportPayload(input, summary) {
  return `${input}\n[정리된 기록] ${JSON.stringify(summary)}`;
}

for (const stage of ['summary', 'report']) {
  test(`demo analysis returns the ${stage} as JSON inside text`, async () => {
    const input = userPayload(profiles[1]);
    await analysis(stage, stage === 'summary' ? input : reportPayload(input, await analysis('summary', input)));
  });
}

const chat = { userText: '지금 지원할 수 있는 마케팅 인턴을 찾아줘', summary: { job: '마케팅 기획' }, history: [], persona: 'coach' };

async function ask(body) {
  const response = await post('chat', body);
  assert.equal(response.status, 200);
  const reply = await response.json();
  const { text, suggestions, sources, mentor } = reply;
  assert.equal(typeof text, 'string');
  assert.ok(text.trim());
  assert.ok(Array.isArray(suggestions) && suggestions.length > 0);
  assert.ok(suggestions.every(s => typeof s === 'string' && s.trim()));
  assert.deepEqual(sources, []);
  assert.equal(typeof mentor, 'boolean');
  return reply;
}

test('demo chat returns a reply with suggestions, sources and mentor status', async () => {
  const reply = await ask(chat);
  assert.equal(reply.mentor, false);
});

test('demo chat uses distinct coach, senior and expert voices for the same plan', async () => {
  const question = { ...chat, userText: '3개월 학습 계획을 짜주세요', summary: { job: '개발', worries: ['시간 관리'] } };
  const coach = await ask(question);
  const senior = await ask({ ...question, persona: 'senior' });
  const expert = await ask({ ...question, persona: 'expert' });
  assert.match(coach.text, /보세요/);
  assert.match(senior.text, /정하자/);
  assert.doesNotMatch(senior.text, /세요|니다|게요/);
  assert.match(expert.text, /3개월 계획:.*입니다/);
  for (const reply of [coach, senior, expert]) {
    assert.match(reply.text, /프로젝트/);
    assert.match(reply.text, /시간 관리/);
  }
  assert.equal((await ask({ ...question, persona: 'unknown' })).text, coach.text);
});

test('demo chat greets back and names the profile and worry only in the opening reply', async () => {
  const summary = { job: '기업교육 담당자', major: '창의인재개발학과', grade: '3학년', worries: ['포트폴리오 준비'] };
  for (const persona of ['coach', 'senior', 'expert']) {
    const first = await ask({ ...chat, userText: '안녕', summary, persona });
    assert.match(first.text, /안녕|왔어/);
    assert.ok(first.text.includes(summary.major) && first.text.includes(summary.worries[0]));
    const later = await ask({ ...chat, summary, persona, history: [{ role: 'user', text: '안녕' }, { role: 'act', text: first.text }] });
    assert.ok(!later.text.includes(summary.major) && !later.text.includes(summary.worries[0]));
  }
  assert.doesNotMatch((await ask({ ...chat, userText: '안녕, 멘토를 연결해줘', summary })).text, /반가워요/);
});

test('demo chat mentions the latest growth record once, not in every reply', async () => {
  const growthLog = [{ kind: 'note', title: '공고 3건 비교', date: '2026-12-20T00:00:00.000Z' }];
  const first = await ask({ ...chat, growthLog });
  assert.ok(first.text.includes('공고 3건 비교'));
  const later = await ask({ ...chat, growthLog, history: [{ role: 'user', text: '질문' }, { role: 'act', text: first.text }] });
  assert.ok(!later.text.includes('공고 3건 비교'));
});

test('direct profile values and confirmed edits carry through summary, report and chat', async () => {
  const input = userPayload({ ...profiles[0], major: '도시환경공학', grade: '졸업 유예', certs: ['OPIc IH', 'GIS 2급'] });
  const summary = await analysis('summary', input);
  assert.equal(summary.major, '도시환경공학');
  assert.equal(summary.grade, '졸업 유예');
  assert.deepEqual(summary.certs, ['OPIc IH', 'GIS 2급']);
  for (const s of [summary, { ...summary, major: '사운드디자인', grade: '수료', certs: ['음향전문사'] }]) {
    const report = await analysis('report', reportPayload(input, s));
    const reply = await ask({ ...chat, summary: s });
    for (const value of [s.major, s.grade, ...s.certs]) {
      assert.ok(report.analysis.includes(value));
      assert.ok(reply.text.includes(value));
    }
  }
  const cleared = { ...summary, major: '미입력', grade: '', certs: [] };
  const report = await analysis('report', reportPayload(input, cleared));
  const reply = await ask({ ...chat, summary: cleared });
  assert.doesNotMatch(report.analysis + reply.text, /미입력|도시환경공학|졸업 유예|OPIc|GIS/);
});

test('demo chat follows the latest growth entry without treating notes as completed tasks', async () => {
  const task = { kind: 'task', title: '캠페인 분석', date: '2026-01-10' };
  const note = { kind: 'note', title: '설문 문항 고민 중', date: '2026-01-11' };
  const progress = await ask({ ...chat, growthLog: [task] });
  assert.match(progress.text, /캠페인 분석.*완료.*다음/);
  const followUp = await ask({ ...chat, growthLog: [task, note] });
  assert.match(followUp.text, /설문 문항 고민 중.*기록.*이번 주/);
  assert.doesNotMatch(followUp.text, /설문 문항 고민 중.*완료/);
});

test('demo chat rejects malformed growth logs', async () => {
  const task = { kind: 'task', title: '지원서 작성' };
  for (const growthLog of [null, {}, [{ ...task, date: {} }], [{ ...task, date: 'invalid' }],
    [{ ...task, extra: 'unexpected' }], Array(10).fill({ ...task, title:'가'.repeat(240) }),
    Array(11).fill(task), [null], [{ ...task, kind: 'plan' }],
    [{ ...task, title: 1 }], [{ ...task, title: '' }], [{ ...task, title: '가'.repeat(241) }]]) {
    const response = await post('chat', { ...chat, growthLog });
    assert.equal(response.status, 400);
  }
});

test('demo chat rejects malformed history before returning a demo reply', async () => {
  const response = await post('chat', { ...chat, history: [{ role: 'user', text: 42 }] });
  assert.equal(response.status, 400);
});

function nonempty(value) {
  assert.ok(typeof value === 'string' && value.trim());
}

async function checkProfile(p, previous) {
  const input = userPayload(p);
  const summary = await analysis('summary', input);
  for (const key of ['job', 'grade', 'major', 'certs']) assert.deepEqual(summary[key], p[key]);
  assert.deepEqual(summary.exps, [p.exp]);
  assert.deepEqual(summary.worries, [p.worry]);
  assert.ok(Array.isArray(summary.strengths) && summary.strengths.length > 0);
  summary.strengths.forEach(nonempty);

  // An edit on the summary screen must take precedence over the original form.
  const confirmed = { ...summary, exps: [`${p.exp} 완료`] };
  const report = await analysis('report', reportPayload(input, confirmed));
  assert.deepEqual(report.experience, confirmed.exps);
  assert.deepEqual(report.activities, confirmed.exps);
  for (const key of ['analysis', 'feedback', 'recommendationText']) nonempty(report[key]);
  assert.ok(report.analysis.includes(confirmed.exps[0]) && report.analysis.includes(p.worry));
  if (p.job !== '진로 미정') assert.ok(report.analysis.includes(p.job));
  assert.ok(Array.isArray(report.recommendations) && report.recommendations.length > 0);
  report.recommendations.forEach(nonempty);
  assert.match([report.analysis, ...report.recommendations].join(' '), p.topic);
  assert.ok(Array.isArray(report.actions) && report.actions.length > 0);
  for (const action of report.actions) {
    assert.ok(['자격증', '교육과정', '대외활동', '인턴·채용'].includes(action.type));
    nonempty(action.title);
    nonempty(action.reason);
  }
  assert.deepEqual(report.mapPoints.map(point => point.type), ['start', 'experience', 'activity', 'recommendation']);
  report.mapPoints.forEach(point => nonempty(point.label));

  const reply = await ask({ ...chat, userText: '3개월 계획을 짜주세요', summary: { ...confirmed, ...report } });
  assert.match(reply.text, p.topic);
  assert.ok(reply.text.includes(p.worry));
  assert.equal(reply.mentor, false);
  const responses = JSON.stringify({ summary, report, reply });
  for (const marker of previous) {
    assert.ok(!responses.includes(marker), `${p.job}: leaked previous profile field ${marker}`);
  }
  previous.push(p.job, p.major, ...p.certs, p.exp, p.worry);
}

for (const mode of [undefined, 'true', 'false']) {
  const hasKey = mode !== 'false';
  test(`DEMO_MODE=${mode ?? 'unset'}, ${hasKey ? 'fake key' : 'missing key'}: health and isolated demo flows`, async () => {
    if (mode === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = mode;
    if (hasKey) process.env.FACTCHAT_API_KEY = 'synthetic-test-key';

    const response = await localFetch(`${base}/api/health`, { redirect: 'error' });
    assert.equal(response.status, 200);
    const health = await response.json();
    assert.equal(health.demoMode, true);
    assert.equal(health.aiGateway, false); // Reports active capabilities, not installed credentials.
    assert.equal(health.webSearch, false);
    assert.equal(health.careerApi, false);

    const previous = [];
    for (const profile of profiles) await checkProfile(profile, previous);
  });
}
