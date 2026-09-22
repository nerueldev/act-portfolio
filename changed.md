# 변경 기록

## 현재 반영된 변경사항

- FactChat Gateway를 `https://factchat-cloud.mindlogic.ai/v1/gateway/chat/completions`로 연결했습니다.
- FactChat은 OpenAI 호환 `chat/completions` 요청과 응답을 사용합니다.
- FactChat 모델은 `gpt-5.6-luna`로 설정했습니다.
- 온통청년 정책·청년공간·콘텐츠 API를 연결했습니다.
- 커리어넷 API를 연결했습니다.
- NCS 학습모듈 API를 연결했습니다.
- 한국산업인력공단 국가직무능력표준 API를 ODCloud Swagger의 operation으로 연결했습니다.
- API 키는 `.env`에서 읽고, `.env`와 `api.txt`는 Git 추적 대상에서 제외했습니다.
- API별 응답 실패가 전체 상담을 중단하지 않도록 부분 실패를 허용했습니다.
- AI 분석 프롬프트를 기록 정리·진로 불명확 상담·진로 명확 상담으로 분리했습니다.
- RECORD에서 NOW·GAP·ROADMAP·DESTINATION 구조를 제거했습니다.
- 경험·강점·분석·해온 활동·피드백을 하나의 기록 영역으로 통합했습니다.
- 희망 진로 기반 참고 활동 추천 영역을 추가했습니다.
- AI Tutor 초기 문구와 고정 추천 질문을 변경했습니다.
- AI 응답 기반 동적 추천 질문과 조건부 멘토 연결 버튼을 추가했습니다.
- 사용자 정보 수집 화면의 내용은 유지하고 모바일 좌우 여백만 조정했습니다.
- PowerShell 사용자 프로필에 UTF-8 입출력 설정을 추가했습니다.
- 사용자가 요청한 `api.txt`와 `산업인력공단.png`를 삭제했습니다.

## 2026-09-22 보완 (수정요청 대비 점검 후 반영)

직무 데이터 조회 (`backend/services/careerDataService.js` 전면 재작성)

- 검색 파라미터를 API별 실제 스펙에 맞게 교정했습니다.
  - 커리어넷: `gubun=job_dic_list` + `searchJobNm`
  - 한국산업인력공단: ODCloud `cond[명칭::LIKE]`
  - 온통청년 정책: `plcyNm`
  - NCS 학습모듈: 필수 파라미터 `ncsLclasCd`(직무→대분류 코드 매핑) + `modulNm`, 0건이면 키워드를 빼고 1회 재조회
- 호출 전체에 공유 마감시각(`CAREER_API_TIMEOUT_MS`, 기본 7초)을 두어 총 소요시간을 고정했습니다. 이전에는 출처×검색어마다 개별 타임아웃이 걸려 최대 24초까지 늘어날 수 있었습니다.
- 네트워크 오류에 한해 1회 재시도하고, 타임아웃·HTML 오류 페이지·JSON 파싱 실패를 구분해 사유를 남깁니다.
- 실패한 출처는 응답의 `unavailable`에 기록해 AI가 "자료 없음"을 인지하도록 했습니다.

AI 호출 (`backend/services/aiService.js`)

- 참고자료를 문자 단위로 자르면 JSON이 깨지므로, 항목 단위로 줄여 예산(20KB)에 맞춥니다. 모든 출처가 최소 1건은 남습니다. (기존: 46,404자 → 현재: 491~1,590자, 잘림 없음)
- `API_TIMEOUT_MS` 상한을 50초로 두어 직무 조회 시간까지 더해도 `maxDuration` 60초를 넘지 않게 했습니다.
- JSON 응답에 스키마 검증(`validate`)을 적용하고, 상담은 `lenient` 모드로 형식이 어긋나도 원문을 살립니다.

상담 응답 구조화 (`backend/config/prompt.js`, `backend/server.js`, `public/js/api.js`, `public/js/app.js`)

- `[추천질문: ...]`·`[멘토연결: ...]` 마커 파싱을 제거하고 `{ text, suggestions, mentor }` JSON으로 전환했습니다.
- 진로 명확 여부 판정에 직무 키워드 검사를 추가해 "아직 모르겠지만 마케팅 쪽"을 명확한 진로로 처리합니다.
- 멘토 연결 버튼이 한 번 노출되면 계속 남던 문제를 고쳐, `mentor=false`면 다시 숨깁니다.
- 로컬 폴백 응답도 서버와 동일한 `{ text, suggestions, mentor }` 형태로 통일했습니다. 이전에는 폴백 문자열의 마커가 화면에 그대로 노출됐습니다.

화면 (`public/index.html`, `public/css/style.css`, `public/js/app.js`)

- 추천 질문을 채팅 바 위 고정 위치에서 AI 답변 바로 아래(채팅 흐름 안)로 옮겼습니다.
- 채팅 바가 앰비언트 배경 위에 단색 슬래브로 덮여 "오려붙인" 느낌이 나던 문제를 위로 사라지는 블러 레이어 + 글래스 입력창으로 교체했습니다.
- RECOMMENDATION 카드를 실행계획 목록에서 줄글 문단으로 바꾸고, 하단에 `*` 각주를 추가했습니다.
- 삭제된 GAP/ROADMAP 기준의 안내 문구(`rmap-hint`, `recLead`)를 현재 구조에 맞게 고쳤습니다.
- 더미 HRD 로드맵 데이터를 제거했습니다. 이 값이 상담 요청에 섞여 들어가고 있었습니다.

정리

- 구 프로토타입 프롬프트(`backend/config/legacyPrompt.js`)를 삭제했습니다. 도달 불가능한 코드였고, 내용이 이번에 제거한 GAP·마일스톤·SMART 로드맵을 다시 생성하는 형식이었습니다.
- `vercel.json`에 `functions["server.js"].maxDuration = 60`을 추가했습니다.

## 2026-09-23 보완 (UI 고정 레이아웃·데이터 정합성)

데이터 정합성 (`public/js/app.js`)

- 모든 사용자에게 같은 문장이 나오던 하드코딩 값을 제거했습니다.
  - `strengthLine`("맡은 일을 끝까지 끌고 가는 힘")·`reason`(고정 문단)·`courses`를 삭제했습니다.
  - 분석 프롬프트가 두 필드를 반환하지 않아, 입력 내용과 무관하게 항상 상수가 쓰이고 있었습니다. `reason`은 `summary`에 담겨 상담 API로도 전달돼 AI 분석 결과처럼 재사용됐습니다.
  - 요약 STRENGTH 카드는 AI가 뽑은 `strengths[0]`이 있을 때만 강점 문장을 덧붙입니다.
  - 로컬 폴백은 강점을 만들어내지 않고(`strengths: []`), `analysis`에 AI 분석을 받지 못했다고 명시합니다.
- 폴백 로그 문구를 실제 사용 중인 게이트웨이에 맞게 고쳤습니다. (`Gemini 오류` → `AI 분석 오류`)

AI 상담 화면 고정 (`public/index.html`, `public/css/style.css`, `public/js/app.js`)

- 진행바·제목·멘토 연결 배너·이전 걸음 버튼·입력창을 화면에 고정하고, 대화 내용만 안쪽에서 스크롤합니다.
  - 이전에는 문서 전체가 스크롤돼 입력창이 따라 올라가고, `.flow-nav`가 `sticky` 입력창 뒤로 숨었습니다.
  - `.flow-nav`를 입력창 위로 옮겼습니다.
- 헤더(고정)와 안내 배너 높이를 `--chrome-h` CSS 변수로 측정해 `100dvh`에서 뺍니다. (`ResizeObserver`, 배너 줄바꿈 대응)
  - 이 보정으로 모든 `.flow` 화면에 있던 강제 여분 스크롤(약 105px)도 사라졌습니다.
- 대화 추가 시 `scrollIntoView` 대신 대화 목록만 스크롤합니다. 고정한 화면이 함께 움직이던 문제를 막습니다.
- 화면 높이가 520px 이하이면(가로 모드 등) 고정 영역만으로 높이가 차므로 기존 문서 스크롤 방식으로 되돌립니다.

페이스메이커 모달 고정 (`public/index.html`, `public/css/style.css`)

- 프로필(`.mc-top`)과 예약 버튼·닫기(`.modal-nav`)를 카드에 고정하고, 상세·예약 슬롯(`.mc-body`)만 스크롤합니다. 이전에는 카드 전체가 스크롤돼 예약 버튼이 화면 밖으로 밀렸습니다.
- `max-height`를 `88vh`에서 `88dvh`로 바꿔 모바일 주소창 높이 변화에 대응합니다.
- 페이스메이커 화면 자체는 요청대로 보류 상태를 유지했습니다.

온통청년 공간·콘텐츠 호출 비활성화 (`backend/services/careerDataService.js`, `.env.example`, `README.md`)

- 공간(HTTP 200이지만 전 필드 `null`)과 콘텐츠(공급자 HTTP 500)를 `FETCHERS`에서 제외하고 사유를 주석으로 남겼습니다.
- 두 API 모두 직무로 좁힐 검색 파라미터가 없어 정상화돼도 필터링 없는 목록이 섞입니다.
- 직무 조회 시간이 3,396ms → 2,029ms로 줄고 `unavailable`이 비었습니다.

문구·죽은 코드 정리

- 상단 안내 배너를 현재 상태에 맞게 고쳤습니다. 직무 데이터는 연동됐고 점수 표시는 제거됐습니다.
- 예약 확정 안내가 사실과 달라(예약 서버 없음) 프로토타입임을 명시하도록 바꿨습니다.
- 사용하지 않는 CSS(GAP 차트·로드맵 단계·목표 카드)와 `softenReason()`을 삭제했습니다.

## 검증

- `npm run check` 통과
- FactChat 최소 요청 성공
- 커리어넷 응답 성공
- NCS 학습모듈 응답 성공
- 산업인력공단 NCS 응답 성공
- 온통청년 정책·공간 응답 성공
- 온통청년 콘텐츠는 공급자 HTTP 500 확인
- 홈 페이지 HTTP 200 및 `/api/health` 응답 확인

2026-09-22 실제 호출 검증

- `/api/analysis` HTTP 200 (5.8초). `summary` 12개 필드 반환, `recommendationText` 줄글 생성 확인, `gaps`/`milestones`/`roadmap`/`courses` 미생성 확인
- `/api/chat` 진로 명확 경로 HTTP 200 (16.1초). `mentor=false`, 추천 질문 3개, 커리어넷·NCS 출처 인용 확인, 자격증 요건은 "확인되지 않는다"고 응답 (환각 없음)
- `/api/chat` 진로 불명확 경로 HTTP 200 (10.4초). 탐색형 질문과 추천 질문 3개 확인
- `/api/chat` 심층 질문 HTTP 200 (18.6초). `mentor=true` 및 멘토 연결 권유 확인
- 세 경로 모두 응답 본문에 `[추천질문:`·`[멘토연결:` 마커 없음
- 직무 데이터 조회 소요시간 445ms~7,007ms (마케팅 기획자·백엔드 개발자·간호사·HRD 담당자)

2026-09-23 실제 호출·화면 검증

- `npm run check` 통과
- 직무 데이터 4종 조회 2,029ms, 정책 3건 / 커리어넷 1건 / NCS 5건 / 산업인력공단 5건, `unavailable` 비어 있음
- `/api/analysis` HTTP 200 (12.8초). `strengths`가 입력 내용 기반으로 생성되고 `strengthLine`·`reason`·`courses`·`gaps`·`milestones`·`roadmap` 미생성 확인
- `/api/chat` 진로 명확 HTTP 200 (13.8초, `mentor=false`) / 심층 질문 HTTP 200 (16.8초, `mentor=true`) / 진로 불명확 HTTP 200 (6.2초). 세 경로 모두 추천 질문 3개, 레거시 마커 없음
- 헤드리스 Chrome 390×844 모바일 뷰포트 실측
  - AI 상담: `document.scrollHeight - innerHeight = 0` (문서 스크롤 없음), 대화 12건 추가 후에도 대화 영역만 1,072px 스크롤, 입력창 하단이 뷰포트 하단(844px)과 일치
  - `--chrome-h = 126px`(헤더 64 + 배너 61.6) 적용 확인, 가로 넘침 요소 없음
  - 페이스메이커 모달: 카드 자체 스크롤 0, 본문만 70px 스크롤, 예약 버튼·닫기(하단 822px) 항상 노출
  - 요약·기록 화면에 `undefined` 없음, STRENGTH 카드가 입력 기반 강점을 표시
