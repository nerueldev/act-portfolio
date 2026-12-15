'use strict';
// AI 게이트웨이 응답에서 본문·JSON·출처를 꺼냅니다. 네트워크 호출은 aiService.js가 맡고, 여기서는 문자열만 다룹니다.
const { failure } = require('./errors');

// Chat Completions 응답 본문
function extractText(data) {
  const openAi = data?.choices?.[0]?.message?.content;
  if (typeof openAi === 'string') return openAi.trim();
  if (Array.isArray(openAi)) return openAi.map(p => p.text || '').join('').trim();
  if (typeof data?.text === 'string') return data.text.trim();
  return '';
}

// Responses API 응답에서 답변 본문과 출처를 꺼냅니다.
// 실제로 본문에 인용된 출처(url_citation)만 씁니다. 검색만 하고 인용하지 않은 페이지는 근거가 아니어서 넣지 않습니다.
function extractResponses(data) {
  const output = data?.output || [];
  const contents = output.filter(o => o.type === 'message').flatMap(o => o.content || []);
  const text = (typeof data?.output_text === 'string' && data.output_text.trim())
    || contents.filter(c => c.type === 'output_text').map(c => c.text || '').join('').trim();
  const sources = contents.filter(c => c.type === 'output_text').flatMap(c => c.annotations || [])
    .filter(a => a?.type === 'url_citation')
    .map(a => a.url_citation || a)
    .filter(a => typeof a.url === 'string')
    .map(a => ({ title: a.title, url: a.url }));
  return { text, sources };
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

// 검색 응답은 JSON 대신 '추천질문: …', '멘토추천: 아니오' 같은 문장으로 오기도 해 필드를 되살립니다. (prompt.js searchFormat)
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
      for (const item of value.match(/\{[^{}]*\}/g) || []) {
        try { result.sources.push(JSON.parse(item)); } catch { /* 형식이 깨진 항목은 버립니다. */ }
      }
    }
  }
  // 한글이 하나도 없는 문단은 모델이 흘린 영어 메모로 보고 뺍니다. (답변은 한국어입니다)
  result.reply = body.join('\n').split(/\n{2,}/).filter(p => /[가-힣]/.test(p) || p.trim().length < 20).join('\n\n').trim();
  return result;
}

// jsonMode면 JSON으로 읽고 context.validate로 검사합니다.
// lenient(상담)는 형식이 어긋나도 원문을 살려 상담이 끊기지 않게 하고, 분석은 FORMAT 오류를 냅니다.
function finish(text, jsonMode, context = {}) {
  if (!text) throw failure('EMPTY', 'AI가 빈 응답을 반환했습니다. 다시 시도하세요.');
  if (!jsonMode) return { text, parsed: null };
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    // JSON 앞뒤에 설명이 붙는 경우가 있어 가장 바깥 객체만 다시 시도합니다.
    const s = text.indexOf('{'), e = text.lastIndexOf('}');
    try { parsed = s > -1 && e > s ? JSON.parse(text.slice(s, e + 1)) : null; } catch { parsed = null; }
  }
  let valid = parsed && (context.validate ? context.validate(parsed) : true);
  if (!valid && context.lenient) {
    parsed = looseParse(text);
    valid = context.validate ? context.validate(parsed) : true;
  }
  if (!valid && !context.lenient) throw failure('FORMAT', 'AI 응답 형식이 올바르지 않습니다.', 502);
  return { text, parsed: valid ? parsed : null };
}

module.exports = { extractText, extractResponses, looseParse, finish };
