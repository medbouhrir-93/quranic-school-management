import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import { DESIGN_PROTECTED_FILES } from "@/lib/design-system";

/**
 * V5-6.80 — deux exigences qui ne se voient pas à l'écran, donc faciles à
 * perdre sans s'en apercevoir.
 *
 * 1. **Changer de langue ne réinitialise rien.** Ni la page courante, ni l'école
 *    choisie, ni l'élève ouvert, ni un formulaire en cours. La façon de tenir
 *    cette promesse est structurelle : `setLocale` change l'état React, écrit le
 *    cookie et enregistre la préférence — il ne recharge jamais le document. Le
 *    jour où quelqu'un ajoutera `location.reload()` « pour que ça s'applique »,
 *    tout le travail non enregistré disparaîtra ; ce test le refuse.
 *
 * 2. **Le RTL ne se corrige pas à la fin.** Une marge `ml-2` ne se retourne pas
 *    en arabe ; `ms-2` si. Les écrans exemplaires n'ont donc le droit qu'aux
 *    utilitaires logiques, et un seul bouton « Retour » existe pour toute la
 *    plateforme — dans une seule forme, à une seule place.
 */

const RACINE = join(process.cwd(), "src");

function fichiersSource(dossier: string): string[] {
  const trouves: string[] = [];
  for (const nomIde of readdirSync(dossier)) {
    const chemin = join(dossier, nomIde);
    if (statSync(chemin).isDirectory()) trouves.push(...fichiersSource(chemin));
    else if (nomIde.endsWith(".ts") || nomIde.endsWith(".tsx")) trouves.push(chemin);
  }
  return trouves;
}

function lire(cheminRelatif: string): string {
  return readFileSync(join(process.cwd(), cheminRelatif), "utf8");
}

const SOURCES = fichiersSource(RACINE).map((chemin) => ({
  chemin: relative(process.cwd(), chemin).replace(/\\/g, "/"),
  contenu: readFileSync(chemin, "utf8"),
}));

/** Le corps d'une fonction nommée, par équilibrage d'accolades. */
function corpsDeLaFonction(source: string, nom: string): string {
  const debut = source.indexOf(`const ${nom} = useCallback(`);
  const ancre = debut >= 0 ? debut : source.indexOf(`function ${nom}(`);
  if (ancre < 0) throw new Error(`fonction ${nom} introuvable`);
  const ouvrante = source.indexOf("{", source.indexOf(")", ancre) >= 0 ? ancre : ancre);
  let profondeur = 0;
  for (let i = ouvrante; i < source.length; i += 1) {
    if (source[i] === "{") profondeur += 1;
    else if (source[i] === "}") {
      profondeur -= 1;
      if (profondeur === 0) return source.slice(ouvrante, i + 1);
    }
  }
  throw new Error(`corps de ${nom} non refermé`);
}

describe("changer de langue ne réinitialise rien", () => {
  const fournisseur = lire("src/i18n/provider.tsx");

  it("applique la langue par l'état React, le cookie et la préférence — rien d'autre", () => {
    const corps = corpsDeLaFonction(fournisseur, "setLocale");
    expect(corps).toContain("setFormatLocale");
    expect(corps).toContain("setLocaleState");
    expect(corps).toContain("writeCookie");
    expect(corps).toContain("/api/preferences/language");
  });

  it("ne recharge jamais le document", () => {
    expect(fournisseur).not.toMatch(/location\s*\.\s*reload/);
    expect(fournisseur).not.toMatch(/location\s*\.\s*href\s*=/);
    expect(fournisseur).not.toMatch(/router\s*\.\s*refresh\(/);
    expect(fournisseur).not.toMatch(/window\s*\.\s*location/);
  });

  it("ne recharge rien depuis l'étranger non plus : aucun rechargement dans src", () => {
    const coupables = SOURCES.filter((fichier) => /location\s*\.\s*reload/.test(fichier.contenu));
    expect(coupables.map((fichier) => fichier.chemin)).toEqual([]);
  });

  it("réserve `router.refresh()` à la connexion et à la déconnexion", () => {
    const coupables: string[] = [];
    for (const fichier of SOURCES) {
      const lignes = fichier.contenu.split("\n");
      lignes.forEach((ligne, index) => {
        if (!/router\s*\.\s*refresh\(/.test(ligne)) return;
        const contexte = lignes.slice(Math.max(0, index - 20), index + 1).join("\n");
        if (!/log\s*-?\s*out|logout|login|signIn|signOut/i.test(contexte)) {
          coupables.push(`${fichier.chemin}:${index + 1}`);
        }
      });
    }
    expect(coupables).toEqual([]);
  });

  it("garde `syncLocale` local : mémoriser une préférence ne doit pas la renvoyer au serveur", () => {
    const corps = corpsDeLaFonction(fournisseur, "syncLocale");
    expect(corps).not.toContain("fetch(");
    expect(corps).not.toContain("/api/preferences/language");
    expect(corps).toContain("setFormatLocale");
    expect(corps).toContain("setLocaleState");
  });

  it("n'a qu'un seul sélecteur de langue pour toute la plateforme", () => {
    const declarations = SOURCES.filter((fichier) => /export (function|const) LanguageSwitcher\b/.test(fichier.contenu));
    expect(declarations.map((fichier) => fichier.chemin)).toEqual(["src/i18n/switcher.tsx"]);

    const switcher = lire("src/i18n/switcher.tsx");
    expect(switcher).toContain('from "@/components/language-selector"');
    expect(switcher).toContain("setLocale");
    // Aucune liste de langues recopiée dans le commutateur : elle vit dans le composant partagé.
    expect(switcher).not.toMatch(/\[\s*"en"\s*,\s*"fr"/);
  });
});

describe("le sélecteur de langue est à la même place partout", () => {
  it("reste accessible à toutes les largeurs d'écran", () => {
    const coupables: string[] = [];
    for (const fichier of SOURCES) {
      for (const balise of fichier.contenu.match(/<(?:LanguageSwitcher|LanguageSelector)\b[^>]*\/?>/g) ?? []) {
        if (/\bhidden\b/.test(balise)) coupables.push(`${fichier.chemin} : ${balise.trim()}`);
      }
    }
    expect(coupables, "un sélecteur caché sur téléphone n'existe pas sur téléphone").toEqual([]);
  });

  it("n'invente pas de second contrôle de langue", () => {
    const declarations = SOURCES.filter((fichier) => /export (function|const) LanguageSelector\b/.test(fichier.contenu));
    expect(declarations.map((fichier) => fichier.chemin)).toEqual(["src/components/language-selector.tsx"]);
  });
});

describe("le RTL ne se rattrape pas après coup", () => {
  const PHYSIQUES = /\b(?:ml|mr|pl|pr|left|right|text-left|text-right|border-l|border-r|rounded-l|rounded-r)-[a-z0-9[]/g;

  it("n'emploie aucun utilitaire physique dans les écrans exemplaires", () => {
    for (const chemin of DESIGN_PROTECTED_FILES) {
      const source = lire(chemin);
      const physique = source.match(PHYSIQUES) ?? [];
      expect(physique, `${chemin} emploie des utilitaires physiques : ${physique.join(", ")}`).toEqual([]);
    }
  });

  it("n'a qu'un seul bouton Retour, qui mène à la page parente", () => {
    const declarations = SOURCES.filter((fichier) => /export (function|const) BackButton\b/.test(fichier.contenu));
    expect(declarations.map((fichier) => fichier.chemin)).toEqual(["src/components/ui/back-button.tsx"]);

    const bouton = lire("src/components/ui/back-button.tsx");
    expect(bouton).toContain("rtl:rotate-180");
    expect(bouton).toContain("href");
    expect(bouton).not.toContain("history.back");
    expect(bouton).not.toMatch(/window\.history/);
  });

  it("tourne la flèche et le placement avec la direction du document", () => {
    const bouton = lire("src/components/ui/back-button.tsx");
    // marge logique de début de ligne, jamais `ml-`
    expect(bouton).toContain("-ms-1");
    expect(bouton).not.toMatch(/\bml-[\d[]/);
  });
});
