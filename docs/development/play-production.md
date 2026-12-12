# Google Play 국내 판매 전환

일반 빌드는 계속 구매를 비활성화한다. [내부 테스트](play-test-purchase.md)는 격리 프로젝트와 기존 허용 계정을 사용한다. 실판매 앱은 com.runningart.mobile.dev 패키지, 기존 Play 업로드 서명, 대한민국 일회성 소모성 상품 세 개를 사용한다. 기본 1,900원(10·20), 플러스 2,900원(30·60), 확장 4,900원(60·120)이며 앞 숫자가 생성 횟수다.

## 적용 순서

1. 승인된 국내 판매자 계정과 각 상품의 KRW 가격, Google 서비스 계정의 구매 조회·주문 조회·소비 권한을 준비한다. [정식 정책](../product/policies-release-20270101/README.md)의 실제 공고 근거, 시행일, 개별 안내 조건을 충족한 버전을 사용한다. 1월 1일 문안은 예정본이다. 변경된 정책 ID는 기존 회원의 동의를 다시 요구한다.
2. 운영 쓰기를 일시 중지하고 DB와 비공개 파일을 암호화해 분리 백업한다. 원본 건수, 버전, 삭제·동의 철회 이력, 보존 만료 시각을 따로 보존한다. 운영 함수 정의와 추가 저장권, 공개 결과 만료 처리가 12월 9일 기준과 같은지 대조한다. 변경점이 있으면 전환 SQL에 먼저 반영한다.
3. 영수증 테이블을 건너뛴 기존 운영 DB에서만 Node 24.21로 `node scripts/ci/prepare-play-db.mjs > .cache/play-live.sql`을 실행해 **파일만 생성**한다. 기존 공개 usage_command를 보존하고 내부 함수만 교체한다. 생성된 트랜잭션을 격리 복제본에 먼저 적용하고 리뷰한 동일 SQL만 배포한다. 이미 결제 테이블이 있다면 중단한다. 수동 적용한 버전과 해시를 기록하고 마이그레이션 이력을 대조한다. 과거 테스트 SQL이나 전체 db push를 다시 실행하지 않는다. 새 로컬 DB에 순차 적용한 마이그레이션은 테스트 모드다.
4. Supabase 서버에 BILLING_MODE=production, BILLING_PRODUCTION_PROJECT_URL(해당 SUPABASE_URL), BILLING_SALES_ENABLED=false, BILLING_PRODUCTS(productId와 packId 매핑 세 개의 JSON 배열), BILLING_GOOGLE_SERVICE_ACCOUNT(JSON), BILLING_ACCOUNT_KEY 및 BILLING_WORKER_KEY(각각 독립적인 32바이트 이상 난수), BILLING_TOKEN_KEY_BASE64(32바이트 난수의 base64)를 등록한다. BILLING_TEST_PROJECT_URL 및 테스트 회원 목록은 사용하지 않는다. 키는 앱·저장소·로그에 두지 않는다. 계정 HMAC 키를 변경하면 복구 대상이 달라지며, 대기 중인 작업의 암호화 키를 잃으면 재시도할 수 없다.
5. billing 함수를 배포한다. Vault에 runpen_billing_production_url과 runpen_billing_worker_key를 설정하고 pg_cron·pg_net 환경에서 scripts/release/play-cron.sql을 psql 변수 billing_production_url과 ON_ERROR_STOP=1로 적용한다. 소비 작업은 매분 최대 10건, 파기 작업은 매일 실행한다. 작업자 키는 함수 설정과 같아야 한다.
6. 깨끗한 Android 빌드 폴더에서 기존 handset 공개 설정과 RUNPEN_KEYSTORE(절대 경로), RUNPEN_STORE_PASSWORD, RUNPEN_KEY_PASSWORD, RUNPEN_KEY_ALIAS, RUNPEN_VERSION_CODE(Play 최고 코드보다 큰 값)를 준비한다. npm ci 후 `bash scripts/release/play-bundle.sh`로 서명 AAB를 생성하고 업로드 인증서 지문과 대조한다. 이 명령은 Play에 게시하지 않는다.
7. 라이선스 테스터는 분리된 테스트 모드에서 사용한다. 실판매 서버는 테스트 영수증을 거절한다. 판매 개시 시에만 BILLING_SALES_ENABLED=true를 설정한다. Play 판매 가격과 앱 가격이 다르면 해당 상품을 잠근다. 주문 원장은 Google Orders API의 실제 최종 결제액으로 확정한다.

## 환불과 탈퇴

기존 문의하기와 이메일로 접수한다. 별도 고객용 환불 기능은 없다. 운영자는 본인 및 실제 주문과 지급 내역을 대조하고 제한된 DB 세션에서 처리한다. 다음 호출은 Play에 환급 요청을 보내지 않는다.

- 주문별 구매 UUID를 확인하고 `select billing_private.adjust(purchase_uuid, action_uuid, 'hold')`로 미사용 권한을 잠근다. 각 동작마다 고유 UUID를 발급하고 같은 동작을 재시도할 때 그대로 사용한다. 원장과 실제 결제액·기환불액을 대조한다.
- 처리 중이거나 결과가 불명확하면 잠금을 유지한다. 확정 실패 또는 신청 취소는 release, 실제 환급 성공은 settle과 네 번째 인자 원화 환급액으로 처리한다. 기존 정책의 생성 2 대 저장 1 가중치와 올림을 적용하며 금액이 다르면 정산하지 않고 조사한다. 구매 취소·환불 완료로 사용 불가가 된 주문은 재검증해도 다시 지급하지 않는다.
- [웹 탈퇴](web-withdrawal.md)의 review 입력은 본인 확인 후 `select billing_private.withdrawal_orders(ticket_uuid)` 결과를 사용한다. 기존 운영자가 외부 처리 건과 대조하고 확정한 자료만 전달한다. 잔량이나 보류 상태가 바뀌면 다시 안내한다. 탈퇴 후에도 미사용 권리와 처리 중인 환불은 보존한다. 주문·처리 근거에는 연락처 대신 별도 지원 사건 참조를 사용한다.
- 구매 원장과 조정 이력은 일반 사용자에게 공개하지 않는다. 정산 완료 또는 전량 소진 후 5년이 지난 건을 만료 대상으로 관리한다. 소비 대기·환불 보류·미사용권은 파기하지 않는다. 분쟁 증빙과 결과 연락처는 해당 지원 채널의 보존 기준으로 관리한다.

## 장애 및 복구

장애 시 먼저 BILLING_SALES_ENABLED=false로 신규 구매를 중지한다. history, verify, 소비 재시도는 유지한다. 재처리 전 Google 주문과 구매별 지급 상태를 대조한다. 누락을 수동 무료권 지급으로 보상하면 중복 지급이 생길 수 있다. 소비 완료 전 원장이나 키를 지우지 않는다.

다음 집계와 cron.job_run_details, pg_net 응답 상태를 함께 관찰한다. 소비 대기가 5분을 넘거나 예약 호출이 연속 실패하면 담당자가 신규 판매를 중단하고 인증·주문 조회·소비 응답을 확인한다. 원문 토큰 및 개인 식별값을 출력하지 않는다.

```sql
select count(*) as backlog, min(granted_at) as oldest
from public.billing_purchase_receipts where consume_box is not null;
select state, refund_held, count(*) from public.billing_purchase_receipts group by 1,2;
```

배포 트랜잭션 실패 시 롤백한다. 커밋 후에는 판매를 중지하고 기존 읽기·복구 경로와 원장을 유지한 채 수정본을 배포한다. 복원 시 격리 환경에서 백업 이후 주문·차감·환급 및 탈퇴·동의 철회 이력을 재반영하고 파일과 DB에서 만료 자료를 재삭제한 후 접근을 연다. 복원 절차는 [개인정보 운영 기록](../quality/privacy-release-20261206.md)을 따른다.
