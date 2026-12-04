/* Ereignisse
   Bereiche melden, dass sich etwas geändert hat; andere hören darauf.
   So muss z. B. die Sammlung nicht wissen, dass es Widget, Belohnungen
   oder Wertverlauf gibt.

   Ereignisse:
     collection:changed            Sammlung gespeichert
     card:added      {entry, qty}  Karte hinzugefügt (Scan, Eingabe, Ordnerseite)
     scan:recognized {name}        Karte erkannt
     missions:changed              Missionen gespeichert
     openings:changed              Booster-Öffnungen gespeichert
     looks:changed                 Rahmen/Testmodus geändert → Ordner neu zeichnen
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
