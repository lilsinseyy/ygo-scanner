// Gemeinsame Typen für die JSDoc-Angaben im Code. Global, also ohne import nutzbar.

/** Karte aus der YGOPRODeck-Datenbank (nur die Felder, die die App nutzt) */
interface ApiCard {
  id: number;
  name: string;
  type?: string;
  frameType?: string;
  desc?: string;
  atk?: number;
  def?: number;
  level?: number;
  linkval?: number;
  race?: string;
  attribute?: string;
  archetype?: string;
  card_sets?: ApiCardSet[];
  card_images?: { id: number }[]; // alle Artworks, das erste ist das Standard-Artwork
  card_prices?: { cardmarket_price?: string; tcgplayer_price?: string }[];
  banlist_info?: { ban_tcg?: string };
  misc_info?: { views?: number }[];
}

/** Ein Druck der Karte in einem Set */
interface ApiCardSet {
  set_name: string;
  set_code: string;
  set_rarity: string;
  set_price?: string;
}

/** Wie sicher ein Preis ist: '' passt zur Ausgabe, 'estimate' hochgerechnet (≈), 'min' nur Untergrenze (ab) */
type PriceKind = '' | 'estimate' | 'min';

type CollectionEntry = import('../js/collection.js').CollectionEntry;
type Deck = import('../js/decks-data.js').Deck;
type DeckCard = import('../js/decks-data.js').DeckCard;
type DeckPart = import('../js/decks-data.js').DeckPart;
type SetCode = import('../js/cardtext.js').SetCode;

type Profile = ReturnType<typeof import('../js/profile.js').getProfile>;

/** Eine freischaltbare Belohnung (Titel, Rahmen, Hülle …) */
interface Unlock {
  id: string;
  label: string;
  need: string;
  ok: (profile: Profile) => boolean;
  free?: boolean;
}

/** Gruppe von Belohnungen für „Alle Belohnungen“ */
interface UnlockGroup {
  key: string;
  label: string;
  plural: string;
  list: Unlock[];
  where?: string;
}

/** Ereignisse (js/events.js) und was sie mitliefern */
interface AppEvents {
  /** Sammlung gespeichert */
  'collection:changed': undefined;
  /** Sammlungsliste neu gefiltert/gezeichnet */
  'collection:shown': undefined;
  /** Karte hinzugefügt (Scan, Eingabe, Ordnerseite) */
  'card:added': { entry: CollectionEntry; qty: number };
  /** Karte erkannt */
  'scan:recognized': { name: string };
  /** Decks importiert */
  'decks:changed': undefined;
  /** Kartenspiel: Spielstand geändert → neu zeichnen */
  'game:changed': undefined;
  /** Duell vorbei; ein Turnier setzt recorded */
  'duel:lost': { match?: { round: number; match: number }; loser: number; recorded: boolean };
  'goals:changed': undefined;
  'missions:changed': undefined;
  'openings:changed': undefined;
  'unlocks:changed': undefined;
  /** Aussehen geändert (Rahmen, Hülle, Kartenbild, Testmodus) → Ordner neu zeichnen */
  'looks:changed': undefined;
  /** Ordner zu- oder aufgeklappt → Blättern sperren bzw. freigeben */
  'binder:lid': { closed: boolean };
  /** neue Bannliste geladen */
  'banlist:changed': { before: Record<string, { name: string; status: string }>; after: Record<string, { name: string; status: string }>; dbDate: string | null };
  /** Bereich im Menü gewechselt */
  'tab:shown': { tab: string };
  /** Unteransicht (Handel/Spielen) oder Einstellungen geöffnet */
  'view:shown': { view: string };
}

/** Alles, was sich auf ein Canvas zeichnen lässt und eine Größe hat */
type Picture = HTMLImageElement | HTMLCanvasElement | HTMLVideoElement | ImageBitmap;

/** Punkt [x, y]; Ecken einer Karte sind vier davon (oben links, oben rechts, unten rechts, unten links) */
type Point = number[];

/** Bildausschnitt in Pixeln */
interface Crop {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/** Was man braucht, um zwei Karten zu vergleichen (Eintrag, Deckkarte, Suchtreffer …) */
interface CardRef {
  name: string;
  cardId?: number | null;
}
