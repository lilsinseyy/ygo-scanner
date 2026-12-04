// Minimaler Browser-Ersatz für Einzeltests in Node: genug, damit die Module laden.
// Die Rechenfunktionen selbst brauchen keine Seite.

const memory = new Map();
globalThis.localStorage = {
  getItem: (key) => (memory.has(key) ? memory.get(key) : null),
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: (key) => memory.delete(key),
  clear: () => memory.clear(),
};
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.dispatchEvent = () => true;
globalThis.document = {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => ({ style: {}, setAttribute() {}, append() {} }),
  addEventListener() {},
  documentElement: { lang: 'de', style: {} },
};
// Node hat einen Tab-Kanal, der den Prozess offen hält – im Test gibt es keine anderen Tabs
delete globalThis.BroadcastChannel;
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
// Deutsch als App-Sprache, damit die Texte gleich bleiben
globalThis.localStorage.setItem('ygo.lang', 'de');
