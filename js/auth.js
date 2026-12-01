'use strict';

/* =========================================================
   YGO Scanner – js/auth.js
   Echtheits-Check (Checkliste)
   Alle Dateien teilen sich einen gemeinsamen Bereich und werden
   in fester Reihenfolge geladen (siehe index.html).
   ========================================================= */

/* ---------- Echtheits-Check (Checkliste) ---------- */

// weight: wie stark der Punkt zählt · critical: "Auffällig" hier = starker Verdacht
const AUTH_CHECKS = [
  {
    id: 'light', weight: 3, critical: true, title: 'Lichttest',
    question: 'Scheint nur wenig, gedämpftes Licht durch?',
    help: 'Halte die Taschenlampe deines Handys im dunklen Raum direkt hinter die Karte. Echte Karten lassen meist nur wenig gedämpftes Licht durch, viele Fälschungen leuchten deutlich heller. Am aussagekräftigsten im direkten Vergleich mit einer sicher echten Karte.',
  },
  {
    id: 'holo', weight: 3, critical: true, title: 'Hologramm',
    question: 'Ist unten rechts ein echtes Hologramm?',
    help: 'Offizielle Karten haben unten rechts auf der Vorderseite ein kleines quadratisches Hologramm. Beim Kippen verändert es sich sichtbar. Fehlt es oder ist es nur aufgedruckt bzw. ein glänzender Aufkleber, ist das ein starkes Warnzeichen.',
  },
  {
    id: 'text', weight: 2, title: 'Text & Werte',
    question: 'Stimmen Name, Kartentext und Werte – ohne Fehler?',
    help: 'Vergleiche Name, Kartentext, Stufe und ATK/DEF mit den Vergleichsdaten oben (erscheinen nach der Preissuche). Rechtschreibfehler, falsche Werte, ungewohnte Schriftarten oder zu dicke Buchstaben sind typisch für Fälschungen.',
  },
  {
    id: 'back', weight: 2, title: 'Rückseite',
    question: 'Gleicht die Rückseite einer sicher echten Karte?',
    help: 'Lege eine Karte daneben, die sicher echt ist (z. B. aus einem selbst geöffneten Booster). Vergleiche Brauntöne, Wirbelmuster und Logos. Fälschungen sind oft zu hell, zu orange oder zu dunkel, und das Muster ist unscharf.',
  },
  {
    id: 'print', weight: 2, title: 'Druckqualität',
    question: 'Ist der Druck gestochen scharf?',
    help: 'Betrachte Kartenbild, Rahmen und kleine Schrift mit dem Kamera-Zoom. Sichtbare Pixel, Raster, verwaschene oder übersättigte Farben deuten auf eine Fälschung hin.',
  },
  {
    id: 'code', weight: 1, title: 'Set-Code',
    question: 'Passt der Set-Code zu Karte und Sprache?',
    help: 'Links unter dem Bild steht bei 1. Auflage bzw. Limited Edition der passende Schriftzug (Unlimited: keiner). Rechts unter dem Kartenbild steht ein Code wie LOB-DE005. Der Sprachteil muss zur Karte passen (DE = Deutsch, EN = Englisch, FR = Französisch …), und die Karte muss in diesem Set existieren – siehe Vergleichsdaten.',
  },
  {
    id: 'copyright', weight: 1, title: 'Copyright-Zeile',
    question: 'Ist die Copyright-Zeile unten vorhanden und lesbar?',
    help: 'Am unteren Rand der Vorderseite steht eine kleine Copyright-Zeile mit „KONAMI“. Bei Fälschungen fehlt sie oft oder ist unleserlich.',
  },
  {
    id: 'feel', weight: 1, title: 'Haptik',
    question: 'Fühlt sich die Karte normal an?',
    help: 'Im Vergleich zu einer echten Karte sind Fälschungen oft zu dünn, zu biegsam, zu glatt oder plastikartig – oder sie glänzen auffällig stark.',
  },
  {
    id: 'size', weight: 1, title: 'Größe',
    question: 'Misst die Karte genau 59 × 86 mm?',
    help: 'Miss mit einem Lineal nach oder lege die Karte genau auf eine echte. Schon 1 mm Abweichung ist verdächtig.',
  },
  {
    id: 'source', weight: 1, title: 'Herkunft & Preis',
    question: 'Ist der Verkäufer seriös und der Preis plausibel?',
    help: 'Eine wertvolle Karte weit unter Marktpreis, ein Verkäufer ohne Bewertungen oder Wörter wie „Proxy“, „Custom“ oder „Orica“ in der Beschreibung sind Warnzeichen.',
  },
];

const AUTH_OPTIONS = [
  ['ok', 'Passt'],
  ['unsure', 'Unsicher'],
  ['bad', 'Auffällig'],
];

function sanitizeAuth(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.verdict !== 'string') return null;
  const pct = (v) => (Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : null);
  return {
    verdict: raw.verdict.slice(0, 60),
    level: ['good', 'warn', 'bad'].includes(raw.level) ? raw.level : null,
    score: pct(raw.score),
    coverage: pct(raw.coverage),
    date: typeof raw.date === 'string' ? raw.date.slice(0, 30) : null,
  };
}

function evaluateAuth() {
  let ok = 0;
  let bad = 0;
  let total = 0;
  let criticalBad = false;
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
    verdict = 'Noch nichts geprüft';
    level = null;
  } else if (criticalBad || bad >= 4) {
    verdict = 'Starker Fälschungsverdacht';
    level = 'bad';
  } else if (bad > 0) {
    verdict = 'Auffällig – genauer prüfen';
    level = 'warn';
  } else if (coverage >= 60) {
    verdict = 'Keine Hinweise auf Fälschung';
    level = 'good';
  } else {
    verdict = 'Bisher unauffällig – prüfe weitere Punkte';
    level = null;
  }

  return { answered, score, coverage, verdict, level, failed };
}

// Kurzfassung zum Speichern in der Sammlung (null, wenn nichts geprüft)
function authSummary() {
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
    help.append(el('summary', 'So prüfst du das'), el('p', check.help));

    fieldset.append(legend, options, help);
    const li = el('li');
    li.append(fieldset);
    els.authList.append(li);
  });
}

function renderAuthResult() {
  const r = evaluateAuth();
  const box = els.authResult;
  box.replaceChildren();
  box.dataset.level = r.level ?? 'none';

  box.append(el('strong', r.verdict, { class: 'auth-verdict' }));

  const progress = `${r.answered} von ${AUTH_CHECKS.length} Punkten beantwortet · ${r.coverage} % abgedeckt`;
  box.append(el('small', r.score != null ? `Echtheits-Score ${r.score} % · ${progress}` : progress));

  const meter = el('div', null, { class: 'auth-meter', role: 'presentation' });
  const fill = el('span');
  fill.style.width = `${r.coverage}%`; // per CSSOM erlaubt, auch mit strenger Sicherheitsregel
  meter.append(fill);
  box.append(meter);

  if (r.failed.length) box.append(el('p', `Auffällig: ${r.failed.join(', ')}`));

  if (lastPhoto?.suspicious?.length) {
    box.append(el('p', `Hinweis aus der Fotoanalyse: ${lastPhoto.suspicious.join(' ')}`));
  }

  if (r.answered) {
    box.append(el('p', lastLookup
      ? 'Wird beim Hinzufügen zur Sammlung mitgespeichert.'
      : 'Suche zuerst den Preis der Karte, um das Ergebnis mit ihr zu speichern.', { class: 'hint' }));
  }

  box.append(el('p', 'Keine Garantie: Bei wertvollen Karten lohnt sich eine professionelle Prüfung (Grading-Service).', { class: 'hint' }));
  els.authReset.disabled = !r.answered;
}

function resetAuth() {
  authAnswers = {};
  renderAuthList();
  renderAuthResult();
}

// Vergleichsdaten der gewählten Karte (offizieller Text, Werte, Ausgabe)
function setRefCard(card, print, lang) {
  if (refCard && refCard.name !== card.name) resetAuth(); // andere Karte → neue Prüfung
  refCard = { ...card, print, lang };

  const box = els.authReference;
  box.replaceChildren();
  box.append(el('strong', `Vergleichsdaten: ${card.name}`));
  const meta = cardMeta(card);
  if (meta) box.append(el('small', meta));
  if (print) box.append(el('small', `Ausgabe: ${print.set_code} · ${print.set_name} · ${print.set_rarity}`));

  if (card.desc) {
    const details = el('details');
    details.append(el('summary', 'Offizieller Kartentext'), el('p', card.desc, { class: 'card-desc' }));
    box.append(details);
  }

  if (Array.isArray(card.card_sets) && card.card_sets.length) {
    const details = el('details');
    details.append(el('summary', `Erschienen in ${card.card_sets.length} Ausgabe${card.card_sets.length === 1 ? '' : 'n'}`));
    const list = el('ul', null, { class: 'set-list' });
    card.card_sets.slice(0, 40).forEach((s) => list.append(el('li', `${s.set_code} · ${s.set_rarity} · ${s.set_name}`)));
    details.append(list);
    box.append(details);
  }

  if (lang !== 'EN') {
    box.append(el('small', 'Set-Codes werden von der Datenbank auf Englisch geführt (z. B. -EN statt -DE).', { class: 'hint' }));
  }
  box.hidden = false;
  renderAuthResult();
  markNews('echtheit');
}
