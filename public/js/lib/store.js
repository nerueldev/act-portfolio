// 프로필 입력 상태의 모양, AI 요청 본문, 대체 정리(로컬 요약), 화면 이동 조건, 탭 저장소.
// DOM에 의존하지 않습니다. 화면 목록(VIEWS)이 바뀌면 index.html의 section id(view-*)와 맞춰야 합니다.
import { isNone, phrases } from './format.js';

export const STORE_KEY = 'act-session-v1';
export const VIEWS = ['start', 'consent', 'input', 'strength', 'worry', 'summary', 'result', 'ai-chat', 'pacemaker'];
export const NEEDS_INPUT = ['strength', 'worry', 'summary', 'result', 'ai-chat', 'pacemaker'];
// 보고서(report) 단계에서 받는 키. 요약(summary) 키와 합쳐 하나의 기록 객체(sum)가 됩니다.
export const REPORT_KEYS = ['experience', 'analysis', 'activities', 'feedback', 'recommendations', 'recommendationText', 'actions', 'mapPoints'];
export const DEFAULT_POINTS = [{ label: '출발', type: 'start' }, { label: '경험', type: 'experience' }, { label: '활동', type: 'activity' }, { label: '추천', type: 'recommendation' }];

/* 대체 정리용 문구 — 특정 직무를 가정한 예시 데이터는 두지 않습니다. */
export const FALLBACK_RECOMMENDATIONS = ['현직자 인터뷰', '채용 공고 비교', '관련 교육 탐색'];
export const FALLBACK_RECOMMENDATION_TEXT = '관심 직무의 현직자 인터뷰나 직무 설명회에 참여해 실제 업무가 어떻게 돌아가는지 확인해보세요. '
  + '비슷한 직무의 채용 공고를 여러 건 모아 반복해서 등장하는 역량을 표시해두면 준비할 내용이 뚜렷해집니다. '
  + '관련 교육과 학습 자료를 살펴보며 지금까지의 경험과 실제 업무가 어디서 연결되는지 찾아보는 것도 도움이 됩니다.';

// 입력 화면의 '예시로 채워보기' (합성 프로필: 전공, 희망 직무, 경험, 고민)
export const SAMPLES = [
  ['컴퓨터공학', '웹 개발자', '팀 프로젝트에서 검색 화면을 구현하고 오류를 수정했어요.', '프로젝트를 포트폴리오로 어떻게 정리할까요?'],
  ['경영학', '콘텐츠 마케터', '동아리 홍보 채널을 운영하고 게시물별 반응을 비교했어요.', '활동 성과를 어떻게 보여줄까요?'],
  ['사회학', '미정', '교내 설문조사를 설계하고 인터뷰 내용을 정리했어요.', '어떤 직무부터 탐색할까요?']
];

/* 멘토는 팀이 프로토타입용으로 만든 가상 인물입니다. 이름은 가명이고 사진(assets/mentor-*.jpg)은 AI 생성 이미지입니다.
   사람을 더하거나 바꿀 때는 scripts/audit-public.js의 허용 목록도 함께 고쳐야 합니다. */
export const PACERS = [
  { nickname: '김지원 멘토', name: '김지원', img: 'assets/mentor-kim-jiwon.jpg', badge: '김지원 멘토 / 기업 HRD 담당자',
    job: '기업 HRD 담당자', headline: '교육기획 공모전 3회 · 대기업 HRD 3년 차',
    tags: ['교육과정 설계', '요구 분석', '자기소개서'],
    course: '같은 전공으로 출발해 교육기획 자리로 옮겨간 선배 러너예요. 경험 하나를 어떻게 한 편의 이야기로 풀어냈는지 구간별로 알려드릴 수 있어요.',
    story: '요구 분석을 맡았던 경험이 저와 겹쳐요. 그 경험을 역량 언어로 바꾸는 방법부터 이야기해볼게요.',
    times: ['11:00', '13:30', '15:00', '18:30'] },
  { nickname: '박현우 멘토', name: '박현우', img: 'assets/mentor-park-hyunwoo.jpg', badge: '박현우 멘토 / 조직문화 · 교육 운영',
    job: '조직문화 · 교육 운영', headline: '설문 데이터 분석 리포트 40건 작성',
    tags: ['데이터 분석', 'SPSS', '조직 진단'],
    course: '데이터로 사람을 설명하는 일을 오래 해온 선배 러너예요. 설문 분석 과제를 직무 역량으로 연결하는 구간을 함께 볼 수 있어요.',
    story: '설문 데이터를 다뤄본 기록이 눈에 띄었어요. 그 도구 경험이 어디까지 쓰이는지 알려드릴게요.',
    times: ['12:30', '14:00', '17:00', '20:00'] },
  { nickname: '이수아 멘토', name: '이수아', img: 'assets/mentor-lee-sua.jpg', badge: '이수아 멘토 / 교육 콘텐츠 기획',
    job: '교육 콘텐츠 기획', headline: '비전공 출발 · 이러닝 콘텐츠 2년 차',
    tags: ['어학', '포트폴리오', '커리어 전환'],
    course: '전공과 다른 길로 출발해 지금 자리에 온 선배 러너예요. 방향이 흐릿할 때 무엇부터 잡았는지 그대로 나눠드려요.',
    story: '무엇부터 준비할지 모르겠다는 구간, 저도 똑같이 지나왔어요. 3개월 단위로 쪼개는 방법을 알려드릴게요.',
    times: ['10:00', '13:00', '16:30', '19:00'] }
];
export function pacerLabel(p){ return (p.nickname && p.nickname.trim()) ? p.nickname.trim() : p.name; }

export function createInitialState(){
  return { agree: false, nick: '', grade: '', major: '', job: '', cert: '', strength: '', worry: '', preview: false };
}

// 분석 요청 본문. 라벨 문구는 backend/services/demo.js의 parseUser와 맞춰야 합니다.
export function userPayload(state){
  return [
    '[호칭] ' + (state.nick.trim() || '미입력'),
    '[학년] ' + (state.grade.trim() || '미입력'),
    '[전공] ' + (state.major.trim() || '미입력'),
    '[희망 직무] ' + (state.job.trim() || '미입력'),
    '[어학·자격증] ' + (state.cert.trim() || '미입력'),
    '[잘 뛰는 구간 - 경험과 강점] ' + (state.strength.trim() || '미입력'),
    '[페이스가 흔들리는 구간 - 고민] ' + (state.worry.trim() || '미입력')
  ].join('\n');
}

// AI 응답을 받지 못했을 때 입력 문장을 그대로 나눠 정리합니다. 강점·분석처럼 판단이 필요한 내용은 만들어내지 않습니다.
export function localAnalyze(state){
  return {
    summary: {
      job: state.job.trim() || '미입력',
      grade: state.grade.trim() || '미입력',
      major: state.major.trim() || '미입력',
      certs: isNone(state.cert) ? [] : phrases(state.cert.trim(), 4, []),
      exps: phrases(state.strength.trim(), 3, []),
      worries: phrases(state.worry.trim(), 2, []),
      experience: phrases(state.strength.trim(), 3, []),
      strengths: [],
      analysis: '통신 오류로 AI 분석을 받지 못했어요. 아래 내용은 적어주신 문장을 그대로 정리한 결과입니다.',
      activities: phrases(state.strength.trim(), 3, []),
      feedback: '경험을 상황·역할·행동·결과로 정리하면 희망 직무와의 연결을 더 분명하게 보여줄 수 있어요.',
      recommendations: FALLBACK_RECOMMENDATIONS.slice(),
      recommendationText: FALLBACK_RECOMMENDATION_TEXT,
      actions: [],
      mapPoints: DEFAULT_POINTS.map(p => ({ ...p }))
    }
  };
}
export function localReport(state){
  const fb = localAnalyze(state).summary, out = {};
  REPORT_KEYS.forEach(k => { out[k] = fb[k]; });
  return out;
}

/* 필수 입력을 마쳐야 다음 화면으로 갈 수 있습니다. 주소로 바로 들어와도 빈 입력으로 AI를 부르지 않습니다. */
export function ready(state){
  return state.agree && !!(state.nick.trim() && state.grade && state.major.trim() && state.job.trim() && state.cert.trim());
}
export function guard(name, state){
  if(name === 'input' && !state.agree) return 'consent';
  if(NEEDS_INPUT.includes(name) && !ready(state)) return state.agree ? 'input' : 'start';
  return name;
}

/* 새로고침해도 입력·분석 결과·상담 기록이 남도록 탭 단위(sessionStorage)로 저장합니다. */
export function saveSession(data){
  try { sessionStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch { /* 저장소를 쓸 수 없거나 가득 찼습니다. */ }
}
export function loadSession(){
  try { return JSON.parse(sessionStorage.getItem(STORE_KEY) || 'null'); } catch { return null; }
}
export function clearSession(){
  try { sessionStorage.removeItem(STORE_KEY); } catch { /* 저장소를 쓸 수 없습니다. */ }
}
