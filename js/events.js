/* Ereignisse
   Bereiche melden, dass sich etwas geändert hat; andere hören darauf.
   So muss z. B. die Sammlung nicht wissen, dass es Widget, Belohnungen
   oder Wertverlauf gibt. Welche Ereignisse es gibt: AppEvents in types/app.d.ts */

import { logError } from './errorlog.js';

export const Events = (() => {
  /** @type {Map<string, ((detail: any) => void)[]>} */
  const listeners = new Map();
  return {
    /**
     * @template {keyof AppEvents} K
     * @param {K} name
     * @param {(detail: AppEvents[K]) => void} fn
     */
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name)?.push(fn);
    },
    /**
     * @template {keyof AppEvents} K
     * @param {K} name
     * @param {AppEvents[K]} [detail]
     */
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
