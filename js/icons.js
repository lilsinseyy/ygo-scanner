const SVG_NS = 'http://www.w3.org/2000/svg';

const ICONS = {
  // Menü
  scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><rect x="8.5" y="7" width="7" height="10" rx="1"/>',
  collection: '<rect x="3" y="6" width="12" height="15" rx="1.5"/><path d="M7 3h11.5A1.5 1.5 0 0 1 20 4.5V18"/>',
  deck: '<rect x="7" y="3" width="11" height="15" rx="1.5" transform="rotate(12 12.5 10.5)"/><rect x="4" y="5" width="11" height="15" rx="1.5"/>',
  exchange: '<path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5"/>',
  play: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.3"/><circle cx="15" cy="15" r="1.3"/><circle cx="15" cy="9" r="1.3"/><circle cx="9" cy="15" r="1.3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  // Dinge
  camera: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7l1.5-3h5L16 7"/><circle cx="12" cy="13.5" r="3.5"/>',
  page: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 16l-5-5-9 9"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.6-1-2.6 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.1"/><circle cx="9.5" cy="7.3" r="1.1"/><circle cx="14.5" cy="7.3" r="1.1"/>',
  news: '<rect x="3" y="4" width="15" height="16" rx="1.5"/><path d="M18 8h3v10.5a1.5 1.5 0 0 1-3 0M6.5 8h8M6.5 12h8M6.5 16h5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"/>',
  box: '<path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/>',
  copies: '<rect x="8" y="3" width="12" height="15" rx="1.5"/><path d="M5 7v12.5A1.5 1.5 0 0 0 6.5 21H15"/>',
  slab: '<rect x="5.5" y="2.5" width="13" height="19" rx="1.5"/><path d="M5.5 7.5h13"/><rect x="8.5" y="10.5" width="7" height="8" rx=".5"/>',
  qr: '<rect x="4" y="4" width="6" height="6" rx=".5"/><rect x="14" y="4" width="6" height="6" rx=".5"/><rect x="4" y="14" width="6" height="6" rx=".5"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 20h2M20 14v2"/>',
  pin: '<path d="M12 21s-6-5.6-6-10.5a6 6 0 0 1 12 0C18 15.4 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.2"/>',
  cart: '<path d="M3 4h2.5l2.2 11h10.8l2-8H6.6"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/>',
  cloud: '<path d="M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9.5a4 4 0 0 1-.5 8.5z"/>',
  coin: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5.5"/>',
  euro: '<path d="M17.5 6.5a7 7 0 1 0 0 11M4 10.5h9M4 13.5h9"/>',
  gift: '<rect x="4" y="9" width="16" height="4" rx=".5"/><path d="M5.5 13v8h13v-8M12 9v12M12 9C10.5 5 6 5 6.5 7.5 7 9 12 9 12 9zM12 9c1.5-4 6-4 5.5-1.5C17 9 12 9 12 9z"/>',
  // Spiel & Belohnung
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v5M8.5 20.5h7M10 18h4"/>',
  medal: '<path d="M7 3h4l1 3 1-3h4l-3 6.5M10 9.5L7 3"/><circle cx="12" cy="15" r="6"/><path d="M12 12l.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
  crown: '<path d="M4 8l4 4 4-7 4 7 4-4-2 11H6z"/><path d="M6 19h12"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="8.5" cy="8.5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="15.5" cy="15.5" r="1.2"/>',
  swords: '<path d="M4 4l11 11M4 4h3.5M4 4v3.5M20 4L9 15M20 4h-3.5M20 4v3.5M12.5 16.5l2.5-2.5 2.5 2.5-2.5 2.5zM11.5 16.5L9 14l-2.5 2.5L9 19zM17 19l2.5 2.5M7 19l-2.5 2.5"/>',
  quiz: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.6v.6M12 17v.01"/>',
  wand: '<path d="M4 20L15 9l1.5 1.5L5.5 21.5zM15 3.5v3M13.5 5h3M19.5 8v3M18 9.5h3M19 3.5v1.5"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
  flask: '<path d="M9 3h6M10 3v6L4.8 18.3A1.8 1.8 0 0 0 6.4 21h11.2a1.8 1.8 0 0 0 1.6-2.7L14 9V3M7 15h10"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>',
  // Hinweise & Aktionen
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  warn: '<path d="M12 4L2.8 20h18.4z"/><path d="M12 10v4.5M12 17.3v.01"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  report: '<path d="M4 5h16v11H9l-4 4v-4H4z"/><path d="M12 8v4M12 14.3v.01"/>',
  share: '<circle cx="6" cy="12" r="2.2"/><circle cx="18" cy="6" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M8 11l8-4M8 13l8 4"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v4.5h-4.5"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  // Bedienung
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  more: '<circle cx="5.5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18.5" cy="12" r="1.4"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
  book: '<path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M8 3v18M11 8h4"/>',
  trendUp: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  trendDown: '<path d="M3 7l6 6 4-4 8 8M15 17h6v-6"/>',
};

/** @param {string} name */
export function icon(name, extraClass = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `ico${extraClass ? ` ${extraClass}` : ''}`);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

// Symbol vor den Inhalt eines Elements setzen: withIcon(el('strong', 'Text'), 'bell')
/** @template {Element} T @param {T} node @param {string | null} name @returns {T} */
export function withIcon(node, name) {
  if (name) node.prepend(icon(name));
  return node;
}

// Text eines Elements samt Symbol neu setzen (statt textContent, das das Symbol löschen würde)
/** @param {Element} node @param {string | null} name @param {string} text */
export function setIconText(node, name, text) {
  node.replaceChildren(...(name ? [icon(name)] : []), text);
}

export function initIcons() {
  const symbols = Object.entries(ICONS)
    .map(([name, body]) => `<symbol id="i-${name}" viewBox="0 0 24 24">${body}</symbol>`).join('');
  const sprite = document.createElementNS(SVG_NS, 'svg');
  sprite.setAttribute('class', 'icon-sprite');
  sprite.setAttribute('aria-hidden', 'true');
  sprite.innerHTML = symbols;
  document.body.prepend(sprite);
}

/**
 * Leerzustand einer Liste beim ersten Benutzen: Symbol, ein Satz und – wo der nächste Schritt nicht
 * ohnehin daneben steht – ein Knopf dorthin (data-goto, siehe nav.js). Kurze Zwischenstände wie
 * „Suche…“ oder „Keine Treffer“ bleiben schlichte li.empty.
 * @param {string} text
 * @param {string} name  Symbol
 * @param {{ label: string, goto: string }} [action]
 */
export function emptyState(text, name, action) {
  const li = document.createElement('li');
  li.className = 'empty empty-state';
  const label = document.createElement('span');
  label.textContent = text;
  li.append(icon(name), label);
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.goto = action.goto;
    button.textContent = action.label;
    li.append(button);
  }
  return li;
}
