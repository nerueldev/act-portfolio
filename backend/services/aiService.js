const DEFAULT_URL = 'https://factchat-cloud.mindlogic.ai/v1/gateway';

function failure(code, message, status = 502) {
  return Object.assign(new Error(message), { code, status });
}

// vercel.json의 maxDuration(120초) 안에서 직무 데이터 조회·웹 검색 시간까지 감당해야 하므로 상한을 둡니다.
function timeoutMs() {
  return Math.min(50000, Math.max(1000, Number(process.env.API_TIMEOUT_MS) || 45000));
}

// 웹 검색은 검색 시간이 더해져 일반 응답보다 오래 걸립니다.
// 직무 데이터(≤7초) + 검색(≤60초) + 대체 응답(≤50초)이 vercel.json의 maxDuration(120초) 안에 들어오도록 상한을 둡니다.
function searchTimeoutMs() {
  return Math.min(60000, Math.max(5000, Number(process.env.SEARCH_TIMEOUT_MS) || 60000));
}

function gatewayBase() {
  return (process.env.FACTCHAT_API_URL || DEFAULT_URL).trim().replace(/\/$/, '').replace(/\/chat\/completions$/, '');
}

function endpoint() {
  return `${gatewayBase()}/chat/completions`;
}

// 웹 검색은 Chat Completions가 아니라 Responses API의 web_search 서버 도구로만 지원됩니다.
function responsesEndpoint() {
  return `${gatewayBase()}/responses/`;
}

function webSearchEnabled() {
  return String(process.env.WEB_SEARCH || 'true').trim().toLowerCase() !== 'false';
}

function authHeaders() {
  const key = (process.env.FACTCHAT_API_KEY || '').trim();
  return {
    'Content-Type': 'application/json',
    ...(key ? { Authorization: `Bearer ${key}`, 'x-api-key': key } : {})
  };
}

function extractText(data) {
  const openAi = data?.choices?.[0]?.message?.content;
  if (typeof openAi === 'string') return openAi.trim();
  if (Array.isArray(openAi)) return openAi.map(p => p.text || '').join('').trim();
  if (typeof data?.text === 'string') return data.text.trim();
  return '';
}

// 참고자료는 문자열을 잘라내면 JSON이 깨지므로 항목 단위로 줄여 예산을 맞춥니다.
function renderCareerData(careerData, budget = 20000) {
  if (!careerData) return '';
  const sources = (careerData.sources || []).map(s => ({ source: s.source, items: s.items.slice() }));
  let payload = { ...careerData, sources };
  // 가장 항목이 많은 출처부터 하나씩 줄여 모든 출처가 최소 1건씩은 남도록 합니다.
  while (JSON.stringify(payload).length > budget) {
    const largest = sources.filter(s => s.items.length > 1).sort((a, b) => b.items.length - a.items.length)[0];
    if (!largest) break;
    largest.items.pop();
    payload = { ...careerData, sources };
  }
  const text = JSON.stringify(payload);
  return text.length > budget ? JSON.stringify({ ...careerData, sources: [] }) : text;
}

async function post(url, body, ms = timeoutMs()) {
  if (!process.env.FACTCHAT_API_KEY?.trim()) throw failure('AUTH', 'FACTCHAT_API_KEY가 설정되지 않았습니다.', 503);
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(ms),
      headers: authHeaders(),
      body: JSON.stringify(body)
    });
  } catch (err) {
    if (['TimeoutError', 'AbortError'].includes(err.name)) throw failure('TIMEOUT', 'AI 응답 대기 시간을 초과했습니다. 잠시 후 다시 시도하세요.', 504);
    throw failure('NETWORK', 'FactChat에 연결하지 못했습니다. 엔드포인트와 네트워크를 확인하세요.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if ([401, 403].includes(response.status)) throw failure('AUTH', 'FactChat API 키 또는 권한을 확인하세요.', 502);
    if (response.status === 404) {
      console.error('[ACT] FactChat 404: 엔드포인트/모델 불일치 가능성', new URL(url).pathname, 'FACTCHAT_MODEL=' + body.model);
      throw failure('NOT_FOUND', 'AI 서비스에 일시적인 오류가 생겼어요. 잠시 후 다시 시도해주세요.', 502);
    }
    if (response.status === 429) throw failure('QUOTA', 'FactChat 요청 한도에 도달했습니다.', 429);
    // 게이트웨이 내부 문구는 로그에만 남기고 사용자에게는 고정 문구를 보냅니다.
    console.error('[ACT] FactChat', response.status, data.error?.message || '');
    throw failure('UPSTREAM', 'AI 서비스에 일시적인 오류가 생겼어요. 잠시 후 다시 시도해주세요.');
  }
  return data;
}

function finish(text, jsonMode, context) {
  if (!text) throw failure('EMPTY', 'AI가 빈 응답을 반환했습니다. 다시 시도하세요.');
  if (!jsonMode) return { text, parsed: null };
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    // 검색 응답은 JSON 앞뒤에 설명이 붙는 경우가 있어 가장 바깥 객체만 다시 시도합니다.
    const s = text.indexOf('{'), e = text.lastIndexOf('}');
    try { parsed = s > -1 && e > s ? JSON.parse(text.slice(s, e + 1)) : null; } catch { parsed = null; }
  }
  let valid = parsed && (context.validate ? context.validate(parsed) : true);
  // 검색 응답은 JSON 대신 'suggestions: …', 'mentor: false' 같은 문장으로 오기도 해 필드를 되살립니다.
  if (!valid && context.lenient) {
    parsed = looseParse(text);
    valid = context.validate ? context.validate(parsed) : true;
  }
  // lenient 모드에서는 형식이 어긋나도 원문을 살려 상담이 끊기지 않게 합니다.
  if (!valid && !context.lenient) throw failure('FORMAT', 'AI 응답 형식이 올바르지 않습니다.', 502);
  return { text, parsed: valid ? parsed : null };
}

const META_LINE = /^\s*["']?(reply|suggestions|mentor|sources|추천\s*질문|멘토\s*추천)["']?\s*(?:는|은|:|：)\s*(.*)$/i;
const META_FIELD = { '추천질문': 'suggestions', '멘토추천': 'mentor' };

// 본문 뒤에 {"suggestions": …} 같은 JSON 조각만 붙여 오는 경우, 그 조각을 떼어 필드로 씁니다.
function trailingJson(text) {
  const end = text.lastIndexOf('}');
  for (let i = text.indexOf('{'); i > -1 && i < end; i = text.indexOf('{', i + 1)) {
    try {
      const obj = JSON.parse(text.slice(i, end + 1));
      const isMeta = obj && typeof obj === 'object' && ['reply', 'suggestions', 'mentor', 'sources'].some(k => k in obj);
      if (isMeta) return { obj, rest: (text.slice(0, i) + text.slice(end + 1)).trim() };
    } catch { /* 다음 '{' 위치에서 다시 시도합니다. */ }
  }
  return { obj: {}, rest: text };
}

function looseParse(text) {
  const { obj, rest } = trailingJson(String(text));
  const result = {
    reply: '',
    suggestions: Array.isArray(obj.suggestions) ? obj.suggestions.filter(s => typeof s === 'string').slice(0, 3) : [],
    mentor: obj.mentor === true,
    sources: Array.isArray(obj.sources) ? obj.sources : []
  };
  const body = typeof obj.reply === 'string' && obj.reply.trim() ? [obj.reply] : [];
  for (const line of rest.split(/\r?\n/)) {
    const m = line.match(META_LINE);
    if (!m) { body.push(line); continue; }
    const [, key, value] = m;
    const field = META_FIELD[key.replace(/\s/g, '')] || key.toLowerCase();
    if (field === 'reply') body.push(value);
    if (field === 'mentor') result.mentor = /true|^\s*예/i.test(value);
    if (field === 'suggestions') result.suggestions = (value.match(/[^?？|]+[?？]/g) || []).map(s => s.replace(/^[\s"',|[\]-]+/, '').trim()).filter(Boolean).slice(0, 3);
    if (field === 'sources') {
      for (const obj of value.match(/\{[^{}]*\}/g) || []) {
        try { result.sources.push(JSON.parse(obj)); } catch { /* 형식이 깨진 항목은 버립니다. */ }
      }
    }
  }
  // 한글이 하나도 없는 문단은 모델이 흘린 영어 메모로 보고 뺍니다. (답변은 한국어입니다)
  result.reply = body.join('\n').split(/\n{2,}/).filter(p => /[가-힣]/.test(p) || p.trim().length < 20).join('\n\n').trim();
  return result;
}

function userContentOf(userText, context) {
  const careerData = renderCareerData(context.careerData);
  return careerData ? `${userText}\n\n[직무 데이터 참고자료]\n${careerData}` : userText;
}

function model() {
  const name = (process.env.FACTCHAT_MODEL || '').trim();
  if (!name) throw failure('CONFIG', 'AI 서비스 설정을 확인 중입니다. 잠시 후 다시 시도해주세요.', 503);
  return name;
}

async function generate(userText, systemText, jsonMode, context = {}, ms = timeoutMs()) {
  const data = await post(endpoint(), {
    model: model(),
    messages: [
      { role: 'system', content: systemText },
      { role: 'user', content: userContentOf(userText, context) }
    ],
    temperature: 0.7,
    max_tokens: 8192,
    ...(jsonMode ? { response_format: { type: 'json_object' } } : {})
  }, ms);
  return finish(extractText(data), jsonMode, context);
}

// Responses API 응답에서 답변 본문과 출처를 꺼냅니다.
// 게이트웨이·모델에 따라 출처 위치가 달라 url_citation 주석, 중첩된 url_citation, 검색 호출의 sources를 모두 확인합니다.
function extractResponses(data) {
  const output = data?.output || [];
  const contents = output.filter(o => o.type === 'message').flatMap(o => o.content || []);
  const text = (typeof data?.output_text === 'string' && data.output_text.trim())
    || contents.filter(c => c.type === 'output_text').map(c => c.text || '').join('').trim();
  // 실제로 본문에 인용된 출처만 씁니다. 검색만 하고 인용하지 않은 페이지는 근거가 아니어서 넣지 않습니다.
  const sources = contents.flatMap(c => c.annotations || [])
    .filter(a => a.type === 'url_citation')
    .map(a => a.url_citation || a)
    .map(a => ({ title: a.title, url: a.url }));
  return { text, sources };
}

// 웹 검색을 쓰는 상담 응답입니다. 모델이 검색을 지원하지 않거나 검색이 늦으면 일반 응답으로 대체합니다.
async function generateWithSearch(userText, systemText, context = {}) {
  if (!webSearchEnabled()) return { ...(await generate(userText, systemText, true, context)), sources: [] };
  const started = Date.now();
  try {
    const data = await post(responsesEndpoint(), {
      model: model(),
      instructions: systemText,
      input: userContentOf(userText, context),
      // 공고·활동 목록을 찾아야 해 검색 자료량은 medium으로 두고, 추론 단계만 줄여 응답 시간을 맞춥니다.
      // (low는 결과가 적어 '찾지 못했다'는 답이 잦았습니다. 게이트웨이가 거절하면 일반 응답으로 대체됩니다)
      tools: [{ type: 'web_search', search_context_size: 'medium' }],
      reasoning: { effort: 'low' },
      // text.format(json_object)은 게이트웨이가 web_search와 함께 쓰면 400으로 거절합니다.
      // 형식이 어긋난 응답은 finish()의 looseParse가 복구합니다.
      max_output_tokens: 8192
    }, searchTimeoutMs());
    const { text, sources } = extractResponses(data);
    console.log('[ACT] 웹 검색 응답', Date.now() - started, 'ms, 인용', sources.length, '건');
    return { ...finish(text, true, context), sources };
  } catch (err) {
    if (['AUTH', 'QUOTA', 'NETWORK', 'CONFIG', 'NOT_FOUND'].includes(err.code)) throw err;
    console.warn('[ACT] 웹 검색 응답 실패 → 일반 응답으로 대체:', err.code || err.name, Date.now() - started, 'ms');
    return { ...(await generate(userText, systemText, true, context)), sources: [] };
  }
}

module.exports = { generate, generateWithSearch, renderCareerData, webSearchEnabled };
