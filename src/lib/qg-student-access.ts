import { eq } from "drizzle-orm";

import { db } from "@/db";
import { students } from "@/db/schema";
import { canAccessStudent } from "@/lib/student-access";
import type { User } from "@/lib/types";

/**
 * V5-6.96 — Pour quel élève cette personne a-t-elle le droit d'écrire ?
 *
 * La fonction vivait dans `api/quran-games/route.ts`, en privé. La route des
 * parties en direct (`api/quran-games/live`) recevait donc un `studentId` sans
 * jamais le vérifier : un élève connecté pouvait rejoindre une salle et répondre
 * **sous l'identité d'un autre**, ce qui créditait ses points et son XP.
 *
 * Elle est ici, une seule fois, et les deux routes s'en servent. Renvoie la ligne
 * `students` quand l'écriture est permise, `null` sinon — jamais un booléen seul :
 * l'appelant a besoin du nom et du parent pour la notification.
 *
 * Les règles, dans l'ordre :
 *   · l'élève doit exister ;
 *   · l'administrateur agit dans son école (les élèves qu'il reçoit) ;
 *   · l'enseignant doit *tenir* l'élève — affectation permanente ou remplacement
 *     actif — et non simplement être membre du personnel ;
 *   · le parent n'agit que pour son enfant ;
 *   · l'élève n'agit que pour lui-même.
 */
export async function canActForStudent(user: User, studentId: number) {
  if (!Number.isSafeInteger(studentId) || studentId <= 0) return null;
  const [stu] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  if (!stu) return null;
  if (user.role === "admin") return stu;
  if (user.role === "teacher") return (await canAccessStudent(user, studentId)) ? stu : null;
  if ((user.role === "parent" && stu.parentId === user.id) || (user.role === "student" && stu.userId === user.id)) return stu;
  return null;
}
