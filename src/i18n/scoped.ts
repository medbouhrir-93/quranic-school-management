/**
 * V5-6.77 — Dictionnaires d'école, même moteur.
 *
 * Deux écrans avaient leur propre traduction maison : l'espace Ahl Al-Quran
 * (`aqt`) et le Studio Coranique (`st`). Chacun avait son objet, sa recherche et
 * son interpolation : trois moteurs pour une seule plateforme, donc trois fois
 * plus de chances qu'une phrase reste en anglais.
 *
 * `makeScoped` ne crée pas un nouveau système : il branche un dictionnaire
 * d'école sur **le** moteur commun. Une clé absente du dictionnaire d'école
 * retombe sur le dictionnaire commun (`tr`), jamais sur l'anglais seul ; les
 * chiffres restent latins et l'interpolation est la même partout.
 */
import { tr, interpolate, type Locale } from "./index";
import { toWesternDigits } from "@/lib/utils";

/** Triplet [arabe, français, anglais] — l'arabe en premier, comme dans les écoles. */
export type ScopedDict = Record<string, [string, string, string]>;

const IDX: Record<Locale, 0 | 1 | 2> = { ar: 0, fr: 1, en: 2 };

export function makeScoped(dict: ScopedDict) {
  return function scoped(
    locale: Locale,
    key: string,
    vars?: Record<string, string | number>,
  ): string {
    const entry = dict[key];
    if (!entry) return tr(locale, key, vars);
    return toWesternDigits(interpolate(entry[IDX[locale]] ?? entry[2], vars));
  };
}
