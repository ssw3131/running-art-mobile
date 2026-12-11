# 2026-12-11 PR 통합 APK 공개 검증

PR #126·#127과 main 검사를 마친 `93f4761adcd6523dfb2e3c47b517fd0b59c79a0f`로 독립 실행 preview219157019를 만들고 [GitHub 릴리스](https://github.com/ssw3131/running-art-mobile/releases/tag/v0.1.0-preview.20261211.219157019)에 공개했다. 공개 시각은 2026-12-11T22:11:34+09:00(Asia/Seoul), 인증 없는 전체 다운로드 검증 종료는 2026-12-11T22:12:06+09:00(Asia/Seoul)다.

## 설치 파일

[APK 다운로드](https://github.com/ssw3131/running-art-mobile/releases/download/v0.1.0-preview.20261211.219157019/runpen-preview-93f4761adcd6-219157019.apk) · [설치 안내](https://github.com/ssw3131/running-art-mobile/releases/download/v0.1.0-preview.20261211.219157019/INSTALL-ko.txt). 신규 설치 또는 같은 기본 GitHub 서명 앱의 업데이트용이다. PC 호환 서명(legacy) 키는 클라우드에 없어 이번에는 해당 APK를 제공하지 않는다. 서명이 다른 기존 앱을 삭제하도록 안내하지 않는다.

- source: `93f4761adcd6523dfb2e3c47b517fd0b59c79a0f`, versionCode `219157019`(앞선219133027보다 큼), 앱 ID `com.runningart.mobile.dev`.
- ARM64/ARMv7·OpenGL, 내장 JS, non-debuggable. Metro 없이 실행하며 온라인 기능에는 인터넷이 필요하다.
- 서명 SHA256: `3cf9c514017fea99214bce3ad62b5ddfe36cd5271e129c2c7a2019037f96b179`.
- APK: `runpen-preview-93f4761adcd6-219157019.apk`, 119082169바이트, SHA256 `8d08944994da794a90397925a8dfb73c3137afb18f0f1b7fbb5f18776c290251`.

## 검증 근거

- #126 [전체48768669425](https://github.com/ssw3131/running-art-mobile/actions/runs/48768669425), #127 [전체48777647949](https://github.com/ssw3131/running-art-mobile/actions/runs/48777647949): fast/API/Android29 9단계/Android36 17단계/verification-gate 통과, 자료 보존·cleanup·네 화면 차이0. #127 통합 로컬 fast는 Node729통과/1제외·Jest348개 및 타입/린트·서버·정책/OpenAPI 통과.
- [제품 main48786245035](https://github.com/ssw3131/running-art-mobile/actions/runs/48786245035): PR과 tree891c76f3070b0264da6e33c97a5c5ef8ff5ec86b 일치·검증 증거 재사용·verification-gate 통과.
- [Handset APK48786869760](https://github.com/ssw3131/running-art-mobile/actions/runs/48786869760): preview 소스를 위 SHA에 고정, 타입/린트·native 생성·서명 빌드·apksigner/aapt 기반 서명/ID/버전/ABI/non-debuggable·내장 JS 검사를 통과했다. 서명키 정리 단계도 성공했다. 로컬에서는 ZIP 해시와 metadata·APK 바이트·두 ABI·내장 JS를 대조했다.
- 원본 artifact16523114104 ZIP SHA256 `3a17dd044a086171bdce74b73cb284771f6ac63801f7d96683dd4ed2592178b0`. Actions 원본은7일 보관이고 공개 Release 자산은 별도다.

## 업로드·공개 다운로드

CLI는 릴리스 초안478203459 생성 후 uploads.github.com에서401 Bad credentials로 파일 업로드에 실패했다. 저장소 API 인증은 정상이고 초안 자산0개를 확인했다. [일회성 업로드48789491593](https://github.com/ssw3131/running-art-mobile/actions/runs/48789491593)은 임시 브랜치0008946에서 작업 토큰의 actions:read·contents:write로 검증 산출물을 받아 커밋·파일명·크기·해시를 고정 검사한 뒤 초안에4개만 업로드했다. main 워크플로·서명 환경은 변경하지 않았고 임시 원격/로컬 브랜치는 제거했다. 코드와 커밋 patch는 로컬 검증 자료로 보존했다.

공개 전 서버 자산4개의 이름·크기·digest 일치를 확인했다. 공개 후 태그가 정확한 APK 소스를 가리키는 것을 확인하고 아래4개를 인증 헤더 없이 끝까지 다운로드해 모두 HTTP200·바이트·SHA256 일치를 확인했다. 이전 릴리스/자산은 보존했다.

| 파일 | 바이트 | SHA256 |
| --- | ---: | --- |
| `INSTALL-ko.txt` | 1345 | `d30985e4c8836b45335b47a9b125b2c6917dd631e5b62e8efa543e93195c8516` |
| `metadata.json` | 2243 | `764ec52a658a9c8fb9c55ec4025f6f89503f0660e5a58ea2bbbf1c68c04657cb` |
| `runpen-preview-93f4761adcd6-219157019.apk` | 119082169 | `8d08944994da794a90397925a8dfb73c3137afb18f0f1b7fbb5f18776c290251` |
| `runpen-preview-93f4761adcd6-219157019.apk.sha256` | 108 | `e70552ad0c9a8b263adef013f731dfd7777fad8e8b858002d1ae91b35a2e35f2` |

## 범위와 보존

다크 배경·SNS 세션 분리, 지도 아이콘/스위치·추천 추가 탐색·생성 러너 애니메이션이 포함된다. 이번 APK의 실제 휴대폰 설치, 개인 계정 재선택, 야외 GPS·장시간 성능 검사는 수행하지 않았다. 이전 PR 작성자의 폰 설치·서버 배포와 이번 파일의 검증을 구분한다. 앞선 PR126 UI 계층 실패는 최종 실행에서 미재현이나 근본 원인을 해결한 것으로 단정하지 않는다.

원본 ZIP·배포4파일·공개 다운로드 사본/영수증·릴리스 응답·일회성 업로드 코드를 `.cache/pr-integration`에 보존했다. 개인 기기 화면·계정/위치 자료·서명키·관리 자격 증명은 공개 자산에 포함하지 않았다. [실행 기록](../history/executed-plans/2026-12-11-pr126-127-integration.md)을 따른다. 이 빌드 이후 마무리 PR은 기록과 다운로드 안내만 변경하며 APK를 다시 빌드하지 않는다.
