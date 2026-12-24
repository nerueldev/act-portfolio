'use strict';
// 오프라인 데모 응답: 외부 호출 없이 입력 내용에 맞춰 ACT 형식(JSON 문자열 / 상담 객체)을 만듭니다.
// 실제 인물·링크·날짜는 만들지 않습니다.

const FIELDS = { nick: '호칭', grade: '학년', major: '전공', job: '희망 직무', cert: '어학·자격증', strength: '잘 뛰는 구간', worry: '페이스가 흔들리는 구간' };

function parseUser(text) {
  const out = {};
  const s = String(text || '');
  for (const [key, label] of Object.entries(FIELDS)) {
    const m = s.match(new RegExp('\\[' + label + '[^\\]]*\\]\\s*([\\s\\S]*?)(?=\\n\\[|$)'));
    const v = m ? m[1].trim() : '';
    out[key] = v === '미입력' ? '' : v;
  }
  return out;
}

const NONE = /^(없음|없어요|없습니다|아직\s*없(음|어요|습니다)?|무|x|-)$/i;
const UNDECIDED = /^$|미정|미입력|모르|못\s*정|정하지|아직|고민|없/;

function kindOfJob(job) {
  const j = String(job || '');
  if (UNDECIDED.test(j.trim())) return 'undecided';
  if (/개발|프로그래|엔지니어|백엔드|프론트|서버|소프트웨어|앱|데이터|SW|dev/i.test(j)) return 'dev';
  if (/마케|광고|브랜드|콘텐츠|홍보|퍼포먼스|SNS|PR/i.test(j)) return 'marketing';
  return 'custom';
}

function pieces(text, max) {
  return String(text || '').split(/[\n,·]|\.\s|그리고/).map(s => s.replace(/^[\s\-—•]+|[\s.]+$/g, '').trim())
    .filter(s => s.length >= 2).slice(0, max).map(s => (s.length > 120 ? s.slice(0, 120).trim() + '…' : s));
}

function strengthsFrom(exps, kind, job) {
  const base = exps.length ? ['적어주신 경험에서 직접 실행한 부분이 보여요'] : [];
  if (exps.length > 1) base.push('여러 경험을 이어 설명할 소재가 있어요');
  if (kind === 'dev' && exps.length) base.push('만들어 본 결과물로 역량을 보여줄 수 있어요');
  if (kind === 'marketing' && exps.length) base.push('대상과 반응을 함께 생각한 흔적이 있어요');
  if (kind === 'custom' && exps.length) base.push(job + ' 직무와 연결해 설명할 여지가 있어요');
  return base.slice(0, 3);
}

const JOB_TEXT = {
  dev: {
    recs: ['작은 프로젝트 완성하기', '코드 공개와 기록', '채용 공고 기술 스택 비교'],
    text: '직접 만든 작은 프로젝트를 끝까지 완성하고, 무엇을 왜 그렇게 구현했는지 기록으로 남겨 보세요. 관심 있는 공고 여러 건에서 반복되는 기술 스택을 표로 모으면 지금 채울 부분이 보입니다. 협업 경험은 역할과 결과 중심으로 정리해 두면 면접에서 쓰기 좋아요.',
    actions: [
      { type: '교육과정', title: '관심 스택 기초 심화 학습', reason: '공고에 반복되는 기술부터 체계적으로 채울 수 있어요.' },
      { type: '대외활동', title: '팀 프로젝트 또는 오픈소스 기여', reason: '협업과 코드 리뷰 경험을 근거로 남길 수 있어요.' },
      { type: '자격증', title: '정보처리 계열 자격 검토', reason: '기초 지식을 증명하는 보조 수단이 될 수 있어요.' }
    ],
    feedback: '결과물을 문제·선택·성과 순서로 정리하면 개발 직무와의 연결이 분명해져요.'
  },
  marketing: {
    recs: ['성과 지표로 경험 정리', '작은 캠페인 직접 운영', '현직자 인터뷰'],
    text: '직접 기획하거나 운영한 활동을 목표·실행·수치 결과로 정리해 보세요. 개인 채널이나 작은 캠페인을 하나 운영하면 반응 데이터를 근거로 이야기할 수 있습니다. 관심 분야 마케터 인터뷰로 실제 업무 흐름도 확인해 보세요.',
    actions: [
      { type: '교육과정', title: '데이터 기반 마케팅 기초 과정', reason: '지표를 읽고 개선안을 말하는 힘을 키울 수 있어요.' },
      { type: '대외활동', title: '마케팅 서포터즈 또는 공모전', reason: '실제 대상에게 닿는 기획 경험을 쌓을 수 있어요.' },
      { type: '자격증', title: '광고·데이터 분석 관련 자격 검토', reason: '기초 역량을 보여주는 보조 수단이 돼요.' }
    ],
    feedback: '활동마다 목표와 숫자 하나를 붙이면 마케팅 직무 근거가 훨씬 단단해져요.'
  },
  undecided: {
    recs: ['관심 직무 후보 3개 비교', '현직자 이야기 듣기', '짧은 체험 활동'],
    text: '지금은 직무를 하나로 정하기보다 관심 후보 두세 개를 놓고 실제 하는 일, 요구 역량, 내가 끌리는 포인트를 비교해 보는 단계예요. 직무 설명 자료와 현직자 이야기를 보고, 짧은 체험 활동으로 반응을 확인해 보세요.',
    actions: [
      { type: '교육과정', title: '직무 탐색 입문 과정', reason: '여러 직무를 한 번에 훑어보는 데 좋아요.' },
      { type: '대외활동', title: '짧은 직무 체험 프로그램', reason: '해 보고 나서 맞는지 판단할 수 있어요.' }
    ],
    feedback: '좋았던 경험과 힘들었던 경험을 나눠 적으면 끌리는 직무의 공통점이 보여요.'
  },
  custom: {
    recs: ['현직자 인터뷰', '채용 공고 비교', '관련 교육 탐색'],
    text: '희망 직무의 실제 업무를 현직자 이야기와 공고로 확인하고, 반복되는 요구 역량을 표시해 보세요. 지금까지의 경험이 어디서 연결되는지 찾으면 준비할 내용이 뚜렷해집니다.',
    actions: [
      { type: '교육과정', title: '희망 직무 관련 기초 과정', reason: '직무 언어와 기본기를 익힐 수 있어요.' },
      { type: '인턴·채용', title: '관련 직무 인턴 공고 모아 보기', reason: '요구 역량을 비교해 준비 순서를 정할 수 있어요.' }
    ],
    feedback: '경험을 상황·역할·행동·결과로 정리하면 희망 직무와의 연결이 더 분명해져요.'
  }
};

function certificates(text) {
  return String(text || '').split(/[\n,·]/).map(s => s.trim())
    .filter(s => s && s !== '미입력' && !NONE.test(s)).slice(0, 4);
}

function profileText(s, persona) {
  const entered = v => typeof v === 'string' && v.trim() && v.trim() !== '미입력' && !NONE.test(v.trim());
  const school = [s.major, s.grade].filter(entered).join(' ');
  const certs = Array.isArray(s.certs) ? s.certs.filter(entered).join(', ') : '';
  const context = [school, certs && `어학·자격증 기록(${certs})`].filter(Boolean).join(' · ');
  if (!context) return '';
  if (persona === 'expert') return `검토 기준: ${context}. `;
  if (persona === 'senior') return `네가 적은 ${context} 기준으로 같이 보자. `;
  return `적어주신 ${context} 기준으로 준비 방향을 짚어볼게요. `;
}

function summaryStage(u) {
  const exps = pieces(u.strength, 3);
  const kind = kindOfJob(u.job);
  return {
    summary: {
      job: u.job || '미입력',
      grade: u.grade || '미입력',
      major: u.major || '미입력',
      certs: certificates(u.cert),
      exps,
      worries: pieces(u.worry, 2),
      strengths: strengthsFrom(exps, kind, u.job)
    }
  };
}

function reportStage(userText) {
  const u = parseUser(userText);
  const rec = String(userText || '').match(/\[정리된 기록\]\s*(\{[\s\S]*\})/);
  let base = {};
  try { base = rec ? JSON.parse(rec[1]) : {}; } catch { base = {}; }
  const job = base.job && base.job !== '미입력' ? base.job : u.job;
  const kind = kindOfJob(job);
  const exps = Array.isArray(base.exps) && base.exps.length ? base.exps : pieces(u.strength, 3);
  const worries = Array.isArray(base.worries) && base.worries.length ? base.worries : pieces(u.worry, 2);
  const t = JOB_TEXT[kind];
  const target = kind === 'undecided' ? '아직 직무를 정하는 중이지만' : (job + ' 직무를 향해');
  const analysis = profileText({ major: u.major, grade: u.grade, certs: certificates(u.cert), ...base })
    + (exps.length ? '적어주신 경험(' + exps[0] + ' 등)을 보면 ' : '아직 경험 기록이 적지만 ')
    + target + ' 출발선은 충분히 만들 수 있어요. '
    + (worries.length ? '고민으로 꼽은 “' + worries[0] + '”도 작은 실행 목표로 나누면 다루기 쉬워져요.' : '지금은 방향을 구체화하는 데 집중하면 좋아요.');
  return {
    report: {
      experience: exps,
      analysis,
      activities: exps.slice(),
      feedback: t.feedback,
      recommendations: t.recs,
      recommendationText: t.text,
      actions: t.actions,
      mapPoints: [
        { label: '출발', type: 'start' },
        { label: exps.length ? '경험' : '경험 쌓기', type: 'experience' },
        { label: kind === 'undecided' ? '직무 탐색' : '활동', type: 'activity' },
        { label: '추천', type: 'recommendation' }
      ]
    }
  };
}

function intentOf(q) {
  if (/멘토|상담|선배|현직자.*(연결|만나)/.test(q)) return 'mentor';
  if (/인턴|공고|채용|지원/.test(q)) return 'posting';
  if (/계획|로드맵|3개월|일정|단계/.test(q)) return 'plan';
  if (/자격증|교육|과정|강의|공부|학습/.test(q)) return 'learn';
  if (/자소서|자기소개|면접|포트폴리오|이력서/.test(q)) return 'document';
  if (/직무|진로|뭘|뭐|방향|적성|정하/.test(q)) return 'direction';
  if (/^\s*(안녕|반가|하이|헬로|(hello|hi)(?![a-z]))/i.test(q)) return 'hello';
  return 'general';
}

const JOB_HINT = {
  dev: '작은 프로젝트와 코드 기록',
  marketing: '직접 운영한 캠페인과 지표',
  undecided: '직무 후보 비교와 짧은 체험',
  custom: '직무 관련 경험 정리'
};

const INTENT_REPLY = {
  hello: j => '오늘은 ' + j + '부터 같이 볼까요? 자소서, 공고, 학습 계획처럼 지금 가장 걸리는 부분을 편하게 적어주세요.',
  mentor: j => '멘토와 이야기하면 실제 업무 분위기와 준비 순서를 더 현실적으로 들을 수 있어요. 만나기 전에 ' + j + ' 관련 질문 두세 가지를 미리 적어 가면 대화가 훨씬 알차집니다.',
  posting: (j, k) => (k === 'undecided' ? '직무를 정하는 중이라면 지원보다 공고 비교가 먼저예요. 관심 후보 직무의 공고를 몇 건씩 모아 반복되는 요구 역량을 표시해 보세요.' : '이 데모는 오프라인이라 실제 공고는 보여드릴 수 없어요. 대신 관심 공고에서 자격 요건과 우대 사항을 나눠 적고, 지금 갖춘 것과 부족한 것을 표시해 보세요.') + ' 지원 일정은 공식 채용 페이지에서 직접 확인해 주세요.',
  learn: (j, k) => (k === 'dev' ? '공고에 반복되는 기술 하나를 골라 작은 결과물을 만들며 배우는 방식이 효율적이에요.' : k === 'marketing' ? '지표 읽기와 콘텐츠 기획 기초를 먼저 익히고, 배운 것을 작은 캠페인에 바로 적용해 보세요.' : k === 'undecided' ? '직무 탐색 입문 과정으로 후보를 훑고, 끌리는 분야가 보이면 그때 깊이 있는 학습을 시작하세요.' : '희망 직무 공고에서 반복되는 역량을 먼저 찾고, 그에 맞는 기초 과정부터 고르세요.') + ' 자격증은 공고에서 요구하거나 우대하는지 확인한 뒤 정하는 게 좋아요.',
  plan: j => '3개월을 세 구간으로 나눠 보세요. 1개월차는 현황 정리와 목표 정하기, 2개월차는 ' + j + ' 중심 실행, 3개월차는 결과물 다듬기와 피드백 받기입니다. 구간마다 확인할 수 있는 결과물을 하나씩 정해 두세요.',
  document: j => '서류와 면접은 경험을 상황·역할·행동·결과로 정리하는 것에서 시작해요. 가장 자신 있는 경험 하나를 골라 먼저 써 보고, ' + j + ' 관점에서 어떤 점이 돋보이는지 다듬어 보세요.',
  direction: (j, k) => k === 'undecided' ? '아직 직무가 정해지지 않았어도 괜찮아요. 지금까지 즐거웠던 경험과 힘들었던 경험을 나눠 적고, 공통으로 끌리는 요소를 찾아 후보 직무 2~3개로 좁혀 보세요.' : '지금 방향은 ' + j + ' 쪽이에요. 이 직무의 하루 업무를 한 번 상상해 보고 설레는 점과 걱정되는 점을 나눠 적으면 확신이 더 분명해져요.',
  general: j => '좋은 질문이에요. 지금은 ' + j + '에 집중해 작은 실행 하나를 정해 보세요. 한 가지를 끝내고 나면 다음에 할 일이 훨씬 또렷해집니다.'
};

const SENIOR_REPLY = {
  hello: j => `오늘은 ${j}부터 같이 보자. 제일 막히는 게 뭔지 편하게 말해 줘.`,
  mentor: j => `멘토한테 “${j}, 어디서부터 시작하면 좋을까요?”라고 물어봐. 질문 두 개만 더 챙겨 가자.`,
  posting: () => '여기선 실시간 공고를 볼 수 없어. 공식 채용 페이지에서 마감일을 확인하고 필수 조건부터 같이 짚어 보자.',
  learn: j => `${j}에 필요한 기술 하나만 골라 봐. 강의를 들은 날 바로 써 보면 훨씬 오래 기억에 남아.`,
  plan: j => `첫 달엔 목표 하나만 정하자. 둘째 달엔 ${j}에 집중하고, 마지막 달엔 결과를 친구한테 보여 주고 의견을 들어 봐.`,
  document: () => '가장 기억나는 경험 하나부터 써 보자. 그때 네가 직접 한 일과 달라진 점을 한 줄씩 적어 봐.',
  direction: j => `일단 ${j}부터 해 보자. 해 보면서 시간 가는 줄 몰랐던 일이 뭔지 적어 두면 방향을 잡기 쉬워.`,
  general: j => `너무 많이 하려 하지 않아도 돼. 오늘은 ${j}에 딱 20분만 써 보자.`
};

const EXPERT_REPLY = {
  hello: j => `우선 검토할 항목은 ${j}입니다. 확인이 필요한 질문을 구체적으로 적어 주십시오.`,
  mentor: j => `상담 주제는 ${j}입니다. 실무에서 평가하는 기준과 준비 순서를 질문하십시오.`,
  posting: () => '실시간 공고 조회는 지원되지 않습니다. 공식 공고의 마감일, 필수 요건, 우대 조건 순으로 확인하십시오.',
  learn: j => `학습 목표는 ${j}입니다. 공고에 반복되는 요구 역량을 기준으로 과정을 선택하십시오.`,
  plan: j => `3개월 계획: 1개월 차 목표 설정, 2개월 차 ${j}, 3개월 차 결과 검토입니다.`,
  document: () => '경험을 상황·역할·행동·결과 순으로 기술하십시오. 팀 성과와 개인 기여는 구분합니다.',
  direction: j => `우선 과제는 ${j}입니다. 직무별 업무 내용과 본인의 선호도를 비교하십시오.`,
  general: j => `우선순위는 ${j}입니다. 이번 주 안에 확인할 수 있는 결과물 하나를 정하십시오.`
};

const GREETING = { coach: '안녕하세요, 반가워요. ', senior: '어, 왔어? ', expert: '안녕하십니까. ' };

const SUGGEST = {
  dev: ['공고에서 요구하는 기술 스택은 어떻게 비교하나요?', '포트폴리오에 어떤 프로젝트를 넣으면 좋을까요?', '3개월 학습 계획을 짜주세요'],
  marketing: ['캠페인 경험을 성과로 정리하는 방법이 궁금해요', '작은 마케팅 프로젝트는 어떻게 시작하나요?', '3개월 실행 계획을 짜주세요'],
  undecided: ['직무 후보를 좁히는 방법을 알려주세요', '직무 체험은 어떻게 해볼 수 있나요?', '3개월 탐색 계획을 짜주세요'],
  custom: ['희망 직무 준비 순서를 알려주세요', '경험을 직무와 연결하는 방법이 궁금해요', '3개월 실행 계획을 짜주세요']
};

function chatResponse(body) {
  const q = String(body.userText || '');
  const s = body.summary && typeof body.summary === 'object' ? body.summary : {};
  const job = String(s.job || '').trim();
  const kind = kindOfJob(job);
  const hint = JOB_HINT[kind];
  const intent = intentOf(q);
  const replies = body.persona === 'senior' ? SENIOR_REPLY : body.persona === 'expert' ? EXPERT_REPLY : INTENT_REPLY;
  const reply = replies[intent](kind === 'custom' ? job + ' 직무 준비' : hint, kind);
  const history = Array.isArray(body.history) ? body.history.length : 0;
  // 프로필과 고민은 대화를 여는 첫 답변에서만 짚습니다. 매번 붙이면 같은 말이 답변마다 되풀이됩니다.
  const opening = history === 0;
  const concern = opening && Array.isArray(s.worries) && String(s.worries[0] || '').trim().slice(0, 40);
  let worry = '';
  if (concern) {
    if (body.persona === 'senior') worry = ` “${concern}”도 같이 풀어 보자.`;
    else if (body.persona === 'expert') worry = ` 추가 검토 사항: ${concern}.`;
    else worry = ` 고민으로 적어주신 “${concern}”도 함께 다뤄 볼게요.`;
  }
  const latest = (body.growthLog || []).reduce((last, item) =>
    !last || (Date.parse(item.date) || 0) > (Date.parse(last.date) || 0) ? item : last, null);
  // 최근 기록도 이미 답변에서 짚었다면 다시 꺼내지 않습니다.
  const mentioned = latest && !opening && body.history.some(m => m.role !== 'user' && String(m.text).includes(latest.title));
  let next = '';
  if (latest && !mentioned) {
    next = latest.kind === 'task'
      ? ` “${latest.title}”을 완료하셨네요. 다음으로 이 활동에서 맡은 역할과 결과를 한 문장씩 적어 보세요.`
      : ` 최근에 “${latest.title}”라고 기록하셨네요. 이 기록을 바탕으로 이번 주에 시도할 행동 하나와 날짜를 정해 보세요.`;
  }
  return {
    text: (intent === 'hello' ? GREETING[body.persona] || GREETING.coach : '') + (opening ? profileText(s, body.persona) : '') + reply + worry + next,
    suggestions: SUGGEST[kind].slice(0, 3),
    mentor: intent === 'mentor' || history >= 4,
    sources: []
  };
}

function demoResponse(kind, body) {
  const b = body && typeof body === 'object' ? body : {};
  if (kind === 'chat') return chatResponse(b);
  const stage = b.stage === 'report' ? reportStage(b.userText) : summaryStage(parseUser(b.userText));
  return { text: JSON.stringify(stage) };
}

module.exports = { demoResponse };
