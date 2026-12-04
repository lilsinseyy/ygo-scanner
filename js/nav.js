/* =========================================================
   YGO Scanner – js/nav.js
   Menü (fünf Bereiche, Unteransichten, Zahnrad) und Hell/Dunkel
   ========================================================= */

import { $, CONFIG, els, Events, load, save, session } from './core.js';
import { stopCamera } from './camera.js';

/* ---------- Menü (Tabs) ----------
   Unten fünf Bereiche; „Scannen“ hat drei Unteransichten
   (Scannen | Suchen | Prüfen). Einstellungen & Daten liegen
   hinter dem Zahnrad oben rechts. */

const TABS = ['scan', 'preis', 'echtheit', 'sammlung', 'decks', 'handel', 'spielen', 'einstellungen'];
const TAB_GROUP = { preis: 'scan', echtheit: 'scan' };
const SCAN_SUBS = ['scan', 'preis', 'echtheit'];
let currentTab = 'scan';
let lastScanSub = 'scan';
let lastMainTab = 'scan';

const tabGroup = (name) => TAB_GROUP[name] || name;

export function showTab(name, { push = true } = {}) {
  if (!TABS.includes(name)) name = 'scan';
  const group = tabGroup(name);
  TABS.forEach((tab) => { $(`panel-${tab}`).hidden = tab !== name; });
  document.querySelectorAll('.tabbar [data-tab]').forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.tab === group)));
  SCAN_SUBS.forEach((sub) => $(`sub-${sub}`).setAttribute('aria-pressed', String(sub === name)));
  els.scanSwitch.hidden = group !== 'scan';
  $('tab-einstellungen').classList.toggle('is-open', name === 'einstellungen');
  if (group === 'scan') lastScanSub = name;
  if (name !== 'einstellungen') lastMainTab = name;
  currentTab = name;
  if (name === 'einstellungen') Events.emit('view:shown', { view: name });
  $(`sub-${name}`)?.classList.remove('has-news');
  if (!document.querySelector(`.scan-switch .has-news`)) $(`tab-${group}`)?.classList.remove('has-news');
  if (name !== 'scan' && session.stream && !session.busy) stopCamera(); // Kamera & Licht aus, spart Akku
  window.scrollTo(0, 0);
  // Zurück-Taste (auch in der Android-App) springt zum vorherigen Bereich
  if (push && location.hash !== `#${name}`) history.pushState(null, '', `#${name}`);
}

// Punkt am Menü: dort gibt es etwas Neues (z. B. Preis nach einem Scan)
export function markNews(name) {
  if (!$(`panel-${name}`)?.hidden) return;
  $(`tab-${tabGroup(name)}`)?.classList.add('has-news');
  $(`sub-${name}`)?.classList.add('has-news');
}

export function initTabs() {
  document.querySelector('.tabbar').addEventListener('click', (event) => {
    const tab = event.target.closest('[data-tab]');
    if (!tab) return;
    // „Scannen“ öffnet die zuletzt benutzte Unteransicht
    const target = tab.dataset.tab === 'scan' && tabGroup(currentTab) !== 'scan' ? lastScanSub : tab.dataset.tab;
    showTab(target);
  });
  document.addEventListener('click', (event) => {
    const link = event.target.closest('[data-goto]');
    if (link) showTab(link.dataset.goto);
  });
  els.settingsBack.addEventListener('click', () => showTab(lastMainTab));
  window.addEventListener('popstate', () => showTab(location.hash.slice(1), { push: false }));
  showTab(location.hash.slice(1), { push: false });
}

/* ---------- Theme ---------- */

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  els.themeButton.setAttribute('aria-pressed', String(theme === 'dark'));
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#0c0a08' : '#efe5cf');
}

export function initTheme() {
  const stored = load(CONFIG.storage.theme, null);
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
  applyTheme(stored ?? (prefersDark ? 'dark' : 'light'));
  els.themeButton.addEventListener('click', toggleTheme);
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  save(CONFIG.storage.theme, next);
}
