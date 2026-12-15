# ACT v3.0.0 릴리스 노트 (초안)

GitHub Release 본문으로 쓸 초안입니다. 태그·릴리스 생성과 `main` 병합은 최종 승인 후 진행합니다.

## 요약

대학생의 경험과 고민을 정리해 주간 실행 계획과 AI 상담으로 잇는 커리어 튜터 ACT의 포트폴리오 릴리스입니다. 화면을 다시 디자인하고, 프론트엔드를 ES 모듈로, 백엔드를 계층별 모듈로 나눴으며, 데모 응답이 실제 AI 답변으로 오인되지 않도록 응답 단위로 표시합니다.

- 공개 진입점(`npm start`)은 키와 관계없이 오프라인 데모이며 외부 호출을 하지 않습니다.
- 실시간 경로는 로컬 전용 `npm run start:live`로만 켜지고, 품질은 측정하지 않았습니다.

## 주요 변경

- 화면: 4단계 내비게이션, 디자인 토큰, SVG 아이콘, 모바일 하단 고정 버튼, 2단 결과·상담 화면, 데모 배지·말풍선 표시
- 구조: `public/js` → `main.js` · `state.js` · `ui/` · `lib/` · `features/`, `backend` → `http/validate` · `config/runtime` · `services/tutor` · `intent` · `responseParser`
- 계약: 모든 `/api/*` 응답에 `mode` 추가, 데모 본문의 "(데모 응답)" 접두어 제거
- 검증: 단위·통합 102개, Chrome 2개, 54문항 드라이런(실패 0, 라우팅 100%), 공개 점검 위반 0, `npm audit` 0건
- 문서: README, 아키텍처, `AGENTS.md`, 변경 기록, 로드맵 재정리

전체 목록은 [CHANGELOG](CHANGELOG.md#300---2026-12-16)를 참고하세요.

## 알려진 한계

- 실시간 AI 답변 품질·지연·비용 미측정. 드라이런 100%는 분기·응답 형식 일치율입니다.
- 진로·검색 분기는 정규식 규칙이라 표현이 벗어나면 잘못 분기할 수 있습니다.
- 기록은 브라우저 탭(`sessionStorage`)에만 남고, 멘토 예약은 화면 프로토타입입니다.

---

## 태그·릴리스 정리 계획 (내부 기록, 릴리스 본문에서 제외)

2026-12-16 조사 결과:

| 항목 | 상태 |
| --- | --- |
| 로컬 태그 | 없음 |
| 원격 태그 (`git ls-remote --tags origin`) | 없음 |
| GitHub Releases (`gh release list`) | 없음 |
| 원격 브랜치 | `origin/main`만 존재 |
| 로컬 브랜치 | `main`(7ea9be9), `upgrade/act-2.0.0`(2448744, 원격 미푸시), `release/v3.0.0`(이 작업) |
| 백업 | `act-2-backup-2026-12-16-pre-v3.bundle` (저장소 상위 폴더, `git bundle --all`, 검증 완료) |

삭제할 기존 태그·릴리스가 없으므로 정리 작업은 필요하지 않습니다. 최종 승인 후 순서:

1. `release/v3.0.0`을 `main`에 병합(이력 재작성 없이 fast-forward 또는 merge 커밋)
2. `git push origin main`
3. `git tag -a v3.0.0 -m "ACT 3.0.0"` 후 `git push origin v3.0.0`
4. `gh release create v3.0.0 --title "ACT 3.0.0" --notes-file` (이 문서의 구분선 위 내용)
5. 저장소 공개 전환은 별도 승인 (이력 속 검토 대상 이미지 7개 처리 방침 결정 후)
