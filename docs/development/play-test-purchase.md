# Play 내부 테스트 구매

[DEX 난독화 검증과 PC용 내부 테스트 AAB 빌드](android-r8.md)

기존 앱 ID `com.runningart.mobile.dev`를 사용한다. 일반 preview와 일반 회원은 구매 준비 화면을 사용한다. 구매·사용량 DB 변경은 격리 프로젝트용이다. 운영 배포와 실판매, 공개 경로 링크 변경은 보류한다.

## 격리 환경 연결

1. Play Console에서 계정 소유자가 Google Payments 판매자 계정 설정을 마치면 일회성 제품을 준비할 수 있다. 내부 트랙과 라이선스 테스터를 준비하고 대한민국 원화 단건 소모성 상품 세 개에 수량 1과 기본 가격 1,900원, 플러스 2,900원, 확장 4,900원을 설정한다. 라이선스 테스터의 구매창에서 테스트 카드 표시를 확인한다.
2. 격리 Supabase에 저장소 마이그레이션과 `usage`, `billing` 함수를 적용한다. 테스트용 계산 서버도 같은 격리 Supabase를 사용하도록 설정한다. 앱에는 이 환경의 `EXPO_PUBLIC_SUPABASE_URL`, 공개 키, `EXPO_PUBLIC_COMPUTE_BASE_URL`을 설정한다.
3. **서버 전용** 환경에 `BILLING_MODE=checkout-test-only`, `BILLING_TEST_PROJECT_URL`(해당 SUPABASE_URL과 정확히 같은 값), `BILLING_TEST_OWNERS`(허용한 가입 회원 UUID, 쉼표 구분), `BILLING_PRODUCTS`(상품별 `productId`·`packId` 객체 배열), `BILLING_ACCOUNT_KEY`(32자 이상), `BILLING_TOKEN_KEY_BASE64`(무작위 32바이트를 base64로 인코딩), `BILLING_WORKER_KEY`(무작위 32바이트 이상), `BILLING_GOOGLE_SERVICE_ACCOUNT`(Publisher 조회·소비 권한의 서비스 계정 JSON)를 설정한다. 서버 비밀값은 앱이나 Git에 넣지 않는다. 미처리 소비 작업이 있는 동안 암호화 키를 유지한다.
4. 격리 DB에서 Cron, pg_net, Vault를 활성화한다. Vault에 `runpen_billing_test_url`, `runpen_billing_worker_key`를 저장하고 [소비 재시도 스케줄](../../scripts/qa/play-consume-cron.sql)을 해당 DB에서 한 번 실행한다. 매분 최대 10건을 처리하며, Google이 소비를 끝낸 후 연결이 끊겨도 재조회로 결과를 확정한다. 성공하거나 스토어 취소가 확인되면 암호화된 토큰을 지운다. 작업 정체는 `consume_box is not null`인 행 수와 가장 오래된 `granted_at`으로 점검한다.
5. 격리 앱 빌드에 `EXPO_NO_DOTENV=1`, 2번의 앱 환경 변수, `RUNPEN_PLAY_INTERNAL_TEST=true`, `APK_KIND=preview`를 명시한다. `npm run prebuild:android`를 실행한다. Play에 등록된 업로드 키와 더 높은 versionCode를 [서명 설정](../../scripts/ci/handset-signing.gradle)의 환경 변수로 제공하고, `android` 폴더에서 `./gradlew -I ../scripts/ci/handset-signing.gradle :app:bundleRelease`를 실행한다(Windows는 `.\gradlew.bat`). 앱 번들 업로드 대상은 내부 테스트 트랙이다. 일반 APK 빌드는 기본값이 꺼져 있다.

## 실주문 대조

무료권을 소진한 합성 회원으로 기본 팩을 구매한다. Play 테스트 주문과 서버의 구매 ID, 지급 생성 10·저장 20을 대조하고 실제 코스 생성·저장 뒤 각각 9·19가 되는지 확인한다. 네트워크 프록시에서 지급 응답을 한 번 끊고 앱 재시작·구매 복구·내역 새로고침을 반복한다. 구매는 한 건, 지급량과 사용량은 그대로여야 한다. 같은 상품의 두 번째 정상 주문은 별도 구매 ID와 잔액 증가로 확인한다. 결과에는 토큰·키·회원 식별자를 싣지 않는다.

구매 당시 원화 표시는 지원하는 테스트 상품의 카탈로그 스냅샷이며 Android가 결제창 직전에 Play 가격을 대조한다. 실결제 영수증의 실제 청구액·환급액 대조는 판매 전 후속이다.

2026-11-29 기획 회신에 따라 팩 선택 카드와 스크린 리더는 부가세 포함 런칭 특별가와 생성·저장 횟수를 표시한다. 기본 팩은 1,900원에 10회·20회, 플러스 팩은 2,900원에 30회·60회, 확장 팩은 4,900원에 60회·120회다. 런칭 특별가 종료일과 이후 가격은 미정이다. 런칭 특별가를 종료하거나 일반 가격을 바꿀 때는 적용일과 변경 가격을 최소 14일 전에 앱 공지와 구매 화면에 안내한다. 기존 구매의 잔여 횟수와 무기한 이용 조건은 유지한다. 이미 지급한 주문을 재검증하거나 내역을 열 때는 해당 주문에 저장한 원화 금액과 지급 수량을 사용한다.
