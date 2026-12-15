# PC에서 Play 내부 테스트 번들 마무리

대상은 RunPen 219397589 (0.1.0)의 DEX 난독화 1% 경고다. 2027년 2월 전 새 번들에서 25% 이상과 경고 해소를 확인한다. R8의 이름 변경 건수는 Play 비율을 대신할 수 없다.

[Alpha 219506574](../history/executed-plans/2026-12-15-1224-android-r8.md)는 기존 Alpha 설정으로 서명했고 두 결제 모드를 모두 껐다. 아래 구매·복구 검증에는 격리 설정으로 만든 별도 번들을 사용한다.

## Windows 준비

- PR 병합과 필수 검사 성공 후 Android SDK·JDK 17·Node 24.21·Python 3을 사용할 수 있는 깨끗한 PC 빌드 폴더에서 실행한다. 기존 작업 중인 폴더나 서명키를 삭제하지 않는다.
- [내부 테스트 구매 절차](play-test-purchase.md)의 격리 서버 공개 설정과 테스트 계정을 준비한다. 지도·코스 검증에 사용할 EXPO_PUBLIC_MAPTILER_API_KEY와 EXPO_PUBLIC_ROAD_BASE_URL도 설정한다. 별도 테스트 기기에서 같은 격리 환경의 기존 설치본을 사용한다. 운영용 play-bundle.sh는 실판매 빌드를 선택하므로 이 테스트에 사용하지 않는다.
- 기존 Play 업로드 키의 절대 경로와 별칭, 비밀번호는 PC의 안전한 세션에만 설정한다. RUNPEN_VERSION_CODE는 Play 전체 트랙의 최대 코드보다 큰 미사용 정수로 정한다. 비밀값을 Git이나 채팅으로 전송하지 않는다.

```powershell
git switch main
if ($LASTEXITCODE) { throw 'switch failed' }
git pull --ff-only origin main
if ($LASTEXITCODE) { throw 'pull failed' }
$env:EXPO_NO_DOTENV = '1'
$env:APK_KIND = 'preview'
$env:RUNPEN_PLAY_PRODUCTION = 'false'
$env:RUNPEN_PLAY_INTERNAL_TEST = 'true'
foreach ($key in 'RUNPEN_KEYSTORE','RUNPEN_KEY_ALIAS','RUNPEN_STORE_PASSWORD','RUNPEN_KEY_PASSWORD','RUNPEN_VERSION_CODE','EXPO_PUBLIC_SUPABASE_URL','EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY','EXPO_PUBLIC_COMPUTE_BASE_URL') {
  if (!(Test-Path "Env:$key")) { throw "Missing $key" }
}
if ($env:RUNPEN_VERSION_CODE -notmatch '^[1-9][0-9]{0,9}$' -or [long]$env:RUNPEN_VERSION_CODE -le 219397589 -or [long]$env:RUNPEN_VERSION_CODE -gt 2100000000) { throw 'Invalid version code' }
npm ci
if ($LASTEXITCODE) { throw 'npm ci failed' }
npm run prebuild:android
if ($LASTEXITCODE) { throw 'prebuild failed' }
Push-Location android
try {
  .\gradlew.bat :app:bundleRelease -I ../scripts/ci/handset-signing.gradle --no-daemon --max-workers=2
  if ($LASTEXITCODE) { throw 'bundle failed' }
} finally { Pop-Location }
$aab = 'android/app/build/outputs/bundle/release/app-release.aab'
$map = 'android/app/build/outputs/mapping/release/mapping.txt'
python scripts/qa/check_r8.py $map --bundle $aab
if ($LASTEXITCODE) { throw 'R8 check failed' }
jarsigner -verify $aab
if ($LASTEXITCODE) { throw 'signature check failed' }
keytool -printcert -jarfile $aab
Get-FileHash $aab
```

## 업로드와 검증

1. 출력 인증서 SHA-256을 Play Console의 업로드 키 인증서와 대조한다. AAB·mapping.txt·해시와 커밋을 버전 코드별 비공개 폴더에 보관한다. 매핑은 다음 빌드에서 덮어써진다.
2. 일치할 때만 내부 테스트 트랙에 올린다. Play 앱 서명으로 설치한 기존 앱 위에 Play에서 업데이트한다. 서명 불일치 시 기존 앱을 지우지 말고 배포 경로와 인증서를 확인한다.
3. 기존 로그인·기록 유지, 재실행, 지도와 경로 표시, 코스 생성·저장, GPS 백그라운드 기록·음성 안내, 라이선스 테스터의 테스트 카드 결제와 복구를 확인한다. 실제 과금이나 운영 트랙 승격은 하지 않는다.
4. 새 버전 분석 완료 후 영향을 받는 번들 목록과 난독화율, 비정상 종료를 확인한다. 경고가 남으면 해당 버전 코드와 결합된 R8 규칙(configuration.txt), 매핑을 검토한다. 앱 전체를 보존하는 규칙은 추가하지 않는다.
