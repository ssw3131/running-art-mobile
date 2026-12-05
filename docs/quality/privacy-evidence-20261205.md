# 개인정보처리방침 게시 전 증빙

2026년 12월 5일 한국 시간 기준. [게시 검토용 수정 문구](../product/privacy-review-20261205.md)와 함께 읽는다. 앱 main `f4c2e07`, 90일 변경 `385530e`, 운영 Supabase·Google Cloud·Cloudflare 설정, 로그인한 MapTiler 계정의 플랜을 대조했다.

## 1. 무료 이용량의 보유 기간

| 질문 | 확인 결과 |
| --- | --- |
| 언제부터 며칠인가 | 운영에 적용한 마이그레이션은 `20261203100000`이다. 실제 활성 트리거는 마지막 연결 계정 삭제 시각에 168시간을 더해 재가입 제한을, 2,160시간을 더해 무료 이용량 만료를 정한다. 같은 원장에 다른 계정이 연결돼 있으면 보유 시계를 시작하지 않는다. [운영 변경에 대응하는 SQL](https://github.com/ssw3131/running-art-mobile/blob/385530e92392a62a22362eab257056595730b96b/supabase/migrations/20261203100000_shorten_withdrawn_usage_retention.sql) |
| 어떤 자료가 남는가 | 소셜 제공자·식별자에서 만든 키 기반 해시, 원장 ID, 무료 생성·저장 누적 사용량, 재가입·파기 예정 시각이다. 계정과 원장의 연결은 삭제된다. 재가입 때 연결할 수 있으므로 익명 통계로 취급하지 않는다. 결제 영수증과 개인 러닝 파일에는 이 90일 기준을 적용하지 않는다. [식별값 생성](../../supabase/functions/_shared/usage-backend.ts) · [원장](../../supabase/migrations/20261024120000_usage_allowances.sql) |
| 예약이 실제로 도는가 | 운영 `cron.job`에서 매시 17분 활성, `cron.job_run_details`에서 직전 24시간 성공 24회·실패 0회를 확인했다. 마지막 성공은 11:17 KST였다. 조회 시점에 만료 기한이 지난 미연결 원장, 파기 시각이 없는 미연결 원장, 재가입 시각 기준으로 계산한 90일 상한을 초과한 원장은 각각 0건이었다. 실행 성공 횟수는 실제 삭제 행 수와 다르다. 작업당 최대 500건을 정리하며, 정리가 밀려도 만료된 원장을 재가입에 사용하지 않는다. [정리 함수](../../supabase/migrations/20261202113000_usage_retention.sql) · [예약](../../supabase/migrations/20261202113100_schedule_usage_retention.sql) |
| 앱에도 같은 값이 표시되는가 | main의 탈퇴 화면은 1년, 12월 3일 별도 브랜치의 탈퇴 화면은 90일이다. 같은 변경을 다시 구현할 필요는 없다. 배포할 소스에 기존 90일 변경이 포함됐는지와 설치본의 문구를 확인해야 한다. [main 기준 화면](https://github.com/ssw3131/running-art-mobile/blob/f4c2e07e120aa7ca70756567972573bbbadfc504/src/app/account-withdraw.tsx) · [90일 변경](https://github.com/ssw3131/running-art-mobile/commit/385530e92392a62a22362eab257056595730b96b) |

기간을 줄인 제품 결정과 개인정보 보유의 법적 근거는 별개다. 운영자는 반복 지급 방지에 필요한 최소 항목, 90일이 필요한 이유, 더 짧은 기간이나 덜 식별적인 대안, 이용자에게 주는 영향과 보호조치를 기록해야 한다. 제재·권리행사 증빙이 필요하면 각각 대상·근거·기간·기산점·접근자·파기 방법을 정한다. 이번 점검에서 이 자료에 적용되는 별도 보유 근거까지 확정하지 않았다. [개인정보 보호법 제15조](https://www.law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1029334879)

## 2. 탈퇴 중 앱 종료, 다른 기기와 백업

- **서버 접수와 완료.** 운영 `delete-account` v6의 배포 소스 6개 파일을 main과 대조했다. 줄바꿈과 끝 공백을 정규화하면 일치한다. 한 요청은 한 번에 최대 100개씩 다섯 묶음을 처리한다. 격리 시험에서 파일 201개는 한 요청에서 Auth까지 삭제했다. 605개는 첫 응답이 HTTP 202로 105개와 Auth 계정이 남았고, 다음 인증된 요청에서 HTTP 200과 삭제를 확인했다. 대용량 또는 일시 실패 후 사용자가 앱을 다시 열지 않을 때의 서버 단독 완료는 보장할 수 없다. 운영의 미완료 표시가 조회 당시 0건인 것은 중단 시험 결과와 별개다. [서버 처리](../../supabase/functions/delete-account/handler.ts) · [격리 시나리오](../../tests/account-deletion.test.mjs)
- **기기와 세션.** 격리 시험에서 탈퇴 확인 후 해당 소유자의 코스·러닝·좌표·설정을 지우고 다른 계정과 기존 게스트 기록을 보존했다. 등록한 두 번째 기기의 재연결과 응답 유실·세션 만료 복구도 시험했다. 비공개 기록·파일의 서버 권한 검사는 삭제 중이거나 삭제된 계정의 접근을 거부했다. 등록되지 않은 기기, 장기간 오프라인 기기, 이미 게스트가 된 과거 자료까지 원격 삭제됐다고 안내할 수 없다. 출시 빌드를 설치한 물리 기기 두 대의 시험은 남아 있다. [기기 삭제](../../src/modules/account/withdrawal-repository.ts) · [복구·다른 기기 시험](../../tests/account-withdrawal.test.mjs) · [서버 권한 검사](../../scripts/qa/account-server.mjs)
- **복원 재현.** 합성 계정 한 건과 무료 원장을 만든 뒤 메모리 PostgreSQL 데이터 디렉터리를 백업했다. 원본에서 Auth 계정을 삭제하면 활성 연결은 0건, 만료 예정 원장은 1건이었다. 탈퇴 전 백업을 별도 DB로 복원하면 계정과 활성 연결이 각각 1건으로 돌아왔다. 이 상태에서 무료 이용량 정리 함수의 삭제 수는 0이었다. 복원본에 계정 삭제를 다시 반영하면 연결이 사라졌지만, 트리거는 재반영 시각으로 만료일을 계산한다. **복원 절차에는 백업 이후의 삭제 내역과 원래 만료일 대조가 모두 필요하다.** 이 재현은 운영 백업이나 Storage 파일을 사용하지 않았다.
- **운영 복원 승인 기준.** DB 백업에는 Storage 객체의 메타데이터만 포함된다. 별도 파일 백업·수동 사본, 복원 후 재삭제에 사용할 최소 증빙은 각각 재고와 기한을 확인해야 한다. 격리한 복구 환경에서 접속을 열기 전에 삭제된 계정/기록의 접근, 파일 바이트, 무료 원장 기한과 다른 계정 자료의 보존을 대조한다. 이 절차는 검증 기준이며 기존 복구 운영의 성공 증빙은 아직 없다. [Supabase 백업 범위](https://supabase.com/docs/guides/platform/backups)

## 3. 처리 경로와 운영 계약

| 항목 | 확보한 증빙 | 게시 전 필요한 증빙 |
| --- | --- | --- |
| Cloud Run·Google Cloud Logging | 서울 리전의 계산 서비스가 준비 상태다. 프로젝트 싱크는 두 개로 각각 `global/_Default`·`global/_Required`로 전달한다. 버킷 설정은 일반 요청·서비스 로그 30일, 필수 감사 로그 400일(잠금)이다. 기본 싱크의 필터와 제외 설정도 조회했다. | `global`은 서울 단독 저장 증빙이 아니다. 수동 내보내기·별도 보관 사본과 계약상 접근 국가를 확인한다. [로그 보관 기준](https://docs.cloud.google.com/logging/docs/store-log-entries) |
| Cloudflare | 중계 Worker가 계산 본문·인증 헤더·작업 ID를 계산 서버로 전달하고 R2에서 공개 도로 파일을 읽는다. 운영 Worker의 로그·추적과 R2 접근 로그는 꺼져 있다. 계정과 도메인의 전송 설정은 아래 표에 기록했다. | 공급자 자체 보안·인프라 처리의 항목과 보유 기간, 계약상 접근 국가, 운영자가 과거에 따로 보관한 사본은 별도 확인 대상이다. [중계 코드](../../infra/domains/runpen-worker.mjs) · [배포 설정](../../infra/domains/runpen.jsonc) |
| Supabase | 서울 리전·Free 조직이다. 프로젝트의 Scheduled backups 화면에서 Free에는 프로젝트 백업이 포함되지 않는다고 안내하며, Point in time 화면은 PITR을 Pro 추가 기능으로 표시한다. 개인 기록과 프로필 사진 버킷은 비공개, 버전 보관 비활성, 객체 수명주기 규칙 없음이다. | 운영자가 따로 만든 DB 덤프·파일 사본의 존재와 위치·기한·접근자, 복원 시 원래 탈퇴·만료일 재반영을 확인한다. 관리형 백업 사용 여부를 결정할 때 DB와 Storage 파일을 구분한다. [백업 범위](https://supabase.com/docs/guides/platform/backups) · [플랜별 보관 기간](https://supabase.com/pricing) |
| MapTiler | 지도 자원, 검색어와 검색 중심 좌표, 역주소·지역 조회 좌표를 요청한다. 로그인된 Cloud 계정의 Settings → Plan은 Free였다. 공개 Free 약관은 비상업적 사용과 상용 제품의 연구·개발을 허용한다. 공개 개인정보 방침은 보안 점검용 IP 처리를 설명한다. | 최종 AAB가 생성되지 않아 출시 키의 발급 계정과 이 계정의 일치는 미확인이다. 상용 서비스에 적용할 라이선스·계약/DPA, 재수탁자·접근 국가·기간, 보안 목적 IP 처리 주체 및 Play 신고 범위를 대조한다. [검색·역주소](../../src/modules/map/place-search.ts) · [Cloud 약관](https://www.maptiler.com/terms/cloud/) · [공개 방침](https://www.maptiler.com/privacy-policy/) · [Play 데이터 보안 기준](https://support.google.com/googleplay/android-developer/answer/10787469) |
| 운동·위치·칼로리 | 선택 체중은 계정별 SQLite 설정에 있고, 표시 시 기기의 현재 체중 또는 기본 60kg으로 추정한다. 동기화 스키마에는 체중·칼로리 필드가 없으며, 선택 동기화의 종료 러닝에는 거리·시간·경로 자료가 있다. | 기기에서의 체중 처리와 계정에 연결한 서버 운동·위치정보의 결합 목적을 각각 검토해 민감정보 해당 여부, 해당 시 별도 동의 등 처리 근거를 확정한다. [기기 설정](../../src/modules/account/repository.ts) · [동기화 형식](../../src/modules/sync/model.ts) · [개인정보 보호법 제23조](https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1029335401) |

외부 서비스별로 실제 계약 법인, 항목·목적, 이전 국가와 시기·방법, 재위탁 및 보유 기간, 적용 근거, 거부 방법과 영향을 확인한 후 공개 문안을 확정한다. 클라우드 리전과 공급자 공개 방침만으로 국외 이전 분류를 확정할 수 없다. [개인정보 보호법 제28조의8](https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1029332483)

### Cloudflare 운영 대시보드 확인 결과

| 확인한 화면 | 12월 5일 운영 설정 |
| --- | --- |
| Workers → `runpen-service` → Production → Observability | `Logs`, `Traces`, `Issues` 모두 꺼져 있다. 계정 Observability의 Export 화면에도 등록된 OpenTelemetry 전송 목적지가 없다. |
| Workers → `runpen-shared-runs` → Production | 공개 경로 링크 종료를 안내하는 정적 자산 전용 Worker다. 설정 화면은 이 유형에 Logpush와 Tail Workers를 추가할 수 없다고 표시한다. |
| 계정 Logpush 및 `alohalab.co.kr`의 로그 내보내기 | 두 화면 모두 Logpush 구독 안내만 표시했다. 이 경로에서 확인할 수 있는 HTTP 요청 로그 전송 작업이나 목적지는 없었다. |
| R2 → `running-art` → Settings | 공개 도로 파일 버킷 위치는 Asia-Pacific(APAC)이며 Data Access Logs는 꺼져 있다. 수명주기에 표시된 7일은 완료되지 않은 멀티파트 업로드를 중단하는 기한이다. |
| 계정 Observability → Usage | 12월 청구 주기의 조회일까지 사용량 데이터가 없다고 표시했다. 화면의 7일은 Observability 플랜의 보유 기간이다. 이 수치를 이용자의 실제 HTTP 요청이나 R2 접근 기록 보유 기간으로 옮길 근거는 없다. |

## 4. 출시 빌드와 남은 코드 작업

- **출시 AAB.** 사용자가 최종 제출 AAB 미생성을 확인했다. 소스에서 Google은 계정 선택, 카카오는 닉네임·프로필 이미지 범위, 네이버는 인증 주체를 대조한 뒤 닉네임·사진을 보완한다. 활성 제공자는 빌드 설정에 좌우된다. 지도·위치·인증을 포함한 의존성은 패키지 및 잠금 파일에서 확인할 수 있다. AAB 생성 후 버전 코드·해시와 SDK 목록을 고정하고, 내부 트랙 설치본으로 제공자별 실제 동의·수신 필드, 지도/검색/계산/동기화 수신처, 이미지·GPX 내보내기를 시험한다. 시험 증빙에는 키·토큰·실제 좌표를 남기지 않는다. [인증 요청](../../src/modules/auth/providers.ts) · [네이버 보완](../../src/modules/auth/naver-profile.ts) · [패키지](../../package.json)
- **반영할 기존 코드.** 90일 브랜치의 마이그레이션·앱 안내·회귀 검사를 출시 소스에 통합하고 필수 CI와 설치본 문구를 확인한다. 운영에는 해당 마이그레이션이 이미 적용돼 있다.
- **추가 개발 판단.** 앱 재실행 없이 탈퇴를 끝내야 한다면, 서버가 이미 접수한 본인 확인 완료 건에 한해 남은 파일 정리와 계정 삭제를 재시도해야 한다. 이번 범위는 검증·문서화다. 복원 후 재삭제 절차는 현재 운영 수단을 확인한 다음 원래 만료일 보존과 누락 방지에 필요한 구현을 정한다.

90일 브랜치에서 로직 12개 파일 83건, 이미지 컴포넌트 3개 파일 12건, 격리 PostgreSQL 계정·Storage 권한 검증이 통과했다. main 기준 장소 검색·역주소 관련 2개 파일 10건도 통과했다. [검사와 실행 기록](../history/executed-plans/2026-12-05-1128-privacy-publication-evidence.md)
