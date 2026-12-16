import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * V5-6.59 — Un aperçu dit toujours ce qu'il cache.
 *
 * Un tableau de bord a le droit de montrer cinq éléments sur trente. Il n'a pas
 * le droit de le faire sans le dire. Cinq aperçus coupaient en silence (famille :
 * maîtrise, parties, devoirs ; élève : devoirs, parties récentes) ; les autres
 * écrans disaient déjà leur compte, et ce test les empêche de régresser.
 */

const lire = (chemin: string) => readFileSync(join(process.cwd(), chemin), "utf8");
const famille = lire("src/components/views/family.tsx");
const jeux = lire("src/components/views/quran-games.tsx");
const rapport = lire("src/components/reports/monthly-report-panel.tsx");
const aq = lire("src/components/ahl-alquran/aq-dashboard.tsx");

describe("les aperçus de l'espace famille", () => {
  it("passent par previewRows et affichent le compte caché", () => {
    expect(famille).toContain("previewRows(tajweedMastery, 5)");
    expect(famille).toContain("previewRows(gameSessions, 4)");
    expect(famille).toContain("previewRows(openGameAssignments, 3)");
    expect(famille.split("previewLabel(").length - 1).toBeGreaterThanOrEqual(6);
  });

  it("ne coupent plus en silence", () => {
    expect(famille).not.toContain("tajweedMastery.slice(0, 5).map(");
    expect(famille).not.toContain("gameSessions.slice(0, 4).map(");
    expect(famille).not.toContain("openGameAssignments.slice(0, 3).map(");
  });
});

describe("les aperçus de l'élève", () => {
  it("comptent les devoirs et les parties récentes", () => {
    expect(jeux).toContain("previewRows(myAssignments, 2)");
    expect(jeux).toContain("previewRows(mySessions, 6)");
    expect(jeux).not.toContain("myAssignments.slice(0, 2).map(");
    expect(jeux).not.toContain("mySessions.slice(0, 6).map(");
  });

  it("la maîtrise du Coran affiche déjà son total (« hifzLinked »)", () => {
    expect(jeux).toContain("n: myMems.length");
  });
});

describe("les aperçus qui disaient déjà leur compte", () => {
  it("rapport mensuel : la liste se déplie au lieu de renvoyer au CSV (6.71)", () => {
    // V5-6.71 — « N de plus dans le CSV » disait le manque sans donner le moyen
    // de lire. La liste se déplie sur place, avec son compte exact.
    expect(rapport).toContain("<LimitedRows rows={toWatch} limit={12}");
    expect(rapport).not.toContain("more in the CSV");
  });

  it("tableau de bord AQ : pastille « +N » sur les élèves d'une halaqa", () => {
    expect(aq).toContain("hStudents.length - 6");
  });
});
