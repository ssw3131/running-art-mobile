# RunPen 웹 회원탈퇴 운영 인수인계

## 접수와 처리

공개 페이지는 `https://policies.alohalab.co.kr/delete-account`다. 접수번호는 지원 문의용이고, URL의 `#r=` 값은 결과 조회에만 사용한다. 신청 브라우저에는 별도 무작위 신청 증명이 남는다. 같은 브라우저에서 가입 서비스로 로그인하고 표시된 계정을 명시적으로 확정하면 기존 가입 회원과 연결된다. 한 번 확인된 회원을 다른 계정으로 바꿀 수 없다. 소셜 계정 접근 불가, 다른 브라우저 이용 또는 복수 연결 계정의 제공자가 불명확하면 지원 메일에서 소유 확인을 진행한다.

1. 운영자는 Supabase SQL Editor에서 아래 목록을 열어 오래된 미답변 신청부터 **3영업일 이내** 처리한다. `acknowledge`를 실행하면 결과 화면에서 운영자 확인 및 다음 행동을 볼 수 있다. 회신 이메일을 남긴 사람에게는 `runpen.team@gmail.com`에서 직접 안내한다. 이메일 수신 여부를 본인 확인 근거로 사용하지 않는다.
2. 소셜 복귀로 본인 확인한 회원은 상태가 `verified`다. 지원 접수의 경우 가입 제공자의 소유권과 기존 가입 회원의 연결을 독립적으로 확인한 후에만 `recover`를 실행한다. 확인 자료는 기존 접근제한 지원 채널에 두고 이 접수에는 사건 참조만 기록한다. 증빙 불충분, 중복·불일치 시 보류한다. 비밀번호나 신분증 원본을 받지 않는다.
3. 구매 원장과 기존 환불 처리를 대조해 주문별 실제 결제액·기환불액·최초 지급량·잔량을 `review`에 전달한다. 구매가 없음을 확인한 경우에만 빈 주문 배열을 사용한다. 명령이 기존 이용권 정책의 주문별 가중치·원 단위 올림·기환불 상한을 적용한다. 앱과 연동된 유료 원장이 변경되면 새 안내와 선택이 필요하다. 외부 결제·환불 변동도 운영자가 다시 대조한다.
4. 이용자는 본인 확인 후 구매별 잔량과 예상 환불액을 보고 선택한다. 지원 경로에서는 같은 안내와 이용자의 명시적 선택을 확인하고 해당 견적 버전과 근거를 `support-choice`에 기록한다. 환불 선택 시 기존 환불 처리 건을 먼저 열어 본인·구매별 원장·지급 근거를 이관한 뒤 참조를 전달한다. 탈퇴 후 환불 문의에 필요한 거래 증빙은 기존 결제·환불 절차에서 관리한다.
5. `process`가 반환한 상태가 `processing`이거나 오류이면 같은 접수번호로 재실행한다. 한 번에 최대 다섯 묶음의 파일을 정리한다. 연결된 회원·개인 파일·사진의 삭제를 확인한 뒤 완료를 기록한다. DB 및 Auth 상태를 임의로 수정해 완료 처리하지 않는다. 완료 시각부터 30일 이후 조회는 즉시 만료되며 시간별 정리 작업이 신청 행을 삭제한다. 결과 링크·신청 증명·OAuth 코드는 로그에 남기지 않는다.

```sql
select * from withdrawal_private.operator_queue
where state <> 'completed'
order by first_reply_at nulls first, created_at;
```

## 운영자 명령

Node 24에서 `npm ci` 후 신뢰된 운영 환경에 `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`와 기존 앱 삭제용 `USAGE_IDENTITY_HMAC_KEY`를 공급한다. 서비스 키와 식별키는 브라우저 빌드에 전달하지 않는다. JSON은 접근제한 임시 파일로 준비한다.

```sh
node scripts/support/web-withdrawal.mjs acknowledge TICKET
node scripts/support/web-withdrawal.mjs recover TICKET verified-case.json
node scripts/support/web-withdrawal.mjs review TICKET orders.json
node scripts/support/web-withdrawal.mjs support-choice TICKET confirmed-choice.json
node scripts/support/web-withdrawal.mjs process TICKET refund-case.json
```

| 명령 | JSON 예시 |
| --- | --- |
| recover | `{"owner":"확인된 회원 UUID","reference":"지원 사건 참조"}` |
| review | `{"orders":[{"id":"주문 참조","paidKrw":1900,"refundedKrw":0,"granted":{"generation":10,"save":20},"remaining":{"generation":1,"save":1}}]}` |
| support-choice | `{"quoteId":"현재 quote_id","choice":"refund","reference":"고객 선택 근거 참조"}`. 환불 없이 진행하는 선택은 `without_refund`다. |
| process | 환불 이관 시 `{"reference":"환불 접수 참조"}`. 그 외에는 파일을 생략한다. |

## 운영 반영 순서

1. 기존 정책 사이트 전체 배포물과 호스팅 설정을 확보한다. Supabase Auth의 추가 Redirect URL에 정확히 `https://policies.alohalab.co.kr/delete-account`를 등록한다. 앱 주소 `runningart://auth/callback` 및 Google·카카오·네이버의 기존 Supabase Auth 콜백 등록을 유지한다.
2. 운영 DB의 가입·계정 삭제·Storage·pg_cron과 사용 중인 구매 원장 버전을 대조하고 `supabase/migrations/20261206041000_web_withdrawal_requests.sql`만 적용한다. `withdrawal_private`는 Data API 노출 스키마에 추가하지 않는다. SQL Editor에서 운영 목록, 예약 정리, 서비스 역할 전용 RPC 권한을 확인한다.
3. 기존 서버 전용 `ACCOUNT_DELETION_RECEIPT_KEY`와 Supabase 기본 환경변수, `WEB_WITHDRAWAL_ORIGIN=https://policies.alohalab.co.kr`를 설정하고 `web-withdrawal` 함수를 배포한다. 공개 접수용 `verify_jwt=false`와 본인 확인 단계의 Auth 서버 검증을 함께 사용한다.
4. 사이트의 기존 전체 배포물을 별도 스테이징 폴더에 복사한다. 공개 `EXPO_PUBLIC_SUPABASE_URL`과 `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`만 지정하고 `node scripts/build-web-withdrawal.mjs STAGING_DIRECTORY`를 실행한다. Cloudflare의 정책 도메인에 연결된 정적 자산 Worker `round-lab-7606`에서 New deployment를 열어 홈·세 약관·`delete-account.html`과 `withdrawal-assets/`가 포함된 전체 폴더를 업로드한다. 현재 운영 버전 ID를 먼저 기록하고 새 버전에서 확장자 없는 경로와 회사 홈페이지의 기존 탈퇴 링크 연결을 확인한다.
5. 스테이징에서 실등록된 세 제공자별 PKCE 복귀, 이메일 없는 회원, 같은 브라우저·다른 브라우저 조회, 운영자 처리와 환불 인계를 확인한 뒤 사이트를 전환한다. 장애 시에는 기존 사이트 배포로 되돌리고 DB의 기접수 건은 운영 목록에서 계속 처리한다. PR의 테스트는 외부 제공자 자격 증명이나 운영 계정을 사용하지 않는다.
