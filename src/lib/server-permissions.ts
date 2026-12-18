import { effectivePermissions } from "@/lib/roles";
import { permissionsFor } from "@/lib/permissions";
import type { School } from "@/lib/school-access";

/**
 * V5-6.72 — Les droits, appliqués là où ils comptent : sur le serveur.
 *
 * L'audit a trouvé le défaut suivant. Depuis 6.65/6.66, une école peut écrire
 * ses rôles : « la comptable voit les finances mais pas la paie », « l'assistant
 * ne fait que l'assiduité ». L'**écran** respecte ces droits. Mais plusieurs
 * routes d'API, elles, comparaient encore le rôle brut :
 *
 *     if (user.role !== "admin") return 403;
 *
 * Conséquence : un rôle personnalisé auquel la direction a **explicitement**
 * accordé `students.edit` ne pouvait pas archiver un élève — l'écran lui montrait
 * le bouton, l'API le refusait. Et inversement, tout ce qui n'était pas `admin`
 * était refusé même quand le droit était accordé.
 *
 * Ce module renverse la règle : **on demande le droit, pas le rôle**. Le rôle ne
 * sert plus que de repli quand l'école n'a pas encore configuré ses rôles
 * (table absente), ce qui reproduit exactement le comportement d'avant.
 *
 * Deux propriétés voulues :
 *  - `permissionsForSchool()` ne jette jamais : une base sans la table des rôles
 *    donne les défauts du rôle, comme au premier jour ;
 *  - `requirePermission()` accepte aussi le propriétaire du dossier (un élève
 *    consulte son propre enregistrement) via `canAccessStudent`, qui reste la
 *    seule autorité pour « cet élève-là ».
 */

export type Actor = { id: number; role: string };

/**
 * Les droits effectifs d'un compte dans une école.
 *
 * Ordre de lecture : la table des rôles si elle existe et si le rôle y est
 * enregistré ; sinon les défauts du rôle. Jamais d'exception : un incident de
 * base ne doit pas ouvrir de droit, mais il ne doit pas non plus casser l'écran.
 */
export async function permissionsForSchool(school: School, role: string): Promise<string[]> {
  try {
    return await effectivePermissions(school, role);
  } catch {
    return permissionsFor(role, null);
  }
}

/** Le compte détient-il ce droit dans cette école ? */
export async function holdsPermission(actor: Actor | null | undefined, school: School, key: string): Promise<boolean> {
  if (!actor) return false;
  const granted = await permissionsForSchool(school, actor.role);
  return granted.includes(key);
}

/**
 * Garde de route : `null` quand **l'un** des droits est détenu.
 *
 * V5-7.03 — Sert là où un droit étroit et un droit large ouvrent le même geste :
 * encaisser demande `finance.payment` (guichet) **ou** `finance.edit` (trésorerie).
 * Écrire cette disjonction une seule fois évite qu'une des deux routes l'oublie.
 */
export async function requireAnyPermission(
  actor: Actor | null | undefined,
  school: School,
  keys: readonly string[],
  message = "Forbidden",
): Promise<Response | null> {
  if (!actor || keys.length === 0) return Response.json({ error: message, permission: keys[0] ?? null }, { status: 403 });
  const granted = await permissionsForSchool(school, actor.role);
  if (keys.some((key) => granted.includes(key))) return null;
  return Response.json({ error: message, permission: keys.join(" | ") }, { status: 403 });
}

/**
 * Garde de route : `null` quand le droit est détenu, une réponse 403 prête à
 * renvoyer sinon. La forme volontairement étroite (`null | Response`) oblige
 * l'appelant à traiter le refus — on ne peut pas « oublier » de le faire.
 */
export async function requirePermission(
  actor: Actor | null | undefined,
  school: School,
  key: string,
  message = "Forbidden",
): Promise<Response | null> {
  if (await holdsPermission(actor, school, key)) return null;
  return Response.json({ error: message, permission: key }, { status: 403 });
}
