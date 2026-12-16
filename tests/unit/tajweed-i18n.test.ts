import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Lot 691 — la classe de défaut « écran de Tajwid rendu en français »,
 * écrite comme un test.
 *
 * Ce qui s'était passé, et pourquoi ce test existe :
 *
 *   1. les trois composants du module Tajwid affichaient 68 lignes de texte
 *      français, quel que soit le choix de langue — anglais compris ;
 *   2. le contenu des questions était rendu par `{item.prompt.fr}` : même en
 *      arabe, la phrase principale restait française, l'arabe n'étant qu'un
 *      sous-titre ;
 *   3. `FORMAT_LABEL` et `STATUS_LABEL` étaient déclarés au niveau module,
 *      donc hors de portée de `t()` : aucun appel ne pouvait les traduire.
 *
 * Le test ne vérifie pas trois occurrences : il vérifie la **règle**. Ajouter
 * demain un titre, un libellé ou une phrase dans ces fichiers sans passer par
 * le dictionnaire fera échouer la suite.
 */

const COMPOSANTS = [
  "src/components/ahl-alquran/tajweed-teacher-console.tsx",
  "src/components/ahl-alquran/tajweed-curriculum-panel.tsx",
  "src/components/ahl-alquran/tajweed-quiz-player.tsx",
  // V5-6.84 : tout nouvel ecran Tajwid entre dans la meme regle. Un composant
  // ajoute demain hors de cette liste serait un trou dans le garde-fou.
  "src/components/ahl-alquran/tajweed-programme-editor.tsx",
];

const PAGES = [
  "src/app/ahl-alquran/tajweed/page.tsx",
  "src/app/ahl-alquran/tajweed/[id]/page.tsx",
];

const RACINE = process.cwd();
const lire = (rel: string) => fs.readFileSync(path.join(RACINE, rel), "utf8");

/** Retire les commentaires : ils documentent le code en français, ce n'est pas un défaut d'écran. */
function sansCommentaires(source: string): string {
  return source
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/\s\/\/[^\n"'`]*$/gm, "");
}

/** Lettres accentuées et guillemets français : un texte destiné à l'écran n'en contient plus. */
const FRANCAIS = /[àâäçéèêëîïôöùûüœÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŒ«»]/;

describe("Tajwid — aucun texte d'écran en français en dur", () => {
  it.each(COMPOSANTS)("%s : aucun texte accentué hors commentaires", (fichier) => {
    const lignes = sansCommentaires(lire(fichier)).split("\n");
    const restantes = lignes
      .map((ligne, index) => ({ ligne: ligne.trim(), numero: index + 1 }))
      .filter(({ ligne }) => FRANCAIS.test(ligne));
    expect(restantes).toEqual([]);
  });

  it.each(COMPOSANTS)("%s : le contenu localisé est lu dans la langue active", (fichier) => {
    const source = sansCommentaires(lire(fichier));
    // `.fr}` / `.en}` / `.ar}` figés : la langue ne peut plus suivre le choix.
    expect(source.match(/\.(fr|en)\}/g) ?? []).toEqual([]);
    // L'arabe n'apparaît que derrière une condition de langue (texte coranique).
    expect(source.match(/\{option\.ar\}/g) ?? []).toEqual([]);
    expect(source.match(/\{current\.prompt\.ar\}/g) ?? []).toEqual([]);
  });

  it("les étiquettes de format et de statut ne portent plus de français", () => {
    for (const fichier of [
      "src/components/ahl-alquran/tajweed-teacher-console.tsx",
      "src/components/ahl-alquran/tajweed-quiz-player.tsx",
    ]) {
      const source = lire(fichier);
      const bloc = /const (FORMAT_LABEL|STATUS_LABEL)[\s\S]*?\};/g;
      const blocs = source.match(bloc) ?? [];
      expect(blocs.length).toBeGreaterThan(0);
      for (const b of blocs) {
        expect(FRANCAIS.test(b)).toBe(false);
      }
    }
  });

  it.each(PAGES)("%s : la page ne porte pas de titre figé en français", (fichier) => {
    const source = lire(fichier);
    const titres = source.match(/title:\s*"[^"]*"/g) ?? [];
    for (const titre of titres) {
      expect(FRANCAIS.test(titre)).toBe(false);
    }
  });
});

/**
 * La règle forte : dans ces fichiers, un mot affiché passe forcément par `t()`
 * ou par une valeur localisée. Un nœud de texte JSX en clair est donc un défaut,
 * même sans accent — « Suivant », « Questions », « Tableau de bord » et
 * « Destinataire » avaient échappé au premier contrôle, qui ne cherchait que les
 * lettres accentuées.
 */
const NOEUD_TEXTE = />\s*([A-Za-zÀ-ÿ][^<>{}]{2,})\s*</;

describe("Tajwid — aucun nœud de texte JSX en clair", () => {
  it.each([...COMPOSANTS, ...PAGES])("%s", (fichier) => {
    const lignes = sansCommentaires(lire(fichier)).split("\n");
    const fautives = lignes
      .map((ligne, index) => ({ ligne: ligne.trim(), numero: index + 1 }))
      .filter(({ ligne }) => NOEUD_TEXTE.test(ligne));
    expect(fautives).toEqual([]);
  });

  it.each(COMPOSANTS)("%s : aucun libellé d'accessibilité en clair", (fichier) => {
    const source = sansCommentaires(lire(fichier));
    for (const attribut of ["placeholder", "aria-label", "alt"]) {
      const enClair = source.match(new RegExp(`${attribut}="[^"]*[A-Za-zÀ-ÿ][^"]*"`, "g")) ?? [];
      expect(enClair).toEqual([]);
    }
  });
});
