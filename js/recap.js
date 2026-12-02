'use strict';

/* =========================================================
   YGO Scanner – js/recap.js
   Jahresrückblick als Story zum Durchtippen: gesammelte Karten,
   wertvollste Karte, Wertentwicklung, Lieblings-Archetyp, Booster,
   Seltenheiten, Scan-Tage, Quartett – am Ende ein Bild zum Teilen.
   ========================================================= */

const RECAP_SEEN_KEY = 'ygo.recapSeen';
// Monatsnamen in der App-Sprache
const monthName = (i, style = 'long') => new Date(2024, i, 15).toLocaleDateString(LOCALE, { month: style });

// Dezember und Januar: Rückblick aufs (gerade endende bzw. vergangene) Jahr
function recapYear(now = new Date()) {
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}
const recapSeason = (now = new Date()) => now.getMonth() === 11 || now.getMonth() === 0;

function mostCommon(values) {
  const counts = new Map();
  values.filter(Boolean).forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
  return [...counts].sort((a, b) => b[1] - a[1])[0] ?? null;
}

function recapStats(year = recapYear()) {
  const y = String(year);
  const owned = getCollection().filter((e) => e.collectionId !== WISHLIST);
  const singles = owned.filter((e) => e.kind !== 'sealed');
  const added = singles.filter((e) => e.added?.startsWith(y));
  const months = Array(12).fill(0);
  added.forEach((e) => { months[Number(e.added.slice(5, 7)) - 1] += e.quantity; });
  const byPrice = (list) => [...list].sort((a, b) => (b.price ?? 0) - (a.price ?? 0))[0] ?? null;

  const history = load(VALUE_HISTORY_KEY, []).filter((p) => Array.isArray(p) && String(p[0]).startsWith(y));
  const valueNow = owned.reduce((s, e) => s + entryValue(e), 0);
  const valueStart = history.length ? Number(history[0][1]) || 0 : null;

  const rare = added.filter((e) => foilOf(e.rarity) !== 'plain').reduce((s, e) => s + e.quantity, 0);
  const secret = added.filter((e) => foilOf(e.rarity) === 'secret').reduce((s, e) => s + e.quantity, 0);
  const archetype = mostCommon(added.flatMap((e) => Array(e.quantity).fill(e.archetype)));
  const set = mostCommon(added.flatMap((e) => Array(e.quantity).fill(splitCode(e.code)?.prefix)));

  const openings = getOpenings().filter((o) => o.start?.startsWith(y));
  const pulls = openings.flatMap((o) => o.pulls);
  const bestPull = byPrice(pulls);
  const packs = openings.reduce((s, o) => s + (o.packs ?? 0), 0);

  const days = (load(SCAN_DAYS_KEY, []) ?? []).filter((d) => String(d).startsWith(y));
  const sales = getSales().filter((s) => s.date?.startsWith(y));
  const profile = getProfile();

  return {
    year,
    cards: added.reduce((s, e) => s + e.quantity, 0),
    entries: added.length,
    months,
    bestMonth: months.indexOf(Math.max(...months)),
    topCard: byPrice(singles),
    topNew: byPrice(added),
    valueNow,
    valueStart,
    rare,
    secret,
    archetype,
    set,
    openings: openings.length,
    packs,
    bestPull,
    scanDays: days.length,
    streak: longestScanStreak(),
    sold: sales.reduce((s, x) => s + x.qty, 0),
    soldFor: sales.reduce((s, x) => s + x.price * x.qty, 0),
    games: profile.games,
    wins: profile.wins,
    rank: RANKS[rankIndex(profile.xp)]?.name ?? '',
    totalCards: singles.reduce((s, e) => s + e.quantity, 0),
  };
}

/* ---------- Folien ---------- */

// Bild einer Karte: offizielles Bild oder eigenes Foto (je nach Einstellung)
async function starPicture(entry) {
  const own = await PhotoDB.get(entry.id).catch(() => null);
  return (await entryPicture(entry, own)).src;
}

// Zahl, die beim Erscheinen hochzählt
function countUp(node, to, format = (n) => Math.round(n).toLocaleString(LOCALE)) {
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (calm) { node.textContent = format(to); return; }
  const start = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - start) / 900);
    node.textContent = format(to * (1 - (1 - p) ** 3));
    if (p < 1 && node.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function bigNumber(value, format) {
  const n = el('div', '0', { class: 'rc-big' });
  n.dataset.to = String(value);
  n.__format = format;
  return n;
}

function recapSlides(st) {
  const slides = [];
  const add = (theme, build) => slides.push({ theme, build });
  add('gold', (box) => box.append(
    el('p', _t('Dein Sammeljahr'), { class: 'rc-kicker' }),
    el('div', String(st.year), { class: 'rc-year' }),
    el('p', _t('Tippe rechts für weiter, links für zurück.'), { class: 'rc-small' }),
  ));
  if (st.cards) {
    add('blue', (box) => {
      const bars = el('div', null, { class: 'rc-bars' });
      const max = Math.max(1, ...st.months);
      st.months.forEach((m, i) => {
        const col = el('div', null, { class: `rc-bar${i === st.bestMonth && m ? ' best' : ''}` });
        const fill = el('span');
        fill.style.transform = `scaleY(${(m / max).toFixed(3)})`;
        fill.style.animationDelay = `${i * 50}ms`;
        col.append(fill, el('small', monthName(i, 'narrow')));
        bars.append(col);
      });
      box.append(
        el('p', `${st.year} sind dazugekommen`, { class: 'rc-kicker' }),
        bigNumber(st.cards),
        el('p', st.cards === 1 ? _t('Karte') : _t('Karten'), { class: 'rc-unit' }),
        bars,
        el('p', st.months[st.bestMonth] ? _t('Am fleißigsten warst du im {0}.', monthName(st.bestMonth)) : '', { class: 'rc-small' }),
      );
    });
  }
  const star = st.topNew?.price ? st.topNew : st.topCard;
  if (star?.price) {
    add('purple', (box) => {
      const card = el('div', null, { class: 'rc-card' });
      const img = el('img', null, { alt: '' });
      card.append(img);
      starPicture(star).then((src) => { if (src) img.src = src; else card.classList.add('empty'); });
      box.append(
        el('p', star === st.topNew ? _t('Dein wertvollster Neuzugang') : _t('Deine wertvollste Karte'), { class: 'rc-kicker' }),
        card,
        el('h3', star.name, { class: 'rc-name' }),
        bigNumber(star.price, (n) => euro.format(n)),
        el('p', [star.rarity, star.code].filter(Boolean).join(' · '), { class: 'rc-small' }),
      );
    });
  }
  if (st.valueNow) {
    add('green', (box) => {
      const diff = st.valueStart != null ? st.valueNow - st.valueStart : null;
      box.append(
        el('p', _t('Deine Sammlung ist jetzt wert'), { class: 'rc-kicker' }),
        bigNumber(st.valueNow, (n) => euro.format(n)),
        el('p', diff == null ? _t('{0} Karten insgesamt', st.totalCards.toLocaleString(LOCALE))
          : _t('{0}{1} seit dem ersten Eintrag {2}', diff >= 0 ? '▲ +' : '▼ −', euro.format(Math.abs(diff)), st.year), { class: `rc-unit ${diff == null ? '' : diff >= 0 ? 'up' : 'down'}` }),
      );
    });
  }
  if (st.archetype || st.set || st.rare) {
    add('red', (box) => {
      box.append(el('p', _t('Dein Stil'), { class: 'rc-kicker' }));
      if (st.archetype) box.append(el('p', _t('Lieblings-Archetyp'), { class: 'rc-small' }), el('div', st.archetype[0], { class: 'rc-word' }), el('p', _t('{0}× gesammelt', st.archetype[1]), { class: 'rc-small' }));
      else if (st.set) box.append(el('p', _t('Meistgesammeltes Set'), { class: 'rc-small' }), el('div', st.set[0], { class: 'rc-word' }), el('p', _t('{0} Karten', st.set[1]), { class: 'rc-small' }));
      if (st.rare) box.append(el('p', _t('✨ {0} glänzende Karten{1}', st.rare, st.secret ? _t(', davon {0} Secret Rare & Co.', st.secret) : ''), { class: 'rc-unit' }));
    });
  }
  if (st.openings) {
    add('orange', (box) => box.append(
      el('p', _t('Booster geöffnet'), { class: 'rc-kicker' }),
      bigNumber(st.packs || st.openings),
      el('p', st.packs === 1 ? _t('Packung') : _t('Packungen'), { class: 'rc-unit' }),
      el('p', st.bestPull ? _t('Bester Zug: {0}{1}', st.bestPull.name, st.bestPull.price ? ` (${euro.format(st.bestPull.price)})` : '') : '', { class: 'rc-small' }),
    ));
  }
  if (st.scanDays || st.games) {
    add('ice', (box) => {
      box.append(el('p', _t('Und sonst so'), { class: 'rc-kicker' }));
      if (st.scanDays) box.append(bigNumber(st.scanDays), el('p', _t('Tage gescannt · längste Serie {0} {1}', st.streak, st.streak === 1 ? _t('Tag') : _t('Tage')), { class: 'rc-unit' }));
      if (st.games) box.append(el('p', _t('🎮 Quartett: {0} Siege in {1} Partien · Rang {2}', st.wins, st.games, st.rank), { class: 'rc-small' }));
      if (st.sold) box.append(el('p', _t('💶 {0} Karten für {1} verkauft', st.sold, euro.format(st.soldFor)), { class: 'rc-small' }));
    });
  }
  add('gold', (box) => {
    const lines = [
      st.cards ? [`${st.cards.toLocaleString(LOCALE)}`, _t('neue Karten')] : null,
      st.valueNow ? [euro.format(st.valueNow), _t('Sammlungswert')] : null,
      star?.price ? [star.name, _t('Top-Karte · {0}', euro.format(star.price))] : null,
      st.openings ? [String(st.packs || st.openings), _t('Booster')] : null,
    ].filter(Boolean);
    const list = el('div', null, { class: 'rc-summary' });
    lines.forEach(([a, b]) => { const row = el('div'); row.append(el('strong', a), el('span', b)); list.append(row); });
    const share = el('button', _t('📤 Als Bild teilen'), { type: 'button', class: 'primary rc-share' });
    share.addEventListener('click', (event) => { event.stopPropagation(); shareRecapImage(st, star); });
    box.append(el('p', _t('Das war {0}', st.year), { class: 'rc-kicker' }), list, share,
      el('p', _t('Auf ein starkes nächstes Sammeljahr! 🃏'), { class: 'rc-small' }));
  });
  return slides;
}

/* ---------- Story-Ansicht ---------- */

const Recap = (() => {
  let slides = [];
  let index = 0;
  let timer = null;
  let stats = null;
  const DURATION = 6000;

  function show(i) {
    index = Math.max(0, Math.min(slides.length - 1, i));
    const slide = slides[index];
    els.recap.dataset.theme = slide.theme;
    const box = el('div', null, { class: 'rc-slide' });
    slide.build(box);
    els.recapBody.replaceChildren(box);
    box.querySelectorAll('.rc-big').forEach((n) => countUp(n, Number(n.dataset.to), n.__format));
    els.recapProgress.replaceChildren(...slides.map((_, k) => {
      const seg = el('span', null, { class: k < index ? 'done' : k === index ? 'now' : '' });
      seg.append(el('i'));
      return seg;
    }));
    clearTimeout(timer);
    if (index < slides.length - 1) timer = setTimeout(() => show(index + 1), DURATION);
  }

  function open(year = recapYear()) {
    stats = recapStats(year);
    slides = recapSlides(stats);
    save(RECAP_SEEN_KEY, year);
    renderRecapBanner();
    if (typeof els.recap.showModal === 'function') els.recap.showModal();
    else els.recap.setAttribute('open', '');
    show(0);
  }

  function close() {
    clearTimeout(timer);
    if (els.recap.open) els.recap.close();
  }

  function init() {
    els.recapClose.addEventListener('click', (event) => { event.stopPropagation(); close(); });
    els.recap.addEventListener('close', () => clearTimeout(timer));
    els.recapBody.addEventListener('click', (event) => {
      if (event.target.closest('button')) return;
      const left = event.clientX < window.innerWidth * 0.33;
      if (left) show(index - 1);
      else if (index < slides.length - 1) show(index + 1);
    });
    // Gedrückt halten pausiert (wie bei Stories)
    els.recapBody.addEventListener('pointerdown', () => { clearTimeout(timer); els.recap.classList.add('paused'); });
    const resume = () => {
      els.recap.classList.remove('paused');
      clearTimeout(timer);
      if (els.recap.open && index < slides.length - 1) timer = setTimeout(() => show(index + 1), DURATION / 2);
    };
    els.recapBody.addEventListener('pointerup', resume);
    els.recapBody.addEventListener('pointercancel', resume);
    els.recapOpen.addEventListener('click', () => open());
    els.recapBannerOpen.addEventListener('click', () => open());
    els.recapBannerClose.addEventListener('click', () => {
      save(RECAP_SEEN_KEY, recapYear());
      renderRecapBanner();
    });
    Events.on('collection:changed', renderRecapBanner);
    renderRecapBanner();
  }

  return { open, close, init, get stats() { return stats; }, get index() { return index; }, get count() { return slides.length; } };
})();

// Hinweis oben in der Sammlung: im Dezember/Januar, bis man ihn angesehen hat
function renderRecapBanner() {
  const year = recapYear();
  const show = recapSeason() && load(RECAP_SEEN_KEY, null) !== year && getCollection().length > 0;
  els.recapBanner.hidden = !show;
  els.recapBannerTitle.textContent = _t('✨ Dein Sammeljahr {0} ist da', year);
  els.recapOpen.textContent = _t('✨ Jahresrückblick {0}', year);
}

/* ---------- Teilen als Bild ---------- */

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

async function recapImage(st, star) {
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1920;
  const g = c.getContext('2d');
  const bg = g.createRadialGradient(540, 700, 100, 540, 900, 1200);
  bg.addColorStop(0, '#3a2a12');
  bg.addColorStop(0.6, '#140d06');
  bg.addColorStop(1, '#050302');
  g.fillStyle = bg;
  g.fillRect(0, 0, 1080, 1920);
  const gold = g.createLinearGradient(200, 0, 880, 0);
  gold.addColorStop(0, '#8a6420');
  gold.addColorStop(0.4, '#f3d27a');
  gold.addColorStop(0.7, '#c9952f');
  gold.addColorStop(1, '#fff1b8');
  g.textAlign = 'center';
  g.fillStyle = '#cdbf9f';
  g.font = '600 44px Georgia, serif';
  g.fillText(_t('MEIN SAMMELJAHR'), 540, 190);
  g.fillStyle = gold;
  g.font = '700 220px Georgia, serif';
  g.fillText(String(st.year), 540, 400);

  let y = 520;
  if (star?.price) {
    const src = await starPicture(star);
    if (src) {
      const img = await new Promise((resolve) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => resolve(null);
        i.src = src;
      });
      if (img) {
        const w = 420;
        const h = Math.round(w * 86 / 59);
        g.save();
        g.shadowColor = 'rgba(0,0,0,0.6)';
        g.shadowBlur = 50;
        g.shadowOffsetY = 20;
        roundRect(g, 540 - w / 2, y, w, h, 18);
        g.clip();
        g.drawImage(img, 540 - w / 2, y, w, h);
        g.restore();
        y += h + 130;
      }
    }
  }
  const rows = [
    st.cards ? [st.cards.toLocaleString(LOCALE), _t('neue Karten')] : null,
    st.valueNow ? [euro.format(st.valueNow), _t('Sammlungswert')] : null,
    star?.price ? [euro.format(star.price), star.name] : null,
    st.openings ? [String(st.packs || st.openings), _t('Booster geöffnet')] : null,
    st.games ? [String(st.wins), _t('Quartett-Siege')] : null,
  ].filter(Boolean).slice(0, star?.price ? 3 : 5);
  rows.forEach(([big, label]) => {
    g.fillStyle = '#f3ead7';
    g.font = '700 84px Georgia, serif';
    g.fillText(big, 540, y);
    g.fillStyle = '#b6a789';
    g.font = '500 40px system-ui, sans-serif';
    g.fillText(label.length > 34 ? `${label.slice(0, 33)}…` : label, 540, y + 56);
    y += 170;
  });
  g.fillStyle = '#8a7a5c';
  g.font = '500 34px system-ui, sans-serif';
  g.fillText('YGO Scanner', 540, 1860);
  return c;
}

async function shareRecapImage(st, star) {
  try {
    const canvas = await recapImage(st, star);
    const name = `sammeljahr-${st.year}.png`;
    if (IS_NATIVE) {
      const { Filesystem, Share } = window.Capacitor.Plugins;
      const data = canvas.toDataURL('image/png').split(',')[1];
      const file = await Filesystem.writeFile({ path: name, data, directory: 'CACHE' });
      await Share.share({ title: _t('Mein Sammeljahr {0}', st.year), files: [file.uri], dialogTitle: _t('Jahresrückblick teilen') });
      return;
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: _t('Mein Sammeljahr {0}', st.year) });
    } else {
      const url = URL.createObjectURL(blob);
      const link = el('a', null, { href: url, download: name });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  } catch (error) {
    if (!/cancel|abort/i.test(error?.message ?? '')) {
      logError('Jahresrückblick teilen', error);
      showToast(_t('Teilen hat nicht geklappt.'));
    }
  }
}
