/**
 * V5-6.79 — Les actions en masse du registre de présence.
 *
 * Le registre de `school-admin.tsx` ne savait faire qu'une chose à la fois : un
 * bouton par élève. Pour une classe de vingt élèves tous présents, cela fait
 * vingt clics et vingt occasions de se tromper de ligne.
 *
 * Trois règles tenues ici, et testées :
 *
 *  1. **Les notes ne sont jamais effacées** par une action de masse. Remplacer un
 *     statut ne doit pas faire disparaître la remarque écrite pour cet élève.
 *  2. **Rien n'est inventé** : `markAll` ne touche qu'aux identifiants qu'on lui
 *     donne — un élève absent de la liste passée n'est pas modifié.
 *  3. **« Non saisi » reste distinct** de « absent » : `summarize` compte les
 *     statuts inconnus à part, il ne les range pas dans une catégorie au hasard.
 *
 * Fonctions pures : aucun accès réseau, aucune base.
 */

/** Les quatre statuts acceptés par la route `/api/attendance` (aucun autre). */
export const ATTENDANCE_STATUSES = ["present", "late", "absent", "excused"] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export type RegisterEntry = { status: string; notes: string };
export type Register = Record<number, RegisterEntry>;

export function isAttendanceStatus(value: unknown): value is AttendanceStatus {
  return typeof value === "string" && (ATTENDANCE_STATUSES as readonly string[]).includes(value);
}

/**
 * Applique un statut à toute une liste d'élèves.
 *
 * Les notes de chaque ligne sont conservées telles quelles ; un identifiant qui
 * n'existe pas encore dans le registre reçoit une entrée avec une note vide.
 * L'ordre des clés n'a pas d'importance, mais la fonction ne modifie **pas**
 * l'objet reçu : elle en renvoie une copie.
 */
export function markAll(ids: readonly number[], register: Register, status: AttendanceStatus): Register {
  const suivant: Register = { ...register };
  for (const id of ids) {
    const actuel = register[id];
    suivant[id] = { status, notes: actuel?.notes ?? "" };
  }
  return suivant;
}

/**
 * Remet les lignes indiquées à leur état enregistré (celui du serveur).
 *
 * Sert au bouton « Annuler mes changements » : on ne devine rien, on recopie les
 * valeurs d'origine fournies par l'appelant.
 */
export function resetEntries(ids: readonly number[], defaults: Register): Register {
  const suivant: Register = {};
  for (const id of ids) {
    const origine = defaults[id];
    suivant[id] = { status: origine?.status ?? "", notes: origine?.notes ?? "" };
  }
  return suivant;
}

export type RegisterSummary = {
  present: number;
  late: number;
  absent: number;
  excused: number;
  /** Statut vide, inconnu ou ligne absente : jamais compté comme une absence. */
  unrecorded: number;
  recorded: number;
  total: number;
};

/** Compte les statuts d'une liste d'élèves, sans jamais confondre non-saisi et absent. */
export function summarize(ids: readonly number[], register: Register): RegisterSummary {
  const resume: RegisterSummary = { present: 0, late: 0, absent: 0, excused: 0, unrecorded: 0, recorded: 0, total: ids.length };
  for (const id of ids) {
    const statut = register[id]?.status;
    if (isAttendanceStatus(statut)) {
      resume[statut] += 1;
      resume.recorded += 1;
    } else {
      resume.unrecorded += 1;
    }
  }
  return resume;
}

/** Les élèves dont la ligne diffère de l'état enregistré — pour compter les changements en attente. */
export function changedFrom(ids: readonly number[], register: Register, defaults: Register): number[] {
  return ids.filter((id) => {
    const actuel = register[id];
    const origine = defaults[id];
    return (actuel?.status ?? "") !== (origine?.status ?? "") || (actuel?.notes ?? "") !== (origine?.notes ?? "");
  });
}

/**
 * Le texte de synthèse affiché sous les boutons. Il sépare toujours les trois
 * idées : présents, absents, et **non saisis** — un zéro affiché à la place d'un
 * « non saisi » est exactement ce que le contrat interdit.
 */
export function summaryLabel(summary: RegisterSummary): string {
  const parts = [`${summary.present} present`, `${summary.absent} absent`];
  if (summary.late) parts.push(`${summary.late} late`);
  if (summary.excused) parts.push(`${summary.excused} excused`);
  if (summary.unrecorded) parts.push(`${summary.unrecorded} not recorded`);
  return parts.join(" · ");
}
