(function(){
  'use strict';

  function trackOf(job){
    if(!job || /미정|미입력|모르|못\s*정|정하지|아직|고민|없/.test(job)) return 'explore';
    if(/개발|프로그래|엔지니어|백엔드|프론트|서버|소프트웨어|앱|데이터|\bSW\b|dev/i.test(job)) return 'dev';
    if(/마케|광고|브랜드|콘텐츠|홍보|퍼포먼스|SNS|\bPR\b|marketing/i.test(job)) return 'marketing';
    return 'custom';
  }

  function guide(type, track, job, title){
    if(type === '자격증'){
      const subject = title.replace(/ (계열 |관련 )?자격증? 검토$/, '') || job;
      return [`${subject} 관련 자격 1개의 공식 안내에서 응시 조건과 시험 과목을 확인해요.`,
        '응시 조건과 시험 과목을 각각 1줄로 기록', '관심 공고 2건에서 해당 자격을 우대하는지 확인해요.'];
    }
    if(type === '인턴·채용') return [`${job} 인턴 공고 2건에서 업무와 필수 역량을 찾아요.`,
      '공고별 업무 1개와 필수 역량 1개를 적은 비교표 1장', '먼저 연습할 역량 1개를 골라 실습 일정을 잡아요.'];
    if(type === '교육과정'){
      if(track === 'dev') return ['관심 기술의 입문 강의 1편을 보고 예제 코드를 실행해요.',
        '실행한 코드 1개와 출력 결과 1건 저장', '입력값을 바꿔 결과가 어떻게 달라지는지 기록해요.'];
      if(track === 'marketing') return ['마케팅 기초 강의에서 클릭률 계산법을 배워 가상 수치로 연습해요.',
        '가상 노출 수와 클릭 수를 넣은 클릭률 계산식 1개', '클릭률을 높이기 위한 문구 2개를 써 봐요.'];
      if(track === 'explore') return ['직무 소개 영상 2편을 보고 서로 다른 직무의 하루를 비교해요.',
        '후보 직무 2개에 대해 주요 업무와 끌리는 점을 각각 1개씩 기록', '먼저 체험할 직무 1개를 골라 이유를 적어요.'];
      return [`${job} 입문 강의 1편에서 실무 용어를 찾아요.`,
        '용어 3개와 각 뜻을 내 말로 1줄씩 정리', '공고에서 배운 용어가 쓰인 문장을 찾아봐요.'];
    }
    if(type === '대외활동'){
      if(track === 'dev') return ['오픈소스 프로젝트 1개의 기여 안내를 읽고 문서 개선안을 써요.',
        '파일 경로 1개와 수정 전후 문장 1쌍 기록', '기여 규칙에 맞춰 변경 이유를 덧붙여요.'];
      if(track === 'marketing') return ['공모전 주제 1개를 골라 대상에 맞는 캠페인 초안을 써요.',
        '대상 1개, 핵심 문구 1개, 성과 지표 1개를 담은 기획안', '모집 요강과 대조해 초안에서 보완할 점을 표시해요.'];
      if(track === 'explore') return ['후보 직무의 체험 프로그램에서 예시 과제 1개를 골라 20분간 해 봐요.',
        '과제 초안 1개와 재미있거나 어려웠던 점 1줄', '다른 후보 직무도 체험하고 다시 해 보고 싶은 일을 골라요.'];
      return [`${job} 관련 활동 모집 글 1건을 읽고 맡고 싶은 역할을 골라요.`,
        '활동 요건 2개와 희망 역할 1개 기록', '그 역할에 지원하는 이유를 3문장으로 써요.'];
    }
    return [`‘${title}’에 필요한 준비물 2개를 적고 하나를 준비해요.`,
      '준비물 목록 2항목 중 1개 이상 완료 표시', '남은 준비를 마치고 첫 실행 날짜를 정해요.'];
  }

  function connectExperience(experience, track, type){
    if(!experience) return '';
    const text = Array.from(experience.trim());
    const excerpt = text.slice(0, 90).join('') + (text.length > 90 ? '…' : '');
    const prompt = type === '자격증' ? '이미 해 본 일과 시험 과목이 어디서 겹치는지 확인해요.'
      : track === 'explore' ? '이때 즐거웠던 일을 후보 직무에서도 할 수 있는지 살펴봐요.'
      : type === '대외활동' ? '이 경험에서 맡은 역할을 새 활동에서 어떻게 이어갈지 적어 봐요.'
      : track === 'dev' ? '이때 어려웠던 부분을 예제 코드로 다시 풀어 봐요.'
      : track === 'marketing' ? '이 활동의 반응을 어떤 수치로 설명할 수 있을지 생각해 봐요.'
      : '이때 쓴 표현과 실무에서 쓰는 용어를 비교해 봐요.';
    return '내 기록 “' + excerpt + '” — ' + prompt;
  }

  // All fields are plain text, including the exact growth-log identity. Render as text.
  function build(summary, actions, log){
    const job = typeof summary?.job === 'string' ? summary.job.trim() : '';
    const track = trackOf(job);
    const exps = (Array.isArray(summary?.exps) ? summary.exps : []).filter(value =>
      typeof value === 'string' && value.trim() && !/^(미입력|(?:경험\s*)?(?:아직\s*)?없(음|어요|습니다)?|무|x|-)$/i.test(value.trim()));
    const tasks = Array.isArray(log?.tasks) ? log.tasks : [];
    const list = Array.isArray(actions) ? actions : [];
    const steps = list.map(({ title, type, reason }, index) => {
      const [taskText, criterion, followUp] = guide(type, track, job, title);
      const repeated = list.some(other => other.type === type && other.title !== title);
      const week = repeated && !taskText.includes(title) ? `‘${title}’ 과제: ${taskText}` : taskText;
      const why = typeof reason === 'string' ? reason.trim() : '';
      const evidence = exps.length ? connectExperience(exps[index % exps.length], track, type) : '';
      return {
        title, type, reason: [why, evidence].filter(Boolean).join(' ') || '작은 결과물을 남겨 다음에 준비할 일을 정해요.',
        week, criterion, followUp,
        done: tasks.some(task => task && task.title === title && task.type === type)
      };
    });
    const currentIndex = steps.findIndex(step => !step.done);
    return { steps, currentIndex, complete: steps.length > 0 && currentIndex === -1 };
  }

  const api = { build };
  if(typeof window !== 'undefined') window.ACTPlan = api;
  if(typeof module !== 'undefined') module.exports = api;
})();
