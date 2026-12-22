#!/bin/bash
# Build signed APK for Pro Football 2026 without Gradle:
# javac -> d8 -> aapt2 -> zip -> zipalign -> apksigner
set -euo pipefail

ROOT=/home/z/my-project/football-app
TOOLS=$ROOT/tools
JDK=$TOOLS/jdk-dl/jdk-17.0.21.1+2
BT=$TOOLS/bt-dl/android-14
PLATFORM_JAR=$TOOLS/plat-dl/android-34/android.jar
AND=$ROOT/android
BUILD=$ROOT/android/build
OUT=/home/z/my-project/download/ProFootball2026.apk

export JAVA_HOME=$JDK
export PATH=$JDK/bin:$PATH

echo "== 0) prepare =="
rm -rf "$BUILD"
mkdir -p "$BUILD"/{classes,.dex,res,res-flat,assets}
rmdir "$AND/res/mipmap-anydpi-v26" 2>/dev/null || true

echo "== 1) compile java =="
javac -source 8 -target 8 -bootclasspath "$PLATFORM_JAR" -classpath "$PLATFORM_JAR" \
  -d "$BUILD/classes" \
  "$AND/java/com/zai/profootball26/MainActivity.java" 2>&1 | grep -v "bootstrap class path" || true
[ -f "$BUILD/classes/com/zai/profootball26/MainActivity.class" ] || { echo "javac failed"; exit 1; }

echo "== 2) dex =="
"$BT/d8" --release --min-api 24 --lib "$PLATFORM_JAR" \
  --output "$BUILD/.dex" $(find "$BUILD/classes" -name '*.class')
[ -f "$BUILD/.dex/classes.dex" ] || { echo "d8 failed"; exit 1; }

echo "== 3) compile resources =="
"$BT/aapt2" compile --dir "$AND/res" -o "$BUILD/res-flat" 

echo "== 4) link resources =="
"$BT/aapt2" link \
  -o "$BUILD/base.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$AND/AndroidManifest.xml" \
  --min-sdk-version 24 --target-sdk-version 34 \
  --version-code 1 --version-name 1.0.0 \
  "$BUILD"/res-flat/*.flat

echo "== 5) pack assets + dex =="
cp "$ROOT/dist/index.html" "$BUILD/assets/index.html"
cd "$BUILD"
zip -q -j base.apk .dex/classes.dex
zip -q -r base.apk assets

echo "== 6) zipalign =="
"$BT/zipalign" -f 4 base.apk aligned.apk

echo "== 7) sign =="
if [ ! -f "$AND/debug.keystore" ]; then
  keytool -genkeypair -keystore "$AND/debug.keystore" -alias androiddebugkey \
    -storepass android -keypass android -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Pro Football 2026 Debug,O=ZaiSports,C=US" >/dev/null 2>&1
fi
"$BT/apksigner" sign --ks "$AND/debug.keystore" --ks-pass pass:android \
  --ks-key-alias androiddebugkey --out "$OUT" aligned.apk

echo "== 8) verify =="
"$BT/apksigner" verify --print-certs "$OUT" | head -5
ls -la "$OUT"
echo "APK BUILD OK: $OUT"
