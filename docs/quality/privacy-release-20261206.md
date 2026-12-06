# RunPen 출시 전 개인정보 운영 대조

2026년 12월 6일 한국시간. 공개 문서, 확인된 지원팀 답변의 게시본, 운영 설정, 계정 계약 근거를 구별했다. 운영 DB에서는 집계와 설정만 조회했다.

## 외부 서비스

| 업체 | 확보한 근거와 적용 범위 | 확보하지 못한 근거 |
|---|---|---|
| MapTiler | 12월 6일 로그인 콘솔 Settings의 플랜은 Free. 지원팀 회신을 반영한 공개 방침 제8절은 지도·검색 응답과 보안용 IP의 독립 처리를 구분한다. 유럽 CDN은 일부를 가린 IP 등 3일, 글로벌 CDN의 보안용 IP는 최대 3개월, 서버 요청·URL은 최대 2개월이다. 지오코딩은 프랑스, 한국에 가장 가까운 지도 API 센터는 싱가포르다. 공개 Free 이용 조건은 비상업적 이용과 상용 제품의 연구개발을 다룬다. [공개 방침 제8절](https://policies.alohalab.co.kr/privacy#section-8) · [MapTiler Cloud 약관](https://www.maptiler.com/terms/cloud/) | 정식 상용 서비스의 운영 권한이 명시된 주문서·별첨 또는 예외 승인은 제공 자료에서 찾지 못했다. 보안 처리 재위탁·접근 국가의 계약상 범위도 미확인이다. 출시 AAB의 키 대조는 4번에서 수행한다. |
| Supabase | 12월 5일 운영 콘솔에서 Free, 관리형 예약 백업 미제공·PITR 비활성을 확인했다. 공개 방침의 기본 저장 리전은 서울, 미국 지원 조직이 접근할 수 있다. 12월 6일 공식 DPA·재위탁 목록 및 운영 비공개 개인 기록 버킷을 대조했다. [DPA](https://supabase.com/legal/customer-resources/data-processing-addendum) · [재위탁 목록](https://supabase.com/legal/customer-resources/subprocessor-list) · [백업 범위](https://supabase.com/docs/guides/platform/backups) | 계정이 수락한 계약 버전과 예외, 실제 지원 접근 국가 이력, 별도 덤프·파일 내보내기 및 운영자 사본별 만료일. |
| Google Cloud | 12월 5일 운영 Cloud Run·GCS는 서울, 로그 버킷은 global, 일반 30일·필수 감사 400일. 배포 ZIP 7개와 계산 횟수 상태 파일 1개가 확인됐다. 12월 6일 공식 DPA·재처리자 자료를 대조했다. [DPA](https://cloud.google.com/terms/data-processing-addendum) · [재처리자](https://cloud.google.com/terms/subprocessors) | 계정 수락본·별첨, global 버킷의 실제 저장국 및 지원 접근 이력, 다른 버킷·다운로드 사본·ZIP 내부의 자료와 폐기 기한. |
| Cloudflare | 12월 5일 중계 Worker 로그·추적, 도로 R2 접근 로그 꺼짐. 해당 계정의 외부 로그 목적지는 확인되지 않았다. 12월 6일 공개 웹 약관 세 응답에는 Cloudflare Insights 스크립트가 각각 한 줄 추가돼 있었다. 세 응답 모두 해당 줄을 제외한 HTML 전 행이 보관본과 같았다. 웹 페이지의 성능 수집은 별도 확인 대상이다. [DPA](https://www.cloudflare.com/cloudflare-customer-dpa/) · [재위탁 목록](https://www.cloudflare.com/gdpr/subprocessors/) · [웹 성능 측정](https://developers.cloudflare.com/web-analytics/faq/) | 계정 DPA·리전 제한 별첨, 요청별 국가·지원 접근, 도메인의 실제 보안 이벤트 및 웹 성능 자료 수집·보유 기간, 별도 사본. 공개 네트워크 거점 목록으로 요청별 국가를 확정할 수 없다. |

### 계정 및 계약 근거 대조

12월 6일 A7에 설치한 preview `218692648`의 Hermes 번들에서 확인한 지도 키는 콘솔에서 `running-art-mobile-dev`로 표시한 Free 계정 키와 일치했다. 기기에서 다시 가져온 APK 해시도 빌드 산출물과 같았다. 키 원문은 증빙에 저장하지 않았다. [기기용 빌드](https://github.com/ssw3131/running-art-mobile/actions/runs/47605670412)

Supabase의 표준 DPA는 서비스 약관 또는 해당 고객 계약의 일부라고 명시한다. Google Cloud 표준 약관 제5.2절은 고객 데이터 처리를 DPA에 연결한다. Cloudflare 셀프서비스 약관도 명시한 범위의 개인정보 처리에 DPA를 편입한다. 어느 계정에 별도 서명계약이나 지역 제한이 적용됐는지는 실제 계정 문서로 확인해야 한다. [Supabase DPA](https://supabase.com/legal/customer-resources/data-processing-addendum) · [Google Cloud 약관](https://cloud.google.com/terms/) · [Cloudflare 약관](https://www.cloudflare.com/terms/)

Supabase의 2026년 10월 12일 목록에는 미국 Supabase, Inc.의 지원, AWS의 호스팅, Cloudflare의 호스팅·CDN이 기재됐다. Google은 Cloud Logging·Monitoring 기술 지원에 미국 observIQ를 명시한다. 두 자료는 공급자가 공개한 역할과 국가를 보여주며, 해당 계정에서 실제 접근한 이력은 별도 증빙이 필요하다. [Supabase 재위탁 목록 PDF](https://supabase.com/legal/subprocessor-list/October-12-2026.pdf) · [Google Cloud 재처리자](https://cloud.google.com/terms/subprocessors)

### 미확인 자료 요청 초안

아래 초안은 발송하지 않았다. 공급자 답변에 이미 있는 지도 보안 목적·기간·지역을 다시 묻지 않는다.

- **MapTiler 계약 담당자** — 현재 Free 계정으로 발행한 Android 지도 키의 정식 상용 운영을 허용하는 계약·주문번호, 효력일과 적용 앱을 알려 주시기 바랍니다. 보안 처리에 적용되는 재위탁 법인과 접근 국가의 계약 별첨도 함께 부탁드립니다.
- **Supabase 계정 담당자** — 프로젝트에 적용되는 계약·DPA의 수락 버전과 보관번호, 서울 저장 및 미국 지원 외의 재처리·지원 접근 범위와 기간을 확인해 주시기 바랍니다.
- **Google Cloud 계정 담당자** — 해당 프로젝트의 DPA 수락본, 리전 및 지원 접근 제한 별첨, global 로그의 저장·접근 국가에 관해 확인 가능한 범위를 알려 주시기 바랍니다.
- **Cloudflare 계정 담당자** — 계정에 적용되는 계약과 데이터 지역 제한, Workers·R2·보안 이벤트·공개 웹 성능 자료별 보유 기간, 지원 접근 및 재위탁 조건을 알려 주시기 바랍니다.
- **내부 운영 담당자** — 프로젝트 밖 DB 덤프·파일·로그 내보내기·단말 QA 사본별 저장 위치, 접근자, 만료·파기 방식과 마지막 점검일을 알려 주시기 바랍니다. 복구 시 원래 만료일을 검증할 수 있는 삭제/철회 증빙의 보관 위치와 기간도 부탁드립니다.

## 항목별 실제 저장과 파기

| 자료 | 저장 위치·대조 결과 |
|---|---|
| 체중·칼로리 | 체중은 선택 기기 설정이며 기본 60kg은 계산값이다. 거리와 그때의 체중으로 기기에서 칼로리를 계산한다. 동기화 페이로드에 두 값은 없다. 서버 탈퇴 확인 후 해당 계정의 기기 자료를 정리한다. [설정](../../src/modules/account/model.ts) · [계산](../../src/modules/running/calories.ts) |
| 운동·GPS·파일 | 종료한 러닝의 거리·시간·경로는 기기 기록이다. 선택 동기화 시 서버 개인 기록과 비공개 파일을 사용한다. 삭제·탈퇴 및 위치 철회 대상은 원본 파일의 바이트까지 확인한다. 오프라인 기기는 재연결 때 확인 정보를 사용하며 앱 밖으로 내보낸 사본은 이용자가 관리한다. [공개 방침](https://policies.alohalab.co.kr/privacy) · [검증 기록](privacy-evidence-20261205.md) |
| 무료 이용량 | 마지막 연결 계정 삭제 시 재가입 제한 7일·원장 보유 90일. 12월 6일 직전 24시간 파기 작업 성공 24회, 만료 미연결 원장 0건. 90일은 거래 자료의 보존 기한과 별개다. |
| 거래·환불 | 공개 방침의 기간은 계약·청약철회와 결제·공급 5년, 소비자 불만·분쟁 3년, 표시·광고 6개월이다. 유료 잔여권 원장은 이행·정산 목적 달성까지다. 소스에는 시험 영수증 테이블이 있으나 12월 6일 운영 DB에서 해당 테이블은 존재하지 않았다. 실거래 자료의 분리보관·파기 적용은 결제 운영 때 별도 검증한다. [시험 스키마](../../supabase/migrations/20261122070123_billing_receipt_foundation.sql) · [방침 제4절](https://policies.alohalab.co.kr/privacy#section-4) |

## 격리 복원 시험과 운영 복구 전 조건

12월 6일 운영에서 계정 삭제 시작, 위치 동의 조회·파일 파기 완료, 삭제 기록의 파일 목록 조회 함수 및 무료 원장의 파기 시각 열이 존재했다. A7 열람을 마친 뒤에도 운영 가입 동의는 6건이었다. 운영 계정과 개인 파일은 시험 대상으로 사용하지 않았다.

합성 계정 3개의 러닝·GPS와 별도 파일 바이트를 생성했다. 백업 후 한 계정은 탈퇴하고 다른 계정은 위치 동의를 철회했다. 과거 DB와 파일을 그대로 복원하면 계정·파일이 돌아오고 원장은 기한 미설정 상태였다. 삭제 절차만 재실행하면 파기 기한이 달라지는 것도 재현했다.

접속을 차단한 복원본에 백업 이후의 탈퇴·위치 철회를 재반영하고 원장의 최초 재가입·파기 시각을 원본 증빙에서 복구했다. 이전 기기의 계정 세션과 철회된 GPS 업로드는 차단됐고 두 소유자의 파일은 열 수 없었다. 세 번째 계정의 러닝과 파일 내용은 보존됐다. 파일은 격리 임시 디렉터리, DB는 제품 마이그레이션을 적용한 PostgreSQL 호환 PGlite였다. [복원 회귀 시험](../../tests/privacy-restore.test.mjs) · [철회·재동의·오래된 업로드 검사](../../scripts/qa/test_location_consent_server.mjs)

운영 복구 전에 백업 이후의 탈퇴·철회 및 원래 원장 기한을 가진 신뢰 가능한 자료를 먼저 확보한다. 격리 복원본에서 DB와 파일 저장소 각각에 삭제를 반영하고 원래 만료일을 넘긴 원장은 파기한다. 다른 계정 자료의 보존과 오래된 기기 차단을 확인한 뒤 서비스를 연다. 실제 운영 사본의 재고와 이 증빙의 완전성은 확인 대기다.
