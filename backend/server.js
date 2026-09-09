const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const express = require('express');
const custom = require('./config/prompt');
const legacy = require('./config/legacyPrompt');
const { generate } = require('./services/aiService');
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));
app.get('/api/health', (req, res) => res.json({ ok: true, demoMode: String(process.env.DEMO_MODE).trim().toLowerCase() === 'true', careerDataIntegrated: false }));
for (const kind of ['analysis', 'chat']) {
  app.post('/api/' + kind, async (req, res) => {
    const body = req.body || {};
    if (typeof body.userText !== 'string' || !body.userText.trim() || body.userText.length > 12000) {
      return res.status(400).json({ error: '입력 텍스트는 1~12000자여야 합니다.' });
    }
    if (String(process.env.DEMO_MODE).trim().toLowerCase() === 'true') return res.status(503).json({ error: '데모 모드: 실제 AI 대신 프로토타입 예시 응답을 사용합니다.' });
    if (!process.env.GEMINI_API_KEY?.trim()) return res.status(503).json({ error: 'Vercel 환경변수 또는 로컬 .env에 GEMINI_API_KEY를 등록하고 재배포/재시작하세요. 모델명은 비워도 자동 탐색됩니다.' });
    const prompt = kind === 'analysis' ? (custom.analysisPrompt || legacy.analysisPrompt) : (custom.chatPrompt || legacy.chatPrompt);
    let text = body.userText;
    if (kind === 'chat') {
      if (!body.summary || typeof body.summary !== 'object' || Array.isArray(body.summary) || !Array.isArray(body.history) || body.history.length > 6 || body.history.some(m => !m || !['user','act'].includes(m.role) || typeof m.text !== 'string')) {
        return res.status(400).json({ error: '상담 요약 또는 대화 형식이 올바르지 않습니다.' });
      }
      // 사용자 데이터는 시스템 지시문과 분리하여 전달합니다.
      text = JSON.stringify({ report: body.summary, history: body.history, question: body.userText });
    }
    try {
      const result = await generate(text, prompt, kind === 'analysis');
      res.json({ text: result });
    } catch (error) {
      console.error('[ACT]', error.code || error.name);
      res.status(error.status || 502).json({ code: error.code || 'INTERNAL', error: error.code ? error.message : '서버 처리 오류가 발생했습니다.' });
    }
  });
}
app.use('/api', (req, res) => res.status(404).json({ error: '지원하지 않는 API입니다.' }));
// 프로젝트 루트가 아닌 frontend만 공개합니다.
app.use(express.static(path.join(__dirname, '../public'), { dotfiles: 'deny' }));
app.use((err, req, res, next) => res.status(err.status === 413 ? 413 : 400).json({ error: '요청 형식 또는 크기를 확인하세요.' }));
module.exports = app;
