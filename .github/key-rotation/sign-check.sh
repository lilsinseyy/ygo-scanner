#!/usr/bin/env bash
# Probelauf des Schlüsselwechsels mit Wegwerf-Schlüsseln (keine echten Schlüssel, keine Secrets):
# die aktuelle APK einmal nur mit dem „alten“ und einmal mit altem + neuem Schlüssel samt Beglaubigung signieren.
set -euo pipefail
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
export PATH="$BT:$PATH"
echo "apksigner $(apksigner version) aus $BT"

gh release download android-latest -p ygo-scanner.apk -O basis.apk -R "$GITHUB_REPOSITORY"
keytool -genkeypair -keystore alt.jks -storepass altpass -keypass altpass -alias ygo -keyalg RSA -keysize 2048 \
  -validity 10000 -dname "CN=Probe alt" -noprompt
keytool -genkeypair -keystore neu.jks -storepass neupass -keypass neupass -alias ygo -keyalg RSA -keysize 4096 \
  -validity 10000 -dname "CN=Probe neu" -noprompt

# Beglaubigung: der alte Schlüssel unterschreibt den neuen (Standardrechte: kein „rollback“ für den alten)
apksigner rotate --out beglaubigung.bin \
  --old-signer --ks alt.jks --ks-pass pass:altpass \
  --new-signer --ks neu.jks --ks-pass pass:neupass
apksigner lineage --in beglaubigung.bin --print-certs -v

apksigner sign --ks alt.jks --ks-pass pass:altpass --out alt.apk basis.apk
# --rotation-min-sdk-version 28: der neue Schlüssel gilt ab Android 9 (ohne die Angabe erst ab Android 13)
apksigner sign --ks alt.jks --ks-pass pass:altpass \
  --next-signer --ks neu.jks --ks-pass pass:neupass \
  --lineage beglaubigung.bin --rotation-min-sdk-version 28 --out neu.apk basis.apk

# Zweite, neu erzeugte Beglaubigung (wie bei jedem späteren Build): andere Datei, gleiche Schlüssel
apksigner rotate --out beglaubigung2.bin \
  --old-signer --ks alt.jks --ks-pass pass:altpass \
  --new-signer --ks neu.jks --ks-pass pass:neupass
cmp -s beglaubigung.bin beglaubigung2.bin && echo "Beglaubigungen gleich" || echo "Beglaubigungen unterscheiden sich (wie erwartet)"
apksigner sign --ks alt.jks --ks-pass pass:altpass \
  --next-signer --ks neu.jks --ks-pass pass:neupass \
  --lineage beglaubigung2.bin --rotation-min-sdk-version 28 --out neu2.apk basis.apk

echo "== alt.apk"; apksigner verify -v --print-certs alt.apk
echo "== neu.apk"; apksigner verify -v --print-certs neu.apk
for sdk in 23 27 28 32 33 35; do
  echo "== neu.apk aus Sicht von Android-API $sdk:"
  apksigner verify --min-sdk-version "$sdk" --max-sdk-version "$sdk" --print-certs neu.apk | grep "DN:"
done
