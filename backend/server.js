const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const express = require('express');
const prompts = require('./config/prompt');
const { generate, generateWithSearch, webSearchEnabled } = require('./services/aiService');
const { searchCareerData, careerApiEnabled } = require('./services/careerDataService');
const { collectSources } = require('./services/sources');
const { todayKst, dropExpired, keepSource } = require('./services/deadlines');
const { demoResponse } = require('./services/demo');
const { createRateLimiter } = require('./services/rateLimit');
const limitRequests = createRateLimiter({ windowMs: process.env.RATE_LIMIT_WINDOW_MS, max: process.env.RATE_LIMIT_MAX });
function demoMode() {
  return app.locals.demoOnly === true || String(process.env.DEMO_MODE).trim().toLowerCase() !== 'false' || !process.env.FACTCHAT_API_KEY?.trim();
}
const app = express();
app.disable('x-powered-by');
// 한글은 글자당 3바이트라 요약 12000자·대화 기록 6개·질문 2500자를 모두 채우면 64kb를 넘습니다.
app.use(express.json({ limit: '128kb' }));
app.get('/api/health', (req, res) => res.json({
  ok: true,
  demoMode: demoMode(),
  aiGateway: !demoMode() && Boolean(process.env.FACTCHAT_API_KEY?.trim()),
  careerApi: !demoMode() && careerApiEnabled(),
  webSearch: !demoMode() && webSearchEnabled(),
  careerDataIntegrated: !demoMode() && ['ONTONG_CAREER_API_KEY', 'CAREERNET_API_KEY', 'NCS_LEARNING_API_KEY', 'HRDKOREA_NCS_API_KEY'].every(key => Boolean(process.env[key]?.trim()))
}));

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
function intentPart(text) {
  if (text.length <= 300) return text;
  const lines = text.split('\n').map(s => s.trim()).filter(Boolean);
  return [lines[0], lines[lines.length - 1]].filter(s => s.length <= 150).join(' ');
}

function needsSearch(question) {
  return NEEDS_SEARCH.test(intentPart(String(question || '')));
}

// 대화 기록과 요약이 길어지면 토큰 비용만 늘어 항목별 길이를 제한합니다.
const MAX_HISTORY_TEXT = 4000;
const MAX_SUMMARY_JSON = 12000;
const MAX_QUESTION = 2500;

function invalidChat(body) {
  if (!body.summary || typeof body.summary !== 'object' || Array.isArray(body.summary)) return true;
  if (JSON.stringify(body.summary).length > MAX_SUMMARY_JSON) return true;
  if (body.userText.length > MAX_QUESTION) return true;
  if (body.growthLog !== undefined) {
    const log = body.growthLog;
    if (!Array.isArray(log) || log.length > 10 || JSON.stringify(log).length > 2400 || log.some(item =>
      !item || !['task', 'note'].includes(item.kind) || typeof item.title !== 'string' ||
      !item.title.trim() || item.title.length > 240 ||
      Object.keys(item).some(key => !['kind','title','date'].includes(key)) ||
      (item.date !== undefined && (typeof item.date !== 'string' || item.date.length > 35 ||
        !Number.isFinite(Date.parse(item.date)))))) return true;
  }
  if (!Array.isArray(body.history) || body.history.length > 6) return true;
  return body.history.some(m => !m || !['user', 'act'].includes(m.role) || typeof m.text !== 'string' || m.text.length > MAX_HISTORY_TEXT);
}

// 분석은 요약(summary)과 보고서(report) 두 단계로 나눠 받습니다. 단계마다 돌려받는 키가 다릅니다.
function validateStage(key) {
  return parsed => Boolean(parsed[key]) && typeof parsed[key] === 'object' && !Array.isArray(parsed[key]);
}

function validateChat(parsed) {
  return typeof parsed.reply === 'string' && Boolean(parsed.reply.trim());
}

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

function limitLiveRequests(req, res, next) {
  return demoMode() ? next() : limitRequests(req, res, next);
}

for (const kind of ['analysis', 'chat']) {
  app.post('/api/' + kind, limitLiveRequests, async (req, res) => {
    const body = req.body || {};
    if (typeof body.userText !== 'string' || !body.userText.trim() || body.userText.length > 12000) {
      return res.status(400).json({ error: '입력 텍스트는 1~12000자여야 합니다.' });
    }
    if (kind === 'chat' && invalidChat(body)) return res.status(400).json({ error: '상담 요약 또는 대화 형식이 올바르지 않습니다.' });
    if (demoMode()) return res.json(demoResponse(kind, body));
    const stage = body.stage === 'report' ? 'report' : 'summary';
    let prompt = stage === 'report' ? prompts.reportPrompt : prompts.summaryPrompt;
    let text = body.userText;
    let careerData = null;
    let search = false;
    // 모델은 오늘 날짜를 모르므로 요청마다 한국 날짜를 알려줍니다. 지난 공고 판단과 검색어의 연·월에 씁니다.
    const today = todayKst();
    if (kind === 'chat') {
      const job = String(body.summary.job || '').trim();
      const unclear = isCareerUnclear(job);
      // 웹 검색 규칙은 이번 질문에 검색을 쓸 때만 붙입니다. 말투는 허용된 페르소나만 반영합니다.
      search = needsSearch(body.userText);
      if (search && !webSearchEnabled()) return res.json(searchNotice('fallback'));
      prompt = [unclear ? prompts.unclearCareerPrompt : prompts.clearCareerPrompt,
        ...(search ? [prompts.webSearchRules, prompts.searchFormat] : []),
        prompts.personaRule(body.persona),
        `[오늘 날짜] ${today} (한국 시간). 모집·접수 기간이 이 날짜 이전에 끝난 공고·활동·시험은 추천하지 마세요.`].join('\n');
      // 공공 직무 API는 CAREER_API=true일 때만 조회합니다. (키가 만료되면 조회 시간만 쓰고 자료가 없습니다)
      if (!unclear && careerApiEnabled()) {
        careerData = await searchCareerData({ job, question: body.userText });
        prompt += '\n' + prompts.careerDataRules;
      }
      // 사용자 데이터는 시스템 지시문과 분리하여 전달합니다.
      text = JSON.stringify({ report: body.summary, history: body.history, question: body.userText, growthLog: body.growthLog });
    }
    try {
      if (kind === 'analysis') {
        const result = await generate(text, prompt, true, { validate: validateStage(stage) });
        return res.json({ text: result.text });
      }
      // 상담은 필요할 때만 웹 검색을 쓰고, 형식이 어긋나도 원문을 살립니다.
      const context = { careerData, validate: validateChat, lenient: true };
      const started = Date.now();
      const result = search ? await generateWithSearch(text, prompt, context) : await generate(text, prompt, true, context);
      console.log('[ACT] 상담 응답', search ? '(웹 검색)' : '(일반)', Date.now() - started, 'ms');
      if (result.searchStatus === 'fallback') return res.json(searchNotice('fallback'));
      const parsed = result.parsed;
      // 마감이 지난 추천 항목은 모델이 규칙을 어겨도 화면에 나가지 않게 서버에서 지우고, 그 항목의 출처도 뺍니다.
      const rawReply = parsed ? parsed.reply : result.text;
      const dated = dropExpired(rawReply, today);
      if (dated.removed.length) console.log('[ACT] 마감 지난 항목 제외', dated.removed.length, '건');
      const keep = keepSource(dated);
      // 본문 링크나 모델의 sources가 게이트웨이 인용으로 섞이지 않도록 따로 정리합니다.
      const { reply } = collectSources(dated.text);
      const sources = collectSources('', { cited: (result.sources || []).filter(keep) }).sources.filter(s => s.url);
      const allExpired = dated.removed.length > 0 && dated.removed.length === rawReply.match(/^\s*■/gm)?.length;
      if (search && (!sources.length || allExpired || !reply)) {
        return res.json(searchNotice('unverified', dated.removed.length > 0));
      }
      res.json({
        searchStatus: search ? 'cited' : 'not_requested',
        text: reply,
        suggestions: Array.isArray(parsed?.suggestions) ? parsed.suggestions.filter(s => typeof s === 'string' && s.trim() && !/https?:\/\//i.test(s)).slice(0, 3) : [],
        mentor: parsed ? parsed.mentor === true : false,
        sources
      });
    } catch (error) {
      console.error('[ACT]', error.code || error.name);
      res.status(error.status || 502).json({ code: error.code || 'INTERNAL', error: error.code ? error.message : '서버 처리 오류가 발생했습니다.' });
    }
  });
}
app.use('/api', (req, res) => res.status(404).json({ error: '지원하지 않는 API입니다.' }));
// 프로젝트 루트가 아닌 frontend만 공개합니다.
app.use(express.static(path.join(__dirname, '../public'), { dotfiles: 'deny' }));
app.use((err, req, res, next) => res.status(err.status === 413 ? 413 : 400).json({ error: '요청 형식 또는 크기를 확인하세요.' }));
// 테스트에서 판단 규칙을 직접 검증할 수 있게 붙여 둡니다. (module.exports는 그대로 app입니다)
app.helpers = { isCareerUnclear, needsSearch };
module.exports = app;
