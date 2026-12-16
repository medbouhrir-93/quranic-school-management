import type { Student, User } from "@/lib/types";

/**
 * V5-6.96 — Qui peut être regardé, et par qui.
 *
 * Le sélecteur d'élève existait déjà, mais seulement dans القاعدة النورانية :
 * il était écrit dans le JSX de l'écran (`views/nourania.tsx`), donc invisible
 * partout ailleurs. `ألعاب القرآن` affichait les scores du premier élève de la
 * liste sans dire lequel, et sans offrir le moyen d'en changer.
 *
 * Ce module porte la seule décision qui compte — *quels élèves cette personne a
 * le droit de voir* — et rien d'autre. L'écran ne décide plus, il affiche.
 *
 * D'où vient la liste : `data.students` est **déjà réduit côté serveur** au
 * périmètre du rôle (voir `src/lib/ahl-alquran/data.ts` et l'en-tête de
 * `src/lib/data-scope.ts`). Un enseignant ne reçoit que ses classes et ses
 * remplacements actifs, un parent ses enfants **et ceux que la famille lui
 * confie**. Refiltrer ici sur `parentId` ferait donc disparaître le second
 * parent : c'est le défaut corrigé au lot V5-6.75, et on ne le réintroduit pas.
 *
 * Le seul rôle qu'on réduit encore est l'élève : le serveur peut lui transmettre
 * la liste de sa classe pour ses camarades de compétition, mais il ne doit
 * jamais pouvoir *basculer* sur un autre compte.
 */

/**
 * Les élèves que cette personne peut consulter.
 *
 * Renvoie **toujours une copie** : l'appelant trie le résultat pour l'affichage
 * sans abîmer `data.students`.
 */
export function selectableStudents(user: User, students: Student[]): Student[] {
  if (user.role === "student") return students.filter((row) => row.userId === user.id);
  return [...students];
}

/**
 * Peut-on offrir le choix ? Un élève, jamais — même si le serveur lui a envoyé
 * plusieurs lignes. Une seule ligne, pas la peine d'un menu.
 */
export function canSwitchStudent(user: User, students: Student[]): boolean {
  return user.role !== "student" && selectableStudents(user, students).length > 1;
}

/**
 * L'élève à montrer : celui qui est déjà choisi s'il est encore permis, sinon le
 * premier autorisé. `0` seulement quand la personne n'a droit à personne.
 */
export function resolveActiveStudentId(user: User, students: Student[], current: number): number {
  const autorises = selectableStudents(user, students);
  if (autorises.some((row) => row.id === current)) return current;
  return autorises[0]?.id ?? 0;
}

/**
 * Ce qui, dans les données, appartient à un élève et à lui seul.
 *
 * Sert aux écrans qui affichent un bilan personnel : deux élèves qui se
 * succèdent au sélecteur ne doivent jamais se voir additionner. Les lignes sans
 * `studentId` (une consigne de classe, par exemple) ne sont jamais attribuées.
 */
export function belongsTo<T extends { studentId?: number | null }>(rows: T[], studentId: number): T[] {
  if (!Number.isSafeInteger(studentId) || studentId <= 0) return [];
  return rows.filter((row) => row.studentId === studentId);
}
