# 러닝 결과 이미지 위치 제외 검증

2026-11-29 기획 커밋 9fbe0cc와 사용자가 승인한 병렬 작업 ①을 기준으로 정사각형 1080×1080, 세로형 1080×1920을 구현했다. 공유 화면의 이미지 탭은 종료 기록의 요약만 읽는다. 위치 요청·GPS 점·코스 스냅샷·역주소·지도 폴백 없이 거리, 활동 시간, 평균 페이스를 출력한다. 날짜와 닉네임은 기본 표시이며 각각 숨길 수 있다. 프로필 사진·칼로리 표시는 기획 회신 대상으로 두었다. 링크 탭에 들어가면 기존 지도와 경로 미리보기, 발급·열람 경로를 이용한다.

| 시안 | 기본 표시 | 닉네임·날짜 숨김 |
| --- | --- | --- |
| 정사각형 | [PNG](evidence/location-free-card-20261129/square-default.png) | [PNG](evidence/location-free-card-20261129/square-hidden.png) |
| 세로형 | [PNG](evidence/location-free-card-20261129/story-default.png) | [PNG](evidence/location-free-card-20261129/story-hidden.png) |

합성 코스 이름·좌표·링크가 들어간 종료 기록으로 실제 ShareCard를 React Native Web과 로컬 이미지 어댑터에서 렌더링했다. Chrome에서 3배 해상도로 촬영한 위 PNG 4개는 각 비율과 표시 선택이 일치했다. 외부 URL 요청 0건, PNG 청크는 IHDR·IDAT·IEND만 존재했다. [크기·SHA-256·표시 문자열·요청 수](evidence/location-free-card-20261129/web-results.json). 파일 검사와 화면 캡처는 웹 렌더 결과다.

Android S5 시나리오는 두 비율을 네이티브로 캡처하고, 격리 기기의 전용 수신 앱이 ACTION_SEND URI를 실제 열어 각 이미지의 바이트와 미리보기 캐시를 비교한다. 폴더 선택기에서 저장한 세로 PNG도 같은 첨부와 대조한다. 수신 앱에는 네트워크나 외부 저장 권한이 없다. 신규 시나리오의 실행 결과는 이 브랜치 PR의 Android 검사로 확인한다. 웹 렌더와 컴포넌트 테스트만으로 네이티브 첨부 성공을 판정하지 않는다.
