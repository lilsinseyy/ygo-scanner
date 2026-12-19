"""Baut data/card-index.json: Bild-Fingerabdrücke aller Yu-Gi-Oh!-Karten.

Läuft über GitHub Actions (.github/workflows/build-index.yml), nicht im Browser.
- Kartenliste und Artworks kommen von der YGOPRODeck-API
- Bereits bekannte Bilder werden aus dem vorhandenen Index übernommen,
  heruntergeladen wird nur, was neu ist (schont die API)
- Anfragen sind gedrosselt (deutlich unter dem Limit von 20/s)
- Bilder werden nicht gespeichert, nur ihre Fingerabdrücke
- dazu je Karte Kartenart und Stufe/Rang/Link-Wert (für das Sortieren der Sammlung)
"""

import base64
import io
import json
import os
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone

import requests
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from fingerprint import FP_VERSION, PHASH_BYTES, fingerprint  # noqa: E402

API = "https://db.ygoprodeck.com/api/v7/cardinfo.php"
OUT = os.path.join(os.path.dirname(__file__), "..", "data", "card-index.json")
HEADERS = {"User-Agent": "ygo-scanner-index-builder (https://github.com/lilsinseyy/ygo-scanner)"}
MAX_PER_SECOND = 8
WORKERS = 4
LIMIT = int(os.environ.get("INDEX_LIMIT", "0"))  # zum Testen: nur die ersten N Bilder


class RateLimiter:
    def __init__(self, per_second):
        self.interval = 1.0 / per_second
        self.lock = threading.Lock()
        self.next = time.monotonic()

    def wait(self):
        with self.lock:
            now = time.monotonic()
            if self.next > now:
                time.sleep(self.next - now)
            self.next = max(now, self.next) + self.interval


limiter = RateLimiter(MAX_PER_SECOND)
session = requests.Session()
session.headers.update(HEADERS)


def get(url, attempts=4):
    for attempt in range(attempts):
        limiter.wait()
        try:
            res = session.get(url, timeout=30)
            if res.status_code == 200:
                return res
            if res.status_code in (429, 500, 502, 503, 504):
                time.sleep(5 * (attempt + 1))
                continue
            return None
        except requests.RequestException:
            time.sleep(3 * (attempt + 1))
    return None


def load_previous():
    """Fingerabdrücke aus dem bisherigen Index – nur bei gleicher Algorithmus-Version."""
    try:
        with open(OUT, encoding="utf-8") as f:
            old = json.load(f)
    except (OSError, ValueError):
        return {}
    if old.get("fpVersion") != FP_VERSION:
        return {}
    phash = base64.b64decode(old["phash"])
    color = base64.b64decode(old["color"])
    known = {}
    for i, img_id in enumerate(old["imgs"]):
        known[img_id] = (phash[i * PHASH_BYTES:(i + 1) * PHASH_BYTES], color[i * 48:(i + 1) * 48])
    return known


def card_meta(card, frames):
    """[Kartenart, Wert] – Kartenart als Nummer in frames, Wert = Stufe, Rang (Xyz) oder Link-Wert, sonst -1."""
    frame = card.get("frameType") or ""
    if frame not in frames:
        frames.append(frame)
    value = card.get("linkval") if frame == "link" else card.get("level")
    return [frames.index(frame), value if isinstance(value, int) else -1]


def process(img_id, url):
    res = get(url)
    if res is None:
        return img_id, None
    try:
        img = Image.open(io.BytesIO(res.content))
        return img_id, fingerprint(img)
    except Exception as err:  # beschädigtes Bild o. Ä.
        print(f"  Fehler bei Bild {img_id}: {err}", flush=True)
        return img_id, None


def main():
    print("Lade Kartenliste …", flush=True)
    res = get(API)
    if res is None:
        sys.exit("Kartenliste konnte nicht geladen werden.")
    cards = res.json()["data"]

    entries = []  # (img_id, card_id, url)
    names = {}
    frames = []
    meta = {}
    for card in cards:
        names[str(card["id"])] = card["name"]
        meta[str(card["id"])] = card_meta(card, frames)
        for image in card.get("card_images", []):
            url = image.get("image_url_cropped")
            if url:
                entries.append((image["id"], card["id"], url))
    if LIMIT:
        entries = entries[:LIMIT]
    print(f"{len(cards)} Karten, {len(entries)} Artworks", flush=True)

    known = load_previous()
    todo = [(i, u) for i, _, u in entries if i not in known]
    print(f"{len(entries) - len(todo)} bekannt, {len(todo)} neu herunterzuladen", flush=True)

    results = dict(known)
    failed = 0
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        futures = [pool.submit(process, i, u) for i, u in todo]
        for n, future in enumerate(as_completed(futures), 1):
            img_id, fp = future.result()
            if fp is None:
                failed += 1
            else:
                results[img_id] = fp
            if n % 500 == 0:
                print(f"  {n}/{len(todo)} …", flush=True)

    imgs, ids, phash, color = [], [], bytearray(), bytearray()
    for img_id, card_id, _ in entries:
        fp = results.get(img_id)
        if fp is None:
            continue
        imgs.append(img_id)
        ids.append(card_id)
        phash += fp[0]
        color += fp[1]

    used = {str(i) for i in ids}
    index = {
        "fpVersion": FP_VERSION,
        "generated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "YGOPRODeck API (https://ygoprodeck.com/api-guide/)",
        "count": len(imgs),
        "imgs": imgs,
        "ids": ids,
        "names": {k: v for k, v in names.items() if k in used},
        "frames": frames,
        "meta": {k: v for k, v in meta.items() if k in used},
        "phash": base64.b64encode(bytes(phash)).decode(),
        "color": base64.b64encode(bytes(color)).decode(),
    }
    # Abbrechen, wenn zu viel schiefging – lieber alten Index behalten
    if entries and failed > len(entries) * 0.2:
        sys.exit(f"Zu viele Fehler ({failed}) – Index wird nicht übernommen.")

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Fertig: {len(imgs)} Fingerabdrücke, {failed} Fehler, {os.path.getsize(OUT) // 1024} KB", flush=True)


if __name__ == "__main__":
    main()
