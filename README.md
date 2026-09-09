# ACT — Vercel Express 배포 수정본

## 수정 원인
루트 server.js가 backend/server.js만 require하고 express를 직접 import하지 않아 Vercel 진입점 감지에 실패했습니다. 공식 Express 통합에서는 express.static이 정적 배포를 제공하지 않으므로 frontend를 public으로 옮겼습니다. Node 엔진은 >=20 대신 22.x로 지정했습니다.

## 파일 구조
- server.js: Express를 직접 가져오고 앱을 export하는 Vercel/로컬 공통 진입점
- backend/server.js: 기존 API, 로컬용 public 정적 제공; 자동 listen 대신 앱 export
- backend/services/aiService.js: 기존 Gemini 호출
- backend/config/prompt.js: 사용자 정의 프롬프트(기존 내용 유지)
- backend/config/legacyPrompt.js: 기본 프롬프트
- public/index.html, public/css/, public/js/, public/assets/: 기존 frontend를 이동, 화면 내용 보존
- vercel.json: Express 프레임워크 명시
- .env/.env.example: 키 없는 템플릿

## Vercel 배포
1. ZIP 내부 act-migrated 폴더의 내용물을 저장소 프로젝트 루트에 반영합니다. 이전 frontend 폴더는 public으로 이름 변경된 것이므로 중복 보관할 필요가 없습니다.
2. Root Directory는 package.json, server.js, public이 있는 폴더입니다. 저장소 최상위에 있으면 기본값(빈칸), 하위 act-migrated 폴더면 act-migrated. frontend나 public을 지정하지 마세요.
3. Framework Preset은 Express. Build Command, Output Directory, Install Command의 Override는 모두 해제합니다. npm start를 Build Command로 넣지 마세요. Node 버전은 22.x를 사용합니다.
4. 환경변수에 GEMINI_API_KEY와 DEMO_MODE=false를 등록합니다. GEMINI_MODEL은 선택 사항이며 비우면 자동 탐색합니다. API_TIMEOUT_MS=60000 권장. Production/Preview 적용 범위를 확인합니다.
5. 커밋·푸시 후 재배포합니다. 기존 SPA rewrite는 사용하지 않습니다. 이 ZIP의 vercel.json을 적용합니다.
6. /api/health가 JSON을 반환하고 / 에서 ACT 화면이 나오는지 확인합니다. health는 AI 실제 호출 성공을 뜻하지 않습니다. 이후 실제 정보 입력/분석/상담을 확인하세요.

Vercel 함수 시간 제한은 프로젝트 플랜과 설정에 따릅니다. 자동 모델 탐색과 생성의 합산 대기 시간이 길면 함수 제한도 확인하세요.

## 로컬 실행
Node 22 사용. npm ci 후 npm start, http://127.0.0.1:3000 접속. 로컬 .env에 키 입력. 환경변수 변경 후 재시작.

## 보안 및 범위
첨부 ZIP에 포함된 .git, node_modules는 결과물에서 제외했습니다. .env의 실제 값도 배포 ZIP에 재포함하지 않았으므로 사용자가 로컬/Vercel에 키를 등록해야 합니다. 키가 저장소에 커밋되거나 공개되었다면 재발급하세요. 기존 기능의 광범위한 변경은 하지 않았습니다. 사람인/NCS/커리어넷은 설정 자리만 있고 미연동입니다. 멘토 예약, 분석 폴백은 기존 데모이며 실제 이력·점수·예약을 보장하지 않습니다.

## 검증 범위
구문 검사, HTTP 홈/정적 파일/API health, 비공개 파일 접근, 키 누락 응답 및 ZIP 무결성을 로컬 검증합니다. Vercel 계정에서의 실제 배포 및 사용자 키의 라이브 Gemini 호출은 수행하지 않았습니다.

공식 근거: https://vercel.com/docs/frameworks/backend/express
