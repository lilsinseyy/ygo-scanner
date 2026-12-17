import { _t, _tn } from './i18n.js';
import { el, els, session, targetClosest } from './core.js';
import { sanitizeAuth } from './collection.js';
import { markNews } from './nav.js';
import { cardMeta } from './cardapi.js';
import { keepLayout } from './fit-text.js';

/** @type {Record<string, any> | null} gewählte Karte als Vergleich für den Echtheits-Check */
let refCard = null;
/** @type {Record<string, string>} Antworten der Checkliste: ok, unsure oder bad */
let authAnswers = {};
/* Schritt für Schritt: 0 … AUTH_CHECKS.length − 1 sind die Fragen, AUTH_CHECKS.length die Auswertung.
   Nach einer Antwort geht es kurz darauf zur nächsten Frage – oder zurück zur Auswertung, wenn man
   von dort aus eine Antwort ändert. */
let authStep = 0;
let backToResult = false;
let advanceTimer = 0;
const ADVANCE_MS = 350; // kurz sehen, was man gewählt hat

/* ---------- Echtheits-Check (Checkliste) ---------- */

// weight: wie stark der Punkt zählt · critical: "Auffällig" hier = starker Verdacht
const AUTH_CHECKS = [
  {
    id: 'light', weight: 3, critical: true, title: _t('Lichttest'),
    question: _t('Scheint nur wenig, gedämpftes Licht durch?'),
    help: _t('Halte die Taschenlampe deines Handys im dunklen Raum direkt hinter die Karte. Echte Karten lassen meist nur wenig gedämpftes Licht durch, viele Fälschungen leuchten deutlich heller. Am aussagekräftigsten im direkten Vergleich mit einer sicher echten Karte.'),
  },
  {
    id: 'holo', weight: 3, critical: true, title: _t('Hologramm'),
    question: _t('Ist unten rechts ein echtes Hologramm?'),
    help: _t('Offizielle Karten haben unten rechts auf der Vorderseite ein kleines quadratisches Hologramm. Beim Kippen verändert es sich sichtbar. Fehlt es oder ist es nur aufgedruckt bzw. ein glänzender Aufkleber, ist das ein starkes Warnzeichen.'),
  },
  {
    id: 'text', weight: 2, title: _t('Text & Werte'),
    question: _t('Stimmen Name, Kartentext und Werte – ohne Fehler?'),
    help: _t('Vergleiche Name, Kartentext, Stufe und ATK/DEF mit den Vergleichsdaten oben (erscheinen nach der Preissuche). Rechtschreibfehler, falsche Werte, ungewohnte Schriftarten oder zu dicke Buchstaben sind typisch für Fälschungen.'),
  },
  {
    id: 'back', weight: 2, title: _t('Rückseite'),
    question: _t('Gleicht die Rückseite einer sicher echten Karte?'),
    help: _t('Lege eine Karte daneben, die sicher echt ist (z. B. aus einem selbst geöffneten Booster). Vergleiche Brauntöne, Wirbelmuster und Logos. Fälschungen sind oft zu hell, zu orange oder zu dunkel, und das Muster ist unscharf.'),
  },
  {
    id: 'print', weight: 2, title: _t('Druckqualität'),
    question: _t('Ist der Druck gestochen scharf?'),
    help: _t('Betrachte Kartenbild, Rahmen und kleine Schrift mit dem Kamera-Zoom. Sichtbare Pixel, Raster, verwaschene oder übersättigte Farben deuten auf eine Fälschung hin.'),
  },
  {
    id: 'code', weight: 1, title: _t('Set-Code'),
    question: _t('Passt der Set-Code zu Karte und Sprache?'),
    help: _t('Links unter dem Bild steht bei 1. Auflage bzw. Limited Edition der passende Schriftzug (Unlimited: keiner). Rechts unter dem Kartenbild steht ein Code wie LOB-DE005. Der Sprachteil muss zur Karte passen (DE = Deutsch, EN = Englisch, FR = Französisch …), und die Karte muss in diesem Set existieren – siehe Vergleichsdaten.'),
  },
  {
    id: 'copyright', weight: 1, title: _t('Copyright-Zeile'),
    question: _t('Ist die Copyright-Zeile unten vorhanden und lesbar?'),
    help: _t('Am unteren Rand der Vorderseite steht eine kleine Copyright-Zeile mit „KONAMI“. Bei Fälschungen fehlt sie oft oder ist unleserlich.'),
  },
  {
    id: 'feel', weight: 1, title: _t('Haptik'),
    question: _t('Fühlt sich die Karte normal an?'),
    help: _t('Im Vergleich zu einer echten Karte sind Fälschungen oft zu dünn, zu biegsam, zu glatt oder plastikartig – oder sie glänzen auffällig stark.'),
  },
  {
    id: 'size', weight: 1, title: _t('Größe'),
    question: _t('Misst die Karte genau 59 × 86 mm?'),
    help: _t('Miss mit einem Lineal nach oder lege die Karte genau auf eine echte. Schon 1 mm Abweichung ist verdächtig.'),
  },
  {
    id: 'source', weight: 1, title: _t('Herkunft & Preis'),
    question: _t('Ist der Verkäufer seriös und der Preis plausibel?'),
    help: _t('Eine wertvolle Karte weit unter Marktpreis, ein Verkäufer ohne Bewertungen oder Wörter wie „Proxy“, „Custom“ oder „Orica“ in der Beschreibung sind Warnzeichen.'),
  },
];

const AUTH_OPTIONS = [
  ['ok', _t('Passt')],
  ['unsure', _t('Unsicher')],
  ['bad', _t('Auffällig')],
];
const ANSWER_LABELS = Object.fromEntries(AUTH_OPTIONS);
const RESULT_STEP = AUTH_CHECKS.length;

function evaluateAuth() {
  let ok = 0;
  let bad = 0;
  let total = 0;
  let criticalBad = false;
  /** @type {string[]} */
  const failed = [];

  AUTH_CHECKS.forEach((check) => {
    total += check.weight;
    const answer = authAnswers[check.id];
    if (answer === 'ok') ok += check.weight;
    if (answer === 'bad') {
      bad += check.weight;
      failed.push(check.title);
      if (check.critical) criticalBad = true;
    }
  });

  const answered = Object.keys(authAnswers).length;
  let score = ok + bad ? Math.round((100 * ok) / (ok + bad)) : null;
  // Ein kritischer Punkt (Licht/Hologramm) wiegt schwerer als viele unauffällige
  if (criticalBad && score != null) score = Math.min(score, 25);
  const coverage = Math.round((100 * (ok + bad)) / total);

  let verdict;
  let level;
  if (!answered) {
    verdict = _t('Noch nichts geprüft');
    level = null;
  } else if (criticalBad || bad >= 4) {
    verdict = _t('Starker Fälschungsverdacht');
    level = 'bad';
  } else if (bad > 0) {
    verdict = _t('Auffällig – genauer prüfen');
    level = 'warn';
  } else if (coverage >= 60) {
    verdict = _t('Keine Hinweise auf Fälschung');
    level = 'good';
  } else {
    verdict = _t('Bisher unauffällig – prüfe weitere Punkte');
    level = null;
  }

  return { answered, score, coverage, verdict, level, failed };
}

// Kurzfassung zum Speichern in der Sammlung (null, wenn nichts geprüft)
export function authSummary() {
  const r = evaluateAuth();
  if (!r.answered) return null;
  return sanitizeAuth({ verdict: r.verdict, level: r.level, score: r.score, coverage: r.coverage, date: new Date().toISOString() });
}

function renderAuthList() {
  els.authList.replaceChildren();
  AUTH_CHECKS.forEach((check) => {
    const fieldset = el('fieldset', null, { class: 'auth-item' });

    const legend = el('legend');
    legend.append(el('strong', check.title), el('span', check.question));

    const options = el('div', null, { class: 'auth-options' });
    AUTH_OPTIONS.forEach(([value, label]) => {
      const id = `auth-${check.id}-${value}`;
      const input = el('input', null, {
        type: 'radio', name: `auth-${check.id}`, id, value, 'data-check': check.id, class: 'visually-hidden',
      });
      input.checked = authAnswers[check.id] === value;
      options.append(input, el('label', label, { for: id, class: `opt opt-${value}` }));
    });

    const help = el('details');
    help.open = true; // eine Frage pro Schritt: Platz genug, die Anleitung gleich zu zeigen
    help.append(el('summary', _t('So prüfst du das')), el('p', check.help));

    fieldset.append(legend, options, help);
    const li = el('li');
    li.append(fieldset);
    els.authList.append(li);
  });
}

export function renderAuthResult() {
  const r = evaluateAuth();
  const box = els.authResult;
  box.replaceChildren();
  box.dataset.level = r.level ?? 'none';

  box.append(el('strong', r.verdict, { class: 'auth-verdict' }));

  const progress = _t('{0} von {1} Punkten beantwortet · {2} % abgedeckt', r.answered, AUTH_CHECKS.length, r.coverage);
  box.append(el('small', r.score != null ? _t('Echtheits-Score {0} % · {1}', r.score, progress) : progress));

  const meter = el('div', null, { class: 'auth-meter', role: 'presentation' });
  const fill = el('span');
  fill.style.width = `${r.coverage}%`; // per CSSOM erlaubt, auch mit strenger Sicherheitsregel
  meter.append(fill);
  box.append(meter);

  if (r.failed.length) box.append(el('p', _t('Auffällig: {0}', r.failed.join(', '))));

  if (session.lastPhoto?.suspicious?.length) {
    box.append(el('p', _t('Hinweis aus der Fotoanalyse: {0}', session.lastPhoto.suspicious.join(' '))));
  }

  if (r.answered) {
    box.append(el('p', session.lastLookup
      ? _t('Wird beim Hinzufügen zur Sammlung mitgespeichert.')
      : _t('Suche zuerst den Preis der Karte, um das Ergebnis mit ihr zu speichern.'), { class: 'hint' }));
  }

  box.append(el('p', _t('Keine Garantie: Bei wertvollen Karten lohnt sich eine professionelle Prüfung (Grading-Service).'), { class: 'hint' }));
  els.authReset.disabled = !r.answered;
}

/** Leiste über der Frage: ein Feld je Frage (gefärbt nach Antwort) und eins für die Auswertung */
function renderAuthSteps() {
  els.authSteps.replaceChildren(...[...AUTH_CHECKS, null].map((check, i) => {
    const answer = check ? authAnswers[check.id] : undefined;
    const label = check ? _t('Frage {0}: {1}', i + 1, check.title) + (answer ? ` – ${ANSWER_LABELS[answer]}` : '') : _t('Auswertung');
    const button = el('button', null, {
      type: 'button', 'data-step': String(i), 'aria-label': label, class: `auth-step${answer ? ` is-${answer}` : ''}${check ? '' : ' is-result'}`,
    });
    if (i === authStep) button.setAttribute('aria-current', 'step');
    const li = el('li');
    li.append(button);
    return li;
  }));
}

// Auswertung: alle Antworten im Überblick – antippen führt zur Frage (und danach hierher zurück)
function renderAuthOverview() {
  els.authOverview.replaceChildren(...AUTH_CHECKS.map((check, i) => {
    const answer = authAnswers[check.id];
    const button = el('button', null, { type: 'button', 'data-step': String(i), 'data-from-result': '1' });
    button.append(el('span', check.title), el('span', answer ? ANSWER_LABELS[answer] : _t('nicht beantwortet'), { class: `auth-chip auth-chip-${answer ?? 'open'}` }));
    const li = el('li');
    li.append(button);
    return li;
  }));
}

/** @param {number} step */
function showAuthStep(step) {
  clearTimeout(advanceTimer);
  authStep = Math.max(0, Math.min(RESULT_STEP, step));
  const atResult = authStep === RESULT_STEP;
  [...els.authList.children].forEach((li, i) => { /** @type {HTMLElement} */ (li).hidden = i !== authStep; });
  els.authOverview.hidden = !atResult;
  els.authResult.hidden = !atResult;
  els.authStepLabel.textContent = atResult ? _t('Auswertung') : _t('Frage {0} von {1}', authStep + 1, RESULT_STEP);
  els.authPrev.disabled = authStep === 0;
  els.authNext.hidden = atResult;
  els.authNext.textContent = authStep === RESULT_STEP - 1 ? _t('Zur Auswertung →') : _t('Weiter →');
  if (atResult) renderAuthOverview();
  renderAuthSteps();
}

// Nach einer Antwort weiter; wer mit der Tastatur antwortet, landet in der nächsten Frage
function advanceAfterAnswer() {
  const keyboard = els.authList.contains(document.activeElement) && document.activeElement?.matches(':focus-visible');
  clearTimeout(advanceTimer);
  advanceTimer = window.setTimeout(() => {
    showAuthStep(backToResult ? RESULT_STEP : authStep + 1);
    backToResult = false;
    if (keyboard) /** @type {HTMLElement | null} */ (els.authList.querySelector('li:not([hidden]) input'))?.focus();
  }, ADVANCE_MS);
}

/** @param {Event} event */
function handleAuthNav(event) {
  const target = targetClosest(event, '[data-step], #authPrev, #authNext');
  if (!target) return;
  if (target.dataset.step != null) {
    backToResult = target.dataset.fromResult === '1';
    showAuthStep(Number(target.dataset.step));
  } else {
    backToResult = false;
    showAuthStep(authStep + (target.id === 'authNext' ? 1 : -1));
  }
}

export function resetAuth() {
  authAnswers = {};
  backToResult = false;
  renderAuthList();
  renderAuthResult();
  showAuthStep(0);
}

// Vergleichsdaten der gewählten Karte (offizieller Text, Werte, Ausgabe)
/** @param {ApiCard} card @param {ApiCardSet | null} print @param {string} lang */
export function setRefCard(card, print, lang) {
  if (refCard && refCard.name !== card.name) resetAuth();
  refCard = { ...card, print, lang };

  const box = els.authReference;
  box.replaceChildren();
  box.append(el('strong', _t('Vergleichsdaten: {0}', card.name)));
  const meta = cardMeta(card);
  if (meta) box.append(el('small', meta));
  if (print) box.append(el('small', _t('Ausgabe: {0} · {1} · {2}', print.set_code, print.set_name, print.set_rarity)));

  if (card.desc) {
    const details = el('details');
    details.append(el('summary', _t('Offizieller Kartentext')), el('p', card.desc, { class: 'card-desc' }));
    box.append(details);
  }

  if (Array.isArray(card.card_sets) && card.card_sets.length) {
    const details = el('details');
    details.append(el('summary', _tn(card.card_sets.length, 'Erschienen in {0} Ausgabe', 'Erschienen in {0} Ausgaben')));
    const list = el('ul', null, { class: 'set-list' });
    card.card_sets.slice(0, 40).forEach((s) => list.append(el('li', `${s.set_code} · ${s.set_rarity} · ${s.set_name}`)));
    details.append(list);
    box.append(details);
  }

  if (lang !== 'EN') {
    box.append(el('small', _t('Set-Codes werden von der Datenbank auf Englisch geführt (z. B. -EN statt -DE).'), { class: 'hint' }));
  }
  box.hidden = false;
  renderAuthResult();
  markNews('echtheit');
}

export function initAuth() {
  renderAuthList();
  renderAuthResult();
  showAuthStep(0);
  keepLayout(els.authList, ['row', 'column'], '.opt');
  els.authList.addEventListener('change', (event) => {
    const input = /** @type {HTMLInputElement | null} */ (targetClosest(event, 'input[data-check]'));
    if (!input) return;
    authAnswers[input.dataset.check ?? ''] = input.value;
    renderAuthResult();
    renderAuthSteps();
    advanceAfterAnswer();
  });
  els.authSection.addEventListener('click', handleAuthNav);
  els.authReset.addEventListener('click', () => {
    resetAuth();
    els.authList.querySelector('input')?.focus();
  });
}
