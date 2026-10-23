# ACT · AI Career Tutor

ACT는 사용자의 경험과 강점을 정리하고, 희망 진로에 맞는 활동 정보와 AI 상담을 제공하는 커리어 튜터 플랫폼입니다.

```text
정보 수집 → AI 요약 → 러닝 기록 보고서 → AI 튜터 상담 → 멘토 연결
```

## 빠른 시작

```powershell
npm ci
copy .env.example .env   # FACTCHAT_API_KEY 입력
npm start                # http://127.0.0.1:3000
```

| 명령 | 내용 |
| --- | --- |
| `npm start` | 로컬 서버 실행 |
| `npm test` | 상담 요청·프롬프트·화면 회귀 테스트 (실제 키 불필요) |
| `npm run check` | 서버·프론트 JS 문법 검사 |

`GET /api/health`로 서버 상태와 설정을 확인할 수 있습니다.

```json
{ "ok": true, "demoMode": false, "aiGateway": true, "careerApi": false, "webSearch": true, "careerDataIntegrated": false }
```

## 구조

```text
server.js                         Vercel이 감지하는 Express 진입점
backend/
  server.js                       /api/analysis, /api/chat, /api/health 라우트
  config/prompt.js                분석·상담·웹 검색 프롬프트
  services/aiService.js           FactChat 호출 (chat/completions, responses + web_search)
  services/careerDataService.js   공공 직무 API 조회 (CAREER_API=true일 때만)
  services/sources.js             답변 출처 정리·중복 제거
public/                           정적 프론트엔드 (index.html, js/app.js, css/style.css)
tests/chat.test.js                회귀 테스트
```

## AI 상담 동작

1. **진로 판별**: `summary.job`에 직무 키워드가 있으면 명확, "모르겠음·미정" 등만 있으면 불명확으로 보고 프롬프트를 고릅니다.
2. **웹 검색 여부**: 질문이 `NEEDS_SEARCH`(`backend/server.js`)에 걸리면 Responses API의 `web_search` 도구를 씁니다.
   - 대상: 인턴·채용·공고, 대외활동·공모전·서포터즈·기자단, 자격(증), 교육·국비·부트캠프, "추천/찾아/알려줘", "경험 쌓을 곳" 등
   - 제외: 자기소개서·계획 조언처럼 검색이 필요 없는 질문 (검색은 응답을 15~30초 늦추고 별도 과금됩니다)
3. **검색 사이트 우선순위** (`webSearchRules`, `backend/config/prompt.js`)

   | 질문 종류 | 우선 검색 사이트 |
   | --- | --- |
   | 대외활동·공모전·서포터즈 | 링커리어, 캠퍼스픽, 씽굿, 위비티 |
   | 인턴·채용 | 사람인, 잡코리아, 원티드, 링커리어, 기업 공식 채용 페이지 |
   | 자격증 | Q-Net(큐넷), 대한상공회의소 자격평가사업단, 시행기관 공식 사이트 |
   | 교육과정·국비 | 고용24, HRD-Net |

   위 사이트에서 찾지 못한 내용만 실제 후기(블로그·카페·브런치)와 기사로 보완하고, 광고성 글은 배제합니다.
4. **회피 방지**: 활동·자격증 질문에는 실제 이름으로 답하도록 지시합니다. 마감일을 확인하지 못해도 항목은 제시하고 "일정은 공고에서 확인 필요"로 안내합니다. 지어내기 금지는 "존재하지 않는 공고·자격증·링크를 만들지 말 것"으로 범위를 좁혔습니다.
5. **출처**: 본문 속 링크와 인용(url_citation)을 걷어내 답변 아래 출처 목록(최대 5개)으로 모읍니다.

검색이 실패하거나 시간을 넘기면 일반 응답으로 자동 대체됩니다.

## 환경변수

`.env.example`을 참고합니다. 실제 키가 담긴 `.env`는 Git에 커밋하지 않습니다.

| 변수 | 기본값 | 설명 |
| --- | --- | --- |
| `FACTCHAT_API_URL` | `https://factchat-cloud.mindlogic.ai/v1/gateway` | AI 게이트웨이 |
| `FACTCHAT_API_KEY` | (필수) | AI 게이트웨이 키 |
| `FACTCHAT_MODEL` | `gpt-5.6-luna` | 사용 모델 (비우면 요청이 실패합니다) |
| `WEB_SEARCH` | `true` | 상담 웹 검색 사용 여부 |
| `CAREER_API` | `false` | 공공 직무 API 4종 사용 여부 (아래 참고) |
| `API_TIMEOUT_MS` | 45000 (상한 50000) | 일반 AI 응답 대기 |
| `SEARCH_TIMEOUT_MS` | 60000 (상한 60000) | 웹 검색 응답 대기 |
| `CAREER_API_TIMEOUT_MS` | 7000 | 공공 API 전체 조회 예산 |
| `DEMO_MODE` | `false` | `true`면 AI 대신 프로토타입 응답 |

공공 API 키: `ONTONG_CAREER_API_*`, `CAREERNET_API_*`, `NCS_LEARNING_API_*`, `HRDKOREA_NCS_API_*` (`CAREER_API=true`일 때만 사용)

타임아웃 합계(공공 API + 검색 + 대체 응답)는 `vercel.json`의 `maxDuration`(120초)보다 작아야 합니다.

## 공공 직무 API

공공데이터 API 키가 만료되어 2026-10-23부터 기본값을 **끔**(`CAREER_API=false`)으로 바꿨습니다.
켜져 있으면 매 상담마다 최대 7초를 조회에 쓰고도 자료가 없어, AI가 "자료가 없다"며 답을 피하는 원인이 됐습니다.

- 끔: 공공 API를 호출하지 않고, 직무·활동 정보는 웹 검색으로 찾습니다.
- 켬: 커리어넷·NCS 학습모듈·산업인력공단 NCS·온통청년 정책을 조회해 보조 근거로 넣습니다. 조회에 실패한 출처는 `unavailable`로 전달되며, 자료가 비어도 답변을 피하지 않게 지시합니다.

키를 갱신한 뒤 `CAREER_API=true`로 켜세요. 온통청년 공간·콘텐츠 API는 공급자 측 문제(전 필드 `null`, HTTP 500)로 호출하지 않습니다.

## 테스트

`npm test`는 `fetch`를 가로채 FactChat·공공 API 없이 다음을 검증합니다.

- 활동·자격증·인턴 질문이 웹 검색으로 가고, 프롬프트에 직무 사이트 우선순위와 회피 방지 지시가 들어가는지
- 조언 질문은 검색 없이 일반 응답으로 처리되는지
- 회피를 유도하던 금지 문구가 상담 프롬프트에 남아 있지 않은지
- `CAREER_API` 기본값에서 공공 API를 호출하지 않고, 켜면 조회 실패에도 상담이 이어지는지
- 페이스메이커 활동 권유(opt-in)가 화면에서 빠지고 멘토 카드는 유지되는지

## 문서

- [project.md](project.md): 프로젝트 목적과 기능 구조
- [changed.md](changed.md): 변경 기록
- [todo.md](todo.md): 남은 작업
