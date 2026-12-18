# YGO Scanner

Web-App (PWA) für Yu-Gi-Oh!-Karten: scannen, Echtheit prüfen, Preise recherchieren und die eigene Sammlung verwalten.

## Funktionen

- **Scannen** per Handykamera (mit Scan-Rahmen und Taschenlampe auf Android) oder Bild-Upload
- **Texterkennung** von Kartenname und Set-Code (Tesseract.js, läuft lokal im Browser)
- **Preise** über die YGOPRODeck-API (Cardmarket-Durchschnitt in €, TCGplayer in $), mit Trefferauswahl.
  Je Ausgabe: Gibt es eine Setnummer in mehreren Seltenheiten, wählst du deine; teurere Seltenheiten
  werden mit dem Preisverhältnis bei TCGplayer hochgerechnet („≈“) oder als Untergrenze gezeigt („ab“).
- **Echtheits-Check**: Checkliste mit 10 gewichteten Prüfpunkten und offiziellen Vergleichsdaten
- **Sammlung**: Anzahl, Zustand, Sprache, 1. Auflage, Gesamtwert, CSV-Export, Backup
- **Offline nutzbar** und als App installierbar

## Android-App

Die App gibt es auch als Android-App – mit Google-Texterkennung (ML Kit), die kleine Schrift wie Set-Code und Kartennummer deutlich besser liest:
**[ygo-scanner.apk herunterladen](https://github.com/lilsinseyy/ygo-scanner/releases/download/android-latest/ygo-scanner.apk)**

- Gebaut automatisch über GitHub Actions (`.github/workflows/build-android.yml`) mit Capacitor
- Signiert mit `android-signing/release.keystore`; das Passwort liegt nur als Secret
  `ANDROID_KEYSTORE_PASSWORD` im Repository – ohne es lassen sich keine Updates bauen
- Daten der Web-App und der Android-App sind getrennt → per Backup übertragen

Beide Fassungen werden erst veröffentlicht, wenn alle Tests bestanden sind: die APK über
`build-android.yml`, die Web-Version (GitHub Pages) über `.github/workflows/deploy-pages.yml`.

## Aufbau

- `js/` – ES-Module, ein Modul je Aufgabe. Einstieg ist `js/main.js`, das alle Module
  lädt und beim Start in fester Reihenfolge verbindet. Was mehrere Module gemeinsam
  ändern, liegt im Objekt `session` (`js/core.js`).
- `html/` – das Seitengerüst in Bausteinen je App-Bereich. `index.html` wird daraus mit
  `python3 tools/build_html.py` erzeugt – Änderungen immer in `html/` machen.
- `css/` – Stile je App-Bereich.
- `types/`, `tsconfig.json` – TypeScript prüft den JavaScript-Code mit (`tsc -p .`), ohne ihn zu übersetzen – im strengen Modus (`strict`): Typen stehen als JSDoc im Code, gemeinsame in `types/app.d.ts`.
  `types/elements.d.ts` entsteht mit dem Seitengerüst und beschreibt jedes Element mit id.
- `vite.config.js` – Vite baut für die Android-App alle Module und Stile gebündelt nach `www/` (`npx vite build`).
  Die Web-Version lädt die Module direkt, ohne Build.
- `station/` – Scan-Station (Raspberry Pi 5 + Camera Module 3) für Trainingsfotos der Zustandserkennung,
  siehe [`station/README.md`](station/README.md); Tests in `tests/station/`
- `tests/` – alle Tests, Aufruf: `pytest`
  - `tests/unit/` – Einzeltests der Rechenlogik (Test-Runner von Node, laufen in unter einer Sekunde)
  - `tests/browser/` – Browser-Tests (Playwright): bedienen die App wie ein Mensch und prüfen jeden Schritt direkt;
    Hilfen zum Öffnen der App und zum Nachstellen der Kartendatenbank in `tests/browser/app.py`
  - `tests/test_checks.py` – Seitengerüst, Code-Prüfung, Typen, Übersetzungen

## Hinweise

- Alle Daten bleiben im Browser des Geräts – regelmäßig ein Backup speichern.
- Der Echtheits-Check ersetzt keine professionelle Prüfung.
- Nach Änderungen an App-Dateien `VERSION` in `sw.js` erhöhen, damit installierte Apps das Update laden.

Nicht mit Konami verbunden. Yu-Gi-Oh! ist eine Marke von Konami.
