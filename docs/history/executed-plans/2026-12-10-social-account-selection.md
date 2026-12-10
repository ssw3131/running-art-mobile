# 소셜 로그인 계정 전환 보완

- 실행 시작: 2026-12-10T23:55:21+09:00 (Asia/Seoul)
- 상태: 부분 완료 (구현·로컬 검증 완료, 실제 계정 전환·Android·설치 후속)
- 기록 유형: 실행 시작 시 계획 작성
- 요청: 구글 다른 계정 로그인/가입 불가 수정, 네이버·카카오도 확인

## 실행 전 계획

- 기존 다크모드 작업 폴더에서 이어서 수정해 기본 폴더의 별도 변경을 보존한다.
- 구글 기존 select_account와 운영 302 전달을 확인했으므로 설정 누락으로 단정하지 않는다. 계정 선택과 동의 확인을 함께 요청한다.
- 카카오 일반 로그인에도 prompt=login, 네이버 auth_type=reauthenticate를 적용한다.
- 기존 앱 계정이 연결된 로그인/가입 화면에서 다른 계정 로그인 진입을 제공한다. 로그아웃 실패 시 이동하지 않는다.
- 기존 러닝 보호·PKCE·계정 자료 분리를 유지하고 쿠키 전체 삭제/연동 해제/기록 삭제는 하지 않는다.
- 인증·화면 회귀와 타입/린트를 검사한다. 실제 사용자 로그인은 대신하지 않는다. main 병합·폰 설치는 이번 요청에 포함하지 않는다.

## 공식 근거 및 사전 확인

- https://developers.google.com/identity/openid-connect/openid-connect#authenticationuriparameters
- https://developers.kakao.com/docs/ko/kakaologin/rest-api
- https://developers.naver.com/docs/login/devguide/devguide.md (4.2)
- 운영 서버 302: Google select_account 및 consent select_account, Kakao login, Naver reauthenticate가 제공자 주소까지 전달됨. 개인 로그인/토큰 교환은 미실행.

## 실행 결과 및 검증

- providers.ts의 Google consent select_account, Kakao login, Naver reauthenticate를 로그인·가입 공통 적용.
- EntryLayout/EntryScreen에서 연결 계정이 있어도 명시적인 다른 계정 로그인 버튼 제공. SignupScreen은 로그아웃 성공을 확인한 뒤 로그인 화면으로 이동하며 실패·러닝 보호 시 기존 화면 유지.
- 인증 Node24개, 화면 Jest14개 통과. 실제 설치 SDK의 PKCE/제공자 옵션, 세 제공자 A→로그아웃→B 흐름, 취소/늦은 콜백/러닝 보호, 로그아웃 실패 시 이동하지 않음을 검사.
- npm run check 타입/린트, qa:review 및 git diff --check 통과. 기존 Android 가입 검사에서 문구 기반 탐색을 signup-switch-account 식별자로 맞췄으며 실행은 하지 않음.
- 첫 화면 검사는 이전 로그아웃 문구 기대1건 실패. 변경된 계정 전환 버튼 식별자로 갱신 후14개 통과. 첫 코드 검사는 작업 폴더 캐시 쓰기 권한으로 실패했고 쓰기 가능한 실행에서 통과.
- 실제 폰/브라우저에서 다른 개인 계정을 선택해 인증 완료하는 재현 검사는 미실행. Google 기존 select_account가 운영 서버까지 전달되므로 원인을 단순 옵션 누락으로 확정하지 않음.
- PR #126 초안에 추가하며 main 병합·추가 폰 설치는 하지 않음. 폰에는 이전 다크모드 커밋 cbfa00e가 설치돼 있음.

- 마지막 갱신: 2026-12-10T23:58:01+09:00
