/**
 * V5-6.46 — Un passage du Coran : de l'ayah « from » à l'ayah « to ».
 *
 * L'élève ne récite pas toujours un seul verset. Les deux écrans d'Otrojah
 * (« Read & listen » et « Recitation checker ») doivent accepter :
 *
 *   · **la sourate entière**   → from = 1, to = nombre d'ayahs ;
 *   · **plusieurs ayahs**      → from ≠ to ;
 *   · **une seule ayah**       → from = to (ce qui existait déjà).
 *
 * Ce module ne connaît ni React ni SQL : il borne et ordonne un passage, puis
 * en donne le texte, le libellé et le découpage en versets. C'est testable sans
 * base, et c'est exactement ce que la route API et l'interface utilisent, pour
 * qu'elles ne puissent pas diverger.
 */
import { getSurah, surahs, type Surah } from "./quran";

export type Passage = {
  surahNumber: number;
  /** Première ayah du passage, ≥ 1. */
  from: number;
  /** Dernière ayah du passage, ≥ from. */
  to: number;
  /** Nombre d'ayahs de la sourate : sert à dire « sourate entière ». */
  total: number;
};

/**
 * Borne un passage demandé par l'interface (ou par un appel API) à ce que la
 * sourate contient réellement, et remet `from`/`to` dans l'ordre : demander les
 * ayahs « 7 à 3 » donne « 3 à 7 », pas une erreur — c'est la même intention.
 */
export function normalizePassage(surahNumber: number, from: number, to: number): Passage | null {
  // `getSurah` retombe sur Al-Fatihah pour un numéro inconnu : ici on veut
  // refuser, pas corriger en silence un appel qui demande la sourate 999.
  const surah = surahs.find((item) => item.number === Number(surahNumber));
  if (!surah) return null;
  const total = surah.ayahs.length;
  if (!Number.isFinite(total) || total < 1) return null;
  const borne = (value: number, defaut: number) => {
    const entier = Number.isFinite(value) ? Math.trunc(value) : defaut;
    return Math.min(Math.max(entier, 1), total);
  };
  const a = borne(Number(from), 1);
  const b = borne(Number(to), a);
  return { surahNumber: surah.number, from: Math.min(a, b), to: Math.max(a, b), total };
}

/** Les ayahs du passage, dans l'ordre du mushaf. */
export function passageVerses(passage: Passage): Surah["ayahs"] {
  const surah = surahs.find((item) => item.number === passage.surahNumber);
  if (!surah) return [];
  return surah.ayahs.filter((ayah) => ayah.number >= passage.from && ayah.number <= passage.to);
}

/** Texte de référence à réciter, ayah après ayah. */
export function passageText(passage: Passage): string {
  return passageVerses(passage)
    .map((ayah) => ayah.arabic)
    .join(" ")
    .trim();
}

/** Vrai quand le passage couvre toute la sourate. */
export function isWholeSurah(passage: Passage | null): boolean {
  return Boolean(passage && passage.from === 1 && passage.to === passage.total);
}

/**
 * « Al-Baqara 1–5 », « Al-Baqara · la sourate entière », « Al-Baqara 3 ».
 * `short` sert aux libellés étroits (badges, boutons).
 */
export function passageLabel(passage: Passage, options?: { short?: boolean }): string {
  const surah = getSurah(passage.surahNumber);
  const nom = surah ? surah.name : `#${passage.surahNumber}`;
  if (isWholeSurah(passage)) return options?.short ? nom : `${nom} · la sourate entière`;
  if (passage.from === passage.to) return `${nom} ${passage.from}`;
  return `${nom} ${passage.from}–${passage.to}`;
}

/** Nombre d'ayahs du passage. */
export function passageLength(passage: Passage): number {
  return passage.to - passage.from + 1;
}

/**
 * Rotation d'un passage dans une liste de passages : sert au bouton « ayah
 * suivante » qui, au lieu de sortir de la sourate, avance d'une ayah en gardant
 * la longueur choisie (un passage de 5 ayahs reste un passage de 5 ayahs).
 */
export function shiftPassage(passage: Passage, delta: number): Passage {
  const longueur = passageLength(passage);
  let from = passage.from + delta;
  if (from < 1) from = 1;
  if (from + longueur - 1 > passage.total) from = Math.max(1, passage.total - longueur + 1);
  return { ...passage, from, to: from + longueur - 1 };
}
