/**
 * V5-6.64 — La vue d'ensemble d'Ahl Al-Quran, par rôle — pendant du 6.63 côté Otrojah.
 *
 * Le constat était le même : un élève ouvrait trois diapositives (més tâches, mon
 * progrès, ma présence) pour décrire une seule réalité, un enseignant n'avait aucun
 * écran qui résumât sa journée, et la direction avait deux tableaux de bord.
 *
 * Ici, comme ailleurs dans le projet : **fenêtres réelles uniquement**. Aucune
 * mesure inventée ; ce qui n'existe pas encore vaut `null` et s'affiche « — ».
 * Module pur (pas de React, pas de base) : testé par `tests/unit/aq-overview.test.ts`.
 */

import type { AqData } from "./ahl-alquran/types";

/** Part en pourcentage arrondie, ou `null` quand rien n'est mesurable. */
export function part(part_: number, total: number): number | null {
  if (!Number.isFinite(part_) || !Number.isFinite(total) || total <= 0) return null;
  return Math.round((part_ / total) * 100);
}

const present = (status: string) => status === "present" || status === "late";

export type AqNumbers = {
  halaqas: { active: number; archived: number };
  people: { students: number; teachers: number; enrolled: number; unassigned: number };
  attendance: { records: number; present: number; rate: number | null };
  work: { pendingTasks: number; completedTasks: number; evaluations: number; averageScore: number | null };
  progress: { total: number; last7: number };
};

/** Périmètre d'assiduité : tout, une halaqa, un élève. */
function attendanceOf(data: AqData, filter: (row: AqData["attendance"][number]) => boolean) {
  const rows = (data.attendance ?? []).filter(filter);
  const ok = rows.filter((row) => present(row.status)).length;
  return { records: rows.length, present: ok, rate: part(ok, rows.length) };
}

function workOf(data: AqData, filter: (row: AqData["evaluations"][number]) => boolean) {
  const evaluations = (data.evaluations ?? []).filter(filter);
  const scores = evaluations.map((row) => Number(row.score)).filter((score) => Number.isFinite(score) && score > 0);
  return {
    evaluations: evaluations.length,
    averageScore: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null,
  };
}

/** L'école vue par la direction : halaqas, monde, assiduité, travail en attente. */
export function aqAdminSheet(data: AqData, today: string): AqNumbers {
  const halaqas = data.halaqas ?? [];
  const enrollments = (data.enrollments ?? []).filter((row) => row.status === "active");
  const enrolled = new Set(enrollments.map((row) => row.studentId));
  const students = data.students ?? [];
  const evaluations = workOf(data, () => true);
  return {
    halaqas: { active: halaqas.filter((row) => row.status === "active").length, archived: halaqas.filter((row) => row.status === "archived").length },
    people: {
      students: students.length,
      teachers: (data.teachers ?? []).length,
      enrolled: enrolled.size,
      unassigned: students.filter((student) => !enrolled.has(student.id)).length,
    },
    attendance: attendanceOf(data, (row) => row.date === today),
    work: {
      pendingTasks: (data.tasks ?? []).filter((row) => row.status === "pending").length,
      completedTasks: (data.tasks ?? []).filter((row) => row.status === "completed").length,
      evaluations: evaluations.evaluations,
      averageScore: evaluations.averageScore,
    },
    progress: {
      total: (data.progress ?? []).length,
      last7: (data.progress ?? []).filter((row) => row.date >= shift(today, -6)).length,
    },
  };
}

/** La journée vue par un enseignant : ses halaqas, ses élèves, son assiduité. */
export function aqTeacherSheet(data: AqData, teacherId: number, today: string): AqNumbers {
  const myHalaqas = (data.halaqaTeachers ?? []).filter((row) => row.teacherId === teacherId).map((row) => row.halaqaId);
  const halaqas = (data.halaqas ?? []).filter((row) => myHalaqas.includes(row.id));
  const learners = new Set((data.enrollments ?? []).filter((row) => row.halaqaId !== null && myHalaqas.includes(row.halaqaId) && row.status === "active").map((row) => row.studentId));
  const inScope = (halaqaId: number | null) => halaqaId !== null && myHalaqas.includes(halaqaId);
  const evaluations = workOf(data, (row) => inScope(row.halaqaId));
  return {
    halaqas: { active: halaqas.filter((row) => row.status === "active").length, archived: halaqas.filter((row) => row.status === "archived").length },
    people: { students: learners.size, teachers: 1, enrolled: learners.size, unassigned: 0 },
    attendance: attendanceOf(data, (row) => inScope(row.halaqaId) && row.date === today),
    work: {
      pendingTasks: (data.tasks ?? []).filter((row) => row.status === "pending" && inScope(row.halaqaId)).length,
      completedTasks: (data.tasks ?? []).filter((row) => row.status === "completed" && inScope(row.halaqaId)).length,
      evaluations: evaluations.evaluations,
      averageScore: evaluations.averageScore,
    },
    progress: {
      total: (data.progress ?? []).filter((row) => inScope(row.halaqaId)).length,
      last7: (data.progress ?? []).filter((row) => inScope(row.halaqaId) && row.date >= shift(today, -6)).length,
    },
  };
}

/** L'élève vu par lui-même : ses tâches, son assiduité, ses dernières séances. */
export function aqStudentSheet(data: AqData, studentId: number, today: string): AqNumbers {
  const mine = (data.tasks ?? []).filter((row) => row.studentId === studentId);
  const evaluations = workOf(data, (row) => row.studentId === studentId);
  return {
    halaqas: { active: (data.enrollments ?? []).filter((row) => row.studentId === studentId && row.status === "active").length, archived: 0 },
    people: { students: 1, teachers: 0, enrolled: 1, unassigned: 0 },
    attendance: attendanceOf(data, (row) => row.studentId === studentId),
    work: {
      pendingTasks: mine.filter((row) => row.status === "pending").length,
      completedTasks: mine.filter((row) => row.status === "completed").length,
      evaluations: evaluations.evaluations,
      averageScore: evaluations.averageScore,
    },
    progress: {
      total: (data.progress ?? []).filter((row) => row.studentId === studentId).length,
      last7: (data.progress ?? []).filter((row) => row.studentId === studentId && row.date >= shift(today, -6)).length,
    },
  };
}

/** Les tâches d'un élève, les plus proches d'abord (échéance vide en dernier). */
export function upcomingTasks(data: AqData, studentId: number, limit = 3) {
  return (data.tasks ?? [])
    .filter((row) => row.studentId === studentId && row.status === "pending")
    .slice()
    .sort((a, b) => String(a.dueDate ?? "9999-12-31").localeCompare(String(b.dueDate ?? "9999-12-31")))
    .slice(0, limit);
}

/** Décalage d'une date ISO de `days` jours (sans dépendre du fuseau). */
export function shift(date: string, days: number): string {
  const [year, month, day] = date.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return date.slice(0, 10);
  const stamp = Date.UTC(year, month - 1, day) + days * 86400000;
  return new Date(stamp).toISOString().slice(0, 10);
}
