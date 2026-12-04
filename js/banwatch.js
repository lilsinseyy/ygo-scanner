/* =========================================================
   YGO Scanner – js/banwatch.js
   Banlist-Wächter: Sobald die App eine neue TCG-Banlist lädt
   (siehe loadBanlist in decks.js), vergleicht sie alte und neue
   Liste. Betrifft eine Änderung deine Decks, erscheint ein Hinweis
   im Decks-Tab mit allen betroffenen Karten. Unter „Bannliste“
   stehen zusätzlich alle Änderungen der letzten neuen Liste.
   ========================================================= */

import { _t, _tn, LOCALE } from './i18n.js';
import { el, els, Events, load, save } from './core.js';
import { setIconText, withIcon } from './icons.js';
import { BAN_LABEL, BAN_LIMIT, getDecks, openDeck, showDeckView } from './decks.js';
import { markNews } from './nav.js';

export const BAN_REPORT_KEY = 'ygo.banReport';
const banLimitOf = (status) => BAN_LIMIT[status] ?? 3;
const banLabelOf = (status) => BAN_LABEL[status] ?? _t('Unbegrenzt');

// Alle Karten, deren Status sich geändert hat (null = unbegrenzt)
function banlistChanges(before, after) {
  const ids = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const changes = [];
  ids.forEach((id) => {
    const from = before?.[id]?.status ?? null;
    const to = after?.[id]?.status ?? null;
    if (from !== to) changes.push({ id: Number(id), name: after?.[id]?.name ?? before?.[id]?.name ?? '', from, to });
  });
  // strengere Änderungen zuerst, dann nach Name
  const tighter = (c) => banLimitOf(c.to) < banLimitOf(c.from);
  return changes.sort((a, b) => Number(tighter(b)) - Number(tighter(a)) || a.name.localeCompare(b.name));
}

// Welche Decks enthalten geänderte Karten – und sind sie jetzt über dem Limit?
function affectedDecks(changes, decks = getDecks()) {
  const byId = new Map(changes.map((c) => [c.id, c]));
  return decks.map((deck) => {
    const counts = new Map();
    ['main', 'extra', 'side'].forEach((part) => deck[part].forEach((c) => counts.set(c.id, (counts.get(c.id) ?? 0) + c.qty)));
    const cards = [...counts]
      .filter(([id]) => byId.has(id))
      .map(([id, qty]) => ({ ...byId.get(id), qty, over: qty > banLimitOf(byId.get(id).to) }));
    return { id: deck.id, name: deck.name, cards, illegal: cards.some((c) => c.over) };
  }).filter((d) => d.cards.length);
}

export function getBanReport() {
  const r = load(BAN_REPORT_KEY, null);
  return r && Array.isArray(r.changes) ? r : null;
}

// Von loadBanlist gemeldet: neue Liste unterscheidet sich von der alten
function onBanlistChanged({ before, after, dbDate }) {
  const changes = banlistChanges(before, after);
  if (!changes.length) return;
  const decks = affectedDecks(changes);
  save(BAN_REPORT_KEY, { date: new Date().toISOString(), dbDate, changes, seen: !decks.length });
  if (decks.length) markNews('decks');
  renderBanWatch();
}

function changeLine(c) {
  const arrow = banLimitOf(c.to) < banLimitOf(c.from) ? '↓' : '↑';
  return _t('{0} {1} → {2}', arrow, banLabelOf(c.from), banLabelOf(c.to));
}

function renderBanBanner() {
  const report = getBanReport();
  const decks = report && !report.seen ? affectedDecks(report.changes) : [];
  els.banWatchBanner.hidden = !decks.length;
  if (!decks.length) return;
  const illegal = decks.filter((d) => d.illegal).length;
  setIconText(els.banWatchBannerTitle, 'ban', _tn(decks.length, 'Neue Banlist – {0} deiner Decks ist betroffen', 'Neue Banlist – {0} deiner Decks sind betroffen'));
  els.banWatchBannerText.textContent = illegal
    ? _tn(illegal, '{0} Deck ist jetzt nicht mehr turnierlegal →', '{0} Decks sind jetzt nicht mehr turnierlegal →')
    : _t('Alle bleiben legal – Details ansehen →');
}

// Liste der Änderungen unter „Bannliste“
function renderBanChanges() {
  const report = getBanReport();
  els.banChanges.replaceChildren();
  if (!report) return;
  const box = el('details', null, { class: 'ban-changes' });
  const when = new Date(report.date).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });
  box.append(el('summary', _t('Änderungen der neuen Liste ({0}, erkannt am {1})', report.changes.length, when)));
  const ul = el('ul', null, { class: 'mover-list' });
  report.changes.forEach((c) => {
    const li = el('li');
    const text = el('div');
    text.append(el('strong', c.name), el('small', changeLine(c)));
    const stricter = banLimitOf(c.to) < banLimitOf(c.from);
    li.append(text, withIcon(el('span', null, { class: stricter ? 'down' : 'up' }), stricter ? 'down' : 'up'));
    ul.append(li);
  });
  box.append(ul);
  els.banChanges.append(box);
}

function openBanReport() {
  const report = getBanReport();
  if (!report) return;
  const decks = affectedDecks(report.changes);
  els.banWatchBody.replaceChildren();
  decks.forEach((deck) => {
    const section = el('section', null, { class: 'ban-deck' });
    const head = el('button', null, { type: 'button', class: 'ban-deck-open', 'data-deck': deck.id });
    head.append(el('strong', deck.name), deck.illegal ? withIcon(el('small', _t('nicht mehr legal – öffnen und anpassen')), 'warn') : el('small', _t('✓ bleibt legal')));
    section.append(head);
    const ul = el('ul', null, { class: 'mover-list' });
    deck.cards.forEach((c) => {
      const li = el('li', null, { class: c.over ? 'over' : '' });
      const text = el('div');
      text.append(el('strong', c.name), el('small', changeLine(c)));
      li.append(text, el('span', c.over ? _t('{0}× – erlaubt {1}', c.qty, banLimitOf(c.to)) : `${c.qty}×`, { class: c.over ? 'down' : '' }));
      ul.append(li);
    });
    section.append(ul);
    els.banWatchBody.append(section);
  });
  if (!decks.length) els.banWatchBody.append(el('p', _t('Keines deiner Decks ist betroffen.'), { class: 'hint' }));
  save(BAN_REPORT_KEY, { ...report, seen: true });
  renderBanBanner();
  els.banWatchDialog.showModal();
}

function renderBanWatch() {
  if (!els.banWatchBanner) return;
  renderBanBanner();
  renderBanChanges();
}

export function initBanWatch() {
  if (!els.banWatchBanner) return;
  Events.on('banlist:changed', onBanlistChanged);
  els.banWatchBannerOpen.addEventListener('click', openBanReport);
  els.banWatchBannerClose.addEventListener('click', () => {
    const report = getBanReport();
    if (report) save(BAN_REPORT_KEY, { ...report, seen: true });
    renderBanBanner();
  });
  els.banWatchClose.addEventListener('click', () => els.banWatchDialog.close());
  els.banWatchDialog.addEventListener('click', (event) => {
    if (event.target === els.banWatchDialog) els.banWatchDialog.close();
    const open = event.target.closest('[data-deck]');
    if (open) {
      els.banWatchDialog.close();
      showDeckView('decks');
      openDeck(open.dataset.deck);
    }
  });
  renderBanWatch();
}
