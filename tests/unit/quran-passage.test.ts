import { describe, expect, it } from "vitest";
import {
  isWholeSurah,
  normalizePassage,
  passageLabel,
  passageLength,
  passageText,
  passageVerses,
  shiftPassage,
} from "@/lib/quran-passage";
import { getSurah } from "@/lib/quran";

/**
 * V5-6.46 — L'élève ne récite pas seulement une ayah.
 *
 * Ces tests fixent ce que « un passage » veut dire, sans base ni interface :
 *  - la sourate entière, plusieurs ayahs, une seule ;
 *  - un intervalle donné à l'envers est remis dans l'ordre (7→3 vaut 3→7) ;
 *  - un intervalle hors bornes est ramené dans la sourate, jamais accepté tel quel ;
 *  - une sourate qui n'existe pas est refusée (null), pas remplacée par Al-Fatihah ;
 *  - le texte de référence est bien la concaténation des ayahs du passage.
 */

const FATIHA = 1;
const IKHLAS = 112; // 4 ayahs
const NAZIAT = 79; // 46 ayahs — le lecteur hors ligne porte Al-Fatihah et tout le Juz 30

describe("passage : borner et ordonner", () => {
  it("accepte une seule ayah, plusieurs ayahs, et la sourate entière", () => {
    expect(normalizePassage(IKHLAS, 2, 2)).toMatchObject({ from: 2, to: 2, total: 4 });
    expect(normalizePassage(IKHLAS, 2, 4)).toMatchObject({ from: 2, to: 4 });
    expect(normalizePassage(IKHLAS, 1, 4)).toMatchObject({ from: 1, to: 4 });
    expect(isWholeSurah(normalizePassage(IKHLAS, 1, 4))).toBe(true);
  });

  it("remet un intervalle à l'envers dans l'ordre, au lieu de refuser", () => {
    expect(normalizePassage(IKHLAS, 4, 2)).toMatchObject({ from: 2, to: 4 });
  });

  it("ramène un intervalle hors bornes à l'intérieur de la sourate", () => {
    expect(normalizePassage(IKHLAS, 0, 99)).toMatchObject({ from: 1, to: 4 });
    expect(normalizePassage(IKHLAS, -5, -1)).toMatchObject({ from: 1, to: 1 });
    expect(normalizePassage(NAZIAT, 40, 999)).toMatchObject({ from: 40, to: getSurah(NAZIAT).ayahs.length });
  });

  it("refuse une sourate qui n'existe pas, au lieu de retomber sur Al-Fatihah", () => {
    expect(normalizePassage(999, 1, 2)).toBeNull();
    expect(normalizePassage(0, 1, 1)).toBeNull();
  });

  it("accepte des valeurs non numériques sans casser l'écran", () => {
    expect(normalizePassage(IKHLAS, Number.NaN, Number.NaN)).toMatchObject({ from: 1, to: 1 });
    expect(normalizePassage(IKHLAS, 2.9, 3.9)).toMatchObject({ from: 2, to: 3 });
  });
});

describe("passage : texte et libellé", () => {
  it("rend exactement les ayahs du passage, dans l'ordre du mushaf", () => {
    const passage = normalizePassage(IKHLAS, 2, 3)!;
    const surah = getSurah(IKHLAS);
    const attendu = [surah.ayahs[1].arabic, surah.ayahs[2].arabic].join(" ");
    expect(passageText(passage)).toBe(attendu);
    expect(passageVerses(passage).map((ayah) => ayah.number)).toEqual([2, 3]);
    expect(passageLength(passage)).toBe(2);
  });

  it("nomme le passage selon son étendue", () => {
    const surah = getSurah(IKHLAS);
    expect(passageLabel(normalizePassage(IKHLAS, 3, 3)!)).toBe(`${surah.name} 3`);
    expect(passageLabel(normalizePassage(IKHLAS, 2, 4)!)).toBe(`${surah.name} 2–4`);
    expect(passageLabel(normalizePassage(IKHLAS, 1, 4)!)).toContain("sourate entière");
    expect(passageLabel(normalizePassage(IKHLAS, 1, 4)!, { short: true })).toBe(surah.name);
    expect(passageLabel(normalizePassage(FATIHA, 1, 1)!)).toBe(`${getSurah(FATIHA).name} 1`);
  });
});

describe("passage : avancer sans changer de longueur", () => {
  it("garde le nombre d'ayahs et s'arrête aux bords de la sourate", () => {
    const trois = normalizePassage(IKHLAS, 1, 3)!;
    expect(shiftPassage(trois, 1)).toMatchObject({ from: 2, to: 4 });
    // Déjà au bord : on ne sort pas de la sourate.
    expect(shiftPassage(trois, 5)).toMatchObject({ from: 2, to: 4 });
    const dernier = normalizePassage(IKHLAS, 4, 4)!;
    expect(shiftPassage(dernier, 1)).toMatchObject({ from: 4, to: 4 });
  });
});
