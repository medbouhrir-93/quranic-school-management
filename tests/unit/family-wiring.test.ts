import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { tr } from "@/i18n";
import { DEFAULT_PERMISSIONS } from "@/lib/permissions";

/**
 * V5-6.75 — Le branchement, et les deux promesses de la vague.
 *
 *  · **Aucune nouvelle navigation.** Les familles vivent sous l'annuaire des
 *    élèves, là où la question se pose.
 *  · **Aucun texte brut.** Les libellés existent en trois langues.
 *
 * Et une troisième, propre à ce lot : **le second parent existe vraiment** —
 * un tuteur lié à une famille voit les enfants de cette famille, dans les trois
 * endroits qui décident de ce qu'un parent peut lire.
 */

const racine = process.cwd();
const lire = (relatif: string) => readFileSync(join(racine, relatif), "utf8");

describe("le panneau des familles", () => {
  const panneau = lire("src/components/families/family-panel.tsx");

  it("est monté sous l'annuaire des élèves, et nulle part ailleurs", () => {
    expect(lire("src/components/views/students.tsx")).toContain("<FamilyPanel");
    // La navigation garde ses entrées : « cercle familial » existait, il n'a pas
    // été doublé d'une entrée « familles ».
    expect(lire("src/lib/navigation.ts")).not.toContain("families");
    expect(lire("src/lib/navigation.ts")).not.toContain("FamilyPanel");
  });

  it("n'apparaît que pour la direction", () => {
    expect(lire("src/components/views/students.tsx")).toContain('user.role === "admin" && <FamilyPanel');
  });

  it("porte les quatre gestes du lot, et rien de destructeur", () => {
    for (const geste of ['"create"', '"add-guardian"', '"link-aq"', '"import-apply"']) {
      expect(panneau, geste).toContain(geste);
    }
    // On n'efface pas une famille : on la quitte. Le panneau ne supprime rien.
    expect(panneau).not.toContain("deleteFamily");
  });

  it("demande une prévisualisation avant d'appliquer un import", () => {
    expect(panneau).toContain('"import-preview"');
    expect(panneau).toContain("disabled={!apercu}");
  });
});

describe("la facturation de la famille (V5-6.76)", () => {
  const facturation = lire("src/components/families/family-billing-panel.tsx");

  it("vit dans la famille dépliée, pas dans un nouvel écran", () => {
    expect(lire("src/components/families/family-panel.tsx")).toContain("<FamilyBillingPanel");
    expect(lire("src/lib/navigation.ts")).not.toContain("billing");
    expect(lire("src/lib/navigation.ts")).not.toContain("facturation");
  });

  it("porte les quatre gestes de l'argent, et aucun geste destructeur", () => {
    for (const geste of ['"adjustment-add"', '"adjustment-void"', '"merge"', '"rule-save"']) {
      expect(facturation, geste).toContain(geste);
    }
    // Un geste s'annule ; il ne se supprime pas.
    expect(facturation).not.toContain("adjustment-delete");
  });

  it("exige `finance.edit` côté écran, et la route le revérifie", () => {
    expect(lire("src/components/families/family-panel.tsx")).toContain("peutModifier={peutFacturer}");
    expect(lire("src/components/families/family-panel.tsx")).toContain('allows("finance.edit")');
    const route = lire("src/app/api/admin/families/route.ts");
    expect(route).toContain('const besoin: "students.edit" | "finance.edit"');
    expect(route).toContain('"finance.edit" : "students.edit"');
    expect(route).toContain('authorize("finance.view")');
  });

  it("ne montre les règles et les gestes qu'à qui peut lire l'argent", () => {
    const route = lire("src/app/api/admin/families/route.ts");
    expect(route).toContain('holdsPermission(auth.user, "otrojah", "finance.view")');
    expect(route).toContain("rules: finances ? await listDiscountRules");
  });
});

describe("la route des familles", () => {
  const route = lire("src/app/api/admin/families/route.ts");

  it("exige le droit d'inscrire un élève, pas celui de gérer le personnel", () => {
    expect(route).toContain('authorize("students.edit")');
    expect(route).toContain("students.edit");
    expect(route).toContain("Financial access required.");
  });

  it("ne fait confiance ni au rôle ni au corps de la requête", () => {
    expect(route).toContain("getCurrentUser()");
    expect(route).toContain("switch (body.action)");
    expect(route).toContain("nombre(body.familyId)");
  });
});

describe("le second parent, dans les trois endroits qui décident", () => {
  it("l'accès direct reconnaît un tuteur de la famille", () => {
    const acces = lire("src/lib/student-access.ts");
    expect(acces).toContain("guardianStudentIds");
    expect(acces).toContain("estMonEnfant");
    // Le périmètre des listes (studio, exports, tableaux de bord) aussi.
    expect(acces).toContain("const parFamille = await guardianStudentIds(user.id)");
  });

  it("le périmètre de lecture du tableau de bord accepte les enfants confiés", () => {
    const portee = lire("src/lib/data-scope.ts");
    expect(portee).toContain("familyStudentIds?: number[]");
    expect(portee).toContain("scope.familyStudentIds?.includes(student.id)");
    expect(lire("src/lib/data.ts")).toContain("scope.familyStudentIds = await guardianStudentIds(user.id)");
  });

  it("la lecture générique des ressources suit la même règle", () => {
    expect(lire("src/app/api/resources/[resource]/route.ts")).toContain("row.parentId === user.id || parFamille.has(row.id)");
  });

  it("le tableau de bord ne refiltre plus les enfants d'un parent sur `parentId` seul", () => {
    const app = lire("src/components/dashboard-app.tsx");
    expect(app).not.toContain('return data.students.filter((student) => student.parentId === user.id);');
  });
});

describe("les droits", () => {
  it("n'ajoute aucune permission : une famille s'inscrit avec `students.edit`", () => {
    expect(DEFAULT_PERMISSIONS.teacher).toContain("students.view");
    expect(DEFAULT_PERMISSIONS.teacher).not.toContain("students.edit");
    expect(DEFAULT_PERMISSIONS.parent).not.toContain("students.edit");
  });
});

describe("les libellés, en trois langues", () => {
  it("traduit les clés du panneau", () => {
    for (const cle of ["Families", "New family", "Add a guardian", "Import families", "Ahl Al-Quran account", "Family name", "The whole family"]) {
      expect(tr("fr", cle), cle).not.toBe(cle);
      expect(tr("ar", cle), cle).not.toBe(cle);
      expect(tr("en", cle), cle).toBe(cle);
    }
  });

  it("traduit les liens de parenté, au lieu de les écrire en français", () => {
    for (const cle of ["Father", "Mother", "Legal guardian", "Other"]) {
      expect(tr("fr", cle), cle).not.toBe(cle);
      expect(tr("ar", cle), cle).not.toBe(cle);
    }
    // Aucun libellé de rôle écrit en dur dans le composant.
    const panneau = lire("src/components/families/family-panel.tsx");
    expect(panneau).not.toContain('father: "Père"');
    expect(panneau).toContain("ROLE_KEY");
  });

  it("traduit la facturation de la famille", () => {
    // « Allocation » s'écrit pareil en français et en anglais : le dictionnaire
    // le dit explicitement, donc la clé est traduite sans changer de mot.
    for (const cle of ["Family invoice", "Sibling discounts", "Net due", "Carried credit", "Merge into another family", "Scholarship", "Statement (CSV)"]) {
      expect(tr("fr", cle), cle).not.toBe(cle);
      expect(tr("ar", cle), cle).not.toBe(cle);
    }
  });

  it("traduit aussi les mots qui ne changent pas d'une langue à l'autre", () => {
    expect(tr("fr", "Allocation")).toBe("Allocation");
    expect(tr("ar", "Allocation")).not.toBe("Allocation");
  });

  it("traduit les phrases de refus du panneau", () => {
    for (const cle of ["Could not create the family.", "Could not import the file.", "No AHL".replace("AHL", "Ahl") + " Al-Quran account matches."]) {
      expect(tr("fr", cle), cle).not.toBe(cle);
      expect(tr("ar", cle), cle).not.toBe(cle);
    }
  });
});
