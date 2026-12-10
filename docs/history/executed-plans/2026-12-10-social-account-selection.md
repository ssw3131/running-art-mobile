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

## 휴대폰 반영 후속

- 시작: 2026-12-11T00:08:07+09:00
- 사용자 휴대폰 반영 요청으로 PR #126 3948f66 독립 실행 APK를 기존 Handset APK로 빌드하고 SM-A600N에 기존 서명으로 자료 유지 업데이트한다. 기존 키 자동 사용 허가를 유지하며 값은 출력하지 않는다.
- main 병합·AAB·에뮬레이터·사용자 대신 로그인/약관 동의·개인 기록 열람은 하지 않는다.

### 휴대폰 반영 결과

- 완료: 2026-12-11T00:29:57+09:00
- Handset APK 48576413539 성공. 정확한 PR #126 커밋3948f66, preview/OpenGL/ARM32 및 원본 해시를 확인하고 기존 설치 서명과 일치하는 키로 호환 사본을 서명했다. 서명 외 모든 ZIP 항목 해시 일치 확인.
- SM-A600N(52000673c03aa5d9) 업데이트 Success. versionCode219078633, UID10003, 최초 설치2026-10-03 11:39:01 유지. 앱 삭제/자료 초기화 없음.
- 앱 실행 Status ok 및 실제 Google·카카오·네이버 로그인 화면 표시 확인. 초기 화면이 꺼져 있어 깨운 뒤 로딩 완료를 확인했다. 실제 계정 선택/로그인/회원가입 동의는 대신하지 않음.
- 설치 파일: 기본 폴더 build/social-login-pr126-phone/runpen-pr126-3948f66-219078633-legacy.apk. 공개 저장소에 실제 폰 캡처를 올리지 않음.
- main 병합·AAB·에뮬레이터 없음. 실제 다른 개인 계정 전환 완료는 사용자 후속.

## 2026-12-11T08:23:58+09:00 재현 실패 후 후속 계획

- 사용자가 설치 후에도 세 SNS가 기존 계정을 재사용한다고 확인. 기존 옵션 전달 검증을 실제 해결 증거로 해석하지 않는다.
- Android Expo WebBrowser는 공유 Custom Tabs이며 preferEphemeralSession은 기본 iOS 전용이다. 공식 Chrome Ephemeral Custom Tabs를 Android에 연결하여 브라우저 세션 쿠키를 격리한다. Google/Kakao/Naver 모두 동일한 격리 세션 경로를 사용한다.
- 지원 브라우저를 실제 조회해 고정하고 미지원이면 업데이트 안내로 중단하며 공유 세션으로 조용히 대체하지 않는다. iOS는 기존 공식 preferEphemeralSession 사용. 일반 링크는 영향 없음.
- Expo 설치 후 재현 가능한 버전/해시 검사 패치, buildFromSource 명시와 네이티브 지문에 포함. PKCE·취소·콜백은 기존 Expo 흐름 유지. 실제 사용자 계정 선택·동의는 대신하지 않는다.
- 근거: https://developer.chrome.com/docs/android/custom-tabs/guide-ephemeral-tab 및 https://docs.expo.dev/versions/latest/sdk/webbrowser/

### 격리 세션 구현·로컬 검증

- Expo WebBrowser57.0.3의 해시 고정 설치 패치로 AndroidX Browser1.9.0, preferEphemeralSession 필드와 지원 브라우저 선택/실제 실행 시 재검사를 연결했다. buildFromSource를 명시하고 일반 링크는 기존 동작을 유지한다.
- 인증29개 및 가입 화면14개 통과. 타입/린트, qa:review, diff 검사 통과. iOS private 요청·Android 미지원 시 공유 창 차단·콜백/취소·패치 idempotence/상류 변경 거부 검사 포함. 네이티브 컴파일·폰 표시 확인은 다음 단계다.
