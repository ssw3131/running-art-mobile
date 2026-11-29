# 러닝 결과 이미지 위치 제외 검증

2026-11-29 기획 커밋 9fbe0cc와 사용자가 승인한 병렬 작업 ①을 기준으로 정사각형 1080×1080, 세로형 1080×1920을 구현했다. 공유 화면의 이미지 탭은 종료 기록의 요약만 읽는다. 위치 요청·GPS 점·코스 스냅샷·역주소·지도 폴백 없이 거리, 활동 시간, 평균 페이스를 출력한다. 날짜와 닉네임은 기본 표시이며 각각 숨길 수 있다. 프로필 사진·칼로리 표시는 기획 회신 대상으로 두었다. 이 단계에서 유지했던 링크 탭은 후속 [공개 경로 링크 종료](../history/executed-plans/2026-11-29-2047-retire-public-run-links.md)에서 제거했다.

| 시안 | 기본 표시 | 닉네임·날짜 숨김 |
| --- | --- | --- |
| 정사각형 | [PNG](evidence/location-free-card-20261129/square-default.png) | [PNG](evidence/location-free-card-20261129/square-hidden.png) |
| 세로형 | [PNG](evidence/location-free-card-20261129/story-default.png) | [PNG](evidence/location-free-card-20261129/story-hidden.png) |

합성 코스 이름·좌표·링크가 들어간 종료 기록으로 실제 ShareCard를 React Native Web과 로컬 이미지 어댑터에서 렌더링했다. Chrome에서 3배 해상도로 촬영한 위 PNG 4개는 각 비율과 표시 선택이 일치했다. 외부 URL 요청 0건, PNG 청크는 IHDR·IDAT·IEND만 존재했다. [크기·SHA-256·표시 문자열·요청 수](evidence/location-free-card-20261129/web-results.json). 파일 검사와 화면 캡처는 웹 렌더 결과다.

## Android 외부 첨부·폴더 저장 실측

전용 Android API 36 에뮬레이터에서 비행기 모드를 켜고 Wi-Fi를 끈 상태로 실제 카드 화면을 열었다. 합성 기록은 테스트 러너, 5.08 km, 활동 시간 00:30:00, 평균 페이스 5:54 /km로 준비했다. 좌표·안내 경로를 조회하거나 링크 탭을 열면 오류를 내는 격리 저장소와 테스트 계정·라우터를 사용했다. 앱 화면, 이미지 디코딩, view-shot 캡처, 파일 보관, 공유 및 저장은 브랜치 코드를 실행했다. 기존 preview 네이티브 런타임 및 같은 버전의 에뮬레이터용 라이브러리로 오프라인 QA APK를 구성했다.

| 형식 | Android 외부 앱이 받은 파일 | Pictures에 저장한 파일 | 바이트 수 |
| --- | --- | --- | ---: |
| 정사각형 1080×1080 | [첨부 PNG](evidence/location-free-card-20261129/android/square-external.png) | [저장 PNG](evidence/location-free-card-20261129/android/square-saved.png) | 149,727 |
| 세로형 1080×1920 | [첨부 PNG](evidence/location-free-card-20261129/android/story-external.png) | [저장 PNG](evidence/location-free-card-20261129/android/story-saved.png) | 197,691 |

Android 공유창에서 전용 수신 앱을 선택하고, 이 앱이 콘텐츠 URI로 읽은 파일과 앱 미리보기 캐시를 대조했다. 같은 기록의 두 비율을 Android 시스템 폴더 선택기로 각각 Pictures에 저장하고, 저장 파일도 다시 읽었다. 두 비율 모두 미리보기·첨부·저장본의 바이트가 일치했다. 저장된 PNG에는 IHDR·IDAT·IEND·sBIT·sRGB만 있었다. [해시·크기·청크](evidence/location-free-card-20261129/android/results.json), [정사각형 수신 확인](evidence/location-free-card-20261129/android/square-receipt.json), [세로형 수신 확인](evidence/location-free-card-20261129/android/story-receipt.json).

Jest 구성 요소 검사 49개 묶음, 테스트 301개가 통과했다. 이미지 탭에서 지도·역주소 호출이 0회인 것은 구성 요소 검사와 위 Chrome 요청 관측으로 확인했다. 기존 전체 앱 Android 29·36 S5 시나리오에도 외부 수신 및 저장 검사를 넣었다. 최초 PR CI는 GitHub의 소유자 계정 제한으로 취소됐다. [Verify 실행 기록](https://github.com/ssw3131/running-art-mobile/actions/runs/46159878413).
