'use strict';
// FactChat AI 게이트웨이 호출(전송 계층). 응답 해석은 responseParser.js, 프롬프트는 config/prompt.js가 맡습니다.
// 재시도 정책: AI 호출은 재시도하지 않습니다. 한 번에 수십 초가 걸려 재시도하면 함수 시간 제한(120초)을 넘기고
// 비용도 두 배가 되므로, 실패는 사용자에게 다시 시도하도록 안내합니다. (공공 API는 careerDataService.js에서 1회 재시도)
const { failure } = require('./errors');
const { extractText, extractResponses, finish } = require('./responseParser');

const DEFAULT_URL = 'https://factchat-cloud.mindlogic.ai/v1/gateway';

// vercel.json의 maxDuration(120초) 안에서 직무 데이터 조회·웹 검색 시간까지 감당해야 하므로 상한을 둡니다.
function timeoutMs() {
  return Math.min(50000, Math.max(1000, Number(process.env.API_TIMEOUT_MS) || 45000));
}

// 웹 검색은 검색 시간이 더해져 일반 응답보다 오래 걸립니다.
function searchTimeoutMs() {
  return Math.min(60000, Math.max(5000, Number(process.env.SEARCH_TIMEOUT_MS) || 60000));
}

function gatewayBase() {
  return (process.env.FACTCHAT_API_URL || DEFAULT_URL).trim().replace(/\/$/, '').replace(/\/chat\/completions$/, '');
}

const chatEndpoint = () => `${gatewayBase()}/chat/completions`;
// 웹 검색은 Chat Completions가 아니라 Responses API의 web_search 서버 도구로만 지원됩니다.
const responsesEndpoint = () => `${gatewayBase()}/responses/`;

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

function model() {
  const name = (process.env.FACTCHAT_MODEL || '').trim();
  if (!name) throw failure('CONFIG', 'AI 서비스 설정을 확인 중입니다. 잠시 후 다시 시도해주세요.', 503);
  return name;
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

function userContentOf(userText, context) {
  const careerData = renderCareerData(context.careerData);
  return careerData ? `${userText}\n\n[직무 데이터 참고자료]\n${careerData}` : userText;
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

async function generate(userText, systemText, jsonMode, context = {}, ms = timeoutMs()) {
  const data = await post(chatEndpoint(), {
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

// 검색 실패 시 근거 없는 공고를 생성하지 않고 { searchStatus: 'fallback' }을 돌려 서버가 고정 안내로 대체하게 합니다.
// 인증·한도·설정 오류는 다른 질문에도 똑같이 실패하므로 그대로 올립니다.
async function generateWithSearch(userText, systemText, context = {}) {
  if (!webSearchEnabled()) return { ...(await generate(userText, systemText, true, context)), sources: [] };
  const started = Date.now();
  try {
    const data = await post(responsesEndpoint(), {
      model: model(),
      instructions: systemText,
      input: userContentOf(userText, context),
      // 공고·활동 목록을 찾아야 해 검색 자료량은 medium으로 두고, 추론 단계만 줄여 응답 시간을 맞춥니다.
      // (low는 결과가 적어 '찾지 못했다'는 답이 잦았습니다)
      tools: [{ type: 'web_search', search_context_size: 'medium' }],
      reasoning: { effort: 'low' },
      // text.format(json_object)은 게이트웨이가 web_search와 함께 쓰면 400으로 거절합니다.
      // 형식이 어긋난 응답은 responseParser.looseParse가 복구합니다.
      max_output_tokens: 8192
    }, searchTimeoutMs());
    const { text, sources } = extractResponses(data);
    console.log('[ACT] 웹 검색 응답', Date.now() - started, 'ms, 인용', sources.length, '건');
    return { ...finish(text, true, context), sources };
  } catch (err) {
    if (['AUTH', 'QUOTA', 'NETWORK', 'CONFIG', 'NOT_FOUND'].includes(err.code)) throw err;
    console.warn('[ACT] 웹 검색 응답 실패 → 안내로 대체:', err.code || err.name, Date.now() - started, 'ms');
    return { searchStatus: 'fallback', sources: [] };
  }
}

module.exports = { generate, generateWithSearch, renderCareerData, webSearchEnabled };
