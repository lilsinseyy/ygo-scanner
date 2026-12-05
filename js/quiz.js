import { _t } from './i18n.js';
import { el, els, localDay, shuffle, targetClosest } from './core.js';
import { withIcon } from './icons.js';
import { getCollection, WISHLIST } from './collection.js';
import { cardImage } from './cardimages.js';
import { renderGameProfile } from './rewards.js';
import { rankIndex, RANKS } from './ranks.js';
import { Sounds } from './sounds.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { normalizeName } from './cardtext.js';
import { showToast } from './toast.js';
import { getProfile, saveProfile, unlockAllOn } from './profile.js';

const QUIZ_KEY = 'ygo.quiz';
const QUIZ_QUESTIONS = 10;
const QUIZ_STEP_MS = 4000;
const QUIZ_ZOOMS = [3, 2.2, 1.5, 1];
const QUIZ_POINTS = [40, 30, 20, 10];
const QUIZ_DAILY_XP = 120;
const QUIZ_MIN_CARDS = 4;
/** @param {number} id */
const CROPPED_IMAGE_URL = (id) => `https://images.ygoprodeck.com/images/cards_cropped/${id}.jpg`;

/**
 * @typedef {{ id: number, name: string }} QuizCard
 * @typedef {object} QuizState
 * @property {QuizCard[]} pool
 * @property {QuizCard[]} queue
 * @property {number} index
 * @property {number} score
 * @property {number} correct
 * @property {QuizCard | null} card
 * @property {number} step
 * @property {boolean} answered
 * @property {{ x: number, y: number }} focus
 * @property {number} [timer]
 * @property {boolean} [done]
 */

/** @type {QuizState | null} */
export let quiz = null;

export function quizStats() {
  const raw = load(QUIZ_KEY, {}) ?? {};
  /** @param {unknown} v */
  const int = (v) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0);
  return { best: int(raw.best), games: int(raw.games), day: typeof raw.day === 'string' ? raw.day : '', xpToday: int(raw.xpToday) };
}

function quizPool() {
  const seen = new Map();
  getCollection()
    .filter((e) => e.collectionId !== WISHLIST && e.kind !== 'sealed' && Number.isInteger(e.cardId))
    .forEach((e) => { if (!seen.has(e.cardId)) seen.set(e.cardId, { id: e.cardId, name: e.name }); });
  // gleiche Namen (andere Auflage) nur einmal
  const byName = new Map();
  seen.forEach((c) => { if (!byName.has(normalizeName(c.name))) byName.set(normalizeName(c.name), c); });
  return [...byName.values()];
}

// Bild laden: zuerst der Bildausschnitt aus dem Netz, sonst das gespeicherte offizielle Kartenbild
/** @param {QuizCard} card @returns {Promise<{ src: string, full: boolean }>} */
function quizImage(card) {
  /** @param {string} src @param {boolean} full @returns {Promise<{ src: string, full: boolean }>} */
  const tryLoad = (src, full) => new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve({ src, full });
    img.onerror = reject;
    img.src = src;
  });
  return tryLoad(CROPPED_IMAGE_URL(card.id), false)
    .catch(async () => {
      const cached = await cardImage(card.id, { download: false });
      if (!cached) throw new Error('kein Bild');
      return tryLoad(cached, true);
    });
}

async function nextQuizQuestion() {
  if (!quiz) return;
  clearInterval(quiz.timer);
  if (quiz.index >= QUIZ_QUESTIONS || !quiz.queue.length) {
    finishQuiz();
    return;
  }
  els.quizStage.replaceChildren(el('p', _t('Lade Bild…'), { class: 'hint' }));
  els.quizOptions.replaceChildren();
  // bis zu 4 Karten versuchen, falls ein Bild nicht lädt
  /** @type {QuizCard | undefined} */
  let card;
  /** @type {{ src: string, full: boolean } | null} */
  let picture = null;
  for (let tries = 0; tries < 4 && quiz.queue.length && !picture; tries++) {
    card = quiz.queue.shift();
    if (!card) break;
    picture = await quizImage(card).catch(() => null);
    if (!quiz) return;
  }
  if (!picture || !card) {
    finishQuiz(_t('Für weitere Fragen fehlen Bilder – bist du online?'));
    return;
  }
  quiz.index++;
  quiz.card = card;
  quiz.step = 0;
  quiz.answered = false;
  // Ausschnitt: zufälliger Punkt im Bild, der beim Herauszoomen zur Mitte wandert
  quiz.focus = { x: 20 + Math.random() * 60, y: 20 + Math.random() * 60 };
  const img = el('img', null, { src: picture.src, alt: '', class: picture.full ? 'quiz-img full' : 'quiz-img' });
  els.quizStage.replaceChildren(img);
  applyQuizZoom();
  const others = shuffle(quiz.pool.filter((c) => c.id !== card.id)).slice(0, 3);
  shuffle([card, ...others]).forEach((c) => {
    els.quizOptions.append(el('button', c.name, { type: 'button', 'data-quiz-answer': c.id }));
  });
  els.quizProgress.textContent = _t('Frage {0} von {1} · {2} Punkte', quiz.index, QUIZ_QUESTIONS, quiz.score);
  quiz.timer = setInterval(() => {
    if (!quiz || quiz.answered || quiz.step >= QUIZ_ZOOMS.length - 1) return;
    quiz.step++;
    applyQuizZoom();
  }, QUIZ_STEP_MS);
}

function applyQuizZoom() {
  const img = els.quizStage.querySelector('img');
  if (!img || !quiz) return;
  const zoom = quiz.answered ? 1 : QUIZ_ZOOMS[quiz.step];
  const t = (zoom - 1) / (QUIZ_ZOOMS[0] - 1); // 1 = ganz nah, 0 = ganzes Bild
  const fx = 50 + (quiz.focus.x - 50) * t;
  const fy = 50 + (quiz.focus.y - 50) * t;
  img.style.transformOrigin = `${fx}% ${fy}%`;
  img.style.transform = `scale(${zoom})`;
  els.quizPoints.textContent = quiz.answered ? '' : _t('Welche Karte ist das? · +{0} Punkte', QUIZ_POINTS[quiz.step]);
}

/** @param {number} id */
function answerQuiz(id) {
  if (!quiz?.card || quiz.answered) return;
  const { card } = quiz;
  quiz.answered = true;
  clearInterval(quiz.timer);
  const right = id === card.id;
  if (right) {
    quiz.score += QUIZ_POINTS[quiz.step];
    quiz.correct++;
  }
  els.quizOptions.querySelectorAll('button').forEach((b) => {
    b.disabled = true;
    if (Number(b.dataset.quizAnswer) === card.id) b.classList.add('right');
    else if (Number(b.dataset.quizAnswer) === id) b.classList.add('wrong');
  });
  applyQuizZoom();
  navigator.vibrate?.(right ? 20 : [40, 40, 40]);
  if (right) Sounds.play('scan');
  els.quizProgress.textContent = _t('Frage {0} von {1} · {2} Punkte', quiz.index, QUIZ_QUESTIONS, quiz.score);
  els.quizOptions.append(el('button', quiz.index >= QUIZ_QUESTIONS ? _t('Ergebnis') : _t('Weiter →'), { type: 'button', class: 'primary', 'data-quiz-next': '1' }));
}

function finishQuiz(note = '') {
  if (!quiz) return;
  clearInterval(quiz.timer);
  const stats = quizStats();
  const today = localDay();
  if (stats.day !== today) {
    stats.day = today;
    stats.xpToday = 0;
  }
  const xp = Math.max(0, Math.min(Math.round(quiz.score / 4), QUIZ_DAILY_XP - stats.xpToday));
  const newBest = quiz.score > stats.best && quiz.index > 0;
  stats.best = Math.max(stats.best, quiz.score);
  stats.games += quiz.index > 0 ? 1 : 0;
  stats.xpToday += xp;
  save(QUIZ_KEY, stats);

  /** @type {typeof RANKS[number] | null} */
  let rankUp = null;
  if (xp > 0 && !unlockAllOn()) {
    const profile = getProfile();
    const before = rankIndex(profile.xp);
    profile.xp += xp;
    saveProfile({ xp: profile.xp });
    if (rankIndex(profile.xp) > before) rankUp = RANKS[rankIndex(profile.xp)];
  }
  const box = el('div', null, { class: 'quiz-result' });
  els.quizStage.replaceChildren(box);
  box.append(
    el('strong', _t('{0} von {1} richtig', quiz.correct, quiz.index)),
    el('span', _t('{0} Punkte', quiz.score), { class: 'quiz-score' }),
    newBest ? withIcon(el('small', _t('Neue Bestleistung!')), 'trophy') : el('small', _t('Bestleistung: {0} Punkte', stats.best)),
  );
  if (xp > 0) box.append(el('small', _t('+{0} Rangpunkte für das Kartenspiel', xp)));
  else if (unlockAllOn()) box.append(el('small', _t('Testmodus – keine Rangpunkte.')));
  else if (quiz.score > 0) box.append(el('small', _t('Für heute hast du die Quiz-Rangpunkte schon gesammelt.')));
  if (rankUp) box.append(el('small', _t('Neuer Rang: {0} {1}!', rankUp.icon, rankUp.name)));
  if (note) box.append(el('small', note, { class: 'hint' }));
  els.quizOptions.replaceChildren(
    el('button', _t('Nochmal'), { type: 'button', class: 'primary', 'data-quiz-again': '1' }),
    el('button', _t('Schließen'), { type: 'button', 'data-quiz-close': '1' }),
  );
  els.quizPoints.textContent = '';
  els.quizProgress.textContent = '';
  quiz.done = true;
  renderGameProfile();
}

function startQuiz() {
  const pool = quizPool();
  if (pool.length < QUIZ_MIN_CARDS) {
    showToast(_t('Für das Quiz brauchst du mindestens {0} verschiedene Karten in deiner Sammlung.', QUIZ_MIN_CARDS));
    return;
  }
  if (quiz) clearInterval(quiz.timer);
  quiz = { pool, queue: shuffle(pool), index: 0, score: 0, correct: 0, card: null, step: 0, answered: false, focus: { x: 50, y: 50 } };
  if (!els.quizDialog.open) els.quizDialog.showModal();
  nextQuizQuestion();
}

function closeQuiz() {
  if (quiz) clearInterval(quiz.timer);
  if (quiz && !quiz.done && quiz.index > 0) finishQuiz();
  quiz = null;
  if (els.quizDialog.open) els.quizDialog.close();
}

function renderQuizInfo() {
  if (!els.quizInfo) return;
  const stats = quizStats();
  const count = quizPool().length;
  els.quizInfo.textContent = count < QUIZ_MIN_CARDS
    ? _t('Ab {0} verschiedenen Karten in deiner Sammlung geht es los.', QUIZ_MIN_CARDS)
    : stats.games ? _t('Bestleistung: {0} Punkte', stats.best) : _t('Erkennst du deine Karten am Bildausschnitt?');
}

export function initQuiz() {
  if (!els.quizOpen) return;
  els.quizOpen.addEventListener('click', startQuiz);
  els.quizDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeQuiz();
  });
  els.quizDialog.addEventListener('click', (event) => {
    const b = targetClosest(event, 'button');
    if (!b) return;
    if (b.dataset.quizAnswer) answerQuiz(Number(b.dataset.quizAnswer));
    else if (b.dataset.quizNext) nextQuizQuestion();
    else if (b.dataset.quizAgain) startQuiz();
    else if (b.dataset.quizClose || b === els.quizClose) closeQuiz();
  });
  Events.on('collection:changed', renderQuizInfo);
  renderQuizInfo();
}
