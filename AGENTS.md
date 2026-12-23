# AGENTS.md — ACT 작업 안내

대학생 AI 커리어 상담 웹앱. Node ≥22.12, Express 4, 빌드 없는 정적 프론트엔드(ES 모듈). 문서·UI·커밋 메시지는 한국어.

## 실행·검증

```bash
npm ci
npm start              # 오프라인 데모 (http://127.0.0.1:3000). 키가 있어도 외부 호출 0회
npm run start:live     # 로컬 전용 실시간 모드. .env에 DEMO_MODE=false + FACTCHAT_API_KEY 필요, 유료 호출 발생
npm run check          # 모든 JS 문법 검사 (빌드 대체)
npm test               # 단위·통합·데모 E2E (키 불필요)
npm run test:browser   # 설치된 Chrome으로 전체 흐름 (playwright-core, channel 'chrome')
npm run eval:dry       # 54문항 라우팅·형식 드라이런 (외부 호출 0)
npm run audit:public   # 비밀값·승인되지 않은 자산·출품 표기 점검
npm run screenshots    # docs/screenshots 재생성 (Chrome 필요)
```

변경 후 최소 `npm run check && npm test`. UI를 바꿨다면 `npm run test:browser`도.

## 기능별 진입 파일

| 기능 | 서버 | 프론트 |
| --- | --- | --- |
| 라우트·모드 분기 | `backend/server.js`, `backend/config/runtime.js` | `public/js/main.js`(라우터·모드 배지) |
| 입력 검증 | `backend/http/validate.js` | `public/js/features/intake.js` |
| 요약·리포트 | `backend/services/tutor.js#analyze` | `features/analysis.js`, `features/summary.js`, `features/result.js` |
| 상담 파이프라인 | `backend/services/tutor.js#chat` | `features/chat.js` |
| 진로·검색 분기 | `backend/services/intent.js` | — |
| 프롬프트 | `backend/config/prompt.js` (`buildChatPrompt`) | — |
| AI 호출·파싱 | `backend/services/aiService.js`, `responseParser.js` | `lib/api.js` |
| 마감 필터·출처 | `backend/services/deadlines.js`, `sources.js` | `lib/format.js#sourceList` |
| 데모 응답 | `backend/services/demo.js` | — |
| 주간 계획·성장 기록 | — | `lib/plan.js`, `lib/growth.js` |
| 멘토(프로토타입) | — | `features/mentor.js` |
| 평가 화면 | `scripts/eval-*.js`, `eval/dataset-v2.json` | `public/evaluation.html`, `public/js/evaluation.js` |

스타일: `public/css/tokens.css`(색·간격·글꼴 변수) → `base.css` → `shell.css` → 화면별 CSS. 새 색·크기는 토큰으로.

## 불변 조건 (테스트가 지킴)

- 공개 진입점 `server.js`는 `app.locals.demoOnly = true`. 이 값을 환경변수로 바꾸게 만들지 말 것.
- 모든 `/api/*` 응답에 `mode: 'demo' | 'live'`. 프론트는 이 값으로 데모 표시를 단다. 데모 응답을 실제 AI처럼 보이게 하지 말 것.
- 상담 응답 형태 `{ mode, text, suggestions, mentor, sources, searchStatus? }`, 분석 응답 `{ mode, text }`(text는 `{summary}` 또는 `{report}` JSON).
- 출처는 게이트웨이 `url_citation`만, `http(s)`만, 자격 증명 포함 URL 제거. 인용 0건·검색 실패면 답변 대신 공식 공고 확인 안내.
- 마감 지난 `■` 항목은 출처와 함께 제거(KST 기준). 프롬프트에는 항상 오늘 날짜.
- 입력 한도는 `validate.js`의 `LIMITS`와 프론트가 같아야 한다.
- 사용자 기록은 브라우저 `sessionStorage`(`act-session-v1`, `act-growth-v2`)에만. 서버 저장 금지.
- `eval/dataset-v2.json` 고정 문항과 기존 테스트 기준을 낮추지 말 것.

## 탐색하지 않아도 되는 곳

`node_modules/`, `docs/screenshots/`(생성물), `public/evaluation.json`(`npm run eval:snapshot` 생성물), `package-lock.json`, `public/assets/`(이미지).

## 보안·개인정보

- `.env`는 커밋 금지(`.gitignore`). 예시는 `.env.example`만. 키를 로그·응답·클라이언트로 보내지 말 것.
- 실존 인물 사진·실명 자산 추가 금지. 멘토는 팀이 만든 가상 인물 3명(가명, AI 생성 이미지)만 쓰고, `audit:public`이 허용한 파일의 이름과 내용을 함께 검사합니다. 멘토 화면의 가상 인물 안내를 지우지 말 것.
- 유료 AI 호출은 `start:live`와 `ALLOW_PAID_EVAL=1` 평가에서만. 테스트는 `fetch`를 모의로 가로챈다.
