import { describe, expect, it } from "vitest";

import {
  EMPTY_FILTER,
  filterLabel,
  filterableTeachers,
  isFilterActive,
  scopeData,
  selectedStudentIds,
} from "@/lib/dashboard-filters";
import type { SchoolData } from "@/lib/types";

/**
 * V5-6.79 — filtres halaqa / enseignant du tableau de bord.
 *
 * Les données sont minimales et volontairement incomplètes : ce qui est testé
 * ici est la réduction du périmètre, pas le contenu des tables.
 */
function donnees(): SchoolData {
  return {
    students: [
      { id: 1, name: "Omar", classId: 10, teacherId: 100, status: "active" },
      { id: 2, name: "Mariam", classId: 10, teacherId: 200, status: "active" },
      { id: 3, name: "Yusuf", classId: 20, teacherId: 100, status: "active" },
    ],
    staff: [
      { id: 100, name: "Ustadh Bilal", role: "teacher", status: "active" },
      { id: 200, name: "Ustadha Aisha", role: "teacher", status: "archived" },
      { id: 300, name: "Office", role: "admin", status: "active" },
    ] as unknown as SchoolData["staff"],
    classes: [
      { id: 10, name: "Halaqa Uthman" },
      { id: 20, name: "Halaqa Ali" },
    ],
    attendance: [
      { id: 1, studentId: 1, date: "2026-11-24", status: "present" },
      { id: 2, studentId: 3, date: "2026-11-24", status: "absent" },
    ],
    payments: [
      { id: 11, studentId: 1, amount: 120, status: "paid" },
      { id: 12, studentId: 3, amount: 90, status: "pending" },
    ],
    paymentReminders: [
      { id: 21, paymentId: 11, channel: "email", status: "sent" },
      { id: 22, paymentId: 12, channel: "sms", status: "sent" },
    ],
    memorizations: [{ id: 31, studentId: 2, mastery: 80 }],
    revisions: [{ id: 41, studentId: 1, completedAt: null }],
    expenses: [{ id: 51, amount: 500 }],
    events: [{ id: 61, title: "Portes ouvertes" }],
  } as unknown as SchoolData;
}

describe("sélection des élèves", () => {
  it("sans filtre, rend les données telles quelles", () => {
    const data = donnees();
    expect(isFilterActive(EMPTY_FILTER)).toBe(false);
    expect(scopeData(data, EMPTY_FILTER)).toBe(data);
  });

  it("filtre par halaqa", () => {
    const ids = selectedStudentIds(donnees(), { classId: 10, staffId: null });
    expect([...ids].sort()).toEqual([1, 2]);
  });

  it("filtre par enseignant", () => {
    const ids = selectedStudentIds(donnees(), { classId: null, staffId: 100 });
    expect([...ids].sort()).toEqual([1, 3]);
  });

  it("croise les deux filtres", () => {
    const ids = selectedStudentIds(donnees(), { classId: 10, staffId: 200 });
    expect([...ids]).toEqual([2]);
  });
});

describe("réduction des données", () => {
  it("ne garde que les lignes des élèves retenus", () => {
    const reduit = scopeData(donnees(), { classId: 10, staffId: null });
    expect(reduit.students.map((s) => s.id)).toEqual([1, 2]);
    expect(reduit.attendance.map((row) => row.studentId)).toEqual([1]);
    expect(reduit.payments.map((row) => row.id)).toEqual([11]);
    expect(reduit.memorizations.map((row) => row.studentId)).toEqual([2]);
  });

  it("fait suivre les relances à leur facture", () => {
    // L'enseignant 100 suit les élèves 1 et 3 : les deux factures restent, donc
    // leurs deux relances. Ce qui compte, c'est qu'une relance orpheline (facture
    // hors périmètre) disparaisse — vérifié juste après.
    const reduit = scopeData(donnees(), { classId: null, staffId: 100 });
    expect(reduit.paymentReminders.map((row) => row.paymentId)).toEqual([11, 12]);

    const unSeul = scopeData(donnees(), { classId: 10, staffId: null });
    expect(unSeul.paymentReminders.map((row) => row.paymentId)).toEqual([11]);
  });

  it("n'attribue pas les dépenses et événements à un halaqa", () => {
    const reduit = scopeData(donnees(), { classId: 10, staffId: null });
    expect(reduit.expenses).toHaveLength(1);
    expect(reduit.events).toHaveLength(1);
  });

  it("ne copie pas les données d'origine mutées", () => {
    const data = donnees();
    scopeData(data, { classId: 20, staffId: null });
    expect(data.students).toHaveLength(3);
  });
});

describe("libellés", () => {
  it("nomme le halaqa et l'enseignant filtrés", () => {
    expect(filterLabel(donnees(), { classId: 10, staffId: 100 })).toBe("Halaqa Uthman · Ustadh Bilal");
    expect(filterLabel(donnees(), EMPTY_FILTER)).toBe("");
  });

  it("ne propose que des enseignants actifs", () => {
    expect(filterableTeachers(donnees()).map((row) => row.name)).toEqual(["Ustadh Bilal"]);
  });
});
