// Minimaler Browser-Ersatz für Einzeltests in Node: genug, damit die Module laden und
// Funktionen mit kleinen Anzeige-Nebenwirkungen (Statuszeile, Meldung) laufen.
// Geprüft wird in den Tests nur, was mit den Daten passiert.

const memory = new Map();
globalThis.localStorage = {
  getItem: (key) => (memory.has(key) ? memory.get(key) : null),
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: (key) => memory.delete(key),
  clear: () => memory.clear(),
};

// Ersatz-Element: nimmt jede Änderung an und tut sonst nichts
function fakeElement() {
  return {
    textContent: '',
    value: '',
    hidden: false,
    disabled: false,
    checked: false,
    open: false,
    dataset: {},
    style: { setProperty() {} },
    options: [],
    children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    append() {},
    prepend() {},
    replaceChildren() {},
    remove() {},
    setAttribute() {},
    removeAttribute() {},
    addEventListener() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    closest: () => null,
    showModal() {},
    close() {},
    getContext: () => null,
  };
}

// Zeitgeber der Anzeige (Meldung ausblenden …) sollen den Testprozess nicht aufhalten
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (...args) => {
  const timer = realSetTimeout(...args);
  timer.unref?.();
  return timer;
};

const elements = new Map();
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.dispatchEvent = () => true;
globalThis.confirm = () => true;
globalThis.location = { hash: '', search: '', href: 'http://localhost/', origin: 'http://localhost' };
globalThis.document = {
  getElementById: (id) => {
    if (!elements.has(id)) elements.set(id, fakeElement());
    return elements.get(id);
  },
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: fakeElement,
  createElementNS: fakeElement,
  addEventListener() {},
  body: fakeElement(),
  documentElement: { lang: 'de', style: { setProperty() {} }, dataset: {} },
};
// Node hat einen Tab-Kanal, der den Prozess offen hält – im Test gibt es keine anderen Tabs
delete globalThis.BroadcastChannel;
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
// Deutsch als App-Sprache, damit die Texte gleich bleiben; Startanimation aus
function defaults() {
  globalThis.localStorage.setItem('ygo.lang', 'de');
  globalThis.localStorage.setItem('ygo.intro', 'false');
}
defaults();

/** Gespeicherte Daten zwischen zwei Tests löschen (Grundeinstellungen bleiben) */
export function resetStorage() {
  memory.clear();
  defaults();
}
