import { describe, expect, it } from "vitest";
import { adminSheet, attendanceOn, familySheet, rate, sumAmount, teacherSheet } from "@/lib/overview-sheet";
import type { SchoolData } from "@/lib/types";

/**
 * V5-6.63 — « La première diapositive doit donner une idée claire de l'école. »
 *
 * Ce que ces tests protègent, dans l'ordre d'importance :
 *
 *  1. **aucun chiffre inventé** — une mesure absente vaut `null` (« — » à l'écran),
 *     jamais `0`, qui se lirait comme un résultat ;
 *  2. chaque rôle voit ce qui le concerne — la direction l'école entière (dont le
 *     personnel et l'argent), l'enseignant ses classes et son pointage, la famille
 *     son enfant ;
 *  3. les montants restent en centimes et ne sont jamais confondus avec un nombre
 *     d'élèves.
 */

const TODAY = "2026-12-02";

type Row = Record<string, unknown>;

/** Une école minimale mais réelle : deux classes, trois élèves, deux enseignants. */
function school(overrides: Partial<Record<keyof SchoolData, unknown[]>> = {}): SchoolData {
  const base: Row = {
    students: [
      { id: 1, name: "Yusuf", status: "active", teacherId: 10, classId: 100, streak: 5, points: 600, memorizedPages: 12 },
      { id: 2, name: "Maryam", status: "active", teacherId: 10, classId: 100, streak: 2, points: 200, memorizedPages: 4 },
      { id: 3, name: "Bilal", status: "inactive", teacherId: 11, classId: 101, streak: 0, points: 0, memorizedPages: 0 },
    ],
    staff: [
      { id: 10, userId: 501, name: "Ustadh Anas", role: "teacher", status: "active" },
      { id: 11, userId: 502, name: "Ustadha Salma", role: "teacher", status: "active" },
      { id: 12, userId: null, name: "Office", role: "staff", status: "active" },
    ],
    classes: [
      { id: 100, name: "Ihsan", teacherId: 10, status: "active", capacity: 12, schedule: "Mon 16:00", room: "A1", meetingUrl: "https://meet.example/a" },
      { id: 101, name: "Itqan", teacherId: 11, status: "archived", capacity: 10, schedule: "Tue 17:00", room: "B2", meetingUrl: null },
    ],
    attendance: [
      { id: 1, studentId: 1, classId: 100, date: TODAY, status: "present" },
      { id: 2, studentId: 2, classId: 100, date: TODAY, status: "absent" },
      { id: 3, studentId: 2, classId: 100, date: "2026-11-30", status: "late" },
    ],
    payments: [
      { id: 1, studentId: 1, amount: 12000, status: "paid" },
      { id: 2, studentId: 2, amount: 8000, status: "pending" },
      { id: 3, studentId: 2, amount: 5000, status: "waived" },
    ],
    expenses: [
      { id: 1, amount: 3000, date: "2026-12-01", category: "Rent" },
      { id: 2, amount: 9999, date: "2026-10-01", category: "Old" },
    ],
    evaluations: [
      { id: 1, studentId: 1, teacherId: 10, status: "scheduled", scheduledFor: "2026-12-05" },
      { id: 2, studentId: 1, teacherId: 10, status: "completed", scheduledFor: "2026-11-20", score: 88, comments: "Clear madd." },
    ],
    assignments: [
      { id: 1, studentId: 1, teacherId: 10, status: "submitted" },
      { id: 2, studentId: 2, teacherId: 10, status: "assigned" },
    ],
    revisions: [
      { id: 1, studentId: 1, completedAt: null, scheduledFor: "2026-12-01" },
      { id: 2, studentId: 1, completedAt: "2026-11-30", scheduledFor: "2026-11-30" },
    ],
    dailyGoals: [
      { id: 1, studentId: 1, date: TODAY, memorizationTarget: 4, revisionTarget: 6, memorizedCompleted: 4, revisedCompleted: 3 },
    ],
    memorizations: [
      { id: 1, studentId: 1, mastery: 80, surahName: "Al-Mulk", fromAyah: 1, toAyah: 30 },
      { id: 2, studentId: 1, mastery: 60, surahName: "Yasin", fromAyah: 1, toAyah: 83 },
    ],
  };
  return { ...base, ...overrides } as unknown as SchoolData;
}

const SUMMARY = {
  totals: { approvedMinutes: 1830, pendingMinutes: 120, corrections: 2 },
  teachers: [{ teacherId: 10, approvedMinutes: 600, pendingMinutes: 0, corrections: 1 }],
};

describe("briques de calcul", () => {
  it("somme des montants sans jamais produire NaN", () => {
    expect(sumAmount([{ amount: 12000 }, { amount: 8000 }])).toBe(20000);
    expect(sumAmount([{ amount: 1000 }, { amount: null }, {}])).toBe(1000);
    expect(sumAmount([])).toBe(0);
  });

  it("un taux sans registre vaut null, pas zéro", () => {
    expect(rate(0, 0)).toBeNull();
    expect(rate(1, 0)).toBeNull();
    expect(rate(3, 4)).toBe(75);
  });

  it("les présences d'un jour comptent les retards comme présences", () => {
    const numbers = attendanceOn(school(), "2026-11-30");
    expect(numbers).toEqual({ present: 1, absent: 0, registered: 1, rate: 100 });
  });
});

describe("la direction voit l'école entière", () => {
  const numbers = adminSheet(school(), TODAY, SUMMARY);

  it("élèves, classes et personnel", () => {
    expect(numbers.learners).toEqual({ active: 2, total: 3, classes: 1 });
    expect(numbers.staff.teachers).toBe(2);
    expect(numbers.staff.activeStaff).toBe(3);
  });

  it("présence du jour", () => {
    expect(numbers.attendanceToday).toEqual({ present: 1, absent: 1, registered: 2, rate: 50 });
  });

  it("argent : encaissé, en attente (hors exonéré), dépenses du mois seulement", () => {
    expect(numbers.finance.received).toBe(12000);
    expect(numbers.finance.pending).toBe(8000);
    expect(numbers.finance.expensesThisMonth).toBe(3000);
  });

  it("heures et corrections viennent du résumé, et valent null tant qu'il n'est pas chargé", () => {
    expect(numbers.staff.hoursMinutes).toBe(1830);
    expect(numbers.staff.corrections).toBe(2);
    const loading = adminSheet(school(), TODAY, null);
    expect(loading.staff.hoursMinutes).toBeNull();
    expect(loading.staff.corrections).toBeNull();
  });

  it("travail en attente", () => {
    expect(numbers.work.evaluationsPending).toBe(1);
    // Deux devoirs existent, un seul est encore ouvert (« submitted » attend la
    // correction de l'enseignant, il n'est plus à faire par l'élève).
    expect(numbers.work.assignmentsOpen).toBe(1);
    expect(numbers.work.revisionsDue).toBe(1);
  });

  it("une école vide ne fait pas planter la vue d'ensemble", () => {
    const empty = adminSheet({} as SchoolData, TODAY, null);
    expect(empty.learners).toEqual({ active: 0, total: 0, classes: 0 });
    expect(empty.attendanceToday.rate).toBeNull();
    expect(empty.finance).toEqual({ received: 0, pending: 0, expensesThisMonth: 0 });
    expect(empty.staff.hoursMinutes).toBeNull();
  });
});

describe("l'enseignant voit sa journée", () => {
  const numbers = teacherSheet(school(), 10, TODAY, SUMMARY);

  it("ses classes actives seulement, avec leurs élèves et leur lien", () => {
    expect(numbers.classes).toHaveLength(1);
    expect(numbers.classes[0]).toMatchObject({ id: 100, name: "Ihsan", learners: 2, room: "A1" });
    expect(numbers.classes[0].meetingUrl).toContain("meet.example");
  });

  it("ses élèves, y compris ceux rattachés par la classe", () => {
    expect(numbers.learners).toBe(2);
  });

  it("sa présence du jour et ses heures", () => {
    expect(numbers.attendanceToday).toEqual({ present: 1, absent: 1, registered: 2, rate: 50 });
    expect(numbers.hoursMinutes).toBe(600);
    expect(numbers.corrections).toBe(1);
  });

  it("ce qui reste à corriger et à évaluer", () => {
    expect(numbers.toGrade).toBe(1);
    expect(numbers.evaluationsPending).toBe(1);
    // Côté enseignant, un devoir rendu reste du travail ouvert (il est à corriger).
    expect(numbers.assignmentsOpen).toBe(2);
  });

  it("un enseignant sans fiche obtient une feuille vide, pas une erreur", () => {
    const none = teacherSheet(school(), null, TODAY, SUMMARY);
    expect(none.classes).toEqual([]);
    expect(none.learners).toBe(0);
    expect(none.hoursMinutes).toBeNull();
  });

  it("un enseignant absent du résumé n'affiche pas 0 heure", () => {
    const other = teacherSheet(school(), 11, TODAY, SUMMARY);
    expect(other.hoursMinutes).toBeNull();
    expect(other.corrections).toBeNull();
  });
});

describe("la famille voit son enfant", () => {
  const numbers = familySheet(school(), 1, TODAY);

  it("l'objectif du jour", () => {
    expect(numbers.goal).toEqual({ memorizedCompleted: 4, memorizationTarget: 4, revisedCompleted: 3, revisionTarget: 6 });
    expect(numbers.goalCompletion).toBe(70);
  });

  it("présence, devoirs et révisions dus", () => {
    expect(numbers.attendanceRate).toBe(100);
    expect(numbers.sessions).toBe(1);
    // « submitted » n'est plus un devoir ouvert ; celui de Maryam l'est encore.
    expect(numbers.openAssignments).toBe(0);
    expect(familySheet(school(), 2, TODAY).openAssignments).toBe(1);
    expect(numbers.revisionsDue).toBe(1);
  });

  it("le dernier retour et la prochaine évaluation", () => {
    expect(numbers.latestFeedback).toMatchObject({ surahName: undefined, score: 88, comments: "Clear madd." });
    expect(numbers.nextEvaluation?.scheduledFor).toBe("2026-12-05");
    expect(numbers.mastery).toBe(70);
  });

  it("un enfant sans objectif ni historique n'invente rien", () => {
    const empty = familySheet(school(), 3, TODAY);
    expect(empty.goal).toBeNull();
    expect(empty.goalCompletion).toBeNull();
    expect(empty.attendanceRate).toBeNull();
    expect(empty.mastery).toBeNull();
    expect(empty.nextEvaluation).toBeNull();
  });
});
