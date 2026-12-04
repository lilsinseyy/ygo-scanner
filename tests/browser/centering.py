import os, tempfile
OUT = tempfile.gettempdir()
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright
DRAW = """(([rot, skew])=>{const c=document.createElement('canvas');c.width=1200;c.height=1500;const g=c.getContext('2d');
  g.fillStyle='#151515';g.fillRect(0,0,1200,1500);
  g.translate(600,750);g.rotate(rot*Math.PI/180);g.transform(1,0,skew,1,0,0);g.translate(-295,-430);
  // Karte 590x860: Rand links 20, rechts 40 (=> 67/33), oben 25, unten 25 (=> 50/50)
  g.fillStyle='#caa24e';g.fillRect(0,0,590,860);g.fillStyle='#2b5aa0';g.fillRect(20,25,530,810);
  g.fillStyle='#e8e0c8';g.fillRect(60,120,450,400);
  session.lastScanFull=c.toDataURL('image/jpeg',0.95);})"""
with sync_playwright() as p:
    b=p.chromium.launch(**LAUNCH)
    pg=b.new_context(locale="de-DE", viewport={"width":390,"height":844},service_workers="block").new_page(); errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://**", lambda r: r.fulfill(status=404, body=''))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(400)
    pg.click("#tab-scan"); pg.click("#sub-echtheit")
    for rot, skew in [(0,0),(4,0),(-3,0.03)]:
        pg.evaluate(DRAW, [rot, skew]); pg.evaluate("grading.sides.front=null")
        pg.click("#viewAuth"); pg.click("#viewGrading"); pg.wait_for_timeout(1500)
        st=pg.evaluate("(()=>{const s=grading.sides.front;return {mode:s.mode,points:s.points,tilt:s.tilt&&+s.tilt.toFixed(2),quad:s.quad.map(q=>q.map(v=>+v.toFixed(3)))}})()")
        print(f"rot {rot} skew {skew}:", st)
        print("  ", pg.inner_text("#gradingResult").split("\n\n")[0].replace("\n"," | "))
    # Linie antippen + nudge
    pg.locator('[data-line="iR"]').click(force=True); pg.wait_for_timeout(100)
    print("Nudge sichtbar:", pg.is_visible("#gradingNudge"), pg.text_content("#gradingNudgeLabel"))
    before=pg.evaluate("grading.sides.front.lines.iR")
    pg.click('[data-nudge="1"]'); pg.click('[data-nudge="1"]')
    after=pg.evaluate("grading.sides.front.lines.iR"); print("Nudge px:", round((after-before)*grading_w,2) if (grading_w:=pg.evaluate("grading.sides.front.warped.width")) else None, "Lupe sichtbar:", pg.is_visible("#gradingLoupe"))
    # Ecken-Modus
    pg.click("#gradingWarp"); pg.wait_for_timeout(200)
    print("Ecken-Modus:", pg.evaluate("grading.sides.front.mode"), pg.locator("#gradingStage .gcorner").first.is_visible(), pg.text_content("#gradingWarp"))
    h=pg.locator('[data-corner="0"]').bounding_box(); pg.mouse.move(h['x']+18,h['y']+18); pg.mouse.down(); pg.mouse.move(h['x']+22,h['y']+20,steps=3)
    print("Lupe beim Ziehen:", pg.is_visible("#gradingLoupe")); pg.mouse.up()
    pg.screenshot(path=OUT + "/g_corner.png")
    pg.click("#gradingWarp"); pg.wait_for_timeout(1500); print("zurück:", pg.evaluate("grading.sides.front.mode"))
    # Nicht erkennbares Bild → Ecken-Modus
    pg.evaluate("(()=>{const c=document.createElement('canvas');c.width=600;c.height=600;const g=c.getContext('2d');g.fillStyle='#777';g.fillRect(0,0,600,600);session.lastScanFull=c.toDataURL();grading.sides.front=null})()")
    pg.click("#gradingUseScan"); pg.wait_for_timeout(800); print("Unklar:", pg.evaluate("grading.sides.front.mode"))
    pg.evaluate(DRAW,[2,0]); pg.click("#gradingUseScan"); pg.wait_for_timeout(1500)
    pg.screenshot(path=OUT + "/g_lines.png", full_page=False)
    pg.locator("#gradingStage").screenshot(path=OUT + "/g_stage.png")
    print("errors:", errs)
