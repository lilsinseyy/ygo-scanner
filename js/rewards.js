import { _t } from './i18n.js';
import { el, els, pl, UNLOCK_GROUPS } from './core.js';
import { setIconText, withIcon } from './icons.js';
import { collectorProgress, collectorStats } from './collector.js';
import { MEDAL_DESIGNS, medalBadge, medalList, rankDesign } from './medals.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { showToast } from './toast.js';
import { getProfile, PROFILE_KEY, saveProfile, UNLOCK_ALL_KEY, unlockAllOn } from './profile.js';
import { atRank, DIFFICULTY, rankIndex, rankProgress, RANKS } from './ranks.js';
import { progressMissions, renderMissions } from './missions.js';

/** @typedef {import('./game.js').GameState['stats']} GameStats */

const ACE_MIN_WINS = 3;

/** @param {{ ok: (p: Profile) => boolean }} item @param {Profile} profile */
export const available = (item, profile) => unlockAllOn() || item.ok(profile);

// Ass = Karte mit den meisten Siegen (mindestens 3)
export function aceEntryId(profile = getProfile()) {
  const best = Object.entries(profile.cardWins).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= ACE_MIN_WINS ? best[0] : null;
}

/** @param {string} name @param {number} n @returns {(p: Profile) => boolean} */
const race = (name, n) => (p) => (p.raceWins[name] ?? 0) >= n;
/** @param {string[]} names @param {number} n @returns {(p: Profile) => boolean} */
const races = (names, n) => (p) => names.reduce((s, r) => s + (p.raceWins[r] ?? 0), 0) >= n;
/** @param {string} name @param {number} n @returns {(p: Profile) => boolean} */
const stat = (name, n) => (p) => (p.statWins[name] ?? 0) >= n;

/* ---------- Titel ---------- */

/** @typedef {{ id: string, name: string, need: string, ok: (p: Profile) => boolean }} Title */

/** @type {Title[]} */
export const TITLES = [
  { id: 'none', name: _t('Kein Titel'), need: _t('immer verfügbar'), ok: () => true },
  { id: 'rookie', name: _t('Frischling'), need: _t('erstes Spiel'), ok: (p) => p.games >= 1 },
  { id: 'dragon', name: _t('Drachenbändiger'), need: _t('20 Runden mit Drachen gewonnen'), ok: race('Dragon', 20) },
  { id: 'spellcaster', name: _t('Hexenmeister'), need: _t('20 Runden mit Hexern gewonnen'), ok: race('Spellcaster', 20) },
  { id: 'warrior', name: _t('Kriegsherr'), need: _t('20 Runden mit Kriegern gewonnen'), ok: race('Warrior', 20) },
  { id: 'fiend', name: _t('Herr der Unterwelt'), need: _t('20 Runden mit Unterweltlern gewonnen'), ok: race('Fiend', 20) },
  { id: 'machine', name: _t('Maschinist'), need: _t('20 Runden mit Maschinen gewonnen'), ok: race('Machine', 20) },
  { id: 'beast', name: _t('Bestienzähmer'), need: _t('20 Runden mit Ungeheuern gewonnen'), ok: races(['Beast', 'Beast-Warrior', 'Winged Beast'], 20) },
  { id: 'zombie', name: _t('Totenbeschwörer'), need: _t('20 Runden mit Zombies gewonnen'), ok: race('Zombie', 20) },
  { id: 'fairy', name: _t('Himmelsbote'), need: _t('20 Runden mit Feen gewonnen'), ok: race('Fairy', 20) },
  { id: 'deep', name: _t('Herrscher der Tiefe'), need: _t('20 Runden mit Aqua, Fischen oder Seeschlangen gewonnen'), ok: races(['Aqua', 'Fish', 'Sea Serpent'], 20) },
  { id: 'pyro', name: _t('Feuerteufel'), need: _t('20 Runden mit Pyro gewonnen'), ok: race('Pyro', 20) },
  { id: 'thunder', name: _t('Sturmbringer'), need: _t('20 Runden mit Donner gewonnen'), ok: race('Thunder', 20) },
  { id: 'rock', name: _t('Felsenfest'), need: _t('20 Runden mit Fels gewonnen'), ok: race('Rock', 20) },
  { id: 'nature', name: _t('Naturgeist'), need: _t('20 Runden mit Pflanzen oder Insekten gewonnen'), ok: races(['Plant', 'Insect'], 20) },
  { id: 'primeval', name: _t('Urzeitjäger'), need: _t('20 Runden mit Dinosauriern oder Reptilien gewonnen'), ok: races(['Dinosaur', 'Reptile'], 20) },
  { id: 'mind', name: _t('Gedankenleser'), need: _t('20 Runden mit Psi oder Cyberse gewonnen'), ok: races(['Psychic', 'Cyberse'], 20) },
  { id: 'spells', name: _t('Zauberkundiger'), need: _t('50 Zauber eingesetzt'), ok: (p) => p.spellsUsed >= 50 },
  { id: 'traps', name: _t('Fallensteller'), need: _t('10 Fallen ausgelöst'), ok: (p) => p.trapsTriggered >= 10 },
  { id: 'bargain', name: _t('Schnäppchenjäger'), need: _t('10 Runden mit Karten unter 1 € gewonnen'), ok: (p) => p.cheapWins >= 10 },
  { id: 'price', name: _t('Preistreiber'), need: _t('30 Runden über den Preis gewonnen'), ok: stat('price', 30) },
  { id: 'stars', name: _t('Sternendeuter'), need: _t('30 Runden über die Stufe gewonnen'), ok: stat('lv', 30) },
  { id: 'wall', name: _t('Eiserne Mauer'), need: _t('30 Runden über die DEF gewonnen'), ok: stat('def', 30) },
  { id: 'attack', name: _t('Sturmangreifer'), need: _t('50 Runden über die ATK gewonnen'), ok: stat('atk', 50) },
  { id: 'flawless', name: _t('Unbesiegbar'), need: _t('3 perfekte Spiele'), ok: (p) => p.perfect >= 3 },
  { id: 'immaculate', name: _t('Makellos'), need: _t('25 perfekte Spiele'), ok: (p) => p.perfect >= 25 },
  { id: 'rescuer', name: _t('Retter in letzter Sekunde'), need: _t('10 Rettungen durch Konterfallen'), ok: (p) => p.counterSaves >= 10 },
  { id: 'stalemate', name: _t('Ewiges Patt'), need: _t('10 Unentschieden'), ok: (p) => p.draws >= 10 },
  { id: 'streak', name: _t('Seriensieger'), need: _t('10 Siege in Folge'), ok: (p) => p.bestStreak >= 10 },
  { id: 'unbeaten', name: _t('Ungeschlagen'), need: _t('25 Siege in Folge'), ok: (p) => p.bestStreak >= 25 },
  { id: 'missions', name: _t('Missionsprofi'), need: _t('25 Missionen erfüllt'), ok: (p) => p.missionsDone >= 25 },
  { id: 'missionlegend', name: _t('Missionslegende'), need: _t('100 Missionen erfüllt'), ok: (p) => p.missionsDone >= 100 },
  { id: 'weekhero', name: _t('Wochenheld'), need: _t('10 Wochenmissionen erfüllt'), ok: (p) => p.weekliesDone >= 10 },
  { id: 'veteran', name: _t('Altgedienter'), need: _t('100 Spiele'), ok: (p) => p.games >= 100 },
  { id: 'marathon', name: _t('Dauerduellant'), need: _t('500 Spiele'), ok: (p) => p.games >= 500 },
  { id: 'duelist500', name: _t('Duell-Legende'), need: _t('500 Siege'), ok: (p) => p.wins >= 500 },
  { id: 'legend', name: _t('Die Legende'), need: _t('Rang Legende'), ok: atRank('Legende') },
  { id: 'pharaoh', name: _t('Der Pharao'), need: _t('Rang Pharao'), ok: atRank('Pharao') },
  { id: 'duelgod', name: _t('Duellgott'), need: _t('Rang Duellgott'), ok: atRank('Duellgott') },
  { id: 'eternal', name: _t('Der Ewige'), need: _t('Rang Ewiger Pharao'), ok: atRank('Ewiger Pharao') },
  { id: 'seasoned', name: _t('Kampferprobt'), need: _t('50 Siege'), ok: (p) => p.wins >= 50 },
  { id: 'centurion', name: _t('Zenturio'), need: _t('100 Siege'), ok: (p) => p.wins >= 100 },
  { id: 'regular', name: _t('Stammspieler'), need: _t('50 Spiele'), ok: (p) => p.games >= 50 },
  { id: 'tireless', name: _t('Duellmaschine'), need: _t('1.000 Spiele'), ok: (p) => p.games >= 1000 },
  { id: 'rounds', name: _t('Rundenkönig'), need: _t('1.000 Runden gewonnen'), ok: (p) => p.roundsWon >= 1000 },
  { id: 'archmage', name: _t('Großmagier'), need: _t('200 Zauber eingesetzt'), ok: (p) => p.spellsUsed >= 200 },
  { id: 'trapmaster', name: _t('Meister der Fallen'), need: _t('50 Fallen ausgelöst'), ok: (p) => p.trapsTriggered >= 50 },
  { id: 'guardian', name: _t('Schutzengel'), need: _t('50 Rettungen durch Konterfallen'), ok: (p) => p.counterSaves >= 50 },
  { id: 'perfection', name: _t('Vollendet'), need: _t('100 perfekte Spiele'), ok: (p) => p.perfect >= 100 },
  { id: 'frenzy', name: _t('Siegesrausch'), need: _t('50 Siege in Folge'), ok: (p) => p.bestStreak >= 50 },
  { id: 'thrifty', name: _t('Sparfuchs'), need: _t('50 Runden mit Karten unter 1 € gewonnen'), ok: (p) => p.cheapWins >= 50 },
  { id: 'allrounder', name: _t('Allrounder'), need: _t('je 10 Runden über ATK, DEF, Stufe und Preis gewonnen'), ok: (p) => ['atk', 'def', 'lv', 'price'].every((s) => (p.statWins[s] ?? 0) >= 10) },
  { id: 'tribes', name: _t('Herr aller Völker'), need: _t('mit 10 verschiedenen Typen je 5 Runden gewonnen'), ok: (p) => Object.values(p.raceWins).filter((n) => n >= 5).length >= 10 },
  { id: 'favorite', name: _t('Treuer Partner'), need: _t('eine Karte gewinnt 25 Runden'), ok: (p) => Object.values(p.cardWins).some((n) => n >= 25) },
  { id: 'weeklegend', name: _t('Wochenlegende'), need: _t('50 Wochenmissionen erfüllt'), ok: (p) => p.weekliesDone >= 50 },
  { id: 'champion', name: _t('Arenachampion'), need: _t('Rang Champion'), ok: atRank('Champion') },
  { id: 'king', name: _t('König der Spiele'), need: _t('Rang König der Spiele'), ok: atRank('König der Spiele') },
  { id: 'skydragon', name: _t('Drachenreiter'), need: _t('Rang Himmelsdrache'), ok: atRank('Himmelsdrache') },
  { id: 'keeper', name: _t('Hüter des Millenniums'), need: _t('Rang Millenniums-Hüter'), ok: atRank('Millenniums-Hüter') },
  // Sammler-Titel (aus der Sammlung, siehe collector.js)
  { id: 'archivist', name: _t('Archivar'), need: _t('1.000 verschiedene Karten'), ok: () => collectorStats().distinct >= 1000 },
  { id: 'hoarder', name: _t('Kartenberg'), need: _t('10.000 Karten'), ok: () => collectorStats().cards >= 10000 },
  { id: 'treasurer', name: _t('Schatzmeister'), need: _t('Sammlungswert über 10.000 €'), ok: () => collectorStats().value >= 10000 },
  { id: 'completist', name: _t('Set-Vollender'), need: _t('10 komplette Sets'), ok: () => collectorStats().setsComplete >= 10 },
  { id: 'ghost', name: _t('Geisterjäger'), need: _t('10 Ghost-/Starlight-Karten'), ok: () => collectorStats().prestige >= 10 },
  { id: 'polyglot', name: _t('Polyglott'), need: _t('Karten in 6 Sprachen'), ok: () => collectorStats().langs >= 6 },
  { id: 'firsted', name: _t('Erstauflagen-Baron'), need: _t('250× 1. Auflage'), ok: () => collectorStats().firstEd >= 250 },
  { id: 'packrat', name: _t('Booster-Süchtiger'), need: _t('250 Booster geöffnet'), ok: () => collectorStats().openings >= 250 },
  { id: 'relentless', name: _t('Der Unaufhaltsame'), need: _t('100 Tage am Stück gescannt'), ok: () => collectorStats().streak >= 100 },
  { id: 'curator', name: _t('Kurator'), need: _t('Sammler-Level 30'), ok: () => collectorProgress().level >= 30 },
  { id: 'cardgod', name: _t('Kartengott'), need: _t('Sammler-Level 100'), ok: () => collectorProgress().level >= 100 },
  { id: 'lexicon', name: _t('Wandelndes Lexikon'), need: _t('5.000 verschiedene Karten'), ok: () => collectorStats().distinct >= 5000 },
  { id: 'croesus', name: _t('Krösus'), need: _t('Sammlungswert über 50.000 €'), ok: () => collectorStats().value >= 50000 },
  { id: 'secret', name: _t('Secret-Jäger'), need: _t('50 Secret Rares'), ok: () => collectorStats().secret >= 50 },
  { id: 'sealed', name: _t('Siegelbewahrer'), need: _t('25 versiegelte Produkte'), ok: () => collectorStats().sealed >= 25 },
  { id: 'perfectionist', name: _t('Perfektionist'), need: _t('5 Karten mit Note 10'), ok: () => collectorStats().psa10 >= 5 },
  { id: 'appraiser', name: _t('Gutachter'), need: _t('50 Karten geprüft'), ok: () => collectorStats().checked >= 50 },
  { id: 'explorer', name: _t('Set-Entdecker'), need: _t('Karten aus 50 Sets'), ok: () => collectorStats().setsStarted >= 50 },
  { id: 'determined', name: _t('Zielstrebig'), need: _t('10 Sammelziele erreicht'), ok: () => collectorStats().goals >= 10 },
  { id: 'starter', name: _t('Sammelanfänger'), need: _t('100 Karten gesammelt'), ok: () => collectorStats().cards >= 100 },
  { id: 'collectorsoul', name: _t('Sammlerseele'), need: _t('500 verschiedene Karten'), ok: () => collectorStats().distinct >= 500 },
  { id: 'magnate', name: _t('Kartenmagnat'), need: _t('Sammlungswert über 100.000 €'), ok: () => collectorStats().value >= 100000 },
  { id: 'setmaster', name: _t('Set-Meister'), need: _t('50 komplette Sets'), ok: () => collectorStats().setsComplete >= 50 },
  { id: 'starlight', name: _t('Sternensammler'), need: _t('50 Ghost-/Starlight-Karten'), ok: () => collectorStats().prestige >= 50 },
  { id: 'gradeking', name: _t('Grading-König'), need: _t('25 Karten mit Note 10'), ok: () => collectorStats().psa10 >= 25 },
  { id: 'visionary', name: _t('Visionär'), need: _t('50 Sammelziele erreicht'), ok: () => collectorStats().goals >= 50 },
  { id: 'yearlong', name: _t('Ein Jahr Treue'), need: _t('365 Tage am Stück gescannt'), ok: () => collectorStats().streak >= 365 },
  { id: 'masterappraiser', name: _t('Meistergutachter'), need: _t('250 Karten geprüft'), ok: () => collectorStats().checked >= 250 },
  { id: 'boxbreaker', name: _t('Display-Brecher'), need: _t('1.000 Booster geöffnet'), ok: () => collectorStats().openings >= 1000 },
  { id: 'globetrotter', name: _t('Weltenbummler'), need: _t('Karten aus 150 Sets'), ok: () => collectorStats().setsStarted >= 150 },
  { id: 'emperor', name: _t('Erstauflagen-Kaiser'), need: _t('1.000× 1. Auflage'), ok: () => collectorStats().firstEd >= 1000 },
  { id: 'vault', name: _t('Tresorhüter'), need: _t('100 versiegelte Produkte'), ok: () => collectorStats().sealed >= 100 },
];

/* ---------- Freischaltbares ---------- */

/** @type {Unlock[]} */
export const FRAMES = [
  { id: 'standard', label: _t('Standard'), need: _t('immer verfügbar'), ok: () => true },
  { id: 'holo', label: _t('Glanz'), need: _t('Rang Duellant'), ok: atRank('Duellant') },
  { id: 'ice', label: _t('Eisblau'), need: _t('Rang Veteran'), ok: atRank('Veteran') },
  { id: 'gold', label: _t('Gold'), need: _t('Rang Elite-Duellant'), ok: atRank('Elite-Duellant') },
  { id: 'shadow', label: _t('Schatten'), need: _t('Rang Champion'), ok: atRank('Champion') },
  { id: 'millennium', label: _t('Millennium'), need: _t('Rang Duell-Meister'), ok: atRank('Duell-Meister') },
  { id: 'scales', label: _t('Drachenschuppe'), need: _t('Titel Drachenbändiger'), ok: race('Dragon', 20) },
  { id: 'arcane', label: _t('Arkan'), need: _t('Titel Hexenmeister'), ok: race('Spellcaster', 20) },
  { id: 'royal', label: _t('Königlich'), need: _t('Rang König der Spiele'), ok: atRank('König der Spiele') },
  { id: 'rainbow', label: _t('Regenbogen'), need: _t('Rang Pharao'), ok: atRank('Pharao') },
  { id: 'ember', label: _t('Glut'), need: _t('Titel Feuerteufel'), ok: race('Pyro', 20) },
  { id: 'vines', label: _t('Ranken'), need: _t('Titel Naturgeist'), ok: races(['Plant', 'Insect'], 20) },
  { id: 'storm', label: _t('Gewitter'), need: _t('Titel Sturmbringer'), ok: race('Thunder', 20) },
  { id: 'abyss', label: _t('Tiefsee'), need: _t('Titel Herrscher der Tiefe'), ok: races(['Aqua', 'Fish', 'Sea Serpent'], 20) },
  { id: 'platinum', label: _t('Platin'), need: _t('Rang Großmeister'), ok: atRank('Großmeister') },
  { id: 'cosmic', label: _t('Sternenstaub'), need: _t('Rang Himmelsdrache'), ok: atRank('Himmelsdrache') },
  { id: 'divine', label: _t('Göttlich'), need: _t('Rang Duellgott'), ok: atRank('Duellgott') },
  { id: 'bronze', label: _t('Bronze'), need: _t('erster Sieg'), ok: (p) => p.wins >= 1 },
  { id: 'silver', label: _t('Silber'), need: _t('10 Siege'), ok: (p) => p.wins >= 10 },
  { id: 'emerald', label: _t('Smaragd'), need: _t('25 Siege'), ok: (p) => p.wins >= 25 },
  { id: 'ruby', label: _t('Rubin'), need: _t('50 Siege'), ok: (p) => p.wins >= 50 },
  { id: 'sapphire', label: _t('Saphir'), need: _t('100 Siege'), ok: (p) => p.wins >= 100 },
  { id: 'frost', label: _t('Frost'), need: _t('10 Missionen erfüllt'), ok: (p) => p.missionsDone >= 10 },
  { id: 'heavenly', label: _t('Himmelslicht'), need: _t('Titel Himmelsbote'), ok: race('Fairy', 20) },
  { id: 'bones', label: _t('Knochenrand'), need: _t('Titel Totenbeschwörer'), ok: race('Zombie', 20) },
  { id: 'hellfire', label: _t('Höllenfeuer'), need: _t('Titel Herr der Unterwelt'), ok: race('Fiend', 20) },
  { id: 'shieldwall', label: _t('Schildwall'), need: _t('Titel Kriegsherr'), ok: race('Warrior', 20) },
  { id: 'claws', label: _t('Krallen'), need: _t('Titel Bestienzähmer'), ok: races(['Beast', 'Beast-Warrior', 'Winged Beast'], 20) },
  { id: 'granite', label: _t('Granit'), need: _t('Titel Felsenfest'), ok: race('Rock', 20) },
  { id: 'amber', label: _t('Bernstein'), need: _t('Titel Urzeitjäger'), ok: races(['Dinosaur', 'Reptile'], 20) },
  { id: 'psi', label: _t('Psi-Welle'), need: _t('Titel Gedankenleser'), ok: races(['Psychic', 'Cyberse'], 20) },
  { id: 'neon', label: _t('Neon'), need: _t('25 Spiele'), ok: (p) => p.games >= 25 },
  { id: 'prism', label: _t('Prisma'), need: _t('5 perfekte Spiele'), ok: (p) => p.perfect >= 5 },
  { id: 'highvolt', label: _t('Hochspannung'), need: _t('50 Runden über die ATK gewonnen'), ok: stat('atk', 50) },
  { id: 'bulwark', label: _t('Bollwerk'), need: _t('30 Runden über die DEF gewonnen'), ok: stat('def', 30) },
  { id: 'starsign', label: _t('Sternbild'), need: _t('30 Runden über die Stufe gewonnen'), ok: stat('lv', 30) },
  { id: 'goldcoin', label: _t('Goldmünze'), need: _t('30 Runden über den Preis gewonnen'), ok: stat('price', 30) },
  { id: 'thorns', label: _t('Dornen'), need: _t('10 Fallen ausgelöst'), ok: (p) => p.trapsTriggered >= 10 },
  { id: 'counter', label: _t('Konter'), need: _t('10 Rettungen durch Konterfallen'), ok: (p) => p.counterSaves >= 10 },
  { id: 'sakura', label: _t('Kirschblüte'), need: _t('20 Missionen erfüllt'), ok: (p) => p.missionsDone >= 20 },
  { id: 'bubbles', label: _t('Seifenblasen'), need: _t('5 Wochenmissionen erfüllt'), ok: (p) => p.weekliesDone >= 5 },
  { id: 'aurora', label: _t('Polarlicht'), need: _t('25 Wochenmissionen erfüllt'), ok: (p) => p.weekliesDone >= 25 },
  { id: 'magma', label: _t('Magma'), need: _t('15 Siege in Folge'), ok: (p) => p.bestStreak >= 15 },
  { id: 'sunwreath', label: _t('Sonnenkranz'), need: _t('Rang Legende'), ok: atRank('Legende') },
  { id: 'eclipse', label: _t('Finsternis'), need: _t('Rang Ewiger Pharao'), ok: atRank('Ewiger Pharao') },
  { id: 'skyrider', label: _t('Drachenreiter'), need: _t('Rang Himmelsdrache'), ok: atRank('Himmelsdrache') },
  { id: 'eye', label: _t('Millenniumsauge'), need: _t('Rang Millenniums-Hüter'), ok: atRank('Millenniums-Hüter') },
  { id: 'crown', label: _t('Krone'), need: _t('500 Siege'), ok: (p) => p.wins >= 500 },
];
/** @type {Unlock[]} */
export const BACKS = [
  { id: 'standard', label: _t('Standard'), need: _t('immer verfügbar'), ok: () => true },
  { id: 'dragon', label: _t('Drachenschuppen'), need: _t('erster Sieg'), ok: (p) => p.wins >= 1 },
  { id: 'stars', label: _t('Sternenhimmel'), need: _t('10 Siege'), ok: (p) => p.wins >= 10 },
  { id: 'eye', label: _t('Millenniums-Auge'), need: _t('perfektes Spiel'), ok: (p) => p.perfect >= 1 },
  { id: 'flame', label: _t('Flammen'), need: _t('5 Siege in Folge'), ok: (p) => p.bestStreak >= 5 },
  { id: 'ocean', label: _t('Tiefsee'), need: _t('erste Wochenmission'), ok: (p) => p.weekliesDone >= 1 },
  { id: 'stack', label: _t('Kartenstapel'), need: _t('100 Spiele'), ok: (p) => p.games >= 100 },
  { id: 'void', label: _t('Leere'), need: _t('Rang Großmeister'), ok: atRank('Großmeister') },
  { id: 'sun', label: _t('Sonnenscheibe'), need: _t('Rang Pharao'), ok: atRank('Pharao') },
  { id: 'thunder', label: _t('Gewitterwolken'), need: _t('25 Siege'), ok: (p) => p.wins >= 25 },
  { id: 'gears', label: _t('Zahnwerk'), need: _t('Titel Maschinist'), ok: race('Machine', 20) },
  { id: 'runes', label: _t('Runenkreis'), need: _t('Titel Zauberkundiger'), ok: (p) => p.spellsUsed >= 50 },
  { id: 'circuit', label: _t('Schaltkreis'), need: _t('Titel Gedankenleser'), ok: races(['Psychic', 'Cyberse'], 20) },
  { id: 'crystal', label: _t('Kristallgitter'), need: _t('10 perfekte Spiele'), ok: (p) => p.perfect >= 10 },
  { id: 'lotus', label: _t('Lotusblüte'), need: _t('50 Missionen erfüllt'), ok: (p) => p.missionsDone >= 50 },
  { id: 'checker', label: _t('Schachbrett'), need: _t('25 Spiele'), ok: (p) => p.games >= 25 },
  { id: 'tartan', label: _t('Schottenkaro'), need: _t('50 Spiele'), ok: (p) => p.games >= 50 },
  { id: 'honey', label: _t('Honigwaben'), need: _t('15 Missionen erfüllt'), ok: (p) => p.missionsDone >= 15 },
  { id: 'seigaiha', label: _t('Seigaiha'), need: _t('10 Wochenmissionen erfüllt'), ok: (p) => p.weekliesDone >= 10 },
  { id: 'sunburst', label: _t('Sonnenstrahlen'), need: _t('Rang Lehrling'), ok: atRank('Lehrling') },
  { id: 'vortex', label: _t('Wirbel'), need: _t('Rang Duellant'), ok: atRank('Duellant') },
  { id: 'galaxy', label: _t('Galaxie'), need: _t('Rang Champion'), ok: atRank('Champion') },
  { id: 'snow', label: _t('Schneegestöber'), need: _t('Rang Veteran'), ok: atRank('Veteran') },
  { id: 'embers', label: _t('Glutnest'), need: _t('Titel Feuerteufel'), ok: race('Pyro', 20) },
  { id: 'bubbles', label: _t('Lagune'), need: _t('Titel Herrscher der Tiefe'), ok: races(['Aqua', 'Fish', 'Sea Serpent'], 20) },
  { id: 'sakura', label: _t('Kirschblüten'), need: _t('Titel Naturgeist'), ok: races(['Plant', 'Insect'], 20) },
  { id: 'aurora', label: _t('Polarlicht'), need: _t('25 Wochenmissionen erfüllt'), ok: (p) => p.weekliesDone >= 25 },
  { id: 'neon', label: _t('Neonraster'), need: _t('200 Spiele'), ok: (p) => p.games >= 200 },
  { id: 'prism', label: _t('Prisma'), need: _t('5 perfekte Spiele'), ok: (p) => p.perfect >= 5 },
  { id: 'glyphs', label: _t('Glyphenstein'), need: _t('200 Zauber eingesetzt'), ok: (p) => p.spellsUsed >= 200 },
  { id: 'dragoneye', label: _t('Drachenauge'), need: _t('Titel Drachenbändiger'), ok: race('Dragon', 20) },
  { id: 'moon', label: _t('Vollmond'), need: _t('Titel Totenbeschwörer'), ok: race('Zombie', 20) },
  { id: 'eclipse', label: _t('Finsternis'), need: _t('Rang Ewiger Pharao'), ok: atRank('Ewiger Pharao') },
  { id: 'compass', label: _t('Kompassrose'), need: _t('30 Runden über die Stufe gewonnen'), ok: stat('lv', 30) },
  { id: 'clock', label: _t('Uhrwerk'), need: _t('1.000 Spiele'), ok: (p) => p.games >= 1000 },
  { id: 'fan', label: _t('Kartenfächer'), need: _t('30 Runden über den Preis gewonnen'), ok: stat('price', 30) },
  { id: 'scales', label: _t('Goldschuppen'), need: _t('Rang Elite-Duellant'), ok: atRank('Elite-Duellant') },
  { id: 'leopard', label: _t('Leopard'), need: _t('Titel Bestienzähmer'), ok: races(['Beast', 'Beast-Warrior', 'Winged Beast'], 20) },
  { id: 'stained', label: _t('Buntglas'), need: _t('Titel Himmelsbote'), ok: race('Fairy', 20) },
  { id: 'harlequin', label: _t('Harlekin'), need: _t('3 Unentschieden'), ok: (p) => p.draws >= 3 },
  { id: 'dungeon', label: _t('Kerker'), need: _t('50 Fallen ausgelöst'), ok: (p) => p.trapsTriggered >= 50 },
  { id: 'cyclone', label: _t('Wirbelsturm'), need: _t('Titel Sturmbringer'), ok: race('Thunder', 20) },
  { id: 'heart', label: _t('Herzschlag'), need: _t('10 Rettungen durch Konterfallen'), ok: (p) => p.counterSaves >= 10 },
  { id: 'rainbow', label: _t('Regenbogen'), need: _t('Rang Pharao'), ok: atRank('Pharao') },
  { id: 'cartouche', label: _t('Kartusche'), need: _t('Rang König der Spiele'), ok: atRank('König der Spiele') },
  { id: 'blackhole', label: _t('Schwarzes Loch'), need: _t('Rang Millenniums-Hüter'), ok: atRank('Millenniums-Hüter') },
];
/** @type {Unlock[]} */
const FIELDS = [
  { id: 'standard', label: _t('Standard'), need: _t('immer verfügbar'), ok: () => true },
  { id: 'forest', label: _t('Wald'), need: _t('5 Missionen erfüllt'), ok: (p) => p.missionsDone >= 5 },
  { id: 'night', label: _t('Sternennacht'), need: _t('15 Missionen erfüllt'), ok: (p) => p.missionsDone >= 15 },
  { id: 'volcano', label: _t('Vulkan'), need: _t('30 Missionen erfüllt'), ok: (p) => p.missionsDone >= 30 },
  { id: 'shadows', label: _t('Reich der Schatten'), need: _t('Titel Fallensteller'), ok: (p) => p.trapsTriggered >= 10 },
  { id: 'temple', label: _t('Tempel'), need: _t('60 Missionen erfüllt'), ok: (p) => p.missionsDone >= 60 },
  { id: 'desert', label: _t('Wüste'), need: _t('45 Missionen erfüllt'), ok: (p) => p.missionsDone >= 45 },
  { id: 'glacier', label: _t('Gletscher'), need: _t('90 Missionen erfüllt'), ok: (p) => p.missionsDone >= 90 },
  { id: 'seabed', label: _t('Meeresgrund'), need: _t('Titel Wochenheld'), ok: (p) => p.weekliesDone >= 10 },
  { id: 'sky', label: _t('Wolkenreich'), need: _t('Titel Himmelsbote'), ok: race('Fairy', 20) },
  { id: 'cyber', label: _t('Cyberraum'), need: _t('200 Spiele'), ok: (p) => p.games >= 200 },
  { id: 'throne', label: _t('Thronsaal'), need: _t('Rang Millenniums-Hüter'), ok: atRank('Millenniums-Hüter') },
  { id: 'meadow', label: _t('Blumenwiese'), need: _t('10 Missionen erfüllt'), ok: (p) => p.missionsDone >= 10 },
  { id: 'beach', label: _t('Strand bei Nacht'), need: _t('20 Missionen erfüllt'), ok: (p) => p.missionsDone >= 20 },
  { id: 'jungle', label: _t('Dschungel'), need: _t('75 Missionen erfüllt'), ok: (p) => p.missionsDone >= 75 },
  { id: 'canyon', label: _t('Schlucht'), need: _t('120 Missionen erfüllt'), ok: (p) => p.missionsDone >= 120 },
  { id: 'swamp', label: _t('Sumpf'), need: _t('Titel Totenbeschwörer'), ok: race('Zombie', 20) },
  { id: 'graveyard', label: _t('Friedhof'), need: _t('3 Unentschieden'), ok: (p) => p.draws >= 3 },
  { id: 'colosseum', label: _t('Kolosseum'), need: _t('Titel Kriegsherr'), ok: race('Warrior', 20) },
  { id: 'dojo', label: _t('Dojo'), need: _t('50 Siege'), ok: (p) => p.wins >= 50 },
  { id: 'library', label: _t('Zauberbibliothek'), need: _t('Titel Hexenmeister'), ok: race('Spellcaster', 20) },
  { id: 'lab', label: _t('Labor'), need: _t('Titel Maschinist'), ok: race('Machine', 20) },
  { id: 'dragonlair', label: _t('Drachenhort'), need: _t('Titel Drachenbändiger'), ok: race('Dragon', 20) },
  { id: 'underworld', label: _t('Unterwelt'), need: _t('Titel Herr der Unterwelt'), ok: race('Fiend', 20) },
  { id: 'heaven', label: _t('Himmelstor'), need: _t('Rang Legende'), ok: atRank('Legende') },
  { id: 'zengarden', label: _t('Zen-Garten'), need: _t('5 perfekte Spiele'), ok: (p) => p.perfect >= 5 },
  { id: 'polarnight', label: _t('Polarnacht'), need: _t('Rang Veteran'), ok: atRank('Veteran') },
  { id: 'nebula', label: _t('Nebelwelt'), need: _t('Rang Champion'), ok: atRank('Champion') },
  { id: 'space', label: _t('Weltall'), need: _t('Rang Großmeister'), ok: atRank('Großmeister') },
  { id: 'moon', label: _t('Mondlandschaft'), need: _t('300 Spiele'), ok: (p) => p.games >= 300 },
  { id: 'sunset', label: _t('Sonnenuntergang'), need: _t('10 Siege in Folge'), ok: (p) => p.bestStreak >= 10 },
  { id: 'stormplain', label: _t('Sturmebene'), need: _t('Titel Sturmbringer'), ok: race('Thunder', 20) },
  { id: 'reef', label: _t('Korallenriff'), need: _t('Titel Herrscher der Tiefe'), ok: races(['Aqua', 'Fish', 'Sea Serpent'], 20) },
  { id: 'crystalmine', label: _t('Kristallmine'), need: _t('Titel Felsenfest'), ok: race('Rock', 20) },
  { id: 'lavalake', label: _t('Lavasee'), need: _t('Titel Feuerteufel'), ok: race('Pyro', 20) },
  { id: 'ruins', label: _t('Ruinen'), need: _t('Titel Urzeitjäger'), ok: races(['Dinosaur', 'Reptile'], 20) },
  { id: 'datastream', label: _t('Datenstrom'), need: _t('Titel Gedankenleser'), ok: races(['Psychic', 'Cyberse'], 20) },
  { id: 'casino', label: _t('Spielsalon'), need: _t('30 Runden über den Preis gewonnen'), ok: stat('price', 30) },
  { id: 'chessboard', label: _t('Schachfeld'), need: _t('30 Runden über die Stufe gewonnen'), ok: stat('lv', 30) },
  { id: 'fortress', label: _t('Festung'), need: _t('30 Runden über die DEF gewonnen'), ok: stat('def', 30) },
  { id: 'battlefield', label: _t('Schlachtfeld'), need: _t('50 Runden über die ATK gewonnen'), ok: stat('atk', 50) },
  { id: 'market', label: _t('Marktplatz'), need: _t('10 Runden mit Karten unter 1 € gewonnen'), ok: (p) => p.cheapWins >= 10 },
  { id: 'rainbow', label: _t('Regenbogenbrücke'), need: _t('Rang Pharao'), ok: atRank('Pharao') },
  { id: 'eclipse', label: _t('Sonnenfinsternis'), need: _t('Rang Ewiger Pharao'), ok: atRank('Ewiger Pharao') },
];

// Spiel-Belohnungen stehen in der Liste vorn – egal, wer sich vorher eingetragen hat
UNLOCK_GROUPS.unshift(...[
  { key: 'title', label: _t('Titel'), plural: _t('Titel'), list: TITLES.map((t) => ({ ...t, label: t.name })) },
  { key: 'frame', label: _t('Kartenrahmen'), plural: _t('Kartenrahmen'), list: FRAMES },
  { key: 'back', label: _t('Rückseite'), plural: _t('Rückseiten'), list: BACKS },
  { key: 'field', label: _t('Spielfeld'), plural: _t('Spielfelder'), list: FIELDS },
]);

export function cosmetics(profile = getProfile()) {
  const raw = load(PROFILE_KEY, {}) ?? {};
  /** @param {{ id: string, ok: (p: Profile) => boolean }[]} list @param {string} id */
  const pick = (list, id) => (list.find((x) => x.id === id && available(x, profile)) ?? list[0]).id;
  return { frame: pick(FRAMES, raw.frame), back: pick(BACKS, raw.back), field: pick(FIELDS, raw.field), title: pick(TITLES, raw.title) };
}

export function titleName(profile = getProfile()) {
  const id = cosmetics(profile).title;
  return id === 'none' ? '' : TITLES.find((t) => t.id === id)?.name ?? '';
}

/** @param {string} kind  frame, back, field oder title @param {string} id */
function setCosmetic(kind, id) {
  const raw = load(PROFILE_KEY, {}) ?? {};
  raw[kind] = id;
  save(PROFILE_KEY, raw);
  Events.emit('looks:changed');
  if (kind === 'title') renderGameProfile();
}

/**
 * @param {HTMLSelectElement} select
 * @param {{ id: string, need: string, ok: (p: Profile) => boolean, label?: string, name?: string }[]} list
 * @param {string} current
 * @param {Profile} profile
 */
export function fillCosmeticSelect(select, list, current, profile) {
  select.replaceChildren();
  list.forEach((item) => {
    const unlocked = available(item, profile);
    const name = item.label ?? item.name ?? '';
    const option = el('option', unlocked ? name : `${name} – ${item.need}`, { value: item.id });
    option.disabled = !unlocked;
    select.append(option);
  });
  select.value = current;
}

// Alles, was gerade freigeschaltet ist (zum Vergleich vorher/nachher)
/** @param {Profile} profile */
function unlockedSet(profile) {
  /** @type {Set<string>} */
  const out = new Set();
  UNLOCK_GROUPS.forEach((g) => g.list.forEach((item) => { if (item.ok(profile) && item.id !== 'standard' && item.id !== 'none') out.add(`${g.label}: ${item.label}`); }));
  return out;
}

/* ---------- Abzeichen ---------- */

// Orden aus dem Kartenspiel; key = Ordensdesign in medals.js
export function gameBadges(profile = getProfile()) {
  /** @type {[string, string, string, boolean][]} */
  const badges = [
    ['win1', '⚔️', _t('Erster Sieg'), profile.wins >= 1],
    ['win10', '🏅', _t('10 Siege'), profile.wins >= 10],
    ['win50', '🎖️', _t('50 Siege'), profile.wins >= 50],
    ['win100', '🏆', _t('100 Siege'), profile.wins >= 100],
    ['win250', '🗡️', _t('250 Siege'), profile.wins >= 250],
    ['perfect', '💯', _t('Perfektes Spiel'), profile.perfect >= 1],
    ['perfect10', '💎', _t('10 perfekte Spiele'), profile.perfect >= 10],
    ['counter', '🪤', _t('Rettung durch Konterfalle'), profile.counterSaves >= 1],
    ['counter10', '🛟', _t('10 Rettungen durch Konterfallen'), profile.counterSaves >= 10],
    ['draw', '⚖️', _t('Erstes Unentschieden'), profile.draws >= 1],
    ['cheap', '🪙', _t('Runde mit Karte unter 1 € gewonnen'), profile.cheapWin || profile.cheapWins > 0],
    ['streak5', '🔥', _t('5 Siege in Folge'), profile.bestStreak >= 5],
    ['streak10', '☄️', _t('10 Siege in Folge'), profile.bestStreak >= 10],
    ['streak25', '🌋', _t('25 Siege in Folge'), profile.bestStreak >= 25],
    ['ace', '🃏', _t('Ass gekürt'), Boolean(aceEntryId(profile))],
    ['missions10', '🎯', _t('10 Missionen erfüllt'), profile.missionsDone >= 10],
    ['missions50', '🗺️', _t('50 Missionen erfüllt'), profile.missionsDone >= 50],
    ['weekly', '📅', _t('Wochenmission erfüllt'), profile.weekliesDone >= 1],
    ['titles5', '🏷️', _t('5 Titel gesammelt'), TITLES.filter((t) => t.id !== 'none' && t.ok(profile)).length >= 5],
    ['king', '👑', _t('König der Spiele'), atRank('König der Spiele')(profile)],
    ['legend', '🌟', _t('Legende'), atRank('Legende')(profile)],
    ['pharaoh', '☥', _t('Pharao'), atRank('Pharao')(profile)],
  ];
  return badges.map(([key, icon, label, done]) => ({ key, icon, label, done }));
}

/* ---------- Auswertung einer Partie ---------- */

/** @param {GameStats} stats @param {string} outcome  win, loss oder draw @param {number} difficulty */
export function awardGame(stats, outcome, difficulty) {
  const profile = getProfile();
  const beforeRank = rankIndex(profile.xp);
  const beforeBadges = new Set(gameBadges(profile).filter((b) => b.done).map((b) => b.key));
  const beforeUnlocks = unlockedSet(profile);

  let xp = stats.roundsWon * 10 + stats.closeWins * 5 + stats.counterSaves * 20;
  const parts = [_t('{0} gewonnen', pl(stats.roundsWon, 'Runde', 'Runden'))];
  profile.games++;
  xp += outcomeXp(profile, stats, outcome, parts);
  const mult = DIFFICULTY[difficulty]?.xpMult ?? 1;
  xp = Math.round(xp * mult);
  if (mult !== 1) parts.push(_t('Gegner {0} ×{1}', DIFFICULTY[difficulty].label, String(mult).replace('.', ',')));
  countForTitles(profile, stats);

  // Missionen
  const missions = progressMissions({ stats, outcome, difficulty, dailyDone: 0 }, profile);
  missions.forEach((m) => {
    xp += m.xp;
    parts.push(`${_t(m.kind)} +${m.xp}`);
  });

  profile.xp += xp;
  saveProfile(profile);

  const afterRank = rankIndex(profile.xp);
  const newBadges = gameBadges(profile).filter((b) => b.done && !beforeBadges.has(b.key));
  const newUnlocks = [...unlockedSet(profile)].filter((u) => !beforeUnlocks.has(u));
  const unlockedLevels = DIFFICULTY.filter((d) => d.minRank > beforeRank && d.minRank <= afterRank);
  const mvp = Object.entries(stats.cardWins).sort((a, b) => b[1] - a[1])[0] ?? null;
  return {
    xp, parts, profile, missions,
    rankUp: afterRank > beforeRank ? RANKS[afterRank] : null,
    unlocked: unlockedLevels.at(-1) ?? null,
    newBadges, newUnlocks, mvp,
  };
}

// Punkte für Sieg (mit Bonus für perfekte Partie und Serie), Unentschieden oder Niederlage
/** @param {Profile} profile @param {GameStats} stats @param {string} outcome @param {string[]} parts  Aufschlüsselung, wird ergänzt */
function outcomeXp(profile, stats, outcome, parts) {
  if (outcome === 'draw') {
    profile.draws++;
    return 40;
  }
  if (outcome !== 'win') {
    profile.losses++;
    profile.streak = 0;
    return 20;
  }
  profile.wins++;
  profile.streak++;
  profile.bestStreak = Math.max(profile.bestStreak, profile.streak);
  let xp = 100;
  parts.push(_t('Sieg +100'));
  if (stats.roundsLost === 0) {
    xp += 100;
    profile.perfect++;
    parts.push(_t('perfekt +100'));
  }
  if (profile.streak > 1) {
    const bonus = 25 * Math.min(profile.streak - 1, 4);
    xp += bonus;
    parts.push(_t('Serie {0} +{1}', profile.streak, bonus));
  }
  return xp;
}

// Zähler, an denen Titel und Ass-Karten hängen
/** @param {Profile} profile @param {GameStats} stats */
function countForTitles(profile, stats) {
  profile.roundsWon += stats.roundsWon;
  profile.counterSaves += stats.counterSaves;
  profile.spellsUsed += stats.spellsUsed;
  profile.trapsTriggered += stats.trapsTriggered;
  profile.cheapWins += stats.cheapWins;
  if (stats.cheapWins) profile.cheapWin = true;
  /** @param {Record<string, number>} target @param {Record<string, number>} source */
  const add = (target, source) => Object.entries(source).forEach(([k, n]) => { if (n) target[k] = (target[k] ?? 0) + n; });
  add(profile.cardWins, stats.cardWins);
  add(profile.raceWins, stats.byRace);
  add(profile.statWins, stats.byStat);
}

/* ---------- Anzeige ---------- */

export function rankBlock(profile = getProfile()) {
  const p = rankProgress(profile.xp);
  const box = el('div', null, { class: 'rank-block' });
  const head = el('div', null, { class: 'rank-head' });
  head.append(medalBadge(rankDesign(p.index), p.rank.icon, 'rank-icon medal-mini'), el('strong', p.rank.name));
  const title = titleName(profile);
  if (title) head.append(el('em', `„${title}“`, { class: 'rank-title' }));
  const bar = el('div', null, { class: 'progress' });
  const fill = el('span');
  fill.style.width = `${p.pct}%`;
  bar.append(fill);
  box.append(head, bar, el('small', p.text));
  if (profile.games) {
    box.append(el('small', `${pl(profile.games, 'Spiel', 'Spiele')} · ${pl(profile.wins, 'Sieg', 'Siege')} · ${pl(profile.losses, 'Niederlage', 'Niederlagen')}${profile.streak > 1 ? _t(' · Serie {0}', profile.streak) : ''}`));
  }
  return box;
}

/** @param {Profile} profile */
function renderUnlockOverview(profile) {
  if (!els.gameUnlocks) return;
  const total = UNLOCK_GROUPS.reduce((s, g) => s + g.list.length, 0);
  const have = UNLOCK_GROUPS.reduce((s, g) => s + g.list.filter((i) => i.ok(profile)).length, 0);
  setIconText(els.gameUnlocksSummary, 'trophy', _t('Alle Belohnungen ({0}/{1})', have, total));
  els.gameUnlocksBody.replaceChildren();
  const toggle = el('label', null, { class: 'series-toggle unlock-test' });
  const box = el('input', null, { type: 'checkbox', id: 'unlockAllToggle' });
  box.checked = unlockAllOn();
  toggle.append(box, el('span', _t('Testmodus: alles freischalten – zum Ansehen und Ausprobieren. Dein echter Fortschritt bleibt, Partien im Testmodus geben keine Punkte.')));
  els.gameUnlocksBody.append(toggle, previewGallery());
  UNLOCK_GROUPS.forEach((g) => {
    els.gameUnlocksBody.append(el('h4', g.plural ?? g.label));
    if (g.key === 'title') {
      // Titel als Orden
      els.gameUnlocksBody.append(medalList(TITLES.filter((t) => t.id !== 'none').map((t) => ({
        key: `t:${t.id}`, icon: MEDAL_DESIGNS[`t:${t.id}`]?.icon ?? '🏷️', label: t.name, need: t.need, done: t.ok(profile),
      }))));
      return;
    }
    const ul = el('ul', null, { class: 'unlock-list' });
    g.list.forEach((item) => {
      const ok = item.ok(profile);
      const li = el('li', null, { class: ok ? 'ok' : '' });
      li.append(ok ? el('span', `✓ ${item.label}`) : withIcon(el('span', item.label), 'lock'), el('small', item.need));
      ul.append(li);
    });
    els.gameUnlocksBody.append(ul);
  });
  els.gameUnlocksBody.append(el('h4', _t('Ränge')), medalList(RANKS.map((r, i) => ({
    key: `rank:${i}`, design: rankDesign(i), icon: r.icon, label: r.name, need: _t('{0} Punkte', r.xp), done: profile.xp >= r.xp,
  }))));
}

// Weitere Vorschau-Abschnitte anderer Bereiche (z. B. Hüllen und Einbände aus sleeves.js)
/** @typedef {{ id: string, label: string }} Look */
/** @type {[string, Look[], (item: any) => HTMLElement][]} */
const extraPreviews = [];
/** @param {string} title @param {Look[]} list @param {(item: any) => HTMLElement} render */
export function addRewardPreview(title, list, render) {
  extraPreviews.push([title, list, render]);
}

// Über 200 Vorschauen, die meisten animiert: nur die sichtbaren laufen (spart Akku, ruckelt nicht)
/** @type {IntersectionObserver | null} */
let previewObserver = null;
/** @param {HTMLElement} wrap */
function pauseOffscreen(wrap) {
  if (!('IntersectionObserver' in window)) return;
  previewObserver?.disconnect(); // die Galerie wird bei jedem Öffnen neu gebaut
  previewObserver = new IntersectionObserver((items) => {
    items.forEach((item) => item.target.classList.toggle('offscreen', !item.isIntersecting));
  }, { rootMargin: '200px 0px' });
  wrap.querySelectorAll('figure').forEach((fig) => previewObserver?.observe(fig));
}

function previewGallery() {
  const wrap = el('div', null, { class: 'preview-gallery' });
  /** @param {string} title @param {Look[]} items @param {(item: any) => HTMLElement} make */
  const section = (title, items, make) => {
    wrap.append(el('h4', title));
    const grid = el('div', null, { class: 'preview-grid' });
    items.forEach((item) => {
      const fig = el('figure');
      fig.append(make(item), el('figcaption', item.label));
      grid.append(fig);
    });
    wrap.append(grid);
  };
  section(_t('Kartenrahmen'), FRAMES, (f) => {
    const card = el('div', null, { class: `gcard monster attr-dark frame-${f.id}` });
    card.append(el('div', null, { class: 'gcard-body' }));
    return card;
  });
  section(_t('Rückseiten'), BACKS, (b) => {
    const card = el('div', null, { class: `gcard back back-${b.id}` });
    card.append(el('span', '?', { class: 'gcard-back' }));
    return card;
  });
  section(_t('Spielfelder'), FIELDS, (f) => el('div', null, { class: `field-swatch field-${f.id}` }));
  extraPreviews.forEach(([title, list, render]) => section(title, list, render));
  pauseOffscreen(wrap);
  return wrap;
}

export function renderGameProfile() {
  if (!els.gameProfile) return;
  const profile = getProfile();
  els.gameProfile.replaceChildren(rankBlock(profile));
  renderMissions();
  const look = cosmetics(profile);
  fillCosmeticSelect(els.gameTitleSelect, TITLES, look.title, profile);
  fillCosmeticSelect(els.gameFrame, FRAMES, look.frame, profile);
  fillCosmeticSelect(els.gameBack, BACKS, look.back, profile);
  fillCosmeticSelect(els.gameField, FIELDS, look.field, profile);
  const rank = rankIndex(profile.xp);
  els.gameDifficulty.replaceChildren();
  DIFFICULTY.forEach((d, i) => {
    const open = unlockAllOn() || rank >= d.minRank;
    const option = el('option', open ? _t('{0} (Punkte ×{1})', d.label, String(d.xpMult).replace('.', ',')) : _t('{0} – ab {1}', d.label, RANKS[d.minRank].name), { value: String(i) });
    option.disabled = !open;
    els.gameDifficulty.append(option);
  });
  els.gameDifficulty.value = String(maxDifficulty(profile, profile.difficulty));
  renderUnlockOverview(profile);
}

/** @param {Profile} profile @param {number} wanted */
function maxDifficulty(profile, wanted) {
  const rank = rankIndex(profile.xp);
  let d = Math.min(wanted, DIFFICULTY.length - 1);
  while (!unlockAllOn() && d > 0 && DIFFICULTY[d].minRank > rank) d--;
  return d;
}

export function selectedDifficulty() {
  const profile = getProfile();
  const d = maxDifficulty(profile, Number.parseInt(els.gameDifficulty.value, 10) || 0);
  if (profile.difficulty !== d) saveProfile({ difficulty: d });
  return d;
}

export function initRewards() {
  renderGameProfile();
  els.gameUnlocksBody.addEventListener('change', (event) => {
    if (/** @type {HTMLInputElement} */ (event.target).id !== 'unlockAllToggle') return;
    save(UNLOCK_ALL_KEY, /** @type {HTMLInputElement} */ (event.target).checked);
    renderGameProfile();
    Events.emit('looks:changed');
    showToast(/** @type {HTMLInputElement} */ (event.target).checked ? _t('Testmodus an: alle Belohnungen auswählbar.') : _t('Testmodus aus: wieder dein echter Stand.'));
  });
  /** @type {[string, HTMLSelectElement][]} */ ([['title', els.gameTitleSelect], ['frame', els.gameFrame], ['back', els.gameBack], ['field', els.gameField]]).forEach(([kind, select]) => {
    select.addEventListener('change', () => setCosmetic(kind, select.value));
  });
}
