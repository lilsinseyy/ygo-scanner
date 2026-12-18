#!/usr/bin/env bash
# Probelauf des Schlüsselwechsels mit Wegwerf-Schlüsseln (keine echten Schlüssel, keine Secrets):
# signiert mit genau dem Skript des echten Builds (android-signing/rotate-sign.sh).
set -euo pipefail
build_tools=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
export PATH="$build_tools:$PATH"
echo "apksigner $(apksigner version 2>/dev/null) aus $build_tools"

gh release download android-latest -p ygo-scanner.apk -O basis.apk -R "$GITHUB_REPOSITORY"
keytool -genkeypair -keystore alt.jks -storepass altpass -keypass altpass -alias ygo -keyalg RSA -keysize 2048 \
  -validity 10000 -dname "CN=Probe alt" -noprompt
keytool -genkeypair -keystore neu.jks -storepass neupass -keypass neupass -alias ygo -keyalg RSA -keysize 4096 \
  -validity 10000 -dname "CN=Probe neu" -noprompt
cp alt.jks android-signing/release.keystore   # nur in diesem Runner: der Probe-Schlüssel spielt den alten

apksigner sign --ks alt.jks --ks-pass pass:altpass --out alt.apk basis.apk
export KEYSTORE_PASSWORD=altpass NEW_KEYSTORE_PASSWORD=neupass
NEW_KEYSTORE_B64=$(base64 -w0 neu.jks)
export NEW_KEYSTORE_B64
cp basis.apk neu.apk && bash android-signing/rotate-sign.sh neu.apk
cp basis.apk neu2.apk && bash android-signing/rotate-sign.sh neu2.apk   # Folge-Build: neue Beglaubigung

echo "== Gegenprobe: ohne neuen Schlüssel muss das Skript abbrechen"
cp basis.apk leer.apk
if NEW_KEYSTORE_B64="" bash android-signing/rotate-sign.sh leer.apk; then echo "FEHLER: kein Abbruch"; exit 1; fi
echo "bricht wie erwartet ab"

for sdk in 23 27 28 32 33 35; do
  echo "== neu.apk aus Sicht von Android-API $sdk:"
  apksigner verify --min-sdk-version "$sdk" --max-sdk-version "$sdk" --print-certs neu.apk 2>/dev/null | grep "DN:"
done
