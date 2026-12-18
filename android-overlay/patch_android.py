"""Passt das von Capacitor erzeugte Android-Projekt an (läuft in GitHub Actions).

Aufruf: python3 android-overlay/patch_android.py <versionCode> <versionName>
- Kamera-Berechtigung (für die Kamera in der App)
- eigene App-Icons statt Capacitor-Logo
- Versionsnummer, damit sich Updates über die alte Version installieren lassen
- Sicherheitsregel: Capacitor fügt eigene Skripte direkt in die Seite ein → erlauben
- eigener nativer Code (Google-Texterkennung ML Kit, Preisalarm im Hintergrund) samt Abhängigkeiten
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
        # Preisalarm im Hintergrund: Benachrichtigungen (ab Android 13 muss der Nutzer zustimmen)
        '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    ]
    for perm in perms:
        if perm not in xml:
            xml = xml.replace("</manifest>", f"    {perm}\n</manifest>")
    # Android-Sicherung ins Google-Konto ausdrücklich erlauben (sichert den App-Speicher samt Backup-Datei)
    if 'android:allowBackup="false"' in xml:
        xml = xml.replace('android:allowBackup="false"', 'android:allowBackup="true"')
    elif "android:allowBackup" not in xml:
        xml = xml.replace("<application", '<application android:allowBackup="true"', 1)
    # Startbildschirm-Widget anmelden
    receiver = """        <receiver android:name=".YgoWidgetProvider" android:exported="false" android:label="@string/ygo_widget_label">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/ygo_widget_info" />
        </receiver>
"""
    if "YgoWidgetProvider" not in xml:
        if "</application>" not in xml:
            sys.exit("</application> im Manifest nicht gefunden.")
        xml = xml.replace("</application>", receiver + "    </application>", 1)
    open(path, "w", encoding="utf-8").write(xml)


def patch_icons():
    res = os.path.join(ANDROID, "res")
    # Capacitor-Logo entfernen; unser eigenes anpassbares Vektor-Symbol kommt aus android-overlay/res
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


MLKIT = "implementation 'com.google.mlkit:text-recognition:16.0.1'"
AUTH = "implementation 'com.google.android.gms:play-services-auth:21.3.0'"
BARCODE = "implementation 'com.google.mlkit:barcode-scanning:17.3.0'"
WORK = "implementation 'androidx.work:work-runtime:2.9.1'"  # Preisalarm im Hintergrund


def patch_native_code():
    """Eigene Java-Dateien (Plugins, MainActivity) ins Projekt kopieren."""
    package_dir = os.path.join(ANDROID, "java", "io", "github", "lilsinseyy", "ygoscanner")
    os.makedirs(package_dir, exist_ok=True)
    source = os.path.join(ROOT, "android-overlay", "java")
    for name in os.listdir(source):
        if name.endswith(".java"):
            shutil.copy(os.path.join(source, name), os.path.join(package_dir, name))

    path = os.path.join(ROOT, "android", "app", "build.gradle")
    gradle = open(path, encoding="utf-8").read()
    for dep in (MLKIT, AUTH, BARCODE, WORK):
        if dep not in gradle:
            gradle, n = re.subn(r"(\ndependencies\s*\{)", r"\1\n    " + dep, gradle, count=1)
            if not n:
                sys.exit("dependencies-Block in app/build.gradle nicht gefunden.")
    open(path, "w", encoding="utf-8").write(gradle)


def patch_csp(test):
    """Capacitor brauchte früher Inline-Skripte für seine Brücke zu Android; Capacitor 7 richtet sie,
    wo die WebView es kann, ohne ein. test=True (Test-APK „CSP-Test“) lässt die Ausnahme weg und
    markiert die Seite, damit js/csp-test.js anzeigt, ob die Brücke trotzdem steht."""
    path = os.path.join(ROOT, "www", "index.html")
    html = open(path, encoding="utf-8").read()
    if test:
        html = html.replace("<html", "<html data-csp-test", 1)
    else:
        html = html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'", 1)
    open(path, "w", encoding="utf-8").write(html)


if __name__ == "__main__":
    version_code, version_name = sys.argv[1], sys.argv[2]
    patch_manifest()
    patch_icons()
    patch_version(version_code, version_name)
    patch_csp(os.environ.get("CSP_TEST") == "true")
    patch_native_code()
    print(f"Android-Projekt angepasst: Version {version_name} ({version_code})")
