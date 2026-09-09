const BASE = 'https://generativelanguage.googleapis.com/v1beta/';
function failure(code, message, status = 502) {
  return Object.assign(new Error(message), { code, status });
}
async function request(resource, body) {
  let response;
  try {
    response = await fetch(BASE + resource, {
      method: body ? 'POST' : 'GET',
      signal: AbortSignal.timeout(Math.min(60000, Math.max(1000, Number(process.env.API_TIMEOUT_MS) || 60000))),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY.trim() },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
  } catch (err) {
    if (['TimeoutError', 'AbortError'].includes(err.name)) throw failure('TIMEOUT', 'AI 응답 대기 시간을 초과했습니다. 잠시 후 다시 시도하세요.', 504);
    throw failure('NETWORK', '서버에서 Gemini에 연결하지 못했습니다. 인터넷·프록시·방화벽 설정을 확인하세요.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reasons = (data.error?.details || []).map(x => x.reason || '').join(' ');
    const auth = /API_KEY|PERMISSION|UNAUTHENTICATED/.test(reasons) || [401,403].includes(response.status);
    if (auth) throw failure('AUTH', 'Gemini 키가 유효하지 않거나 권한·API 키 제한에 의해 거부되었습니다.', 502);
    if (response.status === 429) throw failure('QUOTA', 'Gemini 사용량·요청 한도에 도달했습니다. 해당 프로젝트의 할당량과 결제 상태를 확인하세요.', 429);
    if (response.status === 404) throw failure('MODEL', '설정한 모델을 사용할 수 없습니다. GEMINI_MODEL을 비우면 지원 모델을 자동 탐색합니다.');
    if (response.status === 400) throw failure('BAD_REQUEST', 'Gemini가 요청을 거부했습니다. API 키, 모델 및 생성 옵션의 지원 여부를 확인하세요.');
    throw failure('UPSTREAM', 'Gemini 서비스 오류가 발생했습니다. 잠시 후 다시 시도하세요.');
  }
  return data;
}
let cachedModel = '';
async function resolveModel() {
  const configured = (process.env.GEMINI_MODEL || '').trim().replace(/^models\//, '');
  if (configured) return configured;
  if (cachedModel) return cachedModel;
  let models = [], token = '';
  do {
    const data = await request('models?pageSize=100' + (token ? '&pageToken=' + encodeURIComponent(token) : ''));
    models.push(...(data.models || [])); token = data.nextPageToken || '';
  } while (token);
  const supported = models.filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini.*flash/.test(m.name) && !/image|audio|live|tts|robotics|embedding/.test(m.name));
  supported.sort((a,b) => {
    const rank = m => (/preview|exp/.test(m.name) ? 10 : 0) + (/lite/.test(m.name) ? 0 : 1);
    return rank(a)-rank(b) || b.name.localeCompare(a.name, undefined, {numeric:true});
  });
  if (!supported.length) throw failure('MODEL', '자동 선택 가능한 Flash 모델이 없습니다. 계정에서 지원되는 GEMINI_MODEL을 직접 설정하세요.');
  cachedModel = supported[0].name.replace(/^models\//,'');
  console.log('[ACT] Selected model:', cachedModel);
  return cachedModel;
}
async function generate(userText, systemText, jsonMode) {
  const model = await resolveModel();
  const data = await request('models/' + encodeURIComponent(model) + ':generateContent', {
    system_instruction: { parts: [{ text: systemText }] },
    contents: [{ role: 'user', parts: [{ text: userText }] }],
    generationConfig: { temperature: 0.7, maxOutputTokens: 8192, ...(jsonMode ? { responseMimeType: 'application/json' } : {}) }
  });
  const candidate = data.candidates?.[0];
  if (data.promptFeedback?.blockReason || ['SAFETY','RECITATION'].includes(candidate?.finishReason)) throw failure('BLOCKED','AI가 응답 생성을 제한했습니다. 입력 내용을 확인해 주세요.');
  if (candidate?.finishReason === 'MAX_TOKENS') throw failure('TRUNCATED','AI 응답이 길이 제한으로 중단됐습니다. 입력이나 프롬프트를 간결하게 수정하세요.');
  let text = (candidate?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('').trim();
  if (!text) throw failure('EMPTY','AI가 빈 응답을 반환했습니다. 다시 시도하세요.');
  if (jsonMode) {
    text = text.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
    try {
      const parsed = JSON.parse(text);
      if (!parsed.summary || typeof parsed.summary !== 'object' || Array.isArray(parsed.summary)) throw new Error();
    } catch { throw failure('FORMAT','AI 분석 응답 형식이 올바르지 않습니다. 분석 프롬프트의 JSON 구조를 확인하세요.'); }
  }
  return text;
}
module.exports = { generate };
