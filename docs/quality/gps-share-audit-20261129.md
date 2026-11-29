# GPS 수신·동기화 대기·외부 경로 점검

기준은 main `491007c`와 [출시 준비 요청 ③](https://github.com/ssw3131/running-art-mobile/blob/9fbe0cc/docs/planning/launch-readiness.md)이다. 고객 정보 없이 합성 러닝, 메모리 SQLite, 격리 PostgreSQL(PGlite), Android 16 전용 에뮬레이터에서 실행했다.

공개 링크 관련 관측과 당시 명령은 이 점검 시점의 기록이다. 이후 공개 경로 링크 종료 결정에 따른 앱·서버 동작과 실행 명령은 [후속 검증](../history/executed-plans/2026-11-29-2047-retire-public-run-links.md)에 있다. GPS 수신 및 개인 백업 검사는 계속 실행한다.

## PC에서 관측한 좌표와 업로드

Node 24의 새 SQLite에 앱 마이그레이션을 적용했다. 실제 러닝 컨트롤러·저장소·동기화 엔진을 호출했고, 위치 드라이버와 네트워크 전송 대상은 합성 대역을 사용했다. 다음 시각은 합성 러닝 시작 후 경과 시간이다.

| 관측 시점 | 뒤이어 전달한 콜백 | 마지막 저장 좌표 시각 / 총점 | 이번 러닝의 업로드 대기 |
|---|---|---|---|
| 1초 좌표 기록 후 일시정지 | 2초 좌표 | 1초 / 1점 | 0건 |
| 재개 후 3초 좌표 기록, 드라이버가 권한 상실을 보고해 중단 | 4초 좌표 | 3초 / 2점 | 0건 |
| 중단된 기록을 종료 | 5초 좌표 | 3초 / 2점 | 1건 |
| 동기화 ON 상태에서 완료 기록 전송 후 재동기화 | 추가 콜백 없음 | 전송 파일에 1초·3초 두 점 | 0건. 두 번째 업로드 0건 |

별도 시나리오에서 이전에 완료한 기록 1건과 현재 일시정지 중인 기록 1건을 함께 두었다. 동기화를 실행하자 이전 기록만 전송됐다. **러닝 일시정지와 Android 위치 권한 철회는 백업 동의 철회가 아니다.** 이 결과는 앱 기록·업로드 여부에 대한 검사이며 네이티브 센서의 마지막 측정 시점은 단정할 수 없다.

## Android 16에서 관측한 좌표

API 36.1 Google APIs x86_64 전용 AVD에서 비행기 모드와 Wi-Fi 끄기를 확인한 뒤 앱의 위치 드라이버, Expo 백그라운드 작업, 러닝 컨트롤러와 실제 SQLite를 연결했다. 합성 회원의 러닝 1건을 사용했다. 점 수는 저장된 점이다. `last_timestamp`와 `last_saved`는 각각 앱이 처리한 마지막 입력과 저장된 마지막 점의 시각이다.

| 구간 | 위치 주입 후 저장된 점 | 이번 러닝의 백업 대기 | 마지막 입력·저장 시각 |
|---|---|---|---|
| 일시정지 직후부터 합성 좌표 3개 추가 | 1 → 1 | 0 → 0 | 두 값 모두 동일 |
| 재개 후 세 위치 권한 철회, 좌표 3개 추가 | 2 → 2 | 0 → 0 | 철회 직전과 재진입 전 값이 동일 |
| 앱 재진입 후 중단 상태에서 좌표 3개 추가 | 2 → 2 | 0 → 0 | 두 값 모두 동일 |
| 권한 복원·재개·종료 후 좌표 3개 추가 | 3 → 3 | 1 → 1 | 두 값 모두 동일 |

철회 직후 SQLite에는 `running`이 남았고, 앱을 다시 열자 `interrupted`로 바뀌었다. 그사이 추가 저장은 0건이었다. OS의 대략·정확·백그라운드 위치 권한은 `dumpsys package`에서 각각 false였다. 종료 1건은 백업 대기열에 남았다. [관측 시각·권한 원본](evidence/gps-share-audit-20261129/android-36-1.json)

**로컬 재현.** [시험용 진입점](evidence/gps-share-audit-20261129/qa-gps-local.js.txt)을 저장소 루트의 임시 `qa-gps-local.js`로 복사해 `expo export:embed --platform android --entry-file qa-gps-local.js --dev false`로 번들을 생성한다. 테스트용 APK에 번들을 포함해 새 AVD에 설치한다. 이번에는 preview `7c06f7090d23`에 보관 중인 x86_64 라이브러리를 추가해 시험용 키로 서명했다. 원본 ARM APK 단독으로는 이 AVD에서 React Native를 시작하지 못했다. 두 네이티브 보관본의 ARM64 React Native 라이브러리 해시 일치를 확인했다.

위치 권한을 허용하고 합성 출발 위치를 설정한 다음 START → PAUSE → RESUME → OS 위치 권한 철회 → 앱 재실행 → 권한 복원 → RESUME → FINISH 순으로 진행한다. 각 구간에서 `adb emu geo fix`로 2.2초 간격의 좌표 3개를 주입한다. 매번 `gps-audit.db`에서 `running_sessions.status, point_count, last_timestamp, dirty`와 `MAX(running_points.timestamp)`를 읽는다. 이 시험 번들은 계정이나 서버에 연결하지 않는다. 실제 폰의 센서·배터리, API 29와 로그인 포함 전체 앱 시나리오는 미검증이다.

## 정식 앱을 이용한 격리 CI

격리 API 36 전체 검사 `S0-06-gps`는 회원 fixture로 기존 합성 러닝을 재개하고 에뮬레이터 GPS를 주입한다. 일시정지와 종료 직후 각각 좌표 2개를 추가해 저장된 점 수, 마지막 입력 시각, 마지막 저장 시각, 해당 기록의 전송 대기 상태가 유지되는지 확인한다. 별도 구간에서는 대략·정확·백그라운드 위치 권한을 실제로 철회하고 `dumpsys package`로 세 권한이 모두 해제됐는지 확인한다. 철회 직전·직후·추가 좌표 주입·앱 재진입 후를 각각 기록한다. 앱이 중단을 감지하기 전 전달될 수 있는 콜백까지 관측하며 원래 권한을 복원한 뒤 완주한다.

GitHub의 Verify를 이 브랜치에서 `suite=android`, `android_scenario=full`로 실행한다. `android-36` 산출물 안의 `gps-reception.json`에서 상태별 `point_count`, `last_timestamp`, `last_saved`, `pending_backup`과 권한값을 대조한다. 전송 대기 수는 이번 러닝만 집계하며, Android 에뮬레이터의 자동 백업 설정은 OFF다. 실제 전송 파일 비교는 앞의 ON 시나리오 결과다. 로컬에는 전용 루프백 회원 서버가 없어 정식 앱의 로그인 시나리오는 원격 CI 대상이다. PR의 격리 DB·API 작업은 통과했다. 계정 소유자 제한으로 GitHub가 API 29·36 작업을 취소해 필수 검사와 main 병합은 대기 중이다. [Verify 실행](https://github.com/ssw3131/running-art-mobile/actions/runs/46159712518)

## 공유 진입점과 독립 검증

| 경로 | 현재 동작 | 격리 검증·회신 후 판단 지점 |
|---|---|---|
| 앱 상세 및 공유 탭 | 기록 상세는 본인 링크를 조회한다. 공유 플랫폼의 링크 탭은 계정·완료 기록 등 조건을 충족하고 기존 링크가 없으면 자동 발급한다. 복사·웹 열기·시스템 공유는 별도 동작이다. | Jest에서 새 링크 탭의 자동 발급, 기존 링크 열 때 재발급 0회, 복사 동작을 검증했다. |
| 기존 앱의 서버 발급 | 선택한 완료 기록을 소유자 전용 기록·Storage에 동기화한 후 `publish_run_share`로 공개 사본을 만든다. 자동 백업을 꺼도 명시한 기록의 링크 준비는 전송할 수 있다. | 현재 RPC를 회원 역할로 직접 호출해 발급·재전송 시 같은 토큰을 확인했다. 새 앱의 UI를 변경해도 기존 앱은 이 RPC를 호출할 수 있다. |
| 공개 웹 및 직접 조회 | 웹의 `#r/<token>`은 공개 설정을 불러온 뒤 `read_run_share`를 호출한다. 같은 RPC는 웹 화면을 거치지 않아도 유효한 토큰으로 익명 조회할 수 있다. | 공개 사본에 기록 요약·실제 경로·계획 경로·목표 윤곽이 들어간다. 업로드와 공개 발급, 공개 열람을 별개로 점검했다. |
| 공유 사본 | `public.run_shares`에는 소유자·러닝별 공개 사본과 토큰이 있다. | 출시 검토 시 권한 있는 운영자의 행 수·사본 바이트 집계만으로 규모를 확인할 수 있다. 이번 점검은 격리 fixture만 읽었다. |
| GPX 전달 | 저장 코스 또는 추천 코스 상세에서 선택한 코스 좌표·출발점을 GPX로 직렬화하고 앱 캐시에서 Android 공유 창으로 전달한다. | 서버 토큰이나 웹 링크와 독립된 파일이다. GPX 처리 범위는 기획 회신 대상이다. 이미 다른 앱이 받은 사본은 링크 제어로 회수할 수 없다. |

SQL fixture는 두 savepoint 안에서만 권한을 바꾸었다. **발급만 닫으면 과거 유효 링크는 열리고, 열람만 닫으면 기존 링크 열람이 거부되는 동안 새 토큰 발급은 가능했다.** 공개 함수 권한을 복원하고 전체 fixture를 롤백했다. 운영 서버 호출·링크 차단·사본 삭제는 시행하지 않았다. [공유 앱 계약](../development/run-link-sharing.md) · [GPX 파일 계약](../development/gpx-export.md)

## 점검 당시 실행한 명령

```sh
node --test tests/running-gps-sync-boundaries.test.mjs tests/running-controller.test.mjs tests/run-share-sync.test.mjs tests/run-sharing.test.mjs tests/course-gpx.test.mjs
node scripts/qa/run-sharing-server.mjs
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath tests/components/run-share-card.test.tsx
```

11월 29일 로직·SQLite 36개, 공유 UI 3개, PGlite의 권한·복구·롤백 검사를 통과했다.

## 가입 병합 후 Android 36 화면 재검사

가입을 합친 커밋 c3dff91에서 GPS 단계는 통과했다. 이후 홈 화면 촬영을 준비하던 두 회차에서 각각 18개의 원본 PNG가 연속으로 실패했다. 두 SystemUI 덤프 모두 데모 모드가 켜져 있었고, 합성 이동통신 구독 999는 서비스 범위 밖과 신호 레벨 0을 유지했다. 첫 회차의 Android 29 홈 UI 덤프 시간 초과는 같은 커밋의 두 번째 회차에서 통과했다. [첫 Android 36 검사](https://github.com/ssw3131/running-art-mobile/actions/runs/46213423587/job/141192041865) · [두 번째 검사](https://github.com/ssw3131/running-art-mobile/actions/runs/46213423587/job/141203382280) · [Android 29 재검사](https://github.com/ssw3131/running-art-mobile/actions/runs/46213423587/job/141203382121)

Android 16 SystemUI는 합성 구독을 생성하고 구독별 연결 상태를 갱신한다. 두 회차에서 같은 ID의 표시가 초기값에 머물러 격리 에뮬레이터의 시각 검사에 구독을 한 번 교체하는 절차를 추가했다. 앱의 위치 권한이나 GPS 모델을 변경하지 않는다. 최종 화면 판정에는 기존 기준 PNG, 원본 픽셀과 12초 기한을 적용한다. [Android SystemUI 구현](https://android.googlesource.com/platform/frameworks/base/+/android-16.0.0_r1/packages/SystemUI/src/com/android/systemui/statusbar/pipeline/mobile/data/repository/demo/DemoMobileConnectionsRepository.kt)
