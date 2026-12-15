'use strict';
// 상담 요청의 분기 규칙: 진로가 정해졌는지, 이번 질문에 웹 검색이 필요한지 판단합니다.
// 규칙 기반(정규식)이라 비용·지연이 없고 결과를 테스트로 고정할 수 있습니다. eval/dataset-v2.json이 이 규칙을 검증합니다.

// 진로가 정해지지 않았다는 표현만 불명확으로 봅니다.
// '아직 모르겠지만 마케팅 쪽'처럼 구체적 직무어가 함께 적혀 있으면 명확한 진로로 처리합니다.
// '전문가', '회사원'처럼 어느 직무인지 알 수 없는 말은 직무어로 보지 않습니다. ('뭔가 전문가가 되고 싶은데 모르겠어요'는 불명확)
const UNDECIDED = /미입력|모르겠|잘\s*모르|아직\s*없|없음|정하지\s*(못|않)|정해지지\s*않|결정\s*(못|안)|고민\s*중|미정|탐색\s*중|찾는\s*중|아무\s*거나|아무거나|상관\s*없|막막|뭘\s*(해야|할지)|무엇을\s*할지|undecided|not\s*sure|^\s*(none|n\/?a|-+|\?+|x)\s*$/i;
const JOB_WORD = /(개발|프로그래|기획|디자인|디자이너|마케팅|마케터|영업|연구|상담|간호|교사|교수|강사|회계|세무|인사|총무|생산|품질|물류|유통|운영|분석|데이터|편집|제작|엔지니어|컨설턴트|담당자|매니저|디렉터|공무원|경찰|소방|군인|약사|의사|변호사|기자|작가|번역|통역|요리사|조리|바리스타|승무원|백엔드|프론트|금융|은행|증권|보험|건축|토목|설계|정비|회계사|노무|홍보|광고|콘텐츠|영상|방송|교육|사회복지|보육|치료사|간호사|임상)|\b(PD|PM|MD|HRD|UX|UI|QA|CS)\b/i;

function isCareerUnclear(job) {
  const text = String(job || '').trim();
  if (!text) return true;
  if (JOB_WORD.test(text)) return false;
  return UNDECIDED.test(text);
}

// 웹 검색은 답변을 20~30초 늦추므로 최신·확인이 필요한 질문에만 씁니다.
// 공고·활동·자격증·교육과정처럼 지어내면 안 되는 정보와 '추천해줘'·'찾아줘'처럼 구체적 항목을 원하는 질문이 대상입니다.
// 계획·자기소개서 조언 같은 질문은 검색 없이 바로 답합니다.
const NEEDS_SEARCH = /공고|모집|채용|인턴|일정|마감|접수|시험|최신|요즘|올해|이번\s*(달|학기|년)|20\d\d|링크|사이트|어디서|신청|교육|강의|국비|내일배움|부트\s*캠프|지원\s*사업|박람회|공모전|대외\s*활동|서포터즈|기자단|봉사|동아리|프로그램|자격|연봉|경쟁률|합격|추천|찾아|알려|경험\s*(을\s*)?(쌓|할)|스펙/;

// 자기소개서처럼 긴 글을 붙여넣으면 본문의 '교육'·'합격' 같은 단어만으로 검색이 켜지므로,
// 긴 질문은 요청이 담기는 첫 줄·마지막 줄 중 짧은 줄(150자 이하)만 봅니다. 긴 줄은 붙여넣은 본문으로 봅니다.
// public/js/features/chat.js의 멘토 요청 판별도 같은 기준을 씁니다.
function intentPart(text) {
  if (text.length <= 300) return text;
  const lines = text.split('\n').map(s => s.trim()).filter(Boolean);
  return [lines[0], lines[lines.length - 1]].filter(s => s.length <= 150).join(' ');
}

function needsSearch(question) {
  return NEEDS_SEARCH.test(intentPart(String(question || '')));
}

module.exports = { isCareerUnclear, needsSearch, intentPart };
