import { toWesternDigits } from "@/lib/utils";
import type { AqLang } from "./types";
import { SCHOOL_LANGUAGES, isSchoolLanguage, schoolDate } from "@/lib/school-locale";
import { makeScoped } from "@/i18n/scoped";
import { aqStrings } from "@/i18n/dict/aq";

export const AQ_LANGS = SCHOOL_LANGUAGES;
export const isAqLang = isSchoolLanguage;

/**
 * Traduction de l'espace Ahl Al-Quran.
 *
 * V5-6.77 — Ce fichier contenait son propre dictionnaire de 220 triplets et sa
 * propre interpolation. Il ne garde plus que la partie réellement propre à
 * l'école (`src/i18n/dict/aq.ts`) et délègue au moteur commun : une clé absente
 * du dictionnaire de l'école est cherchée dans le dictionnaire commun avant
 * tout repli. L'API (`aqt`) ne change pas : aucun écran n'a été touché.
 */
export const aqt = makeScoped(aqStrings);

/** Always formats dates with Western digits (0–9) in AR, FR, and EN. */
export function aqFormatDate(lang: AqLang, value?: string | null): string {
  if (!value) return "—";
  return toWesternDigits(schoolDate(lang, value));
}

export function aqToday(offsetDays = 0): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}
