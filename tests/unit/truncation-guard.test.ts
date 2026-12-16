import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * V5-6.71 — Garde-fou de troncature.
 *
 * La feuille de route demandait de « traquer la troncature silencieuse ». Un
 * balayage manuel ne protège rien : la coupe revient au lot suivant, sous une
 * autre forme. Ce test transforme la chasse en **état mesuré** :
 *
 *   · les coupes existantes sont inventoriées, avec leur justification, dans
 *     `tests/unit/truncation-baseline.json` ;
 *   · une coupe NOUVELLE dans un écran fait échouer la suite.
 *
 * Deux issues, jamais trois : soit la liste se déplie avec `LimitedRows` (ou
 * affiche `+N` via `resteLabel`), soit on ajoute la ligne à l'inventaire en
 * expliquant pourquoi la coupe est légitime — un échantillon pédagogique, une
 * date, une initiale. Le silence, lui, n'est plus une option.
 */

const RACINE = join(process.cwd(), "src");
const DOSSIERS = ["components", "app"];
const BASELINE = join(process.cwd(), "tests/unit/truncation-baseline.json");

/** Coupes qui ne sont pas des listes : dates ISO, initiales, années. */
const NOMBRES_NON_LISTE = new Set([2, 4, 7, 10, 16, 19]);
const MOTIF = /\.slice\(0,\s*(\d{1,3})\)/;
/** Une coupe sur une chaîne de date n'est pas une troncature d'information. */
const CHAINE_DE_DATE = ["toISOString", ".split(", "padStart", "PadStart"];

type Occurrence = { fichier: string; extrait: string };

function fichiers(dir: string, sortie: string[] = []): string[] {
  for (const nom of readdirSync(dir)) {
    const chemin = join(dir, nom);
    if (statSync(chemin).isDirectory()) fichiers(chemin, sortie);
    else if (/\.(ts|tsx)$/.test(nom)) sortie.push(chemin);
  }
  return sortie;
}

function coupes(): Occurrence[] {
  const trouvees: Occurrence[] = [];
  for (const dossier of DOSSIERS) {
    for (const fichier of fichiers(join(RACINE, dossier))) {
      const lignes = readFileSync(fichier, "utf8").split("\n");
      lignes.forEach((ligne) => {
        // Une phrase de commentaire peut citer `.slice(0, 12)` pour l'expliquer :
        // ce n'est pas une coupe, c'est la trace de celle qu'on a retirée.
        const nue = ligne.trim();
        if (nue.startsWith("//") || nue.startsWith("*") || nue.startsWith("/*")) return;
        const m = MOTIF.exec(ligne);
        if (!m) return;
        if (NOMBRES_NON_LISTE.has(Number(m[1]))) return;
        if (CHAINE_DE_DATE.some((motif) => ligne.includes(motif))) return;
        trouvees.push({ fichier: relative(process.cwd(), fichier).replace(/\\/g, "/"), extrait: ligne.trim().slice(0, 160) });
      });
    }
  }
  return trouvees;
}

const inventaire = JSON.parse(readFileSync(BASELINE, "utf8")).occurrences as Record<string, { extrait: string }[]>;
const connues = new Set<string>();
for (const [fichier, lignes] of Object.entries(inventaire)) {
  for (const ligne of lignes) connues.add(`${fichier}|${ligne.extrait}`);
}

describe("troncature silencieuse (V5-6.71)", () => {
  it("aucune coupe muette nouvelle dans les écrans", () => {
    const nouvelles = coupes()
      .filter((c) => !connues.has(`${c.fichier}|${c.extrait}`))
      .map((c) => `  ${c.fichier} → ${c.extrait}`);

    // Le message doit suffire à agir sans ouvrir ce fichier de test.
    expect(
      nouvelles,
      [
        "NOUVELLE COUPE MUETTE — une liste est raccourcie sans que rien ne le dise.",
        "Deux solutions, jamais le silence :",
        "  1. rendre la liste entière et laisser <LimitedRows> la replier avec un bouton",
        "     « Voir les N autres » (src/components/show-more.tsx) ;",
        "  2. si la coupe est légitime (échantillon pédagogique, date, initiales),",
        "     l'ajouter à tests/unit/truncation-baseline.json avec sa raison.",
        ...nouvelles,
      ].join("\n"),
    ).toEqual([]);
  });

  it("l'inventaire reste lisible : chaque entrée porte un extrait de code", () => {
    for (const [fichier, lignes] of Object.entries(inventaire)) {
      expect(fichier).toMatch(/^src\/(components|app)\/.*\.(ts|tsx)$/);
      for (const ligne of lignes) expect(ligne.extrait.length).toBeGreaterThan(0);
    }
  });

  it("les écrans corrigés au 6.71 ne portent plus de coupe muette connue", () => {
    const corriges = [
      "src/components/attendance/attendance-stats-panel.tsx",
      "src/components/reports/monthly-report-panel.tsx",
      "src/components/ahl-alquran/halaqa-workspace.tsx",
      // `aq-dashboard.tsx` n'y est pas : sa coupe de six membres est suivie d'un
      // « +N » explicite, qui dit le reste sans le cacher.
    ];
    const restantes = coupes().filter((c) => corriges.includes(c.fichier));
    expect(restantes.map((c) => `${c.fichier} → ${c.extrait}`)).toEqual([]);
  });
});
