import { _t } from './i18n.js';
import { ctx2d, el, els, present, priceText, targetClosest } from './core.js';
import { getCollection, WISHLIST } from './collection.js';
import { shareCanvas } from './ui.js';
import { quizStats } from './quiz.js';
import { available, fillCosmeticSelect } from './rewards.js';
import { atRank } from './ranks.js';
import { addCollectionUnlocks } from './sleeves.js';
import { renderShowcaseCanvas } from './showcase-draw.js';
import { SC_H, SC_W } from './showcase-case.js';
import { load, save } from './store.js';
import { foilOf, normalizeName } from './cardtext.js';
import { showToast } from './toast.js';
import { getGoals } from './goals-data.js';
import { getProfile } from './profile.js';
import { cardsAtLeast, cs } from './stats.js';

export const SHOWCASE_KEY = 'ygo.showcase';

const quizBest = () => quizStats().best;

/** @type {(Unlock & { count: number })[]} */
const SHOWCASE_LAYOUTS = [
  { id: 'grid9', label: _t('3 × 3'), need: _t('immer verfügbar'), ok: () => true, free: true, count: 9 },
  { id: 'grid4', label: _t('2 × 2'), need: _t('immer verfügbar'), ok: () => true, free: true, count: 4 },
  { id: 'hero', label: _t('Star + 4'), need: _t('50 Karten gesammelt'), ok: cardsAtLeast(50), count: 5 },
  { id: 'podium', label: _t('Siegertreppchen'), need: _t('ein Karten-Quiz gespielt'), ok: () => quizStats().games >= 1, count: 3 },
  { id: 'grid12', label: _t('4 × 3'), need: _t('250 Karten gesammelt'), ok: cardsAtLeast(250), count: 12 },
];

/** @param {string} id */
const layoutCount = (id) => SHOWCASE_LAYOUTS.find((l) => l.id === id)?.count ?? 9;

/** @type {Unlock[]} */
const SHOWCASE_BACKGROUNDS = [
  { id: 'velvet', label: _t('Samt'), need: _t('immer verfügbar'), ok: () => true, free: true },
  { id: 'parchment', label: _t('Pergament'), need: _t('immer verfügbar'), ok: () => true, free: true },
  { id: 'glacier', label: _t('Gletscher'), need: _t('100 Karten gesammelt'), ok: cardsAtLeast(100) },
  { id: 'night', label: _t('Sternennacht'), need: _t('7 Tage am Stück gescannt'), ok: () => cs().streak >= 7 },
  { id: 'holo', label: _t('Holo-Regenbogen'), need: _t('10 Booster geöffnet'), ok: () => cs().openings >= 10 },
  { id: 'dragon', label: _t('Drachenfeuer'), need: _t('Quartett: Rang Veteran'), ok: (p) => atRank('Veteran')(p) },
  { id: 'shadow', label: _t('Schattenreich'), need: _t('300 Punkte im Karten-Quiz'), ok: () => quizBest() >= 300 },
  { id: 'millennium', label: _t('Millennium-Gold'), need: _t('erstes komplettes Set'), ok: () => cs().sets >= 1 },
  { id: 'sakura', label: _t('Kirschblüten'), need: _t('10 Karten-Quiz gespielt'), ok: () => quizStats().games >= 10 },
  { id: 'abyss', label: _t('Tiefsee'), need: _t('eine Karte über 100 €'), ok: () => cs().maxPrice >= 100 },
  { id: 'emerald', label: _t('Smaragd-Samt'), need: _t('3 komplette Sets'), ok: () => cs().sets >= 3 },
  { id: 'cosmos', label: _t('Kosmos'), need: _t('600 Punkte im Karten-Quiz'), ok: () => quizBest() >= 600 },
];

/** @type {Unlock[]} */
export const SHOWCASE_FRAMES = [
  { id: 'plain', label: _t('Schlicht'), need: _t('immer verfügbar'), ok: () => true, free: true },
  { id: 'gold', label: _t('Goldrahmen'), need: _t('25 Karten gesammelt'), ok: cardsAtLeast(25) },
  { id: 'holo', label: _t('Holo'), need: _t('eine Karte über 50 €'), ok: () => cs().maxPrice >= 50 },
  { id: 'crystal', label: _t('Kristall'), need: _t('Sammlungswert über 250 €'), ok: () => cs().value >= 250 },
  { id: 'millennium', label: _t('Millennium'), need: _t('Quartett: Rang Duell-Meister'), ok: (p) => atRank('Duell-Meister')(p) },
  { id: 'ruby', label: _t('Rubin'), need: _t('25 Booster geöffnet'), ok: () => cs().openings >= 25 },
  { id: 'sapphire', label: _t('Saphir'), need: _t('30 Tage am Stück gescannt'), ok: () => cs().streak >= 30 },
  { id: 'obsidian', label: _t('Obsidian'), need: _t('Quartett: Rang Legende'), ok: (p) => atRank('Legende')(p) },
];

// Gehäuse der Vitrine
/** @type {Unlock[]} */
const SHOWCASE_CASES = [
  { id: 'oak', label: _t('Eiche'), need: _t('immer verfügbar'), ok: () => true, free: true },
  { id: 'black', label: _t('Klavierlack'), need: _t('immer verfügbar'), ok: () => true, free: true },
  { id: 'silver', label: _t('Silber'), need: _t('erstes Sammelziel erreicht'), ok: () => getGoals().some((g) => g.done) },
  { id: 'gold', label: _t('Gold'), need: _t('Sammlungswert über 500 €'), ok: () => cs().value >= 500 },
  { id: 'walnut', label: _t('Nussbaum'), need: _t('500 Karten gesammelt'), ok: cardsAtLeast(500) },
  { id: 'ivory', label: _t('Elfenbein'), need: _t('5 Sammelziele erreicht'), ok: () => getGoals().filter((g) => g.done).length >= 5 },
  { id: 'rosegold', label: _t('Roségold'), need: _t('Sammlungswert über 2.500 €'), ok: () => cs().value >= 2500 },
  { id: 'platinum', label: _t('Platin'), need: _t('Quartett: Rang König der Spiele'), ok: (p) => atRank('König der Spiele')(p) },
];

addCollectionUnlocks(
  { key: 'scCase', label: _t('Vitrine-Gehäuse'), plural: _t('Gehäuse (Vitrine)'), list: SHOWCASE_CASES, where: _t('Unter Sammlung → Wert → „Vitrine“.') },
  { key: 'scLayout', label: _t('Vitrine-Anordnung'), plural: _t('Anordnungen (Vitrine)'), list: SHOWCASE_LAYOUTS, where: _t('Unter Sammlung → Wert → „Vitrine“.') },
  { key: 'scBg', label: _t('Vitrine-Hintergrund'), plural: _t('Hintergründe (Vitrine)'), list: SHOWCASE_BACKGROUNDS, where: _t('Unter Sammlung → Wert → „Vitrine“.') },
  { key: 'scFrame', label: _t('Vitrine-Rahmen'), plural: _t('Rahmen (Vitrine)'), list: SHOWCASE_FRAMES, where: _t('Unter Sammlung → Wert → „Vitrine“.') },
);

const SHOWCASE_PICKS = [
  ['value', _t('Wertvollste')],
  ['rare', _t('Seltenste')],
  ['newest', _t('Neueste')],
  ['custom', _t('Eigene Wahl')],
];

export function showcaseSettings() {
  const raw = load(SHOWCASE_KEY, {}) ?? {};
  const profile = getProfile();
  /** @param {Unlock[]} list @param {string} id */
  const pick = (list, id) => (list.find((x) => x.id === id && available(x, profile)) ?? list[0]).id;
  return {
    pick: SHOWCASE_PICKS.some(([id]) => id === raw.pick) ? raw.pick : 'value',
    layout: pick(SHOWCASE_LAYOUTS, raw.layout),
    bg: pick(SHOWCASE_BACKGROUNDS, raw.bg),
    frame: pick(SHOWCASE_FRAMES, raw.frame),
    cabinet: pick(SHOWCASE_CASES, raw.cabinet),
    title: typeof raw.title === 'string' ? raw.title.slice(0, 30) : '',
    prices: raw.prices !== false,
    /** @type {string[]} */
    custom: Array.isArray(raw.custom) ? raw.custom.filter((/** @type {unknown} */ id) => typeof id === 'string').slice(0, 12) : [],
  };
}

/** @param {Partial<ReturnType<typeof showcaseSettings>>} patch */
const saveShowcase = (patch) => save(SHOWCASE_KEY, { ...showcaseSettings(), ...patch });

/** @type {Record<string, number>} */
const FOIL_RANK = { secret: 2, holo: 1, plain: 0 };

function showcaseCandidates() {
  return getCollection().filter((e) => e.collectionId !== WISHLIST && e.kind !== 'sealed');
}

/** @param {ReturnType<typeof showcaseSettings>} settings */
export function showcaseCards(settings) {
  const count = layoutCount(settings.layout);
  const all = showcaseCandidates();
  if (settings.pick === 'custom') {
    const byId = new Map(all.map((e) => [e.id, e]));
    return settings.custom.map((id) => byId.get(id)).filter(present).slice(0, count);
  }
  /** @param {CollectionEntry} e */
  const price = (e) => Number(e.price) || 0;
  /** @type {Record<string, (a: CollectionEntry, b: CollectionEntry) => number>} */
  const sorters = {
    value: (a, b) => price(b) - price(a),
    rare: (a, b) => FOIL_RANK[foilOf(b.rarity)] - FOIL_RANK[foilOf(a.rarity)] || price(b) - price(a),
    newest: (a, b) => (b.added ?? '').localeCompare(a.added ?? ''),
  };
  // jede Karte nur einmal (gleiche Karte in anderer Auflage zählt als dieselbe)
  const seen = new Set();
  return [...all].sort(sorters[settings.pick]).filter((e) => {
    const key = e.cardId ?? normalizeName(e.name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, count);
}

/* Zeichnen: siehe js/showcase-draw.js */

let showcaseDraw = 0;
async function refreshShowcase() {
  const run = ++showcaseDraw;
  const settings = showcaseSettings();
  const canvas = await renderShowcaseCanvas(settings, showcaseCards(settings));
  if (run !== showcaseDraw) return; // inzwischen neu gestaltet
  const g = ctx2d(els.showcasePreview);
  els.showcasePreview.width = SC_W;
  els.showcasePreview.height = SC_H;
  g.drawImage(canvas, 0, 0);
  renderShowcasePicker(settings);
}

function renderShowcaseControls() {
  const settings = showcaseSettings();
  const profile = getProfile();
  fillCosmeticSelect(els.showcaseLayout, SHOWCASE_LAYOUTS, settings.layout, profile);
  fillCosmeticSelect(els.showcaseBg, SHOWCASE_BACKGROUNDS, settings.bg, profile);
  fillCosmeticSelect(els.showcaseFrame, SHOWCASE_FRAMES, settings.frame, profile);
  fillCosmeticSelect(els.showcaseCase, SHOWCASE_CASES, settings.cabinet, profile);
  els.showcasePick.replaceChildren(...SHOWCASE_PICKS.map(([id, label]) => new Option(label, id)));
  els.showcasePick.value = settings.pick;
  els.showcaseTitle.value = settings.title;
  els.showcasePrices.checked = settings.prices;
  const groups = [SHOWCASE_CASES, SHOWCASE_LAYOUTS, SHOWCASE_BACKGROUNDS, SHOWCASE_FRAMES];
  const have = groups.flat().filter((x) => available(x, profile)).length;
  els.showcaseUnlocks.textContent = _t('{0} von {1} Gestaltungen freigeschaltet – mehr gibt es durchs Sammeln, Scannen, das Quiz und den Rang im Kartenspiel.', have, groups.flat().length);
}

// Eigene Auswahl: Karten antippen (Reihenfolge = Reihenfolge in der Vitrine)
/** @param {ReturnType<typeof showcaseSettings>} settings */
function renderShowcasePicker(settings) {
  els.showcaseChoose.hidden = settings.pick !== 'custom';
  if (settings.pick !== 'custom') return;
  const count = layoutCount(settings.layout);
  els.showcaseChooseInfo.textContent = _t('{0} von {1} gewählt – tippe Karten an.', settings.custom.length, count);
  const list = [...showcaseCandidates()].sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
  els.showcaseChooseList.replaceChildren(...list.slice(0, 200).map((e) => {
    const pos = settings.custom.indexOf(e.id);
    const button = el('button', null, { type: 'button', 'data-showcase-card': e.id, 'aria-pressed': String(pos >= 0) });
    button.append(el('span', pos >= 0 ? String(pos + 1) : '+', { class: 'showcase-pos' }), el('span', e.name), el('small', e.price ? priceText(e.price, e.priceKind) : ''));
    return button;
  }));
}

/** @param {string} id */
function toggleShowcaseCard(id) {
  const settings = showcaseSettings();
  const count = layoutCount(settings.layout);
  const custom = settings.custom.includes(id) ? settings.custom.filter((x) => x !== id) : [...settings.custom, id];
  if (custom.length > count) {
    showToast(_t('Diese Anordnung hat Platz für {0} Karten.', count));
    return;
  }
  saveShowcase({ custom });
  refreshShowcase();
}

function openShowcase() {
  renderShowcaseControls();
  els.showcaseDialog.showModal();
  refreshShowcase();
}

async function shareShowcase() {
  els.showcaseShare.disabled = true;
  try {
    const settings = showcaseSettings();
    const canvas = await renderShowcaseCanvas(settings, showcaseCards(settings));
    await shareCanvas(canvas, 'ygo-vitrine.png', settings.title || _t('Meine Vitrine'), _t('Vitrine teilen'));
  } finally {
    els.showcaseShare.disabled = false;
  }
}

export function initShowcase() {
  if (!els.showcaseOpen) return;
  els.showcaseOpen.addEventListener('click', openShowcase);
  els.showcaseClose.addEventListener('click', () => els.showcaseDialog.close());
  els.showcaseShare.addEventListener('click', shareShowcase);
  /** @param {HTMLInputElement | HTMLSelectElement} input @param {string} key @param {() => unknown} [value] */
  const bind = (input, key, value = () => input.value) => input.addEventListener(input.tagName === 'INPUT' && input.type === 'text' ? 'input' : 'change', () => {
    saveShowcase({ [key]: value() });
    refreshShowcase();
  });
  bind(els.showcasePick, 'pick');
  bind(els.showcaseLayout, 'layout');
  bind(els.showcaseBg, 'bg');
  bind(els.showcaseFrame, 'frame');
  bind(els.showcaseCase, 'cabinet');
  bind(els.showcaseTitle, 'title');
  bind(els.showcasePrices, 'prices', () => els.showcasePrices.checked);
  els.showcaseChooseList.addEventListener('click', (event) => {
    const button = targetClosest(event, '[data-showcase-card]');
    const id = button?.dataset.showcaseCard;
    if (id) toggleShowcaseCard(id);
  });
}
