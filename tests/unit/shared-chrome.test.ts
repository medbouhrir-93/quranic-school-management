import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * V5-6.72 — Un seul habillage pour toute la plateforme.
 *
 * L'audit (D1, D2, D3) a compté **trois** sélecteurs de langue et autant de
 * boutons « Retour », chacun avec sa taille, ses libellés et son comportement.
 * Un élève qui changeait de langue dans Ahl Al-Quran la retrouvait en français
 * côté Otrojah : la préférence n'était pas la même, alors que c'est le même
 * enfant, le même appareil, la même plateforme.
 *
 * Ce test fige les trois décisions du lot, au niveau du code source, parce que
 * ce sont des règles de composition — pas des valeurs calculées :
 *
 *  1. **La langue** n'a qu'un dessin (`components/language-selector.tsx`) et
 *     trois habillages : Otrojah, Ahl Al-Quran, finances. Aucun autre fichier
 *     ne redessine une rangée EN/FR/AR.
 *  2. **La mémoire de la langue** est commune : Ahl Al-Quran écrit le cookie que
 *     lit le reste de l'application (`LOCALE_COOKIE`), sans le recopier.
 *  3. **Le retour** est le même composant partout ; la flèche se retourne par
 *     `rtl:` et non par une condition sur la langue, qui oublierait un cas.
 */

const racine = process.cwd();
const lire = (relatif: string) => readFileSync(join(racine, relatif), "utf8");

const PAGES_AVEC_RETOUR = [
  "src/app/admin/overview/page.tsx",
  "src/app/students/[id]/page.tsx",
  "src/app/ahl-alquran/tajweed/page.tsx",
];

describe("sélecteur de langue unique", () => {
  it("n'existe qu'un dessin de la rangée EN / FR / AR", () => {
    const source = lire("src/components/language-selector.tsx");
    // Trois choix, dans l'ordre, et un état accessible explicite.
    expect(source).toContain('["en", "fr", "ar"]');
    expect(source).toContain("aria-pressed");
    expect(source).toContain('font-arabic');
  });

  it("les trois écrans passent par lui au lieu de le redessiner", () => {
    for (const fichier of ["src/i18n/switcher.tsx", "src/app/admin/finance/page.tsx", "src/components/ahl-alquran/aq-dashboard.tsx"]) {
      const source = lire(fichier);
      expect(source, fichier).toContain("LanguageSelector");
      // Aucune rangée maison : plus de boucle sur une constante de langues.
      expect(source, fichier).not.toMatch(/AQ_LANGS\.map/);
      expect(source, fichier).not.toMatch(/\[\s*"ar"\s*,\s*"fr"\s*,\s*"en"\s*\]\.map/);
    }
  });

  it("Ahl Al-Quran écrit la préférence commune, pas une clé à lui", () => {
    const source = lire("src/components/ahl-alquran/aq-dashboard.tsx");
    expect(source).toContain("LOCALE_COOKIE");
    expect(source).not.toContain("noor_lang=");
    expect(source).toContain('"/api/ahl-alquran/auth"');
  });

  it("la préférence enregistrée est la même pour les deux écoles", () => {
    // Le cookie de l'application et celui d'Ahl Al-Quran sortent de la même constante.
    expect(lire("src/i18n/locales.ts")).toContain('LOCALE_COOKIE = "noor_lang"');
    expect(lire("src/i18n/provider.tsx")).toContain("LOCALE_COOKIE");
    expect(lire("src/app/api/preferences/language/route.ts")).toContain("isLocale");
  });
});

describe("bouton Retour unique", () => {
  it("les pages serveur l'importent au lieu d'inventer un lien", () => {
    for (const page of PAGES_AVEC_RETOUR) {
      const source = lire(page);
      expect(source, page).toContain("@/components/ui/back-button");
      expect(source, page).toContain("<BackButton");
    }
  });

  it("la flèche se retourne par la direction du document, pas par la langue", () => {
    const source = lire("src/components/ui/back-button.tsx");
    expect(source).toContain("rtl:rotate-180");
    expect(source).not.toMatch(/lang\s*===\s*"ar"/);
    // Un lien, jamais l'historique : un accès direct n'a pas d'historique.
    expect(source).toContain("next/link");
    expect(source).not.toContain("router.back");
  });

  it("Ahl Al-Quran garde son identité : le retour y est posé sur l'en-tête sombre", () => {
    const source = lire("src/app/ahl-alquran/tajweed/page.tsx");
    expect(source).toContain("bg-white/10");
    expect(source).toContain("رجوع");
  });
});
