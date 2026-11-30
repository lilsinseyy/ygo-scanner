# YGO Scanner

Web-App (PWA) für Yu-Gi-Oh!-Karten: scannen, Echtheit prüfen, Preise recherchieren und die eigene Sammlung verwalten.

## Funktionen

- **Scannen** per Handykamera (mit Scan-Rahmen und Taschenlampe auf Android) oder Bild-Upload
- **Texterkennung** von Kartenname und Set-Code (Tesseract.js, läuft lokal im Browser)
- **Preise** über die YGOPRODeck-API (Cardmarket-Durchschnitt in €, TCGplayer in $), mit Trefferauswahl
- **Echtheits-Check**: Checkliste mit 10 gewichteten Prüfpunkten und offiziellen Vergleichsdaten
- **Sammlung**: Anzahl, Zustand, Sprache, 1. Auflage, Gesamtwert, CSV-Export, Backup
- **Offline nutzbar** und als App installierbar

## Hinweise

- Alle Daten bleiben im Browser des Geräts – regelmäßig ein Backup speichern.
- Der Echtheits-Check ersetzt keine professionelle Prüfung.
- Nach Änderungen an App-Dateien `VERSION` in `sw.js` erhöhen, damit installierte Apps das Update laden.

Nicht mit Konami verbunden. Yu-Gi-Oh! ist eine Marke von Konami.
