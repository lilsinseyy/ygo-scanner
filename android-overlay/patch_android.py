"""Passt das von Capacitor erzeugte Android-Projekt an (läuft in GitHub Actions).

Aufruf: python3 android-overlay/patch_android.py <versionCode> <versionName>
- Kamera-Berechtigung (für die Kamera in der App)
- eigene App-Icons statt Capacitor-Logo
- Versionsnummer, damit sich Updates über die alte Version installieren lassen
- Sicherheitsregel: Capacitor fügt eigene Skripte direkt in die Seite ein → erlauben
"""

import os
import re
import shutil
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
ANDROID = os.path.join(ROOT, "android", "app", "src", "main")


def patch_manifest():
    path = os.path.join(ANDROID, "AndroidManifest.xml")
    xml = open(path, encoding="utf-8").read()
    perms = [
        '<uses-permission android:name="android.permission.CAMERA" />',
        '<uses-feature android:name="android.hardware.camera" android:required="false" />',
        '<uses-feature android:name="android.hardware.camera.flash" android:required="false" />',
    ]
    for perm in perms:
        if perm not in xml:
            xml = xml.replace("</manifest>", f"    {perm}\n</manifest>")
    open(path, "w", encoding="utf-8").write(xml)


def patch_icons():
    res = os.path.join(ANDROID, "res")
    # Adaptive Icons (Capacitor-Logo) entfernen, damit unsere PNGs genutzt werden
    shutil.rmtree(os.path.join(res, "mipmap-anydpi-v26"), ignore_errors=True)
    overlay = os.path.join(ROOT, "android-overlay", "res")
    for folder in os.listdir(overlay):
        target = os.path.join(res, folder)
        os.makedirs(target, exist_ok=True)
        for name in os.listdir(os.path.join(overlay, folder)):
            shutil.copy(os.path.join(overlay, folder, name), os.path.join(target, name))


def patch_version(code, name):
    path = os.path.join(ROOT, "android", "app", "build.gradle")
    gradle = open(path, encoding="utf-8").read()
    gradle, n1 = re.subn(r"versionCode\s+\d+", f"versionCode {code}", gradle)
    gradle, n2 = re.subn(r'versionName\s+"[^"]*"', f'versionName "{name}"', gradle)
    if not (n1 and n2):
        sys.exit("versionCode/versionName nicht gefunden – Capacitor-Vorlage hat sich geändert.")
    open(path, "w", encoding="utf-8").write(gradle)


def patch_csp():
    path = os.path.join(ROOT, "www", "index.html")
    html = open(path, encoding="utf-8").read()
    html = html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'", 1)
    open(path, "w", encoding="utf-8").write(html)


if __name__ == "__main__":
    version_code, version_name = sys.argv[1], sys.argv[2]
    patch_manifest()
    patch_icons()
    patch_version(version_code, version_name)
    patch_csp()
    print(f"Android-Projekt angepasst: Version {version_name} ({version_code})")
