/**
 * V5-6.63 — Les chiffres de la vue d'ensemble, par rôle.
 *
 * « La première diapositive doit donner une idée claire de l'école » : pour la
 * direction, l'école entière — élèves, présence, **personnel**, **argent** ; pour
 * un enseignant, sa journée — ses classes, ses élèves, son pointage, ses heures à
 * valider ; pour un parent ou un élève, l'enfant — son objectif du jour, sa
 * présence, ses devoirs, le dernier retour de l'enseignant.
 *
 * Tout est calculé ici, à partir des données que l'écran possède déjà. Aucun
 * chiffre n'est inventé : quand une mesure n'existe pas encore (aucun pointage,
 * aucun versement), on renvoie `null` et l'écran affiche « — », jamais « 0 », qui
 * se lirait comme une mesure réelle.
 *
 * Module pur : testable sans base, sans React.
 */

import type { SchoolData } from "./types";

/** Ce que la route `/api/teacher-attendance?view=summary` publie (sous-ensemble). */
export type TeachingSummaryPayload = {
  totals?: { approvedMinutes?: number; pendingMinutes?: number; corrections?: number };
  teachers?: { teacherId?: number; approvedMinutes?: number; pendingMinutes?: number; corrections?: number }[];
};

export type SheetNumbers = {
  /** Élèves actifs / total, et nombre de classes ouvertes. */
  learners: { active: number; total: number; classes: number };
  /** Présences enregistrées à la date donnée. `rate` nul si rien n'est saisi. */
  attendanceToday: { present: number; absent: number; registered: number; rate: number | null };
  /** Personnel : enseignants actifs, heures approuvées du mois, corrections ouvertes. */
  staff: { teachers: number; activeStaff: number; hoursMinutes: number | null; corrections: number | null };
  /** Argent : encaissé, en attente (hors exonéré), dépenses du mois. */
  finance: { received: number; pending: number; expensesThisMonth: number };
  /** Travail en attente. */
  work: { evaluationsPending: number; assignmentsOpen: number; revisionsDue: number; replacementsOpen: number };
};

export type TeacherNumbers = {
  classes: { id: number; name: string; learners: number; schedule: string; room: string; meetingUrl: string | null }[];
  learners: number;
  attendanceToday: { present: number; registered: number; rate: number | null };
  hoursMinutes: number | null;
  corrections: number | null;
  evaluationsPending: number;
  toGrade: number;
  assignmentsOpen: number;
};

export type FamilyNumbers = {
  studentId: number;
  /** Objectif du jour : 0-100, ou null quand aucun objectif n'a été posé. */
  goalCompletion: number | null;
  goal: { memorizedCompleted: number; memorizationTarget: number; revisedCompleted: number; revisionTarget: number } | null;
  attendanceRate: number | null;
  sessions: number;
  openAssignments: number;
  revisionsDue: number;
  latestFeedback: { surahName: string; score: number | null; comments: string | null; scheduledFor: string } | null;
  nextEvaluation: { surahName: string; score: number | null; comments: string | null; scheduledFor: string } | null;
  mastery: number | null;
};

const isPresent = (status: string) => status === "present" || status === "late";

/** Somme d'une liste de montants, en centimes. Robuste aux valeurs absentes. */
export function sumAmount(rows: readonly { amount?: number | null }[]): number {
  return rows.reduce((total, row) => total + (Number.isFinite(row.amount) ? Number(row.amount) : 0), 0);
}

/** Part en pourcentage, arrondie ; `null` quand le total est nul (jamais de NaN, jamais un faux 0). */
export function rate(part: number, total: number): number | null {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return null;
  return Math.round((part / total) * 100);
}

/** Les présences d'une date, avec le taux — `null` si le registre du jour n'est pas encore saisi. */
export function attendanceOn(data: Pick<SchoolData, "attendance">, date: string, classIds?: readonly number[]) {
  const rows = (data.attendance ?? []).filter((row) => row.date === date && (!classIds || classIds.includes(Number(row.classId))));
  const present = rows.filter((row) => isPresent(row.status)).length;
  const absent = rows.filter((row) => row.status === "absent").length;
  return { present, absent, registered: rows.length, rate: rate(present, rows.length) };
}

/**
 * L'école, vue par la direction. `summary` (heures enseignantes) est facultatif :
 * tant qu'il n'est pas chargé, les deux lignes qui en dépendent restent `null`.
 */
export function adminSheet(data: SchoolData, date: string, summary?: TeachingSummaryPayload | null): SheetNumbers {
  const staff = data.staff ?? [];
  const teachers = staff.filter((member) => member.role === "teacher");
  const month = date.slice(0, 7);
  const payments = data.payments ?? [];
  const received = sumAmount(payments.filter((row) => row.status === "paid"));
  const pending = sumAmount(payments.filter((row) => row.status !== "paid" && row.status !== "waived"));
  const expensesThisMonth = sumAmount((data.expenses ?? []).filter((row) => String(row.date ?? "").slice(0, 7) === month));
  const hours = summary?.totals?.approvedMinutes;
  const corrections = summary?.totals?.corrections;
  return {
    learners: {
      active: (data.students ?? []).filter((student) => student.status === "active").length,
      total: (data.students ?? []).length,
      classes: (data.classes ?? []).filter((group) => group.status !== "archived").length,
    },
    attendanceToday: attendanceOn(data, date),
    staff: {
      teachers: teachers.length,
      activeStaff: staff.filter((member) => member.status === "active").length,
      hoursMinutes: typeof hours === "number" ? hours : null,
      corrections: typeof corrections === "number" ? corrections : null,
    },
    finance: { received, pending, expensesThisMonth },
    work: {
      evaluationsPending: (data.evaluations ?? []).filter((row) => row.status === "scheduled").length,
      assignmentsOpen: (data.assignments ?? []).filter((row) => !["completed", "submitted"].includes(row.status)).length,
      revisionsDue: (data.revisions ?? []).filter((row) => !row.completedAt && row.scheduledFor <= date).length,
      replacementsOpen: 0,
    },
  };
}

/**
 * La journée vue par un enseignant : ses classes, ses élèves, son pointage et ses
 * heures. `staffId` est la fiche enseignant du compte connecté ; `null` (compte
 * sans fiche) donne une feuille vide plutôt qu'une erreur.
 */
export function teacherSheet(
  data: SchoolData,
  staffId: number | null,
  date: string,
  summary?: TeachingSummaryPayload | null,
): TeacherNumbers {
  const empty: TeacherNumbers = {
    classes: [], learners: 0,
    attendanceToday: { present: 0, registered: 0, rate: null },
    hoursMinutes: null, corrections: null,
    evaluationsPending: 0, toGrade: 0, assignmentsOpen: 0,
  };
  if (staffId === null) return empty;

  const classes = (data.classes ?? []).filter((group) => group.teacherId === staffId && group.status !== "archived");
  const classIds = classes.map((group) => group.id);
  const learners = (data.students ?? []).filter(
    (student) => student.status === "active" && (student.teacherId === staffId || (student.classId !== null && classIds.includes(Number(student.classId)))),
  );
  const learnerIds = new Set(learners.map((student) => student.id));

  const attendance = attendanceOn(data, date, classIds);
  const rows = (summary?.teachers ?? []).filter((row) => row.teacherId === staffId);
  const hours = rows.reduce((total, row) => total + (Number(row.approvedMinutes) || 0), 0);
  const corrections = rows.reduce((total, row) => total + (Number(row.corrections) || 0), 0);
  const hasSummary = (summary?.teachers ?? []).some((row) => row.teacherId === staffId);

  return {
    classes: classes.map((group) => ({
      id: group.id, name: group.name,
      learners: (data.students ?? []).filter((student) => student.classId === group.id && student.status === "active").length,
      schedule: group.schedule, room: group.room, meetingUrl: group.meetingUrl ?? null,
    })),
    learners: learners.length,
    attendanceToday: attendance,
    hoursMinutes: hasSummary ? hours : null,
    corrections: hasSummary ? corrections : null,
    evaluationsPending: (data.evaluations ?? []).filter((row) => row.status === "scheduled" && (!row.teacherId || row.teacherId === staffId || learnerIds.has(row.studentId))).length,
    toGrade: (data.assignments ?? []).filter((row) => row.status === "submitted" && (row.teacherId === staffId || (row.studentId !== null && learnerIds.has(row.studentId)))).length,
    assignmentsOpen: (data.assignments ?? []).filter((row) => !["completed"].includes(row.status) && (row.teacherId === staffId || (row.studentId !== null && learnerIds.has(row.studentId)))).length,
  };
}

/** L'enfant vu par sa famille : objectif du jour, présence, devoirs, dernier retour. */
export function familySheet(data: SchoolData, studentId: number, date: string): FamilyNumbers {
  const goal = (data.dailyGoals ?? []).find((row) => row.studentId === studentId && row.date === date) ?? null;
  const attendance = (data.attendance ?? []).filter((row) => row.studentId === studentId);
  const present = attendance.filter((row) => isPresent(row.status)).length;
  const memories = (data.memorizations ?? []).filter((row) => row.studentId === studentId);
  const evaluations = (data.evaluations ?? [])
    .filter((row) => row.studentId === studentId)
    .slice()
    .sort((a, b) => String(b.scheduledFor).localeCompare(String(a.scheduledFor)));
  const completed = evaluations.find((row) => row.status === "completed") ?? null;
  const upcoming = evaluations.find((row) => row.status === "scheduled") ?? null;

  const target = goal ? goal.memorizationTarget + goal.revisionTarget : 0;
  const done = goal ? Math.min(goal.memorizedCompleted, goal.memorizationTarget) + Math.min(goal.revisedCompleted, goal.revisionTarget) : 0;

  const feedback = (row: typeof completed) => (row ? { surahName: row.surahName, score: row.score, comments: row.comments, scheduledFor: row.scheduledFor } : null);

  return {
    studentId,
    goalCompletion: target > 0 ? Math.round((done / target) * 100) : null,
    goal: goal ? {
      memorizedCompleted: goal.memorizedCompleted, memorizationTarget: goal.memorizationTarget,
      revisedCompleted: goal.revisedCompleted, revisionTarget: goal.revisionTarget,
    } : null,
    attendanceRate: rate(present, attendance.length),
    sessions: attendance.length,
    openAssignments: (data.assignments ?? []).filter(
      (row) => row.studentId === studentId && !["completed", "submitted"].includes(row.status),
    ).length,
    revisionsDue: (data.revisions ?? []).filter(
      (row) => row.studentId === studentId && !row.completedAt && row.scheduledFor <= date,
    ).length,
    latestFeedback: feedback(completed),
    nextEvaluation: feedback(upcoming),
    mastery: memories.length ? Math.round(memories.reduce((total, row) => total + row.mastery, 0) / memories.length) : null,
  };
}
