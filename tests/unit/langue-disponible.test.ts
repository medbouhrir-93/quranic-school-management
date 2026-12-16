import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * V5-6.86 — Le choix de langue doit exister sur les écrans qu'on lit.
 *
 * Le défaut signalé : `/ahl-alquran/tajweed` n'offrait ni EN, ni FR, ni العربية.
 * L'écran était pourtant traduit — les textes changeaient avec le cookie — mais
 * personne ne pouvait changer le cookie depuis la page. Un écran traduit sans
 * sélecteur est un écran qu'on subit.
 *
 * Ce test tient les trois choses qui, ensemble, garantissent le contrôle :
 *   1. le composant partagé propose exactement trois choix, dans l'ordre EN, FR,
 *      العربية — pas deux, pas quatre, pas un ordre qui change d'un écran à l'autre ;
 *   2. l'écran de l'élève et la console de l'enseignant le rendent réellement ;
 *   3. il n'y a qu'un composant : une deuxième copie du contrôle est précisément
 *      ce que l'audit avait trouvé (trois sélecteurs, trois comportements).
 */

const PROJET = process.cwd();
const lire = (chemin: string) => readFileSync(join(PROJET, chemin), "utf8");

describe("le choix de langue", () => {
  it("propose exactement trois langues, dans l'ordre EN, FR, العربية", () => {
    const source = lire("src/components/language-selector.tsx");
    const ordre = /const ORDRE: readonly SelectorLocale\[\] = \[([^\]]+)\]/.exec(source);
    expect(ordre, "la liste ORDRE doit rester déclarative").not.toBeNull();
    const codes = ordre![1].split(",").map((code) => code.trim().replace(/"/g, ""));
    expect(codes).toEqual(["en", "fr", "ar"]);

    expect(source).toContain("العربية");
    expect(source).toContain('en: "EN"');
    expect(source).toContain('fr: "FR"');
  });

  it("porte ses libellés à un seul endroit : la table LIBELLES", () => {
    const source = lire("src/components/language-selector.tsx");
    const table = /const LIBELLES: Record<SelectorLocale, string> = \{[^}]*\}/.exec(source);
    expect(table, "la table LIBELLES doit rester déclarative").not.toBeNull();
    expect(table![0]).toContain("العربية");
    expect(table![0]).toContain('"EN"');
    expect(table![0]).toContain('"FR"');
  });

  it("n'est pas recopié ailleurs : aucun second sélecteur", () => {
    const consommateurs = [
      "src/i18n/switcher.tsx",
      "src/components/dashboard-app.tsx",
      "src/components/ahl-alquran/aq-dashboard.tsx",
      "src/app/admin/finance/page.tsx",
      "src/app/ahl-alquran/tajweed/page.tsx",
      "src/components/ahl-alquran/tajweed-teacher-console.tsx",
    ];
    for (const chemin of consommateurs) {
      // Un sélecteur recopié réintroduit ses trois libellés en clair.
      expect((lire(chemin).match(/العربية/g) ?? []).length, `${chemin} ne doit pas recopier les libellés`).toBe(0);
    }
  });

  it("est rendu par l'écran de l'élève", () => {
    const source = lire("src/app/ahl-alquran/tajweed/page.tsx");
    expect(source).toContain('from "@/i18n/switcher"');
    expect(source).toMatch(/<LanguageSwitcher[^>]*\/>/);
  });

  it("est rendu par la console de l'enseignant", () => {
    const source = lire("src/components/ahl-alquran/tajweed-teacher-console.tsx");
    expect(source).toContain('from "@/components/language-selector"');
    expect(source).toMatch(/<LanguageSelector[\s\S]*?onChange=\{setLocale\}/);
  });

  it("branche son choix sur le fournisseur de langue, jamais sur un état local", () => {
    const console_ = lire("src/components/ahl-alquran/tajweed-teacher-console.tsx");
    expect(console_).toMatch(/const \{[^}]*setLocale[^}]*\} = useI18n\(\)/);

    const page = lire("src/app/ahl-alquran/tajweed/page.tsx");
    // Côté serveur, le fournisseur est déjà monté par la racine : le composant
    // client n'a besoin d'aucun accessoire pour fonctionner.
    expect(page).not.toContain("useState");
  });
});
