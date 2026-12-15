'use strict';
// 실시간 모드 로컬 실행 (npm run start:live). 공개 진입점 server.js는 항상 데모이므로, 실제 AI 연동은 이 스크립트로만 엽니다.
// - .env에 DEMO_MODE=false와 FACTCHAT_API_KEY·FACTCHAT_MODEL이 있어야 합니다. (유료 호출이 발생합니다)
// - 루프백 주소(127.0.0.1 / ::1 / localhost)에만 바인딩합니다. 외부에 공개하는 배포 용도가 아닙니다.
const app = require('../backend/server');
const { modeOf } = require('../backend/config/runtime');

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT) || 3000;

if (!['127.0.0.1', '::1', 'localhost'].includes(host)) {
  console.error(`[ACT] 실시간 모드는 로컬 주소에서만 실행합니다. HOST=${host}`);
  process.exit(1);
}
if (modeOf(app) !== 'live') {
  console.error('[ACT] 실시간 모드 조건이 맞지 않습니다. .env에 DEMO_MODE=false와 FACTCHAT_API_KEY를 설정하세요.');
  process.exit(1);
}
app.listen(port, host, () => console.log(`ACT (live): http://${host}:${port}`));
