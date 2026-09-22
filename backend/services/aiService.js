const DEFAULT_URL = 'https://factchat-cloud.mindlogic.ai/v1/gateway';

function failure(code, message, status = 502) {
  return Object.assign(new Error(message), { code, status });
}

// vercel.json의 maxDuration(60초) 안에서 직무 데이터 조회 시간까지 감당해야 하므로 상한을 둡니다.
function timeoutMs() {
  return Math.min(50000, Math.max(1000, Number(process.env.API_TIMEOUT_MS) || 45000));
}

function endpoint() {
  const base = (process.env.FACTCHAT_API_URL || DEFAULT_URL).trim().replace(/\/$/, '');
  return /\/chat\/completions$/.test(base) ? base : `${base}/chat/completions`;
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

async function generate(userText, systemText, jsonMode, context = {}) {
  if (!process.env.FACTCHAT_API_KEY?.trim()) throw failure('AUTH', 'FACTCHAT_API_KEY가 설정되지 않았습니다.', 503);
  const model = (process.env.FACTCHAT_MODEL || '').trim();
  const careerData = renderCareerData(context.careerData);
  const userContent = careerData
    ? `${userText}\n\n[직무 데이터 참고자료]\n${careerData}`
    : userText;
  const body = {
    model,
    messages: [
      { role: 'system', content: systemText },
      { role: 'user', content: userContent }
    ],
    temperature: 0.7,
    max_tokens: 8192,
    ...(jsonMode ? { response_format: { type: 'json_object' } } : {})
  };
  let response;
  try {
    response = await fetch(endpoint(), {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs()),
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
  let text = extractText(data);
  if (!text) throw failure('EMPTY', 'AI가 빈 응답을 반환했습니다. 다시 시도하세요.');
  if (jsonMode) {
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    const valid = parsed && (context.validate ? context.validate(parsed) : true);
    // lenient 모드에서는 형식이 어긋나도 원문을 살려 상담이 끊기지 않게 합니다.
    if (!valid && !context.lenient) throw failure('FORMAT', 'AI 응답 형식이 올바르지 않습니다.', 502);
    return { text, parsed: valid ? parsed : null };
  }
  return { text, parsed: null };
}

module.exports = { generate, renderCareerData };
