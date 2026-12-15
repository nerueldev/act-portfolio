'use strict';
// /api 요청 본문 검증. 형식이 어긋나면 사용자에게 보여줄 오류 문구를, 정상이면 null을 돌려줍니다.
// 한도는 프론트(public/js)와 맞춰져 있습니다: 질문 2500자, 대화 기록 6개, 성장 기록 10개(2400자).

const LIMITS = Object.freeze({
  userText: 12000, // 분석 단계 입력(호칭~고민 전체)
  question: 2500,
  summaryJson: 12000,
  historyItems: 6,
  historyText: 4000,
  growthItems: 10,
  growthJson: 2400,
  growthTitle: 240
});

const isPlainObject = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

function invalidGrowthLog(log) {
  if (log === undefined) return false;
  if (!Array.isArray(log) || log.length > LIMITS.growthItems || JSON.stringify(log).length > LIMITS.growthJson) return true;
  return log.some(item =>
    !isPlainObject(item) || !['task', 'note'].includes(item.kind) || typeof item.title !== 'string' ||
    !item.title.trim() || item.title.length > LIMITS.growthTitle ||
    Object.keys(item).some(key => !['kind', 'title', 'date'].includes(key)) ||
    (item.date !== undefined && (typeof item.date !== 'string' || item.date.length > 35 ||
      !Number.isFinite(Date.parse(item.date)))));
}

function invalidHistory(history) {
  if (!Array.isArray(history) || history.length > LIMITS.historyItems) return true;
  return history.some(m => !isPlainObject(m) || !['user', 'act'].includes(m.role) ||
    typeof m.text !== 'string' || m.text.length > LIMITS.historyText);
}

function validateRequest(kind, body) {
  if (typeof body.userText !== 'string' || !body.userText.trim() || body.userText.length > LIMITS.userText) {
    return '입력 텍스트는 1~12000자여야 합니다.';
  }
  if (kind !== 'chat') return null;
  const invalid = !isPlainObject(body.summary) || JSON.stringify(body.summary).length > LIMITS.summaryJson ||
    body.userText.length > LIMITS.question || invalidGrowthLog(body.growthLog) || invalidHistory(body.history);
  return invalid ? '상담 요약 또는 대화 형식이 올바르지 않습니다.' : null;
}

module.exports = { LIMITS, validateRequest };
