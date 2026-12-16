import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { aqAdminSheet, aqStudentSheet, aqTeacherSheet, part, shift, upcomingTasks } from "@/lib/aq-overview";
import type { AqData, AqUser } from "@/lib/ahl-alquran/types";

/**
 * V5-6.64 — La vue d'ensemble d'Ahl Al-Quran et la réduction de son menu.
 *
 * Deux familles de garanties, comme pour le lot jumeau d'Otrojah : les chiffres
 * (aucune mesure inventée, chaque rôle voit son périmètre) et la carte (une entrée
 * par question, anciennes adresses toujours valables).
 */

const TODAY = "2026-12-02";

const student = (id: number, name: string): AqUser => ({
  id, name, email: `${id}@example.org`, role: "student", phone: null, notes: null,
  canManageHalaqas: false, status: "active", language: "ar", createdAt: "2026-09-01",
});

function aq(): AqData {
  return {
    halaqas: [
      { id: 1, name: "حلقة الفجر", schedule: "Mon 06:00", description: null, deliveryMode: "onsite", meetingUrl: null, whiteboardUrl: null, status: "active", createdBy: 9, createdAt: "", updatedAt: "" },
      { id: 2, name: "حلقة العصر", schedule: "Wed 17:00", description: null, deliveryMode: "online", meetingUrl: "https://meet.example/b", whiteboardUrl: null, status: "archived", createdBy: 9, createdAt: "", updatedAt: "" },
    ],
    halaqaTeachers: [
      { id: 1, halaqaId: 1, teacherId: 7, assignedAt: "" },
      { id: 2, halaqaId: 2, teacherId: 8, assignedAt: "" },
    ],
    enrollments: [
      { id: 1, halaqaId: 1, halaqaName: "حلقة الفجر", studentId: 11, status: "active", transferredToHalaqaId: null, transferredToName: null, note: null, enrolledAt: "", endedAt: null },
      { id: 2, halaqaId: 1, halaqaName: "حلقة الفجر", studentId: 12, status: "active", transferredToHalaqaId: null, transferredToName: null, note: null, enrolledAt: "", endedAt: null },
      { id: 3, halaqaId: 2, halaqaName: "حلقة العصر", studentId: 13, status: "removed", transferredToHalaqaId: null, transferredToName: null, note: null, enrolledAt: "", endedAt: null },
    ],
    teachers: [{ ...student(7, "Ustadh"), role: "teacher" }],
    students: [student(11, "Yusuf"), student(12, "Maryam"), student(13, "Bilal")],
    attendance: [
      { id: 1, halaqaId: 1, halaqaName: "حلقة الفجر", studentId: 11, recordedBy: 7, date: TODAY, status: "present", createdAt: "" },
      { id: 2, halaqaId: 1, halaqaName: "حلقة الفجر", studentId: 12, recordedBy: 7, date: TODAY, status: "absent", createdAt: "" },
      { id: 3, halaqaId: 1, halaqaName: "حلقة الفجر", studentId: 11, recordedBy: 7, date: "2026-11-25", status: "late", createdAt: "" },
      { id: 4, halaqaId: 2, halaqaName: "حلقة العصر", studentId: 13, recordedBy: 8, date: TODAY, status: "present", createdAt: "" },
    ],
    progress: [
      { id: 1, halaqaId: 1, halaqaName: "حلقة الفجر", studentId: 11, teacherId: 7, type: "hifz", surah: "الملك", fromAyah: 1, toAyah: 14, pages: 1, rating: "excellent", notes: null, date: TODAY, createdAt: "" },
      { id: 2, halaqaId: 1, halaqaName: "حلقة الفجر", studentId: 11, teacherId: 7, type: "morajaa", surah: "يس", fromAyah: 1, toAyah: 20, pages: 2, rating: "good", notes: null, date: "2026-11-01", createdAt: "" },
    ],
    evaluations: [
      { id: 1, halaqaId: 1, halaqaName: "حلقة الفجر", studentId: 11, teacherId: 7, passage: "الملك 1-14", score: 80, rating: "excellent", feedback: "", date: TODAY, createdAt: "" },
      { id: 2, halaqaId: 1, halaqaName: "حلقة الفجر", studentId: 12, teacherId: 7, passage: "يس 1-20", score: 90, rating: "excellent", feedback: "", date: TODAY, createdAt: "" },
    ],
    tasks: [
      { id: 1, halaqaId: 1, halaqaName: "حلقة الفجر", studentId: 11, teacherId: 7, type: "hifz", title: "حفظ الملك", passage: "الملك 1-14", instructions: null, dueDate: "2026-12-05", status: "pending", studentNote: null, completedAt: null, createdAt: "" },
      { id: 2, halaqaId: 1, halaqaName: "حلقة الفجر", studentId: 11, teacherId: 7, type: "hifz", title: "مراجعة يس", passage: "يس 1-20", instructions: null, dueDate: null, status: "pending", studentNote: null, completedAt: null, createdAt: "" },
      { id: 3, halaqaId: 1, halaqaName: "حلقة الفجر", studentId: 11, teacherId: 7, type: "hifz", title: "قديم", passage: "الفاتحة", instructions: null, dueDate: "2026-11-01", status: "completed", studentNote: null, completedAt: "2026-11-01", createdAt: "" },
      { id: 4, halaqaId: 1, halaqaName: "حلقة الفجر", studentId: 12, teacherId: 7, type: "morajaa", title: "مراجعة", passage: "يس", instructions: null, dueDate: "2026-12-03", status: "pending", studentNote: null, completedAt: null, createdAt: "" },
    ],
  } as unknown as AqData;
}

describe("briques", () => {
  it("une part sans total vaut null, jamais zéro", () => {
    expect(part(0, 0)).toBeNull();
    expect(part(2, 4)).toBe(50);
  });

  it("décale une date ISO sans dépendre du fuseau", () => {
    expect(shift("2026-12-02", -6)).toBe("2026-11-26");
    expect(shift("2026-03-01", -1)).toBe("2026-02-28");
    expect(shift("pas-une-date", -1)).toHaveLength(10); // jamais d'exception, jamais de date inventée
  });
});

describe("la direction voit l'école", () => {
  const numbers = aqAdminSheet(aq(), TODAY);

  it("halaqas actives et archivées", () => {
    expect(numbers.halaqas).toEqual({ active: 1, archived: 1 });
  });

  it("élèves inscrits, sans halaqa, et enseignants", () => {
    expect(numbers.people.students).toBe(3);
    expect(numbers.people.teachers).toBe(1);
    expect(numbers.people.enrolled).toBe(2);
    expect(numbers.people.unassigned).toBe(1);
  });

  it("assiduité du jour, toutes halaqas confondues", () => {
    expect(numbers.attendance).toEqual({ records: 3, present: 2, rate: 67 });
  });

  it("travail et moyennes", () => {
    expect(numbers.work.pendingTasks).toBe(3);
    expect(numbers.work.completedTasks).toBe(1);
    expect(numbers.work.evaluations).toBe(2);
    expect(numbers.work.averageScore).toBe(85);
  });

  it("séances des sept derniers jours", () => {
    expect(numbers.progress.total).toBe(2);
    expect(numbers.progress.last7).toBe(1);
  });

  it("une école vide ne casse rien", () => {
    const empty = aqAdminSheet({} as AqData, TODAY);
    expect(empty.attendance.rate).toBeNull();
    expect(empty.work.averageScore).toBeNull();
    expect(empty.people.unassigned).toBe(0);
  });
});

describe("l'enseignant voit son périmètre", () => {
  it("ses élèves et l'assiduité de ses halaqas seulement", () => {
    const mine = aqTeacherSheet(aq(), 7, TODAY);
    expect(mine.people.students).toBe(2);
    expect(mine.attendance).toEqual({ records: 2, present: 1, rate: 50 });
    expect(mine.work.pendingTasks).toBe(3);
  });

  it("un enseignant d'une halaqa archivée ne voit pas celle des autres", () => {
    const other = aqTeacherSheet(aq(), 8, TODAY);
    expect(other.people.students).toBe(0);
    expect(other.attendance).toEqual({ records: 1, present: 1, rate: 100 });
  });

  it("un enseignant sans halaqa obtient des zéros mesurés, pas une erreur", () => {
    const none = aqTeacherSheet(aq(), 999, TODAY);
    expect(none.halaqas).toEqual({ active: 0, archived: 0 });
    expect(none.attendance.rate).toBeNull();
  });
});

describe("l'élève voit sa journée", () => {
  const numbers = aqStudentSheet(aq(), 11, TODAY);

  it("ses tâches, son assiduité, ses séances", () => {
    expect(numbers.work.pendingTasks).toBe(2);
    expect(numbers.work.completedTasks).toBe(1);
    expect(numbers.attendance).toEqual({ records: 2, present: 2, rate: 100 });
    expect(numbers.progress.total).toBe(2);
  });

  it("ses prochaines tâches, la plus proche d'abord, sans échéance en dernier", () => {
    const tasks = upcomingTasks(aq(), 11, 5);
    expect(tasks.map((task) => task.id)).toEqual([1, 2]);
    expect(upcomingTasks(aq(), 13, 5)).toEqual([]);
  });
});

describe("la carte d'Ahl Al-Quran", () => {
  const dashboard = readFileSync(join(process.cwd(), "src/components/ahl-alquran/aq-dashboard.tsx"), "utf8");

  it("ouvre sur la vue d'ensemble, plus sur les halaqas", () => {
    expect(dashboard).toContain('useState<MainSection>("overview")');
    expect(dashboard).toContain('{ id: "overview", label: t("nav.overview")');
  });

  it("ne propose plus le centre de contrôle comme diapositive", () => {
    expect(dashboard).not.toContain('id: "control-center"');
    expect(dashboard).not.toContain('href: "/admin/overview?school=ahl-alquran"');
  });

  it("une entrée par question : personnes, apprentissage, finance", () => {
    expect(dashboard).toContain('{ id: "people"');
    expect(dashboard).toContain('{ id: "learning"');
    const menu = dashboard.slice(dashboard.indexOf("const navItems"), dashboard.indexOf("];", dashboard.indexOf("const navItems")));
    for (const id of ["teachers", "students", "tasks", "progress", "attendance", "school-management"]) {
      expect(menu).not.toContain(`id: "${id}"`);
    }
  });

  it("les anciennes sections restent atteignables comme onglets", () => {
    for (const id of ['{ id: "students",', '{ id: "teachers",', '{ id: "tasks",', '{ id: "progress",', '{ id: "attendance",']) {
      expect(dashboard).toContain(id);
    }
    expect(dashboard).toContain('section === "people" && peopleTab === "teachers"');
    expect(dashboard).toContain('section === "learning" && learningTab === "progress"');
  });

  it("le premier écran lit la même route financière que le registre des frais", () => {
    const overview = readFileSync(join(process.cwd(), "src/components/ahl-alquran/aq-overview.tsx"), "utf8");
    expect(overview).toContain("/api/admin/finance?school=ahl-alquran");
    // Aucun montant en dur : les deux tuiles restent « — » tant que la réponse n'est pas là.
    expect(overview).toContain('finance ? money(finance.received) : "—"');
    expect(overview).toContain('finance ? money(finance.outstanding) : "—"');
  });
});
