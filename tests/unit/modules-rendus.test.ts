import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, normalize, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * V5-6.58 — Aucun module n'est écrit pour personne.
 *
 * L'histoire du lot : pendant six lots (6.48 → 6.53), des correctifs ont été
 * appliqués à `views/finance.tsx`, un composant **qu'aucun écran ne rendait**. Les
 * tests étaient verts, la recette passait, et rien ne s'affichait. Ce test existe
 * pour que la situation ne puisse plus se reproduire en silence.
 *
 * Il reconstruit le graphe d'imports à partir des seules entrées que Next.js
 * charge réellement (les fichiers `page`, `layout`, `route`, … sous `src/app`), puis
 * vérifie que **chaque fichier de `src` est atteint**. Un composant orphelin tombe
 * donc ici, le jour où il devient orphelin.
 *
 * Limite assumée et vérifiée plus bas : un module chargé par un chemin construit
 * (`import(\`./${nom}\`)`) échapperait à l'analyse. Le test interdit ces formes dans
 * `src/components`, ce qui garde l'analyse honnête.
 */

const SRC = join(process.cwd(), "src");

function fichiers(dir: string): string[] {
  const sortie: string[] = [];
  for (const nom of readdirSync(dir)) {
    const chemin = join(dir, nom);
    if (statSync(chemin).isDirectory()) sortie.push(...fichiers(chemin));
    else if (/\.(ts|tsx)$/.test(nom)) sortie.push(chemin);
  }
  return sortie;
}

const CIBLES = /(?:from|import)\s*\(?\s*["']([^"']+)["']/g;

function resoudre(depuis: string, demande: string): string | null {
  let base: string;
  if (demande.startsWith("@/")) base = join(SRC, demande.slice(2));
  else if (demande.startsWith(".")) base = normalize(join(depuis, "..", demande));
  else return null;
  for (const suffixe of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    try {
      if (statSync(base + suffixe).isFile()) return normalize(base + suffixe);
    } catch {
      // on essaie le suffixe suivant
    }
  }
  return null;
}

const TOUS = fichiers(SRC);
const GRAPHE = new Map<string, string[]>(
  TOUS.map((fichier) => {
    const texte = readFileSync(fichier, "utf8");
    const cibles = [...texte.matchAll(CIBLES)]
      .map((m) => resoudre(fichier, m[1]))
      .filter((chemin): chemin is string => Boolean(chemin));
    return [normalize(fichier), [...new Set(cibles)]];
  }),
);

function atteignables(): Set<string> {
  const entrees = TOUS.filter((f) => /src[\\/]app[\\/].*(page|layout|route|template|loading|error|not-found)\.(ts|tsx)$/.test(f));
  const vus = new Set(entrees.map(normalize));
  const pile = [...vus];
  while (pile.length) {
    const fichier = pile.pop() as string;
    for (const cible of GRAPHE.get(fichier) ?? []) {
      if (!vus.has(cible)) {
        vus.add(cible);
        pile.push(cible);
      }
    }
  }
  return vus;
}

const ATTEINTS = atteignables();
const rel = (f: string) => relative(process.cwd(), f).split(sep).join("/");

describe("le graphe d'imports", () => {
  it("part bien des entrées que Next.js charge", () => {
    const entrees = TOUS.filter((f) => /src[\\/]app[\\/].*(page|layout|route)\.(ts|tsx)$/.test(f));
    expect(entrees.length).toBeGreaterThan(40);
    for (const e of entrees) expect(ATTEINTS.has(normalize(e))).toBe(true);
  });

  it("atteint les écrans que l'école utilise tous les jours", () => {
    const essentiels = [
      "src/components/dashboard-app.tsx",
      "src/components/finance/school-finance-management.tsx",
      "src/components/views/payment-follow-up.tsx",
      "src/components/views/students.tsx",
      "src/components/views/school-admin.tsx",
      "src/components/attendance/student-attendance-panel.tsx",
      "src/components/school-admin/audit-panel.tsx",
      "src/components/ui/section-nav.tsx",
      "src/app/api/audit/route.ts",
    ];
    for (const chemin of essentiels) {
      const absolu = normalize(join(process.cwd(), chemin));
      expect(ATTEINTS.has(absolu), `${chemin} n'est atteint par aucune entrée`).toBe(true);
    }
  });

  it("ne laisse aucun module orphelin dans src", () => {
    const orphelins = TOUS.map(rel).filter((chemin) => !ATTEINTS.has(normalize(join(process.cwd(), chemin)))).sort();
    expect(orphelins).toEqual([]);
  });

  it("n'importe rien par un chemin construit dans les composants", () => {
    const construits = TOUS.map(rel)
      .filter((chemin) => chemin.startsWith("src/components/"))
      .filter((chemin) => /import\s*\(\s*`/.test(readFileSync(join(process.cwd(), chemin), "utf8")));
    expect(construits).toEqual([]);
  });
});
