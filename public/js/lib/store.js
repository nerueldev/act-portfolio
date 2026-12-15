(function(){
  'use strict';
  const { isNone, phrases } = typeof module !== 'undefined' && module.exports
    ? require('./format.js') : window.ACTFormat;

  var STORE_KEY = 'act-session-v1';
  var VIEWS = ['start','consent','input','strength','worry','summary','result','ai-chat','pacemaker'];
  var NEEDS_INPUT = ['strength','worry','summary','result','ai-chat','pacemaker'];
  var REPORT_KEYS = ['experience','analysis','activities','feedback','recommendations','recommendationText','actions','mapPoints'];
  /* 로컬 폴백 — 특정 직무를 가정한 예시 데이터는 두지 않습니다. */
  var FALLBACK_RECOMMENDATIONS = ['현직자 인터뷰','채용 공고 비교','관련 교육 탐색'];
  var FALLBACK_RECOMMENDATION_TEXT = '관심 직무의 현직자 인터뷰나 직무 설명회에 참여해 실제 업무가 어떻게 돌아가는지 확인해보세요. '
    + '비슷한 직무의 채용 공고를 여러 건 모아 반복해서 등장하는 역량을 표시해두면 준비할 내용이 뚜렷해집니다. '
    + '관련 교육과 학습 자료를 살펴보며 지금까지의 경험과 실제 업무가 어디서 연결되는지 찾아보는 것도 도움이 됩니다.';
  const SAMPLES = [
    ['컴퓨터공학','웹 개발자','팀 프로젝트에서 검색 화면을 구현하고 오류를 수정했어요.','프로젝트를 포트폴리오로 어떻게 정리할까요?'],
    ['경영학','콘텐츠 마케터','동아리 홍보 채널을 운영하고 게시물별 반응을 비교했어요.','활동 성과를 어떻게 보여줄까요?'],
    ['사회학','미정','교내 설문조사를 설계하고 인터뷰 내용을 정리했어요.','어떤 직무부터 탐색할까요?']
  ];

  /* pacemaker.nickname : 온보딩에서 사용자가 지정한 호칭을 우선 사용 */
  var PACERS = [
    { nickname:'기획 멘토', name:'기획', role:'PACEMAKER 01', img:'assets/pace1.svg', badge:'기획 멘토 / 기업 HRD 담당자',
      job:'기업 HRD 담당자', headline:'교육기획 공모전 3회 · 대기업 HRD 3년 차',
      tags:['교육과정 설계','요구 분석','자기소개서'],
      course:'같은 전공으로 출발해 교육기획 자리로 옮겨간 선배 러너예요. 경험 하나를 어떻게 한 편의 이야기로 풀어냈는지 구간별로 알려드릴 수 있어요.',
      story:'요구 분석을 맡았던 경험이 저와 겹쳐요. 그 경험을 역량 언어로 바꾸는 방법부터 이야기해볼게요.',
      times:['11:00','13:30','15:00','18:30'] },
    { nickname:'분석 멘토', name:'분석', role:'PACEMAKER 02', img:'assets/pace2.svg', badge:'분석 멘토 / 조직문화 · 교육 운영',
      job:'조직문화 · 교육 운영', headline:'설문 데이터 분석 리포트 40건 작성',
      tags:['데이터 분석','SPSS','조직 진단'],
      course:'데이터로 사람을 설명하는 일을 오래 해온 선배 러너예요. 설문 분석 과제를 직무 역량으로 연결하는 구간을 함께 볼 수 있어요.',
      story:'설문 데이터를 다뤄본 기록이 눈에 띄었어요. 그 도구 경험이 어디까지 쓰이는지 알려드릴게요.',
      times:['12:30','14:00','17:00','20:00'] },
    { nickname:'콘텐츠 멘토', name:'콘텐츠', role:'PACEMAKER 03', img:'assets/pace3.svg', badge:'콘텐츠 멘토 / 교육 콘텐츠 기획',
      job:'교육 콘텐츠 기획', headline:'비전공 출발 · 이러닝 콘텐츠 2년 차',
      tags:['어학','포트폴리오','커리어 전환'],
      course:'전공과 다른 길로 출발해 지금 자리에 온 선배 러너예요. 방향이 흐릿할 때 무엇부터 잡았는지 그대로 나눠드려요.',
      story:'무엇부터 준비할지 모르겠다는 구간, 저도 똑같이 지나왔어요. 3개월 단위로 쪼개는 방법을 알려드릴게요.',
      times:['10:00','13:00','16:30','19:00'] }
  ];
  function pacerLabel(p){ return (p.nickname && p.nickname.trim()) ? p.nickname.trim() : p.name; }

  function createInitialState(){
    return { agree:false, nick:'', grade:'', major:'', job:'', cert:'', strength:'', worry:'' };
  }
  function userPayload(state){
    return [
      "[호칭] " + (state.nick.trim() || "미입력"),
      "[학년] " + (state.grade.trim() || "미입력"),
      "[전공] " + (state.major.trim() || "미입력"),
      "[희망 직무] " + (state.job.trim() || "미입력"),
      "[어학·자격증] " + (state.cert.trim() || "미입력"),
      "[잘 뛰는 구간 - 경험과 강점] " + (state.strength.trim() || "미입력"),
      "[페이스가 흔들리는 구간 - 고민] " + (state.worry.trim() || "미입력")
    ].join("\n");
  }

  function localAnalyze(state){
    return {
      summary:{
        job: state.job.trim() || '미입력',
        grade: state.grade.trim() || '미입력',
        major: state.major.trim() || '미입력',
        certs: isNone(state.cert) ? [] : phrases(state.cert.trim(),4,[]),
        exps: phrases(state.strength.trim(),3,[]),
        worries: phrases(state.worry.trim(),2,[]),
        experience: phrases(state.strength.trim(),3,[]),
        // 강점은 사람이 읽고 판단할 영역이라 로컬에서 만들어내지 않습니다.
        strengths: [],
        analysis:'통신 오류로 AI 분석을 받지 못했어요. 아래 내용은 적어주신 문장을 그대로 정리한 결과입니다.',
        activities: phrases(state.strength.trim(),3,[]),
        feedback:'경험을 상황·역할·행동·결과로 정리하면 희망 직무와의 연결을 더 분명하게 보여줄 수 있어요.',
        recommendations: FALLBACK_RECOMMENDATIONS.slice(),
        recommendationText: FALLBACK_RECOMMENDATION_TEXT,
        actions: [],
        mapPoints:[{label:'출발',type:'start'},{label:'경험',type:'experience'},{label:'활동',type:'activity'},{label:'추천',type:'recommendation'}]
      }
    };
  }
  function localReport(state){
    var fb = localAnalyze(state).summary, out = {};
    REPORT_KEYS.forEach(function(k){ out[k] = fb[k]; });
    return out;
  }

  /* 필수 입력을 마쳐야 다음 화면으로 갈 수 있습니다. 주소로 바로 들어와도 빈 입력으로 AI를 부르지 않습니다. */
  function ready(state){
    return state.agree && !!(state.nick.trim() && state.grade && state.major.trim() && state.job.trim() && state.cert.trim());
  }
  function guard(name, state){
    if(name==='input' && !state.agree) return 'consent';
    if(NEEDS_INPUT.indexOf(name)>-1 && !ready(state)) return state.agree ? 'input' : 'start';
    return name;
  }

  /* 새로고침해도 입력·분석 결과·상담 기록이 남도록 탭 단위(sessionStorage)로 저장합니다. */
  function saveSession(data){
    try { sessionStorage.setItem(STORE_KEY, JSON.stringify(data)); }
    catch(e){ /* Storage may be unavailable or full. */ }
  }
  function loadSession(){
    try { return JSON.parse(sessionStorage.getItem(STORE_KEY) || 'null'); } catch(e){ return null; }
  }
  function clearSession(){
    try { sessionStorage.removeItem(STORE_KEY); } catch(e){ /* Storage unavailable. */ }
  }

  const Store = {
    STORE_KEY, VIEWS, NEEDS_INPUT, REPORT_KEYS, FALLBACK_RECOMMENDATIONS,
    FALLBACK_RECOMMENDATION_TEXT, SAMPLES, PACERS, createInitialState, userPayload,
    localAnalyze, localReport, ready, guard, pacerLabel, saveSession, loadSession, clearSession
  };
  if(typeof window !== 'undefined') window.ACTStore = Store;
  if(typeof module !== 'undefined' && module.exports) module.exports = Store;
})();
