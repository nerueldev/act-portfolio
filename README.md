# ACT · AI Career Tutor

인천대학교 사회과학대학 학생 비교과 프로그램「Social Science Meets AI」 출품작<br>
4인 팀 공동 기획 · 개발 주도

**2.0.0-rc.1** · Node.js 22 · Express + Vanilla JS · 키 없이 `npm ci && npm start`

ACT는 사용자의 경험과 강점을 정리하고, 희망 진로에 맞는 주간 과제와 AI 상담을 제공하는 커리어 튜터입니다. 2.0은 추천받은 과제를 실행하고 메모를 남기면 그 기록이 다음 상담에 이어지는 **성장 기록 루프**를 중심으로 다시 만들었습니다.

```text
정보 입력 → 요약 → 러닝 기록 보고서 → 주간 과제·메모 → AI 상담 → 멘토 연결(프로토타입)
                                         ↑                 │
                                         └─ 최근 기록 반영 ─┘
```

| 시작 화면 | 정보 입력 |
| --- | --- |
| ![ACT 시작 화면](docs/screenshots/01-start.png) | ![정보 입력 화면](docs/screenshots/02-input.png) |

> **공개 범위**: 공개 진입점 `server.js`는 키·환경변수와 관계없이 **오프라인 데모로만** 동작하며 외부 AI·웹 검색·공공 API를 호출하지 않습니다. 실시간 상담 경로는 코드와 모의(`fetch` 가로채기) 테스트로만 검증했고, 2.0 기준 실제 AI 답변 품질은 측정하지 않았습니다.

| 주간 과제와 완료 기준 | 오프라인 평가 기록판 |
| --- | --- |
| ![주간 계획](docs/screenshots/03-plan.png) | ![합성 문항 평가 결과](docs/screenshots/04-evaluation.png) |

## 검증 현황

| 항목 | 결과 | 측정하는 것 |
| --- | --- | --- |
| `npm test` | 단위·통합 테스트 94개 | 라우팅·프롬프트 조립·마감 필터·출처 정리·요청 제한·성장 기록 검증·데모 E2E·공개 서버 외부 호출 0회 |
| `npm run test:browser` | Chrome 테스트 2개 | 예시 3종·직접 입력·탭 격리·새로고침·초기화 (375/390/1440px, 외부 폰트 CSS는 대체) |
| `npm run eval:dry` | 합성 문항 54개 · 실패 0 · 라우팅 100% | 9개 범주 × 6건의 **분기와 응답 형식**. 답변 정확도·검색 품질은 아님 |
| `npm run audit:public` | 통과 기준: 위반 0건 | 추적 중인 `.env`, API 키 패턴, 승인되지 않은 공개 자산, 출품 표기 |

CI(`.github/workflows/ci.yml`)는 Node 22에서 `check → test → test:browser → eval:dry → audit:public`을 `DEMO_MODE=true`로 실행합니다. 1.x 시점의 12문항 실측치는 [CHANGELOG](docs/CHANGELOG.md)에 참고용으로만 남아 있으며 2.0 결과가 아닙니다.

## 핵심 설계

자세한 구조·데이터 흐름·트레이드오프는 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)에 있습니다.

- **모델이 규칙을 어겨도 서버가 막는다**: 요청마다 KST 날짜를 프롬프트에 넣고, 응답의 `■` 추천 항목에서 모집 기간을 다시 읽어 마감 지난 대외활동·인턴은 출처와 함께 제거합니다. 자격증·교육과정은 지우지 않고 "다음 회차 확인 필요"로 바꿉니다 (`backend/services/deadlines.js`).
- **근거 없는 검색 답변은 내보내지 않는다**: 출처는 게이트웨이 인용(`url_citation`)만 쓰고 `http(s)`가 아니거나 자격 증명이 든 URL은 버립니다. 검색이 실패하거나 인용이 남지 않으면 답변 대신 공식 공고 확인 안내를 반환합니다.
- **검색은 필요할 때만**: 공고·활동·자격증·교육처럼 최신성이 필요한 질문만 정규식(`NEEDS_SEARCH`)으로 골라 Responses API `web_search`를 씁니다. 자기소개서 같은 긴 붙여넣기는 첫·마지막 줄만 봅니다.
- **기록은 브라우저 탭에만**: 성장 기록은 `sessionStorage`에 프로필별로 저장하고, 상담 시 최근 과제 6개·메모 4개(2,400자 이내)만 `growthLog`로 보냅니다. 서버는 형식이 어긋난 `growthLog`를 400으로 거절합니다.
- **키 없이 도는 검증**: 실시간 경로의 인용 누락·마감·검색 실패·시간 초과를 `fetch` 모의 응답으로 재현합니다. 유료 평가는 `ALLOW_PAID_EVAL=1`·`DEMO_MODE=false`·키가 모두 있어야만 실행됩니다.

## 빠른 시작

```powershell
npm ci
npm start      # http://127.0.0.1:3000
```

`GET /api/health` 응답:

```json
{ "ok": true, "demoMode": true, "aiGateway": false, "careerApi": false, "webSearch": false, "careerDataIntegrated": false }
```

입력 화면에서 개발·마케팅·진로 탐색 예시를 골라 전체 흐름을 볼 수 있습니다. 로컬 실행 후 `/evaluation.html`에서 54문항 드라이런 결과를 범주별로 확인할 수 있습니다.

| 명령 | 내용 |
| --- | --- |
| `npm run check` | 서버·프론트·스크립트·테스트 JS 문법 검사 |
| `npm test` | 회귀 테스트 (실제 키 불필요) |
| `npm run test:browser` | 설치된 Chrome으로 데모 흐름 검사 |
| `npm run eval:dry` | 54문항 합성 데이터셋 드라이런 (외부 호출·과금 0회) |
| `npm run eval:snapshot` | 평가 화면용 `public/evaluation.json` 재생성 |
| `npm run audit:public` | 공개 전 비밀값·자산·출품 표기 점검 |
| `npm run audit:history` | 현재 브랜치 Git 이력의 과거 인물 이미지 경로 검사 |

## 구조

```text
server.js                       공개 진입점 (backend.locals.demoOnly = true)
backend/server.js               /api/analysis, /api/chat, /api/health, 입력 검증, 진로·검색 분기
backend/config/prompt.js        분석·상담·웹 검색 프롬프트
backend/services/
  demo.js                       오프라인 데모 응답 (외부 호출 없음)
  aiService.js                  FactChat 호출, 타임아웃, 관대한 JSON 파싱
  deadlines.js                  KST 날짜, 마감 항목 제거·변환
  sources.js                    인용 URL 정규화·중복 제거
  careerDataService.js          공공 직무 API (기본 꺼짐) + TTL 캐시
  rateLimit.js                  실시간 모드 IP별 요청 제한
public/                         빌드 없는 정적 프론트엔드 (api·store·growth·plan·chat·pacemaker·app)
eval/dataset-v2.json            합성 평가 문항 54개
scripts/                        평가·스냅샷·공개 점검
tests/                          node --test 회귀 테스트, Chrome 테스트
```

## 한계

- **실시간 AI 품질 미측정**: 2.0 기준 유료 평가를 실행하지 않았습니다. 드라이런의 100%는 데모 서버의 분기·형식 일치율입니다.
- **규칙 기반 분기**: 진로 판별과 검색 여부는 키워드 정규식이라 표현이 벗어나면 잘못 분기할 수 있습니다.
- **마감 필터는 형식 의존**: `■ 유형 | 이름 | … | 모집기간` 형식을 지킨 항목만 날짜를 해석합니다. 인용이 있어도 각 주장의 사실성은 보장하지 않습니다.
- **휘발성 기록**: 탭을 닫으면 성장 기록이 사라지며 기기 간 동기화가 없습니다.
- **인스턴스 단위 상태**: 요청 제한과 공공 API 캐시는 서버리스 인스턴스 메모리에 있어 인스턴스 간에 공유되지 않습니다.
- **프로토타입 기능**: 멘토 예약은 화면만 있고 실제 예약은 접수되지 않습니다. 공공 직무 API는 키 만료로 2026-10-23부터 기본 꺼짐입니다.
- **브라우저 검사 범위**: 자동 검사는 외부 폰트를 대체하므로 실제 글꼴과 시각 디자인은 수동 검토가 필요합니다.

## 버전

첫 버전(2026년 8월)은 React·TypeScript 기반의 6축 역량 진단 프로토타입이었습니다. 2.x는 "지금 무엇을 준비해야 하나"에 답하도록 AI 상담과 실행 기록에 집중해, 정적 프론트엔드 + Express 단일 서버(Vercel 함수 하나)로 단순화했습니다.

## 문서

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): 구조, 요청 흐름, 설계 트레이드오프
- [docs/PROJECT.md](docs/PROJECT.md): 프로젝트 목적과 기능
- [docs/EVALUATION.md](docs/EVALUATION.md): 평가 데이터셋, 루브릭, 실행 조건
- [docs/ROADMAP.md](docs/ROADMAP.md): 베타·RC 릴리스 계획
- [docs/CHANGELOG.md](docs/CHANGELOG.md): 변경 기록

## 라이선스

이 저장소는 포트폴리오 열람용으로 공개합니다. 별도의 오픈소스 라이선스를 부여하지 않으므로 모든 권리는 제작자에게 있습니다. 코드·디자인·문서를 복제·수정·재배포하거나 다른 곳에 쓰려면 먼저 제작자에게 문의해 주세요. 문의: [GitHub @neruel](https://github.com/neruel)
