#!/usr/bin/env bash
# Schlüsselwechsel (APK Signature Scheme v3): Die APK bleibt für Android 6–8 mit dem bisherigen Schlüssel
# (android-signing/release.keystore) signiert und trägt zusätzlich den neuen, der ab Android 9 gilt. Die
# Beglaubigung – der alte Schlüssel unterschreibt den neuen – entsteht bei jedem Build neu; der alte Schlüssel
# bekommt darin kein Recht zum Zurückwechseln („rollback“): Ab Android 9 nimmt ein Handy, das einmal die
# neue Signatur gesehen hat, keine nur alt signierten Updates mehr an.
# Geprüft mit Wegwerf-Schlüsseln im Emulator (Android 10 und 13): .github/key-rotation/.
#
# Aufruf: rotate-sign.sh <apk>   Umgebung: KEYSTORE_PASSWORD, NEW_KEYSTORE_B64, NEW_KEYSTORE_PASSWORD
set -euo pipefail
apk="$1"
if [ -z "${NEW_KEYSTORE_B64:-}" ] || [ -z "${NEW_KEYSTORE_PASSWORD:-}" ]; then
  # kein stilles Zurückfallen: eine nur alt signierte APK würden umgestellte Handys ablehnen
  echo "::error::Neuer Schlüssel fehlt (Secrets ANDROID_NEW_KEYSTORE_B64 / ANDROID_NEW_KEYSTORE_PASSWORD)."
  exit 1
fi

build_tools=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
export PATH="$build_tools:$PATH"
old_ks="$GITHUB_WORKSPACE/android-signing/release.keystore"
new_ks="$RUNNER_TEMP/neu.keystore"
lineage="$RUNNER_TEMP/beglaubigung.bin"
trap 'rm -f "$new_ks"' EXIT
printf '%s' "$NEW_KEYSTORE_B64" | base64 -d > "$new_ks"

apksigner rotate --out "$lineage" \
  --old-signer --ks "$old_ks" --ks-key-alias ygo --ks-pass env:KEYSTORE_PASSWORD \
  --new-signer --ks "$new_ks" --ks-key-alias ygo --ks-pass env:NEW_KEYSTORE_PASSWORD
# --rotation-min-sdk-version 28: der neue Schlüssel gilt ab Android 9 (ohne die Angabe erst ab Android 13)
apksigner sign --ks "$old_ks" --ks-key-alias ygo --ks-pass env:KEYSTORE_PASSWORD \
  --next-signer --ks "$new_ks" --ks-key-alias ygo --ks-pass env:NEW_KEYSTORE_PASSWORD \
  --lineage "$lineage" --rotation-min-sdk-version 28 --out "$apk.neu" "$apk"
mv "$apk.neu" "$apk"

# Kontrolle, sonst bricht der Build ab: bis Android 8 alter, ab Android 9 neuer Schlüssel, alter ohne rollback
signer() { apksigner verify --min-sdk-version "$1" --max-sdk-version "$1" --print-certs "$apk" 2>/dev/null \
  | sed -n 's/.*certificate DN: //p' | head -1; }
old_dn=$(signer 27); new_dn=$(signer 28)
echo "Android bis 8: $old_dn | ab Android 9: $new_dn"
[ -n "$old_dn" ] && [ -n "$new_dn" ] && [ "$old_dn" != "$new_dn" ] || { echo "::error::Schlüsselwechsel fehlt in der APK."; exit 1; }
[ "$(signer 35)" = "$new_dn" ] || { echo "::error::Android 15 sieht nicht den neuen Schlüssel."; exit 1; }
# erste Zeile = Signer #1 der Beglaubigung, also der alte Schlüssel
apksigner lineage --in "$lineage" --print-certs -v 2>/dev/null | grep -m1 "rollback capability" | grep -q "false" \
  || { echo "::error::Alter Schlüssel dürfte zurückwechseln (rollback)."; exit 1; }
echo "Schlüsselwechsel in der APK geprüft."
