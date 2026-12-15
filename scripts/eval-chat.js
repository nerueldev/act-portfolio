// AI 튜터 상담 품질 측정 스크립트 (실제 FactChat 호출, 검색 과금 발생)
// 사용법: DEMO_MODE=false FACTCHAT_MODEL=gpt-5.6-luna node scripts/eval-chat.js [결과파일.json]
// 고정 질문 세트로 상담 API를 호출하고, 같은 모델로 답변 속 추천 항목을 추출해 아래 지표를 계산합니다.
//  - 구체 항목: 공고명·자격증명처럼 바로 찾아볼 수 있는 고유한 이름의 항목 수
//  - 날짜 표기: 모집·접수 마감일이 적힌 항목 비율
//  - 지난 항목: 마감일이 오늘(한국 시간)보다 이전인 항목 수
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
if (process.env.DEMO_MODE?.trim().toLowerCase() !== 'false' || !process.env.FACTCHAT_API_KEY?.trim()) throw new Error('실시간 평가에는 DEMO_MODE=false와 API 키가 필요합니다. 호출 비용이 발생합니다.');
const app = require('../backend/server');
const { generate } = require('../backend/services/aiService');

const CASES = [
  ['마케팅 기획', '마케팅 대외활동 추천해줘'],
  ['마케팅 기획', '지금 지원할 수 있는 마케팅 인턴 있어?'],
  ['마케팅 기획', '마케팅 쪽 자격증 알려줘'],
  ['데이터 분석가', '데이터 분석 인턴 공고 찾아줘'],
  ['데이터 분석가', '데이터 분석 공모전 추천해줘'],
  ['데이터 분석가', '데이터 분석 자격증 시험 일정 알려줘'],
  ['백엔드 개발자', '개발자 대외활동이나 부트캠프 추천해줘'],
  ['백엔드 개발자', '백엔드 인턴 지원할 만한 곳 알려줘'],
  ['기업 HRD 담당자', 'HRD 관련 대외활동 추천해줘'],
  ['기업 HRD 담당자', '인사 직무 자격증 뭐가 좋아?'],
  ['UX 디자이너', 'UX 디자인 공모전 추천해줘'],
  ['UX 디자이너', '디자인 인턴 공고 찾아줘']
];
const CONCURRENCY = 3;

function todayKst() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
}

const JUDGE_PROMPT = [
  '당신은 커리어 상담 답변을 채점하는 평가자입니다. 답변에서 사용자에게 추천한 활동·공고·자격증·교육 항목을 모두 추출하세요.',
  '반환 형식은 JSON only: { "items": [{ "name": "항목 이름", "specific": true 또는 false, "end": "YYYY-MM-DD" 또는 null }] }',
  'specific: 특정 공고명, 프로그램명, 자격증명처럼 그 이름으로 바로 검색해 찾을 수 있으면 true. "기업 서포터즈", "IT 기업 인턴", "관련 공모전"처럼 일반명이면 false.',
  'end: 답변에 적힌 모집·접수 마감일(기간의 끝 날짜). 연도가 없으면 기간 앞부분이나 문맥의 연도를 쓰세요. 답변에 날짜가 없거나 상시 모집이면 null. 날짜를 추측하지 마세요.',
  '답변에서 "이미 마감되어 제외한다"고 명시한 항목은 추천 항목이 아니므로 넣지 마세요.'
].join('\n');

async function judge(reply) {
  const result = await generate(JSON.stringify({ answer: reply }), JUDGE_PROMPT, true, {
    validate: p => Array.isArray(p.items)
  });
  return result.parsed.items;
}

async function runCase(base, [job, question]) {
  const summary = { job, grade: '3학년', major: '관련 전공', certs: [], exps: [], worries: [], strengths: [] };
  const started = Date.now();
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userText: question, summary, history: [], persona: 'coach' })
  });
  const data = await res.json();
  const ms = Date.now() - started;
  if (!res.ok) return { job, question, ms, error: data.error || res.status };
  const items = await judge(data.text);
  return { job, question, ms, reply: data.text, sources: data.sources, items };
}

async function main() {
  const out = process.argv[2];
  const today = todayKst();
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const results = [];
  const queue = CASES.slice();
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length) {
      const c = queue.shift();
      try { results.push(await runCase(base, c)); } catch (e) { results.push({ job: c[0], question: c[1], error: e.message }); }
    }
  }));
  server.close();

  const ok = results.filter(r => !r.error);
  const all = ok.flatMap(r => r.items.map(i => ({ ...i, expired: Boolean(i.end && i.end < today) })));
  const pct = (n, d) => d ? Math.round(n / d * 100) + '%' : '-';
  const stats = {
    today,
    answers: ok.length,
    errors: results.length - ok.length,
    items: all.length,
    specificItems: all.filter(i => i.specific).length,
    datedItems: all.filter(i => i.end).length,
    expiredItems: all.filter(i => i.expired).length,
    answersWithExpired: ok.filter(r => r.items.some(i => i.end && i.end < today)).length,
    answersWith3Specific: ok.filter(r => r.items.filter(i => i.specific).length >= 3).length,
    avgMs: Math.round(ok.reduce((s, r) => s + r.ms, 0) / (ok.length || 1)),
    maxMs: Math.max(0, ...ok.map(r => r.ms))
  };
  console.log('\n질문별 결과');
  for (const r of results) {
    if (r.error) { console.log(`  ✖ [${r.job}] ${r.question} → 오류: ${r.error}`); continue; }
    const exp = r.items.filter(i => i.end && i.end < today).map(i => `${i.name}(${i.end})`);
    console.log(`  [${r.job}] ${r.question} | ${r.ms}ms | 항목 ${r.items.length} · 구체 ${r.items.filter(i => i.specific).length} · 날짜 ${r.items.filter(i => i.end).length}${exp.length ? ' | 지난 항목: ' + exp.join(', ') : ''}`);
  }
  console.log('\n요약 (오늘', today + ')');
  console.log(`  답변 ${stats.answers}개 (오류 ${stats.errors}) · 추천 항목 ${stats.items}개`);
  console.log(`  구체 항목 비율 ${pct(stats.specificItems, stats.items)} · 구체 항목 3개 이상 답변 ${stats.answersWith3Specific}/${stats.answers}`);
  console.log(`  날짜 표기 비율 ${pct(stats.datedItems, stats.items)}`);
  console.log(`  지난 항목 ${stats.expiredItems}개 · 지난 항목이 섞인 답변 ${stats.answersWithExpired}/${stats.answers}`);
  console.log(`  응답 시간 평균 ${stats.avgMs}ms · 최대 ${stats.maxMs}ms`);
  if (out) fs.writeFileSync(out, JSON.stringify({ stats, results }, null, 2));
}

main().catch(e => { console.error(e); process.exit(1); });
