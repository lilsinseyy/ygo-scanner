import { _t } from './i18n.js';
import { el, els, localDay, session, UNLOCK_GROUPS } from './core.js';
import { ALL, getCollections, MAIN_COLLECTION } from './collection.js';
import { addRewardPreview, available, fillCosmeticSelect } from './rewards.js';
import { atRank } from './ranks.js';
import { Events } from './events.js';
import { INTRO_COVER_KEY, INTRO_KEY } from './intro.js';
import { load, save } from './store.js';
import { showToast } from './toast.js';
import { getProfile } from './profile.js';
import { cardsAtLeast, cs, SCAN_DAYS_KEY } from './stats.js';

const BINDER_STYLE_KEY = 'ygo.binderStyles'; // { [Ordner-ID]: { sleeve, cover } }
const COLL_UNLOCKS_KEY = 'ygo.unlocksSeen'; // ["gruppe:id", …]

function recordScanDay() {
  const days = load(SCAN_DAYS_KEY, []);
  const today = localDay();
  if (Array.isArray(days) && days[days.length - 1] === today) return;
  const list = Array.isArray(days) ? days.filter((d) => typeof d === 'string') : [];
  list.push(today);
  save(SCAN_DAYS_KEY, [...new Set(list)].sort().slice(-800));
  checkCollectionUnlocks();
}

/** @type {Unlock[]} */
export const SLEEVES = [
  { id: 'standard', label: _t('Klar'), need: _t('immer verfügbar'), ok: () => true, free: true },
  { id: 'matte', label: _t('Matt Schwarz'), need: _t('25 Karten gesammelt'), ok: cardsAtLeast(25) },
  { id: 'gold', label: _t('Gold-Rand'), need: _t('100 Karten gesammelt'), ok: cardsAtLeast(100) },
  { id: 'pearl', label: _t('Perlmutt'), need: _t('erste gegradete Karte'), ok: () => cs().graded },
  { id: 'holo', label: _t('Holo-Hülle'), need: _t('10 Booster geöffnet'), ok: () => cs().openings >= 10 },
  { id: 'crystal', label: _t('Kristall'), need: _t('eine Karte über 50 €'), ok: () => cs().maxPrice >= 50 },
  { id: 'dragon', label: _t('Drachenschuppen'), need: _t('Quartett: Rang Veteran'), ok: (p) => atRank('Veteran')(p) },
  { id: 'stars', label: _t('Sternenhimmel'), need: _t('7 Tage am Stück gescannt'), ok: () => cs().streak >= 7 },
  { id: 'millennium', label: _t('Millennium'), need: _t('Quartett: Rang Duell-Meister'), ok: (p) => atRank('Duell-Meister')(p) },
  { id: 'silver', label: _t('Silber-Rand'), need: _t('50 Karten gesammelt'), ok: cardsAtLeast(50) },
  { id: 'sapphire', label: _t('Saphir'), need: _t('3 Tage am Stück gescannt'), ok: () => cs().streak >= 3 },
  { id: 'ruby', label: _t('Rubin'), need: _t('eine Karte über 20 €'), ok: () => cs().maxPrice >= 20 },
  { id: 'carbon', label: _t('Carbon'), need: _t('25 Booster geöffnet'), ok: () => cs().openings >= 25 },
  { id: 'emerald', label: _t('Smaragd'), need: _t('3 komplette Sets'), ok: () => cs().sets >= 3 },
  { id: 'sakura', label: _t('Kirschblüte'), need: _t('Sammlungswert über 250 €'), ok: () => cs().value >= 250 },
  { id: 'aurora', label: _t('Nordlicht'), need: _t('60 Tage am Stück gescannt'), ok: () => cs().streak >= 60 },
  { id: 'lava', label: _t('Lava'), need: _t('Quartett: Rang Großmeister'), ok: (p) => atRank('Großmeister')(p) },
];

/** @type {Unlock[]} */
export const COVERS = [
  { id: 'standard', label: _t('Leder braun'), need: _t('immer verfügbar'), ok: () => true, free: true },
  { id: 'black', label: _t('Schwarzes Leder & Gold'), need: _t('50 Karten gesammelt'), ok: cardsAtLeast(50) },
  { id: 'ice', label: _t('Eisblau'), need: _t('Quartett: Rang Duellant'), ok: (p) => atRank('Duellant')(p) },
  { id: 'fire', label: _t('Feuerrot'), need: _t('Sammlungswert über 100 €'), ok: () => cs().value >= 100 },
  { id: 'purple', label: _t('Royal-Purpur'), need: _t('250 Karten gesammelt'), ok: cardsAtLeast(250) },
  { id: 'wood', label: _t('Holz'), need: _t('erstes komplettes Set'), ok: () => cs().sets >= 1 },
  { id: 'chest', label: _t('Schatztruhe'), need: _t('500 Karten gesammelt'), ok: cardsAtLeast(500) },
  { id: 'millennium', label: _t('Millennium-Gold'), need: _t('30 Tage am Stück gescannt'), ok: () => cs().streak >= 30 },
  { id: 'emerald', label: _t('Smaragd-Leder'), need: _t('1.000 Karten gesammelt'), ok: cardsAtLeast(1000) },
  { id: 'silver', label: _t('Silberplatte'), need: _t('50 Booster geöffnet'), ok: () => cs().openings >= 50 },
  { id: 'sakura', label: _t('Kirschblüte'), need: _t('14 Tage am Stück gescannt'), ok: () => cs().streak >= 14 },
  { id: 'parchment', label: _t('Pergament'), need: _t('5 komplette Sets'), ok: () => cs().sets >= 5 },
  { id: 'abyss', label: _t('Tiefsee'), need: _t('Sammlungswert über 1.000 €'), ok: () => cs().value >= 1000 },
  { id: 'obsidian', label: _t('Obsidian'), need: _t('eine Karte über 200 €'), ok: () => cs().maxPrice >= 200 },
  { id: 'dragon', label: _t('Drachenhaut'), need: _t('Quartett: Rang Champion'), ok: (p) => atRank('Champion')(p) },
  { id: 'cosmos', label: _t('Kosmos'), need: _t('Sammlungswert über 5.000 €'), ok: () => cs().value >= 5000 },
  { id: 'pharaoh', label: _t('Pharaonengrab'), need: _t('Quartett: Rang Pharao'), ok: (p) => atRank('Pharao')(p) },
];

/* Sammel-Freischaltungen: jede Gruppe erscheint unter „Alle Belohnungen“ und wird
   beim Sammeln auf Neues geprüft (checkCollectionUnlocks). Die Vitrine hängt ihre an. */
/** @type {UnlockGroup[]} */
const COLLECTION_UNLOCKS = [
  { key: 'sleeve', label: _t('Hülle'), plural: _t('Hüllen (Ordner)'), list: SLEEVES, where: _t('Unter Sammlung → Ordner → „Ordner gestalten“.') },
  { key: 'cover', label: _t('Einband'), plural: _t('Einbände (Ordner)'), list: COVERS, where: _t('Unter Sammlung → Ordner → „Ordner gestalten“.') },
];

/** @param {UnlockGroup[]} groups */
export function addCollectionUnlocks(...groups) {
  COLLECTION_UNLOCKS.push(...groups);
  UNLOCK_GROUPS.push(...groups);
}
UNLOCK_GROUPS.push(...COLLECTION_UNLOCKS);

/** Effekt-Ebene einer gefüllten Tasche: Lichtlauf am Rand, Funken, Blütenblätter … (Aussehen je Hülle im CSS) */
export const pocketFx = () => el('span', null, { class: 'pocket-fx', 'aria-hidden': 'true' });

// Hüllen und Einbände in der Vorschau „Alle Belohnungen“
addRewardPreview(_t('Hüllen (Ordner)'), SLEEVES, (sl) => {
  const grid = el('div', null, { class: `binder-grid sleeve-${sl.id} sleeve-preview` });
  const pocket = el('div', null, { class: 'pocket' });
  pocket.append(el('div', null, { class: 'pocket-sample' }), pocketFx());
  grid.append(pocket);
  return grid;
});
addRewardPreview(_t('Einbände (Ordner)'), COVERS, (c) => {
  const lid = el('div', null, { class: 'cover-swatch' });
  lid.dataset.cover = c.id;
  lid.append(el('span', 'YGO', { class: 'lid-title' }));
  return lid;
});

export function binderStyle(collectionId = session.activeCollection) {
  const all = load(BINDER_STYLE_KEY, {}) ?? {};
  const raw = all[collectionId] ?? all['*'] ?? {};
  const profile = getProfile();
  /** @param {Unlock[]} list @param {string} id */
  const pick = (list, id) => (list.find((x) => x.id === id && available(x, profile)) ?? list[0]).id;
  return { sleeve: pick(SLEEVES, raw.sleeve), cover: pick(COVERS, raw.cover) };
}

/** @param {string} kind  sleeve oder cover @param {string} id */
function setBinderStyle(kind, id) {
  const all = load(BINDER_STYLE_KEY, {}) ?? {};
  const current = all[session.activeCollection] ?? {};
  all[session.activeCollection] = { ...current, [kind]: id };
  save(BINDER_STYLE_KEY, all);
  rememberIntroCover();
}

// Startanimation zeigt den Einband der Hauptsammlung (muss vor dem Laden der Daten bekannt sein)
function rememberIntroCover() {
  try {
    localStorage.setItem(INTRO_COVER_KEY, binderStyle(MAIN_COLLECTION).cover);
  } catch {
    /* egal */
  }
}

function folderName(id = session.activeCollection) {
  if (id === ALL) return _t('Alle Sammlungen');
  return getCollections().find((c) => c.id === id)?.name ?? _t('Meine Sammlung');
}

export function renderBinderStylePicker() {
  if (!els.binderSleeve) return;
  const profile = getProfile();
  const style = binderStyle();
  fillCosmeticSelect(els.binderSleeve, SLEEVES, style.sleeve, profile);
  fillCosmeticSelect(els.binderCover, COVERS, style.cover, profile);
  const have = SLEEVES.filter((s) => available(s, profile)).length + COVERS.filter((c) => available(c, profile)).length;
  els.binderStyleHint.textContent = _t('Gilt für „{0}“. {1} von {2} freigeschaltet – mehr gibt es durchs Sammeln und im Quartett-Spiel (Spielen → Alle Belohnungen).', folderName(), have, SLEEVES.length + COVERS.length);
}

// Neue Freischaltungen aus der Sammlung melden (Spiel-Freischaltungen meldet das Spiel selbst)
let collUnlockTimer = 0;
function checkCollectionUnlocks() {
  clearTimeout(collUnlockTimer);
  collUnlockTimer = setTimeout(() => {
    const profile = getProfile();
    const now = COLLECTION_UNLOCKS.flatMap((g) => g.list
      .filter((item) => !item.free && item.ok(profile))
      .map((item) => ({ id: `${g.key}:${item.id}`, text: `${g.label}: ${item.label}`, where: g.where })));
    const seen = load(COLL_UNLOCKS_KEY, null);
    save(COLL_UNLOCKS_KEY, now.map((x) => x.id));
    if (!Array.isArray(seen)) return; // erster Start: bisherige Erfolge still übernehmen
    const fresh = now.filter((x) => !seen.includes(x.id));
    if (fresh.length) {
      // je Ort ein Satz: „… – Einband: X. Unter Sammlung → Ordner …“
      const places = [...new Set(fresh.map((x) => x.where))];
      showToast(places.map((where) => _t('Neu freigeschaltet – {0}. {1}', fresh.filter((x) => x.where === where).map((x) => x.text).join(', '), where)).join(' '), { icon: 'gift' });
      if (!els.binderView.hidden) renderBinderStylePicker();
      Events.emit('unlocks:changed');
    }
  }, 800);
}

function playCoverOpen() {
  const grid = els.binderGrid;
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (calm || typeof grid.animate !== 'function' || !grid.offsetWidth) return;
  els.binderView.querySelector('.binder-lid')?.remove();
  const lid = el('div', null, { class: 'binder-lid', 'aria-hidden': 'true' });
  lid.dataset.cover = binderStyle().cover;
  const front = el('div', null, { class: 'lid-front' });
  const inside = el('div', null, { class: 'lid-inside' });
  front.append(el('span', folderName(), { class: 'lid-title' }));
  lid.append(front, inside);
  Object.assign(lid.style, {
    top: `${grid.offsetTop}px`, left: `${grid.offsetLeft}px`, width: `${grid.offsetWidth}px`, height: `${grid.offsetHeight}px`,
  });
  els.binderView.append(lid);
  /** @type {KeyframeAnimationOptions} */
  const timing = { duration: 900, delay: 150, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' };
  const anim = lid.animate([
    { transform: 'perspective(1800px) rotateY(0deg)' },
    { transform: 'perspective(1800px) rotateY(-178deg)' },
  ], timing);
  // Seiten selbst umschalten (siehe Umblättern): kein gespiegelter Titel am Rand
  front.animate([{ opacity: 1 }, { opacity: 1, offset: 0.48 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], timing);
  inside.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1, offset: 0.52 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], timing);
  anim.finished.catch(() => {}).finally(() => lid.remove());
}

export function initSleeves() {
  Events.on('collection:changed', checkCollectionUnlocks);
  Events.on('openings:changed', checkCollectionUnlocks);
  Events.on('scan:recognized', recordScanDay);
  if (els.introToggle) {
    els.introToggle.checked = localStorage.getItem(INTRO_KEY) !== 'false';
    els.introToggle.addEventListener('change', () => localStorage.setItem(INTRO_KEY, String(els.introToggle.checked)));
  }
  rememberIntroCover();
  if (!els.binderSleeve) return;
  els.binderSleeve.addEventListener('change', () => {
    setBinderStyle('sleeve', els.binderSleeve.value);
    Events.emit('looks:changed');
  });
  els.binderCover.addEventListener('change', () => {
    setBinderStyle('cover', els.binderCover.value);
    Events.emit('looks:changed');
    playCoverOpen();
  });
  els.binderStyleBox.addEventListener('toggle', () => { if (els.binderStyleBox.open) renderBinderStylePicker(); });
  els.viewBinder.addEventListener('click', () => setTimeout(playCoverOpen, 30));
  checkCollectionUnlocks();
}
