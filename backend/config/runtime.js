'use strict';
// 실행 모드 판정. ACT는 두 모드로만 동작합니다.
//   demo : 외부 호출 0회. backend/services/demo.js가 입력에 맞춘 예시 응답을 만듭니다. (공개 진입점 server.js는 항상 demo)
//   live : FactChat AI 게이트웨이(+선택: 웹 검색·공공 API) 호출. DEMO_MODE=false와 FACTCHAT_API_KEY가 모두 있어야 합니다.
const { webSearchEnabled } = require('../services/aiService');
const { careerApiEnabled } = require('../services/careerDataService');

const CAREER_KEYS = ['ONTONG_CAREER_API_KEY', 'CAREERNET_API_KEY', 'NCS_LEARNING_API_KEY', 'HRDKOREA_NCS_API_KEY'];
const hasEnv = key => Boolean(process.env[key]?.trim());

// app.locals.demoOnly는 진입점(server.js)이 코드로 고정합니다. 환경변수 실수로 공개 배포가 live가 되지 않게 합니다.
function isDemo(app) {
  return app.locals.demoOnly === true ||
    String(process.env.DEMO_MODE).trim().toLowerCase() !== 'false' ||
    !hasEnv('FACTCHAT_API_KEY');
}

function modeOf(app) {
  return isDemo(app) ? 'demo' : 'live';
}

function health(app) {
  const live = !isDemo(app);
  return {
    ok: true,
    mode: modeOf(app),
    demoMode: !live,
    aiGateway: live,
    careerApi: live && careerApiEnabled(),
    webSearch: live && webSearchEnabled(),
    careerDataIntegrated: live && CAREER_KEYS.every(hasEnv)
  };
}

module.exports = { isDemo, modeOf, health };
