// An den Platz anpassen, vor allem bei großer Schrift am Handy:
// – einzeilige Texte: statt sie abzuschneiden, wird die Schrift schrittweise kleiner. Das CSS rechnet
//   die Größe mit var(--fit, 1) aus; hier wird nur der Faktor gesucht. Gemessen wird der Text selbst –
//   Überstand in den Innenabstand zählt für scrollWidth nicht.
// – Segment-Umschalter: passt die Reihe nicht, zu zweit nebeneinander statt 3 + 1 (keepBalanced).
// – Bereiche mit mehreren Anordnungen (Duell): die großzügigste, in der jede Beschriftung passt
//   (keepLayout). Gemessen statt fester Schwellen – jedes Handy hat eine andere Schrift.

const canvas = document.createElement('canvas').getContext('2d');

/**
 * Breite des sichtbaren Texts; bei einer Auswahlliste die der gewählten Option.
 * @param {HTMLElement} el
 */
function textWidth(el) {
  if (el instanceof HTMLSelectElement) {
    if (!canvas) return 0;
    canvas.font = getComputedStyle(el).font;
    return canvas.measureText(el.selectedOptions[0]?.textContent ?? '').width;
  }
  const text = document.createRange();
  text.selectNodeContents(el);
  return text.getBoundingClientRect().width;
}

/**
 * Sucht den größten Faktor (1, 0,95 … bis min), bei dem der Text in die Inhaltsbreite passt.
 * Ein unsichtbares Element bleibt unverändert – keepFitted holt das nach, sobald es Platz hat.
 * @param {HTMLElement} el
 * @param {number} [min] kleinster Faktor
 * @returns {boolean} ob der Text passt
 */
export function fitText(el, min = 0.55) {
  if (!el.clientWidth) return true;
  const style = getComputedStyle(el);
  const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  for (let step = 0; ; step++) {
    const fit = 1 - step * 0.05;
    el.style.setProperty('--fit', fit.toFixed(2));
    if (textWidth(el) <= room) return true;
    if (fit - 0.05 < min - 1e-9) return false;
  }
}

/**
 * Ruft refit auf, sobald sich die Breite von box ändert (Ansicht gezeigt, Drehen) oder eine Schrift
 * fertig geladen ist (die Zierschrift ist breiter als der Ersatz davor).
 * @param {HTMLElement} box
 * @param {() => void} refit
 */
function onRoomChange(box, refit) {
  let width = -1;
  new ResizeObserver(() => {
    if (box.clientWidth === width) return;
    width = box.clientWidth;
    refit();
  }).observe(box);
  document.fonts?.addEventListener('loadingdone', refit);
}

/**
 * Passt den Text erneut an, wenn sich der Platz ändert. Nach einer Textänderung ruft der Aufrufer
 * fitText selbst auf.
 * @param {HTMLElement} el
 * @param {number} [min]
 */
export function keepFitted(el, min) {
  onRoomChange(el, () => fitText(el, min));
}

/**
 * Zweite Stufe: passt der Text selbst verkleinert nicht, bekommt box die Klasse wideClass (dort hat
 * er mehr Platz, z. B. eine eigene Zeile) und wird dort angepasst. Erst wenn auch das nicht reicht,
 * kürzt das CSS mit „…“.
 * @param {HTMLElement} el
 * @param {number} min
 * @param {HTMLElement} box
 * @param {string} wideClass
 */
export function fitOrWiden(el, min, box, wideClass) {
  box.classList.remove(wideClass);
  if (fitText(el, min) || !el.clientWidth) return;
  box.classList.add(wideClass);
  fitText(el, min);
}

/**
 * fitOrWiden erneut, wenn sich die Breite von box ändert (das Umstellen selbst ändert sie nicht).
 * @param {HTMLElement} el
 * @param {number} min
 * @param {HTMLElement} box
 * @param {string} wideClass
 */
export function keepFittedOrWide(el, min, box, wideClass) {
  onRoomChange(box, () => fitOrWiden(el, min, box, wideClass));
}

/**
 * Segment-Umschalter mit drei oder mehr Knöpfen: Bricht die Reihe um, stehen die Knöpfe gleich breit
 * zu zweit (CSS: .segmented.two-rows) – sonst bliebe z. B. „Wert“ allein unter drei anderen.
 * Geprüft wird in der normalen Reihe; die Höhe ändert sich dabei, die Breite nicht (keine Schleife).
 * @param {HTMLElement} group
 */
export function keepBalanced(group) {
  let width = -1;
  new ResizeObserver(() => {
    if (group.clientWidth === width) return;
    width = group.clientWidth;
    group.classList.remove('two-rows');
    const rows = new Set([...group.children].map((button) => /** @type {HTMLElement} */ (button).offsetTop));
    group.classList.toggle('two-rows', rows.size > 1);
  }).observe(group);
}

/**
 * Passt jeder Text in seinen Kasten – vollständig und in einer Zeile?
 * @param {HTMLElement} box
 * @param {string} selector  welche Elemente zählen
 */
function textsFit(box, selector) {
  return [...box.querySelectorAll(selector)].every((item) => {
    const style = getComputedStyle(item);
    const room = item.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const text = document.createRange();
    text.selectNodeContents(item);
    const lines = [...text.getClientRects()].filter((rect) => rect.width > 0);
    if (!lines.length) return true;
    const oneLine = lines.every((rect) => Math.abs(rect.top - lines[0].top) < 2);
    return oneLine && Math.max(...lines.map((rect) => rect.right)) - Math.min(...lines.map((rect) => rect.left)) <= room + 0.5;
  });
}

/**
 * Wählt für einen Bereich die erste Anordnung (data-layout), in der alle Texte passen; passt keine,
 * gilt die letzte. Neu gewählt wird, wenn sich die Breite ändert, eine Schrift geladen ist oder der
 * Aufrufer die zurückgegebene Funktion aufruft (z. B. nach neuen Zahlen).
 * @param {HTMLElement} box
 * @param {string[]} layouts  von großzügig bis eng
 * @param {string} selector  welche Texte passen müssen
 * @returns {() => void}
 */
export function keepLayout(box, layouts, selector) {
  const choose = () => {
    if (!box.clientWidth) return; // unsichtbar: wenn der Bereich erscheint, ändert sich die Breite
    for (const layout of layouts) {
      box.dataset.layout = layout;
      if (textsFit(box, selector)) return;
    }
  };
  onRoomChange(box, choose);
  return choose;
}
