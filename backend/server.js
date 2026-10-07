const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const express = require('express');
const prompts = require('./config/prompt');
const { generate, generateWithSearch, webSearchEnabled } = require('./services/aiService');
const { searchCareerData } = require('./services/careerDataService');
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));
app.get('/api/health', (req, res) => res.json({
  ok: true,
  demoMode: String(process.env.DEMO_MODE).trim().toLowerCase() === 'true',
  aiGateway: Boolean(process.env.FACTCHAT_API_KEY?.trim()),
  careerDataIntegrated: ['ONTONG_CAREER_API_KEY', 'CAREERNET_API_KEY', 'NCS_LEARNING_API_KEY', 'HRDKOREA_NCS_API_KEY'].every(key => Boolean(process.env[key]?.trim()))
}));

// 진로가 정해지지 않았다는 표현만 불명확으로 봅니다.
// '아직 모르겠지만 마케팅 쪽'처럼 직무명이 함께 적혀 있으면 명확한 진로로 처리합니다.
const UNDECIDED = /미입력|모르겠|아직\s*없|없음|정하지\s*못|고민\s*중|미정|탐색\s*중/;
const JOB_WORD = /(개발|기획|디자인|마케팅|영업|연구|상담|간호|교사|회계|인사|생산|물류|운영|관리|분석|편집|제작|서비스|엔지니어|컨설턴트|전문가|담당자|매니저|디렉터|PM|MD|HRD)/i;

function isCareerUnclear(job) {
  const text = String(job || '').trim();
  if (!text) return true;
  if (JOB_WORD.test(text)) return false;
  return UNDECIDED.test(text);
}

// 웹 검색은 답변을 20~30초 늦추므로 최신·확인이 필요한 질문에만 씁니다.
// 공고·일정·자격증·교육과정처럼 지어내면 안 되는 정보가 대상이고, 계획·자기소개서 조언 같은 질문은 바로 답합니다.
const NEEDS_SEARCH = /공고|모집|채용|인턴|일정|마감|접수|시험|최신|요즘|올해|이번\s*(달|학기|년)|20\d\d|링크|사이트|어디서|신청|교육\s*과정|강의|국비|내일배움|지원\s*사업|박람회|공모전|대외\s*활동|자격증|연봉|경쟁률|합격/;

function needsSearch(question) {
  return NEEDS_SEARCH.test(String(question || ''));
}

// AI 호출은 비용이 들어 IP마다 짧은 시간 안의 요청 수를 제한합니다.
// 서버 인스턴스별 메모리 기준이라 완벽하지 않으므로, 트래픽이 커지면 Vercel Firewall 속도 제한을 함께 쓰세요.
const RATE_LIMITS = { analysis: { max: 6, windowMs: 10 * 60 * 1000 }, chat: { max: 20, windowMs: 10 * 60 * 1000 } };
const hits = new Map();

function rateLimited(kind, ip) {
  const { max, windowMs } = RATE_LIMITS[kind];
  const now = Date.now();
  const key = kind + ':' + ip;
  const recent = (hits.get(key) || []).filter(t => now - t < windowMs);
  if (recent.length >= max) { hits.set(key, recent); return true; }
  recent.push(now);
  hits.set(key, recent);
  // 오래된 기록이 쌓이지 않도록 가끔 정리합니다.
  if (hits.size > 5000) for (const [k, list] of hits) if (!list.some(t => now - t < windowMs)) hits.delete(k);
  return false;
}

function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
}

// 대화 기록과 요약이 길어지면 토큰 비용만 늘어 항목별 길이를 제한합니다.
const MAX_HISTORY_TEXT = 4000;
const MAX_SUMMARY_JSON = 12000;
const MAX_QUESTION = 1000;

function invalidChat(body) {
  if (!body.summary || typeof body.summary !== 'object' || Array.isArray(body.summary)) return true;
  if (JSON.stringify(body.summary).length > MAX_SUMMARY_JSON) return true;
  if (body.userText.length > MAX_QUESTION) return true;
  if (!Array.isArray(body.history) || body.history.length > 6) return true;
  return body.history.some(m => !m || !['user', 'act'].includes(m.role) || typeof m.text !== 'string' || m.text.length > MAX_HISTORY_TEXT);
}

function validateAnalysis(parsed) {
  return Boolean(parsed.summary) && typeof parsed.summary === 'object' && !Array.isArray(parsed.summary);
}

function validateChat(parsed) {
  return typeof parsed.reply === 'string' && Boolean(parsed.reply.trim());
}

for (const kind of ['analysis', 'chat']) {
  app.post('/api/' + kind, async (req, res) => {
    const body = req.body || {};
    if (typeof body.userText !== 'string' || !body.userText.trim() || body.userText.length > 12000) {
      return res.status(400).json({ error: '입력 텍스트는 1~12000자여야 합니다.' });
    }
    if (String(process.env.DEMO_MODE).trim().toLowerCase() === 'true') return res.status(503).json({ error: '데모 모드: 실제 AI 대신 프로토타입 예시 응답을 사용합니다.' });
    if (!process.env.FACTCHAT_API_KEY?.trim()) return res.status(503).json({ error: 'FACTCHAT_API_KEY를 등록하고 재배포/재시작하세요.' });
    if (kind === 'chat' && invalidChat(body)) return res.status(400).json({ error: '상담 요약 또는 대화 형식이 올바르지 않습니다.' });
    if (rateLimited(kind, clientIp(req))) return res.status(429).json({ code: 'RATE_LIMIT', error: '요청이 너무 잦아요. 몇 분 뒤에 다시 시도해주세요.' });
    let prompt = prompts.analysisPrompt;
    let text = body.userText;
    let careerData = null;
    let search = false;
    if (kind === 'chat') {
      const job = String(body.summary.job || '').trim();
      const unclear = isCareerUnclear(job);
      // 웹 검색 규칙은 이번 질문에 검색을 쓸 때만 붙입니다. 말투는 허용된 페르소나만 반영합니다.
      search = webSearchEnabled() && needsSearch(body.userText);
      prompt = [unclear ? prompts.unclearCareerPrompt : prompts.clearCareerPrompt,
        ...(search ? [prompts.webSearchRules] : []),
        prompts.personaRule(body.persona)].join('\n');
      if (!unclear) careerData = await searchCareerData({ job, question: body.userText });
      // 사용자 데이터는 시스템 지시문과 분리하여 전달합니다.
      text = JSON.stringify({ report: body.summary, history: body.history, question: body.userText });
    }
    try {
      if (kind === 'analysis') {
        const result = await generate(text, prompt, true, { validate: validateAnalysis });
        return res.json({ text: result.text });
      }
      // 상담은 필요할 때만 웹 검색을 쓰고, 형식이 어긋나도 원문을 살립니다.
      const context = { careerData, validate: validateChat, lenient: true };
      const started = Date.now();
      const result = search ? await generateWithSearch(text, prompt, context) : await generate(text, prompt, true, context);
      console.log('[ACT] 상담 응답', search ? '(웹 검색)' : '(일반)', Date.now() - started, 'ms');
      const parsed = result.parsed;
      res.json({
        text: parsed ? parsed.reply : result.text,
        suggestions: Array.isArray(parsed?.suggestions) ? parsed.suggestions.filter(s => typeof s === 'string' && s.trim()).slice(0, 3) : [],
        mentor: parsed ? parsed.mentor === true : false,
        sources: result.sources || []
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
module.exports = app;
