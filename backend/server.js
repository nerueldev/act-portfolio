'use strict';
// Express 앱: /api 라우팅, 입력 검증, 데모/실시간 분기, 정적 파일 제공.
// 실시간 상담 로직은 services/tutor.js, 데모 응답은 services/demo.js, 모드 판정은 config/runtime.js에 있습니다.
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const express = require('express');
const { isDemo, modeOf, health } = require('./config/runtime');
const { validateRequest } = require('./http/validate');
const { demoResponse } = require('./services/demo');
const tutor = require('./services/tutor');
const { createRateLimiter } = require('./services/rateLimit');
const { isCareerUnclear, needsSearch } = require('./services/intent');

const app = express();
app.disable('x-powered-by');
const limitRequests = createRateLimiter({ windowMs: process.env.RATE_LIMIT_WINDOW_MS, max: process.env.RATE_LIMIT_MAX });

// 한글은 글자당 3바이트라 요약 12000자·대화 기록 6개·질문 2500자를 모두 채우면 64kb를 넘습니다.
app.use(express.json({ limit: '128kb' }));

app.get('/api/health', (req, res) => res.json(health(app)));

// 요청 제한은 실시간 모드(외부 호출·과금)에만 겁니다.
function limitLiveRequests(req, res, next) {
  return isDemo(app) ? next() : limitRequests(req, res, next);
}

for (const kind of ['analysis', 'chat']) {
  app.post('/api/' + kind, limitLiveRequests, async (req, res) => {
    const body = req.body || {};
    const invalid = validateRequest(kind, body);
    if (invalid) return res.status(400).json({ error: invalid });
    const mode = modeOf(app);
    // 모든 응답에 mode를 붙여 화면이 데모 예시와 실제 AI 답변을 구분해 표시하게 합니다.
    if (mode === 'demo') return res.json({ mode, ...demoResponse(kind, body) });
    try {
      const result = kind === 'analysis' ? await tutor.analyze(body) : await tutor.chat(body);
      res.json({ mode, ...result });
    } catch (error) {
      console.error('[ACT]', error.code || error.name);
      res.status(error.status || 502).json({ code: error.code || 'INTERNAL', error: error.code ? error.message : '서버 처리 오류가 발생했습니다.' });
    }
  });
}

app.use('/api', (req, res) => res.status(404).json({ error: '지원하지 않는 API입니다.' }));
// 프로젝트 루트가 아닌 public/만 공개합니다.
app.use(express.static(path.join(__dirname, '../public'), { dotfiles: 'deny' }));
// JSON 파싱 오류·본문 크기 초과
app.use((err, req, res, next) => res.status(err.status === 413 ? 413 : 400).json({ error: '요청 형식 또는 크기를 확인하세요.' }));

// 테스트에서 분기 규칙을 직접 검증할 수 있게 붙여 둡니다. (module.exports는 그대로 app입니다)
app.helpers = { isCareerUnclear, needsSearch };
module.exports = app;
