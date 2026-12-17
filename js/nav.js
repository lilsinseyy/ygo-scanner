import { $, $$, byId, CONFIG, els, targetClosest } from './core.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { initMenus } from './menu.js';
import { keepBalanced, keepFitted } from './fit-text.js';

/* ---------- Menü (Tabs) ----------
   Unten fünf Bereiche; „Scannen“ hat drei Unteransichten
   (Scannen | Suchen | Prüfen). Einstellungen & Daten liegen
   hinter dem Zahnrad oben rechts. */

const TABS = ['scan', 'preis', 'echtheit', 'sammlung', 'decks', 'handel', 'spielen', 'einstellungen'];
/** @type {Record<string, string>} */
const TAB_GROUP = { preis: 'scan', echtheit: 'scan' };
const SCAN_SUBS = ['scan', 'preis', 'echtheit'];
let currentTab = 'scan';
let lastScanSub = 'scan';
let lastMainTab = 'scan';

/** @param {string} name */
const tabGroup = (name) => TAB_GROUP[name] || name;

/** @param {string} name @param {{ push?: boolean }} [options]  push: im Verlauf merken (Zurück-Taste) */
export function showTab(name, { push = true } = {}) {
  if (!TABS.includes(name)) name = 'scan';
  const group = tabGroup(name);
  TABS.forEach((tab) => { byId(`panel-${tab}`).hidden = tab !== name; });
  $$('.tabbar [data-tab]').forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.tab === group)));
  SCAN_SUBS.forEach((sub) => byId(`sub-${sub}`).setAttribute('aria-pressed', String(sub === name)));
  els.scanSwitch.hidden = group !== 'scan';
  showPageTitle(group);
  els['tab-einstellungen'].classList.toggle('is-open', name === 'einstellungen');
  if (group === 'scan') lastScanSub = name;
  if (name !== 'einstellungen') lastMainTab = name;
  currentTab = name;
  if (name === 'einstellungen') Events.emit('view:shown', { view: name });
  $(`sub-${name}`)?.classList.remove('has-news');
  if (!document.querySelector(`.scan-switch .has-news`)) $(`tab-${group}`)?.classList.remove('has-news');
  Events.emit('tab:shown', { tab: name });
  window.scrollTo(0, 0);
  // Zurück-Taste (auch in der Android-App) springt zum vorherigen Bereich
  if (push && location.hash !== `#${name}`) history.pushState(null, '', `#${name}`);
}

// Kopf: Bereichsname aus der (übersetzten) Menüleiste übernehmen; Einstellungen haben einen eigenen Kopf
/** @param {string} group */
function showPageTitle(group) {
  els.appHeader.dataset.page = group;
  els.appHeader.hidden = group === 'einstellungen';
  els.pageTitle.textContent = $(`tab-${group}`)?.querySelector('span')?.textContent ?? '';
}

/** @param {string} name  Bereich mit Neuigkeiten */
export function markNews(name) {
  if (!$(`panel-${name}`)?.hidden) return;
  $(`tab-${tabGroup(name)}`)?.classList.add('has-news');
  $(`sub-${name}`)?.classList.add('has-news');
}

// Menüleiste, Unteransichten und Aufklappmenüs
export function initTabs() {
  initMenus();
  $$('.segmented').forEach((group) => { if (group.children.length > 2) keepBalanced(group); });
  els.tabbar.addEventListener('click', (event) => {
    const tab = targetClosest(event, '[data-tab]');
    if (!tab) return;
    // „Scannen“ öffnet die zuletzt benutzte Unteransicht
    const target = tab.dataset.tab === 'scan' && tabGroup(currentTab) !== 'scan' ? lastScanSub : tab.dataset.tab ?? 'scan';
    showTab(target);
  });
  document.addEventListener('click', (event) => {
    const link = targetClosest(event, '[data-goto]');
    if (link) showTab(link.dataset.goto ?? 'scan');
  });
  els.settingsBack.addEventListener('click', () => showTab(lastMainTab));
  keepFitted(els.settingsTitle, 0.6); // „Einstellungen“ bei sehr großer Schrift
  const brand = els.appHeader.querySelector('h1');
  if (brand) keepFitted(brand, 0.6); // App-Name, falls die Schrift breiter ist als Cinzel
  window.addEventListener('popstate', () => showTab(location.hash.slice(1), { push: false }));
  showTab(location.hash.slice(1), { push: false });
}

/* Design: gespeichert „light“, „dark“ oder „system“ (= wie das Handy; auch wenn nichts gespeichert ist).
   „Wie Handy“ folgt dem Handy auch, wenn es umschaltet (z. B. abends automatisch dunkel). */
const darkQuery = window.matchMedia?.('(prefers-color-scheme: dark)');

/** @returns {string} light, dark oder system */
const themeChoice = () => load(CONFIG.storage.theme, null) ?? 'system';

function applyTheme() {
  const choice = themeChoice();
  const theme = choice === 'system' ? ((darkQuery?.matches ?? true) ? 'dark' : 'light') : choice;
  document.documentElement.dataset.theme = theme;
  $$('[data-theme-choice]', els.themeSwitch).forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.themeChoice === choice)));
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#0c0a08' : '#efe5cf');
}

export function initTheme() {
  applyTheme();
  els.themeSwitch.addEventListener('click', (event) => {
    const button = targetClosest(event, '[data-theme-choice]');
    if (!button) return;
    save(CONFIG.storage.theme, button.dataset.themeChoice ?? 'system');
    applyTheme();
  });
  darkQuery?.addEventListener?.('change', applyTheme);
}
