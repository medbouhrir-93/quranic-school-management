import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PAGE_SIZE, clampPage, filterRows, hasPages, normalizeSearch, pageCount, pageSlice } from "@/lib/table-page";

/**
 * V5-6.53 — Chercher et feuilleter un registre qui grandit.
 *
 * La crainte de l'école : « ce sera difficile si le nombre d'élèves augmente ou
 * si سجل الرسوم الدراسية grossit ». Replier les sections (6.48) règle la
 * hauteur de l'écran, pas le nombre de lignes.
 */

const lignes = Array.from({ length: 45 }, (_, i) => ({
  id: i + 1,
  nom: ["Fatîma Ndiaye", "Aïcha Sow", "Bilal Traoré", "Maryam Diallo"][i % 4],
  recu: `R-${1000 + i}`,
}));

describe("normalizeSearch", () => {
  it("ignore la casse, les accents et les espaces superflus", () => {
    expect(normalizeSearch("  Fatîma   NDIAYE ")).toBe("fatima ndiaye");
    expect(normalizeSearch("Aïcha")).toBe("aicha");
  });

  it("ne casse pas sur une chaîne vide", () => {
    expect(normalizeSearch("")).toBe("");
    expect(normalizeSearch(undefined as unknown as string)).toBe("");
  });
});

describe("filterRows", () => {
  it("ne filtre pas quand la recherche est vide : on n'efface pas un registre par accident", () => {
    expect(filterRows(lignes, "   ", (l) => l.nom)).toHaveLength(45);
  });

  it("trouve malgré les accents et la casse", () => {
    const trouves = filterRows(lignes, "fatima", (l) => l.nom);
    expect(trouves.length).toBeGreaterThan(0);
    expect(trouves.every((l) => l.nom === "Fatîma Ndiaye")).toBe(true);
  });

  it("exige tous les mots, dans n'importe quel ordre", () => {
    expect(filterRows(lignes, "ndiaye fatima", (l) => l.nom)).toHaveLength(12);
    expect(filterRows(lignes, "ndiaye bilal", (l) => l.nom)).toHaveLength(0);
  });

  it("cherche aussi dans le numéro de reçu", () => {
    expect(filterRows(lignes, "R-1017", (l) => ` ${l.nom} ${l.recu} `)).toHaveLength(1);
  });

  it("rend un tableau vide plutôt qu'une erreur quand rien ne correspond", () => {
    expect(filterRows(lignes, "zzz", (l) => l.nom)).toEqual([]);
  });
});

describe("pagination", () => {
  it("vingt lignes par page, et le nombre de pages qui va avec", () => {
    expect(PAGE_SIZE).toBe(20);
    expect(pageCount(45)).toBe(3);
    expect(pageCount(0)).toBe(1);
    expect(pageCount(20)).toBe(1);
    expect(pageCount(21)).toBe(2);
  });

  it("ramène dans les bornes : une page vide n'existe pas", () => {
    expect(clampPage(9, 3)).toBe(3);
    expect(clampPage(0, 3)).toBe(1);
    expect(clampPage(-4, 3)).toBe(1);
    expect(clampPage(Number.NaN, 3)).toBe(1);
  });

  it("rend les bonnes lignes, sans doublon ni trou", () => {
    const vus = [1, 2, 3].flatMap((page) => pageSlice(lignes, page).map((l) => l.id));
    expect(vus).toEqual(lignes.map((l) => l.id));
    expect(pageSlice(lignes, 3)).toHaveLength(5);
    expect(pageSlice(lignes, 9).map((l) => l.id)).toEqual(pageSlice(lignes, 3).map((l) => l.id));
  });

  it("les flèches n'apparaissent que s'il y a plusieurs pages", () => {
    expect(hasPages(20)).toBe(false);
    expect(hasPages(21)).toBe(true);
  });
});

describe("adoption dans l'écran des finances", () => {
  const source = readFileSync(
    join(process.cwd(), "src/components/finance/school-finance-management.tsx"),
    "utf8",
  );

  it("les quatre registres se cherchent et se feuillettent", () => {
    expect(source).toContain('decouper("tuition"');
    expect(source).toContain('decouper("expenses"');
    expect(source).toContain('decouper("income"');
    expect(source).toContain('decouper("payroll"');
    expect(source).toContain("filterRows(rows,");
    expect(source).toContain("pageSlice(filtres, page)");
  });

  it("une recherche ramène toujours à la première page", () => {
    expect(source).toContain("setPageRegistre((prev) => ({ ...prev, [cle]: 1 }))");
  });

  it("le filtre s'applique avant l'affichage, pas après", () => {
    for (const vue of ["fraisVue", "depensesVue", "recettesVue", "salairesVue"]) {
      expect(source).toContain("{" + vue + ".visibles.map(");
    }
    expect(source).not.toContain("{filteredTuition.map(");
    expect(source).not.toContain("{filteredPayroll.map(");
  });

  it("le composant mort views/finance.tsx n'existe plus", () => {
    expect(() => readFileSync(join(process.cwd(), "src/components/views/finance.tsx"), "utf8")).toThrow();
  });
});
