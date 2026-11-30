# YGO Scanner

Web-App (PWA) für Yu-Gi-Oh!-Karten: scannen, Echtheit prüfen, Preise recherchieren und die eigene Sammlung verwalten.

## Funktionen

- **Scannen** per Handykamera (mit Scan-Rahmen und Taschenlampe auf Android) oder Bild-Upload
- **Texterkennung** von Kartenname und Set-Code (Tesseract.js, läuft lokal im Browser)
- **Preise** über die YGOPRODeck-API (Cardmarket-Durchschnitt in €, TCGplayer in $), mit Trefferauswahl
- **Echtheits-Check**: Checkliste mit 10 gewichteten Prüfpunkten und offiziellen Vergleichsdaten
- **Sammlung**: Anzahl, Zustand, Sprache, 1. Auflage, Gesamtwert, CSV-Export, Backup
- **Offline nutzbar** und als App installierbar

## Android-App

Die App gibt es auch als Android-App – mit Google-Texterkennung (ML Kit), die kleine Schrift wie Set-Code und Kartennummer deutlich besser liest:
**[ygo-scanner.apk herunterladen](https://github.com/lilsinseyy/ygo-scanner/releases/download/android-latest/ygo-scanner.apk)** – oder QR-Code scannen:

<img src="download-qr.png" alt="QR-Code zum Download der Android-App" width="220">

- Gebaut automatisch über GitHub Actions (`.github/workflows/build-android.yml`) mit Capacitor
- Signiert mit `android-signing/release.keystore`; das Passwort liegt nur als Secret
  `ANDROID_KEYSTORE_PASSWORD` im Repository – ohne es lassen sich keine Updates bauen
- Daten der Web-App und der Android-App sind getrennt → per Backup übertragen

## Hinweise

- Alle Daten bleiben im Browser des Geräts – regelmäßig ein Backup speichern.
- Der Echtheits-Check ersetzt keine professionelle Prüfung.
- Nach Änderungen an App-Dateien `VERSION` in `sw.js` erhöhen, damit installierte Apps das Update laden.

Nicht mit Konami verbunden. Yu-Gi-Oh! ist eine Marke von Konami.
