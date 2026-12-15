'use strict';

function positiveInt(value, fallback) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

function createRateLimiter({ windowMs, max } = {}) {
  const duration = positiveInt(windowMs, 60000);
  const limit = positiveInt(max, 30);
  const counts = new Map();
  let resetAt = 0;

  return function rateLimit(req, res, next) {
    const now = Date.now();
    // 고정 윈도우가 끝나면 재방문하지 않는 IP도 함께 제거합니다.
    if (now >= resetAt) {
      counts.clear();
      resetAt = now + duration;
    }
    const count = counts.get(req.ip) || 0;
    if (count >= limit) {
      return res.status(429).json({ code: 'RATE_LIMIT', error: '요청이 많아요. 잠시 후 다시 시도해주세요.' });
    }
    counts.set(req.ip, count + 1);
    return next();
  };
}

module.exports = { createRateLimiter };
