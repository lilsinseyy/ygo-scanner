import { _t } from './i18n.js';
import { ctx2d, el, els, present, priceText, targetClosest } from './core.js';
import { getCollection, WISHLIST } from './collection.js';
import { shareCanvas } from './ui.js';
import { quizStats } from './quiz.js';
import { available, fillCosmeticSelect } from './rewards.js';
import { atRank } from './ranks.js';
import { addCollectionUnlocks } from './sleeves.js';
import { LAYOUT_SHAPES, renderShowcaseCanvas, shapeCount } from './showcase-draw.js';
import { SC_H, SC_W } from './showcase-case.js';
import { load, save } from './store.js';
import { foilOf, normalizeName } from './cardtext.js';
import { showToast } from './toast.js';
import { getGoals } from './goals-data.js';
import { getProfile } from './profile.js';
import { cardsAtLeast, cs } from './stats.js';
import { collectorStats } from './collector.js';

export const SHOWCASE_KEY = 'ygo.showcase';

const quizBest = () => quizStats().best;

/** @type {(Unlock & { count: number })[]} */
export const SHOWCASE_LAYOUTS = [
  { id: 'grid9', label: _t('3 × 3'), need: _t('immer verfügbar'), ok: () => true, free: true, count: 9 },
  { id: 'grid4', label: _t('2 × 2'), need: _t('immer verfügbar'), ok: () => true, free: true, count: 4 },
  { id: 'hero', label: _t('Star + 4'), need: _t('50 Karten gesammelt'), ok: cardsAtLeast(50), count: 5 },
  { id: 'podium', label: _t('Siegertreppchen'), need: _t('ein Karten-Quiz gespielt'), ok: () => quizStats().games >= 1, count: 3 },
  { id: 'grid12', label: _t('4 × 3'), need: _t('250 Karten gesammelt'), ok: cardsAtLeast(250), count: 12 },  { id: 'single', label: _t('Einzelstück'), need: _t('10 Karten gesammelt'), ok: cardsAtLeast(10), count: shapeCount(LAYOUT_SHAPES.single) },
  { id: 'duo', label: _t('Duo'), need: _t('25 Karten gesammelt'), ok: cardsAtLeast(25), count: shapeCount(LAYOUT_SHAPES.duo) },
  { id: 'trio', label: _t('Trio'), need: _t('5 Booster geöffnet'), ok: () => cs().openings >= 5, count: shapeCount(LAYOUT_SHAPES.trio) },
  { id: 'grid6', label: _t('3 × 2'), need: _t('100 Karten gesammelt'), ok: cardsAtLeast(100), count: shapeCount(LAYOUT_SHAPES.grid6) },
  { id: 'grid8', label: _t('4 × 2'), need: _t('150 Karten gesammelt'), ok: cardsAtLeast(150), count: shapeCount(LAYOUT_SHAPES.grid8) },
  { id: 'grid15', label: _t('5 × 3'), need: _t('1.000 Karten gesammelt'), ok: cardsAtLeast(1000), count: shapeCount(LAYOUT_SHAPES.grid15) },
  { id: 'grid16', label: _t('4 × 4'), need: _t('2.000 Karten gesammelt'), ok: cardsAtLeast(2000), count: shapeCount(LAYOUT_SHAPES.grid16) },
  { id: 'wide5', label: _t('Fünferreihe'), need: _t('10 Karten-Quiz gespielt'), ok: () => quizStats().games >= 10, count: shapeCount(LAYOUT_SHAPES.wide5) },
  { id: 'wide10', label: _t('5 × 2'), need: _t('500 Karten gesammelt'), ok: cardsAtLeast(500), count: shapeCount(LAYOUT_SHAPES.wide10) },
  { id: 'pyramid', label: _t('Pyramide'), need: _t('erstes komplettes Set'), ok: () => cs().sets >= 1, count: shapeCount(LAYOUT_SHAPES.pyramid) },
  { id: 'pyramid10', label: _t('Große Pyramide'), need: _t('4 komplette Sets'), ok: () => cs().sets >= 4, count: shapeCount(LAYOUT_SHAPES.pyramid10) },
  { id: 'invpyramid', label: _t('Umgekehrte Pyramide'), need: _t('2 komplette Sets'), ok: () => cs().sets >= 2, count: shapeCount(LAYOUT_SHAPES.invpyramid) },
  { id: 'diamond', label: _t('Raute'), need: _t('Karten in 3 Sprachen'), ok: () => collectorStats().langs >= 3, count: shapeCount(LAYOUT_SHAPES.diamond) },
  { id: 'diamond9', label: _t('Große Raute'), need: _t('Karten in 4 Sprachen'), ok: () => collectorStats().langs >= 4, count: shapeCount(LAYOUT_SHAPES.diamond9) },
  { id: 'hourglass', label: _t('Sanduhr'), need: _t('7 Tage am Stück gescannt'), ok: () => cs().streak >= 7, count: shapeCount(LAYOUT_SHAPES.hourglass) },
  { id: 'startop', label: _t('Star oben'), need: _t('eine Karte über 30 €'), ok: () => cs().maxPrice >= 30, count: shapeCount(LAYOUT_SHAPES.startop) },
  { id: 'starbottom', label: _t('Star unten'), need: _t('eine Karte über 75 €'), ok: () => cs().maxPrice >= 75, count: shapeCount(LAYOUT_SHAPES.starbottom) },
  { id: 'tower', label: _t('Turm'), need: _t('20 Booster geöffnet'), ok: () => cs().openings >= 20, count: shapeCount(LAYOUT_SHAPES.tower) },
  { id: 'columns', label: _t('Zwei Säulen'), need: _t('25 Karten geprüft'), ok: () => collectorStats().checked >= 25, count: shapeCount(LAYOUT_SHAPES.columns) },
  { id: 'zigzag', label: _t('Zickzack'), need: _t('25 Karten-Quiz gespielt'), ok: () => quizStats().games >= 25, count: shapeCount(LAYOUT_SHAPES.zigzag) },
  { id: 'steps', label: _t('Treppe'), need: _t('10 Tage am Stück gescannt'), ok: () => cs().streak >= 10, count: shapeCount(LAYOUT_SHAPES.steps) },
  { id: 'stage', label: _t('Bühne'), need: _t('Sammlungswert über 750 €'), ok: () => cs().value >= 750, count: shapeCount(LAYOUT_SHAPES.stage) },
  { id: 'duostar', label: _t('Zwei Stars'), need: _t('5 Secret Rares'), ok: () => collectorStats().secret >= 5, count: shapeCount(LAYOUT_SHAPES.duostar) },
  { id: 'circle', label: _t('Kreis'), need: _t('Sammlungswert über 2.000 €'), ok: () => cs().value >= 2000, count: shapeCount(LAYOUT_SHAPES.circle) },
  { id: 'arc', label: _t('Bogen'), need: _t('300 Punkte im Karten-Quiz'), ok: () => quizBest() >= 300, count: shapeCount(LAYOUT_SHAPES.arc) },
  { id: 'cross', label: _t('Kreuz'), need: _t('3 Sammelziele erreicht'), ok: () => collectorStats().goals >= 3, count: shapeCount(LAYOUT_SHAPES.cross) },
  { id: 'xshape', label: _t('Andreaskreuz'), need: _t('5 Sammelziele erreicht'), ok: () => collectorStats().goals >= 5, count: shapeCount(LAYOUT_SHAPES.xshape) },
  { id: 'diagonal', label: _t('Diagonale'), need: _t('100 Karten geprüft'), ok: () => collectorStats().checked >= 100, count: shapeCount(LAYOUT_SHAPES.diagonal) },
  { id: 'hero2', label: _t('Star + 2'), need: _t('eine Karte über 200 €'), ok: () => cs().maxPrice >= 200, count: shapeCount(LAYOUT_SHAPES.hero2) },
  { id: 'hero8', label: _t('Star + 8'), need: _t('eine Karte über 1.000 €'), ok: () => cs().maxPrice >= 1000, count: shapeCount(LAYOUT_SHAPES.hero8) },
  { id: 'scatter', label: _t('Pinnwand'), need: _t('50 Karten-Quiz gespielt'), ok: () => quizStats().games >= 50, count: shapeCount(LAYOUT_SHAPES.scatter) },
  { id: 'vshape', label: _t('V-Formation'), need: _t('Quartett: Rang Champion'), ok: (p) => atRank('Champion')(p), count: shapeCount(LAYOUT_SHAPES.vshape) },
];

/** @param {string} id */
const layoutCount = (id) => SHOWCASE_LAYOUTS.find((l) => l.id === id)?.count ?? 9;

/** @type {Unlock[]} */
export const SHOWCASE_BACKGROUNDS = [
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
  { id: 'cosmos', label: _t('Kosmos'), need: _t('600 Punkte im Karten-Quiz'), ok: () => quizBest() >= 600 },  { id: 'navy', label: _t('Nachtblau-Samt'), need: _t('25 Karten gesammelt'), ok: cardsAtLeast(25) },
  { id: 'felt', label: _t('Spieltischfilz'), need: _t('ein Karten-Quiz gespielt'), ok: () => quizStats().games >= 1 },
  { id: 'burgundy', label: _t('Bordeaux'), need: _t('500 Karten gesammelt'), ok: cardsAtLeast(500) },
  { id: 'pinstripe', label: _t('Nadelstreifen'), need: _t('25 Karten geprüft'), ok: () => collectorStats().checked >= 25 },
  { id: 'sunset', label: _t('Abendrot'), need: _t('10 Tage am Stück gescannt'), ok: () => cs().streak >= 10 },
  { id: 'aurora', label: _t('Polarlicht'), need: _t('45 Tage am Stück gescannt'), ok: () => cs().streak >= 45 },
  { id: 'ocean', label: _t('Meereswellen'), need: _t('5 Booster geöffnet'), ok: () => cs().openings >= 5 },
  { id: 'desert', label: _t('Wüstendünen'), need: _t('Karten aus 30 Sets'), ok: () => collectorStats().setsStarted >= 30 },
  { id: 'forest', label: _t('Wald'), need: _t('2 komplette Sets'), ok: () => cs().sets >= 2 },
  { id: 'storm', label: _t('Gewitter'), need: _t('Quartett: Rang Himmelsdrache'), ok: (p) => atRank('Himmelsdrache')(p) },
  { id: 'volcano', label: _t('Vulkan'), need: _t('eine Karte über 200 €'), ok: () => cs().maxPrice >= 200 },
  { id: 'snowfall', label: _t('Schneefall'), need: _t('21 Tage am Stück gescannt'), ok: () => cs().streak >= 21 },
  { id: 'galaxy', label: _t('Spiralgalaxie'), need: _t('Sammlungswert über 7.500 €'), ok: () => cs().value >= 7500 },
  { id: 'sunburst', label: _t('Strahlenkranz'), need: _t('Sammlungswert über 1.500 €'), ok: () => cs().value >= 1500 },
  { id: 'checker', label: _t('Schachbrett'), need: _t('Quartett: Rang Lehrling'), ok: (p) => atRank('Lehrling')(p) },
  { id: 'tartan', label: _t('Schottenkaro'), need: _t('750 Karten gesammelt'), ok: cardsAtLeast(750) },
  { id: 'brick', label: _t('Ziegelwand'), need: _t('100 Booster geöffnet'), ok: () => cs().openings >= 100 },
  { id: 'panel', label: _t('Holzvertäfelung'), need: _t('1.000 Karten gesammelt'), ok: cardsAtLeast(1000) },
  { id: 'marblewall', label: _t('Marmorwand'), need: _t('Sammlungswert über 2.000 €'), ok: () => cs().value >= 2000 },
  { id: 'goldleaf', label: _t('Blattgold'), need: _t('Sammlungswert über 25.000 €'), ok: () => cs().value >= 25000 },
  { id: 'neongrid', label: _t('Neonraster'), need: _t('50 Karten-Quiz gespielt'), ok: () => quizStats().games >= 50 },
  { id: 'circuit', label: _t('Platine'), need: _t('100 Karten geprüft'), ok: () => collectorStats().checked >= 100 },
  { id: 'matrix', label: _t('Datenregen'), need: _t('Karten aus 50 Sets'), ok: () => collectorStats().setsStarted >= 50 },
  { id: 'temple', label: _t('Tempel'), need: _t('Quartett: Rang Pharao'), ok: (p) => atRank('Pharao')(p) },
  { id: 'library', label: _t('Bibliothek'), need: _t('25 Karten-Quiz gespielt'), ok: () => quizStats().games >= 25 },
  { id: 'museum', label: _t('Museumswand'), need: _t('5 Sammelziele erreicht'), ok: () => collectorStats().goals >= 5 },
  { id: 'gallery', label: _t('Galerieweiß'), need: _t('erstes Sammelziel erreicht'), ok: () => collectorStats().goals >= 1 },
  { id: 'confetti', label: _t('Konfetti'), need: _t('20 Booster geöffnet'), ok: () => cs().openings >= 20 },
  { id: 'roses', label: _t('Rosenwand'), need: _t('3 Sammelziele erreicht'), ok: () => collectorStats().goals >= 3 },
  { id: 'blackhole', label: _t('Schwarzes Loch'), need: _t('Quartett: Rang Millenniums-Hüter'), ok: (p) => atRank('Millenniums-Hüter')(p) },
  { id: 'rainbow', label: _t('Regenbogen'), need: _t('5 Ghost-/Starlight-Karten'), ok: () => collectorStats().prestige >= 5 },
  { id: 'royal', label: _t('Königssaal'), need: _t('Quartett: Rang König der Spiele'), ok: (p) => atRank('König der Spiele')(p) },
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
  { id: 'obsidian', label: _t('Obsidian'), need: _t('Quartett: Rang Legende'), ok: (p) => atRank('Legende')(p) },  { id: 'bronze', label: _t('Bronze'), need: _t('10 Karten gesammelt'), ok: cardsAtLeast(10) },
  { id: 'silver', label: _t('Silber'), need: _t('100 Karten gesammelt'), ok: cardsAtLeast(100) },
  { id: 'rosegold', label: _t('Roségold'), need: _t('150 Karten gesammelt'), ok: cardsAtLeast(150) },
  { id: 'platinum', label: _t('Platin'), need: _t('2.500 Karten gesammelt'), ok: cardsAtLeast(2500) },
  { id: 'copper', label: _t('Kupfer'), need: _t('5 Booster geöffnet'), ok: () => cs().openings >= 5 },
  { id: 'emerald', label: _t('Smaragd'), need: _t('2 komplette Sets'), ok: () => cs().sets >= 2 },
  { id: 'amethyst', label: _t('Amethyst'), need: _t('eine Karte über 30 €'), ok: () => cs().maxPrice >= 30 },
  { id: 'topaz', label: _t('Topas'), need: _t('eine Karte über 75 €'), ok: () => cs().maxPrice >= 75 },
  { id: 'diamond', label: _t('Diamant'), need: _t('eine Karte über 500 €'), ok: () => cs().maxPrice >= 500 },
  { id: 'onyx', label: _t('Onyx'), need: _t('Sammlungswert über 7.500 €'), ok: () => cs().value >= 7500 },
  { id: 'jade', label: _t('Jade'), need: _t('25× 1. Auflage'), ok: () => collectorStats().firstEd >= 25 },
  { id: 'amber', label: _t('Bernstein'), need: _t('10 Tage am Stück gescannt'), ok: () => cs().streak >= 10 },
  { id: 'coral', label: _t('Koralle'), need: _t('20 Booster geöffnet'), ok: () => cs().openings >= 20 },
  { id: 'ice', label: _t('Eis'), need: _t('21 Tage am Stück gescannt'), ok: () => cs().streak >= 21 },
  { id: 'fire', label: _t('Feuer'), need: _t('Quartett: Rang Champion'), ok: (p) => atRank('Champion')(p) },
  { id: 'thunder', label: _t('Blitz'), need: _t('Quartett: Rang Himmelsdrache'), ok: (p) => atRank('Himmelsdrache')(p) },
  { id: 'neon', label: _t('Neon'), need: _t('50 Karten-Quiz gespielt'), ok: () => quizStats().games >= 50 },
  { id: 'toxic', label: _t('Giftgrün'), need: _t('25 Karten-Quiz gespielt'), ok: () => quizStats().games >= 25 },
  { id: 'shadow', label: _t('Schatten'), need: _t('300 Punkte im Karten-Quiz'), ok: () => quizBest() >= 300 },
  { id: 'royalblue', label: _t('Königsblau'), need: _t('Quartett: Rang König der Spiele'), ok: (p) => atRank('König der Spiele')(p) },
  { id: 'crimson', label: _t('Karmesin'), need: _t('Quartett: Rang Elite-Duellant'), ok: (p) => atRank('Elite-Duellant')(p) },
  { id: 'wood', label: _t('Holzrahmen'), need: _t('50 Karten gesammelt'), ok: cardsAtLeast(50) },
  { id: 'ebony', label: _t('Ebenholz'), need: _t('1.000 Karten gesammelt'), ok: cardsAtLeast(1000) },
  { id: 'stitched', label: _t('Lederstich'), need: _t('25 Karten geprüft'), ok: () => collectorStats().checked >= 25 },
  { id: 'film', label: _t('Filmstreifen'), need: _t('10 Karten-Quiz gespielt'), ok: () => quizStats().games >= 10 },
  { id: 'pearl', label: _t('Perlen'), need: _t('erstes versiegeltes Produkt'), ok: () => collectorStats().sealed >= 1 },
  { id: 'rubygems', label: _t('Gold mit Rubinen'), need: _t('5 Secret Rares'), ok: () => collectorStats().secret >= 5 },
  { id: 'sapphiregems', label: _t('Silber mit Saphiren'), need: _t('10 Secret Rares'), ok: () => collectorStats().secret >= 10 },
  { id: 'emeraldgems', label: _t('Gold mit Smaragden'), need: _t('3 Sammelziele erreicht'), ok: () => collectorStats().goals >= 3 },
  { id: 'rainbow', label: _t('Regenbogen'), need: _t('5 Ghost-/Starlight-Karten'), ok: () => collectorStats().prestige >= 5 },
  { id: 'eternal', label: _t('Ewigkeit'), need: _t('Quartett: Rang Ewiger Pharao'), ok: (p) => atRank('Ewiger Pharao')(p) },
];

// Gehäuse der Vitrine
/** @type {Unlock[]} */
export const SHOWCASE_CASES = [
  { id: 'oak', label: _t('Eiche'), need: _t('immer verfügbar'), ok: () => true, free: true },
  { id: 'black', label: _t('Klavierlack'), need: _t('immer verfügbar'), ok: () => true, free: true },
  { id: 'silver', label: _t('Silber'), need: _t('erstes Sammelziel erreicht'), ok: () => getGoals().some((g) => g.done) },
  { id: 'gold', label: _t('Gold'), need: _t('Sammlungswert über 500 €'), ok: () => cs().value >= 500 },
  { id: 'walnut', label: _t('Nussbaum'), need: _t('500 Karten gesammelt'), ok: cardsAtLeast(500) },
  { id: 'ivory', label: _t('Elfenbein'), need: _t('5 Sammelziele erreicht'), ok: () => getGoals().filter((g) => g.done).length >= 5 },
  { id: 'rosegold', label: _t('Roségold'), need: _t('Sammlungswert über 2.500 €'), ok: () => cs().value >= 2500 },
  { id: 'platinum', label: _t('Platin'), need: _t('Quartett: Rang König der Spiele'), ok: (p) => atRank('König der Spiele')(p) },  { id: 'cherry', label: _t('Kirschholz'), need: _t('50 Karten gesammelt'), ok: cardsAtLeast(50) },
  { id: 'maple', label: _t('Ahorn'), need: _t('10 Karten gesammelt'), ok: cardsAtLeast(10) },
  { id: 'ebony', label: _t('Ebenholz'), need: _t('1.000 Karten gesammelt'), ok: cardsAtLeast(1000) },
  { id: 'mahogany', label: _t('Mahagoni'), need: _t('750 Karten gesammelt'), ok: cardsAtLeast(750) },
  { id: 'birch', label: _t('Birke'), need: _t('150 Karten gesammelt'), ok: cardsAtLeast(150) },
  { id: 'driftwood', label: _t('Treibholz'), need: _t('Karten in 3 Sprachen'), ok: () => collectorStats().langs >= 3 },
  { id: 'bamboo', label: _t('Bambus'), need: _t('2.000 Karten gesammelt'), ok: cardsAtLeast(2000) },
  { id: 'bronze', label: _t('Bronze'), need: _t('5 Booster geöffnet'), ok: () => cs().openings >= 5 },
  { id: 'copper', label: _t('Kupfer'), need: _t('20 Booster geöffnet'), ok: () => cs().openings >= 20 },
  { id: 'brass', label: _t('Messing'), need: _t('75 Booster geöffnet'), ok: () => cs().openings >= 75 },
  { id: 'steel', label: _t('Gebürsteter Stahl'), need: _t('10 Karten geprüft'), ok: () => collectorStats().checked >= 10 },
  { id: 'titanium', label: _t('Titan'), need: _t('100 Karten geprüft'), ok: () => collectorStats().checked >= 100 },
  { id: 'gunmetal', label: _t('Anthrazit'), need: _t('Quartett: Rang Duellant'), ok: (p) => atRank('Duellant')(p) },
  { id: 'chrome', label: _t('Chrom'), need: _t('eine Karte über 500 €'), ok: () => cs().maxPrice >= 500 },
  { id: 'marble', label: _t('Marmor'), need: _t('Sammlungswert über 2.000 €'), ok: () => cs().value >= 2000 },
  { id: 'nero', label: _t('Schwarzer Marmor'), need: _t('Sammlungswert über 7.500 €'), ok: () => cs().value >= 7500 },
  { id: 'granite', label: _t('Granit'), need: _t('25 Karten geprüft'), ok: () => collectorStats().checked >= 25 },
  { id: 'malachite', label: _t('Malachit'), need: _t('7 komplette Sets'), ok: () => cs().sets >= 7 },
  { id: 'lapis', label: _t('Lapislazuli'), need: _t('10 Ghost-/Starlight-Karten'), ok: () => collectorStats().prestige >= 10 },
  { id: 'jade', label: _t('Jade'), need: _t('25× 1. Auflage'), ok: () => collectorStats().firstEd >= 25 },
  { id: 'obsidian', label: _t('Obsidian'), need: _t('eine Karte über 1.000 €'), ok: () => cs().maxPrice >= 1000 },
  { id: 'carbon', label: _t('Carbon'), need: _t('10 Secret Rares'), ok: () => collectorStats().secret >= 10 },
  { id: 'redlacquer', label: _t('Rotlack'), need: _t('3 Sammelziele erreicht'), ok: () => collectorStats().goals >= 3 },
  { id: 'cobalt', label: _t('Kobaltlack'), need: _t('10 Karten-Quiz gespielt'), ok: () => quizStats().games >= 10 },
  { id: 'emeraldlacquer', label: _t('Smaragdlack'), need: _t('300 Punkte im Karten-Quiz'), ok: () => quizBest() >= 300 },
  { id: 'pearl', label: _t('Perlmutt'), need: _t('erstes versiegeltes Produkt'), ok: () => collectorStats().sealed >= 1 },
  { id: 'ice', label: _t('Eiskristall'), need: _t('21 Tage am Stück gescannt'), ok: () => cs().streak >= 21 },
  { id: 'dragon', label: _t('Drachenschuppe'), need: _t('Quartett: Rang Champion'), ok: (p) => atRank('Champion')(p) },
  { id: 'pharaoh', label: _t('Pharaonengold'), need: _t('Quartett: Rang Pharao'), ok: (p) => atRank('Pharao')(p) },
  { id: 'neon', label: _t('Neonkante'), need: _t('600 Punkte im Karten-Quiz'), ok: () => quizBest() >= 600 },
  { id: 'rainbow', label: _t('Regenbogen'), need: _t('50 Karten-Quiz gespielt'), ok: () => quizStats().games >= 50 },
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
