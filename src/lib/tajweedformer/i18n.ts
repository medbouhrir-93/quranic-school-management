import { makeScoped } from "@/i18n/scoped";
import { studioStrings } from "@/i18n/dict/studio";

export type StudioLang = "ar" | "fr" | "en";

/**
 * Traduction du Studio Coranique.
 *
 * V5-6.77 — Le Studio avait son propre dictionnaire et sa propre fonction de
 * recherche. Les libellés sont désormais dans `src/i18n/dict/studio.ts`, et la
 * recherche passe par le moteur commun : une clé absente du vocabulaire du
 * Studio est cherchée dans le dictionnaire général avant tout repli. L'API de
 * `st()` ne change pas : aucun écran n'a été touché.
 */
export const st = makeScoped(studioStrings);
