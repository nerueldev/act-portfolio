# ACT · AI Career Tutor

ACT는 사용자의 경험과 강점을 정리하고, 희망 진로에 맞는 직무 정보와 AI 상담을 제공하는 커리어 튜터 플랫폼입니다.

## 실행 흐름

```text
정보 수집 → AI 분석 리포트 → RECORD → AI Tutor 상담 → 멘토 연결 준비
```

## 실행 방법

```powershell
npm ci
npm start
```

브라우저에서 `http://127.0.0.1:3000`으로 접속합니다.

## 환경변수

`.env.example`을 참고해 로컬 `.env`와 Vercel 환경변수를 설정합니다. 실제 키가 포함된 `.env`는 Git에 커밋하지 않습니다.

주요 변수:

- `FACTCHAT_API_URL`, `FACTCHAT_API_KEY`, `FACTCHAT_MODEL`
- `ONTONG_CAREER_API_URL`, `ONTONG_CAREER_API_KEY`
- `CAREERNET_API_URL`, `CAREERNET_API_KEY`
- `NCS_LEARNING_API_URL`, `NCS_LEARNING_API_KEY`
- `HRDKOREA_NCS_API_URL`, `HRDKOREA_NCS_API_KEY`

웹 검색:

- `WEB_SEARCH` (기본 true): AI 상담에서 FactChat Responses API(`/responses/`)의 `web_search` 도구를 사용합니다. 모델이 지원하지 않거나(`GET /v1/gateway/models/{model}/`의 `pricing.web_search_per_1k`가 null) 검색이 늦으면 일반 응답으로 자동 대체되며, 검색 1회마다 별도 과금됩니다.

타임아웃 관련 변수:

- `API_TIMEOUT_MS` (기본 45000, 상한 50000): FactChat 응답 대기 시간 (웹 검색 실패 시 대체 응답에도 적용)
- `SEARCH_TIMEOUT_MS` (기본 60000, 상한 60000): 웹 검색 응답 대기 시간
- `CAREER_API_TIMEOUT_MS` (기본 7000, 범위 2000~20000): 직무 API 4종 조회 전체 예산 (측정값 약 2.0초)

세 값의 합은 `vercel.json`의 `functions["server.js"].maxDuration`(120초)보다 작아야 합니다. 값을 올릴 때는 `maxDuration`도 함께 확인하세요.

## API 상태

2026-09-22 기준 실제 호출로 응답을 확인한 API:

| API | 상태 | 사용 |
| --- | --- | --- |
| FactChat Cloud Gateway | 정상 | 사용 |
| 커리어넷 직업정보 | 정상 | 사용 |
| NCS 학습모듈 (data.go.kr) | 정상 (간헐적 지연 있음, 1회 재시도 적용) | 사용 |
| 한국산업인력공단 NCS (ODCloud) | 정상 | 사용 |
| 온통청년 정책 | 정상 | 사용 |
| 온통청년 공간 | HTTP 200이지만 목록 전 항목의 필드가 `null` | 호출 안 함 |
| 온통청년 콘텐츠 | 공급자 측 HTTP 500 (HTML 오류 페이지 반환) | 호출 안 함 |

온통청년 공간·콘텐츠는 `backend/services/careerDataService.js`의 `FETCHERS`에서 제외했습니다.
두 API 모두 직무로 결과를 좁힐 검색 파라미터가 없어, 정상화되더라도 필터링 없는 목록이 참고자료에 섞입니다.
공급자 측 복구와 검색 파라미터가 확인되면 다시 추가하세요.

실패한 출처는 예외로 빠지지 않고 응답의 `unavailable` 목록에 기록되어 AI에게 "확보하지 못한 자료"로 전달됩니다.

## 검증

```powershell
npm run check
```

`/api/health`에서 서버와 환경변수 설정 상태를 확인할 수 있습니다.

## 문서

- [project.md](project.md): 프로젝트 목적과 기능 구조
- [changed.md](changed.md): 현재까지 반영된 변경사항
- [todo.md](todo.md): 남은 수정 및 검증 작업
