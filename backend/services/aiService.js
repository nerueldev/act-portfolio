// AI 제공자: Google AI Studio (Gemini API, generateContent)
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_MODEL = 'gemini-3.5-flash';
// 기본 모델이 과부하(503)일 때 대신 쓰는 가벼운 모델입니다.
const DEFAULT_FALLBACK_MODEL = 'gemini-3.1-flash-lite';

function failure(code, message, status = 502) {
  return Object.assign(new Error(message), { code, status });
}

// vercel.json의 maxDuration(60초) 안에서 직무 데이터 조회 시간까지 감당해야 하므로 상한을 둡니다.
function timeoutMs() {
  return Math.min(50000, Math.max(1000, Number(process.env.API_TIMEOUT_MS) || 45000));
}

function apiKey() {
  return (process.env.GEMINI_API_KEY || '').trim();
}

function models() {
  const clean = m => String(m || '').trim().replace(/^models\//, '');
  const primary = clean(process.env.GEMINI_MODEL) || DEFAULT_MODEL;
  const fallback = clean(process.env.GEMINI_FALLBACK_MODEL ?? DEFAULT_FALLBACK_MODEL);
  return fallback && fallback !== primary ? [primary, fallback] : [primary];
}

function endpoint(model) {
  return `${API_BASE}/models/${encodeURIComponent(model)}:generateContent`;
}

function webSearchEnabled() {
  return String(process.env.WEB_SEARCH || 'true').trim().toLowerCase() !== 'false';
}

// 사고 과정(thought) 파트는 사용자에게 보여주지 않습니다.
function extractText(data) {
  return (data?.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('').trim();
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

async function postModel(model, body) {
  if (!apiKey()) throw failure('AUTH', 'GEMINI_API_KEY가 설정되지 않았습니다.', 503);
  let response;
  try {
    response = await fetch(endpoint(model), {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs()),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey() },
      body: JSON.stringify(body)
    });
  } catch (err) {
    if (['TimeoutError', 'AbortError'].includes(err.name)) throw failure('TIMEOUT', 'AI 응답 대기 시간을 초과했습니다. 잠시 후 다시 시도하세요.', 504);
    throw failure('NETWORK', 'Gemini API에 연결하지 못했습니다. 네트워크를 확인하세요.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = data.error?.details?.find(d => d.reason)?.reason || '';
    if ([401, 403].includes(response.status) || reason === 'API_KEY_INVALID') throw failure('AUTH', 'Gemini API 키 또는 권한을 확인하세요.', 502);
    if (response.status === 429) throw failure('QUOTA', 'Gemini 요청 한도에 도달했습니다. 잠시 후 다시 시도하세요.', 429);
    if (response.status === 503) throw failure('OVERLOAD', 'AI 사용량이 많아 응답하지 못했습니다. 잠시 후 다시 시도하세요.', 503);
    throw failure('UPSTREAM', data.error?.message || 'Gemini 서비스 오류가 발생했습니다.');
  }
  return data;
}

// 과부하·한도 초과면 예비 모델로 한 번 더 시도합니다.
async function post(body) {
  const list = models();
  for (let i = 0; ; i++) {
    try {
      return await postModel(list[i], body);
    } catch (err) {
      if (i + 1 >= list.length || !['OVERLOAD', 'QUOTA'].includes(err.code)) throw err;
      console.warn('[ACT] 예비 모델로 재시도:', err.code);
    }
  }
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

function requestBody(userText, systemText, context, extra = {}) {
  const careerData = renderCareerData(context.careerData);
  return {
    systemInstruction: { parts: [{ text: systemText }] },
    contents: [{ role: 'user', parts: [{ text: careerData ? `${userText}\n\n[직무 데이터 참고자료]\n${careerData}` : userText }] }],
    ...extra,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 8192,
      // 함수 실행 시간 상한(60초) 안에 응답하도록 사고 단계를 짧게 둡니다.
      thinkingConfig: { thinkingLevel: 'low' },
      ...(extra.generationConfig || {})
    }
  };
}

async function generate(userText, systemText, jsonMode, context = {}) {
  const data = await post(requestBody(userText, systemText, context, {
    generationConfig: jsonMode ? { responseMimeType: 'application/json' } : {}
  }));
  return finish(extractText(data), jsonMode, context);
}

// Google 검색 그라운딩 결과에서 출처를 꺼냅니다.
function extractSources(data) {
  const seen = new Set();
  return (data?.candidates?.[0]?.groundingMetadata?.groundingChunks || [])
    .map(c => c.web).filter(w => w && /^https?:\/\//.test(w.uri || ''))
    .filter(w => !seen.has(w.uri) && seen.add(w.uri))
    .slice(0, 5)
    .map(w => ({ title: String(w.title || w.uri).slice(0, 120), url: w.uri }));
}

// 웹 검색(Google 검색 그라운딩)을 쓰는 상담 응답입니다.
// 검색을 쓸 수 없으면(무료 등급의 검색 한도 없음, 미지원 모델) 일반 응답으로 대체합니다.
async function generateWithSearch(userText, systemText, context = {}) {
  if (!webSearchEnabled()) return { ...(await generate(userText, systemText, true, context)), sources: [] };
  try {
    const data = await post(requestBody(userText, systemText, context, { tools: [{ google_search: {} }] }));
    return { ...finish(extractText(data), true, context), sources: extractSources(data) };
  } catch (err) {
    // 시간 초과는 재시도하면 함수 실행 시간 상한을 넘기므로 그대로 실패시킵니다.
    if (['TIMEOUT', 'AUTH', 'NETWORK'].includes(err.code)) throw err;
    console.warn('[ACT] 웹 검색 응답 실패 → 일반 응답으로 대체:', err.code || err.name);
    return { ...(await generate(userText, systemText, true, context)), sources: [] };
  }
}

module.exports = { generate, generateWithSearch, renderCareerData, webSearchEnabled };
