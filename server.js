// Vercel이 직접 감지하는 Express 진입점
const express = require('express');
const backend = require('./backend/server');
const app = express();
app.disable('x-powered-by');
app.use(backend);
module.exports = app;
if (require.main === module && !process.env.VERCEL) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '127.0.0.1';
  app.listen(port, host, () => console.log(`ACT: http://${host}:${port}`));
}
