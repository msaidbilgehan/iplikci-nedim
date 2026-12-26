// The older parts that work inside the thread (frame/Kept, a line of Ayarlar) keep their words, except where those name
// a page or a thing the thread calls otherwise (docs/tasarim.md): locales/tr/overlay.json, by namespace. Loaded with
// the thread alone, so the older interface never says them.

import i18n from "../i18n";
import words from "../locales/tr/overlay.json";

export function putOurWordsOver(): void {
  for (const [namespace, ours] of Object.entries(words)) {
    i18n.addResourceBundle("tr", namespace, ours, true, true);
  }
}
