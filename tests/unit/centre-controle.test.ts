import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * V5-6.60 / 6.61 — Le centre de contrôle a une porte, un sélecteur et des chiffres
 * qui mènent quelque part.
 *
 * Ce test garde trois choses qu'un audit humain oublie : que l'écran est joignable
 * depuis les deux tableaux de bord, que les filtres existent réellement (école,
 * période, langue), et que chaque indicateur financier renvoie vers un écran.
 */

const lire = (chemin: string) => readFileSync(join(process.cwd(), chemin), "utf8");
const page = lire("src/app/admin/overview/page.tsx");
const otrojah = lire("src/components/dashboard-app.tsx");
const aq = lire("src/components/ahl-alquran/aq-dashboard.tsx");
const overview = lire("src/components/views/overview.tsx");
const aqOverview = lire("src/components/ahl-alquran/aq-overview.tsx");
const shell = lire("src/i18n/dict/shell.ts");

describe("la porte d'entrée", () => {
  // V5-6.63 / 6.64 — Le centre de contrôle avait sa propre diapositive, à côté de
  // « Vue d'ensemble » : deux écrans pour la même question. Il garde sa page et
  // sa porte — depuis la vue d'ensemble — mais plus sa ligne dans le menu.
  it("Otrojah : la porte est dans la vue d'ensemble, plus dans le menu", () => {
    expect(otrojah).not.toContain('id: "control-center"');
    expect(overview).toContain('href="/admin/overview"');
    expect(overview).toContain("School control center");
  });

  it("Ahl Al-Quran : la même porte, avec son école présélectionnée", () => {
    expect(aq).not.toContain('id: "control-center"');
    expect(aqOverview).toContain('href="/admin/overview?school=ahl-alquran"');
  });

  it("le libellé existe dans les trois langues", () => {
    expect(shell.split('"nav.controlCenter"').length - 1).toBe(3);
    expect(shell).toContain('"nav.controlCenter": "مركز إدارة المدرسة"');
  });
});

describe("les filtres", () => {
  it("lit école, période et langue dans l'URL", () => {
    expect(page).toContain("school?: string; period?: string; lang?: string");
    expect(page).toContain('(["month", "quarter", "year", "all"] as const)');
  });

  it("ne montre jamais l'école dont on n'a pas la charge", () => {
    expect(page).toContain("const voitOtrojah = otAdmin &&");
    expect(page).toContain("const voitAq = aqAdmin &&");
    // « les deux écoles » n'est proposé qu'à qui administre les deux.
    expect(page).toContain('otAdmin && aqAdmin ? (["all", "otrojah", "ahl-alquran"]');
  });

  it("refuse l'écran à qui n'est pas de la direction", () => {
    expect(page).toContain("if (!otAdmin && !aqAdmin)");
    expect(page).toContain("w.noaccess");
  });
});

describe("les quatre blocs et les liens", () => {
  it("affiche statistiques, opérations du jour, finances et apprentissage", () => {
    for (const bloc of ["<Bloc titre={w.stats}>", "<Bloc titre={w.daily}>", "<Bloc titre={w.finance}>", "<Bloc titre={w.learning}>"]) {
      expect(page).toContain(bloc);
    }
  });

  it("chaque indicateur financier mène à l'écran qui le détaille", () => {
    expect(page).toContain('finance: "/admin/finance"');
    expect(page).toContain('payroll: "/admin/finance"');
    expect(page).toContain('games: "/admin/quran-games"');
    expect(page).toContain('evaluations: "/ahl-alquran/tajweed"');
    // un indicateur sans destination reste un indicateur, mais on vérifie qu'il y a
    // bien des liens : un tableau entièrement statique ne serait pas un centre de contrôle
    expect(page.split("href={lien.").length - 1).toBeGreaterThanOrEqual(10);
  });

  it("aucun chiffre inventé : pas de valeur en dur dans les indicateurs", () => {
    const kpis = [...page.matchAll(/<Kpi label=\{[^}]+\} value=\{([^}]+)\}/g)].map((m) => m[1].trim());
    expect(kpis.length).toBeGreaterThan(20);
    for (const valeur of kpis) {
      const nettoyee = valeur.replace(/^`|`$/g, "").trim();
      expect(
        nettoyee.startsWith("chiffres.") || nettoyee.startsWith("money(") || nettoyee.includes("chiffres."),
        `indicateur non calculé : ${valeur}`,
      ).toBe(true);
    }
  });

  it("la date du jour vient de la base, pas du serveur applicatif", () => {
    expect(page).toContain("to_char(current_date, 'YYYY-MM-DD')");
  });
});
