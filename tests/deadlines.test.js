// 마감 지난 추천 항목 제거 로직 검증
const test = require('node:test');
const assert = require('node:assert/strict');
const { todayKst, periodEnd, dropExpired, keepSource } = require('../backend/services/deadlines');

const TODAY = '2026-10-23';

test('한국 시간 기준으로 오늘 날짜를 계산한다 (UTC 자정 직전은 한국에서 다음 날)', () => {
  assert.equal(todayKst(new Date('2026-10-23T16:30:00Z')), '2026-10-24');
  assert.equal(todayKst(new Date('2026-10-23T14:59:00Z')), '2026-10-23');
});

test('여러 날짜 표기에서 기간의 끝 날짜를 읽는다', () => {
  assert.equal(periodEnd('모집기간 2026-10-01 ~ 2026-11-05', TODAY), '2026-11-05');
  assert.equal(periodEnd('모집기간 2026.10.27(화) ~ 11.3(화)', TODAY), '2026-11-03');
  assert.equal(periodEnd('접수기간 2026년 11월 2일 ~ 11월 6일', TODAY), '2026-11-06');
  assert.equal(periodEnd('모집기간 2026/12/20 ~ 1/10', TODAY), '2027-01-10');
  assert.equal(periodEnd('모집기간 10월 20일까지', TODAY), '2026-10-20');
  assert.equal(periodEnd('모집기간 상시', TODAY), null);
  assert.equal(periodEnd('모집기간 확인 필요', TODAY), null);
  assert.equal(periodEnd('다음 모집 예정(매년 3월 1일)', TODAY), null);
});

const reply = [
  '마케팅 기획 지망생에게 맞는 활동 세 가지예요.',
  '■ 대외활동 | 2026 쉬메릭 서포터즈 | 쉬메릭 | 모집기간 2026-05-01 ~ 2026-06-10 | 대학생 | 브랜드 콘텐츠 기획 경험 ([linkareer.com](https://linkareer.com/activity/321644))',
  '  상세 안내는 https://linkareer.com/activity/321644 참고',
  '■ 대외활동 | KB국민은행 대학생 홍보대사 | KB국민은행 | 모집기간 2026.10.20 ~ 11.5 | 대학생 | 금융 브랜드 캠페인 기획',
  '■ 자격증 | 검색광고마케터 1급 | 한국정보통신진흥협회 | 접수기간 확인 필요 | 누구나 | 광고 성과 분석 역량',
  '■ 공모전 | 오늘 마감 공모전 | 주최사 | 모집기간 2026-10-01 ~ 2026-10-23 | 대학생 | 오늘까지는 지원 가능',
  '',
  '원하면 지원서 준비도 도와드릴게요.'
].join('\n');

test('마감이 지난 대외활동과 그 아래 줄을 지우고, 오늘 마감·기간 미확인 항목은 남긴다', () => {
  const r = dropExpired(reply, TODAY);
  assert.deepEqual(r.removed, [{ name: '2026 쉬메릭 서포터즈', end: '2026-06-10' }]);
  assert.ok(!r.text.includes('쉬메릭'));
  assert.ok(!r.text.includes('321644'));
  assert.ok(r.text.includes('- [대외활동] KB국민은행 대학생 홍보대사 (KB국민은행) · 모집기간 2026.10.20 ~ 11.5 · 대상 대학생 — 금융 브랜드 캠페인 기획'));
  assert.ok(r.text.includes('- [자격증] 검색광고마케터 1급 (한국정보통신진흥협회) · 접수기간 공고에서 확인 필요'));
  assert.ok(r.text.includes('오늘 마감 공모전'));
  assert.ok(r.text.startsWith('마케팅 기획 지망생에게'));
  assert.ok(r.text.endsWith('원하면 지원서 준비도 도와드릴게요.'));
  assert.ok(!r.text.includes('■'));
});

test('지운 항목의 출처(같은 주소·같은 이름)는 출처 목록에서도 뺀다', () => {
  const keep = keepSource(dropExpired(reply, TODAY));
  assert.equal(keep({ title: '2026 쉬메릭 서포터즈 모집', url: 'https://linkareer.com/activity/999' }), false);
  assert.equal(keep({ title: '링커리어', url: 'https://linkareer.com/activity/321644' }), false);
  assert.equal(keep({ title: 'KB국민은행 홍보대사', url: 'https://kbstar.com/x' }), true);
});

test('모든 항목이 마감됐으면 찾지 못했다고 안내한다', () => {
  const r = dropExpired('■ 인턴·채용 | 지난 인턴 | 기관 | 모집기간 2026-01-01 ~ 2026-02-01 | 대학생 | 이유', TODAY);
  assert.equal(r.removed.length, 1);
  assert.ok(r.text.includes('지금 지원할 수 있는 항목을 찾지 못했어요'));
});

test('형식이 없는 답변은 그대로 둔다', () => {
  const text = '자기소개서는 결론부터 쓰세요.\n- 경험 하나를 골라 구체적으로 쓰세요.';
  assert.equal(dropExpired(text, TODAY).text, text);
});

test('대외활동·공모전·인턴은 날짜 없이 종료·마감으로만 적어도 지운다', () => {
  const r = dropExpired([
    '■ 대외활동 | A 서포터즈 | A사 | 모집기간 종료 | 대학생 | 이유',
    '■ 공모전 | B 공모전 | B사 | 모집기간 마감 | 누구나 | 이유',
    '■ 인턴·채용 | C 인턴 | C사 | 모집기간 마감됨 | 졸업예정자 | 이유',
    '■ 대외활동 | D 기자단 | D사 | 모집기간 상시 | 대학생 | 이유'
  ].join('\n'), TODAY);
  assert.deepEqual(r.removed.map(x => x.name), ['A 서포터즈', 'B 공모전', 'C 인턴']);
  assert.ok(r.text.includes('D 기자단'));
});

test('자격증·교육과정은 지난 회차를 적어도 지우지 않고 다음 회차·기수 안내로 바꾼다', () => {
  const r = dropExpired([
    '■ 자격증 | SQLD 제63회 | 한국데이터산업진흥원 | 접수기간 2026-10-12 ~ 2026-10-16 | 누구나 | SQL 역량',
    '■ 자격증 | 빅데이터분석기사 제13회 실기 | 한국산업인력공단 | 접수기간 종료 | 필기 합격자 | 심화 자격',
    '■ 자격증 | 직업상담사 2급 2026년 정기 3회 | 한국산업인력공단 | 접수기간 2026.7.20 ~ 7.23 | 누구나 | 상담 역량',
    '■ 교육과정 | K-디지털 트레이닝 데이터 분석 12기 | 고용24 | 모집기간 2026-08-01 ~ 2026-09-01 | 내일배움카드 소지자 | 실무 프로젝트',
    '■ 자격증 | ADsP | 한국데이터산업진흥원 | 접수기간 2026-11-10 ~ 2026-11-14 | 누구나 | 입문'
  ].join('\n'), TODAY);
  assert.equal(r.removed.length, 0);
  assert.equal(r.renewed.length, 4);
  assert.ok(r.text.includes('- [자격증] SQLD (한국데이터산업진흥원) · 접수기간 다음 회차 공고에서 확인 필요 · 대상 누구나 — SQL 역량'));
  assert.ok(r.text.includes('- [자격증] 빅데이터분석기사 실기 (한국산업인력공단) · 접수기간 다음 회차 공고에서 확인 필요'));
  assert.ok(r.text.includes('- [자격증] 직업상담사 2급 (한국산업인력공단) · 접수기간 다음 회차 공고에서 확인 필요'));
  assert.ok(r.text.includes('- [교육과정] K-디지털 트레이닝 데이터 분석 (고용24) · 모집기간 다음 기수 공고에서 확인 필요'));
  assert.ok(r.text.includes('- [자격증] ADsP (한국데이터산업진흥원) · 접수기간 2026-11-10 ~ 2026-11-14'));
  assert.ok(!r.text.includes('2026-10-16') && !r.text.includes('제63회'));
});

test('유형 칸을 빼먹으면 이름·기간 칸으로 자격증·교육과정을 추정한다', () => {
  const r = dropExpired([
    '■ SQLD 제63회 | 한국데이터산업진흥원 | 접수기간 2026-10-12 ~ 2026-10-16 | 누구나 | SQL 역량',
    '■ 정보처리기사 | 한국산업인력공단 | 모집기간 2026-07-01 ~ 2026-07-04 | 응시자격 확인 | 개발 기본기',
    '■ 네이버 부트캠프 8기 | 네이버 | 모집기간 2026-05-01 ~ 2026-05-20 | 누구나 | 개발 실무',
    '■ E 서포터즈 | E사 | 모집기간 2026-05-01 ~ 2026-05-20 | 대학생 | 이유'
  ].join('\n'), TODAY);
  assert.deepEqual(r.removed.map(x => x.name), ['E 서포터즈']);
  assert.ok(r.text.includes('- [자격증] SQLD (한국데이터산업진흥원) · 접수기간 다음 회차'));
  assert.ok(r.text.includes('- [자격증] 정보처리기사 (한국산업인력공단) · 모집기간 다음 회차'));
  assert.ok(r.text.includes('- [교육과정] 네이버 부트캠프 (네이버) · 모집기간 다음 기수'));
});
