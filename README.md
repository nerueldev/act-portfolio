# ACT · AI Career Tutor

인천대학교 사회과학대학 학생 비교과 프로그램「Social Science Meets AI」 출품작<br>
4인 팀 공동 기획 · 개발 주도

**버전 2.0.0-beta.3** — Node.js 22에서 `npm ci` 후 `npm start`로 실행합니다. 기본값은 **오프라인 데모 모드**로, 외부 AI·웹 검색·공공 API를 호출하지 않고 예시 상담을 제공합니다. 실시간 모드는 `DEMO_MODE=false`와 `FACTCHAT_API_KEY`를 함께 지정해야만 켜집니다.

> **공개 상태 안내**: 2.0.0-beta.3의 실시간(유료) AI 상담 품질 평가와 공개 릴리스는 **최종 검토 대기 중**입니다. 현재 확인된 것은 오프라인 데모·합성 데이터셋 드라이런·회귀 테스트 결과뿐이며, 1.x 시점의 12문항 측정치는 2.0 결과로 쓰지 않습니다.

ACT는 사용자의 경험과 강점을 정리하고, 희망 진로에 맞는 활동 정보와 AI 상담을 제공하는 커리어 튜터 플랫폼입니다. 2.0에서는 추천받은 과제를 실행하고 메모를 남기면 그 기록이 다음 상담에 이어지는 **성장 기록 루프**를 더했습니다.

```text
정보 수집 → AI 요약 → 러닝 기록 보고서 → 실행 기록(과제·메모) → AI 튜터 상담 → 멘토 연결
                                  ↑                                  │
                                  └──────── 다음 상담에 최근 기록 반영 ─┘
```

| 시작 화면 | 정보 입력 |
| --- | --- |
| ![ACT 시작 화면](docs/screenshots/01-start.png) | ![정보 입력 화면](docs/screenshots/02-input.png) |

## 하이라이트

- **키 없이 바로 체험하는 데모 모드**: 기본값에서 서버가 예시 응답을 만들어, 외부 호출·과금 없이 전체 흐름(입력 → 요약 → 보고서 → 상담 → 멘토)을 볼 수 있습니다. 입력 화면에서 개발·마케팅·진로 탐색 예시를 골라 채울 수 있습니다.
- **성장 기록 개인화**: 완료한 과제와 메모를 브라우저에만 저장하고, 상담 요청 시 최근 기록 일부만 함께 보내 "다음 단계"를 이어서 제안합니다.
- **모델이 규칙을 어겨도 서버가 막는 구조**: 오늘 날짜(KST)를 프롬프트에 넣고, 응답의 모집 기간을 서버에서 다시 읽어 마감 지난 항목과 그 출처를 걸러냅니다. 출처 URL은 `http(s)`만 남기고 자격 증명이 든 주소는 버립니다.
- **필요할 때만 웹 검색**: 인턴·자격증·대외활동처럼 최신 정보가 필요한 질문만 web_search를 쓰고, 질문 종류별로 신뢰할 수 있는 사이트를 우선합니다.
- **운영 안전장치**: 실시간 모드 요청 제한(429), API 404 진단, 공공 API 결과 TTL 캐시, 재시도·시간 예산·대체 응답.
- **키 없이 도는 검증**: `fetch`를 가로챈 회귀 테스트, 54문항 합성 데이터셋 드라이런, 공개 저장소 개인정보·비밀값 점검을 Node 22 CI에서 함께 실행합니다.

## 버전

이 저장소는 ACT의 두 번째 버전입니다. 첫 버전(2026년 8월)은 React·TypeScript로 6축 역량 점수와 방사형 차트를 만드는 진단 중심 프로토타입이었습니다. 2.x는 "지금 무엇을 준비해야 하나"에 답하도록 **AI 상담과 최신 활동 정보 추천**에 집중해 다시 만들었고, 정적 프론트엔드 + Express 서버로 구조를 단순화해 Vercel 한 곳에 배포합니다. 변경 내역은 [docs/CHANGELOG.md](docs/CHANGELOG.md)를 참고하세요.

## 빠른 시작 (오프라인 데모)

키나 `.env` 없이 실행됩니다.

```powershell
npm ci
npm start                # http://127.0.0.1:3000 , DEMO_MODE 기본값 = 데모
```

`GET /api/health`에서 `"demoMode": true`면 데모 모드입니다.

```json
{ "ok": true, "demoMode": true, "aiGateway": false, "careerApi": false, "webSearch": true, "careerDataIntegrated": false }
```

실시간 모드로 전환하려면 `.env.example`을 `.env`로 복사한 뒤 `FACTCHAT_API_KEY`와 `DEMO_MODE=false`를 **둘 다** 지정합니다. 둘 중 하나라도 빠지면 데모로 동작합니다. 실시간 모드에서는 AI 게이트웨이와 웹 검색 비용이 발생합니다.

| 명령 | 내용 |
| --- | --- |
| `npm start` | 로컬 서버 실행 |
| `npm run test:browser` | 설치된 Chrome에서 예시 3종·직접 입력·탭 격리·새로고침·초기화 검사 (외부 폰트 CSS 대체) |
| `npm run audit:history` | 현재 브랜치 이력의 기존 인물 이미지 경로 검사. 발견 시 공개 보류 |
| `npm test` | 상담·마감·데모·E2E·평가·프론트 모듈·성장 기록·품질 회귀 테스트 (실제 키 불필요) |
| `npm run check` | 서버·프론트·스크립트·테스트 JS 문법 검사 |
| `npm run eval:dry` | 54문항 합성 데이터셋 오프라인 드라이런 (외부 호출·과금 0회) |
| `npm run audit:public` | 공개 전 점검: 추적 중인 `.env`·실명 자산·API 키 패턴·승인되지 않은 공개 자산·출품 표기 확인 |

## 구조

```text
server.js                         Vercel이 감지하는 Express 진입점
backend/
  server.js                       /api/analysis, /api/chat, /api/health 라우트, 미지원 /api/* 404(JSON)
  config/prompt.js                분석·상담·웹 검색 프롬프트 (growthLog 반영 규칙 포함)
  services/demo.js                데모 모드 응답 생성 (외부 호출 없음)
  services/rateLimit.js           실시간 모드 요청 제한 (기본 60초당 30회, 초과 시 429)
  services/aiService.js           FactChat 호출 (chat/completions, responses + web_search), 404 진단 로그
  services/careerDataService.js   공공 직무 API 조회 (CAREER_API=true일 때만) + TTL 캐시
  services/sources.js             답변 출처 정리·URL 정규화(http/https만)·중복 제거
  services/deadlines.js           오늘 날짜(KST) 계산, 마감 지난 추천 항목 제거
public/                           정적 프론트엔드 (Vanilla JS 모듈, 빌드 단계 없음)
  js/api.js                       서버 호출과 로컬 폴백
  js/format.js                    문구·목록 가공 유틸
  js/store.js                     상태·화면 가드·예시 입력·세션 저장(sessionStorage)
  js/plan.js                      직무·경험·과제별 주간 계획, 완료 기준, 다음 행동 생성
  js/growth.js                    성장 기록(완료 과제·메모) sessionStorage 저장, 상담 전송용 요약
  js/chat.js                      AI 상담 화면, 추천 질문, 멘토 연결 단계
  js/pacemaker.js                 멘토(페이스메이커) 카드·예약 모달
  js/app.js                       화면 전환과 모듈 연결
  assets/pace1~3.svg              익명화된 멘토 일러스트 (실존 인물 사진 없음)
eval/dataset-v2.json              합성 평가 문항 54개 (2.0.0-beta.1)
scripts/eval-chat.js              상담 평가 (기본 드라이런, 유료 실행은 명시적 승인 필요)
scripts/audit-public.js           공개 저장소 점검
tests/                            회귀 테스트 (node --test)
.github/workflows/ci.yml          Node 22: check → test → test:browser → eval:dry → audit:public (DEMO_MODE=true)
```

## 성장 기록과 데이터 범위

- **세션**: 입력·분석 결과·상담 기록은 탭 단위 `sessionStorage`(`act-session-v1`)에 저장되어 새로고침해도 유지되고, 탭을 닫으면 사라집니다.
- **주간 로드맵**: 다음 구간에서 진행 중인 과제의 추천 근거와 완료 기준을 확인합니다. 체크하면 다음 미완료 과제에 초점이 맞춰집니다. 완료 취소나 메모 삭제 후에는 과거 대화가 화면에 남지만 이후 상담 요청에는 포함되지 않습니다.
- **성장 기록**: 완료한 과제와 메모는 현재 탭의 `sessionStorage`(`act-growth-v2`)에만 저장됩니다. 서버나 데이터베이스에 보관하지 않습니다.
  - 프로필(별명·희망 직무·전공·학년) 단위로 나눠 저장합니다. 이전 베타의 공유 기록은 자동으로 읽지 않습니다. 메뉴의 기록 초기화로 이전 버전의 저장 데이터도 지울 수 있습니다. 메모는 최근 10개, 개당 200자까지입니다.
  - 상담 요청 시 최근 완료 과제 최대 6개와 메모 최대 4개를 최신순으로 골라, 항목 10개·각 240자·JSON 문자열 길이 2,400자 안에서 `growthLog`로 보냅니다. 서버는 형식이 어긋난 `growthLog`를 거절합니다.
  - 데모 모드에서는 가장 최근 기록을 이어받는 예시 답변을, 실시간 모드에서는 "완료하지 않은 일을 완료했다고 지어내지 말 것" 규칙과 함께 프롬프트에 넣습니다.
- **초기화**
  - 기록 화면의 삭제 버튼: 현재 프로필의 성장 기록만 지웁니다.
  - 세션 초기화 버튼: 입력·분석·상담 기록과 **모든 프로필의 성장 기록**을 확인 후 지웁니다.
  - 저장소를 쓸 수 없는 환경에서는 메모리에만 두고 새로고침 시 사라집니다.

## AI 상담 동작

1. **진로 판별**: `summary.job`에 직무 키워드가 있으면 명확, "모르겠음·미정" 등만 있으면 불명확으로 보고 프롬프트를 고릅니다.
2. **웹 검색 여부**: 질문이 `NEEDS_SEARCH`(`backend/server.js`)에 걸리면 Responses API의 `web_search` 도구를 씁니다. 긴 붙여넣기는 첫 줄·마지막 줄의 요청 문장만 봅니다.
   - 대상: 인턴·채용·공고, 대외활동·공모전·서포터즈·기자단, 자격(증), 교육·국비·부트캠프, "추천/찾아/알려줘", "경험 쌓을 곳" 등
   - 제외: 자기소개서·계획 조언처럼 검색이 필요 없는 질문 (검색은 응답을 늦추고 별도 과금됩니다)
3. **검색 사이트 우선순위** (`webSearchRules`, `backend/config/prompt.js`)

   | 질문 종류 | 우선 검색 사이트 |
   | --- | --- |
   | 대외활동·공모전·서포터즈 | 링커리어, 캠퍼스픽, 씽굿, 위비티 |
   | 인턴·채용 | 사람인, 잡코리아, 원티드, 링커리어, 기업 공식 채용 페이지 |
   | 자격증 | Q-Net(큐넷), 대한상공회의소 자격평가사업단, 시행기관 공식 사이트 |
   | 교육과정·국비 | 고용24, HRD-Net |

   위 사이트에서 찾지 못한 내용만 실제 후기와 기사로 보완하고, 광고성 글은 배제합니다.
4. **회피 방지**: 활동·자격증 질문에는 실제 이름으로 답하도록 지시합니다. 마감일을 확인하지 못해도 항목은 제시하고 "일정은 공고에서 확인 필요"로 안내합니다. 지어내기 금지는 "존재하지 않는 공고·자격증·링크를 만들지 말 것"으로 범위를 좁혔습니다.
5. **오늘 날짜 전달**: 서버가 요청마다 한국 날짜를 계산해 `[오늘 날짜] YYYY-MM-DD`로 프롬프트에 넣습니다. (Vercel 서버 시각은 UTC라 `Asia/Seoul`로 변환합니다)
6. **추천 항목 형식** (`ITEM_FORMAT`): 인턴·대외활동·공모전·자격증·교육과정은 항목마다 한 줄로 받습니다.
   ```text
   ■ 유형 | 이름 | 주최·시행기관 | 모집기간 YYYY-MM-DD ~ YYYY-MM-DD | 지원 대상 | 이 사용자에게 맞는 이유
   ```
7. **마감 지난 항목 처리** (`backend/services/deadlines.js`)

   | 유형 | 마감이 지났을 때 |
   | --- | --- |
   | 대외활동 · 공모전 · 인턴·채용 | 항목과 그 출처를 지움 |
   | 자격증 · 교육과정 | 지우지 않고 "다음 회차(기수) 공고에서 확인 필요"로 바꾸고 회차 표기를 뗌 |

8. **출처**: 본문 속 링크와 인용(url_citation)을 걷어내 답변 아래 출처 목록(최대 5개)으로 모읍니다. `http`/`https`가 아니거나 사용자 정보가 든 URL은 버립니다.

검색이 실패하거나 시간을 넘기면 일반 응답으로 자동 대체됩니다.

## 환경변수

`.env.example`을 참고합니다. 실제 키가 담긴 `.env`는 Git에 커밋하지 않습니다.

| 변수 | 기본값 | 설명 |
| --- | --- | --- |
| `DEMO_MODE` | `true` | `false`이고 `FACTCHAT_API_KEY`가 있을 때만 실시간 모드 |
| `FACTCHAT_API_URL` | `https://factchat-cloud.mindlogic.ai/v1/gateway` | AI 게이트웨이 |
| `FACTCHAT_API_KEY` | (실시간 모드 필수) | AI 게이트웨이 키 |
| `FACTCHAT_MODEL` | `gpt-5.6-luna` | 사용 모델 (게이트웨이 404 시 서버 로그에 경로·모델 진단 출력) |
| `WEB_SEARCH` | `true` | 상담 웹 검색 사용 여부 |
| `CAREER_API` | `false` | 공공 직무 API 4종 사용 여부 |
| `CAREER_CACHE_TTL_MS` | 600000 | 공공 API 결과 캐시 유지 시간 (`0`이면 끔, 인스턴스별 최대 50건) |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` | 60000 / 30 | 실시간 모드 요청 제한 |
| `API_TIMEOUT_MS` | 45000 (상한 50000) | 일반 AI 응답 대기 |
| `SEARCH_TIMEOUT_MS` | 60000 (상한 60000) | 웹 검색 응답 대기 |
| `CAREER_API_TIMEOUT_MS` | 7000 | 공공 API 전체 조회 예산 |

공공 API 키: `ONTONG_CAREER_API_*`, `CAREERNET_API_*`, `NCS_LEARNING_API_*`, `HRDKOREA_NCS_API_*` (`CAREER_API=true`일 때만 사용)

타임아웃 합계(공공 API + 검색 + 대체 응답)는 `vercel.json`의 `maxDuration`(120초)보다 작아야 합니다.

## 공공 직무 API

공공데이터 API 키가 만료되어 2026-10-23부터 기본값을 **끔**(`CAREER_API=false`)으로 바꿨습니다. 끄면 직무·활동 정보는 웹 검색으로 찾고, 켜면 커리어넷·NCS 학습모듈·산업인력공단 NCS·온통청년 정책을 조회해 보조 근거로 넣습니다. 조회에 실패한 출처는 `unavailable`로 전달되며 캐시하지 않습니다. 온통청년 공간·콘텐츠 API는 공급자 측 문제로 호출하지 않습니다.

## 테스트와 평가

- `npm test`: `fetch`를 가로채 FactChat·공공 API 없이 상담 라우팅·프롬프트·마감 필터·데모 응답·요청 제한·404·성장 기록·프론트 모듈·URL 정리·캐시를 검증하고, 데모 서버로 E2E 흐름을 확인합니다.
- `npm run eval:dry`: `eval/dataset-v2.json`의 합성 문항 54개(9개 범주 × 6건, 실명·개인정보·실제 상담 기록 없음)를 데모 서버에 보내 응답 형식과 라우팅(진로 판별·검색 여부) 일치율을 봅니다. 회귀 기준은 실패 0건, 라우팅 100%입니다. 외부 호출과 과금은 없으며, **모델 답변의 사실성이나 실제 검색 품질을 측정하는 값은 아닙니다.**
- `npm run audit:public`: 공개 전에 비밀값·실명 자산·승인되지 않은 공개 파일을 점검합니다.
- **실시간 유료 평가**: 2.0.0-beta.3 기준으로 아직 실행하지 않았으며 최종 검토 후 별도 승인으로 진행합니다. 실행 조건·채점 루브릭·수동 표본은 [docs/EVALUATION.md](docs/EVALUATION.md)에 있습니다.

1.x 시점(2026-10-23)의 12문항 측정 기록은 [docs/CHANGELOG.md](docs/CHANGELOG.md)에 참고용으로만 남아 있으며 2.0 결과가 아닙니다.

## 문서

- [docs/PROJECT.md](docs/PROJECT.md): 프로젝트 목적과 기능 구조
- [docs/EVALUATION.md](docs/EVALUATION.md): 2.0 평가 데이터셋과 실행 방법
- [docs/CHANGELOG.md](docs/CHANGELOG.md): 변경 기록
- [docs/TODO.md](docs/TODO.md): 남은 작업

## 라이선스

이 저장소는 포트폴리오 열람용으로 공개합니다. 별도의 오픈소스 라이선스를 부여하지 않으므로 모든 권리는 제작자에게 있습니다. 코드·디자인·문서를 복제·수정·재배포하거나 다른 곳에 쓰려면 먼저 제작자에게 문의해 주세요. 문의: [GitHub @neruel](https://github.com/neruel)
