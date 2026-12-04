"""Startet einen lokalen Server und führt alle Browser-Tests aus.

Aufruf (aus dem Projektordner):  python3 tests/run.py
Voraussetzung: pip install playwright && python3 -m playwright install chromium
Jeder Test gibt Zeilen aus; hier wird geprüft, dass die erwarteten Ergebnisse
vorkommen und keine JavaScript-Fehler aufgetreten sind.
"""
import os
import re
import subprocess
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("TEST_PORT", "8765"))

# Erwartete Ausgaben je Test (reguläre Ausdrücke)
EXPECT = {
    "test_collection.py": [
        r"Neue Sammlung aktiv: Ordner 1",
        r"Hauptsammlung: „Meine Sammlung“ ist deine Hauptsammlung 1",
        r"→ Wunschliste: ★ 1 Karte auf die Wunschliste gesetzt",
        r"nochmal: Alles schon auf der Wunschliste\.",
    ],
    "test_decks.py": [
        r"Fehlend: Dir fehlen 4 Karten",
        r"YDK: #created by YGO Scanner",
        r"Import: „Krieger Kopie“ importiert",
    ],
    "test_grading_binder.py": [
        r"Grading: Vorderseite: Links/Rechts 6[67]/3[34] · Oben/Unten 60/40",
        r"Ecken: 4",
        r"Sets: LOB \| Legend of Blue Eyes White Dragon \| 2/5",
        r"Archetypen: Blue-Eyes \| 2/9",
        r"Wunsch: \['LOB-EN005', 'LOB-EN004', 'LOB-EN003'\]",
        r"Backup photos: \['a'\]",
        r"Foto nach Löschen: None",
    ],
    "test_centering.py": [
        r"rot 0 skew 0:.*\n\s+Vorderseite: Links/Rechts 6[67]/3[34] · Oben/Unten 5[01]/[45]9|rot 0 skew 0:.*\n\s+Vorderseite: Links/Rechts 6[67]/3[34] · Oben/Unten 50/50",
        r"rot 4 skew 0:.*\n\s+Vorderseite: Links/Rechts 6[67]/3[34] · Oben/Unten 5[01]/(49|50)",
        r"rot -3 skew 0.03:.*\n\s+Vorderseite: Links/Rechts 6[67]/3[34] · Oben/Unten 5[01]/(49|50)",
        r"Ecken-Modus: corners True",
        r"Unklar: corners",
    ],
    "test_value_trade_duel.py": [
        r"Toast Alarm: Topf der Gier jetzt 0,80\s€",
        r"Gewinner: Dunkler Magier",
        r"Verlierer: Blauäugiger w\. Drache",
        r"Text EN: Effect text EN",
        r"nach Tausch: \[\['Dunkler Magier', 'main', 1\], \['Topf der Gier', 'main', 1\]",
        r"LP: 3500 5600",
        r"Hand: 6 6 auf der Hand · 2 im Deck",
    ],
    "test_game.py": [
        r"Passung: \['2 Volltreffer \(Blue-Eyes\)', '0 passt nicht \(nur Blue-Eyes\)', '1 passt \(Drache\)', '0 passt nicht \(nur Drache\)', '1 passt \(Krieger\)', '0 passt nicht \(nur Krieger\)', '0.5 allgemein \(halber Bonus\)', '1 passt \(Unterweltler\)', '0 passt nicht \(nur Unterweltler\)'\]",
        r"Bonus Ausrüstung auf Drache ATK: \[1000, False\]",
        r"Board sichtbar: True",
        r"ID nachgetragen: 3",
        r"Ergebnis: (Du gewinnst!|Der Computer gewinnt\.|Unentschieden!) \| Endstand",
        r"zurück im Setup: True",
        r"Punkte: 1 \[1, True, 1\]",
        r"Rang: (🌱 Neuling|📘 Lehrling|⚔️ Duellant)",
        r"Gegner frei \(Elite\): 3 \| 🛡️ Elite-Duellant",
        r"Missionen: 6 \| Titel-Auswahl: True",
        r"Rahmen frei: \['standard', 'holo', 'ice', 'gold'\] Rückseiten frei: \['standard', 'dragon'",
        r"Missionen erfüllt: 3 Tag, 1 Bonus, True Woche",
        r"Doppelt erfüllt: 0",
        r"Titel Drache: False Rahmen Schuppe: False Feld Wald: False",
        r"Titel angezeigt: 🛡️ Elite-Duellant „Drachenbändiger“",
        r"Übersicht: Alle Belohnungen \(\d+/\d+\)",
        r"Schwierigkeit im Spiel: 2",
        r"Rahmen im Spiel: 1 Rückseite: 1 Feld: 1",
        r"Titel im Spiel: .*Du \(„Drachenbändiger“\)",
        r"Tags: 1 \[('5 Siege', '1 Sieg'|'1 Sieg', '5 Siege')\]",  # Reihenfolge bei gleicher Sortierung egal
        r"Ass im Ordner: 1 Rahmen im Ordner: 1",
        r"Spiel-Abzeichen: .*🃏.*Ass gekürt",
        r"Ohne Bewegung: \[\]",
        r"Mit Neuzeichnen: \[\]",
        r"Testmodus: True Vorschau: 19 6",
        r"Testpartie: True \| True",
        r"Testmodus aus: standard True",
    ],
    "test_cloud.py": [
        r"Android-Sicherung: 2 Fotos: 1",
        r"Bereich sichtbar: True \| Android-Sicherung: Stand vom",
        r"Drive angelegt: True \| Status: Verbunden \| Knöpfe: True False",
        r"Drive-Inhalt: 2 Karten, 1 Foto",
        r"Aktualisiert per PATCH: True 4",
        r"Aus Drive geladen: \[\['Dunkler Magier', 4\], \['Kuriboh', 1\]\]",
        r"Hinweis: Google-Drive ist für diese App noch nicht eingerichtet",
        r"Nach Neuinstallation: \[\['Dunkler Magier', [34]\], \['Kuriboh', 1\]\] Foto: True",
    ],
    "test_smoke.py": [
        r"Rundgang: App dunkel 360",
        r"Rundgang: Web hell 390",
        r"Offline-Start: True",
        r"Probleme: 0",
    ],
    "test_photos.py": [
        r"Kamera: \[3840, 2160\]",
        r"Qualität standard: \[540, 720\] gültig: True",
        r"Qualität high: \[1200, 1600\] gültig: True",
        r"Qualität max: \[2880, 3840\] gültig: True",
        r"Ordnerfoto: \[\d{4}, 3[78]\d\d\]",  # Karte wird ggf. freigestellt
        r"Backup-Foto: \[1\d{3}, 1600\] Android-Sicherung: \[4\d\d, 600\]",
        r"Einstellung: max \| Gilt für neue Fotos",
        r"Gespeichert: standard",
    ],
    "test_market.py": [
        r"Liste: True True",
        r"Suche Lagerort: 1",
        r"Gemittelt: 4 4",
        r"Dialog: 4.00 Ordner 1, Seite 2 1",
        r"Lagerort geändert: Box Rot",
        r"Verkauf: \[\[3,6,4\]\] Rest: 1",
        r"Toast: 3× Dunkler Magier für 18,00\s€ verkauft \(\+6,00\s€\)",
        r"Bilanz: Bezahlt \(1 Karte mit Einkaufspreis\).*Echter Gewinn aus Verkäufen \| \+6,00\s€.*Monatsbudget",
        r"Verkäufe: 1",
        r'Wantlist: "2x Pot of Greed\\n1x Blue-Eyes White Dragon \(Legend of Blue Eyes White Dragon\)"',
        r'Verkaufsliste: \["Zu verkaufen \(1 Karte, ca\. 5,00\s€\):", "1x Dark Magician \(Starter Deck: Yugi\) – SDY-DE006, Near Mint, Deutsch',
        r"Backup Verkäufe: 1 1",
    ],
    "test_sealed_boosters.py": [
        r"Dialog versiegelt: Produktname \* True False False",
        r"Versiegelt: \[\[\"sealed\",\"display\",2500\]\] \['Display'\]",
        r"Dialog Karte: True False Note sichtbar vorher: False",
        r'Gegradet: \[\["PSA","10","87654321",1\],\["PSA","10","12345678",1\]\]',
        r"PSA-Link: https://www.psacard.com/cert/\d+",
        r"Preis-Update überspringt: 0",
        r"Kalender: Demnächst \| Heute-Set .* \| heute \| Zukunfts-Set .* \| in 10 Tagen \| Zuletzt erschienen \| Legend of Blue Eyes",
        r"Set-Vorschläge: 3",
        r"Läuft: True Formular weg: True",
        r"Öffnung: 2 Karten Wert 20,20\s€ \+8,20\s€ \| Ultra Rare: 1× · etwa 1 pro 3 Booster",
        r"Toast: Öffnung beendet: \+8,20\s€",
        r"Verlauf: Insgesamt 3 Booster geöffnet · bezahlt 12,00\s€ · gezogen 20,20\s€ · \+8,20\s€",
        r"Backup: 1",
    ],
    "test_share.py": [
        r"QR sichtbar: True \| Link: True",
        r"QR gelesen: True",
        r"Deck-Link: True",
        r"Entpackt: \['d', 'Drachen', 4, 1\]",
        r"Import: Geteilte Tauschkarten \| 2 Karten werden angeboten – 1 davon steht auf deiner Wunschliste\.",
        r"Treffer: 1",
        r"Tausch bekommt: \['Dunkler Magier'\]",
        r"Wunschliste: 1 Karte wird gesucht – davon hast du eine\.",
        r"Tausch gebe: \[\['Blauäugiger w\. Drache', 3\]\]",
        r"Link geöffnet: True Deck „Drachen“",
        r"Deck übernommen: \[\['Drachen', 4, 1\]\] \| Hash weg: True",
        r"Kaputter Code: Der Code ist beschädigt",
    ],
    "test_page_scan.py": [
        r"Fertig: 8 erkannt, 1 leer\.",
        r"Sammlung: 8 Fotos: 8",
    ],
    "test_storage.py": [
        r"Modus: idb",
        r"Übernommen: 150 localStorage leer: True Theme: light",
        r"Nach Neustart: 150",
        r"Seite 1: 60 Knopf: Weitere 60 anzeigen \(90 übrig\)",
        r"Seite 2: 120",
        r"Nach \+ bleibt: 120",
        r"Nach Scrollen: 150 Knopf weg: True",
        r"Suche: 50\b",
        r"Suche leer → wieder Seite 1: 60",
        r"Umblättern: \[\[1, True\], 0, False, 'Seite 2 / 17'\] \| Seite nie leer: True",
        r"Zurückblättern: Seite 1 / 17",
        r"Anderer Tab: 5",
        r"Warnung sichtbar: True Im Speicher: \{'a': 1\}",
        r"Protokoll: Speichern fehlgeschlagen \| QuotaExceededError",
        r"Nach Neustart gerettet: \{'a': 1\} Warnung weg: True",
        r"Protokoll-Liste: .*Testbereich: Error: Testfehler",
        r"Speicher-Info: Sammlung, Decks & Verlauf: .*App-Datenbank",
        r"Protokolltext: True True",
        r"Geleert: Keine Fehler",
        r"Umzug: \[True, True, True\] \| Preise: 2 \| Start-Daten: \d+ KB",
        r"Wiederhergestellt: \['Alte Karte 4'\] \| neuer Schnappschuss davor: vor Wiederherstellen",
        r"Tour offen: True Willkommen beim YGO Scanner",
        r"Letzte Seite: Einstellungen & Sicherung \| Los geht’s",
        r"Tour zu: True gemerkt: True",
        r"Erster Start Tour: True",
    ],
    "test_kann.py": [
        r"Erster: \['mind\. 1 Starter74 %', 'mind\. 2 Starter31 %', 'kein Starter26 %'\]",
        r"Einzeln: \['3× Starter 134 %'\]",
        r"Zweiter: \['mind\. 1 Starter81 %'\] \['3× Starter 139 %'\]",
        r"Mit 4\. Starter: mind\. 1 Starter90 % gespeichert: \[1, 2, 3, 4\]",
        r"Widget: \['11,00\\xa0€', '3 Karten', True, True\]",
        r"A hochgeladen: 2",
        r"B nach Abgleich: \[\['a1', 2\], \['a2', 1\], \['b1', 1\]\] \| Vom anderen Gerät: 3 neu\. \| Foto: True",
        r"A nach Abgleich: \[\['a1', 2\], \['a2', 1\], \['b1', 1\]\]",
        r"B nach Löschen/Ändern: \[\['a1', 5\], \['b1', 1\]\] \| Vom anderen Gerät: 1 geändert, 1 gelöscht\.",
        r"Konflikt: .*auf beiden Geräten bearbeitet\. \| A: \[\['a1', 5\], \['b1', 3\]\] \| B: \[\['a1', 5\], \['b1', 3\]\]",
        r"Ohne Änderung hochgeladen: False",
        r"Status: Verbunden\. Letzter Abgleich",
    ],
    "test_sleeves.py": [
        r"30 Karten: matt True gold False schwarz False",
        r"Erststart still: True \['sleeve:matte', 'scFrame:gold'\]",
        r"Meldung: Neu freigeschaltet – Einband: Schwarzes Leder & Gold\. Unter Sammlung → Ordner → „Ordner gestalten“\. Neu freigeschaltet – Vitrine-Anordnung: Star \+ 4\. Unter Sammlung → Wert → „Vitrine“\.",
        r"Serie: 7 Sterne: True",
        r"Gesperrt: \['gold', 'pearl', 'holo', 'crystal', 'dragon', 'millennium'\]",
        r"Ordner: \['binder-grid sleeve-matte', 'black'\] \| Deckel: 1",
        r"Deckel weg: 0",
        r"Hinweis: Gilt für „Meine Sammlung“\. 5 von 17",
        r"Wunschliste: \['binder-grid sleeve-standard', 'standard'\]",
        r"Zurück: binder-grid sleeve-matte",
        r"Übersicht: \['Hüllen \(Ordner\)', 'Einbände \(Ordner\)'",
        r"Intro da: True \| läuft erst nach dem Laden: True",
        r"Intro weg: True \| Tour danach: True",
        r"Antippen überspringt: True",
        r"Abgeschaltet: True",
    ],
    "test_bundle.py": [
        r"app\.js erstellt",
        r"Einzeldateien im HTML: 0",
        r"Bereit: True",
        r"Sammlung: 1",
        r"Stile aktiv: (fixed|sticky)",
    ],
    "test_sounds.py": [
        r"Klang scan: hörbar True, nicht übersteuert True, Länge [3-5]\d\d ms",
        r"Klang sort: hörbar True, nicht übersteuert True, Länge (1\d\d|2\d\d|3[0-2]\d) ms",
        r"Ausgelöst: \['scan', 'sort'\]",
        r"Probehören: sort \| Knöpfe: 2",
        r"Lautstärke gespeichert: leise",
        r"Aus = still: True \| gespeichert: False",
    ],
    "test_collector.py": [
        r"Kennzahlen: \[120, 2, 1070, 2, 100, 20, 1\]",
        r"Punkte/Level: \[3608, 10, 3240, 4000\]",
        r"Kurve: \[0, 3240, 96040, 392040, 10, 11\]",
        r"Anzeige: Sammler-Level 10 \| Ordnerhüter \| 3\.608 / 4\.000 Sammelpunkte bis Level 11",
        r"Nächster: Nächster Rang: 🗺️ Setjäger ab Level 15",
        r"Orden-Symbol: True",
        r"Aufschlüsselung: \['1\.070 × je Euro Sammlungswert\+2\.140', '20 × je Ghost-, Starlight- oder Quarter-Century-Karte\+1\.000'",
        r"Ränge: \['Kartenneuling', 'Sammler', 'Ordnerhüter'\]",
        r"Meldung: Neuer Sammler-Rang: 📒 Ordnerhüter \(Level 10\)",
        r"Gespeichert: 10",
        r"Karten-Orden: \[\['Erste Karte', True, 'Erste Karte'\], \['100 Karten', True, '100 Karten'\], \['500 Karten', False, '120 von 500'\]\]",
        r"Gruppen: \['Sammlung', 'Kartenspiel'\]",
        r"Stufen-Metall: \['bronze/round', 'gold/round', 'obsidian/laurel'\]",
        r"Spielränge: \['Himmelsdrache 15000', 'Duellgott 22000', 'Millenniums-Hüter 32000', 'Ewiger Pharao 50000'\]",
        r"Sammler-Titel: \[\['archivist', False\], \['ghost', True\], \['cardgod', False\]\]",
        r"Titel-Orden: True",
        r"Passt: True",
    ],
    "test_scanreport.py": [
        r"Vor dem Scan versteckt: True",
        r"Nach dem Scan sichtbar: True",
        r"Dialog: True Erkannt: BLAUÄUGIGER W\. DRACHE \(über Texterkennung, unsicher\)",
        r"Datei: True True",
        r"Inhalt: \d+\.\d+\.\d+ True SGX1-DE501 None SGX1-DES01 Skill-Karte, Holo",
        r"OCR: mlkit \['BLAUÄUGIGER W\. DRACHE', 'SGX1-DE5O1'\]",
        r"Foto: data:image/jpeg;base64, True",
        r"Teilen: True False",
        r"Ohne Foto: None",
    ],
    "test_setcodes.py": [
        r"Code LOB-DE005 → LOB-DE005 None",
        r"Code LOB-005 → LOB-005 None",
        r"Code MAMSEN122 → MAMS-EN122 None",
        r"Code SGX1-DEA01 → SGX1-DEA01 None",
        r"Code SGX1-DES01 → SGX1-DES01 501",
        r"Code SS01-DEB12 → SS01-DEB12 812",
        r"Code SBCB-DE1O8 → SBCB-DE108 None",
        r"Code LOB-DEO05 → LOB-DE005 O05",
        r"Ordner-Nummer: \['A01', '005', 'B12'\]",
        r"Skill-Karte: Here Goes Something! \['SGX1-ENS01'\]",
        r"Verlesen: Blue-Eyes White Dragon \['LOB-EN005'\]",
        r"Druck: SGX1-ENA01",
    ],
    "test_bgalarm.py": [
        r"Browser ohne Schalter: True",
        r"App mit Schalter: \[True, False, True\]",
        r"Übergeben: False \[\('w1', 46986414, 'de', 15, False\), \('w2', 0, '', 5, True\)\] de-",
        r"Texte: \{0\} jetzt \{1\} \(Ziel \{2\}\) \| Preisalarme",
        r"Status aus: Aus – Alarme werden nur beim Öffnen der App geprüft\.",
        r"Abgelehnt: \[False, False\] Ohne Erlaubnis",
        r"An: \[True, True\] True Preisalarm im Hintergrund ist an\.",
        r"Status an: An · die erste Prüfung im Hintergrund kommt in etwa einer Stunde\.",
        r"Hinweis: Die App prüft zusätzlich einmal am Tag beim Öffnen\.",
        r"Neu übergeben: \[\('w1', True\), \('w2', True\)\]",
        r"Test: True True Prüfung läuft",
        r"Zuletzt: An · zuletzt im Hintergrund geprüft: 03\.12\.26, 08:15 \(2 Karten\)",
        r"Aus: False True",
    ],
    "test_goals.py": [
        r"Leer-Hinweis: True",
        r"Vorschläge: \['\+ Set LOB komplett', '\+ Alle „Blue-Eyes“-Karten', '\+ Deck „Flammen“ komplett', '\+ Sammlung 50\\xa0€ wert'\]",
        r"Set-Ziel: \[\['Set LOB – Legend of Blue Eyes White Dragon komplett', '2/4', \['Es fehlen 2 Karten · ca\. 4,50\\xa0€', 'Günstig zu haben: 1 fehlende Karte bis 1 € – Flame Swordsman \(0,50\\xa0€\)'\]\]\]",
        r"Formular: \[False, \['set', 'archetype', 'deck', 'value', 'cards'\], True\]",
        r"Fehler: Archetyp „Quatsch“ nicht gefunden",
        r"Formular zu: True",
        r"Deck-Auswahl: \[True, False, \['Flammen'\]\]",
        r"Doppelt: Dieses Ziel gibt es schon\.",
        r"Ziele: \[\['Sammlung 50\\xa0€ wert', '30,60\\xa0€ / 50\\xa0€', \['Noch 19,40\\xa0€ bis zum Ziel\.'\]\], \['Set LOB.*'2/4'.*\['Alle „Blue-Eyes“-Karten', '1/3', \['Es fehlen 2 Karten · ca\. 3,80\\xa0€', 'Günstig zu haben: 1 fehlende Karte bis 1 € – Blue-Eyes Alternative White Dragon \(0,80\\xa0€\)'\]\], \['Deck „Flammen“ komplett', '1/3', \['Es fehlen 2 Karten · ca\. 1,00\\xa0€'",
        r"Fehlende: \['Flame Swordsman', 'Skull Servant'\]",
        r"Wunschliste: \['Blue-Eyes Alternative White Dragon', 'Blue-Eyes Spirit Dragon', 'Flame Swordsman'\]",
        r"Meldung: Ziel erreicht: Set LOB – Legend of Blue Eyes White Dragon komplett, Deck „Flammen“ komplett!",
        r"Erreicht: \[\['set', True\], \['deck', True\]\]",
        r"Trophäe: \['Set LOB – Legend of Blue Eyes White Dragon komplett', 'Deck „Flammen“ komplett'\]",
        r"Abzeichen: True",
        r"Gelöscht: \['set', 'deck', 'value'\]",
        r"Passt: True",
    ],
    "test_shopping.py": [
        r"Ziel angeboten: True",
        r"Serie an: \[True, 'shopping', '#scan'\]",
        r"Toast: ✓ Dunkler Magier → Einkaufsliste",
        r"Sammlung unberührt: 2",
        r"Liste: \['Dunkler Magier', 'Raigeki', 'Kuriboh', 'Seltsame Karte'\]",
        r"Menge: \[2, 1, 1, 1\]",
        r"Marktwert: 24,50\s€",
        r"Wunsch: 1 Karte von deiner Wunschliste dabei",
        r"Ohne Preis: Noch kein Preis eingegeben \| Marktwert 24,50\s€ für 5 Karten · 1 Karte ohne Marktpreis",
        r"Einzeln: Guter Deal – 20,00\s€ \| 17 % unter Marktwert \(4,00\s€ gespart\)\.",
        r"Badges: \['Wunschliste – unter deinem Wunschpreis · Neu für dich · 30 % unter Markt', 'Deck braucht noch 3 · Neu für dich · 50 % über Markt', 'Hast du: 2×', 'Neu für dich'\]",
        r"Stufen: \['good', 'bad', '-', '-'\]",
        r"Teuer: Zu teuer – 30,00\s€ \| 25 % über Marktwert \(6,00\s€ zu viel\)\..*Fair wären höchstens 24,00\s€\.",
        r"Gesamt: Guter Deal – 18,50\s€ 18\.50",
        r"Felder gesperrt: True",
        r"Weniger: 1",
        r"Gekauft: \[\['Dunkler Magier', 'main', 1, 12\.33, True, 'aus Einkauf'\], \['Kuriboh', 'main', 1, 0\.31, True, 'aus Einkauf'\], \['Kuriboh', 'main', 2, None, False, ''\], \['Raigeki', 'main', 1, 1\.23, True, 'aus Einkauf'\], \['Seltsame Karte', 'main', 1, 4\.63, True, 'aus Einkauf'\]\]",
        r"Leer: \[0, None, True\]",
        r"Passt: True",
    ],
    "test_showcase.py": [
        r"Wertvollste: \['Dunkler Magier', 'Kuriboh', 'Blauäugiger w\. Drache', 'Exodia'\]",
        r"Seltenste: \['Dunkler Magier', 'Blauäugiger w\. Drache', 'Exodia', 'Kuriboh'\]",
        r"Neueste: \['Kuriboh', 'Dunkler Magier', 'Blauäugiger w\. Drache', 'Exodia'\]",
        r"Rahmen frei: \['plain', 'gold', 'holo', 'crystal'\]",
        r"Gesperrt wird ersetzt: \['plain', 'grid9'\]",
        r"Dialog: \[True, 1080, 1350\]",
        r"Gesperrt angezeigt: \['Millennium – Quartett: Rang Duell-Meister'\]",
        r"Gehäuse: \[\['oak', False\], \['black', False\], \['silver', True\], \['gold', False\]\]",
        r"Zähler: 11 von 22 Gestaltungen freigeschaltet",
        r"Vorschau gemalt: True",
        r"Eigene Auswahl: True 0 von 4 gewählt",
        r"Gewählt: \['Exodia', 'Kuriboh'\] 2 von 4 gewählt",
        r"Voll: Diese Anordnung hat Platz für 4 Karten\. 4",
        r"Abgewählt: \['d', 'a', 'b'\]",
        r"Gespeichert: \['custom', 'grid4', 'gold', 'gold', 'Sinseyys Schätze', True\]",
        r"Geteilt: \['ygo-vitrine\.png', 'image/png', True, 'Sinseyys Schätze'\]",
        r"Passt: True",
    ],
    "test_banwatch.py": [
        r"Änderungen: \[\['Ash Blossom & Joyous Spring', 'Limited', 'Forbidden'\], \['Maxx \"C\"', 'Forbidden', 'Limited'\], \['Raigeki', 'Limited', None\]\]",
        r"Neuigkeit: True",
        r"Banner: \[True, 'Neue Banlist – 2 deiner Decks sind betroffen', '1 Deck ist jetzt nicht mehr turnierlegal →'\]",
        r"Bericht: Snake-Eye \| nicht mehr legal.*Ash Blossom.*↓ Limitiert → Verboten \| 1× – erlaubt 0 \| Raigeki \| ↑ Limitiert → Unbegrenzt.*Blauäugig \| ✓ bleibt legal",
        r"Deck offen: \[False, 'd1'\]",
        r"Banner weg: True",
        r"Bannliste: Änderungen der neuen Liste \(3, erkannt am",
        r"Kein neuer Bericht: x",
    ],
    "test_tourney_quiz_weekly.py": [
        r"Banner: True",
        r"Wert: True True",
        r"Gewinner: True Verlierer: True",
        r"Wunsch: True True",
        r"Verkauft: True Alte Preise: True",
        r"Banner weg: \[True, True\]",
        r"Quiz-Info: Erkennst du deine Karten am Bildausschnitt\?",
        r"Frage: Frage 1 von 10 · 0 Punkte \| Welche Karte ist das\? · \+40 Punkte \| 4",
        r"Zoom: scale\(3\)",
        r"Richtig: \[40, 1, 1\]",
        r"Falsch: \[40, 1, 1\]",
        r"Ergebnis: 1 von 10 richtig \| 40 Punkte \| Neue Bestleistung! \| \+10 Rangpunkte",
        r"Rangpunkte: 10 40",
        r"Quiz zu: False",
        r"Spieler: \['Anna', 'Ben', 'Cem', 'Dana'\]",
        r"Liga: \[3, \[2, 2, 2\]\]",
        r"Jeder gegen jeden: 6",
        r"Duell-Namen: True",
        r"Aus Duell: b True",
        r"Tabelle: \[\d+, \d+, \d+, \d+\] 12",
        r"Sieger: True",
        r"K\.o\.: \[4, 3, 1\]",
        r"K\.o\.-Runden: \[\[4, 2, 1\], True\]",
        r"Titel: \['Viertelfinale', 'Halbfinale', 'Finale'\]",
    ],
    "test_spares_autodeck.py": [
        r"Stempel: \[5, 3, 2\]",
        r"Kopf: 2 fehlen · ca\. 2,00",
        r"Gewünscht: \[True, \['Flame Swordsman'\]\]",
        r"Große Ansicht: \[True, 'Blue-Eyes White Dragon'\]",
        r"Nur fehlende: \[0, 2, 'missing'\]",
        r"Doppelt: \[\['Ash Blossom & Joyous Spring', 2, 1, 1\], \['Mystical Elf', 4, 1, 3\]\]",
        r"Summe: 4 Karten · 2 verschiedene · zusammen ca\. 9,50",
        r"Markiert: \[\[1, ''\], \[3, 'trade'\]\]",
        r"Playset: \[\['Mystical Elf', 1\]\]",
        r"Einzeln: \[\[1, ''\], \[1, 'sell'\]\]",
        r"Archetypen: \['Blue-Eyes'\]",
        r"Deck: Blue-Eyes \(aus Sammlung\) \[\('Blue-Eyes White Dragon', 2\), \('Sage with Eyes of Blue', 1\), \('Ash Blossom & Joyous Spring', 1\), \('Blue-Eyes Alternative White Dragon', 3\), \('The Melody of Awakening Dragon', 3\)\] \[\('Blue-Eyes Twin Burst Dragon', 1\), \('Blue-Eyes Spirit Dragon', 1\)\]",
        r"Editor offen: \[True, 'Blue-Eyes \(aus Sammlung\)'\]",
        r"Fehlend: \[\['Blue-Eyes Alternative White Dragon', 3\], \['The Melody of Awakening Dragon', 3\], \['Blue-Eyes Spirit Dragon', 1\]\]",
    ],
    "test_i18n.py": [
        r"Sprache: \['en', 'en', 'en-GB'\]",
        r"Texte: \['Binder', 'Add card', '3 cards', '2 boosters'\]",
        r"Platzhalter: \['“A” added to “B”.', '1 price updated', '4 prices updated'\]",
        r"Euro: €1,234.50",
        r"Kartensprache: \['EN', 'eng'\]",
        r"Deutsche Reste: 0 \[\]",
        r"Umgestellt: \['fr', 'fr', 'FR', '1\.234,50\\xa0€'\]",
        r"Französisch: \['Classeur', '1 carte', '2 cartes'\]",
        r"it-IT: \['it', 'Raccoglitore', 'Aggiungi carta'\] \| deutsche Reste: 0 \[\]",
        r"es-ES: \['es', 'Carpeta', 'Añadir carta'\] \| deutsche Reste: 0 \[\]",
        r"pt-PT: \['pt', 'Pasta', 'Adicionar carta'\] \| deutsche Reste: 0 \[\]",
        r"lb-LU: \['de', 'Ordner', 'Karte hinzufügen'\]",
        r"nl-NL: \['en', 'Binder', 'Add card'\]",
        r"Deutsch: \['de', 'Ordner', '2 Booster', '1\.234,50\\xa0€'\]",
    ],
    "test_hand_recap.py": [
        r"Glanz: \['holo', 'secret', 'plain', 'secret', 'holo'\]",
        r"Ansicht: \[True, 'Dunkler Magier', 'secret', 'SDY-DE006 · Secret Rare · 40,00\\xa0€'\]",
        r"Neigung: True True \| Folie sichtbar: True",
        r"Finger: True",
        r"Foto-Knopf: True \| Wechseln versteckt \(kein Foto\): True",
        r"Geschlossen: True",
        r"Hinweis im Dezember: True",
        r"Kennzahlen: 4 3 1 \['Blauäugig', 3\] 50 Dunkler Magier",
        r"Folien: [5-8] \| erste: 2026",
        r"Letzte: True True",
        r"Zurück: True",
        r"Teilen-Bild: \[1080, 1920\]",
        r"Gesehen gemerkt: 2026 \| Hinweis weg: True",
    ],
    "test_cardimages.py": [
        r"Modus: official \| Knopf: true",
        r"Offiziell: \[\['a', 'offiziell'\], \['b', 'offiziell'\], \['c', 'offiziell'\], \['d', 'keins'\]\]",
        r"Abrufe: \[46986414, 55144522, 89631139\] \| gespeichert: 3",
        r"Mein Foto: \[\['a', 'eigen'\], \['b', 'offiziell'\], \['c', 'offiziell'\], \['d', 'keins'\]\]",
        r"Nach Neustart: .* \| neue Abrufe: 0",
        r"Verbessert: Format 0\.6[89]\d? \| Helligkeit (7[5-9]|[89]\d|1\d\d) \| Ecke ist Karte \(nicht Tisch\): True",
    ],
}


def wait_for_server():
    for _ in range(50):
        try:
            urllib.request.urlopen(f"http://localhost:{PORT}/index.html", timeout=1)
            return
        except OSError:
            time.sleep(0.2)
    raise RuntimeError("Testserver startet nicht")


def check_global_names():
    """Jeder Name auf oberster Ebene kommt im Projekt nur einmal vor. Die Module brauchen das
    nicht, aber das Android-Bündel (tools/bundle.py) setzt alle Module zu einem Skript zusammen."""
    import re, glob, collections
    seen = collections.defaultdict(list)
    for f in sorted(glob.glob(os.path.join(ROOT, "js", "*.js"))):
        for line in open(f, encoding="utf-8"):
            m = re.match(r"^(?:export )?(?:const|let|var|function|async function|class)\s+([A-Za-z_$][\w$]*)", line)
            if m:
                seen[m.group(1)].append(os.path.basename(f))
    dupes = {k: v for k, v in seen.items() if len(v) > 1}
    if dupes:
        print("✗ Doppelte globale Namen:", dupes)
        return False
    print(f"✓ Globale Namen eindeutig ({len(seen)})")
    return True


def check_html_built():
    """index.html entspricht den Bausteinen in html/ (tools/build_html.py)."""
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "build_html.py"), "--check"], capture_output=True, text=True)
    print(("✓ " if r.returncode == 0 else "✗ ") + (r.stdout or r.stderr).strip())
    return r.returncode == 0


def check_element_ids():
    """Jedes els.name / $('name') im Code hat ein Element mit dieser id im HTML."""
    import glob
    html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
    ids = set(re.findall(r'\bid="([^"]+)"', html))
    used = {}
    for f in sorted(glob.glob(os.path.join(ROOT, "js", "*.js"))):
        if os.path.basename(f).startswith("lang-"):
            continue
        code = open(f, encoding="utf-8").read()
        for name in re.findall(r"\bels\.([A-Za-z_]\w*)", code) + re.findall(r"\$\('([\w-]+)'\)", code):
            used.setdefault(name, os.path.basename(f))
    missing = {k: v for k, v in used.items() if k not in ids}
    if missing:
        print("✗ Elemente fehlen im HTML:", missing)
        return False
    print(f"✓ Alle benutzten Elemente im HTML ({len(used)})")
    return True


def check_lint():
    """ESLint (wenn installiert; in GitHub läuft er als eigener Schritt)."""
    import shutil
    if not shutil.which("eslint"):
        print("– ESLint nicht installiert, übersprungen")
        return True
    r = subprocess.run(["eslint", "js"], cwd=ROOT, capture_output=True, text=True)
    if r.returncode:
        print("✗ ESLint:\n" + r.stdout[-3000:])
        return False
    print("✓ ESLint ohne Funde")
    return True


def check_types():
    """TypeScript prüft den JavaScript-Code mit (tsconfig.json; in GitHub läuft er als eigener Schritt)."""
    import shutil
    if not shutil.which("tsc"):
        print("– TypeScript nicht installiert, übersprungen")
        return True
    r = subprocess.run(["tsc", "-p", "."], cwd=ROOT, capture_output=True, text=True)
    if r.returncode:
        print("✗ TypeScript:\n" + r.stdout[-3000:])
        return False
    print("✓ TypeScript ohne Funde")
    return True


def check_i18n():
    """Jeder angezeigte Text steht in jeder Sprachdatei (tools/i18n_check.py)."""
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "i18n_check.py")], capture_output=True, text=True)
    print(("✓ " if r.returncode == 0 else "✗ ") + r.stdout.strip().replace("\n", "\n    "))
    return r.returncode == 0


def main():
    only = sys.argv[1:]
    if not check_html_built() or not check_global_names() or not check_element_ids() or not check_lint() or not check_types() or not check_i18n():
        sys.exit(1)
    server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT)], cwd=ROOT,
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    failed = []
    try:
        wait_for_server()
        # tests/support/sitecustomize.py macht die Modul-Exporte im Browser für die Tests sichtbar
        support = os.path.join(ROOT, "tests", "support")
        env = {**os.environ, "BASE_URL": f"http://localhost:{PORT}",
               "PYTHONPATH": os.pathsep.join(filter(None, [support, os.environ.get("PYTHONPATH")]))}
        for name, patterns in EXPECT.items():
            if only and name not in only:
                continue
            started = time.time()
            proc = subprocess.run([sys.executable, os.path.join(ROOT, "tests", name)], cwd=ROOT, env=env,
                                  capture_output=True, text=True, timeout=600)
            out = proc.stdout
            problems = []
            if proc.returncode != 0:
                problems.append(f"Abbruch (Code {proc.returncode}):\n{proc.stderr[-2000:]}")
            if "errors: []" not in out:
                problems.append("JavaScript-Fehler oder Test nicht bis zum Ende gelaufen")
            problems += [f"fehlt: {p}" for p in patterns if not re.search(p, out)]
            took = time.time() - started
            if problems:
                failed.append(name)
                print(f"✗ {name} ({took:.0f} s)")
                for p in problems:
                    print(f"    {p}")
                print("    --- Ausgabe ---\n    " + out[-3000:].replace("\n", "\n    "))
            else:
                print(f"✓ {name} ({took:.0f} s)")
    finally:
        server.terminate()
    if failed:
        print(f"\n{len(failed)} Test(s) fehlgeschlagen: {', '.join(failed)}")
        sys.exit(1)
    print("\nAlle Tests bestanden.")


if __name__ == "__main__":
    main()
