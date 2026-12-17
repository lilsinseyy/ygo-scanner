"""Orden: jeder Entwurf ergibt gültiges SVG, Zierden erscheinen genau dort, wo sie eingetragen sind."""

DRAW_ALL = """(() => {
  const designs = [
    ...Object.entries(MEDAL_DESIGNS),
    ...RANK_DESIGNS.map((d, i) => ['rang' + i, d]),
    ...[0, 1, 2, 3].map((t) => ['stufe' + t, tierDesign('round', 'blue', 'royal', t, 4)]),
  ];
  return designs.map(([key, design]) => {
    const svg = medalBadge(design, design.icon ?? '★').innerHTML;
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const box = document.createElement('div'); box.style.width = '80px'; box.innerHTML = svg; document.body.append(box);
    const size = box.querySelector('svg').getBBox();
    box.remove();
    return {
      key, deco: design.deco ?? [], metal: design.metal, shape: design.shape,
      broken: Boolean(doc.querySelector('parsererror')),
      drawn: size.width > 50 && size.height > 80,
      crown: /fill="url\\(#md\\d+k\\)"/.test(svg),
      wings: svg.includes('translate(100 0) scale(-1 1)'),
      halo: /url\\(#md\\d+hg\\)/.test(svg),
      gems: (svg.match(/ r="2\\.1"/g) ?? []).length,
      ids: [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]),
    };
  });
})()"""


def test_jeder_orden_ist_gueltig_und_traegt_genau_seine_zierden(new_app):
    app = new_app().open()
    medals = app.js(DRAW_ALL)
    assert len(medals) > 100
    assert [m["key"] for m in medals if m["broken"] or not m["drawn"]] == []
    for m in medals:
        for deco in ("crown", "wings", "halo"):
            assert m[deco] == (deco in m["deco"]), f"{m['key']}: {deco}"
        # Edelsteine nur bei Edelmetall an Spitzen (Stern, Sonne, Kreuz)
        spiky = m["shape"] in ("star5", "star8", "sun", "cross")
        assert (m["gems"] > 0) == (spiky and m["metal"] in ("gold", "platinum", "obsidian")), m["key"]
    # Verläufe und Masken haben je Orden eigene IDs – sonst färbt ein Orden den nächsten
    ids = [i for m in medals for i in m["ids"]]
    assert len(ids) == len(set(ids))
    # die höchste Sammelstufe leuchtet
    assert [m["halo"] for m in medals if m["key"].startswith("stufe")] == [False, False, False, True]
