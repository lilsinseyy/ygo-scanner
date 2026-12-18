#!/usr/bin/env bash
# Echte Installationen im Emulator: Update über den Schlüsselwechsel muss klappen (ohne Neuinstallation),
# danach muss eine nur mit dem alten Schlüssel signierte APK abgelehnt werden.
set -u
PKG=io.github.lilsinseyy.ygoscanner
fail=0
first() { adb shell dumpsys package "$PKG" | grep -m1 firstInstallTime | tr -d '\r '; }
expect() {  # expect <ok|fehler> <Beschreibung> <apk> [Erwarteter Fehlertext]
  out=$(adb install -r "$3" 2>&1); echo "$2: $out"
  if [ "$1" = ok ]; then echo "$out" | grep -q Success || { echo "FEHLER: $2 sollte klappen"; fail=1; }
  else echo "$out" | grep -q "$4" || { echo "FEHLER: $2 sollte mit $4 abgelehnt werden"; fail=1; }; fi
}
echo "Android-API $(adb shell getprop ro.build.version.sdk | tr -d '\r')"
expect ok "1. Erstinstallation, alter Schlüssel" alt.apk
t1=$(first)
expect ok "2. Update auf Schlüsselwechsel" neu.apk
t2=$(first)
echo "Erstinstallation vorher $t1 / nachher $t2"
[ -n "$t1" ] && [ "$t1" = "$t2" ] || { echo "FEHLER: Schritt 2 war kein Update (Erstinstallation hat sich geändert)"; fail=1; }
expect fehler "3. Gegenprobe: wieder nur alter Schlüssel" alt.apk INSTALL_FAILED_UPDATE_INCOMPATIBLE
expect ok "4. neuer Schlüssel weiterhin" neu.apk
expect ok "5. Folge-Update mit neu erzeugter Beglaubigung" neu2.apk
expect fehler "6. Gegenprobe danach" alt.apk INSTALL_FAILED_UPDATE_INCOMPATIBLE
[ "$fail" = 0 ] && echo "ALLES WIE ERWARTET" || echo "ABWEICHUNG GEFUNDEN"
exit "$fail"
