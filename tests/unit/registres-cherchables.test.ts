import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * V5-6.56 — La même recherche, dans les autres registres.
 *
 * Trois listes qui grandissent avec les années et qui, avant ce lot, se
 * contentaient d'un `includes` sur la casse ou d'une troncature silencieuse :
 *
 *  - l'annuaire des élèves (`views/students.tsx`) ;
 *  - l'historique des présences (`attendance/student-attendance-panel.tsx`) ;
 *  - les paiements de l'autre école (`finance/person-finance.tsx`).
 *
 * Elles passent toutes par `lib/table-page`, comme les registres financiers du
 * 6.53/6.55 : accents ignorés, tous les mots exigés, vingt lignes par page, page
 * ramenée à la première dès qu'on tape.
 */

const lire = (chemin: string) => readFileSync(join(process.cwd(), chemin), "utf8");
const eleves = lire("src/components/views/students.tsx");
const presences = lire("src/components/attendance/student-attendance-panel.tsx");
const paiements = lire("src/components/finance/person-finance.tsx");

describe("l'annuaire des élèves", () => {
  it("cherche par le module commun, pas par `includes` sur la casse", () => {
    expect(eleves).toContain("filterRows(data.students, search");
    expect(eleves).not.toContain(".toLowerCase().includes(search.toLowerCase())");
  });

  it("feuillette par vingt et ramène à la première page quand on tape", () => {
    expect(eleves).toContain("pageCount(filtered.length)");
    expect(eleves).toContain("pageSlice(filtered, pageCourante)");
    expect(eleves).toContain("setSearch(event.target.value); setPage(1);");
    expect(eleves).toContain('t("Page {page} of {pages}", { page: pageCourante, pages })');
  });

  it("dit « aucun résultat pour cette recherche » et non « aucun élève »", () => {
    expect(eleves).toContain('search ? t("No match for this search")');
  });
});

describe("l'historique des présences", () => {
  it("ne s'arrête plus à quarante jours en silence", () => {
    // La troncature se reconnaissait à cette forme exacte ; elle a disparu.
    expect(presences).not.toContain("(history?.events ?? []).slice(");
    expect(presences).toContain("const visibleEvents = pageSlice(");
  });

  it("cherche et feuillette, avec un compteur de jours réels", () => {
    expect(presences).toContain("filterRows(history?.events ?? [], recherche");
    expect(presences).toContain("pageSlice(evenements, pageCourante, tailles)");
    expect(presences).toContain('t("{count} results", { count: evenements.length })');
    expect(presences).toContain("const tailles = compact ? 6 : 20;");
  });
});

describe("les paiements de l'autre école", () => {
  it("se cherchent et se feuillettent aussi", () => {
    expect(paiements).toContain("filterRows(rows,recherche");
    expect(paiements).toContain("pageSlice(filtres,pageCourante)");
    expect(paiements).toContain("const pages=pageCount(filtres.length);");
  });

  it("parlent les trois langues, y compris le message « aucun résultat »", () => {
    for (const cle of ["search:", "results:", "previous:", "next:", "pageOf:", "noMatch:"]) {
      expect(paiements.split(cle).length - 1).toBe(3);
    }
  });
});
