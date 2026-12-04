import os, tempfile, base64
OUT = tempfile.gettempdir()
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

SIZE = "(u)=>new Promise(r=>{const i=new Image();i.onload=()=>r([i.naturalWidth,i.naturalHeight]);i.src=u})"
with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    pg = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block").new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html")
    pg.evaluate("localStorage.setItem('ygo.lastBackup', new Date().toISOString()); localStorage.setItem('ygo.collection', JSON.stringify([{id:'a',name:'Testkarte',quantity:1}]))")
    pg.reload(); pg.wait_for_timeout(400)
    print("Kamera:", pg.evaluate("[CAMERA_SIZE.width.ideal, CAMERA_SIZE.height.ideal]"))
    # Großes Testbild (3000×4000, mit Details, damit JPEG realistisch groß wird)
    big = pg.evaluate("""(()=>{const c=document.createElement('canvas');c.width=3000;c.height=4000;const g=c.getContext('2d');
      for(let i=0;i<4000;i++){g.fillStyle=`hsl(${i%360},70%,${30+(i*7)%40}%)`;g.fillRect((i*97)%3000,(i*131)%4000,60,60);}
      window.__big=c;return c.toDataURL('image/jpeg',0.9).split(',')[1]})()""")
    open(OUT + "/big.jpg", "wb").write(base64.b64decode(big))
    for q in ["standard", "high", "max"]:
        size = pg.evaluate(f"(async()=>{{save(PHOTO_QUALITY_KEY,'{q}');const u=encodePhoto(window.__big);return [...await ({SIZE})(u), Math.round(u.length/1024)]}})()")
        print(f"Qualität {q}:", size[:2], "gültig:", pg.evaluate(f"isPhoto(encodePhoto(window.__big))"))
    # Ordner: eigenes Foto in 4K
    pg.evaluate("save(PHOTO_QUALITY_KEY,'max')")
    pg.click("#tab-sammlung"); pg.click("#viewBinder"); pg.wait_for_timeout(300)
    with pg.expect_file_chooser() as chooser:
        pg.evaluate("startBinderPhoto('a')")
    chooser.value.set_files(OUT + "/big.jpg"); pg.wait_for_timeout(1500)
    print("Ordnerfoto:", pg.evaluate(f"PhotoDB.get('a').then({SIZE})"))
    # Backups verkleinern
    sizes = pg.evaluate(f"""(async()=>{{const b=await withPhotos(buildBackup());const i=await withPhotos(buildBackup(), INTERNAL_PHOTO_SIDE);
      return [await ({SIZE})(b.photos.a), await ({SIZE})(i.photos.a)]}})()""")
    print("Backup-Foto:", sizes[0], "Android-Sicherung:", sizes[1])
    # Einstellung
    pg.click("#tab-einstellungen"); pg.wait_for_timeout(400)
    print("Einstellung:", pg.input_value("#photoQuality"), "|", pg.text_content("#photoQualityInfo")[:40])
    pg.select_option("#photoQuality", "standard"); print("Gespeichert:", pg.evaluate("photoQuality().id"))
    print("errors:", errs)
