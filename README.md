# ACT · AI Career Tutor

인천대학교 사회과학대학 학생 비교과 프로그램「Social Science Meets AI」 출품작<br>
4인 팀 프로젝트 · 개발 전담

**[▶ 데모 바로 보기](https://act-2-two.vercel.app)** (오프라인 데모, 키·가입 불필요)

**3.0.0** · Node.js 22 · Express + 빌드 없는 ES 모듈 · 키 없이 `npm ci && npm start`

대학생이 경험과 고민을 적으면 ACT가 기록으로 정리하고, 희망 직무에 맞는 주간 실행 과제를 제안합니다. 실행한 과제와 메모는 다음 AI 상담의 맥락이 됩니다.

![ACT 시작 화면](docs/screenshots/desktop-start.png)

> **공개 범위**: `npm start`(공개 진입점 `server.js`)는 키·환경변수와 관계없이 **오프라인 데모**로만 동작하며 외부 AI·웹 검색·공공 API를 호출하지 않습니다. 화면 상단의 "데모 모드" 배지와 말풍선의 "데모 예시 응답" 표시가 이를 알려 줍니다. 실시간 상담 경로는 코드와 모의 테스트로만 검증했고, 실제 AI 답변 품질은 측정하지 않았습니다.

## 내 역할

팀원 3명은 주로 기획을 맡았고, **개발은 혼자 담당했습니다.**

| 영역 | 한 일 |
| --- | --- |
| 프론트엔드 | 입력 5단계·요약 확인·러닝 기록·주간 계획·AI 상담·멘토 화면 구현, 반응형(375~1440px) |
| API 연동 | FactChat 게이트웨이(Chat Completions·Responses `web_search`) 호출, 시간 초과·재시도·실패 안내, 응답 파싱 |
| 백엔드 파이프라인 | 진로·검색 분기 → 프롬프트 조립 → 호출 → 마감 필터·출처 정리, 입력 검증·요청 제한, 데모/실시간 `mode` 계약 |
| 3.0 리팩터링 | 711줄 `app.js`·전역 IIFE를 ES 모듈로 분리, 181줄 `server.js`를 계층별로 분리, CSS 토큰화 |
| 테스트·검증 | 단위·통합 107개, Chrome E2E, 54문항 평가 데이터셋·드라이런, 공개 점검 스크립트, CI |

## 해결하려는 문제

진로 상담을 받은 학생이 실제로 막히는 지점은 "그래서 이번 주에 뭘 하지?"입니다. 일반 챗봇은 그럴듯한 조언을 주지만 학생이 이미 한 일을 기억하지 못하고, 이미 마감된 공고나 출처 없는 정보를 추천하기도 합니다. ACT는 세 가지에 집중합니다.

1. **내 경험에서 출발**: 전공·학년·경험·고민을 정리한 요약을 학생이 직접 확인·수정한 뒤에 분석합니다.
2. **실행 단위로 쪼개기**: 추천 활동을 이번 주 할 일과 완료 기준으로 바꾸고, 완료하면 다음 단계가 열립니다.
3. **근거 있는 최신 정보**: 공고·활동·자격증 질문에만 웹 검색을 쓰고, 마감이 지난 항목과 인용 없는 답은 서버가 걸러 냅니다.

## 화면

| 정보 입력 | 요약 확인·수정 |
| --- | --- |
| ![정보 입력](docs/screenshots/desktop-input.png) | ![요약 확인](docs/screenshots/desktop-summary.png) |

| 러닝 기록 | 주간 실행 계획 |
| --- | --- |
| ![러닝 기록](docs/screenshots/desktop-result.png) | ![주간 계획](docs/screenshots/desktop-plan.png) |

| AI 상담 | 모바일 상담 |
| --- | --- |
| ![AI 상담](docs/screenshots/desktop-chat.png) | <img src="docs/screenshots/mobile-chat.png" alt="모바일 AI 상담" width="300"> |

모든 화면은 `npm run screenshots`로 데모 서버에서 실제로 캡처한 것입니다(데스크톱 1440px, 모바일 390px). 나머지 화면은 [docs/screenshots](docs/screenshots)에 있습니다.

화면 디자인과 멘토 프로필은 4인 팀이 함께 다듬은 1.x 버전에서 가져와 3.0 모듈 구조 위에 복원했습니다. 러닝 코스 지도, 이야기처럼 읽는 요약 카드, 멘토 카드가 그때의 결과물입니다.

## 주요 기능

- **예시 기록 먼저 보기**: 첫 화면에서 한 번 누르면 아무것도 적지 않고 완성된 러닝 기록과 상담을 볼 수 있습니다. 예시임을 화면에 표시하고, 내 기록을 시작하면 예시는 비워집니다.
- **정보 입력 5단계**: 기본 정보 → 경험·강점 → 고민 → 요약 확인. 개발·마케팅·진로 탐색 예시 프로필로 바로 체험할 수 있습니다.
- **러닝 기록**: 입력한 사실과 AI 해석(분석·강점·추천)을 구분해 표시하고, 추천 활동을 3단계 주간 계획(할 일·완료 기준·근거)으로 바꿉니다.
- **성장 기록 루프**: 과제를 완료하거나 메모를 남기면 최근 기록이 다음 상담에 함께 전달됩니다. 기록은 현재 브라우저 탭에만 저장됩니다.
- **AI 상담**: 말투 3종(든든한 코치·친근한 선배·냉철한 전문가), 추천 질문, 출처 표시, 실패 시 다시 시도. 일정 횟수 대화 후 멘토 연결이 열립니다.
- **멘토(프로토타입)**: 가상 멘토 3명의 프로필과 일정 선택 화면. 이름은 가명이고 사진은 AI 생성 이미지이며, 실제 예약은 접수되지 않는다고 화면에 표시합니다.
- **오프라인 평가 기록판**: `/evaluation.html`에서 합성 문항 54개의 분기·형식 검사 결과를 범주별로 확인합니다.

## 구조

```mermaid
flowchart LR
  subgraph Browser["브라우저 (public/js, ES 모듈)"]
    M[main.js<br/>라우터·모드 배지] --> F[features/*<br/>입력·요약·결과·상담·멘토]
    F --> L[lib/*<br/>format·store·growth·plan·api]
    F --> S[state.js<br/>상태·이벤트·세션 저장]
  end
  L -->|POST /api/analysis, /api/chat| H
  subgraph Server["Express (backend)"]
    H[server.js<br/>라우트] --> V[http/validate.js]
    H --> RT{config/runtime.js<br/>mode}
    RT -->|demo| D[services/demo.js<br/>외부 호출 0]
    RT -->|live| T[services/tutor.js]
    T --> I[intent.js<br/>진로·검색 분기]
    T --> P[prompt.js<br/>buildChatPrompt]
    T --> A[aiService.js<br/>FactChat 호출]
    A --> R[responseParser.js]
    T --> DL[deadlines.js · sources.js<br/>마감·출처 후처리]
  end
```

### 상담 한 번의 흐름 (실시간 모드)

1. **분기**: `intent.js`가 희망 직무로 진로 명확도를, 질문으로 웹 검색 필요 여부를 정규식으로 판단합니다. 자기소개서처럼 긴 붙여넣기는 첫·마지막 줄만 봅니다.
2. **프롬프트**: 진로 유형별 상담 지침 + (검색 시) 사이트 우선순위·출력 형식 + 말투 + 한국 시간 오늘 날짜를 조립합니다.
3. **호출**: 검색이 필요하면 Responses API `web_search`, 아니면 Chat Completions. 시간 초과는 일반 45초·검색 60초입니다.
4. **후처리**: `■ 유형 | 이름 | 기관 | 모집기간 | …` 줄의 모집 기간을 다시 읽어 마감된 대외활동·인턴은 출처와 함께 지우고, 자격증·교육과정은 "다음 회차 확인 필요"로 바꿉니다. 출처는 게이트웨이 인용(`url_citation`)만 `http(s)`로 정규화해 씁니다.
5. **근거 없으면 안내**: 검색이 실패하거나 남은 인용이 없으면 답변 대신 공식 공고 확인 안내를 보냅니다.

자세한 결정과 트레이드오프는 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)에 있습니다.

## 기술 선택

| 선택 | 이유 |
| --- | --- |
| Express 단일 서버 | API 3개(분석·상담·상태)뿐이라 Vercel 함수 하나로 배포. 키는 서버에만 둠 |
| 빌드 없는 ES 모듈 | 설치·번들 없이 정적 배포, 같은 `lib/*` 파일을 Node 테스트가 바로 불러 검증 |
| 정규식 분기 | 분류용 추가 AI 호출 없이 결정적으로 회귀 검사 가능. 검색은 느리고 비싸서 필요할 때만 |
| `sessionStorage` 기록 | 계정·DB 없이 개인화. 탭을 닫으면 사라지는 대신 서버에 개인정보가 남지 않음 |
| `node --test` + playwright-core | 별도 테스트 프레임워크 없이 Node 내장 러너와 설치된 Chrome 사용 |

## 3.0 리팩터링

| 항목 | 2.x (`upgrade/act-2.0.0`) | 3.0.0 |
| --- | --- | --- |
| 가장 큰 프론트 JS | `app.js` 711줄 (화면 전환·입력·요약·결과·성장 기록 혼재) | `features/chat.js` 285줄, 진입점 `main.js` 137줄 |
| 스타일 | `style.css` 737줄 한 파일 | 토큰 + 공통 + 화면별 8개 파일 |
| 모듈 연결 | IIFE 8개 + `window.ACT*` 전역, 스크립트 순서 의존 | `<script type="module">` 하나에서 `import` |
| `backend/server.js` | 181줄 (검증·분기·프롬프트·후처리) | 54줄 (라우팅만). 검증·모드·파이프라인·분기·파싱을 각각 분리 |
| 데모 구분 | 답변 앞 "(데모 응답)" 문자열 | 응답 `mode` 필드 → 배지·말풍선 표시 |
| 테스트 | 단위·통합 96개, Chrome 2개 | 단위·통합 102개, Chrome 2개 |

줄 수는 `wc -l` 기준입니다. 평가 화면(`evaluation.js`·`evaluation.css`)과 공공 API 모듈은 이번에 구조를 바꾸지 않았습니다.

## 검증

| 명령 | 결과 (3.0.0, 로컬) | 측정하는 것 |
| --- | --- | --- |
| `npm run check` | 51개 파일 통과 | 저장소 전체 JS 문법 |
| `npm test` | 107개 통과 | 분기·검증·프롬프트 조립·응답 파싱·마감 필터·출처 정리·요청 제한·성장 기록·데모 E2E·공개 서버 외부 호출 0회 |
| `npm run test:browser` | Chrome 3개 통과 | 예시 3종·직접 입력·예시 기록 보기·탭 격리·새로고침·상담·데모 표시·초기화, 375~1440px 가로 넘침 |
| `npm run eval:dry` | 54문항 · 실패 0 · 라우팅 100% | 9개 범주 × 6건의 **분기와 응답 형식**. 답변 정확도·검색 품질은 아님 |
| `npm run audit:public` | 위반 0건 | 추적 중인 `.env`, API 키 패턴, 승인되지 않은 공개 자산, 출품 표기 |
| `npm audit` | 취약점 0건 | 의존성 |

CI(`.github/workflows/ci.yml`)는 Node 22, `DEMO_MODE=true`에서 위 명령을 실행합니다. 1.x 시점의 12문항 실측치는 [CHANGELOG](docs/CHANGELOG.md)에 참고용으로만 남아 있으며 2.x·3.0 결과가 아닙니다.

## 실행

```powershell
npm ci
npm start      # http://127.0.0.1:3000 (오프라인 데모)
```

입력 화면에서 예시 프로필을 고르면 전체 흐름을 볼 수 있습니다. `GET /api/health`:

```json
{ "ok": true, "mode": "demo", "demoMode": true, "aiGateway": false, "careerApi": false, "webSearch": false, "careerDataIntegrated": false }
```

실시간 모드는 로컬 평가용입니다. `.env.example`을 `.env`로 복사해 `DEMO_MODE=false`와 `FACTCHAT_API_KEY`를 채운 뒤 `npm run start:live`로 실행하며, 유료 호출이 발생합니다. 루프백 주소(`127.0.0.1`)에서만 실행됩니다.

| 명령 | 내용 |
| --- | --- |
| `npm run screenshots` | `docs/screenshots` 재생성 (Chrome 필요) |
| `npm run eval:snapshot` | 평가 화면용 `public/evaluation.json` 재생성 |
| `npm run audit:history` | Git 이력의 과거 인물 이미지 경로 검사 |

## 한계

- **실시간 AI 품질 미측정**: 유료 평가를 실행하지 않았습니다. 드라이런의 100%는 데모 서버의 분기·형식 일치율입니다.
- **규칙 기반 분기**: 진로 판별과 검색 여부는 키워드 정규식이라 표현이 벗어나면 잘못 분기할 수 있습니다.
- **마감 필터는 형식 의존**: 정해진 `■` 형식을 지킨 항목만 날짜를 해석합니다. 인용이 있어도 각 주장의 사실성은 보장하지 않습니다.
- **휘발성 기록**: 탭을 닫으면 성장 기록이 사라지며 기기 간 동기화가 없습니다.
- **인스턴스 단위 상태**: 요청 제한과 공공 API 캐시는 서버 인스턴스 메모리에 있어 인스턴스 간에 공유되지 않습니다.
- **프로토타입 기능**: 멘토 예약은 화면만 있습니다. 공공 직무 API는 키 만료로 기본 꺼짐입니다.
- **데모 응답은 템플릿**: 입력의 직무 유형에 맞춘 예시이며 실제 AI 답변이 아닙니다.

다음 단계는 [docs/ROADMAP.md](docs/ROADMAP.md)에 있습니다.

## 버전

첫 버전(2026년 8월)은 React·TypeScript 기반의 6축 역량 진단 프로토타입이었습니다. 2.x는 "지금 무엇을 준비해야 하나"에 답하도록 AI 상담과 실행 기록에 집중해 정적 프론트엔드 + Express 단일 서버로 단순화했고, 3.0은 그 구조를 모듈 단위로 다시 나누고 화면을 다시 디자인했습니다. 출품 당시 팀과 함께 만든 1.x 기록은 `act-legacy` 저장소에 보관하고 있습니다.

## 문서

- [AGENTS.md](AGENTS.md): 기여·AI 도구용 작업 안내 (구조, 불변 조건, 검증 명령)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): 구조, 요청 흐름, 설계 트레이드오프
- [docs/PROJECT.md](docs/PROJECT.md): 프로젝트 목적과 기능
- [docs/EVALUATION.md](docs/EVALUATION.md): 평가 데이터셋, 루브릭, 실행 조건
- [docs/ROADMAP.md](docs/ROADMAP.md): 현재 상태와 다음 단계
- [docs/CHANGELOG.md](docs/CHANGELOG.md): 변경 기록

## 라이선스

이 저장소는 포트폴리오 열람용으로 공개합니다. 별도의 오픈소스 라이선스를 부여하지 않으므로 모든 권리는 제작자에게 있습니다. 코드·디자인·문서를 복제·수정·재배포하거나 다른 곳에 쓰려면 먼저 제작자에게 문의해 주세요. 문의: [GitHub @nerueldev](https://github.com/nerueldev)
