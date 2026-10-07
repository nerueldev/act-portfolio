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
  const gemini = (data?.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('').trim();
  if (gemini) return gemini;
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
    if (response.status === 429) throw failure('QUOTA', 'FactChat 요청 한도에 도달했습니다.', 429);
    throw failure('UPSTREAM', data.error?.message || 'FactChat 서비스 오류가 발생했습니다.');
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
  const valid = parsed && (context.validate ? context.validate(parsed) : true);
  // lenient 모드에서는 형식이 어긋나도 원문을 살려 상담이 끊기지 않게 합니다.
  if (!valid && !context.lenient) throw failure('FORMAT', 'AI 응답 형식이 올바르지 않습니다.', 502);
  return { text, parsed: valid ? parsed : null };
}

function userContentOf(userText, context) {
  const careerData = renderCareerData(context.careerData);
  return careerData ? `${userText}\n\n[직무 데이터 참고자료]\n${careerData}` : userText;
}

function model() {
  return (process.env.FACTCHAT_MODEL || '').trim();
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
  const cited = contents.flatMap(c => c.annotations || [])
    .filter(a => a.type === 'url_citation')
    .map(a => a.url_citation || a);
  const searched = output.filter(o => o.type === 'web_search_call').flatMap(o => o.action?.sources || []);
  const seen = new Set();
  const sources = cited.concat(searched)
    .filter(a => /^https?:\/\//.test(a?.url || ''))
    .filter(a => !seen.has(a.url) && seen.add(a.url))
    .slice(0, 5)
    .map(a => ({ title: String(a.title || new URL(a.url).hostname).slice(0, 120), url: a.url }));
  return { text, sources };
}

// 출처가 비었을 때 응답 구조만 기록합니다. (본문·키 값은 남기지 않습니다)
function shapeOf(data) {
  return (data?.output || []).map(o => o.type + (o.content ? '[' + o.content.map(c => c.type + ':' + Object.keys(c).join('/') + (c.annotations?.length ? '{' + Object.keys(c.annotations[0]).join('/') + '}' : '')).join(',') + ']' : '') + (o.action ? '(action:' + Object.keys(o.action).join('/') + ')' : '')).join(' ');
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
      // 검색 자료량과 추론 단계를 줄여 응답 시간을 단축합니다. (게이트웨이가 거절하면 일반 응답으로 대체됩니다)
      tools: [{ type: 'web_search', search_context_size: 'low' }],
      reasoning: { effort: 'low' },
      include: ['web_search_call.action.sources'],
      max_output_tokens: 8192
    }, searchTimeoutMs());
    const { text, sources } = extractResponses(data);
    console.log('[ACT] 웹 검색 응답', Date.now() - started, 'ms, 출처', sources.length, '건', sources.length ? '' : shapeOf(data));
    return { ...finish(text, true, context), sources };
  } catch (err) {
    if (['AUTH', 'QUOTA', 'NETWORK'].includes(err.code)) throw err;
    console.warn('[ACT] 웹 검색 응답 실패 → 일반 응답으로 대체:', err.code || err.name, Date.now() - started, 'ms');
    return { ...(await generate(userText, systemText, true, context)), sources: [] };
  }
}

module.exports = { generate, generateWithSearch, renderCareerData, webSearchEnabled };
