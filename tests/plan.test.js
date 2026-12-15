const test = require('node:test');
const assert = require('node:assert/strict');
const { demoResponse } = require('../backend/services/demo');
const { build } = require('../public/js/lib/plan.js');

for(const [job, exp, topic] of [
  ['백엔드 개발', '도서 예약 모듈 제작', /코드/],
  ['브랜드 마케팅', '축제 홍보 채널 운영', /클릭률/],
  ['진로 미정', '독서 모임 진행', /직무.*비교/],
  ['무대 조명 감독', '연극 조명 설계', /무대 조명 감독/]
]){
  test(`${job}: 데모 추천 순서와 경험을 반영한 실행 계획`, () => {
    const userText = `[희망 직무] ${job}\n[잘 뛰는 구간] ${exp}`;
    const stage = key => JSON.parse(demoResponse('analysis', { stage:key, userText }).text)[key];
    const actions = stage('report').actions;
    const { steps } = build(stage('summary'), actions);
    const identity = ({ title, type }) => ({ title, type });
    assert.deepEqual(steps.map(identity), actions.map(identity));
    assert.match(steps[0].week, topic);
    for(const field of ['week', 'criterion', 'followUp']){
      assert.equal(new Set(steps.map(step => step[field])).size, actions.length);
    }
    for(const step of steps){
      assert.ok(step.reason.includes(exp));
      assert.match(step.criterion, /\d/);
      assert.ok(step.followUp.trim());
    }
  });
}

test('제목과 유형을 함께 비교하고 완료, 취소, 프로필 전환을 반영한다', () => {
  const actions = ['교육과정', '대외활동', '자격증'].map(type => Object.freeze({ title:'같은 제목', type }));
  const tasks = [actions[2], { title:'다른 제목', type:'교육과정' }];
  const plan = () => build({}, actions, { tasks });
  assert.deepEqual(plan().steps.map(s => s.done), [false, false, true]);
  tasks.push(actions[0]);
  assert.equal(plan().currentIndex, 1);
  tasks.push(actions[1]);
  const finished = plan();
  assert.equal(finished.complete, true);
  assert.equal(finished.currentIndex, -1);
  assert.equal(build({}, actions, { tasks:[] }).currentIndex, 0);
  tasks.pop();
  assert.equal(plan().currentIndex, 1);
  assert.equal(plan().complete, false);
  assert.equal(finished.steps[1].done, true);
  assert.deepEqual(build({}, []), { steps:[], currentIndex:-1, complete:false });
});

test('입력 문자열을 그대로 구분하고 빈 경험을 사실로 쓰지 않는다', () => {
  const action = { title:'<b>실습</b> & 기록', type:'__proto__', reason:'준비 순서를 정해요.' };
  const summary = { job:'영상 편집', exps:['편집 실습'], nick:'비공개' };
  const first = build(summary, [action]);
  assert.ok(first.steps[0].reason.includes('편집 실습'));
  assert.ok(!JSON.stringify(first).includes(summary.nick));
  for(const exps of [undefined, [], [null, ' ', '없음', '미입력']]){
    const [step] = build({ exps }, [action], { tasks:[{ ...action, title:'실습 & 기록' }] }).steps;
    assert.equal(step.title, action.title);
    assert.equal(step.type, action.type);
    assert.equal(step.done, false);
    assert.equal(step.reason, action.reason);
    assert.doesNotMatch(JSON.stringify(step), /편집 실습|경험|없음|미입력/);
  }
});
