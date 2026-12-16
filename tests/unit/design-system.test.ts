import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import {
  ALERT_TONE,
  DESIGN_PROTECTED_FILES,
  RAW_HEX_BUDGET,
  RAW_HEX_TOTAL_BUDGET,
  countRawHex,
  hexColors,
  isProtectedFile,
} from "@/lib/design-system";

/**
 * V5-6.80 — le système de design tient par une mesure, pas par une intention.
 *
 * Le diagnostic de départ était chiffré : **4 156** couleurs écrites en dur dans
 * `src/`, cinq gris pour la même intention, quatre filets pour la même ligne. Un
 * écran ajouté six semaines plus tard retombait donc juste par hasard.
 *
 * Ces tests ne vérifient pas un rendu : ils vérifient que la dette ne repousse
 * pas. Trois règles, dans cet ordre de force :
 *
 *   1. les cinq écrans de la direction (`DESIGN_PROTECTED_FILES`) n'ont plus
 *      **aucune** couleur en dur — zéro, sans exception ;
 *   2. aucun fichier ne dépasse le budget mesuré le jour du changement
 *      (`RAW_HEX_BUDGET`) : c'est un cliquet, il ne peut que descendre ;
 *   3. la somme ne monte pas non plus (`RAW_HEX_TOTAL_BUDGET`), même si une
 *      baisse dans un fichier compensait une hausse dans un autre ;
 *   4. un fichier absent du budget n'a droit à **aucune** couleur en dur : un
 *      écran neuf démarre propre, il n'hérite pas d'un laissez-passer.
 *
 * Le jour où un fichier descend, le budget se réécrit à la baisse : c'est une
 * modification volontaire, relue, pas un effet de bord silencieux.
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

/** Chemin relatif au dépôt, en séparateurs `/` — la forme employée par le budget. */
function cheminRelatif(chemin: string): string {
  return relative(process.cwd(), chemin).replace(/\\/g, "/");
}

const SOURCES = fichiersSource(RACINE).map((chemin) => ({
  chemin: cheminRelatif(chemin),
  contenu: readFileSync(chemin, "utf8"),
}));

describe("les écrans exemplaires de la direction", () => {
  it("déclarent les cinq fichiers que la direction utilise tous les jours", () => {
    expect([...DESIGN_PROTECTED_FILES]).toEqual([
      "src/components/teacher-attendance-panel.tsx",
      "src/components/teacher-hours-board.tsx",
      "src/components/school-admin/replacements-panel.tsx",
      "src/components/school-admin/replacements-calendar.tsx",
      "src/components/school-admin/audit-panel.tsx",
    ]);
  });

  it("existent réellement : un fichier protégé renommé ne protège plus rien", () => {
    for (const chemin of DESIGN_PROTECTED_FILES) {
      const source = SOURCES.find((fichier) => fichier.chemin === chemin);
      expect(source, `${chemin} est protégé mais introuvable`).toBeDefined();
    }
  });

  it("ne contiennent plus une seule couleur en dur", () => {
    for (const chemin of DESIGN_PROTECTED_FILES) {
      const source = SOURCES.find((fichier) => fichier.chemin === chemin);
      expect(source, `${chemin} introuvable`).toBeDefined();
      expect(hexColors(source!.contenu), `${chemin} contient encore des couleurs en dur`).toEqual([]);
      expect(countRawHex(source!.contenu), `${chemin} contient encore des couleurs en dur`).toBe(0);
    }
  });

  it("reconnaissent les séparateurs Windows comme les séparateurs Unix", () => {
    expect(isProtectedFile("src\\components\\teacher-hours-board.tsx")).toBe(true);
    expect(isProtectedFile("src/components/teacher-hours-board.tsx")).toBe(true);
    expect(isProtectedFile("src/components/ui.tsx")).toBe(false);
  });
});

describe("le cliquet des couleurs en dur", () => {
  it("n'autorise aucun dépassement de budget, fichier par fichier", () => {
    const depassements: string[] = [];
    for (const fichier of SOURCES) {
      const mesure = countRawHex(fichier.contenu);
      const budget = RAW_HEX_BUDGET[fichier.chemin] ?? 0;
      if (mesure > budget) depassements.push(`${fichier.chemin} : ${mesure} > ${budget}`);
    }
    expect(depassements).toEqual([]);
  });

  it("n'autorise pas davantage de couleurs en dur au total", () => {
    const total = SOURCES.reduce((somme, fichier) => somme + countRawHex(fichier.contenu), 0);
    expect(total).toBeLessThanOrEqual(RAW_HEX_TOTAL_BUDGET);
  });

  it("ne laisse pas de budget mort : chaque entrée désigne un fichier existant", () => {
    const chemins = new Set(SOURCES.map((fichier) => fichier.chemin));
    const orphelins = Object.keys(RAW_HEX_BUDGET).filter((chemin) => !chemins.has(chemin));
    expect(orphelins).toEqual([]);
  });

  it("ne protège aucun fichier déjà propre par un budget non nul", () => {
    for (const chemin of DESIGN_PROTECTED_FILES) {
      expect(RAW_HEX_BUDGET[chemin] ?? 0, `${chemin} est protégé : aucun budget ne doit lui rester`).toBe(0);
    }
  });

  it("compte les couleurs d'un source comme le diagnostic de départ", () => {
    expect(countRawHex("text-[#879189] bg-[#f4f6f1]")).toBe(2);
    expect(countRawHex("text-[var(--ink-muted)]")).toBe(0);
    expect(hexColors("#0F4C3A #11352a #0f4c3a")).toEqual(["#0f4c3a", "#11352a"]);
  });
});

describe("les jetons exposés au JSX", () => {
  it("nomment chaque état de bandeau, sans couleur en dur", () => {
    expect(Object.keys(ALERT_TONE).sort()).toEqual(["error", "info", "success", "warning"]);
    for (const [etat, classes] of Object.entries(ALERT_TONE)) {
      expect(classes, `${etat} ne doit pas citer de couleur en dur`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(classes, `${etat} doit passer par un jeton`).toContain("var(--");
    }
  });
});

describe("les couleurs lues au moment de l'appel", () => {
  /**
   * La fenêtre d'impression est un document *étranger* : `var(--ink)` n'y vaut
   * rien, la variable appartient à la page qui l'a déclarée. La tentation est
   * donc de recopier les teintes en constantes — et d'avoir une deuxième palette
   * qui dérive en silence. `cssToken()` résout le jeton ici, où `globals.css`
   * est chargé, et rend une couleur concrète.
   *
   * Deux règles en découlent, et ce sont elles que le test tient : l'écran
   * d'impression n'écrit aucune couleur en dur, et le helper ne se rabat jamais
   * sur un littéral.
   */
  const finance = readFileSync(
    join(process.cwd(), "src/components/finance/school-finance-management.tsx"),
    "utf8",
  );

  it("n'écrit aucune couleur en dur dans le document d'impression", () => {
    expect(countRawHex(finance)).toBe(0);
  });

  it("résout ses couleurs par cssToken('…') plutôt que par un var() inopérant", () => {
    const lecture = finance.match(/cssToken\("[a-z-]+"\)/g) ?? [];
    expect(lecture.length).toBeGreaterThanOrEqual(4);
    // Un `var(--x)` interpolé dans un cssText de fenêtre externe ne serait
    // jamais résolu : c'est exactement le piège que cssToken évite.
    expect(finance).not.toMatch(/\$\{?var\(--/);
  });

  it("ne se rabat pas sur une couleur en dur quand le document manque", () => {
    const source = readFileSync(join(process.cwd(), "src/lib/design-system.ts"), "utf8");
    const corps = source.slice(source.indexOf("export function cssToken"));
    const fin = corps.indexOf("\n}");
    expect(corps.slice(0, fin)).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
