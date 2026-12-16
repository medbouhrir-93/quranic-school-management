// Central translation system. Dictionaries live in ./dict and are merged here.
import { shellEn, shellFr, shellAr } from "./dict/shell";
import { authEn, authFr, authAr } from "./dict/auth";
import { quranEn, quranFr, quranAr } from "./dict/quran";
import { nrEn, nrFr, nrAr } from "./dict/generated/nourania";
import { qgEn, qgFr, qgAr } from "./dict/generated/quran-games";
import { domainA } from "./dict/domain-a";
import { domainB } from "./dict/domain-b";
import { domainC } from "./dict/domain-c";
import { domainD } from "./dict/domain-d";
import { domainE } from "./dict/domain-e";
import { domainF } from "./dict/domain-f";
import { domainG } from "./dict/domain-g";
import { domainH } from "./dict/domain-h";
import { domainI } from "./dict/domain-i";
import { keyedEnglish } from "./dict/keyed-english";
import type { Locale } from "./locales";

const baseEn = { ...shellEn, ...authEn, ...quranEn, ...nrEn, ...qgEn };
const baseFr: Record<string, string> = { ...shellFr, ...authFr, ...quranFr, ...nrFr, ...qgFr };
const baseAr: Record<string, string> = { ...shellAr, ...authAr, ...quranAr, ...nrAr, ...qgAr };

// Domain strings use the English sentence as the key, so English is always correct even
// before a translation exists. A missing French or Arabic entry falls back to English.
export const domainStrings: Record<string, [string, string]> = { ...domainA, ...domainB, ...domainC, ...domainD, ...domainE, ...domainF, ...domainG, ...domainH, ...domainI };
const en: Record<string, string> = { ...baseEn };
const fr: Record<string, string> = { ...baseFr };
const ar: Record<string, string> = { ...baseAr };
for (const [key, [frText, arText]] of Object.entries(domainStrings)) {
  if (!(key in en)) en[key] = key.replace(/\bNoor\b/g, "Otrojah");
  if (!(key in fr)) fr[key] = frText;
  if (!(key in ar)) ar[key] = arText;
}

// Certaines clés sont des identifiants (`studio.title`) : leur texte anglais ne
// peut pas venir de la clé elle-même, il est fourni séparément.
for (const [key, text] of Object.entries(keyedEnglish)) {
  if (en[key] === undefined || en[key] === key) en[key] = text;
}

export type MessageKey = keyof typeof baseEn;
// Keys are either a known keyed message or an English sentence used as its own key.
export type TranslationKey = MessageKey | (string & Record<never, never>);

export const messages: Record<Locale, Record<string, string>> = { en, fr, ar };

/** Looks up a message for a locale, falling back to English, then to the key itself. */
import { toWesternDigits } from "@/lib/utils";

/** Remplace {nom} par sa valeur. Une seule implémentation pour toute la plateforme. */
export function interpolate(text: string, vars?: Record<string, string | number>): string {
  if (!vars) return text;
  let out = text;
  for (const [name, value] of Object.entries(vars)) out = out.split(`{${name}}`).join(String(value));
  return out;
}

/**
 * Choisit la variante d'un texte fourni par les données (objet { en, fr, ar }).
 *
 * Certains écrans reçoivent des libellés déjà traduits dans la réponse de l'API
 * (motifs d'absence, types de séance). On ne les met pas au dictionnaire : ils
 * viennent de la base. Mais on ne réécrit pas non plus la règle de choix de
 * langue dans chaque composant : elle est ici, une seule fois.
 */
export function pick(locale: Locale, en?: string | null, fr?: string | null, ar?: string | null): string {
  const valeur = locale === "ar" ? ar || en : locale === "fr" ? fr || en : en;
  return toWesternDigits(String(valeur ?? ""));
}

export function tr(locale: Locale, key: string, vars?: Record<string, string | number>): string {
  const text = messages[locale]?.[key] ?? messages.en[key] ?? key;
  return toWesternDigits(interpolate(text, vars));
}

export { LOCALES, LOCALE_NAMES, LOCALE_DIR, INTL_LOCALE, LOCALE_COOKIE, isLocale, normalizeLocale, type Locale } from "./locales";
