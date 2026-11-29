# 공개 러닝 경로 링크 종료

- 시작 시각 2026-11-29T20:47:17+09:00
- 상태 앱·웹 구현 및 로컬 검증 완료
- 검증 시각 2026-11-29T20:56:16+09:00
- 적용 스킬 running-art-plan-record, running-art-android, supabase

## 실행 시작 시 계획

공유 앱의 경로 링크 발급, 자동 준비, 복사, 열기와 재공유를 제거한다. 예전에 발급한 주소는 토큰을 읽거나 네트워크에서 경로를 조회하지 않고 종료 안내를 보여준다. 비공개 기록 상세 지도와 GPX, 위치 없는 이미지 공유는 보존한다. 신규·기존 링크의 서버 계약과 서버 사본 처리는 같은 변경의 독립 데이터베이스 검사로 확인한다. 현재 작업은 검토 브랜치에서 실행하며 웹 배포 결과는 별도로 확인한다.

## 실행 결과

- 결과 공유의 링크 탭, 구형 러닝 상세 링크 패널, 자동 발급·클립보드·브라우저·재공유 호출 및 발급 전용 업로드를 제거했다. 개인 상세 지도와 백업, GPX, 결과 이미지 진입을 유지한다.
- 독립 Worker 루트와 기본 도메인의 `/share/`는 같은 정적 HTML을 사용한다. 배포 빌드에는 JS, 지도, 공개 API 설정이 없고 이전 빌드 폴더를 재사용해도 기존 뷰어 자산 5개를 제거한다.
- Chrome 158에서 두 종류의 기존 주소 형식, 잘못된 토큰, 토큰 없는 주소를 확인했다. 매번 문서 1건만 요청했고 경로·지도·외부 요청은 0건이었다. [각 요청과 HTML 해시](../../quality/evidence/retire-public-run-links/web-results.json) · [기존 링크 안내](../../quality/evidence/retire-public-run-links/web-notice.png)
- 실제 공유 뷰와 카드 컴포넌트를 합성 기록으로 React Native Web에서 렌더링했다. 인스타그램, 스토리, 이미지 저장으로 전환하고 세로 저장의 1080×1920 표시를 확인했다. [모바일 크기 화면](../../quality/evidence/retire-public-run-links/app-options.png)
- `npm run typecheck`, `npm run lint`, `npm test` 646건, `npm run test:components` 49개 스위트 299건 통과. 수정된 Python QA 파일 6개 컴파일 성공. 최초 Windows 격리 실행은 로컬 HTTP 연결 제한, 다음 실행은 시스템 Python 별칭으로 실패했다. 로컬 HTTP 허용 및 프로젝트용 Python 실행 파일을 명시해 전체 Node 검사를 통과했다.
- 구형 러닝 상세 유지, 실제 사설 SQLite 기록/일시정지 구간·계정 분리, GPX, PNG 전송은 각 회귀 검사로 점검했다. 이번 브라우저 화면 증거는 Android 측정과 구분한다. 이 변경을 포함한 Android CI, 운영 데이터베이스 및 두 웹 목적지의 실제 반영 상태는 통합 작업에서 확인한다.

## 서버 담당자의 격리 검증

로컬 커밋 `0d012ff`의 합성 PostgreSQL 17.12·PostgREST 16.6 환경에서 이전 RPC가 발급한 토큰을 익명으로 읽어 200을 확인했고 마이그레이션 후 동일 조회는 404였다. 발급 중인 트랜잭션과 직렬화됐으며 재적용도 통과했다. 개인 코스·러닝 4건과 Storage 객체 메타데이터 4건은 변경 전후 동일했고 소유자 백업 추가가 성공했다. [마이그레이션](../../../supabase/migrations/20261129114621_retire_public_run_links.sql) · [검증 계약](../../../supabase/tests/run_shares.sql).
