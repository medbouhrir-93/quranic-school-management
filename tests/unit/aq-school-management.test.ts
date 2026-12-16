import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * V5-6.62 — الإدارة المدرسية لأهل القرآن, repliée dans إدارة الحلقات.
 *
 * La demande : les mêmes règles que les finances et l'administration d'Otrojah —
 * titre + une ligne + compteur, deux lignes de chiffres au maximum, **sans date de
 * dernière mise à jour**, un seul panneau ouvert dans une hauteur courte (≈690 px),
 * et « إدارة الحلقات » comme section principale qui contient tout.
 */

const lire = (chemin: string) => readFileSync(join(process.cwd(), chemin), "utf8");
const gestion = lire("src/components/ahl-alquran/aq-school-management.tsx");
const registre = lire("src/components/ahl-alquran/aq-tuition-register.tsx");
const tableau = lire("src/components/ahl-alquran/aq-dashboard.tsx");
const presence = lire("src/components/teacher-attendance-panel.tsx");
const heures = lire("src/components/teacher-hours-board.tsx");
const tiberations = lire("src/components/ahl-alquran/aq-absence-justifications.tsx");

describe("la fusion : إدارة الحلقات devient la section principale", () => {
  it("l'entrée « الإدارة المدرسية » n'est plus une section séparée", () => {
    expect(tableau).not.toContain('{ id: "school-management"');
    expect(tableau).not.toContain('section === "school-management"');
  });

  it("elle est rendue à l'intérieur de إدارة الحلقات, avec les mêmes droits", () => {
    expect(tableau).toContain('section === "halaqas" && !openHalaqa && (isAdmin || user.role === "teacher")');
    expect(tableau).toContain("<AqSchoolManagement");
  });

  it("la section garde ses propres panneaux pour la direction", () => {
    const panneaux = gestion.split("\n").filter((ligne) => ligne.includes('school="ahl-alquran"'));
    expect(panneaux).toHaveLength(4);
    // Les quatre panneaux reçoivent le drapeau `admin` : fusionner les sections ne
    // change pas les droits, qui restent vérifiés panneau par panneau.
    for (const ligne of panneaux) expect(ligne).toContain(" admin");
  });
});

describe("les six registres demandés", () => {
  it("portent exactement les titres arabes attendus", () => {
    for (const titre of [
      '"سجل الرسوم الدراسية"',
      '"حضور المعلمين"',
      '"الجدول الأسبوعي"',
      '"الإنابة المؤقتة للمعلمين"',
      '"سجل التدقيق"',
      '"تبريرات بانتظار المعالجة"',
    ]) {
      expect(gestion).toContain(titre);
    }
  });

  it("affichent titre + une ligne de contexte + compteur", () => {
    expect(gestion.split("hint: w.hint").length - 1).toBe(6);
    // Six compteurs, un par registre (l'indentation évite de compter les `{ count: … }`
    // des libellés, qui contiennent le même mot).
    expect(gestion.split("\n      count: resumes.").length - 1).toBe(6);
  });

  it("deux lignes de chiffres au maximum, jamais une date de mise à jour", () => {
    expect(gestion.split("mergeMetrics(").length - 1).toBe(6);
    expect(gestion).toContain("from \"@/lib/section-nav\"");
    expect(gestion).not.toMatch(/آخر تحديث|lastUpdated|updatedAt/);
    expect(gestion).not.toContain("metrics: [");
  });

  it("un seul panneau ouvert à la fois, dans une hauteur courte", () => {
    expect(gestion.split('{section === "').length - 1).toBe(6);
    expect(gestion).toContain("max-h-[690px]");
    expect(gestion).toContain("overflow-y-auto");
    expect(gestion).toContain("<SectionNav items={items}");
  });
});

describe("les compteurs disent le périmètre réel", () => {
  it("chaque panneau publie ses chiffres", () => {
    for (const source of [presence, heures, tiberations]) {
      expect(source).toContain("onSummary?:");
      expect(source).toContain("onSummary?.");
    }
    expect(premiers("src/components/school-admin/replacements-panel.tsx")).toContain("onSummary?.");
    expect(premiers("src/components/school-admin/audit-panel.tsx")).toContain("onSummary?.");
  });

  it("le registre des frais a une source réelle, une recherche et des pages", () => {
    expect(registre).toContain("/api/admin/finance?school=ahl-alquran");
    expect(registre).toContain("filterRows(rows ?? [], recherche");
    expect(registre).toContain("pageSlice(filtres, pageCourante)");
    expect(registre).toContain("onSummary?.({ entries: rows.length, outstanding: impayes })");
  });

  it("aucun zéro inventé avant chargement : le repli vient des données de l'école", () => {
    expect(gestion).toContain("const repli = [");
    expect(gestion).toContain("mergeMetrics(\n        [");
  });
});

function premiers(chemin: string) {
  return lire(chemin);
}
