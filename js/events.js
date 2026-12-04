/* Ereignisse
   Bereiche melden, dass sich etwas geändert hat; andere hören darauf.
   So muss z. B. die Sammlung nicht wissen, dass es Widget, Belohnungen
   oder Wertverlauf gibt.

   Ereignisse:
     collection:changed            Sammlung gespeichert
     card:added      {entry, qty}  Karte hinzugefügt (Scan, Eingabe, Ordnerseite)
     scan:recognized {name}        Karte erkannt
     decks:changed                 Decks importiert
     game:changed                  Kartenspiel: Spielstand geändert → neu zeichnen
     duel:lost       {match, loser, recorded}  Duell vorbei; ein Turnier setzt recorded
     goals:changed                 Sammelziele gespeichert
     missions:changed              Missionen gespeichert
     openings:changed              Booster-Öffnungen gespeichert
     collection:shown              Sammlungsliste neu gefiltert/gezeichnet
     looks:changed                 Aussehen geändert (Rahmen, Hülle, Kartenbild, Testmodus) → Ordner neu zeichnen
     tab:shown       {tab}         Bereich im Menü gewechselt
     view:shown      {view}        Unteransicht (Handel/Spielen) oder Einstellungen geöffnet */

import { logError } from './errorlog.js';

export const Events = (() => {
  const listeners = new Map();
  return {
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(fn);
    },
    emit(name, detail) {
      (listeners.get(name) ?? []).forEach((fn) => {
        try {
          fn(detail);
        } catch (error) {
          logError(`Ereignis ${name}`, error); // ein fehlerhafter Zuhörer stoppt die anderen nicht
        }
      });
    },
  };
})();
