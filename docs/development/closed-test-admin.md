# 비공개 테스트용 RunPen 임시 백오피스

2026-12-19 사용자 확정. 단일 운영자, 두 메뉴만 제공한다. Android 앱·앱 결제 정책·기존 문의 처리는 수정하지 않는다. 임시 용도이므로 웹을 외부에 게시하지 않고 운영자 PC의 루프백 주소에서만 실행한다.

## 기능

| 메뉴 | 기능 |
| --- | --- |
| 사용자 관리 | 가입 완료 회원 수, 누적 생성/저장 횟수, 현재 접수 문의 수. 실제 사용자 UUID, 이메일 앞 최대 두 글자만, 가입일, 최근 로그인일, 누적 및 잔여 생성·저장권. 가입·로그인·생성·저장 기준 정렬. |
| 사용권 지급 | 사용자 선택, 기존 잔여량 확인 후 생성·저장 수량과 사유 입력, 확인·지급. 개별 지급 가능. 지급은 무료 지원용이고 유료 구매/환불 원장과 분리한다. |
| 문의 관리 | 목록에서 접수일·문의 번호·사용자 ID 및 마스킹 이메일·유형·제목 확인, 상세 본문 조회. 답변·처리상태 변경은 기존 Supabase 절차를 유지한다. 기존 문의 API에는 첨부 기능이 없다. |

가입자는 탈퇴 진행 중인 회원과 가입 미완료 Auth 계정을 제외한다. 최근 로그인은 Auth의 last_sign_in_at이며 앱 세션 활동(최근 접속)으로 해석하지 않는다. 문의 수는 삭제되지 않은 현 접수 건수다. 생성·저장 누적은 무료 수명 카운터와 현재 원장의 사용량을 합산하고, 총계에서 공유된 수명 카운터는 한 번만 합산한다. 이미 파기된 원장은 복원하지 않는다. 잔여량은 커밋된 이용 기준이며 미확정 예약은 차감하지 않는다. 신규 지급은 현재 잔량에 추가되도록 기존 정책보다 많이 사용한 경우 해당 종류의 음수 잔량만 상쇄한다. 사용권 정책·회원 동의가 비활성인 계정은 지급할 수 없다. 지급 이력은 비공개 테이블에 보존되며 탈퇴 시 대상자 이력도 삭제된다. 이력 화면/엑셀 다운로드/결제내역·지도·위치 조회·일괄 조작은 없다.

## 처음 한 번 준비 (DB 관리자)

현재 저장소의 [마이그레이션](../../supabase/migrations/20261219140000_closed_test_admin.sql)은 **2026-12-12 상용화 마이그레이션까지 적용된 스키마**에 대해 검증했다. 저장소와 실제 운영 이력은 다를 수 있어 먼저 아래 조건을 읽기 전용으로 확인한다. 기존 운영 DB는 일부 마이그레이션이 수동 적용됐다. 전체 `db push` 또는 실결제 활성화를 임시 백오피스의 선행 작업으로 실행하지 않는다.

```sql
select table_name,column_name from information_schema.columns
where table_schema='public' and
 ((table_name='usage_generation_credits' and column_name in ('extra_generations','extra_saves')) or
  (table_name='billing_purchase_receipts' and column_name in ('granted_at','generation_granted','save_granted','generation_spent','save_spent','refund_held')));
select pg_get_functiondef(to_regprocedure('public.usage_command_unchecked_result_expiry(uuid,text,uuid,text,text,jsonb,text)'));
```

위 조회에서 두 종류의 크레딧 컬럼 및 여섯 결제 컬럼, 실제 차감 함수에서 extra_generations/extra_saves 처리와 계정 삭제 보호를 확인한다. 차이가 있으면 중단하고 현재 DB 전용 SQL을 검토한다. 운영 적용과 실제 테스터 데이터에 대한 시험 지급은 별도 절차다. 기존 데이터/정책/실결제 설정을 유지한다.

1. 실제 사용 환경과 동일한 격리 DB에서 신규 SQL 및 권한 검사를 먼저 통과시킨다. 운영 적용 직전 대상 프로젝트·백업·이력을 확인한 뒤 **신규 마이그레이션 하나만** 적용한다. 적용 직후에는 관리자 권한이 비어 있어 접근할 수 없다.
2. Supabase Authentication > Users에서 운영자 전용 Auth 계정을 만든다. 일반 회원 계정과 분리하고 이메일을 확인 처리한 뒤 강력한 고유 비밀번호를 안전하게 보관한다. 앱 가입·회원 동의는 하지 않는다.
3. SQL Editor에서 위 운영자 UUID와 실제 비공개 테스트 종료 일시를 확인 후 등록한다. 아래는 자리표시자로 반드시 본인 값으로 바꾼다. 만료 일시를 변경하거나 계정을 교체할 때 DBA가 별도로 확인한다.
   
   ```sql
   insert into test_admin_private.operator(owner_id,expires_at)
   values ('<관리자 Auth UUID>'::uuid,'<비공개 테스트 종료 ISO 8601 시각>'::timestamptz);
   ```
   
   서버는 Auth의 현재 세션, 단일 권한의 만료일과 2단계 인증(AAL2)을 모든 개인정보 조회/지급 시 검증한다. 이메일 계정 로그인만으로 조회할 수 없다. 사용자 편집 metadata는 권한 기준이 아니다. DB 직접 접근·service_role 실행 권한도 제공하지 않는다.

## 실행 방법 (운영자 PC)

기존 프로젝트 개발 환경에서 앱 실행과는 별개로 아래 명령을 실행한다. 기존 `.env.local`의 `EXPO_PUBLIC_SUPABASE_URL`과 `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`만 사용하며 운영자가 다른 프로젝트를 지정할 때는 `RUNPEN_ADMIN_SUPABASE_URL`, `RUNPEN_ADMIN_SUPABASE_PUBLISHABLE_KEY`를 사용한다. Supabase Secret/service_role 키는 필요 없고 서버가 거부한다.

```sh
node --env-file=.env.local web/test-admin/server.mjs
```

브라우저에서 http://127.0.0.1:4317 을 열고 관리자 이메일/비밀번호로 로그인한다. 최초 로그인은 인증 앱(TOTP)에 표시된 설정 키를 등록하고 숫자 6자리를 입력한다. 이후에는 기존 인증 앱의 코드만 입력한다. 관리자 세션은 30분 후 만료된다. 사용자/문의 자료와 토큰은 영구 웹 저장소에 저장하지 않으며, 운영자 세션은 로컬 서버 메모리에서만 유지한다. 운영자는 작업 후 로그아웃하고 터미널에서 Ctrl+C로 종료한다. 서버를 외부 주소로 바인딩하거나 터널/프록시를 통해 노출하지 않는다.

추가 지급 응답이 불확실하면 **동일 요청 재시도**를 선택한다. DB의 요청 UUID 원장으로 중복 지급을 방지한다. 재로그인/닫기 후에는 이전 요청 UUID가 복구되지 않으므로 수량을 확인한 뒤 새 지급이 필요한지 판단한다.

## 테스트 종료

```sql
delete from test_admin_private.operator;
```

권한 등록만 제거한다(이미 지급한 이용권과 이력은 유지). 만료 시각이 지나도 동일하게 API가 거절된다. 해당 운영자 Auth 세션을 종료하고 로컬 서버를 끈다. 다시 사용해야 할 경우 명시적으로 권한과 만료일을 등록해야 한다.

## 검증

```sh
node --test tests/closed-test-admin.test.mjs
```

검사에는 합성 Auth 세션/AAL, 직접 접근 차단, 이메일 마스킹, 권한 만료/세션 삭제, 무료 사용권 중복 지급·기존 사용/결제 데이터 보존, 문의 조회, 서버의 출처 제약과 로그아웃이 포함된다. 실제 Supabase Auth 및 운영 DB 검증·사용자 실제 지급은 운영 준비 단계에서 별도로 수행한다.
