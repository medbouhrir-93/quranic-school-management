import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * V5-6.54 — الشؤون المالية : quatre registres, un seul affiché à la fois.
 *
 * Le vrai écran des finances n'est pas `views/finance.tsx` (composant mort) mais
 * `components/finance/school-finance-management.tsx`, rendu par le tableau de
 * bord pour les deux écoles. C'est lui que ce fichier surveille.
 *
 * La demande : « ne pas tout montrer — titre + une ligne + compteur + deux
 * chiffres », sur les quatre registres, le formulaire d'ajout restant en haut.
 */

const source = readFileSync(
  join(process.cwd(), "src/components/finance/school-finance-management.tsx"),
  "utf8",
);

describe("الشؤون المالية : la liste des quatre registres", () => {
  it("les quatre registres sont nommés comme demandé, dans cet ordre", () => {
    const ids = [...source.matchAll(/\{ id: "(tuition|expenses|income|payroll)", label: w\./g)].map((m) => m[1]);
    expect(ids).toEqual(["tuition", "expenses", "income", "payroll"]);
    expect(source).toContain('regTuition:"سجل الرسوم الدراسية"');
    expect(source).toContain('regExpenses:"سجل المصروفات التفصيلي"');
    expect(source).toContain('regIncome:"سجل التبرعات والإيرادات الأخرى"');
    expect(source).toContain('regPayroll:"سجل رواتب المعلمين"');
  });

  it("chaque registre porte un compteur, une ligne de contexte et deux chiffres", () => {
    for (const id of ["tuition", "expenses", "income", "payroll"]) {
      const ligne = new RegExp(`\\{ id: "${id}", label: w\\.[a-zA-Z]+, count: [^,]+, hint: w\\.[a-zA-Z]+, metrics: \\[[^\\]]+\\] \\}`).test(source);
      expect(ligne).toBe(true);
    }
    expect([...source.matchAll(/metrics: \[`\$\{[a-zA-Z]+\.length\}/g)]).toHaveLength(4);
  });

  it("un seul registre est rendu à la fois", () => {
    for (const id of ["tuition", "expenses", "income", "payroll"]) {
      expect(source).toContain(`{registre==="${id}"&&`);
    }
    // Aucune table n'échappe à la sélection : les quatre historiques sont derrière
    // leur condition, et il n'y a pas de cinquième liste affichée d'office.
    expect([...source.matchAll(/\{registre==="/g)]).toHaveLength(4);
  });

  it("le formulaire d'ajout reste au-dessus, toujours visible", () => {
    const ajout = source.indexOf("{w.new}");
    const liste = source.indexOf("<SectionNav items={registres}");
    expect(ajout).toBeGreaterThan(-1);
    expect(liste).toBeGreaterThan(ajout);
  });

  it("aucune date de dernière mise à jour dans la liste", () => {
    expect(source).not.toMatch(/lastUpdated|updatedAt|آخر تحديث/);
  });
});
