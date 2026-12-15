#!/usr/bin/env bash
# Run from a clean, disposable Android build checkout with the upload key mounted.
set -euo pipefail
cd "$(dirname "$0")/../.."
export EXPO_NO_DOTENV=1 APK_KIND=preview RUNPEN_PLAY_PRODUCTION=true
[[ "${RUNPEN_PLAY_INTERNAL_TEST:-false}" == false ]] || exit 1
[[ "${RUNPEN_VERSION_CODE:?}" =~ ^[1-9][0-9]{0,9}$ && "$RUNPEN_VERSION_CODE" -le 2100000000 ]]
[[ "${RUNPEN_KEYSTORE:?}" = /* && -f "$RUNPEN_KEYSTORE" ]]
: "${RUNPEN_KEY_ALIAS:?}" "${RUNPEN_STORE_PASSWORD:?}" "${RUNPEN_KEY_PASSWORD:?}"
node scripts/ci/handset-config.mjs
npm run prebuild:android
cd android
bash gradlew :app:bundleRelease -I ../scripts/ci/handset-signing.gradle -PreactNativeArchitectures=arm64-v8a,armeabi-v7a --no-daemon --max-workers=2
bundle=app/build/outputs/bundle/release/app-release.aab
python3 ../scripts/qa/check_r8.py app/build/outputs/mapping/release/mapping.txt --bundle "$bundle"
jarsigner -verify "$bundle"
keytool -printcert -jarfile "$bundle"
sha256sum "$bundle"
