/**
 * V5-6.79 — Filtrer le tableau de bord par halaqa et par enseignant.
 *
 * Le contrat demande des chiffres « filtrés par école, date, halaqa et
 * enseignant ». La période existait (`PeriodKey`), l'école existe (sélecteur du
 * portail) ; le halaqa et l'enseignant, non : les tuiles comptaient toujours
 * l'école entière.
 *
 * Choix d'implémentation : on ne recopie pas les règles de calcul — on **réduit
 * les données** passées au calcul existant (`adminSheet`). Une seule vérité pour
 * les chiffres, et un filtre qui ne peut pas inventer une seconde arithmétique
 * qui divergerait de la première.
 *
 * Trois précautions, et c'est tout l'objet des tests :
 *  - une ligne sans élève (une dépense d'école, par exemple) n'est pas attribuée
 *    au hasard à un halaqa ;
 *  - les relances suivent leur facture, pas leur propre champ ;
 *  - un filtre vide rend les données **telles quelles**, sans copie inutile.
 */

import type { SchoolData } from "@/lib/types";

export type DashboardFilter = { classId: number | null; staffId: number | null };

export const EMPTY_FILTER: DashboardFilter = { classId: null, staffId: null };

export function isFilterActive(filter: DashboardFilter): boolean {
  return filter.classId !== null || filter.staffId !== null;
}

/** Les identifiants d'élèves retenus par le filtre. */
export function selectedStudentIds(data: SchoolData, filter: DashboardFilter): Set<number> {
  const ids = new Set<number>();
  for (const student of data.students ?? []) {
    if (filter.classId !== null && student.classId !== filter.classId) continue;
    if (filter.staffId !== null && student.teacherId !== filter.staffId) continue;
    ids.add(student.id);
  }
  return ids;
}

/** Garde les lignes rattachées à un élève retenu ; laisse passer celles qui n'en ont pas. */
function keepByStudent<T extends { studentId?: number | null }>(rows: readonly T[], ids: Set<number>): T[] {
  return (rows ?? []).filter((row) => row.studentId === null || row.studentId === undefined || ids.has(row.studentId));
}

/**
 * Une copie des données de l'école réduite au périmètre du filtre.
 *
 * Les collections globales (dépenses, événements, annonces, personnel, jeux) ne
 * sont pas touchées : elles ne sont pas rattachées à un élève et les découper
 * serait une invention.
 */
export function scopeData(data: SchoolData, filter: DashboardFilter): SchoolData {
  if (!isFilterActive(filter)) return data;
  const ids = selectedStudentIds(data, filter);
  const payments = keepByStudent(data.payments ?? [], ids);
  const paymentIds = new Set(payments.map((row) => row.id));
  return {
    ...data,
    students: (data.students ?? []).filter((student) => ids.has(student.id)),
    classes: filter.classId === null ? data.classes : (data.classes ?? []).filter((group) => group.id === filter.classId),
    attendance: keepByStudent(data.attendance ?? [], ids),
    payments,
    paymentReminders: (data.paymentReminders ?? []).filter((row) => paymentIds.has(row.paymentId)),
    memorizations: keepByStudent(data.memorizations ?? [], ids),
    revisions: keepByStudent(data.revisions ?? [], ids),
    evaluations: keepByStudent(data.evaluations ?? [], ids),
    assignments: keepByStudent(data.assignments ?? [], ids),
    recordings: keepByStudent(data.recordings ?? [], ids),
    achievements: keepByStudent(data.achievements ?? [], ids),
    dailyGoals: keepByStudent(data.dailyGoals ?? [], ids),
    learningPlans: keepByStudent(data.learningPlans ?? [], ids),
  };
}

/** Le résumé lisible du filtre, pour l'afficher au-dessus des tuiles. */
export function filterLabel(data: SchoolData, filter: DashboardFilter): string {
  const morceaux: string[] = [];
  if (filter.classId !== null) {
    const groupe = (data.classes ?? []).find((row) => row.id === filter.classId);
    morceaux.push(groupe?.name ?? `#${filter.classId}`);
  }
  if (filter.staffId !== null) {
    const membre = (data.staff ?? []).find((row) => row.id === filter.staffId);
    morceaux.push(membre?.name ?? `#${filter.staffId}`);
  }
  return morceaux.join(" · ");
}

/** Les enseignants proposés dans le filtre : ceux qui enseignent, pas tout le personnel. */
export function filterableTeachers(data: SchoolData): { id: number; name: string }[] {
  return (data.staff ?? [])
    .filter((member) => member.role === "teacher" && (member.status ?? "active") !== "archived")
    .map((member) => ({ id: member.id, name: member.name }));
}
