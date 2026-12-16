import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * V5-6.76b — Les en-têtes de tableau ne se prennent plus pour des clefs.
 *
 * L'incident : en arabe, `w.document` et `w.docColumn` valent tous deux
 * « المستند ». Le tableau des frais de scolarité affichait donc deux enfants
 * avec la même `key`, et React prévient que la colonne peut être dupliquée ou
 * omise. Le tableau portait aussi **huit en-têtes pour sept cellules** : la
 * colonne « Action » flottait au-dessus de la colonne des documents.
 *
 * Deux règles, désormais vérifiées plutôt que supposées :
 *  1. une clef d'en-tête est un **rang**, jamais un libellé traduit ;
 *  2. un tableau affiche autant d'en-têtes que de cellules, et pas deux fois le
 *     même libellé dans la même ligne d'en-tête.
 */

const lire = (chemin: string) => readFileSync(join(process.cwd(), chemin), "utf8");

const COMPOSANTS = [
  "src/components/finance/school-finance-management.tsx",
  "src/app/admin/finance/page.tsx",
  "src/app/students/[id]/page.tsx",
  "src/components/pedagogy-dashboard.tsx",
  "src/components/teacher-hours-board.tsx",
];

describe("les en-têtes de tableau", () => {
  it("ne prennent jamais un libellé traduit pour clef", () => {
    for (const chemin of COMPOSANTS) {
      const source = lire(chemin);
      const mauvaises = [...source.matchAll(/<th key=\{(h|label|day|col|header|item\.label)\}/g)].map((m) => `${chemin} : ${m[0]}`);
      expect(mauvaises, mauvaises.join("\n")).toEqual([]);
    }
  });

  it("portent autant d'en-têtes que de cellules sur le registre des frais", () => {
    const source = lire("src/components/finance/school-finance-management.tsx");
    const ligne = source.split("\n").find((l) => l.includes('registre==="tuition"&&'));
    expect(ligne, "le registre des frais est introuvable").toBeTruthy();

    const entetes = ligne!.slice(ligne!.indexOf("{[w.receipt"), ligne!.indexOf("].map")).match(/w\.[a-zA-Z]+/g) ?? [];
    const cellules = ligne!.match(/<\/td>/g) ?? [];

    expect(entetes.length, `en-têtes : ${entetes.join(", ")}`).toBe(7);
    expect(cellules.length).toBe(entetes.length);
    expect(new Set(entetes).size, `doublon dans ${entetes.join(", ")}`).toBe(entetes.length);
  });

  it("ne mélangent pas deux fois le même document dans une ligne d'en-tête", () => {
    for (const chemin of COMPOSANTS) {
      const source = lire(chemin);
      for (const [, contenu] of source.matchAll(/\{\[([^\]]+)\]\.map\(\(h, ?i\)/g)) {
        const aDocument = /\bw\.document\b/.test(contenu);
        const aDocColumn = /\bw\.docColumn\b/.test(contenu);
        expect(aDocument && aDocColumn, `${chemin} : ${contenu.trim().slice(0, 80)}`).toBe(false);
      }
    }
  });

  it("sont traduits en arabe quand ils sont traduits en français", () => {
    const source = lire("src/components/finance/school-finance-management.tsx");
    const lignes = source.split("\n").filter((l) => l.includes("<th key={i}") && l.includes('locale==="fr"'));
    expect(lignes.length).toBeGreaterThan(0);
    for (const ligne of lignes) {
      expect(ligne, ligne.slice(0, 90)).toContain('locale==="ar"');
    }
  });
});
