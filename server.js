'use strict';
// 공개 진입점 (Vercel이 감지하는 Express 앱, npm start).
// 키·환경변수와 관계없이 항상 데모 모드로 동작합니다. 실제 AI 연동은 로컬 전용 scripts/serve-live.js(npm run start:live)로만 엽니다.
const express = require('express');
const backend = require('./backend/server');

backend.locals.demoOnly = true;
const app = express();
app.disable('x-powered-by');
app.use(backend);
module.exports = app;

if (require.main === module && !process.env.VERCEL) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '127.0.0.1';
  app.listen(port, host, () => console.log(`ACT (demo): http://${host}:${port}`));
}
