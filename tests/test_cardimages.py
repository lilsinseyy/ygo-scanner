"""Offizielle Kartenbilder (einmal laden, dann gespeichert), Umschalter im Ordner,
automatisch verbesserte eigene Fotos (freistellen, geraderücken, aufhellen)."""
import io, os, json
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

def jpeg(color):
    im = Image.new("RGB", (421, 614), color)
    ImageDraw.Draw(im).rectangle((40, 100, 380, 400), fill=(240, 240, 240))
    buf = io.BytesIO(); im.save(buf, "JPEG", quality=85); return buf.getvalue()

IMAGES = {46986414: jpeg((90, 40, 140)), 55144522: jpeg((20, 140, 120)), 89631139: jpeg((200, 120, 40))}
requests = []

def images(route):
    cid = int(route.request.url.rsplit("/", 1)[-1].split(".")[0])
    requests.append(cid)
    if cid not in IMAGES:
        return route.fulfill(status=404, body="")
    route.fulfill(status=200, body=IMAGES[cid], headers={"Content-Type": "image/jpeg", "Access-Control-Allow-Origin": "*"})

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    ctx = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block")
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://images.ygoprodeck.com/**", images)
    pg.route("https://db.ygoprodeck.com/**", lambda r: r.fulfill(status=400, body="{}"))
    pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)
    coll = [
        {"id": "a", "name": "Dunkler Magier", "cardId": 46986414, "quantity": 1},
        {"id": "b", "name": "Topf der Gier", "cardId": 55144522, "quantity": 2},
        {"id": "c", "name": "Blauäugiger w. Drache", "cardId": 89631139, "quantity": 1},
        {"id": "d", "name": "Ohne ID", "quantity": 1},
    ]
    pg.evaluate(f"localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(coll)})); localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString()))")
    pg.reload(); pg.wait_for_timeout(600)
    pg.evaluate("PhotoDB.set('a', 'data:image/jpeg;base64,/9j/EIGENES')")

    pg.click("#tab-sammlung"); pg.click("#viewBinder"); pg.wait_for_timeout(2500)
    imgs = lambda: pg.evaluate("[...document.querySelectorAll('#binderGrid .pocket')].filter(p=>p.dataset.id).map(p=>{const i=p.querySelector('img');return [p.dataset.id, i? (i.src.includes('EIGENES')?'eigen':'offiziell'):'keins']})")
    print("Modus:", pg.evaluate("cardImageMode()"), "| Knopf:", pg.get_attribute("#binderImageSwitch [data-img='official']", "aria-pressed"))
    print("Offiziell:", sorted(imgs()))
    print("Abrufe:", sorted(requests), "| gespeichert:", pg.evaluate("CardImageDB.count()"))

    pg.click("#binderImageSwitch [data-img='own']"); pg.wait_for_timeout(500)
    print("Mein Foto:", sorted(imgs()))
    pg.click("#binderImageSwitch [data-img='official']"); pg.wait_for_timeout(300)

    # Neustart: Bilder kommen aus dem Speicher, kein neuer Abruf
    before = len(requests)
    pg.reload(); pg.wait_for_timeout(600)
    pg.click("#tab-sammlung"); pg.click("#viewBinder"); pg.wait_for_timeout(1200)
    print("Nach Neustart:", sorted(imgs()), "| neue Abrufe:", len(requests) - before)

    # Eigene Fotos verbessern: schräge, dunkle Karte auf dunklem Tisch
    res = pg.evaluate("""(async()=>{
      const c=document.createElement('canvas');c.width=1200;c.height=1600;const g=c.getContext('2d');
      g.fillStyle='rgb(14,12,10)';g.fillRect(0,0,1200,1600);
      g.save();g.translate(600,800);g.rotate(4*Math.PI/180);
      g.fillStyle='rgb(70,60,48)';g.fillRect(-412,-600,824,1200);
      g.fillStyle='rgb(40,35,30)';g.fillRect(-340,-480,680,640);
      g.fillStyle='rgb(95,90,80)';g.fillRect(-340,240,680,300);g.restore();
      const url=enhanceCardPhoto(c,null,{side:1600,q:0.9});
      const img=await new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.src=url});
      const k=document.createElement('canvas');k.width=img.width;k.height=img.height;const kc=k.getContext('2d');kc.drawImage(img,0,0);
      const d=kc.getImageData(0,0,k.width,k.height).data;let s=0;for(let i=0;i<d.length;i+=4)s+=(d[i]+d[i+1]+d[i+2])/3;
      const corner=kc.getImageData(5,5,1,1).data;
      return [img.width,img.height,Math.round(s/(d.length/4)), corner[0]]})()""")
    w, h, mean, corner = res
    print("Verbessert: Format", round(w / h, 3), "| Helligkeit", mean, "| Ecke ist Karte (nicht Tisch):", corner > 40)
    print("errors:", errs)
    b.close()
