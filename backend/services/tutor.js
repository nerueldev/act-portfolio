'use strict';
// 실시간 모드의 분석·상담 파이프라인. 라우팅·입력 검증은 server.js, 데모 응답은 demo.js가 맡습니다.
//
// 상담(chat) 흐름:
//   intent(진로 명확? 검색 필요?) → 프롬프트 조립 → [공공 API 참고자료] → AI 호출(검색/일반)
//   → 후처리(마감 항목 제거 → 그 출처 제거 → 본문 링크를 출처 목록으로) → 근거 없는 검색 답변은 안내문으로 대체
const prompts = require('../config/prompt');
const { generate, generateWithSearch, webSearchEnabled } = require('./aiService');
const { searchCareerData, careerApiEnabled } = require('./careerDataService');
const { collectSources } = require('./sources');
const { todayKst, dropExpired, keepSource } = require('./deadlines');
const { isCareerUnclear, needsSearch } = require('./intent');

// 분석은 요약(summary)과 보고서(report) 두 단계로 나눠 받습니다. 단계마다 돌려받는 키가 다릅니다.
const hasObject = key => parsed => Boolean(parsed[key]) && typeof parsed[key] === 'object' && !Array.isArray(parsed[key]);
const hasReply = parsed => typeof parsed.reply === 'string' && Boolean(parsed.reply.trim());

async function analyze(body) {
  const stage = body.stage === 'report' ? 'report' : 'summary';
  const prompt = stage === 'report' ? prompts.reportPrompt : prompts.summaryPrompt;
  const result = await generate(body.userText, prompt, true, { validate: hasObject(stage) });
  return { text: result.text };
}

// 검색이 실패했거나 근거(인용)가 남지 않으면 답변 대신 공식 공고 확인 안내를 돌려줍니다.
function searchNotice(searchStatus, expired = false) {
  const reason = searchStatus === 'fallback'
    ? '웹 검색에 실패해 최신 정보를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.'
    : expired ? '마감된 항목을 제외하니 확인할 수 있는 출처가 남지 않았어요.'
      : '웹 검색 결과에서 최신 정보를 뒷받침할 출처를 확인하지 못했어요.';
  return {
    searchStatus,
    text: `${reason} 링커리어·사람인이나 주최 기관의 공식 공고에서 신청 기간과 자격 요건을 직접 확인해 주세요.`,
    sources: [], suggestions: [], mentor: false
  };
}

function cleanSuggestions(list) {
  return Array.isArray(list)
    ? list.filter(s => typeof s === 'string' && s.trim() && !/https?:\/\//i.test(s)).slice(0, 3)
    : [];
}

async function chat(body) {
  // 모델은 오늘 날짜를 모르므로 요청마다 한국 날짜를 알려줍니다. 지난 공고 판단과 검색어의 연·월에 씁니다.
  const today = todayKst();
  const job = String(body.summary.job || '').trim();
  const unclear = isCareerUnclear(job);
  const search = needsSearch(body.userText);
  if (search && !webSearchEnabled()) return searchNotice('fallback');

  // 공공 직무 API는 CAREER_API=true이고 진로가 정해졌을 때만 조회합니다. (키가 만료되면 조회 시간만 쓰고 자료가 없습니다)
  const withCareerData = !unclear && careerApiEnabled();
  const careerData = withCareerData ? await searchCareerData({ job, question: body.userText }) : null;
  const prompt = prompts.buildChatPrompt({ unclear, search, persona: body.persona, today, withCareerData });
  // 사용자 데이터는 시스템 지시문과 분리해 JSON으로 전달합니다.
  const text = JSON.stringify({ report: body.summary, history: body.history, question: body.userText, growthLog: body.growthLog });

  // 상담은 형식이 어긋나도 원문을 살립니다. (lenient)
  const context = { careerData, validate: hasReply, lenient: true };
  const started = Date.now();
  const result = search ? await generateWithSearch(text, prompt, context) : await generate(text, prompt, true, context);
  console.log('[ACT] 상담 응답', search ? '(웹 검색)' : '(일반)', Date.now() - started, 'ms');
  if (result.searchStatus === 'fallback') return searchNotice('fallback');

  // 마감이 지난 추천 항목은 모델이 규칙을 어겨도 화면에 나가지 않게 서버에서 지우고, 그 항목의 출처도 뺍니다.
  const parsed = result.parsed;
  const rawReply = parsed ? parsed.reply : result.text;
  const dated = dropExpired(rawReply, today);
  if (dated.removed.length) console.log('[ACT] 마감 지난 항목 제외', dated.removed.length, '건');
  const keep = keepSource(dated);
  // 본문 링크나 모델의 sources가 게이트웨이 인용으로 섞이지 않도록 따로 정리합니다.
  const { reply } = collectSources(dated.text);
  const sources = collectSources('', { cited: (result.sources || []).filter(keep) }).sources.filter(s => s.url);
  const allExpired = dated.removed.length > 0 && dated.removed.length === rawReply.match(/^\s*■/gm)?.length;
  if (search && (!sources.length || allExpired || !reply)) return searchNotice('unverified', dated.removed.length > 0);

  return {
    searchStatus: search ? 'cited' : 'not_requested',
    text: reply,
    suggestions: cleanSuggestions(parsed?.suggestions),
    mentor: parsed ? parsed.mentor === true : false,
    sources
  };
}

module.exports = { analyze, chat, searchNotice };
